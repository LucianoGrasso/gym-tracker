<?php

namespace App\Services;

use App\Enums\SetType;
use App\Models\WorkoutExercise;
use Illuminate\Database\Eloquent\Collection;

/**
 * "Última vez" de cada ejercicio. Con `$preferredTypes` (exercise_id => tipo de serie del día de rutina)
 * gana la última sesión hecha con ese tipo, para que el día Bilbo no muestre el día pesado y viceversa;
 * si nunca se hizo con ese tipo, se usa la última de cualquier tipo.
 */
class LastPerformanceService
{
    /**
     * Most recent session (by workout date, then start time) that has at least one set,
     * for each given exercise.
     *
     * @param  list<int>  $exerciseIds
     * @param  array<int, SetType>  $preferredTypes
     * @return array<int, WorkoutExercise> keyed by exercise_id
     */
    public function forExercises(array $exerciseIds, array $preferredTypes = []): array
    {
        $result = [];
        foreach ($this->ranked($exerciseIds, $preferredTypes) as $session) {
            $result[$session->exercise_id] ??= $session;
        }

        return $result;
    }

    /**
     * Most recent session with sets for each exercise and machine. Key 0 = untagged history (no machine).
     *
     * @param  list<int>  $exerciseIds
     * @param  array<int, SetType>  $preferredTypes
     * @return array<int, array<int, WorkoutExercise>> exercise_id => machine id (0 = none) => session
     */
    public function forExercisesByMachine(array $exerciseIds, array $preferredTypes = []): array
    {
        $result = [];
        foreach ($this->ranked($exerciseIds, $preferredTypes) as $session) {
            $result[$session->exercise_id][$session->gym_machine_id ?? 0] ??= $session;
        }

        return $result;
    }

    /**
     * Sessions of the preferred set type first, each group newest first.
     *
     * @param  list<int>  $exerciseIds
     * @param  array<int, SetType>  $preferredTypes
     * @return list<WorkoutExercise>
     */
    private function ranked(array $exerciseIds, array $preferredTypes): array
    {
        if ($exerciseIds === []) {
            return [];
        }
        $sessions = $this->sessionsNewestFirst($exerciseIds)->all();
        $preferred = fn (WorkoutExercise $s) => ($preferredTypes[$s->exercise_id] ?? null) === $s->default_set_type;

        return [
            ...array_filter($sessions, $preferred),
            ...array_filter($sessions, fn (WorkoutExercise $s) => ! $preferred($s)),
        ];
    }

    /**
     * @param  list<int>  $exerciseIds
     * @return Collection<int, WorkoutExercise>
     */
    private function sessionsNewestFirst(array $exerciseIds): Collection
    {
        return WorkoutExercise::query()
            ->select('workout_exercises.*', 'workouts.date as workout_date')
            ->join('workouts', 'workouts.id', '=', 'workout_exercises.workout_id')
            ->whereIn('workout_exercises.exercise_id', $exerciseIds)
            ->whereHas('sets')
            ->orderByDesc('workouts.date')
            ->orderByDesc('workouts.started_at')
            ->with(['sets', 'gymMachine'])
            ->get();
    }
}
