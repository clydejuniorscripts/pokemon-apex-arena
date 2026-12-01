// Studio recording: the battle canvas (with the broadcast overlay drawn on it) + the game's audio → a video file.
// Runs in real time with MediaRecorder. Prefers MP4/H.264 (Chrome, Edge, Safari) and falls back to WebM.

const TYPES = [
  'video/mp4;codecs=avc1.640033,mp4a.40.2',
  'video/mp4;codecs=avc1.4d0033,mp4a.40.2',
  'video/mp4',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
];

export function recordingSupported(): boolean {
  return typeof MediaRecorder !== 'undefined' && typeof HTMLCanvasElement.prototype.captureStream === 'function';
}

export class Recorder {
  readonly mimeType: string;
  private rec: MediaRecorder;
  private chunks: Blob[] = [];
  private stream: MediaStream;
  private startedAt = 0;

  constructor(canvas: HTMLCanvasElement, audio: MediaStream | null, size: { width: number; height: number }) {
    this.stream = canvas.captureStream(60);
    for (const t of audio?.getAudioTracks() ?? []) this.stream.addTrack(t);
    this.mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) ?? '';
    // ~16 Mbps for 1080p60 (YouTube recommends 12 Mbps for 1080p60 uploads)
    const pixels = size.width * size.height;
    this.rec = new MediaRecorder(this.stream, {
      mimeType: this.mimeType || undefined,
      videoBitsPerSecond: Math.round((16_000_000 * pixels) / (1920 * 1080)),
      audioBitsPerSecond: 192_000,
    });
    this.rec.ondataavailable = (e) => {
      if (e.data.size) this.chunks.push(e.data);
    };
  }

  get extension(): 'mp4' | 'webm' {
    return this.mimeType.startsWith('video/mp4') ? 'mp4' : 'webm';
  }

  get seconds(): number {
    return this.startedAt ? (performance.now() - this.startedAt) / 1000 : 0;
  }

  start() {
    this.startedAt = performance.now();
    this.rec.start(1000);
  }

  stop(): Promise<Blob> {
    return new Promise((res) => {
      if (this.rec.state === 'inactive') {
        res(new Blob(this.chunks, { type: this.mimeType || 'video/webm' }));
        return;
      }
      this.rec.onstop = () => {
        for (const t of this.stream.getVideoTracks()) t.stop();
        res(new Blob(this.chunks, { type: this.mimeType || 'video/webm' }));
      };
      this.rec.stop();
    });
  }
}

/** Save a blob as a file. */
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
