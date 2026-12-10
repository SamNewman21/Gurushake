import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { execFile } from 'node:child_process'
import path from 'node:path'
import fs from 'node:fs'
import { promisify } from 'node:util'
// @ts-expect-error -- plain JS module shared with the Electron desktop server
import { handleMusicApi, ytDlpEnv } from './electron/musicLookup.mjs'

const execFileAsync = promisify(execFile)

function extractVideoId(url: string): string | null {
  const trimmed = url.trim()
  const regExp = /^.*(youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([^#&?]*).*/
  const match = trimmed.match(regExp)
  if (match && match[2].length === 11) {
    return match[2]
  }
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed
  }
  return null
}

function youtubeProxyPlugin(): Plugin {
  const rootDir = process.cwd()
  const binDir = path.join(rootDir, 'bin')
  const ytDlpPath = path.join(binDir, 'yt-dlp')
  const cacheDir = path.join(rootDir, '.cache')

  const ensureDirsAndBinary = async () => {
    if (!fs.existsSync(binDir)) fs.mkdirSync(binDir, { recursive: true })
    if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true })

    if (!fs.existsSync(ytDlpPath)) {
      console.log('[YouTube Server] Downloading yt-dlp binary...')
      try {
        const res = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp')
        if (!res.ok) throw new Error(`HTTP ${res.status}: ${res.statusText}`)
        const buffer = Buffer.from(await res.arrayBuffer())
        fs.writeFileSync(ytDlpPath, buffer, { mode: 0o755 })
        console.log('[YouTube Server] yt-dlp binary ready.')
      } catch (fetchErr: any) {
        throw new Error(`Could not download yt-dlp binary (${fetchErr.message}). Check internet connection.`)
      }
    }
  }

  return {
    name: 'youtube-audio-streamer',
    configureServer(server) {
      // 1. Endpoint: GET /api/yt-load?url=<url>
      server.middlewares.use('/api/yt-load', async (req, res) => {
        try {
          const parsedUrl = new URL(req.url || '', 'http://localhost')
          const rawUrl = parsedUrl.searchParams.get('url')
          if (!rawUrl) {
            res.statusCode = 400
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ success: false, error: 'Missing "url" parameter' }))
            return
          }

          const videoId = extractVideoId(rawUrl)
          if (!videoId) {
            res.statusCode = 400
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ success: false, error: 'Invalid YouTube URL or Video ID' }))
            return
          }

          await ensureDirsAndBinary()

          const metaFile = path.join(cacheDir, `${videoId}.json`)

          let title = 'YouTube Audio Track'
          let duration = 0

          if (fs.existsSync(metaFile)) {
            try {
              const meta = JSON.parse(fs.readFileSync(metaFile, 'utf8'))
              title = meta.title || title
              duration = meta.duration || 0
            } catch {}
          }

          const findCachedAudioFile = () => {
            if (!fs.existsSync(cacheDir)) return null
            const files = fs.readdirSync(cacheDir)
            const match = files.find(f => f.startsWith(`${videoId}.`) && !f.endsWith('.json') && !f.endsWith('.part'))
            return match ? path.join(cacheDir, match) : null
          }

          let existingAudio = findCachedAudioFile()

          // Download audio if not cached yet
          if (!existingAudio || !fs.existsSync(metaFile)) {
            console.log(`[YouTube Server] Fetching YouTube audio for ${videoId}...`)
            const { stdout } = await execFileAsync(ytDlpPath, [
              '--no-warnings',
              '--no-simulate',
              '--no-playlist',
              '--print',
              '%(title)s###%(duration)s',
              '-f',
              'ba[ext=m4a]/ba[ext=webm]/ba',
              '-o',
              path.join(cacheDir, '%(id)s.%(ext)s'),
              `https://www.youtube.com/watch?v=${videoId}`
            ], { env: ytDlpEnv() })

            const parts = stdout.trim().split('###')
            if (parts[0]) title = parts[0]
            if (parts[1]) duration = parseFloat(parts[1]) || 0

            fs.writeFileSync(metaFile, JSON.stringify({ title, duration, videoId }), 'utf8')
            existingAudio = findCachedAudioFile()
            console.log(`[YouTube Server] Audio ready: "${title}" (${duration}s) -> ${existingAudio}`)
          } else {
            try {
              const now = new Date()
              fs.utimesSync(metaFile, now, now)
            } catch {}
          }

          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.end(
            JSON.stringify({
              success: true,
              videoId,
              title,
              duration,
              audioUrl: `/api/yt-audio?id=${videoId}`
            })
          )
        } catch (err: any) {
          console.error('[YouTube Server] Error processing request:', err)
          const rawMsg = String(err?.stderr || err?.message || '')
          const cleanError = rawMsg.includes('nodename nor servname')
            ? 'Network unavailable — check internet connection or server network permissions.'
            : (rawMsg.split('ERROR:')[1]?.trim() || 'Could not load YouTube audio for this video.')
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Access-Control-Allow-Origin', '*')
          res.end(JSON.stringify({ success: false, error: cleanError }))
        }
      })

      // 1a. Endpoints: GET /api/music/lookup?q=  |  /api/music/match?title=&artist=&duration=
      // Search, YouTube / YouTube Music playlists, and Spotify links (matched to YouTube audio)
      server.middlewares.use('/api/music', async (req, res) => {
        const parsedUrl = new URL(req.url || '', 'http://localhost')
        await ensureDirsAndBinary()
        const { status, body } = await handleMusicApi(`/api/music${parsedUrl.pathname}`, parsedUrl.searchParams, ytDlpPath)
        res.statusCode = status
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(body))
      })

      // 1b. Endpoint: GET /api/yt-recent (returns up to last 5 cached YouTube tracks)
      server.middlewares.use('/api/yt-recent', (_req, res) => {
        try {
          res.setHeader('Content-Type', 'application/json')
          res.setHeader('Access-Control-Allow-Origin', '*')
          if (!fs.existsSync(cacheDir)) {
            res.statusCode = 200
            res.end(JSON.stringify({ success: true, items: [] }))
            return
          }
          const jsonFiles = fs
            .readdirSync(cacheDir)
            .filter((f) => f.endsWith('.json'))
            .map((f) => {
              const full = path.join(cacheDir, f)
              const stat = fs.statSync(full)
              return { full, mtimeMs: stat.mtimeMs }
            })
            .sort((a, b) => b.mtimeMs - a.mtimeMs)
            .slice(0, 5)

          const items = jsonFiles
            .map((entry) => {
              try {
                const data = JSON.parse(fs.readFileSync(entry.full, 'utf8'))
                if (!data.videoId) return null
                return {
                  id: `yt-${data.videoId}`,
                  title: data.title || 'YouTube Track',
                  source: 'youtube' as const,
                  videoId: data.videoId,
                  youtubeUrl: `https://www.youtube.com/watch?v=${data.videoId}`,
                  duration: data.duration || 0,
                  isVideo: false,
                  playedAt: Math.round(entry.mtimeMs)
                }
              } catch {
                return null
              }
            })
            .filter(Boolean)

          res.statusCode = 200
          res.end(JSON.stringify({ success: true, items }))
        } catch {
          res.statusCode = 200
          res.end(JSON.stringify({ success: true, items: [] }))
        }
      })

      // 2. Endpoint: GET /api/yt-audio?id=<videoId>
      server.middlewares.use('/api/yt-audio', (req, res) => {
        try {
          const parsedUrl = new URL(req.url || '', 'http://localhost')
          const videoId = parsedUrl.searchParams.get('id')
          if (!videoId) {
            res.statusCode = 400
            res.end('Missing "id" parameter')
            return
          }

          const files = fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir) : []
          const found = files.find(f => f.startsWith(`${videoId}.`) && !f.endsWith('.json') && !f.endsWith('.part'))
          if (!found) {
            res.statusCode = 404
            res.end('Audio file not found')
            return
          }

          const audioFile = path.join(cacheDir, found)
          const ext = path.extname(audioFile).toLowerCase()
          const mimeType = ext === '.webm' ? 'audio/webm' : (ext === '.mp3' ? 'audio/mpeg' : 'audio/mp4')

          const stat = fs.statSync(audioFile)
          const range = req.headers.range

          res.setHeader('Access-Control-Allow-Origin', '*')
          res.setHeader('Accept-Ranges', 'bytes')
          res.setHeader('Content-Type', mimeType)

          if (range) {
            const parts = range.replace(/bytes=/, '').split('-')
            const start = parseInt(parts[0], 10)
            const end = parts[1] ? parseInt(parts[1], 10) : stat.size - 1
            const chunkSize = end - start + 1

            res.statusCode = 206
            res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`)
            res.setHeader('Content-Length', chunkSize)

            fs.createReadStream(audioFile, { start, end }).pipe(res)
          } else {
            res.statusCode = 200
            res.setHeader('Content-Length', stat.size)
            fs.createReadStream(audioFile).pipe(res)
          }
        } catch (err: any) {
          console.error('[YouTube Server] Error streaming audio:', err)
          res.statusCode = 500
          res.end('Internal audio streaming error')
        }
      })
    }
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), youtubeProxyPlugin()],
  server: {
    allowedHosts: true,
    watch: {
      ignored: ['**/release/**', '**/.cache/**']
    }
  },
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'vendor-three'
          }
          if (id.includes('node_modules/react') || id.includes('node_modules/lucide-react')) {
            return 'vendor-ui'
          }
        }
      }
    }
  }
})


