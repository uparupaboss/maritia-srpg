/* 会話シーン。openTalk(lines, 背景画像, 見出し, opts) で出撃前会話にも
   プロローグにも使う。lines は「名前「セリフ」」の配列か、行オブジェクト
   {name, text} / {narr} / {chapter}（プロローグ用。bg・head・cast・
   emblems・shake を行ごとに持てる）の配列。タップで送り、「スキップ」で
   閉じる。登場キャラは通常時の全身立ち絵（透過）を大きく出し、話者だけ
   明るく拡大、他方は暗く縮小する。敵将ヴォルネイ／ジャルクも全身立ち絵
   （赤い縁光つき）。モブの伝令兵「兵士」も全身立ち絵。立ち絵のない
   話者は顔グラ表示。
   ナレーション行は立ち絵を出さず中央表示（紋章を添えられる）。
   opts.onClose は閉じたとき（スキップ含む）に1回だけ呼ぶ。 */
var talkSeen = {}, talkState = null, prologueActive = false;
function talkEl() {
  var el = document.getElementById("talkOverlay");
  if (!el) {
    el = document.createElement("div");
    el.id = "talkOverlay"; el.hidden = true;
    el.innerHTML = "<div class='tkHead'><b></b><button type='button'>スキップ ≫</button></div>" +
      "<div class='tkCast'></div>" +
      "<div class='tkBox'><span class='tkName'></span><p></p><i>▼</i></div>";
    document.body.appendChild(el);
  }
  if (!el.dataset.bound) {
    el.dataset.bound = "1";
    el.addEventListener("click", function (ev) {
      if (ev.target.tagName === "BUTTON") closeTalk(); else advanceTalk();
    });
  }
  return el;
}
function talkBgCss(bg, tint) {
  if (!bg) return "";
  /* tint "map" は世界地図用: 国名が読めるよう暗幕は薄くする
     （表示側の contain・羊皮紙色・見出し色は styles.css の .mapBg） */
  var grad = tint === "red" ?
    "linear-gradient(rgba(40,8,10,.45),rgba(20,4,8,.88))" :
    tint === "map" ?
    "linear-gradient(rgba(24,18,8,.05),rgba(24,18,8,.08) 60%,rgba(11,24,48,.28))" :
    "linear-gradient(rgba(6,14,28,.35),rgba(6,14,28,.85))";
  return grad + ",url('" + bg + "')";
}
function openTalk(lines, bg, title, opts) {
  var list = lines.map(function (line) {
    if (typeof line !== "string") return line;
    var m = line.match(/^([^「]+)「(.*)」$/);
    return m ? { name: m[1], text: m[2] } : { name: "", text: line };
  });
  if (!list.length) return false;
  var cast = [];
  list.forEach(function (l) {
    if (l.name && FACE_BY_NAME[l.name] && cast.indexOf(l.name) < 0) cast.push(l.name);
  });
  var el = talkEl();
  el.classList.remove("fx-shake");
  el.classList.remove("mapBg");
  el.style.backgroundImage = talkBgCss(bg);
  el.querySelector(".tkHead b").textContent = title || "";
  talkState = { list: list, at: -1, timer: null, cast: cast,
    shown: cast.slice(0, 2), bg: bg || "", head: title || "",
    onClose: (opts && opts.onClose) || null };
  renderTalkCast();
  el.hidden = false;
  advanceTalk();
  return true;
}
/* 表示は最大2人。3人以上の会話（最終戦など）は話者に合わせて入れ替える。
   ナレーション／章タイトル行は立ち絵なしで紋章（あれば）だけ中央に出す */
function renderTalkCast() {
  var t = talkState, castEl = talkEl().querySelector(".tkCast");
  var line = t.at >= 0 ? t.list[t.at] : null;
  var key = line && (line.narr != null || line.chapter != null) ?
    "emblem:" + (line.emblems || []).join(",") : "cast:" + t.shown.join(",");
  if (t.castKey === key) return;   /* 同じ顔ぶれでは入場アニメを繰り返さない */
  t.castKey = key;
  if (line && (line.narr != null || line.chapter != null)) {
    castEl.classList.add("solo");
    castEl.innerHTML = (line.emblems || []).map(function (src) {
      return "<img class='tkEmblem' src='" + src + "' alt=''>";
    }).join("");
    return;
  }
  castEl.classList.toggle("solo", t.shown.length === 1);
  castEl.innerHTML = t.shown.map(function (n, i) {
    var stand = baseStandForName(n);
    return "<div class='tkActor " + (i ? "right" : "left") +
      (stand ? " stand" : " face") + (ENEMY_SPEAKERS[n] ? " enemy" : "") +
      "' data-name='" + n + "'>" +
      (stand ? "<img src='" + stand + "' alt='" + n + "'>"
             : faceImgHTML(FACE_BY_NAME[n], n)) + "</div>";
  }).join("");
}
function advanceTalk() {
  var t = talkState;
  if (!t) return;
  var el = talkEl(), p = el.querySelector(".tkBox p");
  if (t.timer) {                       /* 文字送り中のタップは全文表示 */
    clearInterval(t.timer); t.timer = null;
    p.textContent = talkLineText(t.list[t.at]);
    return;
  }
  if (++t.at >= t.list.length) { closeTalk(); return; }
  var line = t.list[t.at], n = 0;
  /* 同じ背景でも tint が変われば暗幕を差し替える（Scene 01 の地図の
     薄い暗幕、Scene 02→03 の同じ村背景への赤味など）。初回行も
     openTalk 側は tint なしで描くため、ここで必ず合わせる */
  if (line.bg && (line.bg !== t.bg || line.tint !== t.tint)) {
    t.bg = line.bg;
    t.tint = line.tint;
    el.style.backgroundImage = talkBgCss(line.bg, line.tint);
  }
  el.classList.toggle("mapBg", line.tint === "map");
  if (line.head && line.head !== t.head) {
    t.head = line.head;
    el.querySelector(".tkHead b").textContent = line.head;
  }
  if (line.cast) {                     /* シーン切替: 登場者をその場面の顔ぶれに */
    t.cast = line.cast;
    t.shown = line.cast.slice(0, 2);
  }
  if (line.name && t.cast.indexOf(line.name) >= 0 &&
      t.shown.indexOf(line.name) < 0) {
    var prev = t.at > 0 ? t.list[t.at - 1].name : "";
    var slot = t.shown.indexOf(prev);
    if (slot < 0 || t.shown.length < 2) slot = t.shown.length - 1;
    t.shown[slot] = line.name;
  }
  renderTalkCast();
  el.querySelector(".tkName").textContent = line.name || "";
  el.querySelector(".tkBox").classList.toggle("narr", line.narr != null);
  el.querySelector(".tkBox").classList.toggle("chapter", line.chapter != null);
  el.querySelectorAll(".tkActor").forEach(function (a) {
    a.classList.toggle("on", a.getAttribute("data-name") === line.name);
  });
  if (line.shake && !window.__FAST && !coinReduceMotion) {
    el.classList.remove("fx-shake");
    void el.offsetWidth;
    el.classList.add("fx-shake");
  }
  var text = talkLineText(line);
  p.textContent = "";
  se("select");
  if (window.__FAST || coinReduceMotion) { p.textContent = text; return; }
  t.timer = setInterval(function () {
    p.textContent = text.slice(0, ++n);
    if (n % 4 === 0) se("type");
    if (n >= text.length) { clearInterval(t.timer); t.timer = null; }
  }, 32);
}
function talkLineText(line) {
  if (line.narr != null) return line.narr;
  if (line.chapter != null) return line.chapter;
  return line.text || "";
}
function closeTalk(silent) {
  var onClose = talkState && talkState.onClose;
  if (talkState && talkState.timer) clearInterval(talkState.timer);
  talkState = null;
  talkEl().hidden = true;
  if (!silent && onClose) onClose();
}
/* 出撃前会話：同じ戦場への再挑戦では繰り返さない */
function openSortieTalk(node) {
  if (window.__FAST || !node.story || talkSeen[node.id]) return;
  talkSeen[node.id] = true;
  openTalk(node.story.split("<br>"), node.fieldBg, node.name + "　出撃前");
}
/* プロローグ（STORY_PAGES）も会話シーン仕様で再生する。台詞・順序は
   STORY_PAGES のまま（会話行の外側の「」だけ名前プレート表示に合わせて
   外す）。背景と紋章はシーンごと、Scene 03 は鬨の声で画面が揺れる。 */
var PROLOGUE_SCENE_ART = [
  /* Scene 01 は世界説明なので世界地図を背景にし、紋章は出さず
     地図の国名を見せる（ナレーション窓は紺地でそのまま読める） */
  { bg: "assets/world-map.webp", tint: "map" },
  { bg: "assets/field-village.webp" },
  { bg: "assets/field-village.webp", tint: "red", shake: true },
  { bg: "assets/field-bridge.webp" },
  { bg: "assets/field-castle.webp", emblems: ["assets/emblem-maritia.webp"] }
];
function openPrologue() {
  var lines = [];
  STORY_PAGES.forEach(function (page, si) {
    var art = PROLOGUE_SCENE_ART[si] || {};
    var cast = [];
    page.blocks.forEach(function (b) {
      if (b.who && FACE_BY_NAME[b.who] && cast.indexOf(b.who) < 0) cast.push(b.who);
    });
    page.blocks.forEach(function (b, bi) {
      var line = { bg: art.bg, tint: art.tint,
        head: page.no + "　" + page.title };
      if (bi === 0) {
        line.cast = cast;
        if (art.shake) line.shake = true;
      }
      if (b.who) {
        line.name = b.who;
        line.text = b.text.replace(/^「/, "").replace(/」$/, "");
      } else if (b.chapterTitle) {
        line.chapter = b.chapterTitle;
        line.emblems = art.emblems;
      } else {
        line.narr = b.narr;
        line.emblems = art.emblems;
      }
      lines.push(line);
    });
  });
  prologueActive = true;
  bgmSetScene("title");
  return openTalk(lines, PROLOGUE_SCENE_ART[0].bg,
    STORY_PAGES[0].no + "　" + STORY_PAGES[0].title, {
      onClose: function () {
        prologueActive = false;
        bgmSyncScene();
        flushToast();
        tryShowLevelUp();
      }
    });
}
/* 通常時立ち絵を後回しで先読みし、会話を開いたときの表示遅れをなくす */
setTimeout(function () {
  Object.keys(STAND_ART).forEach(function (k) {
    if (STAND_ART[k].base) { var im = new Image(); im.src = STAND_ART[k].base; }
  });
  Object.keys(STAND_BY_NAME).forEach(function (n) {
    var im = new Image(); im.src = STAND_BY_NAME[n];
  });
}, 1200);
