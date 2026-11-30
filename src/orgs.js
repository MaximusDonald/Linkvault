export function initOrganizations(supabase, state, toast) {
  if (!state.user) return;
  const navHost = document.querySelector('#category-nav');
  if (navHost && !document.querySelector('#org-nav')) {
    const nav = document.createElement('button');
    nav.className = 'nav-item'; nav.id = 'org-nav'; nav.innerHTML = '<span>▣</span> Organisations';
    navHost.after(nav); nav.onclick = openCenter;
  }
  document.querySelectorAll('[data-share-org]').forEach(b => b.onclick = () => openShare(b.dataset.shareOrg));

  function modal(html) {
    const root = document.querySelector('#modal-root');
    root.innerHTML = '<div class="modal-backdrop" id="org-backdrop"><section class="modal org-modal" role="dialog" aria-modal="true">' + html + '</section></div>';
    document.querySelector('#org-backdrop').onclick = e => { if (e.target.id === 'org-backdrop') root.innerHTML = ''; };
    document.querySelector('#org-close')?.addEventListener('click', () => root.innerHTML = '');
  }
  const roleName = r => ({owner:'Propriétaire', contributor:'Contributeur', reader:'Lecteur'}[r] || r);
  async function openCenter() {
    const [{data: memberships,error}, {data: incoming}, {data: invites}] = await Promise.all([
      supabase.from('organization_members').select('organization_id,role,organizations(id,name,description)').eq('user_id',state.user.id),
      supabase.from('organization_join_requests').select('id,organization_id,user_id,created_at,organizations(name)').eq('status','pending'),
      supabase.from('organization_invitations').select('id,organization_id,invited_email,role,organizations(name)').eq('status','pending')
    ]);
    if (error) { toast(error.message); return; }
    const memberRows = memberships || [], ownerIds = memberRows.filter(m=>m.role==='owner').map(m=>m.organization_id);
    const requests = (incoming||[]).filter(r=>ownerIds.includes(r.organization_id));
    const myInvites = (invites||[]).filter(i=>(i.invited_email||'').toLowerCase()===(state.user.email||'').toLowerCase());
    modal(`<div class="modal-header"><div><div class="eyebrow">ESPACE COLLABORATIF</div><h2>Organisations</h2></div><button class="icon-button" id="org-close">×</button></div>
      <div class="org-tabs"><button class="button button-ghost" id="org-create-tab">Créer</button><button class="button button-ghost" id="org-search-tab">Rechercher</button></div>
      <div id="org-pane"></div><h3>Mes organisations</h3><div class="org-list">${memberRows.map(m=>`<div class="org-row"><div><strong>${safe(m.organizations?.name||'Organisation')}</strong><small>${roleName(m.role)}</small></div><button class="button button-ghost" data-open-org="${m.organization_id}">Ouvrir</button></div>`).join('')||'<p class="org-muted">Tu ne fais partie d’aucune organisation.</p>'}</div>
      ${requests.length?'<h3>Demandes reçues</h3>'+requests.map(r=>`<div class="org-row"><div><strong>Demande d’adhésion</strong><small>Compte : ${safe(r.user_id.slice(0,8))}…</small></div><button class="button button-primary" data-approve="${r.id}">Accepter</button><button class="button button-ghost" data-reject="${r.id}">Refuser</button></div>`).join(''):''}
      ${myInvites.length?'<h3>Invitations reçues</h3>'+myInvites.map(i=>`<div class="org-row"><strong>${safe(i.organizations?.name||'Organisation')}</strong><button class="button button-primary" data-invite-accept="${i.id}">Accepter</button><button class="button button-ghost" data-invite-reject="${i.id}">Refuser</button></div>`).join(''):''}`);
    const pane=document.querySelector('#org-pane');
    const create=()=>{pane.innerHTML='<form id="org-create-form"><label class="field">Nom<input name="name" required minlength="2" maxlength="80"></label><label class="field">Description<textarea name="description" rows="2" maxlength="300"></textarea></label><button class="button button-primary">Créer l’organisation</button></form>';document.querySelector('#org-create-form').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const {error}=await supabase.rpc('create_organization',{p_name:f.get('name'),p_description:f.get('description')||''});if(error){toast(error.message);return;}toast('Organisation créée.');openCenter();};};
    const search=()=>{pane.innerHTML='<label class="field">Rechercher une organisation publique<input id="org-query" placeholder="Saisis au moins 2 caractères"></label><div id="org-results"></div>';document.querySelector('#org-query').oninput=async e=>{const q=e.target.value.trim();const out=document.querySelector('#org-results');if(q.length<2){out.innerHTML='';return;}const [{data:list,error},{data:mine}]=await Promise.all([supabase.from('organizations').select('id,name,description').eq('is_public',true).ilike('name','%'+q+'%').limit(20),supabase.from('organization_members').select('organization_id').eq('user_id',state.user.id)]);if(error){out.textContent=error.message;return;}const ids=new Set((mine||[]).map(x=>x.organization_id));out.innerHTML=(list||[]).map(o=>`<div class="org-row"><div><strong>${safe(o.name)}</strong><small>${safe(o.description)}</small></div>${ids.has(o.id)?'<span>Membre</span>':`<button class="button button-primary" data-request="${o.id}">Demander à rejoindre</button>`}</div>`).join('')||'<p class="org-muted">Aucun résultat.</p>';out.querySelectorAll('[data-request]').forEach(b=>b.onclick=async()=>{const {error}=await supabase.from('organization_join_requests').insert({organization_id:b.dataset.request,user_id:state.user.id,status:'pending'});toast(error?(error.code==='23505'?'Une demande existe déjà pour cette organisation.':error.message):'Demande envoyée au propriétaire.');});};};
    document.querySelector('#org-create-tab').onclick=create;document.querySelector('#org-search-tab').onclick=search;create();
    document.querySelectorAll('[data-approve],[data-reject]').forEach(b=>b.onclick=async()=>{const {error}=await supabase.rpc('respond_to_join_request',{p_request_id:b.dataset.approve||b.dataset.reject,p_accept:!!b.dataset.approve});toast(error?error.message:'Demande traitée.');openCenter();});
    document.querySelectorAll('[data-invite-accept],[data-invite-reject]').forEach(b=>b.onclick=async()=>{const {error}=await supabase.rpc('respond_to_org_invitation',{p_invitation_id:b.dataset.inviteAccept||b.dataset.inviteReject,p_accept:!!b.dataset.inviteAccept});toast(error?error.message:'Invitation traitée.');openCenter();});
    document.querySelectorAll('[data-open-org]').forEach(b=>b.onclick=()=>openOrganization(b.dataset.openOrg));
  }
  async function openOrganization(id) {
    const [{data:org},{data:members,error:mErr},{data:links,error:lErr},{data:mine}] = await Promise.all([
      supabase.from('organizations').select('id,name,description').eq('id',id).single(),
      supabase.from('organization_members').select('user_id,role,joined_at').eq('organization_id',id).order('joined_at'),
      supabase.from('organization_bookmarks').select('*').eq('organization_id',id).order('created_at',{ascending:false}),
      supabase.from('organization_members').select('role').eq('organization_id',id).eq('user_id',state.user.id).single()
    ]);
    if(mErr||lErr){toast(mErr?.message||lErr?.message);return;}
    const owner=mine?.role==='owner';
    modal(`<div class="modal-header"><div><div class="eyebrow">COLLECTION PARTAGÉE</div><h2>${safe(org.name)}</h2><p class="org-muted">${safe(org.description||'')}</p></div><button class="icon-button" id="org-close">×</button></div>
      <div class="org-tabs"><span class="org-muted">${links.length} lien(s) · ${roleName(mine.role)}</span><button class="button button-ghost" id="org-back">Retour</button></div>
      <div class="org-link-list">${links.map(x=>`<article class="org-link"><strong>${safe(x.title)}</strong><p>${safe(x.description)}</p><a href="${safe(x.url)}" target="_blank" rel="noopener noreferrer">${safe(x.url)} ↗</a><small>${safe(x.category)} · ${new Date(x.created_at).toLocaleDateString('fr-FR')}</small></article>`).join('')||'<p class="org-muted">Aucun lien partagé pour le moment.</p>'}</div>
      ${owner?`<h3>Membres et permissions</h3><div class="org-list">${members.map(m=>`<div class="org-row"><div><strong>${safe(m.user_id.slice(0,8))}…</strong><small>${roleName(m.role)}</small></div>${m.role==='owner'?'<span>Propriétaire</span>':`<select data-role-user="${m.user_id}"><option value="reader" ${m.role==='reader'?'selected':''}>Lecteur</option><option value="contributor" ${m.role==='contributor'?'selected':''}>Contributeur</option></select><button class="button button-ghost" data-remove-user="${m.user_id}">Retirer</button>`}</div>`).join('')}</div>
      <h3>Inviter un membre</h3><form id="org-invite-form"><label class="field">Adresse e-mail<input type="email" name="email" required placeholder="membre@exemple.com"></label><label class="field">Rôle initial<select name="role"><option value="reader">Lecteur</option><option value="contributor">Contributeur</option></select></label><button class="button button-primary">Créer l’invitation</button><p class="org-muted">L’invitation sera visible dans LinkVault lorsque la personne se connectera avec cette adresse.</p></form>`:''}`);
    document.querySelector('#org-back').onclick=openCenter;
    document.querySelectorAll('[data-role-user]').forEach(s=>s.onchange=async()=>{const {error}=await supabase.from('organization_members').update({role:s.value}).eq('organization_id',id).eq('user_id',s.dataset.roleUser);toast(error?error.message:'Rôle mis à jour.');if(!error)openOrganization(id);});
    document.querySelectorAll('[data-remove-user]').forEach(b=>b.onclick=async()=>{if(!confirm('Retirer ce membre de l’organisation ?'))return;const {error}=await supabase.from('organization_members').delete().eq('organization_id',id).eq('user_id',b.dataset.removeUser);toast(error?error.message:'Membre retiré.');if(!error)openOrganization(id);});
    document.querySelector('#org-invite-form')?.addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const {error}=await supabase.from('organization_invitations').insert({organization_id:id,invited_email:String(f.get('email')).trim().toLowerCase(),role:f.get('role'),invited_by:state.user.id,status:'pending'});toast(error?(error.code==='23505'?'Une invitation existe déjà pour cette adresse.':error.message):'Invitation créée.');});
  }
  async function openShare(bookmarkId) {
    const {data,error}=await supabase.from('organization_members').select('organization_id,role,organizations(id,name)').eq('user_id',state.user.id).in('role',['owner','contributor']);
    if(error){toast(error.message);return;}
    const orgs=data||[];
    modal(`<div class="modal-header"><div><div class="eyebrow">PARTAGE</div><h2>Ajouter à une organisation</h2></div><button class="icon-button" id="org-close">×</button></div><input class="org-search" id="share-search" placeholder="Rechercher une organisation"><div id="share-results"></div>`);
    const draw=q=>{const out=document.querySelector('#share-results');out.innerHTML=orgs.filter(x=>(x.organizations?.name||'').toLowerCase().includes(q.toLowerCase())).map(x=>`<div class="org-row"><strong>${safe(x.organizations.name)}</strong><button class="button button-primary" data-add-org="${x.organization_id}">Ajouter</button></div>`).join('')||'<p class="org-muted">Aucune organisation avec droit de contribution.</p>';out.querySelectorAll('[data-add-org]').forEach(b=>b.onclick=async()=>{const item=state.bookmarks.find(x=>x.id===bookmarkId);if(!item)return;const {error}=await supabase.from('organization_bookmarks').insert({organization_id:b.dataset.addOrg,created_by:state.user.id,source_bookmark_id:item.id,url:item.url,title:item.title,description:item.description,category:item.category,tags:item.tags||[]});if(error)toast(error.code==='23505'?'Ce lien est déjà dans cette organisation.':error.message);else{toast('Lien ajouté à la collection.');document.querySelector('#modal-root').innerHTML='';}});};
    document.querySelector('#share-search').oninput=e=>draw(e.target.value);draw('');
  }
}
function safe(v=''){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
