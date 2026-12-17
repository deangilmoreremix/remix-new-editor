<?php

declare(strict_types=1);

namespace App\Host;

use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

/** `php bin/console app:tenant:delete user_2abc... --yes`: erase one customer's workspace (the account-deletion / GDPR path). */
#[AsCommand(name: 'app:tenant:delete', description: 'Erase one customer workspace (tenant) and all of its data. Other tenants are untouched.')]
final class TenantDeleteCommand extends Command
{
    public function __construct(private readonly TenantRepository $tenants, private readonly TenantEraser $eraser)
    {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addArgument('external-id', InputArgument::REQUIRED, 'The Clerk user id of the customer (tenant.external_id)')
            ->addOption('yes', null, InputOption::VALUE_NONE, 'Do not ask for confirmation');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $externalId = (string) $input->getArgument('external-id');
        $tenant = TenantContext::runAsSystem(fn (): ?Tenant => $this->tenants->findForExternalId($externalId));
        if (null === $tenant) {
            $io->error(sprintf('No tenant with external id "%s".', $externalId));

            return Command::FAILURE;
        }
        if (!$input->getOption('yes') && !$io->confirm(sprintf('Erase the workspace of %s <%s> and everything in it?', $tenant->name, $tenant->email), false)) {
            $io->note('Nothing was deleted.');

            return Command::SUCCESS;
        }
        $removed = $this->eraser->erase($tenant);
        $io->success('Erased: '.implode(', ', array_map(static fn (string $t, int $n): string => $n.' '.$t, array_keys($removed), $removed)));

        return Command::SUCCESS;
    }
}
