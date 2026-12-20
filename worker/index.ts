// Cloudflare Worker for GuruShake:
// - GET /api/yt-search?q=<query or YouTube URL> using official YouTube Data API v3
// - Serves all other requests from Cloudflare Static Assets (dist/)

interface Env {
  YOUTUBE_API_KEY?: string
  ASSETS: {
    fetch(request: Request): Promise<Response>
  }
}

interface YouTubeSearchItem {
  id?: { videoId?: string }
  snippet?: {
    title?: string
    channelTitle?: string
    thumbnails?: {
      medium?: { url?: string }
      default?: { url?: string }
    }
  }
}

function extractYouTubeVideoId(raw: string): string | null {
  const text = raw.trim()
  if (/^[a-zA-Z0-9_-]{11}$/.test(text) && !/\s/.test(text)) {
    return text
  }
  const match = text.match(/^.*(?:youtu\.be\/|v\/|u\/\w\/|embed\/|watch\?v=|&v=|shorts\/)([a-zA-Z0-9_-]{11})(?:[&#?].*)?$/)
  return match ? match[1] : null
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      ...extraHeaders,
    },
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    if (url.pathname === '/api/yt-search') {
      if (request.method !== 'GET') {
        return jsonResponse({ success: false, error: 'Method not allowed' }, 405)
      }

      const rawQuery = (url.searchParams.get('q') || '').trim()
      if (!rawQuery) {
        return jsonResponse({ success: false, error: 'Enter a song name or YouTube link' }, 400)
      }
      if (rawQuery.length > 140) {
        return jsonResponse({ success: false, error: 'Search query is too long' }, 400)
      }

      // Direct YouTube URL or 11-char video ID: no API quota needed
      const directVideoId = extractYouTubeVideoId(rawQuery)
      if (directVideoId) {
        return jsonResponse(
          {
            success: true,
            kind: 'track',
            track: {
              source: 'youtube',
              videoId: directVideoId,
              title: 'YouTube Video',
              artist: 'YouTube',
              thumbnail: `https://i.ytimg.com/vi/${directVideoId}/mqdefault.jpg`,
            },
          },
          200,
          { 'Cache-Control': 'public, max-age=3600' }
        )
      }

      if (!env.YOUTUBE_API_KEY) {
        return jsonResponse(
          { success: false, error: 'YouTube search is not configured yet on this deployment.' },
          503
        )
      }

      // Edge cache lookup (6 hours) to conserve free YouTube Data API v3 quota
      const normalizedKey = rawQuery.toLowerCase().replace(/\s+/g, ' ')
      const cacheKey = new Request(`https://gurushake.internal/yt-search?q=${encodeURIComponent(normalizedKey)}`)
      const cache = (caches as unknown as { default?: Cache }).default
      if (cache) {
        const cached = await cache.match(cacheKey)
        if (cached) return cached
      }

      const ytUrl = new URL('https://www.googleapis.com/youtube/v3/search')
      ytUrl.searchParams.set('part', 'snippet')
      ytUrl.searchParams.set('type', 'video')
      ytUrl.searchParams.set('videoEmbeddable', 'true')
      ytUrl.searchParams.set('maxResults', '8')
      ytUrl.searchParams.set('q', rawQuery)
      ytUrl.searchParams.set('key', env.YOUTUBE_API_KEY)

      let ytRes: Response
      try {
        ytRes = await fetch(ytUrl.toString())
      } catch {
        return jsonResponse({ success: false, error: 'Could not reach YouTube search right now.' }, 502)
      }

      if (ytRes.status === 403 || ytRes.status === 429) {
        return jsonResponse(
          { success: false, error: 'Daily YouTube search limit reached. Paste a YouTube link directly or use local files!' },
          429
        )
      }

      if (!ytRes.ok) {
        return jsonResponse({ success: false, error: `YouTube search failed (${ytRes.status})` }, 502)
      }

      const data = (await ytRes.json()) as { items?: YouTubeSearchItem[] }
      const results = (data.items || [])
        .map((item) => {
          const videoId = item.id?.videoId
          if (!videoId || !/^[a-zA-Z0-9_-]{11}$/.test(videoId)) return null
          return {
            source: 'youtube' as const,
            videoId,
            title: decodeHtmlEntities(item.snippet?.title || 'Untitled'),
            artist: decodeHtmlEntities(item.snippet?.channelTitle || ''),
            thumbnail: item.snippet?.thumbnails?.medium?.url || `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
          }
        })
        .filter(Boolean)

      const response = jsonResponse(
        {
          success: true,
          kind: 'search',
          query: rawQuery,
          results,
        },
        200,
        { 'Cache-Control': 'public, max-age=21600' }
      )

      if (cache && results.length > 0) {
        await cache.put(cacheKey, response.clone())
      }

      return response
    }

    return env.ASSETS.fetch(request)
  },
}
