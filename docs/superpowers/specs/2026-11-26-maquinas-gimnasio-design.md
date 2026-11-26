# Máquinas del gimnasio (polea Roja / Gris)

Fecha: 2026-11-26 · Estado: aprobado en conversación.

## Problema

El gimnasio tiene dos poleas (una roja y una gris) y el mismo peso marcado no se siente igual en ambas (relación de poleas, roce, placas distintas). Se usan según cuál esté libre, así que no se puede fijar una en la rutina. Hoy la app mezcla el historial de las dos: la sugerencia de peso, los récords y la detección de estancamiento comparan kg que no son comparables.

## Decisiones

- **Máquinas definidas una vez** por usuario (no por ejercicio). Cada una tiene un `equipment`; se ofrece en todos los ejercicios con ese mismo `equipment` ("Roja" y "Gris" = `cable` → todos los ejercicios de polea).
- **Una máquina por ejercicio en cada sesión** (`workout_exercises`), no por serie. Cambiarla aplica a todo el ejercicio de esa sesión.
- **Se pregunta siempre** al llegar al ejercicio (sin preselección), porque la elección depende de la disponibilidad.
- **Historial existente queda "Sin máquina"** (`gym_machine_id = null`), sin migrar datos.
- **Estadísticas separadas por máquina** dentro del mismo ejercicio.
- Modelo: tabla `gym_machines` + FK nullable (no texto libre: renombrar no rompe el historial y no hay máquinas fantasma por tipeo).

## Modelo de datos

- `gym_machines`: `id`, `user_id` (FK, cascade), `name` (string 40), `equipment` (string, enum `App\Enums\Equipment`), `archived_at` nullable, timestamps. Nombre único por usuario entre las activas (validado en el Form Request, comparación sin distinguir mayúsculas).
- `workout_exercises.gym_machine_id`: nullable, FK a `gym_machines`, `restrictOnDelete`.
- Modelo `GymMachine` con `BelongsToUser`. `WorkoutExercise` → `belongsTo(GymMachine)`.

## API

Todo bajo `auth:sanctum` + `spa.only`, con policy `manage` (dueño):

| Método | Ruta | Comportamiento |
|---|---|---|
| GET | `/gym-machines` | Activas, ordenadas por `equipment`, `name`. `?archived=1` incluye archivadas. |
| POST | `/gym-machines` | Crea (`name`, `equipment`). 201. |
| PUT | `/gym-machines/{gymMachine}` | Renombra o cambia `equipment`. Cambiar `equipment` con historial → 422 (el historial quedaría en ejercicios de otro tipo). |
| DELETE | `/gym-machines/{gymMachine}` | 204 si no tiene `workout_exercises`; 409 si tiene (la UI ofrece archivar). |
| POST | `/gym-machines/{gymMachine}/archive` · `/restore` | Archiva / restaura. Restaurar con nombre repetido entre activas → 422. |

`PUT /workout-exercises/{ulid}` acepta `gym_machine_id` (nullable). Validación (en `WorkoutExerciseRequest`): la máquina existe, es del usuario, no está archivada y su `equipment` coincide con el del ejercicio. El backend no la exige: la UI impone el "preguntar siempre". Una máquina archivada que ya estaba guardada en ese mismo `workout_exercise` se acepta (reenvío idempotente del outbox).

Respuestas:

- `ExerciseSessionResource` y el detalle de workout incluyen `gym_machine: { id, name } | null`.
- `/today` (cada ítem del día) agrega `last_performance_by_machine: [{ gym_machine_id: int|null, session: ExerciseSession }]`, una entrada por máquina con historial más la de "Sin máquina" si existe. `last_performance` se mantiene igual (última sesión sin importar máquina).
- El endpoint que entrega la referencia al agregar un ejercicio a mitad de sesión entrega lo mismo.

`LastPerformanceService::forExercisesByMachine(array $exerciseIds): array` → `[exercise_id => [machineKey => WorkoutExercise]]` (última sesión con series por par ejercicio/máquina; `null` = sin máquina).

## Sesión (frontend)

- Lista de máquinas vía `cached-fetch` (funciona offline). `last_performance_by_machine` se guarda en la sesión local (Dexie) junto al ítem.
- Máquinas candidatas de un ejercicio = activas con su mismo `equipment`.
  - **0** → como hoy, sin selector.
  - **1** → se asigna sola.
  - **2 o más** y el ítem sin máquina → la tarjeta muestra "¿En qué máquina?" con un botón por máquina, en lugar de los campos de la serie.
- Elegida: chip en el encabezado ("Polea Roja"); al tocarlo se puede cambiar. El cambio aplica al `workout_exercise` completo y viaja por el outbox (upsert del ejercicio).
- **Sugerencias:** al elegir (o cambiar) máquina, `item.last_performance` se reemplaza por la sesión de esa máquina; `progression.ts`, `set-suggestions.ts`, calentamientos y cardio no cambian. Si la máquina no tiene historial → se usa la entrada "Sin máquina" y la tarjeta muestra "Sin registros en la Roja · referencia: sesión sin máquina del dd/mm/aaaa". Si tampoco hay → ejercicio nuevo (como hoy). Si ya hay series registradas, cambiar de máquina actualiza la referencia pero no toca las series.

## Administración

Sección "Máquinas del gimnasio" en el menú de cuenta: lista agrupada por tipo de equipo, crear (nombre + equipo), renombrar, archivar/restaurar, borrar (si responde 409 se ofrece archivar con confirmación in-app).

## Estadísticas

- `SetRow` agrega `gymMachineId` y `gymMachineName`; `StatsDataLoader` los trae con join.
- `ExerciseProgressService`: cada sesión incluye `gym_machine`; `records` pasa a lista `[{ gym_machine: {id,name}|null, heaviest, most_reps, best_e1rm }]` (una entrada por máquina con series).
- Gráfico de progreso: una serie por máquina (Roja / Gris / Sin máquina). Ejercicio sin máquinas → una serie y sin leyenda, igual que hoy.
- Récords: agrupados por máquina cuando hay más de una entrada.
- `StalledExercisesService`: agrupa por `(exercise, máquina)`; el aviso muestra "Jalón en polea · Roja". Alternar máquinas no da falso estancamiento.
- Historial del ejercicio: chip de máquina en cada sesión.
- Sin cambios: series por músculo, mapa corporal, volumen, constancia, overview.

## Tests

Pest:
- CRUD de máquinas, scope por usuario, policy; DELETE 409 con historial; archivar/restaurar; nombre duplicado; cambio de `equipment` con historial → 422.
- `PUT /workout-exercises`: acepta máquina válida y null; rechaza de otro usuario, archivada (salvo reenvío idempotente) y `equipment` distinto.
- `LastPerformanceService::forExercisesByMachine`; `/today` incluye `last_performance_by_machine`.
- Progreso y récords por máquina; estancamiento por máquina.

Vitest:
- Tarjeta: 0 / 1 / 2+ máquinas; elegir recalcula la sugerencia; respaldo "Sin máquina" con nota; cambiar actualiza chip y referencia.
- Gráfico con una serie por máquina; récords agrupados.
- Pantalla de administración de máquinas.

## Fuera de alcance

Máquina por serie, factores de conversión entre máquinas, máquina predeterminada en la rutina, etiquetar a mano el historial viejo.
