import tuning from "./effects.json";
import type { Reward } from "./rewards";

export class GameAudio {
  private ctx?: AudioContext;
  private master?: GainNode;
  private noise?: AudioBuffer;
  private playing = new Set<AudioScheduledSourceNode>();
  private last = new Map<Reward, number>();

  unlock(muted: boolean) {
    if (muted) return;
    if (!this.ctx) {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
    }
    this.master!.gain.value = 1;
    if (this.ctx.state !== "running") void this.ctx.resume().catch(() => {});
  }

  mute() {
    if (this.master) this.master.gain.value = 0;
    for (const voice of this.playing) voice.stop();
    this.last.clear();
  }

  private envelope(source: AudioScheduledSourceNode, output: AudioNode, at: number, length: number, volume: number) {
    const gain = this.ctx!.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.009);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    output.connect(gain); gain.connect(this.master!);
    this.playing.add(source);
    source.onended = () => {
      this.playing.delete(source); source.disconnect(); output.disconnect(); gain.disconnect();
    };
    source.start(at); source.stop(at + length);
  }

  private tone(at: number, hz: number, endHz: number, length: number, volume: number, wave: OscillatorType) {
    const osc = this.ctx!.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(hz, at);
    osc.frequency.exponentialRampToValueAtTime(endHz, at + length);
    this.envelope(osc, osc, at, length, volume);
  }

  pickup(urgent: boolean) {
    if (!this.ctx || !this.master?.gain.value) return;
    const at = this.ctx.currentTime;
    this.tone(at, 740, urgent ? 1320 : 740, urgent ? 0.32 : 0.15, 0.06, "sine");
  }

  reward(kind: Reward) {
    if (!this.ctx || !this.master?.gain.value) return;
    const at = this.ctx.currentTime;
    if (at - (this.last.get(kind) ?? -1) < 0.18) return;
    this.last.set(kind, at);
    const volume = tuning[kind].volume;
    if (kind === "fireworks") {
      if (!this.noise) {
        this.noise = this.ctx.createBuffer(1, Math.ceil(this.ctx.sampleRate * 0.5), this.ctx.sampleRate);
        const samples = this.noise.getChannelData(0);
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      }
      for (const offset of [0, 0.19, 0.38]) {
        const boom = this.ctx.createBufferSource();
        boom.buffer = this.noise;
        const filter = this.ctx.createBiquadFilter();
        filter.type = "lowpass";
        filter.frequency.setValueAtTime(2100, at + offset);
        filter.frequency.exponentialRampToValueAtTime(180, at + offset + 0.42);
        boom.connect(filter);
        this.envelope(boom, filter, at + offset, 0.44, volume);
        this.tone(at + offset, 130, 48, 0.30, volume * 0.8, "sine");
      }
      return;
    }
    const chord = kind === "coins" ? [1046, 1318, 1760] : [523, 659, 784, 1046];
    chord.forEach((hz, i) => {
      const onset = at + i * (kind === "coins" ? 0.072 : 0.048);
      this.tone(onset, hz, hz, 0.29, volume, kind === "coins" ? "sine" : "triangle");
      this.tone(onset, hz * 2, hz * 2, 0.13, volume * 0.24, "sine");
    });
  }
}
