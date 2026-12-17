# Última vez: todas las series — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** La tarjeta de ejercicio muestra todas las series de la sesión anterior en un bloque siempre visible, en vez de solo la mejor serie.

**Architecture:** Solo frontend. `SessionExercise.last_performance` ya trae todas las series. Un `computed` `lastTime()` en `ExerciseCard` arma título + filas reutilizando `setNumberLabels`, `formatSetLine` e `isWarmup`; reemplaza a `lastLine()`.

**Tech Stack:** Angular 22 (signals, control flow), Tailwind 4, Vitest.

## Global Constraints

- Textos de UI en español (Chile); fechas `dd/mm/aaaa`; decimales con coma.
- Sin toggle "ver más": el bloque siempre está visible.
- La lista de la última vez es `<ul>` (no `<ol>`): los tests existentes usan `ol li` para las series de hoy.
- La tarjeta de cardio no cambia.

Spec: `docs/superpowers/specs/2026-12-17-ultima-vez-series-design.md`.

---

### Task 1: Bloque "Última vez" con todas las series

**Files:**
- Modify: `frontend/src/app/features/workout/exercise-card.ts` (template línea ~68, `lastLine` línea ~406, import línea 16)
- Test: `frontend/src/app/features/workout/exercise-card.spec.ts`
- La vista previa de /hoy (`today-page`) mantiene su línea actual (no usa la tarjeta).

**Interfaces:**
- Consumes: `setNumberLabels`, `isWarmup`, `formatSetLine` de `core/workout/set-suggestions.ts`; `formatDate` de `core/format/format.ts`.
- Produces: `ExerciseCard.lastTime: Signal<{ title: string; rows: { id: string; label: string; text: string; warmup: boolean }[] } | null>`.

- [ ] **Step 1: Escribir los tests que fallan**

En `exercise-card.spec.ts`, cambiar la aserción de `'shows last time and the bilbo target'`:

```ts
  it('shows last time and the bilbo target', async () => {
    const { el } = await render();
    expect(el.textContent).toContain('Última vez · 26/10/2026');
    expect(el.textContent).toContain('42,5 kg × 31 · Bilbo');
    expect(el.textContent).toContain('Objetivo Bilbo: 32 reps');
  });
```

Agregar al final del archivo:

```ts
function lastRows(el: HTMLElement): HTMLElement[] {
  return Array.from(el.querySelectorAll<HTMLElement>('[aria-label="Series de la última vez"] li'));
}

describe('ExerciseCard last time', () => {
  it('lists every set of the previous session', async () => {
    const { el } = await render(false, dumbbellPress);
    const rows = lastRows(el);
    expect(rows.map((r) => r.textContent?.replace(/\s+/g, ' ').trim())).toEqual([
      '1 24 kg × 12',
      '2 24 kg × 12',
      '3 24 kg × 12',
    ]);
    expect(el.textContent).toContain('Última vez · 10/11/2026');
  });

  it('labels and dims warm-ups', async () => {
    const sets = dumbbellPress.last_performance!.sets;
    const data = {
      ...dumbbellPress,
      last_performance: { ...dumbbellPress.last_performance!, sets: [{ ...sets[0], id: 'w', set_type: 'warmup' as const, weight_kg: 10 }, sets[1]] },
    };
    const { el } = await render(false, data);
    const rows = lastRows(el);
    expect(rows.map((r) => r.querySelector('span')?.textContent?.trim())).toEqual(['C', '1']);
    expect(rows[0].classList).toContain('opacity-60');
    expect(rows[1].classList).not.toContain('opacity-60');
  });

  it('names the machine of the previous session', async () => {
    const data = {
      ...cablePulldown,
      gym_machine: { id: 1, name: 'Roja' },
      last_performance: { ...cablePulldown.last_performance!, gym_machine: { id: 1, name: 'Roja' } },
    };
    const { el } = await render(false, data, [red, gray]);
    expect(el.textContent).toContain('Última vez en la Roja · 10/11/2026');
  });

  it('shows the reference sets when the machine has no history', async () => {
    const chosen = { ...cablePulldown, gym_machine: { id: 2, name: 'Gris' }, reference_fallback: true };
    const { el } = await render(false, chosen, [red, gray]);
    expect(el.textContent).toContain('Sin registros en la Gris · referencia: sesión sin máquina del 10/11/2026');
    expect(lastRows(el)).toHaveLength(3);
  });

  it('says there is no history', async () => {
    const { el } = await render(false, { ...dumbbellPress, last_performance: null });
    expect(el.textContent).toContain('Sin registros anteriores');
    expect(lastRows(el)).toHaveLength(0);
  });
});
```

En `today-page.spec.ts:116`, reemplazar:

```ts
    expect(text).toContain('Última vez: 42,5 kg × 30 · 26/10/2026');
```

por:

```ts
    expect(text).toContain('Última vez · 26/10/2026');
    expect(text).toContain('42,5 kg × 30');
```

- [ ] **Step 2: Correr los tests y verificar que fallan**

Run: `cd frontend && npx ng test --watch=false --include src/app/features/workout/exercise-card.spec.ts --include src/app/features/today/today-page.spec.ts`
Expected: FAIL (el texto actual es `Última vez: … · fecha` y no hay lista).

- [ ] **Step 3: Implementar**

En `exercise-card.ts`, reemplazar en el template:

```html
          <p class="text-sm text-muted-foreground">{{ lastLine() }}</p>
```

por:

```html
          @if (lastTime(); as last) {
            <section class="mt-2 rounded-xl bg-muted/60 px-3 py-2">
              <p class="text-sm text-muted-foreground">{{ last.title }}</p>
              <ul class="num mt-1 flex flex-col gap-0.5" aria-label="Series de la última vez">
                @for (row of last.rows; track row.id) {
                  <li class="flex gap-3 text-base" [class.opacity-60]="row.warmup">
                    <span class="w-5 text-muted-foreground">{{ row.label }}</span>
                    <span>{{ row.text }}</span>
                  </li>
                }
              </ul>
            </section>
          } @else {
            <p class="text-sm text-muted-foreground">Sin registros anteriores</p>
          }
```

Reemplazar el `computed` `lastLine` por:

```ts
  /** Sesión anterior completa: título (fecha, máquina o aviso de referencia) y cada serie. */
  protected readonly lastTime = computed(() => {
    const ex = this.item();
    const last = ex.last_performance;
    if (!last || last.sets.length === 0) return null;
    const date = formatDate(last.date);
    const title =
      ex.reference_fallback && ex.gym_machine
        ? `Sin registros en la ${ex.gym_machine.name} · referencia: sesión sin máquina del ${date}`
        : last.gym_machine
          ? `Última vez en la ${last.gym_machine.name} · ${date}`
          : `Última vez · ${date}`;
    const labels = setNumberLabels(last.sets);
    const rows = last.sets.map((set, i) => ({
      id: set.id,
      label: labels[i],
      text: formatSetLine(set, ex.exercise.uses_bodyweight),
      warmup: isWarmup(set),
    }));
    return { title, rows };
  });
```

Quitar `formatBestSet` del import de `../../core/format/training` y asegurar que `setNumberLabels`, `formatSetLine` e `isWarmup` estén importados desde `../../core/workout/set-suggestions`.

- [ ] **Step 4: Correr toda la suite del frontend**

Run: `cd frontend && npx ng test --watch=false`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add frontend/src/app/features/workout/exercise-card.ts frontend/src/app/features/workout/exercise-card.spec.ts frontend/src/app/features/today/today-page.spec.ts
git commit -m "feat(workout): show every set of the previous session"
```
