import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronLeft, lucideChevronRight, lucideX } from '@ng-icons/lucide';
import { apiErrorMessage } from '../../core/api/api-error';
import { WorkoutsApi } from '../../core/api/workouts-api';
import { localToday } from '../../core/format/format';
import type { WorkoutSummary } from '../../core/models/workout';
import { addMonths, dayLabel, monthGrid, monthLabel, monthOf } from '../../core/workout/calendar';
import { AppSkeleton } from '../../shared/ui/app-skeleton';
import { WorkoutSummaryCard } from './workout-summary-card';

const WEEKDAY_LETTERS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];

/** Historial como calendario mensual: días entrenados marcados y sus sesiones abajo. */
@Component({
  selector: 'app-workouts-page',
  imports: [RouterLink, NgIcon, AppSkeleton, WorkoutSummaryCard],
  providers: [provideIcons({ lucideChevronLeft, lucideChevronRight, lucideX })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="mb-4 flex items-center gap-3">
      <a
        routerLink="/hoy"
        class="flex size-12 shrink-0 items-center justify-center rounded-xl border border-border bg-card"
        aria-label="Volver a Hoy"
      >
        <ng-icon name="lucideChevronLeft" size="22" />
      </a>
      <h1 class="page-title">Entrenamientos</h1>
    </header>

    <section class="card mb-4 p-3" aria-label="Calendario">
      <div class="mb-2 flex items-center justify-between">
        <button
          type="button"
          class="flex size-11 items-center justify-center rounded-xl text-muted-foreground active:bg-muted"
          aria-label="Mes anterior"
          (click)="changeMonth(-1)"
        >
          <ng-icon name="lucideChevronLeft" size="20" />
        </button>
        <div class="text-center">
          <p class="text-lg font-semibold">{{ title() }}</p>
          <p class="num text-sm text-muted-foreground">
            @if (loading()) {
              &nbsp;
            } @else {
              {{ countLabel() }}
            }
          </p>
        </div>
        <button
          type="button"
          class="flex size-11 items-center justify-center rounded-xl text-muted-foreground active:bg-muted disabled:opacity-30"
          aria-label="Mes siguiente"
          [disabled]="isCurrentMonth()"
          (click)="changeMonth(1)"
        >
          <ng-icon name="lucideChevronRight" size="20" />
        </button>
      </div>

      <div class="grid grid-cols-7 text-center text-xs font-semibold text-muted-foreground" aria-hidden="true">
        @for (letter of weekdayLetters; track $index) {
          <span class="py-1">{{ letter }}</span>
        }
      </div>
      @for (week of weeks(); track week[0].date) {
        <div class="grid grid-cols-7">
          @for (cell of week; track cell.date) {
            <div class="flex items-center justify-center py-0.5">
              @if (cell.inMonth) {
                <button
                  type="button"
                  class="num flex size-11 items-center justify-center rounded-full text-base transition-transform active:scale-90"
                  [attr.data-date]="cell.date"
                  [attr.data-mark]="cell.mark"
                  [attr.aria-pressed]="cell.mark ? selected() === cell.date : null"
                  [disabled]="!cell.mark"
                  [class.bg-primary]="cell.mark === 'done'"
                  [class.text-primary-foreground]="cell.mark === 'done'"
                  [class.font-semibold]="cell.mark !== null || cell.today"
                  [class.border-2]="cell.mark === 'unfinished'"
                  [class.border-primary]="cell.mark === 'unfinished'"
                  [class.text-primary]="cell.mark !== 'done' && cell.today"
                  [class.text-muted-foreground]="!cell.mark && !cell.today"
                  [class.ring-2]="selected() === cell.date"
                  [class.ring-foreground]="selected() === cell.date"
                  [class.ring-offset-2]="selected() === cell.date"
                  [class.ring-offset-card]="selected() === cell.date"
                  (click)="toggleDay(cell.date)"
                >
                  {{ cell.day }}
                </button>
              }
            </div>
          }
        </div>
      }
    </section>

    @if (error()) {
      <p class="mb-4 text-sm text-destructive" role="alert">{{ error() }}</p>
    }

    @if (selected(); as day) {
      <div class="mb-2 flex items-center justify-between">
        <p class="eyebrow">{{ dayLabel(day) }}</p>
        <button
          type="button"
          class="flex size-11 items-center justify-center rounded-xl text-muted-foreground active:bg-muted"
          aria-label="Ver todo el mes"
          (click)="selected.set(null)"
        >
          <ng-icon name="lucideX" size="18" />
        </button>
      </div>
    }

    @if (loading()) {
      <app-skeleton variant="list" [rows]="3" />
    } @else {
      <ul class="flex flex-col gap-2">
        @for (w of visible(); track w.id) {
          <li><app-workout-summary-card [workout]="w" /></li>
        } @empty {
          @if (!error()) {
            <li class="text-muted-foreground">No entrenaste este mes.</li>
          }
        }
      </ul>
    }
  `,
})
export class WorkoutsPage {
  private readonly api = inject(WorkoutsApi);
  private readonly today = localToday();

  protected readonly weekdayLetters = WEEKDAY_LETTERS;
  protected readonly dayLabel = dayLabel;
  protected readonly month = signal(monthOf(this.today));
  protected readonly workouts = signal<WorkoutSummary[]>([]);
  protected readonly selected = signal<string | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly title = computed(() => monthLabel(this.month()));
  protected readonly isCurrentMonth = computed(() => this.month() >= monthOf(this.today));
  protected readonly weeks = computed(() => monthGrid(this.month(), this.workouts(), this.today));
  protected readonly countLabel = computed(() => {
    const count = this.workouts().length;
    return `${count} ${count === 1 ? 'entrenamiento' : 'entrenamientos'}`;
  });
  protected readonly visible = computed(() => {
    const day = this.selected();
    return day ? this.workouts().filter((w) => w.date.slice(0, 10) === day) : this.workouts();
  });

  private request = 0;

  constructor() {
    void this.load();
  }

  protected changeMonth(delta: number): void {
    this.month.update((month) => addMonths(month, delta));
    this.selected.set(null);
    void this.load();
  }

  protected toggleDay(date: string): void {
    this.selected.update((current) => (current === date ? null : date));
  }

  private async load(): Promise<void> {
    const request = ++this.request;
    this.loading.set(true);
    this.error.set(null);
    this.workouts.set([]);
    try {
      const workouts = await this.api.month(this.month());
      if (request === this.request) {
        this.workouts.set(workouts);
      }
    } catch (e) {
      if (request === this.request) {
        this.error.set(apiErrorMessage(e));
      }
    } finally {
      if (request === this.request) {
        this.loading.set(false);
      }
    }
  }
}
