const test = require('node:test'), assert = require('node:assert/strict');
const C = require('../src/core'), F = require('../src/fm');
test('AI ingestion discards bad optional words without changing cue text or timing', () => {
  const base = { start: 1, end: 3, text: 'hello world' };
  const valid = [{ start: 1, end: 2, text: 'hello' }, { start: 2, end: 3, text: 'world' }];
  const invalid = [null, {}, [], Array(1001).fill(valid[0]),
    [null], [{ start: '1', end: 2, text: 'hello world' }],
    [{ start: 1, end: NaN, text: 'hello world' }],
    [{ start: 0, end: 2, text: 'hello world' }],
    [{ start: 1, end: 4, text: 'hello world' }],
    [{ start: 2, end: 2, text: 'hello world' }],
    [valid[0], { start: 1.5, end: 3, text: 'world' }],
    [{ start: 1, end: 3, text: 'different text' }]];
  for (const words of invalid) {
    const input = [{ ...base, words }], before = JSON.stringify(input);
    const result = C.sanitizeTranscription(input, 4);
    assert.equal(result.segments[0].words, undefined);
    assert.equal(result.segments[0].text, base.text);
    assert.equal(result.segments[0].start, 1);
    assert.equal(result.segments[0].end, 3);
    assert.match(result.warnings.join(' '), /segment 1/);
    assert.equal(JSON.stringify(input), before);
    assert.equal(C.bursts(result.segments, 1).estimated, true);
    assert.match(C.serialize(result.segments), /hello world/);
  }
  assert.deepEqual(C.sanitizeTranscription([{ ...base, words: valid }], 4).segments[0].words, valid);
  assert.throws(() => C.validate([{ ...base, words: null }]));
  assert.throws(() => C.sanitizeTranscription([{ ...base, end: 5, words: null }], 4));
  assert.throws(() => C.sanitizeTranscription([null], 4));
});
test('Sinhala round trips through UTF-8 SRT and VTT without losing text', () => {
  const rows = [{ start: 3601.2, end: 3604.7, text: 'සිංහල & <caption>\nආයුබෝවන්' }];
  for (const type of ['srt','vtt']) { const out = C.serialize(rows, type); assert(!out.startsWith('\uFEFF')); assert(!out.includes('\r')); assert.equal(C.parse(out).segments[0].text, rows[0].text.replace('\n',' ')); }
});
test('invalid AI values rejected instead of coerced', () => {
  for (const start of [NaN, Infinity, -1, '1', null]) assert.throws(() => C.validate([{ start, end: 2, text: 'a' }]));
  assert.throws(() => C.validate([{ start: 1, end: 20, text: 'a' }], 10));
  assert.throws(() => C.validate([{ start: 2, end: 2, text: 'a' }]));
});
test('overlap repair does not push later cues or stretch trailing silence', () => {
  const result = C.sanitize([{ start: 5, end: 8, text: 'B' }, { start: 1, end: 7, text: 'A' }], 50);
  assert.equal(result.segments[0].end, 5); assert.equal(result.segments[1].start, 5); assert.equal(result.segments[1].end, 8); assert(result.warnings.length);
});
test('word timing must be ordered, bounded, and match text', () => {
  assert.throws(() => C.validate([{ start: 1, end: 2, text: 'a', words: [{ start: 0, end: 1, text: 'a' }] }]));
  const rows = C.validate([{ start: 1, end: 2, text: 'changed', words: [{ start: 1, end: 2, text: 'old' }] }]); assert.equal(rows[0].words, undefined);
});
test('split, merge and history preserve Unicode and undo branch correctly', () => {
  const rows = [{ id:'a', start:0, end:4, text:'සිංහල වචන දෙක තුන' }], h = new C.History(rows);
  const split = C.split(rows, 0, 2); h.push(split); assert.equal(split.length,2); assert.deepEqual(h.undo(),rows); h.redo();
  assert.equal(C.merge(split,1)[0].text,rows[0].text); h.undo(); h.push([{ start:0,end:1,text:'new' }]); assert.equal(h.redo()[0].text,'new');
});
test('word bursts use supplied timings and label inferred ones', () => {
  const row = { start:1,end:4,text:'one two',words:[{ start:1,end:1.2,text:'one' },{ start:3,end:4,text:'two' }] };
  const result=C.bursts([row],1); assert.equal(result.estimated,false);assert.equal(result.segments[1].start,3);
  delete row.words;assert.equal(C.bursts([row],1).estimated,true);
});
test('malformed subtitle files fail clearly', () => { assert.throws(()=>C.parse('1\n00:70:00,000 --> 00:80:00,000\ntext'));assert.throws(()=>C.parse('not a subtitle')); });
test('simultaneous starts preserve both speakers text',()=>{const result=C.sanitize([{start:1,end:3,text:'one'},{start:1,end:4,text:'two'}]);assert.equal(result.segments.length,1);assert.equal(result.segments[0].text,'one two');assert.equal(result.segments[0].end,4);});
test('word-aware split uses the nearest supplied word boundary',()=>{const row={start:0,end:5,text:'a b c',words:[{start:0,end:1,text:'a'},{start:3,end:3.5,text:'b'},{start:4,end:5,text:'c'}]};const split=C.split([row],0,2.8);assert.equal(split[0].text,'a');assert.equal(split[1].start,3);assert.equal(split[0].end,1);});
test('FM common Sinhala syllables reorder vowel signs without mutating source', () => {
  assert.equal(F.convert('සිංහල').text,'isxy,');assert.equal(F.convert('කො කෝ කෞ ක්‍ර').text,'fld flda fl! l%');
  assert(F.convert('Hello සිංහල').warnings.some(w=>w.includes('Mixed')));
});
test('word-count wrapping preserves mixed text and cue timing in SRT/VTT', () => {
  const text = 'අපි අද English වචන සමඟ සිංහල ලියමු නැවත මෙහි දැන් අවසන්';
  for (const count of [1, 5, 10, 15]) {
    const opts = {mode:'words',wordsPerLine:count};
    const wrapped = C.wrap(text, opts);
    assert.equal(wrapped.replace(/\n/g,' '),text);
    assert(wrapped.split('\n').every(line=>line.split(' ').length<=count));
    for (const format of ['srt','vtt']) {
      const parsed = C.parse(C.serialize([{start:2,end:8,text}],format,opts)).segments;
      assert.equal(parsed.length,1); assert.equal(parsed[0].start,2); assert.equal(parsed[0].end,8);
      assert.equal(parsed[0].text.replace(/\s+/g,' '),text);
    }
  }
  for (const count of [0,-1,1.5,16,Infinity,NaN,'5']) assert.throws(()=>C.wrap(text,{mode:'words',wordsPerLine:count}));
  assert.equal(C.wrap('  \n ',{mode:'words',wordsPerLine:5}),'');
});
test('FM long-e uses dedicated glyphs, including normalized and joined syllables', () => {
  const cases = {'මේ':'fï','ඹේ':'fò','ඡේ':'fþ','ඪේ':'f\\a','ඛේ':'fÄ','ඬේ':'få','බේ':'fí','චේ':'fÉ','ඩේ':'fâ','ෆේ':'f*','ජේ':'f–','රේ':'f¾','ටේ':'fÜ','වේ':'fõ','ධේ':'fè','කේ':'fla','ගේ':'f.a','තේ':'f;a','දේ':'foa','ශ්‍රේ':'fYa%','බ්‍රේ':'fí%','ක්‍රේ':'fla%','ද්‍රේ':'føa'};
  for (const [unicode, encoded] of Object.entries(cases)) {
    assert.equal(F.convert(unicode).text,encoded,unicode);
    assert.equal(F.convert(unicode.normalize('NFD')).text,encoded,unicode+' decomposed');
  }
  assert.equal(F.convert('මෙ මේ මො මෝ ම් මි මී').text,'fu fï fud fuda ï ñ ó');
  assert.equal(F.convert('\u200bමේ මේක').text,'\u200bfï fïl');
});
