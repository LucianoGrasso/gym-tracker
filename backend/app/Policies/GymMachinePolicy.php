<?php

namespace App\Policies;

use App\Models\GymMachine;
use App\Models\User;

class GymMachinePolicy
{
    public function manage(User $user, GymMachine $gymMachine): bool
    {
        return $gymMachine->user_id === $user->id;
    }
}
