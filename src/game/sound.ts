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

  play(kind: 'shot' | 'blast' | 'jump' | 'bounce' | 'select' | 'land' | 'tick' | 'splash'): void {
    const context = this.context;
    if (this.muted || !context || context.state !== 'running') return;
    const time = context.currentTime;
    const gain = context.createGain();
    gain.connect(context.destination);

    if (kind === 'blast') {
      const duration = 0.32;
      const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * duration), context.sampleRate);
      const samples = buffer.getChannelData(0);
      for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;

      const noise = context.createBufferSource();
      noise.buffer = buffer;
      const filter = context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1900, time);
      filter.frequency.exponentialRampToValueAtTime(85, time + duration);
      gain.gain.setValueAtTime(0.35, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
      noise.connect(filter).connect(gain);
      noise.start(time);
      return;
    }

    const [start, end, duration] = {
      tick: [840,590,.055], land: [110,44,.16], splash: [270,57,.29],
      shot: [250, 58, 0.13],
      jump: [115, 370, 0.15],
      bounce: [330, 170, 0.12],
      select: [540, 720, 0.065],
    }[kind];
    const oscillator = context.createOscillator();
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(start, time);
    oscillator.frequency.exponentialRampToValueAtTime(end, time + duration);
    gain.gain.setValueAtTime(kind === 'shot' ? 0.15 : 0.075, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
    oscillator.connect(gain);
    oscillator.start(time);
    oscillator.stop(time + duration);
  }
}
