# Founder interview and pilot playbook

This playbook is for Nudgelark's real `/product` workspace: an agency manually enters permitted project briefs, records review decisions, and sees its own activity. The matching, AI, CRM and outreach shown in `/dashboard` are demo features. Do not describe them as live product capabilities.

## Recruiting scope

Start with founder-led conversations through existing relationships and referrals. A proposed first cohort is Indian web or Shopify agencies with 2–20 staff. This segment, a two-week pilot, ten interviews, five pilot agencies, a ₹999 price and 70% relevance are **hypotheses**, not measured demand or commitments. Record who was approached and why; do not automate outreach or import contact lists.

Before discussing a pilot, confirm the founder can provide briefs that their agency is allowed to store for internal evaluation. Ask whether any brief includes personal or confidential information and whether it can be minimized or replaced with a fictional example. Do not copy a prospect's data into research notes. Use fictional briefs for a walkthrough until the release gates in [PRODUCT_RELEASE.md](PRODUCT_RELEASE.md) pass.

## Interview guide

Ask about recent behavior before showing the product. Record short notes without raw brief text or contact details.

1. Walk me through the last three project requests you considered. Where did each come from, and were you allowed to reuse its details internally?
2. Who decided whether to pursue each request? What information did they need?
3. Which requests were rejected, and why? Which ones were pursued but later looked like a poor fit?
4. How much time did your team spend finding, recording and deciding on requests last week? What part took longest?
5. What evidence would you need before drafting a reply: budget, timing, service fit, capacity, portfolio proof, or something else?
6. Who reviews or approves a reply, and where do decisions get lost today?
7. What information would you permit in a private agency workspace? What must stay out, and when should it be deleted?
8. After a walkthrough of the **current manual product**, what would make a two-week pilot useful enough to continue? What would you expect for ₹999, if anything?

Do not interpret a favorable interview answer as a purchase. Record an actual paid commitment separately, with the agreed scope and date, before claiming willingness to pay.

## Pilot setup and weekly review

Only begin a real-data pilot after Auth, tenant isolation, source rights, retention, deletion and recovery checks pass. Agree on who may enter briefs, who may view them, the permitted source types, and how the agency will remove its data. Use an agency code in the research tracker rather than names or raw briefs.

For each agency and week, record:

| Field | Meaning |
| --- | --- |
| Eligible briefs | Number the agency had permission to evaluate in the workspace |
| Rated briefs | Number explicitly marked relevant or not relevant, counting each opportunity once using its latest rating |
| Relevant briefs | Latest rating is relevant |
| Rejection reasons | Counts by reason code for latest not-relevant ratings |
| Decision time | Time from intake to explicit rating, summarized with sample size |
| Weekly return | Whether the agency returned to review another brief in the following week |
| Interview feedback | One concrete benefit, one failure, and the next change requested |
| Price evidence | No offer, declined, verbal interest, or actual paid commitment, with date and agreed scope |

Report relevance as **relevant briefs / rated briefs**, with both raw counts. Leave the rate undefined when no briefs were rated. Do not use a small-denominator percentage alone for a go/no-go decision. Separate product usage from demo reactions and distinguish owner-entered briefs from any future automated source.

At the end of two weeks, review all five agency records together. Continue only if source rights are clear, the product works without manual repair, agencies return voluntarily, and the failures suggest a focused improvement. Treat the 70% target and three paying pilots from [ROADMAP.md](ROADMAP.md) as decision prompts that need real sample sizes and payment evidence.
