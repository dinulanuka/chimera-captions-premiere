(function (root) {
  'use strict';
  // Font-encoding data, applied by syllable rather than chained global replacements.
  const letters = { 'අ':'w','ආ':'wd','ඇ':'we','ඈ':'wE','ඉ':'b','ඊ':'B','උ':'W','ඌ':'W!','ඍ':'R','ඎ':'RD','එ':'t','ඒ':'ta','ඓ':'ft','ඔ':'T','ඕ':'´','ඖ':'T!','ක':'l','ඛ':'L','ග':'.','ඝ':'>','ඞ':'X','ඟ':'Û','ච':'p','ඡ':'P','ජ':'c','ඣ':'CO','ඤ':'[','ඥ':'{','ට':'g','ඨ':'G','ඩ':'v','ඪ':'V','ණ':'K','ඬ':'~','ත':';','ථ':':','ද':'o','ධ':'O','න':'k','ඳ':'|','ප':'m','ඵ':'M','බ':'n','භ':'N','ම':'u','ඹ':'U','ය':'h','ර':'r','ල':',','ව':'j','ශ':'Y','ෂ':'I','ස':'i','හ':'y','ළ':'<','ෆ':'*','ං':'x','ඃ':'#' };
  const marks = { 'ා':'d','ැ':'e','ෑ':'E','ි':'s','ී':'S','ු':'q','ූ':'Q','ෘ':'D','ෲ':'DD','්':'a' };
  const special = { 'රු':'re','රූ':'rE','රැ':'/','රෑ':'?','ර්':'¾','රි':'ß','රී':'Í','ලු':'Æ','ළු':'¿','දු':'ÿ','ඳු':'÷','දි':'È','දී':'§','කු':'l=','කූ':'l+','තු':';=','තූ':';+','ගු':'.=','ගූ':'.+','ඨි':'À','ඨී':'Á','ඡී':'Â','ඛ්':'Ä','ඛි':'Å','ඛී':'Ç','ච්':'É','ජ්':'Ê','ඪී':'Î','චි':'Ñ','ථී':'Ò','ජී':'Ô','චී':'Ö','ඵී':'Ú','ට්':'Ü','ඵි':'Ý','ටී':'à','ටි':'á','ඩ්':'â','ඩී':'ã','ඩි':'ä','ඬ්':'å','ඬි':'ç','ධ්':'è','ඬී':'é','ධි':'ê','ධී':'ë','බි':'ì','බ්':'í','බී':'î','ම්':'ï','ජි':'ð','මි':'ñ','ඹ්':'ò','මී':'ó','ඹි':'ô','ව්':'õ','ඹී':'ö','වී':'ù','වි':'ú','ඞ්':'û','ඞී':'ü','ඡි':'ý','ඡ්':'þ','ණී':'”','ඤු':'™' };
  // Long-e uses dedicated FM glyphs for these syllables, not base + 'a'.
  const longE = { 'මේ':'fï', 'ඹේ':'fò', 'ඡේ':'fþ', 'ඪේ':'f\\a', 'ඛේ':'fÄ', 'ඬේ':'få', 'බේ':'fí', 'චේ':'fÉ', 'ඩේ':'fâ', 'ෆේ':'f*', 'ජේ':'f–', 'රේ':'f¾', 'ටේ':'fÜ', 'වේ':'fõ', 'ධේ':'fè', 'ශ්රේ':'fYa%', 'බ්රේ':'fí%', 'ඩ්රේ':'fâ%', 'ෆ්රේ':'f*a%', 'ග්රේ':'f.a%', 'ක්රේ':'fla%', 'ප්රේ':'fma%', 'ද්රේ':'føa', 'ස්රේ':'fia%', 'ත්රේ':'f;a%', 'ධ්රේ':'fè%' };
  const punctuation = { ',':'"','.':"'",'(':'^',')':'&','%':']','/':'$','–':')','-':')','?':'@','!':'`','=':'}',"'":'~','+':'¤',':':'•',';':'∙','"':',' };
  function syllable(token) {
    let normalized = token.replace(/\u200D/g, '');
    if (longE[normalized]) return longE[normalized];
    if (special[normalized]) return special[normalized];
    let base, rest;
    if (normalized.startsWith('ක්ෂ')) { base = 'Ì'; rest = normalized.slice(3); }
    else { base = letters[normalized[0]]; rest = normalized.slice(1); }
    if (!base) return token;
    if (rest.startsWith('්ර')) { base = normalized[0] === 'ද' ? 'ø' : base + '%'; rest = rest.slice(2); }
    else if (rest.startsWith('්ය')) { base += 'H'; rest = rest.slice(2); }
    if (rest === 'ෙ') return 'f' + base;
    if (rest === 'ේ') return 'f' + base + 'a';
    if (rest === 'ෛ') return 'ff' + base;
    if (rest === 'ො') return 'f' + base + 'd';
    if (rest === 'ෝ') return 'f' + base + 'da';
    if (rest === 'ෞ') return 'f' + base + '!';
    return base + Array.from(rest).map(c => marks[c] || letters[c] || c).join('');
  }
  function convert(input) {
    const text = String(input).normalize('NFC');
    const output = text.replace(/ක්ෂ[\u200D]*[\u0DCF-\u0DDF]?|[\u0D85-\u0DC6](?:්\u200D?[රය])?[\u0DCA\u0DCF-\u0DDF]?|[ංඃ]|[,.()%/–?!='+:;"-]/g, token => punctuation[token] || syllable(token));
    return { text: output, warnings: [/[^\s\d\u0D80-\u0DFF\u200D.,()%/–?!='+:;"-]/.test(text) ? 'Mixed-script text needs separate font runs: FM Abhaya changes Latin glyphs.' : '', /[\u0D80-\u0DFF]/.test(output) ? 'Some characters are unsupported. Review them in the target font.' : '', 'Legacy FM output needs visual proofreading in FM Abhaya, especially conjuncts.'].filter(Boolean) };
  }
  if (typeof module === 'object' && module.exports) module.exports = { convert };
  if (root) root.CaptionFM = { convert };
})(typeof window !== 'undefined' ? window : null);
