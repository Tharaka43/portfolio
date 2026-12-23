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

media_init_storage();
$manifest = media_read_manifest();
$items = [];
$totalBytes = 0;
$expires = time() + MEDIA_DOWNLOAD_TTL;

foreach ($manifest['items'] as $item) {
    $filePath = MEDIA_FILES_DIR . '/' . ($item['storedName'] ?? '');
    if (!is_file($filePath)) {
        continue;
    }
    $size = (int)filesize($filePath);
    $totalBytes += $size;
    $sig = media_sign_download((string)$item['id'], $expires);
    $queryBase = '?id=' . rawurlencode((string)$item['id']) . '&exp=' . $expires . '&sig=' . $sig;

    $items[] = [
        'id' => $item['id'],
        'title' => $item['title'] ?? $item['originalName'],
        'originalName' => $item['originalName'],
        'extension' => $item['extension'] ?? 'mp4',
        'mediaType' => $item['mediaType'] ?? 'video',
        'mimeType' => $item['mimeType'] ?? 'video/mp4',
        'size' => $size,
        'platform' => $item['platform'] ?? 'Reels / Shorts',
        'notes' => $item['notes'] ?? '',
        'uploadedBy' => $item['uploadedBy'] ?? 'Imalsha Ranathunga',
        'uploadedAt' => $item['uploadedAt'] ?? null,
        'downloaded' => !empty($item['downloaded']),
        'downloadedAt' => $item['downloadedAt'] ?? null,
        'downloadUrl' => '/api/media/download.php' . $queryBase,
        'previewUrl' => '/api/media/download.php' . $queryBase . '&preview=1'
    ];
}

$freeDisk = @disk_free_space(MEDIA_VAULT_ROOT);

media_json_response([
    'ok' => true,
    'items' => $items,
    'stats' => [
        'count' => count($items),
        'newCount' => count(array_filter($items, fn($i) => !$i['downloaded'])),
        'downloadedCount' => count(array_filter($items, fn($i) => $i['downloaded'])),
        'totalBytes' => $totalBytes,
        'freeDiskBytes' => $freeDisk !== false ? (int)$freeDisk : null
    ]
]);
