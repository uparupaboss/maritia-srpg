/* ============================================================
   chapter2.js — 第二章「王都への道」
   資料: prototypes/story.md（プロット・台詞の核）、
   第二章全10戦場の地形設計.html（地形・配置・勝利条件。座標390x700）、
   制作の約束事.md。第一章の仕組み（部隊制・ZOC・補充・正統性・
   SP・会話シーン）をそのまま使い、章固有のものだけをここに置く。
   読み込み順: … debug → talk → chapter2 → main
   ============================================================ */
"use strict";

/* ---------- 戦場テンプレート（設計図の矩形そのまま） ---------- */
function ch2Terrain(rects, labels) {
  return function () {
    return {
      labels: labels || [],
      terrain: rects.map(function (r) {
        return [r[0], rectPoly(r[1], r[2], r[3], r[4])];
      })
    };
  };
}
/* ①国境: 岩の帯に狭路90と広路190。友軍を南へ逃がす */
TEMPLATES.ch2_1 = ch2Terrain([
  ["rock",0,300,20,80],["rock",110,300,70,80],["rock",370,300,20,80],
  ["forest",20,430,90,80],["forest",270,160,100,80],
  ["road",20,380,90,250],["road",180,380,190,250]
], [["狭路：1隊で封鎖",65,340],["広路：2隊で封鎖",275,340]]);
/* ②大河: 橋90/190＋渡し舟＋弓櫓（南岸東） */
TEMPLATES.ch2_2 = ch2Terrain([
  ["water",0,300,390,90],["bridge",0,292,90,106],["bridge",200,292,190,106],
  ["forest",290,440,90,80],["forest",20,190,90,70],["tower",290,400,70,60]
], [["狭路：1隊で封鎖",45,345],["広路：2隊で封鎖",295,345],
    ["舟着き場",145,415],["弓櫓 射程175",325,432]]);
/* ③双子の峠: 細道90が2本＋中央南に弓櫓 */
TEMPLATES.ch2_3 = ch2Terrain([
  ["rock",0,230,40,230],["rock",130,230,130,230],["rock",350,230,40,230],
  ["tower",160,470,70,55],["forest",30,130,90,80],["forest",270,130,90,80]
], [["細道：1隊で封鎖",85,345],["細道：1隊で封鎖",305,345],
    ["弓櫓 射程175",195,500]]);
/* ④港町ルミナ: 東は海、建物の間の街路。避難民を南東の港へ */
TEMPLATES.ch2_4 = ch2Terrain([
  ["water",340,200,50,500],
  ["rock",60,190,90,90],["rock",220,190,70,90],
  ["rock",60,360,90,90],["rock",220,360,70,90],
  ["rock",60,530,90,50],
  ["road",150,180,70,470],["road",0,280,340,80],["road",0,450,340,80]
], [["大通り",185,245],["裏路",30,245],["港",290,672]]);
/* ⑤黄金の穀倉: 麦畑（火計で炎上）と用水路 */
TEMPLATES.ch2_5 = ch2Terrain([
  ["wheat",20,170,100,150],["wheat",150,250,100,160],["wheat",270,170,100,150],
  ["water",120,170,30,200],["water",250,330,30,170],
  ["wheat",20,420,100,90],["forest",300,480,80,70]
], [["麦畑（着火可）",70,245],["麦畑（着火可）",200,330],
    ["麦畑（着火可）",320,245]]);
/* ⑥霧の古戦場: 中央に篝火 */
TEMPLATES.ch2_6 = ch2Terrain([
  ["forest",0,180,130,100],["forest",250,220,140,100],
  ["rock",150,300,90,60],["forest",90,420,110,90],
  ["rock",20,350,50,60],["rock",320,400,50,60]
], [["篝火",195,390]]);
/* ⑦潮騒の干潟: 橋と干潟（潮で消える）の組み合わせ */
TEMPLATES.ch2_7 = ch2Terrain([
  ["water",0,200,390,80],["water",0,390,390,80],
  ["bridge",40,195,90,90],["bridge",250,385,90,90],
  ["dry",250,200,90,80],["dry",40,390,90,80]
], [["橋（常時）",85,245],["干潟（干潮のみ）",295,245],
    ["干潟（干潮のみ）",85,435],["橋（常時）",295,435]]);
/* ⑧水門の谷: 水路跡（橙→川）と石橋、弓櫓、レバー */
TEMPLATES.ch2_8 = ch2Terrain([
  ["rock",0,150,60,420],["rock",330,150,60,420],
  ["dry",60,300,270,90],["bridge",150,295,90,100],
  ["forest",70,450,80,70],["tower",250,460,70,55]
], [["水路跡",105,345],["石橋",195,350],["弓櫓 射程175",285,490],
    ["水門レバー",105,432]]);
/* ⑨王都の大橋: 崩れた塔が橋を2本の狭路に分ける＋左岸の弓櫓 */
TEMPLATES.ch2_9 = ch2Terrain([
  ["water",0,190,390,310],["bridge",100,180,190,330],
  ["rock",180,300,30,90],
  ["forest",20,560,80,70],["forest",290,560,80,70],
  ["tower",20,450,80,60]
], [["狭路",140,345],["狭路",250,345],["広路：2隊で封鎖",195,470],
    ["弓櫓 射程175",60,485]]);
/* ⑩王城前: 堀と橋、3つの道 */
TEMPLATES.ch2_10 = ch2Terrain([
  ["water",0,110,150,50],["water",240,110,150,50],["bridge",150,105,90,60],
  ["rock",90,330,30,60],["rock",270,330,30,60],
  ["forest",20,460,90,70],["forest",280,460,90,70]
], [["道",45,365],["中央道",195,365],["道",345,365],["堀の橋：1隊で封鎖",195,138]]);

/* ---------- 拠点（南=自軍本陣、北=目標。収入は既定値） ---------- */
function ch2Bases(list) {
  return list.map(function (b, i) {
    return { id:i, name:b[0], short:b[0], kind:b[1],
      initOwner:b[2], owner:b[2],
      poly:scalePolyY(rectPoly(b[3], b[4], b[5], b[6]), YS),
      cx:b[3] + b[5] / 2, cy:(b[4] + b[6] / 2) * YS,
      food:b[1] === "castle" ? 26 : 16, men:b[1] === "castle" ? 3 : 1 };
  });
}
var CH2_HOME = ["マリティア軍本陣", "castle", 0, 128, 620, 134, 80];
function ch2Goal(name) { return [name, "castle", 1, 135, 8, 120, 72]; }

/* ---------- 第二章ノード（全10戦場＋出発地） ----------
   ルート: ①→②か③→⑤→⑨→⑩が最短5戦。西回り②④⑦・東回り③⑥⑧は6戦。
   戦略ターン8以内。寄り道は全部回れない。 */
/* mx/my は横長マップ絵（1179x664）内の相対位置%。右（国境）から
   左（王城）へ進む。x/y は旧縦型配置の名残で描画には使わない。
   labelSide は名前プレートを地形の目印と重ねないための上下指定。
   出発地はエストリア城ではなく、①国境の戦場（右上の城塞）の東、
   国境付近の野営地。②大河の渡しは右側の城壁港町（港街ヴァレ）の
   すぐ近く、大河の橋渡しに重ねる */
var NODES_CH2_DEF = [
  { id:0, name:"国境付近の野営地", icon:"野営地", iconIdx:1, x:195, y:585, mx:93, my:15, labelSide:"below", template:null,
    incomeFood:30, incomeMen:12,
    trait:"エストリアを離れ、国境付近に張った野営地。王妃リゼットの証言で援軍要請が偽物だったと分かった。フェルラーン討伐軍がマリティアへ迫る中、王都への帰還が始まる。" },
  { id:1, name:"国境の戦場", icon:"砦", iconIdx:3, x:195, y:500, mx:80, my:18.5, labelSide:"above", template:"ch2_1",
    chapter:2, tier:3, deployMax:5, winType:"evacuate",
    enemyFood:280, enemyMen:70, rewardFood:60, rewardMen:50, par:7,
    incomeFood:18, incomeMen:10, objName:"フェルラーン前哨",
    capFood:320, capMen:150,
    winText:"友軍の防衛隊3隊のうち<b>2隊を南の退避地点へ</b>逃がす／敵全滅／敵の物資切れ",
    loseText:"南の<b>マリティア軍本陣</b>陥落／防衛隊が2隊未満しか残らない／マリティア軍全滅／物資切れ（撤退も可）",
    guide:["友軍の退避",
      "緑の防衛隊は毎ターン南へ退避します。狭路は1隊、広路は2隊で塞いで通り道を守りましょう。\n敵は防衛隊を狙います。2隊逃がせば勝利です。"],
    trait:"国境で崩れかけたマリティア防衛隊を回収する。狭路と広路を塞ぎ、友軍の通り道を残せ。",
    bases:[CH2_HOME, ["西の集落","town",0,0,508,112,82],
           ["東の集落","town",2,278,508,112,82], ch2Goal("フェルラーン前哨")],
    allySlots:[[45,640],[120,640],[195,640],[270,640],[345,640]],
    enemies:[["騎",70,90],["槍",200,80],["弓",280,110],["騎",340,90]],
    npcs:[{name:"防衛隊",x:110,y:230},{name:"防衛隊",x:200,y:200},
          {name:"防衛隊",x:290,y:260}],
    gim:{ evacNeed:2, goalRect:[110,640,170,60], npcHp:150, npcMv:96 },
    story:"アレン@serious「国境の防衛隊が崩れている。あの3隊を、なんとしても南へ逃がす」<br>" +
          "バルド「狭い方は1隊、広い方は2隊で塞げるな。壁を作るのは俺たちの役目だ」<br>" +
          "リーナ@serious「敵の騎馬が右から回り込んできます。防衛隊の通り道を残してください」<br>" +
          "アレン@serious「全滅させる必要はない。足止めして、味方を生かして帰す。それが今日の戦いだ」" },
  { id:2, name:"大河の渡し", icon:"橋", iconIdx:2, x:95, y:405, mx:84, my:48, labelSide:"below", template:"ch2_2",
    chapter:2, tier:3, deployMax:5, winType:"capture",
    enemyFood:300, enemyMen:80, rewardFood:90, rewardMen:40, par:8,
    incomeFood:18, incomeMen:8, objName:"北の砦",
    capFood:320, capMen:150,
    winText:"北の<b>砦</b>を制圧／敵全滅／敵の物資切れ",
    loseText:"南の<b>マリティア軍本陣</b>陥落／マリティア軍全滅／物資切れ（撤退も可）",
    guide:["渡し舟と弓櫓",
      "舟着き場に部隊を置いて「舟で渡る」と、1ターンに1隊だけ対岸へ運べます。\n紫の弓櫓に乗った部隊は、兵種を問わず射程175で射撃できます。"],
    trait:"港街ヴァレのすぐ近く、大河の橋渡し。橋2本と渡し舟。橋で足止めし、舟で1隊を裏の砦へ送るか、正面を押し切るか。",
    bases:[CH2_HOME, ["南岸の集落","town",0,0,508,112,82],
           ["北岸の集落","town",1,278,110,112,82], ch2Goal("北の砦")],
    allySlots:[[65,600],[130,630],[195,590],[260,630],[320,600]],
    enemies:[["槍",45,240],["重",230,230],["弓",330,250],["歩",180,110],
             ["騎",300,100]],
    /* 舟着き場は川から離れた側へ広く取る。到着地点（southTo/northTo）は
       川際で、画面高が低い実機ではy換算で川に近づき、大きい部隊が
       入れない帯（clearRad不足）に入って移動不能になるため、実際の
       上陸位置は gimDoAction がこの範囲内の進入可能セルへ寄せる */
    gim:{ ferry:{ south:[110,395,70,95], north:[110,205,70,90],
                  southTo:[145,422], northTo:[145,272] } },
    story:"リーナ「大河です。橋は2本、狭い方と広い方。それと、渡し舟が1艘」<br>" +
          "アレン「舟は1ターンに1隊だけだ。橋で敵を引きつけ、舟で裏へ回す」<br>" +
          "バルド@smile「南岸の弓櫓も使えるぜ。乗れば誰でも弓が撃てる」<br>" +
          "アレン@serious「砦を落とせば川を越えられる。行くぞ」" },
  { id:3, name:"双子の峠", icon:"塔", iconIdx:4, x:295, y:405, mx:55, my:26, labelSide:"above", template:"ch2_3",
    chapter:2, tier:3, deployMax:5, winType:"capture", detour:false,
    enemyFood:290, enemyMen:80, rewardFood:70, rewardMen:60, par:8,
    incomeFood:15, incomeMen:9, objName:"峠の関",
    capFood:320, capMen:150,
    winText:"北の<b>峠の関</b>を制圧／敵全滅／敵の物資切れ",
    loseText:"南の<b>マリティア軍本陣</b>陥落／マリティア軍全滅／物資切れ（撤退も可）",
    guide:["双子の細道",
      "細道はどちらも1隊で封鎖できます。片方を塞いで、残りでもう片方を抜きましょう。\n中央の弓櫓からは、兵種を問わず射撃できます。"],
    trait:"細道2本と中央の弓櫓。片方を少数で塞ぎ、本隊でもう片方を抜く。報酬は弓兵の増員。",
    bases:[CH2_HOME, ["峠の小屋","town",0,0,508,112,82],
           ["北の集落","town",1,278,110,112,82], ch2Goal("峠の関")],
    allySlots:[[70,620],[135,645],[195,600],[255,645],[320,620]],
    enemies:[["槍",85,260],["槍",305,260],["弓",85,120],["弓",305,120],
             ["重",195,170]],
    gim:{},
    story:"バルド「細道が2本。どっちも1隊で塞げる幅だ」<br>" +
          "アレン「片方を塞いで敵を張り付け、残りでもう片方を抜く」<br>" +
          "リーナ「中央の弓櫓から援護します。塞いだ側には敵の交代部隊が来ますよ」<br>" +
          "アレン@serious「兵数を削られすぎるな。関を落として先へ急ぐ」" },
  { id:4, name:"港町ルミナ", icon:"街", iconIdx:2, x:60, y:300, mx:63, my:63, labelSide:"below", template:"ch2_4",
    chapter:2, tier:3, deployMax:5, winType:"evacuate", detour:true,
    recruit:"gares", recruitLv:6,
    enemyFood:300, enemyMen:80, rewardFood:80, rewardMen:40, par:7,
    incomeFood:22, incomeMen:8, objName:"討伐軍本陣",
    capFood:320, capMen:150,
    winText:"避難民3列のうち<b>2列を南東の港へ</b>逃がす／敵全滅／敵の物資切れ",
    loseText:"南の<b>港</b>陥落／避難民が2列未満しか残らない／マリティア軍全滅／物資切れ（撤退も可）",
    guide:["避難民の護衛",
      "緑の避難民は毎ターン港へ向かいます。街角を塞いで道を守りましょう。\n大槌の傭兵ガレスも加勢しています。巨人には彼が有効です。"],
    trait:"避難民の列が港へ向かう。街角を塞いで列を切らせない。港では巨人が暴れている。",
    bases:[["港","castle",0,238,612,104,88],
           ["港町の市場","town",2,150,450,90,70],
           ["西の倉庫","town",0,0,612,104,88], ch2Goal("討伐軍本陣")],
    allySlots:[[180,600],[240,560],[180,320],[260,320],[120,640]],
    enemies:[["歩",30,100],["弓",190,100],["騎",300,100],["槍",30,320],
             ["巨",195,150,{name:"巨人",giant:true,lv:7,atk:4,hpStart:-40}]],
    npcs:[{name:"避難民",x:30,y:495},{name:"避難民",x:80,y:495},
          {name:"避難民",x:130,y:495}],
    gim:{ evacNeed:2, goalRect:[238,612,104,88], npcHp:75, npcMv:86,
          garesAlly:{ x:195, y:255 } },
    story:"リーナ@shock「港町で避難が始まっています。討伐軍が北と西から迫っています」<br>" +
          "アレン「避難民の列を切らせるな。街角を塞いで、港までの道を守る」<br>" +
          "バルド@shock「おい、あれを見ろ。巨人だ！　それと戦ってる大槌の男がいる」<br>" +
          "ガレス@serious「巨人は俺が引き受ける。あんたらは民を逃がしてくれ」<br>" +
          "アレン@serious「助かる。巨人対巨人、任せたぞ」" },
  { id:5, name:"黄金の穀倉", icon:"街", iconIdx:6, x:195, y:300, mx:47, my:42, labelSide:"below", template:"ch2_5",
    chapter:2, tier:3, deployMax:5, winType:"capture",
    enemyFood:310, enemyMen:90, rewardFood:100, rewardMen:40, par:8,
    incomeFood:30, incomeMen:8, objName:"穀倉の館",
    capFood:340, capMen:150,
    winText:"北の<b>穀倉の館</b>を制圧／敵全滅／敵の物資切れ",
    loseText:"南の<b>マリティア軍本陣</b>陥落／マリティア軍全滅／物資切れ（撤退も可）",
    guide:["火計",
      "リーナを選んで「火矢」を使うと、麦畑に着火できます。次のターンから燃えて通れなくなります。\n敵の火矢兵も1か所を狙い、1ターン前に予告します。燃え残った畑の数だけ物資が増えます。"],
    trait:"黄金の麦畑。火で道を消して敵を分断するか、畑を残して物資にするか。",
    bases:[CH2_HOME, ["西の農家","town",0,0,508,112,82],
           ["東の農家","town",1,278,110,112,82], ch2Goal("穀倉の館")],
    allySlots:[[70,620],[140,645],[200,600],[260,645],[320,620]],
    enemies:[["槍",70,130],["重",195,190],["騎",320,130],["弓",200,90,
             {name:"火矢兵",fireArcher:true}],["歩",330,380]],
    gim:{ wheat:[[20,170,100,150],[150,250,100,160],[270,170,100,150],
                 [20,420,100,90]] },
    story:"バルド「見事な麦畑だ。これを焼くのは惜しいぜ」<br>" +
          "リーナ「私の火矢で着火できます。燃えた畑は道を塞ぎます」<br>" +
          "アレン「敵にも火矢兵がいる。狙いは1ターン前に分かるはずだ」<br>" +
          "アレン@serious「いつ、どの道を焼くか。残った畑は物資になる。よく選べ」" },
  { id:6, name:"霧の古戦場", icon:"砦", iconIdx:3, x:330, y:300, mx:35, my:16, labelSide:"above", template:"ch2_6",
    chapter:2, tier:3, deployMax:5, winType:"capture", detour:true,
    enemyFood:290, enemyMen:80, rewardFood:70, rewardMen:50, par:9,
    incomeFood:14, incomeMen:8, objName:"古い砦",
    capFood:320, capMen:150,
    winText:"北の<b>古い砦</b>を制圧／敵全滅／敵の物資切れ",
    loseText:"南の<b>マリティア軍本陣</b>陥落／マリティア軍全滅／物資切れ（撤退も可）",
    guide:["霧",
      "霧の中では、味方の近くにいる敵しか見えません。\n中央の篝火に部隊を入れると、周りの霧が晴れます。固まって進むか、1隊を先に出すか。"],
    trait:"霧に沈む古戦場。近づくまで敵が見えない。中央の篝火で霧が晴れる。報酬は強力な装備。",
    bases:[CH2_HOME, ["西の集落","town",0,0,508,112,82],
           ["東の集落","town",1,278,110,112,82], ch2Goal("古い砦")],
    allySlots:[[70,620],[135,645],[195,600],[255,645],[320,620]],
    enemies:[["歩",60,230],["騎",320,260],["槍",195,250],["弓",100,110],
             ["重",290,110]],
    gim:{ fog:true, bonfire:[195,390] },
    story:"リーナ@serious「霧が濃いです。敵の姿が見えません」<br>" +
          "アレン「中央に篝火がある。あれを取れば周りが見えるはずだ」<br>" +
          "バルド「固まって進むか、誰か1隊を先に出すかだな」<br>" +
          "アレン@serious「古戦場の装備も眠っていると聞く。慎重に進め」" },
  { id:7, name:"潮騒の干潟", icon:"沼", iconIdx:7, x:85, y:190, mx:47, my:78, labelSide:"below", template:"ch2_7",
    chapter:2, tier:3, deployMax:5, winType:"capture", detour:true,
    enemyFood:300, enemyMen:80, rewardFood:80, rewardMen:40, par:9,
    incomeFood:16, incomeMen:8, objName:"灯台",
    capFood:320, capMen:150,
    winText:"北の<b>灯台</b>を制圧／敵全滅／敵の物資切れ",
    loseText:"南の<b>マリティア軍本陣</b>陥落／マリティア軍全滅／物資切れ（撤退も可）",
    guide:["潮の満ち引き",
      "黄の干潟は2ターンごとに現れて消えます。満ちると通れません。\n潮が満ちる前に渡り切るか、敵を中州に取り残しましょう。"],
    trait:"潮で道が変わる干潟。2ターン先の地形を読んで渡る。報酬は海軍の援護。",
    bases:[CH2_HOME, ["浜の集落","town",0,0,508,112,82],
           ["北の集落","town",1,278,110,112,82], ch2Goal("灯台")],
    allySlots:[[70,620],[135,645],[195,600],[255,645],[320,620]],
    enemies:[["槍",85,150],["弓",295,150],["歩",190,335],["騎",120,335],
             ["重",195,100]],
    gim:{ tide:true, dryRects:[[250,200,90,80],[40,390,90,80]] },
    story:"リーナ「干潟は潮で現れて消えます。2ターンごとに地形が変わります」<br>" +
          "アレン「橋はいつでも渡れる。干潟は近道だが、満ちれば塞がれる」<br>" +
          "バルド@smile「敵を中州に取り残せれば、いい足止めになるぜ」<br>" +
          "アレン@serious「灯台を取れば海軍と連絡がつく。潮を読んで進め」" },
  { id:8, name:"水門の谷", icon:"塔", iconIdx:4, x:305, y:190, mx:22, my:33, labelSide:"above", template:"ch2_8",
    chapter:2, tier:3, deployMax:5, winType:"capture", detour:true,
    enemyFood:300, enemyMen:90, rewardFood:80, rewardMen:50, par:9,
    incomeFood:16, incomeMen:9, objName:"水門",
    capFood:320, capMen:150,
    winText:"北の<b>水門</b>を制圧／敵全滅／敵の物資切れ",
    loseText:"南の<b>マリティア軍本陣</b>陥落／マリティア軍全滅／物資切れ（撤退も可）",
    guide:["水門",
      "南岸のレバーに部隊を置いて「水門を開く」と、次のターンに水路跡が川になります。\n水路にいる部隊は大きな損害を受けます。敵を引き込んでから開きましょう。弓櫓も使えます。"],
    trait:"水門を開けると谷が川になる。敵を分断する瞬間を選ぶ。報酬は工兵。",
    bases:[CH2_HOME, ["谷の集落","town",0,60,508,112,82],
           ["北の集落","town",1,218,110,112,82], ch2Goal("水門")],
    allySlots:[[70,620],[135,645],[195,600],[255,645],[320,620]],
    enemies:[["槍",100,250],["歩",195,340],["弓",290,250],["重",195,180],
             ["騎",290,340]],
    gim:{ sluice:{ channel:[60,300,270,90], bridge:[150,295,90,100],
                   lever:[70,405,70,55] } },
    story:"バルド「谷の真ん中が水路跡だ。水門を開けば川に戻るらしい」<br>" +
          "アレン「レバーは南岸にある。開くのは次のターンから効く」<br>" +
          "リーナ「敵を水路に引き込んでから開けば、大打撃を与えられます」<br>" +
          "アレン@serious「味方を巻き込むなよ。水門を制圧して工兵を味方につける」" },
  { id:9, name:"王都の大橋", icon:"橋", iconIdx:2, x:195, y:135, mx:36, my:72, labelSide:"above", template:"ch2_9",
    chapter:2, tier:3, deployMax:5, winType:"reach", boss:true,
    enemyFood:330, enemyMen:110, rewardFood:60, rewardMen:40, par:9,
    incomeFood:20, incomeMen:10, objName:"王都の門",
    capFood:340, capMen:160,
    winText:"どれか1隊が対岸の<b>王都の門</b>に到達／敵全滅／敵の物資切れ",
    loseText:"南の<b>マリティア軍本陣</b>陥落／マリティア軍全滅／物資切れ（撤退も可）",
    guide:["大橋の押し上げ",
      "崩れた塔が橋を2本の狭路に分けています。傷んだ前衛を下げ、後衛と交代しながら線を押し上げましょう。\n敵の増援は3ターンごとに来ます。長引くと不利です。"],
    trait:"幅の広い大橋で正面衝突。交代しながら封鎖線を押し上げる。クラヴィス将軍が橋を守る。",
    bases:[CH2_HOME, ["南岸の集落","town",0,0,560,112,82],
           ["北岸の集落","town",1,278,96,112,82], ch2Goal("王都の門")],
    allySlots:[[120,570],[195,590],[270,570],[155,650],[235,650]],
    enemies:[["重",145,260],["槍",245,260],
             ["将",195,150,{name:"クラヴィス",clavis:true,lv:8,atk:6,
                            hpStart:-60}],
             ["弓",100,100],["弓",290,100]],
    gim:{ goalRect:[135,8,120,72], enemyReinfEvery:3 },
    story:"アレン@serious「王都の大橋だ。対岸の門に1隊でも届けば、道は開ける」<br>" +
          "クラヴィス@serious「来たか、アレン。橋は通さぬ。だが……その目、嘘を言ってはおらぬな」<br>" +
          "リーナ「左岸の弓櫓から援護できます。増援が来る前に押し上げましょう」<br>" +
          "アレン@serious「前衛を交代しながら進め。王都はもう目の前だ」" },
  { id:10, name:"王城前", icon:"城", iconIdx:0, x:195, y:48, mx:25, my:72, labelSide:"below", template:"ch2_10",
    chapter:2, tier:3, deployMax:5, winType:"reach", final:true, boss:true,
    enemyFood:340, enemyMen:120, rewardFood:0, rewardMen:0, par:9,
    incomeFood:24, incomeMen:12, objName:"城門",
    capFood:340, capMen:160, pressure:4,
    winText:"どれか1隊が<b>城門</b>に到達（敵の全滅は不要）／敵の物資切れ",
    loseText:"南の<b>マリティア軍本陣</b>陥落／マリティア軍全滅／物資切れ（撤退も可）",
    guide:["城門への突破",
      "3つの道を塞いで敵を引きつけ、空いた道から1隊を通しましょう。\n全滅させる必要はありません。城門に届けば勝利です。"],
    trait:"敵本隊を抑え、城門へ1隊を届ける。全部を倒さず、道を開ける。",
    bases:[CH2_HOME, ["城下町","town",0,0,508,112,82],
           ["東の集落","town",1,278,200,112,82], ch2Goal("城門")],
    allySlots:[[70,620],[135,645],[195,600],[255,645],[320,620]],
    enemies:[["槍",45,300],["重",195,290],["槍",345,300],
             ["将",195,200,{name:"クラヴィス",clavis:true,lv:9,atk:7,
                            hpStart:-70}],
             ["弓",80,210],["弓",310,210]],
    gim:{ goalRect:[135,8,120,72] },
    story:"アレン@serious「王城だ。城門に1隊届けばいい。全滅させる必要はない」<br>" +
          "クラヴィス@serious「最後の防衛線だ。……アレン、疑いは晴れておらぬ。だが、剣を鈍らせるわけにもいかぬ」<br>" +
          "アレン「分かっています。ですが将軍、民だけは巻き込まないでください」<br>" +
          "クラヴィス@smile「……来い。道は、剣で開けてみせろ」" }
];
NODES_CH2 = NODES_CH2_DEF;
EDGES_CH2 = [[0,1],[1,2],[1,3],[2,4],[2,5],[3,5],[3,6],[4,7],[6,8],
             [5,9],[7,9],[8,9],[9,10]];
NODES_CH2.forEach(function (n) {
  if (n.enemies) n.enemyCount = n.enemies.length;
});

/* ---------- 物語（台詞の核は story.md。必ず通る物語＋寄り道の伏線＋便り） ---------- */
function ch2Line(name, expr, text) { return { name:name, expr:expr, text:text }; }
function ch2Narr(text) { return { narr:text }; }
var CH2_TALK = {
  opening: [
    ch2Narr("エストリア城を制圧したマリティア軍。だが玉座の間に、国王の姿はなかった。"),
    ch2Line("アレン","serious","王妃陛下。国王陛下はどちらに。この裏切りの理由を、直接うかがいたい"),
    ch2Line("王妃リゼット","serious","陛下は城におられません。十日前、フェルラーンへ発たれました"),
    ch2Line("アレン","shock","この戦のさなかに、国を空けたのですか"),
    ch2Line("王妃リゼット","serious","戦が始まる前のことです。……フェルラーンから、急ぎの使者が来たのです"),
    ch2Line("王妃リゼット","serious","第二王子殿下が殺された。疑いは、マリティアから嫁いだ妃にかかっている、と"),
    ch2Line("リーナ","shock","セレーネ様が……王子殿下を？"),
    ch2Line("王妃リゼット","serious","妃は幼い姫を連れて姿を消した。マリティアが匿い、反旗を翻そうとしている。使者はそう告げました"),
    ch2Line("アレン","serious","根も葉もない話です。陛下は信じられたのですか"),
    ch2Line("王妃リゼット","normal","いいえ。長年の盟友を、使者の言葉ひとつで疑うことはできないと"),
    ch2Line("王妃リゼット","serious","真偽を自ら確かめるため、わずかな精鋭だけを連れて発たれたのです"),
    ch2Line("バルド","serious","じゃあ、誰が俺たちを襲えと命じた"),
    ch2Line("王妃リゼット","serious","……わたくしです"),
    ch2Line("王妃リゼット","serious","陛下の出立後、使者は何度も出兵を迫りました。動かなければ、エストリアも共謀とみなして報告すると"),
    ch2Line("王妃リゼット","serious","そこへ、あなた方の軍が国境を越えてきた。南へ兵を出す予定など、こちらにはなかったのに"),
    ch2Line("アレン","shock","お待ちください。我らは、貴国の援軍要請を受けて来たのです"),
    ch2Line("王妃リゼット","shock","援軍の要請……？　そのような書状は、出しておりません"),
    ch2Line("リーナ","shock","では、あの書状は偽物……"),
    ch2Line("王妃リゼット","serious","あなた方は侵攻に見え、わたくしたちは裏切り者に見えた。……取り返しのつかないことをしました"),
    ch2Line("アレン","serious","謝罪は、戦が終わってから受け取ります。今は、誰が仕組んだのかを突き止めねば"),
    ch2Line("セオ","serious","両国に嘘を吹き込んだ者がいます。使者が偽物なら、陛下を待っているのは裁きの場ではなく、刃です"),
    ch2Narr("そのとき、本国からの早馬が駆け込んだ。フェルラーンの討伐軍が、マリティア国境に迫っているという。"),
    ch2Line("アレン","serious","本国も放ってはおけない。……部隊を分ける"),
    ch2Line("セオ","serious","陛下は私が追います。嘘の出どころも、突き止めてみせます"),
    ch2Line("王妃リゼット","serious","陛下を、お願いいたします"),
    ch2Narr("本隊は王都へ、追跡隊は国王のもとへ。第二章「王都への道」が始まる。")
  ],
  after1: [
    ch2Line("アレン","serious","防衛隊を回収できた。敵の目的は聞けたか"),
    ch2Line("防衛隊長","serious","「妃と姫を出せ」とだけ繰り返すのです。理由は一切明かされません"),
    ch2Line("リーナ","shock","妃と姫……セレーネ様と、その娘君のことでしょうか"),
    ch2Line("アレン","serious","第二王子に嫁いだマリティアの姫だ。なぜ討伐軍が母娘を求める"),
    ch2Narr("謎は深まった。だが、立ち止まる時間はない。王都への道を急ぐ。")
  ],
  clavisMeet: [
    ch2Narr("戦いの後、戦場の向こうにフェルラーンの旗が立った。討伐軍の指揮官、クラヴィス将軍である。"),
    ch2Line("クラヴィス将軍","normal","アレンか。王子は死んだ。言い分は剣を置いてから聞く"),
    ch2Line("アレン","shock","王子が……死んだ？　セレーネ様はどうなったのです"),
    ch2Line("クラヴィス将軍","serious","妃と姫は行方知れず。王子殺害の疑いがかかっている。引き渡しが我らの任務だ"),
    ch2Line("アレン","serious","我らは何も知らない。だが、剣は置けない。王都の民が待っている"),
    ch2Line("クラヴィス将軍","serious","ならば、力で通れ。……ただし、民に手を出すな。それが私の軍律だ")
  ],
  letter1: [
    ch2Narr("追跡隊からの便りが届いた。"),
    ch2Line("セオ","serious","国王の一行が通った宿で、身元の分からない兵を見ました"),
    ch2Line("セオ","serious","フェルラーンの紋章は付けていません。引き続き追います")
  ],
  after5: [
    ch2Line("バルド","serious","捕虜にした伝令が、面白いことを言ってるぜ"),
    ch2Line("捕虜の伝令","shock","将軍の元にも、素性の怪しい使者が来ていたのです。命令書を持って"),
    ch2Line("アレン","serious","エストリアにも、フェルラーンにも、同じ使者が……"),
    ch2Line("リーナ","serious","誰かが両国を操っているのですね"),
    ch2Narr("追跡隊からの便りが届いた。"),
    ch2Line("セオ","serious","使者はフェルラーンの者ではありません。名はザハル・メル・ナジャ。言葉に南の訛りがあります"),
    ch2Line("セオ","serious","嘘の出どころは、南にあります")
  ],
  after9: [
    ch2Line("クラヴィス将軍","shock","その偽の使者の話、証はあるのか"),
    ch2Line("アレン","serious","王妃の証言と、追跡隊の報告がある。使者は南の訛りを持っていた"),
    ch2Line("クラヴィス将軍","serious","……南か。命令に背くわけにはいかぬ。だが、疑いを抱えたまま剣は振れぬ"),
    ch2Narr("追跡隊からの便りが届いた。"),
    ch2Line("セオ","serious","国王の足跡が途絶えました。港では、大量の油と鉄を買い集めた者がいます"),
    ch2Line("セオ","serious","何か大きなものが、作られています")
  ],
  detour4: [
    ch2Line("船乗り","shock","雲の中を、帆のある影が動いたんです。空に、ですよ"),
    ch2Line("アレン","serious","空に帆……？　見間違いではないのか"),
    ch2Line("船乗り","serious","港の連中も見てます。あれは船の影じゃなかった")
  ],
  detour6: [
    ch2Narr("古戦場の外れに、焼けた村の跡があった。"),
    ch2Line("リーナ","shock","矢も火矢もないのに、屋根が上から砕けています"),
    ch2Line("アレン","serious","上から……。何が落ちてきたというのだ")
  ],
  detour7: [
    ch2Narr("干潟に打ち上げられた木箱の残骸は焼き焦げていたが、白い獣のような焼き印の一部が見てとれた。"),
    ch2Line("バルド","serious","白い獣の紋章か。どこの国のもんだ？"),
    ch2Line("アレン","serious","これは……獅子？　まさかな……油の匂いがする。積み荷は燃料だったのかもしれない")
  ],
  detour8: [
    ch2Line("水守り","serious","母と幼い娘を、ここに匿ったことがあります"),
    ch2Line("アレン","shock","母と娘……。追っていたのは討伐軍ですか"),
    ch2Line("水守り","serious","追っていたのは、フェルラーンの兵ではなかった"),
    ch2Line("アレン","serious","……ありがとう。その話、忘れない")
  ],
  recruitGares: [
    ch2Line("ガレス","serious","巨人を退けたか。あんたら、民を守るために戦うんだな"),
    ch2Line("ガレス","normal","俺はガレス。大槌のガレスと呼ばれている。重装も巨人も、叩き割るのが仕事だ"),
    ch2Line("ガレス","smile","王都までの道中、雇ってくれないか。金は後払いでいい")
  ],
  endingHigh: [
    ch2Narr("城門を目前に、空が陰った。"),
    ch2Line("セオ","serious","アレン、白獅子に気をつけ――"),
    ch2Narr("便りはそこで切れていた。直後、雲を割って影が落ちた。飛翔船の群れ。白獅子の旗を掲げ、王城へ砲撃を始めた。"),
    ch2Line("アレン","shock","空から……！　あれが、白獅子の正体か"),
    ch2Line("クラヴィス将軍","serious","全軍、剣を引け！　民を逃がす。アレン、撤退を助ける。話は後だ"),
    ch2Narr("砲撃の中で、両軍は共に民を逃がした。国王の安否は、まだ分からない。")
  ],
  endingLow: [
    ch2Narr("城門を目前に、空が陰った。"),
    ch2Line("セオ","serious","アレン、白獅子に気をつけ――"),
    ch2Narr("便りはそこで切れていた。直後、雲を割って影が落ちた。飛翔船の群れ。白獅子の旗を掲げ、王城へ砲撃を始めた。"),
    ch2Line("アレン","shock","空から……！　全軍、散れ！　生き残れ！"),
    ch2Narr("両軍はばらばらに逃げた。アレンは単独で落ち延びた。国王の安否は、まだ分からない。")
  ]
};
/* 戦後物語の割り当て（必ず通る物語・寄り道の伏線・便り）。
   ②か③の後でクラヴィス初対面＋便り1通目。 */
function ch2StoryFor(node) {
  if (!node || node.chapter !== 2) return null;
  var seen = (campaign.ch2 && campaign.ch2.storySeen) || {};
  function once(key, lines) { return seen[key] ? null : { key:key, lines:lines }; }
  if (node.id === 1) return once("after1", CH2_TALK.after1);
  if (node.id === 2 || node.id === 3)
    return once("clavisMeet",
      CH2_TALK.clavisMeet.concat(CH2_TALK.letter1));
  if (node.id === 4) return once("detour4", CH2_TALK.detour4);
  if (node.id === 5) return once("after5", CH2_TALK.after5);
  if (node.id === 6) return once("detour6", CH2_TALK.detour6);
  if (node.id === 7) return once("detour7", CH2_TALK.detour7);
  if (node.id === 8) return once("detour8", CH2_TALK.detour8);
  if (node.id === 9) return once("after9", CH2_TALK.after9);
  return null;
}
function ch2EndingTalk() {
  return campaign.legitimacy >= 60 ? CH2_TALK.endingHigh : CH2_TALK.endingLow;
}
function ch2EndingText() {
  return campaign.legitimacy >= 60 ?
    "クラヴィス将軍が剣を引き、砲撃の中で撤退を助けた。白獅子の旗を掲げる飛翔船の正体と、国王の安否は、第三章へ。" :
    "両軍はばらばらに逃げ、アレンは単独で落ち延びた。白獅子の旗を掲げる飛翔船の正体と、国王の安否は、第三章へ。";
}

/* ---------- 第二章開始と部隊分割 ---------- */
function defaultCh2() {
  return { pursuit:null, storySeen:{}, navy:false, engineers:false,
           archers:false, equip:false };
}
function theoIndex() {
  for (var i = 0; i < ALLY_ROSTER.length; i++)
    if (ALLY_ROSTER[i].name === "セオ") return i;
  return 4;
}
function allenIndex() { return 0; }
function startChapter2(opts) {
  var o = opts || {};
  campaign.chapter = 2;
  campaign.ch2 = defaultCh2();
  campaign.turn = 1;
  campaign.limit = 8;
  campaign.owned = { 0:true };
  campaign.current = 0;
  campaign.selected = 1;
  campaign.intel = {};
  campaign.scouts = {};
  campaign.over = null;
  campaign.unlocked.intent = true;
  campaign.unlocked.reinforce = true;
  /* エストリアの支援で立て直して出発する */
  campaign.food = Math.min(850, campaign.food + 100);
  campaign.men = Math.min(420, campaign.men + 50);
  healRoster(1);
  setChapter(2);
  battleNode = null; battleConcluded = false; battleDeployed = [];
  document.getElementById("campaignEnd").hidden = true;
  document.getElementById("endOverlay").hidden = true;
  document.getElementById("formationOverlay").hidden = true;
  if (o.debug) bgmClearResultHold(); else bgmChapterTransition();
  cancelMarch(); legitPulsePending = 0;
  campaignMsg = "第二章「王都への道」。戦略ターン8以内に王城前へ。" +
    "フェルラーン討伐軍を足止め・突破するほど正統性が上がる。";
  campaignMsgUrgent = true;
  showStrategy();
  if (o.debug) {
    /* デバッグ直行: 追跡隊は既定（セオ・ボルグ・ノア）で即開始。
       バルドは本隊固定なので追跡隊に入れない */
    setPursuit([theoIndex(), 5, 6]);
    updateStrategyUI(); drawStrategy();
    return;
  }
  openTalk(CH2_TALK.opening, "assets/field-castle.webp", "第二章　王都への道", {
    onClose: function () { openPursuitSelect(); }
  });
}
function setPursuit(list) {
  campaign.ch2.pursuit = list.slice();
  var main = availableRosterIndices().filter(function (i) {
    return list.indexOf(i) < 0;
  });
  campaign.deployed = main.slice(0, deployCap());
}
var pursuitPick = [];
/* 部隊分割画面の用途: 通常（第二章開始）／あらすじ再生（見学のみで
   進行に触らない）／デバッグ（追跡隊の選び直し）。再生・デバッグでは
   閉じるための副ボタンを出し、確定時の挙動も切り替える */
var pursuitReplayMode = false, pursuitDebugMode = false;
function openPursuitSelect(opts) {
  var o = opts || {};
  pursuitReplayMode = !!o.replay;
  pursuitDebugMode = !!o.debug;
  pursuitPick = [];
  var sub = document.getElementById("pursuitSubBtn");
  sub.hidden = !(pursuitReplayMode || pursuitDebugMode);
  sub.textContent = pursuitReplayMode ? "あらすじへ戻る" : "閉じる（変更なし）";
  renderPursuitSelect();
  document.getElementById("pursuitOverlay").hidden = false;
}
function closePursuitSelect() {
  document.getElementById("pursuitOverlay").hidden = true;
  document.getElementById("pursuitSubBtn").hidden = true;
  pursuitReplayMode = false;
  pursuitDebugMode = false;
}
function renderPursuitSelect() {
  var theo = theoIndex();
  var html = "<div class='pursuitFixed'>" +
    faceImgHTML(faceKeyForRoster(ALLY_ROSTER[theo]), "セオ", "pursuitFace") +
    "<div><b>セオ</b>（隊長・固定）<br><small>国王を追い、嘘の出どころを探る</small></div></div>" +
    "<p class='pursuitNote'>追跡隊に加える2人を選んでください。" +
    "追跡隊は第二章で出撃できませんが、本隊の半分の経験値が入ります。" +
    "アレン・リーナ・バルドは本隊に残ります。</p><div class='pursuitGrid'>";
  availableRosterIndices().forEach(function (i) {
    /* アレン・リーナ・バルドは本隊固定（台詞と火計に必要） */
    if (i === theo || i === allenIndex() ||
        ALLY_ROSTER[i].name === "リーナ" || ALLY_ROSTER[i].name === "バルド") return;
    var r = ALLY_ROSTER[i];
    var on = pursuitPick.indexOf(i) >= 0;
    html += "<button class='pursuitPick" + (on ? " on" : "") +
      "' data-pursuit='" + i + "' aria-pressed='" + on + "'>" +
      faceImgHTML(faceKeyForRoster(r), r.name, "pursuitFace") +
      "<span><b>" + r.name + "</b><small>" + TYPE[r.kind].label +
      " Lv" + campaign.rosterLv[i] + "</small></span></button>";
  });
  html += "</div>";
  document.getElementById("pursuitBody").innerHTML = html;
  var btn = document.getElementById("pursuitConfirmBtn");
  btn.disabled = pursuitPick.length !== 2;
  btn.textContent = pursuitPick.length !== 2 ?
    "あと" + (2 - pursuitPick.length) + "人選ぶ" :
    pursuitReplayMode ? "あらすじへ戻る" :
    pursuitDebugMode ? "追跡隊を変更する" : "追跡隊を送り出す";
  /* 再生では確定ボタンと副ボタンが同じ「あらすじへ戻る」になるため、
     2人選んだら副ボタンを引っ込める */
  if (pursuitReplayMode)
    document.getElementById("pursuitSubBtn").hidden =
      pursuitPick.length === 2;
}
document.getElementById("pursuitOverlay").addEventListener("click", function (ev) {
  var btn = ev.target.closest ? ev.target.closest("button[data-pursuit]") : null;
  if (!btn) return;
  var i = parseInt(btn.getAttribute("data-pursuit"), 10);
  var at = pursuitPick.indexOf(i);
  if (at >= 0) pursuitPick.splice(at, 1);
  else if (pursuitPick.length < 2) pursuitPick.push(i);
  else { se("error"); return; }
  se("select");
  renderPursuitSelect();
});
document.getElementById("pursuitSubBtn").addEventListener("click", function () {
  var replay = pursuitReplayMode;
  se("cancel");
  closePursuitSelect();
  if (replay && typeof finishStoryReplay === "function") finishStoryReplay();
  else if (typeof debugRefresh === "function") debugRefresh(true);
});
document.getElementById("pursuitConfirmBtn").addEventListener("click", function () {
  if (pursuitPick.length !== 2) return;
  if (pursuitReplayMode) {
    /* あらすじ再生: 選択は見学のみ。進行・編成には触らない */
    se("confirm");
    closePursuitSelect();
    if (typeof finishStoryReplay === "function") finishStoryReplay();
    return;
  }
  if (pursuitDebugMode) {
    setPursuit([theoIndex()].concat(pursuitPick));
    closePursuitSelect();
    se("confirm");
    if (typeof debugSyncAll === "function") {
      debugMsg = "追跡隊を" + campaign.ch2.pursuit.map(function (i) {
        return ALLY_ROSTER[i].name;
      }).join("・") + "に変更した（出撃は本隊" +
        deployedIndices().length + "隊）。";
      debugSyncAll();
    }
    return;
  }
  setPursuit([theoIndex()].concat(pursuitPick));
  document.getElementById("pursuitOverlay").hidden = true;
  se("confirm");
  var names = campaign.ch2.pursuit.map(function (i) {
    return ALLY_ROSTER[i].name;
  }).join("・");
  campaignMsg = "追跡隊（" + names + "）を送り出した。本隊は出撃5隊で王都を目指す。";
  campaignMsgUrgent = true;
  showGuide("ch2start", "王都への道",
    "戦略ターン8以内に王城前へ。最短は5戦、寄り道は全部回れません。\n" +
    "敵を全滅させるより、足止め・突破で勝つほど正統性が上がります。");
  updateStrategyUI(); drawStrategy();
  flushToast();
});

/* ---------- 戦場ギミック ---------- */
var gim = null;
function gimInit(node) {
  gim = null;
  if (node && node.chapter === 3 && typeof ch3GimInit === "function") {
    ch3GimInit(node);
    return;
  }
  if (!node || node.chapter !== 2) return;
  var g = node.gim || {};
  gim = {
    node: node,
    evacNeed: g.evacNeed || 0, escaped: 0, npcTotal: (node.npcs || []).length,
    goalRect: g.goalRect || null,
    ferry: g.ferry || null, ferryUsedTurn: -1, ferryGuard: null,
    wheat: (g.wheat || []).map(function (r) {
      return { rect:r, state:"dry" };   /* dry / pending / burning */
    }),
    pendingFire: [], enemyFireTarget: -1,
    fog: !!g.fog, bonfire: g.bonfire || null, bonfireLit: false,
    tide: !!g.tide, dryRects: g.dryRects || [],
    sluice: g.sluice || null, sluicePending: false, sluiceUsed: false,
    enemyReinfEvery: g.enemyReinfEvery || 0,
    navyUsed: false, bridgeDropped: false
  };
}
function gimRectContains(rect, x, y) {
  return rect && x >= rect[0] && x <= rect[0] + rect[2] &&
    y >= rect[1] * YS && y <= (rect[1] + rect[3]) * YS;
}
function gimGoalContains(u) {
  return gim && gim.goalRect && gimRectContains(gim.goalRect, u.x, u.y);
}
function gimSpawnNpcs(node) {
  if (node && node.chapter === 3 && typeof ch3SpawnNpcs === "function") {
    ch3SpawnNpcs(node);
    return;
  }
  (node.npcs || []).forEach(function (n) {
    var u = mkUnit(0, "歩", n.name, n.x, n.y * YS,
      { lv:5, hpStart:0 });
    u.hp = u.max = (node.gim && node.gim.npcHp) || 100;
    u.atk = 18; u.def = 8;
    u.mv = (node.gim && node.gim.npcMv) || 90;
    u.rg = 70;   /* 半径は兵数から導出（兵100で半径26） */
    u.npc = true; u.done = true; u.noExp = true;
    units.push(u);
  });
  if (node.gim && node.gim.garesAlly && !isRecruited("gares")) {
    var i = recruitIndex("gares"), r = ALLY_ROSTER[i];
    var lv = Math.max(6, campaign.rosterLv[i] || 1);
    var gu = mkUnit(0, r.kind, r.name, node.gim.garesAlly.x,
      node.gim.garesAlly.y * YS,
      { atk:r.atk, def:r.def, hp:r.hp, mv:r.mv, lv:lv,
        skills:{}, classId:null });
    gu.hp = gu.max; gu.noExp = true; gu.guestAlly = true;
    units.push(gu);
  }
  if (gim && gim.ferry) {
    /* 舟を使うと守備の1隊が舟着き場へ戻る */
    var dock = { x:gim.ferry.northTo[0], y:gim.ferry.northTo[1] * YS };
    var foes = units.filter(function (u) {
      return u.team && !u.reinf && u.guardBase == null;
    });
    foes.sort(function (a, b) { return dist(a, dock) - dist(b, dock); });
    gim.ferryGuard = foes[0] || null;
  }
}
function gimVisible(u) {
  if (!gim || !gim.fog || !u.team) return true;
  if (gim.bonfireLit && gim.bonfire &&
      dist(u, { x:gim.bonfire[0], y:gim.bonfire[1] * YS }) <= 280) return true;
  return units.some(function (a) {
    return !a.team && !a.reinf && !a.npc && dist(a, u) <= 180;
  });
}
/* 地形を差し替えて判定・描画を作り直す（火計・潮・水門） */
function gimSetTerrainRect(rect, kind) {
  var poly = scalePolyY(rectPoly(rect[0], rect[1], rect[2], rect[3]), YS);
  var key = poly.join(",");
  for (var i = 0; i < TERRAIN.length; i++) {
    if (TERRAIN[i][1].join(",") === key) { TERRAIN[i][0] = kind; break; }
  }
  buildGrid();
  TO_BASE = BASES.map(function (b) {
    var cells = [];
    for (var k = 0; k < GW * GH; k++)
      if (clear[k] && cellBase[k] === b.id) cells.push(k);
    return distFieldTo(cells);
  });
  renderBG();
  stateVer++;
}
function gimDamageInRect(rect, amount, label) {
  units.slice().forEach(function (u) {
    if (u.reinf || !gimRectContains(rect, u.x, u.y)) return;
    if (gim.sluice && gimRectContains(gim.sluice.bridge, u.x, u.y)) return;
    var dmg = typeof amount === "function" ? amount(u) : amount;
    u.hp -= dmg; u.flash = fxNow();
    addEffect(u.x, u.y - u.r - 8, "-" + dmg,
      u.team ? "#ffd166" : "#ff8a7a", false, { pop:true, ko:u.hp <= 0 });
    if (u.hp <= 0) {
      addEffect(u.x, u.y - 6, "撃破", "#ffffff", true, { pop:true, ko:true });
      units = units.filter(function (o) { return o !== u; });
      if (sel === u) { sel = null; reach = null; }
    }
  });
  if (label) say(label, true);
  stateVer++;
}
function gimIgnite(idx, byEnemy) {
  var w = gim.wheat[idx];
  if (!w || w.state === "burning") return;
  w.state = "burning";
  gimSetTerrainRect(w.rect, "fire");
  se("magic");
  gimDamageInRect(w.rect, 30,
    "麦畑が燃え上がった！ 通路が炎で塞がれた。");
  showCutin({ mini:true, team: byEnemy ? 1 : 0, kicker:"火計",
    title:"麦畑が炎上", sub:"燃えた畑は通れない" });
}
/* 敵ターン開始時: 予告済みの火計を着火し、次の狙いを予告する。
   大橋の増援もここ。 */
function gimEnemyPhaseStart() {
  if (!gim || over) return;
  if (gim.ch3) { ch3EnemyPhaseStart(); return; }
  if (gim.enemyFireTarget >= 0) {
    var t = gim.enemyFireTarget;
    gim.enemyFireTarget = -1;
    gimIgnite(t, true);
    if (checkEnd()) return;
  }
  var archer = units.filter(function (u) { return u.fireArcher; })[0];
  if (archer && gim.wheat.length) {
    var allies = units.filter(function (u) {
      return !u.team && !u.reinf && !u.npc;
    });
    var best = -1, bs = -1;
    gim.wheat.forEach(function (w, i) {
      if (w.state !== "dry") return;
      var cx = w.rect[0] + w.rect[2] / 2, cy = (w.rect[1] + w.rect[3] / 2) * YS;
      var near = allies.filter(function (a) {
        return Math.hypot(a.x - cx, a.y - cy) <= 220;
      }).length;
      if (near > bs) { bs = near; best = i; }
    });
    if (best >= 0) {
      gim.enemyFireTarget = best;
      gim.wheat[best].state = "enemyPending";
      say("敵の火矢兵が麦畑を狙っている。次の敵ターンに着火する！", true);
      se("warn");
    }
  }
  if (gim.enemyReinfEvery && turn % gim.enemyReinfEvery === 0 &&
      !gim.bridgeDropped) {
    var kinds = ["歩", "槍", "弓", "騎"];
    var kind = kinds[(turn / gim.enemyReinfEvery) % kinds.length];
    var spot = { x: 120 + (turn * 37) % 150, y: 60 * YS };
    if (freeSpot(spot, null)) {
      var e = mkUnit(1, kind, enemyNation(), spot.x, spot.y,
        { lv:7, hpStart:-40, atk:1,
          skills:enemySkillsFor(battleNode, 1, kind, false, false) });
      units.push(e);
      addEffect(spot.x, spot.y - 42, "敵増援", "#ffb3a3", false, { pop:true });
      say("敵の増援が対岸に現れた！", true);
      se("reinforce");
      stateVer++;
    }
  }
}
/* 自軍ターン開始時（ターンが進んだ直後）: 火計・水門・潮の確定 */
function gimPlayerTurnStart() {
  if (!gim || over) return;
  if (gim.ch3) { ch3PlayerTurnStart(); return; }
  gim.pendingFire.slice().forEach(function (idx) { gimIgnite(idx, false); });
  gim.pendingFire = [];
  if (checkEnd()) return;
  if (gim.sluicePending) {
    gim.sluicePending = false;
    gim.sluiceUsed = true;
    gimSetTerrainRect(gim.sluice.channel, "water");
    /* 石橋は水の上に残す（地形の重なり順を保つため再適用） */
    gimSetTerrainRect(gim.sluice.bridge, "bridge");
    se("magic");
    gimDamageInRect(gim.sluice.channel, function (u) {
      return Math.max(20, Math.round(u.max * 0.45));
    }, "水門が開いた！ 水路が川になり、流された部隊が大打撃を受けた。");
    showCutin({ mini:true, team:0, kicker:"水門", title:"谷が川になった",
      sub:"石橋だけが渡れる" });
    if (checkEnd()) return;
  }
  if (gim.tide) {
    var dryNow = Math.floor((turn - 1) / 2) % 2 === 0;
    gim.dryRects.forEach(function (r) {
      gimSetTerrainRect(r, dryNow ? "dry" : "water");
    });
    if (!dryNow) {
      gim.dryRects.forEach(function (r) {
        gimDamageInRect(r, 20, null);
        units.slice().forEach(function (u) {
          if (!gimRectContains(r, u.x, u.y)) return;
          /* 満ちた干潟から最寄りの陸へ押し戻す */
          var best = null, bd = 1e18;
          for (var k = 0; k < GW * GH; k++) {
            if (!clear[k]) continue;
            var p = cellPos(k), d = dist(p, u);
            if (d < bd && freeSpot(p, u)) { bd = d; best = p; }
          }
          if (best) { u.x = best.x; u.y = best.y; }
        });
      });
      say("潮が満ちて干潟が消えた！", true);
      se("warn");
    } else {
      say("潮が引いて干潟が現れた。", false);
    }
    if (turn % 2 === 0)
      say("次のターン、潮が" + (dryNow ? "満ちて干潟が消える" :
        "引いて干潟が現れる") + "。", true);
  }
}
/* 友軍NPCの退避移動（自軍フェイズ終了後・敵フェイズ前）。
   退避先は隊ごとに横へ振り分ける。全隊が退避地点の中央を目指すと、
   国境の戦場では西の防衛隊まで広路へ寄って互いの到達地点を塞ぎ合い、
   横移動ばかりで南へ進めず岩帯の北で落とされてしまう。西の隊は
   狭路、残りは広路を通るよう、西から順に退避地点の西寄り・中央・
   東寄りを目指させる（細路1隊・広路2隊）。
   到達地点の空き判定も、同じく逃げる友軍同士は半径の和まで空けなくて
   よい（完全な重なりだけ避ける）。味方・敵との間隔は従来どおり。 */
function gimMoveNpcs() {
  if (gim && gim.ch3) return ch3MoveNpcs();
  if (!gim || !gim.evacNeed) return Promise.resolve();
  var list = units.filter(function (u) { return u.npc; });
  var byX = list.slice().sort(function (a, b) { return a.x - b.x; });
  var chain = Promise.resolve();
  list.forEach(function (u) {
    chain = chain.then(function () {
      if (over || units.indexOf(u) < 0) return;
      var lane = byX.indexOf(u);
      var goal = { x:gim.goalRect[0] +
                     gim.goalRect[2] * (lane + 0.5) / Math.max(1, byX.length),
                   y:(gim.goalRect[1] + gim.goalRect[3] / 2) * YS };
      /* 距離場の起点はレーン範囲内の進入可能セル全部。中心1セルだけを
         起点にすると、画面高が低い実機では中心セルが下端マージン
         （進入不可）に入って距離場が全域到達不能になり、防衛隊が
         同点の走査順＝左上へ逃げてしまう（H460以下で再現） */
      var laneW = gim.goalRect[2] / Math.max(1, byX.length);
      var laneX0 = gim.goalRect[0] + laneW * lane;
      var seeds = [];
      for (var sk = 0; sk < GW * GH; sk++) {
        if (!clear[sk]) continue;
        var sp = cellPos(sk);
        if (sp.x >= laneX0 && sp.x < laneX0 + laneW &&
            gimRectContains(gim.goalRect, sp.x, sp.y)) seeds.push(sk);
      }
      var to = seeds.length ? distFieldTo(seeds) :
        distFieldToPoint(goal.x, goal.y);
      var can = field([cellOf(u.x, u.y)], u.mv, u, true);
      var best = cellOf(u.x, u.y), bs = 1e18;
      for (var k = 0; k < GW * GH; k++) {
        if (can[k] > u.mv) continue;
        var p = cellPos(k);
        if (!gimRectContains(gim.goalRect, p.x, p.y) &&
            !units.every(function (o) {
              return o === u || o.hp <= 0 ||
                dist(p, o) >= (o.npc ? 34 : o.r + u.r + 4);
            })) continue;
        /* 到達不能セル同士は退避地点への直線距離で比べる
           （同点のまま走査順の左上を選ばない） */
        var s = to[k] < 1e9 ? to[k] : 1e7 + dist(p, goal);
        if (s < bs) { bs = s; best = k; }
      }
      return animateMove(u, cellPos(best), true).then(function () {
        if (gimGoalContains(u)) {
          units = units.filter(function (o) { return o !== u; });
          gim.escaped++;
          addEffect(goal.x, goal.y - 30, "退避成功 " + gim.escaped + "/" +
            gim.evacNeed, "#8be28b", true, { pop:true });
          se("confirm");
          say(u.name + "が退避した（" + gim.escaped + "/" +
            gim.evacNeed + "）。", true);
          stateVer++;
        }
        draw();
      });
    });
  });
  return chain.then(function () { checkEnd(); });
}
/* 選択中部隊で使えるギミックボタン */
function gimActionFor(u) {
  if (!gim || !u || u.team || u.npc || u.done || busy || over) return null;
  if (gim.ch3) return ch3ActionFor(u);
  if (gim.ferry && gim.ferryUsedTurn !== turn) {
    if (gimRectContains(gim.ferry.south, u.x, u.y))
      return { id:"ferry", label:"舟で渡る" };
    if (gimRectContains(gim.ferry.north, u.x, u.y))
      return { id:"ferryBack", label:"舟で戻る" };
  }
  if (gim.wheat.length && u.name === "リーナ") {
    for (var i = 0; i < gim.wheat.length; i++) {
      var w = gim.wheat[i];
      if (w.state !== "dry") continue;
      var cx = w.rect[0] + w.rect[2] / 2;
      var cy = (w.rect[1] + w.rect[3] / 2) * YS;
      if (Math.hypot(u.x - cx, u.y - cy) <= 200)
        return { id:"fire", label:"火矢", wheat:i };
    }
  }
  if (gim.sluice && !gim.sluiceUsed && !gim.sluicePending &&
      gimRectContains(gim.sluice.lever, u.x, u.y))
    return { id:"sluice", label:"水門を開く" };
  if (battleNode && battleNode.id === 9 && campaign.ch2 &&
      campaign.ch2.engineers && !gim.bridgeDropped)
    return { id:"bridge", label:"橋を落とす" };
  if (battleNode && battleNode.id === 10 && campaign.ch2 &&
      campaign.ch2.navy && !gim.navyUsed)
    return { id:"navy", label:"海軍砲撃" };
  return null;
}
function gimDoAction(u, act) {
  if (!act) return false;
  if (gim && gim.ch3) return ch3DoAction(u, act);
  if (act.id === "ferry" || act.id === "ferryBack") {
    var to = act.id === "ferry" ? gim.ferry.northTo : gim.ferry.southTo;
    var rect = act.id === "ferry" ? gim.ferry.north : gim.ferry.south;
    var nominal = { x:to[0], y:to[1] * YS };
    /* 上陸位置は舟着き場の範囲内で、この部隊が通常移動で入れる
       セル（clear かつ clearRad が部隊の大きさ分ある）のうち
       到着地点に最も近い所。名目上の到着地点は川際で、画面高が
       低い実機ではy換算で川に近づき、兵数の多い大きい部隊は
       周囲のセル全てが clearRad 不足で進入不可になり、渡った先で
       舟で戻る・待機・補充しかできなくなっていた（H460以下で再現）。
       範囲内に上陸できるセルが無ければ従来どおり塞がり扱い */
    var radNeed = Math.min(u.r - 6, 34), dest = null, bestD = 1e18;
    for (var fk = 0; fk < GW * GH; fk++) {
      if (!clear[fk] || clearRad[fk] < radNeed) continue;
      var fp = cellPos(fk);
      if (!gimRectContains(rect, fp.x, fp.y) || !freeSpot(fp, u)) continue;
      var fd = dist(fp, nominal);
      if (fd < bestD) { bestD = fd; dest = fp; }
    }
    if (!dest) {
      say("対岸の舟着き場が塞がっている。", true); se("error");
      return false;
    }
    gim.ferryUsedTurn = turn;
    u.x = dest.x; u.y = dest.y; u.moved = true;
    addEffect(dest.x, dest.y - u.r - 10, "渡し舟", "#9fd0ff", true,
      { pop:true });
    se("step");
    say(unitTitle(u) + "が舟で対岸へ渡った。守備隊が舟着き場へ戻ってくる。",
      true);
    stateVer++;
    return true;
  }
  if (act.id === "fire") {
    gim.wheat[act.wheat].state = "pending";
    gim.pendingFire.push(act.wheat);
    se("bow");
    say("リーナの火矢が麦畑に放たれた。次のターンから燃えて通れなくなる。",
      true);
    stateVer++;
    return true;
  }
  if (act.id === "sluice") {
    gim.sluicePending = true;
    se("confirm");
    say("水門のレバーを引いた。次のターン、水路跡が川になる。", true);
    stateVer++;
    return true;
  }
  if (act.id === "bridge") {
    gim.bridgeDropped = true;
    se("magic");
    showCutin({ mini:true, team:0, kicker:"工兵", title:"敵側の橋を落とした",
      sub:"敵の増援はもう来ない" });
    say("工兵が敵側の橋を落とした。敵の増援は止まった。", true);
    stateVer++;
    return true;
  }
  if (act.id === "navy") {
    gim.navyUsed = true;
    se("magic");
    showCutin({ mini:true, team:0, kicker:"海軍の援護", title:"艦砲射撃",
      sub:"敵全隊に損害" });
    units.slice().forEach(function (e) {
      if (!e.team || e.reinf) return;
      e.hp -= 28; e.flash = fxNow();
      addEffect(e.x, e.y - e.r - 8, "-28", "#ffd166", false,
        { pop:true, ko:e.hp <= 0 });
      if (e.hp <= 0) units = units.filter(function (o) { return o !== e; });
    });
    say("海軍の砲撃が敵本隊を襲った！", true);
    stateVer++;
    return true;
  }
  return false;
}
/* 移動確定後の判定（篝火・到達） */
function gimAfterMove(u) {
  if (!gim) return;
  if (gim.ch3) { ch3AfterMove(u); return; }
  if (gim.bonfire && !gim.bonfireLit &&
      dist(u, { x:gim.bonfire[0], y:gim.bonfire[1] * YS }) <= 52) {
    gim.bonfireLit = true;
    addEffect(gim.bonfire[0], gim.bonfire[1] * YS - 30, "篝火点火",
      "#ffd166", true, { pop:true });
    se("confirm");
    say("篝火に火が入った。周りの霧が晴れた！", true);
    stateVer++;
  }
}
/* 戦後報酬（寄り道の成果）と正統性の上乗せ。concludeBattle から呼ぶ */
function ch2BattleReward(node, win, overReason) {
  var notes = [];
  if (!win) return notes;
  var c2 = campaign.ch2;
  if (node.id === 3 && !c2.archers) {
    c2.archers = true;
    notes.push("弓兵が増員され、弓兵隊の攻撃+4（第二章の間）");
  }
  if (node.id === 5 && gim) {
    var left = gim.wheat.filter(function (w) {
      return w.state !== "burning";
    }).length;
    var food = left * 35;
    campaign.food += food;
    notes.push("燃え残った麦畑" + left + "か所から物資+" + food);
  }
  if (node.id === 6 && !c2.equip) {
    c2.equip = true;
    notes.push("古戦場の装備を手に入れた（全隊 攻+2・守+2）");
  }
  if (node.id === 7 && !c2.navy) {
    c2.navy = true;
    notes.push("海軍の援護を約束した（王城前で砲撃1回）");
  }
  if (node.id === 8 && !c2.engineers) {
    c2.engineers = true;
    notes.push("工兵が加わった（王都の大橋で橋を落とせる）");
  }
  if (node.id === 4) {
    var a = changeLegitimacy(4, "避難民の護衛");
    if (a) notes.push(legitNote(a, "避難民を守った"));
  }
  if (overReason === "evacuate" || overReason === "reach") {
    var b = changeLegitimacy(5, "足止め・突破");
    if (b) notes.push(legitNote(b, "全滅させずに突破した"));
  }
  return notes;
}
