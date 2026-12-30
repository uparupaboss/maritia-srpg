# 第一章 裏切りの同盟 — 戦術SRPG試作（部隊制）

## 概要

スマートフォン向けの部隊制・戦術SRPG試作です。戦略マップで進軍先を選び、戦術マップで部隊を操作して拠点を制圧しながら、エストリア城を目指します。

編成、兵力配分、レベルアップ、スキル取得、クラスチェンジ、補充、LEGITIMACY（正統性）ゲージ、セーブ／ロードを備えています。HTML・CSS・JavaScriptと画像／音声アセットだけで動作する静的Webゲームです。

## ファイル構成

```text
.
├── index.html                  # 画面枠とCSS・JavaScriptの読み込み順
├── README.md                   # このファイル
└── assets/
    ├── styles.css              # 全画面共通のスタイル
    ├── js/
    │   ├── audio.js            # BGM・ジングル・SE
    │   ├── state.js            # ゲーム状態とデータ
    │   ├── render.js           # 戦略／戦術マップなどの描画
    │   ├── logic.js            # 戦略・戦闘ロジック
    │   ├── ui.js               # 画面遷移と各種UI
    │   ├── debug.js            # デバッグモード
    │   └── main.js             # 起動処理
    ├── bgm/                    # BGMとジングルのMP3
    ├── class-icons/            # クラスアイコン
    ├── faces/                  # キャラクター顔グラフィック
    ├── field-*.webp            # 戦術マップ背景
    ├── strategy-bg-ch1.webp    # 戦略マップ背景
    ├── node-icons.webp         # 戦略マップ拠点アイコン
    ├── flag-*.webp             # 自軍／敵軍の旗
    └── emblem-*.webp           # マリティア／エストリアの紋章
```

## ローカル起動方法

このフォルダで簡易HTTPサーバーを起動します。

```sh
python3 -m http.server 8000
```

ブラウザで次を開きます。

```text
http://localhost:8000/
```

サーバーを終了するときは、ターミナルで `Ctrl+C` を押してください。

## デバッグモード

URLに `?debug=1` を付けると、デバッグ用の入口とパネルが表示されます。

```text
http://localhost:8000/?debug=1
```

通常表示ではデバッグ導線は表示されません。
