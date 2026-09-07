import { useState, useCallback, useEffect, useRef } from 'react'
import { Play, Pause, RefreshCw, Layers, Sliders, Volume2, Zap, Palette, Star, Trash2, Bookmark, Mic, MicOff, Radio, Upload, Music, FileAudio, Video, Download, X, RotateCw, Activity, Sparkles, Tv, Cast, Youtube } from 'lucide-react'

import { CymaticsPlate } from './components/CymaticsPlate'
import { audioEngine } from './lib/AudioEngine'
import { videoRecorder, VideoRecorder } from './lib/VideoRecorder'

export interface SavedPreset {
  id: string
  name: string
  n: number
  m: number
  baseFrequency: number
  particleColor: string
  particleCount: number
  createdAt: number
}

const DEFAULT_PRESETS: SavedPreset[] = [
  {
    id: 'preset-cosmic',
    name: 'Cosmic Hexagon',
    n: 3,
    m: 3,
    baseFrequency: 432,
    particleColor: '#00f3ff',
    particleCount: 30000,
    createdAt: Date.now() - 20000,
  },
  {
    id: 'preset-golden',
    name: 'Golden Resonance',
    n: 5,
    m: 5,
    baseFrequency: 528,
    particleColor: '#ffcc00',
    particleCount: 40000,
    createdAt: Date.now() - 10000,
  },
  {
    id: 'preset-bassgrid',
    name: 'Deep Bass Grid',
    n: 2,
    m: 4,
    baseFrequency: 40,
    particleColor: '#ff0077',
    particleCount: 25000,
    createdAt: Date.now(),
  },
]

const COLOR_PRESETS = [
  { name: 'White', hex: '#ffffff' },
  { name: 'Cyan', hex: '#00f3ff' },
  { name: 'Emerald', hex: '#00ff88' },
  { name: 'Magenta', hex: '#ff0077' },
  { name: 'Gold', hex: '#ffcc00' },
  { name: 'Purple', hex: '#a855f7' },
  { name: 'Electric Blue', hex: '#3b82f6' },
]

// Convert Hz to Musical Note Name
function getNoteName(freq: number): string {
  if (freq <= 0) return 'Silence'
  const notes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  const midi = Math.round(12 * Math.log2(freq / 440) + 69)
  const noteIndex = ((midi % 12) + 12) % 12
  const octave = Math.floor(midi / 12) - 1
  return `${notes[noteIndex]}${octave}`
}

// Format seconds into MM:SS
function formatTime(sec: number): string {
  if (isNaN(sec) || sec <= 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${s < 10 ? '0' : ''}${s}`
}

function App() {
  const [n, setN] = useState(2)
  const [m, setM] = useState(3)
  const [isPlaying, setIsPlaying] = useState(true)
  const [isAudioEnabled, setIsAudioEnabled] = useState(false)
  const [volume, setVolume] = useState(0.1)
  const [particleCount, setParticleCount] = useState(20000)
  const [baseFrequency, setBaseFrequency] = useState(100)
  const [particleColor, setParticleColor] = useState('#00f3ff')
  const [freqInputStr, setFreqInputStr] = useState<string>('')

  // Live Microphone state
  const [isMicEnabled, setIsMicEnabled] = useState(false)
  const [detectedMicFreq, setDetectedMicFreq] = useState<number>(0)

  // YouTube / Browser Tab Streaming state
  const [isTabStreaming, setIsTabStreaming] = useState<boolean>(false)
  const [detectedTabFreq, setDetectedTabFreq] = useState<number>(0)
  const [tabStreamTitle, setTabStreamTitle] = useState<string>('')

  // YouTube URL Visualizer state
  const [youtubeUrl, setYoutubeUrl] = useState<string>('')
  const [youtubeVideoId, setYoutubeVideoId] = useState<string | null>(null)
  const [isYtLoading, setIsYtLoading] = useState<boolean>(false)
  const [ytError, setYtError] = useState<string | null>(null)


  // Media File Visualizer state
  const [mediaFileName, setMediaFileName] = useState<string>('')
  const [isMediaActive, setIsMediaActive] = useState<boolean>(false)
  const [isMediaPlaying, setIsMediaPlaying] = useState<boolean>(false)
  const [mediaCurrentTime, setMediaCurrentTime] = useState<number>(0)
  const [mediaDuration, setMediaDuration] = useState<number>(0)
  const [detectedMediaFreq, setDetectedMediaFreq] = useState<number>(0)
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false)
  const [isVideoFile, setIsVideoFile] = useState<boolean>(false)
  const [videoSrc, setVideoSrc] = useState<string>('')

  // Video Recording & Export state
  const [isRecording, setIsRecording] = useState<boolean>(false)
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0)

  // Plate Motion: default false (centered, vibrating only)
  const [isRotating, setIsRotating] = useState<boolean>(false)

  // Rhythmic Pulse & Tempo state
  const [isPulsing, setIsPulsing] = useState<boolean>(false)
  const [pulseTempoBpm, setPulseTempoBpm] = useState<number>(60)
  const [manualPulseTrigger, setManualPulseTrigger] = useState<number>(0)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const stageVideoRef = useRef<HTMLVideoElement | null>(null)
  const cymaticsCanvasRef = useRef<HTMLCanvasElement | null>(null)

  // Saved Presets state with localStorage persistence
  const [savedPresets, setSavedPresets] = useState<SavedPreset[]>(() => {
    try {
      const local = localStorage.getItem('gurushake_saved_presets')
      if (local) {
        const parsed = JSON.parse(local)
        if (Array.isArray(parsed) && parsed.length > 0) return parsed
      }
    } catch (e) {
      console.error('Failed to parse saved presets from localStorage', e)
    }
    return DEFAULT_PRESETS
  })

  useEffect(() => {
    try {
      localStorage.setItem('gurushake_saved_presets', JSON.stringify(savedPresets))
    } catch (e) {
      console.error('Failed to save presets to localStorage', e)
    }
  }, [savedPresets])

  // Sync synth audio with state
  useEffect(() => {
    if (isPlaying && isAudioEnabled && baseFrequency > 0 && !isMediaPlaying) {
      audioEngine.setBaseFrequency(baseFrequency)
      audioEngine.start(n, m)
    } else {
      audioEngine.stop()
    }
  }, [isPlaying, isAudioEnabled, n, m, baseFrequency, isMediaPlaying])

  useEffect(() => {
    if (isAudioEnabled && baseFrequency > 0 && !isMediaPlaying) {
      audioEngine.setBaseFrequency(baseFrequency)
      audioEngine.updateFrequency(n, m)
    }
  }, [n, m, baseFrequency, isMediaPlaying])

  useEffect(() => {
    audioEngine.setVolume(volume)
  }, [volume])

  // Cleanup mic & media on unmount
  useEffect(() => {
    return () => {
      audioEngine.stopMic()
      audioEngine.stopMedia()
      videoRecorder.stopRecording()
    }
  }, [])

  const handleReset = useCallback(() => {
    setIsPlaying(false)
    setTimeout(() => setIsPlaying(true), 100)
  }, [])

  // Calculate current resonant frequency
  const resonantFrequency = Math.floor(baseFrequency * Math.sqrt(n * n + m * m))

  // Direct Resonant Frequency String Input Handler
  const handleSetResonantFrequencyInput = (valStr: string) => {
    setFreqInputStr(valStr)

    const trimmed = valStr.trim()
    if (trimmed === '' || trimmed === '0' || Number(trimmed) === 0) {
      setBaseFrequency(0)
      return
    }

    const numVal = Number(trimmed)
    if (!isNaN(numVal) && numVal > 0) {
      const currentBase = baseFrequency > 0 ? baseFrequency : 100
      const targetScale = numVal / currentBase
      const ratio = n > 0 ? m / n : 1.5

      const nRaw = targetScale / Math.sqrt(1 + ratio * ratio)
      const mRaw = nRaw * ratio

      const roundStep = (val: number) => Math.round(val * 4) / 4

      const newN = Math.max(1, Math.min(20, roundStep(nRaw)))
      const newM = Math.max(1, Math.min(20, roundStep(mRaw)))

      setN(newN)
      setM(newM)

      if (baseFrequency === 0) {
        setBaseFrequency(100)
      }
    }
  }

  // Audio Track / Mic Accurate Resonant Mode Calculation
  const handleAudioTrackPitch = (pitchHz: number) => {
    if (pitchHz <= 0) return

    // Find clean Chladni modes (N, M) and dynamically set baseFrequency
    // so resonantFrequency = Math.floor(baseFrequency * sqrt(N^2 + M^2)) precisely matches pitchHz!
    const targetScale = pitchHz / 100
    const ratio = 1.4

    const nRaw = targetScale / Math.sqrt(1 + ratio * ratio)
    const mRaw = nRaw * ratio

    const roundStep = (val: number) => Math.round(val * 4) / 4

    const newN = Math.max(1.5, Math.min(16, roundStep(nRaw)))
    const newM = Math.max(1.5, Math.min(16, roundStep(mRaw)))

    const modeMagnitude = Math.sqrt(newN * newN + newM * newM)
    const exactBase = Math.round(pitchHz / modeMagnitude)

    setN(newN)
    setM(newM)
    setBaseFrequency(Math.max(1, exactBase))
  }

  // Handle slider base frequency change
  const handleBaseFreqSliderChange = (newBase: number) => {
    setFreqInputStr('')
    setBaseFrequency(newBase)
  }

  // Microphone toggle handler
  const handleToggleMic = async () => {
    if (isMicEnabled) {
      audioEngine.stopMic()
      setIsMicEnabled(false)
      setDetectedMicFreq(0)
    } else {
      if (isMediaPlaying) {
        audioEngine.pauseMedia()
        setIsMediaPlaying(false)
      }

      const ok = await audioEngine.startMic((pitchHz) => {
        setDetectedMicFreq(pitchHz)
        if (pitchHz > 0) {
          handleAudioTrackPitch(pitchHz)
        }
      })
      if (ok) {
        setIsMicEnabled(true)
      } else {
        alert('Could not access microphone. Please allow microphone permissions in your browser.')
      }
    }
  }

  // YouTube / Browser Tab Stream toggle handler
  const handleToggleTabStream = async () => {
    if (isTabStreaming) {
      audioEngine.stopTabAudio()
      setIsTabStreaming(false)
      setDetectedTabFreq(0)
      setTabStreamTitle('')
      if (stageVideoRef.current) {
        stageVideoRef.current.srcObject = null
      }
    } else {
      if (isMediaPlaying) {
        audioEngine.pauseMedia()
        setIsMediaPlaying(false)
      }
      if (isMicEnabled) {
        audioEngine.stopMic()
        setIsMicEnabled(false)
        setDetectedMicFreq(0)
      }

      const res = await audioEngine.startTabAudio(
        (pitchHz) => {
          setDetectedTabFreq(pitchHz)
          if (pitchHz > 0) {
            handleAudioTrackPitch(pitchHz)
          }
        },
        () => {
          setIsTabStreaming(false)
          setDetectedTabFreq(0)
          setTabStreamTitle('')
          if (stageVideoRef.current) {
            stageVideoRef.current.srcObject = null
          }
        },
        stageVideoRef.current
      )

      if (res.success) {
        setIsTabStreaming(true)
        setTabStreamTitle(res.title || 'Live YouTube / Tab Stream')
      } else if (!res.hasAudio) {
        alert('No audio detected! When the browser asks which tab to share, ensure the "Share audio" / "Share tab audio" option is checked at the bottom.')
      }
    }
  }

  // YouTube URL Audio extraction & playback handler
  const handleLoadYoutubeUrl = async (overrideUrl?: string) => {
    const targetUrl = (overrideUrl || youtubeUrl).trim()
    if (!targetUrl) {
      setYtError('Please enter a YouTube video URL or ID')
      return
    }

    setYtError(null)
    setIsYtLoading(true)

    // Stop active mic or tab stream if running
    if (isMicEnabled) {
      audioEngine.stopMic()
      setIsMicEnabled(false)
      setDetectedMicFreq(0)
    }

    if (isTabStreaming) {
      audioEngine.stopTabAudio()
      setIsTabStreaming(false)
      setDetectedTabFreq(0)
      setTabStreamTitle('')
      if (stageVideoRef.current) {
        stageVideoRef.current.srcObject = null
      }
    }

    try {
      const res = await fetch(`/api/yt-load?url=${encodeURIComponent(targetUrl)}`)
      const data = await res.json()

      if (!data.success) {
        throw new Error(data.error || 'Failed to extract YouTube audio')
      }

      setYoutubeVideoId(data.videoId)
      setMediaFileName(data.title)
      setIsVideoFile(false)
      setVideoSrc('')

      const engineRes = audioEngine.loadMediaUrl(
        data.audioUrl,
        (pitchHz) => {
          setDetectedMediaFreq(pitchHz)
          if (pitchHz > 0) {
            handleAudioTrackPitch(pitchHz)
          }
        },
        (time, dur) => {
          setMediaCurrentTime(time)
          if (dur > 0) setMediaDuration(dur)
          else if (data.duration > 0) setMediaDuration(data.duration)
        },
        () => {
          setIsMediaPlaying(false)
          setDetectedMediaFreq(0)
        }
      )

      if (engineRes.success) {
        setIsMediaActive(true)
        audioEngine.playMedia()
        setIsMediaPlaying(true)
        setYoutubeUrl('')
      } else {
        throw new Error('Could not initialize audio player')
      }
    } catch (err: any) {
      console.error('YouTube load error:', err)
      setYtError(err.message || 'Failed to load YouTube video')
    } finally {
      setIsYtLoading(false)
    }
  }

  // Core File Processing function
  const processUploadedFile = (file: File) => {
    const isVideo = file.type.startsWith('video/')
    if (!file.type.startsWith('audio/') && !isVideo) {
      alert('Please select or drop a valid audio or video file (.mp3, .wav, .flac, .mp4, .webm, etc.)')
      return
    }

    if (isMicEnabled) {
      audioEngine.stopMic()
      setIsMicEnabled(false)
    }

    const res = audioEngine.loadMediaFile(
      file,
      (pitchHz) => {
        setDetectedMediaFreq(pitchHz)
        if (pitchHz > 0) {
          handleAudioTrackPitch(pitchHz)
        }
      },
      (time, dur) => {
        setMediaCurrentTime(time)
        setMediaDuration(dur)
      },
      () => {
        setIsMediaPlaying(false)
        setDetectedMediaFreq(0)
      },
      stageVideoRef.current
    )

    if (res.success) {
      setMediaFileName(file.name)
      setIsVideoFile(isVideo)
      setVideoSrc(res.objectUrl)
      setIsMediaActive(true)
      audioEngine.playMedia()
      setIsMediaPlaying(true)
    } else {
      alert('Failed to load selected audio/video file.')
    }
  }

  // File Change event
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) processUploadedFile(file)
  }

  // Drag and Drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (!isDraggingFile) setIsDraggingFile(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    if (e.currentTarget.contains(e.relatedTarget as Node)) return
    setIsDraggingFile(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setIsDraggingFile(false)

    const file = e.dataTransfer.files?.[0]
    if (file) {
      processUploadedFile(file)
    }
  }

  const toggleMediaPlay = () => {
    if (isMediaPlaying) {
      audioEngine.pauseMedia()
      setIsMediaPlaying(false)
    } else {
      audioEngine.playMedia()
      setIsMediaPlaying(true)
    }
  }

  const handleSeekMedia = (sec: number) => {
    audioEngine.seekMedia(sec)
    setMediaCurrentTime(sec)
  }

  const handleCloseMedia = () => {
    if (isRecording) {
      videoRecorder.stopRecording()
      setIsRecording(false)
    }
    if (isTabStreaming) {
      audioEngine.stopTabAudio()
      setIsTabStreaming(false)
      setDetectedTabFreq(0)
      setTabStreamTitle('')
      if (stageVideoRef.current) {
        stageVideoRef.current.srcObject = null
      }
    }
    audioEngine.stopMedia()
    setIsMediaActive(false)
    setIsMediaPlaying(false)
    setIsVideoFile(false)
    setVideoSrc('')
    setMediaFileName('')
    setDetectedMediaFreq(0)
    setYoutubeVideoId(null)
    setYtError(null)
  }

  // Video Recording & Export Handler
  const toggleRecording = () => {
    if (isRecording) {
      videoRecorder.stopRecording()
      setIsRecording(false)
    } else {
      if (!cymaticsCanvasRef.current) {
        alert('Cymatics canvas is not ready.')
        return
      }

      // Ensure audio is playing if media exists
      if (isMediaActive && !isMediaPlaying) {
        audioEngine.playMedia()
        setIsMediaPlaying(true)
      }

      const mediaElem = audioEngine.getMediaElement()
      const videoElem = (isVideoFile && mediaElem instanceof HTMLVideoElement) ? mediaElem : (stageVideoRef.current || null)
      const audioStream = audioEngine.getAudioDestinationStream()

      const started = videoRecorder.startRecording({
        videoElement: videoElem,
        cymaticsCanvas: cymaticsCanvasRef.current,
        audioStream,
        frequency: resonantFrequency,
        noteName: getNoteName(resonantFrequency),
        onProgress: (sec) => {
          setRecordingSeconds(sec)
        },
        onComplete: (blob) => {
          const filename = `gurushake-cymatics-${Date.now()}.webm`
          VideoRecorder.downloadBlob(blob, filename)
          setIsRecording(false)
          setRecordingSeconds(0)
        }
      })

      if (started) {
        setIsRecording(true)
        setRecordingSeconds(0)
      } else {
        alert('Failed to start video recording. Please check browser permissions.')
      }
    }
  }

  // Save current pattern
  const handleSavePreset = () => {
    const defaultName = `Pattern N=${n}, M=${m} (${resonantFrequency}Hz)`
    const inputName = prompt('Save Pattern Preset\nEnter a custom title:', defaultName)
    if (inputName === null) return

    const newPreset: SavedPreset = {
      id: 'preset-' + Date.now(),
      name: inputName.trim() || defaultName,
      n,
      m,
      baseFrequency,
      particleColor,
      particleCount,
      createdAt: Date.now(),
    }

    setSavedPresets((prev) => [newPreset, ...prev])
  }

  // Load a saved preset
  const handleLoadPreset = (preset: SavedPreset) => {
    setFreqInputStr('')
    setN(preset.n)
    setM(preset.m)
    setBaseFrequency(preset.baseFrequency)
    setParticleColor(preset.particleColor)
    setParticleCount(preset.particleCount)
  }

  // Delete a saved preset
  const handleDeletePreset = (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    setSavedPresets((prev) => prev.filter((p) => p.id !== id))
  }

  const inputValue = freqInputStr !== '' ? freqInputStr : (baseFrequency === 0 ? '' : resonantFrequency)

  return (
    <main 
      className="app-container"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {/* LEFT PANEL: Frequency, Microphone & Media Visualizer */}
      <aside className="side-panel animate-fade-in">
        <div className="brand-header">
          <h1 className="brand-title">GURUSHAKE</h1>
          <div className="brand-subtitle">
            <span className="pulse-dot" />
            <span>Cymatics Engine v1.0</span>
          </div>
        </div>

        <div className="panel-content custom-scrollbar">
          {/* Editable Resonant Frequency Card */}
          <section className="stat-card">
            <div className="control-header" style={{ marginBottom: '0.25rem' }}>
              <span className="stat-label">Resonant Frequency</span>
              <span className="control-label" style={{ fontSize: '0.6rem', color: '#00f3ff' }}>Editable</span>
            </div>
            
            <div className="stat-value-group">
              <input
                type="number"
                min="0"
                max="5000"
                placeholder="0"
                value={inputValue}
                onChange={(e) => handleSetResonantFrequencyInput(e.target.value)}
                onBlur={() => setFreqInputStr('')}
                className="stat-value-input"
                title="Type any target resonant frequency in Hz (0 clears particles)"
              />
              <span className="stat-unit">Hz</span>
            </div>

            {/* Direct Slider for Resonant Frequency */}
            <div className="direct-freq-group">
              <div className="control-header">
                <span className="control-label" style={{ fontSize: '0.65rem' }}>Target Frequency Slider</span>
                <span className="control-val" style={{ fontSize: '0.65rem' }}>{resonantFrequency} Hz</span>
              </div>
              <input 
                type="range" min="0" max="3000" step="1" 
                value={resonantFrequency} 
                onChange={(e) => handleSetResonantFrequencyInput(e.target.value)} 
              />
            </div>
          </section>

          {/* Media File Input Visualizer Card */}
          <section className={`media-card ${isMediaActive ? 'active' : ''}`}>
            <div className="control-header">
              <div className="group-title" style={{ margin: 0, color: isMediaActive ? '#a855f7' : undefined }}>
                {isVideoFile ? <Video size={14} /> : <Music size={14} />}
                <span>{isVideoFile ? 'Synced Video Visualizer' : 'Audio / Video Visualizer'}</span>
              </div>
            </div>

            <input 
              type="file" 
              ref={fileInputRef} 
              accept="audio/*,video/*" 
              onChange={handleFileChange} 
              className="hidden-file-input" 
            />

            {!isMediaActive ? (
              <div 
                className={`file-dropzone ${isDraggingFile ? 'drag-over' : ''}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={handleDragOver}
                onDrop={handleDrop}
              >
                <Upload size={22} />
                <span className="file-dropzone-label">
                  {isDraggingFile ? 'Drop File to Load!' : 'Upload / Drag & Drop File'}
                </span>
                <span className="file-dropzone-sub">MP4, WEBM, MOV, MP3, WAV</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                <div className="media-info-bar">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minWidth: 0 }}>
                    {isVideoFile ? <Video size={16} style={{ color: '#a855f7', flexShrink: 0 }} /> : <FileAudio size={16} style={{ color: '#a855f7', flexShrink: 0 }} />}
                    <span className="media-filename" title={mediaFileName}>{mediaFileName}</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                    <button 
                      onClick={() => fileInputRef.current?.click()} 
                      className="toggle-badge"
                      style={{ fontSize: '0.6rem' }}
                    >
                      CHANGE
                    </button>
                    <button 
                      onClick={handleCloseMedia} 
                      className="delete-preset-btn"
                      title="Dismiss file"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>

                <div className="media-controls-row">
                  <button 
                    onClick={toggleMediaPlay}
                    className="media-mini-play-btn"
                  >
                    {isMediaPlaying ? <Pause size={16} /> : <Play size={16} />}
                  </button>

                  <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                    <input 
                      type="range"
                      min="0"
                      max={mediaDuration || 100}
                      step="0.1"
                      value={mediaCurrentTime}
                      onChange={(e) => handleSeekMedia(parseFloat(e.target.value))}
                    />
                    <div style={{ display: 'flex', justifyContent: 'space-between' }} className="media-time-text">
                      <span>{formatTime(mediaCurrentTime)}</span>
                      <span>{formatTime(mediaDuration)}</span>
                    </div>
                  </div>
                </div>

                {isMediaPlaying && (
                  <div className="mic-freq-display" style={{ borderColor: 'rgba(168, 85, 247, 0.3)' }}>
                    <div style={{ display: 'flex', flexDirection: 'column' }}>
                      <span className="control-label" style={{ fontSize: '0.6rem' }}>Playing Pitch</span>
                      <span className="mic-freq-val" style={{ color: '#a855f7' }}>
                        {detectedMediaFreq > 0 ? `${detectedMediaFreq} Hz` : 'Analyzing...'}
                      </span>
                    </div>
                    <span className="mic-note-badge" style={{ background: '#a855f7' }}>
                      {getNoteName(detectedMediaFreq)}
                    </span>
                  </div>
                )}

                {/* Download / Export Video Button */}
                <button
                  onClick={toggleRecording}
                  className={`record-export-btn ${isRecording ? 'recording' : ''}`}
                  title="Record and export the synchronized video and Cymatics pattern"
                >
                  {isRecording ? (
                    <>
                      <span className="recording-dot" />
                      <span>STOP & DOWNLOAD ({formatTime(recordingSeconds)})</span>
                    </>
                  ) : (
                    <>
                      <Download size={14} />
                      <span>RECORD & EXPORT VIDEO</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </section>

          {/* Live Microphone Input Card */}
          <section className={`mic-card ${isMicEnabled ? 'active' : ''}`}>
            <div className="control-header">
              <div className="group-title" style={{ margin: 0, color: isMicEnabled ? '#00f3ff' : undefined }}>
                <Radio size={14} className={isMicEnabled ? 'animate-pulse' : ''} />
                <span>Live Microphone Input</span>
              </div>
            </div>

            <button 
              onClick={handleToggleMic}
              className={`mic-toggle-btn ${isMicEnabled ? 'active' : ''}`}
            >
              {isMicEnabled ? <Mic size={16} /> : <MicOff size={16} />}
              <span>{isMicEnabled ? 'MIC LISTENING (ON)' : 'TURN ON MIC INPUT'}</span>
            </button>

            {isMicEnabled && (
              <div className="mic-freq-display">
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="control-label" style={{ fontSize: '0.6rem' }}>Detected Pitch</span>
                  <span className="mic-freq-val">{detectedMicFreq > 0 ? `${detectedMicFreq} Hz` : 'Listening...'}</span>
                </div>
                <span className="mic-note-badge">{getNoteName(detectedMicFreq)}</span>
              </div>
            )}
          </section>

          {/* YouTube URL Visualizer */}
          <section className="yt-url-card">
            <div className="control-header">
              <div className="group-title" style={{ margin: 0, color: '#ff0000' }}>
                <Youtube size={15} />
                <span>YouTube URL Visualizer</span>
              </div>
              {youtubeVideoId && (
                <span className="toggle-badge active" style={{ background: '#ff0000', borderColor: '#ff0000', color: '#ffffff' }}>
                  ACTIVE
                </span>
              )}
            </div>

            <form 
              onSubmit={(e) => {
                e.preventDefault()
                handleLoadYoutubeUrl()
              }}
              className="yt-input-row"
            >
              <input
                type="text"
                placeholder="Paste YouTube URL..."
                value={youtubeUrl}
                onChange={(e) => {
                  setYoutubeUrl(e.target.value)
                  if (ytError) setYtError(null)
                }}
                className="yt-input"
                disabled={isYtLoading}
              />
              <button 
                type="submit" 
                className="yt-load-btn"
                disabled={isYtLoading || !youtubeUrl.trim()}
              >
                {isYtLoading ? (
                  <>
                    <RefreshCw size={13} className="animate-spin" />
                    <span>LOAD</span>
                  </>
                ) : (
                  <>
                    <Play size={13} />
                    <span>LOAD</span>
                  </>
                )}
              </button>
            </form>

            {isYtLoading && (
              <div className="yt-status-msg yt-status-loading">
                <RefreshCw size={12} className="animate-spin" />
                <span>Extracting & loading YouTube audio...</span>
              </div>
            )}

            {ytError && (
              <div className="yt-status-msg yt-status-error">
                <X size={12} />
                <span>{ytError}</span>
              </div>
            )}

            <div className="yt-quick-chips">
              <span className="yt-chip-label">Quick Try:</span>
              <button
                type="button"
                className="yt-chip"
                onClick={() => {
                  setYoutubeUrl('https://www.youtube.com/watch?v=saJbusrHlTU')
                  handleLoadYoutubeUrl('https://www.youtube.com/watch?v=saJbusrHlTU')
                }}
              >
                432Hz Sound
              </button>
              <button
                type="button"
                className="yt-chip"
                onClick={() => {
                  setYoutubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
                  handleLoadYoutubeUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')
                }}
              >
                Synth Pop
              </button>
              <button
                type="button"
                className="yt-chip"
                onClick={() => {
                  setYoutubeUrl('https://www.youtube.com/watch?v=Q3oItpVa9fs')
                  handleLoadYoutubeUrl('https://www.youtube.com/watch?v=Q3oItpVa9fs')
                }}
              >
                Cymatics
              </button>
            </div>
          </section>

          {/* YouTube & Browser Tab Stream Input */}
          <section className={`tab-stream-card ${isTabStreaming ? 'active' : ''}`}>
            <div className="control-header">
              <div className="group-title" style={{ margin: 0, color: isTabStreaming ? '#ff0055' : undefined }}>
                <Tv size={14} className={isTabStreaming ? 'animate-pulse' : ''} />
                <span>Browser Tab Audio (Optional)</span>
              </div>
              {isTabStreaming && (
                <span className="toggle-badge active" style={{ background: '#ff0055', borderColor: '#ff0055', color: '#ffffff' }}>
                  STREAMING
                </span>
              )}
            </div>

            <button 
              onClick={handleToggleTabStream}
              className={`tab-stream-btn ${isTabStreaming ? 'active' : ''}`}
              title="Stream live audio and video from any open YouTube or browser tab"
            >
              <Cast size={16} />
              <span>{isTabStreaming ? 'STOP TAB STREAMING' : 'STREAM BROWSER TAB AUDIO'}</span>
            </button>

            {isTabStreaming && (
              <div className="mic-freq-display" style={{ borderColor: 'rgba(255, 0, 85, 0.3)' }}>
                <div style={{ display: 'flex', flexDirection: 'column' }}>
                  <span className="control-label" style={{ fontSize: '0.6rem' }}>Streaming Tone</span>
                  <span className="mic-freq-val" style={{ color: '#ff3366' }}>
                    {detectedTabFreq > 0 ? `${detectedTabFreq} Hz` : 'Listening...'}
                  </span>
                </div>
                <span className="mic-note-badge" style={{ background: '#ff0055' }}>
                  {getNoteName(detectedTabFreq)}
                </span>
              </div>
            )}
          </section>


          {/* Master Tuning */}
          <section className="control-group">
            <div className="group-title">
              <Zap size={14} />
              <span>Base Tone Tuning</span>
            </div>
            
            <div className="control-item">
              <div className="control-header">
                <span className="control-label">Base Tone</span>
                <span className="control-val">{baseFrequency}Hz</span>
              </div>
              <input 
                type="range" min="0" max="1500" step="1" 
                value={baseFrequency} 
                onChange={(e) => handleBaseFreqSliderChange(parseInt(e.target.value))} 
              />
            </div>

            <div className="preset-grid">
              {[40, 432, 528].map((freq) => (
                <button 
                  key={freq}
                  onClick={() => handleBaseFreqSliderChange(freq)}
                  className={`preset-btn ${baseFrequency === freq ? 'active' : ''}`}
                >
                  {freq} Hz
                </button>
              ))}
            </div>
          </section>

          {/* Resonant Modes */}
          <section className="control-group">
            <div className="group-title">
              <Sliders size={14} />
              <span>Resonant Modes</span>
            </div>
            
            <div className="control-item">
              <div className="control-header">
                <span className="control-label">Horizontal Pattern (N)</span>
                <span className="control-val">{n}</span>
              </div>
              <input 
                type="range" min="1" max="20" step="0.25" 
                value={n} 
                onChange={(e) => {
                  setFreqInputStr('')
                  setN(parseFloat(e.target.value))
                }} 
              />
            </div>
            
            <div className="control-item">
              <div className="control-header">
                <span className="control-label">Vertical Pattern (M)</span>
                <span className="control-val">{m}</span>
              </div>
              <input 
                type="range" min="1" max="20" step="0.25" 
                value={m} 
                onChange={(e) => {
                  setFreqInputStr('')
                  setM(parseFloat(e.target.value))
                }} 
              />
            </div>
          </section>
        </div>
      </aside>

      {/* CENTER STAGE: Centered Video Player Above Particle Board */}
      <section className={`center-stage custom-scrollbar ${((isVideoFile && videoSrc) || isTabStreaming || youtubeVideoId) ? 'with-video' : ''}`}>
        {/* Synchronized Video Player Above Plate (File, YouTube URL, or Live Tab) */}
        {((isVideoFile && videoSrc) || isTabStreaming || youtubeVideoId) && (
          <div className="stage-video-card">
            <div className="stage-video-header">
              <div className="stage-video-title">
                {youtubeVideoId ? (
                  <Youtube size={15} style={{ color: '#ff0000' }} />
                ) : (
                  <Video size={15} style={{ color: isTabStreaming ? '#ff0055' : '#a855f7' }} />
                )}
                <span>{isTabStreaming ? tabStreamTitle : mediaFileName}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span 
                  className="stage-video-badge" 
                  style={{ 
                    borderColor: youtubeVideoId ? '#ff0000' : (isTabStreaming ? '#ff0055' : undefined), 
                    color: youtubeVideoId ? '#ff0000' : (isTabStreaming ? '#ff0055' : undefined) 
                  }}
                >
                  {youtubeVideoId ? 'YOUTUBE AUDIO' : (isTabStreaming ? 'LIVE YOUTUBE STREAM' : 'SYNCED TO CYMATICS')}
                </span>
                <button 
                  onClick={handleCloseMedia}
                  className="delete-preset-btn"
                  title="Close Video"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            {youtubeVideoId ? (
              <div 
                style={{ 
                  position: 'relative', 
                  width: '100%', 
                  aspectRatio: '16/9', 
                  maxHeight: '230px', 
                  borderRadius: '10px', 
                  overflow: 'hidden', 
                  background: '#09090e', 
                  border: '1px solid rgba(255, 0, 0, 0.25)' 
                }}
              >
                <img 
                  src={`https://i.ytimg.com/vi/${youtubeVideoId}/hqdefault.jpg`} 
                  alt={mediaFileName} 
                  style={{ width: '100%', height: '100%', objectFit: 'cover', opacity: 0.85 }} 
                />
                <div 
                  style={{ 
                    position: 'absolute', 
                    inset: 0, 
                    background: 'linear-gradient(to top, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.2) 60%, transparent 100%)', 
                    display: 'flex', 
                    alignItems: 'flex-end', 
                    padding: '0.85rem' 
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', width: '100%' }}>
                    <button 
                      onClick={toggleMediaPlay} 
                      style={{ 
                        background: '#ff0000', 
                        border: 'none', 
                        borderRadius: '50%', 
                        width: '40px', 
                        height: '40px', 
                        display: 'flex', 
                        alignItems: 'center', 
                        justifyContent: 'center', 
                        cursor: 'pointer', 
                        color: '#fff', 
                        boxShadow: '0 4px 15px rgba(255,0,0,0.5)',
                        flexShrink: 0
                      }}
                      title={isMediaPlaying ? 'Pause' : 'Play'}
                    >
                      {isMediaPlaying ? <Pause size={18} /> : <Play size={18} style={{ marginLeft: '2px' }} />}
                    </button>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ color: '#fff', fontSize: '0.85rem', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {mediaFileName}
                      </div>
                      <div style={{ color: '#aaa', fontSize: '0.72rem', display: 'flex', gap: '0.5rem', alignItems: 'center', marginTop: '2px' }}>
                        <span>{formatTime(mediaCurrentTime)} / {formatTime(mediaDuration)}</span>
                        {detectedMediaFreq > 0 && (
                          <span style={{ color: '#22c55e', fontWeight: 600 }}>• {detectedMediaFreq} Hz ({getNoteName(detectedMediaFreq)})</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <video
                ref={stageVideoRef}
                src={videoSrc || undefined}
                className="stage-video-elem"
                playsInline
                autoPlay={isTabStreaming}
                muted={isTabStreaming}
                onClick={toggleMediaPlay}
              />
            )}
          </div>
        )}

        <div className="plate-wrapper">
          <CymaticsPlate 
            n={n} 
            m={m} 
            frequency={resonantFrequency} 
            isPlaying={isPlaying} 
            particleCount={particleCount}
            particleColor={particleColor}
            isRotating={isRotating}
            isPulsing={isPulsing}
            pulseTempoBpm={pulseTempoBpm}
            manualPulseTrigger={manualPulseTrigger}
            onCanvasReady={(canvas) => {
              cymaticsCanvasRef.current = canvas
            }}
          />

          {/* Full Screen Drag Overlay */}
          {isDraggingFile && (
            <div className="center-stage-drag-overlay">
              <Upload size={48} className="animate-bounce" />
              <span className="drag-overlay-title">Drop Audio or Video File Here</span>
              <span className="drag-overlay-sub">Instantly load & visualize Cymatics</span>
            </div>
          )}
        </div>
      </section>

      {/* RIGHT PANEL: Appearance, Saved Presets & Volume */}
      <aside className="side-panel animate-fade-in">
        <div className="panel-content custom-scrollbar">
          {/* Particle Color Palette */}
          <section className="control-group">
            <div className="group-title">
              <Palette size={14} />
              <span>Particle Color</span>
            </div>

            <div className="color-presets-row">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.hex}
                  title={preset.name}
                  onClick={() => setParticleColor(preset.hex)}
                  className={`color-swatch-btn ${particleColor.toLowerCase() === preset.hex.toLowerCase() ? 'active' : ''}`}
                  style={{ backgroundColor: preset.hex, color: preset.hex }}
                />
              ))}
            </div>

            <div className="color-picker-wrapper">
              <input
                type="color"
                value={particleColor}
                onChange={(e) => setParticleColor(e.target.value)}
                className="color-picker-input"
                title="Choose custom color"
              />
              <span className="color-hex-code">{particleColor}</span>
            </div>
          </section>

          {/* Particle Density */}
          <section className="control-group">
            <div className="group-title">
              <Layers size={14} />
              <span>Particle Density</span>
            </div>
            <div className="control-item">
              <div className="control-header">
                <span className="control-label">Quantity</span>
                <span className="control-val">{(particleCount / 1000).toFixed(1)}k</span>
              </div>
              <input 
                type="range" min="5000" max="200000" step="5000" 
                value={particleCount} 
                onChange={(e) => setParticleCount(parseInt(e.target.value))} 
              />
            </div>
          </section>

          {/* Rhythmic Pulse Card */}
          <section className={`pulse-card ${isPulsing ? 'active' : ''}`}>
            <div className="control-header">
              <div className="group-title" style={{ margin: 0, color: isPulsing ? '#ff7700' : undefined }}>
                <Activity size={14} className={isPulsing ? 'animate-pulse' : ''} />
                <span>Rhythmic Pulse</span>
              </div>
              <button 
                onClick={() => setIsPulsing(!isPulsing)}
                className={`toggle-badge ${isPulsing ? 'active' : ''}`}
                style={{
                  background: isPulsing ? '#ff7700' : undefined,
                  color: isPulsing ? '#000000' : undefined,
                  borderColor: isPulsing ? '#ff7700' : undefined
                }}
              >
                {isPulsing ? 'PULSE ON' : 'PULSE OFF'}
              </button>
            </div>

            {/* Manual Trigger Button */}
            <button 
              onClick={() => setManualPulseTrigger(Date.now())}
              className="pulse-trigger-btn"
              title="Scatter particles now (exact dispersion effect)"
            >
              <Sparkles size={14} />
              <span>PULSE NOW</span>
            </button>

            {/* Tempo Slider */}
            <div className="control-item" style={{ marginTop: '0.2rem' }}>
              <div className="control-header">
                <span className="control-label">Pulse Tempo</span>
                <span className="tempo-indicator">
                  {isPulsing && <span className="tempo-dot animate-pulse" />}
                  <span>{pulseTempoBpm} BPM ({(60 / pulseTempoBpm).toFixed(2)}s)</span>
                </span>
              </div>
              <input 
                type="range" min="20" max="360" step="5"
                value={pulseTempoBpm}
                onChange={(e) => setPulseTempoBpm(parseInt(e.target.value))}
              />
            </div>

            {/* Tempo Presets */}
            <div className="preset-grid">
              {[60, 180, 360].map((bpm) => (
                <button 
                  key={bpm}
                  onClick={() => setPulseTempoBpm(bpm)}
                  className={`preset-btn ${pulseTempoBpm === bpm ? 'active' : ''}`}
                  style={{
                    borderColor: pulseTempoBpm === bpm ? '#ff7700' : undefined,
                    background: pulseTempoBpm === bpm ? '#ff7700' : undefined,
                    color: pulseTempoBpm === bpm ? '#000000' : undefined
                  }}
                >
                  {bpm} BPM
                </button>
              ))}
            </div>
          </section>

          {/* Saved Patterns / Favorites Section */}
          <section className="control-group">
            <div className="group-title">
              <Bookmark size={14} />
              <span>Favorite Patterns</span>
            </div>

            <button 
              onClick={handleSavePreset}
              className="save-pattern-btn"
              title="Save current frequency and pattern parameters"
            >
              <Star size={14} fill="currentColor" />
              <span>Save Current Pattern</span>
            </button>

            <div className="saved-presets-list custom-scrollbar">
              {savedPresets.length === 0 ? (
                <div className="empty-presets-note">No saved patterns yet.</div>
              ) : (
                savedPresets.map((preset) => {
                  const presetFreq = Math.floor(preset.baseFrequency * Math.sqrt(preset.n * preset.n + preset.m * preset.m))
                  const isActive = preset.n === n && preset.m === m && preset.baseFrequency === baseFrequency && preset.particleColor === particleColor

                  return (
                    <div 
                      key={preset.id}
                      onClick={() => handleLoadPreset(preset)}
                      className={`saved-preset-card ${isActive ? 'active' : ''}`}
                      title="Click to load this pattern"
                    >
                      <div className="preset-info-left">
                        <span 
                          className="preset-color-indicator" 
                          style={{ backgroundColor: preset.particleColor, boxShadow: `0 0 6px ${preset.particleColor}` }} 
                        />
                        <div className="preset-text-meta">
                          <span className="preset-title">{preset.name}</span>
                          <span className="preset-params">N={preset.n} M={preset.m} • {presetFreq}Hz</span>
                        </div>
                      </div>

                      <button 
                        onClick={(e) => handleDeletePreset(preset.id, e)}
                        className="delete-preset-btn"
                        title="Delete preset"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )
                })
              )}
            </div>
          </section>

          {/* Plate Motion / Rotation Mode */}
          <section className="control-group">
            <div className="control-header">
              <div className="group-title" style={{ margin: 0 }}>
                <RotateCw size={14} className={isRotating ? 'animate-spin-slow' : ''} />
                <span>Plate Motion</span>
              </div>
              <button 
                onClick={() => setIsRotating(!isRotating)}
                className={`toggle-badge ${isRotating ? 'active' : ''}`}
                title={isRotating ? "Click to Keep Centered (No Rotation)" : "Click to Enable Slow Rotation"}
              >
                {isRotating ? 'SLOW ROTATE' : 'CENTERED (STATIC)'}
              </button>
            </div>
          </section>

          {/* Volume Section */}
          <section className="control-group">
            <div className="control-header">
              <div className="group-title" style={{ margin: 0 }}>
                <Volume2 size={14} />
                <span>Master Volume</span>
              </div>
              <button 
                onClick={() => setIsAudioEnabled(!isAudioEnabled)}
                className={`toggle-badge ${isAudioEnabled ? 'active' : ''}`}
              >
                {isAudioEnabled ? 'AUDIO ON' : 'AUDIO OFF'}
              </button>
            </div>
            <input 
              type="range" min="0" max="0.5" step="0.01" 
              value={volume} 
              onChange={(e) => setVolume(parseFloat(e.target.value))} 
              disabled={!isAudioEnabled}
              style={{ opacity: isAudioEnabled ? 1 : 0.4 }}
            />
          </section>
        </div>

        {/* Footer Actions */}
        <div className="panel-footer">
          <div className="action-buttons-row">
            <button 
              onClick={() => setIsPlaying(!isPlaying)}
              className="play-btn"
              title={isPlaying ? "Pause Engine" : "Play Engine"}
            >
              {isPlaying ? <Pause size={20} /> : <Play size={20} />}
            </button>
            <button 
              onClick={handleReset}
              className="reset-btn"
              title="Reset Particles"
            >
              <RefreshCw size={18} />
            </button>
            <button 
              onClick={() => setIsRotating(!isRotating)}
              className={`reset-btn ${isRotating ? 'active' : ''}`}
              title={isRotating ? "Rotation: ON (Click for Centered Static)" : "Rotation: OFF (Centered Static Vibration)"}
              style={{
                borderColor: isRotating ? '#00f3ff' : undefined,
                color: isRotating ? '#00f3ff' : undefined,
                background: isRotating ? 'rgba(0, 243, 255, 0.15)' : undefined
              }}
            >
              <RotateCw size={18} className={isRotating ? 'animate-spin-slow' : ''} />
            </button>
          </div>
        </div>
      </aside>
    </main>
  )
}

export default App
