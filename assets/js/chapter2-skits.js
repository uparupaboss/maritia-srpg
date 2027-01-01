/* chapter2-skits.js — 第二章の寸劇。chapter2.js の後に読み込む。
   戦いの後、戦略マップで本編の会話に続けて流す。
   need の仲間が本隊にいない（追跡隊・未加入）寸劇は流さない。 */
"use strict";
function l(name, text, expr) { return ch2Line(name, expr || "normal", text); }

var CH2_SKITS = {
  1: { need:["ルグナー"], lines:[
    l("バルド","ルグナー、盾がへこんでるぜ"),
    l("ルグナー","へこむための盾だ。中の人間が無事ならいい"),
    l("バルド","さっきの防衛隊、泣いて礼を言ってたな","smile"),
    l("ルグナー","礼は王都を守ってから聞く","serious"),
    l("バルド","相変わらず堅いな。鎧も、中身も")] },
  2: { need:["ボルグ"], lines:[
    l("リーナ","ボルグ、舟は平気でしたか"),
    l("ボルグ","橋の方がいい。床が揺れない","serious"),
    l("バルド","お前が乗ったら、舟が半分沈んでたぞ","smile"),
    l("ボルグ","沈んではいない。半分だ"),
    l("リーナ","次の舟は、先に軽い人から乗せましょう","smile")] },
  3: { need:["ノア"], lines:[
    l("バルド","細い道で槍を並べられると、敵も嫌だろうな"),
    l("ノア","嫌がって引き返してくれれば、それが一番"),
    l("バルド","倒さなくていいってか"),
    l("ノア","向こうも、王子を亡くした国の兵でしょ","serious"),
    l("バルド","……そうだな。恨みで来てる奴もいる","serious")] },
  4: { need:[], lines:[
    l("バルド","でかいな。荷車が子どものおもちゃに見えるぜ"),
    l("ガレス","よく言われる。椅子はいつも壊す"),
    l("リーナ","巨人族の方が、港で働いていたのですね"),
    l("ガレス","荷揚げをしていた。船が焼ければ仕事も焼ける"),
    l("アレン","ならば共に来い。港に船が戻る日まで","smile")] },
  5: { need:["カイ"], lines:[
    l("カイ","走り回ったら、馬まで麦の匂いになりました","smile"),
    l("バルド","焼けた麦の匂いだろ"),
    l("カイ","残った畑もあります。村の人、喜んでましたよ"),
    l("リーナ","火をつけた本人としては、少し救われます"),
    l("カイ","じゃあ帰りに、収穫を手伝いましょう"),
    l("バルド","帰れたらな。……いや、帰るさ","serious")] },
  6: { need:["ノア"], lines:[
    l("ノア","この古戦場、槍がたくさん残ってる"),
    l("アレン","使えるものはありそうか"),
    l("ノア","あるけど、少しだけ借りる。持ち主がいたんだから","serious"),
    l("アレン","そうだな。戦が終わったら弔おう","serious"),
    l("ノア","うん。それまで、折らないようにする")] },
  7: { need:["カイ"], lines:[
    l("カイ","潮って、待ってくれないんですね","shock"),
    l("リーナ","だから先に読むのです"),
    l("カイ","馬は読んでくれませんでした"),
    l("バルド","膝まで泥だもんな","smile"),
    l("カイ","笑わないでください。次は道を覚えます")] },
  8: { need:["ルグナー"], lines:[
    l("ルグナー","水が来るのが、あと少し早ければ危なかった"),
    l("アレン","すまない。判断が際どかった","serious"),
    l("ルグナー","際どくても、全員いる。ならば良い判断だ"),
    l("アレン","次はもっと余裕を持たせる"),
    l("ルグナー","頼む。重い鎧は泳げん")] },
  9: { need:["ガスト"], lines:[
    l("ガスト","橋の向こうに、王都の屋根が見える"),
    l("バルド","ここまで付き合うとはな"),
    l("ガスト","乗りかかった舟だ。途中で降りる方が危ない"),
    l("アレン","心強い。最後まで頼む","smile"),
    l("ガスト","任せろ。勝ったら、一杯おごれよ","smile")] }
};

/* 王城を前にした一言（⑨の後）。本隊にいる仲間だけが話す */
var CH2_EVE = [
  ["バルド","壁役は任せろ。お前は門だけ見てろ"],
  ["リーナ","矢は残しておきました。最後まで援護します"],
  ["ルグナー","通す者と通さぬ者。間違えはせん"],
  ["ボルグ","大きい敵は、前に出る"],
  ["ノア","道が開くまで、槍は下げないよ"],
  ["カイ","門まで一番乗り、狙っていいですか"],
  ["ガスト","生きて帰るまでが仕事だ。忘れるな"],
  ["ガレス","邪魔な壁があれば、割ってやる"]
];

function ch2InMain(name) {
  for (var i = 0; i < ALLY_ROSTER.length; i++) {
    var r = ALLY_ROSTER[i];
    if (r.name === name)
      return !inPursuit(i) && !(r.recruit && !isRecruited(r.recruit));
  }
  return false;
}
var ch2StoryBase = ch2StoryFor;
ch2StoryFor = function (node) {
  var base = ch2StoryBase(node);
  if (!node || node.chapter !== 2) return base;
  var seen = (campaign.ch2 && campaign.ch2.storySeen) || {};
  var skit = CH2_SKITS[node.id], key = "skit" + node.id;
  if (!skit || seen[key] || !skit.need.every(ch2InMain) && node.id !== 9) return base;
  var lines = skit.need.every(ch2InMain) ? skit.lines.slice() : [];
  if (node.id === 9) CH2_EVE.forEach(function (e) {
    if (ch2InMain(e[0])) lines.push(l(e[0], e[1], "serious"));
  });
  if (!lines.length) return base;
  return { key: base ? base.key : key,
           lines: (base ? base.lines : []).concat(lines) };
};
