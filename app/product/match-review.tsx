import type { LeadMatch } from "../../server/lead-matching";

const fitLabels = {
  possible_fit: "Possible service fit",
  needs_review: "Service fit needs review",
  insufficient_evidence: "Insufficient evidence",
} as const;

const evidenceLabels = {
  "profile.services": "Agency services",
  "profile.target_customers": "Agency target customers",
  "opportunity.company": "Company",
  "opportunity.title": "Project title",
  "opportunity.service": "Requested service",
  "opportunity.brief": "Project brief",
} as const;

export default function MatchReview({ match }: { match: LeadMatch }) {
  const baselineEvidence = match.evidence.filter((item) =>
    match.baseline.evidence_ids.includes(item.id));
  return (
    <details className="product-match">
      <summary>Review match evidence · {fitLabels[match.baseline.label]}</summary>
      <p><strong>Service check:</strong> {match.baseline.explanation}</p>
      <p>This is a service phrase check, not a prediction or a qualification decision.</p>
      {baselineEvidence.length > 0 && (
        <div>
          <h4>Evidence used</h4>
          <ul>{baselineEvidence.map((item) => <li key={item.id}>
            <strong>{evidenceLabels[item.id]} ({item.id}):</strong> {item.text}
          </li>)}</ul>
        </div>
      )}
      <h4>Still unknown</h4>
      <ul>{match.baseline.unknowns.map((unknown) => <li key={unknown}>{unknown}</li>)}</ul>
      {match.ai.state === "accepted" && match.ai.proposal && (
        <div>
          <h4>AI proposal · {fitLabels[match.ai.proposal.label]}</h4>
          <p>{match.ai.proposal.fit_explanation}</p>
          <h4>Observed facts</h4>
          <ul>{match.ai.proposal.observed_facts.map((fact, index) => <li key={`${fact.evidence_id}:${index}`}>
            <strong>{evidenceLabels[fact.evidence_id]} ({fact.evidence_id}):</strong> “{fact.quote}”
          </li>)}</ul>
          <h4>AI unknowns</h4>
          <ul>{match.ai.proposal.unknowns.map((unknown, index) => <li key={index}>{unknown}</li>)}</ul>
          <p>Review this proposal against the original brief before changing status.</p>
        </div>
      )}
      {match.ai.state === "disabled" && <p>AI matching is not enabled. The service check above remains available for review.</p>}
      {match.ai.state === "unavailable" && <p>AI matching is unavailable. Review the brief and service check manually.</p>}
      {match.ai.state === "rejected" && <p>AI matching returned unsupported evidence. Review the brief and service check manually.</p>}
    </details>
  );
}
