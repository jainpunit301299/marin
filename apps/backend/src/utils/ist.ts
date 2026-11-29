/**
 * Canonical IST (Asia/Kolkata) trading calendar & boundary helpers.
 * Ensures daily, weekly (Mon–Sun), and monthly boundaries align strictly with IST.
 */

export function getISTDateString(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function getISTHHMM(input: Date | string = new Date()): string {
  const date = typeof input === 'string' ? new Date(input) : input;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

/**
 * Returns the Monday (YYYY-MM-DD) of the IST week containing `istDate`.
 */
export function getStartOfWeekIST(istDate: string): string {
  const d = new Date(`${istDate}T00:00:00Z`);
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = (day + 6) % 7;
  d.setUTCDate(d.getUTCDate() - diffToMon);
  return d.toISOString().slice(0, 10);
}

/**
 * Returns the Sunday (YYYY-MM-DD) of the IST week containing `istDate`.
 */
export function getEndOfWeekIST(istDate: string): string {
  const start = getStartOfWeekIST(istDate);
  const d = new Date(`${start}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 6);
  return d.toISOString().slice(0, 10);
}

/**
 * Returns the 1st day (YYYY-MM-01) of the IST month containing `istDate`.
 */
export function getStartOfMonthIST(istDate: string): string {
  return `${istDate.slice(0, 7)}-01`;
}

/**
 * Returns the last calendar day (YYYY-MM-DD) of the IST month containing `istDate`.
 */
export function getEndOfMonthIST(istDate: string): string {
  const [yStr, mStr] = istDate.split('-');
  const year = Number(yStr);
  const month = Number(mStr); // 1..12
  const lastDay = new Date(Date.UTC(year, month, 0));
  return lastDay.toISOString().slice(0, 10);
}
