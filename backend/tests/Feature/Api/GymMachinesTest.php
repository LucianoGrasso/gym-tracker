<?php

use App\Models\Exercise;
use App\Models\GymMachine;
use App\Models\User;
use App\Models\WorkoutExercise;

beforeEach(function () {
    $this->user = User::factory()->create();
    $this->actingAs($this->user);
});

function machineWithHistory(GymMachine $machine): void
{
    $exercise = Exercise::factory()->for($machine->user)->create(['equipment' => $machine->equipment]);
    WorkoutExercise::factory()->create(['exercise_id' => $exercise->id, 'gym_machine_id' => $machine->id]);
}

it('lists the active machines of the user ordered by equipment and name', function () {
    GymMachine::factory()->for($this->user)->create(['name' => 'Roja', 'equipment' => 'cable']);
    GymMachine::factory()->for($this->user)->create(['name' => 'Gris', 'equipment' => 'cable']);
    GymMachine::factory()->for($this->user)->create(['name' => 'Prensa', 'equipment' => 'machine']);
    GymMachine::factory()->for($this->user)->archived()->create(['name' => 'Vieja']);
    GymMachine::factory()->create(['name' => 'Ajena']);

    $this->getJson('/api/gym-machines')
        ->assertOk()
        ->assertJsonPath('data.*.name', ['Gris', 'Roja', 'Prensa'])
        ->assertJsonPath('data.0.has_history', false);
});

it('includes archived machines when asked', function () {
    GymMachine::factory()->for($this->user)->create(['name' => 'Roja']);
    GymMachine::factory()->for($this->user)->archived()->create(['name' => 'Vieja']);

    $this->getJson('/api/gym-machines?archived=1')->assertOk()->assertJsonCount(2, 'data');
});

it('creates and renames a machine', function () {
    $id = $this->postJson('/api/gym-machines', ['name' => ' Roja ', 'equipment' => 'cable'])
        ->assertCreated()
        ->assertJsonPath('data.name', 'Roja')
        ->assertJsonPath('data.equipment', 'cable')
        ->json('data.id');

    $this->putJson("/api/gym-machines/{$id}", ['name' => 'Roja del fondo', 'equipment' => 'cable'])
        ->assertOk()
        ->assertJsonPath('data.name', 'Roja del fondo');
});

it('rejects a repeated name among active machines, ignoring case', function () {
    GymMachine::factory()->for($this->user)->create(['name' => 'Roja']);
    GymMachine::factory()->for($this->user)->archived()->create(['name' => 'Gris']);

    $this->postJson('/api/gym-machines', ['name' => 'roja', 'equipment' => 'cable'])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['name']);
    $this->postJson('/api/gym-machines', ['name' => 'Gris', 'equipment' => 'cable'])->assertCreated();
});

it('refuses to change the equipment of a machine with history', function () {
    $machine = GymMachine::factory()->for($this->user)->create(['name' => 'Roja']);
    machineWithHistory($machine);

    $this->putJson("/api/gym-machines/{$machine->id}", ['name' => 'Roja', 'equipment' => 'machine'])
        ->assertStatus(422)
        ->assertJsonValidationErrors(['equipment']);
});

it('deletes a machine without history and refuses with history', function () {
    $unused = GymMachine::factory()->for($this->user)->create();
    $used = GymMachine::factory()->for($this->user)->create();
    machineWithHistory($used);

    $this->deleteJson("/api/gym-machines/{$unused->id}")->assertNoContent();
    $this->deleteJson("/api/gym-machines/{$used->id}")->assertStatus(409);
    expect(GymMachine::count())->toBe(1);
});

it('archives and restores a machine', function () {
    $machine = GymMachine::factory()->for($this->user)->create(['name' => 'Roja']);

    $this->postJson("/api/gym-machines/{$machine->id}/archive")->assertOk();
    expect($machine->fresh()->archived_at)->not->toBeNull();

    $this->postJson("/api/gym-machines/{$machine->id}/restore")->assertOk()->assertJsonPath('data.archived_at', null);
});

it('refuses to restore a machine whose name is taken by an active one', function () {
    $old = GymMachine::factory()->for($this->user)->archived()->create(['name' => 'Roja']);
    GymMachine::factory()->for($this->user)->create(['name' => 'Roja']);

    $this->postJson("/api/gym-machines/{$old->id}/restore")
        ->assertStatus(422)
        ->assertJsonValidationErrors(['name']);
});

it('does not let a user touch machines of another user', function () {
    $foreign = GymMachine::factory()->create();

    $this->putJson("/api/gym-machines/{$foreign->id}", ['name' => 'X', 'equipment' => 'cable'])->assertNotFound();
    $this->deleteJson("/api/gym-machines/{$foreign->id}")->assertNotFound();
});
