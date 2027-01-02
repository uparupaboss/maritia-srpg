/* ============================================================
   state.js — 状態管理・データ: マップ／地形／スキル／クラス定義、ゲーム状態、レイアウト状態、キャンペーン状態
   読み込み順は index.html の <script> 順（audio → state →
   render → logic → ui → debug → main）。全ファイルで
   グローバルを共有する classic script。
   ============================================================ */
"use strict";
/* ============================================================
   第一章 裏切りの同盟 — 戦術SRPG試作（部隊制）
   基本設計の約束（基準390x844）:
   - 戦場は画面幅いっぱい・左右余白ゼロ・高さは画面の8割以上、上部2行・下部1段
   - ユニット直径は現在の兵数で決まる（兵150で56px、兵数を絞る・
     減ると小さく、満員で最大68px・フォートレス72px、最小36px）。
     タップ判定半径40px、
     名前ラベルは常時出さず、兵数は丸枠の中。名前・Lvは選択時の情報欄、
     初期配置は両軍最大12隊
   - 戦術マップは1画面完結（スクロールなし）。拠点幅110px以上、道幅48px、
     橋は広路190px（2隊で封鎖）／狭路90px（1隊）、ZOC半径=ユニット半径+22px、
     地形は直径100px以上を目安に大きく少なめ
   - 戦略マップのノード直径52px以上、名前14px、全8ノードが1画面
   - 案内・ブリーフィングは画面いっぱいの大きなウインドウを出し、タップで消す
   世界座標は表示pxそのもの（幅390）。高さは画面に合わせて伸縮し、
   設計高さ700に対する比率YSで地形・拠点・配置のyを換算する。
   ============================================================ */

var W = 390, H = 720;          // 戦場サイズ（表示px。Hは画面高で決まる）
var DESIGN_H = 700;            // 設計高さ
var YS = H / DESIGN_H;         // y方向の換算率
var VW = 390, VH = H;          // 表示ビューポート＝戦場そのもの（1画面完結）
var S = 5;                     // 経路探索グリッド（px）
var GW = Math.ceil(W / S), GH = Math.ceil(H / S);
var TAP_R = 40;                // タップ判定半径
function zocR(u) {
  if (u && u.chanting) return 0;   /* 範囲攻撃の詠唱中は封鎖（ZOC）が消える */
  /* ZOC半径＝ユニット半径+22。円を小さくした分（旧+18）だけ封鎖範囲を
     補い、狭路90pxは1隊・広路190pxは2隊の封鎖を維持する。
     橋・狭路の地の利は橋の上で封鎖をさらに広げる */
  var bonus = (TERRAIN.length && terrainAt(u.x, u.y) === "bridge") ?
    6 * unitSkill(u, "bridge") : 0;
  return u.r + 22 + bonus + (unitFx(u).zoc || 0);
}
var REINF_MAX = 60;           // 増援1隊の最大兵数
var REINF_MV = 118;

/* ---------- 戦術マップの拠点・地形（シナリオごとに差し替え） ---------- */
/* owner: 0=マリティア / 1=エストリア / 2=中立。拠点は幅110px以上・高さ80px前後 */
var BASES = [], TERRAIN = [], SCEN_LABELS = [];
var allyHomeId = 0, enemyHomeId = 6;
/* 戦場の一枚絵背景: ノードに fieldBg（assets/ のWebP、設計390x700の
   2倍780x1400で地形判定に合わせて描いた絵）があるマップだけ、背景を
   その絵に差し替える。地形判定・移動・封鎖は従来のポリゴンのまま。
   絵のないマップと、絵の読み込み前・失敗時は従来の地形ベタ塗り。
   今後マップごとに絵を足す時は、そのノードに fieldBg を書くだけでよい */
var fieldBgSrc = null;        /* 現在の戦場の背景絵（null=ベタ塗り） */
var fieldBgImgs = {};         /* src -> Image（先読みキャッシュ） */
function fieldBgImg(src) {
  if (!src) return null;
  if (!fieldBgImgs[src]) {
    var im = new Image();
    im.onload = function () {
      /* 戦闘中に読み終わったらベタ塗りから絵へ差し替える */
      if (fieldBgSrc === src && BASES.length) {
        renderBG();
        if (screenMode === "tactical") draw();
      }
    };
    im.src = src;
    fieldBgImgs[src] = im;
  }
  return fieldBgImgs[src];
}
/* 背景絵が実際に描ける状態か（読み込み前・失敗時はベタ塗りに落とす） */
function paintedFieldImg() {
  var im = fieldBgSrc ? fieldBgImg(fieldBgSrc) : null;
  return (im && im.complete && im.naturalWidth > 0) ? im : null;
}
function hasPaintedField() { return !!paintedFieldImg(); }
function baseById(id) { return BASES[id]; }
function rectPoly(x, y, w, h) { return [x, y, x + w, y, x + w, y + h, x, y + h]; }
/* 設計座標（390x700）: 南=マリティア本陣、北=目標。左右に街、中央に中立の宿場 */
var BASE_COORDS7 = [
  { poly:rectPoly(128, 620, 134, 80), cx:195, cy:660 },   // 0 マリティア本陣（城）
  { poly:rectPoly(0,   508, 112, 82), cx:56,  cy:549 },   // 1 南西の街
  { poly:rectPoly(278, 508, 112, 82), cx:334, cy:549 },   // 2 南東の街
  { poly:rectPoly(139, 310, 112, 82), cx:195, cy:351 },   // 3 中央の宿場（中立）
  { poly:rectPoly(0,   110, 112, 82), cx:56,  cy:151 },   // 4 北西の街
  { poly:rectPoly(278, 110, 112, 82), cx:334, cy:151 },   // 5 北東の街
  { poly:rectPoly(128, 0,   134, 80), cx:195, cy:40 }     // 6 目標（城）
];
/* 川の戦場は中央が渡河帯になるため中央拠点なし（6拠点） */
var BASE_COORDS6 = [
  { poly:rectPoly(128, 620, 134, 80), cx:195, cy:660 },
  { poly:rectPoly(0,   508, 112, 82), cx:56,  cy:549 },
  { poly:rectPoly(278, 508, 112, 82), cx:334, cy:549 },
  { poly:rectPoly(0,   110, 112, 82), cx:56,  cy:151 },
  { poly:rectPoly(278, 110, 112, 82), cx:334, cy:151 },
  { poly:rectPoly(128, 0,   134, 80), cx:195, cy:40 }
];
function scalePolyY(p, ys) {
  var out = [];
  for (var i = 0; i < p.length; i += 2) out.push(p[i], p[i + 1] * ys);
  return out;
}
function makeBases(names, kinds, owners, coords) {
  return coords.map(function (c, i) {
    var kind = kinds[i];
    return { id:i, name:names[i], short:names[i],
      kind:kind, initOwner:owners[i], owner:owners[i],
      poly:scalePolyY(c.poly, YS), cx:c.cx, cy:c.cy * YS,
      food: kind === "castle" ? 26 : 16, men: kind === "castle" ? 3 : 1 };
  });
}

/* 地形テンプレート（設計座標390x700。多角形マスク、後に書いたものが上書き）
   道幅48px／橋は広路190px・狭路90px／森・池・岩は直径100px以上を大きく少なめに */
function blob(cx, cy, rx, ry) {
  var f = [1, 0.92, 1.05, 0.95, 1, 0.9, 1.04, 0.96], p = [];
  for (var i = 0; i < 8; i++) {
    var a = i * Math.PI / 4 + 0.39;
    p.push(Math.round(cx + Math.cos(a) * rx * f[i]),
           Math.round(cy + Math.sin(a) * ry * f[i]));
  }
  return p;
}
function riverBand(y0, y1) {
  var p = [], x;
  for (x = 0; x <= 390; x += 65) p.push(x, y0 + Math.round(Math.sin(x / 57) * 6));
  for (x = 390; x >= 0; x -= 65) p.push(x, y1 + Math.round(Math.cos(x / 63) * 6));
  return p;
}
/* 共通の街道（幅48）: 縦3本（x=56/195/334）・横3本（y=151/351/549） */
function roads(opts) {
  var o = opts || {}, t = [];
  if (o.left !== false)  t.push(["road", rectPoly(32, 151, 48, 398)]);
  if (o.right !== false) t.push(["road", rectPoly(310, 151, 48, 398)]);
  if (o.center !== false) t.push(["road", rectPoly(171, 80, 48, 540)]);
  if (o.top !== false)    t.push(["road", rectPoly(56, 127, 278, 48)]);
  if (o.mid !== false)    t.push(["road", rectPoly(56, 327, 278, 48)]);
  if (o.bottom !== false) t.push(["road", rectPoly(56, 525, 278, 48)]);
  return t;
}
function terrainRoad() {
  return { labels:[["街道",195,296],["池",56,351],["森 守+10",334,351]],
  terrain: roads().concat([
    ["water", blob(56, 351, 58, 54)],
    ["forest", blob(334, 351, 58, 54)],
    ["forest", blob(195, 151, 56, 40)],
    ["forest", blob(195, 549, 52, 38)]
  ])};
}
function terrainPlain() {
  return { labels:[["森 守+10",56,351],["森 守+10",334,351],["平原",195,296]],
  terrain: roads().concat([
    ["forest", blob(56, 351, 58, 54)],
    ["forest", blob(334, 351, 58, 54)],
    ["forest", blob(195, 151, 56, 40)],
    ["forest", blob(195, 549, 52, 38)]
  ])};
}
function terrainForest() {
  return { labels:[["森林 守+10",195,296]],
  terrain: roads({ left:false, right:false }).concat([
    ["forest", blob(92, 255, 74, 58)], ["forest", blob(298, 255, 74, 58)],
    ["forest", blob(92, 448, 74, 58)], ["forest", blob(298, 448, 74, 58)]
  ])};
}
function terrainMountain() {
  /* 岩の帯（y232-300）に幅90の峠道が2つ。1隊ずつで封鎖できる */
  return { labels:[["峠道：1隊で封鎖",56,266],["山地",195,266],["峠道：1隊で封鎖",334,266]],
  terrain: roads({ center:false }).concat([
    ["road", rectPoly(171, 80, 48, 152)],
    ["road", rectPoly(171, 300, 48, 320)],
    ["rock", rectPoly(0, 232, 11, 68)],
    ["rock", rectPoly(101, 232, 188, 68)],
    ["rock", rectPoly(379, 232, 11, 68)],
    ["forest", blob(56, 448, 54, 46)],
    ["forest", blob(334, 448, 54, 46)]
  ])};
}
function terrainRiver() {
  /* 川（y300-368）: 広い橋190px（2隊で封鎖）・浅瀬70px・狭い橋90px（1隊） */
  return { labels:[["広路：2隊で封鎖",95,334],["浅瀬",230,334],["狭路：1隊で封鎖",334,334]],
  terrain: roads({ mid:false }).concat([
    ["water", riverBand(300, 368)],
    ["bridge", rectPoly(0, 292, 190, 84)],
    ["ford", rectPoly(195, 292, 70, 84)],
    ["bridge", rectPoly(289, 292, 90, 84)],
    ["forest", blob(56, 448, 52, 44)],
    ["forest", blob(334, 448, 52, 44)]
  ])};
}
function terrainWetland() {
  return { labels:[["湿地：移動が遅い",195,296],["池",56,351],["池",334,351]],
  terrain: roads({ left:false, right:false }).concat([
    ["ford", blob(92, 255, 74, 56)], ["ford", blob(298, 255, 74, 56)],
    ["ford", blob(92, 448, 74, 56)], ["ford", blob(298, 448, 74, 56)],
    ["water", blob(56, 351, 52, 46)], ["water", blob(334, 351, 52, 46)]
  ])};
}
function terrainFinal() {
  /* 川（y205-273）: 広い橋190pxと狭い橋90px。中央の宿場は南岸 */
  return { labels:[["広路：2隊で封鎖",95,239],["狭路：1隊で封鎖",334,239]],
  terrain: roads({ center:false }).concat([
    ["road", rectPoly(171, 80, 48, 125)],
    ["road", rectPoly(171, 273, 48, 347)],
    ["water", riverBand(205, 273)],
    ["bridge", rectPoly(0, 197, 190, 84)],
    ["bridge", rectPoly(289, 197, 90, 84)],
    ["forest", blob(56, 448, 52, 44)],
    ["forest", blob(334, 448, 52, 44)],
    ["forest", blob(195, 549, 52, 38)]
  ])};
}
function terrainCanyon() {
  return { labels:[["峡谷の橋：1隊で封鎖",195,239]],
  terrain: roads({ left:false, right:false }).concat([
    ["water", riverBand(205, 273)],
    ["bridge", rectPoly(150, 197, 90, 84)],
    ["rock", blob(78, 351, 64, 52)],
    ["rock", blob(312, 351, 64, 52)]
  ])};
}
var TEMPLATES = { river:terrainRiver, road:terrainRoad, mountain:terrainMountain,
                  plain:terrainPlain, final:terrainFinal, forest:terrainForest,
                  wetland:terrainWetland, canyon:terrainCanyon };

/* ---------- 戦略マップの拠点（第一章 裏切りの同盟：全8ノード） ---------- */
/* 主ルート: 遠征軍野営地→川辺の村→石橋の関→円形要塞→（見張り塔／北の農地）→エストリア城。
   南東の沼地は円形要塞・見張り塔のどちらからも行ける寄り道。
   要素は段階解放（unlock）。 */
var NODES = [
  { id:0, name:"遠征軍野営地", icon:"街", x:82, y:438, template:null,
    incomeFood:35, incomeMen:16,
    trait:"共同遠征のため進軍中、合流するはずだったエストリア軍の攻撃を受け、包囲されたマリティア遠征軍の野営地。退路は断たれた。包囲を突破し、北東のエストリア城を目指す。" },
  { id:1, name:"川辺の村", icon:"街", x:142, y:316, template:"road", tier:1, deployMax:7,
    fieldBg:"assets/field-village.webp",
    enemyCount:3, enemyFood:240, enemyMen:50, rewardFood:120, rewardMen:50, par:6,
    incomeFood:25, incomeMen:9, objName:"川辺の村", capFood:320, capMen:150,
    baseNames:["マリティア軍本陣","西の畑小屋","東の畑小屋","街道の宿場","エストリア前哨","エストリア倉庫","川辺の村"],
    guide:["基本操作",
           "味方をドラッグで移動し、射程内の敵をタップして攻撃します（隣接時はそのまま攻撃可）。\n部隊選択中は敵に「▲有利／▼不利」が出ます。北の村に入れば制圧です。"],
    trait:"川と街道に面した村。北の村を押さえれば、包囲に穴が開く。",
    story:"アレン@shock「同盟軍だったはずのエストリアが、なぜ……」<br>" +
           "リーナ@serious「考えるのは後にしましょう。野営地の糧食は、長くは持ちません」<br>" +
           "アレン@serious「わかっている。まず川辺の村を押さえて、包囲に穴を開ける」<br>" +
           "リーナ「村の人たちが残っています。戸惑っている様子です」<br>" +
           "アレン@serious「家には手を出すな。我々は略奪者ではない」<br>" +
           "リーナ「はい。敵の前哨は三隊。正面を避けて、隙を狙います」<br>" +
           "アレン@serious「行くぞ。ここが帰り道の一歩目だ」" },
  { id:2, name:"石橋の関", icon:"橋", x:80, y:254, template:"river", tier:1, deployMax:7,
    fieldBg:"assets/field-bridge.webp",
    enemyCount:4, enemyFood:260, enemyMen:70, rewardFood:80, rewardMen:50, par:7,
    incomeFood:15, incomeMen:7, objName:"石橋の砦", capFood:320, capMen:150, unlock:"intent",
    baseNames:["マリティア軍本陣","川辺の村","東の集落","エストリア前哨","エストリア倉庫","石橋の砦"],
    guide:["ZOC封鎖と敵の狙い",
           "敵をタップすると、次の狙いが橙の矢印で出ます。\n橋の出口に部隊を置き、赤い破線の円（ZOC）で敵を足止めしましょう。\n※ZOCと相性は部隊選択中のみ表示。"],
    trait:"川に架かる石橋が唯一の渡河路。狭い橋は1隊、広い橋は2隊で封鎖できる。",
    story:"バルド@serious「橋の向こうを見ろ。俺たちの退路を断った部隊だ」<br>" +
           "アレン「渡れる場所は、あの石橋だけか」<br>" +
           "バルド@smile「ああ。だが狭いのは向こうも同じだぜ」<br>" +
           "アレン@serious「橋の出口を塞げば、数の差は生きない」<br>" +
           "バルド@smile「盾を並べて通せんぼか。俺の得意分野だ」<br>" +
           "アレン@serious「敵の動きをよく見ろ。焦って飛び出すな」<br>" +
           "バルド@serious「任せろ。一人も通さねえ」" },
  { id:3, name:"円形要塞", icon:"砦", x:212, y:212, template:"plain", tier:2, deployMax:7,
    fieldBg:"assets/field-fortress.webp",
    enemyCount:5, enemyFood:240, enemyMen:100, rewardFood:100, rewardMen:70, par:7,
    incomeFood:20, incomeMen:12, objName:"円形要塞", capFood:320, capMen:150,
    unlock:"reinforce", pressure:8,
    baseNames:["マリティア軍本陣","西の集落","東の集落","街道の宿場","エストリア前哨","エストリア倉庫","円形要塞"],
    guide:["補充と物資タイマー",
           "傷ついた部隊を選んで「補充」すると、拠点から増援が出撃します。\n合流すれば兵数が回復しますが、増援は狙われやすいため護衛が必要です。物資の残りターンにも注意。"],
    trait:"包囲網の中央に座す円形要塞。物資の減りが速い（維持費+8/ターン）。",
    story:"セオ「あの要塞を落とせば、東にも北にも、南東の沼地へも進めます」<br>" +
           "アレン「敵の包囲の要というわけだな」<br>" +
           "セオ@serious「ひとつ、気になる話があります。村で聞いたのですが」<br>" +
           "アレン「聞かせてくれ」<br>" +
           "セオ「十日ほど前、紋章の付いた使者がエストリア城へ入ったそうです」<br>" +
           "アレン@shock「どこの紋章だ？」<br>" +
           "セオ@serious「……聖フェルラーン。宗主国のものだと」<br>" +
           "アレン@serious「噂だけでは決められない。真意は城で聞く」" },
  { id:4, name:"東の見張り塔", icon:"塔", x:328, y:206, template:"mountain", tier:2, deployMax:7, detour:true,
    fieldBg:"assets/field-watchtower.webp",
    enemyCount:5, enemyFood:240, enemyMen:90, rewardFood:90, rewardMen:60, par:9,
    incomeFood:15, incomeMen:9, objName:"見張り塔", capFood:340, capMen:150,
    baseNames:["マリティア軍本陣","西の集落","峠の小屋","山小屋","エストリア前哨","エストリア倉庫","見張り塔"],
    guide:["地形効果",
           "森（守+10）や城（守+15）に乗ると防御が上がります。\n山や川は入れません。狭い峠道は1隊だけで封鎖できます。"],
    trait:"岩山脈の見張り塔。森や城の地形防御と、狭い峠道の封鎖が活きる東回りの道。",
    story:"リーナ「あの塔に登れば、エストリア城まで見渡せます」<br>" +
           "アレン「敵も、それを知って兵を置いているはずだ」<br>" +
           "リーナ「道は険しく、狭い場所ばかりです」<br>" +
           "アレン@smile「なら、数で押されることはない」<br>" +
           "リーナ「森に入れば守りやすくなります。弓も隠せます」<br>" +
           "アレン@smile「地形を味方につける。案内を頼む」" },
  { id:5, name:"北の農地", icon:"街", x:152, y:138, template:"plain", tier:2, deployMax:7, detour:true,
    fieldBg:"assets/field-farm.webp",
    enemyCount:4, enemyFood:240, enemyMen:90, rewardFood:180, rewardMen:40, par:6,
    incomeFood:35, incomeMen:7, objName:"農地の村", capFood:340, capMen:150,
    baseNames:["マリティア軍本陣","西の農家","東の農家","街道の宿場","エストリア前哨","エストリア倉庫","農地の村"],
    guide:["補給ルート",
           "農地を押さえると物資の収入が大きく増えます。\n補給を厚くしてからエストリア城へ向かう、北回りの安定ルートです。"],
    trait:"北部の農地。押さえれば物資収入が大きく増え、補給を厚くできる北回りの道。",
    story:"バルド@smile「麦だ！　これで腹を空かせずに済むぜ」<br>" +
           "セオ@serious「喜ぶのは早いですよ。ここは民の畑です」<br>" +
           "バルド@smile「わかってる。代金は払うさ。……出世払いでな」<br>" +
           "セオ@serious「徴発が過ぎれば、民の支持を失います」<br>" +
           "バルド@smile「じゃあ、まず敵を追い払って恩を売るか」<br>" +
           "セオ@smile「言い方はともかく、順番は正しいです」" },
  { id:6, name:"南東の沼地", icon:"沼", x:284, y:514, template:"wetland", tier:3, deployMax:7, detour:true, recruit:"gusto",
    fieldBg:"assets/field-swamp.webp",
    enemyCount:4, enemyFood:260, enemyMen:80, rewardFood:70, rewardMen:70, par:8,
    incomeFood:8, incomeMen:6, objName:"沼地の砦", capFood:280, capMen:130,
    baseNames:["マリティア軍本陣","西の集落","沼辺の小屋","渡し場の宿","エストリア前哨","エストリア倉庫","沼地の砦"],
    guide:["沼地",
           "湿地は移動が遅く、持ち込める物資も少なめです。\n短期決戦を心がけ、報酬の予備兵を稼ぎましょう。"],
    trait:"南東の沼地。足場が悪く進軍は遅れ、持ち込める物資も少ない（上限280）。",
    story:"ルグナー「足を取られる。重装には厳しい土地だ」<br>" +
           "アレン「それでも来る価値はあるか？」<br>" +
           "ルグナー「砦にはまとまった兵がいる。味方に引き入れれば大きい」<br>" +
           "アレン@serious「持ち込める物資は少ないぞ」<br>" +
           "ルグナー@serious「長居はできん。浅瀬を避け、最短で叩く」<br>" +
           "アレン@serious「わかった。短期決戦で切り抜ける」" },
  { id:7, name:"エストリア城", icon:"城", x:312, y:80, template:"final", tier:3, deployMax:7, final:true, boss:true,
    fieldBg:"assets/field-castle.webp",
    enemyCount:5, enemyFood:290, enemyMen:100, rewardFood:0, rewardMen:0, par:10,
    guard:true, general:"both", incomeFood:40, incomeMen:20, objName:"エストリア城",
    capFood:380, capMen:170, pressure:6, mod:{ allyAtk:1, allyDef:2 },
    baseNames:["マリティア軍本陣","西の集落","東の集落","街道の宿場","エストリア前哨","エストリア倉庫","エストリア城"],
    guide:["総合戦",
           "橋の封鎖、敵の狙い確認、補充、物資管理、地形効果。\nこれまで覚えたすべてを総動員して、エストリア城を制圧しましょう！"],
    trait:"北東のエストリア城。川と橋の向こうで、ヴォルネイとジャルクが最後の防衛線を張る。",
    story:"アレン@serious「ヴォルネイ！　なぜ同盟を裏切った！」<br>" +
           "ヴォルネイ@smile「……来たか、アレン。野営地で降っていればよかったものを」<br>" +
           "アレン@serious「答えろ。我々は、援軍として呼ばれて来たんだ」<br>" +
           "ヴォルネイ@serious「呼んだ覚えがないと言ったら、どうする」<br>" +
           "リーナ@shock「そんな……。要請の書状は、確かに届きました」<br>" +
           "ジャルク@serious「話はそこまでだ、ヴォルネイ。城門は通さぬ」<br>" +
           "アレン@serious「ならば、通って確かめる。全軍、前へ！」" }
];
var EDGES = [[0,1],[1,2],[2,3],[3,4],[3,5],[3,6],[4,7],[5,7],[4,6]];
/* 章ごとの戦略マップ。第二章のノード・辺は chapter2.js が登録し、
   setChapter で NODES / EDGES を差し替える（idは章内番号） */
var NODES_CH1 = NODES, EDGES_CH1 = EDGES;
var NODES_CH2 = null, EDGES_CH2 = null;
var NODES_CH3 = null, EDGES_CH3 = null;
function chapterOf() {
  return campaign && (campaign.chapter === 2 || campaign.chapter === 3) ?
    campaign.chapter : 1;
}
function enemyNation() {
  if (chapterOf() === 3)
    return campaign.ch3 && campaign.ch3.theoJoined ? "帝国" : "アルシオン";
  return chapterOf() === 2 ? "フェルラーン" : "エストリア";
}
function setChapter(ch) {
  if (ch === 3 && NODES_CH3) { NODES = NODES_CH3; EDGES = EDGES_CH3; }
  else if (ch === 2 && NODES_CH2) { NODES = NODES_CH2; EDGES = EDGES_CH2; }
  else { NODES = NODES_CH1; EDGES = EDGES_CH1; }
}
function finalNode() {
  for (var i = 0; i < NODES.length; i++) if (NODES[i].final) return NODES[i];
  return NODES[NODES.length - 1];
}
/* 検証の基準ルート: 川辺の村(1) → 石橋の関(2) → 円形要塞(3) → エストリア城(7)。
   各戦の初期物資（capFood/capMen・enemyFood/enemyMen）・目安ターン（par）・
   敵Lv（tier）はこのルートで通しクリアできる値を崩さないこと。
   なお接続上、円形要塞からエストリア城へは見張り塔(4)か北の農地(5)を経由する。 */
var BASELINE_ROUTE = [1, 2, 3, 7];
/* 戦術マップの拠点名・種類・所有をノードから補完 */
NODES.forEach(function (n) {
  if (!n.template) return;
  var homeKind = (n.icon === "城" || n.icon === "砦" || n.icon === "関") ? "castle" : "town";
  if (!n.baseNames) n.baseNames = ["マリティア軍本陣","西の集落","東の集落","街道の宿場","エストリア前哨","エストリア倉庫", n.objName || n.name];
  if (n.template === "river") {
    n.baseKinds = ["castle","town","town","town","town", homeKind];
    n.baseOwners = [0,0,0,1,1,1];
  } else {
    n.baseKinds = ["castle","town","town","town","town","town", homeKind];
    n.baseOwners = [0,0,0,2,1,1,1];
  }
});
function nodeAdj(id) {
  var out = [];
  EDGES.forEach(function (e) {
    if (e[0] === id) out.push(e[1]);
    if (e[1] === id) out.push(e[0]);
  });
  return out;
}
/* 戦場背景絵は先読みしておき、出撃直後から絵で表示する */
NODES.forEach(function (n) { if (n.fieldBg) fieldBgImg(n.fieldBg); });

var TERRAIN_DEF = { plain:0, road:0, bridge:0, ford:0, forest:10, town:5, castle:15, water:0, rock:0,
                    wheat:0, tower:10, dry:0, fire:0, field:0, house:0, stones:0 };
var TERRAIN_NAME = { plain:"平地", road:"街道", bridge:"橋", ford:"浅瀬", forest:"森",
                     town:"街", castle:"城", water:"川", rock:"山地",
                     wheat:"麦畑", tower:"弓櫓", dry:"干潟・水路跡", fire:"炎上",
                     field:"田畑", house:"家", stones:"飛び石" };
var TERRAIN_COST = { forest:1.8, ford:1.7, road:0.72, field:1.5 };

function inPoly(x, y, p) {
  var r = false;
  for (var i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    if ((p[i+1] > y) !== (p[j+1] > y) &&
        x < (p[j] - p[i]) * (y - p[i+1]) / (p[j+1] - p[i+1]) + p[i]) r = !r;
  }
  return r;
}
function terrainAt(x, y) {
  var t = "plain";
  for (var i = 0; i < TERRAIN.length; i++)
    if (inPoly(x, y, TERRAIN[i][1])) t = TERRAIN[i][0];
  return t;
}
function baseAt(x, y) {
  for (var i = 0; i < BASES.length; i++)
    if (inPoly(x, y, BASES[i].poly)) return BASES[i];
  return null;
}

/* グリッド構築：地形と「進入可否（川・山地から一定距離）」 */
var grid = [], clear = [], cellBase = [], clearRad = [];
function buildGrid() {
  grid = []; clear = []; cellBase = []; clearRad = [];
  for (var j = 0; j < GH; j++) for (var i = 0; i < GW; i++) {
    var x = i * S + S / 2, y = j * S + S / 2;
    grid.push(terrainAt(x, y));
    var b = baseAt(x, y);
    cellBase.push(b ? b.id : -1);
  }
  function at(x, y) {
    var i = Math.max(0, Math.min(GW - 1, Math.floor(x / S)));
    var j = Math.max(0, Math.min(GH - 1, Math.floor(y / S)));
    return grid[j * GW + i];
  }
  function solid(t) { return t === "water" || t === "rock" || t === "fire" || t === "house"; }
  for (var k = 0; k < GW * GH; k++) {
    var x = (k % GW) * S + S / 2, y = Math.floor(k / GW) * S + S / 2, r = 20;
    var ok = x >= 24 && x <= W - 24 && y >= 24 && y <= H - 24 && !solid(grid[k]);
    for (var a = 0; ok && a < 8; a++)
      ok = !solid(at(x + r * Math.cos(a * Math.PI / 4), y + r * Math.sin(a * Math.PI / 4)));
    clear.push(ok);
  }
  /* 各セルから川・山地までの距離。大きい部隊（兵数が多い）は
     狭い橋・峠道の中央しか通れなくなる */
  var offs = [];
  for (var oj = -10; oj <= 10; oj++) for (var oi = -10; oi <= 10; oi++)
    offs.push([Math.hypot(oi, oj) * S, oi, oj]);
  offs.sort(function (a, b) { return a[0] - b[0]; });
  for (var k2 = 0; k2 < GW * GH; k2++) {
    var ci = k2 % GW, cj = Math.floor(k2 / GW), rad = 50;
    for (var n = 0; n < offs.length; n++) {
      var x2 = ci + offs[n][1], y2 = cj + offs[n][2];
      if (x2 < 0 || y2 < 0 || x2 >= GW || y2 >= GH) continue;
      if (solid(grid[y2 * GW + x2])) { rad = offs[n][0]; break; }
    }
    clearRad.push(rad);
  }
}
function cellPos(k) { return { x: (k % GW) * S + S / 2, y: Math.floor(k / GW) * S + S / 2 }; }
function cellOf(x, y) {
  var i = Math.max(0, Math.min(GW - 1, Math.floor(x / S)));
  var j = Math.max(0, Math.min(GH - 1, Math.floor(y / S)));
  return j * GW + i;
}
function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

/* ---------- 経路探索（Dijkstra。地形コスト、ZOC内は進入で停止） ---------- */
function field(starts, maxCost, unit, useZoc) {
  var d = new Float64Array(GW * GH).fill(1e9);
  var q = [];
  function push(k, v) {
    q.push([v, k]); var i = q.length - 1;
    while (i > 0) { var p = (i - 1) >> 1; if (q[p][0] <= q[i][0]) break;
      var t = q[p]; q[p] = q[i]; q[i] = t; i = p; }
  }
  function pop() {
    var top = q[0], last = q.pop();
    if (q.length) {
      q[0] = last; var i = 0;
      for (;;) {
        var m = i * 2 + 1; if (m >= q.length) break;
        if (m + 1 < q.length && q[m + 1][0] < q[m][0]) m++;
        if (q[i][0] <= q[m][0]) break;
        var t = q[i]; q[i] = q[m]; q[m] = t; i = m;
      }
    }
    return top;
  }
  var startSet = {};
  starts.forEach(function (k) { d[k] = 0; startSet[k] = true; push(k, 0); });
  /* 大きい部隊が入れる幅（clearRad）の下限。開始セル自体がその幅に
     満たない場所（舟の上陸・潮の押し戻し・画面高変更で川際の帯に
     入った等）にいる場合は、下限を開始セルの幅まで緩めて脱出できる
     ようにする。緩めても開始地点より狭い場所へは入れないので、
     狭路の封鎖や大きい部隊の通りにくさは変わらない */
  var radNeed = unit ? Math.min(unit.r - 6, 34) : 0;
  if (unit) starts.forEach(function (k) {
    radNeed = Math.min(radNeed, clearRad[k]);
  });
  /* スキル「突破陣形」（コスト4・装備枠使用）装備中は敵のZOC足止めと
     敵部隊の衝突を受けずに通過できる。味方の衝突は別途受ける。 */
  var pierce = !!(useZoc && unit && unitSkill(unit, "breakthrough"));
  var foes = useZoc ? units.filter(function (e) {
    return e.team !== unit.team && e.hp > 0 && !e.npc &&
      (!pierce || hasLastStand(e));   /* 絶対死守は突破陣形を無効化 */
  }) : [];
  /* ZOC（半径=ユニット半径+22）に入ると移動停止。ZOC内側は通り抜け不可で、
     狭路90pxは1隊、広路190pxは2隊で封鎖できる */
  var zocGrid = null, blockGrid = null, allyBlock = null;
  if (useZoc) {
    /* 味方部隊も移動を塞ぐ（中心近くは通れない）。スキル
       「戦列交代」装備中だけ味方を通過できる。敵は常時通過不可
       （ZOC＋下のblockGrid）。増援隊は合流のため塞がず・塞がれない。
       守る対象の友軍NPC（避難列・担架隊・母娘など）だけは例外で、
       自軍の移動を塞がない。列が狭路・橋を埋めて護衛隊が前に
       出られず、守る対象自身が壁になっていたため（2027-01-02実機）。
       敵側の扱いは従来どおり変えない（NPCにZOCは無く、敵は
       NPCと重なって止まれず、狙い表示・攻撃対象の優先も従来どおり）。
       半径は半径の平均+10: 前列の間隔96pxなら円の隙間（直径64で32px）を
       通り抜けて傷ついた部隊と入れ替えられるが、狭路90の中央に立つ
       味方は通れない（「戦列交代」の価値は残る）。止まれる場所は
       freeSpot（半径の和+4）が別に保証するので重なって止まることはない。
       救済: 開始時点で既に味方と重なっている（円が交わる）場合は、
       この移動では味方同士の重なりは移動を妨げない（味方の封鎖を
       全て外す）。重なったまま止まることは endDrag の freeSpot が防ぎ、
       完全には離れられない場合も endDrag が最も離れた到達セルへ置く。
       重なっていない通常時は従来どおり味方が移動を塞ぐ。 */
    var overlappedAlly = !!(unit && !unit.reinf && units.some(function (o) {
      return o !== unit && o.team === unit.team && !o.reinf && !o.npc &&
        o.hp > 0 && dist(unit, o) < o.r + unit.r;
    }));
    if (unit && !unit.reinf && !unit.npc && !unitSkill(unit, "ghost") && !overlappedAlly) {
      allyBlock = new Uint8Array(GW * GH);
      units.forEach(function (o) {
        if (o === unit || o.team !== unit.team || o.reinf || o.npc ||
            o.hp <= 0) return;
        var r = (o.r + unit.r) / 2 + 10;
        var i0 = Math.max(0, Math.floor((o.x - r) / S)),
            i1 = Math.min(GW - 1, Math.floor((o.x + r) / S));
        var j0 = Math.max(0, Math.floor((o.y - r) / S)),
            j1 = Math.min(GH - 1, Math.floor((o.y + r) / S));
        for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
          var k = j * GW + i;
          if (dist(cellPos(k), o) < r) allyBlock[k] = 1;
        }
      });
    }
    zocGrid = new Uint8Array(GW * GH); blockGrid = new Uint8Array(GW * GH);
    foes.forEach(function (e) {
      var r = zocR(e);
      var i0 = Math.max(0, Math.floor((e.x - r) / S)), i1 = Math.min(GW - 1, Math.floor((e.x + r) / S));
      var j0 = Math.max(0, Math.floor((e.y - r) / S)), j1 = Math.min(GH - 1, Math.floor((e.y + r) / S));
      for (var j = j0; j <= j1; j++) for (var i = i0; i <= i1; i++) {
        var k = j * GW + i, d = dist(cellPos(k), e);
        if (d <= r) zocGrid[k] = 1;
        if (d < r - 1) blockGrid[k] = 1;
      }
    });
  }
  var DIRS = [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
  while (q.length) {
    var cur = pop(), v = cur[0], k = cur[1];
    if (v > d[k]) continue;
    if (useZoc && !startSet[k] && zocGrid[k]) continue; // ZOCに入ったら停止
    var i = k % GW, j = Math.floor(k / GW);
    for (var n = 0; n < 8; n++) {
      var x = i + DIRS[n][0], y = j + DIRS[n][1];
      if (x < 0 || y < 0 || x >= GW || y >= GH) continue;
      var nk = y * GW + x;
      if (!clear[nk]) continue;
      if (unit && !startSet[nk] && clearRad[nk] < radNeed) continue;
      /* 飛び石（第三章⑤）は半径24以下の小隊だけが渡れる */
      if (unit && !startSet[nk] && grid[nk] === "stones" && unit.r > 24) continue;
      if (useZoc && !startSet[nk] && blockGrid[nk]) continue;
      if (allyBlock && !startSet[nk] && allyBlock[nk]) continue;
      var nv = v + S * Math.hypot(DIRS[n][0], DIRS[n][1]) * terrainCostFor(unit, grid[nk]);
      if (nv < d[nk] && nv <= maxCost) { d[nk] = nv; push(nk, nv); }
    }
  }
  return d;
}
function distFieldTo(goals) { return field(goals, 1e8, null, false); }
/* 点までの距離場。起点セルが進入不可（画面端24pxマージンや岩・川の
   際）だと、field() は起点から一歩も広がらず全域が到達不能（1e9）に
   なる。その場で最小セルを選ぶ側は同点の走査順＝左上へ逃げてしまう
   （第二章①で実機の画面高が低いとき防衛隊が左上へ逃げた原因。
   退避地点の中心は設計y670で、H460以下では中心セルもその北隣も
   下端マージン内に入る）。起点は最寄りの進入可能セルに寄せる */
function distFieldToPoint(x, y) {
  var c = cellOf(x, y);
  if (clear[c]) return distFieldTo([c]);
  var best = c, bd = 1e18;
  for (var k = 0; k < GW * GH; k++) {
    if (!clear[k]) continue;
    var p = cellPos(k), d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bd) { bd = d; best = k; }
  }
  return distFieldTo([best]);
}
/* 各拠点までの距離場（AIの進路用。シナリオ読込時に再構築） */
var TO_BASE = [];

function freeSpot(p, self) {
  /* 自軍の操作部隊だけ、守る対象の友軍NPCと重なって止まれる。
     狭路・橋の上で列と同位置に立って封鎖できるようにするため。
     敵・増援・NPC自身・生成位置の判定は従来どおり重なり不可 */
  var escort = !!(self && !self.team && !self.npc && !self.reinf);
  return units.every(function (o) {
    return o === self || o.hp <= 0 ||
      (escort && o.npc && o.team === self.team) ||
      dist(p, o) >= (o.r + (self ? self.r : 20) + 4);
  });
}

/* ---------- 部隊データ ---------- */
/* 兵数 / 攻撃 / 防御 / 移動 / 射程（兵数は従来の1/10表示）
   大きさは兵種・レベルでは決まらない。現在の兵数で決まる
   （radiusForTroops）。レベルは兵数の上限（最大規模）を上げる */
var TYPE = {
  "騎": { hp:150, atk:55, def:17, mv:130, rg:78,  label:"騎馬隊" },
  "歩": { hp:170, atk:48, def:23, mv:92,  rg:78,  label:"歩兵隊" },
  "槍": { hp:160, atk:47, def:26, mv:88,  rg:78,  label:"槍兵隊" },
  "弓": { hp:115, atk:51, def:10, mv:92,  rg:150, label:"弓兵隊" },
  "重": { hp:195, atk:45, def:34, mv:76,  rg:82,  label:"重装隊" },
  "術": { hp:108, atk:64, def:8,  mv:84,  rg:132, label:"魔導隊" },
  "巨": { hp:215, atk:62, def:26, mv:80,  rg:86,  label:"巨人隊" },
  /* 将: クラヴィス専用クラス（2027-01-01決定）。討伐軍を束ねる将軍。
     相性の有利不利なし（歩兵と同じく全て互角）。クラスチェンジ先は
     未定（第三章で仲間になる想定） */
  "将": { hp:165, atk:56, def:21, mv:108, rg:82,  label:"将軍隊" },
  "増": { hp:60,  atk:27, def:5,  mv:REINF_MV, rg:70, label:"増援隊" }
};
/* 将のクラス能力「軍律」の指揮効果: 半径110以内の同軍の他部隊は
   攻撃+3・防御+2。本人には効かない（単体で無双しない）。重複しない。
   敵将（第二章のクラヴィス）にも同値で効く（控えめな値に設定）。
   damageOf と情報欄表示が共通で使う */
var COMMAND_R = 110, COMMAND_ATK = 3, COMMAND_DEF = 2;
function commandAura(u) {
  if (!u || u.kind === "将" || u.reinf) return null;
  for (var i = 0; i < units.length; i++) {
    var o = units[i];
    if (o !== u && o.kind === "将" && o.team === u.team && o.hp > 0 &&
        unitSkill(o, "cc_shogun") && dist(u, o) <= COMMAND_R)
      return { atk: COMMAND_ATK, def: COMMAND_DEF };
  }
  return null;
}
/* レベル・指揮能力: Lvが上がると扱える兵数上限+30（最大規模が上がる）。
   部隊の半径はレベルではなく現在の兵数（HP）で決まる（2027-01-02決定）。
   兵数が多いほど大きく耐久と守備範囲（ZOC）が広いが、場所を取り
   狭路を通りにくい。兵数スライダーで絞れば小さい部隊として出せて
   移動しやすく、ダメージで減れば戦闘中も小さくなり、補充で増えれば
   大きくなる。敵・友軍NPC・増援も同じ規則（増援は兵60で半径23）。
   換算は兵150＝半径28（直径56、従来のLv1）を基準に、兵数が2倍／
   半分で半径±4の対数スケール。兵300で半径32、兵420以上で上限34
   （直径68。フォートレス+2で72）、兵75で半径24、兵38で半径20、
   兵27以下で下限18（直径36）。通常の満員部隊（兵108〜215）は
   半径26〜30で、狭路90pxは1隊・広路190pxは2隊の封鎖が維持される。
   密集陣形は半径-3／段階（下限15＝直径30）でさらに小さくできる */
var LV_STEP = 30;
var RADIUS_MIN = 18, RADIUS_MAX = 34;
function radiusForTroops(hp, skills) {
  var base = Math.round(28 + 4 * Math.log(Math.max(1, hp || 1) / 150) / Math.LN2);
  base = Math.max(RADIUS_MIN, Math.min(RADIUS_MAX, base));
  return Math.max(15, base - 3 * skillRankOf(skills, "compact"));
}
function expNeed(lv) { return 100; }   /* 約5戦でLv6 */
/* 相性: 有利な相手には攻撃+30%（術は防御半分無視で重・槍・巨に有利）。
   逆の組み合わせは不利。歩兵は全て互角 */
var MATCH_STRONG = { "騎":["弓","術"], "槍":["騎"], "弓":["巨"], "術":["重","槍","巨"] };
function matchOf(a, b) {
  if (!a || !b || a.reinf || b.reinf) return 0;
  /* 大槌のガレス: 重装・巨人に特攻（第二章加入） */
  if (a.name === "ガレス" && (b.kind === "重" || b.kind === "巨")) return 1;
  if (b.name === "ガレス" && (a.kind === "重" || a.kind === "巨")) return -1;
  if ((MATCH_STRONG[a.kind] || []).indexOf(b.kind) >= 0) return 1;
  if ((MATCH_STRONG[b.kind] || []).indexOf(a.kind) >= 0) return -1;
  return 0;
}
/* 射程判定はここ1か所（自軍タップ・反撃・敵AI・意図表示・ハイライト共通）。
   中心間距離<=rgだけだと、接触距離（半径の和+4。Lv5同士で68）に
   対して近接兵種のrg78〜86では余裕が小さく、
   敵と接しているのに攻撃できない。接敵保証として、円同士が接する
   〜隙間20pxまでは兵種・Lvを問わず必ず届く。弓・術はrgが大きいので
   従来どおりrgが効く。移動しなくても射程内なら攻撃できる。 */
var CONTACT_GAP = 20;
/* 弓櫓（第二章）: 乗った部隊は兵種を問わず射程175で射撃できる */
var TOWER_RG = 175;
function onTowerAt(x, y) { return TERRAIN.length && terrainAt(x, y) === "tower"; }
function attackReach(a, b) {
  var rg = onTowerAt(a.x, a.y) ? Math.max(a.rg, TOWER_RG) : a.rg;
  return Math.max(rg, a.r + b.r + CONTACT_GAP);
}
function inAttackRange(a, b) { return dist(a, b) <= attackReach(a, b); }
function inAttackRangeFrom(a, p, b) {
  var rg = onTowerAt(p.x, p.y) ? Math.max(a.rg, TOWER_RG) : a.rg;
  return dist(p, b) <= Math.max(rg, a.r + b.r + CONTACT_GAP);
}
/* ---------- スキル（SP制＋装備枠）とクラス能力（別枠） ----------
   レベルアップごとにスキルポイント（SP）+1。編成の「スキル」で
   共通スキル一覧から任意に選び、SPを消費して習得する。
   習得しただけでは発動せず、装備すると発動する。装備枠は初期1つ、
   クラスチェンジするごとに+1（rosterClassCountで数える）。
   クラス専用スキルは「クラス能力」として扱い、クラスチェンジした
   時点でSP消費なしに自動獲得する。SPスキルとは別枠で、装備枠を
   消費せず常時発動する（重装の「絶対死守」も同様）。習得状態は
   rosterSkills に持たず、rosterClass から常に導出する。
   消費SPは skillCost（定義の costs[0]+1）＝2〜5。旧仕様
   （Lv3・5・10で各1スキル）と同程度のペースに合わせた値:
   Lv3で累計2SP（SP2のスキル1つ）、Lv5で4SP、Lv10で9SP
   （SP3のスキル3つ、またはSP2を4つ＋余り1）。
   振り直しで消費SPは全額返る。付け替えは自由。 */
var SP_PER_LV = 1;
var LV_MAX = 20;
/* 共通スキル（SP習得）のカテゴリ。クラス能力は一覧に出さず別表示 */
var SKILL_CATS = ["基本強化", "機動・射程・サイズ", "補給", "地の利", "特殊"];
/* クラスチェンジ: Lv10で兵種ごとに2分岐。装備枠1→2になり、
   クラス特有の技（常時効果）とクラス能力（excl／excl2。SP消費なし・
   別枠・常時発動）を自動獲得する。
   fxは常時効果／クラス能力の共通効果定義 */
var CLASS_CHANGE_LV = 10;
var CLASSES = {
  "騎": [
    { id:"paladin", name:"パラディン", icon:"聖",
      desc:"常時効果「守護」：防御+4、軍の物資消費−2",
      fx:{ def:4, upkeep:2 },
      excl:{ id:"cc_paladin", img:"assets/class-icons/paladin-holy-shield.webp", name:"聖盾の加護", short:"聖盾",
        desc:"防御+3／段階、城・街でさらに防御+4／段階",
        fx:{ def:3, terrainDef:{ castle:4, town:4 } } } },
    { id:"lancer", name:"ランサー", icon:"突",
      desc:"常時効果「突撃」：移動力+6、大きく動いたターンは攻撃+6",
      fx:{ mv:6, charge:6 },
      excl:{ id:"cc_lancer", img:"assets/class-icons/lancer-charge-spear.webp", name:"突撃槍", short:"突槍",
        desc:"攻撃+2／段階、突撃ボーナス+4／段階",
        fx:{ atk:2, charge:4 } } }
  ],
  "歩": [
    { id:"hero", name:"ヒーロー", icon:"勇",
      desc:"常時効果「勇猛」：攻撃+4、経験値+25%",
      fx:{ atk:4, expPct:0.25 },
      excl:{ id:"cc_hero", img:"assets/class-icons/hero-blade.webp", name:"英雄の一撃", short:"英雄",
        desc:"攻撃+3／段階、相性有利ボーナス+10%／段階",
        fx:{ atk:3, match:0.1 } } },
    { id:"guard", name:"ガード", icon:"盾",
      desc:"常時効果「鉄壁」：防御+5、封鎖（ZOC）+6",
      fx:{ def:5, zoc:6 },
      excl:{ id:"cc_guard", img:"assets/class-icons/guard-immovable.webp", name:"不動の構え", short:"不動",
        desc:"防御+3／段階、封鎖（ZOC）+4／段階",
        fx:{ def:3, zoc:4 } } }
  ],
  "弓": [
    { id:"sniper", name:"スナイパー", icon:"狙",
      desc:"常時効果「狙撃」：射程+15、攻撃+2",
      fx:{ rg:15, atk:2 },
      excl:{ id:"cc_sniper", img:"assets/class-icons/sniper-sure-arrow.webp", name:"必中の矢", short:"必中",
        desc:"攻撃+3／段階、巨人・魔導への攻撃さらに+4／段階",
        fx:{ atk:3, vsAtk:{ "巨":4, "術":4 } } } },
    { id:"ranger", name:"レンジャー", icon:"森",
      desc:"常時効果「森歩き」：移動力+8、森の移動が速い",
      fx:{ mv:8, cost:{ forest:-0.5 } },
      excl:{ id:"cc_ranger", img:"assets/class-icons/ranger-forest-archer.webp", name:"森の射手", short:"森射",
        desc:"森で攻撃+5・防御+4／段階",
        fx:{ terrainAtk:{ forest:5 }, terrainDef:{ forest:4 } } } }
  ],
  "重": [
    { id:"general", name:"ジェネラル", icon:"将",
      desc:"常時効果「大将軍」：指揮兵数上限+30、軍の物資消費−3",
      fx:{ max:30, upkeep:3 },
      excl:{ id:"cc_general", img:"assets/class-icons/general-command.webp", name:"大将軍の指揮", short:"指揮",
        desc:"指揮兵数上限+20・攻撃+2・防御+2／段階",
        fx:{ max:20, atk:2, def:2 } },
      excl2:{ id:"cc_laststand_general", img:"assets/class-icons/last-stand.webp", name:"絶対死守", short:"絶守",
        max:1, costs:[3],
        desc:"この部隊の封鎖（ZOC）はスキル「突破陣形」でも通り抜けられない" } },
    { id:"fortress", name:"フォートレス", icon:"城",
      desc:"常時効果「要塞」：防御+6、部隊が少し大きく封鎖に強い",
      fx:{ def:6, r:2 },
      excl:{ id:"cc_fortress", img:"assets/class-icons/fortress-wall.webp", name:"不落の城壁", short:"不落",
        desc:"防御+2／段階、城で防御+6・街で防御+4／段階",
        fx:{ def:2, terrainDef:{ castle:6, town:4 } } },
      excl2:{ id:"cc_laststand_fortress", img:"assets/class-icons/last-stand.webp", name:"絶対死守", short:"絶守",
        max:1, costs:[3],
        desc:"この部隊の封鎖（ZOC）はスキル「突破陣形」でも通り抜けられない" } }
  ],
  "術": [
    { id:"sage", name:"セージ", icon:"賢",
      desc:"常時効果「賢者」：射程+10、経験値+25%",
      fx:{ rg:10, expPct:0.25 },
      excl:{ id:"cc_sage", img:"assets/class-icons/sage-grand-magic.webp", name:"大魔導", short:"大魔",
        desc:"攻撃+5・射程+5／段階",
        fx:{ atk:5, rg:5 } } },
    { id:"warlock", name:"ウォーロック", icon:"呪",
      desc:"常時効果「吸収」：攻撃+5、与えたダメージの15%を自部隊が回復",
      fx:{ atk:5, lifesteal:0.15 },
      excl:{ id:"cc_warlock", img:"assets/class-icons/warlock-life-drain.webp", name:"生命吸収", short:"吸収",
        desc:"攻撃+2／段階、吸収率+15%／段階",
        fx:{ atk:2, lifesteal:0.15 } } }
  ],
  "槍": [
    { id:"dragoon", name:"ドラグーン", icon:"竜",
      desc:"常時効果「竜騎」：移動力+12、騎馬への攻撃+6",
      fx:{ mv:12, vsAtk:{ "騎":6 } },
      excl:{ id:"cc_dragoon", img:"assets/class-icons/dragoon-dragon-spear.webp", name:"竜槍", short:"竜槍",
        desc:"騎馬への攻撃+6／段階、相性有利ボーナス+10%／段階",
        fx:{ vsAtk:{ "騎":6 }, match:0.1 } } },
    { id:"pike", name:"パイク", icon:"壁",
      desc:"常時効果「槍壁」：防御+4、封鎖（ZOC）+6、騎馬からの防御+6",
      fx:{ def:4, zoc:6, vsDef:{ "騎":6 } },
      excl:{ id:"cc_pike", img:"assets/class-icons/pike-phalanx.webp", name:"方陣", short:"方陣",
        desc:"防御+3／段階、橋の上で防御+5／段階",
        fx:{ def:3, terrainDef:{ bridge:5 } } } }
  ],
  "巨": [
    { id:"titan", name:"タイタン", icon:"山",
      desc:"常時効果「巨躯」：防御+4、封鎖（ZOC）+6",
      fx:{ def:4, zoc:6 },
      excl:{ id:"cc_titan", img:"assets/class-icons/titan-earthbreaker.webp", name:"大地砕き", short:"大地",
        desc:"攻撃+3／段階、封鎖（ZOC）+4／段階",
        fx:{ atk:3, zoc:4 } } },
    { id:"behemoth", name:"ベヒーモス", icon:"獣",
      desc:"常時効果「猛進」：移動力+8、大きく動いたターンは攻撃+6",
      fx:{ mv:8, charge:6 },
      excl:{ id:"cc_behemoth", img:"assets/class-icons/behemoth-charge.webp", name:"突進", short:"突進",
        desc:"攻撃+2／段階、突撃ボーナス+4／段階",
        fx:{ atk:2, charge:4 } } }
  ]
};
var CLASS_BY_ID = {};
Object.keys(CLASSES).forEach(function (kind) {
  CLASSES[kind].forEach(function (cl) { cl.kind = kind; CLASS_BY_ID[cl.id] = cl; });
});
function classOf(u) { return u && u.classId ? CLASS_BY_ID[u.classId] : null; }
/* クラス常時効果＋クラス能力（excl／excl2、別枠・常時発動）の効果を合算。
   skills側にクラス能力IDが混ざっていても二重に数えない */
function fxFor(classId, skills) {
  var out = {};
  function add(fx, mult) {
    if (!fx) return;
    Object.keys(fx).forEach(function (k) {
      var v = fx[k];
      if (typeof v === "object") {
        out[k] = out[k] || {};
        Object.keys(v).forEach(function (kk) {
          out[k][kk] = (out[k][kk] || 0) + v[kk] * mult;
        });
      } else {
        out[k] = (out[k] || 0) + v * mult;
      }
    });
  }
  var cl = classId ? CLASS_BY_ID[classId] : null;
  if (cl) {
    add(cl.fx, 1);
    if (cl.excl) add(cl.excl.fx, 1);
    if (cl.excl2) add(cl.excl2.fx, 1);
  }
  if (skills) SKILLS.forEach(function (sk) {
    if (sk.fx && !sk.classId) add(sk.fx, skillRankOf(skills, sk.id));
  });
  return out;
}
function unitFx(u) { return u ? (u._fx || fxFor(u.classId, u.skills)) : {}; }
/* img: スキルアイコン画像（共通はassets/skill-icons/、クラス能力は
   assets/class-icons/）。無いスキルはiconの漢字表示のまま。
   画像を追加したらここにimgを足すだけ。クラス能力の画像は
   CLASSES側のexcl／excl2のimgから引き継ぐ（下のSKILLS生成）。
   円形の縁取りは全種で同じ直径に正規化済み（256px WebP・透過） */
var SKILLS = [
  { id:"atk", icon:"攻", img:"assets/skill-icons/attack-upgrade.webp",
    name:"攻撃強化", short:"攻", cat:"基本強化", max:3,
    costs:[1,2,3], desc:"攻撃+4／段階" },
  { id:"def", icon:"守", img:"assets/skill-icons/defense-upgrade.webp",
    name:"防御強化", short:"守", cat:"基本強化", max:3,
    costs:[1,2,3], desc:"防御+3／段階" },
  { id:"command", icon:"指", img:"assets/skill-icons/command-expansion.webp",
    name:"指揮拡張", short:"指", cat:"基本強化", max:2,
    costs:[2,3], desc:"指揮兵数上限+20／段階（兵数を増やすと部隊も大きくなる）" },
  { id:"move", icon:"速", img:"assets/skill-icons/mobility-upgrade.webp",
    name:"機動強化", short:"速", cat:"機動・射程・サイズ", max:3,
    costs:[1,2,3], desc:"移動力+10／段階" },
  { id:"range", icon:"射", img:"assets/skill-icons/range-extension.webp",
    name:"射程延伸", short:"射", cat:"機動・射程・サイズ", max:3,
    costs:[2,3,4], desc:"攻撃の届く範囲+10／段階" },
  { id:"compact", icon:"密", img:"assets/skill-icons/compact-formation.webp",
    name:"密集陣形", short:"密", cat:"機動・射程・サイズ", max:3,
    costs:[2,2,3],
    desc:"部隊の大きさ−1段階／段階。狭い橋・峠道を通りやすく場所を取らないが、封鎖（ZOC）は狭くなる" },
  { id:"ghost", icon:"交", img:"assets/skill-icons/line-exchange.webp",
    name:"戦列交代", short:"交",
    cat:"機動・射程・サイズ", max:1, costs:[2],
    desc:"味方部隊を通り抜けて移動できる（敵は通り抜けられない。味方と重なって止まることはできない）" },
  { id:"breakthrough", icon:"突", img:"assets/skill-icons/breakthrough-formation.webp",
    name:"突破陣形", short:"突",
    cat:"機動・射程・サイズ", max:1, costs:[4],
    desc:"敵部隊とその封鎖（ZOC）を通り抜けて移動できる（味方は通り抜けられない。敵と重なって止まることはできない）" },
  { id:"supply", icon:"補", img:"assets/skill-icons/supply-coordination.webp",
    name:"補給連携", short:"補", cat:"補給", max:3,
    costs:[1,2,2], desc:"補給部隊（増援）の移動速度+24／段階、合流できる距離も広がる" },
  { id:"frugal", icon:"節", img:"assets/skill-icons/frugality.webp",
    name:"節約", short:"節", cat:"補給", max:2,
    costs:[1,2], desc:"出撃中、軍の物資消費（維持費）−3／段階" },
  { id:"forest", icon:"森", img:"assets/skill-icons/forest-advantage.webp",
    name:"森の地の利", short:"森", cat:"地の利", max:2,
    costs:[1,2], desc:"森で防御+6／段階、森の移動が速くなる" },
  { id:"bridge", icon:"橋", img:"assets/skill-icons/bridge-advantage.webp",
    name:"橋・狭路の地の利", short:"橋", cat:"地の利", max:2,
    costs:[1,2], desc:"橋の上で攻撃+4・防御+6／段階、封鎖（ZOC）が広がり橋の移動も速い" },
  { id:"plain", icon:"原", img:"assets/skill-icons/plains-advantage.webp",
    name:"平原の地の利", short:"原", cat:"地の利", max:2,
    costs:[1,2], desc:"平原・街道で攻撃+3／段階、平原・街道の移動が速くなる" },
  { id:"waterside", icon:"沼", img:"assets/skill-icons/wetland-advantage.webp",
    name:"湿地・浅瀬の地の利", short:"沼", cat:"地の利", max:2,
    costs:[1,2], desc:"浅瀬・湿地で防御+6／段階、浅瀬・湿地の移動が速くなる" },
  { id:"match", icon:"相", img:"assets/skill-icons/matchup-boost.webp",
    name:"相性強化", short:"相", cat:"特殊", max:2,
    costs:[2,3], desc:"相性有利（▲）の攻撃ボーナスが+30%→+45%→+60%になる" },
  { id:"exp", icon:"経", img:"assets/skill-icons/experience-boost.webp",
    name:"経験値アップ", short:"経", cat:"特殊", max:2,
    costs:[1,2], desc:"得る経験値+25%／段階（早くレベルアップする）" }
];
/* クラス能力（旧クラス専用スキル。クラスチェンジでSP消費なしに
   自動獲得し、装備枠とは別枠で常時発動する）。
   重装の両クラスは2つ目に「絶対死守」（突破陣形を無効化）を持つ。
   costsは旧セーブでSP習得していた分の返却換算にだけ使う。 */
Object.keys(CLASSES).forEach(function (kind) {
  CLASSES[kind].forEach(function (cl) {
    [cl.excl, cl.excl2].forEach(function (ex) {
      if (!ex) return;
      SKILLS.push({
        id: ex.id, icon: cl.icon, img: ex.img, name: ex.name, short: ex.short,
        cat: "クラス能力", max: ex.max || 2, costs: ex.costs || [2, 3],
        desc: ex.desc, classId: cl.id, fx: ex.fx
      });
    });
  });
});
/* 将（クラヴィス専用クラス）のクラス能力「軍律」: 将クラス自体が
   持つ能力で、SP消費なし・装備枠とは別枠で常時発動する
   （クラスチェンジ先は未定。敵将の間も、第三章で仲間になってからも
   同じ形で効く）。効果の実体は commandAura / damageOf */
SKILLS.push({
  id: "cc_shogun", icon: "将", img: "assets/class-icons/general-command.webp",
  name: "軍律", short: "軍律", cat: "クラス能力", max: 1, costs: [0],
  desc: "指揮効果：半径110以内の同軍の他部隊は攻撃+3・防御+2（本人には効かない）",
  classId: "shogun", fx: { commandAura: 1 }
});
/* 範囲攻撃（第三章でセオが解禁するクラス能力枠。SP消費なし・別枠。
   敵の帝国魔道士エリートも同じ規則で使う。効果の実体は chapter3.js） */
SKILLS.push({
  id: "cc_area", icon: "範", img: "assets/class-icons/sage-grand-magic.webp",
  name: "範囲攻撃", short: "範囲", cat: "クラス能力", max: 1, costs: [0],
  desc: "地点を指定して詠唱し、次の自軍フェイズ開始時に予告円へ着弾（半径60〜70・中心28／縁14・味方半減）。詠唱中は移動・通常攻撃不可、ZOC消滅、防御低下。クールダウン3ターン",
  classId: "area", fx: {}
});
var SKILL_BY_ID = {};
SKILLS.forEach(function (sk) { SKILL_BY_ID[sk.id] = sk; });
/* 共通スキルの習得に必要なSP（2〜5）。段階は1段階のみ習得できる現行仕様。
   クラス能力はSP消費なし（costsは旧セーブ返却の換算用に残す） */
function skillCost(def) {
  return ((def && def.costs && def.costs[0]) || 1) + 1;
}
function skillRankOf(skills, id) {
  if (!skills) return 0;
  var sk = SKILL_BY_ID[id];
  return Math.max(0, Math.min(sk ? sk.max : 0, skills[id] || 0));
}
function unitSkill(u, id) { return u ? skillRankOf(u.skills, id) : 0; }
/* クラス能力かどうか（SP習得・装備操作の対象外） */
function isClassSkill(def) { return !!(def && def.classId); }
/* そのクラスのクラス能力ID一覧（excl＋excl2） */
function classAbilityIds(classId) {
  if (classId === "shogun") return ["cc_shogun"];
  var cl = classId ? CLASS_BY_ID[classId] : null;
  if (!cl) return [];
  var out = [];
  if (cl.excl) out.push(cl.excl.id);
  if (cl.excl2) out.push(cl.excl2.id);
  return out;
}
/* 基本クラス自体が持つクラス能力（将の「軍律」のみ。
   クラスチェンジ前から別枠・常時発動） */
function baseClassAbilityIds(kind, name) {
  var out = kind === "将" ? ["cc_shogun"] : [];
  /* 範囲攻撃: セオは第三章⑤合流後に解禁。帝国／アルシオン魔道士は常時 */
  if (name === "帝国魔道士" || name === "アルシオン魔道士") out.push("cc_area");
  else if (name === "セオ" && typeof campaign !== "undefined" && campaign &&
           campaign.chapter === 3 && campaign.ch3 && campaign.ch3.theoJoined)
    out.push("cc_area");
  return out;
}
/* 絶対死守（重装のクラス能力・別枠常時発動）: この部隊のZOC/封鎖は
   スキル「突破陣形」でも通り抜けられない */
function hasLastStand(u) {
  return !!(u && (u.classId === "general" || u.classId === "fortress" ||
                  unitSkill(u, "cc_laststand_general") ||
                  unitSkill(u, "cc_laststand_fortress")));
}
/* 消費SP合計。クラス能力はSP消費なしなので数えない
   （旧セーブで習得済みでも、ここで数えない分がそのまま返却になる） */
function skillSpent(skills) {
  var sum = 0;
  SKILLS.forEach(function (sk) {
    if (!sk.classId && skillRankOf(skills, sk.id) > 0) sum += skillCost(sk);
  });
  return sum;
}
/* そのLvまでに獲得したSP累計（Lv1開始時は0、レベルアップごとに+1） */
function spTotalForLv(lv) { return Math.max(0, lv - 1) * SP_PER_LV; }
function spRemainingFor(lv, skills) {
  return Math.max(0, spTotalForLv(lv) - skillSpent(skills));
}
function rosterSkills(i) {
  if (!campaign.rosterSkills) campaign.rosterSkills = [];
  if (!campaign.rosterSkills[i]) campaign.rosterSkills[i] = {};
  return campaign.rosterSkills[i];
}
/* 装備枠: 初期1つ、クラスチェンジするごとに+1。共通スキルは装備中のみ有効
   （クラス能力は別枠で常時発動し、装備枠を消費しない）。
   回数は rosterClassCount に持ち、将来2回目のCCでもそのまま増える */
function rosterClass(i) {
  return campaign.rosterClass && campaign.rosterClass[i] ?
    CLASS_BY_ID[campaign.rosterClass[i]] : null;
}
function classChangeCount(i) {
  if (!campaign) return 0;
  var n = campaign.rosterClassCount ? campaign.rosterClassCount[i] : null;
  if (typeof n !== "number" || isNaN(n)) return rosterClass(i) ? 1 : 0;
  return Math.max(0, Math.floor(n));
}
function equipSlots(i) { return 1 + classChangeCount(i); }
function rosterEquipped(i) {
  if (!campaign.rosterEquipped) campaign.rosterEquipped = [];
  if (!Array.isArray(campaign.rosterEquipped[i])) campaign.rosterEquipped[i] = [];
  return campaign.rosterEquipped[i];
}
/* 装備中スキルID（共通スキルのみ・枠数まで）。旧セーブでクラス能力が
   装備に入っていても、ここで外れて装備枠が空く */
function equippedIds(i) {
  return rosterEquipped(i).filter(function (id) {
    var def = SKILL_BY_ID[id];
    return def && !def.classId && skillRankOf(rosterSkills(i), id) > 0;
  }).slice(0, equipSlots(i));
}
/* 装備中スキルだけを {id:段階} で返す */
function equippedSkills(i) {
  var acquired = rosterSkills(i), out = {};
  equippedIds(i).forEach(function (id) {
    out[id] = skillRankOf(acquired, id);
  });
  return out;
}
/* 実効スキル {id:段階}: 装備中の共通スキル＋クラス能力（別枠・常時発動）。
   戦闘ユニット・表示ステータスはこちらを通す */
function activeSkills(i) {
  var out = equippedSkills(i);
  baseClassAbilityIds(ALLY_ROSTER[i] ? ALLY_ROSTER[i].kind : null,
    ALLY_ROSTER[i] ? ALLY_ROSTER[i].name : null)
    .forEach(function (id) { out[id] = 1; });
  classAbilityIds(campaign && campaign.rosterClass ?
    campaign.rosterClass[i] : null).forEach(function (id) { out[id] = 1; });
  return out;
}
/* SP補填（旧仕様セーブの移行換算＋デバッグ付与。通常プレイでは0。
   デバッグ中は通常セーブへ書かないので、移行分だけがセーブに残る） */
function spBonusOf(i) {
  return campaign && campaign.spBonus ?
    Math.max(0, Math.min(99, campaign.spBonus[i] || 0)) : 0;
}
function rosterSpRemaining(i) {
  return Math.max(0, spTotalForLv(campaign.rosterLv[i]) + spBonusOf(i) -
    skillSpent(rosterSkills(i)));
}
function totalSpRemaining() {
  return availableRosterIndices().reduce(function (a, i) {
    return a + rosterSpRemaining(i);
  }, 0);
}
/* ---------- LEGITIMACY（正統性）ゲージ 0〜100、初期45 ----------
   上昇: 街・城の開放（制圧）／拠点の開放（勝利）／最短制圧ボーナス
   下降: 駐留・補給／兵力配分の徴発／補充要請／敵全滅／敗北・撤退
   クリア時の高さでエンディングと評価ランクが変わる */
var LEGIT_INIT = 45;
var battleLegitDelta = 0, battleCapturedBases = {};
function legitStats() {
  if (!campaign.legitStats) campaign.legitStats = {};
  var st = campaign.legitStats;
  ["liberations","baseCaptures","fastClears","rests","levyMen","levyPenalty",
   "reinforcements","annihilations","defeats","gained","lost"].forEach(function (k) {
    if (typeof st[k] !== "number") st[k] = 0;
  });
  return st;
}
function changeLegitimacy(delta, reason) {
  if (!campaign || !delta) return 0;
  var before = campaign.legitimacy;
  campaign.legitimacy = Math.max(0, Math.min(100, before + delta));
  var actual = campaign.legitimacy - before;
  var st = legitStats();
  if (actual > 0) st.gained += actual; else st.lost += -actual;
  if (screenMode === "tactical") battleLegitDelta += actual;
  updateLegitUI();
  pulseLegitimacy(actual);
  return actual;
}
function legitNote(actual, reason) {
  if (!actual) return "";
  return "LEGITIMACY" + (actual > 0 ? "+" : "") + actual +
    "（" + reason + "・現在" + campaign.legitimacy + "）";
}
function updateLegitUI() {
  if (!campaign) return;
  var lab = document.getElementById("legitLabel");
  if (lab && lab.firstChild)
    lab.firstChild.textContent =
      ["", "第一章", "第二章", "第三章"][chapterOf()] + " LEGIT・正統性 ";
  var v = document.getElementById("legitVal");
  var f = document.getElementById("legitFill");
  if (v) v.textContent = campaign.legitimacy;
  if (f) f.style.width = campaign.legitimacy + "%";
}
/* LEGITIMACY変動の強調。ゲージが見えない場面（戦闘中・窓表示中）では
   増減を溜めて、戦略マップが見えるようになってからまとめて出す */
var legitPulsePending = 0, legitPulseTimer = null, legitPulseClearTimer = null;
function legitBarCovered() {
  if (screenMode !== "strategy") return true;
  var ids = ["titleOverlay", "talkOverlay", "guideBar", "helpOverlay", "manualOverlay",
             "endOverlay", "campaignEnd", "recruitOverlay", "levelUpOverlay",
             "formationOverlay", "skillOverlay", "classOverlay", "debugPanel"];
  for (var i = 0; i < ids.length; i++) {
    var el = document.getElementById(ids[i]);
    if (el && !el.hidden) return true;
  }
  return false;
}
function pulseLegitimacy(actual) {
  if (!actual) return;
  se(actual > 0 ? "legitUp" : "legitDown");
  legitPulsePending += actual;
  if (legitPulseTimer) return;
  var tick = function () {
    legitPulseTimer = null;
    if (!legitPulsePending) return;
    if (legitBarCovered()) {
      legitPulseTimer = setTimeout(tick, 320);
      return;
    }
    var delta = legitPulsePending;
    legitPulsePending = 0;
    var bar = document.getElementById("legitBar");
    var val = document.getElementById("legitVal");
    var dEl = document.getElementById("legitDelta");
    if (!bar || !val || !dEl) return;
    var up = delta > 0;
    dEl.textContent = (up ? "+" : "") + delta;
    dEl.className = up ? "up" : "down";
    val.classList.remove("pop-up", "pop-down");
    bar.classList.remove("glow-up", "glow-down");
    void val.offsetWidth;   /* アニメーションを最初から再生する */
    val.classList.add(up ? "pop-up" : "pop-down");
    bar.classList.add(up ? "glow-up" : "glow-down");
    if (legitPulseClearTimer) clearTimeout(legitPulseClearTimer);
    legitPulseClearTimer = setTimeout(function () {
      dEl.textContent = ""; dEl.className = "";
      val.classList.remove("pop-up", "pop-down");
      bar.classList.remove("glow-up", "glow-down");
    }, 2400);
  };
  legitPulseTimer = setTimeout(tick, 30);
}
function legitimacyEnding() {
  var v = campaign.legitimacy;
  var rank = v >= 85 ? "S" : v >= 70 ? "A" : v >= 55 ? "B" : v >= 40 ? "C" : "D";
  var kind = v >= 70 ? "high" : v >= 40 ? "mid" : "low";
  var title = kind === "high" ? "解放者エンド" :
              kind === "mid" ? "通常エンド" : "征服者エンド";
  var text = kind === "high" ?
    "エストリアの民に支持された解放者として迎えられた。だが裏切りの真意は、まだ城の奥に隠されている。" :
    kind === "mid" ?
    "エストリア城は制圧したが、民衆の支持は半ば。裏切りの真意も、まだ分からない。" :
    "力で城を押さえた征服者として恐れられ、反乱の火種が残った。裏切りの真意は闇の中だ。";
  return { value: v, rank: rank, kind: kind, title: title, text: text };
}
function skillSummary(skills, full) {
  var parts = [];
  SKILLS.forEach(function (sk) {
    var r = skillRankOf(skills, sk.id);
    if (r > 0) parts.push((full ? sk.name : sk.short) + r);
  });
  return parts.join(full ? "・" : " ");
}
/* 地形防御（地の利込み） */
function terrainDefFor(u, t) {
  var d = TERRAIN_DEF[t] || 0;
  if (t === "forest") d += 6 * unitSkill(u, "forest");
  if (t === "bridge") d += 6 * unitSkill(u, "bridge");
  if (t === "ford") d += 6 * unitSkill(u, "waterside");
  var fx = unitFx(u);
  if (fx.terrainDef && fx.terrainDef[t]) d += fx.terrainDef[t];
  return d;
}
/* 地形移動コスト（地の利込み。fieldの経路探索で使う） */
function terrainCostFor(u, t) {
  var c = TERRAIN_COST[t] || 1;
  if (!u) return c;
  if (t === "forest") c = Math.max(1.0, 1.8 - 0.4 * unitSkill(u, "forest"));
  else if (t === "ford") c = Math.max(0.9, 1.7 - 0.4 * unitSkill(u, "waterside"));
  else if (t === "bridge") c = 1 - 0.15 * unitSkill(u, "bridge");
  else if (t === "plain") c = 1 - 0.15 * unitSkill(u, "plain");
  else if (t === "road") c = Math.max(0.55, 0.72 - 0.08 * unitSkill(u, "plain"));
  var fx = unitFx(u);
  if (fx.cost && fx.cost[t]) c = Math.max(0.55, c + fx.cost[t]);
  return c;
}
/* ステータス算出の集約: TYPE・lv・装備スキル・クラス効果（fx）の足し込みは
   ここ1か所だけ。戦闘実値（mkUnit）とUI表示（rosterStats/rosterMax）は
   どちらもこれを通すので、表示と実値がズレない。
   optsは個体補正 {hp, atk, def}（rosterの個体値／敵の補正／node.mod込み）。
   半径rは現在の兵数で決まる。opts.hpNowがあればその兵数、なければ
   満員（maxHp）の半径。増援（増）も同じ規則（兵60で半径23）。 */
function computeUnitStats(kind, lv, skills, classId, opts) {
  var t = TYPE[kind], o = opts || {};
  var fx = fxFor(classId, skills);
  var maxHp = t.hp + (o.hp || 0) + (lv - 1) * LV_STEP +
    20 * skillRankOf(skills, "command") + (fx.max || 0);
  return {
    fx: fx,
    maxHp: maxHp,
    atk: t.atk + (o.atk || 0) + 4 * skillRankOf(skills, "atk") + (fx.atk || 0),
    def: t.def + (o.def || 0) + 3 * skillRankOf(skills, "def") + (fx.def || 0),
    mv:  t.mv + (o.mv || 0) + 10 * skillRankOf(skills, "move") + (fx.mv || 0),
    rg:  t.rg + (o.rg || 0) + 10 * skillRankOf(skills, "range") + (fx.rg || 0),
    r:   radiusForTroops(o.hpNow != null ? o.hpNow : maxHp, skills) + (fx.r || 0)
  };
}
var uid = 1;
function mkUnit(team, kind, name, x, y, opts) {
  var o = opts || {};
  var lv = o.lv || 1;
  var skills = {};
  SKILLS.forEach(function (sk) {
    var r = skillRankOf(o.skills, sk.id);
    if (r > 0) skills[sk.id] = r;
  });
  /* 将のクラス能力「軍律」は自動獲得（別枠・常時発動） */
  baseClassAbilityIds(kind, name).forEach(function (id) { skills[id] = 1; });
  var st = computeUnitStats(kind, lv, skills, o.classId, o);
  var max = st.maxHp;
  var hp = Math.max(1, max + (o.hpStart || 0));
  var unit = {
    id: uid++, team: team, kind: kind, name: name, x: x, y: y,
    hp: hp, max: max,
    atk: st.atk,
    def: st.def,
    lv: lv, exp: o.exp || 0, skills: skills, mergeBonus: 0,
    classId: o.classId || null, turnStart: { x: x, y: y },
    mv: st.mv,
    rg: st.rg,
    done: false, moved: false, reinf: kind === "増", targetId: null, flash: -1e9,
    coinAngle: 0, coinTarget: 0, coinLast: 0,   /* 0=クラスアイコン面 / π=顔グラ面 */
    objective: (o.objective != null ? o.objective : null),
    guardBase: (o.guardBase != null ? o.guardBase : null)
  };
  unit._fx = st.fx;
  /* 半径は現在の兵数から常に導出する（保存値を持たない）。
     ダメージ・補充合流・スライダー配分・レベルアップのどの経路で
     hpが変わっても、次に読んだ時点で新しい大きさになる。
     大きくなって地形・味方に重なった場合の脱出は field() の
     開始セル緩和と味方重なり救済が受ける。旧コードの u.r 代入は
     受け付けない（setterは無視。大きさは兵数で変える） */
  Object.defineProperty(unit, "r", {
    enumerable: true,
    get: function () {
      return radiusForTroops(unit.hp, unit.skills) + (unitFx(unit).r || 0);
    },
    set: function () { /* 半径は兵数から導出。直接代入は無効 */ }
  });
  return unit;
}
function unitTitle(u) {
  if (u.reinf) return (u.team ? enemyNation() : "マリティア") + "増援隊";
  if (u.npc) return u.name;
  return u.name + TYPE[u.kind].label;
}

/* ---------- ゲーム状態 ---------- */
var units = [], turn = 1, sel = null, reach = null, over = null;
var busy = false;
var intentEnemy = null, intentCache = null, stateVer = 0;
var drag = null;
/* UI整理: 詳細表示の状態（常時表示は最小限、詳細は選択・トグルで出す） */
var mapInfoOn = false, selectedBaseId = null;
var enemyDetailOn = false, campDetailOn = false;
var effects = [];
var supply = null;              // {ally:{food,men}, enemy:{food,men}}
/* 画面レイアウト: 戦場・戦略マップとも1画面完結（スクロール・拡大なし）。
   キャンバスはステージいっぱいに広げ、世界座標の幅390がそのまま表示幅になる。
   高さはステージのアスペクトで決まり、地形・配置のyをYS/SYで換算する。 */
var overview = true, cam = { x: 0, y: 0, scale: 1 };
function setZoom() { /* 1画面完結のため拡大切替なし */ }
function centerCamOn() { /* スクロールなし */ }
var SW = 390, SH = 720, SY = SH / 640;   /* 戦略マップ（設計390x640） */
function clampNum(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function fitCanvas(cvEl, designW, designH, stageW, stageH) {
  /* 横幅優先でステージいっぱいに広げる（左右余白ゼロ）。
     高さは横スケール換算で、ステージ高を超える分だけ詰める。
     タップ判定は表示矩形との比率換算なので、詰めてもずれない */
  var scale = stageW / designW;
  cvEl.style.width = stageW + "px";
  cvEl.style.height = Math.min(stageH, Math.round(designH * scale)) + "px";
  var bw = designW * 2, bh = Math.round(designH * 2);
  if (cvEl.width !== bw) cvEl.width = bw;
  if (cvEl.height !== bh) cvEl.height = bh;
  return scale;
}
/* 両対応レイアウトの切替判定（CSSのメディアクエリと同一条件）。
   横画面ではヘルプ・撤退を右パネル（操作ボタン列）へ、拠点情報を
   左パネルへ移し、縦画面では元の位置へ戻す。要素の移動だけなので
   リスナーやゲーム状態はそのまま保たれる。 */
var LANDSCAPE_MQ = "(min-width: 860px) and (min-height: 540px) and (min-aspect-ratio: 5/4)";
var landscapeMode = null;
function applyOrientationLayout() {
  var land = !!(window.matchMedia && window.matchMedia(LANDSCAPE_MQ).matches);
  if (land === landscapeMode) return;
  landscapeMode = land;
  var stratHelp = document.querySelector("#strategyScreen .helpOpenBtn");
  var tacHelp = document.querySelector("#tacticalScreen .helpOpenBtn");
  var retreat = document.getElementById("retreatBtn");
  var nodeInfo = document.getElementById("nodeInfo");
  if (land) {
    document.getElementById("stratCmd").appendChild(stratHelp);
    stratHelp.textContent = "ヘルプ";
    var cmd = document.getElementById("cmd");
    cmd.appendChild(retreat);
    cmd.appendChild(tacHelp);
    tacHelp.textContent = "ヘルプ";
    document.getElementById("strategyScreen").appendChild(nodeInfo);
  } else {
    document.querySelector("#strategyScreen header .row").appendChild(stratHelp);
    stratHelp.textContent = "？";
    var tacRow = document.querySelector("#tacticalScreen header .row");
    tacRow.appendChild(retreat);
    tacRow.appendChild(tacHelp);
    tacHelp.textContent = "？";
    document.getElementById("stratStage").appendChild(nodeInfo);
  }
}
function layout() {
  applyOrientationLayout();
  /* 横長マップ用レイアウトは戦略画面の間だけ効かせる */
  document.body.classList.toggle("ch2-map",
    !!(campaign && (campaign.chapter === 2 || campaign.chapter === 3) &&
       screenMode === "strategy"));
  var wrap = document.getElementById("wrap");
  var st1 = document.getElementById("stage"), st2 = document.getElementById("stratStage");
  /* 表示中ステージの実寸だけを使う（推定値で大きくするとキャンバスが
     はみ出して下部操作バーを覆う） */
  var stageW = Math.max(st1.clientWidth || 0, st2.clientWidth || 0) || wrap.clientWidth || 390;
  var stageH = Math.max(st1.clientHeight || 0, st2.clientHeight || 0) ||
               Math.max(320, (wrap.clientHeight || 844) - 128);
  var oldH = H;
  /* 世界座標の高さはステージの縦横比そのままにする。下限を560にすると
     表示高が低い端末でキャンバスが横に縮んで左右に余白が出たため、
     下限は極端な潰れ防止の260まで下げる（地形・ノード・背景のyは
     YS/SY換算で追随するので、絵とノード・タップ判定はずれない） */
  H = Math.round(clampNum(stageH / (stageW / W), 260, 760));
  VH = H; YS = H / DESIGN_H; GH = Math.ceil(H / S);
  /* 横長マップは、横画面でステージが低くても絵が縦に
     引き伸ばされないよう下限を下げる（第一章は従来どおり260） */
  SH = Math.round(clampNum(stageH / (stageW / SW),
    campaign && (campaign.chapter === 2 || campaign.chapter === 3) ?
      150 : 260, 780));
  SY = SH / 640;
  fitCanvas(document.getElementById("cv"), W, H, stageW, stageH);
  fitCanvas(document.getElementById("stratCv"), SW, SH, stageW, stageH);
  /* 戦闘中に画面高が変わったら、地形・拠点・部隊のyを比率で追随させる */
  if (BASES.length && Math.abs(H - oldH) > 2) {
    var ratio = H / oldH;
    TERRAIN.forEach(function (pair) { pair[1] = scalePolyY(pair[1], ratio); });
    BASES.forEach(function (b) { b.poly = scalePolyY(b.poly, ratio); b.cy *= ratio; });
    SCEN_LABELS.forEach(function (l) { l[2] *= ratio; });
    units.forEach(function (u) {
      u.y *= ratio;
      if (u.prevPos) u.prevPos.y *= ratio;
    });
    effects.forEach(function (ef) { ef.y *= ratio; });
    if (drag) drag.startY *= ratio;
    buildGrid();
    TO_BASE = BASES.map(function (b) {
      var cells = [];
      for (var k = 0; k < GW * GH; k++)
        if (clear[k] && cellBase[k] === b.id) cells.push(k);
      return distFieldTo(cells);
    });
    if (sel && !sel.moved) reach = field([cellOf(sel.x, sel.y)], sel.mv, sel, true);
    renderBG();
  }
  /* 画面高が変わるとノードのy位置も変わるのでカード配置を追随させる */
  if (typeof positionNodeInfo === "function") positionNodeInfo();
}
function relayout() {
  layout();
  if (screenMode === "tactical") draw(); else drawStrategy();
}

/* ---------- キャンペーン（戦略マップ進軍） ---------- */
/* 仲間は全員顔ありの8人（モブの一般部隊は置かない）。
   並びは旧ロスターの先頭5人を保ち、ボルグ（重装）が旧モブ槍の位置、
   ノア・カイが1つずつ繰り上がる（旧セーブ移行は normalizeCampaign 参照）。
   巨人族は後々の種族として温存し、自軍には置かない（敵の巨人は従来どおり）。
   末尾のガストは南東の沼地だけにいる敵隊長で、沼地をクリアすると
   仲間になる加入キャラ（仮名。名前を変える時は
   ここと FACE_BY_NAME のキーを合わせる）。加入前は編成・出撃・集計から
   外し、加入後は青リングの自軍として出撃選択できる（出撃上限7は維持） */
var ALLY_ROSTER = [
  { kind:"騎", name:"アレン",   atk:3 },
  { kind:"重", name:"ルグナー", def:4, hp:15 },
  { kind:"弓", name:"リーナ",   atk:3 },
  { kind:"歩", name:"バルド",   def:3 },
  { kind:"術", name:"セオ",     atk:4 },
  { kind:"重", name:"ボルグ" },
  { kind:"槍", name:"ノア",   def:2 },
  { kind:"騎", name:"カイ",   atk:2 },
  { kind:"歩", name:"ガスト",   atk:2, def:2, recruit:"gusto" },
  /* 第二章・港町ルミナで加入する傭兵（仮名）。能力目安165/50/20/84/78、
     重装・巨人特攻（matchOf）。絵は巨人族デザイン（灰色の肌・赤長髪） */
  { kind:"歩", name:"ガレス",   hp:-5, atk:2, def:-3, mv:-8, recruit:"gares" },
  /* 第三章・第二章終了時LEGITIMACY60以上で参戦する将軍。クラス「将」、
     クラス能力「軍律」。クラスチェンジ先は未定 */
  { kind:"将", name:"クラヴィス", recruit:"clavis" }
];
var RECRUIT_ID = "gusto";
function recruitIndex(id) {
  id = id || RECRUIT_ID;
  for (var i = 0; i < ALLY_ROSTER.length; i++)
    if (ALLY_ROSTER[i].recruit === id) return i;
  return -1;
}
function recruitName(id) { return ALLY_ROSTER[recruitIndex(id)].name; }
function isRecruited(id) {
  return !!(campaign && campaign.recruited &&
            campaign.recruited[id || RECRUIT_ID]);
}
/* 第二章の追跡隊（セオ隊長＋2人）は出撃できない */
function inPursuit(i) {
  if (!campaign || !campaign.ch2 || !campaign.ch2.pursuit) return false;
  if (campaign.chapter === 2) return campaign.ch2.pursuit.indexOf(i) >= 0;
  /* 第三章⑤で合流するまでは追跡隊（セオ＋2人）は出撃できない */
  if (campaign.chapter === 3 && !(campaign.ch3 && campaign.ch3.theoJoined))
    return campaign.ch2.pursuit.indexOf(i) >= 0;
  return false;
}
/* 加入前キャラはロスターに存在しても使えない（編成・出撃・集計の対象外） */
function rosterAvailable(i) {
  var r = ALLY_ROSTER[i];
  return !!r && (!r.recruit || isRecruited(r.recruit));
}
function availableRosterIndices() {
  var out = [];
  ALLY_ROSTER.forEach(function (_, i) { if (rosterAvailable(i)) out.push(i); });
  return out;
}
function availableRosterCount() { return availableRosterIndices().length; }
/* このノードをクリアすると仲間が増えるか（加入済みなら二重加入しない） */
function nodeHasRecruit(node) {
  return !!(node && node.recruit && !isRecruited(node.recruit));
}
/* 顔グラ: 資料シート（senjyutsu-srpg/prototypes/characters）の通常顔・兜を
   assets/faces/ に切り出したもの。USE_FACES=falseで従来の漢字表示に戻る。
   自軍は全員本人、敵モブは兵種別の兜/フード/仮面、巨人は顔あり、
   ボスはヴォルネイ＝近衛騎士、ジャルク＝本人の顔（立ち絵から切り出し）。
   ガストは加入前は敵隊長として赤リング、加入後は自軍として青リング
   （陣営は team で決まる）。 */
var USE_FACES = true;
var FACE_BY_NAME = {
  "アレン":"allen", "バルド":"baldo", "リーナ":"reena", "ルグナー":"lugna",
  "セオ":"theo", "ボルグ":"borg", "ノア":"noa", "カイ":"kai",
  "ガスト":"gusto", "兵士":"mob-soldier",
  "ヴォルネイ":"estria-knight", "ジャルク":"jark",
  "ガレス":"gares", "リゼット":"lizette", "王妃リゼット":"lizette",
  "クラヴィス":"clavis", "クラヴィス将軍":"clavis",
  "巨人":"estria-giant", "防衛隊":"mob-soldier", "防衛隊長":"mob-soldier",
  "避難民":"mob-soldier", "船乗り":"mob-soldier", "水守り":"mob-soldier",
  "伝令兵":"mob-soldier", "捕虜の伝令":"mob-soldier",
  /* 第三章の新規人物（2027-01-02専用絵を作成: セプラス／セレーネ／
     ティアミラ／レオンハルト／ザハル／里長／敗残兵隊長。
     里人モブは汎用4種（里の女／世話役／若い猟師／住民代表）を作成し、
     兜の兵士顔での代用をやめた。他の兵士モブは既存の顔グラで代用） */
  "セプラス":"ceplus", "セレーネ":"selene", "ティアミラ":"tiamira",
  "レオンハルト":"leonhart", "ザハル":"zahar", "ザハル・メル・ナジャ":"zahar",
  "里長":"satocho", "里の女":"mob-woman",
  "里の若者":"mob-hunter", "里の世話役":"mob-matron", "住民":"mob-farmer",
  "住民代表":"mob-farmer", "若い猟師":"mob-hunter", "渡し守の娘":"mob-woman",
  "敗残兵隊長":"haizan", "近衛兵":"mob-soldier",
  "フェルラーン兵":"mob-soldier", "負傷したフェルラーン兵":"mob-soldier",
  "帝国先遣隊兵":"mob-soldier", "敵兵":"mob-soldier",
  "エストリア伝令":"mob-soldier",
  "アルシオン魔道士":"mob-mage", "帝国魔道士":"mob-mage"
};
var FACE_ENEMY_KIND = { "歩":"mob-soldier", "弓":"mob-archer", "重":"mob-armor",
  "術":"mob-mage", "槍":"mob-spear", "騎":"mob-cavalry", "巨":"estria-giant",
  "将":"clavis" };
/* ブリーフィング会話の話者の陣営（顔リング・名前色用）。載っていない話者は自軍 */
var ENEMY_SPEAKERS = { "ヴォルネイ":true, "ジャルク":true,
  "クラヴィス":true, "クラヴィス将軍":true, "巨人":true, "アルシオン魔道士":true, "帝国魔道士":true,
  "帝国先遣隊兵":true, "敵兵":true, "敗残兵隊長":true, "ザハル":true, "ザハル・メル・ナジャ":true };
var faceImgs = {};
function faceImg(key) {
  if (!key) return null;
  if (!faceImgs[key]) {
    var im = new Image();
    im.onload = function () { if (screenMode === "tactical") draw(); };
    im.src = "assets/faces/" + key + ".webp";
    faceImgs[key] = im;
  }
  return faceImgs[key];
}
function faceKeyForUnit(u) {
  if (!USE_FACES || u.reinf) return null;
  if (FACE_BY_NAME[u.name]) return FACE_BY_NAME[u.name];
  if (u.team) return FACE_ENEMY_KIND[u.kind] || null;
  return null;
}
function faceKeyForRoster(r) {
  if (!USE_FACES) return null;
  return FACE_BY_NAME[r.name] || null;
}
function faceImgHTML(key, name, cls) {
  return "<img src='assets/faces/" + key + ".webp' alt='" + name + "'" +
    (cls ? " class='" + cls + "'" : "") + ">";
}
/* ユニット円形画像（2027-01-02承認: シルエット下絵方式で揃えた
   パーティ9人のバスト絵、512×512、青リング焼き込み、円外透過）。
   位置・大きさは承認済みなので、表示側で切り抜き・寄せ直しをしない。
   使うのは味方ユニットの顔面（render.js）と編成の顔ストリップ・
   カード（ui.js）だけ。会話・スキル等の顔グラは従来の assets/faces/。
   ガレス・クラヴィスは円形画像がないので従来表示。
   ガスト加入前（敵）は青リングが合わないので従来の赤リング表示。 */
var UNIT_CIRCLE_KEYS = { "allen":true, "baldo":true, "reena":true,
  "lugna":true, "theo":true, "borg":true, "noa":true, "kai":true,
  "gusto":true };
function unitCircleSrc(key) {
  return UNIT_CIRCLE_KEYS[key] ? "assets/faces/unit/" + key + ".webp" : null;
}
var unitCircleImgs = {};
function unitCircleImg(key) {
  if (!UNIT_CIRCLE_KEYS[key]) return null;
  if (!unitCircleImgs[key]) {
    var im = new Image();
    im.onload = function () { if (screenMode === "tactical") draw(); };
    im.src = unitCircleSrc(key);
    unitCircleImgs[key] = im;
  }
  return unitCircleImgs[key];
}
Object.keys(UNIT_CIRCLE_KEYS).forEach(function (k) { unitCircleImg(k); });
/* 全身立ち絵。顔キー × クラスIDで引く。
   "base" は通常時（クラスチェンジ前・マゼンタ背景から切り抜いた透過WebP）で、
   会話シーン（talk.js）で使う。クラスIDの分はクラスチェンジ後の姿
   （白背景・金枠カード）で、クラス選択画面と編成カードに出る。
   絵が増えたら assets/stand/ に置いてここへ1行足すだけで自動で出る。
   未制作のキャラ／クラスは従来表示のまま。 */
var STAND_ART = {
  "allen": {
    "base": "assets/stand/allen-base.webp",
    "paladin": "assets/stand/allen-paladin.webp",
    "lancer": "assets/stand/allen-lancer.webp"
  },
  "baldo": {
    "base": "assets/stand/baldo-base.webp",
    "hero": "assets/stand/baldo-hero.webp",
    "guard": "assets/stand/baldo-guard.webp"
  },
  "reena": {
    "base": "assets/stand/reena-base.webp",
    "sniper": "assets/stand/reena-sniper.webp",
    "ranger": "assets/stand/reena-ranger.webp"
  },
  "lugna": {
    "base": "assets/stand/lugna-base.webp",
    "general": "assets/stand/lugna-general.webp",
    "fortress": "assets/stand/lugna-fortress.webp"
  },
  "theo": {
    "base": "assets/stand/theo-base.webp",
    "sage": "assets/stand/theo-sage.webp",
    "warlock": "assets/stand/theo-warlock.webp"
  },
  "borg": {
    "base": "assets/stand/borg-base.webp",
    "general": "assets/stand/borg-general.webp",
    "fortress": "assets/stand/borg-fortress.webp"
  },
  "noa": {
    "base": "assets/stand/noa-base.webp",
    "dragoon": "assets/stand/noa-dragoon.webp",
    "pike": "assets/stand/noa-pike.webp"
  },
  "kai": {
    "base": "assets/stand/kai-base.webp",
    "paladin": "assets/stand/kai-paladin.webp",
    "lancer": "assets/stand/kai-lancer.webp"
  },
  "gusto": {
    "base": "assets/stand/gusto-base.webp",
    "hero": "assets/stand/gusto-hero.webp",
    "guard": "assets/stand/gusto-guard.webp"
  }
};
function standArtFor(r, classId) {
  var key = r && faceKeyForRoster(r);
  var byClass = key && STAND_ART[key];
  return (byClass && classId && byClass[classId]) || null;
}
/* 会話専用の全身立ち絵（話者名で引く）。ヴォルネイ・ジャルクと
   モブの伝令兵「兵士」は STAND_ART（自軍ロスター用）には無いため、
   こちらで持つ。 */
var STAND_BY_NAME = {
  "ヴォルネイ": "assets/stand/volney-base.webp",
  "ジャルク": "assets/stand/jark-base.webp",
  "兵士": "assets/stand/maritia-mob-base.webp"
};
/* 会話シーン用：話者名から通常時立ち絵を引く（無ければ null＝顔グラ表示）。
   クラスチェンジ済みでも通常時で統一する（CC立ち絵は白背景カードで、
   会話背景の上に白い四角が浮くため）。 */
function baseStandForName(name) {
  if (STAND_BY_NAME[name]) return STAND_BY_NAME[name];
  var key = FACE_BY_NAME[name];
  var byClass = key && STAND_ART[key];
  return (byClass && byClass.base) || null;
}
/* 会話シーン用の腰上アップ＋表情差分（assets/bust/、透過WebP）。
   表情は normal（通常）/ serious（真剣・威圧）/ shock（驚き、ジャルクは
   激怒、クラヴィスは呆れ顔、ヴォルネイは真剣と同じ絵。
   驚かせる台詞は書かない）/
   smile（笑顔、ヴォルネイは苦笑、ジャルクは嘲笑、
   クラヴィスは歯を見せず口角だけ上がる）。
   伝令兵「兵士」は兜のフェイスガードを上げて顔が見える絵だが、
   表情差分は未作成のため normal のみ。
   差分のない話者・表情は null（talk.js が顔グラ表示にフォールバック） */
var BUST_BY_NAME = {
  "アレン":"allen", "バルド":"baldo", "リーナ":"reena", "ルグナー":"lugna",
  "セオ":"theo", "ボルグ":"borg", "ノア":"noa", "カイ":"kai",
  "ガスト":"gusto", "兵士":"mob",
  "ヴォルネイ":"volney", "ジャルク":"jark",
  "ガレス":"gares", "リゼット":"lizette", "王妃リゼット":"lizette",
  "クラヴィス":"clavis", "クラヴィス将軍":"clavis",
  "巨人":"giant",
  /* 第三章追加分。驚き枠: セレーネ=静かに悲しむ、レオンハルト=苦痛、
     ザハル／敗残兵隊長=呆れ・苛立ち、里長=心配。笑顔枠: ザハルは
     歯を見せず口角のみ */
  "セプラス":"ceplus", "セレーネ":"selene", "ティアミラ":"tiamira",
  "レオンハルト":"leonhart", "ザハル":"zahar", "ザハル・メル・ナジャ":"zahar",
  "里長":"satocho", "敗残兵隊長":"haizan",
  /* 第三章の里人モブ汎用4種（表情差分つき） */
  "里の女":"mob-woman", "渡し守の娘":"mob-woman",
  "里の世話役":"mob-matron",
  "若い猟師":"mob-hunter", "里の若者":"mob-hunter",
  "住民代表":"mob-farmer", "住民":"mob-farmer"
};
var BUST_EXPRS = { normal:true, serious:true, shock:true, smile:true };
/* 通常絵のみ表示するキー。mob／giant は表情差分未作成。
   selene は 2027-01-02 描き直し版の表情差分（serious／shock／smile）が
   通常絵と重ねると頭が大きくずれる（頭頂48〜52px上）未修正のため、
   ユーザー指示で差分へのリンクを外した。通常絵のタッチは承認済みなので
   通常絵だけ残し、表情指定時は通常絵を表示する。差分画像ファイル自体は
   assets/bust/selene-{serious,shock,smile}.webp に保持。修正後に
   この selene を外せば差分表示に戻る */
var BUST_NORMAL_ONLY = { mob:true, giant:true, selene:true };
function bustForName(name, expr) {
  var key = BUST_BY_NAME[name];
  if (!key) return null;
  if (!BUST_EXPRS[expr] ||
      (BUST_NORMAL_ONLY[key] && expr !== "normal")) expr = "normal";
  return "assets/bust/" + key + "-" + expr + ".webp";
}
/* 会話シーンの頭合わせ用フレーミング（normal 画像を実測。表情差分は
   同一構図なのでキャラ単位でよい）。絵柄の違うキャラを並べても
   まとまって見えるよう、配置の約束事を2つ固定する。
   (1) 目の高さ: 全員の両目の中心ラインを画面上から32%に固定する
       （eye＝両目の中心Y、画像高に対する割合。伝令兵も顔が見える
       絵に差し替え済みで、実測の両目中心を使う）。
   (2) 頭のサイズ: 頭頂部からアゴ先までの長さ（len、画像高1100px
       換算のpx）を全員ほぼ同じにする。肩幅・鎧のボリュームには
       引っ張られず、横幅からはみ出してよい。大柄なボルグ／
       ジャルクだけ f 倍（1.1倍以内）まで許容する。
   cx＝顔の中心X（鼻筋・両目の真ん中。画像幅に対する割合。髪・兜・
   盾などを含む頭や絵全体の中心ではない）、ar＝画像の縦横比（幅÷高さ）。
   talk.js がこれを CSS 変数にし、styles.css 側で目のラインと
   頭の長さを合わせる。陣営の左右寄せ（味方＝やや左、敵＝やや右）は
   styles.css の --tk-side で行う */
/* 2027-01-01 全キャラ質感統一（銀寄り鎧のクラヴィスを新基準に、
   rich版の通常単体＋表情シートから切り抜き。クラヴィスは銀鎧版）。
   同日、表情切り替え時の頭部ズレを修正（顔パーツだけの移植は
   二重像・染みが出て破棄）: 表情差分はシートの各コマ全体
   （頭部まるごと＋体）を切り抜き、両目の中心と頭の長さが
   通常単体と一致するようコマ全体を平行移動＋拡大縮小して
   配置した。そのままだとコマ端で切れた武器・マント・髪の
   切断端が表示範囲に出たため（リーナの弓など）、通常単体の
   体・武器・マントを土台に、頭部まるごと（髪含む、襟元まで）
   だけを楕円マスクで差し替える合成に変更した。頭部の位置・
   大きさは通常と一致したまま、体は通常と同一になる。
   合成スクリプトは prototypes/tools/bust_expression_compose.py。
   BUST_FRAME は通常画像基準で再実測し、値は従来どおりで正しい
   ことを確認。リーナ len317／リゼット len347 は他より大きいが、
   頭長÷肩幅は両者とも0.51でアレン0.55・バルド0.52と同範囲
   （寄りの構図で頭だけ大きいわけではない）ため頭部縮小はせず、
   表示倍率の下限だけ下げてリゼットの表示頭長も272に揃えた。
   大柄なボルグ／ジャルク／ガレス／巨人は f 倍（1.1倍以内）許容。
   同日、ヴォルネイだけ正面構図版（volney-frontal-rich-magenta＋
   volney-sheet-frontal-rich）へ差し替え、BUST_FRAME を再実測
   （cx0.464／len290／eye0.173）。シート左下の悲痛は使わず、
   shock 枠には真剣、smile 枠には右下の苦笑を入れた。合成は
   通常単体の体・盾・マントを土台に頭部まるごと差し替え
   （prototypes/tools/volney_frontal_compose.py） */
var BUST_FRAME = {
  "allen":  { cx: 0.482, len: 293, eye: 0.184, ar: 0.795 },
  "baldo":  { cx: 0.472, len: 306, eye: 0.169, ar: 0.800 },
  "reena":  { cx: 0.463, len: 317, eye: 0.199, ar: 0.795 },
  "lugna":  { cx: 0.415, len: 275, eye: 0.152, ar: 0.800 },
  "theo":   { cx: 0.483, len: 284, eye: 0.226, ar: 0.800 },
  "borg":   { cx: 0.472, len: 306, eye: 0.156, ar: 0.800, f: 1.07 },
  "noa":    { cx: 0.479, len: 292, eye: 0.364, ar: 0.800 },
  "kai":    { cx: 0.469, len: 294, eye: 0.341, ar: 0.800 },
  "gusto":  { cx: 0.444, len: 306, eye: 0.183, ar: 0.800 },
  "mob":    { cx: 0.444, len: 312, eye: 0.287, ar: 0.800 },
  "volney": { cx: 0.464, len: 290, eye: 0.173, ar: 0.800 },
  "jark":   { cx: 0.462, len: 322, eye: 0.170, ar: 0.800, f: 1.05 },
  /* 第二章追加分（ガレス＝巨人族デザイン（灰色の肌・赤長髪・
     三つ編み赤髭・大槌。髭の傭兵素材は人間キャラとして別に温存）、
     リゼット＝布衣装、クラヴィス＝銀寄りの白龍鎧デザイン
     （shock枠は驚きでなく呆れ顔。旧ディートリヒ画像は温存）、
     巨人＝赤髪・三つ編み髭の巨人族） */
  "gares":    { cx: 0.483, len: 341, eye: 0.202, ar: 0.800, f: 1.05 },
  "lizette":  { cx: 0.444, len: 347, eye: 0.268, ar: 0.800 },
  "clavis":   { cx: 0.406, len: 320, eye: 0.188, ar: 0.795, f: 1.05 },
  "giant":    { cx: 0.462, len: 278, eye: 0.185, ar: 0.800, f: 1.10 },
  /* 第三章追加分（2027-01-02実測） */
  "selene":   { cx: 0.425, len: 368, eye: 0.251, ar: 0.800 },
  "ceplus":   { cx: 0.484, len: 329, eye: 0.228, ar: 0.800 },
  "tiamira":  { cx: 0.420, len: 380, eye: 0.314, ar: 0.800 },
  "leonhart": { cx: 0.341, len: 350, eye: 0.214, ar: 0.800 },
  "zahar":    { cx: 0.420, len: 350, eye: 0.223, ar: 0.800 },
  "satocho":  { cx: 0.398, len: 375, eye: 0.223, ar: 0.800 },
  "haizan":   { cx: 0.466, len: 345, eye: 0.236, ar: 0.800 },
  /* 里人モブ汎用4種（2027-01-02実測。寄りの構図のため頭長は
     大きめで、表示倍率の下限0.75で頭が少し大きく出る） */
  "mob-woman":  { cx: 0.416, len: 410, eye: 0.240, ar: 0.800 },
  "mob-matron": { cx: 0.422, len: 360, eye: 0.240, ar: 0.800 },
  "mob-hunter": { cx: 0.476, len: 420, eye: 0.240, ar: 0.800 },
  "mob-farmer": { cx: 0.478, len: 470, eye: 0.240, ar: 0.800 }
};
function bustFrameStyle(name) {
  var f = BUST_FRAME[BUST_BY_NAME[name]];
  if (!f) return "";
  /* 表示後の頭の長さ＝基準高（--tk-base）の約24.7%に揃える。
     画像高1100px換算では 272px 相当（272/1100≒0.247） */
  /* 下限0.75: リゼット（len347）は0.80だと表示頭長278となり
     他の272より大きく見えたため、272ちょうどに揃う0.784を許す */
  var s = Math.min(1.35, Math.max(0.75, 272 / f.len * (f.f || 1)));
  /* --tk-sh は表示高に対する横移動の係数（顔の中心を画面中央へ）。
     --tk-eye は目のライン合わせと下部フェードの基準に使う */
  return "--tk-s:" + s.toFixed(3) + ";--tk-ar:" + f.ar +
    ";--tk-cx:" + f.cx + ";--tk-eye:" + f.eye +
    ";--tk-sh:" + ((0.5 - f.cx) * f.ar).toFixed(4);
}
/* ブリーフィング会話「名前「セリフ」」に話者の顔グラを付ける。
   会話シーン用の表情指定「名前@serious「セリフ」」の @表情 は表示しない
   （指定なしは normal。表情の意味は BUST_BY_NAME のコメント参照） */
function storyHTML(story) {
  return story.split("<br>").map(function (line) {
    var m = line.match(/^([^「@]+)(?:@\w+)?「(.*)」$/);
    if (!m || !USE_FACES || !FACE_BY_NAME[m[1]])
      return "<p>" + (m ? m[1] + "「" + m[2] + "」" : line) + "</p>";
    return "<div class='talkRow" + (ENEMY_SPEAKERS[m[1]] ? " enemy" : "") + "'>" +
      faceImgHTML(FACE_BY_NAME[m[1]], m[1]) +
      "<div class='talkBody'><span class='talkName'>" + m[1] + "</span><br>「" +
      m[2] + "」</div></div>";
  }).join("");
}
Object.keys(FACE_BY_NAME).forEach(function (n) { faceImg(FACE_BY_NAME[n]); });
Object.keys(FACE_ENEMY_KIND).forEach(function (k) { faceImg(FACE_ENEMY_KIND[k]); });

/* 基本クラスアイコン（コインの裏面）。資料シート class-icons.jpg の7個を
   assets/class-icons/ に切り出したもの。味方は紺地のまま、敵は紺地だけを
   赤地へ色変換した版を使う（金の絵柄・縁は共通）。
   戦術マップでは未選択・行動済み＝このアイコン、選択中（ドラッグ中含む）や
   敵の意図表示中＝顔グラへ、コインが裏返るように切り替える。 */
var CLASS_ICON_BY_KIND = { "騎":"cavalry", "歩":"infantry", "弓":"archer",
  "重":"armor", "術":"mage", "槍":"spear", "巨":"giant", "将":"general" };
var classIconImgs = {};
function classIconImg(kind, team) {
  var key = CLASS_ICON_BY_KIND[kind];
  if (!key) return null;
  var id = key + (team ? "-enemy" : "-ally");
  if (!classIconImgs[id]) {
    var im = new Image();
    im.onload = function () { if (screenMode === "tactical") draw(); };
    im.src = "assets/class-icons/" + id + ".webp";
    classIconImgs[id] = im;
  }
  return classIconImgs[id];
}
function classIconHTML(kind) {
  var key = CLASS_ICON_BY_KIND[kind];
  return key ? "<img class='classIcon' src='assets/class-icons/" + key +
    "-ally.webp' alt='' aria-hidden='true'>" : "";
}
Object.keys(CLASS_ICON_BY_KIND).forEach(function (k) {
  classIconImg(k, 0); classIconImg(k, 1);
});
/* コインの表裏: 選択中（ドラッグ中含む）と意図表示中の敵は顔グラ、
   未選択・行動済みはクラスアイコン。増援は従来どおり漢字表示 */
var COIN_FLIP_MS = 280;
var coinReduceMotion = !!(window.matchMedia &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches);
function coinWantsFace(u) {
  return !u.reinf && !u.done &&
    (u === sel || u === intentEnemy || !!(drag && drag.unit === u));
}
/* 裏返しアニメーションの角度を進める。戻り値は目標角度（0 or π） */
function updateCoin(u, now) {
  var target = coinWantsFace(u) ? Math.PI : 0;
  if (u.coinAngle == null) {
    u.coinAngle = target; u.coinTarget = target; u.coinLast = now; return target;
  }
  if (u.coinTarget !== target) {
    /* 表裏の目標が変わった瞬間から数え直し、角度が跳ばないようにする */
    u.coinTarget = target; u.coinLast = now;
    if (coinReduceMotion) u.coinAngle = target;
    return target;
  }
  var dt = Math.min(50, Math.max(0, now - (u.coinLast || now)));
  u.coinLast = now;
  if (coinReduceMotion) u.coinAngle = target;
  else if (u.coinAngle !== target) {
    var step = dt / COIN_FLIP_MS * Math.PI;
    u.coinAngle = target > u.coinAngle ?
      Math.min(target, u.coinAngle + step) :
      Math.max(target, u.coinAngle - step);
  }
  return target;
}

/* 編成: 加入済み全隊から出撃は最大7隊（最低1隊）。兵数は予備兵と配分できる。
   最大出撃数はステージごと（node.deployMax）にも持つ。初期配置スロットは
   最大半径（兵420以上で34・フォートレス36）でも重ならない間隔で全ステージ
   7隊置けるため現行は全ステージ7隊。配置しきれないステージが出たら
   そのノードの deployMax を下げれば、編成表示・ブリーフィング・実際の
   出撃隊数（startBattleで切り詰め）まで一貫して効く。 */
var DEPLOY_MAX = 7, ALLOC_STEP = 10;
/* 出撃上限は章で変わる（第一章7隊／第二章は部隊分割で5隊） */
function deployCap() {
  if (chapterOf() === 2) return 5;
  if (chapterOf() === 3)
    return campaign.ch3 && campaign.ch3.theoJoined ? 6 : 5;
  return DEPLOY_MAX;
}
function deployMaxFor(node) {
  if (!node || !node.template) return deployCap();
  var n = Math.floor(node.deployMax || deployCap());
  return Math.max(1, Math.min(deployCap(), n));
}
var SCOUT_COST = 30;            /* 斥候1回分の物資 */
var SAVE_KEY = "hex-island-srpg-save-v2";
var battleDeployed = [];        /* 今の戦闘に出撃している roster index */
function rosterMax(i) {
  var lv = campaign && campaign.rosterLv ? campaign.rosterLv[i] : 1;
  var eq = campaign && campaign.rosterSkills ? activeSkills(i) : {};
  return computeUnitStats(ALLY_ROSTER[i].kind, lv, eq,
    campaign && campaign.rosterClass ? campaign.rosterClass[i] : null,
    ALLY_ROSTER[i]).maxHp;
}
function rosterStats(i) {
  var r = ALLY_ROSTER[i];
  /* 規模（半径）は現在の配分兵数での大きさ。スライダーで絞れば
     編成表示もその場で小さくなる */
  var opts = {}; Object.keys(r).forEach(function (k) { opts[k] = r[k]; });
  opts.hpNow = campaign.rosterHp[i];
  return computeUnitStats(r.kind, campaign.rosterLv[i], activeSkills(i),
    campaign.rosterClass ? campaign.rosterClass[i] : null, opts);
}
/* 編成スライダーのドラッグ中など、兵数targetでの半径（表示用） */
function rosterRadiusAt(i, hp) {
  var eq = activeSkills(i);
  var fx = fxFor(campaign.rosterClass ? campaign.rosterClass[i] : null, eq);
  return radiusForTroops(hp, eq) + (fx.r || 0);
}
/* テスト固定化: UI表示（rosterStats）と戦闘実値（mkUnit）の値一致を確認する。
   node.mod（最終戦の味方補正など戦場固有の補正）は含めない素の値で比べる。
   戻り値 {ok, rows:[{index,name,ok,diffs,ui,battle}]}。状態は変えない。 */
function verifyUnitStats() {
  var savedUid = uid;
  var rows = ALLY_ROSTER.map(function (r, i) {
    var classId = campaign.rosterClass ? campaign.rosterClass[i] : null;
    var ui = rosterStats(i);
    var battle = mkUnit(0, r.kind, r.name, 0, 0,
      { atk: r.atk || 0, def: r.def || 0, hp: r.hp || 0,
        mv: r.mv || 0, rg: r.rg || 0,
        lv: campaign.rosterLv[i], skills: activeSkills(i), classId: classId });
    battle.hp = Math.max(1, Math.min(battle.max, campaign.rosterHp[i]));
    var pairs = [["maxHp", ui.maxHp, battle.max], ["atk", ui.atk, battle.atk],
      ["def", ui.def, battle.def], ["mv", ui.mv, battle.mv],
      ["rg", ui.rg, battle.rg], ["r", ui.r, battle.r]];
    var diffs = pairs.filter(function (pr) { return pr[1] !== pr[2]; })
      .map(function (pr) { return pr[0] + ": UI" + pr[1] + " != 戦闘" + pr[2]; });
    return { index: i, name: r.name + TYPE[r.kind].label, ok: !diffs.length,
      diffs: diffs,
      ui: { maxHp: ui.maxHp, atk: ui.atk, def: ui.def, mv: ui.mv, rg: ui.rg, r: ui.r },
      battle: { maxHp: battle.max, atk: battle.atk, def: battle.def,
        mv: battle.mv, rg: battle.rg, r: battle.r } };
  });
  uid = savedUid;
  return { ok: rows.every(function (row) { return row.ok; }), rows: rows };
}
var campaign = null, battleNode = null, battleConcluded = false, screenMode = "strategy";
var broughtFood = 0, broughtMen = 0;
var battleStarted = false;
/* 初期配置入れ替え（作戦画面→戦場を見ながら2隊タップで枠同士を交換。
   戦闘開始前だけ。その戦場限りでセーブには残らない） */
var deploySwapMode = false, deploySwapSel = null;
var campaignMsg = "", campaignMsgUrgent = false;
