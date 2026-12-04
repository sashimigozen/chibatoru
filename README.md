# チバトル

学校を舞台にした、ブラウザで遊べる対戦型カードゲームです。カードを講義室に出席させて戦い、相手の気力を0にすると勝利です。

**[チバトルを遊ぶ](https://sashimigozen.github.io/chibatoru/)**

- **ソロプレイ** ― AIとの対戦、トレーニング、チュートリアル
- **オンライン対戦** ― ランダムマッチ、部屋番号で集まるプライベートマッチ
- **チバトル並べ** ― 4〜6人で遊ぶ七並べ。空席はCPUが入ります
- **カード** ― カード一覧、カードテスト、デッキ編成

最新の変更は、ゲーム内の「更新情報」で確認できます。

## 資料

- [ルール・用語管理台帳](ルール・用語管理台帳.html) · [カード管理台帳](カード管理台帳.html)
- [チバトル並べのルールと開発手順](narabe/README.md)
- [開発・運用の手順](docs/development.md) · [開発ガイドライン](AGENTS.md)
- [新ルールの実験](experimental-rules/README.md)
- [AIの評価記録](docs/reviews/ai-evaluation-review.md) · [AIデッキの評価データ](docs/reviews/ai-battle-decks.review.json) · [表示・操作の検証記録](docs/reviews/design-qa.md)

## リポジトリ構成

| 場所 | 内容 |
| --- | --- |
| `index.html`、`assets/` | チバトル本体と画像などの素材 |
| `narabe/` | チバトル並べ。旧 `narabe-test/` のURLはここへ転送 |
| `server/` | オンライン対戦・対戦ログのサーバー |
| `tests/` | 対戦、カード効果、画面操作のテスト |
| `tools/` | ローカル確認と対戦ログ分析用のツール |
| `docs/` | 開発手順と検証記録 |
