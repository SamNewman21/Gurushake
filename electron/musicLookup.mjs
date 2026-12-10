// Shared music lookup for the Vite dev server and the Electron desktop server.
// - Search YouTube by text
// - Expand YouTube / YouTube Music playlists & albums into a queue
// - Resolve Spotify track / album / playlist links (public page metadata, no login)
//   and match each song to a YouTube upload that GuruShake can play and analyse.
import { execFile } from 'node:child_process'
import fs from 'node:fs'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

const SEARCH_LIMIT = 8
const PLAYLIST_LIMIT = 100
const SPOTIFY_LIST_LIMIT = 50
const SPOTIFY_FETCH_CONCURRENCY = 6
// Spotify serves server-rendered song metadata to simple clients (a full desktop-browser UA
// gets a JavaScript shell without it), so identify honestly as GuruShake.
const SPOTIFY_UA = 'GuruShake/1.0'

// The standalone yt-dlp binary ships without a CA bundle on macOS; point it at the system
// certificates so HTTPS stays verified.
export function ytDlpEnv() {
  if (process.platform === 'darwin' && !process.env.SSL_CERT_FILE && fs.existsSync('/etc/ssl/cert.pem')) {
    return { ...process.env, SSL_CERT_FILE: '/etc/ssl/cert.pem' }
  }
  return process.env
}

async function runYtDlpJsonLines(ytDlpPath, args) {
  const { stdout } = await execFileAsync(ytDlpPath, ['--no-warnings', '--flat-playlist', '--dump-json', ...args], {
    env: ytDlpEnv(),
    maxBuffer: 32 * 1024 * 1024,
    timeout: 60000,
  })
  return stdout
    .split('\n')
    .filter((line) => line.trim().startsWith('{'))
    .map((line) => {
      try {
        return JSON.parse(line)
      } catch {
        return null
      }
    })
    .filter(Boolean)
}

function toTrack(entry) {
  return {
    source: 'youtube',
    videoId: entry.id,
    title: entry.title || 'Untitled',
    artist: entry.channel || entry.uploader || '',
    duration: typeof entry.duration === 'number' ? Math.round(entry.duration) : 0,
    thumbnail: `https://i.ytimg.com/vi/${entry.id}/mqdefault.jpg`,
  }
}

export async function searchYouTube(ytDlpPath, query, limit = SEARCH_LIMIT) {
  const entries = await runYtDlpJsonLines(ytDlpPath, [`ytsearch${limit}:${query}`])
  return entries.filter((e) => e.id && e.id.length === 11).map(toTrack)
}

export async function getYouTubePlaylist(ytDlpPath, url) {
  const entries = await runYtDlpJsonLines(ytDlpPath, ['--playlist-end', String(PLAYLIST_LIMIT), url])
  const items = entries
    .filter((e) => e.id && e.id.length === 11 && e.title !== '[Private video]' && e.title !== '[Deleted video]')
    .map(toTrack)
  const title = entries[0]?.playlist_title || entries[0]?.playlist || 'YouTube Playlist'
  return { title, items }
}

// ---------------------------------------------------------------------------
// Spotify (public page metadata only)
// ---------------------------------------------------------------------------

function decodeHtml(text) {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

function metaContent(html, key) {
  const re = new RegExp(`<meta (?:property|name)="${key}" content="([^"]*)"`, 'i')
  const m = html.match(re)
  return m ? decodeHtml(m[1]) : ''
}

function cleanSpotifyUrl(url) {
  const m = String(url).match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([A-Za-z0-9]+)/i)
  return m ? { kind: m[1].toLowerCase(), id: m[2], url: `https://open.spotify.com/${m[1].toLowerCase()}/${m[2]}` } : null
}

async function fetchSpotifyPage(url) {
  const res = await fetch(url, { headers: { 'User-Agent': SPOTIFY_UA, 'Accept-Language': 'en' } })
  if (!res.ok) throw new Error(`Spotify returned ${res.status}`)
  return res.text()
}

async function getSpotifyTrack(url) {
  const html = await fetchSpotifyPage(url)
  const title = metaContent(html, 'og:title')
  const artist =
    metaContent(html, 'music:musician_description') || metaContent(html, 'og:description').split(' · ')[0] || ''
  const duration = parseInt(metaContent(html, 'music:duration'), 10) || 0
  if (!title) throw new Error('Could not read this Spotify track')
  return { source: 'spotify', spotifyUrl: url, title, artist, duration, thumbnail: metaContent(html, 'og:image') }
}

async function mapWithConcurrency(items, limit, fn) {
  const results = new Array(items.length)
  let next = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      try {
        results[i] = await fn(items[i])
      } catch {
        results[i] = null
      }
    }
  })
  await Promise.all(workers)
  return results.filter(Boolean)
}

async function getSpotifyList(url) {
  const html = await fetchSpotifyPage(url)
  const title =
    (metaContent(html, 'og:title') || 'Spotify')
      .replace(/^Listen to\s+/i, '')
      .replace(/\s*\|\s*Spotify.*$/i, '')
      .trim() || 'Spotify'
  const trackUrls = [...html.matchAll(/<meta name="music:song" content="([^"]+)"/g)]
    .map((m) => cleanSpotifyUrl(m[1])?.url)
    .filter(Boolean)
    .slice(0, SPOTIFY_LIST_LIMIT)
  if (!trackUrls.length) throw new Error('No songs found in this Spotify link')
  const items = await mapWithConcurrency(trackUrls, SPOTIFY_FETCH_CONCURRENCY, getSpotifyTrack)
  return { title, items }
}

// Pick the YouTube upload that best matches a Spotify song: close duration, official audio first.
export async function matchToYouTube(ytDlpPath, { title, artist, duration }) {
  const results = await searchYouTube(ytDlpPath, `${artist} ${title} audio`.trim(), 6)
  if (!results.length) throw new Error(`No YouTube match for "${title}"`)
  const lowerTitle = String(title).toLowerCase()
  const score = (r) => {
    const t = r.title.toLowerCase()
    let s = 0
    if (duration > 0 && r.duration > 0) s -= Math.min(60, Math.abs(r.duration - duration)) * 1.5
    if (r.artist.toLowerCase().endsWith(' - topic')) s += 25
    if (/official audio|audio/.test(t)) s += 12
    if (t.includes(lowerTitle)) s += 10
    if (/live|cover|remix|sped up|slowed|karaoke|8d|nightcore/.test(t) && !/live|remix/.test(lowerTitle)) s -= 30
    return s
  }
  const best = [...results].sort((a, b) => score(b) - score(a))[0]
  return best
}

// ---------------------------------------------------------------------------
// Input classification + request handling
// ---------------------------------------------------------------------------

function classifyInput(raw) {
  const text = String(raw || '').trim()
  const spotify = cleanSpotifyUrl(text)
  if (spotify) return { type: spotify.kind === 'track' ? 'spotify-track' : 'spotify-list', url: spotify.url }

  if (/^https?:\/\//i.test(text) || /(youtube\.com|youtu\.be)\//i.test(text)) {
    const withProto = /^https?:\/\//i.test(text) ? text : `https://${text}`
    let u
    try {
      u = new URL(withProto)
    } catch {
      return { type: 'search', query: text }
    }
    const host = u.hostname.replace(/^www\./, '')
    if (/(^|\.)youtube\.com$|^youtu\.be$/.test(host)) {
      const list = u.searchParams.get('list')
      const videoId =
        host === 'youtu.be' ? u.pathname.slice(1, 12) : u.searchParams.get('v') || (u.pathname.match(/\/(?:shorts|embed|v)\/([\w-]{11})/) || [])[1]
      // Explicit playlist / album pages become a queue; a watch link plays that one song
      if (u.pathname.startsWith('/playlist') && list) return { type: 'playlist', url: `https://www.youtube.com/playlist?list=${list}` }
      if (u.pathname.startsWith('/browse/') && host.startsWith('music.')) return { type: 'playlist', url: u.href }
      if (videoId && videoId.length === 11) return { type: 'video', videoId }
    }
    return { type: 'unsupported' }
  }
  if (/^[\w-]{11}$/.test(text) && /[A-Z0-9_-]/.test(text) && !/\s/.test(text)) return { type: 'video', videoId: text }
  return { type: 'search', query: text }
}

/**
 * Handles GET /api/music/lookup?q=... and GET /api/music/match?title=&artist=&duration=
 * Returns { status, body } for the caller to send as JSON.
 */
export async function handleMusicApi(pathname, searchParams, ytDlpPath) {
  try {
    if (pathname.endsWith('/match')) {
      const title = searchParams.get('title') || ''
      if (!title) return { status: 400, body: { success: false, error: 'Missing "title"' } }
      const match = await matchToYouTube(ytDlpPath, {
        title,
        artist: searchParams.get('artist') || '',
        duration: parseInt(searchParams.get('duration') || '0', 10) || 0,
      })
      return { status: 200, body: { success: true, track: match } }
    }

    const q = searchParams.get('q') || ''
    if (!q.trim()) return { status: 400, body: { success: false, error: 'Type a song name or paste a link' } }
    const input = classifyInput(q)

    switch (input.type) {
      case 'video':
        return { status: 200, body: { success: true, kind: 'track', track: { source: 'youtube', videoId: input.videoId } } }
      case 'playlist': {
        const { title, items } = await getYouTubePlaylist(ytDlpPath, input.url)
        if (!items.length) return { status: 404, body: { success: false, error: 'That playlist is empty or private' } }
        return { status: 200, body: { success: true, kind: 'queue', title, items } }
      }
      case 'spotify-track': {
        const song = await getSpotifyTrack(input.url)
        return { status: 200, body: { success: true, kind: 'queue', title: `${song.title} — ${song.artist}`, items: [song] } }
      }
      case 'spotify-list': {
        const { title, items } = await getSpotifyList(input.url)
        return { status: 200, body: { success: true, kind: 'queue', title, items } }
      }
      case 'search': {
        const results = await searchYouTube(ytDlpPath, input.query)
        return { status: 200, body: { success: true, kind: 'search', query: input.query, results } }
      }
      default:
        return {
          status: 400,
          body: { success: false, error: 'Paste a YouTube, YouTube Music or Spotify link, or type a song name' },
        }
    }
  } catch (err) {
    const raw = String(err?.stderr || err?.message || err)
    const msg = raw.includes('nodename nor servname') || raw.includes('ENOTFOUND')
      ? 'Network unavailable — check your internet connection.'
      : raw.split('ERROR:')[1]?.trim().split('\n')[0] || raw.split('\n')[0] || 'Lookup failed'
    console.error('[GuruShake Music] Lookup failed:', raw.split('\n')[0])
    return { status: 500, body: { success: false, error: msg } }
  }
}
