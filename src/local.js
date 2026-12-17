'use strict';
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { spawn } = require('child_process');
const Wav = require('./wav'), Core = require('./core'), storage = require('./storage');
const filename = 'ggml-large-v3-turbo-q5_0.bin';
const digest = '394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2';
const modelPath = () => path.join(storage.root(), filename);
function check(signal) { if (signal.aborted) throw Error('Cancelled.'); }
function executable(candidate) {
  const win = process.platform === 'win32', name = win ? 'whisper-cli.exe' : 'whisper-cli';
  const choices = candidate ? [candidate] : win ? [path.join(process.env.ProgramFiles || 'C:\\Program Files', 'whisper.cpp', name)] : ['/opt/homebrew/bin/whisper-cli','/usr/local/bin/whisper-cli'];
  for (const p of choices) {
    if (!path.isAbsolute(p) || path.basename(p) !== name) continue;
    try { fs.accessSync(p, fs.constants.X_OK); if (fs.statSync(p).isFile()) return p; } catch (_) {}
  }
  throw Error('Choose a trusted whisper.cpp whisper-cli' + (win ? '.exe' : '') + ' in Settings. The runtime is installed separately.');
}
function setup(candidate) {
  const cli = executable(candidate);
  if (!fs.existsSync(modelPath())) throw Error('Download the multilingual model in Settings first.');
  return cli;
}
async function verify(file, signal) {
  const hash = crypto.createHash('sha256');
  for await (const data of fs.createReadStream(file)) { check(signal); hash.update(data); }
  if (hash.digest('hex') !== digest) throw Error('Whisper model checksum failed. Use Download / resume model to retry setup.');
}
// Only model setup has a network path. Keep signed redirect URLs out of error messages.
function response(url, offset, signal, hops = 0) {
  return new Promise((resolve, reject) => {
    check(signal);
    const u = new URL(url);
    if (hops > 5 || u.protocol !== 'https:' || u.port || u.username || u.password || !/^(?:huggingface\.co|[a-z0-9.-]+\.(?:huggingface\.co|hf\.co))$/.test(u.hostname)) return reject(Error('Unexpected model download location.'));
    const req = require('https').get(u, { headers: offset ? { Range: 'bytes=' + offset + '-' } : {} }, res => {
      if ([301,302,303,307,308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        try { resolve(response(new URL(res.headers.location, u), offset, signal, hops + 1)); }
        catch (_) { reject(Error('Invalid model redirect.')); }
      } else resolve(res);
    });
    const abort = () => req.destroy(Error('Cancelled.'));
    req.setTimeout(60000, () => req.destroy(Error('Model download timed out. Retry to resume.')));
    signal.addEventListener('abort', abort, { once: true });
    req.once('close', () => signal.removeEventListener('abort', abort));
    req.on('error', reject);
  });
}
async function download(signal, progress) {
  const dest = modelPath(), temp = dest + '.partial';
  if (fs.existsSync(dest)) {
    try { await verify(dest, signal); return; } catch (_) { check(signal); }
  }
  let size = fs.existsSync(temp) ? fs.statSync(temp).size : 0;
  const res = await response('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/' + filename, size, signal);
  if (res.statusCode === 200) size = 0;
  else if (res.statusCode !== 206 || !String(res.headers['content-range']).startsWith('bytes ' + size + '-')) {
    res.destroy();
    if (res.statusCode === 416 && size) fs.unlinkSync(temp);
    throw Error('Model download failed (HTTP ' + res.statusCode + '). Check connectivity and retry.');
  }
  const total = size + Number(res.headers['content-length']) || 574000000;
  const fd = fs.openSync(temp, size ? 'a' : 'w', 0o600);
  try {
    for await (const buf of res) {
      check(signal); size += buf.length;
      if (size > 580000000) throw Error('Unexpected model size.');
      fs.writeFileSync(fd, buf);
      progress({ fraction: size / total, message: 'Downloading Whisper · ' + Math.round(size / 1000000) + ' / 574 MB' });
    }
  } finally { fs.closeSync(fd); }
  check(signal);
  progress({ fraction: 1, message: 'Verifying model checksum…' });
  try { await verify(temp, signal); } catch (e) { if (!signal.aborted) fs.unlinkSync(temp); throw e; }
  check(signal); fs.renameSync(temp, dest);
}
// Downmix and integrate each output sample over its input interval, in one-second blocks.
async function convert(file, info, dest, signal, progress) {
  const frames = info.bytes / info.align, ratio = info.rate / 16000;
  const fd = fs.openSync(dest, 'wx', 0o600);
  try {
    fs.writeFileSync(fd, Wav.header(Math.ceil(frames * 16000 / info.rate) * 2, 16000));
    for (let base = 0; base < frames; base += info.rate) {
      check(signal);
      const count = Math.min(info.rate, frames - base);
      const input = Wav.readChunk(file, info, base, count).subarray(44);
      const out = Buffer.alloc(Math.ceil(count * 16000 / info.rate) * 2);
      for (let i = 0; i < out.length / 2; i++) {
        const a = i * ratio, b = Math.min(count, (i + 1) * ratio);
        let sum = 0;
        for (let j = Math.floor(a); j < b; j++) {
          const p = j * info.align, mono = info.channels === 1 ? input.readInt16LE(p) : (input.readInt16LE(p) + input.readInt16LE(p + 2)) / 2;
          sum += mono * (Math.min(b, j + 1) - Math.max(a, j));
        }
        out.writeInt16LE(Math.round(sum / (b - a)), 2 * i);
      }
      fs.writeFileSync(fd, out);
      if (base % (info.rate * 5) === 0) {
        progress({ fraction: 0.1 * base / frames, message: 'Preparing local 16 kHz audio…' });
        await new Promise(resolve => setImmediate(resolve));
      }
    }
  } finally { fs.closeSync(fd); }
}
function infer(cli, model, wav, output, language, signal, progress) {
  return new Promise((resolve, reject) => {
    check(signal);
    const env = {};
    for (const name of ['PATH','HOME','TEMP','TMP','TMPDIR','SystemRoot','USERPROFILE','LANG']) {
      if (process.env[name]) env[name] = process.env[name];
    }
    const child = spawn(cli, ['-m', model, '-f', wav, '-l', language, '-oj', '-of', output, '-pp'], {
      env, shell: false, windowsHide: true, stdio: ['ignore','ignore','pipe'], cwd: path.dirname(output)
    });
    const abort = () => child.kill('SIGKILL');
    signal.addEventListener('abort', abort, { once: true });
    child.stderr.on('data', bytes => {
      const match = /progress\s*=\s*(\d+)%/.exec(String(bytes));
      if (match) progress({ fraction: 0.1 + 0.009 * Number(match[1]), message: 'Whisper · ' + match[1] + '% on device' });
    });
    child.once('error', () => reject(Error('Could not run whisper-cli. Check the executable and OS permissions.')));
    child.once('close', code => {
      signal.removeEventListener('abort', abort);
      if (signal.aborted) reject(Error('Cancelled.'));
      else if (code !== 0) reject(Error('Whisper failed. Check your whisper.cpp version, available memory and model.'));
      else resolve();
    });
  });
}
async function transcribe({ file, cli, language, signal, progress }, model = modelPath()) {
  const binary = executable(cli), info = Wav.inspect(file);
  progress({ fraction: 0, message: 'Checking local Whisper model…' });
  await verify(model, signal);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chimera-whisper-'));
  try {
    const wav = path.join(dir, 'audio.wav'), output = path.join(dir, 'result');
    await convert(file, info, wav, signal, progress);
    progress({ fraction: 0.1, message: 'Transcribing on this computer…' });
    await infer(binary, model, wav, output, ['auto','en','ta'].includes(language) ? language : 'si', signal, progress);
    check(signal);
    const json = output + '.json';
    if (!fs.existsSync(json) || fs.statSync(json).size > 16000000) throw Error('Missing or oversized Whisper JSON output.');
    let data;
    try { data = JSON.parse(fs.readFileSync(json, 'utf8')); }
    catch (_) { throw Error('Unreadable whisper-cli JSON. Check the installed runtime.'); }
    if (!Array.isArray(data.transcription)) throw Error('Unexpected whisper-cli output. Check your version.');
    const result = Core.sanitize(data.transcription.map(s => {
      if (!s || !s.offsets || !Number.isFinite(s.offsets.from) || !Number.isFinite(s.offsets.to)) throw Error('Invalid Whisper timestamps.');
      return { start: s.offsets.from / 1000, end: s.offsets.to / 1000, text: s.text };
    }), info.duration);
    result.warnings.unshift('Local Whisper provides segment timing. Review mixed English, names and silence. Word timing is estimated.');
    return result;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
module.exports = { setup, verify, executable, download, transcribe, convert, infer, modelPath };
