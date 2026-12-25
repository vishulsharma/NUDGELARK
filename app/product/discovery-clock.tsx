"use client";

import { useEffect, useState } from "react";
import { scanDiscoveryIfDue } from "./discovery-actions";

export function DiscoveryClock({ revision, nextScanAt }: { revision: number; nextScanAt: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let stopped = false;
    let scanning = false;
    const scan = async () => {
      if (stopped || scanning || document.hidden || Date.now() < Date.parse(nextScanAt)) return;
      scanning = true;
      try {
        const ok = await scanDiscoveryIfDue();
        if (!stopped) setFailed(!ok);
      } catch {
        if (!stopped) setFailed(true);
      } finally {
        scanning = false;
      }
    };
    void scan();
    const interval = setInterval(() => void scan(), 60_000);
    document.addEventListener("visibilitychange", scan);
    return () => {
      stopped = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", scan);
    };
  }, [revision, nextScanAt]);
  return failed ? <p role="status">The offline scan could not finish. Keep the workspace open to retry.</p> : null;
}
