<?php

namespace App\Http\Requests;

use App\Enums\Equipment;
use App\Models\GymMachine;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class GymMachineRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if (is_string($this->input('name'))) {
            $this->merge(['name' => trim($this->input('name'))]);
        }
    }

    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:40'],
            'equipment' => ['required', Rule::enum(Equipment::class)],
        ];
    }

    public function after(): array
    {
        return [function (Validator $validator) {
            $machine = $this->route('gymMachine');
            $current = $machine instanceof GymMachine ? $machine : null;

            if (is_string($this->input('name')) && GymMachine::nameTaken($this->input('name'), $current?->id)) {
                $validator->errors()->add('name', 'Ya tienes una máquina con ese nombre.');
            }
            if (
                $current
                && $this->input('equipment') !== $current->equipment->value
                && $current->workoutExercises()->exists()
            ) {
                $validator->errors()->add('equipment', 'La máquina tiene historial: no puedes cambiar su tipo.');
            }
        }];
    }

    public function messages(): array
    {
        return ['name.required' => 'El nombre es obligatorio.'];
    }
}
