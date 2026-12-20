export type SoundTimbre = 'sine' | 'warm' | 'triangle' | 'sawtooth';
export type EqPreset = 'flat' | 'bass' | 'crystal' | 'warm';

/**
 * AudioEngine handles high-fidelity harmonic synthesis for Cymatics,
 * master 3-band equalization, studio dynamics limiting,
 * live microphone audio input and pitch detection,
 * browser tab/window audio streaming,
 * as well as Audio/Video file playback & real-time frequency analysis.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private warmOvertone2: OscillatorNode | null = null;
  private warmGain2: GainNode | null = null;
  private warmOvertone3: OscillatorNode | null = null;
  private warmGain3: GainNode | null = null;

  private synthGainNode: GainNode | null = null;
  private mediaGainNode: GainNode | null = null;

  // Master 3-Band Equalizer nodes
  private lowFilter: BiquadFilterNode | null = null;
  private midFilter: BiquadFilterNode | null = null;
  private highFilter: BiquadFilterNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;

  // Master EQ gains in dB (-12 dB to +12 dB)
  private lowGain: number = 0;
  private midGain: number = 0;
  private highGain: number = 0;

  // Sound Timbre
  private currentTimbre: SoundTimbre = 'warm';

  // Volume & State
  private currentVolume: number = 0.15;
  private isMuted: boolean = false;
  private recordingVolume: number = 1.0;
  private baseFrequency: number = 100;
  private streamDestination: MediaStreamAudioDestinationNode | null = null;
  private recordingGainNode: GainNode | null = null;
  private recordingCompressor: DynamicsCompressorNode | null = null;

  // Microphone stream & detection properties
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private analyserNode: AnalyserNode | null = null;
  private micAnimFrameId: number | null = null;
  private isMicActive: boolean = false;

  // Tab Audio Stream (YouTube / Spotify / Browser Tab) properties
  private tabStream: MediaStream | null = null;
  private tabSource: MediaStreamAudioSourceNode | null = null;
  private tabAnalyserNode: AnalyserNode | null = null;
  private tabAnimFrameId: number | null = null;
  private isTabAudioActive: boolean = false;

  // Media File (Audio / Video) analysis properties
  private mediaElement: HTMLAudioElement | HTMLVideoElement | null = null;
  private mediaSourceNode: MediaElementAudioSourceNode | null = null;
  private mediaAnalyserNode: AnalyserNode | null = null;
  private isMediaActive: boolean = false;
  private mediaAnimFrameId: number | null = null;
  private mediaObjectUrl: string | null = null;

  // Reusable spectrum buffer for visualizer audio levels (avoids per-frame allocation)
  private levelBins: Uint8Array<ArrayBuffer> | null = null;

  constructor() {}

  /**
   * Live loudness of the active audio source (media file / YouTube, tab audio, or mic),
   * split into bass / mid / high bands, each normalized to roughly [0, 1].
   * Returns null when no analysed source is active (e.g. tone generator only).
   */
  public getAudioLevels(): { bass: number; mid: number; high: number; energy: number } | null {
    let analyser: AnalyserNode | null = null;
    if (this.isMediaActive && this.mediaAnalyserNode && this.mediaElement && !this.mediaElement.paused) {
      analyser = this.mediaAnalyserNode;
    } else if (this.isTabAudioActive && this.tabAnalyserNode) {
      analyser = this.tabAnalyserNode;
    } else if (this.isMicActive && this.analyserNode) {
      analyser = this.analyserNode;
    }
    if (!analyser || !this.ctx) return null;

    const binCount = analyser.frequencyBinCount;
    if (!this.levelBins || this.levelBins.length !== binCount) {
      this.levelBins = new Uint8Array(binCount);
    }
    const bins = this.levelBins;
    analyser.getByteFrequencyData(bins);

    const hzPerBin = this.ctx.sampleRate / analyser.fftSize;
    const band = (lo: number, hi: number) => {
      const start = Math.max(1, Math.floor(lo / hzPerBin));
      const end = Math.min(binCount - 1, Math.ceil(hi / hzPerBin));
      if (end <= start) return 0;
      let sum = 0;
      for (let i = start; i <= end; i++) sum += bins[i];
      return sum / ((end - start + 1) * 255);
    };

    const bass = band(30, 160);
    const mid = band(160, 2200);
    const high = band(2200, 9000);
    const energy = bass * 0.5 + mid * 0.35 + high * 0.15;
    return { bass, mid, high, energy };
  }

  private init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.synthGainNode = this.ctx.createGain();
      this.mediaGainNode = this.ctx.createGain();
      this.recordingGainNode = this.ctx.createGain();
      this.recordingCompressor = this.ctx.createDynamicsCompressor();
      this.streamDestination = this.ctx.createMediaStreamDestination();

      // Master 3-Band Equalizer Filters
      this.lowFilter = this.ctx.createBiquadFilter();
      this.lowFilter.type = 'lowshelf';
      this.lowFilter.frequency.value = 120;
      this.lowFilter.gain.value = this.lowGain;

      this.midFilter = this.ctx.createBiquadFilter();
      this.midFilter.type = 'peaking';
      this.midFilter.frequency.value = 1000;
      this.midFilter.Q.value = 1.0;
      this.midFilter.gain.value = this.midGain;

      this.highFilter = this.ctx.createBiquadFilter();
      this.highFilter.type = 'highshelf';
      this.highFilter.frequency.value = 7000;
      this.highFilter.gain.value = this.highGain;

      // Studio Master Limiter / Compressor (prevents digital clipping)
      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.value = -0.5;
      this.masterLimiter.knee.value = 4;
      this.masterLimiter.ratio.value = 16;
      this.masterLimiter.attack.value = 0.003;
      this.masterLimiter.release.value = 0.15;

      // Master Signal Routing:
      // [synthGainNode + mediaGainNode] -> lowFilter -> midFilter -> highFilter -> masterLimiter -> speakers
      const effectiveVol = this.isMuted ? 0 : this.currentVolume;
      this.synthGainNode.gain.value = effectiveVol;
      this.mediaGainNode.gain.value = effectiveVol;

      this.synthGainNode.connect(this.lowFilter);
      this.mediaGainNode.connect(this.lowFilter);
      this.lowFilter.connect(this.midFilter);
      this.midFilter.connect(this.highFilter);
      this.highFilter.connect(this.masterLimiter);
      this.masterLimiter.connect(this.ctx.destination);

      // Dedicated HD Recording Bus (post-EQ):
      // highFilter -> recordingGainNode -> recordingCompressor -> streamDestination
      this.recordingGainNode.gain.value = this.recordingVolume;
      this.recordingCompressor.threshold.value = -0.5;
      this.recordingCompressor.knee.value = 4;
      this.recordingCompressor.ratio.value = 16;
      this.recordingCompressor.attack.value = 0.003;
      this.recordingCompressor.release.value = 0.15;

      this.highFilter.connect(this.recordingGainNode);
      this.recordingGainNode.connect(this.recordingCompressor);
      this.recordingCompressor.connect(this.streamDestination);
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

    this.stopOscillatorsImmediate();

    const frequency = Math.max(20, this.baseFrequency * Math.sqrt(n * n + m * m));
    const now = this.ctx.currentTime;

    // Smooth 18ms anti-click attack envelope
    const targetVol = this.isMuted ? 0 : this.currentVolume;
    this.synthGainNode!.gain.cancelScheduledValues(now);
    this.synthGainNode!.gain.setValueAtTime(0, now);
    this.synthGainNode!.gain.linearRampToValueAtTime(targetVol, now + 0.018);

    // Primary fundamental oscillator
    this.oscillator = this.ctx.createOscillator();
    this.oscillator.type = this.currentTimbre === 'warm' ? 'sine' : this.currentTimbre;
    this.oscillator.frequency.setValueAtTime(frequency, now);
    this.oscillator.connect(this.synthGainNode!);
    this.oscillator.start(now);

    // Harmonic warmth overtone synthesis (singing bowl / acoustic warmth)
    if (this.currentTimbre === 'warm') {
      // 2nd harmonic (octave higher, subtle 18% level)
      this.warmOvertone2 = this.ctx.createOscillator();
      this.warmOvertone2.type = 'sine';
      this.warmOvertone2.frequency.setValueAtTime(frequency * 2, now);
      this.warmGain2 = this.ctx.createGain();
      this.warmGain2.gain.setValueAtTime(0.18, now);
      this.warmOvertone2.connect(this.warmGain2);
      this.warmGain2.connect(this.synthGainNode!);
      this.warmOvertone2.start(now);

      // 3rd harmonic (octave + fifth, subtle 6% level)
      this.warmOvertone3 = this.ctx.createOscillator();
      this.warmOvertone3.type = 'sine';
      this.warmOvertone3.frequency.setValueAtTime(frequency * 3, now);
      this.warmGain3 = this.ctx.createGain();
      this.warmGain3.gain.setValueAtTime(0.06, now);
      this.warmOvertone3.connect(this.warmGain3);
      this.warmGain3.connect(this.synthGainNode!);
      this.warmOvertone3.start(now);
    }
  }

  public updateFrequency(n: number, m: number) {
    if (!this.oscillator || !this.ctx) return;
    const frequency = Math.max(20, this.baseFrequency * Math.sqrt(n * n + m * m));
    const now = this.ctx.currentTime;
    this.oscillator.frequency.exponentialRampToValueAtTime(frequency, now + 0.08);

    if (this.warmOvertone2) {
      this.warmOvertone2.frequency.exponentialRampToValueAtTime(frequency * 2, now + 0.08);
    }
    if (this.warmOvertone3) {
      this.warmOvertone3.frequency.exponentialRampToValueAtTime(frequency * 3, now + 0.08);
    }
  }

  public stop() {
    if (!this.ctx || !this.synthGainNode) {
      this.stopOscillatorsImmediate();
      return;
    }
    // Anti-click release envelope: 25ms fade-out before disconnecting
    const now = this.ctx.currentTime;
    this.synthGainNode.gain.cancelScheduledValues(now);
    this.synthGainNode.gain.setValueAtTime(this.synthGainNode.gain.value, now);
    this.synthGainNode.gain.linearRampToValueAtTime(0.0001, now + 0.025);

    const oldOsc = this.oscillator;
    const oldO2 = this.warmOvertone2;
    const oldO3 = this.warmOvertone3;
    const oldG2 = this.warmGain2;
    const oldG3 = this.warmGain3;

    this.oscillator = null;
    this.warmOvertone2 = null;
    this.warmGain2 = null;
    this.warmOvertone3 = null;
    this.warmGain3 = null;

    setTimeout(() => {
      try {
        oldOsc?.stop();
        oldOsc?.disconnect();
        oldO2?.stop();
        oldO2?.disconnect();
        oldG2?.disconnect();
        oldO3?.stop();
        oldO3?.disconnect();
        oldG3?.disconnect();
      } catch {}
    }, 30);
  }

  private stopOscillatorsImmediate() {
    try {
      this.oscillator?.stop();
      this.oscillator?.disconnect();
      this.warmOvertone2?.stop();
      this.warmOvertone2?.disconnect();
      this.warmGain2?.disconnect();
      this.warmOvertone3?.stop();
      this.warmOvertone3?.disconnect();
      this.warmGain3?.disconnect();
    } catch {}
    this.oscillator = null;
    this.warmOvertone2 = null;
    this.warmGain2 = null;
    this.warmOvertone3 = null;
    this.warmGain3 = null;
  }

  public getFrequency(n: number, m: number): number {
    return Math.floor(this.baseFrequency * Math.sqrt(n * n + m * m));
  }

  public setVolume(val: number) {
    this.currentVolume = Math.max(0, Math.min(1, val));
    if (this.ctx && !this.isMuted) {
      const target = this.currentVolume;
      this.synthGainNode?.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
      this.mediaGainNode?.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
  }

  public getVolume(): number {
    return this.currentVolume;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.ctx) {
      const target = this.isMuted ? 0 : this.currentVolume;
      this.synthGainNode?.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
      this.mediaGainNode?.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
    }
  }

  public isSoundMuted(): boolean {
    return this.isMuted;
  }

  // 3-Band Equalizer Controls (-15 dB to +15 dB)
  public setLowGain(db: number) {
    this.lowGain = Math.max(-15, Math.min(15, db));
    if (this.ctx && this.lowFilter) {
      this.lowFilter.gain.setTargetAtTime(this.lowGain, this.ctx.currentTime, 0.02);
    }
  }

  public setMidGain(db: number) {
    this.midGain = Math.max(-15, Math.min(15, db));
    if (this.ctx && this.midFilter) {
      this.midFilter.gain.setTargetAtTime(this.midGain, this.ctx.currentTime, 0.02);
    }
  }

  public setHighGain(db: number) {
    this.highGain = Math.max(-15, Math.min(15, db));
    if (this.ctx && this.highFilter) {
      this.highFilter.gain.setTargetAtTime(this.highGain, this.ctx.currentTime, 0.02);
    }
  }

  public getEqGains(): { low: number; mid: number; high: number } {
    return { low: this.lowGain, mid: this.midGain, high: this.highGain };
  }

  public setTimbre(timbre: SoundTimbre) {
    this.currentTimbre = timbre;
    if (this.oscillator && this.ctx) {
      if (timbre === 'warm') {
        this.oscillator.type = 'sine';
      } else {
        this.oscillator.type = timbre;
        if (this.warmGain2 && this.warmGain3) {
          const now = this.ctx.currentTime;
          this.warmGain2.gain.setTargetAtTime(0, now, 0.02);
          this.warmGain3.gain.setTargetAtTime(0, now, 0.02);
        }
      }
    }
  }

  public getTimbre(): SoundTimbre {
    return this.currentTimbre;
  }

  public setEqPreset(preset: EqPreset) {
    switch (preset) {
      case 'flat':
        this.setLowGain(0);
        this.setMidGain(0);
        this.setHighGain(0);
        break;
      case 'bass':
        this.setLowGain(6);
        this.setMidGain(-1);
        this.setHighGain(2);
        break;
      case 'crystal':
        this.setLowGain(-2);
        this.setMidGain(2);
        this.setHighGain(6);
        break;
      case 'warm':
        this.setLowGain(4);
        this.setMidGain(3);
        this.setHighGain(-2);
        break;
    }
  }

  public resetEq() {
    this.setEqPreset('flat');
  }

  public setRecordingVolume(val: number) {
    this.recordingVolume = Math.max(0, Math.min(2.0, val));
    if (this.ctx && this.recordingGainNode) {
      this.recordingGainNode.gain.setTargetAtTime(this.recordingVolume, this.ctx.currentTime, 0.03);
    }
  }

  public getRecordingVolume(): number {
    return this.recordingVolume;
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

  public getTabStream(): MediaStream | null {
    return this.tabStream;
  }

  public isTabStreaming(): boolean {
    return this.isTabAudioActive;
  }

  /**
   * Starts capturing live microphone audio input and runs continuous pitch detection.
   */
  public async startMic(onPitchDetected: (freq: number, energy?: number) => void): Promise<boolean> {
    this.init();
    if (!this.ctx) return false;

    try {
      this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      this.micSource = this.ctx.createMediaStreamSource(this.micStream);
      this.analyserNode = this.ctx.createAnalyser();
      this.analyserNode.fftSize = 2048;
      this.analyserNode.smoothingTimeConstant = 0.6;
      this.micSource.connect(this.analyserNode);

      this.isMicActive = true;
      let lastGoodPitch = 0;
      let lastUpdateTime = 0;
      let silentCount = 0;

      const detectPitch = () => {
        if (!this.isMicActive || !this.analyserNode || !this.ctx) return;

        const { pitch, energy } = this.detectMusicalPitch(this.analyserNode, this.ctx.sampleRate);
        const now = performance.now();

        if (pitch > 0) {
          silentCount = 0;
          if (lastGoodPitch === 0) {
            lastGoodPitch = pitch;
          } else {
            lastGoodPitch = Math.round(lastGoodPitch * 0.7 + pitch * 0.3);
          }

          if (now - lastUpdateTime >= 90) {
            lastUpdateTime = now;
            onPitchDetected(lastGoodPitch, energy);
          }
        } else {
          silentCount++;
          if (silentCount > 50) {
            if (lastGoodPitch !== 0) {
              lastGoodPitch = 0;
              onPitchDetected(0, 0);
            }
          }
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
   * Starts capturing live audio and optional video from another browser tab (e.g. YouTube, Spotify)
   * using native getDisplayMedia with zero servers or backend required!
   */
  public async startTabAudio(
    onPitchDetected: (freq: number, energy?: number) => void,
    onEnded: () => void,
    videoDomTarget?: HTMLVideoElement | null,
    options?: { preferCurrentTab?: boolean; mutePassthrough?: boolean }
  ): Promise<{ success: boolean; hasAudio: boolean; hasVideo: boolean; title?: string }> {
    this.init();
    if (!this.ctx) return { success: false, hasAudio: false, hasVideo: false };

    this.stopTabAudio();
    if (this.isMicActive) this.stopMic();
    if (this.isMediaActive) this.stopMedia();

    const preferCurrentTab = Boolean(options?.preferCurrentTab);
    const mutePassthrough = Boolean(options?.mutePassthrough ?? preferCurrentTab);

    try {
      // Prompt user to select an open browser tab (or the current GuruShake tab when syncing the YouTube player)
      const displayConstraints: Record<string, unknown> = {
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        selfBrowserSurface: 'include',
        systemAudio: 'include',
      };
      if (preferCurrentTab) {
        displayConstraints.preferCurrentTab = true;
      }

      const stream = await navigator.mediaDevices.getDisplayMedia(displayConstraints as DisplayMediaStreamOptions);

      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        // User didn't enable "Share tab audio" in the browser popup
        stream.getTracks().forEach((t) => t.stop());
        return { success: false, hasAudio: false, hasVideo: false };
      }

      this.tabStream = stream;
      this.tabSource = this.ctx.createMediaStreamSource(stream);
      this.tabAnalyserNode = this.ctx.createAnalyser();
      this.tabAnalyserNode.fftSize = 2048;
      this.tabAnalyserNode.smoothingTimeConstant = 0.58;

      // Route tab audio into the analyser.
      // When capturing the current tab (e.g. embedded YouTube IFrame Player), route through a 0-gain node
      // so Chrome processes FFT frames without doubling/echoing audio that is already playing to speakers.
      this.tabSource.connect(this.tabAnalyserNode);
      if (mutePassthrough) {
        const silentGain = this.ctx.createGain();
        silentGain.gain.value = 0;
        this.tabAnalyserNode.connect(silentGain);
        silentGain.connect(this.ctx.destination);
      } else if (this.mediaGainNode) {
        this.tabAnalyserNode.connect(this.mediaGainNode);
      } else {
        this.tabAnalyserNode.connect(this.ctx.destination);
      }
      if (this.recordingGainNode) {
        this.tabAnalyserNode.connect(this.recordingGainNode);
      }

      // If user selected a tab with video and provided videoDomTarget, attach live stream to video player above plate!
      const videoTracks = stream.getVideoTracks();
      const hasVideo = videoTracks.length > 0;
      let streamTitle = 'YouTube / Tab Stream';
      if (videoTracks.length > 0 && videoTracks[0].label) {
        streamTitle = videoTracks[0].label;
      }

      if (hasVideo && videoDomTarget) {
        videoDomTarget.srcObject = stream;
        videoDomTarget.play().catch(() => {});
      }

      // Detect when user clicks "Stop Sharing" on the browser bar or closes the tab
      const endTriggerTrack = audioTracks[0] || videoTracks[0];
      if (endTriggerTrack) {
        endTriggerTrack.onended = () => {
          this.stopTabAudio();
          onEnded();
        };
      }

      this.isTabAudioActive = true;
      let lastKnownGoodPitch = 0;
      let lastUpdateTime = 0;
      let silentFramesCount = 0;

      const analyzeTabPitch = () => {
        if (!this.isTabAudioActive || !this.tabAnalyserNode || !this.ctx) return;

        const { pitch, energy } = this.detectMusicalPitch(this.tabAnalyserNode, this.ctx.sampleRate);
        const now = performance.now();

        if (pitch > 0) {
          silentFramesCount = 0;
          if (lastKnownGoodPitch === 0) {
            lastKnownGoodPitch = pitch;
          } else {
            const ratio = pitch / lastKnownGoodPitch;
            const isNoteChange = ratio > 1.25 || ratio < 0.8;
            const smoothing = isNoteChange ? 0.45 : 0.22;
            lastKnownGoodPitch = Math.round(lastKnownGoodPitch * (1 - smoothing) + pitch * smoothing);
          }

          if (now - lastUpdateTime >= 45) {
            lastUpdateTime = now;
            onPitchDetected(lastKnownGoodPitch, energy);
          }
        } else {
          silentFramesCount++;
          if (silentFramesCount > 75) {
            if (lastKnownGoodPitch !== 0) {
              lastKnownGoodPitch = 0;
              onPitchDetected(0, 0);
            }
          } else if (lastKnownGoodPitch > 0 && now - lastUpdateTime >= 45) {
            onPitchDetected(lastKnownGoodPitch, energy);
          }
        }

        this.tabAnimFrameId = requestAnimationFrame(analyzeTabPitch);
      };

      analyzeTabPitch();
      return { success: true, hasAudio: true, hasVideo, title: streamTitle };
    } catch (err) {
      console.error('Failed to capture tab audio:', err);
      this.stopTabAudio();
      return { success: false, hasAudio: false, hasVideo: false };
    }
  }

  /**
   * Stops browser tab stream capture and cleans up all audio/video tracks.
   */
  public stopTabAudio() {
    this.isTabAudioActive = false;
    if (this.tabAnimFrameId !== null) {
      cancelAnimationFrame(this.tabAnimFrameId);
      this.tabAnimFrameId = null;
    }

    if (this.tabSource) {
      this.tabSource.disconnect();
      this.tabSource = null;
    }

    if (this.tabStream) {
      this.tabStream.getTracks().forEach((track) => track.stop());
      this.tabStream = null;
    }

    this.tabAnalyserNode = null;
  }

  /**
   * Loads an uploaded Audio or Video file for simultaneous playback and live frequency analysis.
   */
  public loadMediaFile(
    file: File,
    onPitchDetected: (freq: number, energy?: number) => void,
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
      this.mediaAnalyserNode.smoothingTimeConstant = 0.75; // Smooth spectral response

      // Route audio: mediaSourceNode -> mediaAnalyserNode -> mediaGainNode -> speakers & video recording stream
      // This prevents loud MP3s from clipping/distorting the speakers and enables full Master Volume control!
      this.mediaSourceNode.connect(this.mediaAnalyserNode);
      if (this.mediaGainNode) {
        this.mediaAnalyserNode.connect(this.mediaGainNode);
      } else {
        this.mediaAnalyserNode.connect(this.ctx.destination);
      }
      if (this.recordingGainNode) {
        this.mediaAnalyserNode.connect(this.recordingGainNode);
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

      this.isMediaActive = true;
      let lastKnownGoodPitch = 0;
      let lastUpdateTime = 0;
      let silentFramesCount = 0;

      const analyzeMediaPitch = () => {
        if (!this.isMediaActive || !this.mediaAnalyserNode || !this.ctx || !this.mediaElement) return;

        if (!this.mediaElement.paused && !this.mediaElement.ended) {
          const { pitch, energy } = this.detectMusicalPitch(this.mediaAnalyserNode, this.ctx.sampleRate);
          const now = performance.now();

          if (pitch > 0) {
            silentFramesCount = 0;

            // In music, a semitone change is ~5.9%. If pitch changes by > 3.5%, it is a real musical note change!
            const ratio = lastKnownGoodPitch > 0 ? pitch / lastKnownGoodPitch : 0;
            const isNoteChange = ratio > 1.035 || ratio < 0.965;

            if (isNoteChange || lastKnownGoodPitch === 0) {
              lastKnownGoodPitch = pitch;
              lastUpdateTime = now;
              onPitchDetected(lastKnownGoodPitch, energy);
            } else {
              // Fine micro-tuning within the same sustained musical note
              lastKnownGoodPitch = Math.round(lastKnownGoodPitch * 0.75 + pitch * 0.25);
              if (now - lastUpdateTime >= 75) {
                lastUpdateTime = now;
                onPitchDetected(lastKnownGoodPitch, energy);
              }
            }
          } else {
            silentFramesCount++;
            // During drum hits, pauses, or percussive transients, HOLD the last active musical pitch
            // for ~25 frames (~0.4s) before gently resetting to 0.
            if (silentFramesCount > 25) {
              if (lastKnownGoodPitch !== 0) {
                lastKnownGoodPitch = 0;
                onPitchDetected(0, 0);
              }
            }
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
   * High-accuracy harmonic musical pitch & energy detection for polyphonic music (MP3/Video/YouTube).
   * Combines spectral peak bin analysis with parabolic interpolation and harmonic weighting.
   */
  private detectMusicalPitch(analyser: AnalyserNode, sampleRate: number): { pitch: number; energy: number } {
    const bufferLength = analyser.frequencyBinCount; // 1024
    const freqData = new Uint8Array(bufferLength);
    const timeData = new Float32Array(analyser.fftSize);

    analyser.getByteFrequencyData(freqData);
    analyser.getFloatTimeDomainData(timeData);

    // Compute RMS signal volume
    let sumSq = 0;
    for (let i = 0; i < timeData.length; i++) {
      sumSq += timeData[i] * timeData[i];
    }
    const rms = Math.sqrt(sumSq / timeData.length);

    // Silence gate
    if (rms < 0.005) {
      return { pitch: 0, energy: 0 };
    }

    const binWidth = sampleRate / analyser.fftSize; // ~21.5 Hz
    const minBin = Math.max(2, Math.floor(55 / binWidth));                  // 55 Hz (A1 musical bass)
    const maxBin = Math.min(bufferLength - 2, Math.floor(1800 / binWidth)); // 1800 Hz (A6 high soprano)

    let bestScore = 0;
    let bestBin = -1;

    for (let i = minBin; i <= maxBin; i++) {
      const rawVal = freqData[i];
      if (rawVal < 25) continue; // Noise floor

      // Ensure this bin is an actual local spectral peak (not side-band noise or flat roll-off)
      const prevVal = freqData[i - 1] || 0;
      const nextVal = freqData[i + 1] || 0;
      if (rawVal < prevVal || rawVal < nextVal) continue;

      const freq = i * binWidth;

      // Musical tonal weighting:
      // Soften sub-bass rumble (< 85Hz) so kick drums don't lock the pattern
      // Prioritize vocal, lead, and chord fundamental range (180Hz - 900Hz)
      const weight = freq < 85 ? 0.65 : (freq < 200 ? 1.2 : (freq < 900 ? 1.6 : (freq < 1500 ? 1.1 : 0.7)));
      const score = rawVal * weight;

      if (score > bestScore) {
        bestScore = score;
        bestBin = i;
      }
    }

    if (bestBin <= 0 || bestScore < 30) {
      return { pitch: 0, energy: Math.min(1, rms * 3.5) };
    }

    // Parabolic quadratic interpolation for sub-bin precision
    const y0 = freqData[bestBin - 1] || 0;
    const y1 = freqData[bestBin];
    const y2 = freqData[bestBin + 1] || 0;
    let delta = 0;
    const denom = y0 - 2 * y1 + y2;
    if (denom !== 0) {
      delta = 0.5 * (y0 - y2) / denom;
    }

    const calculatedPitch = Math.round((bestBin + delta) * binWidth);
    return {
      pitch: Math.max(35, Math.min(2500, calculatedPitch)),
      energy: Math.min(1, rms * 4)
    };
  }
}

export const audioEngine = new AudioEngine();
