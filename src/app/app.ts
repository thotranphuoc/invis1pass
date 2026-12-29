import { Component, inject, OnInit, OnDestroy, effect } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { ActivityService } from './core/services/activity.service';
import { VaultStateService } from './core/services/vault-state.service';
import { SettingsService } from './core/services/settings.service';
import { I18nService } from './core/services/i18n.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit, OnDestroy {
  private readonly activity = inject(ActivityService);
  private readonly vault = inject(VaultStateService);
  private readonly settings = inject(SettingsService);
  private readonly router = inject(Router);
  private readonly i18n = inject(I18nService);
  private sub?: Subscription;

  constructor() {
    effect(() => {
      this.settings.currentTheme();
      this.settings.currentAccent();
      this.settings.currentCustomAccentHex();
      this.settings.applyThemeAndAccent();
    });

    // Start/stop tracking based on vault lock state so:
    // 1. Tracking only runs when vault is actually unlocked
    // 2. After unlock (including re-unlock), tracking restarts automatically
    effect(() => {
      if (this.vault.isUnlocked()) {
        this.activity.startTracking(() => this.settings.getAutoLockMinutes());
        // Load remote settings each time vault is unlocked (covers re-login on new device)
        this.settings.loadRemoteSettings().then(() => {
          this.settings.applyThemeAndAccent();
          return this.i18n.sync();
        });
      } else {
        this.activity.stopTracking();
      }
    });
  }

  ngOnInit(): void {
    this.settings.applyThemeAndAccent();
    this.sub = this.activity.lockRequested.subscribe(async () => {
      // Let the open screen auto-save / snapshot itself, then return there after unlock
      await this.vault.autoLock(this.router.url);
      this.router.navigate(['/passcode']);
    });
  }

  ngOnDestroy(): void {
    this.activity.stopTracking();
    this.sub?.unsubscribe();
  }
}
