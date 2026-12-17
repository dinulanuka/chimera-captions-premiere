'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const root = path.resolve(__dirname, '..'), version = require('../package.json').version;
const dist = path.join(root, 'dist'); fs.mkdirSync(dist, { recursive: true });
const name = 'chimera-captions-' + version + '-' + Date.now(), stage = path.join(dist, name); fs.mkdirSync(stage);
for (const entry of ['CSXS','host','src','ui','index.html','bootstrap.html','LICENSE','UPDATES.md','README.md','INSTALL.md','SECURITY.md','QUICK_START.md','BETA_TESTING.md','RELEASE_NOTES.md','VERIFICATION.md','templates','install-mac.sh','install-windows.ps1','package.json']) fs.cpSync(path.join(root, entry), path.join(stage, entry), { recursive: true, filter: file => !path.basename(file).startsWith('.') });
const archive = stage + '.zip';
if (process.platform === 'win32') {
  const command = 'Compress-Archive -LiteralPath $env:CHIMERA_STAGE -DestinationPath $env:CHIMERA_ARCHIVE';
  cp.execFileSync('powershell.exe', ['-NoProfile','-NonInteractive','-EncodedCommand', Buffer.from(command, 'utf16le').toString('base64')], { env: Object.assign({}, process.env, { CHIMERA_STAGE: stage, CHIMERA_ARCHIVE: archive }) });
}
else cp.execFileSync('/usr/bin/zip', ['-qr', archive, name], { cwd: dist });
const hash = crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex');
fs.writeFileSync(archive + '.sha256', hash + '  ' + path.basename(archive) + '\n');
console.log('Built ' + archive + '\nSHA-256: ' + hash);
