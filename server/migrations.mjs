// Append migrations. Never edit an applied statement.
export const migrations = [
  [
    1,
    [
      `CREATE TABLE IF NOT EXISTS accounts (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, handle VARCHAR(30) NULL UNIQUE, password_hash VARCHAR(250) NULL,
 guest_until DATETIME NULL, goal VARCHAR(30) NOT NULL DEFAULT 'Mindfulness', target TINYINT UNSIGNED NOT NULL DEFAULT 3,
 minutes TINYINT UNSIGNED NOT NULL DEFAULT 5, zone VARCHAR(80) NOT NULL DEFAULT 'UTC',
 onboarded BOOLEAN NOT NULL DEFAULT FALSE, created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 INDEX guest_expiry(guest_until)
 ) ENGINE=InnoDB`,
      `CREATE TABLE IF NOT EXISTS logins (
 digest CHAR(64) PRIMARY KEY, account_id INT UNSIGNED NOT NULL, expires DATETIME NOT NULL,
 INDEX expiry(expires), INDEX login_account(account_id),
 FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE
 ) ENGINE=InnoDB`,
      `CREATE TABLE IF NOT EXISTS routines (
 id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, owner_id INT UNSIGNED NULL, title VARCHAR(100) NOT NULL,
 goal VARCHAR(30) NOT NULL, description VARCHAR(500) NOT NULL, cover TINYINT UNSIGNED NOT NULL,
 seconds INT UNSIGNED NOT NULL, step_count TINYINT UNSIGNED NOT NULL, revision INT UNSIGNED NOT NULL DEFAULT 1,
 shared BOOLEAN NOT NULL DEFAULT FALSE, INDEX by_owner(owner_id,id), INDEX public_list(shared,id),
 FOREIGN KEY(owner_id) REFERENCES accounts(id) ON DELETE CASCADE
 ) ENGINE=InnoDB`,
      `CREATE TABLE IF NOT EXISTS steps (
 routine_id INT UNSIGNED NOT NULL, ordinal TINYINT UNSIGNED NOT NULL, title VARCHAR(80) NOT NULL,
 instruction VARCHAR(400) NOT NULL, seconds SMALLINT UNSIGNED NOT NULL, PRIMARY KEY(routine_id,ordinal),
 FOREIGN KEY(routine_id) REFERENCES routines(id) ON DELETE CASCADE
 ) ENGINE=InnoDB`,
      `CREATE TABLE IF NOT EXISTS bookmarks (
 account_id INT UNSIGNED NOT NULL, routine_id INT UNSIGNED NOT NULL,
 PRIMARY KEY(account_id,routine_id), INDEX by_routine(routine_id),
 FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE,
 FOREIGN KEY(routine_id) REFERENCES routines(id) ON DELETE CASCADE
 ) ENGINE=InnoDB`,
      `CREATE TABLE IF NOT EXISTS practices (
 id CHAR(36) PRIMARY KEY, account_id INT UNSIGNED NOT NULL, routine_id INT UNSIGNED NULL,
 snapshot JSON NOT NULL, started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 finished_at DATETIME NULL, local_day DATE NULL, seconds INT UNSIGNED NULL, mood VARCHAR(18) NULL, note VARCHAR(600) NULL,
 INDEX account_history(account_id), INDEX source_id(routine_id),
 FOREIGN KEY(account_id) REFERENCES accounts(id) ON DELETE CASCADE,
 FOREIGN KEY(routine_id) REFERENCES routines(id) ON DELETE SET NULL
 ) ENGINE=InnoDB`,
      `CREATE TABLE IF NOT EXISTS budgets (
 scope_key CHAR(64) PRIMARY KEY, hits INT UNSIGNED NOT NULL, until_at DATETIME NOT NULL, INDEX gc(until_at)
 ) ENGINE=InnoDB`,
    ],
  ],
  [
    2,
    [
      `CREATE INDEX weekly_history ON practices(account_id,local_day,finished_at,id)`,
    ],
  ],
];
