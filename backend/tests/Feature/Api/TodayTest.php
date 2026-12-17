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
use Illuminate\Support\Carbon;

beforeEach(function () {
    $this->user = User::factory()->create();
    $this->actingAs($this->user);
    $this->routine = Routine::factory()->for($this->user)->create(['name' => 'Rutina 4 días', 'is_active' => true]);
    $this->monday = RoutineDay::factory()->for($this->routine)->create(['name' => 'Lunes – Pecho', 'weekday' => 1, 'position' => 0]);
    RoutineDay::factory()->for($this->routine)->create(['name' => 'Martes – Espalda', 'weekday' => 2, 'position' => 1]);
    $this->bench = Exercise::factory()->for($this->user)->create(['name' => 'Press de banca']);
    RoutineDayExercise::factory()->for($this->monday, 'routineDay')->create(['exercise_id' => $this->bench->id, 'default_set_type' => 'bilbo']);
});

it('returns the day that matches today in America/Santiago with the last performance', function () {
    $workout = Workout::factory()->for($this->user)->create(['date' => '2026-10-26']);
    $workoutExercise = WorkoutExercise::factory()->create(['workout_id' => $workout->id, 'exercise_id' => $this->bench->id]);
    WorkoutSet::factory()->create(['workout_exercise_id' => $workoutExercise->id, 'weight_kg' => 42.5, 'reps' => 30, 'set_type' => 'bilbo']);

    // 02:00 UTC del martes = 23:00 del lunes en Santiago (UTC-3)
    $this->travelTo(Carbon::parse('2026-11-03 02:00:00', 'UTC'));

    $this->getJson('/api/today')
        ->assertOk()
        ->assertJsonPath('data.date', '2026-11-02')
        ->assertJsonPath('data.weekday', 1)
        ->assertJsonPath('data.routine.name', 'Rutina 4 días')
        ->assertJsonPath('data.day.name', 'Lunes – Pecho')
        ->assertJsonPath('data.day.exercises.0.exercise.name', 'Press de banca')
        ->assertJsonPath('data.day.exercises.0.default_set_type', 'bilbo')
        ->assertJsonPath('data.day.exercises.0.last_performance.date', '2026-10-26')
        ->assertJsonPath('data.day.exercises.0.last_performance.sets.0.weight_kg', 42.5)
        ->assertJsonPath('data.days.*.name', ['Lunes – Pecho', 'Martes – Espalda']);
});

it('returns a null last performance when there is no history', function () {
    $this->travelTo(Carbon::parse('2026-11-02 15:00:00', 'UTC'));

    $this->getJson('/api/today')->assertJsonPath('data.day.exercises.0.last_performance', null);
});

it('returns no day on a rest day', function () {
    $this->travelTo(Carbon::parse('2026-11-04 15:00:00', 'UTC')); // miércoles

    $this->getJson('/api/today')
        ->assertOk()
        ->assertJsonPath('data.weekday', 3)
        ->assertJsonPath('data.routine.id', $this->routine->id)
        ->assertJsonPath('data.day', null);
});

it('returns nulls without an active routine of the user', function () {
    $this->routine->update(['is_active' => false]);
    Routine::factory()->create(['is_active' => true]);

    $this->getJson('/api/today')
        ->assertOk()
        ->assertJsonPath('data.routine', null)
        ->assertJsonPath('data.day', null)
        ->assertJsonPath('data.days', []);
});

it('returns another day of the active routine when asked for it', function () {
    $this->travelTo(Carbon::parse('2026-11-04 15:00:00', 'UTC')); // miércoles, descanso

    $this->getJson("/api/today?day={$this->monday->id}")
        ->assertOk()
        ->assertJsonPath('data.date', '2026-11-04')
        ->assertJsonPath('data.weekday', 3)
        ->assertJsonPath('data.day.name', 'Lunes – Pecho')
        ->assertJsonPath('data.day.exercises.0.exercise.name', 'Press de banca')
        ->assertJsonPath('data.day.exercises.0.last_performance', null);
});

it('returns 404 for a day outside the active routine', function () {
    $inactive = Routine::factory()->for($this->user)->create(['is_active' => false]);
    $day = RoutineDay::factory()->for($inactive)->create(['weekday' => 1]);

    $this->getJson("/api/today?day={$day->id}")->assertNotFound();
});

it('returns the last performance per machine', function () {
    $red = GymMachine::factory()->for($this->user)->create(['name' => 'Roja']);
    foreach ([['2026-10-20', null, 40.0], ['2026-10-27', $red->id, 17.0]] as [$date, $machineId, $kg]) {
        $workout = Workout::factory()->for($this->user)->create(['date' => $date]);
        $item = WorkoutExercise::factory()->create(['workout_id' => $workout->id, 'exercise_id' => $this->bench->id, 'gym_machine_id' => $machineId]);
        WorkoutSet::factory()->create(['workout_exercise_id' => $item->id, 'weight_kg' => $kg, 'reps' => 10]);
    }
    $this->travelTo(Carbon::parse('2026-11-02 15:00:00', 'UTC'));

    $response = $this->getJson('/api/today')->assertOk();

    $byMachine = collect($response->json('data.day.exercises.0.last_performance_by_machine'))->keyBy('gym_machine_id');
    expect($byMachine)->toHaveCount(2)
        ->and($byMachine[$red->id]['session']['sets'][0]['weight_kg'])->toEqual(17)
        ->and($byMachine[$red->id]['session']['gym_machine']['name'])->toBe('Roja')
        ->and($byMachine['']['session']['sets'][0]['weight_kg'])->toEqual(40);
    $response->assertJsonPath('data.day.exercises.0.last_performance.date', '2026-10-27');
});

it('shows the last time done with the same set type of the day', function () {
    $bilbo = Workout::factory()->for($this->user)->create(['date' => '2026-10-26']);
    $bilboBench = WorkoutExercise::factory()->create(['workout_id' => $bilbo->id, 'exercise_id' => $this->bench->id, 'default_set_type' => 'bilbo']);
    WorkoutSet::factory()->create(['workout_exercise_id' => $bilboBench->id, 'weight_kg' => 42.5, 'reps' => 31, 'set_type' => 'bilbo']);
    $heavy = Workout::factory()->for($this->user)->create(['date' => '2026-10-29']);
    $heavyBench = WorkoutExercise::factory()->create(['workout_id' => $heavy->id, 'exercise_id' => $this->bench->id, 'default_set_type' => 'heavy']);
    WorkoutSet::factory()->create(['workout_exercise_id' => $heavyBench->id, 'weight_kg' => 75, 'reps' => 5, 'set_type' => 'heavy']);
    $this->travelTo(Carbon::parse('2026-11-02 15:00:00', 'UTC'));

    $this->getJson('/api/today')
        ->assertJsonPath('data.day.exercises.0.last_performance.date', '2026-10-26')
        ->assertJsonPath('data.day.exercises.0.last_performance_by_machine.0.session.date', '2026-10-26');
});
