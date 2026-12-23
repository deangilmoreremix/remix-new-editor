<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Platforms\SQLitePlatform;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * SQLite only: gives the tenant columns the foreign keys the mapping declares, and the tenant its delete semantics.
 *
 * Why it is needed. Version20261214120000/130000 add `tenant_id` with `ALTER TABLE ... ADD COLUMN`, and SQLite cannot add a
 * FOREIGN KEY that way. A migrated database therefore had plain integers where a fresh `doctrine:schema:create` has
 * `FOREIGN KEY (tenant_id) REFERENCES tenant (id) ON DELETE CASCADE`: deleting a tenant left its company, members and
 * invitations behind, still pointing at an id that no longer existed.
 *
 * Delete semantics, per relationship (`ON DELETE`):
 *   tenant      -> company, member, invitation, tenant_api_key   CASCADE   (the workspace and its credentials go with it)
 *   member      -> practice_call (member_id)                     CASCADE   (a call belongs to its seller; upstream)
 *   member      -> mission (assignee_id)                         CASCADE   (a mission for a seller goes with the seller; upstream)
 *   member      -> mission (created_by_id), invitation (invited_by_id), scenario (author_id)   SET NULL   (upstream)
 *   scenario    -> practice_call (scenario_id)                   CASCADE   (upstream)
 *   practice_call -> practice_call (replay_of_id)                SET NULL  (upstream)
 *
 * SET NULL on scenario.author_id is right for ONE company (a departed manager's library stays) but wrong across tenants: a
 * scenario has no tenant column of its own, so once its author is gone it looks like part of the SHARED example library
 * (author NULL) and every other tenant would see it. So deleting a tenant member (directly, or through the tenant's cascade)
 * first removes the scenarios they wrote and the team-wide missions they gave (BEFORE DELETE trigger below); the cascades
 * then do the rest. Nothing else is shared, and no other tenant's row is touched.
 *
 * Existing databases may already hold rows whose tenant was deleted under the old schema (the cascade never ran). They are exactly
 * what the cascade would have removed, so they are removed now (step 1) rather than left to fail the new constraint.
 *
 * Mechanics: SQLite's documented 12-step table rebuild. `PRAGMA foreign_keys` is a no-op inside a transaction, so the migration
 * is non-transactional and opens its own: OFF (otherwise DROP TABLE would cascade through the children), BEGIN, rebuild, guard,
 * COMMIT, ON. The guard is an INSERT of NULL into a NOT NULL column when a tenant_id still dangles, which aborts the statement
 * stream before COMMIT, so the connection closes with the transaction open and SQLite rolls it back.
 */
final class Version20261216000000 extends AbstractMigration
{
    public function isTransactional(): bool
    {
        return false;
    }

    public function getDescription(): string
    {
        return 'SQLite: tenant foreign keys with ON DELETE CASCADE on company/member/invitation/tenant_api_key (table rebuild), tenant purge trigger.';
    }

    public function up(Schema $schema): void
    {
        $this->skipIf(!$this->isSqlite(), 'This migration rebuilds SQLite tables; the PostgreSQL schema is created with the keys in place.');
        $this->begin();
        // A trigger that names member/scenario/mission would stop SQLite renaming the rebuilt tables: it goes first, and comes back last.
        $this->addSql('DROP TRIGGER IF EXISTS member_purge_authored_before_delete');
        $this->purgeOrphans();
        $this->rebuild(true);
        $this->guard();
        $this->addSql($this->purgeTrigger());
        $this->commit();
    }

    public function down(Schema $schema): void
    {
        $this->skipIf(!$this->isSqlite(), 'SQLite only.');
        $this->begin();
        $this->addSql('DROP TRIGGER IF EXISTS member_purge_authored_before_delete');
        $this->rebuild(false);
        $this->commit();
    }

    public function postUp(Schema $schema): void
    {
        $this->assertForeignKeysClean();
    }

    public function postDown(Schema $schema): void
    {
        $this->assertForeignKeysClean();
    }

    private function isSqlite(): bool
    {
        return $this->connection->getDatabasePlatform() instanceof SQLitePlatform;
    }

    private function begin(): void
    {
        $this->addSql('PRAGMA foreign_keys = OFF');
        $this->addSql('BEGIN IMMEDIATE');
    }

    private function commit(): void
    {
        $this->addSql('COMMIT');
        $this->addSql('PRAGMA foreign_keys = ON');
    }

    /** After the commit: the rebuilt schema must have no dangling reference anywhere (the same check SQLite documents for the rebuild). */
    private function assertForeignKeysClean(): void
    {
        $this->connection->executeStatement('PRAGMA foreign_keys = ON');
        $violations = $this->connection->fetchAllAssociative('PRAGMA foreign_key_check');
        $this->abortIf([] !== $violations, 'PRAGMA foreign_key_check reports '.\count($violations).' violation(s) after the rebuild.');
    }

    private function orphanMembers(): string
    {
        return 'SELECT id FROM member WHERE tenant_id IS NOT NULL AND tenant_id NOT IN (SELECT id FROM tenant)';
    }

    /** The rows a missing cascade left behind, removed in dependency order (foreign keys are OFF, so the order is ours). */
    private function purgeOrphans(): void
    {
        $m = $this->orphanMembers();
        $this->addSql("DELETE FROM practice_call WHERE member_id IN ($m) OR scenario_id IN (SELECT id FROM scenario WHERE author_id IN ($m))");
        $this->addSql("DELETE FROM mission WHERE assignee_id IN ($m) OR created_by_id IN ($m)");
        $this->addSql("DELETE FROM scenario WHERE author_id IN ($m)");
        $this->addSql("UPDATE invitation SET invited_by_id = NULL WHERE invited_by_id IN ($m)");
        $this->addSql('DELETE FROM invitation WHERE tenant_id IS NOT NULL AND tenant_id NOT IN (SELECT id FROM tenant)');
        $this->addSql('DELETE FROM company WHERE tenant_id IS NOT NULL AND tenant_id NOT IN (SELECT id FROM tenant)');
        $this->addSql('DELETE FROM tenant_api_key WHERE tenant_id NOT IN (SELECT id FROM tenant)');
        $this->addSql("DELETE FROM member WHERE id IN ($m)");
        $this->addSql('UPDATE practice_call SET replay_of_id = NULL WHERE replay_of_id IS NOT NULL AND replay_of_id NOT IN (SELECT id FROM practice_call)');
    }

    private function guard(): void
    {
        $this->addSql('CREATE TEMP TABLE _smartsales_guard (ok INTEGER NOT NULL)');
        foreach (['company', 'member', 'invitation'] as $table) {
            $this->addSql("INSERT INTO _smartsales_guard SELECT NULL WHERE EXISTS (SELECT 1 FROM $table WHERE tenant_id IS NOT NULL AND tenant_id NOT IN (SELECT id FROM tenant))");
        }
        $this->addSql('INSERT INTO _smartsales_guard SELECT NULL WHERE EXISTS (SELECT 1 FROM tenant_api_key WHERE tenant_id NOT IN (SELECT id FROM tenant))');
        $this->addSql('DROP TABLE _smartsales_guard');
    }

    /**
     * A tenant member's scenarios and team-wide missions go with the member. SQLite fires this trigger for rows removed by the
     * tenant's ON DELETE CASCADE too, so one trigger covers "delete a member" and "delete a tenant". Rows of a legacy install
     * (tenant_id NULL) keep the upstream behaviour: a departed manager's library stays, authored by nobody.
     */
    private function purgeTrigger(): string
    {
        return 'CREATE TRIGGER member_purge_authored_before_delete BEFORE DELETE ON member FOR EACH ROW WHEN OLD.tenant_id IS NOT NULL BEGIN
            DELETE FROM scenario WHERE author_id = OLD.id;
            DELETE FROM mission WHERE created_by_id = OLD.id AND assignee_id IS NULL;
        END';
    }

    /**
     * Rebuilds the four tables with (or without) the tenant foreign key, keeping every row, id, sequence and index.
     */
    private function rebuild(bool $withTenantKey): void
    {
        $tables = ['company', 'member', 'invitation', 'tenant_api_key'];
        $this->addSql('CREATE TEMP TABLE _smartsales_seq AS SELECT name, seq FROM sqlite_sequence');
        foreach ($tables as $table) {
            $def = $this->definition($table, $withTenantKey);
            $this->addSql(\sprintf('CREATE TABLE %s__new (%s)', $table, $def['columns']));
            $this->addSql(\sprintf('INSERT INTO %s__new (%s) SELECT %s FROM %s', $table, $def['copy'], $def['copy'], $table));
            $this->addSql('DROP TABLE '.$table);
            $this->addSql(\sprintf('ALTER TABLE %s__new RENAME TO %s', $table, $table));
            foreach ($def['indexes'] as $index) {
                $this->addSql($index);
            }
            // AUTOINCREMENT's high-water mark lives in sqlite_sequence and would drop to MAX(id): an id that was handed out and
            // deleted could then be handed out again. Restore it.
            $this->addSql(\sprintf("DELETE FROM sqlite_sequence WHERE name = '%1\$s'", $table));
            $this->addSql(\sprintf(
                "INSERT INTO sqlite_sequence (name, seq) SELECT '%1\$s', MAX(COALESCE((SELECT MAX(id) FROM %1\$s), 0), COALESCE((SELECT seq FROM _smartsales_seq WHERE name = '%1\$s'), 0))",
                $table,
            ));
        }
        $this->addSql('DROP TABLE _smartsales_seq');
    }

    /** @return array{columns: string, copy: string, indexes: list<string>} */
    private function definition(string $table, bool $withKey): array
    {
        $tenantKey = $withKey ? ', CONSTRAINT %s FOREIGN KEY (tenant_id) REFERENCES tenant (id) ON DELETE CASCADE NOT DEFERRABLE INITIALLY IMMEDIATE' : '';
        // The index and constraint names are the ones Doctrine derives from the mapping, so doctrine:schema:validate is clean.
        return match ($table) {
            'company' => [
                'columns' => 'id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, name VARCHAR(120) NOT NULL, language VARCHAR(5) NOT NULL, website VARCHAR(255) DEFAULT NULL, about CLOB NOT NULL, offer CLOB NOT NULL, sectors CLOB NOT NULL, situations CLOB NOT NULL, criteria CLOB DEFAULT NULL, analyzed_at DATETIME DEFAULT NULL, step VARCHAR(20) NOT NULL, onboarded_at DATETIME DEFAULT NULL, tenant_id INTEGER DEFAULT NULL'.\sprintf($tenantKey, 'FK_4FBF094F9033212A'),
                'copy' => 'id, name, language, website, about, offer, sectors, situations, criteria, analyzed_at, step, onboarded_at, tenant_id',
                'indexes' => [$withKey ? 'CREATE UNIQUE INDEX UNIQ_4FBF094F9033212A ON company (tenant_id)' : 'CREATE UNIQUE INDEX UNIQ_COMPANY_TENANT ON company (tenant_id)'],
            ],
            'member' => [
                'columns' => 'id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, created_at DATETIME NOT NULL, email VARCHAR(180) NOT NULL, password VARCHAR(255) NOT NULL, profile CLOB NOT NULL, mcp_key_hash VARCHAR(64) DEFAULT NULL, name VARCHAR(120) NOT NULL, role VARCHAR(20) NOT NULL, tenant_id INTEGER DEFAULT NULL'.\sprintf($tenantKey, 'FK_70E4FA789033212A'),
                'copy' => 'id, created_at, email, password, profile, mcp_key_hash, name, role, tenant_id',
                'indexes' => [
                    'CREATE UNIQUE INDEX UNIQ_70E4FA78E7927C74 ON member (email)',
                    'CREATE UNIQUE INDEX UNIQ_70E4FA786D213697 ON member (mcp_key_hash)',
                    $withKey ? 'CREATE INDEX IDX_70E4FA789033212A ON member (tenant_id)' : 'CREATE INDEX IDX_MEMBER_TENANT ON member (tenant_id)',
                ],
            ],
            'invitation' => [
                'columns' => 'id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, created_at DATETIME NOT NULL, email VARCHAR(180) NOT NULL, token VARCHAR(64) NOT NULL, accepted_at DATETIME DEFAULT NULL, role VARCHAR(20) NOT NULL, invited_by_id INTEGER DEFAULT NULL, tenant_id INTEGER DEFAULT NULL, CONSTRAINT FK_F11D61A2A7B4A7E3 FOREIGN KEY (invited_by_id) REFERENCES member (id) ON DELETE SET NULL NOT DEFERRABLE INITIALLY IMMEDIATE'.\sprintf($tenantKey, 'FK_F11D61A29033212A'),
                'copy' => 'id, created_at, email, token, accepted_at, role, invited_by_id, tenant_id',
                'indexes' => [
                    'CREATE UNIQUE INDEX UNIQ_F11D61A25F37A13B ON invitation (token)',
                    'CREATE INDEX IDX_F11D61A2A7B4A7E3 ON invitation (invited_by_id)',
                    $withKey ? 'CREATE INDEX IDX_F11D61A29033212A ON invitation (tenant_id)' : 'CREATE INDEX IDX_INVITATION_TENANT ON invitation (tenant_id)',
                ],
            ],
            'tenant_api_key' => [
                'columns' => 'id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, tenant_id INTEGER NOT NULL, ciphertext CLOB NOT NULL, mask VARCHAR(40) NOT NULL, status VARCHAR(20) NOT NULL, provider VARCHAR(120) DEFAULT NULL, checked_at DATETIME DEFAULT NULL, updated_at DATETIME NOT NULL'.\sprintf($tenantKey, 'FK_DB84AFA99033212A'),
                'copy' => 'id, tenant_id, ciphertext, mask, status, provider, checked_at, updated_at',
                'indexes' => ['CREATE UNIQUE INDEX UNIQ_TENANT_API_KEY_TENANT ON tenant_api_key (tenant_id)'],
            ],
            default => throw new \LogicException('unknown table '.$table),
        };
    }
}
