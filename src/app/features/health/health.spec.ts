import { beforeEach, describe, expect, it } from 'vitest';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Health } from './health';
import { HibpService } from '../../core/services/hibp.service';
import { VaultStateService } from '../../core/services/vault-state.service';

const entry = (id: string) => ({ id, title: id, url: '', username: 'u', password: `pw-${id}`, createdAt: Date.now() });

describe('Health breach check', () => {
  let fixture: ComponentFixture<Health>;
  let unreachable: Set<string>;
  let breached: Set<string>;

  // No translations are loaded in tests, so the page shows the keys
  const text = () => fixture.nativeElement.textContent as string;
  const check = async () => {
    await fixture.componentInstance.runBreachCheck();
    await fixture.whenStable();
  };

  beforeEach(async () => {
    unreachable = new Set();
    breached = new Set();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: VaultStateService, useValue: { entries: signal([entry('a'), entry('b')]) } },
        {
          provide: HibpService,
          useValue: {
            isBreached: async (password: string) => {
              if (unreachable.has(password)) throw new Error('offline');
              return breached.has(password);
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(Health);
    await fixture.whenStable();
  });

  it('says it is complete when every password was checked', async () => {
    breached.add('pw-a');
    await check();
    expect(text()).toContain('health.breachCheckDone');
    expect(text()).not.toContain('health.breachCheckFailed');
    expect(fixture.componentInstance.issueCount().breached).toBe(1);
  });

  it('does not say it is complete when HIBP cannot be reached', async () => {
    unreachable = new Set(['pw-a', 'pw-b']);
    await check();
    expect(text()).toContain('health.breachCheckFailed');
    expect(text()).not.toContain('health.breachCheckDone');
  });

  it('keeps a known breach when a later check cannot reach HIBP', async () => {
    breached.add('pw-a');
    await check();
    unreachable.add('pw-a');
    await check();
    expect(fixture.componentInstance.issueCount().breached).toBe(1);
    expect(text()).toContain('health.breachCheckFailed');
  });

  it('clears the warning after a successful retry', async () => {
    unreachable.add('pw-a');
    await check();
    unreachable.clear();
    await check();
    expect(text()).toContain('health.breachCheckDone');
    expect(text()).not.toContain('health.breachCheckFailed');
  });
});
