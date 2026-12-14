import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkoutsApi } from '../../core/api/workouts-api';
import type { WorkoutSummary } from '../../core/models/workout';
import { WorkoutsPage } from './workouts-page';

const workout = (id: string, date: string, overrides: Partial<WorkoutSummary> = {}): WorkoutSummary => ({
  id, routine_day_id: null, routine_day_name: `Sesión ${id}`, date, started_at: `${date}T13:00:00Z`,
  finished_at: `${date}T14:00:00Z`, bodyweight_kg: null, notes: null, exercises_count: 4, sets_count: 12,
  avg_heart_rate: null, max_heart_rate: null, active_calories: null, health_synced_at: null, ...overrides,
});

async function render(byMonth: Record<string, WorkoutSummary[]>) {
  const api = { month: vi.fn((month: string) => Promise.resolve(byMonth[month] ?? [])) };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: WorkoutsApi, useValue: api }],
  });
  const fixture = TestBed.createComponent(WorkoutsPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const day = (date: string) => el.querySelector<HTMLButtonElement>(`[data-date="${date}"]`)!;
  const titles = () => Array.from(el.querySelectorAll('app-workout-summary-card .text-lg')).map((n) => n.textContent!.trim());
  const click = async (target: HTMLElement) => {
    target.click();
    await fixture.whenStable();
  };
  return { el, api, day, titles, click };
}

describe('WorkoutsPage', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T15:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('shows the current month with trained days marked', async () => {
    const { el, api, day, titles } = await render({
      '2026-12': [workout('b', '2026-12-10', { finished_at: null }), workout('a', '2026-12-08')],
    });

    expect(api.month).toHaveBeenCalledWith('2026-12');
    expect(el.textContent).toContain('Diciembre 2026');
    expect(el.textContent).toContain('2 entrenamientos');
    expect(day('2026-12-08').dataset['mark']).toBe('done');
    expect(day('2026-12-10').dataset['mark']).toBe('unfinished');
    expect(day('2026-12-09').disabled).toBe(true);
    expect(titles()).toEqual(['Sesión b', 'Sesión a']);
    expect(el.querySelector<HTMLButtonElement>('[aria-label="Mes siguiente"]')!.disabled).toBe(true);
  });

  it('goes to the previous month', async () => {
    const { el, api, click, titles } = await render({ '2026-11': [workout('n', '2026-11-20')] });

    await click(el.querySelector<HTMLButtonElement>('[aria-label="Mes anterior"]')!);

    expect(api.month).toHaveBeenLastCalledWith('2026-11');
    expect(el.textContent).toContain('Noviembre 2026');
    expect(el.textContent).toContain('1 entrenamiento');
    expect(titles()).toEqual(['Sesión n']);
    expect(el.querySelector<HTMLButtonElement>('[aria-label="Mes siguiente"]')!.disabled).toBe(false);
  });

  it('filters the list by the selected day and clears it on a second tap', async () => {
    const { el, day, click, titles } = await render({
      '2026-12': [workout('b', '2026-12-10'), workout('a', '2026-12-08')],
    });

    await click(day('2026-12-08'));
    expect(titles()).toEqual(['Sesión a']);
    expect(el.textContent).toContain('Martes 08/12');
    expect(day('2026-12-08').getAttribute('aria-pressed')).toBe('true');

    await click(day('2026-12-08'));
    expect(titles()).toEqual(['Sesión b', 'Sesión a']);
  });
});
