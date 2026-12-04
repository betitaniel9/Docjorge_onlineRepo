-- =====================================================================
--  Doc Jorge Digital Repository - database "online_repo"
--  The website reads and writes this database through api/index.php.
--
--  Import in XAMPP: start MySQL -> open http://localhost/phpmyadmin
--  -> Import tab -> choose this file -> Go
--
--  WARNING: importing again DELETES the existing online_repo database
--  (all users, files, schedules, albums) and starts fresh.
--
--  Login (password hash is bcrypt, PHP password_hash()):
--     Admin : admin@docjorge.local / admin123
-- =====================================================================

DROP DATABASE IF EXISTS online_repo;
CREATE DATABASE online_repo CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE online_repo;

-- ---------------------------------------------------------------------
-- Users (administrator + people that files/albums are shared with)
-- ---------------------------------------------------------------------
CREATE TABLE users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  full_name     VARCHAR(120) NOT NULL,
  email         VARCHAR(160) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  role          ENUM('admin','user') NOT NULL DEFAULT 'user',
  avatar_color  ENUM('blue','gold','maroon','green') NOT NULL DEFAULT 'blue',
  is_active     TINYINT(1) NOT NULL DEFAULT 1,
  must_change_password TINYINT(1) NOT NULL DEFAULT 0,   -- 1 = must choose a new password at next login
  last_login    DATETIME NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Documents: nested folders, files, per-user permissions
-- ---------------------------------------------------------------------
CREATE TABLE folders (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  parent_id   INT UNSIGNED NULL,
  name        VARCHAR(150) NOT NULL,
  is_private  TINYINT(1) NOT NULL DEFAULT 0,
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_folder_parent FOREIGN KEY (parent_id)  REFERENCES folders(id) ON DELETE CASCADE,
  CONSTRAINT fk_folder_user   FOREIGN KEY (created_by) REFERENCES users(id)   ON DELETE SET NULL,
  INDEX idx_folder_parent (parent_id)
) ENGINE=InnoDB;

CREATE TABLE documents (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  folder_id      INT UNSIGNED NULL,
  original_name  VARCHAR(255) NOT NULL,
  stored_name    VARCHAR(80)  NOT NULL UNIQUE,     -- random name on disk
  file_ext       VARCHAR(10)  NOT NULL,
  mime_type      VARCHAR(120) NOT NULL,
  file_size      BIGINT UNSIGNED NOT NULL DEFAULT 0,
  is_private     TINYINT(1) NOT NULL DEFAULT 0,    -- "Make private": only the admin sees it
  allow_download TINYINT(1) NOT NULL DEFAULT 0,    -- "Allow download": master switch
  uploaded_by    INT UNSIGNED NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_doc_folder FOREIGN KEY (folder_id)   REFERENCES folders(id) ON DELETE CASCADE,
  CONSTRAINT fk_doc_user   FOREIGN KEY (uploaded_by) REFERENCES users(id)   ON DELETE SET NULL,
  INDEX idx_doc_folder (folder_id)
) ENGINE=InnoDB;

CREATE TABLE document_permissions (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  document_id  INT UNSIGNED NOT NULL,
  user_id      INT UNSIGNED NOT NULL,
  access_level ENUM('view','download') NOT NULL DEFAULT 'view',
  granted_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_doc_user (document_id, user_id),
  CONSTRAINT fk_perm_doc  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
  CONSTRAINT fk_perm_user FOREIGN KEY (user_id)     REFERENCES users(id)     ON DELETE CASCADE
) ENGINE=InnoDB;

-- Share links: anyone with the link can open the file, no account needed.
-- (api/lib.php also creates this table on an older database.)
CREATE TABLE share_links (
  id             INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  document_id    INT UNSIGNED NOT NULL,
  token          CHAR(32) NOT NULL UNIQUE,          -- random, the secret part of the link
  label          VARCHAR(120) NULL,                 -- who it was sent to, e.g. "Review panel"
  allow_download TINYINT(1) NOT NULL DEFAULT 0,     -- also needs documents.allow_download
  password_hash  VARCHAR(255) NULL,                 -- optional, bcrypt
  expires_at     DATETIME NULL,                     -- optional
  is_active      TINYINT(1) NOT NULL DEFAULT 1,
  view_count     INT UNSIGNED NOT NULL DEFAULT 0,
  last_viewed_at DATETIME NULL,
  created_by     INT UNSIGNED NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_link_doc  FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
  CONSTRAINT fk_link_user FOREIGN KEY (created_by)  REFERENCES users(id)     ON DELETE SET NULL,
  INDEX idx_link_doc (document_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Messages sent from the portfolio's contact form ("Write a Letter").
-- Read them in the admin panel under Messages.
-- (api/lib.php also creates this table on an older database.)
-- ---------------------------------------------------------------------
CREATE TABLE messages (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  sender_name  VARCHAR(120) NOT NULL,
  sender_email VARCHAR(160) NOT NULL,
  body         TEXT NOT NULL,
  is_read      TINYINT(1) NOT NULL DEFAULT 0,
  ip_hash      CHAR(64) NULL,                 -- hashed address, only used to limit spam
  created_at   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_msg_created (created_at),
  INDEX idx_msg_ip (ip_hash, created_at)
) ENGINE=InnoDB;

-- Wrong passwords, counted per network address so guessing can be paused.
-- (api/lib.php also creates this table on an older database.)
CREATE TABLE login_failures (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ip_hash    CHAR(64) NOT NULL,             -- hashed address, never the address itself
  account    VARCHAR(160) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_fail_ip (ip_hash, created_at),
  INDEX idx_fail_acct (ip_hash, account, created_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Calendar
-- ---------------------------------------------------------------------
CREATE TABLE events (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title       VARCHAR(160) NOT NULL,
  description TEXT NULL,
  location    VARCHAR(200) NULL,
  start_at    DATETIME NOT NULL,
  end_at      DATETIME NOT NULL,
  visibility  ENUM('public','private') NOT NULL DEFAULT 'public',
  color       ENUM('blue','gold','maroon') NOT NULL DEFAULT 'blue',
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_event_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_event_start (start_at)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Pictures: albums (optionally linked to a calendar event) + photos
-- ---------------------------------------------------------------------
CREATE TABLE albums (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title       VARCHAR(160) NOT NULL,
  category    ENUM('meeting','seminar','conference','other') NOT NULL DEFAULT 'other',
  album_date  DATE NULL,
  location    VARCHAR(200) NULL,
  visibility  ENUM('public','selected','private') NOT NULL DEFAULT 'private',
  event_id    INT UNSIGNED NULL,
  created_by  INT UNSIGNED NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_album_event FOREIGN KEY (event_id)   REFERENCES events(id) ON DELETE SET NULL,
  CONSTRAINT fk_album_user  FOREIGN KEY (created_by) REFERENCES users(id)  ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE album_users (            -- who can see a "Selected users" album
  album_id INT UNSIGNED NOT NULL,
  user_id  INT UNSIGNED NOT NULL,
  PRIMARY KEY (album_id, user_id),
  CONSTRAINT fk_au_album FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE,
  CONSTRAINT fk_au_user  FOREIGN KEY (user_id)  REFERENCES users(id)  ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE photos (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  album_id      INT UNSIGNED NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name   VARCHAR(80)  NOT NULL UNIQUE,
  mime_type     VARCHAR(60)  NOT NULL,
  file_size     BIGINT UNSIGNED NOT NULL DEFAULT 0,
  caption       VARCHAR(255) NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_photo_album FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE,
  INDEX idx_photo_album (album_id)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Public portfolio
-- ---------------------------------------------------------------------
CREATE TABLE profile (
  id                TINYINT UNSIGNED PRIMARY KEY DEFAULT 1,  -- single row
  full_name         VARCHAR(120) NOT NULL,
  title_suffix      VARCHAR(30)  NOT NULL DEFAULT 'PhD',
  intro             VARCHAR(300) NULL,
  about_headline    VARCHAR(200) NULL,
  biography         TEXT NULL,
  current_position  VARCHAR(160) NULL,
  years_of_service  VARCHAR(10)  NULL,
  photo_stored_name VARCHAR(80)  NULL,
  email             VARCHAR(160) NULL,
  phone             VARCHAR(60)  NULL,
  office_address    VARCHAR(255) NULL,
  facebook_url      VARCHAR(200) NULL,
  roles             VARCHAR(300) NULL,          -- comma separated, scrolling band
  teaching          VARCHAR(80)  NULL,
  research_focus    VARCHAR(80)  NULL,
  open_to           VARCHAR(80)  NULL,
  about_photo_stored_name VARCHAR(80) NULL,
  consultation_hours VARCHAR(120) NULL,
  updated_at        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE education (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  degree     VARCHAR(160) NOT NULL,
  school     VARCHAR(160) NOT NULL,
  year       VARCHAR(10)  NULL,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE experience (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  position    VARCHAR(160) NOT NULL,
  institution VARCHAR(160) NOT NULL,
  start_year  VARCHAR(10)  NOT NULL,
  end_year    VARCHAR(10)  NULL,          -- NULL = "Present"
  sort_order  INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE credentials (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  type       ENUM('award','license','certificate','recognition') NOT NULL DEFAULT 'award',
  name       VARCHAR(200) NOT NULL,
  issuer     VARCHAR(160) NULL,
  year       VARCHAR(10)  NULL,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

CREATE TABLE publications (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  title      VARCHAR(255) NOT NULL,
  authors    VARCHAR(255) NULL,           -- e.g. Dela Cruz, J., & Santos, M.
  venue      VARCHAR(200) NULL,           -- journal, publisher or organization
  year       VARCHAR(10)  NULL,
  type       ENUM('research','article','chapter','book','conference','project') NOT NULL DEFAULT 'research',
  url        VARCHAR(500) NULL,
  sort_order INT NOT NULL DEFAULT 0
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- Activity log (who did what, for the admin)
-- ---------------------------------------------------------------------
CREATE TABLE activity_log (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id    INT UNSIGNED NULL,
  user_name  VARCHAR(120) NULL,             -- kept even if the user is deleted later
  action     VARCHAR(60)  NOT NULL,       -- e.g. upload, share, revoke, delete, login
  target     VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_log_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_log_created (created_at)
) ENGINE=InnoDB;

-- =====================================================================
--  Starting data: only the administrator account and an empty profile.
--  Everything else is added through the website.
--  Change the admin password after the first login.
-- =====================================================================
INSERT INTO users (id, full_name, email, password_hash, role, avatar_color, must_change_password) VALUES
 (1, 'Doc Jorge', 'admin@docjorge.local', '$2y$12$6/3rZkrje4pfKBXbbV0.JOY.LXzECyEHK9PmDHeTncNbBAblww8f.', 'admin', 'blue', 1);

INSERT INTO profile (id, full_name, title_suffix) VALUES (1, '', '');
