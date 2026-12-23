<?php
require_once __DIR__ . '/config.php';

@set_time_limit(120);

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    media_json_response(['ok' => false, 'error' => 'Method not allowed'], 405);
}

$pin = (string)($_POST['pin'] ?? '');
if (!media_verify_uploader($pin)) {
    media_json_response(['ok' => false, 'error' => 'Unauthorized: Invalid PIN'], 401);
}

$uploadId = preg_replace('/[^a-zA-Z0-9_-]/', '', (string)($_POST['uploadId'] ?? ''));
$chunkIndex = isset($_POST['chunkIndex']) ? (int)$_POST['chunkIndex'] : -1;
$totalChunks = isset($_POST['totalChunks']) ? (int)$_POST['totalChunks'] : 0;
$chunkOffset = isset($_POST['chunkOffset']) ? (int)$_POST['chunkOffset'] : -1;
$fileSize = isset($_POST['fileSize']) ? (int)$_POST['fileSize'] : 0;
$originalName = trim((string)($_POST['fileName'] ?? 'video.mp4'));
$mimeType = trim((string)($_POST['mimeType'] ?? 'video/mp4'));
$title = mb_substr(trim((string)($_POST['title'] ?? '')), 0, 140);
$platform = mb_substr(trim((string)($_POST['platform'] ?? 'Reels / Shorts')), 0, 60);
$notes = mb_substr(trim((string)($_POST['notes'] ?? '')), 0, 1000);

if (strlen($uploadId) < 8 || $chunkIndex < 0 || $totalChunks < 1 || $chunkIndex >= $totalChunks) {
    media_json_response(['ok' => false, 'error' => 'Invalid upload chunk parameters'], 400);
}

if ($fileSize <= 0 || $fileSize > MEDIA_MAX_FILE_BYTES) {
    media_json_response(['ok' => false, 'error' => 'File size exceeds allowed limit (2 GB max).'], 400);
}

$cleanBase = basename(str_replace('\\', '/', $originalName));
$ext = strtolower(pathinfo($cleanBase, PATHINFO_EXTENSION));
if (!in_array($ext, MEDIA_ALLOWED_EXTENSIONS, true)) {
    media_json_response([
        'ok' => false,
        'error' => 'Unsupported file type (.' . $ext . '). Allowed: MP4, MOV, MKV, WEBM, JPG, PNG.'
    ], 400);
}

if (!isset($_FILES['chunk']) || $_FILES['chunk']['error'] !== UPLOAD_ERR_OK) {
    media_json_response(['ok' => false, 'error' => 'Chunk upload failed on server.'], 400);
}

media_init_storage();

$tmpPath = MEDIA_TMP_DIR . '/' . $uploadId . '.part';
$chunkTmp = $_FILES['chunk']['tmp_name'];
$chunkData = file_get_contents($chunkTmp);
if ($chunkData === false) {
    media_json_response(['ok' => false, 'error' => 'Failed to read uploaded chunk.'], 500);
}

$fp = fopen($tmpPath, 'c+b');
if (!$fp) {
    media_json_response(['ok' => false, 'error' => 'Failed to open temporary file.'], 500);
}

flock($fp, LOCK_EX);
if ($chunkOffset >= 0) {
    fseek($fp, $chunkOffset);
} else {
    fseek($fp, 0, SEEK_END);
}
fwrite($fp, $chunkData);
fflush($fp);
flock($fp, LOCK_UN);
fclose($fp);

// If not final chunk, acknowledge immediately
if ($chunkIndex < $totalChunks - 1) {
    media_json_response([
        'ok' => true,
        'completed' => false,
        'chunkIndex' => $chunkIndex,
        'totalChunks' => $totalChunks
    ]);
}

// Final chunk received: finalize and record in manifest
$finalSize = filesize($tmpPath);
$itemId = date('Ymd_His') . '_' . bin2hex(random_bytes(4));
$storedName = $itemId . '.' . $ext;
$finalPath = MEDIA_FILES_DIR . '/' . $storedName;

if (!@rename($tmpPath, $finalPath)) {
    if (!@copy($tmpPath, $finalPath)) {
        media_json_response(['ok' => false, 'error' => 'Failed to finalize uploaded file.'], 500);
    }
    @unlink($tmpPath);
}

$isImage = in_array($ext, ['jpg', 'jpeg', 'png', 'webp'], true);
$displayTitle = $title !== '' ? $title : pathinfo($cleanBase, PATHINFO_FILENAME);

$record = [
    'id' => $itemId,
    'title' => $displayTitle,
    'originalName' => $cleanBase,
    'storedName' => $storedName,
    'extension' => $ext,
    'mediaType' => $isImage ? 'image' : 'video',
    'mimeType' => $mimeType ?: ($isImage ? 'image/jpeg' : 'video/mp4'),
    'size' => (int)$finalSize,
    'platform' => $platform ?: 'Reels / Shorts',
    'notes' => $notes,
    'uploadedBy' => 'Imalsha Ranathunga',
    'uploadedAt' => gmdate('c'),
    'downloaded' => false,
    'downloadedAt' => null
];

media_update_manifest(function (array $manifest) use ($record) {
    array_unshift($manifest['items'], $record);
    return $manifest;
});

media_cleanup_stale_tmp();

media_json_response([
    'ok' => true,
    'completed' => true,
    'item' => [
        'id' => $record['id'],
        'title' => $record['title'],
        'originalName' => $record['originalName'],
        'size' => $record['size'],
        'platform' => $record['platform'],
        'uploadedAt' => $record['uploadedAt']
    ]
]);
