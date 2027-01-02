/* ============================================================
   logic.js — 戦略／戦術ロジック: キャンペーン進行・セーブ、シナリオ配置・戦闘開始／終了、補給・戦闘・AI
   読み込み順は index.html の <script> 順（audio → state →
   render → logic → ui → debug → main）。全ファイルで
   グローバルを共有する classic script。
   ============================================================ */
"use strict";
/* noPrologue=true は起動直後だけ（タイトル画面を先に出す） */
function resetCampaign(noPrologue) {
  setChapter(1);
  campaign = {
    chapter: 1, ch2: null, ch3: null,
    turn: 1, limit: 12, food: 420, men: 170,
    owned: { 0:true }, current: 0, selected: 1,
    unlocked: { intent:false, reinforce:false },
    deployed: [0, 1, 2, 3, 4, 5, 6],   /* カイのみ待機（編成で入替可） */
    intel: {}, scouts: {},
    rosterHp: ALLY_ROSTER.map(function (r) { return TYPE[r.kind].hp + (r.hp || 0); }),
    rosterLv: ALLY_ROSTER.map(function () { return 1; }),
    rosterExp: ALLY_ROSTER.map(function () { return 0; }),
    rosterSkills: ALLY_ROSTER.map(function () { return {}; }),
    rosterEquipped: ALLY_ROSTER.map(function () { return []; }),
    rosterClass: ALLY_ROSTER.map(function () { return null; }),
    rosterClassCount: ALLY_ROSTER.map(function () { return 0; }),
    over: null, battles: 0, wins: 0,
    recruited: { gusto:false, gares:false, clavis:false }, recruitPending: false,
    legitimacy: LEGIT_INIT, legitStats: {}, levyAccum: 0,
    spBonus: ALLY_ROSTER.map(function () { return 0; })
  };
  debugTainted = false;   /* 新規キャンペーンはデバッグ変更を引き継がない */
  talkSeen = {};          /* 新規キャンペーンでは出撃前会話を最初から出す */
  bgmClearResultHold();
  cancelMarch(); legitPulsePending = 0;
  battleNode = null; battleConcluded = false;
  levelUpQueue = []; levelUpCurrent = null; levelUpDoneCallbacks = [];
  formationAfterPost = false; postBattlePending = false;
  document.getElementById("levelUpOverlay").hidden = true;
  document.getElementById("recruitOverlay").hidden = true;
  campaignMsg = "包囲された遠征軍野営地から進軍開始。戦略ターン" + campaign.limit +
    "以内にエストリア城を制圧し、裏切りの真意を確かめよ。" +
    "赤橙の「攻」の拠点を選んで「進軍」。詳しい説明はヘルプへ。";
  showGuide("strategy", "進軍の案内",
    "赤橙の「攻」をタップして「進軍」。\n" +
    "村→石橋→要塞と進み、北東のエストリア城を目指します。\n" +
    "右下の「編成」では、出撃・兵数・スキル・斥候・セーブが可能です。");
  showGuide("legitimacy", "正統性（LEGITIMACY）",
    "上部のゲージは民衆の支持（初期45）です。\n" +
    "・上昇：解放、最短制圧\n" +
    "・低下：補給・徴発・補充、敵の全滅\n" +
    "クリア時の値で結末と評価が変化します。");
  updateLegitUI();
  if (!noPrologue) showStory();
  showStrategy();
}
function armyHpTotal() {
  return availableRosterIndices().reduce(function (a, i) {
    return a + campaign.rosterHp[i];
  }, 0);
}
function armyHpMax() {
  return availableRosterIndices().reduce(function (a, i) {
    return a + rosterMax(i);
  }, 0);
}
function deployedIndices() {
  var seen = {}, out = [];
  (campaign.deployed || []).forEach(function (i) {
    if (rosterAvailable(i) && !inPursuit(i) && !seen[i]) {
      seen[i] = true; out.push(i);
    }
  });
  out.sort(function (a, b) { return a - b; });
  if (!out.length) out = [0];
  return out.slice(0, deployCap());
}
function deployedHpTotal() {
  return deployedIndices().reduce(function (a, i) { return a + campaign.rosterHp[i]; }, 0);
}
function deployedHpMax() {
  return deployedIndices().reduce(function (a, i) { return a + rosterMax(i); }, 0);
}
/* エストリア情報: 制圧済み・前線（攻め込める）・斥候で調査済みだけ見える */
function intelKnown(node) {
  return !!(campaign.owned[node.id] || canAttack(node) ||
            (campaign.intel && campaign.intel[node.id]));
}
function nodeDistanceFromOwned(id) {
  var distMap = {}, queue = [];
  NODES.forEach(function (n) {
    if (campaign.owned[n.id]) { distMap[n.id] = 0; queue.push(n.id); }
  });
  while (queue.length) {
    var cur = queue.shift();
    nodeAdj(cur).forEach(function (nb) {
      if (distMap[nb] == null) { distMap[nb] = distMap[cur] + 1; queue.push(nb); }
    });
  }
  return distMap[id] == null ? 3 : distMap[id];
}
function scoutTurnsFor(node) {
  return Math.max(2, Math.min(3, nodeDistanceFromOwned(node.id)));
}
var formationMsg = "";
var formationSelIndex = 0;
var formationCoinFlip = false;
var formationHpAnim = null;
var formationHpAnimToken = 0;
function dispatchScout(nodeId) {
  var node = NODES[nodeId];
  if (!node || campaign.over || campaign.owned[node.id] || intelKnown(node)) return false;
  if (typeof stratNodeVisible === "function" && !stratNodeVisible(node))
    return false;
  if (campaign.scouts[node.id] != null) return false;
  if (campaign.food < SCOUT_COST) {
    formationMsg = "物資が足りません（斥候には物資" + SCOUT_COST + "が必要）。";
    campaignMsg = formationMsg;
    se("error");
    renderFormation(); updateStrategyUI();
    return false;
  }
  campaign.food -= SCOUT_COST;
  campaign.scouts[node.id] = scoutTurnsFor(node);
  formationMsg = node.name + "へ斥候。あと" + campaign.scouts[node.id] +
    "戦略ターンで情報が開きます。";
  campaignMsg = formationMsg;
  se("info");
  renderFormation(); updateStrategyUI(); drawStrategy();
  return true;
}
function toggleDeploy(i) {
  if (!rosterAvailable(i)) return;
  if (inPursuit(i)) {
    formationSelIndex = i;
    formationMsg = ALLY_ROSTER[i].name + "は追跡隊のため出撃できません。";
    se("error"); renderFormation(); updateStrategyUI();
    return;
  }
  formationSelIndex = i;
  var dep = deployedIndices(), at = dep.indexOf(i), failed = false;
  if (at >= 0) {
    if (dep.length <= 1) {
      formationMsg = "出撃部隊は最低1隊必要です。"; failed = true;
    } else {
      dep.splice(at, 1);
      formationMsg = ALLY_ROSTER[i].name + TYPE[ALLY_ROSTER[i].kind].label + "を待機にした。";
    }
  } else if (dep.length >= deployCap()) {
    formationMsg = "出撃は最大" + deployCap() + "隊まで。先にどれかを待機にしてください。"; failed = true;
  } else {
    dep.push(i);
    formationMsg = ALLY_ROSTER[i].name + TYPE[ALLY_ROSTER[i].kind].label + "を出撃部隊に入れた。";
  }
  campaign.deployed = dep;
  se(failed ? "error" : "select");
  renderFormation(); updateStrategyUI();
}
function allocHp(i, delta) {
  if (!rosterAvailable(i)) return;
  var hp = campaign.rosterHp[i], max = rosterMax(i), moved = 0;
  formationSelIndex = i;
  if (delta > 0) {
    moved = Math.min(delta, max - hp, campaign.men);
    campaign.rosterHp[i] = hp + moved;
    campaign.men -= moved;
  } else {
    moved = Math.min(-delta, hp - 1);
    if (moved > 0) {
      campaign.rosterHp[i] = hp - moved;
      campaign.men += moved;
    }
  }
  if (moved > 0) {
    formationHpAnim = { i: i, from: hp, to: campaign.rosterHp[i] };
    formationMsg = ALLY_ROSTER[i].name + TYPE[ALLY_ROSTER[i].kind].label +
      "の兵数を" + campaign.rosterHp[i] + "/" + max + "にした（予備兵 " + campaign.men + "）。";
    if (delta > 0) {
      /* 兵力配分の徴発: 30兵ごとにLEGITIMACY-1 */
      legitStats().levyMen += moved;
      campaign.levyAccum = (campaign.levyAccum || 0) + moved;
      var penalty = 0;
      while (campaign.levyAccum >= 30) { campaign.levyAccum -= 30; penalty++; }
      if (penalty > 0) {
        legitStats().levyPenalty += penalty;
        var actual = changeLegitimacy(-penalty, "徴発");
        formationMsg += " " + legitNote(actual, "兵力配分の徴発");
      }
      formationMsg += " あと" + (30 - campaign.levyAccum) + "兵で徴発−1。";
    }
    se(delta > 0 ? "confirm" : "cancel");
  } else {
    formationMsg = delta > 0 ?
      (hp >= max ? "指揮上限まで満員です。レベルアップで上限が増えます。" :
                   "予備兵が足りません。「補給」や制圧報酬で増やしましょう。") :
      "兵数は最低1までしか減らせません。";
    se("error");
  }
  renderFormation(); updateStrategyUI();
}
/* ---------- セーブ／ロード（この端末のブラウザに保存） ---------- */
function readSave() {
  try {
    var raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    var data = JSON.parse(raw);
    return data && data.campaign ? data : null;
  } catch (e) { return null; }
}
function hasSave() { return !!readSave(); }
function saveGame() {
  /* デバッグ中・デバッグ変更後は通常セーブを壊さないため書かない */
  if (debugSaveBlocked()) return false;
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({
      v: 4, savedAt: Date.now(), campaign: campaign,
      seenGuides: seenGuides, talkSeen: talkSeen, campaignMsg: campaignMsg
    }));
  } catch (e) { return false; }
  updateSaveUI();
  return true;
}
/* 旧セーブ（v1・9隊: 旧5=マリティア槍／旧6=マリティア歩のモブ2隊、
   旧7=ノア／旧8=カイ）から新ロスター（8隊）への移行。
   モブ2隊は読み飛ばし、ノア・カイは1つ繰り上げ、ボルグ（新5）は
   モブのうち高い方のLv・経験値を引き継いで満員で加入する。
   出撃中だったモブの枠にはボルグを入れる。
   ロスター5番が巨人からボルグ（重装）に替わった旧セーブも同じ枠で
   引き継ぐ（Lv・経験値・スキル・兵数はそのまま、兵数は重装の上限で
   クランプ。巨人クラス＝タイタン／ベヒーモスは兵種不一致で
   normalizeCampaign が外し、クラスチェンジ回数も0に戻る）。 */
var OLD_ROSTER_MAP = [0, 1, 2, 3, 4, -1, -1, 6, 7];
function migrateOldRoster(c) {
  if (!c || !Array.isArray(c.rosterLv) || c.rosterLv.length < 9) return c;
  var fields = ["rosterHp", "rosterLv", "rosterExp",
                "rosterSkills", "rosterEquipped", "rosterClass"];
  var old = {};
  fields.forEach(function (f) { old[f] = Array.isArray(c[f]) ? c[f] : []; c[f] = []; });
  OLD_ROSTER_MAP.forEach(function (ni, oi) {
    if (ni < 0) return;
    fields.forEach(function (f) { c[f][ni] = old[f][oi]; });
  });
  var mobLv5 = old.rosterLv[5] || 1, mobLv6 = old.rosterLv[6] || 1;
  c.rosterLv[5] = Math.max(mobLv5, mobLv6);
  c.rosterExp[5] = mobLv5 >= mobLv6 ? (old.rosterExp[5] || 0) : (old.rosterExp[6] || 0);
  c.rosterSkills[5] = {}; c.rosterEquipped[5] = []; c.rosterClass[5] = null;
  /* rosterHp[5]は未設定のままにして、normalizeCampaignで満員にする */
  if (Array.isArray(c.deployed)) {
    var dep = [], hadMob = false;
    c.deployed.forEach(function (oi) {
      var ni = OLD_ROSTER_MAP[oi];
      if (ni == null) return;
      if (ni < 0) { hadMob = true; return; }
      if (dep.indexOf(ni) < 0) dep.push(ni);
    });
    if (hadMob && dep.indexOf(5) < 0 && dep.length < DEPLOY_MAX) dep.push(5);
    c.deployed = dep;
  }
  return c;
}
function normalizeCampaign(c, saveVersion) {
  c = c || {};
  if (saveVersion == null || saveVersion < 2) migrateOldRoster(c);
  /* 章（旧セーブは第一章）。第二章セーブはノード表を差し替えてから検証 */
  c.chapter = (c.chapter === 2 || c.chapter === 3) ? c.chapter : 1;
  setChapter(c.chapter);
  if (c.chapter === 2 || c.chapter === 3) {
    c.ch2 = (c.ch2 && typeof c.ch2 === "object") ? c.ch2 : {};
    c.ch2.storySeen = c.ch2.storySeen || {};
    /* 旧名ディートリヒ時代の初対面既読キーをクラヴィスへ引き継ぐ */
    if (c.ch2.storySeen.dietrichMeet && !c.ch2.storySeen.clavisMeet)
      c.ch2.storySeen.clavisMeet = true;
    ["navy","engineers","archers","equip"].forEach(function (k) {
      c.ch2[k] = !!c.ch2[k];
    });
    var pur = Array.isArray(c.ch2.pursuit) ? c.ch2.pursuit.filter(
      function (i) { return ALLY_ROSTER[i] && i !== 0; }) : [];
    if (pur.indexOf(theoIndex()) < 0) pur.unshift(theoIndex());
    c.ch2.pursuit = pur.slice(0, 3);
    c.limit = c.limit || (c.chapter === 3 ? 9 : 8);
  } else {
    c.ch2 = null;
  }
  if (c.chapter === 3) {
    c.ch3 = (c.ch3 && typeof c.ch3 === "object") ? c.ch3 : {};
    c.ch3.storySeen = c.ch3.storySeen || {};
    c.ch3.detours = Array.isArray(c.ch3.detours) ? c.ch3.detours : [];
    c.ch3.choices = c.ch3.choices || {};
    ["clavis","theoJoined","areaUnlocked","sluiceUsed","shrinePassed"]
      .forEach(function (k) { c.ch3[k] = !!c.ch3[k]; });
  } else {
    c.ch3 = null;
  }
  c.turn = Math.max(1, c.turn || 1);
  c.limit = c.limit || 12;
  c.food = Math.max(0, c.food || 0);
  c.men = Math.max(0, c.men || 0);
  c.owned = c.owned || { 0:true };
  c.owned[0] = true;
  c.current = NODES[c.current] ? c.current : 0;
  c.selected = NODES[c.selected] ? c.selected : 1;
  c.unlocked = c.unlocked || {};
  c.intel = c.intel || {};
  c.scouts = c.scouts || {};
  /* 加入キャラ: 加入済みフラグを検証する。加入実装前のセーブで
     沼地を制圧済みなら、報酬として加入を救済し、ロード時に
     加入窓を出す（recruitPending）。加入済みセーブはそのまま引き継ぎ、
     二重加入はしない */
  c.recruited = (c.recruited && typeof c.recruited === "object") ? c.recruited : {};
  ALLY_ROSTER.forEach(function (r) {
    if (r.recruit) c.recruited[r.recruit] = !!c.recruited[r.recruit];
  });
  var detourOwned = NODES_CH1.some(function (n) {
    return n.recruit === RECRUIT_ID && c.owned[n.id] && c.chapter === 1;
  });
  if (!c.recruited[RECRUIT_ID] && detourOwned) {
    c.recruited[RECRUIT_ID] = true;
    c.recruitPending = RECRUIT_ID;
  } else {
    /* recruitPending は加入ID（旧セーブの true はガスト） */
    var pendId = c.recruitPending === true ? RECRUIT_ID : c.recruitPending;
    c.recruitPending = (pendId && c.recruited[pendId]) ? pendId : false;
  }
  c.rosterLv = c.rosterLv || [];
  c.rosterExp = c.rosterExp || [];
  c.rosterHp = c.rosterHp || [];
  c.rosterSkills = c.rosterSkills || [];
  c.rosterEquipped = c.rosterEquipped || [];
  c.rosterClass = c.rosterClass || [];
  c.rosterClassCount = Array.isArray(c.rosterClassCount) ? c.rosterClassCount : [];
  c.spBonus = Array.isArray(c.spBonus) ? c.spBonus : [];
  ALLY_ROSTER.forEach(function (r, i) {
    c.spBonus[i] = Math.max(0, Math.min(99, c.spBonus[i] || 0));
    c.rosterLv[i] = Math.max(1, Math.min(LV_MAX, c.rosterLv[i] || 1));
    if (r.recruit && c.recruitPending === r.recruit) {
      /* 救済加入は通常加入と同じくLv2・満員で加わる */
      c.rosterLv[i] = Math.max(2, c.rosterLv[i]);
      c.rosterHp[i] = undefined;
    }
    c.rosterExp[i] = Math.max(0, c.rosterExp[i] || 0);
    /* スキル習得状態を検証（共通スキルのみ。未知IDは落とす。
       SP超過でも習得済みは消さない）。
       旧セーブ移行（v3以前）: クラス専用スキルをSP習得していた分は
       ここで習得から外し、skillSpentでも数えないため、消費していた
       SPがそのまま残りSPへ返却される。クラス能力自体はクラスから
       自動導出され、別枠で常時発動する。装備に入っていた分も
       下の装備検証で外れ、装備枠が空く */
    var cl = CLASS_BY_ID[c.rosterClass[i]];
    c.rosterClass[i] = cl && cl.kind === r.kind ? cl.id : null;
    /* CC回数（装備枠=1+回数）。旧セーブはクラス有無から換算 */
    var ccRaw = c.rosterClassCount[i];
    c.rosterClassCount[i] = !c.rosterClass[i] ? 0 :
      Math.max(1, typeof ccRaw === "number" && !isNaN(ccRaw) ?
        Math.floor(ccRaw) : 1);
    var raw = c.rosterSkills[i] || {}, sk = {};
    SKILLS.forEach(function (def) {
      if (def.classId) return;   /* クラス能力は習得状態に持たない */
      var rank = skillRankOf(raw, def.id);
      if (rank > 0) sk[def.id] = rank;
    });
    /* 旧仕様セーブ（v2以前）の移行換算: 習得済みスキルの
       新SP換算が獲得累計を超える分を補填し、SP残りが負にならず、
       振り直しでも消費分がそのまま返るようにする */
    if (saveVersion == null || saveVersion < 3) {
      var spDiff = skillSpent(sk) - spTotalForLv(c.rosterLv[i]) - c.spBonus[i];
      if (spDiff > 0) c.spBonus[i] += spDiff;
    }
    c.rosterSkills[i] = sk;
    /* 装備中スキルを検証（習得済みの共通スキルのみ・重複なし・枠数まで。
       旧セーブでクラス専用スキルが装備されていた分は外れて枠が空く）。
       装備情報がない旧セーブは習得済みの先頭を自動装備する */
    var slots = 1 + c.rosterClassCount[i], eqList = [];
    if (Array.isArray(c.rosterEquipped[i])) {
      c.rosterEquipped[i].forEach(function (id) {
        if (sk[id] > 0 && eqList.indexOf(id) < 0 && eqList.length < slots)
          eqList.push(id);
      });
    } else {
      SKILLS.forEach(function (def) {
        if (sk[def.id] > 0 && eqList.length < slots) eqList.push(def.id);
      });
    }
    c.rosterEquipped[i] = eqList;
    var eq = {};
    eqList.forEach(function (id) { eq[id] = sk[id]; });
    var fx = fxFor(c.rosterClass[i], eq);
    var max = TYPE[r.kind].hp + (r.hp || 0) + (c.rosterLv[i] - 1) * LV_STEP +
      20 * skillRankOf(eq, "command") + (fx.max || 0);
    c.rosterHp[i] = Math.max(1, Math.min(max, c.rosterHp[i] || max));
  });
  c.rosterHp.length = ALLY_ROSTER.length;
  c.rosterLv.length = ALLY_ROSTER.length;
  c.rosterExp.length = ALLY_ROSTER.length;
  c.rosterSkills.length = ALLY_ROSTER.length;
  c.rosterEquipped.length = ALLY_ROSTER.length;
  c.rosterClass.length = ALLY_ROSTER.length;
  c.rosterClassCount.length = ALLY_ROSTER.length;
  c.spBonus.length = ALLY_ROSTER.length;
  c.battles = c.battles || 0;
  c.wins = c.wins || 0;
  c.legitimacy = Math.max(0, Math.min(100,
    typeof c.legitimacy === "number" ? c.legitimacy : LEGIT_INIT));
  c.legitStats = c.legitStats || {};
  c.levyAccum = Math.max(0, c.levyAccum || 0);
  c.over = c.over || null;
  return c;
}
function loadGame() {
  var data = readSave();
  if (!data) { se("error"); return false; }
  campaign = normalizeCampaign(data.campaign, data.v);
  debugTainted = false;   /* セーブ内容に戻ったので書込停止を解除 */
  bgmClearResultHold();
  cancelMarch(); legitPulsePending = 0;
  campaign.deployed = deployedIndices();
  seenGuides = data.seenGuides || {};
  /* 出撃前会話の既読もセーブに残す（リロード後の再入場で繰り返さない） */
  talkSeen = data.talkSeen || {};
  campaignMsg = "セーブデータを読み込んだ（戦略ターン" + campaign.turn +
    "／制圧" + Object.keys(campaign.owned).length + "拠点）。";
  lastCampaignMsg = "";
  battleNode = null; battleConcluded = false; battleDeployed = [];
  levelUpQueue = []; levelUpCurrent = null; levelUpDoneCallbacks = [];
  formationAfterPost = false; postBattlePending = false;
  document.getElementById("levelUpOverlay").hidden = true;
  document.getElementById("formationOverlay").hidden = true;
  document.getElementById("recruitOverlay").hidden = true;
  showStrategy();
  se("load");
  if (campaign.recruitPending) showRecruit(campaign.recruitPending);
  return true;
}
function updateSaveUI() {
  var data = readSave();
  var lb = document.getElementById("loadBtn");
  if (lb) {
    lb.disabled = !data;
    lb.textContent = armState.key === "load" ? "ロード？" : "ロード";
  }
  var st = document.getElementById("saveStatus");
  if (st) {
    if (!data) {
      st.textContent = "セーブデータ：まだありません";
    } else {
      var d = new Date(data.savedAt || Date.now());
      var owned = data.campaign.owned ? Object.keys(data.campaign.owned).length : 1;
      st.textContent = "セーブデータ：戦略ターン" + (data.campaign.turn || 1) +
        "／制圧" + owned + "拠点（" + (d.getMonth() + 1) + "/" + d.getDate() + " " +
        ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) + "）";
    }
  }
}

/* ---------- 戦術マップの配置 ---------- */
/* 配置（設計座標390x700。yはYSで換算）: 味方7隊（うち1隊は本陣守備）＋敵最大5隊＝初期最大12隊。
   半径は現在の兵数で18→34（フォートレスは36）まで育ち、画面が低い端末では
   y方向がYS（基準390x844で約0.85、390x758で約0.73）だけ圧縮される。
   行を千鳥にずらした間隔（味方の最短は前列の横並び96px、敵北配置の
   最短は約94px）は最大半径同士（36+34=70）でも十分に開いており、
   円の隙間から傷ついた部隊を下げ・入れ替える余地がある。
   それでも重なる極端に低い画面では separateInitialUnits が押し離し、
   field の救済で重なったまま行動不能にはならない。
   味方は前列4・後列2・本陣1の2列配置。中段を前後左右の味方で囲む
   配置だと、味方の封鎖（半径の平均+10）で袋小路になりかねないため避ける。
   前列y=470は川・池・岩（南端y約403〜405）の進入禁止帯
   （clearRad約26px＝設計約35px）より南に置き、初期位置から動けるようにする。 */
/* 並び順（出撃順）: 前左・前中左・後左・前中右・後右・前右・本陣 */
var ALLY_FRONT = [[52,470],[148,470],[100,585],[244,470],
                  [290,585],[338,470],[195,640]];
function allySlots(obj) {
  return ALLY_FRONT.map(function (p, i) { return [p[0], p[1], obj[i]]; });
}
var ALLY_SLOTS = {
  road:     allySlots([4,3,3,3,3,5,null]),
  plain:    allySlots([4,3,3,3,3,5,null]),
  forest:   allySlots([4,3,3,3,3,5,null]),
  wetland:  allySlots([4,3,3,3,3,5,null]),
  mountain: allySlots([4,3,3,3,3,5,null]),
  final:    allySlots([4,3,3,3,3,5,null]),
  canyon:   allySlots([4,3,3,3,3,5,null]),
  river:    allySlots([3,5,3,3,4,4,null])   /* 6拠点: 3=北西 4=北東 5=石橋の砦 */
};
/* 敵の並び順（ENEMY_KINDS順）: 前列4隊（横間隔96px）＋後列中央1隊。
   最大半径34同士でも重ならない間隔にする。
   3隊の戦場は前左・前中左・後列、4隊は前中右まで、5隊で前右が加わる */
var ENEMY_MID = [[52,250,1],[148,250,3],[195,140,3],[244,250,3],[338,250,2]];
/* 北配置（山・最終・峡谷）: 前列y=150は川・岩帯（北端y205〜232）の
   進入禁止帯（clearRad約26px＝設計約35px）より北に置く。橋の無い
   x=244でも川に近すぎて動けなくならない。後列は城の中央北寄り。
   最終戦は5隊目が城守備（150,42）に置き換わる */
var ENEMY_NORTH = [[52,150,1],[148,150,3],[244,150,3],[338,150,2],[195,40,3]];
var ENEMY_SLOTS = {
  road: ENEMY_MID, plain: ENEMY_MID, forest: ENEMY_MID, wetland: ENEMY_MID,
  mountain: ENEMY_NORTH, final: ENEMY_NORTH, canyon: ENEMY_NORTH,
  river: [[52,250,1],[148,250,0],[195,140,1],[244,250,2],[338,250,2]]
};
/* 初期配置の重なり解消（安全網）: スロット間隔で足りない画面高・半径でも
   重なったまま始まらないよう、重なった組を少しずつ押し離す。
   川・山地の中心と、自軍以外の拠点（中立含む）の中心へは押し込まない
   （開始直後の制圧や進入不可地形での開始を避ける）。 */
function separateInitialUnits() {
  function placeable(u, x, y) {
    if (x < 46 || x > W - 46 || y < 40 || y > H - 40) return false;
    var t = terrainAt(x, y);
    if (t === "water" || t === "rock") return false;
    var b = baseAt(x, y);
    return !b || b.owner === u.team;
  }
  for (var iter = 0; iter < 120; iter++) {
    var moved = false;
    for (var i = 0; i < units.length; i++) {
      for (var j = i + 1; j < units.length; j++) {
        var a = units[i], b = units[j];
        var need = a.r + b.r + 1, d = dist(a, b);
        if (d >= need) continue;
        var push = (need - d) / 2 + 0.5;
        var ux, uy;
        if (d < 0.01) {
          var ang = (i * 2.399963 + j) % (Math.PI * 2);
          ux = Math.cos(ang); uy = Math.sin(ang);
        } else {
          ux = (b.x - a.x) / d; uy = (b.y - a.y) / d;
        }
        var ax = a.x - ux * push, ay = a.y - uy * push;
        var bx = b.x + ux * push, by = b.y + uy * push;
        if (placeable(a, ax, ay)) { a.x = ax; a.y = ay; moved = true; }
        if (placeable(b, bx, by)) { b.x = bx; b.y = by; moved = true; }
      }
    }
    if (!moved) break;
  }
  units.forEach(function (u) { u.turnStart = { x: u.x, y: u.y }; });
}
var ENEMY_KINDS = ["歩","騎","弓","槍","術","重","歩","騎","弓","巨","重"];
/* 敵スキル: tier1はなし、tier2は一部が1段階、tier3は全隊がスキル持ち。
   表示は選択情報欄（技:攻1 射1 など）で確認できる */
function enemySkillsFor(node, i, kind, isGuard, isVolnei) {
  if (isGuard) return { def:2, bridge:1, command:1 };
  if (isVolnei) return { move:1, match:1, atk:1 };
  var thematic = {
    "騎":{ move:1, match:1 }, "弓":{ range:1, atk:1 }, "術":{ atk:1, range:1 },
    "槍":{ def:1, bridge:1 }, "重":{ def:2 }, "巨":{ atk:1, compact:1 },
    "歩":{ def:1, forest:1 }
  }[kind] || { def:1 };
  if (node.tier >= 3) return thematic;
  if (node.tier === 2 && i % 2 === 1) {
    var one = {}, first = Object.keys(thematic)[0];
    one[first] = 1;
    return one;
  }
  return {};
}

function loadScenario(node) {
  layout();
  fieldBgSrc = node.fieldBg || null;
  if (fieldBgSrc) fieldBgImg(fieldBgSrc);
  var t = TEMPLATES[node.template]();
  TERRAIN = t.terrain.map(function (pair) { return [pair[0], scalePolyY(pair[1], YS)]; });
  SCEN_LABELS = t.labels.map(function (l) { return [l[0], l[1], l[2] * YS]; });
  if (node.bases) {
    BASES = ch2Bases(node.bases);
  } else {
    var coords = node.template === "river" ? BASE_COORDS6 : BASE_COORDS7;
    BASES = makeBases(node.baseNames, node.baseKinds, node.baseOwners, coords);
  }
  BASES.forEach(function (b) { TERRAIN.push([b.kind, b.poly]); });
  allyHomeId = 0; enemyHomeId = BASES.length - 1;
  buildGrid();
  TO_BASE = BASES.map(function (b) {
    var cells = [];
    for (var k = 0; k < GW * GH; k++)
      if (clear[k] && cellBase[k] === b.id) cells.push(k);
    return distFieldTo(cells);
  });
  renderBG();
}

function startBattle(nodeId, force) {
  var node = NODES[nodeId];
  /* forceはデバッグの即移動用。通常プレイは前線判定を必ず通す */
  if (!node || !node.template || (!force && !canAttack(node))) return false;
  battleNode = node; battleConcluded = false;
  loadScenario(node);
  gimInit(node);
  uid = 1;
  var slots = node.allySlots ?
    node.allySlots.map(function (p) { return [p[0], p[1], null]; }) :
    ALLY_SLOTS[node.template];
  /* ステージごとの最大出撃数を超えた分はこの戦闘では待機になる */
  battleDeployed = deployedIndices().slice(0, deployMaxFor(node));
  units = battleDeployed.map(function (i, pos) {
    var r = ALLY_ROSTER[i];
    var mod = node.mod || {};
    var isHomeGuard = pos === slots.length - 1;   /* 最後のスロットが本陣守備 */
    /* 第二章の寄り道報酬（弓兵増員・古戦場の装備） */
    var ch2Atk = 0, ch2Def = 0;
    if (node.chapter === 2 && campaign.ch2) {
      if (campaign.ch2.equip) { ch2Atk += 2; ch2Def += 2; }
      if (campaign.ch2.archers && r.kind === "弓") ch2Atk += 4;
    }
    var u = mkUnit(0, r.kind, r.name, slots[pos][0], slots[pos][1] * YS,
      { atk:(r.atk || 0) + (mod.allyAtk || 0) + ch2Atk,
        def:(r.def || 0) + (mod.allyDef || 0) + ch2Def,
        hp:r.hp || 0, mv:r.mv || 0, rg:r.rg || 0,
        lv:campaign.rosterLv[i], exp:campaign.rosterExp[i],
        skills:activeSkills(i), classId:campaign.rosterClass[i],
        objective:slots[pos][2],
        guardBase:(!node.allySlots && isHomeGuard ? 0 : null) });
    u.rosterIndex = i;
    u.hp = Math.max(1, Math.min(u.max, campaign.rosterHp[i]));
    return u;
  });
  if (node.enemies) {
    /* 第二章: 設計図どおりの敵配置（兵種・位置・固有名） */
    node.enemies.forEach(function (spec, i) {
      var kind = spec[0], o = spec[3] || {};
      var e = mkUnit(1, kind, o.name || enemyNation(),
        spec[1], spec[2] * YS,
        { lv:o.lv || (node.tier * 2),
          hpStart:o.hpStart != null ? o.hpStart : -30,
          atk:(o.atk || 0) + 1, def:o.def || 0,
          objective:o.objective != null ? o.objective : null,
          guardBase:o.guard ? enemyHomeId : null,
          skills:enemySkillsFor(node, i, kind, !!o.guard, false) });
      if (o.fireArcher) e.fireArcher = true;
      if (o.clavis) e.clavis = true;
      if (o.giant) e.giant = true;
      if (o.mage) e.areaMage = true;
      if (o.neutral) e.neutral = true;
      if (o.hp) e.hp = Math.max(1, Math.min(e.max, o.hp));
      units.push(e);
    });
    gimSpawnNpcs(node);
  }
  var eslots = ENEMY_SLOTS[node.template];
  var atkBonus = (node.tier >= 3 ? 0 : node.tier >= 2 ? -2 : -4) +
    ((node.mod && node.mod.enemyAtk) || 0);
  var defBonus = (node.mod && node.mod.enemyDef) || 0;
  var enemyLv = node.tier * 2 - 1;   /* tier1=Lv1 / tier2=Lv3 / tier3=Lv5（兵数が増えて部隊も大きくなる） */
  var hpStart = node.tier <= 1 ? -30 : node.tier === 2 ? -35 : -40;
  for (var i = 0; !node.enemies && i < node.enemyCount; i++) {
    var isGuard = node.guard && i === node.enemyCount - 1;
    var isVolnei = (node.general === "volnei" || node.general === "both") && i === 1;
    if (isGuard) {
      units.push(mkUnit(1, "重", node.id === 7 ? "ジャルク" : "エストリア",
        150, 42 * YS, { def:defBonus, lv:enemyLv + 1, hpStart:-70,
                         guardBase:enemyHomeId, atk:atkBonus,
                         skills:enemySkillsFor(node, i, "重", true, false) }));
    } else if (isVolnei) {
      units.push(mkUnit(1, "騎", "ヴォルネイ", eslots[i][0], eslots[i][1] * YS,
        { atk:5 + atkBonus, def:defBonus, lv:enemyLv + 1, hpStart:-30,
          objective:eslots[i][2],
          skills:enemySkillsFor(node, i, "騎", false, true) }));
    } else if (i === 0 && nodeHasRecruit(node)) {
      /* 沼地だけにいる敵隊長ガスト（顔あり・赤リング）。沼地を
         クリアすると仲間になる。加入後は通常のエストリア歩兵に戻る */
      var captain = mkUnit(1, "歩", recruitName(),
        eslots[i][0], eslots[i][1] * YS,
        { atk:atkBonus + 2, def:defBonus + 1, lv:enemyLv, hpStart:-25,
          objective:eslots[i][2],
          skills:enemySkillsFor(node, i, "歩", false, false) });
      captain.recruitCaptain = true;
      units.push(captain);
    } else {
      units.push(mkUnit(1, ENEMY_KINDS[i], "エストリア", eslots[i][0], eslots[i][1] * YS,
        { atk:atkBonus, def:defBonus, lv:enemyLv, hpStart:hpStart,
          objective:eslots[i][2],
          skills:enemySkillsFor(node, i, ENEMY_KINDS[i], false, false) }));
    }
  }
  turn = 1; sel = null; reach = null; over = null; busy = false;
  levelUpLog = []; infoText = "";
  battleLegitDelta = 0; battleCapturedBases = {};
  intentEnemy = null; intentCache = null; drag = null; effects = [];
  selectedBaseId = null; enemyDetailOn = false;
  if (node.unlock) campaign.unlocked[node.unlock] = true;
  broughtFood = Math.min(campaign.food, node.capFood || 340);
  broughtMen = Math.min(campaign.men, node.capMen || 150);
  supply = {
    ally:  { food: broughtFood, men: broughtMen },
    enemy: { food: node.enemyFood, men: node.enemyMen }
  };
  stateVer++;
  screenMode = "tactical";
  document.getElementById("formationOverlay").hidden = true;
  document.getElementById("skillOverlay").hidden = true;
  document.getElementById("classOverlay").hidden = true;
  document.getElementById("strategyScreen").hidden = true;
  document.getElementById("tacticalScreen").hidden = false;
  layout();
  /* 画面高が確定した後に初期配置の重なりを最終解消する */
  separateInitialUnits();
  document.getElementById("endOverlay").hidden = true;
  document.getElementById("retreatBtn").textContent = "撤退";
  battleStarted = false;
  deploySwapMode = false; deploySwapSel = null;
  fillBriefing();
  document.getElementById("helpOverlay").hidden = false;
  openSortieTalk(node);
  enemyTurnActive = false;
  bgmClearResultHold();
  bgmSetScene(node.boss ? "boss" : "field");
  say(node.chapter === 3 ? node.name + "：" + (node.objectiveShort || "列を守れ。") :
    node.chapter === 2 ?
    node.name + "：" + (node.winType === "evacuate" ? "友軍を逃がせ。" :
      node.winType === "reach" ? BASES[enemyHomeId].name + "へ1隊を届けよ。" :
      "北の" + BASES[enemyHomeId].name + "を制圧せよ。") :
    node.name + "攻略戦：北の" + BASES[enemyHomeId].name + "を制圧せよ。");
  syncUI(); draw();
  return true;
}

/* 作戦画面（出撃前ブリーフィング）: 見出し・地形の一行・勝利条件・敗北条件が主役。
   操作の覚え書きはチップス（guide）とヘルプに任せ、ここには出さない。
   勝敗条件の文言は戦闘中の勝敗判定（checkEnd）と食い違わせないこと。 */
function fillBriefing() {
  var node = battleNode;
  var c = computeSupply(0), tl = turnsLeft(0);
  var battleHp = battleDeployed.reduce(function (a, i) {
    return a + campaign.rosterHp[i]; }, 0);
  var battleHpMax = battleDeployed.reduce(function (a, i) {
    return a + rosterMax(i); }, 0);
  document.getElementById("briefingContent").innerHTML =
    "<h1>" + (node.chapter === 3 ? "第三章　" :
      node.chapter === 2 ? "第二章　" : "第一章　") +
    node.name + (node.chapter >= 2 ? "" : "攻略戦") + "</h1>" +
    "<p class='briefTerrain'>" + node.trait + "</p>" +
    "<div class='briefCond win'><h2>勝利条件</h2>" +
    "<p>" + (node.winText ||
      "北の<b>" + BASES[enemyHomeId].name + "</b>を制圧／敵全滅／敵の物資切れ") +
    "</p></div>" +
    "<div class='briefCond lose'><h2>敗北条件</h2>" +
    "<p>" + (node.loseText ||
      "南の<b>" + BASES[allyHomeId].name + "</b>陥落／マリティア軍全滅／物資切れ（撤退も可）") +
    "</p></div>" +
    "<ul class='briefInfo'>" +
    "<li><b>敵</b> " + node.enemyCount + "隊・物資 " + node.enemyFood + "・予備 " + node.enemyMen +
    (node.tier >= 3 ? "（敵はスキル持ち）" :
     node.tier === 2 ? "（敵の一部はスキル持ち）" : "") + "</li>" +
    (node.rewardFood || node.rewardMen ?
      "<li><b>制圧報酬</b> 物資+" + node.rewardFood + "・予備+" + node.rewardMen +
      "、出撃部隊の兵力40%回復</li>" : "") +
    "<li><b>持ち込み</b> 物資 " + broughtFood + "（上限" + (node.capFood || 340) +
    "）・予備 " + broughtMen + "（上限" + (node.capMen || 150) + "）・出撃兵力 " +
    battleHp + "/" + battleHpMax + "（" + battleDeployed.length + "/" +
    deployMaxFor(node) + "隊）</li>" +
    "<li><b>物資収支</b> " + (c.net >= 0 ? "+" : "") + c.net + "/ターン" +
    (tl === Infinity ? "（減りません）" : "（約" + tl + "ターン分）") +
    "。拠点制圧で収入が増えます</li>" +
    "<li><b>LEGITIMACY</b> " + campaign.legitimacy + "/100。" +
    (node.chapter === 3 ?
      "列を守るほど上がる（" + (node.par || "-") +
      "ターン以内の勝利でさらに+4）／全滅勝利・列の壊滅で下がる" :
     node.chapter === 2 ?
      "突破・退避勝利で+5上乗せ（" + (node.par || "-") +
      "ターン以内の勝利でさらに+4）／全滅勝利は大きく下がる" :
      "制圧勝利+3（" + (node.par || "-") + "ターン以内の制圧でさらに+4）／全滅勝利-3") +
    "</li>" +
    (nodeHasRecruit(node) ? "<li>思わぬ仲間と出会えることも？</li>" : "") +
    (totalSpRemaining() > 0 ?
      "<li><b>SP残り</b> 合計 " + totalSpRemaining() + "（戦闘後の編成でスキル習得）</li>" : "") +
    "<li><b>出撃</b> " + battleDeployed.map(function (i) {
        return ALLY_ROSTER[i].name + ALLY_ROSTER[i].kind + "Lv" + campaign.rosterLv[i] +
          "・兵" + campaign.rosterHp[i];
      }).join("／") + "</li>" +
    (availableRosterCount() > battleDeployed.length ?
      "<li><b>待機</b> " + availableRosterIndices().map(function (i) {
        var r = ALLY_ROSTER[i];
        return battleDeployed.indexOf(i) < 0 ?
          r.name + r.kind + "Lv" + campaign.rosterLv[i] : null;
      }).filter(Boolean).join("／") + "</li>" : "") +
    "</ul>" +
    "<details class='briefStory'><summary>出撃前の会話を読む</summary>" + storyHTML(node.story) + "</details>";
  document.getElementById("startBtn").textContent = battleStarted ? "閉じる" : "開始";
  var dsb = document.getElementById("deploySwapBtn");
  if (dsb) dsb.hidden = battleStarted || deploySwapUnits().length < 2;
}

/* ---------- 初期配置入れ替え ----------
   配置枠同士の交換だけ（枠の外への自由配置はしない）。
   対象は出撃部隊のみ。守る対象のNPC（担架隊・合流前のセオ隊・
   避難列など）・増援・ゲスト味方（加入前のガレス）は固定で対象外。
   位置と一緒に枠の役割（objective・本陣守備guardBase）も交換する。
   その戦場限りで、編成・セーブには影響しない */
function deploySwapUnits() {
  return units.filter(function (u) {
    return !u.team && !u.npc && !u.reinf && !u.guestAlly &&
      u.rosterIndex != null && u.hp > 0;
  });
}
function deploySwapEligible(u) {
  return !!u && deploySwapUnits().indexOf(u) >= 0;
}
function openDeploySwap() {
  if (battleStarted || over || busy || deploySwapUnits().length < 2) return false;
  deploySwapMode = true; deploySwapSel = null;
  sel = null; reach = null; drag = null; intentEnemy = null;
  document.getElementById("helpOverlay").hidden = true;
  infoText = "<div class='row1'>配置入れ替え：入れ替える自軍を2隊タップ</div>" +
    "<div class='row2'>移動距離のある隊を前線へ。決めたら「配置決定」</div>";
  se("select");
  stateVer++; syncUI(); draw();
  return true;
}
function closeDeploySwap() {
  deploySwapMode = false; deploySwapSel = null;
  sel = null; reach = null; drag = null;
  infoText = "";
  fillBriefing();
  document.getElementById("helpOverlay").hidden = false;
  stateVer++; syncUI(); draw();
}
function tapDeploySwap(u) {
  if (!deploySwapMode) return false;
  if (!deploySwapEligible(u)) {
    se("error");
    infoText = "<div class='row1'>配置入れ替え：その隊は入れ替えできない</div>" +
      "<div class='row2'>出撃部隊を2隊タップ（列・固定隊は対象外）</div>";
    syncUI(); draw();
    return true;
  }
  if (!deploySwapSel) {
    deploySwapSel = u; sel = u; reach = null;
    se("select");
    infoText = "<div class='row1'>配置入れ替え：" + unitTitle(u) +
      "（移動" + u.mv + "）を選択中</div>" +
      "<div class='row2'>入れ替え先の隊をタップ。同じ隊で取消</div>";
    stateVer++; syncUI(); draw();
    return true;
  }
  if (deploySwapSel === u) {
    deploySwapSel = null; sel = null;
    se("cancel");
    infoText = "<div class='row1'>配置入れ替え：入れ替える自軍を2隊タップ</div>" +
      "<div class='row2'>移動距離のある隊を前線へ。決めたら「配置決定」</div>";
    stateVer++; syncUI(); draw();
    return true;
  }
  var a = deploySwapSel, b = u;
  var ax = a.x, ay = a.y, aObj = a.objective, aGuard = a.guardBase;
  a.x = b.x; a.y = b.y; a.objective = b.objective; a.guardBase = b.guardBase;
  b.x = ax; b.y = ay; b.objective = aObj; b.guardBase = aGuard;
  [a, b].forEach(function (o) {
    o.turnStart = { x: o.x, y: o.y };
    o.prevPos = null; o.moved = false; o.done = false;
  });
  deploySwapSel = null; sel = null; reach = null;
  se("confirm");
  infoText = "<div class='row1'>" + unitTitle(a) + "と" + unitTitle(b) +
    "の配置を入れ替えた</div>" +
    "<div class='row2'>続けて入れ替え可。決めたら「配置決定」</div>";
  stateVer++; syncUI(); draw();
  return true;
}
/* 戻り値は戦後表示の有無（結果BGMをいつ区切るかの判定用。ui.js） */
function concludeBattle() {
  if (!over || battleConcluded || !battleNode) return null;
  battleConcluded = true;
  var node = battleNode, win = over.win;
  /* 損耗・物資・予備兵を持ち帰る */
  campaign.food = Math.max(0, campaign.food - broughtFood + supply.ally.food);
  campaign.men = Math.max(0, campaign.men - broughtMen + supply.ally.men);
  battleDeployed.forEach(function (i) {
    var u = units.filter(function (o) { return o.rosterIndex === i; })[0];
    campaign.rosterHp[i] = u ? Math.max(1, u.hp) : Math.round(rosterMax(i) * 0.25);
  });
  if (win) units.filter(function (u) {
      return !u.team && !u.reinf && !u.npc && !u.noExp;
    }).forEach(function (u) { gainExp(u, 100); });   /* 勝利経験値 */
  if (win && node.chapter === 2 && campaign.ch2 && campaign.ch2.pursuit) {
    /* 追跡隊にも本隊の半分の経験値（勝利100の半分） */
    campaign.ch2.pursuit.forEach(function (i) {
      var r = ALLY_ROSTER[i];
      var tmp = mkUnit(0, r.kind, r.name, 0, 0,
        { atk:r.atk || 0, def:r.def || 0, hp:r.hp || 0, mv:r.mv || 0,
          lv:campaign.rosterLv[i], exp:campaign.rosterExp[i],
          skills:activeSkills(i), classId:campaign.rosterClass[i] });
      tmp.rosterIndex = i;
      gainExp(tmp, 50);
    });
  }
  campaign.battles++;
  /* LEGITIMACY: 開放・最短制圧で上昇、全滅・敗北で下降 */
  var legitBefore = campaign.legitimacy - battleLegitDelta;
  var legitNotes = [];
  if (win) {
    legitStats().liberations++;
    var a1 = changeLegitimacy(3, "拠点開放");
    if (a1) legitNotes.push(legitNote(a1, node.name + "の開放"));
    if ((over.reason === "capture" ||
         (node.chapter >= 2 && over.reason !== "annihilate")) && node.par) {
      if (turn <= node.par) {
        legitStats().fastClears++;
        var a2 = changeLegitimacy(4, "最短制圧");
        if (a2) legitNotes.push(legitNote(a2, "最短制圧" + turn + "ターン"));
      } else if (turn <= node.par + 2) {
        var a3 = changeLegitimacy(2, "迅速制圧");
        if (a3) legitNotes.push(legitNote(a3, "迅速な制圧" + turn + "ターン"));
      }
    }
    if (over.reason === "annihilate") {
      legitStats().annihilations++;
      /* 第一章は制圧勝利+3と相殺して0前後。第二章は討伐軍を
         全滅させるほど結末が悪くなるよう、さらに下げる */
      var a4 = changeLegitimacy(node.chapter === 2 ? -9 : -3, "敵全滅");
      if (a4) legitNotes.push(legitNote(a4, "敵を全滅させた"));
    }
    if (over.reason === "enemySupply") {
      var a5 = changeLegitimacy(2, "敵撤退");
      if (a5) legitNotes.push(legitNote(a5, "敵を残して撤退させた"));
    }
  } else {
    legitStats().defeats++;
    var a6 = changeLegitimacy(-3, "敗北");
    if (a6) legitNotes.push(legitNote(a6, over.retreat ? "撤退" : "敗北"));
  }
  var legitSummary = "LEGITIMACY " + legitBefore + "→" + campaign.legitimacy +
    (legitNotes.length ? "（" + legitNotes.join("、") + "）" : "") + "。";
  var recruitedNow = false;
  var ch2Notes = node.chapter === 2 ?
    ch2BattleReward(node, win, over.reason) :
    node.chapter === 3 && typeof ch3BattleReward === "function" ?
    ch3BattleReward(node, win, over.reason) : [];
  /* 出発地（現在地）は勝利で上書きされる前に控える。沼地のように
     隣接する制圧済み拠点が複数ある場合も、実際に来た道で戻る／進む */
  var departureId = campaign.current;
  /* 勝利で新たに進めるようになる拠点（道の発光演出用）。
     制圧済みになる前に控える */
  var attackableBefore = {};
  if (win) NODES.forEach(function (n) {
    if (canAttack(n)) attackableBefore[n.id] = true;
  });
  if (win) {
    campaign.wins++;
    /* 沼地だけの報酬: 敵隊長が仲間になる（加入済みなら二重加入なし） */
    recruitedNow = nodeHasRecruit(node) && grantRecruit(node);
    if (recruitedNow) campaign.recruitPending = node.recruit;
    campaign.owned[node.id] = true;
    campaign.current = node.id;
    campaign.selected = node.id;
    campaign.food += node.rewardFood || 0;
    campaign.men = Math.min(420, campaign.men + (node.rewardMen || 0));
    healRoster(0.40, battleDeployed);
    campaignMsg = node.name + (node.chapter >= 2 ? "を突破！" : "を制圧！") +
      " 報酬 物資+" + (node.rewardFood || 0) +
      "・予備兵+" + (node.rewardMen || 0) + "、出撃部隊の兵力40%回復。" +
      (ch2Notes.length ? ch2Notes.join("。") + "。" : "") +
      (recruitedNow ? recruitName(node.recruit) +
        "が仲間になった（編成で出撃させられる）。" : "") +
      (levelUpLog.length ? "レベルアップ：" + levelUpLog.join("、") + "。" : "") +
      (totalSpRemaining() > 0 ? "SP残り合計 " + totalSpRemaining() +
        "は「編成」のスキルで使えます。" : "") +
      legitSummary;
    /* 新しく進めるようになった道は文字で知らせず、行軍の後に
       道の線の発光＋音で見せる（全章共通。第三章の寄り道出現と
       重なったら render.js 側で1回の演出にまとめる） */
    if (typeof ch3QueueRoadReveal === "function") {
      var newRoadIds = [], newRoadEdges = [];
      nodeAdj(node.id).forEach(function (id) {
        if (!attackableBefore[id] && canAttack(NODES[id])) {
          newRoadIds.push(id);
          newRoadEdges.push([node.id, id]);
        }
      });
      if (newRoadIds.length)
        ch3QueueRoadReveal(newRoadIds, newRoadEdges);
    }
    if (node.final && node.chapter === 1) {
      campaign.over = { win:true,
        text:"エストリア城を制圧しました。しかし裏切りの真意はまだ分かりません。第一章完了です。（戦略ターン" +
          campaign.turn + "／戦闘" + campaign.battles + "回・勝利" + campaign.wins + "回）" };
    }
    if (node.final && node.chapter === 3) {
      campaign.over = { win:true,
        text:"橋を落とし、列はエストリア街道へ抜けた。証明を示す術はまだない。第三章完了です。（戦略ターン" +
          campaign.turn + "／戦闘" + campaign.battles + "回・勝利" + campaign.wins + "回）" };
    }
    if (node.final && node.chapter === 2) {
      campaign.over = { win:true,
        text:"城門に届いたその瞬間、空が陰り、白獅子の旗の飛翔船が王城を砲撃した。第二章完了です。（戦略ターン" +
          campaign.turn + "／戦闘" + campaign.battles + "回・勝利" + campaign.wins + "回）" };
    }
  } else {
    healRoster(0.10);
    var back = nodeAdj(node.id).filter(function (id) { return campaign.owned[id]; })[0];
    if (departureId !== node.id && campaign.owned[departureId] &&
        nodeAdj(node.id).indexOf(departureId) >= 0) back = departureId;
    if (back != null) campaign.current = back;
    campaign.selected = node.id;
    campaignMsg = node.name + "攻略に失敗し撤退。損耗と物資消費は持ち帰った（兵力10%回復）。" +
      (totalSpRemaining() > 0 ? "SP残り合計 " + totalSpRemaining() +
        "は「編成」のスキルで使えます。" : "") +
      legitSummary + "「補給」で立て直すか、別ルートを攻めよ。";
  }
  campaign.food = Math.min(850, campaign.food);
  campaign.men = Math.min(420, campaign.men);
  campaignMsgUrgent = true;   /* 制圧・敗北の結末通知は操作ヒントに上書きさせない */
  var wonNode = win ? node : null;
  var wasRetreat = !!(over && over.retreat);
  /* 帰還の行軍線: 勝利は出発地→制圧地へ旗が進み、敗北・撤退は
     戦場→戻り先へ逆向きに戻る */
  var marchFrom, marchTo, marchLabel;
  if (win) {
    marchFrom = nodeAdj(node.id).filter(function (id) {
      return id !== node.id && campaign.owned[id];
    })[0];
    if (departureId !== node.id && campaign.owned[departureId] &&
        nodeAdj(node.id).indexOf(departureId) >= 0) marchFrom = departureId;
    marchTo = node.id;
    marchLabel = "制圧 — " + node.name + "に旗が立った";
  } else {
    marchFrom = node.id;
    marchTo = campaign.current;
    marchLabel = (wasRetreat ? "撤退" : "帰還") + " — " +
      NODES[campaign.current].name + "へ戻る";
  }
  if (!campaign.over) advanceCampaignTurn();
  battleNode = null; battleDeployed = [];
  /* 戦後の順番: 結果→行軍→レベルアップ（全員）→戦後会話・寸劇・
     加入・案内・章終了。途中で章終了画面を割り込ませない */
  postBattlePending = true;
  showStrategy();
  var afterMarch = function () {
    /* 新しい道の出現は、行軍の後に道の線を光らせて見せてから
       レベルアップへ進む（文字通知は出さない。全章共通） */
    if (typeof ch3PlayRoadReveal === "function")
      ch3PlayRoadReveal(function () { whenLevelUpsDone(afterLevelUps); });
    else
      whenLevelUpsDone(afterLevelUps);
  };
  var afterLevelUps = function () {
    /* 第三章の戦後会話・寸劇・章末（選択肢を含む） */
    if (wonNode && wonNode.chapter === 3 && !window.__FAST &&
        typeof ch3StoryFor === "function") {
      var story3 = ch3StoryFor(wonNode);
      if (story3) {
        ch3PlayStory(story3, afterMarchRest);
        return;
      }
    }
    /* 第二章の戦後物語（必ず通る物語・伏線・便り・結末） */
    if (wonNode && wonNode.chapter === 2 && !window.__FAST) {
      var story = null;
      if (wonNode.final) {
        story = { key:"ending", lines:ch2EndingTalk() };
      } else {
        story = ch2StoryFor(wonNode);
      }
      if (story) {
        campaign.ch2.storySeen[story.key] = true;
        var rest = afterMarchRest;
        openTalk(story.lines, null,
          wonNode.name + "　戦後", { onClose: rest });
        return;
      }
    }
    afterMarchRest();
  };
  var afterMarchRest = function () {
    postBattlePending = false;
    if (campaign.over) updateStrategyUI();   /* 章終了画面はレベルアップと戦後会話の後に余韻で出す */
    if (wonNode && wonNode.id === 3)
      showGuide("route", "ルート選択",
        "重要拠点を制圧すると道を選べるときがあります。\n" +
        "ターンに余裕があるのならば、寄り道することにより、兵や物資の補充、民衆の支持などを得やすくなります。\n" +
        "時には思わぬ出会いがあるかも？");
    if (wonNode && wonNode.final && wonNode.chapter === 1)
      showGuide("clear", "第一章完了",
        "エストリア城を制圧しました！裏切りの真意はまだ謎のままです。\n" +
        "各ガイドは「ヘルプ」からいつでも見返せます。");
    if (recruitedNow) showRecruit(wonNode.recruit);
    maybeOpenFormationAfterPost();
  };
  if (marchFrom != null && marchFrom !== marchTo && !window.__FAST) {
    if (campaign.over)
      document.getElementById("campaignEnd").hidden = true;
    playMarch(marchFrom, marchTo, marchLabel, afterMarch);
  } else {
    afterMarch();
  }
  return {
    recruitedNow: recruitedNow,
    guidePending: !!(wonNode &&
      ((wonNode.id === 3 && wonNode.chapter === 1 && !seenGuides.route) ||
       (wonNode.final && wonNode.chapter === 1 && !seenGuides.clear))),
    campaignOver: !!campaign.over
  };
}

function retreatBattle() {
  if (busy || over || screenMode !== "tactical") return;
  over = { win:false, reason:"retreat", text:"マリティア軍は撤退しました。", retreat:true };
  sel = null; reach = null; intentEnemy = null;
  say("撤退…損耗を持ち帰って戦略マップへ戻る。", true);
  bgmStartResult(false, false);   /* 敗北曲を結果画面の間保持 */
  showBattleResult();   /* 撤退は紋章なし・RETREATリボン（ui.js） */
  syncUI(); draw();
}


function supplyOf(team) { return team ? supply.enemy : supply.ally; }
function ownedBases(team) { return BASES.filter(function (b) { return b.owner === team; }); }
function computeSupply(team) {
  var s = supplyOf(team), foodIn = 0, menIn = 0;
  ownedBases(team).forEach(function (b) { foodIn += b.food; menIn += b.men; });
  var frugal = units.filter(function (u) { return u.team === team && !u.reinf; })
    .reduce(function (a, u) {
      return a + 3 * unitSkill(u, "frugal") + (unitFx(u).upkeep || 0);
    }, 0);
  /* 第三章は拠点が2つしかなく自軍収入は街1つ分（16）だけなのに
     維持費が72前後あり、持ち込み上限（320〜360）でも約6ターンで
     物資切れになっていた（par7〜9と矛盾し、護衛戦が物資で詰む）。
     列と一緒に運ぶ物資で賄う分として、第三章の自軍維持費を35下げる
     （収支は約-20/ターン。持ち込みが少なくても通常の護衛で
     par前後まで戦え、長引かせると物資切れになる水準） */
  var ch3Relief = (team === 0 && battleNode && battleNode.chapter === 3) ?
    35 : 0;
  var upkeep = Math.max(20, 50 + Math.ceil(s.men / 7) +
    (team === 0 && battleNode ? (battleNode.pressure || 0) : 0) -
    ch3Relief - frugal);
  return { foodIn: foodIn, menIn: menIn, upkeep: upkeep, net: foodIn - upkeep };
}
function applySupply(team) {
  var s = supplyOf(team), c = computeSupply(team);
  s.food = Math.min(650, Math.max(0, s.food + c.net));
  s.men = Math.min(240, s.men + c.menIn);
  stateVer++;
  return c;
}
function turnsLeft(team) {
  var c = computeSupply(team);
  if (c.net >= 0) return Infinity;
  return Math.max(0, Math.ceil(supplyOf(team).food / -c.net));
}

/* ---------- 戦闘 ---------- */
/* 戦闘補正の順序（固定。並べ替えると数値が変わるので変えない）:
   1) 基礎攻撃力 a.atk ＋ 将の指揮効果（commandAura）＋ 自地形ボーナス（橋・街道・平地の地の利／クラス専用 terrainAtk）
   2) 対兵種ボーナス vsAtk ＋ 突撃ボーナス charge（ターン開始位置から60以上移動）
   3) 相性倍率（有利時のみ 1.3 + 0.15×相性強化 + fx.match を atk に乗算）
   4) 防御側 def = b.def + 将の指揮効果 + terrainDefFor（地の利込み）+ vsDef、魔導（術）は def を半減
   5) 増援補正（防御側が増援なら atk×1.15）と最低保証 Math.max(6, ...) */
/* 護衛：守る対象の友軍NPC（避難列など）の近く（半径95以内）に
   同軍の操作部隊がいると、列の防御+10。敵AIも護衛中の列より
   護衛隊を優先して狙う（aiPlan）。護衛を付けずに列だけ進めると
   従来どおり集中攻撃で落ちる */
var ESCORT_R = 95, ESCORT_DEF = 10;
function npcEscorted(m) {
  return !!(m && m.npc && units.some(function (o) {
    return o !== m && o.team === m.team && !o.npc && !o.reinf &&
      o.hp > 0 && dist(o, m) <= ESCORT_R;
  }));
}
function damageOf(a, b) {
  var afx = unitFx(a), bfx = unitFx(b);
  var at = terrainAt(a.x, a.y);
  /* 1) 基礎＋指揮効果＋自地形 */
  var atk = a.atk + (commandAura(a) ? COMMAND_ATK : 0);
  if (at === "tower") atk += 4;   // 弓櫓からの射撃
  if (at === "bridge") atk += 4 * unitSkill(a, "bridge");   // 橋・狭路の地の利
  if (at === "plain" || at === "road") atk += 3 * unitSkill(a, "plain"); // 平原の地の利
  if (afx.terrainAtk && afx.terrainAtk[at]) atk += afx.terrainAtk[at]; // クラス専用
  /* 2) 対兵種＋突撃 */
  if (afx.vsAtk && afx.vsAtk[b.kind]) atk += afx.vsAtk[b.kind];
  if (afx.charge && a.turnStart && dist(a, a.turnStart) >= 60) atk += afx.charge; // 突撃
  /* 3) 相性倍率 */
  if (matchOf(a, b) > 0)
    atk *= 1.3 + 0.15 * unitSkill(a, "match") + (afx.match || 0); // 相性有利＋強化
  /* 4) 防御側（地形防御・対兵種防御込み）／魔導半減 */
  var def = b.def + (commandAura(b) ? COMMAND_DEF : 0) +
    terrainDefFor(b, terrainAt(b.x, b.y)) - (b.chanting ? 4 : 0) +
    (npcEscorted(b) ? ESCORT_DEF : 0);
  if (bfx.vsDef && bfx.vsDef[a.kind]) def += bfx.vsDef[a.kind];
  if (a.kind === "術") def *= 0.5;                    // 魔導は防御を半分無視
  /* 5) 増援補正＋最低保証 */
  if (b.reinf) atk *= 1.15;                           // 増援は狙われ弱い
  return Math.max(6, Math.round(atk - def));
}
var levelUpLog = [];
function gainExp(u, amount) {
  if (!u || u.reinf || u.noExp || amount <= 0 || u.lv >= LV_MAX) return;
  amount = Math.ceil(amount *
    (1 + 0.25 * unitSkill(u, "exp") + (unitFx(u).expPct || 0))); // 経験値アップ＋クラス
  u.exp += amount;
  var levelSounded = false;
  /* 戦後の勝利経験値は勝利BGM（同じ曲のループ）に吸収し、
     ジングルを重ねない。章クリアの ending 中も同様。
     BGMオフ時は従来どおりSEで知らせる。吸収した分は
     sounded=false のまま queue し、編成へ抜けて結果BGMが
     終わった後に表示される場合は ui.js 側で鳴らし直す */
  var absorbLevelJingle = bgmOn &&
    (bgmResultHoldActive() ||
     !!(over && over.win && battleNode && battleNode.final));
  while (u.lv < LV_MAX && u.exp >= expNeed(u.lv)) {
    u.exp -= expNeed(u.lv);
    u.lv++;
    u.max += LV_STEP;                  /* 指揮能力↑: 扱える兵数上限が増える（現在の兵数は変わらないので大きさも変わらない。補充で増やせば大きくなる） */
    addEffect(u.x, u.y - u.r - 16, "Lv" + u.lv + "！", "#ffe066", true);
    if (!levelSounded && !absorbLevelJingle) {
      bgmJingleOrSe("levelUp"); levelSounded = true;
    }
    if (!u.team) {
      levelUpLog.push(unitTitle(u) + " Lv" + u.lv);
      /* rosterLvを先に同期してから大きなウインドウで知らせる */
      if (u.rosterIndex != null && campaign) {
        campaign.rosterLv[u.rosterIndex] = u.lv;
        campaign.rosterExp[u.rosterIndex] = u.exp;
      }
      queueLevelUp(u, levelSounded);
    }
  }
  if (u.rosterIndex != null && campaign) {
    campaign.rosterLv[u.rosterIndex] = u.lv;
    campaign.rosterExp[u.rosterIndex] = u.exp;
  }
  stateVer++;
}
/* ---------- 戦闘演出（ヒットストップ・揺れ・軌跡・跳ねるダメージ数） ----------
   判定・数値は従来どおり即時確定し、見た目だけに緩急をつける。
   ヒットストップは演出時計（fxNow）を短く止める方式で、操作や
   敵ターンの進行は止めない。反撃は約260ms遅れて見せる。
   reduced-motion / __FAST では揺れ・停止・跳ねを出さない。 */
var trails = [], bursts = [], shakeFx = null;
var fxFreeze = null, fxFreezePending = null, fxOffset = 0;
function fxReduced() { return coinReduceMotion || !!window.__FAST; }
function fxNow() {
  var now = performance.now();
  if (fxFreezePending && now >= fxFreezePending.start) {
    fxFreeze = { start: fxFreezePending.start,
                 end: fxFreezePending.start + fxFreezePending.dur,
                 base: fxFreezePending.start - fxOffset };
    fxFreezePending = null;
  }
  if (fxFreeze) {
    if (now < fxFreeze.end) return fxFreeze.base;
    fxOffset += fxFreeze.end - fxFreeze.start;
    fxFreeze = null;
  }
  return now - fxOffset;
}
/* 軌跡が命中する頃（delay後）に演出時計を止める */
function hitStop(ms, delay) {
  if (fxReduced() || ms <= 0) return;
  var now = performance.now();
  if (fxFreezePending || (fxFreeze && now < fxFreeze.end)) return;
  fxFreezePending = { start: now + (delay || 0), dur: ms };
}
function addEffect(x, y, text, color, big, opts) {
  var o = opts || {};
  effects.push({ x: x, y: y, text: text, color: color, big: !!big,
    pop: !!o.pop, ko: !!o.ko, t0: fxNow() + (o.delay || 0) });
}
function spawnBurst(x, y, color, n, delay, ring) {
  if (window.__FAST) return;
  var parts = [];
  for (var i = 0; i < n; i++) {
    var ang = (i / n) * Math.PI * 2 + (i % 3) * 0.37;
    var sp = 46 + (i % 5) * 17;
    parts.push({ dx: Math.cos(ang) * sp, dy: Math.sin(ang) * sp - 26,
                 r: 2 + (i % 3) });
  }
  bursts.push({ x: x, y: y, color: color, parts: parts, ring: !!ring,
                t0: fxNow() + (delay || 0), dur: ring ? 520 : 460 });
  requestAnimationFrame(draw);
}
/* 攻撃の見た目を兵種で変える: 弓=放物線の矢 / 術=魔力の弾と光跡 /
   槍=突きの直線 / 騎・歩・増=斬撃の弧 / 重・巨=衝撃波 */
function spawnCombatFx(a, b, ko, counter) {
  if (window.__FAST) return;
  var delay = counter ? 260 : 0;
  var kind = a.kind;
  var type = kind === "弓" ? "arrow" : kind === "術" ? "magic" :
             kind === "槍" ? "thrust" :
             (kind === "重" || kind === "巨") ? "slam" : "slash";
  trails.push({ type: type, kind: kind, team: a.team,
    x1: a.x, y1: a.y, x2: b.x, y2: b.y, r2: b.r,
    ko: !!ko, counter: !!counter,
    t0: fxNow() + delay, dur: type === "arrow" || type === "magic" ? 300 : 340 });
  if (!fxReduced()) {
    /* 攻撃側の踏み込み・被弾側ののけぞり（描画オフセットのみ） */
    var dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    var lunge = type === "arrow" || type === "magic" ? 3 : ko ? 11 : 8;
    a.fxOff = { t0: fxNow() + delay, dx: dx / d * lunge, dy: dy / d * lunge, dur: 300 };
    if (!ko) b.fxOff = { t0: fxNow() + delay + 70,
      dx: dx / d * (counter ? 4 : 6), dy: dy / d * (counter ? 4 : 6), dur: 300 };
    /* 命中時の停止と揺れ（撃破は強め、反撃は遅れて小さく） */
    if (!counter) hitStop(ko ? 120 : 55, ko ? 110 : 85);
    shakeFx = { t0: fxNow() + delay + (ko && !counter ? 235 : 145),
                dur: ko ? 340 : 220,
                amp: ko ? 4.2 : counter ? 1.8 : 2.6 };
  }
  spawnBurst(b.x, b.y, ko ? "#ffe9a8" : (a.team ? "#ffb3a3" : "#bfe0ff"),
             ko ? 18 : 9, delay + 70, ko || type === "slam");
  requestAnimationFrame(draw);
}
function shakeOffset(now) {
  if (!shakeFx || fxReduced()) return null;
  var t = (now - shakeFx.t0) / shakeFx.dur;
  if (t < 0 || t >= 1) return null;
  var amp = shakeFx.amp * (1 - t) * (1 - t);
  return { x: Math.sin(now * 0.11) * amp, y: Math.cos(now * 0.13) * amp * 0.7 };
}
/* 軌跡と破片の描画。まだ生きている演出があれば true */
function drawCombatFx(now) {
  var active = !!fxFreezePending ||
    !!(fxFreeze && performance.now() < fxFreeze.end);
  if (shakeFx && now - shakeFx.t0 < shakeFx.dur) active = true;
  trails = trails.filter(function (tr) { return now - tr.t0 < tr.dur + 90; });
  trails.forEach(function (tr) {
    var raw = (now - tr.t0) / tr.dur;
    if (raw < 0) { active = true; return; }
    active = true;
    var t = Math.min(1, raw);
    var fade = raw > 1 ? Math.max(0, 1 - (raw - 1) * 3.2) : 1;
    var dx = tr.x2 - tr.x1, dy = tr.y2 - tr.y1;
    var d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
    var px = -uy, py = ux;
    g.save();
    g.lineCap = "round";
    if (tr.type === "arrow" || tr.type === "magic") {
      /* 放物線（弓は高く、術は低くうねる） */
      var lift = tr.type === "arrow" ? Math.min(64, d * 0.34) : Math.min(30, d * 0.16);
      var cx = (tr.x1 + tr.x2) / 2, cy = (tr.y1 + tr.y2) / 2 - lift;
      function qpoint(tt) {
        var mt = 1 - tt;
        return { x: mt * mt * tr.x1 + 2 * mt * tt * cx + tt * tt * tr.x2,
                 y: mt * mt * tr.y1 + 2 * mt * tt * cy + tt * tt * tr.y2 };
      }
      var head = Math.min(1, t * 1.25), tail = Math.max(0, head - 0.42);
      var col = tr.type === "magic" ? (tr.team ? "255,150,90" : "150,190,255")
                                    : "255,240,200";
      for (var pass = 0; pass < 2; pass++) {
        g.beginPath();
        for (var i = 0; i <= 14; i++) {
          var pt = qpoint(tail + (head - tail) * i / 14);
          if (i === 0) g.moveTo(pt.x, pt.y); else g.lineTo(pt.x, pt.y);
        }
        g.strokeStyle = "rgba(" + col + "," + (pass ? 0.95 : 0.35) * fade + ")";
        g.lineWidth = pass ? (tr.type === "magic" ? 3.4 : 2.4) : 7;
        g.stroke();
      }
      var hp = qpoint(head), hp2 = qpoint(Math.max(0, head - 0.05));
      var ha = Math.atan2(hp.y - hp2.y, hp.x - hp2.x);
      if (tr.type === "arrow") {
        g.strokeStyle = "rgba(255,252,240," + fade + ")"; g.lineWidth = 2.6;
        g.beginPath();
        g.moveTo(hp.x, hp.y);
        g.lineTo(hp.x - Math.cos(ha - 0.42) * 13, hp.y - Math.sin(ha - 0.42) * 13);
        g.moveTo(hp.x, hp.y);
        g.lineTo(hp.x - Math.cos(ha + 0.42) * 13, hp.y - Math.sin(ha + 0.42) * 13);
        g.stroke();
      } else {
        var grd = g.createRadialGradient(hp.x, hp.y, 1, hp.x, hp.y, 17);
        grd.addColorStop(0, "rgba(255,255,255," + 0.95 * fade + ")");
        grd.addColorStop(0.45, "rgba(" + col + "," + 0.8 * fade + ")");
        grd.addColorStop(1, "rgba(" + col + ",0)");
        g.fillStyle = grd;
        g.beginPath(); g.arc(hp.x, hp.y, 17, 0, 7); g.fill();
      }
    } else if (tr.type === "thrust") {
      var ext = Math.min(1, t * 1.7);
      var ex = tr.x1 + dx * ext, ey = tr.y1 + dy * ext;
      g.strokeStyle = "rgba(255,248,220," + 0.9 * fade + ")";
      g.lineWidth = 3.4;
      g.beginPath(); g.moveTo(tr.x1 + ux * 14, tr.y1 + uy * 14);
      g.lineTo(ex, ey); g.stroke();
      g.strokeStyle = "rgba(190,220,255," + 0.4 * fade + ")";
      g.lineWidth = 8;
      g.beginPath(); g.moveTo(tr.x1 + ux * 14, tr.y1 + uy * 14);
      g.lineTo(ex, ey); g.stroke();
    } else if (tr.type === "slam") {
      var rt = Math.min(1, Math.max(0, (raw - 0.18) / 0.82));
      var rr = 12 + rt * (tr.r2 + (tr.ko ? 52 : 34));
      g.strokeStyle = "rgba(255,225,170," + 0.85 * (1 - rt) * fade + ")";
      g.lineWidth = 5 - rt * 2.6;
      g.beginPath(); g.arc(tr.x2, tr.y2, rr, 0, 7); g.stroke();
      g.strokeStyle = "rgba(120,90,50," + 0.5 * (1 - rt) * fade + ")";
      g.lineWidth = 2.4;
      for (var ci = 0; ci < 7; ci++) {
        var ca = ci / 7 * Math.PI * 2 + 0.4;
        g.beginPath();
        g.moveTo(tr.x2 + Math.cos(ca) * tr.r2 * 0.5, tr.y2 + Math.sin(ca) * tr.r2 * 0.5);
        g.lineTo(tr.x2 + Math.cos(ca) * rr * 1.06, tr.y2 + Math.sin(ca) * rr * 1.06);
        g.stroke();
      }
    } else {
      /* 斬撃: 被弾側を横切る三日月。騎は太く長く */
      var sweep = Math.min(1, t * 1.55);
      var baseAng = Math.atan2(uy, ux) + Math.PI / 2;
      var span = tr.kind === "騎" ? 2.15 : 1.75;
      var a0 = baseAng - span / 2, a1 = a0 + span * sweep;
      var rad = tr.r2 + (tr.kind === "騎" ? 22 : 15);
      for (var sp2 = 0; sp2 < 2; sp2++) {
        g.beginPath();
        g.arc(tr.x2, tr.y2, rad - sp2 * 7, a0, a1);
        g.strokeStyle = sp2 ? "rgba(255,255,255," + 0.95 * fade + ")"
                            : "rgba(190,225,255," + 0.42 * fade + ")";
        g.lineWidth = sp2 ? 3.2 : (tr.kind === "騎" ? 13 : 10);
        g.stroke();
      }
      /* 攻撃側から被弾側への残像線 */
      g.strokeStyle = "rgba(255,244,210," + 0.35 * fade + ")";
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(tr.x1 + ux * 18, tr.y1 + uy * 18);
      g.lineTo(tr.x1 + dx * sweep, tr.y1 + dy * sweep);
      g.stroke();
    }
    g.restore();
  });
  bursts = bursts.filter(function (bu) { return now - bu.t0 < bu.dur; });
  bursts.forEach(function (bu) {
    var raw = (now - bu.t0) / bu.dur;
    if (raw < 0) { active = true; return; }
    active = true;
    var t = Math.min(1, raw);
    g.save();
    if (bu.ring) {
      g.strokeStyle = bu.color;
      g.globalAlpha = 0.75 * (1 - t);
      g.lineWidth = 4 - t * 2.4;
      g.beginPath(); g.arc(bu.x, bu.y, 14 + t * 58, 0, 7); g.stroke();
    }
    g.fillStyle = bu.color;
    bu.parts.forEach(function (pt) {
      var x = bu.x + pt.dx * t, y = bu.y + pt.dy * t + 62 * t * t;
      g.globalAlpha = (1 - t) * 0.95;
      g.beginPath(); g.arc(x, y, pt.r * (1 - t * 0.5), 0, 7); g.fill();
    });
    g.restore();
  });
  return active;
}
function applyHit(a, b, scale) {
  var dmg = Math.max(4, Math.round(damageOf(a, b) * (scale || 1)));
  var counter = !!(scale && scale < 1);
  var delay = counter ? 260 : 0;
  b.hp -= dmg; b.flash = fxNow() + delay;
  if (b.neutral && gim && gim.ch3) gim.provoked = true;
  if (b.chanting && a.team !== b.team &&
      typeof ch3ChantDamage === "function") ch3ChantDamage(b, dmg);
  var ls = unitFx(a).lifesteal;
  if (ls && a.hp > 0 && units.indexOf(a) >= 0) {
    var healed = Math.min(a.max - a.hp, Math.ceil(dmg * ls));
    if (healed > 0) {
      a.hp += healed;
      addEffect(a.x, a.y - a.r - 8, "+" + healed, "#8be28b");
    }
  }
  addEffect(b.x, b.y - b.r - 8, "-" + dmg, b.team ? "#ffd166" : "#ff8a7a",
            false, { pop: true, ko: b.hp <= 0, delay: delay });
  spawnCombatFx(a, b, b.hp <= 0, counter);
  gainExp(a, Math.ceil(dmg / 8) + (b.hp <= 0 ? 5 : 0));   /* 与ダメージ＋撃破ボーナスが経験値 */
  if (b.hp <= 0) {
    addEffect(b.x, b.y - 6, "撃破", "#ffffff", true,
              { pop: true, ko: true, delay: delay });
    units = units.filter(function (u) { return u !== b; });
    if (sel === b) { sel = null; reach = null; }
    if (intentEnemy === b) intentEnemy = null;
  }
  stateVer++;
  return dmg;
}
function gimClavisWithdraw() {
  var d = units.filter(function (u) { return u.clavis; })[0];
  if (d && d.hp > 0 && d.hp <= d.max * 0.3) {
    units = units.filter(function (u) { return u !== d; });
    if (intentEnemy === d) intentEnemy = null;
    addEffect(d.x, d.y - d.r - 10, "撤退", "#ffd166", true, { pop:true });
    say("クラヴィス将軍は兵を引いた。", true);
    stateVer++;
  }
}
function doAttack(a, b) {
  applyHit(a, b, 1);
  gimClavisWithdraw();
  se("hit", { kind: a.kind, advantage: matchOf(a, b) > 0, ko: b.hp <= 0 });
  if (b.hp > 0 && units.indexOf(b) >= 0 && inAttackRange(b, a)) {
    applyHit(b, a, 0.6);   // 反撃（6割）
    if (window.__FAST) se("hit", { counter: true });
    else setTimeout(function () { se("hit", { counter: true }); }, 240);
  }
  gimClavisWithdraw();
  checkCaptures();
  checkEnd();
}

/* ---------- 拠点制圧 ---------- */
function checkCaptures() {
  var captured = [];
  units.slice().forEach(function (u) {
    if (u.reinf || u.npc || over) return;
    var b = baseAt(u.x, u.y);
    if (!b || b.owner === u.team) return;
    var contested = units.some(function (o) {
      return !o.reinf && !o.npc && o.team !== u.team && baseAt(o.x, o.y) === b;
    });
    if (contested) return;
    var wasNeutral = b.owner === 2;
    var prevOwner = b.owner;
    b.owner = u.team;
    captured.push(b);
    var legitActual = 0;
    if (!u.team && !battleCapturedBases[b.id]) {
      /* 街・城の開放でLEGITIMACY上昇（各拠点1回/戦闘） */
      battleCapturedBases[b.id] = true;
      legitStats().baseCaptures++;
      legitActual = changeLegitimacy(b.kind === "castle" ? 2 : 1, "開放");
    }
    gainExp(u, 5);
    addEffect(b.cx, b.cy - 46, "制圧！", u.team ? "#ffb3a3" : "#9fd0ff",
              true, { pop: true });
    spawnBurst(b.cx, b.cy, u.team ? "#ffb3a3" : "#9fd0ff", 16, 0, true);
    se(u.team ? "loseBase" : "capture");   /* 敵の制圧は陥落の音 */
    /* 事件のカットイン: 自軍制圧／自軍拠点の陥落／敵の制圧 */
    if (!u.team) {
      showCutin({ team: 0, kicker: b.kind === "castle" ? "城を制圧" : "拠点制圧",
        title: b.name,
        sub: "物資+" + b.food + "/ターン・予備+" + b.men + "/ターン" +
          (legitActual ? "　LEGITIMACY " + (legitActual > 0 ? "+" : "") + legitActual : "") });
    } else if (prevOwner === 0) {
      showCutin({ team: 1, kicker: "拠点陥落", title: b.name,
        sub: enemyNation() + "軍の手に落ちた。取り返せ。" });
    } else {
      showCutin({ team: 1, kicker: "敵が制圧", title: b.name,
        sub: enemyNation() + "軍が拠点を押さえた。" });
    }
    stateVer++;
    if (b.kind === "castle") {
      say(b.name + "を" + (u.team ? enemyNation() + "軍が" : "マリティア軍が") + "制圧した！" +
          (legitActual ? " " + legitNote(legitActual, "城の開放") : ""), true);
    } else {
      say(b.name + "を" + (u.team ? enemyNation() + "軍が" : "") + "制圧" +
          (wasNeutral ? "" : "（奪取）") + "！ 物資+" + b.food +
          "/ターン、増援の出撃地点になった。" +
          (legitActual ? " " + legitNote(legitActual, "街の開放") : ""), true);
    }
  });
  if (captured.length) { syncUI(); }
  return captured;
}

/* ---------- 補充（増援部隊） ---------- */
function pendingReinfFor(u) {
  return units.some(function (o) { return o.reinf && o.targetId === u.id; });
}
function canReinforce(u) {
  if (!campaign || !campaign.unlocked.reinforce) return false;
  var s = supplyOf(u.team);
  return !u.reinf && u.hp < u.max && s.men > 0 && !pendingReinfFor(u) &&
         ownedBases(u.team).length > 0;
}
function callReinforcement(u) {
  var s = supplyOf(u.team);
  var amount = Math.min(REINF_MAX, u.max - u.hp, s.men);
  if (amount <= 0) return null;
  /* 最寄りの自軍拠点（城／街）から出撃 */
  var bases = ownedBases(u.team).slice().sort(function (a, b) {
    return Math.hypot(a.cx - u.x, a.cy - u.y) - Math.hypot(b.cx - u.x, b.cy - u.y);
  });
  if (!bases.length) return null;
  var base = bases[0];
  s.men -= amount;
  var spot = null;
  for (var ring = 0; ring < 8 && !spot; ring++) {
    for (var a = 0; a < 12; a++) {
      var p = { x: base.cx + Math.cos(a / 12 * Math.PI * 2) * ring * 38,
                y: base.cy + Math.sin(a / 12 * Math.PI * 2) * ring * 38 };
      if (p.x < 34 || p.x > W - 34 || p.y < 34 || p.y > H - 34) continue;
      if (!clear[cellOf(p.x, p.y)]) continue;
      if (ring < 4 && baseAt(p.x, p.y) !== base) continue;  // まず拠点内から
      if (freeSpot(p, null)) { spot = p; break; }
    }
  }
  if (!spot) spot = { x: base.cx, y: base.cy };
  var r = mkUnit(u.team, "増", "", spot.x, spot.y);
  r.hp = amount; r.max = amount; r.targetId = u.id; r.done = true;
  /* 補給連携: 補給部隊が速く、遠くからでも合流できる */
  r.mv = REINF_MV + 24 * unitSkill(u, "supply");
  r.mergeBonus = 8 * unitSkill(u, "supply");
  r.fromBase = base.name;
  units.push(r);
  if (!u.team) {
    /* 開放した拠点からの補充要請でLEGITIMACY-1 */
    legitStats().reinforcements++;
    r.legitActual = changeLegitimacy(-1, "補充要請");
  }
  addEffect(spot.x, spot.y - 42, "増援 " + amount, u.team ? "#ffb3a3" : "#9fd0ff",
            false, { pop: true });
  spawnBurst(spot.x, spot.y, u.team ? "#ffb3a3" : "#9fd0ff", 10, 0, true);
  se("reinforce");
  showCutin({ mini: true, team: u.team,
    kicker: u.team ? "敵増援" : "増援到着",
    title: base.name + "から増援出撃",
    sub: (u.team ? enemyNation() : "マリティア") + "増援隊 兵" + amount +
      "　合流先: " + unitTitle(u) });
  stateVer++;
  return r;
}
function reinfTarget(r) {
  var t = units.filter(function (u) { return u.id === r.targetId; })[0];
  if (t) return t;
  var allies = units.filter(function (u) {
    return u.team === r.team && !u.reinf && !u.npc;
  });
  allies.sort(function (a, b) { return dist(r, a) - dist(r, b); });
  if (allies[0]) { r.targetId = allies[0].id; return allies[0]; }
  return null;
}
function tryMerge(r) {
  var t = reinfTarget(r);
  if (!t) return false;
  if (dist(r, t) <= t.r + r.r + 6 + (r.mergeBonus || 0)) {
    var heal = Math.min(r.hp, t.max - t.hp);
    t.hp += heal;
    addEffect(t.x, t.y - t.r - 10, "+" + heal, "#8be28b", false, { pop: true });
    spawnBurst(t.x, t.y, "#8be28b", 10, 0, true);
    se("confirm");   /* 増援が合流した */
    units = units.filter(function (u) { return u !== r; });
    stateVer++;
    return true;
  }
  return false;
}
function checkMerges() {
  units.filter(function (u) { return u.reinf; }).forEach(function (r) {
    if (units.indexOf(r) >= 0) tryMerge(r);
  });
}
function moveReinforcements(team) {
  var list = units.filter(function (u) { return u.reinf && u.team === team; });
  var chain = Promise.resolve();
  list.forEach(function (r) {
    chain = chain.then(function () {
      if (units.indexOf(r) < 0 || over) return;
      if (tryMerge(r)) { draw(); return; }
      var t = reinfTarget(r);
      if (!t) { units = units.filter(function (u) { return u !== r; }); return; }
      var to = distFieldToPoint(t.x, t.y);
      var can = field([cellOf(r.x, r.y)], r.mv, r, true);
      var best = cellOf(r.x, r.y), bs = 1e18;
      for (var k = 0; k < GW * GH; k++) {
        if (can[k] > r.mv) continue;
        var p = cellPos(k);
        if (dist(p, t) > t.r + r.r + 6 + (r.mergeBonus || 0) && !freeSpot(p, r)) continue;
        var s = to[k] < 1e9 ? to[k] : 1e7 + dist(p, t);
        if (s < bs) { bs = s; best = k; }
      }
      return animateMove(r, cellPos(best), true).then(function () {
        tryMerge(r); draw();
      });
    });
  });
  return chain;
}

/* ---------- 勝敗判定 ---------- */
function checkEnd() {
  if (over) return over;
  if (battleNode && battleNode.chapter === 3 &&
      typeof ch3CheckEnd === "function") {
    over = ch3CheckEnd();
    if (over) {
      enemyTurnActive = false;
      bgmStartResult(over.win, !!(over.win && battleNode.final));
      sel = null; reach = null; intentEnemy = null;
      say((over.win ? "勝利！" : "敗北…") + over.text, true);
      showBattleResult();
      syncUI(); draw();
    }
    return over;
  }
  var allies = units.filter(function (u) {
    return !u.team && !u.reinf && !u.npc;
  });
  var foes = units.filter(function (u) { return u.team && !u.reinf; });
  var node = battleNode;
  if (baseById(allyHomeId).owner === 1)
    over = { win: false, reason: "homeFall", text: baseById(allyHomeId).name + "が陥落しました。" };
  else if (gim && gim.evacNeed && gim.escaped >= gim.evacNeed)
    over = { win: true, reason: "evacuate",
      text: "友軍を" + gim.escaped + "隊、無事に逃がしました。" };
  else if (gim && gim.evacNeed &&
      gim.escaped + units.filter(function (u) { return u.npc; }).length <
        gim.evacNeed)
    over = { win: false, reason: "evacFail",
      text: "友軍を逃がしきれませんでした。" };
  else if (node && node.winType === "reach" &&
      allies.some(function (u) { return gimGoalContains(u); }))
    over = { win: true, reason: "reach",
      text: baseById(enemyHomeId).name + "に到達しました。" };
  else if (baseById(enemyHomeId).owner === 0 &&
      !(node && node.winType === "evacuate"))
    over = { win: true, reason: node && node.winType === "reach" ?
        "reach" : "capture",
      text: baseById(enemyHomeId).name + "を制圧しました。" };
  else if (!foes.length)
    over = { win: true, reason: "annihilate",
      text: enemyNation() + "軍を全滅させました。" };
  else if (!allies.length)
    over = { win: false, reason: "allyAnnihilate", text: "マリティア軍が全滅しました。" };
  else if (supply.ally.food <= 0)
    over = { win: false, reason: "allySupply", text: "物資が尽き、マリティア軍は撤退しました。" };
  else if (supply.enemy.food <= 0)
    over = { win: true, reason: "enemySupply",
      text: enemyNation() + "の物資が尽き、" + enemyNation() + "軍は撤退しました。" };
  if (over) {
    enemyTurnActive = false;
    /* 戦闘曲を下げて勝利／敗北曲へ。章クリア戦だけ ending 維持 */
    bgmStartResult(over.win,
      !!(over.win && battleNode && battleNode.final));
    sel = null; reach = null; intentEnemy = null;
    say((over.win ? "勝利！" : "敗北…") + over.text, true);
    showBattleResult();   /* 額縁・チップ・3段階演出（着地音含む。ui.js） */
    syncUI(); draw();
  }
  return over;
}

/* ---------- AI（敵軍・意図表示で共通） ----------
   優先順位:
   1. 瀕死（兵力40%以下）の補充要請（迎撃担当からは外れ、別の隊が代わる）
   2. 本拠地防衛の迎撃（担当隊のみ。下記 homeDefenseFor）
   3. 拠点制圧
   4. 攻撃対象の選択（本拠地への脅威＞増援＞撃破可能＞相性込みダメージ＞低兵力）
   5. 担当正面の目標拠点へ進軍
   担当外の隊は本拠地へ戻らない。ただし脅威が射程内なら攻撃対象として
   優先する（その場での迎撃）。 */
function objectiveBase(e) {
  if (e.objective != null && baseById(e.objective).owner !== e.team)
    return baseById(e.objective);
  var here = cellOf(e.x, e.y), best = null, bd = 1e18;
  BASES.forEach(function (b) {
    if (b.owner === e.team) return;
    var d = TO_BASE[b.id][here] * (b.kind === "castle" ? 0.92 : 1);
    if (d < bd) { bd = d; best = b; }
  });
  return best;
}
/* 本拠地への脅威一覧。距離は本拠地までの経路コスト（TO_BASE。街道は
   速い分だけ小さく出る）で測る。中央の宿場付近（コスト約195）では
   まだ反応せず、北の街・本拠地手前まで迫った部隊だけを脅威とみなす。
   このターン本拠地へ大きく近づいた部隊は少し遠くても脅威に数え、
   逆に本拠地から離れている部隊は差し迫っていない限り数えない。 */
function homeThreatList(e, foes) {
  var homeId = e.team ? enemyHomeId : allyHomeId;
  var home = baseById(homeId);
  if (!home || home.owner !== e.team || !TO_BASE[homeId]) return [];
  var list = [];
  foes.forEach(function (m) {
    /* 友軍NPC（避難列など）は拠点を制圧しない。到達目標が敵本拠地と
       同じ矩形の戦場（第三章②など）で列を「本拠地への脅威」として
       迎撃担当2隊＋最優先標的にすると、護衛の有無にかかわらず
       列へ集中攻撃が集まってしまうため脅威から外す */
    if (m.reinf || m.npc || m.hp <= 0) return;
    var dHome = TO_BASE[homeId][cellOf(m.x, m.y)];
    if (!isFinite(dHome) || dHome > 1e8)
      dHome = Math.hypot(m.x - home.cx, m.y - home.cy);
    var approach = 0;
    if (m.turnStart) {
      var prev = TO_BASE[homeId][cellOf(m.turnStart.x, m.turnStart.y)];
      if (isFinite(prev) && prev < 1e8) approach = prev - dHome;
    }
    /* 次の移動で本拠地に入りうる距離（騎馬は遠くからでも差し迫る） */
    var imminent = dHome <= Math.max(105, m.mv * 1.12);
    if (dHome > 175 + (approach > 40 ? 15 : 0)) return;
    if (!imminent && approach < -30) return;   /* 退いている部隊は追わない */
    var severity = Math.max(0, Math.min(1, (210 - dHome) / 140));
    if (approach > 40) severity = Math.min(1, severity + 0.15);
    /* 迎撃点: 脅威から本拠地中心へ78px進んだ位置。ここに立てば
       ZOC（半径約52）が進路を塞ぎ、近接射程（約78）でも届く */
    var dx = home.cx - m.x, dy = home.cy - m.y;
    var dl = Math.hypot(dx, dy) || 1;
    var ahead = dHome <= 1 ? 0 : 78;
    var intercept = {
      x: Math.max(40, Math.min(W - 40, m.x + dx / dl * ahead)),
      y: Math.max(36, Math.min(H - 36, m.y + dy / dl * ahead))
    };
    list.push({ unit: m, distHome: dHome, approach: approach,
                severity: severity, imminent: imminent, intercept: intercept });
  });
  list.sort(function (a, b) {
    return (b.severity - a.severity) || (a.distHome - b.distHome);
  });
  return list;
}
/* 迎撃担当の割り当て。全軍が本拠地へ戻らないよう担当は最大2隊まで:
   脅威1隊が差し迫っているときだけ2隊、脅威が複数なら各1隊ずつ。
   城守備隊（guardBase）は城内で迎えるので担当には数えない。
   担当は迎撃点への近さ・移動力・相性で選ぶ。この敵ターンで既に
   迎撃に動いた隊（defendTurn）は担当のまま数え、3隊目を出さない。 */
function homeDefenseFor(e, foes) {
  foes = foes || units.filter(function (u) { return u.team !== e.team; });
  var threats = homeThreatList(e, foes);
  if (!threats.length) return null;
  var homeId = e.team ? enemyHomeId : allyHomeId;
  var eligible = units.filter(function (u) {
    return u.team === e.team && !u.reinf && u.hp > 0 && u.guardBase == null &&
      /* この敵ターンで行動済みの隊は担当枠を奪わない（迎撃済みの隊は
         担当として数え続ける） */
      (u.actedTurn !== turn || u.defendTurn === turn) &&
      !(canReinforce(u) && u.hp <= u.max * 0.40);
  });
  var assigned = {};   /* unitId -> threat */
  function assign(threat) {
    var cands = eligible.filter(function (u) {
      return !assigned[u.id] &&
        (u.defendTurn === turn || dist(u, threat.intercept) <= 420);
    });
    cands.sort(function (a, b) {
      function key(u) {
        return dist(u, threat.intercept) - u.mv * 0.25 -
          matchOf(u, threat.unit) * 25 -
          (u.defendTurn === turn ? 10000 : 0);
      }
      return key(a) - key(b);
    });
    if (cands.length) assigned[cands[0].id] = threat;
  }
  threats.slice(0, 2).forEach(assign);
  if (threats.length === 1 && threats[0].imminent &&
      Object.keys(assigned).length < 2) assign(threats[0]);
  var mine = assigned[e.id];
  if (!mine) return null;
  return { home: baseById(homeId), threat: mine, threats: threats };
}
function aiPlan(e) {
  /* 戻り値: {dest, target, reinforce, objective, guarding, defending, threat} */
  var foes = units.filter(function (u) { return u.team !== e.team; });
  var threats = homeThreatList(e, foes);
  var threatById = {};
  threats.forEach(function (t) { threatById[t.unit.id] = t; });
  var defense = homeDefenseFor(e, foes);
  function pickTarget(p) {
    var inRange = foes.filter(function (m) { return inAttackRangeFrom(e, p, m); });
    inRange.sort(function (a, b) {
      function score(m) {
        /* 低兵力優先は兵220で頭打ちにする。頭打ちなしだと大兵数の
           護衛隊（兵600前後）が常に後回しになり、兵80前後の列だけが
           集中攻撃を受ける。護衛中の列はさらに後回しにして、
           まず護衛隊と戦わせる（護衛なしの列は従来どおり狙う） */
        var s = (m.reinf ? 4000 : 0) +
          (damageOf(e, m) >= m.hp ? 2400 : 0) +
          damageOf(e, m) * 6 - Math.min(m.hp, 220) * 10;
        if (m.npc) s += npcEscorted(m) ? -1600 : 900;
        if (threatById[m.id]) s += 5200;        // 本拠地への脅威を最優先
        if (defense && m === defense.threat.unit) s += 4000;
        return s;
      }
      return score(b) - score(a);
    });
    return inRange[0] || null;
  }
  if (canReinforce(e) && e.hp <= e.max * 0.40) {
    return { dest: { x: e.x, y: e.y }, target: null, reinforce: true,
             objective: objectiveBase(e), guarding: false,
             defending: false, threat: null };
  }
  /* 城の守備隊：城内から出ずに迎撃する（城を空けない）。
     本拠地への脅威が射程に入る位置を最優先する */
  if (e.guardBase != null) {
    var gb = baseById(e.guardBase);
    var near = foes.some(function (m) {
      return !m.reinf && Math.hypot(m.x - gb.cx, m.y - gb.cy) < 240;
    });
    var gThreat = threats.length ? threats[0].unit : null;
    if (!near) {
      return { dest: { x: e.x, y: e.y }, target: pickTarget(e), reinforce: false,
               objective: gb, guarding: true,
               defending: !!gThreat, threat: gThreat };
    }
    var gCan = field([cellOf(e.x, e.y)], e.mv, e, true);
    var gBest = { x: e.x, y: e.y }, gBs = -1e18;
    for (var gk = 0; gk < GW * GH; gk++) {
      if (gCan[gk] > e.mv || cellBase[gk] !== gb.id) continue;
      var gp = cellPos(gk);
      if (!freeSpot(gp, e)) continue;
      var gt = pickTarget(gp);
      var gs = terrainDefFor(e, grid[gk]) * 10 -
               Math.hypot(gp.x - gb.cx, gp.y - gb.cy) * 0.4;
      if (gt) gs += 2000 + damageOf(e, gt) * 20 +
        (damageOf(e, gt) >= gt.hp ? 1400 : 0) +
        (threatById[gt.id] ? 1800 : 0);
      if (gs > gBs) { gBs = gs; gBest = gp; }
    }
    return { dest: gBest, target: pickTarget(gBest), reinforce: false,
             objective: gb, guarding: true,
             defending: !!gThreat, threat: gThreat };
  }
  /* 舟を使われたら守備隊は舟着き場へ戻る */
  if (gim && gim.ferry && gim.ferryGuard === e &&
      gim.ferryUsedTurn >= 0 && turn - gim.ferryUsedTurn <= 1) {
    var dock = { x:gim.ferry.northTo[0], y:gim.ferry.northTo[1] * YS };
    var fCan = field([cellOf(e.x, e.y)], e.mv, e, true);
    var fBest = { x:e.x, y:e.y }, fBs = 1e18;
    for (var fk = 0; fk < GW * GH; fk++) {
      if (fCan[fk] > e.mv) continue;
      var fp = cellPos(fk);
      if (!freeSpot(fp, e)) continue;
      var fd = dist(fp, dock);
      if (fd < fBs) { fBs = fd; fBest = fp; }
    }
    return { dest:fBest, target:null, reinforce:false, objective:null,
             ferryReturn:true };
  }
  var obj = objectiveBase(e);
  var dmg = {};
  foes.forEach(function (m) { dmg[m.id] = damageOf(e, m); });
  var foeReinf = foes.filter(function (m) { return m.reinf; });
  /* 迎撃担当: 脅威と本拠地の間（迎撃点）へ回り、ZOCで進路を塞ぐ。
     脅威への攻撃が最優先で、他の拠点制圧・増援狙いでは逸れない */
  var dThreat = defense ? defense.threat : null;
  var dHome = defense ? defense.home : null;
  var blockUx = 0, blockUy = 0;
  if (dThreat) {
    var bdx = dHome.cx - dThreat.unit.x, bdy = dHome.cy - dThreat.unit.y;
    var bdl = Math.hypot(bdx, bdy) || 1;
    blockUx = bdx / bdl; blockUy = bdy / bdl;
  }
  function targetScore(m) {
    var s = 850 + dmg[m.id] * 20;               // 攻撃できる位置（相性込み）
    /* 退避する友軍を狙う。ただし護衛隊が付いている列は後回しにし、
       護衛隊との交戦を優先する（列だけ進めれば従来どおり狙う） */
    if (m.npc) s += npcEscorted(m) ? -500 : 900;
    if (e.giant && m.name === "ガレス") s += 700;   // 巨人対巨人
    if (m.name === "ガレス" && e.kind === "重") s -= 350;
    if (m.reinf) s += defense ? 250 : 850;      // 増援を狙う
    if (dmg[m.id] >= m.hp) s += defense && m !== dThreat.unit ? 700 : 1400;
    if (defense && m === dThreat.unit)
      s += 1700 + dThreat.severity * 1300;      // 迎撃対象への攻撃
    else if (threatById[m.id])
      s += 350 + threatById[m.id].severity * 350;  // 担当外でも射程内なら迎撃
    return s;
  }
  var can = field([cellOf(e.x, e.y)], e.mv, e, true);
  var best = cellOf(e.x, e.y), bs = -1e18;
  for (var k = 0; k < GW * GH; k++) {
    if (can[k] > e.mv) continue;
    var p = cellPos(k);
    if (!freeSpot(p, e)) continue;
    var s;
    if (defense) {
      s = -dist(p, dThreat.intercept) * 3.0;    // 迎撃点へ回る
      /* 進路封鎖: 脅威の前方（本拠地側）で進路上に立つほど高い。
         脅威の後ろから攻撃する位置より、塞ぐ位置を優先する */
      var relX = p.x - dThreat.unit.x, relY = p.y - dThreat.unit.y;
      var along = relX * blockUx + relY * blockUy;
      var perp = Math.abs(relX * blockUy - relY * blockUx);
      var zr = zocR(e);
      if (along > 30 && along < 150 && perp < zr + 18)
        s += (1 - perp / (zr + 18)) * 1400;
      if (TO_BASE[dHome.id][k] < dThreat.distHome) s += 250;  // 脅威より本拠地側
    } else {
      s = obj ? -TO_BASE[obj.id][k] * 1.12 : 0; // 目標拠点へ進む
    }
    if (cellBase[k] >= 0 && BASES[cellBase[k]].owner !== e.team) {
      if (defense) {
        /* 迎撃中は制圧で逸れない（相手本陣の制圧＝勝利だけは別） */
        s += cellBase[k] === (e.team ? allyHomeId : enemyHomeId) ? 6000 : 300;
      } else {
        s += cellBase[k] === (obj && obj.id) ? 6000 : 4200;   // 拠点制圧
      }
      var contested = foes.some(function (m) {
        return !m.reinf && baseAt(m.x, m.y) === BASES[cellBase[k]];
      });
      if (contested) s -= 5000;                             // 守備隊がいる間は制圧不可
    }
    s += terrainDefFor(e, grid[k]) * 16;                   // 地形防御（地の利込み）
    var targets = foes.filter(function (m) { return inAttackRangeFrom(e, p, m); });
    if (targets.length) {
      var bestTargetScore = -1e18;
      targets.forEach(function (m) {
        bestTargetScore = Math.max(bestTargetScore, targetScore(m));
      });
      s += bestTargetScore;
      s -= targets.length * 70;                             // 囲まれすぎを避ける
    }
    if (!defense) {
      for (var i = 0; i < foeReinf.length; i++) {
        var d = dist(p, foeReinf[i]);
        if (d < 180) s -= d * 0.8;                          // 近くの増援を潰しに寄る
      }
    }
    if (s > bs) { bs = s; best = k; }
  }
  var dest = cellPos(best);
  return { dest: dest, target: pickTarget(dest), reinforce: false,
           objective: defense ? dHome : obj, guarding: false,
           defending: !!defense, threat: dThreat ? dThreat.unit : null };
}

function animateMove(u, dest, follow) {
  return new Promise(function (resolve) {
    var from = { x: u.x, y: u.y };
    var d = dist(from, dest);
    if (d < 4 || window.__FAST) {
      u.x = dest.x; u.y = dest.y; stateVer++;
      if (follow) centerCamOn(u);
      draw(); resolve(); return;
    }
    var dur = Math.min(650, 180 + d * 2.4), t0 = performance.now();
    se(moveSeName(u));
    (function step(now) {
      var t = Math.min(1, (now - t0) / dur);
      u.x = from.x + (dest.x - from.x) * t;
      u.y = from.y + (dest.y - from.y) * t;
      if (follow) centerCamOn(u);
      draw();
      if (t < 1) requestAnimationFrame(step);
      else { stateVer++; resolve(); }
    })(t0);
  });
}
function wait(ms) {
  return new Promise(function (r) { setTimeout(r, window.__FAST ? 0 : ms); });
}

function enemyPhase() {
  busy = true; sel = null; reach = null; intentEnemy = null;
  enemyTurnActive = true;
  units.forEach(function (u) { if (u.team) u.turnStart = { x: u.x, y: u.y }; });
  syncUI(); draw();
  var homeDefending = units.some(function (u) {
    return u.team && !u.reinf && u.guardBase == null && !!homeDefenseFor(u);
  });
  say(homeDefending ?
    "敵ターン：" + enemyNation() + "軍が本拠地防衛に動きます。" :
    "敵ターン：" + enemyNation() + "軍が攻めてきます。");
  se("turnEnemy");
  gimEnemyPhaseStart();
  if (over) { enemyTurnActive = false; busy = false; syncUI(); draw(); return; }
  applySupply(1);
  if (checkEnd()) { busy = false; syncUI(); return Promise.resolve(); }
  if (!(battleNode && battleNode.boss)) bgmSetScene("enemy");
  var foes = units.filter(function (u) { return u.team && !u.reinf; });
  var chain = Promise.resolve();
  foes.forEach(function (e) {
    chain = chain.then(function () {
      if (over || units.indexOf(e) < 0) return;
      if (typeof ch3EnemyAct === "function" && ch3EnemyAct(e)) {
        draw();
        return wait(380);
      }
      var plan = aiPlan(e);
      e.actedTurn = turn;
      if (plan.defending) e.defendTurn = turn;   /* 迎撃担当は最大2隊まで */
      if (plan.reinforce) {
        var r = callReinforcement(e);
        if (r) say(unitTitle(e) + "が補充を要請。" + r.fromBase + "から増援が出撃！");
        draw();
        return wait(420);
      }
      return animateMove(e, plan.dest, true).then(function () {
        checkMerges();
        checkCaptures();
        if (checkEnd()) return;
        if (plan.target && units.indexOf(plan.target) >= 0 &&
            inAttackRange(e, plan.target)) {
          doAttack(e, plan.target);
          if (typeof ch3AfterEnemyAct === "function") ch3AfterEnemyAct(e);
          draw();
          return wait(380);
        }
        if (typeof ch3AfterEnemyAct === "function") ch3AfterEnemyAct(e);
        draw();
      });
    });
  });
  return chain.then(function () {
    if (over) { enemyTurnActive = false; busy = false; syncUI(); draw(); return; }
    return moveReinforcements(1);
  }).then(function () {
    if (over) { enemyTurnActive = false; busy = false; syncUI(); draw(); return; }
    turn++;
    units.forEach(function (u) {
      u.done = !!u.npc; u.moved = false; u.prevPos = null;
      u.turnStart = { x: u.x, y: u.y };
    });
    applySupply(0);
    gimPlayerTurnStart();   /* 火計・水門・潮の確定 */
    busy = false;
    enemyTurnActive = false;
    if (!checkEnd()) {
      bgmSetScene(battleNode && battleNode.boss ? "boss" : "field");
      se("turnAlly");
      var c = computeSupply(0), tl = turnsLeft(0);
      if (tl <= 3) setTimeout(function () { se("supplyLow"); }, 500);
      say("ターン " + turn + "：物資" + supply.ally.food + "（収支" +
          (c.net >= 0 ? "+" : "") + c.net + "/T" +
          (tl === Infinity ? "" : "・約" + tl + "T分") + "）／拠点 マリティア" +
          ownedBases(0).length + "・" + enemyNation() + ownedBases(1).length +
          "。拠点を守り、北の" + baseById(enemyHomeId).short + "を目指せ。");
    }
    syncUI(); draw();
  });
}

function endPlayerPhase() {
  if (busy || over) return;
  sel = null; reach = null; intentEnemy = null;
  busy = true; syncUI(); draw();
  moveReinforcements(0).then(function () {
    return gimMoveNpcs();   /* 友軍NPCが退避してから敵フェイズ */
  }).then(function () {
    return typeof ch3EventGate === "function" ?
      ch3EventGate() : Promise.resolve();
  }).then(function () {
    busy = false;
    if (!checkEnd()) enemyPhase();
    else { syncUI(); draw(); }
  });
}
function finishUnit(u) {
  if (u.npc) return;
  u.done = true;
  if (sel === u) { sel = null; reach = null; }
  stateVer++;
  if (!checkEnd() && units.every(function (o) { return o.team || o.reinf || o.done; })) {
    say("全部隊行動終了。敵ターンへ。");
    endPlayerPhase();
  } else { syncUI(); draw(); }
}
