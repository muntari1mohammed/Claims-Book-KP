const KEY = "claims-book-simple-v1";
const state = load();
let currentPage = "dashboard";
const $ = s => document.querySelector(s);
const money = n => new Intl.NumberFormat("en-GH",{style:"currency",currency:state.currency||"GHS"}).format(Number(n||0));
const today = () => new Date().toISOString().slice(0,10);
function load(){try{const d=JSON.parse(localStorage.getItem(KEY));if(d&&Array.isArray(d.customers))return {currency:d.currency||"GHS",customers:d.customers||[],claims:d.claims||[],collections:d.collections||[],receiptSeq:d.receiptSeq||0};}catch{}return {currency:"GHS",customers:[],claims:[],collections:[],receiptSeq:0}}
function save(){localStorage.setItem(KEY,JSON.stringify(state))}
function id(){return crypto.randomUUID?crypto.randomUUID():String(Date.now()+Math.random())}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function toast(msg){const t=$("#toast");if(!t)return;t.textContent=msg;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600)}
function customerName(cid){return state.customers.find(c=>c.id===cid)?.name||"Unknown customer"}
function customerBalance(cid){const c=state.customers.find(x=>x.id===cid);return Number(c?.openingBalance||0)+state.claims.filter(x=>x.customerId===cid).reduce((s,x)=>s+Number(x.amount||0),0)-state.collections.filter(x=>x.customerId===cid).reduce((s,x)=>s+Number(x.amount||0),0)}
function totals(){const claims=state.claims.reduce((s,x)=>s+Number(x.amount||0),0),collections=state.collections.reduce((s,x)=>s+Number(x.amount||0),0);return {claims,collections,outstanding:state.customers.reduce((s,c)=>s+customerBalance(c.id),0),customers:state.customers.length}}
function head(kicker,title,desc,action=""){return `<div class="page-head"><div><div class="eyebrow">${kicker}</div><h1>${title}</h1><p>${desc}</p></div>${action}</div>`}
function table(headers,rows){return `<div class="table-wrap"><table><thead><tr>${headers.map(x=>`<th>${x}</th>`).join("")}</tr></thead><tbody>${rows.length?rows.map(r=>`<tr>${r.map(x=>`<td>${x??""}</td>`).join("")}</tr>`).join(""):`<tr><td class="empty" colspan="${headers.length}">No records yet</td></tr>`}</tbody></table></div>`}
function customerOptions(){return state.customers.map(c=>`<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.code)})</option>`).join("")}
function render(){
 document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===currentPage));
 const pages={dashboard:dashboard,customers:customers,claims:claims,collections:collections,reports:reports};
 const fn=pages[currentPage]||pages.dashboard;
 const main=$("#main"); if(main) main.innerHTML=fn();
}
function dashboard(){
 const t=totals();
 const recent=[...state.claims].sort((a,b)=>String(b.date).localeCompare(String(a.date))).slice(0,5);
 return head("OVERVIEW","Dashboard","A quick view of your claims and receivables.")+
 `<div class="cards">
 <div class="stat-card"><small>Total claims registered</small><strong>${money(t.claims)}</strong><div class="sub">${state.claims.length} claim records</div></div>
 <div class="stat-card"><small>Total collections</small><strong>${money(t.collections)}</strong><div class="sub">${state.collections.length} payments received</div></div>
 <div class="stat-card"><small>Outstanding balance</small><strong>${money(t.outstanding)}</strong><div class="sub">Opening balances + claims − collections</div></div>
 <div class="stat-card"><small>Customers</small><strong>${t.customers}</strong><div class="sub">Registered customers</div></div></div>
 <div class="two-col"><section class="panel"><div class="panel-head"><h2>Recent claims</h2><button class="small-btn" data-go="claims">View all</button></div>
 ${table(["Date","Customer","Reference","Amount"],recent.map(x=>[esc(x.date),esc(customerName(x.customerId)),esc(x.reference),money(x.amount)]))}</section>
 <section class="panel"><div class="panel-head"><h2>Customer balances</h2><button class="small-btn" data-go="customers">Customers</button></div>
 ${table(["Customer","Outstanding"],state.customers.slice(0,7).map(c=>[esc(c.name),money(customerBalance(c.id))]))}</section></div>
 <div class="notice">This simple edition saves information in this browser only. Use <b>Backup data</b> regularly and keep the backup somewhere safe.</div>`;
}
function customers(){
 return head("RECORDS","Customers","Add and manage the organisations you submit claims to.",`<button class="btn btn-primary" data-scroll="customerForm">+ Add customer</button>`) +
 `<section class="panel" id="customerForm"><div class="panel-head"><h2>New customer</h2></div><form id="addCustomer"><div class="form-grid">
 <div class="field"><label>Customer code *</label><input name="code" required placeholder="e.g. CUST-001"></div>
 <div class="field"><label>Customer name *</label><input name="name" required placeholder="Company or organisation"></div>
 <div class="field"><label>Category</label><input name="category" value="Corporate"></div>
 <div class="field"><label>Contact person</label><input name="contact"></div>
 <div class="field"><label>Phone</label><input name="phone"></div>
 <div class="field"><label>Opening balance (${state.currency})</label><input name="openingBalance" type="number" min="0" step=".01" value="0"></div>
 </div><div class="form-actions"><button class="btn btn-primary">Save customer</button></div></form></section>
 <section class="panel"><div class="panel-head"><h2>Customer directory</h2><input class="search" id="customerSearch" placeholder="Search customers..."></div><div id="customerTable">${customerTable(state.customers)}</div></section>`;
}
function customerTable(list){return table(["Code","Customer","Category","Contact","Phone","Opening balance","Outstanding"],list.map(c=>[esc(c.code),esc(c.name),esc(c.category),esc(c.contact),esc(c.phone),money(c.openingBalance),`<b>${money(customerBalance(c.id))}</b>`]))}
function claims(){
 return head("TRANSACTIONS","Claims register","Record claims submitted to customers.")+
 `<section class="panel"><div class="panel-head"><h2>Register a claim</h2></div>${state.customers.length?`<form id="addClaim"><div class="form-grid">
 <div class="field"><label>Customer *</label><select name="customerId" required>${customerOptions()}</select></div>
 <div class="field"><label>Claim month *</label><input name="month" type="month" value="${today().slice(0,7)}" required></div>
 <div class="field"><label>Reference *</label><input name="reference" required></div>
 <div class="field"><label>Submission date *</label><input name="date" type="date" value="${today()}" required></div>
 <div class="field"><label>Amount (${state.currency}) *</label><input name="amount" type="number" min=".01" step=".01" required></div>
 <div class="field"><label>Status</label><select name="status"><option>Submitted</option><option>Under review</option><option>Approved</option><option>Rejected</option></select></div>
 </div><div class="form-actions"><button class="btn btn-primary">Save claim</button></div></form>`:`<p class="muted">Add a customer before registering a claim.</p>`}</section>
 <section class="panel"><div class="panel-head"><h2>All claims</h2><input class="search" id="claimSearch" placeholder="Search claims..."></div><div id="claimTable">${claimTable(state.claims)}</div></section>`;
}
function claimTable(list){return table(["Month","Customer","Reference","Date submitted","Amount","Status"],list.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(x=>[esc(x.month),esc(customerName(x.customerId)),esc(x.reference),esc(x.date),money(x.amount),`<span class="pill ${String(x.status||"").toLowerCase().replaceAll(" ","")}">${esc(x.status)}</span>`]))}
function collections(){
 return head("CASH RECEIPTS","Collections","Record payments received and generate simple receipt numbers.")+
 `<section class="panel"><div class="panel-head"><h2>Record a collection</h2></div>${state.customers.length?`<form id="addCollection"><div class="form-grid">
 <div class="field"><label>Customer *</label><select name="customerId" required>${customerOptions()}</select></div>
 <div class="field"><label>Date received *</label><input name="date" type="date" value="${today()}" required></div>
 <div class="field"><label>Amount (${state.currency}) *</label><input name="amount" type="number" min=".01" step=".01" required></div>
 <div class="field"><label>Payment method</label><select name="method"><option>Bank transfer</option><option>Cash</option><option>Cheque</option><option>Mobile money</option><option>Other</option></select></div>
 <div class="field"><label>Payment reference</label><input name="reference"></div>
 </div><div class="form-actions"><button class="btn btn-primary">Save collection & issue receipt</button></div></form>`:`<p class="muted">Add a customer before recording collections.</p>`}</section>
 <section class="panel"><div class="panel-head"><h2>Collection history</h2><input class="search" id="collectionSearch" placeholder="Search collections..."></div><div id="collectionTable">${collectionTable(state.collections)}</div></section>`;
}
function collectionTable(list){return table(["Receipt","Date","Customer","Method","Reference","Amount"],list.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(x=>[`<b>${esc(x.receipt)}</b>`,esc(x.date),esc(customerName(x.customerId)),esc(x.method),esc(x.reference),money(x.amount)]))}
function reports(){
 const rows=state.customers.map(c=>{
  const open=customerBalance(c.id);
  const claims=state.claims.filter(x=>x.customerId===c.id);
  const age=[0,0,0,0,0];
  let credits=state.collections.filter(x=>x.customerId===c.id).reduce((s,x)=>s+Number(x.amount||0),0);
  const entries=[...(Number(c.openingBalance)>0?[{date:c.openingDate||today(),amount:Number(c.openingBalance)}]:[]),...claims.map(x=>({date:x.date,amount:Number(x.amount||0)}))].sort((a,b)=>String(a.date).localeCompare(String(b.date)));
  for(const e of entries){
    const used=Math.min(e.amount,credits);
    const remaining=Math.max(0,e.amount-used);
    credits=Math.max(0,credits-used);
    if(remaining>0){const days=Math.max(0,Math.floor((new Date(today())-new Date(e.date))/86400000));age[days<=30?0:days<=60?1:days<=90?2:days<=120?3:4]+=remaining;}
  }
  return {name:c.name,age,open}});
 return head("ANALYSIS","Reports","Outstanding balances and a basic ageing schedule.")+
 `<section class="panel"><div class="panel-head"><h2>Receivables ageing</h2><span class="muted">As at ${today()}</span></div>${table(["Customer","Current–30 days","31–60 days","61–90 days","91–120 days","Over 120 days","Outstanding"],rows.map(x=>[esc(x.name),...x.age.map(money),`<b>${money(x.open)}</b>`]))}</section>
 <section class="panel"><div class="panel-head"><h2>Totals</h2></div><div class="cards"><div class="stat-card"><small>Claims</small><strong>${money(totals().claims)}</strong></div><div class="stat-card"><small>Collections</small><strong>${money(totals().collections)}</strong></div><div class="stat-card"><small>Outstanding</small><strong>${money(totals().outstanding)}</strong></div><div class="stat-card"><small>Customers</small><strong>${totals().customers}</strong></div></div>
 <div class="field" style="max-width:220px"><label>Reporting currency</label><select id="currency"><option value="GHS" ${state.currency==="GHS"?"selected":""}>GHS — Ghana cedi</option><option value="USD" ${state.currency==="USD"?"selected":""}>USD — US dollar</option><option value="GBP" ${state.currency==="GBP"?"selected":""}>GBP — Pound sterling</option><option value="EUR" ${state.currency==="EUR"?"selected":""}>EUR — Euro</option></select></div>
 <p class="help">Changing the currency changes display only. It does not convert existing transaction amounts.</p></section>`;
}
document.addEventListener("click",e=>{
 const nav=e.target.closest("[data-page]");if(nav){currentPage=nav.dataset.page;render();return}
 const go=e.target.closest("[data-go]");if(go){currentPage=go.dataset.go;render();return}
 const scroll=e.target.closest("[data-scroll]");if(scroll)document.getElementById(scroll.dataset.scroll)?.scrollIntoView({behavior:"smooth"});
});
document.addEventListener("submit",e=>{
 e.preventDefault();const f=Object.fromEntries(new FormData(e.target));
 if(e.target.id==="addCustomer"){
  if(state.customers.some(c=>String(c.code||"").toLowerCase()===f.code.trim().toLowerCase()))return toast("That customer code already exists.");
  state.customers.push({id:id(),code:f.code.trim(),name:f.name.trim(),category:f.category,contact:f.contact,phone:f.phone,openingBalance:Number(f.openingBalance||0),openingDate:today()});save();toast("Customer saved.");
 }
 if(e.target.id==="addClaim"){
  state.claims.push({id:id(),customerId:f.customerId,month:f.month,reference:f.reference,date:f.date,amount:Number(f.amount),status:f.status});save();toast("Claim registered.");
 }
 if(e.target.id==="addCollection"){
  state.receiptSeq++;const yr:String=f.date.slice(0,4);const receipt=`CB-${yr}-${String(state.receiptSeq).padStart(6,"0")}`;
  state.collections.push({id:id(),customerId:f.customerId,date:f.date,amount:Number(f.amount),method:f.method,reference:f.reference,receipt});save();toast(`Collection saved. Receipt ${receipt}`);
 }
 render();
});
document.addEventListener("input",e=>{
 if(e.target.id==="customerSearch")$("#customerTable").innerHTML=customerTable(state.customers.filter(c=>(c.name+" "+c.code+" "+(c.phone||"")).toLowerCase().includes(e.target.value.toLowerCase())));
 if(e.target.id==="claimSearch")$("#claimTable").innerHTML=claimTable(state.claims.filter(c=>(c.reference+" "+customerName(c.customerId)).toLowerCase().includes(e.target.value.toLowerCase())));
 if(e.target.id==="collectionSearch")$("#collectionTable").innerHTML=collectionTable(state.collections.filter(c=>((c.reference||"")+" "+c.receipt+" "+customerName(c.customerId)).toLowerCase().includes(e.target.value.toLowerCase())));
});
document.addEventListener("change",e=>{if(e.target.id==="currency"){state.currency=e.target.value;save();render();toast("Display currency updated. No conversion was applied.")}});
const exportBtn=$("#exportBtn"); if(exportBtn) exportBtn.addEventListener("click",()=>{
 const blob=new Blob([JSON.stringify({...state,backupCreatedAt:new Date().toISOString()},null,2)],{type:"application/json"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=`claims-book-backup-${today()}.json`;a.click();URL.revokeObjectURL(a.href);toast("Backup downloaded.");
});
const importBtn=$("#importBtn"); if(importBtn) importBtn.addEventListener("click",()=>$("#importFile").click());
const importFile=$("#importFile"); if(importFile) importFile.addEventListener("change",async e=>{
 const file=e.target.files[0];if(!file)return;
 try{const data=JSON.parse(await file.text());if(!Array.isArray(data.customers)||!Array.isArray(data.claims)||!Array.isArray(data.collections))throw new Error("Invalid backup file");if(!confirm("Restore this backup? It will replace the records currently saved in this browser."))return;state.currency=data.currency||"GHS";state.customers=data.customers;state.claims=data.claims;state.collections=data.collections;state.receiptSeq=data.receiptSeq||0;save();render();toast("Backup restored.");}catch(err){toast("Could not restore: "+err.message)}finally{e.target.value=""}
});
render();
