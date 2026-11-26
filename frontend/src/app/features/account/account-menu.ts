import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideCable, lucideChevronDown, lucideLogOut, lucideUserPlus, lucideUserRound } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { InvitationsApi } from '../../core/api/invitations-api';
import { AuthService } from '../../core/auth/auth.service';
import { formatDate } from '../../core/format/format';
import { MAX_PENDING_INVITATIONS } from '../../core/models/invitation';
import { PushService } from '../../core/push/push.service';
import { HealthShortcutSection } from './health-shortcut-section';

/** Botón "Mi cuenta" con menú desplegable: datos del usuario, invitaciones y cerrar sesión. */
@Component({
  selector: 'app-account-menu',
  imports: [HlmButton, NgIcon, RouterLink, HealthShortcutSection],
  providers: [provideIcons({ lucideCable, lucideChevronDown, lucideLogOut, lucideUserPlus, lucideUserRound })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'relative inline-block',
    '(document:click)': 'closeIfOutside($event)',
    '(document:keydown.escape)': 'open.set(false)',
  },
  template: `
    <button
      type="button"
      class="flex h-11 items-center gap-1.5 rounded-full border border-primary/50 bg-primary/10 px-3 text-sm font-semibold text-primary"
      aria-haspopup="menu"
      [attr.aria-expanded]="open()"
      (click)="open.set(!open())"
    >
      <ng-icon name="lucideUserRound" size="18" aria-hidden="true" />
      Mi cuenta
      <ng-icon
        name="lucideChevronDown"
        size="16"
        aria-hidden="true"
        class="transition-transform"
        [class.rotate-180]="open()"
      />
    </button>

    @if (open()) {
      <div
        role="menu"
        class="menu-pop absolute top-full right-0 z-30 mt-2 w-[min(20rem,calc(100vw-2rem))] rounded-2xl border border-border bg-card p-4 shadow-2xl"
      >
        @if (auth.user(); as u) {
          <p class="truncate font-semibold">{{ u.name }}</p>
          <p class="mb-4 truncate text-sm text-muted-foreground">{{ u.email }}</p>
        }

        @if (!isDemo()) {
          <button
            hlmBtn
            role="menuitem"
            class="h-11 w-full gap-2"
            [disabled]="busy() || atLimit()"
            (click)="invite()"
          >
            <ng-icon name="lucideUserPlus" size="18" aria-hidden="true" />
            Invitar a alguien
          </button>
          <p class="mt-2 text-xs text-muted-foreground">
            @if (atLimit()) {
              Tienes 5 invitaciones pendientes. Anula una para crear otra.
            } @else {
              El link sirve para una sola cuenta y vence en 7 días.
            }
          </p>
          @if (notice()) {
            <p class="mt-2 text-sm text-primary" role="status">{{ notice() }}</p>
          }
          @if (error()) {
            <p class="mt-2 text-sm text-destructive" role="alert">{{ error() }}</p>
          }

          @if (pending().length) {
            <p class="mt-4 mb-2 eyebrow">Invitaciones pendientes</p>
            <ul class="flex flex-col gap-2">
              @for (inv of pending(); track inv.id) {
                <li class="flex items-center gap-2">
                  <span class="flex-1 text-sm">Vence el {{ formatDate(inv.expires_on) }}</span>
                  <button hlmBtn variant="outline" class="h-9 px-3" (click)="revoke(inv.id)">
                    Anular
                  </button>
                </li>
              }
            </ul>
          }

          <div class="my-4 border-t border-border"></div>
          <app-health-shortcut-section />
        }

        <div class="my-4 border-t border-border"></div>
        <a
          routerLink="/maquinas"
          role="menuitem"
          class="flex h-11 w-full items-center gap-2 rounded-lg px-1 text-sm font-semibold"
          (click)="open.set(false)"
        >
          <ng-icon name="lucideCable" size="18" aria-hidden="true" />
          Máquinas del gimnasio
        </a>

        <div class="my-4 border-t border-border"></div>
        <div class="flex items-center gap-3">
          <span id="push-label" class="flex-1 text-sm font-semibold">Avisos de descanso</span>
          <button
            type="button"
            role="switch"
            aria-labelledby="push-label"
            [attr.aria-checked]="pushOn()"
            [disabled]="pushBusy() || pushLocked()"
            class="relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50"
            [class.bg-primary]="pushOn()"
            [class.bg-muted]="!pushOn()"
            (click)="togglePush()"
          >
            <span
              class="absolute top-1 left-1 size-5 rounded-full bg-background transition-transform"
              [class.translate-x-5]="pushOn()"
            ></span>
          </button>
        </div>
        @if (push.error(); as pushError) {
          <p class="mt-2 text-xs text-destructive" role="alert">{{ pushError }}</p>
        }
        <p class="mt-2 text-xs text-muted-foreground">
          @switch (push.status()) {
            @case ('unsupported') {
              Este navegador no permite avisos. En iPhone, toca Compartir → Agregar a inicio y abre la app desde ahí.
            }
            @case ('blocked') {
              Bloqueaste las notificaciones. Actívalas en Ajustes del teléfono.
            }
            @default {
              Te llega una notificación cuando termina el descanso, aunque tengas el teléfono bloqueado.
            }
          }
        </p>

        <div class="my-4 border-t border-border"></div>
        <button
          type="button"
          role="menuitem"
          class="flex h-11 w-full items-center gap-2 rounded-lg px-1 text-sm text-muted-foreground hover:text-foreground"
          (click)="logout()"
        >
          <ng-icon name="lucideLogOut" size="18" aria-hidden="true" />
          Cerrar sesión
        </button>
      </div>
    }
  `,
})
export class AccountMenu {
  protected readonly auth = inject(AuthService);
  private readonly api = inject(InvitationsApi);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly formatDate = formatDate;
  protected readonly open = signal(false);
  /** La demo no puede invitar (el backend responde 403). */
  protected readonly isDemo = computed(() => !!this.auth.user()?.demo_expires_at);
  /** Las invitaciones se piden recién al abrir el menú. */
  protected readonly invitations = resource({
    params: () => (this.open() && !this.isDemo() ? true : undefined),
    loader: () => this.api.list(),
  });
  protected readonly pending = computed(() =>
    this.invitations.hasValue() ? this.invitations.value() : [],
  );
  protected readonly atLimit = computed(() => this.pending().length >= MAX_PENDING_INVITATIONS);
  protected readonly busy = signal(false);
  protected readonly notice = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly push = inject(PushService);
  protected readonly pushBusy = signal(false);
  protected readonly pushOn = computed(() => this.push.status() === 'on');
  protected readonly pushLocked = computed(() => ['unsupported', 'blocked'].includes(this.push.status()));

  protected closeIfOutside(event: Event): void {
    if (this.open() && !this.host.nativeElement.contains(event.target as Node)) {
      this.open.set(false);
    }
  }

  async invite(): Promise<void> {
    this.busy.set(true);
    this.notice.set(null);
    this.error.set(null);
    try {
      const created = await this.api.create();
      this.invitations.value.update((list) => [created, ...(list ?? [])]);
      await this.share(`${this.document.location.origin}/registro/${created.token}`);
    } catch {
      this.error.set('No se pudo crear la invitación. Revisa tu conexión.');
    } finally {
      this.busy.set(false);
    }
  }

  async revoke(id: number): Promise<void> {
    this.error.set(null);
    try {
      await this.api.revoke(id);
      this.invitations.value.update((list) => (list ?? []).filter((i) => i.id !== id));
    } catch {
      this.error.set('No se pudo anular la invitación.');
    }
  }

  async togglePush(): Promise<void> {
    this.pushBusy.set(true);
    try {
      if (this.pushOn()) await this.push.disable();
      else await this.push.enable();
    } finally {
      this.pushBusy.set(false);
    }
  }

  async logout(): Promise<void> {
    try {
      await this.auth.logout();
      this.open.set(false);
      await this.router.navigateByUrl('/login');
    } catch {
      this.error.set('No se pudo cerrar sesión. Revisa tu conexión.');
    }
  }

  /** Menú nativo de compartir; si no existe o falla (salvo que el usuario cancele), copia el link. */
  private async share(url: string): Promise<void> {
    const text = `${this.auth.user()?.name ?? 'Alguien'} te invitó a GymTracker`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: 'GymTracker', text, url });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    await navigator.clipboard.writeText(url);
    this.notice.set('Link copiado');
  }
}
