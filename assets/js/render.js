/* ============================================================
   render.js — 描画: 戦略マップ表示＋戦術マップ描画（canvas）
   読み込み順は index.html の <script> 順（audio → state →
   render → logic → ui → debug → main）。全ファイルで
   グローバルを共有する classic script。
   ============================================================ */
"use strict";
/* 戦後表示（レベルアップ→イベント）の途中は章終了画面を出さない */
var postBattlePending = false;
/* ---------- 戦略マップ表示 ---------- */
function showStrategy() {
  screenMode = "strategy";
  bgmSyncScene();
  document.getElementById("tacticalScreen").hidden = true;
  document.getElementById("strategyScreen").hidden = false;
  /* 第二章・第三章は横長マップ用のレイアウト（横画面で中央列を広げる） */
  document.body.classList.toggle("ch2-map", isWideMap());
  if (isWideMap()) ch2CenterOnFrontier();
  layout();
  updateStrategyUI();
  drawStrategy();
}
function nodeStatusText(node) {
  if (campaign.owned[node.id]) return "制圧済み（マリティア）";
  if (canAttack(node)) return "攻め込める（" + enemyNation() + "）";
  return "敵の拠点（まだ進めない）";
}
var lastCampaignMsg = "";
var nodeDetailTitle = "", nodeDetailText = "";
/* 選択拠点情報カードの配置（縦画面のみ。横画面は左パネル固定）。
   全ノードのアイコン・名前プレート・現在地とエストリア城のフラッグと
   重なる面積が最小になる位置を格子探索し、同点なら左上寄りを選ぶ。
   カードがノードを覆わないので、どのノードも常に見えてタップできる。 */
function positionNodeInfo() {
  var info = document.getElementById("nodeInfo");
  if (landscapeMode) {
    info.style.left = ""; info.style.top = ""; info.style.width = "";
    return;
  }
  var stage = document.getElementById("stratStage");
  if (!stage || document.getElementById("strategyScreen").hidden) return;
  var stageW = stage.clientWidth, stageH = stage.clientHeight;
  if (!stageW || !stageH || !campaign) return;
  info.style.width = ""; info.style.left = "6px"; info.style.top = "6px";
  var w = info.offsetWidth, h = info.offsetHeight;
  if (!w || !h) return;
  var cv = document.getElementById("stratCv");
  var cr = cv.getBoundingClientRect(), sr = stage.getBoundingClientRect();
  var ox = cr.left - sr.left, oy = cr.top - sr.top;
  var sx = cr.width / SW, sy = cr.height / SH;
  var ctx = cv.getContext("2d");
  var U = isWideMap() ? ch2MapRect().u : 1;
  ctx.font = "bold " + Math.max(10, 14 * U) + "px sans-serif";
  var obs = [];
  NODES.forEach(function (node) {
    if (!stratNodeVisible(node)) return;
    var p = nodeXY(node), r = (node.final ? 34 : 27) * U;
    if (p.x < -r || p.x > SW + r || p.y < -r || p.y > SH + r) return;
    var m = (node.final ? 11 : 7) * U; /* 輪・バッジ・星形飾り縁の分 */
    var wgt = campaign.selected === node.id ||
      campaign.current === node.id || canAttack(node) ? 2 : 1;
    obs.push({ x: ox + (p.x - r - m) * sx, y: oy + (p.y - r - m) * sy,
               w: (r * 2 + m * 2 + 6 * U) * sx, h: (r * 2 + m * 2) * sy,
               weight: wgt });
    var plateH = Math.max(19, 26 * U);
    var tw = ctx.measureText(node.name).width + 22 * U;
    var lx = Math.max(4, Math.min(SW - tw - 4,
      p.x + (node.labelDx || 0) * U - tw / 2));
    var ly = isWideMap() && node.labelSide === "above" ?
      p.y - r - 6 * U - plateH : p.y + r + 6 * U;
    if (ly + plateH > SH - 2) ly = p.y - r - 6 * U - plateH;
    if (ly < 2) ly = p.y + r + 6 * U;
    obs.push({ x: ox + lx * sx, y: oy + ly * sy, w: tw * sx, h: plateH * sy,
               weight: 1 });
  });
  /* フラッグ（現在地の自軍・エストリア城の敵）も覆わない。
     矩形は drawStrategy の stratFlag と同じ配置（竿は左縁、付け根は
     中心+6、高さは現在地60／城68）から求める */
  function flagObs(p, r) {
    if (p.x < -60 || p.x > SW + 60) return;
    var fh = (r > 30 * U ? STRAT_FLAG_H_CASTLE : STRAT_FLAG_H) * U;
    var fw = fh * 500 / 466;
    obs.push({ x: ox + (p.x - r - 3 * U - fw * 0.03) * sx,
               y: oy + (p.y + 6 * U - fh) * sy,
               w: fw * sx, h: fh * sy, weight: 1 });
  }
  var fin = finalNode();
  flagObs(nodeXY(NODES[campaign.current]),
          (NODES[campaign.current].final ? 34 : 27) * U);
  if (fin && !campaign.owned[fin.id] && campaign.current !== fin.id)
    flagObs(nodeXY(fin), 34 * U);
  var maxX = Math.max(6, stageW - w - 6), maxY = Math.max(6, stageH - h - 6);
  var bestX = 6, bestY = 6, bestScore = Infinity;
  function tryPos(x, y) {
    var ov = 0;
    for (var i = 0; i < obs.length; i++) {
      var o = obs[i];
      var dx = Math.min(x + w, o.x + o.w) - Math.max(x, o.x);
      var dy = Math.min(y + h, o.y + o.h) - Math.max(y, o.y);
      if (dx > 0 && dy > 0) ov += dx * dy * o.weight;
    }
    var score = ov * 1000 + (x + y) * 0.02;
    if (score < bestScore) { bestScore = score; bestX = x; bestY = y; }
  }
  for (var y = 6; y <= maxY; y += 5)
    for (var x = 6; x <= maxX; x += 5) tryPos(x, y);
  tryPos(maxX, 6); tryPos(6, maxY); tryPos(maxX, maxY);
  info.style.width = w + "px";
  info.style.left = bestX + "px";
  info.style.top = bestY + "px";
}
/* カードタップで詳細を大きな案内ウインドウに表示（既読省略なし） */
function showNodeDetail() {
  if (!nodeDetailText) return;
  currentGuideKey = null;
  document.getElementById("guideTitle").textContent = nodeDetailTitle;
  document.getElementById("guideText").textContent = nodeDetailText;
  document.getElementById("guideBar").hidden = false;
}
function updateStrategyUI() {
  updateLegitUI();
  /* ヘッダーは1行（ターン／マリティア／物資）。予備・兵力・拠点数は
     「詳細」タップで開く2行目へ（LEGITIMACYは下のゲージに残す） */
  document.getElementById("campTurn").textContent =
    "ターン " + Math.min(campaign.turn, campaign.limit) + "/" + campaign.limit;
  document.getElementById("campSupply").innerHTML =
    "<b class='blue'>マリティア</b> 物資<b>" + campaign.food + "</b>";
  document.getElementById("campArmy").textContent =
    "予備" + campaign.men + "　出撃兵力 " + deployedHpTotal() + "/" +
    deployedHpMax() + "（" + deployedIndices().length + "隊）";
  document.getElementById("campBases").textContent =
    "拠点 " + Object.keys(campaign.owned).length + "/" + NODES.length;
  document.getElementById("campGoal").textContent = "目標：" +
    (campaign.chapter === 3 ? "里の出口（エストリア街道）" :
     campaign.chapter === 2 ? "王城前" : "エストリア城");
  document.getElementById("campDetail").classList.toggle("open", campDetailOn);
  var cdb = document.getElementById("campDetailBtn");
  cdb.classList.toggle("on", campDetailOn);
  cdb.setAttribute("aria-pressed", campDetailOn ? "true" : "false");
  if (campaignMsg && campaignMsg !== lastCampaignMsg) {
    lastCampaignMsg = campaignMsg;
    say(campaignMsg, campaignMsgUrgent);
    campaignMsgUrgent = false;
  }
  /* 出現前の寄り道が選択されていたら現在地へ戻す（デバッグ操作時） */
  if (!stratNodeVisible(NODES[campaign.selected]))
    campaign.selected = campaign.current;
  var node = NODES[campaign.selected];
  var info = document.getElementById("nodeInfo");
  var known = intelKnown(node);
  var owned = !!campaign.owned[node.id], atk = canAttack(node);
  var scoutLeft = campaign.scouts[node.id];
  /* カードは2行だけ（名前＋状態チップ／要点）。ノードに被らない
     大きさに収め、詳しい数値と説明はタップ時の詳細ウインドウへ */
  var stText = owned ? "制圧済み" : atk ? "攻め込める" :
    known ? "調査済み" : "情報不明";
  var stCls = owned ? "owned" : atk ? "atk" : known ? "known" : "unknown";
  var sub, scoutBtn = "";
  if (owned) {
    sub = "駐留収入 物資+" + node.incomeFood + " 予備+" + node.incomeMen + "/回";
  } else if (known) {
    /* 仲間ヒント付きは2行カード（幅232px）に収めるため物資・予備を略記 */
    sub = nodeHasRecruit(node) ?
      "敵" + node.enemyCount + "隊 物+" + node.rewardFood +
        " 予+" + node.rewardMen + " 思わぬ仲間？" :
      "敵" + node.enemyCount + "隊 報酬 物資+" + node.rewardFood +
        " 予備+" + node.rewardMen;
  } else if (scoutLeft != null) {
    sub = "斥候中 あと" + scoutLeft + "戦略ターンで判明";
  } else {
    sub = "守備隊？隊 報酬？";
    if (node.template) {
      scoutBtn = "<button class='scoutbtn' data-scout='" + node.id + "'" +
        (campaign.food < SCOUT_COST || campaign.over ? " disabled" : "") +
        ">斥候 物資" + SCOUT_COST + "<br>" + scoutTurnsFor(node) +
        "ターン後</button>";
    }
  }
  /* 詳細（縦画面はタップで案内ウインドウ、横画面は左パネルに常時表示） */
  var detailLines = [];
  if (known) {
    detailLines.push(nodeStatusText(node));
    if (node.template && !owned)
      detailLines.push("敵" + node.enemyCount + "隊／最大出撃" +
        deployMaxFor(node) + "隊／報酬 物資+" +
        node.rewardFood + "・予備+" + node.rewardMen);
    if (!owned && nodeHasRecruit(node))
      detailLines.push("思わぬ仲間と出会えることも？");
    detailLines.push("駐留収入 物資+" + node.incomeFood + "・予備+" +
      node.incomeMen + "/回");
    detailLines.push(node.trait);
  } else {
    detailLines.push("敵の拠点（情報不明）");
    detailLines.push("守備隊 ？隊／報酬 ？／駐留収入 ？／最大出撃" +
      deployMaxFor(node) + "隊");
    if (scoutLeft != null)
      detailLines.push("斥候中：あと" + scoutLeft + "戦略ターンで情報が開きます");
    detailLines.push("前線以外は敵情報が伏せられています。" +
      "斥候を放つか、前線が近づけば分かります。");
  }
  nodeDetailTitle = node.name;
  nodeDetailText = detailLines.join("\n");
  var html = "<div class='nodeMain'><div class='nodeText'>" +
    "<div class='l1'><span class='nm'>" + node.name + "</span>" +
    (scoutBtn ? "" : "<span class='st st-" + stCls + "'>" + stText + "</span>") +
    "</div><div class='sub'>" + sub +
    (scoutBtn ? "" : " <span class='more'>›</span>") +
    "</div></div>" + scoutBtn + "</div>" +
    "<div class='detail'>" + detailLines.join("<br>") + "</div>";
  info.innerHTML = html;
  positionNodeInfo();
  var ab = document.getElementById("attackBtn");
  ab.disabled = !canAttack(node);
  ab.textContent = campaign.owned[node.id] ? "制圧済" :
    canAttack(node) ? "進軍" : "進軍不可";
  var inc = restIncome();
  var rb = document.getElementById("restBtn");
  rb.disabled = !!campaign.over;
  rb.textContent = "補給-4";
  updateSaveUI();
  var end = document.getElementById("campaignEnd");
  if (campaign.over && !postBattlePending) {
    bgmSetScene(campaign.over.win ? "ending" : "defeat");
    var ending = legitimacyEnding(), st = legitStats();
    /* 勝敗画面と同じ額縁・リボン・チップ構造。内容が変わった時だけ
       書き換える（演出中の再描画でカウントを巻き戻さない） */
    var sig = [campaign.over.win, campaign.turn, campaign.battles,
               campaign.wins, ending.value,
               Object.keys(campaign.owned).length].join("/");
    if (end.dataset.sig !== sig) {
      end.dataset.sig = sig;
      setEmblem("campaignEmblem", campaign.over.win);
      end.classList.toggle("lose", !campaign.over.win);
      end.classList.remove("retreat");
      document.getElementById("campaignKicker").textContent =
        campaign.over.win ? "CHAPTER CLEAR" : "DEFEAT";
      var chapLabel = campaign.chapter === 3 ? "第三章" :
        campaign.chapter === 2 ? "第二章" : "第一章";
      document.getElementById("campaignEndTitle").textContent =
        campaign.over.win ?
          chapLabel + " 勝利" +
            (campaign.chapter >= 2 ? "" : " — " + ending.title) :
          chapLabel + " 敗北";
      document.getElementById("campaignEndText").textContent =
        campaign.over.text + (campaign.over.win ?
          " " + (campaign.chapter === 3 ?
            "母娘と里の民、担架は街道へ抜けた。エストリアの選択が、第四章へ。" :
            campaign.chapter === 2 ? ch2EndingText() : ending.text) :
          "");
      document.getElementById("campaignRetryBtn").textContent =
        campaign.over.win && campaign.chapter === 1 ? "第二章へ" :
        campaign.over.win && campaign.chapter === 2 ? "第三章へ" : "最初から";
      document.getElementById("campaignChips").innerHTML = resultChipsHTML([
        { label: "戦略 TURNS", nums: [campaign.turn] },
        { label: "制圧拠点", nums: [Object.keys(campaign.owned).length, NODES.length],
          sep: " / " },
        { label: "勝利 / 戦闘", nums: [campaign.wins, campaign.battles], sep: " / " }
      ]);
      document.getElementById("campaignReward").textContent =
        (campaign.over.win ? "評価 " + ending.rank + "　" : "") +
        "LEGIT " + ending.value + "/100";
      document.getElementById("campaignEval").innerHTML =
        "拠点の開放：" + st.liberations + "回／街・城の開放：" + st.baseCaptures + "か所<br>" +
        "最短制圧：" + st.fastClears + "回<br>" +
        "補給：" + st.rests + "回／補充要請：" + st.reinforcements + "回<br>" +
        "徴発：" + st.levyMen + "兵（-" + st.levyPenalty + "）<br>" +
        "敵全滅：" + st.annihilations + "回／敗北・撤退：" + st.defeats + "回<br>" +
        "上昇合計 +" + st.gained + "／下降合計 -" + st.lost +
        (campaign.over.win && campaign.chapter === 1 &&
         ending.kind !== "high" ?
          "<br>補給と全滅を避け、最短で開放すれば解放者エンドに届きます。" :
         campaign.over.win && campaign.chapter === 2 ?
          (campaign.legitimacy >= 60 ?
            "<br>クラヴィス将軍は撤退を助けた。第三章で味方になるかもしれない。" :
            "<br>正統性60以上で、クラヴィス将軍が撤退を助ける結末になります。") :
          "");
    }
    if (end.hidden)
      presentResultOverlay(end, campaign.over.win ? "victory" : "defeatEnd",
                           campaign.over.win);
  } else {
    end.hidden = true;
    if (screenMode === "strategy" &&
        document.getElementById("titleOverlay").hidden &&
        !(typeof prologueActive !== "undefined" && prologueActive))
      bgmSyncScene();
  }
  tryShowLevelUp();
}
/* 戦略マップ自前描画（第一章・縦画面390x640設計、全8ノードが1画面）
   ノード直径54px（エストリア城60px）、名前14pxのプレート付き */
function nodeXY(node) {
  if (isWideMap() && node.mx != null) {
    var rect = ch2MapRect();
    return { x: rect.x + node.mx / 100 * rect.w,
             y: rect.y + node.my / 100 * rect.h };
  }
  return { x: node.x, y: node.y * SY };
}
/* 戦略マップに表示するノードか。第三章の寄り道はキー戦場を
   クリアするまでノード・道・ラベルとも出さない
   （判定本体は chapter3.js の ch3DetourVisible） */
function stratNodeVisible(node) {
  return !(node && node.chapter === 3 && node.detour &&
    typeof ch3DetourVisible === "function" && !ch3DetourVisible(node));
}
/* 新しい道の出現演出（全章共通）。文字通知の代わりに、現れる道
   そのものを光らせて点線を流し、ノードに脈打つ輪を付ける。
   第三章の寄り道は ch3BattleReward が、第一章・第二章（と第三章の
   本筋）は勝利で新たに進めるようになった隣接拠点への道を
   concludeBattle が予約し、行軍の後・レベルアップの前に再生する。
   再生開始までは第三章の寄り道を隠したままにする
   （ch3DetourVisible 参照）。 */
var ch3RoadReveal = null;
function ch3QueueRoadReveal(ids, edges) {
  if (ch3RoadReveal && !ch3RoadReveal.start) {
    /* 寄り道出現と本筋の開通が重なったら1回の演出にまとめる */
    ids.forEach(function (id) {
      if (ch3RoadReveal.ids.indexOf(id) < 0) ch3RoadReveal.ids.push(id);
    });
    edges.forEach(function (e) {
      var dup = ch3RoadReveal.edges.some(function (o) {
        return (o[0] === e[0] && o[1] === e[1]) ||
               (o[0] === e[1] && o[1] === e[0]);
      });
      if (!dup) ch3RoadReveal.edges.push(e.slice());
    });
    return;
  }
  ch3RoadReveal = { ids: ids.slice(),
                    edges: edges.map(function (e) { return e.slice(); }),
                    start: 0, dur: 0, timer: null, done: null };
}
function ch3RoadRevealWaiting(node) {
  return !!(ch3RoadReveal && !ch3RoadReveal.start && node &&
    ch3RoadReveal.ids.indexOf(node.id) >= 0);
}
function ch3FinishRoadReveal() {
  if (!ch3RoadReveal) return;
  var done = ch3RoadReveal.done;
  if (ch3RoadReveal.timer) clearTimeout(ch3RoadReveal.timer);
  ch3RoadReveal = null;
  var ov = document.getElementById("marchOverlay");
  if (ov) { ov.hidden = true; ov.classList.remove("road-reveal"); }
  document.body.classList.remove("marching");
  if (screenMode === "strategy") drawStrategy();
  if (done) done();
}
function ch3PlayRoadReveal(done) {
  if (!ch3RoadReveal || window.__FAST) {
    ch3RoadReveal = null;
    if (done) done();
    return;
  }
  ch3RoadReveal.start = performance.now();
  ch3RoadReveal.dur = coinReduceMotion ? 900 : 2400;
  ch3RoadReveal.done = done || null;
  var ov = document.getElementById("marchOverlay");
  if (ov) {
    document.getElementById("marchLabel").textContent = "";
    ov.hidden = false;
    ov.classList.add("road-reveal");
  }
  document.body.classList.add("marching");
  if (typeof se === "function") se("roadOpen");
  drawStrategy();
  ch3RoadReveal.timer = setTimeout(ch3FinishRoadReveal,
                                    ch3RoadReveal.dur);
}
/* ---------- 第二章 横長マップ（昼→夕焼け） ----------
   絵は1179x664、右（エストリア国境）から左（王城）へ進む。
   縦画面は2倍に拡大して現在地〜前線を中心に表示し、ドラッグで
   横移動できる。横画面（ステージが横長、またはPC横画面）は
   全体が収まる大きさで表示する。ノード・旗・プレートの大きさは
   地図の表示幅に比例させる（U=1が縦画面拡大時）。
   前半は昼の絵、⑨王都の大橋が解放された時点（最終局面）から
   夕焼けの絵へ切り替える。寄り道で遅れた場合も、戦略ターンが
   残り2ターン（7/8）になったら夕闇が迫る。 */
var CH2_MAP_ASPECT = 1179 / 664;
var ch2View = { cx: 0.82, cy: 0.5 };   /* 表示中心（絵の相対位置） */
var ch2Phase = null;                   /* "day" / "dusk"（表示中の絵） */
var ch2BlendStart = 0;                 /* 昼→夕焼けクロスフェード開始時刻 */
function isCh2Map() { return !!(campaign && campaign.chapter === 2); }
/* 横長マップ（第二章・第三章共通の絵）。第三章は同じ絵の夕暮れ固定で、
   王城（左）からエストリア方面（右）へ逆向きに退く */
function isWideMap() {
  return !!(campaign && (campaign.chapter === 2 || campaign.chapter === 3));
}
function ch2DuskActive() {
  if (!isCh2Map() || !NODES_CH2) return false;
  return canAttack(NODES_CH2[9]) || !!campaign.owned[9] ||
    !!campaign.owned[10] || campaign.turn >= 7;
}
function ch2MapRect() {
  var stage = document.getElementById("stratStage");
  var stageAspect = stage && stage.clientHeight ?
    stage.clientWidth / stage.clientHeight : SW / SH;
  /* 道の出現演出中は縦画面でも全体表示にし、現れる道を全部見せる */
  var fitWhole = landscapeMode || stageAspect >= 1.12 ||
    !!(typeof ch3RoadReveal !== "undefined" && ch3RoadReveal &&
       ch3RoadReveal.start);
  var w;
  if (fitWhole) {
    w = Math.min(SW, SH * CH2_MAP_ASPECT);
  } else {
    /* 縦画面: 画面幅の2倍に拡大。ステージが低ければ高さに合わせる */
    w = Math.min(SW * 2, Math.max(SW, SH * CH2_MAP_ASPECT));
  }
  var h = w / CH2_MAP_ASPECT;
  var fit = w <= SW + 1;
  var cx = fit ? 0.5 :
    Math.max(SW / 2 / w, Math.min(1 - SW / 2 / w, ch2View.cx));
  var x = fit ? (SW - w) / 2 : SW / 2 - cx * w;
  var y = (SH - h) / 2;
  return { x: x, y: y, w: w, h: h, u: w / (SW * 2), fit: fit, cx: cx };
}
/* 現在地と進軍できる前線が入る位置へ表示中心を寄せる */
function ch2CenterOnFrontier() {
  if (!isWideMap()) return;
  var pts = [NODES[campaign.current]];
  NODES.forEach(function (n) { if (canAttack(n)) pts.push(n); });
  if (pts.length === 1 && NODES[campaign.selected])
    pts.push(NODES[campaign.selected]);
  var sx = 0;
  pts.forEach(function (n) { sx += n.mx; });
  ch2View.cx = sx / pts.length / 100;
}
var stratBgCh2Day = new Image(), stratBgCh2DayReady = false;
var stratBgCh2Dusk = new Image(), stratBgCh2DuskReady = false;
/* 第三章専用: 同じ地理で各地が焼けた版。第二章の絵は変えない */
var stratBgCh3 = new Image(), stratBgCh3Ready = false;
function onCh2BgLoad() {
  if (campaign && screenMode === "strategy" && isWideMap()) drawStrategy();
}
stratBgCh2Day.onload = function () { stratBgCh2DayReady = true; onCh2BgLoad(); };
stratBgCh2Dusk.onload = function () { stratBgCh2DuskReady = true; onCh2BgLoad(); };
stratBgCh2Day.src = "assets/strategy-ch2-day.webp";
stratBgCh2Dusk.src = "assets/strategy-ch2-dusk.webp";
stratBgCh3.onload = function () { stratBgCh3Ready = true; onCh2BgLoad(); };
stratBgCh3.src = "assets/strategy-ch3-burned.webp";
/* 昼→夕焼けの切替演出: 暗転＋一言＋クロスフェード。
   初回表示（ロード直後・第二章開始直後）は演出なしで絵だけ合わせる */
function ch2SyncPhase() {
  if (campaign && campaign.chapter === 3) { ch2Phase = "dusk"; return 1; }
  if (!isCh2Map()) { ch2Phase = null; return 0; }
  var want = ch2DuskActive() ? "dusk" : "day";
  if (ch2Phase === null) { ch2Phase = want; return want === "dusk" ? 1 : 0; }
  if (want === "dusk" && ch2Phase === "day") {
    ch2Phase = "dusk";
    ch2BlendStart = performance.now();
    var el = document.getElementById("duskFade");
    if (el) {
      el.querySelector("span").textContent =
        canAttack(NODES_CH2[9]) || campaign.owned[9] ?
          "夕闇が迫る。王都は近い" : "残りわずか。夕闇が迫る";
      el.hidden = false;
      el.classList.remove("play");
      void el.offsetWidth;
      el.classList.add("play");
      setTimeout(function () { el.hidden = true; el.classList.remove("play"); },
                 coinReduceMotion ? 900 : 2400);
    }
    if (typeof se === "function") se("warn");
  } else if (want === "day") {
    ch2Phase = "day"; ch2BlendStart = 0;
  }
  if (ch2Phase !== "dusk") return 0;
  if (!ch2BlendStart || coinReduceMotion || window.__FAST) return 1;
  var p = (performance.now() - ch2BlendStart) / 1600;
  if (p >= 1) { ch2BlendStart = 0; return 1; }
  requestAnimationFrame(function () {
    if (screenMode === "strategy" && isWideMap()) drawStrategy();
  });
  return p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
}
/* 戦略マップ背景（第一章エストリア領内。780x1280を圧縮したWebP）。
   設計390x640へ引き伸ばして描くので、画面高が変わっても絵の地点と
   ノード座標（設計座標）の対応がずれない。 */
var stratBg = new Image();
var stratBgReady = false;
stratBg.onload = function () {
  stratBgReady = true;
  if (campaign && screenMode === "strategy") drawStrategy();
};
stratBg.src = "assets/strategy-bg-ch1.webp";
/* ノードアイコン画像（3x3スプライト、各192px・円形切り抜き済み）。
   配置: 城/野営地/村・円形要塞/見張り塔/石橋・農地/沼地/？
   デザインが浮く場合は USE_NODE_ICON_IMAGES を false に戻すと
   従来の自前描画メダル（drawIcon）に戻る。読み込み前・失敗時も自前描画。 */
var USE_NODE_ICON_IMAGES = true;
var NODE_ICON_INDEX = { 0:1, 1:2, 2:5, 3:3, 4:4, 5:6, 6:7, 7:0 };
var NODE_ICON_UNKNOWN = 8;
var nodeIcons = new Image();
var nodeIconsReady = false;
nodeIcons.onload = function () {
  nodeIconsReady = true;
  if (campaign && screenMode === "strategy") drawStrategy();
};
nodeIcons.src = "assets/node-icons.webp";
/* 自軍・敵陣フラッグ画像。大きい表示は旗竿付きで翻る正式国旗
   （flag-wave-ally/enemy.webp。マリティア＝紺地＋青十字＋金の
   ライオン紋章盾＋波・錨・交差剣、エストリア＝深紅地＋橙十字＋
   赤いライオン紋章盾＋炎・城塔。白背景を透過化済み）。
   戦略マップの現在地（自軍）とエストリア城（敵）、戦術マップの
   両軍本陣、制圧／陥落カットインに使う。小さい表示（編成の小旗・
   戦術マップの本陣以外の所有マーク）は円形メダル＋交差槍の
   アイコン版（flag-icon-ally/enemy.webp）を使い分ける。
   デザインが浮く場合は USE_FLAG_IMAGES を false に戻すと従来の
   自前描画の旗（戦略は現在地のみ、戦術は城の小旗）に戻る。
   読み込み前・失敗時も従来表示。 */
var USE_FLAG_IMAGES = true;
var FLAG_H = 66;   /* 旗の高さ（戦術マップ本陣用。戦略マップは下の2値） */
/* 戦略マップの翻る旗の高さ。現在地はノード直径54よりわずかに大きく、
   布幅がノードとほぼ同じになる60。最終目標のエストリア城はノード
   直径68・星形飾り縁に合わせて68とし、現在地より一段大きくして
   視線が「現在地→城（目標）」へ流れる階層にする。他ノードの所有
   マーク（アイコン版22px）とは約3倍の差で主従がはっきりする。 */
var STRAT_FLAG_H = 60;
var STRAT_FLAG_H_CASTLE = 68;
var flagAlly = new Image(), flagAllyReady = false;
var flagEnemy = new Image(), flagEnemyReady = false;
var flagIconAlly = new Image(), flagIconAllyReady = false;
var flagIconEnemy = new Image(), flagIconEnemyReady = false;
function onFlagLoad() {
  if (!campaign) return;
  if (screenMode === "strategy") drawStrategy();
  else if (BASES.length) draw();
}
flagAlly.onload = function () { flagAllyReady = true; onFlagLoad(); };
flagEnemy.onload = function () { flagEnemyReady = true; onFlagLoad(); };
flagAlly.src = "assets/flag-wave-ally.webp";
flagEnemy.src = "assets/flag-wave-enemy.webp";
flagIconAlly.onload = function () { flagIconAllyReady = true; onFlagLoad(); };
flagIconEnemy.onload = function () { flagIconEnemyReady = true; onFlagLoad(); };
flagIconAlly.src = "assets/flag-icon-ally.webp";
flagIconEnemy.src = "assets/flag-icon-enemy.webp";
/* 聖フェルラーン公式旗（矩形・竿なし）。第二章の敵旗に竿を補って描く */
var flagFerlara = new Image(), flagFerlaraReady = false;
flagFerlara.onload = function () { flagFerlaraReady = true; onFlagLoad(); };
flagFerlara.src = "assets/flag-ferlara.webp";
/* 竿の下端（poleX, bottomY）に翻る旗を立てる。画像自体に旗竿と
   金の先端が含まれ、竿は画像左端から約3%の位置にある。旗布は
   竿の右へ翻るので、呼び出し側は poleX をノード・拠点中心より
   左へ寄せて旗布が中心の上に来るようにする。
   opts.glow（戦略マップ）: 布の輪郭に沿う色付き光彩を先に敷き、
   背景絵と同系色でも旗が埋もれないようにする（赤旗×赤屋根対策）。
   opts.ground（戦略マップ）: 竿の付け根に接地影と金具の受け皿を
   描き、竿がノードの縁に「立っている」ように見せる。 */
function drawFlagImage(ctx, team, poleX, bottomY, h, opts) {
  if (team && campaign && campaign.chapter === 2 && flagFerlaraReady) {
    /* 聖フェルラーン公式旗: 竿を描いて矩形の旗布を掲げる */
    var fw2 = h * 1.15, fh2 = fw2 * 2 / 3;
    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.5)"; ctx.shadowBlur = 6;
    ctx.shadowOffsetY = 3;
    ctx.drawImage(flagFerlara, poleX + 2, bottomY - h, fw2, fh2);
    ctx.restore();
    ctx.strokeStyle = "#2a1f10"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(poleX, bottomY);
    ctx.lineTo(poleX, bottomY - h - 4); ctx.stroke();
    ctx.beginPath(); ctx.arc(poleX, bottomY - h - 6, 3, 0, 7);
    ctx.fillStyle = "#e8c877"; ctx.fill();
    return;
  }
  var img = team ? flagEnemy : flagAlly;
  var fw = h * img.naturalWidth / img.naturalHeight;
  var fx = poleX - fw * 0.03;
  var fy = bottomY - h;
  if (opts && opts.ground) {
    /* 接地影: 光源は左上（背景絵と同じ）なので影は右下へ柔らかく */
    ctx.save();
    ctx.translate(poleX + h * 0.15, bottomY + 2);
    ctx.scale(1, 0.3);
    var gg = ctx.createRadialGradient(0, 0, 0, 0, 0, h * 0.3);
    gg.addColorStop(0, "rgba(12,18,10,0.42)");
    gg.addColorStop(0.65, "rgba(12,18,10,0.2)");
    gg.addColorStop(1, "rgba(12,18,10,0)");
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(0, 0, h * 0.3, 0, 7); ctx.fill();
    ctx.restore();
  }
  if (opts && opts.glow) {
    ctx.save();
    ctx.shadowColor = team ? "rgba(255,96,48,0.55)" : "rgba(84,166,255,0.55)";
    ctx.shadowBlur = 15; ctx.shadowOffsetY = 2;
    ctx.drawImage(img, fx, fy, fw, h);
    ctx.restore();
  }
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 6; ctx.shadowOffsetY = 3;
  ctx.drawImage(img, fx, fy, fw, h);
  ctx.restore();
  if (opts && opts.ground) {
    /* 竿受けの金具: 竿の下端を小さな円盤で受け、浮いて見せない */
    ctx.save();
    ctx.beginPath(); ctx.arc(poleX, bottomY - 2, 4.2, 0, 7);
    ctx.fillStyle = "#241a0e"; ctx.fill();
    ctx.lineWidth = 1.4; ctx.strokeStyle = "#e8c877"; ctx.stroke();
    ctx.beginPath(); ctx.arc(poleX, bottomY - 2, 1.4, 0, 7);
    ctx.fillStyle = "#f6e2a0"; ctx.fill();
    ctx.restore();
  }
}
/* 勝敗画面の紋章（円形メダルWebP）。両軍とも正式国旗中央の
   ライオン紋章盾を切り出したもの。勝利＝マリティア紋章、
   敗北＝エストリア紋章。敗北側も先読みしておく */
["assets/emblem-maritia.webp", "assets/emblem-estria.webp",
 "assets/emblem-ferlara.webp"].forEach(function (src) {
  var im = new Image(); im.src = src;
});
function setEmblem(id, win) {
  var el = document.getElementById(id);
  var foe = campaign && campaign.chapter === 2 ? "ferlara" : "estria";
  el.src = win ? "assets/emblem-maritia.webp" :
    "assets/emblem-" + foe + ".webp";
  el.alt = win ? "マリティア紋章" : enemyNation() + "紋章";
  el.hidden = false;
}
function drawStrategy() {
  var cv2 = document.getElementById("stratCv");
  var c = cv2.getContext("2d");
  c.setTransform(2, 0, 0, 2, 0, 0);
  function Y(y) { return y * SY; }
  /* 背景画像（読み込み前・失敗時は地色のみで道とノードは描く）。
     第二章は横長マップ絵。縦画面は拡大表示で上下に余白が出るため、
     同じ絵を暗くぼかした下地（cover）を敷いて地図を額装する */
  var ch2 = isWideMap();
  var mapRect = ch2 ? ch2MapRect() : null;
  var U = ch2 ? mapRect.u : 1;   /* ノード等の大きさの倍率 */
  if (ch2) {
    var duskP = ch2SyncPhase();
    var hint = document.getElementById("mapPanHint");
    if (hint) hint.hidden = mapRect.fit;
    var ch3Img = campaign.chapter === 3 && stratBgCh3Ready ?
      stratBgCh3 : null;
    var dayImg = ch3Img || (stratBgCh2DayReady ? stratBgCh2Day : null);
    var duskImg = ch3Img || (stratBgCh2DuskReady ? stratBgCh2Dusk : null);
    var baseImg = duskP >= 1 ? (duskImg || dayImg) : (dayImg || duskImg);
    /* 下地: 暗い紺のグラデーション＋絵のcoverを薄く */
    var bgG = c.createLinearGradient(0, 0, 0, SH);
    if (duskP > 0.5) { bgG.addColorStop(0, "#241426"); bgG.addColorStop(1, "#120e1e"); }
    else { bgG.addColorStop(0, "#10233c"); bgG.addColorStop(1, "#081426"); }
    c.fillStyle = bgG; c.fillRect(0, 0, SW, SH);
    if (baseImg) {
      var coverW = Math.max(SW, SH * CH2_MAP_ASPECT);
      var coverH = coverW / CH2_MAP_ASPECT;
      c.save();
      c.globalAlpha = 0.32;
      c.drawImage(baseImg, (SW - coverW) / 2, (SH - coverH) / 2, coverW, coverH);
      c.restore();
      c.fillStyle = "rgba(6,10,20,0.45)"; c.fillRect(0, 0, SW, SH);
    }
    /* 地図本体（昼→夕焼けクロスフェード）＋金縁の額 */
    c.save();
    c.shadowColor = "rgba(0,0,0,0.65)"; c.shadowBlur = 18; c.shadowOffsetY = 6;
    c.fillStyle = "#1c2c1e";
    c.fillRect(mapRect.x, mapRect.y, mapRect.w, mapRect.h);
    c.restore();
    if (dayImg && duskP < 1)
      c.drawImage(dayImg, mapRect.x, mapRect.y, mapRect.w, mapRect.h);
    if (duskImg && duskP > 0) {
      c.save(); c.globalAlpha = duskP;
      c.drawImage(duskImg, mapRect.x, mapRect.y, mapRect.w, mapRect.h);
      c.restore();
    }
    if (!dayImg && !duskImg) {
      var g2 = c.createLinearGradient(0, mapRect.y, 0, mapRect.y + mapRect.h);
      g2.addColorStop(0, "#8fae66"); g2.addColorStop(1, "#4f703e");
      c.fillStyle = g2;
      c.fillRect(mapRect.x, mapRect.y, mapRect.w, mapRect.h);
    }
    /* 絵の明暗に負けない薄い暗幕（夕焼け時は少し強く鬼気迫る） */
    c.fillStyle = duskP > 0.5 ? "rgba(24,8,16,0.20)" : "rgba(18,24,16,0.10)";
    c.fillRect(mapRect.x, mapRect.y, mapRect.w, mapRect.h);
    var vg2 = c.createLinearGradient(0, mapRect.y, 0, mapRect.y + mapRect.h);
    vg2.addColorStop(0, "rgba(10,16,24,0.18)");
    vg2.addColorStop(0.2, "rgba(10,16,24,0)");
    vg2.addColorStop(0.85, "rgba(10,16,24,0)");
    vg2.addColorStop(1, "rgba(10,16,24,0.20)");
    c.fillStyle = vg2;
    c.fillRect(mapRect.x, mapRect.y, mapRect.w, mapRect.h);
    c.lineWidth = 2.4; c.strokeStyle = "rgba(217,180,95,0.9)";
    c.strokeRect(mapRect.x + 1, mapRect.y + 1, mapRect.w - 2, mapRect.h - 2);
    c.lineWidth = 1; c.strokeStyle = "rgba(20,16,8,0.7)";
    c.strokeRect(mapRect.x + 4, mapRect.y + 4, mapRect.w - 8, mapRect.h - 8);
  } else if (stratBgReady) {
    c.drawImage(stratBg, 0, 0, SW, SH);
    /* 絵の明暗に負けないよう全体に薄い暗幕＋上下の締め */
    c.fillStyle = "rgba(18,24,16,0.14)";
    c.fillRect(0, 0, SW, SH);
    var vg = c.createLinearGradient(0, 0, 0, SH);
    vg.addColorStop(0, "rgba(10,16,24,0.20)");
    vg.addColorStop(0.18, "rgba(10,16,24,0)");
    vg.addColorStop(0.85, "rgba(10,16,24,0)");
    vg.addColorStop(1, "rgba(10,16,24,0.22)");
    c.fillStyle = vg; c.fillRect(0, 0, SW, SH);
  } else {
    var grd = c.createLinearGradient(0, 0, 0, SH);
    grd.addColorStop(0, "#7d9a5c"); grd.addColorStop(1, "#4c6b3e");
    c.fillStyle = grd; c.fillRect(0, 0, SW, SH);
  }
  c.textAlign = "center"; c.textBaseline = "middle";
  c.lineCap = "round"; c.lineJoin = "round";
  /* 金縁の質感: 左上から光が当たった金属グラデーション
     （濃い金→明るい金→ハイライト→濃い金）。単色の金線は使わない */
  function goldGrad(x0, y0, x1, y1) {
    var g = c.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, "#8a6220"); g.addColorStop(0.25, "#d9b45f");
    g.addColorStop(0.45, "#fff3c0"); g.addColorStop(0.58, "#eccd7e");
    g.addColorStop(0.8, "#a67f34"); g.addColorStop(1, "#6e521f");
    return g;
  }
  /* 縁の左上に細いハイライトの弧（光の反射） */
  function goldHighlight(x, y, r) {
    c.beginPath(); c.arc(x, y, r, Math.PI * 0.95, Math.PI * 1.55);
    c.lineWidth = 1.4; c.strokeStyle = "rgba(255,248,214,0.75)"; c.stroke();
  }
  /* 道: 金色に光る点線のルートライン（参考画像） */
  EDGES.forEach(function (e) {
    /* 寄り道への道はキー戦場クリアで出現する（第三章） */
    if (!stratNodeVisible(NODES[e[0]]) || !stratNodeVisible(NODES[e[1]]))
      return;
    var a = nodeXY(NODES[e[0]]), b = nodeXY(NODES[e[1]]);
    var frontier = canAttack(NODES[e[0]]) || canAttack(NODES[e[1]]);
    var bothOwned = campaign.owned[e[0]] && campaign.owned[e[1]];
    c.save();
    c.shadowColor = "rgba(255,180,60,0.75)"; c.shadowBlur = (frontier ? 12 : 8) * U;
    c.strokeStyle = "rgba(58,38,8,0.65)"; c.lineWidth = 8.5 * U;
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    c.strokeStyle = frontier ? "rgba(255,176,66,0.95)" :
      bothOwned ? "rgba(232,200,119,0.95)" : "rgba(216,178,96,0.82)";
    c.lineWidth = (frontier ? 5 : 4.2) * U;
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    c.restore();
    /* 点線の芯（丸ドット） */
    c.strokeStyle = frontier ? "#fff6da" : "rgba(255,243,207,0.92)";
    c.lineWidth = 3.1 * U; c.setLineDash([0.1, 12.5 * U]);
    c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    c.setLineDash([]);
  });
  /* 道の出現: 新しい道の線そのものを太く光らせ、点線と光点を
     流して目立たせる。数秒で通常表示に戻る（文字通知は出さない） */
  if (ch3RoadReveal && ch3RoadReveal.start) {
    var rp = (performance.now() - ch3RoadReveal.start) / ch3RoadReveal.dur;
    if (rp < 1) {
      var rNow = performance.now();
      var rAlpha = Math.max(0, Math.min(1, rp * 5, (1 - rp) * 4));
      var rPulse = coinReduceMotion ? 0.7 :
        0.65 + 0.35 * Math.sin(rNow / 140);
      c.save();
      c.lineCap = "round";
      ch3RoadReveal.edges.forEach(function (e, ei) {
        var a = nodeXY(NODES[e[0]]), b = nodeXY(NODES[e[1]]);
        c.shadowColor = "rgba(255,190,70," + (0.9 * rAlpha) + ")";
        c.shadowBlur = 24 * U;
        c.strokeStyle = "rgba(255,190,70," + (0.5 * rAlpha * rPulse) + ")";
        c.lineWidth = (13 + 3 * rPulse) * U;
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        c.shadowBlur = 12 * U;
        c.strokeStyle = "rgba(255,246,218," + (0.95 * rAlpha) + ")";
        c.lineWidth = 5 * U;
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
        if (!coinReduceMotion) {
          /* 流れる点線 */
          c.strokeStyle = "rgba(255,170,40," + (0.95 * rAlpha) + ")";
          c.lineWidth = 6.5 * U;
          c.setLineDash([0.1, 17 * U]);
          c.lineDashOffset = -(rNow / 16) * U;
          c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
          c.setLineDash([]);
          c.lineDashOffset = 0;
          /* 道を進む光点 */
          var lt = (rNow / 900 + ei * 0.23) % 1;
          var lx2 = a.x + (b.x - a.x) * lt, ly2 = a.y + (b.y - a.y) * lt;
          c.beginPath(); c.arc(lx2, ly2, 6 * U, 0, 7);
          c.fillStyle = "rgba(255,252,235," + rAlpha + ")";
          c.fill();
        }
      });
      /* 出現したノードの脈打つ輪 */
      ch3RoadReveal.ids.forEach(function (id) {
        var p = nodeXY(NODES[id]);
        var rr = (36 + (coinReduceMotion ? 0 : 5 * Math.sin(rNow / 160))) * U;
        c.shadowColor = "rgba(255,190,70," + (0.9 * rAlpha) + ")";
        c.shadowBlur = 16 * U;
        c.beginPath(); c.arc(p.x, p.y, rr, 0, 7);
        c.lineWidth = 4 * U;
        c.strokeStyle = "rgba(255,214,110," + (0.95 * rAlpha) + ")";
        c.stroke();
      });
      c.restore();
      requestAnimationFrame(function () {
        if (screenMode === "strategy" && ch3RoadReveal) drawStrategy();
      });
    }
  }
  /* 施設シルエット（濃紺メダルの上に金〜生成り色で描く自前アイコン） */
  function drawIcon(node, cx, cy, r, cut) {
    var s = r / 27;
    c.save(); c.translate(cx, cy); c.scale(s, s);
    c.fillStyle = "#f6ead0"; c.strokeStyle = "#f6ead0";
    c.lineCap = "round"; c.lineJoin = "round";
    function cren(x, y, w) { /* 城壁の凹凸 */
      for (var i = 0; i < 3; i++) c.fillRect(x + i * (w / 3), y, w / 3 - 1.6, 4.5);
    }
    if (node.id === 0) { /* 野営地: テント＋旗 */
      c.beginPath(); c.moveTo(0, -13); c.lineTo(18, 13); c.lineTo(-18, 13);
      c.closePath(); c.fill();
      c.fillStyle = cut;
      c.beginPath(); c.moveTo(0, -1); c.lineTo(6.5, 13); c.lineTo(-6.5, 13);
      c.closePath(); c.fill();
      c.strokeStyle = "#f6ead0"; c.lineWidth = 2.2 * U;
      c.beginPath(); c.moveTo(0, -13); c.lineTo(0, -20); c.stroke();
      c.fillStyle = "#f6ead0";
      c.beginPath(); c.moveTo(0, -20); c.lineTo(9, -17); c.lineTo(0, -14);
      c.closePath(); c.fill();
      c.fillRect(-19, 14.5, 38, 2.4);
    } else if (node.id === 1) { /* 村: 家2軒 */
      c.fillRect(-17, -2, 19, 15);
      c.beginPath(); c.moveTo(-19.5, -2); c.lineTo(-7.5, -14); c.lineTo(4.5, -2);
      c.closePath(); c.fill();
      c.fillRect(4, 2, 14, 11);
      c.beginPath(); c.moveTo(2, 2); c.lineTo(11, -7); c.lineTo(20, 2);
      c.closePath(); c.fill();
      c.fillStyle = cut;
      c.fillRect(-11, 4, 6, 9); c.fillRect(9, 6, 4.5, 7);
      c.fillRect(-15.5, 2, 3.5, 3.5);
    } else if (node.id === 2) { /* 石橋の関: アーチ橋＋両端の塔 */
      c.fillRect(-19, -13, 8, 24); c.fillRect(11, -13, 8, 24);
      cren(-19, -17.5, 8); cren(11, -17.5, 8);
      c.fillRect(-19, -6, 38, 6);
      c.beginPath(); c.moveTo(-11, 13); c.lineTo(-11, 0);
      c.quadraticCurveTo(0, -9, 11, 0); c.lineTo(11, 13); c.closePath(); c.fill();
      c.fillStyle = cut;
      c.beginPath(); c.moveTo(-6.5, 13); c.lineTo(-6.5, 3);
      c.quadraticCurveTo(0, -3.5, 6.5, 3); c.lineTo(6.5, 13); c.closePath(); c.fill();
      c.fillRect(-16.5, -9, 3, 5); c.fillRect(13.5, -9, 3, 5);
    } else if (node.id === 3) { /* 円形要塞: 円形城壁 */
      c.beginPath(); c.ellipse(0, 3, 19, 13.5, 0, 0, 7); c.fill();
      c.fillStyle = cut;
      c.beginPath(); c.ellipse(0, 1, 12.5, 8, 0, 0, 7); c.fill();
      c.fillStyle = "#f6ead0";
      for (var i = 0; i < 7; i++) {
        var ang = Math.PI + i * Math.PI / 6;
        c.fillRect(Math.cos(ang) * 17.5 - 2.2, 3 + Math.sin(ang) * 12 - 3.4, 4.4, 5);
      }
      c.fillStyle = cut;
      c.beginPath(); c.arc(0, 16.5, 4.6, Math.PI, 0); c.fill();
      c.fillRect(-4.6, 12, 9.2, 4.5);
    } else if (node.id === 4) { /* 見張り塔 */
      c.beginPath(); c.moveTo(-8, 16); c.lineTo(-6, -11); c.lineTo(6, -11);
      c.lineTo(8, 16); c.closePath(); c.fill();
      cren(-8, -15.5, 16);
      c.fillRect(-9.5, -11, 19, 3.4);
      c.fillStyle = cut;
      c.fillRect(-2.4, -6, 4.8, 7);
      c.beginPath(); c.arc(0, 16, 3.6, Math.PI, 0); c.fill();
    } else if (node.id === 5) { /* 農地: 家＋畑の畝＋木 */
      c.fillRect(3, -13, 13, 10);
      c.beginPath(); c.moveTo(1, -13); c.lineTo(9.5, -20); c.lineTo(18, -13);
      c.closePath(); c.fill();
      c.beginPath(); c.arc(-11, -13, 5.5, 0, 7); c.fill();
      c.fillRect(-12.2, -9, 2.4, 6);
      c.beginPath(); c.arc(-2, -15, 4, 0, 7); c.fill();
      c.fillRect(-3, -12, 2, 5);
      c.lineWidth = 2.6;
      [-1, 5, 11].forEach(function (yy) {
        c.beginPath(); c.moveTo(-19, yy + 4);
        c.quadraticCurveTo(0, yy - 3, 19, yy + 4); c.stroke();
      });
      c.fillStyle = cut; c.fillRect(8, -9, 4, 6);
    } else if (node.id === 6) { /* 沼地: 葦＋水面 */
      c.lineWidth = 2.4;
      [[-12, -4], [-5, -11], [3, -8], [11, -3]].forEach(function (o) {
        c.beginPath(); c.moveTo(o[0], 9);
        c.quadraticCurveTo(o[0] + 1.5, o[1] + 6, o[0] + (o[0] < 0 ? -2.5 : 2.5), o[1]);
        c.stroke();
        c.beginPath(); c.ellipse(o[0] + (o[0] < 0 ? -2.5 : 2.5), o[1] - 2.5, 2, 4.4, 0, 0, 7);
        c.fill();
      });
      c.lineWidth = 2.6;
      c.beginPath(); c.ellipse(0, 12.5, 17, 4.6, 0, 0.15, Math.PI - 0.15); c.stroke();
      c.beginPath(); c.ellipse(0, 12.5, 10, 3, 0, Math.PI + 0.3, 7 - 0.3); c.stroke();
    } else { /* エストリア城: 大きな城 */
      c.fillRect(-19, -6, 10, 22); c.fillRect(9, -6, 10, 22);
      cren(-19, -10.5, 10); cren(9, -10.5, 10);
      c.fillRect(-8, -15, 16, 31); cren(-8, -19.5, 16);
      c.fillRect(-19, 6, 38, 10);
      c.fillStyle = cut;
      c.beginPath(); c.arc(0, 16, 5, Math.PI, 0); c.fill();
      c.fillRect(-5, 10, 10, 6);
      c.fillRect(-2, -11, 4, 6); c.fillRect(-15.5, -1, 3.4, 5);
      c.fillRect(12.1, -1, 3.4, 5);
    }
    c.restore();
  }
  function badge(x, y, r, fill, text, fontPx) {
    c.save();
    c.shadowColor = "rgba(0,0,0,0.6)"; c.shadowBlur = 6; c.shadowOffsetY = 2;
    c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = fill; c.fill();
    c.restore();
    c.lineWidth = 2; c.strokeStyle = goldGrad(x - r, y - r, x + r, y + r);
    c.stroke(); goldHighlight(x, y, r - 0.6);
    c.fillStyle = "#fff6da"; c.font = "bold " + fontPx + "px sans-serif";
    c.fillText(text, x, y + 1);
  }
  NODES.forEach(function (node) {
    if (!stratNodeVisible(node)) return;
    var owned = !!campaign.owned[node.id];
    var atk = canAttack(node);
    var isCur = campaign.current === node.id;
    var p = nodeXY(node);
    var r = (node.final ? 34 : 27) * U;   /* ノード直径54px以上（城は大きく。第二章は地図幅に比例） */
    /* 最終目標の城: 星形の飾り縁 */
    if (node.final) {
      c.save();
      c.shadowColor = "rgba(0,0,0,0.55)"; c.shadowBlur = 10 * U; c.shadowOffsetY = 3 * U;
      c.beginPath();
      for (var i = 0; i < 16; i++) {
        var ang = -Math.PI / 2 + i * Math.PI / 8;
        var rr = i % 2 === 0 ? r + 9 * U : r + 2.5 * U;
        var px = p.x + Math.cos(ang) * rr, py = p.y + Math.sin(ang) * rr;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath();
      c.fillStyle = owned ? "#1a56a8" : "#8e2a1e"; c.fill();
      c.restore();
      c.lineWidth = 2.2 * U;
      c.strokeStyle = goldGrad(p.x - r - 9 * U, p.y - r - 9 * U, p.x + r + 9 * U, p.y + r + 9 * U);
      c.stroke();
    }
    /* メダル本体。画像アイコン使用時は円形切り抜き画像を貼り、
       状態は縁の輪の色で示す（青=制圧済み／赤橙=進軍可能／金=通常）。
       未偵察は「？」メダル自体を使う（エストリア城は目標のため姿を残し
       「？」バッジ）。画像が無い場合は従来の自前描画メダル。 */
    var unknown = !owned && !atk && !intelKnown(node);
    var top = owned ? "#2f6fd0" : atk ? "#c8542e" :
      node.final ? "#a83226" : "#274a73";
    var bot = owned ? "#123a75" : atk ? "#7e2418" :
      node.final ? "#641a12" : "#0e2138";
    if (USE_NODE_ICON_IMAGES && nodeIconsReady) {
      var idx = (unknown && !node.final) ? NODE_ICON_UNKNOWN :
        (node.iconIdx != null ? node.iconIdx : NODE_ICON_INDEX[node.id]);
      c.save();
      c.shadowColor = isCur ? "rgba(255,205,80,0.95)" :
        atk ? "rgba(255,130,40,0.85)" :
        owned ? "rgba(70,150,255,0.65)" : "rgba(0,0,0,0.6)";
      c.shadowBlur = (isCur ? 20 : atk ? 15 : 9) * U; c.shadowOffsetY = 3 * U;
      c.beginPath(); c.arc(p.x, p.y, r, 0, 7);
      c.fillStyle = "#0e2138"; c.fill();
      c.restore();
      c.drawImage(nodeIcons, (idx % 3) * 192, Math.floor(idx / 3) * 192,
                  192, 192, p.x - r, p.y - r, r * 2, r * 2);
      c.beginPath(); c.arc(p.x, p.y, r - 1.6 * U, 0, 7);
      c.lineWidth = (owned || atk ? 4 : 2.8) * U;
      c.strokeStyle = owned ? "#4da3ff" : atk ? "#ff7a2e" :
        goldGrad(p.x - r, p.y - r, p.x + r, p.y + r);
      c.stroke();
      goldHighlight(p.x, p.y, r - 1.6 * U);
    } else {
      c.save();
      c.shadowColor = isCur ? "rgba(255,205,80,0.95)" :
        atk ? "rgba(255,130,40,0.8)" : "rgba(0,0,0,0.6)";
      c.shadowBlur = (isCur ? 20 : atk ? 14 : 9) * U; c.shadowOffsetY = 3 * U;
      var grd2 = c.createRadialGradient(p.x - r * 0.35, p.y - r * 0.45, r * 0.2,
                                        p.x, p.y, r * 1.15);
      grd2.addColorStop(0, top); grd2.addColorStop(1, bot);
      c.beginPath(); c.arc(p.x, p.y, r, 0, 7);
      c.fillStyle = grd2; c.fill();
      c.restore();
      c.lineWidth = 3.2 * U;
      c.strokeStyle = goldGrad(p.x - r, p.y - r, p.x + r, p.y + r); c.stroke();
      goldHighlight(p.x, p.y, r - 0.8 * U);
      c.beginPath(); c.arc(p.x, p.y, r - 3.4 * U, 0, 7);
      c.lineWidth = 1.1 * U; c.strokeStyle = "rgba(255,243,207,0.65)"; c.stroke();
      drawIcon(node, p.x, p.y, r, bot);
    }
    if (isCur) { /* 現在地: 金色に光るリング */
      c.beginPath(); c.arc(p.x, p.y, r + 4.5 * U, 0, 7);
      c.lineWidth = 3.4 * U;
      c.strokeStyle = goldGrad(p.x - r, p.y - r, p.x + r, p.y + r); c.stroke();
      goldHighlight(p.x, p.y, r + 4.5 * U);
    }
    if (campaign.selected === node.id && !isCur) {
      c.beginPath(); c.arc(p.x, p.y, r + 5.5 * U, 0, 7);
      c.lineWidth = 3 * U; c.strokeStyle = "#fff3cf"; c.stroke();
    }
    /* 所有マーク（アイコン版22px）: 翻る旗が立つ現在地とエストリア城
       以外の、所有が分かっているノードの左下の縁に小さく重ねる。
       右上のバッジ（攻／情）と対角で釣り合い、名前プレート（下）とも
       重ならない。翻る旗（60〜68）とは約3倍の大小差で主従を付ける。
       未偵察ノードには出さない（所有を明かさない）。行軍中は現在地の
       旗が移動するので、出発ノードにもこのマークを残す。 */
    var waveHere = (isCur && !marchState) || (node.final && !owned);
    if (USE_FLAG_IMAGES && !waveHere && (owned || intelKnown(node))) {
      var oImg = owned ? (flagIconAllyReady ? flagIconAlly : null) :
                         (flagIconEnemyReady ? flagIconEnemy : null);
      if (oImg) {
        var os = 22 * U, ox = p.x - r * 0.72, oy = p.y + r * 0.72;
        c.save();
        c.shadowColor = "rgba(0,0,0,0.6)";
        c.shadowBlur = 4 * U; c.shadowOffsetY = 2 * U;
        c.drawImage(oImg, ox - os / 2, oy - os / 2, os, os);
        c.restore();
        c.beginPath(); c.arc(ox, oy, os / 2 - 0.5, 0, 7);
        c.lineWidth = Math.max(0.6, U); c.strokeStyle = "rgba(20,16,8,0.55)"; c.stroke();
      }
    }
  });
  /* 翻る旗（現在地＝マリティア／エストリア城＝エストリア）。
     竿はノード左縁の外側（中心から半径+3）に立て、付け根は中心より
     6px下の縁に置く。布は竿の右へ翻ってノード中心の真上に収まり、
     アイコンの下半分と名前プレートは隠れない。竿がアイコン中央を
     貫かないので施設の絵も読める。東端のノード（見張り塔・城）でも
     布の右端は画面端から30px以上離れ、窮屈にならない。
     バッジと名前プレートはこの後に描くので、旗布に覆われない。 */
  function stratFlag(team, p, r) {
    var fh = (r > 30 * U ? STRAT_FLAG_H_CASTLE : STRAT_FLAG_H) * U;
    drawFlagImage(c, team, p.x - r - 3 * U, p.y + 6 * U, fh,
                  { glow: true, ground: true });
  }
  var finNode = finalNode();
  var castleP = nodeXY(finNode);
  if (USE_FLAG_IMAGES && (flagEnemyReady || flagFerlaraReady) &&
      !campaign.owned[finNode.id] && campaign.current !== finNode.id)
    stratFlag(1, castleP, 34 * U);
  var curNode = NODES[campaign.current];
  var cur = nodeXY(curNode);
  if (USE_FLAG_IMAGES && flagAllyReady && !marchState) {
    stratFlag(0, cur, (curNode.final ? 34 : 27) * U);
  } else if (!marchState) {
    /* 従来表示: 自前描画の小旗（竿は画像版と同じく左縁に立てる） */
    var curR = (curNode.final ? 34 : 27) * U;
    var poleX = cur.x - curR - 3 * U;
    c.strokeStyle = "#2a1f10"; c.lineWidth = 3 * U;
    c.beginPath(); c.moveTo(poleX, cur.y + 6 * U);
    c.lineTo(poleX, cur.y - curR - 22 * U);
    c.stroke();
    var flagGrd = c.createLinearGradient(poleX, 0, poleX + 27 * U, 0);
    flagGrd.addColorStop(0, "#2f7fe0"); flagGrd.addColorStop(1, "#1a56a8");
    c.fillStyle = flagGrd;
    c.beginPath(); c.moveTo(poleX, cur.y - curR - 22 * U);
    c.lineTo(poleX + 27 * U, cur.y - curR - 15 * U);
    c.lineTo(poleX, cur.y - curR - 8 * U); c.closePath(); c.fill();
    c.lineWidth = 1.2 * U;
    c.strokeStyle = goldGrad(poleX, cur.y - curR - 22 * U,
                             poleX + 27 * U, cur.y - curR - 8 * U);
    c.stroke();
  }
  /* バッジと名前プレートは旗より手前に描く（UI層が絵に覆われない）。
     第二章で画面外のノードはプレートを端に寄せず描かない。
     全体表示で小さいときは、現在地・選択中・前線・最終目標だけに
     名前を出し、地形の目印を隠さない（他はタップで名前が出る） */
  NODES.forEach(function (node) {
    if (!stratNodeVisible(node)) return;
    var owned = !!campaign.owned[node.id];
    var atk = canAttack(node);
    var p = nodeXY(node);
    var r = (node.final ? 34 : 27) * U;
    /* 中心が画面外のノードはバッジ・プレートを端に寄せず描かない */
    if (p.x < 2 || p.x > SW - 2 || p.y < -r - 4 || p.y > SH + r + 4)
      return;
    var unknown = !owned && !atk && !intelKnown(node);
    /* バッジ: 攻／斥候中／情報あり。未偵察の「？」はメダル自体が示す
       （画像なし・エストリア城のみ「？」バッジ） */
    var bx = p.x + r * 0.8, by = p.y - r * 0.8;
    if (atk) {
      badge(bx, by, 12 * U, "#c63a1e", "攻", 14 * U);
    } else if (unknown) {
      var left = campaign.scouts[node.id];
      if (left != null) badge(bx, by, 13 * U, "#3a5fa8", "斥" + left, 11 * U);
      else if (!(USE_NODE_ICON_IMAGES && nodeIconsReady) || node.final)
        badge(bx, by, 11.5 * U, "#12263f", "？", 14 * U);
    } else if (!owned && campaign.intel[node.id]) {
      badge(bx, by, 11.5 * U, "#1e6a5e", "情", 13 * U);
    }
    /* 第三章は寄り道を隠した分、地名ラベルを全体表示でも常時出す */
    var showLabel = !ch2 || campaign.chapter === 3 || U >= 0.72 || atk ||
      node.final || campaign.current === node.id ||
      campaign.selected === node.id;
    if (!showLabel) return;
    /* 名前プレート: 濃紺の丸みプレート＋金縁、白文字。
       第二章は labelSide（上下）で地形の目印を避ける */
    var fontPx = Math.max(10, 14 * U);
    c.font = "bold " + fontPx + "px sans-serif";
    var plateH = Math.max(19, 26 * U);
    var tw = c.measureText(node.name).width + 22 * U;
    var lx = Math.max(4, Math.min(SW - tw - 4,
      p.x + (node.labelDx || 0) * U - tw / 2));
    var ly;
    if (ch2 && node.labelSide === "above") ly = p.y - r - 6 * U - plateH;
    else ly = p.y + r + 6 * U;
    if (ly + plateH > SH - 2) ly = p.y - r - 6 * U - plateH;
    if (ly < 2) ly = p.y + r + 6 * U;
    c.save();
    c.shadowColor = "rgba(0,0,0,0.6)";
    c.shadowBlur = 7 * U; c.shadowOffsetY = 2 * U;
    c.fillStyle = "rgba(10,26,46,0.95)";
    c.beginPath(); c.roundRect(lx, ly, tw, plateH, plateH / 2); c.fill();
    c.restore();
    c.lineWidth = 1.9 * U;
    c.strokeStyle = goldGrad(lx, ly, lx + tw, ly + plateH);
    c.stroke();
    /* プレート上辺の細いハイライト */
    c.beginPath();
    c.roundRect(lx + 1.4 * U, ly + 1.4 * U, tw - 2.8 * U, plateH - 2.8 * U,
                plateH / 2 - 1.4 * U);
    c.lineWidth = 0.8 * U; c.strokeStyle = "rgba(255,246,210,0.30)"; c.stroke();
    c.fillStyle = "#ffffff";
    c.fillText(node.name, lx + tw / 2, ly + plateH / 2 + 0.5);
  });
  /* 画面外の前線への案内矢印（第二章・拡大表示時） */
  if (ch2 && !mapRect.fit) {
    NODES.forEach(function (node) {
      if (!canAttack(node)) return;
      var p = nodeXY(node);
      if (p.x >= 0 && p.x <= SW) return;
      var dir = p.x < 0 ? -1 : 1;
      var ax = dir < 0 ? 20 : SW - 20;
      var ay = Math.max(36, Math.min(SH - 36, p.y));
      c.save();
      c.shadowColor = "rgba(255,150,50,0.9)"; c.shadowBlur = 12;
      c.fillStyle = "#c63a1e";
      c.beginPath(); c.arc(ax, ay, 17, 0, 7); c.fill();
      c.restore();
      c.lineWidth = 2; c.strokeStyle = goldGrad(ax - 17, ay - 17, ax + 17, ay + 17);
      c.beginPath(); c.arc(ax, ay, 17, 0, 7); c.stroke();
      c.fillStyle = "#fff6da"; c.font = "bold 15px sans-serif";
      c.fillText(dir < 0 ? "◀攻" : "攻▶", ax, ay + 1);
    });
  }
  /* 行軍線: 金色の線が伸び、旗が先端と一緒に移動する */
  if (marchState) {
    var mf = nodeXY(NODES[marchState.fromId]);
    var mt = nodeXY(NODES[marchState.toId]);
    var mp = marchState.p;
    var mx = mf.x + (mt.x - mf.x) * mp;
    var my = mf.y + (mt.y - mf.y) * mp;
    /* 到着先の脈動リング */
    c.save();
    c.globalAlpha = 0.35 + 0.65 * mp;
    c.beginPath(); c.arc(mt.x, mt.y, (36 + 5 * Math.sin(mp * Math.PI * 3)) * U, 0, 7);
    c.lineWidth = 3.4 * U; c.strokeStyle = "#ffd166";
    c.shadowColor = "rgba(255,190,70,0.9)"; c.shadowBlur = 14 * U;
    c.stroke();
    c.restore();
    /* 線本体: 暗い下地＋金の芯＋白い点線 */
    c.save();
    c.lineCap = "round";
    c.shadowColor = "rgba(255,180,60,0.95)"; c.shadowBlur = 16 * U;
    c.strokeStyle = "rgba(58,38,8,0.8)"; c.lineWidth = 10 * U;
    c.beginPath(); c.moveTo(mf.x, mf.y); c.lineTo(mx, my); c.stroke();
    c.strokeStyle = "#f5b93c"; c.lineWidth = 5.6 * U;
    c.beginPath(); c.moveTo(mf.x, mf.y); c.lineTo(mx, my); c.stroke();
    c.shadowBlur = 0;
    c.strokeStyle = "#fff6da"; c.lineWidth = 2.6 * U;
    c.setLineDash([0.1, 11 * U]);
    c.beginPath(); c.moveTo(mf.x, mf.y); c.lineTo(mx, my); c.stroke();
    c.setLineDash([]);
    c.restore();
    /* 移動する自軍旗（現在地と同じ大きさ・竿位置で滑らかにつながる。
       接地影がルート線の上を一緒に移動し、行軍の実在感を出す） */
    if (USE_FLAG_IMAGES && flagAllyReady) {
      drawFlagImage(c, 0, mx - 30 * U, my + 6 * U, STRAT_FLAG_H * U,
                    { glow: true, ground: true });
    } else {
      c.strokeStyle = "#2a1f10"; c.lineWidth = 3 * U;
      c.beginPath(); c.moveTo(mx - 28 * U, my + 6 * U);
      c.lineTo(mx - 28 * U, my - 40 * U); c.stroke();
      c.fillStyle = "#2f7fe0";
      c.beginPath(); c.moveTo(mx - 28 * U, my - 40 * U);
      c.lineTo(mx - 1 * U, my - 33 * U);
      c.lineTo(mx - 28 * U, my - 26 * U); c.closePath(); c.fill();
    }
    /* 先端の光点 */
    c.save();
    c.beginPath(); c.arc(mx, my, 5 * U, 0, 7);
    c.fillStyle = "#fff3cf";
    c.shadowColor = "rgba(255,210,100,1)"; c.shadowBlur = 16 * U;
    c.fill();
    c.restore();
  }
}

/* ---------- 描画 ---------- */
var cv = document.getElementById("cv");
var g = cv.getContext("2d");

function rng(seed) {
  var s = seed;
  return function () { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff; };
}
var bgCanvas = document.createElement("canvas");
function renderBG() {
  bgCanvas.width = W * 2; bgCanvas.height = Math.round(H * 2);
  var b = bgCanvas.getContext("2d");
  b.setTransform(2, 0, 0, 2, 0, 0);
  /* 一枚絵の戦場: 絵は設計390x700の2倍で地形判定に合わせて描かれて
     いるので、戦場全体（W x H）へそのまま引き伸ばす。地形ポリゴンの
     y換算（YS=H/700）と同じ伸縮になり、縦横どちらの画面でも絵と
     判定がずれない。地形のベタ塗りは描かない（拠点の所有表示は
     drawBases、地形ラベルは情報トグルON時のみ drawTerrainLabels） */
  var painted = paintedFieldImg();
  if (painted) {
    b.drawImage(painted, 0, 0, W, H);
    /* 地形ラベルは背景に焼き込まず、情報トグルON時に drawTerrainLabels で重ねる */
    return;
  }
  var rand = rng(12345);
  var grad = b.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#8fae6b"); grad.addColorStop(1, "#7da05e");
  b.fillStyle = grad; b.fillRect(0, 0, W, H);
  for (var i = 0; i < 130; i++) {
    b.fillStyle = rand() > 0.5 ? "rgba(255,255,220,0.055)" : "rgba(40,80,30,0.065)";
    b.beginPath();
    b.ellipse(rand() * W, rand() * H, 22 + rand() * 44, 13 + rand() * 24, rand() * 3, 0, 7);
    b.fill();
  }
  var COL = { water:"#3f7f9e", bridge:"#b08a5a", ford:"#c9b083", forest:"#466f43",
              rock:"#7b786e", road:"#cbb27f", town:"#e0d3ae", castle:"#d8c9a3",
              wheat:"#deb85c", tower:"#9a7a52", dry:"#cbb489", fire:"#5a2c1c",
              field:"#a8bf6a", house:"#c9a87a", stones:"#9db8b0" };
  TERRAIN.forEach(function (pair, idx) {
    var name = pair[0], p = pair[1];
    b.save();
    b.beginPath(); b.moveTo(p[0], p[1]);
    for (var i = 2; i < p.length; i += 2) b.lineTo(p[i], p[i+1]);
    b.closePath();
    b.fillStyle = COL[name]; b.fill(); b.clip();
    var r2 = rng(777 + idx * 131);
    var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
    for (var j = 0; j < p.length; j += 2) {
      minX = Math.min(minX, p[j]); maxX = Math.max(maxX, p[j]);
      minY = Math.min(minY, p[j+1]); maxY = Math.max(maxY, p[j+1]);
    }
    var area = (maxX - minX) * (maxY - minY);
    if (name === "water") {
      b.strokeStyle = "rgba(255,255,255,0.38)"; b.lineWidth = 2.4;
      var nw = Math.min(90, Math.round(area / 260));
      for (var n = 0; n < nw; n++) {
        var x = minX + r2() * (maxX - minX), y = minY + r2() * (maxY - minY);
        b.beginPath(); b.arc(x, y, 7 + r2() * 7, 0.3, 2.8); b.stroke();
      }
    } else if (name === "bridge") {
      b.strokeStyle = "rgba(90,60,30,0.55)"; b.lineWidth = 2.4;
      for (var y2 = minY; y2 < maxY; y2 += 16) {
        b.beginPath(); b.moveTo(minX, y2); b.lineTo(maxX, y2); b.stroke();
      }
      b.strokeStyle = "rgba(70,45,20,0.85)"; b.lineWidth = 6;
      b.beginPath(); b.moveTo(minX + 4, minY); b.lineTo(minX + 4, maxY); b.stroke();
      b.beginPath(); b.moveTo(maxX - 4, minY); b.lineTo(maxX - 4, maxY); b.stroke();
    } else if (name === "ford") {
      b.fillStyle = "rgba(120,100,70,0.5)";
      var nf = Math.min(60, Math.round(area / 300));
      for (var n2 = 0; n2 < nf; n2++) {
        var x2 = minX + r2() * (maxX - minX), y3 = minY + r2() * (maxY - minY);
        b.beginPath(); b.ellipse(x2, y3, 6 + r2() * 8, 4 + r2() * 5, r2() * 3, 0, 7); b.fill();
      }
      b.strokeStyle = "rgba(255,255,255,0.4)"; b.lineWidth = 2;
      for (var n3 = 0; n3 < 18; n3++) {
        var x3 = minX + r2() * (maxX - minX), y4 = minY + r2() * (maxY - minY);
        b.beginPath(); b.arc(x3, y4, 6 + r2() * 5, 0.3, 2.8); b.stroke();
      }
    } else if (name === "road") {
      b.strokeStyle = "rgba(120,95,55,0.4)"; b.lineWidth = 2.6; b.setLineDash([9, 9]);
      b.beginPath();
      if (maxY - minY > maxX - minX) {
        b.moveTo((minX + maxX) / 2, minY); b.lineTo((minX + maxX) / 2, maxY);
      } else {
        b.moveTo(minX, (minY + maxY) / 2); b.lineTo(maxX, (minY + maxY) / 2);
      }
      b.stroke(); b.setLineDash([]);
    } else if (name === "forest") {
      var nt = Math.min(46, Math.max(10, Math.round(area / 420)));
      for (var n4 = 0; n4 < nt; n4++) {
        var x4 = minX + r2() * (maxX - minX), y5 = minY + r2() * (maxY - minY);
        if (!inPoly(x4, y5, p)) continue;
        var tr = 15 + r2() * 10;
        b.fillStyle = "rgba(30,55,28,0.5)";
        b.beginPath(); b.ellipse(x4, y5 + tr * 0.55, tr * 0.9, tr * 0.34, 0, 0, 7); b.fill();
        b.fillStyle = r2() > 0.5 ? "#2f5a35" : "#3a6b40";
        b.beginPath(); b.arc(x4, y5, tr, 0, 7); b.fill();
        b.fillStyle = "rgba(255,255,255,0.13)";
        b.beginPath(); b.arc(x4 - tr * 0.3, y5 - tr * 0.32, tr * 0.42, 0, 7); b.fill();
      }
    } else if (name === "rock") {
      var nr = Math.min(30, Math.max(6, Math.round(area / 1100)));
      for (var n5 = 0; n5 < nr; n5++) {
        var x5 = minX + r2() * (maxX - minX), y6 = minY + r2() * (maxY - minY);
        if (!inPoly(x5, y6, p)) continue;
        var s = 17 + r2() * 13;
        b.fillStyle = "#8d897c"; b.strokeStyle = "rgba(50,48,42,0.6)"; b.lineWidth = 2.2;
        b.beginPath();
        b.moveTo(x5 - s, y6 + s * 0.75); b.lineTo(x5, y6 - s);
        b.lineTo(x5 + s, y6 + s * 0.75); b.closePath(); b.fill(); b.stroke();
        b.fillStyle = "rgba(255,255,255,0.22)";
        b.beginPath();
        b.moveTo(x5, y6 - s); b.lineTo(x5 + s * 0.45, y6 - s * 0.1);
        b.lineTo(x5, y6 + s * 0.1); b.closePath(); b.fill();
      }
    } else if (name === "wheat") {
      b.strokeStyle = "rgba(160,116,32,0.65)"; b.lineWidth = 2.2;
      for (var wx = minX + 8; wx < maxX; wx += 15) {
        b.beginPath(); b.moveTo(wx, maxY);
        b.quadraticCurveTo(wx + 4, (minY + maxY) / 2, wx, minY + 6);
        b.stroke();
      }
      b.fillStyle = "rgba(255,236,160,0.8)";
      for (var wn = 0; wn < Math.min(70, area / 500); wn++) {
        b.beginPath();
        b.ellipse(minX + r2() * (maxX - minX), minY + r2() * (maxY - minY),
                  3, 7, 0.4, 0, 7);
        b.fill();
      }
    } else if (name === "tower") {
      var tcx = (minX + maxX) / 2, tcy = (minY + maxY) / 2;
      b.fillStyle = "#7d5f3c";
      b.fillRect(tcx - 24, tcy - 6, 48, 34);
      b.fillStyle = "#5e452a";
      b.beginPath(); b.moveTo(tcx - 30, tcy - 6); b.lineTo(tcx, tcy - 34);
      b.lineTo(tcx + 30, tcy - 6); b.closePath(); b.fill();
      b.strokeStyle = "rgba(46,32,16,0.8)"; b.lineWidth = 3;
      [-16, 0, 16].forEach(function (off) {
        b.beginPath(); b.moveTo(tcx + off, tcy - 4);
        b.lineTo(tcx + off, tcy + 27); b.stroke();
      });
      b.fillStyle = "#f3e2ae";
      b.beginPath(); b.arc(tcx, tcy - 14, 5, 0, 7); b.fill();
    } else if (name === "dry") {
      b.fillStyle = "rgba(120,100,70,0.45)";
      for (var dn = 0; dn < Math.min(60, area / 350); dn++) {
        b.beginPath();
        b.ellipse(minX + r2() * (maxX - minX), minY + r2() * (maxY - minY),
                  7 + r2() * 9, 3.5 + r2() * 4, r2() * 3, 0, 7);
        b.fill();
      }
      b.strokeStyle = "rgba(255,255,255,0.35)"; b.lineWidth = 2;
      for (var dn2 = 0; dn2 < 14; dn2++) {
        var dx = minX + r2() * (maxX - minX), dy = minY + r2() * (maxY - minY);
        b.beginPath(); b.arc(dx, dy, 8 + r2() * 6, 0.3, 2.8); b.stroke();
      }
    } else if (name === "fire") {
      for (var fn = 0; fn < Math.min(80, area / 420); fn++) {
        var fx = minX + r2() * (maxX - minX), fy = minY + r2() * (maxY - minY);
        var fh = 16 + r2() * 22;
        b.fillStyle = r2() > 0.45 ? "rgba(240,110,30,0.9)" :
          "rgba(255,190,60,0.95)";
        b.beginPath(); b.moveTo(fx - 7, fy);
        b.quadraticCurveTo(fx, fy - fh, fx + 7, fy);
        b.closePath(); b.fill();
      }
    } else if (name === "house") {
      b.fillStyle = "#8a5a3a";
      var hw = Math.min(64, (maxX - minX) * 0.72), hh = Math.min(44, (maxY - minY) * 0.55);
      var hcx = (minX + maxX) / 2, hcy = (minY + maxY) / 2;
      b.fillRect(hcx - hw / 2, hcy - hh / 4, hw, hh);
      b.fillStyle = "#6e452a";
      b.beginPath(); b.moveTo(hcx - hw / 2 - 8, hcy - hh / 4);
      b.lineTo(hcx, hcy - hh / 4 - hh * 0.62);
      b.lineTo(hcx + hw / 2 + 8, hcy - hh / 4); b.closePath(); b.fill();
      b.fillStyle = "#f3e2ae";
      b.fillRect(hcx - 7, hcy + 2, 14, hh * 0.62);
    } else if (name === "field") {
      b.strokeStyle = "rgba(90,120,50,0.55)"; b.lineWidth = 2.4;
      for (var fy2 = minY + 10; fy2 < maxY; fy2 += 15) {
        b.beginPath(); b.moveTo(minX + 4, fy2); b.lineTo(maxX - 4, fy2); b.stroke();
      }
      b.strokeStyle = "rgba(70,110,120,0.5)";
      for (var fx2 = minX + 14; fx2 < maxX; fx2 += 28) {
        b.beginPath(); b.moveTo(fx2, minY + 4); b.lineTo(fx2, maxY - 4); b.stroke();
      }
    } else if (name === "stones") {
      b.fillStyle = "rgba(240,248,244,0.75)";
      for (var sn = 0; sn < 16; sn++) {
        b.beginPath();
        b.ellipse(minX + 8 + r2() * Math.max(8, maxX - minX - 16),
                  minY + 8 + r2() * Math.max(8, maxY - minY - 16),
                  7 + r2() * 7, 4 + r2() * 4, r2() * 3, 0, 7);
        b.fill();
      }
    } else if (name === "town" || name === "castle") {
      b.fillStyle = "rgba(150,125,80,0.35)";
      var nd = Math.round(area / 700);
      for (var n6 = 0; n6 < nd; n6++) {
        var x6 = minX + r2() * (maxX - minX), y7 = minY + r2() * (maxY - minY);
        b.beginPath(); b.arc(x6, y7, 3 + r2() * 4, 0, 7); b.fill();
      }
    }
    b.restore();
    b.beginPath(); b.moveTo(p[0], p[1]);
    for (var i2 = 2; i2 < p.length; i2 += 2) b.lineTo(p[i2], p[i2+1]);
    b.closePath();
    b.strokeStyle = "rgba(0,0,0,0.2)"; b.lineWidth = 2; b.stroke();
  });
  /* 地形ラベルは常時表示しない（情報トグルON時のみ drawTerrainLabels）。
     地形効果の詳細は部隊選択時の情報欄と空き地タップ、ブリーフィングでも伝える */
}

var OWNER_COLOR = ["#1a6fd6", "#d93a26", "#8a7a3a"];   /* 自軍青／敵軍赤 */
function ownerName(owner) {
  return owner === 1 ? enemyNation() :
    ["マリティア", "", "中立"][owner];
}
function baseBBox(base) {
  var p = base.poly, minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
  for (var i = 0; i < p.length; i += 2) {
    minX = Math.min(minX, p[i]); maxX = Math.max(maxX, p[i]);
    minY = Math.min(minY, p[i+1]); maxY = Math.max(maxY, p[i+1]);
  }
  return { x:minX, y:minY, w:maxX - minX, h:maxY - minY };
}
/* 地形ラベル（街道／池／森など）: 情報トグルON時のみ小さなプレートで出す */
function drawTerrainLabels() {
  g.textAlign = "center"; g.textBaseline = "middle";
  SCEN_LABELS.forEach(function (l) {
    g.font = "bold 12px sans-serif";
    var tw = g.measureText(l[0]).width + 14, th = 20;
    var tx = Math.max(3, Math.min(W - tw - 3, l[1] - tw / 2));
    var ty = Math.max(3, Math.min(H - th - 3, l[2] - th / 2));
    g.fillStyle = "rgba(16,24,18,0.72)";
    g.beginPath(); g.roundRect(tx, ty, tw, th, 7); g.fill();
    g.lineWidth = 1.1; g.strokeStyle = "rgba(255,243,192,0.75)"; g.stroke();
    g.fillStyle = "#fff8e2";
    g.fillText(l[0], tx + tw / 2, ty + th / 2 + 1);
  });
}
function drawBases() {
  /* 一枚絵の戦場では建物が絵に描かれているので、自前描画の城・家並みは
     重ねない。所有表示（色の枠・薄い色面・旗・名前ラベル）だけを
     絵の上に読みやすく重ねる */
  var painted = hasPaintedField();
  BASES.forEach(function (base) {
    var p = base.poly, bb = baseBBox(base);
    g.beginPath(); g.moveTo(p[0], p[1]);
    for (var i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i+1]);
    g.closePath();
    var baseSel = selectedBaseId === base.id;
    g.fillStyle = base.owner === 0 ? "rgba(26,111,214,0.10)" :
                  base.owner === 1 ? "rgba(217,58,38,0.10)" : "rgba(160,140,60,0.10)";
    g.fill();
    if (painted) {
      /* 絵の明暗に負けないよう、所有色の枠に細い暗い下地線を敷く */
      g.strokeStyle = "rgba(18,24,16,0.45)"; g.lineWidth = baseSel ? 5 : 3.6; g.stroke();
    }
    g.strokeStyle = OWNER_COLOR[base.owner];
    g.lineWidth = baseSel ? 3 : 2; g.stroke();
    var cx = base.cx, top = bb.y;
    /* 本陣には軍旗画像を立てる（味方本陣＝自軍、敵本陣＝敵陣。敵本陣は
       街表示の戦場もあるため拠点種別によらない。竿の下端は拠点下部で
       ラベルプレートの後ろに隠れる。陥落・制圧で所有が変わったら
       従来の小旗に戻る） */
    var isAllyHome = base.id === allyHomeId && base.owner === 0;
    var isEnemyHome = base.id === enemyHomeId && base.owner === 1;
    var useFlagImage = USE_FLAG_IMAGES &&
      ((isAllyHome && flagAllyReady) || (isEnemyHome && flagEnemyReady));
    if (painted) {
      /* 一枚絵: 建物は描かず、本陣の翻る旗以外は拠点右上の小さい
         両軍マークで所有を示す。自軍／敵軍は円形メダルのアイコン版、
         中立・読み込み前は従来の小旗（白縁＋影で絵の上でも判別できる） */
      var iconImg = base.owner === 0 && flagIconAllyReady ? flagIconAlly :
                    base.owner === 1 && flagIconEnemyReady ? flagIconEnemy : null;
      if (!useFlagImage && USE_FLAG_IMAGES && iconImg) {
        var iw = 36, ih = iw * iconImg.naturalHeight / iconImg.naturalWidth;
        g.save();
        g.shadowColor = "rgba(0,0,0,0.55)"; g.shadowBlur = 4; g.shadowOffsetY = 2;
        g.drawImage(iconImg, bb.x + bb.w - iw - 4, top + 3, iw, ih);
        g.restore();
      } else if (!useFlagImage) {
        var fx = bb.x + bb.w - 13, fy = top + 6;
        g.save();
        g.shadowColor = "rgba(0,0,0,0.5)"; g.shadowBlur = 4; g.shadowOffsetY = 2;
        g.strokeStyle = "#3a2c1c"; g.lineWidth = 3.5; g.lineCap = "round";
        g.beginPath(); g.moveTo(fx, fy + 32); g.lineTo(fx, fy); g.stroke();
        g.beginPath();
        g.moveTo(fx, fy); g.lineTo(fx - 26, fy + 8); g.lineTo(fx, fy + 17);
        g.closePath();
        g.fillStyle = OWNER_COLOR[base.owner]; g.fill();
        g.shadowBlur = 0; g.shadowOffsetY = 0;
        g.lineWidth = 1.8; g.strokeStyle = "rgba(255,252,240,0.95)"; g.stroke();
        g.restore();
      }
    } else if (base.kind === "castle") {
      /* 城: 両塔・城壁・旗（拠点幅いっぱいに大きく） */
      g.fillStyle = "#cfc4ae"; g.strokeStyle = "rgba(70,58,40,0.85)"; g.lineWidth = 2;
      var wallY = top + 16, wallH = 30;
      g.fillRect(cx - 34, wallY, 68, wallH); g.strokeRect(cx - 34, wallY, 68, wallH);
      g.fillRect(cx - 52, top + 8, 24, wallH + 8); g.strokeRect(cx - 52, top + 8, 24, wallH + 8);
      g.fillRect(cx + 28, top + 8, 24, wallH + 8); g.strokeRect(cx + 28, top + 8, 24, wallH + 8);
      g.fillStyle = OWNER_COLOR[base.owner];
      [cx - 40, cx + 40].forEach(function (tx) {
        g.beginPath(); g.moveTo(tx - 16, top + 8); g.lineTo(tx, top - 8);
        g.lineTo(tx + 16, top + 8); g.closePath(); g.fill();
      });
      g.fillStyle = "#4a3b28";
      g.beginPath(); g.arc(cx, wallY + wallH, 9, Math.PI, 0);
      g.fillRect(cx - 9, wallY + wallH - 9, 18, 9); g.fill();
      if (!useFlagImage) {
        /* 従来表示: 自前描画の小旗 */
        g.strokeStyle = "#4a3b28"; g.lineWidth = 3.5;
        g.beginPath(); g.moveTo(cx, wallY); g.lineTo(cx, top - 12); g.stroke();
        g.fillStyle = OWNER_COLOR[base.owner];
        g.beginPath(); g.moveTo(cx, top - 12); g.lineTo(cx + 27, top - 4);
        g.lineTo(cx, top + 4); g.closePath(); g.fill();
      }
    } else {
      /* 街: 家並みと旗 */
      var houses = [[-36, 14], [0, 4], [36, 14]];
      houses.forEach(function (h, hi) {
        var hx = cx + h[0], hy = top + h[1];
        g.fillStyle = "#f0e6cc"; g.strokeStyle = "rgba(70,58,40,0.75)"; g.lineWidth = 2;
        g.fillRect(hx - 16, hy + 12, 32, 24); g.strokeRect(hx - 16, hy + 12, 32, 24);
        g.fillStyle = hi === 1 ? OWNER_COLOR[base.owner] : "#8a5a3a";
        g.beginPath(); g.moveTo(hx - 20, hy + 12); g.lineTo(hx, hy - 4);
        g.lineTo(hx + 20, hy + 12); g.closePath(); g.fill();
        g.fillStyle = "#4a3b28"; g.fillRect(hx - 4, hy + 24, 8, 12);
      });
      if (!useFlagImage) {
        /* 従来表示: 自前描画の小旗 */
        g.strokeStyle = "#4a3b28"; g.lineWidth = 3;
        g.beginPath(); g.moveTo(cx + 50, top + 46); g.lineTo(cx + 50, top + 2); g.stroke();
        g.fillStyle = OWNER_COLOR[base.owner];
        g.beginPath(); g.moveTo(cx + 50, top + 2); g.lineTo(cx + 70, top + 9);
        g.lineTo(cx + 50, top + 16); g.closePath(); g.fill();
      }
    }
    if (useFlagImage) {
      var fh = Math.min(FLAG_H, Math.max(38, bb.h - 6));
      /* 翻る旗は竿の右へ布が広がる。本陣中央の部隊にライオン紋章を
         隠されないよう、自軍は左へ、敵軍はやや右へ寄せて立てる */
      var poleX = isAllyHome ? cx - 54 : cx - 14;
      drawFlagImage(g, isEnemyHome ? 1 : 0, poleX, bb.y + bb.h - 4, fh);
    }
    /* 第三章で到達目標／祠の矩形と重なる拠点は、名前をそちらの
       統合プレート（ch3DrawMarkers）に出すので拠点ラベルは出さない。
       低画面高では矩形の高さが約35pxしかなく、プレート2枚は入らない */
    if (typeof gim !== "undefined" && gim && gim.ch3) {
      var markerRect = gim.goalRect || gim.shrineRect;
      if (markerRect) {
        var mx0 = markerRect[0], my0 = markerRect[1] * YS;
        var mx1 = mx0 + markerRect[2], my1 = my0 + markerRect[3] * YS;
        var ox = Math.min(bb.x + bb.w, mx1) - Math.max(bb.x, mx0);
        var oy = Math.min(bb.y + bb.h, my1) - Math.max(bb.y, my0);
        if (ox > bb.w * 0.5 && oy > bb.h * 0.5) return;
      }
    }
    /* 拠点ラベルは名前だけ常時表示。収入（物・予）は拠点選択時と
       情報トグルON時のみ（所有は枠色と旗で分かる） */
    g.textAlign = "center"; g.textBaseline = "middle";
    var label = base.name +
      ((mapInfoOn || baseSel) ? " 物" + base.food + "・予" + base.men : "");
    g.font = "bold 12.5px sans-serif";
    var pw = g.measureText(label).width + 14, ph = 21;
    var px = Math.max(3, Math.min(W - pw - 3, cx - pw / 2));
    var py = bb.y + bb.h - ph - 3;
    /* 部隊が名札に重なるときは、拠点の中で重なりが一番少ない位置へ逃がす */
    var spots = [[px, py]];
    [py, bb.y + 3].forEach(function (y) {
      [px, Math.max(3, bb.x + 2), Math.min(W - pw - 3, bb.x + bb.w - pw - 2)]
        .forEach(function (x) { spots.push([x, y]); });
    });
    var overlap = function (s) {
      return units.reduce(function (sum, u) {
        var dx = u.x - Math.max(s[0], Math.min(u.x, s[0] + pw));
        var dy = u.y - Math.max(s[1], Math.min(u.y, s[1] + ph));
        return sum + Math.max(0, u.r - Math.hypot(dx, dy));
      }, 0);
    };
    var best = spots.reduce(function (m, s) { return overlap(s) < overlap(m) ? s : m; });
    px = best[0]; py = best[1];
    if (painted) {
      g.save();
      g.shadowColor = "rgba(0,0,0,0.5)"; g.shadowBlur = 6; g.shadowOffsetY = 2;
      g.fillStyle = "rgba(255,252,240,0.9)";
      g.beginPath(); g.roundRect(px, py, pw, ph, 8); g.fill();
      g.restore();
    } else {
      g.fillStyle = "rgba(255,252,240,0.86)";
      g.beginPath(); g.roundRect(px, py, pw, ph, 8); g.fill();
    }
    g.lineWidth = baseSel ? 2 : 1.3;
    g.strokeStyle = OWNER_COLOR[base.owner]; g.stroke();
    g.fillStyle = "#24301f";
    g.fillText(label, px + pw / 2, py + ph / 2 + 1);
  });
}

function unitLabel(u) {
  if (u.reinf) return "増援隊";
  if (u.team && u.name === "エストリア") return "エストリア" + TYPE[u.kind].label;
  return u.name + TYPE[u.kind].label;
}
function draw() {
  var now = fxNow();
  g.setTransform(2, 0, 0, 2, 0, 0);
  var shk = shakeOffset(now);
  if (shk) {
    g.translate(shk.x, shk.y);
    g.drawImage(bgCanvas, -7, -7, W + 14, H + 14);
  } else {
    g.drawImage(bgCanvas, 0, 0, W, H);
  }
  g.textAlign = "center"; g.textBaseline = "middle";
  drawBases();
  if (mapInfoOn) drawTerrainLabels();
  drawGimMarkers(now);

  /* 選択中の移動範囲 */
  if (sel && reach && !sel.moved) {
    g.fillStyle = "rgba(80,180,255,0.22)";
    for (var k = 0; k < GW * GH; k++) {
      if (reach[k] <= sel.mv)
        g.fillRect((k % GW) * S, Math.floor(k / GW) * S, S, S);
    }
  }
  /* 敵ZOC（半径=ユニット半径+22）: 部隊選択中は全敵、敵タップ
     （ターゲット）時はその敵だけ。非選択時は出さない */
  if ((sel && !sel.done) || intentEnemy) {
    units.forEach(function (u) {
      if (!u.team || u.reinf) return;
      if (typeof gimVisible === "function" && !gimVisible(u)) return;
      if (!(sel && !sel.done) && u !== intentEnemy) return;
      var lastStand = hasLastStand(u);
      g.setLineDash([7, 6]);
      g.strokeStyle = lastStand ? "rgba(217,43,31,0.95)" : "rgba(217,58,38,0.8)";
      g.lineWidth = lastStand ? 3.5 : 2.2;
      g.beginPath(); g.arc(u.x, u.y, zocR(u), 0, 7); g.stroke();
      g.setLineDash([]);
    });
  }
  /* 将の指揮範囲（半径COMMAND_R。範囲内の同軍他部隊が攻+3・守+2）。
     ZOCより大きく薄い金の破線で常時表示する */
  units.forEach(function (u) {
    if (u.kind !== "将" || u.hp <= 0) return;
    if (typeof gimVisible === "function" && !gimVisible(u)) return;
    g.setLineDash([3, 7]);
    g.strokeStyle = u.team ? "rgba(232,184,75,0.55)" : "rgba(120,190,255,0.55)";
    g.lineWidth = 2;
    g.beginPath(); g.arc(u.x, u.y, COMMAND_R, 0, 7); g.stroke();
    g.setLineDash([]);
  });
  /* 味方の封鎖線（選択中のみ、ZOC同士が接する味方を細く結ぶ） */
  if (sel && !sel.done) {
    var allies = units.filter(function (u) { return !u.team && !u.reinf; });
    g.strokeStyle = "rgba(47,127,224,0.38)"; g.lineWidth = 5; g.lineCap = "round";
    for (var i = 0; i < allies.length; i++) for (var j = i + 1; j < allies.length; j++) {
      if (dist(allies[i], allies[j]) <= zocR(allies[i]) + zocR(allies[j])) {
        g.beginPath(); g.moveTo(allies[i].x, allies[i].y);
        g.lineTo(allies[j].x, allies[j].y); g.stroke();
      }
    }
  }
  /* 選択中の射程（接敵保証込み。相手の大きさで多少変わるため
     標準サイズの相手に対する到達距離で描く。攻撃可の敵は赤枠） */
  if (sel) {
    g.setLineDash([6, 6]);
    g.strokeStyle = "rgba(220,50,40,0.7)"; g.lineWidth = 2;
    g.beginPath();
    g.arc(sel.x, sel.y,
      Math.max(onTowerAt(sel.x, sel.y) ? Math.max(sel.rg, TOWER_RG) : sel.rg,
        sel.r + 30 + CONTACT_GAP), 0, 7);
    g.stroke();
    g.setLineDash([]);
  }
  /* 敵の意図（橙の矢印） */
  if (intentEnemy && campaign.unlocked.intent && units.indexOf(intentEnemy) >= 0 && !busy && !over &&
      (typeof gimVisible !== "function" || gimVisible(intentEnemy))) {
    if (!intentCache || intentCache.ver !== stateVer || intentCache.unit !== intentEnemy) {
      intentCache = { ver: stateVer, unit: intentEnemy, plan: aiPlan(intentEnemy) };
    }
    var plan = intentCache.plan, e = intentEnemy;
    g.strokeStyle = "#e07b1f"; g.fillStyle = "#e07b1f"; g.lineWidth = 4; g.lineCap = "round";
    g.beginPath(); g.moveTo(e.x, e.y); g.lineTo(plan.dest.x, plan.dest.y); g.stroke();
    var ang = Math.atan2(plan.dest.y - e.y, plan.dest.x - e.x);
    if (dist(e, plan.dest) > 20) {
      g.beginPath();
      g.moveTo(plan.dest.x + Math.cos(ang) * 6, plan.dest.y + Math.sin(ang) * 6);
      g.lineTo(plan.dest.x - Math.cos(ang - 0.45) * 22, plan.dest.y - Math.sin(ang - 0.45) * 22);
      g.lineTo(plan.dest.x - Math.cos(ang + 0.45) * 22, plan.dest.y - Math.sin(ang + 0.45) * 22);
      g.closePath(); g.fill();
    }
    g.lineWidth = 2.5;
    g.beginPath(); g.arc(plan.dest.x, plan.dest.y, 10, 0, 7); g.stroke();
    if (plan.target) {
      g.strokeStyle = "#d92b1f"; g.lineWidth = 2.5;
      g.beginPath(); g.arc(plan.target.x, plan.target.y, plan.target.r + 9, 0, 7); g.stroke();
    }
    var note = plan.reinforce ? "補充を要請する" :
      plan.defending && plan.threat ?
        unitTitle(plan.threat) + "を迎撃（本拠地防衛）" :
      plan.guarding ? plan.objective.short + "を守っている" :
      plan.target ? unitTitle(plan.target) + "を狙う" :
      plan.objective ? plan.objective.short + "へ進む" : "進軍する";
    g.font = "bold 13px sans-serif";
    var nw = g.measureText(note).width + 16;
    var nx = Math.max(3, Math.min(W - nw - 3, e.x - nw / 2));
    var ny = Math.max(3, e.y - e.r - 40);
    g.fillStyle = "rgba(255,246,216,0.96)";
    g.beginPath(); g.roundRect(nx, ny, nw, 23, 7); g.fill();
    g.lineWidth = 1.4; g.strokeStyle = "#a67f34"; g.stroke();
    g.fillStyle = "#8a4a00"; g.fillText(note, nx + nw / 2, ny + 12);
  }

  /* ドラッグ元の残像 */
  if (drag && drag.moved) {
    g.setLineDash([6, 6]);
    g.strokeStyle = "rgba(255,255,255,0.85)"; g.lineWidth = 3;
    g.beginPath(); g.arc(drag.startX, drag.startY, drag.unit.r, 0, 7); g.stroke();
    g.beginPath(); g.moveTo(drag.startX, drag.startY);
    g.lineTo(drag.unit.x, drag.unit.y); g.stroke();
    g.setLineDash([]);
  }

  /* 部隊本体（直径は現在の兵数で決まる。兵150で56px、最大68px、最小36px）。
     陣営色はぱっと見で分かるよう、自軍＝青、敵軍＝赤で統一する
     （細い陣営リング＋細い金の縁＋同色の兵力帯）。リングはLvが高いほど
     わずかに太くし、選択リング（細い金）と攻撃可リング（細い橙の破線）は
     リングの外に置いて区別する。兵力数字は小さく、選択中だけ大きく出す。
     円の中はコインの裏表: 未選択・行動済みは基本クラスアイコン
     （自軍＝紺地／敵＝赤地）、選択中は顔グラ。切り替え時は横に潰れて
     反転する短いアニメーションで裏返る。兵力帯・Lv／済バッジ・HP弧・
     相性バッジは裏返しの間もそのまま残す。行動済みはアイコンを暗くする。 */
  var coinAnimating = false;
  /* 守る対象のNPCは護衛隊と重なれるので、近い位置ではNPCを先に
     描いて操作部隊が隠れないようにする */
  var sorted = units.slice().sort(function (a, b) {
    return (a.y - (a.npc ? 24 : 0)) - (b.y - (b.npc ? 24 : 0));
  });
  sorted.forEach(function (u) {
    if (typeof gimVisible === "function" && !gimVisible(u)) return;
    var flashing = now - u.flash >= 0 && now - u.flash < 160;
    g.save();
    if (u.fxOff && !fxReduced()) {
      var ft = (now - u.fxOff.t0) / u.fxOff.dur;
      if (ft >= 0 && ft < 1) {
        var fe = Math.sin(Math.min(1, ft) * Math.PI);
        g.translate(u.fxOff.dx * fe, u.fxOff.dy * fe);
      } else if (ft >= 1) u.fxOff = null;
    }
    /* 顔リングは細く: 金の縁1.6px＋陣営色リング2.5〜4px（Lv差は微差） */
    var ringW = 2.5 + Math.min(1.5, Math.floor((u.lv - 1) / 2) * 0.75);
    var faceR = u.r - 1.5 - ringW;
    g.beginPath(); g.ellipse(u.x, u.y + u.r * 0.78, u.r * 0.95, u.r * 0.34, 0, 0, 7);
    g.fillStyle = u.npc ? "rgba(40,170,80,0.4)" :
      u.team ? "rgba(210,50,30,0.34)" : "rgba(30,110,230,0.34)";
    g.fill();
    if (u.reinf) {
      var t = units.filter(function (o) { return o.id === u.targetId; })[0];
      if (t) {
        g.setLineDash([4, 7]);
        g.strokeStyle = u.team ? "rgba(210,50,30,0.5)" : "rgba(30,110,230,0.55)";
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(u.x, u.y); g.lineTo(t.x, t.y); g.stroke();
        g.setLineDash([]);
      }
    }
    /* 金の縁（最外周）→ 陣営色リング → 顔、の3層 */
    var goldGrd = g.createLinearGradient(u.x - u.r, u.y - u.r, u.x + u.r, u.y + u.r);
    goldGrd.addColorStop(0, "#fff3c0"); goldGrd.addColorStop(0.5, "#eccd7e");
    goldGrd.addColorStop(1, "#96702c");
    /* コインの裏表を先に決める。味方パーティ9人の顔面は青リング
       焼き込みのユニット円形画像をそのまま出すので、その面では
       ゲーム側の金の縁・陣営リングを描かない（二重リング防止）。
       クラスアイコン面・敵・ガレス・クラヴィスは従来どおり */
    var coinTarget = updateCoin(u, now);
    if (u.coinAngle !== coinTarget) coinAnimating = true;
    var fKey = faceKeyForUnit(u), fImg = fKey ? faceImg(fKey) : null;
    var hasFace = !!(fImg && fImg.complete && fImg.naturalWidth > 0);
    var ucImg = (!u.team && fKey) ? unitCircleImg(fKey) : null;
    var hasUnitCircle = !!(ucImg && ucImg.complete && ucImg.naturalWidth > 0);
    var cImg = u.reinf ? null : classIconImg(u.kind, u.team);
    var hasClassIcon = !!(cImg && cImg.complete && cImg.naturalWidth > 0);
    var faceSide = Math.cos(u.coinAngle) < 0;
    var coinImg = faceSide ?
        (hasUnitCircle ? ucImg : hasFace ? fImg : (hasClassIcon ? cImg : null))
      : (hasClassIcon ? cImg :
          hasUnitCircle ? ucImg : (hasFace ? fImg : null));
    var isCircleCoin = hasUnitCircle && coinImg === ucImg;
    /* 金の縁と陣営リングは輪として描き、裏返し中は内側が透ける */
    if (!isCircleCoin) {
      g.beginPath(); g.arc(u.x, u.y, u.r - 0.8, 0, 7);
      g.lineWidth = 1.6; g.strokeStyle = goldGrd; g.stroke();
    }
    var ringGrd = g.createLinearGradient(u.x, u.y - u.r, u.x, u.y + u.r);
    if (u.npc) {
      ringGrd.addColorStop(0, "#7be495"); ringGrd.addColorStop(0.55, "#2fae5c");
      ringGrd.addColorStop(1, "#1c7a3e");
    } else if (u.team) {
      ringGrd.addColorStop(0, "#ff6a4d"); ringGrd.addColorStop(0.55, "#e83a26");
      ringGrd.addColorStop(1, "#a81f12");
    } else {
      ringGrd.addColorStop(0, "#6db3ff"); ringGrd.addColorStop(0.55, "#2f7fe0");
      ringGrd.addColorStop(1, "#1a56a8");
    }
    if (!isCircleCoin) {
      g.beginPath(); g.arc(u.x, u.y, faceR + ringW / 2, 0, 7);
      g.lineWidth = ringW + 0.5; g.strokeStyle = ringGrd; g.stroke();
    }
    /* コインの裏表（円の中に切り抜き。未読込・増援は漢字表示へ落とす。
       円形画像は切り抜かず承認済みの絵をそのまま出す）。
       角度0＝クラスアイコン面、π＝顔グラ面。横方向だけ |cos| で潰し、
       真横（π/2）を過ぎたら反対面に切り替える */
    var hasCoin = !!coinImg;
    var coinScale = hasCoin ?
      Math.max(0.05, Math.abs(Math.cos(u.coinAngle))) : 1;
    /* 内側の円もコインと一緒に潰れる（陣営リング・HP弧・兵力帯は残す）。
       円形画像は外径が部隊半径いっぱい（リング外径は絵の98.4%） */
    var coinR = isCircleCoin ? u.r * 0.984 : faceR;
    g.beginPath();
    g.ellipse(u.x, u.y, coinR * coinScale, coinR, 0, 0, 7);
    g.fillStyle = flashing ? "#ffffff" :
      u.reinf ? (u.team ? "#d98a7a" : "#7aa8d9") :
      u.team ? "#b6404c" : (u.done ? "#4a657d" : "#2861a8");
    g.fill();
    if (hasCoin) {
      g.save();
      g.translate(u.x, u.y);
      g.scale(coinScale, 1);
      if (!isCircleCoin) { g.beginPath(); g.arc(0, 0, faceR, 0, 7); g.clip(); }
      /* クラスアイコンは絵柄を少し大きく・上寄せにして兵力帯でも判別しやすく。
         円形画像は部隊の直径いっぱいに、切り抜き・寄せ直しなしで出す */
      var fd = isCircleCoin ? u.r * 2 :
        faceR * 2 * (coinImg === cImg ? 1.14 : 1);
      var fy = coinImg === cImg ? -fd / 2 - faceR * 0.05 : -fd / 2;
      if (isCircleCoin && flashing) g.filter = "brightness(1.7)";
      else if (isCircleCoin && !u.team && u.done) g.filter = "brightness(0.6)";
      g.drawImage(coinImg, -fd / 2, fy, fd, fd);
      g.filter = "none";
      if (!isCircleCoin && flashing) {
        g.fillStyle = "rgba(255,255,255,0.75)";
        g.fillRect(-u.r, -u.r, u.r * 2, u.r * 2);
      } else if (!isCircleCoin && !u.team && u.done) {
        g.fillStyle = "rgba(20,32,48,0.45)";    /* 行動済みはアイコンを暗く */
        g.fillRect(-u.r, -u.r, u.r * 2, u.r * 2);
      }
      g.restore();
      if (coinScale < 0.4) {
        /* 真横に近いときはコインの縁（金の縦線）を見せる */
        g.strokeStyle = "rgba(236,205,126," + (0.9 - coinScale) + ")";
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(u.x, u.y - faceR + 2); g.lineTo(u.x, u.y + faceR - 2);
        g.stroke();
      }
    }
    if (u === sel || u === intentEnemy) {
      /* 選択・ターゲットリング: 細い金 */
      g.lineWidth = 2.5; g.strokeStyle = "#eccd7e";
      g.beginPath(); g.arc(u.x, u.y, u.r + 4, 0, 7); g.stroke();
    } else if (sel && !sel.done && u.team && inAttackRange(sel, u)) {
      /* 攻撃可: 細い橙の破線（敵の赤リングと区別） */
      g.setLineDash([7, 5]);
      g.lineWidth = 2.5; g.strokeStyle = "rgba(255,138,26,0.9)";
      g.beginPath(); g.arc(u.x, u.y, u.r + 4, 0, 7); g.stroke();
      g.setLineDash([]);
    }
    /* HP弧（顔の内側。陣営色で統一し、残量は弧の長さで示す） */
    var ratio = Math.max(0, Math.min(1, u.hp / u.max));
    g.lineWidth = 3; g.lineCap = "round";
    g.strokeStyle = "rgba(10,16,24,0.35)";
    g.beginPath(); g.arc(u.x, u.y, faceR - 2.5, 0, 7); g.stroke();
    g.strokeStyle = u.team ? "rgba(255,106,77,0.95)" : "rgba(109,179,255,0.95)";
    g.beginPath();
    g.arc(u.x, u.y, faceR - 2.5, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
    g.stroke(); g.lineCap = "butt";
    if (hasCoin) {
      /* 兵力帯: 自軍は青地、敵は赤地。通常は小さく、選択・
         ターゲット中だけ大きく（名前ラベルは出さない） */
      var hpBig = (u === sel || u === intentEnemy);
      g.font = "bold " + (hpBig ? Math.max(16, Math.round(u.r * 0.52))
                                : Math.max(12.5, Math.round(u.r * 0.4))) + "px sans-serif";
      var hpText = String(u.hp);
      var hpW = g.measureText(hpText).width + (hpBig ? 16 : 11);
      var hpH = hpBig ? Math.max(20, u.r * 0.58) : Math.max(16, u.r * 0.46);
      var hpX = u.x - hpW / 2, hpY = u.y + u.r * (hpBig ? 0.34 : 0.44);
      var pillGrd = g.createLinearGradient(hpX, hpY, hpX, hpY + hpH);
      if (u.team) {
        pillGrd.addColorStop(0, "#d93a26"); pillGrd.addColorStop(1, "#8e1f16");
      } else if (u.done) {
        pillGrd.addColorStop(0, "#3a6ea8"); pillGrd.addColorStop(1, "#24467e");
      } else {
        pillGrd.addColorStop(0, "#2f7fe0"); pillGrd.addColorStop(1, "#1a56a8");
      }
      g.beginPath(); g.roundRect(hpX, hpY, hpW, hpH, hpH / 2);
      g.fillStyle = pillGrd; g.fill();
      g.lineWidth = 1.2; g.strokeStyle = "rgba(236,205,126,0.85)"; g.stroke();
      g.fillStyle = "#fff";
      g.fillText(hpText, u.x, hpY + hpH / 2 + 1);
    } else {
      /* 従来表示: 兵種の漢字＋兵数は丸枠の中（名前ラベルは出さない） */
      g.fillStyle = "#fff";
      g.font = "bold " + Math.round(faceR * 1.05) + "px sans-serif";
      g.fillText(u.kind, u.x, u.y - faceR * 0.34);
      g.font = "bold " + Math.max(14, Math.round(u.r * 0.48)) + "px sans-serif";
      g.fillText(String(u.hp), u.x, u.y + faceR * 0.58);
    }
    if (!u.reinf && u.lv > 1) {
      g.beginPath(); g.arc(u.x - u.r + 5, u.y - u.r + 5, 9.5, 0, 7);
      var lvGrd = g.createRadialGradient(u.x - u.r + 1, u.y - u.r + 1, 2,
                                         u.x - u.r + 5, u.y - u.r + 5, 12);
      lvGrd.addColorStop(0, "#fff3c0"); lvGrd.addColorStop(0.55, "#e6c56f");
      lvGrd.addColorStop(1, "#96702c");
      g.fillStyle = lvGrd; g.fill();
      g.lineWidth = 1.6; g.strokeStyle = "#fff"; g.stroke();
      g.fillStyle = "#2b2413"; g.font = "bold 11.5px sans-serif";
      g.fillText(String(u.lv), u.x - u.r + 5, u.y - u.r + 6);
    }
    if (!u.team && u.done && !u.reinf) {
      g.beginPath(); g.arc(u.x + u.r - 4, u.y - u.r + 4, 10, 0, 7);
      g.fillStyle = "#3d4a42"; g.fill();
      g.lineWidth = 1.6; g.strokeStyle = "#fff"; g.stroke();
      g.fillStyle = "#fff"; g.font = "bold 11.5px sans-serif";
      g.fillText("済", u.x + u.r - 4, u.y - u.r + 5);
    }
    g.restore();
  });

  var fxActive = drawCombatFx(now);

  /* 相性バッジ: 部隊を選択（敵は意図表示）したときだけ、相手全隊に
     ▲有利（青）／▼不利（赤）／＝互角（灰）を小さく表示 */
  var focus = sel || intentEnemy;
  if (focus && !focus.reinf && !busy && !over) {
    units.forEach(function (u) {
      if (u.team === focus.team || u.reinf || u.npc) return;
      if (typeof gimVisible === "function" && !gimVisible(u)) return;
      var m = matchOf(focus, u);
      var text = m > 0 ? "▲有利" : m < 0 ? "▼不利" : "＝互角";
      g.font = "bold 12.5px sans-serif";
      var bw2 = g.measureText(text).width + 13, bh2 = 20;
      var bx2 = Math.max(3, Math.min(W - bw2 - 3, u.x - bw2 / 2));
      var by2 = u.y - u.r - bh2 - 5;
      if (by2 < 3) by2 = u.y + u.r + 5;
      g.fillStyle = m > 0 ? "rgba(26,86,168,0.94)" :
        m < 0 ? "rgba(192,57,43,0.94)" : "rgba(74,82,88,0.92)";
      g.beginPath(); g.roundRect(bx2, by2, bw2, bh2, 7); g.fill();
      g.lineWidth = 1.4; g.strokeStyle = "rgba(255,255,255,0.9)"; g.stroke();
      g.fillStyle = "#ffffff";
      g.fillText(text, bx2 + bw2 / 2, by2 + bh2 / 2 + 1);
    });
  }

  drawFogOverlay();
  /* 浮遊テキスト（ダメージ数は跳ね上がってから浮く） */
  effects = effects.filter(function (ef) { return now - ef.t0 < 1100; });
  effects.forEach(function (ef) {
    if (now < ef.t0) return;   /* 反撃分は遅れて出す */
    var t = (now - ef.t0) / 1100;
    var rise = ef.pop && !fxReduced()
      ? (1 - Math.pow(1 - Math.min(1, t * 2.6), 3)) * 26 + t * 14
      : t * 30;
    var popScale = 1;
    if (ef.pop && !fxReduced()) {
      var pt = Math.min(1, (now - ef.t0) / 240);
      /* 行き過ぎて戻る跳ね（撃破は大きめ） */
      popScale = 1 + Math.sin(pt * Math.PI) * (ef.ko ? 0.85 : 0.55) *
        (1 - pt * 0.55);
    }
    g.globalAlpha = 1 - t * t;
    g.font = "bold " + Math.round((ef.big ? 27 : 21) * popScale) + "px sans-serif";
    g.lineWidth = 5; g.strokeStyle = "rgba(0,0,0,0.6)";
    g.strokeText(ef.text, ef.x, ef.y - rise);
    g.fillStyle = ef.color; g.fillText(ef.text, ef.x, ef.y - rise);
    g.globalAlpha = 1;
  });
  if (effects.length || coinAnimating || fxActive) requestAnimationFrame(draw);
}

/* ---------- 第二章ギミックの表示 ---------- */
function gimRectDraw(rect, fill, stroke, label) {
  var x = rect[0], y = rect[1] * YS, w = rect[2], h = rect[3] * YS;
  g.save();
  g.fillStyle = fill;
  g.beginPath(); g.roundRect(x, y, w, h, 10); g.fill();
  g.lineWidth = 2.4; g.strokeStyle = stroke;
  g.setLineDash([8, 6]); g.stroke(); g.setLineDash([]);
  if (label) {
    g.font = "bold 13px sans-serif";
    var tw = g.measureText(label).width + 16;
    var lx = Math.max(3, Math.min(W - tw - 3, x + w / 2 - tw / 2));
    var ly = Math.max(3, Math.min(H - 24, y + h / 2 - 11));
    g.fillStyle = "rgba(16,24,18,0.78)";
    g.beginPath(); g.roundRect(lx, ly, tw, 22, 8); g.fill();
    g.lineWidth = 1.2; g.strokeStyle = "rgba(255,243,192,0.85)"; g.stroke();
    g.fillStyle = "#fff6da";
    g.fillText(label, lx + tw / 2, ly + 12);
  }
  g.restore();
}
function drawGimMarkers(now) {
  if (typeof gim === "undefined" || !gim) return;
  if (gim.goalRect)
    /* 第三章は到達数が要るため ch3DrawMarkers が拠点名と統合した
       プレート1枚で出す。ここで「到達目標」も出すと、拠点名・
       到達地点と3枚重なって読めなくなる（2027-01-02実機） */
    gimRectDraw(gim.goalRect, "rgba(60,200,110,0.20)",
      "rgba(70,220,130,0.95)",
      gim.ch3 ? null :
      gim.evacNeed ? "退避先 " + gim.escaped + "/" + gim.evacNeed : "到達目標");
  if (gim.ferry) {
    gimRectDraw(gim.ferry.south, "rgba(80,170,255,0.18)",
      "rgba(120,200,255,0.95)", "舟着き場");
    gimRectDraw(gim.ferry.north, "rgba(80,170,255,0.18)",
      "rgba(120,200,255,0.95)", "舟着き場");
    /* 舟 */
    var bx = gim.ferry.southTo[0], by = (gim.ferry.south[1] - 22) * YS;
    g.save();
    g.fillStyle = "#7a5636";
    g.beginPath();
    g.moveTo(bx - 30, by); g.lineTo(bx + 30, by);
    g.lineTo(bx + 18, by + 14); g.lineTo(bx - 18, by + 14);
    g.closePath(); g.fill();
    g.strokeStyle = "#4a341e"; g.lineWidth = 2.4; g.stroke();
    g.fillStyle = "#e8dcc0"; g.fillRect(bx - 3, by - 26, 6, 26);
    g.restore();
  }
  if (gim.sluice && !gim.sluiceUsed)
    gimRectDraw(gim.sluice.lever, "rgba(255,210,90,0.22)",
      "rgba(255,205,80,0.95)",
      gim.sluicePending ? "水門開放中…" : "水門のレバー");
  if (gim.bonfire) {
    var fx = gim.bonfire[0], fy = gim.bonfire[1] * YS;
    g.save();
    g.fillStyle = "rgba(60,42,24,0.9)";
    g.beginPath(); g.ellipse(fx, fy + 8, 26, 9, 0, 0, 7); g.fill();
    if (gim.bonfireLit) {
      var fl = fxReduced() ? 1 : 1 + Math.sin(now / 130) * 0.12;
      g.fillStyle = "rgba(240,110,30,0.95)";
      g.beginPath(); g.moveTo(fx - 14, fy + 8);
      g.quadraticCurveTo(fx, fy - 38 * fl, fx + 14, fy + 8);
      g.closePath(); g.fill();
      g.fillStyle = "rgba(255,205,80,0.95)";
      g.beginPath(); g.moveTo(fx - 7, fy + 8);
      g.quadraticCurveTo(fx, fy - 22 * fl, fx + 7, fy + 8);
      g.closePath(); g.fill();
    } else {
      g.strokeStyle = "#4a341e"; g.lineWidth = 5; g.lineCap = "round";
      g.beginPath(); g.moveTo(fx - 18, fy + 10); g.lineTo(fx + 14, fy - 8);
      g.stroke();
      g.beginPath(); g.moveTo(fx + 18, fy + 10); g.lineTo(fx - 14, fy - 8);
      g.stroke();
      g.font = "bold 12.5px sans-serif";
      g.fillStyle = "rgba(16,24,18,0.78)";
      var tw2 = g.measureText("篝火").width + 14;
      g.beginPath(); g.roundRect(fx - tw2 / 2, fy - 34, tw2, 20, 7); g.fill();
      g.fillStyle = "#fff6da"; g.fillText("篝火", fx, fy - 23);
    }
    g.restore();
  }
  (gim.wheat || []).forEach(function (w) {
    if (w.state === "pending")
      gimRectDraw(w.rect, "rgba(255,150,40,0.22)",
        "rgba(255,160,50,0.95)", "着火（次のターン）");
    else if (w.state === "enemyPending")
      gimRectDraw(w.rect, "rgba(255,60,40,0.22)",
        "rgba(255,80,60,0.95)", "敵の火矢が狙っている");
  });
  if (gim.tide) {
    var dryNow = Math.floor((turn - 1) / 2) % 2 === 0;
    g.save();
    g.font = "bold 13px sans-serif";
    var label = dryNow ? "干潮（干潟が出ている）" : "満潮（干潟は水没）";
    var tw3 = g.measureText(label).width + 18;
    g.fillStyle = "rgba(16,36,52,0.82)";
    g.beginPath(); g.roundRect(W / 2 - tw3 / 2, 6, tw3, 24, 9); g.fill();
    g.lineWidth = 1.2; g.strokeStyle = "rgba(170,220,255,0.9)"; g.stroke();
    g.fillStyle = "#eaf6ff"; g.fillText(label, W / 2, 19);
    g.restore();
  }
  if (gim.ch3 && typeof ch3DrawMarkers === "function") ch3DrawMarkers(now);
}
var fogCanvas = document.createElement("canvas");
function drawFogOverlay() {
  if (typeof gim === "undefined" || !gim || !gim.fog) return;
  /* 霧は別レイヤーに描いて穴を開け、最後に重ねる
     （本体キャンバスで消すと部隊まで消えてしまう） */
  fogCanvas.width = W * 2; fogCanvas.height = Math.round(H * 2);
  var f = fogCanvas.getContext("2d");
  f.setTransform(2, 0, 0, 2, 0, 0);
  f.fillStyle = "rgba(196,208,216,0.66)";
  f.fillRect(0, 0, W, H);
  f.globalCompositeOperation = "destination-out";
  function hole(x, y, r) {
    var gr = f.createRadialGradient(x, y, r * 0.45, x, y, r);
    gr.addColorStop(0, "rgba(0,0,0,1)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    f.fillStyle = gr;
    f.beginPath(); f.arc(x, y, r, 0, 7); f.fill();
  }
  units.forEach(function (u) {
    if (!u.team && !u.reinf && !u.npc) hole(u.x, u.y, 185);
  });
  if (gim.bonfireLit && gim.bonfire)
    hole(gim.bonfire[0], gim.bonfire[1] * YS, 285);
  g.drawImage(fogCanvas, 0, 0, W, H);
}
