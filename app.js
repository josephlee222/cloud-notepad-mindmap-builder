import { connect, storage, bar, ui } from './notes-sdk.js';

const $ = (s) => document.querySelector(s);
const svgNS = 'http://www.w3.org/2000/svg';
const palette = ['#f8d98b','#b9e4d2','#c9c2f4','#f5c2ce','#b9d9f5','#d8dce5'];
const canvas = $('#canvas'), viewport = $('#viewport'), edgeLayer = $('#edges'), nodeLayer = $('#nodes');
let maps = [], activeId = null, selected = [], zoom = 1, pan = {x:0,y:0};
let history = [], future = [], drag = null, panning = null, saveTimer, toastTimer;

const uid = () => Math.random().toString(36).slice(2,10);
const activeMap = () => maps.find(m => m.id === activeId);
const nodeById = id => activeMap()?.nodes.find(n => n.id === id);
const clone = value => JSON.parse(JSON.stringify(value));
const escapeText = value => String(value ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));

function toast(message) {
  const el = $('#toast'); el.textContent = message; el.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('show'), 2100);
}
function snapshot() {
  if (!activeMap()) return;
  history.push(JSON.stringify(activeMap()));
  if (history.length > 80) history.shift();
  future = [];
}
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try { await storage.set('mindmap-builder-v1', maps); }
    catch (error) { toast('Could not save: ' + (error.message || 'storage unavailable')); }
  }, 250);
}
function changed() { render(); save(); }

function createMap(name='Untitled map') {
  const id = uid();
  maps.push({id,name,nodes:[{id:uid(),parent:null,title:'Central idea',notes:'',color:palette[0],x:0,y:0}],links:[]});
  activeId = id; history=[]; future=[]; pan={x:0,y:0}; zoom=1; changed();
}
function switchMap(id) { activeId=id; selected=[]; history=[]; future=[]; fitMap(); render(); }
function nodeSize(node) { return {w:Math.max(144,Math.min(210,(node.title || '').length*7.1+38)),h:node.notes?78:62}; }
function position(node) { return {x:node.x,y:node.y}; }
function worldPoint(event) {
  const r=canvas.getBoundingClientRect();
  return {x:(event.clientX-r.left-r.width/2-pan.x)/zoom,y:(event.clientY-r.top-r.height/2-pan.y)/zoom};
}
function setView() { viewport.setAttribute('transform',`translate(${canvas.clientWidth/2+pan.x} ${canvas.clientHeight/2+pan.y}) scale(${zoom})`); $('#zoom-label').textContent=Math.round(zoom*100)+'%'; }
function fitMap() {
  const m=activeMap(); if(!m?.nodes.length) return;
  const xs=m.nodes.map(n=>n.x), ys=m.nodes.map(n=>n.y);
  const minX=Math.min(...xs)-130,maxX=Math.max(...xs)+130,minY=Math.min(...ys)-100,maxY=Math.max(...ys)+100;
  zoom=Math.max(.35,Math.min(1.15,Math.min((canvas.clientWidth-100)/(maxX-minX),(canvas.clientHeight-120)/(maxY-minY))));
  pan={x:-(minX+maxX)/2*zoom,y:-(minY+maxY)/2*zoom}; setView();
}
function el(name,attrs={}) { const n=document.createElementNS(svgNS,name); for(const [k,v] of Object.entries(attrs)) n.setAttribute(k,v); return n; }

function render() {
  const map=activeMap();
  $('#map-name').textContent=map?.name || 'Untitled map';
  $('#map-list').replaceChildren(...maps.map(m=>{
    const b=document.createElement('button'); b.className='map-item'+(m.id===activeId?' active':''); b.textContent='◇  '+m.name; b.title=m.name;
    b.addEventListener('click',()=>switchMap(m.id)); return b;
  }));
  edgeLayer.replaceChildren(); nodeLayer.replaceChildren();
  if(!map) return;
  const byId=new Map(map.nodes.map(n=>[n.id,n]));
  for(const n of map.nodes) if(n.parent && byId.has(n.parent)) {
    const p=byId.get(n.parent), a=nodeSize(p), b=nodeSize(n), x1=p.x+a.w/2-5, y1=p.y, x2=n.x-b.w/2+5, y2=n.y;
    edgeLayer.append(el('path',{class:'edge',d:`M ${x1} ${y1} C ${(x1+x2)/2} ${y1}, ${(x1+x2)/2} ${y2}, ${x2} ${y2}`}));
  }
  for(const link of map.links||[]) {
    const a=byId.get(link.from),b=byId.get(link.to); if(!a||!b) continue;
    edgeLayer.append(el('path',{class:'cross-edge',d:`M ${a.x} ${a.y} Q ${(a.x+b.x)/2} ${Math.min(a.y,b.y)-55} ${b.x} ${b.y}`}));
  }
  for(const n of map.nodes) {
    const {w,h}=nodeSize(n), g=el('g',{class:'node'+(selected.includes(n.id)?' selected':''),transform:`translate(${n.x-w/2} ${n.y-h/2})`, 'data-id':n.id, tabindex:'0',role:'button','aria-label':n.title});
    g.append(el('rect',{width:w,height:h,rx:13,fill:n.color,stroke:selected.includes(n.id)?'var(--accent)':'#00000020'}));
    const title=el('text',{x:14,y:n.notes?29:h/2+5}); title.textContent=n.title || 'New idea'; g.append(title);
    if(n.notes){const sub=el('text',{class:'subtext',x:14,y:51});sub.textContent=n.notes.slice(0,25)+(n.notes.length>25?'…':'');g.append(sub);}
    g.addEventListener('pointerdown',e=>startNodeDrag(e,n.id));
    g.addEventListener('dblclick',()=>{selectNode(n.id,false);$('#node-title').focus();});
    g.addEventListener('click',e=>{e.stopPropagation(); if(e.shiftKey) selectNode(n.id,true); else if(!drag) selectNode(n.id,false);});
    g.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();selectNode(n.id,false);}});
    nodeLayer.append(g);
  }
  $('#node-count').textContent=map.nodes.length+' node'+(map.nodes.length===1?'':'s');
  updateInspector(); setView(); updateToolbar();
}
function updateToolbar() {
  const has=!!nodeById(selected[0]); $('#add-child').disabled=!has; $('#add-sibling').disabled=!has;
  $('#connect-nodes').disabled=selected.length!==2;
  $('#undo').disabled=!history.length; $('#redo').disabled=!future.length;
}
function selectNode(id,add) {
  if(add){selected=selected.includes(id)?selected.filter(x=>x!==id):[...selected,id].slice(-2);}
  else selected=[id];
  render();
}
function updateInspector() {
  const n=nodeById(selected[0]), empty=$('#empty-inspector'), editor=$('#node-editor');
  empty.hidden=!!n; editor.hidden=!n;
  if(!n)return;
  $('#node-title').value=n.title; $('#node-notes').value=n.notes||'';
  $('#colors').replaceChildren(...palette.map(c=>{
    const b=document.createElement('button'); b.className='color-dot'+(n.color===c?' active':''); b.style.background=c; b.title='Set node colour';
    b.addEventListener('click',()=>{snapshot();n.color=c;changed();}); return b;
  }));
}
function addNode(kind) {
  const map=activeMap(), base=nodeById(selected[0]); if(!map||!base)return;
  snapshot(); const depth=kind==='child'?1:-1;
  const count=map.nodes.filter(n=>n.parent=== (kind==='child'?base.id:base.parent)).length;
  const id=uid(), parent=kind==='child'?base.id:base.parent;
  const offset=(count%5)*34;
  const node={id,parent,title:'New idea',notes:'',color:palette[(map.nodes.length)%palette.length],x:base.x+(kind==='child'?220:-220),y:base.y+(count-(Math.max(1,count)-1)/2)*100+offset};
  map.nodes.push(node); selected=[id]; changed(); $('#node-title').focus(); $('#node-title').select();
}
function startNodeDrag(e,id) {
  if(e.button!==0)return; e.stopPropagation(); selectNode(id,e.shiftKey);
  const p=worldPoint(e); drag={id,start:p,origin:position(nodeById(id)),moved:false,snapped:false}; canvas.setPointerCapture(e.pointerId);
}
canvas.addEventListener('pointerdown',e=>{
  if(e.target.closest('.node'))return;
  if(e.button!==0)return;
  panning={x:e.clientX,y:e.clientY,origin:{...pan}}; canvas.classList.add('panning'); canvas.setPointerCapture(e.pointerId);
  if(!e.shiftKey){selected=[];render();}
});
canvas.addEventListener('pointermove',e=>{
  if(drag){const p=worldPoint(e),n=nodeById(drag.id); if(!n)return;
    if(Math.hypot(p.x-drag.start.x,p.y-drag.start.y)>3){drag.moved=true;if(!drag.snapped){snapshot();drag.snapped=true;}}
    n.x=drag.origin.x+p.x-drag.start.x;n.y=drag.origin.y+p.y-drag.start.y;render();
  } else if(panning){pan.x=panning.origin.x+e.clientX-panning.x;pan.y=panning.origin.y+e.clientY-panning.y;setView();}
});
canvas.addEventListener('pointerup',()=>{if(drag?.moved)save(); drag=null;panning=null;canvas.classList.remove('panning');});
canvas.addEventListener('pointercancel',()=>{drag=null;panning=null;canvas.classList.remove('panning');});
canvas.addEventListener('wheel',e=>{e.preventDefault();zoom=Math.max(.25,Math.min(2.5,zoom*(e.deltaY<0?1.1:.9)));setView();},{passive:false});
function editField(field,value){const n=nodeById(selected[0]);if(!n)return;snapshot();n[field]=value;changed();}
$('#node-title').addEventListener('change',e=>editField('title',e.target.value.trim()||'New idea'));
$('#node-notes').addEventListener('change',e=>editField('notes',e.target.value));
$('#delete-node').addEventListener('click',()=>{
  const map=activeMap(),n=nodeById(selected[0]);if(!map||!n)return;
  snapshot();const remove=new Set([n.id]);let grew=true;while(grew){grew=false;for(const x of map.nodes)if(remove.has(x.parent)&&!remove.has(x.id)){remove.add(x.id);grew=true;}}
  map.nodes=map.nodes.filter(x=>!remove.has(x.id));map.links=map.links.filter(l=>!remove.has(l.from)&&!remove.has(l.to));selected=[];changed();
});
$('#add-child').addEventListener('click',()=>addNode('child'));
$('#add-sibling').addEventListener('click',()=>addNode('sibling'));
$('#connect-nodes').addEventListener('click',()=>{
  const map=activeMap();if(selected.length!==2)return;snapshot();
  if(!map.links.some(l=>(l.from===selected[0]&&l.to===selected[1])||(l.from===selected[1]&&l.to===selected[0])))map.links.push({from:selected[0],to:selected[1]});
  selected=[];changed();toast('Nodes linked');
});
function undo(){if(!history.length)return;future.push(JSON.stringify(activeMap()));const prev=JSON.parse(history.pop());maps=maps.map(m=>m.id===activeId?prev:m);selected=[];changed();}
function redo(){if(!future.length)return;history.push(JSON.stringify(activeMap()));const next=JSON.parse(future.pop());maps=maps.map(m=>m.id===activeId?next:m);selected=[];changed();}
$('#undo').addEventListener('click',undo);$('#redo').addEventListener('click',redo);
document.addEventListener('keydown',e=>{
  if(e.target.matches('input,textarea'))return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();e.shiftKey?redo():undo();}
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='y'){e.preventDefault();redo();}
  if(e.key==='Delete'&&selected.length)$('#delete-node').click();
});
$('#fit').addEventListener('click',fitMap);$('#zoom-in').addEventListener('click',()=>{zoom=Math.min(2.5,zoom*1.15);setView();});$('#zoom-out').addEventListener('click',()=>{zoom=Math.max(.25,zoom/1.15);setView();});
$('#new-map').addEventListener('click',()=>{$('#new-map-name').value='';$('#name-dialog').showModal();$('#new-map-name').focus();});
$('#create-map').addEventListener('click',e=>{e.preventDefault();const name=$('#new-map-name').value.trim()||'Untitled map';$('#name-dialog').close();createMap(name);});
$('#export').addEventListener('click',()=>$('#export-dialog').showModal());
$('#export-json').addEventListener('click',()=>{
  const data=JSON.stringify(activeMap(),null,2);
  const dialog=document.createElement('dialog');dialog.innerHTML='<form method="dialog"><div class="dialog-head"><strong>JSON backup</strong><button class="icon-button">×</button></div><textarea readonly rows="12" style="font:11px monospace"></textarea><button type="button" class="primary" style="margin-top:10px">Copy JSON</button></form>';
  dialog.querySelector('textarea').value=data;
  dialog.querySelector('button.primary').addEventListener('click',()=>{const field=dialog.querySelector('textarea');field.select();document.execCommand('copy');toast('JSON copied to clipboard');});
  document.body.append(dialog);$('#export-dialog').close();dialog.showModal();dialog.addEventListener('close',()=>dialog.remove());
});
$('#export-png').addEventListener('click',async()=>{
  const map=activeMap();if(!map)return;
  const bounds=map.nodes.reduce((b,n)=>{const s=nodeSize(n);return {minX:Math.min(b.minX,n.x-s.w/2),minY:Math.min(b.minY,n.y-s.h/2),maxX:Math.max(b.maxX,n.x+s.w/2),maxY:Math.max(b.maxY,n.y+s.h/2)};},{minX:Infinity,minY:Infinity,maxX:-Infinity,maxY:-Infinity});
  const pad=55,w=Math.max(500,bounds.maxX-bounds.minX+pad*2),h=Math.max(320,bounds.maxY-bounds.minY+pad*2);
  const exportGroup=viewport.cloneNode(true); exportGroup.removeAttribute('transform'); const markup=exportGroup.innerHTML;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${w*2}" height="${h*2}" viewBox="${bounds.minX-pad} ${bounds.minY-pad} ${w} ${h}"><rect x="${bounds.minX-pad}" y="${bounds.minY-pad}" width="${w}" height="${h}" fill="#fafaff"/><style>.edge{fill:none;stroke:#a6a8b5;stroke-width:2}.cross-edge{fill:none;stroke:#6757d9;stroke-width:2;stroke-dasharray:5 4}.node rect{stroke:#0002;stroke-width:1.5}.node text{font:600 13px sans-serif;fill:#252535}.node .subtext{font:10px sans-serif;fill:#5c5d68}</style>${markup}</svg>`;
  const blob=new Blob([svg],{type:'image/svg+xml'}),url=URL.createObjectURL(blob),img=new Image();
  img.onload=async()=>{try{const c=document.createElement('canvas');c.width=w*2;c.height=h*2;c.getContext('2d').drawImage(img,0,0);const png=await new Promise(resolve=>c.toBlob(resolve,'image/png'));await ui.saveFile(png,(map.name||'mind-map').replace(/[^a-z0-9-_]+/gi,'-')+'.png');toast('PNG exported');}catch(error){toast('Export failed: '+error.message);}finally{URL.revokeObjectURL(url);}};
  img.onerror=()=>{URL.revokeObjectURL(url);toast('Could not render PNG');};img.src=url;$('#export-dialog').close();
});
window.addEventListener('resize',setView);

try {
  const connection=await connect();
  maps=await storage.get('mindmap-builder-v1',[]);
  if(!Array.isArray(maps))maps=[];
  if(!maps.length)createMap();
  else {activeId=maps[0].id;fitMap();render();}
  if(bar?.set)bar.set({title:'Mind Map Builder',actions:[{id:'new-map',icon:'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z',label:'New map',onPress:()=>$('#new-map').click()},{id:'fit',icon:'M3 3h7v2H5v5H3V3zm13 0h5v7h-2V5h-3V3zM3 14h2v5h5v2H3v-7zm16 0h2v7h-7v-2h5v-5z',label:'Fit map',onPress:fitMap}]});
} catch(error) {
  $('#hint').textContent='Could not connect to Notes: '+(error.message||'unknown error');
  createMap();
}
