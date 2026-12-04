# 開発・運用

## ローカルで動かす

Node.js 20以上で、リポジトリのルートから実行します。

```sh
npm ci
npm ci --prefix server
node tools/serve-narabe-test.cjs
```

ブラウザで `http://127.0.0.1:8790/` を開きます。オンライン対戦をローカルで確認する場合は、別のターミナルで `npm start --prefix server` を実行し、接続先に `ws://127.0.0.1:8787` を指定します。チバトル並べの確認方法は [チバトル並べのREADME](../narabe/README.md) にあります。

## テスト

```sh
npm test --prefix server
npx playwright install chromium
npx playwright test tests/right-target-confirm.spec.js
```

ブラウザテストは、変更に関連する `tests/` 内のファイルを指定します。

## 通常のカードバトル

オンライン対戦はGitHub Pages側のフロントエンドから、Renderで動かすWebSocket対戦サーバーへ接続します。サーバーはDBを使わず、メモリ上で部屋、2人の参加状態、準備状態、現在ターン、最新のゲーム状態を保持します。

「オンラインバトル」には2つの入り方があります。

- ランダムマッチ: マッチング中の相手と自動で同じ対戦部屋に入ります。
- プライベートマッチ: 片方が部屋を作り、表示された部屋コードをもう片方が入力して入室します。

どちらの入り方でも、2人そろった後にそれぞれデッキを選び、準備OKを押します。ホスト側が対戦開始を押すとオンライン対戦が始まります。

対戦状態はサーバーが保持し、ホスト側が生成した最新の `gameState` を正として同期します。ゲスト側の `playCard` や `endTurn` はサーバーで部屋・人数・ターンを確認してからホストへ送られます。

## WebSocketサーバー

Renderではリポジトリ直下の `render.yaml` を使い、`server` フォルダをNode.jsサービスとして起動します。

- Build Command: `npm install`
- Start Command: `npm start`
- Health Check Path: `/health`
- フロント側の標準接続先: `wss://chibatoru-online.onrender.com`

Renderで発行されたURLが異なる場合は、オンライン画面の「サーバーURL」欄に `wss://...onrender.com` を入力して保存してください。URLに `https://` を入れた場合も自動で `wss://` に変換します。

URLを共有リンクで一時指定したい場合は、公開URLに `?ws=wss://chibatoru-online.onrender.com` を付けても接続先を上書きできます。

ブラウザの開発者ツールから直接設定する場合は、以下でも保存できます。

```js
localStorage.setItem("chibattle-online-server-url-v1", "wss://chibatoru-online.onrender.com");
```

## オンライン対戦の詳細記録とAI改善用分析

終了画面右上の「ログを保存」から端末へJSONを保存できます。無料クラウドへ自動蓄積するためのCloudflare D1設定は [server/D1_SETUP.md](../server/D1_SETUP.md) を参照してください。設定後はRenderの永続ディスクを使わずに、D1へ保存済みの試合をサーバー再起動後も取得できます。未送信分の完全な保護や無制限保存を保証するものではありません。

通常の表示ログとは別に、ホストが人間同士のオンライン対戦の状態差分、操作・効果、ランダム値、コイン結果を送信します。手札・デッキ順も含むため、詳細記録は共有盤面へ載せず、既存の管理者認証を通したログだけに保存します。CPU戦・AIバトル・トレーニング・カードテストは詳細記録の対象外です。

フロントとRenderサーバーの両方を更新してください。Renderで `CHIBATORU_LOG_ADMIN_PASSWORD` を設定し、管理者ページ `/admin/logs` からバックアップJSONまたは「人間同士の対戦・分析候補JSON」を取得します。後者は正常終了した通常ルールの勝敗あり対戦のみで、切断・サーバーエラー・欠損・記録上限超過の試合、従来形式のログは除外します。未知のゲームバグまでは自動判定できないため、候補は必ず人が確認します。

D1を使わずサーバー内だけで永続保存する場合は、Renderの永続ディスクを使い、`CHIBATORU_LOG_DIR` をそのマウント先配下へ設定してください（既定は `/var/data` があればその配下、なければ一時領域）。D1未設定かつ一時領域だけの場合、再デプロイ・再起動で失う可能性があるため、管理者バックアップを必ず取得してください。認証パスワード・詳細ログを公開リポジトリへ置かないでください。

```sh
node tools/analyze-online-battles.mjs backup.json
node tools/replay-online-battle.mjs backup.json game-ID 100
```

前者は人間同士の対戦候補だけを集計し、後者は指定した記録番号までの状態をJSONで復元します。完全な映像リプレイや現在のコードでの操作再実行ではありません。AIやCodex自身を自動学習させるものではなく、分析→判断改善案→確認→実装・テストのための資料です。集計だけでカードの強さや行動の正しさを断定しません。未観測の不具合を見つけた試合は分析から外してください。

## 公開

GitHub Pagesは `main` のルートを配信します。対戦サーバーを変更したときは、Renderのサービスで対象コミットと `/health` も確認します。
