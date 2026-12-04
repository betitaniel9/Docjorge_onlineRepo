<?php
/* =====================================================================
   JSON API used by the pages (assets/js/store.js).

   GET  api/index.php?action=bootstrap        everything the visitor may see
   GET  api/index.php?action=share_info&t=…   what a share link points to (public)
   POST api/index.php?action=share_unlock     { t, password }           public, for password links
   POST api/index.php?action=send_message     { name, email, message }  public, portfolio contact form
   POST api/index.php?action=read_all_messages                          admin
   POST api/index.php?action=login            { email, password }
   POST api/index.php?action=logout
   POST api/index.php?action=save             { table, row, log? }      admin
   POST api/index.php?action=remove           { table, id, log? }       admin
   POST api/index.php?action=revoke           { docId | userId [, albumId], log? }  admin
   POST api/index.php?action=upload_documents multipart form            admin
   POST api/index.php?action=upload_photos    { albumId, photos: [{name, src}] }  admin
   POST api/index.php?action=profile          { data }                  admin
   POST api/index.php?action=list             { table, rows }           admin
   POST api/index.php?action=log              { action, target }        admin
   POST api/index.php?action=clear_log                                  admin
   POST api/index.php?action=reset                                      admin

   Every successful POST replies { ok: true, id?, data: <fresh snapshot> }.
   ===================================================================== */
declare(strict_types=1);
require __DIR__ . '/lib.php';
allow_live_server();

set_exception_handler(function (Throwable $e) {
    error_log((string) $e);
    if ($e instanceof PDOException && $e->getCode() === '23000') { fail('That would create a duplicate or point to something that no longer exists.', 409); }
    fail('Something went wrong on the server. Please try again.', 500);
});

start_session();
$action = $_GET['action'] ?? '';
$method = $_SERVER['REQUEST_METHOD'];

if ($action === 'bootstrap') {
    $data = snapshot();
    session_write_close();
    reply(['ok' => true, 'data' => $data]);
}

// Public: what a share link points to. Nothing about the file is revealed
// until the link is usable (and unlocked, if it has a password).
if ($action === 'share_info') {
    $link = find_share((string) ($_GET['t'] ?? ''));
    session_write_close();
    if (!$link) { reply(['ok' => true, 'share' => ['problem' => 'missing']]); }
    $problem = share_problem($link);
    if ($problem) { reply(['ok' => true, 'share' => ['problem' => $problem]]); }
    if (!share_unlocked($link)) { reply(['ok' => true, 'share' => ['locked' => true]]); }
    $canDownload = share_can_download($link);
    reply(['ok' => true, 'share' => [
        'name' => $link['original_name'], 'ext' => $link['file_ext'], 'size' => (int) $link['file_size'],
        'updatedAt' => to_js_dt($link['updated_at']),
        'expires' => $link['expires_at'] ? substr($link['expires_at'], 0, 10) : '',
        'canDownload' => $canDownload, 'canPreview' => inline_mime($link['mime_type']),
        'isImage' => (bool) preg_match('#^image/(jpeg|png)$#', $link['mime_type']),
    ]]);
}

if ($method !== 'POST') { fail('Use POST for this action.', 405); }
// Pages always send this header. Other websites cannot add it without
// permission (CORS), which blocks cross-site request forgery.
if (($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'fetch') { fail('Request blocked.', 403); }

$in = [];
if (str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'application/json')) {
    $in = json_decode((string) file_get_contents('php://input'), true);
    if (!is_array($in)) { fail('Bad request.'); }
}

function done(array $extra = []): void { reply(['ok' => true] + $extra + ['data' => snapshot()]); }
function maybe_log(array $in): void
{
    if (!empty($in['log']) && is_array($in['log'])) { log_activity((string) ($in['log'][0] ?? ''), (string) ($in['log'][1] ?? '')); }
}

/* ---------- small input helpers ---------- */
function s(array $row, string $key, int $max, bool $required = false, string $label = ''): string
{
    $v = trim((string) ($row[$key] ?? ''));
    if ($required && $v === '') { fail(($label ?: ucfirst($key)) . ' is required.'); }
    return mb_substr($v, 0, $max);
}
function nul(string $v): ?string { return $v === '' ? null : $v; }
function b(array $row, string $key): int { return !empty($row[$key]) ? 1 : 0; }
function e(array $row, string $key, array $allowed, string $default): string
{
    $v = (string) ($row[$key] ?? $default);
    return in_array($v, $allowed, true) ? $v : $default;
}
function ref(array $row, string $key, string $table): ?int
{
    $id = (int) ($row[$key] ?? 0);
    if ($id <= 0) { return null; }
    if (!q("SELECT 1 FROM $table WHERE id = ?", [$id])->fetch()) { fail('The selected item no longer exists. Refresh the page.', 409); }
    return $id;
}

// Someone who must choose a new password can only do that (or log out) until they have.
$cur = me();
if ($cur && !empty($cur['must_change_password']) && !in_array($action, ['change_password', 'logout', 'login', 'send_message', 'share_unlock'], true)) {
    fail('Please choose a new password first.', 403);
}

switch ($action) {

/* ================================================================ my account */
case 'change_password':
    $u = require_login();
    if (!password_verify((string) ($in['current'] ?? ''), $u['password_hash'])) {
        check_guess_limit('pw:' . $u['email']);
        record_wrong_guess('pw:' . $u['email']);
        fail('Your current password is not correct.', 401);
    }
    $new = (string) ($in['password'] ?? '');
    if (($why = weak_password($new, $u)) !== '') { fail($why); }
    if (password_verify($new, $u['password_hash'])) { fail('Choose a password different from the current one.'); }
    $newHash = password_hash($new, PASSWORD_DEFAULT);
    q('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', [$newHash, $u['id']]);
    begin_login(['id' => $u['id'], 'password_hash' => $newHash]);   // this browser stays in; others are logged out
    me(true);
    log_activity('Changed own password');
    done();

/* ================================================================ auth */
case 'login':
    $email = strtolower(trim((string) ($in['email'] ?? '')));
    $pass = (string) ($in['password'] ?? '');
    check_guess_limit($email);   // counted per network address in the database, so clearing cookies doesn't help
    $u = q('SELECT * FROM users WHERE email = ?', [$email])->fetch();
    if (!$u || !password_verify($pass, $u['password_hash'])) {
        record_wrong_guess($email);
        fail('Incorrect email or password.', 401);
    }
    clear_wrong_guesses($email);
    if (!$u['is_active']) { fail('This account has been disabled.', 403); }
    if (password_needs_rehash($u['password_hash'], PASSWORD_DEFAULT)) {
        $u['password_hash'] = password_hash($pass, PASSWORD_DEFAULT);
        q('UPDATE users SET password_hash = ? WHERE id = ?', [$u['password_hash'], $u['id']]);
    }
    begin_login($u);
    // the well-known starting password must be replaced before anything else
    if (config('force_default_password_change') && $pass === 'admin123') {
        q('UPDATE users SET must_change_password = 1 WHERE id = ?', [$u['id']]);
    }
    q('UPDATE users SET last_login = NOW() WHERE id = ?', [$u['id']]);
    me(true);
    log_activity('Logged in');
    done();

case 'share_unlock':
    $t = (string) ($in['t'] ?? '');
    check_guess_limit('share:' . substr($t, 0, 32));
    $link = find_share($t);
    if (!$link || share_problem($link)) { fail('This link is no longer available.', 404); }
    if ($link['password_hash'] && !password_verify((string) ($in['password'] ?? ''), $link['password_hash'])) {
        record_wrong_guess('share:' . $link['token']);
        fail('That password is not correct.', 401);
    }
    clear_wrong_guesses('share:' . $link['token']);
    share_unlock($link);
    reply(['ok' => true]);

/* ================================================================ contact form (public) */
case 'send_message':
    // a hidden "website" field that people never see; bots fill it in. Pretend it worked.
    if (trim((string) ($in['website'] ?? '')) !== '') { reply(['ok' => true]); }
    $name = s($in, 'name', 120, true, 'Your name');
    $email = strtolower(s($in, 'email', 160, true, 'Your email'));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) { fail('Please enter a valid email address so we can reply.'); }
    $body = trim((string) ($in['message'] ?? ''));
    if ($body === '') { fail('Please write a message.'); }
    if (mb_strlen($body) > 2000) { fail('Please keep the message under 2,000 characters.'); }
    // limits: 3 per browser session every 10 minutes, 6 per network address per hour
    $recent = array_filter($_SESSION['msg_sent'] ?? [], fn($t) => $t > time() - 600);
    if (count($recent) >= 3) { fail('You have sent several messages already. Please wait a few minutes before sending another.', 429); }
    $ipHash = hash('sha256', 'dj-msg|' . ($_SERVER['REMOTE_ADDR'] ?? ''));
    $perHour = (int) q('SELECT COUNT(*) AS n FROM messages WHERE ip_hash = ? AND created_at > NOW() - INTERVAL 1 HOUR', [$ipHash])->fetch()['n'];
    if ($perHour >= 6) { fail('Too many messages from this network. Please try again later.', 429); }
    q('INSERT INTO messages (sender_name, sender_email, body, ip_hash) VALUES (?, ?, ?, ?)', [$name, $email, $body, $ipHash]);
    $recent[] = time();
    $_SESSION['msg_sent'] = $recent;
    log_activity('Message received', $name . ' <' . $email . '>');
    reply(['ok' => true]);

case 'read_all_messages':
    require_admin();
    q('UPDATE messages SET is_read = 1 WHERE is_read = 0');
    done();

case 'logout':
    if (me()) { log_activity('Logged out'); }
    $_SESSION = [];
    session_destroy();
    reply(['ok' => true]);

/* ================================================================ save */
case 'save':
    require_admin();
    $table = (string) ($in['table'] ?? '');
    $row = is_array($in['row'] ?? null) ? $in['row'] : [];
    $id = (int) ($row['id'] ?? 0);
    $pdo = db();
    $pdo->beginTransaction();

    switch ($table) {
    case 'folders':
        $name = s($row, 'name', 150, true, 'Folder name');
        $parent = $id ? (q('SELECT parent_id FROM folders WHERE id = ?', [$id])->fetch()['parent_id'] ?? null) : ref($row, 'parentId', 'folders');
        $dupe = q('SELECT 1 FROM folders WHERE parent_id <=> ? AND LOWER(name) = LOWER(?) AND id <> ?', [$parent, $name, $id])->fetch();
        if ($dupe) { fail('A folder with that name already exists here.', 409); }
        if ($id) { q('UPDATE folders SET name = ?, is_private = ? WHERE id = ?', [$name, b($row, 'private'), $id]); }
        else { q('INSERT INTO folders (parent_id, name, is_private, created_by) VALUES (?, ?, ?, ?)', [$parent, $name, b($row, 'private'), me()['id']]); $id = (int) $pdo->lastInsertId(); }
        break;

    case 'documents':
        $doc = $id ? q('SELECT * FROM documents WHERE id = ?', [$id])->fetch() : null;
        if (!$doc) { fail('File not found. Refresh the page.', 404); }
        $sets = []; $vals = [];
        if (array_key_exists('name', $row)) {
            $name = s($row, 'name', 255, true, 'File name');
            if (!str_ends_with(strtolower($name), '.' . $doc['file_ext'])) { $name .= '.' . $doc['file_ext']; }
            $sets[] = 'original_name = ?'; $vals[] = mb_substr($name, 0, 255);
        }
        if (array_key_exists('folderId', $row)) { $sets[] = 'folder_id = ?'; $vals[] = ref($row, 'folderId', 'folders'); }
        if (array_key_exists('private', $row)) { $sets[] = 'is_private = ?'; $vals[] = b($row, 'private'); }
        if (array_key_exists('allowDownload', $row)) { $sets[] = 'allow_download = ?'; $vals[] = b($row, 'allowDownload'); }
        if ($sets) { $vals[] = $id; q('UPDATE documents SET ' . implode(', ', $sets) . ', updated_at = NOW() WHERE id = ?', $vals); }
        break;

    case 'permissions':
        $level = e($row, 'level', ['view', 'download'], 'view');
        if ($id) { q('UPDATE document_permissions SET access_level = ? WHERE id = ?', [$level, $id]); break; }
        $docId = ref($row, 'docId', 'documents');
        $userId = ref($row, 'userId', 'users');
        if (!$docId || !$userId) { fail('Choose a file and a user.'); }
        q('INSERT INTO document_permissions (document_id, user_id, access_level) VALUES (?, ?, ?)', [$docId, $userId, $level]);
        $id = (int) $pdo->lastInsertId();
        break;

    case 'links':
        $sets = []; $vals = [];
        if (!$id) {
            $docId = ref($row, 'docId', 'documents');
            if (!$docId) { fail('Choose a file to share.'); }
        } elseif (!q('SELECT 1 FROM share_links WHERE id = ?', [$id])->fetch()) {
            fail('That link no longer exists. Refresh the page.', 404);
        }
        if (array_key_exists('label', $row)) { $sets[] = 'label = ?'; $vals[] = nul(s($row, 'label', 120)); }
        if (array_key_exists('allowDownload', $row)) { $sets[] = 'allow_download = ?'; $vals[] = b($row, 'allowDownload'); }
        if (array_key_exists('active', $row)) { $sets[] = 'is_active = ?'; $vals[] = b($row, 'active'); }
        if (array_key_exists('expires', $row)) {
            $exp = s($row, 'expires', 10);
            if ($exp !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $exp)) { fail('Enter a valid expiry date.'); }
            if ($exp !== '' && $exp < date('Y-m-d')) { fail('The expiry date is in the past.'); }
            $sets[] = 'expires_at = ?'; $vals[] = $exp === '' ? null : $exp . ' 23:59:59';   // valid through the end of that day
        }
        if (!empty($row['removePassword'])) {
            $sets[] = 'password_hash = NULL';
        } elseif (($pw = (string) ($row['password'] ?? '')) !== '') {
            if (mb_strlen($pw) < 4) { fail('The link password must be at least 4 characters.'); }
            $sets[] = 'password_hash = ?'; $vals[] = password_hash($pw, PASSWORD_DEFAULT);
        }
        if ($id) {
            if ($sets) { $vals[] = $id; q('UPDATE share_links SET ' . implode(', ', $sets) . ' WHERE id = ?', $vals); }
        } else {
            q('INSERT INTO share_links (document_id, token, created_by) VALUES (?, ?, ?)', [$docId, random_name(), me()['id']]);
            $id = (int) $pdo->lastInsertId();
            if ($sets) { $vals[] = $id; q('UPDATE share_links SET ' . implode(', ', $sets) . ' WHERE id = ?', $vals); }
        }
        break;

    case 'messages':   // only the read / unread mark can change
        if (!$id || !q('SELECT 1 FROM messages WHERE id = ?', [$id])->fetch()) { fail('That message no longer exists. Refresh the page.', 404); }
        q('UPDATE messages SET is_read = ? WHERE id = ?', [b($row, 'read'), $id]);
        break;

    case 'events':
        $title = s($row, 'title', 160, true, 'Title');
        $start = from_js_dt($row['start'] ?? ''); $end = from_js_dt($row['end'] ?? '');
        if (!$start || !$end) { fail('Enter a valid date and time.'); }
        if ($end <= $start) { fail('End time must be after the start time.'); }
        $vals = [$title, nul(s($row, 'description', 5000)), nul(s($row, 'location', 200)), $start, $end,
            e($row, 'visibility', ['public', 'private'], 'public'), e($row, 'color', ['blue', 'gold', 'maroon'], 'blue')];
        if ($id) { $vals[] = $id; q('UPDATE events SET title=?, description=?, location=?, start_at=?, end_at=?, visibility=?, color=? WHERE id=?', $vals); }
        else { $vals[] = me()['id']; q('INSERT INTO events (title, description, location, start_at, end_at, visibility, color, created_by) VALUES (?,?,?,?,?,?,?,?)', $vals); $id = (int) $pdo->lastInsertId(); }
        break;

    case 'albums':
        $title = s($row, 'title', 160, true, 'Album title');
        $date = s($row, 'date', 10);
        if ($date !== '' && !preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) { $date = ''; }
        $vis = e($row, 'visibility', ['public', 'selected', 'private'], 'private');
        $vals = [$title, e($row, 'category', ['meeting', 'seminar', 'conference', 'other'], 'other'), nul($date),
            nul(s($row, 'location', 200)), $vis, ref($row, 'eventId', 'events')];
        if ($id) { $vals[] = $id; q('UPDATE albums SET title=?, category=?, album_date=?, location=?, visibility=?, event_id=? WHERE id=?', $vals); }
        else { $vals[] = me()['id']; q('INSERT INTO albums (title, category, album_date, location, visibility, event_id, created_by) VALUES (?,?,?,?,?,?,?)', $vals); $id = (int) $pdo->lastInsertId(); }
        if (array_key_exists('userIds', $row)) {
            q('DELETE FROM album_users WHERE album_id = ?', [$id]);
            if ($vis === 'selected') {
                foreach (array_unique(array_map('intval', (array) $row['userIds'])) as $uid) {
                    if ($uid > 0 && q('SELECT 1 FROM users WHERE id = ?', [$uid])->fetch()) { q('INSERT INTO album_users (album_id, user_id) VALUES (?, ?)', [$id, $uid]); }
                }
            }
        }
        break;

    case 'users':
        $me = me();
        $current = $id ? q('SELECT * FROM users WHERE id = ?', [$id])->fetch() : null;
        if ($id && !$current) { fail('User not found. Refresh the page.', 404); }
        $sets = []; $vals = [];
        if (array_key_exists('name', $row) || !$id) { $sets[] = 'full_name'; $vals[] = s($row, 'name', 120, true, 'Full name'); }
        if (array_key_exists('email', $row) || !$id) {
            $email = strtolower(s($row, 'email', 160, true, 'Email'));
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) { fail('Enter a valid email address.'); }
            if (q('SELECT 1 FROM users WHERE email = ? AND id <> ?', [$email, $id])->fetch()) { fail('Another user already uses that email.', 409); }
            $sets[] = 'email'; $vals[] = $email;
        }
        if (array_key_exists('role', $row) || !$id) {
            $role = e($row, 'role', ['admin', 'user'], 'user');
            if ($id === (int) $me['id'] && $role !== 'admin') { fail('You cannot remove your own administrator role.'); }
            $sets[] = 'role'; $vals[] = $role;
        }
        if (array_key_exists('color', $row) || !$id) { $sets[] = 'avatar_color'; $vals[] = e($row, 'color', ['blue', 'gold', 'maroon', 'green'], 'blue'); }
        if (array_key_exists('active', $row)) {
            if ($id === (int) $me['id'] && empty($row['active'])) { fail('You cannot disable your own account.'); }
            $sets[] = 'is_active'; $vals[] = b($row, 'active');
        }
        $pw = (string) ($row['password'] ?? '');
        if ($pw !== '' || !$id) {
            if (mb_strlen($pw) < 6) { fail('The password must be at least 6 characters.'); }
            $sets[] = 'password_hash'; $vals[] = password_hash($pw, PASSWORD_DEFAULT);
            // a password an admin set for someone else is temporary: they choose their own at first login
            $sets[] = 'must_change_password'; $vals[] = ($id && $id === (int) $me['id']) ? 0 : 1;
        }
        if ($id) {
            if ($sets) { $vals[] = $id; q('UPDATE users SET ' . implode(' = ?, ', $sets) . ' = ? WHERE id = ?', $vals); }
        } else {
            q('INSERT INTO users (' . implode(', ', $sets) . ') VALUES (' . implode(', ', array_fill(0, count($sets), '?')) . ')', $vals);
            $id = (int) $pdo->lastInsertId();
        }
        if (!q("SELECT 1 FROM users WHERE role = 'admin' AND is_active = 1")->fetch()) { fail('At least one active administrator is needed.'); }
        // changed your own password here: stay logged in on this browser (others are logged out)
        if ($pw !== '' && $id === (int) $me['id']) {
            begin_login(q('SELECT id, password_hash FROM users WHERE id = ?', [$id])->fetch());
            me(true);
        }
        break;

    default:
        fail('Unknown table.');
    }
    maybe_log($in);
    $pdo->commit();
    done(['id' => $id]);

/* ================================================================ remove */
case 'remove':
    $me = require_admin();
    $table = (string) ($in['table'] ?? '');
    $id = (int) ($in['id'] ?? 0);
    $files = [];   // [subfolder, stored_name] to delete after the database change
    switch ($table) {
    case 'folders':
        $ids = [$id];
        for ($i = 0; $i < count($ids); $i++) {
            foreach (q('SELECT id FROM folders WHERE parent_id = ?', [$ids[$i]])->fetchAll() as $c) { $ids[] = (int) $c['id']; }
        }
        $in_ = implode(',', array_fill(0, count($ids), '?'));
        foreach (q("SELECT stored_name FROM documents WHERE folder_id IN ($in_)", $ids)->fetchAll() as $d) { $files[] = ['documents', $d['stored_name']]; }
        q("DELETE FROM documents WHERE folder_id IN ($in_)", $ids);
        q('DELETE FROM folders WHERE id = ?', [$id]);   // subfolders follow (ON DELETE CASCADE)
        break;
    case 'documents':
        foreach (q('SELECT stored_name FROM documents WHERE id = ?', [$id])->fetchAll() as $d) { $files[] = ['documents', $d['stored_name']]; }
        q('DELETE FROM documents WHERE id = ?', [$id]);
        break;
    case 'albums':
        foreach (q('SELECT stored_name FROM photos WHERE album_id = ?', [$id])->fetchAll() as $p) { $files[] = ['photos', $p['stored_name']]; }
        q('DELETE FROM albums WHERE id = ?', [$id]);
        break;
    case 'photos':
        foreach (q('SELECT stored_name FROM photos WHERE id = ?', [$id])->fetchAll() as $p) { $files[] = ['photos', $p['stored_name']]; }
        q('DELETE FROM photos WHERE id = ?', [$id]);
        break;
    case 'users':
        if ($id === (int) $me['id']) { fail('You cannot delete your own account.'); }
        q('DELETE FROM users WHERE id = ?', [$id]);
        if (!q("SELECT 1 FROM users WHERE role = 'admin' AND is_active = 1")->fetch()) { fail('At least one active administrator is needed.'); }
        break;
    case 'permissions': q('DELETE FROM document_permissions WHERE id = ?', [$id]); break;
    case 'links':       q('DELETE FROM share_links WHERE id = ?', [$id]); break;
    case 'messages':    q('DELETE FROM messages WHERE id = ?', [$id]); break;
    case 'events':     q('DELETE FROM events WHERE id = ?', [$id]); break;   // linked albums are unlinked (ON DELETE SET NULL)
    default: fail('Unknown table.');
    }
    foreach ($files as $f) { delete_stored($f[0], $f[1]); }
    maybe_log($in);
    done();

case 'revoke':
    require_admin();
    if (!empty($in['docId'])) {
        q('DELETE FROM document_permissions WHERE document_id = ?', [(int) $in['docId']]);
    } elseif (!empty($in['userId']) && !empty($in['albumId'])) {
        q('DELETE FROM album_users WHERE user_id = ? AND album_id = ?', [(int) $in['userId'], (int) $in['albumId']]);
    } elseif (!empty($in['userId'])) {
        q('DELETE FROM document_permissions WHERE user_id = ?', [(int) $in['userId']]);
        q('DELETE FROM album_users WHERE user_id = ?', [(int) $in['userId']]);
    } else {
        fail('Nothing to revoke.');
    }
    maybe_log($in);
    done();

/* ================================================================ uploads */
case 'upload_documents':
    require_admin();
    if (empty($_FILES['files']) && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0) {
        fail('The upload is too large. The limit is set by post_max_size in php.ini.', 413);
    }
    $folderId = ref($_POST, 'folderId', 'folders');
    $private = b($_POST, 'private');
    $allow = b($_POST, 'allowDownload');
    $f = $_FILES['files'] ?? null;
    if (!$f || !is_array($f['name'])) { fail('Choose at least one file.'); }
    $added = 0; $skipped = []; $lastId = null;
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    foreach ($f['name'] as $i => $origName) {
        // keep only the file's own name: some browsers send the whole path (C:\Users\...\report.pdf),
        // and basename() on a Linux host does not split on "\"
        $origName = trim(preg_replace('#^.*[\\\\/]#', '', (string) $origName));
        $origName = mb_substr(preg_replace('/[\x00-\x1F\x7F]/u', '', $origName), 0, 255);
        if ($origName === '' || $origName === '.' || $origName === '..') { $skipped[] = 'a file with no name'; continue; }
        $ext = strtolower(pathinfo($origName, PATHINFO_EXTENSION));
        $err = $f['error'][$i];
        if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE || $f['size'][$i] > config('max_upload')) { $skipped[] = "$origName (too large)"; continue; }
        if ($err !== UPLOAD_ERR_OK) { $skipped[] = "$origName (upload failed)"; continue; }
        // an empty file is usually a folder, or a cloud (e.g. OneDrive) file that isn't on this computer yet
        if ((int) $f['size'][$i] === 0 || !is_uploaded_file($f['tmp_name'][$i]) || filesize($f['tmp_name'][$i]) === 0) {
            $skipped[] = "$origName (empty: the file's contents couldn't be read)"; continue;
        }
        if (!in_array($ext, ALLOWED_DOC_EXT, true)) { $skipped[] = "$origName (type not allowed)"; continue; }
        $stored = random_name();
        if (!move_uploaded_file($f['tmp_name'][$i], storage_path('documents', $stored))) { $skipped[] = "$origName (could not be saved)"; continue; }
        $mime = $finfo->file(storage_path('documents', $stored)) ?: 'application/octet-stream';
        q('INSERT INTO documents (folder_id, original_name, stored_name, file_ext, mime_type, file_size, is_private, allow_download, uploaded_by) VALUES (?,?,?,?,?,?,?,?,?)',
            [$folderId, $origName, $stored, $ext, mb_substr($mime, 0, 120), (int) $f['size'][$i], $private, $allow, me()['id']]);
        $lastId = (int) db()->lastInsertId();
        $added++;
        log_activity('Uploaded', $origName);
    }
    done(['added' => $added, 'skipped' => $skipped, 'id' => $lastId]);

case 'upload_photos':
    require_admin();
    $albumId = ref($in, 'albumId', 'albums');
    if (!$albumId) { fail('Choose an album.'); }
    $added = 0;
    foreach ((array) ($in['photos'] ?? []) as $p) {
        [$stored, $mime, $size] = save_data_image((string) ($p['src'] ?? ''), 'photos');
        q('INSERT INTO photos (album_id, original_name, stored_name, mime_type, file_size) VALUES (?,?,?,?,?)',
            [$albumId, mb_substr(basename((string) ($p['name'] ?? 'picture')), 0, 255), $stored, $mime, $size]);
        $added++;
    }
    maybe_log($in);
    done(['added' => $added]);

/* ================================================================ portfolio */
case 'profile':
    require_admin();
    $d = is_array($in['data'] ?? null) ? $in['data'] : [];
    q('INSERT IGNORE INTO profile (id, full_name) VALUES (1, \'\')');
    $old = q('SELECT * FROM profile WHERE id = 1')->fetch();
    // page field => [column, max length]. Only fields that were sent are changed.
    $fields = [
        'fullName' => ['full_name', 120], 'suffix' => ['title_suffix', 30], 'intro' => ['intro', 300],
        'aboutHeadline' => ['about_headline', 200], 'biography' => ['biography', 10000], 'currentPosition' => ['current_position', 160],
        'yearsOfService' => ['years_of_service', 10], 'email' => ['email', 160], 'phone' => ['phone', 60],
        'officeAddress' => ['office_address', 255], 'facebook' => ['facebook_url', 200], 'roles' => ['roles', 300],
        'teaching' => ['teaching', 80], 'research' => ['research_focus', 80], 'openTo' => ['open_to', 80],
        'consultation' => ['consultation_hours', 120],
    ];
    $sets = []; $vals = [];
    foreach ($fields as $key => [$col, $max]) {
        if (!array_key_exists($key, $d)) { continue; }
        $v = s($d, $key, $max);
        $sets[] = "$col = ?";
        $vals[] = in_array($col, ['full_name', 'title_suffix'], true) ? $v : nul($v);
    }
    foreach (['photo' => 'photo_stored_name', 'aboutPhoto' => 'about_photo_stored_name'] as $key => $col) {
        if (!array_key_exists($key, $d)) { continue; }
        $v = $d[$key];
        if (is_string($v) && str_starts_with($v, 'data:')) {          // new picture
            [$name] = save_data_image($v, 'profile');
            delete_stored('profile', $old[$col] ?? null);
            $sets[] = "$col = ?"; $vals[] = $name;
        } elseif ($v === null || $v === '') {                          // removed
            delete_stored('profile', $old[$col] ?? null);
            $sets[] = "$col = NULL";
        }                                                              // otherwise unchanged
    }
    if ($sets) { q('UPDATE profile SET ' . implode(', ', $sets) . ' WHERE id = 1', $vals); }
    log_activity('Updated profile');
    done();

case 'list':
    require_admin();
    $lists = [
        'education'    => ['education', ['degree' => ['degree', 160], 'school' => ['school', 160], 'year' => ['year', 10]]],
        'experience'   => ['experience', ['position' => ['position', 160], 'institution' => ['institution', 160], 'startYear' => ['start_year', 10], 'endYear' => ['end_year', 10]]],
        'credentials'  => ['credentials', ['type' => ['type', 20], 'name' => ['name', 200], 'issuer' => ['issuer', 160], 'year' => ['year', 10]]],
        'publications' => ['publications', ['title' => ['title', 255], 'venue' => ['venue', 200], 'year' => ['year', 10], 'type' => ['type', 20], 'url' => ['url', 500], 'authors' => ['authors', 255]]],
    ];
    $name = (string) ($in['table'] ?? '');
    if (!isset($lists[$name])) { fail('Unknown list.'); }
    [$table, $cols] = $lists[$name];
    $pdo = db();
    $pdo->beginTransaction();
    q("DELETE FROM $table");
    $order = 0;
    foreach ((array) ($in['rows'] ?? []) as $r) {
        if (!is_array($r)) { continue; }
        $vals = [];
        foreach ($cols as $key => [$col, $max]) { $vals[] = nul(s($r, $key, $max)); }
        if ($name === 'credentials') { $vals[0] = e($r, 'type', ['award', 'license', 'certificate', 'recognition'], 'award'); }
        if ($name === 'publications') {
            $vals[3] = e($r, 'type', ['research', 'article', 'chapter', 'book', 'conference', 'project'], 'research');
            if ($vals[4] !== null && !preg_match('#^https?://#i', $vals[4])) { $vals[4] = 'https://' . $vals[4]; }
        }
        $main = ['education' => 0, 'experience' => 0, 'credentials' => 1, 'publications' => 0][$name];
        if ($vals[$main] === null) { continue; }   // skip rows without a degree / position / name / title
        foreach ([0, 1] as $i) { if ($vals[$i] === null) { $vals[$i] = ''; } }   // NOT NULL columns
        if ($name === 'experience' && $vals[2] === null) { $vals[2] = ''; }
        $vals[] = $order++;
        q("INSERT INTO $table (" . implode(', ', array_column($cols, 0)) . ', sort_order) VALUES (' . implode(', ', array_fill(0, count($vals), '?')) . ')', $vals);
    }
    log_activity('Updated ' . $name);
    $pdo->commit();
    done();

/* ================================================================ admin tools */
case 'log':
    require_admin();
    log_activity((string) ($in['action'] ?? ''), (string) ($in['target'] ?? ''));
    reply(['ok' => true]);

case 'clear_log':
    require_admin();
    q('DELETE FROM activity_log');
    done();

case 'reset':
    $me = require_admin();
    $stored = array_merge(
        array_map(fn($r) => ['documents', $r['stored_name']], q('SELECT stored_name FROM documents')->fetchAll()),
        array_map(fn($r) => ['photos', $r['stored_name']], q('SELECT stored_name FROM photos')->fetchAll()),
        array_map(fn($r) => ['profile', $r['n']], q('SELECT photo_stored_name AS n FROM profile WHERE photo_stored_name IS NOT NULL UNION SELECT about_photo_stored_name FROM profile WHERE about_photo_stored_name IS NOT NULL')->fetchAll())
    );
    $pdo = db();
    $pdo->beginTransaction();
    foreach (['messages', 'share_links', 'document_permissions', 'documents', 'folders', 'album_users', 'photos', 'albums', 'events', 'education', 'experience', 'credentials', 'publications', 'activity_log'] as $t) {
        q("DELETE FROM $t");
    }
    q("DELETE FROM users WHERE role <> 'admin'");
    q("UPDATE profile SET full_name='', title_suffix='', intro=NULL, about_headline=NULL, biography=NULL, current_position=NULL, years_of_service=NULL,
        email=NULL, phone=NULL, office_address=NULL, facebook_url=NULL, roles=NULL, teaching=NULL, research_focus=NULL, open_to=NULL,
        photo_stored_name=NULL, about_photo_stored_name=NULL WHERE id = 1");
    $pdo->commit();
    foreach ($stored as $f) { delete_stored($f[0], $f[1]); }
    log_activity('Erased all data');
    done();

default:
    fail('Unknown action.', 404);
}
