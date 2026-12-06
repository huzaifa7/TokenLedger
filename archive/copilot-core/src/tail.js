'use strict';
const fs = require('fs');
const { extractUsageEvents } = require('./ingest');

/** Incremental reader: remembers a byte offset, only consumes complete lines. */
class FileTailer {
  constructor(path, ledger) { this.path = path; this.ledger = ledger; this.offset = 0; this.carry = ''; }
  poll() {
    let st;
    try { st = fs.statSync(this.path); } catch { return 0; }
    if (st.size < this.offset) { this.offset = 0; this.carry = ''; } // truncated/rotated
    if (st.size === this.offset) return 0;
    const fd = fs.openSync(this.path, 'r');
    try {
      const buf = Buffer.alloc(st.size - this.offset);
      fs.readSync(fd, buf, 0, buf.length, this.offset);
      this.offset = st.size;
      const text = this.carry + buf.toString('utf8');
      const lines = text.split('\n');
      this.carry = lines.pop(); // possibly partial
      let added = 0;
      for (const l of lines) for (const e of extractUsageEvents(l)) { this.ledger.add(e); added++; }
      return added;
    } finally { fs.closeSync(fd); }
  }
}
module.exports = { FileTailer };
