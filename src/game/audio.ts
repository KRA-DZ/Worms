import type { CharacterId } from './characters';

const VOICE_PITCH: Record<CharacterId, number> = {
  B1: 1.18, D2: .86, D3: 1.42, E2: .72, E3: 1.03, F1: 1.28, F3: .61,
};

type Cue = 'shot' | 'blast' | 'jump' | 'backflip' | 'bounce' | 'select' |
  'land' | 'tick' | 'mine-beep' | 'splash' | 'sudden-death';

export class Sound {
  muted = false;
  private context?: AudioContext;

  unlock(): void {
    if (this.muted || !window.AudioContext) return;
    this.context ??= new AudioContext();
    if (this.context.state === 'suspended') void this.context.resume().catch(() => undefined);
  }

  suspend(): void {
    if (this.context?.state === 'running') void this.context.suspend().catch(() => undefined);
  }

  voice(skin: CharacterId, hurt: boolean): void {
    const pitch = VOICE_PITCH[skin];
    const notes = hurt ? [490, 260] : [295, 430, 365];
    notes.forEach((note, i) => this.tone(note * pitch, note * pitch * (hurt ? .64 : 1.16),
      .075, 'square', .045, i * .06));
  }

  play(kind: Cue): void {
    switch (kind) {
      case 'blast':
        this.noise(.38, 1900, 85, .34);
        this.tone(88, 30, .32, 'sine', .24);
        break;
      case 'splash':
        this.noise(.32, 2600, 280, .22);
        this.tone(190, 53, .25, 'sine', .09);
        break;
      case 'jump':
      case 'backflip':
        this.noise(.16, 480, 1500, .055);
        this.tone(kind === 'backflip' ? 350 : 115, kind === 'backflip' ? 145 : 390, .16, 'triangle', .08);
        break;
      case 'bounce':
        this.tone(970, 770, .095, 'triangle', .09);
        this.tone(1710, 1310, .055, 'sine', .045);
        break;
      case 'mine-beep':
        this.tone(1480, 1200, .085, 'square', .06);
        break;
      case 'sudden-death':
        for (let i = 0; i < 3; i++) this.tone(380, 230, .19, 'triangle', .12, i * .24);
        break;
      default: {
        const [start, end, duration] = {
          tick: [840, 590, .055], land: [110, 44, .16],
          shot: [250, 58, .13], select: [540, 720, .065],
        }[kind];
        this.tone(start, end, duration, 'triangle', kind === 'shot' ? .15 : .075);
      }
    }
  }

  private tone(start: number, end: number, duration: number, type: OscillatorType, volume: number, delay = 0): void {
    const context = this.context;
    if (this.muted || !context || context.state !== 'running') return;
    const time = context.currentTime + delay;
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(start, time);
    oscillator.frequency.exponentialRampToValueAtTime(end, time + duration);
    const gain = context.createGain();
    gain.gain.setValueAtTime(.001, time);
    gain.gain.linearRampToValueAtTime(volume, time + .008);
    gain.gain.exponentialRampToValueAtTime(.001, time + duration);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(time);
    oscillator.stop(time + duration);
    oscillator.onended = () => { oscillator.disconnect(); gain.disconnect(); };
  }

  private noise(duration: number, start: number, end: number, volume: number): void {
    const context = this.context;
    if (this.muted || !context || context.state !== 'running') return;
    const time = context.currentTime;
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(start, time);
    filter.frequency.exponentialRampToValueAtTime(end, time + duration);
    const gain = context.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(.001, time + duration);
    source.connect(filter).connect(gain).connect(context.destination);
    source.start(time);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
  }
}
