import { describe, expect, it } from 'vitest';
import type { ExerciseSessionStats, MachineRecords } from '../../core/models/stats';
import { multiLineOption } from '../../shared/charts/chart-options';
import { EXERCISE_METRICS, bilboPoints, machineSeries } from './exercise-stats-page';

const session = (date: string, bilbo: ExerciseSessionStats['bilbo']): ExerciseSessionStats => ({
  workout_id: date,
  date,
  e1rm_kg: null,
  best_load_kg: null,
  best_load_reps: null,
  volume_kg: 0,
  total_reps: 0,
  bilbo,
});

describe('exercise stats helpers', () => {
  it('offers the four metrics of the spec, one at a time', () => {
    expect(EXERCISE_METRICS.map((m) => m.label)).toEqual(['1RM estimado', 'Mejor peso', 'Volumen', 'Reps totales']);
  });

  it('takes the best bilbo set of each session that had one', () => {
    expect(
      bilboPoints([
        session('2026-10-01', [
          { load_kg: 42.5, reps: 30 },
          { load_kg: 42.5, reps: 28 },
        ]),
        session('2026-10-08', []),
        session('2026-10-15', [{ load_kg: 45, reps: 31 }]),
      ]),
    ).toEqual([
      { date: '2026-10-01', value: 30 },
      { date: '2026-10-15', value: 31 },
    ]);
  });
});

describe('machineSeries', () => {
  const at = (date: string, e1rm: number, gym_machine: ExerciseSessionStats['gym_machine']): ExerciseSessionStats => ({
    ...session(date, []), e1rm_kg: e1rm, gym_machine,
  });
  const recordsOf = (...machines: MachineRecords['gym_machine'][]): MachineRecords[] =>
    machines.map((gym_machine) => ({ gym_machine, heaviest: null, most_reps: null, best_e1rm: null }));
  const red = { id: 1, name: 'Roja' };
  const gray = { id: 2, name: 'Gris' };

  it('is null when no session used a machine (single line as before)', () => {
    expect(machineSeries([at('2026-10-01', 50, null), at('2026-10-08', 52, undefined)], recordsOf(null), 'e1rm_kg')).toBeNull();
  });

  it('builds one series per machine in records order, untagged last', () => {
    const sessions = [at('2026-10-01', 50, null), at('2026-10-08', 30, red), at('2026-10-15', 40, gray), at('2026-10-22', 31, red)];

    expect(machineSeries(sessions, recordsOf(gray, red, null), 'e1rm_kg')).toEqual([
      { name: 'Gris', points: [{ date: '2026-10-15', value: 40 }] },
      { name: 'Roja', points: [{ date: '2026-10-08', value: 30 }, { date: '2026-10-22', value: 31 }] },
      { name: 'Sin máquina', points: [{ date: '2026-10-01', value: 50 }] },
    ]);
  });

  it('draws a legend and one line per machine, the untagged one in gray', () => {
    const option = multiLineOption(
      [{ name: 'Roja', points: [{ date: '2026-10-08', value: 30 }] }, { name: 'Sin máquina', points: [{ date: '2026-10-01', value: 50 }] }],
      'kg',
    ) as { legend: unknown; series: { name: string; lineStyle: { color: string } }[] };

    expect(option.legend).toBeDefined();
    expect(option.series.map((s) => s.name)).toEqual(['Roja', 'Sin máquina']);
    expect(option.series[0].lineStyle.color).not.toBe(option.series[1].lineStyle.color);
  });
});
