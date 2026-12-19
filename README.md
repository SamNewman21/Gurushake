# GuruShake

An interactive 2D/3D Chladni standing-wave physics and GPU particle audio-reactive visualizer built with **React**, **TypeScript**, and **Vite**, packaged for **Web**, **iOS** (Capacitor), and **macOS / Desktop** (Electron).

## Key Features
- **2D & 3D Chladni Wave Physics:** Real-time standing wave equations and analytical gradients (`ChladniEngine.ts`) with static, radial, and harmonic modes.
- **Audio-Reactive Visuals:** Responds to live audio input and loaded tracks with GPU-accelerated particle rendering.
- **Cross-Platform:** Runs in the browser, as a native iOS app via Capacitor, and as a standalone desktop app via Electron.

## Tech Stack
- **Frontend:** React, TypeScript, Vite
- **Desktop & Mobile:** Electron, Capacitor (iOS)
- **Audio / Rendering:** Web Audio / GPU particle engine

## Quick Start

```bash
# Install dependencies
npm install

# Run web dev server
npm run dev

# Run native Electron desktop app (with hot reload)
npm run desktop:dev

# Build production bundle
npm run build
```
