import { Injectable, inject, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Subject } from 'rxjs';

const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'touchstart', 'scroll'];

@Injectable({ providedIn: 'root' })
export class ActivityService {
  private readonly platformId = inject(PLATFORM_ID);
  private timeoutId: ReturnType<typeof setTimeout> | null = null;
  private activityHandler: (() => void) | null = null;

  /** Emits when auto-lock should trigger (after N minutes idle). */
  readonly lockRequested = new Subject<void>();

  /** Call from app to start tracking. Pass getter for minutes from settings. */
  startTracking(getAutoLockMinutes: () => number): void {
    if (!isPlatformBrowser(this.platformId)) return;
    this.stopTracking();
    this.activityHandler = () => this.scheduleLock(getAutoLockMinutes());
    ACTIVITY_EVENTS.forEach((ev) =>
      document.addEventListener(ev, this.activityHandler!)
    );
    this.scheduleLock(getAutoLockMinutes());
  }

  stopTracking(): void {
    if (this.activityHandler) {
      ACTIVITY_EVENTS.forEach((ev) =>
        document.removeEventListener(ev, this.activityHandler!)
      );
      this.activityHandler = null;
    }
    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
      this.timeoutId = null;
    }
  }

  private scheduleLock(minutes: number): void {
    if (this.timeoutId) clearTimeout(this.timeoutId);
    if (minutes <= 0) return;
    const ms = minutes * 60 * 1000;
    this.timeoutId = setTimeout(() => {
      this.timeoutId = null;
      this.lockRequested.next();
    }, ms);
  }
}
