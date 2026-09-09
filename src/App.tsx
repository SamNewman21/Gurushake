import { useState, useCallback, useEffect, useRef } from 'react'
import { Play, Pause, RefreshCw, Layers, Sliders, Volume2, Zap, Palette, Star, Trash2, Bookmark, Mic, MicOff, Radio, Upload, Music, FileAudio, Video, Download, X, RotateCw, Activity, Sparkles, Youtube, Scaling, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, ChevronDown, ChevronUp, ArrowLeftRight, GripVertical, Home } from 'lucide-react'


import { CymaticsPlate } from './components/CymaticsPlate'
import { WelcomePage } from './components/WelcomePage'
import { audioEngine } from './lib/AudioEngine'
import { videoRecorder, VideoRecorder, type VideoQuality, type AspectRatio, type VideoFormat } from './lib/VideoRecorder'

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
  const [recordQuality, setRecordQuality] = useState<VideoQuality>(() => {
    return (localStorage.getItem('gurushake_rec_quality') as VideoQuality) || '1080p'
  })
  const [recordAspect, setRecordAspect] = useState<AspectRatio>(() => {
    return (localStorage.getItem('gurushake_rec_aspect') as AspectRatio) || '1:1'
  })
  const [recordOverlay, setRecordOverlay] = useState<boolean>(() => {
    const saved = localStorage.getItem('gurushake_rec_overlay')
    return saved !== null ? saved === 'true' : true
  })
  const [recordFormat, setRecordFormat] = useState<VideoFormat>(() => {
    return (localStorage.getItem('gurushake_rec_format') as VideoFormat) || 'webm'
  })

  // Recording Volume state (0.0 to 1.5, default 1.0 = 100%)
  const [recordingVolume, setRecordingVolume] = useState<number>(() => {
    const saved = localStorage.getItem('gurushake_rec_volume')
    return saved !== null ? parseFloat(saved) : 1.0
  })

  // Sync recording volume with AudioEngine
  useEffect(() => {
    audioEngine.setRecordingVolume(recordingVolume)
  }, [recordingVolume])

  const handleRecordingVolumeChange = (val: number) => {
    const clamped = Math.max(0, Math.min(1.5, Math.round(val * 100) / 100))
    setRecordingVolume(clamped)
    try {
      localStorage.setItem('gurushake_rec_volume', clamped.toString())
    } catch (e) {
      console.error(e)
    }
  }

  // Plate Motion: default false (centered, vibrating only)
  const [isRotating, setIsRotating] = useState<boolean>(false)

  // Board Size / Scale (0.5 to 1.5)
  const [plateScale, setPlateScale] = useState<number>(1.0)

  // Rhythmic Pulse & Tempo state
  const [isPulsing, setIsPulsing] = useState<boolean>(false)
  const [pulseTempoBpm, setPulseTempoBpm] = useState<number>(60)
  const [manualPulseTrigger, setManualPulseTrigger] = useState<number>(0)

  // Welcome page state with localStorage persistence
  const [skipWelcomeOnStartup, setSkipWelcomeOnStartup] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gurushake_skip_welcome') === 'true'
    } catch {
      return false
    }
  })
  const [showWelcome, setShowWelcome] = useState<boolean>(() => !skipWelcomeOnStartup)

  // Collapsible Side Panels state with localStorage persistence
  const [isLeftCollapsed, setIsLeftCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gurushake_left_collapsed') === 'true'
    } catch {
      return false
    }
  })

  const [isRightCollapsed, setIsRightCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gurushake_right_collapsed') === 'true'
    } catch {
      return false
    }
  })

  useEffect(() => {
    try {
      localStorage.setItem('gurushake_left_collapsed', isLeftCollapsed ? 'true' : 'false')
    } catch {}
  }, [isLeftCollapsed])

  useEffect(() => {
    try {
      localStorage.setItem('gurushake_right_collapsed', isRightCollapsed ? 'true' : 'false')
    } catch {}
  }, [isRightCollapsed])

  // Keyboard shortcuts: '[' to toggle Left Panel, ']' to toggle Right Panel, '\' for cinema mode
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const activeTag = document.activeElement?.tagName.toLowerCase()
      if (activeTag === 'input' || activeTag === 'textarea' || (document.activeElement as HTMLElement)?.isContentEditable) {
        return
      }

      if (e.key === 'h' || e.key === 'H') {
        setShowWelcome((prev) => !prev)
      } else if (e.key === '[') {
        setIsLeftCollapsed((prev) => !prev)
      } else if (e.key === ']') {
        setIsRightCollapsed((prev) => !prev)
      } else if (e.key === '\\') {
        setIsLeftCollapsed((prev) => {
          const next = !prev
          setIsRightCollapsed(next)
          return next
        })
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  // Collapsible cards state with localStorage persistence
  const [collapsedCards, setCollapsedCards] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem('gurushake_collapsed_cards')
      if (saved) return JSON.parse(saved)
    } catch {}
    return {
      'card-freq': false,
      'card-media': false,
      'card-mic': false,
      'card-yt': false,
      'card-export': false,
      'card-tone': false,
      'card-modes': false,
      'card-color': false,
      'card-density': false,
      'card-board': false,
      'card-pulse': false,
      'card-presets': false,
      'card-motion': false,
      'card-volume': false,
    }
  })

  const toggleCard = (cardId: string) => {
    setCollapsedCards((prev) => {
      const next = { ...prev, [cardId]: !prev[cardId] }
      try {
        localStorage.setItem('gurushake_collapsed_cards', JSON.stringify(next))
      } catch {}
      return next
    })
  }

  const toggleAllInPanel = (panel: 'left' | 'right', collapse: boolean) => {
    setCollapsedCards((prev) => {
      const next = { ...prev }
      const keys = panel === 'left' 
        ? ['card-freq', 'card-media', 'card-mic', 'card-yt', 'card-export', 'card-tone', 'card-modes']
        : ['card-color', 'card-density', 'card-board', 'card-pulse', 'card-presets', 'card-motion', 'card-volume']
      keys.forEach((k) => {
        next[k] = collapse
      })
      try {
        localStorage.setItem('gurushake_collapsed_cards', JSON.stringify(next))
      } catch {}
      return next
    })
  }

  // Panel placement / Swapped sides state with localStorage persistence
  const [isPanelsSwapped, setIsPanelsSwapped] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gurushake_panels_swapped') === 'true'
    } catch {
      return false
    }
  })

  const toggleSwapSides = () => {
    setIsPanelsSwapped((prev) => {
      const next = !prev
      try {
        localStorage.setItem('gurushake_panels_swapped', next ? 'true' : 'false')
      } catch {}
      return next
    })
  }

  // Card Order state with localStorage persistence
  const DEFAULT_LEFT_CARDS = ['card-freq', 'card-media', 'card-mic', 'card-yt', 'card-export', 'card-tone', 'card-modes']
  const DEFAULT_RIGHT_CARDS = ['card-color', 'card-density', 'card-board', 'card-pulse', 'card-presets', 'card-motion', 'card-volume']

  const [leftCardOrder, setLeftCardOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('gurushake_left_card_order')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          const existing = new Set(parsed)
          const missing = DEFAULT_LEFT_CARDS.filter((c) => !existing.has(c))
          return [...parsed.filter((c) => DEFAULT_LEFT_CARDS.includes(c)), ...missing]
        }
      }
    } catch {}
    return DEFAULT_LEFT_CARDS
  })

  const [rightCardOrder, setRightCardOrder] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('gurushake_right_card_order')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          const existing = new Set(parsed)
          const missing = DEFAULT_RIGHT_CARDS.filter((c) => !existing.has(c))
          return [...parsed.filter((c) => DEFAULT_RIGHT_CARDS.includes(c)), ...missing]
        }
      }
    } catch {}
    return DEFAULT_RIGHT_CARDS
  })

  // Card drag and drop state
  const [draggedCard, setDraggedCard] = useState<{ panel: 'left' | 'right'; id: string } | null>(null)
  const [dragOverCardId, setDragOverCardId] = useState<string | null>(null)

  const handleCardDragStart = (panel: 'left' | 'right', id: string, e: React.DragEvent) => {
    e.stopPropagation()
    setDraggedCard({ panel, id })
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('text/plain', id)
  }

  const handleCardDragOver = (id: string, e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer.dropEffect = 'move'
    if (dragOverCardId !== id) {
      setDragOverCardId(id)
    }
  }

  const handleCardDrop = (panel: 'left' | 'right', targetId: string, e: React.DragEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setDragOverCardId(null)
    if (!draggedCard || draggedCard.panel !== panel || draggedCard.id === targetId) {
      return
    }
    const order = panel === 'left' ? [...leftCardOrder] : [...rightCardOrder]
    const fromIdx = order.indexOf(draggedCard.id)
    const toIdx = order.indexOf(targetId)
    if (fromIdx === -1 || toIdx === -1) return

    order.splice(fromIdx, 1)
    order.splice(toIdx, 0, draggedCard.id)

    if (panel === 'left') {
      setLeftCardOrder(order)
      try { localStorage.setItem('gurushake_left_card_order', JSON.stringify(order)) } catch {}
    } else {
      setRightCardOrder(order)
      try { localStorage.setItem('gurushake_right_card_order', JSON.stringify(order)) } catch {}
    }
    setDraggedCard(null)
  }

  const moveCard = (panel: 'left' | 'right', id: string, direction: 'up' | 'down') => {
    const order = panel === 'left' ? [...leftCardOrder] : [...rightCardOrder]
    const idx = order.indexOf(id)
    if (idx === -1) return
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1
    if (targetIdx < 0 || targetIdx >= order.length) return

    const [item] = order.splice(idx, 1)
    order.splice(targetIdx, 0, item)

    if (panel === 'left') {
      setLeftCardOrder(order)
      try { localStorage.setItem('gurushake_left_card_order', JSON.stringify(order)) } catch {}
    } else {
      setRightCardOrder(order)
      try { localStorage.setItem('gurushake_right_card_order', JSON.stringify(order)) } catch {}
    }
  }

  const resetCardOrder = (panel: 'left' | 'right') => {
    if (panel === 'left') {
      setLeftCardOrder(DEFAULT_LEFT_CARDS)
      try { localStorage.setItem('gurushake_left_card_order', JSON.stringify(DEFAULT_LEFT_CARDS)) } catch {}
    } else {
      setRightCardOrder(DEFAULT_RIGHT_CARDS)
      try { localStorage.setItem('gurushake_right_card_order', JSON.stringify(DEFAULT_RIGHT_CARDS)) } catch {}
    }
  }

  const renderCardReorderHandle = (panel: 'left' | 'right', cardId: string) => (
    <div 
      className="card-drag-handle" 
      draggable 
      onDragStart={(e) => handleCardDragStart(panel, cardId, e)}
      title="Drag to reorder card"
      onClick={(e) => e.stopPropagation()}
    >
      <GripVertical size={13} />
    </div>
  )

  const renderCardReorderButtons = (panel: 'left' | 'right', cardId: string, index: number, total: number) => (
    <div className="card-reorder-actions" onClick={(e) => e.stopPropagation()}>
      <button 
        type="button"
        className="card-reorder-btn" 
        title="Move card up"
        disabled={index === 0}
        onClick={() => moveCard(panel, cardId, 'up')}
      >
        <ChevronUp size={11} />
      </button>
      <button 
        type="button"
        className="card-reorder-btn" 
        title="Move card down"
        disabled={index === total - 1}
        onClick={() => moveCard(panel, cardId, 'down')}
      >
        <ChevronDown size={11} />
      </button>
    </div>
  )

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

  // 12 Harmonic Cymatics Modes for Chromatic Notes (C through B)
  // Each note produces an asymmetrical (N != M), aesthetically striking Chladni geometry
  const NOTE_CHLADNI_MODES: ReadonlyArray<[number, number]> = [
    [2, 3],   // 0: C  - Classic nodal oval cell
    [2, 4],   // 1: C# - 4-petal cloverleaf
    [3, 4],   // 2: D  - 6-point star geometry
    [3, 5],   // 3: D# - Concentric hexagon
    [4, 5],   // 4: E  - Octagonal symmetry
    [4, 6],   // 5: F  - Intersecting Celtic cross
    [3, 6],   // 6: F# - Tri-lobe clover
    [5, 6],   // 7: G  - Circular mandala
    [5, 7],   // 8: G# - Concentric flower petals
    [6, 7],   // 9: A  - Radiant high harmonic star
    [4, 7],   // 10: A# - 8-pointed starburst
    [6, 8],   // 11: B  - Complex fine-grain crystal lattice
  ]

  // Audio Track / Mic Accurate Resonant Mode Calculation
  const handleAudioTrackPitch = (pitchHz: number) => {
    if (pitchHz <= 0) return

    // Derive precise chromatic note and octave from frequency
    const midi = Math.round(12 * Math.log2(pitchHz / 440) + 69)
    const noteIndex = ((midi % 12) + 12) % 12
    const octave = Math.floor(midi / 12) - 1

    // Scale mode density with octave (bass notes are bolder, high notes are more intricate)
    const clampedOctave = Math.max(1, Math.min(6, octave))
    const octaveOffset = clampedOctave <= 2 ? 0 : (clampedOctave <= 4 ? 1 : 2)

    const baseMode = NOTE_CHLADNI_MODES[noteIndex]
    const newN = baseMode[0] + octaveOffset
    const newM = baseMode[1] + octaveOffset

    // Dynamically calculate exact baseFrequency so resonantFrequency matches pitchHz precisely!
    const modeMagnitude = Math.sqrt(newN * newN + newM * newM)
    const exactBase = Math.max(1, Math.round(pitchHz / modeMagnitude))

    setN(newN)
    setM(newM)
    setBaseFrequency(exactBase)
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

  // YouTube URL Audio extraction & playback handler
  const handleLoadYoutubeUrl = async (overrideUrl?: string) => {
    const targetUrl = (overrideUrl || youtubeUrl).trim()
    if (!targetUrl) {
      setYtError('Please enter a YouTube video URL or ID')
      return
    }

    setYtError(null)
    setIsYtLoading(true)

    // Stop active mic if running
    if (isMicEnabled) {
      audioEngine.stopMic()
      setIsMicEnabled(false)
      setDetectedMicFreq(0)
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
      // Fetch audio as Blob and load via loadMediaFile for zero-latency, reliable playback
      const audioRes = await fetch(data.audioUrl)
      if (!audioRes.ok) {
        throw new Error(`Failed to retrieve audio stream (${audioRes.status})`)
      }
      const audioBlob = await audioRes.blob()
      const ext = audioBlob.type.includes('webm') ? 'webm' : 'm4a'
      const audioFile = new File([audioBlob], `${data.title}.${ext}`, { type: audioBlob.type || 'audio/mp4' })

      const engineRes = audioEngine.loadMediaFile(
        audioFile,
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
      } else if (!isMediaActive && !isPlaying && isAudioEnabled) {
        audioEngine.start(n, m)
      }

      const audioStream = audioEngine.getAudioDestinationStream()

      const started = videoRecorder.startRecording({
        cymaticsCanvas: cymaticsCanvasRef.current,
        audioStream,
        frequency: resonantFrequency,
        noteName: getNoteName(resonantFrequency),
        quality: recordQuality,
        aspectRatio: recordAspect,
        format: recordFormat,
        showOverlay: recordOverlay,
        onProgress: (sec) => {
          setRecordingSeconds(sec)
        },
        onComplete: (blob, ext = 'webm') => {
          const aspectSlug = recordAspect.replace(':', 'x')
          const filename = `gurushake-${recordQuality}-${aspectSlug}-${Date.now()}.${ext}`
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

  // Welcome page handlers
  const handleToggleSkipWelcome = (skip: boolean) => {
    setSkipWelcomeOnStartup(skip)
    try {
      if (skip) {
        localStorage.setItem('gurushake_skip_welcome', 'true')
      } else {
        localStorage.removeItem('gurushake_skip_welcome')
      }
    } catch (e) {
      console.warn('Could not save welcome preference to localStorage', e)
    }
  }

  const handleEnterFromWelcome = (action: 'default' | '432hz' | 'youtube' | 'mic' = 'default') => {
    setShowWelcome(false)
    if (action === '432hz') {
      setBaseFrequency(432)
      setN(3)
      setM(3)
      setParticleColor('#00f3ff')
      setIsPlaying(true)
      setIsAudioEnabled(true)
    } else if (action === 'youtube') {
      const demoUrl = 'https://www.youtube.com/watch?v=Q3oItpVa9fs'
      setYoutubeUrl(demoUrl)
      handleLoadYoutubeUrl(demoUrl)
    } else if (action === 'mic') {
      handleToggleMic()
    }
  }

  const inputValue = freqInputStr !== '' ? freqInputStr : (baseFrequency === 0 ? '' : resonantFrequency)

  const renderLeftCard = (cardId: string, index: number) => {
    const total = leftCardOrder.length
    switch (cardId) {
      case 'card-freq':
        return (
          <section 
            key="card-freq"
            className={`stat-card ${collapsedCards['card-freq'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-freq' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-freq', e)}
            onDrop={(e) => handleCardDrop('left', 'card-freq', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-freq')}>
              <div className="card-header-left">
                {renderCardReorderHandle('left', 'card-freq')}
                <span className="card-title-text">
                  <Activity size={13} style={{ color: '#00f3ff' }} />
                  <span>Resonant Frequency</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('left', 'card-freq', index, total)}
                {collapsedCards['card-freq'] ? (
                  <span className="card-collapsed-summary">{resonantFrequency} Hz</span>
                ) : (
                  <span className="control-label" style={{ fontSize: '0.6rem', color: '#00f3ff' }}>Editable</span>
                )}
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-freq'] ? 'collapsed' : ''}`} />
              </div>
            </div>
            
            {!collapsedCards['card-freq'] && (
              <div className="card-body">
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
              </div>
            )}
          </section>
        )

      case 'card-media':
        return (
          <section 
            key="card-media"
            className={`media-card ${isMediaActive ? 'active' : ''} ${collapsedCards['card-media'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-media' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-media', e)}
            onDrop={(e) => handleCardDrop('left', 'card-media', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-media')}>
              <div className="card-header-left">
                {renderCardReorderHandle('left', 'card-media')}
                <span className="card-title-text" style={{ color: isMediaActive ? '#a855f7' : undefined }}>
                  {isVideoFile ? <Video size={14} /> : <Music size={14} />}
                  <span>{isVideoFile ? 'Synced Video Visualizer' : 'Audio / Video Visualizer'}</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('left', 'card-media', index, total)}
                {isMediaActive && (
                  <span className="toggle-badge active" style={{ fontSize: '0.58rem', background: '#a855f7', borderColor: '#a855f7', color: '#fff' }}>
                    {isMediaPlaying ? 'PLAYING' : 'LOADED'}
                  </span>
                )}
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-media'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            <input 
              type="file" 
              ref={fileInputRef} 
              accept="audio/*,video/*" 
              onChange={handleFileChange} 
              className="hidden-file-input" 
            />

            {!collapsedCards['card-media'] && (
              <div className="card-body">
                {!isMediaActive ? (
                  <div 
                    className={`file-dropzone ${isDraggingFile ? 'drag-over' : ''}`}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                  >
                    <Upload size={22} className="dropzone-icon" />
                    <span className="dropzone-text">Click or drag & drop audio / video</span>
                    <span className="dropzone-sub">MP3, WAV, FLAC, MP4, WEBM</span>
                  </div>
                ) : (
                  <div className="media-playback-box">
                    <div className="media-track-info">
                      <div className="media-track-icon-wrapper">
                        {isVideoFile ? <Video size={16} /> : <FileAudio size={16} />}
                      </div>
                      <div className="media-track-meta">
                        <span className="media-filename" title={mediaFileName}>{mediaFileName}</span>
                        <div className="media-meta-row">
                          <span className="media-freq-indicator">
                            {detectedMediaFreq > 0 ? `${detectedMediaFreq} Hz (${getNoteName(detectedMediaFreq)})` : 'Calculating...'}
                          </span>
                          <span className="media-time-indicator">
                            {formatTime(mediaCurrentTime)} / {formatTime(mediaDuration)}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="media-timeline-wrapper">
                      <input 
                        type="range"
                        min="0"
                        max={mediaDuration || 100}
                        step="0.1"
                        value={mediaCurrentTime}
                        onChange={(e) => handleSeekMedia(parseFloat(e.target.value))}
                        className="media-scrubber"
                      />
                    </div>

                    <div className="media-controls-row">
                      <button 
                        onClick={toggleMediaPlay}
                        className={`media-ctrl-btn ${isMediaPlaying ? 'playing' : ''}`}
                        title={isMediaPlaying ? 'Pause File' : 'Play File'}
                      >
                        {isMediaPlaying ? <Pause size={16} /> : <Play size={16} />}
                        <span>{isMediaPlaying ? 'Pause' : 'Play'}</span>
                      </button>

                      <button 
                        onClick={handleCloseMedia}
                        className="media-close-btn"
                        title="Close File"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    {/* Integrated Quick Export Button for Synced Audio/Video */}
                    <div className="media-export-action-divider" />
                    <button
                      onClick={toggleRecording}
                      className={`record-export-btn ${isRecording ? 'recording' : ''}`}
                      title={isRecording ? 'Stop and download HD video' : 'Record this synced media file with Cymatics'}
                      style={{ marginTop: '0.2rem' }}
                    >
                      {isRecording ? (
                        <>
                          <span className="recording-dot" />
                          <span>STOP & DOWNLOAD ({formatTime(recordingSeconds)})</span>
                        </>
                      ) : (
                        <>
                          <Download size={14} />
                          <span>RECORD {recordQuality.toUpperCase()} VIDEO</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        )

      case 'card-mic':
        return (
          <section 
            key="card-mic"
            className={`mic-card ${isMicEnabled ? 'active' : ''} ${collapsedCards['card-mic'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-mic' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-mic', e)}
            onDrop={(e) => handleCardDrop('left', 'card-mic', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-mic')}>
              <div className="card-header-left">
                {renderCardReorderHandle('left', 'card-mic')}
                <span className="card-title-text" style={{ color: isMicEnabled ? '#00f3ff' : undefined }}>
                  <Radio size={14} className={isMicEnabled ? 'animate-pulse' : ''} />
                  <span>Live Microphone Input</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('left', 'card-mic', index, total)}
                {isMicEnabled && (
                  <span className="toggle-badge active" style={{ fontSize: '0.58rem' }}>
                    {detectedMicFreq > 0 ? `${detectedMicFreq} Hz` : 'ON'}
                  </span>
                )}
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-mic'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            {!collapsedCards['card-mic'] && (
              <div className="card-body">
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
              </div>
            )}
          </section>
        )

      case 'card-yt':
        return (
          <section 
            key="card-yt"
            className={`yt-url-card ${collapsedCards['card-yt'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-yt' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-yt', e)}
            onDrop={(e) => handleCardDrop('left', 'card-yt', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-yt')}>
              <div className="card-header-left">
                {renderCardReorderHandle('left', 'card-yt')}
                <span className="card-title-text" style={{ color: '#ff0000' }}>
                  <Youtube size={14} />
                  <span>YouTube URL Visualizer</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('left', 'card-yt', index, total)}
                {youtubeVideoId && (
                  <span className="toggle-badge active" style={{ background: '#ff0000', borderColor: '#ff0000', color: '#ffffff', fontSize: '0.58rem' }}>
                    ACTIVE
                  </span>
                )}
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-yt'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            {!collapsedCards['card-yt'] && (
              <div className="card-body">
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
              </div>
            )}
          </section>
        )

      case 'card-export':
        return (
          <section 
            key="card-export"
            className={`export-card ${isRecording ? 'recording' : ''} ${collapsedCards['card-export'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-export' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-export', e)}
            onDrop={(e) => handleCardDrop('left', 'card-export', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-export')}>
              <div className="card-header-left">
                {renderCardReorderHandle('left', 'card-export')}
                <span className="card-title-text" style={{ color: isRecording ? '#ef4444' : '#00f3ff' }}>
                  <Video size={14} className={isRecording ? 'animate-pulse' : ''} />
                  <span>HD Video Export</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('left', 'card-export', index, total)}
                <span className="control-label" style={{ fontSize: '0.62rem', color: '#00f3ff', fontWeight: 700 }}>
                  {isRecording ? `REC ${formatTime(recordingSeconds)}` : `${recordQuality.toUpperCase()} • 60 FPS`}
                </span>
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-export'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            {!collapsedCards['card-export'] && (
              <div className="card-body">
                {/* Quality Selector */}
                <div className="export-setting-group">
                  <div className="control-header">
                    <span className="control-label">Video Quality</span>
                    <span className="control-val" style={{ color: '#00f3ff' }}>{recordQuality.toUpperCase()}</span>
                  </div>
                  <div className="quality-pill-group">
                    {(['720p', '1080p', '4k'] as VideoQuality[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        className={`quality-pill ${recordQuality === q ? 'active' : ''}`}
                        onClick={() => {
                          setRecordQuality(q)
                          try { localStorage.setItem('gurushake_rec_quality', q) } catch (e) { console.error(e) }
                        }}
                        disabled={isRecording}
                      >
                        {q.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Aspect Ratio Selector */}
                <div className="export-setting-group">
                  <div className="control-header">
                    <span className="control-label">Aspect Ratio</span>
                    <span className="control-val">{recordAspect}</span>
                  </div>
                  <div className="quality-pill-group">
                    {(['1:1', '16:9', '9:16'] as AspectRatio[]).map((aspect) => (
                      <button
                        key={aspect}
                        type="button"
                        className={`quality-pill ${recordAspect === aspect ? 'active' : ''}`}
                        onClick={() => {
                          setRecordAspect(aspect)
                          try { localStorage.setItem('gurushake_rec_aspect', aspect) } catch (e) { console.error(e) }
                        }}
                        disabled={isRecording}
                      >
                        {aspect}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Watermark & Format row */}
                <div className="export-setting-group">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                    <span className="control-label">Format</span>
                    <div className="format-toggle-group">
                      {(['webm', 'mp4'] as VideoFormat[]).map((fmt) => (
                        <button
                          key={fmt}
                          type="button"
                          className={`format-pill ${recordFormat === fmt ? 'active' : ''}`}
                          onClick={() => {
                            setRecordFormat(fmt)
                            try { localStorage.setItem('gurushake_rec_format', fmt) } catch (e) { console.error(e) }
                          }}
                          disabled={isRecording}
                        >
                          {fmt.toUpperCase()}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="control-label">Branding Overlay</span>
                    <button
                      type="button"
                      className={`toggle-badge ${recordOverlay ? 'active' : ''}`}
                      onClick={() => {
                        const next = !recordOverlay
                        setRecordOverlay(next)
                        try { localStorage.setItem('gurushake_rec_overlay', next.toString()) } catch (e) { console.error(e) }
                      }}
                      disabled={isRecording}
                      style={{ fontSize: '0.62rem' }}
                    >
                      {recordOverlay ? 'WATERMARK ON' : 'CLEAN (OFF)'}
                    </button>
                  </div>
                </div>

                {/* Recording Audio Volume Control */}
                <div className="export-setting-group">
                  <div className="control-header">
                    <span className="control-label">Recording Audio Volume</span>
                    <span className="control-val" style={{ color: recordingVolume === 0 ? '#ef4444' : '#00f3ff' }}>
                      {recordingVolume === 0 ? 'Muted (0%)' : `${Math.round(recordingVolume * 100)}%`}
                    </span>
                  </div>
                  <div className="rec-vol-slider-row">
                    <input
                      type="range"
                      min="0"
                      max="1.5"
                      step="0.05"
                      value={recordingVolume}
                      onChange={(e) => handleRecordingVolumeChange(parseFloat(e.target.value))}
                      className="rec-vol-slider"
                      title="Adjust the audio volume of the exported video file (0% to 150%)"
                    />
                  </div>
                  <div className="quality-pill-group" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                    {[
                      { label: 'Mute', val: 0 },
                      { label: '50%', val: 0.5 },
                      { label: '100%', val: 1.0 },
                      { label: '150%', val: 1.5 },
                    ].map((item) => (
                      <button
                        key={item.label}
                        type="button"
                        className={`quality-pill ${Math.abs(recordingVolume - item.val) < 0.01 ? 'active' : ''}`}
                        onClick={() => handleRecordingVolumeChange(item.val)}
                        disabled={isRecording}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Main Record Action Button */}
                <button
                  onClick={toggleRecording}
                  className={`record-export-btn ${isRecording ? 'recording' : ''}`}
                  title={isRecording ? 'Stop and download HD video' : 'Start recording the Cymatics board in high definition'}
                >
                  {isRecording ? (
                    <>
                      <span className="recording-dot" />
                      <span>STOP & DOWNLOAD ({formatTime(recordingSeconds)})</span>
                    </>
                  ) : (
                    <>
                      <Download size={14} />
                      <span>RECORD & EXPORT {recordQuality.toUpperCase()}</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </section>
        )

      case 'card-tone':
        return (
          <section 
            key="card-tone"
            className={`control-group ${collapsedCards['card-tone'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-tone' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-tone', e)}
            onDrop={(e) => handleCardDrop('left', 'card-tone', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-tone')}>
              <div className="card-header-left">
                {renderCardReorderHandle('left', 'card-tone')}
                <span className="card-title-text">
                  <Zap size={14} />
                  <span>Base Tone Tuning</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('left', 'card-tone', index, total)}
                <span className="card-collapsed-summary">{baseFrequency} Hz</span>
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-tone'] ? 'collapsed' : ''}`} />
              </div>
            </div>
            
            {!collapsedCards['card-tone'] && (
              <div className="card-body">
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
              </div>
            )}
          </section>
        )

      case 'card-modes':
        return (
          <section 
            key="card-modes"
            className={`control-group ${collapsedCards['card-modes'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-modes' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-modes', e)}
            onDrop={(e) => handleCardDrop('left', 'card-modes', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-modes')}>
              <div className="card-header-left">
                {renderCardReorderHandle('left', 'card-modes')}
                <span className="card-title-text">
                  <Sliders size={14} />
                  <span>Resonant Modes</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('left', 'card-modes', index, total)}
                <span className="card-collapsed-summary">({n}, {m})</span>
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-modes'] ? 'collapsed' : ''}`} />
              </div>
            </div>
            
            {!collapsedCards['card-modes'] && (
              <div className="card-body">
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
              </div>
            )}
          </section>
        )

      default:
        return null
    }
  }

  const renderRightCard = (cardId: string, index: number) => {
    const total = rightCardOrder.length
    switch (cardId) {
      case 'card-color':
        return (
          <section 
            key="card-color"
            className={`control-group ${collapsedCards['card-color'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-color' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-color', e)}
            onDrop={(e) => handleCardDrop('right', 'card-color', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-color')}>
              <div className="card-header-left">
                {renderCardReorderHandle('right', 'card-color')}
                <span className="card-title-text">
                  <Palette size={14} />
                  <span>Particle Color</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('right', 'card-color', index, total)}
                <span 
                  style={{ 
                    width: 13, 
                    height: 13, 
                    borderRadius: '50%', 
                    backgroundColor: particleColor, 
                    boxShadow: `0 0 6px ${particleColor}`,
                    display: 'inline-block'
                  }} 
                />
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-color'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            {!collapsedCards['card-color'] && (
              <div className="card-body">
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
                  />
                  <span className="color-hex-code">{particleColor}</span>
                </div>
              </div>
            )}
          </section>
        )

      case 'card-density':
        return (
          <section 
            key="card-density"
            className={`control-group ${collapsedCards['card-density'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-density' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-density', e)}
            onDrop={(e) => handleCardDrop('right', 'card-density', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-density')}>
              <div className="card-header-left">
                {renderCardReorderHandle('right', 'card-density')}
                <span className="card-title-text">
                  <Layers size={14} />
                  <span>Particle Density</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('right', 'card-density', index, total)}
                <span className="card-collapsed-summary">{(particleCount / 1000).toFixed(1)}k</span>
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-density'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            {!collapsedCards['card-density'] && (
              <div className="card-body">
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
              </div>
            )}
          </section>
        )

      case 'card-board':
        return (
          <section 
            key="card-board"
            className={`control-group ${collapsedCards['card-board'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-board' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-board', e)}
            onDrop={(e) => handleCardDrop('right', 'card-board', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-board')}>
              <div className="card-header-left">
                {renderCardReorderHandle('right', 'card-board')}
                <span className="card-title-text">
                  <Scaling size={14} />
                  <span>Board Size</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('right', 'card-board', index, total)}
                <span className="card-collapsed-summary">{Math.round(plateScale * 100)}%</span>
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-board'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            {!collapsedCards['card-board'] && (
              <div className="card-body">
                <div className="control-item">
                  <div className="control-header">
                    <span className="control-label">Scale</span>
                    <span className="control-val">{Math.round(plateScale * 100)}%</span>
                  </div>
                  <input 
                    type="range" 
                    min="0.5" 
                    max="1.5" 
                    step="0.05" 
                    value={plateScale} 
                    onChange={(e) => setPlateScale(parseFloat(e.target.value))} 
                  />
                </div>
                <div className="size-presets-row">
                  {[
                    { label: '70%', val: 0.7 },
                    { label: 'Default', val: 1.0 },
                    { label: '125%', val: 1.25 },
                    { label: '150%', val: 1.5 },
                  ].map((preset) => (
                    <button
                      key={preset.val}
                      onClick={() => setPlateScale(preset.val)}
                      className={`preset-pill-btn ${plateScale === preset.val ? 'active' : ''}`}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>
        )

      case 'card-pulse':
        return (
          <section 
            key="card-pulse"
            className={`pulse-card ${isPulsing ? 'active' : ''} ${collapsedCards['card-pulse'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-pulse' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-pulse', e)}
            onDrop={(e) => handleCardDrop('right', 'card-pulse', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-pulse')}>
              <div className="card-header-left">
                {renderCardReorderHandle('right', 'card-pulse')}
                <span className="card-title-text" style={{ color: isPulsing ? '#ff7700' : undefined }}>
                  <Activity size={14} className={isPulsing ? 'animate-pulse' : ''} />
                  <span>Rhythmic Pulse</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('right', 'card-pulse', index, total)}
                <button 
                  onClick={(e) => {
                    e.stopPropagation()
                    setIsPulsing(!isPulsing)
                  }}
                  className={`toggle-badge ${isPulsing ? 'active' : ''}`}
                  style={{
                    fontSize: '0.58rem',
                    background: isPulsing ? '#ff7700' : undefined,
                    color: isPulsing ? '#000000' : undefined,
                    borderColor: isPulsing ? '#ff7700' : undefined
                  }}
                >
                  {isPulsing ? `${pulseTempoBpm} BPM` : 'OFF'}
                </button>
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-pulse'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            {!collapsedCards['card-pulse'] && (
              <div className="card-body">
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
              </div>
            )}
          </section>
        )

      case 'card-presets':
        return (
          <section 
            key="card-presets"
            className={`control-group ${collapsedCards['card-presets'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-presets' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-presets', e)}
            onDrop={(e) => handleCardDrop('right', 'card-presets', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-presets')}>
              <div className="card-header-left">
                {renderCardReorderHandle('right', 'card-presets')}
                <span className="card-title-text">
                  <Bookmark size={14} />
                  <span>Favorite Patterns</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('right', 'card-presets', index, total)}
                <span className="card-collapsed-summary">{savedPresets.length} Saved</span>
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-presets'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            {!collapsedCards['card-presets'] && (
              <div className="card-body">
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
              </div>
            )}
          </section>
        )

      case 'card-motion':
        return (
          <section 
            key="card-motion"
            className={`control-group ${collapsedCards['card-motion'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-motion' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-motion', e)}
            onDrop={(e) => handleCardDrop('right', 'card-motion', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-motion')}>
              <div className="card-header-left">
                {renderCardReorderHandle('right', 'card-motion')}
                <span className="card-title-text">
                  <RotateCw size={14} className={isRotating ? 'animate-spin-slow' : ''} />
                  <span>Plate Motion</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('right', 'card-motion', index, total)}
                <button 
                  onClick={(e) => {
                    e.stopPropagation()
                    setIsRotating(!isRotating)
                  }}
                  className={`toggle-badge ${isRotating ? 'active' : ''}`}
                  style={{ fontSize: '0.58rem' }}
                  title={isRotating ? "Click to Keep Centered (No Rotation)" : "Click to Enable Slow Rotation"}
                >
                  {isRotating ? 'SLOW ROTATE' : 'CENTERED'}
                </button>
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-motion'] ? 'collapsed' : ''}`} />
              </div>
            </div>
          </section>
        )

      case 'card-volume':
        return (
          <section 
            key="card-volume"
            className={`control-group ${collapsedCards['card-volume'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-volume' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-volume', e)}
            onDrop={(e) => handleCardDrop('right', 'card-volume', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-volume')}>
              <div className="card-header-left">
                {renderCardReorderHandle('right', 'card-volume')}
                <span className="card-title-text">
                  <Volume2 size={14} />
                  <span>Master Volume</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('right', 'card-volume', index, total)}
                <span className="card-collapsed-summary" style={{ color: isAudioEnabled ? '#00f3ff' : 'var(--text-dim)' }}>
                  {isAudioEnabled ? `${Math.round(volume * 200)}%` : 'OFF'}
                </span>
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-volume'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            {!collapsedCards['card-volume'] && (
              <div className="card-body">
                <div className="control-header">
                  <span className="control-label">Audio Engine Tone</span>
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
              </div>
            )}
          </section>
        )

      default:
        return null
    }
  }

  return (
    <main 
      className="app-container"
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      {showWelcome && (
        <WelcomePage 
          onEnter={handleEnterFromWelcome}
          skipOnStartup={skipWelcomeOnStartup}
          onToggleSkipOnStartup={handleToggleSkipWelcome}
        />
      )}

      {/* Floating Expand Tabs when panels are collapsed */}
      {(!isPanelsSwapped ? isLeftCollapsed : isRightCollapsed) && (
        <button
          onClick={() => (!isPanelsSwapped ? setIsLeftCollapsed(false) : setIsRightCollapsed(false))}
          className="floating-expand-tab left animate-fade-in"
          title={!isPanelsSwapped ? "Expand Audio Panel (Hotkey: [)" : "Expand Controls Panel (Hotkey: ])"}
        >
          <PanelLeftOpen size={15} />
          <span className="expand-tab-label">{!isPanelsSwapped ? "Frequency & Audio" : "Controls"}</span>
          <span className="expand-tab-shortcut">{!isPanelsSwapped ? "[" : "]"}</span>
        </button>
      )}

      {(!isPanelsSwapped ? isRightCollapsed : isLeftCollapsed) && (
        <button
          onClick={() => (!isPanelsSwapped ? setIsRightCollapsed(false) : setIsLeftCollapsed(false))}
          className="floating-expand-tab right animate-fade-in"
          title={!isPanelsSwapped ? "Expand Controls Panel (Hotkey: ])" : "Expand Audio Panel (Hotkey: [)"}
        >
          <span className="expand-tab-shortcut">{!isPanelsSwapped ? "]" : "["}</span>
          <span className="expand-tab-label">{!isPanelsSwapped ? "Controls" : "Frequency & Audio"}</span>
          <PanelRightOpen size={15} />
        </button>
      )}

      {/* Floating Home button when panels are collapsed */}
      {(isLeftCollapsed || isRightCollapsed) && (
        <button
          onClick={() => setShowWelcome(true)}
          className="floating-home-btn animate-fade-in"
          title="Return to Home Page (Hotkey: H)"
        >
          <Home size={13} />
          <span>Home</span>
        </button>
      )}

      {/* LEFT PANEL: Frequency, Microphone & Media Visualizer */}
      <aside className={`side-panel left-panel animate-fade-in ${!isPanelsSwapped ? 'docked-left' : 'docked-right'} ${isLeftCollapsed ? 'collapsed' : ''}`}>
        <div className="brand-header">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <h1 
              className="brand-title"
              onClick={() => setShowWelcome(true)}
              title="Return to Home Page"
            >
              GURUSHAKE
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <button 
                onClick={() => setShowWelcome(true)} 
                className="brand-home-btn"
                title="Return to Home Page"
              >
                <Home size={12} />
                <span>Home</span>
              </button>
              <button
                onClick={toggleSwapSides}
                className="panel-swap-btn"
                title={!isPanelsSwapped ? "Dock this panel on the Right" : "Dock this panel on the Left"}
              >
                <ArrowLeftRight size={13} />
              </button>
              <button
                onClick={() => setIsLeftCollapsed(true)}
                className="panel-collapse-btn"
                title={!isPanelsSwapped ? "Collapse Left Panel (Hotkey: [)" : "Collapse Panel (Hotkey: [)"}
              >
                {!isPanelsSwapped ? <PanelLeftClose size={15} /> : <PanelRightClose size={15} />}
              </button>
            </div>
          </div>

          <div className="panel-sub-bar">
            <div className="brand-subtitle">
              <span className="pulse-dot" />
              <span>Cymatics Engine</span>
            </div>
            <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
              <button 
                onClick={() => toggleAllInPanel('left', false)} 
                className="panel-sub-link"
                title="Expand all cards in Left Panel"
              >
                Expand
              </button>
              <span style={{ color: 'rgba(255,255,255,0.2)', fontSize: '0.6rem' }}>•</span>
              <button 
                onClick={() => toggleAllInPanel('left', true)} 
                className="panel-sub-link"
                title="Collapse all cards in Left Panel"
              >
                Collapse
              </button>
              <span style={{ color: 'rgba(255,255,255,0.2)', fontSize: '0.6rem' }}>•</span>
              <button 
                onClick={() => resetCardOrder('left')} 
                className="panel-sub-link"
                title="Reset card order to default"
              >
                Reset
              </button>
            </div>
          </div>
        </div>

        <div className="panel-content custom-scrollbar">
          {leftCardOrder.map((cardId, index) => renderLeftCard(cardId, index))}
        </div>
      </aside>

      {/* CENTER STAGE: Centered Video Player Above Particle Board */}
      <section className={`center-stage custom-scrollbar ${((isVideoFile && videoSrc) || youtubeVideoId) ? 'with-video' : ''}`}>
        {/* Synchronized Video Player Above Plate (File or YouTube URL) */}
        {((isVideoFile && videoSrc) || youtubeVideoId) && (
          <div className="stage-video-card">
            <div className="stage-video-header">
              <div className="stage-video-title">
                {youtubeVideoId ? (
                  <Youtube size={15} style={{ color: '#ff0000' }} />
                ) : (
                  <Video size={15} style={{ color: '#a855f7' }} />
                )}
                <span>{mediaFileName}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span 
                  className="stage-video-badge" 
                  style={{ 
                    borderColor: youtubeVideoId ? '#ff0000' : undefined, 
                    color: youtubeVideoId ? '#ff0000' : undefined 
                  }}
                >
                  {youtubeVideoId ? 'YOUTUBE AUDIO' : 'SYNCED TO CYMATICS'}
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
                onClick={toggleMediaPlay}
              />
            )}
          </div>
        )}

        <div 
          className="plate-wrapper"
          style={{ '--plate-scale': plateScale } as React.CSSProperties}
        >
          <CymaticsPlate 
            key="full-plate-v4"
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
      <aside className={`side-panel right-panel animate-fade-in ${!isPanelsSwapped ? 'docked-right' : 'docked-left'} ${isRightCollapsed ? 'collapsed' : ''}`}>
        <div className="right-panel-header">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <div className="right-panel-title">
              <Sliders size={13} className="title-icon" />
              <span>ENGINE CONTROLS</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <button
                onClick={() => setShowWelcome(true)}
                className="panel-swap-btn"
                title="Return to Home Page"
              >
                <Home size={13} />
              </button>
              <button
                onClick={toggleSwapSides}
                className="panel-swap-btn"
                title={isPanelsSwapped ? "Dock this panel on the Right" : "Dock this panel on the Left"}
              >
                <ArrowLeftRight size={13} />
              </button>
              <button
                onClick={() => setIsRightCollapsed(true)}
                className="panel-collapse-btn"
                title={isPanelsSwapped ? "Collapse Left Panel (Hotkey: ])" : "Collapse Right Panel (Hotkey: ])"}
              >
                {isPanelsSwapped ? <PanelLeftClose size={15} /> : <PanelRightClose size={15} />}
              </button>
            </div>
          </div>

          <div className="panel-sub-bar">
            <span className="control-label" style={{ fontSize: '0.62rem' }}>Controls & Tuning</span>
            <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
              <button 
                onClick={() => toggleAllInPanel('right', false)} 
                className="panel-sub-link"
                title="Expand all sections in Right Panel"
              >
                Expand
              </button>
              <span style={{ color: 'rgba(255,255,255,0.2)', fontSize: '0.6rem' }}>•</span>
              <button 
                onClick={() => toggleAllInPanel('right', true)} 
                className="panel-sub-link"
                title="Collapse all sections in Right Panel"
              >
                Collapse
              </button>
              <span style={{ color: 'rgba(255,255,255,0.2)', fontSize: '0.6rem' }}>•</span>
              <button 
                onClick={() => resetCardOrder('right')} 
                className="panel-sub-link"
                title="Reset card order to default"
              >
                Reset
              </button>
            </div>
          </div>
        </div>

        <div className="panel-content custom-scrollbar">
          {rightCardOrder.map((cardId, index) => renderRightCard(cardId, index))}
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
