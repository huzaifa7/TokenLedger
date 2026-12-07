'use strict';
// Deliberately unsafe: temporary file used to check that CodeQL blocks the PR. Never merged.
const http = require('http');
const fs = require('fs');
const url = require('url');
http.createServer((req, res) => {
  const file = url.parse(req.url, true).query.path;
  res.write(fs.readFileSync('/var/www/' + file));
  res.end();
}).listen(8080);
