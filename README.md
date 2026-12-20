# GuruShake

An interactive 2D/3D Chladni standing-wave physics and GPU particle audio-reactive visualizer built with **React**, **TypeScript**, **Three.js**, and **Vite** — available on the **Web** at [gurushake.com](https://gurushake.com) as well as **macOS / Desktop** (Electron) and **iOS** (Capacitor).

## Live Web App

- **Try it live:** [https://gurushake.com](https://gurushake.com)
- **Privacy Policy:** [https://gurushake.com/privacy.html](https://gurushake.com/privacy.html)

## Key Features

- **2D & 3D Chladni Wave Physics:** Real-time standing wave equations and analytical gradients (`ChladniEngine.ts`) with Static 3D, Radial Ripple, Standing 3D, Directional, and Dual-Source Interference modes.
- **Zero-G 3D Shapes:** Weightless 3D acoustic nodal shells inside a Cube, Sphere, Cylinder, Pyramid, Diamond, or Torus with optional Swirl and 16 topographic color palettes.
- **100% Client-Side Web Audio:** Drive visuals with the built-in harmonic tone generator (40 / 432 / 528 Hz presets + custom Hz), **Live Microphone**, **Local Audio/Video File Drop**, or **Browser Tab Audio Capture** (play YouTube or Spotify in another tab with zero server overhead).
- **Interactive Wave & Node Graph:** Live 60 FPS standing-wave curve, envelope, and calm sand node markers.
- **Cross-Platform:** Runs statically in the browser (Cloudflare Pages), as a native iOS app via Capacitor, and as a standalone desktop app via Electron.

## Tech Stack

- **Frontend:** React 19, TypeScript, Three.js, Vite 8
- **Desktop & Mobile:** Electron, Capacitor (iOS)
- **Audio & Rendering:** Web Audio API + custom GLSL GPU particle shaders

## Quick Start

```bash
# Install dependencies
npm install

# Run local web dev server
npm run dev

# Run native Electron desktop app (with hot reload)
npm run desktop:dev

# Build production bundle
npm run build
```

### Public Web Deployment (Cloudflare Pages)

Set the following environment variables in Cloudflare Pages (`npm run build`, output directory `dist`):

- `VITE_PUBLIC_WEB=true` — Enables static public web mode (uses Browser Tab Audio, Local Files, Live Mic, and Tone Generator with zero backend `/api/*` requests).
- `VITE_DONATE_URL=https://buy.stripe.com/...` — Optional Stripe Payment Link for the web-only **Support** button (redirects back to `/?thanks=1`).

## License

Copyright &copy; 2026 GuruShake. All rights reserved.
