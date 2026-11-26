import { describe, expect, it } from 'vitest';
import { recordsByMachine, stalledList, stalledTitle, type ExerciseStats, type StalledExercise } from './stats';

const base: Pick<ExerciseStats, 'period' | 'exercise' | 'sessions'> = {
  period: '3m', exercise: { id: 1, name: 'Jalón', uses_bodyweight: false }, sessions: [],
};
const records = { heaviest: null, most_reps: null, best_e1rm: null };
const stalled: StalledExercise = {
  exercise_id: 1, name: 'Jalón', best_e1rm_kg: 30, best_date: '2026-10-01', sessions_since: 3, deload_kg: 15,
};

describe('stats normalizers', () => {
  it('reads cached responses from before machines', () => {
    const old: ExerciseStats = { ...base, records, stalled };
    expect(recordsByMachine(old)).toEqual([{ gym_machine: null, ...records }]);
    expect(stalledList(old)).toEqual([stalled]);
    expect(stalledList({ ...base, records, stalled: null })).toEqual([]);
    expect(stalledList({ ...base, records })).toEqual([]);
  });

  it('passes the per-machine lists through', () => {
    const list = [{ gym_machine: { id: 1, name: 'Roja' }, ...records }];
    const current: ExerciseStats = { ...base, records: list, stalled: [stalled] };
    expect(recordsByMachine(current)).toBe(list);
    expect(stalledList(current)).toEqual([stalled]);
  });

  it('names the machine of a stalled exercise', () => {
    expect(stalledTitle({ ...stalled, gym_machine: { id: 1, name: 'Roja' } })).toBe('Jalón · Roja');
    expect(stalledTitle(stalled)).toBe('Jalón');
  });
});
