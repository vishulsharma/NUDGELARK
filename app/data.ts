export const projects = [
  {
    name: "Onda Coffee",
    detail: "a mobile-first Shopify storefront for Onda Coffee",
  },
  {
    name: "Pine & Loom",
    detail: "a Shopify collection redesign for Pine & Loom",
  },
  { name: "Kin Studio", detail: "a Webflow site for Kin Studio" },
];

export const leads = [
  {
    company: "Mango & Co.",
    title: "Shopify store redesign",
    fit: "Strong fit",
    tone: "green",
    brief:
      "We need a Shopify redesign for our skincare store. Mobile shoppers struggle to browse collections. We’d like to launch in three weeks.",
    budget: "₹1.5–2 lakh",
    timing: "3 weeks",
    evidence:
      "Your Shopify experience covers mobile shopping and collection design. Both are central to this brief.",
    unknown:
      "Team availability is unconfirmed. Check whether the launch date can move.",
    choices: [0, 1],
    question:
      "Is the three-week launch date fixed, or is there room to phase the rollout?",
    intro:
      "We’d love to hear more about how shoppers browse your skincare range.",
  },
  {
    company: "Orbit Works",
    title: "Marketing website",
    fit: "Needs info",
    tone: "amber",
    brief:
      "We’re looking for a new marketing website for our design practice. We haven’t picked a platform yet.",
    budget: "Not shared",
    timing: "Not shared",
    evidence:
      "Kin Studio is a similar design portfolio. Platform, budget and timing are missing, so we can’t recommend a match yet.",
    unknown:
      "Ask about budget, target date and platform before proposing work.",
    choices: [2],
    question:
      "What budget and launch window do you have in mind? Are you open to Webflow?",
    intro: "We’re interested in learning more about your design practice.",
  },
  {
    company: "Stackline",
    title: "Native Android app",
    fit: "Poor fit",
    tone: "gray",
    brief:
      "We need a Kotlin developer to build a native Android fleet tracking app. Native mobile experience is required.",
    budget: "₹4 lakh",
    timing: "8 weeks",
    evidence:
      "The agency builds websites. None of its three portfolio projects demonstrates native Android or Kotlin experience.",
    unknown: "No qualifying work sample. Skip this opportunity.",
    choices: [],
    question: "",
    intro: "",
  },
];
export function proposal(lead: (typeof leads)[number], project: number) {
  if (!lead.choices.includes(project) || !projects[project]) return "";
  return `Hi ${lead.company} team,\n\n${lead.intro} We built ${projects[project].detail}.\n\n${lead.question}\n\nBest,\nStudio North`;
}
