import * as T from './vendor/three.module.js';
const $=id=>document.getElementById(id), stage=$('stage');
let renderer;
try {renderer=new T.WebGLRenderer({alpha:true,antialias:true});} catch(e){$('error').style.display='block';$('error').textContent='WebGL is unavailable. Please open this preview in Brave with graphics acceleration enabled.';throw e;}
renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.15;stage.prepend(renderer.domElement);
const scene=new T.Scene(),camera=new T.PerspectiveCamera(33,1,.1,100);camera.position.set(0,0,12);
scene.add(new T.HemisphereLight(0xffffff,0x7e5268,3));
for(const [color,power,pos] of [[0xffffff,65,[-4,6,6]],[0xff9c6b,35,[5,2,2]],[0xc9c4ff,45,[-3,-1,-3]]]){const l=new T.PointLight(color,power);l.position.set(...pos);scene.add(l);}
function rounded(w,h,r){const s=new T.Shape(),x=-w/2,y=-h/2;s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;}
function slab(w,h,r,depth,material){const geo=new T.ExtrudeGeometry(rounded(w,h,r),{depth,bevelEnabled:true,bevelSegments:4,steps:1,bevelSize:.025,bevelThickness:.025,curveSegments:16});geo.translate(0,0,-depth/2);return new T.Mesh(geo,material);}
const phone=new T.Group();scene.add(phone);
const metal=new T.MeshPhysicalMaterial({color:0x8f8583,metalness:.85,roughness:.26,clearcoat:1});
phone.add(slab(2.35,5.03,.32,.19,metal));
const black=new T.MeshPhysicalMaterial({color:0x111015,metalness:.25,roughness:.2,clearcoat:1});
const bezel=slab(2.29,4.97,.30,.035,black);bezel.position.z=.113;phone.add(bezel);
const back=slab(2.27,4.95,.30,.025,new T.MeshPhysicalMaterial({color:0x30292c,metalness:.4,roughness:.3}));back.position.z=-.12;phone.add(back);
// Rounded screen geometry has explicit planar UVs so the screenshot stays undistorted.
const sw=2.18,sh=sw*2622/1206,sg=new T.ShapeGeometry(rounded(sw,sh,.245),24),uv=sg.attributes.uv,pos=sg.attributes.position;
for(let i=0;i<uv.count;i++)uv.setXY(i,(pos.getX(i)+sw/2)/sw,(pos.getY(i)+sh/2)/sh);
const loader=new T.TextureLoader();const tex=loader.load('./screen.png',()=>{$('status').textContent='Ready · Actual Cuevo welcome screen';},undefined,()=>{$('status').textContent='Screen failed to load. Refresh to retry.';});tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=renderer.capabilities.getMaxAnisotropy();
const display=new T.Mesh(sg,new T.MeshBasicMaterial({map:tex,toneMapped:false}));display.position.z=.164;phone.add(display);
for(const [x,y,h] of [[-1.19,1.15,.32],[-1.19,.6,.5],[-1.19,-.08,.5],[1.19,.55,.8]]){const b=new T.Mesh(new T.BoxGeometry(.045,h,.075),metal);b.position.set(x,y,0);phone.add(b);}
const lensmat=new T.MeshPhysicalMaterial({color:0x070d19,metalness:.5,roughness:.12,clearcoat:1});
for(const [x,y] of [[-.73,1.95],[-.13,1.95],[-.73,1.32]]){const l=new T.Mesh(new T.CylinderGeometry(.22,.22,.09,40),metal);l.rotation.x=Math.PI/2;l.position.set(x,y,-.2);phone.add(l);const glass=new T.Mesh(new T.CircleGeometry(.17,40),lensmat);glass.rotation.y=Math.PI;glass.position.set(x,y,-.249);phone.add(glass);}
function vinyl(x,y,z,r){const group=new T.Group();const disc=new T.Mesh(new T.CylinderGeometry(r,r,.055,80),new T.MeshStandardMaterial({color:0x581564,roughness:.3,metalness:.3}));disc.rotation.x=Math.PI/2;group.add(disc);for(let k=0;k<6;k++){const ring=new T.Mesh(new T.TorusGeometry(r*(.57+k*.065),.004,6,80),new T.MeshBasicMaterial({color:0x954897}));ring.position.z=.03;group.add(ring);}const label=new T.Mesh(new T.CircleGeometry(r*.29,48),new T.MeshStandardMaterial({color:0xffc18b}));label.position.z=.035;group.add(label);const hole=new T.Mesh(new T.CircleGeometry(.045,20),black);hole.position.z=.04;group.add(hole);group.position.set(x,y,z);scene.add(group);return group;}
const records=[vinyl(-2.5,.9,-1,.75),vinyl(2.9,-1.6,-.6,.48)];
// Transparent contact shadow sits behind the phone, rather than a hard backdrop.
const sc=document.createElement('canvas');sc.width=256;sc.height=256;const cx=sc.getContext('2d'),grad=cx.createRadialGradient(128,128,0,128,128,128);grad.addColorStop(0,'rgba(48,20,26,.25)');grad.addColorStop(1,'rgba(48,20,26,0)');cx.fillStyle=grad;cx.fillRect(0,0,256,256);const shadow=new T.Mesh(new T.PlaneGeometry(4,1.1),new T.MeshBasicMaterial({map:new T.CanvasTexture(sc),transparent:true,depthWrite:false}));shadow.position.set(1,-2.85,-1);scene.add(shadow);
let time=0,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,last=performance.now(),drag=false,startX=0,startY=0,rx=0,ry=0,zoom=0;
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),ease=t=>1-(1-clamp(t))**3,lerp=(a,b,t)=>a+(b-a)*t;
function resize(){const w=stage.clientWidth,h=stage.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();}new ResizeObserver(resize).observe(stage);
function playLabel(){$('play').textContent=playing?'❚❚ Pause':'▶ Play';$('play').setAttribute('aria-label',playing?'Pause animation':'Play animation');}
$('play').onclick=()=>{if(time>=5)time=0;playing=!playing;playLabel();};$('replay').onclick=()=>{time=0;rx=ry=0;zoom=0;$('angle').value=0;playing=true;playLabel();};$('timeline').oninput=e=>{time=+e.target.value;playing=false;playLabel();};$('mode').onchange=()=>{time=0;rx=ry=0;playing=true;playLabel();};$('angle').oninput=e=>{$('angleValue').textContent=e.target.value+'°';};$('type').onchange=e=>{$('copy').style.display=e.target.checked?'':'none';};
document.querySelectorAll('[data-theme]').forEach(b=>b.onclick=()=>{document.querySelectorAll('[data-theme]').forEach(n=>n.classList.toggle('active',n===b));const dark=b.dataset.theme==='dark',lav=b.dataset.theme==='lavender';stage.style.background=dark?'radial-gradient(ellipse at 65% 35%,#513044,transparent 65%),#18151e':lav?'radial-gradient(ellipse at 65% 35%,#d7c5f5,transparent 65%),#f5f0ff':'radial-gradient(ellipse at 67% 35%,#ffe1d5,transparent 58%),#faf6f0';stage.style.color=dark?'#fff5ee':'#292027';});
renderer.domElement.onpointerdown=e=>{drag=true;startX=e.clientX;startY=e.clientY;renderer.domElement.setPointerCapture(e.pointerId);};renderer.domElement.onpointermove=e=>{if(!drag)return;ry+=(e.clientX-startX)*.008;rx+=(e.clientY-startY)*.006;startX=e.clientX;startY=e.clientY;};renderer.domElement.onpointerup=()=>drag=false;renderer.domElement.onpointercancel=()=>drag=false;renderer.domElement.addEventListener('wheel',e=>{e.preventDefault();zoom=clamp(zoom+e.deltaY*.004,-3,4);},{passive:false});
function frame(now){const dt=Math.min((now-last)/1000,.05);last=now;if(playing){time+=dt*+$('speed').value;if(time>5){if($('loop').checked)time%=5;else{time=5;playing=false;playLabel();}}}const p=ease(time/3.9),mode=$('mode').value,narrow=camera.aspect<1;
phone.position.set(narrow?.45:lerp(1.7,1.25,p),lerp(-.55,.03,p),0);phone.rotation.set(lerp(.24,-.025,p)+rx,lerp(-1.05,-.14,p)+ry+(+$('angle').value)*Math.PI/180,lerp(-.25,.045,p));phone.scale.setScalar(lerp(.78,1,p));
camera.position.z=12+zoom;
if(mode==='orbit'){phone.rotation.y=-.55+time*.24+ry;phone.rotation.z=.04;phone.rotation.x=.05+rx;}
if(mode==='detail'){camera.position.z=lerp(7.6,10.8,p)+zoom;phone.rotation.y=lerp(-.5,.05,p)+ry;phone.position.y=lerp(-1.1,0,p);}
records.forEach((r,i)=>{r.visible=$('props').checked;r.rotation.z=time*(i?-.4:.3);r.rotation.y=Math.sin(time*.7+i)*.16;r.position.y=(i?-1.6:.9)+Math.sin(time*1.3+i)*.09;});
$('copy').style.opacity=String(ease((time-.3)/1.4));$('copy').style.transform=`translateY(${(1-ease((time-.3)/1.4))*22}px)`;$('timeline').value=time;$('time').textContent=`${time.toFixed(2)} / 5.00 s`;renderer.render(scene,camera);requestAnimationFrame(frame);}
playLabel();requestAnimationFrame(frame);
