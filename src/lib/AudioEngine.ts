/**
 * AudioEngine handles the synthesis of resonant frequencies for Cymatics,
 * live microphone audio input and pitch detection,
 * browser tab/window audio streaming (YouTube, Spotify, etc.),
 * as well as Audio/Video file playback & real-time frequency analysis.
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private oscillator: OscillatorNode | null = null;
  private gainNode: GainNode | null = null;
  private mediaGainNode: GainNode | null = null;
  private recordingGainNode: GainNode | null = null;
  private recordingCompressor: DynamicsCompressorNode | null = null;
  private currentVolume: number = 0.15;
  private recordingVolume: number = 1.0;
  private baseFrequency: number = 100;
  private streamDestination: MediaStreamAudioDestinationNode | null = null;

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

  constructor() {}

  private init() {
    if (!this.ctx) {
      this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
      this.gainNode = this.ctx.createGain();
      this.mediaGainNode = this.ctx.createGain();
      this.recordingGainNode = this.ctx.createGain();
      this.recordingCompressor = this.ctx.createDynamicsCompressor();
      this.streamDestination = this.ctx.createMediaStreamDestination();
      
      // Synth speaker connection (controlled by master volume)
      this.gainNode.connect(this.ctx.destination);
      this.gainNode.gain.value = this.currentVolume;

      // Media (MP3 / Video / Tab) speaker connection (controlled by master volume)
      this.mediaGainNode.connect(this.ctx.destination);
      this.mediaGainNode.gain.value = this.currentVolume;

      // Dedicated Recording Bus: recordingGainNode -> limiter compressor -> streamDestination
      this.recordingGainNode.gain.value = this.recordingVolume;
      this.recordingCompressor.threshold.value = -0.5;
      this.recordingCompressor.knee.value = 4;
      this.recordingCompressor.ratio.value = 16;
      this.recordingCompressor.attack.value = 0.003;
      this.recordingCompressor.release.value = 0.15;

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

    if (this.oscillator) {
      this.oscillator.stop();
    }

    this.oscillator = this.ctx.createOscillator();
    this.oscillator.type = 'sine';

    const frequency = this.baseFrequency * Math.sqrt(n * n + m * m);
    this.oscillator.frequency.setValueAtTime(frequency, this.ctx.currentTime);

    this.oscillator.connect(this.gainNode!);
    if (this.recordingGainNode) {
      this.oscillator.connect(this.recordingGainNode);
    }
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
      this.oscillator.disconnect();
      this.oscillator = null;
    }
  }

  public getFrequency(n: number, m: number): number {
    return Math.floor(this.baseFrequency * Math.sqrt(n * n + m * m));
  }

  public setVolume(val: number) {
    this.currentVolume = Math.max(0, Math.min(1, val));
    if (this.ctx) {
      if (this.gainNode) {
        this.gainNode.gain.setTargetAtTime(this.currentVolume, this.ctx.currentTime, 0.05);
      }
      if (this.mediaGainNode) {
        this.mediaGainNode.gain.setTargetAtTime(this.currentVolume, this.ctx.currentTime, 0.05);
      }
    }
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
    videoDomTarget?: HTMLVideoElement | null
  ): Promise<{ success: boolean; hasAudio: boolean; hasVideo: boolean; title?: string }> {
    this.init();
    if (!this.ctx) return { success: false, hasAudio: false, hasVideo: false };

    this.stopTabAudio();
    if (this.isMicActive) this.stopMic();
    if (this.isMediaActive) this.stopMedia();

    try {
      // Prompt user to select an open browser tab (e.g. YouTube)
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        } as any,
      });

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
      this.tabAnalyserNode.smoothingTimeConstant = 0.75;

      // Route tab audio: tabSource -> tabAnalyserNode -> mediaGainNode -> speakers & recording stream
      this.tabSource.connect(this.tabAnalyserNode);
      if (this.mediaGainNode) {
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

          if (now - lastUpdateTime >= 90) {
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
          } else if (lastKnownGoodPitch > 0 && now - lastUpdateTime >= 90) {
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

  /**
   * Loads an audio or video stream from a URL (e.g. YouTube audio stream)
   * for playback and real-time Chladni resonant frequency analysis.
   */
  public loadMediaUrl(
    mediaUrl: string,
    onPitchDetected: (freq: number, energy?: number) => void,
    onTimeUpdate: (currentTime: number, duration: number) => void,
    onEnded: () => void,
    videoDomTarget?: HTMLVideoElement | null
  ): { success: boolean; element: HTMLAudioElement | HTMLVideoElement | null } {
    this.init();
    if (!this.ctx) return { success: false, element: null };

    this.stopMedia(); // Clean up previous media if any

    try {
      const elem = videoDomTarget ? videoDomTarget : new Audio();
      elem.src = mediaUrl;
      elem.crossOrigin = 'anonymous';

      this.mediaElement = elem;
      this.mediaSourceNode = this.ctx.createMediaElementSource(elem);
      this.mediaAnalyserNode = this.ctx.createAnalyser();
      this.mediaAnalyserNode.fftSize = 2048;
      this.mediaAnalyserNode.smoothingTimeConstant = 0.75;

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

            if (lastKnownGoodPitch === 0) {
              lastKnownGoodPitch = pitch;
            } else {
              const ratio = pitch / lastKnownGoodPitch;
              const isNoteChange = ratio > 1.25 || ratio < 0.8;
              const smoothing = isNoteChange ? 0.45 : 0.22;
              lastKnownGoodPitch = Math.round(lastKnownGoodPitch * (1 - smoothing) + pitch * smoothing);
            }

            if (now - lastUpdateTime >= 90) {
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
            } else if (lastKnownGoodPitch > 0 && (now - lastUpdateTime >= 90)) {
              onPitchDetected(lastKnownGoodPitch, energy);
            }
          }
        }

        this.mediaAnimFrameId = requestAnimationFrame(analyzeMediaPitch);
      };

      analyzeMediaPitch();
      return { success: true, element: elem };
    } catch (err) {
      console.error('Failed to load media URL in AudioEngine:', err);
      this.stopMedia();
      return { success: false, element: null };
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
