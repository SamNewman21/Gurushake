# GuruShake — Project Handoff & Steam Roadmap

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
  > **Note for AI Agents:** Because the Vite server runs `bin/yt-dlp` to fetch YouTube audio streams (`/api/yt-load`), always run the dev server with network access enabled (`BypassSandbox: true`) so YouTube downloading works without DNS errors.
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

## 3. What Was Completed (Steam Phase 1 + Performance & UI Overhaul)

### A. Native Desktop & Steam Wrapper (`electron/`)
- **[`electron/main.mjs`](./electron/main.mjs):**
  - Standalone Electron Main Process with an embedded `127.0.0.1` HTTP server that serves production static assets (`dist/`) and the YouTube audio endpoints (`/api/yt-load`, `/api/yt-recent`, `/api/yt-audio`) without needing Vite's dev server in production.
  - Platform-aware `yt-dlp` binary management and cache handling (`app.getPath('userData')` when packaged, `.cache/` in local dev).
  - Chromium GPU & Steam Overlay flags (`ignore-gpu-blocklist`, `enable-gpu-rasterization`, `disable-renderer-backgrounding`, `disable-background-timer-throttling`).
- **[`electron/preload.cjs`](./electron/preload.cjs):**
  - Exposes `window.gurushakeDesktop` (`toggleFullscreen`, `toggleAlwaysOnTop`, `getWindowState`, `quitApp`, `onWindowStateChange`).
- **[`src/lib/devicePerformance.ts`](./src/lib/devicePerformance.ts):**
  - Added the **`ultra` ("Steam Desktop Ultra")** performance profile unlocking up to **`120,000` particles** (`35,000` default).
  - Fixed mobile detection so narrow desktop windows (`<= 900px`) do not downgrade desktop GPUs to mobile particle limits.

### B. Physics, Rendering & Bundle Size Optimizations
- **[`src/lib/ChladniEngine.ts`](./src/lib/ChladniEngine.ts):**
  - Replaced `8` per-particle `Math.sin`/`Math.cos` calls per frame (~20M trig calls/sec) with an L1-cache-resident `Float32Array` 1D trigonometric lookup table (`2048` samples, `32 KB`), cutting CPU physics frame time by ~10x.
- **[`src/components/CymaticsPlate.tsx`](./src/components/CymaticsPlate.tsx):**
  - Fixed Pause/Play tearing down the WebGLRenderer and resetting particles (`isPlayingRef` now freezes the exact cymatics pattern in place with zero lag).
  - Properly disposes `softParticleTexture` and `pointsMaterial` on unmount.
- **[`vite.config.ts`](./vite.config.ts) & [`package.json`](./package.json):**
  - Split `three` (`vendor-three`) and React/UI (`vendor-ui`) into separate cacheable chunks, reducing the main app bundle from **`805.8 kB` to `100.6 kB` (`26.6 kB` gzipped)**.
  - Excluded `node_modules` from `electron-builder` packaging, shrinking `GuruShake.app` resources from **`97.5 MB` to `2.7 MB`**.
  - Cleaned up `/api/yt-load` error messages so network errors display a friendly notice instead of raw shell paths.

### C. UI Decluttering, Color Rotation & Full Feature Unlock (`src/App.tsx`)
- **Removed Subscription / Pro Paywall:**
  - Completely removed `ProModal`, `PRO` badges, and feature locks—all users have immediate access to **360° Plate Rotation**, **4 Synthesis Timbres**, and the **3-Band Master Equalizer**.
- **Color Rotation (`Rotate Colors`):**
  - Added a **`NEXT`** button (steps through preset colors) and an **`AUTO`** toggle + **Cycle Speed slider (`0.2x`–`4.0x`)** inside **Visuals & Particles** that smoothly cycles particle hue across the full color spectrum at 60–120 FPS.
- **Streamlined Sidebars & Zen Mode:**
  - Removed 38+ card-header reorder arrows, drag grips, and `Expand • Collapse • Reset` micro-bars.
  - **Left Sidebar (2 Cards):** **Resonant Frequency** (unified Frequency slider + `40 / 432 / 528 Hz` pills + Mic + `(N, M)` modes) and **Music & Media** (unified YouTube loader + local file dropzone + Recent Songs).
  - **Right Sidebar (3 Cards):** **Visuals & Particles** (Color swatches + Rotate Colors + Particle Density + Beat Pulse), **Favorite Patterns** (inline preset naming compatible with Electron), and **Sound System**.
  - Added a one-click **`ZEN`** button (`\`) in the bottom playback bar to hide/show both sidebars.

---

## 4. Next Steps (Steam Phase 2 & 3)
1. **Desktop System Audio Loopback ("Listen to PC Audio"):**
   - Capture desktop loopback audio in Electron so users can visualize Spotify, Apple Music, games, or DAW output directly without a microphone or YouTube link.
2. **Full Gamepad / Steam Deck Controls:**
   - Map analog sticks to Frequency & `(N, M)` modes, bumpers to preset/color cycling, and face buttons to Play/Pause, Reset, 360° Rotate, and Zen Mode.
3. **Steam Build Review Polish:**
   - Add an in-app **Quit to Desktop** button when running in fullscreen desktop mode.
   - Add a custom GuruShake `.icns` / `.ico` app icon.
4. **Steamworks SDK (`steamworks.js`):**
   - Hook up Steam Overlay, Steam Cloud preset syncing, and Steam Achievements.
