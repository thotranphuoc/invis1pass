import { AfterViewInit, ChangeDetectionStrategy, Component, inject, ViewChild } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButton } from '@angular/material/button';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatInput } from '@angular/material/input';
import { FormsModule } from '@angular/forms';
import { TranslatePipe } from '../pipes/translate.pipe';

export interface PromptDialogData {
  title: string;
  message?: string;
  label?: string;
  placeholder?: string;
  /** Input type: 'text' | 'password' */
  inputType?: string;
}

@Component({
  selector: 'app-prompt-dialog',
  standalone: true,
  imports: [
    MatDialogModule,
    MatButton,
    MatFormField,
    MatLabel,
    MatInput,
    FormsModule,
    TranslatePipe,
  ],
  template: `
    <h2 mat-dialog-title>{{ data.title }}</h2>
    <mat-dialog-content>
      @if (data.message) {
        <p class="prompt-message">{{ data.message }}</p>
      }
      <mat-form-field appearance="outline" class="full-width">
        @if (data.label) {
          <mat-label>{{ data.label }}</mat-label>
        }
        <input
          matInput
          [type]="data.inputType ?? 'text'"
          [placeholder]="data.placeholder ?? ''"
          [(ngModel)]="value"
          autocomplete="off"
          (keydown.enter)="submit()"
          #inputRef
        />
      </mat-form-field>
    </mat-dialog-content>
    <mat-dialog-actions align="end">
      <button mat-button [mat-dialog-close]="undefined">
        {{ 'common.cancel' | translate }}
      </button>
      <button mat-flat-button color="primary" (click)="submit()">
        {{ 'common.confirm' | translate }}
      </button>
    </mat-dialog-actions>
  `,
  styles: [
    `
      .prompt-message {
        margin: 0 0 1rem;
        color: var(--ml-text-muted);
      }
      .full-width {
        width: 100%;
      }
      mat-dialog-actions {
        gap: 0.5rem;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PromptDialogComponent implements AfterViewInit {
  readonly data: PromptDialogData = inject(MAT_DIALOG_DATA);
  private readonly ref = inject(MatDialogRef<PromptDialogComponent>);
  value = '';
  @ViewChild('inputRef') inputRef!: { nativeElement: HTMLInputElement };

  ngAfterViewInit(): void {
    setTimeout(() => this.inputRef?.nativeElement?.focus(), 0);
  }

  submit(): void {
    this.ref.close(this.value?.trim() || undefined);
  }
}
