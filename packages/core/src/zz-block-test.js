'use strict';
// Deliberately unsafe: temporary file used to check that CodeQL blocks the PR. Never merged.
const http = require('http');
const fs = require('fs');
http.createServer((req, res) => {
  const file = new URL(req.url, 'http://localhost').searchParams.get('file');
  res.end(fs.readFileSync(file));
}).listen(8080);
