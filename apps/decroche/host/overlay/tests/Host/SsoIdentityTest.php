<?php

declare(strict_types=1);

namespace App\Tests\Host;

use App\Entity\Company;
use App\Entity\Member;
use App\Host\Tenant;
use App\Tests\Functional\FunctionalTestCase;
use Doctrine\ORM\EntityManagerInterface;

/**
 * How a verified SmartVideo (Clerk) identity maps to a workspace on the pod: one Clerk user id is one tenant, one company and one
 * owner member, for ever; the e-mail is a mutable attribute of that identity, never its key; an address that belongs to another
 * customer's workspace is refused. (Clerk organization ids are not part of the contract: SmartVideo has no organization concept.)
 * Real sign-in handshakes through the HTTP kernel with locally signed tokens. Needs the patched tree.
 */
final class SsoIdentityTest extends FunctionalTestCase
{
    use HostFixtures;

    /** @var array<string, string|false> */
    private array $saved = [];

    protected function setUp(): void
    {
        foreach ($this->hostedEnv() as $name => $value) {
            $this->saved[$name] = $_SERVER[$name] ?? (getenv($name) ?: false);
            $_SERVER[$name] = $_ENV[$name] = $value;
            putenv($name.'='.$value);
        }
        parent::setUp();
    }

    protected function tearDown(): void
    {
        foreach ($this->saved as $name => $value) {
            if (false === $value) {
                unset($_SERVER[$name], $_ENV[$name]);
                putenv($name);
            } else {
                $_SERVER[$name] = $_ENV[$name] = $value;
                putenv($name.'='.$value);
            }
        }
        parent::tearDown();
    }

    /** @return array{tenants:int, companies:int, members:int} */
    private function counts(): array
    {
        $em = $this->service(EntityManagerInterface::class);
        $em->clear();

        return [
            'tenants' => (int) $em->getConnection()->fetchOne('SELECT COUNT(*) FROM tenant'),
            'companies' => (int) $em->getConnection()->fetchOne('SELECT COUNT(*) FROM company'),
            'members' => (int) $em->getConnection()->fetchOne('SELECT COUNT(*) FROM member'),
        ];
    }

    public function testOneClerkIdentityIsOneTenantOneCompanyOneOwner(): void
    {
        foreach ([1, 2, 3] as $_) {
            $this->client->restart();
            $this->signInThroughSso('user_ada', 'ada@hosted.test');
        }

        self::assertSame(['tenants' => 1, 'companies' => 1, 'members' => 1], $this->counts());

        $this->client->restart();
        $this->signInThroughSso('user_bob', 'bob@hosted.test');
        self::assertSame(['tenants' => 2, 'companies' => 2, 'members' => 2], $this->counts());
    }

    public function testTheEmailIsCaseAndWhitespaceInsensitive(): void
    {
        $this->signInThroughSso('user_ada', 'Ada@Hosted.TEST');
        $this->client->restart();
        $this->signInThroughSso('user_ada', 'ada@hosted.test');

        self::assertSame(['tenants' => 1, 'companies' => 1, 'members' => 1], $this->counts());
        self::assertSame('ada@hosted.test', $this->service(EntityManagerInterface::class)->getRepository(Tenant::class)->findOneBy(['externalId' => 'user_ada'])->email);
    }

    public function testChangingTheClerkEmailKeepsTheWorkspaceAndItsData(): void
    {
        $this->signInThroughSso('user_ada', 'ada@old.test');
        $tenant = $this->onboard('user_ada');
        $em = $this->service(EntityManagerInterface::class);
        $ownerId = $em->getRepository(Member::class)->findOneBy(['tenant' => $tenant])->id;
        $companyId = $em->getRepository(Company::class)->findOneBy(['tenant' => $tenant])->id;

        // She changes her primary address in Clerk, verifies it, and opens SmartSales again.
        $this->client->restart();
        $this->signInThroughSso('user_ada', 'ada@new.test');
        self::assertResponseRedirects('/');
        $this->client->followRedirect();
        self::assertResponseIsSuccessful();

        self::assertSame(['tenants' => 1, 'companies' => 1, 'members' => 1], $this->counts(), 'no second manager, no second workspace');
        $em->clear();
        $tenant = $em->getRepository(Tenant::class)->findOneBy(['externalId' => 'user_ada']);
        self::assertSame('ada@new.test', $tenant->email, 'the tenant follows the identity');
        self::assertSame($ownerId, $em->getRepository(Member::class)->findOneBy(['tenant' => $tenant])->id, 'she is signed in as the same owner, with her history');
        self::assertSame($companyId, $em->getRepository(Company::class)->findOneBy(['tenant' => $tenant])->id);
    }

    public function testAnAddressOwnedByAnotherWorkspaceIsRefusedAndLeavesNothingBehind(): void
    {
        $this->signInThroughSso('user_ada', 'shared@hosted.test');
        $before = $this->counts();

        $this->client->restart();
        $this->client->request('GET', '/api/host/sso/exchange', ['token' => $this->ssoToken('user_eve', email: 'SHARED@hosted.test')]);
        self::assertResponseStatusCodeSame(403);
        self::assertStringNotContainsString('shared@hosted.test', (string) $this->client->getResponse()->getContent());
        self::assertArrayNotHasKey('set-cookie', array_change_key_case($this->client->getResponse()->headers->allPreserveCase()), 'no session was started');

        self::assertSame($before, $this->counts(), 'the refused identity left no tenant, company or member behind');
        $this->jsonRequest('GET', '/api/host/key');
        self::assertResponseStatusCodeSame(401);
    }

    public function testASecondCustomerCannotTakeOverAnExistingOwnersAccountByEmailAfterTheyChangedIt(): void
    {
        // Ada moves from old@ to new@; Eve then signs in with Clerk id user_eve and the address Ada USED to have: that is a free address
        // for the pod only if no member keeps it, and Ada's owner member is never reassigned to Eve.
        $this->signInThroughSso('user_ada', 'old@hosted.test');
        $this->client->restart();
        $this->signInThroughSso('user_ada', 'new@hosted.test');
        $this->client->restart();
        $this->client->request('GET', '/api/host/sso/exchange', ['token' => $this->ssoToken('user_eve', email: 'old@hosted.test')]);

        $em = $this->service(EntityManagerInterface::class);
        $em->clear();
        $ada = $em->getRepository(Tenant::class)->findOneBy(['externalId' => 'user_ada']);
        $owner = $em->getRepository(Member::class)->findOneBy(['tenant' => $ada]);
        self::assertSame($ada->id, $owner->tenant?->id, 'Ada\'s owner still belongs to Ada');
        $eve = $em->getRepository(Tenant::class)->findOneBy(['externalId' => 'user_eve']);
        if (null !== $eve) {
            self::assertNotSame($owner->id, $em->getRepository(Member::class)->findOneBy(['tenant' => $eve])?->id, 'never the same member in two workspaces');
        }
    }
}
