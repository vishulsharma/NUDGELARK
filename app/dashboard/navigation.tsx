import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import {
  LayoutDashboard,
  Radar,
  Radio,
  Bot,
  Megaphone,
  Inbox,
  Users,
  Building2,
  Handshake,
  CalendarDays,
  ChartNoAxesCombined,
  Brain,
  BriefcaseBusiness,
  BookOpen,
  ClipboardCheck,
  Blocks,
  Settings,
  X,
  Search,
  ChevronDown,
  PanelLeft,
  Menu,
  RotateCcw,
  FlaskConical,
  Bell,
  ArrowUpRight,
} from "lucide-react";
import { Brand } from "../brand";

export const tabs = [
  [
    "Overview",
    LayoutDashboard,
    "Explore current matches and the next leads to review.",
  ],
  [
    "Discover Leads",
    Radar,
    "Match fictional requests to verified work and prepare a pitch.",
  ],
  [
    "Buying Signals",
    Radio,
    "Monitor fictional requests, hiring, launches and funding.",
  ],
  [
    "AI Agents",
    Bot,
    "Explore eight roles with local simulations. No live model or tools.",
  ],
  [
    "Campaigns",
    Megaphone,
    "Build a sequence from an approved pitch and review sample history.",
  ],
  [
    "Unified Inbox",
    Inbox,
    "Review fictional replies. Follow-ups stop when a customer responds.",
  ],
  ["Contacts", Users, "Browse people and review their company history."],
  ["Companies", Building2, "Explore accounts and their associated contacts."],
  ["Deals", Handshake, "Manage your simulated sales pipeline."],
  [
    "Meetings",
    CalendarDays,
    "Plan sample meetings without sending invitations.",
  ],
  [
    "Analytics",
    ChartNoAxesCombined,
    "Compare your current session with fictional campaign history.",
  ],
  [
    "Business Brain",
    Brain,
    "Set the agency profile used for matching and drafts.",
  ],
  [
    "Portfolio",
    BriefcaseBusiness,
    "Choose which work samples can support a pitch.",
  ],
  ["Knowledge Base", BookOpen, "Manage reference answers for your agency."],
  [
    "Approval Center",
    ClipboardCheck,
    "Review the exact draft. Every decision stays local and nothing is sent.",
  ],
  [
    "Integrations",
    Blocks,
    "Preview permissions. All services are disconnected.",
  ],
  [
    "Settings",
    Settings,
    "Manage local simulation limits and review recent activity.",
  ],
] as const;
const groups = [
  ["Workspace", 0, 6],
  ["Sales", 6, 11],
  ["Intelligence", 11, 14],
  ["Management", 14, 17],
] as const;
export type Result = { label: string; detail: string; action: () => void };
export function Navigation({
  tab,
  go,
  name,
  counts,
  spent,
  limit,
  compact,
  toggle,
  notify,
  hasTasks,
  confirm,
  results,
}: {
  tab: number;
  go: (i: number) => void;
  name: string;
  counts: Record<number, number>;
  spent: number;
  limit: number;
  compact: boolean;
  toggle: () => void;
  notify: () => void;
  hasTasks: boolean;
  confirm: () => void;
  results: Result[];
}) {
  const [fold, foldGroup] = useState<number[]>([]);
  const drawer = useRef<HTMLDialogElement>(null),
    finder = useRef<HTMLDialogElement>(null),
    input = useRef<HTMLInputElement>(null);
  const [query, search] = useState("");
  function find() {
    drawer.current?.close();
    search("");
    finder.current?.showModal();
    input.current?.focus();
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        if (document.querySelector("dialog[open]") && !drawer.current?.open)
          return;
        e.preventDefault();
        find();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const matches = results
    .filter((r) =>
      (r.label + " " + r.detail)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
    )
    .slice(0, 24);
  function visit(i: number) {
    drawer.current?.close();
    go(i);
  }
  function side(mobile = false) {
    return (
      <div className="side-inner">
        <div className="side-head">
          <Link href="/">
            <Brand />
          </Link>
          {mobile && (
            <button
              aria-label="Close menu"
              onClick={() => drawer.current?.close()}
            >
              <X />
            </button>
          )}
        </div>
        <button className="agency" onClick={() => visit(11)}>
          <span className="agency-icon">
            <Building2 size={17} />
          </span>
          <span>
            {name}
            <small>Agency workspace</small>
          </span>
          <ChevronDown size={15} />
        </button>
        <nav aria-label="Dashboard">
          {groups.map(([group, start, end]) => (
            <div key={group}>
              <button
                className="group-toggle"
                aria-expanded={!fold.includes(start)}
                onClick={() =>
                  foldGroup(
                    fold.includes(start)
                      ? fold.filter((n) => n !== start)
                      : [...fold, start],
                  )
                }
              >
                {group}
                <ChevronDown size={13} />
              </button>
              {!fold.includes(start) &&
                tabs.slice(start, end).map(([label, Icon], offset) => {
                  const i = start + offset;
                  return (
                    <button
                      className="destination"
                      key={label}
                      aria-current={tab === i ? "page" : undefined}
                      onClick={() => visit(i)}
                    >
                      <Icon size={17} strokeWidth={1.8} />
                      {label}
                      {counts[i] > 0 && (
                        <span aria-hidden="true">{counts[i]}</span>
                      )}
                    </button>
                  );
                })}
            </div>
          ))}
        </nav>
        <button className="meter" onClick={() => visit(16)}>
          <span>
            AI usage · demo{" "}
            <b>
              {spent}/{limit}
            </b>
          </span>
          <progress max={limit} value={Math.min(spent, limit)} />
        </button>
        <Link className="home-return" prefetch={false} href="/workspace">
          Secure workspace <ArrowUpRight size={15} />
        </Link>
        <Link className="home-return" href="/">
          Back to website <ArrowUpRight size={15} />
        </Link>
      </div>
    );
  }
  return (
    <>
      <aside className="desk-side">{side()}</aside>
      <dialog ref={drawer} className="mobile-side" aria-label="Navigation menu">
        {side(true)}
      </dialog>
      <header className="top">
        <button
          className="mobile-open"
          aria-label="Open menu"
          onClick={() => drawer.current?.showModal()}
        >
          <Menu size={20} />
        </button>
        <button
          className="collapse-side"
          aria-label="Toggle sidebar"
          aria-expanded={!compact}
          onClick={toggle}
        >
          <PanelLeft size={18} />
        </button>
        <button
          aria-label="Search workspace"
          className="global-find"
          onClick={find}
        >
          <Search size={17} />
          <span>Search workspace</span>
          <kbd>Ctrl K</kbd>
        </button>
        <span className="local">
          <FlaskConical size={14} /> Local demo
        </span>
        <button
          aria-label="Open notifications"
          className="alerts"
          onClick={notify}
        >
          <Bell size={18} />
          {hasTasks && <i />}
        </button>
        <button className="reset" aria-label="Reset" onClick={confirm}>
          <RotateCcw size={15} />
          <span>Reset</span>
        </button>
        <button
          className="avatar"
          aria-label="Agency settings"
          onClick={() => go(16)}
        >
          {name
            .split(/\s+/)
            .map((w) => w[0])
            .join("")
            .slice(0, 2)
            .toUpperCase()}
        </button>
      </header>
      <dialog className="finder" ref={finder} aria-label="Search workspace">
        <div>
          <Search size={18} />
          <input
            type="search"
            aria-label="Find a module or record"
            placeholder="Search modules, leads, contacts and more"
            ref={input}
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && matches.length) {
                finder.current?.close();
                matches[0].action();
              }
            }}
          />
          <button
            aria-label="Close search"
            onClick={() => finder.current?.close()}
          >
            <X size={18} />
          </button>
        </div>
        {matches.map((r, i) => (
          <button
            key={i}
            onClick={() => {
              finder.current?.close();
              r.action();
            }}
          >
            {r.label}
            <small>{r.detail}</small>
          </button>
        ))}
        {!matches.length && (
          <p className="p-5">No results. Try another name.</p>
        )}
      </dialog>
    </>
  );
}
