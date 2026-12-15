/*
 * Tamper-proofing for what the desktop app keeps on disk while offline (the queue of changes, the cached
 * workspace, screenshots). Everything is sealed with AES-256-GCM: it is encrypted AND carries an authentication
 * tag, so changing even one byte of a stored file makes opening it fail, and the app then discards it.
 *
 * The key is created on first run and kept by the operating system (Windows DPAPI via Electron safeStorage).
 * It lives only in this (main) process; the web page can ask for data to be sealed/opened but never sees the key.
 */
const crypto = require("node:crypto");
const fs = require("node:fs");

const VERSION = 1;

function createSealer(key) {
  const seal = (data) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const enc = Buffer.concat([cipher.update(Buffer.from(data)), cipher.final()]);
    return Buffer.concat([Buffer.from([VERSION]), iv, cipher.getAuthTag(), enc]);
  };
  /** Throws if the data was changed, or was sealed with another key. */
  const unseal = (sealed) => {
    const buf = Buffer.from(sealed);
    if (buf.length < 30 || buf[0] !== VERSION) throw new Error("not sealed data");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, buf.subarray(1, 13));
    decipher.setAuthTag(buf.subarray(13, 29));
    return Buffer.concat([decipher.update(buf.subarray(29)), decipher.final()]);
  };
  return { seal, unseal };
}

/**
 * Loads the key from `file`, or makes a new one. `protect` / `unprotect` wrap it with the OS key store.
 * If the stored key can't be read back (file removed or damaged) a new key is made, which makes everything sealed
 * before unreadable, so it is discarded: deleting the key never lets old data through.
 */
function loadKey(file, { protect, unprotect }) {
  try {
    if (fs.existsSync(file)) {
      const key = Buffer.from(unprotect(fs.readFileSync(file)), "base64");
      if (key.length === 32) return key;
    }
  } catch {
    /* fall through: make a new key */
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(file, protect(key.toString("base64")), { mode: 0o600 });
  return key;
}

module.exports = { createSealer, loadKey };
