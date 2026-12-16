<?php

declare(strict_types=1);

namespace App\Tests\Unit\Command;

use App\Ai\OpenAiKeyCrypto;
use App\Command\RotateOpenAiKeyCommand;
use App\Tests\Fake\FakeTenantCredentials;
use App\Tests\Fake\InMemoryOpenAiKeyRepository;
use App\Tests\Unit\Ai\OpenAiKeyCryptoTest;
use PHPUnit\Framework\TestCase;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\ArrayInput;
use Symfony\Component\Console\Output\BufferedOutput;
use Symfony\Component\Console\Style\SymfonyStyle;

/** `app:openai-key:rotate`: rows move to the primary key, nothing unreadable is ever overwritten. */
final class RotateOpenAiKeyCommandTest extends TestCase
{
    private BufferedOutput $output;

    private function rotate(OpenAiKeyCrypto $crypto, InMemoryOpenAiKeyRepository $repository, bool $dryRun = false): int
    {
        $this->output = new BufferedOutput();

        return (new RotateOpenAiKeyCommand($crypto, $repository, [new FakeTenantCredentials()]))(new SymfonyStyle(new ArrayInput([]), $this->output), $dryRun);
    }

    public function testRowsAreReEncryptedUnderThePrimaryKeyAndTheOldKeyCanBeDropped(): void
    {
        $old = new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(1));
        $repository = new InMemoryOpenAiKeyRepository();
        $repository->saveEncrypted($old->encrypt('sk-instance-iiiiiiiiii'));
        $repository->saveEncrypted($old->encrypt('sk-acme-aaaaaaaaaaaa'), 'acme');
        $before = $repository->rows;

        $rotating = new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(2), null, OpenAiKeyCryptoTest::key(1));

        self::assertSame(Command::SUCCESS, $this->rotate($rotating, $repository));
        self::assertStringContainsString('2 re-encrypted, 0 already current, 0 unreadable', $this->output->fetch());
        self::assertNotSame($before, $repository->rows);

        $new = new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(2));
        self::assertSame('sk-instance-iiiiiiiiii', $new->decrypt((string) $repository->findEncrypted()));
        self::assertSame('sk-acme-aaaaaaaaaaaa', $new->decrypt((string) $repository->findEncrypted('acme')));

        // Idempotent: a second run has nothing left to do.
        $after = $repository->rows;
        self::assertSame(Command::SUCCESS, $this->rotate($rotating, $repository));
        self::assertStringContainsString('0 re-encrypted, 2 already current', $this->output->fetch());
        self::assertSame($after, $repository->rows);
    }

    public function testDryRunChangesNothing(): void
    {
        $repository = new InMemoryOpenAiKeyRepository();
        $repository->saveEncrypted((new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(1)))->encrypt('sk-instance-iiiiiiiiii'));
        $before = $repository->rows;

        self::assertSame(Command::SUCCESS, $this->rotate(new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(2), null, OpenAiKeyCryptoTest::key(1)), $repository, dryRun: true));

        self::assertStringContainsString('Dry run: 1 re-encrypted', $this->output->fetch());
        self::assertSame($before, $repository->rows);
    }

    public function testARowNoKeyCanReadIsReportedAndLeftExactlyAsItWas(): void
    {
        $repository = new InMemoryOpenAiKeyRepository();
        $repository->saveEncrypted((new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(9)))->encrypt('sk-lost-xxxxxxxxxxxx'));
        $repository->saveEncrypted('garbage', 'acme');
        $before = $repository->rows;

        self::assertSame(Command::FAILURE, $this->rotate(new OpenAiKeyCrypto(OpenAiKeyCryptoTest::key(2), null, OpenAiKeyCryptoTest::key(1)), $repository));

        self::assertStringContainsString('2 unreadable', $this->output->fetch());
        self::assertSame($before, $repository->rows);
    }

    public function testWithoutAUsableEncryptionKeyItRefuses(): void
    {
        $repository = new InMemoryOpenAiKeyRepository();
        $repository->saveEncrypted('whatever');

        self::assertSame(Command::FAILURE, $this->rotate(new OpenAiKeyCrypto(''), $repository));
        self::assertSame(['' => 'whatever'], $repository->rows);
    }
}
