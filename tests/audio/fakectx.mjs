// A stand-in AudioContext for node tests (no browser, no sound): it builds the same graph as the real one would, schedules nothing, and
// checks what a real context would refuse: a source started twice, a non-finite parameter value or time, a stop before start.
// It counts nodes by kind so a test can hold a module to a budget. Only the parts the game's audio modules use are here.
export function makeFakeCtx(sampleRate = 22050) {
  const errors = [], count = {};
  let now = 0;
  const bump = (k) => { count[k] = (count[k] || 0) + 1; };
  const chk = (what, ...v) => { for (const x of v) if (typeof x !== 'number' || !Number.isFinite(x)) errors.push(what + ' got ' + x); };
  class Param {
    constructor(v) { this._v = v; this.events = 0; }
    get value() { return this._v; } set value(v) { chk('param.value', v); this._v = v; }
    setValueAtTime(v, t) { chk('setValueAtTime', v, t); this._v = v; this.events++; return this; }
    linearRampToValueAtTime(v, t) { chk('linearRamp', v, t); this._v = v; this.events++; return this; }
    exponentialRampToValueAtTime(v, t) { chk('expRamp', v, t); if (v <= 0) errors.push('expRamp to ' + v); this._v = v; this.events++; return this; }
    setTargetAtTime(v, t, tc) { chk('setTarget', v, t, tc); this._v = v; this.events++; return this; }
    cancelScheduledValues() { return this; }
  }
  class Node {
    constructor(kind) { this.kind = kind; this.outs = []; bump(kind); }
    connect(n) { if (!n) errors.push(this.kind + '.connect(undefined)'); this.outs.push(n); return n; }
    disconnect() { this.outs = []; }
  }
  class Source extends Node {
    constructor(kind) { super(kind); this.started = false; this.stopped = false; this.onended = null; }
    start(t = 0) { chk(this.kind + '.start', t); if (this.started) errors.push(this.kind + ' started twice'); this.started = true; }
    stop(t = 0) { chk(this.kind + '.stop', t); if (!this.started) errors.push(this.kind + ' stopped before start'); this.stopped = true; }
  }
  class Buffer {
    constructor(ch, len, sr) { chk('createBuffer', ch, len, sr); this.numberOfChannels = ch; this.length = len; this.sampleRate = sr; this.duration = len / sr; this.ch = Array.from({ length: ch }, () => new Float32Array(len)); }
    getChannelData(i) { return this.ch[i]; }
    copyToChannel(a, i) { this.ch[i].set(a.subarray(0, this.length)); }
  }
  const ctx = {
    sampleRate, state: 'running', errors, count, destination: new Node('destination'),
    get currentTime() { return now; }, set currentTime(t) { now = t; },
    createGain() { const n = new Node('gain'); n.gain = new Param(1); return n; },
    createBiquadFilter() { const n = new Node('biquad'); n.type = 'lowpass'; n.frequency = new Param(350); n.Q = new Param(1); n.gain = new Param(0); n.detune = new Param(0); return n; },
    createOscillator() { const n = new Source('osc'); n.type = 'sine'; n.frequency = new Param(440); n.detune = new Param(0); return n; },
    createBufferSource() { const n = new Source('buffer'); n.buffer = null; n.loop = false; n.playbackRate = new Param(1); n.detune = new Param(0); return n; },
    createBuffer(ch, len, sr) { return new Buffer(ch, len, sr); },
    createConvolver() { const n = new Node('convolver'); n.buffer = null; return n; },
    createDynamicsCompressor() { const n = new Node('compressor'); for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) n[k] = new Param(0); return n; },
    createStereoPanner() { const n = new Node('panner'); n.pan = new Param(0); return n; },
    decodeAudioData(ab) { return Promise.resolve(new Buffer(1, Math.max(1, (ab.byteLength / 4) | 0), sampleRate)); },
    resume() { return Promise.resolve(); },
  };
  return ctx;
}
