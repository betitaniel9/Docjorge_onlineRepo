# Doc Jorge – Digital Repository

A professional portfolio site plus a private dashboard for documents, schedules and pictures.

- **Pages:** HTML, Bootstrap 5, CSS and plain JavaScript.
- **Database:** MySQL (MariaDB) in XAMPP, database name `online_repo`.
- **Connector:** a small PHP API in `api/` that lets the pages read and write the database. XAMPP runs PHP, and browsers cannot talk to MySQL directly.

## Folder structure

```
docjorge/
├── index.html                 Public portfolio (home page)
├── login.html                 Login
├── share.html                 Opens a file from a share link (no account needed)
├── pages/                     Dashboard pages (login required)
│   ├── documents.html         Folders and files in one explorer
│   ├── messages.html          Admin only: letters from the portfolio contact form
│   ├── folders.html           Old link: redirects to documents.html
│   ├── calendar.html
│   ├── pictures.html
│   ├── portfolio.html         Admin only: edit the public portfolio
│   └── users.html             Admin only: users and access
├── api/                       PHP connection to the database
│   ├── config.php             Database name, user, password  <- edit if needed
│   ├── index.php              Login, saving, deleting, uploads (checks permissions)
│   ├── file.php               Sends files and pictures to people allowed to see them
│   └── lib.php                Shared helpers and access rules
├── storage/                   Uploaded files (blocked from direct access)
├── assets/
│   ├── css/style.css          Theme (colours, light/dark, components)
│   ├── js/
│   │   ├── store.js           Talks to api/index.php
│   │   ├── app.js             Shared helpers: sidebar, top bar, dark mode, toasts
│   │   ├── place-search.js    Location suggestions while typing (Photon / OpenStreetMap)
│   │   └── pages/             One script per page
│   └── img/
├── database/
│   └── online_repo.sql        Import this in phpMyAdmin
├── tools/build-deploy.ps1     Builds the copy to put online (dist)
└── docs/
    └── CHANGELOG.txt          Development log
```

## Set it up in XAMPP

1. **Copy the folder.** Copy this whole folder into `C:\Softwares\Xampp\htdocs\` and rename it `docjorge` (no spaces).
2. **Start the servers.** In the XAMPP Control Panel, start **Apache** and **MySQL**.
3. **Import the database (once).**
   1. Open <http://localhost/phpmyadmin>.
   2. Go to the **Import** tab, choose `database/online_repo.sql`, and click **Go**.

   This creates the `online_repo` database with all 17 tables and the admin account.
4. **Open the site:** <http://localhost/docjorge/>.

**Using VS Code Live Server:** this works too. Keep Apache and MySQL running in XAMPP, then click **Go Live**. The pages come from Live Server and the data comes from XAMPP at `http://localhost/docjorge/`. Double-clicking `index.html` does not work, because a file opened from disk cannot reach the database.

If your MySQL `root` user has a password, put it in `api/config.php`.

An internet connection is needed for Bootstrap, the icons and the fonts (loaded from CDNs).

## First login

| Email                  | Password  |
|------------------------|-----------|
| admin@docjorge.local   | admin123  |

After logging in:
1. You are asked to choose a new password first (the starting one, `admin123`, is public). Later, use **Change password** in the account menu.
2. **Users and Access:** change the admin email to yours, then add the people you share with. They choose their own password at first login.
3. **Portfolio:** fill in the public page.
4. **Documents**, **Calendar** and **Pictures:** add folders, files, schedules and albums.

## Checking that the database works

- **Save something.** Add a schedule, then open phpMyAdmin → `online_repo` → `events`. The row is there.
- **Check the log.** `activity_log` records logins, uploads, shares and changes.
- **Check uploads.** Uploaded files go into `storage/documents` and `storage/photos` under random names. The `documents` and `photos` tables hold the real names.

## Security notes

- **Passwords:** stored as bcrypt hashes (PHP `password_hash`). After 5 wrong logins in 5 minutes, the login is paused.
- **Permissions:** the server checks them on every request.
  - Regular users only receive the files, albums and schedules they are allowed to see.
  - Only administrators can change anything.
- **Files:** they are never served directly. `storage/.htaccess` blocks the folder, and `api/file.php` checks access before sending a file.
- **View only:** these users can open PDFs, images and text files in the browser. Other file types need download access.
- **Re-importing:** importing `online_repo.sql` again **erases** the database and starts fresh.
- **Backups:** export the database in phpMyAdmin **and** copy the `storage` folder.

## Upload limits

- **Documents:** up to 40 MB each. This is XAMPP's default, set by `upload_max_filesize` and `post_max_size` in `php.ini`.
- **Pictures:** resized in the browser to a maximum of 1600 px before uploading.

## Putting it online

Build a clean copy for a web host:

```
powershell -ExecutionPolicy Bypass -File tools\build-deploy.ps1
```

This creates `dist\docjorge-deploy\` (and a `.zip` of it) with only the files the live site
needs, a production `api\config.php`, a database script for web hosts, and **DEPLOY.md**,
a step-by-step guide. Notes, tools and your local uploads are left out.

Built in for the live site: logins pause after 5 wrong passwords per account (10 per network
address) even if cookies are cleared; the starting password `admin123` must be changed at
first login; people given a password by an admin choose their own at first login (**My account**);
security headers and an automatic switch to https (`.htaccess`).
