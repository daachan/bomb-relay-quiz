# bomb-relay-quiz

5 人で順番にクイズに答えて、爆弾を次の人へリレーしていくクイズゲーム。
モニター 2 台を使い、1 台に爆弾画面、もう 1 台に問題画面を出す。

企画は [document/企画書.md](document/企画書.md)、詳しい仕様は [document/仕様書.md](document/仕様書.md) を参照。

## 動作環境

- Node.js 25（v25.2.1 で確認）
- ブラウザ：Google Chrome
- モニター 2 台（画面拡張）

## 起動方法

```
npm install      # 最初の 1 回だけ
npm run dev
```

1. 表示された URL（例：http://localhost:5173/ ）を Chrome で開く
2. 「問題画面を開く」「爆弾画面を開く」で 2 つのウィンドウを開く
3. それぞれのウィンドウをモニターに移して全画面にする
   - 問題画面：Ctrl + Shift + F
   - 爆弾画面：F キーまたはダブルクリック
4. 問題画面で「スタート」→ 問題セットを選ぶとゲームが始まる

2 つのウィンドウは、同じブラウザで開いてください（同じブラウザの中で同期するため）。

## 管理者コマンド（問題画面で押す）

| キー | 操作 |
|---|---|
| Ctrl + Shift + P | 一時停止 ／ 再開 |
| Ctrl + Shift + R | ゲームをやめて、問題選択画面に戻る |
| Ctrl + Shift + N | 今の人を正解扱いにして、爆弾を次の人へ渡す |
| Ctrl + Shift + F | 全画面 |
| Ctrl + Shift + H | コマンドの一覧を表示 ／ 非表示 |

## 問題の追加方法

`questions/【問題セット名】/questions.txt` に問題を書き、画像は同じ場所の `images/` に置く。
書式は [document/仕様書.md](document/仕様書.md) の「問題ファイルの書式」を参照。書き方の例は `questions/` の各セットを参照。

問題を追加・修正したら、問題選択画面の「再読み込み」で反映される（サーバーの再起動はいらない）。

## Web で公開する（GitHub Pages）

main に push すると、GitHub Actions がテスト → ビルドをして GitHub Pages に公開する（`.github/workflows/deploy.yml`）。

最初に 1 回だけ、GitHub で次の設定をする。

1. リポジトリを公開（Public）にする（無料プランの GitHub Pages は公開リポジトリだけ）
2. Settings → Pages → Build and deployment の Source を「GitHub Actions」にする

公開先：`https://【ユーザー名】.github.io/bomb-relay-quiz/`

- 公開版では「再読み込み」で問題は増えない。問題を追加・修正したら push し直す
- 検索結果に出ないよう、すべてのページに noindex を入れている。ただし URL を知っている人は見られる
- 画像の出典は、トップページの「画像の出典（クレジット）」から見られる（CC BY / CC BY-SA の画像の表示のため）

手元で公開版を確かめるとき：

```
npm run build
npx vite preview
```

SPI タブに出すセットには、セットの情報に `タブ: SPI` を書く。

## 間違えた問題の記録

ゲームが終わるたびに、セットごとに新しい 5 回分を `records/【セット名】.txt` に書き出す（git には入れない）。
問題選択画面の「間違えた問題の記録」からも見られる。
公開ページのようにサーバーがないときは、ブラウザの中に残る（「.txt で保存」で書き出せる）。

| 環境変数 | 意味 |
|---|---|
| `RECORDS_DIR` | 記録を置く場所（書かなければ `records/`） |

## 開発

```
npm test           # 問題ファイルの読み込み・判定・ゲーム進行のテスト
npm run typecheck  # 型チェック
```

## 使用ライブラリ

開発時のみ（アプリには含まれない）

| ライブラリ | ライセンス |
|---|---|
| Vite | MIT |
| TypeScript | Apache-2.0 |
| Vitest | MIT |

## 使用している画像

| 問題セット | 画像 | ライセンス | 出典 |
|---|---|---|---|
| `questions/historical-figures/` | 歴史上の人物の肖像画・写真 10 枚 | パブリックドメイン | Wikimedia Commons（ファイルごとの出典は [CREDITS.md](questions/historical-figures/CREDITS.md)） |
| `questions/historical-figures-2/` | 歴史上の人物の肖像画・写真 10 枚 | パブリックドメイン | Wikimedia Commons（ファイルごとの出典は [CREDITS.md](questions/historical-figures-2/CREDITS.md)） |

| `questions/historical-figures-3/` 〜 `-10/` | 歴史上の人物の肖像画・写真 80 枚（各 10 枚） | パブリックドメイン | Wikimedia Commons（ファイルごとの出典は各セットの `CREDITS.md`） |
| `questions/composers/` | 作曲家の肖像画・写真 10 枚 | パブリックドメイン | Wikimedia Commons（ファイルごとの出典は [CREDITS.md](questions/composers/CREDITS.md)） |
| `questions/instruments/` | 楽器の写真 10 枚 | パブリックドメイン・CC0・CC BY・CC BY-SA（画像ごとに違う） | Wikimedia Commons（作者とライセンスは [CREDITS.md](questions/instruments/CREDITS.md)） |
| `questions/instruments-2/` | 楽器の写真 10 枚 | パブリックドメイン・CC0・CC BY-SA（画像ごとに違う） | Wikimedia Commons（作者とライセンスは [CREDITS.md](questions/instruments-2/CREDITS.md)） |
| `questions/world-dishes/` | 料理の写真 10 枚 | CC0・CC BY・CC BY-SA（画像ごとに違う） | Wikimedia Commons（作者とライセンスは [CREDITS.md](questions/world-dishes/CREDITS.md)） |
| `questions/original-characters/` | オリジナルキャラクターの絵 10 枚（SVG） | このアプリのために作ったもの | `make_images.py` で作る |

アニメなどのキャラクター画像は著作物のため、同梱しない。
