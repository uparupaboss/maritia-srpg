/* 会話シーン。openTalk(lines, 背景画像, 見出し, opts) で出撃前会話にも
   プロローグにも使う。lines は「名前「セリフ」」の配列か、行オブジェクト
   {name, text} / {narr} / {chapter}（プロローグ用。bg・head・cast・
   emblems・shake・mapFlags を行ごとに持てる）の配列。タップで送り、「スキップ」で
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
      "<div class='tkMapFlags' hidden aria-hidden='true'></div>" +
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
/* 世界地図（Scene 01）の国旗演出。説明されている国の国旗を、地図上の
   その国の位置（国名表示の少し上）にふわりと立てる。x/y は地図画像
   （world-map.webp 1179x1572）に対する中心位置％。旗レイヤーは
   background contain の表示矩形に JS でぴったり重ねるので、画面サイズが
   変わっても地図との相対位置は保たれる。マリティア＝flag-ally、
   エストリア＝flag-enemy が各国の正式国旗。アルシオン法国は Scene 01
   のナレーションに登場しないため旗は出さない */
var MAP_FLAGS = [
  { id: "ferlara", name: "聖フェルラーン", src: "assets/flag-ferlara.webp", x: 40, y: 18.5 },
  { id: "maritia", name: "マリティア", src: "assets/flag-ally.webp", x: 22, y: 49.5 },
  { id: "estria", name: "エストリア", src: "assets/flag-enemy.webp", x: 71, y: 38.5 }
];
var MAP_FLAG_ASPECT = 1179 / 1572;
function mapFlagLayer() {
  var el = talkEl(), layer = el.querySelector(".tkMapFlags");
  if (!layer) {
    layer = document.createElement("div");
    layer.className = "tkMapFlags"; layer.hidden = true;
    layer.setAttribute("aria-hidden", "true");
    el.insertBefore(layer, el.querySelector(".tkCast"));
  }
  if (!layer.firstChild) {
    layer.innerHTML = MAP_FLAGS.map(function (f) {
      return "<div class='tkMapFlag' data-flag='" + f.id + "' style='left:" +
        f.x + "%;top:" + f.y + "%'><span class='tkMapFlagPole'></span>" +
        "<img src='" + f.src + "' alt=''>" +
        "<span class='tkMapFlagName'>" + f.name + "</span></div>";
    }).join("");
  }
  return layer;
}
/* contain 背景の表示矩形（パディングボックス内中央）を再現して重ねる */
function layoutMapFlags() {
  var el = document.getElementById("talkOverlay");
  if (!el || el.hidden) return;
  var layer = el.querySelector(".tkMapFlags");
  if (!layer || layer.hidden) return;
  var cs = getComputedStyle(el);
  var padL = parseFloat(cs.paddingLeft) || 0, padR = parseFloat(cs.paddingRight) || 0;
  var padT = parseFloat(cs.paddingTop) || 0, padB = parseFloat(cs.paddingBottom) || 0;
  var pw = el.clientWidth - padL - padR, ph = el.clientHeight - padT - padB;
  var w = Math.min(pw, ph * MAP_FLAG_ASPECT), h = w / MAP_FLAG_ASPECT;
  layer.style.left = (padL + (pw - w) / 2) + "px";
  layer.style.top = (padT + (ph - h) / 2) + "px";
  layer.style.width = w + "px";
  layer.style.height = h + "px";
}
window.addEventListener("resize", layoutMapFlags);
/* line.mapFlags にある国の旗を表示し、mapFlagFocus の国を強調する。
   説明済みの旗は少し小さく薄く残る。mapFlags のない行では全部消す */
function renderMapFlags(line) {
  var layer = mapFlagLayer();
  var show = (line && line.mapFlags) || [];
  var focus = (line && line.mapFlagFocus) || [];
  layer.classList.toggle("instant", !!window.__FAST || coinReduceMotion);
  layer.hidden = !show.length;
  if (show.length) layoutMapFlags();
  layer.querySelectorAll(".tkMapFlag").forEach(function (f) {
    var id = f.getAttribute("data-flag");
    f.classList.toggle("shown", show.indexOf(id) >= 0);
    f.classList.toggle("focus", focus.indexOf(id) >= 0);
  });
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
  el.classList.remove("fx-shake", "fx-shake-sm", "fx-flash",
    "fx-whiteflash", "fx-advance", "fx-silence", "fx-blackout");
  el.querySelector(".tkBox").classList.remove("beat");
  el.classList.remove("mapBg");
  el.style.backgroundImage = talkBgCss(bg);
  el.querySelector(".tkHead b").textContent = title || "";
  talkState = { list: list, at: -1, timer: null, beatTimer: null,
    pauseTimer: null, climaxDone: false, cast: cast,
    shown: cast.slice(0, 2), bg: bg || "", head: title || "",
    onClose: (opts && opts.onClose) || null };
  renderMapFlags(null);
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
/* 決め台詞の「間」: pauseBefore は表示前に一拍（前の台詞を消して
   立ち絵を落とし、▼も隠す）、pauseAfter は表示後に▼を遅らせる。
   どちらもタップで即座に進める（操作不能時間は作らない） */
function talkBeatClear() {
  var t = talkState;
  if (!t) return;
  if (t.beatTimer) { clearTimeout(t.beatTimer); t.beatTimer = null; }
  if (t.pauseTimer) { clearTimeout(t.pauseTimer); t.pauseTimer = null; }
}
function talkAfterShown(line) {
  var t = talkState;
  if (!t) return;
  if (line.climax && !t.climaxDone) {   /* 全軍、進め！: 白飛び＋前進 */
    t.climaxDone = true;
    if (!window.__FAST && !coinReduceMotion) {
      var el = talkEl();
      el.classList.remove("fx-whiteflash");
      void el.offsetWidth;
      el.classList.add("fx-whiteflash", "fx-advance");
      se("marchDrum");
    }
  }
  if (line.pauseAfter && !window.__FAST) {
    var box = talkEl().querySelector(".tkBox");
    box.classList.add("beat");
    t.pauseTimer = setTimeout(function () {
      t.pauseTimer = null;
      box.classList.remove("beat");
    }, line.pauseAfter);
  }
}
function advanceTalk() {
  var t = talkState;
  if (!t) return;
  var el = talkEl(), p = el.querySelector(".tkBox p");
  if (t.timer) {                       /* 文字送り中のタップは全文表示 */
    clearInterval(t.timer); t.timer = null;
    p.textContent = talkLineText(t.list[t.at]);
    talkAfterShown(t.list[t.at]);
    return;
  }
  if (t.beatTimer) {                   /* 「間」の最中のタップは間を飛ばす */
    clearTimeout(t.beatTimer); t.beatTimer = null;
    beginTalkLine();
    return;
  }
  talkBeatClear();                     /* pauseAfter 中のタップは次へ進む */
  if (++t.at >= t.list.length) { closeTalk(); return; }
  var next = t.list[t.at];
  if (next.pauseBefore && !window.__FAST) {
    p.textContent = "";
    el.querySelector(".tkName").textContent = next.name || "";
    el.querySelector(".tkBox").classList.add("beat");
    el.querySelectorAll(".tkActor").forEach(function (a) {
      a.classList.remove("on");
    });
    if (next.blackout) el.classList.add("fx-blackout");  /* 先に暗転させる */
    t.beatTimer = setTimeout(function () {
      t.beatTimer = null;
      beginTalkLine();
    }, next.pauseBefore);
    return;
  }
  beginTalkLine();
}
function beginTalkLine() {
  var t = talkState;
  if (!t) return;
  var el = talkEl(), p = el.querySelector(".tkBox p");
  var line = t.list[t.at], n = 0;
  el.querySelector(".tkBox").classList.remove("beat");
  el.classList.toggle("fx-blackout", !!line.blackout);
  el.classList.toggle("fx-silence", !!line.silence);
  if (!line.climax) el.classList.remove("fx-advance");
  if (line.bgm !== undefined) bgmSetScene(line.bgm);  /* null=無音場面 */
  /* 同じ背景でも tint が変われば暗幕を差し替える（Scene 01 の地図の
     薄い暗幕、Scene 02→03 の同じ村背景への赤味など）。初回行も
     openTalk 側は tint なしで描くため、ここで必ず合わせる */
  if (line.bg && (line.bg !== t.bg || line.tint !== t.tint)) {
    t.bg = line.bg;
    t.tint = line.tint;
    el.style.backgroundImage = talkBgCss(line.bg, line.tint);
  }
  el.classList.toggle("mapBg", line.tint === "map");
  renderMapFlags(line);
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
  if ((line.shake || line.shakeSm || line.flash) &&
      !window.__FAST && !coinReduceMotion) {
    el.classList.remove("fx-shake", "fx-shake-sm", "fx-flash");
    void el.offsetWidth;
    if (line.shake) el.classList.add("fx-shake");
    if (line.shakeSm) el.classList.add("fx-shake-sm");
    if (line.flash) el.classList.add("fx-flash");
  }
  var text = talkLineText(line);
  p.textContent = "";
  /* 静寂の行は音を止める。line.se があれば通常の選択音の代わりに鳴らす */
  if (!line.silence) se(line.se || "select");
  if (window.__FAST || coinReduceMotion || line.instant) {
    p.textContent = text;
    talkAfterShown(line);
    return;
  }
  t.timer = setInterval(function () {
    p.textContent = text.slice(0, ++n);
    if (!line.silence && n % 4 === 0) se("type");
    if (n >= text.length) {
      clearInterval(t.timer); t.timer = null;
      talkAfterShown(line);
    }
  }, line.silence ? 75 : 32);   /* 静寂では文字送りもゆっくりに */
}
function talkLineText(line) {
  if (line.narr != null) return line.narr;
  if (line.chapter != null) return line.chapter;
  return line.text || "";
}
function closeTalk(silent) {
  var onClose = talkState && talkState.onClose;
  if (talkState && talkState.timer) clearInterval(talkState.timer);
  talkBeatClear();
  talkState = null;
  renderMapFlags(null);
  var el = talkEl();
  el.classList.remove("fx-shake", "fx-shake-sm", "fx-flash",
    "fx-whiteflash", "fx-advance", "fx-silence", "fx-blackout");
  el.querySelector(".tkBox").classList.remove("beat");
  el.hidden = true;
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
/* Scene 01 の行ごとの国旗（台詞は STORY_PAGES のまま、演出だけ追加）。
   説明された国から順に旗が立ち、説明中の国が強調される。両国の盟約の
   行ではマリティア／エストリア、最後の「剣と盾」では3国すべてを強調 */
var PROLOGUE_MAP_FLAGS = [
  { show: ["ferlara"], focus: ["ferlara"] },
  { show: ["ferlara", "maritia"], focus: ["maritia"] },
  { show: ["ferlara", "maritia", "estria"], focus: ["estria"] },
  { show: ["ferlara", "maritia", "estria"], focus: ["maritia", "estria"] },
  { show: ["ferlara", "maritia", "estria"], focus: ["maritia", "estria"] },
  { show: ["ferlara", "maritia", "estria"], focus: ["ferlara", "maritia", "estria"] }
];
/* プロローグの演出割り当て（"シーン-行" → 演出）。台詞は変えない。
   Scene 03: 敵襲でBGMを抜いて揺れ＋赤フラッシュ＋陣太鼓、退路で
   小さい揺れ2回目、「なぜだ……」は静寂（音も動きも止める）。
   Scene 04: 決断の台詞でBGM再開、決め台詞の前後に「間」、
   「全軍、進め！」は表示後に白飛び＋立ち絵前進。
   Scene 05: 章タイトルは暗転してから文字だけ出す */
var PROLOGUE_FX = {
  "2-0": { shake: true, flash: true, bgm: null, se: "cutin" },
  "2-2": { shakeSm: true, se: "turnEnemy" },
  "2-3": { silence: true },
  "3-3": { bgm: "title" },
  "3-5": { pauseBefore: 750, pauseAfter: 1000 },
  "3-6": { pauseBefore: 400, climax: true },
  "4-3": { blackout: true, instant: true, pauseBefore: 650, se: "cutin" }
};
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
      if (si === 0 && PROLOGUE_MAP_FLAGS[bi]) {
        line.mapFlags = PROLOGUE_MAP_FLAGS[bi].show;
        line.mapFlagFocus = PROLOGUE_MAP_FLAGS[bi].focus;
      }
      var fx = PROLOGUE_FX[si + "-" + bi];
      if (fx) Object.keys(fx).forEach(function (k) { line[k] = fx[k]; });
      if (b.who) {
        line.name = b.who;
        line.text = b.text.replace(/^「/, "").replace(/」$/, "");
      } else if (b.chapterTitle) {
        line.chapter = b.chapterTitle;
        /* 暗転の章タイトルは紋章も出さず文字だけ */
        line.emblems = line.blackout ? undefined : art.emblems;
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
  MAP_FLAGS.forEach(function (f) {
    var im = new Image(); im.src = f.src;
  });
}, 1200);
