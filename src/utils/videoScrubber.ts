export interface VideoScrubberCallbacks {
  onReady?: (duration: number) => void;
  onTimeUpdate?: (currentTime: number, duration: number) => void;
  onError?: (message: string) => void;
}

/**
 * High-precision, scroll-driven HTML5 video seek engine.
 * - Waits for `loadedmetadata` and confirms actual `video.duration`.
 * - Uses `requestAnimationFrame` to coalesce rapid scroll updates.
 * - Prevents overlapping seeks; prioritizes the latest requested timestamp
 *   so fast upward/downward direction reversals stay responsive.
 */
export class VideoScrubber {
  private video: HTMLVideoElement;
  private callbacks: VideoScrubberCallbacks;
  private duration = 0;
  private isReady = false;
  private isSeeking = false;
  private pendingNormalizedProgress: number | null = null;
  private pendingTime: number | null = null;
  private lastRequestedTime = -1;
  private rafId: number | null = null;
  private destroyed = false;

  constructor(video: HTMLVideoElement, callbacks: VideoScrubberCallbacks = {}) {
    this.video = video;
    this.callbacks = callbacks;

    this.video.pause();
    this.video.muted = true;
    this.video.playsInline = true;

    this.video.addEventListener('loadedmetadata', this.handleLoadedMetadata);
    this.video.addEventListener('seeking', this.handleSeeking);
    this.video.addEventListener('seeked', this.handleSeeked);
    this.video.addEventListener('error', this.handleError);

    if (
      this.video.readyState >= 1 &&
      Number.isFinite(this.video.duration) &&
      this.video.duration > 0
    ) {
      this.handleLoadedMetadata();
    }
  }

  private handleLoadedMetadata = () => {
    if (this.destroyed) return;
    const dur = this.video.duration;
    if (!Number.isFinite(dur) || dur <= 0) return;
    this.duration = dur;
    this.isReady = true;
    this.video.pause();
    this.callbacks.onReady?.(dur);

    if (this.pendingNormalizedProgress !== null) {
      const p = this.pendingNormalizedProgress;
      this.pendingNormalizedProgress = null;
      this.setProgress(p);
    } else if (this.pendingTime !== null) {
      this.scheduleSeek();
    }
  };

  private handleSeeking = () => {
    this.isSeeking = true;
  };

  private handleSeeked = () => {
    this.isSeeking = false;
    if (this.destroyed) return;

    this.callbacks.onTimeUpdate?.(this.video.currentTime, this.duration);

    if (
      this.pendingTime !== null &&
      Math.abs(this.pendingTime - this.video.currentTime) >= 0.01
    ) {
      this.scheduleSeek();
    }
  };

  private handleError = () => {
    if (this.destroyed) return;
    this.callbacks.onError?.('Unable to decode background video stream.');
  };

  /**
   * Maps normalized scroll progress [0..1] to the exact video timestamp.
   */
  public setProgress(progress: number) {
    if (this.destroyed) return;
    const clamped = Math.min(Math.max(progress, 0), 1);

    if (!this.isReady || this.duration <= 0) {
      this.pendingNormalizedProgress = clamped;
      return;
    }

    const maxTime = Math.max(this.duration - 0.01, 0);
    const target = Math.min(Math.max(clamped * this.duration, 0), maxTime);
    this.pendingTime = target;
    this.scheduleSeek();
  }

  private scheduleSeek() {
    if (this.destroyed || this.rafId !== null) return;
    this.rafId = requestAnimationFrame(this.flushSeek);
  }

  private flushSeek = () => {
    this.rafId = null;
    if (this.destroyed || !this.isReady || this.pendingTime === null) return;
    if (this.isSeeking || this.video.seeking) return;

    const target = this.pendingTime;
    if (
      Math.abs(target - this.video.currentTime) < 0.008 &&
      Math.abs(target - this.lastRequestedTime) < 0.008
    ) {
      return;
    }

    this.lastRequestedTime = target;
    try {
      this.video.currentTime = target;
      this.callbacks.onTimeUpdate?.(target, this.duration);
    } catch {
      // Ignore transient seek errors before buffer readiness
    }
  };

  public destroy() {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.video.removeEventListener('loadedmetadata', this.handleLoadedMetadata);
    this.video.removeEventListener('seeking', this.handleSeeking);
    this.video.removeEventListener('seeked', this.handleSeeked);
    this.video.removeEventListener('error', this.handleError);
  }
}
