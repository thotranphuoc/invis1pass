import { ErrorHandler, inject, NgZone, isDevMode } from '@angular/core';
import { ErrorLogService } from './services/error-log.service';

export class AppErrorHandler implements ErrorHandler {
  private readonly errorLog = inject(ErrorLogService);
  private readonly zone = inject(NgZone);

  handleError(error: unknown): void {
    if (isDevMode()) {
      console.error(error);
    }
    this.zone.runOutsideAngular(() => {
      this.errorLog.log(error, 'unhandled');
    });
  }
}
