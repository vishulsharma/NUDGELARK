import Link from "next/link";
import {
  ArrowRight,
  ArrowDown,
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
            How it works
          </a>
          <Link href="/dashboard" className="lp-button lp-compact">
            Open dashboard <ArrowRight size={16} aria-hidden />
          </Link>
        </nav>
      </header>
      <main>
        <section className="lp-hero">
          <div className="lp-width">
            <div className="lp-copy">
              <h1>
                Your AI sales
                <br />
                <span>workforce.</span>
              </h1>
              <p>
                Find buyers who need your agency’s skills. Match their briefs to
                your portfolio and craft a pitch that speaks to their project.
              </p>
              <div className="lp-actions">
                <Link className="lp-button lp-primary" href="/dashboard">
                  Try the demo <ArrowRight size={19} aria-hidden />
                </Link>
                <a href="#workflow">
                  How it works <ArrowDown size={17} aria-hidden />
                </a>
              </div>
              <div className="lp-note">
                <ShieldCheck size={16} aria-hidden />
                Sample data only. No sign-up or live outreach.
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
          <h2 id="workflow-heading">From brief to pitch</h2>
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
        <span>This local demo uses preset suggestions. Nothing is sent.</span>
      </footer>
    </div>
  );
}
