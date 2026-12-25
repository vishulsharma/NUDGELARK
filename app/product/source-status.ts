import "server-only";

// Snapshot once per server render so every source uses the same expiry boundary.
export async function sourceStatusAsOf() {
  return Date.now();
}

export function sourceExpired(expiresAt: string, asOf: number) {
  const expiry = Date.parse(expiresAt);
  return !Number.isFinite(expiry) || expiry <= asOf;
}
