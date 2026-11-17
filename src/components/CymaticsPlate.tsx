import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { ChladniEngine } from '../lib/ChladniEngine'

interface Props {
  n: number
  m: number
  frequency: number
  isPlaying: boolean
  particleCount: number
  particleColor: string
  isColorCycling?: boolean
  colorCycleSpeed?: number
  plateShape?: 'square' | 'circle'
  isRotating?: boolean
  isPulsing?: boolean
  pulseTempoBpm?: number
  manualPulseTrigger?: number
  onCanvasReady?: (canvas: HTMLCanvasElement) => void
}

export const CymaticsPlate = ({
  n,
  m,
  frequency,
  isPlaying,
  particleCount,
  particleColor,
  isColorCycling = false,
  colorCycleSpeed = 1,
  plateShape = 'square',
  isRotating = false,
  isPulsing = false,
  pulseTempoBpm = 60,
  manualPulseTrigger = 0,
  onCanvasReady
}: Props) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef(new ChladniEngine(n, m))
  const freqRef = useRef(frequency)
  const materialRef = useRef<THREE.PointsMaterial | null>(null)
  const particlesRef = useRef<THREE.Points | null>(null)
  const geometryRef = useRef<THREE.BufferGeometry | null>(null)
  const plateShapeRef = useRef<'square' | 'circle'>(plateShape)
  const isPlayingRef = useRef(isPlaying)
  const isRotatingRef = useRef(isRotating)
  const isPulsingRef = useRef(isPulsing)
  const pulseTempoBpmRef = useRef(pulseTempoBpm)
  const isColorCyclingRef = useRef(isColorCycling)
  const colorCycleSpeedRef = useRef(colorCycleSpeed)
  const hueRef = useRef(0)
  const lastPulseTimeRef = useRef(Date.now())
  const transitionBoost = useRef(0)
  const prevModesRef = useRef({ n, m })

  useEffect(() => {
    isPlayingRef.current = isPlaying
  }, [isPlaying])

  useEffect(() => {
    isColorCyclingRef.current = isColorCycling
    if (!isColorCycling && materialRef.current) {
      materialRef.current.color.set(particleColor)
    } else if (isColorCycling && materialRef.current) {
      const hsl = { h: 0, s: 0, l: 0 }
      materialRef.current.color.getHSL(hsl)
      hueRef.current = hsl.h
    }
  }, [isColorCycling, particleColor])

  useEffect(() => {
    colorCycleSpeedRef.current = colorCycleSpeed
  }, [colorCycleSpeed])
  
  // Keep refs in sync
  useEffect(() => {
    engineRef.current.setModes(n, m)
    if (prevModesRef.current.n !== n || prevModesRef.current.m !== m) {
      prevModesRef.current = { n, m }
      // Trigger kinetic impulse so sand particles break free and flow into the new nodal lines!
      transitionBoost.current = 1.0
    }
  }, [n, m])

  useEffect(() => {
    freqRef.current = frequency
  }, [frequency])

  useEffect(() => {
    if (plateShapeRef.current !== plateShape) {
      plateShapeRef.current = plateShape
      transitionBoost.current = 0.7
    }
  }, [plateShape])

  useEffect(() => {
    isRotatingRef.current = isRotating
    if (!isRotating && particlesRef.current) {
      particlesRef.current.rotation.z = 0
    }
  }, [isRotating])

  useEffect(() => {
    isPulsingRef.current = isPulsing
    if (isPulsing) {
      lastPulseTimeRef.current = Date.now()
    }
  }, [isPulsing])

  useEffect(() => {
    pulseTempoBpmRef.current = pulseTempoBpm
  }, [pulseTempoBpm])

  // Manual Pulse Trigger
  useEffect(() => {
    if (manualPulseTrigger && manualPulseTrigger > 0 && geometryRef.current) {
      const positions = geometryRef.current.attributes.position.array as Float32Array
      const isCircle = plateShapeRef.current === 'circle'
      for (let i = 0; i < particleCount; i++) {
        if (isCircle) {
          const angle = Math.random() * Math.PI * 2
          const rad = Math.sqrt(Math.random()) * 0.92
          positions[i * 3] = Math.cos(angle) * rad
          positions[i * 3 + 1] = Math.sin(angle) * rad
        } else {
          positions[i * 3] = (Math.random() - 0.5) * 2
          positions[i * 3 + 1] = (Math.random() - 0.5) * 2
        }
        positions[i * 3 + 2] = 0.01
      }
      geometryRef.current.attributes.position.needsUpdate = true
    }
  }, [manualPulseTrigger, particleCount])

  // Dynamic particle color update
  useEffect(() => {
    if (materialRef.current) {
      materialRef.current.color.set(particleColor)
    }
  }, [particleColor])

  // Dynamic particle visibility and clear board on frequency 0
  useEffect(() => {
    if (materialRef.current) {
      materialRef.current.opacity = frequency === 0 ? 0 : 0.78
    }
    if (particlesRef.current) {
      particlesRef.current.visible = frequency > 0
    }
  }, [frequency])

  useEffect(() => {
    if (!containerRef.current) return

    const container = containerRef.current
    const rect = container.getBoundingClientRect()
    const width = Math.max(10, Math.floor(rect.width || 500))
    const height = Math.max(10, Math.floor(rect.height || 500))

    // Scene setup
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x09090d)

    // Orthographic Camera: strictly maps the [-1, 1] normalized wave coordinates to 100% of the panel
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100)
    camera.position.z = 10
    
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.max(window.devicePixelRatio || 1, 2))
    renderer.setClearColor(0x09090d, 1)
    renderer.setSize(width, height, false)
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.borderRadius = 'inherit'

    // Clean up any stale canvases from prior mounts or Fast Refresh
    while (container.firstChild) {
      container.removeChild(container.firstChild)
    }
    container.appendChild(renderer.domElement)
    onCanvasReady?.(renderer.domElement)

// Creates a smooth, anti-aliased circular particle alpha map with soft radial falloff
function createSoftParticleTexture(): THREE.Texture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')!
  const center = size / 2
  const gradient = ctx.createRadialGradient(center, center, 0, center, center, center)
  gradient.addColorStop(0, 'rgba(255, 255, 255, 1)')
  gradient.addColorStop(0.35, 'rgba(255, 255, 255, 0.85)')
  gradient.addColorStop(0.7, 'rgba(255, 255, 255, 0.25)')
  gradient.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.arc(center, center, center, 0, Math.PI * 2)
  ctx.fill()
  const texture = new THREE.CanvasTexture(canvas)
  texture.needsUpdate = true
  return texture
}

    // Particles
    const geometry = new THREE.BufferGeometry()
    const posArray = new Float32Array(particleCount * 3)
    const velArray = new Float32Array(particleCount * 2)

    for (let i = 0; i < particleCount; i++) {
      posArray[i * 3] = (Math.random() - 0.5) * 1.8
      posArray[i * 3 + 1] = (Math.random() - 0.5) * 1.8
      posArray[i * 3 + 2] = 0.01
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3))
    geometryRef.current = geometry
    
    const softParticleTexture = createSoftParticleTexture()
    const pointsMaterial = new THREE.PointsMaterial({ 
      color: new THREE.Color(particleColor), 
      size: 2.2, 
      sizeAttenuation: false, 
      map: softParticleTexture,
      transparent: true, 
      opacity: frequency === 0 ? 0 : 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    })
    materialRef.current = pointsMaterial

    const particles = new THREE.Points(geometry, pointsMaterial)
    particles.visible = frequency > 0
    particles.rotation.z = 0
    particlesRef.current = particles
    scene.add(particles)

    let frameId: number
    const animate = () => {
      if (isPlayingRef.current) {
        const positions = geometry.attributes.position.array as Float32Array
        const engine = engineRef.current
        const freq = freqRef.current

        // Check for pulse beat (tempo interval)
        const now = Date.now()
        const bpm = pulseTempoBpmRef.current || 60
        const intervalMs = (60 / bpm) * 1000
        if (isPulsingRef.current && (now - lastPulseTimeRef.current >= intervalMs)) {
          lastPulseTimeRef.current = now
          for (let i = 0; i < particleCount; i++) {
            velArray[i * 2] += (Math.random() - 0.5) * 0.035
            velArray[i * 2 + 1] += (Math.random() - 0.5) * 0.035
          }
        }

        // Smoothly decay the mode transition boost over ~20-25 frames (0.35s)
        if (transitionBoost.current > 0) {
          transitionBoost.current = Math.max(0, transitionBoost.current - 0.04)
        }

        // Damping and acceleration scaling: viscous drag smoothly settles sand on nodal lines
        const boost = transitionBoost.current
        const physicsScale = Math.pow(Math.max(35, freq) / 200, 0.35)
        const damping = 0.82
        const accelScale = (0.0026 + boost * 0.007) * physicsScale

        const isCircle = plateShapeRef.current === 'circle'

        // Gentle acoustic recirculation (prevents static accumulation)
        const recircCount = Math.max(8, Math.floor(particleCount * 0.001))
        for (let r = 0; r < recircCount; r++) {
          const pIdx = Math.floor(Math.random() * particleCount)
          const px = positions[pIdx * 3]
          const py = positions[pIdx * 3 + 1]
          const outOfBounds = isCircle ? (px * px + py * py > 0.85 * 0.85) : (Math.abs(px) > 0.88 || Math.abs(py) > 0.88)
          if (outOfBounds) {
            if (isCircle) {
              const angle = Math.random() * Math.PI * 2
              const rad = Math.sqrt(Math.random()) * 0.82
              positions[pIdx * 3] = Math.cos(angle) * rad
              positions[pIdx * 3 + 1] = Math.sin(angle) * rad
            } else {
              positions[pIdx * 3] = (Math.random() - 0.5) * 1.6
              positions[pIdx * 3 + 1] = (Math.random() - 0.5) * 1.6
            }
            velArray[pIdx * 2] = 0
            velArray[pIdx * 2 + 1] = 0
          }
        }

        for (let i = 0; i < particleCount; i++) {
          let x = positions[i * 3]
          let y = positions[i * 3 + 1]

          const { intensity, dx, dy } = engine.getFieldAndGradient(x, y)

          // Acceleration directed toward nodal lines (f = 0)
          let ax = -accelScale * dx
          let ay = -accelScale * dy

          // Smooth boundary restoring force (gently guides particles back without hard perimeter lines)
          if (isCircle) {
            const rSq = x * x + y * y
            if (rSq > 0.86 * 0.86) {
              const r = Math.sqrt(rSq)
              const push = (r - 0.86) * 0.045
              ax -= (x / r) * push
              ay -= (y / r) * push
            }
          } else {
            const ax_abs = Math.abs(x)
            const ay_abs = Math.abs(y)
            if (ax_abs > 0.86) {
              ax -= Math.sign(x) * (ax_abs - 0.86) * 0.035
            }
            if (ay_abs > 0.86) {
              ay -= Math.sign(y) * (ay_abs - 0.86) * 0.035
            }
          }

          // Velocity update with viscous friction
          let vx = velArray[i * 2] * damping + ax
          let vy = velArray[i * 2 + 1] * damping + ay

          // Subtle kinetic vibration (only in vibrating areas, zero on nodal lines)
          if (intensity > 0.05) {
            const thermal = 0.0006 * Math.min(1.0, intensity) * physicsScale
            vx += (Math.random() - 0.5) * thermal
            vy += (Math.random() - 0.5) * thermal
          }

          x += vx
          y += vy

          // Clamp softly within bounds
          if (isCircle) {
            const rSq = x * x + y * y
            if (rSq > 0.94 * 0.94) {
              const r = Math.sqrt(rSq)
              x = (x / r) * 0.94
              y = (y / r) * 0.94
              vx *= 0.2
              vy *= 0.2
            }
          } else {
            if (x > 0.95) { x = 0.95; vx = 0; }
            else if (x < -0.95) { x = -0.95; vx = 0; }
            if (y > 0.95) { y = 0.95; vy = 0; }
            else if (y < -0.95) { y = -0.95; vy = 0; }
          }

          velArray[i * 2] = vx
          velArray[i * 2 + 1] = vy
          positions[i * 3] = x
          positions[i * 3 + 1] = y
        }
        geometry.attributes.position.needsUpdate = true

        // Only rotate if user has enabled rotation; otherwise keep centered
        if (isRotatingRef.current) {
          particles.rotation.z += 0.001
        } else {
          particles.rotation.z = 0
        }

        // Smooth continuous color rotation when Color Cycle is active
        if (isColorCyclingRef.current) {
          hueRef.current = (hueRef.current + 0.0012 * (colorCycleSpeedRef.current || 1)) % 1.0
          pointsMaterial.color.setHSL(hueRef.current, 0.88, 0.52)
        }
      }

      renderer.render(scene, camera)
      frameId = requestAnimationFrame(animate)
    }

    animate()

    // Responsive sizing observer
    const updateSize = () => {
      if (!containerRef.current) return
      const r = containerRef.current.getBoundingClientRect()
      const w = Math.floor(r.width)
      const h = Math.floor(r.height)
      if (w <= 0 || h <= 0) return

      renderer.setSize(w, h, false)
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))

      camera.left = -1
      camera.right = 1
      camera.top = 1
      camera.bottom = -1
      camera.updateProjectionMatrix()
    }

    const resizeObserver = new ResizeObserver(() => {
      updateSize()
    })
    resizeObserver.observe(container)
    updateSize()

    return () => {
      resizeObserver.disconnect()
      cancelAnimationFrame(frameId)
      softParticleTexture.dispose()
      pointsMaterial.dispose()
      renderer.dispose()
      geometry.dispose()
      geometryRef.current = null
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [particleCount])

  return <div ref={containerRef} className="plate-canvas-container" />
}
