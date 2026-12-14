# Calendario de entrenamientos — plan

Spec: `docs/superpowers/specs/2026-12-14-calendario-design.md`. Rama `calendario`. TDD, un commit por tarea.

## Tarea 1 — Backend: `GET /api/workouts?month=YYYY-MM`

- Test (Pest, `tests/Feature/Api/WorkoutsTest.php`): con sesiones el 30/11, 01/12, 31/12 y 01/01 (+ una de otro usuario en diciembre), `?month=2026-12` devuelve solo 31/12 y 01/12 en ese orden, sin `meta`; `?month=2026-13` y `?month=dic` → 422.
- `app/Http/Requests/ListWorkoutsRequest.php`: `month` nullable `date_format:Y-m`.
- `WorkoutController::index(ListWorkoutsRequest)`: si hay `month`, `whereDate`-free rango `>= Y-m-01` y `< primer día del mes siguiente`, `->get()`; si no, paginación actual.
- Commit `feat(calendar): list workouts of one month`.

## Tarea 2 — Frontend: helpers puros `core/workout/calendar.ts`

- Tests (Vitest): grilla de diciembre 2026 (empieza martes → 1 celda de relleno; 5 semanas; 31 días en mes), marcas done/unfinished (terminada gana sobre sin terminar el mismo día), `today`, `addMonths('2026-12', 1) === '2027-01'`, `addMonths('2027-01', -1) === '2026-12'`, `monthLabel('2026-12') === 'Diciembre 2026'`, `dayLabel('2026-12-13') === 'Domingo 13/12'`.
- Commit `feat(calendar): month grid helpers`.

## Tarea 3 — Frontend: página calendario

- `WorkoutsApi.month(month)` → `GET /api/workouts?month=…` → `data`.
- Extraer `features/workout/workout-summary-card.ts` desde `workouts-page.ts`.
- Reescribir `workouts-page.ts`: encabezado con volver + título "Entrenamientos"; navegador de mes; contador; grilla; lista (mes o día seleccionado); skeleton al cargar; error con `apiErrorMessage`.
- Test (`workouts-page.spec.ts`, API mockeada): muestra el mes actual y marca los días; › deshabilitado en el mes actual; ‹ pide el mes anterior; tocar día filtra la lista y lo deselecciona al tocarlo de nuevo.
- Commit `feat(calendar): workouts page as a month calendar`.

## Tarea 4 — Verificación

Pest + Vitest completos, `ng build`, revisión local en el navegador → su check → "intégralo a main".
