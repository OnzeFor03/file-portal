(function(){
'use strict';
const C = window.SITE_CONFIG;
const sb = supabase.createClient(C.supabaseUrl, C.supabaseKey);
const $ = (s, r=document) => r.querySelector(s);
const app = $('#main');
let session = null;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtDate = d => { const x = new Date(d); return x.getFullYear()+'.'+String(x.getMonth()+1).padStart(2,'0')+'.'+String(x.getDate()).padStart(2,'0'); };
const fmtSize = n => !n ? '' : n < 1024*1024 ? Math.max(1,Math.round(n/1024))+' KB' : (n/1024/1024).toFixed(1)+' MB';
const role = () => session?.user?.app_metadata?.role;
const isStaff = () => role()==='staff' || role()==='admin';   // файл байршуулах, татах эрхтэй
const isAdmin = () => role()==='admin';
const dispName = () => { const u=session?.user; return (u?.user_metadata?.full_name || (u?.email||'').split('@')[0] || '').trim(); };
const toEmail = v => { v=v.trim(); return v.includes('@') ? v : v.toLowerCase()+'@'+C.loginDomain; };
const pubUrl = (f, dl) => sb.storage.from(C.bucket).getPublicUrl(f.storage_path, dl ? {download: f.original_name} : undefined).data.publicUrl;

const ICO = {
  ok:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  bad:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 7v6"/><path d="M12 17h.01"/></svg>',
  info:'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/></svg>'
};
function toast(msg, bad, kind){
  const host = $('#toast'); if(!host) return;
  const el = document.createElement('div');
  el.className = 'toast-i ' + (bad ? 'bad' : (kind || 'ok'));
  el.innerHTML = '<span class="toast-ic" aria-hidden="true">' + (bad ? ICO.bad : ICO[kind||'ok']) + '</span><span class="toast-m"></span><button type="button" class="toast-x" aria-label="Хаах">×</button>';
  $('.toast-m', el).textContent = msg;
  const close = () => { if(el.classList.contains('out')) return; el.classList.add('out'); setTimeout(()=>el.remove(), 320); };
  $('.toast-x', el).onclick = close;
  host.appendChild(el);
  while(host.children.length > 4) host.firstChild.remove();
  requestAnimationFrame(()=>requestAnimationFrame(()=>el.classList.add('in')));
  setTimeout(close, bad ? 5000 : 3600);
}
function loadScript(src){ return new Promise((res,rej)=>{ if(loadScript[src]) return res(); const s=document.createElement('script'); s.src=src; s.onload=()=>{loadScript[src]=1;res();}; s.onerror=()=>rej(new Error('load '+src)); document.head.appendChild(s); }); }
const badge = ext => `<div class="badge ft-${esc(ext)}">${esc(ext.toUpperCase())}</div>`;
const skCards = (n=3) => '<div class="flist" aria-hidden="true">' + Array.from({length:n}, () => '<div class="card sk-card"><i class="sk sk-badge"></i><div class="sk-body"><i class="sk sk-l w60"></i><i class="sk sk-l w40"></i><i class="sk sk-l w80"></i></div></div>').join('') + '</div>';
const skeletonPage = () => '<div class="sk-head" aria-hidden="true"><i class="sk sk-l w30 big"></i><i class="sk sk-l w50"></i></div>' + skCards(4);

/* ---------- v3: автомат ангилал (өргөтгөлөөр) ---------- */
const KINDS = ['Word','Excel','PDF','PowerPoint','Зураг','Бусад'];
const EXT_KIND = {};
[['Word','doc docx rtf odt'],['Excel','xls xlsx csv ods'],['PDF','pdf'],['PowerPoint','ppt pptx odp'],['Зураг','png jpg jpeg webp gif svg bmp heic']].forEach(([k,xs])=>xs.split(' ').forEach(x=>EXT_KIND[x]=k));
const extOf = name => { const m = /\.([A-Za-z0-9]{1,10})$/.exec(name||''); return m ? m[1].toLowerCase() : ''; };
const kindOf = ext => EXT_KIND[String(ext||'').toLowerCase()] || 'Бусад';
const KIND_CLASS = {'Word':'k-word','Excel':'k-excel','PDF':'k-pdf','PowerPoint':'k-ppt','Зураг':'k-img','Бусад':'k-other'};
const kindPill = k => `<span class="kp ${KIND_CLASS[k]}">${esc(k)}</span>`;
const KIND_EXTS = {'Word':['doc','docx','rtf','odt'],'Excel':['xls','xlsx','csv','ods'],'PDF':['pdf'],'PowerPoint':['ppt','pptx','odp'],'Зураг':['png','jpg','jpeg','webp','gif','svg','bmp','heic']};
const ALL_KNOWN = Object.values(KIND_EXTS).flat();
const MIME = Object.assign({}, {pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
 rtf:'application/rtf',odt:'application/vnd.oasis.opendocument.text',csv:'text/csv',ods:'application/vnd.oasis.opendocument.spreadsheet',ppt:'application/vnd.ms-powerpoint',pptx:'application/vnd.openxmlformats-officedocument.presentationml.presentation',odp:'application/vnd.oasis.opendocument.presentation',
 png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',svg:'image/svg+xml',bmp:'image/bmp',heic:'image/heic',txt:'text/plain',zip:'application/zip'});
const IMG_EXTS = ['png','jpg','jpeg','webp','gif','svg','bmp'];

/* ---------- v3: нэвтэрсэн хэрэглэгчийн нэр ---------- */
const TEAM_EMAIL = 'team@' + C.loginDomain;
const NAME_KEY = 'fp_team_name';
const isTeam = () => (session?.user?.email||'').toLowerCase() === TEAM_EMAIL;
const savedName = () => { try { return (localStorage.getItem(NAME_KEY)||'').trim(); } catch(e){ return ''; } };
const myName = () => (isTeam() ? savedName() : '') || dispName();
const fmtDay = d => String(d||'').slice(0,10).replace(/-/g,'.');
const todayStr = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
async function pmCountRefresh(){
  const el = $('#pmCount'); if(!el) return;
  const {count, error} = await sb.from('phone_mail_entries').select('id',{count:'exact',head:true});
  if(error){ el.hidden = true; return; }
  el.textContent = count||0; el.hidden = false;
}

function parseHash(){
  const h = location.hash.replace(/^#/,'') || '/';
  const [path, qs] = h.split('?');
  return { parts: path.split('/').filter(Boolean), q: new URLSearchParams(qs||'') };
}
function setNav(k){ document.querySelectorAll('[data-nav]').forEach(a=>a.classList.toggle('on',a.dataset.nav===k)); moveNavInd(); }
function moveNavInd(){
  const nav = $('#nav'), ind = $('#navInd'); if(!nav || !ind) return;
  const on = nav.querySelector('a.on[data-nav]');
  if(!on || getComputedStyle(nav).flexDirection === 'column' || !on.offsetWidth){ ind.style.opacity = '0'; return; }
  ind.style.opacity = '1'; ind.style.width = on.offsetWidth + 'px'; ind.style.transform = 'translateX(' + on.offsetLeft + 'px)';
}
window.addEventListener('resize', () => moveNavInd());
if(document.fonts && document.fonts.ready) document.fonts.ready.then(()=>moveNavInd());
setTimeout(moveNavInd, 300);
function updateAuthUI(){
  $('#navAdmin').textContent = !session ? 'Нэвтрэх' : isAdmin() ? 'Удирдлага' : 'Файл оруулах';
  $('#navLogout').hidden = !session;
  moveNavInd();
  const nu = $('#navUser'); nu.hidden = !session; nu.textContent = session ? 'Сайн байна уу, '+myName() : '';
  if(session && !isAdmin()) $('#navAdmin').textContent = 'Файл оруулах';
  $('#navAdmin').hidden = !!session && !isAdmin();   // v4: team members use the primary «Файл оруулах» button
}

/* ---------- shared renders ---------- */
function fileCard(f, cats){
  const cat = cats[f.category_id];
  const kind = kindOf(f.ext);
  const topical = cat && !KINDS.includes(cat) ? cat : '';
  return `<article class="card fitem">${badge(f.ext)}<div class="body">
    <h3><a href="#/file/${f.id}">${esc(f.title)}</a></h3>
    <div class="meta">${kindPill(kind)}${topical?' · '+esc(topical):''} · ${fmtDate(f.created_at)}${f.size_bytes?' · '+fmtSize(f.size_bytes):''}${f.uploader_name?' · <span class="who">Оруулсан: '+esc(f.uploader_name)+'</span>':''}</div>
    ${f.description?`<p class="desc">${esc(f.description.length>180?f.description.slice(0,180)+'…':f.description)}</p>`:''}
    <div class="acts"><a class="btn sm" href="#/file/${f.id}" data-pv="${f.id}">Урьдчилан үзэх</a><a class="btn sm sec" href="${esc(pubUrl(f,true))}">Татаж авах</a></div></div></article>`;
}
async function getCats(){ const {data,error}=await sb.from('categories').select('*').order('sort_order').order('name'); if(error) throw error; return data; }
const catMap = cats => Object.fromEntries(cats.map(c=>[c.id,c.name]));

/* ---------- 3D hero (CSS 3D, no libs) ---------- */
function heroScene(){
  return `<div class="scene" id="scene" aria-hidden="true"><div class="stage" id="stage">
    <div class="slab"><i class="s3"></i><i class="s2"></i><i class="s1"></i><img class="face" src="assets/emblem.svg" alt="" width="150" height="150"></div>
    <div class="doc d1"><b>PDF</b></div><div class="doc d2"><b>DOC</b></div><div class="doc d3"><b>XLS</b></div>
    <div class="cloud"><span></span></div><div class="spark sp1"></div><div class="spark sp2"></div></div></div>`;
}
let sceneCleanup = null;
function initScene(){
  if(sceneCleanup){ sceneCleanup(); sceneCleanup=null; }
  const sc = $('#scene'), st = $('#stage'); if(!sc||!st) return;
  const rm = matchMedia('(prefers-reduced-motion: reduce)');
  if(rm.matches){ sc.classList.add('still'); return; }
  let tx=0, ty=0, cx=0, cy=0, raf=0, vis=true;
  const io = 'IntersectionObserver' in window ? new IntersectionObserver(es=>{ vis=es[0].isIntersecting; sc.classList.toggle('paused',!vis||document.hidden); }) : null;
  if(io) io.observe(sc);
  const onVis = () => sc.classList.toggle('paused', document.hidden||!vis);
  const tick = () => { cx+=(tx-cx)*.08; cy+=(ty-cy)*.08; st.style.transform=`rotateX(${(6-cy).toFixed(2)}deg) rotateY(${(-14+cx).toFixed(2)}deg)`; raf = (Math.abs(tx-cx)+Math.abs(ty-cy)>.02) ? requestAnimationFrame(tick) : 0; };
  const move = e => { if(e.pointerType==='touch') return; const nx=(e.clientX/innerWidth-.5), ny=(e.clientY/innerHeight-.5); tx=nx*16; ty=ny*12; if(!raf) raf=requestAnimationFrame(tick); };
  const leave = () => { tx=0; ty=0; if(!raf) raf=requestAnimationFrame(tick); };
  addEventListener('pointermove',move,{passive:true}); document.addEventListener('mouseleave',leave); document.addEventListener('visibilitychange',onVis);
  sceneCleanup = () => { removeEventListener('pointermove',move); document.removeEventListener('mouseleave',leave); document.removeEventListener('visibilitychange',onVis); if(io) io.disconnect(); cancelAnimationFrame(raf); };
}

/* ---------- views ---------- */
const KIND_ICON = {'Word':'W','Excel':'X','PDF':'P','PowerPoint':'S','Зураг':'▧','Бусад':'⋯'};
async function viewHome(){
  setNav('home');
  app.innerHTML = `<section class="hero"><div class="hero-txt"><span class="eyebrow">Төрийн цахим үйлчилгээний зохицуулалтын газар</span><h1>${esc(C.siteName)}</h1><p>${esc(C.tagline)}</p>
    <div class="hero-links"><a class="btn primary" href="#/files?upload=1">⬆ Файл оруулах</a><a class="btn soft" href="#/intake?new=1">✎ Санал хүсэлт бүртгэх</a></div>
    <form class="searchbar has-clear" id="hs"><span class="s-ico" aria-hidden="true">⌕</span><input type="search" id="hq" placeholder="Файлыг гарчиг, нэр, оруулсан хүнээр хайх…" aria-label="Хайх" autocomplete="off"><button type="button" class="s-clear" aria-label="Хайлтыг цэвэрлэх" hidden>×</button><button class="btn primary">Хайх</button></form></div>${heroScene()}</section>
    <div id="hc"><div class="stats" aria-hidden="true">${Array.from({length:4},()=>'<div class="stat sk-stat"><i class="sk sk-l w40"></i><i class="sk sk-l w30 big"></i></div>').join('')}</div>${skCards(3)}</div>`;
  $('#hs').onsubmit = e => { e.preventDefault(); location.hash = '#/files?q='+encodeURIComponent($('#hq').value.trim()); };
  bindClear($('#hs'));
  const [cats, all, recent, pm] = await Promise.all([
    getCats(),
    sb.from('files').select('category_id,ext').limit(10000),
    sb.from('files').select('*').order('created_at',{ascending:false}).limit(6),
    sb.from('phone_mail_entries').select('channel,entry_date,sender,content,created_at').order('entry_date',{ascending:false}).order('created_at',{ascending:false}).limit(10000)
  ]);
  if(all.error||recent.error) throw (all.error||recent.error);
  if(!$('#hc')) return;
  initScene();
  const kcnt = {}; all.data.forEach(r=>{ const k=kindOf(r.ext); kcnt[k]=(kcnt[k]||0)+1; });
  const pmRows = pm.error ? [] : pm.data;
  const pc = {phone:0,email:0}; pmRows.forEach(r=>{ pc[r.channel]=(pc[r.channel]||0)+1; });
  const cm = catMap(cats);
  const top = KINDS.filter(k=>kcnt[k]).sort((a,b)=>kcnt[b]-kcnt[a]).slice(0,2);
  while(top.length<2){ const n = KINDS.find(k=>!top.includes(k)); top.push(n); }
  const stat = (href, cls, label, val, sub) => `<a class="stat ${cls}" href="${href}"><span class="stat-l">${label}</span><b class="stat-v" data-to="${val}">0</b><span class="stat-s">${sub}</span><span class="stat-go" aria-hidden="true">→</span></a>`;
  $('#hc').innerHTML = `
   <div class="stats">
     ${stat('#/files','st-all','Нийт файл',all.data.length,'Файлын сан руу')}
     ${top.map(k=>stat('#/files?t='+encodeURIComponent(k),'st-'+KIND_CLASS[k].slice(2),esc(k)+' файл',kcnt[k]||0,'Шүүж харах')).join('')}
     ${stat('#/intake','st-pm','Утас болон Мэйл',pmRows.length,'Утас '+pc.phone+' · Мэйл '+pc.email)}
   </div>
   <div class="quick">
     <a class="qa qa-up" href="#/files?upload=1"><span class="qa-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="M6.5 9.5L12 4l5.5 5.5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg></span><span class="qa-t"><b>Файл оруулах</b><small>Чирж оруулахад өргөтгөлөөрөө автоматаар ангилагдана</small></span><span class="qa-go" aria-hidden="true">→</span></a>
     <a class="qa qa-pm" href="#/intake?new=1"><span class="qa-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg></span><span class="qa-t"><b>Санал хүсэлт бүртгэх</b><small>Утсаар болон мэйлээр ирсэн санал, хүсэлтийг бүртгэнэ</small></span><span class="qa-go" aria-hidden="true">→</span></a>
   </div>
   <h2 class="sec-h">Файлын төрлөөр</h2><div class="grid cats kinds">${KINDS.map(k=>`<a href="#/files?t=${encodeURIComponent(k)}" class="${KIND_CLASS[k]}"><span class="kind-ic" aria-hidden="true">${KIND_ICON[k]}</span><span class="kind-n">${esc(k)}</span><span class="kind-c">${kcnt[k]||0}</span></a>`).join('')}</div>
   <div class="row sec-h"><h2>Сүүлд нэмэгдсэн файлууд</h2><a class="more" href="#/files">Бүгдийг харах →</a></div>
   <div class="flist">${recent.data.map(f=>fileCard(f,cm)).join('')||'<p class="empty card">Одоогоор файл байхгүй байна.</p>'}</div>
   ${pmRows.length ? `<div class="row sec-h"><h2>Сүүлд бүртгэсэн санал хүсэлт</h2><a class="more" href="#/intake">Бүгдийг харах →</a></div><div class="flist pm-mini">${pmRows.slice(0,3).map(pmCard).join('')}</div>` : ''}`;
  countUp($('#hc'));
}
function countUp(root){
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.querySelectorAll('.stat-v').forEach(el => {
    const to = +el.dataset.to || 0;
    if(rm || to === 0){ el.textContent = to; return; }
    const t0 = performance.now(), dur = 700;
    const step = t => { const p = Math.min(1,(t-t0)/dur), e = 1-Math.pow(1-p,3); el.textContent = Math.round(to*e); if(p<1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
function bindClear(form){
  const inp = $('input[type=search]', form), x = $('.s-clear', form); if(!inp || !x) return;
  const sync = () => { x.hidden = !inp.value; };
  inp.addEventListener('input', sync); sync();
  x.onclick = () => { inp.value = ''; sync(); inp.dispatchEvent(new Event('input')); inp.focus(); };
}
function liveSearch(form, run){
  const inp = $('input[type=search]', form); let t = 0;
  inp.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => run(inp.value.trim()), 220); });
  form.onsubmit = e => { e.preventDefault(); clearTimeout(t); run(inp.value.trim()); };
}

async function viewFiles(q, seq=navSeq){
  setNav('files');
  let term = (q.get('q')||'').trim(), kind = KINDS.includes(q.get('t')) ? q.get('t') : '', oldCat = q.get('cat')||'';
  let page = Math.max(1, parseInt(q.get('p')||'1',10)||1);
  const cats = await getCats(), cm = catMap(cats);
  if(seq !== navSeq) return;
  const syncUrl = () => { const a=[]; if(kind) a.push('t='+encodeURIComponent(kind)); if(term) a.push('q='+encodeURIComponent(term)); if(oldCat) a.push('cat='+oldCat); if(page>1) a.push('p='+page); history.replaceState(null, '', location.pathname + location.search + '#/files'+(a.length?'?'+a.join('&'):'')); };
  const link = (k, p) => { const a=[]; if(k) a.push('t='+encodeURIComponent(k)); if(term) a.push('q='+encodeURIComponent(term)); if(oldCat) a.push('cat='+oldCat); if(p&&p>1) a.push('p='+p); return '#/files'+(a.length?'?'+a.join('&'):''); };
  app.innerHTML = '<div class="page-h"><div><h1>Файлын сан</h1><p class="meta">Оруулсан файлууд өргөтгөлөөрөө автоматаар ангилагдана.</p></div>'
    + (isStaff()?'<a class="btn primary" href="#/files" id="goUp">⬆ Файл оруулах</a>':'<a class="btn soft" href="#/admin">Нэвтэрч файл оруулах</a>') + '</div>'
   + '<div id="uploadBox"></div>'
   + '<form class="searchbar has-clear" id="fs" role="search"><span class="s-ico" aria-hidden="true">⌕</span><input type="search" id="fq" value="' + esc(term) + '" placeholder="Гарчиг, файлын нэр, оруулсан хүнээр хайх…" aria-label="Хайх" autocomplete="off"><button type="button" class="s-clear" aria-label="Хайлтыг цэвэрлэх" hidden>×</button></form>'
   + '<div class="chips" id="kchips" aria-label="Ангилал"><a class="chip ' + (kind?'':'on') + '" data-k="" href="' + link('') + '">Бүгд <b class="cnt" data-k="">·</b></a>' + KINDS.map(k=>'<a class="chip ' + (kind===k?'on':'') + ' c-' + KIND_CLASS[k] + '" data-k="' + esc(k) + '" href="' + link(k) + '">' + esc(k) + ' <b class="cnt" data-k="' + esc(k) + '">·</b></a>').join('') + '</div>'
   + (oldCat&&cm[oldCat]?'<p class="meta">Хуучин ангиллаар шүүсэн: <b>' + esc(cm[oldCat]) + '</b> · <a href="#/files">Шүүлтүүрийг арилгах</a></p>':'')
   + '<div id="fl">' + skCards(4) + '</div>';
  if(isStaff()) mountUploader($('#uploadBox'));
  const gu = $('#goUp'); if(gu) gu.onclick = e => { e.preventDefault(); const ub=$('#uploadBox'); ub.scrollIntoView({behavior:'smooth', block:'start'}); const d=$('#drop'); if(d){ d.classList.remove('pulse'); void d.offsetWidth; d.classList.add('pulse'); setTimeout(()=>d.focus({preventScroll:true}), 450); } };
  if(q.get('upload')==='1'){ setTimeout(()=>{ if(isStaff()) gu && gu.onclick({preventDefault(){}}); else location.hash = '#/admin'; }, 250); }
  bindClear($('#fs'));
  liveSearch($('#fs'), v => { if(v===term) return; term = v; page = 1; syncUrl(); refresh(); });
  $('#kchips').onclick = e => { const c = e.target.closest('.chip'); if(!c) return; e.preventDefault(); kind = c.dataset.k || ''; page = 1; syncUrl(); refresh(); };
  const markChips = () => document.querySelectorAll('#kchips .chip').forEach(c => c.classList.toggle('on', (c.dataset.k||'') === kind));

  let listSeq = 0;
  async function refresh(initial){
    const my = ++listSeq;
    const fl = $('#fl'); if(!fl) return;
    if(!initial) fl.classList.add('busy');
    const safe = term.replace(/[%,()*\\"':;]/g,' ').trim();
    const applyFilters = qb => {
      if(oldCat) qb = qb.eq('category_id', oldCat);
      if(safe) qb = qb.or('title.ilike.%'+safe+'%,description.ilike.%'+safe+'%,original_name.ilike.%'+safe+'%,uploader_name.ilike.%'+safe+'%');
      return qb;
    };
    const applyKind = qb => {
      if(!kind) return qb;
      if(kind==='Бусад') return qb.not('ext','in','('+ALL_KNOWN.join(',')+')');
      return qb.in('ext', KIND_EXTS[kind]);
    };
    const qb = applyKind(applyFilters(sb.from('files').select('*',{count:'exact'}))).order('created_at',{ascending:false}).range((page-1)*C.pageSize, page*C.pageSize-1);
    const [{data,error,count}, allr] = await Promise.all([qb, applyFilters(sb.from('files').select('ext').limit(10000))]);
    if(my !== listSeq || seq !== navSeq || !$('#fl')) return;
    if(error){ $('#fl').innerHTML = '<div class="empty card">Алдаа гарлаа. Дахин оролдоно уу.</div>'; return; }
    if(!allr.error){
      const c = {}; let tot = 0; allr.data.forEach(r=>{ const k=kindOf(r.ext); c[k]=(c[k]||0)+1; tot++; });
      document.querySelectorAll('#kchips .cnt').forEach(b=>{ const k=b.dataset.k; const v = k ? (c[k]||0) : tot; if(b.textContent !== String(v)){ b.textContent = v; b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); } });
    }
    markChips();
    const pages = Math.max(1, Math.ceil((count||0)/C.pageSize));
    $('#fl').classList.remove('busy');
    $('#fl').innerHTML = '<p class="meta res-count">' + (count||0) + ' файл олдлоо' + (kind?' · '+esc(kind):'') + (term?' · «'+esc(term)+'»':'') + '</p><div class="flist list-anim">' + (data.map(f=>fileCard(f,cm)).join('')||('<div class="empty card">' + (term||kind||oldCat?'Хайлтад тохирох файл олдсонгүй.':'Одоогоор файл байхгүй байна.') + '</div>')) + '</div>'
      + (pages>1?'<div class="pager">' + (page>1?'<a class="btn soft sm" href="' + link(kind,page-1) + '" data-pg="' + (page-1) + '">← Өмнөх</a>':'') + '<span>' + page + ' / ' + pages + '</span>' + (page<pages?'<a class="btn soft sm" href="' + link(kind,page+1) + '" data-pg="' + (page+1) + '">Дараах →</a>':'') + '</div>':'');
  }
  $('#fl').addEventListener('click', e => { const a = e.target.closest('[data-pg]'); if(!a) return; e.preventDefault(); page = +a.dataset.pg; syncUrl(); refresh(); window.scrollTo({top:0, behavior:'smooth'}); });
  filesRefresh = () => refresh();
  await refresh(true);
}
let filesRefresh = null;

/* ---------- v3: файл оруулах (drag & drop, автомат ангилал) ---------- */
function uploadWithProgress(path, file, onProg){
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', C.supabaseUrl + '/storage/v1/object/' + C.bucket + '/' + encodeURIComponent(path));
    xhr.setRequestHeader('apikey', C.supabaseKey);
    xhr.setRequestHeader('Authorization', 'Bearer ' + (session?.access_token || C.supabaseKey));
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('cache-control', '3600');
    const ct = MIME[extOf(file.name)] || (file.type && /^[\w.+-]+\/[\w.+-]+$/.test(file.type) ? file.type : 'application/octet-stream');
    xhr.setRequestHeader('Content-Type', ct);
    xhr.upload.onprogress = e => { if(e.lengthComputable) onProg(e.loaded/e.total); };
    xhr.onload = () => { if(xhr.status>=200 && xhr.status<300) resolve(); else { let m=''; try{ m = JSON.parse(xhr.responseText).message||''; }catch(e){} reject(new Error(m || ('HTTP '+xhr.status))); } };
    xhr.onerror = () => reject(new Error('Сүлжээний алдаа'));
    xhr.send(file);
  });
}
let upSeq = 0;
function mountUploader(box){
  box.innerHTML = '<section class="card uploader" aria-labelledby="upH">'
    + '<div class="up-head"><h2 id="upH">Файл оруулах</h2><span class="meta">Оруулж буй: <b>' + esc(myName()) + '</b></span></div>'
    + '<div class="drop" id="drop" tabindex="0" role="button" aria-label="Файл сонгох эсвэл чирж оруулах">'
    + '<div class="drop-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V4"/><path d="M6.5 9.5L12 4l5.5 5.5"/><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/></svg></div>'
    + '<b>Файлаа энд чирж оруулах</b><span>эсвэл</span>'
    + '<span class="btn sm">Файл сонгох</span>'
    + '<small>Word, Excel, PDF, PowerPoint, зураг болон бусад төрлийн файл · нэг файл 50 MB хүртэл</small>'
    + '<input type="file" id="upInput" multiple hidden>'
    + '</div><ul class="queue" id="queue" aria-live="polite"></ul></section>';
  const drop = $('#drop', box), input = $('#upInput', box), queue = $('#queue', box);
  drop.onclick = () => input.click();
  drop.onkeydown = e => { if(e.key==='Enter' || e.key===' '){ e.preventDefault(); input.click(); } };
  ['dragenter','dragover'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave','drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); if(ev==='dragleave' && drop.contains(e.relatedTarget)) return; drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => { const fs = [...(e.dataTransfer?.files||[])]; if(fs.length) addFiles(fs); });
  input.onchange = () => { const fs = [...input.files]; input.value=''; if(fs.length) addFiles(fs); };
  box.ondragover = e => e.preventDefault(); box.ondrop = e => e.preventDefault();

  async function catIdFor(kind){ const cats = await getCats(); const c = cats.find(x=>x.name===kind); return c ? c.id : null; }
  function addFiles(files){
    files.forEach(file => {
      const ext = extOf(file.name), kind = kindOf(ext), n = ++upSeq;
      const li = document.createElement('li'); li.className = 'qitem'; li.dataset.n = n;
      li.innerHTML = badge(ext||'file') + '<div class="qbody">'
        + '<div class="qname" title="' + esc(file.name) + '">' + esc(file.name) + '</div>'
        + '<div class="qmeta"><span class="auto-cat" data-kind="' + esc(kind) + '">Автомат ангилал: ' + kindPill(kind) + '</span><span class="meta">' + (fmtSize(file.size)||'0 KB') + '</span></div>'
        + '<label class="ql" for="qt' + n + '">Гарчиг</label><input type="text" class="qt" id="qt' + n + '" maxlength="200" value="' + esc(file.name.replace(/\.[^.]+$/,'').slice(0,200)) + '">'
        + '<div class="prog" hidden><div class="prog-bar"><i></i></div><span class="prog-t">0%</span></div>'
        + '<div class="qstatus" role="status"></div>'
        + '<div class="qacts"><button type="button" class="btn sm qup">Байршуулах</button><button type="button" class="btn sm sec qrm">Хасах</button></div>'
        + '</div>';
      queue.appendChild(li);
      requestAnimationFrame(()=>requestAnimationFrame(()=>li.classList.add('in')));
      const st = $('.qstatus', li), prog = $('.prog', li), up = $('.qup', li), rm = $('.qrm', li);
      rm.onclick = () => li.remove();
      if(file.size > 50*1024*1024){ st.textContent = 'Файл 50 MB-аас хэтэрсэн тул оруулах боломжгүй.'; st.className='qstatus bad'; up.disabled = true; }
      else if(file.size === 0){ st.textContent = 'Хоосон файл байна.'; st.className='qstatus bad'; up.disabled = true; }
      up.onclick = () => doUpload();
      async function doUpload(){
        const title = ($('.qt', li).value.trim() || file.name).slice(0,200);
        up.disabled = true; rm.disabled = true; st.textContent=''; st.className='qstatus';
        prog.hidden = false;
        const setP = p => { const pc = Math.round(p*100); $('.prog-bar i', li).style.width = pc+'%'; $('.prog-t', li).textContent = pc+'%'; };
        setP(0);
        const safeExt = ext || 'bin';
        const path = crypto.randomUUID() + '.' + safeExt;
        let uploaded = false;
        try{
          await uploadWithProgress(path, file, setP);
          uploaded = true;
          setP(1);
          const row = { title, category_id: await catIdFor(kind), storage_path: path, original_name: file.name.slice(0,255), ext: safeExt, size_bytes: file.size, uploader_name: myName().slice(0,120) || null };
          const {error} = await sb.from('files').insert(row);
          if(error) throw error;
          li.classList.add('done');
          st.innerHTML = '✓ Амжилттай орууллаа · ' + kindPill(kind);
          $('.qacts', li).innerHTML = '<button type="button" class="btn sm sec qrm2">Хаах</button>';
          $('.qrm2', li).onclick = () => li.remove();
          $('.qt', li).disabled = true;
          toast('«' + title + '» файлыг орууллаа (' + kind + ')');
          reloadFileList();
        }catch(x){
          console.error(x);
          if(uploaded) await sb.storage.from(C.bucket).remove([path]).catch(()=>{});
          st.textContent = 'Оруулж чадсангүй: ' + (x.message||x); st.className = 'qstatus bad';
          up.disabled = false; rm.disabled = false; prog.hidden = true;
        }
      }
    });
  }
}
async function reloadFileList(){
  const {parts} = parseHash(); if(parts[0] !== 'files' || !$('#fl')) return;
  if(filesRefresh) await filesRefresh();
}

async function viewFile(id){
  setNav('files');
  const {data:f,error} = await sb.from('files').select('*').eq('id',id).maybeSingle(); if(error) throw error;
  if(!f){ app.innerHTML='<div class="empty card">Файл олдсонгүй. <a href="#/files">Жагсаалт руу буцах</a></div>'; return; }
  const cats = await getCats(), cm = catMap(cats), url = pubUrl(f), dl = pubUrl(f,true);
  app.innerHTML = `<p><a href="#/files">← Файлын сан</a></p>
   <div class="card fitem">${badge(f.ext)}<div class="body"><h1 style="font-size:1.4rem;margin-top:0">${esc(f.title)}</h1>
   <div class="meta">${kindPill(kindOf(f.ext))} ${f.category_id&&cm[f.category_id]&&!KINDS.includes(cm[f.category_id])?'· '+esc(cm[f.category_id])+' ':''}· ${fmtDate(f.created_at)} · ${esc(f.original_name)}${f.size_bytes?' · '+fmtSize(f.size_bytes):''}${f.uploader_name?' · Оруулсан: '+esc(f.uploader_name):''}</div>
   ${f.description?`<p class="prose">${esc(f.description)}</p>`:''}
   <div class="acts"><a class="btn" href="${esc(dl)}">⬇ Татаж авах</a><a class="btn sec" href="${esc(url)}" target="_blank" rel="noopener">Шинэ цонхонд нээх</a></div></div></div>
   <div class="preview"><div class="preview-h"><span>Урьдчилан харах</span></div><div class="pv-body" id="pv"><div class="loading">Ачаалж байна…</div></div></div>`;
  const pv = $('#pv');
  const officeViewer = () => { pv.innerHTML = `<iframe title="Урьдчилан харах" src="https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}"></iframe>`; };
  try{
    if(f.ext==='pdf') await previewPdf(url, pv);
    else if(f.ext==='docx') await previewDocx(url, pv);
    else if(['doc','ppt','pptx','odp','rtf','odt','ods'].includes(f.ext)) officeViewer();
    else if(['xls','xlsx','csv'].includes(f.ext)) await previewXlsx(url, pv);
    else if(IMG_EXTS.includes(f.ext)) await previewImg(url, pv, f);
    else pv.innerHTML = '<div class="note">Энэ төрлийн файлыг урьдчилан харах боломжгүй. Файлыг татаж аван үзнэ үү.</div>';
  }catch(e){
    console.error(e);
    pv.innerHTML = `<div class="note">Урьдчилан харах боломжгүй байна. Файлыг татаж аван үзнэ үү.${f.ext!=='pdf'?' <button class="btn sm sec" id="ov">Microsoft Office-оор нээх</button>':''}</div>`;
    const b=$('#ov'); if(b) b.onclick=officeViewer;
  }
}

async function previewPdf(url, pv){
  const pdfjs = await import('./vendor/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdf.worker.min.mjs', location.href).href;
  const doc = await pdfjs.getDocument({url}).promise;
  pv.innerHTML = '';
  let next = 1; const step = 8;
  const more = document.createElement('div'); more.style.textAlign='center';
  async function renderMore(){
    more.remove();
    const end = Math.min(doc.numPages, next+step-1);
    for(; next<=end; next++){
      const p = await doc.getPage(next);
      const w = Math.max(280, pv.clientWidth-24), v0 = p.getViewport({scale:1}), dpr = Math.min(2, window.devicePixelRatio||1);
      const vp = p.getViewport({scale: (w/v0.width)*dpr});
      const cv = document.createElement('canvas'); cv.width=vp.width; cv.height=vp.height; cv.style.width=(vp.width/dpr)+'px';
      pv.appendChild(cv);
      await p.render({canvasContext: cv.getContext('2d'), viewport: vp}).promise;
    }
    if(next<=doc.numPages){ more.innerHTML = `<button class="btn sec">Дараагийн хуудсууд (${next-1}/${doc.numPages})</button>`; more.firstChild.onclick=renderMore; pv.appendChild(more); }
  }
  await renderMore();
}
async function previewDocx(url, pv){
  await loadScript('vendor/jszip.min.js'); await loadScript('vendor/docx-preview.min.js');
  const buf = await (await fetch(url)).arrayBuffer();
  pv.innerHTML = '<div class="docx-host"></div>';
  const host = pv.firstChild;
  await window.docx.renderAsync(buf, host, null, {inWrapper:true, breakPages:true, ignoreLastRenderedPageBreak:true});
  const wrap = host.querySelector('.docx-wrapper'), sec = host.querySelector('section.docx');
  if(sec){ const need = sec.offsetWidth+30, have = pv.clientWidth; if(need>have){ wrap.style.zoom = (have/need).toFixed(3); } }
}
async function previewImg(url, pv, f){
  await new Promise((res, rej) => { const im = new Image(); im.onload = res; im.onerror = rej; im.src = url; im.alt = f.title; im.className = 'pv-img'; pv.innerHTML = ''; pv.appendChild(im); });
}
async function previewXlsx(url, pv){
  await loadScript('vendor/xlsx.full.min.js');
  const buf = await (await fetch(url)).arrayBuffer();
  const wb = XLSX.read(buf, {type:'array', cellDates:true});
  const MAXR=500, MAXC=40;
  pv.innerHTML = `<div class="tabs"></div><div class="xl"></div>`;
  const tabs = pv.firstChild, box = pv.lastChild;
  function show(i){
    [...tabs.children].forEach((b,j)=>b.classList.toggle('on',i===j));
    const ws = wb.Sheets[wb.SheetNames[i]];
    const rows = XLSX.utils.sheet_to_json(ws,{header:1,raw:false,defval:''});
    const cut = rows.length>MAXR;
    box.innerHTML = rows.length ? '<table>'+rows.slice(0,MAXR).map(r=>'<tr>'+r.slice(0,MAXC).map(c=>`<td>${esc(c)}</td>`).join('')+'</tr>').join('')+'</table>'+(cut?`<p class="meta" style="padding:.5rem">Эхний ${MAXR} мөрийг харуулав. Бүтнийг татаж аван үзнэ үү.</p>`:'') : '<p class="empty">Хоосон хуудас</p>';
  }
  wb.SheetNames.forEach((n,i)=>{ const b=document.createElement('button'); b.textContent=n; b.onclick=()=>show(i); tabs.appendChild(b); });
  show(0);
}

/* ---------- auth + admin ---------- */
function viewLogin(msg){
  setNav('admin');
  let mode = 'team';
  const render = () => {
    if(mode === 'team'){
      app.innerHTML = '<form class="card login" id="lf"><h1>Хамт олны нэвтрэлт</h1><p class="meta">Хамт олны дундын нууц үг болон өөрийн нэрээ оруулна уу.</p>'
        + '<label for="tn">Таны нэр</label><input id="tn" type="text" maxlength="120" autocomplete="name" value="' + esc(savedName()) + '" placeholder="Жишээ: Батболд" required>'
        + '<label for="tp">Хамт олны нууц үг</label><input id="tp" type="password" autocomplete="current-password" required>'
        + '<div class="err" id="le">' + esc(msg||'') + '</div><button class="btn" id="lb">Нэвтрэх</button>'
        + '<p class="login-alt"><a href="#" id="toAdmin">Админ нэвтрэх</a></p></form>';
      $('#toAdmin').onclick = e => { e.preventDefault(); mode='admin'; msg=''; render(); $('#em').focus(); };
      $('#lf').onsubmit = async e => {
        e.preventDefault();
        const nm = $('#tn').value.trim();
        if(!nm){ $('#le').textContent = 'Нэрээ оруулна уу.'; return; }
        $('#lb').disabled = true; $('#le').textContent = '';
        const {error} = await sb.auth.signInWithPassword({email: TEAM_EMAIL, password: $('#tp').value});
        if(error){ $('#le').textContent = 'Хамт олны нууц үг буруу байна.'; $('#lb').disabled = false; return; }
        try { localStorage.setItem(NAME_KEY, nm); } catch(x){}
        updateAuthUI();
        toast('Тавтай морил, ' + nm + '!');
        location.hash = '#/files';
      };
    } else {
      app.innerHTML = '<form class="card login" id="lf"><h1>Админ нэвтрэх</h1><p class="meta">Хувийн бүртгэлтэй хэрэглэгч нэвтрэх нэр, нууц үгээрээ орно.</p>'
        + '<label for="em">Нэвтрэх нэр</label><input id="em" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required>'
        + '<label for="pw">Нууц үг</label><input id="pw" type="password" autocomplete="current-password" required>'
        + '<div class="err" id="le">' + esc(msg||'') + '</div><button class="btn" id="lb">Нэвтрэх</button>'
        + '<p class="login-alt"><a href="#" id="toTeam">← Хамт олны нэвтрэлт рүү буцах</a></p></form>';
      $('#toTeam').onclick = e => { e.preventDefault(); mode='team'; msg=''; render(); };
      $('#lf').onsubmit = async e => {
        e.preventDefault(); $('#lb').disabled=true; $('#le').textContent='';
        const {error} = await sb.auth.signInWithPassword({email:toEmail($('#em').value), password:$('#pw').value});
        if(error){ $('#le').textContent='Нэвтрэх нэр эсвэл нууц үг буруу байна.'; $('#lb').disabled=false; return; }
        toast('Амжилттай нэвтэрлээ');
        location.hash = '#/admin';
      };
    }
  };
  render();
}
async function viewAdmin(tab){
  setNav('admin');
  if(!session) return viewLogin();
  if(!isStaff()){ app.innerHTML = '<div class="card login"><h1>Эрх хүрэлцэхгүй</h1><p>Таны бүртгэл файл оруулах эрхгүй байна. Администратортай холбогдоно уу.</p></div>'; return; }
  if(!isAdmin()){ location.replace('#/files'); return; }
  tab = tab||'files';
  app.innerHTML = `<h1>Удирдлагын самбар</h1><div class="atabs">${[['files','Файлууд'],['categories','Ангилал']].map(([k,l])=>`<a class="${tab===k?'on':''}" href="#/admin/${k}">${l}</a>`).join('')}</div><div id="ad"></div>`;
  const ad = $('#ad');
  if(tab==='categories') await adminCats(ad); else await adminFiles(ad);
}

async function adminFiles(ad){
  const cats = await getCats(), cm = catMap(cats);
  const {data,error} = await sb.from('files').select('*').order('created_at',{ascending:false}).limit(500); if(error) throw error;
  ad.innerHTML = `<div class="card" id="ff"></div><h2 style="margin-top:1.5rem">Байршуулсан файлууд (${data.length})</h2>
   <div class="tw"><table class="t"><tr><th>Гарчиг</th><th>Ангилал</th><th>Төрөл</th><th>Оруулсан</th><th>Огноо</th><th></th></tr>
   ${data.map(f=>`<tr><td><a href="#/file/${f.id}">${esc(f.title)}</a></td><td>${kindPill(kindOf(f.ext))}${cm[f.category_id]&&!KINDS.includes(cm[f.category_id])?' <span class="meta">'+esc(cm[f.category_id])+'</span>':''}</td><td>${esc(f.ext.toUpperCase())}</td><td>${esc(f.uploader_name||'—')}</td><td>${fmtDate(f.created_at)}</td><td style="white-space:nowrap"><a class="btn sm sec" href="${esc(pubUrl(f,true))}">Татах</a>${isAdmin()?` <button class="btn sm sec" data-e="${f.id}">Засах</button> <button class="btn sm danger" data-d="${f.id}">Устгах</button>`:''}</td></tr>`).join('')||'<tr><td colspan="6" class="empty">Файл алга</td></tr>'}</table></div>`;
  const byId = Object.fromEntries(data.map(f=>[f.id,f]));
  function form(f){
    const ff=$('#ff');
    ff.innerHTML = `<h2 style="margin-top:0">${f?'Файл засах':'Шинэ файл нэмэх'}</h2><form id="uf">
     <label for="uf_file">Файл ${f?'(солих бол сонгоно уу)':''} — бүх төрлийн файл (≤ 50 MB)</label><input id="uf_file" type="file" ${f?'':'required'}><div class="auto-cat" id="uf_auto" hidden></div>
     <label for="uf_t">Гарчиг *</label><input id="uf_t" type="text" maxlength="200" required value="${esc(f?.title||'')}">
     <label for="uf_c">Ангилал</label><select id="uf_c"><option value="">— Ангилалгүй —</option>${cats.map(c=>`<option value="${c.id}" ${f&&f.category_id===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
     <label for="uf_d">Товч тайлбар</label><textarea id="uf_d" maxlength="2000">${esc(f?.description||'')}</textarea>
     <div class="err" id="ue"></div><button class="btn" id="ub">${f?'Хадгалах':'Байршуулах'}</button> ${f?'<button type="button" class="btn sec" id="uc">Болих</button>':''}</form>`;
    $('#uf_file').onchange = e => { const x=e.target.files[0]; if(x && !$('#uf_t').value) $('#uf_t').value = x.name.replace(/\.[^.]+$/,''); const a=$('#uf_auto'); if(x){ a.hidden=false; a.innerHTML='Автомат ангилал: '+kindPill(kindOf(extOf(x.name))); const cid=(cats.find(c=>c.name===kindOf(extOf(x.name)))||{}).id; if(cid && !f) $('#uf_c').value=cid; } else a.hidden=true; };
    if(f) $('#uc').onclick = () => form(null);
    $('#uf').onsubmit = async e => {
      e.preventDefault(); const err=$('#ue'), btn=$('#ub'); err.textContent='';
      const file = $('#uf_file').files[0];
      let ext = null;
      if(file){
        ext = file.name.split('.').pop().toLowerCase();
        if(ext && !/^[a-z0-9]{1,10}$/.test(ext)) { err.textContent='Файлын өргөтгөл буруу байна.'; return; }
        if(!ext) ext = 'bin';
        if(file.size>50*1024*1024){ err.textContent='Файл 50 MB-аас хэтэрсэн байна.'; return; }
      }
      btn.disabled=true; btn.textContent='Байршуулж байна…';
      const row = {title:$('#uf_t').value.trim(), description:$('#uf_d').value.trim()||null, category_id:$('#uf_c').value||null};
      try{
        let newPath=null;
        if(file){
          newPath = crypto.randomUUID()+'.'+ext;
          const {error:ue} = await sb.storage.from(C.bucket).upload(newPath, file, {contentType: MIME[ext] || file.type || 'application/octet-stream', cacheControl:'3600'});
          if(ue) throw ue;
          Object.assign(row,{storage_path:newPath, original_name:file.name, ext, size_bytes:file.size});
          if(!f) row.uploader_name = myName().slice(0,120) || null;
        }
        if(f){
          const {error:e2} = await sb.from('files').update(row).eq('id',f.id);
          if(e2){ if(newPath) await sb.storage.from(C.bucket).remove([newPath]); throw e2; }
          if(newPath) await sb.storage.from(C.bucket).remove([f.storage_path]);
        }else{
          const {error:e2} = await sb.from('files').insert(row);
          if(e2){ await sb.storage.from(C.bucket).remove([newPath]); throw e2; }
        }
        toast(f?'Хадгаллаа':'Файл байршууллаа'); await adminFiles(ad);
      }catch(x){ console.error(x); err.textContent='Алдаа: '+(x.message||x); btn.disabled=false; btn.textContent=f?'Хадгалах':'Байршуулах'; }
    };
  }
  form(null);
  ad.querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>{ form(byId[b.dataset.e]); scrollTo({top:0,behavior:'smooth'}); });
  ad.querySelectorAll('[data-d]').forEach(b=>b.onclick=async()=>{
    const f=byId[b.dataset.d]; if(!confirm('«'+f.title+'» файлыг устгах уу?')) return;
    const {error:e1} = await sb.from('files').delete().eq('id',f.id); if(e1) return toast('Устгаж чадсангүй: '+e1.message,true);
    await sb.storage.from(C.bucket).remove([f.storage_path]); toast('Устгалаа'); adminFiles(ad);
  });
}

async function adminCats(ad){
  const cats = await getCats();
  ad.innerHTML = `<div class="card"><h2 style="margin-top:0">Ангилал нэмэх</h2><form id="cf" class="searchbar"><input type="text" id="c_n" maxlength="80" placeholder="Ангиллын нэр" required><button class="btn">Нэмэх</button></form><div class="err" id="ce"></div></div>
   <div class="tw" style="margin-top:1rem"><table class="t"><tr><th>Нэр</th><th></th></tr>${cats.map(c=>`<tr><td>${esc(c.name)}</td><td style="white-space:nowrap"><button class="btn sm sec" data-r="${c.id}">Нэр солих</button> <button class="btn sm danger" data-d="${c.id}">Устгах</button></td></tr>`).join('')}</table></div>
   <p class="meta">Ангилал устгахад түүнд хамаарах файлууд «Ангилалгүй» болно.</p>`;
  $('#cf').onsubmit = async e => { e.preventDefault(); const {error}=await sb.from('categories').insert({name:$('#c_n').value.trim(), sort_order:cats.length+1}); if(error) return $('#ce').textContent='Алдаа: '+(error.code==='23505'?'ийм нэртэй ангилал байна':error.message); toast('Нэмлээ'); adminCats(ad); };
  ad.querySelectorAll('[data-r]').forEach(b=>b.onclick=async()=>{ const c=cats.find(x=>x.id===b.dataset.r); const v=prompt('Шинэ нэр',c.name); if(!v||!v.trim()) return; const {error}=await sb.from('categories').update({name:v.trim()}).eq('id',c.id); if(error) return toast(error.message,true); adminCats(ad); });
  ad.querySelectorAll('[data-d]').forEach(b=>b.onclick=async()=>{ if(!confirm('Ангиллыг устгах уу?')) return; const {error}=await sb.from('categories').delete().eq('id',b.dataset.d); if(error) return toast(error.message,true); adminCats(ad); });
}

/* ---------- v3: Утас болон Мэйл ---------- */
const CH = { phone: {label:'Утас', icon:'📞'}, email: {label:'Мэйл', icon:'✉'} };
async function viewIntake(q, seq=navSeq){
  setNav('intake');
  let ch = ['phone','email'].includes(q.get('ch')) ? q.get('ch') : '';
  let term = (q.get('q')||'').trim();
  const syncUrl = () => { const p=[]; if(ch) p.push('ch='+ch); if(term) p.push('q='+encodeURIComponent(term)); history.replaceState(null, '', location.pathname + location.search + '#/intake'+(p.length?'?'+p.join('&'):'')); };
  const link = c => { const p=[]; if(c) p.push('ch='+c); if(term) p.push('q='+encodeURIComponent(term)); return '#/intake'+(p.length?'?'+p.join('&'):''); };
  app.innerHTML = '<div class="page-h"><div><h1>Утас болон Мэйл</h1><p class="meta">Утсаар болон мэйлээр ирсэн санал хүсэлтийн бүртгэл.</p></div>'
    + (isStaff() ? '<button class="btn primary" id="pmAdd">+ Бүртгэл нэмэх</button>' : '<a class="btn soft" href="#/admin">Нэвтэрч бүртгэл нэмэх</a>') + '</div>'
    + '<form class="searchbar has-clear" id="pms" role="search"><span class="s-ico" aria-hidden="true">⌕</span><input type="search" id="pmq" value="' + esc(term) + '" placeholder="Хэнээс, агуулга, бүртгэсэн хүнээр хайх…" aria-label="Хайх" autocomplete="off"><button type="button" class="s-clear" aria-label="Хайлтыг цэвэрлэх" hidden>×</button></form>'
    + '<div class="chips" id="pmchips"><a class="chip ' + (ch?'':'on') + '" data-c="" href="' + link('') + '">Бүгд <b class="cnt" data-c="">·</b></a>'
    + '<a class="chip c-phone ' + (ch==='phone'?'on':'') + '" data-c="phone" href="' + link('phone') + '">Утас <b class="cnt" data-c="phone">·</b></a>'
    + '<a class="chip c-email ' + (ch==='email'?'on':'') + '" data-c="email" href="' + link('email') + '">Мэйл <b class="cnt" data-c="email">·</b></a></div>'
    + '<div id="pml">' + skCards(3) + '</div>';
  bindClear($('#pms'));
  liveSearch($('#pms'), v => { if(v===term) return; term = v; syncUrl(); refresh(); });
  $('#pmchips').onclick = e => { const c = e.target.closest('.chip'); if(!c) return; e.preventDefault(); ch = c.dataset.c || ''; syncUrl(); refresh(); };
  pmRefresh = () => refresh();
  if(isStaff() && q.get('new')==='1') setTimeout(()=>{ if(!$('#pmModal')) openPmModal(); }, 200);
  const add = $('#pmAdd'); if(add) add.onclick = () => openPmModal();

  let listSeq = 0;
  async function refresh(initial){
    const my = ++listSeq;
    const box = $('#pml'); if(!box) return;
    if(!initial) box.classList.add('busy');
    const safe = term.replace(/[%,()*\\"':;]/g,' ').trim();
    let qb = sb.from('phone_mail_entries').select('*').order('entry_date',{ascending:false}).order('created_at',{ascending:false}).limit(1000);
    if(ch) qb = qb.eq('channel', ch);
    if(safe) qb = qb.or('sender.ilike.%'+safe+'%,content.ilike.%'+safe+'%,logged_by.ilike.%'+safe+'%');
    const [{data,error}, allr] = await Promise.all([qb, sb.from('phone_mail_entries').select('channel').limit(10000)]);
    if(my !== listSeq || seq !== navSeq || !$('#pml')) return;
    if(error) throw error;
    if(!allr.error){
      const c = {phone:0,email:0}; allr.data.forEach(r=>{ c[r.channel]=(c[r.channel]||0)+1; });
      document.querySelectorAll('#pmchips .cnt').forEach(b=>{ const k=b.dataset.c; const v = k ? c[k] : allr.data.length; if(b.textContent !== String(v)){ b.textContent = v; b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); } });
    }
    document.querySelectorAll('#pmchips .chip').forEach(c => c.classList.toggle('on', (c.dataset.c||'') === ch));
    pmCountRefresh();
    box.classList.remove('busy');
    box.innerHTML = data.length ? '<div class="flist list-anim">' + data.map(pmCard).join('') + '</div>'
      : '<div class="empty card">' + (term||ch ? 'Хайлтад тохирох бүртгэл олдсонгүй.' : 'Одоогоор бүртгэл алга байна.' + (isStaff() ? ' «+ Бүртгэл нэмэх» товчоор эхний бүртгэлээ нэмнэ үү.' : '')) + '</div>';
    box.querySelectorAll('[data-pmd]').forEach(b => b.onclick = async () => {
      const r = data.find(x=>x.id===b.dataset.pmd);
      if(!confirm('«' + r.sender + '»-с ирсэн бүртгэлийг устгах уу?')) return;
      const {error:e1} = await sb.from('phone_mail_entries').delete().eq('id', r.id);
      if(e1) return toast('Устгаж чадсангүй: ' + e1.message, true);
      toast('Бүртгэлийг устгалаа', false, 'info'); refresh();
    });
  }
  await refresh(true);
}
let pmRefresh = null;

function pmCard(r){
  const c = CH[r.channel] || {label:r.channel, icon:''};
  return '<article class="card pm pm-' + esc(r.channel) + '" data-id="' + esc(r.id) + '">'
    + '<div class="pm-top"><span class="chb ch-' + esc(r.channel) + '"><span aria-hidden="true">' + c.icon + '</span> ' + esc(c.label) + '</span>'
    + '<time class="pm-date">' + esc(fmtDay(r.entry_date)) + '</time>'
    + (isAdmin() ? '<button class="btn sm danger pm-del" data-pmd="' + esc(r.id) + '">Устгах</button>' : '') + '</div>'
    + '<h3 class="pm-from"><span class="meta">Хэнээс:</span> ' + esc(r.sender) + '</h3>'
    + '<p class="pm-content prose">' + esc(r.content) + '</p>'
    + '<div class="meta pm-by">Бүртгэсэн: <b>' + esc(r.logged_by) + '</b></div></article>';
}
/* ---------- v4: modal (preview + new entry) ---------- */
let modalPrevFocus = null;
function openModal(html, cls){
  closeModal(true);
  modalPrevFocus = document.activeElement;
  const m = document.createElement('div');
  m.className = 'modal-bg'; m.id = 'appModal';
  m.innerHTML = '<div class="modal ' + (cls||'') + '" role="dialog" aria-modal="true">' + html + '</div>';
  document.body.appendChild(m); document.body.classList.add('modal-open');
  m.addEventListener('mousedown', e => { if(e.target === m) closeModal(); });
  m.querySelectorAll('[data-close]').forEach(b => b.onclick = () => closeModal());
  requestAnimationFrame(()=>requestAnimationFrame(()=>m.classList.add('in')));
  const f = m.querySelector('[autofocus], input:not([type=hidden]), textarea, button');
  if(f && matchMedia('(pointer:fine)').matches) setTimeout(()=>f.focus({preventScroll:true}), 260);
  return m;
}
function closeModal(instant){
  const m = $('#appModal'); if(!m) return;
  if(instant){ m.remove(); document.body.classList.remove('modal-open'); return; }
  m.classList.remove('in'); m.classList.add('out'); m.id = 'appModalClosing';
  setTimeout(()=>{ m.remove(); if(!$('#appModal')) document.body.classList.remove('modal-open'); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240);
  if(modalPrevFocus && modalPrevFocus.focus) try{ modalPrevFocus.focus({preventScroll:true}); }catch(e){}
}
document.addEventListener('keydown', e => { if(e.key === 'Escape' && $('#appModal')) closeModal(); });
const X_BTN = '<button type="button" class="modal-x" data-close aria-label="Хаах"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>';

async function openPreview(id){
  const m = openModal('<div class="modal-h"><div class="pv-title"><i class="sk sk-l w50"></i></div>' + X_BTN + '</div><div class="pv-body" id="mpv">' + skCards(2) + '</div>', 'modal-preview');
  const {data:f, error} = await sb.from('files').select('*').eq('id', id).maybeSingle();
  if($('#appModal') !== m) return;
  if(error || !f){ $('#mpv', m).innerHTML = '<div class="note">Файл олдсонгүй.</div>'; return; }
  const cats = await getCats().catch(()=>[]); const cm = catMap(cats);
  if($('#appModal') !== m) return;
  const url = pubUrl(f), dl = pubUrl(f,true);
  $('.modal-h', m).innerHTML = badge(f.ext) + '<div class="pv-title"><h2>' + esc(f.title) + '</h2><div class="meta">' + kindPill(kindOf(f.ext)) + ' · ' + fmtDate(f.created_at) + ' · ' + esc(f.original_name) + (f.size_bytes?' · '+fmtSize(f.size_bytes):'') + (f.uploader_name?' · Оруулсан: '+esc(f.uploader_name):'') + '</div></div>'
    + '<div class="modal-acts"><a class="btn primary sm" href="' + esc(dl) + '">⬇ Татаж авах</a><a class="btn soft sm" href="' + esc(url) + '" target="_blank" rel="noopener">Шинэ цонхонд</a>' + X_BTN + '</div>';
  const pv = $('#mpv', m);
  pv.innerHTML = '<div class="loading">Ачаалж байна…</div>';
  const officeViewer = () => { pv.innerHTML = '<iframe title="Урьдчилан харах" src="https://view.officeapps.live.com/op/embed.aspx?src=' + encodeURIComponent(url) + '"></iframe>'; };
  try{
    if(f.ext==='pdf') await previewPdf(url, pv);
    else if(f.ext==='docx') await previewDocx(url, pv);
    else if(['doc','ppt','pptx','odp','rtf','odt','ods'].includes(f.ext)) officeViewer();
    else if(['xls','xlsx','csv'].includes(f.ext)) await previewXlsx(url, pv);
    else if(IMG_EXTS.includes(f.ext)) await previewImg(url, pv, f);
    else pv.innerHTML = '<div class="note">Энэ төрлийн файлыг урьдчилан харах боломжгүй. Файлыг татаж аван үзнэ үү.</div>';
  }catch(e){
    console.error(e);
    pv.innerHTML = '<div class="note">Урьдчилан харах боломжгүй байна. Файлыг татаж аван үзнэ үү.</div>';
  }
}
document.addEventListener('click', e => {
  const a = e.target.closest('a[data-pv]'); if(!a) return;
  if(e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
  e.preventDefault(); openPreview(a.dataset.pv);
});

function openPmModal(){
  if(!isStaff()){ location.hash = '#/admin'; return; }
  const m = openModal('<div class="modal-h"><h2 id="pmfH">Шинэ бүртгэл</h2>' + X_BTN + '</div><div class="modal-b" id="pmModal"></div>', 'modal-form');
  mountPmForm($('#pmModal', m), () => { if(pmRefresh && parseHash().parts[0]==='intake') pmRefresh(); });
  $('.modal', m).setAttribute('aria-labelledby', 'pmfH');
}

function mountPmForm(box, done){
  let ch = 'phone';
  box.innerHTML = '<section class="pmform" aria-labelledby="pmfH"><form id="pmf" novalidate>'
    + '<span class="lbl" id="chLbl">Суваг</span><div class="seg" role="group" aria-labelledby="chLbl">'
    + '<button type="button" class="seg-b on" data-ch="phone" aria-pressed="true">📞 Утас</button>'
    + '<button type="button" class="seg-b" data-ch="email" aria-pressed="false">✉ Мэйл</button></div>'
    + '<label for="pm_d">Огноо</label><input id="pm_d" type="date" value="' + todayStr() + '" required>'
    + '<label for="pm_s">Хэнээс</label><input id="pm_s" type="text" maxlength="200" placeholder="Нэр, утас эсвэл мэйл хаяг" required>'
    + '<label for="pm_c">Санал хүсэлтийн агуулга</label><textarea id="pm_c" maxlength="5000" placeholder="Ирсэн санал, хүсэлт, гомдлын агуулгыг бичнэ үү" required></textarea>'
    + '<p class="meta" style="margin:.6rem 0 0">Бүртгэх хүн: <b>' + esc(myName()) + '</b></p>'
    + '<div class="err" id="pm_e"></div><div class="qacts"><button class="btn" id="pm_b">Хадгалах</button> <button type="button" class="btn sec" id="pm_x">Болих</button></div></form></section>';
  box.querySelectorAll('.seg-b').forEach(b => b.onclick = () => { ch = b.dataset.ch; box.querySelectorAll('.seg-b').forEach(x => { const on = x===b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on); }); });
  $('#pm_x').onclick = () => { if(box.id === 'pmModal') closeModal(); else box.innerHTML = ''; };
  $('#pm_s').focus();
  $('#pmf').onsubmit = async e => {
    e.preventDefault();
    const err = $('#pm_e'), btn = $('#pm_b'); err.textContent = '';
    const d = $('#pm_d').value, s = $('#pm_s').value.trim(), c = $('#pm_c').value.trim();
    if(!d){ err.textContent = 'Огноог сонгоно уу.'; return; }
    if(!s){ err.textContent = '«Хэнээс» талбарыг бөглөнө үү.'; $('#pm_s').focus(); return; }
    if(!c){ err.textContent = 'Санал хүсэлтийн агуулгыг бичнэ үү.'; $('#pm_c').focus(); return; }
    btn.disabled = true; btn.textContent = 'Хадгалж байна…';
    const {error} = await sb.from('phone_mail_entries').insert({channel: ch, entry_date: d, sender: s, content: c, logged_by: (myName()||'Хамт олон').slice(0,120)});
    if(error){ console.error(error); err.textContent = 'Хадгалж чадсангүй: ' + error.message; btn.disabled = false; btn.textContent = 'Хадгалах'; return; }
    toast('Бүртгэл нэмэгдлээ');
    if(box.id === 'pmModal') closeModal();
    if(location.hash.split('?')[0] !== '#/intake') location.hash = '#/intake'; else done();
  };
}

/* ---------- router ---------- */
let navSeq = 0;
async function route(){
  const seq = ++navSeq;
  if(sceneCleanup){ sceneCleanup(); sceneCleanup=null; }
  $('#nav').classList.remove('open'); $('#burger').setAttribute('aria-expanded','false');
  const {parts,q} = parseHash();
  closeModal(true);
  app.innerHTML = skeletonPage();
  const swap = async () => {
  try{
    const [a,b] = parts;
    if(!a) await viewHome();
    else if(a==='files') await viewFiles(q, seq);
    else if(a==='intake') await viewIntake(q, seq);
    else if(a==='file' && b) await viewFile(b);
    else if(a==='ne'+'ws'){ location.replace('#/'); return; }
    else if(a==='ne'+'ws'){ location.replace('#/'); return; }
        else if(a==='login') session ? (location.hash='#/admin') : viewLogin();
    else if(a==='admin') await viewAdmin(b);
    else app.innerHTML = '<div class="empty card">Хуудас олдсонгүй. <a href="#/">Нүүр хуудас</a></div>';
  }catch(e){
    console.error(e);
    if(seq===navSeq) app.innerHTML = '<div class="empty card">Алдаа гарлаа. Дахин оролдоно уу.</div>';
  }
  };
  await swap();
  if(seq===navSeq){ app.classList.remove('view-in'); void app.offsetWidth; app.classList.add('view-in'); }
  app.dataset.ready = '1';
  if(seq===navSeq && !q.has('p')) window.scrollTo(0,0);
}

/* ---------- init ---------- */
document.title = C.siteName;
$('#brandName').textContent = C.shortName || C.siteName;
$('#footName').textContent = C.siteName;
  const fc = (C.contact||'').trim(); const fe = $('#footContact');
  if(!fc || /config\.js/.test(fc)) fe.remove(); else fe.textContent = fc; $('#year').textContent = new Date().getFullYear();
addEventListener('scroll', () => $('#siteHeader').classList.toggle('scrolled', scrollY > 4), {passive:true});
$('#burger').onclick = () => { const o=$('#nav').classList.toggle('open'); $('#burger').setAttribute('aria-expanded',o); };
$('#navLogout').onclick = async e => { e.preventDefault(); await sb.auth.signOut(); toast('Системээс гарлаа', false, 'info'); location.hash='#/'; };
sb.auth.onAuthStateChange((ev, s) => { const was=!!session; session = s; updateAuthUI(); if(ev==='SIGNED_IN'&&!was&&document.readyState!=='loading'&&app.querySelector('#lf')) { location.hash = isAdmin() ? '#/admin' : '#/files'; route(); } if(ev==='SIGNED_OUT') route(); });
window.addEventListener('hashchange', route);
(async()=>{ const {data} = await sb.auth.getSession(); session = data.session; updateAuthUI(); route(); pmCountRefresh(); })();
})();
