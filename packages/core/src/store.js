'use strict';
// Append-only usage store: one UsageEvent per line. The receiver appends, any reader tails.
// Only whitelisted usage fields are ever written (see ingest.js), so the file holds no identity or content.
const fs = require('fs');
const os = require('os');
const path = require('path');

const defaultDataFile = () => process.env.TALLYSCOPE_FILE || path.join(os.homedir(), '.tallyscope-ai', 'usage.jsonl');

function appendEvent(file, e) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify({ 'tallyscope-ai': 1, event: e }) + '\n');
}

module.exports = { defaultDataFile, appendEvent };
