<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Deleting a user failed: the cascade reached exercises/gym_machines while
 * their routine_day_exercises/workout_exercises (deleted by another cascade
 * branch) still existed. Postgres checks RESTRICT, and even NO ACTION, after
 * each internal cascade statement, so these keys are NO ACTION and DEFERRABLE
 * INITIALLY DEFERRED (checked at commit, Postgres only; SQLite already checks
 * NO ACTION at the end of the statement). Deleting an exercise or machine with
 * history is still refused.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->setOnDelete('no action');
    }

    public function down(): void
    {
        $this->setOnDelete('restrict');
    }

    private function setOnDelete(string $action): void
    {
        $deferred = $action === 'no action';

        Schema::table('routine_day_exercises', function (Blueprint $table) use ($action, $deferred) {
            $table->dropForeign(['exercise_id']);
            $table->foreign('exercise_id')->references('id')->on('exercises')->onDelete($action)
                ->deferrable($deferred)->initiallyImmediate(! $deferred);
        });

        Schema::table('workout_exercises', function (Blueprint $table) use ($action, $deferred) {
            $table->dropForeign(['exercise_id']);
            $table->dropForeign(['gym_machine_id']);
            $table->foreign('exercise_id')->references('id')->on('exercises')->onDelete($action)
                ->deferrable($deferred)->initiallyImmediate(! $deferred);
            $table->foreign('gym_machine_id')->references('id')->on('gym_machines')->onDelete($action)
                ->deferrable($deferred)->initiallyImmediate(! $deferred);
        });
    }
};
