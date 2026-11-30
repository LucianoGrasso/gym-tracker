<?php

use App\Models\Exercise;
use App\Models\GymMachine;
use App\Models\Routine;
use App\Models\RoutineDay;
use App\Models\RoutineDayExercise;
use App\Models\User;
use App\Models\Workout;
use App\Models\WorkoutExercise;
use App\Models\WorkoutSet;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

it('deletes a user with routines, history and machines in one go', function () {
    $user = User::factory()->create();
    $exercise = Exercise::factory()->for($user)->create();
    $machine = GymMachine::factory()->for($user)->create();
    $day = RoutineDay::factory()->for(Routine::factory()->for($user))->create();
    RoutineDayExercise::factory()->for($day)->for($exercise)->create();
    $workoutExercise = WorkoutExercise::factory()
        ->for(Workout::factory()->for($user))
        ->for($exercise)
        ->create(['gym_machine_id' => $machine->id]);
    WorkoutSet::factory()->for($workoutExercise)->create();

    $user->delete();

    foreach (['exercises', 'gym_machines', 'routines', 'routine_days', 'routine_day_exercises', 'workouts', 'workout_exercises', 'workout_sets'] as $table) {
        expect(DB::table($table)->count())->toBe(0, $table);
    }
});

it('still refuses to delete an exercise that has history', function () {
    $user = User::factory()->create();
    $exercise = Exercise::factory()->for($user)->create();
    WorkoutExercise::factory()->for(Workout::factory()->for($user))->for($exercise)->create();

    DB::table('exercises')->where('id', $exercise->id)->delete();
})->throws(QueryException::class);

it('still refuses to delete a machine that has history', function () {
    $user = User::factory()->create();
    $machine = GymMachine::factory()->for($user)->create();
    WorkoutExercise::factory()
        ->for(Workout::factory()->for($user))
        ->for(Exercise::factory()->for($user))
        ->create(['gym_machine_id' => $machine->id]);

    DB::table('gym_machines')->where('id', $machine->id)->delete();
})->throws(QueryException::class);
