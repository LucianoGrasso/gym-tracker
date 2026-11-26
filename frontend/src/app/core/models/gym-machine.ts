import type { Equipment, ExerciseSession } from './exercise';

/** Una máquina concreta del gimnasio (p. ej. la polea Roja): cada una tiene su propio historial. */
export interface GymMachine {
  id: number;
  name: string;
  equipment: Equipment;
  archived_at: string | null;
  has_history: boolean;
}

export type GymMachineRef = Pick<GymMachine, 'id' | 'name'>;
export type GymMachineInput = Pick<GymMachine, 'name' | 'equipment'>;

/** Última sesión en una máquina; `gym_machine_id` null = historial sin máquina. */
export interface MachinePerformance {
  gym_machine_id: number | null;
  session: ExerciseSession;
}
