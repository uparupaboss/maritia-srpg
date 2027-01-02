/* ============================================================
   ui.js — 画面UI: 案内／あらすじ／ヘルプ／カットイン、編成／スキル／クラス画面、操作バー・入力
   読み込み順は index.html の <script> 順（audio → state →
   render → logic → ui → debug → main）。全ファイルで
   グローバルを共有する classic script。
   ============================================================ */
"use strict";
/* ---------- タップ送り（あらすじ・案内・レベルアップ・加入） ----------
   click ではなく pointerdown で進める。iPhoneではスクロール可能な
   カード上のタップや指の微動で click が発火しないことがあり、
   あらすじ画面で進めなくなるため。pointerdown で閉じた直後に
   同じタップの click が下の画面（案内・ボタン等）へ貫通しないよう、
   直後の click 1回だけを抑止する。 */
var tapAdvanceSuppressClickUntil = 0;
function armTapAdvanceGuard() {
  tapAdvanceSuppressClickUntil = performance.now() + 450;
}
function isTapAdvanceEvent(ev) {
  return ev.button == null || ev.button === 0;
}
document.addEventListener("click", function (ev) {
  if (performance.now() < tapAdvanceSuppressClickUntil) {
    tapAdvanceSuppressClickUntil = 0;
    ev.preventDefault();
    ev.stopPropagation();
  }
}, true);
/* ---------- 案内（既読はセッション内で省略） ---------- */
var seenGuides = {}, currentGuideKey = null, pendingGuides = [];
function showGuide(key, title, text) {
  if (seenGuides[key]) return;
  if (!document.getElementById("guideBar").hidden && currentGuideKey !== key) {
    if (!pendingGuides.some(function (g) { return g[0] === key; }))
      pendingGuides.push([key, title, text]);
    return;
  }
  currentGuideKey = key;
  document.getElementById("guideTitle").textContent = title;
  document.getElementById("guideText").textContent = text;
  document.getElementById("guideBar").hidden = false;
}
function hideGuide() {
  if (currentGuideKey) seenGuides[currentGuideKey] = true;
  currentGuideKey = null;
  document.getElementById("guideBar").hidden = true;
  flushToast();
  if (pendingGuides.length) {
    var next = pendingGuides.shift();
    showGuide(next[0], next[1], next[2]);
    return;
  }
  tryShowLevelUp();
  maybeOpenFormationAfterPost();
  maybeReleaseResultBgm();   /* 戦後案内を閉じたタップが区切り */
}
/* レベルアップ演出: 暗転＋大きな顔グラ＋金の輪。上がった能力だけを
   1行ずつ音に合わせて出す。ボタンは置かず、演出中のタップで全表示、
   次のタップで次へ進む（複数人は1人ずつ、最後のタップで閉じる。
   戻る導線なし）。敵ターン中・他のウインドウ表示中はキューに
   溜めて安全な場面で出す。 */
var levelUpQueue = [], levelUpCurrent = null;
var levelUpTimers = [], levelUpRevealed = 0;
/* 戦後イベントはレベルアップを全員出し切ってから始めるための待ち行列。
   closeLevelUp で最後の1枚が閉じた時にまとめて実行する */
var levelUpDoneCallbacks = [];
var formationAfterPost = false;   /* 結果画面で「編成へ」を押した場合の保留 */
function whenLevelUpsDone(cb) {
  if (!levelUpCurrent && !levelUpQueue.length) { cb(); return; }
  levelUpDoneCallbacks.push(cb);
  tryShowLevelUp();
}
function maybeOpenFormationAfterPost() {
  if (!formationAfterPost) return;
  if (levelUpCurrent || levelUpQueue.length) return;
  if (!document.getElementById("talkOverlay").hidden) return;
  if (!document.getElementById("recruitOverlay").hidden) return;
  if (!document.getElementById("guideBar").hidden || pendingGuides.length)
    return;
  formationAfterPost = false;
  openFormation();
}
function clearLevelUpTimers() {
  levelUpTimers.forEach(function (t) { clearTimeout(t); });
  levelUpTimers = [];
}
function queueLevelUp(u, sounded) {
  levelUpQueue.push({
    rosterIndex: u.rosterIndex,
    name: u.name || unitTitle(u),
    title: unitTitle(u),
    kind: u.kind,
    lv: u.lv,
    hp: u.hp,
    prevLv: Math.max(1, u.lv - 1),
    sounded: !!sounded
  });
  updateLevelUpHint();
  tryShowLevelUp();
}
function levelUpRowsFor(cur) {
  var rows = [];
  var i = cur.rosterIndex;
  var r = i != null && ALLY_ROSTER[i] ? ALLY_ROSTER[i] :
    { kind: cur.kind || "歩", name: cur.name };
  var kind = r.kind || cur.kind || "歩";
  var eq = i != null && campaign ? equippedSkills(i) : {};
  var classId = i != null && campaign && campaign.rosterClass ?
    campaign.rosterClass[i] : null;
  var opts = {}; Object.keys(r).forEach(function (k) { opts[k] = r[k]; });
  opts.hpNow = cur.hp != null ? cur.hp :
    (i != null && campaign ? campaign.rosterHp[i] : null);
  var before = computeUnitStats(kind, cur.prevLv, eq, classId, opts);
  var after = computeUnitStats(kind, cur.lv, eq, classId, opts);
  if (after.maxHp !== before.maxHp)
    rows.push({ label: "指揮上限", old: before.maxHp, value: after.maxHp,
                delta: "+" + (after.maxHp - before.maxHp) });
  rows.push({ label: "スキルポイント", old: spTotalForLv(cur.prevLv),
              value: spTotalForLv(cur.lv), delta: "+" + SP_PER_LV + " SP" });
  if (after.r !== before.r)
    rows.push({ label: "部隊の大きさ", old: before.r * 2, value: after.r * 2,
                delta: "+" + ((after.r - before.r) * 2) });
  if (cur.lv === CLASS_CHANGE_LV && i != null && campaign && !rosterClass(i))
    rows.push({ label: "クラスチェンジ", old: "—", value: "可能", delta: "解放" });
  return rows;
}
function updateLevelUpHint() {
  var ov = document.getElementById("levelUpOverlay");
  if (!ov || ov.hidden || !levelUpCurrent) return;
  document.getElementById("levelUpHint").textContent =
    !ov.classList.contains("revealed") ? "タップで全表示" :
    levelUpQueue.length ? "タップで次の仲間へ" : "タップで閉じる";
}
function revealLevelUp(all) {
  var rows = document.querySelectorAll("#levelUpRows .luRow");
  if (!rows.length) {
    levelUpRevealed = 0;
    document.getElementById("levelUpOverlay").classList.add("revealed");
    updateLevelUpHint();
    return true;
  }
  var target = all ? rows.length : Math.min(rows.length, levelUpRevealed + 1);
  for (var i = levelUpRevealed; i < target; i++) rows[i].classList.add("show");
  levelUpRevealed = target;
  var done = levelUpRevealed >= rows.length;
  document.getElementById("levelUpOverlay").classList.toggle("revealed", done);
  updateLevelUpHint();
  if (done) clearLevelUpTimers();
  return done;
}
function tryShowLevelUp() {
  if (levelUpCurrent || !levelUpQueue.length || busy) return;
  var blockers = ["titleOverlay", "talkOverlay", "guideBar", "helpOverlay", "manualOverlay", "endOverlay", "marchOverlay",
                  "formationOverlay", "skillOverlay", "classOverlay", "campaignEnd",
                  "recruitOverlay"];
  for (var i = 0; i < blockers.length; i++)
    if (!document.getElementById(blockers[i]).hidden) return;
  levelUpCurrent = levelUpQueue.shift();
  var cur = levelUpCurrent;
  var roster = cur.rosterIndex != null ? ALLY_ROSTER[cur.rosterIndex] : null;
  var kind = (roster && roster.kind) || cur.kind || "歩";
  var faceKey = roster ? faceKeyForRoster(roster) : FACE_BY_NAME[cur.name];
  var classKey = CLASS_ICON_BY_KIND[kind] || "infantry";
  var face = document.getElementById("levelUpFace");
  face.src = "assets/faces/" + (faceKey || "mob-soldier") + ".webp";
  face.alt = cur.name;
  document.getElementById("levelUpClassIcon").src =
    "assets/class-icons/" + classKey + "-ally.webp";
  document.getElementById("levelUpClassBg").src =
    "assets/class-icons/" + classKey + "-ally.webp";
  document.getElementById("levelUpTitle").textContent =
    cur.name + TYPE[kind].label;
  document.getElementById("levelUpLvOld").textContent = "Lv" + cur.prevLv;
  document.getElementById("levelUpLvNum").textContent = "Lv" + cur.lv;
  var rows = levelUpRowsFor(cur);
  document.getElementById("levelUpRows").innerHTML = rows.map(function (row) {
    return "<div class='luRow'><span class='luLabel'>" + row.label + "</span>" +
      "<span class='luValue'><span class='luOld'>" + row.old + "</span> ▶ " +
      row.value + "　" + row.delta + "</span></div>";
  }).join("");
  document.getElementById("levelUpText").textContent =
    screenMode === "strategy" ? "" : "戦闘後は編成でSPを使ってスキルを習得できます。";
  var ov = document.getElementById("levelUpOverlay");
  ov.classList.remove("revealed");
  ov.hidden = false;
  /* アニメーションを毎回頭から再生する */
  ["levelUpFace", "levelUpClassIcon", "levelUpLvNum"].forEach(function (id) {
    var el = document.getElementById(id);
    el.style.animation = "none";
    void el.offsetWidth;
    el.style.animation = "";
  });
  clearLevelUpTimers();
  levelUpRevealed = 0;
  updateLevelUpHint();
  /* 結果BGM保持中・章クリアending中は勝利BGMに吸収して重ねない。
     編成へ抜けて保持が終わった後の表示ではここで鳴らし直す
     （同じ戦後の分は1回だけ。残りの queue も鳴らした扱いにする） */
  if (!cur.sounded && !(bgmOn &&
      (bgmResultHoldActive() || (campaign && campaign.over)))) {
    bgmJingleOrSe("levelUp");
    cur.sounded = true;
    levelUpQueue.forEach(function (q) { q.sounded = true; });
  }
  if (coinReduceMotion || window.__FAST) {
    revealLevelUp(true);
  } else {
    rows.forEach(function (_, idx) {
      levelUpTimers.push(setTimeout(function () {
        if (!levelUpCurrent) return;
        revealLevelUp(false);
        se("info");
      }, 520 + idx * 430));
    });
    if (!rows.length) revealLevelUp(true);
  }
}
function closeLevelUp() {
  clearLevelUpTimers();
  levelUpCurrent = null;
  document.getElementById("levelUpOverlay").hidden = true;
  tryShowLevelUp();   /* 次の仲間がいれば続けて表示、いなければ閉じたまま */
  if (!levelUpCurrent && !levelUpQueue.length &&
      levelUpDoneCallbacks.length) {
    /* 全員出し切った。保留していた戦後イベントをここから始める */
    var cbs = levelUpDoneCallbacks;
    levelUpDoneCallbacks = [];
    cbs.forEach(function (cb) { cb(); });
  }
  if (!levelUpCurrent) flushToast();   /* 会話・表示の間に保留された通知 */
  maybeOpenFormationAfterPost();
  maybeReleaseResultBgm();   /* 最後の表示を閉じたタップが区切り */
}
document.getElementById("levelUpOverlay").addEventListener("pointerdown", function (ev) {
  if (!isTapAdvanceEvent(ev) || !levelUpCurrent) return;
  armTapAdvanceGuard();
  var ov = document.getElementById("levelUpOverlay");
  if (!ov.classList.contains("revealed")) {
    revealLevelUp(true);   /* 演出途中のタップはまず全表示 */
    se("select");
    return;
  }
  se("select");
  closeLevelUp();          /* 全表示後のタップで次へ（最後は閉じる） */
});
/* 沼地だけの報酬: 敵隊長が仲間になる。加入Lvは沼地の段階に合わせ
   （tier3でLv3）、兵力は満員。出撃は自動では入れず、編成で
   選ばせる（出撃上限7を維持し、楽になりすぎないようにする） */
function grantRecruit(node) {
  var id = node && node.recruit ? node.recruit : RECRUIT_ID;
  if (!campaign || isRecruited(id)) return false;
  campaign.recruited = campaign.recruited || {};
  campaign.recruited[id] = true;
  var i = recruitIndex(id);
  campaign.rosterLv[i] = Math.max(campaign.rosterLv[i] || 1,
    node ? (node.recruitLv || Math.max(2, node.tier || 2)) : 2);
  campaign.rosterExp[i] = campaign.rosterExp[i] || 0;
  campaign.rosterHp[i] = rosterMax(i);
  return true;
}
/* 加入の流れ: まず会話画面（talk.js）で本人が台詞を言い、終わってから
   （スキップ含む）加入カードを出す。台詞は文ごとに分割し、表情は
   真剣→通常→笑顔と和らげる。背景は加入拠点（沼地）の戦場絵。
   会話中は勝利BGMのまま（resultPostPending が talkOverlay も見る）で、
   加入ジングルはカード表示時に鳴らす。recruitPending はカードを出す
   まで残し、会話の途中でロードし直しても救済加入で再生できるようにする */
var recruitTalkActive = false;
var recruitShowingId = null;
function showRecruit(id) {
  id = id || (campaign.recruitPending === true ? RECRUIT_ID :
    campaign.recruitPending) || RECRUIT_ID;
  if (!isRecruited(id)) return;
  recruitShowingId = id;
  var talkOv = document.getElementById("talkOverlay");
  if (recruitTalkActive && talkOv && !talkOv.hidden) return;
  if (!document.getElementById("recruitOverlay").hidden) return;
  campaign.recruitPending = id;
  var name = recruitName(id);
  var node = (id === "gares" ? NODES_CH2 : NODES_CH1).filter(
    function (n) { return n.recruit === id; })[0];
  recruitTalkActive = true;
  var lines = id === "gares" ? CH2_TALK.recruitGares : [
    { name: name, expr: "serious",
      text: "同盟を裏切るなんて、最初から納得いかなかった。理由も聞かされちゃいない。" },
    { name: name, expr: "normal",
      text: "……あんたらの戦いぶりを見て決めた。俺の槍と盾はあんたらに預ける。" },
    { name: name, expr: "smile",
      text: "城で真意を確かめるまで、共に戦わせてくれ" }
  ];
  var opened = openTalk(lines, node && node.fieldBg,
    (node ? node.name : "") + "　戦後", {
    onClose: function () {
      recruitTalkActive = false;
      showRecruitCard();
    }
  });
  if (!opened) {           /* 会話を開けなければカードだけ出す */
    recruitTalkActive = false;
    showRecruitCard();
  }
}
function showRecruitCard() {
  var id = recruitShowingId || RECRUIT_ID;
  if (!isRecruited(id)) return;
  campaign.recruitPending = false;
  var i = recruitIndex(id), r = ALLY_ROSTER[i];
  var face = document.getElementById("recruitFace");
  face.src = "assets/faces/" + FACE_BY_NAME[r.name] + ".webp";
  face.alt = r.name;
  document.getElementById("recruitTitle").textContent =
    r.name + "が仲間になった！";
  /* 台詞は会話画面で言い終えているので、カードは説明と案内だけ。
     文字送りは従来どおり（タップで全文表示に飛ばせる） */
  startRecruitType([
    { text: (id === "gares" ?
        "大槌の傭兵" + r.name + "（歩兵隊 Lv" + campaign.rosterLv[i] +
        "・重装と巨人に強い）がマリティア軍に加わった。" :
        "エストリア歩兵隊長" + r.name + "（歩兵隊 Lv" + campaign.rosterLv[i] +
        "）がマリティア軍に加わった。") },
    { br: 2 },
    { text: "編成画面で出撃部隊に入れられます（出撃は最大" + deployCap() + "隊のまま）。" }
  ]);
  var rov = document.getElementById("recruitOverlay");
  rov.classList.remove("fx-fade", "staged");
  rov.hidden = false;
  void rov.offsetWidth;
  rov.classList.add("fx-fade", "staged");
  bgmJingleOrSe("recruit");
}
var recruitTypeTimer = null, recruitTypeSegs = null;
function renderRecruitSegs(upto) {
  var html = "", left = upto;
  recruitTypeSegs.forEach(function (seg) {
    if (seg.br) { if (left > 0) html += "<br><br>"; return; }
    var take = Math.max(0, Math.min(seg.text.length, left));
    left -= seg.text.length;
    var part = seg.text.slice(0, take)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;");
    html += seg.talk ? "<span class='talk'>" + part + "</span>" : part;
  });
  return html;
}
function recruitTypeTotal() {
  return recruitTypeSegs.reduce(function (a, seg) {
    return a + (seg.text ? seg.text.length : 0);
  }, 0);
}
function finishRecruitType() {
  if (recruitTypeTimer) { clearInterval(recruitTypeTimer); recruitTypeTimer = null; }
  if (recruitTypeSegs)
    document.getElementById("recruitText").innerHTML =
      renderRecruitSegs(recruitTypeTotal());
}
function startRecruitType(segs) {
  recruitTypeSegs = segs;
  if (recruitTypeTimer) { clearInterval(recruitTypeTimer); recruitTypeTimer = null; }
  if (window.__FAST || coinReduceMotion) { finishRecruitType(); return; }
  var shown = 0, total = recruitTypeTotal();
  var el = document.getElementById("recruitText");
  el.innerHTML = "<span class='typeCursor'>▌</span>";
  recruitTypeTimer = setInterval(function () {
    shown += 2;
    if (shown % 4 === 0) se("type");
    if (shown >= total) { finishRecruitType(); return; }
    el.innerHTML = renderRecruitSegs(shown) +
      "<span class='typeCursor'>▌</span>";
  }, 34);
}
document.getElementById("recruitOverlay").addEventListener("pointerdown", function (ev) {
  if (!isTapAdvanceEvent(ev)) return;
  if (ev.target.closest && ev.target.closest("button")) return;
  if (recruitTypeTimer) {
    armTapAdvanceGuard();
    se("select"); finishRecruitType();   /* タップで全文表示 */
  }
});
function closeRecruit(goFormation) {
  finishRecruitType();
  document.getElementById("recruitOverlay").hidden = true;
  if (goFormation || formationAfterPost) {
    formationAfterPost = false;
    /* 編成へ抜けるボタンが区切り（加入ジングルも畳んで編成曲へ） */
    bgmReleaseResult("prep");
    openFormation();   /* 編成側で select が鳴る */
  } else {
    se("cancel");
    tryShowLevelUp();
    /* 会話画面の間に保留された通知は、レベルアップが無ければここで出す */
    if (!levelUpCurrent) flushToast();
    maybeReleaseResultBgm();
  }
}
document.getElementById("recruitFormationBtn").addEventListener("click", function () {
  closeRecruit(true);
});
document.getElementById("recruitCloseBtn").addEventListener("click", function () {
  closeRecruit(false);
});
function flushToast() {
  if (pendingToast) {
    var t = pendingToast, u = pendingToastUrgent;
    var ms = pendingToastMs, cls = pendingToastCls;
    pendingToast = null; pendingToastUrgent = false;
    pendingToastMs = null; pendingToastCls = null;
    say(t, u, ms, cls);
  }
}
document.getElementById("guideBar").addEventListener("pointerdown", function (ev) {
  if (!isTapAdvanceEvent(ev)) return;
  armTapAdvanceGuard();
  se("cancel");
  hideGuide();
});

/* ---------- プロローグ台本（第一章「裏切りの同盟」） ----------
   構成: Scene 01 王国の盟約 → 02 南西への遠征 → 03 裏切り →
         04 騎士の決断 → 05 GAME START。
   再生は出撃前会話と同じ会話シーン仕様（talk.js）。ナレーションは
   立ち絵なし中央表示、会話は話者1人の腰上アップ＋表情差分＋名前プレート
   （expr 指定なしは normal。表情の意味は state.js の BUST_BY_NAME）。
   Scene 03 は鬨の声で画面が揺れる。ヘルプのあらすじタブもこの台本を表示する。 */
var STORY_PAGES = [
  { no:"Scene 01", title:"王国の盟約", emblem:"maritia", ferlara:true, blocks:[
    { narr:"大陸に覇を唱える聖フェルラーン王国のもとに、二つの国があった。" },
    { narr:"西の海を守る海洋国、マリティア。" },
    { narr:"南方の防衛を担う国、エストリア。" },
    { narr:"互いに異なる役目を負いながら、両国は長きにわたり盟約を結んできた。" },
    { narr:"人々は彼らをこう呼んだ。" },
    { narr:"聖フェルラーンの剣と盾、と。" }
  ]},
  { no:"Scene 02", title:"南西への遠征", emblem:"maritia", blocks:[
    { narr:"ある日、エストリアから援軍の要請が届く。南方の砂漠で勢力を増す蛮族を討つ、共同遠征だった。" },
    { narr:"要請を受けたマリティアは軍を派遣。騎士アレンもまた、その軍に加わっていた。" },
    { who:"アレン", expr:"serious", text:"「……」" },
    { who:"リーナ", text:"「間もなくエストリア軍との合流地点です。このまま進めば、作戦区域に入ります」" },
    { who:"アレン", expr:"smile", text:"「ああ。ここまでの行軍に問題はない。この遠征も、滞りなく終わるはずだ」" }
  ]},
  { no:"Scene 03", title:"裏切り", emblem:"estria", fx:"shake", blocks:[
    { who:"兵士", text:"「敵襲！　エストリア軍が攻撃してきました！」" },
    { who:"バルド", expr:"shock", text:"「何だと！？　冗談じゃないぞ！　あいつらは同盟軍のはずだ！」" },
    { who:"リーナ", expr:"shock", text:"「退路が塞がれています！　周囲は完全に敵軍に囲まれました！」" },
    { who:"アレン", expr:"serious", text:"「なぜだ……。我らは共に戦うために来たはずだ」" },
    { who:"セオ", expr:"serious", text:"「考えられる理由は分かりません。ですが、このままでは全軍が孤立します」" }
  ]},
  { no:"Scene 04", title:"騎士の決断", emblem:"maritia", blocks:[
    { who:"バルド", expr:"shock", text:"「アレン！　どうする！？」" },
    { who:"アレン", expr:"serious", text:"「ここで立ち止まれば、全滅する。まずは包囲を突破する」" },
    { who:"リーナ", text:"「では、どこへ向かえば？」" },
    { who:"アレン", expr:"serious", text:"「北東のエストリア城だ。この裏切りの理由を、直接確かめる」" },
    { who:"セオ", expr:"serious", text:"「城へ向かうのですね……」" },
    { who:"アレン", expr:"serious", text:"「ああ。まだ同盟を信じたい。だが、今は生きてここを抜けることが先決だ」" },
    { who:"アレン", expr:"serious", text:"「全軍、進め！　我らの退路を切り開く！」" }
  ]},
  { no:"Scene 05", title:"GAME START", emblem:"maritia", blocks:[
    { narr:"こうして、マリティア遠征軍の生き残りを懸けた進軍が始まった。" },
    { narr:"行く手に待つのは、かつての盟友。" },
    { narr:"そして、まだ誰も知らない裏切りの真実。" },
    { chapterTitle:"第一章　裏切りの同盟" }
  ]}
];
/* プロローグ再生は会話シーン仕様（assets/js/talk.js の openPrologue）。
   台詞データは上の STORY_PAGES が正で、ヘルプのあらすじも同じものを使う */
function showStory() { openPrologue(); }

/* ---------- タイトル画面（起動時に最初に出る） ----------
   「はじめから」→ プロローグ → 戦略マップ。
   セーブがあるときだけ「つづきから」を出し、プロローグを飛ばして再開する。
   タイトルBGMは最初のタップで解禁される既存仕様のまま */
function showTitle() {
  bgmSetScene("title");
  var data = readSave();
  var cont = document.getElementById("titleContinueBtn");
  var info = document.getElementById("titleSaveInfo");
  cont.hidden = !data;
  info.hidden = !data;
  if (data) {
    var d = new Date(data.savedAt || Date.now());
    var owned = data.campaign.owned ? Object.keys(data.campaign.owned).length : 1;
    info.textContent = "セーブデータ：戦略ターン" + (data.campaign.turn || 1) +
      "／制圧" + owned + "拠点（" + (d.getMonth() + 1) + "/" + d.getDate() + " " +
      ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) + "）";
  }
  document.getElementById("titleOverlay").hidden = false;
}
function hideTitle() {
  document.getElementById("titleOverlay").hidden = true;
}
document.getElementById("titleNewBtn").addEventListener("click", function () {
  SE.unlock();   /* iOS対策: 最初のタップで音を解禁（タイトルBGMもここから） */
  se("confirm");
  hideTitle();
  showStory();
});
document.getElementById("titleContinueBtn").addEventListener("click", function () {
  SE.unlock();
  if (!hasSave()) { showTitle(); return; }
  se("confirm");
  hideTitle();
  /* 起動直後の新規キャンペーン用に出ていた案内は、続きからでは出さない */
  currentGuideKey = null; pendingGuides = [];
  document.getElementById("guideBar").hidden = true;
  if (!loadGame()) showTitle();
});
/* ヘルプのあらすじタブ用: プロローグ全文（会話は顔グラ付き） */
function storyFullHtml() {
  return STORY_PAGES.map(function (page) {
    var html = "<h3 class='storySceneHead'>" + page.no + " ― " +
      page.title + "</h3>";
    page.blocks.forEach(function (b) {
      if (b.who) html += storyHTML(b.who + b.text);
      else if (b.chapterTitle)
        html += "<p class='storyChapterTitle'>" + b.chapterTitle + "</p>";
      else html += "<p class='storyNarr'>" + b.narr + "</p>";
    });
    return html;
  }).join("");
}

/* ---------- ヘルプ（説明の集約。数値はゲーム内データから生成） ---------- */
function helpLock(title, hint) {
  return "<div class='helpLock'><b>？？？ " + title + "</b><br>" +
    "まだ解放されていません。" + hint + "</div>";
}
function helpTable(head, rows) {
  var h = "<table class='helpTable'><tr>" + head.map(function (x) {
    return "<th>" + x + "</th>"; }).join("") + "</tr>";
  rows.forEach(function (r) {
    h += "<tr>" + r.map(function (x) { return "<td>" + x + "</td>"; }).join("") + "</tr>";
  });
  return h + "</table>";
}
function helpCats() {
  var c = campaign;
  var intent = !!(c && c.unlocked.intent);
  var reinf = !!(c && c.unlocked.reinforce);
  var anyLv3 = !!(c && c.rosterLv.some(function (lv, i) {
    return lv >= CLASS_CHANGE_LV || rosterClass(i);
  }));
  var typeRows = ["騎","歩","槍","弓","重","術","巨","将","増"].map(function (k) {
    var t = TYPE[k];
    return [k + " " + t.label, t.hp, t.atk, t.def, t.mv, t.rg];
  });
  var matchRows = ["騎","歩","槍","弓","重","術","巨","将"].map(function (k) {
    var strong = (MATCH_STRONG[k] || []).map(function (x) {
      return TYPE[x].label; }).join("・") || "—";
    var weak = Object.keys(MATCH_STRONG).filter(function (a) {
      return MATCH_STRONG[a].indexOf(k) >= 0;
    }).map(function (x) { return TYPE[x].label; }).join("・") || "—";
    return [TYPE[k].label, strong, weak];
  });
  var terrainRows = [
    ["平地", "0", "1.0"], ["街道", "0", "0.72（速い）"], ["橋", "0", "1.0"],
    ["浅瀬・湿地", "0", "1.7（遅い）"], ["森", "+" + TERRAIN_DEF.forest, "1.8（遅い）"],
    ["街", "+" + TERRAIN_DEF.town, "1.0"], ["城", "+" + TERRAIN_DEF.castle, "1.0"],
    ["川・山地", "—", "進入不可"]
  ];
  var lvRows = [1,2,3,4,5,6,7,8,9,10].map(function (lv) {
    return ["Lv" + lv, lv >= LV_MAX ? "MAX" : expNeed(lv),
      "+" + (lv - 1) * LV_STEP, spTotalForLv(lv)];
  });
  var sizeRows = [30, 60, 100, 150, 220, 300, 420].map(function (hp) {
    return ["兵" + hp, "直径" + radiusForTroops(hp, null) * 2];
  });
  var skillHtml = "";
  SKILL_CATS.forEach(function (cat) {
    skillHtml += "<h3>" + cat + "</h3>";
    SKILLS.filter(function (d) { return d.cat === cat; }).forEach(function (d) {
      skillHtml += "<div class='helpRow'><b>" + d.icon + " " + d.name +
        "</b>（SP" + skillCost(d) + "）<br>" +
        d.desc.replace(/／段階/g, "") + "</div>";
    });
  });
  var classHtml = "";
  if (anyLv3) {
    Object.keys(CLASSES).forEach(function (kind) {
      classHtml += "<h3>" + TYPE[kind].label + "（" + kind + "）から</h3>";
      CLASSES[kind].forEach(function (cl) {
        classHtml += "<div class='helpRow'><b>" + cl.icon + " " + cl.name + "</b><br>" +
          cl.desc + "<br>クラス能力「" + cl.excl.name + "」：" +
          cl.excl.desc.replace(/／段階/g, "") +
          "（CCで自動獲得・別枠常時発動）" +
          (cl.excl2 ? "<br>クラス能力「" + cl.excl2.name + "」：" +
            cl.excl2.desc.replace(/／段階/g, "") +
            "（CCで自動獲得・別枠常時発動）" : "") + "</div>";
      });
    });
  }
  return [
    ["basic", "基本操作", "基本操作",
     "<ul>" +
     "<li><b>目的：</b>" + (c && c.chapter === 3 ?
       "戦略ターン9以内に里の出口からエストリア街道へ抜ける。最短6戦、寄り道は最大3か所。" +
       "列を守り、敵を足止めして勝つほど正統性が上がる。" :
      c && c.chapter === 2 ?
       "戦略ターン8以内に王城前へ到達する。最短5戦、寄り道は全部回れない。" +
       "敵を全滅させるより足止め・突破で勝つほど正統性が上がる。" :
       "戦略ターン" + (c ? c.limit : 12) +
       "以内に北東の<b>エストリア城</b>を制圧する。道中の拠点を落として進軍ルートを開く。") +
       "</li>" +
     "<li><b>流れ：</b>戦略マップで進軍先を選び「進軍」→戦術マップで戦闘→" +
       "損耗・物資・経験を持ち帰って戦略マップへ。</li>" +
     "<li>部隊の丸はコインの裏表で、<b>未選択・行動済みは基本クラスのアイコン</b>、" +
       "<b>選択すると裏返って顔グラ</b>になる。アイコンは自軍が紺地、敵が赤地。" +
       "<b>青いリング＋青い兵力帯＝自軍（マリティア）</b>、" +
       "<b>赤いリング＋赤い兵力帯＝敵軍（" + enemyNation() + "）</b>。行動済みはアイコンが暗くなり、" +
       "「済」が付く。数字＝兵数。名前・Lv・能力はタップ時の情報欄に出る。</li>" +
     "<li>ヘルプはどの画面からも開ける。あらすじはヘルプ上部の「あらすじ」タブ、" +
       "音声設定とデータ初期化は「システム」タブに分かれている。</li>" +
     "<li>効果音とBGMはヘルプの「システム」タブ（戦闘前ブリーフィングでも可）で" +
       "別々に切替できる（設定は保存されます）。</li></ul>"],
    ["strategy", "戦略", "戦略マップ",
     "<ul>" +
     "<li>赤橙の輪＋「攻」＝攻め込める拠点（制圧済みに隣接）。タップで選択、" +
       "情報カードをタップで詳細、「進軍」で戦闘開始。青い自軍フラッグ＋金色の輪＝マリティア軍の現在地、" +
       "エストリア城の赤い旗＝最終目標、白い輪＝選択中。</li>" +
     "<li>青い輪＝制圧済み、「？」のメダル＝情報不明（斥候の項）。" +
       "エストリア城は目標のため姿は見えるが、守備の情報は不明。</li>" +
     "<li>ルートは自由。円形要塞の先は東（見張り塔・地形重視）／北（農地・補給重視）／" +
       "南東（沼地・寄り道）に分かれる。沼地へは見張り塔からも行ける。</li>" +
     "<li>戦闘終了と「補給」で戦略ターン+1。制限を超えると敗北。開始時は物資420・予備兵170。</li>" +
     "<li><b>補給：</b>制圧済み拠点の駐留収入の合計（物資・予備兵。予備は上限420）を受け、" +
       "全部隊の兵力が15%回復。LEGITIMACY-4、戦略ターン+1。</li>" +
     "<li><b>持ち帰り：</b>戦闘後の残り物資・予備兵・各部隊の兵力を持ち帰る" +
       "（物資上限850・予備上限420）。勝利は報酬＋出撃部隊の兵力40%回復、" +
       "敗北は全部隊10%回復、壊滅した部隊は上限の25%で再編成。</li></ul>"],
    ["tactical", "戦術", "戦術マップ",
     "<ul>" +
     "<li><b>移動と攻撃：</b>味方をドラッグして移動（青い範囲内、指を離して確定）→" +
       "射程内の敵をタップで攻撃（移動しなくてもよい。敵と接していれば" +
     "兵種・レベルを問わず必ず届く）。攻撃・待機・補充でその部隊は行動終了。" +
       "「取消」は移動の取消（行動前のみ）。全部隊が終わるか「終了」で敵ターン。</li>" +
     "<li><b>反撃：</b>攻撃された側が生き残り、射程内なら6割ダメージで反撃する。</li>" +
     "<li><b>ダメージ目安：</b>攻撃−（防御＋地形防御）、最低6（反撃などは最低4）。" +
       "相性有利は攻撃+30%、魔導は防御を半分無視、増援への攻撃は+15%。</li>" +
     "<li><b>制圧：</b>敵のいない拠点に入ると制圧（敵と同居中は不可）。" +
       "収入源と増援の出撃地点になる。北の目標制圧で勝利、南の本陣陥落で敗北。</li>" +
     "<li><b>敵の本拠地防衛：</b>自軍が北の目標拠点に近づくと、エストリア軍の一部が" +
     "迎撃に回り、進路を塞いで攻撃してくる。全軍が戻るわけではないので、" +
     "近づいた部隊で引きつけて別の部隊を通す手もある。</li>" +
     "<li>敵・拠点・地形をタップすると下部に情報が出る。部隊選択中は敵に▲有利／▼不利／＝互角とZOCを表示。拠点の収入（物・予）と地形ラベルは、拠点タップか右上の「情報」ボタンで表示。敵の物資などは上部の「敵」ボタンで確認。</li>" +
     (intent ?
       "<li><b>敵の狙い：</b>敵をタップすると次の狙い（橙の矢印・進路／攻撃対象／補充要請／守備・本拠地迎撃）が見える。</li>" :
       "<li>" + helpLock("敵の狙い表示", "石橋の関の戦いで解放されます。") + "</li>") +
     "<li><b>撤退：</b>2回押し（4秒以内）で確定。損耗を持ち帰り、LEGITIMACY-3、戦略ターンを消費する。</li>" +
     "<li>敵も補充と制圧を使う。後半の敵は高Lvでスキル持ち（情報欄の「技:」で確認）。</li></ul>"],
    ["terrain", "地形・封鎖", "地形と封鎖（ZOC）",
     helpTable(["地形", "防御", "移動コスト"], terrainRows) +
     "<ul>" +
     "<li><b>ZOC（封鎖）：</b>部隊の周りの赤い破線の円（半径＝部隊の半径+22）。部隊を選んだとき（敵タップ時はその敵だけ）表示される。" +
       "敵のZOCに入ると移動が止まり、通り抜けられない。橋・峠道の出口に部隊を置くと封鎖線になる。</li>" +
     "<li>狭い橋・峠道（幅90）は1隊、広い橋（幅190）は2隊で塞げる。</li>" +
     "<li>味方部隊も移動を塞ぐ（重なって止まれない。ただし味方と重なった" +
       "状態から始まった部隊は、外へ抜け出せる）。守る対象の友軍" +
       "（緑リングの避難列・担架隊など）だけは例外で、自軍はすり抜けて" +
       "重なって止まれる。列を壁にせず、前に出て守れる。スキル「戦列交代」" +
       "（コスト2）装備中は味方を、スキル「突破陣形」（コスト4）装備中は" +
       "敵とその封鎖（ZOC）を通過できる。どちらも重なって止まれない。" +
       "重装のクラス能力「絶対死守」を持つ部隊（ジェネラル／フォートレス。" +
       "赤いZOC）だけは突破陣形でも通り抜けられない（太い赤の破線）。</li>" +
     "<li>大きい部隊は川・山地の近くを通りにくく、狭路は中央しか通れない。" +
       "スキル「密集陣形」で緩和できる。味方同士は前列の隙間を通り抜けて" +
       "入れ替えられる（重なって止まることはできない）。</li>" +
     "<li>街道は速く、森・浅瀬は遅い。森・街・城に乗ると防御が上がる。</li></ul>"],
    ["chapter2", "第二章", "第二章「王都への道」の仕掛け",
     "<ul>" +
     "<li><b>戦略マップ：</b>右の国境から左の王城へ進む。縦画面は拡大表示で、" +
       "ドラッグで地図を横移動できる（横画面は全体表示）。" +
       "王都の大橋が開く頃、夕闇が迫る。</li>" +
     "<li><b>部隊分割：</b>出撃は5隊。追跡隊（セオ＋2人）は第二章で出撃できないが、" +
       "勝利経験値の半分が入る。</li>" +
     "<li><b>友軍の退避：</b>緑リングの友軍は自軍フェイズ終了後に退避先へ進む。" +
       "敵は友軍を狙うので、封鎖で守る。必要数を逃がせば勝利。</li>" +
     "<li><b>渡し舟：</b>舟着き場で「舟で渡る」。1ターンに1隊だけ対岸へ。" +
       "使うと敵の守備隊が舟着き場へ戻ってくる。</li>" +
     "<li><b>弓櫓：</b>乗った部隊は兵種を問わず射程175で射撃できる（防御+10）。</li>" +
     "<li><b>火計：</b>リーナが麦畑の近くで「火矢」。次のターンから燃えて通れなくなる。" +
       "敵の火矢兵は狙う畑を1ターン前に予告する。燃え残った畑の数だけ物資が増える。</li>" +
     "<li><b>霧：</b>味方の近くしか敵が見えない。中央の篝火に近づくと点火し、周りが晴れる。</li>" +
     "<li><b>潮：</b>干潟は2ターンごとに現れて消える。満ちると通れず、中の部隊は損害を受ける。</li>" +
     "<li><b>水門：</b>レバーで「水門を開く」。次のターンに水路跡が川になり、中の部隊が大打撃。" +
       "石橋の上は安全。</li>" +
     "<li><b>到達勝利：</b>王都の大橋と王城前は、目標へ1隊を届ければ勝ち。全滅は不要で、" +
       "正統性も大きく上がる。</li></ul>"],
    ["chapter3", "第三章", "第三章「追跡隊の帰還」の仕掛け",
     "<ul>" +
     "<li><b>戦略マップ：</b>夕暮れのマリティアを、王城前から東へ逃げ、水守りの里を経てエストリア街道へ。" +
     "縦画面は拡大表示で、ドラッグで地図を横移動できる（横画面は全体表示）。" +
     "戦略ターン9以内、最短6戦、寄り道は最大3か所。寄り道は、" +
     "キー戦場（②下町の避難路／⑤霧の渡し）をクリアすると地図に現れる。" +
     "赤い「追撃」表示が近づくほど" +
     "後半の増援が早い。休養でも追撃は近づく。</li>" +
     "<li><b>出撃：</b>5隊。⑤霧の渡しでセオたち追跡隊と合流した後は6隊。" +
     "第二章終了時の正統性60以上ならクラヴィス将軍が参戦する。</li>" +
     "<li><b>避難列・担架隊：</b>緑リングの列は自軍フェイズ終了後に目標へ進む。" +
     "敵は列を狙うが、護衛隊が列の近く（半径95以内）にいると列の防御が上がり、" +
     "敵も護衛隊を優先して狙う。担架隊が壊滅すると敗北する戦場がある。</li>" +
     "<li><b>範囲攻撃：</b>セオ合流後に解禁（クラス能力枠）。地点を指定して詠唱し、" +
     "赤い予告円へ次の自軍フェイズ開始時に着弾。円の大きさは詠唱開始時の兵数で固定。" +
     "中心28・縁14、味方も半減で当たる。詠唱中は移動・通常攻撃不可、封鎖が消え、" +
     "防御が下がる。敵由来で兵数の30%以上を失うと中断。クールダウン3ターン。" +
     "敵の魔道士エリートも同じ規則で、予告円は必ず表示される。</li>" +
     "<li><b>飛翔船砲撃：</b>予告円が出て、次の敵フェイズ開始時に着弾。中断できない。</li>" +
     "<li><b>交渉：</b>敗残兵は中立（黄色の意図表示）。攻撃するか門の北へ入ると敵対する。" +
     "交渉地点でアレン／クラヴィスが「交渉する」と選択肢が出る。</li>" +
     "<li><b>飛び石：</b>⑤の飛び石は小さい部隊（半径24以下）だけが渡れる。" +
     "兵数スライダーで小さくして渡るか、広い渡しを封鎖するか選べる。</li></ul>"],
    ["match", "相性・兵種", "相性と兵種一覧",
     "<p>部隊を選ぶと敵に<b>▲有利</b>（攻撃+30%）／<b>▼不利</b>（相手の攻撃+30%）／＝互角が出る。" +
     "歩兵は全て互角。魔導は防御を半分無視する。</p>" +
     helpTable(["兵種", "有利な相手", "不利な相手"], matchRows) +
     "<h3>兵種一覧（基本値）</h3>" +
     helpTable(["兵種", "兵数", "攻", "守", "移動", "射程"], typeRows) +
     "<p>兵数は指揮上限の基本値。個人差・Lv・スキル・クラスで変わる。" +
     "移動・射程はマップ上の距離。増援隊は補充で出る弱い部隊。</p>" +
     "<p><b>将（クラヴィス専用）：</b>相性の有利不利なし。クラス能力" +
     "「軍律」（SP消費なし・別枠常時発動）の指揮効果で、金の破線" +
     "（半径110）の中にいる同軍の他部隊は攻撃+3・防御+2。" +
     "本人には効かない。敵将の指揮範囲に入った敵も強くなるので、" +
     "範囲の外で戦うか、将を退かせるのが有効。</p>"],
    ["supply", "物資・補充", "物資と補充",
     "<ul>" +
     "<li>物資は毎ターンの収支で増減する（自軍はターン開始時、敵は敵ターン開始時。初ターンは減らない）。" +
       "物資0で敗北、敵の物資0で勝利。</li>" +
     "<li><b>収入：</b>城 物資+26・予備+3／街 物資+16・予備+1（毎ターン。" +
       "戦闘中は物資上限650・予備上限240）。拠点を制圧して収入を増やすのが基本。</li>" +
     "<li><b>維持費：</b>基本50＋予備兵÷7（切り上げ）、最低20。スキル「節約」やクラス効果で減る。" +
       "円形要塞は+8、エストリア城は+6の圧力が自軍にかかる。</li>" +
     "<li>上部は「ターン／マリティア／物資（収支/T）」の1行。敵の物資・残りターン・予備兵は上部の「敵」ボタンで表示。</li>" +
     "<li>戦場への持ち込みには上限があり（ブリーフィングに表示）、超過分は備蓄に残る。</li></ul>" +
     (reinf ?
       "<h3>補充（増援）</h3><ul>" +
       "<li>傷ついた部隊を選んで「補充」。最寄りの自軍拠点から増援隊" +
       "（最大" + REINF_MAX + "、予備兵を消費、LEGITIMACY-1）が出撃し、" +
       "自動で合流して兵数が回復する。その部隊の行動は終了。" +
       "LEGITIMACY-1のため、撤退・温存とセットで使う。</li>" +
       "<li>増援は弱く、受けるダメージ+15%。合流するまで守ること。敵も同じ手を使う。</li>" +
       "<li>スキル「補給連携」で増援が速くなり、合流できる距離も広がる。</li></ul>" :
       helpLock("補充（増援）", "円形要塞の戦いで解放されます。"))],
    ["formation", "編成・セーブ", "編成とセーブ",
     "<ul>" +
     "<li>全" + availableRosterCount() + "隊から出撃は最大" + deployCap() + "隊・最低1隊。" +
       "上の顔一覧で、選択中の顔をもう一度タップすると出撃／待機が切り替わる" +
       "（待機は顔一覧の右側に寄る）。最大出撃数はステージごとに決まっており、" +
       "編成画面の「斥候」一覧と拠点詳細に表示される。</li>" +
     "<li><b>仲間加入：</b>思わぬ仲間と出会えることも？" +
       "加入後も出撃は最大" + deployCap() + "隊で、編成で入れ替える。</li>" +
     "<li>カードを横にフリック、または上の顔一覧をタップで隊を切り替える" +
     "（出撃中は青リング、待機は暗く、選択中は金リング）。" +
     "スライダー、「＋／−」（" + ALLOC_STEP + "ずつ）、「上限」、または兵数の数字をタップして直接入力で配分。" +
       "兵数は最低1、上限は指揮上限。増やす配分は徴発で、累計30兵ごとにLEGITIMACY-1" +
       "（減らす分は下がらない）。部隊の大きさ（規模）は現在の兵数で決まるため、" +
       "絞れば小さく移動しやすく、満員なら大きく封鎖に強い。</li>" +
     "<li>待機部隊は戦闘に出ない。「補給」の15%回復は全部隊、勝利の40%回復は出撃部隊のみ。</li>" +
     "<li><b>配置入れ替え：</b>戦闘開始前の作戦画面で「配置入れ替え」を押すと、" +
       "戦場を見ながら出撃部隊を2隊タップして初期配置の枠同士を交換できる。" +
       "移動距離のある隊を前線へ出せる。列や固定隊は対象外で、開始後はできない。" +
       "入れ替えはその戦場限り。</li>" +
     "<li><b>セーブ：</b>戦略マップか編成の「セーブ」で1枠に保存（進行・兵力・Lv・経験値・" +
       "スキル・装備・クラス・物資・制圧・斥候・LEGITIMACY）。" +
       "「ロード」は2回押し（4秒以内）で今の進行を上書きして読み込む。</li>" +
     "<li>進行のリセットはヘルプの「システム」タブ＞「データ初期化」（2回押し。セーブデータは残る）。" +
     "編成下部は「出撃確定」で戦略マップへ戻る主導線と、脇の「セーブ」に分かれている。</li>" +
     "<li>カード下段のボタンがスキル・クラスチェンジの入口。装備中スキルは" +
     "顔の横の紋章で常時表示される。上部の旗7本が出撃枠。</li></ul>"],
    ["scout", "斥候", "斥候と敵情報",
     "<ul>" +
     "<li>前線（攻め込める拠点）と制圧済み拠点は情報が見える。それ以外は「？」のメダルで、" +
       "守備隊・制圧報酬・駐留収入が伏せられている。</li>" +
     "<li><b>斥候：</b>物資" + SCOUT_COST + "。戦略マップの情報カードか編成の斥候一覧から放つ。" +
       "制圧済み拠点からの距離で2〜3戦略ターン後に情報が開く" +
       "（「斥n」＝残りターン、「情」＝調査済み）。</li>" +
     "<li>戦略ターンが進むたび（戦闘終了・補給）に残りが減る。</li>" +
     "<li>拠点の情報に「思わぬ仲間と出会えることも？」と出ることがある。</li></ul>"],
    ["level", "レベル・指揮", "レベルと指揮",
     "<ul>" +
     "<li>レベルアップ時は暗転して顔グラと金の輪が出て、上がった能力だけが" +
     "1行ずつ表示される。タップで全表示、もう一度タップで次へ進む" +
     "（複数人は1人ずつ、最後のタップで閉じる）。</li>" +
     "<li><b>経験値：</b>与えたダメージの8分の1（切り上げ）＋撃破5＋制圧5＋" +
       "勝利100（出撃して生き残った部隊）。スキル「経験値アップ」などで増える。</li>" +
     "<li>レベルアップで指揮兵数上限+" + LV_STEP + "、スキルポイント（SP）+" + SP_PER_LV + "。" +
       "上限が上がるだけで、現在の兵数と大きさは変わらない。" +
       "Lv差は顔リングの太さとLvバッジで分かる。</li></ul>" +
     helpTable(["Lv", "次まで", "上限+", "累計SP"], lvRows) +
     "<h3>部隊の大きさは現在の兵数で決まる</h3>" +
     "<p>兵数が多いほど大きく、耐久と守備範囲（ZOC）が広いが、場所を" +
     "取り狭い橋・峠道を通りにくい。兵数を絞れば小さい部隊として" +
     "出せて移動しやすく、ダメージで兵が減れば戦闘中も小さくなり、" +
     "補充で増えれば大きくなる。敵・友軍・増援も同じ。</p>" +
     helpTable(["兵数", "大きさ"], sizeRows) +
     "<ul><li>編成の兵数スライダーで、耐久と封鎖を取るか、小さく保って" +
     "機動を取るか選べる。カードの「規模」が現在の直径。</li>" +
     "<li>スキル「密集陣形」でさらに1段階ずつ小さくできる（最小直径30）。</li>" +
     "<li>Lv・経験値は戦略マップを通して引き継ぎ、セーブにも含まれる。敵のLvも段階で上がる。</li></ul>"],
    ["skill", "スキル", "スキルと装備枠",
     "<ul>" +
     "<li>レベルアップごとにスキルポイント（SP）+" + SP_PER_LV + "。" +
     "編成の「スキル」で全スキル一覧から任意に選び、SPを消費して習得する" +
     "（候補を絞られることはない）。消費SPはスキルごとに2〜5で、" +
     "一覧と詳細に表示される。</li>" +
     "<li><b>習得しただけでは発動しない。装備すると発動する。</b>" +
       "装備枠は初期1つ、クラスチェンジするごとに1つ増える。付け替えは自由。</li>" +
     "<li><b>クラス能力は別枠。</b>クラスチェンジすると、そのクラスの" +
       "専用スキルをSP消費なしで自動獲得し、装備枠を使わず常時発動する" +
       "（重装の「絶対死守」も同様）。スキル画面では「クラス能力」として" +
       "別に表示され、習得・装備の操作はない。</li>" +
     "<li>「振り直す」で習得を全リセットし、消費したSPが全額返る" +
       "（編成中いつでも）。指揮拡張を外すと兵数は新しい上限に切り詰められる。</li></ul>" +
     "<h3>スキル一覧</h3>" + skillHtml],
    ["class", "クラス", "クラスチェンジ",
     anyLv3 ?
       "<ul>" +
       "<li>条件はLv" + CLASS_CHANGE_LV + "以上。兵種ごとに2分岐から選び、一度だけ（戻れない）。" +
       "編成の「チェンジ」から、2回押し（4秒以内）で確定。</li>" +
       "<li>選ぶとスキルの<b>装備枠が1つ増え</b>（初期1→2）、クラス特有の技（常時効果）と" +
       "クラス能力をSP消費なしで自動獲得する。クラス能力はSPスキルとは別枠で、" +
       "装備枠を使わず常時発動する。</li></ul>" +
       "<h3>クラス一覧</h3>" + classHtml :
       helpLock("クラスチェンジ",
         "部隊がLv" + CLASS_CHANGE_LV + "になると解放されます。")],
    ["legit", "LEGITIMACY", "LEGITIMACY（正統性）と評価",
     "<p>エストリアの民衆がマリティア軍をどう見ているか（民衆の支持）。0〜100、初期" + LEGIT_INIT +
     "。各画面の上部帯では「LEGIT・正統性」と表示される" +
     "（戦略マップのゲージ、編成のピル、戦術画面の詳細行）。</p>" +
     "<h3>上がる</h3>" +
     helpTable(["行動", "増減"], [
       ["街の開放（戦闘中の制圧、各拠点1回）", "<span class='up'>+1</span>"],
       ["城の開放（同上）", "<span class='up'>+2</span>"],
       ["拠点の開放（戦闘に勝利）", "<span class='up'>+3</span>"],
       ["最短制圧（目安ターン以内に制圧勝利）", "<span class='up'>+4</span>"],
       ["迅速制圧（目安+2ターン以内）", "<span class='up'>+2</span>"],
       ["敵を残して物資切れで撤退させる", "<span class='up'>+2</span>"]
     ]) +
     "<h3>下がる</h3>" +
     helpTable(["行動", "増減"], [
       ["補給（開放した拠点から）", "<span class='down'>-4</span>"],
       ["兵力配分の徴発（累計30兵ごと）", "<span class='down'>-1</span>"],
       ["補充要請（1回ごと・撤退・温存とセット）", "<span class='down'>-1</span>"],
       ["敵を全滅させて勝利", "<span class='down'>-3</span>"],
       ["敗北・撤退", "<span class='down'>-3</span>"]
     ]) +
     "<ul>" +
     "<li>最短制圧の目安ターンはブリーフィングに表示。全滅勝利は-3で、" +
       "拠点開放+3と相殺して0前後。制圧＋敵の温存が最適解で、全滅はやや損。</li>" +
     "<li>補充要請は1回ごとに-1。単独で連発せず、撤退・温存とセットで使う。</li>" +
     "<li><b>結末：</b>70以上＝解放者エンド、40〜69＝通常エンド、39以下＝征服者エンド。</li>" +
     "<li><b>評価：</b>S（85以上）／A（70以上）／B（55以上）／C（40以上）／D（39以下）。" +
       "クリア画面に増減の内訳が出る。</li></ul>"]
  ];
}
/* ヘルプは ルール / あらすじ / システム の3モードを上部タブで完全切替。
   ルール内は12項目を1行横スクロールのタブバーに集約し、選択中は
   金枠＋下線。本文スクロールに追従して現在地タブも切り替わる。 */
var helpMode = "rule";
var helpCat = "basic";
var helpCatsCache = null;
var helpSpySuppressUntil = 0;
/* 第二章オープニング全文（王妃リゼットとの問答。台詞は chapter2.js の
   CH2_TALK.opening が正で、再生も同じものを使う） */
function ch2OpeningHtml() {
  if (typeof CH2_TALK === "undefined") return "";
  return CH2_TALK.opening.map(function (l) {
    return l.narr != null ? "<p class='storyNarr'>" + l.narr + "</p>" :
      storyHTML(l.name + "「" + l.text + "」");
  }).join("");
}
/* 第三章章頭全文（台詞は chapter3-talk.js の CH3_TALK.opening が正） */
function ch3OpeningHtml() {
  if (typeof CH3_TALK === "undefined") return "";
  return CH3_TALK.opening.map(function (l) {
    return l.narr != null ? "<p class='storyNarr'>" + l.narr + "</p>" :
      storyHTML(l.name + "「" + l.text + "」");
  }).join("");
}
function helpStoryHtml() {
  return "<section class='helpSec helpStory'><h2>第一章「裏切りの同盟」プロローグ</h2>" +
    "<button class='sub helpWideBtn' id='ch2JumpBtn'>" +
    "第二章「王都への道」オープニングへ</button>" +
    "<figure class='helpWorldMap'><img src='assets/world-map.webp' " +
    "alt='世界地図。聖フェルラーン王国、エストリア王国、マリティア王国などが描かれた羊皮紙風の地図'>" +
    "<figcaption>世界地図</figcaption></figure>" +
    storyFullHtml() +
    "<figure class='helpFerlara'><img src='assets/flag-ferlara.webp' " +
    "alt='聖フェルラーン王国の国旗（白地に金の竜と三頭のライオン）'>" +
    "<figcaption>宗主国・聖フェルラーン王国の国旗</figcaption></figure>" +
    "<h3>目的</h3><p>戦略ターン12" +
    "以内に、包囲を突破して北東の<b>エストリア城</b>を制圧し、" +
    "裏切りの真意を確かめること。道中の拠点を落として進軍ルートを開く。</p>" +
    "<button class='sub helpWideBtn' id='guideReplayBtn'>" +
    "プロローグ・案内を最初から再生</button>" +
    "<h2 id='helpCh2Head'>第二章「王都への道」オープニング</h2>" +
    "<p>エストリア城を制圧した先で待っていたのは、王妃リゼットとの問答だった。" +
    "第一章の終わりから、部隊分割までを通して再生できる" +
    "（進行やセーブデータには影響しない）。</p>" +
    "<button class='sub helpWideBtn' id='ch2ReplayBtn'>" +
    "第一章の終わりから第二章プロローグを再生</button>" +
    ch2OpeningHtml() +
    "<h3>部隊分割</h3><p>本隊は王都へ、セオを隊長とする追跡隊（セオ＋2人）は" +
    "エストリア国王のもとへ。追跡隊は第二章で出撃できないが、" +
    "本隊の半分の経験値が入る。アレン・リーナ・バルドは本隊に残る。</p>" +
    "<h2 id='helpCh3Head'>第三章「追跡隊の帰還」</h2>" +
    "<p>王城前でクラヴィスと対峙した夜、白獅子の飛翔船団が王都を焼いた。" +
    "アレンは王命を待たず王都を捨て、負傷したレオンハルト王と避難列を連れて南へ。" +
    "第二章終了時の正統性60以上ならクラヴィス将軍が参戦する。" +
    "⑤霧の渡しでセオたち追跡隊と合流し、範囲攻撃が解禁される。" +
    "水守りの里でセレーネとティアミラを見つけ、橋を落としてエストリア街道へ抜けるまでが第三章。</p>" +
    ch3OpeningHtml() +
    "</section>";
}
/* ---------- あらすじ再生: 第一章エンディング→第二章オープニング→部隊分割 ----------
   見学専用。campaign・セーブ・進行には一切触らず、終わったら
   ヘルプのあらすじ（スクロール位置も）へ戻る。エンディングの結末表示は
   現在のLEGITIMACYで判定する（第一章クリア時と同じ legitimacyEnding） */
var storyReplay = null;   /* { stage:"ending"|"opening"|"pursuit", scrollTop } */
function startStoryReplay() {
  if (storyReplay) return;
  var ending = legitimacyEnding();
  storyReplay = { stage: "ending",
    scrollTop: document.getElementById("helpScroll").scrollTop };
  document.getElementById("manualOverlay").hidden = true;
  var ov = document.getElementById("campaignEnd");
  ov.classList.remove("lose", "retreat");
  setEmblem("campaignEmblem", true);
  document.getElementById("campaignKicker").textContent = "CHAPTER CLEAR";
  document.getElementById("campaignEndTitle").textContent =
    "第一章 勝利 — " + ending.title;
  document.getElementById("campaignEndText").textContent =
    "エストリア城を制圧しました。しかし裏切りの真意はまだ分かりません。" +
    "第一章完了です。 " + ending.text;
  document.getElementById("campaignChips").innerHTML = resultChipsHTML([
    { label: "LEGITIMACY", nums: [ending.value, 100], sep: " / " },
    { label: "評価", text: ending.rank }
  ]);
  document.getElementById("campaignReward").textContent =
    "評価 " + ending.rank + "　LEGIT " + ending.value + "/100";
  var evalEl = document.getElementById("campaignEval");
  evalEl.innerHTML = "";
  evalEl.hidden = true;   /* 空の評価枠を出さない（戻るときに復元） */
  document.getElementById("campaignRetryBtn").textContent = "第二章へ";
  document.getElementById("campaignReplayCloseBtn").hidden = false;
  bgmSetScene("ending");
  presentResultOverlay(ov, "victory", true);
}
function advanceStoryReplay() {
  if (!storyReplay) return;
  storyReplay.stage = "opening";
  document.getElementById("campaignEnd").hidden = true;
  document.getElementById("campaignReplayCloseBtn").hidden = true;
  bgmSyncScene();
  var opened = openTalk(CH2_TALK.opening, "assets/field-castle.webp",
    "第二章　王都への道", {
      onClose: function () {
        if (!storyReplay) return;
        storyReplay.stage = "pursuit";
        openPursuitSelect({ replay: true });
      }
    });
  if (!opened) finishStoryReplay();
}
function finishStoryReplay() {
  if (!storyReplay) return;
  var scrollTop = storyReplay.scrollTop;
  storyReplay = null;
  closeTalk(true);
  if (typeof closePursuitSelect === "function") closePursuitSelect();
  var ov = document.getElementById("campaignEnd");
  ov.hidden = true;
  document.getElementById("campaignReplayCloseBtn").hidden = true;
  document.getElementById("campaignEval").hidden = false;
  /* 再生用に書き換えた章終了画面は、次回の updateStrategyUI で
     現在の進行どおりに描き直させる */
  delete ov.dataset.sig;
  document.getElementById("manualOverlay").hidden = false;
  var sc = document.getElementById("helpScroll");
  sc.scrollTop = scrollTop;
  requestAnimationFrame(function () { sc.scrollTop = scrollTop; });
  bgmSyncScene();
}
function helpSystemHtml() {
  return "<section class='helpSec'><h2>システム</h2>" +
    "<h3>音声</h3><p>効果音とBGMを別々に切り替えられます（設定は保存されます）。</p>" +
    "<div class='helpSysBtns'>" +
    "<button class='sub' id='helpSeBtn'>" + (seOn ? "SEオン" : "SEオフ") + "</button>" +
    "<button class='sub' id='helpBgmBtn'>" + (bgmOn ? "BGMオン" : "BGMオフ") + "</button></div>" +
    "<h3>セーブ</h3><p>戦略マップか編成の「セーブ」で1枠に保存されます" +
    "（進行・兵力・Lv・経験値・スキル・装備・クラス・物資・制圧・斥候・LEGITIMACY）。" +
    "「ロード」は2回押しで今の進行を上書きして読み込みます。</p>" +
    "<h3>データ初期化</h3><p>下の赤枠から、現在の進軍を最初からやり直せます。" +
    "セーブデータは残るので、「ロード」で戻れます。</p></section>";
}
function renderHelpMode() {
  document.querySelectorAll("#helpModes button").forEach(function (b) {
    var on = b.getAttribute("data-help-mode") === helpMode;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
  });
  document.getElementById("helpNow").hidden = helpMode !== "rule";
  document.getElementById("helpChips").hidden = helpMode !== "rule";
  document.getElementById("systemBox").hidden = helpMode !== "system";
  var content = document.getElementById("helpContent");
  var sc = document.getElementById("helpScroll");
  if (helpMode === "story" || helpMode === "system") {
    content.innerHTML = helpMode === "story" ? helpStoryHtml() : helpSystemHtml();
    sc.scrollTop = 0;
    /* タブバー等の表示切替でスクロール位置がずれるため次フレームでも戻す */
    requestAnimationFrame(function () { sc.scrollTop = 0; });
  } else {
    content.innerHTML = (helpCatsCache || []).map(function (ct) {
      return "<section class='helpSec' id='help-cat-" + ct[0] + "'><h2>" +
        ct[2] + "</h2>" + ct[3] + "</section>";
    }).join("");
    sc.scrollTop = 0;
    scrollHelpTo(helpCat, true);
  }
}
function setHelpMode(mode) {
  if (mode !== "rule" && mode !== "story" && mode !== "system") return;
  helpMode = mode;
  disarmConfirm("reset");
  document.getElementById("systemMsg").textContent = "";
  renderHelpMode();
}
function openHelp(catId) {
  helpCatsCache = helpCats();
  document.getElementById("helpChips").innerHTML = helpCatsCache.map(function (ct) {
    return "<button role='tab' data-help-cat='" + ct[0] + "'>" + ct[1] + "</button>";
  }).join("");
  var now = "";
  if (campaign) {
    now = "現在：戦略ターン " + Math.min(campaign.turn, campaign.limit) + "/" +
      campaign.limit + "・物資 " + campaign.food + "・予備 " + campaign.men +
      "・LEGIT・正統性 " + campaign.legitimacy + "/100";
    if (screenMode === "tactical" && battleNode) {
      var c = computeSupply(0), tl = turnsLeft(0);
      now += "<br>戦闘中：" + battleNode.name + "（ターン" + turn +
        "・物資 " + supply.ally.food + "、収支" + (c.net >= 0 ? "+" : "") + c.net +
        "/T" + (tl === Infinity ? "" : "・約" + tl + "T分") +
        "・最短制圧の目安" + battleNode.par + "ターン）" +
        "<button class='sub' id='briefReopenBtn'>ブリーフィング再表示</button>";
    }
  }
  document.getElementById("helpNow").innerHTML = now;
  helpMode = "rule";
  helpCat = catId || "basic";
  disarmConfirm("reset");
  document.getElementById("systemMsg").textContent = "";
  document.getElementById("manualOverlay").hidden = false;
  renderHelpMode();
  se("info");
}
/* 選択中タブを金枠＋下線で示し、タブバー内で常に見える位置へ寄せる */
function markHelpChip(catId) {
  var bar = document.getElementById("helpChips");
  bar.querySelectorAll("button").forEach(function (b) {
    var on = b.getAttribute("data-help-cat") === catId;
    b.classList.toggle("on", on);
    b.setAttribute("aria-selected", on ? "true" : "false");
    if (on) {
      var target = b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2;
      bar.scrollLeft = Math.max(0, Math.min(target,
        bar.scrollWidth - bar.clientWidth));
    }
  });
}
function scrollHelpTo(catId, instant) {
  helpCat = catId;
  markHelpChip(catId);
  var el = document.getElementById("help-cat-" + catId);
  var sc = document.getElementById("helpScroll");
  if (el && sc) {
    helpSpySuppressUntil = Date.now() + 700;
    var top = sc.scrollTop + el.getBoundingClientRect().top -
      sc.getBoundingClientRect().top - 4;
    /* 遠い項目は即時ジャンプ（長距離スムーズスクロールの待ちを避ける） */
    if (instant || coinReduceMotion ||
        Math.abs(top - sc.scrollTop) > sc.clientHeight * 2.5) sc.scrollTop = top;
    else sc.scrollTo({ top: top, behavior: "smooth" });
  }
}
function closeHelp() {
  se("cancel");
  disarmConfirm("reset");
  document.getElementById("manualOverlay").hidden = true;
  flushToast();
  tryShowLevelUp();
}
document.getElementById("helpModes").addEventListener("click", function (ev) {
  var btn = ev.target.closest ? ev.target.closest("button[data-help-mode]") : null;
  if (btn && btn.getAttribute("data-help-mode") !== helpMode) {
    setHelpMode(btn.getAttribute("data-help-mode"));
    se("select");
  }
});
document.getElementById("helpChips").addEventListener("click", function (ev) {
  var btn = ev.target.closest ? ev.target.closest("button[data-help-cat]") : null;
  if (btn) { scrollHelpTo(btn.getAttribute("data-help-cat")); se("select"); }
});
/* 本文スクロールで現在地タブを追従させる（タブ押下直後は抑止） */
var helpSpyRaf = null;
document.getElementById("helpScroll").addEventListener("scroll", function () {
  if (helpMode !== "rule") return;
  /* タブ押下のスムーズスクロール中は抑止を延ばし、止まってから追従する */
  if (Date.now() < helpSpySuppressUntil) {
    helpSpySuppressUntil = Date.now() + 250;
    return;
  }
  if (helpSpyRaf) return;
  helpSpyRaf = requestAnimationFrame(function () {
    helpSpyRaf = null;
    if (helpMode !== "rule" || Date.now() < helpSpySuppressUntil) return;
    var sc = document.getElementById("helpScroll");
    var scTop = sc.getBoundingClientRect().top;
    var current = null;
    sc.querySelectorAll(".helpSec").forEach(function (sec) {
      if (sec.getBoundingClientRect().top - scTop <= 28)
        current = sec.id.replace("help-cat-", "");
    });
    if (current && current !== helpCat) {
      helpCat = current;
      markHelpChip(current);
    }
  });
});
document.getElementById("helpNow").addEventListener("click", function (ev) {
  if (ev.target.id === "briefReopenBtn" && battleNode) {
    document.getElementById("manualOverlay").hidden = true;
    fillBriefing();
    document.getElementById("helpOverlay").hidden = false;
    se("info");
  }
});
document.getElementById("manualCloseBtn2").addEventListener("click", closeHelp);
/* あらすじタブ内ボタン（動的生成のため委譲）とシステムタブの音声切替 */
document.getElementById("helpContent").addEventListener("click", function (ev) {
  if (ev.target.id === "ch2ReplayBtn") {
    se("select");
    startStoryReplay();
  } else if (ev.target.id === "ch2JumpBtn") {
    se("select");
    var head = document.getElementById("helpCh2Head");
    var sc2 = document.getElementById("helpScroll");
    if (head && sc2)
      sc2.scrollTop += head.getBoundingClientRect().top -
        sc2.getBoundingClientRect().top - 4;
  } else if (ev.target.id === "guideReplayBtn") {
    document.getElementById("manualOverlay").hidden = true;
    seenGuides = {};
    talkSeen = {};
    pendingGuides = [];
    showGuide("strategy", "進軍の案内",
      "赤橙の「攻」をタップして「進軍」。\n" +
      "村→石橋→要塞と進み、北東のエストリア城を目指します。\n" +
      "右下の「編成」では、出撃・兵数・スキル・斥候・セーブが可能です。");
    showGuide("legitimacy", "正統性（LEGITIMACY）",
      "上部のゲージは民衆の支持（初期45）です。\n" +
      "・上昇：解放、最短制圧\n" +
      "・低下：補給・徴発・補充、敵の全滅\n" +
      "クリア時の値で結末と評価が変化します。");
    showStory();
    se("select");
  } else if (ev.target.id === "helpSeBtn") {
    document.getElementById("seBtn").click();
    ev.target.textContent = seOn ? "SEオン" : "SEオフ";
  } else if (ev.target.id === "helpBgmBtn") {
    document.getElementById("bgmBtn").click();
    ev.target.textContent = bgmOn ? "BGMオン" : "BGMオフ";
  }
});
document.querySelectorAll(".helpOpenBtn").forEach(function (b) {
  b.addEventListener("click", function () {
    openHelp(b.getAttribute("data-help-cat") || null);
  });
});
/* 状況メッセージ: 数秒で消えるトースト（常時表示しない・操作は透過）。
   urgent=true（制圧・勝敗など重要通知）は表示中の操作ヒントに上書きされず、
   逆に重要通知の表示中は操作ヒントを受け付けない。表示時間も長め。
   案内・ブリーフィング・ヘルプ表示中は保留し、閉じた後に出す
   （保留中も重要通知が操作ヒントに上書きされない）。 */
var toastTimer = null, toastHideTimer = null, pendingToast = null, pendingToastUrgent = false;
var pendingToastMs = null, pendingToastCls = null;
var toastUrgent = false;
function say(t, urgent, ms, cls) {
  if (!document.getElementById("titleOverlay").hidden ||
      !document.getElementById("talkOverlay").hidden ||
      !document.getElementById("guideBar").hidden ||
      !document.getElementById("helpOverlay").hidden ||
      !document.getElementById("manualOverlay").hidden) {
    if (!pendingToast || urgent) {
      pendingToast = t;
      pendingToastUrgent = !!urgent;
      pendingToastMs = ms || null;
      pendingToastCls = cls || null;
    }
    return;
  }
  var el = document.getElementById("toast");
  if (toastUrgent && !urgent && el.classList.contains("show")) return;
  toastUrgent = !!urgent;
  el.textContent = t;
  el.classList.toggle("urgent", !!urgent);
  el.classList.toggle("formationToast", cls === "formation");
  el.classList.remove("leaving");
  if (el.classList.contains("show")) {
    /* 文面が差し替わったら出現の緩急をやり直す */
    el.classList.remove("show");
    void el.offsetWidth;
  }
  el.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  if (toastHideTimer) { clearTimeout(toastHideTimer); toastHideTimer = null; }
  toastTimer = setTimeout(function () {
    el.classList.remove("show");
    el.classList.add("leaving");
    toastUrgent = false;
    toastHideTimer = setTimeout(function () {
      el.classList.remove("leaving", "urgent", "formationToast");
      toastHideTimer = null;
    }, coinReduceMotion ? 60 : 480);
  }, ms || (urgent ? 5800 : 3400));   /* 重要通知は余韻長め */
}

/* ---------- カットイン（拠点制圧・陥落・増援） ----------
   暗転フェード＋旗色の帯で「事件が起きた」ことを短く示す。
   制圧・陥落はタップでスキップ可（自動でも約1.5秒で消える）。
   増援は操作を塞がないミニ帯。ゲーム進行・判定には一切触れない。 */
var cutinQueue = [], cutinCurrent = null, cutinTimer = null, cutinHideTimer = null;
function showCutin(opts) {
  if (window.__FAST) return;
  var o = opts || {};
  if (o.mini && (cutinCurrent || cutinQueue.length)) return; /* 増援は重ねない */
  if (!o.mini && cutinQueue.length >= 3) cutinQueue.shift();
  cutinQueue.push(o);
  pumpCutin();
}
function pumpCutin() {
  if (cutinCurrent || !cutinQueue.length) return;
  if (cutinHideTimer) { clearTimeout(cutinHideTimer); cutinHideTimer = null; }
  var o = cutinQueue.shift();
  cutinCurrent = o;
  var el = document.getElementById("cutinOverlay");
  el.className = (o.team ? "enemy" : "ally") + (o.mini ? " mini" : " blocking");
  document.getElementById("cutinFlag").src =
    o.team ? "assets/flag-wave-enemy.webp" : "assets/flag-wave-ally.webp";
  document.getElementById("cutinKicker").textContent = o.kicker || "";
  document.getElementById("cutinTitle").textContent = o.title || "";
  document.getElementById("cutinSub").textContent = o.sub || "";
  el.hidden = false;
  se("cutin");
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { el.classList.add("on"); });
  });
  var dur = o.dur || (o.mini ? 950 : 1550);
  if (coinReduceMotion) dur = Math.min(dur, 1100);
  cutinTimer = setTimeout(dismissCutin, dur);
}
function dismissCutin() {
  if (!cutinCurrent) return;
  cutinCurrent = null;
  if (cutinTimer) { clearTimeout(cutinTimer); cutinTimer = null; }
  var el = document.getElementById("cutinOverlay");
  el.classList.remove("on");
  if (cutinHideTimer) clearTimeout(cutinHideTimer);
  cutinHideTimer = setTimeout(function () {
    el.hidden = true;
    pumpCutin();
  }, coinReduceMotion ? 60 : 240);
}
document.getElementById("cutinOverlay").addEventListener("pointerdown", function (ev) {
  ev.preventDefault();
  dismissCutin();   /* タップでスキップ（次のカットインがあれば続く） */
});

/* ---------- 行軍線（戦略〜戦術のつながり） ----------
   進軍時は現在地から進軍先へ、帰還時は逆向きに、金色の線が伸びて
   旗が移動してから画面が切り替わる。約0.95秒・タップでスキップ可。
   reduced-motionでは短い表示だけ、__FASTでは即時。判定には触れない。
   音は既定で行軍太鼓。進軍ボタン経由だけ opts.sound="shingun" で
   専用SE（剣のチャキッ、約0.48秒）に置き換える */
var marchState = null, marchRaf = null;
function finishMarch() {
  if (!marchState) return;
  var done = marchState.done;
  marchState = null;
  if (marchRaf) { cancelAnimationFrame(marchRaf); marchRaf = null; }
  document.getElementById("marchOverlay").hidden = true;
  document.body.classList.remove("marching");
  if (screenMode === "strategy") drawStrategy();
  if (done) done();
  /* 行軍の後に戦後表示が出なければ、ここで結果BGMを区切る
     （出た場合はその表示を閉じるタップまで保持） */
  maybeReleaseResultBgm();
}
function cancelMarch() {
  if (!marchState) return;
  marchState = null;
  if (marchRaf) { cancelAnimationFrame(marchRaf); marchRaf = null; }
  document.getElementById("marchOverlay").hidden = true;
  document.body.classList.remove("marching");
}
function playMarch(fromId, toId, label, done, opts) {
  se(opts && opts.sound ? opts.sound : "marchDrum");
  var from = NODES[fromId], to = NODES[toId];
  if (!from || !to || fromId === toId || window.__FAST ||
      screenMode !== "strategy") {
    if (done) done();
    return;
  }
  if (marchState) finishMarch();
  var dur = coinReduceMotion ? 340 : 950;
  marchState = { fromId: fromId, toId: toId, p: 0, t0: performance.now(),
                 dur: dur, done: done || null };
  document.getElementById("marchLabel").innerHTML =
    label.replace(/&/g, "&amp;").replace(/</g, "&lt;") +
    "<small>タップでスキップ</small>";
  document.getElementById("marchOverlay").hidden = false;
  document.body.classList.add("marching");
  drawStrategy();
  var step = function (now) {
    if (!marchState) return;
    var raw = Math.min(1, (now - marchState.t0) / marchState.dur);
    marchState.p = coinReduceMotion ? 1 :
      raw < 0.5 ? 2 * raw * raw : 1 - Math.pow(-2 * raw + 2, 2) / 2;
    drawStrategy();
    if (raw >= 1) { finishMarch(); return; }
    marchRaf = requestAnimationFrame(step);
  };
  marchRaf = requestAnimationFrame(step);
}
document.getElementById("marchOverlay").addEventListener("pointerdown", function (ev) {
  ev.preventDefault();
  ev.stopPropagation();
  /* 寄り道出現演出中はタップでスキップ（キャンセル音は鳴らさない） */
  if (typeof ch3RoadReveal !== "undefined" && ch3RoadReveal &&
      ch3RoadReveal.start) {
    ch3FinishRoadReveal();
    return;
  }
  se("cancel");
  finishMarch();
});
/* ============================================================
   勝敗・章終了画面: 額縁＋リボン＋リザルトチップ＋3段階演出
   0-.35s 着弾（暗転→フラッシュ→紋章着地＋ファンファーレ）
   .35-.9s 光沢スイープ＋金粒子（敗北は粒子なし・重い着地）
   .9-1.3s 題字フェードイン＋チップのカウントアップ
   ボタンは1.5sで有効化。画面タップ1回で即完了状態へスキップ。
   reduced-motion / __FAST では静止した完了状態を即表示する。
   表示専用: 判定・報酬・LEGITIMACYの数値はここでは変更しない
   （確定は従来どおり concludeBattle 側）。
   ============================================================ */
function resultEsc(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
}
/* チップ定義: {label, nums:[..], sep} はカウントアップ、{label, text} は文字 */
function resultChipsHTML(chips) {
  return chips.map(function (c) {
    var val = c.nums ?
      c.nums.map(function (n) {
        return "<span class='rcNum' data-target='" + n + "'>0</span>";
      }).join("<span class='rcSep'>" + resultEsc(c.sep || " - ") + "</span>") :
      "<span class='rcText'>" + resultEsc(c.text) + "</span>";
    return "<div class='resultChip'><span class='rcLabel'>" +
      resultEsc(c.label) + "</span><span class='rcValue'>" + val +
      "</span></div>";
  }).join("");
}
function resultSetCounts(ov, value) {
  ov.querySelectorAll(".rcNum").forEach(function (el) {
    el.textContent = value == null ? el.getAttribute("data-target") : value;
  });
}
function resultBuildSparks(ov) {
  var box = ov.querySelector(".resultSparks");
  if (!box || box.children.length) return;
  /* 決定的な配置（毎回同じ舞い方）。左右へ少量だけ散らす */
  var dirs = [[-118,-64],[-92,-96],[-132,-18],[-76,-38],[-104,26],[-58,-118],
              [118,-64],[92,-96],[132,-18],[76,-38],[104,26],[58,-118],
              [-40,-132],[40,-132]];
  dirs.forEach(function (d, i) {
    var s = document.createElement("i");
    s.style.setProperty("--tx", d[0] + "px");
    s.style.setProperty("--ty", d[1] + "px");
    s.style.setProperty("--d", (i % 5) * 0.045 + "s");
    box.appendChild(s);
  });
}
function resultFxState(ov) {
  if (!ov._resultFx)
    ov._resultFx = { timers: [], raf: 0, done: true, sound: null,
                     suppressClickUntil: 0 };
  return ov._resultFx;
}
function resultClearFx(ov) {
  var st = resultFxState(ov);
  st.timers.forEach(clearTimeout);
  st.timers = [];
  if (st.raf) cancelAnimationFrame(st.raf);
  st.raf = 0;
  return st;
}
function resultSetButtons(ov, enabled) {
  ov.querySelectorAll(".resultActions button").forEach(function (b) {
    b.disabled = !enabled;
  });
}
/* 演出を完了状態にする（自然終了・タップスキップ共通）。
   未再生の着地音があればここで鳴らす */
function finishResultFx(ov) {
  var st = resultClearFx(ov);
  if (st.done) return;
  st.done = true;
  ov.classList.add("fx-done");
  resultSetCounts(ov, null);
  resultSetButtons(ov, true);
  if (st.sound) { se(st.sound); st.sound = null; }
}
function presentResultOverlay(ov, sound, drum) {
  var st = resultClearFx(ov);
  resultBuildSparks(ov);
  var reduced = coinReduceMotion || window.__FAST ||
    (window.matchMedia &&
     window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  ov.classList.remove("fx-play", "fx-done");
  ov.hidden = false;
  if (reduced) {
    st.done = true; st.sound = null;
    ov.classList.add("fx-done");
    resultSetCounts(ov, null);
    resultSetButtons(ov, true);
    if (sound) se(sound);
    return;
  }
  st.done = false;
  st.sound = sound || null;
  resultSetCounts(ov, 0);
  resultSetButtons(ov, false);
  void ov.offsetWidth;   /* アニメーションを頭から再生する */
  ov.classList.add("fx-play");
  var heavy = ov.classList.contains("lose") ||
              ov.classList.contains("retreat");
  var landAt = heavy ? 540 : 330;          /* 着地の瞬間に音 */
  var countAt = heavy ? 980 : 900;         /* カウントアップ開始 */
  var countDur = heavy ? 260 : 400;        /* 敗北は控えめに短く */
  st.timers.push(setTimeout(function () {
    if (st.done) return;
    if (drum) se("cutin");                 /* 着地の打撃音（勝利のみ） */
    if (st.sound) { se(st.sound); st.sound = null; }
  }, landAt));
  st.timers.push(setTimeout(function () {
    if (st.done) return;
    var t0 = performance.now();
    var step = function (now) {
      if (st.done) return;
      var p = Math.min(1, (now - t0) / countDur);
      var e = 1 - Math.pow(1 - p, 3);
      ov.querySelectorAll(".rcNum").forEach(function (el) {
        el.textContent = Math.round(
          parseInt(el.getAttribute("data-target"), 10) * e);
      });
      if (p < 1) st.raf = requestAnimationFrame(step);
      else resultSetCounts(ov, null);
    };
    st.raf = requestAnimationFrame(step);
  }, countAt));
  /* ボタンは集計の後に0.2s遅れて有効化（連打事故防止） */
  st.timers.push(setTimeout(function () { finishResultFx(ov); }, 1500));
}
/* タップ1回で即完了。スキップ直後のクリックはボタンへ通さない */
["endOverlay", "campaignEnd"].forEach(function (id) {
  var ov = document.getElementById(id);
  ov.addEventListener("pointerdown", function (ev) {
    var st = resultFxState(ov);
    if (st.done) return;
    ev.preventDefault();
    ev.stopPropagation();
    st.suppressClickUntil = performance.now() + 400;
    finishResultFx(ov);
  }, true);
  ov.addEventListener("click", function (ev) {
    if (performance.now() < resultFxState(ov).suppressClickUntil) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  }, true);
});
document.addEventListener("keydown", function (ev) {
  if (ev.key !== "Enter" && ev.key !== " " && ev.key !== "Escape") return;
  ["endOverlay", "campaignEnd"].forEach(function (id) {
    var ov = document.getElementById(id);
    if (!ov.hidden && !resultFxState(ov).done) finishResultFx(ov);
  });
});
/* 互換用（検証フック）: 現在の内容のまま勝敗画面を出す */
function presentEndOverlay() {
  presentResultOverlay(document.getElementById("endOverlay"), null, false);
}
/* 結果確定時（concludeBattle）に加算されるLEGITIMACYの見込み。
   concludeBattle の加算順・クランプをそのまま写した表示専用計算で、
   数値そのものは変更しない */
function projectedLegit() {
  if (!over || !battleNode || !campaign) return null;
  var v = campaign.legitimacy, start = v;
  var apply = function (d) { v = Math.max(0, Math.min(100, v + d)); };
  if (over.win) {
    apply(3);
    if ((over.reason === "capture" ||
         (battleNode.chapter >= 2 && over.reason !== "annihilate")) &&
        battleNode.par) {
      if (turn <= battleNode.par) apply(4);
      else if (turn <= battleNode.par + 2) apply(2);
    }
    if (over.reason === "annihilate")
      apply(battleNode.chapter === 2 ? -9 : -3);
    if (over.reason === "enemySupply") apply(2);
    if (battleNode.chapter === 2 &&
        (over.reason === "evacuate" || over.reason === "reach")) apply(5);
    if (battleNode.id === 4 && battleNode.chapter === 2) apply(4);
    if (battleNode.chapter === 3 &&
        typeof ch3ProjectedLegit === "function")
      apply(ch3ProjectedLegit(battleNode));
  } else {
    apply(-3);
  }
  return { delta: v - start, value: v };
}
function legitRewardText() {
  var p = projectedLegit();
  if (!p) return "";
  return "LEGIT " + (p.delta > 0 ? "+" : "") + p.delta + "→" + p.value;
}
/* 戦闘結果（勝利・敗北・撤退）の表示。over / turn / BASES / battleNode を読む */
function showBattleResult() {
  var ov = document.getElementById("endOverlay");
  var win = over.win, retreat = !!over.retreat;
  setEmblem("endEmblem", win);
  ov.classList.toggle("lose", !win && !retreat);
  ov.classList.toggle("retreat", retreat);
  document.getElementById("endKicker").textContent =
    retreat ? "RETREAT" : win ? "VICTORY" : "DEFEAT";
  document.getElementById("endTitle").textContent =
    retreat ? "撤退" : win ? "勝利" : "敗北";
  document.getElementById("endText").textContent = over.text;
  var reasonLabel = {
    capture: "制圧", annihilate: "全滅", enemySupply: "物資切れ",
    evacuate: "退避成功", reach: "到達", evacFail: "退避失敗",
    homeFall: "陥落", allyAnnihilate: "全滅", allySupply: "物資切れ",
    retreat: "撤退"
  }[over.reason] || (win ? "制圧" : "敗北");
  document.getElementById("endChips").innerHTML = resultChipsHTML([
    { label: "TURNS", nums: [turn] },
    { label: "拠点 自軍-敵軍", nums: [ownedBases(0).length, ownedBases(1).length] },
    { label: reasonLabel, text: battleNode ? battleNode.name : "-" }
  ]);
  var reward;
  if (win && battleNode && (battleNode.rewardFood || battleNode.rewardMen))
    reward = "報酬 物資+" + battleNode.rewardFood + "・予備兵+" +
      battleNode.rewardMen + "・兵力40%回復";
  else if (win)
    reward = "出撃部隊の兵力40%回復";
  else
    reward = "損耗持ち帰り・兵力10%回復";
  var legit = legitRewardText();
  document.getElementById("endReward").textContent =
    reward + (legit ? "　" + legit : "");
  /* 章クリア戦の後は編成ではなく章終了画面へ進む */
  document.getElementById("endFormationBtn").hidden =
    !!(win && battleNode && battleNode.final);
  document.getElementById("retryBtn").textContent = "次へ";
  presentResultOverlay(ov, win ? "victory" : "defeatEnd", win);
}
/* デバッグ単体再生用（実戦の数値は使わない見本） */
function showDebugResult(win) {
  var ov = document.getElementById("endOverlay");
  setEmblem("endEmblem", win);
  ov.classList.toggle("lose", !win);
  ov.classList.remove("retreat");
  document.getElementById("endKicker").textContent = win ? "VICTORY" : "DEFEAT";
  document.getElementById("endTitle").textContent = win ? "勝利" : "敗北";
  document.getElementById("endText").textContent = win ?
    "川辺の村を制圧しました。（演出テスト）" :
    "マリティア軍本陣が陥落しました。（演出テスト）";
  document.getElementById("endChips").innerHTML = resultChipsHTML([
    { label: "TURNS", nums: [5] },
    { label: "拠点 自軍-敵軍", nums: win ? [7, 0] : [2, 5] },
    { label: win ? "制圧" : "陥落", text: win ? "川辺の村" : "遠征軍野営地" }
  ]);
  document.getElementById("endReward").textContent = win ?
    "報酬 物資+120・予備兵+50・兵力40%回復　LEGIT +7→52" :
    "損耗持ち帰り・兵力10%回復　LEGIT -3→42";
  document.getElementById("endFormationBtn").hidden = false;
  document.getElementById("retryBtn").textContent = "次へ";
  presentResultOverlay(ov, win ? "victory" : "defeatEnd", win);
}
/* 結果BGMの区切り判定。保持中は戦略画面へ戻っても戦略曲へ
   切り替わらず、戦後の行軍・案内・加入・レベルアップ表示の
   間も勝利／敗北曲が鳴り続ける。区切りはボタン操作だけ:
   「編成へ」は即・編成曲へ、「次へ」は戦後表示が無ければ即・
   戦略曲へ、あれば最後の表示を閉じるタップで戦略曲へ。
   章終了（campaign.over）では ending／defeat をそのまま続ける */
function resultPostPending(info) {
  return !!(postBattlePending || levelUpCurrent || levelUpQueue.length ||
    (info && (info.recruitedNow || info.guidePending)) ||
    pendingGuides.length ||
    !document.getElementById("talkOverlay").hidden ||
    !document.getElementById("recruitOverlay").hidden ||
    !document.getElementById("guideBar").hidden);
}
function settleResultBgm(target, info) {
  if (!bgmResultHoldActive()) { bgmSyncScene(); return; }
  if (campaign && campaign.over) {
    bgmClearResultHold();
    bgmSyncScene();   /* ending／defeat を切らさず続ける */
    return;
  }
  if (target === "prep") { bgmReleaseResult("prep"); return; }
  if (resultPostPending(info)) { bgmSyncScene(); return; }
  bgmReleaseResult("strategy");
}
function maybeReleaseResultBgm() {
  if (!bgmResultHoldActive()) return;
  if (campaign && campaign.over) {
    bgmClearResultHold();
    bgmSyncScene();
    return;
  }
  if (screenMode !== "strategy" || marchState) return;
  if (resultPostPending(null)) return;
  if (!document.getElementById("endOverlay").hidden ||
      !document.getElementById("campaignEnd").hidden) return;
  bgmReleaseResult(
    document.getElementById("formationOverlay").hidden ?
      "strategy" : "prep");
}

/* 2度押し確認の共通ヘルパー（撤退・ロード・振り直し・リセット・クラス変更）。
   ルール統一: 1回目で文言が「○○？」になりトーストで確認メッセージ、
   4秒以内にもう一度押すと確定、4秒で自動解除して元の文言に戻る。
   別の確認を始めたら前の確認は解除する。onExpireは再描画が必要な画面用。 */
var armState = { key: null, timer: null, btn: null, orig: "", onExpire: null };
function disarmConfirm(key) {
  if (!armState.key) return;
  if (key && armState.key !== key && armState.key.indexOf(key) !== 0) return;
  clearTimeout(armState.timer);
  if (armState.btn) armState.btn.textContent = armState.orig;
  armState.key = null; armState.btn = null; armState.onExpire = null;
}
function confirmTwice(key, btn, armLabel, msg, onConfirm, onExpire, quiet) {
  if (armState.key === key) {
    var orig = armState.orig;
    clearTimeout(armState.timer);
    armState.key = null; armState.btn = null; armState.onExpire = null;
    if (btn) btn.textContent = orig;
    onConfirm();
    return true;
  }
  disarmConfirm();
  armState.key = key;
  armState.btn = btn || null;
  armState.orig = btn ? btn.textContent : "";
  armState.onExpire = onExpire || null;
  if (btn) btn.textContent = armLabel;
  se("error");
  if (!quiet) say(msg);
  clearTimeout(armState.timer);
  armState.timer = setTimeout(function () {
    if (armState.key === key) {
      var exp = armState.onExpire;
      disarmConfirm(key);
      if (exp) exp();
    }
  }, 4000);
  return false;
}


/* ---------- 編成画面（顔一覧＋横フリックカード） ----------
   隊数は固定しない: 顔一覧もカードも availableRosterIndices() から
   生成する。顔一覧は人数に応じて縮み、収まらなければ横スクロール。
   カードは scroll-snap で1枚ずつ止まり、両端に次が少し覗く。
   スライダー上では touch-action でフリックを無効化する（CSS側）。 */
var formationCarouselLock = false;   /* プログラム的スクロール中は選択を追従させない */
var formationScrollRaf = 0;
var formationHintDone = false;   /* 顔タップで出撃切替できたら案内行を消す */
function animateFormationHp() {
  var anim = formationHpAnim;
  formationHpAnim = null;
  if (!anim || anim.from === anim.to) return;
  var el = document.querySelector(
    ".formationCard[data-i='" + anim.i + "'] .heroHpNum");
  if (!el || formationSelIndex !== anim.i) return;
  var setNum = function (v) {
    if (el.tagName === "INPUT") el.value = v; else el.textContent = v;
  };
  if (coinReduceMotion || window.__FAST) {
    setNum(anim.to);
    return;
  }
  var token = ++formationHpAnimToken;
  var t0 = performance.now(), dur = 360;
  function step(now) {
    if (token !== formationHpAnimToken || !el.isConnected) return;
    var p = Math.min(1, (now - t0) / dur);
    var eased = 1 - Math.pow(1 - p, 3);
    setNum(Math.round(anim.from + (anim.to - anim.from) * eased));
    if (p < 1) requestAnimationFrame(step);
  }
  setNum(anim.from);
  requestAnimationFrame(step);
}
function formationCardEl(i) {
  return document.querySelector(".formationCard[data-i='" + i + "']");
}
/* 選択状態の見た目だけを更新（再描画しないのでフリックの勢いを殺さない） */
function markFormationSelection() {
  var faces = document.querySelectorAll("#formationFaces .facePick");
  faces.forEach(function (b) {
    var on = parseInt(b.getAttribute("data-i"), 10) === formationSelIndex;
    b.classList.toggle("selected", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
    /* 再描画なしで選択だけ変わる経路（顔タップ・フリック）でも
       「もう一度タップで切替」の案内が選択中の顔に付くようにする */
    var nm = b.getAttribute("data-name");
    if (nm) {
      var deployed = b.classList.contains("deployed");
      b.setAttribute("aria-label", nm +
        (deployed ? "（出撃中）" : "（待機）") +
        (b.classList.contains("ccReady") ? "（クラスチェンジ可能）" : "") +
        (on ? "。もう一度タップで" + (deployed ? "待機" : "出撃") + "に切り替え" :
              "。タップで選択"));
    }
    if (on && b.scrollIntoView)
      b.scrollIntoView({ block: "nearest", inline: "nearest" });
  });
  document.querySelectorAll(".formationCard").forEach(function (c) {
    c.classList.toggle("current",
      parseInt(c.getAttribute("data-i"), 10) === formationSelIndex);
  });
}
function scrollFormationTo(i, smooth) {
  var box = document.getElementById("formationCarousel");
  var card = formationCardEl(i);
  if (!box || !card) return;
  /* offsetLeft はスクロール容器のパディング分ずれるため矩形中心で合わせる */
  var br = box.getBoundingClientRect(), cr = card.getBoundingClientRect();
  var left = box.scrollLeft +
    (cr.left + cr.width / 2) - (br.left + br.width / 2);
  var maxLeft = box.scrollWidth - box.clientWidth;
  left = Math.max(0, Math.min(maxLeft, left));
  formationCarouselLock = true;
  scrollFormationTo._target = left;
  box.scrollTo({ left: left, behavior: smooth && !coinReduceMotion &&
    !window.__FAST ? "smooth" : "auto" });
  /* smooth の間も選択追従を止め、到着（または時間切れ）で解除する */
  clearTimeout(scrollFormationTo._t);
  scrollFormationTo._t = setTimeout(function () {
    formationCarouselLock = false;
  }, smooth ? 1600 : 60);
}
function selectFormationUnit(i, smooth) {
  if (!rosterAvailable(i)) return;
  var changed = formationSelIndex !== i;
  formationSelIndex = i;
  if (changed) {
    se("select");
    var card = formationCardEl(i);
    var coin = card ? card.querySelector(".heroCoin") : null;
    if (coin && smooth) {
      coin.classList.remove("flip");
      void coin.offsetWidth;
      coin.classList.add("flip");
    }
  }
  markFormationSelection();
  scrollFormationTo(i, smooth);
}
/* 選択中の顔をもう一度タップ: 出撃／待機を切り替える。
   切替後は出撃組=左・待機組=右に並び替わるので、顔が滑って
   移動する動き（FLIP）でどこへ行ったか分かるようにする。
   上限・最低1隊で切り替わらなかった時は並びも動かない */
function toggleDeployFromFace(i) {
  var before = {};
  document.querySelectorAll("#formationFaces .facePick").forEach(function (b) {
    before[b.getAttribute("data-i")] = b.getBoundingClientRect().left;
  });
  var wasOn = deployedIndices().indexOf(i) >= 0;
  toggleDeploy(i);   /* 再描画まで行う */
  if ((deployedIndices().indexOf(i) >= 0) === wasOn) return;
  if (!formationHintDone) {
    formationHintDone = true;
    var hint = document.getElementById("formationFaceHint");
    if (hint) hint.hidden = true;
  }
  if (coinReduceMotion || window.__FAST) return;
  document.querySelectorAll("#formationFaces .facePick").forEach(function (b) {
    var prev = before[b.getAttribute("data-i")];
    if (prev == null) return;
    var dx = prev - b.getBoundingClientRect().left;
    if (!dx) return;
    b.style.transition = "none";
    b.style.transform = "translateX(" + dx + "px)";
    b.style.zIndex = "3";
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        b.style.transition = "transform .32s cubic-bezier(.2,.8,.25,1)";
        b.style.transform = "";
        setTimeout(function () {
          b.style.transition = ""; b.style.zIndex = "";
        }, 360);
      });
    });
  });
}
/* フリック中: 中央に最も近いカードを選択として追従させる */
function formationCarouselSync() {
  var box = document.getElementById("formationCarousel");
  if (!box || document.getElementById("formationOverlay").hidden) return;
  if (formationCarouselLock) {
    if (Math.abs(box.scrollLeft - (scrollFormationTo._target || 0)) < 3)
      formationCarouselLock = false;
    return;
  }
  var br = box.getBoundingClientRect();
  var center = br.left + br.width / 2;
  var best = null, bd = Infinity;
  document.querySelectorAll(".formationCard").forEach(function (c) {
    var cr = c.getBoundingClientRect();
    var d = Math.abs(cr.left + cr.width / 2 - center);
    if (d < bd) { bd = d; best = c; }
  });
  if (!best) return;
  var i = parseInt(best.getAttribute("data-i"), 10);
  if (i !== formationSelIndex && rosterAvailable(i)) {
    formationSelIndex = i;
    se("select");
    markFormationSelection();
  }
}
function formationCardHTML(i, dep) {
  var r = ALLY_ROSTER[i], t = TYPE[r.kind];
  var lv = campaign.rosterLv[i], max = rosterMax(i);
  var hp = campaign.rosterHp[i], on = dep.indexOf(i) >= 0;
  var st = rosterStats(i), sp = rosterSpRemaining(i);
  var cl = rosterClass(i);
  var expPct = lv >= LV_MAX ? 100 :
    Math.round(campaign.rosterExp[i] / expNeed(lv) * 100);
  var sliderMax = Math.max(1, Math.min(max, hp + campaign.men));
  var fillPct = Math.round(hp / max * 100);
  var nearCap = hp >= max * 0.9;
  var eqIds = equippedIds(i);
  var emblems = "";
  for (var ei = 0; ei < equipSlots(i); ei++) {
    var eqDef = eqIds[ei] ? SKILL_BY_ID[eqIds[ei]] : null;
    emblems += eqDef ?
      "<span class='heroEmblem" + (eqDef.img ? " img" : "") + "' title='" + eqDef.name +
        "' aria-label='装備中 " + eqDef.name + "'>" +
        (eqDef.img ? "<img src='" + eqDef.img + "' alt='' aria-hidden='true'>" :
          eqDef.icon) + "</span>" :
      "<span class='heroEmblem empty' aria-label='装備枠 空き'>・</span>";
  }
  var faceKey = faceKeyForRoster(r);
  /* CC済みで立ち絵がある姿は、顔タップで全身を見られる */
  var stand = cl ? standArtFor(r, cl.id) : null;
  var classKey = CLASS_ICON_BY_KIND[r.kind];
  /* 兵科ミニバッジ（UI刷新フェーズ4素材）。未対応の兵科は従来アイコン */
  var kindBadge = { "騎":"cavalry", "歩":"infantry", "弓":"archer",
    "重":"armor", "術":"mage", "槍":"spear", "巨":"giant", "将":"general" }[r.kind];
  return "<article class='formationCard" +
      (i === formationSelIndex ? " current" : "") + (on ? "" : " bench") +
      "' data-i='" + i + "' aria-label='" + r.name + t.label + "'>" +
    "<div class='heroTop'>" +
      (stand ? "<button type='button' class='heroCoin heroCoinBtn' data-act='stand'" +
          " data-i='" + i + "' aria-label='" + r.name + "（" + cl.name +
          "）の立ち絵を見る'>" :
        "<div class='heroCoin'>") +
        (on ? "<img class='heroDeployFlag' src='assets/flag-icon-ally.webp' alt='出撃中'>" : "") +
        "<div class='heroCoinInner'>" +
          "<img class='heroFace" + (unitCircleSrc(faceKey) ? " unitCircle" : "") +
            "' src='" + (unitCircleSrc(faceKey) ||
              "assets/faces/" + faceKey + ".webp") + "' alt='" + r.name + "'>" +
          "<img class='heroCoinBack' src='assets/class-icons/" + classKey +
            "-ally.webp' alt='' aria-hidden='true'>" +
        "</div>" +
        "<img class='heroClassIcon' src='" + (kindBadge ?
          "assets/ui/kind-" + kindBadge + ".webp" :
          "assets/class-icons/" + classKey + "-ally.webp") +
          "' alt='' aria-hidden='true'>" +
        "<span class='heroEmblems'>" + emblems + "</span>" +
        (stand ? "<span class='standChip' aria-hidden='true'>立ち絵</span>" : "") +
      (stand ? "</button>" : "</div>") +
      "<div class='heroInfo'>" +
        "<div class='heroName'>" + r.name +
          "<span class='heroKind'>" + t.label + "</span>" +
          (inPursuit(i) ?
            "<span class='heroPursuit'>追跡隊・出撃不可（経験値半分）</span>" :
            "") + "</div>" +
        "<div class='heroSub'>" +
          "<span>Lv <b>" + lv + "</b></span>" +
          "<span>経験値 <b>" + (lv >= LV_MAX ? "MAX" :
            campaign.rosterExp[i] + "/" + expNeed(lv)) + "</b></span>" +
          "<span>" + (cl ? "<b>" + cl.name + "</b>" : "未チェンジ") + "</span>" +
          (sp > 0 ? "<span class='spReady'>SP残り " + sp + "</span>" :
                    "<span>SP 0</span>") +
        "</div>" +
        "<div class='bar exp heroExp' aria-hidden='true'><i style='width:" +
          expPct + "%'></i></div>" +
      "</div>" +
    "</div>" +
    /* 能力値は顔の横の狭い列に入れず、カード全幅の1行に置く（重なり防止） */
    "<div class='heroStats'>" +
      "<div class='heroStat'><span>攻撃</span><b>" + st.atk + "</b></div>" +
      "<div class='heroStat'><span>防御</span><b>" + st.def + "</b></div>" +
      "<div class='heroStat'><span>移動</span><b>" + st.mv + "</b></div>" +
      "<div class='heroStat'><span>射程</span><b>" + st.rg + "</b></div>" +
      "<div class='heroStat'><span>規模</span><b class='heroSizeVal'>" + (st.r * 2) + "</b></div>" +
    "</div>" +
    "<div class='heroHpRow" + (nearCap ? " nearCap" : "") + "'>" +
      "<span class='heroHpLabel'>兵数</span>" +
      "<input class='heroHpNum' type='number' inputmode='numeric' min='1' max='" +
        sliderMax + "' step='1' value='" + hp + "' data-i='" + i +
        "' aria-label='" + r.name + "の兵数を直接入力' title='タップで兵数を入力'>" +
      "<span class='heroHpMax'>/ " + max + "（指揮上限）</span>" +
      "<span class='heroHpState'>" + (on ? "出撃中" : "待機") + "</span>" +
    "</div>" +
    "<div class='bar hp heroHpGauge" + (nearCap ? " nearCap" : "") +
      "' aria-hidden='true'><i style='width:" + fillPct + "%'></i></div>" +
    "<div class='heroSliderRow'>" +
      "<button data-act='minus' data-i='" + i + "'" +
        (hp <= 1 ? " disabled" : "") + ">−" + ALLOC_STEP + "</button>" +
      "<span class='sliderWrap'><input type='range' min='1' max='" + sliderMax +
        "' step='1' value='" + hp + "' data-i='" + i +
        "' class='formationHpSlider" + (nearCap ? " nearCap" : "") +
        "' style='--fill:" + fillPct + "%' aria-label='" + r.name + "の兵数'>" +
        "<span class='sliderTicks' aria-hidden='true'></span></span>" +
      "<button data-act='plus' data-i='" + i + "'" +
        (hp >= max || campaign.men <= 0 ? " disabled" : "") +
        ">＋" + ALLOC_STEP + "</button>" +
      "<button data-act='fill' data-i='" + i + "'" +
        (hp >= max || campaign.men <= 0 ? " disabled" : "") + ">上限</button>" +
    "</div>" +
    /* 出撃／待機の切替は上の顔一覧で行う（選択中の顔をもう一度タップ）。
       下段はスキル／クラスだけを横いっぱいに置く */
    "<div class='heroActions'>" +
      "<div class='heroRoundBtns'>" +
        "<button class='roundEntry" + (sp >= 2 ? " ready" : "") +
          "' data-act='skill' data-i='" + i + "' aria-label='スキル'>" +
          "<img class='roundIconImg' src='assets/skill-icons/skill-button.webp' alt=''>" +
          "<span class='roundLabel'>スキル</span>" +
          (sp > 0 ? "<span class='roundBadge'>" + sp + "</span>" : "") +
        "</button>" +
        "<button class='roundEntry" + (!cl && lv >= CLASS_CHANGE_LV ? " ready" : "") +
          (!cl && lv < CLASS_CHANGE_LV ? " locked" : "") +
          "' data-act='class' data-i='" + i + "'" +
          (!cl && lv < CLASS_CHANGE_LV ? " disabled" : "") +
          " aria-label='クラスチェンジ" +
          (!cl && lv < CLASS_CHANGE_LV ? "（Lv" + CLASS_CHANGE_LV + "で解放）" : "") +
          "'><img class='roundIconImg' src='assets/class-icons/class-change-button.webp' alt=''>" +
          "<span class='roundLabel'>" +
          (cl ? cl.name : "クラス") + "</span>" +
          (cl ? "" : "<span class='roundSub'>" +
            (lv >= CLASS_CHANGE_LV ? "可能" : "Lv" + CLASS_CHANGE_LV) +
            "</span>") + "</button>" +
      "</div>" +
    "</div></article>";
}
function renderScoutList() {
  var sh = "";
  NODES.forEach(function (node) {
    if (!node.template || campaign.owned[node.id]) return;
    /* 出現前の寄り道（第三章）は斥候一覧にも出さない */
    if (typeof stratNodeVisible === "function" && !stratNodeVisible(node))
      return;
    var known = intelKnown(node), left = campaign.scouts[node.id];
    var detail, btn;
    if (known) {
      detail = (canAttack(node) ? "前線・情報あり" : "斥候で調査済み") +
        "：敵" + node.enemyCount + "隊／報酬 物資+" + node.rewardFood +
        "・予備+" + node.rewardMen + "／駐留収入 物資+" + node.incomeFood +
        "・予備+" + node.incomeMen +
        (nodeHasRecruit(node) ?
          "<br><b>思わぬ仲間と出会えることも？</b>" : "");
      btn = "<button disabled>判明済</button>";
    } else if (left != null) {
      detail = "守備隊 ？隊／報酬 ？／収入 ？<br>斥候中：あと<b>" + left +
        "戦略ターン</b>で判明";
      btn = "<button disabled>斥候中 あと" + left + "</button>";
    } else {
      detail = "守備隊 ？隊／報酬 ？／収入 ？";
      btn = "<button class='scoutGo' data-act='scout' data-node='" + node.id + "'" +
        (campaign.food < SCOUT_COST || campaign.over ? " disabled" : "") +
        ">斥候<br>物資" + SCOUT_COST + "・" + scoutTurnsFor(node) + "ターン後</button>";
    }
    /* 最大出撃数は自軍側の条件なので、敵情報が不明でも表示する */
    sh += "<div class='scoutRow'><div class='info'><span class='nm'>" + node.name +
      "</span>　最大出撃 <b>" + deployMaxFor(node) + "隊</b><br>" +
      detail + "</div>" + btn + "</div>";
  });
  document.getElementById("scoutList").innerHTML =
    sh || "<p>敵拠点はすべて制圧済みです。</p>";
  /* 斥候ウインドウ表示中だけメッセージを写す（兵数配分等の文を持ち込まない） */
  if (!document.getElementById("scoutOverlay").hidden)
    document.getElementById("scoutMsg").textContent = formationMsg;
}
function renderFormation() {
  if (!campaign) return;
  var dep = deployedIndices();
  var available = availableRosterIndices();
  if (available.indexOf(formationSelIndex) < 0)
    formationSelIndex = available[0] != null ? available[0] : 0;
  /* 上部情報バー: ピル型バッジ4つ（ラベル小・数値太字等幅）。LEGITには補助ラベル */
  document.getElementById("formationSummary").innerHTML =
    "<span class='sumItem'><span class='sumDim'>戦略T</span><b>" +
      Math.min(campaign.turn, campaign.limit) + "/" + campaign.limit + "</b></span>" +
    "<span class='sumItem'><span class='sumDim'>物資</span><b>" + campaign.food + "</b></span>" +
    "<span class='sumItem'><span class='sumDim'>予備兵</span><b>" + campaign.men + "</b></span>" +
    "<span class='sumItem legit'><span class='sumDim'>LEGIT・正統性</span><b>" +
      campaign.legitimacy + "<span class='sumUnit'>/100</span></b></span>";
  var flags = "<span class='flagLabel'>出撃</span>";
  for (var fi = 0; fi < deployCap(); fi++) {
    flags += "<span class='flagSlot" + (fi < dep.length ? "" : " empty") +
      "'><img src='assets/flag-icon-ally.webp' alt=''></span>";
  }
  flags += "<span class='flagCount'><b>" + dep.length + "</b>/" + deployCap() +
    "隊　全" + available.length + "隊" +
    (campaign.chapter === 2 ||
      (campaign.chapter === 3 && !(campaign.ch3 && campaign.ch3.theoJoined)) ?
      "（追跡隊3人は出撃不可）" : "") + "</span>";
  document.getElementById("deployFlags").innerHTML = flags;
  showFormationToast();

  /* 顔一覧: 出撃組を左、待機組を右に寄せて並べる（各組の中は名簿順）。
     出撃中=青リング、待機=暗く、選択中=金リング。Lvバッジは出さない
     （Lvはカード側で示す）。クラスチェンジ可能（Lv条件到達・未チェンジ）は
     光のきらめきで示す。タップで選択してカードへジャンプし、選択中の顔を
     もう一度タップすると出撃／待機が切り替わる */
  var faceOrder = available.filter(function (i) { return dep.indexOf(i) >= 0; })
    .concat(available.filter(function (i) { return dep.indexOf(i) < 0; }));
  var benchSeen = false;
  document.getElementById("formationFaces").innerHTML = faceOrder.map(function (i) {
    var r = ALLY_ROSTER[i], on = dep.indexOf(i) >= 0;
    var sel = i === formationSelIndex;
    var benchFirst = !on && !benchSeen;
    if (!on) benchSeen = true;
    var ccReady = campaign.rosterLv[i] >= CLASS_CHANGE_LV && !rosterClass(i);
    var pursuit = inPursuit(i);
    return "<button class='facePick" + (on ? " deployed" : " bench") +
      (pursuit ? " pursuit" : "") +
      (benchFirst ? " benchFirst" : "") +
      (sel ? " selected" : "") +
      (ccReady ? " ccReady" : "") +
      "' data-act='select' data-i='" + i + "' data-name='" + r.name +
      "' aria-pressed='" + sel + "' aria-label='" + r.name +
      (pursuit ? "（追跡隊・出撃不可）" : on ? "（出撃中）" : "（待機）") +
      (ccReady ? "（クラスチェンジ可能）" : "") +
      (sel ? "。もう一度タップで" + (on ? "待機" : "出撃") + "に切り替え" :
             "。タップで選択") + "'>" +
      "<img class='faceImg" +
        (unitCircleSrc(faceKeyForRoster(r)) ? " unitCircle" : "") +
        "' src='" + (unitCircleSrc(faceKeyForRoster(r)) ||
          "assets/faces/" + faceKeyForRoster(r) + ".webp") + "' alt=''>" +
      (pursuit ? "<span class='pursuitBadge'>追跡隊</span>" : "") +
      (ccReady ? "<span class='faceShine' aria-hidden='true'></span>" +
        "<span class='faceSpark' aria-hidden='true'></span>" : "") +
      "</button>";
  }).join("");
  var faceHint = document.getElementById("formationFaceHint");
  if (faceHint) faceHint.hidden = formationHintDone;

  /* カード列: 全隊分を生成し、選択中カードへ位置を合わせる */
  document.getElementById("formationTrack").innerHTML =
    available.map(function (i) { return formationCardHTML(i, dep); }).join("");
  renderScoutList();
  updateSaveUI();
  scrollFormationTo(formationSelIndex, false);
  animateFormationHp();
}
/* 編成の操作ログは常設行に置かず、画面上部のトーストで1〜2秒だけ出す。
   斥候・スキル等の子ウインドウ表示中は出さず、編成に戻った時に1回だけ出す */
var lastFormationToast = { msg: "", at: 0 };
function showFormationToast() {
  if (!formationMsg) return;
  var hidden = function (id) { return document.getElementById(id).hidden; };
  if (hidden("formationOverlay") || !hidden("scoutOverlay") ||
      !hidden("skillOverlay") || !hidden("classOverlay") ||
      !hidden("manualOverlay")) return;
  var now = Date.now();
  if (lastFormationToast.msg === formationMsg &&
      now - lastFormationToast.at < 700) return;
  lastFormationToast = { msg: formationMsg, at: now };
  say(formationMsg, false, 2000, "formation");
  formationMsg = "";   /* 表示したら消費し、再描画で古い文面を繰り返さない */
}
function openFormation(silent) {
  formationMsg = "";
  document.getElementById("formationOverlay").hidden = false;
  renderFormation();
  bgmSyncScene();   /* prep */
  if (!silent) se("select");
  var canCC = availableRosterIndices().some(function (i) {
    return campaign.rosterLv[i] >= CLASS_CHANGE_LV && !rosterClass(i);
  });
  if (canCC && !seenGuides.classChange) {
    showGuide("classChange", "クラスチェンジ",
      "Lv10以上の部隊は「チェンジ」から上位クラスになれます。\n" +
      "・装備枠が2つに増加\n" +
      "・SP消費なしでクラス能力を自動獲得（常時発動）");
  } else {
    showGuide("formationSkill", "編成・スキル・斥候",
      "・隊の切替：カードを横フリック／顔をタップ\n" +
      "・出撃／待機：選択中の顔を再タップ\n" +
      "・兵数：スライダーと＋／−で配分\n" +
      "下のボタンでスキルやクラスチェンジ、右上で「斥候」ができます。");
  }
}
function closeFormation(confirmed) {
  se(confirmed ? "confirm" : "cancel");
  document.getElementById("scoutOverlay").hidden = true;
  document.getElementById("formationOverlay").hidden = true;
  bgmSyncScene();   /* strategyへ戻る */
  updateStrategyUI(); drawStrategy();
  if (confirmed)
    say("出撃部隊を確定した（" + deployedIndices().length + "隊）。", false, 2000);
  tryShowLevelUp();
}
/* ---------- スキル画面（SPで共通スキル一覧から任意に習得・脱着） ----------
   上段: 装備スロット＋クラス能力（別枠・常時発動。操作なし）。
   下段: カテゴリ別の共通スキル一覧（消費SP表示）。
   習得しただけでは発動せず、装備すると発動する。 */
var skillUnitIndex = null, skillMsg = "";
var skillSlotSel = null; /* {at, mode:"menu"|"swap"|"equip"} */
var skillPick = null;   /* 詳細表示中のスキルid */
var SK_STAT = [["atk","攻"],["def","守"],["mv","移動"],["rg","射程"],["r","規模"],["maxHp","兵上限"]];
function skStats(i, ids) {
  var sk = rosterSkills(i), eq = {};
  ids.forEach(function (id) { eq[id] = skillRankOf(sk, id) || 1; });
  var opts = {}; Object.keys(ALLY_ROSTER[i]).forEach(function (k) {
    opts[k] = ALLY_ROSTER[i][k]; });
  opts.hpNow = campaign.rosterHp[i];
  return computeUnitStats(ALLY_ROSTER[i].kind, campaign.rosterLv[i], eq,
    campaign.rosterClass ? campaign.rosterClass[i] : null, opts);
}
/* スキルアイコン: img（共通はassets/skill-icons/、クラス能力は
   assets/class-icons/）があれば画像、無ければ従来の漢字。
   画像を足すときはstate.jsの定義にimgを足すだけ。表示枠・サイズは
   共通／クラス能力で同じ.skIconImgに統一（縁取りは画像側で同直径） */
function skillIconHTML(d) {
  return d && d.img ?
    "<img class='skIconImg' src='" + d.img + "' alt='' aria-hidden='true'>" :
    "<i>" + (d ? d.icon : "＋") + "</i>";
}
function renderSkill() {
  if (skillUnitIndex == null || !campaign) return;
  var i = skillUnitIndex, r = ALLY_ROSTER[i], t = TYPE[r.kind], cl = rosterClass(i);
  var lv = campaign.rosterLv[i], sk = rosterSkills(i), sp = rosterSpRemaining(i);
  var slots = equipSlots(i), eq = equippedIds(i), st = rosterStats(i);
  var exp = lv >= LV_MAX ? 100 : Math.round(campaign.rosterExp[i] / expNeed(lv) * 100);
  document.getElementById("skillTitle").textContent = "スキル";
  var slotHtml = "";
  for (var a = 0; a < slots; a++) {
    var d = eq[a] ? SKILL_BY_ID[eq[a]] : null;
    slotHtml += "<button class='skSlot" + (d ? " on' data-pick='" + d.id : "") + "'>" +
      skillIconHTML(d) + "<span><small>装備中</small><b>" +
      (d ? d.name : "なし") + "</b></span></button>";
  }
  document.getElementById("skillHead").innerHTML =
    "<div class='skHero'>" + faceImgHTML(faceKeyForRoster(r), r.name, "skFace") +
    "<div><div class='skName'>" + r.name + "<small>" + (cl ? cl.name : t.label) + "</small></div>" +
    "<div class='skLv'>Lv <b>" + lv + "</b><span class='skExp'><i style='width:" + exp + "%'></i></span></div></div></div>" +
    "<div class='skStats'>" + SK_STAT.slice(0, 4).map(function (k) {
      return "<span><small>" + k[1] + "</small><b>" + st[k[0]] + "</b></span>";
    }).join("") + "</div><div class='skSlots'>" + slotHtml + "</div>";
  document.getElementById("skillMsg").textContent = skillMsg;
  /* クラス能力: CCで自動獲得・別枠常時発動。習得ボタン・SP表示・
     装備操作は付けず、共通スキル一覧とは分けて表示する */
  var classHtml = "<h3 class='skCat'>クラス能力（別枠・常時発動）</h3>";
  var abilityIds = baseClassAbilityIds(r.kind)
    .concat(cl ? classAbilityIds(cl.id) : []);
  if (abilityIds.length) {
    classHtml += "<div class='skClassList'>" + abilityIds.map(function (id) {
      var d = SKILL_BY_ID[id];
      return "<div class='skClassAbility'>" + skillIconHTML(d) + "<span><b>" + d.name +
        "</b><small>" + d.desc.replace(/／段階/g, "") +
        "</small></span><em>常時発動</em></div>";
    }).join("") + "</div>";
  } else {
    classHtml = "<p class='skClassNone'>クラス能力：Lv" + CLASS_CHANGE_LV + "で解放（常時発動）</p>";
  }
  var html = classHtml + "<div class='skBar'><b>SP残り " + sp + "</b><span>" +
    (sp >= 2 ? "共通スキルから任意に選べます" :
     "レベルアップでSP+" + SP_PER_LV) + "</span></div>";
  SKILL_CATS.forEach(function (cat) {
    var defs = SKILLS.filter(function (d) {
      return d.cat === cat && !d.classId;
    });
    if (!defs.length) return;
    html += "<h3 class='skCat'>" + cat + "</h3><div class='skGrid'>" + defs.map(function (d) {
      var own = skillRankOf(sk, d.id) > 0, on = eq.indexOf(d.id) >= 0;
      return "<button class='skTile" + (on ? " on" : own ? " own" :
          sp >= skillCost(d) ? " can" : " off") +
        (skillPick === d.id ? " pick" : "") + "' data-pick='" + d.id + "'>" + skillIconHTML(d) + "<b>" + d.name +
        "</b><small>" + (on ? "装備中" : own ? "習得済" : "SP" + skillCost(d)) +
        "</small></button>";
    }).join("") + "</div>";
  });
  document.getElementById("skillList").innerHTML = html;
  renderSkillDetail(i, eq, slots, sp);
  document.getElementById("skillResetBtn").textContent =
    armState.key === "skillReset" ? "振り直す？" : "振り直す";
}
function renderSkillDetail(i, eq, slots, sp) {
  var box = document.getElementById("skillDetail");
  var d = skillPick ? SKILL_BY_ID[skillPick] : null;
  box.hidden = !d;
  if (!d) { box.innerHTML = ""; return; }
  if (d.classId) {
    box.innerHTML = "<div class='skDName'>" + skillIconHTML(d) + "<b>" + d.name +
      "</b><span class='skCost'>クラス能力</span></div><p>" +
      d.desc.replace(/／段階/g, "") +
      "（クラスチェンジで自動獲得。SP消費なし・装備枠とは別枠で常時発動）</p>";
    return;
  }
  var own = skillRankOf(rosterSkills(i), d.id) > 0, on = eq.indexOf(d.id) >= 0;
  var after = on ? eq.filter(function (x) { return x !== d.id; }) :
    eq.length < slots ? eq.concat(d.id) : [d.id].concat(eq.slice(1));
  var a = skStats(i, eq), b = skStats(i, after);
  var diff = SK_STAT.filter(function (k) { return a[k[0]] !== b[k[0]]; }).map(function (k) {
    var v = k[0] === "r" ? 2 : 1;
    return "<span class='" + (b[k[0]] > a[k[0]] ? "up" : "down") + "'>" + k[1] + " " + a[k[0]] * v + "→" + b[k[0]] * v + "</span>";
  }).join("");
  var cost = skillCost(d);
  var btns = !own ? "<button data-sk='learn'" + (sp < cost ? " disabled" : "") + ">" +
      (sp < cost ? "SP不足（必要" + cost + "）" : "SP" + cost + "で習得する") + "</button>" :
    on ? "<button class='sub' data-sk='toggle'>外す</button>" :
    eq.length < slots ? "<button data-sk='toggle'>装備する</button>" :
    eq.map(function (id, at) {
      return "<button data-sk='swap' data-at='" + at + "'>" + SKILL_BY_ID[id].name + "と交換</button>";
    }).join("");
  box.innerHTML = "<div class='skDName'>" + skillIconHTML(d) + "<b>" + d.name + "</b>" +
    (own ? "" : "<span class='skCost'>SP" + cost + "</span>") + "</div><p>" +
    d.desc.replace(/／段階/g, "") +
    (own ? "" : "（習得しただけでは発動せず、装備すると発動）") +
    "</p><div class='skDiff'>" + diff + "</div><div class='skBtns'>" + btns + "</div>";
}
function openSkill(i, silent) {
  document.getElementById("classOverlay").hidden = true;
  skillUnitIndex = i;
  skillMsg = "";
  skillSlotSel = null;
  skillPick = equippedIds(i)[0] || null;
  disarmConfirm("skillReset");
  renderSkill();
  document.getElementById("skillOverlay").hidden = false;
  bgmSyncScene();   /* prep継続 */
  document.getElementById("skillScroll").scrollTop = 0;
  if (!silent) se("info");
}
function closeSkill() {
  if (skillUnitIndex != null) formationSelIndex = skillUnitIndex;
  se("cancel");
  document.getElementById("skillOverlay").hidden = true;
  bgmSyncScene();
  skillUnitIndex = null;
  skillSlotSel = null;
  renderFormation();
  tryShowLevelUp();
}

function acquireSkill(i, id) {
  var def = SKILL_BY_ID[id];
  if (!def || !campaign) return false;
  if (def.classId) {
    skillMsg = "「" + def.name + "」はクラス能力です。クラスチェンジで" +
      "SP消費なしに自動獲得し、別枠で常時発動します。";
    se("error"); renderSkill(); return false;
  }
  var sk = rosterSkills(i), rank = skillRankOf(sk, id);
  if (rank >= 1) { skillMsg = def.name + "は習得済みです。"; se("error"); renderSkill(); return false; }
  var cost = skillCost(def);
  if (rosterSpRemaining(i) < cost) {
    skillMsg = "SPが足りません（必要" + cost + "／残り" +
      rosterSpRemaining(i) + "）。レベルアップでSP+" + SP_PER_LV + "。";
    se("error"); renderSkill(); return false;
  }
  sk[id] = rank + 1;
  disarmConfirm("skillReset");
  /* 習得しただけでは発動しない。装備は詳細の「装備する」で行う */
  skillMsg = "「" + def.name + "」を習得しました（SP-" + cost +
    "／残り" + rosterSpRemaining(i) + "）。装備すると発動します。";
  skillSlotSel = null;
  se("skillGet");
  renderSkill(); renderFormation();
  return true;
}
function toggleEquip(i, id) {
  var eq = rosterEquipped(i), at = eq.indexOf(id);
  var def = SKILL_BY_ID[id];
  if (!def || def.classId || skillRankOf(rosterSkills(i), id) <= 0) return false;
  if (at >= 0) {
    eq.splice(at, 1);
    skillMsg = "「" + def.name + "」を外しました。";
  } else if (eq.length >= equipSlots(i)) {
    skillMsg = "スロットが満杯です。スロットをタップして外す／差し替え。";
    se("error"); renderSkill(); return false;
  } else {
    eq.push(id);
    skillMsg = "「" + def.name + "」を装備しました。";
  }
  campaign.rosterHp[i] = Math.max(1, Math.min(rosterMax(i), campaign.rosterHp[i]));
  disarmConfirm("skillReset");
  se(at >= 0 ? "cancel" : "confirm");   /* 外す／装備する */
  renderSkill(); renderFormation();
  return true;
}
function swapEquip(i, at, id) {
  var eq = rosterEquipped(i), oldId = eq[at];
  var def = SKILL_BY_ID[id], oldDef = SKILL_BY_ID[oldId];
  if (!def || def.classId || !oldDef || oldDef.classId ||
      eq.indexOf(id) >= 0 ||
      skillRankOf(rosterSkills(i), id) <= 0) return false;
  eq[at] = id;
  campaign.rosterHp[i] = Math.max(1, Math.min(rosterMax(i), campaign.rosterHp[i]));
  disarmConfirm("skillReset");
  skillSlotSel = null;
  skillMsg = "「" + oldDef.name + "」→「" + def.name + "」に差し替えました。";
  se("confirm");
  renderSkill(); renderFormation();
  return true;
}
function resetSkills(i) {
  campaign.rosterSkills[i] = {};
  campaign.rosterEquipped[i] = [];
  /* 指揮拡張を外したら兵数を新しい上限に合わせる */
  campaign.rosterHp[i] = Math.max(1, Math.min(rosterMax(i), campaign.rosterHp[i]));
  disarmConfirm("skillReset");
  skillSlotSel = null;
  skillMsg = "振り直しました。SPが返り、残り " + rosterSpRemaining(i) + "。" +
    (rosterClass(i) ? "クラス能力は別枠のためそのまま常時発動します。" : "");
  se("cancel");
  renderSkill(); renderFormation();
}
/* ---------- クラスチェンジ画面 ---------- */
var classUnitIndex = null, classMsg = "";
/* クラス能力1行: 共通スキルと同じ.skIconImg枠でアイコン＋説明 */
function classAbilityLineHTML(def, ex) {
  return "<div class='classAbilityLine'>" +
    skillIconHTML({ img: ex.img, icon: def.icon }) +
    "<span>クラス能力「" + ex.name + "」：" +
    ex.desc.replace(/／段階/g, "") +
    "（CCで自動獲得・SP消費なし・別枠常時発動）</span></div>";
}
/* 横フリックで分岐を比較し、下部の決定ボタンで表示中の分岐に確定する。
   上の説明カードは置かず、見出し1行＋メタ1行＋立ち絵／顔＋説明だけ。 */
var classSelId = null, classCarouselLock = false;
function classDefs(i) { return CLASSES[ALLY_ROSTER[i].kind] || []; }
function classSelDef() {
  if (classUnitIndex == null) return null;
  var defs = classDefs(classUnitIndex);
  for (var k = 0; k < defs.length; k++)
    if (defs[k].id === classSelId) return defs[k];
  return defs[0] || null;
}
/* 選択の見た目と決定ボタンだけ更新（再描画しないのでフリックを殺さない） */
function markClassSelection() {
  document.querySelectorAll(".classSlide").forEach(function (c) {
    c.classList.toggle("current",
      c.getAttribute("data-class-id") === classSelId);
  });
  document.querySelectorAll("#classDots i").forEach(function (d) {
    d.classList.toggle("on", d.getAttribute("data-class-id") === classSelId);
  });
  if (classUnitIndex == null || !campaign) return;
  var i = classUnitIndex, lv = campaign.rosterLv[i], cl = rosterClass(i);
  var def = classSelDef(), btn = document.getElementById("classDecideBtn");
  if (!btn || !def) return;
  if (cl) {
    btn.disabled = true;
    btn.textContent = cl.id === def.id ? "現在のクラス" : "クラスチェンジ済み";
  } else if (lv < CLASS_CHANGE_LV) {
    btn.disabled = true;
    btn.textContent = "Lv" + CLASS_CHANGE_LV + "で解放";
  } else {
    btn.disabled = false;
    btn.textContent =
      armState.key === "class:" + i + ":" + def.id
        ? def.name + "？もう一度押して確定"
        : def.name + "にクラスチェンジ決定";
  }
}
function scrollClassTo(id, smooth) {
  var box = document.getElementById("classCarousel");
  var card = document.querySelector(
    ".classSlide[data-class-id='" + id + "']");
  if (!box || !card || document.getElementById("classOverlay").hidden) return;
  var br = box.getBoundingClientRect(), cr = card.getBoundingClientRect();
  if (!br.width || !cr.width) return;
  var left = box.scrollLeft +
    (cr.left + cr.width / 2) - (br.left + br.width / 2);
  left = Math.max(0, Math.min(box.scrollWidth - box.clientWidth, left));
  classCarouselLock = true;
  scrollClassTo._target = left;
  box.scrollTo({ left: left, behavior: smooth && !coinReduceMotion &&
    !window.__FAST ? "smooth" : "auto" });
  clearTimeout(scrollClassTo._t);
  scrollClassTo._t = setTimeout(function () {
    classCarouselLock = false;
  }, smooth ? 900 : 60);
}
function classCarouselSync() {
  var box = document.getElementById("classCarousel");
  if (!box || document.getElementById("classOverlay").hidden) return;
  if (classCarouselLock) {
    if (Math.abs(box.scrollLeft - (scrollClassTo._target || 0)) < 3)
      classCarouselLock = false;
    return;
  }
  var br = box.getBoundingClientRect(), center = br.left + br.width / 2;
  var best = null, bd = Infinity;
  document.querySelectorAll(".classSlide").forEach(function (c) {
    var cr = c.getBoundingClientRect();
    var d = Math.abs(cr.left + cr.width / 2 - center);
    if (d < bd) { bd = d; best = c; }
  });
  if (!best) return;
  var id = best.getAttribute("data-class-id");
  if (id !== classSelId) {
    classSelId = id;
    /* 分岐を変えたら確定待ちは解除する（別分岐の誤確定防止） */
    if (armState.key && armState.key.indexOf("class:") === 0) {
      disarmConfirm("class:");
      classMsg = "";
      document.getElementById("classMsg").textContent = "";
    }
    se("select");
    markClassSelection();
  }
}
function renderClass() {
  if (classUnitIndex == null || !campaign) return;
  var i = classUnitIndex, r = ALLY_ROSTER[i], t = TYPE[r.kind];
  var lv = campaign.rosterLv[i], cl = rosterClass(i);
  var defs = classDefs(i);
  if (!defs.some(function (d) { return d.id === classSelId; }))
    classSelId = cl ? cl.id : (defs[0] && defs[0].id);
  document.getElementById("classTitle").textContent =
    r.name + "のクラスチェンジ";
  document.getElementById("classMeta").innerHTML =
    "現在 <b>" + (cl ? cl.name : t.label) + "</b>　Lv" + lv +
    "　装備枠 " + equippedIds(i).length + "/" + equipSlots(i) +
    (cl ? "　クラスチェンジ済み" :
      lv >= CLASS_CHANGE_LV
        ? "　<b>条件達成！</b>"
        : "　条件 Lv" + CLASS_CHANGE_LV + "以上（あと経験値 " +
          (expNeed(lv) - campaign.rosterExp[i]) + "）");
  document.getElementById("classMsg").textContent = classMsg;
  var face = faceKeyForRoster(r);
  var html = "", dots = "";
  defs.forEach(function (def) {
    var isCur = cl && cl.id === def.id;
    var stand = standArtFor(r, def.id);
    html += "<div class='classSlide" + (isCur ? " isCurrentClass" : "") +
      (stand ? " hasStand" : " noStand") +
      "' data-class-id='" + def.id + "'>" +
      "<div class='nm'><span class='classIcon'>" + def.icon + "</span>" +
      def.name +
      (isCur ? "<span class='curTag'>現在のクラス</span>" : "") + "</div>" +
      (stand
        ? "<figure class='classStand'><img src='" + stand + "' alt='" +
          r.name + "（" + def.name + "）の立ち絵'></figure>"
        : "<figure class='classStand classFace'>" +
          (face ? faceImgHTML(face, r.name + "（" + def.name + "）", "classFaceImg")
                : "<span class='classFaceFallback'>" + def.icon + "</span>") +
          "</figure>") +
      "<div class='desc'><div class='classDescMain'>" + def.desc + "</div>" +
      classAbilityLineHTML(def, def.excl) +
      (def.excl2 ? classAbilityLineHTML(def, def.excl2) : "") +
      "<div class='classSlotLine'>" +
      (cl ? "装備枠 " + equipSlots(i) + "つ"
          : "装備枠 +1（" + equipSlots(i) + "→" + (equipSlots(i) + 1) +
            "）・分岐は一度だけ") +
      "</div></div></div>";
    dots += "<i data-class-id='" + def.id + "'></i>";
  });
  document.getElementById("classTrack").innerHTML = html;
  document.getElementById("classDots").innerHTML = dots;
  markClassSelection();
  /* 再描画でフリック位置が先頭へ戻らないよう選択中へ合わせ直す */
  scrollClassTo(classSelId, false);
}
function openClass(i, silent) {
  document.getElementById("skillOverlay").hidden = true;
  classUnitIndex = i;
  classMsg = "";
  classSelId = null;
  disarmConfirm("class:");
  renderClass();
  document.getElementById("classOverlay").hidden = false;
  bgmSyncScene();   /* prep継続 */
  scrollClassTo(classSelId, false);
  if (!silent) se("info");
}
function closeClass() {
  if (classUnitIndex != null) formationSelIndex = classUnitIndex;
  se("cancel");
  document.getElementById("classOverlay").hidden = true;
  bgmSyncScene();
  classUnitIndex = null;
  renderFormation();
  tryShowLevelUp();
}
function classChange(i, classId) {
  var def = CLASS_BY_ID[classId];
  if (!def || def.kind !== ALLY_ROSTER[i].kind || rosterClass(i)) return false;
  if (campaign.rosterLv[i] < CLASS_CHANGE_LV) {
    classMsg = "Lv" + CLASS_CHANGE_LV + "以上でクラスチェンジできます（現在Lv" +
      campaign.rosterLv[i] + "）。";
    se("error"); renderClass(); return false;
  }
  campaign.rosterClass[i] = classId;
  if (!Array.isArray(campaign.rosterClassCount))
    campaign.rosterClassCount = ALLY_ROSTER.map(function () { return 0; });
  campaign.rosterClassCount[i] = classChangeCount(i) + 1;
  disarmConfirm("class:");
  classMsg = ALLY_ROSTER[i].name + TYPE[ALLY_ROSTER[i].kind].label + "が" +
    def.name + "にクラスチェンジ！ 装備枠が" + equipSlots(i) + "つになり、" + def.desc +
    "。クラス能力「" + def.excl.name + "」" +
    (def.excl2 ? "「" + def.excl2.name + "」" : "") +
    "をSP消費なしで自動獲得（別枠・常時発動）。";
  formationMsg = classMsg;
  se("classChange");
  renderClass(); renderFormation();
  /* 立ち絵があるクラスは、なった姿をその場で見せる（タップで戻る） */
  if (standArtFor(ALLY_ROSTER[i], classId)) openStand(i, classId);
  return true;
}
/* ---------- 立ち絵ビューア ---------- */
function openStand(i, classId) {
  var r = ALLY_ROSTER[i];
  var cid = classId || (rosterClass(i) && rosterClass(i).id);
  var src = standArtFor(r, cid);
  if (!src) return;
  var def = CLASS_BY_ID[cid];
  document.getElementById("standImg").src = src;
  document.getElementById("standImg").alt =
    r.name + "（" + (def ? def.name : "") + "）の立ち絵";
  document.getElementById("standCaption").innerHTML =
    "<b>" + r.name + "</b><span>" + (def ? def.name : "") + "</span>";
  document.getElementById("standOverlay").hidden = false;
}
function closeStand() {
  document.getElementById("standOverlay").hidden = true;
}
function canAttack(node) {
  if (!node || !node.template || campaign.owned[node.id] || campaign.over) return false;
  if (!nodeAdj(node.id).some(function (id) { return campaign.owned[id]; }))
    return false;
  if (node.chapter === 3 && typeof ch3CanAttack === "function")
    return ch3CanAttack(node);
  return true;
}
function restIncome() {
  var f = 0, m = 0;
  NODES.forEach(function (n) {
    if (campaign.owned[n.id]) { f += n.incomeFood; m += n.incomeMen; }
  });
  return { food:f, men:m };
}
function healRoster(ratio, only) {
  campaign.rosterHp = campaign.rosterHp.map(function (hp, i) {
    if (!rosterAvailable(i)) return hp;
    if (only && only.indexOf(i) < 0) return hp;
    return Math.min(rosterMax(i), hp + Math.round(rosterMax(i) * ratio));
  });
}
function advanceCampaignTurn() {
  campaign.turn++;
  /* 斥候の帰還判定（戦略ターンが進むたびに残りが減る） */
  Object.keys(campaign.scouts || {}).forEach(function (id) {
    campaign.scouts[id]--;
    if (campaign.scouts[id] <= 0) {
      delete campaign.scouts[id];
      campaign.intel[id] = true;
      campaignMsg += " 斥候が帰還し、" + NODES[id].name +
        "の情報が開いた（敵" + NODES[id].enemyCount + "隊・報酬 物資+" +
        NODES[id].rewardFood + "・予備+" + NODES[id].rewardMen +
        (nodeHasRecruit(NODES[id]) ? "・思わぬ仲間と出会えることも？" : "") + "）。";
    }
  });
  if (!campaign.over && campaign.turn > campaign.limit) {
    campaign.over = { win:false,
      text:"戦略ターン" + campaign.limit + "を過ぎ、" +
        (campaign.chapter === 3 ?
          "追撃隊に追いつかれ、列は散り散りになりました。" :
         campaign.chapter === 2 ?
          "討伐軍に王都を落とされ、マリティア軍は撤退しました。" :
          "エストリア軍の反攻でマリティア軍は撤退しました。裏切りの真意は分からないままだった。") };
  }
}
function restCampaign() {
  if (campaign.over || screenMode !== "strategy") return;
  var inc = restIncome();
  campaign.food += inc.food;
  campaign.men = Math.min(420, campaign.men + inc.men);
  healRoster(0.15);
  legitStats().rests++;
  var legitActual = changeLegitimacy(-4, "駐留・補給");
  campaignMsg = "補給：物資+" + inc.food + "・予備兵+" + inc.men +
    "、全部隊の兵力が15%回復。戦略ターンを1消費。" +
    legitNote(legitActual, "拠点からの補給") + "。";
  advanceCampaignTurn();
  se("rest");
  updateStrategyUI(); drawStrategy();
}


/* ---------- UI（上部1行＋タップで開く詳細行） ---------- */
function supplyText(team, label, cls, detail) {
  var s = supplyOf(team), c = computeSupply(team), tl = turnsLeft(team);
  return "<b class='" + cls + "'>" + label + "</b> 物資<b>" + s.food + "</b> (" +
    (c.net >= 0 ? "+" : "") + c.net + "/T)" +
    (detail && tl !== Infinity ? "・約" + tl + "T" : "");
}
var infoText = "";
function unitInfoHTML(u) {
  var t = terrainAt(u.x, u.y);
  var tdef = terrainDefFor(u, t);
  var cl = classOf(u);
  return {
    line1: "<b class='" + (u.team ? "enemyName" : "allyName") + "'>" +
      unitTitle(u) + "</b>" + (cl ? "（" + cl.name + "）" : "") +
      " Lv" + u.lv + "　兵" + u.hp + "/" + u.max +
      "　" + TERRAIN_NAME[t] + (tdef ? "(+" + tdef + ")" : ""),
    line2: "攻" + u.atk + " 守" + u.def + " 移" + u.mv + " 射" + u.rg +
      (commandAura(u) ? "　指揮下:攻+" + COMMAND_ATK + "・守+" +
        COMMAND_DEF : "") +
      (skillSummary(u.skills, false) ? "　技:" + skillSummary(u.skills, false) : "")
  };
}
/* 敵・行動終了部隊タップ時用: unitInfoHTMLが{line1,line2}になったため、
   既存の文字列連結の呼び出し側を2行HTMLに読み替える */
function unitInfoRows(u, note) {
  var info = unitInfoHTML(u);
  return "<div class='row1'>" + info.line1 + "</div>" +
    "<div class='row2'>" + info.line2 + (note ? "　" + note : "") + "</div>";
}
function updateSelInfo() {
  var el = document.getElementById("selInfo");
  if (deploySwapMode) {
    el.innerHTML = infoText.indexOf("class='row1'") >= 0 ? infoText :
      "<div class='row1'>配置入れ替え：入れ替える自軍を2隊タップ</div>" +
      "<div class='row2'>決めたら「配置決定」</div>";
  } else if (sel) {
    var fav = units.filter(function (e) { return e.team && !e.reinf && matchOf(sel, e) > 0; }).length;
    var unfav = units.filter(function (e) { return e.team && !e.reinf && matchOf(sel, e) < 0; }).length;
    var info = unitInfoHTML(sel);
    el.innerHTML =
      "<div class='row1'>" + info.line1 + "</div>" +
      "<div class='row2'>" +
        "<span class='fav'>▲" + fav + "</span> " +
        "<span class='unfav'>▼" + unfav + "</span>　" +
        (units.some(function (e) {
           return e.team && inAttackRange(sel, e);
         }) ? "敵タップで攻撃可" :
         sel.moved ? "射程内に敵なし" : "ドラッグ移動・敵タップ攻撃") +
        "　" + info.line2 +
      "</div>";
  } else if (infoText) {
    /* infoTextが既にrow1/row2形式ならそのまま、単一行ならrow1で包む */
    el.innerHTML = infoText.indexOf("class='row1'") >= 0 ?
      infoText : "<div class='row1'>" + infoText + "</div>";
  } else {
    el.innerHTML = "<div class='row1'>部隊をタップで選択</div>";
  }
}
function syncUI() {
  document.getElementById("turnLabel").textContent = "ターン " + turn;
  document.getElementById("allySupply").innerHTML = supplyText(0, "マリティア", "blue");
  document.getElementById("enemySupply").innerHTML =
    supplyText(1, enemyNation(), "red", true);
  document.getElementById("reserveInfo").textContent =
    "予備 自" + supply.ally.men + "／敵" + supply.enemy.men +
    "　拠点" + ownedBases(0).length + "/" + ownedBases(1).length +
    "　LEGIT・正統性 " + campaign.legitimacy + "/100";
  document.getElementById("enemyDetail").classList.toggle("open", enemyDetailOn);
  var eib = document.getElementById("enemyInfoBtn");
  eib.classList.toggle("on", enemyDetailOn);
  eib.setAttribute("aria-pressed", enemyDetailOn ? "true" : "false");
  var rb = document.getElementById("reinforceBtn");
  var ub = document.getElementById("undoBtn");
  var wb = document.getElementById("waitBtn");
  var eb = document.getElementById("endBtn");
  /* 「未解放」は常設しない。補充が解放されてからボタンを出す
     （それまでは取消・待機・終了の3ボタン） */
  rb.hidden = !campaign.unlocked.reinforce;
  document.getElementById("cmd").classList.toggle(
    "has-reinforce", !!campaign.unlocked.reinforce);
  if (sel) {
    var amount = Math.min(REINF_MAX, sel.max - sel.hp, supply.ally.men);
    rb.textContent = "補充" + (amount > 0 ? "（+" + amount + "）" : "");
    rb.disabled = busy || !!over || !canReinforce(sel);
    ub.disabled = busy || !!over || !sel.moved || !sel.prevPos;
    wb.disabled = busy || !!over;
  } else {
    rb.textContent = "補充";
    rb.disabled = ub.disabled = wb.disabled = true;
  }
  eb.disabled = busy || !!over;
  eb.textContent = deploySwapMode ? "配置決定" : "終了";
  if (deploySwapMode) {
    /* 配置入れ替え中は戦闘操作を止め、下部バーは決定だけにする
       （既存の下部バー位置なのでドックにも隠れない） */
    rb.disabled = ub.disabled = wb.disabled = true;
    eb.disabled = false;
  }
  /* 第二章ギミックボタン（舟・火矢・水門・橋・海軍砲撃） */
  var gb = document.getElementById("gimBtn");
  var act = (!deploySwapMode && typeof gimActionFor === "function" && sel) ?
    gimActionFor(sel) : null;
  gb.hidden = !act;
  if (act) gb.textContent = act.label;
  document.getElementById("cmd").classList.toggle("has-gim", !!act);
  updateSelInfo();
  tryShowLevelUp();
}

document.getElementById("infoToggle").addEventListener("click", function () {
  mapInfoOn = !mapInfoOn;
  this.classList.toggle("on", mapInfoOn);
  this.setAttribute("aria-pressed", mapInfoOn ? "true" : "false");
  se("info");
  draw();
});
document.getElementById("enemyInfoBtn").addEventListener("click", function () {
  enemyDetailOn = !enemyDetailOn;
  se("info");
  syncUI();
});
document.getElementById("campDetailBtn").addEventListener("click", function () {
  campDetailOn = !campDetailOn;
  se("info");
  updateStrategyUI();
});
document.getElementById("reinforceBtn").addEventListener("click", function () {
  if (!sel || busy || over || !canReinforce(sel)) { se("error"); return; }
  var u = sel;
  var r = callReinforcement(u);
  if (r) {
    say(unitTitle(u) + "が補充を要請。" + r.fromBase + "から増援隊（兵" + r.hp +
        "）が出撃。合流するまで守れ。" +
        (r.legitActual ? " " + legitNote(r.legitActual, "拠点からの補給") : ""));
    finishUnit(u);   /* 補充音は callReinforcement 側 */
  } else se("error");
});
document.getElementById("undoBtn").addEventListener("click", function () {
  if (!sel || !sel.moved || !sel.prevPos || busy || over) { se("error"); return; }
  se("cancel");
  sel.x = sel.prevPos.x; sel.y = sel.prevPos.y;
  sel.moved = false; sel.prevPos = null;
  reach = field([cellOf(sel.x, sel.y)], sel.mv, sel, true);
  stateVer++; syncUI(); draw();
});
document.getElementById("waitBtn").addEventListener("click", function () {
  if (sel && !busy && !over) { se("wait"); finishUnit(sel); }
  else se("error");
});
document.getElementById("gimBtn").addEventListener("click", function () {
  if (!sel || busy || over) { se("error"); return; }
  var act = gimActionFor(sel);
  if (!act) { se("error"); return; }
  var u = sel;
  if (gimDoAction(u, act)) {
    checkCaptures();
    if (!checkEnd()) finishUnit(u);
    else { syncUI(); draw(); }
  } else { syncUI(); draw(); }
});
document.getElementById("endBtn").addEventListener("click", function () {
  if (deploySwapMode) { se("confirm"); closeDeploySwap(); return; }
  if (!busy && !over) { se("confirm"); endPlayerPhase(); }
  else se("error");
});
document.getElementById("retryBtn").addEventListener("click", function () {
  se("confirm");
  document.getElementById("endOverlay").hidden = true;
  var info = concludeBattle();
  /* 戦後表示が無ければこのボタンが区切り。あれば表示の間保持 */
  settleResultBgm("strategy", info);
});
/* 編成へ: 結果を確定（報酬・LEGITIMACY・行軍）してから編成を開く。
   章が終わっている場合は章終了画面を優先する。
   結果BGMはこのボタンで区切って編成曲へ順次フェードする */
document.getElementById("endFormationBtn").addEventListener("click", function () {
  document.getElementById("endOverlay").hidden = true;
  var info = concludeBattle();
  settleResultBgm("prep", info);
  if (campaign.over) return;
  /* レベルアップ→戦後イベントを出し切ってから編成を開く */
  if (postBattlePending || levelUpCurrent || levelUpQueue.length ||
      !document.getElementById("talkOverlay").hidden ||
      !document.getElementById("recruitOverlay").hidden ||
      !document.getElementById("guideBar").hidden) {
    formationAfterPost = true;
    maybeOpenFormationAfterPost();
  } else {
    openFormation();
  }
});
document.getElementById("retreatBtn").addEventListener("click", function () {
  if (deploySwapMode) {
    se("error"); say("配置を決めてから開始してください。", true); return;
  }
  if (busy || over) return;
  confirmTwice("retreat", this, "撤退？",
    "もう一度押すと損耗を持ち帰って撤退します。", retreatBattle);
});
document.getElementById("attackBtn").addEventListener("click", function () {
  if (marchState) return;
  var node = NODES[campaign.selected];
  if (!node || !canAttack(node)) { se("error"); return; }
  var fromId = campaign.owned[campaign.current] &&
      nodeAdj(node.id).indexOf(campaign.current) >= 0 ?
    campaign.current :
    nodeAdj(node.id).filter(function (id) { return campaign.owned[id]; })[0];
  SE.unlock();
  /* 進軍ボタンだけ専用SE。決定音・行軍太鼓とは重ねない */
  playMarch(fromId, node.id, "進軍 — " + node.name + "へ", function () {
    startBattle(node.id);
  }, { sound: "shingun" });
});
document.getElementById("restBtn").addEventListener("click", function () {
  restCampaign();
});
document.getElementById("formationBtn").addEventListener("click", function () { openFormation(); });
document.getElementById("formationCloseBtn").addEventListener("click", function () {
  closeFormation();   /* 戻る音は closeFormation 側 */
});
document.getElementById("formationConfirmBtn").addEventListener("click", function () {
  closeFormation(true);
});
function doSave(fromFormation) {
  if (saveGame()) {
    formationMsg = "セーブしました（戦略ターン" + campaign.turn + "／制圧" +
      Object.keys(campaign.owned).length + "拠点）。「ロード」で戻れます。";
    campaignMsg = formationMsg;
    se("save");
  } else if (debugSaveBlocked()) {
    formationMsg = "デバッグ中は通常セーブへ書きません（ロード・最初からで戻れます）。";
    campaignMsg = formationMsg;
    campaignMsgUrgent = true;
    se("error");
  } else {
    formationMsg = "セーブできませんでした（この環境では保存が使えません）。";
    campaignMsg = formationMsg;
    se("error");
  }
  if (fromFormation) renderFormation();
  updateStrategyUI();
}
document.getElementById("saveBtn").addEventListener("click", function () {
  doSave(false);
});
document.getElementById("formationSaveBtn").addEventListener("click", function () {
  doSave(true);
});
document.getElementById("loadBtn").addEventListener("click", function () {
  if (!hasSave()) return;
  confirmTwice("load", this, "ロード？",
    "もう一度押すとセーブデータを読み込み、今の進行は上書きされます。",
    loadGame, updateSaveUI);
});
document.getElementById("scoutOpenBtn").addEventListener("click", function () {
  se("select");
  document.getElementById("scoutMsg").textContent = "";
  renderScoutList();
  document.getElementById("scoutOverlay").hidden = false;
});
document.getElementById("scoutCloseBtn").addEventListener("click", function () {
  se("cancel");
  document.getElementById("scoutOverlay").hidden = true;
});
document.getElementById("scoutOverlay").addEventListener("click", function (ev) {
  var btn = ev.target.closest ? ev.target.closest("button[data-act='scout']") : null;
  if (!btn || btn.disabled) return;
  dispatchScout(parseInt(btn.getAttribute("data-node"), 10));
});
document.getElementById("formationCarousel").addEventListener("scroll", function () {
  if (formationScrollRaf) return;
  formationScrollRaf = requestAnimationFrame(function () {
    formationScrollRaf = 0;
    formationCarouselSync();
  });
}, { passive: true });
document.getElementById("formationOverlay").addEventListener("click", function (ev) {
  var btn = ev.target.closest ? ev.target.closest("button[data-act]") : null;
  if (!btn || btn.disabled) {
    /* 覗いている隣カードをタップしたらそのカードへ寄せる */
    var card = ev.target.closest ? ev.target.closest(".formationCard") : null;
    if (card) {
      var ci = parseInt(card.getAttribute("data-i"), 10);
      if (ci !== formationSelIndex) selectFormationUnit(ci, true);
    }
    return;
  }
  var act = btn.getAttribute("data-act");
  var i = parseInt(btn.getAttribute("data-i"), 10);
  if (act === "select") {
    /* 顔タップ: 未選択なら選択（カード連動）、選択中なら出撃／待機を切替。
       ステータス確認だけのタップで勝手に外れないようにする */
    if (i === formationSelIndex) toggleDeployFromFace(i);
    else selectFormationUnit(i, true);
  }
  else if (act === "equip") { formationSelIndex = i; openSkill(i); }
  else if (act === "skill") { formationSelIndex = i; openSkill(i); }
  else if (act === "class") { formationSelIndex = i; openClass(i); }
  else if (act === "stand") { formationSelIndex = i; se("info"); openStand(i); }
  else if (act === "minus") allocHp(i, -ALLOC_STEP);
  else if (act === "plus") allocHp(i, ALLOC_STEP);
  else if (act === "fill") allocHp(i, rosterMax(i));
});
document.getElementById("formationOverlay").addEventListener("input", function (ev) {
  var slider = ev.target;
  if (!slider || !slider.classList ||
      !slider.classList.contains("formationHpSlider")) return;
  var i = parseInt(slider.getAttribute("data-i"), 10);
  var target = parseInt(slider.value, 10);
  var max = rosterMax(i);
  slider.style.setProperty("--fill", Math.round(target / max * 100) + "%");
  slider.classList.toggle("nearCap", target >= max * 0.9);
  var card = slider.closest ? slider.closest(".formationCard") : null;
  var gauge = card ? card.querySelector(".heroHpGauge") : null;
  if (gauge) {
    gauge.classList.toggle("nearCap", target >= max * 0.9);
    var gi = gauge.querySelector("i");
    if (gi) gi.style.width = Math.round(target / max * 100) + "%";
  }
  var sizeVal = card ? card.querySelector(".heroSizeVal") : null;
  if (sizeVal) sizeVal.textContent = rosterRadiusAt(i, target) * 2;
  var num = card ? card.querySelector(".heroHpNum") : null;
  if (num) {
    var from = parseInt(num.value != null ? num.value : num.textContent, 10) ||
      campaign.rosterHp[i];
    formationHpAnim = { i: i, from: from, to: target };
    animateFormationHp();
    var row = num.closest ? num.closest(".heroHpRow") : null;
    if (row) row.classList.toggle("nearCap", target >= max * 0.9);
  }
});
document.getElementById("formationOverlay").addEventListener("change", function (ev) {
  var el = ev.target;
  if (!el || !el.classList) return;
  var isSlider = el.classList.contains("formationHpSlider");
  var isNum = el.classList.contains("heroHpNum");
  if (!isSlider && !isNum) return;
  var i = parseInt(el.getAttribute("data-i"), 10);
  var target = parseInt(el.value, 10);
  if (isNum) {
    /* 直接入力: 1〜指揮上限へ丸める（予備兵不足分は allocHp 側で止まる） */
    if (isNaN(target)) { renderFormation(); return; }
    target = Math.max(1, Math.min(rosterMax(i), target));
  }
  if (target !== campaign.rosterHp[i]) allocHp(i, target - campaign.rosterHp[i]);
  else renderFormation();
});
/* 兵数の数字タップで全選択し、そのまま打ち替えられるようにする */
document.getElementById("formationOverlay").addEventListener("focusin", function (ev) {
  if (ev.target.classList && ev.target.classList.contains("heroHpNum") &&
      ev.target.select) ev.target.select();
});
document.getElementById("skillOverlay").addEventListener("click", function (ev) {
  if (skillUnitIndex == null || !ev.target.closest) return;
  var i = skillUnitIndex, pick = ev.target.closest("[data-pick]"), act = ev.target.closest("[data-sk]");
  if (pick) {
    skillPick = pick.getAttribute("data-pick"); skillMsg = "";
    se("select"); renderSkill();
  } else if (act && !act.disabled) {
    var kind = act.getAttribute("data-sk");
    if (kind === "learn") acquireSkill(i, skillPick);
    else if (kind === "toggle") toggleEquip(i, skillPick);
    else swapEquip(i, Number(act.getAttribute("data-at")), skillPick);
  }
});
document.getElementById("skillCloseBtn").addEventListener("click", function () {
  closeSkill();
});
document.getElementById("skillResetBtn").addEventListener("click", function () {
  if (skillUnitIndex == null) return;
  if (!skillSpent(rosterSkills(skillUnitIndex))) {
    skillMsg = "まだスキルを取得していません。";
    se("error"); renderSkill(); return;
  }
  var msg = "習得済みをすべて外し、消費したSPを全額返します。もう一度押すと確定。";
  if (!confirmTwice("skillReset", this, "振り直す？", msg,
        function () { resetSkills(skillUnitIndex); }, renderSkill, true)) {
    skillMsg = msg;
    renderSkill();
  }
});
document.getElementById("classCarousel").addEventListener("scroll", function () {
  if (window.requestAnimationFrame)
    requestAnimationFrame(classCarouselSync);
  else classCarouselSync();
}, { passive: true });
/* 覗いている隣の分岐をタップしたらそちらへ寄せる */
document.getElementById("classTrack").addEventListener("click", function (ev) {
  var slide = ev.target.closest ? ev.target.closest(".classSlide") : null;
  if (!slide) return;
  var id = slide.getAttribute("data-class-id");
  if (id && id !== classSelId) {
    classSelId = id;
    if (armState.key && armState.key.indexOf("class:") === 0) {
      disarmConfirm("class:");
      classMsg = "";
      document.getElementById("classMsg").textContent = "";
    }
    se("select");
    markClassSelection();
    scrollClassTo(id, true);
  }
});
document.getElementById("classDecideBtn").addEventListener("click", function () {
  if (this.disabled || classUnitIndex == null) return;
  var def = classSelDef();
  if (!def) return;
  var msg = def.name + "への分岐は一度だけです。もう一度決定ボタンを押すと確定します。";
  if (!confirmTwice("class:" + classUnitIndex + ":" + def.id, this,
        def.name + "？もう一度押して確定",
        msg, function () { classChange(classUnitIndex, def.id); },
        function () { classMsg = ""; renderClass(); })) {
    classMsg = msg;
    document.getElementById("classMsg").textContent = msg;
    markClassSelection();
  }
});
document.getElementById("classCloseBtn").addEventListener("click", function () {
  closeClass();
});
document.getElementById("standOverlay").addEventListener("click", function () {
  se("cancel");
  closeStand();
});
/* 「データ初期化」はヘルプのシステムタブ内・赤枠の危険区域に置く（2回押し） */
document.getElementById("resetCampaignBtn").addEventListener("click", function () {
  var msg = "現在の進軍を最初からやり直します（セーブデータは残ります）。" +
    "確定する場合は、もう一度「本当に初期化？」を押してください。";
  var sysMsg = document.getElementById("systemMsg");
  if (!confirmTwice("reset", this, "本当に初期化？", msg, function () {
        sysMsg.textContent = "";
        ["manualOverlay", "formationOverlay", "scoutOverlay", "skillOverlay",
         "classOverlay"].forEach(function (id) {
          document.getElementById(id).hidden = true;
        });
        resetCampaign();
        se("confirm");
      }, function () { sysMsg.textContent = ""; }, true)) {
    sysMsg.textContent = msg;
  }
});
document.getElementById("campaignReplayCloseBtn").addEventListener("click", function () {
  se("cancel");
  finishStoryReplay();
});
document.getElementById("campaignRetryBtn").addEventListener("click", function () {
  se("confirm");
  if (storyReplay) { advanceStoryReplay(); return; }
  if (campaign.over && campaign.over.win && campaign.chapter === 1) {
    startChapter2();   /* 第一章クリア後は第二章へ */
    return;
  }
  if (campaign.over && campaign.over.win && campaign.chapter === 2 &&
      typeof startChapter3 === "function") {
    startChapter3();   /* 第二章クリア後は第三章へ */
    return;
  }
  resetCampaign();
});
/* 戦略マップのタップ選択。第二章の拡大表示ではドラッグで地図を
   横移動でき、動かさなかったタップだけがノード選択になる。
   タップ判定は実寸で約44px以上を確保し、最も近いノードを選ぶ */
var stratPan = null;
function stratSelectAt(cvEl, ev) {
  var r = cvEl.getBoundingClientRect();
  var px = (ev.clientX - r.left) * SW / r.width;
  var py = (ev.clientY - r.top) * SH / r.height;
  var U = isWideMap() ? ch2MapRect().u : 1;
  var thresh = Math.max(42 * U, 44 / (r.width / SW));
  var best = null, bd = 1e9;
  NODES.forEach(function (n) {
    if (typeof stratNodeVisible === "function" && !stratNodeVisible(n))
      return;
    var np = nodeXY(n);
    var d = Math.hypot(np.x - px, np.y - py);
    if (d < thresh && d < bd) { bd = d; best = n; }
  });
  if (best) {
    campaign.selected = best.id;
    if (campaign.owned[best.id]) campaign.current = best.id;
    se("select");
    updateStrategyUI(); drawStrategy();
  }
}
document.getElementById("stratCv").addEventListener("pointerdown", function (ev) {
  if (campaign.over || marchState) return;
  if (!isWideMap() || ch2MapRect().fit) { stratSelectAt(this, ev); return; }
  stratPan = { id: ev.pointerId, x: ev.clientX, y: ev.clientY,
               cx: ch2View.cx, moved: false };
  if (this.setPointerCapture) {
    try { this.setPointerCapture(ev.pointerId); } catch (e) {}
  }
});
document.getElementById("stratCv").addEventListener("pointermove", function (ev) {
  if (!stratPan || ev.pointerId !== stratPan.id) return;
  var dx = ev.clientX - stratPan.x, dy = ev.clientY - stratPan.y;
  if (!stratPan.moved && Math.hypot(dx, dy) < 9) return;
  stratPan.moved = true;
  var r = this.getBoundingClientRect();
  var rect = ch2MapRect();
  ch2View.cx = Math.max(0, Math.min(1,
    stratPan.cx - dx * SW / r.width / rect.w));
  drawStrategy();
});
function stratPanEnd(ev) {
  if (!stratPan || ev.pointerId !== stratPan.id) return;
  var wasDrag = stratPan.moved;
  stratPan = null;
  if (campaign.over || marchState) return;
  if (wasDrag) { positionNodeInfo(); return; }
  stratSelectAt(this, ev);
}
document.getElementById("stratCv").addEventListener("pointerup", stratPanEnd);
document.getElementById("stratCv").addEventListener("pointercancel", function (ev) {
  if (stratPan && ev.pointerId === stratPan.id) stratPan = null;
});
document.getElementById("deploySwapBtn").addEventListener("click", function () {
  SE.unlock();
  if (!openDeploySwap()) se("error");
});
document.getElementById("startBtn").addEventListener("click", function () {
  SE.unlock();   /* iOS対策: 開始ボタンで音を解禁 */
  deploySwapMode = false; deploySwapSel = null;
  document.getElementById("helpOverlay").hidden = true;
  se(battleStarted ? "cancel" : "confirm");
  if (!battleStarted) {
    battleStarted = true;
    if (battleNode && battleNode.guide) {
      /* guideは[題, 本文]。文字列で書かれた戦場（第三章で発生）でも
         先頭2文字だけが出ないよう、文字列なら題=戦場名で出す */
      var gd = battleNode.guide;
      showGuide("node" + (battleNode.chapter || 1) + "-" + battleNode.id,
        Array.isArray(gd) ? gd[0] : battleNode.name,
        Array.isArray(gd) ? gd[1] : gd);
    }
  }
  flushToast();
  tryShowLevelUp();
});
document.getElementById("nodeInfo").addEventListener("click", function (ev) {
  var btn = ev.target.closest ? ev.target.closest("button[data-scout]") : null;
  if (btn) {
    if (!btn.disabled) dispatchScout(parseInt(btn.getAttribute("data-scout"), 10));
    return;
  }
  /* 横画面は左パネルに詳細が常時出ているので開かない */
  if (!landscapeMode) { se("info"); showNodeDetail(); }
});

/* ---------- 入力（部隊ドラッグ移動。タップ判定半径40px。地図スクロールなし） ---------- */
function pointerPos(ev) {
  var r = cv.getBoundingClientRect();
  return { x: (ev.clientX - r.left) * W / r.width,
           y: (ev.clientY - r.top) * H / r.height };
}
function unitAt(p) {
  var best = null, bd = 1e9;
  units.forEach(function (u) {
    if (typeof gimVisible === "function" && !gimVisible(u)) return;
    var d = dist(u, p);
    /* 護衛隊が列と重なって立てるようになった分、タップは操作部隊を
       優先する（列の情報は少しずらしてタップすれば出る） */
    var score = d + (u.npc ? 18 : 0);
    if (d < Math.max(u.r + 6, TAP_R) && score < bd) { bd = score; best = u; }
  });
  return best;
}
function selectUnit(u) {
  sel = u;
  se(pickSeName(u));
  reach = u.moved ? null : field([cellOf(u.x, u.y)], u.mv, u, true);
  intentEnemy = null; infoText = ""; selectedBaseId = null;
  se("select");
  syncUI(); draw();
}
cv.addEventListener("pointerdown", function (ev) {
  if (busy || over) return;
  ev.preventDefault();
  var p = pointerPos(ev);
  if (deploySwapMode) { tapDeploySwap(unitAt(p)); return; }
  if (typeof ch3TargetTap === "function" && ch3TargetTap(p)) return;
  var u = unitAt(p);
  /* 攻撃タップを最優先: 選択中の部隊がいて、敵の円の中をタップしたら
     移動前でも攻撃する。接敵時は味方の円と重なり、中心が近い味方の
     選択に吸われて攻撃できないことがあったため、敵の円内タップは
     味方選択より攻撃を優先する。 */
  if (sel && !sel.done) {
    var tapped = units.filter(function (e) {
      return e.team && gimVisible(e) && dist(p, e) <= e.r + 4 &&
        inAttackRange(sel, e);
    }).sort(function (a, b) { return dist(p, a) - dist(p, b); })[0];
    if (tapped) {
      var atk0 = sel;
      doAttack(atk0, tapped);
      if (!over) finishUnit(atk0);
      return;
    }
  }
  if (u && !u.team && !u.reinf && !u.done) {
    selectUnit(u);
    drag = { unit: u, startX: u.x, startY: u.y, moved: false };
    cv.setPointerCapture(ev.pointerId);
    return;
  }
  if (u && u.team) {
    if (sel && !sel.done && inAttackRange(sel, u)) {
      var a = sel;
      doAttack(a, u);
      if (!over) finishUnit(a);
      return;
    }
    /* 攻撃できない理由を必ず出す（無言で意図表示に落ちない） */
    se(sel ? "error" : "info");
    if (sel && sel.done) {
      say(unitTitle(sel) + "は行動済みのため攻撃できない。");
    } else if (sel) {
      var short = Math.ceil(dist(sel, u) - attackReach(sel, u));
      say(sel.moved ?
        "射程外（あと約" + short + "）で攻撃できない。移動済みのため待機か補充を。" :
        "射程外（あと約" + short + "）。近づいてから敵をタップ。射程内なら移動せず攻撃できる。");
    } else {
      var canHit = units.filter(function (o) {
        return !o.team && !o.reinf && !o.done && inAttackRange(o, u);
      })[0];
      if (canHit) say(unitTitle(canHit) +
        "が射程内。選んで敵をタップすれば移動せず攻撃できる。");
    }
    selectedBaseId = null;
    if (!campaign.unlocked.intent) {
      intentEnemy = null;
      infoText = unitInfoRows(u, "敵の狙い表示は石橋の関で解放");
      syncUI(); draw(); return;
    }
    intentEnemy = u;
    var plan = aiPlan(u);
    infoText = unitInfoRows(u, "次の狙い：" + (plan.reinforce ? "補充要請" :
          plan.defending && plan.threat ?
            unitTitle(plan.threat) + "への迎撃（本拠地防衛）" :
          plan.guarding ? plan.objective.name + "の守備" :
          plan.target ? unitTitle(plan.target) + "への攻撃" :
          plan.objective ? plan.objective.name + "への進軍" : "進軍"));
    syncUI(); draw();
    return;
  }
  if (u && !u.team) {
    se("info");
    selectedBaseId = null;
    infoText = u.npc ? unitInfoRows(u, "友軍。退避先へ自動で進みます") :
      u.reinf ? "<b>マリティア増援隊</b>　兵" + u.hp + "　合流先へ自動で進みます"
                       : unitInfoRows(u, "行動終了");
    syncUI(); draw();
  } else if (!u) {
    se("info");
    intentEnemy = null;
    var b = baseAt(p.x, p.y);
    selectedBaseId = b ? b.id : null;
    if (b) {
      infoText = "<div class='row1'><b>" + b.name + "</b>（" + ownerName(b.owner) + "）　" +
          (b.kind === "castle" ? "城" : "街") + "</div>" +
          "<div class='row2'>物資+" + b.food + "/T・予備+" + b.men + "/T・守+" +
          (b.kind === "castle" ? "15" : "5") + "　部隊が入ると制圧</div>";
    } else {
      var tt = terrainAt(p.x, p.y), td = TERRAIN_DEF[tt] || 0;
      var tnote = tt === "forest" ? "移動が遅い" :
        tt === "ford" ? "移動が遅い" :
        tt === "road" ? "移動が速い" :
        tt === "bridge" ? "狭い橋は1隊で封鎖できる" :
        tt === "wheat" ? "火矢で燃やすと通れなくなる" :
        tt === "tower" ? "乗ると兵種を問わず射程175で射撃できる" :
        tt === "dry" ? "潮で現れたり消えたりする" :
        tt === "fire" ? "燃えていて通れない" : "";
      infoText = "<div class='row1'><b>" + TERRAIN_NAME[tt] + "</b>" +
        (td ? "　守+" + td : "") + "</div>" +
        (tnote ? "<div class='row2'>" + tnote + "</div>" : "");
    }
    syncUI(); draw();
  }
});
cv.addEventListener("pointermove", function (ev) {
  if (busy || over || !drag) return;
  var u = drag.unit;
  if (u.moved || !reach) return;
  var p = pointerPos(ev);
  var best = null, bd = 1e18;
  var ci = Math.floor(p.x / S), cj = Math.floor(p.y / S), R = 26;
  for (var j = Math.max(0, cj - R); j <= Math.min(GH - 1, cj + R); j++) {
    for (var i = Math.max(0, ci - R); i <= Math.min(GW - 1, ci + R); i++) {
      var k = j * GW + i;
      if (reach[k] > u.mv) continue;
      var cp = cellPos(k);
      var d = dist(cp, p);
      if (d < bd) { bd = d; best = cp; }
    }
  }
  if (best) {
    u.x = best.x; u.y = best.y;
    /* 一定距離ごとに足音 */
    if (!drag.stepAt) drag.stepAt = { x: drag.startX, y: drag.startY };
    if (dist(u, drag.stepAt) >= 28) {
      drag.stepAt = { x: u.x, y: u.y };
      se(moveSeName(u, true));
    }
    if (dist(u, { x: drag.startX, y: drag.startY }) > 10) drag.moved = true;
    stateVer++;
    updateSelInfo();
    draw();
  }
});
function endDrag() {
  if (!drag) return;
  var u = drag.unit;
  if (drag.moved && !u.moved) {
    if (!freeSpot(u, u)) {
      var placed = false;
      for (var ring = 1; ring < 12 && !placed; ring++) {
        for (var a = 0; a < 16; a++) {
          var p = { x: u.x + Math.cos(a / 16 * Math.PI * 2) * ring * 11,
                    y: u.y + Math.sin(a / 16 * Math.PI * 2) * ring * 11 };
          var k = cellOf(p.x, p.y);
          if (reach && reach[k] <= u.mv && clear[k] && freeSpot(p, u)) {
            u.x = p.x; u.y = p.y; placed = true; break;
          }
        }
      }
      if (!placed && reach) {
        /* 救済: 自由に止まれる到達先が無い（味方に囲まれて重なった等）
           場合は、開始位置より他の部隊から離れられる到達セルのうち
           最も離れた場所へ置く。ドラッグが無効になって行動不能に
           なることを防ぐ（次ターンにさらに離れられる）。 */
        function separation(p) {
          var m = 1e9;
          units.forEach(function (o) {
            if (o === u || o.hp <= 0 || o.npc) return;
            m = Math.min(m, dist(p, o) - (o.r + u.r));
          });
          return m;
        }
        var startSep = separation({ x: drag.startX, y: drag.startY });
        var bestP = null, bestSep = startSep + 4;
        for (var kk = 0; kk < GW * GH; kk++) {
          if (reach[kk] > u.mv || !clear[kk]) continue;
          var pp = cellPos(kk);
          if (dist(pp, { x: drag.startX, y: drag.startY }) <= 10) continue;
          var sep = separation(pp);
          if (sep > bestSep) { bestSep = sep; bestP = pp; }
        }
        if (bestP) { u.x = bestP.x; u.y = bestP.y; placed = true; }
      }
      if (!placed) { u.x = drag.startX; u.y = drag.startY; drag.moved = false; }
    }
    if (drag.moved) {
      u.prevPos = { x: drag.startX, y: drag.startY };
      u.moved = true;
      reach = null;
      se("step");
      if (units.some(function (e) {
            return e.team !== u.team && e.hp > 0 && dist(e, u) <= zocR(e) + 1;
          })) se("zoc");
      checkMerges();
      gimAfterMove(u);
      var captured = checkCaptures();
      if (!checkEnd() && !captured.length) {
        var targets = units.filter(function (e) { return e.team && inAttackRange(u, e); });
        say(unitTitle(u) + "移動確定。" + (targets.length ?
          "射程内の敵をタップで攻撃。" : "攻撃できる敵なし。補充か待機を。"));
      }
    }
  }
  drag = null;
  stateVer++; syncUI(); draw();
}
cv.addEventListener("pointerup", endDrag);
cv.addEventListener("pointercancel", endDrag);

/* 効果音・BGMエンジン本体（SE / BGM）はスクリプト冒頭に定義。
   ここではオン/オフボタンとの連動だけを行う（設定は保存される）。 */
function syncAudioButtons() {
  document.getElementById("seBtn").textContent = seOn ? "SEオン" : "SEオフ";
  document.getElementById("bgmBtn").textContent = bgmOn ? "BGMオン" : "BGMオフ";
  var hs = document.getElementById("helpSeBtn");
  if (hs) hs.textContent = seOn ? "SEオン" : "SEオフ";
  var hb = document.getElementById("helpBgmBtn");
  if (hb) hb.textContent = bgmOn ? "BGMオン" : "BGMオフ";
}
syncAudioButtons();
document.getElementById("seBtn").addEventListener("click", function () {
  seOn = !seOn;
  SE.setEnabled(seOn);
  saveAudioSettings();
  syncAudioButtons();
  if (seOn) { SE.unlock(); se("select"); }
});
document.getElementById("bgmBtn").addEventListener("click", function () {
  BGM.setEnabled(!bgmOn);
  syncAudioButtons();
  if (bgmOn) se("select");
});
