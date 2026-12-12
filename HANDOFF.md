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
  - **Bloom & audio-reactive glow**: `EffectComposer` → `RenderPass` → `UnrealBloomPass` (`BLOOM_BASE_STRENGTH = 0.55`, threshold `0.72`). The renderer outputs `LinearSRGBColorSpace` with an explicit `#050505` clear color, which keeps bloom from greying the stage. Both particle shaders take a `uAudioGlow` uniform.
  - **Adaptive audio reactivity** (`audioState`): running averages and deviation (EMAs) of bass/mid/high, so loud and quiet songs both react. Wave height and glow follow energy; bass-onset **kick detection** (240 ms refractory) flashes the bloom, kicks particles and punches the camera.
  - **Zero-G 3D shapes** (`zeroGShape` prop): Cube, Sphere, Cylinder, Pyramid, Diamond, Torus. Picked from the shape bar under the view switcher, the "3D Shape" grid in the 3D Map card, or **Shift+G** (cycles); saved in `localStorage` (`gurushake_zero_g_shape`). Each non-cube shape gets a Fresnel glass shell + glowing edge lines (`buildShapeFrame`); the cube keeps its seamless manifold frame.
  - **Zero-G particle physics**: each particle springs toward the nearest nodal surface with a clamped Newton step (`-f·∇f/|∇f|²`), so shells form crisply everywhere instead of a fog; antinodes shake particles (agitation ∝ field²); beats pop particles off the surface along its normal; soft walls in shape coordinates; stuck/escaped particles are poured back in. Steps are frame-rate independent (`dt`).
    - **Swirl** (optional, off by default; stage shape bar or 3D Shape card; `gurushake_zero_g_swirl`): slides particles along their shells, faster with louder music.
    - **Density limiter**: a 22³ grid of last frame's counts; cells above 2.6× the count-weighted mean crowding recycle particles, so clumps where shells cross don't white out. Particles on the polar axis of the sphere/cylinder are recycled (avoids a bright seam line).
  - **Zero-G readability**: particles are colored by layer (radial shell for sphere/torus, ring for cylinder, height otherwise) using the active palette; particles behind the center fade and shrink (depth cue); particles still in flight between shells are dimmed; Zero-G uses about half the bloom/beat glow of the plate views.
  - **View crossfade** (`viewFadeRef`) with a camera ease-in when switching views. In 2D, settled sand on nodal lines glows and bouncing sand dims.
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
  - `getAudioLevels()` returns bass (30–160 Hz), mid (160–2200 Hz) and high (2200–9000 Hz) levels from whichever analyser is live (media, tab or mic); it feeds the visualizer's reactivity.
- **[`src/lib/SongHistory.ts`](./src/lib/SongHistory.ts):**
  - Persists the last 5 played YouTube tracks and local audio/video files (using IndexedDB + `localStorage`) for one-click replay.
- **[`vite.config.ts`](./vite.config.ts) & [`electron/main.mjs`](./electron/main.mjs):**
  - Provides `/api/yt-load`, `/api/yt-recent`, and `/api/yt-audio` endpoints powered by `bin/yt-dlp` with local `.cache/` audio caching.
  - Both also mount `/api/music/*` from the shared module below. yt-dlp runs with `ytDlpEnv()` (`SSL_CERT_FILE=/etc/ssl/cert.pem`, the macOS system certificates). **Do not** reintroduce `--no-check-certificate`.
- **[`electron/musicLookup.mjs`](./electron/musicLookup.mjs)** — music search, playlists & Spotify links (shared by dev server and desktop app):
  - `GET /api/music/lookup?q=` classifies the input and returns one of:
    - `{kind:'search', query, results}` — song name → YouTube search (`ytsearch8`, ~5 s)
    - `{kind:'track', track}` — a single YouTube / YouTube Music video link or bare 11-char ID
    - `{kind:'queue', title, items}` — YouTube / YouTube Music playlist or album (up to 100), or a Spotify track/album/playlist (up to 50)
  - `GET /api/music/match?title=&artist=&duration=` → best YouTube upload for a Spotify song. Scoring: closeness in length, +25 for a "- Topic" channel, +12 for "audio" in the title, +10 if it contains the song title, −30 for live/cover/remix/sped-up.
  - **Spotify** is read from public page meta tags (`og:title`, `music:musician_description`, `music:duration`, `music:song` for lists) — no login or API key. Spotify only serves those tags to simple user agents; a full desktop-Chrome UA gets a JS shell, so the module sends `User-Agent: GuruShake/1.0`. If Spotify changes its page markup this is what breaks.
- **[`src/lib/palettes.ts`](./src/lib/palettes.ts)** — 16 color palettes (Spectrum, Cyber Neon, Thermal, Particle Sync, Aurora, Sunset, Deep Ocean, Galaxy, Rainbow, Vaporwave, Cotton Candy, Forest, Lava, Glacier, Liquid Gold, Toxic). Each is 5 stops; shaders blend them via `uniform vec3 uStops[5]` (`writePaletteStops`). Add a palette by adding a row. The choice persists (`gurushake_topo_palette`).
- **[`src/lib/zeroGShapes.ts`](./src/lib/zeroGShapes.ts)** — Zero-G container shapes:
  - `mapShape()` maps a point to shape-fitted coordinates (u, v, w) ∈ [-1, 1]³ (spherical, cylindrical, toroidal, or tapered for pyramid/diamond) plus their Jacobian. The cube's Chladni cavity field is evaluated on (u, v, w), so nodal surfaces bend to follow each container; forces use the chain rule. Jacobians are verified against finite differences.
  - `GLSL_SHAPE_MAP` is the shader twin of `mapShape()` (uniform `uShape`); keep `SHAPE_DIMS` and both maps in sync.
  - `sampleInsideShape()` / `isInsideShape()` drive spawning, the volumetric mist refill and containment.
- **Music UI in [`src/App.tsx`](./src/App.tsx)** (Music & Media card):
  - One input ("Search a song, or paste a YouTube / Spotify link"). Plain YouTube video links go straight to `handleLoadYoutubeUrl`; everything else goes to `handleMusicInputSubmit` → `/api/music/lookup`.
  - Search results list with **Play now** (inserts after the current song) and **Add to queue** (starts playing only if the queue was empty or finished).
  - **Up Next queue** (`queue`, `queueIndex`, `queueTitle`): previous/next, play any row, remove, clear. `playQueueAt()` matches Spotify songs to YouTube lazily, just before they play, and skips unplayable songs. Auto-advance runs from the media-ended callback through `onQueueTrackEndedRef` (avoids stale state); only queue-started tracks advance (`isQueuePlayingRef`).
  - Styles: `.music-*` classes at the end of `src/styles/index.css`.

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

## 4. Branches & Status (as of 2026-12-11)
| Branch | What's on it | Status |
|---|---|---|
| `main` | Last released state (Steam Electron wrapper, LUT physics, color cycling) | — |
| `feature/visual-feel` | Commit `d03fbc3`: 3D wave modes, Zero-G cube, wave graph, studio menu, **bloom + audio-reactive visuals** | Local only; included in `feature/music-connect` |
| `feature/music-connect` | `d03fbc3` + `4f95244`: **music search, YouTube Music & playlist queues, Spotify links** + this handoff | Pushed; PR into `main` opened for review. **Do not merge without the owner's OK.** |
| `feature/3d-shapes` | Built on `feature/music-connect`: **Zero-G 3D shapes** (sphere, cylinder, pyramid, diamond, torus), **new Zero-G particle physics**, readability pass, optional swirl, **16 palettes** | Pushed for review; merge after `feature/music-connect` |
| `feature/system-audio` | "Listen to Mac Audio" (Electron loopback / Core Audio tap) | Pushed but **rejected by the owner** — too many macOS permissions. Leave unmerged. |

**Workflow the owner wants:** build each feature on its own branch, push to GitHub, review, and merge to `main` only once they like it.

### Testing done on `feature/music-connect`
- Browser (localhost:5173): song search (8 results); YouTube Music album → 14-song queue; Spotify album → 14-song queue playing with visuals reacting; Next; auto-advance at end of song; add-to-queue while playing doesn't interrupt.
- Bloom: 60 fps in all views; `npx tsc -b` passes; ESLint count in `App.tsx` unchanged (21 pre-existing issues).
- **Not yet verified:** `/api/music` in the desktop app (`npm run desktop:dev`) and in the packaged `.app`.

### Testing done on `feature/3d-shapes`
- Browser: every shape renders with its frame; shape bar, 3D Map grid and Shift+G all switch shapes; the choice survives a reload.
- Frame rate with each shape matches the plain 2D view (≈45 fps in a 1440×900 emulated pane); no console errors; `npx tsc -b` passes; no new lint issues.

### Gotchas
- The desktop dev app must be restarted (Ctrl+C, `npm run desktop:dev`) after switching branches; an old instance keeps running old `electron/main.mjs` code.
- `vite.config.ts` imports `electron/musicLookup.mjs`, so edits to that module need a Vite restart (touching `vite.config.ts` triggers one).
- Downloading YouTube audio is against YouTube's terms — decide how to handle this before a Steam release.
- The GitHub CLI (`gh`) isn't installed on this Mac; PRs are opened on github.com.

---

## 5. Next Steps / Upcoming Roadmap
1. **Verify music connections in the desktop app** and packaged build, then merge `feature/music-connect` if approved.
2. **Music polish:** remember the queue between launches, show the matched YouTube title for Spotify songs, shuffle/repeat.
3. **Full Gamepad / Steam Deck Controls**
4. **Steam Build Polish & Steamworks SDK (`steamworks.js`)**
5. ~~Desktop System Audio Loopback~~ — built on `feature/system-audio`, rejected (permissions); replaced by direct YouTube / YouTube Music / Spotify connections.
