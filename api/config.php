<?php
/* =====================================================================
   Database settings. These are the XAMPP defaults (user "root", no
   password). Change them here if your MySQL is set up differently.
   ===================================================================== */
return [
    'db_host' => '127.0.0.1',
    'db_port' => 3306,
    'db_name' => 'online_repo',
    'db_user' => 'root',
    'db_pass' => '',

    // Where uploaded files are kept (blocked from direct web access by
    // storage/.htaccess; files are only served through api/file.php).
    'storage' => __DIR__ . '/../storage',

    // Largest single document upload, in bytes (PHP's own limit in
    // php.ini, upload_max_filesize = 40M in XAMPP, also applies).
    'max_upload' => 40 * 1024 * 1024,

    // Lets pages opened with VS Code Live Server (ports 5500-5599 on this
    // computer) use this API while XAMPP runs in the background.
    // Set to false before putting the site online.
    'allow_live_server' => true,

    // Logging in with the starting password "admin123" makes you choose a new one first.
    'force_default_password_change' => true,
];
