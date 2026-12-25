// Offline fixtures only. These are not a licensed data source or a real email
// verification service. Production adapters require separate contracts and keys.
import type { LeadCandidate } from "./lead-import-core";

export type VerificationStatus = "valid" | "invalid" | "risky" | "unknown";
export type MockVerification = { status: VerificationStatus; mock: true; checked_at: string };

const fixture: readonly LeadCandidate[] = [
  { provider_record_id: "synthetic-001", company: "Orchid Sample", domain: "orchid.example.test", service: "Website redesign", brief: null, contact_email: "valid@orchid.example.test" },
  { provider_record_id: "synthetic-002", company: "Cedar Sample", domain: "cedar.example.test", service: "Shopify storefront", brief: null, contact_email: "risky@cedar.example.test" },
  { provider_record_id: "synthetic-003", company: "Maple Sample", domain: "maple.example.test", service: "Search optimization", brief: null, contact_email: "invalid@maple.example.test" },
];

export function lookupSyntheticProvider(input: {
  query: string;
  mockLicenseRef: string;
  permissionExpiresAt: string;
  now?: Date;
}): { mock: true; records: LeadCandidate[] } {
  const now = input.now ?? new Date();
  const expiry = new Date(input.permissionExpiresAt);
  if (input.mockLicenseRef !== "synthetic-license-for-tests" ||
      !Number.isFinite(expiry.getTime()) || expiry <= now)
    return { mock: true, records: [] };
  const query = input.query.trim().toLowerCase();
  if (query.length < 2 || query.length > 80) return { mock: true, records: [] };
  return { mock: true, records: fixture.filter((record) =>
    `${record.company} ${record.service}`.toLowerCase().includes(query)).map((record) => ({ ...record })) };
}

export function verifyEmailWithSyntheticMock(email: string | null, now = new Date()): MockVerification {
  const known: Record<string, VerificationStatus> = {
    "valid@orchid.example.test": "valid",
    "risky@cedar.example.test": "risky",
    "invalid@maple.example.test": "invalid",
  };
  return { status: email ? known[email.trim().toLowerCase()] ?? "unknown" : "unknown",
    mock: true, checked_at: now.toISOString() };
}
