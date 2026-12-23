export type TimelineEvent = {
  accountId: string;
  kind:
    | "Company"
    | "Contact"
    | "Deal"
    | "Meeting"
    | "Pitch"
    | "Reply"
    | "Campaign"
    | "Feedback"
    | "Signal";
  text: string;
  at: number;
};
export type ICP = {
  id: string;
  version: number;
  name: string;
  industries: string;
  locations: string;
  roles: string;
  minSize: number;
  maxSize: number;
  exclusions: string;
  services: string;
  minimum: number;
};
export const generalICP: ICP = {
  id: "general",
  version: 1,
  name: "General",
  industries: "",
  locations: "",
  roles: "",
  minSize: 1,
  maxSize: 10000,
  exclusions: "",
  services: "",
  minimum: 0,
};
export type Profile = {
  contextVersion?: number;
  name: string;
  services: string;
  location: string;
  target: string;
  minimum: number;
  availability: string;
  tone: string;
  capacity: number;
  strengths: string;
  icps: ICP[];
  activeICP: string;
};
export type Sample = {
  id?: string;
  version?: number;
  name: string;
  detail: string;
  industry?: string;
  outcome?: string;
  keywords?: string;
  service: string;
  verified: boolean;
};
export type Article = {
  title: string;
  body: string;
  verified: boolean;
  category: string;
  citation: string;
  version: number;
};
export type Fact = Article & { id: string; history: Article[] };
export type LeadState = {
  sourceId?: string;
  basis?: string;
  saved: boolean;
  decision: string;
  draft: string;
  sample: string;
  reason: string;
  tag?: string;
};
export type Customer = {
  company: string;
  name: string;
  project: string;
  amount: number;
  stage: number;
  optOut: boolean;
  industry: string;
};
export type Account = {
  id: string;
  company: string;
  industry: string;
  optOut: boolean;
  project?: string;
  amount?: number;
};
export type Contact = {
  id: string;
  accountId: string;
  name: string;
  role: string;
  optOut: boolean;
};
export type Deal = {
  id: string;
  accountId: string;
  project: string;
  amount: number;
  stage: number;
  probability: number;
  closeDate: string;
  lostReason: string;
};
export function forecast(deals: Deal[]) {
  return Math.round(
    deals
      .filter((d) => d.stage >= 0 && d.stage < 3)
      .reduce((n, d) => n + (d.amount * d.probability) / 100, 0),
  );
}
export type Meeting = {
  id: string;
  accountId: string;
  date: string;
  notes: string;
};
export type RequestItem = {
  requestId: string;
  sourceId: string;
  basis: string;
  references: string[];
  audience?: string[];
  parents: string[];
  kind: "Pitch" | "Reply" | "Campaign";
  id: number;
  company: string;
  body: string;
  sample: string;
  status: "Pending" | "Approved" | "Returned";
  version: number;
  reason: string;
};
export const profileSeed: Profile = {
  name: "Studio North",
  services: "Shopify, Webflow",
  location: "Pune, India",
  target: "Online retailers and design studios",
  minimum: 50000,
  availability: "Unconfirmed",
  tone: "Warm and concise",
  capacity: 0,
  strengths: "Mobile storefront design and portfolio sites",
  icps: [
    generalICP,
    {
      ...generalICP,
      id: "retail",
      name: "Shopify retailers",
      services: "Shopify",
      minimum: 75000,
      locations: "India, UAE",
    },
  ],
  activeICP: "General",
};
export const factsSeed: Fact[] = [
  {
    id: "estimate",
    category: "Pricing",
    citation: "Studio North · Estimation policy",
    version: 1,
    history: [],
    title: "Project estimates",
    body: "We confirm scope and availability before committing to a price or launch date.",
    verified: true,
  },
  {
    id: "calls",
    category: "Process",
    citation: "Studio North · Calls handbook",
    version: 1,
    history: [],
    title: "Discovery calls",
    body: "We offer a short introductory call to discuss goals and constraints.",
    verified: true,
  },
];
export const customerSeed: Customer[] = [
  {
    company: "Aster House",
    name: "Nina Rao",
    industry: "Retail",
    project: "Shopify migration",
    amount: 360000,
    stage: 1,
    optOut: false,
  },
  {
    company: "Fieldnote",
    name: "Arjun Iyer",
    industry: "Design",
    project: "Webflow portfolio",
    amount: 240000,
    stage: 0,
    optOut: false,
  },
  {
    company: "Studio Kora",
    name: "Asha Sen",
    industry: "Design",
    project: "Storefront redesign",
    amount: 240000,
    stage: 2,
    optOut: false,
  },
  {
    company: "Cove Supply",
    name: "Maya Shah",
    industry: "Retail",
    project: "Wholesale site",
    amount: 0,
    stage: -1,
    optOut: true,
  },
];
export const conversations = [
  {
    company: "Aster House",
    name: "Nina Rao",
    time: "12 min ago",
    message: "Could you share a Shopify example?",
    draft:
      "Hi Nina, we built a mobile-first Shopify storefront for Onda Coffee. Would it help to walk through the mobile shopping experience?",
  },
  {
    company: "Fieldnote",
    name: "Arjun Iyer",
    time: "1 hr ago",
    message: "Can we meet next week?",
    draft:
      "Hi Arjun, which days next week would suit you? I’ll check our calendar before confirming a time.",
  },
  {
    company: "Cove Supply",
    name: "Maya Shah",
    time: "3 hrs ago",
    message: "Please remove us from your list.",
    draft: null,
  },
];
