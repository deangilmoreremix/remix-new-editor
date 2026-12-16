<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * The SmartVideo host layer: the invitation gets its workspace.
 *
 * Without it an invitation is instance-wide: any manager could list it on the team board or withdraw it by id, and a visitor
 * accepting it would create an account with no tenant, which then falls back to the legacy "first company in the table"
 * behaviour. Written in the same SQLite dialect as the other migrations.
 */
final class Version20261214130000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Host layer: tenant column on invitation, so invitations belong to one workspace and cannot cross tenants.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE invitation ADD COLUMN tenant_id INTEGER DEFAULT NULL');
        $this->addSql('CREATE INDEX IDX_INVITATION_TENANT ON invitation (tenant_id)');

        // Invitations sent before the host layer belong to the workspace the legacy backfill created; nothing is lost, and a
        // fresh hosted install (no legacy tenant) is a no-op.
        $this->addSql("UPDATE invitation SET tenant_id = (SELECT id FROM tenant WHERE external_id = 'legacy')
            WHERE tenant_id IS NULL AND EXISTS (SELECT 1 FROM tenant WHERE external_id = 'legacy')");
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX IDX_INVITATION_TENANT');
        $this->addSql('ALTER TABLE invitation DROP COLUMN tenant_id');
    }
}
