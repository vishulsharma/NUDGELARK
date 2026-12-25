export const sourceBasis = {
  agency_inbound: "direct_request",
  agency_export: "authorized_other",
} as const;

export function basisForKind(kind: string) {
  return Object.hasOwn(sourceBasis, kind)
    ? sourceBasis[kind as keyof typeof sourceBasis] : null;
}

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

// The form uses a calendar date. Permission lasts through that day in India.
export function endOfIstDay(value: string, now = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1 ||
      calendar.getUTCDate() !== day) return null;
  const expiry = new Date(`${value}T23:59:59.999+05:30`);
  return expiry.getTime() > now.getTime() ? expiry.toISOString() : null;
}

// An observation may predate intake. Keep its actual time, never assign
// freshness based on the time the application happened to submit a form.
export function observedInstant(value: string, now = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const observed = new Date(value + ":00Z");
  if (!Number.isFinite(observed.getTime()) || observed > now ||
      observed.toISOString().slice(0, 16) !== value) return null;
  return observed.toISOString();
}
