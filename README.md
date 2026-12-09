# WebCastleWorld — ブラウザ版カードゲーム

実在の人をファンタジーキャラ化したカードゲーム「WebCastleWorld」のブラウザ版です。
プレイヤー vs CPU で遊べます。

## 中身の分け方（パーツごと）

| 場所 | 中身 |
| --- | --- |
| `upload/` | ゲーム本体（ブラウザで動くもの一式） |
| `upload/game/` | ルールと進行の仕組み（バトル・デッキ・キャッスルマギーア・CPU） |
| `upload/ui/` | 画面の動き（盤面・演出・音・画面遷移） |
| `upload/cards/` | カード画像 |
| `upload/audio/` | BGM・効果音 |
| `upload/metadeta/` | 背景・くま・紋章などの画像 |
| `specs/` | ルールブック・ステージ追加ルール・UI/UX解説 |
| `uiux/` | 画面設計の資料（pptx・pdf） |
| `docs/` | 企画メモ・コンセプト画像 |
| `handoff/` | AIセッション間の引き継ぎメモ |

## 遊び方

```sh
cd upload
python3 -m http.server 8080
```

ブラウザで `http://localhost:8080/` を開く。

## ビルド（ゲームの仕組みを変えたとき）

`upload/` で実行すると `main.js` から `bundle.js` を作り直します。

```sh
cd upload
./build.sh
```

## 入れていないもの

- `upload - backup/`：古いコピー（`upload/` の中身が新しい版です）
- `.claude/`：PC固有のAI設定
- `WCW D Drive.lnk`：PCのDドライブへの近道（GitHubでは使えません）
