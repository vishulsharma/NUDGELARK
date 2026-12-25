import { test } from "node:test";
import assert from "node:assert/strict";
import { LeadImportError, normalizeDomain, parseLeadCsv, scopeLeadBatch } from "../server/lead-import-core.ts";
import { lookupSyntheticProvider, verifyEmailWithSyntheticMock } from "../server/lead-import-mocks.ts";

const north = "20000000-0000-4000-8000-000000000011";
const west = "20000000-0000-4000-8000-000000000012";
const now = new Date("2026-12-25T00:00:00.000Z");
const source = { kind: "agency_csv", reference: "Owner-provided export", permissionExpiresAt: "2026-12-31T00:00:00Z", attested: true };

test("lead CSV normalizes bounded fields without source authority in rows", () => {
  const rows = parseLeadCsv('company,domain,service,brief,contact_email\n"Orchid, Sample",https://www.orchid.example.test,Website redesign,"Needs ""better"" site",HELLO@orchid.example.test\n');
  assert.deepEqual(rows, [{ company: "Orchid, Sample", domain: "orchid.example.test", service: "Website redesign", brief: 'Needs "better" site', contact_email: "hello@orchid.example.test" }]);
  assert.equal(normalizeDomain("www.cedar.example.test"), "cedar.example.test");
  assert.throws(() => parseLeadCsv("company,domain,service,private_note\nA,example.test,Web,secret"), LeadImportError);
  assert.throws(() => parseLeadCsv('company,domain,service\n"Unclosed,example.test,Web'), LeadImportError);
  assert.throws(() => parseLeadCsv("company,domain,service\n=cmd,example.test,Web"), LeadImportError);
  assert.throws(() => parseLeadCsv("company,domain,service\nAcme,http://example.test,Web"), LeadImportError);
  assert.throws(() => parseLeadCsv("company,domain,service\nAcme,127.0.0.1,Web"), LeadImportError);
  for (const domain of ["https://[::1]", "https://0x7f000001", "https://127.1", "www.127.0.0.1"])
    assert.throws(() => normalizeDomain(domain), LeadImportError);
  assert.throws(() => parseLeadCsv("company,domain,service\nAcme,example.test,Web\n".repeat(10000)), LeadImportError);
});

test("dedupe keys are tenant scoped and replay is skipped", () => {
  const candidates = parseLeadCsv("company,domain,service\nOrchid,orchid.example.test,Web\nOrchid Again,WWW.ORCHID.example.test,Web");
  const first = scopeLeadBatch({ workspaceId: north, candidates, source, now });
  assert.equal(first.accepted.length, 1);
  assert.equal(first.duplicate_count, 1);
  assert.equal(first.accepted[0].identity_key, `${north}:domain:orchid.example.test`);
  assert.equal(first.accepted[0].mock, false);
  const replay = scopeLeadBatch({ workspaceId: north, candidates, source,
    existingIdentityKeys: new Set([first.accepted[0].identity_key]), now });
  assert.equal(replay.accepted.length, 0);
  assert.equal(replay.duplicate_count, 2);
  const otherTenant = scopeLeadBatch({ workspaceId: west, candidates, source,
    existingIdentityKeys: new Set([first.accepted[0].identity_key]), now });
  assert.equal(otherTenant.accepted.length, 1);
  assert.notEqual(otherTenant.accepted[0].identity_key, first.accepted[0].identity_key);
  const contacts = parseLeadCsv("company,domain,service,contact_email\nOrchid,orchid.example.test,Web,a@orchid.example.test\nOrchid,orchid.example.test,Web,b@orchid.example.test\nOrchid,orchid.example.test,Web,A@orchid.example.test");
  const contactBatch = scopeLeadBatch({ workspaceId: north, candidates: contacts, source, now });
  assert.equal(contactBatch.accepted.length, 2);
  assert.equal(contactBatch.duplicate_count, 1);
  assert.equal(contactBatch.accepted[0].identity_key, `${north}:email:a@orchid.example.test`);
  assert.throws(() => scopeLeadBatch({ workspaceId: north, candidates, source: { ...source, attested: false }, now }), LeadImportError);
  assert.throws(() => scopeLeadBatch({ workspaceId: north, candidates, source: { ...source, permissionExpiresAt: "2026-12-24T00:00:00Z" }, now }), LeadImportError);
});

test("licensed-provider and verification mocks stay offline and visibly synthetic", () => {
  const permissionExpiresAt = "2026-12-31T00:00:00Z";
  const lookup = lookupSyntheticProvider({ query: "website", mockLicenseRef: "synthetic-license-for-tests", permissionExpiresAt, now });
  assert.equal(lookup.mock, true);
  assert.equal(lookup.records.length, 1);
  assert.equal(lookup.records[0].provider_record_id, "synthetic-001");
  const scoped = scopeLeadBatch({ workspaceId: north, candidates: lookup.records,
    source: { kind: "licensed_provider_mock", reference: "Offline synthetic fixture", licenseRef: "synthetic-license-for-tests", permissionExpiresAt, attested: true }, now });
  assert.equal(scoped.accepted[0].mock, true);
  assert.equal(scoped.accepted[0].source_key, `${north}:licensed_provider_mock:synthetic-001`);
  const providerReplay = scopeLeadBatch({ workspaceId: north, candidates: lookup.records,
    source: { kind: "licensed_provider_mock", reference: "Offline synthetic fixture", licenseRef: "synthetic-license-for-tests", permissionExpiresAt, attested: true },
    existingSourceKeys: new Set([scoped.accepted[0].source_key]), now });
  assert.equal(providerReplay.duplicate_count, 1);
  assert.equal(verifyEmailWithSyntheticMock(scoped.accepted[0].contact_email, now).status, "valid");
  assert.equal(verifyEmailWithSyntheticMock("risky@cedar.example.test", now).status, "risky");
  assert.equal(verifyEmailWithSyntheticMock("invalid@maple.example.test", now).status, "invalid");
  assert.equal(verifyEmailWithSyntheticMock("real@example.com", now).status, "unknown");
  assert.equal(lookupSyntheticProvider({ query: "website", mockLicenseRef: "wrong", permissionExpiresAt, now }).records.length, 0);
  assert.throws(() => scopeLeadBatch({ workspaceId: north, candidates: lookup.records,
    source: { kind: "licensed_provider_mock", reference: "Offline synthetic fixture", permissionExpiresAt, attested: true }, now }), LeadImportError);
});
