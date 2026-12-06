'use strict';
// Bundles the extension and the receiver into dist/. media/ (the dashboard page) is shipped as-is.
//   dist/extension.js : the extension, with tallyscope-ai-core bundled in ("vscode" is provided by VS Code)
//   dist/receiver.js  : the CLI / OTLP receiver. A separate file because it runs as its own detached
//                       `node` process that must outlive VS Code.
const esbuild = require('esbuild');
const path = require('path');

const common = { bundle: true, platform: 'node', format: 'cjs', sourcemap: false, logLevel: 'info' };

(async () => {
  await esbuild.build({ ...common, entryPoints: [path.join(__dirname, 'extension.js')], outfile: path.join(__dirname, 'dist', 'extension.js'), external: ['vscode'], target: 'node20' });
  // Runs on the user's own `node`, so target an older runtime than VS Code's.
  await esbuild.build({ ...common, entryPoints: [path.join(__dirname, '..', 'core', 'bin', 'tallyscope-ai.js')], outfile: path.join(__dirname, 'dist', 'receiver.js'), target: 'node18' });
})().catch(() => process.exit(1));
