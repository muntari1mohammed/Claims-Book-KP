// ================= NCHS CLAIMS APP - FULL app.js v28 - COMPLETE =================
// Dashboard + Claims Register + Insurer Rules + UPLOAD Exclusion List + Gemini Free AI Vet + Staff Accounts + AI Settings
// Vet format: Claim No | Items | Issues | Recommendation + Amount - NO long comments
// FIXED: Real Supabase URL = https://eonrqjwyfrsiddkfheea.supabase.co

const SUPABASE_URL = "https://eonrqjwyfrsiddkfheea.supabase.co";
const SUPABASE_KEY = "sb_publishable_koBDDDSK9h0_q6YsWvWCwQ_tKUKGBNk"; // Replace with your full sb_publishable_... from Supabase > Settings > API Keys > Publishable key. NEVER use sb_secret_ here.

let supabaseClient = null;
let currentUser = null;
let profile = null;
let allClaims = [];
let allRules = [];

const $ = (s, el=document) => el.querySelector(s);
const $$ = (s, el=document) => [...el.querySelectorAll(s)];
const escapeHtml = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => 'GHS ' + Number(n||0).toLocaleString('en-GH',{minimumFractionDigits:2, maximumFractionDigits:2});

function page(title, subtitle, html){ $('#content').innerHTML = `<div class="page-head"><h1>${title}</h1><p class="muted">${subtitle||''}</p></div>${html}`; }
function message(el, text, isError=false){ if(!el) return; el.textContent=text; el.style.color=isError?'#c0392b':'#1e7e34'; }
function formPanel(title, fieldsHtml, btnText){ return `<form class="card form-card"><h3>${title}</h3>${fieldsHtml}<button class="primary" type="submit">${btnText}</button><div class="form-message"></div></form>`; }

window.addEventListener('DOMContentLoaded', async () => {
  supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
  const { data } = await supabaseClient.auth.getSession();
  if(data.session){ await loadProfile(data.session.user); renderApp(); } else showLogin();
  supabaseClient.auth.onAuthStateChange(async (_e, session) => {
    if(session){ await loadProfile(session.user); renderApp(); } else { currentUser=null; profile=null; showLogin(); }
  });
});
async function loadProfile(user){ currentUser=user; const { data } = await supabaseClient.from('profiles').select('*').eq('id', user.id).single(); profile=data||{full_name:user.email,role:'staff',active:true}; }

function showLogin(){
  document.body.innerHTML = `<div class="login-wrap"><div class="card login-card"><h1>New Crystal Health Services</h1><p class="muted">Claims Register + AI Vet</p><form id="loginForm"><label>Email<input name="email" type="email" required></label><label>Password<input name="password" type="password" required></label><button class="primary" type="submit">Log In</button><div class="form-message"></div></form></div></div>`;
  $('#loginForm').onsubmit = async e => { e.preventDefault(); const f=Object.fromEntries(new FormData(e.target)); const { error } = await supabaseClient.auth.signInWithPassword({email:f.email.trim(), password:f.password}); if(error) message(e.target.querySelector('.form-message'), error.message, true); };
}

function renderApp(){
  document.body.innerHTML = `<header class="topbar"><div><b>NEW CRYSTAL</b> <span>Claims + AI Vet</span></div><div>${escapeHtml(profile.full_name)} (${escapeHtml(profile.role)}) <button class="ghost" id="logoutBtn">Log Out</button></div></header><nav class="sidebar"><button data-view="dashboard">📊 Dashboard</button><button data-view="claims">📋 Claims Register</button><button data-view="rules">📖 Insurer Rules</button><button data-view="aiSettings">🤖 AI Settings</button>${profile.role==='admin'?`<button data-view="users">👥 Staff Accounts</button>`:''}</nav><main id="content"></main>`;
  $('#logoutBtn').onclick = () => supabaseClient.auth.signOut();
  $$('.sidebar button').forEach(b=>b.onclick=()=>{ if(b.dataset.view==='dashboard') dashboardView(); if(b.dataset.view==='claims') claimsView(); if(b.dataset.view==='rules') rulesView(); if(b.dataset.view==='aiSettings') aiSettingsView(); if(b.dataset.view==='users') usersView(); });
  dashboardView();
}
async function logAudit(action, table_name, record_id){ try{ await supabaseClient.from('audit_logs').insert({user_id:currentUser.id, action, table_name, record_id}); }catch(e){} }

async function dashboardView(){
  const { data: claims } = await supabaseClient.from('claims').select('*').order('created_at',{ascending:false}).limit(200);
  const totalClaimed=(claims||[]).reduce((s,c)=>s+Number(c.claimed_amount||0),0);
  const green=(claims||[]).filter(c=>c.vet_verdict==='APPROVED').length, yellow=(claims||[]).filter(c=>c.vet_verdict==='FIX').length, red=(claims||[]).filter(c=>c.vet_verdict==='REJECT').length;
  page('Dashboard','Overview',`<div class="stats"><div class="card"><b>${claims?.length||0}</b><span>Claims</span></div><div class="card"><b>${money(totalClaimed)}</b><span>Total Claimed</span></div><div class="card"><b>🟢 ${green} 🟡 ${yellow} 🔴 ${red}</b><span>Vet Results</span></div></div><div class="card"><h3>How to use</h3><p>1. Upload Exclusion List in <b>Insurer Rules</b> &nbsp; 2. Add claims in <b>Claims Register</b> &nbsp; 3. Click <b>Vet All With AI</b> &nbsp; 4. Fix 🟡🔴, Submit 🟢</p></div>`);
}

async function claimsView(){
  const { data: claims } = await supabaseClient.from('claims').select('*').order('created_at',{ascending:false});
  allClaims = claims||[];
  const fields=`<label>Claim No<input name="claim_no" required placeholder="CLM-1043"></label><label>Month<input name="month" type="month" required></label><label>Customer / Insurer<input name="customer_name" required placeholder="Acacia"></label><label>Patient / Description<input name="patient_name" placeholder="Ama K. - Malaria"></label><label>Diagnosis<input name="diagnosis" placeholder="Malaria"></label><label>Items (comma separated)<input name="items" placeholder="Artemether, Paracetamol, Vitamin C Injection"></label><label>Claimed Amount<input name="claimed_amount" type="number" step="0.01" required></label>`;
  page('Claims Register','Add claim, then Vet With AI - Simple result only',`${formPanel('Add Claim',fields,'Add Claim')}<div class="card"><button class="primary" id="vetAllBtn">🤖 Vet All With AI (Gemini Free)</button><button class="ghost" id="filterAll">Show All</button> <button class="ghost" id="filterGreen">🟢 Only</button> <button class="ghost" id="filterBad">🟡🔴 Only</button><span class="muted" id="vetStatus"></span></div><div id="vetTableWrap">${renderVetTable(allClaims)}</div>`);
  $('#content form').onsubmit=async e=>{ e.preventDefault(); const f=Object.fromEntries(new FormData(e.target)); const { error }=await supabaseClient.from('claims').insert({claim_no:f.claim_no.trim(),month:f.month,customer_name:f.customer_name.trim(),patient_name:f.patient_name,diagnosis:f.diagnosis,items_text:f.items,claimed_amount:Number(f.claimed_amount),created_by:currentUser.id}); if(error) message(e.target.querySelector('.form-message'),error.message,true); else { await logAudit(`CREATED Claim ${f.claim_no}`,'claims',null); claimsView(); } };
  $('#vetAllBtn').onclick=()=>vetAllClaims();
  $('#filterAll').onclick=()=>{ $('#vetTableWrap').innerHTML=renderVetTable(allClaims); };
  $('#filterGreen').onclick=()=>{ $('#vetTableWrap').innerHTML=renderVetTable(allClaims.filter(c=>c.vet_verdict==='APPROVED')); };
  $('#filterBad').onclick=()=>{ $('#vetTableWrap').innerHTML=renderVetTable(allClaims.filter(c=>c.vet_verdict==='FIX'||c.vet_verdict==='REJECT')); };
  attachVetButtons();
}
function renderVetTable(list){
  if(!list.length) return `<div class="card">No claims yet. Add one above.</div>`;
  return `<div class="table-wrap"><table><thead><tr><th>Claim No</th><th>Items</th><th>Issues</th><th>Recommendation</th><th>Action</th></tr></thead><tbody>${list.map(c=>{ const v=c.vet_verdict||'NOT VETTED'; const icon=v==='APPROVED'?'🟢':v==='FIX'?'🟡':v==='REJECT'?'🔴':'⚪'; return `<tr><td><b>${escapeHtml(c.claim_no)}</b><br><small>${escapeHtml(c.customer_name)} • ${escapeHtml(c.diagnosis||'')}</small></td><td>${escapeHtml(c.items_text||'')}</td><td>${escapeHtml(c.vet_issues||'—')}</td><td>${icon} ${escapeHtml(c.vet_recommendation||'Not vetted yet')}<br><small>Claimed: ${money(c.claimed_amount)} ${c.vet_amount?`• Submit: ${money(c.vet_amount)}`:''}</small></td><td><button class="ghost vet-one" data-id="${c.id}">Vet</button></td></tr>`; }).join('')}</tbody></table></div>`;
}
function attachVetButtons(){ $$('.vet-one').forEach(b=>b.onclick=async()=>{ const claim=allClaims.find(c=>c.id===b.dataset.id); if(claim) await vetSingleClaim(claim); }); }

function getGeminiKey(){ return localStorage.getItem('gemini_api_key')||''; }
async function vetSingleClaim(claim){ $('#vetStatus').textContent=`Vetting ${claim.claim_no}...`; const result=await callGeminiVet(claim); if(result){ await supabaseClient.from('claims').update({vet_verdict:result.verdict,vet_issues:result.issues,vet_recommendation:result.recommendation,vet_amount:result.submit_amount}).eq('id',claim.id); await supabaseClient.from('claim_vetting').insert({claim_id:claim.id,insurer_name:claim.customer_name,verdict:result.verdict,reason:result.issues,suggested_amount:result.submit_amount,details:result}); await logAudit(`VETTED ${claim.claim_no} = ${result.verdict}`,'claims',claim.id); } claimsView(); }
async function vetAllClaims(){ $('#vetStatus').textContent=`Vetting ${allClaims.length} claims...`; for(const claim of allClaims){ if(claim.vet_verdict) continue; const result=await callGeminiVet(claim); if(result){ await supabaseClient.from('claims').update({vet_verdict:result.verdict,vet_issues:result.issues,vet_recommendation:result.recommendation,vet_amount:result.submit_amount}).eq('id',claim.id); } await new Promise(r=>setTimeout(r,800)); } $('#vetStatus').textContent='✅ Done'; claimsView(); }
async function callGeminiVet(claim){
  const ruleHit=checkRuleEngine(claim); if(ruleHit) return ruleHit;
  const key=getGeminiKey(); if(!key){ alert('No Gemini key. Go to AI Settings and paste your free key.'); return null; }
  const { data: rules }=await supabaseClient.from('insurer_rules').select('*').eq('insurer_name',claim.customer_name).eq('is_active',true);
  const rulesText=(rules||[]).map(r=>`- ${r.rule_type}: ${r.item_text} - ${r.message}`).join('\n')||'No specific rules. Use general medical logic.';
  const prompt=`You are a claims pre-auditor for New Crystal Health Services, Ghana.\nInsurer: ${claim.customer_name}\nInsurer Rules (ONLY use these, do not invent):\n${rulesText}\nClaim: Claim No=${claim.claim_no}, Diagnosis=${claim.diagnosis||''}, Items=${claim.items_text||''}, Claimed Amount=${claim.claimed_amount}\nTASK: Check each item vs diagnosis, excluded, amount over tariff.\nRETURN ONLY JSON, NO explanation, NO long comments, NO markdown. Max 10 words per field.\nFormat EXACTLY:\n{"verdict":"APPROVED or FIX or REJECT","issues":"None or short issue, max 10 words","recommendation":"Submit - GHS X or Remove [item] - Submit GHS X or Don't submit - Bill GHS X as cash, Submit GHS Y","submit_amount": number, "cash_amount": number}\nAPPROVED = submit = claimed. FIX = submit = claimed minus excluded. REJECT = submit = remaining, cash = excluded.`;
  try{
    const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${key}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.1,maxOutputTokens:300}})});
    const j=await res.json(); if(j.error) throw new Error(j.error.message);
    let txt=j.candidates?.[0]?.content?.parts?.[0]?.text||''; txt=txt.replace(/```json|```/g,'').trim(); const p=JSON.parse(txt);
    return {verdict:['APPROVED','FIX','REJECT'].includes(p.verdict)?p.verdict:'FIX',issues:String(p.issues||'Check').slice(0,120),recommendation:String(p.recommendation||'Check').slice(0,150),submit_amount:Number(p.submit_amount||claim.claimed_amount),cash_amount:Number(p.cash_amount||0)};
  }catch(e){ return {verdict:'FIX',issues:'AI unavailable - manual check',recommendation:`Manual check - Submit ${money(claim.claimed_amount)}`,submit_amount:Number(claim.claimed_amount),cash_amount:0}; }
}
function checkRuleEngine(claim){
  const items=(claim.items_text||'').toLowerCase();
  const rules=allRules.filter(r=>r.insurer_name?.toLowerCase()===claim.customer_name?.toLowerCase() && r.is_active);
  for(const r of rules){
    if(r.rule_type==='EXCLUDED' && items.includes(r.item_text.toLowerCase())) return {verdict:'REJECT',issues:`${r.item_text} - Excluded`,recommendation:`Remove ${r.item_text} - Submit ${money(claim.claimed_amount)}`,submit_amount:Number(claim.claimed_amount),cash_amount:0};
    if(r.rule_type==='REQUIRES_DIAGNOSIS' && items.includes(r.item_text.toLowerCase()) && !(claim.diagnosis||'').toLowerCase().includes((r.required_diagnosis||'').toLowerCase())) return {verdict:'FIX',issues:`${r.item_text} - Needs ${r.required_diagnosis}`,recommendation:`Check diagnosis - Submit ${money(claim.claimed_amount)}`,submit_amount:Number(claim.claimed_amount),cash_amount:0};
  }
  return null;
}

async function rulesView(){
  const { data: rules }=await supabaseClient.from('insurer_rules').select('*').order('created_at',{ascending:false});
  allRules=rules||[];
  page('Insurer Rules','Upload Exclusion List / Circular - AI extracts rules. You approve.',`<div class="card" style="border:2px solid #1a7a3a;"><h3>📤 Upload Exclusion List / Circular</h3><p class="muted">Upload PDF, Excel, CSV, TXT. AI reads it and makes rules. You approve before saving. Works for Acacia too - just type Acacia and upload Acacia PDF.</p><label>Insurer Name <input id="uploadInsurer" placeholder="e.g. Acacia"></label><label>Select File <input id="ruleFile" type="file" accept=".pdf,.xlsx,.xls,.csv,.txt,.docx,.jpg,.jpeg,.png"></label><button class="primary" id="uploadBtn">Upload & Extract Rules With AI</button><div class="form-message" id="uploadMsg"></div><div id="previewRules"></div></div><form class="card form-card" id="manualRuleForm"><h3>Add Rule Manually</h3><label>Insurer<input name="insurer_name" required placeholder="Acacia"></label><label>Rule Type<select name="rule_type"><option value="EXCLUDED">Excluded Item</option><option value="REQUIRES_DIAGNOSIS">Requires Diagnosis</option><option value="MAX_AMOUNT">Max Amount / Tariff</option></select></label><label>Item<input name="item_text" required placeholder="Vitamin C Injection"></label><label>Required Diagnosis<input name="required_diagnosis" placeholder="Malaria"></label><label>Message (short)<input name="message" required placeholder="Excluded by Acacia Circular 12/2025"></label><button class="primary" type="submit">Save Rule</button><div class="form-message"></div></form><div class="card"><h3>Active Rules (${allRules.length})</h3><div class="table-wrap"><table><thead><tr><th>Insurer</th><th>Type</th><th>Item</th><th>Message</th><th>Action</th></tr></thead><tbody>${allRules.map(r=>`<tr><td>${escapeHtml(r.insurer_name)}</td><td>${escapeHtml(r.rule_type)}</td><td>${escapeHtml(r.item_text)}</td><td>${escapeHtml(r.message)}</td><td><button class="ghost del-rule" data-id="${r.id}">Delete</button></td></tr>`).join('')}</tbody></table></div></div>`);
  $('#manualRuleForm').onsubmit=async e=>{ e.preventDefault(); const f=Object.fromEntries(new FormData(e.target)); const { error }=await supabaseClient.from('insurer_rules').insert({insurer_name:f.insurer_name.trim(),rule_type:f.rule_type,item_text:f.item_text.trim(),required_diagnosis:f.required_diagnosis,message:f.message.trim(),is_active:true}); if(error) alert(error.message); else rulesView(); };
  $$('.del-rule').forEach(b=>b.onclick=async()=>{ await supabaseClient.from('insurer_rules').delete().eq('id',b.dataset.id); rulesView(); });
  $('#uploadBtn').onclick=async()=>{
    const insurer=$('#uploadInsurer').value.trim(); const file=$('#ruleFile').files[0]; const msg=$('#uploadMsg');
    if(!insurer){ msg.textContent='Enter Insurer Name first'; return; } if(!file){ msg.textContent='Select a file first'; return; }
    msg.textContent='Reading file...'; try{
      const text=await readFileText(file); msg.textContent='AI is reading circular... 5-10 secs'; const extracted=await extractRulesWithGemini(insurer,text);
      if(!extracted.length){ msg.textContent='No rules found. Try manual form.'; return; }
      msg.textContent=`✅ Found ${extracted.length} rules. Review and Approve:`;
      $('#previewRules').innerHTML=`<div class="table-wrap"><table><thead><tr><th>Type</th><th>Item</th><th>Message</th></tr></thead><tbody>${extracted.map(r=>`<tr><td>${escapeHtml(r.rule_type)}</td><td>${escapeHtml(r.item_text)}</td><td>${escapeHtml(r.message)}</td></tr>`).join('')}</tbody></table></div><button class="primary" id="approveAll">✅ Approve All & Save ${extracted.length} Rules</button> <button class="ghost" id="discardAll">Discard</button>`;
      $('#approveAll').onclick=async()=>{ const toSave=extracted.map(r=>({insurer_name:insurer,rule_type:r.rule_type,item_text:r.item_text,required_diagnosis:r.required_diagnosis||'',message:r.message,is_active:true})); const { error }=await supabaseClient.from('insurer_rules').insert(toSave); if(error) msg.textContent=error.message; else { alert(`${toSave.length} rules saved for ${insurer}`); rulesView(); } };
      $('#discardAll').onclick=()=>{ $('#previewRules').innerHTML=''; msg.textContent='Discarded'; };
    }catch(e){ msg.textContent='❌ '+e.message; }
  };
}
async function readFileText(file){
  const name=file.name.toLowerCase();
  if(name.endsWith('.pdf')){ const buf=await file.arrayBuffer(); const pdf=await pdfjsLib.getDocument({data:[STRIPPED] let out=''; for(let i=1;i<=pdf.numPages;i++){ const p=await pdf.getPage(i); const tc=await p.getTextContent(); out+=tc.items.map(it=>it.str).join(' ')+'\n'; } return out.slice(0,20000); }
  if(name.endsWith('.xlsx')||name.endsWith('.xls')){ const buf=await file.arrayBuffer(); const wb=XLSX.read(buf,{type:'array'}); let out=''; wb.SheetNames.forEach(sn=>{ out+=`Sheet ${sn}:\n`+XLSX.utils.sheet_to_csv(wb.Sheets[sn])+'\n'; }); return out.slice(0,20000); }
  return await file.text().then(t=>t.slice(0,20000));
}
async function extractRulesWithGemini(insurer, text){
  const key=localStorage.getItem('gemini_api_key')||''; if(!key) throw new Error('No Gemini key. Go to AI Settings first.');
  const prompt=`You are a claims auditor. Insurer: ${insurer}.\nRead this circular / exclusion list and extract ONLY rules.\nCIRCULAR TEXT:\n${text}\nRETURN ONLY JSON ARRAY, NO explanation, NO markdown, NO long comments.\nFormat EXACTLY:\n[{"rule_type":"EXCLUDED or REQUIRES_DIAGNOSIS or MAX_AMOUNT","item_text":"short item name","required_diagnosis":"or empty","message":"short, max 10 words"}]\nIf no rules, return []`;
  const res=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${key}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.1,maxOutputTokens:2000}})});
  const j=await res.json(); if(j.error) throw new Error(j.error.message);
  let txt=j.candidates?.[0]?.content?.parts?.[0]?.text||'[]'; txt=txt.replace(/```json|```/g,'').trim(); const arr=JSON.parse(txt); return Array.isArray(arr)?arr.slice(0,50):[];
}

function aiSettingsView(){
  const savedKey=localStorage.getItem('gemini_api_key')||'';
  page('AI Settings','Gemini Free - No payment. Key stays on this device only.',`<div class="card"><h3>Gemini Free API Key</h3><p class="muted">Get free key at aistudio.google.com/apikey - Never share screenshot of key.</p><label>Paste Gemini API Key here<input id="geminiKey" type="password" value="${escapeHtml(savedKey)}" placeholder="AIzaSy..." autocomplete="off"></label><label><input type="checkbox" id="showKey"> Show key</label><br><button class="primary" id="saveKey">Save Key</button> <button class="ghost" id="testKey">Test Connection</button><div class="form-message" id="keyMsg"></div><p class="muted"><b>Free limit:</b> ~1,500 vettings / day. If quota finishes, App uses Rule Engine only.</p><p class="muted"><b>Vet format:</b> Claim No | Items | Issues | Recommendation + Amount. No long comments.</p></div>`);
  $('#showKey').onchange=e=>{ $('#geminiKey').type=e.target.checked?'text':'password'; };
  $('#saveKey').onclick=()=>{ const k=$('#geminiKey').value.trim(); if(!k.startsWith('AIza')){ $('#keyMsg').textContent='Must start with AIza'; return; } localStorage.setItem('gemini_api_key',k); $('#keyMsg').textContent='✅ Key saved on this device only.'; };
  $('#testKey').onclick=async()=>{ const k=$('#geminiKey').value.trim(); $('#keyMsg').textContent='Testing...'; try{ const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${k}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({contents:[{parts:[{text:"Return ONLY this JSON: {\"ok\":true}"}]}]})}); const j=await r.json(); if(j.candidates) $('#keyMsg').textContent='✅ Connected to Gemini Free'; else $('#keyMsg').textContent='❌ Failed: '+(j.error?.message||'Check key'); }catch(e){ $('#keyMsg').textContent='❌ Failed: '+e.message; } };
}

async function usersView(){
  const { data: users }=await supabaseClient.from('profiles').select('*').order('created_at');
  const fields=`<label>Staff name<input name="name" required></label><label>Email<input name="email" type="email" required></label><label>Temporary password<input name="password" type="password" required minlength="12"></label><label>Role<select name="role"><option value="staff">Staff</option><option value="admin">Administrator</option></select></label>`;
  page('Staff accounts','Create sign-ins inside App',`${formPanel('Add a staff account',fields,'Create account')}<h2 class="section-head">Team (${users?.length||0})</h2><div class="table-wrap"><table><thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Access</th></tr></thead><tbody>${(users||[]).map(u=>`<tr><td>${escapeHtml(u.full_name)}</td><td>${escapeHtml(u.role)}</td><td>${u.active?'Active':'Inactive'}</td><td>${u.id===currentUser.id?'Current account':`<button class="ghost toggle-user" data-id="${u.id}" data-active="${u.active}">${u.active?'Deactivate':'Activate'}</button>`}</td></tr>`).join('')}</tbody></table></div>`);
  $('#content form').onsubmit=async e=>{ e.preventDefault(); const f=Object.fromEntries(new FormData(e.target)); const msg=e.target.querySelector('.form-message'); msg.textContent='Creating...'; try{ const tempClient=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}); const { data,error:se }=await tempClient.auth.signUp({email:f.email.trim(),password:f.password}); if(se) throw se; let nid=data.user?.id; if(!nid){ const { data:s }=await tempClient.auth.signInWithPassword({email:f.email.trim(),password:f.password}); nid=s.user?.id; } if(!nid) throw new Error('No ID. Turn OFF Confirm email in Supabase > Auth > Providers > Email'); const { error:pe }=await supabaseClient.from('profiles').upsert({id:nid,full_name:f.name.trim(),role:f.role,active:true}); if(pe) throw pe; await logAudit(`CREATED Staff ${f.name}`,'profiles',nid); alert(`Account created for ${f.email}`); usersView(); }catch(err){ message(msg,err.message,true); } };
  $$('.toggle-user').forEach(b=>b.onclick=async()=>{ await supabaseClient.from('profiles').update({active:b.dataset.active!=='true'}).eq('id',b.dataset.id); usersView(); });
}
