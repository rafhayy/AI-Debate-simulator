/**
 * Manual PCM16 little-endian audio encoding/decoding and gapless 24kHz playback
 * for the Gemini Live API (16kHz input, 24kHz output).
 */

export const LIVE_INPUT_SAMPLE_RATE = 16000;
export const LIVE_OUTPUT_SAMPLE_RATE = 24000;

/**
 * Downsamples Float32 audio from sourceSampleRate to targetSampleRate using
 * linear averaging to avoid aliasing when browsers lock AudioContext to 44.1/48kHz.
 */
export function downsampleFloat32(
  buffer: Float32Array,
  sourceSampleRate: number,
  targetSampleRate: number
): Float32Array {
  if (sourceSampleRate === targetSampleRate || targetSampleRate > sourceSampleRate) {
    return buffer;
  }
  const ratio = sourceSampleRate / targetSampleRate;
  const outputLength = Math.floor(buffer.length / ratio);
  const result = new Float32Array(outputLength);

  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i += 1) {
      accum += buffer[i];
      count += 1;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult += 1;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

/**
 * Converts a Float32 PCM buffer (-1..1) into raw 16-bit signed little-endian PCM base64.
 */
export function float32ToPcm16Base64(input: Float32Array, sourceSampleRate: number): string {
  const resampled = downsampleFloat32(input, sourceSampleRate, LIVE_INPUT_SAMPLE_RATE);
  const buffer = new ArrayBuffer(resampled.length * 2);
  const view = new DataView(buffer);

  for (let i = 0; i < resampled.length; i += 1) {
    const sample = Math.max(-1, Math.min(1, resampled[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

/**
 * Computes real RMS amplitude (0..1) of a Float32 microphone frame.
 */
export function computeRmsLevel(input: Float32Array): number {
  if (input.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < input.length; i += 1) {
    sum += input[i] * input[i];
  }
  const rms = Math.sqrt(sum / input.length);
  return Math.min(1, rms * 3.8);
}

/**
 * Decodes raw 24kHz 16-bit signed little-endian PCM base64 into an AudioBuffer.
 */
export function pcm16Base64ToAudioBuffer(
  audioCtx: AudioContext,
  base64: string,
  sampleRate = LIVE_OUTPUT_SAMPLE_RATE
): AudioBuffer {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }

  const frameCount = Math.floor(bytes.byteLength / 2);
  const audioBuffer = audioCtx.createBuffer(1, frameCount, sampleRate);
  const channelData = audioBuffer.getChannelData(0);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  for (let i = 0; i < frameCount; i += 1) {
    channelData[i] = view.getInt16(i * 2, true) / 0x8000;
  }

  return audioBuffer;
}

/**
 * Gapless 24kHz PCM audio stream player with instant speaker mute,
 * zero-overlap interrupt teardown, and real AnalyserNode output levels.
 */
export class PcmStreamPlayer {
  private audioCtx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private isMuted = false;
  private onDrainCallback: (() => void) | null = null;
  private freqBuffer = new Uint8Array(0);

  public setOnDrain(cb: (() => void) | null): void {
    this.onDrainCallback = cb;
  }

  private ensureContext(): AudioContext {
    if (!this.audioCtx || this.audioCtx.state === 'closed') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.audioCtx = new AudioCtx({ sampleRate: LIVE_OUTPUT_SAMPLE_RATE });
      this.gainNode = this.audioCtx.createGain();
      this.gainNode.gain.value = this.isMuted ? 0 : 1;
      this.analyserNode = this.audioCtx.createAnalyser();
      this.analyserNode.fftSize = 128;
      this.analyserNode.smoothingTimeConstant = 0.72;
      this.freqBuffer = new Uint8Array(this.analyserNode.frequencyBinCount);

      this.gainNode.connect(this.analyserNode);
      this.analyserNode.connect(this.audioCtx.destination);
      this.nextStartTime = 0;
    }
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  public async prime(): Promise<void> {
    this.ensureContext();
  }

  public setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.gainNode && this.audioCtx) {
      this.gainNode.gain.setTargetAtTime(muted ? 0 : 1, this.audioCtx.currentTime, 0.015);
    }
  }

  public enqueue(base64Pcm24k: string): void {
    if (!base64Pcm24k) return;
    const ctx = this.ensureContext();
    if (!this.gainNode) return;

    const buffer = pcm16Base64ToAudioBuffer(ctx, base64Pcm24k, LIVE_OUTPUT_SAMPLE_RATE);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(this.gainNode);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.02, this.nextStartTime);
    this.nextStartTime = startAt + buffer.duration;

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0) {
        this.nextStartTime = 0;
        this.onDrainCallback?.();
      }
    };

    source.start(startAt);
  }

  public getIsPlaying(): boolean {
    return this.activeSources.size > 0;
  }

  /**
   * Returns normalized real output frequency bins (0..1) and overall level (0..1).
   */
  public readAnalyserLevels(barCount = 24): { level: number; bars: number[] } {
    if (!this.analyserNode || this.activeSources.size === 0) {
      return { level: 0, bars: new Array(barCount).fill(0) };
    }
    this.analyserNode.getByteFrequencyData(this.freqBuffer);
    const bars: number[] = [];
    const step = Math.max(1, Math.floor(this.freqBuffer.length / barCount));
    let sum = 0;
    for (let i = 0; i < barCount; i += 1) {
      const idx = Math.min(this.freqBuffer.length - 1, i * step);
      const val = this.freqBuffer[idx] / 255;
      bars.push(val);
      sum += val;
    }
    return { level: Math.min(1, (sum / barCount) * 1.9), bars };
  }

  public stopAll(): void {
    for (const source of this.activeSources) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // Ignore nodes already stopped
      }
    }
    this.activeSources.clear();
    this.nextStartTime = 0;
  }

  public dispose(): void {
    this.stopAll();
    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
      this.gainNode = null;
      this.analyserNode = null;
    }
  }
}
