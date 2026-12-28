<?php

declare(strict_types=1);

namespace App\Ai;

/**
 * The key cannot be stored or read: the encryption key is missing/invalid, or the stored value is not a valid
 * AES-256-GCM envelope. The message is meant to be shown to the manager.
 */
final class OpenAiKeyException extends \RuntimeException
{
}