import { createClient } from '@supabase/supabase-js';
import { filterAndSortBookmarks, normalizeUrl, getDomain } from './core.js';
import './style.css';
import { initOrganizations } from './orgs.js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const app = document.querySelector('#app');

if (!supabaseUrl || !supabaseKey) {
  app.innerHTML = '<main class="fatal"><h1>LinkVault</h1><p>Configuration Supabase manquante. Ajoute VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY dans les variables Vercel.</p></main>';
  throw new Error('Missing Supabase environment variables');
}

const supabase = createClient(supabaseUrl, supabaseKey);
const categories = ['Articles', 'Documentation', 'Cours & Formation', 'Outils', 'Inspiration', 'Autre'];
const state = { user: null, bookmarks: [], query: '', category: 'Toutes', tag: 'Tous les tags', favoritesOnly: false, sort: 'newest', editing: null, theme: localStorage.getItem('lv-theme') || 'dark' };
document.documentElement.dataset.theme = state.theme;

const esc = (v = '') => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const initials = email => (email || 'U').slice(0, 1).toUpperCase();
const dateLabel = date => new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(date));
const toast = message => { const el = document.querySelector('#toast'); if (!el) return; el.textContent = message; el.classList.add('show'); setTimeout(() => el.classList.remove('show'), 2600); };

function shell() {
  app.innerHTML = `
    <div class="app-shell">
      <aside class="sidebar">
        <a class="brand" href="#"><span class="brand-mark">L</span><span>Link<span class="brand-light">Vault</span></span></a>
        <div class="side-label">BIBLIOTHÈQUE</div>
        <button class="nav-item active" data-view="all"><span>▦</span> Tous les liens <span class="nav-count" id="all-count">0</span></button>
        <button class="nav-item" data-view="favorites"><span>☆</span> Favoris</button>
        <div class="side-label category-label">CATÉGORIES</div>
        <div id="category-nav"></div>
        <div class="sidebar-bottom">
          <div class="profile"><div class="avatar" id="avatar">U</div><div class="profile-info"><strong id="profile-email">Compte</strong><small>Compte personnel</small></div><button class="icon-button" id="logout" title="Déconnexion">↗</button></div>
        </div>
      </aside>
      <main class="main-panel">
        <header class="topbar"><div class="breadcrumb">Espace personnel <span>/</span> <strong>Ma bibliothèque</strong></div><div class="top-actions"><button class="icon-button theme-toggle" id="theme-toggle" title="Changer le thème">☼</button><button class="button button-primary" id="add-link"><span>＋</span> Ajouter un lien</button></div></header>
        <section class="content">
          <div class="welcome-row"><div><div class="eyebrow">TON ESPACE DE CONNAISSANCES</div><h1>Ma bibliothèque<span class="accent-dot">.</span></h1><p class="subtitle">Tous tes liens importants, organisés au même endroit.</p></div><div class="date-chip" id="today"></div></div>
          <div class="stats-grid"><article class="stat-card"><div class="stat-top"><span>Total des liens</span><span class="stat-icon">↗</span></div><strong id="stat-total">0</strong><small>Dans ta bibliothèque</small></article><article class="stat-card"><div class="stat-top"><span>Favoris</span><span class="stat-icon">☆</span></div><strong id="stat-fav">0</strong><small>À retrouver rapidement</small></article><article class="stat-card"><div class="stat-top"><span>Catégories</span><span class="stat-icon">▦</span></div><strong id="stat-cats">0</strong><small>Pour mieux organiser</small></article></div>
          <div class="section-heading"><div><h2 id="list-title">Tous les liens</h2><p id="result-count">Chargement de ta bibliothèque…</p></div><button class="button button-ghost" id="export">↓ Exporter JSON</button></div>
          <div class="toolbar"><label class="search-box"><span>⌕</span><input id="search" type="search" placeholder="Rechercher un lien, un domaine, un tag…"></label><select id="category-filter" aria-label="Filtrer par catégorie"><option value="Toutes">Toutes les catégories</option></select><select id="tag-filter" aria-label="Filtrer par tag"><option value="Tous les tags">Tous les tags</option></select><select id="sort" aria-label="Trier"><option value="newest">Plus récents</option><option value="oldest">Plus anciens</option><option value="title-asc">Titre A → Z</option><option value="title-desc">Titre Z → A</option><option value="domain">Domaine</option></select></div>
          <div class="active-filters" id="active-filters"></div>
          <div class="bookmark-grid" id="bookmark-grid"><div class="loading-card">Chargement…</div></div>
        </section>
      </main>
    </div>
    <div id="modal-root"></div><div id="toast" class="toast"></div>`;
  document.querySelector('#today').textContent = new Intl.DateTimeFormat('fr-FR', { weekday:'long', day:'numeric', month:'long' }).format(new Date());
  document.querySelector('#profile-email').textContent = state.user.email;
  document.querySelector('#avatar').textContent = initials(state.user.email);
  document.querySelector('#theme-toggle').textContent = state.theme === 'dark' ? '☼' : '☾';
  document.querySelector('#theme-toggle').onclick = toggleTheme;
  document.querySelector('#logout').onclick = signOut;
  document.querySelector('#add-link').onclick = () => openEditor();
  document.querySelector('#export').onclick = exportJson;
  document.querySelector('#search').addEventListener('input', e => { state.query = e.target.value; renderBookmarks(); });
  document.querySelector('#category-filter').onchange = e => { state.category = e.target.value; renderBookmarks(); };
  document.querySelector('#tag-filter').onchange = e => { state.tag = e.target.value; renderBookmarks(); };
  document.querySelector('#sort').onchange = e => { state.sort = e.target.value; renderBookmarks(); };
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { state.favoritesOnly = b.dataset.view === 'favorites'; document.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('active', x === b)); document.querySelector('#list-title').textContent = state.favoritesOnly ? 'Mes favoris' : 'Tous les liens'; renderBookmarks(); });
  buildCategoryNav();
}

function buildCategoryNav() {
  const nav = document.querySelector('#category-nav');
  nav.innerHTML = categories.map(c => `<button class="nav-item category-nav-item" data-category="${esc(c)}"><span class="category-dot"></span>${esc(c)}</button>`).join('');
  nav.querySelectorAll('[data-category]').forEach(b => b.onclick = () => { state.category = b.dataset.category; document.querySelector('#category-filter').value = state.category; document.querySelector('#list-title').textContent = state.category; renderBookmarks(); });
  const select = document.querySelector('#category-filter');
  select.innerHTML = '<option value="Toutes">Toutes les catégories</option>' + categories.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
}

async function loadBookmarks() {
  const { data, error } = await supabase.from('bookmarks').select('*').order('created_at', { ascending: false });
  if (error) { toast('Impossible de charger les liens : ' + error.message); return; }
  state.bookmarks = data || [];
  renderBookmarks();
}

function renderBookmarks() {
  if (!document.querySelector('#bookmark-grid')) return;
  const visible = filterAndSortBookmarks(state.bookmarks, { query:state.query, category:state.category, tag:state.tag, favoritesOnly:state.favoritesOnly, sort:state.sort });
  const tags = [...new Set(state.bookmarks.flatMap(b => b.tags || []))].sort((a,b)=>a.localeCompare(b,'fr'));
  const tagSelect = document.querySelector('#tag-filter');
  const currentTag = state.tag;
  tagSelect.innerHTML = '<option value="Tous les tags">Tous les tags</option>' + tags.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('');
  tagSelect.value = tags.includes(currentTag) ? currentTag : 'Tous les tags';
  if (!tags.includes(currentTag)) state.tag = 'Tous les tags';
  document.querySelector('#all-count').textContent = state.bookmarks.length;
  document.querySelector('#stat-total').textContent = state.bookmarks.length;
  document.querySelector('#stat-fav').textContent = state.bookmarks.filter(b=>b.is_favorite).length;
  document.querySelector('#stat-cats').textContent = new Set(state.bookmarks.map(b=>b.category)).size;
  document.querySelector('#result-count').textContent = `${visible.length} résultat${visible.length>1?'s':''}`;
  document.querySelector('#active-filters').innerHTML = [state.query && `Recherche : ${esc(state.query)}`, state.category!=='Toutes' && esc(state.category), state.tag!=='Tous les tags' && `Tag : ${esc(state.tag)}`, state.favoritesOnly && 'Favoris'].filter(Boolean).map(x=>`<span class="filter-chip">${x}</span>`).join('');
  const grid = document.querySelector('#bookmark-grid');
  if (!visible.length) {
    grid.innerHTML = `<div class="empty-state"><div class="empty-illustration">↗</div><h3>${state.bookmarks.length?'Aucun résultat':'Ta bibliothèque est encore vide'}</h3><p>${state.bookmarks.length?'Essaie de modifier tes filtres ou ta recherche.':'Ajoute ton premier lien pour commencer à organiser tes ressources.'}</p>${state.bookmarks.length?'':'<button class="button button-primary" id="empty-add">＋ Ajouter mon premier lien</button>'}</div>`;
    document.querySelector('#empty-add')?.addEventListener('click',()=>openEditor());
    return;
  }
  grid.innerHTML = visible.map(b => `
    <article class="bookmark-card">
      <div class="card-top"><div class="site-icon">${esc((getDomain(b.url)[0]||'L').toUpperCase())}</div><div class="card-domain">${esc(getDomain(b.url))}</div><button class="favorite-button ${b.is_favorite?'is-favorite':''}" data-fav="${b.id}" title="Favori">${b.is_favorite?'★':'☆'}</button></div>
      <a class="card-title" href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${esc(b.title)}</a>
      <p class="card-description">${esc(b.description || 'Aucune description ajoutée.')}</p>
      <div class="card-meta"><span class="category-pill">${esc(b.category)}</span><span class="card-date">${dateLabel(b.created_at)}</span></div>
      <div class="tag-list">${(b.tags||[]).map(t=>`<span class="tag">#${esc(t)}</span>`).join('')}</div>
      <div class="card-actions"><button data-share-org="${b.id}">Ajouter à une organisation</button><button data-edit="${b.id}">Modifier</button><button data-delete="${b.id}" class="delete-action">Supprimer</button><a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">Ouvrir ↗</a></div>
    </article>`).join('');
  initOrganizations(supabase, state, toast);\n  grid.querySelectorAll('[data-fav]').forEach(b=>b.onclick=()=>toggleFavorite(b.dataset.fav));
  grid.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>openEditor(b.dataset.edit));
  grid.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>deleteBookmark(b.dataset.delete));
}

function openEditor(id=null) {
  const item = id ? state.bookmarks.find(b=>b.id===id) : null;
  state.editing = id;
  document.querySelector('#modal-root').innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop"><section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-header"><div><div class="eyebrow">TA COLLECTION</div><h2 id="modal-title">${item?'Modifier le lien':'Ajouter un lien'}</h2></div><button class="icon-button" id="close-modal" aria-label="Fermer">×</button></div>
      <form id="bookmark-form">
        <label class="field">Titre<input name="title" required maxlength="160" placeholder="Ex. Documentation Python" value="${esc(item?.title||'')}"></label>
        <label class="field">URL<input name="url" type="text" required placeholder="https://exemple.com" value="${esc(item?.url||'')}"></label>
        <label class="field">Description<textarea name="description" rows="3" maxlength="500" placeholder="Pourquoi ce lien est-il utile ?">${esc(item?.description||'')}</textarea></label>
        <div class="form-row"><label class="field">Catégorie<select name="category">${categories.map(c=>`<option ${(item?.category||'Autre')===c?'selected':''}>${esc(c)}</option>`).join('')}</select></label><label class="field">Tags<input name="tags" placeholder="python, ia, data" value="${esc((item?.tags||[]).join(', '))}"></label></div>
        <label class="check-field"><input name="is_favorite" type="checkbox" ${item?.is_favorite?'checked':''}> Ajouter aux favoris</label>
        <div class="modal-actions"><button type="button" class="button button-ghost" id="cancel-modal">Annuler</button><button class="button button-primary" type="submit">${item?'Enregistrer':'Ajouter le lien'}</button></div>
      </form>
    </section></div>`;
  const close = ()=>document.querySelector('#modal-root').innerHTML='';
  document.querySelector('#close-modal').onclick=close;
  document.querySelector('#cancel-modal').onclick=close;
  document.querySelector('#modal-backdrop').onclick=e=>{if(e.target.id==='modal-backdrop')close();};
  document.querySelector('#bookmark-form').onsubmit=async e=>{
    e.preventDefault();
    const f=new FormData(e.currentTarget);
    let url;
    try { url=normalizeUrl(f.get('url')); } catch(err) { toast(err.message); return; }
    const payload={user_id:state.user.id,title:String(f.get('title')).trim(),url,description:String(f.get('description')||'').trim(),category:String(f.get('category')),tags:String(f.get('tags')||'').split(',').map(t=>t.trim().replace(/^#/,'')).filter(Boolean).slice(0,15),is_favorite:f.get('is_favorite')==='on'};
    const action = item ? supabase.from('bookmarks').update(payload).eq('id',id) : supabase.from('bookmarks').insert(payload);
    const {error}=await action;
    if(error){toast(error.code==='23505'?'Ce lien existe déjà dans ta bibliothèque.':'Erreur : '+error.message);return;}
    close(); toast(item?'Lien mis à jour.':'Lien ajouté.'); await loadBookmarks();
  };
}

async function toggleFavorite(id) {
  const item=state.bookmarks.find(b=>b.id===id); if(!item)return;
  const {error}=await supabase.from('bookmarks').update({is_favorite:!item.is_favorite}).eq('id',id);
  if(error){toast('Impossible de modifier le favori.');return;} await loadBookmarks();
}
async function deleteBookmark(id) {
  if(!confirm('Supprimer définitivement ce lien ?'))return;
  const {error}=await supabase.from('bookmarks').delete().eq('id',id);
  if(error){toast('Suppression impossible : '+error.message);return;} toast('Lien supprimé.'); await loadBookmarks();
}
function exportJson() {
  const blob=new Blob([JSON.stringify(state.bookmarks,null,2)],{type:'application/json'});
  const url=URL.createObjectURL(blob); const a=document.createElement('a'); a.href=url; a.download='linkvault-export.json'; a.click(); URL.revokeObjectURL(url); toast('Export JSON téléchargé.');
}
function toggleTheme() { state.theme=state.theme==='dark'?'light':'dark'; document.documentElement.dataset.theme=state.theme; localStorage.setItem('lv-theme',state.theme); document.querySelector('#theme-toggle').textContent=state.theme==='dark'?'☼':'☾'; }
async function signOut() { await supabase.auth.signOut(); state.user=null; renderAuth(); }

function renderAuth() {
  app.innerHTML=`<main class="auth-layout"><section class="auth-brand"><a class="brand" href="#"><span class="brand-mark">L</span><span>Link<span class="brand-light">Vault</span></span></a><div class="auth-pitch"><div class="eyebrow">YOUR PERSONAL KNOWLEDGE SPACE</div><h1>Les bonnes idées méritent<br>de ne jamais se perdre<span class="accent-dot">.</span></h1><p>Centralise tes ressources, retrouve tes découvertes et construis ta propre bibliothèque numérique.</p><div class="auth-decoration"><div class="float-card"><span>↗</span><div><strong>Une bibliothèque organisée</strong><small>Tes liens, toujours à portée de main</small></div></div><div class="orb orb-one"></div><div class="orb orb-two"></div></div></div><div class="auth-footer">LINKVAULT · TON ESPACE, TES RESSOURCES</div></section><section class="auth-form-side"><div class="auth-form-wrap"><div class="mobile-brand"><span class="brand-mark">L</span> LinkVault</div><div class="eyebrow">BIENVENUE</div><h2 id="auth-heading">Connecte-toi.</h2><p class="auth-subtitle" id="auth-subtitle">Retrouve ta bibliothèque personnelle.</p><form id="auth-form"><label class="field">Adresse e-mail<input type="email" name="email" required autocomplete="email" placeholder="toi@exemple.com"></label><label class="field">Mot de passe<input type="password" name="password" required minlength="6" autocomplete="current-password" placeholder="Au moins 6 caractères"></label><div id="auth-error" class="auth-error"></div><button class="button button-primary auth-submit" id="auth-submit">Se connecter <span>→</span></button></form><p class="auth-switch" id="auth-switch">Pas encore de compte ? <button id="switch-auth">Créer un compte</button></p><div class="auth-note">Tes liens restent privés grâce à la sécurité Supabase.</div></div></section></main>`;
  let signup=false;
  const switchMode=()=>{signup=!signup;document.querySelector('#auth-heading').textContent=signup?'Crée ton compte.':'Connecte-toi.';document.querySelector('#auth-subtitle').textContent=signup?'Commence à organiser tes ressources.':'Retrouve ta bibliothèque personnelle.';document.querySelector('#auth-submit').innerHTML=signup?'Créer mon compte <span>→</span>':'Se connecter <span>→</span>';document.querySelector('#auth-switch').innerHTML=signup?'Déjà un compte ? <button id="switch-auth">Se connecter</button>':'Pas encore de compte ? <button id="switch-auth">Créer un compte</button>';document.querySelector('#switch-auth').onclick=switchMode;};
  document.querySelector('#switch-auth').onclick=switchMode;
  document.querySelector('#auth-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const email=String(f.get('email')).trim();const password=String(f.get('password'));const button=document.querySelector('#auth-submit');const error=document.querySelector('#auth-error');button.disabled=true;button.textContent='Patiente…';error.textContent='';
    const result=signup?await supabase.auth.signUp({email,password,options:{emailRedirectTo:`${window.location.origin}/`}}):await supabase.auth.signInWithPassword({email,password});
    button.disabled=false;button.innerHTML=signup?'Créer mon compte <span>→</span>':'Se connecter <span>→</span>';
    if(result.error){error.textContent=result.error.message;return;}
    if(signup&&!result.data.session){error.textContent='Compte créé. Vérifie ta boîte mail pour confirmer ton adresse, puis connecte-toi.';return;}
    state.user=result.data.user; await enterApp();
  };
}

async function enterApp() { shell(); await loadBookmarks(); }
supabase.auth.onAuthStateChange((_event,session)=>{ if(session?.user && !state.user){state.user=session.user;enterApp();} else if(!session?.user && state.user){state.user=null;renderAuth();} });
const {data:{session}}=await supabase.auth.getSession();
if(session?.user){state.user=session.user;await enterApp();}else renderAuth();
