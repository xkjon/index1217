/* Windowside Lab. Canvas handles visuals; core.js owns all economic state. */
(async function(){
'use strict';
const $=id=>document.getElementById(id),C=BobaCore,{Engine,Bodies,Body,Composite,Events}=Matter;
const canvas=$('game'),ctx=canvas.getContext('2d'),W=390,H=510,STEP=1000/60,KEY='boba.windowside.v3',BACKUP=KEY+'.backup';
const ASSETS={bg:'cafe',plain:'plain',brown:'brown',twin:'twin',taro:'taro',cloud:'cloud',berry:'berry',ice:'ice',gold:'gold'};
const images={};
try{await Promise.all(Object.entries(ASSETS).map(([key,name])=>new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>{images[key]=img;resolve();};img.onerror=()=>reject(new Error(name));img.src=''+name+'.webp';})));}catch(e){$('loadMessage').textContent='有一张素材没能到店（'+e.message+'）。请确认 optimized 文件夹完整后重新加载。';$('retryBtn').hidden=false;return;}
let raw=null,storageOK=true,restoreWarning=false;
try{raw=localStorage.getItem(KEY);}catch{storageOK=false;}
let state=C.restore(raw,Date.now());
if(raw&&!state){try{state=C.restore(localStorage.getItem(BACKUP),Date.now());}catch{}restoreWarning=true;}
state=state||C.fresh(Date.now());
if(!raw&&matchMedia('(prefers-reduced-motion: reduce)').matches)state.settings.motion=false;
const away=C.offline(state,Date.now());
const engine=Engine.create({enableSleeping:true});engine.gravity.y=.52;engine.positionIterations=8;engine.velocityIterations=6;
const physical=new Map(),particles=[],flying=[],boundsLeft=[[101,83],[145,85],[245,89],[345,97],[388,104],[412,114],[418,130]],boundsRight=boundsLeft.map(([y,x])=>[y,W-x]);
const pointer={id:null,mode:null,x:0,y:0,lastX:0,lastY:0,originX:0,originY:0,downAt:0,moved:false};
const straw={x:247,y:216,dragging:false},STRAW_LEN=150,SIP_R=24,STRAW_PULL_R=58,STIR_R=200;let autoHarvest=false,deliverList=[],shake=0,toastTimer,frame=0,acc=0,lastFrame=0,nowSim=0,saveTimer=0,paused=false,otherTab=false,hasInteracted=false,combo=0,lastSoundAt=0,freeFallUntil=0;
const flow={x:0,y:0,swirl:0,trail:[]};
let savedText='',audioCtx=null,photoURL=null,lastBubble=0,mergeShow=null,lastStirAt=-1e9;
// 首次进入的 3 步轻气泡引导：只给新存档看，不锁操作
let onboardingStep=0,onboardHideTimer=0;
const ONBOARD_TEXTS=['轻轻搅一搅杯子，或点点小团子打招呼吧','点开「加料台」，选个口味让原味小粉圆变身吧','按订单拖吸管，或点「收获一杯」交单赚金币'];
const stick=new Map();
// 拎起小团子：长按计时器 + 当前被拎起的那颗（同一时刻只允许一颗）
let holdTimer=0,liftBody=null;
const LIFT_LINES=['哇，被举高高啦！','轻一点呀~','快放我回奶茶里！','这里好高呀…','晃呀晃，好舒服'];
// ---------- P1-B 桌边独立伙伴：画在杯外左下角木桌上，不进入物理世界，也永远不会被吸管吸走 ----------
const BUDDY={x:68,y:356,phase:Math.random()*6.28,hopT:-1,wob:0,blink:3600,blinkT:0,lastAt:0,lastLine:-1,blush:0,cheerAt:-1e9,lastShop:-1,dutySaid:false,dutyOnCache:null,heartAt:-1e9};
// 手机端 canvas 放大 1.22 后两侧会被裁掉：记录逻辑坐标下的可视范围，姓名牌据此向内收
const VIS={l:0,r:390};
const BUDDY_LINES=['今天辛苦啦，慢慢搅一杯吧~','我在桌边守着你呢','慢慢来，珍珠不着急长大','你忙你的，我替你看着这杯','要不要一起发会儿呆？','杯里的都是我的小分身，别担心'];
const DUTY_LINE='今天轮到我当值日热卖店长啦！好运悄悄加倍咯~';
// 亲密度统一走 per-pearl Lv.1~Lv.5；不传品种时看当前值班店长
const buddyLevel=(type)=>C.intimacyLevel(state,type||state.buddy.type);
// 午后生态缸：窗光暖金微尘 + 杯底细小气泡 + 静置小动作（全部是柔和连续的变化，不施加任何冲量）
const motes=Array.from({length:10},()=>({x:24+Math.random()*342,y0:14+Math.random()*70,span:120+Math.random()*80,vy:.008+Math.random()*.012,dx:8+Math.random()*16,off:Math.random()*1000,ph:Math.random()*6.28,a:.05+Math.random()*.06,r:.8+Math.random()*1.4}));
const microBubbles=[];let nextBubbleAt=1800,idleCueAt=5200;
function bound(points,y){if(y<=points[0][0])return points[0][1];for(let i=1;i<points.length;i++){if(y<=points[i][0]){const [y0,x0]=points[i-1],[y1,x1]=points[i];return x0+(x1-x0)*(y-y0)/(y1-y0);}}return points[points.length-1][1];}
function innerBounds(y,r){const left=bound(boundsLeft,y)+r*1.12+2;return [left,W-left];}
function addWall(x1,y1,x2,y2){const len=Math.hypot(x2-x1,y2-y1);Composite.add(engine.world,Bodies.rectangle((x1+x2)/2,(y1+y2)/2,len+4,8,{isStatic:true,angle:Math.atan2(y2-y1,x2-x1),friction:.06,restitution:.3}));}
for(const points of [boundsLeft,boundsRight])for(let i=1;i<points.length;i++)addWall(points[i-1][1],points[i-1][0],points[i][1],points[i][0]);
addWall(140,421,250,421);addWall(72,98,318,98);
function newBody(p,index){const cfg=C.TYPES[p.type],r=cfg.r;const x=117+(index%4)*51,y=148+Math.floor(index/4)*44;const b=Bodies.circle(x,y,r,{restitution:.16,friction:.02,frictionAir:.032,density:.002,sleepThreshold:120});b.pearlId=p.id;b.speciesKey=p.type;b.r=r;b.pop=0;b.squash=0;b.squashVel=0;b.squashAng=0;b.squashCd=0;b.blink=3200+Math.random()*2800;b.blinkT=0;b.seed=Math.random()*6.28;b.near=0;b.sleep=0;b.idle=0;b.crowd=0;b.locked=false;b.glow=0;b.blush=0;b.swayBoost=0;b.fx=null;b.tiltAt=-1e9;b.tiltAmp=0;b.mature=p.age>=C.GROW_MS;physical.set(p.id,b);Composite.add(engine.world,b);return b;}
function syncBodies(){const ids=new Set(state.pearls.map(p=>p.id));for(const [id,b]of physical){if(!ids.has(id)){Composite.remove(engine.world,b);physical.delete(id);}}for(const [i,p]of state.pearls.entries()){let b=physical.get(p.id);if(!b)b=newBody(p,i);const cfg=C.TYPES[p.type];if(b.speciesKey!==p.type||b.r!==cfg.r){Body.scale(b,cfg.r/b.r,cfg.r/b.r);b.r=cfg.r;b.speciesKey=p.type;b.pop=.22;b.blinkT=0;b.mature=p.age>=C.GROW_MS;}}}
syncBodies();
Events.on(engine,'collisionStart',e=>{for(const pair of e.pairs){const a=pair.bodyA,b=pair.bodyB;
 // QQ 果冻：只有相对撞击速度 > 1.2 才压一次，幅度上限 0.075，每颗 180ms 冷却，避免白珠一直被压扁
 const nv=pair.collision?pair.collision.normal:{x:1,y:0},hit=Math.hypot(a.velocity.x-b.velocity.x,a.velocity.y-b.velocity.y);
 if(state.settings.motion&&hit>1.2){const ang=Math.atan2(nv.y,nv.x),amp=Math.min(.075,.03+hit*.016);for(const x of [a,b])if(x.pearlId&&nowSim>=(x.squashCd||0)){x.squash=Math.max(x.squash,amp);x.squashAng=ang;x.squashVel=0;x.squashCd=nowSim+180;}}
 if(state.settings.motion){let impact=0;for(const x of [a,b])if(x.pearlId){const speed=Math.hypot(x.velocity.x,x.velocity.y);x.pop=Math.min(.09,speed*.02);impact=Math.max(impact,speed);}if(impact>1.5&&nowSim-lastBubble>160){lastBubble=nowSim;sound('bubble');}}
 stickPair(a,b);}});
function notify(text){$('toast').textContent=text;$('toast').classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('show'),3000);}
/* ---------- 音频：全程序化合成，睡前助眠级柔化（低频 + 低通，绝无高频蜂鸣） ---------- */
const AUDIO={master:null,swirl:null,ambient:null,pink:null,ready:false,bgm:null,bgmFade:0,codePlaying:false};
let swirlTick=-1e9;
// 粉红噪声缓冲：搅拌水声与背景底噪共用；循环点做 0.5 秒交叉淡化，不会有“咔哒”
function pinkBuffer(ac){
 if(AUDIO.pink&&AUDIO.pink.sampleRate===ac.sampleRate)return AUDIO.pink;
 const sr=ac.sampleRate,total=Math.floor(sr*3),fade=Math.floor(sr*.5),len=total-fade,raw=new Float32Array(total);
 let b0=0,b1=0,b2=0,b3=0,b4=0,b5=0,b6=0;
 for(let i=0;i<total;i++){const w=Math.random()*2-1;b0=.99886*b0+w*.0555179;b1=.99332*b1+w*.0750759;b2=.969*b2+w*.153852;b3=.8665*b3+w*.3104856;b4=.55*b4+w*.5329522;b5=-.7616*b5-w*.016898;raw[i]=(b0+b1+b2+b3+b4+b5+b6+w*.5362)*.11;b6=w*.115926;}
 const buf=ac.createBuffer(1,len,sr),d=buf.getChannelData(0);d.set(raw.subarray(0,len));
 for(let i=0;i<fade;i++){const k=i/fade;d[i]=raw[i]*k+raw[len+i]*(1-k);}
 AUDIO.pink=buf;return buf;
}
function ensureAudio(){if(!audioCtx){try{audioCtx=new(window.AudioContext||window.webkitAudioContext)();}catch{return null;}}if(audioCtx.state!=='running')audioCtx.resume();
 if(!AUDIO.ready){const ac=audioCtx,m=ac.createGain();m.gain.value=1;m.connect(ac.destination);AUDIO.master=m;
  // 搅拌涟漪：极轻温水声，低通 300~520Hz，几乎没有高频沙沙，只留柔软的水体摩擦感
  const s=ac.createBufferSource();s.buffer=pinkBuffer(ac);s.loop=true;const lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=320;lp.Q.value=.8;const g=ac.createGain();g.gain.value=.0001;
  s.connect(lp);lp.connect(g);g.connect(m);s.start();AUDIO.swirl={src:s,lp,gain:g};AUDIO.ready=true;}
 return audioCtx;}
// 午后轻柔纯音乐：Fmaj7 / Cmaj7 的慢速暖调分解和弦（F3-A3-C4-E4 与 C3-G3-B3-D4）
// 全部走 sine + 少量 triangle，并统一过 800Hz 低通：没有任何高频风铃/金属泛音，只剩窗边发呆的暖意
const ARP_CHORDS=[[174.61,220,261.63,329.63],[130.81,196,246.94,293.66]];
const ARP_ORDER=[0,1,2,3,2,1];
let arpTimer=0,arpIdx=0;
// 背景音专用总线：一次建好，音量克制在 0.045
function ambientChain(ac){
 if(!AUDIO.ambientBus){const bus=ac.createGain(),lp=ac.createBiquadFilter();
  bus.gain.value=.0001;lp.type='lowpass';lp.frequency.value=800;lp.Q.value=.5;
  lp.connect(bus);bus.connect(AUDIO.master);AUDIO.ambientBus=bus;AUDIO.ambientLp=lp;AUDIO.chord=bus;}
 return AUDIO.ambientLp;
}
// 每 1.3~1.8 秒只弹一个单音：长淡入 0.15s + 长余韵 2.4s
function playArpNote(){
 if(!audioCtx||!state.settings.ambient||paused||otherTab||audioCtx.state!=='running')return;
 const ac=audioCtx,lp=ambientChain(ac),t=ac.currentTime+.05;
 const chord=ARP_CHORDS[Math.floor(arpIdx/ARP_ORDER.length)%2],f=chord[ARP_ORDER[arpIdx++%ARP_ORDER.length]];
 for(const [wave,amp] of [['sine',.58],['triangle',.12]]){
  const o=ac.createOscillator(),g=ac.createGain();o.type=wave;o.frequency.value=f;
  g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(amp,t+.15);g.gain.setValueAtTime(amp,t+.45);
  g.gain.exponentialRampToValueAtTime(.0001,t+2.4);
  o.connect(g);g.connect(lp);o.start(t);o.stop(t+2.45);}
}
function scheduleArp(){clearTimeout(arpTimer);arpTimer=setTimeout(()=>{playArpNote();scheduleArp();},1300+Math.random()*500);}
function ambientSet(on){
 if(on&&!state.settings.ambient)return;
 if(!on){stopBgm();stopCodeAmbient();return;}
 const ac=ensureAudio();if(!ac)return;
 // 优先真录午后纯音乐：bgm_afternoon.mp3（音量 0.25，循环淡入）；缺失或失败静默回退代码纯音乐
 startBgm();
}
// 早 / 午 / 晚三时段纯音乐：优先对应曲目，缺失时回退其他已有时段 → 轻柔合成音
const BGM_FILES={morning:'bgm_morning.mp3?v=20',afternoon:'bgm_afternoon.mp3?v=20',night:'bgm_night.mp3?v=20'};
let bgmSlot='';
function bgmSlotOf(){const h=new Date().getHours();return h>=6&&h<11?'morning':h>=11&&h<18?'afternoon':'night';}
function fadeInBgm(a){let v=0;clearInterval(AUDIO.bgmFade);AUDIO.bgmFade=setInterval(()=>{if(AUDIO.bgm!==a){clearInterval(AUDIO.bgmFade);return;}v=Math.min(.25,v+.0125);try{a.volume=v;}catch{}if(v>=.25)clearInterval(AUDIO.bgmFade);},120);}
function tryBgm(list,i){
 if(i>=list.length){startCodeAmbient();return;}
 const a=new Audio(BGM_FILES[list[i]]);a.loop=true;a.preload='auto';a.volume=0;
 let failed=false;
 const fail=()=>{if(failed)return;failed=true;if(AUDIO.bgm===a){AUDIO.bgm=null;clearInterval(AUDIO.bgmFade);try{a.pause();}catch{}}tryBgm(list,i+1);};
 a.addEventListener('error',fail);AUDIO.bgm=a;
 try{const p=a.play();if(p&&p.catch)p.catch(fail);}catch{fail();return;}
 fadeInBgm(a);
}
function startBgm(){
 const slot=bgmSlotOf(),slots=Object.keys(BGM_FILES),order=[slot,...slots.filter(s=>s!==slot)],cur=AUDIO.bgm;
 if(cur){
  if(bgmSlot!==slot)stopBgm();
  else{if(cur.paused){try{const p=cur.play();if(p&&p.catch)p.catch(()=>startCodeAmbient());}catch{}}return;}
 }
 bgmSlot=slot;tryBgm(order,0);
}
function stopBgm(){clearInterval(AUDIO.bgmFade);const a=AUDIO.bgm;AUDIO.bgm=null;if(a){try{a.pause();a.currentTime=0;}catch{}}}
function ensureBgmSlot(){
 const slot=bgmSlotOf();if(slot===bgmSlot)return;
 const a=AUDIO.bgm;
 if(!a||a.paused){bgmSlot=slot;if(a)stopBgm();return;}
 // 时段切换：先温柔淡出，再无缝切入新曲
 bgmSlot=slot;clearInterval(AUDIO.bgmFade);let v=a.volume;
 const t=setInterval(()=>{v=Math.max(0,v-.05);try{a.volume=v;}catch{};if(v<=0){clearInterval(t);if(AUDIO.bgm===a)AUDIO.bgm=null;try{a.pause();}catch{}startBgm();}},80);
}
function startCodeAmbient(){
 if(AUDIO.codePlaying)return;const ac=ensureAudio();if(!ac)return;
 AUDIO.codePlaying=true;ambientChain(ac);const g=AUDIO.ambientBus.gain;g.cancelScheduledValues(ac.currentTime);g.setTargetAtTime(.045,ac.currentTime,1.2);playArpNote();scheduleArp();
}
function stopCodeAmbient(){
 if(!AUDIO.codePlaying)return;AUDIO.codePlaying=false;clearTimeout(arpTimer);
 if(AUDIO.ambientBus&&audioCtx){const g=AUDIO.ambientBus.gain;g.cancelScheduledValues(audioCtx.currentTime);g.setTargetAtTime(.0001,audioCtx.currentTime,.35);}
}
function sound(kind='pop'){
 if(!state.settings.sound||!hasInteracted)return;
 const ac=ensureAudio();if(!ac)return;
 // 界面点击：约 35ms 的木质轻叩，很轻，不抢戏
 if(kind==='tap'){const t0=ac.currentTime;if(t0-lastSoundAt<.045)return;lastSoundAt=t0;const o=ac.createOscillator(),lp2=ac.createBiquadFilter(),g=ac.createGain();o.type='triangle';o.frequency.setValueAtTime(560,t0);o.frequency.exponentialRampToValueAtTime(320,t0+.035);lp2.type='lowpass';lp2.frequency.value=1500;g.gain.setValueAtTime(.0001,t0);g.gain.exponentialRampToValueAtTime(.075,t0+.004);g.gain.exponentialRampToValueAtTime(.0001,t0+.04);o.connect(lp2);lp2.connect(g);g.connect(AUDIO.master);o.start(t0);o.stop(t0+.05);return;}
 const t=ac.currentTime;
 if(kind==='swirl')return; // 搅拌水声由 update() 按流速连续驱动，不再单次触发
 // 碰撞：清脆的小水泡，不再用低沉咕嘟
 if(kind==='bubble'){if(t-lastSoundAt<.16)return;lastSoundAt=t;const f=600*(.94+Math.random()*.12),o=ac.createOscillator(),g=ac.createGain();o.type='sine';o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(f*1.25,t+.07);g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.03,t+.008);g.gain.exponentialRampToValueAtTime(.0001,t+.1);o.connect(g);g.connect(AUDIO.master);o.start(t);o.stop(t+.12);return;}
 if(t-lastSoundAt<.07)return;
 lastSoundAt=t;
 const base=kind==='sip'?520+Math.min(combo,5)*40:kind==='sugar'?392:245;
 const f0=base*(.94+Math.random()*.12); // ±6% 随机微偏，听感不机械
 const osc=ac.createOscillator(),lp=ac.createBiquadFilter(),gain=ac.createGain();
 osc.type='sine';
 lp.type='lowpass';lp.frequency.value=kind==='sip'?1600:1200;lp.Q.value=.7;
 osc.frequency.setValueAtTime(f0,t);
 osc.frequency.exponentialRampToValueAtTime(f0*1.12,t+.14);
 gain.gain.setValueAtTime(.0001,t);
 gain.gain.exponentialRampToValueAtTime(.07,t+.015);
 gain.gain.exponentialRampToValueAtTime(.0001,t+.16);
 osc.connect(lp);lp.connect(gain);gain.connect(AUDIO.master);
 osc.start(t);osc.stop(t+.18);
}
// 换茶倒水：极柔和的低通滤波水声，只在切换茶底时播放一次
function pourSound(){
 if(!state.settings.sound||!hasInteracted)return;const ac=ensureAudio();if(!ac)return;
 const dur=.55,len=Math.floor(ac.sampleRate*dur),buffer=ac.createBuffer(1,len,ac.sampleRate),data=buffer.getChannelData(0);
 let smooth=0;for(let i=0;i<len;i++){smooth=(smooth+(Math.random()*2-1)*.025)/1.025;data[i]=smooth;}
 const src=ac.createBufferSource(),lp=ac.createBiquadFilter(),g=ac.createGain(),t=ac.currentTime;
 src.buffer=buffer;lp.type='lowpass';lp.frequency.setValueAtTime(620,t);lp.frequency.exponentialRampToValueAtTime(360,t+dur);lp.Q.value=.55;
 g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.026,t+.08);g.gain.exponentialRampToValueAtTime(.0001,t+dur);
 src.connect(lp);lp.connect(g);g.connect(AUDIO.master);src.start(t);src.stop(t+dur+.02);
}
// 每颗团子的专属戳击音：清脆水滴 / 木琴 / 铃音，按品种区分
const POKE={
 plain:{type:'sine',f0:440,f1:600,dur:.16,peak:.075},
 brown:{type:'triangle',f0:330,f1:305,dur:.13,peak:.085},
 berry:{type:'sine',f0:587,f1:880,dur:.22,peak:.062},
 taro:{type:'sine',f0:290,f1:260,dur:.3,peak:.062},
 cloud:{type:'sine',f0:659,f1:988,dur:.26,peak:.066},
 ice:{type:'sine',f0:784,f1:660,dur:.24,peak:.058},
 gold:{type:'triangle',f0:523,f1:784,dur:.26,peak:.07}};
function pokeSound(type){
 if(!state.settings.sound||!hasInteracted)return;const ac=ensureAudio();if(!ac)return;
 const cfg=POKE[type]||POKE.plain,t=ac.currentTime;
 const note=(f0,f1,dur,peak,delay=0,wave=cfg.type)=>{const o=ac.createOscillator(),g=ac.createGain();o.type=wave;o.frequency.setValueAtTime(f0,t+delay);o.frequency.exponentialRampToValueAtTime(f1,t+delay+dur*.7);
  g.gain.setValueAtTime(.0001,t+delay);g.gain.exponentialRampToValueAtTime(peak,t+delay+.012);g.gain.exponentialRampToValueAtTime(.0001,t+delay+dur);
  o.connect(g);g.connect(AUDIO.master);o.start(t+delay);o.stop(t+delay+dur+.02);};
 if(type==='twin'){note(440,470,.16,.062,0);note(523,560,.2,.052,.07);} // 啵啵！双连音
 else note(cfg.f0,cfg.f1,cfg.dur,cfg.peak);
 lastSoundAt=t;
}
// 吸管收获：可爱的「啵-吸溜」两段音（总长约 150ms，统一 1200Hz 低通，防刺耳）
// 前 70ms 圆润正弦 260→640Hz 的“啵”；后 80ms 一层极轻气流上扬尾音；连续吸入间隔 130ms、逐颗 +8% 升调（最多 5 级）
let sipStreak=0,sipAt=0,sipEndTimer=0;
function sipNote(){
 if(!state.settings.sound||!hasInteracted)return;const ac=ensureAudio();if(!ac)return;
 const now=ac.currentTime;
 sipStreak=now-sipAt<.6?Math.min(6,sipStreak+1):1;
 const k=Math.pow(1.08,Math.min(5,sipStreak-1));
 // 错峰排队：一颗接一颗，但彼此至少隔 130ms
 const t=Math.max(now+.01,sipAt+.13);sipAt=t;
 const lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=1200;lp.Q.value=.6;lp.connect(AUDIO.master);
 // ① 啵：圆润正弦滑音 260 → 640
 const o=ac.createOscillator(),g=ac.createGain();o.type='sine';
 o.frequency.setValueAtTime(260*k,t);o.frequency.exponentialRampToValueAtTime(640*k,t+.07);
 g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.07,t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.095);
 o.connect(g);g.connect(lp);o.start(t);o.stop(t+.1);
 // ② 吸溜：短促柔和的气流上扬尾音，音量 0.04
 const n=ac.createBufferSource();n.buffer=pinkBuffer(ac);
 const bp=ac.createBiquadFilter();bp.type='bandpass';bp.Q.value=.9;
 bp.frequency.setValueAtTime(700*k,t+.07);bp.frequency.exponentialRampToValueAtTime(1500*k,t+.15);
 const ng=ac.createGain();ng.gain.setValueAtTime(.0001,t+.07);ng.gain.exponentialRampToValueAtTime(.04,t+.095);ng.gain.exponentialRampToValueAtTime(.0001,t+.17);
 n.connect(bp);bp.connect(ng);ng.connect(lp);n.start(t+.07);n.stop(t+.18);
 const o2=ac.createOscillator(),g2=ac.createGain();o2.type='sine';
 o2.frequency.setValueAtTime(700*k,t+.07);o2.frequency.exponentialRampToValueAtTime(1100*k,t+.17);
 g2.gain.setValueAtTime(.0001,t+.07);g2.gain.exponentialRampToValueAtTime(.022,t+.1);g2.gain.exponentialRampToValueAtTime(.0001,t+.18);
 o2.connect(g2);g2.connect(lp);o2.start(t+.07);o2.stop(t+.2);
 lastSoundAt=t;
 // 最后一颗：停顿 0.42s 没有新的吸入，补一声温暖收尾
 clearTimeout(sipEndTimer);sipEndTimer=setTimeout(sipClose,420);
}
function sipClose(){
 if(!state.settings.sound||!audioCtx||audioCtx.state!=='running')return;
 const ac=audioCtx,t=ac.currentTime+.02,lp=ac.createBiquadFilter();lp.type='lowpass';lp.frequency.value=1200;lp.Q.value=.6;lp.connect(AUDIO.master);
 [261.63,329.63].forEach((f,i)=>{const o=ac.createOscillator(),g=ac.createGain();o.type='sine';o.frequency.value=f;
  g.gain.setValueAtTime(.0001,t+i*.09);g.gain.linearRampToValueAtTime(.03,t+i*.09+.14);g.gain.exponentialRampToValueAtTime(.0001,t+i*.09+1.2);
  o.connect(g);g.connect(lp);o.start(t+i*.09);o.stop(t+i*.09+1.25);});
 sipStreak=0;sipAt=0;
}
// 拎起：一声很轻的「咻~」，正弦上滑 + 一点三角泛音，像把小团子托起来
function liftSound(){
 if(!state.settings.sound||!hasInteracted)return;const ac=ensureAudio();if(!ac)return;const t=ac.currentTime;
 const o=ac.createOscillator(),lp=ac.createBiquadFilter(),g=ac.createGain();o.type='sine';
 o.frequency.setValueAtTime(392,t);o.frequency.exponentialRampToValueAtTime(784,t+.26);
 lp.type='lowpass';lp.frequency.value=2400;
 g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.05,t+.03);g.gain.exponentialRampToValueAtTime(.0001,t+.3);
 o.connect(lp);lp.connect(g);g.connect(AUDIO.master);o.start(t);o.stop(t+.32);
 const o2=ac.createOscillator(),g2=ac.createGain();o2.type='triangle';
 o2.frequency.setValueAtTime(784,t+.02);o2.frequency.exponentialRampToValueAtTime(1175,t+.24);
 g2.gain.setValueAtTime(.0001,t+.02);g2.gain.exponentialRampToValueAtTime(.014,t+.06);g2.gain.exponentialRampToValueAtTime(.0001,t+.28);
 o2.connect(g2);g2.connect(AUDIO.master);o2.start(t+.02);o2.stop(t+.3);
 lastSoundAt=t;
}
// 落水：低软「噗通」，一次短促下坠 + 一层极轻气泡声
function plopSound(){
 if(!state.settings.sound||!hasInteracted)return;const ac=ensureAudio();if(!ac)return;const t=ac.currentTime;
 const o=ac.createOscillator(),lp=ac.createBiquadFilter(),g=ac.createGain();o.type='sine';
 o.frequency.setValueAtTime(330,t);o.frequency.exponentialRampToValueAtTime(140,t+.13);
 lp.type='lowpass';lp.frequency.value=900;
 g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(.075,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+.2);
 o.connect(lp);lp.connect(g);g.connect(AUDIO.master);o.start(t);o.stop(t+.22);
 const n=ac.createBufferSource();n.buffer=pinkBuffer(ac);const bp=ac.createBiquadFilter();bp.type='bandpass';bp.frequency.value=900;bp.Q.value=.9;const ng=ac.createGain();
 ng.gain.setValueAtTime(.0001,t);ng.gain.exponentialRampToValueAtTime(.03,t+.008);ng.gain.exponentialRampToValueAtTime(.0001,t+.12);
 n.connect(bp);bp.connect(ng);ng.connect(AUDIO.master);n.start(t);n.stop(t+.14);
 lastSoundAt=t;
}
function shutter(){
 if(!state.settings.sound)return;const ac=ensureAudio();if(!ac)return;const t=ac.currentTime;
 for(const [d,f,v]of [[0,2600,.09],[.075,1500,.055]]){
  const n=ac.createBufferSource();n.buffer=pinkBuffer(ac);const bp=ac.createBiquadFilter();bp.type='bandpass';bp.frequency.value=f;bp.Q.value=1.1;
  const g=ac.createGain();g.gain.setValueAtTime(.0001,t+d);g.gain.exponentialRampToValueAtTime(v,t+d+.006);g.gain.exponentialRampToValueAtTime(.0001,t+d+.05);
  n.connect(bp);bp.connect(g);g.connect(AUDIO.master);n.start(t+d);n.stop(t+d+.06);
  const o=ac.createOscillator(),g2=ac.createGain();o.type='triangle';o.frequency.setValueAtTime(f*.5,t+d);
  g2.gain.setValueAtTime(.0001,t+d);g2.gain.exponentialRampToValueAtTime(.014,t+d+.004);g2.gain.exponentialRampToValueAtTime(.0001,t+d+.03);
  o.connect(g2);g2.connect(AUDIO.master);o.start(t+d);o.stop(t+d+.04);
 }
 lastSoundAt=t;
}
function save(){if(otherTab||!storageOK)return;try{const previous=localStorage.getItem(KEY);if(previous&&C.restore(previous,Date.now()))localStorage.setItem(BACKUP,previous);localStorage.setItem(KEY,C.save(state,Date.now()));$('saveStatus').textContent='小店已自动保存 · 下次回来，珍珠还在';}catch{storageOK=false;$('saveStatus').textContent='当前浏览器无法保存，请导出存档留住进度';notify('自动保存不可用，可在设置中导出存档');}}
function addText(x,y,text,color='#637e58'){particles.push({kind:'text',x,y,text,color,life:1});}
function burst(x,y,color='#cfb078'){if(!state.settings.motion)return;for(let i=0;i<7;i++)particles.push({kind:'dot',x,y,vx:(Math.random()-.5)*75,vy:-20-Math.random()*55,color,life:.7});}
const MOOD={plain:['dot','#e2c59c'],brown:['star','#b07f4c'],twin:['dot','#cf9f77'],berry:['heart','#e497a4'],taro:['bubble','#b3a0cc'],cloud:['puff','#ece0c6'],ice:['bubble','#a9c9d8'],gold:['star','#e0b654']};
function moodBurst(x,y,type){if(!state.settings.motion)return;const [shape,color]=MOOD[type]||MOOD.plain;for(let i=0;i<4;i++)particles.push({kind:'mood',shape,color,x:x+(Math.random()-.5)*18,y:y-4,vy:-24-Math.random()*26,vx:(Math.random()-.5)*34,life:.85+Math.random()*.35});}
// 成熟瞬间的星光小粒子：从珠子里向外散开，配一圈柔和光环
function starBurst(x,y,type){if(!state.settings.motion)return;const color=(MOOD[type]||MOOD.plain)[1];for(let i=0;i<5;i++){const a=Math.PI*2*i/5+Math.random()*.7;particles.push({kind:'mood',shape:'star',color,x,y,vx:Math.cos(a)*40,vy:Math.sin(a)*40-10,radial:true,life:.7+Math.random()*.3});}particles.push({kind:'ring',x,y,r:12,color:'#fff3d4',life:.5});}
function moodShape(p){const a=Math.min(1,p.life*1.8),s=p.shape;ctx.globalAlpha=a;ctx.fillStyle=p.color;ctx.strokeStyle=p.color;
 if(s==='heart'){ctx.beginPath();ctx.moveTo(p.x,p.y+3);ctx.bezierCurveTo(p.x-4,p.y-1,p.x-1.6,p.y-4.6,p.x,p.y-2.2);ctx.bezierCurveTo(p.x+1.6,p.y-4.6,p.x+4,p.y-1,p.x,p.y+3);ctx.fill();}
 else if(s==='note'){ctx.font='600 10px -apple-system,"PingFang SC",sans-serif';ctx.textAlign='center';ctx.fillText('♪',p.x,p.y);}
 else if(s==='bubble'){ctx.lineWidth=1.1;ctx.beginPath();ctx.arc(p.x,p.y,2.6,0,Math.PI*2);ctx.stroke();}
 else if(s==='star'){ctx.beginPath();for(let i=0;i<4;i++){const ang=i*Math.PI/2;ctx.lineTo(p.x+Math.cos(ang)*4.4,p.y+Math.sin(ang)*4.4);ctx.lineTo(p.x+Math.cos(ang+Math.PI/4)*1.4,p.y+Math.sin(ang+Math.PI/4)*1.4);}ctx.closePath();ctx.fill();}
 else if(s==='puff'){ctx.globalAlpha=a*.65;ctx.beginPath();ctx.arc(p.x,p.y,3,0,Math.PI*2);ctx.arc(p.x+3.2,p.y+1.2,2.2,0,Math.PI*2);ctx.fill();}
 else{ctx.beginPath();ctx.arc(p.x,p.y,2,0,Math.PI*2);ctx.fill();}}
function getPearl(id){return state.pearls.find(p=>p.id===id);}
// 加料变身：糖浆滴飘落 → 蓄力缩小 + 同色光晕涟漪 → 星点散开、轻弹成新物种幼体
const THEME={plain:'#e9cfaa',brown:'#a96e43',berry:'#e6a8ad',taro:'#b5a0ce',cloud:'#eee3c8',twin:'#d8ab85',ice:'#cfe3ea',gold:'#e8c46a'};
// 只给原本睁眼的 5 种做程序化眨眼；黑糖^ ^ / 双胞胎> < / 香芋闭眼 全部严格跳过
const BLINK={plain:{dx:.16,dy:.02,color:'#FAF0DC'},berry:{dx:.14,dy:.08,color:'#F6A9B0'},cloud:{dx:.11,dy:.06,color:'#FFF9EF'},ice:{dx:.16,dy:.03,color:'#CFE9F7'},gold:{dx:.14,dy:.03,color:'#FCD869'}};
// 每日运势签：按自然日固定一签（FNV 哈希，同一天刷新也不变）
const FORTUNES=['【大吉】宜慢享甜度 · 忌内耗熬夜','【中吉】今天会遇到软糯的好消息','【小确幸】把烦恼搅一搅，慢慢融化掉','【大吉】宜把喜欢的事做慢一点','【中吉】甜度刚好，心事也会刚好','【小确幸】今晚也早点睡呀'];
function localDay(d=new Date()){return C.cycleKey(d.getTime());}
function fortuneOfDay(d=new Date()){const key=localDay(d);let h=2166136261;for(let i=0;i<key.length;i++){h^=key.charCodeAt(i);h=Math.imul(h,16777619);}return FORTUNES[(h>>>0)%FORTUNES.length];}
// 22:30~04:00：先劝睡，再谈别的
const SLEEP_LINES=['已经很晚啦，搅完这一杯就早点休息哦~','夜深了，把手机放下，去睡个软软的觉吧','明天再慢慢努力，今晚先好好睡觉'];
const lateNight=()=>{const d=new Date(),m=d.getHours()*60+d.getMinutes();return m>=22*60+30||m<4*60;};
// 早 / 午 / 晚窗光：只给背景上色，不动珍珠；非默认主题使用各自的固定氛围
function applyDaylight(){const el=$('sceneLight');if(!el)return;const theme=state.currentTheme||'afternoon';if(theme!=='afternoon'){el.className='scene-light theme-'+theme;ensureBgmSlot();return;}const d=new Date(),m=d.getHours()*60+d.getMinutes();const cls=m>=19*60+30||m<6*60?' night':m<11*60?' dawn':m<17*60?'':' sunset';el.className='scene-light'+cls;ensureBgmSlot();}
applyDaylight();setInterval(applyDaylight,60000);
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// ---------- 桌边伙伴：领养、改名、轻点互动 ----------
const budSize=()=>{const cfg=C.TYPES[state.buddy.type]||C.TYPES.plain;return cfg.r*2*1.06*1.25;};
function buddySpeak(text,dur=4200){const h=$('hint');h.textContent=text;h.classList.remove('buddy-say');void h.offsetWidth;h.classList.add('buddy-say');clearTimeout(buddySpeak.timer);buddySpeak.timer=setTimeout(()=>h.classList.remove('buddy-say'),dur);}
// 只更新值班店长状态：主屏、存档、亲密度一起同步，不碰任何弹窗
function applyBuddy(type){
 if(!C.TYPES[type])return null;
 const first=!state.buddy.met,same=state.buddy.type===type;
 state.buddy.type=type;if(!same)state.buddy.nick=C.TYPES[type].nick;state.buddy.met=true;
 BUDDY.lastAt=nowSim;BUDDY.wob=1;BUDDY.hopT=0;BUDDY.blinkT=0;BUDDY.blink=3200+Math.random()*2800;
 save();updateUI();
 return {first,same};
}
function adoptBuddy(type){
 const r=applyBuddy(type);if(!r)return;
 closeModal();sound('tap');
 buddySpeak(r.first?'我在桌边陪你，杯里的是我做的小分身，不会被吸走哦~':r.same?'我一直在桌边呀~':'换我来陪你啦，'+C.TYPES[type].nick+'报到~',r.first?5600:4200);
}
function setBuddyNick(raw){
 const nick=String(raw||'').trim().slice(0,10)||C.TYPES[state.buddy.type].nick;
 state.buddy.nick=nick;save();
 BUDDY.lastAt=nowSim;BUDDY.hopT=0;BUDDY.wob=1;
 buddySpeak('以后就叫我 '+nick+' 吧~');updateUI();return nick;
}
function buddyRename(after){
 modal('给桌边伙伴改个昵称','<p class="modal-copy">它的小名是「'+esc(C.TYPES[state.buddy.type].nick)+'」，你可以换成自己想叫的名字，最多 10 个字。</p><input id="buddyNickInput" class="nick-input" maxlength="10" value="'+esc(state.buddy.nick)+'"><button class="wide-button" id="saveBuddyNick">就叫这个名字</button>');
 const input=$('buddyNickInput');input.focus();input.select();
 $('saveBuddyNick').onclick=()=>{setBuddyNick(input.value);closeModal();notify('桌边伙伴改名成功');if(after)after();};
}
// 轻点伙伴：开心小跳 + 左右轻晃 + 飘小爱心 + 一句陪伴语，并累计亲密度（只增不减）
function buddyTap(){
 if(paused||otherTab)return;hasInteracted=true;
 const b=state.buddy;b.affinity=Math.min(9999,(b.affinity||0)+1);
 BUDDY.lastAt=nowSim;BUDDY.hopT=0;BUDDY.wob=1;BUDDY.blush=600;
 pokeSound(b.type);
 if(state.settings.motion){const lvl=Math.min(3,buddyLevel()),shapes=['heart','note','star'];for(let i=0;i<lvl+1;i++){const shape=shapes[i%shapes.length],color=shape==='heart'?'#e8a2ad':shape==='note'?'#c9a25e':'#ecc87a';particles.push({kind:'mood',shape,color,x:BUDDY.x+(Math.random()-.5)*22,y:BUDDY.y-budSize()*.44-Math.random()*10,vx:(Math.random()-.5)*20,vy:-24-Math.random()*18,life:1.15+i*.08});}}
 // 点击对话：22:30 后优先劝睡；值日店长首次被点有惊喜台词；平时用该品种专属店长语录
 if(lateNight())buddySpeak(SLEEP_LINES[Math.floor(Math.random()*SLEEP_LINES.length)],5200);
 else if(C.dutyOn(state)&&!BUDDY.dutySaid){BUDDY.dutySaid=true;buddySpeak(DUTY_LINE,5600);}
 else{const shop=(C.TYPES[b.type]||C.TYPES.plain).shop||BUDDY_LINES;let idx=Math.floor(Math.random()*shop.length);if(idx===BUDDY.lastShop)idx=(idx+1)%shop.length;BUDDY.lastShop=idx;buddySpeak(shop[idx]);}
 save();updateUI();
}
// 陪伴联动：成功收获 / 稀有突变时，伙伴同步欢呼轻跳 + 3 颗小星星 + 祝贺气泡（1.5 秒节流，防连吸刷屏）
function buddyCheer(kind){
 const line=kind==='mutation'?'太棒啦，遇到稀有新朋友！':kind==='harvest'?'哇！收获满满！':'';
 if(!line||nowSim-BUDDY.cheerAt<1500)return;
 BUDDY.cheerAt=nowSim;BUDDY.lastAt=nowSim;BUDDY.lastLine=-1;
 if(state.settings.motion){
  BUDDY.hopT=0;BUDDY.wob=1;
  for(let i=0;i<3;i++)particles.push({kind:'mood',shape:'star',color:'#ecc87a',x:BUDDY.x+(Math.random()-.5)*20,y:BUDDY.y-budSize()*.55,vx:(Math.random()-.5)*22,vy:-24-Math.random()*12,life:1.05+i*.1});
 }
 buddySpeak(line,3000);
}
// 眨眼：只处理 BLINK 内的 5 种；眼皮小椭圆 + 两条弯弯小弧线，尺寸全部按实际绘制宽等比缩放
function hexA(hex,a){const h=hex.replace('#',''),n=parseInt(h.length===3?h.split('').map(c=>c+c).join(''):h,16);return 'rgba('+(n>>16&255)+','+(n>>8&255)+','+(n&255)+','+a+')';}
function drawBlink(size,type){
 const cfg=BLINK[type];if(!cfg)return;
 const ex=size*cfg.dx,ey=size*cfg.dy,rx=size*.078,ry=size*.062;
 for(const s of [-1,1]){const px=s*ex;
  ctx.save();ctx.translate(px,ey);ctx.scale(1,ry/rx);
  const g=ctx.createRadialGradient(0,0,0,0,0,rx);
  g.addColorStop(0,hexA(cfg.color,.99));g.addColorStop(.72,hexA(cfg.color,.94));g.addColorStop(1,hexA(cfg.color,0));
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,rx,0,Math.PI*2);ctx.fill();ctx.restore();
  ctx.strokeStyle='#6b4a33';ctx.globalAlpha=.9;ctx.lineWidth=Math.max(.7,size*.021);ctx.lineCap='round';
  ctx.beginPath();ctx.arc(px,ey,size*.052,.18*Math.PI,.82*Math.PI);ctx.stroke();ctx.globalAlpha=1;
 }
}
const DIZZY_FACE={plain:{dx:.16,dy:.02,color:'#FAF0DC'},brown:{dx:.14,dy:.01,color:'#A96E43'},berry:{dx:.14,dy:.08,color:'#F6A9B0'},taro:{dx:.14,dy:.04,color:'#B5A0CE'},cloud:{dx:.11,dy:.06,color:'#FFF9EF'},twin:{dx:.13,dy:.02,color:'#D8AB85'},ice:{dx:.16,dy:.03,color:'#CFE9F7'},gold:{dx:.14,dy:.03,color:'#FCD869'}};
function drawDizzy(size,type){
 const cfg=DIZZY_FACE[type]||DIZZY_FACE.plain,rx=size*.078,ry=size*.06;
 for(const k of [-1,1]){const x=k*size*cfg.dx,y=size*cfg.dy;
  ctx.save();ctx.translate(x,y);ctx.fillStyle=cfg.color;ctx.globalAlpha=.96;ctx.beginPath();ctx.ellipse(0,0,rx*1.25,ry*1.18,0,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;
  ctx.fillStyle='#6b4a33';ctx.beginPath();ctx.arc(0,0,size*.019,0,Math.PI*2);ctx.fill();
  ctx.strokeStyle='#6b4a33';ctx.lineWidth=Math.max(.8,size*.014);ctx.beginPath();ctx.arc(0,0,size*.043,-Math.PI*.25,Math.PI*1.35);ctx.stroke();
  ctx.beginPath();ctx.moveTo(-size*.026,-ry*1.45);ctx.quadraticCurveTo(0,-ry*1.75,size*.026,-ry*1.45);ctx.stroke();ctx.restore();
 }
}
// ---------- 统一配饰锚点：8 款珍珠各自的头顶 / 颈部 / 脚下杯垫落点（dx/dy 相对绘制中心，scale 相对绘制边长） ----------
const ROUND_ANCHOR={head:{dx:0,dy:-.42,scale:.95,rot:0},neck:{dx:0,dy:.42,scale:.9},coaster:{dx:0,dy:.46,scale:.74}};
const ACCESSORY_ANCHORS={
 plain:ROUND_ANCHOR,
 brown:ROUND_ANCHOR,
 ice:ROUND_ANCHOR,
 berry:{head:{dx:-.14,dy:-.36,scale:.85,rot:-15*Math.PI/180},neck:{dx:0,dy:.43,scale:.88},coaster:{dx:0,dy:.46,scale:.72}},
 taro:{head:{dx:0,dy:-.37,scale:.9,rot:0},neck:{dx:.04,dy:.37,scale:.84},coaster:{dx:.02,dy:.42,scale:.7}},
 cloud:{head:{dx:0,dy:-.27,scale:.68,rot:0},neck:{dx:0,dy:.26,scale:.66},coaster:{dx:0,dy:.34,scale:.58}},
 gold:{head:{dx:0,dy:-.34,scale:.78,rot:0},neck:{dx:0,dy:.34,scale:.76},coaster:{dx:0,dy:.4,scale:.64}},
 twin:{head:{dx:-.23,dy:-.26,scale:.56,rot:-10*Math.PI/180},neck:{dx:0,dy:.23,scale:.68},coaster:{dx:0,dy:.3,scale:.76}}
};
// 桌边小店长、店长休息室大图、3:4 小票三处唯一入口：位置与缩放全部由锚点 × size 推出
function drawPearlAccessory(ctx,speciesId,accessoryId,cx,cy,size){
 if(!accessoryId)return;
 const item=C.ACCESSORIES[accessoryId];if(!item)return;
 const table=ACCESSORY_ANCHORS[speciesId]||ACCESSORY_ANCHORS.plain,anchor=table[item.slot];if(!anchor)return;
 ctx.save();ctx.translate(cx+(anchor.dx||0)*size,cy+(anchor.dy||0)*size);
 if(anchor.rot)ctx.rotate(anchor.rot);
 drawAccessoryShape(ctx,accessoryId,(anchor.scale||1)*size);
 ctx.restore();
}
// 三槽一起画：under 只落脚下杯垫（垫在珍珠底下），over 画颈部与头顶；两段都走同一个 drawPearlAccessory
function drawPearlOutfit(ctx,speciesId,outfit,cx,cy,size,phase){
 const o=outfit||{};
 if(phase==='under'){if(o.coaster)drawPearlAccessory(ctx,speciesId,o.coaster,cx,cy,size);return;}
 if(o.neck)drawPearlAccessory(ctx,speciesId,o.neck,cx,cy,size);
 if(o.head)drawPearlAccessory(ctx,speciesId,o.head,cx,cy,size);
}
// 五件纯矢量配饰：以 (0,0) 为落点绘制本体，具体位置交给锚点表，不再自带位移
function drawAccessoryShape(c,id,size){
 if(!id)return;const s=size;c.save();c.lineJoin='round';c.lineCap='round';c.lineWidth=Math.max(1,s*.025);
 if(id==='bow'){
  c.fillStyle='#efa8b5';c.strokeStyle='#b97683';
  c.beginPath();c.moveTo(-s*.025,0);c.bezierCurveTo(-s*.18,-s*.22,-s*.37,-s*.14,-s*.28,s*.07);c.bezierCurveTo(-s*.2,s*.16,-s*.08,s*.09,-s*.025,s*.035);c.closePath();c.fill();c.stroke();
  c.beginPath();c.moveTo(s*.025,0);c.bezierCurveTo(s*.18,-s*.22,s*.37,-s*.14,s*.28,s*.07);c.bezierCurveTo(s*.2,s*.16,s*.08,s*.09,s*.025,s*.035);c.closePath();c.fill();c.stroke();
  c.beginPath();c.arc(0,s*.02,s*.07,0,Math.PI*2);c.fillStyle='#f7c4cc';c.fill();c.stroke();
 }else if(id==='gingham'){
  c.fillStyle='#c85d58';c.strokeStyle='#8f4542';
  c.beginPath();c.moveTo(-s*.035,0);c.lineTo(-s*.31,-s*.16);c.lineTo(-s*.31,s*.17);c.lineTo(-s*.035,s*.055);c.closePath();c.fill();c.stroke();
  c.beginPath();c.moveTo(s*.035,0);c.lineTo(s*.31,-s*.16);c.lineTo(s*.31,s*.17);c.lineTo(s*.035,s*.055);c.closePath();c.fill();c.stroke();
  c.strokeStyle='#fff3e8';c.lineWidth=Math.max(1,s*.018);for(const k of [-1,1]){c.beginPath();c.moveTo(k*s*.12,-s*.095);c.lineTo(k*s*.25,-s*.02);c.moveTo(k*s*.12,s*.015);c.lineTo(k*s*.25,s*.09);c.moveTo(k*s*.1,-s*.055);c.lineTo(k*s*.28,s*.055);c.stroke();}
  c.fillStyle='#a84744';c.beginPath();c.roundRect(-s*.065,-s*.07,s*.13,s*.15,s*.025);c.fill();
 }else if(id==='retroGlasses'){
  // 架在额头上方的复古墨镜：深茶绿镜片 + 金丝框，整副抬到头顶，绝不落到眼睛上
  const y=-s*.02;
  c.fillStyle='rgba(72,84,62,.94)';c.strokeStyle='#c9a24a';c.lineWidth=Math.max(1.2,s*.03);
  for(const k of [-1,1]){c.beginPath();c.roundRect(k*s*.15-s*.105,y-s*.07,s*.21,s*.135,s*.045);c.fill();c.stroke();}
  c.strokeStyle='#c9a24a';c.lineWidth=Math.max(1,s*.03);
  c.beginPath();c.moveTo(-s*.045,y-s*.02);c.quadraticCurveTo(0,y-s*.05,s*.045,y-s*.02);c.stroke();
  c.beginPath();c.moveTo(-s*.255,y-s*.03);c.lineTo(-s*.34,y+s*.015);c.moveTo(s*.255,y-s*.03);c.lineTo(s*.34,y+s*.015);c.stroke();
  c.strokeStyle='rgba(255,246,220,.5)';c.lineWidth=Math.max(1,s*.014);
  for(const k of [-1,1]){c.beginPath();c.moveTo(k*s*.15-s*.062,y-s*.022);c.lineTo(k*s*.15+s*.02,y-s*.04);c.stroke();}
 }else if(id==='beret'){
  c.fillStyle='#9b87ae';c.strokeStyle='#6e5b80';
  c.beginPath();c.moveTo(-s*.31,s*.04);c.bezierCurveTo(-s*.31,-s*.19,-s*.12,-s*.3,s*.09,-s*.25);c.bezierCurveTo(s*.28,-s*.22,s*.35,-s*.08,s*.28,s*.05);c.closePath();c.fill();c.stroke();
  c.lineWidth=Math.max(2,s*.05);c.beginPath();c.moveTo(-s*.32,s*.055);c.quadraticCurveTo(0,s*.15,s*.31,s*.04);c.stroke();
  c.lineWidth=Math.max(1,s*.025);c.beginPath();c.moveTo(s*.02,-s*.25);c.quadraticCurveTo(s*.01,-s*.36,s*.11,-s*.37);c.stroke();
 }else if(id==='nightcap'){
  c.fillStyle='#f4f0e7';c.strokeStyle='#a99ebc';
  c.beginPath();c.moveTo(-s*.3,s*.08);c.bezierCurveTo(-s*.31,-s*.18,-s*.12,-s*.34,s*.08,-s*.3);c.bezierCurveTo(s*.26,-s*.27,s*.32,-s*.14,s*.34,s*.02);c.quadraticCurveTo(s*.12,-s*.06,-s*.03,s*.12);c.closePath();c.fill();c.stroke();
  c.lineWidth=Math.max(2,s*.055);c.beginPath();c.moveTo(-s*.3,s*.085);c.quadraticCurveTo(-s*.05,s*.18,s*.2,s*.08);c.stroke();
  c.lineWidth=Math.max(1,s*.022);c.beginPath();c.arc(s*.34,s*.015,s*.075,0,Math.PI*2);c.fillStyle='#fffdf7';c.fill();c.stroke();
 }else if(id==='sprout'){
  c.strokeStyle='#7fa876';c.lineWidth=Math.max(1.5,s*.035);
  c.beginPath();c.moveTo(0,s*.07);c.quadraticCurveTo(s*.03,0,0,-s*.08);c.stroke();
  const leaf=(x,y,rx,ry,rot,fill)=>{c.save();c.translate(x,y);c.rotate(rot);c.fillStyle=fill;c.strokeStyle='#6d9668';c.lineWidth=Math.max(1,s*.02);c.beginPath();c.ellipse(0,0,rx,ry,0,0,Math.PI*2);c.fill();c.stroke();c.restore();};
  leaf(-s*.1,-s*.09,s*.095,s*.052,-.5,'#a8cf9c');leaf(s*.08,-s*.15,s*.085,s*.048,.42,'#bcdcaa');
  c.strokeStyle='#6d9668';c.lineWidth=Math.max(1,s*.016);c.beginPath();c.moveTo(-s*.1,-s*.09);c.lineTo(-s*.015,-s*.11);c.moveTo(s*.08,-s*.15);c.lineTo(0,-s*.12);c.stroke();
 }else if(id==='crown'){
  c.fillStyle='#f0cb72';c.strokeStyle='#b98d3d';c.lineWidth=Math.max(1,s*.026);
  c.beginPath();c.moveTo(-s*.17,s*.05);c.lineTo(-s*.17,-s*.07);c.lineTo(-s*.085,-s*.005);c.lineTo(0,-s*.1);c.lineTo(s*.085,-s*.005);c.lineTo(s*.17,-s*.07);c.lineTo(s*.17,s*.05);c.closePath();c.fill();c.stroke();
  c.fillStyle='#fff6da';c.beginPath();c.arc(0,s*.008,s*.028,0,Math.PI*2);c.fill();
  c.fillStyle='#e2a6b4';c.beginPath();c.arc(-s*.095,s*.018,s*.017,0,Math.PI*2);c.fill();c.beginPath();c.arc(s*.095,s*.018,s*.017,0,Math.PI*2);c.fill();
 }else if(id==='scarf'){
  c.fillStyle='#d59a86';c.strokeStyle='#a8705f';c.lineWidth=Math.max(1,s*.026);
  c.beginPath();c.ellipse(0,s*.015,s*.24,s*.075,0,0,Math.PI*2);c.fill();c.stroke();
  c.strokeStyle='#b57e6c';c.lineWidth=Math.max(1,s*.018);
  for(let i=-2;i<=2;i++){c.beginPath();c.moveTo(i*s*.075,s*.055);c.lineTo(i*s*.075+s*.012,-s*.005);c.stroke();}
  c.fillStyle='#cf9077';c.strokeStyle='#a8705f';c.lineWidth=Math.max(1,s*.024);
  c.beginPath();c.roundRect(s*.1,-s*.005,s*.11,s*.185,s*.03);c.fill();c.stroke();
  c.strokeStyle='#b57e6c';c.lineWidth=Math.max(1,s*.015);
  for(let i=0;i<3;i++){c.beginPath();c.moveTo(s*.115,s*.05+i*s*.042);c.lineTo(s*.195,s*.05+i*s*.042);c.stroke();}
  c.strokeStyle='#a8705f';c.lineWidth=Math.max(1,s*.012);
  for(let i=0;i<3;i++){c.beginPath();c.moveTo(s*.12+i*s*.03,s*.18);c.lineTo(s*.12+i*s*.03,s*.215);c.stroke();}
 }else if(id==='satchel'){
  c.strokeStyle='#b99a6d';c.lineWidth=Math.max(1.4,s*.035);
  c.beginPath();c.moveTo(-s*.25,-s*.17);c.quadraticCurveTo(0,s*.07,s*.2,s*.15);c.stroke();
  c.fillStyle='#cfb489';c.strokeStyle='#9c7c50';c.lineWidth=Math.max(1,s*.024);
  c.beginPath();c.roundRect(s*.12,s*.08,s*.2,s*.17,s*.03);c.fill();c.stroke();
  c.strokeStyle='#9c7c50';c.lineWidth=Math.max(1,s*.016);c.beginPath();c.moveTo(s*.12,s*.145);c.lineTo(s*.32,s*.145);c.stroke();
  c.fillStyle='#8f7048';c.beginPath();c.arc(s*.22,s*.165,s*.022,0,Math.PI*2);c.fill();
 }else if(id==='bellCollar'){
  c.strokeStyle='#c98a95';c.lineWidth=Math.max(2,s*.05);
  c.beginPath();c.ellipse(0,s*.02,s*.21,s*.055,0,0,Math.PI*2);c.stroke();
  c.fillStyle='#f2d27e';c.strokeStyle='#c1a049';c.lineWidth=Math.max(1,s*.02);
  c.beginPath();c.arc(0,s*.085,s*.062,0,Math.PI*2);c.fill();c.stroke();
  c.strokeStyle='#c1a049';c.lineWidth=Math.max(.8,s*.014);c.beginPath();c.moveTo(-s*.022,s*.125);c.lineTo(s*.022,s*.125);c.stroke();
  c.fillStyle='rgba(255,250,232,.85)';c.beginPath();c.arc(-s*.018,s*.068,s*.014,0,Math.PI*2);c.fill();
 }else if(id==='woodSlice'){
  c.fillStyle='#e2c69b';c.strokeStyle='#a9834f';c.lineWidth=Math.max(1,s*.026);
  c.beginPath();c.ellipse(0,0,s*.55,s*.17,0,0,Math.PI*2);c.fill();c.stroke();
  c.strokeStyle='#c2a273';c.lineWidth=Math.max(.8,s*.016);
  for(const k of [.74,.48,.24]){c.beginPath();c.ellipse(0,0,s*.55*k,s*.17*k,0,0,Math.PI*2);c.stroke();}
  c.strokeStyle='#a9834f';c.lineWidth=Math.max(.8,s*.014);c.beginPath();c.moveTo(s*.36,-s*.028);c.lineTo(s*.54,-s*.004);c.stroke();
 }else if(id==='caramelCloth'){
  c.fillStyle='#d9a273';c.strokeStyle='#a3703f';c.lineWidth=Math.max(1,s*.026);
  c.beginPath();c.ellipse(0,0,s*.56,s*.175,0,0,Math.PI*2);c.fill();c.stroke();
  c.save();c.beginPath();c.ellipse(0,0,s*.52,s*.15,0,0,Math.PI*2);c.clip();
  c.strokeStyle='rgba(255,247,232,.55)';c.lineWidth=Math.max(1,s*.022);
  for(let i=-3;i<=3;i++){c.beginPath();c.moveTo(-s*.56,i*s*.048);c.lineTo(s*.56,i*s*.048);c.stroke();c.beginPath();c.moveTo(i*s*.13,-s*.2);c.lineTo(i*s*.13,s*.2);c.stroke();}
  c.restore();
 }else if(id==='laceDoily'){
  c.fillStyle='#fbf5e9';c.strokeStyle='#d8c9ad';c.lineWidth=Math.max(1,s*.018);
  for(let i=0;i<14;i++){const a=Math.PI*2*i/14;c.beginPath();c.arc(Math.cos(a)*s*.5,Math.sin(a)*s*.145,s*.072,0,Math.PI*2);c.fill();}
  c.beginPath();c.ellipse(0,0,s*.52,s*.16,0,0,Math.PI*2);c.fill();c.stroke();
  c.strokeStyle='#e3d5bb';c.lineWidth=Math.max(.8,s*.014);c.beginPath();c.ellipse(0,0,s*.38,s*.115,0,0,Math.PI*2);c.stroke();
 }else if(id==='sakuraPlate'){
  c.fillStyle='#f9e6e4';c.strokeStyle='#d9a9a6';c.lineWidth=Math.max(1,s*.024);
  c.beginPath();c.ellipse(0,0,s*.55,s*.17,0,0,Math.PI*2);c.fill();c.stroke();
  c.strokeStyle='#e6bebb';c.lineWidth=Math.max(.8,s*.014);c.beginPath();c.ellipse(0,0,s*.42,s*.125,0,0,Math.PI*2);c.stroke();
  c.fillStyle='#f3b9c2';
  for(let i=0;i<5;i++){const a=Math.PI*2*i/5-Math.PI/2;c.beginPath();c.ellipse(Math.cos(a)*s*.28,Math.sin(a)*s*.08,s*.055,s*.034,a,0,Math.PI*2);c.fill();}
  c.fillStyle='#f7d7dc';c.beginPath();c.arc(0,0,s*.026,0,Math.PI*2);c.fill();
 }
 c.restore();
}
// 小铅笔跟随杯外伙伴：用 canvas 的实际渲染矩形换算，桌面缩放/手机放大都贴得住
function startFx(b,type,from){
 if(!b)return;const color=THEME[type]||THEME.plain;
 b.fx={t:0,dur:520,type,from:from||b.speciesKey||'plain'};
 if(!state.settings.motion)return;
 particles.push({kind:'ring',x:b.position.x,y:b.position.y,r:8,color,life:.5});
 for(let i=0;i<5;i++)particles.push({kind:'drop',x:b.position.x+(i-2)*8,y:LIQUID_Y-14,vx:(i-2)*6+(Math.random()-.5)*10,vy:40+Math.random()*30,color,life:.62,delay:i*.045});
 for(let i=0;i<4;i++)particles.push({kind:'mood',shape:'star',color,x:b.position.x+(Math.random()-.5)*26,y:b.position.y+(Math.random()-.5)*20,vx:(Math.random()-.5)*40,vy:-20-Math.random()*30,life:.7,radial:true});
}
// 惊喜变异：成熟瞬间的闪光（冰晶冷白光 / 黄金暖金星光），并永久给这颗珠一个闪光小标记
function mutationFlash(id,type){
 const b=physical.get(id);if(!b)return;
 const gold=type==='gold',color=gold?'#f3d488':'#d6eef8';
 b.pop=.52;b.blush=gold?0:.7;b.glow=gold?1400:900;
 if(state.settings.motion){
  particles.push({kind:'ring',x:b.position.x,y:b.position.y,r:6,color,life:.75});
  for(let i=0;i<12;i++){const ang=Math.PI*2*i/12,sp=34+Math.random()*44;particles.push({kind:'mood',shape:i%3?'star':'dot',color:i%2?color:'#fff8e2',x:b.position.x,y:b.position.y,vx:Math.cos(ang)*sp,vy:Math.sin(ang)*sp-10,life:1.1,radial:true});}
 }
 addText(b.position.x,b.position.y-b.r-22,gold?'金光一闪 · 金豆来了':'冷雾一闪 · 晶晶来了',gold?'#b8862f':'#5f8592');
 notify(gold?'惊喜突变：黄金珍珠 · 金豆登场！':'惊喜突变：冰晶波波 · 晶晶登场！');
 buddyCheer('mutation');
 pokeSound(type);save();updateUI();
}
function action(kind){if(paused||otherTab)return;hasInteracted=true;const before=new Set(state.discovered);let result;
 if(kind==='feed'){result=C.feed(state);if(result.ok){syncBodies();const b=physical.get(result.id);const [l,r]=innerBounds(145,C.TYPES.plain.r),x=Math.max(l,Math.min(r,195+(Math.random()-.5)*(r-l)*.65));Body.setPosition(b,{x,y:145});Body.setVelocity(b,{x:(Math.random()-.5)*.5,y:0});b.pop=.25;burst(x,130);sound('sugar');notify('添一颗小珍珠，15秒后就长大啦');}}
 if(kind==='brown'){result=C.brown(state);if(result.ok){syncBodies();for(const id of result.ids){const b=physical.get(id);startFx(b,'brown','plain');addText(b.position.x,b.position.y-25,'黑糖！');}sound('sugar');notify('变出了'+result.count+'颗黑糖波霸 · −20金币');}}
 if(kind==='twin'){result=C.magicMerge(state);if(result.ok){syncBodies();const b=physical.get(result.id);Body.setPosition(b,{x:195,y:290});b.pop=.3;startFx(b,'twin','twin');sound('sugar');notify('魔法贴贴成功 · 连体双胞胎到手 · −20金币');}}
 if(kind.startsWith('flavor:')){const key=kind.slice(7);result=C.flavor(state,key);if(result.ok){syncBodies();const b=physical.get(result.id);if(b){b.pop=.3;startFx(b,key,'plain');}sound('sugar');notify('变成'+C.TYPES[key].name+'了 · −'+result.cost+'金币');}}
 if(kind==='merge'){const pair=state.pearls.filter(p=>p.type==='brown'&&p.age>=C.GROW_MS).slice(0,2);if(pair.length<2){notify('需要两颗成熟黑糖波霸');return {ok:false};}if(!startMerge(pair[0].id,pair[1].id,'recipe'))notify('它们正在靠近彼此…');return {ok:true};}
 if(result&&!result.ok)notify(result.reason);
 if(result?.ok){save();updateUI();if(kind!=='feed')onboardingEvent('ingredient');if(state.discovered.some(t=>!before.has(t)))$('goalText').animate([{opacity:.4},{opacity:1}],{duration:600});}
 return result;
}
function startMerge(aId,bId,source){
 if(mergeShow)return false;
 const pa=getPearl(aId),pb=getPearl(bId),ba=physical.get(aId),bb=physical.get(bId);
 if(!pa||!pb||!ba||!bb||pa.type!=='brown'||pb.type!=='brown'||pa.age<C.GROW_MS||pb.age<C.GROW_MS||ba.locked||bb.locked)return false;
 ba.locked=true;bb.locked=true;ba.glow=0;bb.glow=0;Matter.Sleeping.set(ba,false);Matter.Sleeping.set(bb,false);
 autoHarvest=false;resetPointer();
 mergeShow={a:aId,b:bId,ba,bb,source,t:0,dur:350,impacted:false,ax:ba.position.x,ay:ba.position.y,bx:bb.position.x,by:bb.position.y};
 $('hint').textContent=source==='recipe'?'让它们慢慢靠近彼此…':'贴着贴着，好像要合体了…';
 return true;
}
function advanceMerge(ms){const m=mergeShow;if(!m||m.impacted)return;m.t+=ms;const k=Math.min(1,m.t/m.dur),ease=k*k*(3-2*k)*.86,mx=(m.ax+m.bx)/2,my=(m.ay+m.by)/2;
 Body.setPosition(m.ba,{x:m.ax+(mx-m.ax)*ease,y:m.ay+(my-m.ay)*ease});
 Body.setPosition(m.bb,{x:m.bx+(mx-m.bx)*ease,y:m.by+(my-m.by)*ease});
 Body.setVelocity(m.ba,{x:0,y:0});Body.setVelocity(m.bb,{x:0,y:0});
 if(k>=1){m.impacted=true;finishMerge();}
}
function finishMerge(){
 const m=mergeShow;if(!m)return;mergeShow=null;
 const ba=physical.get(m.a),bb=physical.get(m.b);
 const cx=ba&&bb?(ba.position.x+bb.position.x)/2:(m.ax+m.bx)/2,cy=ba&&bb?(ba.position.y+bb.position.y)/2:(m.ay+m.by)/2;
 if(ba){ba.locked=false;ba.pop=.16;}if(bb){bb.locked=false;bb.pop=.16;}
 if(state.settings.motion){particles.push({kind:'ring',x:cx,y:cy,r:5,life:.55,color:'#f0dcb4'});for(let i=0;i<12;i++){const ang=Math.PI*2*i/12,sp=30+Math.random()*26;particles.push({kind:'mood',shape:i%3?'dot':'star',color:i%2?'#f5e6c8':'#c8924f',x:cx,y:cy,vx:Math.cos(ang)*sp,vy:Math.sin(ang)*sp,life:.95,radial:true});}}
 sound('pop');
 const before=new Set(state.discovered),res=C.merge(state,m.a,m.b);
 if(!res.ok)return;
 syncBodies();
 const nb=physical.get(res.id);
 if(nb){Body.setPosition(nb,{x:cx,y:cy});nb.pop=.42;nb.blink=1800;nb.blinkT=0;Matter.Sleeping.set(nb,false);}
 burst(cx,cy,'#d8a878');
 notify(m.source==='recipe'?'新的发现：连体双胞胎！':'它们贴着贴着，变成连体双胞胎啦！');
 $('hint').textContent='双胞胎在杯底挤在一起，戳一下试试';
 if(state.discovered.some(t=>!before.has(t)))$('goalText').animate([{opacity:.4},{opacity:1}],{duration:600});
 save();updateUI();
}
function cancelMerge(){if(!mergeShow)return;const m=mergeShow;mergeShow=null;if(m.ba)m.ba.locked=false;if(m.bb)m.bb.locked=false;}
function stickPair(a,b){
 if(mergeShow||!a.pearlId||!b.pearlId||a.locked||b.locked)return;
 if(nowSim-lastStirAt>800)return; // 只有玩家在搅拌时才累计“贴贴值”
 if(Math.hypot(a.velocity.x-b.velocity.x,a.velocity.y-b.velocity.y)<1.2)return;
 const pa=getPearl(a.pearlId),pb=getPearl(b.pearlId);
 if(!pa||!pb||pa.type!=='brown'||pb.type!=='brown'||pa.age<C.GROW_MS||pb.age<C.GROW_MS)return;
 const key=Math.min(a.pearlId,b.pearlId)+'-'+Math.max(a.pearlId,b.pearlId);let e=stick.get(key);
 if(!e){if(stick.size>=8)stick.clear();e={a:a.pearlId,b:b.pearlId,count:0,last:-1e9};stick.set(key,e);}
 if(nowSim-e.last<400)return;
 e.last=nowSim;e.count=Math.min(3,e.count+1);a.glow=700;b.glow=700;
 if(state.settings.motion)particles.push({kind:'mood',shape:'heart',color:'#e497a4',x:(a.position.x+b.position.x)/2,y:(a.position.y+b.position.y)/2-10,vx:0,vy:-14,life:1.1});
 if(e.count>=3){stick.delete(key);startMerge(e.a,e.b,'stick');}
}
function goalLine(){
 // 软引导：指向下一颗未发现的珍珠；集齐后整条收起，不再占位
 const order=['brown','twin','berry','taro','cloud'],next=order.find(t=>!state.discovered.includes(t));
 const bar=$('goalBar');
 if(!next){bar.hidden=true;return'';}
 bar.hidden=false;
 const r=C.recipeState(state,next),ready=r.state==='ready',icon=$('goalIcon'),src=''+next+'.webp';
 if(!icon.getAttribute('src').endsWith(next+'.webp'))icon.src=src;
 $('recipeBtn').classList.toggle('ready',ready);
 return C.TYPES[next].name+' · '+(ready?'条件已满足，可以去配方试试':r.note);
}
function updateUI(){const mature=state.pearls.filter(p=>p.age>=C.GROW_MS).length,species=Object.keys(C.TYPES).length;
 const scene=document.querySelector('.scene');scene.dataset.theme=state.currentTheme||'afternoon';scene.dataset.motion=state.settings.motion?'on':'off';
 // 主屏极简口碑标签：只在左上角副标旁显示等级、称号与累计出杯，不堆进度条
 const shopInfo=C.shopInfo(state),chip=$('shopRecordChip');
 if(chip){const label='Lv.'+shopInfo.level+' '+shopInfo.title+' · 已出 '+shopInfo.orders+' 杯 ▾';if(chip.textContent!==label)chip.textContent=label;}
 $('gold').textContent=Math.floor(state.gold).toLocaleString('zh-CN');$('discoveryCount').textContent=state.discovered.length+' / '+species;
 // 温度胶囊
 const temp=C.TEMPS[state.temperature]||C.TEMPS.room;
 $('tempIcon').textContent=temp.icon;$('tempLabel').textContent=temp.label;$('tempDeg').textContent=temp.deg;$('tempChip').dataset.temp=state.temperature;
 // 当前茶底（胶囊保持紧凑，完整风味名放在辅助说明里）
 const teaBase=C.TEA_BASES[state.currentTeaBase]||C.TEA_BASES.classic;$('teaChip').dataset.tea=state.currentTeaBase||'classic';$('teaChip').title=teaBase.name+' · 点击换茶';
 const boost=$('teaBoost'),brownBoost=C.brownWarmOn(state),matchaBoost=C.matchaTipOn(state);boost.hidden=!brownBoost&&!matchaBoost;boost.textContent=brownBoost?'黑糖热效：金豆翻倍·保底更快':'抹茶清香：交单+10%';boost.classList.toggle('matcha',!brownBoost&&matchaBoost);
 // 幸运糖罐 + 今日热卖
 const jar=Math.round(state.luckyJar||0),full=jar>=100;
 $('luckyLabel').textContent=full?'糖罐满啦 · 下颗必出稀有 ✦':'幸运糖罐 '+jar+'%';
 $('luckyChip').classList.toggle('full',full);
 $('luckyPopTitle').textContent='幸运糖罐（当前 '+jar+'%）';if(luckyOpen)renderLuckyRecipes();
 const hot=C.hotType(state,Date.now()),hotChip=$('hotChip');
 if(hot){hotChip.hidden=false;hotChip.textContent='今日热卖 ×1.5 · '+(C.TYPES[hot].nick||C.TYPES[hot].name)+(C.dutyOn(state)?' · 值日店长':'');}else hotChip.hidden=true;
 // 值日店长：桌边伙伴与今日热卖同品种时，头顶亮起暖金小星星并报喜一次
 const duty=!!C.dutyOn(state);
 if(BUDDY.dutyOnCache!==duty){BUDDY.dutyOnCache=duty;BUDDY.dutySaid=false;if(duty&&!lateNight()){buddySpeak(DUTY_LINE,5600);BUDDY.dutySaid=true;}}
 const order=state.orders&&state.orders[0];
 if(order){const items=order.items||[];
  const ready=order.need>order.got&&items.every(it=>state.pearls.filter(p=>p.type===it.type&&p.age>=C.GROW_MS).length>=it.need-it.got)&&!otherTab;
  // 双拼订单走紧凑图文「图标×1 图标×1」，不拼长名字、不出现省略号；单品种保持「2 × 品名」
  const double=items.length>1,item1=$('orderItem1'),item2=$('orderItem2'),txt=$('orderText');
  if(double){
   if(item1)item1.hidden=false;if(item2)item2.hidden=false;
   if(txt){txt.hidden=true;txt.textContent='';}
   const c1=$('orderCount1'),c2=$('orderCount2');if(c1)c1.textContent='×'+items[0].need;if(c2)c2.textContent='×'+(items[1]?items[1].need:0);
  }else{
   if(item1)item1.hidden=false;if(item2)item2.hidden=true;
   const c1=$('orderCount1'),c2=$('orderCount2');if(c1)c1.textContent='';if(c2)c2.textContent='';
   if(txt){txt.hidden=false;txt.textContent=items[0]?items[0].need+' × '+C.TYPES[items[0].type].name:'';}
  }
  $('orderProgress').textContent=order.got+'/'+order.need;$('orderBonus').textContent='+'+order.bonus+'金';
  const paintIcon=(el,type)=>{if(!el)return;if(!type){el.hidden=true;return;}el.hidden=false;const src=''+type+'.webp';if(!el.getAttribute('src').endsWith(type+'.webp'))el.src=src;};
  paintIcon($('orderIcon'),items[0]&&items[0].type);paintIcon($('orderIcon2'),items[1]&&items[1].type);
  if($('orderIcon'))$('orderIcon').alt=items[0]?(C.TYPES[items[0].type].name||''):'';
  if($('orderIcon2'))$('orderIcon2').alt=items[1]?(C.TYPES[items[1].type].name||''):'';
  $('orderCard').setAttribute('aria-label','今日订单：'+items.map(it=>it.need+'份'+(C.TYPES[it.type].name||'')).join('、')+'，进度 '+order.got+'/'+order.need);
  const vip=order.kind==='vip';$('orderCard').classList.toggle('vip',vip);$('orderVip').hidden=true;document.querySelector('#orderCard .order-tag').textContent=vip?'熟客 · 2倍':'订单';
  $('orderVoice').hidden=!vip;$('orderVoice').textContent=vip?(order.voice||'老顾客：想吃点喜欢的珍珠~'):'';
  $('orderCard').classList.toggle('ready',ready);
  const reroll=$('orderReroll');reroll.classList.toggle('deliver',ready);reroll.textContent=ready?'交单':'换';reroll.disabled=otherTab;}
 const cupCapacity=C.capacityOf(state);
 $('cupCapacityBtn').textContent=state.pearls.length+' / '+cupCapacity+' 颗';$('cupCapacityBtn').setAttribute('aria-label','当前 '+state.pearls.length+' / '+cupCapacity+' 颗，点击升级杯子容量');
 $('feedBtn').disabled=state.feedCooldown>0||state.pearls.length>=cupCapacity||otherTab;$('feedLabel').textContent=state.feedCooldown>0?Math.ceil(state.feedCooldown/1000)+'秒后补充':state.pearls.length>=cupCapacity?'杯子满啦':'免费 · 添1颗';
 $('harvestBtn').disabled=!mature||otherTab;$('harvestBtn').classList.toggle('active',autoHarvest);$('harvestBtn').classList.toggle('ready',mature>0&&!otherTab);$('harvestBtn').querySelector('strong').textContent=autoHarvest?'暂停收获':'收获一杯';
 $('harvestLabel').textContent=autoHarvest?'吸溜，一颗接一颗':'或拖吸管';
 $('trayLabel').textContent=trayOpen?'展开中':'选配料';
 for(const card of trayCards){const k=card.dataset.kind,buy=k==='brown'?20:k==='twin'?20:C.FLAVORS[k]?C.FLAVORS[k].cost:1e9;
  const browns=state.pearls.filter(p=>p.type==='brown'&&p.age>=C.GROW_MS).length,plainReady=state.pearls.some(p=>p.type==='plain'&&p.age>=C.GROW_MS);
  // 条件不足只做半透明视觉置灰，仍然可点：点下去用奶油轻提示带路
  const grey=otherTab||state.gold<buy||(k==='twin'?browns<2:!plainReady);
  card.classList.toggle('locked',grey);card.setAttribute('aria-disabled',grey?'true':'false');
  card.classList.toggle('hot',k===hot);}
 $('goalText').textContent=goalLine();
}
// ---------- 长按 0.25 秒拎起小团子：与轻戳 / 搅动 / 吸管完全隔离的一条新手势 ----------
function pearlAt(p){let best=null,bestD=Infinity;for(const b of physical.values()){if(b.locked)continue;const d=Math.hypot(b.position.x-p.x,b.position.y-p.y);if(d<b.r+8&&d<bestD){best=b;bestD=d;}}return best;}
function clearHold(){if(holdTimer){clearTimeout(holdTimer);holdTimer=0;}}
// 落水水花：3~4 颗柔和奶茶微粒 + 一圈很淡的水纹
function milkSplash(x,y){if(!state.settings.motion)return;particles.push({kind:'ring',x,y,r:6,color:'#f3ddbc',life:.4});for(let i=0;i<4;i++)particles.push({kind:'drop',x:x+(Math.random()-.5)*16,y:y-2,vx:(Math.random()-.5)*70,vy:-46-Math.random()*34,color:i%2?'#f2dcbb':'#e3c39a',life:.42+Math.random()*.12});}
function enterLift(b){
 holdTimer=0;pointer.mode='lift';liftBody=b;
 b.lifted=true;b.liftT=0;b.liftPhase=Math.random()*6.28;b.liftContact=0;b.pop=.1;
 Matter.Sleeping.set(b,false);Body.setVelocity(b,{x:0,y:0});Body.setAngularVelocity(b,0);
 liftSound();
 addText(b.position.x,b.position.y-b.r-16,LIFT_LINES[Math.floor(Math.random()*LIFT_LINES.length)]);
 $('hint').textContent='慢慢拎着它晃一晃，松手就会噗通落回去';
}
// 拎起中的成熟黑糖，身边另一颗成熟黑糖：贴住 0.4 秒（或松手时贴着）直接免费合体
function liftMateOf(b){let best=null,bestD=Infinity;for(const o of physical.values()){if(o===b||o.locked||o.lifted)continue;const q=getPearl(o.pearlId);if(!q||q.type!=='brown'||q.age<C.GROW_MS)continue;const d=Math.hypot(o.position.x-b.position.x,o.position.y-b.position.y);if(d<b.r+o.r+3&&d<bestD){best=o;bestD=d;}}return best;}
function triggerLiftMerge(b,o){if(mergeShow)return false;b.lifted=false;b.liftContact=0;liftBody=null;if(pointer.mode==='lift')pointer.mode=null;return startMerge(b.pearlId,o.pearlId,'lift');}
function liftDown(){
 clearHold();const b=liftBody;if(!b)return;
 const p=getPearl(b.pearlId);
 if(p&&p.type==='brown'&&p.age>=C.GROW_MS){const mate=liftMateOf(b);if(mate&&triggerLiftMerge(b,mate))return;}
 liftBody=null;b.lifted=false;b.liftContact=0;b.pop=.12;Matter.Sleeping.set(b,false);
 Body.setVelocity(b,{x:Math.max(-1.4,Math.min(1.4,b.velocity.x||0)),y:1.8});
 // 已经在液面以下就直接溅一下；否则等它自己穿过液面时再出水花 + 噗通
 if(b.position.y>=LIQUID_Y-4){milkSplash(b.position.x,LIQUID_Y+2);plopSound();}else b.splashAt=LIQUID_Y;
}
// 静置时每隔 6~9 秒，随机一颗团子做一次温柔慢动作（纯视觉，不动物理）
function idleCue(){
 if(!state.settings.motion)return;
 const list=[...physical.values()].filter(b=>!b.locked&&!b.lifted&&getPearl(b.pearlId));
 if(!list.length)return;
 const b=list[Math.floor(Math.random()*list.length)],p=getPearl(b.pearlId),roll=Math.random();
 // 香芋：缓缓冒出 zZz 泡泡
 if(p.type==='taro'&&roll<.45){
  for(let i=0;i<3;i++)particles.push({kind:'mood',shape:'bubble',color:'#c3b2dd',x:b.position.x+(Math.random()-.5)*14,y:b.position.y-b.r*.9,vx:(Math.random()-.5)*8,vy:-11-Math.random()*7,life:1.3+i*.14});
  particles.push({kind:'text',x:b.position.x+b.r*.72,y:b.position.y-b.r-8,text:'z',color:'#b3a0cc',life:1});
  return;
 }
 // 相邻贴近的两颗之间，轻轻浮出一颗极淡小爱心
 if(roll<.62){
  let mate=null,bd=Infinity;
  for(const o of list){if(o===b)continue;const d=Math.hypot(o.position.x-b.position.x,o.position.y-b.position.y);if(d<bd&&d<(b.r+o.r)*2){mate=o;bd=d;}}
  if(mate){particles.push({kind:'mood',shape:'heart',color:'#e9a9b3',x:(b.position.x+mate.position.x)/2,y:(b.position.y+mate.position.y)/2-6,vx:0,vy:-9,life:1.7});return;}
 }
 // 兜底：缓慢歪头 1.5 秒再回正
 b.tiltAt=nowSim;b.tiltAmp=(Math.random()<.5?-1:1)*(.07+Math.random()*.04);
}
function resetPointer(){clearHold();if(liftBody){liftBody.lifted=false;liftBody.liftContact=0;liftBody=null;}pointer.id=null;pointer.mode=null;straw.dragging=false;combo=0;}
function pos(e){const rect=canvas.getBoundingClientRect();return {x:(e.clientX-rect.left)/rect.width*W,y:(e.clientY-rect.top)/rect.height*H};}
// 吸管隐形热区：总宽 56px，覆盖从杯口上方伸出段到管口的整根吸管，命中即优先拖动吸管
const STRAW_HIT_HALF=28;
function inStrawHit(p){return p.y>=straw.y-STRAW_LEN-14&&p.y<=straw.y+10&&Math.abs(p.x-straw.x)<=STRAW_HIT_HALF;}
canvas.addEventListener('pointerdown',e=>{if(paused||otherTab||pointer.id!==null)return;e.preventDefault();hasInteracted=true;sound();deliverList=[];if(teaOpen)setTeaPanel(false);if(trayOpen)setTray(false);const p=pos(e);Object.assign(pointer,{id:e.pointerId,x:p.x,y:p.y,lastX:p.x,lastY:p.y,originX:p.x,originY:p.y,downAt:performance.now(),moved:false});canvas.setPointerCapture(e.pointerId);
 // 桌边伙伴优先：轻点它只做陪伴互动，不进入搅动/拎起/吸管任何手势
 if(Math.hypot(p.x-BUDDY.x,p.y-BUDDY.y)<budSize()/2+6){pointer.mode='buddy';buddyTap();return;}
 // 姓名牌：展开「店长休息室」，改名 / 换店长 / 换装都在这一屏里完成
 const plate=BUDDY.plate;
 if(plate&&Math.abs(p.y-plate.y)<=plate.h/2+6&&Math.abs(p.x-plate.x)<=plate.w/2+4){pointer.mode='buddy';openHut();return;}
 // 吸管热区优先于杯内搅拌：热区覆盖整根吸管（含杯口上方伸出段），总宽 56px
 if(inStrawHit(p)){pointer.mode='straw';straw.dragging=true;autoHarvest=false;sipStreak=0;sipAt=0;pointer.offsetY=straw.y-p.y;$('hint').textContent='把吸管靠近成熟珍珠，轻轻吸溜';}
 else if(p.y>100&&p.y<420){pointer.mode='stir';autoHarvest=false;$('hint').textContent='缓缓搅一圈，松手让这一杯慢下来';
  // 触碰即解锁：手指一落进杯里就唤醒全杯珍珠，慢划也能立刻流动
  for(const b of physical.values())Matter.Sleeping.set(b,false);
  // 手指刚好压在某颗团子上：等 250ms。原地不动才进入拎起模式；先动或先松手都保持原手势
  const held=pearlAt(p);
  if(held)holdTimer=setTimeout(()=>{holdTimer=0;
   if(pointer.id===null||pointer.mode!=='stir')return;
   if(Math.hypot(pointer.x-pointer.originX,pointer.y-pointer.originY)>8)return;
   enterLift(held);},250);}
 else pointer.mode='idle';updateUI();});
canvas.addEventListener('pointermove',e=>{if(pointer.id!==e.pointerId)return;e.preventDefault();const p=pos(e),dx=p.x-pointer.lastX,dy=p.y-pointer.lastY;pointer.moved ||= Math.hypot(p.x-pointer.originX,p.y-pointer.originY)>7;pointer.lastX=p.x;pointer.lastY=p.y;pointer.x=p.x;pointer.y=p.y;
 // 移动超过 8px 说明是想搅动，立刻取消拎起计时
 if(holdTimer&&Math.hypot(p.x-pointer.originX,p.y-pointer.originY)>8)clearHold();
 if(pointer.mode==='straw'){straw.x=Math.max(104,Math.min(286,p.x));straw.y=Math.max(168,Math.min(400,p.y+pointer.offsetY));}
 else if(pointer.mode==='stir'&&pointer.moved){lastStirAt=nowSim;shake=Math.min(1,Math.hypot(dx,dy)/12);onboardingEvent('stir');
  // 搅拌输入先做 lerp 平滑，再注入流场；慢速划圈也按方向给足涡流强度
  const vx=Math.max(-26,Math.min(26,dx)),vy=Math.max(-26,Math.min(26,dy)),spd=Math.hypot(vx,vy)||1;flow.x+=(vx*.6-flow.x)*.32;flow.y+=(vy*.6-flow.y)*.32;
  const rx=p.x-195,ry=p.y-262,rt=Math.hypot(rx,ry)||1,tang=(rx*vy-ry*vx)/(rt*spd)*Math.min(1,spd/6);flow.swirl+=(Math.max(-1,Math.min(1,tang))-flow.swirl)*.28;
  flow.trail.push({x:p.x,y:p.y,t:nowSim});while(flow.trail.length>10)flow.trail.shift();}});
function endPointer(e){if(e.pointerId!==pointer.id)return;
 if(pointer.mode==='lift')liftDown();
 else if(e.type==='pointerup'&&pointer.mode==='stir'&&!pointer.moved){let selected=null,dist=Infinity;for(const b of physical.values()){const d=Math.hypot(b.position.x-pointer.x,b.position.y-pointer.y);if(!b.locked&&d<b.r+10&&d<dist){selected=b;dist=d;}}if(selected){pokeReact(selected,getPearl(selected.pearlId));}}
 resetPointer();if(canvas.hasPointerCapture(e.pointerId))canvas.releasePointerCapture(e.pointerId);}
// 戳击：每颗团子专属音色 + 微表情
function pokeReact(b,p){
 if(!b||!p)return;onboardingEvent('poke');const t=p.type,x=b.position.x,y=b.position.y;
 b.pop=.18;b.idle=0;b.sleep=0;Matter.Sleeping.set(b,false);
 b.squash=.075;b.squashVel=0;b.squashCd=nowSim+180;b.squashAng=Math.atan2(y-pointer.y,x-pointer.x);
 if(p.age<C.GROW_MS){burst(x,y-12,'#dca8a0');$('hint').textContent='小珍珠还在长大，先陪它玩一会儿';pokeSound('plain');return;}
 pokeSound(t);
 const cfg=C.TYPES[t];$('hint').textContent=cfg.lines[Math.floor(Math.random()*cfg.lines.length)];
 if(t==='plain'){b.blush=1;b.pop=.22;Body.setVelocity(b,{x:b.velocity.x,y:-1.2});particles.push({kind:'mood',shape:'note',color:'#c9a25e',x:x+9,y:y-b.r-2,vx:8,vy:-28,life:1.1});}
 else if(t==='brown'){Body.setVelocity(b,{x:b.velocity.x,y:-2.4});for(let i=0;i<4;i++)particles.push({kind:'mood',shape:'star',color:'#c98f46',x:x+(Math.random()-.5)*22,y:y-b.r*.6,vx:(Math.random()-.5)*30,vy:-26-Math.random()*22,life:.9});}
 else if(t==='berry'){b.blush=1;Body.setVelocity(b,{x:b.velocity.x,y:-.9});for(let i=0;i<2;i++)particles.push({kind:'mood',shape:'heart',color:'#e88fa0',x:x+(i?9:-9),y:y-b.r-2,vx:(i?16:-16),vy:-30,life:1.1});}
 else if(t==='taro'){b.sleep=0;b.angularVelocity+=.02;Body.setVelocity(b,{x:b.velocity.x+(Math.random()-.5)*1.2,y:-.6});for(let i=0;i<3;i++)particles.push({kind:'mood',shape:'bubble',color:'#b9a6d4',x:x+(Math.random()-.5)*18,y:y-b.r-6,vx:(Math.random()-.5)*14,vy:-22,life:.9});}
 else if(t==='cloud'){Body.setVelocity(b,{x:b.velocity.x,y:Math.min(b.velocity.y,-1.5)});for(let i=0;i<4;i++)particles.push({kind:'mood',shape:'puff',color:'#fff8e6',x:x+(Math.random()-.5)*20,y:y-b.r*.4,vx:(Math.random()-.5)*22,vy:-18-Math.random()*14,life:.8});}
 else if(t==='twin'){b.swayBoost=1;Body.setVelocity(b,{x:b.velocity.x+(Math.random()-.5)*.5,y:-.8});for(let i=0;i<2;i++)particles.push({kind:'mood',shape:'note',color:'#cf9f77',x:x+(i?12:-12),y:y-b.r-4,vx:(i?14:-14),vy:-26,life:1});}
 else if(t==='ice'){b.blush=1;b.pop=.2;for(let i=0;i<3;i++)particles.push({kind:'mood',shape:'bubble',color:'#bcdcea',x:x+(Math.random()-.5)*20,y:y-b.r,vy:-18-Math.random()*10,vx:(Math.random()-.5)*16,life:.9});}
 else if(t==='gold'){b.glow=900;b.pop=.24;for(let i=0;i<4;i++)particles.push({kind:'mood',shape:'star',color:'#f0cf7a',x:x+(Math.random()-.5)*24,y:y-b.r*.5,vx:(Math.random()-.5)*32,vy:-24-Math.random()*20,life:1});}
}
canvas.addEventListener('pointerup',endPointer);canvas.addEventListener('pointercancel',endPointer);canvas.addEventListener('lostpointercapture',()=>{liftDown();resetPointer();});
// 真机防误拖：canvas 上的触摸一律由游戏接管，杜绝 iOS 拖动整页 / 下拉刷新 / 回弹
for(const ev of ['touchstart','touchmove'])canvas.addEventListener(ev,e=>{if(e.cancelable)e.preventDefault();},{passive:false});
const tray=$('tray'),trayCards=[...tray.querySelectorAll('.tray-card')];let trayOpen=false;
// 幸运糖罐说明气泡：点标签展开，点任意空白 / Esc / 收起小料台自动关闭
const luckyChip=$('luckyChip'),luckyPop=$('luckyPop');let luckyOpen=false;
function setLuckyPop(open){luckyOpen=!!open;luckyPop.hidden=!luckyOpen;luckyChip.setAttribute('aria-expanded',luckyOpen?'true':'false');if(luckyOpen)renderLuckyRecipes();}
function renderLuckyRecipes(){const el=$('luckyRecipes');if(!el)return;el.innerHTML=Object.entries(C.TYPES).map(([id,t])=>{const found=state.discovered.includes(id);return '<div class="lucky-recipe'+(found?'':' locked')+'"><strong>'+(found?t.nick:'???')+'</strong><span>'+(found?C.recipeText(state,id):'尚未解锁 · ???')+'</span></div>';}).join('');}
luckyChip.onclick=e=>{e.stopPropagation();hasInteracted=true;setLuckyPop(!luckyOpen);};
document.addEventListener('pointerdown',e=>{if(luckyOpen&&!luckyPop.contains(e.target)&&!luckyChip.contains(e.target))setLuckyPop(false);},true);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&luckyOpen)setLuckyPop(false);});
// ---- 茶底选择：顶部小胶囊 + 横向奶油卡片；与小料台互斥，不遮挡杯子 ----
const teaPanel=$('teaPanel'),teaScroll=$('teaScroll');let teaOpen=false,teaPour=null;
function renderTeaCards(){
 teaScroll.innerHTML='';
 for(const [id,base] of Object.entries(C.TEA_BASES)){
  const unlocked=(state.unlockedTeaBases||['classic']).includes(id),active=state.currentTeaBase===id,card=document.createElement('button');
  card.className='tea-card'+(active?' active':'')+(unlocked?'':' locked');card.dataset.tea=id;
  card.innerHTML='<i class="tea-swatch" style="--tea-a:'+base.colors[0]+';--tea-b:'+base.colors[1]+'"></i><span class="tea-copy"><strong>'+base.name+'</strong><small>'+base.effect+'</small><em>'+(active?'正在使用':unlocked?'点击换茶':base.cost+' 金解锁')+'</em></span>';
  card.setAttribute('aria-label',(unlocked?'切换':'解锁')+base.name);
  card.onclick=()=>chooseTeaBase(id);teaScroll.appendChild(card);
 }
}
function setTeaPanel(open){
 teaOpen=!!open;teaPanel.hidden=!teaOpen;$('teaChip').setAttribute('aria-expanded',teaOpen?'true':'false');
 if(teaOpen){autoHarvest=false;deliverList=[];resetPointer();if(trayOpen)setTray(false);setLuckyPop(false);renderTeaCards();}
}
function chooseTeaBase(id){
 if(paused||otherTab)return;hasInteracted=true;
 const previous=state.currentTeaBase||'classic',result=C.selectTeaBase(state,id);
 if(!result.ok){notify(result.reason);renderTeaCards();return;}
 if(result.changed){teaPour={from:previous,to:id,start:nowSim,dur:state.settings.motion?550:1};pourSound();}
 save();updateUI();renderTeaCards();
 const base=C.TEA_BASES[id];notify(result.purchased?'已解锁 '+base.name+' · 新茶底慢慢倒好啦':result.changed?'已换成 '+base.name+' · 这一杯有新香气':base.name+' 正在杯里，不用重复解锁哦');
}
$('teaChip').onclick=()=>{hasInteracted=true;sound('tap');setTeaPanel(!teaOpen);};
// ---- 店长休息室：预览态换人 + 三槽混搭衣柜 + 甜品投喂与亲密度 ----
function accessorySVG(id){
 const shapes={
  bow:'<path d="M29 29C18 13 6 17 10 30c3 10 13 8 21 4M35 29c11-16 23-12 19 1-3 10-13 8-21 4" fill="#EFA8B5" stroke="#B97683" stroke-width="2"/><circle cx="32" cy="32" r="6" fill="#F7C4CC" stroke="#B97683" stroke-width="2"/>',
  gingham:'<path d="M29 30 9 18v28l20-12M35 30l20-12v28L35 34" fill="#C85D58" stroke="#8F4542" stroke-width="2"/><path d="m15 22 10 6m-10 5 10 6m24-17-10 6m10 5-10 6M12 27h12m16 0h12" stroke="#FFF3E8" stroke-width="2"/><rect x="27" y="26" width="10" height="12" rx="3" fill="#A84744"/>',
  retroGlasses:'<g fill="#4A5640" stroke="#C9A24A" stroke-width="2.5"><rect x="8" y="27" width="21" height="13" rx="5"/><rect x="35" y="27" width="21" height="13" rx="5"/><path d="M29 32h6" fill="none"/></g><path d="M8 30 3 26m53 4 5-4" stroke="#C9A24A" stroke-width="2.5" stroke-linecap="round"/>',
  beret:'<path d="M13 36c-2-15 10-25 25-23 12 1 18 10 16 23z" fill="#9B87AE" stroke="#6E5B80" stroke-width="2"/><path d="M12 36c13 5 30 5 43 0" stroke="#6E5B80" stroke-width="5" stroke-linecap="round"/><path d="M34 13c0-5 4-7 7-8" stroke="#6E5B80" stroke-width="3" stroke-linecap="round"/>',
  nightcap:'<path d="M12 40c0-18 11-28 25-27 12 1 17 9 18 18-9-5-16-3-22 9z" fill="#F4F0E7" stroke="#A99EBC" stroke-width="2"/><path d="M12 40c11 5 24 5 34 0" stroke="#A99EBC" stroke-width="6" stroke-linecap="round"/><circle cx="53" cy="28" r="7" fill="#FFFDF7" stroke="#A99EBC" stroke-width="2"/><path d="m25 22 2 4 4 1-4 2-2 4-2-4-4-2 4-1z" fill="#D9C581"/>',
  sprout:'<path d="M32 48c-2-10 1-18 0-24" stroke="#7FA876" stroke-width="3" fill="none" stroke-linecap="round"/><ellipse cx="20" cy="22" rx="10" ry="6" transform="rotate(-24 20 22)" fill="#A8CF9C" stroke="#6D9668" stroke-width="2"/><ellipse cx="43" cy="17" rx="9" ry="5.5" transform="rotate(22 43 17)" fill="#BCDCAA" stroke="#6D9668" stroke-width="2"/>',
  crown:'<path d="M15 40V24l9 7 8-11 8 11 9-7v16z" fill="#F0CB72" stroke="#B98D3D" stroke-width="2"/><circle cx="32" cy="34" r="3" fill="#FFF6DA"/><circle cx="21" cy="35" r="2" fill="#E2A6B4"/><circle cx="43" cy="35" r="2" fill="#E2A6B4"/>',
  scarf:'<ellipse cx="30" cy="24" rx="18" ry="6" fill="#D59A86" stroke="#A8705F" stroke-width="2"/><path d="m16 20 3 5m4-6 3 5m4-6 3 5m4-6 3 5" stroke="#B57E6C" stroke-width="2"/><rect x="40" y="22" width="9" height="20" rx="3" fill="#CF9077" stroke="#A8705F" stroke-width="2"/><path d="M41 28h7m-7 5h7" stroke="#B57E6C" stroke-width="2"/>',
  satchel:'<path d="M14 12c6 12 18 16 30 24" stroke="#B99A6D" stroke-width="3" fill="none" stroke-linecap="round"/><rect x="36" y="34" width="17" height="15" rx="3" fill="#CFB489" stroke="#9C7C50" stroke-width="2"/><path d="M36 41h17" stroke="#9C7C50" stroke-width="2"/><circle cx="44" cy="41" r="2" fill="#8F7048"/>',
  bellCollar:'<path d="M11 26c8 6 34 6 42 0" stroke="#C98A95" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="32" cy="38" r="7" fill="#F2D27E" stroke="#C1A049" stroke-width="2"/><path d="M29 44h6" stroke="#C1A049" stroke-width="2"/><circle cx="30" cy="36" r="1.6" fill="#FFF8E8"/>',
  woodSlice:'<ellipse cx="32" cy="36" rx="27" ry="10" fill="#E2C69B" stroke="#A9834F" stroke-width="2"/><ellipse cx="32" cy="36" rx="19" ry="7" fill="none" stroke="#C2A273" stroke-width="1.6"/><ellipse cx="32" cy="36" rx="10" ry="3.5" fill="none" stroke="#C2A273" stroke-width="1.6"/>',
  caramelCloth:'<ellipse cx="32" cy="36" rx="27" ry="10" fill="#D9A273" stroke="#A3703F" stroke-width="2"/><path d="M9 32h46M9 40h46M22 27v18m20-18v18" stroke="#FFF7E8" stroke-width="1.6" opacity=".65"/>',
  laceDoily:'<g fill="#FBF5E9" stroke="#D8C9AD" stroke-width="1.6"><circle cx="10" cy="36" r="6"/><circle cx="19" cy="31" r="5"/><circle cx="28" cy="29" r="5"/><circle cx="37" cy="29" r="5"/><circle cx="46" cy="31" r="5"/><circle cx="55" cy="36" r="6"/><ellipse cx="32" cy="36" rx="25" ry="9"/></g><ellipse cx="32" cy="36" rx="18" ry="6" fill="none" stroke="#E3D5BB" stroke-width="1.6"/>',
  sakuraPlate:'<ellipse cx="32" cy="36" rx="27" ry="10" fill="#F9E6E4" stroke="#D9A9A6" stroke-width="2"/><ellipse cx="32" cy="36" rx="19" ry="6.5" fill="none" stroke="#E6BEBB" stroke-width="1.6"/><g fill="#F3B9C2"><ellipse cx="32" cy="30" rx="5" ry="3"/><ellipse cx="40" cy="35" rx="5" ry="3" transform="rotate(50 40 35)"/><ellipse cx="37" cy="43" rx="5" ry="3" transform="rotate(-40 37 43)"/><ellipse cx="27" cy="43" rx="5" ry="3" transform="rotate(40 27 43)"/><ellipse cx="24" cy="35" rx="5" ry="3" transform="rotate(-50 24 35)"/></g>'
 };
 return '<svg class="hut-swatch" viewBox="0 0 64 64" aria-hidden="true">'+(shapes[id]||'')+'</svg>';
}
const HUT_TAB_LABEL={head:'头顶',neck:'颈部与身侧',coaster:'脚下杯垫'};
let hutPreview=null,hutTab='head',hutCheer=null,hutTrial=null;
const hutType=()=>C.TYPES[hutPreview]?hutPreview:state.buddy.type;
const hutNick=type=>type===state.buddy.type?state.buddy.nick:(C.TYPES[type]||C.TYPES.plain).nick;
function buddyRosterList(){
 return [...new Set([...Object.keys(C.TYPES).filter(t=>state.discovered.includes(t)),state.buddy.type])];
}
// 已解锁珍珠头像栏：点头像只切换「预览中」的小伙伴，绝不直接换班
function hutRosterItems(){
 const hot=C.hotType(state,Date.now()),type=hutType();
 return buddyRosterList().map(t=>{const cfg=C.TYPES[t],duty=t===state.buddy.type,active=t===type;
  return '<button class="hut-ava'+(active?' active':'')+'" data-buddy="'+t+'" aria-pressed="'+(active?'true':'false')+'" aria-label="预览'+esc(cfg.nick)+(duty?'（正在值班）':'')+'"><span class="hut-ava-img"><img src="'+t+'.webp" alt=""></span>'+(duty?'<span class="hut-duty-tag">值班中</span>':'')+(t===hot?'<span class="hut-star" aria-hidden="true">✦</span>':'')+'<strong>'+esc(cfg.nick)+'</strong></button>';}).join('');
}
function hutDutyLabel(){
 const type=hutType(),hot=C.hotType(state,Date.now())===type;
 if(type===state.buddy.type)return {onDuty:true,text:'✓ 正在值班中'};
 return {onDuty:false,text:hot?'请它来值班 · 热卖加成':'请它来值班'};
}
// 热卖加成提示：跟着预览中的小伙伴实时改写
function hutHotTip(){
 const hot=C.hotType(state,Date.now()),type=hutType();
 if(!hot)return '今天还没有热卖珍珠，慢慢养就好';
 if(type===hot)return type===state.buddy.type?'✦ 今日热卖 · '+C.TYPES[hot].nick+' 正在值班：收获与订单 ×1.5，订单小费 +10%':'✦ 今日热卖 · 请它来值班后：收获与订单 ×1.5，订单小费 +10%';
 return '今日热卖是「'+C.TYPES[hot].nick+'」'+(state.buddy.type===hot?' · 它正在桌边值班':' · 请它来值班可得 ×1.5 与小费 +10%');
}
function hutFeedBar(){
 return '<div class="hut-feed" role="group" aria-label="投喂甜品">'+Object.entries(C.DESSERTS).map(([id,d])=>'<button class="hut-feed-btn" data-dessert="'+id+'" aria-label="投喂'+d.name+'，'+d.cost+'金币，增加'+d.exp+'亲密度"><strong>'+d.name+'</strong><small>'+d.cost+' 金 · +'+d.exp+' 亲密</small></button>').join('')+'</div>';
}
function hutRemain(type,target){
 const o=C.intimacyOf(state,type);let left=Math.max(0,C.intimacyNeed(o.level)-o.exp);
 for(let l=o.level+1;l<target;l++)left+=C.intimacyNeed(l);
 return left;
}
function hutDiaryItems(){
 const type=hutType();
 return C.diaryOf(state,type).map((d,i)=>{
  if(d.unlocked)return '<div class="hut-diary-card"><strong>小秘密日记 '+(i+1)+'</strong><p>「'+esc(d.text)+'」</p></div>';
  return '<div class="hut-diary-card locked"><strong>小秘密日记 '+(i+1)+'</strong><p>🔒 亲密度 Lv.'+d.needLevel+' 解锁 · 还差 '+hutRemain(type,d.needLevel)+' 点亲密</p></div>';
 }).join('');
}
function hutTabItems(){
 return C.OUTFIT_SLOTS.map(slot=>'<button class="hut-tab'+(slot===hutTab?' active':'')+'" role="tab" aria-selected="'+(slot===hutTab?'true':'false')+'" data-tab="'+slot+'">'+HUT_TAB_LABEL[slot]+'</button>').join('');
}
// 试穿态只作用于预览：不改动 state.equippedOutfit，也不扣金币
function hutOutfit(){
 const outfit=Object.assign({head:null,neck:null,coaster:null},state.equippedOutfit||{});
 if(hutTrial&&hutTrial.id&&C.ACCESSORIES[hutTrial.id])outfit[hutTrial.slot]=hutTrial.id;
 return outfit;
}
function hutTryBar(){
 const item=hutTrial&&C.ACCESSORIES[hutTrial.id];
 if(!item)return '<span class="hut-try-hint">点未解锁配饰可先试穿预览，确认购买才扣金币</span>';
 return '<div class="hut-try-head"><span class="hut-try-badge">试穿预览</span><strong>'+esc(item.name)+'</strong><small>'+item.cost+' 金</small><button type="button" class="hut-try-cancel" id="hutCancelTry">取消试穿</button></div>'
  +'<button type="button" class="hut-buy-btn" id="hutBuyBtn">购买「'+esc(item.name)+'」· '+item.cost+' 金</button>';
}
function hutClosetItems(){
 const list=Object.entries(C.ACCESSORIES).filter(([,it])=>it.slot===hutTab);
 const trialId=hutTrial&&hutTrial.slot===hutTab?hutTrial.id:null;
 const items=list.map(([id,item])=>{const unlocked=(state.unlockedAccessories||[]).includes(id),equipped=state.equippedOutfit[hutTab]===id,trial=trialId===id,active=trial||(equipped&&!trialId);
  // 卡片状态词统一三态：佩戴中 / 已拥有 / XXX 金
  const stateWord=(equipped&&!trialId)?'佩戴中':unlocked?'已拥有':item.cost+' 金';
  const aria=(trial?'试穿预览中，确认购买才扣金币':unlocked?(equipped?'正在佩戴':'点击佩戴'):'点击试穿预览，确认购买才扣金币');
  return '<button class="hut-item'+(active?' active':'')+(unlocked?'':' locked')+(trial?' trial':'')+'" data-accessory="'+id+'" data-slot="'+hutTab+'" aria-label="'+aria+esc(item.name)+'">'+accessorySVG(id)+'<strong>'+item.name+'</strong><small>'+stateWord+'</small></button>';}).join('');
 return items+'<button class="hut-item unequip'+(state.equippedOutfit[hutTab]||trialId?'':' active')+'" data-accessory="" data-slot="'+hutTab+'" aria-label="这个位置空着"><span aria-hidden="true">○</span><strong>这个位置空着</strong><small>'+(state.equippedOutfit[hutTab]||trialId?'取下':'空位')+'</small></button>';
}
// 预览大图：与主屏、小票共用 drawPearlOutfit → drawPearlAccessory，锚点一致，所见即所得
function paintHut(){
 const cv=$('hutPreview');if(!cv)return;
 const px=220,dpr=Math.min(devicePixelRatio||1,2);
 cv.width=px*dpr;cv.height=px*dpr;
 const c=cv.getContext('2d');c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,px,px);
 c.beginPath();c.arc(px/2,px/2,px*.45,0,Math.PI*2);c.fillStyle='#f8f1e1';c.fill();c.strokeStyle='#e6dac2';c.lineWidth=2;c.stroke();
 const type=hutType(),img=images[type];if(!img)return;
 const s=px*.58,ih=img.height/img.width*s;
 // 投喂甜品后的原地开心轻跳 + 粉色爱心
 let hop=0,cheer=0;
 if(hutCheer&&hutCheer.type===type){const k=Math.min(1,(nowSim-hutCheer.t)/700);if(k>=1)hutCheer=null;else{hop=-Math.sin(Math.PI*k)*9;cheer=Math.sin(Math.PI*k);}}
 const cx=px/2,cy=px/2+hop,outfit=hutOutfit();
 c.save();c.beginPath();c.arc(px/2,px/2,px*.43,0,Math.PI*2);c.clip();
 drawPearlOutfit(c,type,outfit,cx,cy,s,'under');
 c.drawImage(img,cx-s/2,cy-ih/2,s,ih);
 drawPearlOutfit(c,type,outfit,cx,cy,s,'over');
 if(cheer>0)for(let i=0;i<4;i++){
  const hx=cx+(i%2?1:-1)*(s*.18+i*s*.06),hy=cy-s*.32-((nowSim*.12+i*22)%46);
  c.globalAlpha=.55*cheer;c.fillStyle='#ee9fae';c.font=(11+i%2*4)+'px serif';c.textAlign='center';
  c.fillText('♥',hx,hy);c.globalAlpha=1;
 }
 c.restore();
}
function hutMarkup(){
 const type=hutType(),cfg=C.TYPES[type]||C.TYPES.plain,o=C.intimacyOf(state,type),need=C.intimacyNeed(o.level),duty=hutDutyLabel();
 const pct=o.level>=C.INTIMACY_MAX?100:Math.max(0,Math.min(100,Math.round(o.exp/need*100)));
 return '<div class="hut">'
  +'<div class="hut-pinned"><div class="hut-stage"><canvas id="hutPreview" class="hut-preview" width="220" height="220" role="img" aria-label="预览 '+esc(hutNick(type))+' 的试穿效果"></canvas>'
  +'<div class="hut-meta"><strong id="hutNick">'+esc(hutNick(type))+'</strong><span id="hutSpecies">'+(type===state.buddy.type?'值班店长 · ':'预览中 · ')+esc(cfg.name)+'</span>'
  +'<span class="hut-level" id="hutLevel">亲密度 Lv.'+o.level+'</span>'
  +'<div class="hut-intimacy"><span id="hutExpText">'+(o.level>=C.INTIMACY_MAX?'亲密度 Lv.'+o.level+' · 已满级':'亲密度 Lv.'+o.level+' · '+o.exp+'/'+need)+'</span><i class="hut-bar"><b id="hutBar" style="width:'+pct+'%"></b></i></div>'
  +'<span class="hut-together" id="hutTogether">'+(type===state.buddy.type?'正在桌边值班':(state.buddy.met?'想请它来桌边值班吗？':'今天刚搬来桌边'))+'</span></div></div>'
  +'<button class="hut-duty-btn'+(duty.onDuty?' on-duty':'')+'" id="hutDutyBtn" '+(duty.onDuty?'disabled':'')+'>'+duty.text+'</button>'
  +'<div class="hut-trybar" id="hutTryBar">'+hutTryBar()+'</div></div>'
  +'<div class="hut-scroll" id="hutScroll">'
  +'<p class="hut-line" id="hutLine" role="status" aria-live="polite"></p>'
  +'<p class="setting-group-title">小秘密日记 · 亲密度解锁</p>'
  +'<div class="hut-diary" id="hutDiary">'+hutDiaryItems()+'</div>'
  +'<p class="setting-group-title">小衣柜 · 三槽自由混搭</p>'
  +'<div class="hut-tabs" id="hutTabs" role="tablist">'+hutTabItems()+'</div>'
  +'<div class="hut-closet" id="hutCloset">'+hutClosetItems()+'</div>'
  +'<div class="hut-actions"><button class="wide-button secondary" id="hutRename">✎ 改名</button><button class="wide-button secondary" id="hutSwitch" aria-label="只预览下一位已解锁店长">⇄ 看下一位</button></div>'
  +'<p class="setting-foot">点未解锁配饰可先试穿预览，确认喜欢再购买；头顶 / 颈部 / 杯垫可同时各戴一件，配饰会跟着值班店长出现在 3:4 奶茶小票里，随时可取</p>'
  +'<p class="setting-group-title">已解锁珍珠 · 点头像先看预览</p>'
  +'<div class="hut-roster" id="hutRoster" role="group" aria-label="已解锁珍珠头像，点击只预览不换班">'+hutRosterItems()+'</div>'
  +'<p class="hut-boost" id="hutBoost">'+hutHotTip()+'</p>'
  +'<p class="setting-group-title">投喂甜品 · 增加亲密度</p>'
  +hutFeedBar()
  +'</div></div>';
}
// 原地刷新：只改预览、昵称、亲密度、日记、头像选中态，不重建弹窗、不换页
function refreshHut(){
 paintHut();
 const type=hutType(),cfg=C.TYPES[type]||C.TYPES.plain,set=(id,v)=>{const el=$(id);if(el)el.textContent=v;};
 set('hutNick',hutNick(type));set('hutSpecies',(type===state.buddy.type?'值班店长 · ':'预览中 · ')+cfg.name);
 set('hutLevel','亲密度 Lv.'+C.intimacyLevel(state,type));
 set('hutTogether',type===state.buddy.type?'正在桌边值班':(state.buddy.met?'想请它来桌边值班吗？':'今天刚搬来桌边'));
 const o=C.intimacyOf(state,type),need=C.intimacyNeed(o.level);
 set('hutExpText',o.level>=C.INTIMACY_MAX?'亲密度 Lv.'+o.level+' · 已满级':'亲密度 Lv.'+o.level+' · '+o.exp+'/'+need);
 const bar=$('hutBar');if(bar)bar.style.width=(o.level>=C.INTIMACY_MAX?100:Math.max(0,Math.min(100,Math.round(o.exp/need*100))))+'%';
 set('hutBoost',hutHotTip());
 const tryBar=$('hutTryBar');if(tryBar)tryBar.innerHTML=hutTryBar();
 const dutyBtn=$('hutDutyBtn');
 if(dutyBtn){const d=hutDutyLabel();dutyBtn.textContent=d.text;dutyBtn.disabled=d.onDuty;dutyBtn.classList.toggle('on-duty',d.onDuty);}
 const roster=$('hutRoster');
 if(roster){roster.innerHTML=hutRosterItems();bindRoster();}
 const diary=$('hutDiary');if(diary)diary.innerHTML=hutDiaryItems();
 const tabs=$('hutTabs');if(tabs)tabs.innerHTML=hutTabItems();
 const closet=$('hutCloset');if(closet)closet.innerHTML=hutClosetItems();
 bindHutPicker();
 const cv=$('hutPreview');if(cv)cv.setAttribute('aria-label','预览 '+hutNick(type)+' 的试穿效果');
}
function bindRoster(){
 for(const card of $('modalBody').querySelectorAll('#hutRoster [data-buddy]'))card.onclick=()=>{
  if(otherTab||!C.TYPES[card.dataset.buddy])return;
  hutPreview=card.dataset.buddy;sound('tap');refreshHut();
 };
 const roster=$('hutRoster');
 if(roster){const card=roster.querySelector('.hut-ava.active');if(card){const rr=roster.getBoundingClientRect(),cr=card.getBoundingClientRect();roster.scrollLeft+=cr.left-rr.left-(rr.width-cr.width)/2;}}
}
function bindHutPicker(){
 for(const b of $('modalBody').querySelectorAll('[data-tab]'))b.onclick=()=>{hutTab=b.dataset.tab;refreshHut();};
 for(const b of $('modalBody').querySelectorAll('[data-dessert]'))b.onclick=()=>feedDessertInHut(b.dataset.dessert);
 for(const card of $('modalBody').querySelectorAll('#hutCloset [data-accessory]'))card.onclick=()=>chooseAccessory(card.dataset.slot,card.dataset.accessory||null);
 const buyBtn=$('hutBuyBtn');if(buyBtn)buyBtn.onclick=confirmHutPurchase;
 const cancelBtn=$('hutCancelTry');if(cancelBtn)cancelBtn.onclick=cancelHutTrial;
}
function showHutNote(text){
 const el=$('hutLine');if(!el)return;
 el.textContent=text;el.classList.remove('pop');void el.offsetWidth;el.classList.add('pop');
}
// 点了「请它来值班」才真正换班，全程停在休息室里
function takeDuty(){
 if(otherTab)return;
 const type=hutType();if(type===state.buddy.type)return;
 const r=applyBuddy(type);if(!r)return;
 sound('sugar');refreshHut();
 const hot=C.hotType(state,Date.now())===type;
 showHutNote(C.TYPES[type].nick+' 已经到桌边值班啦'+(hot?' · 热卖加成生效中':''));
 notify(C.TYPES[type].nick+' 来桌边值班啦');
}
function feedDessertInHut(id){
 if(paused||otherTab)return;hasInteracted=true;
 const type=hutType(),r=C.feedDessert(state,type,id);
 if(!r.ok){showHutNote(r.reason);notify(r.reason);return;}
 hutCheer={t:nowSim,type};
 save();updateUI();sound('sugar');
 refreshHut();
 if(state.buddy.type===type)BUDDY.hopT=0;
 const extra=r.leveled?(r.level===2?' · 小秘密日记 1 解锁':r.level===5?' · 小秘密日记 2 解锁':''):'';
 showHutNote(C.TYPES[type].nick+'：'+r.line+(r.leveled?'（亲密度升到 Lv.'+r.level+extra+'）':''));
 if(r.leveled)notify(C.TYPES[type].nick+' 的亲密度升到 Lv.'+r.level+extra);
}
function openHut(){
 if(otherTab)return;
 hutPreview=state.buddy.type;hutTrial=null;
 const body=$('modalBody'),top=body.scrollTop;
 modal('店长休息室',hutMarkup());
 $('modal').classList.add('hut-mode');
 paintHut();
 $('hutRename').onclick=()=>buddyRename(openHut);
 $('hutSwitch').onclick=()=>{const list=buddyRosterList(),i=list.indexOf(hutType());hutPreview=list[(i+1)%list.length];sound('tap');refreshHut();};
 $('hutDutyBtn').onclick=takeDuty;
 bindHutPicker();bindRoster();
 if(top>0)body.scrollTop=top;
}
// 衣柜交互：未解锁配饰只进入试穿预览，绝不直接扣金币；确认购买按钮才真正解锁并保存
function chooseAccessory(slot,id){
 if(paused||otherTab)return;hasInteracted=true;
 const item=id?C.ACCESSORIES[id]:null;
 if(id&&(!item||item.slot!==slot)){notify('这件配饰不适合这个位置');return;}
 const unlocked=!id||(state.unlockedAccessories||[]).includes(id);
 if(id&&!unlocked){
  hutTrial={slot,id};sound('tap');refreshHut();
  showHutNote('已在上方试穿预览「'+item.name+'」· 确认购买才会扣金币');
  return;
 }
 hutTrial=null;
 const result=C.selectOutfit(state,slot,id);
 if(!result.ok){notify(result.reason);showHutNote(result.reason);refreshHut();return;}
 save();updateUI();sound('sugar');
 refreshHut();
 notify(id===null?'这个位置已经空出来啦':result.purchased?'已解锁 '+item.name+' · 正在佩戴':'已戴上 '+item.name);
}
function confirmHutPurchase(){
 if(paused||otherTab||!hutTrial)return;hasInteracted=true;
 const slot=hutTrial.slot,id=hutTrial.id,item=C.ACCESSORIES[id];if(!item)return;
 const result=C.selectOutfit(state,slot,id);
 if(!result.ok){notify(result.reason);showHutNote(result.reason);return;}
 hutTrial=null;save();updateUI();sound('sugar');refreshHut();
 notify('已购买「'+item.name+'」· 正在佩戴');
}
function cancelHutTrial(){
 if(!hutTrial)return;hutTrial=null;sound('tap');refreshHut();
 showHutNote('已取消试穿 · 恢复你原本的穿搭');
}
function setTray(open){if(open&&teaOpen)setTeaPanel(false);trayOpen=!!open;tray.hidden=!trayOpen;$('trayBtn').classList.toggle('open',trayOpen);if(!trayOpen)setLuckyPop(false);updateUI();if(onboardingStep>0)requestAnimationFrame(positionOnboarding);}
$('feedBtn').onclick=()=>action('feed');$('trayBtn').onclick=()=>setTray(!trayOpen);
// 置灰小卡也能点：用一句柔和的奶油提示告诉玩家差了哪一步，并让「黑糖」小卡轻闪引路
function flashCard(kind){const card=trayCards.find(c=>c.dataset.kind===kind);if(!card)return;card.classList.remove('hint');void card.offsetWidth;card.classList.add('hint');clearTimeout(flashCard.timer);flashCard.timer=setTimeout(()=>card.classList.remove('hint'),820);}
function trayTap(k){
 if(otherTab)return;hasInteracted=true;
 const browns=state.pearls.filter(p=>p.type==='brown'&&p.age>=C.GROW_MS).length,plainReady=state.pearls.some(p=>p.type==='plain'&&p.age>=C.GROW_MS);
 const buy=k==='brown'?20:k==='twin'?20:C.FLAVORS[k]?C.FLAVORS[k].cost:0;
 if(k==='twin'&&browns<2){notify('需要先在杯里养出 2 颗成熟黑糖（糖豆）哦~');flashCard('brown');return;}
 if(state.gold<buy){notify('金币还差 '+Math.ceil(buy-state.gold)+' 金，先收获几颗成熟珍珠吧~');return;}
 if(k!=='twin'&&!plainReady){notify('需要一颗成熟的原味珍珠（奶团），不会扣金币');flashCard('brown');return;}
 action(k==='brown'?'brown':k==='twin'?'twin':'flavor:'+k);
}
for(const card of trayCards)card.onclick=()=>trayTap(card.dataset.kind);
// 温度胶囊：❄️ 冷藏 → ☀️ 常温 → ☕ 温热 循环，不占额外空间
function cycleTemp(){
 if(paused||otherTab)return;hasInteracted=true;
 const i=C.TEMP_ORDER.indexOf(state.temperature),next=C.TEMP_ORDER[(i+1)%C.TEMP_ORDER.length];
 state.temperature=next;sound('tap');save();updateUI();
 const t=C.TEMPS[next];
 notify(next==='cold'?'加冰冷藏 4°C · 生长慢 20%，原味/草莓幼体有机会冰晶突变':next==='warm'?'温热慢炖 65°C · 生长快 25%，杯底会冒出温柔热气':'常温静置 25°C · 刚刚好的舒适温度');
 $('hint').textContent=t.icon+' '+t.label+' · '+t.deg;
}
$('tempChip').onclick=cycleTemp;
// 订单就绪判定：杯里同品种成熟珍珠够这一单时，「换」变成抹茶「交单」
function orderNeed(){
 const order=state.orders&&state.orders[0];if(!order)return null;
 const items=order.items||[],targets=[];let ready=order.need>order.got&&!otherTab;
 for(const it of items){const pool=state.pearls.filter(p=>p.type===it.type&&p.age>=C.GROW_MS&&!targets.includes(p)),remain=Math.max(0,it.need-it.got);if(pool.length<remain)ready=false;targets.push(...pool.slice(0,remain));}
 return {order,need:order.need-order.got,targets,ready};
}
function startDeliver(){const info=orderNeed();if(!info||!info.ready)return;autoHarvest=false;straw.dragging=false;deliverList=info.targets.map(p=>p.id);combo=0;sipStreak=0;sipAt=0;$('hint').textContent='交单中 · 吸管只会取走这一单需要的珍珠';notify('交单中 · 其余珍珠会留在杯里');}
$('orderReroll').onclick=()=>{if(paused||otherTab)return;hasInteracted=true;const info=orderNeed();if(info&&info.ready){startDeliver();return;}deliverList=[];const order=C.reroll(state,Date.now());save();updateUI();sound();notify('换了一单：'+order.items.map(it=>it.need+'×'+C.TYPES[it.type].nick).join(' + '));};$('harvestBtn').onclick=()=>{if(otherTab)return;hasInteracted=true;autoHarvest=!autoHarvest;combo=0;sipStreak=0;sipAt=0;$('hint').textContent=autoHarvest?'正在一颗颗收获，点按钮可暂停':'慢一点，下一杯也很甜';updateUI();};
function cupPath(c,addOnly){if(!addOnly)c.beginPath();c.moveTo(83,101);c.bezierCurveTo(86,180,90,300,100,366);c.bezierCurveTo(104,404,114,420,136,421);c.quadraticCurveTo(195,432,254,421);c.bezierCurveTo(276,420,286,404,290,366);c.bezierCurveTo(300,300,304,180,307,101);c.closePath();}
// 杯具皮肤只负责外观路径与高光：液体裁剪和 Matter 碰撞仍统一使用上面的 cupPath
function cupSkinPath(c,skin){
 c.beginPath();
 if(skin==='wave'){
  c.moveTo(80,103);for(let y=103;y<=366;y+=18)c.lineTo(80+Math.sin((y-103)*.075)*4+(y-103)*.072,y);
  c.bezierCurveTo(88,406,111,425,139,427);c.quadraticCurveTo(195,436,251,427);c.bezierCurveTo(279,425,302,406,310,366);
  for(let y=366;y>=103;y-=18)c.lineTo(310-Math.sin((y-103)*.075)*4-(y-103)*.072,y);c.closePath();
 }else if(skin==='mug'){
  c.moveTo(80,103);c.bezierCurveTo(77,185,68,302,83,359);c.bezierCurveTo(91,405,112,428,143,431);c.quadraticCurveTo(195,439,247,431);c.bezierCurveTo(278,428,299,405,307,359);c.bezierCurveTo(322,302,313,185,310,103);c.closePath();
 }else cupPath(c);
}
function sakuraMark(c,x,y,r){
 c.save();c.translate(x,y);c.fillStyle='rgba(246,199,205,.48)';c.strokeStyle='rgba(202,145,153,.56)';c.lineWidth=1;
 for(let i=0;i<5;i++){const a=i*Math.PI*2/5-Math.PI/2;c.beginPath();c.ellipse(Math.cos(a)*r*.55,Math.sin(a)*r*.55,r*.48,r*.31,a,0,Math.PI*2);c.fill();c.stroke();}
 c.fillStyle='rgba(239,211,157,.72)';c.beginPath();c.arc(0,0,r*.22,0,Math.PI*2);c.fill();c.restore();
}
function drawCupSkinBack(skin){
 if(skin==='mug'){
  ctx.save();ctx.strokeStyle='#d5bea0';ctx.lineWidth=15;ctx.beginPath();ctx.moveTo(306,194);ctx.bezierCurveTo(359,177,363,306,306,306);ctx.stroke();ctx.strokeStyle='#f5e7d2';ctx.lineWidth=9;ctx.stroke();ctx.restore();
 }
 cupSkinPath(ctx,skin);ctx.fillStyle=skin==='mug'?'rgba(244,228,204,.66)':skin==='sakura'?'rgba(255,231,232,.24)':'rgba(224,243,243,.25)';ctx.fill();
 ctx.lineWidth=1.5;ctx.strokeStyle=skin==='mug'?'#b79d7c88':skin==='sakura'?'#c7959b77':'#91aaa766';ctx.stroke();
 ctx.save();ctx.strokeStyle=skin==='sakura'?'#d5a3aa99':'#fffdf3aa';ctx.lineWidth=2;ctx.beginPath();ctx.ellipse(195,101,skin==='classic'?112:115,16,0,0,Math.PI*2);ctx.stroke();ctx.restore();
}
function drawCupSkinFront(skin){
 if(skin==='wave'){
  cupSkinPath(ctx,skin);ctx.strokeStyle='#a8c1bf88';ctx.lineWidth=1.7;ctx.stroke();
  ctx.strokeStyle='#f5ffffb8';ctx.lineWidth=2.2;for(let i=0;i<6;i++){const x=103+i*36;ctx.beginPath();ctx.moveTo(x,127);ctx.bezierCurveTo(x-7,210,x+8,288,x-2,373);ctx.stroke();}
  ctx.strokeStyle='#eefbfad0';ctx.lineWidth=2.4;ctx.beginPath();ctx.ellipse(195,100,113,15,0,0,Math.PI*2);ctx.stroke();
 }else if(skin==='mug'){
  cupSkinPath(ctx,skin);ctx.strokeStyle='#b89e7d99';ctx.lineWidth=2;ctx.stroke();
  ctx.strokeStyle='#fff7e6b8';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(93,135);ctx.bezierCurveTo(89,214,88,286,96,335);ctx.stroke();
  ctx.strokeStyle='#fff7e6d9';ctx.lineWidth=2.5;ctx.beginPath();ctx.ellipse(195,101,114,16,0,0,Math.PI*2);ctx.stroke();
  ctx.strokeStyle='#c4a98877';ctx.lineWidth=4;ctx.beginPath();ctx.moveTo(143,425);ctx.quadraticCurveTo(195,434,247,425);ctx.stroke();
 }else if(skin==='sakura'){
  ctx.strokeStyle='#c99da288';ctx.lineWidth=1.7;cupPath(ctx);ctx.stroke();
  ctx.strokeStyle='#fff4f1dc';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(88,126);ctx.bezierCurveTo(91,214,94,298,104,356);ctx.stroke();
  ctx.strokeStyle='#e5b6bd';ctx.lineWidth=2.2;ctx.beginPath();ctx.ellipse(195,100,111,15,0,0,Math.PI*2);ctx.stroke();
  sakuraMark(ctx,91,183,12);sakuraMark(ctx,297,257,11);sakuraMark(ctx,116,393,9);
 }
}
const LIQUID_Y=176;
function ellipse(c,x,y,rx,ry,color){c.fillStyle=color;c.beginPath();c.ellipse(x,y,rx,ry,0,0,Math.PI*2);c.fill();}
function round(c,x,y,w,h,r,fill){c.fillStyle=fill;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();}
function text(c,t,x,y,size,color='#695f4e',align='center',weight='400'){c.fillStyle=color;c.font=weight+' '+size+'px -apple-system,"PingFang SC",sans-serif';c.textAlign=align;c.fillText(t,x,y);}
function drawStraw(){const idle=!straw.dragging&&!autoHarvest&&!deliverList.length,hasMature=state.pearls.some(p=>p.age>=C.GROW_MS),bob=idle&&hasMature?Math.sin(nowSim*.0022)*2.2:0;const {x}=straw,y=straw.y+bob,skin=state.currentStraw||'paper';ctx.save();ctx.beginPath();ctx.rect(0,0,W,101);cupPath(ctx,true);ctx.clip();ctx.translate(x,y);ctx.lineCap='round';
 // 所有皮肤共用 straw.x/y 与同一吸取口，以下只改变管身外观
 ctx.strokeStyle='rgba(148,126,96,.14)';ctx.lineWidth=17;ctx.beginPath();ctx.moveTo(0,-STRAW_LEN);ctx.lineTo(0,2);ctx.stroke();
 if(skin==='glass'){
  const path=()=>{ctx.beginPath();ctx.moveTo(-22,-STRAW_LEN+7);ctx.lineTo(-5,-STRAW_LEN+34);ctx.quadraticCurveTo(0,-STRAW_LEN+45,0,-STRAW_LEN+59);ctx.lineTo(0,0);};
  ctx.strokeStyle='rgba(189,218,217,.68)';ctx.lineWidth=15;path();ctx.stroke();ctx.strokeStyle='rgba(249,255,252,.78)';ctx.lineWidth=5;path();ctx.stroke();
  ctx.strokeStyle='rgba(255,255,255,.74)';ctx.lineWidth=1.7;ctx.beginPath();ctx.moveTo(-25,-STRAW_LEN+10);ctx.lineTo(-9,-STRAW_LEN+32);ctx.quadraticCurveTo(-4,-STRAW_LEN+40,-4,-STRAW_LEN+56);ctx.lineTo(-4,-8);ctx.stroke();
 }else{
  const color=skin==='bamboo'?(straw.dragging?'#b7cfa2':'#819c72'):skin==='metal'?(straw.dragging?'#f1f3f6':'#a4a8b1'):(straw.dragging?'#fff5da':'#f8ecce');
  if(skin==='metal'){const g=ctx.createLinearGradient(-8,0,8,0);g.addColorStop(0,'#858b96');g.addColorStop(.45,color);g.addColorStop(.7,'#f4f5f7');g.addColorStop(1,'#9298a2');ctx.strokeStyle=g;}else ctx.strokeStyle=color;
  ctx.lineWidth=15;ctx.beginPath();ctx.moveTo(0,-STRAW_LEN);ctx.lineTo(0,0);ctx.stroke();
  if(skin==='paper'){
   ctx.save();ctx.beginPath();ctx.rect(-7.3,-STRAW_LEN,14.6,STRAW_LEN);ctx.clip();ctx.strokeStyle='#c7ad8499';ctx.lineWidth=8;for(let sy=-STRAW_LEN-12;sy<10;sy+=27){ctx.beginPath();ctx.moveTo(-10,sy);ctx.lineTo(10,sy+15);ctx.stroke();}ctx.restore();
  }else if(skin==='bamboo'){
   ctx.strokeStyle='#526e50';ctx.lineWidth=2.2;for(let sy=-STRAW_LEN+22;sy<-8;sy+=31){ctx.beginPath();ctx.moveTo(-7,sy);ctx.lineTo(7,sy);ctx.stroke();ctx.strokeStyle='#c2d5ac';ctx.lineWidth=1.2;ctx.beginPath();ctx.moveTo(-6,sy-2);ctx.lineTo(6,sy-2);ctx.stroke();ctx.strokeStyle='#526e50';ctx.lineWidth=2.2;}
  }else if(skin==='metal'){
   ctx.fillStyle='rgba(255,239,184,.8)';for(const [sx,sy] of [[-11,-112],[11,-62],[-10,-30]]){ctx.beginPath();ctx.moveTo(sx,sy-3);ctx.lineTo(sx+1.2,sy-1);ctx.lineTo(sx+3,sy);ctx.lineTo(sx+1.2,sy+1);ctx.lineTo(sx,sy+3);ctx.lineTo(sx-1.2,sy+1);ctx.lineTo(sx-3,sy);ctx.lineTo(sx-1.2,sy-1);ctx.closePath();ctx.fill();}
  }
  ctx.strokeStyle=skin==='bamboo'?'#d5e1c2aa':skin==='metal'?'#ffffffaa':'#fff8e6aa';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(-4,-STRAW_LEN+7);ctx.lineTo(-4,-3);ctx.stroke();
 }
 ellipse(ctx,0,0,7.5,3,'#9d866b');ellipse(ctx,0,0,5.2,1.7,'#5d6657');ctx.restore();}
function drawBuddy(){
 const b=state.buddy||{type:'plain',nick:'奶团'},cfg=C.TYPES[b.type]||C.TYPES.plain,img=images[b.type];if(!img)return;
 const motion=state.settings.motion,size=cfg.r*2*1.06*1.25;
 const breath=motion?Math.sin(nowSim*.0013+BUDDY.phase)*.014:0;
 let hop=0;if(motion&&BUDDY.hopT>=0){const k=BUDDY.hopT/.5;if(k>=1)BUDDY.hopT=-1;else hop=-Math.sin(Math.PI*k)*9;}
 const rot=motion?Math.sin(nowSim*.012)*.05*BUDDY.wob:0;
 const sx=motion?Math.sin(nowSim*.0009+BUDDY.phase)*1.2:0,x=BUDDY.x+sx,y=BUDDY.y+hop;
 // 迷你亚麻杯垫：柔和双圈 + 细虚线缝边
 ellipse(ctx,x,BUDDY.y+size*.5,size*.5,size*.145,'#e9dfcc');
 ellipse(ctx,x,BUDDY.y+size*.5,size*.44,size*.12,'#efe5d3');
 ctx.save();ctx.strokeStyle='#d6c6aa';ctx.lineWidth=1;ctx.setLineDash([3,4]);ctx.beginPath();ctx.ellipse(x,BUDDY.y+size*.5,size*.37,size*.085,0,0,Math.PI*2);ctx.stroke();ctx.restore();
 // 脚下杯垫槽的配饰：先垫在珍珠底下（不参与旋转，免得垫子跟着歪）
 drawPearlOutfit(ctx,b.type,state.equippedOutfit,x,BUDDY.y,size,'under');
 // 极淡的桌面接触阴影：轻跳时一起收小
 ellipse(ctx,x,BUDDY.y+size*.47,size*.42*(1+hop*.012),size*.115,'#6f5a3f20');
 ellipse(ctx,x,BUDDY.y+size*.47,size*.2,size*.05,'#5c4a3314');
 ctx.save();ctx.translate(x,y);ctx.rotate(rot);ctx.scale(1+breath,1+breath);
 const iw=size,ih=img.height/img.width*size;ctx.drawImage(img,-iw/2,-ih/2,iw,ih);
 // 被轻点后的 0.6 秒脸颊粉红柔光
 if(BUDDY.blush>0&&motion){
  const k=Math.min(1,BUDDY.blush/600);
  for(const s of [-1,1]){const px=s*size*.2,py=size*.08,g=ctx.createRadialGradient(px,py,0,px,py,size*.19);
   g.addColorStop(0,'rgba(240,146,158,'+(.2*k).toFixed(3)+')');g.addColorStop(1,'rgba(240,146,158,0)');
   ctx.fillStyle=g;ctx.beginPath();ctx.arc(px,py,size*.19,0,Math.PI*2);ctx.fill();}
 }
 if(BUDDY.blinkT>0&&BLINK[b.type])drawBlink(iw,b.type);
 // 头顶与颈部两槽：晚于珍珠本体、先于头顶文字气泡
 drawPearlOutfit(ctx,b.type,state.equippedOutfit,0,0,iw,'over');
 ctx.restore();
 const level=buddyLevel();
 // Lv.3 起：桌边待机偶发飘出一颗粉色小爱心
 if(motion&&level>=3&&nowSim-(BUDDY.heartAt||0)>4600){
  BUDDY.heartAt=nowSim;
  particles.push({kind:'mood',shape:'heart',color:'#eca9b6',x:BUDDY.x+(Math.random()-.5)*26,y:BUDDY.y-size*.5,vx:(Math.random()-.5)*10,vy:-15-Math.random()*10,life:1.7});
 }
 // Lv.5：周身极轻的暖金星光
 if(motion&&level>=5){
  for(let i=0;i<3;i++){const a=nowSim*.0015+i*2.1,px=x+Math.cos(a)*size*.52,py=y+Math.sin(a*.9+i)*size*.3;
   ctx.save();ctx.globalAlpha=.22+.2*(Math.sin(nowSim*.0028+i*2)+1)/2;ctx.fillStyle='#f6e2a8';
   ctx.font=(size*.13).toFixed(1)+'px serif';ctx.textAlign='center';ctx.fillText('✦',px,py);ctx.restore();}
 }
 // 脚下奶油姓名牌胶囊：昵称 + 亲密度 + 右侧 ▾，点它打开「店长休息室」
 const duty=C.dutyOn(state);
 ctx.save();
 const label=b.nick+' · Lv.'+level;
 ctx.font='500 8.5px -apple-system,"PingFang SC",sans-serif';
 const w=Math.min(126,Math.max(62,ctx.measureText(label).width+24)),h=15,ny=BUDDY.y+size*.5+15;
 const px=Math.min(Math.max(x,VIS.l+w/2+2),VIS.r-w/2-2);
 if(duty){ctx.shadowColor='rgba(226,178,92,.55)';ctx.shadowBlur=7;}
 round(ctx,px-w/2,ny-h/2,w,h,7.5,'rgba(255,252,243,.96)');
 ctx.shadowBlur=0;ctx.strokeStyle=duty?'#d9b264':'#e7dbc5';ctx.lineWidth=duty?1.3:1;ctx.beginPath();ctx.roundRect(px-w/2,ny-h/2,w,h,7.5);ctx.stroke();
 text(ctx,label,px-4,ny+3,8.5,duty?'#8a6a2a':'#8b7f68','center','500');
 ctx.strokeStyle=duty?'#b8933f':'#a99c84';ctx.lineWidth=1.3;ctx.lineJoin='round';ctx.beginPath();
 ctx.moveTo(px+w/2-12,ny-1.6);ctx.lineTo(px+w/2-8.4,ny+2.2);ctx.lineTo(px+w/2-4.8,ny-1.6);ctx.stroke();
 BUDDY.plate={x:px,y:ny,w,h};
 ctx.restore();
 // 值日热卖店长：头顶「✦ 热卖值班」暖金星标，缓慢呼吸发光
 if(duty){
  const tw=motion?(Math.sin(nowSim*.004)+1)/2:0.6;
  ctx.save();ctx.font='600 8px -apple-system,"PingFang SC",sans-serif';
  const tag='✦ 热卖值班',tw2=Math.max(50,ctx.measureText(tag).width+16),th=13,ty=y-size*.5-21-tw*1.2;
  const tx=Math.min(Math.max(x,VIS.l+tw2/2+2),VIS.r-tw2/2-2);
  ctx.shadowColor='rgba(226,178,92,.55)';ctx.shadowBlur=6+tw*4;
  round(ctx,tx-tw2/2,ty-th/2,tw2,th,6.5,'rgba(255,247,224,.97)');
  ctx.shadowBlur=0;ctx.strokeStyle='rgba(214,170,90,.9)';ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(tx-tw2/2,ty-th/2,tw2,th,6.5);ctx.stroke();
  text(ctx,tag,tx,ty+2.8,8,'#a9792c','center','600');
  ctx.restore();
 }
 // 静置超过 15 秒：温柔打盹，头顶慢慢飘起极淡的 zZz
 if(motion&&nowSim-BUDDY.lastAt>15000){
  const ph=((nowSim-BUDDY.lastAt-15000)/1000*.3)%1;
  ctx.save();ctx.globalAlpha=.34+.18*Math.sin(nowSim*.0016);
  text(ctx,'z',x+size*.34,y-size*.44-ph*6,10+ph*3,'#9c8bbd');
  ctx.globalAlpha*=.86;text(ctx,'Z',x+size*.5,y-size*.6-ph*5,13+ph*4,'#ae9ecb');
  ctx.restore();
 }
}
// 茶汤绘制工具：茶底色取自 core 配置；换茶只在画布内做波纹漫过，不触碰物理世界
function teaRgb(hex){const n=parseInt(hex.slice(1),16);return [(n>>16)&255,(n>>8)&255,n&255];}
function teaColor(hex,a){const c=teaRgb(hex);return 'rgba('+c[0]+','+c[1]+','+c[2]+','+a+')';}
function mixTeaColor(a,b,k,alpha){const x=teaRgb(a),y=teaRgb(b);return 'rgba('+x.map((v,i)=>Math.round(v+(y[i]-v)*k)).join(',')+','+alpha+')';}
function teaSurfaceY(x){return LIQUID_Y+(x-195)*flow.y*.006+Math.sin(x*.043+nowSim*.0018)*(1.6+shake*5+Math.min(4,Math.abs(flow.x)*.12));}
function fillTea(key,bottomFn){
 const base=C.TEA_BASES[key]||C.TEA_BASES.classic,grad=ctx.createLinearGradient(0,LIQUID_Y,0,421);
 grad.addColorStop(0,teaColor(base.colors[0],.62));grad.addColorStop(.45,teaColor(base.colors[0],.67));grad.addColorStop(1,teaColor(base.colors[1],.74));ctx.fillStyle=grad;
 ctx.beginPath();ctx.moveTo(70,teaSurfaceY(70));for(let x=70;x<=320;x+=5)ctx.lineTo(x,teaSurfaceY(x));
 if(bottomFn){for(let x=320;x>=70;x-=5)ctx.lineTo(x,bottomFn(x));}else{ctx.lineTo(320,430);ctx.lineTo(70,430);}
 ctx.closePath();ctx.fill();
}
function draw(){ctx.clearRect(0,0,W,H);
 // Desk contact shadow, glass back, tea, pearls and only then front highlights.
 const cupSkin=state.currentCup||'classic';
 ellipse(ctx,195,427,112,14,'#7f6c4920');ellipse(ctx,195,427,80,7,'#7f6c4918');
 ctx.save();if(cupSkin==='classic'){cupPath(ctx);ctx.fillStyle='rgba(255,253,241,.20)';ctx.fill();ctx.lineWidth=1.4;ctx.strokeStyle='#ab9a7f66';ctx.stroke();}else drawCupSkinBack(cupSkin);ctx.restore();
 if(cupSkin==='classic')ellipse(ctx,195,101,112,16,'#fffbed3d');
 ctx.save();cupPath(ctx);ctx.clip();
 // 茶汤：换茶时先保留旧色，再让新色随 0.55 秒正弦波纹从液面向下漫过
 let pourK=0;const pouring=teaPour,fromTea=pouring?pouring.from:(state.currentTeaBase||'classic'),toTea=pouring?pouring.to:fromTea;
 if(pouring){pourK=Math.max(0,Math.min(1,(nowSim-pouring.start)/pouring.dur));if(pourK>=1)teaPour=null;}
 if(!pouring||pourK>=1)fillTea(toTea);else{fillTea(fromTea);const ease=pourK*pourK*(3-2*pourK),front=LIQUID_Y+ease*(450-LIQUID_Y);fillTea(toTea,x=>front+Math.sin(x*.052+nowSim*.012)*3.2*(1-ease));}
 // 液面椭圆：换茶期间颜色同步柔和插值，避免杯口先跳色
 const fromCfg=C.TEA_BASES[fromTea]||C.TEA_BASES.classic,toCfg=C.TEA_BASES[toTea]||fromCfg;
 const surf=ctx.createLinearGradient(0,LIQUID_Y-9,0,LIQUID_Y+9);surf.addColorStop(0,'#fff6e0de');surf.addColorStop(1,mixTeaColor(fromCfg.colors[0],toCfg.colors[0],pourK,.56));ctx.fillStyle=surf;ctx.beginPath();ctx.ellipse(195,LIQUID_Y+flow.y*.25,108,8.5,flow.x*.003,0,Math.PI*2);ctx.fill();
 ctx.strokeStyle=mixTeaColor(fromCfg.colors[1],toCfg.colors[1],pourK,.35);ctx.lineWidth=1.4;ctx.beginPath();ctx.ellipse(195,LIQUID_Y,108,8.5,0,0,Math.PI);ctx.stroke();
 ctx.strokeStyle='#fff8e0d0';ctx.lineWidth=1.8;ctx.beginPath();ctx.ellipse(195,LIQUID_Y,108,8.5,0,Math.PI,Math.PI*2);ctx.stroke();
 // 搅拌丝带水痕：珍珠后方、茶汤上方，头粗尾细约 0.25 秒渐隐
 if(state.settings.motion&&flow.trail.length>1){ctx.save();ctx.lineCap='round';for(let i=1;i<flow.trail.length;i++){const a=flow.trail[i-1],b2=flow.trail[i],k=i/(flow.trail.length-1),age=(nowSim-b2.t)/250;if(age>=1)continue;ctx.strokeStyle='rgba(255,248,232,'+(.42*(1-age)*k).toFixed(3)+')';ctx.lineWidth=1.5+11*k;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.quadraticCurveTo(a.x,a.y,(a.x+b2.x)/2,(a.y+b2.y)/2);ctx.lineTo(b2.x,b2.y);ctx.stroke();}ctx.restore();}
 // 杯壁内侧的柔和体积感
 const shL=ctx.createLinearGradient(83,0,146,0);shL.addColorStop(0,'rgba(122,82,51,.20)');shL.addColorStop(1,'rgba(122,82,51,0)');ctx.fillStyle=shL;ctx.fillRect(83,LIQUID_Y,63,240);
 const shR=ctx.createLinearGradient(307,0,244,0);shR.addColorStop(0,'rgba(122,82,51,.17)');shR.addColorStop(1,'rgba(122,82,51,0)');ctx.fillStyle=shR;ctx.fillRect(244,LIQUID_Y,63,240);
 // 玻璃上的小贴纸，留在液面上方，不遮挡珍珠
 ctx.save();ctx.globalAlpha=.86;ctx.translate(195,148);ctx.rotate(-.02);ctx.shadowColor='rgba(120,90,55,.10)';ctx.shadowBlur=6;ctx.shadowOffsetY=2;round(ctx,-34,-20,68,40,4,'#fff9e9cc');ctx.shadowColor='transparent';ctx.strokeStyle='#e3d3b8aa';ctx.lineWidth=1;ctx.beginPath();ctx.roundRect(-34,-20,68,40,4);ctx.stroke();text(ctx,'BOBA',0,2,10.5,'#77816a','center','600');text(ctx,'made slowly',0,15,6.5,'#8d8975');ctx.restore();
 // 温度氛围：冷藏时杯壁与液面浮起极淡冷雾，温热时杯底缓慢升起温柔热气
 if(state.settings.motion&&state.temperature==='cold'){
  for(let i=0;i<11;i++){const yy=LIQUID_Y-8+((nowSim*.007+i*29)%170),xx=104+((i*37)%180)+Math.sin(nowSim*.0007+i*1.7)*9;
   ctx.fillStyle='rgba(226,244,250,'+(.05+.045*Math.sin(nowSim*.0012+i)).toFixed(3)+')';
   ctx.beginPath();ctx.arc(xx,yy,1.4+(i%3)*.5,0,Math.PI*2);ctx.fill();}
 }
 if(state.settings.motion&&state.temperature==='warm'){
  for(let i=0;i<5;i++){const k=((nowSim*.00017+i*.21)%1),yy=412-k*140,xx=166+((i*37)%64)+Math.sin(nowSim*.0011+i)*7,a=.1*(1-k)*(1-k);
   const gg=ctx.createRadialGradient(xx,yy,0,xx,yy,5+9*k);
   gg.addColorStop(0,'rgba(255,250,238,'+a.toFixed(3)+')');gg.addColorStop(1,'rgba(255,250,238,0)');
   ctx.fillStyle=gg;ctx.beginPath();ctx.arc(xx,yy,5+9*k,0,Math.PI*2);ctx.fill();}
 }
 // 杯底细小微气泡：每 2.5~4 秒自然冒 1~2 颗，缓缓升到液面轻轻消散
 if(state.settings.motion)for(const m of microBubbles){const fade=Math.max(0,Math.min(1,(m.y-LIQUID_Y)/26));
  ctx.strokeStyle='rgba(255,251,236,'+(.05+.32*fade).toFixed(3)+')';ctx.lineWidth=.8;
  ctx.beginPath();ctx.arc(m.x,m.y,m.r,0,Math.PI*2);ctx.stroke();
  ctx.fillStyle='rgba(255,255,255,'+(.1*fade).toFixed(3)+')';ctx.fill();}
 // 被拎起的那颗最后画，保证它在所有团子最上层
 const drawList=[...state.pearls].sort((a,b)=>(physical.get(a.id)?.lifted?1:0)-(physical.get(b.id)?.lifted?1:0));
 for(const p of drawList){const b=physical.get(p.id);if(!b)continue;const motion=state.settings.motion,crowd=motion?b.crowd||0:0,grow=.68+.32*Math.min(1,p.age/C.GROW_MS),pop=motion?b.pop*(1-crowd*.55):0,sq=motion?b.squash||0:0,near=motion?b.near||0:0;
  // 变身动效：蓄力 0.86× → 新物种幼体 0.68× 慢慢长大；前 45% 仍显示原形态
  const fx=b.fx,fxp=fx?Math.min(1,fx.t/fx.dur):1,skey=fx&&fxp<.45?fx.from:p.type,img=images[skey],fxScale=!fx?1:(fxp<.45?1-.14*(fxp/.45):.86+.14*Math.min(1,(fxp-.45)/.32)),drawGrow=fx&&fxp<.45?1:grow,size=b.r*2*1.06*drawGrow;
  // 待机呼吸：整体等比 1 ± 0.015（不再单轴压扁），只有碰撞挤压才做椭圆变形
  const breath=motion?Math.sin(nowSim*.0011+b.seed*6.28)*.015*(1-crowd*.7):0;
  // 个性微动：双胞胎左右轻晃、云朵被吓到轻颤、靠近吸管时微微前倾；挤在一起时幅度自动收敛
  const liftK=b.lifted?1:0;
  const calm=1-crowd*.6,sway=p.type==='twin'?Math.sin(nowSim*.0014+b.seed)*.045*calm*(1+b.swayBoost*2.2):0,chill=p.type==='cloud'?Math.sin(nowSim*.03+b.seed*4)*.012*near*calm:0,leanX=(straw.x-b.position.x)*.045*near*(1-liftK),leanY=(straw.y-b.position.y)*.045*near*(1-liftK);
  // 静置微动态：极缓慢的温水起伏 + 每 6~9 秒一次 1.5 秒的温柔歪头；都是连续曲线，没有突兀跳变
  const driftY=motion?Math.sin(nowSim*.00042+b.seed*6.28)*1.3*(1-liftK):0;
  const tiltK=(nowSim-b.tiltAt)/1500,tilt=motion&&tiltK>=0&&tiltK<=1?Math.sin(tiltK*Math.PI)*b.tiltAmp:0;
  // 被拎起时轻微放大 1.06×，并做可爱的左右小幅晃荡
  const base=(1+breath+pop+chill)*fxScale*(1+liftK*.06);
  // 不倒翁：旋转角软限制在 ±25°，禁止 360° 倒立乱翻
  const rawRot=Math.sin(b.angle)*.15*calm+sway+tilt+liftK*Math.sin(b.liftPhase||0)*.08+Math.max(-.2,Math.min(.2,b.velocity.x*.03))+(sq?b.squashAng:0),rot=Math.max(-.436,Math.min(.436,rawRot));
  ctx.save();ctx.translate(b.position.x+leanX,b.position.y+leanY+driftY);ctx.rotate(rot);ctx.scale(base*(1+sq),base*(1-sq));
  // 贴贴微光 / 戳击泛红
  if(b.blush>0&&motion){const ga=Math.min(.5,b.blush),gg=ctx.createRadialGradient(0,0,b.r*.4,0,0,b.r*1.55);gg.addColorStop(0,'rgba(240,150,165,'+(ga*.45).toFixed(3)+')');gg.addColorStop(1,'rgba(240,150,165,0)');ctx.fillStyle=gg;ctx.beginPath();ctx.arc(0,0,b.r*1.55,0,Math.PI*2);ctx.fill();}
  if(b.glow>0&&motion){const ga=Math.min(.45,b.glow/700),gg=ctx.createRadialGradient(0,0,b.r*.55,0,0,b.r*1.8);gg.addColorStop(0,'rgba(236,186,124,'+ga.toFixed(3)+')');gg.addColorStop(1,'rgba(236,186,124,0)');ctx.fillStyle=gg;ctx.beginPath();ctx.arc(0,0,b.r*1.8,0,Math.PI*2);ctx.fill();}
  const iw=size,ih=img.height/img.width*size;ctx.drawImage(img,-iw/2,-ih/2,iw,ih);
  if(b.dizzy)drawDizzy(iw,p.type);else if(b.blinkT>0&&BLINK[p.type])drawBlink(iw,p.type);
  // 稀有珠的常态微光：黄金绕体金闪颗粒，冰晶裹一层薄冷光
  if(motion&&p.type==='gold'){for(let i=0;i<3;i++){const a=nowSim*.0011+i*2.1,rr=b.r*(.55+.28*Math.sin(a*1.7)),px=Math.cos(a)*rr,py=Math.sin(a*.9)*rr*.8;
   ctx.globalAlpha=Math.max(0,.4+.4*Math.sin(a*2.3));ctx.fillStyle='#f7dfa4';ctx.beginPath();
   for(let s=0;s<4;s++){const ang=s*Math.PI/2;ctx.lineTo(px+Math.cos(ang)*3.2,py+Math.sin(ang)*3.2);ctx.lineTo(px+Math.cos(ang+Math.PI/4)*1.1,py+Math.sin(ang+Math.PI/4)*1.1);}
   ctx.closePath();ctx.fill();}ctx.globalAlpha=1;}
  if(motion&&p.type==='ice'){ctx.globalAlpha=.1+.06*Math.sin(nowSim*.0016+b.seed);ctx.strokeStyle='#eaf7fc';ctx.lineWidth=2;ctx.beginPath();ctx.arc(0,0,b.r*.93,0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1;}
  if(p.age<C.GROW_MS){const rr=b.r*(.62+.38*grow)+2.5;ctx.strokeStyle='#fffaf0b8';ctx.lineWidth=1.6;ctx.beginPath();ctx.arc(0,0,rr,-Math.PI/2,-Math.PI/2+Math.PI*2*p.age/C.GROW_MS);ctx.stroke();}ctx.restore();
  if(b.sleep>.3){ctx.save();ctx.globalAlpha=Math.min(.7,b.sleep);text(ctx,'z',b.position.x+b.r*.55,b.position.y-b.r-6-Math.sin(nowSim*.002+b.seed)*2,10,'#a493c4');text(ctx,'Z',b.position.x+b.r*.95,b.position.y-b.r-17,8,'#b7a8d1');ctx.restore();}}
 // Tiny liquid bubbles remain behind the front glass and never cover the faces.
 if(state.settings.motion){const fl=Math.min(1,Math.hypot(flow.x,flow.y)/16),sp=Math.min(1,Math.abs(flow.swirl)+shake*.6);for(let i=0;i<9;i++){const y=412-((nowSim*(.011+.02*fl)+i*23)%178),x=112+i*27+Math.sin(y*.05+i)*(3+6*fl)+flow.swirl*24*Math.sin(nowSim*.002+i);ctx.strokeStyle='rgba(255,250,229,'+(.42+.25*fl).toFixed(2)+')';ctx.lineWidth=.7;ctx.beginPath();ctx.arc(x,y,1.3+1.4*sp,0,Math.PI*2);ctx.stroke();}}
 ctx.restore();
 drawStraw();
 drawBuddy();
 // Rim, edge highlights and curved bottom: no white overlay over the whole cup.
 if(cupSkin==='classic'){
  ctx.strokeStyle='#fffdf3dc';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(87,124);ctx.bezierCurveTo(90,212,94,300,104,357);ctx.stroke();ctx.strokeStyle='#fffaec90';ctx.lineWidth=6;ctx.beginPath();ctx.moveTo(97,146);ctx.lineTo(102,216);ctx.stroke();ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(302,132);ctx.bezierCurveTo(297,240,293,320,282,364);ctx.stroke();
  ctx.strokeStyle='#aa9a7b66';ctx.lineWidth=1.5;ctx.beginPath();ctx.ellipse(195,101,112,16,0,0,Math.PI*2);ctx.stroke();ctx.strokeStyle='#fffdf2e6';ctx.lineWidth=2.5;ctx.beginPath();ctx.ellipse(195,99,110,14,0,0,Math.PI);ctx.stroke();
  ctx.strokeStyle='#fff8e7ae';ctx.lineWidth=3;ctx.beginPath();ctx.moveTo(148,404);ctx.bezierCurveTo(172,419,218,419,242,404);ctx.stroke();
  // 最后再描一圈杯壁，保证左右轮廓都清楚
  ctx.strokeStyle='#b5a48855';ctx.lineWidth=1.6;cupPath(ctx);ctx.stroke();
 }else drawCupSkinFront(cupSkin);
 // 窗光微尘随主题换色；雨纹与细雪由背景天气层绘制，均不接触物理世界
 if(state.settings.motion){const theme=state.currentTheme||'afternoon',rgb=theme==='rain'?'202,222,238':theme==='garden'?'230,239,184':theme==='snow'?'255,225,184':'255,238,199';for(const m of motes){
  const y=m.y0+m.span-((nowSim*m.vy+m.off)%m.span),x=m.x+Math.sin(nowSim*.00022+m.ph)*m.dx;
  const a=m.a*(.55+.45*Math.sin(nowSim*.0006+m.ph*3))*(theme==='afternoon'?1:.82);
  const g=ctx.createRadialGradient(x,y,0,x,y,m.r*3.2);
  g.addColorStop(0,'rgba('+rgb+','+Math.max(.02,a).toFixed(3)+')');
  g.addColorStop(1,'rgba('+rgb+',0)');
  ctx.fillStyle=g;ctx.beginPath();ctx.arc(x,y,m.r*3.2,0,Math.PI*2);ctx.fill();}}
 for(const f of flying){const img=images[f.type];const k=1-f.life/.23,sc=Math.max(.1,1-k),x=f.x+(f.tx-f.x)*k,y=f.y+(f.ty-f.y)*k;ctx.save();ctx.globalAlpha=1-k;ctx.drawImage(img,x-15*sc,y-17*sc,30*sc,34*sc);ctx.restore();}
 for(const p of particles){ctx.save();if(p.kind==='mood'){moodShape(p);}else if(p.kind==='ring'){ctx.globalAlpha=Math.max(0,p.life*1.3);ctx.strokeStyle=p.color;ctx.lineWidth=2;ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.stroke();}else{ctx.globalAlpha=Math.min(1,p.life*1.5);if(p.kind==='text')text(ctx,p.text,p.x,p.y,13,p.color,'center','500');else ellipse(ctx,p.x,p.y,2,2,p.color);}ctx.restore();}
 // 有成熟珍珠时，吸管口给一圈极淡的呼吸微光，提示可以拖
 if(!straw.dragging&&!autoHarvest&&!deliverList.length&&state.pearls.some(p=>p.age>=C.GROW_MS)){const pulse=(Math.sin(nowSim*.0026)+1)/2,rad=16+pulse*9,g=ctx.createRadialGradient(straw.x,straw.y,1,straw.x,straw.y,rad);g.addColorStop(0,'rgba(255,251,226,'+(.30-pulse*.12).toFixed(3)+')');g.addColorStop(1,'rgba(255,251,226,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(straw.x,straw.y,rad,0,Math.PI*2);ctx.fill();}
 if(straw.dragging||autoHarvest||deliverList.length){ctx.save();ctx.strokeStyle='#f8f5d77a';ctx.lineWidth=1;ctx.setLineDash([3,5]);ctx.beginPath();ctx.arc(straw.x,straw.y,25,0,Math.PI*2);ctx.stroke();ctx.restore();}
}
let lastSip=0;
function update(ms){C.tick(state,ms);syncBodies();nowSim+=ms;shake*=.96;
 // 桌边伙伴：小跳 / 轻晃 / 错峰眨眼计时（静置 15 秒后自动打盹由绘制层表现）
 if(BUDDY.hopT>=0)BUDDY.hopT+=ms/1000;
 BUDDY.wob=Math.max(0,BUDDY.wob-ms/520);
 BUDDY.blush=Math.max(0,BUDDY.blush-ms);
 if(BLINK[state.buddy.type]){if(BUDDY.blinkT>0)BUDDY.blinkT-=ms;else{BUDDY.blink-=ms;if(BUDDY.blink<=0){BUDDY.blinkT=130;BUDDY.blink=3200+Math.random()*2800;}}}
 for(const m of C.takeMutations())mutationFlash(m.id,m.type);
 // 流场：搅拌时由输入推向目标，松手后按 0.94 阻尼衰减约 1.3 秒
 const stirring=pointer.mode==='stir';
 if(!stirring){const d=Math.pow(.94,ms/16.67);flow.x*=d;flow.y*=d;flow.swirl*=d;if(flow.trail.length)flow.trail=flow.trail.filter(t=>nowSim-t.t<260);}
 else if(nowSim-lastStirAt>180){const d=Math.pow(.92,ms/16.67);flow.x*=d;flow.y*=d;flow.swirl*=d;}
 const flowMag=Math.min(1,Math.hypot(flow.x,flow.y)/16),swirlAbs=Math.min(1,Math.abs(flow.swirl));
 // 搅拌水声：粉红噪声过低通(320~620Hz)，随流速与涡流平滑淡入淡出，松手后一路衰减到静音
 if(AUDIO.ready&&nowSim-swirlTick>60){swirlTick=nowSim;const t2=audioCtx.currentTime,lvl=state.settings.sound?Math.min(1,flowMag*.9+swirlAbs*.6):0,s=AUDIO.swirl;
  s.gain.gain.setTargetAtTime(.0001+lvl*.04,t2,.25);s.lp.frequency.setTargetAtTime(300+lvl*220,t2,.35);}
 if(mergeShow)advanceMerge(ms);
 for(const [k,e]of stick){if(nowSim-e.last>6000){e.count-=ms/700;if(e.count<=0)stick.delete(k);}}
 // 杯底微气泡：2.5~4 秒自然冒 1~2 颗，缓缓升到液面消散
 if(state.settings.motion){
  if(nowSim>nextBubbleAt){nextBubbleAt=nowSim+2500+Math.random()*1500;const n=Math.random()<.35?2:1;
   for(let i=0;i<n;i++)microBubbles.push({x:150+Math.random()*90,y:400+Math.random()*14,r:.8+Math.random()*1.3,vy:.017+Math.random()*.013,ph:Math.random()*6.28});}
  for(let i=microBubbles.length-1;i>=0;i--){const m=microBubbles[i];m.y-=m.vy*ms;m.ph+=ms*.002;m.x+=Math.sin(m.ph)*.12;if(m.y<LIQUID_Y+2)microBubbles.splice(i,1);}
 }else if(microBubbles.length)microBubbles.length=0;
 // 静置状态：每隔 6~9 秒来一次温柔慢动作（歪头 / zZz / 小爱心）
 if(!pointer.id&&!autoHarvest&&!straw.dragging&&!mergeShow&&nowSim>idleCueAt){idleCueAt=nowSim+6000+Math.random()*3000;idleCue();}
 // 交单：吸管依次靠向这一单需要的成熟珍珠，其余珍珠不被靠近也不被吸走
 if(deliverList.length){const alive=deliverList.map(id=>physical.get(id)).filter(b=>b&&!b.locked);if(!alive.length){deliverList=[];notify('这一单需要的珍珠暂时不在杯里，稍后再试试');}else{const target=alive.sort((a,b)=>Math.hypot(a.position.x-straw.x,a.position.y-straw.y)-Math.hypot(b.position.x-straw.x,b.position.y-straw.y))[0];straw.x+=(target.position.x-straw.x)*.11;straw.y+=(target.position.y-straw.y)*.11;}}
 else if(autoHarvest){const targets=state.pearls.filter(p=>p.age>=C.GROW_MS&&!physical.get(p.id)?.locked);if(!targets.length){autoHarvest=false;notify('这一杯收好啦，新的珍珠正在长大');save();}else{const target=targets.map(p=>physical.get(p.id)).sort((a,b)=>Math.hypot(a.position.x-straw.x,a.position.y-straw.y)-Math.hypot(b.position.x-straw.x,b.position.y-straw.y))[0];straw.x+=(target.position.x-straw.x)*.09;straw.y+=(target.position.y-straw.y)*.09;}}
 if(!autoHarvest&&!straw.dragging&&!deliverList.length){straw.x+=(247-straw.x)*.06;straw.y+=(216-straw.y)*.06;}
 for(const p of state.pearls){const b=physical.get(p.id),cfg=C.TYPES[p.type],dt=ms/1000;b.pop*=.85;b.glow=Math.max(0,b.glow-ms);b.blush=Math.max(0,b.blush-ms/650);b.swayBoost=Math.max(0,b.swayBoost-ms/900);
  if(b.fx){b.fx.t+=ms;if(b.fx.t>=b.fx.dur)b.fx=null;}
  // QQ 果冻：更硬的弹簧 + 更高阻尼，约 0.25 秒平滑回圆到 (1.0,1.0)，不会长时间压在扁形
  b.squashVel+=(-620*b.squash-30*b.squashVel)*dt;b.squash+=b.squashVel*dt;
  if(b.squash>.075)b.squash=.075;else if(b.squash<-.06)b.squash=-.06;
  if(Math.abs(b.squash)<.0015&&Math.abs(b.squashVel)<.02){b.squash=0;b.squashVel=0;}
  if(b.locked)continue;
  // 幼体 → 成年：成熟这一刻「啵」地放大回弹一次，并洒出一小把星光
  if(!b.mature&&p.age>=C.GROW_MS){b.mature=true;b.pop=.34;starBurst(b.position.x,b.position.y,p.type);sound('pop');if(C.dutyOn(state)&&!p.mut)addText(b.position.x,b.position.y-b.r-16,'糖罐 +15%（含值日店长 +5%）','#b8862f');if(C.brownWarmOn(state)&&!p.mut)addText(b.position.x+12,b.position.y-b.r-30,'+15%','#b8862f');}
  // 眨眼：每 3.2~6.0 秒一次、每次 130ms；香芋困困芋本身闭眼，跳过
  if(BLINK[p.type]){if(b.blinkT>0)b.blinkT-=ms;else{b.blink-=ms;if(b.blink<=0){b.blinkT=130;b.blink=3200+Math.random()*2800;}}}
  // 被拎起：暂停重力与涡流，平滑跟随手指；位置咬死在玻璃杯内壁里（可以略高过液面，但绝不出杯）
  if(b.lifted){b.liftT+=dt;b.liftPhase+=dt*4.4;
   const wob=Math.sin(b.liftPhase)*3.4*Math.min(1,b.liftT*2.4),ty=pointer.y-b.r*.5;
   const yy=Math.max(104+b.r,Math.min(420-b.r,ty)),[bl,br]=innerBounds(yy,b.r),xx=Math.max(bl,Math.min(br,pointer.x+wob));
   Body.setPosition(b,{x:b.position.x+(xx-b.position.x)*.35,y:b.position.y+(yy-b.position.y)*.35});
   Body.setVelocity(b,{x:0,y:0});Body.setAngularVelocity(b,0);Matter.Sleeping.set(b,false);
   // 黑糖拎起时，主动贴住另一颗成熟黑糖 0.4 秒 → 免费合体
   if(p.type==='brown'&&p.age>=C.GROW_MS){const mate=liftMateOf(b);
    if(mate){b.liftContact+=ms;b.glow=500;
     if(state.settings.motion&&Math.random()<.06)particles.push({kind:'mood',shape:'heart',color:'#e497a4',x:(b.position.x+mate.position.x)/2,y:(b.position.y+mate.position.y)/2-8,vx:0,vy:-16,life:1});
     if(b.liftContact>=400&&triggerLiftMerge(b,mate))continue;
    }else b.liftContact=0;}
   continue;}
  // 缓缓搅一圈：大范围柔和流体速度跟随（覆盖整杯），慢划也能带动全部珍珠轻盈流转
  if(stirring){Matter.Sleeping.set(b,false);
   const sdx=b.position.x-pointer.x,sdy=b.position.y-pointer.y,sDist=Math.hypot(sdx,sdy);
   if(sDist<STIR_R){const rx0=b.position.x-195,ry0=b.position.y-262,rd0=Math.hypot(rx0,ry0)||1;
    const fspd=Math.hypot(flow.x,flow.y),dragMag=Math.min(1,fspd/4.5),ux=fspd>.001?flow.x/fspd:0,uy=fspd>.001?flow.y/fspd:0;
    const tx=ux*dragMag*2.8-ry0/rd0*flow.swirl*1.8,ty=uy*dragMag*2.8+rx0/rd0*flow.swirl*1.8;
    const k=.05+.16*(1-Math.min(1,sDist/STIR_R));
    let nvx=b.velocity.x+(tx-b.velocity.x)*k,nvy=b.velocity.y+(ty-b.velocity.y)*k;
    const ns=Math.hypot(nvx,nvy);if(ns>4.2){nvx=nvx/ns*4.2;nvy=nvy/ns*4.2;}
    Body.setVelocity(b,{x:nvx,y:nvy});}
  }
  // 精准吸管：吸附半径收窄到贴近管口的范围；交单时只牵引目标珍珠，其余珍珠不受影响
  if((straw.dragging||autoHarvest||deliverList.length)&&p.age>=C.GROW_MS&&(!deliverList.length||deliverList.includes(p.id))){const dx=straw.x-b.position.x,dy=straw.y-b.position.y,d=Math.hypot(dx,dy);if(d<STRAW_PULL_R){Matter.Sleeping.set(b,false);const strength=.0022*(1-d/(STRAW_PULL_R+8));Body.applyForce(b,b.position,{x:dx/Math.max(d,1)*strength,y:dy/Math.max(d,1)*strength});}}
  // 涡流：切向水流 + 轻微向心与上升对流；力度整体 ×0.65，慢悠悠的睡前飘荡感
  if(flowMag>.02||swirlAbs>.02){const rx=b.position.x-195,ry=b.position.y-262,rd=Math.hypot(rx,ry)||1,up=Math.max(0,Math.min(1,(b.position.y-LIQUID_Y)/210));
   Matter.Sleeping.set(b,false);
   Body.applyForce(b,b.position,{x:-ry/rd*flow.swirl*.0039-rx/rd*swirlAbs*.00065+flow.x*.000085,y:rx/rd*flow.swirl*.0039-ry/rd*swirlAbs*.00056+flow.y*.000085-up*flowMag*.00112});}
  // 差异化浮沉：云朵浮到液面下，草莓悬在中层；香芋更沉（静置时不再有任何随机弹跳冲量）
  if(cfg.float){const target=cfg.float==='top'?LIQUID_Y+48:cfg.float==='upper'?LIQUID_Y+88:LIQUID_Y+124;Matter.Sleeping.set(b,false);
  // 平滑渐进阻尼：向目标深度缓慢收敛，速度上限很软，液面处不会硬反弹
  const vy=Math.max(-.9,Math.min(.9,(target-b.position.y)*.016));Body.setVelocity(b,{x:b.velocity.x*.998,y:b.velocity.y+(vy-b.velocity.y)*.07});}
  if(cfg.heavy&&!b.isSleeping&&b.position.y<340&&b.velocity.y<1.2)Body.setVelocity(b,{x:b.velocity.x,y:b.velocity.y+.014});
  // 吸管靠近的紧张值（0~1），供绘制层做拉伸与发抖
  const near=Math.max(0,Math.min(1,(85-Math.hypot(straw.x-b.position.x,straw.y-b.position.y))/85));b.near+=(near-b.near)*.15;
  // 香芋：静止超过 4 秒进入打瞌睡
  const still=Math.hypot(b.velocity.x,b.velocity.y)<.08;b.idle=still?b.idle+dt:0;
  b.sleep=cfg.persona==='慵懒睡神'&&b.idle>4?Math.min(1,b.sleep+.03):Math.max(0,b.sleep-.06);
 }
 Engine.update(engine,ms);
 for(const b of physical.values()){let {x,y}=b.position;const vy=b.velocity.y,vx=b.velocity.x,speed=Math.hypot(vx,vy);if(speed>4.5)Body.setVelocity(b,{x:vx/speed*4.5,y:vy/speed*4.5});
  // 不倒翁：高角速度阻尼 + 柔和直立回正，禁止 360° 倒立乱翻
  b.angularVelocity*=.85;b.angularVelocity-=b.angle*.012;
  if(speed>2.4||Math.abs(b.angularVelocity)>.12){b.dizzy=true;b.calm=0;}else if(b.dizzy){b.calm=(b.calm||0)+ms;if(b.calm>=600){b.dizzy=false;b.calm=0;}}
  if(!Number.isFinite(x)||!Number.isFinite(y)){Body.setPosition(b,{x:195,y:150});Body.setVelocity(b,{x:0,y:0});continue;}const yy=Math.max(104+b.r,Math.min(420-b.r,y)),[l,r]=innerBounds(yy,b.r),xx=Math.max(l,Math.min(r,x));const ox=Math.abs(xx-x)>1.2,oy=Math.abs(yy-y)>1.2;if(ox||oy){Body.setPosition(b,{x:xx,y:yy});Body.setVelocity(b,{x:ox?0:vx*.5,y:oy?0:vy*.5});}
  // 低速静止死区：未搅动时把残余速度平滑吃掉，满杯堆叠不再高频微颤
  if(!stirring&&nowSim>freeFallUntil&&Math.hypot(b.velocity.x,b.velocity.y)<.18&&Math.abs(b.angularVelocity)<.02){Body.setVelocity(b,{x:b.velocity.x*.82,y:b.velocity.y*.82});b.angularVelocity*=.82;}
  // 被放下的团子穿过液面那一刻：奶茶水花 + 清脆「噗通」
  if(b.splashAt&&b.position.y>=b.splashAt){milkSplash(b.position.x,b.splashAt+2);plopSound();b.splashAt=0;}}
 // 轻微分离：把睡觉时被冻住的互相重叠推开，堆叠更松，不会看起来像被挤压（合体动画期间跳过）
 if(!mergeShow){const list=[...physical.values()];for(let it=0;it<2;it++)for(let i=0;i<list.length;i++){const b=list[i];for(let j=i+1;j<list.length;j++){const o=list[j],dx=o.position.x-b.position.x,dy=o.position.y-b.position.y,d=Math.hypot(dx,dy)||.001,min=(b.r+o.r)*.99;if(d<min-.6){const push=(min-d)*.18,nx=dx/d,ny=dy/d;Body.setPosition(b,{x:b.position.x-nx*push,y:b.position.y-ny*push});Body.setPosition(o,{x:o.position.x+nx*push,y:o.position.y+ny*push});}}}}
 // 拥挤度：身边贴着的同伴越多，呼吸/眨眼/形变越收敛，满杯也不会看起来在颤抖
 for(const b of physical.values()){let n=0;for(const o of physical.values()){if(o!==b&&Math.hypot(o.position.x-b.position.x,o.position.y-b.position.y)<(b.r+o.r)*.94)n++;}b.crowd+=(Math.min(1,n/3)-b.crowd)*.2;}
 // 精准吸取：间隔 ≥210ms，每次只取离管口最近的 1 颗成熟珍珠；交单时只取目标列表里的珍珠
 if((autoHarvest||straw.dragging||deliverList.length)&&nowSim-lastSip>=210){let hit=null,hitD=Infinity;for(const p of state.pearls){if(p.age<C.GROW_MS)continue;if(deliverList.length&&!deliverList.includes(p.id))continue;const b=physical.get(p.id);if(!b||b.locked)continue;const d=Math.hypot(b.position.x-straw.x,b.position.y-straw.y);if(d<SIP_R&&d<hitD){hit=p;hitD=d;}}if(hit){const b=physical.get(hit.id),result=C.harvest(state,hit.id);if(result.ok){lastSip=nowSim;combo++;onboardingEvent('harvest');if(deliverList.length){deliverList=deliverList.filter(id=>id!==hit.id);if(!deliverList.length)notify('交单完成 · 这一单的珍珠都替你装好啦');}flying.push({type:hit.type,x:b.position.x,y:b.position.y,tx:straw.x,ty:straw.y-20,life:.23});addText(straw.x,straw.y-22,'+'+result.value);if(result.bonus){const tip=result.tip||0,comp=result.completed||{},tag=comp.reputation?'含口碑小费':comp.matcha?(comp.duty?'含值日/抹茶小费':'含抹茶清香'):'含店长小费';addText(straw.x,straw.y-44,tip>0?'+'+result.bonus+' 金（'+tag+' +'+tip+' 金）':'+'+result.bonus+' 金','#b8862f');notify('订单完成 · 额外 '+result.bonus+' 金币');if(comp.shop&&comp.shop.leveled)showShopLevelUp(comp.shop);}sipNote();buddyCheer('harvest');syncBodies();freeFallUntil=nowSim+900;for(const bb of physical.values()){Matter.Sleeping.set(bb,false);Body.setVelocity(bb,{x:bb.velocity.x*.92,y:(bb.velocity.y||0)+.25});}save();}}}
 for(let i=particles.length-1;i>=0;i--){const p=particles[i];if(p.delay>0){p.delay-=ms/1000;continue;}p.life-=ms/1000;p.y-=p.kind==='text'?ms*.028:0;if(p.kind==='dot'){p.x+=p.vx*ms/1000;p.y+=p.vy*ms/1000;p.vy+=100*ms/1000;}else if(p.kind==='drop'){p.x+=p.vx*ms/1000;p.y+=p.vy*ms/1000;p.vy+=280*ms/1000;}else if(p.kind==='ring'){p.r+=110*ms/1000;p.y-=5*ms/1000;}else if(p.radial){p.x+=p.vx*ms/1000;p.y+=p.vy*ms/1000;p.vx*=.97;p.vy*=.97;}if(p.life<=0)particles.splice(i,1);}for(let i=flying.length-1;i>=0;i--){flying[i].life-=ms/1000;if(flying[i].life<=0)flying.splice(i,1);}
}
function frameLoop(t){frame=requestAnimationFrame(frameLoop);if(paused||otherTab){lastFrame=t;return;}if(!lastFrame)lastFrame=t;const delta=Math.min(250,t-lastFrame);lastFrame=t;acc+=delta;while(acc>=STEP){update(STEP);acc-=STEP;}draw();if(hutCheer&&$('modal').open)paintHut();saveTimer+=delta;if(saveTimer>2000){saveTimer=0;save();}updateUI();}
function resize(){const dpr=Math.min(devicePixelRatio||1,3),cw=canvas.clientWidth||W,ch=canvas.clientHeight||H;
 canvas.width=Math.round(cw*dpr);canvas.height=Math.round(ch*dpr);
 // 与布局尺寸 1:1 同步位图，再用统一比例绘制，杜绝 CSS 拉伸把珍珠压扁
 const s=Math.min(canvas.width/W,canvas.height/H);ctx.setTransform(s,0,0,s,(canvas.width-W*s)/2,(canvas.height-H*s)/2);
 const cr=canvas.getBoundingClientRect(),sr=canvas.parentElement.getBoundingClientRect(),k=cr.width/W;
 if(k>0){VIS.l=Math.max(0,(sr.left-cr.left)/k);VIS.r=Math.min(W,(sr.right-cr.left)/k);}
 draw();if(onboardingStep>0)requestAnimationFrame(positionOnboarding);}
window.addEventListener('resize',resize);if(window.ResizeObserver)new ResizeObserver(()=>resize()).observe(canvas);
// 3 步轻气泡引导：不设遮罩、不锁死操作，按对应位置自动定位；跳过或完成后永久收起
function onboardingActive(){return onboardingStep>0;}
function positionOnboarding(){
 const box=$('onboarding'),bub=$('onboardBubble');if(!box||!bub||box.hidden||onboardingStep<=0)return;
 let target=null,mode='above';
 if(onboardingStep===1){target=document.querySelector('.scene');mode='scene';}
 else if(onboardingStep===2){target=trayOpen?$('tray'):$('trayBtn');}
 else{target=$('harvestBtn');}
 if(!target)return;
 const r=target.getBoundingClientRect(),bw=bub.offsetWidth||300,bh=bub.offsetHeight||76;
 const cx=r.left+r.width/2,left=Math.max(12,Math.min(innerWidth-bw-12,cx-bw/2));
 let top=mode==='scene'?r.top+44:r.top-bh-10;
 if(top<8)top=Math.min(innerHeight-bh-10,r.bottom+10);
 top=Math.max(8,Math.min(top,innerHeight-bh-8));
 bub.style.left=left+'px';bub.style.top=top+'px';
 bub.style.setProperty('--tail',Math.max(22,Math.min(bw-22,cx-left))+'px');
}
function renderOnboarding(){
 const box=$('onboarding'),bub=$('onboardBubble');if(!box||!bub)return;
 clearTimeout(onboardHideTimer);
 if(onboardingStep<=0){box.hidden=true;bub.classList.remove('congrats','show');return;}
 box.hidden=false;bub.classList.remove('congrats');
 $('onboardSkip').hidden=false;$('onboardStepLabel').hidden=false;
 $('onboardStepLabel').textContent=onboardingStep+' / 3';
 $('onboardText').textContent=ONBOARD_TEXTS[onboardingStep-1]||'';
 bub.classList.remove('show');void bub.offsetWidth;bub.classList.add('show');
 requestAnimationFrame(()=>positionOnboarding());setTimeout(positionOnboarding,60);
}
function onboardingEvent(kind){
 if(onboardingStep<=0)return;
 if(onboardingStep===1&&(kind==='stir'||kind==='poke')){onboardingStep=2;renderOnboarding();}
 else if(onboardingStep===2&&kind==='ingredient'){onboardingStep=3;renderOnboarding();}
 else if(onboardingStep===3&&kind==='harvest'){finishOnboarding(true);}
}
function finishOnboarding(celebrate){
 onboardingStep=0;state.onboardingDone=true;save();
 const box=$('onboarding'),bub=$('onboardBubble');if(!box||!bub)return;
 clearTimeout(onboardHideTimer);
 if(!celebrate){box.hidden=true;bub.classList.remove('show','congrats');return;}
 box.hidden=false;bub.classList.remove('show');bub.classList.add('congrats');
 $('onboardSkip').hidden=true;$('onboardStepLabel').hidden=true;
 $('onboardText').textContent='第一杯交单成功啦！慢慢来，小店会陪你一起长大~';
 bub.style.left=Math.max(12,Math.min(innerWidth-312,innerWidth/2-150))+'px';bub.style.top='90px';
 void bub.offsetWidth;bub.classList.add('show');
 onboardHideTimer=setTimeout(()=>{box.hidden=true;bub.classList.remove('show','congrats');},4200);
}
function skipOnboarding(){if(onboardingStep<=0)return;finishOnboarding(false);}
function startOnboarding(){if(state.onboardingDone)return;onboardingStep=1;renderOnboarding();}
function modal(title,body,eyebrow,cls){autoHarvest=false;deliverList=[];resetPointer();hutTrial=null;$('modal').classList.remove('receipt-mode','hut-mode','journal-mode','settings-mode');if(cls)$('modal').classList.add(cls);$('modalEyebrow').textContent=eyebrow||'BOBA NOTES';$('modalTitle').textContent=title;$('modalBody').replaceChildren();$('modalBody').innerHTML=body;if(!$('modal').open)$('modal').showModal();}
function closeModal(){hutTrial=null;$('modal').classList.remove('hut-mode','journal-mode','settings-mode');if(photoURL){URL.revokeObjectURL(photoURL);photoURL=null;}$('modal').close();}
$('closeModal').onclick=closeModal;$('modal').addEventListener('click',e=>{if(e.target===$('modal')){const r=$('modal').getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();}});$('modal').addEventListener('cancel',()=>{hutTrial=null;$('modal').classList.remove('hut-mode','journal-mode','settings-mode');if(photoURL){URL.revokeObjectURL(photoURL);photoURL=null;}});$('modal').addEventListener('close',()=>{hutTrial=null;$('modal').classList.remove('hut-mode','journal-mode','settings-mode');});
// 小店履历卡：口碑等级、经验进度、升级预告与永久经营记录
function openShopRecord(){
 const info=C.shopInfo(state),total=Object.keys(C.TYPES).length,pct=Math.round(info.tip*100),barPct=Math.round(info.progress*100);
 const expLabel=info.next?(info.exp+' / '+info.next.need+' 经验'):(info.exp+' 经验 · 已满级');
 const nextLine=info.next?('距离升至 Lv.'+info.next.level+'（'+info.next.title+'）还差 '+info.next.remain+' 经验（约 '+info.next.orders+' 单）'):'已经达到最高口碑等级，继续把温柔装进每一杯里。';
 const nextReward=info.next?('升级预告：贺礼 +'+info.next.gift+' 金 · 永久订单口碑小费 +'+Math.round(info.next.tip*100)+'%'):('当前永久订单口碑小费 +'+pct+'%');
 modal('小店履历卡','<div class="shop-record"><div class="record-hero"><div class="record-hero-top"><span class="record-level">Lv.'+info.level+'</span><strong>'+info.title+'</strong></div><div class="record-exp"><span>'+expLabel+'</span><span>'+barPct+'%</span></div><div class="record-bar" role="progressbar" aria-label="口碑经验进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+barPct+'"><i style="width:'+barPct+'%"></i></div></div><div class="record-next"><p>'+nextLine+'</p><small>'+nextReward+'</small></div><div class="record-grid"><div class="record-cell"><small>累计完成订单</small><strong>'+info.orders+' 单</strong></div><div class="record-cell"><small>累计收获珍珠</small><strong>'+info.pearls+' 颗</strong></div><div class="record-cell"><small>图鉴进度</small><strong>'+state.discovered.length+' / '+total+'</strong></div><div class="record-cell"><small>当前永久口碑小费</small><strong>+'+pct+'%</strong></div></div></div>');
}
// 升级庆祝轻卡：奶油风、不设遮罩、不打断操作，轻点或等待后自动收起
function hideShopLevelUp(){const el=$('shopLevelUp');if(!el)return;clearTimeout(showShopLevelUp.timer);el.classList.remove('show');el.hidden=true;}
function showShopLevelUp(record){
 const el=$('shopLevelUp');if(!el||!record||!record.leveled)return;
 const row=C.SHOP_LEVELS.find(item=>item.level===record.level)||C.SHOP_LEVELS[C.SHOP_LEVELS.length-1],pct=Math.round((record.tipRate!=null?record.tipRate:row.tip)*100);
 el.innerHTML='<span class="levelup-kicker">小店口碑升级</span><strong>Lv.'+row.level+' '+row.title+'</strong><p>贺礼 +'+record.gift+' 金币 · 永久订单小费 +'+pct+'%</p><small>轻点收下这份贺礼</small>';
 el.hidden=false;el.classList.remove('show');void el.offsetWidth;el.classList.add('show');
 clearTimeout(showShopLevelUp.timer);showShopLevelUp.timer=setTimeout(hideShopLevelUp,8000);
}
function journal(){const total=Object.keys(C.TYPES).length,hot=C.hotType(state,Date.now()),cards=Object.entries(C.TYPES).map(([id,t])=>{const r=C.recipeState(state,id),isBuddy=state.buddy.type===id,found=r.state==='found';const body=found
  // 已解锁卡片：小名 + 单价两行居中，热卖只在底部显示暖金胶囊
  ?'<small class="pc-nick">'+t.nick+'</small><small class="pc-price">'+t.price+' 金</small>'+(hot===id?'<span class="pc-hot">热卖 ×1.5 · '+C.priceOf(state,id)+' 金</span>':'')
  :'<small>'+t.nick+' · '+r.note+'</small>';
  return '<div class="pearl-card '+r.state+(isBuddy?' is-buddy':'')+'" data-id="'+id+'" data-found="'+(found?'1':'0')+'"><img src="'+id+'.webp" alt="'+t.name+'"><strong>'+t.name+'</strong>'+body+(isBuddy?'<span class="buddy-tag">值班中</span>':'')+'</div>';}).join('');modal('每一颗，都有小性格','<div class="journal-scroll"><p class="modal-copy">已认识 '+state.discovered.length+' / '+total+' 位小伙伴 · 点开可看配方档案，或请它去桌边值班</p><div class="gallery">'+cards+'</div><p class="modal-copy">收获的是杯里的魔法珍珠，发现记录会一直留在手记里。</p><button class="wide-button" id="openRecipes">看看培养配方</button></div>','BOBA NOTES','journal-mode');$('openRecipes').onclick=recipes;for(const card of document.querySelectorAll('#modalBody .pearl-card[data-found="1"]'))card.onclick=()=>pearlDetail(card.dataset.id);}
function pearlDetail(id){const t=C.TYPES[id],hot=C.hotType(state,Date.now())===id,isBuddy=state.buddy.type===id;modal(t.name,'<div class="detail"><div class="detail-head"><img src="'+id+'.webp" alt="'+t.name+'"><div><span class="persona">'+t.nick+' · '+t.persona+'</span><p class="detail-line">'+t.lines[0]+'</p></div></div><p class="modal-copy">'+t.archive+'</p><p class="modal-copy tea-recipe"><strong>培育小配方：</strong>'+C.recipeText(state,id)+'</p><p class="modal-copy">浮沉习性：'+t.habit+'</p><p class="modal-copy">基础单价：'+t.price+' 金'+(hot?' <span class="hot-price">今日热卖 ×1.5：'+C.priceOf(state,id)+' 金</span>':'')+'<br>长大后戳一戳，它还有另外两种说法。</p></div><button class="wide-button" id="setBuddy">'+(isBuddy?'正在桌边陪着你 · 亲密度 Lv.'+C.intimacyLevel(state,id):'请它来桌边值班')+'</button>'+(isBuddy?'<button class="wide-button secondary" id="renameBuddy">给「'+esc(state.buddy.nick)+'」改个昵称</button>':'')+'<button class="wide-button secondary" id="backToBook">返回手记</button>');
 $('setBuddy').onclick=()=>adoptBuddy(id);
 if(isBuddy)$('renameBuddy').onclick=buddyRename;
 $('backToBook').onclick=journal;}
function recipes(){const plainReady=state.pearls.some(p=>p.type==='plain'&&p.age>=C.GROW_MS),flavors=['berry','taro','cloud'].map(k=>{const f=C.FLAVORS[k];return '<button class="wide-button secondary" id="flavor-'+k+'" '+((state.gold<f.cost||!plainReady)?'disabled':'')+'>'+f.name+' · '+f.cost+'金币 → '+C.TYPES[k].name+'</button>';}).join('');modal('一杯小小的实验','<div class="recipe"><h3>01 · 黑糖的香气</h3><p>20金币，最多将3颗成熟原味珠变成黑糖波霸。没有可培养的珍珠时不扣金币。</p><button class="wide-button" id="recipeBrown">投入黑糖糖浆 · 20金币</button></div><div class="recipe"><h3>02 · 双胞胎的诞生</h3><p>两颗成熟黑糖会先靠近相撞，再合成一颗连体双胞胎，不需要碰运气，不额外花金币。也可以在加料台用「魔法贴贴」（2 颗成熟黑糖 + 20 金币）一键合体；手动拎起或搅拌让它们贴贴依然免费。</p><button class="wide-button secondary" id="mergeBtn">合成连体双胞胎（免费）</button></div><div class="recipe"><h3>03 · 风味小料</h3><p>草莓果酱、香芋泥、鲜奶油各有一份小料，把一颗成熟原味珠换成对应口味；材料一直在，随时能再做，不会绝版。</p>'+flavors+'</div><p class="modal-copy">幼体会在15秒后成熟；每45秒自动补充一颗原味珠。想快点见到小珍珠，可以免费撒糖。</p>');$('recipeBrown').disabled=state.gold<20||!plainReady;$('mergeBtn').disabled=state.pearls.filter(p=>p.type==='brown'&&p.age>=C.GROW_MS).length<2;$('recipeBrown').onclick=()=>{action('brown');recipes();};$('mergeBtn').onclick=()=>{closeModal();action('merge');};for(const k of ['berry','taro','cloud'])$('flavor-'+k).onclick=()=>{const result=C.flavor(state,k);if(!result.ok){notify(result.reason);return;}const b=physical.get(result.id);if(b){b.pop=.3;moodBurst(b.position.x,b.position.y-8,k);}sound('sugar');notify('变成'+C.TYPES[k].name+'了 · −'+result.cost+'金币');save();updateUI();onboardingEvent('ingredient');recipes();};}
function cupUpgrade(){
 const cap=C.capacityOf(state),step=C.CUP_UPGRADES[cap];
 modal('给杯子多一点空间','<div class="welcome-card"><div class="welcome-row"><span>当前容量</span><strong>'+state.pearls.length+' / '+cap+' 颗</strong></div><div class="welcome-row"><span>下一档</span><strong>'+(step?cap+' → '+step.to+' 颗':'已经是最大容量')+'</strong></div><p class="welcome-foot">'+(step?'只扩大杯内数量上限，玻璃杯和珍珠物理手感不变。':'20 颗的大杯子已经准备好啦。')+'</p>'+(step?'<button class="wide-button" id="upgradeCupBtn">'+step.cost+' 金 · 扩容到 '+step.to+' 颗</button>':'')+'</div>');
 if(step)$('upgradeCupBtn').onclick=()=>{const result=C.upgradeCup(state);if(!result.ok){notify(result.reason);return;}save();updateUI();sound('sugar');notify('杯子扩容到 '+result.to+' 颗啦 · −'+result.cost+' 金');cupUpgrade();};
}
$('cupCapacityBtn').onclick=()=>{if(paused||otherTab)return;hasInteracted=true;sound('tap');cupUpgrade();};
/* ---- 小店装潢：杯具 / 吸管 / 窗边主题 + 独立设施升级页 ---- */
const DECOR_TABS={cup:'玻璃杯具',straw:'吸管皮肤',theme:'窗边主题',upgrade:'小店升级'};
let decorTab='cup';
function decorArt(kind,id){
 if(kind==='theme')return '<span class="decor-theme-art '+id+'" aria-hidden="true"><i></i></span>';
 const shapes={
  classic:'<path d="M22 12h28l-4 42H26z" fill="#f8fbf5" fill-opacity=".7" stroke="#9caa98" stroke-width="2"/><path d="M27 17v29" stroke="#fff" stroke-width="3" stroke-linecap="round"/><ellipse cx="36" cy="12" rx="14" ry="3" fill="none" stroke="#9caa98" stroke-width="2"/>',
  wave:'<path d="M21 13q7-4 15 0t15 0l-4 41H26z" fill="#eef7f5" fill-opacity=".75" stroke="#8fa9a3" stroke-width="2"/><path d="m27 17 3 34m3-34 2 34m4-34-1 34m6-34-3 34" stroke="#fff" stroke-width="2" stroke-linecap="round"/>',
  mug:'<path d="M20 15h30l-2 36q-1 7-12 7T23 51z" fill="#f4e4cc" stroke="#a88e70" stroke-width="2"/><path d="M50 24q14-2 12 10T49 44" fill="none" stroke="#a88e70" stroke-width="5"/><path d="M26 20v26" stroke="#fff8ec" stroke-width="4" stroke-linecap="round"/>',
  sakura:'<path d="M22 12h28l-4 42H26z" fill="#fff2f1" fill-opacity=".78" stroke="#c69b9e" stroke-width="2"/><ellipse cx="36" cy="12" rx="14" ry="3" fill="none" stroke="#d69ea8" stroke-width="2"/><g fill="#efb5bf"><circle cx="36" cy="38" r="4"/><circle cx="31" cy="34" r="4"/><circle cx="41" cy="34" r="4"/><circle cx="31" cy="42" r="4"/><circle cx="41" cy="42" r="4"/></g><circle cx="36" cy="38" r="2.4" fill="#f7ddab"/>',
  paper:'<path d="M26 54 42 8" stroke="#c5ac85" stroke-width="10" stroke-linecap="round"/><path d="m29 45 9 3m-6-12 9 3m-6-12 9 3m-6-12 9 3" stroke="#f8ecce" stroke-width="4"/>',
  glass:'<path d="M25 54 35 25q3-10 12-14l8-4" fill="none" stroke="#b9d5d3" stroke-width="10" stroke-linecap="round"/><path d="M25 54 35 25q3-10 12-14l8-4" fill="none" stroke="#f7ffff" stroke-opacity=".7" stroke-width="4" stroke-linecap="round"/>',
  bamboo:'<path d="M26 54 44 8" stroke="#7f9c72" stroke-width="11" stroke-linecap="round"/><path d="m29 44 11 4m-7-14 11 4m-7-14 11 4m-7-14 11 4" stroke="#526f50" stroke-width="2.5"/><path d="M29 49 43 13" stroke="#bad0a5" stroke-width="2"/>',
  metal:'<path d="M26 54 44 8" stroke="#9a9da7" stroke-width="10" stroke-linecap="round"/><path d="M29 51 44 12" stroke="#eef1f5" stroke-width="3" stroke-linecap="round"/><path d="m51 35 1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z" fill="#e7c979"/>'
 };
 return '<svg class="decor-svg" viewBox="0 0 72 64" aria-hidden="true">'+shapes[id]+'</svg>';
}
function decorCards(){
 const cfg=C.DECOR[decorTab];
 return '<div class="decor-grid">'+Object.entries(cfg.table).map(([id,item])=>{const unlocked=(state[cfg.unlocked]||[]).includes(id),active=state[cfg.current]===id;
  return '<button class="decor-card'+(active?' active':'')+(unlocked?'':' locked')+'" data-decor="'+id+'" data-kind="'+decorTab+'" aria-label="'+(unlocked?'使用':'解锁')+esc(item.name)+'">'+decorArt(decorTab,id)+'<strong>'+item.name+'</strong><small>'+item.note+'</small><span>'+(active?'✓ 正在使用':unlocked?'点击使用':item.cost+' 金解锁')+'</span></button>';}).join('')+'</div>';
}
function decorUpgrades(){
 const cap=C.capacityOf(state),cup=C.CUP_UPGRADES[cap],hours=state.offlineCapHours||8,off=C.OFFLINE_UPGRADES[hours],level=state.luckyJarLevel||1,lucky=C.LUCKY_JAR_UPGRADES[level];
 const row=(id,title,desc,step,text)=>'<div class="decor-upgrade"><div><strong>'+title+'</strong><p>'+desc+'</p></div><button id="'+id+'" '+(step?'':'disabled')+'>'+(step?text:'已满级')+'</button></div>';
 return '<div class="decor-upgrades">'
  +row('decorUpgradeCup','杯子容量 · '+cap+' 颗',cup?'16 → 18 颗 800 金，18 → 20 颗 1600 金；只扩数量上限，不改物理手感。':'已经是可以容纳 20 颗珍珠的大杯子。',cup,cup?cup.cost+' 金 · 升到 '+cup.to+' 颗':'')
  +row('decorUpgradeOffline','离线糖罐 · '+hours+' 小时',off?'离开后仍按当前茶底与温度结算，下一档可陪伴更久。':'离线结算已经达到最长的 16 小时。',off,off?off.cost+' 金 · 升到 '+off.to+' 小时':'')
  +row('decorUpgradeLucky','幸运糖罐保底 · Lv.'+level,lucky?'每次自然充能额外 +'+(lucky.bonus*100)+'%，与值日、黑糖厚乳加成一起计算。':'每次充能额外 +40%，已经满级。',lucky,lucky?lucky.cost+' 金 · 升到 Lv.'+lucky.to:'')
  +'<p class="setting-foot">升级只影响对应数值；杯子外观、碰撞边界、吸管手感与早中晚音乐始终不变</p></div>';
}
function bindDecor(){
 for(const b of $('modalBody').querySelectorAll('[data-decor-tab]'))b.onclick=()=>{decorTab=b.dataset.decorTab;refreshDecor();};
 for(const b of $('modalBody').querySelectorAll('[data-decor]'))b.onclick=()=>chooseDecor(b.dataset.kind,b.dataset.decor);
 const run=(id,fn)=>{const b=$(id);if(b)b.onclick=()=>{if(paused||otherTab)return;const r=fn(state);if(!r.ok){notify(r.reason);return;}hasInteracted=true;save();updateUI();sound('sugar');refreshDecor();notify(id==='decorUpgradeCup'?'杯子扩容到 '+r.to+' 颗啦':id==='decorUpgradeOffline'?'离线糖罐升级到 '+r.to+' 小时':'幸运糖罐保底效率升到 Lv.'+r.to);};};
 run('decorUpgradeCup',C.upgradeCup);run('decorUpgradeOffline',C.upgradeOffline);run('decorUpgradeLucky',C.upgradeLuckyJar);
}
function refreshDecor(){
 const tabs=$('decorTabs'),body=$('decorBody');if(!tabs||!body)return;
 tabs.innerHTML=Object.entries(DECOR_TABS).map(([id,label])=>'<button class="decor-tab'+(decorTab===id?' active':'')+'" data-decor-tab="'+id+'" role="tab" aria-selected="'+(decorTab===id?'true':'false')+'">'+label+'</button>').join('');
 body.innerHTML=decorTab==='upgrade'?decorUpgrades():decorCards();bindDecor();
}
function chooseDecor(kind,id){
 if(paused||otherTab)return;hasInteracted=true;
 const r=C.selectDecor(state,kind,id);if(!r.ok){notify(r.reason);return;}
 save();updateUI();applyDaylight();sound('sugar');refreshDecor();
 const item=C.DECOR[kind].table[id];notify(r.purchased?'已解锁 '+item.name+' · 小店换新啦':'已换成 '+item.name);
}
function openDecor(){
 if(otherTab)return;
 modal('小店装潢','<p class="modal-copy">给小店慢慢添置喜欢的物件。外观不会改变珍珠的碰撞与吸管手感。</p><div class="decor-tabs" id="decorTabs" role="tablist"></div><div id="decorBody"></div>');
 refreshDecor();
}
$('journalBtn').onclick=journal;$('recipeBtn').onclick=recipes;
function download(blob,filename){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),10000);}
function settingRow(id,title,desc,checked){return '<label class="setting-row"><span class="setting-copy"><strong>'+title+'</strong><small>'+desc+'</small></span><span class="toggle"><input id="'+id+'" type="checkbox" '+(checked?'checked':'')+'><i></i></span></label>';}
$('settingsBtn').onclick=()=>{modal('小店设置','<p class="setting-group-title">声音与氛围</p>'+settingRow('soundToggle','互动音效','搅动水声、按键与拍照快门',state.settings.sound)+settingRow('ambientToggle','窗边助眠音','早中晚窗边专属纯音乐（按时间自动切换）',state.settings.ambient)+'<p class="setting-group-title">画面与手感</p>'+settingRow('motionToggle','柔弹与微光动效','珍珠 Q 弹回弹与漂浮星点，老手机卡顿可关',state.settings.motion)+'<p class="setting-group-title">小店布置</p><button class="wide-button secondary" id="openDecorFromSettings">打开小店装潢 · 杯具 / 吸管 / 主题 / 升级</button><p class="setting-foot">大额装潢会慢慢攒，也可以先只看看</p><p class="setting-group-title">桌边店长</p><button class="wide-button secondary" id="openHutFromSettings">打开店长休息室 · 换装 / 改名</button><p class="setting-foot">点桌边店长脚下的名牌也能打开休息室</p><p class="setting-group-title">小店存档</p><div class="setting-save-actions"><button class="wide-button secondary" id="exportSave">导出存档备份</button><button class="wide-button secondary" id="importSave">导入存档</button></div><p class="setting-foot">自动保存在本设备 · 离线最多结算 '+(state.offlineCapHours||8)+' 小时</p><input type="file" id="saveFile" accept="application/json,.json" hidden>','按自己的节奏来','settings-mode');
 $('openDecorFromSettings').onclick=openDecor;
 $('openHutFromSettings').onclick=openHut;
 $('soundToggle').onchange=e=>{hasInteracted=true;state.settings.sound=e.target.checked;save();if(e.target.checked)sound('tap');};
 $('ambientToggle').onchange=e=>{hasInteracted=true;state.settings.ambient=e.target.checked;save();ambientSet(state.settings.ambient);};
 $('motionToggle').onchange=e=>{state.settings.motion=e.target.checked;save();};
 $('exportSave').onclick=()=>{download(new Blob([C.save(state,Date.now())],{type:'application/json'}),'养颗珍珠存档.json');notify('已导出当前小店存档');};
 $('importSave').onclick=()=>$('saveFile').click();
 $('saveFile').onchange=async e=>{const file=e.target.files[0];if(!file)return;if(file.size>100000){notify('这个存档文件太大了，请选择小店导出的JSON');return;}const imported=C.restore(await file.text(),Date.now());if(!imported){notify('无法识别这个存档，当前进度没有改变');return;}modal('确认恢复这家小店','<p class="modal-copy">备份中有 '+Math.floor(imported.gold)+' 金币和 '+imported.discovered.length+' 种发现。恢复会替换当前进度；当前进度会先导出为备份。</p><button class="wide-button" id="confirmImport">备份当前进度并恢复</button><button class="wide-button secondary" id="cancelImport">保留当前小店</button>');$('cancelImport').onclick=closeModal;$('confirmImport').onclick=()=>{download(new Blob([C.save(state,Date.now())],{type:'application/json'}),'恢复前的小店存档.json');state=imported;state.savedAt=Date.now();autoHarvest=false;cancelMerge();for(const b of physical.values())Composite.remove(engine.world,b);physical.clear();syncBodies();save();updateUI();applyDaylight();closeModal();ambientSet(state.settings.ambient);notify('小店恢复好了');};};};
$('exitPhoto').onclick=()=>{$('shop').classList.remove('photo-mode');$('exitPhoto').hidden=true;};
// 每日首次保存/分享小票：+50 金币、幸运糖罐 +15%（每日限 1 次）
function setReceiptBadge(claimed){const el=$('receiptReward');if(!el)return;el.textContent=claimed?'✓ 今日留念礼已领':'✦ 今日首拍留念礼：+50 金币 · 幸运糖罐 +15%';el.classList.toggle('claimed',!!claimed);}
function showRewardToast(){const el=$('rewardToast');if(!el)return;el.hidden=false;el.classList.remove('show');void el.offsetWidth;el.classList.add('show');clearTimeout(showRewardToast.timer);showRewardToast.timer=setTimeout(()=>{el.classList.remove('show');el.hidden=true;},2200);}
function claimPhotoReward(){
 const today=localDay();
 if(state.photoDay===today)return false;
 state.photoDay=today;state.gold+=50;state.luckyJar=Math.min(100,(state.luckyJar||0)+15);
 save();updateUI();setReceiptBadge(true);showRewardToast();
 return true;
}
// 分享：优先系统分享面板（微信/好友），不支持或失败则自动保存并轻提示
async function shareReceipt(blob){
 const file=typeof File==='function'?new File([blob],'今天的奶茶小票.png',{type:'image/png'}):null;
 let canShare=false;try{canShare=!!(navigator.share&&file&&navigator.canShare&&navigator.canShare({files:[file]}));}catch{}
 if(canShare){
  try{await navigator.share({files:[file],title:'养颗珍珠 · 窗边小店',text:'今天也好好照顾自己'});}
  catch(e){if(!e||e.name!=='AbortError'){download(blob,'今天的奶茶小票.png');notify('图片已存好，可直接发给微信好友或朋友圈~');}}
 }else{download(blob,'今天的奶茶小票.png');notify('图片已存好，可直接发给微信好友或朋友圈~');}
 claimPhotoReward();
}
$('photoBtn').onclick=async()=>{shutter();autoHarvest=false;draw();const out=document.createElement('canvas');out.width=1080;out.height=1440;const c=out.getContext('2d');
 const now=new Date(),pad=n=>String(n).padStart(2,'0'),temp=C.TEMPS[state.temperature]||C.TEMPS.room,buddy=state.buddy,cfg=C.TYPES[buddy.type]||C.TYPES.plain,total=Object.keys(C.TYPES).length,shopInfo=C.shopInfo(state),no=shopInfo.orders,fortune=fortuneOfDay(now);
 const PX=110,PW=860,PY=64,PB=1372;
 const spaced=(t,x,y,size,color,gap,weight='500')=>{c.font=weight+' '+size+'px -apple-system,"PingFang SC",sans-serif';c.fillStyle=color;c.textAlign='left';const chars=[...t],adv=chars.map(ch=>c.measureText(ch).width+gap),w=adv.reduce((a,b)=>a+b,0)-gap;let cx=x-w/2;chars.forEach((ch,i)=>{c.fillText(ch,cx,y);cx+=adv[i];});};
 const dash=y=>{c.save();c.setLineDash([7,9]);c.strokeStyle='#d8ccb5';c.lineWidth=2;c.beginPath();c.moveTo(PX+52,y);c.lineTo(PX+PW-52,y);c.stroke();c.restore();};
 // 暖奶油底 + 一点窗光
 const bgG=c.createLinearGradient(0,0,0,1440);bgG.addColorStop(0,'#f4ecdc');bgG.addColorStop(1,'#eaddc7');c.fillStyle=bgG;c.fillRect(0,0,1080,1440);
 const halo=c.createRadialGradient(540,320,60,540,320,720);halo.addColorStop(0,'rgba(255,251,238,.6)');halo.addColorStop(1,'rgba(255,251,238,0)');c.fillStyle=halo;c.fillRect(0,0,1080,1440);
 // 热敏纸：底色渐变 + 底部锯齿边 + 轻阴影
 const paper=()=>{c.beginPath();c.moveTo(PX,PY);c.lineTo(PX+PW,PY);c.lineTo(PX+PW,PB-16);const teeth=24,step=PW/teeth;for(let i=teeth;i>0;i--){c.lineTo(PX+(i-.5)*step,PB);c.lineTo(PX+(i-1)*step,PB-16);}c.closePath();};
 c.save();c.shadowColor='rgba(112,86,54,.20)';c.shadowBlur=44;c.shadowOffsetY=20;const pg=c.createLinearGradient(0,PY,0,PB);pg.addColorStop(0,'#fffdf7');pg.addColorStop(1,'#faf1e0');c.fillStyle=pg;paper();c.fill();c.restore();
 c.save();paper();c.clip();c.globalAlpha=.16;for(let i=0;i<26;i++){const yy=PY+30+i*46;c.strokeStyle='#e6d9c2';c.lineWidth=1;c.beginPath();c.moveTo(PX+20,yy);c.lineTo(PX+PW-20,yy);c.stroke();}c.restore();
 // 抬头：真实累计完成订单编号 + 窗边主题 + 日期时间
 text(c,'NO.'+String(no).padStart(4,'0'),PX+PW-56,118,18,'#a39a88','right','500');
 text(c,'窗边主题 · '+(C.WINDOW_THEMES[state.currentTheme]||C.WINDOW_THEMES.afternoon).name,PX+56,118,17,'#a39a88','left','500');
 text(c,'养颗珍珠 · 窗边小店',540,152,52,'#4b5945','center','600');
 spaced('BOBA & A LITTLE JOY',540,194,20,'#9c9481',7);
 text(c,now.getFullYear()+'.'+pad(now.getMonth()+1)+'.'+pad(now.getDate())+'   '+pad(now.getHours())+':'+pad(now.getMinutes()),540,232,24,'#8b8372');
 dash(262);
 // 主角栏：当前桌边伙伴（自定义昵称当小店长）；圆框放大到能完整容纳帽饰，不再裁切帽顶
 c.save();c.beginPath();c.arc(300,379,112,0,Math.PI*2);c.fillStyle='#f7efdd';c.fill();c.restore();
 c.save();c.beginPath();c.arc(300,379,112,0,Math.PI*2);c.clip();const hero=images[buddy.type];if(hero){const hs=150;drawPearlOutfit(c,buddy.type,state.equippedOutfit,300,379,hs,'under');c.drawImage(hero,300-hs/2,379-hs/2,hs,hs);drawPearlOutfit(c,buddy.type,state.equippedOutfit,300,379,hs,'over');}c.restore();
 c.strokeStyle='#e5d6ba';c.lineWidth=2;c.beginPath();c.arc(300,379,112,0,Math.PI*2);c.stroke();
 text(c,buddy.nick,436,353,38,'#48563f','left','600');
 text(c,'桌边小店长 · '+cfg.name,436,389,22,'#948b78','left');
 text(c,(C.TEA_BASES[state.currentTeaBase]||C.TEA_BASES.classic).receipt+' · '+temp.label+' · '+temp.deg,436,425,25,'#6d7a63','left');
 const heroLv=C.intimacyLevel(state,buddy.type);
 text(c,'亲密度 Lv.'+heroLv+(heroLv>=3?' · '+C.intimacyTitle(state,buddy.type):'')+' · '+(buddy.met?'已经陪你一阵子啦':'今天刚搬来桌边'),436,459,19,'#a0977f','left');
 // 店长留言：取自当前桌边伙伴的专属正念语录
 const shopPool=cfg.shop&&cfg.shop.length?cfg.shop:[cfg.lines[0]];
 text(c,'店长留言 · 「'+shopPool[Math.floor(Math.random()*shopPool.length)]+'」',540,480,17,'#8b8372','center','500');
 dash(496);
 // 今日珍珠运势签：按自然日固定一签（每晚 22:00 换新）
 c.save();c.fillStyle='#fbf4e4';c.beginPath();c.roundRect(150,508,780,88,16);c.fill();
 c.strokeStyle='#e3d5bd';c.lineWidth=1.5;c.setLineDash([6,6]);c.beginPath();c.roundRect(150,508,780,88,16);c.stroke();c.restore();
 text(c,'今 日 珍 珠 运 势 签',540,534,17,'#9b927e','center','600');
 text(c,fortune,540,572,30,'#6f6555','center','500');
 dash(618);
 // 小店清单
 text(c,'小 店 清 单',PX+56,650,20,'#9b927e','left','600');
 text(c,'杯里 '+state.pearls.length+' 颗',PX+PW-56,650,22,'#8b8372','right');
 const kinds=Object.keys(C.TYPES).filter(t=>state.pearls.some(p=>p.type===t)),per=Math.max(1,Math.ceil(kinds.length/2));
 if(!kinds.length)text(c,'杯子正在等新的珍珠',540,730,26,'#a39a88');
 kinds.forEach((t,i)=>{const col=i<per?0:1,row=i%per,x0=PX+56+col*400,y0=696+row*42;const im=images[t];if(im)c.drawImage(im,x0,y0-28,34,34);text(c,C.TYPES[t].name,x0+46,y0,24,'#5e5a4c','left');text(c,'× '+state.pearls.filter(p=>p.type===t).length,x0+340,y0,24,'#8b8372','right');});
 const lowest=696+Math.min(per,4)*42;
 text(c,'图鉴进度  '+state.discovered.length+' / '+total,540,lowest+46,27,'#6d7a63','center','500');
 // 暖金「今日热卖」小印章
 const hot=C.hotType(state,Date.now());
 const stampY=Math.min(lowest+46,872);
 if(hot){c.save();c.translate(806,stampY);c.rotate(-.16);c.globalAlpha=.92;
  c.strokeStyle='#b98d3d';c.lineWidth=4;c.beginPath();c.arc(0,0,56,0,Math.PI*2);c.stroke();
  c.lineWidth=1.4;c.beginPath();c.arc(0,0,47,0,Math.PI*2);c.stroke();
  text(c,'今日热卖',0,-7,16,'#a9792c','center','600');
  text(c,'×1.5 · '+C.TYPES[hot].nick,0,16,11,'#b98d3d');
  text(c,'TODAY',0,36,8,'#c3a15e');
  c.restore();}
 dash(946);
 // 底部留白：30 条治愈签文洗牌队列（每张不重复，抽完自动重洗）+ 精致店章
 const heal=C.nextFortune(state);
 text(c,heal,540,1012,38,'#54674d','center','500');
 text(c,'—— 今日份的温柔，已经装进杯子里 ——',540,1058,22,'#a0977f');
 c.save();c.translate(540,1180);c.rotate(-.06);
 c.strokeStyle='#8fa085';c.lineWidth=3;c.beginPath();c.arc(0,0,72,0,Math.PI*2);c.stroke();
 c.lineWidth=1.2;c.beginPath();c.arc(0,0,60,0,Math.PI*2);c.stroke();
 text(c,'养颗珍珠',0,-6,21,'#6f8267','center','600');
 text(c,'WINDOWSIDE',0,19,10,'#8fa085');
 text(c,'窗边小店',0,40,12,'#8fa085');
 c.restore();
 text(c,'小店口碑 · Lv.'+shopInfo.level+' '+shopInfo.title,540,1284,21,'#8b7f67','center','600');
 text(c,'热敏纸会慢慢褪色，但今天的好心情留在这里',540,PB-46,22,'#a79e8b');
 try{const blob=await new Promise((resolve,reject)=>out.toBlob(b=>b?resolve(b):reject(new Error('图片生成失败')),'image/png'));if(photoURL)URL.revokeObjectURL(photoURL);photoURL=URL.createObjectURL(blob);state.photoNo=(state.photoNo||0)+1;save();
  const claimedToday=state.photoDay===localDay();
  modal('留住今天这一杯','<img class="receipt-image" id="receiptPreview" alt="今天的奶茶纪念小票"><div class="receipt-reward'+(claimedToday?' claimed':'')+'" id="receiptReward">'+(claimedToday?'✓ 今日留念礼已领':'✦ 今日首拍留念礼：+50 金币 · 幸运糖罐 +15%')+'</div><div class="receipt-actions"><button class="receipt-btn" id="savePhoto">保存相册</button><button class="receipt-btn share" id="sharePhoto">分享给好友</button></div><p class="receipt-hint">手机上也可直接长按小票保存或转发</p><div class="reward-toast" id="rewardToast" hidden>✨ 今日留念礼已到账：+50 金币 · 幸运糖罐 +15%</div>');
  $('modal').classList.add('receipt-mode');
  $('receiptPreview').src=photoURL;
  $('savePhoto').onclick=()=>{download(blob,'今天的奶茶小票.png');claimPhotoReward();};
  $('sharePhoto').onclick=()=>shareReceipt(blob);
 }catch{notify('当前打开方式无法导出图片，请用本地预览服务打开小店');}};
// 离线 ≥5 分钟归来：温和的奶油风欢迎卡（离开时长最高按 8 小时结算）
function fmtAway(ms){const h=Math.floor(ms/3600000),m=Math.round(ms%3600000/60000);return h?(h+' 小时'+(m?' '+m+' 分钟':'')):(Math.max(1,m)+' 分钟');}
function welcomeCard(away){
 modal('欢迎回到窗边小店','<div class="welcome-card"><div class="welcome-row"><span>离开时长</span><strong>'+fmtAway(away.elapsed)+'</strong></div><div class="welcome-row"><span>补满杯子的成熟原味</span><strong>+'+away.count+' 颗</strong></div><div class="welcome-row"><span>溢出折算的离线金币</span><strong>+'+away.coins+' 金</strong></div><p class="welcome-foot">珍珠们一直在窗边慢慢长大，按自己的节奏回来就好。</p></div><button class="wide-button" id="welcomeOk">收下这份温柔</button>');
 $('welcomeOk').onclick=()=>{closeModal();sound('tap');if(lateNight())buddySpeak(SLEEP_LINES[Math.floor(Math.random()*SLEEP_LINES.length)],5600);};
}
function suspend(){if(paused)return;if(mergeShow)finishMerge();liftDown();autoHarvest=false;deliverList=[];resetPointer();save();paused=true;acc=0;if(AUDIO.bgm){try{AUDIO.bgm.pause();}catch{}}if(audioCtx&&AUDIO.chord){try{AUDIO.chord.gain.setTargetAtTime(.0001,audioCtx.currentTime,.12);}catch{}}audioCtx?.suspend();}
function resume(){if(!paused||otherTab)return;const away=C.offline(state,Date.now());syncBodies();paused=false;acc=0;lastFrame=0;save();unlockAudio();if(state.settings.ambient)ambientSet(true);if(away.elapsed>=300000)welcomeCard(away);else if(away.elapsed>60000)notify('欢迎回来 · 新长大'+away.count+'颗'+(away.coins?'，额外'+away.coins+'金币':''));}
document.addEventListener('visibilitychange',()=>document.hidden?suspend():resume());window.addEventListener('pagehide',suspend);window.addEventListener('pageshow',()=>{if(!document.hidden)resume();});window.addEventListener('blur',()=>{liftDown();resetPointer();});
// 首次触摸后才建立音频（iOS 要求手势触发），背景底噪 1.5 秒淡入
// 手机端解锁：iOS 必须在手势里创建/恢复 AudioContext；手机侧边静音键打开时要把音频会话切到 playback 才有声；微信内置浏览器要等 WeixinJSBridgeReady
let audioUnlocked=false;
function unlockAudio(){
 if(audioUnlocked&&audioCtx&&audioCtx.state==='running')return;
 try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
 const ac=ensureAudio();if(!ac)return;
 try{const b=ac.createBuffer(1,1,ac.sampleRate),s=ac.createBufferSource();s.buffer=b;s.connect(ac.destination);s.start(0);}catch{}
 const go=()=>{if(ac.state==='running'&&!audioUnlocked){audioUnlocked=true;hasInteracted=true;if(state.settings.ambient)ambientSet(true);}};
 const p=ac.resume();if(p&&p.then)p.then(go).catch(()=>{});go();
}
for(const ev of ['pointerdown','touchend','click','keydown'])document.addEventListener(ev,unlockAudio,{capture:true,passive:true});
if(window.WeixinJSBridge)unlockAudio();else document.addEventListener('WeixinJSBridgeReady',unlockAudio,{once:true});
// 界面点击音：任何按钮按下都给一声很轻的木质轻叩（禁用按钮除外）
document.addEventListener('pointerdown',e=>{const btn=e.target&&e.target.closest?e.target.closest('button'):null;if(btn&&!btn.disabled)sound('tap');},true);
window.addEventListener('storage',e=>{if(e.key===KEY&&e.newValue){otherTab=true;autoHarvest=false;cancelMerge();resetPointer();$('saveStatus').textContent='另一窗口正在经营这家小店，此页已暂停';modal('小店在另一个窗口打开了','<p class="modal-copy">为了避免两份进度相互覆盖，这个窗口已暂停。关闭另一个窗口后，再重新载入最新进度。</p><button class="wide-button" id="reloadLatest">重新载入最新进度</button>');$('reloadLatest').onclick=()=>location.reload();}});
window.BobaGame={getState:()=>JSON.parse(JSON.stringify(state)),getBodies:()=>[...physical.values()].map(b=>({id:b.pearlId,x:b.position.x,y:b.position.y,r:b.r,vx:b.velocity.x,vy:b.velocity.y,angularVelocity:b.angularVelocity,dizzy:!!b.dizzy,calm:b.calm||0,blinkT:b.blinkT})),getBuddy:()=>({...state.buddy,level:buddyLevel(),blinkT:BUDDY.blinkT,napping:nowSim-BUDDY.lastAt>15000,blush:BUDDY.blush,hopT:BUDDY.hopT}),getHut:()=>({open:$('modal').open,preview:hutPreview,tab:hutTab,cheer:!!hutCheer}),openHut,openShopRecord,adoptBuddy,tapBuddy:buddyTap,setBuddyNick,action,save,version:3};
$('shopRecordChip').onclick=openShopRecord;
$('shopLevelUp').onclick=hideShopLevelUp;
$('onboardSkip').onclick=skipOnboarding;
resize();updateUI();save();$('loading').hidden=true;
startOnboarding();
if(!storageOK)$('saveStatus').textContent='浏览器未允许自动保存，可在设置中导出存档';
if(restoreWarning)notify('上次存档未能读取，已尝试恢复备用进度');
if(away.elapsed>=300000)welcomeCard(away);else if(!restoreWarning&&away.elapsed>60000)notify('欢迎回来 · 新长大'+away.count+'颗'+(away.coins?'，额外'+away.coins+'金币':''));
if(lateNight())setTimeout(()=>{if(!$('modal').open)buddySpeak(SLEEP_LINES[Math.floor(Math.random()*SLEEP_LINES.length)],6200);},1200);
frame=requestAnimationFrame(frameLoop);
})();
