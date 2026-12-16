<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * The SmartVideo host layer: tenants, per-tenant customer API keys, and the tenant column on company and member.
 *
 * Written in the same SQLite dialect as the four upstream migrations (this app is SQLite-only upstream: CLOB, DATETIME,
 * INTEGER PRIMARY KEY AUTOINCREMENT). Existing rows are put in a "legacy" tenant so an upgrade loses nothing; a hosted
 * instance's customers each get their own tenant on first sign-in.
 */
final class Version20261214120000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Host layer: one tenant per SmartVideo customer, tenant-scoped company and members, per-tenant BYOK keys.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE tenant (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, external_id VARCHAR(120) NOT NULL, email VARCHAR(180) NOT NULL, name VARCHAR(160) NOT NULL, created_at DATETIME NOT NULL)');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_TENANT_EXTERNAL_ID ON tenant (external_id)');

        $this->addSql('ALTER TABLE company ADD COLUMN tenant_id INTEGER DEFAULT NULL');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_COMPANY_TENANT ON company (tenant_id)');
        $this->addSql('ALTER TABLE member ADD COLUMN tenant_id INTEGER DEFAULT NULL');
        $this->addSql('CREATE INDEX IDX_MEMBER_TENANT ON member (tenant_id)');

        $this->addSql('CREATE TABLE tenant_api_key (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, tenant_id INTEGER NOT NULL, ciphertext CLOB NOT NULL, mask VARCHAR(40) NOT NULL, status VARCHAR(20) NOT NULL, provider VARCHAR(120) DEFAULT NULL, checked_at DATETIME DEFAULT NULL, updated_at DATETIME NOT NULL)');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_TENANT_API_KEY_TENANT ON tenant_api_key (tenant_id)');

        // Existing installs: everything that is already there belongs to one workspace, and keeps working under a legacy tenant.
        $this->addSql("INSERT INTO tenant (external_id, email, name, created_at)
            SELECT 'legacy', COALESCE((SELECT email FROM member ORDER BY id LIMIT 1), 'legacy@localhost'), COALESCE((SELECT name FROM company ORDER BY id LIMIT 1), 'Workspace'), CURRENT_TIMESTAMP
            WHERE EXISTS (SELECT 1 FROM company) OR EXISTS (SELECT 1 FROM member)");
        $this->addSql("UPDATE company SET tenant_id = (SELECT id FROM tenant WHERE external_id = 'legacy') WHERE tenant_id IS NULL");
        $this->addSql("UPDATE member SET tenant_id = (SELECT id FROM tenant WHERE external_id = 'legacy') WHERE tenant_id IS NULL");
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE tenant_api_key');
        $this->addSql('DROP INDEX IDX_MEMBER_TENANT');
        $this->addSql('ALTER TABLE member DROP COLUMN tenant_id');
        $this->addSql('DROP INDEX UNIQ_COMPANY_TENANT');
        $this->addSql('ALTER TABLE company DROP COLUMN tenant_id');
        $this->addSql('DROP INDEX UNIQ_TENANT_EXTERNAL_ID');
        $this->addSql('DROP TABLE tenant');
    }
}
