import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {Reflector} from 'three/addons/objects/Reflector.js';
import {EX,ITEMS,STYLES} from './data.js';
const W=3.37,D=3.58,H=2.65,$=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const V=(x,y,z)=>new THREE.Vector3(x,z,-y); // метры на плане -> сцена
const calm=matchMedia('(prefers-reduced-motion: reduce)').matches,ease=t=>t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2,clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),step=(x,a,b)=>ease(clamp((x-a)/(b-a),0,1));
const S={style:'linen',time:'day',bed:'sofa',mode:'in',view:'door'};
let dirty=2; const touch=()=>{dirty=Math.max(dirty,2)};
// ---------------------------------------------------------------- рендер
const cv=$('#c'),R=new THREE.WebGLRenderer({canvas:cv,antialias:true,powerPreference:'high-performance'});
THREE.ShaderChunk.tonemapping_pars_fragment=THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',`vec3 CustomToneMapping(vec3 color){vec3 c=AgXToneMapping(color); c=pow(c,vec3(1.22))*1.07; float l=dot(c,vec3(.2126,.7152,.0722)); return clamp(mix(vec3(l),c,1.10),0.,1.);}`);
R.toneMapping=THREE.CustomToneMapping; R.toneMappingExposure=1.18; let ratio=Math.min(devicePixelRatio||1,2); R.setPixelRatio(ratio);
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(60,1,.03,60); scene.background=new THREE.Color(STYLES.linen.bg);
const pm=new THREE.PMREMGenerator(R),aniso=Math.min(8,R.capabilities.getMaxAnisotropy());
const U={lmA:{value:null},lmB:{value:null},rA:{value:1},rB:{value:1},mAll:{value:0},mSofa:{value:0},mBed:{value:0},bMin:{value:new THREE.Vector3(0,0,-D)},bMax:{value:new THREE.Vector3(W,H,0)},bPos:{value:V(1.55,1.75,1.35)},envE:{value:0},fill:{value:new THREE.Vector2()},fillC:{value:new THREE.Color()}};
const dummy=new THREE.DataTexture(new Uint8Array([255,255,255,255]),1,1); dummy.channel=1; dummy.needsUpdate=true;
const LMAP=`
#if defined( RE_IndirectDiffuse )
 #ifdef USE_LIGHTMAP
  vec3 la=texture2D(lmA,vLightMapUv).rgb; la*=la*rA; vec3 lb=texture2D(lmB,vLightMapUv).rgb; lb*=lb*rB; vec3 lmc=mix(la,lb,mixv); if(fill.x+fill.y>0.){float b=max(fill.x*step(.97,vWP.x)*smoothstep(-.80,-.62,vWP.z),fill.y*(1.-smoothstep(.42,.62,vWP.x))*smoothstep(-3.,-2.86,vWP.z)*(1.-smoothstep(-1.04,-.9,vWP.z))); lmc=max(lmc,fillC*b);} irradiance+=lmc*PI;
 #elif defined( USE_ENVMAP ) && defined( STANDARD ) && defined( ENVMAP_TYPE_CUBE_UV )
  iblIrradiance+=getIBLIrradiance(geometryNormal);
 #endif
#endif
#if defined( USE_ENVMAP ) && defined( RE_IndirectSpecular )
 vec3 rr=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness);
 #ifdef USE_LIGHTMAP
  rr*=clamp(dot(lmc,vec3(.33))*2.6+.04,0.,1.);
 #endif
 radiance+=rr;
#endif`;
function patch(m,vis,env2){ // свет из карты, отражения с поправкой на размеры комнаты
 m.onBeforeCompile=s=>{Object.assign(s.uniforms,{lmA:U.lmA,lmB:U.lmB,rA:U.rA,rB:U.rB,mixv:vis==='bed'?U.mBed:vis==='sofa'?U.mSofa:U.mAll,bMin:U.bMin,bMax:U.bMax,bPos:U.bPos,fill:U.fill,fillC:U.fillC});
  s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWP;').replace('#include <project_vertex>','#include <project_vertex>\nvWP=(modelMatrix*vec4(transformed,1.)).xyz;');
  s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vWP; uniform sampler2D lmA,lmB; uniform float rA,rB,mixv; uniform vec2 fill; uniform vec3 fillC; uniform vec3 bMin,bMax,bPos;\nvec3 bpc(vec3 d){vec3 n=normalize(d),p=clamp(vWP,bMin+.01,bMax-.01),f=max((bMax-p)/n,(bMin-p)/n);return p+n*min(min(f.x,f.y),f.z)-bPos;}')
   .replace('#include <envmap_physical_pars_fragment>',THREE.ShaderChunk.envmap_physical_pars_fragment.replace('textureCubeUV( envMap, envMapRotation * reflectVec, roughness )','textureCubeUV( envMap, bpc(reflectVec), roughness )'))
   .replace('#include <lights_fragment_maps>',LMAP)};
 m.customProgramCacheKey=()=>'lm'+(vis||'')+(m.lightMap?1:0); return m}
// ---------------------------------------------------------------- загрузка с честным прогрессом
let SIZE={}; const cache=new Map(); let got=0,need=0;
const bar=()=>{const p=need?Math.min(100,Math.round(got/need*100)):0; $('#bar i').style.width=p+'%'; $('#pct').textContent=p+' %'};
function file(u){ if(!cache.has(u)){need+=SIZE[u]||0; cache.set(u,(async()=>{const r=await fetch(u); if(!r.ok) throw Error(u+' '+r.status); if(!r.body) {const b=await r.arrayBuffer(); got+=SIZE[u]||0; bar(); return b}
  const rd=r.body.getReader(),ch=[]; let n=0; for(;;){const {done,value}=await rd.read(); if(done) break; ch.push(value); n+=value.length; got+=value.length; bar()} const o=new Uint8Array(n); let k=0; for(const c of ch){o.set(c,k);k+=c.length} return o.buffer})().catch(e=>{cache.delete(u); throw e}))} return cache.get(u)}
// модель комнаты лежит строками base64: файлы .glb посетителям по ссылке не отдаются
const unpack=b=>{const L=JSON.parse(new TextDecoder().decode(b)).map(s=>{const q=atob(s),u=new Uint8Array(q.length); for(let i=0;i<q.length;i++) u[i]=q.charCodeAt(i); return u}),o=new Uint8Array(L.reduce((n,u)=>n+u.length,0)); let k=0; for(const u of L){o.set(u,k); k+=u.length} return o.buffer};
const img=async u=>createImageBitmap(new Blob([await file(u)],{type:'image/webp'}),{premultiplyAlpha:'none',colorSpaceConversion:'none'});
const texs=new Map();
function tex(u,srgb){const k=u+srgb; if(!texs.has(k)) texs.set(k,img(u).then(b=>{const t=new THREE.Texture(b); t.flipY=false; t.wrapS=t.wrapT=THREE.RepeatWrapping; t.colorSpace=srgb?THREE.SRGBColorSpace:THREE.NoColorSpace; t.anisotropy=aniso; t.generateMipmaps=true; t.needsUpdate=true; return t})); return texs.get(k)}
const lms=new Map();
function lm(st,ti,be){const k=`lm_${st}_${ti}_${be}`; if(!lms.has(k)) lms.set(k,Promise.all([img(k+'.webp'),file(k+'.json')]).then(([b,j])=>{const t=new THREE.Texture(b); t.flipY=false; t.colorSpace=THREE.NoColorSpace; t.generateMipmaps=false; t.minFilter=t.magFilter=THREE.LinearFilter; t.needsUpdate=true; return {t,r:JSON.parse(new TextDecoder().decode(j)).range,bed:be}}).catch(e=>{lms.delete(k); throw e})); return lms.get(k)}
const envs=new Map();
function env(st,ti){const k=`env_${st}_${ti}`; if(!envs.has(k)) envs.set(k,Promise.all([img(k+'.webp'),file(k+'.json')]).then(([b,j])=>{const r=JSON.parse(new TextDecoder().decode(j)).range,w=b.width,h=b.height,c=document.createElement('canvas'); c.width=w;c.height=h; const x=c.getContext('2d',{willReadFrequently:true}); x.drawImage(b,0,0); const d=x.getImageData(0,0,w,h).data,o=new Uint16Array(w*h*4),q=w>>2;
  for(let y=0;y<h;y++)for(let i=0;i<w;i++){const s=((h-1-y)*w+(i+q)%w)*4,t=(y*w+i)*4; for(let n=0;n<3;n++){const v=d[s+n]/255; o[t+n]=THREE.DataUtils.toHalfFloat(v*v*r)} o[t+3]=15360}
  const t=new THREE.DataTexture(o,w,h,THREE.RGBAFormat,THREE.HalfFloatType); t.mapping=THREE.EquirectangularReflectionMapping; t.minFilter=t.magFilter=THREE.LinearFilter; t.needsUpdate=true; const e=pm.fromEquirectangular(t).texture; t.dispose(); return e})); return envs.get(k)}
// ---------------------------------------------------------------- комната
const mirSize=()=>{const k=Math.min(1,1500/(innerWidth*ratio),1500/(innerHeight*ratio)); return {textureWidth:Math.round(innerWidth*ratio*k),textureHeight:Math.round(innerHeight*ratio*k)}};
const MIR={name:'mir',uniforms:{color:{value:null},tDiffuse:{value:null},textureMatrix:{value:null}},vertexShader:'uniform mat4 textureMatrix; varying vec4 vUv; void main(){vUv=textureMatrix*vec4(position,1.); gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform sampler2D tDiffuse; varying vec4 vUv; void main(){gl_FragColor=vec4(texture2DProj(tDiffuse,vUv).rgb*vec3(.93,.94,.93),1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}'};
let MATS; const rooms=new Map(); let room=null; const glow=[];
const EVE={led:[7,[1,.78,.52]],shade:[1.7,[1,.80,.56]],opal:[2.2,[1,.84,.64]],opal2:[2.2,[1,.82,.6]]};
async function material(st,name,vis,baked){
 const p={...MATS.common,...MATS[st].mat}[name],c=new THREE.Color(p.c),two=['drape','sheer','leaf','dry'].includes(name);
 if(name==='view'){const m=new THREE.MeshBasicMaterial({map:await tex('art_view.webp',true),toneMapped:false}); m.userData.view=1; return m}
 if(name==='glass') return new THREE.MeshStandardMaterial({color:0,roughness:.02,metalness:0,transparent:true,opacity:.10,depthWrite:false});
 if(name==='led') {const m=new THREE.MeshBasicMaterial({color:'#e9e4da'}); m.userData.led=1; return m}
 const m=new THREE.MeshStandardMaterial({roughness:p.r??.6,metalness:p.m??0,side:two?THREE.DoubleSide:THREE.FrontSide});
 if(p.img){m.map=await tex(`art_${p.img}.webp`,true); if(name==='tvart'){m.emissiveMap=m.map; m.emissive.set('#fff'); m.emissiveIntensity=.45; m.userData.tv=1}}
 else if(p.t){const [a,n]=await Promise.all([tex(`tex_${p.t}_c.webp`,true),p.n?tex(`tex_${p.t}_n.webp`,false):null]),cl=t=>{const q=t.clone(); q.repeat.set(1/p.k,1/p.k); q.needsUpdate=true; return q}; m.map=cl(a); if(n){m.normalMap=cl(n); m.normalScale.set(p.n,-p.n)} m.color.setRGB(c.r*2,c.g*2,c.b*2)}
 else m.color.copy(c);
 if(p.kind==='sheer'){m.transparent=true; m.opacity=.62; m.depthWrite=false; m.roughness=1}
 if(EVE[name]) m.userData.eve=EVE[name];
 if(baked) m.lightMap=dummy; return patch(m,vis)}
async function loadRoom(st){
 if(rooms.has(st)) return rooms.get(st);
 const pr=(async()=>{const g=await new GLTFLoader().parseAsync(unpack(await file(`room_${st}.json`)),''),o={g:new THREE.Group(),mesh:[],walls:{},move:[],vis:[],items:{}},ms=new Map(),L=[]; g.scene.updateMatrixWorld(true); g.scene.traverse(n=>{if(n.isMesh) L.push(n)});
  await Promise.all(L.map(async n=>{const u={...n.parent.userData,...n.userData},k=u.mat+'|'+u.vis+'|'+u.bk; if(!ms.has(k)) ms.set(k,material(st,u.mat,u.vis,u.bk)); n.material=await ms.get(k); n.userData=u}));
  for(const n of L){const u=n.userData; n.matrixWorld.decompose(n.position,n.quaternion,n.scale); 
   if(u.mat==='mirror'){n.geometry.computeBoundingBox(); const b=n.geometry.boundingBox.clone().applyMatrix4(n.matrixWorld),s=b.getSize(new THREE.Vector3()),c=b.getCenter(new THREE.Vector3()); const r=new Reflector(new THREE.PlaneGeometry(s.x,s.y),{...mirSize(),clipBias:.002,multisample:4,shader:MIR}); {const ob=r.onBeforeRender; r.onBeforeRender=(a,b,c)=>{const e=c.projectionMatrix.elements; e[8]*=-1; ob.call(r,a,b,c); e[8]*=-1}} r.position.copy(c); r.rotation.y=Math.PI; r.userData=u; o.g.add(r); o.mesh.push(r); (o.walls[u.wall]??=[]).push(r); o.mirror=r; continue}
   const b=new THREE.Box3().setFromBufferAttribute(n.geometry.attributes.position).applyMatrix4(n.matrixWorld),c=b.getCenter(new THREE.Vector3()),h=new THREE.Group(); h.position.copy(c); h.position.y=u.vis==='bed'&&!u.mv?b.min.y:c.y; n.position.sub(h.position); h.add(n); h.userData={...u,home:h.position.clone()}; n.matrixAutoUpdate=true;
   if(u.mat==='sheer') n.renderOrder=3; if(u.mat==='glass') n.renderOrder=2; if(u.mat==='view') o.view=h;
   o.g.add(h); o.mesh.push(n); if(u.wall) (o.walls[u.wall]??=[]).push(h); if(u.mv) o.move.push(h); if(u.vis) o.vis.push(h)}
  o.mats=await Promise.all(ms.values()); return o})(); rooms.set(st,pr); pr.catch(()=>rooms.delete(st)); return pr}
// толщина стен и пол, видны только в макете
const model=new THREE.Group(),tb=(c)=>new THREE.MeshBasicMaterial({color:c,toneMapped:false}); let caps={};
{const T=.14,e=.004,mk=(w,x0,y0,z0,x1,y1,z1)=>{const g=new THREE.BoxGeometry(x1-x0,z1-z0,y1-y0),m=new THREE.Mesh(g,['#d9d3ca','#d9d3ca','#f7f4ee','#cfc8be','#e2dcd3','#e2dcd3'].map(tb)); m.position.copy(V((x0+x1)/2,(y0+y1)/2,(z0+z1)/2)); model.add(m); if(w)(caps[w]??=[]).push(m)};
 mk('W',-T,-T,0,-e,D+.25,H); mk('E',W+e,-T,0,W+T,D+.25,H); const a=.68,b=W-.71; mk('N',0,D+e,0,a-.002,D+.25,H); mk('N',b+.002,D+e,0,W,D+.25,H); mk('N',a,D+e,0,b,D+.25,.82); mk('N',a,D+e,2.252,b,D+.25,H); mk('S',.952,-T,0,W,-e,H); mk('S',0,-T,2.053,.952,-e,H); mk('',-T,-T,-.16,W+T,D+.25,-.004);
 const c=document.createElement('canvas'); c.width=c.height=256; const x=c.getContext('2d'),g=x.createRadialGradient(128,128,50,128,128,128); g.addColorStop(0,'rgba(40,30,20,.42)'); g.addColorStop(1,'rgba(40,30,20,0)'); x.fillStyle=g; x.fillRect(0,0,256,256); const s=new THREE.Mesh(new THREE.PlaneGeometry(7.6,7.8),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),transparent:true,depthWrite:false})); s.rotation.x=-Math.PI/2; s.position.copy(V(W/2,D/2,-.17)); model.add(s)}
scene.add(model);
// ---------------------------------------------------------------- состояние: свет, диван, стиль
let bedK=0,eveK=0; const tweens=new Set();
function tween(ms,fn){return new Promise(r=>{const t={t0:performance.now(),ms:calm?1:ms,fn,r}; tweens.add(t)})}
function applyBed(){ if(!room) return; const k=bedK; for(const h of room.move){const u=h.userData,m=u.mv,t=u.g==='table'?step(k,0,.5):step(k,.12,.62); h.position.copy(u.home).addScaledVector(new THREE.Vector3(...m),t); if(u.vis==='bed') h.position.y=u.home.y-.165*(1-step(k,.5,.75)); if(u.g==='table') h.position.y=u.home.y+.10*Math.sin(Math.PI*t)}
 for(const h of room.vis){const u=h.userData; if(u.mv){h.visible=k>.1; continue} const s=u.vis==='sofa'?1-step(k,0,.22):step(k,.68,1); h.visible=s>.01; h.scale.setScalar(Math.max(.01,u.vis==='sofa'?s:.92+.08*s)); if(u.vis==='bed') h.scale.y=Math.max(.01,s)}}
function applyTime(){ if(!room) return; const e=eveK; for(const m of room.mats){const u=m.userData; if(u.eve){m.emissive.setRGB(...u.eve[1]); m.emissiveIntensity=u.eve[0]*e} if(u.led) m.color.setRGB(.8+(5.5-.8)*e,.78+(4.3-.78)*e,.74+(2.9-.74)*e); if(u.view) m.color.setRGB(1.55+(.045-1.55)*e,1.57+(.075-1.57)*e,1.58+(.19-1.58)*e); if(u.tv) m.emissiveIntensity=.40+.10*e}}
function setMix(k){const a=U.lmA.v,b=U.lmB.v; U.mAll.value=k; for(const [u,s] of [[U.mSofa,'sofa'],[U.mBed,'bed']]) u.value=a.bed===b.bed?k:(b.bed===s?1:0)}
const setLM=(s,x)=>{U['lm'+s].value=x.t; U['r'+s].value=x.r; U['lm'+s].v=x};
let job=0;
let slow=0; async function change(n){const id=++job,old={...S}; Object.assign(S,n); ui(); clearTimeout(slow); slow=setTimeout(()=>$('#busy').classList.add('on'),250);
 try{const [r,l,e]=await Promise.all([loadRoom(S.style),lm(S.style,S.time,S.bed),env(S.style,S.time)]); if(id!==job) return; clearTimeout(slow); $('#busy').classList.remove('on');
  if(!room||old.style!==S.style||room!==r){ if(room&&!calm){cv.style.opacity=0; await new Promise(q=>setTimeout(q,260)); if(id!==job) return}
   if(room) scene.remove(room.g); room=r; scene.add(r.g); setLM('A',l); setLM('B',l); setMix(1); bedK=S.bed==='bed'?1:0; eveK=S.time==='eve'?1:0; scene.environment=e; applyBed(); applyTime(); bg(); walls(); R.compile(scene,cam); touch(); cv.style.opacity=1}
  else{const cur=U.mAll.value>.5?U.lmB.v:U.lmA.v; setLM('A',cur); setLM('B',l); setMix(0); const b0=bedK,b1=S.bed==='bed'?1:0,e0=eveK,e1=S.time==='eve'?1:0,sw=b0!==b1; scene.environment=e;
   await tween(sw?2000:1100,k=>{ if(id!==job) return; const q=ease(k); setMix(sw?step(k,.15,.7):q); bedK=b0+(b1-b0)*k; eveK=e0+(e1-e0)*q; applyBed(); applyTime(); bg()})}
  warm()}catch(err){console.error(err); if(id!==job&&room) return; clearTimeout(slow); $('#busy').classList.remove('on'); if(id===job&&room){Object.assign(S,old); ui()} toast('Не загрузилось. Проверьте интернет и нажмите ещё раз.'); if(!room) throw err}}
let warmed=new Set(); function warm(){const s=S.style; if(warmed.has(s)) return; warmed.add(s); setTimeout(async()=>{try{await lm(s,'day','bed'); await lm(s,'eve','sofa'); await env(s,'eve'); await lm(s,'eve','bed')}catch{warmed.delete(s)}},900)}
function bg(){const c=new THREE.Color(STYLES[S.style].bg),n=new THREE.Color('#2b2724'); scene.background.copy(c).lerp(n,eveK*.86)}
// ---------------------------------------------------------------- камера
const orb=new OrbitControls(cam,cv); orb.enabled=false; orb.enableDamping=true; orb.dampingFactor=.07; orb.enablePan=false; orb.minDistance=3.2; orb.maxDistance=14; orb.minPolarAngle=.12; orb.maxPolarAngle=1.42; orb.target.copy(V(W/2,D/2,.9)); orb.autoRotateSpeed=.55; orb.addEventListener('change',touch); orb.addEventListener('start',()=>{orb.autoRotate=false});
const VIEWS={door:[[.46,.74,1.5],[2.25,2.62,.93]],sofa:[[2.85,2.0,1.16],[.2,2.05,1.0]],window:[[1.55,3.12,1.52],[2.05,.2,1.0]],desk:[[2.05,1.55,1.42],[.75,3.15,.95]],mirror:[[1.35,2.55,1.5],[1.62,.6,1.25]],bed:[[.62,.95,1.55],[2.55,2.55,.62]]};
const eye=new THREE.Vector3(),dirv=new THREE.Vector3(); let yaw=0,pitch=0,zoom=1,flying=false,vy=0,vp=0; const goal=new THREE.Vector3(); let walking=false;
const asp=()=>innerWidth/innerHeight;
function fov(){ if(S.mode==='plan') return 14; if(S.mode==='out') return 34; const a=asp(),v=2*Math.atan(Math.tan(THREE.MathUtils.degToRad(a<1?33:43))/a)*180/Math.PI; return clamp(v,50,a<1?84:66)/zoom}
const aim=()=>{dirv.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch)); cam.lookAt(eye.copy(cam.position).add(dirv))};
const angles=(p,t)=>{const d=t.clone().sub(p); return [Math.atan2(d.x,-d.z),Math.atan2(d.y,Math.hypot(d.x,d.z))]};
function pads(){if(innerWidth>=600&&innerHeight<=520) return {l:256,r:0,t:0,b:0}; const m=innerWidth>=900; return m?{l:352,r:0,t:0,b:0}:{l:0,r:0,t:60,b:Math.min(230,innerHeight*.28)}}
function offset(){const p=pads(),w=innerWidth,h=innerHeight,f=S.mode==='in'?.45:1; cam.setViewOffset(w,h,-(p.l-p.r)/2*f,(p.b-p.t)/2*f,w,h)}
function pose(){ // куда должна прийти камера в текущем режиме
 const p=pads(),uw=(innerWidth-p.l-p.r)/innerWidth,uh=(innerHeight-p.t-p.b)/innerHeight;
 if(S.mode==='in'){const [a,b]=VIEWS[S.view]||VIEWS.door,q=V(...a),t=V(...b),[y,i]=angles(q,t); return {q,y,i}}
 const f=THREE.MathUtils.degToRad(S.mode==='plan'?14:34)/2,fit=(w,h)=>Math.max(h/2/Math.tan(f)/uh,w/2/Math.tan(f)/asp()/uw);
 if(S.mode==='plan'){const d=fit(5.3,6.0); return {q:V(W/2,D/2-.03,d+H*.6),y:0,i:-Math.PI/2+1e-4}}
 const d=clamp(fit(5.6,5.2),6,14),a=-.62,e=.78,t=V(W/2,D/2,.9),q=t.clone().add(new THREE.Vector3(Math.sin(a)*Math.cos(e),Math.sin(e),Math.cos(a)*Math.cos(e)).multiplyScalar(d)),[y,i]=angles(q,t); orb.maxDistance=Math.max(14,d*1.5); return {q,y,i}}
let fly=0;
async function go(ms=1300){const id=++fly; flying=true; walking=false; vy=vp=0; orb.enabled=false; orb.autoRotate=false; const p0=cam.position.clone(),d0=cam.getWorldDirection(new THREE.Vector3()),y0=S._fresh?0:Math.atan2(d0.x,-d0.z),i0=Math.asin(clamp(d0.y,-1,1)),f0=cam.fov,t=pose(); if(S.mode!=='in') zoom=1; const f1=fov(); let dy=t.y-y0; dy=Math.atan2(Math.sin(dy),Math.cos(dy));
 await tween(ms,k=>{ if(id!==fly) return; const e=ease(k); cam.position.lerpVectors(p0,t.q,e); yaw=y0+dy*e; pitch=i0+(t.i-i0)*e; cam.fov=f0+(f1-f0)*e; aim(); offset(); cam.updateProjectionMatrix(); walls()});
 if(id!==fly) return; flying=false; if(S.mode==='out'){orb.enabled=true; orb.autoRotate=!calm; orb.update()} touch()}
function walls(){ if(!room) return; const p=cam.position,out=p.x<0||p.x>W||p.z>0||p.z<-D||p.y>H; const top=S.mode==='plan'&&p.y>H+2,hide={W:!top&&p.x<-.02,E:!top&&p.x>W+.02,S:!top&&p.z>.02,N:!top&&p.z<-D-.02,C:p.y>H+.02}; U.fill.value.set(hide.S?1:0,hide.W?1:0); S.time==='eve'?U.fillC.value.setRGB(.44,.32,.20):U.fillC.value.setRGB(.64,.555,.44);
 for(const w in room.walls) for(const h of room.walls[w]) if(!h.userData.vis) h.visible=!hide[w]; if(room.view) room.view.visible=!out; model.visible=out; for(const w in caps) for(const m of caps[w]) m.visible=!hide[w]; if(room.mirror) room.mirror.visible=!hide.S&&!top}
// где можно стоять
const blocked=(x,y)=>x<.28||x>3.12||y<.28||y>3.38||(y<.86&&x>.86)||(x<.62&&y>.95&&y<2.95)||(y>2.66&&x<1.8)||(x>(S.bed==='bed'?1.48:2.2)&&y>1.02);
function stand(x,y){let b=null,bd=9; for(let i=.3;i<3.15;i+=.07)for(let j=.3;j<3.4;j+=.07){ if(blocked(i,j)) continue; const d=Math.hypot(i-x,j-y); if(d<bd){bd=d;b=[i,j]}} return b}
const keys={}; addEventListener('keydown',e=>{ if(e.target.closest('input,textarea')) return; if(e.key==='Escape') return close(); if(/^(Arrow|[wasdцфыв]$)/i.test(e.key)&&S.mode==='in'&&!e.target.closest('[role=radiogroup],#views')){keys[e.key.toLowerCase()]=1; e.preventDefault(); touch()}}); addEventListener('keyup',e=>{delete keys[e.key.toLowerCase()]}); addEventListener('blur',()=>{for(const k in keys) delete keys[k]});
const pt=new Map(); let moved=0,pinch=0,down=0;
cv.addEventListener('pointerdown',e=>{pt.set(e.pointerId,[e.clientX,e.clientY]); cv.setPointerCapture(e.pointerId); moved=pt.size>1?99:0; down=performance.now(); pinch=0; vy=vp=0; $('#hint').classList.add('off')});
cv.addEventListener('pointermove',e=>{const a=pt.get(e.pointerId); if(!a) return; const dx=e.clientX-a[0],dy=e.clientY-a[1]; pt.set(e.pointerId,[e.clientX,e.clientY]); moved+=Math.abs(dx)+Math.abs(dy); if(S.mode!=='in'||flying) return;
 if(pt.size===2){const [p,q]=[...pt.values()],d=Math.hypot(p[0]-q[0],p[1]-q[1]); if(pinch) zoom=clamp(zoom*d/pinch,.85,2.6); pinch=d; cam.fov=fov(); cam.updateProjectionMatrix(); return touch()}
 if(moved<6) return; const s=cam.fov*Math.PI/180/innerHeight*1.15; yaw-=dx*s; pitch=clamp(pitch+dy*s,-1.25,1.2); vy=-dx*s; vp=dy*s; touch()});
const up=e=>{ if(!pt.has(e.pointerId)) return; pt.delete(e.pointerId); pinch=0; if(moved<8&&performance.now()-down<500&&e.type==='pointerup') tap(e.clientX,e.clientY)}; cv.addEventListener('pointerup',up); cv.addEventListener('pointercancel',up);
cv.addEventListener('wheel',e=>{ if(S.mode!=='in') return; e.preventDefault(); zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.85,2.6); cam.fov=fov(); cam.updateProjectionMatrix(); touch()},{passive:false});
const ray=new THREE.Raycaster();
function tap(x,y){ if(!room||flying) return; ray.setFromCamera(new THREE.Vector2(x/innerWidth*2-1,-(y/innerHeight)*2+1),cam); const L=room.mesh.filter(m=>m.visible&&(m.parent===room.g||m.parent.visible)&&!['sheer','glass','view'].includes(m.userData.mat)),h=ray.intersectObjects(L,false)[0]; if(!h) return close(); const g=h.object.userData.g,it=ITEMS.find(i=>i.g.includes(g));
 if(it&&!(g==='rug'&&S.mode==='in')) return card(it.id); close(); if(S.mode==='in'&&h.point.y<.1){const s=stand(h.point.x,-h.point.z); if(s){goal.copy(V(s[0],s[1],1.52)); walking=true; mark(null); touch()}}}
// ---------------------------------------------------------------- точки и размеры поверх сцены
const dots=ITEMS.map(i=>{const b=document.createElement('button'); b.className='dot'; b.setAttribute('aria-label',i.t); b.onclick=()=>card(i.id); $('#dots').append(b); return {i,b,p:V(...i.at)}});
const vv=new THREE.Vector3(),proj=p=>{vv.copy(p).project(cam); return [(vv.x+1)/2*innerWidth,(1-vv.y)/2*innerHeight,vv.z]};
let blockT=0; function overlay(now){const p=pads(),chk=now-blockT>220; if(chk) blockT=now;
 for(const d of dots){const q=d.p.clone(); if(d.i.id==='table') q.addScaledVector(new THREE.Vector3(.33,0,1.30),step(bedK,0,.5)); if(d.i.id==='sofa') q.x-=.45*bedK; const [x,y,z]=proj(q); let on=S.mode!=='plan'&&!flying&&z<1&&x>p.l+14&&x<innerWidth-14&&y>70&&y<innerHeight-(p.b||84)-(p.b?60*(S.mode==='in'):0)-6;
  if(on&&chk&&room){ray.set(cam.position,vv.copy(q).sub(cam.position).normalize()); const L=q.distanceTo(cam.position),h=ray.intersectObjects(room.mesh.filter(m=>m.isMesh&&m.visible&&m.parent.visible&&!['sheer','glass','view'].includes(m.userData.mat)),false)[0]; d.ok=!h||h.distance>L-.35} d.b.classList.toggle('on',!!(on&&d.ok)); d.b.style.transform=`translate(${x}px,${y}px)`}
 const s=$('#dim'); s.classList.toggle('on',S.mode==='plan'&&!flying); if(S.mode==='plan'&&!flying) dims(s)}
let dimKey=''; function dims(s){const k=[innerWidth,innerHeight,S.bed,cam.position.y.toFixed(2)].join(); if(k===dimKey) return; dimKey=k; s.setAttribute('viewBox',`0 0 ${innerWidth} ${innerHeight}`); let h=''; {const [hx,hy]=proj(V(.875,-.1,H)),[cx]=proj(V(.075,-.1,H)),r=hx-cx; h=`<path class="door" d="M${hx} ${hy}V${hy+r}A${r} ${r} 0 0 1 ${cx} ${hy}"/>`} const P=(x,y,z=H)=>proj(V(x,y,z)),L=(a,b,t,o={})=>{const [x0,y0]=P(a[0],a[1],o.z??H),[x1,y1]=P(b[0],b[1],o.z??H),v=Math.abs(x1-x0)<Math.abs(y1-y0),q=5; h+=`<path class="${o.c||''}" d="M${x0} ${y0}L${x1} ${y1}M${x0-(v?q:0)} ${y0-(v?0:q)}l${v?2*q:0} ${v?0:2*q}M${x1-(v?q:0)} ${y1-(v?0:q)}l${v?2*q:0} ${v?0:2*q}"/>`; const mx=(x0+x1)/2,my=(y0+y1)/2,w=t.length*7.4+12; h+=`<g class="${o.c||''}" transform="translate(${mx} ${my})"><rect x="${-w/2}" y="-11" width="${w}" height="22" rx="6"/><text dy="4.6">${t}</text></g>`};
 const o=.36,o2=.70; L([0,D+o2],[W,D+o2],'3,37'); L([0,D+o],[.68,D+o],'0,68'); L([.68,D+o],[W-.71,D+o],'окно 1,98'); L([W-.71,D+o],[W,D+o],'0,71'); L([W+o,0],[W+o,D],'3,58'); L([.95,-o],[W,-o],'2,42'); L([.075,-o],[.875,-o],'дверь 0,80');
 const f={c:'in',z:.9}; if(S.bed==='bed'){L([1.68,2.35],[3.15,2.35],'1,47',f); L([2.95,1.32],[2.95,3.32],'2,00',f); L([.44,2.1],[1.68,2.1],'проход 1,24',f)} else{L([2.95,1.18],[2.95,3.46],'2,28',f); L([.44,1.35],[2.40,1.35],'1,96',f)} L([1.0,.32],[W,.32],'шкаф 2,37',{c:'in',z:H});
  s.innerHTML=h}
// ---------------------------------------------------------------- интерфейс
const euro=n=>n.toLocaleString('ru-RU',{minimumFractionDigits:Number.isInteger(n)?0:2})+' €',by=(o)=>o==null?'':typeof o==='string'?o:o[S.style]??o.all??'';
const exs=i=>(i.ex[S.style]||i.ex.all||[]).map(k=>EX[k]);
const exHTML=L=>L.map(([n,d,p,u])=>`<li><a href="${u}" target="_blank" rel="noopener"><b>${n}</b><span>${d}</span></a>${p?`<em>${euro(p)}</em>`:'<em class="q">цена на сайте</em>'}</li>`).join('');
const itemHTML=i=>`<p>${by(i.p)}</p>${exs(i).length?`<h4>Что подойдёт по размеру</h4><ul class="ex">${exHTML(exs(i))}</ul>`:''}${by(i.q)?`<p class="note">${by(i.q)}</p>`:''}`;
function card(id){const i=ITEMS.find(q=>q.id===id); $('#side').innerHTML=`<header><div><h2 id="sideT" tabindex="-1">${i.t}</h2><p class="d">${by(i.d)}</p></div><button class="x" aria-label="Закрыть">✕</button></header><div class="body">${itemHTML(i)}</div>`; open(); $('#side').dataset.id=id; for(const d of dots) d.b.classList.toggle('sel',d.i.id===id)}
function list(){const st=STYLES[S.style],first=ITEMS.flatMap(i=>(i.id==='desk'?exs(i):exs(i).filter(e=>e[2]).slice(0,1))).filter(e=>e[2]),sum=first.reduce((a,e)=>a+e[2],0); $('#side').innerHTML=`<header><div><h2 id="sideT" tabindex="-1">${st.n}</h2><p class="d">${st.s}</p></div><button class="x" aria-label="Закрыть">✕</button></header><div class="body"><p>${st.p}</p><div class="pal">${st.c.map(([n,c])=>`<div><i style="background:${c}"></i><b>${n}</b><span>${c}</span></div>`).join('')}</div><div class="sum"><b>${Math.round(sum/10)*10} €</b><span>примерно стоит основа: диван, шкаф, тумба, стол, стул, столик, ковёр, тюль${S.style==='linen'?', люстра':''}. Без доставки, краски, антресоли, стеновой панели и остальных светильников.</span></div>${ITEMS.map(i=>`<details><summary><b>${i.t}</b><span>${by(i.d)}</span></summary>${itemHTML(i)}</details>`).join('')}<p class="note">Цены со страниц IKEA Германия, 28.12.2026. Вещи по ссылкам подобраны по размеру и духу, на картинке они нарисованы не один в один. Перед заказом перемерьте комнату рулеткой: левый простенок у окна на наброске переписан, взято 0,68 м.</p></div>`; open(); $('#side').dataset.id='list'; for(const d of dots) d.b.classList.remove('sel')}
let back=null; function open(){ $('#hint').classList.add('off'); if(!$('#side').classList.contains('on')) back=document.activeElement; $('#side').classList.add('on'); $('#side').inert=false; $('#side .x').onclick=close; $('#side .body').scrollTop=0; $('#sideT').focus({preventScroll:true})}
function close(){ if(!$('#side').classList.contains('on')) return; $('#side').classList.remove('on'); $('#side').inert=true; for(const d of dots) d.b.classList.remove('sel'); if(back&&back.isConnected&&back!==document.body) back.focus({preventScroll:true})}
let tt; function toast(t){const e=$('#toast'); e.textContent=t; e.classList.add('on'); clearTimeout(tt); tt=setTimeout(()=>e.classList.remove('on'),4200)}
const mark=v=>{S.view=v; $$('#views button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===v))};
function ui(){document.body.dataset.m=S.mode; document.documentElement.style.setProperty('--a',STYLES[S.style].a); for(const k of ['style','time','bed','mode']) $$(`[data-${k}]`).forEach(b=>b.setAttribute('aria-checked',b.dataset[k]===S[k])); $('#views').classList.toggle('off',S.mode!=='in'); document.body.dataset.mode=S.mode}
$$('[role=radiogroup]').forEach(g=>{const B=[...g.querySelectorAll('[role=radio]')]; g.addEventListener('keydown',e=>{const d={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key]; if(!d) return; e.preventDefault(); const n=B[(B.indexOf(document.activeElement)+d+B.length)%B.length]; n.focus(); n.click()})});
$$('[data-style]').forEach(b=>b.onclick=()=>{ if(b.dataset.style!==S.style) change({style:b.dataset.style}).then(()=>{const id=$('#side').dataset.id; if($('#side').classList.contains('on')) id==='list'?list():card(id)})});
$$('[data-time]').forEach(b=>b.onclick=()=>b.dataset.time!==S.time&&change({time:b.dataset.time}));
$$('[data-bed]').forEach(b=>b.onclick=()=>{ if(b.dataset.bed===S.bed) return; close(); const c=change({bed:b.dataset.bed}); if(S.mode==='in'){mark(S.bed==='bed'?'bed':'door'); go(1500)} return c});
$$('[data-mode]').forEach(b=>b.onclick=()=>{ if(b.dataset.mode===S.mode) return; S.mode=b.dataset.mode; close(); if(S.mode==='in') mark(S.bed==='bed'?'bed':'door'); ui(); dimKey=''; go(1600); $('#hint').textContent=HINT[S.mode]; $('#hint').classList.remove('off')});
const HINT={in:'Ведите по экрану, чтобы осмотреться. Нажмите на пол, чтобы подойти',out:'Крутите макет. Нажмите на мебель, чтобы узнать размеры',plan:'Все размеры в метрах'};
$$('#views button').forEach(b=>b.onclick=()=>{mark(b.dataset.v); zoom=1; go(1200)}); $('#open').onclick=()=>$('#side').classList.contains('on')&&$('#side').dataset.id==='list'?close():list();
// ---------------------------------------------------------------- цикл
let last=performance.now(),slowN=0;
function frame(now){requestAnimationFrame(frame); const dt=Math.min(.05,(now-last)/1000),raw=now-last; last=now; if(document.hidden||!room) return;
 for(const t of [...tweens]){const k=clamp((now-t.t0)/t.ms,0,1); t.fn(k); touch(); if(k===1){tweens.delete(t); t.r()}}
 if(S.mode==='in'&&!flying){const f=(keys.arrowup||keys.w||keys['ц']?1:0)-(keys.arrowdown||keys.s||keys['ы']?1:0),r=(keys.d||keys['в']?1:0)-(keys.a||keys['ф']?1:0),q=(keys.arrowright?1:0)-(keys.arrowleft?1:0); if(q){yaw+=q*1.5*dt; touch()}
  if(f||r){walking=false; const sx=Math.sin(yaw)*f+Math.cos(yaw)*r,sy=Math.cos(yaw)*f-Math.sin(yaw)*r,l=Math.hypot(sx,sy)||1,nx=cam.position.x+sx/l*1.3*dt,ny=-cam.position.z+sy/l*1.3*dt,ox=cam.position.x,oy=-cam.position.z; if(!blocked(nx,ny)||blocked(ox,oy)){cam.position.x=nx;cam.position.z=-ny}else if(!blocked(nx,oy))cam.position.x=nx; else if(!blocked(ox,ny))cam.position.z=-ny; cam.position.x=clamp(cam.position.x,.2,W-.2); cam.position.z=clamp(cam.position.z,-D+.2,-.2); cam.position.y+=(1.52-cam.position.y)*Math.min(1,dt*4); mark(null); touch()}
  if(walking){const d=goal.distanceTo(cam.position); cam.position.lerp(goal,1-Math.exp(-dt*3.4)); if(d<.01) walking=false; touch()}
  if(!pt.size&&(Math.abs(vy)>1e-4||Math.abs(vp)>1e-4)){yaw+=vy; pitch=clamp(pitch+vp,-1.25,1.2); const q=Math.exp(-dt*6); vy*=q; vp*=q; touch()} aim()}
 if(S.mode==='out'&&!flying){orb.update(dt); walls()}
 if(dirty>0){R.render(scene,cam); overlay(now); dirty--; if(raw>42&&raw<400){if(++slowN>40&&ratio>1){ratio=Math.max(1,ratio-.35); R.setPixelRatio(ratio); slowN=0; touch()}}else slowN=Math.max(0,slowN-1)} else if(now-blockT>220&&!flying) overlay(now)}
function size(){R.setSize(innerWidth,innerHeight,false); if(room?.mirror){const m=mirSize(); room.mirror.getRenderTarget().setSize(m.textureWidth,m.textureHeight)} cam.aspect=asp(); if(!flying){cam.fov=fov(); offset(); if(S.mode==='plan'){const t=pose(); cam.position.copy(t.q); yaw=t.y; pitch=t.i; aim()}} cam.updateProjectionMatrix(); dimKey=''; touch()}
addEventListener('resize',size); document.addEventListener('visibilitychange',touch); cv.addEventListener('webglcontextlost',e=>{e.preventDefault(); toast('Видеокарта прервала показ. Обновите страницу.')});
(async()=>{try{const m=await (await fetch('manifest.json')).json(); SIZE=m.size; MATS=await (await fetch('styles.json')).json(); const t=pose(); cam.position.copy(t.q); yaw=t.y; pitch=t.i; size(); aim(); ui(); mark('door'); await change({}); touch(); requestAnimationFrame(frame); setTimeout(()=>{document.body.classList.add('ready'); touch(); setTimeout(()=>$('#hint').classList.add('off'),9000)},120)}catch(e){console.error(e); $('#load p').textContent='3D не загрузилось. Обновите страницу или откройте её в Chrome или Safari.'; $('#bar').hidden=true}})();
globalThis.room3d={S,cam,U,R,go,change,card,list,close,mark,scene,get yaw(){return yaw},look(p,t){const q=V(...p),[y,i]=angles(q,V(...t)); cam.position.copy(q); yaw=y; pitch=i; aim(); touch()}};
