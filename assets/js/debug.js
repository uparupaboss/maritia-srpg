/* ============================================================
   debug.js — デバッグ隔離: ヘルプのシステムタブ内ボタン（または ?debug=1）で有効になる開発用パネル
   読み込み順は index.html の <script> 順（audio → state →
   render → logic → ui → debug → main）。全ファイルで
   グローバルを共有する classic script。
   ============================================================ */
"use strict";
/* ============================================================
   デバッグモード: 変更をすぐチェックするための開発用パネル。
   入口はヘルプのシステムタブ内の小さなDEBUGボタン（Spaceでは
   URLに ?debug=1 を付けられないため）。通常画面（あらすじ・戦略・
   戦術・編成）には入口を出さない。?debug=1 も従来通り有効で、
   その場合はタイトルの入口も現れ、チップ表示で開始する。
   判定・数値の通常仕様には触れず、状態を直接いじるだけ。
   デバッグ中と変更後は通常セーブへ書かない（saveGame側で停止）ので、
   ロード・最初から・再読み込みで通常プレイにそのまま戻れる。
   ============================================================ */
var DEBUG_ALLOWED = false;
try {
  DEBUG_ALLOWED = /[?&]debug=1(?:&|$)/.test(window.location.search);
} catch (e) { /* クエリが読めない環境では通常表示のまま */ }
var debugMode = false, debugTainted = false, debugPanelOpen = false;
var debugMsg = "", debugTimer = null;
function debugSaveBlocked() { return debugMode || debugTainted; }
function debugTouch() { debugTainted = true; }
function debugInBattle() {
  return screenMode === "tactical" && !!battleNode && !!supply && BASES.length > 0;
}
function debugHideOverlays() {
  ["titleOverlay", "guideBar", "helpOverlay", "manualOverlay", "endOverlay",
   "campaignEnd", "recruitOverlay", "levelUpOverlay", "formationOverlay",
   "skillOverlay", "classOverlay", "pursuitOverlay"].forEach(function (id) {
    document.getElementById(id).hidden = true;
  });
  if (typeof closePursuitSelect === "function") closePursuitSelect();
  if (typeof storyReplay !== "undefined" && storyReplay) storyReplay = null;
  document.getElementById("campaignReplayCloseBtn").hidden = true;
  if (typeof closeTalk === "function") closeTalk(true);
  prologueActive = false;
  currentGuideKey = null; pendingGuides = [];
  clearLevelUpTimers(); levelUpQueue = []; levelUpCurrent = null;
  levelUpDoneCallbacks = []; formationAfterPost = false;
  postBattlePending = false;
  cutinQueue = []; dismissCutin();
  cancelMarch();
  bgmClearResultHold();
  bgmSyncScene();
}
function debugSyncAll() {
  updateLegitUI();
  if (screenMode === "tactical" && supply) { syncUI(); draw(); }
  else { updateStrategyUI(); drawStrategy(); }
  if (!document.getElementById("formationOverlay").hidden) renderFormation();
  debugRefresh(true);
}
function debugRefresh(full) {
  if (!campaign) return;
  var st = document.getElementById("debugStatus");
  var ownedCount = Object.keys(campaign.owned).length;
  var head;
  if (debugInBattle()) {
    head = "戦闘：" + battleNode.name + "　T" + turn +
      "　自軍" + units.filter(function (u) { return !u.team && !u.reinf; }).length +
      "隊／敵" + units.filter(function (u) { return u.team && !u.reinf; }).length + "隊" +
      (over ? "（" + (over.win ? "勝利" : "敗北") + "確定・戻る待ち）" : "") +
      (busy ? "（敵ターン中）" : "");
  } else {
    head = "戦略 T" + campaign.turn + "/" + campaign.limit +
      "　制圧" + ownedCount + "/" + NODES.length +
      "　選択：" + NODES[campaign.selected].name;
  }
  head += "<br>BGM: " + (BGM.playing() || "none") +
    (BGM.pending() ? " → " + BGM.pending() + "（フェード中）" : "") +
    " / scene " + (BGM.scene() || "none") +
    (resultBgmHold ? "（結果保持）" : "") + (bgmOn ? "" : "（オフ）");
  st.innerHTML = head + (debugMsg ? "<br><b>" + debugMsg + "</b>" : "");
  document.getElementById("debugSaveState").textContent =
    debugSaveBlocked() ? "セーブ書込停止中" : "";
  document.getElementById("debugRes").textContent =
    "物資" + campaign.food + "　予備" + campaign.men +
    "　LEGITIMACY " + campaign.legitimacy + "/100" +
    (debugInBattle() ? "　戦闘内 物資" + supply.ally.food + "・予備" + supply.ally.men : "");
  document.getElementById("debugGustoBtn").textContent =
    isRecruited() ? "ガスト加入済み（解除）" : "ガスト加入させる";
  document.getElementById("debugGaresBtn").textContent =
    isRecruited("gares") ? "ガレス加入済み（解除）" : "ガレス加入させる";
  /* 第二章の状態: 追跡隊・寄り道報酬・クラヴィス協力条件（LEGIT60以上） */
  var c2 = campaign.ch2 || {};
  var pursuitNames = c2.pursuit ? c2.pursuit.map(function (i) {
    return ALLY_ROSTER[i].name;
  }).join("・") : "未設定";
  var flagLabel = { archers:"弓兵増員（③）", equip:"古戦場の装備（⑥）",
                    navy:"海軍の援護（⑦）", engineers:"工兵（⑧）" };
  document.getElementById("debugCh2Status").innerHTML =
    (campaign.chapter === 2 ? "第二章" : "第一章") +
    "　追跡隊：" + pursuitNames +
    "　ガレス：" + (isRecruited("gares") ? "加入済み" : "未加入") + "<br>" +
    "寄り道報酬：" + Object.keys(flagLabel).map(function (k) {
      return flagLabel[k] + (c2[k] ? "○" : "×");
    }).join("・") + "<br>" +
    "クラヴィス協力：LEGIT " + campaign.legitimacy + "/100（60以上で協力）→ " +
    (campaign.legitimacy >= 60 ? "協力エンディング" : "単独エンディング") +
    "　戦後会話既読：" +
    Object.keys(c2.storySeen || {}).length + "件";
  document.querySelectorAll("#debugPanel [data-flag]").forEach(function (b) {
    var k = b.getAttribute("data-flag");
    b.textContent = flagLabel[k] + (c2[k] ? "：有効（解除）" : "：無効（有効化）");
  });
  var data = readSave();
  document.getElementById("debugSaveInfo").textContent = data ?
    "通常セーブ：戦略ターン" + (data.campaign.turn || 1) + "／制圧" +
      Object.keys(data.campaign.owned || {}).length + "拠点" :
    "通常セーブ：まだありません";
  var battleOff = !debugInBattle() || busy || !!over;
  document.querySelectorAll("#debugPanel [data-battle]").forEach(function (b) {
    b.disabled = battleOff;
  });
  if (!full) return;
  document.getElementById("debugNodes").innerHTML = NODES.filter(function (n) {
    return n.template;
  }).map(function (n) {
    var owned = !!campaign.owned[n.id];
    return "<div class='dbgNode'><span class='nm'>" + n.id + " " + n.name +
      "<span class='st" + (owned ? " owned" : "") + "'>" +
      (owned ? "制圧済み" : "未制圧") + "</span></span>" +
      "<button data-dbg='battle' data-id='" + n.id + "'>戦闘へ</button>" +
      "<button data-dbg='own' data-id='" + n.id + "'>" +
      (owned ? "解除" : "制圧する") + "</button></div>";
  }).join("");
  /* 第二章の全戦場へ直接ジャンプ（第一章からでも可） */
  document.getElementById("debugCh2Nodes").innerHTML =
    (typeof NODES_CH2 !== "undefined" && NODES_CH2 ? NODES_CH2 : [])
    .filter(function (n) { return n.template; })
    .map(function (n) {
      var owned = campaign.chapter === 2 && !!campaign.owned[n.id];
      return "<div class='dbgNode'><span class='nm'>" + n.id + " " + n.name +
        "<span class='st" + (owned ? " owned" : "") + "'>" +
        (campaign.chapter === 2 ? (owned ? "制圧済み" : "未制圧") :
          "第二章へ跳んで戦闘") + "</span></span>" +
        "<button data-dbg='ch2-battle' data-id='" + n.id + "'>戦闘へ</button>" +
        "<button data-dbg='ch2-own' data-id='" + n.id + "'>" +
        (owned ? "解除" : "制圧する") + "</button></div>";
    }).join("");
  /* 第三章の全戦場へ直接ジャンプ（他章からでも可） */
  var ch3El = document.getElementById("debugCh3Nodes");
  if (ch3El) {
    ch3El.innerHTML =
      (typeof NODES_CH3 !== "undefined" && NODES_CH3 ? NODES_CH3 : [])
      .filter(function (n) { return n.template; })
      .map(function (n) {
        var owned = campaign.chapter === 3 && !!campaign.owned[n.id];
        return "<div class='dbgNode'><span class='nm'>" + n.id + " " + n.name +
          "<span class='st" + (owned ? " owned" : "") + "'>" +
          (campaign.chapter === 3 ? (owned ? "突破済み" : "未突破") :
            "第三章へ跳んで戦闘") + "</span></span>" +
          "<button data-dbg='ch3-battle' data-id='" + n.id + "'>戦闘へ</button>" +
          "<button data-dbg='ch3-own' data-id='" + n.id + "'>" +
          (owned ? "解除" : "突破する") + "</button></div>";
      }).join("");
    var st3 = campaign.ch3;
    document.getElementById("debugCh3Status").textContent =
      campaign.chapter === 3 && st3 ?
        "クラヴィス：" + (st3.clavis ? "参戦" : "不在") +
        "／セオ合流：" + (st3.theoJoined ? "済（出撃6・範囲攻撃解禁）" : "未（出撃5）") +
        "／寄り道：" + st3.detours.length + "か所" +
        "／LEGITIMACY " + campaign.legitimacy :
        "第三章外（ジャンプで第三章へ。クラヴィスはLEGITIMACY60以上で参戦）";
  }
}
function toggleDebugPanel(force) {
  if (!DEBUG_ALLOWED) return;
  debugPanelOpen = force != null ? !!force : !debugPanelOpen;
  if (debugPanelOpen && !debugMode) debugMode = true;
  document.getElementById("debugPanel").hidden = !debugPanelOpen;
  document.body.classList.toggle("debug-on", debugMode);
  var chip = document.getElementById("debugChip");
  chip.hidden = !debugMode;
  chip.classList.toggle("on", debugPanelOpen);
  if (debugTimer) { clearInterval(debugTimer); debugTimer = null; }
  if (debugPanelOpen) {
    debugRefresh(true);
    /* 敵ターン終了などで状態が変わっても表示とボタン可否を追随させる */
    debugTimer = setInterval(function () { debugRefresh(false); }, 700);
  }
}
function setDebugMode(on, openPanel) {
  if (!DEBUG_ALLOWED) return;
  debugMode = !!on;
  if (!debugMode) {
    toggleDebugPanel(false);
    BGM.clearOverride();
    bgmSyncScene();
  }
  else if (openPanel) toggleDebugPanel(true);
  else {
    document.getElementById("debugChip").hidden = false;
    document.body.classList.add("debug-on");
    debugRefresh(true);
  }
}
/* 戦闘中の自軍ユニットへロスター側の変更（Lv・クラス・兵力）を反映 */
function debugSyncBattleUnits() {
  if (!debugInBattle()) return;
  var mod = battleNode.mod || {};
  units.forEach(function (u) {
    if (u.team || u.reinf || u.rosterIndex == null) return;
    var i = u.rosterIndex, st = rosterStats(i);
    u.lv = campaign.rosterLv[i]; u.exp = campaign.rosterExp[i];
    u.skills = activeSkills(i); u.classId = campaign.rosterClass[i];
    u._fx = st.fx; u.max = st.maxHp;
    u.atk = st.atk + (mod.allyAtk || 0);
    u.def = st.def + (mod.allyDef || 0);
    u.mv = st.mv; u.rg = st.rg;
    u.hp = Math.max(1, Math.min(u.max, campaign.rosterHp[i]));   /* 半径は兵数から導出 */
  });
}
function debugTrimSkills(i) {
  var limit = spTotalForLv(campaign.rosterLv[i]) + spBonusOf(i);
  var sk = rosterSkills(i);
  while (skillSpent(sk) > limit) {
    var trimmed = false;
    for (var k = SKILLS.length - 1; k >= 0; k--) {
      if (!SKILLS[k].classId && sk[SKILLS[k].id] > 0) {
        sk[SKILLS[k].id]--;
        if (!sk[SKILLS[k].id]) delete sk[SKILLS[k].id];
        trimmed = true; break;
      }
    }
    if (!trimmed) break;
  }
  campaign.rosterEquipped[i] = rosterEquipped(i).filter(function (id) {
    return sk[id] > 0 && SKILL_BY_ID[id] && !SKILL_BY_ID[id].classId;
  });
}
function debugSetLv(lv) {
  lv = clampNum(Math.floor(lv) || 1, 1, LV_MAX);
  debugTouch();
  ALLY_ROSTER.forEach(function (r, i) {
    campaign.rosterLv[i] = lv;
    campaign.rosterExp[i] = 0;
    debugTrimSkills(i);
    campaign.rosterHp[i] = rosterMax(i);
  });
  document.getElementById("debugLv").value = String(lv);
  debugMsg = "全員Lv" + lv + "・兵力全回復にした（SP残り合計" +
    totalSpRemaining() + "）。";
  debugSyncBattleUnits();
  debugSyncAll();
}
function debugStartBattle(id) {
  var node = NODES[id];
  if (!node || !node.template) return false;
  if (busy) { debugMsg = "敵ターン中は移動できません。終わるまで待ってください。"; debugRefresh(false); return false; }
  debugTouch();
  campaign.over = null;
  campaign.selected = id;
  /* どのステージでも全コマンドをチェックできるよう解放しておく */
  campaign.unlocked.intent = true;
  campaign.unlocked.reinforce = true;
  debugHideOverlays();
  busy = false; over = null;
  var ok = startBattle(id, true);
  if (ok) {
    /* ブリーフィングは飛ばして即戦場へ（演出テストから再表示できる） */
    battleStarted = true;
    document.getElementById("helpOverlay").hidden = true;
    debugMsg = node.name + "へ即移動した。";
  }
  debugSyncAll();
  return ok;
}
function debugBattleGuard() {
  if (!debugInBattle()) { debugMsg = "戦闘中だけ使えます。ステージの「戦闘へ」から入ってください。"; return false; }
  if (busy) { debugMsg = "敵ターン中は使えません。終わるまで待ってください。"; return false; }
  if (over) { debugMsg = "勝敗確定済みです。「戻る」かステージ移動で次へ。"; return false; }
  return true;
}
function debugPlayAttackFx(kind, ko) {
  var ally = units.filter(function (u) { return !u.team && !u.reinf; })[0];
  var enemy = units.filter(function (u) { return u.team && !u.reinf; })[0];
  var a = ally || { x: 120, y: H * 0.62, r: 30, kind: kind, team: 0 };
  var b = enemy || { x: 240, y: H * 0.3, r: 30, kind: "歩", team: 1 };
  var origKind = a.kind;
  a.kind = kind;
  spawnCombatFx(a, b, ko, false);
  a.kind = origKind;
  addEffect(b.x, b.y - b.r - 8, ko ? "-999" : "-42",
            "#ffd166", false, { pop: true, ko: ko, delay: 70 });
  if (ko) addEffect(b.x, b.y - 6, "撃破", "#ffffff", true,
                    { pop: true, ko: true, delay: 120 });
  se("hit", { kind: kind, ko: ko });
  draw();
}
function debugAction(act, btn) {
  debugMsg = "";
  var id = parseInt(btn.getAttribute("data-id"), 10);
  if (act === "fx-bgm") {
    var bgmName = btn.getAttribute("data-bgm");
    if (bgmName === "auto") {
      BGM.clearOverride();
      bgmSyncScene();
      debugMsg = "BGMを場面追随に戻した（現在: " + bgmSceneForState() + "）。";
    } else if (bgmName === "none") {
      BGM.playOverride("none");
      debugMsg = "BGMを停止した（「場面に戻す」で再開）。";
    } else {
      BGM.playOverride(bgmName);
      debugMsg = bgmOn ?
        "BGM「" + bgmName + "」を再生した（「場面に戻す」まで固定）。" :
        "BGMオフのため無音（BGM「" + bgmName + "」）。ブリーフィングの「BGMオン」で鳴ります。";
    }
    debugRefresh(false);
    return;
  }
  if (act === "fx-jingle") {
    var jingleName = btn.getAttribute("data-jingle");
    BGM.unlock();
    debugMsg = BGM.jingle(jingleName) ?
      "ジングル「" + jingleName + "」を再生した（8秒・BGMダッキング付き）。" :
      "BGMオフのため無音（ジングル「" + jingleName +
      "」）。ブリーフィングの「BGMオン」で鳴ります。";
    debugRefresh(false);
    return;
  }
  if (act === "fx-se") {
    var seName = btn.getAttribute("data-se");
    SE.unlock();
    var sePlayed = se(seName);
    debugMsg = !seOn ? "SEオフのため無音（SE「" + seName + "」）。" :
      sePlayed ? "SE「" + seName + "」を再生した。" :
      "SE「" + seName + "」は再生中のため再トリガーしなかった。";
    debugRefresh(false);
    return;
  }
  if (act === "close") { toggleDebugPanel(false); return; }
  if (act === "debug-off") {
    setDebugMode(false);
    say(debugTainted ?
      "デバッグ終了。変更済みのためセーブ書込は停止したままです（ロード・最初から・再読み込みで解除）。" :
      "デバッグモードを終了しました。", true);
    return;
  }
  if (act === "battle") { debugStartBattle(id); return; }
  if (act === "own") {
    debugTouch();
    if (campaign.owned[id]) {
      delete campaign.owned[id];
      if (campaign.current === id) {
        var rest = NODES.filter(function (n) { return campaign.owned[n.id]; });
        campaign.current = rest.length ? rest[rest.length - 1].id : 0;
      }
      if (NODES[id].final) campaign.over = null;
      debugMsg = NODES[id].name + "を未制圧に戻した。";
    } else {
      campaign.owned[id] = true;
      campaign.current = id;
      debugMsg = NODES[id].name + "を制圧済みにした。";
    }
    campaign.selected = id;
    debugSyncAll(); return;
  }
  if (act === "chapter2" || act === "chapter1") {
    debugTouch();
    toggleDebugPanel(false);
    debugHideOverlays();
    if (act === "chapter2") {
      startChapter2({ debug:true });
      debugMsg = "第二章へ跳んだ（追跡隊はセオ・ボルグ・ノア）。";
    } else {
      resetCampaign();
      debugMsg = "第一章の最初へ戻した。";
    }
    debugSyncAll(); return;
  }
  if (act === "own-all" || act === "own-reset") {
    debugTouch();
    if (act === "own-all") {
      NODES.forEach(function (n) { campaign.owned[n.id] = true; });
      var finId = finalNode().id;
      campaign.current = finId; campaign.selected = finId;
      debugMsg = "全ノードを制圧済みにした（クリア画面は出ません）。";
    } else {
      campaign.owned = { 0: true };
      campaign.current = 0; campaign.selected = 1;
      debugMsg = "制圧状態を初期（野営地のみ）に戻した。";
    }
    campaign.over = null;
    debugSyncAll(); return;
  }
  if (act === "to-strategy") {
    if (busy) { debugMsg = "敵ターン中は戻れません。終わるまで待ってください。"; debugRefresh(false); return; }
    debugTouch();
    debugHideOverlays();
    battleNode = null; battleDeployed = []; over = null; busy = false;
    campaign.over = null;
    showStrategy();
    debugMsg = "戦略マップへ戻った（戦闘の結果は破棄）。";
    debugSyncAll(); return;
  }
  if (act === "lv-apply") {
    debugSetLv(parseInt(document.getElementById("debugLv").value, 10)); return;
  }
  if (act === "lv-quick") { debugSetLv(parseInt(btn.getAttribute("data-lv"), 10)); return; }
  if (act === "heal" || act === "ally-heal") {
    debugTouch();
    ALLY_ROSTER.forEach(function (r, i) { campaign.rosterHp[i] = rosterMax(i); });
    units.forEach(function (u) { if (!u.team && !u.reinf) u.hp = u.max; });
    debugMsg = "全部隊の兵力を全回復した。";
    debugSyncAll(); return;
  }
  if (act === "gusto") {
    debugTouch();
    if (isRecruited()) {
      campaign.recruited[RECRUIT_ID] = false;
      campaign.recruitPending = false;
      campaign.deployed = deployedIndices();
      debugMsg = "ガストを未加入に戻した（戦闘中のガストはその戦闘だけ残ります）。";
    } else {
      grantRecruit(null);
      debugMsg = "ガストを加入済みにした。編成で出撃させられます。";
    }
    debugSyncAll(); return;
  }
  if (act === "ch2-battle" || act === "ch2-own") {
    if (busy) { debugMsg = "敵ターン中は移動できません。終わるまで待ってください。"; debugRefresh(false); return; }
    debugTouch();
    if (campaign.chapter !== 2) {
      /* 第一章からでも第二章の戦場へ直接入れる */
      debugHideOverlays();
      startChapter2({ debug:true });
    }
    if (act === "ch2-battle") { debugStartBattle(id); return; }
    if (campaign.owned[id]) {
      delete campaign.owned[id];
      if (campaign.current === id) {
        var rest2 = NODES.filter(function (n) { return campaign.owned[n.id]; });
        campaign.current = rest2.length ? rest2[rest2.length - 1].id : 0;
      }
      if (NODES[id].final) campaign.over = null;
      debugMsg = NODES[id].name + "を未制圧に戻した。";
    } else {
      campaign.owned[id] = true;
      campaign.current = id;
      debugMsg = NODES[id].name + "を制圧済みにした。";
    }
    campaign.selected = id;
    debugSyncAll(); return;
  }
  if (act === "chapter3") {
    debugTouch();
    toggleDebugPanel(false);
    debugHideOverlays();
    startChapter3({ debug:true });
    debugMsg = "第三章へ跳んだ（クラヴィスはLEGITIMACY60以上で参戦）。";
    debugSyncAll(); return;
  }
  if (act === "ch3-battle" || act === "ch3-own") {
    if (busy) { debugMsg = "敵ターン中は移動できません。終わるまで待ってください。"; debugRefresh(false); return; }
    debugTouch();
    if (campaign.chapter !== 3) {
      debugHideOverlays();
      startChapter3({ debug:true });
    }
    if (act === "ch3-battle") {
      /* 前提ノードを突破済みにし、⑥以降はセオ合流済みにする */
      var pre = { 1:[0], 2:[0,1], 3:[0,1,2], 4:[0,1,2], 5:[0,1,2],
                  6:[0,1,2,5], 7:[0,1,2,5], 8:[0,1,2,5],
                  9:[0,1,2,5,8], 10:[0,1,2,5,8,9] }[id] || [0];
      pre.forEach(function (pid) { campaign.owned[pid] = true; });
      campaign.current = pre[pre.length - 1];
      if (id >= 6 && !campaign.ch3.theoJoined) {
        campaign.ch3.theoJoined = true;
        campaign.ch3.areaUnlocked = true;
      }
      if (id <= 5) {
        campaign.ch3.theoJoined = false;
        campaign.ch3.areaUnlocked = false;
      }
      campaign.deployed = deployedIndices();
      debugStartBattle(id);
      return;
    }
    if (campaign.owned[id]) {
      delete campaign.owned[id];
      if (campaign.current === id) {
        var rest3 = NODES.filter(function (n) { return campaign.owned[n.id]; });
        campaign.current = rest3.length ? rest3[rest3.length - 1].id : 0;
      }
      if (NODES[id].final) campaign.over = null;
      debugMsg = NODES[id].name + "を未突破に戻した。";
    } else {
      campaign.owned[id] = true;
      campaign.current = id;
      debugMsg = NODES[id].name + "を突破済みにした。";
    }
    campaign.selected = id;
    debugSyncAll(); return;
  }
  if (act === "ch3-clavis" || act === "ch3-theo" ||
      act === "ch3-legit" || act === "ch3-story-reset") {
    debugTouch();
    if (campaign.chapter !== 3) {
      debugHideOverlays();
      startChapter3({ debug:true });
    }
    if (act === "ch3-clavis") {
      campaign.ch3.clavis = !campaign.ch3.clavis;
      ch3ApplyClavis();
      debugMsg = "クラヴィスを" +
        (campaign.ch3.clavis ? "参戦" : "不在") + "にした。";
    } else if (act === "ch3-theo") {
      campaign.ch3.theoJoined = !campaign.ch3.theoJoined;
      campaign.ch3.areaUnlocked = campaign.ch3.theoJoined;
      campaign.deployed = deployedIndices();
      debugMsg = "セオ合流を" +
        (campaign.ch3.theoJoined ? "済（出撃6・範囲攻撃解禁）" : "未（出撃5）") +
        "にした。";
    } else if (act === "ch3-legit") {
      var v3 = clampNum(parseInt(btn.getAttribute("data-val"), 10) || 0, 0, 100);
      var before3 = campaign.legitimacy;
      campaign.legitimacy = v3;
      pulseLegitimacy(v3 - before3);
      campaign.ch3.clavis = v3 >= 60;
      ch3ApplyClavis();
      debugMsg = "LEGITIMACYを" + v3 + "にし、クラヴィスを" +
        (v3 >= 60 ? "参戦" : "不在") + "にした。";
    } else {
      campaign.ch3.storySeen = {};
      campaign.ch3.choices = {};
      debugMsg = "第三章の戦後会話・選択の既読をリセットした。";
    }
    debugSyncAll(); return;
  }
  if (act === "fx-ch3-opening" || act === "fx-ch3-ending") {
    toggleDebugPanel(false);
    debugHideOverlays();
    if (act === "fx-ch3-opening") {
      openTalk(CH3_TALK.opening, "assets/field-castle.webp",
        "第三章「追跡隊の帰還」　担架の順番");
    } else {
      openTalk(CH3_TALK.ending.concat(
        campaign.ch3 && campaign.ch3.clavis ?
          CH3_TALK.ending_clavis : CH3_TALK.ending_noClavis),
        null, "第三章　章末");
    }
    return;
  }
  if (act === "ch2-pursuit") {
    if (campaign.chapter !== 2) {
      debugMsg = "追跡隊は第二章で選びます。先に「第二章へ」か戦場ジャンプで第二章へ。";
      debugRefresh(false); return;
    }
    if (debugInBattle()) {
      debugMsg = "追跡隊の変更は戦略画面で（「戦略へ」で戻れます）。";
      debugRefresh(false); return;
    }
    debugTouch();
    toggleDebugPanel(false);
    debugHideOverlays();
    openPursuitSelect({ debug:true });
    return;
  }
  if (act === "gares") {
    if (debugInBattle()) {
      debugMsg = "ガレスの加入切替は戦略画面で（港町ルミナの客将表示と重なるため）。";
      debugRefresh(false); return;
    }
    debugTouch();
    if (isRecruited("gares")) {
      campaign.recruited.gares = false;
      if (campaign.recruitPending === "gares") campaign.recruitPending = false;
      if (campaign.ch2 && campaign.ch2.pursuit)
        campaign.ch2.pursuit = campaign.ch2.pursuit.filter(function (i) {
          return i !== recruitIndex("gares");
        });
      campaign.deployed = deployedIndices();
      debugMsg = "ガレスを未加入に戻した（港町ルミナでは客将として現れます）。";
    } else {
      grantRecruit(NODES_CH2[4]);
      debugMsg = "ガレスを加入済みにした（Lv" +
        campaign.rosterLv[recruitIndex("gares")] + "）。編成で出撃させられます。";
    }
    debugSyncAll(); return;
  }
  if (act === "ch2-flag") {
    debugTouch();
    if (!campaign.ch2) campaign.ch2 = defaultCh2();
    var flag = btn.getAttribute("data-flag");
    campaign.ch2[flag] = !campaign.ch2[flag];
    debugMsg = { archers:"弓兵増員（弓兵隊の攻撃+4）",
                 equip:"古戦場の装備（全隊 攻+2・守+2）",
                 navy:"海軍の援護（王城前で砲撃1回）",
                 engineers:"工兵（王都の大橋で橋を落とせる）" }[flag] +
      "を" + (campaign.ch2[flag] ? "有効" : "無効") + "にした。";
    debugSyncAll(); return;
  }
  if (act === "ch2-legit") {
    debugTouch();
    var legitVal = clampNum(parseInt(btn.getAttribute("data-val"), 10) || 0, 0, 100);
    var legitBefore2 = campaign.legitimacy;
    campaign.legitimacy = legitVal;
    pulseLegitimacy(legitVal - legitBefore2);
    debugMsg = "LEGITIMACYを" + legitVal + "にした。クラヴィスは" +
      (legitVal >= 60 ? "協力エンディング（60以上）" :
        "単独エンディング（59以下）") + "になります。";
    debugSyncAll(); return;
  }
  if (act === "ch2-story-reset") {
    debugTouch();
    if (!campaign.ch2) campaign.ch2 = defaultCh2();
    campaign.ch2.storySeen = {};
    debugMsg = "第二章の戦後会話・寸劇の既読をリセットした（勝利後に再び流れます）。";
    debugSyncAll(); return;
  }
  if (act === "fx-ch2-opening" || act === "fx-ch2-ending") {
    toggleDebugPanel(false);
    debugHideOverlays();
    if (act === "fx-ch2-opening") {
      openTalk(CH2_TALK.opening, "assets/field-castle.webp",
        "第二章　王都への道");
    } else {
      var high = btn.getAttribute("data-kind") === "high";
      openTalk(high ? CH2_TALK.endingHigh : CH2_TALK.endingLow, null,
        "王城前　戦後（" + (high ? "協力" : "単独") + "）");
    }
    return;
  }
  if (act === "sp-grant") {
    debugTouch();
    if (!campaign.spBonus) campaign.spBonus = ALLY_ROSTER.map(function () { return 0; });
    ALLY_ROSTER.forEach(function (r, i) {
      campaign.spBonus[i] = Math.min(99, (campaign.spBonus[i] || 0) + 2);
    });
    debugMsg = "全員にSP+2（残り合計" + totalSpRemaining() +
      "）。編成の「スキル」で習得できます。";
    debugSyncAll(); return;
  }
  if (act === "cc-enable") {
    debugTouch();
    ALLY_ROSTER.forEach(function (r, i) {
      if (campaign.rosterLv[i] < CLASS_CHANGE_LV) {
        campaign.rosterLv[i] = CLASS_CHANGE_LV;
        campaign.rosterExp[i] = 0;
      }
      campaign.rosterHp[i] = rosterMax(i);
    });
    debugSyncBattleUnits();
    if (debugInBattle()) {
      debugMsg = "全員Lv" + CLASS_CHANGE_LV + "以上にした。クラスチェンジは戦略画面の編成で。";
      debugSyncAll();
    } else {
      toggleDebugPanel(false);
      openFormation();
      say("全員クラスチェンジ可能にした。「チェンジ可」から選べます。", true);
    }
    return;
  }
  if (act === "class-reset") {
    debugTouch();
    ALLY_ROSTER.forEach(function (r, i) {
      campaign.rosterClass[i] = null;
      if (campaign.rosterClassCount) campaign.rosterClassCount[i] = 0;
      var sk = rosterSkills(i);
      SKILLS.forEach(function (def) { if (def.classId) delete sk[def.id]; });
      campaign.rosterEquipped[i] = rosterEquipped(i).filter(function (sid) {
        return sk[sid] > 0;
      }).slice(0, 1);
      campaign.rosterHp[i] = Math.min(rosterMax(i), campaign.rosterHp[i]);
    });
    debugSyncBattleUnits();
    debugMsg = "全員のクラスを解除した（クラス能力も外した）。";
    debugSyncAll(); return;
  }
  if (act === "formation") {
    if (debugInBattle()) {
      debugMsg = "編成は戦略画面で開いてください（「戦略へ」で戻れます）。";
      debugRefresh(false); return;
    }
    toggleDebugPanel(false);
    openFormation();
    return;
  }
  if (act === "res" || act === "res-max") {
    debugTouch();
    if (act === "res-max") {
      var legitBeforeMax = campaign.legitimacy;
      campaign.food = 850; campaign.men = 420; campaign.legitimacy = 100;
      pulseLegitimacy(100 - legitBeforeMax);
      if (debugInBattle()) { supply.ally.food = 650; supply.ally.men = 240; }
      debugMsg = "物資・予備兵・LEGITIMACYを最大にした。";
    } else {
      var kind = btn.getAttribute("data-kind");
      var delta = parseInt(btn.getAttribute("data-delta"), 10);
      if (kind === "food") {
        campaign.food = clampNum(campaign.food + delta, 0, 850);
        if (debugInBattle()) supply.ally.food = clampNum(supply.ally.food + delta, 0, 650);
      } else if (kind === "men") {
        campaign.men = clampNum(campaign.men + delta, 0, 420);
        if (debugInBattle()) supply.ally.men = clampNum(supply.ally.men + delta, 0, 240);
      } else if (kind === "legit") {
        var legitBefore = campaign.legitimacy;
        campaign.legitimacy = clampNum(campaign.legitimacy + delta, 0, 100);
        pulseLegitimacy(campaign.legitimacy - legitBefore);
      } else if (kind === "turn") {
        campaign.turn = Math.max(1, campaign.turn + delta);
        if (campaign.turn <= campaign.limit && campaign.over && !campaign.over.win)
          campaign.over = null;
      }
      debugMsg = "調整した。";
    }
    debugSyncAll(); return;
  }
  if (act === "annihilate" || act === "win" || act === "lose") {
    if (!debugBattleGuard()) { debugRefresh(false); return; }
    debugTouch();
    if (act === "annihilate") units = units.filter(function (u) { return !u.team; });
    if (act === "win") baseById(enemyHomeId).owner = 0;
    if (act === "lose") baseById(allyHomeId).owner = 1;
    sel = null; reach = null; intentEnemy = null;
    stateVer++;
    checkEnd();
    debugMsg = act === "annihilate" ? "敵を全滅させた（全滅勝利）。" :
      act === "win" ? "敵本拠を制圧扱いにした（制圧勝利）。" : "自軍本陣を陥落扱いにした。";
    debugSyncAll(); return;
  }
  if (act === "turn-next") {
    if (!debugBattleGuard()) { debugRefresh(false); return; }
    debugTouch();
    applySupply(1);
    turn++;
    units.forEach(function (u) {
      u.done = false; u.moved = false; u.prevPos = null;
      u.turnStart = { x: u.x, y: u.y };
    });
    applySupply(0);
    sel = null; reach = null; intentEnemy = null;
    checkEnd();
    if (!over) se("turnAlly");
    debugMsg = "敵行動を飛ばしてターン" + turn + "にした（物資収支は1ターン分適用）。";
    debugSyncAll(); return;
  }
  if (act === "turn-enemy") {
    if (!debugBattleGuard()) { debugRefresh(false); return; }
    debugTouch();
    toggleDebugPanel(false);
    endPlayerPhase();
    return;
  }
  if (act === "act-reset") {
    if (!debugBattleGuard()) { debugRefresh(false); return; }
    debugTouch();
    units.forEach(function (u) {
      if (!u.team && !u.reinf) { u.done = false; u.moved = false; u.prevPos = null; }
    });
    debugMsg = "自軍全員の行動を回復した。";
    debugSyncAll(); return;
  }
  if (act === "reinf") {
    if (!debugBattleGuard()) { debugRefresh(false); return; }
    debugTouch();
    var pend = units.filter(function (u) { return u.reinf && !u.team; });
    if (pend.length) {
      pend.slice().forEach(function (r) {
        var t = reinfTarget(r);
        if (t) { r.x = t.x; r.y = t.y; tryMerge(r); }
        else units = units.filter(function (u) { return u !== r; });
      });
      debugMsg = "増援隊を即合流させた。";
    } else {
      var hurt = units.filter(function (u) { return !u.team && !u.reinf && u.hp < u.max; })
        .sort(function (a, b) { return a.hp / a.max - b.hp / b.max; })[0];
      if (!hurt) {
        debugMsg = "傷ついた自軍がいません（補充先なし）。敵兵力1や攻撃で減らしてから。";
      } else {
        campaign.unlocked.reinforce = true;
        if (supply.ally.men <= 0) supply.ally.men = 60;
        var r2 = callReinforcement(hurt);
        if (r2) {
          r2.x = hurt.x; r2.y = hurt.y; tryMerge(r2);
          debugMsg = unitTitle(hurt) + "へ補充を即到着・合流させた。";
        } else debugMsg = "補充を出せませんでした（自軍拠点を確認）。";
      }
    }
    debugSyncAll(); return;
  }
  if (act === "ally-half") {
    if (!debugBattleGuard()) { debugRefresh(false); return; }
    debugTouch();
    units.forEach(function (u) {
      if (!u.team && !u.reinf) {
        u.hp = Math.max(1, Math.floor(u.max / 2));
        if (u.rosterIndex != null) campaign.rosterHp[u.rosterIndex] = u.hp;
      }
    });
    debugMsg = "自軍全隊の兵力を半分にした（補充・回復の確認用）。";
    debugSyncAll(); return;
  }
  if (act === "enemy-hp1") {
    if (!debugBattleGuard()) { debugRefresh(false); return; }
    debugTouch();
    units.forEach(function (u) { if (u.team && !u.reinf) u.hp = 1; });
    debugMsg = "敵全隊の兵力を1にした（撃破演出の確認用）。";
    debugSyncAll(); return;
  }
  if (act === "fx-cutin-capture" || act === "fx-cutin-fall" || act === "fx-cutin-reinf") {
    toggleDebugPanel(false);
    debugHideOverlays();
    if (act === "fx-cutin-capture") {
      showCutin({ team: 0, kicker: "拠点制圧",
        title: debugInBattle() ? baseById(enemyHomeId).name : NODES[campaign.selected].name,
        sub: "物資+20/ターン・予備+8/ターン　LEGITIMACY +1" });
      se("capture");
    } else if (act === "fx-cutin-fall") {
      showCutin({ team: 1, kicker: "拠点陥落",
        title: debugInBattle() ? baseById(allyHomeId).name : "マリティア軍本陣",
        sub: "エストリア軍の手に落ちた。取り返せ。" });
      se("loseBase");
    } else {
      showCutin({ mini: true, team: 0, kicker: "増援到着",
        title: "街道の宿場から増援出撃", sub: "マリティア増援隊 兵40　合流先: アレン騎兵隊" });
      se("reinforce");
    }
    return;
  }
  if (act === "fx-march" || act === "fx-march-back") {
    if (screenMode !== "strategy") {
      debugMsg = "行軍線は戦略画面で再生します。「戦略へ」で戻ってください。";
      debugRefresh(false); return;
    }
    toggleDebugPanel(false);
    debugHideOverlays();
    var selId = campaign.selected;
    var destId = selId !== campaign.current ? selId :
      (NODES.filter(function (n) { return canAttack(n); })[0] || NODES[1]).id;
    if (act === "fx-march")
      playMarch(campaign.current, destId,
        "進軍 — " + NODES[destId].name + "へ", null);
    else
      playMarch(destId, campaign.current,
        "帰還 — " + NODES[campaign.current].name + "へ戻る", null);
    se("select");
    return;
  }
  if (act === "fx-legit") {
    debugTouch();
    toggleDebugPanel(false);
    debugHideOverlays();
    if (screenMode !== "strategy") showStrategy();
    var fxDelta = parseInt(btn.getAttribute("data-delta"), 10) || 5;
    changeLegitimacy(fxDelta, "デバッグ");
    debugSyncAll();
    return;
  }
  if (act === "fx-end") {
    toggleDebugPanel(false);
    debugHideOverlays();
    var fxWin = btn.getAttribute("data-win") === "1";
    bgmStartResult(fxWin, false);   /* 勝利／敗北曲の保持も実戦と同じ */
    showDebugResult(fxWin);   /* 額縁・チップ・3段階演出の見本（ui.js） */
    return;
  }
  if (act === "fx-toast") {
    toggleDebugPanel(false);
    debugHideOverlays();
    if (btn.getAttribute("data-urgent") === "1")
      say("重要通知：拠点を制圧しました。報酬とLEGITIMACYの変動を確認してください。", true);
    else
      say("部隊をタップで選択。ドラッグで移動できます。");
    return;
  }
  if (act === "fx-recruit") {
    toggleDebugPanel(false);
    debugHideOverlays();
    if (!isRecruited()) { debugTouch(); grantRecruit(null); }
    showRecruit();
    return;
  }
  if (act === "fx-levelup") {
    toggleDebugPanel(false);
    debugHideOverlays();
    /* SPの行も見えるよう、次のLvで再生する */
    var fxLv = campaign.rosterLv[0] + 1;
    queueLevelUp({ rosterIndex: 0, name: ALLY_ROSTER[0].name,
                   kind: ALLY_ROSTER[0].kind, lv: Math.min(LV_MAX, fxLv) });
    return;
  }
  if (act === "fx-skill") {
    toggleDebugPanel(false);
    debugHideOverlays();
    if (screenMode !== "strategy") showStrategy();
    var choiceI = availableRosterIndices().filter(function (i) {
      return rosterSpRemaining(i) >= 2;
    })[0];
    if (choiceI == null) {
      debugTouch();
      if (!campaign.spBonus)
        campaign.spBonus = ALLY_ROSTER.map(function () { return 0; });
      choiceI = 0;
      campaign.spBonus[choiceI] =
        Math.min(99, (campaign.spBonus[choiceI] || 0) + 2);
    }
    formationSelIndex = choiceI;
    openFormation(true);
    openSkill(choiceI);
    return;
  }
  if (act === "fx-story") {
    toggleDebugPanel(false);
    debugHideOverlays();
    showStory();
    return;
  }
  if (act === "fx-briefing") {
    if (!battleNode) {
      debugMsg = "ブリーフィングは戦闘中だけ出せます。先に「戦闘へ」。";
      debugRefresh(false); return;
    }
    toggleDebugPanel(false);
    fillBriefing();
    document.getElementById("helpOverlay").hidden = false;
    return;
  }
  if (act === "fx-attack") {
    var kind2 = btn.getAttribute("data-kind");
    var ko = btn.getAttribute("data-ko") === "1";
    toggleDebugPanel(false);
    if (!debugInBattle()) {
      var selNode = NODES[campaign.selected];
      if (!debugStartBattle(selNode && selNode.template ? selNode.id : 1)) return;
      setTimeout(function () { debugPlayAttackFx(kind2, ko); }, 350);
    } else {
      debugHideOverlays();
      debugPlayAttackFx(kind2, ko);
    }
    return;
  }
  if (act === "save-clear") {
    confirmTwice("debugSaveClear", btn, "初期化？",
      "通常セーブデータを消します。もう一度「初期化？」を押してください。",
      function () {
        try { window.localStorage.removeItem(SAVE_KEY); } catch (e) {}
        updateSaveUI();
        debugMsg = "セーブデータを初期化した。";
        debugRefresh(true);
        say("セーブデータを初期化しました。", true);
      });
    return;
  }
}
document.getElementById("debugPanel").addEventListener("click", function (ev) {
  var btn = ev.target.closest ? ev.target.closest("button[data-dbg]") : null;
  if (!btn || btn.disabled) return;
  debugAction(btn.getAttribute("data-dbg"), btn);
});
document.getElementById("debugChip").addEventListener("click", function () {
  toggleDebugPanel();
});
document.getElementById("titleDebugBtn").addEventListener("click", function (ev) {
  ev.stopPropagation();   /* あらすじ送りと重ねない */
  setDebugMode(true, true);
});
document.getElementById("manualDebugBtn").addEventListener("click", function () {
  /* システムタブ内の入口: ?debug=1 なし（Space）でもここから有効化する */
  DEBUG_ALLOWED = true;
  document.getElementById("manualOverlay").hidden = true;
  setDebugMode(true, true);
});
document.addEventListener("keydown", function (ev) {
  if (!debugMode || ev.metaKey || ev.ctrlKey || ev.altKey) return;
  var tag = ev.target && ev.target.tagName;
  if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
  if (ev.key === "d" || ev.key === "D") toggleDebugPanel();
});
(function initDebug() {
  var sel = document.getElementById("debugLv");
  for (var lv = 1; lv <= LV_MAX; lv++) {
    var opt = document.createElement("option");
    opt.value = String(lv); opt.textContent = "Lv" + lv;
    sel.appendChild(opt);
  }
  sel.value = "10";
  if (DEBUG_ALLOWED) {
    /* ?debug=1 のときだけあらすじの入口も出す（通常表示では hidden のまま）。
       ヘルプのシステムタブ内の入口は常時そこにだけ置く。 */
    document.getElementById("titleDebugBtn").hidden = false;
    setDebugMode(true, false);
  }
})();
