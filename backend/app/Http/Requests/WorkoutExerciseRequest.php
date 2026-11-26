<?php

namespace App\Http\Requests;

use App\Enums\SetType;
use App\Models\Exercise;
use App\Models\GymMachine;
use App\Models\WorkoutExercise;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class WorkoutExerciseRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        $userId = $this->user()->id;

        return [
            'workout_id' => ['required', 'string', Rule::exists('workouts', 'id')->where('user_id', $userId)],
            'exercise_id' => ['required', 'integer', Rule::exists('exercises', 'id')->where('user_id', $userId)],
            'gym_machine_id' => ['sometimes', 'nullable', 'integer'],
            'position' => ['required', 'integer', 'between:0,100'],
            'target_sets' => ['nullable', 'integer', 'between:1,20'],
            'target_reps_min' => ['nullable', 'integer', 'between:1,100'],
            'target_reps_max' => ['nullable', 'integer', 'between:1,100'],
            'target_text' => ['nullable', 'string', 'max:150'],
            'default_set_type' => ['required', Rule::enum(SetType::class)],
            'rest_seconds' => ['required', 'integer', 'between:0,900'],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }

    /** La máquina debe ser del usuario, del mismo equipo que el ejercicio y estar activa (o ya guardada aquí: reenvío del outbox). */
    public function after(): array
    {
        return [function (Validator $validator) {
            $machineId = $this->input('gym_machine_id');
            if ($machineId === null || $validator->errors()->isNotEmpty()) {
                return;
            }
            $machine = GymMachine::query()->find($machineId);
            $exercise = Exercise::query()->find($this->input('exercise_id'));
            $alreadySaved = WorkoutExercise::query()
                ->whereKey(strtolower((string) $this->route('workoutExercise')))
                ->where('gym_machine_id', $machineId)
                ->exists();

            $valid = $machine !== null
                && $exercise !== null
                && $machine->equipment === $exercise->equipment
                && ($machine->archived_at === null || $alreadySaved);
            if (! $valid) {
                $validator->errors()->add('gym_machine_id', 'Esa máquina no sirve para este ejercicio.');
            }
        }];
    }
}
