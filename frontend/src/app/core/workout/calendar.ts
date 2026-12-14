import { addDays, formatShortDate } from '../format/format';

export type DayMark = 'done' | 'unfinished' | null;

export interface CalendarDay {
  /** "aaaa-mm-dd" */
  date: string;
  day: number;
  inMonth: boolean;
  today: boolean;
  mark: DayMark;
}

const MONTHS = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];
const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

/** "2026-12-14" → "2026-12" */
export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** addMonths("2026-12", 1) → "2027-01" */
export function addMonths(month: string, delta: number): string {
  const [year, mon] = month.split('-').map(Number);
  const index = year * 12 + (mon - 1) + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** "2026-12" → "Diciembre 2026" */
export function monthLabel(month: string): string {
  const [year, mon] = month.split('-').map(Number);
  return `${MONTHS[mon - 1]} ${year}`;
}

/** "2026-12-13" → "Domingo 13/12" */
export function dayLabel(date: string): string {
  const weekday = new Date(`${date.slice(0, 10)}T00:00:00Z`).getUTCDay();
  return `${WEEKDAYS[weekday]} ${formatShortDate(date)}`;
}

/**
 * Semanas de lunes a domingo que cubren el mes, con los días entrenados marcados.
 * Una sesión terminada gana sobre una sin terminar el mismo día.
 */
export function monthGrid(
  month: string,
  workouts: readonly { date: string; finished_at: string | null }[],
  today: string,
): CalendarDay[][] {
  const marks = new Map<string, DayMark>();
  for (const w of workouts) {
    const date = w.date.slice(0, 10);
    if (marks.get(date) !== 'done') {
      marks.set(date, w.finished_at ? 'done' : 'unfinished');
    }
  }

  const first = `${month}-01`;
  const mondayOffset = (new Date(`${first}T00:00:00Z`).getUTCDay() + 6) % 7;
  const last = addDays(`${addMonths(month, 1)}-01`, -1);

  const weeks: CalendarDay[][] = [];
  for (let date = addDays(first, -mondayOffset); date <= last; ) {
    const week: CalendarDay[] = [];
    for (let i = 0; i < 7; i++, date = addDays(date, 1)) {
      week.push({
        date,
        day: Number(date.slice(8, 10)),
        inMonth: monthOf(date) === month,
        today: date === today,
        mark: marks.get(date) ?? null,
      });
    }
    weeks.push(week);
  }
  return weeks;
}
