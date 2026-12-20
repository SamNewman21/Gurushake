import React, { useEffect } from 'react'
import { ArrowRight, X, Waves, Mic, Box } from 'lucide-react'

interface WelcomePageProps {
  onEnter: (action?: 'default' | '432hz' | 'mic' | 'zero-g') => void
  skipOnStartup?: boolean
  onToggleSkipOnStartup?: (skip: boolean) => void
}

export const WelcomePage: React.FC<WelcomePageProps> = ({
  onEnter,
  skipOnStartup = false,
  onToggleSkipOnStartup,
}) => {
  // Listen for Enter or Escape to easily enter or dismiss
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === 'Escape') {
        onEnter('default')
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onEnter])

  return (
    <div className="welcome-overlay animate-fade-in" onClick={() => onEnter('default')}>
      {/* Background ambient glowing rings & lighting */}
      <div className="welcome-bg-effects">
        <div className="welcome-glow-circle circle-1" />
        <div className="welcome-glow-circle circle-2" />
        <div className="welcome-acoustic-ring ring-1" />
        <div className="welcome-acoustic-ring ring-2" />
        <div className="welcome-acoustic-ring ring-3" />
      </div>

      <div
        className="welcome-container"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close Button to return to visualizer */}
        <button
          type="button"
          className="welcome-close-btn"
          onClick={() => onEnter('default')}
          title="Return to Visualizer (Esc)"
          aria-label="Close welcome modal"
        >
          <X size={16} />
        </button>

        {/* App Logo */}
        <div className="welcome-logo-area" title="GuruShake">
          <div className="welcome-logo-glow" />
          <img
            src="/app-icon.png"
            alt="GuruShake Logo"
            className="welcome-logo-img"
          />
        </div>

        {/* Brand Name & Tagline */}
        <div className="welcome-header-block">
          <h1 className="welcome-title">
            <span className="title-gradient">GURU</span>
            <span className="title-highlight">SHAKE</span>
          </h1>
          <p className="welcome-subtitle">
            Interactive 2D &amp; 3D Cymatics Frequency Studio
          </p>
        </div>

        {/* Primary Enter Button */}
        <button
          type="button"
          className="welcome-enter-btn"
          onClick={() => onEnter('default')}
          autoFocus
        >
          <span>ENTER STUDIO</span>
          <ArrowRight size={18} />
        </button>

        {/* Instant Quick-Start Modes */}
        <div className="welcome-quick-actions" aria-label="Quick start modes">
          <button
            type="button"
            className="welcome-quick-btn"
            onClick={() => onEnter('432hz')}
            title="Start with 432 Hz resonant harmonic tone"
          >
            <Waves size={14} />
            <span>432 Hz Tone</span>
          </button>
          <button
            type="button"
            className="welcome-quick-btn"
            onClick={() => onEnter('mic')}
            title="React live to your microphone or room music"
          >
            <Mic size={14} />
            <span>Live Mic</span>
          </button>
          <button
            type="button"
            className="welcome-quick-btn"
            onClick={() => onEnter('zero-g')}
            title="Launch Zero-Gravity 3D holographic shells"
          >
            <Box size={14} />
            <span>Zero-G 3D</span>
          </button>
        </div>

        {onToggleSkipOnStartup && (
          <label className="welcome-skip-row">
            <input
              type="checkbox"
              checked={skipOnStartup}
              onChange={(e) => onToggleSkipOnStartup(e.target.checked)}
            />
            <span>Skip welcome screen on startup</span>
          </label>
        )}
      </div>
    </div>
  )
}
