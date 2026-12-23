<?php
require_once __DIR__ . '/config.php';

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    media_json_response(['ok' => false, 'error' => 'Method not allowed'], 405);
}

$body = media_get_json_body();
$password = (string)($body['password'] ?? '');

if (!media_verify_admin($password)) {
    media_json_response(['ok' => false, 'error' => 'Unauthorized'], 401);
}

$ids = [];
if (!empty($body['id'])) {
    $ids[] = (string)$body['id'];
}
if (!empty($body['ids']) && is_array($body['ids'])) {
    foreach ($body['ids'] as $itemId) {
        $ids[] = (string)$itemId;
    }
}
$ids = array_values(array_unique(array_filter($ids)));

if (empty($ids)) {
    media_json_response(['ok' => false, 'error' => 'No media ID provided'], 400);
}

$deletedCount = 0;
$freedBytes = 0;

media_update_manifest(function (array $manifest) use ($ids, &$deletedCount, &$freedBytes) {
    $remaining = [];
    foreach ($manifest['items'] as $item) {
        if (in_array((string)($item['id'] ?? ''), $ids, true)) {
            $filePath = MEDIA_FILES_DIR . '/' . ($item['storedName'] ?? '');
            if (is_file($filePath)) {
                $freedBytes += (int)filesize($filePath);
                @unlink($filePath);
            }
            $deletedCount++;
        } else {
            $remaining[] = $item;
        }
    }
    $manifest['items'] = $remaining;
    return $manifest;
});

media_cleanup_stale_tmp();

media_json_response([
    'ok' => true,
    'deletedCount' => $deletedCount,
    'freedBytes' => $freedBytes
]);
