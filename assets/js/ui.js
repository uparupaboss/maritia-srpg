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
}
/* レベルアップ演出: 暗転＋大きな顔グラ＋金の輪。上がった能力だけを
   1行ずつ音に合わせて出す。ボタンは置かず、演出中のタップで全表示、
   次のタップで次へ進む（複数人は1人ずつ、最後のタップで閉じる。
   戻る導線なし）。敵ターン中・他のウインドウ表示中はキューに
   溜めて安全な場面で出す。 */
var levelUpQueue = [], levelUpCurrent = null;
var levelUpTimers = [], levelUpRevealed = 0;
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
  var before = computeUnitStats(kind, cur.prevLv, eq, classId, r);
  var after = computeUnitStats(kind, cur.lv, eq, classId, r);
  if (after.maxHp !== before.maxHp)
    rows.push({ label: "指揮上限", old: before.maxHp, value: after.maxHp,
                delta: "+" + (after.maxHp - before.maxHp) });
  if (LEARN_LVS.indexOf(cur.lv) >= 0)
    rows.push({ label: "スキル習得枠", old: spTotalForLv(cur.prevLv),
                value: spTotalForLv(cur.lv), delta: "+1" });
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
  var blockers = ["storyOverlay", "guideBar", "helpOverlay", "manualOverlay", "endOverlay", "marchOverlay",
                  "formationOverlay", "skillOverlay", "skillChoiceOverlay", "classOverlay", "campaignEnd",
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
    screenMode === "strategy" ? "" : "戦闘後は編成でスキルを取得できます。";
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
  if (!cur.sounded) bgmJingleOrSe("levelUp");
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
/* 遠回りマップの報酬: 敵隊長が仲間になる。加入Lvは遠回りの段階に合わせ
   （見張り塔・農地でLv2）、兵力は満員。出撃は自動では入れず、編成で
   選ばせる（出撃上限7を維持し、楽になりすぎないようにする） */
function grantRecruit(node) {
  if (!campaign || isRecruited()) return false;
  campaign.recruited = campaign.recruited || {};
  campaign.recruited[RECRUIT_ID] = true;
  var i = recruitIndex();
  campaign.rosterLv[i] = Math.max(campaign.rosterLv[i] || 1,
    node ? Math.max(2, node.tier || 2) : 2);
  campaign.rosterExp[i] = campaign.rosterExp[i] || 0;
  campaign.rosterHp[i] = rosterMax(i);
  return true;
}
function showRecruit() {
  if (!isRecruited()) return;
  campaign.recruitPending = false;
  var i = recruitIndex(), r = ALLY_ROSTER[i];
  var face = document.getElementById("recruitFace");
  face.src = "assets/faces/" + FACE_BY_NAME[r.name] + ".webp";
  face.alt = r.name;
  document.getElementById("recruitTitle").textContent =
    r.name + "が仲間になった！";
  /* 文字送り: 段落ごとに1文字ずつ。タップで全文表示に飛ばせる */
  startRecruitType([
    { text: "エストリア歩兵隊長" + r.name + "（歩兵隊 Lv" + campaign.rosterLv[i] +
      "）がマリティア軍に加わった。" },
    { br: 2 },
    { talk: true, text: "「同盟を裏切れなんて命令、最初から納得いかなかった。" +
      "……あんたらの戦いぶりを見て決めた。俺の槍と盾はあんたらに預ける。" +
      "城で真意を確かめるまで、共に戦わせてくれ」" },
    { br: 2 },
    { text: "編成画面で出撃部隊に入れられます（出撃は最大" + DEPLOY_MAX + "隊のまま）。" }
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
  if (goFormation) openFormation();   /* 編成側で select が鳴る */
  else { se("cancel"); tryShowLevelUp(); }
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

/* ---------- あらすじ（第一章「裏切りの同盟」。タップで進む） ---------- */
var STORY_PAGES = [
  "<p>主人公の騎士が仕える国マリティアは、宗主国フェルラーラから西の海洋の管理を任される海洋国。</p>" +
  "<p>陸で隣接する西の国エストリアは、砂漠の蛮族から南方を守護することを命じられている。</p>" +
  "<p>マリティアとエストリアは、ともにフェルラーラの剣と盾といわれるほどの同盟関係を、長きにわたり築いてきた。</p>",
  "<p>エストリアから要請を受け、治安維持のため共に南西伐にあたるため西に遠征してきた主人公たちマリティア軍。</p>" +
  "<p>だが、突然同行していたエストリアが裏切り、攻撃を仕掛けてきた。</p>",
  "<p>その理由もわからぬマリティア軍は退路を断たれ、包囲されてしまった。</p>" +
  "<p>やむなく事の真意を確かめるため、包囲を突破し、エストリア城に向けて進軍するのだった。</p>"
];
var storyPage = 0;
var storyTypeTimer = null, storyParas = [], storyTypeTotal = 0;
function storyNextLabel() {
  return storyPage >= STORY_PAGES.length - 1 ?
    "タップで戦略マップへ" : "タップで進む";
}
function renderStoryUpTo(shown) {
  var left = shown, html = "";
  storyParas.forEach(function (para, idx) {
    var take = Math.max(0, Math.min(para.length, left));
    left -= para.length;
    var isLast = shown < storyTypeTotal && take < para.length &&
      left > -para.length;
    if (take > 0 || isLast)
      html += "<p>" + para.slice(0, take)
        .replace(/&/g, "&amp;").replace(/</g, "&lt;") +
        (isLast ? "<span class='typeCursor'>▌</span>" : "") + "</p>";
  });
  document.getElementById("storyText").innerHTML = html;
}
function finishStoryType() {
  if (storyTypeTimer) { clearInterval(storyTypeTimer); storyTypeTimer = null; }
  renderStoryUpTo(storyTypeTotal);
  document.getElementById("storyNext").textContent = storyNextLabel();
}
function renderStory() {
  storyParas = STORY_PAGES[storyPage]
    .replace(/<\/p>/g, "\n").replace(/<[^>]+>/g, "")
    .split("\n").map(function (t) { return t.trim(); })
    .filter(function (t) { return t.length; });
  storyTypeTotal = storyParas.reduce(function (a, t) { return a + t.length; }, 0);
  document.getElementById("storyDots").textContent =
    STORY_PAGES.map(function (_, i) { return i === storyPage ? "●" : "○"; }).join("");
  var textEl = document.getElementById("storyText");
  textEl.classList.remove("page-in");
  void textEl.offsetWidth;
  textEl.classList.add("page-in");
  if (storyTypeTimer) { clearInterval(storyTypeTimer); storyTypeTimer = null; }
  if (window.__FAST || coinReduceMotion) { finishStoryType(); return; }
  /* 文字送り: タップで全文表示に飛ばせる */
  document.getElementById("storyNext").textContent = "タップで全文表示";
  var shown = 0;
  renderStoryUpTo(0);
  storyTypeTimer = setInterval(function () {
    shown += 2;
    if (shown >= storyTypeTotal) { finishStoryType(); return; }
    renderStoryUpTo(shown);
  }, 30);
}
function showStory() {
  bgmSetScene("title");
  storyPage = 0;
  var ov = document.getElementById("storyOverlay");
  ov.classList.remove("fx-fade");
  ov.hidden = false;
  void ov.offsetWidth;
  ov.classList.add("fx-fade");
  renderStory();
}
document.getElementById("storyOverlay").addEventListener("pointerdown", function (ev) {
  if (!isTapAdvanceEvent(ev)) return;
  if (ev.target.closest && ev.target.closest("button")) return;   /* DEBUG入口 */
  armTapAdvanceGuard();
  SE.unlock();   /* iOS対策: あらすじのタップで音を解禁 */
  se("select");
  if (storyTypeTimer) { finishStoryType(); return; }
  if (storyPage < STORY_PAGES.length - 1) {
    storyPage++;
    renderStory();
    return;
  }
  document.getElementById("storyOverlay").hidden = true;
  bgmSyncScene();
  flushToast();
  tryShowLevelUp();
});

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
  var typeRows = ["騎","歩","槍","弓","重","術","巨","増"].map(function (k) {
    var t = TYPE[k];
    return [k + " " + t.label, t.hp, t.atk, t.def, t.mv, t.rg];
  });
  var matchRows = ["騎","歩","槍","弓","重","術","巨"].map(function (k) {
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
      "+" + (lv - 1) * LV_STEP, radiusForLv(lv) * 2, spTotalForLv(lv)];
  });
  var skillHtml = "";
  SKILL_CATS.forEach(function (cat) {
    if (cat === "クラス専用") return;
    skillHtml += "<h3>" + cat + "</h3>";
    SKILLS.filter(function (d) { return d.cat === cat; }).forEach(function (d) {
      skillHtml += "<div class='helpRow'><b>" + d.icon + " " + d.name + "</b>" +
        "<br>" +
        d.desc + "</div>";
    });
  });
  var classHtml = "";
  if (anyLv3) {
    Object.keys(CLASSES).forEach(function (kind) {
      classHtml += "<h3>" + TYPE[kind].label + "（" + kind + "）から</h3>";
      CLASSES[kind].forEach(function (cl) {
        classHtml += "<div class='helpRow'><b>" + cl.icon + " " + cl.name + "</b><br>" +
          cl.desc + "<br>専用スキル「" + cl.excl.name + "」：" + cl.excl.desc +
          "（最大2段階・コスト 2→3）" +
          (cl.excl2 ? "<br>専用スキル「" + cl.excl2.name + "」：" + cl.excl2.desc +
            "（最大" + cl.excl2.max + "段階・コスト " +
            cl.excl2.costs.join("→") + "）" : "") + "</div>";
      });
    });
  }
  return [
    ["basic", "基本操作", "基本操作",
     "<ul>" +
     "<li><b>目的：</b>戦略ターン" + (c ? c.limit : 12) +
       "以内に北東の<b>エストリア城</b>を制圧する。道中の拠点を落として進軍ルートを開く。</li>" +
     "<li><b>流れ：</b>戦略マップで進軍先を選び「進軍」→戦術マップで戦闘→" +
       "損耗・物資・経験を持ち帰って戦略マップへ。</li>" +
     "<li>部隊の丸はコインの裏表で、<b>未選択・行動済みは基本クラスのアイコン</b>、" +
       "<b>選択すると裏返って顔グラ</b>になる。アイコンは自軍が紺地、敵が赤地。" +
       "<b>青いリング＋青い兵力帯＝自軍（マリティア）</b>、" +
       "<b>赤いリング＋赤い兵力帯＝敵軍（エストリア）</b>。行動済みはアイコンが暗くなり、" +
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
     "<li>ルートは自由。円形要塞の先は東（見張り塔・地形重視）／北（農地・補給重視）に分かれ、" +
       "南東の沼地は寄り道。</li>" +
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
     "<li>敵・拠点・地形をタップすると下部に情報が出る。部隊選択中は敵に▲有利／▼不利／＝互角とZOCを表示。拠点の収入（物・予）と地形ラベルは、拠点タップか右上の「情報」ボタンで表示。敵の物資などは上部の「敵」ボタンで確認。</li>" +
     (intent ?
       "<li><b>敵の狙い：</b>敵をタップすると次の狙い（橙の矢印・進路／攻撃対象／補充要請／守備）が見える。</li>" :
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
       "状態から始まった部隊は、外へ抜け出せる）。スキル「すり抜け」" +
       "（コスト2）装備中は味方を、スキル「敵陣突破」（コスト4）装備中は" +
       "敵とその封鎖（ZOC）を通過できる。どちらも重なって止まれない。" +
       "重装クラス専用スキル「絶対死守」を装備した部隊（赤いZOC）だけは" +
       "敵陣突破でもすり抜けられない（太い赤の破線）。</li>" +
     "<li>大きい部隊は川・山地の近くを通りにくく、狭路は中央しか通れない。" +
       "スキル「小回り」で緩和できる。味方同士は前列の隙間をすり抜けて" +
       "入れ替えられる（重なって止まることはできない）。</li>" +
     "<li>街道は速く、森・浅瀬は遅い。森・街・城に乗ると防御が上がる。</li></ul>"],
    ["match", "相性・兵種", "相性と兵種一覧",
     "<p>部隊を選ぶと敵に<b>▲有利</b>（攻撃+30%）／<b>▼不利</b>（相手の攻撃+30%）／＝互角が出る。" +
     "歩兵は全て互角。魔導は防御を半分無視する。</p>" +
     helpTable(["兵種", "有利な相手", "不利な相手"], matchRows) +
     "<h3>兵種一覧（基本値）</h3>" +
     helpTable(["兵種", "兵数", "攻", "守", "移動", "射程"], typeRows) +
     "<p>兵数は指揮上限の基本値。個人差・Lv・スキル・クラスで変わる。" +
     "移動・射程はマップ上の距離。増援隊は補充で出る弱い部隊。</p>"],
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
     "<li>全" + availableRosterCount() + "隊から出撃は最大" + DEPLOY_MAX + "隊・最低1隊。" +
       "「出撃／出撃中」で切り替える。最大出撃数はステージごとに決まっており、" +
       "編成画面の「斥候」一覧と拠点詳細に表示される（現行は全ステージ" +
       DEPLOY_MAX + "隊で、初期配置が重ならない間隔を確保している）。</li>" +
     "<li><b>仲間加入：</b>遠回りの地（見張り塔・北の農地・南東の沼地）を" +
       "クリアすると、敵隊長" + recruitName() + "が仲間になる（1回だけ）。" +
       "加入後も出撃は最大" + DEPLOY_MAX + "隊で、編成で入れ替える。</li>" +
     "<li>カードを横にフリック、または上の顔一覧をタップで隊を切り替える" +
     "（出撃中は青リング、待機は暗く、選択中は金リング）。" +
     "スライダー、「＋／−」（" + ALLOC_STEP + "ずつ）、「上限」、または兵数の数字をタップして直接入力で配分。" +
       "兵数は最低1、上限は指揮上限。増やす配分は徴発で、累計30兵ごとにLEGITIMACY-1" +
       "（減らす分は下がらない）。</li>" +
     "<li>待機部隊は戦闘に出ない。「補給」の15%回復は全部隊、勝利の40%回復は出撃部隊のみ。</li>" +
     "<li><b>セーブ：</b>戦略マップか編成の「セーブ」で1枠に保存（進行・兵力・Lv・経験値・" +
       "スキル・装備・クラス・物資・制圧・斥候・LEGITIMACY）。" +
       "「ロード」は2回押し（4秒以内）で今の進行を上書きして読み込む。</li>" +
     "<li>進行のリセットはヘルプの「システム」タブ＞「データ初期化」（2回押し。セーブデータは残る）。" +
     "編成下部は「出撃確定」で戦略マップへ戻る主導線と、脇の「セーブ」に分かれている。</li>" +
     "<li>カードの丸ボタンが装備・スキル・クラスチェンジの入口。装備中スキルは" +
     "顔の横の紋章で常時表示される。上部の旗7本が出撃枠。</li></ul>"],
    ["scout", "斥候", "斥候と敵情報",
     "<ul>" +
     "<li>前線（攻め込める拠点）と制圧済み拠点は情報が見える。それ以外は「？」のメダルで、" +
       "守備隊・制圧報酬・駐留収入が伏せられている。</li>" +
     "<li><b>斥候：</b>物資" + SCOUT_COST + "。戦略マップの情報カードか編成の斥候一覧から放つ。" +
       "制圧済み拠点からの距離で2〜3戦略ターン後に情報が開く" +
       "（「斥n」＝残りターン、「情」＝調査済み）。</li>" +
     "<li>戦略ターンが進むたび（戦闘終了・補給）に残りが減る。</li>" +
     "<li>遠回りの地の情報には「仲間になる敵隊長の噂」が出る。" +
     "クリアすればその隊長が加入する。</li></ul>"],
    ["level", "レベル・指揮", "レベルと指揮",
     "<ul>" +
     "<li>レベルアップ時は暗転して顔グラと金の輪が出て、上がった能力だけが" +
     "1行ずつ表示される。タップで全表示、もう一度タップで次へ進む" +
     "（複数人は1人ずつ、最後のタップで閉じる）。</li>" +
     "<li><b>経験値：</b>与えたダメージの8分の1（切り上げ）＋撃破5＋制圧5＋" +
       "勝利100（出撃して生き残った部隊）。スキル「経験値アップ」などで増える。</li>" +
     "<li>レベルアップで指揮兵数上限+" + LV_STEP + "。Lv3とLv5でスキルを1つ覚える。" +
       "円は少しだけ大きくなり（直径56→最大68）、Lv差は顔リングの太さと" +
       "Lvバッジ・兵力で分かる。</li></ul>" +
     helpTable(["Lv", "次まで", "上限+", "直径", "習得"], lvRows) +
     "<ul><li>大きい部隊はZOC・封鎖に少し強いが、場所を取り狭い橋・峠道を通りにくい。" +
     "スキル「小回り」で1段階ずつ小さくできる（最小直径48）。</li>" +
     "<li>Lv・経験値は戦略マップを通して引き継ぎ、セーブにも含まれる。敵のLvも段階で上がる。</li></ul>"],
    ["skill", "スキル", "スキルと装備枠",
     "<ul>" +
     "<li>Lv3とLv5でスキルを1つずつ覚える。習得枠が開くと3択カードが出る。" +
     "カードをタップ／長押しで裏返して詳細、もう一度タップで習得。" +
     "「あとで選ぶ」や一覧からの取得もできる。</li>" +
     "<li><b>装備中のみ有効。</b>装備枠は1つ、クラスチェンジで2つ。" +
       "枠が空いていれば取得時に自動で装備される。付け替えは自由。</li>" +
     "<li>「振り直す」で取得を全リセットして取り直せる（編成中いつでも）。" +
       "指揮拡張を外すと兵数は新しい上限に切り詰められる。</li></ul>" +
     "<h3>スキル一覧</h3>" + skillHtml],
    ["class", "クラス", "クラスチェンジ",
     anyLv3 ?
       "<ul>" +
       "<li>条件はLv" + CLASS_CHANGE_LV + "以上。兵種ごとに2分岐から選び、一度だけ（戻れない）。" +
       "編成の「チェンジ」から、2回押し（4秒以内）で確定。</li>" +
       "<li>選ぶとスキルの<b>装備枠が1→2</b>になり、クラス特有の技（常時効果）を獲得、" +
       "専用スキルが取得できるようになる（装備中のみ有効）。</li></ul>" +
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
function helpStoryHtml() {
  return "<section class='helpSec helpStory'><h2>第一章「裏切りの同盟」</h2>" +
    STORY_PAGES.join("") +
    "<h3>目的</h3><p>戦略ターン" + (campaign ? campaign.limit : 12) +
    "以内に、包囲を突破して北東の<b>エストリア城</b>を制圧し、" +
    "裏切りの真意を確かめること。道中の拠点を落として進軍ルートを開く。</p>" +
    "<button class='sub helpWideBtn' id='guideReplayBtn'>" +
    "あらすじ・案内を最初から再生</button></section>";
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
  if (ev.target.id === "guideReplayBtn") {
    document.getElementById("manualOverlay").hidden = true;
    seenGuides = {};
    pendingGuides = [];
    showGuide("strategy", "進軍の案内",
      "赤橙の「攻」の拠点をタップして「進軍」。村→石橋→円形要塞と進み、" +
      "北東のエストリア城を目指しましょう。「編成」で出撃・兵数・スキル・セーブ・斥候ができます。");
    showGuide("legitimacy", "LEGITIMACY（正統性）",
      "上部のゲージがエストリアの民衆の支持です（初期" + LEGIT_INIT + "）。" +
      "開放と最短制圧で上がり、補給・徴発・補充・敵全滅で下がります。" +
      "クリア時の高さで結末と評価が変わります。");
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
  if (!document.getElementById("storyOverlay").hidden ||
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
    o.team ? "assets/flag-enemy.webp" : "assets/flag-ally.webp";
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
   reduced-motionでは短い表示だけ、__FASTでは即時。判定には触れない */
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
}
function cancelMarch() {
  if (!marchState) return;
  marchState = null;
  if (marchRaf) { cancelAnimationFrame(marchRaf); marchRaf = null; }
  document.getElementById("marchOverlay").hidden = true;
  document.body.classList.remove("marching");
}
function playMarch(fromId, toId, label, done) {
  se("marchDrum");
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
    if (over.reason === "capture" && battleNode.par) {
      if (turn <= battleNode.par) apply(4);
      else if (turn <= battleNode.par + 2) apply(2);
    }
    if (over.reason === "annihilate") apply(-3);
    if (over.reason === "enemySupply") apply(2);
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
    !!(win && battleNode && battleNode.id === 7);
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
  var eqIds = rosterEquipped(i);
  var emblems = "";
  for (var ei = 0; ei < equipSlots(i); ei++) {
    var eqDef = eqIds[ei] ? SKILL_BY_ID[eqIds[ei]] : null;
    emblems += eqDef ?
      "<span class='heroEmblem' title='" + eqDef.name + "' aria-label='装備中 " +
        eqDef.name + "'>" + eqDef.icon + "</span>" :
      "<span class='heroEmblem empty' aria-label='装備枠 空き'>・</span>";
  }
  var faceKey = faceKeyForRoster(r);
  var classKey = CLASS_ICON_BY_KIND[r.kind];
  return "<article class='formationCard" +
      (i === formationSelIndex ? " current" : "") + (on ? "" : " bench") +
      "' data-i='" + i + "' aria-label='" + r.name + t.label + "'>" +
    "<div class='heroTop'>" +
      "<div class='heroCoin'>" +
        (on ? "<img class='heroDeployFlag' src='assets/flag-ally.webp' alt='出撃中'>" : "") +
        "<div class='heroCoinInner'>" +
          "<img class='heroFace' src='assets/faces/" + faceKey + ".webp' alt='" + r.name + "'>" +
          "<img class='heroCoinBack' src='assets/class-icons/" + classKey +
            "-ally.webp' alt='' aria-hidden='true'>" +
        "</div>" +
        "<img class='heroClassIcon' src='assets/class-icons/" + classKey +
          "-ally.webp' alt='' aria-hidden='true'>" +
        "<span class='heroEmblems'>" + emblems + "</span>" +
      "</div>" +
      "<div class='heroInfo'>" +
        "<div class='heroName'>" + r.name +
          "<span class='heroKind'>" + t.label + "</span></div>" +
        "<div class='heroSub'>" +
          "<span>Lv <b>" + lv + "</b></span>" +
          "<span>経験値 <b>" + (lv >= LV_MAX ? "MAX" :
            campaign.rosterExp[i] + "/" + expNeed(lv)) + "</b></span>" +
          "<span>" + (cl ? "<b>" + cl.name + "</b>" : "未チェンジ") + "</span>" +
          (sp > 0 ? "<span class='spReady'>習得枠 " + sp + "</span>" :
                    "<span>習得枠 0</span>") +
        "</div>" +
        "<div class='heroStats'>" +
          "<div class='heroStat'><span>攻</span><b>" + st.atk + "</b></div>" +
          "<div class='heroStat'><span>守</span><b>" + st.def + "</b></div>" +
          "<div class='heroStat'><span>移動</span><b>" + st.mv + "</b></div>" +
          "<div class='heroStat'><span>射程</span><b>" + st.rg + "</b></div>" +
          "<div class='heroStat'><span>規模</span><b>" + (st.r * 2) + "</b></div>" +
        "</div>" +
      "</div>" +
    "</div>" +
    "<div class='heroHpRow" + (nearCap ? " nearCap" : "") + "'>" +
      "<span class='heroHpLabel'>兵数</span>" +
      "<input class='heroHpNum' type='number' inputmode='numeric' min='1' max='" +
        sliderMax + "' step='1' value='" + hp + "' data-i='" + i +
        "' aria-label='" + r.name + "の兵数を直接入力' title='タップで兵数を入力'>" +
      "<span class='heroHpMax'>/ " + max + "（指揮上限）</span>" +
      "<span class='heroHpState'>" + (on ? "出撃中" : "待機") + "</span>" +
    "</div>" +
    "<div class='bar exp heroExp'><i style='width:" + expPct + "%'></i></div>" +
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
    "<div class='heroActions'>" +
      "<button class='heroDeployBtn" + (on ? "" : " benchBtn") +
        "' data-act='toggle' data-i='" + i + "'>" +
        (on ? "<img src='assets/flag-ally.webp' alt=''>出撃中" : "出撃させる") +
      "</button>" +
      "<div class='heroRoundBtns'>" +
        "<button class='roundEntry" + (sp > 0 ? " ready" : "") +
          "' data-act='skill' data-i='" + i + "' aria-label='スキル'>" +
          "<span class='roundIcon'>技</span><span class='roundLabel'>スキル</span>" +
          (sp > 0 ? "<span class='roundBadge'>" + sp + "</span>" : "") +
        "</button>" +
        "<button class='roundEntry" + (!cl && lv >= CLASS_CHANGE_LV ? " ready" : "") +
          (!cl && lv < CLASS_CHANGE_LV ? " locked" : "") +
          "' data-act='class' data-i='" + i + "'" +
          (!cl && lv < CLASS_CHANGE_LV ? " disabled" : "") +
          " aria-label='クラスチェンジ" +
          (!cl && lv < CLASS_CHANGE_LV ? "（Lv" + CLASS_CHANGE_LV + "で解放）" : "") +
          "'><span class='roundIcon'>" +
          (cl ? cl.icon : "変") + "</span><span class='roundLabel'>" +
          (cl ? cl.name : "チェンジ") + "</span>" +
          (cl ? "" : "<span class='roundSub'>" +
            (lv >= CLASS_CHANGE_LV ? "可能" : "Lv" + CLASS_CHANGE_LV + "で解放") +
            "</span>") + "</button>" +
      "</div>" +
    "</div></article>";
}
function renderScoutList() {
  var sh = "";
  NODES.forEach(function (node) {
    if (!node.template || campaign.owned[node.id]) return;
    var known = intelKnown(node), left = campaign.scouts[node.id];
    var detail, btn;
    if (known) {
      detail = (canAttack(node) ? "前線・情報あり" : "斥候で調査済み") +
        "：敵" + node.enemyCount + "隊／報酬 物資+" + node.rewardFood +
        "・予備+" + node.rewardMen + "／駐留収入 物資+" + node.incomeFood +
        "・予備+" + node.incomeMen +
        (nodeHasRecruit(node) ?
          "<br><b>噂：仲間になる敵隊長がいる</b>（クリアで加入）" : "");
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
  for (var fi = 0; fi < DEPLOY_MAX; fi++) {
    flags += "<span class='flagSlot" + (fi < dep.length ? "" : " empty") +
      "'><img src='assets/flag-ally.webp' alt=''></span>";
  }
  flags += "<span class='flagCount'><b>" + dep.length + "</b>/" + DEPLOY_MAX +
    "隊　全" + available.length + "隊</span>";
  document.getElementById("deployFlags").innerHTML = flags;
  showFormationToast();

  /* 顔一覧: 出撃中=青リング、待機=暗く、選択中=金リング。タップでジャンプ */
  document.getElementById("formationFaces").innerHTML = available.map(function (i) {
    var r = ALLY_ROSTER[i], on = dep.indexOf(i) >= 0;
    var sp = rosterSpRemaining(i);
    return "<button class='facePick" + (on ? " deployed" : " bench") +
      (i === formationSelIndex ? " selected" : "") +
      "' data-act='select' data-i='" + i + "' aria-pressed='" +
      (i === formationSelIndex) + "' aria-label='" + r.name +
      (on ? "（出撃中）" : "（待機）") + "'>" +
      "<img class='faceImg' src='assets/faces/" + faceKeyForRoster(r) + ".webp' alt=''>" +
      (on ? "<img class='faceFlag' src='assets/flag-ally.webp' alt='' aria-hidden='true'>" : "") +
      "<span class='faceLv'>Lv" + campaign.rosterLv[i] + "</span>" +
      (sp > 0 ? "<span class='faceSp' aria-label='習得枠" + sp + "'>" + sp + "</span>" : "") +
      "</button>";
  }).join("");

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
      !hidden("skillChoiceOverlay") || !hidden("manualOverlay")) return;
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
      "Lv" + CLASS_CHANGE_LV + "以上の部隊は「チェンジ」から上位クラスを選べます。" +
      "装備枠が2つになり、専用技と専用スキルが使えます。");
  } else {
    showGuide("formationSkill", "編成・スキル・斥候",
      "カードを横にフリック、または上の顔をタップで隊を切り替え。" +
      "スライダーと＋／−で兵数を配分し、丸ボタンから装備・スキル3択・" +
      "クラスチェンジへ進めます。斥候は右上の「斥候」から。");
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
/* ---------- スキル画面（スロット→獲得／脱着の2段構造） ----------
   上段: 装備スロット（タップで外す／差し替え）＋3択の獲得ボタン。
   下段: 所持スキル（脱着）と覚える一覧（獲得）を分ける。 */
var skillUnitIndex = null, skillMsg = "";
var skillSlotSel = null; /* {at, mode:"menu"|"swap"|"equip"} */
function skillShortText(def) {
  return SKILL_SHORT[def.id] || def.desc;
}
var skillPick = null;   /* 詳細表示中のスキルid */
var SK_STAT = [["atk","攻"],["def","守"],["mv","移動"],["rg","射程"],["r","規模"],["maxHp","兵上限"]];
function skStats(i, ids) {
  var sk = rosterSkills(i), eq = {};
  ids.forEach(function (id) { eq[id] = skillRankOf(sk, id) || 1; });
  return computeUnitStats(ALLY_ROSTER[i].kind, campaign.rosterLv[i], eq,
    campaign.rosterClass ? campaign.rosterClass[i] : null, ALLY_ROSTER[i]);
}
function renderSkill() {
  if (skillUnitIndex == null || !campaign) return;
  var i = skillUnitIndex, r = ALLY_ROSTER[i], t = TYPE[r.kind], cl = rosterClass(i);
  var lv = campaign.rosterLv[i], sk = rosterSkills(i), sp = rosterSpRemaining(i);
  var slots = equipSlots(i), eq = rosterEquipped(i).slice(0, slots), st = rosterStats(i);
  var exp = lv >= LV_MAX ? 100 : Math.round(campaign.rosterExp[i] / expNeed(lv) * 100);
  var next = LEARN_LVS.filter(function (x) { return x > lv && (x < CLASS_CHANGE_LV || cl); })[0];
  var rec = sp > 0 ? skillChoiceCandidates(i) : [];
  document.getElementById("skillTitle").textContent = "スキル";
  var slotHtml = "";
  for (var a = 0; a < slots; a++) {
    var d = eq[a] ? SKILL_BY_ID[eq[a]] : null;
    slotHtml += "<button class='skSlot" + (d ? " on' data-pick='" + d.id : "") + "'>" +
      "<i>" + (d ? d.icon : "＋") + "</i><span><small>装備中</small><b>" +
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
  var html = "<div class='skBar'><b>" + (sp > 0 ? "習得できる：あと" + sp + "つ" : "習得枠なし") + "</b><span>" +
    (sp > 0 ? "★はおすすめ" : next ? "次はLv" + next : "") + "</span></div>";
  SKILL_CATS.forEach(function (cat) {
    var defs = SKILLS.filter(function (d) {
      return d.cat === cat && (!d.classId || (cl && d.classId === cl.id));
    });
    if (!defs.length) return;
    html += "<h3 class='skCat'>" + cat + "</h3><div class='skGrid'>" + defs.map(function (d) {
      var own = skillRankOf(sk, d.id) > 0, on = eq.indexOf(d.id) >= 0;
      return "<button class='skTile" + (on ? " on" : own ? " own" : sp > 0 ? " can" : " off") +
        (skillPick === d.id ? " pick" : "") + "' data-pick='" + d.id + "'><i>" + d.icon + "</i><b>" + d.name +
        "</b><small>" + (on ? "装備中" : own ? "習得済" : rec.indexOf(d.id) >= 0 ? "★" : "") + "</small></button>";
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
  if (!d) { box.innerHTML = "<p class='skHint'>スキルをタップすると、効果を確認できます。</p>"; return; }
  var own = skillRankOf(rosterSkills(i), d.id) > 0, on = eq.indexOf(d.id) >= 0;
  var after = on ? eq.filter(function (x) { return x !== d.id; }) :
    eq.length < slots ? eq.concat(d.id) : [d.id].concat(eq.slice(1));
  var a = skStats(i, eq), b = skStats(i, after);
  var diff = SK_STAT.filter(function (k) { return a[k[0]] !== b[k[0]]; }).map(function (k) {
    var v = k[0] === "r" ? 2 : 1;
    return "<span class='" + (b[k[0]] > a[k[0]] ? "up" : "down") + "'>" + k[1] + " " + a[k[0]] * v + "→" + b[k[0]] * v + "</span>";
  }).join("");
  var btns = !own ? "<button data-sk='learn'" + (sp < 1 ? " disabled" : "") + ">" + (sp < 1 ? "習得枠なし" : "習得する") + "</button>" :
    on ? "<button class='sub' data-sk='toggle'>外す</button>" :
    eq.length < slots ? "<button data-sk='toggle'>装備する</button>" :
    eq.map(function (id, at) {
      return "<button data-sk='swap' data-at='" + at + "'>" + SKILL_BY_ID[id].name + "と交換</button>";
    }).join("");
  box.innerHTML = "<div class='skDName'><i>" + d.icon + "</i><b>" + d.name + "</b></div><p>" + d.desc.replace(/／段階/g, "") +
    "</p><div class='skDiff'>" + diff + "</div><div class='skBtns'>" + btns + "</div>";
}
function openSkill(i, silent) {
  document.getElementById("classOverlay").hidden = true;
  skillUnitIndex = i;
  skillMsg = "";
  skillSlotSel = null;
  skillPick = rosterEquipped(i)[0] || null;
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

/* ---------- スキル3択（習得枠が開いたときの提示） ----------
   カードをタップ／長押しで裏返して詳細、もう一度タップで習得。
   一覧画面からの取得・装備・振り直しも従来どおり使える。 */
var skillChoiceIndex = null, skillChoiceIds = [], skillChoiceFlipped = null;
var skillChoiceReturn = "formation", skillChoiceMsg = "";
var skillChoiceLongTimer = null, skillChoiceSuppressClick = false;
var SKILL_SHORT = {
  atk:"攻撃+4", def:"防御+3", command:"指揮上限+20",
  move:"移動力+10", range:"射程+10", compact:"部隊が小さくなる",
  ghost:"味方をすり抜ける", breakthrough:"敵と封鎖をすり抜ける",
  supply:"補給が速く、遠くで合流", frugal:"維持費−3",
  forest:"森で防御+6・移動速い", bridge:"橋で攻+4・守+6",
  plain:"平原・街道で攻+3", waterside:"浅瀬・湿地で守+6",
  match:"相性有利が強くなる", exp:"経験値+25%"
};
var SKILL_CAT_CLASS = {
  "基本強化":"cat-basic", "機動・射程・サイズ":"cat-move",
  "補給":"cat-supply", "地の利":"cat-terrain",
  "特殊":"cat-special", "クラス専用":"cat-class"
};
function skillChoiceCandidates(i) {
  var r = ALLY_ROSTER[i], cl = rosterClass(i), sk = rosterSkills(i);
  var affinity = {
    "騎":["move","plain","match","atk"], "重":["def","command","bridge","frugal"],
    "弓":["range","forest","atk","move"], "歩":["def","atk","exp","command"],
    "術":["range","atk","exp","move"], "槍":["def","bridge","match","command"],
    "巨":["def","command","plain","atk"]
  }[r.kind] || [];
  var eligible = SKILLS.filter(function (def) {
    if (skillRankOf(sk, def.id) > 0) return false;
    if (def.classId) return cl && def.classId === cl.id;
    return true;
  });
  var offset = (i * 3 + campaign.rosterLv[i] + skillSpent(sk) * 5) %
    Math.max(1, eligible.length);
  eligible.sort(function (a, b) {
    function score(def) {
      var v = 0;
      if (def.classId) v += 100;
      var ai = affinity.indexOf(def.id);
      if (ai >= 0) v += 60 - ai * 9;
      return v;
    }
    return score(b) - score(a);
  });
  var picked = [], usedCats = {};
  /* 1枚目は相性の良いもの、残りはカテゴリを散らして選ぶ */
  eligible.forEach(function (def) {
    if (picked.length >= 3) return;
    if (picked.length && usedCats[def.cat] && eligible.length > 3) return;
    picked.push(def); usedCats[def.cat] = true;
  });
  if (picked.length < 3) {
    for (var k = 0; k < eligible.length && picked.length < 3; k++) {
      var def2 = eligible[(offset + k) % eligible.length];
      if (picked.indexOf(def2) < 0) picked.push(def2);
    }
  }
  return picked.map(function (def) { return def.id; });
}
function renderSkillChoice() {
  if (skillChoiceIndex == null || !campaign) return;
  var i = skillChoiceIndex, r = ALLY_ROSTER[i], t = TYPE[r.kind];
  var sp = rosterSpRemaining(i);
  document.getElementById("skillChoiceTitle").textContent =
    r.name + t.label + "のスキル";
  document.getElementById("skillChoiceHead").innerHTML =
    "<img class='face' src='assets/faces/" + faceKeyForRoster(r) +
      ".webp' alt='" + r.name + "'>" +
    "<span><b>" + r.name + "</b>　Lv" + campaign.rosterLv[i] + "<br>" +
      (rosterClass(i) ? rosterClass(i).name : t.label) + "</span>" +
    "<span class='choiceSp'>習得枠 <b>" + sp + "</b></span>";
  document.getElementById("skillChoiceCards").innerHTML =
    skillChoiceIds.map(function (id) {
      var def = SKILL_BY_ID[id];
      var flipped = skillChoiceFlipped === id;
      var slotFree = rosterEquipped(i).length < equipSlots(i);
      return "<button class='choiceCard " + (SKILL_CAT_CLASS[def.cat] || "") +
        (flipped ? " flipped" : "") + "' data-choice-skill='" + id +
        "' aria-pressed='" + flipped + "' aria-label='" + def.name + "'>" +
        "<span class='choiceInner'>" +
          "<span class='choiceFace choiceFront'>" +
            "<span class='choiceCat'>" + def.cat + "</span>" +
            "<span class='choiceIcon'>" + def.icon + "</span>" +
            "<span class='choiceName'>" + def.name + "</span>" +
            "<span class='choiceShort'>" +
              (SKILL_SHORT[id] || def.desc) + "</span>" +
            "<span class='choiceTap'>タップで詳細</span>" +
          "</span>" +
          "<span class='choiceFace choiceBack'>" +
            "<span class='choiceCat'>" + def.cat + "</span>" +
            "<span class='choiceIcon'>" + def.icon + "</span>" +
            "<span class='choiceName'>" + def.name + "</span>" +
            "<span class='choiceDesc'>" + def.desc + "</span>" +
            "<span class='choiceMeta'>" +
              "<span>装備枠 <b>" + rosterEquipped(i).length + "/" +
                equipSlots(i) + "</b></span>" +
              "<span>" + (slotFree ? "<b>自動で装備</b>" :
                "枠満杯：<br><b>未装備</b>で習得") + "</span>" +
            "</span>" +
            "<span class='choiceAcquire'>再タップで習得</span>" +
          "</span>" +
        "</span></button>";
    }).join("");
  document.getElementById("skillChoiceMsg").textContent = skillChoiceMsg;
}
function openSkillChoice(i, returnTo, silent) {
  if (!campaign || !rosterAvailable(i)) return false;
  openSkill(i, silent); return true;
}
function closeSkillChoice(toList) {
  var i = skillChoiceIndex;
  document.getElementById("skillChoiceOverlay").hidden = true;
  skillChoiceIndex = null;
  skillChoiceFlipped = null;
  bgmSyncScene();
  if (toList && i != null) {
    openSkill(i, true);
    return;
  }
  if (skillChoiceReturn === "skill" && i != null) {
    skillUnitIndex = i;
    renderSkill();
    document.getElementById("skillOverlay").hidden = false;
  }
  renderFormation();
  tryShowLevelUp();
}
function flipSkillChoice(id) {
  skillChoiceFlipped = skillChoiceFlipped === id ? null : id;
  se("select");
  renderSkillChoice();
}
function acquireFromChoice(id) {
  var i = skillChoiceIndex;
  if (i == null) return;
  skillUnitIndex = i;
  if (!acquireSkill(i, id)) {
    skillChoiceMsg = skillMsg;
    renderSkillChoice();
    return;
  }
  formationMsg = skillMsg;
  document.getElementById("skillChoiceOverlay").hidden = true;
  skillChoiceIndex = null;
  skillChoiceFlipped = null;
  if (skillChoiceReturn === "skill") {
    renderSkill();
    document.getElementById("skillOverlay").hidden = false;
  }
  renderFormation();
  bgmSyncScene();
  tryShowLevelUp();
}
document.getElementById("skillChoiceOverlay").addEventListener("click", function (ev) {
  var card = ev.target.closest ? ev.target.closest("[data-choice-skill]") : null;
  if (!card) return;
  if (skillChoiceSuppressClick) { skillChoiceSuppressClick = false; return; }
  var id = card.getAttribute("data-choice-skill");
  if (skillChoiceFlipped === id) acquireFromChoice(id);
  else flipSkillChoice(id);
});
document.getElementById("skillChoiceOverlay").addEventListener("pointerdown", function (ev) {
  var card = ev.target.closest ? ev.target.closest("[data-choice-skill]") : null;
  if (!card) return;
  var id = card.getAttribute("data-choice-skill");
  clearTimeout(skillChoiceLongTimer);
  skillChoiceLongTimer = setTimeout(function () {
    skillChoiceSuppressClick = true;
    if (skillChoiceFlipped !== id) flipSkillChoice(id);
  }, 550);
});
["pointerup", "pointercancel", "pointerleave"].forEach(function (type) {
  document.getElementById("skillChoiceOverlay").addEventListener(type, function () {
    clearTimeout(skillChoiceLongTimer);
  });
});
document.getElementById("skillChoiceOverlay").addEventListener("contextmenu", function (ev) {
  if (ev.target.closest && ev.target.closest("[data-choice-skill]")) ev.preventDefault();
});
document.getElementById("skillChoiceCloseBtn").addEventListener("click", function () {
  se("cancel");
  closeSkillChoice(false);
});
document.getElementById("skillChoiceListBtn").addEventListener("click", function () {
  se("select");
  closeSkillChoice(true);
});
function acquireSkill(i, id) {
  var def = SKILL_BY_ID[id];
  if (!def || !campaign) return false;
  if (def.classId && (!rosterClass(i) || rosterClass(i).id !== def.classId)) {
    skillMsg = "「" + def.name + "」はクラス専用です。";
    se("error"); renderSkill(); return false;
  }
  var sk = rosterSkills(i), rank = skillRankOf(sk, id);
  if (rank >= 1) { skillMsg = def.name + "は習得済みです。"; se("error"); renderSkill(); return false; }
  var cost = 1;
  if (rosterSpRemaining(i) < cost) {
    skillMsg = "習得枠がありません（Lv3・Lv5で解放）。";
    se("error"); renderSkill(); return false;
  }
  sk[id] = rank + 1;
  disarmConfirm("skillReset");
  var eq = rosterEquipped(i), autoEq = false;
  if (eq.indexOf(id) < 0 && eq.length < equipSlots(i)) {
    eq.push(id); autoEq = true;
    campaign.rosterHp[i] = Math.max(1, Math.min(rosterMax(i), campaign.rosterHp[i]));
  }
  skillMsg = "「" + def.name + "」を取得" +
    (autoEq ? "・装備しました。" :
     eq.indexOf(id) >= 0 ? "しました（装備中）。" :
     "しました。スロットが満杯のため未装備です。") +
    (id === "command" && eq.indexOf(id) >= 0 ?
      "編成で兵数を増やせます。" : "");
  skillSlotSel = null;
  se("skillGet");
  renderSkill(); renderFormation();
  return true;
}
function toggleEquip(i, id) {
  var eq = rosterEquipped(i), at = eq.indexOf(id);
  var def = SKILL_BY_ID[id];
  if (!def || skillRankOf(rosterSkills(i), id) <= 0) return false;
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
  if (!def || !oldDef || eq.indexOf(id) >= 0 ||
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
  skillMsg = "振り直しました。習得枠 " + rosterSpRemaining(i) + "。";
  se("cancel");
  renderSkill(); renderFormation();
}
/* ---------- クラスチェンジ画面 ---------- */
var classUnitIndex = null, classMsg = "";
function renderClass() {
  if (classUnitIndex == null || !campaign) return;
  var i = classUnitIndex, r = ALLY_ROSTER[i], t = TYPE[r.kind];
  var lv = campaign.rosterLv[i], cl = rosterClass(i);
  document.getElementById("classTitle").textContent =
    r.name + t.label + "のクラスチェンジ";
  document.getElementById("classHead").innerHTML =
    (faceKeyForRoster(r) ? "<div class='headFaceRow'>" +
      faceImgHTML(faceKeyForRoster(r), r.name + t.label) + "<div>" : "") +
    "現在：<b>" + (cl ? cl.name : t.label) + "</b>　Lv" + lv +
    "　装備枠 " + rosterEquipped(i).length + "/" + equipSlots(i) + "<br>" +
    (cl ? "クラスチェンジ済み。装備枠2つ・クラス特有の技・専用スキルが使えます。" :
      "条件：<b>Lv" + CLASS_CHANGE_LV + "以上</b>（現在Lv" + lv + "）" +
      (lv >= CLASS_CHANGE_LV ? "　<b>条件を満たしています！</b>" :
        "　あと経験値 " + (expNeed(lv) - campaign.rosterExp[i]) + " でLv" + (lv + 1)) +
      "<br>装備枠1→2＋専用技＋専用スキル。分岐は一度だけ。") +
    (faceKeyForRoster(r) ? "</div></div>" : "");
  document.getElementById("classMsg").textContent = classMsg;
  var html = "";
  (CLASSES[r.kind] || []).forEach(function (def) {
    var isCur = cl && cl.id === def.id;
    html += "<div class='classRow" + (isCur ? " current" : "") + "'>" +
      "<div class='nm'>" + def.icon + "　" + def.name +
      (isCur ? "（現在のクラス）" : "") + "</div>" +
      "<div class='desc'>" + def.desc + "<br>" +
      "専用スキル「" + def.excl.name + "」：" + def.excl.desc +
      "（取得コスト ポイント2→3、装備中のみ有効）<br>" +
      (def.excl2 ? "専用スキル「" + def.excl2.name + "」：" + def.excl2.desc +
        "（取得コスト ポイント" + def.excl2.costs.join("→") +
        "、装備中のみ有効）<br>" : "") +
      "装備枠：2つ</div>" +
      (cl ? "" :
        "<button data-class='" + def.id + "'" +
        (lv < CLASS_CHANGE_LV ? " disabled" : "") + ">" +
        (lv < CLASS_CHANGE_LV ? "Lv" + CLASS_CHANGE_LV + "で解放" :
          armState.key === "class:" + i + ":" + def.id ? def.name + "？" :
          def.name + "にする") + "</button>") +
      "</div>";
  });
  document.getElementById("classList").innerHTML = html;
}
function openClass(i, silent) {
  document.getElementById("skillOverlay").hidden = true;
  classUnitIndex = i;
  classMsg = "";
  disarmConfirm("class:");
  renderClass();
  document.getElementById("classOverlay").hidden = false;
  bgmSyncScene();   /* prep継続 */
  document.getElementById("classScroll").scrollTop = 0;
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
  disarmConfirm("class:");
  classMsg = ALLY_ROSTER[i].name + TYPE[ALLY_ROSTER[i].kind].label + "が" +
    def.name + "にクラスチェンジ！ 装備枠が2つになり、" + def.desc +
    "。専用スキル「" + def.excl.name + "」" +
    (def.excl2 ? "「" + def.excl2.name + "」" : "") + "も取得できます。";
  formationMsg = classMsg;
  se("classChange");
  renderClass(); renderFormation();
  return true;
}
function canAttack(node) {
  if (!node || !node.template || campaign.owned[node.id] || campaign.over) return false;
  return nodeAdj(node.id).some(function (id) { return campaign.owned[id]; });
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
        (nodeHasRecruit(NODES[id]) ? "・仲間になる敵隊長の噂" : "") + "）。";
    }
  });
  if (!campaign.over && campaign.turn > campaign.limit) {
    campaign.over = { win:false,
      text:"戦略ターン" + campaign.limit + "を過ぎ、エストリア軍の反攻でマリティア軍は撤退しました。裏切りの真意は分からないままだった。" };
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
  if (sel) {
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
    supplyText(1, "エストリア", "red", true);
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
document.getElementById("endBtn").addEventListener("click", function () {
  if (!busy && !over) { se("confirm"); endPlayerPhase(); }
  else se("error");
});
document.getElementById("retryBtn").addEventListener("click", function () {
  se("confirm");
  document.getElementById("endOverlay").hidden = true;
  concludeBattle();
  bgmSyncScene();
});
/* 編成へ: 結果を確定（報酬・LEGITIMACY・行軍）してから編成を開く。
   章が終わっている場合は章終了画面を優先する */
document.getElementById("endFormationBtn").addEventListener("click", function () {
  document.getElementById("endOverlay").hidden = true;
  concludeBattle();
  bgmSyncScene();
  if (!campaign.over) openFormation();
});
document.getElementById("retreatBtn").addEventListener("click", function () {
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
  se("confirm");
  playMarch(fromId, node.id, "進軍 — " + node.name + "へ", function () {
    startBattle(node.id);
  });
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
  if (act === "select") selectFormationUnit(i, true);
  else if (act === "equip") { formationSelIndex = i; openSkill(i); }
  else if (act === "skill") {
    formationSelIndex = i;
    if (rosterSpRemaining(i) > 0) openSkillChoice(i, "formation");
    else openSkill(i);
  }
  else if (act === "class") { formationSelIndex = i; openClass(i); }
  else if (act === "toggle") toggleDeploy(i);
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
  var msg = "取得済みをすべて外し、習得枠を戻します。もう一度押すと確定。";
  if (!confirmTwice("skillReset", this, "振り直す？", msg,
        function () { resetSkills(skillUnitIndex); }, renderSkill, true)) {
    skillMsg = msg;
    renderSkill();
  }
});
document.getElementById("classOverlay").addEventListener("click", function (ev) {
  var btn = ev.target.closest ? ev.target.closest("button[data-class]") : null;
  if (!btn || btn.disabled || classUnitIndex == null) return;
  var id = btn.getAttribute("data-class");
  var def = CLASS_BY_ID[id];
  var msg = def.name + "への分岐は一度だけです。もう一度「" + def.name +
    "？」を押すと確定します。";
  if (!confirmTwice("class:" + classUnitIndex + ":" + id, btn, def.name + "？",
        msg, function () { classChange(classUnitIndex, id); }, renderClass)) {
    classMsg = msg;
    renderClass();
  }
});
document.getElementById("classCloseBtn").addEventListener("click", function () {
  closeClass();
});
/* 「データ初期化」はヘルプのシステムタブ内・赤枠の危険区域に置く（2回押し） */
document.getElementById("resetCampaignBtn").addEventListener("click", function () {
  var msg = "現在の進軍を最初からやり直します（セーブデータは残ります）。" +
    "確定する場合は、もう一度「本当に初期化？」を押してください。";
  var sysMsg = document.getElementById("systemMsg");
  if (!confirmTwice("reset", this, "本当に初期化？", msg, function () {
        sysMsg.textContent = "";
        ["manualOverlay", "formationOverlay", "scoutOverlay", "skillOverlay",
         "classOverlay", "skillChoiceOverlay"].forEach(function (id) {
          document.getElementById(id).hidden = true;
        });
        resetCampaign();
        se("confirm");
      }, function () { sysMsg.textContent = ""; }, true)) {
    sysMsg.textContent = msg;
  }
});
document.getElementById("campaignRetryBtn").addEventListener("click", function () {
  resetCampaign();
  se("confirm");
});
document.getElementById("stratCv").addEventListener("pointerdown", function (ev) {
  if (campaign.over || marchState) return;
  var r = this.getBoundingClientRect();
  var px = (ev.clientX - r.left) * SW / r.width;
  var py = (ev.clientY - r.top) * SH / r.height;
  var best = null, bd = 1e9;
  NODES.forEach(function (n) {
    var np = nodeXY(n);
    var d = Math.hypot(np.x - px, np.y - py);
    if (d < 42 && d < bd) { bd = d; best = n; }
  });
  if (best) {
    campaign.selected = best.id;
    if (campaign.owned[best.id]) campaign.current = best.id;
    se("select");
    updateStrategyUI(); drawStrategy();
  }
});
document.getElementById("startBtn").addEventListener("click", function () {
  SE.unlock();   /* iOS対策: 開始ボタンで音を解禁 */
  document.getElementById("helpOverlay").hidden = true;
  se(battleStarted ? "cancel" : "confirm");
  if (!battleStarted) {
    battleStarted = true;
    if (battleNode && battleNode.guide)
      showGuide("node" + battleNode.id, battleNode.guide[0], battleNode.guide[1]);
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
    var d = dist(u, p);
    if (d < Math.max(u.r + 6, TAP_R) && d < bd) { bd = d; best = u; }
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
  var u = unitAt(p);
  /* 攻撃タップを最優先: 選択中の部隊がいて、敵の円の中をタップしたら
     移動前でも攻撃する。接敵時は味方の円と重なり、中心が近い味方の
     選択に吸われて攻撃できないことがあったため、敵の円内タップは
     味方選択より攻撃を優先する。 */
  if (sel && !sel.done) {
    var tapped = units.filter(function (e) {
      return e.team && dist(p, e) <= e.r + 4 && inAttackRange(sel, e);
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
          plan.guarding ? plan.objective.name + "の守備" :
          plan.target ? unitTitle(plan.target) + "への攻撃" :
          plan.objective ? plan.objective.name + "への進軍" : "進軍"));
    syncUI(); draw();
    return;
  }
  if (u && !u.team) {
    se("info");
    selectedBaseId = null;
    infoText = u.reinf ? "<b>マリティア増援隊</b>　兵" + u.hp + "　合流先へ自動で進みます"
                       : unitInfoRows(u, "行動終了");
    syncUI(); draw();
  } else if (!u) {
    se("info");
    intentEnemy = null;
    var b = baseAt(p.x, p.y);
    selectedBaseId = b ? b.id : null;
    if (b) {
      infoText = "<div class='row1'><b>" + b.name + "</b>（" + OWNER_NAME[b.owner] + "）　" +
          (b.kind === "castle" ? "城" : "街") + "</div>" +
          "<div class='row2'>物資+" + b.food + "/T・予備+" + b.men + "/T・守+" +
          (b.kind === "castle" ? "15" : "5") + "　部隊が入ると制圧</div>";
    } else {
      var tt = terrainAt(p.x, p.y), td = TERRAIN_DEF[tt] || 0;
      var tnote = tt === "forest" ? "移動が遅い" :
        tt === "ford" ? "移動が遅い" :
        tt === "road" ? "移動が速い" :
        tt === "bridge" ? "狭い橋は1隊で封鎖できる" : "";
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
            if (o === u || o.hp <= 0) return;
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
