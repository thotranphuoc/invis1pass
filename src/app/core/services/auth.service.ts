import { Injectable, signal, computed } from '@angular/core';
import type { Session } from '@supabase/supabase-js';
import { SupabaseService } from './supabase.service';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly session = signal<Session | null>(null);

  readonly user = computed(() => this.session()?.user ?? null);
  readonly isSignedIn = computed(() => !!this.user());
  readonly userEmail = computed(() => this.user()?.email ?? null);

  constructor(private readonly supabase: SupabaseService) {
    this.supabase.supabase.auth.getSession().then(({ data: { session } }) => this.session.set(session));
    this.supabase.supabase.auth.onAuthStateChange((_event, session) => this.session.set(session));
  }

  async signUp(email: string, password: string): Promise<{ error: Error | null }> {
    const { error } = await this.supabase.supabase.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: this.getRedirectUrl('/passcode') },
    });
    return { error: error ?? null };
  }

  async signInWithPassword(email: string, password: string): Promise<{ error: Error | null }> {
    const { error } = await this.supabase.supabase.auth.signInWithPassword({ email, password });
    return { error: error ?? null };
  }

  async resetPasswordForEmail(email: string): Promise<{ error: Error | null }> {
    const { error } = await this.supabase.supabase.auth.resetPasswordForEmail(email, {
      redirectTo: this.getRedirectUrl('/reset-password'),
    });
    return { error: error ?? null };
  }

  async updatePassword(newPassword: string): Promise<{ error: Error | null }> {
    const { error } = await this.supabase.supabase.auth.updateUser({ password: newPassword });
    return { error: error ?? null };
  }

  async signOut(): Promise<void> {
    await this.supabase.supabase.auth.signOut();
  }

  private getRedirectUrl(path: string): string {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${path}`;
  }
}
