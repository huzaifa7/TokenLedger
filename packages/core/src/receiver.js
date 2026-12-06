'use strict';
// Minimal local OTLP/HTTP receiver (JSON encoding only, no dependencies).
// POST /v1/logs (Claude Code api_request events) with Content-Type application/json (optionally gzip) -> ledger.
// Binds to loopback only. http/protobuf is rejected with 415; set
// OTEL_EXPORTER_OTLP_PROTOCOL=http/json on the exporting side.
const http = require('http');
const zlib = require('zlib');
const { extractUsageEvents } = require('./ingest');
const { appendEvent } = require('./store');

const MAX_BODY = 32 * 1024 * 1024;

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/**
 * @param {{add(e:object):void}} ledger
 * @param {{port?:number, host?:string, onEvents?:(n:number)=>void, file?:string}} [opts] port 0 = ephemeral (default 4318); file = append new events here
 * @returns {Promise<{server:http.Server, port:number, close():Promise<void>}>}
 */
function startReceiver(ledger, opts = {}) {
  const { port = 4318, host = '127.0.0.1', onEvents, file } = opts;
  const send = (res, status, body = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  const server = http.createServer(async (req, res) => {
    try {
      const path = (req.url || '').split('?')[0];
      if (req.method === 'GET' && path === '/health') return send(res, 200, { ok: true });
      if (path === '/v1/metrics' || path === '/v1/traces') { await readBody(req); return send(res, 200); } // accepted, ignored (metrics are cumulative; logs carry per-request data)
      if (path !== '/v1/logs') return send(res, 404, { error: 'not found' });
      if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
      const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (type !== 'application/json') return send(res, 415, { error: 'use OTLP http/json (OTEL_EXPORTER_OTLP_PROTOCOL=http/json)' });
      let body = await readBody(req);
      if (String(req.headers['content-encoding'] || '').toLowerCase() === 'gzip') body = zlib.gunzipSync(body);
      let text = body.toString('utf8');
      try { JSON.parse(text); } catch { return send(res, 400, { error: 'invalid JSON' }); }
      let added = 0;
      for (const e of extractUsageEvents(text)) {
        if (ledger.has(e.id)) continue; // retry or already loaded from the file
        ledger.add(e);
        if (file) appendEvent(file, e);
        added++;
      }
      if (added && onEvents) onEvents(added);
      send(res, 200, {}); // ExportTraceServiceResponse
    } catch (err) {
      if (!res.headersSent) send(res, err.status || 400, { error: String(err.message) });
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({
      server,
      port: server.address().port,
      close: () => new Promise((r) => { server.close(() => r()); server.closeAllConnections?.(); }),
    }));
  });
}

module.exports = { startReceiver };
