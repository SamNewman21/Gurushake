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
  const isRotatingRef = useRef(isRotating)
  const isPulsingRef = useRef(isPulsing)
  const pulseTempoBpmRef = useRef(pulseTempoBpm)
  const lastPulseTimeRef = useRef(Date.now())
  const transitionBoost = useRef(0)
  const prevModesRef = useRef({ n, m })
  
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
      for (let i = 0; i < particleCount; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 2
        positions[i * 3 + 1] = (Math.random() - 0.5) * 2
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
      materialRef.current.opacity = (frequency === 0 || !isPlaying) ? 0 : 0.75
    }
  }, [frequency, isPlaying])

  useEffect(() => {
    if (!containerRef.current) return

    const container = containerRef.current
    const rect = container.getBoundingClientRect()
    const width = Math.max(10, Math.floor(rect.width || 500))
    const height = Math.max(10, Math.floor(rect.height || 500))

    // Scene setup
    const scene = new THREE.Scene()

    // Orthographic Camera: maps the [-1, 1] Chladni coordinate space to fully fill the panel
    const aspect = width / height
    const camera = new THREE.OrthographicCamera(
      aspect >= 1 ? -aspect : -1,
      aspect >= 1 ? aspect : 1,
      aspect >= 1 ? 1 : 1 / aspect,
      aspect >= 1 ? -1 : -1 / aspect,
      0.01,
      100
    )
    camera.position.z = 10
    
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.setSize(width, height, false)
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    container.appendChild(renderer.domElement)
    onCanvasReady?.(renderer.domElement)

    // Plate background mesh that seamlessly covers the entire panel
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(10, 10),
      new THREE.MeshBasicMaterial({ color: 0x09090d })
    )
    plate.position.z = -0.1
    scene.add(plate)

    // Particles
    const geometry = new THREE.BufferGeometry()
    const posArray = new Float32Array(particleCount * 3)
    for (let i = 0; i < particleCount; i++) {
      posArray[i * 3] = (Math.random() - 0.5) * 2
      posArray[i * 3 + 1] = (Math.random() - 0.5) * 2
      posArray[i * 3 + 2] = 0.01
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(posArray, 3))
    geometryRef.current = geometry
    
    const pointsMaterial = new THREE.PointsMaterial({ 
      color: new THREE.Color(particleColor), 
      size: 0.75, 
      sizeAttenuation: false, 
      transparent: true, 
      opacity: frequency === 0 ? 0 : 0.75,
      blending: THREE.AdditiveBlending 
    })
    materialRef.current = pointsMaterial

    const particles = new THREE.Points(geometry, pointsMaterial)
    particles.visible = frequency > 0
    particles.rotation.z = 0
    particlesRef.current = particles
    scene.add(particles)

    let frameId: number
    const animate = () => {
      if (isPlaying) {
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
            positions[i * 3] = (Math.random() - 0.5) * 2
            positions[i * 3 + 1] = (Math.random() - 0.5) * 2
            positions[i * 3 + 2] = 0.01
          }
        }

        // Smoothly decay the mode transition boost over ~20-25 frames (0.35s)
        if (transitionBoost.current > 0) {
          transitionBoost.current = Math.max(0, transitionBoost.current - 0.04)
        }

        // Physics scaling: higher frequency = more energy/jitter
        // Transition boost provides immediate kinetic responsiveness during musical note changes!
        const boost = transitionBoost.current
        const physicsScale = Math.pow(Math.max(35, freq) / 200, 0.35)
        const vScale = (0.018 + boost * 0.055) * physicsScale
        const jBase = (0.0035 + boost * 0.012) * physicsScale
        const jIntense = (0.006 + boost * 0.008) * physicsScale

        for (let i = 0; i < particleCount; i++) {
          const x = positions[i * 3]
          const y = positions[i * 3 + 1]
          
          const intensity = engine.getVibrationAt(x, y)
          const { dx, dy } = engine.getGradientAt(x, y)
          
          // Move toward nodes
          positions[i * 3] -= dx * vScale * intensity
          positions[i * 3 + 1] -= dy * vScale * intensity

          // Jitter
          const jitter = jBase + (jIntense * intensity)
          positions[i * 3] += (Math.random() - 0.5) * jitter
          positions[i * 3 + 1] += (Math.random() - 0.5) * jitter

          // Bounds
          if (positions[i * 3] > 1) positions[i * 3] = 0.99
          if (positions[i * 3] < -1) positions[i * 3] = -0.99
          if (positions[i * 3 + 1] > 1) positions[i * 3 + 1] = 0.99
          if (positions[i * 3 + 1] < -1) positions[i * 3 + 1] = -0.99
        }
        geometry.attributes.position.needsUpdate = true

        // Only rotate if user has enabled rotation; otherwise keep centered
        if (isRotatingRef.current) {
          particles.rotation.z += 0.001
        } else {
          particles.rotation.z = 0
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

      const aspect = w / h
      if (aspect >= 1) {
        camera.left = -aspect
        camera.right = aspect
        camera.top = 1
        camera.bottom = -1
      } else {
        camera.left = -1
        camera.right = 1
        camera.top = 1 / aspect
        camera.bottom = -1 / aspect
      }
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
      renderer.dispose()
      geometry.dispose()
      geometryRef.current = null
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [particleCount, isPlaying])

  return <div ref={containerRef} className="plate-canvas-container" />
}
