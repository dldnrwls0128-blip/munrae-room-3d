import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

const $=s=>document.querySelector(s);
let dirty=true; const redraw=()=>{dirty=true;}; window.__redraw=redraw;
const V='r12-1';
const TYPES={a1:'A1',a2:'A2',b1:'B',c1:'C'};
const GRAIN_MEAN=0.8466;   // grain.jpg 선형 평균 (build_assets.py)

/* ---------- 프리셋 ---------- */
const WOODS=[
  {id:'dwal',name:'다크 월넛 (현재)',hex:'#5A4636'},
  {id:'mwal',name:'미디엄 월넛',hex:'#7B5A3C'},
  {id:'noak',name:'내추럴 오크',hex:'#B58E5E'},
  {id:'loak',name:'라이트 오크',hex:'#D3B88F'},
  {id:'wwash',name:'화이트 워시',hex:'#E4DDD1'},
  {id:'gash',name:'그레이 애쉬',hex:'#8C857A'},
];
const FLOORS=[
  {id:'cur',name:'현재 (그레이지 오크 #C9B8A0)',short:'현재 바닥',hex:'#C9B8A0'},
  {id:'herr_light',name:'헤링본 원목 (라이트)',short:'헤링본 라이트',tex:'herr_light',size:0.9},
  {id:'herr_med',name:'헤링본 원목 (미디엄)',short:'헤링본 미디엄',tex:'herr_med',size:0.9},
  {id:'herr_dark',name:'헤링본 원목 (다크)',short:'헤링본 다크',tex:'herr_dark',size:0.9},
  {id:'plank_nat',name:'내추럴 오크 마루',short:'오크 마루',tex:'plank_nat',size:1.0},
  {id:'plank_dark',name:'다크 오크 마루',short:'다크 오크 마루',tex:'plank_dark',size:1.0},
  {id:'tile_greige',name:'대형 포세린 (웜 그레이지)',short:'포세린 그레이지',tex:'tile_greige',size:1.2,tile:true},
  {id:'tile_marble',name:'대형 포세린 (마블 화이트)',short:'마블 화이트',tex:'tile_marble',size:1.2,tile:true},
  {id:'tile_trav',name:'대형 포세린 (트래버틴)',short:'트래버틴',tex:'tile_travertine',size:1.2,tile:true},
];
const WALLS=[
  {id:'sed',name:'세도나 (현재)',hex:null},
  {id:'wwhite',name:'웜 화이트',hex:'#F2EEE6'},
  {id:'greige',name:'그레이지',hex:'#CDC3B5'},
  {id:'sand',name:'웜 샌드',hex:'#D9C7AD'},
  {id:'mgrey',name:'미디엄 그레이',hex:'#9E9A94'},
];
const WOOD_MATS=['oak','oakh','walnut_d','hb_oak','bedbase'];
const FLOOR_MATS=['floor','tile'];
const UPPER_MATS=['sedona_solid'];
const WALL_MATS=['wall'];

/* ---------- 렌더러/씬 ---------- */
const canvas=$('#c');
const renderer=new THREE.WebGLRenderer({canvas,antialias:true,preserveDrawingBuffer:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,2));
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.0;
renderer.shadowMap.enabled=true; renderer.shadowMap.autoUpdate=false; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
const scene=new THREE.Scene();
scene.background=new THREE.Color('#1b1a18');
const pmrem=new THREE.PMREMGenerator(renderer);
scene.environment=pmrem.fromScene(new RoomEnvironment(),0.04).texture;
scene.environmentIntensity=0.55;
const camera=new THREE.PerspectiveCamera(62,1,0.04,60);
const controls=new OrbitControls(camera,canvas);
controls.enableDamping=true; controls.dampingFactor=0.12;
const hemi=new THREE.HemisphereLight('#fff4e6','#6b5a48',0.5); scene.add(hemi);
const sun=new THREE.DirectionalLight('#fff1dd',1.6); sun.castShadow=true; sun.shadow.mapSize.set(2048,2048); sun.shadow.bias=-0.0004; sun.shadow.normalBias=0.02; scene.add(sun,sun.target);
const lightGroup=new THREE.Group(); scene.add(lightGroup);

const tl=new THREE.TextureLoader();
const texCache={};
function tex(name,srgb,rep){const k=name; if(texCache[k]) return texCache[k];
  const t=tl.load(`tex/${name}`,()=>redraw()); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=renderer.capabilities.getMaxAnisotropy();
  if(srgb) t.colorSpace=THREE.SRGBColorSpace; texCache[k]=t; return t;}

/* ---------- 모델 ---------- */
const loader=new GLTFLoader();
let cur=null, curType=null, anchors={}, mats={}, orig={}, state={wood:'dwal',woodHex:'#5A4636',floor:'cur',wall:'sed',wallHex:null,upper:true,ceil:false,night:false};
const modelCache={};
function srgbToLin(c){return c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4);}
function hexLin(h){const c=new THREE.Color(h); return c;} // THREE.Color(hex) 는 이미 선형 변환됨

function bakeAndUV(root){
  root.updateMatrixWorld(true);
  const want=new Set([...WOOD_MATS,...FLOOR_MATS,...UPPER_MATS]);
  root.traverse(o=>{
    if(!o.isMesh) return;
    o.castShadow=true; o.receiveShadow=true;
    const mn=o.material.name;
    if(!want.has(mn)) return;
    const g=o.geometry.clone(); g.applyMatrix4(o.matrixWorld);
    o.matrixAutoUpdate=false; o.matrix.identity(); o.matrixWorld.identity();
    o.geometry=g;
    const p=g.attributes.position; let n=g.attributes.normal;
    if(!n){g.computeVertexNormals(); n=g.attributes.normal;}
    const uv=new Float32Array(p.count*2), isFloor=FLOOR_MATS.includes(mn);
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i), ax=Math.abs(n.getX(i)),ay=Math.abs(n.getY(i)),az=Math.abs(n.getZ(i));
      let u,v;
      if(isFloor){u=x;v=z;}
      else if(ay>=ax&&ay>=az){u=z;v=x;}      // 상판: 결이 X 방향
      else if(ax>=az){u=z;v=y;}               // 결이 세로
      else {u=x;v=y;}
      uv[2*i]=u;uv[2*i+1]=v;
    }
    g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    if(isFloor) g.computeTangents&&0;
  });
}

function collect(root){
  mats={}; orig={};
  root.traverse(o=>{ if(o.isMesh){ const m=o.material; if(!mats[m.name]) {mats[m.name]=m; orig[m.name]={color:m.color&&m.color.clone(),map:m.map,normalMap:m.normalMap,roughnessMap:m.roughnessMap,roughness:m.roughness,metalness:m.metalness,normalScale:m.normalScale&&m.normalScale.clone()};} }});
}

function applyWood(){
  redraw();
  const c=new THREE.Color(state.woodHex);
  const grain=tex('grain.jpg',true);
  grain.repeat.set(1/0.7,1/0.7);
  for(const n of WOOD_MATS){const m=mats[n]; if(!m) continue;
    m.map=grain; m.color.copy(c).multiplyScalar(1/GRAIN_MEAN); m.needsUpdate=true; }
  const up=mats.sedona_solid;
  if(up){ if(state.upper){up.map=grain; up.color.copy(c).multiplyScalar(1/GRAIN_MEAN);} else {up.map=orig.sedona_solid.map; up.color.copy(orig.sedona_solid.color);} up.needsUpdate=true; }
}
function applyFloor(){
  redraw();
  const f=FLOORS.find(x=>x.id===state.floor);
  for(const n of FLOOR_MATS){const m=mats[n]; if(!m) continue; const o=orig[n];
    if(!f.tex||(n==='tile'&&!f.tile)){ m.map=o.map; m.normalMap=o.normalMap; m.roughnessMap=o.roughnessMap; m.color.copy(o.color); m.roughness=o.roughness; }
    else{
      const c=tex(`${f.tile?'':'floor_'}${f.tex}_c.jpg`,true), r=tex(`${f.tile?'':'floor_'}${f.tex}_r.jpg`,false);
      for(const t of [c,r]) t.repeat.set(1/f.size,1/f.size);
      m.map=c; m.roughnessMap=r; m.color.set('#ffffff'); m.roughness=1;
      if(!f.tile){const nm=tex(`floor_${f.tex}_n.jpg`,false); nm.repeat.set(1/f.size,1/f.size); m.normalMap=nm; m.normalScale=new THREE.Vector2(0.8,0.8);} else m.normalMap=null;
    }
    m.needsUpdate=true;}
  // 현관 타일 줄눈·몰딩은 타일 프리셋일 때만 숨김
  cur&&cur.traverse(o=>{ if(o.isMesh && /^(tj_|tmold)/.test(o.name)) o.visible=!f.tile; });
}
function applyWall(){
  redraw();
  const m=mats.wall; if(!m) return; const o=orig.wall;
  if(state.wallHex) m.color.set(state.wallHex); else m.color.copy(o.color); m.needsUpdate=true;
}
function applyOpts(){
  cur&&cur.traverse(o=>{ if(o.isMesh&&/^(ceiling|cpocket_|cbox_led|bt_ceil|bt_hatch|bt_fan|bt_cove|dl\d*$|dl_trim|dl_reflector|bal_dl)/.test(o.name)) o.visible=!state.ceil; });
  applyWood();
  setLighting();
}
function setLighting(){
  redraw(); renderer.shadowMap.needsUpdate=true;
  const n=state.night;
  scene.environmentIntensity=n?0.18:0.55;
  hemi.intensity=n?0.12:0.5; sun.intensity=n?0:1.6;
  renderer.toneMappingExposure=n?1.15:1.0;
  scene.background.set(n?'#0f1118':'#aebfd0');
  const cm=mats.city; if(cm){ if(cm.userData.ei0===undefined) cm.userData.ei0=cm.emissiveIntensity; cm.emissiveIntensity=n?cm.userData.ei0*0.01:cm.userData.ei0*0.2; cm.needsUpdate=true; }
  const gl=mats.archglass; if(gl){ gl.opacity=n?0.8:0.14; gl.color.set(n?'#04070c':'#dfeaf0'); gl.needsUpdate=true; }
  lightGroup.children.forEach(l=>l.intensity=n?l.userData.nI:l.userData.dI);
}

function setupLights(root){
  lightGroup.clear();
  const box=new THREE.Box3().setFromObject(anchors.floorObj||root); const ctr=box.getCenter(new THREE.Vector3()); const sz=box.getSize(new THREE.Vector3());
  anchors.center=ctr; anchors.size=sz; anchors.box=box;
  const H=2.4;
  // 다운라이트 위치에 따뜻한 포인트라이트 (그림자 없음)
  let dls=[]; root.traverse(o=>{ if(o.isMesh&&/^dl\d*$/.test(o.name)){const b=new THREE.Box3().setFromObject(o); dls.push(b.getCenter(new THREE.Vector3()));} });
  dls.forEach(p=>{const l=new THREE.PointLight('#ffb878',1,5,2); l.position.set(p.x,p.y-0.15,p.z); l.userData={dI:0.5,nI:3.2}; lightGroup.add(l);});
  if(!dls.length){const l=new THREE.PointLight('#ffb878',1,8,2); l.position.set(ctr.x,box.min.y+2.3,ctr.z); l.userData={dI:1,nI:6}; lightGroup.add(l);}
  // 태양: 창(북쪽, -Z)에서 들어오는 낮 빛
  const d=Math.max(sz.x,sz.z)*1.3;
  sun.position.set(ctr.x+sz.x*0.15,ctr.y+d*0.9,box.min.z-d*0.8); sun.target.position.copy(ctr);
  const s=Math.max(sz.x,sz.z)*0.9; Object.assign(sun.shadow.camera,{left:-s,right:s,top:s,bottom:-s,near:0.5,far:d*4}); sun.shadow.camera.updateProjectionMatrix();
}

function nodeBox(re,root){const bs=[]; root.traverse(o=>{ if(o.isMesh&&re.test(o.name)) bs.push(new THREE.Box3().setFromObject(o)); }); if(!bs.length) return null; const b=bs[0].clone(); bs.slice(1).forEach(x=>b.union(x)); return b;}

async function loadType(t){
  $('#loading').classList.remove('off'); $('#loadtxt').textContent='객실 모델 불러오는 중…';
  if(cur){scene.remove(cur);}
  let gltf=modelCache[t];
  if(!gltf){ gltf=await loader.loadAsync(`models/${t}_r12.glb?v=${V}`); modelCache[t]=gltf; }
  cur=gltf.scene; curType=t; scene.add(cur);
  if(!cur.userData.baked){ bakeAndUV(cur); cur.userData.baked=true; collect(cur);
    cur.userData.mats=mats; cur.userData.orig=orig; }
  else {mats=cur.userData.mats; orig=cur.userData.orig;}
  // 재질 마무리
  for(const k in mats){const m=mats[k]; if(m.isMeshStandardMaterial&&!m.userData.fin){m.userData.fin=1; m.envMapIntensity=1;}}
  if(mats.archglass&&!mats.archglass.userData.glass){const g=mats.archglass; g.userData.glass=1; g.transparent=true; g.opacity=0.14; g.depthWrite=false; g.roughness=0.05; g.metalness=0; g.color.set('#dfeaf0');}
  anchors={}; cur.traverse(o=>{ if(o.isMesh&&o.name==='floor') anchors.floorObj=o; });
  setupLights(cur); renderer.shadowMap.needsUpdate=true;
  applyWood(); applyFloor(); applyWall(); applyOpts();
  buildViews(); gotoView(VIEWS[state.viewId]?state.viewId:'center',true);
  $('#loading').classList.add('off');
}
window.__app={scene,camera,controls,THREE,get cur(){return cur},get anchors(){return anchors},state,nodeBox,loadType,renderer};

/* ---------- 시점 ---------- */
let VIEWS={}, viewTween=null;
function buildViews(){ VIEWS={}; const b=anchors.box, c=anchors.center, s=anchors.size, eye=b.min.y+1.55, W=b.max.x, Z0=b.min.z;
  const P=(x,y,z)=>new THREE.Vector3(x,y,z);
  const bed=nodeBox(/^bed_base/,cur), win=nodeBox(/^win_frame/,cur), desk=nodeBox(/^desk_top/,cur), door=nodeBox(/^entry_door/,cur);
  const ctr=(bx)=>bx.getCenter(new THREE.Vector3());
  const add=(id,label,mode,pos,tgt)=>{VIEWS[id]={id,label,mode,pos,tgt};};
  const dc=ctr(door), wc=ctr(win), bc=ctr(bed), kc=ctr(nodeBox(/^sink_base/,cur)), dk=ctr(desk);
  const Zf=b.max.z; // 방 앞쪽(현관 쪽) 경계
  add('center','객실 중앙','stand',P(Math.min(W*0.45,2.0),eye,Zf-1.15),P(wc.x+0.2,0.9,Z0));
  add('floor','바닥 보기','stand',P(0.95,eye+0.15,Z0+0.7),P(1.05,0.0,Zf-1.2));
  add('entry','현관','stand',P(dc.x,eye,-0.1),P(dc.x+0.15,1.2,Z0));
  const btb=nodeBox(/^bt_floor/,cur); const sideZ=Math.min(bed.max.z+0.6,Zf-0.4);
  const blocked=btb&&(bed.min.x+0.05)>=btb.min.x-0.05&&sideZ>=btb.min.z-0.05;   // 욕실 안쪽이면 침대 발치(서쪽)에서
  if(blocked) add('bed','침대 옆','stand',P(Math.max(bed.min.x-0.75,0.7),eye,bc.z+0.35),P(bed.max.x-0.2,0.8,bc.z-0.1));
  else add('bed','침대 옆','stand',P(bed.min.x+0.05,eye,sideZ),P(bed.max.x-0.2,0.8,bc.z));
  add('kitchen','주방','stand',P(Math.min(1.5,W*0.45),eye,kc.z-0.75),P(0,1.0,kc.z+0.1));
  add('desk','책상·옷장','stand',P(Math.min(1.8,W*0.5),eye,Math.min(dk.z+1.2,Zf-0.9)),P(0,1.0,dk.z-0.2));
  add('window','창가에서','stand',P(Math.min(W*0.5,1.7),eye,Z0+0.75),P(Math.min(W*0.5,1.7)+0.5,1.0,Zf));
  add('top','위에서 보기','orbit',P(c.x+0.01,b.min.y+Math.max(s.x*2.4,s.z*1.6),c.z+0.2),P(c.x,b.min.y,c.z));
  add('iso','비스듬히 위에서','orbit',P(c.x-0.3,b.min.y+Math.max(s.z*1.3,6.2),c.z+3.2),P(c.x+0.1,b.min.y+0.2,c.z-0.4));
  const el=$('#views'); el.innerHTML='';
  for(const id in VIEWS){const v=VIEWS[id]; const bt=document.createElement('button'); bt.textContent=v.label; bt.dataset.id=id; bt.onclick=()=>gotoView(id); el.appendChild(bt);}
}
function gotoView(id,instant){
  const v=VIEWS[id]; if(!v) return; state.viewId=id;
  document.querySelectorAll('#views button').forEach(b=>b.classList.toggle('on',b.dataset.id===id));
  const stand=v.mode==='stand';
  state.mode=v.mode;
  state.ceil=!stand; $('#o-ceil').checked=state.ceil; applyOpts();
  let pos=v.pos.clone(), tgt=v.tgt.clone();
  if(stand){ const dir=tgt.clone().sub(pos).normalize(); tgt=pos.clone().add(dir.multiplyScalar(0.06)); }
  const from={p:camera.position.clone(),t:controls.target.clone()};
  const apply=(k)=>{camera.position.lerpVectors(from.p,pos,k); controls.target.lerpVectors(from.t,tgt,k); camera.updateProjectionMatrix();};
  controls.minDistance=0; controls.maxDistance=Infinity; controls.minPolarAngle=0; controls.maxPolarAngle=Math.PI;
  const finish=()=>{ configControls(stand); };
  if(instant||!from.p.lengthSq()){apply(1);finish();}
  else{ const t0=performance.now(), D=900; viewTween=(now)=>{let k=Math.min(1,(now-t0)/D); k=k*k*(3-2*k); apply(k); if(k>=1){viewTween=null;finish();}}; }
  controls.update();
}
function configControls(stand){
  controls.enablePan=!stand; controls.enableZoom=!stand;
  controls.minDistance=stand?0.02:0.5; controls.maxDistance=stand?0.2:30;
  controls.rotateSpeed=stand?-0.5:0.7;    // 객실 안에서는 손가락을 끄는 방향으로 화면이 따라오도록
  controls.minPolarAngle=stand?0.2:0; controls.maxPolarAngle=stand?Math.PI-0.2:Math.PI*0.495;
  camera.fov=stand?72:52; camera.updateProjectionMatrix();
  camera.near=stand?0.03:0.1; camera.updateProjectionMatrix();
}
canvas.addEventListener('wheel',e=>{ if(state.mode==='stand'){ camera.fov=THREE.MathUtils.clamp(camera.fov+e.deltaY*0.03,40,95); camera.updateProjectionMatrix(); e.preventDefault(); } },{passive:false});

/* ---------- UI ---------- */
function swatch(el,items,key,onPick,styleOf){
  el.innerHTML='';
  items.forEach(it=>{const b=document.createElement('button'); b.dataset.id=it.id; b.innerHTML=`<i style="${styleOf(it)}"></i><span>${it.name}</span>`; b.onclick=()=>{onPick(it); el.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x===b));}; el.appendChild(b);});
}
function mark(el,id){el.querySelectorAll('button').forEach(x=>x.classList.toggle('on',x.dataset.id===id));}
swatch($('#sw-wood'),WOODS,'wood',it=>{state.wood=it.id;state.woodHex=it.hex;$('#woodpick').value=it.hex.toLowerCase();applyWood();},it=>`background:${it.hex}`);
swatch($('#sw-floor'),FLOORS,'floor',it=>{state.floor=it.id;applyFloor();},it=>it.tex?`background-image:url(tex/${it.tile?'':'floor_'}${it.tex}_c.jpg)`:`background:${it.hex}`);
swatch($('#sw-wall'),WALLS,'wall',it=>{state.wall=it.id;state.wallHex=it.hex;if(it.hex)$('#wallpick').value=it.hex.toLowerCase();applyWall();},it=>`background:${it.hex||'#dbd4c4'}`);
mark($('#sw-wood'),'dwal');mark($('#sw-floor'),'cur');mark($('#sw-wall'),'sed');
$('#sw-wood').appendChild($('#p-wood .pick'));$('#sw-wall').appendChild($('#p-wall .pick'));
// FLOORS 라벨은 짧게
document.querySelectorAll('#sw-floor button').forEach((b,i)=>{b.querySelector('span').textContent=FLOORS[i].short;});
$('#woodpick').oninput=e=>{state.wood='custom';state.woodHex=e.target.value;mark($('#sw-wood'),'');applyWood();};
$('#wallpick').oninput=e=>{state.wall='custom';state.wallHex=e.target.value;mark($('#sw-wall'),'');applyWall();};
$('#o-upper').onchange=e=>{state.upper=e.target.checked;applyWood();};
$('#o-ceil').onchange=e=>{state.ceil=e.target.checked;applyOpts();};
$('#o-night').onchange=e=>{state.night=e.target.checked;setLighting();};
$('#reset').onclick=()=>{state.wood='dwal';state.woodHex='#5A4636';state.floor='cur';state.wall='sed';state.wallHex=null;state.upper=true;
  mark($('#sw-wood'),'dwal');mark($('#sw-floor'),'cur');mark($('#sw-wall'),'sed');$('#o-upper').checked=true;applyWood();applyFloor();applyWall();};
document.querySelectorAll('#tabs button').forEach(b=>b.onclick=()=>{document.querySelectorAll('#tabs button').forEach(x=>x.classList.toggle('on',x===b));document.querySelectorAll('.pane').forEach(p=>p.classList.toggle('on',p.id==='p-'+b.dataset.t));fitPanel();});
const types=$('#types'); for(const t in TYPES){const b=document.createElement('button'); b.textContent=TYPES[t]; b.dataset.t=t; b.onclick=()=>switchType(t); types.appendChild(b);}
async function switchType(t){ types.querySelectorAll('button').forEach(b=>b.classList.toggle('on',b.dataset.t===t)); history.replaceState(null,'','?t='+t); await loadType(t); }
$('#toggle').onclick=()=>{const p=$('#panel'); p.classList.toggle('closed'); $('#toggle').textContent=p.classList.contains('closed')?'색상 ▴':'색상 ▾'; fitPanel();};
function fitPanel(){const p=$('#panel'); const h=p.classList.contains('closed')?0:p.offsetHeight; panelPx=matchMedia('(min-width:900px)').matches?0:h; applyOffset(); document.documentElement.style.setProperty('--ph',h+'px'); if(matchMedia('(min-width:900px)').matches) document.documentElement.style.setProperty('--ph','12px');}

let panelPx=0;
function applyOffset(){const w=innerWidth,h=innerHeight; if(panelPx>0) camera.setViewOffset(w,h,0,panelPx*0.5,w,h); else camera.clearViewOffset(); camera.updateProjectionMatrix(); redraw();}
function resize(){ redraw();const w=innerWidth,h=innerHeight; renderer.setSize(w,h,false); camera.aspect=w/h; if(state.mode==='stand'){camera.fov=w/h<0.8?86:72;} camera.updateProjectionMatrix(); fitPanel();}
addEventListener('resize',resize);
controls.addEventListener('change',redraw);
renderer.setAnimationLoop(now=>{ if(viewTween){viewTween(now);dirty=true;} const ch=controls.update(); if(dirty||ch){ dirty=false; renderer.render(scene,camera); } });
resize();
const q=new URLSearchParams(location.search); const t0=TYPES[q.get('t')]?q.get('t'):'a1';
if(q.get('v')) state.viewId=q.get('v');
switchType(t0).then(()=>{window.__ready=true;}).catch(e=>{$('#loadtxt').textContent='불러오기 실패: '+e.message;console.error(e);});
