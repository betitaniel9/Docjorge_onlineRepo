<?php
/* =====================================================================
   Serves uploaded files after checking who is asking.

   api/file.php?doc=ID              open a document (needs view access)
   api/file.php?doc=ID&download=1   download it (needs download access)
   api/file.php?share=TOKEN[&download=1]  a document through a share link
   api/file.php?photo=ID            a picture (album must be visible)
   api/file.php?profile=photo|about portfolio photos (public)
   ===================================================================== */
declare(strict_types=1);
require __DIR__ . '/lib.php';
allow_live_server();

start_session();

function deny(int $status, string $msg): void
{
    http_response_code($status);
    header('Content-Type: text/plain; charset=utf-8');
    echo $msg;
    exit;
}

function send(string $path, string $mime, string $name, bool $attachment, bool $cache = false): void
{
    if (!is_file($path)) { deny(404, 'The file is missing from storage.'); }
    session_write_close();
    $safe = str_replace(['"', "\r", "\n"], '', $name);
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . filesize($path));
    header('X-Content-Type-Options: nosniff');
    header("Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox");
    header('Content-Disposition: ' . ($attachment ? 'attachment' : 'inline') . '; filename="' . $safe . '"; filename*=UTF-8\'\'' . rawurlencode($name));
    header('Cache-Control: ' . ($cache ? 'public, max-age=86400' : 'private, no-store'));
    readfile($path);
    exit;
}

// ----- documents opened through a share link (no account needed) -----
if (isset($_GET['share'])) {
    $link = find_share((string) $_GET['share']);
    if (!$link || share_problem($link)) { deny(404, 'This link is no longer available.'); }
    if (!share_unlocked($link)) { deny(403, 'This link is protected. Open it from the share page and enter the password.'); }
    $download = !empty($_GET['download']);
    $canDownload = share_can_download($link);
    if ($download && !$canDownload) { deny(403, 'This link lets you view the file but not download it.'); }
    $inline = !$download && inline_mime($link['mime_type']);
    if (!$inline && !$canDownload) { deny(403, 'This type of file cannot be shown in the browser, and this link is view-only.'); }
    q('UPDATE share_links SET view_count = view_count + 1, last_viewed_at = NOW() WHERE id = ?', [$link['id']]);
    log_activity($inline ? 'Opened via link' : 'Downloaded via link', $link['original_name'] . ($link['label'] ? ' · ' . $link['label'] : ''));
    $mime = in_array($link['mime_type'], ['text/plain', 'text/csv'], true) ? $link['mime_type'] . '; charset=utf-8' : $link['mime_type'];
    send(storage_path('documents', $link['stored_name']), $mime, $link['original_name'], !$inline);
}

// ----- documents -----
if (isset($_GET['doc'])) {
    $doc = q('SELECT * FROM documents WHERE id = ?', [(int) $_GET['doc']])->fetch();
    if (!me()) { deny(401, 'Please log in first.'); }
    $access = $doc ? document_access($doc) : null;
    if (!$access) { deny(404, 'File not found, or you do not have access to it.'); }
    $download = !empty($_GET['download']);
    if ($download && $access !== 'download') { deny(403, 'You can view this file but not download it.'); }
    // Only safe types are shown in the browser; everything else downloads.
    $inline = !$download && preg_match('#^(application/pdf|image/(jpeg|png)|text/plain|text/csv)$#', $doc['mime_type']);
    if (!$inline && $access !== 'download') {
        deny(403, 'This type of file (' . strtoupper($doc['file_ext']) . ') cannot be shown in the browser, and you have view-only access. Ask the administrator for download access.');
    }
    log_activity($download || !$inline ? 'Downloaded' : 'Opened', $doc['original_name']);
    $mime = in_array($doc['mime_type'], ['text/plain', 'text/csv'], true) ? $doc['mime_type'] . '; charset=utf-8' : $doc['mime_type'];
    send(storage_path('documents', $doc['stored_name']), $mime, $doc['original_name'], !$inline);
}

// ----- album pictures -----
if (isset($_GET['photo'])) {
    $p = q('SELECT p.*, a.visibility, a.id AS aid FROM photos p JOIN albums a ON a.id = p.album_id WHERE p.id = ?', [(int) $_GET['photo']])->fetch();
    if (!$p || !album_visible(['id' => $p['aid'], 'visibility' => $p['visibility']])) { deny(404, 'Picture not found.'); }
    send(storage_path('photos', $p['stored_name']), $p['mime_type'], $p['original_name'], false);
}

// ----- portfolio photos -----
if (isset($_GET['profile'])) {
    $col = $_GET['profile'] === 'about' ? 'about_photo_stored_name' : 'photo_stored_name';
    $row = q("SELECT $col AS n FROM profile WHERE id = 1")->fetch();
    if (!$row || !$row['n']) { deny(404, 'No photo.'); }
    $ext = strtolower(pathinfo($row['n'], PATHINFO_EXTENSION));
    $mime = array_search($ext, ALLOWED_IMAGE_MIME, true) ?: 'application/octet-stream';
    send(storage_path('profile', $row['n']), $mime, 'photo.' . $ext, false, true);
}

deny(400, 'Nothing requested.');
