/**
 * VideoRecorder handles recording the WebGL Cymatics canvas
 * into a studio-grade, high-definition video stream with synchronized audio,
 * and exports it via MediaRecorder without duration limits.
 */

export type VideoQuality = '720p' | '1080p' | '4k'
export type AspectRatio = '1:1' | '16:9' | '9:16'
export type VideoFormat = 'webm' | 'mp4'

export interface RecorderOptions {
  cymaticsCanvas: HTMLCanvasElement
  audioStream: MediaStream | null
  frequency?: number
  noteName?: string
  quality?: VideoQuality
  aspectRatio?: AspectRatio
  format?: VideoFormat
  showOverlay?: boolean
  videoElement?: HTMLVideoElement | null
  onProgress?: (seconds: number) => void
  onComplete?: (blob: Blob, ext: string) => void
}

export class VideoRecorder {
  private mediaRecorder: MediaRecorder | null = null
  private chunks: Blob[] = []
  private offscreenCanvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private animFrameId: number | null = null
  private keepAliveInterval: number | null = null
  private startTime: number = 0
  private timerInterval: number | null = null
  private isRecording: boolean = false

  public startRecording(options: RecorderOptions): boolean {
    if (this.isRecording) return false

    try {
      const {
        cymaticsCanvas,
        audioStream,
        frequency,
        noteName,
        quality = '1080p',
        aspectRatio = '1:1',
        format = 'webm',
        showOverlay = true,
        onProgress,
        onComplete
      } = options

      // Width, Height, and Bitrate configured for maximum fidelity
      let width = 1440
      let height = 1440
      let bitrate = 24000000 // 24 Mbps Full HD

      if (quality === '720p') {
        bitrate = 12000000 // 12 Mbps
        if (aspectRatio === '1:1') {
          width = 720
          height = 720
        } else if (aspectRatio === '16:9') {
          width = 1280
          height = 720
        } else if (aspectRatio === '9:16') {
          width = 720
          height = 1280
        }
      } else if (quality === '1080p') {
        bitrate = 24000000 // 24 Mbps
        if (aspectRatio === '1:1') {
          width = 1440
          height = 1440
        } else if (aspectRatio === '16:9') {
          width = 1920
          height = 1080
        } else if (aspectRatio === '9:16') {
          width = 1080
          height = 1920
        }
      } else if (quality === '4k') {
        bitrate = 45000000 // 45 Mbps Ultra-HD Master Quality
        if (aspectRatio === '1:1') {
          width = 2160
          height = 2160
        } else if (aspectRatio === '16:9') {
          width = 3840
          height = 2160
        } else if (aspectRatio === '9:16') {
          width = 2160
          height = 3840
        }
      }

      this.offscreenCanvas = document.createElement('canvas')
      this.offscreenCanvas.width = width
      this.offscreenCanvas.height = height

      this.ctx = this.offscreenCanvas.getContext('2d', { alpha: false, desynchronized: true })
      if (!this.ctx) return false

      // Enable high quality bicubic smoothing
      this.ctx.imageSmoothingEnabled = true
      this.ctx.imageSmoothingQuality = 'high'

      this.chunks = []
      this.isRecording = true
      this.startTime = Date.now()

      // Compositing Loop: purely the Cymatics board and its visuals
      const drawFrame = () => {
        if (!this.isRecording || !this.ctx || !this.offscreenCanvas) return

        const ctx = this.ctx

        // 1. Dark background matching the Cymatics stage surface
        ctx.fillStyle = '#09090d'
        ctx.fillRect(0, 0, width, height)

        // 2. Draw Cymatics Plate (centered / full-bleed depending on aspect ratio)
        if (cymaticsCanvas && cymaticsCanvas.width > 0 && cymaticsCanvas.height > 0) {
          const cw = cymaticsCanvas.width
          const ch = cymaticsCanvas.height

          if (aspectRatio === '1:1') {
            // Full bleed, edge-to-edge board
            ctx.drawImage(cymaticsCanvas, 0, 0, cw, ch, 0, 0, width, height)
          } else if (aspectRatio === '16:9') {
            // Centered horizontally, full height
            const boardSize = height
            const boardX = (width - boardSize) / 2
            ctx.drawImage(cymaticsCanvas, 0, 0, cw, ch, boardX, 0, boardSize, boardSize)
          } else if (aspectRatio === '9:16') {
            // Centered vertically, full width
            const boardSize = width
            const boardY = (height - boardSize) / 2
            ctx.drawImage(cymaticsCanvas, 0, 0, cw, ch, 0, boardY, boardSize, boardSize)
          }
        }

        // 3. Optional Frequency & Watermark Badge
        if (showOverlay) {
          const scale = height / 1080
          const badgeW = Math.round(250 * scale)
          const badgeH = Math.round(36 * scale)
          const pad = Math.round(24 * scale)
          const rx = pad
          const ry = height - badgeH - pad

          ctx.fillStyle = 'rgba(9, 9, 13, 0.75)'
          if (ctx.roundRect) {
            ctx.beginPath()
            ctx.roundRect(rx, ry, badgeW, badgeH, 6 * scale)
            ctx.fill()
          } else {
            ctx.fillRect(rx, ry, badgeW, badgeH)
          }
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)'
          ctx.lineWidth = Math.max(1, Math.round(1 * scale))
          ctx.strokeRect(rx, ry, badgeW, badgeH)

          ctx.fillStyle = '#00f3ff'
          ctx.font = `600 ${Math.round(13 * scale)}px monospace`
          ctx.textAlign = 'left'
          ctx.textBaseline = 'middle'
          const freq = frequency ? Math.round(frequency) : 0
          const freqText = freq > 0 ? `${freq} Hz` : 'Cymatics'
          const noteText = noteName ? `[${noteName}]` : ''
          ctx.fillText(`GURUSHAKE • ${freqText} ${noteText}`, rx + 12 * scale, ry + badgeH / 2)
        }

        this.animFrameId = requestAnimationFrame(drawFrame)
      }

      drawFrame()

      // Backup keepalive pump: guarantees continuous frames even if tab is in background / throttled
      this.keepAliveInterval = window.setInterval(() => {
        if (this.isRecording && this.ctx && this.offscreenCanvas) {
          drawFrame()
        }
      }, 1000 / 30) // 30Hz heartbeat

      // Capture 60 FPS video stream from offscreen canvas
      const canvasStream = this.offscreenCanvas.captureStream(60)
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()]

      // Add audio tracks if available
      if (audioStream && audioStream.getAudioTracks().length > 0) {
        tracks.push(...audioStream.getAudioTracks())
      }

      const combinedStream = new MediaStream(tracks)

      // Codec prioritization:
      // In Chrome, WebM (VP9) handles hours of uninterrupted, artifact-free 4K recording.
      // (Chromium's MP4 muxer has a known issue where it stops after ~50 seconds due to moof table limits).
      // In Safari, MP4 is supported natively by AVFoundation.
      const mimeTypes = format === 'mp4'
        ? [
            'video/mp4;codecs=avc1.640028,mp4a.40.2',
            'video/mp4',
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=vp8,opus',
            'video/webm',
          ]
        : [
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=vp8,opus',
            'video/webm',
            'video/mp4;codecs=avc1,mp4a.40.2',
            'video/mp4',
          ]

      const selectedMime = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type)) || ''

      this.mediaRecorder = selectedMime
        ? new MediaRecorder(combinedStream, { mimeType: selectedMime, videoBitsPerSecond: bitrate })
        : new MediaRecorder(combinedStream)

      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          this.chunks.push(event.data)
        }
      }

      this.mediaRecorder.onerror = (event: any) => {
        console.error('MediaRecorder error event:', event.error || event)
      }

      this.mediaRecorder.onstop = () => {
        const mime = this.mediaRecorder?.mimeType || 'video/webm'
        const isMp4 = mime.toLowerCase().includes('mp4')
        const ext = isMp4 ? 'mp4' : 'webm'
        const blob = new Blob(this.chunks, { type: mime })
        if (onComplete) {
          onComplete(blob, ext)
        }
        this.cleanup()
      }

      // 1000ms chunk interval: prevents buffer fragmentation and container overflow
      this.mediaRecorder.start(1000)

      // Progress timer
      this.timerInterval = window.setInterval(() => {
        if (onProgress) {
          const elapsedSec = Math.floor((Date.now() - this.startTime) / 1000)
          onProgress(elapsedSec)
        }
      }, 1000)

      return true
    } catch (err) {
      console.error('Failed to start VideoRecorder:', err)
      this.cleanup()
      return false
    }
  }

  public stopRecording() {
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop()
      } catch (err) {
        console.warn('Error stopping MediaRecorder:', err)
        this.cleanup()
      }
    } else {
      this.cleanup()
    }
  }

  public getIsRecording(): boolean {
    return this.isRecording
  }

  private cleanup() {
    this.isRecording = false

    if (this.timerInterval !== null) {
      clearInterval(this.timerInterval)
      this.timerInterval = null
    }

    if (this.keepAliveInterval !== null) {
      clearInterval(this.keepAliveInterval)
      this.keepAliveInterval = null
    }

    if (this.animFrameId !== null) {
      cancelAnimationFrame(this.animFrameId)
      this.animFrameId = null
    }

    this.ctx = null
    this.offscreenCanvas = null
  }

  /**
   * Helper to trigger a browser file download of the recorded video blob.
   */
  public static downloadBlob(blob: Blob, filename = 'gurushake-cymatics.webm') {
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.style.display = 'none'
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    setTimeout(() => {
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    }, 100)
  }
}

export const videoRecorder = new VideoRecorder()
