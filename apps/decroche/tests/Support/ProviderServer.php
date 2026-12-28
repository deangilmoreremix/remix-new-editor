<?php

declare(strict_types=1);

namespace App\Tests\Support;

/**
 * A real, local, TLS OpenAI-compatible provider (tests/Support/provider-server.mjs, run with Node) the app talks to through its
 * own HTTP client and platform. It records every request it receives, with credentials redacted (a key is reported by its
 * fingerprint and mask only), and answers what the test scripts: completions, SSE, 401, 429, 500, malformed JSON, redirects,
 * slow answers.
 *
 * TLS is real: a throw-away self-signed certificate for localhost/127.0.0.1 is generated per run and trusted ONLY through the
 * test environment's `framework.http_client.default_options.cafile` (config/packages/framework.yaml, when@test, fed by
 * PROVIDER_TEST_CA). Nothing in the application's credential guard (https + approved host only) is relaxed for tests.
 *
 * A test class calls ProviderServer::start() once, activate() in setUp() (before the kernel boots, because the container reads
 * these variables) and deactivate() in tearDown().
 */
final class ProviderServer
{
    private const CTL_TOKEN = 'ctl-token-for-tests';

    private static ?self $shared = null;

    /** @var array<string, string|false> the environment as it was before activate() */
    private array $saved = [];

    private function __construct(
        private readonly mixed $process,
        public readonly int $port,
        public readonly string $directory,
    ) {
    }

    /** @throws \RuntimeException when Node or the openssl extension is not available (the caller skips the test) */
    public static function start(): self
    {
        if (null !== self::$shared) {
            return self::$shared;
        }
        $node = trim((string) shell_exec('command -v node 2>/dev/null'));
        if ('' === $node || !\extension_loaded('openssl')) {
            throw new \RuntimeException('The provider test server needs Node and the openssl extension.');
        }

        $dir = sys_get_temp_dir().'/provider-server-'.bin2hex(random_bytes(6));
        mkdir($dir, 0700);
        self::certificate($dir);

        $process = proc_open(
            [$node, __DIR__.'/provider-server.mjs', '--cert', $dir.'/cert.pem', '--key', $dir.'/key.pem', '--ready', $dir.'/ready.json', '--ctl-token', self::CTL_TOKEN],
            [0 => ['file', '/dev/null', 'r'], 1 => ['file', $dir.'/out.log', 'w'], 2 => ['file', $dir.'/err.log', 'w']],
            $pipes,
        );
        if (!\is_resource($process)) {
            throw new \RuntimeException('Cannot start the provider test server.');
        }
        for ($i = 0; $i < 100 && !is_file($dir.'/ready.json'); ++$i) {
            usleep(50_000);
        }
        if (!is_file($dir.'/ready.json')) {
            throw new \RuntimeException('The provider test server did not start: '.@file_get_contents($dir.'/err.log'));
        }
        $port = (int) (json_decode((string) file_get_contents($dir.'/ready.json'), true)['port'] ?? 0);

        self::$shared = new self($process, $port, $dir);
        register_shutdown_function(static fn () => self::$shared?->stop());

        return self::$shared;
    }

    public function stop(): void
    {
        if (\is_resource($this->process)) {
            proc_terminate($this->process);
            proc_close($this->process);
        }
        foreach (['cert.pem', 'key.pem', 'ready.json', 'out.log', 'err.log'] as $file) {
            @unlink($this->directory.'/'.$file);
        }
        @rmdir($this->directory);
        self::$shared = null;
    }

    /** The AI_BASE_URL the app is configured with: https, host "localhost" (an approved credential host), path /v1. */
    public function baseUrl(string $host = 'localhost'): string
    {
        return \sprintf('https://%s:%d/v1', $host, $this->port);
    }

    public function caFile(): string
    {
        return $this->directory.'/cert.pem';
    }

    /**
     * Points the application at this server: AI_BASE_URL, the test CA, the real platform (instead of the scripted one).
     *
     * @param array<string, string> $env more variables (AI_PROVIDER_MODE, AI_PERSONA_MODEL, …)
     */
    public function activate(array $env = []): void
    {
        $env += [
            'PROVIDER_TEST_REAL' => '1',
            'PROVIDER_TEST_CA' => $this->caFile(),
            'AI_BASE_URL' => $this->baseUrl(),
            'AI_COMPLETIONS_PATH' => '/chat/completions',
            'AI_API_KEY' => '',
            'AI_ALLOWED_CREDENTIAL_HOSTS' => '',
            'AI_PERSONA_MODEL' => 'gpt-5.4-mini',
            'AI_COACH_MODEL' => 'gpt-5.4-mini',
            'AI_WRITER_MODEL' => 'gpt-5.4-mini',
            'AI_PERSONA_REASONING' => 'low',
            'AI_COACH_REASONING' => 'medium',
            'AI_WRITER_REASONING' => 'high',
        ];
        foreach ($env as $name => $value) {
            $this->saved[$name] ??= $_SERVER[$name] ?? $_ENV[$name] ?? getenv($name);
            self::set($name, $value);
        }
    }

    public function deactivate(): void
    {
        foreach ($this->saved as $name => $value) {
            self::set($name, false === $value ? null : $value);
        }
        $this->saved = [];
    }

    /** @param list<array<string, mixed>> $rules see the header of provider-server.mjs */
    public function script(array $rules): void
    {
        $this->control('POST', '/__ctl/script', ['rules' => $rules]);
    }

    public function reset(): void
    {
        $this->control('POST', '/__ctl/reset');
    }

    /**
     * Every request the provider received since the last reset(), credentials redacted.
     *
     * @return list<array{n:int, method:string, path:string, query:string, headers:array<string,string>, key:?array{fingerprint:string,mask:string}, bodyContainsCredential:bool, urlContainsCredential:bool, body:mixed}>
     */
    public function requests(): array
    {
        return $this->control('GET', '/__ctl/requests');
    }

    /** Only the model calls (not the key validation GET /models). @return list<array<string, mixed>> */
    public function completions(): array
    {
        return array_values(array_filter($this->requests(), static fn (array $r): bool => 'POST' === $r['method'] && str_ends_with($r['path'], '/chat/completions')));
    }

    /** How a key is identified in the log. */
    public static function fingerprint(string $key): string
    {
        return substr(hash('sha256', $key), 0, 12);
    }

    private static function set(string $name, ?string $value): void
    {
        if (null === $value) {
            unset($_SERVER[$name], $_ENV[$name]);
            putenv($name);

            return;
        }
        $_SERVER[$name] = $_ENV[$name] = $value;
        putenv($name.'='.$value);
    }

    /** @return mixed */
    private function control(string $method, string $path, ?array $body = null): mixed
    {
        $curl = curl_init('https://127.0.0.1:'.$this->port.$path);
        curl_setopt_array($curl, [
            \CURLOPT_CUSTOMREQUEST => $method,
            \CURLOPT_RETURNTRANSFER => true,
            \CURLOPT_CAINFO => $this->caFile(),
            \CURLOPT_HTTPHEADER => ['X-Ctl: '.self::CTL_TOKEN, 'Content-Type: application/json'],
            \CURLOPT_TIMEOUT => 10,
        ]);
        if (null !== $body) {
            curl_setopt($curl, \CURLOPT_POSTFIELDS, json_encode($body, \JSON_THROW_ON_ERROR));
        }
        $answer = curl_exec($curl);
        $error = curl_error($curl);
        curl_close($curl);
        if (false === $answer) {
            throw new \RuntimeException('Provider test server control failed: '.$error);
        }

        return json_decode((string) $answer, true);
    }

    private static function certificate(string $dir): void
    {
        $config = $dir.'/openssl.cnf';
        file_put_contents($config, "[req]\ndistinguished_name=dn\nx509_extensions=v3\nprompt=no\n[dn]\nCN=localhost\n[v3]\nsubjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=CA:TRUE\nkeyUsage=digitalSignature,keyCertSign,keyEncipherment\nextendedKeyUsage=serverAuth\n");
        $options = ['config' => $config, 'x509_extensions' => 'v3', 'digest_alg' => 'sha256', 'private_key_bits' => 2048, 'private_key_type' => \OPENSSL_KEYTYPE_RSA];
        $key = openssl_pkey_new($options) ?: throw new \RuntimeException('openssl_pkey_new failed');
        $csr = openssl_csr_new(['commonName' => 'localhost'], $key, $options) ?: throw new \RuntimeException('openssl_csr_new failed');
        $cert = openssl_csr_sign($csr, null, $key, 2, $options) ?: throw new \RuntimeException('openssl_csr_sign failed');
        openssl_x509_export($cert, $certPem);
        openssl_pkey_export($key, $keyPem, null, $options);
        file_put_contents($dir.'/cert.pem', $certPem);
        file_put_contents($dir.'/key.pem', $keyPem);
        chmod($dir.'/key.pem', 0600);
        @unlink($config);
    }
}
