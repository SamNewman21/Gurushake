import { app, BrowserWindow, ipcMain, session, shell } from 'electron'
import http from 'node:http'
import path from 'node:path'
import fs from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { handleMusicApi, ytDlpEnv } from './musicLookup.mjs'

const execFileAsync = promisify(execFile)
const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..')

// Chromium GPU & Steam Overlay performance switches
app.commandLine.appendSwitch('ignore-gpu-blocklist')
app.commandLine.appendSwitch('enable-gpu-rasterization')
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

function extractVideoId(url) {
  const trimmed = (url || '').trim()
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

function getStoragePaths() {
  const userDataDir = app.getPath('userData')
  const isPackaged = app.isPackaged

  // In local desktop dev/unpacked mode, reuse the project's .cache and bin/yt-dlp if present
  const localCacheDir = path.join(projectRoot, '.cache')
  const cacheDir = !isPackaged && fs.existsSync(projectRoot)
    ? localCacheDir
    : path.join(userDataDir, 'yt-cache')

  const binaryName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'
  const candidateBins = [
    !isPackaged ? path.join(projectRoot, 'bin', binaryName) : null,
    isPackaged ? path.join(process.resourcesPath, 'bin', binaryName) : null,
    path.join(userDataDir, 'bin', binaryName)
  ].filter(Boolean)

  const existingBin = candidateBins.find((p) => fs.existsSync(p))
  const targetBin = existingBin || candidateBins[candidateBins.length - 1]

  return {
    cacheDir,
    ytDlpPath: targetBin,
    binDir: path.dirname(targetBin)
  }
}

async function ensureDirsAndBinary() {
  const { cacheDir, ytDlpPath, binDir } = getStoragePaths()
  if (!fs.existsSync(binDir)) fs.mkdirSync(binDir, { recursive: true })
  if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true })

  if (!fs.existsSync(ytDlpPath)) {
    const downloadUrl =
      process.platform === 'win32'
        ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe'
        : process.platform === 'darwin'
          ? 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos'
          : 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp'

    console.log('[GuruShake Desktop] Downloading yt-dlp binary...')
    const res = await fetch(downloadUrl)
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${res.statusText}`)
    }
    const buffer = Buffer.from(await res.arrayBuffer())
    fs.writeFileSync(ytDlpPath, buffer, { mode: 0o755 })
    console.log('[GuruShake Desktop] yt-dlp binary ready at', ytDlpPath)
  }

  return { cacheDir, ytDlpPath }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.mp4': 'video/mp4',
  '.webm': 'audio/webm'
}

/**
 * Starts the embedded GuruShake Desktop HTTP server that handles:
 * - /api/yt-load
 * - /api/yt-recent
 * - /api/yt-audio
 * - Static production assets from dist/
 */
function startLocalDesktopServer() {
  const distDir = path.join(projectRoot, 'dist')

  return new Promise((resolve, reject) => {
    const server = http.createServer(async (req, res) => {
      try {
        const parsedUrl = new URL(req.url || '/', 'http://127.0.0.1')
        const pathname = parsedUrl.pathname

        // 1. GET /api/yt-load?url=<url>
        if (pathname === '/api/yt-load') {
          const rawUrl = parsedUrl.searchParams.get('url')
          if (!rawUrl) {
            res.writeHead(400, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ success: false, error: 'Missing "url" parameter' }))
            return
          }

          const videoId = extractVideoId(rawUrl)
          if (!videoId) {
            res.writeHead(400, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ success: false, error: 'Invalid YouTube URL or Video ID' }))
            return
          }

          const { cacheDir, ytDlpPath } = await ensureDirsAndBinary()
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
            const match = files.find(
              (f) => f.startsWith(`${videoId}.`) && !f.endsWith('.json') && !f.endsWith('.part')
            )
            return match ? path.join(cacheDir, match) : null
          }

          let existingAudio = findCachedAudioFile()

          if (!existingAudio || !fs.existsSync(metaFile)) {
            console.log(`[GuruShake Desktop] Fetching YouTube audio for ${videoId}...`)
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
          } else {
            try {
              const now = new Date()
              fs.utimesSync(metaFile, now, now)
            } catch {}
          }

          res.writeHead(200, { 'Content-Type': 'application/json' })
          res.end(
            JSON.stringify({
              success: true,
              videoId,
              title,
              duration,
              audioUrl: `/api/yt-audio?id=${videoId}`
            })
          )
          return
        }

        // 1b. GET /api/music/lookup?q=  |  /api/music/match?title=&artist=&duration=
        if (pathname === '/api/music/lookup' || pathname === '/api/music/match') {
          const { ytDlpPath } = await ensureDirsAndBinary()
          const { status, body } = await handleMusicApi(pathname, parsedUrl.searchParams, ytDlpPath)
          res.writeHead(status, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify(body))
          return
        }

        // 2. GET /api/yt-recent
        if (pathname === '/api/yt-recent') {
          const { cacheDir } = getStoragePaths()
          res.setHeader('Content-Type', 'application/json')
          if (!fs.existsSync(cacheDir)) {
            res.writeHead(200)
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
                  source: 'youtube',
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

          res.writeHead(200)
          res.end(JSON.stringify({ success: true, items }))
          return
        }

        // 3. GET /api/yt-audio?id=<videoId>
        if (pathname === '/api/yt-audio') {
          const videoId = parsedUrl.searchParams.get('id')
          if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
            res.writeHead(400, { 'Content-Type': 'text/plain' })
            res.end('Invalid or missing "id" parameter')
            return
          }

          const { cacheDir } = getStoragePaths()
          const files = fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir) : []
          const found = files.find(
            (f) => f.startsWith(`${videoId}.`) && !f.endsWith('.json') && !f.endsWith('.part')
          )
          if (!found) {
            res.writeHead(404)
            res.end('Audio file not found')
            return
          }

          const audioFile = path.join(cacheDir, found)
          const ext = path.extname(audioFile).toLowerCase()
          const mimeType = ext === '.webm' ? 'audio/webm' : ext === '.mp3' ? 'audio/mpeg' : 'audio/mp4'
          const stat = fs.statSync(audioFile)
          const range = req.headers.range

          res.setHeader('Accept-Ranges', 'bytes')
          res.setHeader('Content-Type', mimeType)

          if (range) {
            const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
            if (!match || (match[1] === '' && match[2] === '')) {
              res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
              res.end()
              return
            }

            let start
            let end
            if (match[1] === '') {
              const suffixLength = parseInt(match[2], 10)
              if (!Number.isInteger(suffixLength) || suffixLength <= 0) {
                res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
                res.end()
                return
              }
              start = Math.max(0, stat.size - suffixLength)
              end = stat.size - 1
            } else {
              start = parseInt(match[1], 10)
              end = match[2] ? parseInt(match[2], 10) : stat.size - 1
            }

            if (
              !Number.isInteger(start) ||
              !Number.isInteger(end) ||
              start < 0 ||
              end < start ||
              start >= stat.size
            ) {
              res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` })
              res.end()
              return
            }

            end = Math.min(end, stat.size - 1)
            const chunkSize = end - start + 1

            res.writeHead(206, {
              'Content-Range': `bytes ${start}-${end}/${stat.size}`,
              'Content-Length': chunkSize
            })
            fs.createReadStream(audioFile, { start, end }).pipe(res)
          } else {
            res.writeHead(200, { 'Content-Length': stat.size })
            fs.createReadStream(audioFile).pipe(res)
          }
          return
        }

        // 4. Static Asset Server for production dist/
        let decodedPath
        try {
          decodedPath = decodeURIComponent(pathname)
        } catch {
          res.writeHead(400, { 'Content-Type': 'text/plain' })
          res.end('Bad Request')
          return
        }

        const resolvedDist = path.resolve(distDir)
        const relPath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^[/\\]+/, '')
        let filePath = path.resolve(resolvedDist, relPath)
        if (filePath !== resolvedDist && !filePath.startsWith(resolvedDist + path.sep)) {
          res.writeHead(403, { 'Content-Type': 'text/plain' })
          res.end('Forbidden')
          return
        }
        if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
          filePath = path.join(resolvedDist, 'index.html')
        }

        if (fs.existsSync(filePath)) {
          const ext = path.extname(filePath).toLowerCase()
          const contentType = MIME_TYPES[ext] || 'application/octet-stream'
          res.writeHead(200, { 'Content-Type': contentType })
          fs.createReadStream(filePath).pipe(res)
        } else {
          res.writeHead(404, { 'Content-Type': 'text/plain' })
          res.end('Not Found. Run "npm run build" before launching production desktop mode.')
        }
      } catch (err) {
        console.error('[GuruShake Desktop Server Error]:', err)
        if (!res.headersSent) {
          res.writeHead(500, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ success: false, error: err?.message || 'Internal Server Error' }))
        }
      }
    })

    // Try fixed loopback port 5178 first so localStorage/IndexedDB origin stays constant across launches
    server.once('error', () => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address()
        resolve({ server, port: addr.port })
      })
    })

    server.listen(5178, '127.0.0.1', () => {
      const addr = server.address()
      resolve({ server, port: addr.port })
    })
  })
}

let mainWindow = null

function broadcastWindowState() {
  if (!mainWindow || mainWindow.isDestroyed()) return
  mainWindow.webContents.send('desktop:window-state', {
    isFullscreen: mainWindow.isFullScreen(),
    isAlwaysOnTop: mainWindow.isAlwaysOnTop()
  })
}

async function createMainWindow(serverUrl) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    title: 'GuruShake — Cymatics & Frequency Studio',
    backgroundColor: '#09090d',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  })

  mainWindow.on('enter-full-screen', broadcastWindowState)
  mainWindow.on('leave-full-screen', broadcastWindowState)
  mainWindow.on('always-on-top-changed', broadcastWindowState)

  // Open external links in the user's default OS browser instead of spawning Electron windows
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  const devUrl = process.env.GURUSHAKE_DEV_URL
  if (devUrl) {
    await mainWindow.loadURL(devUrl)
  } else {
    await mainWindow.loadURL(serverUrl)
  }
}

app.whenReady().then(async () => {
  // Automatically allow microphone & audio capture permissions inside the desktop app
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    const allowedPermissions = ['media', 'audioCapture', 'fullscreen', 'pointerLock']
    callback(allowedPermissions.includes(permission))
  })

  ipcMain.handle('desktop:toggle-fullscreen', () => {
    if (!mainWindow) return false
    const next = !mainWindow.isFullScreen()
    mainWindow.setFullScreen(next)
    broadcastWindowState()
    return next
  })

  ipcMain.handle('desktop:toggle-always-on-top', () => {
    if (!mainWindow) return false
    const next = !mainWindow.isAlwaysOnTop()
    mainWindow.setAlwaysOnTop(next, 'floating')
    broadcastWindowState()
    return next
  })

  ipcMain.handle('desktop:get-window-state', () => {
    if (!mainWindow) return { isFullscreen: false, isAlwaysOnTop: false }
    return {
      isFullscreen: mainWindow.isFullScreen(),
      isAlwaysOnTop: mainWindow.isAlwaysOnTop()
    }
  })

  ipcMain.handle('desktop:quit', () => {
    app.quit()
  })

  const { port } = await startLocalDesktopServer()
  const serverUrl = `http://127.0.0.1:${port}`
  console.log(`[GuruShake Desktop] Local engine running at ${serverUrl}`)

  await createMainWindow(serverUrl)

  app.on('activate', async () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      await createMainWindow(serverUrl)
    }
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})
