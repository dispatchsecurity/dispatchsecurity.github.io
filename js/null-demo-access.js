/* NULL ITSM demo access control (frontend demo only — a real backend enforces this for production). Default session is an organization administrator: the Platform Administration nav group stays hidden and platform pages show an access-denied state. The user-menu switch below lets the demo viewer switch to platform-admin view; it never converts an org admin into a platform admin. */
(function(){
  var KEY='null-itsm-platform-mode';
  var isPlatform=false; try{ isPlatform=sessionStorage.getItem(KEY)==='1'; }catch(e){}
  if(isPlatform){
    document.querySelectorAll('[data-platform-only]').forEach(function(el){ el.removeAttribute('data-platform-only'); });
    document.body.classList.add('platform-mode');
  }else{
    document.querySelectorAll('[data-platform-only]').forEach(function(el){ el.remove(); });
  }
  var menu=document.getElementById('userMenu') || document.getElementById('null-shell-user-menu');
  if(menu){
    var note=document.createElement('p');
    note.className='um-note';
    note.textContent=isPlatform?'Platform demo view — you are viewing as a NULL platform administrator. Organization data is unchanged.':'Organization demo view — Platform Administration is hidden. Switch below to preview the platform-admin view.';
    var ex=menu.querySelector('.um-note');if(ex){ex.textContent=note.textContent;}else{menu.appendChild(note);}
    var b=document.createElement('button');
    b.type='button'; b.className='um-switch'; b.setAttribute('role','menuitem');
    b.textContent=isPlatform?'Return to Organization view (demo)':'View as Platform Admin (demo)';
    b.addEventListener('click',function(){
      try{ if(isPlatform) sessionStorage.removeItem(KEY); else sessionStorage.setItem(KEY,'1'); }catch(e){}
      location.reload();
    });
    menu.appendChild(b);
    var st=document.createElement('style');
    st.textContent='.um-switch{display:block;width:100%;text-align:left;background:none;border:0;border-top:1px solid rgba(0,0,0,.08);padding:10px 14px;font:inherit;font-size:13px;font-weight:600;color:inherit;cursor:pointer}.um-switch:hover{background:rgba(0,0,0,.06)}';
    document.head.appendChild(st);
  }
  if(document.body.hasAttribute('data-platform-page')){
    var main=document.getElementById('pageMain');
    var denied=document.getElementById('accessDenied');
    if(isPlatform){ if(main) main.style.display=''; }
    else{ if(main) main.style.display='none'; if(denied) denied.hidden=false; }
  }
})();

