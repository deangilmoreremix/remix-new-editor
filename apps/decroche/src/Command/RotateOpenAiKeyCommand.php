<?php

declare(strict_types=1);

namespace App\Command;

use App\Ai\OpenAiKeyCrypto;
use App\Ai\OpenAiKeyException;
use App\Ai\TenantCredentialProvider;
use App\Repository\OpenAiKeyRepository;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Attribute\Option;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Style\SymfonyStyle;
use Symfony\Component\DependencyInjection\Attribute\AutowireIterator;

/**
 * Re-encrypts every stored OpenAI key under the primary encryption key.
 *
 * Rotation: put the new key in SMARTSALES_OPENAI_KEY_ENCRYPTION_KEY (or OPENAI_ENCRYPTION_KEY), move the old one to
 * OPENAI_ENCRYPTION_KEY_PREVIOUS, run this command, then remove the old key from PREVIOUS. Idempotent: rows already under
 * the primary key are left alone. A row no known key can read is reported, never deleted or overwritten.
 */
#[AsCommand(name: 'app:openai-key:rotate', description: 'Re-encrypts the stored OpenAI keys under the primary encryption key.')]
final readonly class RotateOpenAiKeyCommand
{
    /** @param iterable<TenantCredentialProvider> $tenantProviders */
    public function __construct(
        private OpenAiKeyCrypto $crypto,
        private OpenAiKeyRepository $repository,
        #[AutowireIterator('app.ai.tenant_credentials')]
        private iterable $tenantProviders = [],
    ) {
    }

    public function __invoke(
        SymfonyStyle $io,
        #[Option(description: 'Only count what would be re-encrypted')] bool $dryRun = false,
    ): int {
        if (!$this->crypto->isAvailable()) {
            $io->error($this->crypto->error() ?? 'No encryption key is set.');

            return Command::FAILURE;
        }

        $rotated = $current = $failed = 0;
        foreach ($this->repository->all() as $row) {
            if ($this->crypto->isCurrent($row['encrypted'])) {
                ++$current;
                continue;
            }
            try {
                $new = $this->crypto->reencrypt($row['encrypted']);
            } catch (OpenAiKeyException) {
                ++$failed;
                continue;
            }
            if (!$dryRun) {
                $this->repository->saveEncrypted($new, $row['customerId']);
            }
            ++$rotated;
        }

        foreach ($this->tenantProviders as $provider) {
            $result = $provider->reencryptAll($this->crypto, $dryRun);
            $rotated += $result['rotated'];
            $current += $result['current'];
            $failed += $result['failed'];
        }

        $io->writeln(\sprintf('%s: %d re-encrypted, %d already current, %d unreadable.', $dryRun ? 'Dry run' : 'Done', $rotated, $current, $failed));

        return 0 === $failed ? Command::SUCCESS : Command::FAILURE;
    }
}
