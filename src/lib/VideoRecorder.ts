/**
 * VideoRecorder handles compositing the video player and WebGL Cymatics canvas
 * into a single unified video stream with synchronized audio, and exports it via MediaRecorder.
 */

export interface RecorderOptions {
  videoElement: HTMLVideoElement | null
  cymaticsCanvas: HTMLCanvasElement
  audioStream: MediaStream | null
  frequency?: number
  noteName?: string
  onProgress?: (seconds: number) => void
  onComplete?: (blob: Blob) => void
}

export class VideoRecorder {
  private mediaRecorder: MediaRecorder | null = null
  private chunks: Blob[] = []
  private offscreenCanvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private animFrameId: number | null = null
  private startTime: number = 0
  private timerInterval: number | null = null
  private isRecording: boolean = false

  public startRecording(options: RecorderOptions): boolean {
    if (this.isRecording) return false

    try {
      const { videoElement, cymaticsCanvas, audioStream, onProgress, onComplete } = options

      // Width and Height for composite video (720x1080 stacked layout)
      const width = 720
      const height = 1080

      this.offscreenCanvas = document.createElement('canvas')
      this.offscreenCanvas.width = width
      this.offscreenCanvas.height = height

      this.ctx = this.offscreenCanvas.getContext('2d', { alpha: false })
      if (!this.ctx) return false

      this.chunks = []
      this.isRecording = true
      this.startTime = Date.now()

      // Compositing Loop
      const drawFrame = () => {
        if (!this.isRecording || !this.ctx || !this.offscreenCanvas) return

        const ctx = this.ctx
        // 1. Dark Background
        ctx.fillStyle = '#050505'
        ctx.fillRect(0, 0, width, height)

        const halfHeight = height / 2

        // 2. Top Half: Draw Video (if available)
        if (videoElement && videoElement.readyState >= 2) {
          const vw = videoElement.videoWidth || 640
          const vh = videoElement.videoHeight || 360
          const videoAspect = vw / vh
          const targetAspect = width / halfHeight

          let dw = width
          let dh = halfHeight
          let dx = 0
          let dy = 0

          if (videoAspect > targetAspect) {
            // Video is wider than target area (letterbox top/bottom)
            dh = width / videoAspect
            dy = (halfHeight - dh) / 2
          } else {
            // Video is taller than target area (pillarbox sides)
            dw = halfHeight * videoAspect
            dx = (width - dw) / 2
          }

          ctx.drawImage(videoElement, dx, dy, dw, dh)
        } else {
          // Placeholder gradient if no video
          const grad = ctx.createLinearGradient(0, 0, width, halfHeight)
          grad.addColorStop(0, '#0a0a0a')
          grad.addColorStop(1, '#151515')
          ctx.fillStyle = grad
          ctx.fillRect(0, 0, width, halfHeight)

          ctx.fillStyle = '#666666'
          ctx.font = 'bold 24px sans-serif'
          ctx.textAlign = 'center'
          ctx.fillText('Audio Track Visualizer', width / 2, halfHeight / 2)
        }

        // 3. Middle Accent Divider
        ctx.fillStyle = 'rgba(255, 255, 255, 0.15)'
        ctx.fillRect(0, halfHeight - 1, width, 2)

        // 4. Bottom Half: Draw Cymatics Plate
        if (cymaticsCanvas) {
          const cw = cymaticsCanvas.width || 500
          const ch = cymaticsCanvas.height || 500
          const size = Math.min(width - 40, halfHeight - 40)
          const cx = (width - size) / 2
          const cy = halfHeight + (halfHeight - size) / 2

          ctx.drawImage(cymaticsCanvas, 0, 0, cw, ch, cx, cy, size, size)
        }

        // 5. Overlay Watermark & Frequency Info
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'
        ctx.fillRect(16, height - 52, 260, 36)
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)'
        ctx.strokeRect(16, height - 52, 260, 36)

        ctx.fillStyle = '#00f3ff'
        ctx.font = 'bold 15px monospace'
        ctx.textAlign = 'left'
        const freqText = options.frequency ? `${options.frequency} Hz` : 'Cymatics Sync'
        const noteText = options.noteName ? `[${options.noteName}]` : ''
        ctx.fillText(`GURUSHAKE • ${freqText} ${noteText}`, 26, height - 28)

        this.animFrameId = requestAnimationFrame(drawFrame)
      }

      drawFrame()

      // Capture 30 FPS video stream from offscreen canvas
      const canvasStream = this.offscreenCanvas.captureStream(30)
      const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()]

      // Add audio tracks if available
      if (audioStream && audioStream.getAudioTracks().length > 0) {
        tracks.push(...audioStream.getAudioTracks())
      }

      const combinedStream = new MediaStream(tracks)

      // Find supported mime type
      const mimeTypes = [
        'video/webm;codecs=vp9,opus',
        'video/webm;codecs=vp8,opus',
        'video/webm',
        'video/mp4',
      ]
      const selectedMime = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type)) || ''

      this.mediaRecorder = selectedMime
        ? new MediaRecorder(combinedStream, { mimeType: selectedMime, videoBitsPerSecond: 3500000 })
        : new MediaRecorder(combinedStream)

      this.mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          this.chunks.push(event.data)
        }
      }

      this.mediaRecorder.onstop = () => {
        const mime = this.mediaRecorder?.mimeType || 'video/webm'
        const blob = new Blob(this.chunks, { type: mime })
        if (onComplete) {
          onComplete(blob)
        }
        this.cleanup()
      }

      this.mediaRecorder.start(250) // Chunk every 250ms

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
      this.mediaRecorder.stop()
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
  public static downloadBlob(blob: Blob, filename = 'gurushake-synced-video.webm') {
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
