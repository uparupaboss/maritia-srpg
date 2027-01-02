/* ============================================================
   chapter3.js — 第三章「追跡隊の帰還」
   正: prototypes/第三章プロット確定版.md（段階1）、
       第三章地形設計_要点.md＋第三章10戦場の地形設計.html（段階2）、
       第三章会話台本.md（段階3、台詞データは chapter3-talk.js）。
   本筋①②⑤⑧⑨⑩、寄り道③④⑥⑦から最大3か所。
   戦略ターン上限9、出撃5隊→⑤合流後6隊。
   クラヴィスは第二章終了時LEGITIMACY60以上で参戦、未満で不在。
   新ギミック: 範囲攻撃（クラス能力枠・予告円固定）、飛翔船砲撃、
   追撃隊の戦略マップ表示、交渉（中立の敗残兵）。
   読み込み順: … chapter2-skits → chapter3-talk → chapter3 → main
   ============================================================ */
"use strict";

/* ---------- 地形テンプレート（設計座標390×700、矩形は [kind,x,y,w,h]） ---------- */
function ch3Terrain(rects, labels) {
  TEMPLATES["ch3_" + ch3Terrain.n] = function () {
    return {
      labels: labels || [],
      terrain: rects.map(function (r) {
        return [r[0], rectPoly(r[1], r[2], r[3], r[4])];
      })
    };
  };
  return "ch3_" + ch3Terrain.n++;
}
ch3Terrain.n = 1;

var CH3_HOME_ALLY = [110, 612, 170, 60];
var CH3_HOME_ENEMY = [110, 28, 170, 60];
function ch3Bases(allyName, enemyName, allyRect, enemyRect) {
  var a = allyRect || CH3_HOME_ALLY, e = enemyRect || CH3_HOME_ENEMY;
  return [
    [allyName, "town", 0, a[0], a[1], a[2], a[3]],
    [enemyName, "town", 1, e[0], e[1], e[2], e[3]]
  ];
}
function ch3StoryStr(lines) {
  return lines.map(function (l) {
    return l.narr != null ? l.narr :
      l.name + "@" + (l.expr || "normal") + "「" + l.text + "」";
  }).join("<br>");
}

/* 戦略マップ上の位置（mx,my＝夕暮れマップ絵に対する%）は、
   2027-01-02にユーザーが番号円で指定した配置そのまま
   （0だけ、円の中心が地図下端でノードが枠に切れるため少し上げた）。
   本筋は南西の王城前0から北東の里の出口10へ抜け、寄り道
   ③④は中央〜南東、⑥⑦は北西に離れて置く。labelDxは
   名前プレートの横ずらし（隣のノードと重ねないため）。
   寄り道のノード・道・ラベルはキー戦場（③④は②下町の避難路、
   ⑥⑦は⑤霧の渡し）をクリアするまで表示しない
   （ch3DetourVisible。表示判定は render.js の stratNodeVisible）。
   空いた分、本筋の地名ラベルは全体表示でも常時出す。 */
var NODES_CH3_LIST = [
  { id:0, name:"王城前・避難列", icon:"castle", iconIdx:0, x:71, y:570, mx:18.2, my:89.0, labelSide:"above", labelDx:-30,
    chapter:3, tier:3, enemyCount:0, rewardFood:0, rewardMen:0,
    incomeFood:0, incomeMen:0,
    trait:"焼け落ちた王都。王は担架の上、列は南へ" },
  { id:1, name:"崩れた城門", icon:"gate", iconIdx:3, x:102, y:482, mx:26.1, my:75.3, labelSide:"above", labelDx:-18, chapter:3,
    tier:3, deployMax:5, winType:"evacuate", enemyCount:4,
    rewardFood:40, rewardMen:20, incomeFood:6, incomeMen:2, par:7,
    capFood:320, capMen:150, enemyFood:520, enemyMen:90,
    objectiveShort:"避難列3列と担架隊、うち3列を南の出口へ",
    trait:"城壁の狭路90と広路190。飛翔船砲撃の予告円が出る",
    template: ch3Terrain([
      ["rock",0,300,20,80],["rock",110,300,70,80],["rock",370,300,20,80],
      ["forest",20,470,90,80],["forest",280,470,90,80],
      ["road",140,60,110,60]
    ], [["城壁",90,345],["広場",195,92],["庭園",65,512],["庭園",325,512]]),
    bases: ch3Bases("南の出口","城門の向こう",[95,612,200,60],[110,28,170,60]),
    allySlots:[[65,430],[150,450],[240,450],[325,430],[195,520]],
    enemies:[
      ["騎",45,150,{lv:9,hp:190}],["騎",345,150,{lv:9,hp:190}],
      ["弓",90,240,{lv:8,hp:150}],["歩",300,240,{lv:8,hp:180}]
    ],
    gim:{ columns:[
      {kind:"evac",name:"避難列",x:160,y:170},{kind:"evac",name:"避難列",x:195,y:170},
      {kind:"evac",name:"避難列",x:230,y:170},
      {kind:"stretcher",name:"担架隊",x:195,y:225}],
      goalRect:[95,596,200,76], bombardTurns:[2,5],
      reinf:[{turn:3,kind:"騎",x:45,y:60,lv:9,hp:180},
             {turn:3,kind:"騎",x:345,y:60,lv:9,hp:180}] },
    winText:"担架隊を含む3列が南の出口へ到達",
    loseText:"担架隊壊滅／避難列2列壊滅／味方の物資切れ",
    guide:["飛翔船砲撃と列の護送",
      "列は南へ進む。城壁の狭路（90）は1隊、広路（190）は2隊で封鎖できる。赤い予告円は飛翔船砲撃——次の敵フェイズ開始時に着弾する。中断できないので円から出ること。"] },
  { id:2, name:"下町の避難路", icon:"town", iconIdx:6, x:135, y:383, mx:34.7, my:59.8, labelSide:"above", labelDx:-10, chapter:3,
    tier:3, deployMax:5, winType:"evacuate", enemyCount:5,
    rewardFood:50, rewardMen:25, incomeFood:8, incomeMen:3, par:8,
    capFood:320, capMen:150, enemyFood:560, enemyMen:100,
    objectiveShort:"避難列3列のうち2列を北の街道口へ",
    trait:"大通り190と路地90×2。3ターン目に布告が貼られる",
    template: ch3Terrain([
      ["house",0,150,95,110],["house",295,150,95,110],
      ["house",0,330,95,110],["house",295,330,95,110],
      ["house",0,510,60,80],["house",330,510,60,80],
      /* 森は大通りの真ん中を塞がない大きさに（以前は90×70で両脇が
         55pxしかなく、列が西の隙間に詰まって止まっていた） */
      ["forest",160,350,70,50]
    ], [["大通り",195,300],["路地",112,205],["路地",278,205]]),
    bases: ch3Bases("下町の南","街道口",[110,612,170,60],[110,28,170,64]),
    allySlots:[[80,620],[150,640],[240,640],[310,620],[195,560]],
    /* 敵の弓は列の初手移動先を初ターンから撃てない位置（y215）に置く。
       以前はy280で、列が1歩進んだだけで射程に入り、護衛が前に出る前に
       集中射撃で列が落ちていた（2027-01-02実機）。兵数も護衛戦として
       殲滅必須にならない水準に下げた */
    enemies:[
      ["歩",60,90,{lv:9,hp:170}],["歩",330,90,{lv:9,hp:170}],
      ["弓",120,215,{lv:9,hp:130}],["弓",270,215,{lv:9,hp:130}],
      ["騎",195,120,{lv:10,hp:190}]
    ],
    gim:{ columns:[
      {kind:"evac",name:"避難列",x:140,y:600,hp:110,def:5,mv:78},
      {kind:"evac",name:"避難列",x:195,y:620,hp:110,def:5,mv:78},
      {kind:"evac",name:"避難列",x:250,y:600,hp:110,def:5,mv:78}],
      goalRect:[110,28,170,64], proclaimTurn:3,
      reinf:[{turn:4,kind:"歩",x:60,y:640,lv:9,hp:160},
             {turn:4,kind:"歩",x:330,y:640,lv:9,hp:160}] },
    winText:"避難列2列が街道口へ到達",
    loseText:"避難列2列壊滅／味方の物資切れ",
    guide:["避難列の護衛",
      "列は北の街道口へ進む。護衛隊が列の近く（半径95以内）にいると、列の防御が上がり、敵も護衛隊を優先して狙う。大通りは2隊、路地は1隊で塞げる。増援は南の路地から来る——背後にも目を配ること。"] },
  { id:3, name:"焼け跡の穀倉", icon:"field", iconIdx:6, x:192, y:305, mx:49.2, my:47.7, labelSide:"below", chapter:3,
    tier:3, deployMax:5, winType:"granary", enemyCount:4, detour:true,
    rewardFood:0, rewardMen:0, incomeFood:4, incomeMen:2, par:7,
    capFood:320, capMen:150, enemyFood:520, enemyMen:90,
    objectiveShort:"穀倉を制圧し、住民列1列を南の安全地帯へ",
    trait:"寄り道。火が畑を渡る。戦後の分け方で正統性が変わる",
    template: ch3Terrain([
      ["wheat",20,150,110,140],["wheat",260,150,110,140],
      ["wheat",20,380,110,110],["wheat",260,380,110,110],
      ["water",180,150,30,340],["forest",150,520,90,70]
    ], [["麦畑",75,222],["麦畑",315,222],["用水路",195,320],["穀倉",195,60]]),
    bases: ch3Bases("南の安全地帯","穀倉",[110,612,170,60],[135,24,120,72]),
    allySlots:[[70,620],[140,645],[195,600],[260,645],[320,620]],
    enemies:[
      ["弓",70,100,{lv:9,hp:150,fireArcher:true,name:"火矢兵"}],
      ["弓",320,100,{lv:9,hp:150,fireArcher:true,name:"火矢兵"}],
      ["歩",195,220,{lv:9,hp:190}],["騎",320,330,{lv:9,hp:190}]
    ],
    gim:{ columns:[
      {kind:"resident",name:"住民列",x:90,y:330},
      {kind:"resident",name:"住民列",x:300,y:330}],
      goalRect:[40,600,310,72],
      wheatRects:[[260,150,110,140],[260,380,110,110],
                  [20,150,110,140],[20,380,110,110]],
      granaryRect:[135,24,120,72] },
    winText:"穀倉制圧＋住民列1列が安全地帯へ",
    loseText:"穀倉炎上／住民列全滅／味方の物資切れ",
    guide:["穀倉と延焼",
      "東上の麦畑が燃え始め、火は予告の順に隣へ渡る。火矢兵を倒すと延焼が1ターン止まる。穀倉の両隣が燃えると穀倉も燃える。"] },
  { id:4, name:"橋下の避難民", icon:"bridge", iconIdx:2, x:241, y:452, mx:61.7, my:70.6, labelSide:"below", chapter:3,
    tier:3, deployMax:5, winType:"evacuate", enemyCount:4, detour:true,
    rewardFood:30, rewardMen:0, incomeFood:4, incomeMen:3, par:7,
    capFood:320, capMen:150, enemyFood:520, enemyMen:90,
    objectiveShort:"避難民3列のうち2列を対岸の街道へ",
    trait:"寄り道。橋90と浅瀬。弓櫓が対岸を守る",
    template: ch3Terrain([
      ["water",0,300,390,90],["bridge",150,292,90,106],
      ["ford",0,300,110,90],["ford",280,300,110,90],
      ["tower",300,430,70,55],["forest",20,150,90,80]
    ], [["橋",195,345],["浅瀬",55,345],["浅瀬",335,345],["弓櫓",335,458]]),
    bases: ch3Bases("橋下","対岸の街道",[110,612,170,60],[110,28,170,64]),
    allySlots:[[70,600],[140,630],[195,580],[260,630],[320,600]],
    enemies:[
      ["歩",60,220,{lv:9,hp:190}],["歩",195,200,{lv:9,hp:190}],
      ["弓",330,220,{lv:9,hp:150}],["騎",120,110,{lv:9,hp:190}]
    ],
    gim:{ columns:[
      {kind:"evac",name:"避難民",x:160,y:470},{kind:"evac",name:"避難民",x:195,y:490},
      {kind:"evac",name:"避難民",x:230,y:470}],
      goalRect:[110,28,170,64],
      reinf:[{turn:3,kind:"騎",x:195,y:60,lv:9,hp:190}] },
    winText:"避難民2列が対岸の街道へ到達",
    loseText:"避難民2列壊滅／味方の物資切れ",
    guide:["橋と避難民",
      "橋は1隊で塞げる。浅瀬は遅いが渡れる。弓櫓に乗れば射程175で対岸を撃てる。渡り切った民は志願兵になる。"] },
  { id:5, name:"霧の渡し", icon:"ford", iconIdx:2, x:278, y:322, mx:71.4, my:50.3, labelSide:"below", labelDx:14, chapter:3,
    tier:3, deployMax:5, winType:"rendezvous", enemyCount:4,
    rewardFood:40, rewardMen:25, incomeFood:6, incomeMen:3, par:8,
    capFood:340, capMen:160, enemyFood:560, enemyMen:100,
    objectiveShort:"セオと追跡隊を南岸の合流地点へ",
    trait:"渡し190と飛び石。霧。敵魔道士の予告円が初めて出る",
    template: ch3Terrain([
      ["water",0,300,390,90],["ford",100,300,190,90],
      ["stones",320,292,60,106],
      ["forest",20,150,100,90],["forest",270,470,100,80],
      ["rock",0,430,70,70]
    ], [["渡し",195,345],["飛び石",350,345]]),
    bases: ch3Bases("南岸・合流地点","北岸",[95,612,200,60],[110,28,170,60]),
    allySlots:[[80,600],[150,630],[240,630],[310,600],[195,540]],
    enemies:[
      ["歩",70,210,{lv:10,hp:200}],["歩",320,210,{lv:10,hp:200}],
      ["弓",195,130,{lv:10,hp:160}],
      ["術",280,120,{lv:10,hp:170,mage:true,name:"アルシオン魔道士"}]
    ],
    gim:{ columns:[
      {kind:"pursuit",name:"追跡隊",x:160,y:180,rosterSlot:0},
      {kind:"theo",name:"セオ隊",x:195,y:160},
      {kind:"pursuit",name:"追跡隊",x:230,y:180,rosterSlot:1}],
      goalRect:[95,596,200,76], fog:true, mageScriptTurn:2,
      reinf:[{turn:4,kind:"騎",x:350,y:180,lv:9,hp:80}] },
    winText:"セオと追跡隊が南岸の合流地点へ到達",
    loseText:"セオ隊壊滅／追跡隊全滅／味方の物資切れ",
    guide:["霧と範囲攻撃",
      "霧で敵は味方の近くしか見えない。敵魔道士の予告円は次の敵フェイズ開始時に着弾する。飛び石は小さい部隊だけが渡れる。セオが南岸へ着けば範囲攻撃が解禁される。"] },
  { id:6, name:"敗残兵の砦", icon:"fort", iconIdx:3, x:148, y:128, mx:38.0, my:20.0, labelSide:"above", chapter:3,
    tier:3, deployMax:6, winType:"negotiate", enemyCount:3, detour:true,
    rewardFood:0, rewardMen:0, incomeFood:4, incomeMen:2, par:7,
    capFood:340, capMen:160, enemyFood:520, enemyMen:80,
    objectiveShort:"敗残兵と交渉するか、砦を制圧する",
    trait:"寄り道。敗残兵は中立。交渉か制圧かで正統性が変わる",
    template: ch3Terrain([
      ["rock",0,180,120,90],["rock",270,180,120,90],
      ["rock",0,420,80,80],["rock",310,420,80,80],
      ["forest",40,300,90,70],["forest",260,300,90,70]
    ], [["砦",195,60],["門",195,225],["交渉地点",195,300]]),
    bases: ch3Bases("砦の南","敗残兵の砦",[110,612,170,60],[135,24,120,72]),
    allySlots:[[70,620],[140,645],[195,600],[260,645],[320,620],[195,540]],
    enemies:[
      ["歩",140,120,{lv:9,hp:140,neutral:true,name:"敗残兵"}],
      ["歩",250,120,{lv:9,hp:140,neutral:true,name:"敗残兵"}],
      ["弓",195,90,{lv:9,hp:110,neutral:true,name:"敗残兵"}]
    ],
    gim:{ negotiateRect:[160,270,70,60], fortRect:[135,24,120,72] },
    winText:"交渉成立／砦制圧",
    loseText:"アレン隊壊滅／味方の物資切れ",
    guide:["敗残兵との交渉",
      "敗残兵は中立で、攻撃するか門の北へ入るまで襲ってこない。交渉地点にアレンかクラヴィスが入って「交渉する」。制圧は物資が増えるが正統性が下がり、情報も得られない。"] },
  { id:7, name:"水守りの祠", icon:"shrine", iconIdx:4, x:73, y:181, mx:18.7, my:28.3, labelSide:"above", chapter:3,
    tier:3, deployMax:6, winType:"defend", enemyCount:4, detour:true,
    rewardFood:60, rewardMen:20, incomeFood:4, incomeMen:2, par:7,
    capFood:340, capMen:160, enemyFood:540, enemyMen:90,
    objectiveShort:"祠を6ターン守る",
    trait:"寄り道。水路と小橋90。田畑を焼くと正統性が下がる",
    template: ch3Terrain([
      ["water",170,120,50,420],["bridge",150,300,90,60],
      ["forest",20,180,110,90],["forest",260,180,110,90],
      ["field",20,430,110,90],["field",260,430,110,90]
    ], [["祠",195,60],["小橋",195,330],["田畑",75,475],["田畑",315,475]]),
    bases: ch3Bases("祠の南","祠",[110,612,170,60],[140,28,110,64]),
    allySlots:[[70,620],[130,645],[195,600],[260,645],[320,620],[195,540]],
    enemies:[
      ["騎",50,300,{lv:10,hp:200}],["騎",340,300,{lv:10,hp:200}],
      ["歩",90,120,{lv:9,hp:190}],["歩",300,120,{lv:9,hp:190}]
    ],
    gim:{ shrineRect:[140,28,110,64], shrineHp:120, defendTurns:6,
      fieldRects:[[20,430,110,90],[260,430,110,90]],
      reinf:[{turn:3,kind:"騎",x:350,y:420,lv:10,hp:190}] },
    winText:"祠を6ターン守り切る／敵全滅",
    loseText:"祠破壊／味方の物資切れ",
    guide:["祠の防衛",
      "敵が祠に隣接すると毎ターン耐久が減る。小橋は1隊で塞げる。範囲攻撃で田畑を焼くと正統性が下がる。"] },
  { id:8, name:"峡谷の封鎖線", icon:"pass", iconIdx:3, x:245, y:162, mx:62.7, my:25.3, labelSide:"below", chapter:3,
    tier:3, deployMax:6, winType:"evacuate", enemyCount:4,
    rewardFood:40, rewardMen:25, incomeFood:6, incomeMen:3, par:9,
    capFood:360, capMen:170, enemyFood:600, enemyMen:110,
    objectiveShort:"担架隊を含む2列を北の出口へ",
    trait:"広路190と脇道90。敵魔道士の予告円で封鎖を崩しに来る",
    template: ch3Terrain([
      ["rock",0,260,50,180],["rock",340,260,50,180],
      ["rock",240,260,10,180],
      ["forest",60,520,90,70],["forest",240,520,90,70]
    ], [["広路",145,350],["脇道",295,350]]),
    bases: ch3Bases("峡谷の南","北の出口",[110,612,170,60],[110,28,170,64]),
    allySlots:[[80,600],[150,630],[240,630],[310,600],[120,520],[270,520]],
    enemies:[
      ["騎",100,180,{lv:10,hp:210}],["歩",195,150,{lv:10,hp:210}],
      ["騎",290,180,{lv:10,hp:210}],
      ["術",195,80,{lv:10,hp:170,mage:true,name:"帝国魔道士"}]
    ],
    gim:{ columns:[
      {kind:"evac",name:"避難列",x:140,y:560},
      {kind:"stretcher",name:"担架隊",x:195,y:580},
      {kind:"evac",name:"避難列",x:250,y:560}],
      goalRect:[110,28,170,64], pursuitReinf:true },
    winText:"担架隊を含む2列が北の出口へ到達",
    loseText:"担架隊壊滅／避難列2列壊滅／味方の物資切れ",
    guide:["峡谷の封鎖",
      "広路は2隊、脇道は1隊で封鎖。予告円が出たら封鎖を交代する。追撃の増援は南から来る——寄り道が多いほど早い。"] },
  { id:9, name:"水守りの里", icon:"village", iconIdx:6, x:276, y:80, mx:70.7, my:12.5, labelSide:"below", labelDx:6, chapter:3,
    tier:3, deployMax:6, winType:"defend", enemyCount:5,
    rewardFood:50, rewardMen:30, incomeFood:6, incomeMen:3, par:9,
    capFood:360, capMen:170, enemyFood:620, enemyMen:120,
    objectiveShort:"日暮れ（8ターン）まで里と母娘を守る",
    trait:"家4軒と水路。水門レバーで南の田畑を沈められる",
    template: ch3Terrain([
      ["house",30,150,90,80],["house",270,150,90,80],
      ["house",30,330,90,80],["house",270,330,90,80],
      ["water",0,470,390,45],["bridge",150,462,90,60],
      ["field",30,540,110,80],["field",250,540,110,80]
    ], [["里の中心",195,235],["橋",195,492],["田畑",85,580],["田畑",305,580]]),
    bases: ch3Bases("里の南","里の北",[110,612,170,60],[110,28,170,60]),
    allySlots:[[80,620],[140,645],[195,600],[260,645],[320,620],[195,540]],
    enemies:[
      ["歩",60,90,{lv:10,hp:210}],["歩",330,90,{lv:10,hp:210}],
      ["弓",120,260,{lv:10,hp:160}],["騎",270,260,{lv:11,hp:220}],
      ["術",195,110,{lv:11,hp:180,mage:true,name:"帝国魔道士"}]
    ],
    gim:{ columns:[
      {kind:"villagers",name:"里の民",x:160,y:300,stationary:true},
      {kind:"mother",name:"母娘",x:195,y:280,stationary:true},
      {kind:"villagers",name:"里の民",x:230,y:300,stationary:true}],
      houses:[[30,150,90,80],[270,150,90,80],[30,330,90,80],[270,330,90,80]],
      defendTurns:8, sluiceRect:[40,425,40,40],
      fieldRects:[[30,540,110,80],[250,540,110,80]],
      reinf:[{turn:4,kind:"騎",x:195,y:650,lv:10,hp:200,sluiceStops:true}] },
    winText:"8ターン終了時に里の中心と母娘が無事／敵全滅",
    loseText:"母娘壊滅／家3軒破壊／味方の物資切れ",
    guide:["里と母娘",
      "敵は家と母娘を狙う。西の水門レバーで南の田畑を沈めると南の増援は止まるが、正統性が下がる。範囲攻撃で田畑を焼いても下がる。"] },
  { id:10, name:"里の出口", icon:"road", iconIdx:2, x:331, y:78, mx:84.9, my:12.2, labelSide:"below", labelDx:18, chapter:3,
    tier:3, deployMax:6, winType:"bridgeDrop", enemyCount:5, final:true,
    rewardFood:60, rewardMen:30, incomeFood:0, incomeMen:0, par:9,
    capFood:360, capMen:170, enemyFood:620, enemyMen:120,
    objectiveShort:"3列を街道へ通し、橋を落とす",
    trait:"橋90。列が渡り切るまで橋は落とせない",
    template: ch3Terrain([
      ["water",0,220,390,80],["bridge",150,212,90,96],
      ["rock",0,420,90,80],["rock",300,420,90,80],
      ["forest",40,540,90,70],["forest",260,540,90,70]
    ], [["橋",195,260],["エストリア街道",195,60]]),
    bases: ch3Bases("里側","エストリア街道",[110,612,170,60],[110,28,170,64]),
    allySlots:[[80,600],[140,630],[195,580],[260,630],[320,600],[195,500]],
    enemies:[
      ["騎",70,420,{lv:11,hp:220}],["騎",320,420,{lv:11,hp:220}],
      ["歩",195,470,{lv:11,hp:220}],
      ["弓",120,150,{lv:11,hp:170}],
      ["術",280,150,{lv:11,hp:180,mage:true,name:"帝国魔道士"}]
    ],
    gim:{ columns:[
      {kind:"mother",name:"母娘",x:160,y:560},
      {kind:"villagers",name:"里の民",x:195,y:580},
      {kind:"stretcher",name:"担架隊",x:230,y:560}],
      goalRect:[110,28,170,64], bridgeRect:[150,212,90,96],
      dropRect:[160,310,70,50], pursuitReinf10:true },
    winText:"3列すべて街道へ到達し、橋を落とす",
    loseText:"いずれかの列壊滅／味方の物資切れ",
    guide:["橋を落とす",
      "列は橋を渡って街道へ。橋は1隊で塞げる。全列が渡り切ったら、橋の南の地点で「橋を落とす」。追撃の増援は南から——寄り道が多いほど早い。"] }
];
NODES_CH3_LIST.forEach(function (n) {
  if (n.id >= 1) n.story = ch3StoryStr(CH3_TALK["n" + n.id + "_pre"]);
});
NODES_CH3 = NODES_CH3_LIST;
EDGES_CH3 = [[0,1],[1,2],[2,3],[2,4],[2,5],[3,5],[4,5],
             [5,6],[5,7],[5,8],[6,8],[7,8],[8,9],[9,10]];

/* ---------- 章の開始 ---------- */
function ch3ClavisIndex() {
  return ALLY_ROSTER.findIndex(function (r) { return r.recruit === "clavis"; });
}
function ch3EnsureState() {
  if (!campaign.ch2 || !campaign.ch2.pursuit)
    campaign.ch2 = { pursuit:[4,5,6], storySeen:{}, flags:{} };
  if (!campaign.ch3)
    campaign.ch3 = { clavis:false, theoJoined:false, areaUnlocked:false,
      detours:[], choices:{}, sluiceUsed:false, shrinePassed:false,
      storySeen:{} };
  return campaign.ch3;
}
function ch3ApplyClavis() {
  var st = ch3EnsureState();
  var ci = ch3ClavisIndex();
  campaign.recruited.clavis = !!st.clavis;
  if (st.clavis) {
    campaign.rosterLv[ci] = Math.max(9, campaign.rosterLv[ci] || 1);
    campaign.rosterHp[ci] = rosterMax(ci);
    if (campaign.deployed.indexOf(ci) < 0 &&
        campaign.deployed.length < deployCap())
      campaign.deployed.push(ci);
  } else {
    campaign.deployed = campaign.deployed.filter(function (i) { return i !== ci; });
  }
}
function startChapter3(opts) {
  opts = opts || {};
  var st = ch3EnsureState();
  campaign.chapter = 3;
  setChapter(3);
  campaign.turn = 1;
  campaign.limit = 9;
  campaign.owned = { 0:true };
  campaign.current = 0;
  campaign.selected = 1;
  campaign.intel = { 0:true, 1:true };
  campaign.scouts = {};
  campaign.over = null;
  campaign.unlocked.intent = true;
  campaign.unlocked.reinforce = true;
  if (!opts.keepResources) {
    healRoster(0.5);
    campaign.food += 60;
    campaign.men = Math.min(420, campaign.men + 30);
  }
  st.clavis = campaign.legitimacy >= 60;
  st.theoJoined = false;
  st.areaUnlocked = false;
  st.detours = [];
  st.choices = {};
  st.sluiceUsed = false;
  st.shrinePassed = false;
  st.storySeen = {};
  campaign.deployed = campaign.deployed.filter(function (i) {
    return !inPursuit(i);
  });
  ch3ApplyClavis();
  campaignMsg = st.clavis ?
    "第三章「追跡隊の帰還」。クラヴィス将軍が参戦した。列を連れて南へ。" :
    "第三章「追跡隊の帰還」。列を連れて南へ逃げる。";
  /* 第一章→第二章と同じ場面転換: 前章の曲を切って無音を挟む */
  if (opts.debug) bgmClearResultHold(); else bgmChapterTransition();
  cancelMarch(); legitPulsePending = 0;
  document.getElementById("campaignEnd").hidden = true;
  document.getElementById("endOverlay").hidden = true;
  document.getElementById("formationOverlay").hidden = true;
  showStrategy();
  saveGame();
  if (!opts.debug && !window.__FAST) {
    openTalk(CH3_TALK.opening, "assets/field-castle.webp",
      "第三章「追跡隊の帰還」　担架の順番");
  }
}
/* 寄り道の出現: キー戦場クリアでノード・道・ラベルが現れる。
   ③④は②、⑥⑦は⑤がキー。制圧済み（デバッグ含む）は常時表示 */
function ch3DetourVisible(node) {
  if (!node || node.chapter !== 3 || !node.detour) return true;
  if (campaign.owned[node.id]) return true;
  /* 出現演出の再生開始までは隠したまま（行軍中に先に見せない） */
  if (typeof ch3RoadRevealWaiting === "function" &&
      ch3RoadRevealWaiting(node)) return false;
  return node.id <= 4 ? !!campaign.owned[2] : !!campaign.owned[5];
}
/* 寄り道は最大3か所。本筋を進めたら前の寄り道へは戻れない */
function ch3CanAttack(node) {
  var st = campaign.ch3;
  if (!st) return true;
  if (node.detour) {
    if (st.detours.length >= 3) return false;
    if (node.id <= 4 && campaign.owned[5]) return false;
    if (node.id >= 6 && campaign.owned[8]) return false;
  }
  return true;
}

/* ---------- 会話の組み立て ---------- */
function ch3ClavisIn() { return !!(campaign.ch3 && campaign.ch3.clavis); }
function ch3PreTalk(node) {
  var T = CH3_TALK, id = node.id;
  var lines = T["n" + id + "_pre"].slice();
  if (id === 9 && campaign.ch3 && campaign.ch3.shrinePassed) {
    var at = lines.findIndex(function (l) {
      return l.text && l.text.indexOf("それが条件です") >= 0;
    });
    if (at >= 0) lines.splice.apply(lines, [at + 1, 0].concat(T.n9_shrine));
  }
  /* ②のクラヴィス分岐は戦前ではなく3ターン目の布告イベントの
     続き（台本の「戦中イベント：布告」の分岐差分）。戦前に付けると
     冒頭と中盤で同じ会話が2回起きるため、②だけ戦前から外す */
  if (id !== 2) {
    var cl = T["n" + id + "_clavis"], no = T["n" + id + "_noClavis"];
    if (ch3ClavisIn() && cl) lines = lines.concat(cl);
    else if (!ch3ClavisIn() && no) lines = lines.concat(no);
  }
  return lines;
}
function ch3SkitOk(id) {
  var req = CH3_SKIT_REQ[String(id)] || [];
  return req.every(function (name) {
    var i = ALLY_ROSTER.findIndex(function (r) { return r.name === name; });
    if (i < 0 || inPursuit(i)) return false;
    var rec = ALLY_ROSTER[i].recruit;
    if (rec && !(campaign.recruited && campaign.recruited[rec])) return false;
    return true;
  });
}
function ch3ReportLines() {
  var T = CH3_TALK;
  var destroyed = gim && gim.reportDestroyed ? gim.reportDestroyed : [];
  var members = campaign.ch2.pursuit.filter(function (i) { return i !== 4; });
  var cat = { "ルグナー":"mage", "ボルグ":"mage", "ノア":"route",
              "カイ":"route", "ガスト":"gusto" };
  var key = { "ルグナー":"report_lugna", "ボルグ":"report_borg",
              "ノア":"report_noa", "カイ":"report_kai",
              "ガスト":"report_gusto" };
  var lines = [], usedCat = {};
  members.forEach(function (i) {
    var name = ALLY_ROSTER[i].name;
    if (destroyed.indexOf(name) >= 0) {
      lines = lines.concat(T.report_destroyed);
      return;
    }
    if (!key[name]) return;
    if (usedCat[cat[name]]) lines = lines.concat(T[key[name] + "Sup"] || []);
    else { lines = lines.concat(T[key[name]]); usedCat[cat[name]] = true; }
  });
  return lines;
}
function ch3PostTalk(node) {
  var T = CH3_TALK, id = node.id, g = gim || {};
  var lines;
  if (id === 1) lines = T.n1_post.slice();
  else if (id === 2) lines = T.n2_post.slice();
  else if (id === 3) lines = T.n3_postCommon.slice();
  else if (id === 4)
    lines = (g.arrivedCount >= 3 ? T.n4_post3 : T.n4_post2).slice();
  else if (id === 5)
    lines = T.n5_post.concat(ch3ReportLines(), T.n5_elias);
  else if (id === 6) {
    if (g.negotiateHow === "capture") lines = T.n6_capture.slice();
    else lines = T.n6_postNegotiate.concat(
      g.negotiateHow === "pay" ? T.n6_pay :
      g.negotiateHow === "clavis" ? T.n6_clavisWords : T.n6_persuade);
  }
  else if (id === 7)
    lines = T.n7_post.concat(g.winReason === "annihilate" ?
      T.n7_annihilate : T.n7_survive, T.n7_to9);
  else if (id === 8)
    lines = T.n8_post.concat(g.arrivedCount >= 3 ? T.n8_post3 : T.n8_post2);
  else if (id === 9)
    lines = T.n9_post.concat(
      campaign.ch3 && campaign.ch3.sluiceUsed ? T.n9_sluice : T.n9_noSluice,
      (g.housesDown || 0) >= 2 ? T.n9_houses2 : T.n9_houses01);
  else if (id === 10)
    lines = T.n10_postBefore.concat(
      campaign.ch3 && campaign.ch3.sluiceUsed ? T.n10_sluice : T.n10_noSluice,
      T.n10_postAfter,
      g.columnDamaged ? T.n10_damaged : []);
  else lines = [];
  if (ch3SkitOk(id) && !(id === 6 && g.negotiateHow === "capture"))
    lines = lines.concat(T["n" + id + "_skit"]);
  if (id === 10)
    lines = lines.concat(T.ending,
      ch3ClavisIn() ? T.ending_clavis : T.ending_noClavis);
  return lines;
}
function ch3StoryFor(node) {
  var st = ch3EnsureState();
  if (st.storySeen[node.id]) return null;
  st.storySeen[node.id] = true;
  return { node: node, lines: ch3PostTalk(node) };
}
/* 選択肢オーバーレイ（③戦後の分け方・⑥交渉の進め方） */
function ch3Choice(title, options, done) {
  var ov = document.getElementById("ch3ChoiceOverlay");
  if (!ov) { done(options[0].id); return; }
  document.getElementById("ch3ChoiceTitle").textContent = title;
  var box = document.getElementById("ch3ChoiceBtns");
  box.innerHTML = "";
  options.forEach(function (o) {
    var b = document.createElement("button");
    b.className = "sub ch3ChoiceBtn";
    b.innerHTML = "<b>" + o.label + "</b><span>" + o.note + "</span>";
    b.addEventListener("click", function () {
      ov.hidden = true;
      se("confirm");
      done(o.id);
    });
    box.appendChild(b);
  });
  ov.hidden = false;
}
function ch3PlayStory(story, done) {
  var node = story.node;
  var title = node.name + "　戦後";
  if (node.id === 3 && !(campaign.ch3.choices || {}).granary) {
    openTalk(CH3_TALK.n3_postCommon, node.fieldBg, title, { onClose: function () {
      ch3Choice("穀倉の分け方", [
        { id:"A", label:"A　王命で徴発する",
          note:"物資+120／LEGITIMACY-3" },
        { id:"B", label:"B　対価を払って分けてもらう",
          note:"物資+50／LEGITIMACY+3" },
        { id:"C", label:"C　住民を優先する",
          note:"物資+30・予備+40／LEGITIMACY+4" }
      ], function (pick) {
        campaign.ch3.choices.granary = pick;
        var T = CH3_TALK;
        if (pick === "A") {
          campaign.food += 120; changeLegitimacy(-3, "穀倉の徴発");
        } else if (pick === "B") {
          campaign.food += 50; changeLegitimacy(3, "穀倉の対価");
        } else {
          campaign.food += 30;
          campaign.men = Math.min(420, campaign.men + 40);
          changeLegitimacy(4, "住民優先");
        }
        var branch = pick === "A" ? T.n3_choiceA :
          pick === "B" ? T.n3_choiceB : T.n3_choiceC;
        if (ch3SkitOk(3)) branch = branch.concat(T.n3_skit);
        openTalk(branch, node.fieldBg, title, { onClose: done });
      });
    }});
    return;
  }
  openTalk(story.lines, node.fieldBg, title, { onClose: done });
}

/* ---------- ギミック中核 ---------- */
function ch3DetourCount() {
  return campaign.ch3 ? campaign.ch3.detours.length : 0;
}
function ch3GimInit(node) {
  var src = node.gim || {};
  gim = { ch3:true, nodeId:node.id, columns:[], arrivedCount:0,
    destroyedCount:0, reportDestroyed:[], warnings:[], events:{},
    reinf:(src.reinf || []).slice(), provoked:false, columnDamaged:false,
    negotiateHow:null, bridgeDropped:false, sluicePending:false,
    housesDown:0, fieldBurned:false, winReason:null };
  if (src.goalRect) gim.goalRect = src.goalRect.slice();
  if (src.bombardTurns) gim.bombardTurns = src.bombardTurns.slice();
  if (src.proclaimTurn) gim.proclaimTurn = src.proclaimTurn;
  if (src.fog) gim.fog = true;
  if (src.mageScriptTurn) gim.mageScriptTurn = src.mageScriptTurn;
  if (src.wheatRects) {
    gim.wheatRects = src.wheatRects;
    gim.wheatState = src.wheatRects.map(function (_, i) {
      return i === 0 ? "burning" : i === 1 ? "warned" : "ok";
    });
    gim.fireArcherDown = 0;
    gim.granaryRect = src.granaryRect;
    gim.granaryWarned = false;
    gim.granaryBurned = false;
  }
  if (src.negotiateRect) {
    gim.negotiateRect = src.negotiateRect;
    gim.fortRect = src.fortRect;
  }
  if (src.shrineRect) {
    gim.shrineRect = src.shrineRect;
    gim.shrineHp = src.shrineHp;
    gim.shrineMax = src.shrineHp;
  }
  if (src.defendTurns) gim.defendTurns = src.defendTurns;
  if (src.houses) {
    gim.houses = src.houses.map(function (r) {
      return { rect:r, hp:80, max:80, down:false };
    });
  }
  if (src.sluiceRect) gim.sluiceRect = src.sluiceRect;
  if (src.fieldRects) gim.fieldRects = src.fieldRects;
  if (src.bridgeRect) {
    gim.bridgeRect = src.bridgeRect;
    gim.dropRect = src.dropRect;
  }
  if (src.pursuitReinf) {
    var early = ch3DetourCount() >= 2;
    gim.reinf = [
      { turn: early ? 2 : 3, kind:"騎", x:120, y:650, lv:10, hp:200, pursuit:true },
      { turn: early ? 5 : 6, kind:"騎", x:270, y:650, lv:10, hp:200, pursuit:true }
    ];
  }
  if (src.pursuitReinf10) {
    gim.reinf = [{ turn: ch3DetourCount() >= 2 ? 3 : 4,
      kind:"騎", x:195, y:650, lv:11, hp:210, pursuit:true }];
  }
}
function ch3SpawnNpcs(node) {
  var src = node.gim || {};
  (src.columns || []).forEach(function (c, i) {
    var name = c.name;
    if (c.kind === "pursuit") {
      var idx = campaign.ch2.pursuit.filter(function (j) { return j !== 4; })[c.rosterSlot];
      name = ALLY_ROSTER[idx].name + "隊";
      c.rosterIdx = idx;
    }
    /* 列の標準は兵80・防御25・移動70。戦場ごとに hp/def/mv で
       上書きできる（②は敵5隊の集中に耐えるよう強めに設定） */
    var u = mkUnit(0, "歩", name, c.x, c.y * YS,
      { lv:1, hpStart:-90, mv:(c.mv || 70) - 92, def:2 + (c.def || 0) });
    u.hp = c.hp || 80; u.max = Math.max(u.max, u.hp);
    u.npc = true; u.done = true; u.noExp = true;
    u.columnKind = c.kind;
    units.push(u);
    gim.columns.push({ kind:c.kind, name:name, unit:u, arrived:false,
      destroyed:false, stationary:!!c.stationary,
      rosterIdx: c.kind === "theo" ? 4 : c.rosterIdx, lane:i });
  });
}
function ch3ColumnState() {
  gim.columns.forEach(function (c) {
    if (!c.arrived && !c.destroyed && units.indexOf(c.unit) < 0) {
      c.destroyed = true;
      gim.destroyedCount++;
      if (c.kind === "pursuit" && c.rosterIdx != null)
        gim.reportDestroyed.push(ALLY_ROSTER[c.rosterIdx].name);
    }
    if (!c.arrived && !c.destroyed && c.unit.hp < 80)
      gim.columnDamaged = true;
  });
}
function ch3Arrived(kind) {
  return gim.columns.filter(function (c) {
    return c.arrived && (!kind || c.kind === kind);
  }).length;
}
function ch3Destroyed(kind) {
  return gim.columns.filter(function (c) {
    return c.destroyed && (!kind || c.kind === kind);
  }).length;
}
function ch3MoveNpcs() {
  ch3ColumnState();
  var moving = gim.columns.filter(function (c) {
    return !c.arrived && !c.destroyed && !c.stationary &&
      units.indexOf(c.unit) >= 0;
  });
  if (!moving.length || !gim.goalRect) return Promise.resolve();
  var rect = gim.goalRect;
  var n = Math.max(1, gim.columns.filter(function (c) {
    return !c.stationary;
  }).length);
  var goals = moving.map(function (c) {
    var laneW = rect[2] / n;
    return { c:c, rect:[rect[0] + laneW * c.lane, rect[1], laneW, rect[3]] };
  });
  var chain = Promise.resolve();
  goals.forEach(function (g) {
    chain = chain.then(function () {
      if (over || units.indexOf(g.c.unit) < 0) return;
      var u = g.c.unit;
      var cells = [];
      for (var sk = 0; sk < GW * GH; sk++) {
        if (!clear[sk]) continue;
        var sp = cellPos(sk);
        if (sp.x >= g.rect[0] && sp.x <= g.rect[0] + g.rect[2] &&
            sp.y >= g.rect[1] * YS && sp.y <= (g.rect[1] + g.rect[3]) * YS)
          cells.push(sk);
      }
      var df = cells.length ? distFieldTo(cells) : null;
      var can = field([cellOf(u.x, u.y)], u.mv, u, true);
      var best = { x:u.x, y:u.y }, bestScore = Infinity;
      var goalCx = g.rect[0] + g.rect[2] / 2;
      var goalCy = (g.rect[1] + g.rect[3] / 2) * YS;
      for (var k = 0; k < GW * GH; k++) {
        if (can[k] > u.mv) continue;
        var pp = cellPos(k);
        var inGoal = pp.x >= g.rect[0] - 6 &&
          pp.x <= g.rect[0] + g.rect[2] + 6 &&
          pp.y >= g.rect[1] * YS - 6 &&
          pp.y <= (g.rect[1] + g.rect[3]) * YS + 6;
        /* 列は味方の封鎖をすり抜ける（護送される側）。敵の円だけ避ける */
        if (!inGoal && !units.every(function (o) {
          return o === u || o.hp <= 0 || !o.team ||
            dist(pp, o) >= o.r + u.r + 4;
        })) continue;
        var score = df && df[k] < 1e9 ? df[k] :
          1e7 + Math.hypot(pp.x - goalCx, pp.y - goalCy);
        if (score < bestScore) { bestScore = score; best = pp; }
      }
      var tx = best.x, ty = best.y;
      /* 到達矩形への最後の一歩は、護衛隊が付いている列だけ敵ZOCを
         すり抜けて入れる。街道口など到達地点に敵が立っていると、
         ZOCで矩形の手前で止まり続け、守備隊を全滅させるまで
         到達できない形になっていた。移動力の範囲で矩形内セルに
         届く場合だけの例外で、道中の敵の封鎖は従来どおり効く。
         護衛なしの列は従来どおり手前で止められる */
      if (cells.length && npcEscorted(u)) {
        var canFree = field([cellOf(u.x, u.y)], u.mv, u, false);
        var goalCell = null, goalCost = Infinity;
        cells.forEach(function (ck) {
          if (canFree[ck] <= u.mv && canFree[ck] < goalCost) {
            goalCost = canFree[ck]; goalCell = ck;
          }
        });
        if (goalCell != null) {
          var gp = cellPos(goalCell);
          tx = gp.x; ty = gp.y;
        }
      }
      var gx0 = g.rect[0], gy0 = g.rect[1] * YS;
      var gx1 = g.rect[0] + g.rect[2], gy1 = (g.rect[1] + g.rect[3]) * YS;
      var arrivedNow = function (x, y) {
        return x >= gx0 - 6 && x <= gx1 + 6 && y >= gy0 - 6 && y <= gy1 + 6;
      };
      if (arrivedNow(u.x, u.y)) { tx = u.x; ty = u.y; }
      return animateMove(u, { x:tx, y:ty }, true).then(function () {
        if (arrivedNow(u.x, u.y)) {
          g.c.arrived = true;
          gim.arrivedCount++;
          units = units.filter(function (o) { return o !== u; });
          addEffect(u.x, u.y - 20, "到達", "#9fe8a8");
          se("confirm");
          say(g.c.name + "が到達した（" + gim.arrivedCount + "列）。");
          if (g.c.kind === "theo") gim.theoArrivedEvent = true;
        }
        draw();
      });
    });
  });
  return chain.then(function () { ch3ColumnState(); });
}
function ch3Foes() {
  return units.filter(function (u) { return u.team && !u.neutral; });
}
function ch3CheckEnd() {
  var node = battleNode, id = node.id;
  ch3ColumnState();
  var allies = units.filter(function (u) { return !u.team && !u.npc; });
  var foes = ch3Foes();
  var win = function (text, reason) {
    gim.winReason = reason;
    return { win:true, text:text, reason:reason };
  };
  var lose = function (text) {
    return { win:false, text:text, reason:"ch3lose" };
  };
  if (!allies.length) return lose("味方部隊が壊滅した。");
  if (id === 1) {
    if (ch3Destroyed("stretcher")) return lose("担架隊が壊滅した。");
    if (ch3Destroyed("evac") >= 2) return lose("避難列が2列壊滅した。");
    if (ch3Arrived("stretcher") && gim.arrivedCount >= 3)
      return win("担架隊を含む3列が南の出口へ抜けた。", "evacuate");
  } else if (id === 2 || id === 4) {
    if (ch3Destroyed("evac") >= 2) return lose("避難列が2列壊滅した。");
    if (gim.arrivedCount >= 2)
      return win("避難列2列が街道へ抜けた。", "evacuate");
  } else if (id === 3) {
    if (gim.granaryBurned) return lose("穀倉が燃え落ちた。");
    if (ch3Destroyed("resident") >= 2) return lose("住民列が全滅した。");
    var granary = BASES[enemyHomeId];
    if (granary && granary.owner === 0 && gim.arrivedCount >= 1)
      return win("穀倉を確保し、住民列が安全地帯へ抜けた。", "capture");
  } else if (id === 5) {
    if (ch3Destroyed("theo")) return lose("セオ隊が壊滅した。");
    if (ch3Destroyed("pursuit") >= 2) return lose("追跡隊が全滅した。");
    var resolved = gim.columns.every(function (c) {
      return c.arrived || c.destroyed;
    });
    if (ch3Arrived("theo") && ch3Arrived("pursuit") >= 1 && resolved)
      return win("追跡隊が南岸へ合流した。", "rendezvous");
  } else if (id === 6) {
    if (!units.some(function (u) { return u.name === "アレン" && !u.team; }))
      return lose("アレン隊が壊滅した。");
    if (gim.negotiateHow && gim.negotiateHow !== "capture")
      return win("敗残兵との交渉が成立した。", "negotiate");
    var fort = BASES[enemyHomeId];
    if (fort && fort.owner === 0) {
      gim.negotiateHow = "capture";
      return win("敗残兵の砦を制圧した。", "capture");
    }
    if (!units.some(function (u) { return u.neutral; })) {
      gim.negotiateHow = "capture";
      return win("敗残兵を退け、砦を押さえた。", "capture");
    }
  } else if (id === 7) {
    if (gim.shrineHp <= 0) return lose("祠が破壊された。");
    if (!foes.length) return win("敵を退け、祠を守り切った。", "annihilate");
    if (turn > gim.defendTurns)
      return win("祠を守り切った。", "defend");
  } else if (id === 8) {
    if (ch3Destroyed("stretcher")) return lose("担架隊が壊滅した。");
    if (ch3Destroyed("evac") >= 2) return lose("避難列が2列壊滅した。");
    if (ch3Arrived("stretcher") && gim.arrivedCount >= 2)
      return win("担架隊を含む列が峡谷を抜けた。", "evacuate");
  } else if (id === 9) {
    if (ch3Destroyed("mother")) return lose("母娘が倒れた。");
    if (gim.housesDown >= 3) return lose("里の家が3軒焼け落ちた。");
    if (!foes.length) return win("敵を退け、里を守り切った。", "annihilate");
    if (turn > gim.defendTurns)
      return win("日暮れまで里と母娘を守り切った。", "defend");
  } else if (id === 10) {
    if (gim.destroyedCount >= 1) return lose("列が壊滅した。");
    if (gim.arrivedCount >= 3 && gim.bridgeDropped)
      return win("3列が街道へ抜け、橋が落ちた。", "bridgeDrop");
  }
  if (supply.ally.food <= 0)
    return lose("物資が尽き、列を連れて進めなくなった。");
  if (supply.enemy.food <= 0 && id !== 6)
    return win(enemyNation() + "軍の物資が尽き、退却した。", "enemySupply");
  return null;
}
function ch3LegitDelta(node) {
  var id = node.id, d = 0;
  if (id === 1 || id === 2) {
    d += gim.arrivedCount >= 3 ? 4 : gim.arrivedCount === 2 ? 2 : 0;
    d -= ch3Destroyed("evac") * 3;
  } else if (id === 4) {
    d += 3 + (gim.arrivedCount >= 3 ? 1 : 0);
  } else if (id === 5) {
    d -= ch3Destroyed("pursuit") * 3;
  } else if (id === 6) {
    if (gim.negotiateHow === "capture") d -= 4;
    else if (gim.negotiateHow === "pay") d += 1;
    else d += 3;
  } else if (id === 7) {
    d += 2 - (gim.fieldBurned ? 3 : 0);
  } else if (id === 8) {
    if (gim.winReason !== "annihilate") d += 3;
    d -= ch3Destroyed("evac") * 3;
  } else if (id === 9) {
    d += gim.housesDown === 0 ? 4 : gim.housesDown === 1 ? 2 : 0;
    if (campaign.ch3 && campaign.ch3.sluiceUsed) d -= 3;
    if (gim.fieldBurned) d -= 3;
  } else if (id === 10) {
    d += 4;
  }
  return d;
}
function ch3ProjectedLegit(node) {
  if (!gim || !gim.ch3) return 0;
  return ch3LegitDelta(node);
}
function ch3BattleReward(node, win, reason) {
  var notes = [];
  if (!win) return notes;
  var st = ch3EnsureState();
  if (node.detour && st.detours.indexOf(node.id) < 0)
    st.detours.push(node.id);
  var d = ch3LegitDelta(node);
  if (d) {
    var a = changeLegitimacy(d, "列の護送");
    notes.push("LEGITIMACY " + (a > 0 ? "+" : "") + a);
  }
  /* 寄り道の出現は文字で知らせず、道の線の発光＋音で見せる
     （render.js の ch3PlayRoadReveal。行軍の後に再生） */
  if (node.id === 2 && !campaign.owned[2] &&
      typeof ch3QueueRoadReveal === "function")
    ch3QueueRoadReveal([3, 4], [[2, 3], [2, 4], [3, 5], [4, 5]]);
  if (node.id === 4) {
    campaign.men = Math.min(420, campaign.men + 50);
    notes.push("志願兵が加わり予備+50");
  }
  if (node.id === 5) {
    st.theoJoined = true;
    st.areaUnlocked = true;
    gim.columns.forEach(function (c) {
      if (c.rosterIdx == null) return;
      var i = c.rosterIdx;
      var ratio = c.destroyed ? 0.35 :
        Math.max(0.35, Math.min(1, c.unit.hp / 80));
      campaign.rosterHp[i] = Math.max(campaign.rosterHp[i] || 1,
        Math.round(rosterMax(i) * ratio));
    });
    campaign.ch2.pursuit.forEach(function (i) {
      if (campaign.deployed.indexOf(i) < 0 &&
          campaign.deployed.length < deployCap())
        campaign.deployed.push(i);
    });
    notes.push("追跡隊が合流。出撃6隊、セオの範囲攻撃解禁");
    if (!campaign.owned[5] && typeof ch3QueueRoadReveal === "function")
      ch3QueueRoadReveal([6, 7], [[5, 6], [5, 7], [6, 8], [7, 8]]);
  }
  if (node.id === 6) {
    if (gim.negotiateHow === "capture") {
      campaign.food += 80;
      notes.push("砦の物資+80（情報は得られなかった）");
    } else if (gim.negotiateHow === "pay") {
      campaign.food = Math.max(0, campaign.food - 60);
      notes.push("交渉の対価 物資-60");
    } else if (gim.negotiateHow === "clavis") {
      campaign.food = Math.max(0, campaign.food - 20);
      notes.push("交渉の対価 物資-20");
    } else {
      campaign.men = Math.min(420, campaign.men + 40);
      notes.push("敗残兵の一部が加わり予備+40");
    }
    st.choices.negotiate = gim.negotiateHow;
  }
  if (node.id === 7) {
    st.shrinePassed = true;
    healRoster(0.2);
    notes.push("祠の世話で全隊回復");
  }
  return notes;
}

/* ---------- 範囲攻撃・飛翔船砲撃 ---------- */
function ch3Solid(t) {
  return t === "water" || t === "rock" || t === "fire" || t === "house";
}
function ch3AreaRadius(hp) { return hp < 90 ? 60 : hp < 180 ? 65 : 70; }
function ch3CanArea(u) {
  return !!(u && u.skills && u.skills.cc_area && !u.chanting &&
    !(u.areaCd > 0));
}
function ch3StartChant(u, x, y) {
  u.chanting = { x:x, y:y, r:ch3AreaRadius(u.hp), startHp:u.hp,
    lossByEnemy:0, team:u.team };
  u.done = true;
  say(unitTitle(u) + "が詠唱を始めた。予告円へ次の" +
    (u.team ? "敵" : "自軍") + "フェイズ開始時に着弾する。");
  se("info");
}
function ch3InterruptChant(u, reason) {
  if (!u.chanting) return;
  u.chanting = null;
  u.areaCd = 3;
  addEffect(u.x, u.y - u.r - 14, "詠唱中断", "#ffb0a0");
  say(unitTitle(u) + "の詠唱が中断された（" + reason +
    "）。クールダウン3ターン。");
}
function ch3ChantDamage(u, dmg) {
  if (!u.chanting) return;
  u.chanting.lossByEnemy += dmg;
  if (u.hp <= 0) return;
  if (u.chanting.lossByEnemy >= u.chanting.startHp * 0.3)
    ch3InterruptChant(u, "敵の攻撃で兵数の30%以上を失った");
}
function ch3AreaImpact(w) {
  var hits = units.filter(function (u) {
    return Math.hypot(u.x - w.x, u.y - w.y) < w.r + u.r;
  });
  hits.forEach(function (u) {
    var d = Math.hypot(u.x - w.x, u.y - w.y);
    var t = Math.max(0, Math.min(1, d / w.r));
    var dmg = w.center + (w.edge - w.center) * t;
    if (u.team === w.team && !w.bombard) dmg *= 0.5;
    dmg = Math.min(dmg, u.hp * 0.3, 45);
    dmg = Math.max(1, Math.round(dmg));
    u.hp -= dmg;
    u.flash = fxNow();
    addEffect(u.x, u.y - u.r - 10, "-" + dmg,
      u.team ? "#ffd9a0" : "#ffb0a0");
    if (u.chanting && u.team !== w.team)
      ch3InterruptChant(u, "範囲攻撃の妨害");
  });
  if (gim && gim.fieldRects && w.team === 0) {
    var burned = gim.fieldRects.some(function (r) {
      var cx = Math.max(r[0], Math.min(r[0] + r[2], w.x));
      var cy = Math.max(r[1] * YS, Math.min((r[1] + r[3]) * YS, w.y));
      return Math.hypot(cx - w.x, cy - w.y) < w.r;
    });
    if (burned && !gim.fieldBurned) {
      gim.fieldBurned = true;
      say("田畑が焼けた。里の暮らしを奪ったことは、正統性に響く。");
    }
  }
  if (gim && gim.houses && w.team === 1) {
    gim.houses.forEach(function (h) {
      if (h.down) return;
      var cx = Math.max(h.rect[0], Math.min(h.rect[0] + h.rect[2], w.x));
      var cy = Math.max(h.rect[1] * YS,
        Math.min((h.rect[1] + h.rect[3]) * YS, w.y));
      if (Math.hypot(cx - w.x, cy - w.y) < w.r)
        ch3DamageHouse(h, 30);
    });
  }
  effects.push({ kind:"ring", x:w.x, y:w.y, r:w.r, t0:fxNow(),
    dur:520, color: w.bombard ? "#ffb060" : "#ff7a5c" });
  se("hit");
  units = units.filter(function (u) { return u.hp > 0; });
  ch3ColumnState();
}
function ch3DamageHouse(h, dmg) {
  if (h.down) return;
  h.hp -= dmg;
  addEffect(h.rect[0] + h.rect[2] / 2, h.rect[1] * YS + 20,
    "家 " + Math.max(0, h.hp), "#ffd9a0");
  if (h.hp <= 0) {
    h.down = true;
    gim.housesDown++;
    gimSetTerrainRect(h.rect, "fire");
    say("里の家が焼け落ちた（" + gim.housesDown + "軒）。");
  }
}
function ch3ResolveChants(team) {
  units.slice().forEach(function (u) {
    if (u.chanting && u.team === team && u.hp > 0) {
      var c = u.chanting;
      u.chanting = null;
      u.areaCd = 3;
      ch3AreaImpact({ x:c.x, y:c.y, r:c.r, center:28, edge:14, team:team });
      say(unitTitle(u) + "の範囲攻撃が着弾した。");
    }
  });
}
function ch3TickCooldowns(team) {
  units.forEach(function (u) {
    if (u.team === team && u.areaCd > 0) u.areaCd--;
  });
}
var ch3Targeting = null;
function ch3TargetTap(p) {
  if (!ch3Targeting) return false;
  var u = ch3Targeting;
  ch3Targeting = null;
  if (units.indexOf(u) < 0 || u.done) { syncUI(); draw(); return true; }
  if (Math.hypot(p.x - u.x, p.y - u.y) > 150) {
    say("範囲攻撃の射程は150まで。地点を指定し直すには、もう一度ボタンを押す。");
    se("error"); syncUI(); draw();
    return true;
  }
  var t = terrainAt(p.x, p.y);
  if (ch3Solid(t)) {
    say("建物や地形の中には指定できない。");
    se("error"); syncUI(); draw();
    return true;
  }
  ch3StartChant(u, p.x, p.y);
  finishUnit(u);
  syncUI(); draw();
  return true;
}

/* ---------- フェイズ開始処理・増援・イベント ---------- */
function ch3SpawnReinf(r) {
  if (r.sluiceStops && (campaign.ch3.sluiceUsed || gim.sluicePending)) {
    say("水門の水が道を塞ぎ、南の増援は来られなかった。");
    return;
  }
  var spot = null;
  for (var rad = 0; rad <= 90 && !spot; rad += 15)
    for (var a = 0; a < 12 && !spot; a++) {
      var x = Math.max(24, Math.min(W - 24,
        r.x + Math.cos(a / 12 * Math.PI * 2) * rad));
      var y = Math.max(24, Math.min(H - 24,
        r.y * YS + Math.sin(a / 12 * Math.PI * 2) * rad * YS));
      if (ch3Solid(terrainAt(x, y))) continue;
      if (units.some(function (u) {
        return Math.hypot(u.x - x, u.y - y) < u.r + 26;
      })) continue;
      spot = { x:x, y:y };
    }
  if (!spot) return;
  var e = mkUnit(1, r.kind, enemyNation(), spot.x, spot.y,
    { lv:r.lv || 9, hpStart:-30, atk:1 });
  if (r.hp) e.hp = Math.min(e.max, r.hp);
  e.done = true;
  units.push(e);
  addEffect(spot.x, spot.y - 30, "増援", "#ffb0a0");
  if (r.pursuit) {
    gim.pursuitArrived = true;
    gim.events.reinfTalk = true;
  }
}
function ch3EnemyPhaseStart() {
  ch3TickCooldowns(1);
  /* 敵の詠唱と飛翔船砲撃は敵フェイズ開始時に着弾 */
  ch3ResolveChants(1);
  gim.warnings = gim.warnings.filter(function (w) {
    if (w.impactPhase === "enemy") { ch3AreaImpact(w); return false; }
    return true;
  });
  if (over) return;
  gim.reinf = gim.reinf.filter(function (r) {
    if (r.turn === turn) { ch3SpawnReinf(r); return false; }
    return true;
  });
  /* ③延焼 */
  if (gim.wheatRects) {
    var archersDown = gim.fireArcherDown;
    gim.fireArcherDown = units.filter(function (u) {
      return u.fireArcher;
    }).length;
    var defeated = gim.fireArcherDown < archersDown;
    if (gim.granaryWarned && !gim.granaryBurned) {
      gim.granaryBurned = true;
      gimSetTerrainRect(gim.granaryRect, "fire");
      say("穀倉が燃え落ちた。");
    } else if (defeated) {
      say("火矢兵を倒した。延焼が1ターン止まる。");
    } else {
      var wi = gim.wheatState.indexOf("warned");
      if (wi >= 0) {
        gim.wheatState[wi] = "burning";
        gimSetTerrainRect(gim.wheatRects[wi], "fire");
        units = units.filter(function (u) {
          return terrainAt(u.x, u.y) !== "fire" || u.npc;
        });
        var next = gim.wheatState.indexOf("ok");
        if (next >= 0) gim.wheatState[next] = "warned";
        say("火が隣の麦畑へ渡った。");
      }
      if (gim.wheatState[0] === "burning" &&
          gim.wheatState[2] === "burning" && !gim.granaryWarned) {
        gim.granaryWarned = true;
        say("穀倉の両隣が燃えている。次の敵フェイズで穀倉も燃える！");
      }
    }
  }
  /* ⑦祠・⑨家への隣接攻撃 */
  if (gim.shrineRect) {
    var sr = gim.shrineRect;
    var adj = units.some(function (u) {
      return u.team && u.x > sr[0] - 56 && u.x < sr[0] + sr[2] + 56 &&
        u.y > sr[1] * YS - 56 && u.y < (sr[1] + sr[3]) * YS + 56;
    });
    if (adj) {
      gim.shrineHp -= 20;
      addEffect(195, sr[1] * YS + 16, "祠 " + Math.max(0, gim.shrineHp),
        "#ffd9a0");
      say("敵が祠を攻めている（耐久" + Math.max(0, gim.shrineHp) + "）。");
    }
  }
  if (gim.houses) {
    gim.houses.forEach(function (h) {
      if (h.down) return;
      var adj = units.some(function (u) {
        return u.team && u.x > h.rect[0] - 52 &&
          u.x < h.rect[0] + h.rect[2] + 52 &&
          u.y > h.rect[1] * YS - 52 &&
          u.y < (h.rect[1] + h.rect[3]) * YS + 52;
      });
      if (adj) ch3DamageHouse(h, 20);
    });
  }
  checkEnd();
}
/* 戦中イベント会話の待ち行列。同じターン開始に複数イベントが
   重なっても上書きで消えず、順番に再生する */
function ch3QueueTalk(lines, title) {
  if (!gim.pendingTalks) gim.pendingTalks = [];
  gim.pendingTalks.push({ lines:lines, title:title });
}
function ch3FlushPendingTalks() {
  if (!gim.pendingTalks || !gim.pendingTalks.length) return;
  var pt = gim.pendingTalks.shift();
  openTalk(pt.lines, battleNode.fieldBg, pt.title,
    { onClose: ch3FlushPendingTalks });
}
function ch3PlayerTurnStart() {
  ch3TickCooldowns(0);
  ch3ResolveChants(0);
  if (over) return;
  var T = CH3_TALK, id = gim.nodeId;
  /* ⑨水門の浸水 */
  if (gim.sluicePending) {
    gim.sluicePending = false;
    gim.fieldRects.forEach(function (r) { gimSetTerrainRect(r, "water"); });
    say("水門の水が南の田畑を沈めた。南の増援は来られない。");
  }
  /* ①飛翔船砲撃の予告 */
  if (gim.bombardTurns && gim.bombardTurns.indexOf(turn) >= 0) {
    var cols = gim.columns.filter(function (c) {
      return !c.arrived && !c.destroyed;
    });
    var cx = 195, cy = 300 * YS;
    if (cols.length) {
      cx = cols.reduce(function (a, c) { return a + c.unit.x; }, 0) / cols.length;
      cy = cols.reduce(function (a, c) { return a + c.unit.y; }, 0) / cols.length;
    }
    gim.warnings.push({ x:cx, y:cy, r:70, center:35, edge:18, team:1,
      bombard:true, impactPhase:"enemy" });
    say("飛翔船砲撃の予告円！　次の敵フェイズ開始時に着弾する。");
    if (!gim.events.bombard) {
      gim.events.bombard = true;
      ch3QueueTalk(T.n1_eventBombard, "崩れた城門");
    }
  }
  if (id === 2 && turn === gim.proclaimTurn && !gim.events.proclaim) {
    gim.events.proclaim = true;
    ch3QueueTalk(T.n2_eventProclaim.concat(
      ch3ClavisIn() ? T.n2_clavis : T.n2_noClavis), "下町の避難路");
  }
  if (id === 8 && turn === 3 && !gim.events.awaken) {
    gim.events.awaken = true;
    ch3QueueTalk(T.n8_eventAwaken, "峡谷の封鎖線");
  }
  if (id === 8 && gim.events.reinfTalk && !gim.events.reinfDone) {
    gim.events.reinfDone = true;
    ch3QueueTalk(ch3DetourCount() >= 2 ? T.n8_reinfMany : T.n8_reinfFew,
      "峡谷の封鎖線");
  }
  if (id === 9 && !gim.events.house) {
    var mother = gim.columns.filter(function (c) {
      return c.kind === "mother";
    })[0];
    var near = mother && units.some(function (u) {
      return u.team && Math.hypot(u.x - mother.unit.x,
        u.y - mother.unit.y) < 190;
    });
    if (near || turn >= 3) {
      gim.events.house = true;
      ch3QueueTalk(ch3ClavisIn() ? T.n9_eventHouseClavis :
        T.n9_eventHouseNo, "水守りの里");
    }
  }
  if (gim.pendingTalks && gim.pendingTalks.length && !window.__FAST)
    ch3FlushPendingTalks();
  checkEnd();
}
function ch3EventGate() {
  if (gim && gim.theoArrivedEvent && !gim.events.theo) {
    gim.events.theo = true;
    gim.theoArrivedEvent = false;
    say("セオが南岸へ着いた。範囲攻撃が使えるようになった。");
    if (window.__FAST) return Promise.resolve();
    return new Promise(function (resolve) {
      openTalk(CH3_TALK.n5_eventTheo, battleNode.fieldBg, "霧の渡し",
        { onClose: resolve });
    });
  }
  return Promise.resolve();
}

/* ---------- 敵の行動（中立・詠唱・魔道士AI） ---------- */
function ch3EnemyAct(e) {
  if (!gim || !gim.ch3) return false;
  if (e.neutral && !gim.provoked) return true;   /* 中立は動かない */
  if (e.chanting) return true;
  if (e.areaMage && ch3CanArea(e)) {
    var scripted = gim.nodeId === 5 && turn === gim.mageScriptTurn;
    var best = null, bestScore = 0;
    var cand = [];
    if (scripted) {
      /* 渡しの中心へ向けて射程いっぱいの地点（予告円が渡しにかかる） */
      var dx = 195 - e.x, dy = 345 * YS - e.y;
      var dd = Math.hypot(dx, dy) || 1;
      var reach = Math.min(140, dd);
      cand = [{ x:e.x + dx / dd * reach, y:e.y + dy / dd * reach }];
    }
    if (!scripted) {
      units.filter(function (u) { return !u.team; }).forEach(function (u) {
        cand.push({ x:u.x, y:u.y });
      });
      gim.columns.forEach(function (c) {
        if (!c.arrived && !c.destroyed)
          cand.push({ x:c.unit.x, y:c.unit.y });
      });
    }
    cand.forEach(function (p) {
      if (Math.hypot(p.x - e.x, p.y - e.y) > 150) return;
      if (ch3Solid(terrainAt(p.x, p.y))) return;
      var r = ch3AreaRadius(e.hp);
      var score = units.reduce(function (a, u) {
        if (Math.hypot(u.x - p.x, u.y - p.y) >= r + u.r) return a;
        return a + (u.team ? -u.hp * 0.5 : u.hp);
      }, 0);
      if (score > bestScore) { bestScore = score; best = p; }
    });
    if (best && (scripted || bestScore >= 120)) {
      ch3StartChant(e, best.x, best.y);
      return true;
    }
  }
  return false;
}
function ch3AfterEnemyAct(e) {
  if (!gim || !gim.ch3 || over) return;
  checkEnd();
}
function ch3AfterMove(u) {
  if (gim.nodeId === 6 && !gim.provoked && u.y < 180 * YS) {
    gim.provoked = true;
    say("門の北へ入った。敗残兵が武器を構えた。");
  }
  checkEnd();
}

/* ---------- 自軍アクション ---------- */
function ch3InRect(u, r) {
  return u.x >= r[0] - 8 && u.x <= r[0] + r[2] + 8 &&
    u.y >= r[1] * YS - 8 && u.y <= (r[1] + r[3]) * YS + 8;
}
function ch3ActionFor(u) {
  if (ch3Targeting === u)
    return { id:"areaCancel", label:"範囲攻撃の指定をやめる" };
  if (u.chanting) return null;
  if (ch3CanArea(u))
    return { id:"area", label:"範囲攻撃（地点を指定）" };
  if (gim.nodeId === 6 && !gim.negotiateHow &&
      (u.name === "アレン" || u.name === "クラヴィス") &&
      ch3InRect(u, gim.negotiateRect))
    return { id:"negotiate", label:"交渉する" };
  if (gim.nodeId === 9 && !campaign.ch3.sluiceUsed && !gim.sluicePending &&
      ch3InRect(u, gim.sluiceRect))
    return { id:"sluice", label:"水門を開く" };
  if (gim.nodeId === 10 && gim.arrivedCount >= 3 && !gim.bridgeDropped &&
      ch3InRect(u, gim.dropRect))
    return { id:"drop", label:"橋を落とす" };
  return null;
}
function ch3DoAction(u, act) {
  if (act.id === "area") {
    ch3Targeting = u;
    say("範囲攻撃の着弾地点をタップ（" + unitTitle(u) +
      "から150以内、半径" + ch3AreaRadius(u.hp) + "）。");
    syncUI(); draw();
    return true;
  }
  if (act.id === "areaCancel") {
    ch3Targeting = null;
    syncUI(); draw();
    return true;
  }
  if (act.id === "negotiate") {
    var opts = [
      { id:"pay", label:"物資を払う", note:"物資-60／LEGITIMACY+1" },
      { id:"persuade", label:"事情を説く",
        note:"LEGITIMACY+3・予備+40／ヴァルド王の噂" }
    ];
    if (units.some(function (o) {
      return o.name === "クラヴィス" && !o.team;
    }))
      opts.push({ id:"clavis", label:"クラヴィスの言葉",
        note:"物資-20／LEGITIMACY+3" });
    ch3Choice("敗残兵との交渉", opts, function (pick) {
      gim.negotiateHow = pick;
      if (!checkEnd()) finishUnit(u);
      syncUI(); draw();
    });
    return true;
  }
  if (act.id === "sluice") {
    campaign.ch3.sluiceUsed = true;
    gim.sluicePending = true;
    say("水門を開いた。次の自軍フェイズに南の田畑が沈む。");
    if (!window.__FAST) {
      openTalk(CH3_TALK.n9_eventSluice, battleNode.fieldBg, "水守りの里",
        { onClose: function () { finishUnit(u); syncUI(); draw(); } });
    } else {
      finishUnit(u);
    }
    syncUI(); draw();
    return true;
  }
  if (act.id === "drop") {
    gim.bridgeDropped = true;
    gimSetTerrainRect(gim.bridgeRect, "water");
    say("橋が落ちた。追撃は渡れない。");
    se("hit");
    finishUnit(u);
    checkEnd();
    syncUI(); draw();
    return true;
  }
  return false;
}

/* ---------- 描画マーカー・戦略マップ追撃 ---------- */
function ch3DrawMarkers(now) {
  /* g は render.js の戦術キャンバスコンテキスト */
  if (gim.goalRect) {
    var r = gim.goalRect;
    g.save();
    g.strokeStyle = "rgba(140,255,170,0.9)";
    g.fillStyle = "rgba(90,220,130,0.13)";
    g.lineWidth = 2;
    g.setLineDash([7, 5]);
    g.beginPath();
    g.roundRect(r[0], r[1] * YS, r[2], r[3] * YS, 10);
    g.fill(); g.stroke();
    g.setLineDash([]);
    /* ラベルは拠点名と到達数を統合したプレート1枚だけを矩形中央に
       出す（拠点ラベルと汎用「到達目標」は出さない。render.js参照）。
       低画面高でも矩形からはみ出さないよう上下をクランプする */
    var goalBase = BASES.filter(function (b) {
      var bb = baseBBox(b);
      var ox = Math.min(bb.x + bb.w, r[0] + r[2]) - Math.max(bb.x, r[0]);
      var oy = Math.min(bb.y + bb.h, (r[1] + r[3]) * YS) -
        Math.max(bb.y, r[1] * YS);
      return ox > bb.w * 0.5 && oy > bb.h * 0.5;
    })[0];
    var goalLabel = (goalBase ? goalBase.name + "・" : "") +
      "到達 " + gim.arrivedCount + "列";
    g.font = "bold 12.5px sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    var gw2 = g.measureText(goalLabel).width + 16, gh2 = 22;
    var gx2 = Math.max(3, Math.min(W - gw2 - 3, r[0] + r[2] / 2 - gw2 / 2));
    var gy2 = Math.max(3, Math.min(H - gh2 - 3,
      (r[1] + r[3] / 2) * YS - gh2 / 2));
    g.fillStyle = "rgba(14,42,26,0.85)";
    g.beginPath(); g.roundRect(gx2, gy2, gw2, gh2, 8); g.fill();
    g.lineWidth = 1.2; g.strokeStyle = "rgba(160,255,190,0.9)"; g.stroke();
    g.fillStyle = "#eaffef";
    g.fillText(goalLabel, gx2 + gw2 / 2, gy2 + gh2 / 2 + 1);
    g.restore();
  }
  var warn = function (x, y, r, label) {
    g.save();
    var pulse = 0.55 + 0.3 * Math.sin(now / 180);
    g.fillStyle = "rgba(255,70,50," + (0.13 + 0.08 * pulse) + ")";
    g.strokeStyle = "rgba(255,90,60," + pulse + ")";
    g.lineWidth = 2.4;
    g.setLineDash([9, 6]);
    g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.stroke();
    g.setLineDash([]);
    g.fillStyle = "#ffe2d8";
    g.font = "bold 12px sans-serif";
    g.textAlign = "center";
    g.fillText(label, x, y - r - 6);
    g.restore();
  };
  units.forEach(function (u) {
    if (u.chanting)
      warn(u.chanting.x, u.chanting.y, u.chanting.r,
        "範囲攻撃の予告円");
  });
  gim.warnings.forEach(function (w) {
    warn(w.x, w.y, w.r, "飛翔船砲撃の予告円");
  });
  if (ch3Targeting) {
    g.save();
    g.strokeStyle = "rgba(255,210,120,0.9)";
    g.setLineDash([6, 6]);
    g.beginPath();
    g.arc(ch3Targeting.x, ch3Targeting.y, 150, 0, 7);
    g.stroke();
    g.restore();
  }
  if (gim.negotiateRect) {
    var nr = gim.negotiateRect;
    g.save();
    g.strokeStyle = "rgba(255,220,130,0.95)";
    g.fillStyle = "rgba(255,210,110,0.14)";
    g.setLineDash([7, 5]);
    g.beginPath();
    g.roundRect(nr[0], nr[1] * YS, nr[2], nr[3] * YS, 10);
    g.fill(); g.stroke();
    g.setLineDash([]);
    g.fillStyle = "#fff3d0";
    g.font = "bold 12px sans-serif";
    g.textAlign = "center";
    g.fillText("交渉地点", nr[0] + nr[2] / 2, nr[1] * YS + 15);
    g.restore();
  }
  if (gim.shrineRect) {
    /* 拠点ラベル「祠」と重なるため、耐久込みのプレート1枚にする */
    g.save();
    var shrineLabel = "祠 耐久" + Math.max(0, gim.shrineHp) +
      "／" + gim.shrineMax;
    g.font = "bold 12.5px sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    var sw2 = g.measureText(shrineLabel).width + 16, sh2 = 22;
    var sx2 = Math.max(3, Math.min(W - sw2 - 3, 195 - sw2 / 2));
    var sy2 = Math.max(3, Math.min(H - sh2 - 3,
      (gim.shrineRect[1] + gim.shrineRect[3] / 2) * YS - sh2 / 2));
    g.fillStyle = "rgba(42,32,14,0.85)";
    g.beginPath(); g.roundRect(sx2, sy2, sw2, sh2, 8); g.fill();
    g.lineWidth = 1.2; g.strokeStyle = "rgba(255,220,150,0.9)"; g.stroke();
    g.fillStyle = "#fff3d0";
    g.fillText(shrineLabel, sx2 + sw2 / 2, sy2 + sh2 / 2 + 1);
    g.restore();
  }
  if (gim.houses) {
    g.save();
    g.font = "bold 11px sans-serif";
    g.textAlign = "center";
    gim.houses.forEach(function (h) {
      g.fillStyle = h.down ? "#ffb0a0" : "#fff3d0";
      g.fillText(h.down ? "焼失" : "家 " + Math.max(0, h.hp),
        h.rect[0] + h.rect[2] / 2, (h.rect[1] + h.rect[3]) * YS + 13);
    });
    g.restore();
  }
  if (gim.wheatRects) {
    g.save();
    g.font = "bold 12px sans-serif";
    g.textAlign = "center";
    gim.wheatState.forEach(function (st, i) {
      if (st !== "warned") return;
      var r2 = gim.wheatRects[i];
      g.fillStyle = "#ffd9a0";
      g.fillText("延焼予告", r2[0] + r2[2] / 2, (r2[1] + 20) * YS);
    });
    if (gim.granaryWarned && !gim.granaryBurned) {
      g.fillStyle = "#ffb0a0";
      g.fillText("穀倉へ延焼！", 195, 20 * YS);
    }
    g.restore();
  }
  if (gim.dropRect && gim.arrivedCount >= 3 && !gim.bridgeDropped) {
    var dr = gim.dropRect;
    g.save();
    g.strokeStyle = "rgba(255,220,130,0.95)";
    g.setLineDash([7, 5]);
    g.beginPath();
    g.roundRect(dr[0], dr[1] * YS, dr[2], dr[3] * YS, 10);
    g.stroke();
    g.setLineDash([]);
    g.fillStyle = "#fff3d0";
    g.font = "bold 12px sans-serif";
    g.textAlign = "center";
    g.fillText("橋を落とす地点", dr[0] + dr[2] / 2, dr[1] * YS + 15);
    g.restore();
  }
}
/* 戦略マップ: 追撃隊表示を既存描画の後に重ねる */
var ch3DrawStrategyOrig = drawStrategy;
drawStrategy = function () {
  ch3DrawStrategyOrig();
  if (!campaign || campaign.chapter !== 3) return;
  var g = document.getElementById("stratCv").getContext("2d");
  g.setTransform(2, 0, 0, 2, 0, 0);
  var owned = NODES.filter(function (n) { return campaign.owned[n.id]; });
  var front = owned[owned.length - 1] || NODES[0];
  var t = Math.min(1, (campaign.turn - 1) / Math.max(1, campaign.limit - 1));
  var start = NODES[0];
  var sp = nodeXY(start), fp = nodeXY(front);
  var U = ch2MapRect().u;
  var x = sp.x + (fp.x - sp.x) * t - 52 * U;
  var y = sp.y + (fp.y - sp.y) * t;
  x = Math.max(44, Math.min(SW - 44, x));
  y = Math.max(20, Math.min(SH - 20, y));
  g.save();
  g.fillStyle = "rgba(120,20,16,0.92)";
  g.strokeStyle = "#ffb0a0";
  g.lineWidth = 1.6;
  g.beginPath(); g.roundRect(x - 34 * U, y - 13 * U, 68 * U, 26 * U, 9 * U);
  g.fill(); g.stroke();
  g.fillStyle = "#ffe2d8";
  g.font = "bold " + Math.max(10, 13 * U) + "px sans-serif";
  g.textAlign = "center";
  g.fillText("追撃隊", x, y + 5 * U);
  g.restore();
};
/* 敵意図表示: 中立・詠唱中を明示 */
var ch3AiPlanOrig = aiPlan;
aiPlan = function (e) {
  if (gim && gim.ch3 && e.neutral && !gim.provoked)
    return { dest:{x:e.x,y:e.y}, target:null,
      objective:{ name:"中立（交渉可能）", short:"中立（交渉可能）" } };
  if (e.chanting)
    return { dest:{x:e.x,y:e.y}, target:null,
      objective:{ name:"範囲攻撃を詠唱中", short:"範囲攻撃を詠唱中" } };
  return ch3AiPlanOrig(e);
};
