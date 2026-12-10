# GuruShake — Project Handoff & Architecture Guide

## 1. Project Location & Repositories
- **Workspace Path:** `/Users/samnewman/.gemini/antigravity/scratch/gurushake`
- **Packaged macOS App:** `/Users/samnewman/.gemini/antigravity/scratch/gurushake/release/mac-arm64/GuruShake.app`
- **Git Remotes:**
  - `origin`: `https://github.com/SamNewman21/Gurushake.git`
  - `mobile`: `https://github.com/SamNewman21/GuruShake-Mobile.git`

---

## 2. Quick Start Commands
- **Start Web / Localhost Dev Server:**
  ```bash
  npm --prefix /Users/samnewman/.gemini/antigravity/scratch/gurushake run dev
  ```
  > **Note for AI Agents:** Because the Vite server runs `bin/yt-dlp` to fetch YouTube audio streams (`/api/yt-load`), always run the dev server with network access enabled (`BypassSandbox: true`, `IsDaemon: true`) so YouTube downloading works without DNS/network errors.
- **Run Native Desktop App (with Vite Hot-Reload):**
  ```bash
  npm --prefix /Users/samnewman/.gemini/antigravity/scratch/gurushake run desktop:dev
  ```
- **Build Production Bundle:**
  ```bash
  npm --prefix /Users/samnewman/.gemini/antigravity/scratch/gurushake run build
  ```
- **Package Standalone Desktop App (`GuruShake.app` / Windows / Linux):**
  ```bash
  npm --prefix /Users/samnewman/.gemini/antigravity/scratch/gurushake run dist:desktop
  ```

---

## 3. Core Architecture & File Map

### A. Wave Physics & GPU 3D Particle Engine
- **[`src/lib/ChladniEngine.ts`](./src/lib/ChladniEngine.ts):**
  - Implements the 2D Chladni standing wave equation $f(x, y) = \cos(n\pi x)\cos(m\pi y) - c\cos(m\pi x)\cos(n\pi y)$ ($c = 0.90$), the **3D Zero-Gravity Cubic Cavity acoustic standing wave** $F(x, y, z)$ with $(N, M, L)$ modes, and exact 2D & 3D analytical gradients using an L1-cache-resident `Float32Array` trigonometric lookup table (`2048` samples, stride `8`, `64 KB`).
  - Implements `computeAutoModeL(n, m, frequency)` so every resonant frequency automatically drives a distinct 3D zero-gravity harmonic structure along the Z axis, plus `getWaveElevation(x, y, phase, mode, kRadial)` with 5 wave modes (`WavePropagationMode`):
    1. `'static'` (**Static 3D**): Non-moving 3D wave topography where resonant peaks, troughs, and calm nodes remain stationary.
    2. `'traveling'` (**Radial Ripple**): Outward traveling radial wave modulated by the Chladni harmonic envelope so nodes ($f = 0$) stay stationary.
    3. `'standing'` (**Standing 3D**): Vertical harmonic oscillation within the $(N, M)$ modes.
    4. `'directional'` (**Directional**): Planar sweeping wave train refracting through $(N, M)$.
    5. `'interference'` (**Dual Source**): Twin coherent emitters interfering within the plate/cube modes.
- **[`src/components/CymaticsPlate.tsx`](./src/components/CymaticsPlate.tsx):**
  - Frameless, transparent-alpha WebGL visualizer blending seamlessly into the `#050505` stage.
  - **Zero-G Hologram Cube (`viewMode === 'zero-g-cube'`)**: Connected 12-edge structural hologram frame + 8 corner node brackets + 6 translucent Fresnel/scanline glass containment walls (`HOLO_FRAME` & `HOLO_GLASS` GLSL shaders with live acoustic wall nodal imprints), zero-gravity levitating 3D cymatics particles + `96,000`-particle GPU 3D volumetric hologram mist, and unrestricted **360° all-angle spherical orbit** (top, underneath, sides, corners, zero gimbal lock).
  - **150,000-Particle GPU 3D Wave Cloud (`GPU_WAVE_CLOUD_COUNT = 150000`)**: Uses custom GLSL Vertex & Fragment Shaders (`THREE.ShaderMaterial`) with static GPU buffers (Halton quasi-random distribution for square plates, Golden-Angle Fibonacci spiral for circular plates). Runs with **0 CPU per-particle loop overhead** per frame.
  - **GPU-Accelerated Cymatics Sand Particles (`45,000`–`180,000` particles)**: CPU computes 2D $(x, y)$ nodal settling via the L1 LUT (uploading only 2 floats per particle), while the GPU Vertex Shader computes 3D wave height $z(x, y, t)$ and topographic elevation color (`Spectrum Topo`, `Cyber Neon`, `Thermal Heat`, `Particle Sync`).
  - Interactive 3D orbit camera (drag to orbit, scroll to zoom) + 5 camera angle presets (`Iso 3D`, `Side`, `Overhead`, `Under`, `Front`) + 3D Cartesian coordinate axes $(X, Y, Z)$.

### B. Interactive Wave & Node Graph
- **[`src/components/DesmosWaveGraph.tsx`](./src/components/DesmosWaveGraph.tsx):**
  - High-DPI 60 FPS interactive coordinate graph plotting:
    - **Cyan Curve**: Live Moving or Static Wave $y(x)$ across the board ($x \in [-1, 1]$).
    - **Purple Dashed**: Peak vibration range envelope for modes $(N, M)$.
    - **Gold Dots (Calm Sand Nodes)**: Exact zero-crossings $(x_i, 0)$ where vibration is zero and sand collects.
  - Supports both a compact sidebar view (in `Resonant Frequency`) and a **Full-Stage Large Graph View** (`viewMode === 'graph'`) with interactive cursor coordinates, acoustic wavelength ($\lambda$), wave cycle period ($\text{ms}$), clickable calm node chips, a `Static / Moving Wave` toggle, and an inline `Info` guide.

### C. Audio Synthesis, Media & YouTube Engine
- **[`src/lib/AudioEngine.ts`](./src/lib/AudioEngine.ts):**
  - Web Audio API harmonic synthesizer (`warm`, `sine`, `triangle`, `sawtooth` timbres), 3-Band Master Equalizer (`Low 120 Hz`, `Mid 1 kHz`, `High 7 kHz`), master studio limiter, live microphone pitch detector, and audio/video file analyzer.
- **[`src/lib/SongHistory.ts`](./src/lib/SongHistory.ts):**
  - Persists the last 5 played YouTube tracks and local audio/video files (using IndexedDB + `localStorage`) for one-click replay.
- **[`vite.config.ts`](./vite.config.ts) & [`electron/main.mjs`](./electron/main.mjs):**
  - Provides `/api/yt-load`, `/api/yt-recent`, and `/api/yt-audio` endpoints powered by `bin/yt-dlp` with local `.cache/` audio caching.

### D. Studio Menu System & Layout
- **[`src/App.tsx`](./src/App.tsx) & [`src/styles/index.css`](./src/styles/index.css):**
  - **Top Center Stage Bar**: Single clean view switcher (`2D Cymatics` • `3D + Sand` • `3D Wave` • `Zero-G Cube` • `Wave Graph`) + `Info` guide modal button.
  - **Left Sidebar (`All` | `Frequency & Wave` | `Music & Media`)**: Resonant Frequency tuning (`Hz` input, Live Mic toggle, `40 / 432 / 528 Hz` presets, $(N, M)$ Pattern Mode sliders, embedded `DesmosWaveGraph`) and Music & Media loader (YouTube URL + local file dropzone + Recent Songs).
  - **Right Sidebar (`3D Map` | `Visuals` | `Audio` | `Presets` | `All`)**:
    - `3D Map`: Wave Travel Mode (`Static 3D`, `Radial Ripple`, `Standing 3D`, `Directional`, `Dual Source`), 3D Wave Height, Wave Speed, Topographic Map Palette, Particle Layers (`Wave Cloud`, `3D Axes`, `Contours`), and 3D Camera Angles.
    - `Visuals`: Particle color swatches, Auto Color Rotation, Particle Density slider (`10k`–`180k`), and Beat Pulse.
    - `Audio`: Master Volume, Mute, Tone Generator toggle, 4 Timbres, and 3-Band Master EQ.
    - `Presets`: Save/Load favorite patterns (persisting both 2D and 3D wave settings).
  - **Bottom Playback Bar**: `PAUSE/PLAY`, `RESET`, `CIRCLE/SQUARE`, `360°`, and `ZEN` (`\` hotkey).

---

## 4. Next Steps / Upcoming Roadmap
1. **Desktop System Audio Loopback ("Listen to PC Audio")**
2. **Full Gamepad / Steam Deck Controls**
3. **Steam Build Polish & Steamworks SDK (`steamworks.js`)**
