<?php

use App\Enums\SetType;
use App\Models\Exercise;
use App\Models\GymMachine;
use App\Models\Workout;
use App\Models\WorkoutExercise;
use App\Models\WorkoutSet;
use App\Services\LastPerformanceService;

function sessionWith(Exercise $exercise, string $date, array $sets, ?int $machineId = null, SetType $setType = SetType::Normal): WorkoutExercise
{
    $workout = Workout::factory()->create(['user_id' => $exercise->user_id, 'date' => $date]);
    $workoutExercise = WorkoutExercise::factory()->create([
        'workout_id' => $workout->id,
        'exercise_id' => $exercise->id,
        'gym_machine_id' => $machineId,
        'default_set_type' => $setType,
    ]);
    foreach ($sets as $i => [$weight, $reps]) {
        WorkoutSet::factory()->create([
            'workout_exercise_id' => $workoutExercise->id,
            'set_number' => $i + 1,
            'weight_kg' => $weight,
            'reps' => $reps,
        ]);
    }

    return $workoutExercise;
}

it('returns the most recent session with sets per exercise', function () {
    $bench = Exercise::factory()->create();
    $pullUps = Exercise::factory()->create(['user_id' => $bench->user_id]);
    sessionWith($bench, '2026-10-20', [[40, 30]]);
    $latest = sessionWith($bench, '2026-10-27', [[42.5, 31], [42.5, 10]]);
    sessionWith($bench, '2026-10-30', []);
    $pull = sessionWith($pullUps, '2026-10-28', [[0, 6]]);

    $result = app(LastPerformanceService::class)->forExercises([$bench->id, $pullUps->id]);

    expect($result)->toHaveKeys([$bench->id, $pullUps->id])
        ->and($result[$bench->id]->id)->toBe($latest->id)
        ->and($result[$bench->id]->sets)->toHaveCount(2)
        ->and(substr($result[$bench->id]->workout_date, 0, 10))->toBe('2026-10-27')
        ->and($result[$pullUps->id]->id)->toBe($pull->id);
});

it('returns an empty array for no exercises or no history', function () {
    $exercise = Exercise::factory()->create();

    expect(app(LastPerformanceService::class)->forExercises([]))->toBe([])
        ->and(app(LastPerformanceService::class)->forExercises([$exercise->id]))->toBe([]);
});

it('returns the most recent session per machine, untagged history under key 0', function () {
    $pulldown = Exercise::factory()->create(['equipment' => 'cable']);
    $red = GymMachine::factory()->create(['user_id' => $pulldown->user_id]);
    $gray = GymMachine::factory()->create(['user_id' => $pulldown->user_id]);
    $untagged = sessionWith($pulldown, '2026-10-01', [[40, 10]]);
    sessionWith($pulldown, '2026-10-10', [[17, 10]], $red->id);
    $latestRed = sessionWith($pulldown, '2026-10-20', [[18, 10]], $red->id);
    $latestGray = sessionWith($pulldown, '2026-10-15', [[22, 10]], $gray->id);

    $result = app(LastPerformanceService::class)->forExercisesByMachine([$pulldown->id]);

    expect(array_keys($result[$pulldown->id]))->toEqualCanonicalizing([0, $red->id, $gray->id])
        ->and($result[$pulldown->id][$red->id]->id)->toBe($latestRed->id)
        ->and($result[$pulldown->id][$gray->id]->id)->toBe($latestGray->id)
        ->and($result[$pulldown->id][0]->id)->toBe($untagged->id)
        ->and(app(LastPerformanceService::class)->forExercisesByMachine([]))->toBe([]);
});

it('prefers the latest session done with the same set type (Bilbo vs heavy day)', function () {
    $bench = Exercise::factory()->create();
    $bilbo = sessionWith($bench, '2026-12-01', [[42.5, 31]], null, SetType::Bilbo);
    $heavy = sessionWith($bench, '2026-12-03', [[75, 5], [75, 4]], null, SetType::Heavy);
    $service = app(LastPerformanceService::class);

    expect($service->forExercises([$bench->id], [$bench->id => SetType::Bilbo])[$bench->id]->id)->toBe($bilbo->id)
        ->and($service->forExercises([$bench->id], [$bench->id => SetType::Heavy])[$bench->id]->id)->toBe($heavy->id)
        ->and($service->forExercises([$bench->id])[$bench->id]->id)->toBe($heavy->id);
});

it('falls back to the latest session of any type when the set type was never done', function () {
    $bench = Exercise::factory()->create();
    $heavy = sessionWith($bench, '2026-12-03', [[75, 5]], null, SetType::Heavy);

    expect(app(LastPerformanceService::class)->forExercises([$bench->id], [$bench->id => SetType::Bilbo])[$bench->id]->id)
        ->toBe($heavy->id);
});

it('prefers the same set type per machine too', function () {
    $pulldown = Exercise::factory()->create(['equipment' => 'cable']);
    $red = GymMachine::factory()->create(['user_id' => $pulldown->user_id]);
    $bilboRed = sessionWith($pulldown, '2026-12-01', [[20, 30]], $red->id, SetType::Bilbo);
    sessionWith($pulldown, '2026-12-03', [[40, 6]], $red->id, SetType::Heavy);
    $untagged = sessionWith($pulldown, '2026-11-01', [[35, 8]], null, SetType::Heavy);

    $result = app(LastPerformanceService::class)->forExercisesByMachine([$pulldown->id], [$pulldown->id => SetType::Bilbo]);

    expect($result[$pulldown->id][$red->id]->id)->toBe($bilboRed->id)
        ->and($result[$pulldown->id][0]->id)->toBe($untagged->id);
});
