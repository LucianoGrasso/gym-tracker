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
  Array.from(el.querySelectorAll('button')).find(
    (b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label,
  )!;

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
    await fixture.whenStable();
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
    expect(el.textContent).not.toContain('Gris');
  });
});
