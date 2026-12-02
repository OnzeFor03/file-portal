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
const MIME = {pdf:'application/pdf',doc:'application/msword',docx:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
const role = () => session?.user?.app_metadata?.role;
const isStaff = () => role()==='staff' || role()==='admin';   // файл байршуулах, татах эрхтэй
const isAdmin = () => role()==='admin';
const dispName = () => { const u=session?.user; return (u?.user_metadata?.full_name || (u?.email||'').split('@')[0] || '').trim(); };
const toEmail = v => { v=v.trim(); return v.includes('@') ? v : v.toLowerCase()+'@'+C.loginDomain; };
const pubUrl = (f, dl) => sb.storage.from(C.bucket).getPublicUrl(f.storage_path, dl ? {download: f.original_name} : undefined).data.publicUrl;

function toast(msg, bad){ const t=$('#toast'); t.textContent=msg; t.className='toast show'+(bad?' bad':''); clearTimeout(toast.t); toast.t=setTimeout(()=>t.className='toast',3500); }
function loadScript(src){ return new Promise((res,rej)=>{ if(loadScript[src]) return res(); const s=document.createElement('script'); s.src=src; s.onload=()=>{loadScript[src]=1;res();}; s.onerror=()=>rej(new Error('load '+src)); document.head.appendChild(s); }); }
const badge = ext => `<div class="badge ft-${esc(ext)}">${esc(ext.toUpperCase())}</div>`;

function parseHash(){
  const h = location.hash.replace(/^#/,'') || '/';
  const [path, qs] = h.split('?');
  return { parts: path.split('/').filter(Boolean), q: new URLSearchParams(qs||'') };
}
function setNav(k){ document.querySelectorAll('[data-nav]').forEach(a=>a.classList.toggle('on',a.dataset.nav===k)); }
function updateAuthUI(){
  $('#navAdmin').textContent = !session ? 'Нэвтрэх' : isAdmin() ? 'Удирдлага' : 'Файл байршуулах';
  $('#navLogout').hidden = !session;
  const nu = $('#navUser'); nu.hidden = !session; nu.textContent = session ? 'Сайн байна уу, '+dispName() : '';
}

/* ---------- shared renders ---------- */
function fileCard(f, cats){
  const cat = cats[f.category_id];
  return `<article class="card fitem">${badge(f.ext)}<div class="body">
    <h3><a href="#/file/${f.id}">${esc(f.title)}</a></h3>
    <div class="meta">${cat?esc(cat)+' · ':''}${fmtDate(f.created_at)}${f.size_bytes?' · '+fmtSize(f.size_bytes):''}</div>
    ${f.description?`<p class="desc">${esc(f.description.length>180?f.description.slice(0,180)+'…':f.description)}</p>`:''}
    <div class="acts"><a class="btn sm" href="#/file/${f.id}">Урьдчилан үзэх</a><a class="btn sm sec" href="${esc(pubUrl(f,true))}">Татаж авах</a></div></div></article>`;
}
function newsCard(n, full){
  return `<article class="card news-i">${n.pinned?'<span class="pin">★ Чухал</span>':''}<h3><a href="#/news/${n.id}">${esc(n.title)}</a></h3>
  <div class="meta">${fmtDate(n.created_at)}</div>
  <p class="${full?'prose':'desc'}">${esc(full?n.body:(n.body.length>200?n.body.slice(0,200)+'…':n.body))}</p></article>`;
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
async function viewHome(){
  setNav('home');
  app.innerHTML = `<section class="hero"><div class="hero-txt"><h1>${esc(C.siteName)}</h1><p>${esc(C.tagline)}</p>
    <form class="searchbar" id="hs"><input type="search" id="hq" placeholder="Бичиг баримтыг гарчиг, тайлбараар хайх…" aria-label="Хайх"><button class="btn gold">Хайх</button></form></div>${heroScene()}</section>
    <div id="hc"><div class="loading">Ачаалж байна…</div></div>`;
  $('#hs').onsubmit = e => { e.preventDefault(); location.hash = '#/files?q='+encodeURIComponent($('#hq').value.trim()); };
  const [cats, all, recent, news] = await Promise.all([
    getCats(),
    sb.from('files').select('category_id').limit(5000),
    sb.from('files').select('*').order('created_at',{ascending:false}).limit(6),
    sb.from('news').select('*').order('pinned',{ascending:false}).order('created_at',{ascending:false}).limit(3)
  ]);
  if(all.error||recent.error||news.error) throw (all.error||recent.error||news.error);
  initScene();
  const cnt = {}; all.data.forEach(r=>cnt[r.category_id]=(cnt[r.category_id]||0)+1);
  const cm = catMap(cats);
  $('#hc').innerHTML = `
   <h2>Ангилал</h2><div class="grid cats">${cats.map(c=>`<a href="#/files?cat=${c.id}">${esc(c.name)}<span>${cnt[c.id]||0}</span></a>`).join('')||'<p class="empty">Ангилал алга</p>'}</div>
   <div class="row" style="margin-top:1.5rem"><h2>Сүүлд нэмэгдсэн бичиг баримт</h2><a href="#/files">Бүгдийг харах →</a></div>
   <div class="flist">${recent.data.map(f=>fileCard(f,cm)).join('')||'<p class="empty">Одоогоор файл байхгүй байна.</p>'}</div>
   <div class="row" style="margin-top:1.5rem"><h2>Мэдээ, зарлал</h2><a href="#/news">Бүгдийг харах →</a></div>
   <div class="grid">${news.data.map(n=>newsCard(n)).join('')||'<p class="empty">Мэдээ алга.</p>'}</div>`;
}

async function viewFiles(q){
  setNav('files');
  const term = (q.get('q')||'').trim(), cat = q.get('cat')||'', page = Math.max(1, parseInt(q.get('p')||'1',10)||1);
  const cats = await getCats(), cm = catMap(cats);
  app.innerHTML = `<h1>Бичиг баримт</h1>
   <form class="searchbar" id="fs"><input type="search" id="fq" value="${esc(term)}" placeholder="Гарчиг, тайлбараар хайх…" aria-label="Хайх"><button class="btn">Хайх</button></form>
   <div class="chips"><a class="chip ${cat?'':'on'}" href="#/files${term?'?q='+encodeURIComponent(term):''}">Бүгд</a>${cats.map(c=>`<a class="chip ${cat===c.id?'on':''}" href="#/files?cat=${c.id}${term?'&q='+encodeURIComponent(term):''}">${esc(c.name)}</a>`).join('')}</div>
   <div id="fl"><div class="loading">Ачаалж байна…</div></div>`;
  $('#fs').onsubmit = e => { e.preventDefault(); const v=$('#fq').value.trim(); location.hash = '#/files?'+(cat?'cat='+cat+'&':'')+(v?'q='+encodeURIComponent(v):''); };
  let qb = sb.from('files').select('*',{count:'exact'}).order('created_at',{ascending:false}).range((page-1)*C.pageSize, page*C.pageSize-1);
  if(cat) qb = qb.eq('category_id',cat);
  const safe = term.replace(/[%,()*\\"':;]/g,' ').trim();
  if(safe) qb = qb.or(`title.ilike.%${safe}%,description.ilike.%${safe}%`);
  const {data,error,count} = await qb; if(error) throw error;
  const pages = Math.max(1, Math.ceil((count||0)/C.pageSize));
  const base = '#/files?'+(cat?'cat='+cat+'&':'')+(term?'q='+encodeURIComponent(term)+'&':'');
  $('#fl').innerHTML = `<p class="meta">${count||0} файл олдлоо</p><div class="flist">${data.map(f=>fileCard(f,cm)).join('')||'<div class="empty card">Хайлтад тохирох файл олдсонгүй.</div>'}</div>`+
    (pages>1?`<div class="pager">${page>1?`<a class="btn sec sm" href="${base}p=${page-1}">← Өмнөх</a>`:''}<span>${page} / ${pages}</span>${page<pages?`<a class="btn sec sm" href="${base}p=${page+1}">Дараах →</a>`:''}</div>`:'');
}

async function viewFile(id){
  setNav('files');
  const {data:f,error} = await sb.from('files').select('*').eq('id',id).maybeSingle(); if(error) throw error;
  if(!f){ app.innerHTML='<div class="empty card">Файл олдсонгүй. <a href="#/files">Жагсаалт руу буцах</a></div>'; return; }
  const cats = await getCats(), cm = catMap(cats), url = pubUrl(f), dl = pubUrl(f,true);
  app.innerHTML = `<p><a href="#/files">← Бичиг баримт</a></p>
   <div class="card fitem">${badge(f.ext)}<div class="body"><h1 style="font-size:1.4rem;margin-top:0">${esc(f.title)}</h1>
   <div class="meta">${f.category_id&&cm[f.category_id]?esc(cm[f.category_id])+' · ':''}${fmtDate(f.created_at)} · ${esc(f.original_name)}${f.size_bytes?' · '+fmtSize(f.size_bytes):''}</div>
   ${f.description?`<p class="prose">${esc(f.description)}</p>`:''}
   <div class="acts"><a class="btn" href="${esc(dl)}">⬇ Татаж авах</a><a class="btn sec" href="${esc(url)}" target="_blank" rel="noopener">Шинэ цонхонд нээх</a></div></div></div>
   <div class="preview"><div class="preview-h"><span>Урьдчилан харах</span></div><div class="pv-body" id="pv"><div class="loading">Ачаалж байна…</div></div></div>`;
  const pv = $('#pv');
  const officeViewer = () => { pv.innerHTML = `<iframe title="Урьдчилан харах" src="https://view.officeapps.live.com/op/embed.aspx?src=${encodeURIComponent(url)}"></iframe>`; };
  try{
    if(f.ext==='pdf') await previewPdf(url, pv);
    else if(f.ext==='docx') await previewDocx(url, pv);
    else if(f.ext==='doc') officeViewer();
    else await previewXlsx(url, pv);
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

async function viewNewsList(){
  setNav('news');
  app.innerHTML = '<h1>Мэдээ, зарлал</h1><div id="nl"><div class="loading">Ачаалж байна…</div></div>';
  const {data,error} = await sb.from('news').select('*').order('pinned',{ascending:false}).order('created_at',{ascending:false}).limit(100); if(error) throw error;
  $('#nl').innerHTML = data.length ? `<div class="flist">${data.map(n=>newsCard(n)).join('')}</div>` : '<div class="empty card">Мэдээ алга.</div>';
}
async function viewNews(id){
  setNav('news');
  const {data:n,error} = await sb.from('news').select('*').eq('id',id).maybeSingle(); if(error) throw error;
  app.innerHTML = n ? `<p><a href="#/news">← Мэдээ, зарлал</a></p>${newsCard(n,true).replace(/<h3>(.*?)<\/h3>/,'<h1 style="font-size:1.5rem">$1</h1>')}` : '<div class="empty card">Мэдээ олдсонгүй.</div>';
}

/* ---------- auth + admin ---------- */
function viewLogin(msg){
  setNav('admin');
  app.innerHTML = `<form class="card login" id="lf"><h1>Нэвтрэх</h1><p class="meta">Бүртгэлтэй хэрэглэгч нэвтэрч файл байршуулна.</p>
   <label for="em">Нэвтрэх нэр</label><input id="em" type="text" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" required>
   <label for="pw">Нууц үг</label><input id="pw" type="password" autocomplete="current-password" required>
   <div class="err" id="le">${esc(msg||'')}</div><button class="btn" id="lb">Нэвтрэх</button></form>`;
  $('#lf').onsubmit = async e => {
    e.preventDefault(); $('#lb').disabled=true; $('#le').textContent='';
    const {error} = await sb.auth.signInWithPassword({email:toEmail($('#em').value), password:$('#pw').value});
    if(error){ $('#le').textContent='Нэвтрэх нэр эсвэл нууц үг буруу байна.'; $('#lb').disabled=false; return; }
    location.hash = '#/admin';
  };
}
async function viewAdmin(tab){
  setNav('admin');
  if(!session) return viewLogin();
  if(!isStaff()){ app.innerHTML = '<div class="card login"><h1>Эрх хүрэлцэхгүй</h1><p>Таны бүртгэл файл байршуулах эрхгүй байна. Администратортай холбогдоно уу.</p></div>'; return; }
  if(!isAdmin()){
    app.innerHTML = `<h1>Файл байршуулах</h1><p class="meta">Сайн байна уу, ${esc(dispName())}. Та файл байршуулах, татаж авах эрхтэй.</p><div id="ad"></div>`;
    return adminFiles($('#ad'));
  }
  tab = tab||'files';
  app.innerHTML = `<h1>Удирдлагын самбар</h1><div class="atabs">${[['files','Файлууд'],['news','Мэдээ'],['categories','Ангилал']].map(([k,l])=>`<a class="${tab===k?'on':''}" href="#/admin/${k}">${l}</a>`).join('')}</div><div id="ad"></div>`;
  const ad = $('#ad');
  if(tab==='files') await adminFiles(ad); else if(tab==='news') await adminNews(ad); else await adminCats(ad);
}

async function adminFiles(ad){
  const cats = await getCats(), cm = catMap(cats);
  const {data,error} = await sb.from('files').select('*').order('created_at',{ascending:false}).limit(500); if(error) throw error;
  ad.innerHTML = `<div class="card" id="ff"></div><h2 style="margin-top:1.5rem">Байршуулсан файлууд (${data.length})</h2>
   <div class="tw"><table class="t"><tr><th>Гарчиг</th><th>Ангилал</th><th>Төрөл</th><th>Огноо</th><th></th></tr>
   ${data.map(f=>`<tr><td><a href="#/file/${f.id}">${esc(f.title)}</a></td><td>${esc(cm[f.category_id]||'—')}</td><td>${esc(f.ext.toUpperCase())}</td><td>${fmtDate(f.created_at)}</td><td style="white-space:nowrap"><a class="btn sm sec" href="${esc(pubUrl(f,true))}">Татах</a>${isAdmin()?` <button class="btn sm sec" data-e="${f.id}">Засах</button> <button class="btn sm danger" data-d="${f.id}">Устгах</button>`:''}</td></tr>`).join('')||'<tr><td colspan="5" class="empty">Файл алга</td></tr>'}</table></div>`;
  const byId = Object.fromEntries(data.map(f=>[f.id,f]));
  function form(f){
    const ff=$('#ff');
    ff.innerHTML = `<h2 style="margin-top:0">${f?'Файл засах':'Шинэ файл нэмэх'}</h2><form id="uf">
     <label for="uf_file">Файл ${f?'(солих бол сонгоно уу)':''} — PDF, Word, Excel (≤ 50 MB)</label><input id="uf_file" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx" ${f?'':'required'}>
     <label for="uf_t">Гарчиг *</label><input id="uf_t" type="text" maxlength="200" required value="${esc(f?.title||'')}">
     <label for="uf_c">Ангилал</label><select id="uf_c"><option value="">— Ангилалгүй —</option>${cats.map(c=>`<option value="${c.id}" ${f&&f.category_id===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</select>
     <label for="uf_d">Товч тайлбар</label><textarea id="uf_d" maxlength="2000">${esc(f?.description||'')}</textarea>
     <div class="err" id="ue"></div><button class="btn" id="ub">${f?'Хадгалах':'Байршуулах'}</button> ${f?'<button type="button" class="btn sec" id="uc">Болих</button>':''}</form>`;
    $('#uf_file').onchange = e => { const x=e.target.files[0]; if(x && !$('#uf_t').value) $('#uf_t').value = x.name.replace(/\.[^.]+$/,''); };
    if(f) $('#uc').onclick = () => form(null);
    $('#uf').onsubmit = async e => {
      e.preventDefault(); const err=$('#ue'), btn=$('#ub'); err.textContent='';
      const file = $('#uf_file').files[0];
      let ext = null;
      if(file){
        ext = file.name.split('.').pop().toLowerCase();
        if(!MIME[ext]) { err.textContent='Зөвхөн PDF, DOC, DOCX, XLS, XLSX файл оруулна.'; return; }
        if(file.size>50*1024*1024){ err.textContent='Файл 50 MB-аас хэтэрсэн байна.'; return; }
      }
      btn.disabled=true; btn.textContent='Байршуулж байна…';
      const row = {title:$('#uf_t').value.trim(), description:$('#uf_d').value.trim()||null, category_id:$('#uf_c').value||null};
      try{
        let newPath=null;
        if(file){
          newPath = crypto.randomUUID()+'.'+ext;
          const {error:ue} = await sb.storage.from(C.bucket).upload(newPath, file, {contentType:MIME[ext], cacheControl:'3600'});
          if(ue) throw ue;
          Object.assign(row,{storage_path:newPath, original_name:file.name, ext, size_bytes:file.size});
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

async function adminNews(ad){
  const {data,error} = await sb.from('news').select('*').order('created_at',{ascending:false}).limit(200); if(error) throw error;
  ad.innerHTML = `<div class="card" id="nf"></div><h2 style="margin-top:1.5rem">Мэдээнүүд (${data.length})</h2><div class="tw"><table class="t"><tr><th>Гарчиг</th><th>Огноо</th><th></th></tr>
   ${data.map(n=>`<tr><td>${n.pinned?'★ ':''}<a href="#/news/${n.id}">${esc(n.title)}</a></td><td>${fmtDate(n.created_at)}</td><td style="white-space:nowrap"><button class="btn sm sec" data-e="${n.id}">Засах</button> <button class="btn sm danger" data-d="${n.id}">Устгах</button></td></tr>`).join('')||'<tr><td colspan="3" class="empty">Мэдээ алга</td></tr>'}</table></div>`;
  const byId = Object.fromEntries(data.map(n=>[n.id,n]));
  function form(n){
    $('#nf').innerHTML = `<h2 style="margin-top:0">${n?'Мэдээ засах':'Шинэ мэдээ нэмэх'}</h2><form id="f2">
     <label for="n_t">Гарчиг *</label><input id="n_t" type="text" maxlength="200" required value="${esc(n?.title||'')}">
     <label for="n_b">Агуулга *</label><textarea id="n_b" required style="min-height:160px">${esc(n?.body||'')}</textarea>
     <label style="display:flex;gap:.5rem;align-items:center;font-weight:400"><input type="checkbox" id="n_p" ${n?.pinned?'checked':''}> Чухал мэдээ болгож дээр нь тогтоох</label>
     <div class="err" id="ne"></div><button class="btn">${n?'Хадгалах':'Нийтлэх'}</button> ${n?'<button type="button" class="btn sec" id="nc">Болих</button>':''}</form>`;
    if(n) $('#nc').onclick=()=>form(null);
    $('#f2').onsubmit = async e => { e.preventDefault();
      const row={title:$('#n_t').value.trim(), body:$('#n_b').value.trim(), pinned:$('#n_p').checked};
      const {error:er} = n ? await sb.from('news').update(row).eq('id',n.id) : await sb.from('news').insert(row);
      if(er) return $('#ne').textContent='Алдаа: '+er.message;
      toast(n?'Хадгаллаа':'Нийтэллээ'); adminNews(ad); };
  }
  form(null);
  ad.querySelectorAll('[data-e]').forEach(b=>b.onclick=()=>{ form(byId[b.dataset.e]); scrollTo({top:0,behavior:'smooth'}); });
  ad.querySelectorAll('[data-d]').forEach(b=>b.onclick=async()=>{ if(!confirm('Энэ мэдээг устгах уу?')) return;
    const {error:er}=await sb.from('news').delete().eq('id',b.dataset.d); if(er) return toast(er.message,true); toast('Устгалаа'); adminNews(ad); });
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

/* ---------- router ---------- */
let navSeq = 0;
async function route(){
  const seq = ++navSeq;
  if(sceneCleanup){ sceneCleanup(); sceneCleanup=null; }
  $('#nav').classList.remove('open'); $('#burger').setAttribute('aria-expanded','false');
  const {parts,q} = parseHash();
  app.innerHTML = '<div class="loading">Ачаалж байна…</div>';
  try{
    const [a,b] = parts;
    if(!a) await viewHome();
    else if(a==='files') await viewFiles(q);
    else if(a==='file' && b) await viewFile(b);
    else if(a==='news') b ? await viewNews(b) : await viewNewsList();
    else if(a==='login') session ? (location.hash='#/admin') : viewLogin();
    else if(a==='admin') await viewAdmin(b);
    else app.innerHTML = '<div class="empty card">Хуудас олдсонгүй. <a href="#/">Нүүр хуудас</a></div>';
  }catch(e){
    console.error(e);
    if(seq===navSeq) app.innerHTML = '<div class="empty card">Алдаа гарлаа. Дахин оролдоно уу.</div>';
  }
  if(seq===navSeq && !q.has('p')) window.scrollTo(0,0);
}

/* ---------- init ---------- */
document.title = C.siteName;
$('#brandName').textContent = C.shortName || C.siteName;
$('#footName').textContent = C.siteName; $('#footContact').textContent = C.contact; $('#year').textContent = new Date().getFullYear();
$('#burger').onclick = () => { const o=$('#nav').classList.toggle('open'); $('#burger').setAttribute('aria-expanded',o); };
$('#navLogout').onclick = async e => { e.preventDefault(); await sb.auth.signOut(); toast('Гарлаа'); location.hash='#/'; };
sb.auth.onAuthStateChange((ev, s) => { const was=!!session; session = s; updateAuthUI(); if(ev==='SIGNED_IN'&&!was&&document.readyState!=='loading'&&app.querySelector('#lf')) { location.hash='#/admin'; route(); } if(ev==='SIGNED_OUT') route(); });
window.addEventListener('hashchange', route);
(async()=>{ const {data} = await sb.auth.getSession(); session = data.session; updateAuthUI(); route(); })();
})();
