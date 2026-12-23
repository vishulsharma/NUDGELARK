import { leads } from "../data";
import type { Profile, Sample } from "./model";

type Signal = "Request" | "Hiring" | "Funding" | "Launch";
type Fixture = [
  company: string,
  title: string,
  service: string,
  amount: number,
  weeks: number,
  signal: Signal,
  brief: string,
];

// Fictional signals, sorted by recency. Zero means the buyer has not disclosed the field.
const examples: Fixture[] = [
  [
    "Mango & Co.",
    leads[0].title,
    "Shopify",
    150000,
    3,
    "Request",
    leads[0].brief,
  ],
  ["Orbit Works", leads[1].title, "Webflow", 0, 0, "Request", leads[1].brief],
  [
    "Stackline",
    leads[2].title,
    "Android",
    400000,
    8,
    "Request",
    leads[2].brief,
  ],
  [
    "Fern Arcade",
    "Plant subscription checkout",
    "Shopify",
    120000,
    5,
    "Request",
    "We need a partner to simplify our Shopify subscription checkout for first-time plant parents.",
  ],
  [
    "Cloudmere",
    "Regional site expansion",
    "Webflow",
    0,
    0,
    "Funding",
    "Our new seed round will support two offices abroad. The company website still covers a single market.",
  ],
  [
    "Goodfold",
    "Contract theme specialist",
    "Shopify",
    0,
    8,
    "Hiring",
    "Applications are open for a contract Shopify theme developer to improve our bedding catalog.",
  ],
  [
    "Helio Desk",
    "Conference microsite",
    "Webflow",
    85000,
    4,
    "Request",
    "We want a Webflow microsite for a design conference with speaker pages and a registration form.",
  ],
  [
    "Rainroom",
    "Fragrance launch",
    "Shopify",
    0,
    6,
    "Launch",
    "We’re introducing our first fragrance line this season and sharing samples with newsletter subscribers.",
  ],
  [
    "Porter Vale",
    "Freight tracking portal",
    "React",
    520000,
    14,
    "Request",
    "We require a React team with prior freight tracking experience for a dispatch portal.",
  ],
  [
    "Mintcap",
    "Investor resources",
    "Webflow",
    230000,
    9,
    "Request",
    "We need a Webflow specialist to migrate our investor resources and keep existing links intact.",
  ],
  [
    "Terra Sib",
    "International storefront",
    "Shopify",
    280000,
    8,
    "Request",
    "Our ceramics shop needs localized product pages and currency selection on Shopify.",
  ],
  [
    "Loomtail",
    "Wholesale catalog",
    "Shopify",
    0,
    0,
    "Launch",
    "We are launching a wholesale range for boutique retailers. Orders are currently handled by email.",
  ],
  [
    "Rippleyard",
    "Product designer role",
    "Webflow",
    0,
    0,
    "Hiring",
    "We’re recruiting a full-time designer to own our public site and Webflow component library.",
  ],
  [
    "Amber Finch",
    "Mobile product pages",
    "Shopify",
    90000,
    3,
    "Request",
    "We need faster Shopify product pages for mobile shoppers browsing our jewelry collections.",
  ],
  [
    "Parcelbird",
    "Driver onboarding",
    "Android",
    0,
    0,
    "Funding",
    "Our expansion funding will support a pilot of a native Android driver application.",
  ],
  [
    "Rill Labs",
    "Research publication site",
    "Webflow",
    175000,
    6,
    "Request",
    "Please quote for a searchable Webflow library of articles and research papers.",
  ],
  [
    "Maple Press",
    "Book bundle builder",
    "Shopify",
    190000,
    7,
    "Request",
    "We want readers to assemble custom book bundles in our Shopify store.",
  ],
  [
    "Northweave",
    "Home textiles expansion",
    "Shopify",
    0,
    0,
    "Funding",
    "We’ve secured funding to test direct sales of our handmade linens outside our home market.",
  ],
  [
    "Kindly Cove",
    "Retreat booking pages",
    "Webflow",
    125000,
    5,
    "Request",
    "We need Webflow pages for three new retreats with accessible inquiry forms.",
  ],
  [
    "Pollen House",
    "Bakery preorder site",
    "Shopify",
    65000,
    0,
    "Request",
    "We’re looking for a Shopify partner who can add local pickup slots for weekend preorders.",
  ],
  [
    "Folio Land",
    "Architect portfolio",
    "Webflow",
    0,
    10,
    "Request",
    "We need a bilingual Webflow portfolio for a practice spanning Mumbai and Lisbon.",
  ],
  [
    "Kinrail",
    "Transit app",
    "React",
    0,
    0,
    "Hiring",
    "We are hiring React Native engineers for a commuter app.",
  ],
  [
    "Unfold Tea",
    "Gift box landing pages",
    "Shopify",
    115000,
    4,
    "Request",
    "Our Shopify gift box page needs custom messages and scheduled delivery options.",
  ],
  [
    "Blue Kiln",
    "Craft workshops",
    "Webflow",
    0,
    7,
    "Launch",
    "We are introducing studio classes and announcing the first four dates next month.",
  ],
  [
    "Bridgepoint Books",
    "Store migration",
    "Shopify",
    345000,
    12,
    "Request",
    "We want our catalog of academic books moved to Shopify without losing search rankings.",
  ],
  [
    "Stone Arch",
    "Supplier directory",
    "Webflow",
    210000,
    8,
    "Request",
    "Our construction group needs a supplier directory built with Webflow CMS.",
  ],
  [
    "Cardamom Club",
    "Store operations",
    "Shopify",
    0,
    0,
    "Hiring",
    "We need a Shopify contractor to manage seasonal campaigns and merchandising.",
  ],
  [
    "Lumen Bench",
    "Product comparison site",
    "Webflow",
    160000,
    6,
    "Request",
    "We need an interactive comparison page on Webflow for our three lighting systems.",
  ],
  [
    "Oakstage",
    "Ticketing integration",
    "React",
    250000,
    7,
    "Request",
    "We require a React engineer to integrate venue seating maps with our box office.",
  ],
  [
    "Dawn & Dale",
    "Size guide redesign",
    "Shopify",
    105000,
    5,
    "Request",
    "We need a Shopify studio to make fit guides more useful and reduce confusion about sizing.",
  ],
  [
    "Echo Parcel",
    "New delivery network",
    "Webflow",
    0,
    0,
    "Funding",
    "Our latest investment supports expansion into ten cities. Our site currently lists only two.",
  ],
  [
    "Marigold Atlas",
    "Travel journal",
    "Webflow",
    260000,
    9,
    "Request",
    "We’re commissioning a Webflow journal with region filters for our travel guides.",
  ],
];

// Each synthetic company record is separate from its buyer statement.
// An empty contact or role means that the directory does not identify it.
const directory: Record<string, [string, string, number, string, string]> = {
  "Mango & Co.": ["Retail", "India", 28, "Founder", "Tara Sen"],
  "Orbit Works": ["Design", "UK", 14, "Marketing Head", "Jade Ray"],
  Stackline: ["Logistics", "USA", 230, "Product Lead", "Tess Cole"],
  "Fern Arcade": ["Retail", "India", 15, "Founder", "Riya Das"],
  Cloudmere: ["Software", "USA", 68, "", ""],
  Goodfold: ["Retail", "UK", 34, "Recruiter", "Ryan Wren"],
  "Helio Desk": ["Events", "India", 42, "Marketing Head", "Jay Shah"],
  Rainroom: ["Retail", "UAE", 12, "Founder", "Noor Basri"],
  "Porter Vale": ["Logistics", "UK", 98, "Operations Head", "Ali Reed"],
  Mintcap: ["Finance", "India", 72, "Marketing Head", "Alia Dev"],
  "Terra Sib": ["Retail", "USA", 26, "Founder", "Drew Gale"],
  Loomtail: ["Retail", "India", 18, "", ""],
  Rippleyard: ["Software", "UK", 120, "Recruiter", "Clara Penn"],
  "Amber Finch": ["Retail", "UAE", 65, "Marketing Head", "Sara Noor"],
  Parcelbird: ["Logistics", "USA", 108, "", ""],
  "Rill Labs": ["Education", "UK", 84, "Product Lead", "Toby Brook"],
  "Maple Press": ["Retail", "USA", 22, "Operations Head", "Liv Hayes"],
  Northweave: ["Retail", "India", 36, "", ""],
  "Kindly Cove": ["Hospitality", "UAE", 56, "Marketing Head", "Jin Lane"],
  "Pollen House": ["Retail", "India", 10, "Founder", "Maya Joshi"],
  "Folio Land": ["Architecture", "India", 46, "Founder", "Mira Dey"],
  Kinrail: ["Logistics", "UK", 254, "Recruiter", "Sam Hall"],
  "Unfold Tea": ["Retail", "India", 31, "Founder", "Mitali Rai"],
  "Blue Kiln": ["Design", "USA", 8, "Founder", "Sofia Wall"],
  "Bridgepoint Books": ["Retail", "UK", 165, "Operations Head", "Ivy Blake"],
  "Stone Arch": ["Construction", "UAE", 141, "Operations Head", "Zara Khouri"],
  "Cardamom Club": ["Retail", "UAE", 24, "Marketing Head", "Dina Noor"],
  "Lumen Bench": ["Retail", "USA", 45, "Product Lead", "Alan Winn"],
  Oakstage: ["Events", "UK", 53, "Product Lead", "Tia Holt"],
  "Dawn & Dale": ["Retail", "UK", 16, "Founder", "Mila West"],
  "Echo Parcel": ["Logistics", "India", 132, "", ""],
  "Marigold Atlas": ["Travel", "India", 29, "Marketing Head", "Kay Rao"],
};

function context(company: string, i: number) {
  const [industry, location, size, role, contact] = directory[company];
  const ageHours = i === 0 ? 0.25 : i < 8 ? i * 2 : Math.floor(i / 4) * 24;
  return {
    industry,
    location,
    size,
    role,
    contact,
    ageHours,
    sourceId: "SIG-" + String(i + 1).padStart(3, "0"),
  };
}

export const opportunities = examples.map(
  ([company, title, service, amount, weeks, signal, brief], i) => ({
    ...context(company, i),
    weeks,
    company,
    title,
    service,
    amount,
    signal,
    brief,
    timing: weeks ? weeks + " weeks" : "Timing unknown",
    budget:
      i === 0
        ? leads[0].budget
        : amount
          ? "₹" + amount.toLocaleString("en-IN")
          : "Budget unknown",
    age:
      i === 0
        ? "15 min ago"
        : i < 8
          ? i * 2 + " hr ago"
          : Math.floor(i / 4) + " days ago",
    source: {
      Request: "Project board",
      Hiring: "Careers page",
      Funding: "Press release",
      Launch: "Product update",
    }[signal],
    question:
      i < 3
        ? leads[i].question
        : signal !== "Request"
          ? "Are you considering an external website partner for this work?"
          : !amount
            ? "What budget range would you like us to work within?"
            : !weeks
              ? "Do you have a target launch date in mind?"
              : "Which requirements matter most for the first release?",
  }),
);

export type Opportunity = (typeof opportunities)[number];

const normalize = (text: string) => text.trim().toLowerCase();
const phrases = (text = "") => text.split(",").map(normalize).filter(Boolean);
const words = (text: string) =>
  new Set(
    normalize(text)
      .split(/[^a-z0-9]+/)
      .map((t) => t.replace(/s$/, ""))
      .filter(
        (t) =>
          t.length > 3 &&
          ![
            "with",
            "their",
            "that",
            "from",
            "have",
            "shopify",
            "webflow",
            "react",
            "android",
          ].includes(t),
      ),
  );

function rankSamples(lead: Opportunity, samples: Sample[]) {
  const terms = words(lead.brief + " " + lead.title);
  return samples
    .filter(
      (s) =>
        s.verified &&
        s.name.trim() &&
        s.detail.trim() &&
        normalize(s.service) === normalize(lead.service),
    )
    .map((s) => {
      const industry = normalize(s.industry ?? "") === normalize(lead.industry);
      const overlap = Array.from(
        words([s.keywords, s.detail, s.outcome].join(" ")),
      )
        .filter((t) => terms.has(t))
        .slice(0, 3);
      const relevance = 45 + (industry ? 25 : 0) + 10 * overlap.length;
      const evidence = [
        lead.service + " experience",
        industry ? lead.industry + " work" : "",
        overlap.length ? "shared terms · " + overlap.join(", ") : "",
      ].filter(Boolean);
      return { ...s, relevance, evidence };
    })
    .sort((a, b) => b.relevance - a.relevance);
}

export function assess(lead: Opportunity, profile: Profile, samples: Sample[]) {
  const icp = profile.icps.find((p) => p.name === profile.activeICP);
  const threshold = Math.max(profile.minimum, icp?.minimum ?? 0);
  const capable = phrases(profile.services).includes(normalize(lead.service));
  const options = rankSamples(lead, samples);
  const proven = options.length > 0;
  const request = lead.signal === "Request";
  const explicit = request && !/haven.t picked a platform/i.test(lead.brief);
  const budgetOK = lead.amount > 0 && lead.amount >= threshold;
  const audience = [
    lead.company,
    lead.title,
    lead.industry,
    lead.service,
    lead.location,
    lead.role,
    lead.brief,
  ].map(normalize);
  const exclusion = phrases(icp?.exclusions).find((term) =>
    audience.some((v) => v.includes(term)),
  );
  const checks: [string, boolean][] = [];
  function match(field: string, rule: string | undefined, actual: string) {
    const values = phrases(rule);
    if (values.length) checks.push([field, values.includes(normalize(actual))]);
  }
  match("Industry", icp?.industries, lead.industry);
  match("Location", icp?.locations, lead.location);
  match("Buyer role", icp?.roles, lead.role);
  match("Service", icp?.services, lead.service);
  if (icp && (icp.minSize > 1 || icp.maxSize < 10000))
    checks.push([
      "Team size",
      lead.size >= icp.minSize && lead.size <= icp.maxSize,
    ]);
  const gaps = checks.filter(([, pass]) => !pass).map(([key]) => key);
  const aligned =
    icp && !exclusion
      ? checks.length
        ? Math.round(30 * (1 - gaps.length / checks.length))
        : 30
      : 0;
  const audienceNote = !icp
    ? "No active customer profile"
    : exclusion
      ? "Excluded · " + exclusion
      : gaps.length
        ? "Outside target or unknown · " + gaps.join(", ")
        : checks.length
          ? "All target criteria matched"
          : "No target restrictions";
  const confirmed =
    !!profile.availability.trim() &&
    normalize(profile.availability) !== "unconfirmed";
  const conflict =
    confirmed && lead.weeks > 0 && profile.capacity >= lead.weeks;
  const available =
    confirmed &&
    !conflict &&
    Number.isFinite(profile.capacity) &&
    profile.capacity >= 0;
  const sourcePoints = { Request: 60, Hiring: 15, Funding: 5, Launch: 10 }[
    lead.signal
  ];
  const buyer = !!lead.role && lead.role !== "Recruiter";
  const recency = lead.ageHours < 24 ? 10 : lead.ageHours <= 72 ? 5 : 0;
  const factors = [
    {
      label: "Business fit",
      parts: [
        ["Service offered", capable ? 30 : 0, 30],
        ["Verified example", proven ? 25 : 0, 25],
        [
          "Meets ₹" + threshold.toLocaleString("en-IN") + " minimum",
          budgetOK ? 15 : 0,
          15,
        ],
        [audienceNote, aligned, 30],
      ],
    },
    {
      label: "Buying intent",
      parts: [
        [lead.signal + " evidence", sourcePoints, 60],
        ["Budget disclosed", lead.amount ? 15 : 0, 15],
        ["Timing disclosed", lead.weeks ? 10 : 0, 10],
        ["Business contact identified", buyer ? 5 : 0, 5],
        ["Freshness · under 24 h / through 72 h", recency, 10],
      ],
    },
    {
      label: "Readiness",
      parts: [
        ["Known budget", lead.amount ? 20 : 0, 20],
        ["Known timing", lead.weeks ? 20 : 0, 20],
        ["Named business contact", buyer ? 15 : 0, 15],
        ["Requested service confirmed", explicit ? 15 : 0, 15],
        ["Agency availability", available ? 30 : 0, 30],
      ],
    },
  ] as const;
  const [score, intent, readiness] = factors.map((group) =>
    group.parts.reduce<number>((sum, part) => sum + part[1], 0),
  );
  const blocked =
    !icp ||
    !!exclusion ||
    !capable ||
    !proven ||
    (!budgetOK && lead.amount > 0);
  const fit = blocked
    ? "Poor fit"
    : score === 100 && explicit && lead.weeks > 0 && !conflict
      ? "Strong fit"
      : "Needs info";
  const unknowns = [
    !lead.amount ? "budget" : "",
    !lead.weeks ? "launch window" : "",
    !explicit ? "platform and external partner requirement" : "",
    !buyer ? "buyer contact" : "",
    !confirmed ? "agency availability" : "",
    conflict ? "flexibility on timing" : "",
  ].filter(Boolean);
  const reason = !icp
    ? "Choose a customer profile before drafting."
    : exclusion
      ? "Excluded by " + icp.name + " · " + exclusion
      : !capable
        ? "Outside your listed services."
        : !proven
          ? "No verified portfolio example for this service."
          : blocked
            ? "The stated budget starts below your minimum."
            : conflict
              ? "Your team cannot start before the requested deadline. Ask about flexibility."
              : !explicit
                ? "Confirm the platform and need for a partner before proposing work."
                : gaps.length
                  ? audienceNote
                  : !budgetOK
                    ? "Ask about budget before proposing work."
                    : "Confirm scope and timing before committing.";
  return {
    options,
    score,
    intent,
    readiness,
    fit,
    blocked,
    reason,
    factors,
    unknowns,
    conflict,
    explicit,
    audienceNote,
  };
}
