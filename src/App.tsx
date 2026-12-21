import { useState, useCallback, useEffect, useRef } from 'react'
import { Play, Pause, RefreshCw, Layers, Sliders, Volume2, VolumeX, Zap, Palette, Star, Trash2, Bookmark, Mic, MicOff, Radio, Upload, Music, FileAudio, Video, Youtube, X, RotateCw, Activity, Sparkles, Scaling, PanelLeftClose, PanelLeftOpen, PanelRightClose, PanelRightOpen, ChevronDown, ArrowLeftRight, Home, Maximize2, Minimize2, ChevronLeft, ChevronRight, History, Square, Circle, Waves, Compass, Box, Eye, HelpCircle, Globe, Cylinder, Pyramid, Diamond, Torus, Search, ListPlus, ListMusic, SkipBack, SkipForward, Heart, Monitor, Shield, Camera, Shuffle } from 'lucide-react'

const IS_PUBLIC_WEB = import.meta.env.VITE_PUBLIC_WEB === 'true'
const RAW_DONATE_URL = (import.meta.env.VITE_DONATE_URL || '').trim()
const SAFE_DONATE_URL = /^https:\/\//i.test(RAW_DONATE_URL) ? RAW_DONATE_URL : ''

function extractPublicYouTubeId(raw: string): string | null {
  const text = raw.trim()
  if (/^[a-zA-Z0-9_-]{11}$/.test(text) && !/\s/.test(text)) return text
  const match = text.match(/^.*(?:youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([a-zA-Z0-9_-]{11})(?:[&#?].*)?$/)
  return match ? match[1] : null
}


import { CymaticsPlate, type VisualizerViewMode, type TopoColorPalette, type CameraAnglePreset, type WaveProbePoint } from './components/CymaticsPlate'
import { DesmosWaveGraph } from './components/DesmosWaveGraph'
import { computeAutoModeL, type WavePropagationMode } from './lib/ChladniEngine'
import { WelcomePage } from './components/WelcomePage'
import { audioEngine, type SoundTimbre, type EqPreset } from './lib/AudioEngine'
import { detectDevicePerformance, type DevicePerformanceProfile } from './lib/devicePerformance'
import { ZERO_G_SHAPES, isZeroGShape, type ZeroGShape } from './lib/zeroGShapes'
import { TOPO_PALETTES, isTopoPalette, paletteGradientCss } from './lib/palettes'

// A song from search results, a YouTube / YouTube Music playlist, or a Spotify link.
// Spotify songs are matched to a YouTube upload (videoId filled in) right before they play.
interface MusicTrack {
  source: 'youtube' | 'spotify'
  videoId?: string
  spotifyUrl?: string
  title: string
  artist?: string
  duration?: number
  thumbnail?: string
}

const ZERO_G_SHAPE_ICONS: Record<ZeroGShape, typeof Box> = {
  cube: Box,
  sphere: Globe,
  cylinder: Cylinder,
  pyramid: Pyramid,
  diamond: Diamond,
  torus: Torus,
}

const formatTrackTime = (sec?: number) => {
  if (!sec || sec <= 0) return ''
  const m = Math.floor(sec / 60)
  const s = Math.round(sec % 60)
  return `${m}:${s.toString().padStart(2, '0')}`
}
import {
  type SongHistoryItem,
  MAX_SONG_HISTORY,
  loadSongHistory,
  saveSongHistory,
  recordYoutubeSong,
  recordLocalFileSong,
  getLocalFileFromHistory,
  removeSongHistoryItem
} from './lib/SongHistory'
import { Haptics, ImpactStyle } from '@capacitor/haptics'
import { Capacitor } from '@capacitor/core'
import { SplashScreen } from '@capacitor/splash-screen'

export interface SavedPreset {
  id: string
  name: string
  n: number
  m: number
  l?: number
  autoL?: boolean
  baseFrequency: number
  particleColor: string
  particleCount: number
  viewMode?: VisualizerViewMode
  waveMode?: WavePropagationMode
  waveAmplitude?: number
  topoPalette?: TopoColorPalette
  createdAt: number
}

const DEFAULT_PRESETS: SavedPreset[] = [
  {
    id: 'preset-cosmic',
    name: 'Cosmic Hexagon',
    n: 3,
    m: 3,
    baseFrequency: 432,
    particleColor: '#081191',
    particleCount: 30000,
    createdAt: Date.now() - 20000,
  },
  {
    id: 'preset-golden',
    name: 'Golden Resonance',
    n: 5,
    m: 5,
    baseFrequency: 528,
    particleColor: '#9d9806',
    particleCount: 40000,
    createdAt: Date.now() - 10000,
  },
  {
    id: 'preset-bassgrid',
    name: 'Deep Bass Grid',
    n: 2,
    m: 4,
    baseFrequency: 40,
    particleColor: '#910808',
    particleCount: 25000,
    createdAt: Date.now(),
  },
]

const COLOR_PRESETS = [
  { name: 'Crimson', hex: '#910808' },
  { name: 'Magenta', hex: '#91085f' },
  { name: 'Violet', hex: '#310891' },
  { name: 'Cobalt', hex: '#081191' },
  { name: 'Emerald', hex: '#189108' },
  { name: 'Amber', hex: '#9d9806' },
  { name: 'Rust', hex: '#9d3306' },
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
  const [l, setL] = useState(2.5)
  const [autoL, setAutoL] = useState(true)
  const [isPlaying, setIsPlaying] = useState(true)
  const [isAudioEnabled, setIsAudioEnabled] = useState(false)
  const [volume, setVolume] = useState(0.2)
  const [devicePerf] = useState<DevicePerformanceProfile>(() => detectDevicePerformance())
  const [particleCount, setParticleCount] = useState<number>(() => {
    const perf = detectDevicePerformance()
    return perf.defaultParticles
  })
  const [baseFrequency, setBaseFrequency] = useState(100)
  const [particleColor, setParticleColor] = useState('#910808')
  const [freqInputStr, setFreqInputStr] = useState<string>('')

  // Live Microphone state
  const [isMicEnabled, setIsMicEnabled] = useState(false)
  const [detectedMicFreq, setDetectedMicFreq] = useState<number>(0)

  // Sound System & Master EQ state
  const [soundTimbre, setSoundTimbre] = useState<SoundTimbre>('warm')
  const [eqLow, setEqLow] = useState<number>(0)
  const [eqMid, setEqMid] = useState<number>(0)
  const [eqHigh, setEqHigh] = useState<number>(0)
  const [activeEqPreset, setActiveEqPreset] = useState<EqPreset | 'custom'>('flat')
  const [isMuted, setIsMuted] = useState<boolean>(false)

  // Drag & Drop and Media Playback state
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false)
  const [mediaFileName, setMediaFileName] = useState<string>('')
  const [isMediaActive, setIsMediaActive] = useState<boolean>(false)
  const [isMediaPlaying, setIsMediaPlaying] = useState<boolean>(false)
  const [mediaCurrentTime, setMediaCurrentTime] = useState<number>(0)
  const [mediaDuration, setMediaDuration] = useState<number>(0)
  const [detectedMediaFreq, setDetectedMediaFreq] = useState<number>(0)
  const [isVideoFile, setIsVideoFile] = useState<boolean>(false)
  const [videoSrc, setVideoSrc] = useState<string>('')

  // YouTube Visualizer state
  const [youtubeUrl, setYoutubeUrl] = useState<string>('')
  const [youtubeVideoId, setYoutubeVideoId] = useState<string | null>(null)
  const [isYtLoading, setIsYtLoading] = useState<boolean>(false)
  const [ytError, setYtError] = useState<string | null>(null)
  // Search results + play queue (YouTube, YouTube Music, Spotify links)
  const [isLookingUp, setIsLookingUp] = useState(false)
  const [lookupStatus, setLookupStatus] = useState<string | null>(null)
  const [searchResults, setSearchResults] = useState<MusicTrack[] | null>(null)
  const [searchQueryLabel, setSearchQueryLabel] = useState('')
  const [queue, setQueue] = useState<MusicTrack[]>([])
  const [queueIndex, setQueueIndex] = useState(-1)
  const [queueTitle, setQueueTitle] = useState('')
  const isQueuePlayingRef = useRef(false)
  const onQueueTrackEndedRef = useRef<() => void>(() => {})
  const [isVideoMinimized, setIsVideoMinimized] = useState<boolean>(true)
  const [isRecentSongsCollapsed, setIsRecentSongsCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gurushake_recent_songs_collapsed') === 'true'
    } catch {
      return false
    }
  })

  const toggleRecentSongsCollapsed = () => {
    triggerHaptic(ImpactStyle.Light)
    setIsRecentSongsCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem('gurushake_recent_songs_collapsed', String(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  // Plate Motion & Color Rotation state
  const [isRotating, setIsRotating] = useState<boolean>(false)
  const [isColorCycling, setIsColorCycling] = useState<boolean>(false)
  const [colorCycleSpeed, setColorCycleSpeed] = useState<number>(1.0)

  // 3D Frequency Wave Map & Topography state
  const [viewMode, setViewMode] = useState<VisualizerViewMode>('3d-hybrid')
  const [waveMode, setWaveMode] = useState<WavePropagationMode>('traveling')
  const [waveAmplitude, setWaveAmplitude] = useState<number>(1.0)
  const [waveSpeed, setWaveSpeed] = useState<number>(1.0)
  const [topoPalette, setTopoPaletteState] = useState<TopoColorPalette>(() => {
    try {
      const saved = localStorage.getItem('gurushake_topo_palette')
      return isTopoPalette(saved) ? saved : 'spectrum'
    } catch {
      return 'spectrum'
    }
  })
  const setTopoPalette = (next: TopoColorPalette) => {
    setTopoPaletteState(next)
    try {
      localStorage.setItem('gurushake_topo_palette', next)
    } catch {
      // ignore storage errors
    }
  }
  const [show3DSurface, setShow3DSurface] = useState<boolean>(true)
  const [show3DWireframe, setShow3DWireframe] = useState<boolean>(false)
  const [show3DContours, setShow3DContours] = useState<boolean>(true)
  const [showHoloFrame, setShowHoloFrame] = useState<boolean>(true)
  const [cameraPreset, setCameraPreset] = useState<CameraAnglePreset>('iso')
  const [cameraPresetTrigger, setCameraPresetTrigger] = useState<number>(0)
  const [probePoint, setProbePoint] = useState<WaveProbePoint | null>(null)
  const [showBoardInfo, setShowBoardInfo] = useState<boolean>(false)

  // Improved Studio Menu Navigation Tabs (Left & Right Sidebars)
  const [leftMenuTab, setLeftMenuTab] = useState<'all' | 'frequency' | 'media'>('all')
  const [rightMenuTab, setRightMenuTab] = useState<'waves' | 'visuals' | 'audio' | 'presets' | 'all'>('waves')

  const handleSelectCameraPreset = (preset: CameraAnglePreset) => {
    triggerHaptic(ImpactStyle.Light)
    setCameraPreset(preset)
    setCameraPresetTrigger((prev) => prev + 1)
  }

  // Desktop / Steam shell state
  const isDesktopApp = Boolean(typeof window !== 'undefined' && window.gurushakeDesktop?.isDesktop)
  const showSupportButton = Boolean(SAFE_DONATE_URL) && !isDesktopApp && !Capacitor.isNativePlatform()
  const [showThanksToast, setShowThanksToast] = useState<boolean>(false)
  const [statusToast, setStatusToast] = useState<string | null>(null)
  const statusToastTimerRef = useRef<number | null>(null)
  const [isTabAudioActive, setIsTabAudioActive] = useState<boolean>(false)
  const [tabAudioTitle, setTabAudioTitle] = useState<string>('')
  const [tabAudioError, setTabAudioError] = useState<string | null>(null)
  const [isDesktopFullscreen, setIsDesktopFullscreen] = useState<boolean>(false)
  const [isAlwaysOnTop, setIsAlwaysOnTop] = useState<boolean>(false)
  const [isNamingPreset, setIsNamingPreset] = useState<boolean>(false)
  const [presetNameInput, setPresetNameInput] = useState<string>('')

  // Mobile Bottom Sheet Navigation Tabs
  const MOBILE_DRAWER_TABS = ['waves', 'tone', 'visuals', 'motion', 'media', 'presets'] as const
  type MobileDrawerTab = typeof MOBILE_DRAWER_TABS[number]

  const [mobileTab, setMobileTab] = useState<MobileDrawerTab | null>(null)
  const [isDrawerExpanded, setIsDrawerExpanded] = useState<boolean>(false)

  // Drawer horizontal swipe navigation refs
  const drawerTouchStartX = useRef<number>(0)
  const drawerTouchStartY = useRef<number>(0)
  const drawerTouchStartTime = useRef<number>(0)

  const handleDrawerTouchStart = (e: React.TouchEvent) => {
    const target = e.target as HTMLElement
    // Ignore swipe on input range sliders, buttons, or reorder buttons
    if (target.tagName === 'INPUT' || target.closest('input') || target.closest('.no-swipe') || target.closest('.reorder-btn')) {
      return
    }
    const touch = e.touches[0]
    drawerTouchStartX.current = touch.clientX
    drawerTouchStartY.current = touch.clientY
    drawerTouchStartTime.current = Date.now()
  }

  const handleDrawerTouchEnd = (e: React.TouchEvent) => {
    if (!mobileTab) return
    const touch = e.changedTouches[0]
    const deltaX = touch.clientX - drawerTouchStartX.current
    const deltaY = touch.clientY - drawerTouchStartY.current
    const deltaTime = Date.now() - drawerTouchStartTime.current

    // Trigger horizontal swipe if movement >= 40px, predominantly horizontal, and fast enough
    if (Math.abs(deltaX) >= 40 && Math.abs(deltaX) > Math.abs(deltaY) * 1.25 && deltaTime <= 550) {
      const currentIndex = MOBILE_DRAWER_TABS.indexOf(mobileTab)
      if (currentIndex === -1) return

      if (deltaX < 0) {
        // Swiped Left -> Advance to NEXT option
        if (currentIndex < MOBILE_DRAWER_TABS.length - 1) {
          triggerHaptic(ImpactStyle.Light)
          setMobileTab(MOBILE_DRAWER_TABS[currentIndex + 1])
        }
      } else {
        // Swiped Right -> Return to PREVIOUS option
        if (currentIndex > 0) {
          triggerHaptic(ImpactStyle.Light)
          setMobileTab(MOBILE_DRAWER_TABS[currentIndex - 1])
        }
      }
    }
  }

  // Board Size / Scale (0.45 to 1.25) & Shape ('square' | 'circle')
  const [plateScale, setPlateScale] = useState<number>(1.0)
  const [plateShape, setPlateShape] = useState<'square' | 'circle'>(() => {
    try {
      return localStorage.getItem('gurushake_plate_shape') === 'circle' ? 'circle' : 'square'
    } catch {
      return 'square'
    }
  })

  // Zero-G container shape (cube, sphere, cylinder, pyramid, diamond, torus)
  const [zeroGShape, setZeroGShape] = useState<ZeroGShape>(() => {
    try {
      const saved = localStorage.getItem('gurushake_zero_g_shape')
      return isZeroGShape(saved) ? saved : 'cube'
    } catch {
      return 'cube'
    }
  })

  const handleSelectZeroGShape = (nextShape: ZeroGShape) => {
    triggerHaptic(ImpactStyle.Light)
    setZeroGShape(nextShape)
    try {
      localStorage.setItem('gurushake_zero_g_shape', nextShape)
    } catch {
      // ignore storage errors
    }
  }

  // Optional particle swirl along the Zero-G shells (off = patterns hold still)
  const [zeroGSwirl, setZeroGSwirl] = useState<boolean>(() => {
    try {
      return localStorage.getItem('gurushake_zero_g_swirl') === 'true'
    } catch {
      return false
    }
  })
  const handleToggleZeroGSwirl = () => {
    triggerHaptic(ImpactStyle.Light)
    setZeroGSwirl((prev) => {
      const next = !prev
      try {
        localStorage.setItem('gurushake_zero_g_swirl', String(next))
      } catch {
        // ignore storage errors
      }
      return next
    })
  }

  const zeroGShapeLabel = ZERO_G_SHAPES.find((s) => s.id === zeroGShape)?.label ?? 'Cube'

  const handleSelectPlateShape = (nextShape: 'square' | 'circle') => {
    triggerHaptic(ImpactStyle.Light)
    setPlateShape(nextShape)
    try {
      localStorage.setItem('gurushake_plate_shape', nextShape)
    } catch {
      // ignore storage errors
    }
  }
  const plateWrapperRef = useRef<HTMLDivElement | null>(null)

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
  const [showWelcome, setShowWelcome] = useState<boolean>(() => !skipWelcomeOnStartup && !Capacitor.isNativePlatform())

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

  // Automatically dismiss native splash screen once React has mounted
  useEffect(() => {
    if (Capacitor.isNativePlatform()) {
      SplashScreen.hide().catch(() => {})
    }
  }, [])

  // Sync native desktop window state (Fullscreen / Always-on-Top)
  useEffect(() => {
    const bridge = window.gurushakeDesktop
    if (!bridge) return
    bridge.getWindowState().then((state) => {
      setIsDesktopFullscreen(Boolean(state.isFullscreen))
      setIsAlwaysOnTop(Boolean(state.isAlwaysOnTop))
    }).catch(() => {})

    const unsubscribe = bridge.onWindowStateChange((state) => {
      setIsDesktopFullscreen(Boolean(state.isFullscreen))
      setIsAlwaysOnTop(Boolean(state.isAlwaysOnTop))
    })
    return () => unsubscribe()
  }, [])

  const handleToggleDesktopFullscreen = useCallback(async () => {
    if (window.gurushakeDesktop) {
      const next = await window.gurushakeDesktop.toggleFullscreen()
      setIsDesktopFullscreen(Boolean(next))
    } else if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {})
      setIsDesktopFullscreen(false)
    } else {
      await document.documentElement.requestFullscreen().catch(() => {})
      setIsDesktopFullscreen(true)
    }
  }, [])

  const handleToggleAlwaysOnTop = useCallback(async () => {
    if (window.gurushakeDesktop) {
      const next = await window.gurushakeDesktop.toggleAlwaysOnTop()
      setIsAlwaysOnTop(Boolean(next))
    }
  }, [])

  // Keyboard shortcuts: '[' to toggle Left Panel, ']' to toggle Right Panel, '\' for cinema mode, 'F11' for Fullscreen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11') {
        e.preventDefault()
        void handleToggleDesktopFullscreen()
        return
      }

      const activeTag = document.activeElement?.tagName.toLowerCase()
      if (activeTag === 'input' || activeTag === 'textarea' || (document.activeElement as HTMLElement)?.isContentEditable) {
        return
      }

      if (e.key === 'h' || e.key === 'H') {
        setShowWelcome((prev) => !prev)
      } else if (e.key === 'v' || e.key === 'V' || e.key === '3') {
        setViewMode((prev) =>
          prev === '2d'
            ? '3d-hybrid'
            : prev === '3d-hybrid'
              ? '3d-map'
              : prev === '3d-map'
                ? 'zero-g-cube'
                : '2d'
        )
      } else if ((e.key === 'g' || e.key === 'G') && e.shiftKey) {
        // Shift+G: cycle the Zero-G shape (and jump into the Zero-G view)
        setViewMode('zero-g-cube')
        setZeroGShape((prev) => {
          const i = ZERO_G_SHAPES.findIndex((s) => s.id === prev)
          const next = ZERO_G_SHAPES[(i + 1) % ZERO_G_SHAPES.length].id
          try {
            localStorage.setItem('gurushake_zero_g_shape', next)
          } catch {
            // ignore storage errors
          }
          return next
        })
      } else if (e.key === 'g' || e.key === 'G') {
        setViewMode((prev) => (prev === 'zero-g-cube' ? '3d-hybrid' : 'zero-g-cube'))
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
  }, [handleToggleDesktopFullscreen])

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
      'card-tone': false,
      'card-modes': false,
      'card-3d-waves': false,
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

  // Recent Songs History (Last 5 songs put through the site)
  const [songHistory, setSongHistory] = useState<SongHistoryItem[]>(() => loadSongHistory())

  // Seed/merge recent cached YouTube tracks from server on initial load (local/desktop only)
  useEffect(() => {
    if (IS_PUBLIC_WEB) return
    const syncRecentFromServer = async () => {
      try {
        const isNative = window.location.protocol === 'capacitor:' || window.location.protocol === 'file:'
        const apiBase = isNative ? 'http://localhost:5173' : ''
        const res = await fetch(`${apiBase}/api/yt-recent`)
        if (!res.ok) return
        const data = await res.json()
        if (data?.success && Array.isArray(data.items) && data.items.length > 0) {
          setSongHistory((prev) => {
            const seenIds = new Set(prev.map((i) => i.id))
            const seenVideos = new Set(prev.map((i) => i.videoId).filter(Boolean))
            const merged = [...prev]
            for (const item of data.items as SongHistoryItem[]) {
              if (!seenIds.has(item.id) && (!item.videoId || !seenVideos.has(item.videoId))) {
                merged.push(item)
                seenIds.add(item.id)
                if (item.videoId) seenVideos.add(item.videoId)
              }
            }
            merged.sort((a, b) => (b.playedAt || 0) - (a.playedAt || 0))
            return saveSongHistory(merged.slice(0, MAX_SONG_HISTORY))
          })
        }
      } catch {}
    }
    void syncRecentFromServer()
  }, [])

  // Show a thank-you toast when returning from Stripe Support checkout (/?thanks=1)
  useEffect(() => {
    try {
      const url = new URL(window.location.href)
      if (url.searchParams.get('thanks') === '1') {
        setShowWelcome(false)
        setShowThanksToast(true)
        url.searchParams.delete('thanks')
        const cleanUrl = `${url.pathname}${url.search}${url.hash}`
        window.history.replaceState({}, '', cleanUrl)
        const timer = window.setTimeout(() => setShowThanksToast(false), 8000)
        return () => window.clearTimeout(timer)
      }
    } catch {
      // ignore URL parsing errors
    }
  }, [])

  const triggerStatusToast = useCallback((message: string) => {
    setStatusToast(message)
    if (statusToastTimerRef.current !== null) {
      window.clearTimeout(statusToastTimerRef.current)
    }
    statusToastTimerRef.current = window.setTimeout(() => {
      setStatusToast(null)
      statusToastTimerRef.current = null
    }, 2600)
  }, [])

  // Stop browser tab audio capture cleanly on unmount
  useEffect(() => {
    return () => {
      audioEngine.stopTabAudio()
    }
  }, [])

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

  // Categorized Studio Menu Card Layout (Left & Right Sidebars with Tabbed Filtering)
  const DEFAULT_LEFT_CARDS = ['card-yt', 'card-freq']
  const DEFAULT_RIGHT_CARDS = ['card-3d-waves', 'card-color', 'card-presets', 'card-volume']
  const leftCardOrder =
    leftMenuTab === 'frequency'
      ? ['card-freq']
      : leftMenuTab === 'media'
        ? ['card-yt']
        : DEFAULT_LEFT_CARDS
  const rightCardOrder =
    rightMenuTab === 'waves'
      ? ['card-3d-waves']
      : rightMenuTab === 'visuals'
        ? ['card-color']
        : rightMenuTab === 'audio'
          ? ['card-volume']
          : rightMenuTab === 'presets'
            ? ['card-presets']
            : DEFAULT_RIGHT_CARDS
  const dragOverCardId: string | null = null
  const handleCardDragOver = (_id: string, _e: React.DragEvent) => {}
  const handleCardDrop = (_panel: 'left' | 'right', _targetId: string, _e: React.DragEvent) => {}
  const renderCardReorderHandle = (_panel: 'left' | 'right', _cardId: string) => null
  const renderCardReorderButtons = (_panel: 'left' | 'right', _cardId: string, _index: number, _total: number) => null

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
    }
  }, [])

  const handleReset = useCallback(() => {
    setManualPulseTrigger(Date.now())
    setIsPlaying(false)
    setTimeout(() => setIsPlaying(true), 80)
  }, [])

  // Calculate current resonant frequency & effective Zero-G 3rd-axis mode L
  const resonantFrequency = Math.floor(baseFrequency * Math.sqrt(n * n + m * m))
  const effectiveL = autoL ? computeAutoModeL(n, m, resonantFrequency) : l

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
      if (isAudioEnabled) {
        setIsAudioEnabled(false)
        audioEngine.stop()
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

  // Sound System & Master EQ Handlers
  const handleToggleTone = () => {
    if (!isAudioEnabled) {
      if (isMediaPlaying) {
        audioEngine.pauseMedia()
        setIsMediaPlaying(false)
      }
      setIsAudioEnabled(true)
    } else {
      setIsAudioEnabled(false)
      audioEngine.stop()
    }
  }

  const handleToggleMute = () => {
    const next = !isMuted
    setIsMuted(next)
    audioEngine.setMuted(next)
  }

  const handleTimbreSelect = (timbre: SoundTimbre) => {
    setSoundTimbre(timbre)
    audioEngine.setTimbre(timbre)
  }

  const handleEqSlider = (band: 'low' | 'mid' | 'high', val: number) => {
    setActiveEqPreset('custom')
    if (band === 'low') {
      setEqLow(val)
      audioEngine.setLowGain(val)
    } else if (band === 'mid') {
      setEqMid(val)
      audioEngine.setMidGain(val)
    } else if (band === 'high') {
      setEqHigh(val)
      audioEngine.setHighGain(val)
    }
  }

  const handleApplyEqPreset = (preset: EqPreset) => {
    setActiveEqPreset(preset)
    audioEngine.setEqPreset(preset)
    const gains = audioEngine.getEqGains()
    setEqLow(gains.low)
    setEqMid(gains.mid)
    setEqHigh(gains.high)
  }

  // Haptic feedback helper (Mobile Capacitor Haptics + Desktop Gamepad/Steam Deck rumble fallback)
  const triggerHaptic = async (style = ImpactStyle.Light) => {
    try {
      if (Capacitor.isNativePlatform()) {
        await Haptics.impact({ style })
        return
      }
      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        const pads = navigator.getGamepads()
        for (const pad of pads) {
          const actuator = (pad as any)?.vibrationActuator
          if (actuator && typeof actuator.playEffect === 'function') {
            const intensity = style === ImpactStyle.Heavy ? 0.65 : style === ImpactStyle.Medium ? 0.35 : 0.15
            void actuator.playEffect('dual-rumble', {
              startDelay: 0,
              duration: 45,
              weakMagnitude: intensity,
              strongMagnitude: intensity * 0.7,
            }).catch(() => {})
            break
          }
        }
      }
    } catch {}
  }

  // Plate 360° Rotation Handler
  const handleToggleRotation = () => {
    triggerHaptic()
    setIsRotating(!isRotating)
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

    let recordedDuration = false
    const fileHistoryId = `file-${file.name}-${file.size}`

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
        if (dur > 0 && !recordedDuration) {
          recordedDuration = true
          setSongHistory((prev) =>
            saveSongHistory(
              prev.map((item) => (item.id === fileHistoryId ? { ...item, duration: Math.round(dur) } : item))
            )
          )
        }
      },
      () => {
        setIsMediaPlaying(false)
        setDetectedMediaFreq(0)
      },
      stageVideoRef.current
    )

    if (res.success) {
      if (isAudioEnabled) {
        setIsAudioEnabled(false)
        audioEngine.stop()
      }
      setYoutubeVideoId(null)
      setMediaFileName(file.name)
      setIsVideoFile(isVideo)
      setVideoSrc(res.objectUrl)
      setIsMediaActive(true)
      audioEngine.playMedia()
      setIsMediaPlaying(true)

      void recordLocalFileSong(songHistory, file, 0, isVideo).then((updated) => {
        setSongHistory(updated)
      })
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
      if (isAudioEnabled) {
        setIsAudioEnabled(false)
        audioEngine.stop()
      }
      audioEngine.playMedia()
      setIsMediaPlaying(true)
    }
  }

  const handleSeekMedia = (sec: number) => {
    audioEngine.seekMedia(sec)
    setMediaCurrentTime(sec)
  }

  const handleCloseMedia = () => {
    audioEngine.stopMedia()
    setIsMediaActive(false)
    setIsMediaPlaying(false)
    setIsVideoFile(false)
    setVideoSrc('')
    setMediaFileName('')
    setDetectedMediaFreq(0)
    setYoutubeVideoId(null)
    setYtError(null)
    setIsVideoMinimized(true)
  }

  // YouTube URL Audio extraction & playback handler
  const handleLoadYoutubeUrl = async (overrideUrl?: string, opts?: { fromQueue?: boolean }): Promise<boolean> => {
    const targetUrl = (overrideUrl || youtubeUrl).trim()
    if (!targetUrl) {
      setYtError('Please enter a YouTube video URL or ID')
      return false
    }
    // Only tracks started from the queue auto-advance when they finish
    isQueuePlayingRef.current = Boolean(opts?.fromQueue)

    if (IS_PUBLIC_WEB) {
      setYtError('Direct YouTube loading is available in the desktop app. Use Browser Tab Audio or drop a local audio/video file.')
      return false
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
      // If inside Capacitor native iOS/Android, point to the dev host or fallback to production domain
      const isNative = (window.location.protocol === 'capacitor:' || window.location.protocol === 'file:')
      let apiBase = isNative ? 'http://localhost:5173' : ''

      let res: Response
      try {
        res = await fetch(`${apiBase}/api/yt-load?url=${encodeURIComponent(targetUrl)}`)
      } catch (networkErr) {
        if (isNative && apiBase !== 'https://gurushake.com') {
          apiBase = 'https://gurushake.com'
          res = await fetch(`${apiBase}/api/yt-load?url=${encodeURIComponent(targetUrl)}`)
        } else {
          throw networkErr
        }
      }

      const data = await res.json()

      if (!data.success) {
        throw new Error(data.error || 'Failed to extract YouTube audio')
      }

      setYoutubeVideoId(data.videoId)
      setMediaFileName(data.title)
      setIsVideoFile(false)
      setIsVideoMinimized(true)

      const audioUrl = data.audioUrl.startsWith('http') ? data.audioUrl : `${apiBase}${data.audioUrl}`
      const audioRes = await fetch(audioUrl)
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
          if (isQueuePlayingRef.current) onQueueTrackEndedRef.current()
        }
      )

      if (engineRes.success) {
        if (isAudioEnabled) {
          setIsAudioEnabled(false)
          audioEngine.stop()
        }
        setIsMediaActive(true)
        audioEngine.playMedia()
        setIsMediaPlaying(true)
        setYoutubeUrl('')
        setSongHistory((prev) => recordYoutubeSong(prev, data.videoId, data.title, data.duration))
        return true
      } else {
        throw new Error('Could not initialize audio player')
      }
    } catch (err: any) {
      console.error('YouTube load error:', err)
      const msg = err.message || ''
      if (msg.includes('Load failed') || msg.includes('Failed to fetch') || msg.includes('NetworkError')) {
        setYtError("Could not reach YouTube server. Ensure local server is running ('npm run dev') or upload an audio/video file directly.")
      } else {
        setYtError(msg || 'Failed to load YouTube video')
      }
      return false
    } finally {
      setIsYtLoading(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Music search, playlists & Spotify links
  // ---------------------------------------------------------------------------
  const musicApiFetch = async (path: string) => {
    if (IS_PUBLIC_WEB) {
      throw new Error('Music search is available in the desktop app. Use Browser Tab Audio or drop a local audio/video file.')
    }
    const isNative = window.location.protocol === 'capacitor:' || window.location.protocol === 'file:'
    const apiBase = isNative ? 'http://localhost:5173' : ''
    const res = await fetch(`${apiBase}${path}`)
    const data = await res.json()
    if (!data.success) throw new Error(data.error || 'Lookup failed')
    return data
  }

  // Plays a YouTube video legally via the official YouTube IFrame Player in public web mode.
  const handlePlayPublicYouTube = (videoId: string, title?: string) => {
    if (isAudioEnabled) {
      setIsAudioEnabled(false)
      audioEngine.stop()
    }
    if (isMediaActive) {
      audioEngine.stopMedia()
      setIsMediaActive(false)
      setIsMediaPlaying(false)
    }
    const cleanTitle = title || 'YouTube Video'
    setYtError(null)
    setYoutubeVideoId(videoId)
    setMediaFileName(cleanTitle)
    setIsVideoFile(false)
    setIsVideoMinimized(false)
    setYoutubeUrl('')
    setSongHistory((prev) => recordYoutubeSong(prev, videoId, cleanTitle, 0))
  }

  // Plays queue[index]; Spotify songs are matched to YouTube audio first.
  // Unplayable songs are skipped so a playlist keeps going.
  const playQueueAt = async (list: MusicTrack[], index: number): Promise<void> => {
    if (index < 0 || index >= list.length) return
    setQueueIndex(index)
    const track = list[index]
    let videoId = track.videoId

    if (IS_PUBLIC_WEB) {
      if (videoId) {
        handlePlayPublicYouTube(videoId, track.title)
      }
      return
    }

    if (!videoId && track.source === 'spotify') {
      setLookupStatus(`Finding “${track.title}” on YouTube…`)
      setIsYtLoading(true)
      try {
        const data = await musicApiFetch(
          `/api/music/match?title=${encodeURIComponent(track.title)}&artist=${encodeURIComponent(track.artist || '')}&duration=${track.duration || 0}`
        )
        videoId = data.track.videoId as string
        const matched = { ...track, videoId }
        list = list.map((t, i) => (i === index ? matched : t))
        setQueue(list)
      } catch (err) {
        setYtError((err as Error).message || `Could not find “${track.title}”`)
      } finally {
        setLookupStatus(null)
      }
    }

    const ok = videoId ? await handleLoadYoutubeUrl(`https://www.youtube.com/watch?v=${videoId}`, { fromQueue: true }) : false
    if (!ok && index < list.length - 1) {
      setTimeout(() => void playQueueAt(list, index + 1), 1200)
    }
  }

  // Keep the end-of-track handler pointed at the latest queue state
  onQueueTrackEndedRef.current = () => {
    if (queueIndex >= 0 && queueIndex < queue.length - 1) {
      void playQueueAt(queue, queueIndex + 1)
    }
  }

  const startQueue = (items: MusicTrack[], title: string) => {
    setQueue(items)
    setQueueTitle(title)
    setSearchResults(null)
    setYoutubeUrl('')
    void playQueueAt(items, 0)
  }

  const handlePlaySearchResult = (track: MusicTrack) => {
    // Play now: slot it in right after the current song so the rest of the queue continues afterwards
    const insertAt = queueIndex >= 0 ? queueIndex + 1 : queue.length
    const next = [...queue.slice(0, insertAt), track, ...queue.slice(insertAt)]
    if (!queueTitle) setQueueTitle('Up Next')
    setQueue(next)
    setSearchResults(null)
    void playQueueAt(next, insertAt)
  }

  const handleAddToQueue = (track: MusicTrack) => {
    const next = [...queue, track]
    setQueue(next)
    if (!queueTitle) setQueueTitle('Up Next')
    // Start right away only if the queue was empty, or it had already played to the end
    const queueFinished = queueIndex === queue.length - 1 && !isMediaPlaying && !isYtLoading && !isLookingUp
    if (queue.length === 0 || queueFinished) void playQueueAt(next, next.length - 1)
  }

  const handleClearQueue = () => {
    setQueue([])
    setQueueIndex(-1)
    setQueueTitle('')
    isQueuePlayingRef.current = false
  }

  const handleRemoveFromQueue = (index: number) => {
    const next = queue.filter((_, i) => i !== index)
    setQueue(next)
    if (index < queueIndex) setQueueIndex(queueIndex - 1)
    else if (index === queueIndex) setQueueIndex(-1)
    if (!next.length) handleClearQueue()
  }

  // One box for everything: song names, YouTube / YouTube Music links & playlists, Spotify links
  const handleMusicInputSubmit = async () => {
    const text = youtubeUrl.trim()
    if (!text) {
      setYtError(IS_PUBLIC_WEB ? 'Search a song or paste a YouTube link' : 'Type a song name or paste a YouTube, YouTube Music or Spotify link')
      return
    }
    setYtError(null)

    if (IS_PUBLIC_WEB) {
      const directId = extractPublicYouTubeId(text)
      if (directId) {
        handlePlayPublicYouTube(directId, 'YouTube Video')
        return
      }
      setIsLookingUp(true)
      setLookupStatus(`Searching YouTube for “${text}”…`)
      try {
        const res = await fetch(`/api/yt-search?q=${encodeURIComponent(text)}`)
        const data = await res.json()
        if (!data.success) throw new Error(data.error || 'YouTube search failed')
        if (data.kind === 'track' && data.track?.videoId) {
          handlePlayPublicYouTube(data.track.videoId, data.track.title)
        } else if (data.kind === 'search') {
          setSearchResults((data.results || []) as MusicTrack[])
          setSearchQueryLabel(data.query || text)
          if (!data.results?.length) setYtError(`No embeddable YouTube results for “${text}”`)
        }
      } catch (err) {
        setYtError((err as Error).message || 'YouTube search failed')
      } finally {
        setIsLookingUp(false)
        setLookupStatus(null)
      }
      return
    }

    const isPlainYouTubeVideo =
      /(youtube\.com|youtu\.be)\//i.test(text) && !/\/playlist|\/browse\//i.test(text) && !/spotify\.com/i.test(text)
    if (isPlainYouTubeVideo) {
      await handleLoadYoutubeUrl(text)
      return
    }

    setIsLookingUp(true)
    setLookupStatus(/spotify\.com/i.test(text) ? 'Reading Spotify link…' : /^https?:/i.test(text) ? 'Loading playlist…' : `Searching “${text}”…`)
    try {
      const data = await musicApiFetch(`/api/music/lookup?q=${encodeURIComponent(text)}`)
      if (data.kind === 'search') {
        setSearchResults(data.results as MusicTrack[])
        setSearchQueryLabel(data.query)
        if (!data.results.length) setYtError(`No results for “${data.query}”`)
      } else if (data.kind === 'queue') {
        startQueue(data.items as MusicTrack[], data.title)
      } else if (data.kind === 'track' && data.track?.videoId) {
        await handleLoadYoutubeUrl(`https://www.youtube.com/watch?v=${data.track.videoId}`)
      }
    } catch (err) {
      const msg = (err as Error).message || ''
      setYtError(
        msg.includes('Failed to fetch') || msg.includes('Load failed')
          ? "Could not reach GuruShake's music server. Make sure 'npm run dev' or the desktop app is running."
          : msg || 'Lookup failed'
      )
    } finally {
      setIsLookingUp(false)
      setLookupStatus(null)
    }
  }

  // Replay a song from the last 5 songs history
  const handleReplayHistoryItem = async (item: SongHistoryItem) => {
    triggerHaptic(ImpactStyle.Medium)
    const isCurrentTrack =
      isMediaActive &&
      ((item.source === 'youtube' && youtubeVideoId === item.videoId) ||
        (item.source === 'file' && mediaFileName === (item.fileName || item.title)))

    if (isCurrentTrack) {
      if (mediaDuration > 0 && mediaCurrentTime >= mediaDuration - 0.5) {
        handleSeekMedia(0)
        if (!isMediaPlaying) toggleMediaPlay()
      } else {
        toggleMediaPlay()
      }
      return
    }

    if (item.source === 'youtube' && (item.youtubeUrl || item.videoId)) {
      if (IS_PUBLIC_WEB) {
        const id = item.videoId || extractPublicYouTubeId(item.youtubeUrl || '')
        if (id) handlePlayPublicYouTube(id, item.title)
        return
      }
      await handleLoadYoutubeUrl(item.youtubeUrl || item.videoId)
      return
    }

    if (item.source === 'file') {
      const cachedFile = await getLocalFileFromHistory(item)
      if (cachedFile) {
        processUploadedFile(cachedFile)
      } else {
        alert(`File "${item.title}" is no longer cached in browser storage. Please re-upload the file.`)
        const updated = await removeSongHistoryItem(songHistory, item.id)
        setSongHistory(updated)
      }
    }
  }

  const handleToggleTabAudio = async (preferCurrentTab = false) => {
    triggerHaptic(ImpactStyle.Medium)
    setTabAudioError(null)

    if (isTabAudioActive) {
      audioEngine.stopTabAudio()
      setIsTabAudioActive(false)
      setTabAudioTitle('')
      setDetectedMediaFreq(0)
      return
    }

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      setTabAudioError('Tab audio sync works in desktop Chrome, Edge, or Brave. On mobile/Safari, use Live Mic or upload an audio file.')
      return
    }

    if (isAudioEnabled) {
      setIsAudioEnabled(false)
      audioEngine.stop()
    }
    if (isMicEnabled) {
      audioEngine.stopMic()
      setIsMicEnabled(false)
      setDetectedMicFreq(0)
    }
    if (isMediaActive) {
      audioEngine.stopMedia()
      setIsMediaActive(false)
      setIsMediaPlaying(false)
    }

    const res = await audioEngine.startTabAudio(
      (pitchHz) => {
        setDetectedMediaFreq(pitchHz)
        if (pitchHz > 0) {
          handleAudioTrackPitch(pitchHz)
        }
      },
      () => {
        setIsTabAudioActive(false)
        setTabAudioTitle('')
        setDetectedMediaFreq(0)
      },
      undefined,
      { preferCurrentTab, mutePassthrough: preferCurrentTab }
    )

    if (res.success && res.hasAudio) {
      setIsTabAudioActive(true)
      setTabAudioTitle(preferCurrentTab ? 'YouTube Player (This Tab)' : (res.title || 'Browser Tab Audio'))
      triggerStatusToast('Visualizer synced to live tab audio!')
    } else {
      setIsTabAudioActive(false)
      setTabAudioTitle('')
      if (!res.hasAudio && res.success) {
        setTabAudioError('Make sure "Also allow tab audio" is toggled ON.')
      }
    }
  }

  const handleRemoveHistoryItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation()
    triggerHaptic(ImpactStyle.Light)
    const updated = await removeSongHistoryItem(songHistory, id)
    setSongHistory(updated)
  }

  // Save current pattern (inline input compatible with Electron & Web)
  const handleSavePreset = () => {
    const defaultName = `Pattern N=${n}, M=${m} (${resonantFrequency}Hz)`
    setPresetNameInput(defaultName)
    setIsNamingPreset(true)
  }

  const handleConfirmSavePreset = (customName?: string) => {
    const defaultName = `Pattern N=${n}, M=${m} (${resonantFrequency}Hz)`
    const chosenName = (customName ?? presetNameInput).trim() || defaultName

    const newPreset: SavedPreset = {
      id: 'preset-' + Date.now(),
      name: chosenName,
      n,
      m,
      l,
      autoL,
      baseFrequency,
      particleColor,
      particleCount,
      viewMode,
      waveMode,
      waveAmplitude,
      topoPalette,
      createdAt: Date.now(),
    }

    setSavedPresets((prev) => [newPreset, ...prev])
    setIsNamingPreset(false)
    setPresetNameInput('')
  }

  // Load a saved preset
  const handleLoadPreset = (preset: SavedPreset) => {
    setFreqInputStr('')
    setN(preset.n)
    setM(preset.m)
    if (typeof preset.l === 'number') setL(preset.l)
    if (typeof preset.autoL === 'boolean') setAutoL(preset.autoL)
    setBaseFrequency(preset.baseFrequency)
    setParticleColor(preset.particleColor)
    setParticleCount(Math.min(preset.particleCount, devicePerf.maxParticles))
    if (preset.viewMode) setViewMode(preset.viewMode)
    if (preset.waveMode) setWaveMode(preset.waveMode)
    if (typeof preset.waveAmplitude === 'number') setWaveAmplitude(preset.waveAmplitude)
    if (preset.topoPalette) setTopoPalette(preset.topoPalette)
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

  const handleEnterFromWelcome = (action: 'default' | '432hz' | 'mic' | 'zero-g' = 'default') => {
    setShowWelcome(false)
    if (action === '432hz') {
      if (isMediaPlaying) {
        audioEngine.pauseMedia()
        setIsMediaPlaying(false)
      }
      setBaseFrequency(432)
      setN(3)
      setM(5)
      setParticleColor('#00f3ff')
      setIsPlaying(true)
      setIsAudioEnabled(true)
    } else if (action === 'mic') {
      handleToggleMic()
    } else if (action === 'zero-g') {
      setViewMode('zero-g-cube')
      setN(4)
      setM(5)
      setBaseFrequency(528)
      setTopoPalette('aurora')
      setIsPlaying(true)
    }
  }

  // One-click curated harmonic & palette shuffle
  const handleSurpriseMe = () => {
    triggerHaptic(ImpactStyle.Medium)
    const harmonicPairs: Array<[number, number]> = [
      [2, 5], [3, 5], [3, 7], [4, 5], [4, 7], [5, 8], [2, 7], [3, 8], [5, 6], [6, 9], [4, 9], [5, 9]
    ]
    const musicalFreqs = [174, 285, 360, 396, 417, 432, 528, 639, 741, 852, 963]
    const [nextN, nextM] = harmonicPairs[Math.floor(Math.random() * harmonicPairs.length)]
    const nextFreq = musicalFreqs[Math.floor(Math.random() * musicalFreqs.length)]
    const nextPalette = TOPO_PALETTES[Math.floor(Math.random() * TOPO_PALETTES.length)]

    setN(nextN)
    setM(nextM)
    setBaseFrequency(nextFreq)
    setTopoPalette(nextPalette.id)
    setIsPlaying(true)

    if (viewMode === 'zero-g-cube') {
      const nextShape = ZERO_G_SHAPES[Math.floor(Math.random() * ZERO_G_SHAPES.length)]
      handleSelectZeroGShape(nextShape.id)
      triggerStatusToast(`${nextShape.label} · ${nextFreq} Hz · ${nextPalette.label}`)
    } else {
      triggerStatusToast(`Mode (${nextN}, ${nextM}) · ${nextFreq} Hz · ${nextPalette.label}`)
    }
  }

  // One-click crisp PNG snapshot of the live WebGL canvas
  const handleTakeSnapshot = () => {
    triggerHaptic(ImpactStyle.Medium)
    const sourceCanvas = cymaticsCanvasRef.current
    if (!sourceCanvas) {
      triggerStatusToast('Switch to a 2D/3D visualizer view to capture a snapshot.')
      return
    }
    try {
      const out = document.createElement('canvas')
      out.width = sourceCanvas.width
      out.height = sourceCanvas.height
      const ctx = out.getContext('2d')
      if (!ctx) return

      ctx.fillStyle = '#050505'
      ctx.fillRect(0, 0, out.width, out.height)
      ctx.drawImage(sourceCanvas, 0, 0)

      // Subtle watermark signature in bottom-right corner
      const fontSize = Math.max(13, Math.round(out.width * 0.014))
      ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, sans-serif`
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
      ctx.textAlign = 'right'
      ctx.textBaseline = 'bottom'
      ctx.fillText(
        `gurushake.com · ${resonantFrequency} Hz (${n}, ${m})`,
        out.width - Math.round(fontSize * 1.1),
        out.height - Math.round(fontSize * 0.9)
      )

      const fileName = `gurushake-${resonantFrequency}hz-n${n}m${m}.png`

      out.toBlob(async (blob) => {
        if (!blob) {
          triggerStatusToast('Could not capture snapshot on this browser.')
          return
        }

        // On mobile (iOS Safari / Android), use the native Share Sheet ("Save Image" / AirDrop / Social)
        // instead of Safari's clunky data: download popup.
        const isTouchDevice = 'ontouchstart' in window || navigator.maxTouchPoints > 0
        const pngFile = new File([blob], fileName, { type: 'image/png' })
        if (isTouchDevice && navigator.share && navigator.canShare?.({ files: [pngFile] })) {
          try {
            await navigator.share({
              files: [pngFile],
              title: 'GuruShake',
            })
            triggerStatusToast('Snapshot ready!')
            return
          } catch (shareErr) {
            if ((shareErr as Error)?.name === 'AbortError') return
            // Fall through to standard blob download if share failed
          }
        }

        const blobUrl = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.download = fileName
        link.href = blobUrl
        document.body.appendChild(link)
        link.click()
        document.body.removeChild(link)
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2500)
        triggerStatusToast('Snapshot saved!')
      }, 'image/png')
    } catch {
      triggerStatusToast('Could not capture snapshot on this browser.')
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
                <span className="card-collapsed-summary">{resonantFrequency} Hz</span>
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-freq'] ? 'collapsed' : ''}`} />
              </div>
            </div>
            
            {!collapsedCards['card-freq'] && (
              <div className="card-body">
                {/* Main Frequency Stat & Mic Input Icon */}
                <div className="stat-freq-row">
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

                  {/* Single clean Mic Icon button representing Live Microphone Input */}
                  <button
                    type="button"
                    className={`freq-mic-icon-btn ${isMicEnabled ? 'active' : ''}`}
                    onClick={() => {
                      triggerHaptic(ImpactStyle.Medium)
                      handleToggleMic()
                    }}
                    title={isMicEnabled ? (detectedMicFreq > 0 ? `Live Microphone Listening (${detectedMicFreq} Hz) - Click to Stop` : 'Live Microphone Listening - Click to Stop') : 'Turn On Live Microphone Input'}
                    aria-label="Toggle Live Microphone Input"
                  >
                    {isMicEnabled ? <Mic size={16} className="animate-pulse" /> : <MicOff size={16} />}
                  </button>
                </div>

                {/* If mic is on, show live pitch indicator */}
                {isMicEnabled && (
                  <div className="mic-live-pitch-strip">
                    <span className="mic-live-pitch-label">Live Mic:</span>
                    <span className="mic-live-pitch-note">
                      {detectedMicFreq > 0 ? `${getNoteName(detectedMicFreq)} (${detectedMicFreq} Hz)` : 'Listening for audio...'}
                    </span>
                  </div>
                )}

                {/* Direct Slider for Resonant Frequency + Quick Harmonic Pills */}
                <div className="direct-freq-group">
                  <div className="control-header">
                    <span className="control-label" style={{ fontSize: '0.65rem' }}>Frequency Tuning</span>
                    <span className="control-val" style={{ fontSize: '0.65rem' }}>{getNoteName(resonantFrequency)}</span>
                  </div>
                  <input 
                    type="range" min="0" max="3000" step="1" 
                    value={resonantFrequency} 
                    onChange={(e) => handleSetResonantFrequencyInput(e.target.value)} 
                  />
                  <div className="preset-grid" style={{ marginTop: '0.45rem' }}>
                    {[40, 432, 528].map((freq) => (
                      <button 
                        key={freq}
                        type="button"
                        onClick={() => {
                          triggerHaptic(ImpactStyle.Light)
                          handleBaseFreqSliderChange(freq)
                        }}
                        className={`preset-btn ${baseFrequency === freq ? 'active' : ''}`}
                      >
                        {freq} Hz
                      </button>
                    ))}
                  </div>
                </div>

                {/* Resonant Modes (N, M, and Zero-G Depth L) Section */}
                <div className="panel-sub-section">
                  <div className="panel-sub-header">
                    <div className="panel-sub-title">
                      <Sliders size={12} style={{ color: '#00f3ff' }} />
                      <span>Pattern Modes</span>
                    </div>
                    <span className="panel-sub-tag">
                      {viewMode === 'zero-g-cube' ? `(${n}, ${m}, ${effectiveL})` : `(${n}, ${m})`}
                    </span>
                  </div>

                  <div className="control-item">
                    <div className="control-header">
                      <span className="control-label">Horizontal (N)</span>
                      <span className="control-val">{n}</span>
                    </div>
                    <input 
                      type="range" min="1" max="20" step="0.25" 
                      value={n} 
                      onChange={(e) => {
                        triggerHaptic(ImpactStyle.Light)
                        setFreqInputStr('')
                        setN(parseFloat(e.target.value))
                      }} 
                    />
                  </div>
                  
                  <div className="control-item" style={{ marginTop: '0.45rem' }}>
                    <div className="control-header">
                      <span className="control-label">Vertical (M)</span>
                      <span className="control-val">{m}</span>
                    </div>
                    <input 
                      type="range" min="1" max="20" step="0.25" 
                      value={m} 
                      onChange={(e) => {
                        triggerHaptic(ImpactStyle.Light)
                        setFreqInputStr('')
                        setM(parseFloat(e.target.value))
                      }} 
                    />
                  </div>

                  {viewMode === 'zero-g-cube' && (
                    <div className="control-item" style={{ marginTop: '0.45rem' }}>
                      <div className="control-header">
                        <span className="control-label" style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                          <Box size={11} style={{ color: '#00f3ff' }} />
                          <span>Zero-G Depth (L)</span>
                        </span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.32rem' }}>
                          <button
                            type="button"
                            onClick={() => {
                              triggerHaptic(ImpactStyle.Light)
                              setAutoL((prev) => !prev)
                            }}
                            className={`toggle-badge ${autoL ? 'active' : ''}`}
                            style={{ fontSize: '0.52rem', padding: '0.08rem 0.36rem' }}
                            title="Automatically couple Z-axis mode (L) to the live Hz frequency"
                          >
                            {autoL ? 'AUTO HZ' : 'MANUAL'}
                          </button>
                          <span className="control-val">{effectiveL}</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min="1"
                        max="20"
                        step="0.25"
                        value={effectiveL}
                        onChange={(e) => {
                          triggerHaptic(ImpactStyle.Light)
                          setAutoL(false)
                          setL(parseFloat(e.target.value))
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* Desmos-Style Interactive Wave & Coordinate Math Graph */}
                <DesmosWaveGraph
                  n={n}
                  m={m}
                  frequency={resonantFrequency}
                  waveAmplitude={waveAmplitude}
                  waveSpeed={waveSpeed}
                  waveMode={waveMode}
                  onChangeWaveMode={setWaveMode}
                  isPlaying={isPlaying}
                  probePoint={probePoint}
                  fullStage={false}
                  onToggleFullStage={() => setViewMode(viewMode === 'graph' ? '3d-hybrid' : 'graph')}
                />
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
                  <span>{isVideoFile ? 'Synced Video' : 'Audio & Video'}</span>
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
                    className={`file-dropzone compact-dropzone ${isDraggingFile ? 'drag-over' : ''}`}
                    onClick={() => fileInputRef.current?.click()}
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                  >
                    <Upload size={18} className="dropzone-icon" />
                    <div className="dropzone-text-col">
                      <span className="dropzone-text">Upload or drop audio / video</span>
                      <span className="dropzone-sub">MP3, WAV, FLAC, MP4, WEBM</span>
                    </div>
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
                            {detectedMediaFreq > 0 ? `♪ ${detectedMediaFreq} Hz (${getNoteName(detectedMediaFreq)})` : 'Analyzing...'}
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
                        title={isMediaPlaying ? 'Pause Track' : 'Play Track'}
                      >
                        {isMediaPlaying ? <Pause size={15} /> : <Play size={15} />}
                        <span>{isMediaPlaying ? 'PAUSE' : 'PLAY'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="media-upload-another-btn"
                        title="Upload another audio or video file"
                      >
                        <Upload size={13} />
                        <span>FILE</span>
                      </button>

                      <button 
                        onClick={handleCloseMedia}
                        className="media-close-btn"
                        title="Close Track"
                      >
                        <X size={15} />
                      </button>
                    </div>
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

      case 'card-yt': {
        const visibleSongHistory = songHistory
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
                <span className="card-title-text" style={{ color: isMediaActive || isTabAudioActive ? '#22c55e' : '#00f3ff' }}>
                  <Music size={14} />
                  <span>Music & Media</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('left', 'card-yt', index, total)}
                {isTabAudioActive ? (
                  <span className="toggle-badge active" style={{ background: '#22c55e', borderColor: '#22c55e', color: '#050507', fontSize: '0.58rem' }}>
                    TAB LIVE
                  </span>
                ) : isMediaActive ? (
                  <span className="toggle-badge active" style={{ background: '#22c55e', borderColor: '#22c55e', color: '#050507', fontSize: '0.58rem' }}>
                    {isMediaPlaying ? 'PLAYING' : 'PAUSED'}
                  </span>
                ) : (
                  visibleSongHistory.length > 0 && (
                    <span className="card-collapsed-summary">{visibleSongHistory.length} Recent</span>
                  )
                )}
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-yt'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            <input 
              type="file" 
              ref={fileInputRef} 
              accept="audio/*,video/*" 
              onChange={handleFileChange} 
              className="hidden-file-input" 
            />

            {!collapsedCards['card-yt'] && (
              <div className="card-body">
                <form 
                  onSubmit={(e) => {
                    e.preventDefault()
                    void handleMusicInputSubmit()
                  }}
                  className="yt-input-row"
                >
                  <input
                    type="text"
                    placeholder={IS_PUBLIC_WEB ? 'Search YouTube or paste a YouTube link' : 'Search a song, or paste a YouTube / Spotify link'}
                    title={IS_PUBLIC_WEB ? 'Search YouTube videos or paste a YouTube link' : 'Song name, YouTube or YouTube Music link / playlist / album, or Spotify track / album / playlist link'}
                    value={youtubeUrl}
                    onChange={(e) => {
                      setYoutubeUrl(e.target.value)
                      if (ytError) setYtError(null)
                    }}
                    className="yt-input"
                    disabled={isYtLoading || isLookingUp}
                  />
                  <button 
                    type="submit" 
                    className="yt-load-btn"
                    disabled={isYtLoading || isLookingUp || !youtubeUrl.trim()}
                  >
                    {isYtLoading || isLookingUp ? (
                      <RefreshCw size={13} className="animate-spin" />
                    ) : /^https?:|\.com\/|youtu\.be/i.test(youtubeUrl.trim()) || !youtubeUrl.trim() ? (
                      <Play size={13} />
                    ) : (
                      <Search size={13} />
                    )}
                    <span>{/^https?:|\.com\/|youtu\.be/i.test(youtubeUrl.trim()) || !youtubeUrl.trim() ? 'LOAD' : 'FIND'}</span>
                  </button>
                </form>

                {!IS_PUBLIC_WEB && (
                  <div className="music-source-hint">
                    <span>YouTube</span>
                    <span>YouTube Music</span>
                    <span>Spotify links</span>
                  </div>
                )}

                {IS_PUBLIC_WEB && (
                  <div className="tab-audio-capture-box" style={{ marginTop: '0.45rem' }}>
                    <button
                      type="button"
                      onClick={() => void handleToggleTabAudio(Boolean(youtubeVideoId))}
                      className={`tab-audio-btn ${isTabAudioActive ? 'active' : youtubeVideoId ? 'pulse-sync' : ''}`}
                    >
                      <Monitor size={14} />
                      <span>
                        {isTabAudioActive
                          ? 'Synced to Live Tab Audio (Stop)'
                          : youtubeVideoId
                            ? 'Sync Visualizer to YouTube Audio'
                            : 'Sync Visualizer to Browser Tab Audio'}
                      </span>
                    </button>
                    <div className="tab-audio-hint">
                      {isTabAudioActive
                        ? `Live: ${tabAudioTitle || 'Tab Audio'}${detectedMediaFreq > 0 ? ` · ♪ ${detectedMediaFreq} Hz` : ''}`
                        : youtubeVideoId
                          ? '1 click: choose this GuruShake tab & keep "Share tab audio" ON.'
                          : 'Search YouTube above, or sync audio from any YouTube / Spotify tab.'}
                    </div>
                    {tabAudioError && (
                      <div className="yt-status-msg yt-status-error" style={{ wordBreak: 'break-word', overflowWrap: 'anywhere' }}>
                        <X size={12} style={{ flexShrink: 0 }} />
                        <span>{tabAudioError}</span>
                      </div>
                    )}
                  </div>
                )}

                {(isYtLoading || isLookingUp) && (
                  <div className="yt-status-msg yt-status-loading">
                    <RefreshCw size={12} className="animate-spin" />
                    <span>{lookupStatus || 'Loading audio…'}</span>
                  </div>
                )}

                {/* Search results */}
                {searchResults && searchResults.length > 0 && (
                  <div className="music-list music-search-results">
                    <div className="music-list-header">
                      <span className="music-list-title">
                        <Search size={11} /> Results for “{searchQueryLabel}”
                      </span>
                      <button type="button" className="music-list-close" onClick={() => setSearchResults(null)} title="Close results">
                        <X size={12} />
                      </button>
                    </div>
                    {searchResults.map((track) => (
                      <div key={track.videoId} className="music-row">
                        {track.thumbnail && <img className="music-row-thumb" src={track.thumbnail} alt="" loading="lazy" />}
                        <div className="music-row-text">
                          <span className="music-row-title" title={track.title}>{track.title}</span>
                          <span className="music-row-sub">
                            {track.artist}
                            {track.duration ? ` · ${formatTrackTime(track.duration)}` : ''}
                          </span>
                        </div>
                        <button type="button" className="music-row-btn primary" onClick={() => handlePlaySearchResult(track)} title="Play now">
                          <Play size={12} />
                        </button>
                        <button type="button" className="music-row-btn" onClick={() => handleAddToQueue(track)} title="Add to queue">
                          <ListPlus size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Play queue (playlists, albums, Spotify links, queued search results) */}
                {queue.length > 0 && (
                  <div className="music-list music-queue">
                    <div className="music-list-header">
                      <span className="music-list-title" title={queueTitle}>
                        <ListMusic size={11} /> {queueTitle || 'Up Next'} · {queue.length}
                      </span>
                      <div className="music-list-actions">
                        <button
                          type="button"
                          className="music-list-close"
                          onClick={() => void playQueueAt(queue, Math.max(0, queueIndex - 1))}
                          disabled={queueIndex <= 0 || isYtLoading}
                          title="Previous song"
                        >
                          <SkipBack size={12} />
                        </button>
                        <button
                          type="button"
                          className="music-list-close"
                          onClick={() => void playQueueAt(queue, queueIndex + 1)}
                          disabled={queueIndex >= queue.length - 1 || isYtLoading}
                          title="Next song"
                        >
                          <SkipForward size={12} />
                        </button>
                        <button type="button" className="music-list-close" onClick={handleClearQueue} title="Clear queue">
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                    <div className="music-queue-scroll">
                      {queue.map((track, i) => (
                        <div
                          key={`${track.videoId || track.spotifyUrl}-${i}`}
                          className={`music-row ${i === queueIndex ? 'is-current' : ''}`}
                          onDoubleClick={() => void playQueueAt(queue, i)}
                        >
                          <span className="music-row-index">{i === queueIndex ? <Volume2 size={11} /> : i + 1}</span>
                          <div className="music-row-text">
                            <span className="music-row-title" title={track.title}>{track.title}</span>
                            <span className="music-row-sub">
                              {track.artist}
                              {track.duration ? ` · ${formatTrackTime(track.duration)}` : ''}
                              {track.source === 'spotify' ? ' · Spotify' : ''}
                            </span>
                          </div>
                          {i !== queueIndex && (
                            <>
                              <button type="button" className="music-row-btn" onClick={() => void playQueueAt(queue, i)} title="Play this song">
                                <Play size={11} />
                              </button>
                              <button type="button" className="music-row-btn" onClick={() => handleRemoveFromQueue(i)} title="Remove from queue">
                                <X size={11} />
                              </button>
                            </>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {ytError && (
                  <div className="yt-status-msg yt-status-error" style={{ wordBreak: 'break-word', overflowWrap: 'anywhere' }}>
                    <X size={12} style={{ flexShrink: 0 }} />
                    <span>{ytError}</span>
                  </div>
                )}

                {/* Unified Local File Upload or Active Track Bar */}
                <div style={{ marginTop: '0.55rem' }}>
                  {!isMediaActive ? (
                    <div 
                      className={`file-dropzone compact-dropzone ${isDraggingFile ? 'drag-over' : ''}`}
                      onClick={() => fileInputRef.current?.click()}
                      onDragOver={handleDragOver}
                      onDrop={handleDrop}
                    >
                      <Upload size={16} className="dropzone-icon" />
                      <div className="dropzone-text-col">
                        <span className="dropzone-text">Or drop local audio / video file</span>
                        <span className="dropzone-sub">MP3, WAV, FLAC, MP4, WEBM</span>
                      </div>
                    </div>
                  ) : (
                    <div className="media-playback-box">
                      <div className="media-track-info">
                        <div className="media-track-icon-wrapper">
                          {youtubeVideoId ? <Youtube size={16} style={{ color: '#ff0000' }} /> : isVideoFile ? <Video size={16} /> : <FileAudio size={16} />}
                        </div>
                        <div className="media-track-meta">
                          <span className="media-filename" title={mediaFileName}>{mediaFileName}</span>
                          <div className="media-meta-row">
                            <span className="media-freq-indicator">
                              {detectedMediaFreq > 0 ? `♪ ${detectedMediaFreq} Hz (${getNoteName(detectedMediaFreq)})` : 'Analyzing...'}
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
                          title={isMediaPlaying ? 'Pause Track' : 'Play Track'}
                        >
                          {isMediaPlaying ? <Pause size={15} /> : <Play size={15} />}
                          <span>{isMediaPlaying ? 'PAUSE' : 'PLAY'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="media-upload-another-btn"
                          title="Choose a local audio or video file"
                        >
                          <Upload size={13} />
                          <span>FILE</span>
                        </button>

                        <button 
                          onClick={handleCloseMedia}
                          className="media-close-btn"
                          title="Close Track"
                        >
                          <X size={15} />
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Recent Songs History (Last 5 Songs put through the site) */}
                <div className={`song-history-section ${isRecentSongsCollapsed ? 'is-collapsed' : ''}`}>
                  <button
                    type="button"
                    className="song-history-header"
                    onClick={toggleRecentSongsCollapsed}
                    title={isRecentSongsCollapsed ? 'Expand Recent Songs' : 'Minimize Recent Songs'}
                  >
                    <div className="song-history-title">
                      <History size={12} className="song-history-icon" />
                      <span>Recent Songs</span>
                    </div>
                    <div className="song-history-header-right">
                      <span className="song-history-count">{visibleSongHistory.length}/{MAX_SONG_HISTORY}</span>
                      <ChevronDown size={13} className={`card-chevron ${isRecentSongsCollapsed ? 'collapsed' : ''}`} />
                    </div>
                  </button>

                  {!isRecentSongsCollapsed && (
                    visibleSongHistory.length === 0 ? (
                      <div className="song-history-empty">
                        Your last 5 {IS_PUBLIC_WEB ? 'local files' : 'songs'} will be saved here for instant replay.
                      </div>
                    ) : (
                      <div className="song-history-list">
                        {visibleSongHistory.map((item, idx) => {
                          const isCurrentTrack =
                            isMediaActive &&
                            ((item.source === 'youtube' && youtubeVideoId === item.videoId) ||
                              (item.source === 'file' && mediaFileName === (item.fileName || item.title)))

                          return (
                            <div
                              key={item.id}
                              className={`song-history-item ${isCurrentTrack ? 'is-playing' : ''}`}
                              onClick={() => handleReplayHistoryItem(item)}
                              title={`Click to ${isCurrentTrack ? (isMediaPlaying ? 'pause' : 'resume') : 'replay'}: ${item.title}`}
                            >
                              <div className="song-history-thumb">
                                {item.source === 'youtube' && item.videoId ? (
                                  <img
                                    src={`https://i.ytimg.com/vi/${item.videoId}/default.jpg`}
                                    alt={item.title}
                                    className="song-history-thumb-img"
                                  />
                                ) : (
                                  <div className="song-history-file-icon">
                                    {item.isVideo ? <Video size={13} /> : <Music size={13} />}
                                  </div>
                                )}
                                <span className="song-history-index">{idx + 1}</span>
                              </div>

                              <div className="song-history-meta">
                                <span className="song-history-name">{item.title}</span>
                                <div className="song-history-sub">
                                  <span className={`song-history-source-tag ${item.source}`}>
                                    {item.source === 'youtube' ? 'YT' : item.isVideo ? 'VID' : 'AUDIO'}
                                  </span>
                                  {item.duration > 0 && (
                                    <span>{formatTime(item.duration)}</span>
                                  )}
                                  {isCurrentTrack && (
                                    <span className="song-history-live-pill">
                                      {isMediaPlaying ? '● PLAYING' : 'PAUSED'}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="song-history-actions">
                                <button
                                  type="button"
                                  className={`song-history-replay-btn ${isCurrentTrack && isMediaPlaying ? 'active' : ''}`}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    handleReplayHistoryItem(item)
                                  }}
                                  title={isCurrentTrack ? (isMediaPlaying ? 'Pause' : 'Resume') : 'Replay Song'}
                                >
                                  {isCurrentTrack && isMediaPlaying ? (
                                    <Pause size={11} />
                                  ) : (
                                    <Play size={11} style={{ marginLeft: '1px' }} />
                                  )}
                                </button>
                                <button
                                  type="button"
                                  className="song-history-remove-btn"
                                  onClick={(e) => handleRemoveHistoryItem(item.id, e)}
                                  title="Remove from history"
                                >
                                  <X size={11} />
                                </button>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )
                  )}
                </div>
              </div>
            )}
          </section>
        )
      }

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
                      triggerHaptic(ImpactStyle.Light)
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
                      triggerHaptic(ImpactStyle.Light)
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
      case 'card-3d-waves':
        return (
          <section
            key="card-3d-waves"
            className={`control-group wave-3d-card ${collapsedCards['card-3d-waves'] ? 'is-collapsed' : ''}`}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-3d-waves')}>
              <div className="card-header-left">
                <span className="card-title-text">
                  <Waves size={14} style={{ color: '#00f3ff' }} />
                  <span>3D Wave & Topo Map</span>
                </span>
              </div>
              <div className="card-header-right">
                <span
                  className="toggle-badge active"
                  style={{
                    fontSize: '0.58rem',
                    background: viewMode !== '2d' ? 'rgba(0, 243, 255, 0.18)' : 'rgba(255,255,255,0.08)',
                    borderColor: viewMode !== '2d' ? '#00f3ff' : 'rgba(255,255,255,0.18)',
                    color: viewMode !== '2d' ? '#00f3ff' : '#aaa'
                  }}
                >
                  {viewMode === 'zero-g-cube'
                    ? `ZERO-G ${zeroGShapeLabel.toUpperCase()}`
                    : viewMode === '2d'
                      ? '2D PLATE'
                      : viewMode === '3d-hybrid'
                        ? '3D + SAND'
                        : viewMode === '3d-map'
                          ? '3D MAP'
                          : 'WAVE GRAPH'}
                </span>
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-3d-waves'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            {!collapsedCards['card-3d-waves'] && (
              <div className="card-body">
                {viewMode === 'zero-g-cube' && (
                  <div className="panel-sub-section" style={{ marginTop: 0, paddingTop: 0, borderTop: 'none', marginBottom: '0.6rem' }}>
                    <div className="panel-sub-header">
                      <div className="panel-sub-title">
                        <Box size={12} style={{ color: '#00f3ff' }} />
                        <span>3D Shape</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={handleToggleZeroGSwirl}
                          className={`toggle-badge ${zeroGSwirl ? 'active' : ''}`}
                          style={{ fontSize: '0.52rem', padding: '0.08rem 0.4rem' }}
                          title="Let particles slowly flow along their shells"
                        >
                          {zeroGSwirl ? 'SWIRL ON' : 'SWIRL OFF'}
                        </button>
                        <span className="panel-sub-tag">{zeroGShapeLabel.toUpperCase()}</span>
                      </div>
                    </div>
                    <div className="zero-g-shape-grid">
                      {ZERO_G_SHAPES.map((shape) => {
                        const ShapeIcon = ZERO_G_SHAPE_ICONS[shape.id]
                        return (
                          <button
                            key={shape.id}
                            type="button"
                            className={`zero-g-shape-tile ${zeroGShape === shape.id ? 'active' : ''}`}
                            onClick={() => handleSelectZeroGShape(shape.id)}
                            title={`Zero-G ${shape.label}`}
                          >
                            <ShapeIcon size={16} />
                            <span>{shape.label}</span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
                {/* 1. Wave Propagation Physics Mode */}
                <div className="panel-sub-section" style={{ marginTop: 0, paddingTop: 0, borderTop: 'none' }}>
                  <div className="panel-sub-header">
                    <div className="panel-sub-title">
                      <Activity size={12} style={{ color: '#00f3ff' }} />
                      <span>Wave Travel Mode</span>
                    </div>
                    <span className="panel-sub-tag">{waveMode.toUpperCase()}</span>
                  </div>
                  <div className="wave-prop-grid">
                    {(
                      [
                        { id: 'static', label: 'Static 3D', desc: 'Non-moving 3D wave' },
                        { id: 'traveling', label: 'Radial Ripple', desc: 'Outward traveling waves' },
                        { id: 'standing', label: 'Standing 3D', desc: 'Harmonic peaks & nodes' },
                        { id: 'directional', label: 'Directional', desc: 'Sweeping wave train' },
                        { id: 'interference', label: 'Dual Source', desc: 'Twin emitter interference' },
                      ] as const
                    ).map((wm) => (
                      <button
                        key={wm.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(ImpactStyle.Light)
                          setWaveMode(wm.id)
                          if (viewMode === '2d') setViewMode('3d-hybrid')
                        }}
                        className={`timbre-chip ${waveMode === wm.id ? 'active' : ''}`}
                      >
                        <span className="timbre-chip-title">{wm.label}</span>
                        <span className="timbre-chip-sub">{wm.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 2. Wave Elevation Height & Wave Travel Speed */}
                <div className="panel-sub-section" style={{ marginTop: '0.55rem' }}>
                  <div className="control-item">
                    <div className="control-header">
                      <span className="control-label">3D Wave Elevation (Height)</span>
                      <span className="control-val">{waveAmplitude.toFixed(2)}x</span>
                    </div>
                    <input
                      type="range"
                      min="0.15"
                      max="2.5"
                      step="0.05"
                      value={waveAmplitude}
                      onChange={(e) => {
                        setWaveAmplitude(parseFloat(e.target.value))
                        if (viewMode === '2d') setViewMode('3d-hybrid')
                      }}
                    />
                  </div>

                  <div className="control-item" style={{ marginTop: '0.45rem' }}>
                    <div className="control-header">
                      <span className="control-label">Wave Propagation Speed</span>
                      <span className="control-val">{waveSpeed.toFixed(1)}x</span>
                    </div>
                    <input
                      type="range"
                      min="0.2"
                      max="3.0"
                      step="0.1"
                      value={waveSpeed}
                      onChange={(e) => setWaveSpeed(parseFloat(e.target.value))}
                    />
                  </div>
                </div>

                {/* 3. Topographic Map Color Palette & Elevation Scale */}
                <div className="panel-sub-section" style={{ marginTop: '0.55rem' }}>
                  <div className="panel-sub-header">
                    <div className="panel-sub-title">
                      <Compass size={12} style={{ color: '#00f3ff' }} />
                      <span>Topographic Map Palette</span>
                    </div>
                    <span className="panel-sub-tag" style={{ fontSize: '0.54rem', color: '#94a3b8' }}>
                      Trough (-Z) → Crest (+Z)
                    </span>
                  </div>
                  <div className="topo-palette-grid">
                    {TOPO_PALETTES.map((pal) => (
                      <button
                        key={pal.id}
                        type="button"
                        onClick={() => {
                          triggerHaptic(ImpactStyle.Light)
                          setTopoPalette(pal.id)
                          if (viewMode === '2d') setViewMode('3d-hybrid')
                        }}
                        className={`topo-palette-btn ${topoPalette === pal.id ? 'active' : ''}`}
                      >
                        <span className="topo-palette-bar" style={{ background: paletteGradientCss(pal, particleColor) }} />
                        <span className="topo-palette-label">{pal.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* 4. 3D Particle Wave Layers & Camera Angle Presets */}
                <div className="panel-sub-section" style={{ marginTop: '0.55rem' }}>
                  <div className="control-header" style={{ marginBottom: '0.35rem' }}>
                    <span className="control-label" style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                      <Eye size={12} style={{ color: '#00f3ff' }} />
                      <span>Particle Layers & Camera Angle</span>
                    </span>
                  </div>
                  <div className={`layer-toggles-row ${viewMode === 'zero-g-cube' ? 'four-cols' : ''}`}>
                    {viewMode === 'zero-g-cube' && (
                      <button
                        type="button"
                        onClick={() => setShowHoloFrame((prev) => !prev)}
                        className={`preset-pill-btn ${showHoloFrame ? 'active' : ''}`}
                        title="Toggle Connected Holographic Cube Frame & Glass Walls"
                      >
                        Holo Frame
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShow3DSurface((prev) => !prev)}
                      className={`preset-pill-btn ${show3DSurface ? 'active' : ''}`}
                      title="Toggle 3D Volumetric Wave Particle Cloud"
                    >
                      Wave Cloud
                    </button>
                    <button
                      type="button"
                      onClick={() => setShow3DWireframe((prev) => !prev)}
                      className={`preset-pill-btn ${show3DWireframe ? 'active' : ''}`}
                      title="Toggle 3D Cartesian Coordinate Axes & Grid (X, Y, Z)"
                    >
                      3D Axes
                    </button>
                    <button
                      type="button"
                      onClick={() => setShow3DContours((prev) => !prev)}
                      className={`preset-pill-btn ${show3DContours ? 'active' : ''}`}
                      title="Toggle Topographic Iso-Elevation Contour Rings"
                    >
                      Contours
                    </button>
                  </div>

                  <div className="size-presets-row five-cols" style={{ marginTop: '0.4rem' }}>
                    {(
                      [
                        { id: 'iso', label: 'Iso 3D' },
                        { id: 'side', label: 'Side' },
                        { id: 'top', label: 'Overhead' },
                        { id: 'bottom', label: 'Under' },
                        { id: 'front', label: 'Front' },
                      ] as const
                    ).map((cam) => (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => {
                          handleSelectCameraPreset(cam.id)
                          if (viewMode === '2d' || viewMode === 'graph') setViewMode('3d-hybrid')
                        }}
                        className={`preset-pill-btn ${cameraPreset === cam.id ? 'active' : ''}`}
                      >
                        {cam.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>
        )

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
                  <Palette size={14} style={{ color: '#00f3ff' }} />
                  <span>Visuals & Particles</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('right', 'card-color', index, total)}
                <span className="card-collapsed-summary">{(particleCount / 1000).toFixed(0)}k</span>
                <span 
                  style={{ 
                    width: 12, 
                    height: 12, 
                    borderRadius: '50%', 
                    background: isColorCycling
                      ? 'conic-gradient(#ff0055, #ffaa00, #00ff66, #00f3ff, #7700ff, #ff0055)'
                      : particleColor, 
                    boxShadow: isColorCycling ? '0 0 8px #00f3ff' : `0 0 6px ${particleColor}`,
                    display: 'inline-block'
                  }} 
                />
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-color'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            {!collapsedCards['card-color'] && (
              <div className="card-body">
                {/* Color Swatches + Custom Color Picker + Step/Cycle Controls */}
                <div className="color-presets-row">
                  {COLOR_PRESETS.map((preset) => (
                    <button
                      key={preset.hex}
                      title={preset.name}
                      onClick={() => {
                        setIsColorCycling(false)
                        setParticleColor(preset.hex)
                      }}
                      className={`color-swatch-btn ${!isColorCycling && particleColor.toLowerCase() === preset.hex.toLowerCase() ? 'active' : ''}`}
                      style={{ backgroundColor: preset.hex, color: preset.hex }}
                    />
                  ))}
                  <input
                    type="color"
                    value={particleColor}
                    onChange={(e) => {
                      setIsColorCycling(false)
                      setParticleColor(e.target.value)
                    }}
                    className="color-picker-input"
                    title="Choose custom particle color"
                    style={{ width: 28, height: 28, padding: 0, borderRadius: '50%', cursor: 'pointer' }}
                  />
                </div>

                {/* Color Rotation (Auto-Cycle & Next Preset) */}
                <div className="panel-sub-section" style={{ marginTop: '0.6rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="control-label" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <RotateCw size={12} className={isColorCycling ? 'animate-spin-slow' : ''} style={{ color: isColorCycling ? '#00f3ff' : 'var(--text-dim)' }} />
                      <span>Rotate Colors</span>
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(ImpactStyle.Light)
                          setIsColorCycling(false)
                          const curIdx = COLOR_PRESETS.findIndex((p) => p.hex.toLowerCase() === particleColor.toLowerCase())
                          const nextIdx = (curIdx + 1) % COLOR_PRESETS.length
                          setParticleColor(COLOR_PRESETS[nextIdx].hex)
                        }}
                        className="toggle-badge"
                        style={{ fontSize: '0.58rem' }}
                        title="Step to next preset color"
                      >
                        NEXT
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          triggerHaptic(ImpactStyle.Light)
                          setIsColorCycling((prev) => !prev)
                        }}
                        className={`toggle-badge ${isColorCycling ? 'active' : ''}`}
                        style={{
                          fontSize: '0.58rem',
                          background: isColorCycling ? 'linear-gradient(90deg, #ff0077, #00f3ff)' : undefined,
                          color: isColorCycling ? '#ffffff' : undefined,
                          borderColor: isColorCycling ? '#00f3ff' : undefined
                        }}
                        title="Automatically smoothly cycle through the color spectrum"
                      >
                        {isColorCycling ? `AUTO ${colorCycleSpeed.toFixed(1)}x` : 'AUTO OFF'}
                      </button>
                    </div>
                  </div>

                  {isColorCycling && (
                    <div className="control-item" style={{ marginTop: '0.45rem' }}>
                      <div className="control-header">
                        <span className="control-label" style={{ fontSize: '0.62rem' }}>Cycle Speed</span>
                        <span className="control-val" style={{ fontSize: '0.62rem' }}>{colorCycleSpeed.toFixed(1)}x</span>
                      </div>
                      <input
                        type="range"
                        min="0.2"
                        max="4.0"
                        step="0.2"
                        value={colorCycleSpeed}
                        onChange={(e) => setColorCycleSpeed(parseFloat(e.target.value))}
                      />
                    </div>
                  )}
                </div>

                {/* Particle Density Slider */}
                <div className="panel-sub-section" style={{ marginTop: '0.65rem' }}>
                  <div className="control-item">
                    <div className="control-header">
                      <span className="control-label">Particle Density</span>
                      <span className="control-val">{(particleCount / 1000).toFixed(1)}k</span>
                    </div>
                    <input 
                      type="range" 
                      min={devicePerf.minParticles} 
                      max={devicePerf.maxParticles} 
                      step={devicePerf.stepParticles} 
                      value={Math.min(particleCount, devicePerf.maxParticles)} 
                      onChange={(e) => {
                        triggerHaptic(ImpactStyle.Light)
                        setParticleCount(parseInt(e.target.value))
                      }} 
                    />
                  </div>
                </div>

                {/* Optional Rhythmic Beat Pulse Toggle */}
                <div className="panel-sub-section" style={{ marginTop: '0.55rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span className="control-label" style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Activity size={12} style={{ color: isPulsing ? '#ff7700' : 'var(--text-dim)' }} />
                      <span>Beat Pulse</span>
                    </span>
                    <button 
                      type="button"
                      onClick={() => setIsPulsing(!isPulsing)}
                      className={`toggle-badge ${isPulsing ? 'active' : ''}`}
                      style={{
                        fontSize: '0.6rem',
                        background: isPulsing ? '#ff7700' : undefined,
                        color: isPulsing ? '#000000' : undefined,
                        borderColor: isPulsing ? '#ff7700' : undefined
                      }}
                    >
                      {isPulsing ? `${pulseTempoBpm} BPM` : 'OFF'}
                    </button>
                  </div>

                  {isPulsing && (
                    <div className="control-item" style={{ marginTop: '0.45rem' }}>
                      <input 
                        type="range" min="20" max="360" step="5"
                        value={pulseTempoBpm}
                        onChange={(e) => setPulseTempoBpm(parseInt(e.target.value))}
                      />
                    </div>
                  )}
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
                  <Layers size={14} style={{ color: '#00f3ff' }} />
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
                    type="range" 
                    min={devicePerf.minParticles} 
                    max={devicePerf.maxParticles} 
                    step={devicePerf.stepParticles} 
                    value={Math.min(particleCount, devicePerf.maxParticles)} 
                    onChange={(e) => {
                      triggerHaptic(ImpactStyle.Light)
                      setParticleCount(parseInt(e.target.value))
                    }} 
                  />
                </div>

                {/* Quick Density Presets */}
                <div className="density-presets-row">
                  {[
                    { label: 'Light', count: devicePerf.minParticles + Math.round((devicePerf.defaultParticles - devicePerf.minParticles) * 0.4) },
                    { label: 'Balanced', count: devicePerf.defaultParticles },
                    { label: 'Max', count: devicePerf.maxParticles }
                  ].map((pill) => (
                    <button
                      key={pill.label}
                      type="button"
                      className={`density-pill-btn ${Math.abs(particleCount - pill.count) < (devicePerf.stepParticles || 2000) ? 'active' : ''}`}
                      onClick={() => {
                        triggerHaptic(ImpactStyle.Medium)
                        setParticleCount(pill.count)
                      }}
                    >
                      <span className="density-pill-label">{pill.label}</span>
                      <span className="density-pill-count">{(pill.count / 1000).toFixed(0)}k</span>
                    </button>
                  ))}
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
                {!isNamingPreset ? (
                  <button 
                    onClick={handleSavePreset}
                    className="save-pattern-btn"
                    title="Save current frequency and pattern parameters"
                  >
                    <Star size={14} fill="currentColor" />
                    <span>Save Current Pattern</span>
                  </button>
                ) : (
                  <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.55rem' }}>
                    <input
                      type="text"
                      value={presetNameInput}
                      onChange={(e) => setPresetNameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmSavePreset()
                        if (e.key === 'Escape') setIsNamingPreset(false)
                      }}
                      placeholder="Preset name..."
                      autoFocus
                      style={{
                        flex: 1,
                        minWidth: 0,
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(0, 243, 255, 0.35)',
                        borderRadius: '8px',
                        color: '#fff',
                        padding: '0.4rem 0.55rem',
                        fontSize: '0.75rem',
                        outline: 'none'
                      }}
                    />
                    <button
                      onClick={() => handleConfirmSavePreset()}
                      className="toggle-badge active"
                      style={{ padding: '0 0.65rem', fontSize: '0.7rem' }}
                    >
                      Save
                    </button>
                    <button
                      onClick={() => setIsNamingPreset(false)}
                      className="panel-swap-btn"
                      title="Cancel"
                    >
                      <X size={13} />
                    </button>
                  </div>
                )}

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
                    handleToggleRotation()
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
            className={`control-group sound-system-card ${collapsedCards['card-volume'] ? 'is-collapsed' : ''} ${dragOverCardId === 'card-volume' ? 'drag-over-card' : ''}`}
            onDragOver={(e) => handleCardDragOver('card-volume', e)}
            onDrop={(e) => handleCardDrop('right', 'card-volume', e)}
          >
            <div className="collapsible-card-header" onClick={() => toggleCard('card-volume')}>
              <div className="card-header-left">
                {renderCardReorderHandle('right', 'card-volume')}
                <span className="card-title-text">
                  <Sliders size={14} style={{ color: '#00f3ff' }} />
                  <span>Sound System</span>
                </span>
              </div>
              <div className="card-header-right">
                {renderCardReorderButtons('right', 'card-volume', index, total)}
                <span className="card-collapsed-summary" style={{ color: isMuted ? '#ff4d4d' : isAudioEnabled ? '#00f3ff' : 'var(--text-dim)' }}>
                  {isMuted ? 'MUTED' : isAudioEnabled ? `${Math.round(volume * 100)}%` : 'OFF'}
                </span>
                <ChevronDown size={14} className={`card-chevron ${collapsedCards['card-volume'] ? 'collapsed' : ''}`} />
              </div>
            </div>

            {!collapsedCards['card-volume'] && (
              <div className="card-body">
                {/* Master Volume & Output Row */}
                <div className="sound-header-row">
                  <div className="sound-meta-left">
                    <span className="control-label" style={{ fontSize: '0.65rem' }}>Master Volume</span>
                    <span className="sound-vol-badge">{isMuted ? 'Muted' : `${Math.round(volume * 100)}%`}</span>
                  </div>
                  <div className="sound-header-actions">
                    <button
                      onClick={handleToggleMute}
                      className={`sound-icon-btn ${isMuted ? 'muted' : ''}`}
                      title={isMuted ? 'Unmute master audio' : 'Mute master audio'}
                    >
                      {isMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                      <span>{isMuted ? 'MUTED' : 'MUTE'}</span>
                    </button>
                    <button 
                      onClick={handleToggleTone}
                      className={`toggle-badge ${isAudioEnabled ? 'active' : ''}`}
                      title="Turn Tone Generator On or Off"
                    >
                      {isAudioEnabled ? 'TONE ON' : 'TONE OFF'}
                    </button>
                  </div>
                </div>

                {/* Master Volume Slider */}
                <div className="sound-slider-wrapper">
                  <input 
                    type="range" min="0" max="1" step="0.01" 
                    value={isMuted ? 0 : volume} 
                    onChange={(e) => {
                      if (isMuted) setIsMuted(false)
                      setVolume(parseFloat(e.target.value))
                    }} 
                    className="sound-master-slider"
                  />
                </div>

                {/* Timbre Selection Section */}
                <div className="sound-section-divider">
                  <span>SYNTHESIS TIMBRE</span>
                </div>
                    <div className="timbre-chips-grid">
                      {(
                        [
                          { id: 'warm', label: 'Warmth', desc: 'Harmonics' },
                          { id: 'sine', label: 'Pure', desc: 'Sine Wave' },
                          { id: 'triangle', label: 'Soft', desc: 'Triangle' },
                          { id: 'sawtooth', label: 'Crisp', desc: 'Sawtooth' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          onClick={() => handleTimbreSelect(t.id)}
                          className={`timbre-chip ${soundTimbre === t.id ? 'active' : ''}`}
                          title={`${t.label} Timbre (${t.desc})`}
                        >
                          <span className="timbre-chip-title">{t.label}</span>
                          <span className="timbre-chip-sub">{t.desc}</span>
                        </button>
                      ))}
                    </div>

                    {/* 3-Band Equalizer Section */}
                    <div className="sound-section-divider">
                      <span>3-BAND MASTER EQUALIZER</span>
                    </div>

                    {/* EQ Presets Bar */}
                    <div className="eq-presets-bar">
                      {(
                        [
                          { id: 'flat', label: 'Flat' },
                          { id: 'bass', label: 'Bass Boost' },
                          { id: 'crystal', label: 'Crystal' },
                          { id: 'warm', label: 'Warm' },
                        ] as const
                      ).map((p) => (
                        <button
                          key={p.id}
                          onClick={() => handleApplyEqPreset(p.id)}
                          className={`eq-preset-chip ${activeEqPreset === p.id ? 'active' : ''}`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>

                    {/* 3 Equalizer Sliders */}
                    <div className="eq-bands-container">
                      {/* Bass Band */}
                      <div className="eq-band-item">
                        <div className="eq-band-header">
                          <span className="eq-band-title">LOW (120 Hz)</span>
                          <span className="eq-band-val">{eqLow > 0 ? `+${eqLow}` : eqLow} dB</span>
                        </div>
                        <input 
                          type="range" min="-12" max="12" step="1" 
                          value={eqLow} 
                          onChange={(e) => handleEqSlider('low', parseInt(e.target.value, 10))}
                          className="eq-band-slider bass"
                        />
                      </div>

                      {/* Mid Band */}
                      <div className="eq-band-item">
                        <div className="eq-band-header">
                          <span className="eq-band-title">MID (1 kHz)</span>
                          <span className="eq-band-val">{eqMid > 0 ? `+${eqMid}` : eqMid} dB</span>
                        </div>
                        <input 
                          type="range" min="-12" max="12" step="1" 
                          value={eqMid} 
                          onChange={(e) => handleEqSlider('mid', parseInt(e.target.value, 10))}
                          className="eq-band-slider mid"
                        />
                      </div>

                      {/* Treble Band */}
                      <div className="eq-band-item">
                        <div className="eq-band-header">
                          <span className="eq-band-title">HIGH (7 kHz)</span>
                          <span className="eq-band-val">{eqHigh > 0 ? `+${eqHigh}` : eqHigh} dB</span>
                        </div>
                        <input 
                          type="range" min="-12" max="12" step="1" 
                          value={eqHigh} 
                          onChange={(e) => handleEqSlider('high', parseInt(e.target.value, 10))}
                          className="eq-band-slider high"
                        />
                      </div>
                    </div>

                    {/* Studio Limiter / Dynamics Protector Footer Notice */}
                    <div className="eq-limiter-badge">
                      <Zap size={11} className="limiter-icon" />
                      <span>Master Studio Limiter Active • 0-Clip Protection</span>
                    </div>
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

      {/* LEFT PANEL: Frequency, Microphone & Media Visualizer */}
      <aside className={`side-panel left-panel animate-fade-in ${!isPanelsSwapped ? 'docked-left' : 'docked-right'} ${isLeftCollapsed ? 'collapsed' : ''}`}>
        <div className="brand-header">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <h1 
              className="brand-title"
              onClick={() => setShowWelcome(true)}
              title="Return to Welcome Guide"
            >
              GURUSHAKE
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <button
                onClick={() => void handleToggleDesktopFullscreen()}
                className={`panel-swap-btn ${isDesktopFullscreen ? 'active' : ''}`}
                title={isDesktopFullscreen ? "Exit Fullscreen (Hotkey: F11)" : "Enter Fullscreen (Hotkey: F11)"}
              >
                {isDesktopFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
              </button>
              {isDesktopApp && (
                <button
                  onClick={() => void handleToggleAlwaysOnTop()}
                  className={`panel-swap-btn ${isAlwaysOnTop ? 'active' : ''}`}
                  style={isAlwaysOnTop ? { borderColor: '#00f3ff', color: '#00f3ff' } : undefined}
                  title={isAlwaysOnTop ? "Pinned Always on Top (Click to Unpin)" : "Pin Window Always on Top"}
                >
                  <Layers size={13} />
                </button>
              )}
              <button
                onClick={() => setIsLeftCollapsed(true)}
                className="panel-collapse-btn"
                title="Hide Left Panel (Hotkey: [)"
              >
                {!isPanelsSwapped ? <PanelLeftClose size={15} /> : <PanelRightClose size={15} />}
              </button>
            </div>
          </div>

          {/* Left Panel Segmented Menu Navigation */}
          <div className="studio-menu-tabs">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'frequency', label: 'Frequency & Wave' },
                { id: 'media', label: 'Music & Media' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  triggerHaptic(ImpactStyle.Light)
                  setLeftMenuTab(tab.id)
                  if (tab.id === 'frequency') setCollapsedCards((p) => ({ ...p, 'card-freq': false }))
                  if (tab.id === 'media') setCollapsedCards((p) => ({ ...p, 'card-yt': false }))
                }}
                className={`studio-menu-tab-btn ${leftMenuTab === tab.id ? 'active' : ''}`}
              >
                <span>{tab.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="panel-content custom-scrollbar">
          {leftCardOrder.map((cardId, index) => renderLeftCard(cardId, index))}
        </div>
      </aside>

      {/* CENTER STAGE: Centered Video Player Above Particle Board */}
      <section 
        className={`center-stage custom-scrollbar ${((isVideoFile && videoSrc) || youtubeVideoId) ? 'with-video' : ''} ${isVideoMinimized ? 'video-minimized' : ''} ${mobileTab ? 'drawer-open' : ''} ${isDrawerExpanded ? 'expanded-drawer' : ''}`}
      >


        {/* Synchronized Video Player Above Plate (File or YouTube URL) */}
        {((isVideoFile && videoSrc) || youtubeVideoId) && (
          <div className={`stage-video-card ${isVideoMinimized ? 'is-minimized' : ''}`}>
            <div 
              className="stage-video-header"
              onClick={() => {
                if (isVideoMinimized) setIsVideoMinimized(false)
              }}
              style={{ cursor: isVideoMinimized ? 'pointer' : 'default' }}
            >
              <div className="stage-video-title">
                {isVideoMinimized && (
                  <button 
                    onClick={(e) => {
                      e.stopPropagation()
                      toggleMediaPlay()
                    }} 
                    className="stage-video-mini-play"
                    title={isMediaPlaying ? 'Pause' : 'Play'}
                  >
                    {isMediaPlaying ? <Pause size={12} /> : <Play size={12} style={{ marginLeft: '1px' }} />}
                  </button>
                )}
                {youtubeVideoId ? (
                  <Youtube size={15} style={{ color: '#ff0000', flexShrink: 0 }} />
                ) : (
                  <Video size={15} style={{ color: '#a855f7', flexShrink: 0 }} />
                )}
                <span className="stage-video-title-text">{mediaFileName}</span>
                {isVideoMinimized && detectedMediaFreq > 0 && (
                  <span className="stage-video-mini-pitch">
                    ♪ {detectedMediaFreq} Hz ({getNoteName(detectedMediaFreq)})
                  </span>
                )}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                {IS_PUBLIC_WEB && youtubeVideoId && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      void handleToggleTabAudio(true)
                    }}
                    className={`stage-sync-pill-btn ${isTabAudioActive ? 'active' : ''}`}
                    title={isTabAudioActive ? 'Stop syncing YouTube audio' : '1-click sync visualizer to this YouTube player'}
                  >
                    <Monitor size={12} />
                    <span>{isTabAudioActive ? 'SYNCED' : 'SYNC AUDIO'}</span>
                  </button>
                )}
                <span 
                  className="stage-video-badge" 
                  style={{ 
                    borderColor: youtubeVideoId ? '#ff0000' : undefined, 
                    color: youtubeVideoId ? '#ff0000' : undefined 
                  }}
                >
                  {youtubeVideoId ? (isVideoMinimized ? 'YT' : 'YOUTUBE') : (isVideoMinimized ? 'SYNC' : 'SYNCED')}
                </span>
                <button 
                  onClick={(e) => {
                    e.stopPropagation()
                    setIsVideoMinimized(!isVideoMinimized)
                  }}
                  className="stage-video-btn"
                  title={isVideoMinimized ? 'Expand Video' : 'Minimize Video'}
                >
                  {isVideoMinimized ? <Maximize2 size={13} /> : <Minimize2 size={13} />}
                </button>
                <button 
                  onClick={(e) => {
                    e.stopPropagation()
                    handleCloseMedia()
                  }}
                  className="stage-video-btn close-btn"
                  title="Close Video"
                >
                  <X size={13} />
                </button>
              </div>
            </div>

            {/* Interactive Timeline Scrubber & Time Readout (local/desktop media only; YouTube IFrame has native controls) */}
            {!(IS_PUBLIC_WEB && youtubeVideoId) && (
              <div 
                className="stage-video-timeline-row"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="stage-video-time-text">{formatTime(mediaCurrentTime)}</span>
                <input 
                  type="range"
                  min="0"
                  max={mediaDuration || 100}
                  step="0.1"
                  value={mediaCurrentTime}
                  onChange={(e) => handleSeekMedia(parseFloat(e.target.value))}
                  className="stage-video-scrubber"
                  aria-label="Seek video timeline"
                />
                <span className="stage-video-time-text">{formatTime(mediaDuration)}</span>
              </div>
            )}

            {/* Video preview & main playback controls (keep YouTube iframe mounted when minimized so audio keeps playing) */}
            <div
              style={
                IS_PUBLIC_WEB && youtubeVideoId
                  ? isVideoMinimized
                    ? { height: 0, opacity: 0, overflow: 'hidden', pointerEvents: 'none' }
                    : { display: 'block' }
                  : { display: isVideoMinimized ? 'none' : 'block' }
              }
            >
              {youtubeVideoId && IS_PUBLIC_WEB ? (
                <div
                  style={{
                    position: 'relative',
                    width: '100%',
                    aspectRatio: '16/9',
                    maxHeight: '230px',
                    borderRadius: '0 0 16px 16px',
                    overflow: 'hidden',
                    background: '#09090e',
                    borderTop: '1px solid rgba(255, 0, 0, 0.2)',
                  }}
                >
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${youtubeVideoId}?autoplay=1&rel=0&modestbranding=1`}
                    title={mediaFileName || 'YouTube Player'}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    style={{ width: '100%', height: '100%', border: 0 }}
                  />
                </div>
              ) : youtubeVideoId ? (
                <div 
                  style={{ 
                    position: 'relative', 
                    width: '100%', 
                    aspectRatio: '16/9', 
                    maxHeight: '230px', 
                    borderRadius: '0 0 16px 16px', 
                    overflow: 'hidden', 
                    background: '#09090e', 
                    borderTop: '1px solid rgba(255, 0, 0, 0.2)' 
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
          </div>
        )}

        {/* Single Clean Dimension & View Mode Switcher Above the Frameless Stage */}
        <div className="plate-hud-top-bar" onClick={(e) => e.stopPropagation()}>
          <div className="plate-dimension-pill-group">
            {(
              [
                { id: '2d', label: '2D Cymatics', icon: Layers },
                { id: '3d-hybrid', label: '3D + Sand', icon: Waves },
                { id: '3d-map', label: '3D Wave', icon: Compass },
                { id: 'zero-g-cube', label: 'Zero-G', icon: ZERO_G_SHAPE_ICONS[zeroGShape] },
                { id: 'graph', label: 'Wave Graph', icon: Activity },
              ] as const
            ).map((item) => {
              const IconComp = item.icon
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(ImpactStyle.Light)
                    setViewMode(item.id)
                  }}
                  className={`plate-dim-btn ${viewMode === item.id ? 'active' : ''}`}
                  title={
                    item.id === 'zero-g-cube'
                      ? 'Switch to Zero-Gravity 3D Shapes (Hotkey: G)'
                      : `Switch to ${item.label} (Hotkey: V)`
                  }
                >
                  <IconComp size={12} />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </div>

          <button
            type="button"
            onClick={() => setShowBoardInfo((prev) => !prev)}
            className={`board-info-pill-btn ${showBoardInfo ? 'active' : ''}`}
            title="Quick Guide, Safety & Legal Info"
          >
            <HelpCircle size={13} />
            <span>Info</span>
          </button>

          {showSupportButton && (
            <a
              href={SAFE_DONATE_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="support-pill-btn"
              title="Support GuruShake development via Stripe"
            >
              <Heart size={13} />
              <span>Support</span>
            </a>
          )}
        </div>

        {showThanksToast && (
          <div className="thanks-toast" role="status" aria-live="polite">
            <Heart size={14} className="thanks-toast-icon" />
            <span>Thank you for supporting GuruShake!</span>
            <button
              type="button"
              className="thanks-toast-close"
              onClick={() => setShowThanksToast(false)}
              aria-label="Dismiss thank you message"
            >
              <X size={13} />
            </button>
          </div>
        )}

        {statusToast && !showThanksToast && (
          <div className="thanks-toast status-toast" role="status" aria-live="polite">
            <Sparkles size={13} style={{ color: '#00f3ff', flexShrink: 0 }} />
            <span>{statusToast}</span>
          </div>
        )}

        {/* Zero-G container shape picker (only in the Zero-G view) */}
        {viewMode === 'zero-g-cube' && (
          <div className="zero-g-shape-bar" onClick={(e) => e.stopPropagation()} role="radiogroup" aria-label="3D shape">
            {ZERO_G_SHAPES.map((shape) => {
              const ShapeIcon = ZERO_G_SHAPE_ICONS[shape.id]
              return (
                <button
                  key={shape.id}
                  type="button"
                  role="radio"
                  aria-checked={zeroGShape === shape.id}
                  className={`zero-g-shape-btn ${zeroGShape === shape.id ? 'active' : ''}`}
                  onClick={() => handleSelectZeroGShape(shape.id)}
                  title={`Zero-G ${shape.label} (Shift+G to cycle shapes)`}
                >
                  <ShapeIcon size={13} />
                  <span>{shape.label}</span>
                </button>
              )
            })}
            <span className="zero-g-shape-divider" />
            <button
              type="button"
              className={`zero-g-shape-btn ${zeroGSwirl ? 'active' : ''}`}
              onClick={handleToggleZeroGSwirl}
              title={zeroGSwirl ? 'Swirl on: particles flow along their shells. Click to hold patterns still' : 'Swirl off: patterns hold still. Click to let particles flow along their shells'}
            >
              <RotateCw size={12} className={zeroGSwirl ? 'animate-spin-slow' : ''} />
              <span>Swirl</span>
            </button>
          </div>
        )}

        {/* Board & Controls Quick Info Summary Modal */}
        {showBoardInfo && (
          <div className="desmos-modal-backdrop" onClick={() => setShowBoardInfo(false)}>
            <div className="board-info-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="board-info-modal-header">
                <div className="board-info-modal-title">
                  <HelpCircle size={16} style={{ color: '#00f3ff' }} />
                  <span>GuruShake Board & Controls Guide</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowBoardInfo(false)}
                  className="desmos-expand-btn"
                  title="Close Guide"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="board-info-grid">
                <div className="board-info-item">
                  <h4>1. View Modes (Top Bar)</h4>
                  <p>
                    <strong>2D Cymatics:</strong> Top-down Chladni plate where sand particles settle into calm nodal lines.
                    <br />
                    <strong>3D + Sand / 3D Wave:</strong> 150,000-particle 3D traveling wave topography with cymatics sand.
                    <br />
                    <strong>Zero-G:</strong> Weightless particles levitate into 3D acoustic nodal shells inside a holographic container—pick a Cube, Sphere, Cylinder, Pyramid, Diamond or Torus from the shape bar (or press Shift+G to cycle). Drag freely to rotate 360° from any angle (including underneath!).
                  </p>
                </div>

                <div className="board-info-item">
                  <h4>2. Frequency & Pattern Modes (Left Panel)</h4>
                  <p>
                    <strong>Resonant Frequency (Hz):</strong> Sets the pitch and speed of the sound wave (or use the <strong>Mic</strong> icon for live voice/instrument input).
                    <br />
                    <strong>Pattern Modes (N, M):</strong> Controls horizontal (<code>N</code>) and vertical (<code>M</code>) harmonic wave subdivisions.
                  </p>
                </div>

                <div className="board-info-item">
                  <h4>3. Wave & Node Graph (Left Panel)</h4>
                  <p>
                    <strong>Cyan Curve:</strong> The live traveling wave oscillating across the board.
                    <br />
                    <strong>Purple Dashed:</strong> The standing resonance envelope (maximum wave height at each position).
                    <br />
                    <strong>Gold Dots (Sand Nodes):</strong> Exact zero-vibration points <code>(x, 0)</code> where the wave stays still and sand gathers.
                  </p>
                </div>

                <div className="board-info-item">
                  <h4>4. 3D Map & Studio Controls (Right Panel)</h4>
                  <p>
                    <strong>Wave Travel Mode:</strong> Switch between Radial Ripple, Standing 3D, Directional Sweep, and Dual-Source Interference.
                    <br />
                    <strong>Topographic Palette:</strong> Color-maps wave troughs (<code>-Z</code>), zero-nodes (<code>0</code>), and wave crests (<code>+Z</code>). Drag anywhere on the 3D board to orbit 360° or scroll to zoom.
                  </p>
                </div>

                <div className="board-info-item board-info-shortcuts">
                  <h4>Keyboard Shortcuts</h4>
                  <div className="shortcut-chips">
                    <span><kbd>Space</kbd> Play / Pause</span>
                    <span><kbd>V</kbd> Switch View</span>
                    <span><kbd>G</kbd> Zero-G</span>
                    <span><kbd>Shift+G</kbd> 3D Shape</span>
                    <span><kbd>\</kbd> Zen Mode</span>
                    <span><kbd>[</kbd> <kbd>]</kbd> Panels</span>
                    <span><kbd>H</kbd> Home</span>
                  </div>
                </div>

                <div className="board-info-item board-info-legal">
                  <h4>
                    <Shield size={13} style={{ display: 'inline', verticalAlign: '-2px', marginRight: '0.35rem', color: '#00f3ff' }} />
                    Safety, Privacy &amp; Terms
                  </h4>
                  <p>
                    <strong>Photosensitivity Notice:</strong> GuruShake renders bright, pulsing, audio-reactive visuals. If you have photosensitive epilepsy or sensitivity to flashing lights, pause the visualizer or lower screen brightness.
                    <br />
                    <strong>Terms of Use:</strong> GuruShake is provided &ldquo;as is&rdquo; for personal creative and visualization use. All microphone, browser tab audio, and local file processing stays on your device.
                  </p>
                  <div className="board-info-legal-links">
                    <a href="/privacy.html" target="_blank" rel="noopener noreferrer">
                      Privacy Policy
                    </a>
                    {showSupportButton && (
                      <>
                        <span>·</span>
                        <a href={SAFE_DONATE_URL} target="_blank" rel="noopener noreferrer">
                          Support GuruShake (Stripe)
                        </a>
                      </>
                    )}
                    <span>·</span>
                    <span>&copy; 2026 GuruShake. All rights reserved.</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        <div 
          ref={plateWrapperRef}
          className={`plate-wrapper frameless-stage ${plateShape === 'circle' ? 'shape-circle' : ''}`}
        >
          {viewMode === 'graph' ? (
            <div className="full-stage-graph-container">
              <DesmosWaveGraph
                n={n}
                m={m}
                frequency={resonantFrequency}
                waveAmplitude={waveAmplitude}
                waveSpeed={waveSpeed}
                waveMode={waveMode}
                onChangeWaveMode={setWaveMode}
                isPlaying={isPlaying}
                probePoint={probePoint}
                fullStage={true}
                onToggleFullStage={() => setViewMode('3d-hybrid')}
              />
            </div>
          ) : (
            <CymaticsPlate 
              key="full-plate-v4"
              n={n} 
              m={m} 
              l={l}
              autoL={autoL}
              frequency={resonantFrequency} 
              isPlaying={isPlaying} 
              particleCount={particleCount}
              particleColor={particleColor}
              isColorCycling={isColorCycling}
              colorCycleSpeed={colorCycleSpeed}
              plateShape={plateShape}
              isRotating={isRotating}
              isPulsing={isPulsing}
              pulseTempoBpm={pulseTempoBpm}
              manualPulseTrigger={manualPulseTrigger}
              viewMode={viewMode}
              waveMode={waveMode}
              waveAmplitude={waveAmplitude}
              waveSpeed={waveSpeed}
              topoPalette={topoPalette}
              show3DSurface={show3DSurface}
              show3DWireframe={show3DWireframe}
              show3DContours={show3DContours}
              showHoloFrame={showHoloFrame}
              zeroGShape={zeroGShape}
              zeroGSwirl={zeroGSwirl}
              cameraPreset={cameraPreset}
              cameraPresetTrigger={cameraPresetTrigger}
              onProbePointChange={setProbePoint}
              onCanvasReady={(canvas) => {
                cymaticsCanvasRef.current = canvas
              }}
            />
          )}

          {/* Full Screen Drag Overlay */}
          {isDraggingFile && (
            <div className="center-stage-drag-overlay">
              <Upload size={48} className="animate-bounce" />
              <span className="drag-overlay-title">Drop Audio or Video File Here</span>
              <span className="drag-overlay-sub">Instantly load & visualize Cymatics</span>
            </div>
          )}
        </div>

        {/* PLAYBACK & RESET CONTROLS BELOW THE PATTERN */}
        <div className="pattern-playback-bar">
          <button 
            className={`pattern-bar-btn play-btn ${!isPlaying ? 'paused' : ''}`}
            onClick={() => {
              triggerHaptic(ImpactStyle.Medium)
              setIsPlaying(!isPlaying)
            }}
            title={isPlaying ? "Pause Pattern Engine" : "Resume Pattern Engine"}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} style={{ marginLeft: '1px' }} />}
            <span>{isPlaying ? 'PAUSE' : 'PLAY'}</span>
          </button>

          <button 
            className="pattern-bar-btn reset-btn"
            onClick={() => {
              triggerHaptic(ImpactStyle.Medium)
              handleReset()
            }}
            title="Reset & Scatter Sand Particles"
          >
            <RefreshCw size={14} />
            <span>RESET</span>
          </button>

          {viewMode === 'zero-g-cube' ? (
            <button
              type="button"
              className={`pattern-bar-btn shape-btn ${showHoloFrame ? 'active' : ''}`}
              onClick={() => {
                triggerHaptic(ImpactStyle.Light)
                setShowHoloFrame((prev) => !prev)
              }}
              title={showHoloFrame ? 'Hide Hologram Frame' : 'Show Hologram Frame'}
            >
              <Box size={14} />
              <span>HOLO FRAME</span>
            </button>
          ) : (
            <button
              type="button"
              className={`pattern-bar-btn shape-btn ${plateShape === 'circle' ? 'active' : ''}`}
              onClick={() => handleSelectPlateShape(plateShape === 'square' ? 'circle' : 'square')}
              title={plateShape === 'square' ? "Switch Board Shape to Circle" : "Switch Board Shape to Square"}
            >
              {plateShape === 'square' ? <Circle size={14} /> : <Square size={14} />}
              <span>{plateShape === 'square' ? 'CIRCLE' : 'SQUARE'}</span>
            </button>
          )}

          <button 
            className={`pattern-bar-btn rotate-btn ${isRotating ? 'active' : ''}`}
            onClick={() => {
              handleToggleRotation()
            }}
            title={isRotating ? "Rotation: ON (Click for Static)" : "Rotation: OFF (Click for 360° Rotation)"}
          >
            <RotateCw size={14} />
            <span>360°</span>
          </button>

          <button
            type="button"
            className="pattern-bar-btn shuffle-btn"
            onClick={handleSurpriseMe}
            title="Shuffle Harmonic Mode, Frequency & Palette"
          >
            <Shuffle size={14} />
            <span>SHUFFLE</span>
          </button>

          <button
            type="button"
            className="pattern-bar-btn snapshot-btn"
            onClick={handleTakeSnapshot}
            title="Save Crisp PNG Snapshot of Current Visual"
          >
            <Camera size={14} />
            <span>SNAP</span>
          </button>

          <button
            type="button"
            className={`pattern-bar-btn shape-btn zen-btn ${isLeftCollapsed && isRightCollapsed ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic(ImpactStyle.Light)
              const nextCollapsed = !(isLeftCollapsed && isRightCollapsed)
              setIsLeftCollapsed(nextCollapsed)
              setIsRightCollapsed(nextCollapsed)
            }}
            title={isLeftCollapsed && isRightCollapsed ? "Exit Zen Mode (Show Controls - Hotkey: \\)" : "Zen Mode (Hide Both Sidebars - Hotkey: \\)"}
          >
            {isLeftCollapsed && isRightCollapsed ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{isLeftCollapsed && isRightCollapsed ? 'CONTROLS' : 'ZEN'}</span>
          </button>
        </div>

        {/* MOBILE BOTTOM NAVIGATION BAR */}
        <nav className="mobile-bottom-nav">
          <button 
            className={`mobile-nav-btn ${mobileTab === 'waves' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic()
              setIsDrawerExpanded(false)
              setMobileTab(mobileTab === 'waves' ? null : 'waves')
            }}
          >
            <Waves size={18} />
            <span className="mobile-nav-label">3D Waves</span>
          </button>

          <button 
            className={`mobile-nav-btn ${mobileTab === 'tone' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic()
              setIsDrawerExpanded(false)
              setMobileTab(mobileTab === 'tone' ? null : 'tone')
            }}
          >
            <Sliders size={18} />
            <span className="mobile-nav-label">Frequency</span>
          </button>

          <button 
            className={`mobile-nav-btn ${mobileTab === 'visuals' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic()
              setIsDrawerExpanded(false)
              setMobileTab(mobileTab === 'visuals' ? null : 'visuals')
            }}
          >
            <Palette size={18} />
            <span className="mobile-nav-label">Visuals</span>
          </button>

          <button 
            className={`mobile-nav-btn ${mobileTab === 'motion' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic()
              setIsDrawerExpanded(false)
              setMobileTab(mobileTab === 'motion' ? null : 'motion')
            }}
          >
            <Activity size={18} />
            <span className="mobile-nav-label">Motion</span>
          </button>

          <button 
            className={`mobile-nav-btn ${mobileTab === 'media' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic()
              setIsDrawerExpanded(false)
              setMobileTab(mobileTab === 'media' ? null : 'media')
            }}
          >
            <Music size={18} />
            <span className="mobile-nav-label">Audio/Mic</span>
          </button>

          <button 
            className={`mobile-nav-btn ${mobileTab === 'presets' ? 'active' : ''}`}
            onClick={() => {
              triggerHaptic()
              setIsDrawerExpanded(false)
              setMobileTab(mobileTab === 'presets' ? null : 'presets')
            }}
          >
            <Bookmark size={18} />
            <span className="mobile-nav-label">Presets</span>
          </button>

          <button 
            className="mobile-nav-btn"
            onClick={() => {
              triggerHaptic()
              setShowWelcome(true)
            }}
          >
            <Sparkles size={18} />
            <span className="mobile-nav-label">Guide</span>
          </button>
        </nav>

        {/* MOBILE BOTTOM DRAWER / SHEET */}
        {mobileTab && (
          <>
            <div className="mobile-drawer-overlay" onClick={() => setMobileTab(null)} />
            <div 
              className={`mobile-drawer-sheet ${isDrawerExpanded ? 'is-expanded' : ''}`}
              onTouchStart={handleDrawerTouchStart}
              onTouchEnd={handleDrawerTouchEnd}
            >
              <div 
                className="mobile-drawer-handle-bar" 
                onClick={() => {
                  triggerHaptic()
                  setIsDrawerExpanded(prev => !prev)
                }}
                title="Tap to Expand / Split View"
              >
                <div className="mobile-drawer-handle" />
                <div className="mobile-drawer-dots">
                  {MOBILE_DRAWER_TABS.map((tab) => (
                    <div 
                      key={tab} 
                      className={`mobile-drawer-dot ${mobileTab === tab ? 'active' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        triggerHaptic(ImpactStyle.Light)
                        setMobileTab(tab)
                      }}
                      title={`Switch to ${tab}`}
                    />
                  ))}
                </div>
              </div>
              <div className="mobile-drawer-header">
                <div className="mobile-drawer-title">
                  {mobileTab === 'waves' && <><Waves size={16} style={{ color: '#00f3ff' }} /><span>3D Frequency Wave Map</span></>}
                  {mobileTab === 'tone' && <><Sliders size={16} style={{ color: '#00f3ff' }} /><span>Pattern, Freq & Density</span></>}
                  {mobileTab === 'visuals' && <><Palette size={16} style={{ color: '#ff0077' }} /><span>Visuals & Color</span></>}
                  {mobileTab === 'motion' && <><Activity size={16} style={{ color: '#eab308' }} /><span>Plate Motion & Pulse</span></>}
                  {mobileTab === 'media' && <><Music size={16} style={{ color: '#a855f7' }} /><span>Media & Microphone</span></>}
                  {mobileTab === 'presets' && <><Bookmark size={16} style={{ color: '#22c55e' }} /><span>Saved Presets</span></>}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  {MOBILE_DRAWER_TABS.indexOf(mobileTab) > 0 && (
                    <button 
                      className="mobile-drawer-nav-arrow"
                      onClick={() => {
                        triggerHaptic(ImpactStyle.Light)
                        const idx = MOBILE_DRAWER_TABS.indexOf(mobileTab)
                        setMobileTab(MOBILE_DRAWER_TABS[idx - 1])
                      }}
                      title="Previous Option (or swipe right)"
                    >
                      <ChevronLeft size={16} />
                    </button>
                  )}
                  {MOBILE_DRAWER_TABS.indexOf(mobileTab) < MOBILE_DRAWER_TABS.length - 1 && (
                    <button 
                      className="mobile-drawer-nav-arrow"
                      onClick={() => {
                        triggerHaptic(ImpactStyle.Light)
                        const idx = MOBILE_DRAWER_TABS.indexOf(mobileTab)
                        setMobileTab(MOBILE_DRAWER_TABS[idx + 1])
                      }}
                      title="Next Option (or swipe left)"
                    >
                      <ChevronRight size={16} />
                    </button>
                  )}
                  <button 
                    className="mobile-drawer-toggle-expand" 
                    onClick={() => {
                      triggerHaptic()
                      setIsDrawerExpanded(prev => !prev)
                    }}
                    title={isDrawerExpanded ? "Half Screen View (See Plate)" : "Expand Sheet"}
                  >
                    {isDrawerExpanded ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                  </button>
                  <button 
                    className="mobile-drawer-close" 
                    onClick={() => {
                      triggerHaptic()
                      setMobileTab(null)
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>

              <div className="mobile-drawer-content custom-scrollbar">
                {mobileTab === 'waves' && (
                  <>
                    {renderRightCard('card-3d-waves', 0)}
                  </>
                )}
                {mobileTab === 'tone' && (
                  <>
                    {renderLeftCard('card-freq', 0)}
                    {renderRightCard('card-density', 1)}
                  </>
                )}
                {mobileTab === 'visuals' && (
                  <>
                    {renderRightCard('card-color', 0)}
                  </>
                )}
                {mobileTab === 'motion' && (
                  <>
                    {renderRightCard('card-pulse', 0)}
                    {renderRightCard('card-motion', 1)}
                  </>
                )}
                {mobileTab === 'media' && (
                  <>
                    {renderLeftCard('card-yt', 0)}
                    {renderLeftCard('card-media', 1)}
                    {renderRightCard('card-volume', 2)}
                  </>
                )}
                {mobileTab === 'presets' && (
                  <>
                    {renderRightCard('card-presets', 0)}
                  </>
                )}
              </div>
            </div>
          </>
        )}
      </section>

      {/* RIGHT PANEL: Appearance, Saved Presets & Volume */}
      <aside className={`side-panel right-panel animate-fade-in ${!isPanelsSwapped ? 'docked-right' : 'docked-left'} ${isRightCollapsed ? 'collapsed' : ''}`}>
        <div className="right-panel-header">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
            <div className="right-panel-title">
              <Sliders size={13} className="title-icon" />
              <span>STUDIO MENU</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <button
                onClick={() => setShowWelcome(true)}
                className="panel-swap-btn"
                title="Open Welcome Guide (Hotkey: H)"
              >
                <Home size={13} />
              </button>
              <button
                onClick={toggleSwapSides}
                className="panel-swap-btn"
                title={isPanelsSwapped ? "Swap Sidebars" : "Swap Sidebars"}
              >
                <ArrowLeftRight size={13} />
              </button>
              <button
                onClick={() => setIsRightCollapsed(true)}
                className="panel-collapse-btn"
                title="Hide Right Panel (Hotkey: ])"
              >
                {isPanelsSwapped ? <PanelLeftClose size={15} /> : <PanelRightClose size={15} />}
              </button>
            </div>
          </div>

          {/* Right Panel Categorized Studio Menu Bar */}
          <div className="studio-menu-tabs right-tabs">
            {(
              [
                { id: 'waves', label: '3D Map', icon: Waves },
                { id: 'visuals', label: 'Visuals', icon: Palette },
                { id: 'audio', label: 'Audio', icon: Volume2 },
                { id: 'presets', label: 'Presets', icon: Bookmark },
                { id: 'all', label: 'All', icon: Box },
              ] as const
            ).map((tab) => {
              const TabIcon = tab.icon
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(ImpactStyle.Light)
                    setRightMenuTab(tab.id)
                    if (tab.id === 'waves') setCollapsedCards((p) => ({ ...p, 'card-3d-waves': false }))
                    if (tab.id === 'visuals') setCollapsedCards((p) => ({ ...p, 'card-color': false, 'card-board': false }))
                    if (tab.id === 'audio') setCollapsedCards((p) => ({ ...p, 'card-volume': false }))
                    if (tab.id === 'presets') setCollapsedCards((p) => ({ ...p, 'card-presets': false }))
                  }}
                  className={`studio-menu-tab-btn ${rightMenuTab === tab.id ? 'active' : ''}`}
                >
                  <TabIcon size={11} />
                  <span>{tab.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="panel-content custom-scrollbar">
          {rightCardOrder.map((cardId, index) => renderRightCard(cardId, index))}
        </div>
      </aside>
    </main>
  )
}

export default App
