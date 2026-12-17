'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const secret = path.join(os.homedir(), '.config', 'chimera-captions', 'update-signing.pem');
const pin = path.resolve(__dirname, '../src/update-key.json');
function publicKey(key) {
  return crypto.createPublicKey(key).export({ format: 'pem', type: 'spki' });
}
function signingKey() {
  if (!fs.existsSync(secret)) throw Error('Signing key unavailable. See UPDATES.md.');
  const key = crypto.createPrivateKey(fs.readFileSync(secret));
  if (publicKey(key) !== JSON.parse(fs.readFileSync(pin, 'utf8')).key) throw Error('This key does not match the public key in the installer.');
  return key;
}
if (require.main === module) {
  if (fs.existsSync(secret)) throw Error('A signing key already exists. Refusing to replace it.');
  if (fs.existsSync(pin) && process.argv[2] !== '--new-distribution') throw Error('Public key already pinned. See the fork instructions in UPDATES.md.');
  fs.mkdirSync(path.dirname(secret), {recursive:true,mode:0o700});
  const { privateKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(secret, privateKey.export({format:'pem',type:'pkcs8'}), {flag:'wx',mode:0o600});
  fs.writeFileSync(pin, JSON.stringify({key:publicKey(privateKey)}, null, 2) + '\n');
  console.log('Public verification key written. Back up the private signing key securely outside the repository.');
}
module.exports = { signingKey };
