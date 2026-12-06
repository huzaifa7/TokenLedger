'use strict';
// Append-only usage store: one UsageEvent per line. The receiver appends, any reader tails.
// Only whitelisted usage fields are ever written (see ingest.js), so the file holds no identity or content.
const fs = require('fs');
const os = require('os');
const path = require('path');

const legacyDataFile = () => path.join(os.homedir(), '.tokenledger', 'usage.jsonl'); // pre-rename location

// One-time copy of usage history from the pre-rename location. The original is left untouched.
// COPYFILE_EXCL makes it a no-op if the new file already exists (including a race with another process).
function migrateLegacy(file, legacy = legacyDataFile()) {
  try { if (!fs.existsSync(file) && fs.existsSync(legacy)) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.copyFileSync(legacy, file, fs.constants.COPYFILE_EXCL); return true; } } catch { /* nothing to migrate or already done */ }
  return false;
}

function defaultDataFile() {
  const env = process.env.TALLYSCOPE_FILE || process.env.TOKENLEDGER_FILE; // TOKENLEDGER_FILE: old name, still honoured
  if (env) return env;
  const file = path.join(os.homedir(), '.tallyscope-ai', 'usage.jsonl');
  migrateLegacy(file);
  return file;
}

function appendEvent(file, e) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify({ tallyscope: 1, event: e }) + '\n');
}

module.exports = { defaultDataFile, appendEvent, migrateLegacy };
