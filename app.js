if (window.__claimsAppLoaded) { console.warn('app.js loaded twice - ignoring second load'); }
window.__claimsAppLoaded = true;

const $ = (s) => document.querySelector(s);
const escapeHtml = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtMoney = (v, currency='GHS') => { const n=Number(v||0); try{return new Intl.NumberFormat(undefined,{style:'currency',currency}).format(n)}catch{return `${currency} ${n.toFixed(2)}`;} };

const DEFAULT_URL = "https://eonrqjwyfrsiddkfheea.supabase.co";
const DEFAULT_KEY = "sb_publishable_koBDDDSK9h0_q6YsWvWCwQ_tKUKGBNk";

let supabaseClient, session, currentUser, profile, currentView='dashboard', customersCache=[], branchesCache=[];
let config = null;
function show(id){ for(const x of ['setup','login','workspace']) { const el = $('#'+x); if(el) el.hidden = x!==id; } }
function message(el, text, error=false){el.textContent=text;el.className=error?'error':'success';}
async function connect(url,key){
 config={url,key}; localStorage.setItem('cb_supabase_config',JSON.stringify(config));
 supabaseClient=window.supabase.createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
 const {data:{session:s}}=await supabaseClient.auth.getSession(); session=s;
 if(session) await enterWorkspace(); else show('login');
}
async function init(){
 const saved=localStorage.getItem('cb_supabase_config');
 if(saved){
   try{config=JSON.parse(saved);await connect(config.url,config.key);return;}catch(e){localStorage.removeItem('cb_supabase_config');}
 }
 await connect(DEFAULT_URL, DEFAULT_KEY);
}
const setupFormEl = $('#setupForm');
if(setupFormEl) setupFormEl.addEventListener('submit',async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));try{await connect(f.url.replace(/\/$/,''),f.key.trim())}catch(err){alert(err.message)}});
$('#loginForm').addEventListener('submit',async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));$('#loginError').textContent='';const {data,error}=await supabaseClient.auth.signInWithPassword({email:f.email,password:f.password});if(error){$('#loginError').textContent=error.message;return;}session=data.session;await enterWorkspace();});
$('#logout').addEventListener('click',async()=>{await supabaseClient.auth.signOut();session=null;profile=null;show('login');$('#who').textContent='';});
async function enterWorkspace(){
 const {data:{user}, error} = await supabaseClient.auth.getUser();if(error||!user){show('login');return;}
 const {data:p, error:pe} = await supabaseClient.from('profiles').select('*').eq('id',user.id).single();
 if(pe||!p||!p.active){await supabaseClient.auth.signOut();$('#loginError').textContent='Your staff account is inactive or not configured. Contact the administrator.';show('login');return;}
 currentUser=user;profile=p;$('#who').textContent=p.full_name;$('#rolePill').textContent=p.role;$('#usersNav').hidden=p.role!=='admin';$('#auditNav').hidden=p.role!=='admin';$('#logout').hidden=false;show('workspace');await view('dashboard');
}
document.querySelector('nav').addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(!b)return;document.querySelectorAll('nav button').forEach(x=>x.classList.toggle('active',x===b));view(b.dataset.view)});
function page(title,sub,html){$('#pageTitle').textContent=title;$('#pageSub').textContent=sub;$('#content').innerHTML=html;}
async function getCustomers(){const {data,error}=await supabaseClient.from('customers').select('*').eq('active',true).order('name');if(error)throw error;customersCache=data||[];return customersCache;}
async function getBranches(){const {data,error}=await supabaseClient.from('branches').select('*').eq('active',true).order('name');if(error){branchesCache=[];return [];}branchesCache=data||[];return branchesCache;}
async function view(name){currentView=name;$('#content').innerHTML='<div class="panel">Loading records…</div>';try{
 if(name==='dashboard') return await dashboard();
 if(name==='customers') return await customersView();
 if(name==='branches') return await branchesView();
 if(name==='claims') return await claimsView();
 if(name==='collections') return await collectionsView();
 if(name==='reports') return await reportsView();
 if(name==='statement') return await statementView();
 if(name==='users') return await usersView();
 if(name==='audit') return await auditView();
 }catch(err){$('#content').innerHTML=`<div class="panel error">${escapeHtml(err.message||'Unable to load records')}</div>`;}}
async function dashboard(){
 const [cs,cl,co,br]=await Promise.all([getCustomers(),supabaseClient.from('claims').select('id,amount,status,customer_id,branch_id'),supabaseClient.from('collections').select('id,amount,customer_id,branch_id'),getBranches()]);
 if(cl.error)throw cl.error;if(co.error)throw co.error;
 const claims=cl.data||[],cols=co.data||[];
 const totalClaims=claims.reduce((s,x)=>s+Number(x.amount),0),totalCollected=cols.reduce((s,x)=>s+Number(x.amount),0);
 const byBranch = br.map(b=>{
   const c = claims.filter(x=>x.branch_id===b.id).reduce((s,x)=>s+Number(x.amount),0);
   const col = cols.filter(x=>x.branch_id===b.id).reduce((s,x)=>s+Number(x.amount),0);
   return `<tr><td>${escapeHtml(b.name)}</td><td>${fmtMoney(c,'GHS')}</td><td>${fmtMoney(col,'GHS')}</td><td><b>${fmtMoney(c-col,'GHS')}</b></td></tr>`;
 }).join('');
 page('Dashboard','A shared view of your company’s customer accounts',`<div class="grid"><div class="card"><small>Active customers</small><strong>${cs.length}</strong></div><div class="card"><small>Branches / Units</small><strong>${br.length}</strong></div><div class="card"><small>Claims registered</small><strong>${claims.length}</strong></div><div class="card"><small>Collections recorded</small><strong>${cols.length}</strong></div></div><div class="panel"><h2>Welcome, ${escapeHtml(profile.full_name)}</h2><p>All active staff accounts share the same customer, claim and collection records.</p><div class="two-col"><div><span class="muted">Total claims entered</span><h2>${Number(totalClaims).toLocaleString(undefined,{maximumFractionDigits:2})}</h2></div><div><span class="muted">Total collections entered</span><h2>${Number(totalCollected).toLocaleString(undefined,{maximumFractionDigits:2})}</h2></div></div></div><div class="panel"><h2>By Branch / Unit</h2><div class="table-wrap"><table><thead><tr><th>Branch</th><th>Claims</th><th>Collections</th><th>Outstanding</th></tr></thead><tbody>${byBranch || '<tr><td colspan="4" class="empty">No branches yet</td></tr>'}</tbody></table></div></div>`);
}
function formPanel(title,fields,button='Save record'){return `<div class="panel"><h2>${title}</h2><form>${fields}<button>${button}</button><p class="form-message"></p></form></div>`;}
async function branchesView(){
 const br = await getBranches();
 const fields=`<label>Branch / Unit name<input name="name" required placeholder="e.g. Ashaiman"></label><label>Code<input name="code" placeholder="e.g. ASH"></label><label>Location<input name="location" placeholder="e.g. Ashaiman"></label>`;
 page('Branches / Units','Branches that produce claims',`${formPanel('Add a branch / unit',fields,'Save branch')}<h2 class="section-head">Branches (${br.length})</h2><div class="table-wrap"><table><thead><tr><th>Name</th><th>Code</th><th>Location</th><th>Status</th></tr></thead><tbody>${br.map(x=>`<tr><td><b>${escapeHtml(x.name)}</b></td><td>${escapeHtml(x.code||'—')}</td><td>${escapeHtml(x.location||'—')}</td><td>${x.active?'Active':'Inactive'}</td></tr>`).join('')||'<tr><td colspan="4" class="empty">No branches found</td></tr>'}</tbody></table></div>`);
 $('#content form').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));f.name=f.name.trim();const {error}=await supabaseClient.from('branches').insert(f);if(error){message(e.target.querySelector('.form-message'),error.message,true);return;}await branchesView();};
}
async function customersView(){
 const cs=await getCustomers();
 const fields=`<label>Customer code<input name="code" required maxlength="40"></label><label>Customer name<input name="name" required></label><label>Category<input name="category" value="Corporate"></label><label>Contact person<input name="contact"></label><label>Phone<input name="phone"></label><label>Email<input name="email" type="email"></label><label>Currency<select name="currency">${['GHS','USD','GBP','EUR','NGN','XOF'].map(x=>`<option>${x}</option>`).join('')}</select></label><label>Opening balance<input name="opening_balance" type="number" min="0" step="0.01" value="0"></label><label>Credit days<input name="credit_days" type="number" min="0" value="30"></label>`;
 page('Customers','Every active staff member can view the full customer register',`${formPanel('Add a customer',fields,'Save customer')}<div class="section-head"><h2>Customer register (${cs.length})</h2><input id="filter" class="search" placeholder="Search customers"></div><div id="customerTable">${customerTable(cs)}</div>`);
 $('#content form').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));f.opening_balance=Number(f.opening_balance);f.credit_days=Number(f.credit_days);f.code=f.code.trim();f.name=f.name.trim();const msg=e.target.querySelector('.form-message');const {error}=await supabaseClient.from('customers').insert(f);if(error){message(msg,error.message,true);return;}await customersView();};
 $('#filter').oninput=e=>$('#customerTable').innerHTML=customerTable(cs.filter(x=>(x.name+' '+x.code+' '+(x.phone||'')).toLowerCase().includes(e.target.value.toLowerCase())));
}
function customerTable(cs){return `<div class="table-wrap"><table><thead><tr><th>Code</th><th>Customer</th><th>Category</th><th>Contact</th><th>Phone</th><th>Currency</th><th>Opening balance</th></tr></thead><tbody>${cs.map(x=>`<tr><td>${escapeHtml(x.code)}</td><td><b>${escapeHtml(x.name)}</b></td><td>${escapeHtml(x.category)}</td><td>${escapeHtml(x.contact||'—')}</td><td>${escapeHtml(x.phone||'—')}</td><td>${escapeHtml(x.currency)}</td><td>${fmtMoney(x.opening_balance,x.currency)}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">No customers found</td></tr>'}</tbody></table></div>`;}
async function claimsView(){
 const [cs,br,{data:rows,error}] = await Promise.all([getCustomers(),getBranches(),supabaseClient.from('claims').select('*,customers(name,code,currency),branches(name)').order('submitted_at',{ascending:false})]);if(error)throw error;
 const fields=`<label>Branch / Unit producing claim<select name="branch_id" required><option value="">Select Branch / Unit</option>${br.map(x=>`<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('')}</select></label><label>Customer<select name="customer_id" required>${cs.map(x=>`<option value="${x.id}">${escapeHtml(x.name)} (${x.currency})</option>`).join('')}</select></label><label>Claim month<input name="claim_month" type="month" required></label><label>Claim reference<input name="reference" required></label><label>Submission date<input name="submitted_at" type="date" required></label><label>Amount<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Status<select name="status"><option>Submitted</option><option>Under review</option><option>Approved</option><option>Part-approved</option><option>Rejected</option><option>Paid</option></select></label><label>Notes<input name="notes"></label>`;
 page('Claims register','Register and track claims against shared customer accounts',`${formPanel('Register a claim',fields,'Save claim')}<div class="section-head"><h2>Claims (${rows.length})</h2><input id="filter" class="search" placeholder="Search claims"></div><div id="claimTable">${claimTable(rows)}</div>`);
 $('#content form').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));if(!f.branch_id){message(e.target.querySelector('.form-message'),'Please select Branch / Unit',true);return;}f.claim_month=f.claim_month+'-01';f.amount=Number(f.amount);f.created_by=currentUser.id;const {error}=await supabaseClient.from('claims').insert(f);if(error){message(e.target.querySelector('.form-message'),error.message,true);return;}await claimsView();};
 $('#filter').oninput=e=>$('#claimTable').innerHTML=claimTable(rows.filter(x=>(x.reference+' '+x.customers?.name+' '+x.branches?.name+' '+x.status).toLowerCase().includes(e.target.value.toLowerCase())));
}
function claimTable(rows){return `<div class="table-wrap"><table><thead><tr><th>Branch</th><th>Month</th><th>Customer</th><th>Reference</th><th>Submitted</th><th>Amount</th><th>Status</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${escapeHtml(x.branches?.name||'—')}</td><td>${escapeHtml(String(x.claim_month).slice(0,7))}</td><td>${escapeHtml(x.customers?.name||'')}</td><td>${escapeHtml(x.reference)}</td><td>${escapeHtml(x.submitted_at)}</td><td>${fmtMoney(x.amount,x.customers?.currency||'GHS')}</td><td>${escapeHtml(x.status)}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">No claims recorded</td></tr>'}</tbody></table></div>`;}
async function collectionsView(){
 const [cs,br,{data:rows,error}] = await Promise.all([getCustomers(),getBranches(),supabaseClient.from('collections').select('*,customers(name,currency),branches(name)').order('received_at',{ascending:false})]);if(error)throw error;
 const fields=`<label>Branch / Unit<select name="branch_id" required><option value="">Select Branch / Unit</option>${br.map(x=>`<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('')}</select></label><label>Customer<select name="customer_id" required>${cs.map(x=>`<option value="${x.id}">${escapeHtml(x.name)} (${x.currency})</option>`).join('')}</select></label><label>Date received<input name="received_at" type="date" required></label><label>Amount<input name="amount" type="number" min="0.01" step="0.01" required></label><label>Payment method<select name="method"><option value="BANK_TRANSFER">Bank transfer</option><option value="CASH">Cash</option><option value="CHEQUE">Cheque</option><option value="MOBILE_MONEY">Mobile money</option><option value="OTHER">Other</option></select></label><label>Payment reference<input name="reference"></label><label>Notes<input name="notes"></label>`;
 page('Collections & receipts','Record payments and issue a sequential receipt number',`${formPanel('Record a collection',fields,'Save collection & issue receipt')}<div class="section-head"><h2>Collections (${rows.length})</h2><input id="filter" class="search" placeholder="Search receipts"></div><div id="collectionTable">${collectionTable(rows)}</div>`);
 $('#content form').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));if(!f.branch_id){message(e.target.querySelector('.form-message'),'Please select Branch / Unit',true);return;}f.amount=Number(f.amount);f.created_by=currentUser.id;const {data,error}=await supabaseClient.from('collections').insert(f).select('receipt_no').single();if(error){message(e.target.querySelector('.form-message'),error.message,true);return;}alert(`Collection saved. Receipt: ${data.receipt_no}`);await collectionsView();};
 $('#filter').oninput=e=>$('#collectionTable').innerHTML=collectionTable(rows.filter(x=>(x.receipt_no+' '+x.reference+' '+x.customers?.name+' '+x.branches?.name).toLowerCase().includes(e.target.value.toLowerCase())));
}
function collectionTable(rows){return `<div class="table-wrap"><table><thead><tr><th>Branch</th><th>Date</th><th>Receipt no.</th><th>Customer</th><th>Method</th><th>Reference</th><th>Amount</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${escapeHtml(x.branches?.name||'—')}</td><td>${escapeHtml(x.received_at)}</td><td><b>${escapeHtml(x.receipt_no||'')}</b></td><td>${escapeHtml(x.customers?.name||'')}</td><td>${escapeHtml(x.method.replace('_',' '))}</td><td>${escapeHtml(x.reference||'—')}</td><td>${fmtMoney(x.amount,x.customers?.currency||'GHS')}</td></tr>`).join('')||'<tr><td colspan="7" class="empty">No collections recorded</td></tr>'}</tbody></table></div>`;}
async function reportsView(){
 const [cs,br,{data:claims,error:ce},{data:cols,error:co}] = await Promise.all([getCustomers(),getBranches(),supabaseClient.from('claims').select('customer_id,amount,status,branch_id'),supabaseClient.from('collections').select('customer_id,amount,branch_id')]);if(ce)throw ce;if(co)throw co;
 const rows=cs.map(c=>{const deb=(claims||[]).filter(x=>x.customer_id===c.id).reduce((s,x)=>s+Number(x.amount),0);const cred=(cols||[]).filter(x=>x.customer_id===c.id).reduce((s,x)=>s+Number(x.amount),0);return {...c,claims:deb,collections:cred,balance:Number(c.opening_balance)+deb-cred};});
 page('Receivables report','Balances are calculated per customer in that customer’s currency',`<div class="panel"><h2>Customer balances</h2><p class="muted">Opening + Claims - Collections. Branches: ${br.map(b=>escapeHtml(b.name)).join(', ')}</p><div class="table-wrap"><table><thead><tr><th>Customer</th><th>Currency</th><th>Opening</th><th>Claims</th><th>Collections</th><th>Outstanding</th></tr></thead><tbody>${rows.map(x=>`<tr><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.currency)}</td><td>${fmtMoney(x.opening_balance,x.currency)}</td><td>${fmtMoney(x.claims,x.currency)}</td><td>${fmtMoney(x.collections,x.currency)}</td><td><b>${fmtMoney(x.balance,x.currency)}</b></td></tr>`).join('')||'<tr><td colspan="6" class="empty">No customer balances</td></tr>'}</tbody></table></div></div>`);
}
async function statementView(){
 const [cs,br]=await Promise.all([getCustomers(),getBranches()]);
 const today=new Date().toISOString().slice(0,10);
 const firstDay=new Date(); firstDay.setDate(1);
 const fromDefault=firstDay.toISOString().slice(0,10);
 page('Statement of Account','Generate a printable Statement of Account for a customer',`<div class="panel"><h2>Generate Statement</h2><form id="stmtForm"><label>Customer<select name="customer_id" required>${cs.map(x=>`<option value="${x.id}">${escapeHtml(x.name)} (${x.currency})</option>`).join('')}</select></label><label>Branch<select name="branch_id"><option value="">All Branches</option>${br.map(x=>`<option value="${x.id}">${escapeHtml(x.name)}</option>`).join('')}</select></label><label>From Date<input name="from" type="date" value="${fromDefault}" required></label><label>To Date<input name="to" type="date" value="${today}" required></label><button>Generate Statement</button></form></div><div id="stmtResult"></div>`);
 $('#stmtForm').onsubmit=async e=>{
   e.preventDefault();
   const f=Object.fromEntries(new FormData(e.target));
   const cust=cs.find(c=>c.id===f.customer_id);
   const branch=br.find(b=>b.id===f.branch_id);
   $('#stmtResult').innerHTML='<div class="panel">Generating...</div>';
   let qClaims=supabaseClient.from('claims').select('*,branches(name)').eq('customer_id',f.customer_id).order('submitted_at');
   let qCols=supabaseClient.from('collections').select('*,branches(name)').eq('customer_id',f.customer_id).order('received_at');
   if(f.branch_id){ qClaims=qClaims.eq('branch_id',f.branch_id); qCols=qCols.eq('branch_id',f.branch_id); }
   const [{data:allClaims},{data:allCols}] = await Promise.all([qClaims,qCols]);
   const from=f.from, to=f.to;
   const beforeClaims=(allClaims||[]).filter(x=>x.submitted_at < from).reduce((s,x)=>s+Number(x.amount),0);
   const beforeCols=(allCols||[]).filter(x=>x.received_at < from).reduce((s,x)=>s+Number(x.amount),0);
   let running=Number(cust.opening_balance)+beforeClaims-beforeCols;
   const opening=running;
   let items=[];
   (allClaims||[]).filter(x=>x.submitted_at>=from && x.submitted_at<=to).forEach(x=>items.push({date:x.submitted_at,desc:`Claim - ${x.reference} (${x.branches?.name||'—'}) - ${x.status}`,debit:Number(x.amount),credit:0}));
   (allCols||[]).filter(x=>x.received_at>=from && x.received_at<=to).forEach(x=>items.push({date:x.received_at,desc:`Collection - Receipt ${x.receipt_no||''} ${x.reference||''} (${x.branches?.name||'—'})`,debit:0,credit:Number(x.amount)}));
   items.sort((a,b)=>a.date.localeCompare(b.date));
   let totalDebit=0,totalCredit=0;
   let rowsHtml=items.map(it=>{ running+=it.debit-it.credit; totalDebit+=it.debit; totalCredit+=it.credit; return `<tr><td>${escapeHtml(it.date)}</td><td>${escapeHtml(it.desc)}</td><td>${it.debit?fmtMoney(it.debit,cust.currency):'—'}</td><td>${it.credit?fmtMoney(it.credit,cust.currency):'—'}</td><td><b>${fmtMoney(running,cust.currency)}</b></td></tr>`;}).join('');
   $('#stmtResult').innerHTML=`<div class="panel" id="printArea"><div style="text-align:center"><h2>NEW CRYSTAL HEALTH SERVICES LTD.</h2><p class="muted">Statement of Account</p></div><div class="two-col"><div><p><b>Customer:</b> ${escapeHtml(cust.name)} (${escapeHtml(cust.code)})<br><b>Currency:</b> ${escapeHtml(cust.currency)}<br><b>Branch:</b> ${branch?escapeHtml(branch.name):'All Branches'}</p></div><div><p><b>Period:</b> ${from} to ${to}<br><b>Generated:</b> ${new Date().toLocaleDateString()}<br><b>By:</b> ${escapeHtml(profile.full_name)}</p></div></div><div class="table-wrap"><table><thead><tr><th>Date</th><th>Description</th><th>Debit (Claims)</th><th>Credit (Collections)</th><th>Balance</th></tr></thead><tbody><tr><td>${from}</td><td>Opening Balance</td><td>—</td><td>—</td><td><b>${fmtMoney(opening,cust.currency)}</b></td></tr>${rowsHtml||'<tr><td colspan="5" class="empty">No transactions in this period</td></tr>'}<tr><td colspan="2"><b>TOTALS</b></td><td><b>${fmtMoney(totalDebit,cust.currency)}</b></td><td><b>${fmtMoney(totalCredit,cust.currency)}</b></td><td><b>${fmtMoney(running,cust.currency)}</b></td></tr></tbody></table></div><p><b>Closing Balance: ${fmtMoney(running,cust.currency)}</b> — Amount outstanding as at ${to}</p><br><p class="muted">Prepared by: ____________________ &nbsp;&nbsp; Checked by: ____________________</p><button onclick="window.print()" style="margin-top:12px">Print / Save as PDF</button></div>`;
 };
}
async function usersView(){
 const {data:users,error} = await supabaseClient.from('profiles').select('id,full_name,role,active,created_at').order('created_at');if(error)throw error;
 const fields=`<label>Staff name<input name="name" required minlength="2"></label><label>Email<input name="email" type="email" required></label><label>Temporary password<input name="password" type="password" required minlength="12"><span class="muted">At least 12 characters. Share securely and ask staff to change it after first sign-in.</span></label><label>Role<select name="role"><option value="staff">Staff</option><option value="admin">Administrator</option></select></label>`;
 page('Staff accounts','Create individual sign-ins for people using the shared company records',`${formPanel('Add a staff account',fields,'Create account')}<p class="muted">Note: Use Supabase Dashboard > Authentication to create staff (Way 1) - the button below needs backend configuration.</p><h2 class="section-head">Team members (${users.length})</h2><div class="table-wrap"><table><thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Access</th></tr></thead><tbody>${users.map(u=>`<tr><td>${escapeHtml(u.full_name)}</td><td>${escapeHtml(u.role)}</td><td>${u.active?'Active':'Inactive'}</td><td>${u.id===currentUser.id?'Current account':`<button class="ghost toggle-user" data-id="${u.id}" data-active="${u.active}">${u.active?'Deactivate':'Activate'}</button>`}</td></tr>`).join('')}</tbody></table></div>`);
 $('#content form').onsubmit=async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));const {data:{session:s}}=await supabaseClient.auth.getSession();const r=await fetch('/.netlify/functions/create-user',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${s.access_token}`},body:JSON.stringify(f)});const d=await r.json();if(!r.ok){message(e.target.querySelector('.form-message'),d.error||'Could not create user',true);return;}alert(`Account created for ${d.email}`);await usersView();};
 document.querySelectorAll('.toggle-user').forEach(b=>b.onclick=async()=>{const {error}=await supabaseClient.from('profiles').update({active:b.dataset.active!=='true'}).eq('id',b.dataset.id);if(error){alert(error.message);return;}await usersView();});
}
async function auditView(){const {data,error}=await supabaseClient.from('audit_logs').select('id,actor_id,action,table_name,record_id,created_at').order('created_at',{ascending:false}).limit(200);if(error)throw error;const ids=[...new Set((data||[]).map(x=>x.actor_id).filter(Boolean))];let names={};if(ids.length){const {data:ps}=await supabaseClient.from('profiles').select('id,full_name').in('id',ids);(ps||[]).forEach(p=>names[p.id]=p.full_name);}
 page('Audit trail','Recent changes to shared customer, claim and collection records',`<div class="table-wrap"><table><thead><tr><th>Date & time</th><th>Staff member</th><th>Action</th><th>Record type</th><th>Record ID</th></tr></thead><tbody>${(data||[]).map(x=>`<tr><td>${new Date(x.created_at).toLocaleString()}</td><td>${escapeHtml(names[x.actor_id]||'System')}</td><td>${escapeHtml(x.action)}</td><td>${escapeHtml(x.table_name)}</td><td>${escapeHtml(x.record_id)}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">No audit events yet</td></tr>'}</tbody></table></div>`);
}
init();
