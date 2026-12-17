'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
function root() {
  const base = process.platform === 'win32' ? process.env.LOCALAPPDATA || os.homedir() : path.join(os.homedir(), 'Library', 'Application Support');
  const dir = path.join(base, 'ChimeraCaptions'); fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); return dir;
}
function atomic(file, data) {
  const temp = file + '.' + crypto.randomBytes(8).toString('hex') + '.tmp';
  try { fs.writeFileSync(temp, data, { mode: 0o600, flag: 'wx' }); fs.renameSync(temp, file); }
  finally { if (fs.existsSync(temp)) fs.unlinkSync(temp); }
}
function read(name) { try { const p = path.join(root(), name + '.json'); if (fs.statSync(p).size > 12000000) return null; return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (_) { return null; } }
function write(name, value) { if (!['settings', 'draft', 'vault', 'scribe-vault', 'update-prefs'].includes(name)) throw new Error('Unknown storage type.'); atomic(path.join(root(), name + '.json'), JSON.stringify(value)); }
function seal(key, password) {
  if (password.length < 12) throw new Error('Use a passphrase of at least 12 characters.');
  const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), derived = crypto.scryptSync(password, salt, 32), cipher = crypto.createCipheriv('aes-256-gcm', derived, iv);
  const body = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()]); derived.fill(0);
  return { version: 1, salt: salt.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), body: body.toString('base64') };
}
function unseal(value, password) {
  try {
    if (!value || value.version !== 1) throw new Error();
    const derived = crypto.scryptSync(password, Buffer.from(value.salt, 'base64'), 32), decipher = crypto.createDecipheriv('aes-256-gcm', derived, Buffer.from(value.iv, 'base64')); derived.fill(0);
    decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(value.body, 'base64')), decipher.final()]).toString('utf8');
  } catch (_) { throw new Error('Cannot unlock the key. Check your passphrase.'); }
}
module.exports = { root, atomic, read, write, seal, unseal };
