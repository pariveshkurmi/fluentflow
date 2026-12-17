/**
 * Web Audio utilities for FluentFlow:
 * - Gentle metronome click synth (40-90 BPM)
 * - Soft ambient cafe noise generator for stress conditioning
 * - Live microphone RMS + onset attack analyser + MediaRecorder
 */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext {
  if (!sharedCtx) {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    sharedCtx = new Ctx();
  }
  if (sharedCtx.state === 'suspended') {
    void sharedCtx.resume();
  }
  return sharedCtx;
}

export function playMetronomeTick(accent = false): void {
  const ctx = getAudioContext();
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = 'triangle';
  osc.frequency.setValueAtTime(accent ? 660 : 480, now);
  osc.frequency.exponentialRampToValueAtTime(accent ? 330 : 240, now + 0.045);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(accent ? 0.16 : 0.1, now + 0.005);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);

  osc.connect(gain);
  gain.connect(ctx.destination);

  osc.start(now);
  osc.stop(now + 0.06);
}

export function playCueChime(type: 'inhale' | 'exhale' | 'ring'): void {
  const ctx = getAudioContext();
  const now = ctx.currentTime;

  if (type === 'ring') {
    // Soft two-tone phone ring simulation
    [440, 480].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.05, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.56);
    });
    return;
  }

  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(type === 'inhale' ? 320 : 260, now);
  osc.frequency.linearRampToValueAtTime(type === 'inhale' ? 390 : 210, now + 0.25);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.045, now + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.32);
}

/**
 * Generates warm, filtered pink-like noise to simulate background cafe ambience.
 */
export class CafeNoiseEngine {
  private source: AudioBufferSourceNode | null = null;
  private gainNode: GainNode | null = null;

  start(volume = 0.06): void {
    if (this.source) return;
    const ctx = getAudioContext();
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Simple pink-ish noise filter
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.08;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 650;
    filter.Q.value = 0.7;

    const gain = ctx.createGain();
    gain.gain.value = volume;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    source.start();

    this.source = source;
    this.gainNode = gain;
  }

  stop(): void {
    if (this.source) {
      try {
        this.source.stop();
        this.source.disconnect();
      } catch {
        // Ignore already stopped source
      }
      this.source = null;
    }
    if (this.gainNode) {
      this.gainNode.disconnect();
      this.gainNode = null;
    }
  }
}

export interface OnsetSample {
  rms: number; // 0..1 normalized loudness
  offsetMs: number;
  isHardHit: boolean;
  isSmoothStart: boolean;
  freezeDetected?: {
    offsetMs: number;
    durationMs: number;
  };
}

/**
 * Streams live microphone amplitude, onset smoothness, and mid-sentence freezes while recording.
 */
export class MicMonitor {
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private rafId: number | null = null;
  private prevRms = 0;
  private wasSilent = true;
  private startTime = 0;
  private hasSpokenAtLeastOnce = false;
  private silenceStartTime: number | null = null;

  async start(
    onSample: (sample: OnsetSample) => void,
    enableRecording = true
  ): Promise<void> {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: false,
      },
    });
    this.stream = stream;

    const ctx = getAudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.65;

    const source = ctx.createMediaStreamSource(stream);
    source.connect(analyser);

    this.analyser = analyser;
    this.sourceNode = source;
    this.prevRms = 0;
    this.wasSilent = true;
    this.startTime = Date.now();
    this.hasSpokenAtLeastOnce = false;
    this.silenceStartTime = null;

    if (enableRecording && typeof MediaRecorder !== 'undefined') {
      this.chunks = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) this.chunks.push(e.data);
      };
      recorder.start(250);
      this.recorder = recorder;
    }

    const buffer = new Float32Array(analyser.fftSize);
    const loop = () => {
      if (!this.analyser) return;
      this.analyser.getFloatTimeDomainData(buffer);

      let sum = 0;
      for (let i = 0; i < buffer.length; i++) {
        sum += buffer[i] * buffer[i];
      }
      const rawRms = Math.sqrt(sum / buffer.length);
      const rms = Math.min(1, rawRms * 4.2);

      const now = Date.now();
      const offsetMs = now - this.startTime;
      const delta = rms - this.prevRms;

      // Detect an abrupt glottal spike coming out of silence
      const isHardHit = this.wasSilent && delta > 0.22 && rms > 0.28;
      const isSmoothStart =
        this.wasSilent && rms > 0.05 && rms <= 0.22 && delta > 0.01 && delta <= 0.14;

      let freezeDetected: OnsetSample['freezeDetected'];

      if (rms < 0.035) {
        if (this.hasSpokenAtLeastOnce && this.silenceStartTime === null) {
          this.silenceStartTime = now;
        }
        this.wasSilent = true;
      } else if (rms > 0.085) {
        if (this.hasSpokenAtLeastOnce && this.silenceStartTime !== null) {
          const gapMs = now - this.silenceStartTime;
          // Mid-sentence silent block: 650ms to 4500ms pause followed by speech resumption
          if (gapMs >= 650 && gapMs <= 4500) {
            freezeDetected = {
              offsetMs: this.silenceStartTime - this.startTime,
              durationMs: gapMs,
            };
          }
        }
        this.silenceStartTime = null;
        this.hasSpokenAtLeastOnce = true;
        this.wasSilent = false;
      }
      this.prevRms = rms;

      onSample({ rms, offsetMs, isHardHit, isSmoothStart, freezeDetected });
      this.rafId = requestAnimationFrame(loop);
    };

    this.rafId = requestAnimationFrame(loop);
  }

  async stop(): Promise<Blob | null> {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    let recordedBlob: Blob | null = null;
    if (this.recorder && this.recorder.state !== 'inactive') {
      recordedBlob = await new Promise<Blob | null>((resolve) => {
        if (!this.recorder) {
          resolve(null);
          return;
        }
        this.recorder.onstop = () => {
          resolve(this.chunks.length > 0 ? new Blob(this.chunks, { type: this.recorder?.mimeType || 'audio/webm' }) : null);
        };
        this.recorder.stop();
      });
    }
    this.recorder = null;
    this.chunks = [];

    if (this.sourceNode) {
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
    this.analyser = null;

    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }

    return recordedBlob;
  }
}

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((e: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getSpeechRecognitionCtor() !== null;
}

/**
 * Optional browser speech-to-text tagger used in Free-Speak mode to label
 * spoken words next to detected freezes and hard pushes.
 */
export class SpeechTagListener {
  private recognition: BrowserSpeechRecognition | null = null;
  private active = false;
  private startTime = 0;

  start(
    onTranscriptUpdate: (fullText: string, latestWord: string, offsetMs: number) => void,
    onError?: (reason: string) => void
  ): boolean {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return false;

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-IN';
    this.startTime = Date.now();
    this.active = true;

    rec.onresult = (event) => {
      const parts: string[] = [];
      for (let i = 0; i < event.results.length; i++) {
        parts.push(event.results[i][0].transcript);
      }
      const fullText = parts.join(' ').trim();
      const words = fullText.split(/\s+/).filter(Boolean);
      const latestWord = words[words.length - 1] || '';
      onTranscriptUpdate(fullText, latestWord, Date.now() - this.startTime);
    };

    rec.onerror = (e) => {
      if (e.error !== 'no-speech' && e.error !== 'aborted') {
        onError?.(e.error);
      }
    };

    rec.onend = () => {
      // Auto-restart if still active (Chrome stops continuous recognition periodically)
      if (this.active) {
        try {
          rec.start();
        } catch {
          // Ignore restart race
        }
      }
    };

    rec.start();
    this.recognition = rec;
    return true;
  }

  stop(): void {
    this.active = false;
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // Ignore already stopped
      }
      this.recognition = null;
    }
  }
}

export function isSpeechSynthesisSupported(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window;
}

export function stopSpeaking(): void {
  if (!isSpeechSynthesisSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore speechSynthesis cleanup errors
  }
}

export function speakAsParticipant(
  text: string,
  options?: { pitch?: number; rate?: number; onEnd?: () => void }
): void {
  if (!isSpeechSynthesisSupported()) {
    options?.onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-IN';
    utter.pitch = options?.pitch ?? 1.0;
    utter.rate = options?.rate ?? 1.02;
    utter.onend = () => options?.onEnd?.();
    utter.onerror = () => options?.onEnd?.();
    window.speechSynthesis.speak(utter);
  } catch {
    options?.onEnd?.();
  }
}
