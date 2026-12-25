import type { Qualification } from "../../server/lead-qualification-core";

const labels = {
  possible_fit: "Possible fit",
  needs_review: "Needs review",
  insufficient_evidence: "Insufficient evidence",
} as const;

export default function QualificationReview({ qualification, mock }: {
  qualification: Qualification;
  mock: boolean;
}) {
  const { baseline, evidence } = qualification;
  const byId = new Map(evidence.map((item) => [item.id, item]));
  return (
    <details className="product-match">
      <summary>{mock ? "Synthetic qualification" : "Qualification"} · {labels[baseline.label]}
        {baseline.score !== null && <> · {baseline.score}/100</>}
      </summary>
      <p>Deterministic evidence score, not a probability of sale or a decision to contact. Model provider disabled; no paid call is made.</p>
      {baseline.score !== null && <>
        <label className="product-score-label">Evidence score: {baseline.score}/100
          <meter min={0} max={100} value={baseline.score} aria-label="Evidence score" />
        </label>
      </>}
      {baseline.reasons.length > 0 && <>
        <h4>Scoring reasons</h4>
        <ul>{baseline.reasons.map((reason) =>
          <li key={reason.id}><strong>{reason.points > 0 ? "+" : ""}{reason.points} points:</strong> {reason.message}
            <ul>{reason.evidence_ids.map((id) => {
              const item = byId.get(id);
              return item && <li key={id}>{item.mock && "Synthetic · "}<strong>{item.label}:</strong> {item.text}
                {item.source_reference && <p>Source: {item.source_reference}</p>}</li>;
            })}</ul>
          </li>)}</ul>
      </>}
      <h4>Still unknown</h4>
      <ul>{baseline.unknowns.map((unknown) => <li key={unknown}>{unknown}</li>)}</ul>
      <p>Review the available evidence yourself before marking a lead qualified.</p>
    </details>
  );
}
