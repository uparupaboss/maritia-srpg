/* 会話シーン。openTalk(lines, 背景画像, 見出し) で出撃前会話にもイベントにも使う。
   lines は「名前「セリフ」」の配列。タップで送り、「スキップ」で閉じる。 */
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
  el.querySelector(".tkCast").innerHTML = cast.slice(0, 2).map(function (n, i) {
    return "<div class='tkActor " + (i ? "right" : "left") + (ENEMY_SPEAKERS[n] ? " enemy" : "") +
      "' data-name='" + n + "'>" + faceImgHTML(FACE_BY_NAME[n], n) + "</div>";
  }).join("");
  talkState = { list: list, at: -1, timer: null };
  el.hidden = false;
  advanceTalk();
  return true;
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
