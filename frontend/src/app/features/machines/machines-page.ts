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
    <h1 class="page-title mb-2">Máquinas del gimnasio</h1>
    <p class="mb-4 text-sm text-muted-foreground">
      Si dos máquinas del mismo tipo no se sienten igual con el mismo peso, créalas aquí. Al entrenar te preguntaremos
      en cuál estás y cada una tendrá su propio historial.
    </p>

    <form class="card mb-6 flex flex-col gap-3 p-4" (submit)="$event.preventDefault(); save()">
      <label class="eyebrow flex flex-col gap-1.5"
        >Nombre
        <input
          hlmInput
          name="name"
          class="h-12 text-base normal-case tracking-normal"
          maxlength="40"
          placeholder="Roja"
          [value]="name()"
          (input)="name.set($any($event.target).value)"
        />
      </label>
      <label class="eyebrow flex flex-col gap-1.5"
        >Tipo de equipo
        <select
          name="equipment"
          [class]="selectClass"
          [value]="equipment()"
          (change)="equipment.set($any($event.target).value)"
        >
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
              <span class="flex-1 font-semibold">
                {{ m.name }}
                @if (m.archived_at) {
                  <span class="text-sm font-normal text-muted-foreground"> · archivada</span>
                }
              </span>
              @if (m.archived_at) {
                <button
                  hlmBtn
                  variant="ghost"
                  size="icon-lg"
                  [attr.aria-label]="'Restaurar ' + m.name"
                  (click)="restore(m)"
                >
                  <ng-icon name="lucideRotateCcw" />
                </button>
              } @else {
                <button hlmBtn variant="ghost" size="icon-lg" [attr.aria-label]="'Editar ' + m.name" (click)="edit(m)">
                  <ng-icon name="lucidePencil" />
                </button>
                <button
                  hlmBtn
                  variant="ghost"
                  size="icon-lg"
                  class="text-muted-foreground"
                  [attr.aria-label]="'Eliminar ' + m.name"
                  (click)="remove(m)"
                >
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
      .map((equipment) => ({
        equipment,
        machines: this.machines()
          .filter((m) => m.equipment === equipment)
          .sort((a, b) => a.name.localeCompare(b.name, 'es')),
      }))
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
    const ok = await this.confirm.ask({
      title: `¿Eliminar ${machine.name}?`,
      confirmLabel: 'Eliminar',
      destructive: true,
    });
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
