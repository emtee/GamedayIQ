#!/bin/sh
# Daily consistent copy of the database. Keeps at most 14 days, as the privacy notice says.
set -eu
cd "$(dirname "$0")"
docker compose exec -T app node -e '
const { DatabaseSync } = require("node:sqlite");
const fs = require("node:fs");
process.umask(0o077);
const dir = "/var/lib/gameday/backups";
fs.mkdirSync(dir, { recursive: true });
const file = dir + "/gameday-" + new Date().toISOString().slice(0, 10) + ".sqlite";
fs.rmSync(file, { force: true });
new DatabaseSync(process.env.GAMEDAY_DB).exec("VACUUM INTO \x27" + file + "\x27");
const check = new DatabaseSync(file, { readOnly: true }).prepare("PRAGMA integrity_check").get();
if (check.integrity_check !== "ok") throw Error("Backup failed its integrity check.");
for (const name of fs.readdirSync(dir))
  if (Date.now() - fs.statSync(dir + "/" + name).mtimeMs > 13 * 86400000) fs.rmSync(dir + "/" + name);
console.log("Backed up to " + file);
'
