<?php

namespace App\Http\Controllers;

use App\Http\Requests\GymMachineRequest;
use App\Http\Resources\GymMachineResource;
use App\Models\GymMachine;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Http\Response;
use Illuminate\Validation\ValidationException;

class GymMachineController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        $machines = GymMachine::query()
            ->unless($request->boolean('archived'), fn ($query) => $query->active())
            ->withExists('workoutExercises as has_history')
            ->orderBy('equipment')
            ->orderBy('name')
            ->get();

        return GymMachineResource::collection($machines);
    }

    public function store(GymMachineRequest $request): GymMachineResource
    {
        return new GymMachineResource(GymMachine::create($request->validated()));
    }

    public function update(GymMachineRequest $request, GymMachine $gymMachine): GymMachineResource
    {
        $gymMachine->update($request->validated());

        return new GymMachineResource($gymMachine);
    }

    public function destroy(GymMachine $gymMachine): Response
    {
        abort_if(
            $gymMachine->workoutExercises()->exists(),
            409,
            'La máquina tiene historial: archívala en lugar de eliminarla.',
        );
        $gymMachine->delete();

        return response()->noContent();
    }

    public function archive(GymMachine $gymMachine): GymMachineResource
    {
        $gymMachine->update(['archived_at' => now()]);

        return new GymMachineResource($gymMachine);
    }

    public function restore(GymMachine $gymMachine): GymMachineResource
    {
        if (GymMachine::nameTaken($gymMachine->name, $gymMachine->id)) {
            throw ValidationException::withMessages(['name' => 'Ya tienes una máquina activa con ese nombre: renómbrala primero.']);
        }
        $gymMachine->update(['archived_at' => null]);

        return new GymMachineResource($gymMachine);
    }
}
