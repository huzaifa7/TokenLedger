'use strict';
// Copies new usage events from another tool's file (GitHub Copilot's file exporter, COPILOT_OTEL_FILE_EXPORTER_PATH)
// into the usage file, so readers only ever tail one file. Runs inside the receiver, so it keeps
// collecting after VS Code closes. Events are de-duped against the ledger, so re-reading the
// source after a restart or a rollover never duplicates anything.
const { FileTailer } = require('./tail');
const { appendEvent } = require('./store');

/**
 * @param {string} source   file to follow
 * @param {{has(id:string):boolean, add(e:object):void}} ledger  already loaded from `file`
 * @param {{file?:string, intervalMs?:number, onEvents?:(n:number)=>void}} [opts] file = usage file to append to; intervalMs 0 = no timer
 * @returns {{poll():number, stop():void}}
 */
function importFile(source, ledger, { file, intervalMs = 5000, onEvents } = {}) {
  let added = 0;
  const sink = { add(e) { if (!e.id || ledger.has(e.id)) return; ledger.add(e); if (file) appendEvent(file, e); added++; } };
  const tailer = new FileTailer(source, sink); // tolerates a missing file, partial lines and truncation (rollover)
  const poll = () => { added = 0; tailer.poll(); if (added && onEvents) onEvents(added); return added; };
  poll();
  const timer = intervalMs ? setInterval(poll, intervalMs) : undefined;
  return { poll, stop: () => clearInterval(timer) };
}

module.exports = { importFile };
