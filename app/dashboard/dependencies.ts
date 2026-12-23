import type {
  Fact,
  Profile,
  Sample,
  RequestItem,
  Account,
  Contact,
} from "./model";
import { conversations } from "./model";
import { assess, opportunities, type Opportunity } from "./opportunities";
export function reference(lead: Opportunity, facts: Fact[]) {
  const usable = facts.filter(
    (f) =>
      f.verified && f.body.trim() && f.citation.trim() && f.body.length < 220,
  );
  return (
    usable.find((f) =>
      (f.title + " " + f.body)
        .toLowerCase()
        .includes(lead.service.toLowerCase()),
    ) ?? usable.find((f) => f.title === "Project estimates")
  );
}
export function pitchEvidence(
  lead: Opportunity,
  profile: Profile,
  sample: Sample | undefined,
  facts: Fact[],
) {
  const icp = profile.icps.find((p) => p.name === profile.activeICP);
  const article = reference(lead, facts);
  const basis = JSON.stringify([
    lead.sourceId,
    profile.contextVersion,
    profile.name,
    profile.services,
    profile.minimum,
    profile.tone,
    profile.capacity,
    profile.availability,
    icp?.id,
    icp?.version,
    sample?.id,
    sample?.version,
    article?.id,
    article?.version,
  ]);
  const references = [
    lead.sourceId,
    profile.name,
    (icp?.name ?? "Unknown") + " v" + icp?.version,
    sample ? sample.name + " v" + sample.version : "No sample",
  ];
  if (article)
    references.push(
      article.title + " v" + article.version + " · " + article.citation,
    );
  return { basis, references };
}
export function blockedIds(accounts: Account[], contacts: Contact[]) {
  return new Set([
    ...accounts.filter((a) => a.optOut).map((a) => a.id),
    ...contacts.filter((c) => c.optOut).map((c) => c.accountId),
  ]);
}
export function isStale(
  r: RequestItem,
  requests: RequestItem[],
  profile: Profile,
  samples: Sample[],
  facts: Fact[],
  blocked: Set<string>,
): boolean {
  if (blocked.has(r.sourceId)) return true;
  if (r.kind === "Reply")
    return (
      !conversations[r.id]?.draft || conversations[r.id].company !== r.sourceId
    );
  if (r.kind === "Campaign") {
    const audience = r.audience ?? [];
    return (
      !audience.length ||
      audience.length !== r.parents.length ||
      new Set(audience).size !== audience.length ||
      r.parents.some((key, i) => {
        const pitch = requests.find((p) => p.requestId === key);
        return (
          !pitch ||
          pitch.kind !== "Pitch" ||
          pitch.status !== "Approved" ||
          pitch.company !== audience[i] ||
          isStale(pitch, requests, profile, samples, facts, blocked)
        );
      })
    );
  }
  const lead = opportunities.find((l) => l.sourceId === r.sourceId);
  if (!lead || lead.company !== r.company) return true;
  const check = assess(lead, profile, samples);
  const sample = check.options.find((s) => s.name === r.sample);
  return (
    check.blocked ||
    !sample ||
    r.basis !== pitchEvidence(lead, profile, sample, facts).basis
  );
}
