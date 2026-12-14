# Calendario de entrenamientos — diseño

Fecha: 2026-12-14. Aprobado por Luciano (opciones A · A · A).

## Objetivo

Ver de un vistazo qué días se entrenó (como el historial de Apple Fitness) y entrar al detalle de cada sesión.

## Decisiones

- El calendario **reemplaza** la pantalla `/entrenamientos` (la lista paginada con "Cargar más" desaparece).
- Cada día con sesión: número dentro de un **círculo lima relleno**; si la sesión quedó sin terminar, **borde lima**. Hoy: número en lima. Días sin sesión: no tocables.
- Tocar un día lo selecciona y la lista inferior muestra solo sus sesiones ("Sábado 13/12" + ✕ para volver al mes). Tocar el mismo día lo deselecciona. Sin selección se ve todo el mes.
- Tocar una tarjeta abre el detalle existente `/entrenamiento/:id`.

## Backend

`GET /api/workouts?month=YYYY-MM` (Form Request `ListWorkoutsRequest`, `date_format:Y-m`): todas las sesiones del mes, sin paginar, mismo `WorkoutResource` y orden (fecha desc, inicio desc). Filtro `date >= primer día` y `date < primer día del mes siguiente` (SQLite guarda `Y-m-d 00:00:00`). Sin `month` se mantiene la paginación actual.

## Frontend

- `core/workout/calendar.ts` (puro): `monthGrid(month, workouts, today)` → semanas L–D con celdas `{ date, day, inMonth, today, mark: 'done' | 'unfinished' | null }`; `addMonths`, `monthLabel` ("Diciembre 2026"), `dayLabel` ("Sábado 13/12").
- `WorkoutsApi.month(month)`.
- `shared`→ `features/workout/workout-summary-card.ts`: la tarjeta actual (fecha, rutina, ejercicios/series, FC/kcal) extraída.
- `features/workout/workouts-page.ts`: encabezado "‹ Diciembre 2026 ›" (› deshabilitado en el mes actual), "N entrenamientos", grilla (celdas ≥ 44 px), lista filtrada. Cambiar de mes limpia la selección y muestra skeleton mientras carga.

## Fuera de alcance

Anillos, color por tipo, rachas, vista anual, sesiones no sincronizadas.

## Tests

Pest: filtra por mes, respeta usuario, 422 con `month` inválido. Vitest: `calendar.ts` (relleno antes del lunes, marcas, hoy, cambio de año) y la página (navegar meses, seleccionar/deseleccionar día).
