<?php
require_once __DIR__ . '/config.php';

@set_time_limit(0);

$id = preg_replace('/[^a-zA-Z0-9_-]/', '', (string)($_GET['id'] ?? ''));
$exp = isset($_GET['exp']) ? (int)$_GET['exp'] : 0;
$sig = (string)($_GET['sig'] ?? '');
$preview = isset($_GET['preview']) && $_GET['preview'] === '1';

if ($id === '' || !media_verify_download_signature($id, $exp, $sig)) {
    http_response_code(403);
    header('Content-Type: text/plain');
    echo 'Invalid or expired download link. Please refresh the Admin Vault.';
    exit;
}

$manifest = media_read_manifest();
$found = null;
foreach ($manifest['items'] as $item) {
    if (($item['id'] ?? '') === $id) {
        $found = $item;
        break;
    }
}

if (!$found) {
    http_response_code(404);
    exit('Media item not found.');
}

$filePath = MEDIA_FILES_DIR . '/' . $found['storedName'];
if (!is_file($filePath)) {
    http_response_code(404);
    exit('File missing on server.');
}

// Mark as downloaded when not in preview mode
if (!$preview) {
    media_update_manifest(function (array $m) use ($id) {
        foreach ($m['items'] as &$it) {
            if (($it['id'] ?? '') === $id) {
                $it['downloaded'] = true;
                $it['downloadedAt'] = gmdate('c');
                break;
            }
        }
        return $m;
    });
}

$fileSize = filesize($filePath);
$mimeType = $found['mimeType'] ?: 'application/octet-stream';
$downloadName = preg_replace('/["\r\n]/', '', (string)($found['originalName'] ?? $found['storedName']));

header('X-Robots-Tag: noindex, nofollow');
header('Accept-Ranges: bytes');
header('Content-Type: ' . $mimeType);

if (!$preview) {
    header('Content-Disposition: attachment; filename="' . $downloadName . '"');
} else {
    header('Content-Disposition: inline; filename="' . $downloadName . '"');
}

$start = 0;
$end = $fileSize - 1;

if (isset($_SERVER['HTTP_RANGE']) && preg_match('/bytes=(\d*)-(\d*)/', $_SERVER['HTTP_RANGE'], $matches)) {
    if ($matches[1] !== '') {
        $start = (int)$matches[1];
    }
    if ($matches[2] !== '') {
        $end = (int)$matches[2];
    }
    if ($start > $end || $start >= $fileSize) {
        http_response_code(416);
        header("Content-Range: bytes */$fileSize");
        exit;
    }
    $end = min($end, $fileSize - 1);
    http_response_code(206);
    header("Content-Range: bytes $start-$end/$fileSize");
}

$length = $end - $start + 1;
header('Content-Length: ' . $length);

// Clear any output buffering for low-memory streaming
while (ob_get_level() > 0) {
    ob_end_clean();
}

$fp = fopen($filePath, 'rb');
if (!$fp) {
    http_response_code(500);
    exit;
}

fseek($fp, $start);
$bufferSize = 1024 * 1024; // 1MB chunks
$remaining = $length;

while ($remaining > 0 && !feof($fp) && connection_status() === CONNECTION_NORMAL) {
    $readLen = min($bufferSize, $remaining);
    $buffer = fread($fp, $readLen);
    if ($buffer === false) break;
    echo $buffer;
    flush();
    $remaining -= strlen($buffer);
}

fclose($fp);
exit;
