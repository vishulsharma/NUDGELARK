// Explicit opt-in, fixture-only background rehearsal. Uses a dedicated
// ignored local PGlite database and never accepts a remote connection string.
import { PGlite } from '@electric-sql/pglite';
import { mkdir,open,readdir,readFile,writeFile,unlink,lstat } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { runMockDeliveryCycle,runMockDeliveryLoop } from '../server/offline-mail-worker.mjs';

const commands=['--init-demo','--once','--loop'];
const [command,...extra]=process.argv.slice(2);
if (!commands.includes(command) || extra.length)
  throw new Error('Choose --init-demo, --once, or --loop (offline fixtures only)');
const base=fileURLToPath(new URL('../.nudgelark/',import.meta.url));
const root=join(base,'mail-worker-demo');
const marker=join(root,'fixture.json');
const lockPath=join(root,'worker.lock');
const dataPath=join(root,'database');
const actor='73000000-0000-4000-8000-000000000001';
const migrationsDir=new URL('../supabase/migrations/',import.meta.url);
const migrations=[];
for(const name of (await readdir(migrationsDir)).filter(n=>n.endsWith('.sql')).sort()){
  migrations.push([name,await readFile(new URL(name,migrationsDir),'utf8')]);
}
const signature=createHash('sha256').update(JSON.stringify(migrations)).digest('hex');
await mkdir(base,{recursive:true,mode:0o700});
if (!(await lstat(base)).isDirectory()) throw new Error('Fixture base must be a local directory');
if(command==='--init-demo') await mkdir(root,{recursive:true,mode:0o700});
if (!(await lstat(root).catch(()=>null))?.isDirectory())
  throw new Error('Initialize the dedicated fixture first: node scripts/offline-mail-worker.mjs --init-demo');
let lock;
let db;
try {
  lock=await open(lockPath,'wx',0o600).catch(error=>{
    if(error.code==='EEXIST') throw new Error('Fixture already locked; confirm no worker is running before removing a stale worker.lock');
    throw error;
  });
  await lock.writeFile(String(process.pid));
  if(command==='--init-demo'){
    if((await readdir(root)).some(name=>name!=='worker.lock'))
      throw new Error('Fixture directory is not empty; refusing to overwrite or reuse data');
    db=new PGlite(dataPath);
    await db.exec(`create role authenticated nologin; create role anon nologin; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;`);
    for(const [,sql] of migrations) await db.exec(sql);
    await db.query('insert into auth.users values ($1)',[actor]);
    const as=(sql,args=[])=>db.transaction(async tx=>{
      await tx.exec('set local role authenticated');
      await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[actor]);
      return (await tx.query(sql,args)).rows[0];
    });
    const {id:workspace}=await as("select public.create_agency_workspace('Offline rehearsal') as id");
    await as("select public.configure_offline_mail_schedule($1,'UTC','00:00','24:00',10,false)",[workspace]);
    for(const fixture of ['demo-alpha','demo-bravo']){
      const email=`buyer@${fixture}.example.test`;
      const {id:lead}=await as(`insert into public.agency_leads
        (workspace_id,company,domain,service,contact_email,source_kind,source_reference,license_ref,provider_record_id,permission_expires_at)
        values($1,$2,$3,'Design',$4,'licensed_provider_mock','Synthetic rehearsal','Mock licence',$2,now()+interval '7 days')
        returning id`,[workspace,fixture,`${fixture}.example.test`,email]);
      await as("update public.agency_leads set verification_status='valid' where id=$1",[lead]);
      await as("select public.set_imported_lead_review($1,'qualified')",[lead]);
      const {id:version}=await as("select public.create_lead_draft($1,'email','standard') as id",[lead]);
      await as("select public.review_lead_draft($1,'approved')",[version]);
      const draft=await as('select recipient_email,subject,body from public.agency_current_drafts where id=$1',[version]);
      const {id:approval}=await as('select public.approve_offline_sequence_draft($1,$2,$3,$4,$5) as id',
        [version,'owner@studio.example.test',draft.recipient_email,draft.subject,draft.body]);
      await as('select public.schedule_offline_sequence_step($1,now())',[approval]);
    }
    await writeFile(marker,JSON.stringify({kind:'synthetic-mail-worker-v1',signature,actor,workspace}),{flag:'wx',mode:0o600});
    console.log('Created two synthetic approved steps in the offline rehearsal database.');
  } else {
    const markerStat=await lstat(marker).catch(()=>null);
    const dataStat=await lstat(dataPath).catch(()=>null);
    if(!markerStat?.isFile() || !dataStat?.isDirectory()) throw new Error('Offline fixture not initialized');
    const state=JSON.parse(await readFile(marker,'utf8'));
    if(state.kind!=='synthetic-mail-worker-v1'||state.signature!==signature||state.actor!==actor||
      !/^[0-9a-f-]{36}$/.test(state.workspace)) throw new Error('Offline fixture does not match this checkout; refusing to open');
    db=new PGlite(dataPath);
    const options={db,owner:actor,workspace:state.workspace,maxJobs:10};
    const log=summary=>console.log(JSON.stringify({mode:'offline-mock',...summary}));
    if(command==='--once') log(await runMockDeliveryCycle(options));
    else {
      const stop=new AbortController();
      const abort=()=>stop.abort();
      process.once('SIGINT',abort); process.once('SIGTERM',abort);
      try {
        console.log('Offline mock worker polling every 5 seconds; Ctrl+C stops it.');
        await runMockDeliveryLoop({...options,signal:stop.signal,onCycle:log,onError:message=>console.error(message)});
      } finally {
        process.off('SIGINT',abort); process.off('SIGTERM',abort);
      }
    }
  }
} finally {
  try { if(db) await db.close(); }
  finally { if(lock){await lock.close();await unlink(lockPath);} }
}
