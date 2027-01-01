"use strict";
const {Plugin,getAllEditor,getActiveEditor,fetchSyncPost,showMessage,openTab}=require("siyuan");
const selector='[data-type="NodeParagraph"],[data-type="NodeHeading"]';
const esc=s=>String(s).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const body=b=>b?.querySelector(":scope > [contenteditable]");
const fail=s=>{throw Error(s)};
const button=(id,text,primary=false)=>'<button type="button" data-act="'+id+'" class="'+(primary?'accent':'')+'">'+text+'</button>';
function parseBlock(html){const x=document.createElement("template");x.innerHTML=html;return x.content.firstElementChild}
function signature(el){
 const copy=el.cloneNode(true);
 // Ignore only transient controls created by SiYuan's image renderer.
 for(const img of copy.querySelectorAll('[data-type="img"]')){
  img.querySelectorAll(".protyle-action,.protyle-action__drag").forEach(n=>n.remove());
  for(const wrap of img.querySelectorAll(".protyle-image-container")){
   wrap.classList.remove("protyle-image-container","protyle-image-container--compact");
   if(!wrap.className)wrap.removeAttribute("class");
  }
  img.querySelector(".protyle-action__title")?.style.removeProperty("--protyle-image-font-size");
 }
 copy.querySelectorAll("wbr,.protyle-attr,.protyle-action__table").forEach(e=>e.remove());
 for(const n of [copy,...copy.querySelectorAll("*")]){
  for(const a of ["data-resize-top","data-resize-bottom","updated","data-node-index","spellcheck","contenteditable","draggable"])n.removeAttribute(a);
  if(n.getAttribute("style")==="")n.removeAttribute("style");n.removeAttribute("data-table-cell-corner");n.removeAttribute("data-table-corners");
  if(n.hasAttribute("data-sy-table-cell-rich")){
   const payload=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(n.dataset.syTableCellRich.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0))));
   n.textContent=JSON.stringify(payload);n.removeAttribute("data-sy-table-cell-rich");
  }
  if(n.classList.contains("protyle-wysiwyg--select"))n.classList.remove("protyle-wysiwyg--select");
 }
 for(const node of [copy,...copy.querySelectorAll("*")]){const attrs=[...node.attributes].sort((a,b)=>a.name.localeCompare(b.name));for(const a of attrs){node.removeAttributeNode(a);node.setAttributeNode(a)}}return copy.outerHTML.replaceAll("\u200b","");
}
function splitHTML(html){const t=document.createElement("template");t.innerHTML=html;return Array.from(t.content.children)}
function equalBody(a,b){return !!a&&!!b&&a.doc===b.doc&&JSON.stringify(splitHTML(a.html).map(signature))===JSON.stringify(splitHTML(b.html).map(signature))}
// Diff by code point and retain separate edits in the same sentence.
function segments(old,now){
 const a=Array.from(old),b=Array.from(now);let l=0,r=0;
 while(l<Math.min(a.length,b.length)&&a[l]===b[l])l++;
 while(l+r<Math.min(a.length,b.length)&&a.at(-1-r)===b.at(-1-r))r++;
 const x=a.slice(l,a.length-r),y=b.slice(l,b.length-r);
 let pos=a.slice(0,l).join("").length;
 if(!x.length&&!y.length)return [];
 if(!x.length||!y.length||x.length*y.length>150000)return [{pos,del:x.join(""),add:y.join("")}];
 const dp=Array.from({length:x.length+1},()=>new Uint32Array(y.length+1));
 for(let i=x.length-1;i>=0;i--)for(let j=y.length-1;j>=0;j--)dp[i][j]=x[i]===y[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
 let i=0,j=0,run;const out=[];
 while(i<x.length||j<y.length){
  if(i<x.length&&x[i]===y[j]){pos+=x[i++].length;j++;run=null;continue}
  if(!run){run={pos,del:"",add:""};out.push(run)}
  if(j===y.length||i<x.length&&dp[i+1][j]>=dp[i][j+1])run.del+=x[i++];
  else{run.add+=y[j];pos+=y[j++].length}
 }
 return out;
}
function inkText(n){
 if(!n.querySelector('[data-type~="inline-math"]'))return visibleText(n);
 const copy=n.cloneNode(true);
 for(const f of copy.querySelectorAll('[data-type~="inline-math"]'))f.replaceWith("\uFFFC");
 return visibleText(copy);
}
function visibleText(n){return n.textContent.replace(/[\u200b\r\n]/g,"")}
function spanRange(e,start,len){
 const walk=document.createTreeWalker(e,NodeFilter.SHOW_TEXT),r=document.createRange();
 let node,i=0,found=false;
 while(node=walk.nextNode()){
  for(let j=0;j<node.length;j++){
   if(/[\u200b\r\n]/.test(node.data[j]))continue;
   if(i===start){r.setStart(node,j);found=true}
   if(++i===start+len&&found){r.setEnd(node,j+1);return r}
  }
 }
}
function editor(){return getActiveEditor(false)?.protyle}
function locate(p,t){return p?.wysiwyg?.element.querySelector('[data-node-id="'+CSS.escape(t.id)+'"]')}
async function api(action,args){
 const res=await fetchSyncPost("/api/block/"+action,args);
 if(res.code!==0)fail(res.msg||"思源未完成操作");
 return res.data;
}
const {Protyle}=require("siyuan");
const idOf=n=>n.dataset.nodeId;
const ids=a=>a.map(idOf).join(",");
const mathSelector='[data-type="NodeMathBlock"],[data-type~="inline-math"]';
function formulas(n){return [...(n.matches(mathSelector)?[n]:[]),...n.querySelectorAll(mathSelector)]}
function readable(n){
 const c=n.cloneNode(true);
 for(const f of formulas(c))f.textContent="$"+(f.dataset.content||"")+"$";
 for(const e of c.querySelectorAll(".protyle-attr,.protyle-action__copy,.protyle-action__menu"))e.remove();
 return c.textContent.replaceAll("\u200b","");
}
function renderMath(w){
 const method=require("siyuan").ProtyleMethod;
 if(!w.querySelector(mathSelector))return;
 try{method.mathRender(w)}catch{}
}
function codeRange(e,start,len){
 const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT),r=new Range();
 let offset=0,n,found=false;
 while(n=walker.nextNode()){
  if(!found&&offset+n.length>=start){r.setStart(n,start-offset);found=true}
  if(found&&offset+n.length>=start+len){r.setEnd(n,start+len-offset);return r}
  offset+=n.length;
 }
}
function cssLiteral(text){
 return '"'+Array.from(text,c=>"\\"+c.codePointAt(0).toString(16)+" ").join("")+'"';
}
function normalizeCode(c){
 for(const n of collect([c],'[data-type="NodeCodeBlock"]')){
  n.querySelectorAll(".protyle-action [aria-label]").forEach(x=>x.removeAttribute("aria-label"));
  const hl=n.querySelector(".hljs"),editor=hl?.querySelector("[contenteditable=true]");
  if(!editor)continue;
  const source=editor.textContent;
  editor.textContent=source;editor.setAttribute("style","flex: 1");
  hl.removeAttribute("style");hl.removeAttribute("data-render");
  hl.replaceChildren(document.createElement("div"),editor);
 }
}
function clean(n){
 const c=n.cloneNode(true);normalizeCode(c);
 for(const f of formulas(c)){
  if(f.matches("span[data-type~=inline-math]")&&f.nextSibling?.nodeType===3&&!f.nextSibling.nextSibling&&/^[\u200b]*\n$/.test(f.nextSibling.data))f.nextSibling.remove();
  f.removeAttribute("data-render");f.removeAttribute("data-rendering");f.replaceChildren();
  if(f.dataset.type==="NodeMathBlock")f.innerHTML='<div spin="1"></div><div class="protyle-attr" contenteditable="false">​</div>';
 }
 c.querySelectorAll("wbr,.protyle-action__table").forEach(x=>x.remove());
 for(const cell of c.querySelectorAll("td,th")){
  const w=cell.querySelector(".table__cell-editor .protyle-wysiwyg");
  if(w){
   if(cell.hasAttribute("data-sy-table-cell-rich")){
    const wrap=document.createElement("div");wrap.className="table__cell-rich";wrap.contentEditable="false";
    wrap.innerHTML=w.innerHTML;wrap.querySelectorAll("[data-node-id]").forEach(b=>{b.removeAttribute("data-node-id");b.dataset.tableCellNode=""});
    cell.replaceChildren(wrap);
   }else{
    cell.innerHTML=cell.dataset.syTableCellInline??body(w.firstElementChild)?.innerHTML??"";
    cell.removeAttribute("contenteditable");
   }
  }
  cell.removeAttribute("data-sy-table-cell-inline");
 }
 for(const e of [c,...c.querySelectorAll("*")]){
  for(const k of ["data-resize-top","data-resize-bottom","data-editing","data-node-index","data-table-cell-corner","data-table-corners"])e.removeAttribute(k);
  e.classList.remove("protyle-wysiwyg--select","protyle-wysiwyg--hl","table__cell--select");
  if(!e.className&&e.getAttribute("class")==="")e.removeAttribute("class");
  if(e.getAttribute("style")==="")e.removeAttribute("style");
 }
 return c;
}
const html=a=>a.map(n=>n.outerHTML).join("");
const same=(a,b)=>JSON.stringify(a.map(signature))===JSON.stringify(b.map(signature));
const summary=a=>a.map(n=>readable(n)).join(" ↵ ");
function tableGrid(table){
 return Array.from(table.rows,r=>Array.from(r.cells,c=>visibleText(c.querySelector(".table__cell-editor .protyle-wysiwyg")||c)));
}
function fallbackPairs(old,now,a,b,i,j,map){
 const h=i-a,w=j-b;
 if(!h||!w||h===w){
  for(let k=0;k<w;k++)map[b+k]=h?a+k:-1;
  return;
 }
 // Preserve order and prefer matching text in the same cells.
 const score=Array.from({length:h+1},()=>new Float64Array(w+1));
 const left=old.slice(a,i).map(s=>JSON.parse(s)),right=now.slice(b,j).map(s=>JSON.parse(s));
 function similarity(l,r){
  let cost=1;
  for(let k=0;k<l.length;k++)if(l[k]&&r[k]){
   if(l[k]===r[k])cost+=5;
   else{
    const chars=new Set(l[k]);
    cost+=0.1+2*Array.from(r[k]).filter(c=>chars.has(c)).length/Math.max(l[k].length,r[k].length);
   }
  }
  return cost;
 }
 for(let p=h-1;p>=0;p--)for(let q=w-1;q>=0;q--)
  score[p][q]=Math.max(score[p+1][q],score[p][q+1],score[p+1][q+1]+similarity(left[p],right[q]));
 let p=0,q=0;
 while(q<w){
  if(p===h||score[p][q]===score[p][q+1]&&score[p][q]!==score[p+1][q+1]+similarity(left[p],right[q]))map[b+q++]=-1;
  else if(score[p][q]===score[p+1][q+1]+similarity(left[p],right[q]))map[b+q++]=a+p++;
  else p++;
 }
}
function followLines(old,now,previous,saved){
 if(old.length===now.length)return now.map((_,i)=>i);
 if(previous&&saved?.length===previous.length){
  const link=alignLines(previous,now);
  const result=link.map(k=>k===null?null:k<0?-1:saved[k]);
  if(result.every(k=>Number.isInteger(k)&&k>=-1&&k<old.length)&&result.filter(k=>k>=0).length===Math.min(old.length,now.length))return result;
 }
 if(!previous&&saved?.length===now.length&&saved.every(k=>Number.isInteger(k)&&k>=-1&&k<old.length))return saved;
 return alignLines(old,now);
}

function alignLines(old,now){
 const map=now.map(()=>null);
 if(old.length===now.length)return now.map((_,i)=>i);
 let a=0,b=0,m=old.length,n=now.length;
 while(a<m&&b<n&&old[a]===now[b])map[b++]=a++;
 while(a<m&&b<n&&old[m-1]===now[n-1])map[--n]=--m;
 if(a===m){for(;b<n;b++)map[b]=-1;return map}
 if(b===n||(m-a)*(n-b)>250000)return map;
 const dp=Array.from({length:m-a+1},()=>new Uint32Array(n-b+1));
 const x=a,y=b;
 for(let i=m-1;i>=x;i--)for(let j=n-1;j>=y;j--)dp[i-x][j-y]=old[i]===now[j]?1+dp[i-x+1][j-y+1]:Math.max(dp[i-x+1][j-y],dp[i-x][j-y+1]);
 const gap=(i,j)=>{
  fallbackPairs(old,now,a,b,i,j,map);
  a=i+1;b=j+1;
 };
 let i=x,j=y;
 while(i<m&&j<n){
  if(old[i]===now[j]){gap(i,j);map[j++]=i++}
  else if(dp[i-x+1][j-y]>=dp[i-x][j-y+1])i++;
  else j++;
 }
 gap(m,n);return map;
}
const width=g=>g.reduce((w,r)=>Math.max(w,r.length),0);
function tableMarks(old,table,key,pending,state){
 const now=tableGrid(table),w=width(old),v=width(now);
 const rows=g=>g.map(r=>JSON.stringify(w===v?r:r.filter(Boolean)));
 const cols=g=>Array.from({length:width(g)},(_,j)=>JSON.stringify(g.map(r=>r[j]).filter(Boolean)));
 const lines=rows(now),columns=w===v?null:cols(now);
 const ri=followLines(rows(old),lines,state.lines,state.ri);
 const ci=w===v?Array.from({length:w},(_,i)=>i):followLines(cols(old),columns,state.columns,state.ci);
 Object.assign(state,{lines,columns,ri,ci});
 if(!pending)return;
 for(const [i,r] of now.entries())for(const [j,text] of r.entries()){
  const a=ri[i],b=ci[j];
  if(a===null||b===null)continue;
  const base=a<0||b<0?"":old[a]?.[b];
  if(base!==undefined&&base!==text)pending.set(key+"/"+i+"/"+j,{base});
 }
}


function titleOf(n){
 if(n?.dataset.type==="NodeList")return ({o:"有序列表",u:"无序列表",t:"任务列表"})[n.dataset.subtype]||"列表";
 return ({NodeTable:"表格",NodeBlockquote:"引述块",NodeCallout:"提示块",NodeSuperBlock:"超级块",NodeMathBlock:"数学公式块",NodeCodeBlock:"代码块",NodeHeading:"标题"})[n?.dataset.type]||"段落";
}
function cardText(nodes){
 return nodes.map(n=>{
  if(n.dataset.type==="NodeSuperBlock")return cardText([...n.children].filter(idOf));
  if(n.dataset.type==="NodeCodeBlock")return (n.querySelector(".protyle-action__language")?.textContent||"")+"\n"+(n.querySelector(".hljs [contenteditable=true]")?.textContent||"");
  if(formulas(n).length)return readable(n);
  if(n.dataset.type==="NodeList")return [...n.querySelectorAll(":scope > .li")].map((li,i)=>{
   const t=li.cloneNode(true);t.querySelector(":scope > .protyle-action")?.remove();
   return (n.dataset.subtype==="o"?(li.dataset.marker||i+1+"."):n.dataset.subtype==="t"?(li.dataset.task?.trim()?"☑":"☐"):"•")+" "+visibleText(t);
  }).join("\n");
  if(n.dataset.type==="NodeCallout"){
   const title=n.querySelector(":scope > .callout-info .callout-title");
   const content=n.querySelector(":scope > .callout-content");
   return [n.dataset.subtype, title&&visibleText(title),content?cardText([...content.children].filter(idOf)):visibleText(n)].filter(Boolean).join("\n");
  }
  if(n.dataset.type==="NodeBlockquote")return Array.from(n.children).filter(idOf).map(visibleText).join("\n");
  return visibleText(n);
 }).join("\n");
}
function pieces(t){
 const a=t.a[0],b=t.b[0];
 if(t.key==="group"||!a?.matches(selector)||!b?.matches(selector))return [t];
 const plain=n=>n&&!n.childElementCount&&visibleText(n)===n.textContent;
 if(!plain(body(a))||!plain(body(b)))return [t];
 const before=visibleText(body(a)),after=visibleText(body(b)),runs=segments(before,after);
 if(!runs.length)return [t];
 let shift=0,ink=0;
 return runs.map((x,i)=>{
  const start=x.pos+shift,at=x.pos+ink;
  shift+=x.del.length-x.add.length;ink+=x.del.length;
  const end=x.pos+x.add.length;
  const context=(x.pos>10?"…":"")+esc(after.slice(Math.max(0,x.pos-10),x.pos))+
   (x.del?"<del>"+esc(x.del)+"</del>":"")+(x.add?"<ins>"+esc(x.add)+"</ins>":"")+
   esc(after.slice(end,end+10))+(end+10<after.length?"…":"");
  return {...t,block:t.key,key:t.key+"_"+start+"_"+x.pos,edit:{...x,start,at},context};
 });
}
function patchOne(t,accept){
 const n=(accept?t.a:t.b)[0].cloneNode(true),e=body(n),x=t.edit;
 const start=accept?x.start:x.pos,from=accept?x.del:x.add,to=accept?x.add:x.del;
 if(e.textContent.slice(start,start+from.length)!==from)fail("文字已变化，请重新选择修订");
 e.textContent=e.textContent.slice(0,start)+to+e.textContent.slice(start+from.length);
 return n;
}
// Weave deleted and inserted blocks around their surviving neighbours.
function blockOrder(base,after){
 const old=new Set(base.map(idOf)),live=new Set(after.map(idOf));
 if(ids(base.filter(n=>live.has(idOf(n))))!==ids(after.filter(n=>old.has(idOf(n)))))return null;
 const order=[];let i=0;
 for(const n of after){
  while(i<base.length&&!live.has(idOf(base[i])))order.push(idOf(base[i++]));
  order.push(idOf(n));
  if(old.has(idOf(n)))i++;
 }
 while(i<base.length)order.push(idOf(base[i++]));
 return order;
}
function mergeBlocks(base,after,chosen,accept){
 const old=new Map(base.map(n=>[idOf(n),n])),live=new Map(after.map(n=>[idOf(n),n]));
 const order=blockOrder(base,after);
 if(!order)fail("块顺序已变化");
 return order.map(k=>(chosen.has(k)===accept?live:old).get(k)).filter(Boolean);
}
function revisions(base,after){
 const old=new Map(base.map(n=>[idOf(n),n])),live=new Map(after.map(n=>[idOf(n),n]));
 const order=blockOrder(base,after);
 const group=[{key:"group",a:base,b:after}];
 if(!order||old.size!==base.length||live.size!==after.length)return group;
 // Keep moves between containers atomic.
 const owner=new Map();
 for(const n of base)for(const child of [n,...n.querySelectorAll("[data-node-id]")])owner.set(idOf(child),idOf(n));
 for(const n of after)for(const child of [n,...n.querySelectorAll("[data-node-id]")]){
  const from=owner.get(idOf(child));
  if(from&&from!==idOf(n))return group;
 }
 const result=[];
 for(const key of order){
  const a=old.get(key),b=live.get(key);
  if(a&&b&&same([a],[b]))continue;
  result.push({key,a:a?[a]:[],b:b?[b]:[]});
 }
 return result;
}
function groupText(t){
 const old=new Map(t.a.map(n=>[idOf(n),n]));
 const items=t.b.map(n=>{const o=old.get(idOf(n));old.delete(idOf(n));return o&&same([o],[n])?"":"<br><b>"+titleOf(n)+"</b><br>"+describe(o?[o]:[],[n])});
 for(const n of old.values())items.push("<br><b>"+titleOf(n)+"</b><br>"+describe([n],[]));
 return items.join("")||"块顺序变化";
}
const types=[
 ["行内公式",'[data-type~="inline-math"]',n=>n.dataset.content||""],
 ["行内代码",'span[data-type~="code"]',n=>visibleText(n).replaceAll("\u2060","")],
 ["公式块",'[data-type="NodeMathBlock"]',n=>n.dataset.content||""],
 ["代码块",'[data-type="NodeCodeBlock"]',n=>n.querySelector(".hljs [contenteditable=true]")?.textContent||""]
];
function collect(nodes,sel){
 return nodes.flatMap(n=>[...(n.matches(sel)?[n]:[]),...n.querySelectorAll(sel)]);
}
function sourceDiff(old,now){
 let html="",i=0;
 for(const x of segments(old,now)){
  html+=esc(now.slice(i,x.pos))+(x.del?"<del>"+esc(x.del)+"</del>":"")+(x.add?"<ins>"+esc(x.add)+"</ins>":"");i=x.pos+x.add.length;
 }
 return html+esc(now.slice(i));
}
function matchSources(old,now){
 const ids=alignLines(old.map(v=>JSON.stringify([v])),now.map(v=>JSON.stringify([v])));
 const used=new Set(ids);return {ids,removed:old.filter((_,i)=>!used.has(i))};
}
function sourceBoxes(a,b){
 let out="";
 for(const [title,sel,read] of types){
  const old=collect(a,sel).map(read),now=collect(b,sel).map(read);
  const {ids,removed}=matchSources(old,now);
  const prior=ids.map(i=>old[i]).concat(removed);
  for(let i=0;i<prior.length;i++)if(prior[i]!==now[i]){
   out+='<aside class="rd-source"><small>'+title+'</small><pre>'+sourceDiff(prior[i]||"",now[i]||"")+'</pre></aside>';
  }
 }
 return out;
}
function stylePath(el,root){
 const path=[];
 for(let n=el;n&&n!==root;n=n.parentElement)path.unshift(":nth-child("+([...n.parentElement.children].indexOf(n)+1)+")");
 return '.rd-stage[data-rd-view="'+root.dataset.rdView+'"]>'+path.join(">");
 const content=Array.from(old||"",ch=>"\\"+ch.codePointAt(0).toString(16)+" ").join("");
 return target+"{background:#d5f9e5!important;color:#08613c!important;border-bottom:1px solid #19845b}"+(content?target+'::before{content:"'+content+'";display:inline-block;max-width:100%;overflow-wrap:anywhere;background:#ffe2e8;color:#b2183f;text-decoration:line-through;padding:0 3px;margin-right:4px;font:inherit}':"");
}
function describe(a,b){
 const boxes=sourceBoxes(a,b);
 if(boxes&&[...a,...b].every(n=>n.matches('[data-type="NodeCodeBlock"],[data-type="NodeMathBlock"]')))return boxes;
 if(boxes){
  const strip=nodes=>nodes.map(n=>{const c=n.cloneNode(true);for(const [,sel] of types)c.querySelectorAll(sel).forEach(e=>e.remove());return c});
  const left=cardText(strip(a)),right=cardText(strip(b));
  return boxes+(left===right?"":sourceDiff(left,right));
 }
 let label="";
 if(a.length===1&&b.length===1&&a[0].dataset.type==="NodeTable"&&b[0].dataset.type==="NodeTable"){
  const before=tableGrid(a[0].querySelector("table")),after=tableGrid(b[0].querySelector("table"));
  const delta=(n,unit)=>n?(n>0?"新增":"删除")+Math.abs(n)+unit+" ":"";
  label=delta(after.length-before.length,"行")+delta(width(after)-width(before),"列");
  if(label&&summary(a)===summary(b))return label;
 }
 const old=cardText(a),now=cardText(b);
 if(old===now)return "格式或结构变化";
 let s="",last=0;
 for(const x of segments(old,now)){
  s+=esc(now.slice(last,x.pos))+(x.del?"<del>"+esc(x.del)+"</del>":"")+(x.add?"<ins>"+esc(x.add)+"</ins>":"");
  last=x.pos+x.add.length;
 }
 return (label?label+"<br>":"")+s+esc(now.slice(last));
}
module.exports=class DraftReview extends Plugin{
 initStore(){
  const root=window.siyuan?.config?.system?.workspaceDir||window.siyuan?.config?.system?.workspace;
  if(!root)return;
  try{
   const req=window.require||require,fs=req("fs"),path=req("path");
   if(fs?.readFileSync&&path.isAbsolute(root))this.store={fs,path,dir:path.join(root,"review-local")};
  }catch{}
 }
 fileFor(key){
  const id=key.slice("review-lite9:".length);
  if(!/^\d{14}-[a-z0-9]{7}$/.test(id))fail("文档 ID 无效");
  return this.store.path.join(this.store.dir,id+".json");
 }
 readReview(key,cached=false){
  if(this.store){
   const {fs}=this.store,file=this.fileFor(key);
   const stat=fs.statSync(file,{throwIfNoEntry:false});
   if(stat){
    const stamp=stat.mtimeMs+":"+stat.size+":"+stat.ino;
    const last=this.lockCache.get(key);
    if(cached&&last?.stamp===stamp)return last.raw;
    const raw=fs.readFileSync(file,"utf8");
    const data=JSON.parse(raw);
    if(!Array.isArray(data?.notes)||!Array.isArray(data?.done))fail("审阅文件损坏，已停止写入");
    if(cached)this.lockCache.set(key,{raw,stamp,pending:!!data.draft});
    return raw;
   }
  }
  const raw=localStorage.getItem(key);
  if(!cached&&this.store&&raw)this.migrate=true;
  return raw;
 }
 writeReview(raw){
  if(!this.store){localStorage.setItem(this.key,raw);return}
  const {fs,dir}=this.store,file=this.fileFor(this.key),tmp=file+"."+crypto.randomUUID()+".tmp";
  fs.mkdirSync(dir,{recursive:true});
  try{
   const fd=fs.openSync(tmp,"wx",0o600);
   try{fs.writeFileSync(fd,raw);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
   if(this.readReview(this.key)!==this.raw)fail("其他窗口已更新草稿，请重新打开");
   fs.renameSync(tmp,file);
  }catch(e){
   try{fs.unlinkSync(tmp)}catch{}
   fail("未保存审阅记录："+e.message);
  }
  this.lockCache.delete(this.key);
  try{localStorage.setItem(this.key,raw)}catch{try{localStorage.removeItem(this.key)}catch{}}
 }
 state(){
  const {checkpoint,savedAt,...rest}=this.model;
  return JSON.stringify(rest);
 }
 commitRecord(discard=false){
  const current=this.readReview(this.key);
  if(current!==this.raw)fail("其他窗口已更新草稿，请重新打开");
  const data=JSON.parse(discard?this.baseline:this.state());
  data.savedAt=discard?this.model.savedAt:Date.now();
  const raw=JSON.stringify(data);
  this.writeReview(raw);
  this.raw=raw;this.model=data;this.baseline=this.state();this.dirty=false;
  this.syncLocks();
 }
 recover(){
  if(!this.model.checkpoint)return true;
  const message="检测到上次未保存的修订记录";
  const detail="恢复修订可继续编辑。放弃修改会回到上次保存的审阅状态。取消会保留临时草稿。";
  let answer;
  try{
   const remote=require("@electron/remote");
   if(remote?.dialog)answer=remote.dialog.showMessageBoxSync(remote.getCurrentWindow(),{type:"question",title:"审阅与修订",message,detail,buttons:["恢复修订","放弃修改","取消"],defaultId:0,cancelId:2,noLink:true});
  }catch{}
  if(answer==null)answer=window.confirm(message+"，是否恢复？")?0:window.confirm("确定放弃修改？取消将保留临时草稿。")?1:2;
  if(answer===1)this.commitRecord(true);
  return answer===0||answer===1;
 }
 ask(closing=false){
  const message="是否保存修订记录？";
  const detail=(closing?"稍后处理会保留临时草稿，下次打开时再选择。":"")+"保存后可继续审阅，不会接受修订。选择不保存将放弃上次保存以来的草稿和批注变化。";
  try{
   const remote=require("@electron/remote");
   if(remote?.dialog)return remote.dialog.showMessageBoxSync(remote.getCurrentWindow(),{type:"question",title:"审阅与修订",message,detail,buttons:["保存","不保存",closing?"稍后处理":"取消"],defaultId:0,cancelId:2,noLink:true});
  }catch{}
  return window.confirm(message+"\n"+detail)?0:window.confirm("确定放弃未保存的变化？取消可继续编辑。")?1:2;
 }
 confirmLeave(closing=false){
  if(!this.w)return true;
  if(this.busy||this.asking)return false;
  this.asking=true;
  try{
   this.flush();
   if(this.error)fail(this.error);
   if(!this.dirty)return true;
   const answer=this.ask(closing);
   if(answer!==0&&answer!==1)return false;
   this.commitRecord(answer===1);
   if(answer===1){
    this.skipFlush=true;
    this.events?.abort();this.obs?.disconnect();
    clearTimeout(this.saveTimer);clearTimeout(this.maxTimer);
   }
   this.render();return true;
  }catch(e){showMessage("未能保存，请保留当前页面并重试 · "+e.message,6000,"error");return false}
  finally{this.asking=false}
 }
 onload(){
  this.initStore();
  this.onAppClose=()=>{
   if(!this.w||this.busy||this.asking)return;
   if(this.confirmLeave(true)||(!this.error&&this.dirty)){
    this.waitingForShow=true;
    this.leave();
    this.resumeReview=()=>{
     if(document.hidden)return;
     this.waitingForShow=false;
     window.removeEventListener("focus",this.resumeReview);
     document.removeEventListener("visibilitychange",this.resumeReview);
    };
    window.addEventListener("focus",this.resumeReview);
    document.addEventListener("visibilitychange",this.resumeReview);
   }
  };
  try{
   this.closeIPC=require("electron").ipcRenderer;
   this.closeIPC.prependListener("siyuan-save-close",this.onAppClose);
  }catch{}
  this.beforeExit=e=>{
   if(!this.confirmLeave()){e.preventDefault();e.returnValue=false}
   else if(this.skipFlush)this.leave();
  };
  window.addEventListener("beforeunload",this.beforeExit,true);
  this.onDockClick=e=>{
   if(!this.w||!this.active())return;
   const el=e.target.closest?.('[data-type="min"],[data-type$="DraftPanel"]');
   if(!el||!(el.closest(".dock")||el.parentElement?.nextElementSibling===this.panel))return;
   if(!this.confirmLeave()){e.preventDefault();e.stopImmediatePropagation()}
   else if(this.skipFlush)this.leave();
  };
  window.addEventListener("click",this.onDockClick,true);
  this.changes=[];this.ink=new Map();
  this.locks=new Map();this.lockCache=new Map();
  this.updateLocks=()=>this.syncLocks();
  this.lockTimer=setInterval(this.updateLocks,350);
  this.eventBus.on("loaded-protyle-static",this.updateLocks);
  this.eventBus.on("switch-protyle",this.updateLocks);
  window.addEventListener("storage",this.updateLocks);this.removedRows=new Map();
  this.addIcons('<symbol id="iconRD9" viewBox="0 0 32 32"><path d="M5 3h17v8M5 3v26h21V18M12 22l2-6L25 5l4 4-11 11z" fill="none" stroke="currentColor" stroke-width="2.5"/></symbol>');
  this.addDock({type:"DraftPanel",config:{position:"RightTop",size:{width:320,height:0},icon:"iconRD9",title:"审阅与修订"},init:d=>this.mount(d.element),destroy:()=>this.stop()});
 }
 syncLocks(release=false){
  const wanted=new Map();
  if(!release){
   for(const ed of getAllEditor()){
    const p=ed?.protyle||ed,el=p?.wysiwyg?.element,id=p?.block?.rootID;
    if(!id||!el?.isConnected||p.lite)continue;
    const key="review-lite9:"+id;
    let pending=false;
    try{
     const raw=this.readReview(key,true);
     if(raw!==this.lockCache.get(key)?.raw)this.lockCache.set(key,{raw,pending:Boolean(raw&&JSON.parse(raw)?.draft)});
     pending=this.lockCache.get(key)?.pending;
    }catch{}
    if(pending||el===this.original)wanted.set(el,!!pending&&el!==this.original);
   }
   if(this.original?.isConnected)wanted.set(this.original,false);
  }
  for(const [el,state] of this.locks)if(!wanted.has(el)){
   el.inert=state.original;state.bar.remove();this.locks.delete(el);
  }
  for(const [el,notice] of wanted){
   if(!this.locks.has(el)){
    const bar=document.createElement("div");bar.className="rd-lock";
    bar.textContent="原文只读 · 请打开「审阅与修订」接受或拒绝剩余修订";
    this.locks.set(el,{original:el.inert,bar});
   }
   const {bar}=this.locks.get(el);
   if(!el.inert)el.inert=true;
   if(notice&&!bar.isConnected)el.before(bar);
   if(!notice&&bar.isConnected)bar.remove();
  }
 }

 onunload(){
  if(this.resumeReview){
   window.removeEventListener("focus",this.resumeReview);
   document.removeEventListener("visibilitychange",this.resumeReview);
  }
  this.closeIPC?.removeListener?.("siyuan-save-close",this.onAppClose);
  window.removeEventListener("beforeunload",this.beforeExit,true);
  window.removeEventListener("click",this.onDockClick,true);
  clearInterval(this.lockTimer);
  this.eventBus.off("loaded-protyle-static",this.updateLocks);
  this.eventBus.off("switch-protyle",this.updateLocks);
  window.removeEventListener("storage",this.updateLocks);
  this.stop();this.syncLocks(true);
 }
 stop(){clearInterval(this.timer);if(this.w&&!this.busy)this.confirmLeave();this.leave();this.panel=null}
 mount(root){
  this.stop();
  root.innerHTML='<div class="fn__flex-1 fn__flex-column" style="min-height:0;height:100%;overflow:hidden"><div class="block__icons"><div class="block__logo">审阅与修订 · 1.0</div><span class="fn__flex-1"></span><span class="block__icon" data-type="min"><svg><use xlink:href="#iconMin"></use></svg></span></div><div class="rd-panel"></div></div>';
  this.panel=root.querySelector(".rd-panel");
  this.panel.onmousedown=e=>{if(e.target.closest("button"))e.preventDefault()};
  this.panel.onclick=e=>{const b=e.target.closest("button");const k=e.target.closest("article")?.dataset.key;if(b)this.act(b.dataset.act,k);else if(k)this.act("loc",k)};
  this.timer=setInterval(()=>this.tick(),300);this.tick();
 }
 async saveHistory(id){
  const result=await fetchSyncPost("/api/history/createDocHistory",{id});
  if(result?.code!==0)fail(result?.msg||"思源未确认存档");
 }
 leave(){
  const edited=this.editedDoc;
  this.editedDoc=null;
  if(edited)this.saveHistory(edited).catch(e=>showMessage("改稿已写入，但关闭时存档失败："+e.message,6000,"error"));
  this.positions={};this.last="";this.current=null;this.composing=this.pointer=false;this.changes=[];this.error="";
  this.seq=(this.seq||0)+1;this.loading=false;
  if(this.w&&!this.busy&&!this.skipFlush)this.flush();
  this.skipFlush=false;this.dirty=false;this.baseline=null;
  this.releaseTitle();
  this.original=null;this.syncLocks();this.obs?.disconnect();this.events?.abort();clearTimeout(this.saveTimer);clearTimeout(this.maxTimer);this.maxTimer=null;
  this.clearInk();CSS.highlights?.delete("rd9-native");
  this.lite?.destroy();this.host?.remove();
  this.host=this.w=this.lite=this.source=this.model=null;this.history=false;this.preview=false;
 }
 async tick(){
  if(this.busy||this.waitingForShow)return;
  const p=editor(),id=p?.block?.rootID;
  if(this.w&&(p!==this.source||id!==this.doc||!this.active()||!p?.wysiwyg?.element?.isConnected)){
   if(this.returning)return;
   if(!this.confirmLeave()){
    this.returning=true;
    try{
     if(!this.active())document.querySelector('.dock [data-type$="DraftPanel"]')?.click();
     if(id!==this.doc||!this.source.wysiwyg.element.isConnected)await openTab({app:this.app,doc:{id:this.doc}});
    }finally{setTimeout(()=>{this.returning=false},600)}
    return;
   }
   this.leave();
  }
  const old=document.getElementById("sr-local");
  if(old?.offsetWidth&&old.offsetHeight&&old.checkVisibility({visibilityProperty:true})&&this.active()){
   if(this.source)this.leave();this.panel.textContent="请先收起旧版审阅与修订面板，再使用草稿。";return;
  }
  if(!this.active()||!id||p.lite||!p.wysiwyg?.element?.isConnected){
   if(this.source)this.leave();
   if(this.panel)this.panel.textContent="请打开一篇文档";return;
  }
  if(this.source===p&&this.doc===id){if(this.w)this.syncTitle();return}
  this.leave();this.source=p;this.doc=id;const seq=this.seq;
  this.panel.textContent="正在准备草稿…";
  try{
   const current=await this.readDoc();if(seq!==this.seq)return;
   this.key="review-lite9:"+id;
   this.migrate=false;this.raw=this.readReview(this.key);
   let saved=JSON.parse(this.raw);this.hideInk=false;
   this.original=p.wysiwyg.element;this.syncLocks();
   this.model=saved||{notes:[],done:[],base:"",draft:"",links:{}};
   this.baseline=this.model.checkpoint||this.state();
   this.dirty=!!this.model.checkpoint;
   if(this.dirty){
    if(!this.recover()){
     this.original=null;this.syncLocks();
     this.panel.innerHTML='<p>临时草稿已保留</p>'+button("retryRecovery","重新选择");
     return;
    }
    saved=this.model;
   }
   const base=saved?.base?splitHTML(saved.base):current;
   this.conflict=!same(base,current);
   this.base=base;
   this.host=document.createElement("div");this.host.className="rd-stage";this.host.dataset.rdView=crypto.randomUUID();
   const content=p.wysiwyg.element.closest(".protyle-content");
   content.parentElement.append(this.host);
   this.create(saved?.draft||html(base));
  }catch(e){if(seq===this.seq){this.leave();this.source=p;this.panel.textContent="无法打开草稿 · "+e.message}}
 }
 async readDoc(){
  const a=splitHTML((await api("getBlockDOM",{id:this.doc})).dom).map(clean);
  const children=await api("getChildBlocks",{id:this.doc});
  if(!a.length||a.length!==children.length||a.some((n,i)=>idOf(n)!==children[i].id))fail("无法取得完整正文");
  return a;
 }
 releaseTitle(){
  if(this.titleLock)this.titleLock.node.inert=this.titleLock.inert;
  this.titleLock=this.readonlyTitle=null;
  this.headerResize?.disconnect();
 }
 syncTitle(){
  const content=this.original?.closest(".protyle-content");
  if(!content||!this.host||!this.w)return;
  // Leave the native navigation above the draft overlay.
  const parent=this.host.parentElement;
  const top=content.getBoundingClientRect().top-parent.getBoundingClientRect().top-parent.clientTop;
  if(top>=0&&top<parent.clientHeight)this.host.style.top=top+"px";
  const title=content.querySelector(".protyle-title__input");
  const box=title?.closest(".protyle-title");
  if(this.titleLock&&this.titleLock.node!==title){
   this.titleLock.node.inert=this.titleLock.inert;this.titleLock=null;
  }
  if(title&&!this.titleLock){this.titleLock={node:title,inert:title.inert};title.inert=true}
  if(!this.readonlyTitle){
   const head=document.createElement("div"),label=document.createElement("div");
   head.className="protyle-title rd-title";label.className="protyle-title__input";
   label.setAttribute("role","heading");label.setAttribute("aria-level","1");label.contentEditable="false";
   head.append(label);this.w.before(head);this.readonlyTitle=head;
  }
  const head=this.readonlyTitle,label=head.firstChild;
  const text=title?.textContent||this.source.block.rootTitle||"";
  if(label.textContent!==text)label.textContent=text;
  head.hidden=!text;
  const padding=getComputedStyle(this.original);
  const margin=box&&getComputedStyle(box);
  head.style.margin=margin?.margin||("16px "+padding.paddingRight+" 0 "+padding.paddingLeft);
  this.w.style.paddingLeft=padding.paddingLeft;this.w.style.paddingRight=padding.paddingRight;
  if(title){
   const css=getComputedStyle(title);
   for(const prop of ["fontFamily","fontSize","fontWeight","lineHeight","letterSpacing","color"])label.style[prop]=css[prop];
  }
 }
 bindPaste(w,on,draw){
  this.pasteSelection=null;this.fullPaste=null;
  const remember=()=>{
   const sel=getSelection();
   if(!sel.rangeCount||sel.isCollapsed)return;
   const range=sel.getRangeAt(0);
   if(!w.contains(range.commonAncestorContainer))return;
   const first=range.startContainer===w?w.children[range.startOffset]:range.startContainer;
   const line=(first?.nodeType===1?first:first?.parentElement)?.closest(selector);
   if(line&&line.parentElement===w){
    const selected=inkText(range.cloneContents()).trim(),whole=body(line);
    if(whole&&selected&&selected===inkText(whole).trim()){
     const id=this.map.get(idOf(line))||idOf(line);
     this.fullPaste={id,until:Date.now()+4000};
    }
   }
   const node=range.startContainer;
   const block=(node.nodeType===1?node:node.parentElement)?.closest("[data-node-id]");
   if(!block)return;
   this.pointer=false;
   this.pasteSelection={id:idOf(block),cell:block.closest("td,th")};
   draw();
  };
  on(w.ownerDocument.defaultView,"paste",e=>{if(w.contains(e.target))remember()});
  on(w,"beforeinput",e=>{if(e.inputType?.startsWith("insertFromPaste"))remember()});
  for(const event of ["pointerdown","keydown"])on(w,event,()=>{this.pasteSelection=null});
 }
 create(data){
  this.releaseTitle();
  this.obs?.disconnect();this.events?.abort();this.clearInk();this.lite?.destroy();
  this.host.replaceChildren();this.host.inert=false;
  this.lite=new Protyle(this.app,this.host,{lite:true,render:{title:false,breadcrumb:false,gutter:true}});
  const w=this.w=this.lite.protyle.wysiwyg.element;
  w.style.padding="16px 7% 35vh";const fragment=document.createElement("template");fragment.innerHTML=data;
  if(fragment.content.querySelector("iframe,script,object,embed,form,style,link,base,meta")||[...fragment.content.querySelectorAll("*")].some(n=>[...n.attributes].some(a=>/^on/i.test(a.name)||(/^href$|src$|:href$/i.test(a.name)&&/^javascript:/i.test(a.value.trim())))))fail("当前版本暂不支持活动嵌入内容");
  w.replaceChildren(fragment.content);
  for(const t of w.querySelectorAll('[data-type="NodeTable"] table'))if(!t.parentElement.querySelector(".table__select"))t.insertAdjacentHTML("afterend",'<div class="protyle-action__table"><div class="table__resize"></div><div class="table__select"></div></div>');
  this.map=new Map();this.callouts=new Map();this.sourceLines=[];this.tables=new Map();this.links=new Map();
  const mapped=new Map();
  for(const el of w.querySelectorAll("[data-node-id]")){
   const id=idOf(el),temp=Lute.NewNodeID();this.map.set(temp,id);mapped.set(id,temp);el.dataset.nodeId=temp;
  }
  for(const root of this.base){
   for(const n of [root,...root.querySelectorAll("[data-node-id]")]){
    const temp=mapped.get(idOf(n));if(n.matches(selector)&&body(n)&&!n.closest("td,th"))this.sourceLines.push([temp,inkText(body(n)),n===root]);if(!temp)continue;
    
    if(n.dataset.type==="NodeCallout")this.callouts.set(temp,n.querySelector(".callout-title")?.textContent||"");
    if(n.dataset.type==="NodeTable"){
     this.tables.set(temp,tableGrid(n.querySelector("table")));
     this.links.set(temp,{...this.model.links?.[idOf(n)]});
    }
   }
  }
  this.syncTitle();
  this.headerResize=new ResizeObserver(()=>this.syncTitle());
  this.headerResize.observe(this.original.closest(".protyle-content"));
  this.events=new AbortController();
  const on=(el,name,fn)=>el.addEventListener(name,fn,{capture:true,signal:this.events.signal});
  const draw=()=>{if(this.frame)return;this.frame=requestAnimationFrame(()=>{this.frame=null;if(this.w&&!this.preview)this.nativeInk(this.lite.protyle)})};
  const update=()=>{
   draw();clearTimeout(this.saveTimer);
   this.saveTimer=setTimeout(()=>this.flush(),230);
   this.maxTimer??=setTimeout(()=>this.flush(),1200);
  };
  this.bindPaste(w,on,draw);
  this.obs=new MutationObserver(update);
  this.obs.observe(w,{childList:true,characterData:true,subtree:true,attributes:true,attributeFilter:["data-content","data-sy-table-cell-rich","data-sy-table-cell-inline","data-marker","data-type","data-subtype","data-task","data-node-id"]});
  const finish=()=>{if(this.maxTimer!=null||this.obs.takeRecords().length)this.flush()};
  on(window,"pagehide",finish);
  on(window,"blur",e=>{if(e.target===window)finish()});
  on(document,"visibilitychange",()=>{if(document.hidden)finish()});
  on(document,"selectionchange",draw);on(this.host,"scroll",draw);on(window,"resize",draw);
  on(w,"input",e=>{
   if(e.isComposing||this.busy||this.preview)return;
   if(this.maxTimer==null)this.flush();
   else update();
  });
  on(w,"beforeinput",()=>{this.pointer=false;CSS.highlights?.delete("rd9-target")});on(w,"compositionstart",()=>this.composing=true);on(w,"compositionend",()=>{this.composing=false;update()});
  renderMath(w);try{require("siyuan").ProtyleMethod.highlightRender(w)}catch{}
  on(w,"pointerdown",e=>{this.hit(e);this.pointer=true});
  for(const event of ["pointerup","pointercancel","blur"])on(window,event,()=>{this.pointer=false;draw()});
  this.flush();draw();
 }
 snapshot(){
  return Array.from(this.w.children,n=>{
   const c=clean(n);
   for(const el of [c,...c.querySelectorAll("[data-node-id]")])if(this.map.has(idOf(el)))el.dataset.nodeId=this.map.get(idOf(el));
   return c;
  });
 }
 flush(){
  clearTimeout(this.saveTimer);clearTimeout(this.maxTimer);this.maxTimer=null;
  if(!this.w||this.busy||this.preview)return;
  try{
   const after=this.snapshot();if(!after.length||after.some(n=>!idOf(n)))fail("草稿结构不完整");
   this.after=after;
   const blocks=revisions(this.base,after);
   const full=new Set(this.model.wholePastes||[]);
   if(this.fullPaste&&Date.now()<this.fullPaste.until)full.add(this.fullPaste.id);
   const keep=blocks.filter(t=>full.has(t.key)&&t.a.length&&t.b.length&&readable(t.a[0])!==readable(t.b[0])).map(t=>t.key);
   if(keep.length)this.model.wholePastes=keep;else delete this.model.wholePastes;
   if(keep.includes(this.fullPaste?.id))this.fullPaste=null;
   this.changes=blocks.flatMap(t=>keep.includes(t.key)?[{...t,context:"<del>"+esc(readable(t.a[0]))+"</del><ins>"+esc(readable(t.b[0]))+"</ins>"}]:pieces(t));
   this.persist();this.error="";
  }catch(e){this.error=e.message}
  try{this.nativeInk(this.lite.protyle);
  }catch(e){this.error=e.message}
  this.render();
 }
 persist(){
  if(this.readReview(this.key)!==this.raw)fail("草稿在其他窗口已更新，请重新打开");
  const m=this.model;
  m.base=this.changes.length?html(this.base):"";m.draft=this.changes.length?html(this.after):"";
  m.links={};
  if(this.changes.length)for(const [key,grid] of this.tables){
   const table=locate(this.lite.protyle,{id:key})?.querySelector("table"),state=this.links.get(key);
   if(!table)continue;
   tableMarks(grid,table,key,null,state);
   if(state.ri.length!==grid.length||state.ci.length!==width(grid))m.links[this.map.get(key)]={ri:state.ri,ci:state.ci};
  }
  this.dirty=this.state()!==this.baseline;
  if(this.dirty)m.checkpoint=this.baseline;
  else delete m.checkpoint;
  const raw=JSON.stringify(m);
  if(raw!==this.raw||this.migrate){this.writeReview(raw);this.raw=raw;this.migrate=false;this.syncLocks()}
 }
 target(t){
  const id=t.block||t.key;
  if(!t.b.length&&id!=="group"){
   const live=new Map([...this.w.children].map(n=>[this.map.get(idOf(n))||idOf(n),n]));
   const next=this.base.slice(this.base.indexOf(t.a[0])+1).find(n=>live.has(idOf(n)));
   return next?live.get(idOf(next)):this.w.lastElementChild;
  }
  const n=id==="group"?t.b[0]||t.a[0]:null;
  return [...this.w.children].find(b=>(this.map.get(idOf(b))||idOf(b))===(n?idOf(n):id))||(n?this.w.firstElementChild:null);
 }
 markRange(t,n){
  if(!t.edit||!n)return;
  const e=body(n),view=this.ink.get(e)?.view,x=t.edit;
  return view?spanRange(view,x.at,x.del.length+x.add.length):x.add&&spanRange(e,x.pos,x.add.length);
 }
 reveal(n,range){
  const host=this.inkHost||this.w.closest(".protyle-content");if(!host)return;
  const bounds=host.getBoundingClientRect(),r=(range||n).getBoundingClientRect();
  if(r.top<bounds.top+12||r.bottom>bounds.bottom-12)
   host.scrollTop+=r.top-bounds.top-Math.max(12,(bounds.height-r.height)/2);
  CSS.highlights?.delete("rd9-target");
  this.focusBox?.remove();this.focusBox=null;
  if(!range){
   const box=document.createElement("aside");box.className="rd-focus-box";
   box.style.cssText="left:"+(r.left-bounds.left+host.scrollLeft)+"px;top:"+(r.top-bounds.top+host.scrollTop)+"px;width:"+r.width+"px;height:"+r.height+"px";
   host.append(box);this.focusBox=box;
  }
 }
 focusChange(t,scroll=true){
  if(!t)return;
  this.foldEdits=false;this.history=false;this.current=t.key;
  this.render();
  const card=this.panel.querySelector('article[data-key="'+CSS.escape(t.key)+'"]');
  if(card){
   const list=card.parentElement,r=card.getBoundingClientRect(),p=list.getBoundingClientRect();
   if(r.bottom>p.bottom||r.top<p.top)list.scrollTop+=r.top-p.top-Math.max(0,(p.height-r.height)/2);
  }
  if(!scroll)return;
  if(this.preview||this.hideInk){
   this.preview=this.hideInk=this.host.hidden=false;
   this.nativeInk(this.lite.protyle);this.render();
  }
  const n=this.target(t);if(!n)return;
  const r=this.markRange(t,n);this.reveal(n,r);
  if(r){

   if(CSS.highlights)CSS.highlights.set("rd9-target",new Highlight(r));
  }
 }
 hit(e){
  this.focusBox?.remove();this.focusBox=null;
  CSS.highlights?.delete("rd9-target");
  let n=e.target;while(n&&n.parentElement!==this.w)n=n.parentElement;
  if(!n)return;
  for(const t of this.changes){
   if(!t.b.length)continue;
   if(this.target(t)!==n&&t.key!=="group")continue;
   if(t.edit){
    const r=this.markRange(t,n);
    if(!r||![...r.getClientRects()].some(b=>e.clientX>=b.left-1&&e.clientX<=b.right+1&&e.clientY>=b.top-3&&e.clientY<=b.bottom+3))continue;
   }else if(t.key==="group"&&!t.b.some(b=>idOf(b)===(this.map.get(idOf(n))||idOf(n))))continue;
   this.focusChange(t,false);break;
  }
 }
 render(){
  if(!this.panel)return;
  const {notes,done}=this.model,c=this.changes||[];
  const card=(key,text,actions)=>'<article class="'+(key===this.current?'rd-current':'')+'" data-key="'+esc(key)+'">'+text+'<div>'+button("loc","定位")+actions+'</div></article>';
  const fold=(key,title,count,closed)=>'<button class="rd-fold" data-act="'+key+'" aria-expanded="'+!closed+'">'+(closed?"▸":"▾")+'　'+title+' · '+count+'</button>';
  const status=this.dirty?"● 有未保存的修改":this.model.savedAt?"已保存 "+new Date(this.model.savedAt).toTimeString().slice(0,5):"无未保存的修改";
  const out='<div style="display:flex;align-items:center;gap:8px"><span role="status" class="'+(this.dirty?"rd-unsaved":"")+'" style="flex:1;font-size:12px">'+status+'</span>'+button("save","保存")+'</div><div>'+button("marks","修订",!this.hideInk&&!this.preview)+button("clean","改后",this.hideInk&&!this.preview)+button("original","原文",this.preview)+'</div><p>'+(!this.store?'仅客户端缓存 · ':'')+(this.error?esc(this.error):this.conflict?"原文已变化，暂停写入。请先核对原文和草稿。":c.length?"原文已锁定 · 处理完修订后解除":"本机草稿 · 接受后写入原文")+'</p><div>'+button("note","＋ 批注")+button("refresh","刷新原文")+'</div><div>'+button("pending","待处理 "+(c.length+notes.length),!this.history)+button("history","已处理 "+done.length,this.history)+'</div>'+
  (this.history?(done.length?button("clear","清空本文档已处理记录")+'<main class="rd-records">'+done.map(x=>'<article>'+esc(x.label)+'<p>'+esc(x.text)+'</p></article>').join("")+"</main>":"暂无已处理记录"):
  fold("foldEdits","修订",c.length,this.foldEdits)+(this.foldEdits?"":(c.length?'<div class="rd-nav">'+button("prev","↑ 上一处")+'<span>'+(c.findIndex(t=>t.key===this.current)+1||"–")+' / '+c.length+'</span>'+button("next","下一处 ↓")+'</div>':'<h4>暂无修订</h4>')+(c.length?'<div>'+button("acceptAll","全部接受",true)+button("rejectAll","全部拒绝")+'</div>':"")+
  (c.length?'<main class="rd-records rd-edits">'+c.map(t=>card(t.key,"<strong>"+(t.key==="group"?"跨段结构及关联修订":(t.b.length?"":"删除 · ")+titleOf(t.b[0]||t.a[0]))+"</strong><section>"+(t.key==="group"?groupText(t):t.context||describe(t.a,t.b))+"</section>",button("accept","接受",true)+button("reject","拒绝"))).join("")+
  "</main>":""))+fold("foldNotes","批注",notes.length,this.foldNotes)+(this.foldNotes?"":notes.length?'<main class="rd-records rd-notes">'+notes.map(n=>card(n.key,esc(n.quote)+"<p>"+esc(n.text)+"</p>",button("resolve","解决"))).join("")+"</main>":"<p>暂无批注</p>"));
  if(out!==this.last||!this.panel.querySelector("button")){this.positions??={};
   for(const el of this.panel.querySelectorAll("main"))this.positions[el.className]=el.scrollTop;
   this.last=out;this.panel.innerHTML=out;
   for(const el of this.panel.querySelectorAll("main"))el.scrollTop=this.positions[el.className]||0;}
 }
 async act(action,key){
  if(action==="retryRecovery"&&!this.w){this.leave();this.tick();return}
  if(this.busy||!this.w)return;
  if(action==="foldEdits"||action==="foldNotes"){this[action]=!this[action];this.render();return}
  const m=this.model;
  try{
   this.flush();
   if(this.error)fail(this.error);
   if(action==="save"){this.commitRecord();return}
   if(action==="refresh"){
    if(this.changes.length){showMessage("请先处理待处理修订，刷新不会覆盖草稿");return}
    this.busy=true;this.host.inert=true;
    const current=await this.readDoc();
    if(this.model!==m||editor()!==this.source||this.source.block.rootID!==this.doc||this.readReview(this.key)!==this.raw)fail("文档或草稿已切换，请重新打开");
    this.busy=false;this.base=current;this.preview=false;this.host.hidden=false;this.conflict=false;
    this.create(html(current));if(!this.error)showMessage("已读取最新保存的原文");return;
   }
   if(["marks","clean","original"].includes(action)){
    this.preview=action==="original";this.hideInk=action==="clean";
    this.host.hidden=this.preview;
    if(this.preview)this.clearInk();
    if(!this.preview)this.nativeInk(this.lite.protyle);
   }else if(action==="history"||action==="pending")this.history=action==="history";
   else if(action==="clear"){if(window.confirm("清空本文档的已处理记录？"))m.done=[]}
   else if(action==="note"){
    const s=getSelection(),n=s.focusNode?.parentElement?.closest("[data-node-id]");
    if(!n||!this.w.contains(n))fail("请在草稿中选择文字或放置光标");
    const anchor=n.closest("[data-type=NodeTable]")||n;const quote=s.toString()||visibleText(n).slice(0,60),id=this.map.get(idOf(anchor))||idOf(anchor);
    const dlg=document.createElement("dialog");dlg.className="rd-dialog";
    dlg.innerHTML='<form method="dialog"><h3>添加批注</h3><textarea autofocus required rows="4"></textarea><div><button formnovalidate value="cancel">取消</button><button value="ok">保存批注</button></div></form>';
    document.body.append(dlg);dlg.showModal();await new Promise(r=>dlg.onclose=r);
    const text=dlg.querySelector("textarea").value.trim();dlg.remove();
    if(m!==this.model||!text||dlg.returnValue!=="ok")return;
    this.foldNotes=false;this.history=false;m.notes.unshift({key:crypto.randomUUID(),quote,text,id});
   }else if(action==="resolve"){
    const n=m.notes.find(n=>n.key===key);m.notes=m.notes.filter(x=>x!==n);m.done.unshift({label:"批注已解决",text:n.quote+" · "+n.text});
   }else if(action==="prev"||action==="next"){
    const c=this.changes,i=c.findIndex(t=>t.key===this.current);
    if(c.length)this.focusChange(c[((i<0&&action==="prev"?0:i)+(action==="prev"?-1:1)+c.length)%c.length]);
    return;
   }else if(action==="loc"){
    const t=this.changes.find(t=>t.key===key);
    if(t){this.focusChange(t);return}
    const id=m.notes.find(n=>n.key===key)?.id||key;
    const n=id==="group"?this.w.firstElementChild:[...this.w.querySelectorAll("[data-node-id]")].find(n=>(this.map.get(idOf(n))||idOf(n))===id);
    if(!n||this.preview)fail("请切回修订视图或检查原段是否存在");
    this.reveal(n);
   }else{
    if(this.preview)fail("请先切回修订或改后视图");
    const list=this.changes.filter(x=>!key||key===x.key);
    if(!list.length)return;
    const accept=action.startsWith("accept");
    if(action.endsWith("All")&&!window.confirm((accept?"接受并写入":"拒绝")+"这 "+list.length+" 组修订？批注会保留。"))return;
    this.busy=true;this.host.inert=true;
    const part=key&&list[0].edit?list[0]:null;const chosen=new Set(list.map(x=>x.block||x.key)),all=chosen.has("group");
    const expected=all?this.after:part?this.base.map(n=>idOf(n)===part.block?patchOne(part,true):n):mergeBlocks(this.base,this.after,chosen,true);
    const next=expected.filter(n=>all||chosen.has(idOf(n)));
    if(accept){
     if(!expected.length)fail("请先接受新增段落，再删除最后一段");
     if(this.source.disabled||this.original.contentEditable==="false"||editor()!==this.source||this.source.block.rootID!==this.doc)fail("原文只读或已切换，请重新打开");
     if(this.conflict||!same(this.base,await this.readDoc())){this.conflict=true;fail("原文已变化，未写入")}
     const before=new Map(this.base.map(n=>[idOf(n),n])),ops=[];
     const retained=this.after.filter(n=>before.has(idOf(n))).map(idOf);
     if(retained.join()!==this.base.filter(n=>retained.includes(idOf(n))).map(idOf).join())fail("暂不支持块重排");
     for(const n of next){
      const id=idOf(n),old=before.get(id),i=expected.indexOf(n);
      if(old&&same([n],[old]))continue;
      if(!n.matches(selector+', [data-type="NodeList"], [data-type="NodeTable"], [data-type="NodeBlockquote"], [data-type="NodeCallout"],[data-type="NodeSuperBlock"],[data-type="NodeMathBlock"],[data-type="NodeCodeBlock"]')||n.querySelector("img,iframe,video,audio,object,embed,script,[data-type=NodeBlockQueryEmbed]"))fail("暂不写入复杂块");
      if(old)ops.push({action:"update",id,data:n.outerHTML});
      else ops.push({action:"insert",id,data:n.outerHTML,...(i?{previousID:idOf(expected[i-1])}:{parentID:this.doc})});
     }
     for(const n of this.base)if(!expected.some(a=>idOf(a)===idOf(n))){
      if(!n.matches(selector+', [data-type="NodeList"], [data-type="NodeTable"], [data-type="NodeBlockquote"], [data-type="NodeCallout"],[data-type="NodeSuperBlock"],[data-type="NodeMathBlock"],[data-type="NodeCodeBlock"]')||n.querySelector("img,video,audio,[data-type=NodeBlockQueryEmbed]"))fail("暂不支持删除复杂块");
      ops.push({action:"delete",id:idOf(n)});
     }
     if(this.readReview(this.key)!==this.raw)fail("其他窗口已更新草稿");
     if(ops.length){
      const id=this.doc,seq=this.seq;
      if(!this.editedDoc){
       try{await this.saveHistory(id)}catch(e){fail("原稿存档失败，未写入修订："+e.message)}
       // Native history filenames have second precision.
       await new Promise(resolve=>setTimeout(resolve,1050-Date.now()%1000));
       if(seq!==this.seq||!this.active()||editor()!==this.source||this.source.block.rootID!==id)fail("已离开当前文档，未写入修订");
       if(!same(this.base,await this.readDoc())){this.conflict=true;fail("存档期间原文已变化，未写入修订")}
      }
      if(seq!==this.seq||this.readReview(this.key)!==this.raw)fail("草稿已变化，未写入修订");
      await this.commitBlocks(ops);
      if(seq!==this.seq){await this.saveHistory(id);return}
      this.editedDoc=id;
     }
     await new Promise(r=>setTimeout(r,420));
     const current=await this.readDoc();
     
     if(ids(current)!==ids(expected)||summary(current)!==summary(expected)){this.conflict=true;fail("写入后校验有差异，请核对原文，草稿已保留")}
     this.base=current;
     this.after=part&&this.changes.some(t=>t.block===part.block&&t!==part)?this.after:all?current:this.after.map(n=>chosen.has(idOf(n))?current.find(x=>idOf(x)===idOf(n)):n);
    }else{
     const reset=this.conflict&&list.length===this.changes.length;if(reset){this.base=await this.readDoc();this.conflict=false}
     const rejected=part&&!reset?this.after.map(n=>idOf(n)===part.block?patchOne(part,false):n):all||reset?this.base:mergeBlocks(this.base,this.after,chosen,false);
     if(!rejected.length)fail("请先恢复一个已删除的段落");
     this.after=rejected;
    }
    for(const t of list)m.done.unshift({label:accept?"已接受":"已拒绝",text:t.edit?t.edit.del+" → "+t.edit.add:cardText(t.a)+" → "+cardText(t.b)});
    const at=this.changes.indexOf(list[0]);this.current=null;this.busy=false;this.create(html(this.after));
    if(accept&&!this.error)this.commitRecord();
    if(this.changes.length){this.nativeInk(this.lite.protyle);this.focusChange(this.changes[Math.min(at,this.changes.length-1)])}return;
   }
   this.persist();
  }catch(e){showMessage(e.message);this.error=e.message}
  finally{this.busy=false;if(this.host)this.host.inert=false;if(this.model)this.render()}
 }
 active(){
  const el=this.panel;
  return !!(el?.offsetWidth&&el.offsetHeight&&el.checkVisibility({visibilityProperty:true})&&el.getBoundingClientRect().left<innerWidth&&el.getBoundingClientRect().right>0);
 }
 clearDeleted(){
  for(const item of this.deletedViews?.values()||[]){item.fx?.cancel();item.view.remove()}
  this.deletedViews?.clear();
 }
 paintDeleted(host,groups){
  const views=this.deletedViews??=new Map();
  for(const [key,item] of views)if(!groups.has(key)){
   item.fx?.cancel();item.view.remove();views.delete(key);
  }
  const ref=new Map(Array.from(this.original?.children||[],n=>[idOf(n),n]));
  for(const [key,{anchor,next,lines}] of groups){
   let item=views.get(key);
   if(!item){
    const view=document.createElement("div");
    view.className="rd9-ink rd-deleted-lines";view.setAttribute("aria-hidden","true");
    view.inert=true;host.append(view);
    const side=next?"marginTop":"marginBottom";
    item={view,anchor,side,gap:parseFloat(getComputedStyle(anchor)[side])||0};views.set(key,item);
   }
   const {view,side}=item;
   view.style.width=anchor.getBoundingClientRect().width+"px";
   const stamp=lines.map(x=>idOf(x.old)).join(",");
   if(stamp!==item.stamp){
    view.replaceChildren();
    for(const {old,text} of lines){
     const row=document.createElement("div"),del=document.createElement("del");
     row.append(del);del.textContent=text;row.style.overflowWrap="anywhere";
     view.append(row);
    }
    item.stamp=stamp;
   }
   lines.forEach(({old},i)=>{
    const row=view.children[i],heading=old.dataset.type==="NodeHeading";
    const actual=ref.get(idOf(old))||Array.from(this.w.children).find(n=>n.dataset.type===old.dataset.type&&n.dataset.subtype===old.dataset.subtype);
    const sample=actual&&(body(actual)||actual);
    const css=getComputedStyle(sample||this.w);
    for(const prop of ["fontFamily","fontSize","fontStyle","fontWeight","lineHeight","letterSpacing","textIndent","textAlign","direction"])row.style[prop]=css[prop];
    if(!sample&&heading){row.style.fontSize=([0,2,1.75,1.5,1.25,1.1,1][Number(old.dataset.subtype?.slice(1))]||1.25)+"em";row.style.fontWeight="bold";row.style.lineHeight="1.5"}
    row.style.padding=sample?css.padding:"4px 0";
    if(!old.matches(selector))row.style.fontFamily="monospace";
   });
   const height=view.offsetHeight;
   if(height!==item.height){
    item.height=height;item.fx?.cancel();
    const frame={[side]:height+item.gap+"px"};
    item.fx=anchor.animate([frame,frame],{duration:1,fill:"both"});
   }
  }
  const box=host.getBoundingClientRect();
  for(const {view,anchor,height,side} of views.values()){
   const rect=anchor.getBoundingClientRect();
   view.style.left=rect.left-box.left+host.scrollLeft-host.clientLeft+"px";
   view.style.top=(side==="marginTop"?rect.top-height:rect.bottom)-box.top+host.scrollTop-host.clientTop+"px";
  }
 }
 sourceInk(host){
  const rules=[],ranges=[];
  const live=new Map([...this.w.children].map(n=>[this.map.get(idOf(n))||idOf(n),n]));
  const removed=new Map();
  const green="{background-color:rgba(54,190,114,.17)!important;box-shadow:inset 0 -1px #50ac77}";
  // Anchor removed top-level lines at their original gap, independent of
  // neighbouring editors, including images and non-editable content.
  if(!this.hideInk){
   let next=null;
   for(let i=this.base.length-1;i>=0;i--){
    const old=this.base[i],node=live.get(idOf(old));
    if(node){next=node;continue}
    if(!old.matches(selector+', [data-type=NodeCodeBlock],[data-type=NodeMathBlock]'))continue;
    const anchor=next||this.w.lastElementChild;if(!anchor)continue;
    const key=next?anchor:(this.tailAnchor===anchor?this.tailKey:(this.tailAnchor=anchor,this.tailKey={}));
    const text=readable(old);
    if(text.trim()){
     if(!removed.has(key))removed.set(key,{anchor,next,lines:[]});
     removed.get(key).lines.unshift({old,text});
    }
   }
  }
  if(!this.hideInk)for(const t of this.changes){
   if(t.edit)continue;
   for(const block of t.b){
    const original=t.a.find(n=>idOf(n)===idOf(block)),node=live.get(idOf(block));
    if(!node)continue;
    if(this.model.wholePastes?.includes(idOf(block))&&this.ink.has(body(node)))continue;
    for(const [title,sel,read] of types){
     const prev=original?collect([original],sel):[],current=collect([node],sel);
     const match=matchSources(prev.map(read),current.map(read));
     if(title==="行内公式"&&match.removed.length){const line=body(node)||node;rules.push(stylePath(line,this.host)+"::after{display:inline;color:#ad2144;background:#ffe4eb;text-decoration:line-through;content:"+cssLiteral(match.removed.join("　"))+"}")}
     current.forEach((el,i)=>{
      const prior=prev[match.ids[i]],old=prior?read(prior):"",now=read(el);
      if(prior&&old===now)return;
      const target=stylePath(el,this.host);
      if(title==="行内公式"||title==="公式块"){
       rules.push(target+green);
       if(title==="行内公式")rules.push(target+"{display:inline!important;white-space:normal!important}");
       if(old)rules.push(target+"::before{content:"+cssLiteral(old)+";white-space:pre-wrap;overflow-wrap:anywhere;background:#ffe2e8;color:#ab1a36;text-decoration:line-through;padding:1px 4px;margin-right:5px;border-radius:3px;display:inline}");
       return;
      }
      if(title==="行内代码"&&!node.querySelector(mathSelector))return;
      if(!prior){rules.push(target+green);if(title==="代码块")rules.push(target+" .hljs"+green);return}
      const e=title==="代码块"?el.querySelector(".hljs [contenteditable=true]"):el;if(!e)return;
      const changes=segments(old,now);
      for(const x of changes)if(x.add){
       const range=codeRange(e,x.pos+(title==="行内代码"&&e.textContent.startsWith("\u2060")?1:0),x.add.length);
       if(range)ranges.push(range);
      }
      const gone=changes.filter(x=>x.del).map(x=>x.del).join(" … ");
      if(gone){
       const slot=title==="代码块"?target+" .protyle-action::after":target+"::before";
       rules.push(slot+"{content:"+cssLiteral(gone)+";white-space:pre;display:inline-block;max-width:55%;overflow:hidden;text-overflow:ellipsis;color:#ad2144;background:#ffe4eb;text-decoration:line-through;padding-inline:4px}");
       if(title==="代码块")rules.push(target+" .hljs{box-shadow:inset 3px 0 #de8496}");
      }
     });
    }
   }
  }
  this.paintDeleted(host,removed);
  if(CSS.highlights){
   if(ranges.length)CSS.highlights.set("rd-code",new Highlight(...ranges));else CSS.highlights.delete("rd-code");
  }
  if(!rules.length){this.mathStyle?.remove();this.mathStyle=null;return}
  if(!this.mathStyle){this.mathStyle=document.createElement("style");document.head.append(this.mathStyle)}
  const css=rules.join("\n");if(this.mathStyle.textContent!==css)this.mathStyle.textContent=css;
 }
 showRows(host,block,grid,indices,diff){
  const retained=new Set(indices);
  if(retained.has(null))return;
  const lines=grid.flatMap((r,i)=>retained.has(i)?[]:["第 "+(i+1)+" 行　"+r.join("　│　")]);
  if(!lines.length&&!diff)return;
  let item=this.removedRows.get(block);
  if(!item){
   const view=document.createElement("div");view.className="rd9-ink";view.setAttribute("aria-hidden","true");
   view.append(document.createElement("del"));host.append(view);
   item={view,pad:parseFloat(getComputedStyle(block).paddingBottom)||0};this.removedRows.set(block,item);
  }
  item.used=true;
  const text=lines.join("\n"),v=item.view;
  if(diff){if(item.diff!==diff){v.classList.add("rd-source-line");v.innerHTML=diff;item.diff=diff}}
  else if(v.firstChild.textContent!==text)v.firstChild.textContent=text;
  v.style.width=block.offsetWidth+"px";v.style.lineHeight="1.65";
  if(item.height!==v.offsetHeight){
   item.fx?.cancel();item.height=v.offsetHeight;
   const frame={paddingBottom:item.pad+item.height+"px"};
   item.fx=block.animate([frame,frame],{duration:1,fill:"both"});
  }
 }
 clearRows(all){
  for(const [block,item] of this.removedRows)if(all||!item.used){
   item.view.remove();item.fx?.cancel();this.removedRows.delete(block);
  }
 }
 clearInk(){this.clearDeleted();this.focusBox?.remove();this.focusBox=null;CSS.highlights?.delete("rd9-target");
  this.mathStyle?.remove();this.mathStyle=null;CSS.highlights?.delete("rd-code");this.clearRows(true);
  for(const [e,{view,fx}] of this.ink){fx.cancel();view.remove()}
  this.ink.clear();
  this.inkHost?.classList.remove("rd9-ink-host");this.inkHost=null;
 }
 nativeInk(p){
  const host=p.wysiwyg.element.closest(".protyle-content"),pending=new Map(),green=[],notes=[];
  if(host!==this.inkHost)this.clearInk();
  if(!host)return;
  this.inkHost=host;
  if(getComputedStyle(host).position==="static")host.classList.add("rd9-ink-host");
  const used=new Set(),sel=getSelection();for(const item of this.removedRows.values())item.used=false;
  if(!this.hideInk){
   for(const [key,grid] of this.tables){
    const table=locate(p,{id:key})?.querySelector("table");
    if(table){
     const state=this.links.get(key);tableMarks(grid,table,key,pending,state);
     if(state.ri.length<grid.length)this.showRows(host,locate(p,{id:key}),grid,state.ri);
    }
   }
   for(const n of this.w.querySelectorAll('[data-type="NodeCallout"]'))pending.set(idOf(n)+"/title",{base:this.callouts.get(idOf(n))||""});
   const live=new Set(Array.from(this.w.querySelectorAll(selector),idOf));
   let anchor=null,prefix=[];
   for(const [key,text,topLevel] of this.sourceLines){
    if(key&&live.has(key)){
     pending.set(key,{base:[...prefix,text].join("\n")});prefix=[];anchor=key;
    }else if(topLevel){continue}
    else if(anchor)pending.get(anchor).base+="\n"+text;
    else prefix.push(text);
   }
   if(prefix.length){
    const first=[...this.w.querySelectorAll(selector)].find(n=>!n.closest("td,th"));
    if(first)pending.set(idOf(first),{base:prefix.join("\n")});
   }
   for(const n of this.w.querySelectorAll(selector))if(!n.closest("td,th")&&idOf(n)&&!pending.has(idOf(n)))pending.set(idOf(n),{base:""});
  }
  for(const [key,{base}] of pending){
   try{
   const [id,row,col]=key.split("/"),b=locate(p,{id});
   const cell=row===undefined?null:b?.querySelector("table")?.rows[row]?.cells[col];
   const editor=cell?.querySelector(".table__cell-editor .protyle-wysiwyg");
   const single=editor?.children.length===1&&editor.firstElementChild.matches(selector)?body(editor.firstElementChild):null;
   const e=row==="title"?b?.querySelector(":scope > .callout-info .callout-title"):row===undefined?body(b):single||editor||cell;
   if(!e||!e.offsetWidth)continue;
   const math=!!e.querySelector(mathSelector);
   if(math&&(cell||row!==undefined))continue;
   const active=e.contains(sel.focusNode)&&p.wysiwyg.element.contains(document.activeElement);
   const actual=inkText(e);
   if(actual===base)continue;
   const original=this.map.get(id)||id;
   const full=row===undefined&&(this.model.wholePastes?.includes(original)||(this.fullPaste?.id===original&&Date.now()<this.fullPaste.until));
   const prior=full&&this.base.find(n=>idOf(n)===original);
   const changes=prior?[{pos:0,del:readable(prior),add:actual}]:segments(base,actual);
   if(!math)for(const x of changes)if(x.add){const r=spanRange(e,x.pos,x.add.length);if(r)green.push(r)}
   const replacing=full||this.pasteSelection?.id===id||(cell&&this.pasteSelection?.cell===cell);
   if((!math&&!changes.some(x=>x.del))||(!replacing&&!this.composing&&!sel.isCollapsed&&sel.containsNode(e,true))||this.pointer&&!this.ink.has(e))continue;
   if(e.querySelector("img,iframe,video,script,style,object,embed,input,button")||[...e.querySelectorAll("svg")].some(n=>!n.closest(mathSelector)))continue;
   if(!cell&&e.querySelector('[contenteditable=false]:not(.protyle-attr):not(span):not(wbr)'))continue;


   let layer=this.ink.get(e);
   if(!layer){
    const view=document.createElement("div");view.className="rd9-ink";view.setAttribute("aria-hidden","true");host.append(view);
    layer={view,fx:null};this.ink.set(e,layer);
   }
   const {view}=layer,c=getComputedStyle(e);
   for(const prop of ["fontFamily","fontSize","fontWeight","fontStyle","lineHeight","letterSpacing","color","wordSpacing","textAlign","textIndent","direction","padding","wordBreak"])view.style[prop]=c[prop];
   view.style.width=e.getBoundingClientRect().width+"px";
   let cursor=-1;
   if(active&&(sel.isCollapsed||this.composing)){
    const r=document.createRange();r.selectNodeContents(e);r.setEnd(sel.focusNode,sel.focusOffset);
    const offset=math?inkText(r.cloneContents()).length:r.toString().replace(/[\u200b\r\n]/g,"").length;
    cursor=offset+changes.reduce((sum,x)=>sum+(x.pos<=offset?x.del.replaceAll("\n","").length:0),0);
   }
   const stamp=JSON.stringify([base,actual,e.innerHTML,cursor,!!full]);
   if(stamp!==layer.stamp){
    layer.stamp=stamp;
    const clone=e.cloneNode(true);
    clone.querySelectorAll("wbr,.protyle-attr").forEach(n=>n.remove());
    const slots=[];
    if(math)for(const f of formulas(clone)){
     const slot=document.createElement("span");slot.textContent="\uFFFC";f.replaceWith(slot);slots.push(f);
    }
    for(const x of changes.reverse()){
     if(x.add){
      const r=spanRange(clone,x.pos,x.add.length);
      if(r){const ins=document.createElement("ins");ins.append(r.extractContents());r.insertNode(ins);if(x.del){const del=document.createElement("del");del.textContent=x.del;ins.before(del);continue}}
     }
     if(x.del){
      const r=spanRange(clone,x.pos,1)||document.createRange();
      if(!actual.length){r.selectNodeContents(clone);r.collapse(true)}else if(x.pos>=actual.length){r.selectNodeContents(clone);r.collapse(false)}else r.collapse(true);
      const del=document.createElement("del");del.textContent=x.del;r.insertNode(del);
     }
    }
    clone.querySelectorAll("*").forEach(n=>{for(const a of [...n.attributes])if(!["class","style","data-type"].includes(a.name))n.removeAttribute(a.name)});
    if(cursor>=0){
     const mark=document.createElement("span");mark.className="rd9-caret";
     const r=spanRange(clone,cursor,1);
     if(r){r.collapse(true);r.insertNode(mark)}else clone.append(mark);
    }
    if(math||base.includes("\uFFFC")){
     const walker=document.createTreeWalker(clone,NodeFilter.SHOW_TEXT),nodes=[];
     while(walker.nextNode())if(walker.currentNode.data.includes("\uFFFC"))nodes.push(walker.currentNode);
     for(const node of nodes){
      const bits=node.data.split("\uFFFC"),out=[bits.shift()];
      for(const text of bits)out.push(node.parentElement.closest("del")?"":slots.shift()||"",text);
      node.replaceWith(...out);
     }
    }
    view.replaceChildren(...clone.childNodes);
   }
   const height=view.offsetHeight;
   if(!layer.fx||layer.height!==height){
    layer.fx?.cancel();layer.height=height;
    const frame={opacity:0,[row===undefined||row==="title"||editor?"minHeight":"height"]:height+"px"};
    layer.fx=e.animate([frame,frame],{duration:1,fill:"both"});
   }
   used.add(e);
   }catch(err){if(!this.inkWarning){console.warn("审阅与修订：段落标记绘制失败",err);this.inkWarning=true}}
  }
  for(const [e,l] of this.ink)if(!used.has(e)){l.fx?.cancel();l.view.remove();this.ink.delete(e)}
  try{this.sourceInk(host)}catch(err){console.warn("审阅与修订：块标记绘制失败",err)}
  this.clearRows(false);
  const box=host.getBoundingClientRect();
  for(const [block,item] of this.removedRows){
   const rect=block.getBoundingClientRect();
   item.view.style.left=rect.left-box.left+host.scrollLeft-host.clientLeft+"px";
   item.view.style.top=rect.bottom-item.height-item.pad-box.top+host.scrollTop-host.clientTop+"px";
  }
  for(const [e,l] of this.ink){
   const r=e.getBoundingClientRect();
   l.view.style.left=r.left-box.left+host.scrollLeft-host.clientLeft+"px";
   l.view.style.top=r.top-box.top+host.scrollTop-host.clientTop+"px";
   const table=e.closest('[data-type="NodeTable"]');
   if(table){const rect=table.getBoundingClientRect();l.view.style.clipPath="inset(0 "+Math.max(0,r.right-rect.right)+"px 0 "+Math.max(0,rect.left-r.left)+"px)"}
  }
  if(CSS.highlights){
   for(const [name,ranges] of [["rd9-native",green],["rd9-note",notes]]){
    const old=Array.from(CSS.highlights.get(name)||[]);
    if(!CSS.highlights.has(name)||old.length!==ranges.length||old.some((r,i)=>r.startContainer!==ranges[i].startContainer||r.endContainer!==ranges[i].endContainer||r.startOffset!==ranges[i].startOffset||r.endOffset!==ranges[i].endOffset)){
     CSS.highlights.set(name,new Highlight(...ranges));
    }
   }
  }
 }
 async commitBlocks(ops){
  const res=await fetchSyncPost("/api/transactions",{session:crypto.randomUUID(),app:this.app.appId,reqId:Date.now(),transactions:[{doOperations:ops,undoOperations:[]}]});
  if(res.code!==0||res.data?.[0]?.doOperations?.length!==ops.length)fail(res.msg||"写入结果不完整，请检查正文");
 }
}





