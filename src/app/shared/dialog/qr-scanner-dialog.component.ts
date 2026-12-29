import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  OnInit,
  ViewChild,
  inject,
  signal,
} from '@angular/core';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { TranslatePipe } from '../pipes/translate.pipe';
import { TotpService } from '../../core/services/totp.service';
import jsQR from 'jsqr';

type ScanState = 'init' | 'scanning' | 'upload-only' | 'processing' | 'success' | 'error';

// BarcodeDetector typed via interface — avoids declare class at module scope
// which confuses the Angular template compiler's static analysis.
interface BarcodeDetectorLike {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue: string }>>;
}
interface BarcodeDetectorConstructor {
  new(options?: { formats: string[] }): BarcodeDetectorLike;
  getSupportedFormats(): Promise<string[]>;
}

@Component({
  selector: 'app-qr-scanner-dialog',
  standalone: true,
  imports: [MatDialogModule, MatButton, MatIcon, TranslatePipe],
  template: `
    <h2 mat-dialog-title>{{ 'qr.title' | translate }}</h2>

    <mat-dialog-content>
      @switch (state()) {

        <!-- Detecting capability -->
        @case ('init') {
          <p class="hint">{{ 'qr.detecting' | translate }}</p>
        }

        <!-- Live camera scan -->
        @case ('scanning') {
          <div class="scanner-wrap">
            <video #videoEl autoplay playsinline muted class="scanner-video"></video>
            <div class="scanner-overlay">
              <div class="scanner-frame"></div>
            </div>
            <p class="scan-hint">{{ 'qr.scanHint' | translate }}</p>
          </div>
        }

        <!-- Upload only (Safari / Firefox) -->
        @case ('upload-only') {
          <div class="upload-area">
            <mat-icon class="upload-icon">qr_code_scanner</mat-icon>
            <p class="hint">{{ 'qr.uploadHint' | translate }}</p>
            <p class="hint-sub">{{ 'qr.uploadHintSub' | translate }}</p>
          </div>
        }

        <!-- Processing uploaded image -->
        @case ('processing') {
          <div class="upload-area">
            <div class="processing-spinner">
              <div class="spinner-ring"></div>
            </div>
            <p class="hint">{{ 'qr.processing' | translate }}</p>
          </div>
        }

        <!-- Success -->
        @case ('success') {
          <div class="result-area">
            <mat-icon class="success-icon">check_circle</mat-icon>
            <p>{{ 'qr.found' | translate }}</p>
            <code class="secret-preview">{{ foundSecret() }}</code>
          </div>
        }

        <!-- Error -->
        @case ('error') {
          <div class="error-area">
            <mat-icon class="error-icon">error_outline</mat-icon>
            <p>{{ errorMsg() | translate }}</p>
          </div>
        }
      }
    </mat-dialog-content>

    <mat-dialog-actions align="end">
      @if (state() === 'scanning' || state() === 'upload-only' || state() === 'error') {
        <!-- Hidden file input for upload fallback -->
        <input
          #fileInput
          type="file"
          accept="image/*"
          (change)="onFileSelected($event)"
          style="display:none"
        />
        <button mat-stroked-button type="button" (click)="fileInput.click()">
          <mat-icon>upload</mat-icon>
          {{ 'qr.uploadImage' | translate }}
        </button>
      }

      @if (state() === 'success') {
        <button mat-flat-button color="primary" (click)="confirm()">
          {{ 'qr.useSecret' | translate }}
        </button>
      }

      <button mat-button (click)="cancel()">{{ 'common.cancel' | translate }}</button>
    </mat-dialog-actions>
  `,
  styles: [`
    mat-dialog-content {
      min-height: 240px;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .scanner-wrap {
      position: relative;
      width: 100%;
      max-width: 320px;
      margin: 0 auto;
    }

    .scanner-video {
      width: 100%;
      border-radius: 8px;
      display: block;
      background: #000;
      aspect-ratio: 1;
      object-fit: cover;
    }

    .scanner-overlay {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      pointer-events: none;
    }

    .scanner-frame {
      width: 60%;
      aspect-ratio: 1;
      border: 3px solid var(--ml-primary, #0d9488);
      border-radius: 12px;
      box-shadow: 0 0 0 9999px rgba(0,0,0,0.45);
    }

    .scan-hint {
      text-align: center;
      font-size: 0.8rem;
      color: var(--ml-text-muted);
      margin: 0.5rem 0 0;
    }

    .upload-area, .result-area, .error-area {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.75rem;
      text-align: center;
      padding: 1rem;
    }

    .upload-icon { font-size: 3.5rem; width: 3.5rem; height: 3.5rem; color: var(--ml-primary); }
    .success-icon { font-size: 3rem; width: 3rem; height: 3rem; color: #4caf50; }
    .error-icon { font-size: 3rem; width: 3rem; height: 3rem; color: var(--ml-error, #f44336); }

    .processing-spinner {
      width: 3.5rem;
      height: 3.5rem;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .spinner-ring {
      width: 3rem;
      height: 3rem;
      border: 3px solid var(--ml-border, #e2e8f0);
      border-top-color: var(--ml-primary, #0d9488);
      border-radius: 50%;
      animation: qr-spin 0.8s linear infinite;
    }
    @keyframes qr-spin {
      to { transform: rotate(360deg); }
    }

    .hint { margin: 0; color: var(--ml-text); font-size: 0.95rem; }
    .hint-sub { margin: 0; color: var(--ml-text-muted); font-size: 0.82rem; }

    .secret-preview {
      font-family: ui-monospace, 'SF Mono', monospace;
      font-size: 0.8rem;
      background: var(--ml-bg);
      border: 1px solid var(--ml-border);
      border-radius: 6px;
      padding: 0.4rem 0.75rem;
      word-break: break-all;
      max-width: 280px;
    }

    mat-dialog-actions { gap: 0.5rem; }
  `],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class QrScannerDialogComponent implements OnInit, OnDestroy {
  @ViewChild('videoEl') videoEl?: ElementRef<HTMLVideoElement>;

  private readonly ref = inject(MatDialogRef<QrScannerDialogComponent>);
  private readonly totpSvc = inject(TotpService);

  readonly state = signal<ScanState>('init');
  readonly foundSecret = signal('');
  readonly errorMsg = signal('');

  private stream: MediaStream | null = null;
  private destroyed = false;
  private detector: BarcodeDetectorLike | null = null;
  private scanInterval: ReturnType<typeof setInterval> | null = null;

  async ngOnInit(): Promise<void> {
    const supported = await this.isBarcodeDetectorSupported();
    if (supported) {
      await this.startCamera();
    } else {
      this.state.set('upload-only');
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.stopCamera();
  }

  private async isBarcodeDetectorSupported(): Promise<boolean> {
    if (typeof window === 'undefined' || !('BarcodeDetector' in window)) return false;
    try {
      const BD = (window as unknown as { BarcodeDetector: BarcodeDetectorConstructor }).BarcodeDetector;
      const formats = await BD.getSupportedFormats();
      return formats.includes('qr_code');
    } catch {
      return false;
    }
  }

  private async startCamera(): Promise<void> {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 640 } },
      });
      if (this.destroyed) {
        // Closed while the permission prompt was open
        this.stopCamera();
        return;
      }
      this.state.set('scanning');

      // Wait for the video element to render
      await new Promise<void>((r) => setTimeout(r, 80));
      if (this.videoEl?.nativeElement) {
        this.videoEl.nativeElement.srcObject = this.stream;
        await this.videoEl.nativeElement.play().catch(() => {});
      }

      const BD = (window as unknown as { BarcodeDetector: BarcodeDetectorConstructor }).BarcodeDetector;
      this.detector = new BD({ formats: ['qr_code'] });
      this.scanInterval = setInterval(() => this.scanFrame(), 400);
    } catch {
      // Camera permission denied or unavailable — fall back to upload
      this.state.set('upload-only');
    }
  }

  private async scanFrame(): Promise<void> {
    const video = this.videoEl?.nativeElement;
    if (!video || video.readyState < 2 || !this.detector) return;
    try {
      const results = await this.detector.detect(video);
      if (results.length > 0) {
        const raw = results[0]!.rawValue;
        this.handleRawValue(raw);
      }
    } catch {
      // frame decode error — keep scanning
    }
  }

  async onFileSelected(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;

    this.state.set('processing');

    // Yield to let Angular render the spinner before blocking decode work
    await new Promise<void>((r) => setTimeout(r, 30));

    try {
      const bitmap = await createImageBitmap(file);
      const maxDim = Math.max(bitmap.width, bitmap.height);

      let hit: string | null = null;

      if ('BarcodeDetector' in window) {
        // Native API handles any resolution efficiently — try full size, then 1024px fallback
        hit = await this.detectWithBarcodeDetector(bitmap, bitmap.width, bitmap.height);
        if (!hit && maxDim > 1024) {
          const scale = 1024 / maxDim;
          hit = await this.detectWithBarcodeDetector(
            bitmap, Math.round(bitmap.width * scale), Math.round(bitmap.height * scale)
          );
        }
      } else {
        // jsQR is synchronous JS — try 1024px first, then 600px if missed.
        // Two sizes cover both "QR is small in large photo" and "low-res upload".
        for (const cap of [1024, 600]) {
          const scale = Math.min(1, cap / maxDim);
          hit = this.detectWithJsQr(
            bitmap, Math.round(bitmap.width * scale), Math.round(bitmap.height * scale)
          );
          if (hit) break;
        }
      }

      bitmap.close();

      if (hit) {
        this.handleRawValue(hit);
      } else {
        this.state.set('error');
        this.errorMsg.set('qr.notFound');
      }
    } catch {
      this.state.set('error');
      this.errorMsg.set('qr.decodeError');
    }
  }

  // Native BarcodeDetector path (Chrome/Edge) — try 4 rotations to handle EXIF.
  private async detectWithBarcodeDetector(bitmap: ImageBitmap, w: number, h: number): Promise<string | null> {
    const BD = (window as unknown as { BarcodeDetector: BarcodeDetectorConstructor }).BarcodeDetector;
    const det = new BD({ formats: ['qr_code'] });
    const angles = [0, 90, 180, 270] as const;

    for (const angle of angles) {
      const swapped = angle === 90 || angle === 270;
      const cw = swapped ? h : w;
      const ch = swapped ? w : h;
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d')!;
      ctx.save();
      if (angle === 90)  { ctx.translate(cw, 0);  ctx.rotate(Math.PI / 2); }
      if (angle === 180) { ctx.translate(cw, ch); ctx.rotate(Math.PI); }
      if (angle === 270) { ctx.translate(0, ch);  ctx.rotate(-Math.PI / 2); }
      ctx.drawImage(bitmap, 0, 0, w, h);
      ctx.restore();
      const results = await det.detect(canvas);
      if (results.length > 0) return results[0]!.rawValue;
    }
    return null;
  }

  // jsQR fallback path (Safari / Firefox) — tries 4 rotations.
  // w/h = scaled draw size. Canvas is sized to fit rotated output.
  private detectWithJsQr(bitmap: ImageBitmap, w: number, h: number): string | null {
    const angles = [0, 90, 180, 270] as const;

    for (const angle of angles) {
      const swapped = angle === 90 || angle === 270;
      // Canvas output dims flip when rotated 90/270
      const cw = swapped ? h : w;
      const ch = swapped ? w : h;
      const canvas = document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d')!;
      ctx.save();
      // Translate origin so rotated image lands inside canvas bounds,
      // then draw the bitmap at its scaled size (w×h) — rotation clips to (cw×ch).
      if (angle === 90)  { ctx.translate(cw, 0);  ctx.rotate(Math.PI / 2); ctx.drawImage(bitmap, 0, 0, w, h); }
      else if (angle === 180) { ctx.translate(cw, ch); ctx.rotate(Math.PI);   ctx.drawImage(bitmap, 0, 0, w, h); }
      else if (angle === 270) { ctx.translate(0, ch);  ctx.rotate(-Math.PI / 2); ctx.drawImage(bitmap, 0, 0, w, h); }
      else { ctx.drawImage(bitmap, 0, 0, w, h); }
      ctx.restore();
      const imageData = ctx.getImageData(0, 0, cw, ch);
      const result = jsQR(imageData.data, cw, ch, { inversionAttempts: 'attemptBoth' });
      if (result) return result.data;
    }
    return null;
  }

  private handleRawValue(raw: string): void {
    this.stopCamera();

    // Try parse as otpauth:// URI first
    const parsed = this.totpSvc.parseOtpauthUri(raw);
    if (parsed && !parsed.supported) {
      this.state.set('error');
      this.errorMsg.set('qr.unsupported');
      return;
    }
    if (parsed) {
      this.foundSecret.set(parsed.secret);
      this.state.set('success');
      return;
    }

    // Maybe it's a bare base32 secret
    const upper = raw.trim().toUpperCase().replace(/\s/g, '');
    if (this.totpSvc.isValidSecret(upper)) {
      this.foundSecret.set(upper);
      this.state.set('success');
      return;
    }

    this.state.set('error');
    this.errorMsg.set('qr.notTotp');
  }

  private stopCamera(): void {
    if (this.scanInterval) {
      clearInterval(this.scanInterval);
      this.scanInterval = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => t.stop());
      this.stream = null;
    }
  }

  confirm(): void {
    this.ref.close(this.foundSecret());
  }

  cancel(): void {
    this.ref.close(null);
  }
}
