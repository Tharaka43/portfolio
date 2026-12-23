<?php
/**
 * Private Creator Media Vault Configuration
 * Client: Learn Japanese with Imalsha Ranathunga
 * Managed by: A H T K PATHMADEWA (pathmadewa.dev)
 *
 * You can change the Uploader PIN or Admin Password right here anytime.
 */

if (basename(__FILE__) === basename($_SERVER['SCRIPT_FILENAME'] ?? '')) {
    http_response_code(403);
    exit('Forbidden');
}

// 4-Digit PIN for Imalsha (Uploader Portal: /imalsha-drop/)
define('MEDIA_UPLOADER_PIN', '4829');

// Admin Password for Manager (Admin Vault: /media-vault/)
define('MEDIA_ADMIN_PASSWORD', 'Pathmadewa@2026');

// Maximum single file size (2 GB)
define('MEDIA_MAX_FILE_BYTES', 2147483648);

// Allowed file extensions
define('MEDIA_ALLOWED_EXTENSIONS', [
    'mp4', 'mov', 'm4v', 'webm', 'mkv', 'avi', '3gp',
    'jpg', 'jpeg', 'png', 'webp'
]);

// Storage directories (protected by .htaccess)
define('MEDIA_VAULT_ROOT', dirname(__DIR__, 2) . '/private-media-vault');
define('MEDIA_FILES_DIR', MEDIA_VAULT_ROOT . '/files');
define('MEDIA_TMP_DIR', MEDIA_VAULT_ROOT . '/tmp');
define('MEDIA_MANIFEST_PATH', MEDIA_VAULT_ROOT . '/manifest.json');
define('MEDIA_RATELIMIT_PATH', MEDIA_VAULT_ROOT . '/ratelimit.json');

// Signed download URL lifetime (2 hours)
define('MEDIA_DOWNLOAD_TTL', 7200);

function media_init_storage(): void {
    foreach ([MEDIA_VAULT_ROOT, MEDIA_FILES_DIR, MEDIA_TMP_DIR] as $dir) {
        if (!is_dir($dir)) {
            @mkdir($dir, 0755, true);
        }
    }
    $htaccess = MEDIA_VAULT_ROOT . '/.htaccess';
    if (!file_exists($htaccess)) {
        @file_put_contents(
            $htaccess,
            "<IfModule mod_authz_core.c>\n  Require all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\n  Order deny,allow\n  Deny from all\n</IfModule>\nOptions -Indexes\n"
        );
    }
    if (!file_exists(MEDIA_MANIFEST_PATH)) {
        @file_put_contents(MEDIA_MANIFEST_PATH, json_encode(['items' => []], JSON_PRETTY_PRINT));
    }
}

function media_json_response(array $data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
    header('X-Robots-Tag: noindex, nofollow');
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function media_get_json_body(): array {
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function media_verify_uploader(string $pin): bool {
    return hash_equals(MEDIA_UPLOADER_PIN, trim($pin));
}

function media_verify_admin(string $password): bool {
    return hash_equals(MEDIA_ADMIN_PASSWORD, trim($password));
}

function media_client_ip(): string {
    if (!empty($_SERVER['HTTP_CF_CONNECTING_IP'])) {
        return $_SERVER['HTTP_CF_CONNECTING_IP'];
    }
    return $_SERVER['REMOTE_ADDR'] ?? 'unknown';
}

function media_check_rate_limit(string $scope = 'auth', int $maxAttempts = 12, int $windowSeconds = 300): bool {
    media_init_storage();
    $key = hash('sha256', $scope . '|' . media_client_ip());
    $now = time();
    $data = [];
    if (file_exists(MEDIA_RATELIMIT_PATH)) {
        $parsed = json_decode((string)@file_get_contents(MEDIA_RATELIMIT_PATH), true);
        if (is_array($parsed)) {
            $data = $parsed;
        }
    }
    $attempts = isset($data[$key]) && is_array($data[$key]) ? $data[$key] : [];
    $attempts = array_values(array_filter($attempts, fn($ts) => ($now - (int)$ts) < $windowSeconds));
    return count($attempts) < $maxAttempts;
}

function media_record_failed_attempt(string $scope = 'auth', int $windowSeconds = 300): void {
    media_init_storage();
    $key = hash('sha256', $scope . '|' . media_client_ip());
    $now = time();
    $fp = @fopen(MEDIA_RATELIMIT_PATH, 'c+');
    if (!$fp) return;
    if (flock($fp, LOCK_EX)) {
        $content = stream_get_contents($fp);
        $data = json_decode($content ?: '{}', true);
        if (!is_array($data)) $data = [];
        $attempts = isset($data[$key]) && is_array($data[$key]) ? $data[$key] : [];
        $attempts = array_values(array_filter($attempts, fn($ts) => ($now - (int)$ts) < $windowSeconds));
        $attempts[] = $now;
        $data[$key] = $attempts;
        ftruncate($fp, 0);
        rewind($fp);
        fwrite($fp, json_encode($data));
        fflush($fp);
        flock($fp, LOCK_UN);
    }
    fclose($fp);
}

function media_read_manifest(): array {
    media_init_storage();
    $raw = @file_get_contents(MEDIA_MANIFEST_PATH);
    $data = json_decode($raw ?: '{}', true);
    if (!is_array($data) || !isset($data['items']) || !is_array($data['items'])) {
        return ['items' => []];
    }
    return $data;
}

function media_update_manifest(callable $mutator): array {
    media_init_storage();
    $fp = fopen(MEDIA_MANIFEST_PATH, 'c+');
    if (!$fp) {
        media_json_response(['ok' => false, 'error' => 'Unable to access media manifest.'], 500);
    }
    flock($fp, LOCK_EX);
    $raw = stream_get_contents($fp);
    $data = json_decode($raw ?: '{}', true);
    if (!is_array($data) || !isset($data['items']) || !is_array($data['items'])) {
        $data = ['items' => []];
    }
    $updated = $mutator($data);
    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, json_encode($updated, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));
    fflush($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    return $updated;
}

function media_sign_download(string $id, int $expires): string {
    return hash_hmac('sha256', $id . '|' . $expires, MEDIA_ADMIN_PASSWORD . '|pathmadewa-vault-v1');
}

function media_verify_download_signature(string $id, int $expires, string $sig): bool {
    if ($expires < time()) {
        return false;
    }
    $expected = media_sign_download($id, $expires);
    return hash_equals($expected, $sig);
}

function media_cleanup_stale_tmp(int $maxAgeSeconds = 86400): void {
    if (!is_dir(MEDIA_TMP_DIR)) return;
    $now = time();
    foreach (glob(MEDIA_TMP_DIR . '/*.part') ?: [] as $file) {
        if (is_file($file) && ($now - filemtime($file)) > $maxAgeSeconds) {
            @unlink($file);
        }
    }
}
