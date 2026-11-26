<?php

use App\Http\Controllers\BodyMetricController;
use App\Http\Controllers\ExerciseController;
use App\Http\Controllers\ExerciseHistoryController;
use App\Http\Controllers\ExerciseLibraryController;
use App\Http\Controllers\GymMachineController;
use App\Http\Controllers\HealthController;
use App\Http\Controllers\HealthSyncController;
use App\Http\Controllers\HealthTokenController;
use App\Http\Controllers\InvitationController;
use App\Http\Controllers\PushController;
use App\Http\Controllers\RoutineController;
use App\Http\Controllers\RoutineDayController;
use App\Http\Controllers\RoutineDayExerciseController;
use App\Http\Controllers\RoutineTemplateController;
use App\Http\Controllers\StatsController;
use App\Http\Controllers\TodayController;
use App\Http\Controllers\WorkoutController;
use App\Http\Controllers\WorkoutExerciseController;
use App\Http\Controllers\WorkoutSetController;
use App\Http\Resources\UserResource;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Route;

Route::get('/health', HealthController::class);

/** Atajo de iOS "GymTracker Salud": solo con un token que tenga la habilidad health:sync. */
Route::middleware(['auth:sanctum', 'demo.active', 'abilities:health:sync'])->group(function () {
    Route::get('/health-sync/workouts', [HealthSyncController::class, 'index']);
    Route::put('/health-sync/workouts/{workout}', [HealthSyncController::class, 'update']);
    Route::post('/health-sync/samples', [HealthSyncController::class, 'samples']);
});

Route::middleware(['auth:sanctum', 'demo.active', 'spa.only'])->group(function () {
    Route::get('/user', fn (Request $request) => new UserResource($request->user()));

    Route::get('/invitations', [InvitationController::class, 'index']);
    Route::post('/invitations', [InvitationController::class, 'store']);
    Route::delete('/invitations/{invitation}', [InvitationController::class, 'destroy']);
    Route::post('/health-token', [HealthTokenController::class, 'store']);
    Route::delete('/health-token', [HealthTokenController::class, 'destroy']);
    Route::get('/push/config', [PushController::class, 'config']);
    Route::post('/push/token', [PushController::class, 'token']);
    Route::get('/today', TodayController::class);

    Route::get('/body-metrics', [BodyMetricController::class, 'index']);
    Route::put('/body-metrics/{date}', [BodyMetricController::class, 'upsert']);

    Route::get('/stats/overview', [StatsController::class, 'overview']);
    Route::get('/stats/muscles', [StatsController::class, 'muscles']);
    Route::get('/stats/consistency', [StatsController::class, 'consistency']);
    Route::get('/stats/bodyweight', [StatsController::class, 'bodyweight']);
    Route::get('/stats/stalled', [StatsController::class, 'stalled']);

    Route::get('/exercises', [ExerciseController::class, 'index']);
    Route::post('/exercises', [ExerciseController::class, 'store']);
    Route::get('/exercise-library', [ExerciseLibraryController::class, 'index']);
    Route::post('/exercises/from-library', [ExerciseLibraryController::class, 'adopt']);
    Route::middleware('can:manage,exercise')->group(function () {
        Route::get('/exercises/{exercise}', [ExerciseController::class, 'show']);
        Route::put('/exercises/{exercise}', [ExerciseController::class, 'update']);
        Route::delete('/exercises/{exercise}', [ExerciseController::class, 'destroy']);
        Route::post('/exercises/{exercise}/archive', [ExerciseController::class, 'archive']);
        Route::post('/exercises/{exercise}/restore', [ExerciseController::class, 'restore']);
        Route::get('/exercises/{exercise}/history', ExerciseHistoryController::class);
        Route::get('/stats/exercises/{exercise}', [StatsController::class, 'exercise']);
    });

    Route::get('/gym-machines', [GymMachineController::class, 'index']);
    Route::post('/gym-machines', [GymMachineController::class, 'store']);
    Route::middleware('can:manage,gymMachine')->group(function () {
        Route::put('/gym-machines/{gymMachine}', [GymMachineController::class, 'update']);
        Route::delete('/gym-machines/{gymMachine}', [GymMachineController::class, 'destroy']);
        Route::post('/gym-machines/{gymMachine}/archive', [GymMachineController::class, 'archive']);
        Route::post('/gym-machines/{gymMachine}/restore', [GymMachineController::class, 'restore']);
    });

    Route::get('/routine-templates', [RoutineTemplateController::class, 'index']);
    Route::post('/routine-templates/{slug}/import', [RoutineTemplateController::class, 'import']);

    Route::get('/routines', [RoutineController::class, 'index']);
    Route::post('/routines', [RoutineController::class, 'store']);
    Route::middleware('can:manage,routine')->group(function () {
        Route::get('/routines/{routine}', [RoutineController::class, 'show']);
        Route::put('/routines/{routine}', [RoutineController::class, 'update']);
        Route::delete('/routines/{routine}', [RoutineController::class, 'destroy']);
        Route::post('/routines/{routine}/activate', [RoutineController::class, 'activate']);
        Route::post('/routines/{routine}/days', [RoutineDayController::class, 'store']);
        Route::put('/routines/{routine}/days/reorder', [RoutineDayController::class, 'reorder']);
        Route::put('/routines/{routine}/schedule', [RoutineDayController::class, 'schedule']);
    });
    Route::middleware('can:manage,routineDay')->group(function () {
        Route::put('/routine-days/{routineDay}', [RoutineDayController::class, 'update']);
        Route::delete('/routine-days/{routineDay}', [RoutineDayController::class, 'destroy']);
        Route::post('/routine-days/{routineDay}/duplicate', [RoutineDayController::class, 'duplicate']);
        Route::post('/routine-days/{routineDay}/exercises', [RoutineDayExerciseController::class, 'store']);
        Route::put('/routine-days/{routineDay}/exercises/reorder', [RoutineDayExerciseController::class, 'reorder']);
    });
    Route::middleware('can:manage,routineDayExercise')->group(function () {
        Route::put('/routine-day-exercises/{routineDayExercise}', [RoutineDayExerciseController::class, 'update']);
        Route::delete('/routine-day-exercises/{routineDayExercise}', [RoutineDayExerciseController::class, 'destroy']);
    });

    Route::get('/workouts', [WorkoutController::class, 'index']);
    Route::get('/workouts/{workout}', [WorkoutController::class, 'show']);
    Route::put('/workouts/{workout}', [WorkoutController::class, 'upsert']);
    Route::delete('/workouts/{workout}', [WorkoutController::class, 'destroy']);
    Route::put('/workout-exercises/{workoutExercise}', [WorkoutExerciseController::class, 'upsert']);
    Route::delete('/workout-exercises/{workoutExercise}', [WorkoutExerciseController::class, 'destroy']);
    Route::put('/workout-sets/{workoutSet}', [WorkoutSetController::class, 'upsert']);
    Route::delete('/workout-sets/{workoutSet}', [WorkoutSetController::class, 'destroy']);
});
