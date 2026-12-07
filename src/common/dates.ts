/**
 * Fuso horário da plataforma. A ligação à base de dados usa o mesmo (database.options.ts),
 * por isso CURRENT_DATE no SQL e `today()` aqui dão o mesmo dia.
 */
export const APP_TIME_ZONE = 'Africa/Luanda';

const isoDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: APP_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Hoje em Angola, AAAA-MM-DD. */
export function today(now = new Date()): string {
  return isoDay.format(now);
}

/** Primeiro dia do mês seguinte: "2026-12" → "2027-01-01". */
export function nextMonthStart(month: string): string {
  const [year, monthIndex] = month.split('-').map(Number) as [number, number];
  return monthIndex === 12
    ? `${year + 1}-01-01`
    : `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`;
}
