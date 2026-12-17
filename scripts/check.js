'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.resolve(__dirname, '..');
for (const dir of ['src','ui','host','scripts','templates']) {
  for (const name of fs.readdirSync(path.join(root, dir))) if (/\.(js|jsx)$/.test(name)) {
    const file = path.join(root, dir, name); new vm.Script(fs.readFileSync(file, 'utf8'), { filename: file });
  }
}
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
if (ids.length !== new Set(ids).size) throw new Error('Duplicate HTML IDs.');
const app = ['ui/app.js','ui/updates.js'].map(file=>fs.readFileSync(path.join(root,file),'utf8')).join('\n');
for (const match of app.matchAll(/\$\('([^']+)'\)/g)) if (!ids.includes(match[1])) throw new Error('Missing UI element: ' + match[1]);
const version = require('../package.json').version;
if (!fs.readFileSync(path.join(root, 'CSXS/manifest.xml'), 'utf8').includes('ExtensionBundleVersion="' + version + '"')) throw new Error('Manifest version mismatch.');
console.log('Syntax, UI references, and manifest version checked.');
