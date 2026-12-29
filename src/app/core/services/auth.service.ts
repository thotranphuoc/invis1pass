import { Injectable, signal, computed, OnDestroy } from '@angular/core';
import type { Session, Subscription } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';

@Injectable({ providedIn: 'root' })
export class AuthService implements OnDestroy {
  private readonly session = signal<Session | null>(null);
  private readonly authSubscription: Subscription;

  readonly user = computed(() => this.session()?.user ?? null);
  readonly isSignedIn = computed(() => !!this.user());
  readonly userEmail = computed(() => this.user()?.email ?? null);

  constructor(private readonly supabase: SupabaseService) {
    this.supabase.supabase.auth.getSession().then(({ data: { session } }) => this.session.set(session));
    const { data } = this.supabase.supabase.auth.onAuthStateChange((_event, session) => this.session.set(session));
    this.authSubscription = data.subscription;
  }

  ngOnDestroy(): void {
    this.authSubscription.unsubscribe();
  }

  async signUp(email: string, password: string): Promise<{ error: string | null }> {
    const { error } = await this.supabase.supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: this.getRedirectUrl('/passcode') },
    });
    return { error: error ? this.mapError(error.message) : null };
  }

  async signInWithPassword(email: string, password: string): Promise<{ error: string | null }> {
    const { error } = await this.supabase.supabase.auth.signInWithPassword({ email, password });
    return { error: error ? this.mapError(error.message) : null };
  }

  async resetPasswordForEmail(email: string): Promise<{ error: string | null }> {
    const { error } = await this.supabase.supabase.auth.resetPasswordForEmail(email, {
      redirectTo: this.getRedirectUrl('/reset-password'),
    });
    return { error: error ? this.mapError(error.message) : null };
  }

  async updatePassword(newPassword: string): Promise<{ error: string | null }> {
    const { error } = await this.supabase.supabase.auth.updateUser({ password: newPassword });
    return { error: error ? this.mapError(error.message) : null };
  }

  private mapError(message: string): string {
    const msg = message.toLowerCase();
    if (msg.includes('invalid login credentials') || msg.includes('invalid email or password')) {
      return 'auth.error';
    }
    if (msg.includes('email not confirmed')) return 'auth.emailNotConfirmed';
    if (msg.includes('user already registered') || msg.includes('already registered')) {
      return 'auth.emailTaken';
    }
    if (msg.includes('password should be at least')) return 'auth.passwordMinLength';
    if (msg.includes('rate limit') || msg.includes('too many requests')) return 'auth.rateLimited';
    return 'auth.error';
  }

  /** Returns false when the server could not be reached: the user is then still signed in. */
  async signOut(): Promise<boolean> {
    try {
      const { error } = await this.supabase.supabase.auth.signOut();
      return !error;
    } catch {
      return false;
    }
  }

  private getRedirectUrl(path: string): string {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${path}`;
  }
}
