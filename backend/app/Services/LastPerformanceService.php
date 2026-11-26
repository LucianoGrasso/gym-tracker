<?php

namespace App\Services;

use App\Models\WorkoutExercise;
use Illuminate\Database\Eloquent\Collection;

class LastPerformanceService
{
    /**
     * Most recent session (by workout date, then start time) that has at least one set,
     * for each given exercise.
     *
     * @param  list<int>  $exerciseIds
     * @return array<int, WorkoutExercise> keyed by exercise_id
     */
    public function forExercises(array $exerciseIds): array
    {
        if ($exerciseIds === []) {
            return [];
        }

        return $this->sessionsNewestFirst($exerciseIds)
            ->unique('exercise_id')
            ->keyBy('exercise_id')
            ->all();
    }

    /**
     * Most recent session with sets for each exercise and machine. Key 0 = untagged history (no machine).
     *
     * @param  list<int>  $exerciseIds
     * @return array<int, array<int, WorkoutExercise>> exercise_id => machine id (0 = none) => session
     */
    public function forExercisesByMachine(array $exerciseIds): array
    {
        $result = [];
        if ($exerciseIds === []) {
            return $result;
        }
        foreach ($this->sessionsNewestFirst($exerciseIds) as $session) {
            $result[$session->exercise_id][$session->gym_machine_id ?? 0] ??= $session;
        }

        return $result;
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
