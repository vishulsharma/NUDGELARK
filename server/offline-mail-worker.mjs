// Local PGlite rehearsal only. No HTTP, SMTP, mailbox credentials, or
// production identity. Each stage commits independently so a crashed worker
// can resume from the durable lease and mock provider receipt.
import { setTimeout as sleep } from 'node:timers/promises';

async function executor(db, owner, sql, args) {
  return db.transaction(async tx => {
    // Synthetic Auth fixture; never use this identity mechanism in hosted code.
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[owner]);
    return (await tx.query(sql,args)).rows;
  });
}

export async function runMockDeliveryCycle({
  db, owner, workspace, maxJobs=10, faultFor=()=> 'accept',
  lookupAvailable=true, testClock=null, admit=true,
}) {
  if (!Number.isInteger(maxJobs) || maxJobs<1 || maxJobs>100)
    throw new Error('Mock cycle must be bounded to 1–100 jobs');
  const execute = (sql,args) => executor(db,owner,sql,args);
  // A private test clock is used only by the local harness. CLI uses null.
  const time = () => testClock?.() ?? null;
  const summary = { admitted:0, reconciled:0, claimed:0, mockConfirmed:0, uncertain:0, retryWaiting:0, failed:0, cancelled:0 };
  if (admit)
    summary.admitted = (await execute('select nudge_private.run_offline_sequence_at($1,$2) as n',
      [workspace,time()]))[0].n;
  summary.reconciled = (await execute('select nudge_private.reconcile_mock_deliveries($1,$2,$3) as n',
    [workspace,lookupAvailable,time()]))[0].n;
  for (let i=0;i<maxJobs;i++) {
    const [claim] = await execute('select * from nudge_private.claim_mock_delivery($1,$2)',[workspace,time()]);
    if (!claim) break;
    summary.claimed++;
    // Separate commits: failure after submit but before finish leaves a lease
    // and a provider receipt. The next cycle reconciles; never retries blindly.
    await execute('select nudge_private.submit_mock_delivery($1,$2,$3,$4,$5) as outcome',
      [workspace,claim.step_id,claim.lease_token,faultFor(claim),time()]);
    const [{state}] = await execute('select nudge_private.finish_mock_delivery($1,$2,$3,$4) as state',
      [workspace,claim.step_id,claim.lease_token,time()]);
    if (state==='mock_confirmed') summary.mockConfirmed++;
    else if (state==='uncertain') summary.uncertain++;
    else if (state==='retry_wait') summary.retryWaiting++;
    else if (state==='failed') summary.failed++;
    else if (state==='cancelled') summary.cancelled++;
  }
  return summary;
}

// Poll sequentially, never overlap cycles. Abort stops after an in-flight
// transaction and sleep. Unexpected failure leaves the lease intact.
export async function runMockDeliveryLoop({
  signal, intervalMs=5000, onCycle=()=>{}, onError=()=>{}, ...options
}) {
  if (!Number.isInteger(intervalMs) || intervalMs<1000 || intervalMs>60000)
    throw new Error('Polling interval must be 1–60 seconds');
  while (!signal?.aborted) {
    try { onCycle(await runMockDeliveryCycle(options)); }
    catch { onError('Offline worker cycle failed; leased work remains recoverable'); }
    if (signal?.aborted) break;
    try { await sleep(intervalMs,undefined,{signal}); }
    catch (error) { if (error.name!=='AbortError') throw error; }
  }
}
