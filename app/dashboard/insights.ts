import type { Deal, Profile, Sample, LeadState } from "./model";
import { assess, opportunities } from "./opportunities";

export type Rating = {
  lead: number;
  leadId: string;
  profileVersion: number;
  group: string;
  accepted: boolean;
  reason: string;
};
export const groupKey = (p: Profile) =>
  p.icps.find((icp) => icp.name === p.activeICP)?.id ?? "unavailable";
export function report(
  profile: Profile,
  samples: Sample[],
  items: LeadState[],
  customers: Deal[],
  ratings: Rating[],
) {
  const rows = opportunities.map((lead, i) => ({
    lead,
    i,
    ...assess(lead, profile, samples),
  }));
  const votes = ratings.filter((r) => r.group === groupKey(profile));
  const accepted = votes.filter((r) => r.accepted).length;
  const rejected = votes.length - accepted;
  const rate = votes.length
    ? Math.round((100 * accepted) / votes.length) + "%"
    : "—";
  const reasons = new Map<string, number>();
  for (const vote of votes)
    if (!vote.accepted)
      reasons.set(vote.reason, (reasons.get(vote.reason) ?? 0) + 1);
  const high = rows.filter((r) => r.intent >= 75).length;
  const eligible = rows.filter((r) => !r.blocked);
  const unrated = rows.filter((r) => !votes.some((v) => v.lead === r.i));
  const rank = (r: (typeof rows)[number]) =>
    r.score * 0.45 + r.intent * 0.35 + r.readiness * 0.2;
  const priority = eligible
    .filter(
      (r) =>
        ["", "Returned"].includes(items[r.i].decision) &&
        !votes.some((v) => v.lead === r.i && !v.accepted),
    )
    .sort((a, b) => rank(b) - rank(a))
    .slice(0, 3);
  const pipeline = customers
    .filter((c) => c.stage >= 0 && c.stage < 3)
    .reduce((n, c) => n + c.amount, 0);
  return {
    rows,
    high,
    eligible,
    priority,
    pipeline,
    votes,
    accepted,
    rejected,
    rate,
    reasons,
    unrated,
    profile: profile.activeICP,
    strong: rows.filter((r) => r.fit === "Strong fit").length,
  };
}
export type Report = ReturnType<typeof report>;
export type Watch = {
  id?: string;
  every?: number;
  competitor?: string;
  due?: number;
  arrivals?: string[];
  seenIds?: string[];
  history?: {
    hour: number;
    scheduled: boolean;
    matches: number;
    added: number;
    updates: string[];
  }[];

  name: string;
  query: string;
  kind: string;
  country: string;
  budget: number;
  fit: number;
  intent: number;
  paused: boolean;
  previous: number[];
  checked: boolean;
  fresh: number[];
  group: string;
};
export function evaluate(w: Watch, report: Report) {
  const words = w.query
    .toLowerCase()
    .split(",")
    .map((q) => q.trim())
    .filter(Boolean);
  return report.rows
    .filter(({ lead, score, intent }) => {
      const haystack = [
        lead.title,
        lead.company,
        lead.role,
        lead.industry,
        lead.service,
        lead.brief,
      ]
        .join(" ")
        .toLowerCase();
      return (
        (!words.length || words.some((w) => haystack.includes(w))) &&
        (!w.kind || w.kind === lead.signal) &&
        (!w.country || lead.location === w.country) &&
        lead.amount >= w.budget &&
        score >= w.fit &&
        intent >= w.intent
      );
    })
    .map((r) => r.i);
}
export function scan(
  w: Watch,
  summary: Report,
  paused: boolean,
  group: string,
) {
  if (paused || w.paused) return w;
  const previous = evaluate(w, summary);
  const fresh = previous.filter(
    (i) => !w.previous.includes(i) || group !== w.group,
  );
  return { ...w, previous, checked: true, fresh, group };
}

export const campaigns = [
  {
    label: "Shopify redesigns",
    sent: 28,
    replies: 8,
    meetings: 3,
    description: "Mobile storefronts and easier collection browsing.",
  },
  {
    label: "Webflow builds",
    sent: 20,
    replies: 4,
    meetings: 1,
    description: "Portfolio websites for small design studios.",
  },
];

export function campaignMetrics(records = campaigns) {
  return records.reduce(
    (sum, c) => ({
      sent: sum.sent + c.sent,
      replies: sum.replies + c.replies,
      meetings: sum.meetings + c.meetings,
    }),
    { sent: 0, replies: 0, meetings: 0 },
  );
}
