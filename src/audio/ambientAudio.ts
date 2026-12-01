import { WeatherMode } from '../types/terrarium';

export class AmbientTerrariumAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private enabled = false;

  public setEnabled(enable: boolean) {
    this.enabled = enable;
    if (enable && !this.ctx) {
      this.init();
    }
    if (!this.ctx || !this.masterGain) return;

    if (enable) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      this.masterGain.gain.setTargetAtTime(0.22, this.ctx.currentTime, 0.35);
    } else {
      this.masterGain.gain.setTargetAtTime(0.0, this.ctx.currentTime, 0.25);
    }
  }

  private init() {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0;
    this.masterGain.connect(ctx.destination);

    // 2-second pink-ish noise buffer
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.12) * 0.45;
    }

    // Rain band-pass noise
    const rainSource = ctx.createBufferSource();
    rainSource.buffer = buffer;
    rainSource.loop = true;

    this.rainFilter = ctx.createBiquadFilter();
    this.rainFilter.type = 'bandpass';
    this.rainFilter.frequency.value = 1600;
    this.rainFilter.Q.value = 0.7;

    this.rainGain = ctx.createGain();
    this.rainGain.gain.value = 0.04;

    rainSource.connect(this.rainFilter);
    this.rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    rainSource.start();

    // Soft wind low-pass noise
    const windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;

    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 340;

    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0.14;

    windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.masterGain);
    windSource.start();
  }

  public update(weather: WeatherMode, ventOpen: boolean) {
    if (!this.enabled || !this.ctx || !this.rainGain || !this.windGain || !this.rainFilter || !this.windFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    const muffling = ventOpen ? 1.0 : 0.58; // closed glass gently muffles rain!

    if (weather === 'clear') {
      this.rainGain.gain.setTargetAtTime(0.0, now, 0.5);
      this.windGain.gain.setTargetAtTime(0.08 * muffling, now, 0.5);
      this.windFilter.frequency.setTargetAtTime(260, now, 0.5);
    } else if (weather === 'mist') {
      this.rainGain.gain.setTargetAtTime(0.03 * muffling, now, 0.5);
      this.windGain.gain.setTargetAtTime(0.14 * muffling, now, 0.5);
      this.windFilter.frequency.setTargetAtTime(320, now, 0.5);
    } else if (weather === 'rain') {
      this.rainGain.gain.setTargetAtTime(0.28 * muffling, now, 0.4);
      this.rainFilter.frequency.setTargetAtTime(ventOpen ? 2100 : 1200, now, 0.4);
      this.windGain.gain.setTargetAtTime(0.18 * muffling, now, 0.4);
    } else {
      this.rainGain.gain.setTargetAtTime(0.45 * muffling, now, 0.3);
      this.rainFilter.frequency.setTargetAtTime(ventOpen ? 2400 : 1400, now, 0.3);
      this.windGain.gain.setTargetAtTime(0.32 * muffling, now, 0.3);
      this.windFilter.frequency.setTargetAtTime(480, now, 0.3);
    }
  }

  public dispose() {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
