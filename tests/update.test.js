'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),os=require('os'),path=require('path'),crypto=require('crypto'),vm=require('vm');
const {store,compare,channel,hash}=require('../src/update-store');
const {client,download}=require('../src/update-client');
const {build}=require('../scripts/update-release');
const base=require('../package.json').version, beta='1.0.7-beta.1', stable='1.0.7';
function fixture(t){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'chimera test '));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const name of ['package.json','index.html','bootstrap.html','src','host','ui'])fs.cpSync(path.join(__dirname,'..',name),path.join(root,name),{recursive:true});
  const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(path.join(root,'src/update-key.json'),JSON.stringify({key:publicKey.export({format:'pem',type:'spki'})}));
  const packages={[beta]:build(beta,'Beta motion',privateKey),[stable]:build(stable,'Stable motion',privateKey)};
  const get=async (url,limit,signal,progress)=>{
    if(url.includes('api.github.com/'))return Buffer.from(JSON.stringify([{tag_name:'v9.0.0',draft:true},...Object.keys(packages).map(version=>({tag_name:'v'+version,prerelease:channel(version)==='beta'}))]));
    const pkg=packages[url.split('/').at(-2).slice(1)];
    if(url.endsWith('update.json'))return Buffer.from(JSON.stringify(pkg.envelope));
    if(progress)progress(1);
    return pkg.body;
  };
  const runtime=version=>client(root,version,get);
  return {root,privateKey,disk:store(root),runtime,packages,get};
}
test('version sorting respects stable promotion, numeric beta and rejects ambiguous names',()=>{
  assert.ok(compare('1.0.10','1.0.9')>0);assert.ok(compare('1.0.7-beta.11','1.0.7-beta.2')>0);
  assert.ok(compare(stable,beta)>0);
  for(const bad of ['1.00.9','../1.0.9','1.0.8-beta','v1.2.3'])assert.throws(()=>channel(bad));
});
test('clean install stages only, restarts into signed release then rolls back without touching data',async t=>{
  const {disk,runtime,root}=fixture(t), api=runtime(base);
  const original=fs.readFileSync(path.join(root,'index.html'));
  const sentinel=path.join(root,'draft.json');fs.writeFileSync(sentinel,'preserve');
  const result=await api.check('stable');assert.equal(result.notes,'Stable motion');
  await api.install(stable);assert.equal(api.summary().pending,stable);
  assert.deepEqual(fs.readFileSync(path.join(root,'index.html')),original);
  const slot=disk.start();assert.equal(slot.version,stable);
  assert.ok(fs.readFileSync(path.join(slot.dir,'index.html'),'utf8').includes('CHIMERA / '+stable));
  const next=require(path.join(slot.dir,'src/update-client.js')).client(root,stable);
  next.ready();assert.equal(next.summary().previous,base);
  next.rollback();assert.equal(next.summary().pending,base);
  assert.equal(disk.start().id,'base');api.ready();
  assert.equal(api.summary().previous,stable);
  assert.equal(fs.readFileSync(sentinel,'utf8'),'preserve');
});
test('beta is opt-in by channel, stable release can supersede the beta',async t=>{
  const {runtime,packages,disk}=fixture(t), api=runtime(base), main=packages[stable];
  delete packages[stable];assert.equal(await api.check('stable'),null);
  assert.equal((await api.check('beta')).version,beta);await api.install(beta);
  disk.start();runtime(beta).ready();packages[stable]=main;
  assert.equal((await runtime(beta).check('stable')).version,stable);
});
test('failed startup automatically restores the last confirmed version',async t=>{
  const {disk,runtime}=fixture(t), api=runtime(base);
  await api.check('beta');await api.install(stable);
  assert.equal(disk.start().version,stable);
  assert.equal(disk.start().version,base);assert.match(api.summary().notice,/Restored/);
});
test('bad signature, corrupt download, and cancellation cannot stage any code',async t=>{
  const {runtime,packages,root}=fixture(t),api=runtime(base), pkg=packages[stable];
  const saved=pkg.envelope.message;
  pkg.envelope.message=saved.replace('Stable','Unsafe');
  await assert.rejects(api.check('stable'),/signature/);
  pkg.envelope.message=saved;await api.check('stable');
  await assert.rejects(api.install(stable,AbortSignal.abort()),/cancelled/);
  pkg.body[0]^=1;await assert.rejects(api.install(stable),/checksum/);
  assert.equal(fs.existsSync(path.join(root,'versions')),false);
});
test('disallowed paths are rejected even in a validly signed bundle',t=>{
  const {disk,packages,privateKey}=fixture(t);
  const pkg=packages[stable],files=JSON.parse(pkg.body);files['../escape.js']='unsafe';
  const body=Buffer.from(JSON.stringify(files));
  const message=JSON.stringify({...JSON.parse(pkg.envelope.message),bytes:body.length,sha256:hash(body)});
  const signature=crypto.sign(null,Buffer.from(message),privateKey).toString('base64');
  assert.throws(()=>disk.stage({message,signature},stable,body,base),/Invalid update file/);
});
test('changed installed script fails verification on restart',async t=>{
  const {disk,runtime}=fixture(t), api=runtime(base);
  await api.check('stable');await api.install(stable);
  const slot=disk.start();runtime(stable).ready();
  fs.appendFileSync(path.join(slot.dir,'ui/app.js'),'modified');
  assert.equal(disk.start().version,base);
});
test('remote downgrade rejected after voluntary rollback, local backup still recoverable',async t=>{
  const {disk,runtime,packages}=fixture(t), api=runtime(base);
  await api.check('stable');await api.install(stable);disk.start();runtime(stable).ready();
  runtime(stable).rollback();disk.start();api.ready();
  delete packages[stable];assert.equal(await api.check('beta'),null);
  assert.throws(()=>disk.stage(packages[beta].envelope,beta,packages[beta].body,base),/Older/);
  api.rollback();assert.equal(disk.start().version,stable);
});
test('update downloader rejects untrusted locations without making a request',async()=>{
  for(const url of ['http://github.com/x','https://github.com.evil.invalid/x','https://user@github.com/x','https://github.com:444/x'])await assert.rejects(download(url,10),/Untrusted/);
});
test('CEP bootstrap runs base then switches both JSX and HTML to the verified slot',async t=>{
  const {root,runtime}=fixture(t), api=runtime(base);
  const location={href:require('url').pathToFileURL(path.join(root,'bootstrap.html')).href,replace(url){this.next=url;}};
  const scripts=[];
  const context={window:{location,cep_node:{require},__adobe_cep__:{evalScript(script,done){scripts.push(script);done('ready');}}},document:{getElementById:()=>({})},setTimeout,clearTimeout};
  const boot=()=>vm.runInNewContext(fs.readFileSync(path.join(root,'src/bootstrap.js'),'utf8'),context);
  boot();assert.equal(location.next,'index.html');
  await api.check('stable');await api.install(stable);boot();
  assert.match(location.next,/^versions\/[0-9a-f]{64}\/index.html$/);
  assert.ok(scripts[0].includes(location.next.split('/')[1]));
  assert.match(scripts[0],/premiere\.jsx/);
});
