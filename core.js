/* Pure game rules. No rendering, clocks or browser APIs in this module. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.BobaCore=api;})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
const VERSION=3, CAPACITY=16, GROW_MS=15000, REFILL_MS=45000;
const TYPES={
 plain:{name:'原味小粉圆',nick:'奶团',price:15,r:23,color:'#e9cfaa',persona:'软糯元气',habit:'沉底 · Q弹标准',float:null,heavy:false,
  archive:'刚煮好的第一颗，软到会跟着杯子一起晃。',
  lines:['今天也圆滚滚的！','轻轻戳一下就好啦','慢慢煮，才会这么软呀'],
  shop:['今天也一起元气满满吧！','你已经比昨天更厉害一点点啦','慢慢来，我在桌边给你打气~','先把这杯搅好，再去喜欢世界']},
 brown:{name:'黑糖波霸',nick:'糖豆',price:30,r:25,color:'#a96e43',persona:'贪吃黏人',habit:'沉底偏稳 · 越放越香',float:null,heavy:false,
  archive:'熬了很久的黑糖外衣，靠近一点就有焦香。',
  lines:['还有黑糖吗？我还吃得下！','焦糖香香的，别把我吸太快呀','黏黏的，是开心的意思'],
  shop:['累了就补一口甜的，没关系的','黑糖慢慢熬，日子慢慢过','今天也辛苦啦，给你加点能量','被需要的时候，记得先照顾好自己']},
 twin:{name:'连体双胞胎',nick:'啵啵&嗒嗒',price:130,r:29,color:'#d8ab85',persona:'爱拌嘴的搭档',habit:'沉底 · 待机左右轻晃',float:null,heavy:false,
  archive:'两颗不肯分开的小家伙，合体之后话变得更多。',
  lines:['左边说向右，右边说向左！','我们才不是粘在一起，是在抱抱','吵归吵，吸管来了要一起跑'],
  shop:['吵吵闹闹也没关系，我们陪你','今天也有我们俩在，不孤单吧？','一起把不开心搅进这杯里','热热闹闹地，把今天过完']},
 taro:{name:'香芋布丁',nick:'困困芋',price:75,r:25,color:'#b5a0ce',persona:'慵懒睡神',habit:'极沉 · 静止4秒打瞌睡',float:null,heavy:true,
  archive:'芋泥做的芯，温度一合适就睡着。',
  lines:['呼…再让我睡五分钟…','今天睡了八小时，决定再睡一会儿','杯底最软，刚好当枕头'],
  shop:['困了就靠一会儿，天不会塌','放空五分钟，也算认真生活','今晚早点睡，梦里也有软枕头','慢一点没关系，你已经很努力了']},
 cloud:{name:'奶油云朵',nick:'绵绵',price:100,r:25,color:'#eee3c8',persona:'轻飘飘的胆小鬼',habit:'液面下漂浮 · 怕吸管',float:'top',heavy:false,
  archive:'奶盖打发的云朵，怕吵，也怕被吸太快。',
  lines:['飘呀飘，差点撞到吸管啦','躲在液面上面最安全了','轻一点，我会被吓散的'],
  shop:['把心里的石头先放下，飘一会儿','轻轻呼吸，烦恼会慢慢变轻','今天不用满分，及格就很棒','软软地过一天，也是一种勇敢']},
 berry:{name:'草莓珍珠',nick:'莓莓',price:50,r:23,color:'#e6a8ad',persona:'害羞爱脸红',habit:'中层悬浮 · 被戳会冒爱心',float:'mid',heavy:false,
  archive:'果肉里藏着一点点酸，是它脸红的原因。',
  lines:['哇，被戳到脸红啦…','酸酸甜甜的，像下午三点的风','别看我，我有点害羞'],
  shop:['你今天的小细节，我都有看见哦','害羞也没关系，你本来就很可爱','酸酸甜甜的，才是完整的今天','别人不懂的好，我替你收着']},
 ice:{name:'冰晶波波',nick:'晶晶',price:120,r:24,color:'#cfe3ea',persona:'清透小洁癖',habit:'中上层微浮 · 凉丝丝的',float:'upper',heavy:false,
  archive:'在冷藏里长大的小家伙，杯壁上的雾是它留下的脚印。',
  lines:['凉丝丝的最舒服啦','别用热手指戳我呀','一碰我，杯壁就起雾啦'],
  shop:['呼一口气，让心也清透一点','凉一凉，急的事也会慢慢清楚','不急着回答，先听听自己','安安静静待着，也很好']},
 gold:{name:'黄金珍珠',nick:'金豆',price:260,r:26,color:'#e8c46a',persona:'招财小锦鲤',habit:'沉底 · 柔和金闪颗粒',float:null,heavy:true,
  archive:'被幸运糖罐照过一次，从此自己会发光。',
  lines:['今天也要金光闪闪！','摸摸我，好运加倍！','嘘…我在给糖罐攒好运'],
  shop:['好运不急，它正在路上','你认真生活的样子，已经在发光','今天也会有小幸运落在你身上','把小小的心愿，交给明天吧']}
};
// 三档温度：冷藏慢 20%（更容易冰晶突变），温热快 25%
const TEMPS={
 cold:{label:'加冰冷藏',icon:'❄️',deg:'4°',growth:.8},
 room:{label:'常温静置',icon:'☀️',deg:'25°',growth:1},
 warm:{label:'温热慢炖',icon:'☕',deg:'65°',growth:1.25}};
const TEMP_ORDER=['room','warm','cold'];
// 茶底 × 温度双轴配置：颜色只供视图层读取，规则仍全部留在 core
const TEA_BASES={
 classic:{name:'经典牛乳',receipt:'经典牛乳底',cost:0,colors:['#E8C6A0','#C99869'],effect:'基础培育 · 冷藏出晶晶'},
 brown_milk:{name:'黑糖厚乳',receipt:'黑糖厚乳底',cost:600,colors:['#D6A16C','#8E542B'],effect:'温热糖罐额外 +15% · 金豆突变 4%'},
 matcha:{name:'宇治抹茶',receipt:'宇治抹茶底',cost:1200,colors:['#C5D4B8','#8EA684'],effect:'常温/温热订单 +10% 清香小费'}};
// 风味小料：把一颗成熟原味珠变成对应品种
const FLAVORS={berry:{name:'草莓果酱',cost:40},taro:{name:'香芋泥',cost:60},cloud:{name:'鲜奶油',cost:80}};
// 三槽自由混搭衣柜：head 头顶 / neck 颈部与身侧 / coaster 脚下杯垫，各槽同时只戴一件
const OUTFIT_SLOTS=['head','neck','coaster'];
const ACCESSORIES={
 bow:{name:'奶油粉蝴蝶结',slot:'head',cost:300},
 retroGlasses:{name:'头顶复古墨镜',slot:'head',cost:450},
 beret:{name:'贝雷小画家帽',slot:'head',cost:600},
 nightcap:{name:'云朵小睡帽',slot:'head',cost:800},
 sprout:{name:'嫩绿小发芽',slot:'head',cost:500},
 crown:{name:'迷你金皇冠',slot:'head',cost:1500},
 gingham:{name:'红白格子领结',slot:'neck',cost:350},
 scarf:{name:'针织小围巾',slot:'neck',cost:600},
 satchel:{name:'迷你斜挎帆布包',slot:'neck',cost:900},
 bellCollar:{name:'小铃铛项圈',slot:'neck',cost:500},
 woodSlice:{name:'原木年轮垫',slot:'coaster',cost:400},
 caramelCloth:{name:'焦糖格纹布垫',slot:'coaster',cost:700},
 laceDoily:{name:'钩针蕾丝花边垫',slot:'coaster',cost:1000},
 sakuraPlate:{name:'樱花陶瓷碟',slot:'coaster',cost:1500}};
// 旧单件存档映射：脸部圆框眼镜整件下架，已买过的玩家免费换成头顶复古墨镜
const LEGACY_ACCESSORY={bow:'bow',beret:'beret',nightcap:'nightcap',gingham:'gingham',glasses:'retroGlasses'};
// 甜品投喂与 Lv.1~Lv.5 亲密度：门槛按「本级攒够多少经验」计算
// 累计 50 / 120 / 240 / 400 点（本级 50 / 70 / 120 / 160），养起来更轻松
const INTIMACY_STEPS=[50,70,120,160];
const INTIMACY_MAX=5;
const DESSERTS={
 cookie:{name:'奶油曲奇',cost:300,exp:25,line:'曲奇香香的，我把开心分你一半~'},
 daifuku:{name:'草莓大福',cost:600,exp:60,line:'软软的大福，甜到心里去啦，谢谢你。'}};
const INTIMACY_TITLES={plain:'软糯搭子',brown:'焦香知己',twin:'双倍默契',taro:'睡梦同伴',cloud:'云朵挚友',berry:'酸甜闺蜜',ice:'清透心友',gold:'金光挚友'};
// 首批 8 位珍珠各两条「小秘密日记」：Lv.2 展开第一条，Lv.5 展开第二条
const DIARY={
 plain:['今天糖豆又偷偷把黑糖抹在我背上，说是给我加一层「焦香外衣」。我没生气，因为真的变香了。','绵绵教我把心事放轻一点。我试着把「今天没做完的事」吹成泡泡，它真的飘走了。'],
 brown:['莓莓一笑脸就红，我以为是糖浆温度太高，后来才发现她只是害羞。','金豆说好运要攒着用，我就把今天多出来的一勺黑糖，留给明天饿肚子的小家伙。'],
 twin:['我们吵到一半，困困芋睡着了，还打了小小的呼噜。我们同时闭嘴，怕吵醒它。','绵绵把云朵分给我们一人一半，可我们只有一个身体，于是它盖在我们俩中间。'],
 taro:['我睡醒发现身上多了一顶小帽子，是奶团怕我冷悄悄放的。帽子有点歪，可爱。','莓莓说她喜欢下午三点的风，我也喜欢，因为那个时候最好睡。'],
 cloud:['我害怕吸管，糖豆就站在我前面挡着。它说黏黏的，不容易被吸走。','晶晶身上凉凉的，我靠过去，它没有躲开。原来安静也可以是一种拥抱。'],
 berry:['奶团夸我今天的红是「刚好的那种红」，我脸红了一整个下午。','困困芋睡觉时会轻轻晃，我在旁边数它晃了几下，数到十七就忘了。'],
 ice:['杯壁上的雾是我画的画，只有绵绵看得懂，它说像一朵云。','金豆把一小片金光分给我，说凉凉的东西也需要被照亮。'],
 gold:['糖豆羡慕我会发光，我说它是熬出来的香，比我还要贵。','我把好运藏了一点在晶晶的冷雾里，夏天的时候，它就会还给我。']};
const CUP_UPGRADES={16:{to:18,cost:800},18:{to:20,cost:1600}};
// 中后期大额金币消耗：外观只供视图层读取，不进入物理、碰撞或音频规则
const CUP_SKINS={
 classic:{name:'经典直身玻璃杯',cost:0,note:'熟悉的清透杯壁与柔白高光'},
 wave:{name:'波浪褶皱冰美式杯',cost:2500,note:'波浪杯口与细碎褶皱高光'},
 mug:{name:'胖胖肚奶油马克杯',cost:4500,note:'奶油陶瓷、圆润杯肚与小把手'},
 sakura:{name:'樱花浮雕玻璃杯',cost:6800,note:'淡粉杯沿与立体樱花浮雕'}};
const STRAW_SKINS={
 paper:{name:'燕麦条纹纸吸管',cost:0,note:'原来的燕麦色纸纹与斜条纹'},
 glass:{name:'透明弯头玻璃吸管',cost:1200,note:'透明管身、轻轻弯下的杯口'},
 bamboo:{name:'抹茶竹节吸管',cost:2200,note:'抹茶青竹与一节一节竹环'},
 metal:{name:'星光金属吸管',cost:3600,note:'细闪银金属与柔和小星光'}};
const WINDOW_THEMES={
 afternoon:{name:'午后奶油窗台',cost:0,note:'熟悉的奶油窗景，随早中晚变光'},
 rain:{name:'雨夜暖灯咖啡馆',cost:6000,note:'窗外柔和细雨纹与暖橘台灯'},
 garden:{name:'京都抹茶庭院',cost:8800,note:'竹影绿意与清透暖光'},
 snow:{name:'冬日壁炉雪夜',cost:12000,note:'窗外慢飘细雪与焦糖壁炉光'}};
const DECOR={
 cup:{table:CUP_SKINS,unlocked:'unlockedCups',current:'currentCup',fallback:'classic'},
 straw:{table:STRAW_SKINS,unlocked:'unlockedStraws',current:'currentStraw',fallback:'paper'},
 theme:{table:WINDOW_THEMES,unlocked:'unlockedThemes',current:'currentTheme',fallback:'afternoon'}};
const OFFLINE_UPGRADES={8:{to:12,cost:1800},12:{to:16,cost:4200}};
const LUCKY_JAR_UPGRADES={1:{to:2,cost:2500,bonus:.2},2:{to:3,cost:5500,bonus:.4}};
// 小店口碑 Lv.1~Lv.6：exp 为进入该级所需的累计经验，gift 为一次性升级贺礼，tip 为永久订单小费加成
const SHOP_LEVELS=[
 {level:1,title:'窗边初开',exp:0,gift:0,tip:0},
 {level:2,title:'街角小铺',exp:50,gift:300,tip:.02},
 {level:3,title:'人气茶室',exp:150,gift:600,tip:.04},
 {level:4,title:'街区招牌',exp:320,gift:1000,tip:.06},
 {level:5,title:'治愈名店',exp:600,gift:1600,tip:.08},
 {level:6,title:'传奇奶茶屋',exp:1000,gift:2500,tip:.1}];
const SHOP_MAX=6;
function selectDecor(s,kind,id){
 const cfg=DECOR[kind],item=cfg&&cfg.table[id];if(!item)return {ok:false,reason:'这款装潢还没来到小店'};
 if(!Array.isArray(s[cfg.unlocked]))s[cfg.unlocked]=[cfg.fallback];
 const wasUnlocked=s[cfg.unlocked].includes(id);
 if(!wasUnlocked){if(s.gold<item.cost)return {ok:false,reason:'还差 '+(item.cost-s.gold)+' 金币，慢慢攒够再来装潢吧'};s.gold-=item.cost;s[cfg.unlocked].push(id);}
 const changed=s[cfg.current]!==id;s[cfg.current]=id;
 return {ok:true,purchased:!wasUnlocked,cost:wasUnlocked?0:item.cost,changed,id,kind};
}
function upgradeOffline(s){const from=[8,12,16].includes(s.offlineCapHours)?s.offlineCapHours:8,step=OFFLINE_UPGRADES[from];if(!step)return {ok:false,reason:'离线糖罐已经可以陪伴 16 小时啦'};if(s.gold<step.cost)return {ok:false,reason:'还差 '+(step.cost-s.gold)+' 金币，慢慢攒够再升级吧'};s.gold-=step.cost;s.offlineCapHours=step.to;return {ok:true,from,to:step.to,cost:step.cost};}
function luckyJarRate(s){const level=Math.floor(number(s&&s.luckyJarLevel,1,1,3));return level>=3?1.4:level>=2?1.2:1;}
function upgradeLuckyJar(s){const from=Math.floor(number(s.luckyJarLevel,1,1,3)),step=LUCKY_JAR_UPGRADES[from];if(!step)return {ok:false,reason:'幸运糖罐的保底效率已经满级啦'};if(s.gold<step.cost)return {ok:false,reason:'还差 '+(step.cost-s.gold)+' 金币，慢慢攒够再升级吧'};s.gold-=step.cost;s.luckyJarLevel=step.to;return {ok:true,from,to:step.to,cost:step.cost,bonus:step.bonus};}
function offlineCapMs(s){return ([8,12,16].includes(s&&s.offlineCapHours)?s.offlineCapHours:8)*3600000;}
const number=(v,fallback,min=0,max=1e12)=>Number.isFinite(v)?Math.min(max,Math.max(min,v)):fallback;
function capacityOf(s){const cap=Math.floor(number(s&&s.cupCapacity,CAPACITY,CAPACITY,20));return cap>=20?20:cap>=18?18:16;}
function upgradeCup(s){const from=capacityOf(s),step=CUP_UPGRADES[from];if(!step)return {ok:false,reason:'杯子已经是 20 颗的大容量啦'};if(s.gold<step.cost)return {ok:false,reason:'还差 '+(step.cost-s.gold)+' 金币，慢慢攒够再来扩容吧'};s.gold-=step.cost;s.cupCapacity=step.to;return {ok:true,from,to:step.to,cost:step.cost};}
/* ---- 小店口碑：累计出单与经验只增不减，贺礼只在真正跨级那一次入账 ---- */
const shopRowFor=level=>SHOP_LEVELS[Math.max(1,Math.min(SHOP_MAX,Math.floor(number(level,1,1,SHOP_MAX))))-1];
function shopLevelForExp(exp){let lv=1;for(const row of SHOP_LEVELS)if(exp>=row.exp)lv=row.level;return lv;}
function shopLevelOf(s){const exp=Math.max(0,Math.floor(number(s&&s.shopExp,0)));return Math.max(Math.floor(number(s&&s.shopLevel,1,1,SHOP_MAX)),shopLevelForExp(exp));}
function shopTitleOf(s){return shopRowFor(shopLevelOf(s)).title;}
function shopTipRate(s){return shopRowFor(shopLevelOf(s)).tip;}
function shopInfo(s){
 const level=shopLevelOf(s),row=shopRowFor(level),next=level>=SHOP_MAX?null:shopRowFor(level+1),exp=Math.max(0,Math.floor(number(s&&s.shopExp,0)));
 const span=next?Math.max(1,next.exp-row.exp):1;
 return {level,title:row.title,exp,tip:row.tip,progress:next?Math.max(0,Math.min(1,(exp-row.exp)/span)):1,
  next:next?{level:next.level,title:next.title,need:next.exp,remain:Math.max(0,next.exp-exp),orders:Math.max(1,Math.ceil(Math.max(0,next.exp-exp)/10)),gift:next.gift,tip:next.tip}:null,
  orders:Math.floor(number(s&&s.totalOrdersCompleted,0)),pearls:Math.floor(number(s&&s.totalPearlsHarvested,0))};
}
function addShopExp(s,amount){
 const gain=Math.max(0,Math.floor(number(amount,0)));
 const from=Math.max(1,Math.min(SHOP_MAX,Math.floor(number(s.shopLevel,1,1,SHOP_MAX))));
 s.shopExp=Math.max(0,Math.floor(number(s.shopExp,0)))+gain;
 const level=Math.max(from,shopLevelForExp(s.shopExp));
 let gift=0;for(let lv=from+1;lv<=level;lv++)gift+=shopRowFor(lv).gift;
 s.shopLevel=level;if(gift)s.gold+=gift;
 return {gain,exp:s.shopExp,from,level,title:shopRowFor(level).title,leveled:level>from,gift,tipRate:shopRowFor(level).tip};
}
// 一单双收：普通单 +10 经验 / 熟客 2 倍单 +25 经验，同时给当班店长加亲密经验
function recordOrder(s,kind){
 const vip=kind==='vip';
 s.totalOrdersCompleted=Math.max(0,Math.floor(number(s.totalOrdersCompleted,0)))+1;
 const shop=addShopExp(s,vip?25:10);
 const buddyType=s.buddy&&TYPES[s.buddy.type]?s.buddy.type:'plain';
 const intimacy=intimacyAdd(s,buddyType,vip?10:5);
 return {orders:s.totalOrdersCompleted,expGain:vip?25:10,from:shop.from,level:shop.level,title:shop.title,leveled:shop.leveled,gift:shop.gift,tipRate:shop.tipRate,intimacy};
}
function outfitOf(s){
 if(!s.equippedOutfit||typeof s.equippedOutfit!=='object')s.equippedOutfit={head:null,neck:null,coaster:null};
 for(const slot of OUTFIT_SLOTS){const id=s.equippedOutfit[slot];if(!ACCESSORIES[id]||ACCESSORIES[id].slot!==slot)s.equippedOutfit[slot]=null;}
 return s.equippedOutfit;
}
// 单槽试穿：只在同槽内互斥，买过的免费换；id 传 null 表示这个槽空着
function selectOutfit(s,slot,id){
 if(!OUTFIT_SLOTS.includes(slot))return {ok:false,reason:'这个位置还不能佩戴配饰'};
 const o=outfitOf(s);
 if(id==null){const changed=!!o[slot];o[slot]=null;return {ok:true,purchased:false,cost:0,changed,id:null,slot};}
 const item=ACCESSORIES[id];
 if(!item||item.slot!==slot)return {ok:false,reason:'这件配饰不适合这个位置'};
 if(!Array.isArray(s.unlockedAccessories))s.unlockedAccessories=[];
 const wasUnlocked=s.unlockedAccessories.includes(id);
 if(!wasUnlocked){if(s.gold<item.cost)return {ok:false,reason:'还差 '+(item.cost-s.gold)+' 金币，慢慢攒够再来打扮吧'};s.gold-=item.cost;s.unlockedAccessories.push(id);}
 const changed=o[slot]!==id;o[slot]=id;
 return {ok:true,purchased:!wasUnlocked,cost:wasUnlocked?0:item.cost,changed,id,slot};
}
/* ---- 亲密度 Lv.1~Lv.5：经验按品种分别记账（存档字段 intimacyExp / intimacyLevel），投喂甜品才会真正增长 ---- */
function intimacyNeed(level){return level>=INTIMACY_MAX?0:INTIMACY_STEPS[Math.max(1,Math.min(INTIMACY_MAX,level))-1];}
function intimacyOf(s,type){
 if(!s.intimacy||typeof s.intimacy!=='object')s.intimacy={};
 const raw=s.intimacy[type]||{};
 const level=Math.max(1,Math.min(INTIMACY_MAX,Math.floor(number(raw.intimacyLevel!=null?raw.intimacyLevel:raw.level,1,1,INTIMACY_MAX))));
 const exp=Math.max(0,Math.floor(number(raw.intimacyExp!=null?raw.intimacyExp:raw.exp,0,0,99999)));
 return {level,exp};
}
function intimacySet(s,type,level,exp){if(!s.intimacy||typeof s.intimacy!=='object')s.intimacy={};s.intimacy[type]={intimacyLevel:level,intimacyExp:exp};}
// 统一加经验入口：投喂甜品与完成订单共用，跨级时自动扣掉本级门槛
function intimacyAdd(s,type,amount){
 const cur=intimacyOf(s,type),from=cur.level;
 let level=from,exp=cur.exp+Math.max(0,Math.floor(number(amount,0))),leveled=false;
 while(level<INTIMACY_MAX&&exp>=intimacyNeed(level)){exp-=intimacyNeed(level);level++;leveled=true;}
 if(level>=INTIMACY_MAX)exp=0;
 intimacySet(s,type,level,exp);
 return {from,level,exp,need:intimacyNeed(level),leveled};
}
function intimacyLevel(s,type){return intimacyOf(s,type).level;}
function feedDessert(s,type,id){
 if(!TYPES[type])return {ok:false,reason:'先选一位小伙伴吧'};
 const d=DESSERTS[id];if(!d)return {ok:false,reason:'这款甜品还没做好'};
 if(s.gold<d.cost)return {ok:false,reason:'还差 '+(d.cost-s.gold)+' 金币，先收获几颗珍珠吧'};
 s.gold-=d.cost;
 const r=intimacyAdd(s,type,d.exp);
 if(s.buddy&&s.buddy.type===type)s.buddy.affinity=Math.min(9999,(s.buddy.affinity||0)+Math.ceil(d.exp/2));
 return {ok:true,cost:d.cost,exp:d.exp,from:r.from,level:r.level,expNow:r.exp,need:r.need,leveled:r.leveled,line:d.line};
}
function diaryOf(s,type){
 const list=DIARY[type]||DIARY.plain,level=intimacyLevel(s,type);
 return list.map((text,i)=>{const needLevel=i===0?2:5;return {index:i,needLevel,unlocked:level>=needLevel,text};});
}
function intimacyTitle(s,type){return INTIMACY_TITLES[type]||INTIMACY_TITLES.plain;}
// 今日热卖：只在可稳定培育的品种里选，按自然日做稳定随机种子
const CULTIVABLE=['plain','brown','berry','taro','cloud'];
function dayKey(now){const d=new Date(now==null?0:now);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
// 每日刷新周期：每晚 22:00 换新（当前时间 +2 小时取日期），统一驱动热卖/运势/留念
function cycleKey(now){return dayKey((now==null?Date.now():now)+2*3600000);}
function hashText(str){let h=2166136261;for(let i=0;i<str.length;i++){h^=str.charCodeAt(i);h=Math.imul(h,16777619);}return h>>>0;}
function hotType(s,now){
 const key=cycleKey(now),pool=CULTIVABLE.filter(t=>s.discovered.includes(t));
 if(!pool.length)return null;
 if(s.hot&&s.hot.date===key&&pool.includes(s.hot.type))return s.hot.type;
 const type=pool[hashText(key+'#'+pool.join('|'))%pool.length];
 s.hot={date:key,type};
 return type;
}
// 值日店长：桌边伙伴恰好是今日热卖时，订单小费 +10%
const dutyOn=s=>!!(s.hot&&s.hot.type&&s.buddy&&s.buddy.type===s.hot.type);
// 茶底判定接口：后续「茶茶」等风味珠可直接复用，不接触视图层
function teaBaseIs(s,id){return (s.currentTeaBase||'classic')===id;}
const brownWarmOn=s=>teaBaseIs(s,'brown_milk')&&s.temperature==='warm';
const matchaTipOn=s=>teaBaseIs(s,'matcha')&&(s.temperature==='room'||s.temperature==='warm');
// 默契小费：当班店长 Lv.4 起 +5%，Lv.5 升到 +8%（只按当班品种的亲密等级算）
function bondTipRate(s){const level=intimacyLevel(s,s.buddy&&s.buddy.type);return level>=5?.08:level>=4?.05:0;}
function selectTeaBase(s,id){
 const base=TEA_BASES[id];if(!base)return {ok:false,reason:'这款茶底还没来到小店'};
 if(!Array.isArray(s.unlockedTeaBases))s.unlockedTeaBases=['classic'];
 const wasUnlocked=s.unlockedTeaBases.includes(id);
 if(!wasUnlocked){if(s.gold<base.cost)return {ok:false,reason:'还差 '+(base.cost-s.gold)+' 金币，慢慢攒够再来换茶吧'};s.gold-=base.cost;s.unlockedTeaBases.push(id);}
 const changed=s.currentTeaBase!==id;s.currentTeaBase=id;
 return {ok:true,purchased:!wasUnlocked,cost:wasUnlocked?0:base.cost,changed,id};
}
// 只涨不跌：热卖品种的收获价与订单基准价 ×1.5
function priceOf(s,type){return Math.round(TYPES[type].price*(s.hot&&s.hot.type===type?1.5:1));}
const round10=v=>Math.ceil(v/10)*10;
function orderBonus(s,type,need){return round10(priceOf(s,type)*need*1.35);}
// 订单对象：items 支持单品 / 双拼；type / need / got 以只读形式保留给界面与旧测试
function makeOrder(id,kind,items,bonus,voice=''){const o={id,kind,items,bonus,voice};Object.defineProperties(o,{type:{enumerable:false,get:()=>o.items.length?o.items[0].type:null},need:{enumerable:false,get:()=>o.items.reduce((n,it)=>n+it.need,0)},got:{enumerable:false,get:()=>o.items.reduce((n,it)=>n+it.got,0)}});return o;}
const comboKey=o=>o.items.map(it=>it.type+'x'+it.need).sort().join('|');
// 30 条治愈签文：洗牌队列持久化到存档，保证每次拍小票不重复，抽完自动重洗
const FORTUNES30=['允许自己慢下来，今天不赶路','好好吃饭，是今天最重要的任务','把手机放远一点，给眼睛和心都放个假','今晚早点睡，明天再慢慢努力','接纳今天的小确幸，哪怕只是一口甜的','你已经做得够好了，不用再证明什么','心里乱的时候，先深呼吸三次','不必把每件事都做到满分','累了就休息，世界不会因此停转','今天也请好好照顾自己','把烦恼搅一搅，慢慢融化掉','允许今天有一点不完美','喝口热的，身体会替你安心','你不需要一直坚强，也可以被抱抱','走到这里，已经很不容易了','把想说的话，先说给自己听','小小的进步，也值得被记住','慢一点，才能尝出甜味','今天也有一颗珍珠在为你长大','不比较，按自己的节奏来','给自己留十分钟，什么都不做','心情不好时，先吃点东西','你已经很努力，记得夸夸自己','允许情绪下雨，也相信会放晴','把今天的好，收进小口袋里','睡前一小时，别再为难自己','有人惦记你，也请惦记自己','把喜欢的事，做慢一点','今天也要好好喝水呀','明天的事，交给明天的你'];
function shuffleFortunes(){const a=Array.from({length:FORTUNES30.length},(_,i)=>i);for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));const t=a[i];a[i]=a[j];a[j]=t;}return a;}
function nextFortune(s){if(!Array.isArray(s.fortuneDeck)||!s.fortuneDeck.length)s.fortuneDeck=shuffleFortunes();const i=s.fortuneDeck.pop();return FORTUNES30[Number.isInteger(i)&&FORTUNES30[i]!=null?i:0];}
// 成熟瞬间的惊喜突变（仅在游戏内 tick 触发；离线结算不突变，避免挂机刷稀有）
let mutations=[];
function matured(s,p){
 const temp=TEMPS[s.temperature]?s.temperature:'room',jar=number(s.luckyJar,0,0,100);
 let type=null;
 if(jar>=100){type=temp==='cold'?'ice':'gold';}
 else{
  if(temp==='cold'&&(p.type==='plain'||p.type==='berry')&&Math.random()<.25)type='ice';
  if(!type&&p.type==='plain'&&Math.random()<(brownWarmOn(s)?.04:.02))type='gold';
 }
 if(type){p.type=type;p.age=GROW_MS;p.mut=type;s.luckyJar=0;discover(s,type);mutations.push({id:p.id,type});}
 else{const charge=((temp==='room'?10:15)+(dutyOn(s)?5:0)+(brownWarmOn(s)?15:0))*luckyJarRate(s);s.luckyJar=Math.min(100,jar+charge);discover(s,p.type);}
}
function takeMutations(){const list=mutations;mutations=[];return list;}
function add(state,type='plain',age=0){if(state.pearls.length>=capacityOf(state)||!TYPES[type])return null;const p={id:state.nextId++,type,age:Math.min(GROW_MS,Math.max(0,age)),mut:null};state.pearls.push(p);if(p.age>=GROW_MS)discover(state,type);return p;}
function discover(s,type){if(!s.discovered.includes(type))s.discovered.push(type);}
function fresh(now){
 mutations=[];
 const s={version:VERSION,gold:150,nextId:1,pearls:[],discovered:[],orders:[],cupCapacity:CAPACITY,unlockedAccessories:[],equippedOutfit:{head:null,neck:null,coaster:null},unlockedCups:['classic'],currentCup:'classic',unlockedStraws:['paper'],currentStraw:'paper',unlockedThemes:['afternoon'],currentTheme:'afternoon',offlineCapHours:8,luckyJarLevel:1,intimacy:Object.fromEntries(Object.keys(TYPES).map(t=>[t,{intimacyLevel:1,intimacyExp:0}])),orderCompletedCount:0,totalOrdersCompleted:0,totalPearlsHarvested:0,shopExp:0,shopLevel:1,onboardingDone:false,isVipOrder:false,refillMs:0,feedCooldown:0,savedAt:now,harvested:0,temperature:'room',currentTeaBase:'classic',unlockedTeaBases:['classic'],luckyJar:0,hot:null,buddy:{type:'plain',nick:TYPES.plain.nick,affinity:0,met:false},photoNo:0,photoDay:'',ordersDone:0,fortuneDeck:shuffleFortunes(),settings:{sound:true,motion:true,ambient:true},journal:[]};
 hotType(s,now);
 s.orders=[makeOrder(1,'single',[{type:'plain',need:2,got:0}],orderBonus(s,'plain',2))];s.nextOrderId=2;
 for(let i=0;i<7;i++)add(s,'plain',GROW_MS);for(let i=0;i<3;i++)add(s);
 return s;}
function tick(s,ms){
 ms=number(ms,0,0,60000);s.feedCooldown=Math.max(0,s.feedCooldown-ms);
 const rate=(TEMPS[s.temperature]||TEMPS.room).growth;
 for(const p of s.pearls){const old=p.age;p.age=Math.min(GROW_MS,p.age+ms*rate);if(old<GROW_MS&&p.age===GROW_MS)matured(s,p);}
 if(s.pearls.length>=capacityOf(s)){s.refillMs=0;return;}
 s.refillMs+=ms;while(s.refillMs>=REFILL_MS&&s.pearls.length<capacityOf(s)){s.refillMs-=REFILL_MS;add(s);}
 if(s.pearls.length>=capacityOf(s))s.refillMs=0;}
function feed(s){if(s.feedCooldown>0)return {ok:false,reason:'糖罐正在补充，稍等一下'};if(s.pearls.length>=capacityOf(s))return {ok:false,reason:'杯子满了，先收获一些珍珠'};const p=add(s);s.feedCooldown=10000;return {ok:true,id:p.id};}
function brown(s){const targets=s.pearls.filter(p=>p.type==='plain'&&p.age>=GROW_MS).slice(0,3);if(!targets.length)return {ok:false,reason:'需要一颗成熟的原味珍珠，不会扣金币'};if(s.gold<20)return {ok:false,reason:'需要20金币，先收获一杯吧'};s.gold-=20;targets.forEach(p=>p.type='brown');discover(s,'brown');return {ok:true,count:targets.length,ids:targets.map(p=>p.id)};}
function merge(s,idA,idB){const pool=s.pearls.filter(p=>p.type==='brown'&&p.age>=GROW_MS),ids=[idA,idB],a=ids.every(Number.isFinite)?pool.filter(p=>ids.includes(p.id)).slice(0,2):pool.slice(0,2);if(a.length<2)return {ok:false,reason:'需要两颗成熟黑糖波霸'};s.pearls=s.pearls.filter(p=>!a.includes(p));const p=add(s,'twin',GROW_MS);return {ok:true,id:p.id,removed:a.map(p=>p.id)};}
function flavor(s,type){const f=FLAVORS[type];if(!f)return {ok:false,reason:'暂时做不了这个口味'};const target=s.pearls.find(p=>p.type==='plain'&&p.age>=GROW_MS);if(!target)return {ok:false,reason:'需要一颗成熟的原味珍珠，不会扣金币'};if(s.gold<f.cost)return {ok:false,reason:'需要'+f.cost+'金币，先收获一杯吧'};s.gold-=f.cost;target.type=type;target.age=0;discover(s,type);return {ok:true,id:target.id,cost:f.cost,type};}
// 魔法贴贴：消耗 2 颗成熟黑糖 + 20 金，直接合体成 1 颗连体双胞胎（手动拎起/搅动贴贴仍然免费）
function magicMerge(s){
 const pool=s.pearls.filter(p=>p.type==='brown'&&p.age>=GROW_MS);
 if(pool.length<2)return {ok:false,reason:'需2颗成熟黑糖'};
 if(s.gold<20)return {ok:false,reason:'需要20金币，先收获一杯吧'};
 s.gold-=20;
 return merge(s,pool[0].id,pool[1].id);
}
/* ---- 订单：普通单自由接取；每完成 4 单，第 5 单必出熟客 2 倍，无倒计时 ---- */
function orderPool(s){const pool=CULTIVABLE.filter(t=>s.discovered.includes(t));return pool.length?pool:['plain'];}
function newOrder(s,now,prev,forceNormal){
 if(now!=null)hotType(s,now);
 const pool=orderPool(s),rares=['ice','gold'].filter(t=>s.discovered.includes(t)),vipPool=[...new Set(pool.concat(rares))];
 const hot=s.hot&&s.hot.type&&pool.includes(s.hot.type)?s.hot.type:null;
 const vipDue=!forceNormal&&(s.orderCompletedCount||0)>0&&(s.orderCompletedCount||0)%5===4;
 const last=prev?comboKey(prev):'';
 let order=null;
 for(let attempt=0;attempt<8&&!order;attempt++){
  const roll=Math.random()*100;
  let kind,items,bonus,voice='';
  if(vipDue){
   kind='vip';const t=vipPool[Math.floor(Math.random()*vipPool.length)];
   items=[{type:t,need:1,got:0}];bonus=priceOf(s,t)*2;voice='老顾客：想要颗'+TYPES[t].nick+'解馋~';
  }else if(roll>=85&&roll<95&&hot){
   kind='hot';items=[{type:hot,need:2,got:0}];bonus=round10(priceOf(s,hot)*2*1.35);
  }else if(roll>=60&&pool.length>=2){
   kind='duo';const a=pool[Math.floor(Math.random()*pool.length)],rest=pool.filter(t=>t!==a),b=rest[Math.floor(Math.random()*rest.length)];
   items=[{type:a,need:1,got:0},{type:b,need:1,got:0}];bonus=round10((priceOf(s,a)+priceOf(s,b))*1.45);
  }else{
   kind='single';const t=pool[Math.floor(Math.random()*pool.length)],need=2+Math.floor(Math.random()*2);
   items=[{type:t,need,got:0}];bonus=round10(priceOf(s,t)*need*1.35);
  }
  const o=makeOrder(s.nextOrderId,kind,items,bonus,voice);
  if(vipDue||comboKey(o)!==last)order=o;
 }
 if(!order){ // 兜底：保证与上一单的目标组合不同
  const t=pool[0],need=last&&last===t+'x2'?3:2;
  order=makeOrder(s.nextOrderId,'single',[{type:t,need,got:0}],round10(priceOf(s,t)*need*1.35));
 }
 s.nextOrderId++;s.isVipOrder=order.kind==='vip';
 return order;
}
function reroll(s,now){const prev=s.orders&&s.orders[0],order=newOrder(s,now,prev,!!prev&&prev.kind==='vip');s.orders=[order];return order;}
function restoreOrders(raw,s){
 const list=[];
 if(Array.isArray(raw))for(const o of raw.slice(0,2)){
  if(!o)continue;
  const items=[];
  if(Array.isArray(o.items)){for(const it of o.items.slice(0,2)){if(!it||!TYPES[it.type])continue;const need=Math.max(1,Math.min(3,Math.floor(number(it.need,1,1,3))));items.push({type:it.type,need,got:Math.max(0,Math.min(need,Math.floor(number(it.got,0,0,need))))});}}
  else if(TYPES[o.type]){const need=Math.max(1,Math.min(3,Math.floor(number(o.need,1,1,3))));items.push({type:o.type,need,got:Math.max(0,Math.min(need,Math.floor(number(o.got,0,0,need))))});}
  if(!items.length)continue;
  const kind=['single','duo','hot','vip'].includes(o.kind)?o.kind:(items.length>1?'duo':'single');
  const bonus=number(o.bonus,orderBonus(s,items[0].type,items[0].need),0);
  const voice=kind==='vip'?(typeof o.voice==='string'&&o.voice?o.voice.slice(0,40):'老顾客：想要颗'+TYPES[items[0].type].nick+'解馋~'):'';
  list.push(makeOrder(Math.floor(number(o.id,list.length+1,1,1e9)),kind,items,bonus,voice));
 }
 if(!list.length)list.push(makeOrder(1,'single',[{type:'plain',need:2,got:0}],orderBonus(s,'plain',2)));
 return list;
}
/* ---- 图鉴四态：未发现 / 线索 / 条件已满足 / 已发现 ---- */
const CLUES={plain:'默认幼体成熟',brown:'原味小粉圆＋黑糖糖浆，一份最多3颗',twin:'两颗成熟黑糖波霸确认合体，或魔法贴贴20金币',berry:'草莓果酱40金币 · 换一颗成熟原味',taro:'香芋泥60金币 · 换一颗成熟原味',cloud:'鲜奶油80金币 · 换一颗成熟原味',ice:'冷藏时让原味或草莓幼体成熟，有概率冰晶突变',gold:'自然补珠或撒糖的幼体成熟时，小概率金光突变；糖罐满100必出'};
const NEEDS={brown:'plain',twin:'brown',berry:'plain',taro:'plain',cloud:'plain'};
// 解锁即明牌：只有已经发现的品种才返回完整白话配方，未发现继续维持 ???
const CLEAR_RECIPES={
 plain:'任意茶底 · 原味幼体静置 15 秒自然成熟',
 brown:'成熟原味 + 加料台投入黑糖糖浆（20 金，一次最多 3 颗）',
 twin:'2 颗成熟黑糖贴近合体，或「魔法贴贴」20 金一键合成',
 berry:'成熟原味 + 草莓果酱 40 金',
 taro:'成熟原味 + 香芋泥 60 金',
 cloud:'成熟原味 + 鲜奶油 80 金',
 ice:'经典牛乳 + 加冰冷藏，原味/草莓幼体成熟有概率冰晶突变；糖罐 100% 冷藏必出',
 gold:'任意茶底幼体成熟有 2% 概率金光突变；黑糖厚乳 + 温热翻倍至 4%；糖罐 100% 常温/温热必出'};
function recipeText(s,type){return s.discovered.includes(type)?(CLEAR_RECIPES[type]||CLUES[type]||'已经认识这位小伙伴'):'???';}
function recipeState(s,type){if(s.discovered.includes(type))return {state:'found',note:'已发现 · '+priceOf(s,type)+'金币'};const need=NEEDS[type];if(need&&!s.discovered.includes(need))return {state:'hidden',note:'等待前面的发现'};const hasPlain=s.pearls.some(p=>p.type==='plain'&&p.age>=GROW_MS),browns=s.pearls.filter(p=>p.type==='brown'&&p.age>=GROW_MS).length;const ready=type==='brown'?hasPlain&&s.gold>=20:type==='twin'?browns>=2&&s.gold>=20:!!FLAVORS[type]&&hasPlain&&s.gold>=FLAVORS[type].cost;return ready?{state:'ready',note:'条件已满足，可以试试'}:{state:'clue',note:CLUES[type]||'还差一点线索'};}
function harvest(s,id){const index=s.pearls.findIndex(p=>p.id===id&&p.age>=GROW_MS);if(index<0)return {ok:false};const p=s.pearls.splice(index,1)[0],value=priceOf(s,p.type);s.gold+=value;s.harvested++;s.totalPearlsHarvested=Math.max(0,Math.floor(number(s.totalPearlsHarvested,0)))+1;
 // 收获事件同时推进订单：单品/双拼按 items 逐项计数，全部达标当场发奖金并换新单
 let bonus=0,tip=0,completed=null;const order=s.orders&&s.orders.find(o=>o.items.some(it=>it.type===p.type&&it.got<it.need));
 if(order){const it=order.items.find(it=>it.type===p.type&&it.got<it.need);it.got++;
  if(order.items.every(it=>it.got>=it.need)){const base=order.bonus,duty=dutyOn(s),matcha=matchaTipOn(s),bond=bondTipRate(s),reputation=shopTipRate(s);
   // 值日 +10%、抹茶 +10%、Lv.4/5 默契 +5%/+8%、小店口碑 +2%~10% 先全部相加，再一次四舍五入取整
   bonus=Math.round(base*(1+(duty?.1:0)+(matcha?.1:0)+bond+reputation));tip=bonus-base;s.gold+=bonus;s.ordersDone=(s.ordersDone||0)+1;s.orderCompletedCount=(s.orderCompletedCount||0)+1;
   const record=recordOrder(s,order.kind);
   completed={kind:order.kind,type:p.type,need:order.need,bonus,tip,base,duty,matcha,bond,reputation,orders:record.orders,shop:record};s.orders=s.orders.filter(o=>o!==order);s.orders.push(newOrder(s,null,order));}}
 return {ok:true,value,type:p.type,bonus,tip,completed};}
/* 桌边伙伴：品种 + 自定义昵称 + 只增不减的亲密度；旧档没有这一段时回到默认奶团 */
function restoreBuddy(raw){
 const type=raw&&TYPES[raw.type]?raw.type:'plain';
 const nick=raw&&typeof raw.nick==='string'?raw.nick.trim().slice(0,10):'';
 return {type,nick:nick||TYPES[type].nick,affinity:number(raw&&raw.affinity,0,0,9999),met:!!(raw&&raw.met)};
}
function restore(raw,now){let x;try{x=JSON.parse(raw);}catch{return null;}if(!x||x.version!==VERSION||!Array.isArray(x.pearls)||!Number.isFinite(x.savedAt))return null;
 const s={version:VERSION,gold:number(x.gold,150),nextId:1,pearls:[],discovered:Array.isArray(x.discovered)?[...new Set(x.discovered.filter(t=>TYPES[t]))]:[],refillMs:number(x.refillMs,0,0,REFILL_MS-1),feedCooldown:number(x.feedCooldown,0,0,10000),savedAt:number(x.savedAt,now,0,Number.MAX_SAFE_INTEGER),harvested:number(x.harvested,0),temperature:TEMPS[x.temperature]?x.temperature:'room',luckyJar:number(x.luckyJar,0,0,100),hot:x.hot&&typeof x.hot.date==='string'&&TYPES[x.hot.type]?{date:x.hot.date,type:x.hot.type}:null,buddy:restoreBuddy(x.buddy),photoNo:Math.floor(number(x.photoNo,0,0,999999)),photoDay:typeof x.photoDay==='string'?x.photoDay.slice(0,10):'',ordersDone:Math.floor(number(x.ordersDone,0,0,1e9)),cupCapacity:[16,18,20].includes(x.cupCapacity)?x.cupCapacity:CAPACITY,orderCompletedCount:Math.floor(number(x.orderCompletedCount,0,0,1e9)),isVipOrder:!!x.isVipOrder,equippedOutfit:{head:null,neck:null,coaster:null},unlockedCups:['classic'],currentCup:'classic',unlockedStraws:['paper'],currentStraw:'paper',unlockedThemes:['afternoon'],currentTheme:'afternoon',offlineCapHours:8,luckyJarLevel:1,intimacy:{},fortuneDeck:Array.isArray(x.fortuneDeck)?x.fortuneDeck.filter(n=>Number.isInteger(n)&&n>=0&&n<FORTUNES30.length).slice(0,FORTUNES30.length):[],settings:{sound:x.settings?.sound!==false,motion:x.settings?.motion!==false,ambient:x.settings?.ambient!==false},journal:[]};
 // V4.4 茶底字段平滑迁移：缺字段只补 classic，不动金币、图鉴、珍珠与亲密度
 s.unlockedTeaBases=Array.isArray(x.unlockedTeaBases)?[...new Set(x.unlockedTeaBases.filter(id=>TEA_BASES[id]))]:['classic'];
 if(!s.unlockedTeaBases.includes('classic'))s.unlockedTeaBases.unshift('classic');
 s.currentTeaBase=TEA_BASES[x.currentTeaBase]&&s.unlockedTeaBases.includes(x.currentTeaBase)?x.currentTeaBase:'classic';
 s.unlockedAccessories=[...new Set((Array.isArray(x.unlockedAccessories)?x.unlockedAccessories:[]).map(id=>LEGACY_ACCESSORY[id]||id).filter(id=>ACCESSORIES[id]))];
 // 旧版脸部圆框眼镜下架：买过就免费置换成「头顶复古墨镜」，不让玩家吃亏
 if(Array.isArray(x.unlockedAccessories)&&x.unlockedAccessories.includes('glasses')&&!s.unlockedAccessories.includes('retroGlasses'))s.unlockedAccessories.push('retroGlasses');
 s.equippedOutfit={head:null,neck:null,coaster:null};
 const legacyEq=LEGACY_ACCESSORY[x.equippedAccessory]||x.equippedAccessory;
 if(ACCESSORIES[legacyEq]){const slot=ACCESSORIES[legacyEq].slot;if(!s.unlockedAccessories.includes(legacyEq))s.unlockedAccessories.push(legacyEq);s.equippedOutfit[slot]=legacyEq;}
 if(x.equippedOutfit&&typeof x.equippedOutfit==='object')for(const slot of OUTFIT_SLOTS){const id=x.equippedOutfit[slot];if(ACCESSORIES[id]&&ACCESSORIES[id].slot===slot)s.equippedOutfit[slot]=id;}
 // 亲密度：老档没有这段时只补默认 Lv.1，已有的等级与经验原样保留
 const rawIntimacy=x.intimacy&&typeof x.intimacy==='object'?x.intimacy:{};
 for(const t of Object.keys(TYPES)){const raw=rawIntimacy[t]||{};const lv=raw.intimacyLevel!=null?raw.intimacyLevel:raw.level,ex=raw.intimacyExp!=null?raw.intimacyExp:raw.exp;
  s.intimacy[t]={intimacyLevel:Math.max(1,Math.min(INTIMACY_MAX,Math.floor(number(lv,1,1,INTIMACY_MAX)))),intimacyExp:Math.max(0,Math.floor(number(ex,0,0,99999)))};}
 // 装潢与设施：旧档只补默认款与 8h/Lv.1，已购买的解锁与当前选择原样保留
 for(const cfg of Object.values(DECOR)){
  const list=Array.isArray(x[cfg.unlocked])?[...new Set(x[cfg.unlocked].filter(id=>cfg.table[id]))]:[];
  if(!list.includes(cfg.fallback))list.unshift(cfg.fallback);
  s[cfg.unlocked]=list;
  s[cfg.current]=cfg.table[x[cfg.current]]&&list.includes(x[cfg.current])?x[cfg.current]:cfg.fallback;
 }
 s.offlineCapHours=[8,12,16].includes(x.offlineCapHours)?x.offlineCapHours:8;
 s.luckyJarLevel=[1,2,3].includes(x.luckyJarLevel)?x.luckyJarLevel:1;
 // P2-C3 小店口碑迁移：旧档缺字段时平滑补默认值；老档已有 orderCompletedCount 则沿用为初始累计单数
 const legacyOrders=Math.floor(number(x.orderCompletedCount,0,0,1e9));
 s.totalOrdersCompleted=Number.isFinite(x.totalOrdersCompleted)?Math.max(0,Math.floor(number(x.totalOrdersCompleted,0,0,1e9))):legacyOrders;
 s.totalPearlsHarvested=Math.max(0,Math.floor(number(x.totalPearlsHarvested,0,0,1e9)));
 s.shopExp=Math.max(0,Math.floor(number(x.shopExp,0,0,1e9)));
 s.shopLevel=Math.max(shopLevelForExp(s.shopExp),Math.floor(number(x.shopLevel,1,1,SHOP_MAX)));
 // 首次轻引导：只有全新存档会看到；旧存档若已有金币或出单记录则视为已完成，不打扰老玩家
 s.onboardingDone=typeof x.onboardingDone==='boolean'?x.onboardingDone:(number(x.gold,0)>0||s.totalOrdersCompleted>0);
 for(const p of x.pearls.slice(0,capacityOf(s))){if(p&&TYPES[p.type]){const q=add(s,p.type,number(p.age,0,0,GROW_MS));if(q&&(p.mut==='ice'||p.mut==='gold'))q.mut=p.mut;}}
 hotType(s,now);
 s.orders=restoreOrders(x.orders,s);s.nextOrderId=number(x.nextOrderId,10,2,1e9);s.isVipOrder=s.orders.some(o=>o.kind==='vip');
 return s;}
function offline(s,now){const elapsed=Math.min(offlineCapMs(s),Math.max(0,now-s.savedAt));const rate=(TEMPS[s.temperature]||TEMPS.room).growth;for(const p of s.pearls){p.age=Math.min(GROW_MS,p.age+elapsed*rate);if(p.age>=GROW_MS)discover(s,p.type);}s.feedCooldown=Math.max(0,s.feedCooldown-elapsed);const total=s.refillMs+elapsed,n=Math.floor(total/REFILL_MS),count=Math.min(n,capacityOf(s)-s.pearls.length),coins=(n-count)*5;for(let i=0;i<count;i++)add(s,'plain',GROW_MS);s.refillMs=total%REFILL_MS;s.gold+=coins;s.savedAt=now;return {elapsed,count,coins};}
function save(s,now){s.savedAt=now;return JSON.stringify(s);}
return {VERSION,CAPACITY,CUP_UPGRADES,GROW_MS,REFILL_MS,TYPES,FLAVORS,TEMPS,TEMP_ORDER,TEA_BASES,ACCESSORIES,OUTFIT_SLOTS,INTIMACY_STEPS,INTIMACY_MAX,INTIMACY_TITLES,DESSERTS,DIARY,CUP_SKINS,STRAW_SKINS,WINDOW_THEMES,DECOR,OFFLINE_UPGRADES,LUCKY_JAR_UPGRADES,SHOP_LEVELS,SHOP_MAX,fresh,tick,feed,brown,merge,flavor,magicMerge,harvest,restore,offline,save,newOrder,reroll,recipeState,recipeText,hotType,priceOf,orderBonus,takeMutations,cycleKey,nextFortune,dutyOn,teaBaseIs,selectTeaBase,brownWarmOn,matchaTipOn,capacityOf,upgradeCup,selectOutfit,outfitOf,intimacyOf,intimacyNeed,intimacyLevel,intimacyAdd,feedDessert,diaryOf,intimacyTitle,bondTipRate,selectDecor,upgradeOffline,luckyJarRate,upgradeLuckyJar,offlineCapMs,shopLevelForExp,shopLevelOf,shopTitleOf,shopTipRate,shopInfo,addShopExp,recordOrder};
});