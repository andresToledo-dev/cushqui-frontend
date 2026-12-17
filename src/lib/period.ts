/**
 * Periodo de la pantalla de inicio: una semana de un mes, un mes o un año.
 *
 * El mes puede empezar el día de cobro (`monthStartDay`, del perfil). Con 27, "Diciembre 2026" va del
 * 27 de noviembre al 26 de diciembre: cada mes se llama como el mes en el que termina. Con 1 son los meses
 * del calendario.
 *
 * Las semanas son las del mes, de lunes a domingo, recortadas al mes.
 * Ejemplo, octubre de 2025 con meses de calendario (empieza en miércoles):
 *   Semana 1: 01–05 · Semana 2: 06–12 · … · Semana 5: 27–31
 */
export type PeriodMode = "week" | "month" | "year";

export interface Period {
  mode: PeriodMode;
  year: number;
  /** 0 = enero. */
  month: number;
  /** Índice de la semana dentro del mes, desde 0. */
  week: number;
}

export interface WeekRange {
  index: number;
  start: Date;
  end: Date;
}

export const MONTHS = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

/** Hasta 28, para que el día exista en todos los meses (igual que en el backend). */
export const MAX_MONTH_START_DAY = 28;

let monthStart = 1;

/** Día en que empieza cada mes. Lo fija period-store con el valor del perfil; aquí solo se lee. */
export function getMonthStartDay(): number {
  return monthStart;
}

export function setMonthStartDay(day: number) {
  monthStart = Number.isInteger(day) && day >= 1 && day <= MAX_MONTH_START_DAY ? day : 1;
}

const startOfDay = (y: number, m: number, d: number) => new Date(y, m, d, 0, 0, 0, 0);
const endOfDay = (y: number, m: number, d: number) => new Date(y, m, d, 23, 59, 59, 999);

/** Primer y último instante del mes `month` de `year` (0 = enero), según el día de inicio. */
function monthBounds(year: number, month: number): { from: Date; to: Date } {
  if (monthStart === 1) return { from: startOfDay(year, month, 1), to: endOfDay(year, month + 1, 0) };
  return { from: startOfDay(year, month - 1, monthStart), to: endOfDay(year, month, monthStart - 1) };
}

/** Mes al que pertenece una fecha: con inicio el 27, el 28 de noviembre ya es diciembre. */
function monthOf(date: Date): { year: number; month: number } {
  const next = monthStart > 1 && date.getDate() >= monthStart;
  const d = new Date(date.getFullYear(), date.getMonth() + (next ? 1 : 0), 1);
  return { year: d.getFullYear(), month: d.getMonth() };
}

export function weeksOfMonth(year: number, month: number): WeekRange[] {
  const { from, to } = monthBounds(year, month);
  const weeks: WeekRange[] = [];
  for (let day = from; day <= to; ) {
    // getDay(): 0 = domingo. Días hasta el domingo de esta semana.
    const toSunday = (7 - day.getDay()) % 7;
    const sunday = endOfDay(day.getFullYear(), day.getMonth(), day.getDate() + toSunday);
    const end = sunday < to ? sunday : to;
    weeks.push({ index: weeks.length, start: day, end });
    day = startOfDay(end.getFullYear(), end.getMonth(), end.getDate() + 1);
  }
  return weeks;
}

/** Semana del mes que contiene la fecha dada. */
export function weekIndexOf(date: Date): number {
  const { year, month } = monthOf(date);
  return weeksOfMonth(year, month).findIndex((w) => date >= w.start && date <= w.end);
}

export function currentPeriod(mode: PeriodMode, now = new Date()): Period {
  return { mode, ...monthOf(now), week: weekIndexOf(now) };
}

/** Cambia el modo conservando el mes y el año elegidos. */
export function withMode(p: Period, mode: PeriodMode, now = new Date()): Period {
  if (mode !== "week") return { ...p, mode };
  const current = monthOf(now);
  const sameMonth = p.year === current.year && p.month === current.month;
  return { ...p, mode, week: sameMonth ? weekIndexOf(now) : 0 };
}

export function periodRange(p: Period): { from: Date; to: Date } {
  if (p.mode === "year") return { from: monthBounds(p.year, 0).from, to: monthBounds(p.year, 11).to };
  if (p.mode === "month") return monthBounds(p.year, p.month);
  const weeks = weeksOfMonth(p.year, p.month);
  const w = weeks[Math.min(p.week, weeks.length - 1)];
  return { from: w.start, to: w.end };
}

/** Avanza o retrocede un periodo. Las semanas pasan de un mes al siguiente. */
export function shiftPeriod(p: Period, delta: number): Period {
  if (p.mode === "year") return { ...p, year: p.year + delta };
  if (p.mode === "month") {
    const d = new Date(p.year, p.month + delta, 1);
    return { ...p, year: d.getFullYear(), month: d.getMonth() };
  }
  const weeks = weeksOfMonth(p.year, p.month);
  const next = p.week + delta;
  if (next >= 0 && next < weeks.length) return { ...p, week: next };
  const d = new Date(p.year, p.month + (delta > 0 ? 1 : -1), 1);
  const target = weeksOfMonth(d.getFullYear(), d.getMonth());
  return { ...p, year: d.getFullYear(), month: d.getMonth(), week: delta > 0 ? 0 : target.length - 1 };
}

export function containsNow(p: Period, now = new Date()): boolean {
  const { from, to } = periodRange(p);
  return now >= from && now <= to;
}

/** Fechas de un punto de Estadísticas: "2026-12" (mes, según el día de inicio) o "2026-12-01" (día). null si no es válido. */
export function pointRange(key: string): { from: Date; to: Date } | null {
  const match = /^(\d{4})-(\d{2})(?:-(\d{2}))?$/.exec(key);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]) - 1, match[3] ? Number(match[3]) : undefined];
  if (month < 0 || month > 11) return null;
  if (day === undefined) return monthBounds(year, month);
  const from = startOfDay(year, month, day);
  // 2026-02-31 saltaría a marzo.
  if (from.getMonth() !== month) return null;
  return { from, to: endOfDay(year, month, day) };
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 01/10/2025 */
export function shortDate(d: Date): string {
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** 01/10 */
export function dayMonth(d: Date): string {
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

/** "Semana 2 · Octubre 2025", "Octubre 2025" o "2025". */
export function periodLabel(p: Period): string {
  if (p.mode === "year") return String(p.year);
  const month = `${MONTHS[p.month]} ${p.year}`;
  return p.mode === "month" ? month : `Semana ${p.week + 1} · ${month}`;
}

/** "01/10/2025 - 31/10/2025" */
export function rangeLabel(p: Period): string {
  const { from, to } = periodRange(p);
  return `${shortDate(from)} - ${shortDate(to)}`;
}

/** Con qué se compara un periodo: con el anterior o con las mismas fechas del año pasado. */
export type CompareMode = "previous" | "lastYear";

/** La misma fecha un año antes; el 29 de febrero pasa al 28. */
function yearBefore(d: Date): Date {
  const lastDay = new Date(d.getFullYear() - 1, d.getMonth() + 1, 0).getDate();
  return new Date(d.getFullYear() - 1, d.getMonth(), Math.min(d.getDate(), lastDay), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds());
}

/**
 * Fechas con las que se compara un periodo, siempre completas aunque el actual esté en curso: así "Antes" es
 * el mismo número que se ve al ir a ese mes o año.
 * Las semanas se recortan al mes, así que se comparan con los mismos días de 7 días antes: si no, una semana
 * de 2 días se compararía con una de 7.
 */
export function comparisonRange(p: Period, mode: CompareMode): { from: Date; to: Date } {
  if (p.mode === "year") return periodRange({ ...p, year: p.year - 1 });
  if (p.mode === "month") return periodRange(mode === "lastYear" ? { ...p, year: p.year - 1 } : shiftPeriod(p, -1));
  const { from, to } = periodRange(p);
  if (mode === "lastYear") return { from: yearBefore(from), to: yearBefore(to) };
  return {
    from: startOfDay(from.getFullYear(), from.getMonth(), from.getDate() - 7),
    to: endOfDay(to.getFullYear(), to.getMonth(), to.getDate() - 7),
  };
}
