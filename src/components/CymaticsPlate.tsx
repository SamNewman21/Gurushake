import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import { ChladniEngine, computeAutoModeL, type WavePropagationMode } from '../lib/ChladniEngine'
import { audioEngine } from '../lib/AudioEngine'
import {
  GLSL_SHAPE_MAP,
  SHAPE_DIMS,
  ZERO_G_SHAPES,
  boundedAxes,
  isInsideShape,
  mapShape,
  sampleInsideShape,
  shapeBounds,
  shapeToInt,
  type ZeroGShape,
} from '../lib/zeroGShapes'
import { writePaletteStops, type TopoColorPalette } from '../lib/palettes'

export type VisualizerViewMode = '2d' | '3d-hybrid' | '3d-map' | 'zero-g-cube' | 'graph'
export type { TopoColorPalette } from '../lib/palettes'
export type CameraAnglePreset = 'iso' | 'side' | 'top' | 'front' | 'bottom'

export interface WaveProbePoint {
  x: number
  y: number
  z: number
  standingF: number
  intensity: number
}

interface Props {
  n: number
  m: number
  l?: number
  autoL?: boolean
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
  viewMode?: VisualizerViewMode
  waveMode?: WavePropagationMode
  waveAmplitude?: number
  waveSpeed?: number
  topoPalette?: TopoColorPalette
  show3DSurface?: boolean
  show3DWireframe?: boolean
  show3DContours?: boolean
  showHoloFrame?: boolean
  zeroGShape?: ZeroGShape
  zeroGSwirl?: boolean
  cameraPreset?: CameraAnglePreset
  cameraPresetTrigger?: number
  onProbePointChange?: (pt: WaveProbePoint | null) => void
  onCanvasReady?: (canvas: HTMLCanvasElement) => void
}

// 150,000 GPU-computed 3D Wave Field Particles for 3D Plate (0 CPU loop overhead per frame)
const GPU_WAVE_CLOUD_COUNT = 150000
// 96,000 GPU-computed 3D Volumetric Hologram Cloud Particles inside the Zero-G Cube (0 CPU loop overhead)
const GPU_CUBE_CLOUD_COUNT = 96000
// World half-size of the Zero-G Hologram Cube (cube spans [-CUBE_HALF, +CUBE_HALF]^3)
const CUBE_HALF = 0.56
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5))

// Halton low-discrepancy sequence for organic, grid-free 2D & 3D distributions
function halton(index: number, base: number): number {
  let result = 0
  let f = 1 / base
  let i = index
  while (i > 0) {
    result += f * (i % base)
    i = Math.floor(i / base)
    f /= base
  }
  return result
}

// Shared GLSL functions for GPU-accelerated 2D/3D Chladni & Zero-G Cube Wave calculation + Topographic Coloring
const GLSL_WAVE_COMMON = /* glsl */ `
  uniform float uN;
  uniform float uM;
  uniform float uL;
  uniform float uPhase;
  uniform float uKRadial;
  uniform float uMaxHeight;
  uniform int uWaveMode;
  uniform vec3 uStops[5];
  uniform vec3 uBaseColor;
  uniform float uContoursOn;
  uniform int uShape;

  const float PI = 3.141592653589793;
  const float C_SYM = 0.90;

  ${GLSL_SHAPE_MAP}

  // Evaluates 2D Chladni standing wave field f(x,y) and 3D traveling wave elevation rawWave in [-1, 1]
  vec2 evaluateWaveField(vec2 p) {
    float cosNX = cos(uN * PI * p.x);
    float cosMX = cos(uM * PI * p.x);
    float cosNY = cos(uN * PI * p.y);
    float cosMY = cos(uM * PI * p.y);

    float rawF = cosNX * cosMY - C_SYM * cosMX * cosNY;
    float f = rawF * 0.52;
    float rSmooth = sqrt(dot(p, p) + 0.025) - 0.158;

    float rawWave = 0.0;
    if (uWaveMode == 4) {
      rawWave = f;
    } else if (uWaveMode == 1) {
      rawWave = f * cos(uPhase);
    } else if (uWaveMode == 2) {
      float dirPhase = (uN * 1.25 * p.x + uM * 1.25 * p.y) - uPhase;
      rawWave = f * (0.72 * cos(dirPhase) + 0.28 * cos(uPhase));
    } else if (uWaveMode == 3) {
      vec2 p1 = p + vec2(0.42, 0.0);
      vec2 p2 = p - vec2(0.42, 0.0);
      float d1 = sqrt(dot(p1, p1) + 0.02);
      float d2 = sqrt(dot(p2, p2) + 0.02);
      float interf = 0.5 * (cos(uKRadial * d1 - uPhase) + cos(uKRadial * d2 - uPhase));
      rawWave = f * (0.65 * interf + 0.35 * cos(uPhase));
    } else {
      rawWave = f * cos(uPhase - uKRadial * rSmooth * 0.55);
    }

    return vec2(rawWave, abs(rawF));
  }

  // Evaluates the 3D Zero-Gravity cavity acoustic wave field F for p inside the selected container.
  // The cavity modes run in shape-fitted coordinates q, so nodal surfaces follow the container walls.
  vec2 evaluateCubeField3D(vec3 p) {
    vec3 q = mapToShape(p);
    float cosNX = cos(uN * PI * q.x);
    float cosMX = cos(uM * PI * q.x);
    float cosNY = cos(uN * PI * q.y);
    float cosMY = cos(uM * PI * q.y);
    float cosLZ = cos(uL * PI * q.z);

    float xyChladni = cosNX * cosMY - C_SYM * cosMX * cosNY;
    float ortho = cosNX * cosLZ - 0.85 * cosMY * cosLZ + 0.65 * cosNX * cosMY;
    float rawF = 0.56 * xyChladni * cosLZ + 0.44 * ortho;
    float f = clamp(rawF * 0.62, -1.0, 1.0);

    float r3D = sqrt(dot(p, p) + 0.025) - 0.158;
    float rawWave = 0.0;

    if (uWaveMode == 4) {
      // Static 3D Zero-G Harmonic Field
      rawWave = f;
    } else if (uWaveMode == 1) {
      // Standing 3D Cavity Oscillation
      rawWave = f * cos(uPhase);
    } else if (uWaveMode == 2) {
      // 3D Directional Acoustic Sweep through the Cube
      float dirPhase = (uN * 1.15 * p.x + uM * 1.15 * p.y + uL * 1.15 * p.z) - uPhase;
      rawWave = f * (0.72 * cos(dirPhase) + 0.28 * cos(uPhase));
    } else if (uWaveMode == 3) {
      // Dual 3D Coherent Acoustic Emitters inside the Zero-G Cube
      vec3 p1 = p + vec3(0.42, 0.0, 0.22);
      vec3 p2 = p - vec3(0.42, 0.0, 0.22);
      float d1 = sqrt(dot(p1, p1) + 0.02);
      float d2 = sqrt(dot(p2, p2) + 0.02);
      float interf = 0.5 * (cos(uKRadial * d1 - uPhase) + cos(uKRadial * d2 - uPhase));
      rawWave = f * (0.68 * interf + 0.32 * cos(uPhase));
    } else {
      // Spherical Radial Acoustic Ripple radiating from Zero-G Cube center
      rawWave = f * cos(uPhase - uKRadial * r3D * 0.52);
    }

    return vec2(rawWave, abs(rawF));
  }

  vec3 computeTopoColor(float normZ, float nodalGlow, float contourGlow) {
    float t = clamp(normZ, 0.0, 1.0);
    vec3 col = vec3(0.0);

    // 5-stop palette gradient (stops come from src/lib/palettes.ts)
    float k4 = t * 4.0;
    if (k4 < 1.0) col = mix(uStops[0], uStops[1], k4);
    else if (k4 < 2.0) col = mix(uStops[1], uStops[2], k4 - 1.0);
    else if (k4 < 3.0) col = mix(uStops[2], uStops[3], k4 - 2.0);
    else col = mix(uStops[3], uStops[4], k4 - 3.0);

    if (nodalGlow > 0.01) {
      // Calm nodal lines glow brighter in the palette's own colors
      float ng = nodalGlow * 0.4;
      col = mix(col, min(vec3(1.0), col * 1.25 + 0.22), ng);
    }

    if (contourGlow > 0.01) {
      float cg = contourGlow * 0.55;
      col = min(vec3(1.0), col + vec3(cg * 0.85, cg * 0.95, cg));
    }

    return clamp(col, 0.0, 1.0);
  }
`

const GPU_WAVE_CLOUD_VERTEX_SHADER = /* glsl */ `
  attribute vec2 aDiskPos;
  uniform float uIsCircle;
  uniform float uPointSize;
  uniform float uDpr;
  varying vec3 vColor;

  ${GLSL_WAVE_COMMON}

  void main() {
    vec2 xy = mix(position.xy, aDiskPos, uIsCircle);
    vec2 field = evaluateWaveField(xy);
    float rawWave = field.x;
    float nodalIntensity = field.y;

    float z = rawWave * uMaxHeight;
    float nodalGlow = exp(-nodalIntensity * 14.0);

    float contourGlow = 0.0;
    if (uContoursOn > 0.5) {
      float iso = abs(sin(rawWave * PI * 5.0));
      if (iso > 0.91) {
        contourGlow = (iso - 0.91) * 11.0;
      }
    }

    float normZ = (rawWave + 1.0) * 0.5;
    vColor = computeTopoColor(normZ, nodalGlow, contourGlow);

    vec4 mvPosition = modelViewMatrix * vec4(xy, z, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float crestBoost = 0.88 + 0.28 * abs(rawWave) + 0.18 * nodalGlow;
    gl_PointSize = uPointSize * uDpr * crestBoost;
  }
`

const GPU_SAND_VERTEX_SHADER = /* glsl */ `
  uniform float uIs3D;
  uniform float uPointSize;
  uniform float uDpr;
  varying vec3 vColor;

  ${GLSL_WAVE_COMMON}

  void main() {
    vec2 xy = position.xy;
    float z = 0.01;

    float sizeScale = 1.0;
    if (uIs3D > 0.5) {
      vec2 field = evaluateWaveField(xy);
      float rawWave = field.x;
      z = rawWave * uMaxHeight + 0.008;
      float normZ = (rawWave + 1.0) * 0.5;
      vColor = computeTopoColor(normZ, 0.38, 0.0);
    } else {
      // 2D: sand resting on calm nodal lines glows with a hot, near-white core;
      // grains still bouncing on vibrating regions stay dim and deeply tinted.
      float vib = evaluateWaveField(xy).y;
      float settled = exp(-vib * 7.0);
      vec3 restCol = mix(uBaseColor, vec3(1.0), 0.32);
      vec3 bounceCol = uBaseColor * 0.42;
      vColor = mix(bounceCol, restCol, settled);
      sizeScale = 0.8 + 0.45 * settled;
    }

    vec4 mvPosition = modelViewMatrix * vec4(xy, z, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize = uPointSize * uDpr * sizeScale;
  }
`

// Vertex Shader for Zero-Gravity Levitating Cymatics Particles inside the Hologram Cube
const GPU_ZEROG_PARTICLE_VERTEX_SHADER = /* glsl */ `
  uniform float uCubeHalf;
  uniform float uPointSize;
  uniform float uDpr;
  uniform float uFreqActive;
  varying vec3 vColor;
  varying float vFade;

  ${GLSL_WAVE_COMMON}

  void main() {
    vec3 normPos = position.xyz;
    vec3 worldPos = normPos * uCubeHalf;
    // 1 for particles resting on a calm nodal surface, lower for ones still in flight
    float settled = 1.0;

    if (uFreqActive > 0.5) {
      vec2 field = evaluateCubeField3D(normPos);
      float rawWave = field.x;
      float nodalGlow = exp(-field.y * 11.0);
      settled = mix(0.22, 1.0, exp(-field.y * 7.0));
      vec3 q = mapToShape(normPos);

      // Subtle 3D acoustic breathing displacement
      vec3 radialDir = length(normPos) > 0.001 ? normalize(normPos) : vec3(0.0, 0.0, 1.0);
      worldPos = (normPos + radialDir * (rawWave * uMaxHeight * 0.1)) * uCubeHalf;

      float contourGlow = 0.0;
      if (uContoursOn > 0.5) {
        float iso = abs(sin(rawWave * PI * 4.0));
        if (iso > 0.90) contourGlow = (iso - 0.90) * 10.0;
      }

      // Color by layer so each nodal shell reads as its own color:
      // radial shells for sphere & torus, rings for the cylinder, height bands otherwise
      float layer = (uShape == 1 || uShape == 5) ? q.z : (uShape == 2 ? q.y : q.z);
      float t = clamp(0.5 + 0.44 * layer + 0.16 * rawWave, 0.0, 1.0);
      vColor = computeTopoColor(t, nodalGlow * 0.12, contourGlow);
    } else {
      // Weightless idle float tint
      float holoMix = 0.35 + 0.35 * (normPos.z * 0.5 + 0.5);
      vColor = mix(uBaseColor, vec3(0.15, 0.92, 1.0), holoMix);
    }

    vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // Depth cue: particles behind the center fade and shrink, so front layers stay readable
    float centerDepth = -(modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0)).z;
    float rel = (-mvPosition.z - centerDepth) / (uCubeHalf * 1.1);
    float back = smoothstep(-0.9, 0.9, rel);
    vFade = mix(1.0, 0.36, back) * settled;

    float depthScale = clamp(1.95 / max(0.65, -mvPosition.z), 0.65, 2.2);
    gl_PointSize = uPointSize * uDpr * depthScale * mix(1.12, 0.78, back);
  }
`

const GPU_ZEROG_PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  uniform float uAudioGlow;
  varying vec3 vColor;
  varying float vFade;

  void main() {
    vec2 uv = gl_PointCoord * 2.0 - 1.0;
    float rSq = dot(uv, uv);
    if (rSq > 1.0) discard;
    float alpha = exp(-rSq * 3.2) * (1.0 - rSq * 0.85);
    gl_FragColor = vec4(vColor * (0.7 + 0.3 * vFade) * (1.0 + uAudioGlow), alpha * uOpacity * vFade);
  }
`

// Vertex Shader for 96,000-Particle GPU Volumetric Hologram Wave Cloud inside the Cube
const GPU_CUBE_CLOUD_VERTEX_SHADER = /* glsl */ `
  uniform float uCubeHalf;
  uniform float uPointSize;
  uniform float uDpr;
  varying vec3 vColor;
  varying float vCloudMask;

  ${GLSL_WAVE_COMMON}

  void main() {
    vec3 normPos = position.xyz;
    vec2 field = evaluateCubeField3D(normPos);
    float rawWave = field.x;
    float nodalIntensity = field.y;

    // Emphasize 3D nodal membranes and active wave crests so interior stays airy & holographic
    float nodalShell = exp(-nodalIntensity * 9.5);
    float waveCrest = smoothstep(0.22, 0.85, abs(rawWave));

    float contourGlow = 0.0;
    if (uContoursOn > 0.5) {
      float iso = abs(sin(rawWave * PI * 4.5));
      if (iso > 0.92) {
        contourGlow = (iso - 0.92) * 12.5;
      }
    }

    vCloudMask = clamp(nodalShell * 0.82 + waveCrest * 0.45 + contourGlow * 0.65, 0.06, 1.0);
    float normZ = clamp((rawWave + 1.0) * 0.5, 0.0, 1.0);
    vColor = computeTopoColor(normZ, nodalShell, contourGlow);

    vec3 worldPos = normPos * uCubeHalf;
    vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    float depthScale = clamp(1.85 / max(0.7, -mvPosition.z), 0.6, 1.9);
    gl_PointSize = uPointSize * uDpr * depthScale * (0.72 + 0.45 * nodalShell);
  }
`

const GPU_PARTICLE_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  uniform float uAudioGlow;
  varying vec3 vColor;

  void main() {
    vec2 uv = gl_PointCoord * 2.0 - 1.0;
    float rSq = dot(uv, uv);
    if (rSq > 1.0) discard;
    float alpha = exp(-rSq * 2.8) * (1.0 - rSq * 0.85);
    gl_FragColor = vec4(vColor * (1.0 + uAudioGlow), alpha * uOpacity);
  }
`

const GPU_CUBE_CLOUD_FRAGMENT_SHADER = /* glsl */ `
  uniform float uOpacity;
  uniform float uAudioGlow;
  varying vec3 vColor;
  varying float vCloudMask;

  void main() {
    vec2 uv = gl_PointCoord * 2.0 - 1.0;
    float rSq = dot(uv, uv);
    if (rSq > 1.0) discard;
    float alpha = exp(-rSq * 3.1) * (1.0 - rSq * 0.85);
    gl_FragColor = vec4(vColor * (1.0 + uAudioGlow), alpha * uOpacity * vCloudMask);
  }
`

// Static, Sleek, Seamless Hologram Structural Frame Shader (Zero pulsating, single-surface manifold)
const HOLO_FRAME_VERTEX_SHADER = /* glsl */ `
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`

const HOLO_FRAME_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float fresnel = pow(1.0 - abs(dot(normalize(vViewNormal), normalize(vViewDir))), 1.7);

    vec3 glassCore = vec3(0.04, 0.20, 0.30);
    vec3 holoRim = vec3(0.18, 0.92, 1.0);
    vec3 col = mix(glassCore, holoRim, clamp(0.28 + 0.72 * fresnel, 0.0, 1.0));

    float alpha = clamp(0.30 + 0.34 * fresnel, 0.0, 0.68);
    gl_FragColor = vec4(col, alpha);
  }
`

// Static, Ultra-Light Holographic Containment Glass Walls Shader (Zero pulsating)
const HOLO_GLASS_VERTEX_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vLocalPos = position;
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    vViewNormal = normalize(normalMatrix * normal);
    vViewDir = normalize(-mvPos.xyz);
    gl_Position = projectionMatrix * mvPos;
  }
`

const HOLO_GLASS_FRAGMENT_SHADER = /* glsl */ `
  uniform float uCubeHalf;

  varying vec3 vLocalPos;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    vec3 normP = clamp(vLocalPos / max(0.01, uCubeHalf), -1.0, 1.0);
    float fresnel = pow(1.0 - abs(dot(normalize(vViewNormal), normalize(vViewDir))), 2.6);

    vec3 absP = abs(normP);
    vec2 faceUV = absP.x > 0.985 ? normP.yz : (absP.y > 0.985 ? normP.xz : normP.xy);
    float edgeFade = smoothstep(0.88, 1.0, max(abs(faceUV.x), abs(faceUV.y)));

    vec3 holoTint = vec3(0.08, 0.82, 0.98);
    float alpha = 0.008 + 0.036 * fresnel + 0.022 * edgeFade;

    gl_FragColor = vec4(holoTint, alpha);
  }
`

// Ultra-light Fresnel glass shell for the curved / slanted Zero-G containers
const HOLO_SHELL_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vLocalPos;
  varying vec3 vViewNormal;
  varying vec3 vViewDir;

  void main() {
    float fresnel = pow(1.0 - abs(dot(normalize(vViewNormal), normalize(vViewDir))), 2.4);
    vec3 holoTint = vec3(0.08, 0.82, 0.98);
    gl_FragColor = vec4(holoTint, 0.006 + 0.05 * fresnel);
  }
`

function waveModeToInt(mode: WavePropagationMode): number {
  if (mode === 'static') return 4
  if (mode === 'standing') return 1
  if (mode === 'directional') return 2
  if (mode === 'interference') return 3
  return 0
}


/**
 * Builds a sleek, non-pulsating, 100% seamless single-manifold 3D Hologram Cube Frame:
 * - Watertight 20-voxel hollow cube manifold (zero internal joint caps, flush 90° corners, slim 0.0085 profile)
 * - Depth pre-pass + EqualDepth surface pass so transparent corners never ghost or double-overlap
 * - Clean continuous outer & inner hairline edges + subtle static Fresnel containment glass
 */
/**
 * Hologram frame for a non-cube Zero-G container: a faint Fresnel glass shell plus
 * glowing edge lines (great circles, rims, ridges). World units = normalized * CUBE_HALF.
 */
function buildShapeFrame(shape: Exclude<ZeroGShape, 'cube'>): { group: THREE.Group; dispose: () => void } {
  const group = new THREE.Group()
  const W = CUBE_HALF
  const d = SHAPE_DIMS
  const disposables: Array<{ dispose: () => void }> = []
  const lineVerts: number[] = []

  const circle = (
    cx: number, cy: number, cz: number,
    ax: [number, number, number], bx: [number, number, number],
    radius: number, segments = 96
  ) => {
    for (let i = 0; i < segments; i++) {
      const t0 = (i / segments) * Math.PI * 2
      const t1 = ((i + 1) / segments) * Math.PI * 2
      const c0 = Math.cos(t0) * radius, s0 = Math.sin(t0) * radius
      const c1 = Math.cos(t1) * radius, s1 = Math.sin(t1) * radius
      lineVerts.push(
        cx + ax[0] * c0 + bx[0] * s0, cy + ax[1] * c0 + bx[1] * s0, cz + ax[2] * c0 + bx[2] * s0,
        cx + ax[0] * c1 + bx[0] * s1, cy + ax[1] * c1 + bx[1] * s1, cz + ax[2] * c1 + bx[2] * s1
      )
    }
  }
  const X: [number, number, number] = [1, 0, 0]
  const Y: [number, number, number] = [0, 1, 0]
  const Z: [number, number, number] = [0, 0, 1]

  let glassGeo: THREE.BufferGeometry
  switch (shape) {
    case 'sphere': {
      const R = d.sphereR * W
      glassGeo = new THREE.SphereGeometry(R, 64, 40)
      circle(0, 0, 0, X, Y, R) // equator
      for (const lat of [-0.55, 0.55]) circle(0, 0, R * lat, X, Y, R * Math.sqrt(1 - lat * lat))
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI
        circle(0, 0, 0, [Math.cos(a), Math.sin(a), 0], Z, R) // meridians
      }
      break
    }
    case 'cylinder': {
      const R = d.cylR * W
      const H = d.cylH * W
      glassGeo = new THREE.CylinderGeometry(R, R, H * 2, 72, 1, false)
      glassGeo.rotateX(Math.PI / 2)
      circle(0, 0, H, X, Y, R)
      circle(0, 0, -H, X, Y, R)
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2
        lineVerts.push(Math.cos(a) * R, Math.sin(a) * R, -H, Math.cos(a) * R, Math.sin(a) * R, H)
      }
      break
    }
    case 'pyramid': {
      const z0 = d.pyrZ0 * W
      const z1 = d.pyrZ1 * W
      const b = W
      const base: Array<[number, number]> = [[-b, -b], [b, -b], [b, b], [-b, b]]
      const verts: number[] = []
      for (let k = 0; k < 4; k++) {
        const [x0, y0] = base[k]
        const [x1, y1] = base[(k + 1) % 4]
        lineVerts.push(x0, y0, z0, x1, y1, z0) // base edge
        lineVerts.push(x0, y0, z0, 0, 0, z1) // ridge to apex
        verts.push(x0, y0, z0, x1, y1, z0, 0, 0, z1) // side face
      }
      verts.push(-b, -b, z0, b, b, z0, b, -b, z0, -b, -b, z0, -b, b, z0, b, b, z0) // base
      glassGeo = new THREE.BufferGeometry()
      glassGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3))
      glassGeo.computeVertexNormals()
      break
    }
    case 'diamond': {
      const S = d.diaS * W
      glassGeo = new THREE.OctahedronGeometry(S, 0)
      const tips: Array<[number, number, number]> = [[S, 0, 0], [0, S, 0], [-S, 0, 0], [0, -S, 0]]
      for (let k = 0; k < 4; k++) {
        const a = tips[k]
        const b = tips[(k + 1) % 4]
        lineVerts.push(...a, ...b) // girdle
        lineVerts.push(...a, 0, 0, S, ...a, 0, 0, -S) // crown & pavilion ridges
      }
      break
    }
    case 'torus': {
      const R = d.torR * W
      const A = d.torA * W
      glassGeo = new THREE.TorusGeometry(R, A, 40, 128)
      circle(0, 0, 0, X, Y, R + A, 160) // outer rim
      circle(0, 0, 0, X, Y, R - A, 120) // inner rim
      circle(0, 0, A, X, Y, R, 140) // top ridge
      circle(0, 0, -A, X, Y, R, 140) // bottom ridge
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2
        const dir: [number, number, number] = [Math.cos(a), Math.sin(a), 0]
        circle(dir[0] * R, dir[1] * R, 0, dir, Z, A, 48) // tube rings
      }
      break
    }
  }

  const glassMat = new THREE.ShaderMaterial({
    vertexShader: HOLO_GLASS_VERTEX_SHADER,
    fragmentShader: HOLO_SHELL_FRAGMENT_SHADER,
    transparent: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const glassMesh = new THREE.Mesh(glassGeo, glassMat)
  glassMesh.renderOrder = 1
  group.add(glassMesh)

  const lineGeo = new THREE.BufferGeometry()
  lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineVerts, 3))
  const lineMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(0.28, 0.94, 1.0),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  })
  const lines = new THREE.LineSegments(lineGeo, lineMat)
  lines.renderOrder = 6
  group.add(lines)

  disposables.push(glassGeo, glassMat, lineGeo, lineMat)
  return {
    group,
    dispose: () => {
      for (const item of disposables) item.dispose()
    },
  }
}

function buildHologramCubeAssembly(): {
  group: THREE.Group
  frameGroup: THREE.Group
  axesInnerGroup: THREE.Group
  dispose: () => void
} {
  const group = new THREE.Group()
  const frameGroup = new THREE.Group()
  group.add(frameGroup)

  const B = CUBE_HALF + 0.0065 // Outer flush cube extent
  const A = CUBE_HALF          // Inner flush window extent (slim 0.0065 seamless frame!)
  const bounds = [-B, -A, A, B]

  const disposables: Array<{ dispose: () => void }> = []

  // Occupancy of a 3x3x3 hollow cube frame: solid on the 12 edges + 8 corners, open in center & 6 windows
  const isSolid = (ix: number, iy: number, iz: number): boolean => {
    if (ix < 0 || ix > 2 || iy < 0 || iy > 2 || iz < 0 || iz > 2) return false
    const boundaryCount = (ix !== 1 ? 1 : 0) + (iy !== 1 ? 1 : 0) + (iz !== 1 ? 1 : 0)
    return boundaryCount >= 2
  }

  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []

  const emitQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    nx: number,
    ny: number,
    nz: number
  ) => {
    const base = positions.length / 3
    positions.push(
      p0[0], p0[1], p0[2],
      p1[0], p1[1], p1[2],
      p2[0], p2[1], p2[2],
      p3[0], p3[1], p3[2]
    )
    normals.push(nx, ny, nz, nx, ny, nz, nx, ny, nz, nx, ny, nz)
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3)
  }

  // Emit ONLY exterior manifold faces (shared corner-to-rail faces are omitted for 100% seamless corners!)
  for (let ix = 0; ix < 3; ix++) {
    for (let iy = 0; iy < 3; iy++) {
      for (let iz = 0; iz < 3; iz++) {
        if (!isSolid(ix, iy, iz)) continue
        const x0 = bounds[ix], x1 = bounds[ix + 1]
        const y0 = bounds[iy], y1 = bounds[iy + 1]
        const z0 = bounds[iz], z1 = bounds[iz + 1]

        if (!isSolid(ix + 1, iy, iz)) {
          emitQuad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], 1, 0, 0)
        }
        if (!isSolid(ix - 1, iy, iz)) {
          emitQuad([x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], -1, 0, 0)
        }
        if (!isSolid(ix, iy + 1, iz)) {
          emitQuad([x1, y1, z0], [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], 0, 1, 0)
        }
        if (!isSolid(ix, iy - 1, iz)) {
          emitQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], 0, -1, 0)
        }
        if (!isSolid(ix, iy, iz + 1)) {
          emitQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], 0, 0, 1)
        }
        if (!isSolid(ix, iy, iz - 1)) {
          emitQuad([x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], 0, 0, -1)
        }
      }
    }
  }

  const manifoldFrameGeo = new THREE.BufferGeometry()
  manifoldFrameGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  manifoldFrameGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  manifoldFrameGeo.setIndex(indices)
  disposables.push(manifoldFrameGeo)

  // Pass 1: Depth-only pre-pass so back-faces of the translucent frame never overlap or show through corners
  const frameDepthMat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: true,
    side: THREE.FrontSide,
  })
  disposables.push(frameDepthMat)
  const frameDepthMesh = new THREE.Mesh(manifoldFrameGeo, frameDepthMat)
  frameDepthMesh.renderOrder = 4
  frameGroup.add(frameDepthMesh)

  // Pass 2: Equal-depth translucent hologram surface pass (completely seamless single-layer translucency)
  const frameMat = new THREE.ShaderMaterial({
    vertexShader: HOLO_FRAME_VERTEX_SHADER,
    fragmentShader: HOLO_FRAME_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    depthFunc: THREE.EqualDepth,
    side: THREE.FrontSide,
  })
  disposables.push(frameMat)
  const frameColorMesh = new THREE.Mesh(manifoldFrameGeo, frameMat)
  frameColorMesh.renderOrder = 5
  frameGroup.add(frameColorMesh)

  // Clean, continuous hairline wireframe along the 12 outer edges & 6 inner window borders (zero protrusions)
  const lineVerts: number[] = []
  const lineCols: number[] = []
  const pushSeg = (
    x1: number, y1: number, z1: number,
    x2: number, y2: number, z2: number,
    r: number, g: number, b: number
  ) => {
    lineVerts.push(x1, y1, z1, x2, y2, z2)
    lineCols.push(r, g, b, r, g, b)
  }

  const signs = [-1, 1]
  // 12 Seamless Outer Cube Edges meeting at exact vertices (+/-B, +/-B, +/-B)
  const E = B + 0.0003
  for (const s1 of signs) {
    for (const s2 of signs) {
      pushSeg(-E, s1 * E, s2 * E, E, s1 * E, s2 * E, 0.28, 0.94, 1.0)
      pushSeg(s1 * E, -E, s2 * E, s1 * E, E, s2 * E, 0.28, 0.94, 1.0)
      pushSeg(s1 * E, s2 * E, -E, s1 * E, s2 * E, E, 0.28, 0.94, 1.0)
    }
  }

  const edgeLineGeo = new THREE.BufferGeometry()
  edgeLineGeo.setAttribute('position', new THREE.Float32BufferAttribute(lineVerts, 3))
  edgeLineGeo.setAttribute('color', new THREE.Float32BufferAttribute(lineCols, 3))
  const edgeLineMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  })
  disposables.push(edgeLineGeo, edgeLineMat)
  const edgeLines = new THREE.LineSegments(edgeLineGeo, edgeLineMat)
  edgeLines.renderOrder = 6
  frameGroup.add(edgeLines)

  // 6 Static, Ultra-Subtle Holographic Containment Glass Walls
  const glassSize = A * 2.0
  const glassGeo = new THREE.BoxGeometry(glassSize, glassSize, glassSize)
  const glassMat = new THREE.ShaderMaterial({
    vertexShader: HOLO_GLASS_VERTEX_SHADER,
    fragmentShader: HOLO_GLASS_FRAGMENT_SHADER,
    uniforms: {
      uCubeHalf: { value: A },
    },
    transparent: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  disposables.push(glassGeo, glassMat)
  const glassMesh = new THREE.Mesh(glassGeo, glassMat)
  glassMesh.renderOrder = 1
  frameGroup.add(glassMesh)

  // Internal 3D Zero-G XYZ Origin Crosshair Axes (toggled by '3D Axes')
  const axesInnerGroup = new THREE.Group()
  const innerAxisPos = new Float32Array([
    -A * 0.96, 0, 0, A * 0.96, 0, 0,
    0, -A * 0.96, 0, 0, A * 0.96, 0,
    0, 0, -A * 0.96, 0, 0, A * 0.96,
  ])
  const innerAxisCol = new Float32Array([
    0.0, 0.95, 1.0, 0.0, 0.95, 1.0,
    0.66, 0.33, 0.97, 0.66, 0.33, 0.97,
    0.98, 0.75, 0.14, 0.98, 0.75, 0.14,
  ])
  const innerAxisGeo = new THREE.BufferGeometry()
  innerAxisGeo.setAttribute('position', new THREE.BufferAttribute(innerAxisPos, 3))
  innerAxisGeo.setAttribute('color', new THREE.BufferAttribute(innerAxisCol, 3))
  const innerAxisMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  disposables.push(innerAxisGeo, innerAxisMat)
  axesInnerGroup.add(new THREE.LineSegments(innerAxisGeo, innerAxisMat))
  group.add(axesInnerGroup)

  return {
    group,
    frameGroup,
    axesInnerGroup,
    dispose: () => {
      for (const d of disposables) d.dispose()
    },
  }
}

export const CymaticsPlate = ({
  n,
  m,
  l = 2.5,
  autoL = true,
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
  viewMode = '3d-hybrid',
  waveMode = 'traveling',
  waveAmplitude = 1.0,
  waveSpeed = 1.0,
  topoPalette = 'spectrum',
  show3DSurface = true,
  show3DWireframe = true,
  show3DContours = true,
  showHoloFrame = true,
  zeroGShape = 'cube',
  zeroGSwirl = false,
  cameraPreset = 'iso',
  cameraPresetTrigger = 0,
  onProbePointChange,
  onCanvasReady
}: Props) => {
  const effectiveL = autoL ? computeAutoModeL(n, m, frequency) : l

  const containerRef = useRef<HTMLDivElement>(null)
  const engineRef = useRef(new ChladniEngine(n, m, effectiveL))
  const freqRef = useRef(frequency)
  const baseColorRef = useRef(new THREE.Color(particleColor))
  const particlesRef = useRef<THREE.Points | null>(null)
  const geometryRef = useRef<THREE.BufferGeometry | null>(null)
  const zeroGGeometryRef = useRef<THREE.BufferGeometry | null>(null)
  const zeroGVelRef = useRef<Float32Array | null>(null)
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
  const prevModesRef = useRef({ n, m, l: effectiveL })

  // 3D Particle Wave & Zero-G Cube state refs
  const viewModeRef = useRef<VisualizerViewMode>(viewMode)
  const prevViewModeRef = useRef<VisualizerViewMode>(viewMode)
  const waveModeRef = useRef<WavePropagationMode>(waveMode)
  const waveAmplitudeRef = useRef<number>(waveAmplitude)
  const waveSpeedRef = useRef<number>(waveSpeed)
  const topoPaletteRef = useRef<TopoColorPalette>(topoPalette)
  const show3DSurfaceRef = useRef<boolean>(show3DSurface)
  const show3DWireframeRef = useRef<boolean>(show3DWireframe)
  const show3DContoursRef = useRef<boolean>(show3DContours)
  const showHoloFrameRef = useRef<boolean>(showHoloFrame)
  const zeroGShapeRef = useRef<ZeroGShape>(zeroGShape)
  const zeroGShapeAppliedRef = useRef<ZeroGShape | null>(null)
  const zeroGSwirlRef = useRef<boolean>(zeroGSwirl)
  const wavePhaseRef = useRef<number>(0)
  const autoRotateTimeRef = useRef<number>(0)
  // 0 -> 1 fade-in progress after a view switch (drives the crossfade + camera ease-in)
  const viewFadeRef = useRef<number>(0)
  const onProbePointChangeRef = useRef(onProbePointChange)

  useEffect(() => {
    onProbePointChangeRef.current = onProbePointChange
  }, [onProbePointChange])

  // 3D Orbit Camera Spherical Coordinates (supports full unrestricted 360° all-angle orbit in Zero-G Cube)
  const aspectRef = useRef<number>(1.0)
  const camOrbitRef = useRef({
    azimuth: -0.68,
    polar: 0.98,
    distance: viewMode === 'zero-g-cube' ? 2.52 : 1.74,
    targetAzimuth: -0.68,
    targetPolar: 0.98,
    targetDistance: viewMode === 'zero-g-cube' ? 2.52 : 1.74,
    isDragging: false,
    lastPointerX: 0,
    lastPointerY: 0,
  })

  // Active 3D Pointer Probe in normalized coordinates [-1, 1]
  const probeCoordsRef = useRef<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  })

  useEffect(() => {
    isPlayingRef.current = isPlaying
  }, [isPlaying])

  useEffect(() => {
    const wasCube = prevViewModeRef.current === 'zero-g-cube'
    const isNowCube = viewMode === 'zero-g-cube'
    if (viewModeRef.current !== viewMode) {
      viewFadeRef.current = 0
      // Start slightly pulled back so the new view glides into frame
      camOrbitRef.current.distance *= 1.18
    }
    viewModeRef.current = viewMode
    prevViewModeRef.current = viewMode

    const orbit = camOrbitRef.current
    if (isNowCube && !wasCube) {
      // Frame the full 3D Hologram Cube cleanly with all 8 corners inside the viewport
      if (orbit.targetDistance < 2.35) {
        orbit.targetDistance = 2.52
      }
      transitionBoost.current = 0.85
    } else if (!isNowCube && wasCube) {
      // Normalize polar back into upper hemisphere [0.12, 1.46] when returning to flat 3D plate
      const wrappedPolar = ((orbit.targetPolar % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)
      const upperPolar = wrappedPolar > Math.PI ? Math.PI * 2 - wrappedPolar : wrappedPolar
      orbit.targetPolar = Math.max(0.14, Math.min(1.44, upperPolar > 1.48 ? 0.96 : upperPolar))
      orbit.polar = orbit.targetPolar
      if (orbit.targetDistance > 2.05) {
        orbit.targetDistance = 1.74
      }
    }
  }, [viewMode])

  useEffect(() => {
    waveModeRef.current = waveMode
  }, [waveMode])

  useEffect(() => {
    waveAmplitudeRef.current = waveAmplitude
  }, [waveAmplitude])

  useEffect(() => {
    waveSpeedRef.current = waveSpeed
  }, [waveSpeed])

  useEffect(() => {
    topoPaletteRef.current = topoPalette
  }, [topoPalette])

  useEffect(() => {
    show3DSurfaceRef.current = show3DSurface
  }, [show3DSurface])

  useEffect(() => {
    show3DWireframeRef.current = show3DWireframe
  }, [show3DWireframe])

  useEffect(() => {
    show3DContoursRef.current = show3DContours
  }, [show3DContours])

  useEffect(() => {
    showHoloFrameRef.current = showHoloFrame
  }, [showHoloFrame])

  useEffect(() => {
    zeroGShapeRef.current = zeroGShape
  }, [zeroGShape])

  useEffect(() => {
    zeroGSwirlRef.current = zeroGSwirl
  }, [zeroGSwirl])

  // Apply Camera Angle Presets (adapts framing distance for Zero-G Cube vs 3D Plate)
  useEffect(() => {
    const orbit = camOrbitRef.current
    const isCube = viewModeRef.current === 'zero-g-cube'
    const distScale = isCube ? 1.45 : 1.0

    if (cameraPreset === 'iso') {
      orbit.targetAzimuth = -0.68
      orbit.targetPolar = 0.98
      orbit.targetDistance = 1.74 * distScale
    } else if (cameraPreset === 'side') {
      orbit.targetAzimuth = 0.0
      orbit.targetPolar = isCube ? Math.PI * 0.5 : 1.36
      orbit.targetDistance = 1.70 * distScale
    } else if (cameraPreset === 'top') {
      orbit.targetAzimuth = 0.0
      orbit.targetPolar = isCube ? 0.04 : 0.16
      orbit.targetDistance = 1.82 * distScale
    } else if (cameraPreset === 'front') {
      orbit.targetAzimuth = -0.35
      orbit.targetPolar = 1.14
      orbit.targetDistance = 1.68 * distScale
    } else if (cameraPreset === 'bottom') {
      orbit.targetAzimuth = -0.62
      orbit.targetPolar = isCube ? 2.28 : 1.44
      orbit.targetDistance = 1.76 * distScale
    }
  }, [cameraPreset, cameraPresetTrigger])

  useEffect(() => {
    isColorCyclingRef.current = isColorCycling
    if (!isColorCycling) {
      baseColorRef.current.set(particleColor)
    } else {
      const hsl = { h: 0, s: 0, l: 0 }
      baseColorRef.current.getHSL(hsl)
      hueRef.current = hsl.h
    }
  }, [isColorCycling, particleColor])

  useEffect(() => {
    colorCycleSpeedRef.current = colorCycleSpeed
  }, [colorCycleSpeed])

  // Keep 2D & 3D (N, M, L) harmonic modes in sync
  useEffect(() => {
    engineRef.current.setModes(n, m, effectiveL)
    if (
      prevModesRef.current.n !== n ||
      prevModesRef.current.m !== m ||
      prevModesRef.current.l !== effectiveL
    ) {
      prevModesRef.current = { n, m, l: effectiveL }
      transitionBoost.current = 1.0
    }
  }, [n, m, effectiveL])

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

  // Manual Reset / Scatter Trigger (scatters both 2D plate sand & 3D Zero-G Cube particles)
  useEffect(() => {
    if (!manualPulseTrigger || manualPulseTrigger <= 0) return

    if (geometryRef.current) {
      const positions = geometryRef.current.attributes.position.array as Float32Array
      const isCircle = plateShapeRef.current === 'circle'
      for (let i = 0; i < particleCount; i++) {
        if (isCircle) {
          const angle = Math.random() * Math.PI * 2
          const rad = Math.sqrt(Math.random()) * 0.92
          positions[i * 2] = Math.cos(angle) * rad
          positions[i * 2 + 1] = Math.sin(angle) * rad
        } else {
          positions[i * 2] = (Math.random() - 0.5) * 2
          positions[i * 2 + 1] = (Math.random() - 0.5) * 2
        }
      }
      geometryRef.current.attributes.position.needsUpdate = true
    }

    if (zeroGGeometryRef.current && zeroGVelRef.current) {
      const pos3D = zeroGGeometryRef.current.attributes.position.array as Float32Array
      const vel3D = zeroGVelRef.current
      const scratch = new Float64Array(12)
      for (let i = 0; i < particleCount; i++) {
        const idx = i * 3
        sampleInsideShape(zeroGShapeRef.current, pos3D, idx, scratch)
        vel3D[idx] = (Math.random() - 0.5) * 0.025
        vel3D[idx + 1] = (Math.random() - 0.5) * 0.025
        vel3D[idx + 2] = (Math.random() - 0.5) * 0.025
      }
      zeroGGeometryRef.current.attributes.position.needsUpdate = true
      transitionBoost.current = 1.0
    }
  }, [manualPulseTrigger, particleCount])

  useEffect(() => {
    if (!containerRef.current) return

    const container = containerRef.current
    const rect = container.getBoundingClientRect()
    const width = Math.max(10, Math.floor(rect.width || 500))
    const height = Math.max(10, Math.floor(rect.height || 500))
    const dpr = Math.min(window.devicePixelRatio || 1, 2)

    // Scene setup — frameless, transparent background matching #050505 stage
    const scene = new THREE.Scene()

    // 2D Orthographic Camera
    const orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100)
    orthoCamera.position.z = 10

    // 3D Perspective Camera
    const perspCamera = new THREE.PerspectiveCamera(45, width / height, 0.05, 100)

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    })
    renderer.setPixelRatio(dpr)
    // Opaque #050505 clear (matches the stage) so the bloom pass composites cleanly
    // The custom shaders already output display-ready colors. Without this, the bloom pass's final
    // copy to screen would sRGB-encode everything (washed-out particles, grey #262626 background).
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    renderer.setClearColor(new THREE.Color().setRGB(5 / 255, 5 / 255, 5 / 255, THREE.LinearSRGBColorSpace), 1)
    renderer.setSize(width, height, false)
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'

    while (container.firstChild) {
      container.removeChild(container.firstChild)
    }
    container.appendChild(renderer.domElement)
    onCanvasReady?.(renderer.domElement)

    // Post-processing: soft HDR bloom gives particles, nodal lines and the hologram frame a luminous glow
    const composer = new EffectComposer(renderer)
    composer.setPixelRatio(dpr)
    composer.setSize(width, height)
    const renderPass = new RenderPass(scene, perspCamera)
    composer.addPass(renderPass)
    const BLOOM_BASE_STRENGTH = 0.55
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), BLOOM_BASE_STRENGTH, 0, 0.72)
    // Favor the tight blur levels and drop the widest one, which otherwise washes a grey haze
    // across the whole stage (the dense additive wave cloud is bright everywhere).
    bloomPass.compositeMaterial.uniforms.bloomFactors.value = [1.0, 0.75, 0.4, 0.12, 0.0]
    // Bloom is the last pass, so it draws straight to the canvas. Skipping OutputPass keeps the
    // custom shaders' colors identical to the previous direct-render look.
    composer.addPass(bloomPass)

    // Smoothed live audio response (all values ~[0, 1])
    // Levels are adaptive: mastered music sits near the top of the analyser range, so we react to
    // movement relative to a running average/deviation rather than to absolute loudness.
    const audioState = {
      initialized: false,
      energy: 0,
      energyAvg: 0,
      energyDev: 0.03,
      bassAvg: 0,
      bassDev: 0.03,
      prevBass: 0,
      beat: 0,
      lastBeatTime: 0,
    }

    // Raycaster for 3D / 2D Mathematical Coordinate Probe
    const raycaster = new THREE.Raycaster()
    const ndcPointer = new THREE.Vector2()
    const mathPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)
    const intersectPt = new THREE.Vector3()

    const domElem = renderer.domElement
    const updateProbeFromEvent = (e: PointerEvent) => {
      const r = domElem.getBoundingClientRect()
      if (r.width <= 0 || r.height <= 0) return
      ndcPointer.x = ((e.clientX - r.left) / r.width) * 2 - 1
      ndcPointer.y = -((e.clientY - r.top) / r.height) * 2 + 1

      const activeCam = viewModeRef.current === '2d' ? orthoCamera : perspCamera
      raycaster.setFromCamera(ndcPointer, activeCam)
      if (raycaster.ray.intersectPlane(mathPlane, intersectPt)) {
        const scaleInv = viewModeRef.current === 'zero-g-cube' ? 1 / CUBE_HALF : 1
        const nx = intersectPt.x * scaleInv
        const ny = intersectPt.y * scaleInv
        if (Math.abs(nx) <= 1.05 && Math.abs(ny) <= 1.05) {
          probeCoordsRef.current.x = Math.max(-1, Math.min(1, nx))
          probeCoordsRef.current.y = Math.max(-1, Math.min(1, ny))
          probeCoordsRef.current.active = true
          return
        }
      }
      probeCoordsRef.current.active = false
      onProbePointChangeRef.current?.(null)
    }

    const handlePointerDown = (e: PointerEvent) => {
      if (viewModeRef.current === '2d') return
      camOrbitRef.current.isDragging = true
      camOrbitRef.current.lastPointerX = e.clientX
      camOrbitRef.current.lastPointerY = e.clientY
      domElem.style.cursor = 'grabbing'
      try {
        domElem.setPointerCapture(e.pointerId)
      } catch {}
    }

    const handlePointerMove = (e: PointerEvent) => {
      updateProbeFromEvent(e)
      const orbit = camOrbitRef.current
      if (!orbit.isDragging || viewModeRef.current === '2d') return
      const dx = e.clientX - orbit.lastPointerX
      const dy = e.clientY - orbit.lastPointerY
      orbit.lastPointerX = e.clientX
      orbit.lastPointerY = e.clientY

      if (viewModeRef.current === 'zero-g-cube') {
        // Full 360° all-angles rotation (top, underneath, sides, corners, continuous loops without gimbal lock!)
        const azSign = Math.sin(orbit.polar) >= 0 ? 1 : -1
        orbit.targetAzimuth -= azSign * dx * 0.0078
        orbit.targetPolar -= dy * 0.0072
      } else {
        orbit.targetAzimuth -= dx * 0.0075
        orbit.targetPolar = Math.max(0.08, Math.min(1.48, orbit.targetPolar - dy * 0.0065))
      }
    }

    const handlePointerUp = (e: PointerEvent) => {
      if (!camOrbitRef.current.isDragging) return
      camOrbitRef.current.isDragging = false
      domElem.style.cursor = viewModeRef.current === '2d' ? 'crosshair' : 'grab'
      try {
        if (domElem.hasPointerCapture(e.pointerId)) {
          domElem.releasePointerCapture(e.pointerId)
        }
      } catch {}
    }

    const handlePointerLeave = () => {
      probeCoordsRef.current.active = false
      onProbePointChangeRef.current?.(null)
    }

    const handleWheel = (e: WheelEvent) => {
      if (viewModeRef.current === '2d') return
      e.preventDefault()
      const orbit = camOrbitRef.current
      const minD = viewModeRef.current === 'zero-g-cube' ? 0.85 : 1.05
      const maxD = viewModeRef.current === 'zero-g-cube' ? 4.4 : 3.5
      orbit.targetDistance = Math.max(minD, Math.min(maxD, orbit.targetDistance + e.deltaY * 0.0018))
    }

    domElem.addEventListener('pointerdown', handlePointerDown)
    domElem.addEventListener('pointermove', handlePointerMove)
    domElem.addEventListener('pointerup', handlePointerUp)
    domElem.addEventListener('pointercancel', handlePointerUp)
    domElem.addEventListener('pointerleave', handlePointerLeave)
    domElem.addEventListener('wheel', handleWheel, { passive: false })

    // Shared GPU uniforms across Plate & Zero-G Hologram Cube shaders
    const sharedUniforms = {
      uN: { value: n },
      uM: { value: m },
      uL: { value: effectiveL },
      uPhase: { value: 0 },
      uKRadial: { value: 6.0 },
      uMaxHeight: { value: 0.27 },
      uWaveMode: { value: waveModeToInt(waveMode) },
      uStops: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector3()) },
      uBaseColor: { value: new THREE.Vector3(baseColorRef.current.r, baseColorRef.current.g, baseColorRef.current.b) },
      uContoursOn: { value: show3DContours ? 1.0 : 0.0 },
      uAudioGlow: { value: 0 },
      uShape: { value: shapeToInt(zeroGShapeRef.current) },
    }

    // =========================================================================
    // 1. 150,000-PARTICLE GPU VOLUMETRIC WAVE CLOUD FOR 3D PLATE
    // =========================================================================
    const waveGroup = new THREE.Group()
    scene.add(waveGroup)

    const waveCloudGeo = new THREE.BufferGeometry()
    const waveCloudSqPos = new Float32Array(GPU_WAVE_CLOUD_COUNT * 3)
    const waveCloudDiskPos = new Float32Array(GPU_WAVE_CLOUD_COUNT * 2)

    for (let i = 0; i < GPU_WAVE_CLOUD_COUNT; i++) {
      const hx = (halton(i + 1, 2) * 2.0 - 1.0) * 0.94
      const hy = (halton(i + 1, 3) * 2.0 - 1.0) * 0.94
      waveCloudSqPos[i * 3] = hx
      waveCloudSqPos[i * 3 + 1] = hy
      waveCloudSqPos[i * 3 + 2] = 0

      const r = Math.sqrt((i + 0.5) / GPU_WAVE_CLOUD_COUNT) * 0.94
      const theta = i * GOLDEN_ANGLE
      waveCloudDiskPos[i * 2] = r * Math.cos(theta)
      waveCloudDiskPos[i * 2 + 1] = r * Math.sin(theta)
    }

    waveCloudGeo.setAttribute('position', new THREE.BufferAttribute(waveCloudSqPos, 3))
    waveCloudGeo.setAttribute('aDiskPos', new THREE.BufferAttribute(waveCloudDiskPos, 2))

    const waveCloudMat = new THREE.ShaderMaterial({
      vertexShader: GPU_WAVE_CLOUD_VERTEX_SHADER,
      fragmentShader: GPU_PARTICLE_FRAGMENT_SHADER,
      uniforms: {
        ...sharedUniforms,
        uIsCircle: { value: plateShape === 'circle' ? 1.0 : 0.0 },
        uPointSize: { value: 2.15 },
        uDpr: { value: dpr },
        uOpacity: { value: 0.68 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })

    const waveCloudPoints = new THREE.Points(waveCloudGeo, waveCloudMat)
    waveCloudPoints.frustumCulled = false
    waveGroup.add(waveCloudPoints)

    // =========================================================================
    // 2. DESMOS-STYLE 3D MATHEMATICAL COORDINATE AXES & REFERENCE GRID (PLATE)
    // =========================================================================
    const axesGroup = new THREE.Group()
    const baseGridHelper = new THREE.GridHelper(1.88, 10, 0x00f3ff, 0x1e293b)
    baseGridHelper.rotation.x = Math.PI / 2
    baseGridHelper.position.z = -0.32
    const gridMat = baseGridHelper.material as THREE.Material
    gridMat.transparent = true
    gridMat.opacity = 0.22
    axesGroup.add(baseGridHelper)

    const axisLinePositions = new Float32Array([
      -1.02, 0, 0, 1.02, 0, 0,
      0, -1.02, 0, 0, 1.02, 0,
      0, 0, -0.38, 0, 0, 0.38,
    ])
    const axisLineColors = new Float32Array([
      0.0, 0.95, 1.0, 0.0, 0.95, 1.0,
      0.66, 0.33, 0.97, 0.66, 0.33, 0.97,
      0.98, 0.75, 0.14, 0.98, 0.75, 0.14,
    ])
    const axisGeo = new THREE.BufferGeometry()
    axisGeo.setAttribute('position', new THREE.BufferAttribute(axisLinePositions, 3))
    axisGeo.setAttribute('color', new THREE.BufferAttribute(axisLineColors, 3))
    const axisMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.48,
    })
    const axisLines = new THREE.LineSegments(axisGeo, axisMat)
    axesGroup.add(axisLines)
    waveGroup.add(axesGroup)

    // 3D Interactive Probe Crosshair Marker
    const probeGeo = new THREE.BufferGeometry()
    const probeLineArr = new Float32Array(18)
    probeGeo.setAttribute('position', new THREE.BufferAttribute(probeLineArr, 3))
    const probeLineMat = new THREE.LineBasicMaterial({
      color: 0x00f3ff,
      transparent: true,
      opacity: 0.85,
    })
    const probeLines = new THREE.LineSegments(probeGeo, probeLineMat)
    probeLines.visible = false
    scene.add(probeLines)

    // =========================================================================
    // 3. CYMATICS SAND PARTICLES FOR 2D & 3D PLATE
    // =========================================================================
    const geometry = new THREE.BufferGeometry()
    const posArray = new Float32Array(particleCount * 2)
    const velArray = new Float32Array(particleCount * 2)

    for (let i = 0; i < particleCount; i++) {
      posArray[i * 2] = (Math.random() - 0.5) * 1.8
      posArray[i * 2 + 1] = (Math.random() - 0.5) * 1.8
    }
    const posAttr = new THREE.BufferAttribute(posArray, 2)
    posAttr.setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('position', posAttr)
    // Explicit 3D bounding sphere avoids NaN radius warning on 2-component XY buffer attribute
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 2.0)
    geometryRef.current = geometry

    const sandShaderMat = new THREE.ShaderMaterial({
      vertexShader: GPU_SAND_VERTEX_SHADER,
      fragmentShader: GPU_PARTICLE_FRAGMENT_SHADER,
      uniforms: {
        ...sharedUniforms,
        uIs3D: { value: viewMode !== '2d' ? 1.0 : 0.0 },
        uPointSize: { value: 2.25 },
        uDpr: { value: dpr },
        uOpacity: { value: frequency === 0 ? 0.0 : 0.86 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })

    const particles = new THREE.Points(geometry, sandShaderMat)
    particles.frustumCulled = false
    particles.visible = frequency > 0 && viewModeRef.current !== '3d-map' && viewModeRef.current !== 'zero-g-cube'
    particles.rotation.z = 0
    particlesRef.current = particles
    scene.add(particles)

    // =========================================================================
    // 4. ZERO-GRAVITY HOLOGRAM CUBE ENCLOSURE + 3D LEVITATING CYMATICS PARTICLES
    // =========================================================================
    const holoCube = buildHologramCubeAssembly()
    holoCube.group.visible = viewModeRef.current === 'zero-g-cube'
    scene.add(holoCube.group)

    // 4A. GPU 3D Volumetric Hologram Mist Cloud inside the Cube (96,000 static 3D Halton points)
    const cubeCloudGeo = new THREE.BufferGeometry()
    const cubeCloudPos = new Float32Array(GPU_CUBE_CLOUD_COUNT * 3)
    for (let i = 0; i < GPU_CUBE_CLOUD_COUNT; i++) {
      cubeCloudPos[i * 3] = (halton(i + 1, 2) * 2.0 - 1.0) * 0.95
      cubeCloudPos[i * 3 + 1] = (halton(i + 1, 3) * 2.0 - 1.0) * 0.95
      cubeCloudPos[i * 3 + 2] = (halton(i + 1, 5) * 2.0 - 1.0) * 0.95
    }
    cubeCloudGeo.setAttribute('position', new THREE.BufferAttribute(cubeCloudPos, 3))

    const cubeCloudMat = new THREE.ShaderMaterial({
      vertexShader: GPU_CUBE_CLOUD_VERTEX_SHADER,
      fragmentShader: GPU_CUBE_CLOUD_FRAGMENT_SHADER,
      uniforms: {
        ...sharedUniforms,
        uCubeHalf: { value: CUBE_HALF },
        uPointSize: { value: 1.85 },
        uDpr: { value: dpr },
        uOpacity: { value: 0.26 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const cubeCloudPoints = new THREE.Points(cubeCloudGeo, cubeCloudMat)
    cubeCloudPoints.frustumCulled = false
    cubeCloudPoints.renderOrder = 2
    holoCube.group.add(cubeCloudPoints)

    // Hologram frames for the other Zero-G containers (the cube keeps its own seamless frame)
    const shapeFrames = new Map<ZeroGShape, { group: THREE.Group; dispose: () => void }>()
    for (const { id } of ZERO_G_SHAPES) {
      if (id === 'cube') continue
      const frame = buildShapeFrame(id)
      frame.group.visible = false
      holoCube.group.add(frame.group)
      shapeFrames.set(id, frame)
    }

    // Scratch buffers for shape mapping (avoid per-particle allocations)
    const shapeJ = new Float64Array(12)
    const shapeScratch = new Float64Array(12)

    // Density limiter: a coarse 3D grid of particle counts (previous frame) so bright
    // clumps where several nodal surfaces cross get thinned out instead of whiting out
    const DENSITY_GRID = 22
    const DENSITY_HALF = 1.25
    const densityScale = DENSITY_GRID / (DENSITY_HALF * 2)
    let densityPrev = new Uint16Array(DENSITY_GRID * DENSITY_GRID * DENSITY_GRID)
    let densityNext = new Uint16Array(DENSITY_GRID * DENSITY_GRID * DENSITY_GRID)
    let densityCap = 65535
    const densityCell = (x: number, y: number, z: number) => {
      let ix = ((x + DENSITY_HALF) * densityScale) | 0
      let iy = ((y + DENSITY_HALF) * densityScale) | 0
      let iz = ((z + DENSITY_HALF) * densityScale) | 0
      if (ix < 0) ix = 0
      else if (ix >= DENSITY_GRID) ix = DENSITY_GRID - 1
      if (iy < 0) iy = 0
      else if (iy >= DENSITY_GRID) iy = DENSITY_GRID - 1
      if (iz < 0) iz = 0
      else if (iz >= DENSITY_GRID) iz = DENSITY_GRID - 1
      return (iz * DENSITY_GRID + iy) * DENSITY_GRID + ix
    }

    // Refill the volumetric mist evenly inside a container (Halton points, rejection sampled)
    const fillCloudForShape = (shape: ZeroGShape) => {
      const [bx, by, bz] = shapeBounds(shape)
      let j = 1
      for (let i = 0; i < GPU_CUBE_CLOUD_COUNT; i++) {
        let placed = false
        for (let tries = 0; tries < 80 && !placed; tries++, j++) {
          const x = (halton(j, 2) * 2 - 1) * bx
          const y = (halton(j, 3) * 2 - 1) * by
          const z = (halton(j, 5) * 2 - 1) * bz
          if (isInsideShape(shape, x, y, z, shapeScratch, 0.96)) {
            cubeCloudPos[i * 3] = x
            cubeCloudPos[i * 3 + 1] = y
            cubeCloudPos[i * 3 + 2] = z
            placed = true
          }
        }
      }
      cubeCloudGeo.attributes.position.needsUpdate = true
    }

    // 4B. Zero-Gravity Levitating Acoustic Particles (3D position & velocity in [-1, 1]^3)
    const zeroGGeo = new THREE.BufferGeometry()
    const pos3DArray = new Float32Array(particleCount * 3)
    const vel3DArray = new Float32Array(particleCount * 3)
    for (let i = 0; i < particleCount; i++) {
      const idx = i * 3
      pos3DArray[idx] = (Math.random() - 0.5) * 1.88
      pos3DArray[idx + 1] = (Math.random() - 0.5) * 1.88
      pos3DArray[idx + 2] = (Math.random() - 0.5) * 1.88
      vel3DArray[idx] = (Math.random() - 0.5) * 0.004
      vel3DArray[idx + 1] = (Math.random() - 0.5) * 0.004
      vel3DArray[idx + 2] = (Math.random() - 0.5) * 0.004
    }
    const pos3DAttr = new THREE.BufferAttribute(pos3DArray, 3)
    pos3DAttr.setUsage(THREE.DynamicDrawUsage)
    zeroGGeo.setAttribute('position', pos3DAttr)
    zeroGGeometryRef.current = zeroGGeo
    zeroGVelRef.current = vel3DArray

    const zeroGShaderMat = new THREE.ShaderMaterial({
      vertexShader: GPU_ZEROG_PARTICLE_VERTEX_SHADER,
      fragmentShader: GPU_ZEROG_PARTICLE_FRAGMENT_SHADER,
      uniforms: {
        ...sharedUniforms,
        uCubeHalf: { value: CUBE_HALF },
        uPointSize: { value: 2.1 },
        uDpr: { value: dpr },
        uOpacity: { value: 0.82 },
        uFreqActive: { value: frequency > 0 ? 1.0 : 0.0 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const zeroGParticles = new THREE.Points(zeroGGeo, zeroGShaderMat)
    zeroGParticles.frustumCulled = false
    zeroGParticles.renderOrder = 3
    holoCube.group.add(zeroGParticles)

    let frameId: number
    let lastFrameTime = performance.now()
    let probeReportCounter = 0

    const animate = () => {
      const nowPerf = performance.now()
      const dt = Math.min(0.05, (nowPerf - lastFrameTime) * 0.001)
      lastFrameTime = nowPerf

      // ---- Live audio reactivity: smoothed energy + bass-onset beat detection ----
      const levels = isPlayingRef.current ? audioEngine.getAudioLevels() : null
      let beatHit = 0
      if (levels) {
        const a = audioState
        if (!a.initialized) {
          a.initialized = true
          a.energyAvg = levels.energy
          a.bassAvg = levels.bass
          a.prevBass = levels.bass
        }
        const kAvg = 1 - Math.exp(-dt / 0.35)
        const kDev = 1 - Math.exp(-dt / 0.6)
        a.energyDev += (Math.abs(levels.energy - a.energyAvg) - a.energyDev) * kDev
        a.energyAvg += (levels.energy - a.energyAvg) * kAvg
        a.bassDev += (Math.abs(levels.bass - a.bassAvg) - a.bassDev) * kDev
        a.bassAvg += (levels.bass - a.bassAvg) * kAvg

        // "Pump": how far above its recent norm the mix is right now (0..1), plus a little steady presence
        const pump = Math.max(0, Math.min(1, (levels.energy - a.energyAvg) / (a.energyDev * 2.2 + 0.008)))
        const target = 0.25 * Math.min(1, levels.energy * 1.3) + 0.75 * pump
        a.energy += (target - a.energy) * (target > a.energy ? 0.5 : 0.12)

        // Kick detection: bass rising and clearly above its running average
        const bassExcess = levels.bass - a.bassAvg
        if (
          bassExcess > Math.max(0.015, a.bassDev * 0.9) &&
          levels.bass - a.prevBass > 0.002 &&
          nowPerf - a.lastBeatTime > 240
        ) {
          a.lastBeatTime = nowPerf
          beatHit = Math.min(1, 0.45 + bassExcess / (a.bassDev * 4 + 0.02))
          a.beat = Math.max(a.beat, beatHit)
        }
        a.prevBass = levels.bass
      } else {
        audioState.initialized = false
        audioState.energy *= 0.92
      }
      audioState.beat *= Math.exp(-dt * 6.5)
      const audioEnergy = audioState.energy
      const beatFlash = audioState.beat

      // View-switch crossfade (~0.45 s)
      if (viewFadeRef.current < 1) {
        viewFadeRef.current = Math.min(1, viewFadeRef.current + dt / 0.45)
        const f = viewFadeRef.current
        domElem.style.opacity = String(f * f * (3 - 2 * f))
      }

      const currentViewMode = viewModeRef.current
      const isZeroGCube = currentViewMode === 'zero-g-cube'
      const is3D = currentViewMode !== '2d'
      const engine = engineRef.current
      const freq = freqRef.current
      const isCircle = plateShapeRef.current === 'circle'

      if (!camOrbitRef.current.isDragging) {
        domElem.style.cursor = is3D ? 'grab' : 'crosshair'
      }

      if (isPlayingRef.current) {
        const freqSpeedFactor = Math.pow(Math.max(30, freq || 60) / 180, 0.28)
        wavePhaseRef.current += dt * 3.4 * freqSpeedFactor * (waveSpeedRef.current || 1.0)

        if (isColorCyclingRef.current) {
          hueRef.current = (hueRef.current + 0.0012 * (colorCycleSpeedRef.current || 1)) % 1.0
          baseColorRef.current.setHSL(hueRef.current, 0.88, 0.54)
        }

        if (isRotatingRef.current) {
          if (isZeroGCube) {
            autoRotateTimeRef.current += dt
            camOrbitRef.current.targetAzimuth += 0.0055
            if (!camOrbitRef.current.isDragging) {
              camOrbitRef.current.targetPolar += Math.sin(autoRotateTimeRef.current * 0.55) * 0.0024
            }
          } else if (is3D) {
            camOrbitRef.current.targetAzimuth += 0.0045
          } else {
            particles.rotation.z += 0.001
          }
        } else {
          particles.rotation.z = 0
        }
      }

      const { n: curN, m: curM, l: curL } = engine.getModes()
      const kRadial =
        5.2 +
        Math.min(
          20,
          Math.sqrt(curN * curN + curM * curM + (isZeroGCube ? curL * curL * 0.35 : 0)) * 1.35 +
            Math.log2(Math.max(40, freq || 40) / 40) * 1.5
        )
      const audioLift = 1 + audioEnergy * 0.75 + beatFlash * 0.45
      const maxWaveHeight = freq > 0 ? 0.28 * (waveAmplitudeRef.current || 1.0) * audioLift : 0.0
      const phase = wavePhaseRef.current

      // Sync shared GPU shader uniforms
      sharedUniforms.uN.value = curN
      sharedUniforms.uM.value = curM
      sharedUniforms.uL.value = curL
      sharedUniforms.uPhase.value = phase
      sharedUniforms.uKRadial.value = kRadial
      sharedUniforms.uMaxHeight.value = maxWaveHeight
      sharedUniforms.uWaveMode.value = waveModeToInt(waveModeRef.current)
      writePaletteStops(topoPaletteRef.current, baseColorRef.current, sharedUniforms.uStops.value)
      sharedUniforms.uBaseColor.value.set(
        baseColorRef.current.r,
        baseColorRef.current.g,
        baseColorRef.current.b
      )
      sharedUniforms.uContoursOn.value = show3DContoursRef.current ? 1.0 : 0.0
      // Zero-G stacks many layers in depth, so it gets gentler glow to keep patterns readable
      const glowScale = isZeroGCube ? 0.5 : 1.0
      sharedUniforms.uAudioGlow.value = (audioEnergy * 0.35 + beatFlash * 0.55) * glowScale
      bloomPass.strength = BLOOM_BASE_STRENGTH * (isZeroGCube ? 0.6 : 1.0) + (audioEnergy * 0.35 + beatFlash * 0.6) * glowScale

      // Beat kicks the particles: sand hops off the plate; Zero-G particles pop off their
      // nodal surfaces (applied inside the Zero-G physics loop below) and then resettle
      let zeroGBeatKick = 0
      if (beatHit > 0 && freq > 0) {
        transitionBoost.current = Math.max(transitionBoost.current, 0.35 * beatHit)
        if (isZeroGCube) {
          zeroGBeatKick = 0.02 * beatHit
        } else {
          const kick = 0.012 * beatHit
          for (let i = 0; i < particleCount * 2; i++) velArray[i] += (Math.random() - 0.5) * kick
        }
      }

      // Apply a newly selected Zero-G container: refit the mist and pour particles into it
      if (zeroGShapeAppliedRef.current !== zeroGShapeRef.current) {
        const shape = zeroGShapeRef.current
        zeroGShapeAppliedRef.current = shape
        sharedUniforms.uShape.value = shapeToInt(shape)
        fillCloudForShape(shape)
        const pos3D = zeroGGeo.attributes.position.array as Float32Array
        for (let i = 0; i < particleCount; i++) {
          const idx = i * 3
          sampleInsideShape(shape, pos3D, idx, shapeScratch)
          vel3DArray[idx] = (Math.random() - 0.5) * 0.01
          vel3DArray[idx + 1] = (Math.random() - 0.5) * 0.01
          vel3DArray[idx + 2] = (Math.random() - 0.5) * 0.01
        }
        zeroGGeo.attributes.position.needsUpdate = true
        if (freq > 0) transitionBoost.current = 1.0
      }

      if (transitionBoost.current > 0 && isPlayingRef.current) {
        transitionBoost.current = Math.max(0, transitionBoost.current - 0.04)
      }

      // =======================================================================
      // BRANCH A: ZERO-GRAVITY HOLOGRAM CUBE SIMULATION & RENDERING
      // =======================================================================
      holoCube.group.visible = isZeroGCube
      if (isZeroGCube) {
        particles.visible = false
        waveGroup.visible = false

        const activeShape = zeroGShapeRef.current
        holoCube.frameGroup.visible = showHoloFrameRef.current && activeShape === 'cube'
        for (const [id, frame] of shapeFrames) {
          frame.group.visible = showHoloFrameRef.current && id === activeShape
        }
        holoCube.axesInnerGroup.visible = show3DWireframeRef.current

        cubeCloudPoints.visible = freq > 0 && show3DSurfaceRef.current
        zeroGShaderMat.uniforms.uFreqActive.value = freq > 0 ? 1.0 : 0.0
        zeroGShaderMat.uniforms.uOpacity.value = freq > 0 ? 0.82 : 0.55

        if (isPlayingRef.current) {
          const pos3D = zeroGGeo.attributes.position.array as Float32Array
          const now = Date.now()
          const bpm = pulseTempoBpmRef.current || 60
          const intervalMs = (60 / bpm) * 1000
          if (isPulsingRef.current && now - lastPulseTimeRef.current >= intervalMs) {
            lastPulseTimeRef.current = now
            for (let i = 0; i < particleCount; i++) {
              const idx = i * 3
              vel3DArray[idx] += (Math.random() - 0.5) * 0.042
              vel3DArray[idx + 1] += (Math.random() - 0.5) * 0.042
              vel3DArray[idx + 2] += (Math.random() - 0.5) * 0.042
            }
          }

          const shape = zeroGShapeRef.current
          const axes = boundedAxes(shape)
          const J = shapeJ
          // Frame-rate independent step (1 = one 60 fps frame)
          const step = Math.min(3, Math.max(0.25, dt * 60))

          if (freq > 0) {
            const boost = transitionBoost.current
            const energy = Math.min(1.5, audioEnergy)
            const damp = Math.pow(0.86, step)
            // Spring toward the nearest nodal surface (Newton step), so shells form crisply everywhere
            const pull = (0.06 + boost * 0.03) * step
            const maxStep = 0.045
            // Real cymatics: vibrating regions (antinodes) throw particles around; nodes stay calm
            const agitate = (0.0028 + energy * 0.005 + boost * 0.008) * Math.sqrt(step)
            const calmJitter = 0.00012 * Math.sqrt(step)
            // Optional slow swirl that slides particles along their shells (faster with louder music)
            const flow = zeroGSwirlRef.current ? (0.0012 + energy * 0.004) * (1 - damp) : 0
            const hasAxis = shape === 'sphere' || shape === 'cylinder'
            const densityChance = 0.02 * step
            densityNext.fill(0)
            const beatKick = zeroGBeatKick
            const respawnChance = 0.002 * step

            for (let i = 0; i < particleCount; i++) {
              const idx = i * 3
              const x = pos3D[idx]
              const y = pos3D[idx + 1]
              const z = pos3D[idx + 2]

              mapShape(shape, x, y, z, J)
              const cu = J[0]
              const cv = J[1]
              const cw = J[2]

              // Escaped the container: pour it back in
              if (
                (axes & 1 && (cu > 0.99 || cu < -0.99)) ||
                (axes & 2 && (cv > 0.99 || cv < -0.99)) ||
                (axes & 4 && (cw > 0.99 || cw < -0.99))
              ) {
                sampleInsideShape(shape, pos3D, idx, shapeScratch)
                vel3DArray[idx] = 0
                vel3DArray[idx + 1] = 0
                vel3DArray[idx + 2] = 0
                continue
              }

              const res = engine.getFieldAndGradient3D(cu, cv, cw)
              const fval = res.f
              const inten = res.intensity

              // Thin out over-crowded cells (bright clumps) and the polar axis seam of round shapes
              const cell = densityCell(x, y, z)
              const crowd = densityPrev[cell]
              const onAxis = hasAxis && x * x + y * y < 0.0036
              if (
                (onAxis && Math.random() < 0.3) ||
                (crowd > densityCap && Math.random() < densityChance * (1 - densityCap / crowd))
              ) {
                sampleInsideShape(shape, pos3D, idx, shapeScratch)
                vel3DArray[idx] = 0
                vel3DArray[idx + 1] = 0
                vel3DArray[idx + 2] = 0
                continue
              }
              if (densityNext[cell] < 65535) densityNext[cell]++

              // Particles stuck on an antinode peak (where the field is flat) get recycled
              if (inten > 0.62 && Math.random() < respawnChance) {
                sampleInsideShape(shape, pos3D, idx, shapeScratch)
                vel3DArray[idx] *= 0.2
                vel3DArray[idx + 1] *= 0.2
                vel3DArray[idx + 2] *= 0.2
                continue
              }

              // G = f·∇f in real space (chain rule through the shape map)
              const gu = res.dx
              const gv = res.dy
              const gw = res.dz
              const Gx = gu * J[3] + gv * J[6] + gw * J[9]
              const Gy = gu * J[4] + gv * J[7] + gw * J[10]
              const Gz = gu * J[5] + gv * J[8] + gw * J[11]
              const G2 = Gx * Gx + Gy * Gy + Gz * Gz + 1e-12

              // Newton step to the nodal surface f = 0: length |f| / |∇f|
              const kN = -(fval * fval) / G2
              let sx = Gx * kN
              let sy = Gy * kN
              let sz = Gz * kN
              const sl2 = sx * sx + sy * sy + sz * sz
              if (sl2 > maxStep * maxStep) {
                const sc = maxStep / Math.sqrt(sl2)
                sx *= sc
                sy *= sc
                sz *= sc
              }

              const invG = 1 / Math.sqrt(G2)
              const nx = Gx * invG
              const ny = Gy * invG
              const nz = Gz * invG

              let vx = vel3DArray[idx] * damp + sx * pull
              let vy = vel3DArray[idx + 1] * damp + sy * pull
              let vz = vel3DArray[idx + 2] * damp + sz * pull

              // Swirl around the vertical axis, projected onto the shell's tangent plane
              const fx = -y * flow
              const fy = x * flow
              const fd = fx * nx + fy * ny
              vx += fx - fd * nx
              vy += fy - fd * ny
              vz -= fd * nz

              const shake = calmJitter + agitate * inten * inten
              vx += (Math.random() - 0.5) * shake
              vy += (Math.random() - 0.5) * shake
              vz += (Math.random() - 0.5) * shake

              if (beatKick > 0) {
                const b = (Math.random() * 2 - 1) * beatKick
                vx += nx * b
                vy += ny * b
                vz += nz * b
              }

              // Soft walls: push back near the container and bounce outward motion
              for (let a = 0; a < 3; a++) {
                if (!(axes & (1 << a))) continue
                const c = J[a]
                const ac = c < 0 ? -c : c
                if (ac < 0.86) continue
                const gx = J[3 + a * 3]
                const gy = J[4 + a * 3]
                const gz = J[5 + a * 3]
                const g2 = gx * gx + gy * gy + gz * gz + 1e-12
                const sign = c < 0 ? -1 : 1
                const push = (-sign * (ac - 0.86) * 0.12) / g2
                vx += gx * push
                vy += gy * push
                vz += gz * push
                if (ac > 0.93) {
                  const vd = (vx * gx + vy * gy + vz * gz) / g2
                  if (vd * sign > 0) {
                    vx -= 1.5 * vd * gx
                    vy -= 1.5 * vd * gy
                    vz -= 1.5 * vd * gz
                  }
                }
              }

              vel3DArray[idx] = vx
              vel3DArray[idx + 1] = vy
              vel3DArray[idx + 2] = vz
              pos3D[idx] = x + vx * step
              pos3D[idx + 1] = y + vy * step
              pos3D[idx + 2] = z + vz * step
            }
            // Swap density grids. Cap = 2.2x the crowding a typical particle sees (count-weighted
            // mean), so shells stay intact and only true clumps (where shells cross) get thinned
            let sumV = 0
            let sumV2 = 0
            for (let c = 0; c < densityNext.length; c++) {
              const v = densityNext[c]
              sumV += v
              sumV2 += v * v
            }
            densityCap = sumV > 0 ? Math.max(12, (sumV2 / sumV) * 2.6) : 65535
            const tmp = densityPrev
            densityPrev = densityNext
            densityNext = tmp
          } else {
            // Pure Zero-Gravity free float when Frequency = 0 Hz (weightless drift inside the container)
            const damp = Math.pow(0.994, step)
            for (let i = 0; i < particleCount; i++) {
              const idx = i * 3
              const x = pos3D[idx]
              const y = pos3D[idx + 1]
              const z = pos3D[idx + 2]
              let vx = vel3DArray[idx] * damp + (Math.random() - 0.5) * 0.00016
              let vy = vel3DArray[idx + 1] * damp + (Math.random() - 0.5) * 0.00016
              let vz = vel3DArray[idx + 2] * damp + (Math.random() - 0.5) * 0.00016

              mapShape(shape, x, y, z, J)
              let escaped = false
              for (let a = 0; a < 3; a++) {
                if (!(axes & (1 << a))) continue
                const c = J[a]
                const ac = c < 0 ? -c : c
                if (ac > 0.99) escaped = true
                if (ac < 0.9) continue
                const gx = J[3 + a * 3]
                const gy = J[4 + a * 3]
                const gz = J[5 + a * 3]
                const g2 = gx * gx + gy * gy + gz * gz + 1e-12
                const vd = (vx * gx + vy * gy + vz * gz) / g2
                if (vd * c > 0) {
                  vx -= 1.85 * vd * gx
                  vy -= 1.85 * vd * gy
                  vz -= 1.85 * vd * gz
                }
              }
              if (escaped) {
                sampleInsideShape(shape, pos3D, idx, shapeScratch)
                continue
              }

              vel3DArray[idx] = vx
              vel3DArray[idx + 1] = vy
              vel3DArray[idx + 2] = vz
              pos3D[idx] = x + vx * step
              pos3D[idx + 1] = y + vy * step
              pos3D[idx + 2] = z + vz * step
            }
          }
          zeroGGeo.attributes.position.needsUpdate = true
        }
      } else {
        // =====================================================================
        // BRANCH B: 2D CYMATICS PLATE & 3D WAVE TOPOGRAPHY SIMULATION
        // =====================================================================
        const showSandParticles = freq > 0 && currentViewMode !== '3d-map'
        particles.visible = showSandParticles
        sandShaderMat.uniforms.uIs3D.value = is3D ? 1.0 : 0.0
        sandShaderMat.uniforms.uOpacity.value = freq === 0 ? 0.0 : 0.86

        if (showSandParticles && isPlayingRef.current) {
          const positions = geometry.attributes.position.array as Float32Array

          const now = Date.now()
          const bpm = pulseTempoBpmRef.current || 60
          const intervalMs = (60 / bpm) * 1000
          if (isPulsingRef.current && now - lastPulseTimeRef.current >= intervalMs) {
            lastPulseTimeRef.current = now
            for (let i = 0; i < particleCount; i++) {
              velArray[i * 2] += (Math.random() - 0.5) * 0.035
              velArray[i * 2 + 1] += (Math.random() - 0.5) * 0.035
            }
          }

          const boost = transitionBoost.current
          const physicsScale = Math.pow(Math.max(35, freq) / 200, 0.35)
          const damping = 0.82
          const accelScale = (0.0026 + boost * 0.007) * physicsScale

          const recircCount = Math.max(8, Math.floor(particleCount * 0.001))
          for (let r = 0; r < recircCount; r++) {
            const pIdx = Math.floor(Math.random() * particleCount)
            const px = positions[pIdx * 2]
            const py = positions[pIdx * 2 + 1]
            const outOfBounds = isCircle
              ? px * px + py * py > 0.85 * 0.85
              : Math.abs(px) > 0.88 || Math.abs(py) > 0.88
            if (outOfBounds) {
              if (isCircle) {
                const angle = Math.random() * Math.PI * 2
                const rad = Math.sqrt(Math.random()) * 0.82
                positions[pIdx * 2] = Math.cos(angle) * rad
                positions[pIdx * 2 + 1] = Math.sin(angle) * rad
              } else {
                positions[pIdx * 2] = (Math.random() - 0.5) * 1.6
                positions[pIdx * 2 + 1] = (Math.random() - 0.5) * 1.6
              }
              velArray[pIdx * 2] = 0
              velArray[pIdx * 2 + 1] = 0
            }
          }

          for (let i = 0; i < particleCount; i++) {
            const pIdx = i * 2
            let x = positions[pIdx]
            let y = positions[pIdx + 1]

            const { intensity, dx, dy } = engine.getFieldAndGradient(x, y)

            let ax = -accelScale * dx
            let ay = -accelScale * dy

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

            let vx = velArray[pIdx] * damping + ax
            let vy = velArray[pIdx + 1] * damping + ay

            if (intensity > 0.05) {
              const thermal = 0.0006 * Math.min(1.0, intensity) * physicsScale
              vx += (Math.random() - 0.5) * thermal
              vy += (Math.random() - 0.5) * thermal
            }

            x += vx
            y += vy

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
              if (x > 0.95) { x = 0.95; vx = 0 }
              else if (x < -0.95) { x = -0.95; vx = 0 }
              if (y > 0.95) { y = 0.95; vy = 0 }
              else if (y < -0.95) { y = -0.95; vy = 0 }
            }

            velArray[pIdx] = vx
            velArray[pIdx + 1] = vy
            positions[pIdx] = x
            positions[pIdx + 1] = y
          }
          geometry.attributes.position.needsUpdate = true
        }

        waveGroup.visible = is3D && freq > 0
        if (is3D && freq > 0) {
          waveCloudPoints.visible = currentViewMode === '3d-map' || show3DSurfaceRef.current
          waveCloudMat.uniforms.uIsCircle.value = isCircle ? 1.0 : 0.0
          waveCloudMat.uniforms.uPointSize.value = currentViewMode === '3d-map' ? 2.4 : 1.95
          waveCloudMat.uniforms.uOpacity.value = currentViewMode === '3d-map' ? 0.78 : 0.46
          axesGroup.visible = show3DWireframeRef.current
        }
      }

      // Update 3D Camera Position & Singularity-Free Orthonormal Up Basis (works across all 360° angles!)
      if (is3D) {
        const orbit = camOrbitRef.current
        orbit.azimuth += (orbit.targetAzimuth - orbit.azimuth) * 0.14
        orbit.polar += (orbit.targetPolar - orbit.polar) * 0.14
        orbit.distance += (orbit.targetDistance - orbit.distance) * 0.14

        // Adapt camera distance when viewport is narrower than tall so all 8 corners of the Zero-G Cube fit cleanly
        const aspectFit =
          isZeroGCube && aspectRef.current < 1.0
            ? 1.0 / Math.max(0.5, aspectRef.current)
            : 1.0
        // Subtle camera "punch" toward the stage on each beat
        const effectiveDistance = orbit.distance * aspectFit * (1 - beatFlash * 0.03)

        const sinP = Math.sin(orbit.polar)
        const cosP = Math.cos(orbit.polar)
        const sinA = Math.sin(orbit.azimuth)
        const cosA = Math.cos(orbit.azimuth)

        perspCamera.position.set(
          effectiveDistance * sinP * sinA,
          -effectiveDistance * sinP * cosA,
          effectiveDistance * cosP
        )
        // Exact tangent up-vector on S^2: unit length & orthogonal to view ray everywhere (zero pole flip!)
        perspCamera.up.set(-cosP * sinA, cosP * cosA, sinP)
        perspCamera.lookAt(0, 0, 0)
      }

      // Update Interactive Mathematical Coordinate Probe
      if (probeCoordsRef.current.active && freq > 0) {
        const px = probeCoordsRef.current.x
        const py = probeCoordsRef.current.y
        const rawWave = engine.getWaveElevation(px, py, phase, waveModeRef.current, kRadial)
        const pz = is3D && !isZeroGCube ? rawWave * maxWaveHeight : 0
        const { f: standingF, intensity } = isZeroGCube
          ? engine.getFieldAndGradient3D(px, py, 0)
          : engine.getFieldAndGradient(px, py)

        probeLines.visible = is3D && !isZeroGCube
        if (is3D && !isZeroGCube) {
          const pArr = probeGeo.attributes.position.array as Float32Array
          pArr[0] = px; pArr[1] = py; pArr[2] = -0.32
          pArr[3] = px; pArr[4] = py; pArr[5] = pz + 0.06
          pArr[6] = px - 0.06; pArr[7] = py; pArr[8] = pz
          pArr[9] = px + 0.06; pArr[10] = py; pArr[11] = pz
          pArr[12] = px; pArr[13] = py - 0.06; pArr[14] = pz
          pArr[15] = px; pArr[16] = py + 0.06; pArr[17] = pz
          probeGeo.attributes.position.needsUpdate = true
        }

        probeReportCounter++
        if (probeReportCounter % 2 === 0) {
          onProbePointChangeRef.current?.({
            x: px,
            y: py,
            z: rawWave * waveAmplitudeRef.current,
            standingF,
            intensity,
          })
        }
      } else {
        probeLines.visible = false
      }

      renderPass.camera = is3D ? perspCamera : orthoCamera
      composer.render(dt)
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

      const currentDpr = Math.min(window.devicePixelRatio || 1, 2)
      renderer.setSize(w, h, false)
      renderer.setPixelRatio(currentDpr)
      composer.setPixelRatio(currentDpr)
      composer.setSize(w, h)
      waveCloudMat.uniforms.uDpr.value = currentDpr
      sandShaderMat.uniforms.uDpr.value = currentDpr
      zeroGShaderMat.uniforms.uDpr.value = currentDpr
      cubeCloudMat.uniforms.uDpr.value = currentDpr

      const aspect = w / h
      aspectRef.current = aspect
      const orthoExtent = 0.96
      if (aspect >= 1) {
        orthoCamera.left = -orthoExtent * aspect
        orthoCamera.right = orthoExtent * aspect
        orthoCamera.top = orthoExtent
        orthoCamera.bottom = -orthoExtent
      } else {
        orthoCamera.left = -orthoExtent
        orthoCamera.right = orthoExtent
        orthoCamera.top = orthoExtent / aspect
        orthoCamera.bottom = -orthoExtent / aspect
      }
      orthoCamera.updateProjectionMatrix()

      perspCamera.aspect = aspect
      perspCamera.updateProjectionMatrix()
    }

    const resizeObserver = new ResizeObserver(() => {
      updateSize()
    })
    resizeObserver.observe(container)
    updateSize()

    return () => {
      resizeObserver.disconnect()
      cancelAnimationFrame(frameId)
      domElem.removeEventListener('pointerdown', handlePointerDown)
      domElem.removeEventListener('pointermove', handlePointerMove)
      domElem.removeEventListener('pointerup', handlePointerUp)
      domElem.removeEventListener('pointercancel', handlePointerUp)
      domElem.removeEventListener('pointerleave', handlePointerLeave)
      domElem.removeEventListener('wheel', handleWheel)
      sandShaderMat.dispose()
      waveCloudGeo.dispose()
      waveCloudMat.dispose()
      zeroGGeo.dispose()
      zeroGShaderMat.dispose()
      cubeCloudGeo.dispose()
      cubeCloudMat.dispose()
      holoCube.dispose()
      for (const frame of shapeFrames.values()) frame.dispose()
      axisGeo.dispose()
      axisMat.dispose()
      probeGeo.dispose()
      probeLineMat.dispose()
      baseGridHelper.geometry.dispose()
      ;(baseGridHelper.material as THREE.Material).dispose()
      bloomPass.dispose()
      composer.dispose()
      renderer.dispose()
      geometry.dispose()
      geometryRef.current = null
      zeroGGeometryRef.current = null
      zeroGVelRef.current = null
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [particleCount])

  return <div ref={containerRef} className="plate-canvas-container" />
}
