<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class GymMachineResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'equipment' => $this->equipment,
            'archived_at' => $this->archived_at?->toIso8601String(),
            'has_history' => (bool) ($this->has_history ?? $this->workoutExercises()->exists()),
        ];
    }
}
