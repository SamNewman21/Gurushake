/**
 * AudioEngine handles the synthesis of resonant frequencies for Cymatics,
 * live microphone audio input and pitch detection,
 * as well as Audio/Video file playback & real-time frequency analysis.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private gainNode: GainNode | null = null;
  private baseFrequency: number = 100;
  private streamDestination: MediaStreamAudioDestinationNode | null = null;

  // Microphone stream & detection properties
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private micAnimFrameId: number | null = null;
  private isMicActive: boolean = false;

  // Media File (Audio / Video) analysis properties
  private mediaElement: HTMLAudioElement | HTMLVideoElement | null = null;
  private mediaSourceNode: MediaElementAudioSourceNode | null = null;
  private mediaAnalyserNode: AnalyserNode | null = null;
  private isMediaActive: boolean = false;
  private mediaAnimFrameId: number | null = null;
  private mediaObjectUrl: string | null = null;

  constructor() {}

  private init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.gainNode = this.ctx.createGain();
      this.streamDestination = this.ctx.createMediaStreamDestination();
      
      this.gainNode.connect(this.ctx.destination);
      this.gainNode.connect(this.streamDestination);
      this.gainNode.gain.value = 0.1; // Default volume
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  public setBaseFrequency(freq: number) {
    this.baseFrequency = freq;
  }

  public start(n: number, m: number) {
    this.init();
    if (!this.ctx) return;

    if (this.oscillator) {
      this.oscillator.stop();
    }

    this.oscillator = this.ctx.createOscillator();
    this.oscillator.type = 'sine';

    const frequency = this.baseFrequency * Math.sqrt(n * n + m * m);
    this.oscillator.frequency.setValueAtTime(frequency, this.ctx.currentTime);

    this.oscillator.connect(this.gainNode!);
    this.oscillator.start();
  }

  public updateFrequency(n: number, m: number) {
    if (!this.oscillator || !this.ctx) return;
    const frequency = this.baseFrequency * Math.sqrt(n * n + m * m);
    this.oscillator.frequency.exponentialRampToValueAtTime(frequency, this.ctx.currentTime + 0.1);
  }

  public stop() {
    if (this.oscillator) {
      this.oscillator.stop();
      this.oscillator = null;
    }
  }

  public getFrequency(n: number, m: number): number {
    return Math.floor(this.baseFrequency * Math.sqrt(n * n + m * m));
  }

  public setVolume(val: number) {
    if (this.gainNode && this.ctx) {
      this.gainNode.gain.setTargetAtTime(val, this.ctx.currentTime, 0.05);
    }
  }

  public getAudioDestinationStream(): MediaStream | null {
    if (!this.streamDestination) {
      this.init();
    }
    return this.streamDestination ? this.streamDestination.stream : null;
  }

  public getMediaElement(): HTMLAudioElement | HTMLVideoElement | null {
    return this.mediaElement;
  }

  /**
   * Starts capturing live microphone audio input and runs continuous pitch detection.
   * Calls onPitchDetected(detectedFrequencyInHz) on every audio frame.
   */
  public async startMic(onPitchDetected: (freq: number) => void): Promise<boolean> {
    this.init();
    if (!this.ctx) return false;

    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.micSource = this.ctx.createMediaStreamSource(this.micStream);
      this.analyserNode = this.ctx.createAnalyser();
      this.analyserNode.fftSize = 2048;
      this.micSource.connect(this.analyserNode);

      this.isMicActive = true;
      const buffer = new Float32Array(this.analyserNode.fftSize);

      const detectPitch = () => {
        if (!this.isMicActive || !this.analyserNode || !this.ctx) return;

        this.analyserNode.getFloatTimeDomainData(buffer);
        const pitch = this.autoCorrelate(buffer, this.ctx.sampleRate);

        if (pitch > 0 && pitch >= 20 && pitch <= 4000) {
          onPitchDetected(Math.round(pitch));
        } else {
          onPitchDetected(0);
        }

        this.micAnimFrameId = requestAnimationFrame(detectPitch);
      };

      detectPitch();
      return true;
    } catch (err) {
      console.error('Failed to access microphone audio:', err);
      this.stopMic();
      return false;
    }
  }

  /**
   * Stops live microphone input and cleans up audio stream tracks.
   */
  public stopMic() {
    this.isMicActive = false;

    if (this.micAnimFrameId !== null) {
      cancelAnimationFrame(this.micAnimFrameId);
      this.micAnimFrameId = null;
    }

    if (this.micSource) {
      this.micSource.disconnect();
      this.micSource = null;
    }

    if (this.micStream) {
      this.micStream.getTracks().forEach((track) => track.stop());
      this.micStream = null;
    }

    this.analyserNode = null;
  }

  /**
   * Loads an uploaded Audio or Video file for simultaneous playback and live frequency analysis.
   */
  public loadMediaFile(
    file: File,
    onPitchDetected: (freq: number) => void,
    onTimeUpdate: (currentTime: number, duration: number) => void,
    onEnded: () => void,
    videoDomTarget?: HTMLVideoElement | null
  ): { success: boolean; element: HTMLAudioElement | HTMLVideoElement | null; isVideo: boolean; objectUrl: string } {
    this.init();
    if (!this.ctx) return { success: false, element: null, isVideo: false, objectUrl: '' };

    this.stopMedia(); // Clean up previous media if any

    try {
      this.mediaObjectUrl = URL.createObjectURL(file);
      const isVideo = file.type.startsWith('video/');

      const elem = isVideo && videoDomTarget ? videoDomTarget : (isVideo ? document.createElement('video') : new Audio());
      elem.src = this.mediaObjectUrl;
      elem.crossOrigin = 'anonymous';
      if (isVideo) {
        (elem as HTMLVideoElement).playsInline = true;
      }

      this.mediaElement = elem;
      this.mediaSourceNode = this.ctx.createMediaElementSource(elem);
      this.mediaAnalyserNode = this.ctx.createAnalyser();
      this.mediaAnalyserNode.fftSize = 2048;

      // Connect media source to analyser, destination (speakers), AND streamDestination (for recording!)
      this.mediaSourceNode.connect(this.mediaAnalyserNode);
      this.mediaSourceNode.connect(this.ctx.destination);
      if (this.streamDestination) {
        this.mediaSourceNode.connect(this.streamDestination);
      }

      elem.ontimeupdate = () => {
        onTimeUpdate(elem.currentTime, elem.duration || 0);
      };

      elem.onended = () => {
        this.isMediaActive = false;
        if (this.mediaAnimFrameId !== null) {
          cancelAnimationFrame(this.mediaAnimFrameId);
          this.mediaAnimFrameId = null;
        }
        onEnded();
      };

      const buffer = new Float32Array(this.mediaAnalyserNode.fftSize);
      this.isMediaActive = true;

      const analyzeMediaPitch = () => {
        if (!this.isMediaActive || !this.mediaAnalyserNode || !this.ctx || !this.mediaElement) return;

        if (!this.mediaElement.paused && !this.mediaElement.ended) {
          this.mediaAnalyserNode.getFloatTimeDomainData(buffer);
          const pitch = this.autoCorrelate(buffer, this.ctx.sampleRate);

          if (pitch > 0 && pitch >= 20 && pitch <= 4000) {
            onPitchDetected(Math.round(pitch));
          } else {
            onPitchDetected(0);
          }
        }

        this.mediaAnimFrameId = requestAnimationFrame(analyzeMediaPitch);
      };

      analyzeMediaPitch();
      return { success: true, element: elem, isVideo, objectUrl: this.mediaObjectUrl };
    } catch (err) {
      console.error('Failed to load media file in AudioEngine:', err);
      this.stopMedia();
      return { success: false, element: null, isVideo: false, objectUrl: '' };
    }
  }

  public playMedia() {
    if (this.mediaElement) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume();
      }
      this.mediaElement.play();
    }
  }

  public pauseMedia() {
    if (this.mediaElement) {
      this.mediaElement.pause();
    }
  }

  public seekMedia(seconds: number) {
    if (this.mediaElement) {
      this.mediaElement.currentTime = seconds;
    }
  }

  public stopMedia() {
    this.isMediaActive = false;

    if (this.mediaAnimFrameId !== null) {
      cancelAnimationFrame(this.mediaAnimFrameId);
      this.mediaAnimFrameId = null;
    }

    if (this.mediaElement) {
      this.mediaElement.pause();
      this.mediaElement.src = '';
      this.mediaElement = null;
    }

    if (this.mediaSourceNode) {
      this.mediaSourceNode.disconnect();
      this.mediaSourceNode = null;
    }

    if (this.mediaObjectUrl) {
      URL.revokeObjectURL(this.mediaObjectUrl);
      this.mediaObjectUrl = null;
    }

    this.mediaAnalyserNode = null;
  }

  /**
   * Autocorrelation algorithm for robust fundamental pitch detection.
   * Returns detected frequency in Hz, or -1 if silent/unpitched.
   */
  private autoCorrelate(buf: Float32Array, sampleRate: number): number {
    let sumOfSquares = 0;
    for (let i = 0; i < buf.length; i++) {
      const val = buf[i];
      sumOfSquares += val * val;
    }
    const rms = Math.sqrt(sumOfSquares / buf.length);
    if (rms < 0.012) return -1; // Silence threshold

    let r1 = 0;
    let r2 = buf.length - 1;
    const thres = 0.2;
    for (let i = 0; i < buf.length / 2; i++) {
      if (Math.abs(buf[i]) < thres) {
        r1 = i;
        break;
      }
    }
    for (let i = 1; i < buf.length / 2; i++) {
      if (Math.abs(buf[buf.length - i]) < thres) {
        r2 = buf.length - i;
        break;
      }
    }

    const trimmedBuf = buf.slice(r1, r2);
    const c = new Float32Array(trimmedBuf.length);

    for (let i = 0; i < trimmedBuf.length; i++) {
      for (let j = 0; j < trimmedBuf.length - i; j++) {
        c[i] += trimmedBuf[j] * trimmedBuf[j + i];
      }
    }

    let d = 0;
    while (c[d] > c[d + 1]) d++;

    let maxval = -1;
    let maxpos = -1;
    for (let i = d; i < trimmedBuf.length; i++) {
      if (c[i] > maxval) {
        maxval = c[i];
        maxpos = i;
      }
    }

    let T0 = maxpos;
    if (T0 <= 0 || T0 >= trimmedBuf.length - 1) return -1;

    const x1 = c[T0 - 1];
    const x2 = c[T0];
    const x3 = c[T0 + 1];
    const a = (x1 + x3 - 2 * x2) / 2;
    const b = (x3 - x1) / 2;
    if (a) T0 = T0 - b / (2 * a);

    return sampleRate / T0;
  }
}

export const audioEngine = new AudioEngine();
