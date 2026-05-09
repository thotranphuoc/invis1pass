import { Component, inject, OnInit, OnDestroy, effect } from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { ActivityService } from './core/services/activity.service';
import { VaultStateService } from './core/services/vault-state.service';
import { SettingsService } from './core/services/settings.service';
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
  private sub?: Subscription;

  constructor() {
    effect(() => {
      this.settings.currentTheme();
      this.settings.currentAccent();
      this.settings.currentCustomAccentHex();
      this.settings.applyThemeAndAccent();
    });
  }

  ngOnInit(): void {
    this.settings.applyThemeAndAccent();
    this.activity.startTracking(() => this.settings.getAutoLockMinutes());
    this.sub = this.activity.lockRequested.subscribe(() => {
      this.activity.stopTracking();
      this.vault.lock();
      this.router.navigate(['/passcode']);
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }
}
