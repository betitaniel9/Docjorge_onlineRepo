<?php
/* =====================================================================
   Shared helpers for the API: database connection, sessions, JSON
   replies, access rules and the "snapshot" of data sent to the pages.
   ===================================================================== */
declare(strict_types=1);

// Never show PHP errors to visitors (they can reveal server details); log them instead.
ini_set('display_errors', '0');
ini_set('log_errors', '1');

const ALLOWED_DOC_EXT = ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'csv', 'txt', 'rtf', 'odt', 'ods', 'odp', 'zip', 'jpg', 'jpeg', 'png'];
const ALLOWED_IMAGE_MIME = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif'];

function config(string $key)
{
    static $cfg = null;
    if ($cfg === null) { $cfg = require __DIR__ . '/config.php'; }
    return $cfg[$key];
}

function db(): PDO
{
    static $pdo = null;
    if ($pdo === null) {
        if (str_starts_with((string) config('db_user'), 'CHANGE_ME') || str_starts_with((string) config('db_pass'), 'CHANGE_ME')) {
            fail('The site is not set up yet: put the database name, user and password in api/config.php (see DEPLOY.md).', 503);
        }
        $dsn = 'mysql:host=' . config('db_host') . ';port=' . config('db_port') . ';dbname=' . config('db_name') . ';charset=utf8mb4';
        try {
            $pdo = new PDO($dsn, config('db_user'), config('db_pass'), [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);
        } catch (PDOException $e) {
            error_log('DB connect failed: ' . $e->getMessage());
            fail('Cannot connect to the database. Start MySQL in the XAMPP Control Panel and import database/online_repo.sql.', 503);
        }
        ensure_schema($pdo);
    }
    return $pdo;
}

/** Adds tables that came after the first release, so an existing database keeps working without a re-import. */
function ensure_schema(PDO $pdo): void
{
    $pdo->exec("CREATE TABLE IF NOT EXISTS share_links (
      id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      document_id    INT UNSIGNED NOT NULL,
      token          CHAR(32) NOT NULL UNIQUE,
      label          VARCHAR(120) NULL,
      allow_download TINYINT(1) NOT NULL DEFAULT 0,
      password_hash  VARCHAR(255) NULL,
      expires_at     DATETIME NULL,
      is_active      TINYINT(1) NOT NULL DEFAULT 1,
      view_count     INT UNSIGNED NOT NULL DEFAULT 0,
      last_viewed_at DATETIME NULL,
      created_by     INT UNSIGNED NULL,
      created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_link_doc  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
      CONSTRAINT fk_link_user FOREIGN KEY (created_by)  REFERENCES users(id)     ON DELETE SET NULL,
      INDEX idx_link_doc (document_id)
    ) ENGINE=InnoDB");
    $pdo->exec("CREATE TABLE IF NOT EXISTS messages (
      id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      sender_name  VARCHAR(120) NOT NULL,
      sender_email VARCHAR(160) NOT NULL,
      body         TEXT NOT NULL,
      is_read      TINYINT(1) NOT NULL DEFAULT 0,
      ip_hash      CHAR(64) NULL,
      created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_msg_created (created_at),
      INDEX idx_msg_ip (ip_hash, created_at)
    ) ENGINE=InnoDB");
    $pdo->exec("CREATE TABLE IF NOT EXISTS login_failures (
      id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      ip_hash    CHAR(64) NOT NULL,
      account    VARCHAR(160) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_fail_ip (ip_hash, created_at),
      INDEX idx_fail_acct (ip_hash, account, created_at)
    ) ENGINE=InnoDB");
    if (!$pdo->query("SHOW COLUMNS FROM users LIKE 'must_change_password'")->fetch()) {
        $pdo->exec('ALTER TABLE users ADD COLUMN must_change_password TINYINT(1) NOT NULL DEFAULT 0 AFTER is_active');
    }
    // the portfolio's LinkedIn link became a Facebook link
    if ($pdo->query("SHOW COLUMNS FROM profile LIKE 'linkedin_url'")->fetch() && !$pdo->query("SHOW COLUMNS FROM profile LIKE 'facebook_url'")->fetch()) {
        $pdo->exec('ALTER TABLE profile CHANGE linkedin_url facebook_url VARCHAR(200) NULL');
    }
}

/* ---------- limiting password guessing (by network address, kept in the database) ---------- */
function client_ip_hash(string $purpose = 'login'): string { return hash('sha256', "dj-$purpose|" . ($_SERVER['REMOTE_ADDR'] ?? '')); }

/** Stops guessing: at most 5 wrong tries per account and 10 in total from one network address, per 15 minutes. */
function check_guess_limit(string $account): void
{
    $ip = client_ip_hash();
    $row = q('SELECT COUNT(*) AS total, SUM(account = ?) AS mine FROM login_failures WHERE ip_hash = ? AND created_at > NOW() - INTERVAL 15 MINUTE', [$account, $ip])->fetch();
    if ((int) $row['mine'] >= 5 || (int) $row['total'] >= 10) {
        fail('Too many attempts. Please wait a few minutes and try again.', 429);
    }
}
function record_wrong_guess(string $account): void
{
    q('INSERT INTO login_failures (ip_hash, account) VALUES (?, ?)', [client_ip_hash(), mb_substr($account, 0, 160)]);
    if (random_int(1, 50) === 1) { q('DELETE FROM login_failures WHERE created_at < NOW() - INTERVAL 1 DAY'); }
    usleep(400000);   // slows down guessing a little more
}
function clear_wrong_guesses(string $account): void { q('DELETE FROM login_failures WHERE ip_hash = ? AND account = ?', [client_ip_hash(), $account]); }

/** Password rule for choosing your own password. Returns a message, or '' when it is fine. */
function weak_password(string $pw, ?array $user = null): string
{
    if (mb_strlen($pw) < 8) { return 'Use at least 8 characters.'; }
    if (in_array(strtolower($pw), ['admin123', 'password', 'password1', '12345678', '123456789', 'qwertyui', 'docjorge'], true)) { return 'That password is too easy to guess.'; }
    if ($user && strtolower($pw) === strtolower((string) $user['email'])) { return 'Don\'t use your email address as your password.'; }
    return '';
}

function q(string $sql, array $params = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute($params);
    return $st;
}

/* ---------- replies ---------- */
function reply(array $data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}
function fail(string $message, int $status = 400): void { reply(['error' => $message], $status); }

/* ---------- Live Server support ----------
   Pages served by Live Server (e.g. http://127.0.0.1:5500) are a different
   "origin" than Apache (http://127.0.0.1), so the browser asks permission
   first (CORS). Only Live Server addresses on this computer are allowed. */
function allow_live_server(): void
{
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if (!config('allow_live_server') || !preg_match('#^http://(127\.0\.0\.1|localhost):55\d\d$#', $origin)) { return; }
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Access-Control-Allow-Credentials: true');
    header('Vary: Origin');
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
        header('Access-Control-Allow-Methods: GET, POST');
        header('Access-Control-Allow-Headers: Content-Type, X-Requested-With');
        header('Access-Control-Max-Age: 600');
        http_response_code(204);
        exit;
    }
}

/* ---------- session / auth ---------- */
function start_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) { return; }
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || strtolower($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https';
    ini_set('session.use_strict_mode', '1');      // never accept a session id the server didn't create
    ini_set('session.use_only_cookies', '1');     // never take a session id from the address
    ini_set('session.use_trans_sid', '0');
    ini_set('session.gc_maxlifetime', (string) SESSION_MAX);
    session_name('DJSESSID');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => $https]);
    session_start();

    // Logged in too long, or idle too long? Then the login ends.
    if (!empty($_SESSION['uid'])) {
        $now = time();
        if ($now - (int) ($_SESSION['seen'] ?? 0) > SESSION_IDLE || $now - (int) ($_SESSION['born'] ?? 0) > SESSION_MAX) {
            $_SESSION = [];
            session_regenerate_id(true);
        } elseif ($now - (int) $_SESSION['seen'] > 60) {
            $_SESSION['seen'] = $now;                 // refreshed at most once a minute
        }
    }
}
const SESSION_IDLE = 2 * 3600;    // logged out after 2 hours without activity
const SESSION_MAX = 12 * 3600;    // and after 12 hours in any case

/** Starts a fresh login for this user (new session id, timers, password stamp). */
function begin_login(array $u): void
{
    session_regenerate_id(true);
    $_SESSION = ['uid' => (int) $u['id'], 'born' => time(), 'seen' => time(), 'pwv' => password_stamp($u['password_hash'])];
}
/** Changes whenever the password changes, so other logins of that account end. */
function password_stamp(string $hash): string { return substr(hash('sha256', 'dj-pw|' . $hash), 0, 16); }

/** The logged-in user (fresh from the database), or null. */
function me(bool $reload = false): ?array
{
    static $cache = false, $cachedFor = null;
    $id = $_SESSION['uid'] ?? null;
    if (!$reload && $cache !== false && $cachedFor === $id) { return $cache; }   // re-read after login/logout or when asked
    $cachedFor = $id;
    $cache = null;
    if ($id) {
        $u = q('SELECT * FROM users WHERE id = ? AND is_active = 1', [$id])->fetch();
        // a disabled account, or a password changed since this login, ends the login
        if ($u && hash_equals((string) ($_SESSION['pwv'] ?? ''), password_stamp($u['password_hash']))) { $cache = $u; }
        else { $_SESSION = []; $cachedFor = null; }
    }
    return $cache;
}
function is_admin(): bool { $u = me(); return $u !== null && $u['role'] === 'admin'; }
function require_login(): array { $u = me(); if (!$u) { fail('Please log in again.', 401); } return $u; }
function require_admin(): array { $u = require_login(); if ($u['role'] !== 'admin') { fail('Only administrators can do that.', 403); } return $u; }

function log_activity(string $action, string $target = ''): void
{
    $u = me();
    q('INSERT INTO activity_log (user_id, user_name, action, target) VALUES (?, ?, ?, ?)',
        [$u['id'] ?? null, $u['full_name'] ?? 'Guest', mb_substr($action, 0, 60), mb_substr($target, 0, 255)]);
}

/* ---------- date helpers (MySQL "Y-m-d H:i:s" <-> page "Y-m-dTH:i") ---------- */
function to_js_dt(?string $v): ?string { return $v ? str_replace(' ', 'T', substr($v, 0, 16)) : null; }
function from_js_dt($v): ?string
{
    $v = trim((string) $v);
    if (!preg_match('/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}$/', $v)) { return null; }
    return str_replace('T', ' ', $v) . ':00';
}

/* ---------- storage ---------- */
function storage_path(string $sub, string $name = ''): string
{
    $dir = config('storage') . '/' . $sub;
    if (!is_dir($dir)) { mkdir($dir, 0775, true); }
    return $dir . ($name !== '' ? '/' . basename($name) : '');
}
function random_name(): string { return bin2hex(random_bytes(16)); }
function delete_stored(string $sub, ?string $name): void
{
    if ($name) { $p = storage_path($sub, $name); if (is_file($p)) { @unlink($p); } }
}

/** Saves a "data:image/...;base64," string as a file. Returns [stored_name, mime, size]. */
function save_data_image(string $dataUrl, string $sub, int $maxBytes = 10485760): array
{
    if (!preg_match('#^data:(image/[a-z+]+);base64,(.+)$#s', $dataUrl, $m)) { fail('That picture could not be read.'); }
    $bin = base64_decode($m[2], true);
    if ($bin === false || strlen($bin) === 0) { fail('That picture could not be read.'); }
    if (strlen($bin) > $maxBytes) { fail('That picture is too large.'); }
    $info = @getimagesizefromstring($bin);
    $mime = $info['mime'] ?? '';
    if (!isset(ALLOWED_IMAGE_MIME[$mime])) { fail('Only JPG, PNG, WebP or GIF pictures are allowed.'); }
    $name = random_name() . '.' . ALLOWED_IMAGE_MIME[$mime];
    file_put_contents(storage_path($sub, $name), $bin);
    return [$name, $mime, strlen($bin)];
}

/* ---------- access rules (the server is the one that decides) ---------- */
function all_folders(): array { return q('SELECT id, parent_id, name, is_private FROM folders')->fetchAll(); }

/** Ids of folders that are private or inside a private folder. */
function private_folder_ids(array $folders): array
{
    $children = [];
    foreach ($folders as $f) { $children[(int) $f['parent_id']][] = (int) $f['id']; }
    $out = [];
    foreach ($folders as $f) {
        if (!$f['is_private']) { continue; }
        $stack = [(int) $f['id']];
        while ($stack) {
            $id = array_pop($stack);
            if (isset($out[$id])) { continue; }
            $out[$id] = true;
            foreach ($children[$id] ?? [] as $c) { $stack[] = $c; }
        }
    }
    return $out;
}

/** null | 'view' | 'download' for the current user. */
function document_access(array $doc): ?string
{
    $u = me();
    if (!$u) { return null; }
    if ($u['role'] === 'admin') { return 'download'; }
    if ($doc['is_private']) { return null; }
    if ($doc['folder_id'] && isset(private_folder_ids(all_folders())[(int) $doc['folder_id']])) { return null; }
    $p = q('SELECT access_level FROM document_permissions WHERE document_id = ? AND user_id = ?', [$doc['id'], $u['id']])->fetch();
    if (!$p) { return null; }
    return ($p['access_level'] === 'download' && $doc['allow_download']) ? 'download' : 'view';
}

/* ---------- share links (anyone with the link, no account needed) ---------- */
/** The link and its document, or null. Also says whether it has expired (by the database clock). */
function find_share(string $token): ?array
{
    if (!preg_match('/^[a-f0-9]{32}$/', $token)) { return null; }
    $row = q('SELECT l.*, (l.expires_at IS NOT NULL AND l.expires_at < NOW()) AS expired,
                     d.original_name, d.stored_name, d.file_ext, d.mime_type, d.file_size, d.is_private, d.folder_id,
                     d.allow_download AS doc_allow_download, d.updated_at
              FROM share_links l JOIN documents d ON d.id = l.document_id WHERE l.token = ?', [$token])->fetch();
    return $row ?: null;
}

/** Why a link can't be used right now ('off' | 'expired' | 'unavailable'), or null when it works. */
function share_problem(array $link): ?string
{
    if (!$link['is_active']) { return 'off'; }
    if ($link['expired']) { return 'expired'; }
    // private files, and files in private folders, are never reachable through a link
    if ($link['is_private'] || ($link['folder_id'] && isset(private_folder_ids(all_folders())[(int) $link['folder_id']]))) { return 'unavailable'; }
    return null;
}

/** A password-protected link counts as unlocked in this browser session until its password changes. */
function share_unlocked(array $link): bool
{
    if (!$link['password_hash']) { return true; }
    $key = substr(hash('sha256', $link['password_hash']), 0, 24);
    return hash_equals($key, (string) ($_SESSION['share'][$link['token']] ?? ''));
}
function share_unlock(array $link): void
{
    $_SESSION['share'][$link['token']] = substr(hash('sha256', (string) $link['password_hash']), 0, 24);
}

/** Download needs both the link's setting and the file's "Allow download" master switch. */
function share_can_download(array $link): bool { return $link['allow_download'] && $link['doc_allow_download']; }
/** Types the browser may show directly; everything else can only be downloaded. */
function inline_mime(string $mime): bool { return (bool) preg_match('#^(application/pdf|image/(jpeg|png)|text/plain|text/csv)$#', $mime); }

function album_visible(array $album): bool
{
    if ($album['visibility'] === 'public') { return true; }
    $u = me();
    if (!$u) { return false; }
    if ($u['role'] === 'admin') { return true; }
    if ($album['visibility'] !== 'selected') { return false; }
    return (bool) q('SELECT 1 FROM album_users WHERE album_id = ? AND user_id = ?', [$album['id'], $u['id']])->fetch();
}

/* ---------- snapshot: everything the current visitor may see ---------- */
function bool_(mixed $v): bool { return (bool) (int) $v; }

function snapshot(): array
{
    $u = me();
    $admin = $u && $u['role'] === 'admin';
    $out = [
        'me' => $u ? map_user($u) : null,
        'users' => [], 'folders' => [], 'documents' => [], 'permissions' => [], 'links' => [], 'messages' => [],
        'events' => [], 'albums' => [], 'photos' => [], 'activity' => [],
    ];

    // ----- portfolio (public) -----
    $p = q('SELECT * FROM profile WHERE id = 1')->fetch() ?: [];
    $out['profile'] = [
        'fullName' => $p['full_name'] ?? '', 'suffix' => $p['title_suffix'] ?? '', 'intro' => $p['intro'] ?? '',
        'aboutHeadline' => $p['about_headline'] ?? '', 'biography' => $p['biography'] ?? '',
        'currentPosition' => $p['current_position'] ?? '', 'yearsOfService' => $p['years_of_service'] ?? '',
        'email' => $p['email'] ?? '', 'phone' => $p['phone'] ?? '', 'officeAddress' => $p['office_address'] ?? '',
        'facebook' => $p['facebook_url'] ?? '', 'roles' => $p['roles'] ?? '', 'teaching' => $p['teaching'] ?? '',
        'research' => $p['research_focus'] ?? '', 'openTo' => $p['open_to'] ?? '', 'consultation' => $p['consultation_hours'] ?? '',
        'photo' => !empty($p['photo_stored_name']) ? 'api/file.php?profile=photo&v=' . substr($p['photo_stored_name'], 0, 8) : null,
        'aboutPhoto' => !empty($p['about_photo_stored_name']) ? 'api/file.php?profile=about&v=' . substr($p['about_photo_stored_name'], 0, 8) : null,
    ];
    $out['education'] = array_map(fn($r) => ['id' => (int) $r['id'], 'degree' => $r['degree'], 'school' => $r['school'], 'year' => $r['year'] ?? ''],
        q('SELECT * FROM education ORDER BY sort_order, id')->fetchAll());
    $out['experience'] = array_map(fn($r) => ['id' => (int) $r['id'], 'position' => $r['position'], 'institution' => $r['institution'],
        'startYear' => $r['start_year'], 'endYear' => $r['end_year'] ?? ''], q('SELECT * FROM experience ORDER BY sort_order, id')->fetchAll());
    $out['credentials'] = array_map(fn($r) => ['id' => (int) $r['id'], 'type' => $r['type'], 'name' => $r['name'], 'issuer' => $r['issuer'] ?? '', 'year' => $r['year'] ?? ''],
        q('SELECT * FROM credentials ORDER BY sort_order, id')->fetchAll());
    $out['publications'] = array_map(fn($r) => ['id' => (int) $r['id'], 'title' => $r['title'], 'venue' => $r['venue'] ?? '', 'year' => $r['year'] ?? '',
        'type' => $r['type'], 'url' => $r['url'] ?? '', 'authors' => $r['authors'] ?? ''], q('SELECT * FROM publications ORDER BY sort_order, id')->fetchAll());

    if (!$u) { return $out; }   // guests: portfolio only

    // ----- users -----
    $out['users'] = $admin ? array_map('map_user', q('SELECT * FROM users ORDER BY role, full_name')->fetchAll()) : [map_user($u)];

    // ----- folders, documents, permissions -----
    $folders = all_folders();
    if ($admin) {
        $out['folders'] = array_map(fn($f) => ['id' => (int) $f['id'], 'parentId' => $f['parent_id'] ? (int) $f['parent_id'] : null,
            'name' => $f['name'], 'private' => bool_($f['is_private'])], $folders);
        $docs = q('SELECT * FROM documents')->fetchAll();
        $perms = q('SELECT * FROM document_permissions')->fetchAll();
    } else {
        $hidden = private_folder_ids($folders);
        $docs = array_values(array_filter(
            q('SELECT d.* FROM documents d JOIN document_permissions p ON p.document_id = d.id AND p.user_id = ? WHERE d.is_private = 0', [$u['id']])->fetchAll(),
            fn($d) => !$d['folder_id'] || !isset($hidden[(int) $d['folder_id']])
        ));
        $perms = q('SELECT * FROM document_permissions WHERE user_id = ?', [$u['id']])->fetchAll();
    }
    $out['documents'] = array_map(fn($d) => [
        'id' => (int) $d['id'], 'folderId' => $d['folder_id'] ? (int) $d['folder_id'] : null, 'name' => $d['original_name'],
        'ext' => $d['file_ext'], 'size' => (int) $d['file_size'], 'private' => bool_($d['is_private']),
        'allowDownload' => bool_($d['allow_download']), 'createdAt' => to_js_dt($d['created_at']), 'updatedAt' => to_js_dt($d['updated_at']),
    ], $docs);
    $out['permissions'] = array_map(fn($p) => ['id' => (int) $p['id'], 'docId' => (int) $p['document_id'], 'userId' => (int) $p['user_id'], 'level' => $p['access_level']], $perms);
    if ($admin) {
        $out['links'] = array_map(fn($l) => [
            'id' => (int) $l['id'], 'docId' => (int) $l['document_id'], 'token' => $l['token'], 'label' => $l['label'] ?? '',
            'allowDownload' => bool_($l['allow_download']), 'hasPassword' => $l['password_hash'] !== null,
            'expires' => $l['expires_at'] ? substr($l['expires_at'], 0, 10) : '', 'expired' => bool_($l['expired']),
            'active' => bool_($l['is_active']), 'views' => (int) $l['view_count'], 'lastViewed' => to_js_dt($l['last_viewed_at']),
            'createdAt' => to_js_dt($l['created_at']),
        ], q('SELECT *, (expires_at IS NOT NULL AND expires_at < NOW()) AS expired FROM share_links ORDER BY id DESC')->fetchAll());
    }

    // ----- calendar -----
    $events = $admin ? q('SELECT * FROM events ORDER BY start_at')->fetchAll()
                     : q("SELECT * FROM events WHERE visibility = 'public' ORDER BY start_at")->fetchAll();
    $out['events'] = array_map(fn($e) => [
        'id' => (int) $e['id'], 'title' => $e['title'], 'description' => $e['description'] ?? '', 'location' => $e['location'] ?? '',
        'start' => to_js_dt($e['start_at']), 'end' => to_js_dt($e['end_at']), 'visibility' => $e['visibility'], 'color' => $e['color'],
    ], $events);

    // ----- albums and photos -----
    $links = [];
    foreach (q('SELECT album_id, user_id FROM album_users')->fetchAll() as $l) { $links[(int) $l['album_id']][] = (int) $l['user_id']; }
    $albums = [];
    foreach (q('SELECT * FROM albums ORDER BY album_date DESC, id DESC')->fetchAll() as $a) {
        $users = $links[(int) $a['id']] ?? [];
        $visible = $admin || $a['visibility'] === 'public' || ($a['visibility'] === 'selected' && in_array((int) $u['id'], $users, true));
        if (!$visible) { continue; }
        $albums[(int) $a['id']] = [
            'id' => (int) $a['id'], 'title' => $a['title'], 'category' => $a['category'], 'date' => $a['album_date'] ?? '',
            'location' => $a['location'] ?? '', 'visibility' => $a['visibility'], 'eventId' => $a['event_id'] ? (int) $a['event_id'] : null,
            'userIds' => $admin ? $users : array_values(array_intersect($users, [(int) $u['id']])),
        ];
    }
    $out['albums'] = array_values($albums);
    foreach (q('SELECT id, album_id, original_name, created_at FROM photos ORDER BY id')->fetchAll() as $ph) {
        if (!isset($albums[(int) $ph['album_id']])) { continue; }
        $out['photos'][] = ['id' => (int) $ph['id'], 'albumId' => (int) $ph['album_id'], 'name' => $ph['original_name'],
            'src' => 'api/file.php?photo=' . $ph['id'], 'createdAt' => to_js_dt($ph['created_at'])];
    }

    // ----- messages from the portfolio contact form (admin) -----
    if ($admin) {
        $out['messages'] = array_map(fn($m) => ['id' => (int) $m['id'], 'name' => $m['sender_name'], 'email' => $m['sender_email'],
            'body' => $m['body'], 'read' => bool_($m['is_read']), 'createdAt' => to_js_dt($m['created_at'])],
            q('SELECT id, sender_name, sender_email, body, is_read, created_at FROM messages ORDER BY id DESC')->fetchAll());
    }

    // ----- activity (admin) -----
    if ($admin) {
        $out['activity'] = array_map(fn($a) => ['at' => to_js_dt($a['created_at']), 'user' => $a['user_name'] ?? '', 'action' => $a['action'], 'target' => $a['target'] ?? ''],
            q('SELECT * FROM activity_log ORDER BY id DESC LIMIT 200')->fetchAll());
    }
    return $out;
}

function map_user(array $u): array
{
    return ['id' => (int) $u['id'], 'name' => $u['full_name'], 'email' => $u['email'], 'role' => $u['role'],
        'color' => $u['avatar_color'], 'active' => bool_($u['is_active']), 'lastLogin' => to_js_dt($u['last_login']),
        'mustChangePassword' => bool_($u['must_change_password'] ?? 0),
        'createdAt' => to_js_dt($u['created_at'])];
}
