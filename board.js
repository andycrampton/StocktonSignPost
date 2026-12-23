const list=document.getElementById('posts');let posts=[],filter='All';
let voter,voted={};
try{voter=localStorage.getItem('voter');voted=JSON.parse(localStorage.getItem('voted'))||{}}catch{}
if(!voter){voter=crypto.randomUUID?crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2);try{localStorage.setItem('voter',voter)}catch{}}
const el=(t,text,c)=>{const e=document.createElement(t);if(text)e.textContent=text;if(c)e.className=c;return e};
const when=t=>new Date(t).toLocaleDateString('en-GB',{day:'numeric',month:'long'});
function votes(p){
  const row=el('p','','votes');
  for(const [v,icon,label] of [['up','👍','Vote up'],['down','👎','Vote down']]){
    const b=el('button',`${icon} ${p[v]||0}`);b.type='button';b.setAttribute('aria-label',`${label}, ${p[v]||0} so far`);b.disabled=!!voted[p.id];if(voted[p.id]===v)b.className='chosen';
    b.onclick=async()=>{
      let reason='';
      if(v==='down'){reason=prompt('Why the thumbs down? Your answer will appear in the replies to this post. (Optional)')||'';}
      row.querySelectorAll('button').forEach(x=>x.disabled=true);
      try{const r=await fetch('/api/board',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:p.id,vote:v,voter,reason})});
        if(r.status!==409){if(!r.ok)throw 0;Object.assign(p,await r.json())}
        voted[p.id]=r.status===409?true:v;try{localStorage.setItem('voted',JSON.stringify(voted))}catch{}await refresh();}
      catch{row.querySelectorAll('button').forEach(x=>x.disabled=false)}
    };row.append(b);
  }return row;
}
function openPost(id){filter='All';document.querySelectorAll('#filters button').forEach(x=>x.setAttribute('aria-pressed',x.textContent==='All'));draw();const a=document.getElementById('post-'+id);if(a){a.querySelector('details')?.setAttribute('open','');a.scrollIntoView({behavior:'smooth'})}}
function latest(){
 const items=posts.filter(p=>!p.hidden).sort((a,b)=>b.at-a.at).slice(0,2);
 document.getElementById('latest').replaceChildren(...items.map(p=>{const d=el('button','','pin');d.type='button';d.onclick=()=>openPost(p.id);d.append(el('b',p.title),el('span',p.text),el('small',`${p.name}, ${when(p.at)}`),el('em','Tap to read and reply'));return d}));
}
function fly(form,p){const show=()=>{posts.unshift(p);filter='All';document.querySelectorAll('#filters button').forEach(x=>x.setAttribute('aria-pressed',x.textContent==='All'));draw()};if(matchMedia('(prefers-reduced-motion: reduce)').matches)return show();const from=form.getBoundingClientRect(),to=document.getElementById('latest').getBoundingClientRect(),n=el('div',p.title);n.style.cssText=`position:fixed;left:${from.left+20}px;top:${from.top+60}px;width:${from.width-40}px;padding:16px;background:#f2b441;border-radius:6px;box-shadow:0 8px 20px #0004;z-index:9;font-weight:700`;document.body.append(n);n.animate([{transform:'none'},{transform:`translateY(${to.top-from.top-60}px) scale(.9) rotate(-3deg)`}],{duration:800,easing:'ease-in-out'}).onfinish=()=>{n.remove();show()}}
async function send(form,extra){const s=form.querySelector('[role=status]'),b=form.querySelector('button');b.disabled=true;const data=Object.fromEntries(new FormData(form));try{const r=await fetch('/api/board',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({...data,...extra})});if(!r.ok)throw 0;const item=await r.json();form.reset();s.textContent='Posted.';if(extra){await refresh()}else fly(form,item)}catch{s.textContent='Not sent. Please try again later.'}b.disabled=false}
function draw(){latest();const shown=posts.filter(p=>filter==='All'||p.type===filter);list.replaceChildren(...shown.map(p=>{const a=el('article','','post');a.id='post-'+p.id;
 if(p.hidden){a.classList.add('moderated');const blurred=el('div','','moderated-content');blurred.append(el('h3',p.title||'Post'),el('small',`${p.type||'Notice'} from ${p.name||'A resident'}, ${when(p.at)}`),el('p','This post has been hidden'));a.append(blurred,el('div','This post has had too many thumbs down','moderation-note'));p.replies?.forEach(r=>{const d=el('div','','reply');d.append(el('small',`${r.name}, ${when(r.at)}`),el('p',r.text));a.append(d)});return a}
 a.append(el('h3',p.title),el('small',`${p.type} from ${p.name}, ${when(p.at)}`),el('p',p.text),votes(p));p.replies.forEach(r=>{const d=el('div','','reply');if(r.hidden)d.append(el('p','Reply hidden','gone'));else d.append(el('small',`${r.name}, ${when(r.at)}`),el('p',r.text),votes(r));a.append(d)});
 const d=el('details'),f=el('form');f.innerHTML='<label>Your name<input name="name" required maxlength="40"></label><label>Reply<textarea name="text" required maxlength="500"></textarea></label><button>Send reply</button><p role="status"></p>';f.onsubmit=e=>{e.preventDefault();send(f,{parent:p.id})};d.append(el('summary','Reply'),f);a.append(d);return a}));if(!shown.length)list.textContent='Nothing here yet. Be the first to post.'}
async function refresh(){const r=await fetch('/api/board');if(!r.ok)throw 0;posts=await r.json();draw()}
document.getElementById('new').onsubmit=e=>{e.preventDefault();send(e.target)};
document.querySelectorAll('#filters button').forEach(b=>b.onclick=()=>{filter=b.textContent;document.querySelectorAll('#filters button').forEach(x=>x.setAttribute('aria-pressed',x===b));draw()});
refresh().catch(()=>list.textContent='The noticeboard isn’t available right now.');
