import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
  OnInit,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { VaultStateService } from '../../core/services/vault-state.service';
import { HibpService } from '../../core/services/hibp.service';
import { TranslatePipe } from '../../shared/pipes/translate.pipe';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { MatProgressBar } from '@angular/material/progress-bar';
import type { VaultEntry } from '../../core/models';

export type HealthStatus = 'reused' | 'weak' | 'old' | 'breached';

export interface EntryHealth {
  entry: VaultEntry;
  issues: HealthStatus[];
}

function scorePassword(pw: string): number {
  if (pw.length < 8) return 0;
  let score = 0;
  if (pw.length >= 12) score++;
  if (pw.length >= 16) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^a-zA-Z0-9]/.test(pw)) score++;
  return score; // 0–5
}

const SIX_MONTHS_MS = 180 * 24 * 60 * 60 * 1000;

@Component({
  selector: 'app-health',
  imports: [RouterLink, TranslatePipe, MatButton, MatIconButton, MatIcon, MatTooltip, MatProgressBar],
  templateUrl: './health.html',
  styleUrl: './health.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Health implements OnInit {
  private readonly vault = inject(VaultStateService);
  private readonly hibp = inject(HibpService);

  readonly breachChecking = signal(false);
  readonly breachProgress = signal(0);
  readonly breachedIds = signal<Set<string>>(new Set());
  readonly breachDone = signal(false);
  /** Entries the last check could not look up. */
  readonly breachFailed = signal(0);
  readonly vaultSize = computed(() => this.vault.entries().length);
  readonly revealedId = signal<string | null>(null);

  readonly healthEntries = computed<EntryHealth[]>(() => {
    const entries = this.vault.entries();
    const now = Date.now();

    // Build reuse map: password → entry ids
    const passwordMap = new Map<string, string[]>();
    for (const e of entries) {
      const ids = passwordMap.get(e.password) ?? [];
      ids.push(e.id);
      passwordMap.set(e.password, ids);
    }
    const reusedPasswords = new Set<string>(
      [...passwordMap.entries()].filter(([, ids]) => ids.length > 1).map(([pw]) => pw)
    );

    const breached = this.breachedIds();

    return entries
      .map((e): EntryHealth => {
        const issues: HealthStatus[] = [];
        if (reusedPasswords.has(e.password)) issues.push('reused');
        if (scorePassword(e.password) <= 1) issues.push('weak');
        const pwdAge = e.passwordUpdatedAt ?? e.createdAt;
        if (pwdAge && now - pwdAge > SIX_MONTHS_MS) issues.push('old');
        if (breached.has(e.id)) issues.push('breached');
        return { entry: e, issues };
      })
      .filter((h) => h.issues.length > 0)
      .sort((a, b) => b.issues.length - a.issues.length);
  });

  readonly totalIssues = computed(() =>
    this.healthEntries().reduce((sum, h) => sum + h.issues.length, 0)
  );

  readonly issueCount = computed(() => ({
    reused: this.healthEntries().filter((h) => h.issues.includes('reused')).length,
    weak: this.healthEntries().filter((h) => h.issues.includes('weak')).length,
    old: this.healthEntries().filter((h) => h.issues.includes('old')).length,
    breached: this.healthEntries().filter((h) => h.issues.includes('breached')).length,
  }));

  readonly overallScore = computed(() => {
    const total = this.vault.entries().length;
    if (total === 0) return 100;
    const affected = this.healthEntries().length;
    return Math.round(((total - affected) / total) * 100);
  });

  ngOnInit(): void {
    // auto-run local checks (reuse + weak + old); breach check is on-demand
  }

  async runBreachCheck(): Promise<void> {
    if (this.breachChecking()) return;
    const entries = this.vault.entries();
    if (entries.length === 0) return;

    this.breachChecking.set(true);
    this.breachProgress.set(0);
    this.breachDone.set(false);
    const newBreached = new Set<string>();
    let failed = 0;

    for (let i = 0; i < entries.length; i++) {
      const e = entries[i]!;
      try {
        const hit = await this.hibp.isBreached(e.password);
        if (hit) newBreached.add(e.id);
      } catch {
        // Not checked: keep what an earlier check found
        failed++;
        if (this.breachedIds().has(e.id)) newBreached.add(e.id);
      }
      this.breachProgress.set(Math.round(((i + 1) / entries.length) * 100));
    }

    this.breachedIds.set(newBreached);
    this.breachFailed.set(failed);
    this.breachChecking.set(false);
    this.breachDone.set(true);
  }

  toggleReveal(id: string): void {
    this.revealedId.set(this.revealedId() === id ? null : id);
  }

  scoreLabel(entry: VaultEntry): string {
    const s = scorePassword(entry.password);
    if (s <= 1) return 'health.strengthWeak';
    if (s <= 2) return 'health.strengthFair';
    if (s <= 3) return 'health.strengthStrong';
    return 'health.strengthVeryStrong';
  }

  formatDate(ts: number): string {
    return new Date(ts).toLocaleDateString();
  }
}
