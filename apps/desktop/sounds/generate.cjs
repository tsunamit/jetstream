'use strict';
const fs = require('node:fs');
const path = require('node:path');

const rate = 44100;
const chime = [0, 4, 7, 11, 14].flatMap((semitones, note) => {
  const pitch = 349.23 * 2 ** (semitones / 12), at = note * 0.03;
  return [{from:pitch, to:pitch, level:1, decay:0.09, at}, {from:pitch * 2, to:pitch * 2, level:0.12, decay:0.03, at}];
});
const recipes = {
  tap:{seconds:0.14, peak:0.165, partials:[{from:660, to:520, level:1, decay:0.028}, {from:1320, to:1180, level:0.35, decay:0.012}]},
  flick:{seconds:0.12, peak:0.12, partials:[{from:520, to:980, level:1, decay:0.03}, {from:1040, to:1960, level:0.18, decay:0.016}]},
  bump:{seconds:0.16, peak:0.2, partials:[{from:260, to:150, level:1, decay:0.035}, {from:520, to:310, level:0.4, decay:0.016}]},
  lift:{seconds:0.1, peak:0.079, partials:[{from:320, to:460, level:1, decay:0.026}, {from:640, to:920, level:0.12, decay:0.012}]},
  settle:{seconds:0.1, peak:0.064, partials:[{from:460, to:320, level:1, decay:0.024}, {from:920, to:640, level:0.12, decay:0.01}]},
  chime:{seconds:0.35, peak:0.104, fade:0.15, partials:chime}
};
function render({seconds, peak, fade = 0.01, partials}) {
  const samples = new Float64Array(Math.round(seconds * rate));
  for (const {from, to, level, decay, at = 0} of partials) {
    let phase = 0;
    for (let i = Math.round(at * rate); i < samples.length; i++) {
      const time = i / rate - at;
      phase += 2 * Math.PI * (to + (from - to) * Math.exp(-time / 0.03)) / rate;
      samples[i] += Math.sin(phase) * level * Math.exp(-time / decay) * (at ? Math.min(1, time / 0.003) : 1);
    }
  }
  for (let i = 0; i < samples.length; i++) samples[i] *= Math.min(1, i / (0.003 * rate)) * Math.min(1, (samples.length - 1 - i) / (fade * rate));
  const loudest = samples.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
  return samples.map(value => value / loudest * peak);
}
function wav(samples) {
  const bytes = Buffer.alloc(44 + samples.length * 2);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28); bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, i) => bytes.writeInt16LE(Math.round(value * 32767), 44 + i * 2));
  return bytes;
}
for (const [id, recipe] of Object.entries(recipes)) fs.writeFileSync(path.join(__dirname, id + '.wav'), wav(render(recipe)));
