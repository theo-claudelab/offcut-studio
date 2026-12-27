class Recorder extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(1024); this.n = 0; this.t = 0; }
  process([input]) {
    const a = input[0]; if (!a) return true;
    if (!this.n) this.t = currentTime;
    const b = input[1];
    for (let i = 0; i < a.length; i++) this.buf[this.n + i] = b ? (a[i] + b[i]) / 2 : a[i];
    this.n += a.length;
    if (this.n >= 1024) { this.port.postMessage({ time: this.t, samples: this.buf }, [this.buf.buffer]); this.buf = new Float32Array(1024); this.n = 0; }
    return true;
  }
}
registerProcessor('recorder', Recorder);
