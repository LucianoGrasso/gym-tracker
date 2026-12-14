import { describe, expect, it } from 'vitest';
import { addMonths, dayLabel, monthGrid, monthLabel, monthOf } from './calendar';

const w = (date: string, finished = true) => ({ date, finished_at: finished ? `${date}T12:00:00Z` : null });

describe('monthGrid', () => {
  it('starts weeks on Monday and pads the days outside the month', () => {
    const weeks = monthGrid('2026-12', [], '2026-12-14');

    expect(weeks).toHaveLength(5);
    expect(weeks.every((week) => week.length === 7)).toBe(true);
    expect(weeks[0][0]).toMatchObject({ date: '2026-11-30', inMonth: false });
    expect(weeks[0][1]).toMatchObject({ date: '2026-12-01', day: 1, inMonth: true });
    expect(weeks[4][3]).toMatchObject({ date: '2026-12-31', day: 31, inMonth: true });
    expect(weeks[4][4]).toMatchObject({ date: '2027-01-01', inMonth: false });
    expect(weeks.flat().filter((c) => c.inMonth)).toHaveLength(31);
  });

  it('marks trained days, finished winning over unfinished, and today', () => {
    const cells = monthGrid('2026-12', [w('2026-12-01'), w('2026-12-03', false), w('2026-12-05', false), w('2026-12-05')], '2026-12-14').flat();
    const cell = (date: string) => cells.find((c) => c.date === date)!;

    expect(cell('2026-12-01').mark).toBe('done');
    expect(cell('2026-12-03').mark).toBe('unfinished');
    expect(cell('2026-12-05').mark).toBe('done');
    expect(cell('2026-12-02').mark).toBeNull();
    expect(cell('2026-12-14').today).toBe(true);
    expect(cell('2026-12-13').today).toBe(false);
  });

  it('accepts dates with a time part', () => {
    const cells = monthGrid('2026-12', [w('2026-12-01 00:00:00')], '2026-12-14').flat();

    expect(cells.find((c) => c.date === '2026-12-01')!.mark).toBe('done');
  });
});

describe('month helpers', () => {
  it('moves across years', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
  });

  it('labels months and days in Spanish', () => {
    expect(monthOf('2026-12-14')).toBe('2026-12');
    expect(monthLabel('2026-12')).toBe('Diciembre 2026');
    expect(dayLabel('2026-12-13')).toBe('Domingo 13/12');
    expect(dayLabel('2026-12-14')).toBe('Lunes 14/12');
  });
});
