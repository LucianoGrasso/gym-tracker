import type { GymMachine, GymMachineRef } from '../models/gym-machine';
import type { SessionExercise } from '../models/workout';

/** Máquinas activas del mismo tipo de equipo que el ejercicio (cardio nunca usa máquinas). */
export function candidateMachines(item: SessionExercise, machines: GymMachine[]): GymMachine[] {
  const equipment = item.exercise.equipment;
  if (!equipment || item.exercise.kind === 'cardio') return [];
  return machines.filter((m) => m.archived_at === null && m.equipment === equipment);
}

/** Hay que preguntar "¿En qué máquina?" antes de la primera serie. */
export function needsMachine(item: SessionExercise, machines: GymMachine[]): boolean {
  return !item.gym_machine && item.sets.length === 0 && candidateMachines(item, machines).length >= 2;
}

/** Asigna la máquina y cambia la referencia de "la última vez" a la de esa máquina. */
export function withMachine(item: SessionExercise, machine: GymMachineRef): SessionExercise {
  const gym_machine = { id: machine.id, name: machine.name };
  const byMachine = item.last_performance_by_machine;
  if (!byMachine) return { ...item, gym_machine };
  const own = byMachine.find((e) => e.gym_machine_id === machine.id)?.session ?? null;
  const untagged = byMachine.find((e) => e.gym_machine_id === null)?.session ?? null;
  return {
    ...item,
    gym_machine,
    last_performance: own ?? untagged,
    reference_fallback: own === null && untagged !== null,
  };
}
