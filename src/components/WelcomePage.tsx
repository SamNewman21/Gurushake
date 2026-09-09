import React from 'react'
import { 
  Sparkles, 
  Youtube, 
  Mic, 
  Video, 
  Zap, 
  ArrowRight, 
  Radio
} from 'lucide-react'

interface WelcomePageProps {
  onEnter: (action?: 'default' | '432hz' | 'youtube' | 'mic') => void
  skipOnStartup: boolean
  onToggleSkipOnStartup: (skip: boolean) => void
}

export const WelcomePage: React.FC<WelcomePageProps> = ({
  onEnter,
  skipOnStartup,
  onToggleSkipOnStartup
}) => {
  return (
    <div className="welcome-overlay animate-fade-in">
      {/* Background ambient glowing rings & lighting */}
      <div className="welcome-bg-effects">
        <div className="welcome-glow-circle circle-1" />
        <div className="welcome-glow-circle circle-2" />
        <div className="welcome-acoustic-ring ring-1" />
        <div className="welcome-acoustic-ring ring-2" />
        <div className="welcome-acoustic-ring ring-3" />
      </div>

      <div className="welcome-container custom-scrollbar">
        {/* Brand Header */}
        <header className="welcome-header">
          <div className="welcome-badge">
            <span className="welcome-pulse-dot" />
            <span>CYMATICS & ACOUSTIC HARMONIC RESONANCE</span>
          </div>

          <h1 className="welcome-title">
            <span className="title-gradient">GURU</span>
            <span className="title-highlight">SHAKE</span>
          </h1>

          <p className="welcome-subtitle">
            Sound creates physical form. Transform frequencies, music, and your live voice 
            into living, sacred geometric sand mandalas through real-time Chladni standing wave physics.
          </p>
        </header>

        {/* Feature Grid */}
        <section className="welcome-feature-grid">
          <div 
            className="welcome-card"
            onClick={() => onEnter('youtube')}
            role="button"
            tabIndex={0}
          >
            <div className="welcome-card-icon yt-icon-box">
              <Youtube size={22} />
            </div>
            <h3>YouTube & Audio Streaming</h3>
            <p>
              Paste any YouTube video or upload MP3s. Real-time pitch extraction automatically morphs 
              the sand into chromatic harmonic mandalas.
            </p>
            <div className="welcome-card-action">
              <span>Try YouTube Sync</span>
              <ArrowRight size={14} />
            </div>
          </div>

          <div 
            className="welcome-card"
            onClick={() => onEnter('432hz')}
            role="button"
            tabIndex={0}
          >
            <div className="welcome-card-icon freq-icon-box">
              <Zap size={22} />
            </div>
            <h3>Harmonic Tone Synthesizer</h3>
            <p>
              Dial in exact resonant frequencies—including 432 Hz cosmic tuning, 528 Hz, and Solfeggio modes. 
              Control $(N, M)$ nodal lines with precision.
            </p>
            <div className="welcome-card-action">
              <span>Launch 432 Hz Tone</span>
              <ArrowRight size={14} />
            </div>
          </div>

          <div 
            className="welcome-card"
            onClick={() => onEnter('mic')}
            role="button"
            tabIndex={0}
          >
            <div className="welcome-card-icon mic-icon-box">
              <Radio size={22} />
            </div>
            <h3>Live Microphone Input</h3>
            <p>
              Sing, whistle, or play acoustic instruments. Watch your voice resonate and sculpt the sand plate 
              in real time with instant pitch tracking.
            </p>
            <div className="welcome-card-action">
              <span>Enable Microphone</span>
              <ArrowRight size={14} />
            </div>
          </div>

          <div 
            className="welcome-card"
            onClick={() => onEnter('default')}
            role="button"
            tabIndex={0}
          >
            <div className="welcome-card-icon studio-icon-box">
              <Video size={22} />
            </div>
            <h3>Studio HD & 4K Recording</h3>
            <p>
              Capture high-frame-rate videos (60 FPS) with independent audio volume, custom aspect ratios 
              (1:1, 16:9, 9:16), and master quality bitrates.
            </p>
            <div className="welcome-card-action">
              <span>Explore Visualizer</span>
              <ArrowRight size={14} />
            </div>
          </div>
        </section>

        {/* Primary Call To Action */}
        <div className="welcome-cta-section">
          <button 
            className="welcome-enter-btn"
            onClick={() => onEnter('default')}
          >
            <Sparkles size={18} />
            <span>ENTER GURUSHAKE VISUALIZER</span>
            <ArrowRight size={18} />
          </button>

          {/* Quick Launch Chips */}
          <div className="welcome-chips-row">
            <span className="welcome-chips-label">Quick Launch:</span>
            <button 
              className="welcome-chip"
              onClick={() => onEnter('432hz')}
            >
              <Zap size={12} />
              <span>432 Hz Cosmic Tone</span>
            </button>
            <button 
              className="welcome-chip"
              onClick={() => onEnter('youtube')}
            >
              <Youtube size={12} />
              <span>Nigel Stanford Cymatics Demo</span>
            </button>
            <button 
              className="welcome-chip"
              onClick={() => onEnter('mic')}
            >
              <Mic size={12} />
              <span>Live Voice Pitch</span>
            </button>
          </div>

          {/* Startup Preference Toggle */}
          <div className="welcome-pref-toggle">
            <label className="welcome-checkbox-label">
              <input 
                type="checkbox"
                checked={skipOnStartup}
                onChange={(e) => onToggleSkipOnStartup(e.target.checked)}
              />
              <span>Don't show this welcome screen on startup (revisit anytime via the top header)</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  )
}
