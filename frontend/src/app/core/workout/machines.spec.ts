import { describe, expect, it } from 'vitest';
import type { ExerciseSession } from '../models/exercise';
import type { GymMachine } from '../models/gym-machine';
import type { SessionExercise } from '../models/workout';
import { candidateMachines, needsMachine, withMachine } from './machines';

const session = (date: string, kg: number): ExerciseSession => ({
  workout_id: date,
  date,
  sets: [
    { id: date, set_number: 1, set_type: 'normal', weight_kg: kg, reps: 10, side: 'both', rir: null, pain_level: null, notes: null },
  ],
});

const red: GymMachine = { id: 1, name: 'Roja', equipment: 'cable', archived_at: null, has_history: true };
const gray: GymMachine = { id: 2, name: 'Gris', equipment: 'cable', archived_at: null, has_history: true };
const press: GymMachine = { id: 3, name: 'Prensa', equipment: 'machine', archived_at: null, has_history: false };

const pulldown: SessionExercise = {
  id: 'we1',
  exercise: { id: 7, name: 'Jalón en polea', uses_bodyweight: false, is_unilateral: false, equipment: 'cable', kind: 'strength' },
  position: 0,
  target_sets: 3,
  target_reps_min: 8,
  target_reps_max: 12,
  target_text: null,
  default_set_type: 'normal',
  rest_seconds: 120,
  notes: null,
  last_performance: session('2026-11-20', 17),
  last_performance_by_machine: [
    { gym_machine_id: 1, session: session('2026-11-20', 17) },
    { gym_machine_id: null, session: session('2026-11-01', 40) },
  ],
  sets: [],
};

describe('candidateMachines', () => {
  it('offers the active machines of the same equipment', () => {
    const archived = { ...gray, id: 9, archived_at: '2026-11-01T00:00:00Z' };
    expect(candidateMachines(pulldown, [red, gray, press, archived])).toEqual([red, gray]);
  });

  it('offers nothing for cardio or exercises without equipment (old local sessions)', () => {
    expect(candidateMachines({ ...pulldown, exercise: { ...pulldown.exercise, kind: 'cardio' } }, [red, gray])).toEqual([]);
    expect(candidateMachines({ ...pulldown, exercise: { ...pulldown.exercise, equipment: undefined } }, [red, gray])).toEqual([]);
  });
});

describe('needsMachine', () => {
  it('asks only with two or more candidates, no machine yet and no sets', () => {
    expect(needsMachine(pulldown, [red, gray])).toBe(true);
    expect(needsMachine(pulldown, [red])).toBe(false);
    expect(needsMachine({ ...pulldown, gym_machine: { id: 1, name: 'Roja' } }, [red, gray])).toBe(false);
    expect(needsMachine({ ...pulldown, sets: session('2026-11-26', 17).sets }, [red, gray])).toBe(false);
  });
});

describe('withMachine', () => {
  it('uses the last session on that machine', () => {
    const item = withMachine(pulldown, red);
    expect(item.gym_machine).toEqual({ id: 1, name: 'Roja' });
    expect(item.last_performance?.sets[0].weight_kg).toBe(17);
    expect(item.reference_fallback).toBe(false);
  });

  it('falls back to the untagged history when the machine has none', () => {
    const item = withMachine(pulldown, gray);
    expect(item.last_performance?.sets[0].weight_kg).toBe(40);
    expect(item.reference_fallback).toBe(true);
  });

  it('has no reference without history on the machine nor untagged', () => {
    const item = withMachine({ ...pulldown, last_performance_by_machine: [] }, gray);
    expect(item.last_performance).toBeNull();
    expect(item.reference_fallback).toBe(false);
  });

  it('keeps the current reference when there is no per-machine data (older sessions, extra exercises)', () => {
    const item = withMachine({ ...pulldown, last_performance_by_machine: undefined }, gray);
    expect(item.last_performance?.sets[0].weight_kg).toBe(17);
    expect(item.gym_machine).toEqual({ id: 2, name: 'Gris' });
  });
});
