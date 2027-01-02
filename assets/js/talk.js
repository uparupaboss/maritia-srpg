/* 会話シーン。openTalk(lines, 背景画像, 見出し, opts) で出撃前会話にも
   プロローグにも使う。lines は「名前「セリフ」」の配列か、行オブジェクト
   {name, text} / {narr} / {chapter}（プロローグ用。bg・head・
   emblems・shake・mapFlags を行ごとに持てる）の配列。タップで送り、「スキップ」で
   閉じる。話者1人だけを腰から上のアップ（assets/bust/ の表情差分、透過）を
   中央に大きく出し、背景は暗いベールを強めにかける。話者が交代したら
   前の人がフェードアウト、次の人がフェード＋スライドイン。同じ話者の
   連続行では再登場演出なしで、表情だけ変わる場合はクロスフェードする。
   表情は行の expr（文字列行では「名前@serious「セリフ」」）で指定し、
   指定なしは normal。敵将ヴォルネイ／ジャルクは赤い縁光つき。
   表情差分のない話者は顔グラ表示にフォールバック。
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
  /* tint "map" は世界地図用: 国名が読めるよう暗幕は薄くする。
     地図は contain のまま（旗レイヤーはその矩形に重なる）で、
     上下の余白は同じ地図を cover で敷いた上に暗いレザー調の
     ビネット帯を重ねて締める（サイズ指定は styles.css の .mapBg） */
  /* 腰上アップの話者を浮かせるため、地図以外は通常より暗いベールをかける */
  if (tint === "map") {
    return "linear-gradient(180deg,rgba(24,15,5,.92),rgba(24,15,5,.70) 9%," +
      "rgba(24,15,5,.16) 20%,rgba(24,15,5,0) 30%,rgba(24,15,5,0) 68%," +
      "rgba(10,14,28,.35) 84%,rgba(8,11,22,.94))" +
      ",radial-gradient(ellipse at center,rgba(0,0,0,0) 52%,rgba(24,15,5,.42))" +
      ",linear-gradient(rgba(24,18,8,.05),rgba(24,18,8,.08) 60%,rgba(11,24,48,.28))" +
      ",url('" + bg + "'),url('" + bg + "')";
  }
  var grad = tint === "red" ?
    "linear-gradient(rgba(34,6,8,.60),rgba(16,3,6,.94))" :
    "linear-gradient(rgba(4,10,22,.55),rgba(4,10,22,.92))";
  return grad + ",url('" + bg + "')";
}
/* 世界地図（Scene 01）の国旗演出。説明されている国の国旗を、地図上の
   その国の位置（国名表示の少し上）にふわりと立てる。x/y は地図画像
   （world-map.webp 1179x1572）に対する中心位置％。旗レイヤーは
   background contain の表示矩形に JS でぴったり重ねるので、画面サイズが
   変わっても地図との相対位置は保たれる。マリティア＝flag-ally、
   エストリア＝flag-enemy が各国の正式国旗。アルシオン法国は Scene 01
   のナレーションに登場しないため旗は出さない */
/* 旗の大きさは地図幅の22%（styles.css の .tkMapFlag）。エストリアは
   地図の「HOLY KINGDOM OF FELLERN」（右端x約66%・下端y約36.5%）と
   「KINGDOM OF ESTORIA」（上端y約52%）の間に収まるよう右下へ寄せ、
   ポールの先端も地名に被らない位置にしてある */
var MAP_FLAGS = [
  { id: "ferlara", name: "聖フェルラーン", src: "assets/flag-ferlara.webp", x: 40, y: 18.5 },
  { id: "maritia", name: "マリティア", src: "assets/flag-ally.webp", x: 22, y: 49.5 },
  { id: "estria", name: "エストリア", src: "assets/flag-enemy.webp", x: 75, y: 44.5 }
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
/* contain 背景の表示矩形を再現して重ねる。背景の background-origin は
   既定のパディングボックス＝枠なしの全域（clientWidth/Height）で、
   padding（セーフエリア・下部バー分の --reserve）は含まれる。
   以前は padding を引いたコンテンツボックスで計算していたため、
   padding の大きいスマホではレイヤーが地図より小さく上へずれ、
   3旗とも地図上の位置より上に表示されていた */
function layoutMapFlags() {
  var el = document.getElementById("talkOverlay");
  if (!el || el.hidden) return;
  var layer = el.querySelector(".tkMapFlags");
  if (!layer || layer.hidden) return;
  var pw = el.clientWidth, ph = el.clientHeight;
  var w = Math.min(pw, ph * MAP_FLAG_ASPECT), h = w / MAP_FLAG_ASPECT;
  layer.style.left = ((pw - w) / 2) + "px";
  layer.style.top = ((ph - h) / 2) + "px";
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
    var m = line.match(/^([^「@]+)(?:@(\w+))?「(.*)」$/);
    return m ? { name: m[1], expr: m[2], text: m[3] } : { name: "", text: line };
  });
  if (!list.length) return false;
  /* この会話で使う表情差分を先読みし、交代時の表示遅れをなくす */
  list.forEach(function (l) {
    var src = l.name && bustForName(l.name, l.expr || "normal");
    if (src) { var im = new Image(); im.src = src; }
  });
  var el = talkEl();
  el.classList.remove("fx-shake", "fx-shake-sm", "fx-flash",
    "fx-whiteflash", "fx-advance", "fx-silence", "fx-blackout");
  el.querySelector(".tkBox").classList.remove("beat");
  el.classList.remove("mapBg");
  el.style.backgroundImage = talkBgCss(bg);
  el.querySelector(".tkHead b").textContent = title || "";
  el.querySelector(".tkCast").innerHTML = "";
  talkState = { list: list, at: -1, timer: null, beatTimer: null,
    pauseTimer: null, climaxDone: false,
    actorEl: null, actorName: null, actorExpr: null, emblemKey: null,
    bg: bg || "", head: title || "",
    onClose: (opts && opts.onClose) || null };
  renderMapFlags(null);
  el.hidden = false;
  advanceTalk();
  return true;
}
/* 話者1人だけを腰上アップで中央に出す。交代時は前の人をフェードアウト
   させながら次の人をフェード＋スライドイン。同じ話者の連続行では
   再登場演出なしで、表情だけ変わればクロスフェード。
   ナレーション／章タイトル行は立ち絵なしで紋章（あれば）だけ中央に出す */
function talkActorHTML(name, expr) {
  var bust = bustForName(name, expr);
  return "<div class='tkActor " + (bust ? "bust" : "face") +
    (ENEMY_SPEAKERS[name] ? " enemy" : "") + "' data-name='" + name + "'" +
    (bust ? " style='" + bustFrameStyle(name) + "'" : "") + ">" +
    (bust ? "<img src='" + bust + "' alt='" + name + "'>"
          : faceImgHTML(FACE_BY_NAME[name], name)) + "</div>";
}
function fadeOutActor(el, instant) {
  if (instant || !el.parentNode) { el.remove(); return; }
  el.classList.remove("in", "dim");
  el.classList.add("out");
  setTimeout(function () { el.remove(); }, 440);
}
function crossfadeExpr(actorEl, name, expr, instant) {
  var bust = bustForName(name, expr);
  if (!bust) return;
  var cur = actorEl.querySelector("img");
  if (!cur) return;
  if (instant) { cur.src = bust; return; }
  var seq = (parseInt(actorEl.dataset.exprSeq || "0", 10) + 1) + "";
  actorEl.dataset.exprSeq = seq;
  var next = document.createElement("img");
  next.src = bust; next.alt = name; next.className = "tkExprNext";
  actorEl.appendChild(next);
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { next.classList.add("in"); });
  });
  setTimeout(function () {
    if (actorEl.dataset.exprSeq !== seq) return;  /* さらに表情が変わった */
    actorEl.querySelectorAll("img").forEach(function (im) {
      if (im !== next) im.remove();
    });
    next.classList.remove("tkExprNext", "in");
  }, 400);
}
function renderTalkActor(line) {
  var t = talkState, castEl = talkEl().querySelector(".tkCast");
  var instant = !!window.__FAST || coinReduceMotion;
  if (!line.name || !FACE_BY_NAME[line.name]) {
    if (t.actorEl) {
      fadeOutActor(t.actorEl, instant);
      t.actorEl = null; t.actorName = null; t.actorExpr = null;
    }
    var key = (line.emblems || []).join(",");
    if (t.emblemKey !== key) {
      t.emblemKey = key;
      castEl.querySelectorAll(".tkEmblem").forEach(function (e) { e.remove(); });
      castEl.insertAdjacentHTML("beforeend", (line.emblems || []).map(function (src) {
        return "<img class='tkEmblem' src='" + src + "' alt=''>";
      }).join(""));
    }
    return;
  }
  if (t.emblemKey) {
    t.emblemKey = null;
    castEl.querySelectorAll(".tkEmblem").forEach(function (e) { e.remove(); });
  }
  var expr = line.expr || "normal";
  if (t.actorEl && t.actorName === line.name) {
    t.actorEl.classList.remove("dim");
    if (t.actorExpr !== expr) {
      crossfadeExpr(t.actorEl, line.name, expr, instant);
      t.actorExpr = expr;
    }
    return;
  }
  if (t.actorEl) fadeOutActor(t.actorEl, instant);
  castEl.insertAdjacentHTML("beforeend", talkActorHTML(line.name, expr));
  var el = castEl.lastElementChild;
  t.actorEl = el; t.actorName = line.name; t.actorExpr = expr;
  if (instant) el.classList.add("in");
  else requestAnimationFrame(function () {
    requestAnimationFrame(function () { el.classList.add("in"); });
  });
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
    if (t.actorEl) t.actorEl.classList.add("dim");  /* 立ち絵を落として「間」 */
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
  renderTalkActor(line);
  el.querySelector(".tkName").textContent = line.name || "";
  el.querySelector(".tkBox").classList.toggle("narr", line.narr != null);
  el.querySelector(".tkBox").classList.toggle("chapter", line.chapter != null);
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
  /* 静寂・沈黙の行は音を止める。line.se があれば通常の選択音の代わりに鳴らす */
  if (!line.silence && !line.quiet) se(line.se || "select");
  if (window.__FAST || coinReduceMotion || line.instant) {
    p.textContent = text;
    talkAfterShown(line);
    return;
  }
  t.timer = setInterval(function () {
    p.textContent = text.slice(0, ++n);
    if (!line.silence && !line.quiet && n % 4 === 0) se("type");
    if (n >= text.length) {
      clearInterval(t.timer); t.timer = null;
      talkAfterShown(line);
    }
  }, line.quiet ? 320 : line.silence ? 75 : 32);  /* 沈黙・静寂では文字送りもゆっくりに */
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
  var key = (node.chapter || 1) + "-" + node.id;
  if (window.__FAST || !node.story || talkSeen[key]) return;
  talkSeen[key] = true;
  /* 第三章は分岐込みの戦前会話を組み立てる */
  var lines = node.chapter === 3 && typeof ch3PreTalk === "function" ?
    ch3PreTalk(node) : node.story.split("<br>");
  openTalk(lines, node.fieldBg, node.name + "　出撃前");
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
  /* Scene 02: 会話の最初は主人公アレンの真剣な表情＋沈黙（quiet は
     減光なしで音だけ止め、「……」をゆっくり出して一拍置く） */
  "1-2": { quiet: true, pauseAfter: 900 },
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
    page.blocks.forEach(function (b, bi) {
      var line = { bg: art.bg, tint: art.tint,
        head: page.no + "　" + page.title };
      if (bi === 0 && art.shake) line.shake = true;
      if (si === 0 && PROLOGUE_MAP_FLAGS[bi]) {
        line.mapFlags = PROLOGUE_MAP_FLAGS[bi].show;
        line.mapFlagFocus = PROLOGUE_MAP_FLAGS[bi].focus;
      }
      var fx = PROLOGUE_FX[si + "-" + bi];
      if (fx) Object.keys(fx).forEach(function (k) { line[k] = fx[k]; });
      if (b.who) {
        line.name = b.who;
        line.expr = b.expr;            /* 表情差分（指定なしは normal） */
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
/* 腰上アップ（通常表情）を後回しで先読みし、会話を開いたときの
   表示遅れをなくす。他の表情は openTalk が会話ごとに先読みする */
setTimeout(function () {
  Object.keys(BUST_BY_NAME).forEach(function (n) {
    var im = new Image(); im.src = bustForName(n, "normal");
  });
  MAP_FLAGS.forEach(function (f) {
    var im = new Image(); im.src = f.src;
  });
}, 1200);
