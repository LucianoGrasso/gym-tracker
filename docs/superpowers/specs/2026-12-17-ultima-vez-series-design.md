# Última vez: todas las series — diseño

Fecha: 2026-12-17

## Problema
Durante el entrenamiento, la tarjeta de cada ejercicio (`features/workout/exercise-card.ts`) muestra la sesión anterior como una sola línea con la mejor serie (`Última vez: 60 kg × 10 · 10/12/2026`). No se ven las demás series de esa sesión.

## Solución
Solo frontend: `SessionExercise.last_performance` ya trae todas las series de la última sesión. La API no cambia.

La línea se reemplaza por un bloque siempre visible (sin toggle "ver más"):

```
┌ Última vez · 10/12/2026 ─────┐
│ C  40 kg × 10 · Calentamiento│
│ 1  60 kg × 10 · RIR 2        │
│ 2  60 kg × 9                 │
│ 3  57,5 kg × 8               │
└──────────────────────────────┘
```

- Números con `setNumberLabels` y texto con `formatSetLine` (los mismos que las series de hoy).
- Calentamientos con `opacity-60`.
- Recuadro con fondo suave y texto más chico que las series de hoy; no es interactivo.
- Lista `<ol>` con `aria-label="Series de la última vez"`.

## Títulos del bloque
| Caso | Título |
|---|---|
| Hay historial y la sesión anterior no tiene máquina | `Última vez · dd/mm/aaaa` |
| La sesión anterior tiene máquina (`last_performance.gym_machine`) y no hay `reference_fallback` | `Última vez en la <Máquina> · dd/mm/aaaa` |
| `reference_fallback` con máquina elegida | `Sin registros en la <Máquina> · referencia: sesión sin máquina del dd/mm/aaaa` (texto actual) + series de la referencia |
| Sin historial o sesión sin series | Texto simple `Sin registros anteriores`, sin recuadro |

Al cambiar de máquina el bloque se actualiza solo (depende de `last_performance`).

## Fuera de alcance
- La tarjeta de cardio (`cardio-card.ts`) mantiene su línea actual.
- `formatBestSet` se mantiene (lo usan otras pantallas).

## Tests (Vitest)
En `exercise-card.spec.ts`:
- muestra todas las series de la última vez con la fecha en el título;
- el calentamiento lleva "C" y aparece atenuado;
- con máquina en la sesión anterior, el título la nombra;
- caso `reference_fallback`: aviso + series de la referencia;
- sin historial: `Sin registros anteriores`.

Actualizar las aserciones existentes de `Última vez: …` en `exercise-card.spec.ts` y `today-page.spec.ts` (las de cardio no cambian).
