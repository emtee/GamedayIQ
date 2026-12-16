// Prints a new admin key and the digest to put in GAMEDAY_ADMIN_KEY_SHA256.
// The server stores only the digest; keep the key itself in your password manager.
import { createHash, randomBytes } from "node:crypto";
const key = randomBytes(32).toString("hex");
console.log("Admin key (keep it private):\n  " + key);
console.log("\nAdd to deploy/.env on the server:\n  GAMEDAY_ADMIN_KEY_SHA256=" + createHash("sha256").update(key).digest("hex"));
