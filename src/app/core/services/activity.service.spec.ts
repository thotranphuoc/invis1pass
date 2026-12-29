import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { ActivityService } from './activity.service';

const MINUTE = 60_000;

describe('ActivityService', () => {
  let activity: ActivityService;
  let locks: number;

  beforeEach(() => {
    vi.useFakeTimers();
    locks = 0;
    activity = TestBed.inject(ActivityService);
    activity.lockRequested.subscribe(() => locks++);
  });

  afterEach(() => {
    activity.stopTracking();
    vi.useRealTimers();
  });

  it('locks after the idle time, counted from the last activity', () => {
    activity.startTracking(() => 1);
    vi.advanceTimersByTime(50_000);
    document.dispatchEvent(new Event('keydown'));
    vi.advanceTimersByTime(50_000);
    expect(locks).toBe(0);
    vi.advanceTimersByTime(10_000);
    expect(locks).toBe(1);
  });

  // Sleeping: the clock moves on but timers do not fire
  it('locks at once when the page is shown again after sleeping too long', () => {
    activity.startTracking(() => 1);
    vi.setSystemTime(Date.now() + 5 * MINUTE);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(locks).toBe(1);
  });

  it('does not grant more time to the first key press after sleeping', () => {
    activity.startTracking(() => 1);
    vi.setSystemTime(Date.now() + 5 * MINUTE);
    document.dispatchEvent(new Event('keydown'));
    vi.advanceTimersByTime(5 * MINUTE);
    expect(locks).toBe(1);
  });

  it('never locks when auto-lock is off or tracking stopped', () => {
    activity.startTracking(() => 0);
    vi.advanceTimersByTime(60 * MINUTE);
    document.dispatchEvent(new Event('visibilitychange'));
    activity.startTracking(() => 1);
    activity.stopTracking();
    vi.advanceTimersByTime(60 * MINUTE);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(locks).toBe(0);
  });
});
