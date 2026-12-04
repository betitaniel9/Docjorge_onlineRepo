# Putting the Doc Jorge site online

_Package built 2026-12-04._

This package has everything the live website needs:

| In the package | What it is |
|---|---|
| `docjorge/` | The website. Upload what is **inside** it to your web space. |
| `install/online_repo.sql` | Creates the database tables and the first admin account. |
| `DEPLOY.md` | This guide. |

Your notes and the uploads on your own computer are **not** included.

## What the web host needs

- **PHP 8.0 or newer**, with the `pdo_mysql`, `fileinfo` and `mbstring` extensions (standard on most hosts).
- **MySQL 5.7+ or MariaDB 10.3+**.
- **Apache** (or LiteSpeed) that reads `.htaccess` files. This is the usual "shared hosting / cPanel" setup.
  On nginx, see [Not on Apache?](#not-on-apache) below. This matters for privacy.
- **HTTPS** (a free Let's Encrypt certificate is fine). The site sends everyone to `https://` automatically.

## 1. Create the database

1. In your host's control panel (cPanel: **MySQL Databases**), create a **database** and a **database user** with a strong password.
2. Give that user **all privileges** on that database.
3. Open **phpMyAdmin**, choose the new database, open **Import**, choose `install/online_repo.sql`, then click **Go**.

   This creates 17 tables and one admin account. It only adds tables to the database you chose; it never deletes a database.

## 2. Upload the website

Upload everything **inside** `docjorge/` to your web folder (often `public_html/`, or a subfolder such as `public_html/docjorge/`).
Use FTP / SFTP or the control panel's File Manager. Make sure hidden files such as `.htaccess` are uploaded too.

## 3. Connect it to the database

Open `api/config.php` on the server and replace the three `CHANGE_ME` values with the database name, user and password from step 1.
Until you do, the site shows "The site is not set up yet".

Make the `storage/` folder **writable** by PHP (usually permission `755`; some hosts need `775`). Uploaded files go there.

## 4. First login: change the password right away

1. Go to `https://your-site/login.html`.
2. Log in with **admin@docjorge.local** / **admin123**.
3. You are taken straight to **My account** and must choose a new password before anything else works.
4. Then open **Users and Access** → **Edit** on your account and change the email to your real one.

## 5. Check that private things are private

Open these addresses in a browser. **Each one must be refused** (an error page such as "403 Forbidden"):

- `https://your-site/storage/`
- `https://your-site/api/config.php` (a blank page is also fine; it must never show the password)
- `https://your-site/api/lib.php`

Also check:

- `http://your-site/` (without the s) switches to `https://`.
- The public portfolio opens, and **Write a Letter** sends a message that appears under **Messages**.
- Upload a test document, open it, then delete it.

If `storage/` is **not** refused, stop: uploaded files would be public. See [Not on Apache?](#not-on-apache).

## 6. Recommended PHP settings

Most hosts let you change these in the control panel ("Select PHP version" → Options, or "MultiPHP INI Editor"):

| Setting | Value | Why |
|---|---|---|
| `display_errors` | Off | Don't show error details to visitors (the site also turns this off itself) |
| `upload_max_filesize` | 40M | Largest document you can upload |
| `post_max_size` | 40M or more | Same |
| `session.cookie_secure` | On | Login cookie only over https (also automatic when the site runs on https) |

## Keep backups

Nothing is backed up automatically. Regularly download:

1. **The database**: phpMyAdmin → your database → **Export** → Go.
2. **The `storage/` folder**: it holds every uploaded document and picture.

Many hosts offer automatic backups in the control panel. Turn them on if you can.

## Updating the site later

Upload the new files over the old ones, **but keep** your `api/config.php` and the `storage/` folder.
New database tables are added automatically the first time the updated site runs.

## Not on Apache?

The privacy rules are in `.htaccess` files, which only Apache and LiteSpeed read. On **nginx**, add this to the site's `server { }` block:

```nginx
location ~ ^/(storage|database|tools)/       { deny all; }
location ~ ^/api/(config|lib)\.php$       { deny all; }
location ~ /\.                            { deny all; }
location ~ \.(md|sql|ps1|log|ini|bak)$    { deny all; }
add_header X-Frame-Options "SAMEORIGIN" always;
add_header X-Content-Type-Options "nosniff" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
```

Even safer on any server: move `storage/` outside the public web folder and put its full path in `api/config.php` (`'storage' => '/home/you/docjorge-storage'`).

## If something goes wrong

| What you see | What to do |
|---|---|
| **Every page shows "500 Internal Server Error"** right after uploading | The host doesn't allow one of the settings in the main `.htaccess`. Delete the line `Options -Indexes` from it and try again. If that doesn't help, ask the host to set `AllowOverride All` for your site. |
| "The site is not set up yet" | Fill in `api/config.php` (step 3). |
| "Cannot connect to the database" | The database name, user or password in `api/config.php` is wrong, or the user has no privileges on the database. |
| Uploads fail | Make `storage/` writable (step 3), and check the PHP upload limits (step 6). |
| A page keeps going back to http, or loops | The host's https is set up in front of the site. The `.htaccess` already handles the usual `X-Forwarded-Proto` header; ask the host if it still loops. |

## Good to know

- **Email:** messages from the contact form go to **Messages** in the admin panel. No email is sent yet.
- **Forgot the admin password?** In phpMyAdmin, run:
  `UPDATE users SET password_hash = '$2y$12$6/3rZkrje4pfKBXbbV0.JOY.LXzECyEHK9PmDHeTncNbBAblww8f.', must_change_password = 1 WHERE email = 'your@email';`
  Then log in with `admin123` and choose a new password.
- **Share links** use the site's real address automatically, so they work for anyone once the site is online.
- **Security built in:** passwords are stored as bcrypt hashes. Logins pause after 5 wrong passwords per account, or 10 from one network address, for 15 minutes. You're logged out after 2 hours without activity (12 hours at most), and changing a password logs that account out on every other device. Other websites can't send changes on your behalf. Pages can't be framed by other sites. Every file request is checked against who is asking.
