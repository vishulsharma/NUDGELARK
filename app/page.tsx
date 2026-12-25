import Link from "next/link";
import {
  ArrowRight,
  FilePenLine,
  ScanSearch,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Brand } from "./brand";
import { Lark } from "./art";
import "./landing.css";

const steps = [
  {
    icon: ScanSearch,
    title: "Discover leads",
    text: "Compare what buyers need, how much they can spend and when they want to launch.",
  },
  {
    icon: Sparkles,
    title: "Check the fit",
    text: "See which portfolio projects match the brief and what to ask before you commit.",
  },
  {
    icon: FilePenLine,
    title: "Review your pitch",
    text: "Pick a work sample, refine the draft and decide whether to approve it or pass.",
  },
];

export default function Home() {
  return (
    <div className="landing">
      <header>
        <nav className="lp-width" aria-label="Main">
          <Link href="/" aria-label="Nudgelark home">
            <Brand />
          </Link>
          <a href="#workflow" className="lp-guide">
            Explore demo workflow
          </a>
          <Link href="/product" className="lp-button lp-compact">
            Pilot workspace <ArrowRight size={16} aria-hidden />
          </Link>
        </nav>
      </header>
      <main>
        <section className="lp-hero">
          <div className="lp-width">
            <div className="lp-copy">
              <h1>
                Review project
                <br />
                <span>opportunities.</span>
              </h1>
              <p>
                Record permitted project briefs and rate their relevance with
                your agency in a private workspace. The separate demo explores
                matching and pitch ideas using sample data.
              </p>
              <div className="lp-actions">
                <Link className="lp-button lp-primary" href="/product">
                  Open private pilot workspace <ArrowRight size={19} aria-hidden />
                </Link>
                <Link href="/dashboard">Explore the demo</Link>
              </div>
              <div className="lp-note">
                <ShieldCheck size={16} aria-hidden />
                Workspace uses email sign-in. The demo uses sample data and sends nothing.
              </div>
            </div>
            <Lark />
          </div>
        </section>
        <section
          className="lp-width lp-workflow"
          id="workflow"
          aria-labelledby="workflow-heading"
        >
          <h2 id="workflow-heading">Explore the demo workflow</h2>
          <ol>
            {steps.map(({ icon: Icon, title, text }, i) => (
              <li key={title}>
                <div className="lp-step">
                  <Icon size={23} aria-hidden />
                  <span>0{i + 1}</span>
                </div>
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <footer className="lp-width">
        <Brand />
        <span>The workspace saves your entries. The demo uses sample data. No outreach is sent.</span>
      </footer>
    </div>
  );
}
