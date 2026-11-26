import type { ExerciseKind, MuscleGroup } from './exercise';
import type { GymMachineRef } from './gym-machine';

export type StatsPeriod = '1w' | '1m' | '3m' | '6m' | '1y' | 'all';

export const DEFAULT_STATS_PERIOD: StatsPeriod = '1m';

export interface HeaviestRecord {
  load_kg: number;
  reps: number;
  date: string;
}

export interface MostRepsRecord {
  reps: number;
  load_kg: number | null;
  date: string;
}

export interface BestE1rmRecord {
  e1rm_kg: number;
  load_kg: number;
  reps: number;
  date: string;
}

export interface PersonalRecords {
  heaviest: HeaviestRecord | null;
  most_reps: MostRepsRecord | null;
  best_e1rm: BestE1rmRecord | null;
}

export interface ExerciseSessionStats {
  workout_id: string;
  date: string;
  e1rm_kg: number | null;
  best_load_kg: number | null;
  best_load_reps: number | null;
  volume_kg: number;
  total_reps: number;
  bilbo: { load_kg: number | null; reps: number }[];
  /** Falta en respuestas guardadas antes del 2026-11-26. */
  gym_machine?: GymMachineRef | null;
}

/** Récords de una máquina; `gym_machine` null = historial sin máquina. */
export interface MachineRecords extends PersonalRecords {
  gym_machine: GymMachineRef | null;
}

export interface StalledExercise {
  exercise_id: number;
  name: string;
  best_e1rm_kg: number;
  /** Primera vez que se alcanzó el récord (fecha local). */
  best_date: string;
  sessions_since: number;
  /** null en peso corporal y bandas. */
  deload_kg: number | null;
  /** Cada máquina se evalúa por separado (falta en respuestas antes del 2026-11-26). */
  gym_machine?: GymMachineRef | null;
}

export interface ExerciseStats {
  period: StatsPeriod;
  exercise: { id: number; name: string; uses_bodyweight: boolean; kind?: 'strength' };
  sessions: ExerciseSessionStats[];
  /** Antes del 2026-11-26 era un solo objeto (sin máquinas). */
  records: MachineRecords[] | PersonalRecords;
  /** Antes del 2026-11-26 era un objeto o null; falta en cachés de antes del 2026-11-13. */
  stalled?: StalledExercise[] | StalledExercise | null;
}

/** Récords por máquina (máquinas por nombre, "Sin máquina" al final), aunque venga de una caché vieja. */
export function recordsByMachine(stats: ExerciseStats): MachineRecords[] {
  return Array.isArray(stats.records) ? stats.records : [{ gym_machine: null, ...stats.records }];
}

/** Estancamientos del ejercicio (uno por máquina), aunque venga de una caché vieja. */
export function stalledList(stats: ExerciseStats): StalledExercise[] {
  if (Array.isArray(stats.stalled)) return stats.stalled;
  return stats.stalled ? [stats.stalled] : [];
}

/** "Jalón en polea · Roja" o solo el nombre si no tiene máquina. */
export function stalledTitle(item: StalledExercise): string {
  return item.gym_machine ? `${item.name} · ${item.gym_machine.name}` : item.name;
}

export interface CardioSessionStats {
  workout_id: string;
  date: string;
  minutes: number;
  distance_km: number | null;
  calories: number | null;
  avg_speed_kmh: number | null;
  avg_incline_pct: number | null;
  avg_heart_rate: number | null;
}

export interface CardioExerciseStats {
  period: StatsPeriod;
  exercise: { id: number; name: string; kind: 'cardio' };
  sessions: CardioSessionStats[];
}

export interface CardioSummary {
  minutes: number;
  sessions: number;
  distance_km: number;
}

export function isCardioStats(stats: ExerciseStats | CardioExerciseStats): stats is CardioExerciseStats {
  return stats.exercise.kind === 'cardio';
}

export type RecentRecord = { exercise_id: number; exercise_name: string } & (
  | ({ type: 'heaviest' } & HeaviestRecord)
  | ({ type: 'best_e1rm' } & BestE1rmRecord)
);

export interface StatsOverview {
  period: StatsPeriod;
  sessions: number;
  sessions_per_week: number;
  effective_sets: number;
  streak_weeks: number;
  recent_records: RecentRecord[];
  /** Falta en respuestas guardadas en caché antes del 2026-11-16. */
  cardio?: CardioSummary;
  exercises: { id: number; name: string; sessions: number; kind?: ExerciseKind }[];
}

export type MuscleStatus = 'none' | 'low' | 'in_range' | 'high';

export interface MuscleSetsEntry {
  muscle: MuscleGroup;
  sets: number;
  sets_per_week: number;
  status: MuscleStatus;
}

export interface MuscleSets {
  period: StatsPeriod;
  weeks: number;
  muscles: MuscleSetsEntry[];
}

export interface Consistency {
  period: StatsPeriod;
  streak_weeks: number;
  weeks: { week_start: string; sessions: number }[];
  days: { date: string; sessions: number }[];
}

export interface BodyweightPoint {
  date: string;
  bodyweight_kg: number;
  source: 'metric' | 'workout';
}

export interface BodyweightSeries {
  period: StatsPeriod;
  points: BodyweightPoint[];
}
