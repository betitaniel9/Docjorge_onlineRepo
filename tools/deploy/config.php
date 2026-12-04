<?php
/* =====================================================================
   Settings for the LIVE website.  >>> Edit the two CHANGE_ME values. <<<

   Use the database name, user and password your web host gave you
   (in cPanel: "MySQL Databases"). Don't use the "root" user online.
   The site refuses to run until the CHANGE_ME values are replaced.
   ===================================================================== */
$env = function (string $name, $default) { $v = getenv($name); return $v === false ? $default : $v; };

return [
    'db_host' => $env('DJ_DB_HOST', 'localhost'),            // usually "localhost" on shared hosting
    'db_port' => (int) $env('DJ_DB_PORT', 3306),
    'db_name' => $env('DJ_DB_NAME', 'u343903063_JorgeDB'),
    'db_user' => $env('DJ_DB_USER', 'CHANGE_ME_database_user'),
    'db_pass' => $env('DJ_DB_PASS', 'CHANGE_ME_database_password'),

    // Where uploaded files are kept. The storage folder is blocked from the web by
    // storage/.htaccess. Safer still: move it OUTSIDE the public web folder and put
    // its full path here, e.g. '/home/youraccount/docjorge-storage'.
    'storage' => $env('DJ_STORAGE', __DIR__ . '/../storage'),

    // Largest single document upload, in bytes. Your host's PHP limits
    // (upload_max_filesize and post_max_size) must be at least this big.
    'max_upload' => 40 * 1024 * 1024,

    // Only for development with VS Code Live Server. Keep false online.
    'allow_live_server' => false,

    // Logging in with the starting password "admin123" makes you choose a new one first.
    'force_default_password_change' => true,
];
