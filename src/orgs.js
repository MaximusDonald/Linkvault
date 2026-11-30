export function initOrganizations(supabase, state, toast) {
  const sidebar = document.querySelector('.sidebar');
  if (!sidebar) return;
  document.querySelectorAll('[data-share-org]').forEach(b => b.onclick = () => openShare(b.dataset.shareOrg));
  if (document.querySelector('#org-nav')) return;
  const nav = document.createElement('button');
  nav.className = 'nav-item'; nav.id = 'org-nav'; nav.innerHTML = '<span>▣</span> Organisations';
  document.querySelector('#category-nav').after(nav);
  nav.onclick = openCenter;

  function modal(html) {
    const root = document.querySelector('#modal-root');
    root.innerHTML = '<div class="modal-backdrop" id="org-backdrop"><section class="modal org-modal" role="dialog" aria-modal="true">' + html + '</section></div>';
    document.querySelector('#org-backdrop').onclick = e => { if(e.target.id==='org-backdrop') root.innerHTML=''; };
    document.querySelector('#org-close')?.addEventListener('click',()=>root.innerHTML='');
  }
  async function openCenter() {
    const [{data: memberships,error:mErr},{data: incoming},{data: invites}] = await Promise.all([
      supabase.from('organization_members').select('organization_id,role,organizations(id,name,description,created_by)').eq('user_id',state.user.id),
      supabase.from('organization_join_requests').select('id,organization_id,user_id,status,created_at,organizations(name)').eq('status','pending'),
      supabase.from('organization_invitations').select('id,organization_id,invited_email,role,status,organizations(name)').eq('status','pending')
    ]);
    if(mErr){toast(mErr.message);return;}
    const owned=(memberships||[]).filter(m=>m.role==='owner').map(m=>m.organization_id);
    const requests=(incoming||[]).filter(x=>owned.includes(x.organization_id));
    const myInvites=(invites||[]).filter(x=>x.invited_email.toLowerCase()===state.user.email.toLowerCase());
    modal(`<div class="modal-header"><div><div class="eyebrow">ESPACE COLLABORATIF</div><h2>Organisations</h2></div><button class="icon-button" id="org-close">×</button></div>
      <div class="org-tabs"><button class="button button-ghost" id="org-create-tab">Créer</button><button class="button button-ghost" id="org-search-tab">Rechercher</button></div>
      <div id="org-pane"><p class="org-muted">Chargement…</p></div>
      <h3>Mes organisations</h3><div class="org-list">${(memberships||[]).map(m=>`<div class="org-row"><div><strong>${safe(m.organizations?.name||'Organisation')}</strong><small>${safe(m.role)}</small></div><span>${m.role==='owner'?'Propriétaire':m.role==='contributor'?'Contributeur':'Lecteur'}</span></div>`).join('')||'<p class="org-muted">Tu ne fais partie d’aucune organisation.</p>'}</div>
      ${requests.length?'<h3>Demandes reçues</h3>'+requests.map(r=>`<div class="org-row"><span>Demande de ${safe(r.user_id.slice(0,8))}</span><button class="button button-primary" data-approve="${r.id}">Accepter</button><button class="button button-ghost" data-reject="${r.id}">Refuser</button></div>`).join(''):''}
      ${myInvites.length?'<h3>Invitations reçues</h3>'+myInvites.map(i=>`<div class="org-row"><span>${safe(i.organizations?.name||'Organisation')}</span><button class="button button-primary" data-invite-accept="${i.id}">Accepter</button><button class="button button-ghost" data-invite-reject="${i.id}">Refuser</button></div>`).join(''):''}`);
    const pane=document.querySelector('#org-pane');
    const loadSearch=()=>{pane.innerHTML='<label class="field">Rechercher une organisation<input id="org-query" placeholder="Nom de l’organisation"></label><div id="org-results"></div>';document.querySelector('#org-query').oninput=async e=>{const q=e.target.value.trim();if(q.length<2){document.querySelector('#org-results').innerHTML='';return;}const {data}=await supabase.from('organizations').select('id,name,description').eq('is_public',true).ilike('name','%'+q+'%').limit(20);const {data:mine}=await supabase.from('organization_members').select('organization_id').eq('user_id',state.user.id);const ids=new Set((mine||[]).map(x=>x.organization_id));document.querySelector('#org-results').innerHTML=(data||[]).map(o=>`<div class="org-row"><div><strong>${safe(o.name)}</strong><small>${safe(o.description)}</small></div>${ids.has(o.id)?'<span>Membre</span>':`<button class="button button-primary" data-request="${o.id}">Demander à rejoindre</button>`}</div>`).join('')||'<p class="org-muted">Aucun résultat.</p>';document.querySelectorAll('[data-request]').forEach(b=>b.onclick=async()=>{const {error}=await supabase.from('organization_join_requests').upsert({organization_id:b.dataset.request,user_id:state.user.id,status:'pending'},{onConflict:'organization_id,user_id'});toast(error?error.message:'Demande envoyée.');});};};
    const loadCreate=()=>{pane.innerHTML='<form id="org-create-form"><label class="field">Nom<input name="name" required minlength="2" maxlength="80"></label><label class="field">Description<textarea name="description" rows="2"></textarea></label><button class="button button-primary">Créer l’organisation</button></form>';document.querySelector('#org-create-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const {error}=await supabase.rpc('create_organization',{p_name:f.get('name'),p_description:f.get('description')||''});if(error){toast(error.message);return;}toast('Organisation créée.');openCenter();};};
    document.querySelector('#org-create-tab').onclick=loadCreate;document.querySelector('#org-search-tab').onclick=loadSearch;loadCreate();
    document.querySelectorAll('[data-approve],[data-reject]').forEach(b=>b.onclick=async()=>{const {error}=await supabase.rpc('respond_to_join_request',{p_request_id:b.dataset.approve||b.dataset.reject,p_accept:!!b.dataset.approve});toast(error?error.message:'Demande traitée.');openCenter();});
    document.querySelectorAll('[data-invite-accept],[data-invite-reject]').forEach(b=>b.onclick=async()=>{const {error}=await supabase.rpc('respond_to_org_invitation',{p_invitation_id:b.dataset.inviteAccept||b.dataset.inviteReject,p_accept:!!b.dataset.inviteAccept});toast(error?error.message:'Invitation traitée.');openCenter();});
  }
  async function openShare(bookmarkId) {
    const {data,error}=await supabase.from('organization_members').select('organization_id,role,organizations(id,name)').eq('user_id',state.user.id).in('role',['owner','contributor']);
    if(error){toast(error.message);return;}
    const orgs=data||[];
    modal(`<div class="modal-header"><div><div class="eyebrow">PARTAGE</div><h2>Ajouter à une organisation</h2></div><button class="icon-button" id="org-close">×</button></div><input class="org-search" id="share-search" placeholder="Rechercher une organisation"><div id="share-results"></div>`);
    const draw=q=>{document.querySelector('#share-results').innerHTML=orgs.filter(x=>(x.organizations?.name||'').toLowerCase().includes(q.toLowerCase())).map(x=>`<div class="org-row"><strong>${safe(x.organizations.name)}</strong><button class="button button-primary" data-add-org="${x.organization_id}">Ajouter</button></div>`).join('')||'<p class="org-muted">Aucune organisation avec droit de contribution.</p>';document.querySelectorAll('[data-add-org]').forEach(b=>b.onclick=async()=>{const item=state.bookmarks.find(x=>x.id===bookmarkId);const {error}=await supabase.from('organization_bookmarks').insert({organization_id:b.dataset.addOrg,created_by:state.user.id,source_bookmark_id:item.id,url:item.url,title:item.title,description:item.description,category:item.category,tags:item.tags||[]});if(error)toast(error.code==='23505'?'Ce lien est déjà dans cette organisation.':error.message);else{toast('Lien ajouté à la collection.');document.querySelector('#modal-root').innerHTML='';}});};document.querySelector('#share-search').oninput=e=>draw(e.target.value);draw('');
  }
}
function safe(v=''){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
