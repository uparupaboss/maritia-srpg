/* 会話シーン。openTalk(lines, 背景画像, 見出し) で出撃前会話にもイベントにも使う。
   lines は「名前「セリフ」」の配列。タップで送り、「スキップ」で閉じる。
   登場キャラは通常時の全身立ち絵（透過）を大きく出し、話者だけ明るく拡大、
   他方は暗く縮小する。敵将ヴォルネイ／ジャルクも全身立ち絵（赤い縁光つき）。
   立ち絵のない話者（兵士など）は顔グラ表示。 */
var talkSeen = {}, talkState = null;
function talkEl() {
  var el = document.getElementById("talkOverlay");
  if (el) return el;
  el = document.createElement("div");
  el.id = "talkOverlay"; el.hidden = true;
  el.innerHTML = "<div class='tkHead'><b></b><button type='button'>スキップ ≫</button></div>" +
    "<div class='tkCast'></div>" +
    "<div class='tkBox'><span class='tkName'></span><p></p><i>▼</i></div>";
  document.body.appendChild(el);
  el.addEventListener("click", function (ev) {
    if (ev.target.tagName === "BUTTON") closeTalk(); else advanceTalk();
  });
  return el;
}
function openTalk(lines, bg, title) {
  var list = lines.map(function (line) {
    var m = line.match(/^([^「]+)「(.*)」$/);
    return m ? { name: m[1], text: m[2] } : { name: "", text: line };
  });
  if (!list.length) return false;
  var cast = [];
  list.forEach(function (l) {
    if (l.name && FACE_BY_NAME[l.name] && cast.indexOf(l.name) < 0) cast.push(l.name);
  });
  var el = talkEl();
  el.style.backgroundImage = bg ?
    "linear-gradient(rgba(6,14,28,.35),rgba(6,14,28,.85)),url('" + bg + "')" : "";
  el.querySelector(".tkHead b").textContent = title || "";
  talkState = { list: list, at: -1, timer: null, cast: cast, shown: cast.slice(0, 2) };
  renderTalkCast();
  el.hidden = false;
  advanceTalk();
  return true;
}
/* 表示は最大2人。3人以上の会話（最終戦など）は話者に合わせて入れ替える */
function renderTalkCast() {
  var t = talkState, castEl = talkEl().querySelector(".tkCast");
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
  var p = talkEl().querySelector(".tkBox p");
  if (t.timer) {                       /* 文字送り中のタップは全文表示 */
    clearInterval(t.timer); t.timer = null;
    p.textContent = t.list[t.at].text;
    return;
  }
  if (++t.at >= t.list.length) { closeTalk(); return; }
  var line = t.list[t.at], n = 0;
  if (line.name && t.cast.indexOf(line.name) >= 0 &&
      t.shown.indexOf(line.name) < 0) {
    var prev = t.at > 0 ? t.list[t.at - 1].name : "";
    var slot = t.shown.indexOf(prev);
    if (slot < 0 || t.shown.length < 2) slot = t.shown.length - 1;
    t.shown[slot] = line.name;
    renderTalkCast();
  }
  talkEl().querySelector(".tkName").textContent = line.name;
  talkEl().querySelectorAll(".tkActor").forEach(function (a) {
    a.classList.toggle("on", a.getAttribute("data-name") === line.name);
  });
  p.textContent = "";
  se("select");
  t.timer = setInterval(function () {
    p.textContent = line.text.slice(0, ++n);
    if (n % 4 === 0) se("type");
    if (n >= line.text.length) { clearInterval(t.timer); t.timer = null; }
  }, 32);
}
function closeTalk() {
  if (talkState && talkState.timer) clearInterval(talkState.timer);
  talkState = null;
  talkEl().hidden = true;
}
/* 出撃前会話：同じ戦場への再挑戦では繰り返さない */
function openSortieTalk(node) {
  if (window.__FAST || !node.story || talkSeen[node.id]) return;
  talkSeen[node.id] = true;
  openTalk(node.story.split("<br>"), node.fieldBg, node.name + "　出撃前");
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
