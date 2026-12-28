<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Entity\Member;
use App\Entity\Scenario;
use App\Host\TenantContext;
use App\Tests\Functional\FunctionalTestCase;
use Doctrine\ORM\EntityManagerInterface;

/**
 * The hosted deployment's perimeter: no public registration, no backend without a session, a sign-in that works exactly once,
 * and a sign-out that really ends the session. Needs the patched tree (see host/README.md).
 */
final class HostHardeningTest extends FunctionalTestCase
{
    private const SECRET = 'hosted-sso-secret-0123456789abcdef0123456789';

    /** @var array<string, string|false> */
    private array $env = [];

    protected function setUp(): void
    {
        foreach (['SMARTSALES_HOSTED', 'SMARTSALES_SSO_SECRET', 'AI_BASE_URL', 'SMARTSALES_PARENT_URL'] as $name) {
            $this->env[$name] = false === ($v = getenv($name)) ? ($_SERVER[$name] ?? false) : $v;
        }
        $this->setEnv('SMARTSALES_HOSTED', '1');
        $this->setEnv('SMARTSALES_SSO_SECRET', self::SECRET);
        // A closed port: the provider check of a saved key fails fast and offline ("unverified"), it never reaches the internet.
        $this->setEnv('AI_BASE_URL', 'http://127.0.0.1:9/v1');
        parent::setUp();
        TenantContext::clear();
    }

    protected function tearDown(): void
    {
        TenantContext::clear();
        foreach ($this->env as $name => $value) {
            $this->setEnv($name, false === $value ? null : (string) $value);
        }
        parent::tearDown();
    }

    private function setEnv(string $name, ?string $value): void
    {
        if (null === $value) {
            putenv($name);
            unset($_SERVER[$name], $_ENV[$name]);

            return;
        }
        putenv($name.'='.$value);
        $_SERVER[$name] = $_ENV[$name] = $value;
    }

    private function token(string $sub = 'user_one', string $aud = 'smartsalesai', ?string $jti = null, int $exp = 60): string
    {
        $now = time();
        $body = rtrim(strtr(base64_encode((string) json_encode([
            'v' => 1, 'aud' => $aud, 'iss' => 'remix', 'sub' => $sub, 'email' => $sub.'@hosted.test', 'name' => ucfirst($sub),
            'iat' => $now, 'exp' => $now + $exp, 'jti' => $jti ?? bin2hex(random_bytes(8)),
        ])), '+/', '-_'), '=');

        return $body.'.'.rtrim(strtr(base64_encode(hash_hmac('sha256', $body, self::SECRET, true)), '+/', '-_'), '=');
    }

    private function signInAs(string $sub = 'user_one'): void
    {
        $this->client->request('GET', '/api/host/sso/exchange', ['token' => $this->token($sub)]);
        self::assertResponseStatusCodeSame(302);
    }

    private function members(): int
    {
        return (int) $this->service(EntityManagerInterface::class)->getRepository(Member::class)->count([]);
    }

    /** @param array<string, string> $headers */
    private function json(string $method, string $uri, array $body = [], array $headers = []): array
    {
        $server = ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'];
        foreach ($headers as $name => $value) {
            $server['HTTP_'.strtoupper(str_replace('-', '_', $name))] = $value;
        }
        $this->client->request($method, $uri, [], [], $server, [] === $body ? '' : (string) json_encode($body));

        return (array) json_decode((string) $this->client->getResponse()->getContent(), true);
    }

    private function reachTheAccountStep(): void
    {
        $this->client->request('GET', '/welcome?lang=en');
        $this->submit('Get started', ['language[language]' => 'en']);
        self::assertResponseRedirects('/welcome/account');
        $this->client->followRedirect();
    }

    public function testThePublicManagerRegistrationIsUnreachableWhenHosted(): void
    {
        // Anonymous, the first-run onboarding is closed altogether; nothing can create a first manager.
        $this->client->request('GET', '/welcome?lang=en');
        self::assertResponseStatusCodeSame(403);
        self::assertStringNotContainsString('Create my account', (string) $this->client->getResponse()->getContent());

        $this->client->request('POST', '/welcome/account', ['account' => ['name' => 'Eve', 'email' => 'eve@evil.test', 'password' => 'password-123', 'profile' => 'Sales manager.']]);
        self::assertResponseStatusCodeSame(403);
        self::assertSame(0, $this->members(), 'No public form may create the first manager of a hosted instance.');
    }

    public function testAHostedCustomerHasNoSecondSignIn(): void
    {
        $this->setEnv('SMARTSALES_PARENT_URL', 'https://smartvid.example/app');
        foreach ([['GET', '/login'], ['POST', '/login'], ['GET', '/login/link'], ['GET', '/login/link?user=a&hash=b&expires=1'], ['GET', '/join/'.str_repeat('a', 48)], ['POST', '/join/'.str_repeat('a', 48)]] as [$method, $uri]) {
            $this->client->request($method, $uri, 'POST' === $method ? ['_username' => 'a@b.test', '_password' => 'x'] : []);
            $res = $this->client->getResponse();
            self::assertSame(403, $res->getStatusCode(), $method.' '.$uri);
            self::assertStringContainsString('no-store', (string) $res->headers->get('Cache-Control'));
            self::assertStringContainsString('smartsales:reauth', (string) $res->getContent());
            self::assertStringNotContainsString('type="password"', (string) $res->getContent());
            self::assertStringNotContainsString('Sign in with', (string) $res->getContent());
            self::assertStringContainsString('href="https://smartvid.example/app"', (string) $res->getContent());
            self::assertStringNotContainsString('type="password"', (string) $res->getContent(), $uri);
        }
        self::assertSame(0, $this->members());
        $this->setEnv('SMARTSALES_PARENT_URL', null);
    }

    public function testAHostedWorkspaceNeverOffersOrLoadsTheExampleCompany(): void
    {
        $this->signInAs('user_demo');
        $this->client->request('GET', '/welcome?lang=en');
        $this->submit('Get started', ['language[language]' => 'en']);
        $this->client->followRedirects();
        $this->client->request('GET', '/welcome/company');
        self::assertResponseIsSuccessful();
        $html = (string) $this->client->getResponse()->getContent();
        self::assertStringNotContainsString('value="example"', $html, 'No "Load the example" button in a customer workspace.');
        self::assertStringNotContainsString('example company', mb_strtolower($html));

        // A hand-made request that posts the example action with the real form fields and token is refused as an example.
        $form = $this->client->getCrawler()->filter('form')->reduce(static fn ($n) => $n->filter('[name$="[name]"]')->count() > 0)->form();
        $values = $form->getPhpValues();
        $values['action'] = 'example';
        $this->client->request($form->getMethod(), $form->getUri(), $values);
        $em = $this->service(EntityManagerInterface::class);
        self::assertSame(0, $em->getRepository(Scenario::class)->count([]), 'No example library may be created for a customer.');
        $company = $em->getRepository(\App\Entity\Company::class)->findOneBy([]);
        self::assertNotNull($company);
        self::assertNull($company->website, 'No example website was copied into the workspace.');
        self::assertSame(\App\Onboarding\OnboardingStep::Company, $company->step, 'The customer stays on their own company step.');
    }

    public function testTheHandoverStillSignsInAndOnboardingStaysOpenToThatCustomer(): void
    {
        $this->signInAs('user_one');
        $this->client->request('GET', '/welcome?lang=en');
        self::assertNotSame(403, $this->client->getResponse()->getStatusCode());
        $this->client->request('GET', '/login');
        self::assertResponseStatusCodeSame(403, 'Even signed in, the pod\'s own sign-in page stays closed.');
    }

    public function testTheRegistrationFormExistsOnAStandaloneInstance(): void
    {
        $this->setEnv('SMARTSALES_HOSTED', null);
        $this->reachTheAccountStep();

        self::assertResponseIsSuccessful();
        self::assertSelectorExists('form[name=account]');
        self::assertStringContainsString('Create my account', (string) $this->client->getResponse()->getContent());
    }

    public function testTheBackendAnswersWithoutASessionWith401OrARedirect(): void
    {
        // Pages go to the sign-in; JSON endpoints answer a JSON 401 (never a redirect a fetch() cannot tell from an outage).
        foreach (['/', '/settings', '/team', '/library', '/settings/ai-key'] as $page) {
            $this->client->request('GET', $page);
            self::assertTrue($this->client->getResponse()->isRedirect(), $page);
            self::assertStringNotContainsString('/api/host/sso', (string) $this->client->getResponse()->headers->get('Location'));
        }

        foreach ([['GET', '/api/host/key'], ['GET', '/api/host/training-summary']] as [$method, $uri]) {
            $body = $this->json($method, $uri);
            self::assertResponseStatusCodeSame(401, $uri);
            self::assertSame('not_signed_in', $body['error'] ?? null, $uri);
            self::assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'), $uri);
        }
        foreach (['PUT', 'DELETE'] as $method) {
            $this->json($method, '/api/host/key', ['key' => 'sk-whatever-0123456789abcdef']);
            self::assertResponseStatusCodeSame(401, $method);
        }
        self::assertSame(0, $this->members());
    }

    public function testTheHealthProbeAndTheReauthBridgeNeedNoSession(): void
    {
        $this->client->request('GET', '/health');
        self::assertResponseIsSuccessful();

        $this->client->request('GET', '/api/host/reauth');
        self::assertResponseIsSuccessful();
        self::assertStringContainsString('smartsales:reauth', (string) $this->client->getResponse()->getContent());
        self::assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));
    }

    public function testTheSignInLinkWorksOnceAndOnlyWithTheRightToken(): void
    {
        $token = $this->token('user_one');
        $this->client->request('GET', '/api/host/sso/exchange', ['token' => $token]);
        self::assertResponseRedirects('/');
        self::assertSame(1, $this->members());

        // Replay of the same link, a key token, a forged one and none at all: all refused with a plain 403 that never echoes the token.
        $this->client->restart();
        foreach ([$token, $this->token('user_one', 'smartsales-key'), substr($token, 0, -3).'abc', ''] as $bad) {
            $this->client->request('GET', '/api/host/sso/exchange', ['token' => $bad]);
            self::assertResponseStatusCodeSame(403);
            self::assertStringNotContainsString($bad ?: 'never-empty-needle', (string) $this->client->getResponse()->getContent());
            self::assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));
        }

        // Still not signed in.
        $this->json('GET', '/api/host/key');
        self::assertResponseStatusCodeSame(401);
    }

    public function testASignedInCustomerManagesOnlyTheirOwnKeyWithoutEverReadingItBack(): void
    {
        $this->signInAs('user_one');
        $secret = 'sk-customer-aaaaaaaaaaaaaaaaaaaaaaaa';

        $status = $this->json('GET', '/api/host/key');
        self::assertResponseIsSuccessful();
        self::assertFalse($status['configured']);
        self::assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));

        $saved = $this->json('PUT', '/api/host/key', ['key' => $secret]);
        self::assertResponseIsSuccessful();
        self::assertTrue($saved['configured']);
        self::assertSame('••••aaaa', $saved['mask']);
        self::assertSame('unverified', $saved['status'], 'The provider was unreachable: saved, but marked unverified.');
        self::assertStringNotContainsString($secret, (string) $this->client->getResponse()->getContent());
        self::assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));

        $again = $this->json('GET', '/api/host/key');
        self::assertSame('••••aaaa', $again['mask']);
        self::assertStringNotContainsString($secret, (string) $this->client->getResponse()->getContent());

        // The in-app page (same tenant store) shows the mask only, with no-store.
        $this->client->request('GET', '/settings/ai-key');
        self::assertStringNotContainsString($secret, (string) $this->client->getResponse()->getContent());
        self::assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));

        // Another customer sees nothing of it.
        $this->client->restart();
        $this->signInAs('user_two');
        $other = $this->json('GET', '/api/host/key');
        self::assertFalse($other['configured']);
        self::assertNull($other['mask']);

        $this->json('DELETE', '/api/host/key');
        $this->client->restart();
        $this->signInAs('user_one');
        self::assertTrue($this->json('GET', '/api/host/key')['configured'], 'user_two\'s DELETE removed user_one\'s key');

        $deleted = $this->json('DELETE', '/api/host/key');
        self::assertFalse($deleted['configured']);
    }

    public function testTheKeyEndpointRefusesCrossOriginAndNonJsonWrites(): void
    {
        $this->signInAs('user_one');
        $key = ['key' => 'sk-customer-aaaaaaaaaaaaaaaaaaaaaaaa'];

        $this->json('PUT', '/api/host/key', $key, ['Origin' => 'https://evil.example']);
        self::assertResponseStatusCodeSame(403);

        $this->client->request('PUT', '/api/host/key', [], [], ['CONTENT_TYPE' => 'text/plain'], 'key=x');
        self::assertResponseStatusCodeSame(415);

        $this->json('PUT', '/api/host/key', ['key' => ' ']);
        self::assertResponseStatusCodeSame(400);
        self::assertFalse($this->json('GET', '/api/host/key')['configured']);
    }

    public function testLogoutEndsTheSessionAndTheTenant(): void
    {
        $this->signInAs('user_one');
        $this->json('GET', '/api/host/key');
        self::assertResponseIsSuccessful();

        // Not from another origin, and not from a request that names no origin at all.
        $this->json('POST', '/api/host/logout', [], ['Origin' => 'https://evil.example']);
        self::assertResponseStatusCodeSame(403);
        $this->json('POST', '/api/host/logout');
        self::assertResponseStatusCodeSame(403);
        $this->client->request('GET', '/api/host/logout');
        self::assertResponseStatusCodeSame(405);
        $this->json('GET', '/api/host/key');
        self::assertResponseIsSuccessful('The refused attempts did not sign anyone out.');

        $answer = $this->json('POST', '/api/host/logout', [], ['Origin' => 'http://localhost']);
        self::assertResponseIsSuccessful();
        self::assertFalse($answer['signedIn']);
        self::assertStringContainsString('no-store', (string) $this->client->getResponse()->headers->get('Cache-Control'));
        self::assertNull(TenantContext::current(), 'The tenant does not outlive the request.');

        // The same cookie is now worthless.
        $this->json('GET', '/api/host/key');
        self::assertResponseStatusCodeSame(401);
        $this->client->request('GET', '/');
        self::assertTrue($this->client->getResponse()->isRedirect());
        self::assertStringContainsString('/login', (string) $this->client->getResponse()->headers->get('Location'));

        // Logging out twice is harmless; and the studio can sign in again with a fresh link (re-auth).
        $this->json('POST', '/api/host/logout', [], ['Sec-Fetch-Site' => 'same-origin']);
        self::assertResponseIsSuccessful();
        $this->signInAs('user_one');
        $this->json('GET', '/api/host/key');
        self::assertResponseIsSuccessful();
    }
}
