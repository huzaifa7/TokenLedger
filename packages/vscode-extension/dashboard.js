'use strict';
// HTML shell for the dashboard webview. All logic lives in media/dashboard.js; this only wires the CSP.
// The page gets its data from the extension host by postMessage and never touches files or the network.

function getHtml({ nonce, cspSource, cssUri, jsUri }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource}; script-src 'nonce-${nonce}';">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Tallyscope AI</title>
<link rel="stylesheet" href="${cssUri}">
</head>
<body>
<div id="app"></div>
<div id="tip" role="tooltip"></div>
<script nonce="${nonce}" src="${jsUri}"></script>
</body>
</html>`;
}

module.exports = { getHtml };
