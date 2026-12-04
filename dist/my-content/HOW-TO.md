# Moving your content from this computer to the live site

This folder holds what you've already entered locally:

| File | What it is |
|---|---|
| `my-content.sql` | Your database: portfolio text, the admin account, the activity log (17 tables) |
| `storage/profile/…jpg` | Your portfolio photo |

It is kept **out of the deployment zip** on purpose: it contains your login (as a password hash). Don't share it.

Follow `DEPLOY.md` as usual, with two changes:

## A. Database: import `my-content.sql` instead of `online_repo.sql`

1. On the host, create the database and user (DEPLOY.md step 1.1–1.2).
2. In phpMyAdmin, choose that database, open **Import**, choose **`my-content.sql`** (not `install/online_repo.sql`), then click **Go**.
3. Check: the left side lists 17 tables, and `profile` has one row with your name.

Only import one of the two files. If you already imported `online_repo.sql`, importing `my-content.sql` afterwards is fine: it replaces those tables.

## B. Uploads: copy the `storage` folder contents

1. Upload the website as usual (DEPLOY.md step 2).
2. Upload the contents of this folder's `storage/` into the site's `storage/` folder, so you end up with `storage/profile/db88306fb55614f80dcb2c084a13bff8.jpg`. Keep the file name exactly as it is.
3. Make `storage/` (and the folders inside it) writable (DEPLOY.md step 3).

## C. Log in

- The email is **admin@docjorge.local** and the password is the one you use **on this computer**.
  If that is still `admin123`, you'll be asked to choose a new one right away.
- Then change the email to your real one in **Users and Access**.
- Open the public page: your name and photo should be there.

## Doing it again later

If you add more locally before going live, make a fresh copy instead of using this one:

1. Open <http://localhost/phpmyadmin>, click **online_repo** on the left, open **Export**, choose **Quick** with format **SQL**, then click **Go**.
2. Copy the whole local `storage` folder (`documents`, `photos`, `profile`).

Once the site is live, add content **on the live site** only. Importing again would erase whatever was added there.
