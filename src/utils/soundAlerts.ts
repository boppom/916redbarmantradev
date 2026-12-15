import { StrategyAlert } from '../engine/scannerEngine';

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = 'triangle',
  volume = 0.16
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const t0 = ctx.currentTime + startOffset;

  osc.type = type;
  osc.frequency.setValueAtTime(freq, t0);

  gain.gain.setValueAtTime(0.001, t0);
  gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.001, t0 + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(t0);
  osc.stop(t0 + duration + 0.02);
}

function speakText(text: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.08;
    utter.pitch = 1.0;
    utter.volume = 0.9;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis errors in restricted environments
  }
}

export type SoundCueType = 'CE_ENTRY' | 'PE_ENTRY' | 'SWEEP' | 'TARGET' | 'EXIT' | 'LOCK';

export function playCue(cue: SoundCueType, voiceEnabled: boolean, spokenOverride?: string) {
  const ctx = getAudioContext();
  if (ctx) {
    switch (cue) {
      case 'CE_ENTRY':
        // Bright ascending major triad chime (C5 -> E5 -> G5)
        playTone(ctx, 523.25, 0.0, 0.14, 'triangle', 0.18);
        playTone(ctx, 659.25, 0.12, 0.14, 'triangle', 0.18);
        playTone(ctx, 783.99, 0.24, 0.24, 'triangle', 0.2);
        break;
      case 'PE_ENTRY':
        // Distinct descending minor chime (G4 -> Eb4 -> C4)
        playTone(ctx, 392.0, 0.0, 0.14, 'triangle', 0.18);
        playTone(ctx, 311.13, 0.12, 0.14, 'triangle', 0.18);
        playTone(ctx, 261.63, 0.24, 0.24, 'triangle', 0.2);
        break;
      case 'SWEEP':
        // Urgent dual-pulse sweep reversal alert (A5 -> D6 -> A5 -> D6)
        playTone(ctx, 880.0, 0.0, 0.11, 'sawtooth', 0.11);
        playTone(ctx, 1174.66, 0.12, 0.12, 'sawtooth', 0.12);
        playTone(ctx, 880.0, 0.28, 0.11, 'sawtooth', 0.11);
        playTone(ctx, 1174.66, 0.4, 0.2, 'sawtooth', 0.13);
        break;
      case 'TARGET':
        // Crisp 4-note target payout arpeggio
        playTone(ctx, 659.25, 0.0, 0.1, 'sine', 0.17);
        playTone(ctx, 830.61, 0.09, 0.1, 'sine', 0.17);
        playTone(ctx, 987.77, 0.18, 0.1, 'sine', 0.17);
        playTone(ctx, 1318.51, 0.27, 0.26, 'sine', 0.19);
        break;
      case 'EXIT':
        // Low double warning tone for SL or losing-leg exit
        playTone(ctx, 329.63, 0.0, 0.16, 'sine', 0.18);
        playTone(ctx, 220.0, 0.18, 0.26, 'sine', 0.2);
        break;
      case 'LOCK':
        // Subtle single ping for Red Bar / Strike lock
        playTone(ctx, 880.0, 0.0, 0.12, 'sine', 0.1);
        break;
    }
  }

  if (voiceEnabled && spokenOverride) {
    speakText(spokenOverride);
  }
}

export function playStrategyAlertSound(
  alert: StrategyAlert,
  soundEnabled: boolean,
  voiceEnabled: boolean
) {
  if (!soundEnabled) return;

  if (alert.category === 'SWEEP') {
    const dir = alert.symbol?.endsWith('CE') ? 'Bullish CE flip' : 'Bearish PE flip';
    playCue('SWEEP', voiceEnabled, `Liquidity sweep reversal alert. ${dir} on ${alert.symbol ?? ''}`);
  } else if (alert.category === 'SIGNAL') {
    const isCe = alert.symbol?.endsWith('CE');
    playCue(
      isCe ? 'CE_ENTRY' : 'PE_ENTRY',
      voiceEnabled,
      `${isCe ? 'CE Buy entry' : 'PE Buy entry'} triggered on ${alert.symbol ?? ''}`
    );
  } else if (alert.category === 'TARGET') {
    playCue('TARGET', voiceEnabled, alert.title);
  } else if (alert.category === 'EXIT') {
    playCue('EXIT', voiceEnabled, alert.title);
  } else if (alert.category === 'LOCK' || alert.category === 'STRIKE') {
    playCue('LOCK', voiceEnabled, alert.title);
  }
}
