'use strict';
const fs = require('fs'), path = require('path');
function findPreset() {
  const win = process.platform === 'win32';
  const base = win ? path.join(process.env.ProgramFiles || 'C:\\Program Files','Adobe') : '/Applications';
  if (!fs.existsSync(base)) return '';
  const apps = fs.readdirSync(base).filter(n => /^Adobe (Premiere Pro|Media Encoder) 20\d\d$/.test(n)).sort().reverse();
  for (const app of apps) {
    const root = win ? path.join(base, app) : path.join(base, app, app + '.app', 'Contents');
    for (const file of ['Settings/EncoderPresets/WAV_Mono_16bit_16kHz.epr','Settings/EncoderPresets/Wave48mono16.epr','MediaIO/systempresets/3F3F3F3F_57415645/Waveform Audio 48kHz 16-bit.epr']) {
      const p = path.join(root, file);
      if (fs.existsSync(p)) return p;
    }
  }
  return '';
}
module.exports = { findPreset };
