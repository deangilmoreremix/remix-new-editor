<?php

declare(strict_types=1);

namespace App\Host\Database;

use App\Host\TenantContext;
use Doctrine\DBAL\Driver\Middleware\AbstractConnectionMiddleware;
use Doctrine\DBAL\Driver\Result;
use Doctrine\DBAL\Driver\Statement;

/**
 * Keeps the PostgreSQL session in step with TenantContext, so Row-Level Security sees the same tenant the application does.
 *
 * Before any statement is sent, the session variables `app.tenant_id` and `app.rls_system` are compared with what TenantContext
 * says now and, only if they differ, set in one round trip. Doing it here (rather than where the context is set) means every way
 * the context can change is covered: HostRequestListener, the SSO handshake, `TenantContext::runAs()`, `runAsSystem()`, and the
 * reset at the end of a request: a FrankenPHP worker that keeps this connection for the next customer is put back to "no tenant"
 * by the very first statement of the next request, before it can read anything.
 *
 * A session-level SET is undone when the transaction (or savepoint) it ran in is rolled back, so after a rollback the remembered
 * value is dropped and the next statement sets it again.
 *
 * Needs a session-level connection (direct, or a pooler in session mode). A transaction-mode pooler may hand the next statement
 * to another server session, which would not carry the variables: the host README says not to use one.
 */
final class PostgresSessionConnection extends AbstractConnectionMiddleware
{
    /** @var array{0: string, 1: string}|null what the server session currently holds; null: unknown, set it */
    private ?array $applied = null;

    public function prepare(string $sql): Statement
    {
        $this->sync();

        return parent::prepare($sql);
    }

    public function query(string $sql): Result
    {
        $this->sync();
        $this->watch($sql);

        return parent::query($sql);
    }

    public function exec(string $sql): int|string
    {
        $this->sync();
        $this->watch($sql);

        return parent::exec($sql);
    }

    public function beginTransaction(): void
    {
        // Outside the transaction on purpose: a SET inside it would be undone by its rollback.
        $this->sync();
        parent::beginTransaction();
    }

    public function rollBack(): void
    {
        $this->applied = null;
        parent::rollBack();
    }

    private function watch(string $sql): void
    {
        if (str_starts_with($sql, 'ROLLBACK TO SAVEPOINT')) {
            $this->applied = null;
        }
    }

    private function sync(): void
    {
        $want = [null === ($id = TenantContext::currentId()) ? '' : (string) $id, TenantContext::isSystem() ? 'on' : 'off'];
        if ($this->applied === $want) {
            return;
        }
        // Integers and a fixed word only: nothing here can carry SQL.
        parent::exec(\sprintf("SELECT set_config('app.tenant_id', '%s', false), set_config('app.rls_system', '%s', false)", $want[0], $want[1]));
        $this->applied = $want;
    }
}
