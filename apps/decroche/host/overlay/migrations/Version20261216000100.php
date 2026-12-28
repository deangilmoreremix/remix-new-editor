<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Platforms\SQLitePlatform;
use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * The SmartSales host layer: redeemed sign-in token ids (`jti`), for single-use enforcement that is atomic in the database.
 *
 * The primary key is what makes it atomic: two requests redeeming the same link both INSERT, one wins (INSERT ... ON CONFLICT DO
 * NOTHING). A cache "read, then write" cannot promise that. The PostgreSQL baseline creates the same table (migrations_pgsql/).
 */
final class Version20261216000100 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Host layer: host_sso_replay, the single-use ledger of redeemed sign-in token ids.';
    }

    public function up(Schema $schema): void
    {
        $this->skipIf(!$this->connection->getDatabasePlatform() instanceof SQLitePlatform, 'SQLite only; PostgreSQL has its own migration history.');
        $this->addSql('CREATE TABLE host_sso_replay (id VARCHAR(64) NOT NULL, expires_at BIGINT NOT NULL, PRIMARY KEY (id))');
        $this->addSql('CREATE INDEX idx_host_sso_replay_expires ON host_sso_replay (expires_at)');
    }

    public function down(Schema $schema): void
    {
        $this->skipIf(!$this->connection->getDatabasePlatform() instanceof SQLitePlatform, 'SQLite only.');
        $this->addSql('DROP TABLE host_sso_replay');
    }
}
