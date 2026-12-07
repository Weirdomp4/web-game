/* Синтезированные звуки, «анималез» и фоновая музыка (город, Nook 'n' Go, 3 мелодии радио в доме). */
import type { RadioTrack } from './types';

export type Sfx =
  | 'step' | 'step_stone' | 'skid' | 'shake' | 'thud' | 'pickup' | 'pull' | 'pop'
  | 'ui_open' | 'ui_close' | 'ui_move' | 'bells' | 'eat' | 'drop' | 'error'
  | 'gift' | 'scroll' | 'choice' | 'dig' | 'bury' | 'splash' | 'bite' | 'catch'
  | 'door' | 'unwrap' | 'mail' | 'board' | 'light' | 'gyroid' | 'swing';

type Opts = { f: number; f2?: number; type?: OscillatorType; dur: number; gain: number; when?: number; attack?: number };
export type BgmMode = 'town' | 'nook' | 'home_off' | 'waltz' | 'imperial' | 'bossa';

const midi = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

const TRACKS: Record<Exclude<BgmMode, 'home_off'>, { bpm: number; mel: number[]; chords: number[][] }> = {
  town: {
    bpm: 96,
    mel: [72, 76, 79, 81, 79, 76, 74, 72, 69, 71, 74, 79, 76, 79, 84, 83, 81, 79, 77, 76, 74, 72, 0, 0, 69, 72, 76, 74, 76, 77, 81, 79, 77, 76, 74, 72, 67, 71, 74, 72, 74, 76, 79, 76, 74, 72, 0, 0],
    chords: [[48, 60, 64], [48, 60, 64], [45, 57, 60], [43, 55, 59], [48, 60, 64], [43, 55, 59], [43, 55, 59], [48, 60, 64], [45, 57, 60], [50, 62, 65], [43, 55, 59], [48, 60, 64], [43, 55, 59], [48, 60, 64], [43, 55, 59], [48, 60, 64]],
  },
  nook: {
    bpm: 132,
    mel: [76, 0, 79, 81, 0, 79, 76, 72, 74, 0, 77, 79, 0, 77, 74, 71, 72, 76, 79, 84, 83, 81, 79, 76, 74, 76, 77, 74, 72, 0, 0, 0],
    chords: [[48, 60, 64], [48, 60, 64], [53, 65, 69], [55, 67, 71], [48, 60, 64], [45, 57, 60], [50, 62, 65], [55, 67, 71]],
  },
  waltz: {
    bpm: 108,
    mel: [79, 76, 72, 74, 77, 81, 79, 76, 72, 71, 74, 79, 81, 79, 77, 76, 74, 72, 74, 0, 0, 72, 0, 0],
    chords: [[48, 60, 64], [50, 62, 65], [48, 60, 64], [43, 55, 59], [45, 57, 60], [48, 60, 64], [55, 67, 71], [48, 60, 64]],
  },
  imperial: {
    bpm: 118,
    // Пентатоника в духе Imperial K.K. (как на кадре радио из видео!)
    mel: [69, 72, 74, 76, 79, 76, 74, 72, 69, 0, 76, 79, 81, 79, 76, 74, 72, 74, 76, 72, 69, 67, 69, 0],
    chords: [[45, 57, 60], [50, 62, 67], [45, 57, 60], [43, 55, 59], [48, 60, 64], [50, 62, 67], [43, 55, 59], [45, 57, 60]],
  },
  bossa: {
    bpm: 102,
    mel: [74, 0, 77, 81, 80, 77, 74, 0, 76, 0, 79, 83, 81, 79, 76, 0, 77, 76, 74, 72, 74, 0, 79, 0],
    chords: [[50, 62, 65], [50, 60, 65], [48, 60, 64], [45, 57, 60], [50, 62, 65], [43, 55, 59], [48, 60, 64], [48, 59, 64]],
  },
};

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private sfx: GainNode | null = null;
  private bgm: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private muted = false;
  private mode: BgmMode = 'town';
  private timer: number | null = null;
  private nextStep = 0;
  private step = 0;
  // Дождь: зацикленный шум + редкие «капли» по крышам
  private rainGain: GainNode | null = null;
  private rainSrc: AudioBufferSourceNode | null = null;
  private rainFilt: BiquadFilterNode | null = null;
  private rainTimer: number | null = null;
  private rainMuffled = false;

  private rainLevel() { return this.rainMuffled ? 0.055 : 0.13; }

  /** Вкл/выкл фоновый шум дождя (плавные фейды, как в AC:GC) */
  setRain(on: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.master || !this.noiseBuf) return;
    this.resume();
    if (on && !this.rainGain) {
      const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 320;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = this.rainMuffled ? 620 : 1500; lp.Q.value = 0.35;
      const g = ctx.createGain(); g.gain.value = 0.0001;
      src.connect(hp).connect(lp).connect(g).connect(this.master);
      src.start();
      g.gain.setTargetAtTime(this.rainLevel(), ctx.currentTime, 1.4);
      this.rainGain = g; this.rainSrc = src; this.rainFilt = lp;
      this.rainTimer = window.setInterval(() => this.plip(), 190);
    } else if (!on && this.rainGain && this.rainSrc) {
      const g = this.rainGain, src = this.rainSrc;
      g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.7);
      window.setTimeout(() => { try { src.stop(); } catch { /* уже остановлен */ } }, 3200);
      if (this.rainTimer !== null) { window.clearInterval(this.rainTimer); this.rainTimer = null; }
      this.rainGain = null; this.rainSrc = null; this.rainFilt = null;
    }
  }

  /** Внутри дома/магазина дождь приглушается и «бубнит» ниже */
  setRainMuffle(m: boolean) {
    if (this.rainMuffled === m) return;
    this.rainMuffled = m;
    const ctx = this.ctx;
    if (ctx && this.rainGain && this.rainFilt) {
      this.rainFilt.frequency.setTargetAtTime(m ? 620 : 1500, ctx.currentTime, 0.8);
      this.rainGain.gain.setTargetAtTime(this.rainLevel(), ctx.currentTime, 0.9);
    }
  }

  isRaining() { return this.rainGain !== null; }

  private plip() {
    if (!this.ctx || Math.random() < 0.62) return;
    const f = this.rainMuffled ? 700 + Math.random() * 500 : 1700 + Math.random() * 1600;
    this.tone({ f, f2: f * 0.55, dur: 0.045, gain: this.rainMuffled ? 0.012 : 0.026 });
  }

  init() {
    if (this.ctx) { this.resume(); return; }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.master.connect(ctx.destination);
      this.sfx = ctx.createGain(); this.sfx.gain.value = 0.85; this.sfx.connect(this.master);
      this.bgm = ctx.createGain(); this.bgm.gain.value = 0.36; this.bgm.connect(this.master);
      const len = ctx.sampleRate * 2;
      this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } catch { this.ctx = null; }
  }

  resume() { if (this.ctx && this.ctx.state === 'suspended') void this.ctx.resume(); }

  setMuted(m: boolean) {
    this.muted = m;
    if (this.master && this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.03);
  }

  setBgmMode(mode: BgmMode) {
    if (this.mode === mode) return;
    this.mode = mode;
    this.step = 0;
    if (this.ctx) this.nextStep = this.ctx.currentTime + 0.1;
  }

  setHomeTrack(track: RadioTrack) {
    this.setBgmMode(track === 'off' ? 'home_off' : track);
  }

  private tone(o: Opts, dest?: AudioNode) {
    const ctx = this.ctx; if (!ctx || !this.sfx) return;
    const t = ctx.currentTime + (o.when ?? 0);
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f, t);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2), t + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(o.gain, t + (o.attack ?? 0.008));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g).connect(dest ?? this.sfx);
    osc.start(t); osc.stop(t + o.dur + 0.05);
  }

  private noise(o: { dur: number; gain: number; type: BiquadFilterType; f: number; f2?: number; q?: number; when?: number }) {
    const ctx = this.ctx; if (!ctx || !this.sfx || !this.noiseBuf) return;
    const t = ctx.currentTime + (o.when ?? 0);
    const src = ctx.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
    const filt = ctx.createBiquadFilter(); filt.type = o.type; filt.Q.value = o.q ?? 1;
    filt.frequency.setValueAtTime(o.f, t);
    if (o.f2) filt.frequency.exponentialRampToValueAtTime(o.f2, t + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(o.gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(filt).connect(g).connect(this.sfx);
    src.start(t); src.stop(t + o.dur + 0.05);
  }

  play(name: Sfx) {
    if (!this.ctx) return;
    this.resume();
    switch (name) {
      case 'step': this.noise({ dur: 0.06, gain: 0.11, type: 'bandpass', f: 820 + Math.random() * 140, q: 0.8 }); break;
      case 'step_stone': this.tone({ f: 220 + Math.random() * 30, f2: 120, dur: 0.05, gain: 0.12, type: 'triangle' }); this.noise({ dur: 0.03, gain: 0.07, type: 'highpass', f: 1500 }); break;
      case 'skid': this.noise({ dur: 0.18, gain: 0.18, type: 'bandpass', f: 1400, f2: 650, q: 0.7 }); break;
      case 'shake': this.noise({ dur: 0.42, gain: 0.28, type: 'bandpass', f: 2200, f2: 700, q: 0.5 }); this.noise({ dur: 0.32, gain: 0.2, type: 'bandpass', f: 1500, f2: 500, q: 0.6, when: 0.16 }); break;
      case 'thud': this.tone({ f: 150, f2: 60, dur: 0.14, gain: 0.35 }); this.noise({ dur: 0.05, gain: 0.1, type: 'lowpass', f: 800 }); break;
      case 'pickup': this.tone({ f: 740, f2: 1480, dur: 0.09, gain: 0.16 }); this.tone({ f: 1976, dur: 0.16, gain: 0.11, type: 'triangle', when: 0.07 }); break;
      case 'pull': this.noise({ dur: 0.12, gain: 0.22, type: 'highpass', f: 1400 }); break;
      case 'pop': this.tone({ f: 380, f2: 980, dur: 0.11, gain: 0.22, type: 'triangle' }); break;
      case 'ui_open': this.tone({ f: 587, f2: 880, dur: 0.08, gain: 0.1, type: 'triangle' }); break;
      case 'ui_close': this.tone({ f: 880, f2: 587, dur: 0.08, gain: 0.1, type: 'triangle' }); break;
      case 'ui_move': this.tone({ f: 920, dur: 0.04, gain: 0.06, type: 'triangle' }); break;
      case 'bells': [1568, 2093, 2637, 3136].forEach((f, i) => this.tone({ f, dur: 0.28, gain: 0.09, when: i * 0.055 })); break;
      case 'eat': this.noise({ dur: 0.09, gain: 0.22, type: 'lowpass', f: 1600 }); this.noise({ dur: 0.09, gain: 0.2, type: 'lowpass', f: 1400, when: 0.18 }); break;
      case 'drop': this.tone({ f: 320, f2: 140, dur: 0.13, gain: 0.2 }); this.noise({ dur: 0.06, gain: 0.1, type: 'lowpass', f: 900, when: 0.05 }); break;
      case 'error': this.tone({ f: 220, f2: 165, dur: 0.18, gain: 0.14, type: 'triangle' }); break;
      case 'gift': [72, 76, 79, 84].forEach((m, i) => this.tone({ f: midi(m + 12), dur: 0.35, gain: 0.12, when: i * 0.085 })); break;
      case 'scroll': this.noise({ dur: 0.45, gain: 0.06, type: 'lowpass', f: 550 }); break;
      case 'choice': this.tone({ f: 1046, f2: 1318, dur: 0.07, gain: 0.09, type: 'triangle' }); break;
      case 'dig': this.tone({ f: 180, f2: 75, dur: 0.12, gain: 0.28, type: 'triangle' }); this.noise({ dur: 0.18, gain: 0.22, type: 'bandpass', f: 750, f2: 320, when: 0.06 }); break;
      case 'bury': this.noise({ dur: 0.16, gain: 0.18, type: 'lowpass', f: 1100 }); this.tone({ f: 320, f2: 480, dur: 0.12, gain: 0.14, type: 'triangle', when: 0.12 }); break;
      case 'splash': this.noise({ dur: 0.22, gain: 0.18, type: 'bandpass', f: 1600, f2: 600, q: 0.6 }); this.tone({ f: 540, f2: 260, dur: 0.09, gain: 0.14 }); break;
      case 'bite': this.tone({ f: 310, f2: 130, dur: 0.12, gain: 0.32 }); this.noise({ dur: 0.16, gain: 0.26, type: 'bandpass', f: 1200, f2: 450 }); break;
      case 'catch': [65, 69, 72, 77, 81].forEach((m, i) => this.tone({ f: midi(m + 12), dur: 0.3, gain: 0.12, type: 'triangle', when: i * 0.065 })); break;
      case 'door': this.tone({ f: 280, f2: 420, dur: 0.14, gain: 0.15, type: 'triangle' }); this.tone({ f: 180, f2: 110, dur: 0.12, gain: 0.14, when: 0.18 }); break;
      case 'unwrap': this.noise({ dur: 0.14, gain: 0.18, type: 'highpass', f: 1800 }); [72, 79, 84].forEach((m, i) => this.tone({ f: midi(m + 12), dur: 0.22, gain: 0.1, when: 0.08 + i * 0.06 })); break;
      case 'mail': this.tone({ f: 523, f2: 784, dur: 0.1, gain: 0.12, type: 'triangle' }); this.noise({ dur: 0.08, gain: 0.08, type: 'highpass', f: 1600, when: 0.06 }); break;
      case 'board': this.noise({ dur: 0.09, gain: 0.14, type: 'highpass', f: 1700 }); this.tone({ f: 680, dur: 0.05, gain: 0.07 }); break;
      case 'light': this.tone({ f: 1200, f2: 600, dur: 0.04, gain: 0.15, type: 'square' }); break;
      case 'gyroid': this.tone({ f: 260 + Math.random() * 140, f2: 180 + Math.random() * 120, dur: 0.14, gain: 0.14, type: 'triangle' }); break;
      case 'swing': this.noise({ dur: 0.11, gain: 0.16, type: 'bandpass', f: 900, f2: 2200, q: 0.8 }); break;
    }
  }

  voice(base: number) {
    if (!this.ctx) return;
    const f = base * (0.86 + Math.random() * 0.36);
    this.tone({ f, f2: f * 0.78, dur: 0.075, gain: 0.1, type: 'triangle' });
  }

  startBgm() {
    if (!this.ctx || this.timer !== null) return;
    this.nextStep = this.ctx.currentTime + 0.15;
    this.step = 0;
    this.timer = window.setInterval(() => this.schedule(), 80);
  }

  stopBgm() {
    if (this.timer !== null) { window.clearInterval(this.timer); this.timer = null; }
  }

  private schedule() {
    const ctx = this.ctx; if (!ctx || !this.bgm) return;
    const bgm: AudioNode = this.bgm;
    if (this.mode === 'home_off') {
      this.nextStep = ctx.currentTime + 0.2;
      return;
    }
    const tr = TRACKS[this.mode];
    const beatDur = 60 / tr.bpm;
    while (this.nextStep < ctx.currentTime + 0.3) {
      const when = this.nextStep - ctx.currentTime;
      const s = this.step;
      const beat = s % 3;
      const bar = Math.floor(s / 3) % tr.chords.length;
      const chord = tr.chords[bar];
      if (beat === 0) this.tone({ f: midi(chord[0]), dur: beatDur * 2.1, gain: 0.09, type: 'triangle', when, attack: 0.02 }, bgm);
      if (beat === 1) chord.slice(1).forEach((m) => this.tone({ f: midi(m), dur: beatDur * 1.4, gain: 0.032, when, attack: 0.04 }, bgm));
      if (beat === 2) chord.slice(1).forEach((m) => this.tone({ f: midi(m + 2), dur: beatDur * 1.1, gain: 0.028, when, attack: 0.04 }, bgm));
      const mel = tr.mel[s % tr.mel.length];
      if (mel) {
        const type: OscillatorType = this.mode === 'imperial' ? 'triangle' : 'sine';
        this.tone({ f: midi(mel + (this.mode === 'nook' ? 0 : 12)), dur: beatDur * 1.2, gain: 0.068, type, when, attack: 0.01 }, bgm);
      }
      this.step++;
      this.nextStep += beatDur;
    }
  }
}

export const audio = new AudioEngine();
