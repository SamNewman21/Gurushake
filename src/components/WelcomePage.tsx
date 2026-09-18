import React, { useEffect } from 'react'
import { ArrowRight, X } from 'lucide-react'

interface WelcomePageProps {
  onEnter: (action?: 'default' | '432hz' | 'mic') => void
  skipOnStartup?: boolean
  onToggleSkipOnStartup?: (skip: boolean) => void
}

export const WelcomePage: React.FC<WelcomePageProps> = ({
  onEnter,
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
          className="welcome-close-btn" 
          onClick={() => onEnter('default')}
          title="Return to Visualizer (Esc)"
        >
          <X size={16} />
        </button>

        {/* App Logo */}
        <div className="welcome-logo-area" title="Gurushake">
          <div className="welcome-logo-glow" />
          <img 
            src="/app-icon.png" 
            alt="Gurushake Logo" 
            style={{ 
              width: '100%', 
              height: '100%', 
              borderRadius: '20px', 
              objectFit: 'cover',
              position: 'relative',
              zIndex: 1,
              boxShadow: '0 4px 20px rgba(0,0,0,0.5)'
            }} 
          />
        </div>

        {/* Brand Name */}
        <h1 className="welcome-title">
          <span className="title-gradient">GURU</span>
          <span className="title-highlight">SHAKE</span>
        </h1>

        {/* Enter Button */}
        <button 
          className="welcome-enter-btn"
          onClick={() => onEnter('default')}
          autoFocus
        >
          <span>ENTER</span>
          <ArrowRight size={18} />
        </button>
      </div>
    </div>
  )
}

