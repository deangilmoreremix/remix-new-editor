<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

/**
 * The instance's OpenAI key for BYOK, encrypted at rest (see App\Ai\OpenAiKeyCrypto). One row, id 1.
 */
final class Version20261215000000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Store the instance OpenAI key, encrypted, for settings.';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('CREATE TABLE openai_key_settings (id INTEGER PRIMARY KEY NOT NULL, encrypted_key CLOB NOT NULL, updated_at DATETIME NOT NULL)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP TABLE openai_key_settings');
    }
}