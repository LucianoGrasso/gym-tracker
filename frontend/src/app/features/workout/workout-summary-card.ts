import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideChevronRight } from '@ng-icons/lucide';
import { formatDate } from '../../core/format/format';
import { formatHealth } from '../../core/health/health-format';
import type { WorkoutSummary } from '../../core/models/workout';

/** Tarjeta de una sesión del historial; abre su detalle. */
@Component({
  selector: 'app-workout-summary-card',
  imports: [RouterLink, NgIcon],
  providers: [provideIcons({ lucideChevronRight })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let w = workout();
    <a [routerLink]="['/entrenamiento', w.id]" class="card flex items-center gap-3 p-4">
      <div class="min-w-0 flex-1">
        <p class="eyebrow">
          {{ formatDate(w.date) }}
          @if (!w.finished_at) {
            · <span class="text-amber-300">sin terminar</span>
          }
        </p>
        <p class="truncate text-lg font-semibold">
          {{ w.routine_day_name ?? 'Sesión libre' }}
        </p>
        <p class="num text-base text-muted-foreground">
          {{ w.exercises_count }} ejercicios · {{ w.sets_count }} series
        </p>
        @if (formatHealth(w); as health) {
          <p class="num text-sm text-primary">{{ health }}</p>
        }
      </div>
      <ng-icon name="lucideChevronRight" size="20" class="text-muted-foreground" />
    </a>
  `,
})
export class WorkoutSummaryCard {
  readonly workout = input.required<WorkoutSummary>();

  protected readonly formatDate = formatDate;
  protected readonly formatHealth = formatHealth;
}
