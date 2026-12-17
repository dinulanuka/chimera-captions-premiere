'use strict';
const fs = require('fs');
function header(bytes, rate = 48000, channels = 1) {
  if (!Number.isInteger(bytes) || bytes < 0 || bytes > 0xffffffff - 36 || bytes % (channels * 2)) throw new Error('Invalid PCM length.');
  const b = Buffer.alloc(44); b.write('RIFF'); b.writeUInt32LE(bytes + 36, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(channels, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * channels * 2, 28); b.writeUInt16LE(channels * 2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(bytes, 40); return b;
}
function inspect(path) {
  const fd = fs.openSync(path, 'r');
  try {
    const size = fs.fstatSync(fd).size, top = Buffer.alloc(12);
    if (fs.readSync(fd, top, 0, 12, 0) !== 12 || top.toString('ascii', 0, 4) !== 'RIFF' || top.toString('ascii', 8, 12) !== 'WAVE') throw new Error('Choose a 16-bit PCM WAV file.');
    let offset = 12, fmt, data;
    while (offset + 8 <= size) {
      const chunk = Buffer.alloc(8); fs.readSync(fd, chunk, 0, 8, offset); const length = chunk.readUInt32LE(4), id = chunk.toString('ascii', 0, 4);
      if (offset + 8 + length > size) throw new Error('Truncated WAV file.');
      if (id === 'fmt ') {
        if (length < 16) throw new Error('Invalid WAV format.');
        const f = Buffer.alloc(16); fs.readSync(fd, f, 0, 16, offset + 8);
        fmt = { encoding: f.readUInt16LE(0), channels: f.readUInt16LE(2), rate: f.readUInt32LE(4), byteRate: f.readUInt32LE(8), align: f.readUInt16LE(12), bits: f.readUInt16LE(14) };
      }
      if (id === 'data') data = { offset: offset + 8, bytes: length };
      offset += 8 + length + (length % 2);
    }
    if (!fmt || !data || !data.bytes || fmt.encoding !== 1 || fmt.bits !== 16 || ![1, 2].includes(fmt.channels) || fmt.rate < 8000 || fmt.rate > 96000 || fmt.align !== fmt.channels * 2 || fmt.byteRate !== fmt.rate * fmt.align || data.bytes % fmt.align) throw new Error('Export uncompressed 16-bit PCM WAV, mono or stereo (8–96 kHz).');
    return Object.assign({}, fmt, data, { duration: data.bytes / fmt.byteRate });
  } finally { fs.closeSync(fd); }
}
// Read bounded chunks. A one-hour recording never becomes one giant base64 string.
function readChunk(path, info, startFrame, frames) {
  if (!Number.isInteger(startFrame) || !Number.isInteger(frames) || startFrame < 0 || frames < 1) throw new Error('Invalid audio frame range.');
  const fd = fs.openSync(path, 'r');
  try {
    const length = Math.min(frames * info.align, info.bytes - startFrame * info.align);
    if (length <= 0 || length > 32 * 1024 * 1024) throw new Error('Invalid audio chunk size.');
    const body = Buffer.alloc(length);
    if (fs.readSync(fd, body, 0, length, info.offset + startFrame * info.align) !== length) throw new Error('Audio file changed while reading.');
    return Buffer.concat([header(length, info.rate, info.channels), body]);
  } finally { fs.closeSync(fd); }
}
function peaks(path, bins = 700) {
  const info = inspect(path), fd = fs.openSync(path, 'r'), result = [];
  try {
    const total = info.bytes / info.align, sample = Buffer.alloc(256 * info.align);
    for (let i = 0; i < bins; i++) {
      const frame = Math.floor(i * total / bins), bytes = Math.min(sample.length, info.bytes - frame * info.align);
      fs.readSync(fd, sample, 0, bytes, info.offset + frame * info.align); let max = 0;
      for (let n = 0; n + 1 < bytes; n += 2) max = Math.max(max, Math.abs(sample.readInt16LE(n)) / 32768);
      result.push(max);
    } return result;
  } finally { fs.closeSync(fd); }
}
module.exports = { header, inspect, readChunk, peaks };
