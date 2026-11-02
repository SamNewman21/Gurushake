export interface SongHistoryItem {
  id: string
  title: string
  source: 'youtube' | 'file'
  youtubeUrl?: string
  videoId?: string
  duration: number
  isVideo?: boolean
  mimeType?: string
  fileName?: string
  playedAt: number
}

const STORAGE_KEY = 'gurushake_song_history_v1'
const DB_NAME = 'gurushake_media_history_db'
const STORE_NAME = 'song_blobs'
export const MAX_SONG_HISTORY = 5

function openHistoryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB not supported'))
      return
    }
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME)
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function storeBlobInDb(id: string, blob: Blob): Promise<void> {
  try {
    const db = await openHistoryDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(blob, id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch (err) {
    console.warn('[SongHistory] Could not cache file blob in IndexedDB:', err)
  }
}

async function deleteBlobFromDb(id: string): Promise<void> {
  try {
    const db = await openHistoryDb()
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).delete(id)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
    db.close()
  } catch {}
}

async function pruneUnusedBlobs(activeIds: Set<string>): Promise<void> {
  try {
    const db = await openHistoryDb()
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      const store = tx.objectStore(STORE_NAME)
      const keysReq = store.getAllKeys()
      keysReq.onsuccess = () => {
        const keys = keysReq.result as string[]
        keys.forEach((k) => {
          if (!activeIds.has(String(k))) {
            store.delete(k)
          }
        })
      }
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
    })
    db.close()
  } catch {}
}

export async function getLocalFileFromHistory(item: SongHistoryItem): Promise<File | null> {
  try {
    const db = await openHistoryDb()
    const blob = await new Promise<Blob | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(item.id)
      req.onsuccess = () => resolve(req.result as Blob | undefined)
      req.onerror = () => reject(req.error)
    })
    db.close()
    if (!blob) return null
    return new File([blob], item.fileName || item.title, {
      type: item.mimeType || blob.type || 'audio/mpeg'
    })
  } catch {
    return null
  }
}

export function loadSongHistory(): SongHistoryItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.slice(0, MAX_SONG_HISTORY)
  } catch {
    return []
  }
}

export function saveSongHistory(items: SongHistoryItem[]): SongHistoryItem[] {
  const trimmed = items.slice(0, MAX_SONG_HISTORY)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed))
  } catch {}
  return trimmed
}

export function recordYoutubeSong(
  current: SongHistoryItem[],
  videoId: string,
  title: string,
  duration: number
): SongHistoryItem[] {
  const id = `yt-${videoId}`
  const entry: SongHistoryItem = {
    id,
    title: title || 'YouTube Track',
    source: 'youtube',
    videoId,
    youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
    duration: duration || 0,
    isVideo: false,
    playedAt: Date.now()
  }
  const filtered = current.filter((item) => item.id !== id && item.videoId !== videoId)
  const next = saveSongHistory([entry, ...filtered])
  const activeFileIds = new Set(next.filter((i) => i.source === 'file').map((i) => i.id))
  void pruneUnusedBlobs(activeFileIds)
  return next
}

export async function recordLocalFileSong(
  current: SongHistoryItem[],
  file: File,
  duration: number,
  isVideo: boolean
): Promise<SongHistoryItem[]> {
  const cleanTitle = file.name.replace(/\.[^/.]+$/, '') || file.name
  const id = `file-${file.name}-${file.size}`
  const entry: SongHistoryItem = {
    id,
    title: cleanTitle,
    fileName: file.name,
    source: 'file',
    duration: duration || 0,
    isVideo,
    mimeType: file.type,
    playedAt: Date.now()
  }
  await storeBlobInDb(id, file)
  const filtered = current.filter((item) => item.id !== id)
  const next = saveSongHistory([entry, ...filtered])
  const activeFileIds = new Set(next.filter((i) => i.source === 'file').map((i) => i.id))
  await pruneUnusedBlobs(activeFileIds)
  return next
}

export async function removeSongHistoryItem(
  current: SongHistoryItem[],
  id: string
): Promise<SongHistoryItem[]> {
  const target = current.find((i) => i.id === id)
  if (target?.source === 'file') {
    await deleteBlobFromDb(id)
  }
  const next = current.filter((i) => i.id !== id)
  return saveSongHistory(next)
}
