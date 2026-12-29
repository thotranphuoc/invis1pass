import { Routes } from '@angular/router';
import { authGuard } from './core/guards/auth.guard';
import { vaultUnlockedGuard } from './core/guards/vault-unlocked.guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  { path: 'login', loadComponent: () => import('./features/login/login').then((m) => m.Login) },
  { path: 'signup', loadComponent: () => import('./features/signup/signup').then((m) => m.Signup) },
  { path: 'forgot-password', loadComponent: () => import('./features/forgot-password/forgot-password').then((m) => m.ForgotPassword) },
  { path: 'reset-password', loadComponent: () => import('./features/reset-password/reset-password').then((m) => m.ResetPassword) },
  {
    path: 'passcode',
    loadComponent: () => import('./features/passcode/passcode').then((m) => m.Passcode),
    canActivate: [authGuard],
  },
  {
    path: 'dashboard',
    loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
    canActivate: [authGuard, vaultUnlockedGuard],
  },
  {
    path: 'vault/new',
    loadComponent: () => import('./features/entry-form/entry-form').then((m) => m.EntryForm),
    canActivate: [authGuard, vaultUnlockedGuard],
  },
  {
    path: 'vault/edit/:id',
    loadComponent: () => import('./features/entry-form/entry-form').then((m) => m.EntryForm),
    canActivate: [authGuard, vaultUnlockedGuard],
  },
  {
    path: 'settings',
    loadComponent: () => import('./features/settings/settings').then((m) => m.Settings),
    canActivate: [authGuard, vaultUnlockedGuard],
  },
  {
    path: 'health',
    loadComponent: () => import('./features/health/health').then((m) => m.Health),
    canActivate: [authGuard, vaultUnlockedGuard],
  },
  {
    path: 'security',
    loadComponent: () => import('./features/static/security/security').then((m) => m.Security),
  },
  {
    path: 'privacy',
    loadComponent: () => import('./features/static/privacy/privacy').then((m) => m.Privacy),
  },
  {
    path: 'terms',
    loadComponent: () => import('./features/static/terms/terms').then((m) => m.Terms),
  },
  { path: '**', redirectTo: 'login' },
];
