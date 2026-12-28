<?php

/**
 * Database verification of the SmartSales host layer, on throwaway SQLite files. Never touches var/.
 *
 *   cd <patched copy of apps/decroche, with vendor/>      (node host/apply.mjs --apply --target <copy>)
 *   php host/verify-db.php [workdir=/tmp/dec-verify] [pristine-app-dir]
 *
 * With a second argument (the checked-in, unpatched apps/decroche, with vendor/) it also proves the unpatched tree migrates from empty
 * and passes doctrine:schema:validate.
 *
 * Prints every command it runs with its real output, and exits non-zero on the first failed assertion. The evidence file
 * docs/SMARTSALES_VERIFICATION.md is a pasted run of this script.
 */
declare(strict_types=1);

$app = dirname(__DIR__);
$work = $argv[1] ?? '/tmp/dec-verify';
$pristine = $argv[2] ?? null;
require $app.'/vendor/autoload.php';

use App\Ai\OpenAiKeyCrypto;

const V_LAST_UPSTREAM = 'DoctrineMigrations\Version20261114060614';
const V_BYOK_1 = 'DoctrineMigrations\Version20261215000000';
$keyA = base64_encode(str_repeat("\x11", 32));
$keyB = base64_encode(str_repeat("\x22", 32));
$fail = 0;

if (!is_dir($work) && !mkdir($work, 0777, true)) {
    fwrite(STDERR, "cannot create $work\n");
    exit(2);
}
foreach (glob($work.'/*') ?: [] as $f) {
    is_file($f) && unlink($f);
}

function say(string $s): void
{
    echo $s."\n";
}

function check(bool $ok, string $what): void
{
    global $fail;
    say(($ok ? '  PASS  ' : '  FAIL  ').$what);
    if (!$ok) {
        ++$fail;
    }
}

/** @param array<string, string> $env */
function console(string $db, string $args, array $env = [], bool $quiet = false, ?string $dir = null): string
{
    global $app;
    $dir ??= $app;
    $env += ['APP_ENV' => 'dev', 'APP_DEBUG' => '0', 'DATABASE_URL' => 'sqlite:///'.$db];
    $prefix = '';
    foreach ($env as $k => $v) {
        $prefix .= $k.'='.escapeshellarg($v).' ';
    }
    $shown = sprintf('$ DATABASE_URL=sqlite:///%s php bin/console %s', $db, $args).(isset($env['OPENAI_ENCRYPTION_KEY']) ? '   (OPENAI_ENCRYPTION_KEY set)' : '');
    $out = [];
    exec(sprintf('cd %s && %sphp bin/console %s 2>&1', escapeshellarg($dir), $prefix, $args), $out, $code);
    $text = trim(implode("\n", $out));
    if (!$quiet) {
        say($shown);
        say(preg_replace('/^/m', '    ', $text));
        say("    (exit $code)");
    }

    return $text."\n__EXIT__".$code;
}

function exitCode(string $out): int
{
    return (int) substr($out, strrpos($out, '__EXIT__') + 8);
}

function pdo(string $db): PDO
{
    $p = new PDO('sqlite:'.$db);
    $p->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);

    return $p;
}

/** @return list<string> */
function tables(PDO $p): array
{
    return $p->query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")->fetchAll(PDO::FETCH_COLUMN);
}

/** @return list<string> */
function columns(PDO $p, string $table): array
{
    return array_column($p->query("PRAGMA table_info($table)")->fetchAll(PDO::FETCH_ASSOC), 'name');
}

function count_rows(PDO $p, string $table): int
{
    return (int) $p->query("SELECT COUNT(*) FROM $table")->fetchColumn();
}

/** A fingerprint of a table's pre-SmartSales columns, to prove every legacy row survives byte for byte. */
function fingerprint(PDO $p, string $table, array $cols): string
{
    $rows = $p->query(sprintf('SELECT %s FROM %s ORDER BY id', implode(',', $cols), $table))->fetchAll(PDO::FETCH_NUM);

    return sha1(json_encode($rows, JSON_THROW_ON_ERROR));
}

/** Seeds a pre-SmartSales instance: one company, a manager and two sellers, an invitation, a mission, scenarios and calls with a debrief. */
function seedLegacy(PDO $p): void
{
    $now = '2026-11-16 10:00:00';
    $p->exec("INSERT INTO company (id,name,language,website,about,offer,sectors,situations,criteria,analyzed_at,step,onboarded_at) VALUES (1,'Acme Retail','en','https://acme.test','About Acme','Offer','[\"retail\"]','[\"price_request\"]','[]','$now','done','$now')");
    foreach ([[1, 'manager@acme.test', 'Mia Manager', 'manager'], [2, 'ana@acme.test', 'Ana Seller', 'seller'], [3, 'ben@acme.test', 'Ben Seller', 'seller']] as [$id, $mail, $name, $role]) {
        $p->exec("INSERT INTO member (id,created_at,email,password,profile,mcp_key_hash,name,role) VALUES ($id,'$now','$mail','\$2y\$04\$legacyhash$id','Profile $id',NULL,'$name','$role')");
    }
    $p->exec("INSERT INTO invitation (id,created_at,email,token,accepted_at,role,invited_by_id) VALUES (1,'$now','new@acme.test','tok1',NULL,'seller',1)");
    $p->exec("INSERT INTO mission (id,calls,target,situation,due_at,note,created_at,assignee_id,created_by_id) VALUES (1,3,70,'price_request',NULL,'Three price calls',  '$now',2,1)");
    foreach ([1 => 'Price request', 2 => 'Cold call'] as $id => $title) {
        $p->exec("INSERT INTO scenario (id,created_at,active,situation,material,objectives,persona,brief,title,type,difficulty,minutes,context,goal,opening,author_id,focus,workspace) VALUES ($id,'$now',1,'price_request',NULL,'[]','{}','Brief $id','$title','rehearsal',2,5,'Context','Goal','Hello?',1,NULL,NULL)");
    }
    $p->exec("INSERT INTO practice_call (id,started_at,ended_at,status,ended_by,lines,revealed,debrief,score,replay_of_id,member_id,scenario_id,actions) VALUES (1,'$now','$now','finished','seller','[{\"who\":\"client\",\"text\":\"Hello\"}]','[]','{\"summary\":\"Good call\"}',82,NULL,2,1,'[]')");
    $p->exec("INSERT INTO practice_call (id,started_at,ended_at,status,ended_by,lines,revealed,debrief,score,replay_of_id,member_id,scenario_id,actions) VALUES (2,'$now',NULL,'live',NULL,'[]','[]',NULL,NULL,NULL,3,2,'[]')");
}

$LEGACY = [
    'company' => ['id', 'name', 'language', 'website', 'about', 'offer', 'sectors', 'situations', 'criteria', 'analyzed_at', 'step', 'onboarded_at'],
    'member' => ['id', 'created_at', 'email', 'password', 'profile', 'mcp_key_hash', 'name', 'role'],
    'invitation' => ['id', 'created_at', 'email', 'token', 'accepted_at', 'role', 'invited_by_id'],
    'mission' => ['id', 'calls', 'target', 'situation', 'due_at', 'note', 'created_at', 'assignee_id', 'created_by_id'],
    'scenario' => ['id', 'created_at', 'active', 'situation', 'material', 'objectives', 'persona', 'brief', 'title', 'type', 'difficulty', 'minutes', 'context', 'goal', 'opening', 'author_id', 'focus', 'workspace'],
    'practice_call' => ['id', 'started_at', 'ended_at', 'status', 'ended_by', 'lines', 'revealed', 'debrief', 'score', 'replay_of_id', 'member_id', 'scenario_id', 'actions'],
];

say('Environment');
say('  php '.PHP_VERSION.', sqlite '.pdo(':memory:')->query('select sqlite_version()')->fetchColumn().', work dir '.$work);
say('');

// ---- (i) fresh install ------------------------------------------------------------------------------------------------
say('=== (i) fresh install: migrate from an empty database ===');
$fresh = $work.'/fresh.db';
$out = console($fresh, 'doctrine:migrations:migrate --no-interaction');
check(0 === exitCode($out), 'migrate from empty exits 0');
$p = pdo($fresh);
$t = tables($p);
say('  tables: '.implode(', ', $t));
foreach (['company', 'member', 'invitation', 'mission', 'scenario', 'practice_call', 'tenant', 'tenant_api_key', 'openai_key_settings'] as $table) {
    check(in_array($table, $t, true), "table $table exists");
}
check(in_array('customer_id', columns($p, 'openai_key_settings'), true), 'openai_key_settings.customer_id exists');
check(0 === count_rows($p, 'tenant') && 0 === count_rows($p, 'company'), 'a fresh install has no legacy tenant and no company');
$out = console($fresh, 'doctrine:schema:validate');
check(0 === exitCode($out), 'doctrine:schema:validate: the mapping and the migrated schema are in sync (tenant foreign keys, ON DELETE CASCADE and index names included)');
if ($pristine) {
    say('  -- the checked-in (unpatched) tree, for comparison --');
    $pfresh = $work.'/pristine.db';
    $out = console($pfresh, 'doctrine:migrations:migrate --no-interaction', dir: $pristine, quiet: true);
    check(0 === exitCode($out), 'unpatched tree: migrate from empty exits 0');
    $out = console($pfresh, 'doctrine:schema:validate', dir: $pristine);
    check(0 === exitCode($out), 'unpatched tree: doctrine:schema:validate in sync');
}

// ---- (ii) upgrade of a pre-SmartSales database ------------------------------------------------------------------------
say('');
say('=== (ii) upgrade: a database at the last upstream migration, with data, migrated to latest ===');
$old = $work.'/legacy.db';
$out = console($old, 'doctrine:migrations:migrate '.escapeshellarg(V_LAST_UPSTREAM).' --no-interaction');
check(0 === exitCode($out), 'migrated to '.V_LAST_UPSTREAM);
$p = pdo($old);
check(!in_array('tenant', tables($p), true), 'the legacy database has no tenant table yet');
seedLegacy($p);
$before = [];
foreach ($LEGACY as $table => $cols) {
    $before[$table] = [count_rows($p, $table), fingerprint($p, $table, $cols)];
}
say('  seeded rows: '.json_encode(array_map(fn ($b) => $b[0], $before)));
// An instance key stored by the previous BYOK migration (no customer_id yet) and a first-release tenant key come later (below).
$out = console($old, 'doctrine:migrations:migrate '.escapeshellarg(V_BYOK_1).' --no-interaction', quiet: true);
check(0 === exitCode($out), 'migrated to '.V_BYOK_1.' (instance-wide key table, no customer_id)');
$p = pdo($old);
$crypto = new OpenAiKeyCrypto($keyA);
$instanceKey = 'sk-instance-LEGACY-0123456789';
$p->prepare("INSERT INTO openai_key_settings (id, encrypted_key, updated_at) VALUES (1, ?, '2026-11-16 10:00:00')")->execute([$crypto->encrypt($instanceKey)]);
$tenantKey = 'sk-tenant-FIRSTRELEASE-0123456789';
$nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
$legacyBox = base64_encode($nonce.sodium_crypto_secretbox($tenantKey, $nonce, base64_decode($keyA, true)));
$p->exec("INSERT INTO tenant (external_id,email,name,created_at) VALUES ('user_first_release','first@release.test','First Release','2026-11-16 10:00:00')");
$tid = (int) $p->lastInsertId();
$p->prepare("INSERT INTO tenant_api_key (tenant_id,ciphertext,mask,status,provider,checked_at,updated_at) VALUES (?,?,?,?,?,NULL,'2026-11-16 10:00:00')")->execute([$tid, $legacyBox, 'sk-t…6789', 'ok', 'api.openai.com']);
say('  stored: one AES-GCM instance key, one libsodium (first release) tenant key; both under key A');

$out = console($old, 'doctrine:migrations:migrate --no-interaction');
check(0 === exitCode($out), 'migrate to latest exits 0');
$p = pdo($old);
foreach ($LEGACY as $table => $cols) {
    check(count_rows($p, $table) === $before[$table][0] && fingerprint($p, $table, $cols) === $before[$table][1], "legacy rows of $table survive unchanged (".$before[$table][0].' rows, identical content)');
}
$legacyTenant = $p->query("SELECT id FROM tenant WHERE external_id='legacy'")->fetchColumn();
check(false !== $legacyTenant, 'a "legacy" tenant was created for the existing workspace');
foreach (['company', 'member', 'invitation'] as $table) {
    $nulls = (int) $p->query("SELECT COUNT(*) FROM $table WHERE tenant_id IS NULL")->fetchColumn();
    $wrong = (int) $p->query("SELECT COUNT(*) FROM $table WHERE tenant_id IS NOT NULL AND tenant_id <> ".(int) $legacyTenant)->fetchColumn();
    check(0 === $nulls && 0 === $wrong, "every $table row has tenant_id = legacy tenant ($legacyTenant)");
}
check('manager@acme.test' === $p->query("SELECT email FROM tenant WHERE external_id='legacy'")->fetchColumn(), 'legacy tenant carries the first member\'s email');
check(in_array('customer_id', columns($p, 'openai_key_settings'), true) && in_array('tenant_api_key', tables($p), true), 'openai_key_settings.customer_id and tenant_api_key exist');
$row = $p->query('SELECT id, customer_id, encrypted_key FROM openai_key_settings')->fetch(PDO::FETCH_ASSOC);
check(null === $row['customer_id'] && $instanceKey === $crypto->decrypt($row['encrypted_key']), 'the instance credential survives the upgrade (customer_id NULL) and still decrypts under key A');
$box = $p->query('SELECT ciphertext FROM tenant_api_key')->fetchColumn();
check($box === $legacyBox, 'the first-release tenant ciphertext is untouched by the upgrade');
$out = console($old, 'doctrine:schema:validate', quiet: true);
check(0 === exitCode($out), 'doctrine:schema:validate after the upgrade: in sync (the corrective migration rebuilt the tenant foreign keys)');
check(0 === count($p->query('PRAGMA foreign_key_check')->fetchAll()), 'PRAGMA foreign_key_check after the upgrade: no violation');

// Deleting a tenant, on a copy of the upgraded database, must remove exactly its own rows (the delete rules a fresh install has).
$p = null;
copy($old, $work.'/delete.db');
$p = pdo($work.'/delete.db');
$p->exec('PRAGMA foreign_keys=ON');
$other = $p->exec("INSERT INTO tenant (external_id,email,name,created_at) VALUES ('user_other','other@other.test','Other','2026-11-16 10:00:00')") ? (int) $p->lastInsertId() : 0;
$p->exec("INSERT INTO company (name,language,website,about,offer,sectors,situations,criteria,step,tenant_id) VALUES ('Other Co','en','https://other.test','About','Offer','[]','[]','[]','done',$other)");
$p->exec("INSERT INTO member (created_at,email,password,profile,name,role,tenant_id) VALUES ('2026-11-16 10:00:00','boss@other.test','x','p','Other Boss','manager',$other)");
$companies = count_rows($p, 'company');
$p->exec('DELETE FROM tenant WHERE id='.(int) $legacyTenant);
check(1 === count_rows($p, 'company') && 1 === count_rows($p, 'member') && 0 === (int) $p->query("SELECT COUNT(*) FROM invitation")->fetchColumn(), 'deleting the legacy tenant cascades to its company, members and invitations, and leaves the other tenant alone (companies '.$companies.' -> 1)');
check(0 === count_rows($p, 'practice_call') && 0 === count_rows($p, 'mission') && 0 === count_rows($p, 'scenario'), 'and removes the members\' calls, missions and authored scenarios: nothing orphaned, nothing leaks into the shared library');
check(0 === count($p->query('PRAGMA foreign_key_check')->fetchAll()), 'PRAGMA foreign_key_check after the delete: no violation');
$p = pdo($old);

// ---- (iii) idempotence ------------------------------------------------------------------------------------------------
say('');
say('=== (iii) migrate twice is a no-op; status ===');
$snap = sha1_file($old);
$out = console($old, 'doctrine:migrations:migrate --no-interaction');
check(0 === exitCode($out) && str_contains($out, 'Already at the latest version'), 'second migrate: already at the latest version');
check(sha1_file($old) === $snap, 'the database file is byte-identical after the no-op migrate');
console($old, 'doctrine:migrations:status');

// ---- (vi) credentials through rotation --------------------------------------------------------------------------------
say('');
say('=== (vi) existing credentials after rotation (key A -> key B) ===');
$envB = ['OPENAI_ENCRYPTION_KEY' => $keyB, 'OPENAI_ENCRYPTION_KEY_PREVIOUS' => $keyA];
$out = console($old, 'app:openai-key:rotate --dry-run', $envB);
check(0 === exitCode($out) && str_contains($out, 'Dry run: 2 re-encrypted'), 'dry run reports 2 rows to re-encrypt');
check(sha1_file($old) === $snap, 'the dry run wrote nothing');
$out = console($old, 'app:openai-key:rotate', $envB);
check(0 === exitCode($out) && str_contains($out, 'Done: 2 re-encrypted, 0 already current, 0 unreadable'), 'rotate re-encrypts both rows');
$p = pdo($old);
$cryptoB = new OpenAiKeyCrypto($keyB);
$row = $p->query('SELECT encrypted_key FROM openai_key_settings')->fetchColumn();
check($instanceKey === $cryptoB->decrypt($row), 'the instance credential decrypts under key B alone');
$box = $p->query('SELECT ciphertext FROM tenant_api_key')->fetchColumn();
check($box !== $legacyBox && $tenantKey === $cryptoB->decrypt($box), 'the first-release tenant credential is now AES-GCM and decrypts under key B alone');
try {
    $crypto->decrypt($row);
    check(false, 'key A no longer reads the rotated row');
} catch (Throwable) {
    check(true, 'key A no longer reads the rotated row');
}
$out = console($old, 'app:openai-key:rotate', $envB);
check(0 === exitCode($out) && str_contains($out, 'Done: 0 re-encrypted, 2 already current'), 'rotating again is a no-op');
$out = console($old, 'app:openai-key:rotate', ['OPENAI_ENCRYPTION_KEY' => base64_encode(str_repeat("\x33", 32)), 'OPENAI_ENCRYPTION_KEY_PREVIOUS' => '']);
check(1 === exitCode($out) && str_contains($out, '2 unreadable'), 'with neither key known, rotate reports the rows unreadable and fails (and rewrites nothing)');
check($row === pdo($old)->query('SELECT encrypted_key FROM openai_key_settings')->fetchColumn(), 'the unreadable row is left exactly as it was');

// ---- (iv) down then up ------------------------------------------------------------------------------------------------
say('');
say('=== (iv) migrate down to the last upstream version, then up again (on a copy) ===');
$copy = $work.'/downup.db';
copy($old, $copy);
$out = console($copy, 'doctrine:migrations:migrate '.escapeshellarg(V_LAST_UPSTREAM).' --no-interaction');
check(0 === exitCode($out), 'migrate down to '.V_LAST_UPSTREAM.' exits 0');
$p = pdo($copy);
check(!in_array('tenant', tables($p), true) && !in_array('tenant_api_key', tables($p), true) && !in_array('openai_key_settings', tables($p), true), 'tenant, tenant_api_key and openai_key_settings are gone');
check(!in_array('tenant_id', columns($p, 'company'), true) && !in_array('tenant_id', columns($p, 'member'), true) && !in_array('tenant_id', columns($p, 'invitation'), true), 'tenant_id columns are gone');
foreach ($LEGACY as $table => $cols) {
    check(count_rows($p, $table) === $before[$table][0] && fingerprint($p, $table, $cols) === $before[$table][1], "after down, the legacy rows of $table are intact");
}
$out = console($copy, 'doctrine:migrations:migrate --no-interaction');
check(0 === exitCode($out), 'migrate up again exits 0');
$p = pdo($copy);
check(1 === count_rows($p, 'tenant') && 3 === (int) $p->query('SELECT COUNT(*) FROM member WHERE tenant_id IS NOT NULL')->fetchColumn(), 'up again re-creates the legacy tenant and backfills it');
foreach ($LEGACY as $table => $cols) {
    check(count_rows($p, $table) === $before[$table][0] && fingerprint($p, $table, $cols) === $before[$table][1], "after up, the legacy rows of $table are intact");
}
say('  note: the credentials live in tables the down migration drops; that loss on a downgrade is by design (re-save the key).');

// ---- (v) backup and recovery ------------------------------------------------------------------------------------------
say('');
say('=== (v) backup and recovery ===');
$p = pdo($old);
$p->exec('PRAGMA wal_checkpoint(TRUNCATE)');
$backup = $work.'/backup.db';
$p->exec("VACUUM INTO '$backup'");
say("  \$ sqlite: PRAGMA wal_checkpoint(TRUNCATE); VACUUM INTO '$backup'   (the .backup equivalent; no sqlite3 binary here)");
check(is_file($backup) && filesize($backup) > 0, 'backup file written');
$ic = pdo($backup)->query('PRAGMA integrity_check')->fetchColumn();
check('ok' === $ic, "PRAGMA integrity_check on the backup: $ic");
// Disaster: the live database is lost; restore from the backup.
$restored = $work.'/restored.db';
copy($backup, $restored);
unlink($old);
$out = console($restored, 'doctrine:migrations:status', quiet: true);
check(0 === exitCode($out) && str_contains($out, 'Already at latest version') && 1 === preg_match('/\\|\\s+New\\s+\\|\\s+0\\s/', $out), 'doctrine:migrations:status on the restored database: already at latest version, 0 new migrations');
$out = console($restored, 'doctrine:migrations:migrate --no-interaction', quiet: true);
check(0 === exitCode($out) && str_contains($out, 'Already at the latest version'), 'migrate on the restored database is a no-op');
$p = pdo($restored);
foreach ($LEGACY as $table => $cols) {
    check(count_rows($p, $table) === $before[$table][0] && fingerprint($p, $table, $cols) === $before[$table][1], "restored: legacy rows of $table intact");
}
check($instanceKey === $cryptoB->decrypt($p->query('SELECT encrypted_key FROM openai_key_settings')->fetchColumn()), 'restored: the instance credential decrypts under key B');
check($tenantKey === $cryptoB->decrypt($p->query('SELECT ciphertext FROM tenant_api_key')->fetchColumn()), 'restored: the tenant credential decrypts under key B');
check('ok' === $p->query('PRAGMA integrity_check')->fetchColumn() && 0 === count($p->query('PRAGMA foreign_key_check')->fetchAll()), 'restored: integrity_check ok, foreign_key_check clean');
$out = console($restored, 'doctrine:schema:validate', quiet: true);
check(0 === exitCode($out), 'restored: doctrine:schema:validate in sync');

say('');
say(0 === $fail ? 'ALL CHECKS PASSED' : "$fail CHECK(S) FAILED");
exit(0 === $fail ? 0 : 1);
