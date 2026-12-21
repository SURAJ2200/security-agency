/**
 * SentriCore targeted runtime reset, reviewed against c8bd7ce (2026-12-21).
 * Install ONLY at apps/api/src/db/reset-sentricore-test-operations.ts.
 * Default: read-only dry run. Apply: exact fresh plan hash, paused writers,
 * single transaction, guarded deletes, private recovery snapshot.
 * Never deletes clients/employees/users/contracts, financial or audit records.
 */
import { pool } from "./index.js";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ORG = "org_491d428266cd1bae";
const BRANCH = "br_223c4ebc424990f4";
const series = (prefix: string, n: number) => Array.from({length:n}, (_,i)=>prefix+(i+1));
const CLIENTS = series("cli_e2e_",5), SITES = series("site_e2e_",5), CONTRACTS = series("ctr_e2e_",5);
const SUPS = series("emp_e2e_sup_",5), GUARDS = series("emp_e2e_guard_",25), EMPS = [...SUPS,...GUARDS];
const USERS = [...CLIENTS,...EMPS].map(x=>"usr_"+x);
const allowedArgs = process.argv.slice(2);
const apply = allowedArgs.includes("--apply");
const confirmation = allowedArgs.find(s=>s.startsWith("--confirm="))?.slice(10);
const quote = (s:string) => '"' + s.replaceAll('"','""') + '"';
const tableName = (s:string) => "public."+quote(s);
type Row = Record<string,any>;
type Plan = Record<string,Row[]>;
const invariant = (x:unknown, msg:string) => { if(!x) throw new Error(msg); };
const has = (list:string[],v:unknown) => typeof v === "string" && list.includes(v);
const optional = (list:string[],v:unknown) => v == null || v === "" || has(list,v);
const ids = (rows:Row[]) => rows.map(r=>String(r.id));
const hash = (data:unknown)=>createHash("sha256").update(JSON.stringify(data)).digest("hex");
const count = (r:Row[], label:string, n:number) => invariant(r.length===n,label+": expected "+n+", found "+r.length);

async function main(){
  invariant(process.env.NODE_ENV==="production","Set NODE_ENV=production explicitly");
  invariant(allowedArgs.every(x=>x==="--apply" || /^--confirm=[a-f0-9]{64}$/.test(x)),"Unknown argument. Dry run takes no arguments.");
  invariant(apply ? !!confirmation && /^[a-f0-9]{64}$/.test(confirmation) : !confirmation,"Apply requires --confirm=<fresh dry-run hash>");
  const cn=await pool.connect();
  let inTx=false, committed=false, commitStarted=false;
  try{
    await cn.query(apply ? "BEGIN ISOLATION LEVEL SERIALIZABLE" : "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    inTx=true;
    await cn.query("SET LOCAL lock_timeout = '5s'");
    await cn.query("SET LOCAL statement_timeout = '60s'");
    await cn.query("SET LOCAL idle_in_transaction_session_timeout = '120s'");
    await cn.query("SET LOCAL search_path = public, pg_catalog");
    async function query(sql:string,args:unknown[]=[]):Promise<Row[]> { return (await cn.query(sql,args)).rows; }
    const identity=(await query("SELECT current_database() AS name"))[0];
    invariant(identity.name==="postgres","Unexpected DB name; expected previously confirmed postgres");
    const tables=(await query(`SELECT c.relname AS name FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      WHERE n.nspname='public' AND c.relkind IN ('r','p') ORDER BY c.relname`)).map(x=>String(x.name));
    const required=["organizations","branches","clients","client_sites","contracts","employees","users","deployments","shifts","attendance",
      "daily_timesheets","monthly_attendance_summaries","timesheet_recalc_queue","attendance_corrections","attendance_manual_requests",
      "attendance_verifications","employee_attendance_sync","supervisor_site_assignments","operational_idempotency","payslips","salary_payments",
      "salary_adjustments","payroll_runs","attendance_periods","automation_settings","cron_job_runs","cron_locks","leave_requests","overtime_requests",
      "deployment_plans","deployment_change_requests","shift_change_requests","replacement_requests","client_attendance_disputes",
      "client_workforce_feedback","patrol_flag_exceptions","shift_templates","invoices"];
    invariant(required.every(t=>tables.includes(t)),"Required tables missing; apply latest reviewed migrations first or request schema review");
    // All data writers must be paused. In apply mode lock known affected/shared tables.
    // New foreign-key/semantic dependencies are also checked; unknown dependents block cleanup.
    if(apply){
      await cn.query("SELECT pg_advisory_xact_lock(hashtext('sentricore-test-runtime-reset-v1'))");
      await cn.query("LOCK TABLE "+required.slice().sort().map(tableName).join(", ")+" IN SHARE ROW EXCLUSIVE MODE");
    }
    const select = (table:string,where:string,args:unknown[]=[]) => query("SELECT * FROM "+tableName(table)+" WHERE "+where+" ORDER BY id",args);
    const getBy = (table:string,key:string,list:string[])=>select(table,quote(key)+" = ANY($1::text[])",[list]);
    count(await getBy("organizations","id",[ORG]),"Organization",1);
    count(await select("branches","id=$1 AND organization_id=$2",[BRANCH,ORG]),"Branch",1);
    const masters = {
      clients:await getBy("clients","id",CLIENTS),sites:await getBy("client_sites","id",SITES),
      contracts:await getBy("contracts","id",CONTRACTS),employees:await getBy("employees","id",EMPS),
      users:await getBy("users","id",USERS)
    };
    count(masters.clients,"Seeded clients",5); count(masters.sites,"Seeded sites",5); count(masters.contracts,"Seeded contracts",5);
    count(masters.employees,"Seeded employees",30); count(masters.users,"Seeded accounts",35);
    for(const r of masters.clients) invariant(r.organization_id===ORG && r.data_scope==="test" && Number(r.is_demo)===1 && r.status==="active","Client is not confirmed active test master: "+r.id);
    for(const r of masters.sites) invariant(r.client_id===CLIENTS[SITES.indexOf(r.id)] && r.data_scope==="test" && r.branch_id===BRANCH,"Site identity mismatch: "+r.id);
    for(const r of masters.contracts) invariant(r.client_id===CLIENTS[CONTRACTS.indexOf(r.id)] && r.data_scope==="test" && ["active","approved"].includes(r.status),"Contract identity mismatch: "+r.id);
    for(const r of masters.employees) invariant(r.organization_id===ORG && r.branch_id===BRANCH && r.data_scope==="test" && r.user_id==="usr_"+r.id && r.status==="active","Employee identity mismatch: "+r.id);
    for(const r of masters.users){
      const masterId=String(r.id).slice(4);
      invariant(r.organization_id===ORG && r.branch_id===BRANCH && Number(r.is_demo)===1 && Number(r.is_active)===1 && String(r.email).endsWith("@example.invalid") &&
       (has(EMPS,masterId)?r.employee_id===masterId:r.client_id===masterId),"Account identity mismatch: "+r.id);
    }
    const settings=await select("automation_settings","organization_id=$1",[ORG]);
    invariant(settings.every(r=>!Number(r.automation_enabled)&&!Number(r.auto_finalization_enabled)&&!Number(r.auto_payroll_enabled)),"Disable automation, auto-finalization and auto-payroll before reset.");
    invariant(!(await select("cron_job_runs","organization_id=$1 AND status='running'",[ORG])).length,"Cron run is marked running; review before reset.");
    const activeLocks=await query("SELECT count(*)::int AS n FROM public.cron_locks WHERE expires_at::timestamptz > now()");
    invariant(Number(activeLocks[0].n)===0,"Active cron lock exists; pause workers and wait.");
    // Refuse financial/leave/other complex workflow cleanup rather than deleting mixed or paid records.
    for(const t of ["payslips","salary_payments","salary_adjustments","leave_requests"]){
      const rows=await getBy(t,"employee_id",EMPS);
      invariant(!rows.length,t+" has "+rows.length+" target rows. Separate reviewed financial/leave reset required.");
    }
    invariant(!(await getBy("invoices","client_id",CLIENTS)).length,"Seeded client invoices exist. Separate finance review required.");
    const p:Plan={};
    function add(t:string,r:Row[]){p[t]=r; return r;}
    function check(t:string,fn:(r:Row)=>boolean){invariant(p[t].every(fn),"Unexpected or mixed ownership in "+t+"; no deletions.");}
    add("deployments",await select("deployments","employee_id=ANY($1::text[]) OR supervisor_id=ANY($1::text[]) OR site_id=ANY($2::text[]) OR client_id=ANY($3::text[]) OR contract_id=ANY($4::text[])",[EMPS,SITES,CLIENTS,CONTRACTS]));
    check("deployments",r=>has(EMPS,r.employee_id)&&has(SITES,r.site_id)&&r.client_id===CLIENTS[SITES.indexOf(r.site_id)]&&r.contract_id===CONTRACTS[SITES.indexOf(r.site_id)]&&optional(SUPS,r.supervisor_id)&&(!r.organization_id||r.organization_id===ORG)&&r.data_scope==="test");
    const dep=ids(p.deployments);
    add("shifts",await select("shifts","employee_id=ANY($1::text[]) OR site_id=ANY($2::text[]) OR deployment_id=ANY($3::text[]) OR supervisor_id=ANY($4::text[])",[EMPS,SITES,dep,SUPS]));
    check("shifts",r=>has(dep,r.deployment_id)&&has(SITES,r.site_id)&&optional(EMPS,r.employee_id)&&optional(SUPS,r.supervisor_id)&&r.data_scope==="test"&&p.deployments.some(d=>d.id===r.deployment_id&&d.site_id===r.site_id&&(!r.employee_id||d.employee_id===r.employee_id)));
    const shift=ids(p.shifts);
    add("attendance",await select("attendance","employee_id=ANY($1::text[]) OR site_id=ANY($2::text[]) OR shift_id=ANY($3::text[]) OR deployment_id=ANY($4::text[])",[EMPS,SITES,shift,dep]));
    // Known online bug mislabeled punches as production. Exact demo identities + site + links, not scope alone.
    check("attendance",r=>has(EMPS,r.employee_id)&&has(SITES,r.site_id)&&optional(shift,r.shift_id)&&optional(dep,r.deployment_id)&&optional(CLIENTS,r.client_id)&&optional(SUPS,r.supervisor_id)&&["test","production"].includes(r.data_scope));
    const att=ids(p.attendance);
    check("attendance",r=>optional(att,r.check_in_id)&&optional(att,r.check_out_id)&&(!r.shift_id||p.shifts.some(s=>s.id===r.shift_id&&s.site_id===r.site_id&&s.employee_id===r.employee_id))&&(!r.deployment_id||p.deployments.some(d=>d.id===r.deployment_id&&d.site_id===r.site_id&&d.employee_id===r.employee_id)));
    add("daily_timesheets",await select("daily_timesheets","employee_id=ANY($1::text[]) OR site_id=ANY($2::text[]) OR shift_id=ANY($3::text[]) OR deployment_id=ANY($4::text[])",[EMPS,SITES,shift,dep]));
    check("daily_timesheets",r=>has(EMPS,r.employee_id)&&r.organization_id===ORG&&optional([BRANCH],r.branch_id)&&optional(SITES,r.site_id)&&optional(CLIENTS,r.client_id)&&optional(SUPS,r.supervisor_id)&&optional(shift,r.shift_id)&&optional(dep,r.deployment_id)&&r.data_scope==="test"&&!Number(r.is_finalized));
    add("monthly_attendance_summaries",await getBy("monthly_attendance_summaries","employee_id",EMPS));
    check("monthly_attendance_summaries",r=>r.organization_id===ORG&&optional([BRANCH],r.branch_id)&&r.data_scope==="test"&&!Number(r.is_finalized));
    add("timesheet_recalc_queue",await select("timesheet_recalc_queue","employee_id=ANY($1::text[]) OR shift_id=ANY($2::text[]) OR source_entity_id=ANY($3::text[])",[EMPS,shift,att]));
    check("timesheet_recalc_queue",r=>has(EMPS,r.employee_id)&&r.organization_id===ORG&&optional([BRANCH],r.branch_id)&&optional(shift,r.shift_id)&&r.data_scope==="test"&&!["processing","running"].includes(r.status));
    add("attendance_corrections",await select("attendance_corrections","employee_id=ANY($1::text[]) OR attendance_id=ANY($2::text[]) OR shift_id=ANY($3::text[])",[EMPS,att,shift]));
    check("attendance_corrections",r=>has(EMPS,r.employee_id)&&optional(att,r.attendance_id)&&optional(shift,r.shift_id)&&!r.supplementary_adjustment_id);
    add("attendance_manual_requests",await select("attendance_manual_requests","employee_id=ANY($1::text[]) OR site_id=ANY($2::text[]) OR attendance_id=ANY($3::text[]) OR check_in_id=ANY($3::text[]) OR shift_id=ANY($4::text[]) OR deployment_id=ANY($5::text[])",[EMPS,SITES,att,shift,dep]));
    check("attendance_manual_requests",r=>has(EMPS,r.employee_id)&&has(SITES,r.site_id)&&optional(att,r.attendance_id)&&optional(att,r.check_in_id)&&optional(shift,r.shift_id)&&optional(dep,r.deployment_id));
    add("attendance_verifications",await getBy("attendance_verifications","attendance_id",att));
    check("attendance_verifications",r=>has(SITES,r.site_id));
    add("employee_attendance_sync",await select("employee_attendance_sync","employee_id=ANY($1::text[]) OR site_id=ANY($2::text[]) OR attendance_id=ANY($3::text[])",[EMPS,SITES,att]));
    check("employee_attendance_sync",r=>has(EMPS,r.employee_id)&&has(SITES,r.site_id)&&optional(att,r.attendance_id));
    add("overtime_requests",await select("overtime_requests","employee_id=ANY($1::text[]) OR shift_id=ANY($2::text[]) OR site_id=ANY($3::text[])",[EMPS,shift,SITES]));
    check("overtime_requests",r=>has(EMPS,r.employee_id)&&optional(SITES,r.site_id)&&optional(shift,r.shift_id));
    add("shift_change_requests",await getBy("shift_change_requests","shift_id",shift));
    check("shift_change_requests",r=>optional(EMPS,r.new_employee_id));
    add("client_attendance_disputes",await getBy("client_attendance_disputes","attendance_id",att));
    check("client_attendance_disputes",r=>has(EMPS,r.employee_id)&&has(CLIENTS,r.client_id)&&has(SITES,r.site_id));
    add("client_workforce_feedback",await getBy("client_workforce_feedback","deployment_id",dep));
    check("client_workforce_feedback",r=>has(EMPS,r.employee_id)&&has(CLIENTS,r.client_id)&&optional(SITES,r.site_id));
    add("patrol_flag_exceptions",await getBy("patrol_flag_exceptions","shift_id",shift));
    check("patrol_flag_exceptions",r=>optional(EMPS,r.employee_id)&&has(SITES,r.site_id));
    add("replacement_requests",await getBy("replacement_requests","shift_id",shift));
    check("replacement_requests",r=>has(SITES,r.site_id)&&optional(EMPS,r.suggested_employee_id)&&optional(EMPS,r.assigned_employee_id)&&!r.leave_request_id);
    add("supervisor_site_assignments",await select("supervisor_site_assignments","supervisor_employee_id=ANY($1::text[]) OR site_id=ANY($2::text[])",[SUPS,SITES]));
    check("supervisor_site_assignments",r=>has(SUPS,r.supervisor_employee_id)&&has(SITES,r.site_id));
    add("deployment_plans",await select("deployment_plans","contract_id=ANY($1::text[]) OR client_id=ANY($2::text[]) OR site_id=ANY($3::text[]) OR supervisor_id=ANY($4::text[])",[CONTRACTS,CLIENTS,SITES,SUPS]));
    check("deployment_plans",r=>has(CONTRACTS,r.contract_id)&&has(CLIENTS,r.client_id)&&has(SITES,r.site_id)&&optional(SUPS,r.supervisor_id)&&r.client_id===CLIENTS[SITES.indexOf(r.site_id)]&&r.contract_id===CONTRACTS[SITES.indexOf(r.site_id)]);
    add("deployment_change_requests",await getBy("deployment_change_requests","deployment_plan_id",ids(p.deployment_plans)));
    add("shift_templates",await getBy("shift_templates","site_id",SITES)); // shared/global templates (site_id NULL) retained
    // Clear replay cache only when every returned deployment and shift is in this reset.
    const idempotent=await select("operational_idempotency","scope IN ('manpower_assignment','bulk_shift_assignment','supervisor_bulk_shifts')");
    add("operational_idempotency",idempotent.filter(r=>{
      let response:any;try{response=JSON.parse(r.response_json);}catch{return false;}
      const ds=Array.isArray(response.ids)?response.ids:[], ss=Array.isArray(response.shiftIds)?response.shiftIds:[];
      if(!ds.some((x:any)=>has(dep,x))&&!ss.some((x:any)=>has(shift,x)))return false;
      invariant(ds.every((x:any)=>has(dep,x))&&ss.every((x:any)=>has(shift,x)),"Mixed replay cache entry "+r.id);
      return true;
    }));
    const periods=[...new Set(["attendance","daily_timesheets","monthly_attendance_summaries","timesheet_recalc_queue"].flatMap(t=>p[t].map(r=>String(r.period_month||r.duty_date||r.recorded_at||"").slice(0,7))).filter(x=>/^\d{4}-\d{2}$/.test(x)))];
    invariant(!(await select("payroll_runs","organization_id=$1 AND data_scope='test' AND period_month=ANY($2::text[])",[ORG,periods])).length,"Test payroll exists for affected month; separate financial reset required.");
    invariant(!(await select("attendance_periods","(organization_id=$1 OR branch_id=$2) AND period_month=ANY($3::text[]) AND status NOT IN ('open','reopened')",[ORG,BRANCH,periods])).length,"A relevant attendance period is not open/reopened; review lock before reset.");
    // Prevent foreign-key cascades and dangling links in newly added tables.
    // Query every inbound FK for selected parent rows. Unknown selected dependencies fail closed.
    const edges=new Map<string,Set<string>>();
    for(const parent of Object.keys(p)){
      const parentIds=ids(p[parent]); if(!parentIds.length)continue;
      const refs=await query(`SELECT ns.nspname AS schema_name, cl.relname AS child, a.attname AS col,
          pa.attname AS parent_col, cardinality(c.conkey) AS key_count
        FROM pg_constraint c JOIN pg_class cl ON cl.oid=c.conrelid JOIN pg_namespace ns ON ns.oid=cl.relnamespace
        JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
        JOIN pg_attribute pa ON pa.attrelid=c.confrelid AND pa.attnum=c.confkey[1]
        WHERE c.contype='f' AND c.confrelid=$1::regclass`,["public."+parent]);
      for(const ref of refs){
        invariant(Number(ref.key_count)===1&&ref.parent_col==="id","Composite/non-id FK requires review for "+parent);
        const child=String(ref.child), schema=String(ref.schema_name);
        const planned=schema==="public"&&Object.hasOwn(p,child);
        const childName=quote(schema)+"."+quote(child);
        const sql="SELECT count(*)::int AS n FROM "+childName+" WHERE "+quote(ref.col)+"=ANY($1::text[])"+(planned?" AND NOT(id=ANY($2::text[]))":"");
        const result=await query(sql,planned?[parentIds,ids(p[child])]:[parentIds]);
        invariant(Number(result[0].n)===0,"Unplanned dependent rows in "+schema+"."+child+" referencing "+parent+": "+result[0].n);
        if(planned&&child!==parent&&p[child].length){if(!edges.has(parent))edges.set(parent,new Set());edges.get(parent)!.add(child);}
      }
    }
    const semantic:Record<string,string[]>= {deployment_id:dep,replaced_by_deployment_id:dep,shift_id:shift,attendance_id:att,check_in_id:att,check_out_id:att,source_entity_id:[...att,...shift,...dep]};
    const cols=await query(`SELECT c.table_name,c.column_name FROM information_schema.columns c
      JOIN information_schema.tables t USING(table_catalog,table_schema,table_name)
      WHERE c.table_schema='public' AND t.table_type='BASE TABLE' AND c.column_name=ANY($1::text[])`,[Object.keys(semantic)]);
    for(const r of cols){
      const linked=semantic[r.column_name];if(!linked.length)continue;
      const planned=Object.hasOwn(p,r.table_name);const args=planned?[linked,ids(p[r.table_name])]:[linked];
      const n=(await query("SELECT count(*)::int AS n FROM "+tableName(r.table_name)+" WHERE "+quote(r.column_name)+"=ANY($1::text[])"+(planned?" AND NOT(id=ANY($2::text[]))":""),args))[0].n;
      invariant(Number(n)===0,"Unreviewed runtime reference in "+r.table_name+"."+r.column_name+": "+n);
    }
    // Child first topological delete order; self references delete in a single statement.
    const order:string[]=[], remaining=new Set(Object.keys(p));
    while(remaining.size){
      const next=[...remaining].find(t=>![...(edges.get(t)||[])].some(x=>remaining.has(x)));
      invariant(next,"Dependency cycle: manual review required"); remaining.delete(next!);order.push(next!);
    }
    // Block newly active database-defined delete triggers (system FK triggers are handled above).
    const populated=Object.keys(p).filter(t=>p[t].length);
    if(populated.length){
      const triggers=await query(`SELECT cl.relname AS table_name,t.tgname FROM pg_trigger t JOIN pg_class cl ON cl.oid=t.tgrelid
        JOIN pg_namespace ns ON ns.oid=cl.relnamespace
        WHERE ns.nspname='public' AND cl.relname=ANY($1::text[]) AND NOT t.tgisinternal
        AND t.tgenabled <> 'D' AND (t.tgtype::int & 8) <> 0`,[populated]);
      invariant(!triggers.length,"Non-system DELETE trigger requires review: "+triggers.map(t=>t.table_name+"."+t.tgname).join(", "));
    }
    const planHash=hash({organization:ORG,branch:BRANCH,plan:p,order});
    const total=Object.values(p).reduce((n,r)=>n+r.length,0);
    console.log("\n=== TARGETED RESET PLAN ("+(apply?"APPLY":"DRY RUN")+") ===");
    console.table(order.map(t=>({table:t,delete_count:p[t].length,scope_mismatches:p[t].filter(r=>r.data_scope==="production").length})));
    console.log("TOTAL TARGET:",total,"| Master records preserved: 45 | Portal accounts preserved: 35");
    console.log("CONFIRMATION SHA256:",planHash);
    if(!apply){
      await cn.query("ROLLBACK");inTx=false;
      console.log("DRY RUN COMPLETE - NO DATABASE DATA MODIFIED");
      if(total)console.log("After reviewing counts, pausing all writers and confirming a recoverable backup, run:\nNODE_ENV=production pnpm --filter @sentricore/api exec tsx src/db/reset-sentricore-test-operations.ts --apply --confirm="+planHash);
      return;
    }
    invariant(confirmation===planHash,"Plan changed since dry run; rerun dry run and review");
    if(!total){await cn.query("ROLLBACK");inTx=false;console.log("Already clean; no changes.");return;}
    const snapshot=join(homedir(),"sentricore-runtime-reset-snapshot-"+Date.now()+".json");
    writeFileSync(snapshot,JSON.stringify({createdAt:new Date().toISOString(),organizationId:ORG,branchId:BRANCH,hash:planHash,deleteOrder:order,rows:p},null,2),{mode:0o600,flag:"wx"});
    console.log("PRIVATE TARGETED RECOVERY SNAPSHOT:",snapshot,"(keep local; do not upload)");
    for(const t of order){
      if(!p[t].length)continue;
      const r=await cn.query("DELETE FROM "+tableName(t)+" WHERE id=ANY($1::text[]) RETURNING id",[ids(p[t])]);
      invariant(r.rowCount===p[t].length,"Unexpected delete count in "+t);
    }
    for(const t of order)if(p[t].length)invariant(!(await getBy(t,"id",ids(p[t]))).length,"Remaining targeted rows in "+t);
    count(await getBy("clients","id",CLIENTS),"Preserved clients",5);
    count(await getBy("client_sites","id",SITES),"Preserved sites",5);
    count(await getBy("contracts","id",CONTRACTS),"Preserved contracts",5);
    count(await getBy("employees","id",EMPS),"Preserved employees",30);
    count(await getBy("users","id",USERS),"Preserved users",35);
    commitStarted=true;
    await cn.query("COMMIT");inTx=false;committed=true;
    console.log("RESET COMMITTED: "+total+" TEST RUNTIME ROWS REMOVED. MASTERS PRESERVED.");
    console.log("Payroll, paid records, attendance periods, audit history, general notifications and non-target records were not reset.");
  }catch(e){
    if(inTx)await cn.query("ROLLBACK").catch(()=>{});
    if(commitStarted&&!committed)console.error("COMMIT outcome uncertain: verify current rows before rerun.");
    else console.error("RESET BLOCKED / ROLLED BACK. No commit requested.");
    throw e;
  }finally{cn.release();}
}
main().catch(e=>{console.error("Reason:",e instanceof Error?e.message:String(e));process.exitCode=1;}).finally(()=>pool.end());
