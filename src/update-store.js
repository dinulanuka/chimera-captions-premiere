'use strict';
// The installer pins this loader and the public key. Incremental updates cannot replace either.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const { atomic } = require('./storage');
const PRODUCT = 'com.chimera.sinhalacaptions';
const MAX_BYTES = 8 * 1024 * 1024;
const hash = data => crypto.createHash('sha256').update(data).digest('hex');
const versionPattern = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})(?:-beta\.([1-9]\d{0,5}))?$/;
function channel(version) {
  if (typeof version !== 'string' || !versionPattern.test(version)) throw Error('Invalid release version.');
  return version.includes('-') ? 'beta' : 'stable';
}
function compare(a,b) {
  channel(a); channel(b);
  const parts = v => versionPattern.exec(v).slice(1).map(n => n === undefined ? Infinity : Number(n));
  const left = parts(a), right = parts(b);
  for (let i=0;i<4;i++) if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  return 0;
}
function verify(envelope, key, version) {
  if (!envelope || typeof envelope.message !== 'string' || envelope.message.length > 8192 ||
      typeof envelope.signature !== 'string' || !crypto.verify(null, Buffer.from(envelope.message), key, Buffer.from(envelope.signature,'base64'))) {
    throw Error('Invalid update signature. No changes made.');
  }
  const m = JSON.parse(envelope.message);
  if (m.product !== PRODUCT || m.format !== 1 || m.version !== version || m.channel !== channel(version) ||
      typeof m.notes !== 'string' || !m.notes.trim() || m.notes.length > 4000 ||
      !Number.isInteger(m.bytes) || m.bytes < 1 || m.bytes > MAX_BYTES || !/^[a-f0-9]{64}$/.test(m.sha256)) {
    throw Error('Incompatible update metadata.');
  }
  return m;
}
function unpack(body, m) {
  if (body.length !== m.bytes || hash(body) !== m.sha256) throw Error('Update checksum mismatch. No changes made.');
  const files = JSON.parse(body.toString('utf8'));
  const names = Object.keys(files);
  if (names.length > 150) throw Error('Too many files in the update.');
  for (const name of names) {
    if (!/^(?:index\.html|package\.json|LICENSE|host\/premiere\.jsx|(?:ui|src)\/[a-z][a-z0-9-]{0,70}\.(?:js|css))$/.test(name) ||
        /\/(?:con|prn|aux|nul|com\d|lpt\d)\./.test(name) || typeof files[name] !== 'string') throw Error('Invalid update file.');
  }
  for (const name of ['index.html','package.json','host/premiere.jsx','ui/app.js','src/runtime.js','src/update-client.js']) {
    if (!files[name]) throw Error('Incomplete update.');
  }
  if (JSON.parse(files['package.json']).version !== m.version) throw Error('Package version mismatch.');
  return files;
}
function readJSON(file, limit=65536) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile() || stat.size > limit) throw Error('Unexpected update file.');
  return JSON.parse(fs.readFileSync(file,'utf8'));
}
function dir(folder) {
  if (!fs.existsSync(folder)) fs.mkdirSync(folder,{mode:0o700});
  if (!fs.lstatSync(folder).isDirectory()) throw Error('Invalid update directory.');
}
function store(root) {
  const key = readJSON(path.join(root,'src','update-key.json')).key;
  const base = readJSON(path.join(root,'package.json')).version;
  const folder = path.join(root,'versions'), stateFile = path.join(folder,'state.json');
  const initial = {active:'base',previous:null,pending:null,trial:null,highest:base};
  function state() {
    if (!fs.existsSync(stateFile)) return {...initial};
    dir(folder);
    const s = readJSON(stateFile);
    for (const id of [s.active,s.previous,s.pending,s.trial]) {
      if (id !== null && id !== 'base' && !/^[a-f0-9]{64}$/.test(id)) throw Error('Invalid update state.');
    }
    channel(s.highest);
    return s;
  }
  function save(s) { dir(folder); atomic(stateFile,JSON.stringify(s)); }
  function validate(id) {
    if (id === 'base') return {version:base,dir:root,id};
    if (typeof id !== 'string' || !/^[a-f0-9]{64}$/.test(id)) throw Error('Invalid update identifier.');
    const target=path.join(folder,id);
    if (!fs.lstatSync(target).isDirectory()) throw Error('Invalid release directory.');
    const envelope=readJSON(path.join(target,'signature.json'));
    const version=readJSON(path.join(target,'package.json')).version;
    const meta=verify(envelope,key,version);
    if (meta.sha256 !== id || compare(version,base)<=0) throw Error('Unexpected installed version.');
    // Reconstruct the exact signed file map before loading any scripts.
    const files={};
    function visit(sub) {
      for (const entry of fs.readdirSync(path.join(target,sub))) {
        const name=sub+entry, location=path.join(target,name), stat=fs.lstatSync(location);
        if (name==='signature.json') continue;
        if (stat.isDirectory() && !sub && ['host','src','ui'].includes(entry)) visit(entry+'/');
        else if (stat.isFile() && stat.size <= MAX_BYTES && name!=='__proto__') files[name]=fs.readFileSync(location,'utf8');
        else throw Error('Unexpected content in installed update.');
      }
    }
    visit('');
    unpack(Buffer.from(JSON.stringify(files,Object.keys(files).sort())),meta);
    return {version,dir:target,id};
  }
  function inspect(envelope,version) { return verify(envelope,key,version); }
  function stage(envelope,version,body,current) {
    const meta=inspect(envelope,version), files=unpack(body,meta), s=state();
    if (s.trial || s.pending || validate(s.active).version!==current) throw Error('Restart Premiere before another update.');
    if (compare(version,current)<=0 || compare(version,s.highest)<0) throw Error('Older or repeated update rejected.');
    dir(folder);
    const target=path.join(folder,meta.sha256);
    if (!fs.existsSync(target)) {
      const temp=fs.mkdtempSync(path.join(folder,'.stage-'));
      try {
        for (const [name,value] of Object.entries(files)) {
          const file=path.join(temp,name);
          fs.mkdirSync(path.dirname(file),{recursive:true,mode:0o700});
          fs.writeFileSync(file,value,{flag:'wx',mode:0o600});
        }
        fs.writeFileSync(path.join(temp,'signature.json'),JSON.stringify(envelope),{flag:'wx',mode:0o600});
        fs.renameSync(temp,target);
      } finally { if(fs.existsSync(temp)) fs.rmSync(temp,{recursive:true,force:true}); }
    }
    validate(meta.sha256);
    s.pending=meta.sha256;
    save(s);
  }
  function rollback(current) {
    const s=state();
    if (s.pending || s.trial || !s.previous || validate(s.active).version!==current) throw Error('No previous version available.');
    validate(s.previous); s.pending=s.previous; save(s);
  }
  function start() {
    const s=state();
    if (s.trial) {
      s.trial=null;
      s.notice='The new panel did not finish starting. Restored the last working version.';
      save(s);
    }
    if (s.pending) {
      s.trial=s.pending; s.pending=null; save(s);
      try { return validate(s.trial); }
      catch (_) { s.trial=null; s.notice='Update verification failed. Previous version retained.'; save(s); }
    }
    try { return validate(s.active); }
    catch (_) {
      let fallback;
      try { fallback=validate(s.previous); } catch (_) { fallback=validate('base'); }
      s.active=fallback.id; s.previous=null; s.notice='Installed files failed verification. Restored a trusted version.'; save(s);
      return fallback;
    }
  }
  function ready(version) {
    const s=state();
    if (!s.trial || validate(s.trial).version!==version) return;
    s.previous=s.active; s.active=s.trial; s.trial=null; s.notice='';
    if (compare(version,s.highest)>0) s.highest=version;
    save(s);
  }
  function summary() {
    const s=state();
    let previous=null,notice=s.notice;
    if (s.previous) {
      try { previous=validate(s.previous).version; }
      catch (_) { notice='The previous version could not be verified. Rollback is unavailable.'; }
    }
    return {previous,pending:s.pending ? validate(s.pending).version : null,highest:s.highest,notice};
  }
  return {inspect,stage,rollback,start,ready,summary};
}
module.exports={store,channel,compare,hash,verify,unpack,MAX_BYTES,PRODUCT};
