<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * Scope encrypted OpenAI keys per customer/workspace.
 *
 * Adds customer_id (nullable) so that unrelated customers sharing a hosted instance each
 * have their own credentials. customer_id IS NULL preserves standalone-installation
 * compatibility (single company instance).
 */
final class Version20261215000001 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Scope OpenAI key settings per customer/workspace (customer_id).';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE openai_key_settings ADD customer_id VARCHAR(255) DEFAULT NULL');
        $this->addSql('CREATE INDEX IDX_OPENAI_KEY_SETTINGS_CUSTOMER_ID ON openai_key_settings (customer_id)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX IDX_OPENAI_KEY_SETTINGS_CUSTOMER_ID');
        $this->addSql('ALTER TABLE openai_key_settings DROP COLUMN customer_id');
    }
}
