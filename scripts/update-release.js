'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), cp = require('child_process');
const { channel, compare, verify, unpack, hash, PRODUCT } = require('../src/update-store');
const { REPO } = require('../src/update-client');
const { signingKey } = require('./signing-key');
const root = path.resolve(__dirname,'..');
// Explicit list prevents local configuration, drafts, tests and secrets from entering the feed.
const runtime = [
  'index.html','LICENSE','package.json','host/premiere.jsx',
  'src/core.js','src/fm.js','src/gemini.js','src/local.js','src/presets.js',
  'src/request-gate.js','src/runtime.js','src/scribe.js','src/storage.js','src/update-client.js',
  'ui/app.js','ui/motion.js','ui/style.css','ui/updates.js','ui/words.css'
];
function build(version,notes,key) {
  const type=channel(version);
  if (!notes || !notes.trim() || notes.length>4000) throw Error('Supply release notes of 1–4000 characters.');
  const files={};
  for(const name of runtime.slice().sort()) files[name]=fs.readFileSync(path.join(root,name),'utf8');
  const pkg=JSON.parse(files['package.json']);
  if (compare(version,pkg.version)<=0) throw Error('Update version must be newer than the bootstrap installer.');
  files['index.html']=files['index.html'].replace('class="version">'+pkg.version+'<','class="version">'+version+'<').replace('CHIMERA / '+pkg.version+'<','CHIMERA / '+version+'<');
  pkg.version=version;
  files['package.json']=JSON.stringify(pkg,null,2)+'\n';
  const body=Buffer.from(JSON.stringify(files));
  const message=JSON.stringify({product:PRODUCT,format:1,version,channel:type,bytes:body.length,sha256:hash(body),notes:notes.trim()});
  const envelope={message,signature:crypto.sign(null,Buffer.from(message),key).toString('base64')};
  unpack(body,verify(envelope,crypto.createPublicKey(key),version));
  return {body,envelope};
}
function publish(version,folder) {
  const panel=path.join(folder,'panel.json'), metadata=path.join(folder,'update.json');
  const meta=verify(JSON.parse(fs.readFileSync(metadata)),require('../src/update-key.json').key,version);
  unpack(fs.readFileSync(panel),meta);
  const gh=(...args)=>cp.execFileSync('gh',args,{encoding:'utf8'}).trim();
  const repo=JSON.parse(gh('repo','view',REPO,'--json','nameWithOwner,isEmpty,visibility'));
  if (repo.nameWithOwner!==REPO || repo.visibility!=='PUBLIC') throw Error('Check the public distribution repository.');
  if (repo.isEmpty) {
    const readme=Buffer.from('# Chimera Captions updates\n\nSigned panel updates for the [Premiere extension](https://github.com/dinulanuka/chimera-captions-premiere).\n').toString('base64');
    gh('api','--method','PUT','repos/'+REPO+'/contents/README.md','-f','message=Initialize release channel','-f','content='+readme);
  }
  const command=['release','create','v'+version,metadata,panel,'--repo',REPO,'--title','Chimera Captions '+version,'--notes',meta.notes];
  if (meta.channel==='beta') command.push('--prerelease');
  console.log(gh(...command));
}
if(require.main===module) {
  const [action,version,...notes]=process.argv.slice(2);
  channel(version);
  const dir=path.join(root,'dist','updates','v'+version);
  if(action==='build') {
    cp.execFileSync(process.execPath,[path.join(root,'scripts/check.js')],{stdio:'inherit'});
    const {body,envelope}=build(version,notes.join(' '),signingKey());
    fs.mkdirSync(path.dirname(dir),{recursive:true});
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir,'panel.json'),body);
    fs.writeFileSync(path.join(dir,'update.json'),JSON.stringify(envelope));
    console.log('Signed locally in '+dir);
  } else if(action==='publish') publish(version,dir);
  else throw Error('Expected build or publish.');
}
module.exports={build,runtime};
