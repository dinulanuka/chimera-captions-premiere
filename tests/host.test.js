const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
function fixture() {
  const tracks=[0,1].map((_,i)=>({name:'Audio '+i,muted:!!i,isMuted(){return this.muted;},setMute(v){this.muted=!!v;},clips:{numItems:0}}));tracks.numTracks=2;
  const s={sequenceID:'test-sequence',name:'සිංහල',end:String(10*254016000000),timebase:String(254016000000/25),audioTracks:tracks,videoTracks:{numTracks:0},in:2,out:8,getInPoint(){return this.in;},getOutPoint(){return this.out;},setInPoint(v){this.in=v;},setOutPoint(v){this.out=v;},getSelection(){return [{start:{seconds:3},end:{seconds:5}}];},getExportFileExtension(){return 'wav';},getPlayerPosition(){return {seconds:4};},exportAsMediaDirect(){throw Error('encoder failed');}};
  function File(p){this.fsName=p;this.name=p.split('/').pop();this.exists=!p.includes('output');this.length=100;}
  const context=vm.createContext({app:{project:{activeSequence:s}},File});
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../host/premiere.jsx'),'utf8'),context);
  const call=(method,args={})=>JSON.parse(context.Chimera.dispatch(method,encodeURIComponent(JSON.stringify(args))));
  return {call,s,tracks,context};
}
test('RPC handles Sinhala and rejects unknown operations',()=>{const {call}=fixture();assert.equal(call('info').data.name,'සිංහල');assert.equal(call('eval',{code:'dangerous'}).ok,false);});
test('export failure restores every mute state and sequence in/out',()=>{const {call,s,tracks}=fixture();const result=call('exportAudio',{sequenceId:'test-sequence',preset:'/preset.epr',path:'/output.wav',source:'selection',track:1});assert.equal(result.ok,false);assert.match(result.error,/encoder failed/);assert.equal(s.in,2);assert.equal(s.out,8);assert.deepEqual(tracks.map(t=>t.muted),[false,true]);});
test('changed sequence aborts before mutation',()=>{const {call,s}=fixture();const result=call('exportAudio',{sequenceId:'other'});assert.match(result.error,/sequence changed/);assert.equal(s.in,2);});
test('RPC rejects prototype keys and code-shaped JSON',()=>{const {context}=fixture();const result=JSON.parse(context.Chimera.dispatch('info',encodeURIComponent('{"__proto__":{"polluted":true}}')));assert.equal(result.ok,false);const invalid=JSON.parse(context.Chimera.dispatch('info',encodeURIComponent('({a:1})')));assert.equal(invalid.ok,false);});
test('speech refuses an occupied track before importing media',()=>{const {call,tracks}=fixture();tracks[0].clips.numItems=1;const result=call('speech',{sequenceId:'test-sequence',track:0,path:'/speech.wav'});assert.match(result.error,/empty target track/);});
function animationFixture(initial, status=0) {
  const f=fixture(); let written, removed=0;
  f.context.Time=function(){this.seconds=0;};
  f.s.videoTracks={numTracks:1,0:{clips:{numItems:0}}};
  const param={displayName:'Text',getValue:()=>JSON.stringify(initial),setValue(value){written=JSON.parse(value);return status;}};
  f.s.importMGT=()=>({getMGTComponent:()=>({properties:{numItems:1,0:param}}),remove(){removed++;}});
  return {run:text=>f.call('animate',{sequenceId:'test-sequence',template:'/test.mogrt',track:0,audioTrack:0,parameter:'Text',segments:[{start:0,end:2,text}]}),get written(){return written;},get removed(){return removed;}};
}
test('MOGRT replacement updates text run length and preserves styling',()=>{
  for(const text of ['Hi','A longer replacement caption','සිංහල වචන','Hello 😀']) {
    const f=animationFixture({textEditValue:'Essential Pack',capPropTextRunCount:1,fontTextRunLength:[14],fontEditValue:['Montserrat-ExtraBold'],fontSizeEditValue:[100]});
    assert.equal(f.run(text).ok,true);
    assert.equal(f.written.textEditValue,text);
    assert.deepEqual(f.written.fontTextRunLength,[text.length]);
    assert.deepEqual(f.written.fontEditValue,['Montserrat-ExtraBold']);
    assert.deepEqual(f.written.fontSizeEditValue,[100]);
    assert.equal(f.removed,0);
  }
});
test('MOGRT multi-run formatting is rejected before writing and rolled back',()=>{
  const f=animationFixture({textEditValue:'ab',capPropTextRunCount:2,fontTextRunLength:[1,1]});
  assert.match(f.run('new').error,/Multiple text formatting runs/);
  assert.equal(f.written,undefined);assert.equal(f.removed,1);
});
test('MOGRT host text-write failure still rolls back the inserted clip',()=>{
  const f=animationFixture({textEditValue:'old',fontTextRunLength:[3]},1);
  assert.match(f.run('new caption').error,/Could not change template text.*rolled back/);
  assert.equal(f.removed,1);
});

function graphicsFixture(options={}) {
  const f=fixture(), clips=[], keys=[];
  Object.defineProperty(clips,'numItems',{get(){return clips.length;}});
  const bin={children:{numItems:0},removed:false,deleteBin(){this.removed=true;return 0;}};
  f.context.app.project.rootItem={createBin(){return bin;}};
  f.context.app.project.importFiles=paths=>{
    paths.forEach((p,i)=>{bin.children[i]={nodeId:i,getMediaPath:()=>p};});bin.children.numItems=paths.length;return true;
  };
  f.context.Time=function(){this.seconds=0;};
  const param={areKeyframesSupported:()=>true,setTimeVarying(){},addKey(){},
    setValueAtKey(t,v,update){
      keys.push([Number(t.ticks)/254016000000,v,update]);
      if(options.throwKey)throw Error('host key error');
      return options.nonzero ? 1 : 0;
    },
    getKeys(){return options.missing ? 0 : keys.map(k=>({ticks:String(Math.round(k[0]*254016000000))}));},
    getValueAtKey(t){return options.wrong ? -1 : keys.find(k=>k[0]===Number(t.ticks)/254016000000)[1];}
  };
  const track={clips,overwriteClip(item,ticks){
    clips.push({projectItem:item,start:{seconds:Number(ticks)/254016000000},inPoint:{seconds:0},
      components:{numItems:2,0:{matchName:'AE.ADBE Motion',properties:{1:param}},1:{matchName:'AE.ADBE Opacity',properties:{0:param}}},
      remove(){if(!options.stuck)clips.splice(clips.indexOf(this),1);}});
  }};
  f.s.videoTracks={numTracks:1,0:track};f.tracks[0].clips.numItems=3;
  return {...f,clips,keys,bin,place:motion=>f.call('animate',{track:0,motion,fps:25,sequenceId:'test-sequence',segments:[{start:1,end:2,path:'/a.png'},{start:2,end:3,path:'/b.png'}]})};
}
test('built-in images use video only with frame-aligned timing and editable Motion keys',()=>{
  const f=graphicsFixture();assert.equal(f.place('pop').ok,true);
  assert.equal(f.clips.length,2);assert.equal(f.clips[0].end.seconds,2);assert.equal(f.clips[1].start.seconds,2);
  assert.deepEqual(f.keys.map(k=>k[1]),[76,108,100,76,108,100]);
  assert.match(f.place('reveal').error,/empty target track/);
});
test('verified keys accept a nonzero setter response and use numeric UI flags on exact frames',()=>{
  for (const motion of ['pop','bounce','fade']) {
    const f=graphicsFixture({nonzero:true});
    assert.equal(f.place(motion).data.inserted,2);
    assert.ok(f.keys.every(([t,v,flag])=>Number.isInteger(t*25) && [0,1].includes(flag)));
    assert.equal(f.keys.at(-1)[2],1);
    assert.equal(f.keys.at(-1)[1],100);
  }
});
test('incorrect, missing and throwing key writes request timed PNGs only after a clean rollback',()=>{
  for (const failure of [{wrong:true},{missing:true},{throwKey:true}]) {
    const f=graphicsFixture(failure);
    assert.deepEqual(f.place('fade').data,{inserted:0,retryTimed:true,binRemoved:true});
    assert.equal(f.clips.length,0);assert.equal(f.bin.removed,true);
    const attempts=f.keys.length;
    assert.equal(f.place('timed').data.inserted,2);
    assert.equal(f.keys.length,attempts);
  }
});
test('incomplete rollback keeps media and never authorizes a retry',()=>{
  const f=graphicsFixture({wrong:true,stuck:true}), result=f.place('bounce');
  assert.equal(result.ok,false);assert.match(result.error,/Rollback incomplete.*V1/);
  assert.equal(f.clips.length,1);assert.equal(f.bin.removed,false);
});
test('timed frames reject changed frame rates before import, word effects never use keyframes',()=>{
  const f=graphicsFixture({throwKey:true}); f.s.timebase=String(254016000000/30);
  assert.match(f.place('timed').error,/frame rate/);
  assert.equal(f.clips.length,0); assert.equal(f.place('reveal').data.inserted,2);
  const second=graphicsFixture({throwKey:true});assert.equal(second.place('highlight').data.inserted,2);
  assert.equal(f.keys.length+second.keys.length,0);
});
test('In/Out export uses timeline boundaries without modifying the selection',()=>{
  const f=fixture();let mode;
  const File=f.context.File;
  f.context.File=function(p){const file=new File(p);if(p==='/saved.wav')file.exists=mode!==undefined;return file;};
  f.s.exportAsMediaDirect=(file,preset,m)=>{mode=m;};
  const result=f.call('exportAudio',{source:'inout',preset:'/preset.epr',path:'/saved.wav',track:-1});
  assert.equal(mode,1);assert.equal(result.data.offset,2);assert.equal(result.data.duration,6);
});
