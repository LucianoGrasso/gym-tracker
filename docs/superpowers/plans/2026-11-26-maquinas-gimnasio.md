# Máquinas del gimnasio — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Separar el historial, las sugerencias y las estadísticas de un ejercicio según la máquina usada (polea Roja / Gris), elegida en cada sesión.

**Architecture:** Tabla `gym_machines` (por usuario, con `equipment`) y FK nullable `workout_exercises.gym_machine_id`. `/today` entrega la última sesión por máquina; el frontend reemplaza `last_performance` al elegir máquina, así toda la lógica de sugerencias existente sigue igual. Las estadísticas agrupan por (ejercicio, máquina).

**Tech Stack:** Laravel 13 + Pest (SQLite en memoria), Angular 22 standalone/zoneless + Signals + Vitest, Dexie, ngx-echarts.

**Spec:** `docs/superpowers/specs/2026-11-26-maquinas-gimnasio-design.md`

## Global Constraints

- Código, tablas y variables en inglés; textos de UI en español (Chile); fechas `dd/mm/aaaa`; decimales con coma.
- Modelos de usuario usan `BelongsToUser`; toda consulta queda restringida al usuario autenticado.
- Validación en Form Requests; lógica de estadísticas en `app/Services/Stats`, nunca en controladores.
- Historial viejo = `gym_machine_id` null ("Sin máquina"); no se migran datos.
- Una máquina con historial se archiva, no se borra (DELETE → 409).
- Respuestas guardadas en caché (Dexie) antes de este cambio deben seguir funcionando (formas viejas de `records` y `stalled`).
- Tests backend: `cd backend && ./vendor/bin/pest`. Frontend: `cd frontend && npx ng test --watch=false`. PHP modificado → `cd backend && vendor/bin/pint --dirty --format agent`.
- Convención interna: en arrays PHP indexados por máquina, la clave `0` significa "Sin máquina" (las claves `null` no existen en PHP). En JSON siempre es `null`.

---

## File Structure

Backend:
- Create `backend/database/migrations/2026_11_26_000001_create_gym_machines_table.php` — tabla + FK en `workout_exercises`.
- Create `backend/app/Models/GymMachine.php`, `backend/database/factories/GymMachineFactory.php`, `backend/app/Policies/GymMachinePolicy.php`.
- Create `backend/app/Http/Requests/GymMachineRequest.php`, `backend/app/Http/Resources/GymMachineResource.php`, `backend/app/Http/Controllers/GymMachineController.php`.
- Modify `backend/routes/api.php`, `backend/app/Models/WorkoutExercise.php`, `backend/app/Http/Requests/WorkoutExerciseRequest.php`, `backend/app/Http/Resources/WorkoutExerciseResource.php`, `backend/app/Http/Resources/ExerciseSessionResource.php`, `backend/app/Http/Controllers/WorkoutController.php`, `backend/app/Http/Controllers/ExerciseHistoryController.php`.
- Modify `backend/app/Services/LastPerformanceService.php`, `backend/app/Http/Controllers/TodayController.php`.
- Modify `backend/app/Services/Stats/SetRow.php`, `StatsDataLoader.php`, `ExerciseProgressService.php`, `StalledExercisesService.php`, `backend/app/Http/Controllers/StatsController.php`.
- Tests: `backend/tests/Feature/Api/GymMachinesTest.php` (new), `WorkoutExercisesTest.php`, `TodayTest.php`, `ExerciseHistoryTest.php`, `StatsTest.php`, `StatsDataLoaderTest.php`, `backend/tests/Feature/Services/LastPerformanceServiceTest.php`, `backend/tests/Unit/Stats/ExerciseProgressTest.php`, `StalledExercisesTest.php`.

Frontend (`frontend/src/app/`):
- Create `core/models/gym-machine.ts`, `core/api/gym-machines-api.ts` (+ spec), `core/workout/machines.ts` (+ spec), `features/machines/machines-page.ts` (+ spec).
- Modify `core/models/exercise.ts`, `core/models/workout.ts`, `core/models/routine.ts`, `core/models/stats.ts`, `core/workout/session-mapping.ts` (+ spec), `core/workout/workout-session.service.ts` (+ spec), `features/workout/exercise-card.ts` (+ spec), `features/workout/workout-page.ts`, `features/stats/exercise-stats-page.ts` (+ spec), `features/stats/stalled-note.ts` (+ spec), `shared/charts/chart-options.ts`, `features/exercises/exercise-detail-page.ts`, `features/account/account-menu.ts`, `app.routes.ts`.

---

### Task 1: Máquinas del gimnasio — modelo y CRUD

**Files:**
- Create: `backend/database/migrations/2026_11_26_000001_create_gym_machines_table.php`
- Create: `backend/app/Models/GymMachine.php`, `backend/database/factories/GymMachineFactory.php`, `backend/app/Policies/GymMachinePolicy.php`
- Create: `backend/app/Http/Requests/GymMachineRequest.php`, `backend/app/Http/Resources/GymMachineResource.php`, `backend/app/Http/Controllers/GymMachineController.php`
- Modify: `backend/routes/api.php`, `backend/app/Models/WorkoutExercise.php`
- Test: `backend/tests/Feature/Api/GymMachinesTest.php`

**Interfaces:**
- Produces: `App\Models\GymMachine` (`id`, `user_id`, `name`, `equipment: Equipment`, `archived_at`), `GymMachine::workoutExercises(): HasMany`, scope `active()`. `WorkoutExercise::gymMachine(): BelongsTo`, fillable `gym_machine_id`. `GymMachineFactory` con estado `archived()`. JSON de máquina: `{ id, name, equipment, archived_at, has_history }`.

- [ ] **Step 1: Migración**

```php
<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('gym_machines', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained()->cascadeOnDelete();
            $table->string('name', 40);
            $table->string('equipment', 20);
            $table->timestamp('archived_at')->nullable();
            $table->timestamps();
            $table->index(['user_id', 'equipment']);
        });

        Schema::table('workout_exercises', function (Blueprint $table) {
            $table->foreignId('gym_machine_id')->nullable()->after('exercise_id')->constrained()->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('workout_exercises', function (Blueprint $table) {
            $table->dropConstrainedForeignId('gym_machine_id');
        });
        Schema::dropIfExists('gym_machines');
    }
};
```

- [ ] **Step 2: Modelo, factory, policy y relación en `WorkoutExercise`**

`backend/app/Models/GymMachine.php`:

```php
<?php

namespace App\Models;

use App\Enums\Equipment;
use App\Models\Concerns\BelongsToUser;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

/** Una máquina concreta del gimnasio (p. ej. la polea Roja): el mismo peso marcado no rinde igual en todas. */
class GymMachine extends Model
{
    use BelongsToUser, HasFactory;

    protected $fillable = ['user_id', 'name', 'equipment', 'archived_at'];

    protected function casts(): array
    {
        return [
            'equipment' => Equipment::class,
            'archived_at' => 'datetime',
        ];
    }

    public function scopeActive(Builder $query): void
    {
        $query->whereNull('archived_at');
    }

    public function workoutExercises(): HasMany
    {
        return $this->hasMany(WorkoutExercise::class);
    }
}
```

`backend/database/factories/GymMachineFactory.php`:

```php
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
```

`backend/app/Policies/GymMachinePolicy.php`:

```php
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
```

En `WorkoutExercise`: agregar `'gym_machine_id'` a `$fillable` (después de `'exercise_id'`), `'gym_machine_id' => 'integer'` a `casts()`, y:

```php
    public function gymMachine(): BelongsTo
    {
        return $this->belongsTo(GymMachine::class);
    }
```

- [ ] **Step 3: Tests del CRUD (fallan)**

`backend/tests/Feature/Api/GymMachinesTest.php`:

```php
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
    $id = $this->postJson('/api/gym-machines', ['name' => 'Roja', 'equipment' => 'cable'])
        ->assertCreated()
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

    $this->postJson("/api/gym-machines/{$machine->id}/archive")->assertOk()->assertJsonPath('data.archived_at', fn ($v) => $v !== null);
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
```

(Con `BelongsToUser`, el route model binding de otra cuenta responde 404, igual que en `ExercisesTest`.)

- [ ] **Step 4: Correr y verificar que falla**

Run: `cd backend && ./vendor/bin/pest tests/Feature/Api/GymMachinesTest.php`
Expected: FAIL (rutas 404 / clases inexistentes).

- [ ] **Step 5: Request, resource, controller y rutas**

`backend/app/Http/Requests/GymMachineRequest.php`:

```php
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
```

Agregar a `GymMachine`:

```php
    /** ¿Otra máquina activa del usuario ya usa este nombre (sin distinguir mayúsculas)? */
    public static function nameTaken(string $name, ?int $exceptId = null): bool
    {
        return static::query()
            ->active()
            ->whereRaw('lower(name) = ?', [mb_strtolower(trim($name))])
            ->when($exceptId, fn (Builder $query) => $query->whereKeyNot($exceptId))
            ->exists();
    }
```

`backend/app/Http/Resources/GymMachineResource.php`:

```php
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
```

`backend/app/Http/Controllers/GymMachineController.php`:

```php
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
        return new GymMachineResource(GymMachine::create([...$request->validated(), 'name' => trim($request->validated('name'))]));
    }

    public function update(GymMachineRequest $request, GymMachine $gymMachine): GymMachineResource
    {
        $gymMachine->update([...$request->validated(), 'name' => trim($request->validated('name'))]);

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
```

`backend/routes/api.php`, dentro del grupo `['auth:sanctum', 'demo.active', 'spa.only']`, junto a los ejercicios (importar `GymMachineController`):

```php
    Route::get('/gym-machines', [GymMachineController::class, 'index']);
    Route::post('/gym-machines', [GymMachineController::class, 'store']);
    Route::middleware('can:manage,gymMachine')->group(function () {
        Route::put('/gym-machines/{gymMachine}', [GymMachineController::class, 'update']);
        Route::delete('/gym-machines/{gymMachine}', [GymMachineController::class, 'destroy']);
        Route::post('/gym-machines/{gymMachine}/archive', [GymMachineController::class, 'archive']);
        Route::post('/gym-machines/{gymMachine}/restore', [GymMachineController::class, 'restore']);
    });
```

- [ ] **Step 6: Correr y verificar que pasa**

Run: `cd backend && ./vendor/bin/pest tests/Feature/Api/GymMachinesTest.php`
Expected: PASS. Si `store` responde 200 en vez de 201: `JsonResource` creado en un POST con modelo `wasRecentlyCreated` responde 201 (igual que ejercicios); no cambiar el test.

- [ ] **Step 7: Suite completa, pint y commit**

```bash
cd backend && ./vendor/bin/pest && vendor/bin/pint --dirty --format agent
git add -A backend && git commit -m "feat(machines): gym machines with CRUD, archive and per-user names"
```

---

### Task 2: Máquina en `workout_exercises` (sincronización y recursos)

**Files:**
- Modify: `backend/app/Http/Requests/WorkoutExerciseRequest.php`, `backend/app/Http/Resources/WorkoutExerciseResource.php`, `backend/app/Http/Resources/ExerciseSessionResource.php`, `backend/app/Http/Controllers/WorkoutController.php:29`, `backend/app/Http/Controllers/WorkoutExerciseController.php`, `backend/app/Http/Controllers/ExerciseHistoryController.php`
- Test: `backend/tests/Feature/Api/WorkoutExercisesTest.php`, `backend/tests/Feature/Api/ExerciseHistoryTest.php`

**Interfaces:**
- Consumes: `GymMachine`, `WorkoutExercise::gymMachine()` (Task 1).
- Produces: `PUT /api/workout-exercises/{id}` acepta `gym_machine_id: ?int`. `WorkoutExerciseResource` y `ExerciseSessionResource` incluyen `gym_machine: {id, name} | null`. `ExerciseSessionResource` espera el modelo con `gymMachine` cargado (o lo carga perezosamente).

- [ ] **Step 1: Tests (fallan)**

Agregar a `WorkoutExercisesTest.php` (importar `App\Models\GymMachine`, `App\Enums\Equipment`):

```php
it('saves the machine used for the exercise', function () {
    $this->exercise->update(['equipment' => Equipment::Cable]);
    $red = GymMachine::factory()->for($this->user)->create(['name' => 'Roja', 'equipment' => 'cable']);
    $id = strtolower((string) Str::ulid());
    $payload = workoutExercisePayload(['workout_id' => $this->workout->id, 'exercise_id' => $this->exercise->id]);

    $this->putJson("/api/workout-exercises/{$id}", [...$payload, 'gym_machine_id' => $red->id])
        ->assertCreated()
        ->assertJsonPath('data.gym_machine', ['id' => $red->id, 'name' => 'Roja']);
    $this->putJson("/api/workout-exercises/{$id}", [...$payload, 'gym_machine_id' => null])
        ->assertOk()
        ->assertJsonPath('data.gym_machine', null);
});

it('rejects a machine of another user, archived or of another equipment', function (Closure $machine) {
    $this->exercise->update(['equipment' => Equipment::Cable]);

    $this->putJson('/api/workout-exercises/'.strtolower((string) Str::ulid()), workoutExercisePayload([
        'workout_id' => $this->workout->id,
        'exercise_id' => $this->exercise->id,
        'gym_machine_id' => $machine($this->user)->id,
    ]))->assertStatus(422)->assertJsonValidationErrors(['gym_machine_id']);
})->with([
    'another user' => [fn (User $user) => GymMachine::factory()->create(['equipment' => 'cable'])],
    'archived' => [fn (User $user) => GymMachine::factory()->for($user)->archived()->create(['equipment' => 'cable'])],
    'other equipment' => [fn (User $user) => GymMachine::factory()->for($user)->create(['equipment' => 'machine'])],
]);

it('accepts again an archived machine already saved on the same exercise (outbox replay)', function () {
    $this->exercise->update(['equipment' => Equipment::Cable]);
    $red = GymMachine::factory()->for($this->user)->create(['equipment' => 'cable']);
    $id = strtolower((string) Str::ulid());
    $payload = workoutExercisePayload(['workout_id' => $this->workout->id, 'exercise_id' => $this->exercise->id, 'gym_machine_id' => $red->id]);
    $this->putJson("/api/workout-exercises/{$id}", $payload)->assertCreated();
    $red->update(['archived_at' => now()]);

    $this->putJson("/api/workout-exercises/{$id}", [...$payload, 'position' => 1])->assertOk();
});
```

Agregar a `ExerciseHistoryTest.php` (seguir los helpers del archivo; si crea sesiones con factories directamente, hacer lo mismo):

```php
it('tells the machine of each session', function () {
    // Crear con factories una sesión del ejercicio con una serie y gym_machine_id = máquina "Roja" del usuario.
    // ...setup con el mismo patrón que los tests existentes del archivo...
    $this->getJson("/api/exercises/{$exercise->id}/history")
        ->assertOk()
        ->assertJsonPath('data.0.gym_machine.name', 'Roja');
});
```

Al implementar, completar el setup copiando el patrón del primer test de `ExerciseHistoryTest.php` y agregando `'gym_machine_id' => GymMachine::factory()->for($user)->create(['name' => 'Roja'])->id` al `WorkoutExercise::factory()->create([...])`.

- [ ] **Step 2: Correr y verificar que falla**

Run: `cd backend && ./vendor/bin/pest tests/Feature/Api/WorkoutExercisesTest.php tests/Feature/Api/ExerciseHistoryTest.php`
Expected: FAIL (`gym_machine` ausente en la respuesta; sin errores de validación).

- [ ] **Step 3: Implementar**

`WorkoutExerciseRequest::rules()` agrega:

```php
            'gym_machine_id' => ['sometimes', 'nullable', 'integer'],
```

y el método:

```php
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
```

(imports: `App\Models\Exercise`, `App\Models\GymMachine`, `App\Models\WorkoutExercise`, `Illuminate\Validation\Validator`. `GymMachine::query()` ya filtra por usuario con `BelongsToUser`.)

`WorkoutExerciseResource`, después de `'exercise' => ...`:

```php
            'gym_machine' => $this->gymMachineRef(),
```

Para no repetir el arreglo en dos resources, agregar a `WorkoutExercise`:

```php
    /** @return array{id: int, name: string}|null */
    public function gymMachineRef(): ?array
    {
        return $this->gym_machine_id === null ? null : ['id' => $this->gym_machine_id, 'name' => $this->gymMachine->name];
    }
```

y en `WorkoutExerciseResource` usar `'gym_machine' => $this->resource->gymMachineRef(),`. En `ExerciseSessionResource` agregar `'gym_machine' => $this->resource->gymMachineRef(),` después de `'date'`.

Eager loading:
- `WorkoutController.php:29`: `->with(['routineDay', 'exercises.exercise', 'exercises.sets', 'exercises.gymMachine'])`.
- `WorkoutExerciseController::upsert`: `$model->load(['exercise', 'gymMachine'])`.
- `ExerciseHistoryController`: `->with(['sets', 'gymMachine'])`.

- [ ] **Step 4: Correr y verificar que pasa**

Run: `cd backend && ./vendor/bin/pest tests/Feature/Api/WorkoutExercisesTest.php tests/Feature/Api/ExerciseHistoryTest.php tests/Feature/Api/WorkoutsTest.php`
Expected: PASS.

- [ ] **Step 5: Suite completa, pint y commit**

```bash
cd backend && ./vendor/bin/pest && vendor/bin/pint --dirty --format agent
git add -A backend && git commit -m "feat(machines): save the machine of each session exercise"
```

---

### Task 3: Última sesión por máquina en `/today`

**Files:**
- Modify: `backend/app/Services/LastPerformanceService.php`, `backend/app/Http/Controllers/TodayController.php`
- Test: `backend/tests/Feature/Services/LastPerformanceServiceTest.php`, `backend/tests/Feature/Api/TodayTest.php`

**Interfaces:**
- Consumes: `WorkoutExercise::gymMachine()`, `gymMachineRef()` (Task 2).
- Produces: `LastPerformanceService::forExercisesByMachine(array $exerciseIds): array<int, array<int, WorkoutExercise>>` — `[exercise_id => [machineKey => WorkoutExercise]]`, `machineKey = gym_machine_id ?? 0`. `/today` → `data.day.exercises.*.last_performance_by_machine: list<{gym_machine_id: ?int, session: ExerciseSession}>`.

- [ ] **Step 1: Tests (fallan)**

En `LastPerformanceServiceTest.php`, extender `sessionWith` con un parámetro opcional `?int $machineId = null` que se pasa como `'gym_machine_id' => $machineId` al factory, y agregar:

```php
it('returns the most recent session per machine, untagged history under key 0', function () {
    $pulldown = Exercise::factory()->create(['equipment' => 'cable']);
    $red = GymMachine::factory()->create(['user_id' => $pulldown->user_id]);
    $gray = GymMachine::factory()->create(['user_id' => $pulldown->user_id]);
    $untagged = sessionWith($pulldown, '2026-10-01', [[40, 10]]);
    sessionWith($pulldown, '2026-10-10', [[17, 10]], $red->id);
    $latestRed = sessionWith($pulldown, '2026-10-20', [[18, 10]], $red->id);
    $latestGray = sessionWith($pulldown, '2026-10-15', [[22, 10]], $gray->id);

    $result = app(LastPerformanceService::class)->forExercisesByMachine([$pulldown->id]);

    expect(array_keys($result[$pulldown->id]))->toEqualCanonicalizing([0, $red->id, $gray->id])
        ->and($result[$pulldown->id][$red->id]->id)->toBe($latestRed->id)
        ->and($result[$pulldown->id][$gray->id]->id)->toBe($latestGray->id)
        ->and($result[$pulldown->id][0]->id)->toBe($untagged->id);
});
```

En `TodayTest.php`:

```php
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
```

(`keyBy` con clave `null` la guarda como `''`.)

- [ ] **Step 2: Correr y verificar que falla**

Run: `cd backend && ./vendor/bin/pest tests/Feature/Services/LastPerformanceServiceTest.php tests/Feature/Api/TodayTest.php`
Expected: FAIL (método inexistente; clave ausente).

- [ ] **Step 3: Implementar**

`LastPerformanceService`: extraer la consulta compartida y agregar el método:

```php
    public function forExercises(array $exerciseIds): array
    {
        if ($exerciseIds === []) {
            return [];
        }

        return $this->sessionsNewestFirst($exerciseIds)
            ->unique('exercise_id')
            ->keyBy('exercise_id')
            ->all();
    }

    /**
     * Most recent session with sets for each exercise and machine. Key 0 = untagged history (no machine).
     *
     * @param  list<int>  $exerciseIds
     * @return array<int, array<int, WorkoutExercise>> exercise_id => machine id (0 = none) => session
     */
    public function forExercisesByMachine(array $exerciseIds): array
    {
        $result = [];
        if ($exerciseIds === []) {
            return $result;
        }
        foreach ($this->sessionsNewestFirst($exerciseIds) as $session) {
            $result[$session->exercise_id][$session->gym_machine_id ?? 0] ??= $session;
        }

        return $result;
    }

    /**
     * @param  list<int>  $exerciseIds
     * @return Collection<int, WorkoutExercise>
     */
    private function sessionsNewestFirst(array $exerciseIds): Collection
    {
        return WorkoutExercise::query()
            ->select('workout_exercises.*', 'workouts.date as workout_date')
            ->join('workouts', 'workouts.id', '=', 'workout_exercises.workout_id')
            ->whereIn('workout_exercises.exercise_id', $exerciseIds)
            ->whereHas('sets')
            ->orderByDesc('workouts.date')
            ->orderByDesc('workouts.started_at')
            ->with(['sets', 'gymMachine'])
            ->get();
    }
```

(import `Illuminate\Database\Eloquent\Collection`.)

`TodayController::dayWithLastPerformance`: agregar `$byMachine = $lastPerformance->forExercisesByMachine($ids);` (con `$ids` = la misma lista que ya se calcula, extraída a una variable) y en cada ítem:

```php
                'last_performance_by_machine' => collect($byMachine[$item->exercise_id] ?? [])
                    ->map(fn (WorkoutExercise $session, int $machineId) => [
                        'gym_machine_id' => $machineId === 0 ? null : $machineId,
                        'session' => (new ExerciseSessionResource($session))->resolve(),
                    ])
                    ->values(),
```

(import `App\Models\WorkoutExercise`.)

- [ ] **Step 4: Correr y verificar que pasa**

Run: `cd backend && ./vendor/bin/pest tests/Feature/Services/LastPerformanceServiceTest.php tests/Feature/Api/TodayTest.php tests/Feature/Api/TodayWeekTest.php`
Expected: PASS.

- [ ] **Step 5: Suite completa, pint y commit**

```bash
cd backend && ./vendor/bin/pest && vendor/bin/pint --dirty --format agent
git add -A backend && git commit -m "feat(machines): last performance per machine in today"
```

---

### Task 4: Estadísticas por máquina (backend)

**Files:**
- Modify: `backend/app/Services/Stats/SetRow.php`, `StatsDataLoader.php`, `ExerciseProgressService.php`, `StalledExercisesService.php`, `backend/app/Http/Controllers/StatsController.php`
- Test: `backend/tests/Feature/Api/StatsDataLoaderTest.php`, `backend/tests/Unit/Stats/ExerciseProgressTest.php`, `backend/tests/Unit/Stats/StalledExercisesTest.php`, `backend/tests/Feature/Api/StatsTest.php`

**Interfaces:**
- Produces:
  - `SetRow` gana `public ?int $gymMachineId = null, public ?string $gymMachineName = null` (al final, con default) y `gymMachine(): ?array{id:int,name:string}`.
  - Cada sesión de `ExerciseProgressService::progress()` gana `'gym_machine' => ?array{id,name}` (última clave). `records` pasa a `list<array{gym_machine: ?array, heaviest, most_reps, best_e1rm}>`: máquinas por nombre y "Sin máquina" al final.
  - Cada ítem de `StalledExercisesService::stalled()` gana `'gym_machine' => ?array{id,name}` (última clave); agrupa por (ejercicio, máquina).
  - `GET /api/stats/exercises/{id}` → `stalled` pasa a ser `list<StalledExercise>` (antes objeto o null).

- [ ] **Step 1: Tests (fallan)**

`StatsDataLoaderTest.php` — nuevo test:

```php
it('tells the machine of each set', function () {
    $user = User::factory()->create();
    $this->actingAs($user);
    $exercise = Exercise::factory()->for($user)->create(['kind' => ExerciseKind::Strength]);
    $red = GymMachine::factory()->for($user)->create(['name' => 'Roja']);
    $workout = loggedWorkout($user, $exercise, '2026-11-02', [[17, 10, SetType::Normal]]);
    WorkoutExercise::query()->where('workout_id', $workout->id)->update(['gym_machine_id' => $red->id]);
    loggedWorkout($user, $exercise, '2026-11-03', [[40, 10, SetType::Normal]]);

    $sets = app(StatsDataLoader::class)->sets();

    expect($sets[0]->gymMachine())->toBe(['id' => $red->id, 'name' => 'Roja'])
        ->and($sets[1]->gymMachine())->toBeNull();
});
```

`ExerciseProgressTest.php`:
- En `'summarizes each session in date order'`: agregar `'gym_machine' => null` como última clave de cada sesión esperada, y cambiar `$result['records']['heaviest']['load_kg']` por `$result['records'][0]['heaviest']['load_kg']`.
- En cualquier otra aserción sobre `$result['records'][...]`, anteponer `[0]`.
- Nuevo test dentro del `describe` de `ExerciseProgressService`:

```php
    it('tags sessions and splits records by machine, untagged last', function () {
        $red = ['gymMachineId' => 1, 'gymMachineName' => 'Roja'];
        $gray = ['gymMachineId' => 2, 'gymMachineName' => 'Gris'];
        $sets = collect([
            statsSet(['workoutId' => 'a', 'date' => '2026-10-01', 'weightKg' => 40.0, 'reps' => 10]),
            statsSet(['workoutId' => 'b', 'date' => '2026-10-08', 'weightKg' => 17.0, 'reps' => 10, ...$red]),
            statsSet(['workoutId' => 'c', 'date' => '2026-10-15', 'weightKg' => 22.0, 'reps' => 10, ...$gray]),
        ]);

        $result = progressService()->progress($sets, null);

        expect(array_column($result['sessions'], 'gym_machine'))->toBe([null, ['id' => 1, 'name' => 'Roja'], ['id' => 2, 'name' => 'Gris']])
            ->and(array_column($result['records'], 'gym_machine'))->toBe([['id' => 2, 'name' => 'Gris'], ['id' => 1, 'name' => 'Roja'], null])
            ->and($result['records'][1]['heaviest']['load_kg'])->toBe(17.0);
    });
```

`StalledExercisesTest.php`:
- En `'flags an exercise without a new best e1RM in four weeks'`: agregar `'gym_machine' => null,` al final del arreglo esperado.
- Nuevo test:

```php
it('evaluates each machine on its own', function () {
    $red = ['gymMachineId' => 1, 'gymMachineName' => 'Roja'];
    $gray = ['gymMachineId' => 2, 'gymMachineName' => 'Gris'];
    // Gris pesa "más": mezclar las dos daría un récord viejo imbatible en la Roja.
    $sessions = [
        stalledSession('2026-10-01', [[30, 10]], $gray),
        stalledSession('2026-10-02', [[17, 10]], $red),
        stalledSession('2026-10-20', [[18, 10]], $red),
        stalledSession('2026-10-27', [[19, 10]], $red),
        stalledSession('2026-11-03', [[20, 10]], $red),
    ];

    expect(stalledRun($sessions, [1 => Equipment::Cable]))->toBe([]);
});
```

Nota: `stalledSession` usa `$extra['exerciseId']` para el `workoutId`; como las dos máquinas tienen fechas distintas, no chocan.

`StatsTest.php`: en `'tells whether an exercise is stalled in its stats'` cambiar a `->assertJsonPath('data.stalled', [])` al inicio y a `data.stalled.0.best_date` / `data.stalled.0.deload_kg` después; en `'returns the progress of an exercise with its records…'` cambiar `data.records.heaviest.*` por `data.records.0.heaviest.*`.

- [ ] **Step 2: Correr y verificar que falla**

Run: `cd backend && ./vendor/bin/pest tests/Unit/Stats tests/Feature/Api/StatsTest.php tests/Feature/Api/StatsDataLoaderTest.php`
Expected: FAIL.

- [ ] **Step 3: Implementar**

`SetRow`: agregar al final del constructor

```php
        public ?int $gymMachineId = null,
        public ?string $gymMachineName = null,
```

y el método

```php
    /** @return array{id: int, name: string}|null */
    public function gymMachine(): ?array
    {
        return $this->gymMachineId === null ? null : ['id' => $this->gymMachineId, 'name' => (string) $this->gymMachineName];
    }
```

`StatsDataLoader::sets()`: `->leftJoin('gym_machines as gm', 'gm.id', '=', 'we.gym_machine_id')`, agregar `'we.gym_machine_id', 'gm.name as gym_machine_name'` al `get([...])` y al `new SetRow(...)`:

```php
                    gymMachineId: $row->gym_machine_id === null ? null : (int) $row->gym_machine_id,
                    gymMachineName: $row->gym_machine_name,
```

`ExerciseProgressService`:
- En `session()`, agregar `'gym_machine' => $first->gymMachine(),` como última clave.
- En `progress()`, reemplazar `'records' => $this->records->records($sets)` por `'records' => $this->recordsByMachine($sets)` y agregar:

```php
    /**
     * All-time records of each machine: named machines by name, untagged history last.
     *
     * @param  Collection<int, SetRow>  $sets
     * @return list<array<string, mixed>>
     */
    private function recordsByMachine(Collection $sets): array
    {
        return $sets
            ->groupBy(fn (SetRow $set) => $set->gymMachineId ?? 0)
            ->map(fn (Collection $machineSets) => [
                'gym_machine' => $machineSets->first()->gymMachine(),
                ...$this->records->records($machineSets),
            ])
            ->sortBy(fn (array $entry) => $entry['gym_machine'] === null ? "\u{10FFFF}" : mb_strtolower($entry['gym_machine']['name']))
            ->values()
            ->all();
    }
```

Actualizar el PHPDoc de `progress()`: `records: list<array<string, mixed>>`. Un ejercicio sin series da `records: []`.

`StalledExercisesService::stalled()`: cambiar `->groupBy('exerciseId')->map(fn (Collection $rows, int $id) => $this->evaluate($rows, $active[$id], $windowStart))` por:

```php
            ->groupBy(fn (SetRow $set) => $set->exerciseId.':'.($set->gymMachineId ?? 0))
            ->map(fn (Collection $rows) => $this->evaluate($rows, $active[$rows->first()->exerciseId], $windowStart))
```

y en `evaluate()` agregar `'gym_machine' => $first->gymMachine(),` como última clave del arreglo devuelto (y en el PHPDoc del `@return` de `stalled()`).

`StatsController::exercise`: `'stalled' => $stalled->stalled($sets, $active, $request->today()->toDateString()),` (sin `[0] ?? null`).

- [ ] **Step 4: Correr y verificar que pasa**

Run: `cd backend && ./vendor/bin/pest tests/Unit/Stats tests/Feature/Api/StatsTest.php tests/Feature/Api/StatsDataLoaderTest.php`
Expected: PASS.

- [ ] **Step 5: Suite completa, pint y commit**

```bash
cd backend && ./vendor/bin/pest && vendor/bin/pint --dirty --format agent
git add -A backend && git commit -m "feat(machines): progress, records and stalled detection per machine"
```

---

### Task 5: Frontend — modelos, API y pantalla "Máquinas del gimnasio"

**Files:**
- Create: `frontend/src/app/core/models/gym-machine.ts`, `frontend/src/app/core/api/gym-machines-api.ts`, `frontend/src/app/core/api/gym-machines-api.spec.ts`, `frontend/src/app/features/machines/machines-page.ts`, `frontend/src/app/features/machines/machines-page.spec.ts`
- Modify: `frontend/src/app/app.routes.ts`, `frontend/src/app/features/account/account-menu.ts`

**Interfaces:**
- Produces:

```ts
// core/models/gym-machine.ts
import type { Equipment, ExerciseSession } from './exercise';

export interface GymMachine {
  id: number;
  name: string;
  equipment: Equipment;
  archived_at: string | null;
  has_history: boolean;
}

export type GymMachineRef = Pick<GymMachine, 'id' | 'name'>;
export type GymMachineInput = Pick<GymMachine, 'name' | 'equipment'>;

/** Última sesión en una máquina; `gym_machine_id` null = historial sin máquina. */
export interface MachinePerformance {
  gym_machine_id: number | null;
  session: ExerciseSession;
}
```

- `GymMachinesApi`: `list(archived = false): Promise<GymMachine[]>`, `create(input)`, `update(id, input)`, `remove(id): Promise<void>`, `archive(id)`, `restore(id)` — todos `Promise<GymMachine>` salvo `remove`.
- Ruta `/maquinas` → `MachinesPage`.
- Clave de caché Dexie: `'gym-machines'` (la usa Task 7).

- [ ] **Step 1: Test de la API (falla)**

`gym-machines-api.spec.ts` — copiar la estructura de `exercises-api.spec.ts` (TestBed con `provideHttpClient()` + `provideHttpClientTesting()`):

```ts
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { describe, expect, it } from 'vitest';
import { GymMachinesApi } from './gym-machines-api';

describe('GymMachinesApi', () => {
  function setup() {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    return { api: TestBed.inject(GymMachinesApi), http: TestBed.inject(HttpTestingController) };
  }

  it('lists active machines and archived ones on demand', async () => {
    const { api, http } = setup();
    const active = api.list();
    http.expectOne('/api/gym-machines').flush({ data: [{ id: 1, name: 'Roja' }] });
    expect(await active).toEqual([{ id: 1, name: 'Roja' }]);

    const all = api.list(true);
    http.expectOne('/api/gym-machines?archived=1').flush({ data: [] });
    expect(await all).toEqual([]);
  });

  it('archives a machine', async () => {
    const { api, http } = setup();
    const result = api.archive(3);
    const req = http.expectOne('/api/gym-machines/3/archive');
    expect(req.request.method).toBe('POST');
    req.flush({ data: { id: 3 } });
    expect(await result).toEqual({ id: 3 });
  });
});
```

Run: `cd frontend && npx ng test --watch=false --include src/app/core/api/gym-machines-api.spec.ts` → FAIL.

- [ ] **Step 2: Modelo + API**

Crear `core/models/gym-machine.ts` (bloque de arriba) y `core/api/gym-machines-api.ts`:

```ts
import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { GymMachine, GymMachineInput } from '../models/gym-machine';

interface Data<T> {
  data: T;
}

@Injectable({ providedIn: 'root' })
export class GymMachinesApi {
  private readonly http = inject(HttpClient);

  async list(archived = false): Promise<GymMachine[]> {
    const params = archived ? new HttpParams().set('archived', '1') : new HttpParams();
    return (await firstValueFrom(this.http.get<Data<GymMachine[]>>('/api/gym-machines', { params }))).data;
  }

  async create(input: GymMachineInput): Promise<GymMachine> {
    return (await firstValueFrom(this.http.post<Data<GymMachine>>('/api/gym-machines', input))).data;
  }

  async update(id: number, input: GymMachineInput): Promise<GymMachine> {
    return (await firstValueFrom(this.http.put<Data<GymMachine>>(`/api/gym-machines/${id}`, input))).data;
  }

  async remove(id: number): Promise<void> {
    await firstValueFrom(this.http.delete(`/api/gym-machines/${id}`));
  }

  async archive(id: number): Promise<GymMachine> {
    return (await firstValueFrom(this.http.post<Data<GymMachine>>(`/api/gym-machines/${id}/archive`, {}))).data;
  }

  async restore(id: number): Promise<GymMachine> {
    return (await firstValueFrom(this.http.post<Data<GymMachine>>(`/api/gym-machines/${id}/restore`, {}))).data;
  }
}
```

Run el spec → PASS.

- [ ] **Step 3: Test de la pantalla (falla)**

`features/machines/machines-page.spec.ts`:

```ts
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { GymMachinesApi } from '../../core/api/gym-machines-api';
import type { GymMachine } from '../../core/models/gym-machine';
import { ConfirmService } from '../../shared/ui/confirm-dialog';
import { MachinesPage } from './machines-page';

const red: GymMachine = { id: 1, name: 'Roja', equipment: 'cable', archived_at: null, has_history: true };
const gray: GymMachine = { id: 2, name: 'Gris', equipment: 'cable', archived_at: null, has_history: false };

async function render(machines: GymMachine[] = [red, gray]) {
  const api = {
    list: vi.fn().mockResolvedValue(machines),
    create: vi.fn().mockImplementation(async (input) => ({ id: 9, archived_at: null, has_history: false, ...input })),
    update: vi.fn(),
    remove: vi.fn().mockResolvedValue(undefined),
    archive: vi.fn().mockResolvedValue({ ...red, archived_at: '2026-11-26T12:00:00Z' }),
    restore: vi.fn(),
  };
  const confirm = { ask: vi.fn().mockResolvedValue(true) };
  TestBed.configureTestingModule({
    providers: [
      { provide: GymMachinesApi, useValue: api },
      { provide: ConfirmService, useValue: confirm },
    ],
  });
  const fixture = TestBed.createComponent(MachinesPage);
  await fixture.whenStable();
  return { fixture, api, confirm, el: fixture.nativeElement as HTMLElement };
}

const button = (el: HTMLElement, label: string) =>
  Array.from(el.querySelectorAll('button')).find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label)!;

describe('MachinesPage', () => {
  it('lists machines grouped by equipment', async () => {
    const { el } = await render();
    expect(el.textContent).toContain('Polea');
    expect(el.textContent).toContain('Roja');
    expect(el.textContent).toContain('Gris');
  });

  it('creates a machine', async () => {
    const { el, fixture, api } = await render([]);
    const name = el.querySelector<HTMLInputElement>('input[name="name"]')!;
    name.value = 'Roja';
    name.dispatchEvent(new Event('input'));
    const equipment = el.querySelector<HTMLSelectElement>('select[name="equipment"]')!;
    equipment.value = 'cable';
    equipment.dispatchEvent(new Event('change'));
    button(el, 'Agregar').click();
    await fixture.whenStable();

    expect(api.create).toHaveBeenCalledWith({ name: 'Roja', equipment: 'cable' });
    expect(el.textContent).toContain('Roja');
  });

  it('archives a machine with history instead of deleting it', async () => {
    const { el, fixture, api, confirm } = await render();
    button(el, 'Eliminar Roja').click();
    await fixture.whenStable();

    expect(confirm.ask).toHaveBeenCalledWith(expect.objectContaining({ confirmLabel: 'Archivar' }));
    expect(api.archive).toHaveBeenCalledWith(1);
    expect(api.remove).not.toHaveBeenCalled();
  });

  it('deletes a machine without history', async () => {
    const { el, fixture, api } = await render();
    button(el, 'Eliminar Gris').click();
    await fixture.whenStable();

    expect(api.remove).toHaveBeenCalledWith(2);
  });
});
```

Run: `cd frontend && npx ng test --watch=false --include src/app/features/machines/machines-page.spec.ts` → FAIL.

- [ ] **Step 4: Implementar `MachinesPage`**

`features/machines/machines-page.ts`. Revisar antes `features/exercises/exercises-page.ts` para copiar las clases de encabezado/página (`section-title`, `card`, `eyebrow`, `SELECT_CLASS`) y mantener el estilo:

```ts
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucidePencil, lucideRotateCcw, lucideTrash2 } from '@ng-icons/lucide';
import { HlmButton } from '@spartan-ng/helm/button';
import { HlmInput } from '@spartan-ng/helm/input';
import { apiErrorMessage } from '../../core/api/api-error';
import { GymMachinesApi } from '../../core/api/gym-machines-api';
import type { Equipment } from '../../core/models/exercise';
import type { GymMachine } from '../../core/models/gym-machine';
import { EQUIPMENTS, EQUIPMENT_LABELS } from '../../core/models/labels';
import { ConfirmService } from '../../shared/ui/confirm-dialog';
import { SELECT_CLASS } from '../../shared/ui/form-styles';

/** Máquinas concretas del gimnasio (p. ej. polea Roja y Gris): separan el historial de cada ejercicio. */
@Component({
  selector: 'app-machines-page',
  imports: [HlmButton, HlmInput, NgIcon],
  providers: [provideIcons({ lucidePencil, lucideRotateCcw, lucideTrash2 })],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h1 class="mb-2 text-2xl font-bold">Máquinas del gimnasio</h1>
    <p class="mb-4 text-sm text-muted-foreground">
      Si dos máquinas del mismo tipo no pesan igual, créalas aquí. Al entrenar te preguntaremos en cuál estás y
      cada una tendrá su propio historial.
    </p>

    <form class="card mb-6 flex flex-col gap-3 p-4" (submit)="$event.preventDefault(); save()">
      <label class="eyebrow flex flex-col gap-1.5"
        >Nombre
        <input hlmInput name="name" class="h-12 text-base normal-case tracking-normal" maxlength="40"
          [value]="name()" (input)="name.set($any($event.target).value)" placeholder="Roja" />
      </label>
      <label class="eyebrow flex flex-col gap-1.5"
        >Tipo de equipo
        <select name="equipment" [class]="selectClass" [value]="equipment()" (change)="equipment.set($any($event.target).value)">
          @for (e of equipments; track e) {
            <option [value]="e">{{ equipmentLabels[e] }}</option>
          }
        </select>
      </label>
      @if (error()) {
        <p class="text-sm text-destructive" role="alert">{{ error() }}</p>
      }
      <div class="flex gap-2">
        @if (editingId() !== null) {
          <button hlmBtn type="button" variant="ghost" class="h-12" (click)="cancelEdit()">Cancelar</button>
        }
        <button hlmBtn type="submit" class="h-12 flex-1" [disabled]="busy() || !name().trim()">
          {{ editingId() === null ? 'Agregar' : 'Guardar' }}
        </button>
      </div>
    </form>

    @for (group of groups(); track group.equipment) {
      <section class="mb-4">
        <h2 class="section-title mb-2">{{ equipmentLabels[group.equipment] }}</h2>
        <ul class="flex flex-col gap-2">
          @for (m of group.machines; track m.id) {
            <li class="card flex items-center gap-2 p-3" [class.opacity-60]="m.archived_at">
              <span class="flex-1 font-semibold">{{ m.name }}@if (m.archived_at) { · archivada }</span>
              @if (m.archived_at) {
                <button hlmBtn variant="ghost" size="icon-lg" [attr.aria-label]="'Restaurar ' + m.name" (click)="restore(m)">
                  <ng-icon name="lucideRotateCcw" />
                </button>
              } @else {
                <button hlmBtn variant="ghost" size="icon-lg" [attr.aria-label]="'Editar ' + m.name" (click)="edit(m)">
                  <ng-icon name="lucidePencil" />
                </button>
                <button hlmBtn variant="ghost" size="icon-lg" [attr.aria-label]="'Eliminar ' + m.name" (click)="remove(m)">
                  <ng-icon name="lucideTrash2" />
                </button>
              }
            </li>
          }
        </ul>
      </section>
    } @empty {
      <p class="text-sm text-muted-foreground">Aún no tienes máquinas.</p>
    }
  `,
})
export class MachinesPage {
  private readonly api = inject(GymMachinesApi);
  private readonly confirm = inject(ConfirmService);

  protected readonly equipments = EQUIPMENTS;
  protected readonly equipmentLabels = EQUIPMENT_LABELS;
  protected readonly selectClass = SELECT_CLASS;

  protected readonly machines = signal<GymMachine[]>([]);
  protected readonly name = signal('');
  protected readonly equipment = signal<Equipment>('cable');
  protected readonly editingId = signal<number | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly groups = computed(() =>
    this.equipments
      .map((equipment) => ({ equipment, machines: this.machines().filter((m) => m.equipment === equipment) }))
      .filter((g) => g.machines.length),
  );

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.machines.set(await this.api.list(true));
    } catch (e) {
      this.error.set(apiErrorMessage(e));
    }
  }

  protected edit(machine: GymMachine): void {
    this.editingId.set(machine.id);
    this.name.set(machine.name);
    this.equipment.set(machine.equipment);
  }

  protected cancelEdit(): void {
    this.editingId.set(null);
    this.name.set('');
  }

  protected async save(): Promise<void> {
    const input = { name: this.name().trim(), equipment: this.equipment() };
    const id = this.editingId();
    await this.run(async () => {
      const saved = id === null ? await this.api.create(input) : await this.api.update(id, input);
      this.replace(saved);
      this.cancelEdit();
    });
  }

  protected async remove(machine: GymMachine): Promise<void> {
    if (machine.has_history) {
      const ok = await this.confirm.ask({
        title: `¿Archivar ${machine.name}?`,
        message: 'Tiene sesiones registradas: se archiva para conservar su historial y deja de aparecer al entrenar.',
        confirmLabel: 'Archivar',
      });
      if (ok) await this.run(async () => this.replace(await this.api.archive(machine.id)));
      return;
    }
    const ok = await this.confirm.ask({ title: `¿Eliminar ${machine.name}?`, confirmLabel: 'Eliminar', destructive: true });
    if (ok) {
      await this.run(async () => {
        await this.api.remove(machine.id);
        this.machines.update((list) => list.filter((m) => m.id !== machine.id));
      });
    }
  }

  protected async restore(machine: GymMachine): Promise<void> {
    await this.run(async () => this.replace(await this.api.restore(machine.id)));
  }

  private replace(saved: GymMachine): void {
    this.machines.update((list) =>
      list.some((m) => m.id === saved.id) ? list.map((m) => (m.id === saved.id ? saved : m)) : [...list, saved],
    );
  }

  private async run(action: () => Promise<void>): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    try {
      await action();
    } catch (e) {
      this.error.set(apiErrorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
```

Verificar que los íconos `lucidePencil` y `lucideRotateCcw` existen en `@ng-icons/lucide` (`grep -r "lucideRotateCcw" node_modules/@ng-icons/lucide/index.d.ts`); si no, usar los que ya use el proyecto para editar/restaurar (`grep -rn "lucide" src/app/features/exercises`).

- [ ] **Step 5: Ruta y enlace en el menú de cuenta**

`app.routes.ts`, dentro de `children` del `Shell` (después de `estadisticas`):

```ts
      {
        path: 'maquinas',
        title: 'Máquinas · GymTracker',
        loadComponent: () => import('./features/machines/machines-page').then((m) => m.MachinesPage),
      },
```

`account-menu.ts`: importar `RouterLink` (agregarlo a `imports`) y `lucideCable` (o `lucideDumbbell` si `lucideCable` no existe) a `provideIcons`. Insertar antes del bloque `<div class="my-4 border-t border-border"></div>` que precede a "Avisos de descanso":

```html
        <div class="my-4 border-t border-border"></div>
        <a
          routerLink="/maquinas"
          role="menuitem"
          class="flex h-11 w-full items-center gap-2 rounded-lg px-1 text-sm font-semibold"
          (click)="open.set(false)"
        >
          <ng-icon name="lucideCable" size="18" aria-hidden="true" />
          Máquinas del gimnasio
        </a>
```

Si `account-menu.spec.ts` monta el componente sin router, agregar `provideRouter([])` a sus providers.

- [ ] **Step 6: Tests y commit**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS.

```bash
git add -A frontend && git commit -m "feat(machines): manage gym machines from the account menu"
```

---

### Task 6: Frontend — lógica de máquina en la sesión

**Files:**
- Create: `frontend/src/app/core/workout/machines.ts`, `frontend/src/app/core/workout/machines.spec.ts`
- Modify: `frontend/src/app/core/models/exercise.ts`, `core/models/workout.ts`, `core/models/routine.ts`, `core/workout/session-mapping.ts` (+ spec), `core/workout/workout-session.service.ts` (+ spec)

**Interfaces:**
- Consumes: `GymMachine`, `GymMachineRef`, `MachinePerformance` (Task 5).
- Produces:
  - `ExerciseSession.gym_machine?: GymMachineRef | null`.
  - `SessionExercise` gana `gym_machine?: GymMachineRef | null`, `last_performance_by_machine?: MachinePerformance[]`, `reference_fallback?: boolean` (solo local).
  - `TodayExercise.last_performance_by_machine?: MachinePerformance[]`.
  - `machines.ts`: `candidateMachines(item: SessionExercise, machines: GymMachine[]): GymMachine[]`, `needsMachine(item, machines): boolean`, `withMachine(item: SessionExercise, machine: GymMachineRef): SessionExercise`.
  - `workoutExercisePayload()` incluye `gym_machine_id: number | null`.
  - `WorkoutSessionService.setMachine(workoutExerciseId: string, machine: GymMachineRef): Promise<void>` y `autoAssignMachines(machines: GymMachine[]): Promise<void>`.

- [ ] **Step 1: Tipos**

`core/models/exercise.ts`, en `ExerciseSession`:

```ts
export interface ExerciseSession {
  workout_id: string;
  date: string;
  /** Falta en respuestas guardadas antes del 2026-11-26. */
  gym_machine?: GymMachineRef | null;
  sets: WorkoutSet[];
}
```

(`import type { GymMachineRef } from './gym-machine';` — es solo tipo, no crea ciclo en runtime.)

`core/models/workout.ts`, en `SessionExercise` después de `last_performance`:

```ts
  /** Máquina usada en esta sesión (p. ej. polea Roja); null/ausente = sin máquina. */
  gym_machine?: GymMachineRef | null;
  /** Última sesión en cada máquina, para cambiar la referencia al elegir una (no se sincroniza). */
  last_performance_by_machine?: MachinePerformance[];
  /** La máquina elegida no tiene historial: `last_performance` es la última sesión sin máquina (solo local). */
  reference_fallback?: boolean;
```

`WorkoutExerciseDetail` ya hereda `gym_machine`; cambiar su `Omit` a `Omit<SessionExercise, 'exercise' | 'last_performance' | 'last_performance_by_machine' | 'reference_fallback'>`.

`core/models/routine.ts`:

```ts
export interface TodayExercise extends RoutineDayExercise {
  last_performance: ExerciseSession | null;
  /** Falta en respuestas guardadas antes del 2026-11-26. */
  last_performance_by_machine?: MachinePerformance[];
}
```

- [ ] **Step 2: Tests de `machines.ts` (fallan)**

`core/workout/machines.spec.ts`:

```ts
import { describe, expect, it } from 'vitest';
import type { ExerciseSession } from '../models/exercise';
import type { GymMachine } from '../models/gym-machine';
import type { SessionExercise } from '../models/workout';
import { candidateMachines, needsMachine, withMachine } from './machines';

const session = (date: string, kg: number): ExerciseSession => ({
  workout_id: date,
  date,
  sets: [{ id: date, set_number: 1, set_type: 'normal', weight_kg: kg, reps: 10, side: 'both', rir: null, pain_level: null, notes: null }],
});

const red: GymMachine = { id: 1, name: 'Roja', equipment: 'cable', archived_at: null, has_history: true };
const gray: GymMachine = { id: 2, name: 'Gris', equipment: 'cable', archived_at: null, has_history: true };
const press: GymMachine = { id: 3, name: 'Prensa', equipment: 'machine', archived_at: null, has_history: false };

const pulldown: SessionExercise = {
  id: 'we1',
  exercise: { id: 7, name: 'Jalón en polea', uses_bodyweight: false, is_unilateral: false, equipment: 'cable', kind: 'strength' },
  position: 0,
  target_sets: 3,
  target_reps_min: 8,
  target_reps_max: 12,
  target_text: null,
  default_set_type: 'normal',
  rest_seconds: 120,
  notes: null,
  last_performance: session('2026-11-20', 17),
  last_performance_by_machine: [
    { gym_machine_id: 1, session: session('2026-11-20', 17) },
    { gym_machine_id: null, session: session('2026-11-01', 40) },
  ],
  sets: [],
};

describe('candidateMachines', () => {
  it('offers the active machines of the same equipment', () => {
    const archived = { ...gray, id: 9, archived_at: '2026-11-01T00:00:00Z' };
    expect(candidateMachines(pulldown, [red, gray, press, archived])).toEqual([red, gray]);
  });

  it('offers nothing for cardio or exercises without equipment (old local sessions)', () => {
    expect(candidateMachines({ ...pulldown, exercise: { ...pulldown.exercise, kind: 'cardio' } }, [red, gray])).toEqual([]);
    expect(candidateMachines({ ...pulldown, exercise: { ...pulldown.exercise, equipment: undefined } }, [red, gray])).toEqual([]);
  });
});

describe('needsMachine', () => {
  it('asks only with two or more candidates, no machine yet and no sets', () => {
    expect(needsMachine(pulldown, [red, gray])).toBe(true);
    expect(needsMachine(pulldown, [red])).toBe(false);
    expect(needsMachine({ ...pulldown, gym_machine: { id: 1, name: 'Roja' } }, [red, gray])).toBe(false);
    expect(needsMachine({ ...pulldown, sets: session('2026-11-26', 17).sets }, [red, gray])).toBe(false);
  });
});

describe('withMachine', () => {
  it('uses the last session on that machine', () => {
    const item = withMachine(pulldown, red);
    expect(item.gym_machine).toEqual({ id: 1, name: 'Roja' });
    expect(item.last_performance?.sets[0].weight_kg).toBe(17);
    expect(item.reference_fallback).toBe(false);
  });

  it('falls back to the untagged history when the machine has none', () => {
    const item = withMachine(pulldown, gray);
    expect(item.last_performance?.sets[0].weight_kg).toBe(40);
    expect(item.reference_fallback).toBe(true);
  });

  it('has no reference without history on the machine nor untagged', () => {
    const item = withMachine({ ...pulldown, last_performance_by_machine: [] }, gray);
    expect(item.last_performance).toBeNull();
    expect(item.reference_fallback).toBe(false);
  });

  it('keeps the current reference when there is no per-machine data (older sessions, extra exercises)', () => {
    const item = withMachine({ ...pulldown, last_performance_by_machine: undefined }, gray);
    expect(item.last_performance?.sets[0].weight_kg).toBe(17);
    expect(item.gym_machine).toEqual({ id: 2, name: 'Gris' });
  });
});
```

Run: `cd frontend && npx ng test --watch=false --include src/app/core/workout/machines.spec.ts` → FAIL.

- [ ] **Step 3: Implementar `machines.ts`**

```ts
import type { GymMachine, GymMachineRef } from '../models/gym-machine';
import type { SessionExercise } from '../models/workout';

/** Máquinas activas del mismo tipo de equipo que el ejercicio (cardio nunca usa máquinas). */
export function candidateMachines(item: SessionExercise, machines: GymMachine[]): GymMachine[] {
  const equipment = item.exercise.equipment;
  if (!equipment || item.exercise.kind === 'cardio') return [];
  return machines.filter((m) => m.archived_at === null && m.equipment === equipment);
}

/** Hay que preguntar "¿En qué máquina?" antes de la primera serie. */
export function needsMachine(item: SessionExercise, machines: GymMachine[]): boolean {
  return !item.gym_machine && item.sets.length === 0 && candidateMachines(item, machines).length >= 2;
}

/** Asigna la máquina y cambia la referencia de "la última vez" a la de esa máquina. */
export function withMachine(item: SessionExercise, machine: GymMachineRef): SessionExercise {
  const gym_machine = { id: machine.id, name: machine.name };
  const byMachine = item.last_performance_by_machine;
  if (!byMachine) return { ...item, gym_machine };
  const own = byMachine.find((e) => e.gym_machine_id === machine.id)?.session ?? null;
  const untagged = byMachine.find((e) => e.gym_machine_id === null)?.session ?? null;
  return {
    ...item,
    gym_machine,
    last_performance: own ?? untagged,
    reference_fallback: own === null && untagged !== null,
  };
}
```

Run el spec → PASS.

- [ ] **Step 4: Tests de mapping y servicio (fallan)**

`session-mapping.spec.ts` — agregar (ajustar al fixture `Today` que ya use el archivo):

```ts
  it('copies the per-machine history from today and sends the machine in the payload', () => {
    // usar el fixture `today` existente del archivo, con last_performance_by_machine en el primer ejercicio
    const byMachine = [{ gym_machine_id: 1, session: { workout_id: 'w0', date: '2026-11-20', sets: [] } }];
    const withMachines = { ...today, day: { ...today.day!, exercises: [{ ...today.day!.exercises[0], last_performance_by_machine: byMachine }] } };
    const session = sessionFromDay(withMachines, () => 'id', '2026-11-26T12:00:00Z');

    expect(session.exercises[0].last_performance_by_machine).toEqual(byMachine);
    expect(workoutExercisePayload('w1', session.exercises[0]).gym_machine_id).toBeNull();
    expect(workoutExercisePayload('w1', { ...session.exercises[0], gym_machine: { id: 1, name: 'Roja' } }).gym_machine_id).toBe(1);
  });

  it('keeps the machine of a downloaded session', () => {
    // usar el fixture `detail` existente; si no hay, construir un WorkoutDetail mínimo con un ejercicio
    const session = sessionFromDetail({ ...detail, exercises: [{ ...detail.exercises[0], gym_machine: { id: 2, name: 'Gris' } }] });
    expect(session.exercises[0].gym_machine).toEqual({ id: 2, name: 'Gris' });
  });
```

Si el spec no tiene fixtures `today`/`detail`, crearlos al principio del archivo siguiendo los tipos `Today` y `WorkoutDetail` con un solo ejercicio.

`workout-session.service.spec.ts` — agregar (seguir el setup existente del archivo para `LOCAL_DB` fake y `SyncService` con `enqueue` mockeado):

```ts
  it('sets the machine, swaps the reference and syncs the exercise', async () => {
    // abrir una sesión con `pulldown` (copiar el fixture de machines.spec.ts) vía el helper existente
    await service.setMachine('we1', { id: 2, name: 'Gris' });

    const item = service.session()!.exercises[0];
    expect(item.gym_machine).toEqual({ id: 2, name: 'Gris' });
    expect(item.reference_fallback).toBe(true);
    expect(sync.enqueue).toHaveBeenLastCalledWith('PUT', '/api/workout-exercises/we1', expect.objectContaining({ gym_machine_id: 2 }));
  });

  it('assigns the only machine of an equipment on its own, leaving the rest alone', async () => {
    // sesión con pulldown (cable, sin máquina) y otro ejercicio de barra
    await service.autoAssignMachines([{ id: 1, name: 'Roja', equipment: 'cable', archived_at: null, has_history: true }]);

    expect(service.session()!.exercises[0].gym_machine).toEqual({ id: 1, name: 'Roja' });
    expect(service.session()!.exercises[1].gym_machine ?? null).toBeNull();
  });
```

Run: `cd frontend && npx ng test --watch=false --include src/app/core/workout` → FAIL.

- [ ] **Step 5: Implementar mapping y servicio**

`session-mapping.ts`:
- En `sessionFromDay`, dentro del `map`, después de `last_performance: item.last_performance,`: `last_performance_by_machine: item.last_performance_by_machine,` y `gym_machine: null,`.
- En `sessionExerciseFrom`, agregar `gym_machine: null,`.
- `sessionFromDetail` ya copia `gym_machine` con el spread `...item` (viene del backend en `WorkoutExerciseResource`); no requiere cambio salvo que el test lo muestre.
- En `workoutExercisePayload`, agregar `gym_machine_id: item.gym_machine?.id ?? null,` después de `exercise_id`.

`workout-session.service.ts` (importar `withMachine`, `candidateMachines` de `./machines` y los tipos `GymMachine`, `GymMachineRef`):

```ts
  /** Elige (o cambia) la máquina del ejercicio: cambia la referencia de la última vez y se sincroniza. */
  async setMachine(workoutExerciseId: string, machine: GymMachineRef): Promise<void> {
    const item = withMachine(this.exercise(workoutExerciseId), machine);
    await this.replaceExercise(item);
    await this.sync.enqueue('PUT', `/api/workout-exercises/${item.id}`, workoutExercisePayload(this.require().id, item));
  }

  /** Si un tipo de equipo tiene una sola máquina, no hay nada que preguntar: se asigna sola. */
  async autoAssignMachines(machines: GymMachine[]): Promise<void> {
    const session = this.session();
    if (!session || session.finished_at) return;
    for (const item of session.exercises) {
      const candidates = candidateMachines(item, machines);
      if (!item.gym_machine && item.sets.length === 0 && candidates.length === 1) {
        await this.setMachine(item.id, candidates[0]);
      }
    }
  }
```

Run: `cd frontend && npx ng test --watch=false --include src/app/core` → PASS.

- [ ] **Step 6: Commit**

```bash
git add -A frontend && git commit -m "feat(machines): pick a machine per session exercise and swap the reference"
```

---

### Task 7: Frontend — selector de máquina en la tarjeta

**Files:**
- Modify: `frontend/src/app/features/workout/exercise-card.ts`, `frontend/src/app/features/workout/exercise-card.spec.ts`, `frontend/src/app/features/workout/workout-page.ts`

**Interfaces:**
- Consumes: `candidateMachines`, `needsMachine` (Task 6), `WorkoutSessionService.setMachine`, `autoAssignMachines`, `GymMachinesApi.list`, caché `'gym-machines'`.
- Produces: input `machines = input<GymMachine[]>([])` en `ExerciseCard`.

- [ ] **Step 1: Tests (fallan)**

En `exercise-card.spec.ts`:
- Cambiar `render` a `async function render(finished = false, data: SessionExercise = item, machines: GymMachine[] = [])`, agregar `setMachine: vi.fn().mockResolvedValue(undefined)` al mock `sessions` y `fixture.componentRef.setInput('machines', machines);`.
- Agregar fixtures y tests:

```ts
const red: GymMachine = { id: 1, name: 'Roja', equipment: 'cable', archived_at: null, has_history: true };
const gray: GymMachine = { id: 2, name: 'Gris', equipment: 'cable', archived_at: null, has_history: true };
const cablePulldown: SessionExercise = {
  ...dumbbellPress,
  id: 'we3',
  exercise: { ...dumbbellPress.exercise, id: 3, name: 'Jalón en polea', equipment: 'cable' },
};

describe('ExerciseCard machines', () => {
  it('asks for the machine before the first set', async () => {
    const { el, fixture, sessions } = await render(false, cablePulldown, [red, gray]);
    expect(el.textContent).toContain('¿En qué máquina?');
    expect(button(el, 'Guardar serie')).toBeUndefined();

    button(el, 'Roja').click();
    await fixture.whenStable();
    expect(sessions.setMachine).toHaveBeenCalledWith('we3', red);
  });

  it('does not ask without machines of that equipment', async () => {
    const { el } = await render(false, cablePulldown, []);
    expect(el.textContent).not.toContain('¿En qué máquina?');
    expect(button(el, 'Guardar serie')).toBeDefined();
  });

  it('shows the chosen machine and lets you change it', async () => {
    const chosen = { ...cablePulldown, gym_machine: { id: 1, name: 'Roja' } };
    const { el, fixture, sessions } = await render(false, chosen, [red, gray]);
    const chip = button(el, 'Máquina: Roja');
    expect(chip).toBeDefined();

    chip.click();
    await fixture.whenStable();
    button(el, 'Gris').click();
    await fixture.whenStable();
    expect(sessions.setMachine).toHaveBeenCalledWith('we3', gray);
  });

  it('explains when the reference comes from sessions without machine', async () => {
    const chosen = { ...cablePulldown, gym_machine: { id: 2, name: 'Gris' }, reference_fallback: true };
    const { el } = await render(false, chosen, [red, gray]);
    expect(el.textContent).toContain('Sin registros en la Gris · referencia: sesión sin máquina del 10/11/2026');
  });
});
```

(`button()` busca por texto; para el chip usar `aria-label` → ampliar el helper a `b.textContent?.trim() === text || b.getAttribute('aria-label') === text`.)

Run: `cd frontend && npx ng test --watch=false --include src/app/features/workout/exercise-card.spec.ts` → FAIL.

- [ ] **Step 2: Implementar en la tarjeta**

En `exercise-card.ts`:
- Imports: `candidateMachines`, `needsMachine` de `../../core/workout/machines`; `type GymMachine` de `../../core/models/gym-machine`.
- Inputs/estado:

```ts
  readonly machines = input<GymMachine[]>([]);
  protected readonly candidates = computed(() => candidateMachines(this.item(), this.machines()));
  /** El usuario tocó el chip para cambiar de máquina. */
  protected readonly changingMachine = signal(false);
  protected readonly askMachine = computed(
    () => !this.finished() && (needsMachine(this.item(), this.machines()) || this.changingMachine()),
  );

  protected async pickMachine(machine: GymMachine): Promise<void> {
    this.changingMachine.set(false);
    this.keepWeight.set(false);
    await this.sessions.setMachine(this.item().id, machine);
  }
```

- `lastLine`: cuando `ex.reference_fallback && ex.gym_machine && last`, devolver `` `Sin registros en la ${ex.gym_machine.name} · referencia: sesión sin máquina del ${formatDate(last.date)}` ``; si no, el texto actual.
- Template, en el `<header>` debajo del `<h2>`:

```html
          @if (ex.gym_machine && candidates().length) {
            <button
              type="button"
              class="mt-1 inline-flex h-8 items-center rounded-full border border-primary/50 bg-primary/10 px-3 text-sm font-semibold text-primary"
              [attr.aria-label]="'Máquina: ' + ex.gym_machine.name"
              [disabled]="finished()"
              (click)="changingMachine.set(!changingMachine())"
            >
              {{ ex.gym_machine.name }}
            </button>
          }
```

- Envolver todo desde `@if (!finished() && progressionText(); as copy) {` hasta el cierre de `@if (editingSetId()) { … }` (justo antes de `</article>`) así:

```html
      @if (askMachine()) {
        <section class="rounded-xl border border-primary/40 bg-primary/10 p-3" role="group" aria-labelledby="machine-q-{{ ex.id }}">
          <p id="machine-q-{{ ex.id }}" class="mb-2 font-semibold text-primary">¿En qué máquina?</p>
          <div class="flex flex-wrap gap-2">
            @for (m of candidates(); track m.id) {
              <button hlmBtn variant="outline" class="h-12 min-w-24 flex-1" (click)="pickMachine(m)">{{ m.name }}</button>
            }
          </div>
        </section>
      } @else {
        <!-- bloque existente: sugerencia de progresión, stepper, "Más", Calentamiento, botones y "Cancelar edición" -->
      }
```

`entry` es un `linkedSignal` de `item()`, así que la sugerencia se recalcula sola cuando `setMachine` reemplaza `last_performance`.

- [ ] **Step 3: Cargar máquinas en `WorkoutPage`**

En `workout-page.ts`:
- Inyectar `GymMachinesApi`; agregar `protected readonly machines = signal<GymMachine[]>([]);`.
- En `ngOnInit`, después de `await this.sessions.open(this.id());`:

```ts
      this.machines.set(await cachedFetch(this.db, 'gym-machines', () => this.machinesApi.list()).catch(() => []));
      if (this.isActive()) await this.sessions.autoAssignMachines(this.machines());
```

- En `addExercise`, después de `await this.sessions.addExercise(exercise);`: `await this.sessions.autoAssignMachines(this.machines());`.
- En el template, pasar `[machines]="machines()"` a `<app-exercise-card>`.
- Si `workout-page.spec.ts` monta la página, agregar un mock `{ provide: GymMachinesApi, useValue: { list: vi.fn().mockResolvedValue([]) } }`.

- [ ] **Step 4: Tests y commit**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS.

```bash
git add -A frontend && git commit -m "feat(machines): ask which machine before the first set"
```

---

### Task 8: Frontend — estadísticas e historial por máquina

**Files:**
- Modify: `frontend/src/app/core/models/stats.ts`, `frontend/src/app/shared/charts/chart-options.ts`, `frontend/src/app/features/stats/exercise-stats-page.ts` (+ spec), `frontend/src/app/features/stats/stalled-note.ts` (+ spec), `frontend/src/app/features/exercises/exercise-detail-page.ts`

**Interfaces:**
- Consumes: respuestas de Task 4 (`records` lista, `stalled` lista, `gym_machine` en sesiones y estancados); `ExerciseSession.gym_machine` (Task 6).
- Produces: `recordsByMachine(stats: ExerciseStats): MachineRecords[]`, `stalledList(stats: ExerciseStats): StalledExercise[]` (normalizan cachés viejas); `multiLineOption(series: { name: string; points: LinePoint[] }[], unit: string)`.

- [ ] **Step 1: Tipos y normalizadores con tests (fallan)**

`core/models/stats.ts`:

```ts
export interface MachineRecords extends PersonalRecords {
  gym_machine: GymMachineRef | null;
}

export interface ExerciseSessionStats {
  // …campos actuales…
  /** Falta en respuestas guardadas antes del 2026-11-26. */
  gym_machine?: GymMachineRef | null;
}

export interface StalledExercise {
  // …campos actuales…
  gym_machine?: GymMachineRef | null;
}

export interface ExerciseStats {
  period: StatsPeriod;
  exercise: { id: number; name: string; uses_bodyweight: boolean; kind?: 'strength' };
  sessions: ExerciseSessionStats[];
  /** Antes del 2026-11-26 era un solo objeto (sin máquinas). */
  records: MachineRecords[] | PersonalRecords;
  /** Antes del 2026-11-26 era un objeto o null. */
  stalled?: StalledExercise[] | StalledExercise | null;
}

export function recordsByMachine(stats: ExerciseStats): MachineRecords[] {
  return Array.isArray(stats.records) ? stats.records : [{ gym_machine: null, ...stats.records }];
}

export function stalledList(stats: ExerciseStats): StalledExercise[] {
  if (Array.isArray(stats.stalled)) return stats.stalled;
  return stats.stalled ? [stats.stalled] : [];
}

/** "Jalón en polea · Roja" o solo el nombre si no tiene máquina. */
export function stalledTitle(item: StalledExercise): string {
  return item.gym_machine ? `${item.name} · ${item.gym_machine.name}` : item.name;
}
```

Agregar `features/stats/stats-models.spec.ts` (o al spec de stats que exista para modelos; si no existe, crear `core/models/stats.spec.ts`):

```ts
import { describe, expect, it } from 'vitest';
import { recordsByMachine, stalledList, stalledTitle, type ExerciseStats, type StalledExercise } from './stats';

const base = { period: '3m', exercise: { id: 1, name: 'Jalón', uses_bodyweight: false }, sessions: [] } as unknown as ExerciseStats;
const records = { heaviest: null, most_reps: null, best_e1rm: null };
const stalled = { exercise_id: 1, name: 'Jalón', best_e1rm_kg: 30, best_date: '2026-10-01', sessions_since: 3, deload_kg: 15 } as StalledExercise;

describe('stats normalizers', () => {
  it('reads cached responses from before machines', () => {
    expect(recordsByMachine({ ...base, records })).toEqual([{ gym_machine: null, ...records }]);
    expect(stalledList({ ...base, records, stalled })).toEqual([stalled]);
    expect(stalledList({ ...base, records, stalled: null })).toEqual([]);
  });

  it('names the machine of a stalled exercise', () => {
    expect(stalledTitle({ ...stalled, gym_machine: { id: 1, name: 'Roja' } })).toBe('Jalón · Roja');
    expect(stalledTitle(stalled)).toBe('Jalón');
  });
});
```

Run: `cd frontend && npx ng test --watch=false --include src/app/core/models/stats.spec.ts` → FAIL, implementar (bloque de arriba) → PASS.

- [ ] **Step 2: Gráfico con varias series**

En `shared/charts/chart-options.ts`, agregar (sin tocar `lineOption`):

```ts
/** Paleta para varias máquinas: la primera serie mantiene el lima de la app. */
const SERIES_COLORS = [CHART.accent, '#60a5fa', '#f472b6', '#a3a3a3'];

/** Varias series en el tiempo (una por máquina), con leyenda arriba. */
export function multiLineOption(series: { name: string; points: LinePoint[] }[], unit: string): EChartsCoreOption {
  return {
    animationDuration: 300,
    legend: { top: 0, textStyle: { color: CHART.ink } },
    grid: { left: 8, right: 16, top: 32, bottom: 8, containLabel: true },
    tooltip: {
      ...tooltipBase,
      trigger: 'item',
      formatter: (p: { seriesName: string; value: [string, number] }) =>
        `${p.seriesName} · ${formatDate(p.value[0])}<br><b>${formatChartNumber(p.value[1])} ${unit}</b>`,
    },
    xAxis: { type: 'time', ...axisBase, splitLine: { show: false }, axisLabel: { ...axisLabel, formatter: '{dd}/{MM}' } },
    yAxis: { type: 'value', scale: true, ...axisBase, axisLabel: { ...axisLabel, formatter: formatChartNumber } },
    series: series.map((s, i) => {
      const color = SERIES_COLORS[i % SERIES_COLORS.length];
      return {
        name: s.name,
        type: 'line',
        data: s.points.filter((p) => p.value !== null).map((p) => [p.date, p.value as number]),
        symbol: 'circle',
        symbolSize: 8,
        lineStyle: { width: 2, color },
        itemStyle: { color, borderColor: CHART.surface, borderWidth: 2 },
      };
    }),
  };
}
```

Antes de escribirlo, leer `chart-options.ts` completo y revisar con la skill `dataviz` que los colores agregados contrasten con el fondo en ambos temas; si `CHART` ya define más colores de serie, usarlos en vez de los literales.

- [ ] **Step 3: Página de estadísticas del ejercicio — tests (fallan)**

En `exercise-stats-page.spec.ts`, siguiendo el mock existente de `StatsApi`, agregar:

```ts
  it('splits records and the chart by machine', async () => {
    // respuesta con records: [{gym_machine:{id:2,name:'Gris'},...}, {gym_machine:{id:1,name:'Roja'},...}]
    // y sesiones con gym_machine Roja y Gris
    const { el, fixture } = await render(statsWithMachines);
    expect(el.textContent).toContain('Gris');
    expect(el.textContent).toContain('Roja');
    const chart = fixture.componentInstance['chart']() as { series: { name: string }[] };
    expect(chart.series.map((s) => s.name)).toEqual(['Gris', 'Roja']);
  });

  it('keeps the single-series chart for exercises without machines', async () => {
    const { fixture } = await render(statsWithoutMachines);
    const chart = fixture.componentInstance['chart']() as { series: unknown[]; legend?: unknown };
    expect(chart.series).toHaveLength(1);
    expect(chart.legend).toBeUndefined();
  });
```

Construir `statsWithMachines` y `statsWithoutMachines` a partir del fixture de estadísticas que ya use el spec (cambiando `records` a lista y agregando `gym_machine` a las sesiones). Si el spec actual usa `records` como objeto, dejarlo así en `statsWithoutMachines`: cubre el normalizador.

- [ ] **Step 4: Implementar la página**

En `exercise-stats-page.ts`:
- Importar `recordsByMachine`, `stalledList`, `type MachineRecords` y `multiLineOption`.
- `protected readonly records = computed(() => { const s = this.strength(); return s ? recordsByMachine(s) : []; });`
- `protected readonly stalled = computed(() => { const s = this.strength(); return s ? stalledList(s) : []; });`
- `chart`:

```ts
  protected readonly chart = computed(() => {
    const sessions = this.strength()?.sessions ?? [];
    const metric = EXERCISE_METRICS.find((m) => m.key === this.metric())!;
    const point = (s: ExerciseSessionStats) => ({ date: s.date, value: s[metric.key] });
    if (!sessions.some((s) => s.gym_machine)) {
      const points = sessions.map(point);
      return points.some((p) => p.value !== null) ? lineOption(points, metric.label, metric.unit) : null;
    }
    const series = this.records().map((r) => ({
      name: r.gym_machine?.name ?? 'Sin máquina',
      points: sessions.filter((s) => (s.gym_machine?.id ?? null) === (r.gym_machine?.id ?? null)).map(point),
    }));
    return series.some((s) => s.points.some((p) => p.value !== null)) ? multiLineOption(series, metric.unit) : null;
  });
```

(`records()` ya viene ordenado: máquinas por nombre, "Sin máquina" al final; una máquina con sesiones fuera del período queda como serie vacía, lo que mantiene los colores estables entre períodos.)

- Template de estancamiento: reemplazar `@if (s.stalled; as stalled) { … }` por:

```html
      @for (st of stalled(); track st.gym_machine?.id ?? 0) {
        <div class="card mb-4 border-primary/40 p-4" role="status">
          <p class="font-semibold text-primary">Estancado{{ st.gym_machine ? ' · ' + st.gym_machine.name : '' }}</p>
          <app-stalled-note [item]="st" />
          <p class="mt-1 text-sm text-muted-foreground">{{ stalledAlternatives }}</p>
        </div>
      }
```

- Template de récords: envolver la grilla actual (`<div class="mb-6 grid grid-cols-2 gap-2">…</div>`) en `@for (r of records(); track r.gym_machine?.id ?? 0) { … }`, reemplazar `s.records.` por `r.` dentro, y antes de la grilla, solo si `records().length > 1`: `<h2 class="section-title mb-2">{{ r.gym_machine?.name ?? 'Sin máquina' }}</h2>`. Con `records()` vacío (ejercicio sin series) mostrar la grilla con guiones como hoy: usar `@for … @empty { grilla con r = sin datos }`; lo más simple es `protected readonly records = computed(() => { … const list = recordsByMachine(s); return list.length ? list : [{ gym_machine: null, heaviest: null, most_reps: null, best_e1rm: null }]; })`.
- Tabla de sesiones: si alguna sesión tiene `gym_machine`, agregar la columna "Máquina" (`s.gym_machine?.name ?? '—'`).

- [ ] **Step 5: Lista de estancados y historial del ejercicio**

`stalled-note.ts` (`StalledSection`): importar `stalledTitle`; cambiar `track s.exercise_id` por `track s.exercise_id + ':' + (s.gym_machine?.id ?? 0)` y `{{ s.name }}` por `{{ stalledTitle(s) }}` (exponer `protected readonly stalledTitle = stalledTitle;`). En `stalled-note.spec.ts` agregar:

```ts
  it('lists each machine of a stalled exercise separately', async () => {
    // render de StalledSection con dos ítems del mismo exercise_id y gym_machine Roja / Gris
    expect(el.textContent).toContain('Jalón en polea · Roja');
    expect(el.textContent).toContain('Jalón en polea · Gris');
  });
```

(seguir el helper de render existente del spec.)

`exercise-detail-page.ts`: en la fila de cada sesión del historial, junto a la fecha, agregar `@if (session.gym_machine) { <span class="ml-2 rounded-full border border-primary/50 px-2 text-xs font-semibold text-primary">{{ session.gym_machine.name }}</span> }` (ajustar el nombre de variable del `@for` existente).

- [ ] **Step 6: Tests y commit**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS.

```bash
git add -A frontend && git commit -m "feat(machines): stats, records and stalled list per machine"
```

---

### Task 9: Verificación final

- [ ] **Step 1: Suites completas**

```bash
cd backend && ./vendor/bin/pest
cd ../frontend && npx ng test --watch=false && npx ng build
cd ../infra && npm test
```

Expected: todo en verde; `ng build` sin errores de tipos.

- [ ] **Step 2: Prueba manual en la app** (skill `run`)

1. `docker compose up -d`, `docker compose exec backend php artisan migrate`, `cd frontend && npm start`.
2. Mi cuenta → Máquinas del gimnasio → crear "Roja" y "Gris" (Polea).
3. Hoy → empezar un día con un ejercicio de polea → aparece "¿En qué máquina?" → elegir Roja → la nota dice "Sin registros en la Roja · referencia: …" si había historial → registrar una serie.
4. Tocar el chip "Roja" → cambiar a Gris → la referencia cambia.
5. Estadísticas del ejercicio → gráfico con una serie por máquina y récords agrupados.
6. Modo avión: abrir la sesión y elegir máquina → al volver la señal, el outbox sincroniza.

- [ ] **Step 3: Avisar al usuario** para su revisión antes de integrar a `main`.
