import React, { useEffect, useRef, useState } from 'react'
import { Maximize2, Minimize2, HelpCircle, Activity, X, Pause, Play } from 'lucide-react'
import { ChladniEngine, type WavePropagationMode } from '../lib/ChladniEngine'
import type { WaveProbePoint } from './CymaticsPlate'

interface DesmosWaveGraphProps {
  n: number
  m: number
  frequency: number
  waveAmplitude: number
  waveSpeed: number
  waveMode: WavePropagationMode
  onChangeWaveMode?: (mode: WavePropagationMode) => void
  isPlaying: boolean
  probePoint?: WaveProbePoint | null
  fullStage?: boolean
  onToggleFullStage?: () => void
}

function getNoteName(freq: number): string {
  if (freq <= 0) return 'Silence'
  const notes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']
  const midi = Math.round(12 * Math.log2(freq / 440) + 69)
  const noteIndex = ((midi % 12) + 12) % 12
  const octave = Math.floor(midi / 12) - 1
  return `${notes[noteIndex]}${octave}`
}

export const DesmosWaveGraph: React.FC<DesmosWaveGraphProps> = ({
  n,
  m,
  frequency,
  waveAmplitude,
  waveSpeed,
  waveMode,
  onChangeWaveMode,
  isPlaying,
  probePoint,
  fullStage = false,
  onToggleFullStage,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const engineRef = useRef<ChladniEngine>(new ChladniEngine(n, m))
  const phaseRef = useRef<number>(0)

  // Curve visibility toggles
  const [showTravelingCurve, setShowTravelingCurve] = useState<boolean>(true)
  const [showStandingEnvelope, setShowStandingEnvelope] = useState<boolean>(true)
  const [showNodalRoots, setShowNodalRoots] = useState<boolean>(true)

  // Info Guide toggle
  const [showInfoGuide, setShowInfoGuide] = useState<boolean>(false)

  // Hovered x coordinate on the graph [-1, 1]
  const [hoverX, setHoverX] = useState<number | null>(null)
  const [liveReadout, setLiveReadout] = useState<{
    x: number
    yWave: number
    peakEnv: number
    roots: number[]
  }>({
    x: 0,
    yWave: 0,
    peakEnv: 0,
    roots: [],
  })

  const isStaticWave = waveMode === 'static'

  // Sync modes with engine
  useEffect(() => {
    engineRef.current.setModes(n, m)
  }, [n, m])

  const activeY = probePoint ? probePoint.y : 0.0
  const activeInspectX = probePoint ? probePoint.x : hoverX

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let animId: number
    let lastTime = performance.now()
    let readoutFrame = 0

    const renderGraph = () => {
      const now = performance.now()
      const dt = Math.min(0.05, (now - lastTime) * 0.001)
      lastTime = now

      if (isPlaying && frequency > 0 && waveMode !== 'static') {
        const freqSpeedFactor = Math.pow(Math.max(30, frequency) / 180, 0.28)
        phaseRef.current += dt * 3.4 * freqSpeedFactor * (waveSpeed || 1.0)
      }

      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const rect = canvas.getBoundingClientRect()
      const width = Math.max(180, Math.floor(rect.width))
      const height = Math.max(115, Math.floor(rect.height))

      if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
        canvas.width = width * dpr
        canvas.height = height * dpr
      }

      ctx.save()
      ctx.scale(dpr, dpr)

      // 1. Background
      ctx.fillStyle = '#070910'
      ctx.fillRect(0, 0, width, height)

      const padLeft = fullStage ? 44 : 30
      const padRight = fullStage ? 20 : 10
      const padTop = fullStage ? 22 : 12
      const padBottom = fullStage ? 28 : 18
      const plotW = width - padLeft - padRight
      const plotH = height - padTop - padBottom
      const midY = padTop + plotH * 0.5
      const maxYScale = Math.max(0.5, Math.min(2.5, waveAmplitude))

      const toScreenX = (x: number) => padLeft + ((x + 1.0) * 0.5) * plotW
      const toScreenY = (yVal: number) => midY - (yVal / maxYScale) * (plotH * 0.44)

      // 2. Minor Gridlines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)'
      ctx.lineWidth = 1
      ctx.beginPath()
      for (let gx = -10; gx <= 10; gx++) {
        const sx = toScreenX(gx * 0.1)
        ctx.moveTo(sx, padTop)
        ctx.lineTo(sx, padTop + plotH)
      }
      for (let gy = -4; gy <= 4; gy++) {
        const sy = midY - (gy * 0.25) * (plotH * 0.44)
        ctx.moveTo(padLeft, sy)
        ctx.lineTo(padLeft + plotW, sy)
      }
      ctx.stroke()

      // 3. Major Gridlines & Zero Axes
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.09)'
      ctx.lineWidth = 1
      ctx.beginPath()
      const xTicks = [-1.0, -0.5, 0.0, 0.5, 1.0]
      for (const xt of xTicks) {
        const sx = toScreenX(xt)
        ctx.moveTo(sx, padTop)
        ctx.lineTo(sx, padTop + plotH)
      }
      ctx.stroke()

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      ctx.moveTo(padLeft, midY)
      ctx.lineTo(padLeft + plotW, midY)
      const zeroX = toScreenX(0)
      ctx.moveTo(zeroX, padTop)
      ctx.lineTo(zeroX, padTop + plotH)
      ctx.stroke()

      // Axis Tick Labels
      ctx.fillStyle = '#64748b'
      ctx.font = `${fullStage ? '600 11px' : '600 9px'} "JetBrains Mono", monospace`
      ctx.textAlign = 'center'
      for (const xt of xTicks) {
        ctx.fillText(xt.toFixed(1), toScreenX(xt), height - (fullStage ? 8 : 4))
      }
      ctx.textAlign = 'right'
      ctx.fillText(`+${maxYScale.toFixed(1)}`, padLeft - 6, padTop + 9)
      ctx.fillText('0', padLeft - 6, midY + 3)
      ctx.fillText(`-${maxYScale.toFixed(1)}`, padLeft - 6, padTop + plotH)

      const engine = engineRef.current
      const kRadial =
        5.2 +
        Math.min(
          18,
          Math.sqrt(n * n + m * m) * 1.35 + Math.log2(Math.max(40, frequency) / 40) * 1.5
        )
      const phase = waveMode === 'static' ? 0 : phaseRef.current
      const samples = fullStage ? 640 : 320
      const roots: number[] = []

      // Find exact nodal zero-crossings where f(x, activeY) = 0
      let prevF = 0
      if (frequency > 0) {
        for (let i = 0; i <= samples; i++) {
          const x = (i / samples) * 2.0 - 1.0
          const { f } = engine.getFieldAndGradient(x, activeY)
          if (i > 0 && ((prevF <= 0 && f > 0) || (prevF >= 0 && f < 0))) {
            const prevX = ((i - 1) / samples) * 2.0 - 1.0
            const frac = Math.abs(prevF) / (Math.abs(prevF) + Math.abs(f) + 1e-9)
            roots.push(prevX + frac * (x - prevX))
          }
          prevF = f
        }
      }

      // 4. Peak Range Envelope (Purple Dashed)
      if (showStandingEnvelope && frequency > 0) {
        ctx.save()
        ctx.strokeStyle = 'rgba(168, 85, 247, 0.58)'
        ctx.lineWidth = fullStage ? 1.6 : 1.25
        ctx.setLineDash([4, 3])

        for (const sign of [1, -1]) {
          ctx.beginPath()
          for (let i = 0; i <= samples; i++) {
            const x = (i / samples) * 2.0 - 1.0
            const { f } = engine.getFieldAndGradient(x, activeY)
            const envY = sign * f * 0.52 * waveAmplitude
            const sx = toScreenX(x)
            const sy = toScreenY(envY)
            if (i === 0) ctx.moveTo(sx, sy)
            else ctx.lineTo(sx, sy)
          }
          ctx.stroke()
        }
        ctx.restore()
      }

      // 5. Wave Curve (Electric Cyan)
      if (showTravelingCurve && frequency > 0) {
        const grad = ctx.createLinearGradient(padLeft, padTop, padLeft + plotW, padTop)
        grad.addColorStop(0, 'rgba(0, 243, 255, 0.85)')
        grad.addColorStop(0.5, 'rgba(0, 243, 255, 1.0)')
        grad.addColorStop(1, 'rgba(56, 189, 248, 0.85)')

        ctx.strokeStyle = grad
        ctx.lineWidth = fullStage ? 2.6 : 2.0
        ctx.beginPath()
        for (let i = 0; i <= samples; i++) {
          const x = (i / samples) * 2.0 - 1.0
          const rawWave = engine.getWaveElevation(x, activeY, phase, waveMode, kRadial)
          const yVal = rawWave * waveAmplitude
          const sx = toScreenX(x)
          const sy = toScreenY(yVal)
          if (i === 0) ctx.moveTo(sx, sy)
          else ctx.lineTo(sx, sy)
        }
        ctx.stroke()
      }

      // 6. Calm Sand Nodes (Gold Dots on y = 0)
      if (showNodalRoots && frequency > 0) {
        ctx.fillStyle = '#fbbf24'
        const dotR = fullStage ? 4.2 : 3.0
        for (let r = 0; r < roots.length; r++) {
          const sx = toScreenX(roots[r])
          ctx.beginPath()
          ctx.arc(sx, midY, dotR, 0, Math.PI * 2)
          ctx.fill()
        }
      }

      // 7. Interactive Point & Crosshair
      const inspectX = activeInspectX !== null ? activeInspectX : 0.0
      const yWave =
        frequency > 0
          ? engine.getWaveElevation(inspectX, activeY, phase, waveMode, kRadial) * waveAmplitude
          : 0
      const { intensity } = engine.getFieldAndGradient(inspectX, activeY)
      const peakEnv = intensity * 0.52 * waveAmplitude

      if (activeInspectX !== null && frequency > 0) {
        const px = toScreenX(inspectX)
        const py = toScreenY(yWave)

        ctx.save()
        ctx.strokeStyle = 'rgba(0, 243, 255, 0.55)'
        ctx.lineWidth = 1
        ctx.setLineDash([3, 3])
        ctx.beginPath()
        ctx.moveTo(px, midY)
        ctx.lineTo(px, py)
        ctx.lineTo(zeroX, py)
        ctx.stroke()
        ctx.restore()

        ctx.fillStyle = 'rgba(0, 243, 255, 0.28)'
        ctx.beginPath()
        ctx.arc(px, py, fullStage ? 9 : 7, 0, Math.PI * 2)
        ctx.fill()

        ctx.fillStyle = '#00f3ff'
        ctx.strokeStyle = '#ffffff'
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.arc(px, py, fullStage ? 4.8 : 3.8, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()

        const zoneLabel = peakEnv < 0.08 ? 'Calm Sand Node' : `Height ${yWave >= 0 ? '+' : ''}${yWave.toFixed(2)}`
        const coordText = fullStage
          ? `x: ${inspectX.toFixed(2)} • ${zoneLabel}`
          : `(${inspectX.toFixed(2)}, ${yWave.toFixed(2)})`
        ctx.font = `${fullStage ? '700 11px' : '700 10px'} "JetBrains Mono", monospace`
        const textW = ctx.measureText(coordText).width + 14
        const labelX = Math.max(padLeft + 4, Math.min(width - textW - 6, px - textW * 0.5))
        const labelY = py > padTop + 28 ? py - 24 : py + 12

        ctx.fillStyle = 'rgba(10, 14, 24, 0.94)'
        ctx.strokeStyle = 'rgba(0, 243, 255, 0.65)'
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.roundRect(labelX, labelY, textW, fullStage ? 21 : 17, 5)
        ctx.fill()
        ctx.stroke()

        ctx.fillStyle = '#ffffff'
        ctx.textAlign = 'left'
        ctx.fillText(coordText, labelX + 7, labelY + (fullStage ? 14 : 12))
      }

      ctx.restore()

      readoutFrame++
      if (readoutFrame % 3 === 0) {
        setLiveReadout({
          x: inspectX,
          yWave,
          peakEnv,
          roots,
        })
      }

      animId = requestAnimationFrame(renderGraph)
    }

    animId = requestAnimationFrame(renderGraph)
    return () => cancelAnimationFrame(animId)
  }, [
    n,
    m,
    frequency,
    waveAmplitude,
    waveSpeed,
    waveMode,
    isPlaying,
    activeY,
    activeInspectX,
    showTravelingCurve,
    showStandingEnvelope,
    showNodalRoots,
    fullStage,
  ])

  const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const rect = canvas.getBoundingClientRect()
    const padLeft = fullStage ? 44 : 30
    const padRight = fullStage ? 20 : 10
    const plotW = rect.width - padLeft - padRight
    if (plotW <= 0) return
    const relX = (e.clientX - rect.left - padLeft) / plotW
    const mathX = Math.max(-1, Math.min(1, relX * 2.0 - 1.0))
    setHoverX(mathX)
  }

  // Real-world acoustic quantities
  const wavelengthM = frequency > 0 ? 343 / frequency : 0
  const wavelengthLabel =
    frequency <= 0
      ? '—'
      : wavelengthM >= 1.0
        ? `${wavelengthM.toFixed(2)} m`
        : `${(wavelengthM * 100).toFixed(1)} cm`
  const periodMs = frequency > 0 ? (1000 / frequency).toFixed(2) : '—'

  return (
    <div className={`desmos-graph-widget ${fullStage ? 'is-full-stage' : ''}`}>
      {/* Header Bar */}
      <div className="desmos-header">
        <div className="desmos-title-group">
          <Activity size={fullStage ? 16 : 13} style={{ color: '#00f3ff' }} />
          <span>{fullStage ? 'Interactive Frequency & Wave Graph' : 'Wave & Node Graph'}</span>
        </div>
        <div className="desmos-header-actions">
          {/* Quick Toggle between Moving Wave and Static (Non-Moving) Wave */}
          {onChangeWaveMode && (
            <button
              type="button"
              onClick={() => onChangeWaveMode(isStaticWave ? 'traveling' : 'static')}
              className={`desmos-info-btn ${isStaticWave ? 'active' : ''}`}
              title={
                isStaticWave
                  ? 'Wave is Static (Not Moving) — Click to animate traveling wave'
                  : 'Wave is Moving — Click to freeze as a Static Wave'
              }
            >
              {isStaticWave ? <Play size={11} /> : <Pause size={11} />}
              <span>{isStaticWave ? 'Static Wave' : 'Moving Wave'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowInfoGuide((p) => !p)}
            className={`desmos-info-btn ${showInfoGuide ? 'active' : ''}`}
            title="What does this graph show?"
          >
            <HelpCircle size={12} />
            <span>Info</span>
          </button>

          {onToggleFullStage && (
            <button
              type="button"
              onClick={onToggleFullStage}
              className="desmos-info-btn"
              title={fullStage ? 'Return to Board View' : 'Open Large Graph on Main Stage'}
            >
              {fullStage ? <Minimize2 size={12} /> : <Maximize2 size={12} />}
              <span>{fullStage ? 'Close Large Graph' : 'Large Graph'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inline Plain-English Info Guide */}
      {showInfoGuide && (
        <div className="desmos-info-guide">
          <div className="desmos-info-guide-header">
            <span>How to Read the Wave Graph</span>
            <button type="button" onClick={() => setShowInfoGuide(false)} className="desmos-info-close">
              <X size={11} />
            </button>
          </div>
          <ul className="desmos-info-list">
            <li>
              <strong style={{ color: '#00f3ff' }}>● Cyan Wave Line:</strong> Shows the height of the sound wave across the board from Left (<code>-1.0</code>) to Right (<code>+1.0</code>). Use <strong>Static / Moving Wave</strong> above to freeze or animate it.
            </li>
            <li>
              <strong style={{ color: '#a855f7' }}>● Purple Peak Range:</strong> The maximum height the wave reaches at each spot for pattern <strong>({n}, {m})</strong>.
            </li>
            <li>
              <strong style={{ color: '#fbbf24' }}>● Gold Dots (Calm Nodes):</strong> Exact spots on the <code>0</code> line where the wave never moves up or down—<strong>sand particles collect here</strong>!
            </li>
          </ul>
        </div>
      )}

      {/* 3 Simple Curve Toggle Pills (No raw math equations!) */}
      <div className="desmos-legend-pills">
        <button
          type="button"
          onClick={() => setShowTravelingCurve((p) => !p)}
          className={`desmos-legend-pill ${showTravelingCurve ? 'active' : 'muted'}`}
          title="Show/Hide Wave Line"
        >
          <span className="desmos-eq-dot cyan" />
          <span>{isStaticWave ? 'Static Wave' : 'Moving Wave'}</span>
        </button>

        <button
          type="button"
          onClick={() => setShowStandingEnvelope((p) => !p)}
          className={`desmos-legend-pill ${showStandingEnvelope ? 'active' : 'muted'}`}
          title="Show/Hide Peak Vibration Range"
        >
          <span className="desmos-eq-dot purple" />
          <span>Peak Range</span>
        </button>

        <button
          type="button"
          onClick={() => setShowNodalRoots((p) => !p)}
          className={`desmos-legend-pill ${showNodalRoots ? 'active' : 'muted'}`}
          title="Show/Hide Calm Sand Nodes"
        >
          <span className="desmos-eq-dot gold" />
          <span>{liveReadout.roots.length} Calm Nodes</span>
        </button>
      </div>

      {/* Interactive Graph Canvas */}
      <div className={`desmos-canvas-wrapper ${fullStage ? 'full-stage-canvas' : ''}`}>
        <canvas
          ref={canvasRef}
          className="desmos-canvas"
          onPointerMove={handleCanvasPointer}
          onPointerDown={handleCanvasPointer}
          onPointerLeave={() => setHoverX(null)}
        />
      </div>

      {/* Summary Readout Cards */}
      <div className={`desmos-coords-bar ${fullStage ? 'full-stage-stats' : ''}`}>
        <div className="desmos-coord-cell" title="Board position (-1 Left to +1 Right) and Wave Height">
          <span className="coord-k">Cursor (x, y)</span>
          <span className="coord-v" style={{ color: '#00f3ff' }}>
            ({liveReadout.x.toFixed(2)}, {liveReadout.yWave >= 0 ? `+${liveReadout.yWave.toFixed(2)}` : liveReadout.yWave.toFixed(2)})
          </span>
        </div>
        <div className="desmos-coord-cell" title="Physical length of one sound wave in air">
          <span className="coord-k">Wavelength</span>
          <span className="coord-v">{wavelengthLabel}</span>
        </div>
        <div className="desmos-coord-cell" title="Calm points where vibration is 0 and sand settles">
          <span className="coord-k">Sand Nodes</span>
          <span className="coord-v" style={{ color: '#fbbf24' }}>
            {liveReadout.roots.length} Calm Spots
          </span>
        </div>

        {fullStage && (
          <>
            <div className="desmos-coord-cell" title="Current Frequency and Musical Pitch">
              <span className="coord-k">Pitch / Note</span>
              <span className="coord-v">
                {frequency} Hz ({getNoteName(frequency)})
              </span>
            </div>
            <div className="desmos-coord-cell" title="Time for one complete sound wave vibration">
              <span className="coord-k">Wave Cycle</span>
              <span className="coord-v">{periodMs} ms</span>
            </div>
            <div className="desmos-coord-cell" title="Horizontal (N) and Vertical (M) pattern subdivisions">
              <span className="coord-k">Pattern Mode</span>
              <span className="coord-v">
                N={n}, M={m}
              </span>
            </div>
          </>
        )}
      </div>

      {/* In Full-Stage Mode: Interactive Calm Node Inspector & Wave Mode Switcher */}
      {fullStage && (
        <div className="desmos-expanded-footer">
          <div className="desmos-roots-list">
            <span className="coord-k">
              Calm Sand Node Positions Across Board (Click any node to highlight on graph):
            </span>
            <div className="desmos-roots-chips">
              {liveReadout.roots.length === 0 ? (
                <span className="coord-v">No nodes at 0 Hz</span>
              ) : (
                liveReadout.roots.map((rx, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setHoverX(rx)}
                    className={`desmos-root-chip ${
                      hoverX !== null && Math.abs(hoverX - rx) < 0.02 ? 'active' : ''
                    }`}
                  >
                    Node #{idx + 1}: x = {rx >= 0 ? `+${rx.toFixed(2)}` : rx.toFixed(2)}
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
