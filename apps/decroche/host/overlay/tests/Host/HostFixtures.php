<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Demo\DemoCompany;
use App\Entity\Member;
use App\Enum\Language;
use App\Host\Tenant;
use App\Host\TenantContext;
use App\Repository\CompanyRepository;
use Doctrine\ORM\EntityManagerInterface;
use Psr\Clock\ClockInterface;

/**
 * Helpers for tests of the hosted deployment (patched tree): the environment a hosted instance runs with, locally signed SSO tokens,
 * and a workspace that is onboarded so its pages render. Used by a test case that extends FunctionalTestCase.
 */
trait HostFixtures
{
    private const SSO_SECRET = 'hosted-sso-secret-0123456789abcdef0123456789';

    /** @return array<string, string> the environment of a hosted instance */
    private function hostedEnv(): array
    {
        return ['SMARTSALES_HOSTED' => '1', 'SMARTSALES_SSO_SECRET' => self::SSO_SECRET];
    }

    /** A token signed the way src/lib/smartsalesToken.ts signs it. */
    private function ssoToken(string $sub, string $aud = 'smartsalesai', ?string $email = null, int $exp = 60, ?string $jti = null, string $secret = self::SSO_SECRET, string $iss = 'remix', ?int $iat = null): string
    {
        $now = $iat ?? time();
        $body = rtrim(strtr(base64_encode((string) json_encode([
            'v' => 1, 'aud' => $aud, 'iss' => $iss, 'sub' => $sub, 'email' => $email ?? $sub.'@hosted.test', 'name' => ucfirst($sub),
            'iat' => $now, 'exp' => $now + $exp, 'jti' => $jti ?? bin2hex(random_bytes(8)),
        ])), '+/', '-_'), '=');

        return $body.'.'.rtrim(strtr(base64_encode(hash_hmac('sha256', $body, $secret, true)), '+/', '-_'), '=');
    }

    /** The real sign-in handshake: exchange a fresh token for a session. */
    private function signInThroughSso(string $sub, ?string $email = null): void
    {
        $this->client->request('GET', '/api/host/sso/exchange', ['token' => $this->ssoToken($sub, email: $email)]);
        self::assertResponseStatusCodeSame(302);
    }

    /** Onboards the workspace of this Clerk user (the example company and its situations, a profile) so that calls can be drawn. */
    private function onboard(string $sub): Tenant
    {
        $em = $this->service(EntityManagerInterface::class);
        $tenant = $em->getRepository(Tenant::class)->findOneBy(['externalId' => $sub]) ?? throw new \LogicException('Not provisioned: '.$sub);
        TenantContext::runAs($tenant, function () use ($em, $tenant): void {
            $manager = $em->getRepository(Member::class)->findOneBy(['tenant' => $tenant]);
            $manager->profile = 'Runs the workspace.';
            $company = $this->service(CompanyRepository::class)->get();
            $company->language = Language::English;
            $demo = $this->service(DemoCompany::class);
            $demo->apply($company);
            $demo->loadLibrary(Language::English);
            $company->completeOnboarding($this->service(ClockInterface::class)->now());
            $em->flush();
        });

        return $tenant;
    }

    /** @param array<string, string> $headers */
    private function jsonRequest(string $method, string $uri, array $body = [], array $headers = []): array
    {
        $server = ['CONTENT_TYPE' => 'application/json', 'HTTP_ACCEPT' => 'application/json'];
        foreach ($headers as $name => $value) {
            $server['HTTP_'.strtoupper(str_replace('-', '_', $name))] = $value;
        }
        $this->client->request($method, $uri, [], [], $server, [] === $body ? '' : (string) json_encode($body));

        return (array) json_decode((string) $this->client->getResponse()->getContent(), true);
    }
}
