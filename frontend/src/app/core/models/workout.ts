import type { Equipment, Exercise, ExerciseSession, SetType, WorkoutSet } from './exercise';
import type { GymMachineRef, MachinePerformance } from './gym-machine';

/** `equipment` puede faltar en sesiones guardadas en el dispositivo antes del 2026-11-13. */
export type ExerciseRef = Pick<Exercise, 'id' | 'name' | 'uses_bodyweight' | 'is_unilateral' | 'kind'> & {
  equipment?: Equipment;
};

export type WorkoutSetInput = Omit<WorkoutSet, 'id' | 'set_number'>;

export interface SessionExercise {
  id: string;
  exercise: ExerciseRef;
  position: number;
  target_sets: number | null;
  target_reps_min: number | null;
  target_reps_max: number | null;
  target_text: string | null;
  default_set_type: SetType;
  rest_seconds: number;
  notes: string | null;
  /** Lo que se hizo la última vez (solo informativo, no se sincroniza). */
  last_performance: ExerciseSession | null;
  /** Máquina usada en esta sesión (p. ej. polea Roja); null/ausente = sin máquina. */
  gym_machine?: GymMachineRef | null;
  /** Última sesión en cada máquina, para cambiar la referencia al elegir una (no se sincroniza). */
  last_performance_by_machine?: MachinePerformance[];
  /** La máquina elegida no tiene historial: `last_performance` es la última sesión sin máquina (solo local). */
  reference_fallback?: boolean;
  sets: WorkoutSet[];
  /** Terminado antes de completar sus series (solo local: no se sincroniza). */
  ended_early?: boolean;
}

/** Documento local de una sesión (en curso o pasada). */
export interface Session {
  id: string;
  routine_day_id: number | null;
  name: string;
  date: string;
  started_at: string;
  finished_at: string | null;
  bodyweight_kg: number | null;
  notes: string | null;
  exercises: SessionExercise[];
}

export interface WorkoutSummary {
  id: string;
  routine_day_id: number | null;
  routine_day_name: string | null;
  date: string;
  started_at: string;
  finished_at: string | null;
  bodyweight_kg: number | null;
  notes: string | null;
  exercises_count: number;
  sets_count: number;
  /** Datos de Apple Salud que envía el Atajo "GymTracker Salud". */
  avg_heart_rate: number | null;
  max_heart_rate: number | null;
  active_calories: number | null;
  health_synced_at: string | null;
}

export interface WorkoutExerciseDetail
  extends Omit<SessionExercise, 'exercise' | 'last_performance' | 'last_performance_by_machine' | 'reference_fallback'> {
  workout_id: string;
  exercise: Exercise;
}

export interface WorkoutDetail extends Omit<WorkoutSummary, 'exercises_count' | 'sets_count'> {
  exercises: WorkoutExerciseDetail[];
}
