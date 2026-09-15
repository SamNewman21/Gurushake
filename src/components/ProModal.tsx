import React from 'react'
import { X, Sparkles, Check, RotateCw, Volume2, ShieldCheck, Maximize2, Bookmark } from 'lucide-react'

interface ProModalProps {
  isOpen: boolean
  onClose: () => void
  onUpgrade: () => void
  onRestore: () => void
  isPro: boolean
}

export const ProModal: React.FC<ProModalProps> = ({
  isOpen,
  onClose,
  onUpgrade,
  onRestore,
  isPro
}) => {
  if (!isOpen) return null

  return (
    <div className="pro-modal-overlay animate-fade-in" onClick={onClose}>
      <div className="pro-modal-card" onClick={(e) => e.stopPropagation()}>
        {/* Close button */}
        <button className="pro-modal-close" onClick={onClose} title="Close">
          <X size={18} />
        </button>

        {/* Pro Header Badge */}
        <div className="pro-badge-header">
          <div className="pro-crown-icon">
            <Sparkles size={24} />
          </div>
          <h2 className="pro-title">GURUSHAKE PRO</h2>
          <p className="pro-subtitle">Unlock the complete acoustic meditation & visualizer engine</p>
        </div>

        {/* Feature Highlights */}
        <div className="pro-features-list">
          <div className="pro-feature-item">
            <div className="pro-feature-icon">
              <RotateCw size={16} />
            </div>
            <div className="pro-feature-text">
              <h4>360° Rotating Cymatics Board</h4>
              <p>Continuous dynamic orbital rotation for mesmerizing motion patterns</p>
            </div>
            <Check size={16} className="pro-check-icon" />
          </div>

          <div className="pro-feature-item">
            <div className="pro-feature-icon">
              <ShieldCheck size={16} />
            </div>
            <div className="pro-feature-text">
              <h4>100% Ad-Free Experience</h4>
              <p>Pure, peaceful immersion with zero banner or popup interruptions</p>
            </div>
            <Check size={16} className="pro-check-icon" />
          </div>

          <div className="pro-feature-item">
            <div className="pro-feature-icon">
              <Volume2 size={16} />
            </div>
            <div className="pro-feature-text">
              <h4>Screen-Lock Background Audio</h4>
              <p>Keep healing frequencies playing with your phone in your pocket</p>
            </div>
            <Check size={16} className="pro-check-icon" />
          </div>

          <div className="pro-feature-item">
            <div className="pro-feature-icon">
              <Maximize2 size={16} />
            </div>
            <div className="pro-feature-text">
              <h4>Zen Presentation Mode</h4>
              <p>Double-tap to hide all controls for distraction-free visual meditation</p>
            </div>
            <Check size={16} className="pro-check-icon" />
          </div>

          <div className="pro-feature-item">
            <div className="pro-feature-icon">
              <Bookmark size={16} />
            </div>
            <div className="pro-feature-text">
              <h4>Unlimited Custom Presets</h4>
              <p>Save unlimited custom frequency, color, and harmonic plate patterns</p>
            </div>
            <Check size={16} className="pro-check-icon" />
          </div>
        </div>

        {/* Call to Action */}
        <div className="pro-action-wrapper">
          {isPro ? (
            <div className="pro-active-badge">
              <Check size={16} />
              <span>GURUSHAKE PRO IS ACTIVE</span>
            </div>
          ) : (
            <button className="pro-upgrade-btn" onClick={onUpgrade}>
              <Sparkles size={16} />
              <span>Unlock Gurushake Pro — $2.99</span>
            </button>
          )}

          <div className="pro-footer-row">
            <button className="pro-text-btn" onClick={onRestore}>
              Restore Purchases
            </button>
            <span className="pro-divider">•</span>
            <span className="pro-footer-note">One-time purchase • Lifetime access</span>
          </div>
        </div>
      </div>
    </div>
  )
}
