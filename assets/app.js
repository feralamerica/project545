/* Project 545 Tracker — app.js
   Renders two data files:
     data/curated.json      hand-written analysis (legs, docs, timeline, money, cast…)
     data/fara/israel.json  DOJ FARA bulk data, filtered to Israel registrants, synced daily
*/
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtD = iso => { if(!iso) return ''; const [y,m,d] = iso.split('-'); return `${m}/${d}/${y}`; };
const fmtMoney = n => '$' + Number(n).toLocaleString('en-US', {minimumFractionDigits:2, maximumFractionDigits:2});
const money = s => { const m = String(s).replace(/[^0-9.]/g,''); return m ? Number(m) : 0; };
const draft = () => '';
const safeHash = h => { try { history.replaceState(null,'',h); } catch(e){} };
const todayISO = new Date().toISOString().slice(0,10);
const daysAgo = n => { const d = new Date(); d.setDate(d.getDate()-n); return d.toISOString().slice(0,10); };
const TYPE_BADGE = {
  'Registration Statement':'b-red','Exhibit AB':'b-blue','Exhibit C':'b-gray','Supplemental Statement':'b-purple',
  'Amendment':'b-amber','Short-Form':'b-gray','Informational Materials':'b-green'
};
const tb = t => `<span class="badge ${TYPE_BADGE[t]||'b-gray'}">${esc(t)}</span>`;

let C = null, F = null, D = {}, REG = {}, LEGBY = {};

/* ---------- boot ---------- */
Promise.all([
  fetch('data/curated.json').then(r => r.json()),
  fetch('data/fara/israel.json').then(r => r.json()).catch(() => null)
]).then(([c, f]) => {
  C = c; F = f;
  C.docs.forEach(d => D[d.id] = d);
  C.legs.forEach(l => LEGBY[l.fara] = l);
  if (F) F.registrants.forEach(r => REG[r.reg] = r);
  renderHeader(); renderDashboard(); renderFilingsSetup(); renderRegistrants();
  renderNetwork(); renderTimeline('all',''); renderMoney(); renderCast(); renderDocs('');
  renderUpdates(); renderArticles(); renderBeyond(); renderCtxNet(); renderGinsberg(); renderShock(); renderPayouts();
  $('#asof').textContent = C.asof;
  $('#asof2').textContent = F ? fmtD(F.synced_at.slice(0,10)) : 'unavailable';
  route();
});

/* ---------- helpers over the live data ---------- */
const allDocs = () => F ? F.registrants.flatMap(r => r.docs.map(d => ({...d, reg:r.reg, rname:r.name, leg:r.leg, tracked:r.tracked}))) : [];
const docLink = id => { const d = D[id]; return d ? `<a class="doclink" href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.label)} ↗</a>${draft(d)}` : ''; };
const docLinks = ids => (ids||[]).map(i => `<div>${docLink(i)}</div>`).join('');
const legHref = l => `#registrant=${l.fara}`;

/* ---------- header ---------- */
function renderHeader(){
  const legs = C.legs.length;
  const ordered = C.money.filter(m => /order/.test(m.basis)).reduce((s,m) => s + money(m.amount), 0);
  const received = C.money.filter(m => /receipts/.test(m.basis) && !/cumulative/.test(m.instrument)).reduce((s,m) => s + money(m.amount), 0);
  const stats = [
    ['#network', legs, 'Registered Legs'],
    ['#money', '$' + (ordered/1e6).toFixed(1) + 'M', 'Sworn Orders'],
    ['#money', '$' + (received/1e6).toFixed(1) + 'M', 'Sworn Receipts'],
  ];
  if (F) {
    const recent = allDocs().filter(d => d.date >= daysAgo(30)).length;
    stats.push(['#registrants', F.stats.israel_active_registrants, 'Active Israel Registrants']);
    stats.push(['#filings', F.stats.documents.toLocaleString(), 'Filings Indexed']);
    stats.push(['#filings=recent', recent, 'Filed in last 30 days']);
    $('#syncline').innerHTML = `<b>● Live</b> · DOJ FARA data synced ${esc(fmtD(F.synced_at.slice(0,10)))} · latest filing stamped ${esc(fmtD(F.stats.latest_filing))} · curated analysis as of ${esc(C.asof)}`;
  } else {
    $('#syncline').innerHTML = `Curated analysis as of ${esc(C.asof)} · live DOJ data unavailable`;
  }
  $('#stats').innerHTML = stats.map(([h,v,l]) => `<a class="stat" href="${h}"><b>${esc(v)}</b><span>${esc(l)}</span></a>`).join('');
}

/* ---------- dashboard ---------- */
function renderDashboard(){
  const box = $("#dashbox"); box.classList.remove("loading");
  if (!F) { box.innerHTML = '<p class="lede">Live DOJ data could not be loaded. The curated record is intact in the other tabs.</p>'; return; }
  const docs = allDocs().sort((a,b) => (b.date||'').localeCompare(a.date||''));
  const recent = docs.filter(d => d.date >= daysAgo(45) && d.type !== 'Informational Materials').slice(0, 25);
  const im = docs.filter(d => d.date >= daysAgo(45) && d.type === 'Informational Materials');
  const imBy = {}; im.forEach(d => imBy[d.rname] = (imBy[d.rname]||0) + 1);
  // money leaderboard from curated sworn orders
  const byReg = {};
  C.money.forEach(m => { if (/order/.test(m.basis)) { const k = m.registrant.replace(/\s*\(\d+\)/,''); byReg[k] = (byReg[k]||0) + money(m.amount); } });
  const lead = Object.entries(byReg).sort((a,b) => b[1]-a[1]);
  const newest = F.registrants.filter(r => r.israel_active).sort((a,b) => (b.registered||'').localeCompare(a.registered||'')).slice(0,6);
  box.innerHTML = `
  ${ginsFeature()}
  <div class="sechead"><h3>Start anywhere</h3></div>
  <div class="paths">${paths()}</div>
  ${patterns()}
  <div class="sechead"><h3>What DOJ has on file today</h3></div>
  <p class="lede">The left column is DOJ's docket as of the last sync; the right column is the curated money and the newest registrants. Everything links to its filing.</p>
  <div class="grid2">
    <div>
      <div class="panel"><h3>Recent filings (45 days, excluding informational materials) <a class="more" href="#filings=recent">full database →</a></h3>
        <div class="feed">${recent.length ? recent.map(frow).join('') : '<div class="note">Nothing substantive stamped in the last 45 days.</div>'}</div>
      </div>
      <div class="panel"><h3>Informational materials, last 45 days</h3>
        ${Object.keys(imBy).length ? `<div class="feed">${Object.entries(imBy).sort((a,b)=>b[1]-a[1]).map(([n,c]) => `<div class="frow"><span class="d">${c} filings</span><span class="r">${esc(n)}</span><span class="t"></span></div>`).join('')}</div>` : '<div class="note">None.</div>'}
        <div class="note">Content filings under FARA §4(b): the campaign's own output, filed with DOJ. Browse them in <a href="#filings=type:Informational%20Materials">Filings</a>.</div>
      </div>
    </div>
    <div>
      <div class="panel"><h3>Sworn orders by registrant <a class="more" href="#money">money →</a></h3>
        <div class="feed">${lead.map(([n,v]) => `<div class="frow"><span class="d">${esc('$'+(v/1e6).toFixed(2)+'M')}</span><span class="r">${esc(n)}</span><span class="t"></span></div>`).join('')}</div>
        <div class="note">Contract values as filed. Receipts and disbursements are on the Money page.</div>
      </div>
      <div class="panel"><h3>Newest active Israel registrants <a class="more" href="#registrants">all →</a></h3>
        <div class="feed">${newest.map(r => `<div class="frow"><span class="d">${esc(fmtD(r.registered))}</span><span><span class="r"><a href="#registrant=${r.reg}">${esc(r.name)}</a></span>${r.leg ? ' <span class="badge b-red">Project 545</span>' : ''}<div class="m">${esc((r.principals.find(p=>p.israel)||{}).name||'')}</div></span><span class="t"><span class="badge b-gray">#${r.reg}</span></span></div>`).join('')}</div>
      </div>
      <div class="panel"><h3>The ten legs <a class="more" href="#network">pipeline →</a></h3>
        <div class="feed">${C.legs.map(l => { const r = REG[l.fara]; return `<div class="frow"><span class="d">#${l.fara}</span><span><span class="r"><a href="${legHref(l)}">${esc(l.n)}</a></span>${draft(l)}<div class="m">${esc(l.money)}</div></span><span class="t"><span class="m">${r ? esc(r.docs.length+' docs · last '+fmtD(r.latest_doc)) : ''}</span></span></div>`; }).join('')}</div>
      </div>
    </div>
  </div>`;
}
function frow(d){
  return `<div class="frow"><span class="d">${esc(fmtD(d.date))}</span><span><span class="r"><a href="#registrant=${d.reg}">${esc(d.rname)}</a></span>${d.leg?' <span class="badge b-red">545</span>':''}<div class="m">${esc(d.short_form || d.principal || '')}</div></span><span class="t">${tb(d.type)} <a href="${esc(d.url)}" target="_blank" rel="noopener" title="Open PDF">↗</a></span></div>`;
}

/* ---------- filings database ---------- */
const FS = { q:'', reg:'', type:'', scope:'all', since:'', sort:'date', dir:-1, shown:100 };
function renderFilingsSetup(){
  if (!F) { $('#ffilters').innerHTML = '<span class="note">Live data unavailable.</span>'; return; }
  const regs = F.registrants.slice().sort((a,b) => a.name.localeCompare(b.name));
  const types = [...new Set(allDocs().map(d => d.type))].sort();
  $('#ffilters').innerHTML = `
    <input id="fq" placeholder="Search registrant, principal, person, URL…" value="">
    <select id="fscope"><option value="all">All Israel registrants</option><option value="legs">Project 545 legs only</option><option value="beyond">Beyond 545 only</option></select>
    <select id="freg"><option value="">All registrants</option>${regs.map(r => `<option value="${r.reg}">${esc(r.name)} (#${r.reg})</option>`).join('')}</select>
    <select id="ftype"><option value="">All document types</option>${types.map(t => `<option>${esc(t)}</option>`).join('')}</select>
    <select id="fsince"><option value="">Any date</option><option value="${daysAgo(30)}">Last 30 days</option><option value="${daysAgo(90)}">Last 90 days</option><option value="2026-08-08">Since Aug 8, 2026 (post-snapshot)</option><option value="2026-01-01">2026</option><option value="2025-01-01">2025 onward</option></select>
    <span class="count" id="fcount"></span>`;
  const upd = () => { FS.q = $('#fq').value.toLowerCase(); FS.reg = $('#freg').value; FS.type = $('#ftype').value; FS.scope = $('#fscope').value; FS.since = $('#fsince').value; FS.shown = 100; renderFilings(); };
  ['#fq','#freg','#ftype','#fscope','#fsince'].forEach(s => $(s).addEventListener('input', upd));
  $('#fmore').addEventListener('click', () => { FS.shown += 200; renderFilings(); });
  renderFilings();
}
function filingsFiltered(){
  let rows = allDocs();
  if (FS.scope === 'legs') rows = rows.filter(d => d.leg);
  if (FS.scope === 'beyond') rows = rows.filter(d => !d.leg);
  if (FS.reg) rows = rows.filter(d => d.reg === FS.reg);
  if (FS.type) rows = rows.filter(d => d.type === FS.type);
  if (FS.since) rows = rows.filter(d => d.date >= FS.since);
  if (FS.q) rows = rows.filter(d => (d.rname+' '+(d.principal||'')+' '+(d.short_form||'')+' '+d.url+' '+d.type+' '+d.reg).toLowerCase().includes(FS.q));
  const k = FS.sort;
  rows.sort((a,b) => { const x = a[k]||'', y = b[k]||''; return (x < y ? -1 : x > y ? 1 : 0) * FS.dir || (b.date||'').localeCompare(a.date||''); });
  return rows;
}
function renderFilings(){
  if (!F) return;
  const rows = filingsFiltered();
  $('#fcount').textContent = `${rows.length.toLocaleString()} filings`;
  const head = [['date','Stamped'],['rname','Registrant'],['type','Type'],['principal','Principal / person'],['url','Document']];
  const th = head.map(([k,l]) => `<th class="sort" data-k="${k}">${l}${FS.sort===k?(FS.dir<0?' ▼':' ▲'):''}</th>`).join('');
  const body = rows.slice(0, FS.shown).map(d => `<tr>
    <td class="nw">${esc(fmtD(d.date))}${d.date > todayISO ? ' <span class="badge b-amber" title="DOJ stamp is in the future">?</span>' : ''}</td>
    <td><a href="#registrant=${d.reg}">${esc(d.rname)}</a> <span class="badge b-gray">#${d.reg}</span>${d.leg?' <span class="badge b-red">545</span>':''}</td>
    <td class="nw">${tb(d.type)}</td>
    <td>${esc(d.short_form || d.principal || '')}${d.country && d.country!=='ISRAEL' ? ` <span class="badge b-gray">${esc(d.country)}</span>` : ''}</td>
    <td class="nw"><a href="${esc(d.url)}" target="_blank" rel="noopener">PDF ↗</a></td></tr>`).join('');
  $('#ftable').innerHTML = `<tr>${th}</tr>${body || '<tr><td colspan="5">No filings match.</td></tr>'}`;
  $('#fmore').style.display = rows.length > FS.shown ? 'block' : 'none';
  $('#fmore').textContent = `Show more (${Math.min(FS.shown, rows.length)} of ${rows.length})`;
  $('#ftable').querySelectorAll('th.sort').forEach(h => h.onclick = () => { const k = h.dataset.k; if (FS.sort === k) FS.dir *= -1; else { FS.sort = k; FS.dir = k === 'date' ? -1 : 1; } renderFilings(); });
}
function setFilingsPreset(p){
  if (!F) return;
  const set = (id, v) => { const el = $(id); if (el) el.value = v; };
  set('#fq',''); set('#freg',''); set('#ftype',''); set('#fscope','all'); set('#fsince','');
  if (p === 'recent') set('#fsince', daysAgo(30));
  else if (p && p.startsWith('type:')) set('#ftype', decodeURIComponent(p.slice(5)));
  else if (p && p.startsWith('reg:')) set('#freg', p.slice(4));
  else if (p && p.startsWith('q:')) set('#fq', decodeURIComponent(p.slice(2)));
  $('#fq').dispatchEvent(new Event('input'));
}

/* ---------- registrants ---------- */
function renderRegistrants(sel){
  const box = $("#regbox"); box.classList.remove("loading");
  if (sel) return renderRegistrantDetail(sel);
  if (!F) { box.innerHTML = '<h2>Registrants</h2>' + C.legs.map(legCard).join(''); return; }
  const rs = F.registrants.slice().sort((a,b) => (b.israel_active - a.israel_active) || (b.leg - a.leg) || (b.registered||'').localeCompare(a.registered||''));
  const row = r => { const p = r.principals.filter(x => x.israel); const act = p.filter(x => x.active);
    return `<a class="rrow" href="#registrant=${r.reg}"><span class="num">#${r.reg}</span><span><span class="nm">${esc(r.name)}</span> ${r.leg?'<span class="badge b-red">Project 545</span>':r.tracked?'<span class="badge b-amber">Beyond 545</span>':''} ${r.israel_active?'':'<span class="badge b-gray">Israel principal terminated</span>'}<div class="pr">${esc((act[0]||p[0]||{}).name||'')}${p.length>1?` +${p.length-1} more`:''}</div></span><span class="st">${r.docs.length} docs · reg. ${esc(fmtD(r.registered))}<br>last filing ${esc(fmtD(r.latest_doc))}</span></a>`; };
  box.innerHTML = `<h2>Registrants</h2>
    <p class="lede">Every FARA registrant DOJ lists with an Israel-connected foreign principal active since 2023, from the bulk data as of ${esc(fmtD(F.synced_at.slice(0,10)))}. Project 545 legs in red; other Israel engagements documented in Beyond 545 in amber; the rest are listed from DOJ data without annotation. Tap any row for its curated analysis, principals, people, and full docket.</p>
    <div class="rlist">${rs.map(row).join('')}</div>`;
}
function legCard(l){
  return `<div class="rc" id="card-${l.id}"><span class="badge b-red">FARA ${l.fara}</span>${draft(l)}
   <h3 style="margin-top:8px"><a href="${legHref(l)}">${esc(l.n)}</a></h3>
   <div class="who">${esc(l.who)}</div><div class="who"><b>Route:</b> ${esc(l.route)}</div><div class="who"><b>Money:</b> ${esc(l.money)}</div>
   <ul>${l.facts.map(f => `<li class="${/\(flag\)/.test(f)?'flag':/\(compliant\)|\(lawful\)/.test(f)?'ok':/^NEW/.test(f)?'new':''}">${esc(f.replace(/ \((flag|compliant|lawful|draft)\)/g,''))}${/\(draft\)/.test(f)?'<span class="draft">DRAFT</span>':''}</li>`).join('')}</ul>
   ${docLinks(l.docs)}<div class="cs">${esc(l.comment)}</div></div>`;
}
function renderRegistrantDetail(reg){
  const box = $("#regbox"); box.classList.remove("loading");
  const r = REG[reg]; const l = LEGBY[reg]; const b = (C.beyond||[]).find(x => x.fara === reg);
  if (!r && !l) { box.innerHTML = `<h2>Registrant #${esc(reg)}</h2><p class="lede">Not in this dataset. <a href="https://efile.fara.gov/ords/fara/f?p=1235:11:::NO::P11_REG_NUMBER:${esc(reg)}" target="_blank" rel="noopener">Look it up at DOJ ↗</a></p>`; return; }
  const name = r ? r.name : l.n;
  let html = `<p><a href="#registrants">← All registrants</a></p>
    <div class="rhead"><h2>${esc(name)}</h2><span class="badge b-red">FARA #${esc(reg)}</span>${l?'<span class="badge b-red">Project 545 leg</span>':b?'<span class="badge b-amber">Beyond 545</span>':''}${r&&!r.israel_active?'<span class="badge b-gray">Israel principal terminated</span>':''}${draft(l)}</div>`;
  if (l) html += `<div class="panel"><h3>Curated analysis</h3>
      <div class="kv"><div>Who</div><div>${esc(l.who)}</div><div>Route</div><div>${esc(l.route)}</div><div>Money</div><div>${esc(l.money)}</div><div>Comment status</div><div style="color:var(--amber)">${esc(l.comment)}</div></div>
      <ul style="margin:12px 0 0 18px;font-size:14px">${l.facts.map(f => `<li class="${/\(flag\)/.test(f)?'flag':/\(compliant\)|\(lawful\)/.test(f)?'ok':/^NEW/.test(f)?'new':''}" style="margin:4px 0;color:${/\(flag\)/.test(f)?'#ff8a93':/\(compliant\)|\(lawful\)/.test(f)?'var(--green)':/^NEW/.test(f)?'var(--amber)':'var(--mut)'}">${esc(f.replace(/ \((flag|compliant|lawful|draft)\)/g,''))}${/\(draft\)/.test(f)?'<span class="draft">DRAFT</span>':''}</li>`).join('')}</ul>
      <h3 style="margin-top:14px">Annotated documents</h3>${docLinks(l.docs)}</div>`;
  if (b) html += `<div class="panel"><h3>${esc(b.role)}${draft(b)}</h3><p style="font-size:14px;color:var(--mut)">${esc(b.text)}</p></div>`;
  if (r) {
    const sf = r.short_forms;
    const types = Object.entries(r.doc_counts).sort((a,b) => b[1]-a[1]);
    html += `<div class="grid2"><div class="panel"><h3>DOJ record</h3>
        <div class="kv"><div>Registered</div><div>${esc(fmtD(r.registered))}${r.terminated?` · terminated ${esc(fmtD(r.terminated))}`:''}</div>
        <div>Address</div><div>${esc([r.address,r.city,r.state,r.zip].filter(Boolean).join(', '))}</div>
        <div>Docket</div><div>${r.docs.length} documents · latest ${esc(fmtD(r.latest_doc))} · <a href="${esc(r.efile_url)}" target="_blank" rel="noopener">DOJ page ↗</a></div></div>
        <div class="typecounts">${types.map(([t,n]) => `<span class="badge ${TYPE_BADGE[t]||'b-gray'}">${esc(t)} · ${n}</span>`).join('')}</div>
      </div>
      <div class="panel"><h3>Foreign principals (${r.principals.length})</h3>
        <div class="feed">${r.principals.map(p => `<div class="frow"><span class="d">${esc(fmtD(p.registered))}</span><span><span class="r">${esc(p.name)}</span><div class="m">${esc(p.country)}${p.terminated?` · terminated ${esc(fmtD(p.terminated))}`:' · active'}</div></span><span class="t">${p.israel?'<span class="badge b-red">Israel</span>':''}</span></div>`).join('')}</div>
      </div></div>`;
    if (sf.length) html += `<div class="panel"><h3>Short-form registrants (${sf.length})</h3><div class="feed">${sf.slice(0,60).map(s => `<div class="frow"><span class="d">${esc(fmtD(s.date))}</span><span class="r">${esc(s.last)}, ${esc(s.first)}</span><span class="t">${s.terminated?`<span class="badge b-gray">terminated ${esc(fmtD(s.terminated))}</span>`:'<span class="badge b-green">active</span>'}</span></div>`).join('')}${sf.length>60?`<div class="note">${sf.length-60} more in DOJ's list.</div>`:''}</div></div>`;
    const nonIM = r.docs.filter(d => d.type !== 'Informational Materials');
    const im = r.docs.filter(d => d.type === 'Informational Materials');
    html += `<div class="panel"><h3>Docket: substantive filings (${nonIM.length}) <a class="more" href="#filings=reg:${r.reg}">open in database →</a></h3><div class="feed">${nonIM.slice(0,80).map(d => `<div class="frow"><span class="d">${esc(fmtD(d.date))}</span><span><span class="r">${esc(d.short_form || d.principal || d.type)}</span></span><span class="t">${tb(d.type)} <a href="${esc(d.url)}" target="_blank" rel="noopener">PDF ↗</a></span></div>`).join('')}${nonIM.length>80?`<div class="note">Showing 80 of ${nonIM.length}; the database has the rest.</div>`:''}</div></div>`;
    if (im.length) html += `<div class="panel"><h3>Informational materials (${im.length}) <a class="more" href="#filings=reg:${r.reg}">browse all →</a></h3><div class="note">First ${Math.min(im.length,12)} shown, newest first.</div><div class="feed">${im.slice(0,12).map(d => `<div class="frow"><span class="d">${esc(fmtD(d.date))}</span><span class="r">${esc(d.principal||'')}</span><span class="t"><a href="${esc(d.url)}" target="_blank" rel="noopener">PDF ↗</a></span></div>`).join('')}</div></div>`;
  }
  box.innerHTML = html;
}

/* ---------- network / pipeline ---------- */
function renderNetwork(){
  const gov = $('#tierGov'), hubs = $('#tierHubs'), legs = $('#tierLegs');
  const mfa = C.hubs.find(h => h.id === 'mfa');
  gov.innerHTML = `<div class="ncard gov" data-hub="mfa"><h3>${esc(mfa.n)}</h3><div class="meta">${esc(mfa.sub)}</div></div>`;
  hubs.innerHTML = C.hubs.filter(h => h.id !== 'mfa').map(h => `<div class="ncard" data-hub="${h.id}"><h3>${esc(h.n)}</h3><div class="meta">${esc(h.sub)}</div></div>`).join('');
  legs.innerHTML = C.legs.map(l => { const r = REG[l.fara]; return `<div class="ncard" data-leg="${l.id}">
    <span class="fara">FARA ${l.fara}</span>${draft(l)}<h3>${esc(l.n)}</h3><div class="meta">${esc(l.who)}</div>
    <div class="money">${esc(l.money)}</div><div class="route">${routeBadge(l.route)}</div>
    ${r ? `<div class="live">${r.docs.length} filings on docket · last ${esc(fmtD(r.latest_doc))}</div>` : ''}</div>`; }).join('');
  function select(id, isHub){
    document.querySelectorAll('.ncard.sel').forEach(c => c.classList.remove('sel'));
    const el = document.querySelector(`[data-${isHub?'hub':'leg'}="${id}"]`); if (el) el.classList.add('sel');
    const d = $('#detail');
    if (!isHub) {
      const l = C.legs.find(x => x.id === id); if (!l) return;
      d.innerHTML = `<h3>${esc(l.n)} <span class="fara">· FARA ${l.fara}</span>${draft(l)}</h3>
        <p><b>Who:</b> ${esc(l.who)}</p><p><b>Route:</b> ${esc(l.route)}</p><p><b>Money:</b> ${esc(l.money)}</p>
        ${l.facts.map(f => `<p class="${/\(flag\)/.test(f)?'flag':/\(compliant\)|\(lawful\)/.test(f)?'ok':/^NEW/.test(f)?'new':''}">• ${esc(f.replace(/ \((flag|compliant|lawful|draft)\)/g,''))}${/\(draft\)/.test(f)?'<span class="draft">DRAFT</span>':''}</p>`).join('')}
        ${docLinks(l.docs)}<div class="cstat">${esc(l.comment)}</div><p><a href="${legHref(l)}">Full registrant page with live docket →</a></p>`;
      safeHash('#network=leg-' + id);
    } else {
      const h = C.hubs.find(x => x.id === id); if (!h) return;
      d.innerHTML = `<h3>${esc(h.n)}</h3><p>${esc(h.detail)}</p>${docLinks(h.docs)}`;
      safeHash('#network=hub-' + id);
    }
    d.scrollIntoView({behavior:'smooth', block:'nearest'});
  }
  $('#network').addEventListener('click', e => { const c = e.target.closest('.ncard'); if (!c) return; if (c.dataset.leg) select(c.dataset.leg,false); else if (c.dataset.hub) select(c.dataset.hub,true); });
  window._netSelect = select;
}
function routeBadge(route){
  const r = route.toLowerCase();
  if (r.includes('direct')) return '<span class="badge b-green">direct ministry</span>';
  if (r.includes('l.d.r.s')) return '<span class="badge b-amber">L.D.R.S. pipe</span>';
  if (r.includes('havas usa')) return '<span class="badge b-blue">Havas USA</span>';
  return '<span class="badge b-blue">Havas Frankfurt</span>';
}
window.flowGo = (kind, id) => { location.hash = '#network=' + kind + '-' + id; };

/* ---------- timeline ---------- */
const tlColors = {money:'#6f9bea', reg:'#c6cedd', flag:'#e4141b', press:'#f0a24a'};
function renderTimeline(filter, q){
  const box = $('#tlbox'); let html = ''; let open = false;
  C.timeline.forEach(ev => {
    if (ev.era) { if (open) html += '</div>'; html += `<div class="era">${esc(ev.era)}</div><div class="tl">`; open = true; return; }
    if (filter !== 'all' && ev.cat !== filter) return;
    if (q && !(ev.title + ' ' + ev.detail).toLowerCase().includes(q)) return;
    html += `<div class="tev"><span class="dot" style="background:${tlColors[ev.cat]}"></span><div class="d">${esc(ev.date)}</div><div class="t">${esc(ev.title)} <span class="exp">${ev.detail ? '▾' : ''}</span>${draft(ev)}</div><div class="x">${esc(ev.detail)}${docLinks(ev.docs)}</div></div>`;
  });
  if (open) html += '</div>';
  box.innerHTML = html;
}
$('#tf').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $('#tf').querySelectorAll('button').forEach(x => x.classList.remove('on')); b.classList.add('on'); renderTimeline(b.dataset.c, ''); });
$('#tlbox').addEventListener('click', e => { const t = e.target.closest('.tev'); if (!t || e.target.closest('a')) return; t.classList.toggle('open'); });

/* ---------- money ---------- */
function renderMoney(){
  let rows = `<tr><th>Registrant</th><th>Instrument</th><th style="text-align:right">Amount</th><th>Basis</th><th>Source</th></tr>`;
  let ordered = 0, received = 0;
  C.money.forEach(m => {
    const v = money(m.amount);
    if (/order/.test(m.basis)) ordered += v;
    if (/receipts/.test(m.basis) && !/cumulative/.test(m.instrument)) received += v;
    rows += `<tr><td>${esc(m.registrant)}${draft(m)}</td><td>${esc(m.instrument)}</td><td class="amt">${esc(m.amount)}</td><td>${esc(m.basis)}</td><td>${docLink(m.doc)}</td></tr>`;
  });
  rows += `<tr class="total"><td>Sworn orders (contract values)</td><td></td><td class="amt">${fmtMoney(ordered)}</td><td colspan="2">sum of order rows</td></tr>`;
  rows += `<tr class="total"><td>Sworn receipts (money actually reported received)</td><td></td><td class="amt">${fmtMoney(received)}</td><td colspan="2">sum of receipt rows, excluding cumulative restatements</td></tr>`;
  $('#moneyT').innerHTML = rows;
}


/* ---------- hero shock numbers, start-here paths ---------- */
const fmtM = n => '$' + (n/1e6).toFixed(1) + 'M';
function renderShock(){
  const P = C.payouts, N = C.ctx_network; if (!P || !N) return;
  const sp = P.recipients.find(r => r.name.startsWith('Sparkfire'));
  const share = Math.round(sp.total / P.filed_total * 100);
  const unitem = P.received - P.filed_total;
  const tiles = [
    {href:'#registrant=7649', n:'$4.5', suf:'M', l:'A month', d:"Israel's advertising order to one firm, Clock Tower X, April to December 2026. Sworn work orders.", to:4.5, dec:1, pre:'$', sf:'M'},
    {href:'#payouts', n:share, suf:'%', l:'To one company', d:`Sparkfire Technologies took ${fmtM(sp.total)} of the ${fmtM(P.filed_total)} reported paid out in 12 months. Every payment is labeled "Direct Engagement."`, to:share, dec:0, pre:'', sf:'%', hot:true},
    {href:'#ginsberg', n:N.totals.live_g, suf:'', l:'Posts, one name', d:`Of ${N.totals.live.toLocaleString()} live posts on nine Clock Tower X sites, ${N.totals.live_g.toLocaleString()} name the same author. About ${(N.totals.ginsberg_words/1e6).toFixed(2)} million words.`, to:N.totals.live_g, dec:0, pre:'', sf:'', small:' of '+N.totals.live.toLocaleString()},
    {href:'#payouts', n:(unitem/1e6).toFixed(2), l:'Not itemized', d:`${fmtM(P.received)} reported received, ${fmtM(P.filed_total)} itemized as paid out. By my calculation, the difference is still unaccounted for in the filings.`, to:unitem/1e6, dec:2, pre:'$', sf:'M'},
  ];
  $('#shock').innerHTML = `<div class="shock">${tiles.map(t => `<a class="sk${t.hot?' hot':''}" href="${t.href}"><div class="n"><span class="cu" data-to="${t.to}" data-dec="${t.dec}" data-pre="${t.pre}" data-sf="${t.sf}">${t.pre}${Number(t.to).toFixed(t.dec)}${t.sf}</span>${t.small?`<small>${t.small}</small>`:''}</div><div class="l">${esc(t.l)}</div><div class="d">${esc(t.d)}</div></a>`).join('')}</div>
  <div class="shocknote">Sources: FARA #7649 supplemental statements and Exhibit A/Bs; live site scan, ${esc(N.asof)}.</div>
  <div class="ctas"><a class="btn btn-red" href="#payouts">Follow the money</a><a class="btn btn-ghost" href="#network">Trace the pipeline</a><a class="btn btn-ghost" href="#ctxnet">Open the CTX network</a></div>`;
  const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce) return;
  document.querySelectorAll('.cu').forEach(el => {
    const to = +el.dataset.to, dec = +el.dataset.dec, pre = el.dataset.pre, sf = el.dataset.sf; const t0 = performance.now(), dur = 1400;
    const tick = t => { const k = Math.min(1,(t-t0)/dur), e = 1-Math.pow(1-k,3); el.textContent = pre + (to*e).toFixed(dec).replace(/\B(?=(\d{3})+(?!\d))/g, dec ? '$&' : ',') + sf; if (k<1) requestAnimationFrame(tick); else el.textContent = pre + (dec ? to.toFixed(dec) : Math.round(to).toLocaleString('en-US')) + sf; };
    requestAnimationFrame(tick);
  });
}
function ginsFeature(){
  const N = C.ctx_network; if (!C.ginsberg_page || !N) return '';
  return `<a class="path gfeat" href="#ginsberg"><img src="assets/ginsberg-doc127-p56.jpg" width="106" height="106" alt=""><div><div class="k">Featured player</div><h3>Mark Ginsberg</h3><p>One name on ${N.totals.live_g.toLocaleString()} articles across nine Clock Tower X websites. See what he swore to DOJ, what is published under his name, and what is yet to be verified.</p><span class="go">Open his page →</span></div></a>`;
}
function paths(){
  const nDocs = F ? F.stats.documents.toLocaleString() : 'Thousands of';
  const P = C.payouts;
  const items = [
    ['#payouts','Follow the money','The Payouts', P ? `Who got the ${fmtM(P.filed_total)} Clock Tower X paid out, and when.` : 'Who got paid, and when.'],
    ['#network','Map the routes','The Pipeline', 'Ten registered legs, eight active, three ways the money travels.'],
    ['#ctxnet','Read the output','The Networks', 'Nine Clock Tower X sites, three Piro sites, and what they publish.'],
    ['#cast','Meet them','The Cast', 'The people and firms the filings put on the record.'],
    ['#timeline','Replay it','The Timeline', 'From the 545 million shekel budget to this week.'],
    ['#filings','Check my work',`${nDocs} Filings`, 'Every document DOJ holds on Israel registrants, searchable and linked.'],
  ];
  return items.map(([h,k,t,d]) => `<a class="path" href="${h}"><div class="k">${esc(k)}</div><h3>${esc(t)}</h3><p>${esc(d)}</p><span class="go">Open →</span></a>`).join('');
}

/* ---------- patterns panel (curated.patterns) ---------- */
function patterns(){
  const Q = C.patterns; if (!Q) return '';
  return `<div class="sechead"><h3>New patterns in the filings</h3></div>
  <p class="lede">What changed as of ${esc(Q.asof)}. Each one links to the document it comes from.</p>
  <div class="patgrid">${Q.items.map(p => `<div class="panel pat"><h3>${esc(p.k)}</h3><p>${esc(p.t)}</p>${docLinks(p.docs)}${p.href?`<div><a href="${p.href}">See the networks →</a></div>`:''}</div>`).join('')}</div>`;
}
function secondNetwork(){
  const S = C.second_network; if (!S) return '';
  return `<h2 id="pironet" style="margin-top:44px">Piro: The Second Network</h2>
  <p class="lede">Piro, Inc. (FARA #<a href="#registrant=7732">7732</a>) files material from three websites, distributed on behalf of Havas Media Germany for Israel's Government Advertising Agency.</p>
  <div class="twrap"><table><thead><tr><th>Site</th><th>Live pages</th><th>Earliest page date</th><th>First filed</th><th>Dated Dec 16 or 18</th><th>How it describes itself</th></tr></thead><tbody>
  ${S.rows.map(x => `<tr><td><b><a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.n)} ↗</a></b></td><td>${x.live}</td><td>${esc(x.first)}</td><td>${esc(x.filed)}</td><td>${x.last}</td><td>${esc(x.says)}</td></tr>`).join('')}
  <tr><td><b>Total</b></td><td><b>${S.rows.reduce((a,x)=>a+x.live,0)}</b></td><td></td><td></td><td><b>${S.rows.reduce((a,x)=>a+x.last,0)}</b></td><td></td></tr></tbody></table></div>
  <div class="alert"><b>About these counts:</b> ${esc(S.note)}</div>`;
}

/* ---------- payouts ---------- */
let PAYSEL = '';
function renderPayouts(){
  const P = C.payouts, box = $('#paybox'); if (!P) return; box.classList.remove('loading');
  const max = P.recipients[0].total;
  const cls = n => n.startsWith('Sparkfire') ? 'sp' : n.startsWith('Portman') ? 'pm' : '';
  const sp = P.recipients.find(r => r.name.startsWith('Sparkfire'));
  const spRows = P.ledger.filter(l => l[1].startsWith('Sparkfire'));
  const big = spRows.reduce((a,b) => b[3] > a[3] ? b : a);
  const mmax = Math.max(...P.months.map(m => m.sparkfire + m.portman + m.other));
  const mon = m => { const [y,mm] = m.split('-'); return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+mm-1] + (mm === '01' || m === P.months[0].m ? " '" + y.slice(2) : ''); };
  const p1 = P.recipients.reduce((s,r) => s + r.p1, 0), p2 = P.recipients.reduce((s,r) => s + r.p2, 0);
  const rate1 = p1/6, rate2 = p2/6, unitem = P.received - P.filed_total;
  const three = P.recipients.find(r => r.name.startsWith('Three Tech')), cloud = P.recipients.find(r => r.name.startsWith('CloudLogics'));
  box.innerHTML = `
  <div class="eyebrow">Clock Tower X LLC · FARA #7649</div>
  <h2 class="title">The Payout Trail</h2>
  <p class="lede">Clock Tower X is the registrant Israel's ad dollars flow through. Twice a year it has to swear to DOJ who it paid. This page is those two lists, read line by line: ${P.ledger.length} payments to ${P.recipients.length} recipients between September 2025 and September 2026.</p>
  <div class="alert amber"><b>A note on the data.</b> The second list (filed October 30, 2026) is a scan, read by OCR. The first list (May 18, 2026) has a text layer and ties to the filed total to the cent. My read of the second list falls ${fmtMoney(P.gap).replace('.00','')} short of the filed total.</div>
  <div class="pstrip">
    <div><b>${fmtMoney(P.filed_total).replace('.40','')}</b><span>Filed as paid out</span></div>
    <div><b>${P.ledger.length}</b><span>Itemized payments</span></div>
    <div><b>${P.recipients.length}</b><span>Recipients</span></div>
    <div><b>${share(sp.total, P.read_total)}%</b><span>To Sparkfire</span></div>
  </div>

  <div class="sechead"><h3>Who got paid</h3></div>
  <p class="note" style="margin-top:0">Tap a recipient to filter the payment ledger below. Recipient names are normalized across spelling variants.</p>
  <div class="pbars" id="pbars">${P.recipients.map(r => `<button class="pbar ${cls(r.name)}" data-n="${esc(r.name)}"><span class="nm">${esc(r.name)}<small>${esc(r.purpose)} · ${r.n} payment${r.n>1?'s':''}</small></span><span class="tr"><span class="fi" data-w="${(r.total/max*100).toFixed(2)}"></span></span><span class="am">${fmtM(r.total)}<small>${share(r.total,P.read_total)}% of itemized</small></span></button>`).join('')}</div>

  <div class="sechead"><h3>When</h3></div>
  <div class="legend"><span><i style="background:var(--red-bright)"></i>Sparkfire Technologies</span><span><i style="background:var(--silver)"></i>Portman Road Strategies</span><span><i style="background:#3c64a8"></i>Everyone else</span></div>
  <div class="mchart-wrap"><div class="mchart">${P.months.map(m => { const t = m.sparkfire+m.portman+m.other; return `<div class="mcol" title="${esc(mon(m.m))}: ${fmtMoney(t)} (Sparkfire ${fmtMoney(m.sparkfire)}, Portman Road ${fmtMoney(m.portman)}, others ${fmtMoney(m.other)})"><div class="tot">${fmtM(t)}</div><div class="stk" style="height:calc((100% - 20px) * ${(t/mmax).toFixed(4)})"><i class="s" style="flex:${m.sparkfire} 1 0"></i><i class="p" style="flex:${m.portman} 1 0"></i><i class="o" style="flex:${m.other} 1 0"></i></div></div>`; }).join('')}</div>
  <div class="mlabels">${P.months.map(m => `<span>${esc(mon(m.m))}</span>`).join('')}</div></div>

  <div class="sechead"><h3>What stands out</h3></div>
  <div class="callouts">
    <div class="callout"><h4>Sparkfire Technologies</h4><div class="big">${fmtM(sp.total)}</div><p>${sp.n} payments from ${esc(fmtD(sp.first))} to ${esc(fmtD(sp.last))}. Every one is labeled "Direct Engagement" in the filings. The largest single payment, ${fmtMoney(big[3]).replace('.00','')}, is dated ${esc(fmtD(big[0]))}.</p><p><a href="#payouts=Sparkfire%20Technologies">Filter the ledger to Sparkfire ↓</a> · <a href="#cast">Cast entry →</a></p></div>
    <div class="callout"><h4>The pace is rising</h4><div class="big">+${Math.round((rate2/rate1-1)*100)}%</div><p>Average monthly payouts went from about ${fmtM(rate1)} in the first filed six months to about ${fmtM(rate2)} in the second.</p></div>
    <div class="callout"><h4>Not itemized</h4><div class="big">$${(unitem/1e6).toFixed(2)}M</div><p>The filings report ${fmtM(P.received)} received through 9/30/26 and ${fmtM(P.filed_total)} paid out. By my calculation, the difference is still unaccounted for in the filings. Mark Ginsberg, listed as a subcontractor, does not appear as a payee in either appendix.</p><p><a href="#ctxnet">What he is credited with →</a></p></div>
    <div class="callout"><h4>Yet to be verified</h4><p><b style="color:#fff">${esc(three.name)}</b>: ${fmtMoney(three.total).replace('.00','')} in ${three.n} payments, labeled "${esc(three.purpose)}." Ownership is still unconfirmed.</p><p><b style="color:#fff">${esc(cloud.name)}</b>: ${fmtMoney(cloud.total)}, purpose illegible in the scan.</p></div>
  </div>

  <div class="sechead"><h3>The ledger</h3></div>
  <div class="filters"><select id="payrec" aria-label="Filter by recipient"><option value="">All recipients</option>${P.recipients.map(r => `<option value="${esc(r.name)}">${esc(r.name)}</option>`).join('')}</select><span class="count" id="paycount"></span></div>
  <div class="twrap" style="max-height:620px;overflow-y:auto"><table id="payT"></table></div>
  <p class="note">Sources: ${docLink('ctx4')} (Oct 2025 to Mar 2026) and ${docLink('ctxsupp2')} (Apr to Sep 2026), Item 15(a) appendices. Download the full ledger as a spreadsheet on request: localtip@proton.me.</p>`;
  const fill = () => {
    const rows = P.ledger.filter(l => !PAYSEL || l[1] === PAYSEL).sort((a,b) => b[0].localeCompare(a[0]));
    const tot = rows.reduce((s,l) => s + l[3], 0);
    $('#payT').innerHTML = `<tr><th>Date</th><th>Recipient</th><th>Purpose (as filed)</th><th style="text-align:right">Amount</th><th>Filing</th></tr>` + rows.map(l => `<tr><td class="nw">${esc(fmtD(l[0]))}</td><td>${esc(l[1])}</td><td>${esc(l[2])}</td><td class="amt">${fmtMoney(l[3])}</td><td>${docLink(l[4])}</td></tr>`).join('') + `<tr class="total"><td>${rows.length} payments</td><td></td><td></td><td class="amt">${fmtMoney(tot)}</td><td></td></tr>`;
    $('#paycount').textContent = PAYSEL ? PAYSEL : 'All recipients';
    document.querySelectorAll('.pbar').forEach(b => b.classList.toggle('on', b.dataset.n === PAYSEL));
    $('#payrec').value = PAYSEL;
  };
  window._paySelect = n => { PAYSEL = n; fill(); const t = $('#payT'); if (n && t) t.closest('.twrap').scrollIntoView({behavior:'smooth', block:'center'}); };
  $('#pbars').addEventListener('click', e => { const b = e.target.closest('.pbar'); if (!b) return; window._paySelect(PAYSEL === b.dataset.n ? '' : b.dataset.n); });
  $('#payrec').addEventListener('change', e => { PAYSEL = e.target.value; fill(); });
  fill();
  requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll('.pbar .fi').forEach(f => f.style.width = f.dataset.w + '%')));
}
const share = (a,b) => Math.round(a/b*100);

/* ---------- cast / docs / updates / articles / beyond ---------- */
function renderCast(){
  $('#castbox').innerHTML = C.cast.map(p => `<div class="pcard"><h3>${esc(p.name)}</h3><span class="role">${esc(p.role)}</span>${draft(p)}<p>${esc(p.bio)}</p>${p.name === 'Mark Ginsberg' && C.ginsberg_page ? '<p><a href="#ginsberg">Full page: the byline, by the numbers →</a></p>' : ''}${p.name.startsWith('Mike Shields') ? '<p><a href="#payouts=Portman%20Road%20Strategies">See all 31 payments in the ledger →</a></p>' : ''}${docLinks(p.docs)}</div>`).join('');
}
function renderDocs(q){
  const list = C.docs.filter(d => !q || (d.label + ' ' + d.note + ' ' + d.tags).toLowerCase().includes(q));
  $('#docbox').innerHTML = list.map(d => `<div class="docrow"><a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.label)} ↗</a>${draft(d)}<div class="why">${esc(d.note)}</div></div>`).join('') || '<div class="note">No annotated documents match. Try the <a href="#filings">Filings</a> database.</div>';
}
$('#docfilter').addEventListener('input', e => renderDocs(e.target.value.toLowerCase()));
function renderUpdates(){
  $('#upbox').innerHTML = C.updates.map(u => `<div class="uentry"><div class="d">${esc(u.date)}${draft(u)}</div><p>${u.text.includes('<a ') ? u.text : esc(u.text)}</p></div>`).join('');
}
function renderArticles(){
  $('#artbox').innerHTML = (C.articles||[]).map(a => `<div class="pcard"><h3>${esc(a.t)}</h3><span class="role">${esc(a.role)}</span><p>${esc(a.p)}</p><p><a href="${esc(a.url)}" target="_blank" rel="noopener">Read the article</a></p></div>`).join('');
}
function renderBeyond(){
  $('#beyondbox').innerHTML = (C.beyond||[]).map(b => { const r = REG[b.fara]; return `<div class="pcard"><h3><a href="#registrant=${b.fara}">${esc(b.n)}</a></h3><span class="role">${esc(b.role)}, FARA #${b.fara}</span>${draft(b)}<p>${esc(b.text)}</p>${r ? `<p class="note" style="margin:4px 0 0">Docket: ${r.docs.length} Israel-tagged or registrant-level filings · latest ${esc(fmtD(r.latest_doc))} · <a href="#registrant=${b.fara}">registrant page</a></p>` : ''}</div>`; }).join('');
}


/* ---------- Clock Tower X content network ---------- */
function renderCtxNet(){
  const N = C.ctx_network, box = $('#ctxbox'); if (!N) return; box.classList.remove('loading');
  const T = N.totals, sum = k => N[k].reduce((a,x)=>a+(x.reported||0),0);
  const pct = (a,b) => b ? Math.round(100*a/b)+'%' : '';
  box.innerHTML = `<h2>Clock Tower X: The Content Network ${draft(N)}</h2>
  <p class="lede">Clock Tower X LLC (FARA #<a href="#registrant=7649">7649</a>) runs nine branded websites, places pieces in outside outlets and posts on five main social platforms, all filed as informational materials “on behalf of” HAVAS Media Network under the label “Combat Anti-Semitism.” Below: each site, the item count the company itself reports, and the counts from the filed copies.</p>
  <div class="stats"><div class="stat"><b>${T.all.toLocaleString()}</b><span>items reported Apr-Sep 2026</span></div><div class="stat"><b>${T.websites}</b><span>website items</span></div><div class="stat"><b>${T.outlets}</b><span>third-party outlet pieces</span></div><div class="stat"><b>${T.social}</b><span>social posts</span></div><div class="stat"><b>${T.live_g}/${T.live}</b><span>live posts naming Ginsberg (${pct(T.live_g,T.live)})</span></div><div class="stat"><b>${T.filed_ginsberg}/${T.filed_distinct}</b><span>filed articles naming Ginsberg (${pct(T.filed_ginsberg,T.filed_distinct)})</span></div></div>
  <h3>The nine sites</h3>
  <div class="twrap"><table><thead><tr><th>Site</th><th>Domain (as filed)</th><th>Reported items</th><th>Live posts</th><th>Live posts naming Ginsberg</th><th>Filed pages</th><th>Filed, Ginsberg</th><th>First filed</th><th>What it publishes</th></tr></thead><tbody>
  ${N.sites.map(s=>`<tr><td><b>${esc(s.n)}</b></td><td>${esc(s.domain)}</td><td>${s.reported}</td><td>${s.live}</td><td>${s.live_g} (${pct(s.live_g,s.live)}), from ${esc(s.live_g_first)}</td><td>${s.filed}</td><td>${s.ginsberg}</td><td>${esc(s.first)}</td><td>${esc(s.theme)}</td></tr>`).join('')}
  <tr><td><b>Total</b></td><td></td><td><b>${sum('sites')}</b></td><td><b>${N.sites.reduce((a,x)=>a+x.live,0)}</b></td><td><b>${N.sites.reduce((a,x)=>a+x.live_g,0)} (${pct(N.sites.reduce((a,x)=>a+x.live_g,0),N.sites.reduce((a,x)=>a+x.live,0))})</b></td><td><b>${N.sites.reduce((a,x)=>a+x.filed,0)}</b></td><td><b>${N.sites.reduce((a,x)=>a+x.ginsberg,0)}</b></td><td></td><td></td></tr></tbody></table></div>
  <h3>Third-party outlets</h3>
  <div class="twrap"><table><thead><tr><th>Outlet</th><th>Reported items</th><th>Distinct pieces in filings</th><th>Ginsberg</th></tr></thead><tbody>
  ${N.outlets.map(o=>`<tr><td>${esc(o.n)}</td><td>${o.reported}</td><td>${o.filed??''}</td><td>${o.ginsberg??''}</td></tr>`).join('')}</tbody></table></div>
  <h3>Social posts by platform</h3>
  <div class="twrap"><table><thead><tr><th>Platform</th><th>Reported posts</th></tr></thead><tbody>${N.social.map(o=>`<tr><td>${esc(o.n)}</td><td>${o.reported}</td></tr>`).join('')}</tbody></table></div>
  <p class="note">The nine sites sum to ${sum('sites')}; the 630 website total also includes one unclassified TikTok link. Filed-page totals here cover the nine sites only; the 483 / 62 in the header cards also include outlet pieces and articles whose site could not be identified.</p>
  <p class="note">Account names are cut off in the filing, so social posts cannot be split by account.</p>
  <h3>Mark Ginsberg</h3><p>${esc(N.ginsberg)}</p>${C.ginsberg_page ? '<p><a href="#ginsberg">See his full page →</a></p>' : ''}
  <h3>The “peace” brands and Sparkfire</h3><p>${esc(N.brands)}</p>
  <div class="alert"><b>How these were counted:</b> ${esc(N.note)}</div>${secondNetwork()}`;
}

/* ---------- Mark Ginsberg page (curated.ginsberg_page) ---------- */
function renderGinsberg(){
  const G = C.ginsberg_page, N = C.ctx_network, box = $('#ginsbox'); if (!G || !N) return; box.classList.remove('loading');
  const T = N.totals, max = Math.max(...G.months.map(m => m.words));
  const MN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const mon = (m,i) => MN[+m.slice(5)-1] + (i === 0 || m.slice(5) === '01' ? " '" + m.slice(2,4) : '');
  const k = n => Math.round(n/1000) + 'K';
  const rows = N.sites.slice().sort((a,b) => b.live_g - a.live_g);
  box.innerHTML = `
  <div class="eyebrow">Clock Tower X LLC · FARA #7649 · Subcontractor</div>
  <div class="ghead"><img src="assets/ginsberg-doc127-p56.jpg" width="106" height="106" alt="Author photo shown beside Mark Ginsberg's name on Justorium"><div><h2 class="title">Mark Ginsberg</h2>
  <p class="note">Author photo as it appears beside his name on Justorium, from ${docLink('ctx127')}, page 56.</p></div></div>
  <p class="lede">His name is on ${T.live_g.toLocaleString()} articles across nine websites that Clock Tower X runs on behalf of the State of Israel. His sworn federal form calls him a part-time subcontractor and leaves out any writing. This page covers his registered role and the work published under his name.</p>
  <div class="pstrip">
    <div><b>${T.live_g.toLocaleString()}</b><span>Live posts naming him</span></div>
    <div><b>${share(T.live_g,T.live)}%</b><span>Of all ${T.live.toLocaleString()} posts</span></div>
    <div><b>${(T.ginsberg_words/1e6).toFixed(2)}M</b><span>Words</span></div>
    <div><b>9 of 9</b><span>Sites with his name</span></div>
  </div>

  <div class="sechead"><h3>What he swore to DOJ</h3></div>
  <div class="gsworn"><figure><img src="assets/ginsberg-speaking.jpg" width="720" height="960" alt="Man in a red quarter-zip sweater speaking into a microphone at a podium" loading="lazy"><figcaption>Photo: Mark Ginsberg's public Facebook page.</figcaption></figure><div><div class="twrap"><table><tbody>
    <tr><td><b>Filed</b></td><td>March 3, 2026, on a short form signed under penalty of perjury</td></tr>
    <tr><td><b>Occupation</b></td><td>"Subcontractor, consultant"</td></tr>
    <tr><td><b>Citizenship</b></td><td>United States</td></tr>
    <tr><td><b>Foreign principal</b></td><td>HAVAS Media Network</td></tr>
    <tr><td><b>Services</b></td><td>"Strategic communications, planning, and media services" for Havas' engagement by the State of Israel, for a nationwide U.S. campaign "to combat antisemitism"</td></tr>
    <tr><td><b>Political activity</b></td><td>Yes</td></tr>
    <tr><td><b>Time</b></td><td>Part time</td></tr>
    <tr><td><b>Pay</b></td><td>Salary, "not based solely on services rendered to the foreign principal(s)." No amount and no payer named</td></tr>
    <tr><td><b>Start date</b></td><td>February 1, 2026, per Clock Tower X's May 18 supplemental</td></tr>
  </tbody></table></div>
  ${docLinks(['ctxsfg','ctx4'])}</div></div>

  <div class="gdocs">
    <figure class="gdoc"><img src="assets/gins-form-pay.jpg" width="1360" height="308" alt="Items 13 and 14 of the form: part time basis is checked, and Salary: Not based solely on services rendered to the foreign principal(s) is checked with no amount" loading="lazy"><figcaption>His form, page 2: part time, on a salary, no amount given. ${docLink('ctxsfg')}</figcaption></figure>
    <figure class="gdoc"><img src="assets/gins-form-signature.jpg" width="1360" height="335" alt="Execution section of the form, dated 03/03/2026, printed name Mark Ginsberg, signed /s/Mark Ginsberg" loading="lazy"><figcaption>His electronic signature, under penalty of perjury. Same page.</figcaption></figure>
  </div>

  <div class="sechead"><h3>How the sites present him</h3></div>
  <div class="gdocs">
    <figure class="gdoc"><img src="assets/gins-bio-innovascope.jpg" width="1310" height="282" alt="Innovascope About the Author box: Mark Ginsberg writes for Innovascope. Mark is an Israel-based writer and commentator on technology and artificial intelligence" loading="lazy"><figcaption>Innovascope: a tech and AI writer. First lines of the bio only; the rest is cropped. ${docLink('ctx127')}, page 66.</figcaption></figure>
    <figure class="gdoc"><img src="assets/gins-bio-culturavia.jpg" width="1405" height="448" alt="Culturavia About the Author box: Mark Ginsberg is a journalist, digital strategist and commentator" loading="lazy"><figcaption>Culturavia: a journalist and digital strategist. Same filing, page 104.</figcaption></figure>
  </div>
  <div class="gdocs one">
    <figure class="gdoc"><img src="assets/gins-byline-paxpoint.jpg" width="1405" height="645" alt="PaxPoint article Reviving the Negev Forum, dated December 22, 2026, with Mark Ginsberg's photo and byline" loading="lazy"><figcaption>A PaxPoint article under his byline, filed with DOJ the day after it was published. Same filing, page 12.</figcaption></figure>
  </div>

  <div class="sechead"><h3>Words published under his name, by month</h3></div>
  <div class="mchart-wrap"><div class="mchart">${G.months.map((m,i) => `<div class="mcol" title="${esc(mon(m.m,i))}: ${m.words.toLocaleString()} words in ${m.posts} posts"><div class="tot">${k(m.words)}</div><div class="stk" style="height:calc((100% - 20px) * ${(m.words/max).toFixed(4)})"><i class="s" style="flex:1 1 0"></i></div></div>`).join('')}</div>
  <div class="mlabels">${G.months.map((m,i) => `<span>${esc(mon(m.m,i))}</span>`).join('')}</div></div>
  <p class="note">By the date shown on each live post, through ${esc(G.asof)}. Output jumped in July 2026: ${k(G.months.find(m=>m.m==='2026-06').words)} words in June, ${k(G.months.find(m=>m.m==='2026-07').words)} in July.</p>
  <details><summary>Show the monthly numbers as a table</summary><div class="twrap"><table><thead><tr><th>Month</th><th>Posts</th><th>Words</th></tr></thead><tbody>${G.months.map(m => `<tr><td>${MN[+m.m.slice(5)-1]} ${m.m.slice(0,4)}</td><td>${m.posts}</td><td>${m.words.toLocaleString()}</td></tr>`).join('')}</tbody></table></div></details>

  <div class="sechead"><h3>Site by site</h3></div>
  <div class="twrap"><table><thead><tr><th>Site</th><th>Posts naming him</th><th>Share of site</th><th>Words</th><th>What it publishes</th></tr></thead><tbody>
  ${rows.map(s => `<tr><td><b>${esc(s.n)}</b></td><td>${s.live_g}</td><td>${share(s.live_g,s.live)}%</td><td>${G.words[s.domain].toLocaleString()}</td><td>${esc(s.theme)}</td></tr>`).join('')}</tbody></table></div>

  <div class="sechead"><h3>What stands out</h3></div>
  <div class="callouts">
    <div class="callout"><h4>Dated before his start</h4><div class="big">${G.before_start}</div><p>Live posts naming him carry dates before his listed February 1 start. ${G.before_form} are dated before his March 3 form.</p></div>
    <div class="callout"><h4>The pace</h4><div class="big">13,000</div><p>Words a day, on average, since midday November 21: 132 posts and about 495,000 words in 38 days.</p></div>
    <div class="callout"><h4>One minute</h4><div class="big">${G.max_day}</div><p>Posts naming him share a single publish time: December 19, 2025, 15:43.</p></div>
    <div class="callout"><h4>Two bios</h4><p>FactSignal, Innovascope and Econora call him an Israel-based writer on technology and AI. Justorium, Culturavia and Compassion Pulse call him a "journalist, digital strategist and commentator." None of these bios mentions his FARA registration. The pages do carry the State of Israel label.</p></div>
    <div class="callout"><h4>Hidden on Cognitura</h4><div class="big">108</div><p>Cognitura posts name him in the page data but not in the visible text. The six Cognitura articles filed December 27 show no author.</p></div>
    <div class="callout"><h4>ChatGPT-tagged links</h4><div class="big">2</div><p>An earlier scan by this site found links tagged utm_source=chatgpt.com in two posts. As of ${esc(G.asof)} the tags are gone. Both posts were last modified November 29. How those posts were written is still unverified.</p></div>
  </div>

  <div class="sechead"><h3>Yet to be verified</h3></div>
  <div class="method">
    <p><b>Who wrote the articles.</b> His name is on the posts. Who drafted them, and whether he had help or used software, is unconfirmed.</p>
    <p><b>When his name was added.</b> In filed copies through November 19, his name appears on ${T.filed_ginsberg} of ${T.filed_distinct} distinct articles, the earliest filed September 25, 2026. The sites were edited in bulk in September and November. Older posts may have gained his name later. That is still being checked.</p>
    <p><b>What he is paid.</b> No filing gives an amount, and he is not listed as a payee in either Clock Tower X payment appendix.</p>
  </div>
  <div class="alert amber"><b>For the record:</b> He registered with DOJ, and his form is public. No one is accusing him of breaking the law here. He is not Marc Ginsberg, the former U.S. ambassador to Morocco.</div>
  ${G.comment ? `<div class="alert"><b>Request for comment:</b> ${esc(G.comment)}</div>` : ''}
  <p class="note">Sources: the filings linked above, ${docLink('ctx127')} and ${docLink('ctx128')}, and this site's scan of the nine sites' public feeds and pages on ${esc(G.asof)}. Counts and word totals are this site's own calculations. <a href="#ctxnet">See the full content network →</a></p>`;
}

/* ---------- global search ---------- */
function globalSearch(q){
  q = q.trim().toLowerCase();
  const out = [];
  if (q.length < 2) { $('#searchbox').innerHTML = ''; $('#searchlede').textContent = 'Type at least two characters.'; return; }
  C.legs.filter(l => (l.n+' '+l.who+' '+l.route+' '+l.facts.join(' ')).toLowerCase().includes(q)).forEach(l => out.push(['Leg', `<a href="${legHref(l)}">${esc(l.n)}</a> · FARA ${l.fara}`]));
  C.cast.filter(p => (p.name+' '+p.role+' '+p.bio).toLowerCase().includes(q)).forEach(p => out.push(['Cast', `<a href="#cast">${esc(p.name)}</a> · ${esc(p.role)}`]));
  C.docs.filter(d => (d.label+' '+d.note+' '+d.tags).toLowerCase().includes(q)).forEach(d => out.push(['Document', `<a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.label)} ↗</a>`]));
  C.timeline.filter(e => !e.era && (e.title+' '+e.detail).toLowerCase().includes(q)).forEach(e => out.push(['Timeline', `<a href="#timeline">${esc(e.date)}: ${esc(e.title)}</a>`]));
  if (F) {
    F.registrants.filter(r => (r.name+' '+r.reg+' '+r.principals.map(p=>p.name).join(' ')+' '+r.short_forms.map(s=>s.last+' '+s.first).join(' ')).toLowerCase().includes(q)).forEach(r => out.push(['Registrant', `<a href="#registrant=${r.reg}">${esc(r.name)}</a> · #${r.reg} · ${r.docs.length} docs`]));
    const fd = allDocs().filter(d => ((d.principal||'')+' '+(d.short_form||'')+' '+d.url).toLowerCase().includes(q));
    if (fd.length) out.push(['Filings', `<a href="#filings=q:${encodeURIComponent(q)}">${fd.length} filings match in the database →</a>`]);
  }
  $('#searchlede').textContent = `${out.length} results for "${q}"`;
  $('#searchbox').innerHTML = out.slice(0, 80).map(([k,h]) => `<div class="sr"><span class="k">${k}</span>${h}</div>`).join('') || '<div class="note">Nothing matched.</div>';
}
$('#q').addEventListener('input', e => { const v = e.target.value; if (!v) { showTab('dashboard'); return; } showTab('search'); globalSearch(v); });

/* ---------- routing ---------- */
function showTab(id){
  document.body.classList.toggle('home', id === 'dashboard');
  document.querySelectorAll('main section').forEach(s => s.classList.toggle('active', s.id === id));
  document.querySelectorAll('nav a.tab').forEach(b => b.classList.toggle('active', b.dataset.s === id));
  window.scrollTo({top: 0});
}
function route(){
  const h = location.hash.replace('#','') || 'dashboard';
  const [tab, sel] = h.split('=');
  if (tab === 'registrant') { showTab('registrants'); renderRegistrants(sel); return; }
  const known = ['dashboard','payouts','filings','registrants','network','ctxnet','ginsberg','timeline','money','cast','docs','updates','articles','beyond'];
  // legacy hashes from the August site
  const legacy = {regs:'registrants'};
  const t = known.includes(tab) ? tab : (legacy[tab] || 'dashboard');
  showTab(t);
  if (t === 'registrants') renderRegistrants();
  if (t === 'payouts' && sel) setTimeout(() => window._paySelect && window._paySelect(decodeURIComponent(sel)), 50);
  if (t === 'filings' && sel) setFilingsPreset(sel);
  if (t === 'network' && sel) { const [kind, id] = sel.split('-'); if (window._netSelect && id) window._netSelect(id, kind === 'hub'); }
}
window.addEventListener('hashchange', route);
})();
