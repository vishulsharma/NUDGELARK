"use client";

import { useState, type ReactNode } from "react";

type Row = {
  id: string;
  company: string;
  domain: string;
  service: string;
  score: number | null;
  status: string;
  card: ReactNode;
};

// These controls only arrange the current authorized page. Keep customer
// search terms out of URLs, browser storage and server access logs.
export function LeadBrowser({ rows }: { rows: Row[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [sort, setSort] = useState("recent");
  const needle = query.trim().toLowerCase();
  const matches = rows.filter(row =>
    (!status || status === row.status) &&
    [row.company, row.domain, row.service].some(value => value.toLowerCase().includes(needle))
  );
  if (sort === "score") matches.sort((a, b) => (b.score ?? -1) - (a.score ?? -1));
  if (sort === "company") matches.sort((a, b) => a.company.localeCompare(b.company));
  return <>
    <div className="lead-browser" role="search" aria-label="Recent leads">
      <label>Search recent leads
        <input type="search" placeholder="Company, domain or service" maxLength={120}
          value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <label>Review filter
        <select value={status} onChange={event => setStatus(event.target.value)}>
          <option value="">All stages</option>
          <option value="new">New</option>
          <option value="reviewing">Reviewing</option>
          <option value="qualified">Qualified</option>
          <option value="archived">Archived</option>
        </select>
      </label>
      <label>Order leads
        <select value={sort} onChange={event => setSort(event.target.value)}>
          <option value="recent">Newest</option>
          <option value="company">Company A–Z</option>
          {rows.some(row => row.score !== null) && <option value="score">Highest score</option>}
        </select>
      </label>
    </div>
    <p aria-live="polite">{matches.length} of {rows.length} recent leads</p>
    {!matches.length && <button onClick={() => { setQuery(""); setStatus(""); }}>Clear lead filters</button>}
    <div className="product-leads">{matches.map(row => <article key={row.id} id={"discovery-lead-" + row.id}>{row.card}</article>)}</div>
  </>;
}
