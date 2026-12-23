<?php
require_once __DIR__ . '/config.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    media_json_response(['ok' => false, 'error' => 'Method not allowed'], 405);
}

$body = media_get_json_body();
$role = (string)($body['role'] ?? '');
$secret = (string)($body['secret'] ?? '');

if (!in_array($role, ['uploader', 'admin'], true)) {
    media_json_response(['ok' => false, 'error' => 'Invalid role'], 400);
}

if (!media_check_rate_limit('verify_' . $role)) {
    media_json_response([
        'ok' => false,
        'error' => 'Too many incorrect attempts. Please wait 5 minutes and try again.'
    ], 429);
}

$valid = ($role === 'uploader')
    ? media_verify_uploader($secret)
    : media_verify_admin($secret);

if (!$valid) {
    media_record_failed_attempt('verify_' . $role);
    media_json_response([
        'ok' => false,
        'error' => $role === 'uploader' ? 'Incorrect PIN. Please try again.' : 'Incorrect admin password.'
    ], 401);
}

media_init_storage();
media_json_response(['ok' => true, 'role' => $role]);
