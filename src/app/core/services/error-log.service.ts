import { Injectable, isDevMode } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { AuthService } from './auth.service';

export type ErrorContext = 'unhandled' | 'promise' | 'vault_save' | 'vault_load' | 'auth' | 'hibp' | 'before_lock' | 'before_lock_draft';

// Fields that must NEVER appear in logs (zero-knowledge guarantee)
const SENSITIVE_PATTERNS = [
  /password/i,
  /passcode/i,
  /passphrase/i,
  /encrypted/i,
  /decrypted/i,
  /vault_content/i,
  /aes/i,
  /pbkdf/i,
  /cryptokey/i,
];

@Injectable({ providedIn: 'root' })
export class ErrorLogService {
  constructor(
    private readonly supabase: SupabaseService,
    private readonly auth: AuthService
  ) {}

  async log(
    error: unknown,
    context: ErrorContext = 'unhandled',
    route?: string
  ): Promise<void> {
    try {
      const { message, stack } = this.extractError(error);
      if (this.isSensitive(message) || this.isSensitive(stack ?? '')) return;

      const entry = {
        user_id: this.auth.user()?.id ?? null,
        error_message: message.slice(0, 500),
        stack_trace: stack ? this.sanitizeStack(stack).slice(0, 2000) : null,
        route: route ?? (typeof window !== 'undefined' ? window.location.pathname : null),
        error_context: context,
        app_version: '1.0.0',
        user_agent:
          typeof navigator !== 'undefined'
            ? navigator.userAgent.slice(0, 300)
            : null,
      };

      if (isDevMode()) {
        console.group(`[ErrorLog] ${context}`);
        console.error(error);
        console.groupEnd();
        return; // Don't write to DB in dev
      }

      await this.supabase.supabase.from('error_logs').insert(entry);
    } catch {
      // Never let error logging throw — would cause infinite loop
    }
  }

  private extractError(error: unknown): { message: string; stack?: string } {
    if (error instanceof Error) {
      return { message: error.message, stack: error.stack };
    }
    if (typeof error === 'string') {
      return { message: error };
    }
    try {
      return { message: JSON.stringify(error).slice(0, 300) };
    } catch {
      return { message: 'Unknown error' };
    }
  }

  private isSensitive(text: string): boolean {
    return SENSITIVE_PATTERNS.some((p) => p.test(text));
  }

  /** Remove absolute file paths and keep only filename:line references */
  private sanitizeStack(stack: string): string {
    return stack
      .split('\n')
      .map((line) => line.replace(/\(.*\//g, '(').replace(/at .*\//g, 'at '))
      .join('\n');
  }
}
