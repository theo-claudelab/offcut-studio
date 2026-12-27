// Quick on-device split. Not AI: it sorts sound by where it sits (centre, sides),
// how it moves (hits against held notes) and how low it is. The four parts always add back up to the original.
const N = 4096, H = 1024, B = N / 2 + 1;
const cos = new Float32Array(N / 2), sin = new Float32Array(N / 2), rev = new Uint16Array(N), win = new Float32Array(N);
for (let i = 0; i < N / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / N); sin[i] = Math.sin(2 * Math.PI * i / N); }
for (let i = 0, bits = Math.log2(N); i < N; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= (i >> b & 1) << (bits - 1 - b); rev[i] = r; }
for (let i = 0; i < N; i++) win[i] = Math.sin(Math.PI * (i + 0.5) / N);
function fft(re, im) {
  for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let s = 2; s <= N; s <<= 1) {
    const h = s >> 1, k = N / s;
    for (let i = 0; i < N; i += s) for (let j = 0; j < h; j++) {
      const c = cos[j * k], w = -sin[j * k], a = i + j, b = a + h, x = re[b] * c - im[b] * w, y = re[b] * w + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}
const tmp = new Float32Array(17);
function median(get, n) { // insertion sort: quickest for so few values
  for (let i = 0; i < n; i++) { const v = get(i); let j = i - 1; while (j >= 0 && tmp[j] > v) { tmp[j + 1] = tmp[j]; j--; } tmp[j + 1] = v; }
  return tmp[n >> 1];
}
onmessage = ({ data: { left, right, rate } }) => {
  const mono = !right; right ||= left;
  const n = left.length, frames = Math.ceil((n + N) / H), names = ['vocals', 'drums', 'bass', 'other'];
  const out = names.map(() => [new Float32Array(n), new Float32Array(n)]);
  const R = 8, ring = new Map(), re = new Float32Array(N), im = new Float32Array(N), hz = rate / N;
  const spec = f => {
    const at = (f * H) - N + H;
    for (let i = 0; i < N; i++) { const p = at + i, ok = p >= 0 && p < n; re[i] = ok ? left[p] * win[i] : 0; im[i] = ok ? right[p] * win[i] : 0; }
    fft(re, im); // both channels at once: left in the real part, right in the imaginary
    const s = { lr: new Float32Array(B), li: new Float32Array(B), rr: new Float32Array(B), ri: new Float32Array(B), m: new Float32Array(B) };
    for (let k = 0; k < B; k++) {
      const q = (N - k) % N; s.lr[k] = (re[k] + re[q]) / 2; s.li[k] = (im[k] - im[q]) / 2; s.rr[k] = (im[k] + im[q]) / 2; s.ri[k] = (re[q] - re[k]) / 2;
      s.m[k] = Math.sqrt(s.lr[k] ** 2 + s.li[k] ** 2 + s.rr[k] ** 2 + s.ri[k] ** 2);
    }
    return s;
  };
  const scale = H / N * 2 / N, masks = names.map(() => new Float32Array(B)), zero = new Float32Array(B);
  for (let f = 0; f < frames; f++) {
    for (let g = Math.max(0, f - R); g <= f + R; g++) if (!ring.has(g) && g < frames) ring.set(g, spec(g));
    ring.delete(f - R - 1);
    const s = ring.get(f), near = []; for (let g = f - R; g <= f + R; g++) near.push(ring.get(g)?.m || zero);
    for (let k = 0; k < B; k++) {
      const a = Math.max(0, k - R), e = Math.min(B - 1, k + R);
      const held = median(i => near[i][k], 17), hit = median(i => s.m[a + i], e - a + 1), h2 = held * held, p2 = hit * hit;
      const drum = p2 / (h2 + p2 + 1e-12), f0 = k * hz;
      const low = f0 < 140 ? 1 : f0 > 240 ? 0 : (240 - f0) / 100;
      const pl = s.lr[k] ** 2 + s.li[k] ** 2, pr = s.rr[k] ** 2 + s.ri[k] ** 2;
      const same = Math.max(0, 2 * (s.lr[k] * s.rr[k] + s.li[k] * s.ri[k]) / (pl + pr + 1e-12));
      const band = f0 < 160 ? 0 : f0 < 260 ? (f0 - 160) / 100 : f0 > 9000 ? 0.4 : 1;
      const voice = band * (mono ? (f0 > 250 && f0 < 4000 ? 0.75 : 0.35) : same ** 12);
      const rest = 1 - drum, b = rest * low, v = (rest - b) * voice;
      masks[1][k] = drum; masks[2][k] = b; masks[0][k] = v; masks[3][k] = rest - b - v;
    }
    const at = f * H - N + H;
    for (let o = 0; o < 4; o++) {
      const m = masks[o];
      for (let k = 0; k < B; k++) { // inverse of both channels in one go
        const lr = s.lr[k] * m[k], li = s.li[k] * m[k], rr = s.rr[k] * m[k], ri = s.ri[k] * m[k];
        re[k] = lr - ri; im[k] = -(li + rr);
        if (k && k < N / 2) { re[N - k] = lr + ri; im[N - k] = -(rr - li); }
      }
      fft(re, im);
      const [l, r] = out[o];
      for (let i = 0; i < N; i++) { const p = at + i; if (p >= 0 && p < n) { l[p] += re[i] * win[i] * scale; r[p] -= im[i] * win[i] * scale; } }
    }
    if (f % 40 === 0) postMessage({ progress: f / frames });
  }
  postMessage({ parts: Object.fromEntries(names.map((x, i) => [x, out[i]])) }, out.flat().map(x => x.buffer));
};
