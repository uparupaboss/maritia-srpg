/* ============================================================
   audio.js — 音声再生: SE合成エンジン＋BGM（<audio>クロスフェード／ジングルダッキング）
   読み込み順は index.html の <script> 順（audio → state →
   render → logic → ui → debug → main）。全ファイルで
   グローバルを共有する classic script。
   ============================================================ */
"use strict";
/* ============================================================
   効果音エンジン（Web Audio API合成・外部ファイルなし）
   AudioContext → DynamicsCompressor → master gain → destination。
   コンプレッサーで音圧を底上げしつつ割れを防ぐので、iPhoneの
   スピーカーでも弱い音から存在感のある音になる。
   SE.play(name) で鳴らし、SE.unlock() で初回解禁（iOS対策）、
   SE.setEnabled(bool) が音オン/オフ。ゲーム側は下の se() 経由で
   呼び、seLog に実際に鳴らした名前を記録する（検証用・直近100件）。
   ============================================================ */
var SE = (function () {
  var ctx = null, master = null, dest = null, noiseBuf = null;
  var enabled = true;
  function ensure() {
    if (!enabled) return null;
    if (!ctx) {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      var comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.12;
      master = ctx.createGain();
      master.gain.value = 0.85;
      comp.connect(master);
      master.connect(ctx.destination);
      dest = comp;
      /* 共通ノイズバッファ（1.2秒） */
      var len = Math.floor(ctx.sampleRate * 1.2);
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === "suspended") {
      var p = ctx.resume();
      if (p && p.catch) p.catch(function () {});
    }
    return ctx;
  }
  function tone(freq, endFreq, dur, type, vol, delay) {
    var c = ensure(); if (!c) return;
    var t = c.currentTime + (delay || 0);
    var osc = c.createOscillator(), g = c.createGain();
    osc.type = type || "triangle";
    osc.frequency.setValueAtTime(freq, t);
    if (endFreq && endFreq !== freq)
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol == null ? 0.25 : vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(dest);
    osc.start(t); osc.stop(t + dur + 0.02);
  }
  function noise(dur, filterFreq, endFreq, type, vol, delay, q) {
    var c = ensure(); if (!c) return;
    var t = c.currentTime + (delay || 0);
    var src = c.createBufferSource();
    src.buffer = noiseBuf;
    var f = c.createBiquadFilter();
    f.type = type || "bandpass";
    f.frequency.setValueAtTime(filterFreq, t);
    if (endFreq && endFreq !== filterFreq)
      f.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t + dur);
    f.Q.value = q == null ? 2.0 : q;
    var g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol == null ? 0.25 : vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(t); src.stop(t + dur + 0.02);
  }
  function arp(freqs, dur, type, vol, step, lastDur) {
    freqs.forEach(function (fr, i) {
      tone(fr, fr, (lastDur && i === freqs.length - 1) ? lastDur : dur,
           type, vol, i * step);
    });
  }
  /* 折れ線エンベロープのゲイン（pts = [[開始からの秒, 音量], …]） */
  function envGain(c, t, pts) {
    var g = c.createGain();
    g.gain.setValueAtTime(pts[0][1], t + pts[0][0]);
    for (var i = 1; i < pts.length; i++)
      g.gain.linearRampToValueAtTime(pts[i][1], t + pts[i][0]);
    return g;
  }
  /* 金属の倍音1本（pts = [[秒, 音量比], …]、volで全体を縮尺） */
  function partial(c, t, freq, vol, pts) {
    var osc = c.createOscillator();
    osc.type = "sine";
    osc.frequency.value = freq;
    var g = envGain(c, t, pts.map(function (p) {
      return [p[0], Math.max(0.0001, p[1] * vol)];
    }));
    osc.connect(g); g.connect(dest);
    osc.start(t); osc.stop(t + pts[pts.length - 1][0] + 0.02);
  }
  var sfx = {
    /* UI */
    select: function () { tone(560, 740, 0.055, "triangle", 0.22); },
    confirm: function () {
      tone(523, 523, 0.07, "triangle", 0.24);
      tone(784, 784, 0.14, "triangle", 0.28, 0.055);
    },
    cancel: function () { tone(380, 260, 0.08, "triangle", 0.2); },
    error: function () {
      tone(190, 140, 0.11, "sawtooth", 0.16);
      tone(150, 110, 0.13, "sawtooth", 0.16, 0.09);
    },
    info: function () { tone(660, 880, 0.05, "sine", 0.16); },
    save: function () { arp([523, 659, 784, 1047], 0.11, "triangle", 0.18, 0.045); },
    load: function () { arp([784, 659, 523], 0.11, "triangle", 0.18, 0.045); },
    /* 移動・行動 */
    step: function () {
      noise(0.06, 420, 180, "lowpass", 0.22, 0, 1.2);
      tone(110, 55, 0.06, "sine", 0.18);
    },
    wait: function () { tone(240, 180, 0.08, "sine", 0.2); },
    reinforce: function () { arp([392, 494, 587, 784], 0.18, "triangle", 0.2, 0.055); },
    /* 兵科ごとの移動音 */
    gallop: function () {   /* 騎馬：蹄の3連 */
      [0, 0.09, 0.15, 0.3, 0.39, 0.45].forEach(function (d) {
        noise(0.045, 700, 260, "bandpass", 0.2, d, 3.0);
        tone(130, 70, 0.04, "sine", 0.14, d);
      });
    },
    march: function () {    /* 歩兵：そろった足音 */
      [0, 0.15, 0.3].forEach(function (d) {
        noise(0.07, 500, 200, "lowpass", 0.18, d, 1.2);
      });
    },
    heavy: function () {    /* 重装・巨人：地響き＋金具 */
      [0, 0.22].forEach(function (d) {
        tone(75, 38, 0.16, "sine", 0.32, d);
        noise(0.05, 3000, 1800, "bandpass", 0.08, d + 0.03, 5.0);
      });
    },
    hoof: function () { noise(0.04, 800, 300, "bandpass", 0.16, 0, 3.0); },
    foot: function () { noise(0.05, 450, 200, "lowpass", 0.15, 0, 1.2); },
    stomp: function () { tone(80, 40, 0.1, "sine", 0.24); },
    /* 部隊の選択（兵科の持ち物の音） */
    pickBlade: function () { noise(0.07, 4200, 6000, "bandpass", 0.12, 0.04, 8.0); },
    pickBow: function () { tone(300, 420, 0.07, "triangle", 0.12, 0.04); },
    pickMagic: function () { arp([1319, 1760], 0.12, "sine", 0.09, 0.05); },
    /* 陣形・戦況 */
    zoc: function () {      /* 敵の封鎖に接した：盾がぶつかる */
      tone(880, 620, 0.09, "square", 0.08, 0.05);
      noise(0.1, 2500, 1200, "bandpass", 0.2, 0.05, 6.0);
    },
    supplyLow: function () { arp([220, 220, 220], 0.09, "square", 0.08, 0.16); },
    legitUp: function () { arp([988, 1319], 0.16, "sine", 0.14, 0.08); },
    legitDown: function () { arp([330, 247], 0.18, "sine", 0.16, 0.1); },
    roadOpen: function () { /* 新しい道が開く: 風の抜け＋短い上昇音。
                                結果BGMとぶつからない控えめな音量 */
      noise(0.45, 500, 2400, "bandpass", 0.1, 0, 1.6);
      arp([523, 659, 784], 0.16, "triangle", 0.13, 0.09);
      tone(1047, 1047, 0.34, "sine", 0.12, 0.27);
    },
    type: function () { tone(1200, 1100, 0.018, "square", 0.025); },
    marchDrum: function () {
      [0, 0.18, 0.36, 0.45, 0.54].forEach(function (d) {
        tone(105, 55, 0.12, "triangle", 0.3, d);
      });
    },
    /* 進軍ボタン専用（約0.48秒）: 剣のチャキッ。
       ユーザー指定WAV（sword-chaki-user.wav）の解析再現——
       チャ（0〜0.09秒、921/1830/3100Hzの金属音＋擦れ）→
       キッ（0.10秒から2479/3720Hzが鳴って減衰）。
       連打の多重再生は play 側で止める */
    shingun: function () {
      var c = ensure(); if (!c) return;
      var t = c.currentTime;
      noise(0.06, 2600, 1100, "bandpass", 0.3, 0, 1.4);
      partial(c, t, 921, 0.34,
        [[0, 0], [0.004, 1], [0.03, 0.45], [0.06, 0.16], [0.1, 0]]);
      partial(c, t, 1830, 0.17,
        [[0, 0], [0.004, 1], [0.025, 0.4], [0.05, 0.12], [0.09, 0]]);
      partial(c, t, 3100, 0.09,
        [[0, 0], [0.004, 1], [0.02, 0.35], [0.05, 0.08], [0.08, 0]]);
      noise(0.03, 5000, 8000, "highpass", 0.18, 0.1, 0.8);
      partial(c, t + 0.1, 2479, 0.32,
        [[0, 0], [0.003, 1], [0.05, 0.62], [0.12, 0.3], [0.22, 0.12],
         [0.38, 0]]);
      partial(c, t + 0.1, 3720, 0.17,
        [[0, 0], [0.003, 1], [0.05, 0.62], [0.12, 0.3], [0.22, 0.12],
         [0.38, 0]]);
      partial(c, t + 0.1, 1179, 0.13,
        [[0, 0], [0.003, 1], [0.03, 0.35], [0.07, 0]]);
    },
    rest: function () { arp([392, 523, 659], 0.4, "sine", 0.14, 0.14); },

    /* 戦闘 */
    attack: function () {   /* 近接：風切り＋鉄の衝突＋重低音 */
      noise(0.09, 2400, 700, "bandpass", 0.28, 0, 2.5);
      tone(150, 48, 0.14, "triangle", 0.42, 0.03);
      noise(0.14, 1800, 420, "highpass", 0.25, 0.03, 1.0);
    },
    bow: function () {      /* 弓：弦＋風切り */
      tone(420, 190, 0.08, "triangle", 0.24);
      noise(0.12, 3200, 1100, "bandpass", 0.22, 0.02, 3.0);
    },
    magic: function () {    /* 術：閃き＋魔力炸裂 */
      [660, 880, 1320].forEach(function (fr, i) {
        tone(fr, fr * 1.12, 0.16, "sine", 0.16, i * 0.035);
      });
      noise(0.28, 1200, 280, "bandpass", 0.28, 0.08, 1.8);
      tone(180, 60, 0.22, "sawtooth", 0.18, 0.08);
    },
    hit: function () {      /* 通常被弾 */
      tone(130, 45, 0.15, "triangle", 0.38);
      noise(0.1, 900, 250, "lowpass", 0.3, 0, 1.2);
    },
    crit: function () {     /* 会心・有利相性 */
      tone(160, 42, 0.24, "sawtooth", 0.36);
      noise(0.2, 2600, 500, "bandpass", 0.35, 0, 1.5);
      tone(1046, 1318, 0.16, "triangle", 0.22, 0.04);
    },
    defeat: function () {   /* 部隊撃破 */
      tone(140, 34, 0.36, "sawtooth", 0.34);
      noise(0.32, 800, 140, "lowpass", 0.34, 0, 1.0);
      tone(98, 49, 0.42, "triangle", 0.28, 0.08);
    },
    /* 演出・進行 */
    turnAlly: function () {
      tone(110, 82, 0.14, "triangle", 0.28);
      tone(392, 392, 0.16, "triangle", 0.2, 0.06);
      tone(523, 523, 0.24, "triangle", 0.24, 0.14);
    },
    turnEnemy: function () {
      tone(98, 70, 0.18, "sawtooth", 0.2);
      tone(233, 220, 0.28, "sawtooth", 0.16, 0.08);
    },
    cutin: function () {    /* カットイン出現（帯＋陣太鼓） */
      noise(0.22, 400, 2200, "bandpass", 0.26, 0, 2.0);
      tone(110, 45, 0.32, "triangle", 0.42, 0.04);
    },
    capture: function () {
      arp([392, 523, 659, 784], 0.24, "triangle", 0.26, 0.09);
      tone(1047, 1047, 0.45, "triangle", 0.28, 0.38);
    },
    loseBase: function () {
      [311, 277, 233, 196].forEach(function (fr, i) {
        tone(fr, fr * 0.98, 0.28, "sawtooth", 0.2, i * 0.1);
      });
    },
    levelUp: function () { arp([523, 659, 784, 1047, 1319], 0.18, "triangle", 0.24, 0.07); },
    classChange: function () {
      arp([262, 330, 392, 523, 659, 784], 0.32, "triangle", 0.22, 0.065);
      tone(1047, 1047, 0.55, "sine", 0.26, 0.42);
    },
    skillGet: function () { arp([880, 1175, 1568], 0.22, "sine", 0.22, 0.06); },
    recruit: function () { arp([392, 523, 659, 523, 784, 1047], 0.26, "triangle", 0.24, 0.085); },
    victory: function () {
      [392, 392, 392, 523, 659, 784].forEach(function (fr, i) {
        tone(fr, fr, i === 5 ? 0.6 : 0.16, "triangle", 0.28,
             [0, 0.12, 0.24, 0.38, 0.52, 0.68][i]);
      });
    },
    defeatEnd: function () {
      [294, 277, 262, 220].forEach(function (fr, i) {
        tone(fr, fr * 0.96, 0.42, "sawtooth", 0.2, i * 0.2);
      });
    }
  };
  var lastShingunAt = -Infinity;   /* 進軍SEの再トリガー防止（0.5秒） */
  return {
    play: function (name) {
      if (!enabled || !sfx[name]) return false;
      if (name === "shingun") {
        var now = Date.now();
        if (now - lastShingunAt < 500) return false;
        lastShingunAt = now;
      }
      try { sfx[name](); } catch (e) { return false; }
      return true;
    },
    setEnabled: function (v) { enabled = !!v; },
    isEnabled: function () { return enabled; },
    unlock: function () { try { ensure(); } catch (e) {} },
    names: function () { return Object.keys(sfx); }
  };
})();
/* ゲーム側の呼び口。se("hit", {kind:兵種, advantage:相性有利, ko:撃破}) は
   兵科別の攻撃音＋crit／defeat の重ね鳴らしに展開する。旧名（place等）は
   互換のため新しい音へ読み替える。音オフでは記録も再生もしない。 */
var seOn = true, seLog = [];
var SE_ALIAS = { place: "step", warn: "error", hurt: "hit", spawn: "reinforce",
                 merge: "confirm", turn: "turnAlly", win: "victory",
                 lose: "defeatEnd", heal: "confirm" };
function sePlayOne(name, opts) {
  if (SE.names().indexOf(name) < 0) return false;
  if (!SE.play(name)) return false;   /* 再生中ガード等で鳴らなければ記録しない */
  seLog.push({ kind: name, opts: opts || {} });
  if (seLog.length > 100) seLog.shift();
  return true;
}
function se(kind, opts) {
  if (!seOn || !SE.isEnabled()) return false;
  var o = opts || {};
  if (kind === "hit" && (o.kind || o.advantage || o.ko)) {
    sePlayOne(o.kind === "弓" ? "bow" : o.kind === "術" ? "magic" : "attack", o);
    if (o.advantage) sePlayOne("crit", o);
    if (o.ko) sePlayOne("defeat", o);
    return true;
  }
  return sePlayOne(SE_ALIAS[kind] || kind, o);
}
/* 兵科から移動音・足音・選択音の名前を引く */
function moveSeName(u, tick) {
  if (u.kind === "騎") return tick ? "hoof" : "gallop";
  if (u.kind === "重" || u.kind === "巨") return tick ? "stomp" : "heavy";
  return tick ? "foot" : "march";
}
function pickSeName(u) {
  return u.kind === "弓" ? "pickBow" : u.kind === "術" ? "pickMagic" : "pickBlade";
}
/* ============================================================
   BGMエンジン（<audio>要素ベース・実データ再生）
   全曲をAudio要素で管理し、場面切替は約0.6秒クロスフェード、
   ジングルはBGMをダッキング（0.25倍）して単発再生する。
   音量 = baseVol × masterVol(0.7) × duckFactor × fade。
   曲目: 新曲「March Upon the Iron Gate」のカット6種
   （title 0-16秒／strategy 16-48秒／boss 48-80秒／enemy
   80-112秒／defeat 112-128秒はMP3ループ、ending 144-178
   秒はMP3単発）、前作「Beyond the Sacred Gate」のカット
   （field 16-48秒はMP3ループ）、新曲「Banners
   at the Gate」のカット4種（recruitジングル 0-8秒／
   levelUpジングル 8-16秒はMP3単発、prep 16-48秒と
   victory 8-32秒はMP3ループ。ジングルとprepは末尾1秒
   フェード済み）。戦闘勝利時はlevelUpジングルと同じ
   入りから長く続く8-32秒カットを victory として
   ループ再生し、結果画面〜戦後表示の間鳴らし続けて、
   ボタン操作の区切りで戦略／編成曲へ順次フェードする
   （下の結果BGM保持。章クリアの ending は上書きしない）。
   MP3はbaseVol 0.5で従来の0.35相当（実測ラウドネスが
   旧曲とほぼ同水準）。titleはイントロで約4.5LU静かな
   ため0.65に持ち上げ、Bannersのジングルは平均音量の差
   （recruit -15.5dB／levelUp -17.1dB）を均して
   recruit 0.55／levelUp 0.65、prepは他場面と同等の0.5。
   ジングルは8秒あるため、ダッキングは末尾フェードに
   合わせて7.6秒で戻し始め約8秒で復帰する。
   preloadはtitleとジングルだけauto、他は通信量を抑えて
   metadata（再生時に読み込む）。SEとは別にオン/オフでき、
   設定はlocalStorageに保存する。初回タップで解禁し（iOS
   対策）、画面を離れたら止めて戻ったら再開する。デバッグ
   単体再生は override で場面追随を一時的に上書きする。
   ============================================================ */
var AUDIO_SETTINGS_KEY = "hex-island-srpg-audio-v1";
var bgmOn = true;
try {
  var _audioSettings = JSON.parse(
    window.localStorage.getItem(AUDIO_SETTINGS_KEY) || "null");
  if (_audioSettings) {
    if (typeof _audioSettings.se === "boolean") seOn = _audioSettings.se;
    if (typeof _audioSettings.bgm === "boolean") bgmOn = _audioSettings.bgm;
  }
} catch (e) { /* 読めない環境では初期値オン */ }
SE.setEnabled(seOn);
function saveAudioSettings() {
  try {
    window.localStorage.setItem(AUDIO_SETTINGS_KEY,
      JSON.stringify({ se: seOn, bgm: bgmOn }));
  } catch (e) { /* 保存できない環境ではその場限り */ }
}
var enemyTurnActive = false;   /* 敵軍ターン中（BGM場面判定用） */
var BGM = (function () {
  var tracks = {};
  var jingles = {};
  var currentName = null;
  var currentEl = null;
  var masterVol = 0.7;
  var duckFactor = 1.0;
  var enabled = bgmOn;
  var fadeTimer = null;
  var duckTimer = null;
  var duckRaf = null;
  var scene = null;        /* ゲーム側が指定する場面 */
  var override = null;     /* デバッグ固定（曲名 or "none"） */
  var unlocked = false;    /* 初回タップ解禁済みか */
  var suspended = false;   /* 画面離脱で止めているか */
  var currentEnded = false; /* 単発曲（ending）再生終了 */
  var pendingName = null;  /* 順次フェードで開始待ちの曲 */
  var pendingTimer = null;
  var transitionGen = 0;   /* 古い開始待ちを無効化する世代 */

  function desired() {
    return override ? (override === "none" ? null : override) : scene;
  }
  function applyVol(el) {
    if (!el) return;
    var base = el._baseVol == null ? 1.0 : el._baseVol;
    var fade = el._fade == null ? 1.0 : el._fade;
    /* ジングル自体はダッキング対象外（BGMだけ下げる） */
    var duck = el._isJingle ? 1.0 : duckFactor;
    el.volume = Math.max(0, Math.min(1, base * masterVol * duck * fade));
  }
  function refreshAllVolumes() {
    Object.keys(tracks).forEach(function (k) { applyVol(tracks[k]); });
    Object.keys(jingles).forEach(function (k) { applyVol(jingles[k]); });
  }
  function makeAudio(src, opts) {
    opts = opts || {};
    var el = new Audio(src);
    el.loop = opts.loop !== false;
    el.preload = opts.preload || "metadata";
    el.playsInline = true;
    el._baseVol = opts.vol == null ? 1.0 : opts.vol;
    el._isJingle = !!opts.jingle;
    el._duckRatio = opts.duckRatio == null ? 0.25 : opts.duckRatio;
    el._duckHoldMs = opts.holdMs == null ? 1200 : opts.holdMs;
    el._fade = el.loop ? 0 : 1;
    el._fadeRaf = null;
    applyVol(el);
    return el;
  }
  function register(map, name, src, opts) {
    if (map[name]) {
      map[name].pause();
      map[name].removeAttribute("src");
    }
    var el = makeAudio(src, opts);
    if (map === tracks) {
      el.addEventListener("ended", function () {
        if (el === currentEl) currentEnded = true;
      });
    }
    map[name] = el;
  }
  /* 要素ごとにフェードを進める（クロスフェードで両曲同時に動かす） */
  function fade(el, to, ms, onDone) {
    if (!el) return;
    if (el._fadeRaf) cancelAnimationFrame(el._fadeRaf);
    var start = el._fade == null ? 0 : el._fade;
    var t0 = performance.now();
    var step = function (now) {
      var p = Math.min(1, (now - t0) / Math.max(1, ms));
      el._fade = start + (to - start) * p;
      applyVol(el);
      if (p < 1) {
        el._fadeRaf = requestAnimationFrame(step);
        fadeTimer = el._fadeRaf;
      } else {
        el._fadeRaf = null;
        if (onDone) onDone();
      }
    };
    el._fadeRaf = requestAnimationFrame(step);
    fadeTimer = el._fadeRaf;
  }
  function animateDuck(to, ms, onDone) {
    if (duckRaf) cancelAnimationFrame(duckRaf);
    var start = duckFactor, t0 = performance.now();
    var step = function (now) {
      var p = Math.min(1, (now - t0) / Math.max(1, ms));
      duckFactor = start + (to - start) * p;
      refreshAllVolumes();
      if (p < 1) duckRaf = requestAnimationFrame(step);
      else { duckRaf = null; if (onDone) onDone(); }
    };
    duckRaf = requestAnimationFrame(step);
  }
  function duck(ratio, holdMs) {
    if (ratio == null) ratio = 0.25;
    if (holdMs == null) holdMs = 1200;
    clearTimeout(duckTimer);
    animateDuck(ratio, 40);
    duckTimer = setTimeout(function () { animateDuck(1.0, 350); }, holdMs);
  }
  function tryPlay(el) {
    var p = el.play();
    if (p && p.catch) p.catch(function () { /* 解禁前・読込失敗は無音のまま */ });
  }
  function fadeOutEl(el, ms) {
    fade(el, 0, ms, function () {
      if (el !== currentEl) { el.pause(); el.currentTime = 0; }
    });
  }
  function cancelPending() {
    transitionGen++;
    if (pendingTimer) { clearTimeout(pendingTimer); pendingTimer = null; }
    pendingName = null;
  }
  function startTrack(next, name, inMs) {
    currentName = name;
    currentEl = next;
    currentEnded = false;
    next._fade = 0;
    applyVol(next);
    try { next.currentTime = 0; } catch (e) { /* 読込前でも再生で頭から */ }
    tryPlay(next);
    fade(next, 1, inMs);
  }
  /* 曲を頭から再生し、他の曲はすべてフェードアウトして止める。
     opts が数値なら従来の同時クロスフェード。{outMs, delayMs, inMs}
     なら前の曲を下げてから次の曲を上げる順次フェード（結果BGMの
     区切り用）。開始待ちの間に別の切替・停止・オフが来たら、
     世代カウンタで古い開始を捨てて二重再生を防ぐ。 */
  function playTrack(name, opts) {
    var next = tracks[name];
    if (!next) return;
    var o = typeof opts === "number" ?
      { outMs: opts, inMs: opts, delayMs: 0 } : (opts || {});
    var outMs = o.outMs == null ? 600 : o.outMs;
    var inMs = o.inMs == null ? 600 : o.inMs;
    var delayMs = o.delayMs || 0;
    cancelPending();
    var gen = transitionGen;
    var prev = currentEl;
    Object.keys(tracks).forEach(function (k) {
      var el = tracks[k];
      if (el !== next && !el.paused) fadeOutEl(el, outMs);
    });
    if (prev && prev !== next && prev.paused) { prev._fade = 0; applyVol(prev); }
    if (delayMs > 0 && prev && prev !== next && !prev.paused) {
      pendingName = name;
      pendingTimer = setTimeout(function () {
        if (gen !== transitionGen) return;
        pendingTimer = null;
        pendingName = null;
        startTrack(next, name, inMs);
      }, delayMs);
    } else {
      startTrack(next, name, inMs);
    }
  }
  function stopCurrent(fadeMs) {
    cancelPending();
    if (!currentEl) return;
    var prev = currentEl;
    currentName = null;
    currentEl = null;
    currentEnded = false;
    fade(prev, 0, fadeMs, function () {
      if (prev !== currentEl) { prev.pause(); prev.currentTime = 0; }
    });
  }
  /* 場面（またはデバッグ固定）に再生状態を合わせる。
     同じ曲は鳴らし直さない（単発曲の終了後も場面が同じ間は無音）。
     force時は同じ曲でも頭から再生する（デバッグ単体再生・再開用）。 */
  function sync(force, transOpts) {
    if (!unlocked || !enabled || suspended) return;
    var name = desired();
    if (!name) { stopCurrent(600); return; }
    /* 順次フェードの開始待ち中は、同じ場面の再同期で上書きしない
       （「編成へ」の後に openFormation が同期しても区切りを保つ） */
    if (pendingName === name && !force) return;
    if (currentName === name && currentEl && !pendingName && !force) {
      if (!currentEnded && currentEl.paused) {
        currentEl._fade = 1;
        applyVol(currentEl);
        tryPlay(currentEl);
      }
      return;
    }
    playTrack(name, transOpts || 600);
  }
  function pauseAll() {
    cancelPending();
    clearTimeout(duckTimer);
    if (duckRaf) { cancelAnimationFrame(duckRaf); duckRaf = null; }
    duckFactor = 1.0;
    Object.keys(tracks).forEach(function (k) {
      var el = tracks[k];
      if (el._fadeRaf) { cancelAnimationFrame(el._fadeRaf); el._fadeRaf = null; }
      el.pause();
      el._fade = 0;
      applyVol(el);
    });
    Object.keys(jingles).forEach(function (k) { jingles[k].pause(); });
    refreshAllVolumes();
  }
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) {
      if (pendingName || (currentEl && !currentEl.paused)) {
        suspended = true;
        cancelPending();   /* 裏で次の曲が始まらないように */
        if (currentEl) currentEl.pause();
      }
      Object.keys(jingles).forEach(function (k) { jingles[k].pause(); });
    } else if (suspended) {
      suspended = false;
      sync(false);
    }
  });
  window.addEventListener("pagehide", function () {
    if (pendingName || (currentEl && !currentEl.paused)) {
      suspended = true;
      cancelPending();
      if (currentEl) currentEl.pause();
    }
  });
  return {
    /* ループBGM登録（mp3 / wav）。optsで単発・preloadも指定できる */
    load: function (name, src, vol, opts) {
      opts = opts || {};
      register(tracks, name, src, {
        loop: opts.loop !== false,
        vol: vol == null ? 1.0 : vol,
        preload: opts.preload || "metadata"
      });
    },
    /* 単発ジングル登録（mp3 / wav）。optsでダッキング量・保持時間も指定できる */
    loadJingle: function (name, src, vol, opts) {
      opts = opts || {};
      register(jingles, name, src, {
        loop: false, jingle: true,
        vol: vol == null ? 1.0 : vol, preload: "auto",
        duckRatio: opts.duckRatio, holdMs: opts.holdMs
      });
    },
    play: function (name, crossfadeMs) {
      if (!tracks[name]) return;
      scene = name;
      override = null;
      if (!enabled || !unlocked || suspended) return;
      if (pendingName === name) return;
      if (currentName === name && currentEl && !currentEnded) return;
      playTrack(name, crossfadeMs == null ? 600 : crossfadeMs);
    },
    /* ジングルを止めてダッキングを戻す（結果BGMの開始・区切りで
       前のジングルが重ならないように）。鳴っていなければ何もしない */
    stopJingle: function (name) {
      var el = jingles[name];
      if (!el || el.paused) return false;
      el.pause();
      try { el.currentTime = 0; } catch (e) { /* 読込前はそのまま */ }
      clearTimeout(duckTimer);
      animateDuck(1.0, 350);
      return true;
    },
    jingle: function (name, opts) {
      opts = opts || {};
      if (!enabled || !unlocked || !jingles[name]) return false;
      var el = jingles[name];
      /* 8秒ジングル同士が重ならないよう、他のジングルは止める */
      Object.keys(jingles).forEach(function (k) {
        if (jingles[k] !== el && !jingles[k].paused) {
          jingles[k].pause();
          try { jingles[k].currentTime = 0; } catch (e) { /* 読込前はそのまま */ }
        }
      });
      duck(opts.duckRatio == null ? el._duckRatio : opts.duckRatio,
           opts.holdMs == null ? el._duckHoldMs : opts.holdMs);
      el.pause();
      try { el.currentTime = 0; } catch (e) { /* 読込前はそのまま再生 */ }
      el._fade = 1;
      applyVol(el);
      tryPlay(el);
      return true;
    },
    stop: function (fadeMs) {
      scene = null;
      override = null;
      stopCurrent(fadeMs == null ? 300 : fadeMs);
    },
    setVolume: function (v) {
      masterVol = Math.max(0, Math.min(1, v));
      refreshAllVolumes();
    },
    setEnabled: function (v) {
      enabled = !!v;
      bgmOn = enabled;
      saveAudioSettings();
      if (!enabled) {
        pauseAll();
      } else {
        unlocked = true;   /* 切替操作そのものがユーザー操作 */
        suspended = false;
        if (desired() && desired() === currentName && currentEl &&
            !pendingName && !currentEnded) {
          currentEl._fade = 1;
          applyVol(currentEl);
          tryPlay(currentEl);
        } else {
          sync(true);
        }
      }
    },
    unlock: function () {
      unlocked = true;
      if (enabled && !suspended) sync(false);
    },
    /* ゲーム側の配線（場面追随・デバッグ固定） */
    setScene: function (name, transOpts) {
      /* null は無音場面（プロローグの裏切りシーンでBGMを抜く）。
         デバッグ固定（override）中はそちらが優先され止まらない。
         transOpts は順次フェード指定（結果BGMの開始・区切り） */
      if (name !== null && !tracks[name]) return;
      scene = name;
      sync(false, transOpts);
    },
    playOverride: function (name) {
      override = name;
      sync(true);
    },
    clearOverride: function () {
      if (override === null) return;
      override = null;
      sync(false);
    },
    duck: duck,
    isEnabled: function () { return enabled; },
    scene: function () { return scene; },
    desired: desired,
    override: function () { return override; },
    current: function () {
      return currentEnded && !pendingName ? null :
        (pendingName || currentName);
    },
    pending: function () { return pendingName; },
    playing: function () { return currentEnded ? null : currentName; },
    state: function () {
      if (!currentEl) return "none";
      return currentEl.paused ? "paused" : "running";
    }
  };
})();
/* 曲の登録。title/strategy/enemy/boss/ending/defeatは新曲
   「March Upon the Iron Gate」のカット（assets/bgm/*.mp3、
   baseVol 0.5＝×masterVol 0.7で従来の0.35相当。titleは
   イントロが静かな分0.65）、endingは単発、defeatは結果
   画面の間鳴らし続けるためループ。
   fieldは前作「Beyond the Sacred Gate」16-48秒のカット
   （従来どおり0.5）。
   prepと加入・レベルアップの
   ジングルは新曲「Banners at the Gate」のカット
   （prep 16-48秒ループ＝他場面と同等0.5、recruit 0-8秒
   0.55／levelUp 8-16秒 0.65で平均音量を均す。ジングルは
   8秒あるためダッキング保持は7.6秒＝末尾フェードに
   合わせて戻し始め、約8秒でBGMが復帰する）。victoryは
   levelUpジングルと同じ入りから長く続く8-32秒カット
   （24秒ループ、音量はジングルと同じ0.65）。 */
BGM.load("title", "assets/bgm/title.mp3", 0.65, { preload: "auto" });
BGM.load("strategy", "assets/bgm/strategy.mp3", 0.5);
BGM.load("prep", "assets/bgm/prep.mp3", 0.5);
BGM.load("field", "assets/bgm/field.mp3", 0.5);
BGM.load("enemy", "assets/bgm/enemy.mp3", 0.5);
BGM.load("boss", "assets/bgm/boss.mp3", 0.5);
BGM.load("ending", "assets/bgm/ending.mp3", 0.5, { loop: false });
BGM.load("defeat", "assets/bgm/defeat.mp3", 0.5);
BGM.load("victory", "assets/bgm/victory.mp3", 0.65,
  { preload: "auto" });
BGM.loadJingle("recruit", "assets/bgm/jingle_recruit.mp3", 0.55,
  { duckRatio: 0.25, holdMs: 7600 });
BGM.loadJingle("levelUp", "assets/bgm/jingle_levelup.mp3", 0.65,
  { duckRatio: 0.25, holdMs: 7600 });
function bgmSetScene(name, transOpts) { BGM.setScene(name, transOpts); }
/* ---------- 結果BGMの保持と区切り ----------
   勝敗が決まった瞬間に戦闘BGMを約0.5秒で下げ、勝利は
   レベルアップ曲の長いカット（victory 8-32秒ループ）、
   敗北・撤退は defeat
   ループを結果画面〜戦後の行軍・加入・レベルアップ表示の
   間鳴らし続ける。保持中は場面判定が結果曲を返すので、
   戦略画面へ戻っても戦略曲へ勝手に切り替わらない。
   区切りはボタン操作（「次へ」「編成へ」、戦後表示を閉じる
   タップ）で bgmReleaseResult を呼び、結果曲を約1秒下げて
   から戦略／編成曲を上げて合計約1.5秒でつなぐ。
   章クリア戦（エストリア城）の勝利だけは ending 単発を
   現状どおり鳴らし、保持しない（勝利BGMで上書きしない）。 */
var resultBgmKind = null;   /* "victory" | "defeat" */
var resultBgmHold = false;
function bgmStartResult(win, chapterWin) {
  BGM.stopJingle("levelUp");   /* 決着直前のジングルと重ねない */
  BGM.stopJingle("recruit");
  if (chapterWin) {
    resultBgmKind = null;
    resultBgmHold = false;
    bgmSetScene("ending", { outMs: 500, delayMs: 300, inMs: 700 });
    return;
  }
  resultBgmKind = win ? "victory" : "defeat";
  resultBgmHold = true;
  bgmSetScene(resultBgmKind, { outMs: 500, delayMs: 300, inMs: 700 });
}
function bgmReleaseResult(target) {
  if (!resultBgmHold) return false;
  resultBgmHold = false;
  resultBgmKind = null;
  BGM.stopJingle("recruit");   /* 区切りではジングルも畳む */
  BGM.stopJingle("levelUp");
  bgmSetScene(target || "strategy",
    { outMs: 1000, delayMs: 650, inMs: 850 });
  return true;
}
function bgmClearResultHold() {
  resultBgmHold = false;
  resultBgmKind = null;
}
function bgmResultHoldActive() { return resultBgmHold; }
/* 現在の画面状態から場面を決める（あらすじ閉じ・デバッグ解除等の復帰用） */
function bgmSceneForState() {
  var title = document.getElementById("titleOverlay");
  if ((title && !title.hidden) ||
      (typeof prologueActive !== "undefined" && prologueActive))
    return "title";
  if (resultBgmHold && resultBgmKind) return resultBgmKind;
  if (!document.getElementById("formationOverlay").hidden ||
      !document.getElementById("skillOverlay").hidden ||
      !document.getElementById("classOverlay").hidden)
    return "prep";
  if (campaign && campaign.over)
    return campaign.over.win ? "ending" : "defeat";
  if (screenMode === "tactical") {
    if (over)
      return over.win ?
        (battleNode && battleNode.final ? "ending" : "victory") :
        "defeat";
    if (enemyTurnActive && !(battleNode && battleNode.boss))
      return "enemy";
    return battleNode && battleNode.boss ? "boss" : "field";
  }
  return "strategy";
}
/* 章遷移の場面転換: 前章の曲（ending等）をフェードアウトして
   無音を挟み、それから次章の場面曲を頭から始める。遷移中の
   bgmSyncScene（showStrategy等）は無音を保ち、タイマーで再開する。
   会話をスキップしてもタイマーが曲を始めるので無音のままにならない */
var chapterTransTimer = null;
function bgmChapterTransition() {
  bgmClearResultHold();
  BGM.stopJingle("levelUp");
  BGM.stopJingle("recruit");
  bgmSetScene(null);
  if (chapterTransTimer) clearTimeout(chapterTransTimer);
  chapterTransTimer = setTimeout(function () {
    chapterTransTimer = null;
    bgmSyncScene();
  }, window.__FAST ? 60 : 950);
}
function bgmSyncScene() {
  if (chapterTransTimer) return;   /* 場面転換の無音中 */
  bgmSetScene(bgmSceneForState());
}
/* 仲間加入・レベルアップ: BGMオンならジングル優先（SEは止める）、
   BGMオフなら従来のSEで知らせる */
function bgmJingleOrSe(name) {
  if (bgmOn && BGM.jingle(name)) return;
  se(name);
}
/* 初回タップで解禁し、中断（着信・画面ロック等）後の再開にも追随する */
document.addEventListener("pointerdown", function () {
  SE.unlock();
  BGM.unlock();
}, true);
