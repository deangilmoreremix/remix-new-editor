<?php

declare(strict_types=1);

namespace App\Host;

use App\Enum\Difficulty;
use App\Enum\MeetingType;
use App\Form\Data\PrepareData;
use Symfony\Component\HttpFoundation\Request;

/**
 * The practice context the studio appends to the sign-in link (SmartSalesPage.withContext()): which business, video,
 * industry, objection or academy module the customer asked to practise, and at what difficulty.
 *
 * The sign-in token is single-use and carries none of it, so the exchange validates the query parameters, keeps the result
 * in the server-side session, and sends the browser to the host practice route, which consumes it once. Nothing here is
 * HTML: values are stripped, length-capped, and only ever used as plain text (a session value, a model prompt).
 */
final readonly class HostPracticeContext
{
    /** The validated context between the exchange and the practice route (one redirect apart). */
    public const string SESSION_KEY = 'smartsales_practice';

    /** The /prepare prefill for a context too thin to write a scenario from. */
    public const string PREFILL_KEY = 'smartsales_practice_form';

    /** A context waits two redirects; ten minutes is ample, and an abandoned link does not linger in the session. */
    private const int TTL_SECONDS = 600;

    private const int MAX_VALUE_LENGTH = 200;
    private const int MAX_NAME_LENGTH = 160;
    private const int MAX_ID_LENGTH = 120;
    private const int MAX_TOTAL_LENGTH = 1200;

    /** The discovered business facts: a JSON object in the `discovered` query parameter, validated field by field (see discovered()). */
    public const string DISCOVERED_KEY = 'discovered';
    private const int MAX_DISCOVERED_LENGTH = 1500;
    private const int MAX_DISCOVERED_NAME = 120;
    private const int MAX_DISCOVERED_WEBSITE = 160;
    private const int MAX_DISCOVERED_ITEM = 160;
    private const int MAX_DISCOVERED_ITEMS = 6;

    /** Only the studio's own sources are honoured: anything else lands home, exactly as before. */
    private const array SOURCES = ['leadfinder', 'video', 'academy', 'library', 'dashboard'];

    /** The frontend's CONTEXT_KEYS; anything else in the query string is dropped. */
    private const array KEYS = ['source', 'businessId', 'businessName', 'videoId', 'industryId', 'objectionId', 'difficulty', 'lessonId', 'scenarioId', 'playbookId', 'dealValue'];

    /** @param array<string, string> $values */
    private function __construct(
        private array $values,
    ) {
    }

    /**
     * Validates what the studio appended to the exchange URL. Null when there is no context to act on, or when it cannot be
     * trusted (unknown source, oversized payload): the sign-in then lands home exactly as it did before.
     *
     * @param array<mixed> $query
     */
    public static function fromQuery(array $query): ?self
    {
        $values = [];
        $total = 0;
        foreach (self::KEYS as $key) {
            $raw = $query[$key] ?? null;
            // Query parameters are strings; arrays and objects are refused rather than flattened.
            if (!\is_string($raw) && !\is_int($raw)) {
                continue;
            }
            $value = self::clean((string) $raw, $key);
            if (null === $value) {
                continue;
            }
            $total += \strlen($value);
            if ($total > self::MAX_TOTAL_LENGTH) {
                return null;
            }
            $values[$key] = $value;
        }

        if (!isset($values['source'])) {
            return null;
        }
        // The discovered facts have their own cap, so they never eat the ids' budget; invalid or oversized ones are dropped whole.
        $discovered = self::cleanDiscovered($query[self::DISCOVERED_KEY] ?? null);
        if (null !== $discovered) {
            $values[self::DISCOVERED_KEY] = $discovered;
        }

        return new self($values);
    }

    /**
     * Reads and removes the stored context. One use: the practice route takes it, whether it then succeeds or fails.
     */
    public static function take(Request $request): ?self
    {
        if (!$request->hasSession()) {
            return null;
        }
        $stored = $request->getSession()->remove(self::SESSION_KEY);
        if (!\is_array($stored) || !\is_array($stored['context'] ?? null) || !\is_int($stored['at'] ?? null)) {
            return null;
        }
        $age = time() - $stored['at'];
        if ($age < 0 || $age > self::TTL_SECONDS) {
            return null;
        }

        $values = [];
        foreach (self::KEYS as $key) {
            if (isset($stored['context'][$key]) && \is_string($stored['context'][$key])) {
                $values[$key] = $stored['context'][$key];
            }
        }

        $discovered = self::cleanDiscovered($stored['context'][self::DISCOVERED_KEY] ?? null);
        if (null !== $discovered) {
            $values[self::DISCOVERED_KEY] = $discovered;
        }

        return isset($values['source']) && \in_array($values['source'], self::SOURCES, true) ? new self($values) : null;
    }

    /**
     * Keeps the validated context server-side, in the session the sign-in is about to create. The login migrates the
     * session id (the default strategy) and Symfony keeps the attributes, so the context survives the redirect.
     */
    public function store(Request $request): void
    {
        if (!$request->hasSession()) {
            return;
        }
        $request->getSession()->set(self::SESSION_KEY, ['context' => $this->values, 'at' => time()]);
    }

    /**
     * Fills the rehearsal form from a context too thin to write a scenario from (no business, video, industry, objection or
     * module): the customer gets the form ready instead of a model call spent on nothing.
     */
    public static function prefill(PrepareData $data, Request $request): void
    {
        if (!$request->hasSession()) {
            return;
        }
        $stored = $request->getSession()->remove(self::PREFILL_KEY);
        if (!\is_array($stored) || !\is_int($stored['at'] ?? null) || time() - $stored['at'] > self::TTL_SECONDS) {
            return;
        }
        $text = \is_string($stored['text'] ?? null) ? trim($stored['text']) : '';
        if (mb_strlen($text) >= 15) {
            $data->text = mb_substr($text, 0, 20_000);
        }
        if (\is_int($stored['difficulty'] ?? null) && null !== ($difficulty = Difficulty::tryFrom($stored['difficulty']))) {
            $data->difficulty = $difficulty;
            $data->minutes = $difficulty->minutes();
        }
    }

    /** Leaves the prefill for the /prepare form; no model call until the seller submits it. */
    public function storePrefill(Request $request): void
    {
        if (!$request->hasSession()) {
            return;
        }
        $request->getSession()->set(self::PREFILL_KEY, [
            'text' => mb_substr($this->brief(), 0, 20_000),
            'difficulty' => $this->difficulty()->value,
            'at' => time(),
        ]);
    }

    public function source(): string
    {
        return $this->values['source'];
    }

    /** The dashboard hands the id of an existing scenario to replay: no model call, straight to its briefing. */
    public function scenarioId(): ?int
    {
        $value = $this->values['scenarioId'] ?? '';

        return ctype_digit($value) && 0 < (int) $value ? (int) $value : null;
    }

    public function businessName(): ?string
    {
        return $this->values['businessName'] ?? null;
    }

    public function businessId(): ?string
    {
        return $this->values['businessId'] ?? null;
    }

    public function videoId(): ?string
    {
        return $this->values['videoId'] ?? null;
    }

    public function lessonId(): ?string
    {
        return $this->values['lessonId'] ?? null;
    }

    /** The studio's label (beginner/intermediate/advanced, easy/medium/hard, or 1/2/3) as the app's enum. */
    public function difficulty(): Difficulty
    {
        return match (strtolower($this->values['difficulty'] ?? '')) {
            '1', 'beginner', 'easy', 'approachable' => Difficulty::Approachable,
            '3', 'advanced', 'hard', 'tough' => Difficulty::Tough,
            default => Difficulty::Demanding,
        };
    }

    /** An objection is the one studio label with a direct meeting type upstream; the rest let the writer choose. */
    public function meetingType(): ?MeetingType
    {
        // A scenario from the studio's 40-scenario registry names the kind of call itself; the rest let the writer choose.
        $scenario = isset($this->values['playbookId']) ? SmartSalesLibrary::scenario($this->values['playbookId']) : null;
        if (null !== $scenario) {
            return match ($scenario['category']) {
                'discovery' => MeetingType::Discovery,
                'objections' => MeetingType::Objection,
                'negotiation' => MeetingType::Negotiation,
                'closing' => MeetingType::Closing,
                default => null,
            };
        }

        return isset($this->values['objectionId']) ? MeetingType::Objection : null;
    }

    /**
     * True when the context names something a scenario can honestly start from: a business, a video, an industry, an
     * objection or an academy module. `scenarioId` alone is not one: it selects an existing scenario (see scenarioId()).
     */
    public function isSpecific(): bool
    {
        foreach (['businessId', 'businessName', 'videoId', 'industryId', 'objectionId', 'lessonId', 'playbookId'] as $key) {
            if (isset($this->values[$key])) {
                return true;
            }
        }

        return false;
    }

    /**
     * The prospect sheet / situation the upstream writer turns into a rehearsal. It never claims to be company data: ids are
     * the caller's, the industry and objection are training labels, and the first line says the scenario is simulated.
     */
    public function brief(): string
    {
        $lines = ['Practice call asked for from SmartVideo (a simulated training scenario, not verified company data).'];
        $lines[] = match ($this->source()) {
            'leadfinder' => 'The seller found this prospect in Lead Finder and is calling to qualify them and present the SmartVideo offer.',
            'video' => 'The seller has produced a personalized SmartVideo for this business and is calling to present it and turn the conversation into a sale.',
            'academy' => 'The seller is practising a call from the SmartVideo Sales Academy before using it with a real buyer.',
            'library' => 'The seller is practising a simulated industry scenario from the SmartVideo practice library.',
            default => 'The seller is practising a sales call from the progress dashboard.',
        };
        if (null !== ($name = $this->businessName())) {
            $lines[] = 'The business: '.$name.'.';
        } elseif (null !== ($id = $this->businessId())) {
            $lines[] = 'The business reference: '.$id.'.';
        }
        if (null !== ($id = $this->videoId())) {
            $lines[] = 'The video project reference the seller presents: '.$id.'.';
        }
        if (null !== ($industry = $this->label('industryId'))) {
            $lines[] = 'Industry (training vertical): '.$industry.'.';
        }
        if (null !== ($objection = $this->label('objectionId'))) {
            $lines[] = "The buyer's main objection: ".$objection.'.';
        }
        if (null !== ($lesson = $this->lessonId())) {
            $lines[] = 'Academy module reference: '.$lesson.'.';
        }
        $scenario = isset($this->values['playbookId']) ? SmartSalesLibrary::scenario($this->values['playbookId']) : null;
        if (null !== $scenario) {
            $lines[] = 'Sales scenario from the studio ('.(SmartSalesLibrary::scenarioCategory($scenario['category']) ?? $scenario['category']).'): '.$scenario['name'].'.';
            $lines[] = 'The buyer is: '.$scenario['role'].'. Situation: '.$scenario['situation'].'.';
            $lines[] = 'What the seller is trying to achieve: '.$scenario['objective'];
            $lines[] = 'A private concern the buyer must not volunteer, and only shows if the seller earns it: '.$scenario['hidden'].'.';
            $lines[] = 'The buyer never agrees just because the seller asks for the sale.';
            if (isset($this->values['dealValue']) && ctype_digit($this->values['dealValue'])) {
                $lines[] = 'Training deal size: about $'.number_format((int) $this->values['dealValue']).' (a simulated figure for practice, not a real price or a guaranteed result).';
            }
        }
        foreach ($this->discoveredLines() as $line) {
            $lines[] = $line;
        }
        $lines[] = 'The buyer is a simulated persona, not a real business; the seller must still discover their real situation through questions.';

        return implode("\n", $lines);
    }

    /**
     * The facts the studio discovered, split by origin so the writer never presents a guess as a finding. Empty without any.
     *
     * @return list<string>
     */
    private function discoveredLines(): array
    {
        $facts = isset($this->values[self::DISCOVERED_KEY]) ? json_decode($this->values[self::DISCOVERED_KEY], true) : null;
        if (!\is_array($facts)) {
            return [];
        }
        $real = [];
        $simulated = [];
        foreach ($facts['items'] as $item) {
            if ('discovered' === $item['source']) {
                $real[] = '- '.$item['text'];
            } else {
                $simulated[] = '- '.$item['text'];
            }
        }
        $lines = [];
        if ([] !== $real || isset($facts['website'])) {
            $lines[] = "Discovered from the business's own website (real):";
            $lines[] = '- Name: '.$facts['name'];
            if (isset($facts['website'])) {
                $lines[] = '- Website: '.$facts['website'];
            }
            array_push($lines, ...$real);
        }
        if ([] !== $simulated) {
            $lines[] = 'Simulated by the trainer (not real):';
            array_push($lines, ...$simulated);
            $lines[] = 'Treat simulated items as assumptions the seller must test; never state them as facts about the business.';
        }

        return $lines;
    }

    /**
     * The `discovered` parameter as a normalised JSON string, or null. Allow-listed fields only (name, website, items with a
     * text and a source), control characters and markup stripped, per-field and total caps, and anything that looks like contact
     * data or a secret (email, phone number, key, token) is dropped rather than repaired.
     */
    private static function cleanDiscovered(mixed $raw): ?string
    {
        if (!\is_string($raw) || '' === $raw || \strlen($raw) > self::MAX_DISCOVERED_LENGTH * 2) {
            return null;
        }
        $data = json_decode($raw, true, 4);
        if (!\is_array($data) || array_is_list($data)) {
            return null;
        }
        $name = self::discoveredText($data['name'] ?? null, self::MAX_DISCOVERED_NAME);
        if (null === $name) {
            return null;
        }
        $out = ['name' => $name, 'items' => []];
        $website = self::discoveredWebsite($data['website'] ?? null);
        if (null !== $website) {
            $out['website'] = $website;
        }
        $seen = [];
        foreach (\is_array($data['items'] ?? null) ? $data['items'] : [] as $item) {
            if (\count($out['items']) >= self::MAX_DISCOVERED_ITEMS) {
                break;
            }
            if (!\is_array($item) || null === ($text = self::discoveredText($item['text'] ?? null, self::MAX_DISCOVERED_ITEM))) {
                continue;
            }
            // An unknown origin reads as the cautious one: simulated.
            $source = 'discovered' === ($item['source'] ?? null) ? 'discovered' : 'simulated';
            $key = $source.'|'.mb_strtolower($text);
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $out['items'][] = ['text' => $text, 'source' => $source];
        }
        while ([] !== $out['items'] && \strlen((string) json_encode($out, \JSON_UNESCAPED_UNICODE)) > self::MAX_DISCOVERED_LENGTH) {
            array_pop($out['items']);
        }
        $json = (string) json_encode($out, \JSON_UNESCAPED_UNICODE);

        return \strlen($json) > self::MAX_DISCOVERED_LENGTH ? null : $json;
    }

    private static function discoveredText(mixed $raw, int $max): ?string
    {
        if (!\is_string($raw)) {
            return null;
        }
        $value = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $raw);
        $value = trim(preg_replace('/\s+/u', ' ', strip_tags((string) $value)) ?? '');
        $value = trim(str_replace(['<', '>'], ' ', mb_substr($value, 0, $max)));
        if ('' === $value || self::looksSensitive($value)) {
            return null;
        }

        return $value;
    }

    /** Hostname only: a scheme, credentials, a path or a query never reach the prompt. */
    private static function discoveredWebsite(mixed $raw): ?string
    {
        $value = self::discoveredText($raw, self::MAX_DISCOVERED_WEBSITE);
        if (null === $value) {
            return null;
        }
        $host = parse_url(preg_match('#^https?://#i', $value) ? $value : 'https://'.$value);
        if (!\is_array($host) || isset($host['user']) || isset($host['pass']) || !isset($host['host']) || !str_contains($host['host'], '.')) {
            return null;
        }
        $hostname = strtolower((string) preg_replace('/^www\./i', '', $host['host']));

        return preg_match('/^[a-z0-9.-]+$/', $hostname) ? $hostname : null;
    }

    private static function looksSensitive(string $text): bool
    {
        return 1 === preg_match('/[^\s@]+@[^\s@]+\.[^\s@]+/', $text)
            || 1 === preg_match('/(?:\+?\d[\s().-]{0,2}){9,}/', $text)
            || 1 === preg_match('/\b(?:sk|pk|rk|xox[abp]|ghp|gho|AKIA)[-_A-Za-z0-9]{12,}|\bBearer\s+\S+|\b[A-Fa-f0-9]{32,}\b|\b[A-Za-z0-9_-]{40,}\b|eyJ[A-Za-z0-9_-]{10,}\./', $text);
    }

    /** A training label from its id ("real-estate-agents" → "real estate agents"); never a claim about a real company. */
    private function label(string $key): ?string
    {
        $value = $this->values[$key] ?? null;
        if (null === $value) {
            return null;
        }
        // The studio's practice library ids resolve to its own names ("Dentists", "It's too expensive for us."); an id the library
        // does not know keeps the plain slug label, as before.
        $known = match ($key) {
            'industryId' => SmartSalesLibrary::industry($value),
            'objectionId' => SmartSalesLibrary::objection($value),
            default => null,
        };

        return $known ?? trim((string) preg_replace('/[-_]+/', ' ', $value));
    }

    /**
     * One query value, validated by key. Control characters go, whitespace is normalised, and every key has a shape and a
     * length; a value that does not fit is dropped rather than repaired.
     */
    private static function clean(string $raw, string $key): ?string
    {
        $value = preg_replace('/[\x00-\x1F\x7F]+/u', ' ', $raw);
        if (null === $value) {
            return null;
        }
        $value = trim(preg_replace('/\s+/u', ' ', $value) ?? '');
        if ('' === $value) {
            return null;
        }
        $value = mb_substr($value, 0, self::MAX_VALUE_LENGTH);

        return match ($key) {
            'source' => \in_array(strtolower($value), self::SOURCES, true) ? strtolower($value) : null,
            'businessName' => '' !== ($name = trim(mb_substr(strip_tags($value), 0, self::MAX_NAME_LENGTH))) ? $name : null,
            'difficulty' => preg_match('/^[A-Za-z0-9-]{1,20}$/', $value) ? strtolower($value) : null,
            'scenarioId' => preg_match('/^[1-9][0-9]{0,17}$/', $value) ? $value : null,
            'playbookId' => preg_match('/^[a-z0-9][a-z0-9-]{0,63}$/', $value) && null !== SmartSalesLibrary::scenario($value) ? $value : null,
            'dealValue' => preg_match('/^[1-9][0-9]{2,6}$/', $value) ? $value : null,
            default => preg_match('/^[A-Za-z0-9][A-Za-z0-9._:@-]{0,'.(self::MAX_ID_LENGTH - 1).'}$/', $value) ? $value : null,
        };
    }
}
