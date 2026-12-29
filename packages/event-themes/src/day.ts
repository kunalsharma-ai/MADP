/** A plain calendar day, `YYYY-MM-DD`. Events are days, not instants: each member sees them in their own time zone. */
export type Day = string;

export const MS = 86_400_000;
export const toMs = (day: Day) => Date.parse(`${day}T00:00:00Z`);
export const toDay = (ms: number): Day => new Date(ms).toISOString().slice(0, 10);
export const addDays = (day: Day, n: number): Day => toDay(toMs(day) + n * MS);
export const daysBetween = (a: Day, b: Day) => Math.round((toMs(b) - toMs(a)) / MS);
