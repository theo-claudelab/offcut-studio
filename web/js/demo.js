// The song a new visitor sees, played by the app's own instruments. Tap a clip, then Notes, to see how it's made.
import { S, blankSong, makeTrack, makeClip, addBuffer, use, changed } from './core.js';
import { renderPart, load } from './instruments.js';
const BPM = 92, BAR = 240 / BPM, note = (n, t, d, v = 0.8) => ({ n, t, d, v });
export async function loadDemo() {
  const drums = [], bass = [], keys = [], lead = [], gtr = [];
  for (let b = 0; b < 2; b++) { for (const t of [0, 1.75, 2.5]) drums.push(note(0, b * 4 + t, 0.25, 0.9)); for (const t of [1, 3]) drums.push(note(1, b * 4 + t, 0.25, 0.85)); for (let i = 0; i < 8; i++) drums.push(note(b && i === 7 ? 3 : 2, b * 4 + i / 2, 0.25, i % 2 ? 0.5 : 0.75)); }
  [[29, 41], [26, 38], [33, 45], [31, 43]].forEach(([lo, hi], i) => bass.push(note(lo + 0, i * 4, 1.25, 0.9), note(lo, i * 4 + 1.75, 0.5), note(hi, i * 4 + 2.5, 0.25, 0.7), note(lo + 7, i * 4 + 3, 0.75)));
  [[53, 65, 69, 72, 76], [50, 62, 65, 69, 72], [57, 64, 67, 72, 76], [55, 62, 65, 71, 74]].forEach((c, i) => { c.forEach((n, j) => keys.push(note(n, i * 4, 1.5, j ? 0.6 : 0.7))); c.slice(1).forEach(n => keys.push(note(n, i * 4 + 2.5, 1.25, 0.5))); });
  [[53, 60, 65, 69, 72], [50, 57, 62, 65, 69], [57, 60, 64, 69, 72], [55, 59, 62, 67, 71]].forEach((c, i) => [0, 1, 2, 3, 4, 3, 2, 1].forEach((k, j) => gtr.push(note(c[k], i * 4 + j / 2, 0.75, 0.6))));
  [[0.5, 81, 1], [1.5, 79, .5], [2, 76, 1.5], [4.5, 77, 1], [5.5, 76, .5], [6, 72, 1.5], [8.5, 76, .5], [9, 79, .5], [9.5, 81, 1.5], [12, 83, 1], [13, 81, .5], [13.5, 79, 2]].forEach(([t, n, d]) => lead.push(note(n - 12, t, d, 0.7)));
  const plan = [['kit', 'Drums', 8, drums, [2, 4, 6], {}, 0.8], ['bass', 'Bass', 16, bass, [2, 6], {}, 0.85], ['epiano', 'Keys', 16, keys, [0, 4], { reverb: 0.2 }, 0.75], ['guitar', 'Guitar', 16, gtr, [4], { reverb: 0.2 }, 0.75], ['sax', 'Sax', 16, lead, [4], { reverb: 0.35, echo: 0.2 }, 0.75]];
  await Promise.all(plan.map(p => load(p[0])));
  const made = await Promise.all(plan.map(([inst, , beats, notes]) => renderPart({ inst, bpm: BPM, beats, notes }))), song = blankSong('Demo song'); song.bpm = BPM; song.chords = 'sunny'; use(song);
  plan.forEach(([inst, name, beats, notes, starts, fx, vol], i) => { const t = makeTrack(name, { vol, inst }); Object.assign(t.fx, fx); song.tracks.push(t); const id = addBuffer(made[i]); for (const s of starts) song.clips.push(makeClip(t.id, id, { name, start: s * BAR, dur: Math.min(beats / 4, 8 - s) * BAR, part: { inst, bpm: BPM, beats, notes: structuredClone(notes) } })); });
  S.song = song; changed(); song.demo = true; return song; // left out of syncing until it's changed
}
