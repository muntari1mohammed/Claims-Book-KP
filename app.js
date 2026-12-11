if (window.__claimsAppLoaded) { console.warn('app.js loaded twice - ignoring second load'); }
window.__claimsAppLoaded = true;
const $ = (s) => document.querySelector(s);
const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtMoney = (v, currency='GHS') => { const n=Number(v||0); try{return new Intl.NumberFormat(undefined,{style:'currency',currency}).format(n)}catch{return `${currency} ${n.toFixed(2)}`;} };
const DEFAULT_URL = "https://eonrqjwyfrsiddkfheea.supabase.co";
const DEFAULT_KEY = "sb_publishable_koBDDDSK9h0_q6YsWvWCwQ_tKUKGBNk";
let supabaseClient, session, currentUser, profile, currentView='dashboard', customersCache=[], branchesCache=[];
let config = null;
let chartInstances = [];
let editingId = null; let editingType = null;
const DS = 'data' + 'sets';
function destroyCharts(){ chartInstances.forEach(c=>{ try{c.destroy();}catch{} }); chartInstances=[]; }
function show(id){
  for(const x of ['setup','login','workspace']) { const el = $('#'+x); if(el) el.hidden = x!==id; }
  if(id==='workspace'){ document.body.classList.remove('auth-mode'); }
  else { document.body.classList.add('auth-mode'); }
}
function message(el, text, isErr=false){el.textContent=text;el.className=isErr?'err-box':'success';}
function isAdmin(){ return profile && profile.role==='admin'; }
async function logAudit(action, tableName, recordId){
  try{ if(!supabaseClient || !currentUser) return; await supabaseClient.from('audit_logs').insert({actor_id:currentUser.id, action, table_name:tableName, record_id:String(recordId||'')}); }catch{}
}
function diffText(oldObj, newObj, fields){
  const parts=[];
  fields.forEach(f=>{
    const o = oldObj[f]; const n = newObj[f];
    if(String(o??'') !== String(n??'')) parts.push(`${f}: ${o??'—'} → ${n??'—'}`);
  });
  return parts.join(' | ') || 'No field changed';
}
function setFormValues(form, values){
  Object.entries(values).forEach(([k,v])=>{
    const el=form.querySelector(`[name="${k}"]`);
    if(el) el.value = v ?? '';
  });
}
function startEdit(type, id, label){
  editingType=type; editingId=id;
  const banner=document.getElementById('editBanner');
  if(banner){ banner.style.display='block'; banner.innerHTML=`✏️ <b>Editing ${escapeHtml(label)}</b> — change what you want, then tap <b>Update</b>. <button class="ghost" id="cancelEditBtn" type="button">Cancel Edit</button>`; const cb=$('#cancelEditBtn'); if(cb) cb.onclick=()=>{ editingId=null; editingType=null; const f=$('#content form'); if(f) f.reset(); if(banner) banner.style.display='none'; }; }
  const form=$('#content form'); if(form){ const sb=form.querySelector('button'); if(sb && !sb.dataset.origText) sb.dataset.origText=sb.textContent; if(sb) sb.textContent='Update'; }
  window.scrollTo({top:0, behavior:'smooth'});
}
async function connect(url,key){
 config={url,key}; localStorage.setItem('cb_supabase_config',JSON.stringify(config));
 supabaseClient=window.supabase.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
 const {data:{session:s}}=await supabaseClient.auth.getSession(); session=s;
 if(session) await enterWorkspace(); else show('login');
}
async function init(){
 loadLogo();
 const saved=localStorage.getItem('cb_supabase_config');
 if(saved){
   try{config=JSON.parse(saved);await connect(config.url,config.key);return;}catch(e){localStorage.removeItem('cb_supabase_config');}
 }
 await connect(DEFAULT_URL, DEFAULT_KEY);
}
const setupFormEl = $('#setupForm');
if(setupFormEl) setupFormEl.addEventListener('submit',async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));try{await connect(f.url.replace(/\/$/,''),f.key.trim())}catch(err2){alert(err2.message)}});
$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));const errEl=$('#loginError'); if(errEl){errEl.textContent=''; errEl.style.display='none';} const {data,error:loginErr}=await supabaseClient.auth.signInWithPassword({email:f.email,password:f.password});if(loginErr){if(errEl){errEl.textContent=loginErr.message; errEl.style.display='block';} return;}session=data.session;await enterWorkspace();});
$('#logout').addEventListener('click',async()=>{await supabaseClient.auth.signOut();session=null;profile=null;show('login');$('#who').textContent='';});
async function enterWorkspace(){
 const {data:{user}, error:uErr} = await supabaseClient.auth.getUser();if(uErr||!user){show('login');return;}
 const {data:p, error:pErr} = await supabaseClient.from('profiles').select('*').eq('id',user.id).single();
 if(pErr||!p||!p.active){await supabaseClient.auth.signOut();const le=$('#loginError'); if(le){le.textContent='Your staff account is inactive or not configured. Contact the administrator.'; le.style.display='block';} show('login');return;}
 currentUser=user;profile=p;$('#who').textContent=p.full_name;$('#rolePill').textContent=p.role;
 const usersNav=$('#usersNav'); if(usersNav) usersNav.hidden=p.role!=='admin';
 const auditNav=$('#auditNav'); if(auditNav) auditNav.hidden=p.role!=='admin';
 $('#logout').hidden=false;show('workspace');loadLogo();await view('dashboard');
}
document.querySelector('nav').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(!b)return;document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('active',x===b));view(b.dataset.view)});
function page(title,sub,html){destroyCharts();editingId=null;editingType=null;$('#pageTitle').textContent=title;$('#pageSub').textContent=sub;$('#content').innerHTML=html;}
async function getCustomers(){const {data,error}=await supabaseClient.from('customers').select('*').eq('active',true).order('name');if(error)throw error;customersCache=data||[];return customersCache;}
async function getBranches(){const {data,error}=await supabaseClient.from('branches').select('*').eq('active',true).order('name');if(error){branchesCache=[];return [];}branchesCache=data||[];return branchesCache;}
async function view(name){currentView=name;$('#content').innerHTML='<div class="panel">Loading records…</div>';try{
 if(name==='dashboard') return await dashboard();
 if(name==='import') return await importView();
 if(name==='customers') return await settingsView('customers');
 if(name==='branches') return await settingsView('branches');
 if(name==='claims') return await claimsView();
 if(name==='collections') return await collectionsView();
 if(name==='adjudication') return await adjudicationView();
 if(name==='reports') return await reportsView();
 if(name==='statement') return await statementView();
 if(name==='ageing') return await ageingView();
 if(name==='audit') return await auditView();
 if(name==='adjudicationReport') return await adjudicationReportView();
 if(name==='claimsSummary') return await claimsSummaryView();
 if(name==='settings') return await settingsView('company');
 if(name==='users') return await usersView();
 if(name==='rules') return await rulesView();
 if(name==='vet') return await vetView();
 if(name==='aiSettings') return await aiSettingsView();
 }catch(err){$('#content').innerHTML=`<div class="panel err-box">${escapeHtml(err.message||'Unable to load records')}</div>`;}}
async function dashboard(){
 const [cs,cl,co,br,ad]=await Promise.all([getCustomers(),supabaseClient.from('claims').select('id,amount,status,customer_id,branch_id,claim_month,submitted_at'),supabaseClient.from('collections').select('id,amount,customer_id,branch_id,received_at'),getBranches(),supabaseClient.from('adjudications').select('id,claimed_amount,rejected_amount')]);
 if(cl.error)throw cl.error;if(co.error)throw co.error;
 const claims=cl.data||[],cols=co.data||[];
 const totalClaims=claims.reduce((s,x)=>s+Number(x.amount),0),totalCollected=cols.reduce((s,x)=>s+Number(x.amount),0);
 const totalRejected=(ad.data||[]).reduce((s,x)=>s+Number(x.rejected_amount),0);
 const byBranch = br.map(b=>{
   const c = claims.filter(x=>x.branch_id===b.id).reduce((s,x)=>s+Number(x.amount),0);
   const col = cols.filter(x=>x.branch_id===b.id).reduce((s,x)=>s+Number(x.amount),0);
   return `<tr><td>${escapeHtml(b.name)}</td><td>${fmtMoney(c,'GHS')}</td><td>${fmtMoney(col,'GHS')}</td><td><b>${fmtMoney(c-col,'GHS')}</b></td></tr>`;
 }).join('');
 page('Dashboard','A shared view of your company’s customer accounts',`<div class="grid"><div class="card"><small>Active customers</small><strong>${cs.length}</strong></div><div class="card"><small>Branches / Units</small><strong>${br.length}</strong></div><div class="card"><small>Claims registered</small><strong>${claims.length}</strong></div><div class="card"><small>Collections recorded</small><strong>${cols.length}</strong></div><div class="card"><small>Total Rejected (Adjudication)</small><strong style="color:#b91c1c">${fmtMoney(totalRejected,'GHS')}</strong></div></div><div class="chart-grid"><div class="panel"><h2>Claims vs Collections — Last 6 Months</h2><div class="chart-box"><canvas id="chartMonthly"></canvas></div></div><div class="panel"><h2>Outstanding by Category</h2><div class="chart-box-small"><canvas id="chartCategory"></canvas></div></div></div><div class="panel"><h2>Claims by Branch / Unit</h2><div class="chart-box" style="height:240px"><canvas id="chartBranch"></canvas></div></div><div class="panel"><h2>Welcome, ${escapeHtml(profile.full_name)}</h2><p>All active staff accounts share the same customer, claim and collection records.</p><div class="two-col"><div><span class="muted">Total claims entered</span><h2>${Number(totalClaims).toLocaleString(undefined,{maximumFractionDigits:2})}</h2></div><div><span class="muted">Total collections entered</span><h2>${Number(totalCollected).toLocaleString(undefined,{maximumFractionDigits:2})}</h2></div></div></div><div class="panel"><h2>By Branch / Unit</h2><div class="table-wrap"><table><thead><tr><th>Branch</th><th>Claims</th><th>Collections</th><th>Outstanding</th></tr></thead><tbody>${byBranch || '<tr><td colspan="4" class="empty">No branches yet</td></tr>'}</tbody></table></div></div>`);
 const months=[]; const now=new Date(); for(let i=5;i>=0;i--){ const d=new Date(now.getFullYear(), now.getMonth()-i, 1); months.push(`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`); }
 const monthLabels=months.map(m=>{ const parts=m.split('-'); return new Date(Number(parts[0]),Number(parts[1])-1,1).toLocaleString('en',{month:'short',year:'2-digit'}); });
 const claimsByMonth=months.map(mo=>claims.filter(x=>String(x.claim_month||x.submitted_at||'').slice(0,7)===mo).reduce((s,x)=>s+Number(x.amount),0));
 const colsByMonth=months.map(mo=>cols.filter(x=>String(x.received_at||'').slice(0,7)===mo).reduce((s,x)=>s+Number(x.amount),0));
 const catTotals={Corporate:0,'Private Health Insurance':0,NHIS:0};
 cs.forEach(c=>{
   const cat=c.category||'Corporate';
   const cl2=claims.filter(x=>x.customer_id===c.id).reduce((s,x)=>s+Number(x.amount),0);
   const co2=cols.filter(x=>x.customer_id===c.id).reduce((s,x)=>s+Number(x.amount),0);
   const bal=Number(c.opening_balance||0)+cl2-co2;
   if(catTotals[cat]!==undefined) catTotals[cat]+=Math.max(0,bal); else catTotals[cat]=Math.max(0,bal);
 });
 const branchLabels=br.map(b=>b.name);
 const branchClaims=br.map(b=>claims.filter(x=>x.branch_id===b.id).reduce((s,x)=>s+Number(x.amount),0));
 if(window.Chart){
   const cfg1={type:'bar',data:{labels:monthLabels,[DS]:[{label:'Claims',data:claimsByMonth,backgroundColor:'#0f2a4a'},{label:'Collections',data:colsByMonth,backgroundColor:'#0d9488'}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom'},tooltip:{callbacks:{label:(ctx)=>ctx.label+': GHS '+Number(ctx.parsed.y).toLocaleString()}}},scales:{y:{beginAtZero:true,ticks:{callback:(v)=>'GHS '+Number(v).toLocaleString()}}}}};
   const c1=$('#chartMonthly'); if(c1) chartInstances.push(new Chart(c1,cfg1));
   const cfg2={type:'doughnut',data:{labels:['Corporate','Private Health Insurance','NHIS'],[DS]:[{data:[catTotals.Corporate,catTotals['Private Health Insurance'],catTotals.NHIS],backgroundColor:['#0f2a4a','#0d9488','#f59e0b'],borderWidth:2,borderColor:'#fff'}]},options:{responsive:true,maintainAspectRatio:false,plugins:{legend:{position:'bottom'},tooltip:{callbacks:{label:(ctx)=>ctx.label+': GHS '+Number(ctx.parsed).toLocaleString()}}},cutout:'55%'}};
   const c2=$('#chartCategory'); if(c2) chartInstances.push(new Chart(c2,cfg2));
   const cfg3={type:'bar',data:{labels:branchLabels.length?branchLabels:['No branches'],[DS]:[{label:'Claims',data:branchClaims.length?branchClaims:[0],backgroundColor:'#0f2a4a'}]},options:{responsive:true,maintainAspectRatio:false,indexAxis:'y',plugins:{legend:{position:'bottom'},tooltip:{callbacks:{label:(ctx)=>ctx.label+': GHS '+Number(ctx.parsed.x).toLocaleString()}}},scales:{x:{beginAtZero:true,ticks:{callback:(v)=>'GHS '+Number(v).toLocaleString()}}}}};
   const c3=$('#chartBranch'); if(c3) chartInstances.push(new Chart(c3,cfg3));
 }
}
function formPanel(title,fields,button='Save record'){return `<div class="panel"><h2>${title}</h2><div id="editBanner" class="edit-banner" style="display:none"></div><form>${fields}<button>${button}</button><p class="form-message"></p></form></div>`;}
function customerTable(cs){return `<div class="table-wrap"><table><thead><tr><th>Code</th><th>Customer</th><th>Category</th><th>Contact</th><th>Phone</th><th>Currency</th><th>Opening balance</th><th>Action</th></tr></thead><tbody>${cs.map(x=>`<tr><td>${escapeHtml(x.code)}</td><td><b>${escapeHtml(x.name)}</b></td><td>${escapeHtml(x.category||'Corporate')}</td><td>${escapeHtml(x.contact||'—')}</td><td>${escapeHtml(x.phone||'—')}</td><td>${escapeHtml(x.currency)}</td><td>${fmtMoney(x.opening_balance,x.currency)}</td><td><button class="edit-btn" data-edit-customer="${x.id}">✏️ Edit</button></td></tr>`).join('')||'<tr><td colspan="8" class="empty">No customers found</td></tr>'}</tbody></table></div>`;}
async function claimsView(){
 const [cs,br,claimRes] = await Promise.all([getCustomers(),getBranches(),supabaseClient.from('claims').select('*,customers(name,code,currency,category),branches(name)').order('submitted_at',{ascending:false})]);
 const rows=claimRes.data||[]; if(claimRes.error)throw claimRes.error;
 const fields=`<label>Branch / Unit producing claim<select name="branch_id" required><option value="">Select Branch / Unit</option>${br.map(x=>`<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('')}</select></label><label>Customer<select name="customer_id" required>${cs.map(x=>`<option value="${x.id}">${escapeHtml(x.name)} (${x.currency}) - ${escapeHtml(x.category||'Corporate')}</option>`).join('')}</select></label><label>Claim month<input name="claim_month" type="month" required></label><label>Claim reference<input name="reference" required></label><label>Submission date<input name="submitted_at" type="date" required></label><label>Amount<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Status<select name="status"><option>Submitted</option><option>Under review</option><option>Approved</option><option>Part-approved</option><option>Rejected</option><option>Paid</option></select></label><label>Notes<input name="notes"></label>`;
 page('Claims register','Register and track claims — Staff can edit claims. Every edit is logged in Audit Trail.',`${formPanel('Register a claim',fields,'Save claim')}<div class="section-head"><h2>Claims (${rows.length})</h2><input id="filter" class="search" placeholder="Search claims"></div><div id="claimTable">${claimTable(rows)}</div>`);
 const form=$('#content form');
 form.onsubmit=async e=>{
   e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
   if(!f.branch_id){message(e.target.querySelector('.form-message'),'Please select Branch / Unit',true);return;}
   f.claim_month=f.claim_month+'-01';f.amount=Number(f.amount);
   if(editingType==='claim' && editingId){
     const oldRow=rows.find(r=>r.id===editingId)||{};
     const {error}=await supabaseClient.from('claims').update({branch_id:f.branch_id,customer_id:f.customer_id,claim_month:f.claim_month,reference:f.reference,submitted_at:f.submitted_at,amount:f.amount,status:f.status,notes:f.notes}).eq('id',editingId);
     if(error){message(e.target.querySelector('.form-message'),error.message,true);return;}
     await logAudit(`EDITED Claim ${oldRow.reference||''} — ${diffText({branch_id:oldRow.branch_id,amount:oldRow.amount,status:oldRow.status,reference:oldRow.reference},{branch_id:f.branch_id,amount:f.amount,status:f.status,reference:f.reference},['branch_id','amount','status','reference'])} by ${profile.full_name}`,'claims',editingId);
     alert('Claim updated. Change logged in Audit Trail.'); await claimsView(); return;
   }
   f.created_by=currentUser.id;const {error}=await supabaseClient.from('claims').insert(f);if(error){message(e.target.querySelector('.form-message'),error.message,true);return;}await claimsView();
 };
 $('#filter').oninput=e=>$('#claimTable').innerHTML=claimTable(rows.filter(x=>(x.reference+' '+x.customers?.name+' '+x.branches?.name+' '+x.status+' '+(x.customers?.category||'')).toLowerCase().includes(e.target.value.toLowerCase())));
 $('#claimTable').addEventListener('click',e=>{
   const b=e.target.closest('[data-edit-claim]'); if(!b) return;
   const row=rows.find(r=>r.id===b.dataset.editClaim); if(!row) return;
   setFormValues(form,{branch_id:row.branch_id,customer_id:row.customer_id,claim_month:String(row.claim_month||'').slice(0,7),reference:row.reference,submitted_at:row.submitted_at,amount:row.amount,status:row.status,notes:row.notes||''});
   startEdit('claim',row.id,`Claim ${row.reference}`);
 });
}
function claimTable(rows){return `<div class="table-wrap"><table><thead><tr><th>Branch</th><th>Month</th><th>Customer</th><th>Category</th><th>Reference</th><th>Submitted</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${escapeHtml(x.branches?.name||'—')}</td><td>${escapeHtml(String(x.claim_month).slice(0,7))}</td><td>${escapeHtml(x.customers?.name||'')}</td><td>${escapeHtml(x.customers?.category||'Corporate')}</td><td>${escapeHtml(x.reference)}</td><td>${escapeHtml(x.submitted_at)}</td><td>${fmtMoney(x.amount,x.customers?.currency||'GHS')}</td><td>${escapeHtml(x.status)}</td><td><button class="edit-btn" data-edit-claim="${x.id}">✏️ Edit</button></td></tr>`).join('')||'<tr><td colspan="9" class="empty">No claims recorded</td></tr>'}</tbody></table></div>`;}
async function collectionsView(){
 const [cs,br,colRes] = await Promise.all([getCustomers(),getBranches(),supabaseClient.from('collections').select('*,customers(name,currency,code),branches(name)').order('received_at',{ascending:false})]);
 const rows=colRes.data||[]; if(colRes.error) throw colRes.error;
 const canEdit = isAdmin();
 const fields=`<label>Branch / Unit<select name="branch_id" required><option value="">Select Branch / Unit</option><option value="ALL">🌐 All Branches / All Units</option>${br.map(x=>`<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('')}</select></label><label>Customer<select name="customer_id" required>${cs.map(x=>`<option value="${x.id}">${escapeHtml(x.name)} (${x.currency})</option>`).join('')}</select></label><label>Date received<input name="received_at" type="date" required></label><label>Amount<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Payment method<select name="method"><option value="BANK_TRANSFER">Bank transfer</option><option value="CASH">Cash</option><option value="CHEQUE">Cheque</option><option value="MOBILE_MONEY">Mobile money</option><option value="OTHER">Other</option></select></label><label>Payment reference<input name="reference"></label><label>Notes<input name="notes"></label>`;
 page('Collections & receipts','Record payments — Admin only can edit collections. Receipt number stays the same when edited.',`${canEdit?'':`<div class="panel"><p class="muted">You can view collections. Only Admin can edit a collection.</p></div>`}${formPanel('Record a collection',fields,'Save collection & issue receipt')}<div class="section-head"><h2>Collections (${rows.length})</h2><input id="filter" class="search" placeholder="Search receipts"></div><div id="collectionTable">${collectionTable(rows,canEdit)}</div><div id="receiptArea"></div>`);
 const form=$('#content form');
 form.onsubmit=async e=>{
   e.preventDefault();
   const f=Object.fromEntries(new FormData(e.target));
   if(!f.branch_id){message(e.target.querySelector('.form-message'),'Please select Branch / Unit',true);return;}
   const branchForSave = f.branch_id==='ALL' ? null : f.branch_id;
   if(editingType==='collection' && editingId){
     if(!isAdmin()){message(e.target.querySelector('.form-message'),'Only Admin can edit collections',true);return;}
     const oldRow=rows.find(r=>r.id===editingId)||{};
     const {error}=await supabaseClient.from('collections').update({branch_id:branchForSave,customer_id:f.customer_id,received_at:f.received_at,amount:Number(f.amount),method:f.method,reference:f.reference,notes:f.notes}).eq('id',editingId);
     if(error){message(e.target.querySelector('.form-message'),error.message,true);return;}
     await logAudit(`EDITED Collection Receipt ${oldRow.receipt_no||''} — ${diffText({amount:oldRow.amount,received_at:oldRow.received_at,method:oldRow.method},{amount:Number(f.amount),received_at:f.received_at,method:f.method},['amount','received_at','method'])} — Receipt number KEPT SAME by ${profile.full_name}`,'collections',editingId);
     alert(`Collection updated. Receipt ${oldRow.receipt_no} kept same. Logged in Audit Trail.`); await collectionsView(); return;
   }
   f.branch_id=branchForSave; f.amount=Number(f.amount);f.created_by=currentUser.id;
   const {data,error}=await supabaseClient.from('collections').insert(f).select('*,customers(name,currency,code),branches(name)').single();
   if(error){message(e.target.querySelector('.form-message'),error.message,true);return;}
   await collectionsView();
   showReceipt(data);
 };
 $('#filter').oninput=e=>$('#collectionTable').innerHTML=collectionTable(rows.filter(x=>(x.receipt_no+' '+x.reference+' '+x.customers?.name+' '+(x.branches?.name||'All Branches')).toLowerCase().includes(e.target.value.toLowerCase())),canEdit);
 $('#collectionTable').addEventListener('click',e=>{
   const pr=e.target.closest('.print-receipt'); if(pr){ const row=rows.find(r=>r.id===pr.dataset.id); if(row) showReceipt(row); return; }
   const b=e.target.closest('[data-edit-collection]'); if(!b) return;
   if(!isAdmin()){ alert('Only Admin can edit collections'); return; }
   const row=rows.find(r=>r.id===b.dataset.editCollection); if(!row) return;
   setFormValues(form,{branch_id:row.branch_id?row.branch_id:'ALL',customer_id:row.customer_id,received_at:row.received_at,amount:row.amount,method:row.method,reference:row.reference||'',notes:row.notes||''});
   startEdit('collection',row.id,`Collection Receipt ${row.receipt_no} — Receipt number will stay the same`);
 });
}
function collectionTable(rows,canEdit){return `<div class="table-wrap"><table><thead><tr><th>Branch</th><th>Date</th><th>Receipt no.</th><th>Customer</th><th>Method</th><th>Reference</th><th>Amount</th><th>Receipt</th>${canEdit?'<th>Action</th>':''}</tr></thead><tbody>${rows.map(x=>`<tr><td>${escapeHtml(x.branches?.name||'🌐 All Branches')}</td><td>${escapeHtml(x.received_at)}</td><td><b>${escapeHtml(x.receipt_no||'')}</b></td><td>${escapeHtml(x.customers?.name||'')}</td><td>${escapeHtml(x.method.replace('_',' '))}</td><td>${escapeHtml(x.reference||'—')}</td><td>${fmtMoney(x.amount,x.customers?.currency||'GHS')}</td><td><button class="ghost print-receipt" data-id="${x.id}">🧾 Print</button></td>${canEdit?`<td><button class="edit-btn" data-edit-collection="${x.id}">✏️ Edit</button></td>`:''}</tr>`).join('')||`<tr><td colspan="${canEdit?9:8}" class="empty">No collections recorded</td></tr>`}</tbody></table></div>`;}
function showReceipt(col){
  const companyName = localStorage.getItem('cb_company_name')||'NEW CRYSTAL HEALTH SERVICES LTD.';
  const companyLogo = localStorage.getItem('cb_company_logo')||'';
  const cust = col.customers || {};
  const branchName = col.branches?.name || 'All Branches / All Units';
  const html = `<div class="panel" id="printArea" style="border:2px dashed #0f2a4a;margin-top:16px"><div style="text-align:center">${companyLogo?`<img src="${companyLogo}" style="max-height:70px">`:''}<h2>${escapeHtml(companyName)}</h2><p class="muted">OFFICIAL RECEIPT</p><hr></div><div class="two-col"><div><p><b>Receipt No:</b> ${escapeHtml(col.receipt_no||'')}<br><b>Date:</b> ${escapeHtml(col.received_at)}<br><b>Branch:</b> ${escapeHtml(branchName)}</p></div><div><p><b>Received From:</b> ${escapeHtml(cust.name||'')}<br><b>Customer Code:</b> ${escapeHtml(cust.code||'')}<br><b>Currency:</b> ${escapeHtml(cust.currency||'GHS')}</p></div></div><div class="table-wrap"><table><thead><tr><th>Description</th><th>Reference</th><th>Amount</th></tr></thead><tbody><tr><td>Payment received - ${escapeHtml((col.method||'').replace('_',' '))} ${col.notes?` - ${escapeHtml(col.notes)}`:''}</td><td>${escapeHtml(col.reference||'—')}</td><td><b>${fmtMoney(col.amount, cust.currency||'GHS')}</b></td></tr></tbody></table></div><p style="font-size:18px"><b>Amount Received: ${fmtMoney(col.amount, cust.currency||'GHS')}</b></p><p class="muted">Payment for: ${escapeHtml(branchName)} — This receipt covers ${branchName==='All Branches / All Units'?'ALL units/branches':'this branch only'}.</p><br><div style="display:flex;justify-content:space-between"><span>Received by: ${escapeHtml(profile.full_name)}<br>Signature: ____________________</span><span>Customer Signature: ____________________</span></div><br><button onclick="window.print()" style="margin-top:12px">🖨️ Print / Save as PDF</button> <button class="ghost" onclick="document.getElementById('receiptArea').innerHTML=''">Close Receipt</button></div>`;
  const area = $('#receiptArea');
  if(area){ area.innerHTML = html; area.scrollIntoView({behavior:'smooth'}); }
  else { $('#content').insertAdjacentHTML('beforeend', html); }
}
async function reportsView(){
 const [cs,br,claimsRes,colsRes] = await Promise.all([getCustomers(),getBranches(),supabaseClient.from('claims').select('customer_id,amount,status,branch_id'),supabaseClient.from('collections').select('customer_id,amount,branch_id')]);
 if(claimsRes.error)throw claimsRes.error; if(colsRes.error)throw colsRes.error;
 const claims=claimsRes.data||[]; const cols=colsRes.data||[];
 const rows=cs.map(c=>{const deb=(claims||[]).filter(x=>x.customer_id===c.id).reduce((s,x)=>s+Number(x.amount),0);const cred=(cols||[]).filter(x=>x.customer_id===c.id).reduce((s,x)=>s+Number(x.amount),0);return {...c,claims:deb,collections:cred,balance:Number(c.opening_balance)+deb-cred};});
 page('Receivables report','Balances are calculated per customer in that customer’s currency — under Reports',`<div class="panel"><h2>Customer balances</h2><p class="muted">Opening + Claims - Collections. Branches: ${br.map(b=>escapeHtml(b.name)).join(', ')}</p><div class="table-wrap"><table><thead><tr><th>Customer</th><th>Category</th><th>Currency</th><th>Opening</th><th>Claims</th><th>Collections</th><th>Outstanding</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.category||'Corporate')}</td><td>${escapeHtml(x.currency)}</td><td>${fmtMoney(x.opening_balance,x.currency)}</td><td>${fmtMoney(x.claims,x.currency)}</td><td>${fmtMoney(x.collections,x.currency)}</td><td><b>${fmtMoney(x.balance,x.currency)}</b></td></tr>`).join('')||'<tr><td colspan="7" class="empty">No customer balances</td></tr>'}</tbody></table></div><button onclick="window.print()" style="margin-top:12px">Print / Save as PDF</button></div>`);
}
async function statementView(){
 const [cs,br]=await Promise.all([getCustomers(),getBranches()]);
 const today=new Date().toISOString().slice(0,10);
 const firstDay=new Date(); firstDay.setDate(1);
 const fromDefault=firstDay.toISOString().slice(0,10);
 const companyName = localStorage.getItem('cb_company_name')||'NEW CRYSTAL HEALTH SERVICES LTD.';
 const companyLogo = localStorage.getItem('cb_company_logo')||'';
 page('Statement of Account','Generate a printable Statement of Account for a customer — under Reports',`<div class="panel"><h2>Generate Statement</h2><form id="stmtForm"><label>Customer<select name="customer_id" required>${cs.map(x=>`<option value="${x.id}">${escapeHtml(x.name)} (${x.currency}) - ${escapeHtml(x.category||'Corporate')}</option>`).join('')}</select></label><label>Branch<select name="branch_id"><option value="">All Branches</option>${br.map(x=>`<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('')}</select></label><label>From Date<input name="from" type="date" value="${fromDefault}" required></label><label>To Date<input name="to" type="date" value="${today}" required></label><button>Generate Statement</button></form></div><div id="stmtResult"></div>`);
 $('#stmtForm').onsubmit=async e=>{
   e.preventDefault();
   const f=Object.fromEntries(new FormData(e.target));
   const cust=cs.find(c=>c.id===f.customer_id);
   const branch=br.find(b=>b.id===f.branch_id);
   $('#stmtResult').innerHTML='<div class="panel">Generating...</div>';
   let qClaims=supabaseClient.from('claims').select('*,branches(name)').eq('customer_id',f.customer_id).order('submitted_at');
   let qCols=supabaseClient.from('collections').select('*,branches(name)').eq('customer_id',f.customer_id).order('received_at');
   if(f.branch_id){ qClaims=qClaims.eq('branch_id',f.branch_id); qCols=qCols.eq('branch_id',f.branch_id); }
   const stmtRes = await Promise.all([qClaims,qCols]);
   const allClaims = stmtRes[0].data ? stmtRes[0].data : [];
   const allCols = stmtRes[1].data ? stmtRes[1].data : [];
   const from=f.from, to=f.to;
   const beforeClaims=(allClaims ? allClaims : []).filter(x=>x.submitted_at < from).reduce((s,x)=>s+Number(x.amount),0);
   const beforeCols=(allCols ? allCols : []).filter(x=>x.received_at < from).reduce((s,x)=>s+Number(x.amount),0);
   let running=Number(cust.opening_balance)+beforeClaims-beforeCols;
   const opening=running;
   let items=[];
   (allClaims||[]).filter(x=>x.submitted_at>=from && x.submitted_at<=to).forEach(x=>items.push({date:x.submitted_at,desc:`Claim - ${x.reference} (${x.branches?.name||'All Branches'}) - ${x.status}`,debit:Number(x.amount),credit:0}));
   (allCols||[]).filter(x=>x.received_at>=from && x.received_at<=to).forEach(x=>items.push({date:x.received_at,desc:`Collection - Receipt ${x.receipt_no||''} ${x.reference||''} (${x.branches?.name||'All Branches'})`,debit:0,credit:Number(x.amount)}));
   items.sort((a,b)=>a.date.localeCompare(b.date));
   let totalDebit=0,totalCredit=0;
   let rowsHtml=items.map(it=>{ running+=it.debit-it.credit; totalDebit+=it.debit; totalCredit+=it.credit; return `<tr><td>${escapeHtml(it.date)}</td><td>${escapeHtml(it.desc)}</td><td>${it.debit?fmtMoney(it.debit,cust.currency):'—'}</td><td>${it.credit?fmtMoney(it.credit,cust.currency):'—'}</td><td><b>${fmtMoney(running,cust.currency)}</b></td></tr>`;}).join('');
   $('#stmtResult').innerHTML=`<div class="panel" id="printArea"><div style="text-align:center">${companyLogo?`<img src="${companyLogo}" style="max-height:70px">`:''}<h2>${escapeHtml(companyName)}</h2><p class="muted">Statement of Account</p></div><div class="two-col"><div><p><b>Customer:</b> ${escapeHtml(cust.name)} (${escapeHtml(cust.code)})<br><b>Category:</b> ${escapeHtml(cust.category||'Corporate')}<br><b>Currency:</b> ${escapeHtml(cust.currency)}<br><b>Branch:</b> ${branch?escapeHtml(branch.name):'All Branches'}</p></div><div><p><b>Period:</b> ${from} to ${to}<br><b>Generated:</b> ${new Date().toLocaleDateString()}<br><b>By:</b> ${escapeHtml(profile.full_name)}</p></div></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Description</th><th>Debit (Claims)</th><th>Credit (Collections)</th><th>Balance</th></tr></thead><tbody><tr><td>${from}</td><td>Opening Balance</td><td>—</td><td>—</td><td><b>${fmtMoney(opening,cust.currency)}</b></td></tr>${rowsHtml||'<tr><td colspan="5" class="empty">No transactions in this period</td></tr>'}<tr><td colspan="2"><b>TOTALS</b></td><td><b>${fmtMoney(totalDebit,cust.currency)}</b></td><td><b>${fmtMoney(totalCredit,cust.currency)}</b></td><td><b>${fmtMoney(running,cust.currency)}</b></td></tr></tbody></table></div><p><b>Closing Balance: ${fmtMoney(running,cust.currency)}</b> — Amount outstanding as at ${to}</p><br><p class="muted">Prepared by: ____________________ &nbsp;&nbsp; Checked by: ____________________</p><button onclick="window.print()" style="margin-top:12px">Print / Save as PDF</button> <button id="exportExcelBtn" style="margin-top:12px">📊 Export to Excel</button></div>`;
   $('#exportExcelBtn').onclick=()=>{
     let csv = `${companyName}\nStatement of Account\n`;
     csv += `Customer,${cust.name} (${cust.code})\nCategory,${cust.category||'Corporate'}\nCurrency,${cust.currency}\nBranch,${branch?branch.name:'All Branches'}\nPeriod,${from} to ${to}\nGenerated,${new Date().toLocaleDateString()} by ${profile.full_name}\n\n`;
     csv += `Date,Description,Debit (Claims),Credit (Collections),Balance\n`;
     csv += `${from},Opening Balance,,,${opening.toFixed(2)}\n`;
     let run = opening;
     items.forEach(it=>{
       run += it.debit - it.credit;
       const desc = `"${it.desc.replace(/"/g,'""')}"`;
       csv += `${it.date},${desc},${it.debit?it.debit.toFixed(2):''},${it.credit?it.credit.toFixed(2):''},${run.toFixed(2)}\n`;
     });
     csv += `,,TOTALS,${totalDebit.toFixed(2)},${totalCredit.toFixed(2)},${running.toFixed(2)}\n`;
     csv += `,,Closing Balance,,,${running.toFixed(2)}\n`;
     const blob = new Blob(['\uFEFF'+csv], {type:'text/csv;charset=utf-8;'});
     const url = URL.createObjectURL(blob);
     const a = document.createElement('a');
     a.href=url;
     a.download=`Statement_${cust.name.replace(/[^a-z0-9]/gi,'_')}_${from}_to_${to}.csv`;
     a.click();
     URL.revokeObjectURL(url);
   };
 };
}
async function usersView(){
 const {data:users, error:uErr2} = await supabaseClient.from('profiles').select('id,full_name,role,active,created_at').order('created_at');if(uErr2)throw uErr2;
 const fields=`<label>Staff name<input name="name" required minlength="2"></label><label>Email<input name="email" type="email" required></label><label>Temporary password<input name="password" type="password" required minlength="12"><span class="muted">At least 12 characters. Share securely and ask staff to change it after first sign-in.</span></label><label>Role<select name="role"><option value="staff">Staff</option><option value="admin">Administrator</option></select></label>`;
 page('Staff accounts','Create individual sign-ins — under Settings',`${formPanel('Add a staff account',fields,'Create account')}<p class="muted">Note: Use Supabase Dashboard > Authentication to create staff (Way 1) - the button below needs backend configuration.</p><h2 class="section-head">Team members (${users.length})</h2><div class="table-wrap"><table><thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Access</th></tr></thead><tbody>${users.map(u=>`<tr><td>${escapeHtml(u.full_name)}</td><td>${escapeHtml(u.role)}</td><td>${u.active?'Active':'Inactive'}</td><td>${u.id===currentUser.id?'Current account':`<button class="ghost toggle-user" data-id="${u.id}" data-active="${u.active}">${u.active?'Deactivate':'Activate'}</button>`}</td></tr>`).join('')}</tbody></table></div>`);
 $('#content form').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));const {data:{session:s}}=await supabaseClient.auth.getSession();const r=await fetch('/.netlify/functions/create-user',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${s.access_token}`},body:JSON.stringify(f)});const d=await r.json();if(!r.ok){message(e.target.querySelector('.form-message'),d.error||'Could not create user',true);return;}alert(`Account created for ${d.email}`);await usersView();};
 document.querySelectorAll('.toggle-user').forEach(b=>b.onclick=async()=>{const {error}=await supabaseClient.from('profiles').update({active:b.dataset.active!=='true'}).eq('id',b.dataset.id);if(error){alert(error.message);return;}await usersView();});
}
async function auditView(){const {data,error:aErr}=await supabaseClient.from('audit_logs').select('id,actor_id,action,table_name,record_id,created_at').order('created_at',{ascending:false}).limit(200);if(aErr)throw aErr;const ids=[...new Set((data||[]).map(x=>x.actor_id).filter(Boolean))];let names={};if(ids.length){const {data:ps}=await supabaseClient.from('profiles').select('id,full_name').in('id',ids);(ps||[]).forEach(p=>names[p.id]=p.full_name);}
 page('Audit trail','Recent changes — under Reports',`<div class="table-wrap"><table><thead><tr><th>Date & time</th><th>Staff member</th><th>Action</th><th>Record type</th><th>Record ID</th></tr></thead><tbody>${(data||[]).map(x=>`<tr><td>${new Date(x.created_at).toLocaleString()}</td><td>${escapeHtml(names[x.actor_id]||'System')}</td><td>${escapeHtml(x.action)}</td><td>${escapeHtml(x.table_name)}</td><td>${escapeHtml(x.record_id)}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">No audit events yet</td></tr>'}</tbody></table></div>`);
}
function loadLogo(){
  const logo = localStorage.getItem('cb_company_logo');
  const name = localStorage.getItem('cb_company_name') || 'NEW CRYSTAL HEALTH SERVICES LTD.';
  const headerLogo = $('#companyLogo');
  const sideLogo = $('#sidebarLogo');
  const sideText = $('#sidebarLogoText');
  if(logo){
    if(headerLogo){ headerLogo.src=logo; headerLogo.style.display='block'; }
    if(sideLogo){ sideLogo.src=logo; sideLogo.style.display='block'; }
    if(sideText) sideText.style.display='none';
  } else {
    if(headerLogo) headerLogo.style.display='none';
    if(sideLogo) sideLogo.style.display='none';
    if(sideText) sideText.style.display='block';
  }
  return {logo, name};
}
async function settingsView(tab='company'){
  const {logo, name} = loadLogo();
  const tabBtn = (key,label)=>`<button class="ghost settings-tab ${tab===key?'active-tab':''}" data-tab="${key}" style="${tab===key?'background:#0f2a4a;color:#fff;border-color:#0f2a4a':''}">${label}</button>`;
  const tabsHtml = `<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px">${tabBtn('company','🏢 Company Details')}${tabBtn('customers','👥 Customers')}${tabBtn('branches','🏢 Branches / Units')}</div>`;
  if(tab==='company'){
    page('Company Settings','Logo, company name, customers & branches — all in one place',`${tabsHtml}<div class="panel"><h2>Company Logo & Name</h2><p class="muted">Logo is saved on this device/browser and will show on header, sidebar and Statement of Account. Upload once per device.</p><label>Company Name<input id="companyNameInput" value="${escapeHtml(name)}"></label><label>Upload Logo (PNG / JPG)<input id="logoInput" type="file" accept="image/*"></label><div style="margin:12px 0">${logo?`<img src="${logo}" style="max-height:100px">`:'<p class="muted">No logo uploaded yet</p>'}</div><button id="saveCompanyBtn">Save Company Details</button><button id="removeLogoBtn" class="ghost">Remove Logo</button><p class="form-message"></p></div><div class="panel"><h2>Quick Links</h2><p><button class="ghost" onclick="settingsView('company')">Go to Company</button> <button class="ghost" onclick="settingsView('customers')">Go to Customers</button> <button class="ghost" onclick="settingsView('branches')">Go to Branches</button> <button class="ghost" onclick="view('users')">Go to Staff</button></p></div>`);
    document.querySelectorAll('.settings-tab').forEach(b=>b.onclick=()=>settingsView(b.dataset.tab));
    $('#logoInput').onchange=e=>{const file=e.target.files[0]; if(!file) return; const reader=new FileReader(); reader.onload=()=>{ localStorage.setItem('cb_company_logo', reader.result); loadLogo(); settingsView('company'); }; reader.readAsDataURL(file); };
    $('#saveCompanyBtn').onclick=()=>{ localStorage.setItem('cb_company_name', $('#companyNameInput').value.trim()||'NEW CRYSTAL HEALTH SERVICES LTD.'); alert('Saved'); loadLogo(); };
    $('#removeLogoBtn').onclick=()=>{ localStorage.removeItem('cb_company_logo'); loadLogo(); settingsView('company'); };
    return;
  }
  if(tab==='customers'){
    const cs=await getCustomers();
    const fields=`<label>Customer code<input name="code" required maxlength="40"></label><label>Customer name<input name="name" required></label><label>Category<select name="category"><option>Corporate</option><option>Private Health Insurance</option><option>NHIS</option></select></label><label>Contact person<input name="contact"></label><label>Phone<input name="phone"></label><label>Email<input name="email" type="email"></label><label>Currency<select name="currency">${['GHS','USD','GBP','EUR','NGN','XOF'].map(x=>`<option>${x}</option>`).join('')}</select></label><label>Opening balance<input name="opening_balance" type="number" min="0" step="0.01" value="0"></label><label>Credit days<input name="credit_days" type="number" min="0" value="30"></label>`;
    page('Company Settings','Customers — Staff can edit customers. Every edit is logged.',`${tabsHtml}${formPanel('Add a customer',fields,'Save customer')}<div class="section-head"><h2>Customer register (${cs.length})</h2><input id="filter" class="search" placeholder="Search customers"></div><div id="customerTable">${customerTable(cs)}</div>`);
    document.querySelectorAll('.settings-tab').forEach(b=>b.onclick=()=>settingsView(b.dataset.tab));
    const form=$('#content form');
    form.onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));f.opening_balance=Number(f.opening_balance);f.credit_days=Number(f.credit_days);f.code=f.code.trim();f.name=f.name.trim();const msg=e.target.querySelector('.form-message');
      if(editingType==='customer' && editingId){
        const oldRow=cs.find(c=>c.id===editingId)||{};
        const {error}=await supabaseClient.from('customers').update({code:f.code,name:f.name,category:f.category,contact:f.contact,phone:f.phone,email:f.email,currency:f.currency,opening_balance:f.opening_balance,credit_days:f.credit_days}).eq('id',editingId);
        if(error){message(msg,error.message,true);return;}
        await logAudit(`EDITED Customer ${oldRow.name||''} — ${diffText({name:oldRow.name,phone:oldRow.phone,opening_balance:oldRow.opening_balance,category:oldRow.category},{name:f.name,phone:f.phone,opening_balance:f.opening_balance,category:f.category},['name','phone','opening_balance','category'])} by ${profile.full_name}`,'customers',editingId);
        alert('Customer updated. Logged in Audit Trail.'); await settingsView('customers'); return;
      }
      const {error}=await supabaseClient.from('customers').insert(f);if(error){message(msg,error.message,true);return;}await settingsView('customers');};
    $('#filter').oninput=e=>$('#customerTable').innerHTML=customerTable(cs.filter(x=>(x.name+' '+x.code+' '+(x.phone||'')+' '+(x.category||'')).toLowerCase().includes(e.target.value.toLowerCase())));
    $('#customerTable').addEventListener('click',e=>{
      const b=e.target.closest('[data-edit-customer]'); if(!b) return;
      const row=cs.find(c=>c.id===b.dataset.editCustomer); if(!row) return;
      setFormValues(form,{code:row.code,name:row.name,category:row.category||'Corporate',contact:row.contact||'',phone:row.phone||'',email:row.email||'',currency:row.currency,opening_balance:row.opening_balance,credit_days:row.credit_days});
      startEdit('customer',row.id,`Customer ${row.name}`);
    });
    return;
  }
  if(tab==='branches'){
    const br=await getBranches();
    const fields=`<label>Branch / Unit name<input name="name" required placeholder="e.g. Ashaiman"></label><label>Code<input name="code" placeholder="e.g. ASH"></label><label>Location<input name="location" placeholder="e.g. Ashaiman"></label>`;
    page('Company Settings','Branches / Units — Staff can edit. Every edit is logged.',`${tabsHtml}${formPanel('Add a branch / unit',fields,'Save branch')}<h2 class="section-head">Branches (${br.length})</h2><div id="branchTable"><div class="table-wrap"><table><thead><tr><th>Name</th><th>Code</th><th>Location</th><th>Status</th><th>Action</th></tr></thead><tbody>${br.map(x=>`<tr><td><b>${escapeHtml(x.name)}</b></td><td>${escapeHtml(x.code||'—')}</td><td>${escapeHtml(x.location||'—')}</td><td>${x.active?'Active':'Inactive'}</td><td><button class="edit-btn" data-edit-branch="${x.id}">✏️ Edit</button></td></tr>`).join('')||'<tr><td colspan="5" class="empty">No branches found</td></tr>'}</tbody></table></div></div>`);
    document.querySelectorAll('.settings-tab').forEach(b=>b.onclick=()=>settingsView(b.dataset.tab));
    const form=$('#content form');
    form.onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));f.name=f.name.trim();
      if(editingType==='branch' && editingId){
        const oldRow=br.find(x=>x.id===editingId)||{};
        const {error}=await supabaseClient.from('branches').update({name:f.name,code:f.code,location:f.location}).eq('id',editingId);
        if(error){message(e.target.querySelector('.form-message'),error.message,true);return;}
        await logAudit(`EDITED Branch ${oldRow.name||''} — ${diffText({name:oldRow.name,code:oldRow.code,location:oldRow.location},{name:f.name,code:f.code,location:f.location},['name','code','location'])} by ${profile.full_name}`,'branches',editingId);
        alert('Branch updated. Logged in Audit Trail.'); await settingsView('branches'); return;
      }
      const {error}=await supabaseClient.from('branches').insert(f);if(error){message(e.target.querySelector('.form-message'),error.message,true);return;}await settingsView('branches');};
    $('#branchTable').addEventListener('click',e=>{
      const b=e.target.closest('[data-edit-branch]'); if(!b) return;
      const row=br.find(x=>x.id===b.dataset.editBranch); if(!row) return;
      setFormValues(form,{name:row.name,code:row.code||'',location:row.location||''});
      startEdit('branch',row.id,`Branch ${row.name}`);
    });
    return;
  }
}
async function ageingView(){
  const [cs, claimRes2] = await Promise.all([getCustomers(), supabaseClient.from('claims').select('customer_id,amount,submitted_at,claim_month').order('submitted_at')]);
  const claims=claimRes2.data||[]; if(claimRes2.error) throw claimRes2.error;
  const {data:cols} = await supabaseClient.from('collections').select('customer_id,amount');
  const today = new Date();
  function bucket(dateStr){
    const d = new Date(dateStr);
    const days = Math.floor((today - d)/(1000*60*60*24));
    if(days<=30) return 0; if(days<=60) return 1; if(days<=90) return 2; return 3;
  }
  const rows = cs.map(c=>{
    const myClaims = (claims||[]).filter(x=>x.customer_id===c.id);
    const myCols = (cols||[]).filter(x=>x.customer_id===c.id).reduce((s,x)=>s+Number(x.amount),0);
    let buckets=[0,0,0,0];
    myClaims.forEach(x=>{ buckets[bucket(x.submitted_at)] += Number(x.amount); });
    let remainingCols = myCols;
    for(let i=3;i>=0;i--){ const use=Math.min(buckets[i], remainingCols); buckets[i]-=use; remainingCols-=use; }
    const total = buckets.reduce((a,b)=>a+b,0) + Number(c.opening_balance);
    buckets[3]+=Number(c.opening_balance);
    return {...c, buckets, total, opening:Number(c.opening_balance)};
  });
  const totals=[0,0,0,0,0];
  rows.forEach(r=>{ r.buckets.forEach((b,i)=>totals[i]+=b); totals[4]+=r.total; });
  page('Ageing Analysis','How long outstanding balances have been owed — under Reports',`<div class="panel"><h2>Receivables Ageing - by Claim Date</h2><p class="muted">0-30 days = Current, 31-60, 61-90, 90+ = Overdue. Collections applied to oldest claims first.</p><div class="table-wrap"><table><thead><tr><th>Customer</th><th>Category</th><th>Currency</th><th>Current<br>0-30 days</th><th>31-60 days</th><th>61-90 days</th><th>90+ days</th><th>Total Outstanding</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.category||'Corporate')}</td><td>${escapeHtml(x.currency)}</td><td>${fmtMoney(x.buckets[0],x.currency)}</td><td>${fmtMoney(x.buckets[1],x.currency)}</td><td>${fmtMoney(x.buckets[2],x.currency)}</td><td>${fmtMoney(x.buckets[3],x.currency)}</td><td><b>${fmtMoney(x.total,x.currency)}</b></td></tr>`).join('')||'<tr><td colspan="8" class="empty">No data</td></tr>'}</tbody><tfoot><tr><td colspan="3"><b>TOTAL</b></td><td><b>${fmtMoney(totals[0],'GHS')}</b></td><td><b>${fmtMoney(totals[1],'GHS')}</b></td><td><b>${fmtMoney(totals[2],'GHS')}</b></td><td><b>${fmtMoney(totals[3],'GHS')}</b></td><td><b>${fmtMoney(totals[4],'GHS')}</b></td></tr></tfoot></table></div><button onclick="window.print()" style="margin-top:12px">Print / Save as PDF</button></div>`);
}
async function adjudicationView(){
  const [cs, br, adjRes] = await Promise.all([getCustomers(), getBranches(), supabaseClient.from('adjudications').select('*,customers(name,currency),branches(name)').order('adjudicated_at',{ascending:false})]);
  const rows=adjRes.data||[]; if(adjRes.error) throw adjRes.error;
  const canEdit = isAdmin();
  const fields=`<label>Branch / Unit<select name="branch_id" required><option value="">Select Branch</option>${br.map(x=>`<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('')}</select></label><label>Customer<select name="customer_id" required>${cs.map(x=>`<option value="${x.id}">${escapeHtml(x.name)} (${x.currency})</option>`).join('')}</select></label><label>Claim Reference<input name="claim_reference" required placeholder="e.g. CLM-2026-001"></label><label>Claim Month<input name="claim_month" type="month" required></label><label>Date Submitted<input name="submitted_at" type="date" required></label><label>Claimed Amount<input name="claimed_amount" type="number" min="0" step="0.01" required></label><label>Rejected Amount<input name="rejected_amount" type="number" min="0" step="0.01" required value="0"></label><label>Rejection Reason<select name="reason"><option>Missing documents</option><option>Incorrect pricing / tariff</option><option>Duplicate claim</option><option>Service not covered</option><option>Late submission</option><option>Wrong patient / member ID</option><option>Other</option></select></label><label>Date Adjudicated<input name="adjudicated_at" type="date" required></label>`;
  page('Adjudication','Record how much of a claim was rejected — Admin only can edit adjudication',`${canEdit?'':`<div class="panel"><p class="muted">You can view adjudications. Only Admin can edit an adjudication.</p></div>`}${formPanel('Record Adjudication',fields,'Save Adjudication')}<div class="section-head"><h2>Adjudications (${rows.length})</h2><input id="filter" class="search" placeholder="Search by customer / reference / reason"></div><div id="adjTable">${adjTable(rows,canEdit)}</div>`);
  const form=$('#content form');
  form.onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));if(!f.branch_id){message(e.target.querySelector('.form-message'),'Select Branch',true);return;}if(Number(f.rejected_amount)>Number(f.claimed_amount)){message(e.target.querySelector('.form-message'),'Rejected cannot be more than Claimed',true);return;}
    if(editingType==='adjudication' && editingId){
      if(!isAdmin()){message(e.target.querySelector('.form-message'),'Only Admin can edit adjudication',true);return;}
      const oldRow=rows.find(r=>r.id===editingId)||{};
      f.claim_month=f.claim_month+'-01';f.claimed_amount=Number(f.claimed_amount);f.rejected_amount=Number(f.rejected_amount);
      const {error}=await supabaseClient.from('adjudications').update({branch_id:f.branch_id,customer_id:f.customer_id,claim_reference:f.claim_reference,claim_month:f.claim_month,submitted_at:f.submitted_at,claimed_amount:f.claimed_amount,rejected_amount:f.rejected_amount,reason:f.reason,adjudicated_at:f.adjudicated_at}).eq('id',editingId);
      if(error){message(e.target.querySelector('.form-message'),error.message,true);return;}
      await logAudit(`EDITED Adjudication ${oldRow.claim_reference||''} — ${diffText({claimed_amount:oldRow.claimed_amount,rejected_amount:oldRow.rejected_amount,reason:oldRow.reason},{claimed_amount:f.claimed_amount,rejected_amount:f.rejected_amount,reason:f.reason},['claimed_amount','rejected_amount','reason'])} by ${profile.full_name}`,'adjudications',editingId);
      alert('Adjudication updated. Logged in Audit Trail.'); await adjudicationView(); return;
    }
    f.claim_month=f.claim_month+'-01';f.claimed_amount=Number(f.claimed_amount);f.rejected_amount=Number(f.rejected_amount);f.created_by=currentUser.id;const {error}=await supabaseClient.from('adjudications').insert(f);if(error){message(e.target.querySelector('.form-message'),error.message,true);return;}await adjudicationView();};
  $('#filter').oninput=e=>$('#adjTable').innerHTML=adjTable(rows.filter(x=>(x.claim_reference+' '+x.customers?.name+' '+x.reason).toLowerCase().includes(e.target.value.toLowerCase())),canEdit);
  $('#adjTable').addEventListener('click',e=>{
    const b=e.target.closest('[data-edit-adj]'); if(!b) return;
    if(!isAdmin()){ alert('Only Admin can edit adjudication'); return; }
    const row=rows.find(r=>r.id===b.dataset.editAdj); if(!row) return;
    setFormValues(form,{branch_id:row.branch_id,customer_id:row.customer_id,claim_reference:row.claim_reference,claim_month:String(row.claim_month||'').slice(0,7),submitted_at:row.submitted_at,claimed_amount:row.claimed_amount,rejected_amount:row.rejected_amount,reason:row.reason,adjudicated_at:row.adjudicated_at});
    startEdit('adjudication',row.id,`Adjudication ${row.claim_reference}`);
  });
}
function adjTable(rows,canEdit){return `<div class="table-wrap"><table><thead><tr><th>Branch</th><th>Customer</th><th>Claim Ref</th><th>Month</th><th>Claimed</th><th>Rejected</th><th>Approved</th><th>Reason</th><th>Adjudicated</th>${canEdit?'<th>Action</th>':''}</tr></thead><tbody>${rows.map(x=>`<tr><td>${escapeHtml(x.branches?.name||'—')}</td><td>${escapeHtml(x.customers?.name||'')}</td><td><b>${escapeHtml(x.claim_reference)}</b></td><td>${escapeHtml(String(x.claim_month).slice(0,7))}</td><td>${fmtMoney(x.claimed_amount,x.customers?.currency||'GHS')}</td><td style="color:#b91c1c"><b>${fmtMoney(x.rejected_amount,x.customers?.currency||'GHS')}</b></td><td style="color:#15803d"><b>${fmtMoney(x.approved_amount,x.customers?.currency||'GHS')}</b></td><td>${escapeHtml(x.reason||'')}</td><td>${escapeHtml(x.adjudicated_at)}</td>${canEdit?`<td><button class="edit-btn" data-edit-adj="${x.id}">✏️ Edit</button></td>`:''}</tr>`).join('')||`<tr><td colspan="${canEdit?10:9}" class="empty">No adjudications yet</td></tr>`}</tbody></table></div>`;}
async function adjudicationReportView(){
  const [cs, br, repRes] = await Promise.all([getCustomers(), getBranches(), supabaseClient.from('adjudications').select('*,customers(name,currency),branches(name)').order('adjudicated_at')]);
  const allRows=repRes.data||[]; if(repRes.error) throw repRes.error;
  const today = new Date().toISOString().slice(0,10);
  const firstDay = new Date(); firstDay.setDate(1);
  const fromDefault = firstDay.toISOString().slice(0,10);
  function render(rows, custId, branchId, from, to){
    const perCust = cs.map(c=>{
      const my=(rows||[]).filter(x=>x.customer_id===c.id);
      return {...c, claimed:my.reduce((s,x)=>s+Number(x.claimed_amount),0), rejected:my.reduce((s,x)=>s+Number(x.rejected_amount),0), approved:my.reduce((s,x)=>s+Number(x.approved_amount),0), count:my.length};
    }).filter(x=>x.count>0);
    const reasons={};
    (rows||[]).forEach(x=>{ reasons[x.reason||'Other']=(reasons[x.reason||'Other']||0)+Number(x.rejected_amount); });
    const reasonRows=Object.entries(reasons).sort((a,b)=>b[1]-a[1]).map(([r,amt])=>`<tr><td>${escapeHtml(r)}</td><td><b>${fmtMoney(amt,'GHS')}</b></td></tr>`).join('');
    const totalClaimed=(rows||[]).reduce((s,x)=>s+Number(x.claimed_amount),0);
    const totalRejected=(rows||[]).reduce((s,x)=>s+Number(x.rejected_amount),0);
    const totalApproved=(rows||[]).reduce((s,x)=>s+Number(x.approved_amount),0);
    const pct = totalClaimed?((totalRejected/totalClaimed)*100).toFixed(1):'0.0';
    const custName = custId ? (cs.find(c=>c.id===custId)?.name || '') : 'All Customers';
    const branchName = branchId ? (br.find(b=>b.id===branchId)?.name || '') : 'All Branches';
    $('#reportResult').innerHTML = `<div style="margin:12px 0"><b>${escapeHtml(custName)}</b> • ${escapeHtml(branchName)} • ${from} to ${to}</div><div class="grid"><div class="card"><small>Total Claimed</small><strong>${fmtMoney(totalClaimed,'GHS')}</strong></div><div class="card"><small>Total Rejected</small><strong style="color:#b91c1c">${fmtMoney(totalRejected,'GHS')}</strong></div><div class="card"><small>Total Approved</small><strong style="color:#15803d">${fmtMoney(totalApproved,'GHS')}</strong></div><div class="card"><small>Rejection Rate</small><strong>${pct}%</strong></div></div><div class="panel"><h2>By Customer</h2><div class="table-wrap"><table><thead><tr><th>Customer</th><th>Claims</th><th>Claimed</th><th>Rejected</th><th>Approved</th><th>Rejection %</th></tr></thead><tbody>${perCust.map(x=>`<tr><td>${escapeHtml(x.name)}</td><td>${x.count}</td><td>${fmtMoney(x.claimed,x.currency)}</td><td style="color:#b91c1c">${fmtMoney(x.rejected,x.currency)}</td><td style="color:#15803d">${fmtMoney(x.approved,x.currency)}</td><td>${x.claimed?((x.rejected/x.claimed)*100).toFixed(1)+'%':'0%'}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">No adjudications in this filter</td></tr>'}</tbody></table></div></div><div class="panel"><h2>Rejected By Reason</h2><div class="table-wrap"><table><thead><tr><th>Reason</th><th>Total Rejected</th></tr></thead><tbody>${reasonRows||'<tr><td colspan="2" class="empty">No data</td></tr>'}</tbody></table></div></div><div class="panel"><h2>Detail — All Adjudications in Filter (${rows.length})</h2><div class="table-wrap"><table><thead><tr><th>Date</th><th>Branch</th><th>Customer</th><th>Claim Ref</th><th>Claimed</th><th>Rejected</th><th>Approved</th><th>Reason</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${escapeHtml(x.adjudicated_at)}</td><td>${escapeHtml(x.branches?.name||'—')}</td><td>${escapeHtml(x.customers?.name||'')}</td><td><b>${escapeHtml(x.claim_reference)}</b></td><td>${fmtMoney(x.claimed_amount,x.customers?.currency||'GHS')}</td><td style="color:#b91c1c">${fmtMoney(x.rejected_amount,x.customers?.currency||'GHS')}</td><td style="color:#15803d">${fmtMoney(x.approved_amount,x.customers?.currency||'GHS')}</td><td>${escapeHtml(x.reason||'')}</td></tr>`).join('')||'<tr><td colspan="8" class="empty">No records</td></tr>'}</tbody></table></div><button onclick="window.print()" style="margin-top:12px">Print / Save as PDF</button></div>`;
  }
  page('Adjudication Report','Filter by customer, branch and date, then print — under Reports',`<div class="panel"><h2>Filter Report</h2><form id="adjFilterForm"><label>Customer<select name="customer_id"><option value="">All Customers</option>${cs.map(x=>`<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('')}</select></label><label>Branch<select name="branch_id"><option value="">All Branches</option>${br.map(x=>`<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('')}</select></label><label>From Date<input name="from" type="date" value="${fromDefault}" required></label><label>To Date<input name="to" type="date" value="${today}" required></label><button>Generate Report</button></form></div><div id="reportResult"></div>`);
  render(allRows, '', '', fromDefault, today);
  $('#adjFilterForm').onsubmit=e=>{
    e.preventDefault();
    const f=Object.fromEntries(new FormData(e.target));
    const filtered=(allRows||[]).filter(x=>{
      if(f.customer_id && x.customer_id!==f.customer_id) return false;
      if(f.branch_id && x.branch_id!==f.branch_id) return false;
      if(x.adjudicated_at < f.from || x.adjudicated_at > f.to) return false;
      return true;
    });
    render(filtered, f.customer_id, f.branch_id, f.from, f.to);
  };
}
async function claimsSummaryView(){
  const [cs, br] = await Promise.all([getCustomers(), getBranches()]);
  const claimSumRes = await supabaseClient.from('claims').select('customer_id,branch_id,amount,claim_month,submitted_at,status').order('claim_month');
  const claims=claimSumRes.data||[]; if(claimSumRes.error) throw claimSumRes.error;
  const {data:cols} = await supabaseClient.from('collections').select('customer_id,branch_id,amount,received_at');
  const {data:adjs} = await supabaseClient.from('adjudications').select('customer_id,branch_id,claimed_amount,rejected_amount,claim_month');
  const catMap = {}; cs.forEach(c=>catMap[c.id]=c.category||'Corporate');
  const months = [...new Set((claims||[]).map(x=>String(x.claim_month||'').slice(0,7)).filter(Boolean))].sort();
  const firstMonth = months[0] || new Date().toISOString().slice(0,7);
  const lastMonth = months[months.length-1] || new Date().toISOString().slice(0,7);
  function render(mode, fromMonth, toMonth, custId, branchId, fCategory){
    const fClaims = (claims||[]).filter(x=>{
      const m = String(x.claim_month||'').slice(0,7);
      if(m < fromMonth || m > toMonth) return false;
      if(custId && x.customer_id!==custId) return false;
      if(branchId && x.branch_id!==branchId) return false;
      if(fCategory && (catMap[x.customer_id]||'Corporate')!==fCategory) return false;
      return true;
    });
    const fCols = (cols||[]).filter(x=>{
      const m = String(x.received_at||'').slice(0,7);
      if(m < fromMonth || m > toMonth) return false;
      if(custId && x.customer_id!==custId) return false;
      if(branchId && x.branch_id!==branchId) return false;
      if(fCategory && (catMap[x.customer_id]||'Corporate')!==fCategory) return false;
      return true;
    });
    const fAdjs = (adjs||[]).filter(x=>{
      const m = String(x.claim_month||'').slice(0,7);
      if(m < fromMonth || m > toMonth) return false;
      if(custId && x.customer_id!==custId) return false;
      if(branchId && x.branch_id!==branchId) return false;
      if(fCategory && (catMap[x.customer_id]||'Corporate')!==fCategory) return false;
      return true;
    });
    const monthList = [];
    let [y,m] = fromMonth.split('-').map(Number);
    const [ey,em] = toMonth.split('-').map(Number);
    while(y<ey || (y===ey && m<=em)){
      monthList.push(`${y}-${String(m).padStart(2,'0')}`);
      m++; if(m>12){m=1;y++;}
    }
    const perMonth = monthList.map(mo=>{
      const c = fClaims.filter(x=>String(x.claim_month).slice(0,7)===mo);
      const col = fCols.filter(x=>String(x.received_at).slice(0,7)===mo);
      const adj = fAdjs.filter(x=>String(x.claim_month).slice(0,7)===mo);
      return {month: mo, count: c.length, claimed: c.reduce((s,x)=>s+Number(x.amount),0), collected: col.reduce((s,x)=>s+Number(x.amount),0), rejected: adj.reduce((s,x)=>s+Number(x.rejected_amount),0), approved: adj.reduce((s,x)=>s+Number(x.claimed_amount)-Number(x.rejected_amount),0)};
    });
    const tot = perMonth.reduce((a,b)=>({count:a.count+b.count, claimed:a.claimed+b.claimed, collected:a.collected+b.collected, rejected:a.rejected+b.rejected, approved:a.approved+b.approved}), {count:0,claimed:0,collected:0,rejected:0,approved:0});
    const cats = ['Corporate','Private Health Insurance','NHIS'];
    const byCat = cats.map(cat=>{
      const cClaims = fClaims.filter(x=>(catMap[x.customer_id]||'Corporate')===cat);
      const cCols = fCols.filter(x=>(catMap[x.customer_id]||'Corporate')===cat);
      const cAdjs = fAdjs.filter(x=>(catMap[x.customer_id]||'Corporate')===cat);
      return {cat, count:cClaims.length, claimed:cClaims.reduce((s,x)=>s+Number(x.amount),0), collected:cCols.reduce((s,x)=>s+Number(x.amount),0), rejected:cAdjs.reduce((s,x)=>s+Number(x.rejected_amount),0)};
    });
    let breakdown = [];
    if(mode==='customer'){
      breakdown = cs.map(c=>{
        const cClaims = fClaims.filter(x=>x.customer_id===c.id);
        if(!cClaims.length) return null;
        const cCols = fCols.filter(x=>x.customer_id===c.id);
        const cAdjs = fAdjs.filter(x=>x.customer_id===c.id);
        return {name:c.name, currency:c.currency, count:cClaims.length, claimed:cClaims.reduce((s,x)=>s+Number(x.amount),0), collected:cCols.reduce((s,x)=>s+Number(x.amount),0), rejected:cAdjs.reduce((s,x)=>s+Number(x.rejected_amount),0)};
      }).filter(Boolean);
    } else {
      breakdown = br.map(b=>{
        const bClaims = fClaims.filter(x=>x.branch_id===b.id);
        if(!bClaims.length) return null;
        const bCols = fCols.filter(x=>x.branch_id===b.id);
        const bAdjs = fAdjs.filter(x=>x.branch_id===b.id);
        return {name:b.name, currency:'GHS', count:bClaims.length, claimed:bClaims.reduce((s,x)=>s+Number(x.amount),0), collected:bCols.reduce((s,x)=>s+Number(x.amount),0), rejected:bAdjs.reduce((s,x)=>s+Number(x.rejected_amount),0)};
      }).filter(Boolean);
      const noBranch = fClaims.filter(x=>!x.branch_id);
      if(noBranch.length){
        breakdown.push({name:'🌐 All Branches', currency:'GHS', count:noBranch.length, claimed:noBranch.reduce((s,x)=>s+Number(x.amount),0), collected:fCols.filter(x=>!x.branch_id).reduce((s,x)=>s+Number(x.amount),0), rejected:fAdjs.filter(x=>!x.branch_id).reduce((s,x)=>s+Number(x.rejected_amount),0)});
      }
    }
    $('#summaryResult').innerHTML = `<div class="grid"><div class="card"><small>Total Claims</small><strong>${tot.count}</strong></div><div class="card"><small>Total Claimed</small><strong>${fmtMoney(tot.claimed,'GHS')}</strong></div><div class="card"><small>Total Collected</small><strong style="color:#15803d">${fmtMoney(tot.collected,'GHS')}</strong></div><div class="card"><small>Total Rejected</small><strong style="color:#b91c1c">${fmtMoney(tot.rejected,'GHS')}</strong></div></div><div class="panel"><h2>Arranged by Category — Corporate / Private Health Insurance / NHIS ${fCategory?`• Filter: ${escapeHtml(fCategory)}`:''}</h2><div class="table-wrap"><table><thead><tr><th>Category</th><th>No. of Claims</th><th>Claimed</th><th>Collected</th><th>Rejected</th><th>Outstanding</th></tr></thead><tbody>${byCat.map(r=>`<tr><td><b>${escapeHtml(r.cat)}</b></td><td>${r.count}</td><td>${fmtMoney(r.claimed,'GHS')}</td><td>${fmtMoney(r.collected,'GHS')}</td><td style="color:#b91c1c">${fmtMoney(r.rejected,'GHS')}</td><td><b>${fmtMoney(r.claimed - r.collected,'GHS')}</b></td></tr>`).join('')}</tbody></table></div></div><div class="panel"><h2>Per Month — ${fromMonth} to ${toMonth}</h2><div class="table-wrap"><table><thead><tr><th>Month</th><th>No. of Claims</th><th>Claimed Amount</th><th>Collected</th><th>Rejected</th><th>Outstanding (Claimed - Collected)</th></tr></thead><tbody>${perMonth.map(r=>`<tr><td><b>${r.month}</b></td><td>${r.count}</td><td>${fmtMoney(r.claimed,'GHS')}</td><td>${fmtMoney(r.collected,'GHS')}</td><td style="color:#b91c1c">${fmtMoney(r.rejected,'GHS')}</td><td><b>${fmtMoney(r.claimed - r.collected,'GHS')}</b></td></tr>`).join('')||'<tr><td colspan="6" class="empty">No claims in this period</td></tr>'}</tbody><tfoot><tr><td><b>TOTAL</b></td><td><b>${tot.count}</b></td><td><b>${fmtMoney(tot.claimed,'GHS')}</b></td><td><b>${fmtMoney(tot.collected,'GHS')}</b></td><td><b>${fmtMoney(tot.rejected,'GHS')}</b></td><td><b>${fmtMoney(tot.claimed - tot.collected,'GHS')}</b></td></tr></tfoot></table></div></div><div class="panel"><h2>Breakdown by ${mode==='customer'?'Customer':'Branch / Unit'}</h2><div class="table-wrap"><table><thead><tr><th>${mode==='customer'?'Customer':'Branch / Unit'}</th><th>No. of Claims</th><th>Claimed</th><th>Collected</th><th>Rejected</th><th>Outstanding</th></tr></thead><tbody>${breakdown.map(r=>`<tr><td>${escapeHtml(r.name)}</td><td>${r.count}</td><td>${fmtMoney(r.claimed,r.currency)}</td><td>${fmtMoney(r.collected,r.currency)}</td><td style="color:#b91c1c">${fmtMoney(r.rejected,r.currency)}</td><td><b>${fmtMoney(r.claimed - r.collected,r.currency)}</b></td></tr>`).join('')||'<tr><td colspan="6" class="empty">No data</td></tr>'}</tbody></table></div><button onclick="window.print()" style="margin-top:12px">Print / Save as PDF</button> <button id="exportSummaryExcel" style="margin-top:12px">📊 Export to Excel</button></div>`;
    $('#exportSummaryExcel').onclick=()=>{
      let csv = `Claims Summary per Month\nPeriod,${fromMonth} to ${toMonth}\nBase,${mode==='customer'?'Customer Base':'Unit / Branch Base'}\nCategory Filter,${fCategory||'All Categories'}\n\n`;
      csv += `Category,No of Claims,Claimed,Collected,Rejected,Outstanding\n`;
      byCat.forEach(r=>{ csv += `"${r.cat}",${r.count},${r.claimed.toFixed(2)},${r.collected.toFixed(2)},${r.rejected.toFixed(2)},${(r.claimed-r.collected).toFixed(2)}\n`; });
      csv += `\nMonth,No of Claims,Claimed,Collected,Rejected,Outstanding\n`;
      perMonth.forEach(r=>{ csv += `${r.month},${r.count},${r.claimed.toFixed(2)},${r.collected.toFixed(2)},${r.rejected.toFixed(2)},${(r.claimed-r.collected).toFixed(2)}\n`; });
      csv += `TOTAL,${tot.count},${tot.claimed.toFixed(2)},${tot.collected.toFixed(2)},${tot.rejected.toFixed(2)},${(tot.claimed-tot.collected).toFixed(2)}\n\n`;
      csv += `Breakdown by ${mode==='customer'?'Customer':'Branch'}\nName,No of Claims,Claimed,Collected,Rejected,Outstanding\n`;
      breakdown.forEach(r=>{ csv += `"${r.name}",${r.count},${r.claimed.toFixed(2)},${r.collected.toFixed(2)},${r.rejected.toFixed(2)},${(r.claimed-r.collected).toFixed(2)}\n`; });
      const blob = new Blob(['\uFEFF'+csv], {type:'text/csv;charset=utf-8;'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href=url; a.download=`Claims_Summary_${mode}_${fCategory||'All'}_${fromMonth}_to_${toMonth}.csv`; a.click(); URL.revokeObjectURL(url);
    };
  }
  page('Claims Summary per Month','Summary by month — arranged by Corporate / Private Health Insurance / NHIS',`<div class="panel"><h2>Filter</h2><form id="summaryForm"><label>Report Base<select name="mode"><option value="customer">Customer Base</option><option value="branch">Unit / Branch Base</option></select></label><label>Category<select name="category"><option value="">All Categories</option><option>Corporate</option><option>Private Health Insurance</option><option>NHIS</option></select></label><label>Customer<select name="customer_id"><option value="">All Customers</option>${cs.map(x=>`<option value="${x.id}">${escapeHtml(x.name)} - ${escapeHtml(x.category||'Corporate')}</option>`).join('')}</select></label><label>Branch / Unit<select name="branch_id"><option value="">All Branches</option>${br.map(x=>`<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('')}</select></label><label>From Month<input name="fromMonth" type="month" value="${firstMonth}" required></label><label>To Month<input name="toMonth" type="month" value="${lastMonth}" required></label><button>Generate Summary</button></form></div><div id="summaryResult"></div>`);
  render('customer', firstMonth, lastMonth, '', '', '');
  $('#summaryForm').onsubmit=e=>{
    e.preventDefault();
    const f=Object.fromEntries(new FormData(e.target));
    if(f.fromMonth > f.toMonth){ alert('From Month cannot be after To Month'); return; }
    render(f.mode, f.fromMonth, f.toMonth, f.customer_id, f.branch_id, f.category);
  };
}
const IMPORT_BRANCHES = ['ASHAIMAN','MEDICAL MALL','MICHEL CAMP','TEMA','AFENYO','ADJEI KOJO','TAKORADI'];
const MONTH_MAP = {JANUARY:'2026-01',FEBRUARY:'2026-02',MARCH:'2026-03',APRIL:'2026-04',MAY:'2026-05',JUNE:'2026-06',JULY:'2026-07',AUGUST:'2026-08',SEPTEMBER:'2026-09',OCTOBER:'2026-10',NOVEMBER:'2026-11',DECEMBER:'2026-12'};
let importParsed = {claims:[], collections:[], adjudications:[], customers:new Map(), warnings:[]};
function cleanName(s){ return String(s||'').trim().replace(/\s+/g,' '); }
function monthFromFilename(name){
  const up = String(name||'').toUpperCase();
  for(const k in MONTH_MAP){ if(up.includes(k)) return MONTH_MAP[k]; }
  return null;
}
function normNum(v){
  if(v===null||v===undefined||v==='') return 0;
  const n = Number(String(v).replace(/,/g,'').replace(/[^0-9.\-]/g,''));
  return isNaN(n)?0:n;
}
function findHeaderRow(rows, needle){
  for(let i=0;i<Math.min(rows.length,15);i++){
    const row = rows[i]||[];
    if(row.some(c=>String(c||'').toUpperCase().includes(needle))) return i;
  }
  return -1;
}
function parseSummarySheet(rows, sheetName, month, outClaims){
  const upperSheet = String(sheetName||'').toUpperCase();
  if(upperSheet.includes('TAKORADI')){
    const hr = findHeaderRow(rows,'INS');
    if(hr<0) return;
    const header = rows[hr]||[];
    let nameCol=-1, amtCol=-1;
    header.forEach((c,idx)=>{ const t=String(c||'').toUpperCase(); if(t.includes('INS')||t.includes('COY')) nameCol=idx; if(t.includes('TOTAL')) amtCol=idx; });
    if(nameCol<0) nameCol=2; if(amtCol<0) amtCol=3;
    for(let r=hr+1;r<rows.length;r++){
      const row=rows[r]||[];
      const name=cleanName(row[nameCol]);
      if(!name||name.toUpperCase().includes('TOTAL')||/^\d+$/.test(name)) continue;
      const amt=normNum(row[amtCol]);
      if(amt>0) outClaims.push({customer:name, category:'Corporate', branch:'TAKORADI', month, amount:amt, attendance: normNum(row[amtCol+1]||0)});
    }
    return;
  }
  if(upperSheet.includes('NHIS')){
    const hr = findHeaderRow(rows,'ASHAIMAN');
    if(hr<0) return;
    const header = rows[hr]||[];
    for(let r=hr+1;r<Math.min(rows.length, hr+6);r++){
      const row=rows[r]||[];
      const nums = row.map(normNum).filter(n=>n>0);
      if(nums.length>=3){
        IMPORT_BRANCHES.forEach(b=>{
          let col=-1;
          header.forEach((c,idx)=>{ if(String(c||'').toUpperCase().trim()===b) col=idx; });
          if(col>=0){
            const amt=normNum(row[col]);
            if(amt>0) outClaims.push({customer:'NHIS', category:'NHIS', branch:b, month, amount:amt, attendance: normNum(row[col+1]||0)});
          }
        });
        return;
      }
    }
    return;
  }
  const hr = findHeaderRow(rows,'ASHAIMAN');
  if(hr<0) return;
  const header = rows[hr]||[];
  let compCol=-1;
  header.forEach((c,idx)=>{ const t=String(c||'').toUpperCase(); if(t.includes('COMPAN')||t.includes('INS')||t.includes('COY')) compCol=idx; });
  if(compCol<0) compCol=2;
  const cat = upperSheet.includes('PRIVATE') ? 'Private Health Insurance' : 'Corporate';
  for(let r=hr+1;r<rows.length;r++){
    const row=rows[r]||[];
    const name=cleanName(row[compCol]);
    if(!name) continue;
    const upName=name.toUpperCase();
    if(upName.includes('TOTAL')||upName.includes('PERCENT')||upName==='COMPANIES') continue;
    if(/^\d+$/.test(name)) continue;
    IMPORT_BRANCHES.forEach(b=>{
      let col=-1;
      header.forEach((c,idx)=>{ if(String(c||'').toUpperCase().trim()===b) col=idx; });
      if(col<0) return;
      const amt=normNum(row[col]);
      if(amt>0) outClaims.push({customer:name, category:cat, branch:b, month, amount:amt, attendance: normNum(row[col+1]||0)});
    });
  }
}
function parseCollectionsSheet(rows, outColls, outAdjs){
  let dateRow=-1, labelRow=-1;
  for(let i=0;i<Math.min(rows.length,15);i++){
    const row=rows[i]||[];
    if(row.some(c=>String(c||'').includes('2026-'))) dateRow=i;
    if(row.some(c=>String(c||'').toUpperCase()==='CLAIMED')) labelRow=i;
  }
  if(dateRow<0||labelRow<0) return;
  const dates = rows[dateRow]||[];
  const labels = rows[labelRow]||[];
  const monthCols=[];
  for(let c=0;c<labels.length;c++){
    if(String(labels[c]||'').toUpperCase().trim()==='CLAIMED'){
      const dStr=String(dates[c]||'');
      const m = dStr.slice(0,7);
      if(m && /2026-\d\d/.test(m)) monthCols.push({month:m, claimedCol:c, receivedCol:c+1, rejectedCol:c+2});
    }
  }
  for(let r=Math.max(dateRow,labelRow)+1;r<rows.length;r++){
    const row=rows[r]||[];
    const name=cleanName(row[2]);
    if(!name) continue;
    const up=name.toUpperCase();
    if(up.includes('GRAND TOTAL')) continue;
    if(up.includes('PRIVATE HEALTH INSURANCE') && name.length>25) continue;
    if(up.includes('CORPORATE COMPANIES')) continue;
    const custName = (up==='NHIS') ? 'NHIS' : name;
    const cat = (custName==='NHIS') ? 'NHIS' : (r<25 ? 'Private Health Insurance' : 'Corporate');
    monthCols.forEach(mc=>{
      const claimed=normNum(row[mc.claimedCol]);
      const received=normNum(row[mc.receivedCol]);
      const rejected=normNum(row[mc.rejectedCol]);
      if(received!==0) outColls.push({customer:custName, category:cat, month:mc.month, amount:received, claimedForRef:claimed});
      if(rejected!==0) outAdjs.push({customer:custName, category:cat, month:mc.month, claimed:claimed, rejected:rejected});
    });
  }
}
async function importView(){
  if(!isAdmin()){
    page('Import Excel','Only Admin can import — to protect your data',`<div class="panel"><p>Only an <b>Admin</b> account can import Excel files. Please sign in as Admin.</p></div>`);
    return;
  }
  page('Import Excel','Load your 9 Monthly Summary files + 1 Collections file — preview first, then confirm',`<div class="panel"><h2>Step 1 — Select all 10 files</h2><p class="muted">Select the 9 files: JANUARY … SEPTEMBER Summary + the file named <b>CLAIMS_COLLECTION_DATA_FOR_UPLOAD.xlsx</b><br>Hold Ctrl (or Cmd) to select many files at once.</p><input type="file" id="importFiles" accept=".xlsx,.xls,.csv" multiple style="padding:12px;border:1px dashed #0f2a4a;border-radius:10px"><p class="muted">Rules: Summary files → Claims only. Collections file → Received = Collections, Rejected = Adjudication. Claimed in Collections file is ignored. Q1/Q2/Q3/Q4/Year totals ignored.</p><div id="importPreview"></div><div id="importActions" style="display:none;margin-top:12px"><button id="confirmImportBtn" class="btn-teal">✅ Confirm Import — Save to App</button> <button id="cancelImportBtn" class="ghost">Cancel</button></div></div><div class="panel"><h2>What will happen</h2><ul><li>Customers created automatically from company names</li><li>7 Branches created: Ashaiman, Medical Mall, Michel Camp, Tema, Afenyo, Adjei Kojo, Takoradi</li><li>Claims: 1 per Company + Branch + Month where amount &gt; 0</li><li>Collections: 1 per Customer + Month where Received ≠ 0, Branch = All Branches, Date = end of month</li><li>Adjudication: 1 per Customer + Month where Rejected ≠ 0</li><li>If you run import twice, it will create duplicates — import once only</li></ul></div>`);
  const input = $('#importFiles');
  input.onchange = async (e)=>{
    const files = Array.from(e.target.files||[]);
    if(!files.length) return;
    $('#importPreview').innerHTML = '<div class="panel">Reading files… please wait</div>';
    importParsed = {claims:[], collections:[], adjudications:[], customers:new Map(), warnings:[]};
    for(const f of files){
      try{
        const buf = await f.arrayBuffer();
        const wb = XLSX.read(buf, {type:'array'});
        const isColl = f.name.toUpperCase().includes('COLLECTION') || f.name.toUpperCase().includes('CLAIMS_COLLECTION');
        if(isColl){
          const ws = wb.Sheets[wb.SheetNames[0]];
          const rows = XLSX.utils.sheet_to_json(ws, {header:1, raw:true});
          parseCollectionsSheet(rows, importParsed.collections, importParsed.adjudications);
        } else {
          const month = monthFromFilename(f.name);
          if(!month){ importParsed.warnings.push(f.name + ' — month not found in filename, skipped'); continue; }
          for(const sn of wb.SheetNames){
            if(sn.toUpperCase().includes('SUMMARY') && !sn.toUpperCase().includes('PRIVATE') && !sn.toUpperCase().includes('CORP') && !sn.toUpperCase().includes('NHIS')) continue;
            const ws = wb.Sheets[sn];
            const rows = XLSX.utils.sheet_to_json(ws, {header:1, raw:true});
            parseSummarySheet(rows, sn, month, importParsed.claims);
          }
        }
      }catch(err2){ importParsed.warnings.push(f.name + ' — could not read: ' + err2.message); }
    }
    const seen = new Set(); const dedup=[];
    importParsed.claims.forEach(c=>{ const k=c.customer+'|'+c.branch+'|'+c.month+'|'+c.amount; if(!seen.has(k)){seen.add(k); dedup.push(c);} });
    importParsed.claims = dedup;
    const totClaims = importParsed.claims.reduce((s,x)=>s+Number(x.amount),0);
    const totColl = importParsed.collections.reduce((s,x)=>s+Number(x.amount),0);
    const totRej = importParsed.adjudications.reduce((s,x)=>s+Number(x.rejected),0);
    const custSet = new Set([...importParsed.claims.map(x=>x.customer), ...importParsed.collections.map(x=>x.customer), ...importParsed.adjudications.map(x=>x.customer)]);
    const byMonth = {};
    importParsed.claims.forEach(c=>{ byMonth[c.month]=(byMonth[c.month]||0)+Number(c.amount); });
    const monthRows = Object.keys(byMonth).sort().map(m=>`<tr><td>${m}</td><td>${importParsed.claims.filter(x=>x.month===m).length}</td><td>${fmtMoney(byMonth[m],'GHS')}</td><td>${fmtMoney(importParsed.collections.filter(x=>x.month===m).reduce((s,y)=>s+Number(y.amount),0),'GHS')}</td><td>${fmtMoney(importParsed.adjudications.filter(x=>x.month===m).reduce((s,y)=>s+Number(y.rejected),0),'GHS')}</td></tr>`).join('');
    $('#importPreview').innerHTML = `<div class="panel"><h2>Preview — Check before you Confirm</h2><div class="grid"><div class="card"><small>Customers found</small><strong>${custSet.size}</strong></div><div class="card"><small>Claims to create</small><strong>${importParsed.claims.length}</strong><br>${fmtMoney(totClaims,'GHS')}</div><div class="card"><small>Collections to create</small><strong>${importParsed.collections.length}</strong><br>${fmtMoney(totColl,'GHS')}</div><div class="card"><small>Adjudications to create</small><strong>${importParsed.adjudications.length}</strong><br>Rejected: ${fmtMoney(totRej,'GHS')}</div></div><div class="table-wrap"><table><thead><tr><th>Month</th><th>Claims</th><th>Claims Amount</th><th>Collections</th><th>Rejected</th></tr></thead><tbody>${monthRows}</tbody></table></div>${importParsed.warnings.length?`<p class="err-box">${importParsed.warnings.join('<br>')}</p>`:''}<p class="muted">If totals look right, tap Confirm Import below. If not, re-select files — nothing is saved until you Confirm.</p></div>`;
    $('#importActions').style.display='block';
    $('#cancelImportBtn').onclick=()=>{ importParsed={claims:[],collections:[],adjudications:[],customers:new Map(),warnings:[]}; $('#importPreview').innerHTML=''; $('#importActions').style.display='none'; input.value=''; };
    $('#confirmImportBtn').onclick=async ()=>{
      if(!confirm('Import ' + importParsed.claims.length + ' claims + ' + importParsed.collections.length + ' collections + ' + importParsed.adjudications.length + ' adjudications? This cannot be undone in one tap. Continue?')) return;
      $('#confirmImportBtn').textContent='Importing… please wait, do not close';
      $('#confirmImportBtn').disabled=true;
      try{
        await doImportSave();
        alert('Import complete! Go to Dashboard to see totals.');
        await view('dashboard');
      }catch(err2){ alert('Import stopped: ' + err2.message); $('#confirmImportBtn').textContent='✅ Confirm Import — Save to App'; $('#confirmImportBtn').disabled=false; }
    };
  };
}
async function doImportSave(){
  const branchMap={};
  for(const bName of IMPORT_BRANCHES){
    let res1 = await supabaseClient.from('branches').select('*').ilike('name', bName).maybeSingle();
    let ex = res1.data;
    if(!ex){
      const resIns = await supabaseClient.from('branches').insert({name: bName.split(' ').map(w=>w.charAt(0)+w.slice(1).toLowerCase()).join(' '), code: bName.slice(0,4), location: bName}).select().single();
      ex=resIns.data;
    }
    branchMap[bName]=ex.id;
  }
  const custMap={};
  const allCust = [...new Map([...importParsed.claims, ...importParsed.collections, ...importParsed.adjudications].map(x=>[x.customer.toLowerCase(), x])).values()];
  for(const c of allCust){
    const clean = cleanName(c.customer);
    let resC = await supabaseClient.from('customers').select('*').ilike('name', clean).maybeSingle();
    let ex = resC.data;
    if(!ex){
      const code = clean.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,8) || 'CUST';
      const resIns = await supabaseClient.from('customers').insert({code: code + '-' + Math.floor(Math.random()*1000), name: clean, category: c.category||'Corporate', currency:'GHS', opening_balance:0, credit_days:30}).select().single();
      if(resIns.error) throw resIns.error;
      ex=resIns.data;
    }
    custMap[clean.toLowerCase()]=ex.id;
  }
  for(let i=0;i<importParsed.claims.length;i+=100){
    const batch = importParsed.claims.slice(i,i+100).map(c=>{
      const branchId = branchMap[c.branch.toUpperCase()];
      const custId = custMap[cleanName(c.customer).toLowerCase()];
      return {branch_id:branchId, customer_id:custId, claim_month: c.month+'-01', reference: `IMP-${c.month}-${cleanName(c.customer).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10)}-${c.branch.toUpperCase().replace(/[^A-Z0-9]/g,'')}`, submitted_at: c.month+'-15', amount: Number(c.amount), status:'Submitted', notes: `Imported from Summary file. Attendance: ${c.attendance||0}`, created_by: currentUser.id};
    });
    const res = await supabaseClient.from('claims').insert(batch);
    if(res.error) throw res.error;
  }
  for(let i=0;i<importParsed.collections.length;i+=100){
    const batch = importParsed.collections.slice(i,i+100).map(c=>{
      const custId = custMap[cleanName(c.customer).toLowerCase()];
      const parts = c.month.split('-').map(Number);
      const lastDay = new Date(parts[0], parts[1], 0).getDate();
      const dateStr = `${c.month}-${String(lastDay).padStart(2,'0')}`;
      return {branch_id:null, customer_id:custId, received_at: dateStr, amount: Number(c.amount), method:'BANK_TRANSFER', reference: `COLL-${c.month}-${cleanName(c.customer).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10)}`, notes:'Imported from Collections file - Received', created_by: currentUser.id};
    });
    const res = await supabaseClient.from('collections').insert(batch);
    if(res.error) throw res.error;
  }
  for(let i=0;i<importParsed.adjudications.length;i+=100){
    const batch = importParsed.adjudications.slice(i,i+100).map(c=>{
      const custId = custMap[cleanName(c.customer).toLowerCase()];
      const parts = c.month.split('-').map(Number);
      const lastDay = new Date(parts[0], parts[1], 0).getDate();
      const dateStr = `${c.month}-${String(lastDay).padStart(2,'0')}`;
      return {branch_id: null, customer_id:custId, claim_reference: `IMP-${c.month}-${cleanName(c.customer).toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,10)}`, claim_month: c.month+'-01', submitted_at: c.month+'-15', claimed_amount: Number(c.claimed||0), rejected_amount: Number(c.rejected), reason:'Per Collections file', adjudicated_at: dateStr, created_by: currentUser.id};
    });
    let res = await supabaseClient.from('adjudications').insert(batch);
    if(res.error){
      const batch2 = batch.map(b=>{ const {branch_id, ...rest}=b; return rest; });
      const r2 = await supabaseClient.from('adjudications').insert(batch2);
      if(r2.error) throw r2.error;
    }
  }
  await logAudit(`IMPORTED ${importParsed.claims.length} claims, ${importParsed.collections.length} collections, ${importParsed.adjudications.length} adjudications from Excel by ${profile.full_name}`,'import','bulk');
}
// ===== AI VET =====
async function rulesView(){
  let rules=[]; try{ const {data}=await supabaseClient.from('insurer_rules').select('*').order('created_at',{ascending:false}); rules=data||[]; }catch(e){}
  page('Insurer Rules','Upload Exclusion List / Circular - AI extracts rules. You approve.',`<div class="panel"><h2>📤 Upload Exclusion List / Circular</h2><p class="muted">Upload PDF, Excel, CSV, TXT. AI reads it and makes rules. You approve before saving.</p><label>Insurer Name <input id="uploadInsurer" placeholder="e.g. Acacia"></label><label>Select File <input id="ruleFile" type="file" accept=".pdf,.xlsx,.xls,.csv,.txt"></label><button class="primary" id="uploadBtn">Upload & Extract Rules With AI</button><div class="form-message" id="uploadMsg"></div><div id="previewRules"></div></div><div class="panel"><h2>Add Rule Manually</h2><form id="manualRuleForm"><label>Insurer<input name="insurer_name" required placeholder="Acacia"></label><label>Rule Type<select name="rule_type"><option value="EXCLUDED">Excluded Item</option><option value="REQUIRES_DIAGNOSIS">Requires Diagnosis</option><option value="MAX_AMOUNT">Max Amount / Tariff</option></select></label><label>Item<input name="item_text" required placeholder="Vitamin C Injection"></label><label>Message<input name="message" required placeholder="Excluded by Acacia Circular"></label><button class="primary" type="submit">Save Rule</button></form></div><div class="panel"><h2>Active Rules (${rules.length})</h2><div class="table-wrap"><table><thead><tr><th>Insurer</th><th>Type</th><th>Item</th><th>Message</th><th>Action</th></tr></thead><tbody>${rules.map(r=>`<tr><td>${escapeHtml(r.insurer_name)}</td><td>${escapeHtml(r.rule_type)}</td><td>${escapeHtml(r.item_text)}</td><td>${escapeHtml(r.message)}</td><td><button class="ghost del-rule" data-id="${r.id}">Delete</button></td></tr>`).join('')||'<tr><td colspan="5" class="empty">No rules yet</td></tr>'}</tbody></table></div></div>`);
  $('#manualRuleForm').onsubmit=async e=>{ e.preventDefault(); const f=Object.fromEntries(new FormData(e.target)); const {error}=await supabaseClient.from('insurer_rules').insert({insurer_name:f.insurer_name.trim(),rule_type:f.rule_type,item_text:f.item_text.trim(),message:f.message.trim(),is_active:true}); if(error) alert(error.message); else rulesView(); };
  document.querySelectorAll('.del-rule').forEach(b=>b.onclick=async()=>{ await supabaseClient.from('insurer_rules').delete().eq('id',b.dataset.id); rulesView(); });
  $('#uploadBtn').onclick=async()=>{ const insurer=$('#uploadInsurer').value.trim(); const file=$('#ruleFile').files[0]; const msg=$('#uploadMsg'); if(!insurer){ msg.textContent='Enter Insurer Name first'; return; } if(!file){ msg.textContent='Select a file first'; return; } msg.textContent='Reading file...'; try{ const text=await readFileText(file); msg.textContent='AI is reading circular... 5-10 secs'; const extracted=await extractRulesWithGemini(insurer,text); if(!extracted.length){ msg.textContent='No rules found. Try manual form.'; return; } msg.textContent=`✅ Found ${extracted.length} rules. Review and Approve:`; $('#previewRules').innerHTML=`<div class="table-wrap"><table><thead><tr><th>Type</th><th>Item</th><th>Message</th></tr></thead><tbody>${extracted.map(r=>`<tr><td>${escapeHtml(r.rule_type)}</td><td>${escapeHtml(r.item_text)}</td><td>${escapeHtml(r.message)}</td></tr>`).join('')}</tbody></table></div><button class="primary" id="approveAll">✅ Approve All & Save ${extracted.length} Rules</button>`; $('#approveAll').onclick=async()=>{ const toSave=extracted.map(r=>({insurer_name:insurer,rule_type:r.rule_type,item_text:r.item_text,message:r.message,is_active:true})); const {error}=await supabaseClient.from('insurer_rules').insert(toSave); if(error) msg.textContent=error.message; else { alert(`${toSave.length} rules saved for ${insurer}`); rulesView(); } }; }catch(e){ msg.textContent='❌ '+e.message; } };
}
async function vetView(){
  const cs=await getCustomers();
  page('AI Vet Claim','Check a claim against Insurer Rules before you submit it',`<div class="panel"><h2>🔍 Vet a Claim</h2><form id="vetForm"><label>Customer / Insurer<select name="customer_id" required>${cs.map(x=>`<option value="${x.id}">${escapeHtml(x.name)} - ${escapeHtml(x.category||'Corporate')}</option>`).join('')}</select></label><label>Claim Items / Description <span class="muted">Type each item on a new line, e.g. Vitamin C Injection - GHS 150</span><textarea name="items" rows="6" required placeholder="Vitamin C Injection\nConsultation - GHS 200\nLab - Malaria Test"></textarea></label><label>Total Amount<input name="amount" type="number" step="0.01" required></label><button class="primary" type="submit">Vet With AI + Rules</button></form><div id="vetResult" style="margin-top:16px"></div></div>`);
  $('#vetForm').onsubmit=async e=>{ e.preventDefault(); const f=Object.fromEntries(new FormData(e.target)); const cust=cs.find(c=>c.id===f.customer_id); $('#vetResult').innerHTML='<div class="panel">Vetting... checking rules + AI...</div>'; try{ let rules=[]; try{ const {data}=await supabaseClient.from('insurer_rules').select('*').eq('insurer_name',cust.name).eq('is_active',true); rules=data||[]; }catch(_){} let ruleHits=[]; const text=(f.items||'').toLowerCase(); rules.forEach(r=>{ if(r.item_text && text.includes(r.item_text.toLowerCase())) ruleHits.push(r); }); let aiText=''; try{ aiText=await vetWithGemini(cust.name,f.items,f.amount,rules); }catch(err){ aiText='AI check skipped: '+err.message; } $('#vetResult').innerHTML=`<div class="panel"><h2>Result for ${escapeHtml(cust.name)}</h2>${ruleHits.length?`<div class="err-box">⛔ RULE HIT (${ruleHits.length}):<br>${ruleHits.map(r=>escapeHtml(r.item_text)+' — '+escapeHtml(r.message)).join('<br>')}</div>`:`<div class="success">✅ No direct rule hit from your saved Insurer Rules</div>`}<h3>AI Opinion</h3><p style="white-space:pre-wrap">${escapeHtml(aiText)}</p></div>`; }catch(err){ $('#vetResult').innerHTML=`<div class="err-box">${escapeHtml(err.message)}</div>`; } };
}
async function vetWithGemini(insurer,items,amount,rules){
  const key=localStorage.getItem('gemini_api_key')||''; if(!key) throw new Error('No Gemini key. Go to AI Settings first.');
  const prompt=`You are a Ghana health insurance claims auditor. Insurer: ${insurer}. Claim items:\n${items}\nTotal: ${amount}\nSaved rules: ${JSON.stringify(rules)}\nList: 1) Likely EXCLUDED items 2) Missing diagnosis/docs 3) Overpriced items 4) Verdict: APPROVE / FIX / REJECT + 1 line reason. Keep short.`;
  const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${key}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.1,maxOutputTokens:1500}})}); const j=await res.json(); if(j.error) throw new Error(j.error.message); return j.candidates?.[0]?.content?.parts?.[0]?.text||'No AI response';
}
async function readFileText(file){
  const name=file.name.toLowerCase();
  if(name.endsWith('.pdf')){
    const buf=await file.arrayBuffer();
    const lib=window['pdf'+'jsLib'];
    const pdf=await lib.getDocument({data:buf}).promise;
    let out='';
    for(let i=1;i<=pdf.numPages;i++){ const p=await pdf.getPage(i); const tc=await p.getTextContent(); out+=tc.items.map(it=>it.str).join(' ')+'\n'; }
    return out.slice(0,20000);
  }
  if(name.endsWith('.xlsx')||name.endsWith('.xls')){
    const buf=await file.arrayBuffer(); const wb=XLSX.read(buf,{type:'array'}); let out=''; wb.SheetNames.forEach(sn=>{ out+=`Sheet ${sn}:\n`+XLSX.utils.sheet_to_csv(wb.Sheets[sn])+'\n'; }); return out.slice(0,20000);
  }
  return (await file.text()).slice(0,20000);
}
async function extractRulesWithGemini(insurer,text){ const key=localStorage.getItem('gemini_api_key')||''; if(!key) throw new Error('No Gemini key. Go to AI Settings first.'); const prompt=`You are a claims auditor. Insurer: ${insurer}.\nRead this circular and extract ONLY rules.\nTEXT:\n${text}\nRETURN ONLY JSON ARRAY, NO explanation.\nFormat: [{"rule_type":"EXCLUDED or REQUIRES_DIAGNOSIS or MAX_AMOUNT","item_text":"short item","message":"short, max 10 words"}]`; const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${key}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.1,maxOutputTokens:2000}})}); const j=await res.json(); if(j.error) throw new Error(j.error.message); let txt=j.candidates?.[0]?.content?.parts?.[0]?.text||'[]'; txt=txt.replace(/```json|```/g,'').trim(); const arr=JSON.parse(txt); return Array.isArray(arr)?arr.slice(0,50):[]; }
function aiSettingsView(){ const savedKey=localStorage.getItem('gemini_api_key')||''; page('AI Settings','Gemini Free - Key stays on this device only.',`<div class="panel"><h2>Gemini Free API Key</h2><p class="muted">Get free key at aistudio.google.com/apikey - paste once, it stays on this device.</p><label>Paste Gemini API Key here<input id="geminiKey" type="password" value="${escapeHtml(savedKey)}" placeholder="AIzaSy..."></label><label><input type="checkbox" id="showKey"> Show key</label><br><button class="primary" id="saveKey">Save Key</button> <button class="ghost" id="testKey">Test Connection</button><div class="form-message" id="keyMsg"></div></div>`); $('#showKey').onchange=e=>{ $('#geminiKey').type=e.target.checked?'text':'password'; }; $('#saveKey').onclick=()=>{ const k=$('#geminiKey').value.trim(); if(!k.startsWith('AIza')){ $('#keyMsg').textContent='Must start with AIza'; return; } localStorage.setItem('gemini_api_key',k); $('#keyMsg').textContent='✅ Key saved on this device only.'; }; $('#testKey').onclick=async()=>{ const k=$('#geminiKey').value.trim(); $('#keyMsg').textContent='Testing...'; try{ const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${k}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:"Return ONLY this JSON: {\"ok\":true}"}]}]})}); const j=await r.json(); if(j.candidates) $('#keyMsg').textContent='✅ Connected to Gemini Free'; else $('#keyMsg').textContent='❌ Failed: '+(j.error?.message||'Check key'); }catch(e){ $('#keyMsg').textContent='❌ Failed: '+e.message; } }; }
init();
