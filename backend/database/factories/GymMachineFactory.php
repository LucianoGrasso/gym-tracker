<?php

namespace Database\Factories;

use App\Enums\Equipment;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

class GymMachineFactory extends Factory
{
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'name' => ucfirst(fake()->unique()->colorName()),
            'equipment' => Equipment::Cable,
        ];
    }

    public function archived(): static
    {
        return $this->state(['archived_at' => now()]);
    }
}
