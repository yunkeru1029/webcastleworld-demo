# WebCastleWorld (WCW) — Claude Code 開発ガイド

> このファイルは Claude Code が WCW カードゲームを実装する際の唯一の正典（single source of truth）です。
> ルール判断は `WCW_RuleBook.md`、UI 判断は `WCW_UIUX.md` を最終参照としてください。

---

## プロジェクト概要

| 項目 | 内容 |
|------|------|
| ゲーム名 | WebCastleWorld (WCW) |
| 対戦形式 | プレイヤー vs CPU（1 対 1） |
| 実装形態 | Web アプリ（HTML / CSS / JavaScript） |
| 先後 | プレイヤーが常に先行 |
| 勝利条件 | 自分の [castle] が先に 0 枚になった方が勝ち |

---

## 開発フェーズ構成

複雑な状態管理・多層ロジック・CPU AI を段階的に品質担保しながら構築する。
**各フェーズ完了後、必ず動作確認（テスト）を行ってから次フェーズへ進む。**

```
Phase 1  → 盤面表示 & 基本状態管理
Phase 2  → 基本ターンフロー（ドロー・アクション 3-1〜3-3 + release 分岐）
Phase 3  → バトル宣言 & 属性相性 & 勝利判定
Phase 4  → CASTLE MAGIA（役判定 + 7種エフェクト）
Phase 5  → CPU AI（ランダム → 優先度ロジック）
```

---

## Phase 1 ── 盤面表示 & 基本状態管理

### ゴール
- 6 ゾーン（castle / wall / battle / hand / deck / discard）を正しくレンダリングする
- デッキ構築画面 → ゲーム画面の遷移が機能する
- 初期配置ロジックが正しく動く

### 実装スコープ

#### 1-A. タイトル画面
- 背景画像: `upload/metadeta/BG-10201080.jpg`
- 「GAME START」ボタン → デッキ構築画面へ遷移

#### 1-B. デッキ構築画面（`WCW-UI.pptx / page2`）
- 初期値: 5 属性 ★1 × 5 枚 = 25 枚
- 「＋」「－」ボタンで各属性の枚数を調整
  - 各属性の最小枚数: 5 枚
  - 同一カードは最大 5 枚（属性 + クリスチャー画像ファイル名が一致するもの）
  - ★2 カードは初回プレイ時使用不可（UI 上は表示するが操作不可）
- 合計 30 枚になったら「START」ボタンが活性化 → クリックでゲーム開始
- 採用カードの選択ロジック:
  - 指定枚数に応じて `upload/cards/` の該当属性 PNG からランダム選択
  - 例: 火 5 枚 → `fire-lv1-01.png` ～ `fire-lv1-10.png` からランダムに 5 枚

#### 1-C. 初期配置（セットアップ）
```
1. デッキ 30 枚をシャッフル
2. 6 枚引いて [castle] へ（ピラミッド配置: 下 3 - 中 2 - 上 1、すべて裏向き）
3. 5 枚引いて [wall] へ（横一列、すべて裏向き）
4. 1 枚引いて [battle] へ（裏向き）
5. 残り 18 枚が [deck]
```

#### 1-D. ゾーン UI 仕様（`WCW-UI.pptx / page3`）
- **[castle]**: ピラミッド型（下 3 - 中 2 - 上 1）
- **[wall]**: 横 5 枠。裏向き = `back.png`、表向き = カード画像 + 属性ボーダー
- **[battle]**: 自分・相手それぞれ 1 枚
- **[hand]**: 自分には見える、相手には見えない
- **[deck] / [discard]**: 枚数カウントを表示
- 中央ボタン: ターン状態に応じて `GO TO BATTLE` / `Turn End` / `WAITING...` / `You Win!` / `You Loose!` を切り替え

#### 1-E. 属性ボーダー色（表カードに適用）
| 属性 | ボーダー |
|------|---------|
| 火 | 赤 `#FF0000` |
| 水 | 青 `#0000FF` |
| 草 | 緑 `#00AA00` |
| 光 | 黄 `#FFD700` |
| 闇 | 紫 `#800080` |
- ボーダー幅: 3px（`WCW-UI.pptx / page4`）

### Phase 1 完了チェック
- [ ] タイトル → デッキ構築 → ゲーム画面の遷移
- [ ] castle ピラミッド配置 (3-2-1)
- [ ] deck / discard の枚数表示が正確（初期: deck=18, discard=0）
- [ ] hand が自分にだけ表示される
- [ ] 属性ボーダーが表カードのみに表示

---

## Phase 2 ── 基本ターンフロー

### ゴール
- ターン内のアクション制御（3-1〜3-4 は 1 ターンに 1 回のみ）
- `3-3` の 4 分岐（release 枚数: 0 / 0 / 1 / 2）が正確に動く
- hand / wall のドラッグ並び替えが動く

### 実装スコープ

#### 2-A. ターン開始（必須処理）
1. [battle] が空の場合 → [wall] から 1 枚選択して [battle] へ配置（強制）
2. デッキから 1 枚引いて [hand] へ（`WCW-UI.pptx / page3` 自動発動）
   - deck が 0 の場合 → discard をシャッフルして deck に補填してから引く

#### 2-B. アクション排他制御
- 3-1 〜 3-4 のうち **1 ターンに 1 回のみ** 実行可能
- 実行後: 中央ボタンが `GO TO BATTLE` → `Turn End` に変化（`WCW-UI.pptx / page9`）

#### 2-C. アクション 3-1 : wall カード 1 枚を裏から表にする
- 裏向き wall カードをクリック → 暗くなり「Face UP」「Cancel」ボタン表示（`WCW-UI.pptx / page5`）
- 「Face UP」クリック → カード表向きに変更、属性ボーダー付与

#### 2-D. アクション 3-2 : battle ↔ wall カード交換
- [wall] カードを [battle] へドロップ、または [battle] カードを [wall] へドロップ
- 2 枚が位置を交換する（`WCW-UI.pptx / page6`）

#### 2-E. アクション 3-3 : hand カードを wall へ出す（`WCW-UI.pptx / page6`）

| 配置方法 | destory されたカードの属性 | 相手の release |
|---------|--------------------------|--------------|
| wall 空き枠に裏で配置 | — | 0 枚 |
| wall 既存カードを destory し裏で配置 | 任意 | 0 枚 |
| wall 既存カードを destory し**表**で配置 | 火 / 水 / 草 | **1 枚** |
| wall 既存カードを destory し**表**で配置 | 光 / 闇 | **2 枚** |

- destory 順: 右（または右上）から順に discard へ（`WCW-UI.pptx / page3` 補足）
- hand / wall 内のカードはドロップで並び替え可能（destory 対象を事前にコントロールできる）

#### 2-F. release 処理
- [castle] の右上カードが [hand] へ移動
- castle 枚数を減算

#### 2-G. ターンエンド
- 相手（CPU）のターンへ切り替え
- 中央ボタン → `WAITING...`（`WCW-UI.pptx / page10`）

### Phase 2 完了チェック
- [ ] ドロー自動発動（ターン開始時）
- [ ] deck 0 時の discard → deck 補填
- [ ] アクション 3-1〜3-4 の排他制御
- [ ] 3-3 の 4 分岐（release 0 / 0 / 1 / 2）
- [ ] hand / wall ドラッグ並び替え
- [ ] castle 枚数の正確な加減算

---

## Phase 3 ── バトル宣言 & 属性相性 & 勝利判定

### ゴール
- 乱数生成によるバトル解決
- 属性相性ボーナス（200 vs 100）の正確な判定
- 勝利 / 敗北画面の表示

### 実装スコープ

#### 3-A. アクション 3-4 : バトル宣言（`WCW-UI.pptx / page7`）
- 中央「GO TO BATTLE」ボタンをクリック
- 自分と相手の [battle] カードの属性を比較 → 乱数範囲を決定

#### 3-B. 属性相性テーブル

| 有利側 | 不利側 | 乱数範囲 |
|-------|-------|---------|
| 光 | 火 / 草 / 水 | 200 vs 100 |
| 闇 | 火 / 草 / 水 | 200 vs 100 |
| 火 | 草 | 200 vs 100 |
| 草 | 水 | 200 vs 100 |
| 水 | 火 | 200 vs 100 |
| 光 | 闇 | 200 vs 200 |
| 闇 | 光 | 200 vs 200 |
| その他 | その他 | 100 vs 100 |

#### 3-C. バトル解決フロー
```
1. 各 battle カードの乱数を生成（1〜範囲の整数）
2. 数値をバトルエリアに表示（例: 161 vs 5）
3. 大きい方が勝利
4. 引き分け（同数）→ 両 battle カードが discard へ、release なし
5. 勝者の battle カードはそのまま残る
6. 敗者の battle カードが discard へ
7. 勝者が release を 1 枚行う（castle → hand）
```
- バトル後のボタン状態: `You Win!` / `You Loose!`（`WCW-UI.pptx / page7-8`）
- クリックで次へ → ボタンが `Turn End` に変化

#### 3-D. 勝敗判定
- [castle] が 0 枚 → そのプレイヤーの勝利（castle が先になくなった方が勝ち）
- **プレイヤー勝利**: 勝利画面（`WCW-UI.pptx / page11`）
  - 画像: `upload/metadeta/bear-win.png`
  - 「NEXT」→ タイトル画面へ
- **プレイヤー敗北**: 敗北画面（`WCW-UI.pptx / page12`）
  - 画像: `upload/metadeta/bear-loose.png`
  - 「NEXT」→ タイトル画面へ

### Phase 3 完了チェック
- [ ] 属性相性 8 パターンの乱数範囲が正確
- [ ] 引き分け処理
- [ ] バトル後の release（castle → hand）
- [ ] castle 0 枚での勝敗画面遷移

---

## Phase 4 ── CASTLE MAGIA

### ゴール
- wall 表カードの役判定ロジック（7 種）
- 各 CASTLE MAGIA のエフェクト発動フロー
- 「同じ効果を次のターンは使えない」制約

### 役一覧と UI フロー

| 役 | 効果名 | 条件 | 消費 | 効果 |
|----|-------|------|------|------|
| 1ペア | エレメンタルブースト | 表 2 枚・同属性 | hand 2 枚 discard | deck から 1 枚引く |
| 2ペア | インフェルノデストロイ | 表 4 枚・2 種ペア | hand 3 枚 discard | 相手 wall/battle 1 枚 destory + 相手 hand ランダム 1 枚でその場所を埋める |
| 3カード | シャドウコントロール | 表 3 枚・同属性 | hand 3 枚 discard | 相手 wall/battle の表カード 1 枚を裏返す |
| ストレート | ジャイーロ | 表 5 枚・全異属性 | hand 全枚 discard | お互いの hand を全て discard |
| フルハウス | ミシェルバーン | 表 5 枚・3 枚同属性 + 2 枚同属性 | hand 3 枚 discard | 相手 wall ↔ battle を 1 枚交換 |
| 4カード | フォーユー | 表 4 枚・同属性 | hand 4 枚 discard | 相手 hand からランダム 2 枚を相手 castle に追加 |
| 5カード | キャッスルビックバン | 表 5 枚・同属性（光/闇以外） | hand 4 枚 discard | 自分 castle から 3 枚 hand へ |

#### UI 共通フロー（各 PPTX 参照）
1. wall の表カードをクリックで選択（チェックマーク＋暗転）
2. 役が成立 → 中央ボタンが役名に変化（例: `1 Pair : Elemental Boost`）
3. hand の上部に消費コスト表示（例: `＊ Distory 2cards in hand`）
4. hand 枚数不足の場合 → hover / click 中に `Not Enough Hand` 表示、発動不可
5. ボタンをクリック → エフェクト発動フロー（役によって追加選択操作あり）
6. 発動後 → 自動ターンエンド

#### 追加選択が必要な役
- **2ペア / 3カード / フルハウス**: 相手カードのターゲット選択
  - ボタンが `Choose the card to destory` / `Choose the card to face-down` / `Choose the card to swap between battle & wall` に変化
  - 相手カード選択後 → ボタン `GO!` に変化 → 実行

#### CASTLE MAGIA 使用制約
- 自分のターン中いつでも発動可（発動してもターンは終わらない）
- 同じ効果を**次のターン**は使用不可（ターン跨ぎの使用済みフラグ管理）
- 1 ターンに 1 回のみ（同ターン内での重複発動不可）

### Phase 4 完了チェック
- [ ] 7 種の役判定が正確
- [ ] hand 不足時の `Not Enough Hand` 表示
- [ ] destory 順序（右から）が正確
- [ ] 「次ターン使用不可」フラグの管理
- [ ] 2ペア・3カード・フルハウスのターゲット選択 UI

---

## Phase 5 ── CPU AI

### ゴール
- CPU が合理的に行動するロジック（ランダム → 優先度ベース）

### 実装スコープ

#### 5-A. ランダム CPU（最初に実装）
- 各ターン、可能なアクションをランダムに 1 つ選んで実行
- CASTLE MAGIA はランダムで発動 / しないを決定

#### 5-B. 優先度ロジック（次に追加）
優先度の高い順:
1. 自分の [battle] がなければ wall から補充（必須）
2. 相手 battle カードに対し属性で不利 → `シャドウコントロール` or `インフェルノデストロイ` 発動優先
3. 相手 battle カードに対し属性で有利 → バトル宣言
4. wall に強い役が完成しそう → `3-1`（face up）で役を育てる
5. それ以外 → `3-2`（battle/wall 交換）または hand 整理

### Phase 5 完了チェック
- [ ] CPU がターンをスキップしない（フリーズしない）
- [ ] 明らかに不利なバトルを宣言しない（優先度ロジック導入後）
- [ ] CASTLE MAGIA 発動条件を正しく評価する

---

## Phase 6 ── ローカル環境調整

### ゴール
- `index.html` をそのままブラウザーにドロップしてもゲームを起動できる

### 現状の問題点
- `index.html` は `<script type="module" src="main.js">` を使用しており、
  `main.js` 以下 9 ファイルが `import / export` で連結されている
- ブラウザは file:// プロトコル上の ES Modules を CORS でブロックする
  → ダブルクリックで開いても JS が一切動かない（タイトルボタンが無反応）

### 解決方針: esbuild シングルバンドル（A 案）
1. ビルドコマンド（`upload/` 直下で実行）:
   ```
   npx esbuild main.js --bundle --format=iife --outfile=bundle.js
   ```
2. `index.html` の script タグを差し替え:
   ```html
   <!-- before -->
   <script type="module" src="main.js"></script>
   <!-- after -->
   <script src="bundle.js" defer></script>
   ```
3. 配布物に `bundle.js` を含めれば、`upload/index.html` をブラウザに
   ドラッグ＆ドロップで起動可能になる

### 実装スコープ

#### 6-A. ビルドスクリプト
- `upload/build.bat`（Windows）と `upload/build.sh`（mac/Linux）を用意
- 内容: 上記 esbuild コマンドの呼び出し
- minify は任意（初期はデバッグ容易さ優先でオフ）

#### 6-B. index.html の調整
- `<script type="module" src="main.js">` → `<script src="bundle.js" defer>`
- `type="module"` を外すため `defer` で DOM 読込後実行を担保する

#### 6-C. パス検証
- すべての画像参照が相対パス（`metadeta/...`, `cards/...`）であることを確認
- `style.css` 内の `url(...)` も相対パスであることを確認
- 絶対パス（`/upload/...` 等）が混入していれば修正

#### 6-D. file:// 特有の制限の遵守
今後コードを追加する際の制約として明文化：
- `fetch()` / `XMLHttpRequest` は file:// では動作しない → **使用禁止**
- `localStorage` / `sessionStorage` は origin が `null` 扱いになり、
  別フォルダの HTML と共有されうる → 永続データ保存には不向き
- 動的 `import()` / Web Worker / Service Worker → file:// では原則不可
- データはすべてバンドル内に同梱する（JSON 外部読込もしない）

#### 6-E. 配布物の構成
```
WCW-distrib/
└── upload/
    ├── index.html        ← ダブルクリック対象
    ├── bundle.js         ← ビルド成果物
    ├── style.css
    ├── cards/*.png
    └── metadeta/*.{jpg,png}
```
- `game/*.js` と `main.js` はバンドル後は不要（配布物から省略可）

### 代替案（採用条件付き・現時点では不採用）
| 案 | 採用条件 |
|----|---------|
| 全 JS を手動で 1 ファイル化 | Node / npm を一切使いたくない場合 |
| `import/export` を撤去し複数 `<script>` で読込 | 同上、9 ファイル分の `<script>` を依存順に並べる |
| `start.bat` で `python -m http.server` を起動 | 「ダブルクリックで起動」を緩めて良い場合のみ |

### Phase 6 完了チェック
- [ ] `bundle.js` のビルドコマンドが本ファイルまたは README に明記
- [ ] `upload/index.html` をブラウザにドロップしてタイトル → デッキ構築 → ゲーム画面まで遷移する
- [ ] DevTools コンソールに CORS / module 関連エラーが出ない
- [ ] 全カード画像・背景・熊画像が表示される
- [ ] Chrome / Edge / Firefox の最新版で動作確認
- [ ] file:// で動かない API（fetch 等）が今後追加されないことを 6-D に従って維持

---

## Phase 7 ── スマホブラウザー適応

### ゴール
- スマホブラウザーで WCW を**横向き専用**でプレイ可能にする
- UI 構造（パネル / ゾーン配置）は大きく変えず、入力モデルとレイアウト微調整で対応する
- 既存ロジック（state.js / battle.js / magia.js / cpu.js …）には**手を入れない**

### 設計方針

| 方針 | 内容 |
|------|------|
| 対応向き | **横向き（landscape）のみ**。縦持ち時は「Rotate to landscape」オーバーレイで強制 |
| 入力モデル | **click-and-swap を全デバイス共通で導入**（PC のドラッグは温存し、タップとドラッグが両方使える状態にする） |
| ロジック流用 | 既存の `handleWallDrop` / `action32` / `reorderHand` / `reorderWall` をタップ確定からも呼ぶ（分岐を増やさない） |
| ビューポート | `100vh` → `100dvh` / `100svh` 化（iOS Safari アドレスバー対応） |
| 検証 | DevTools デバイスエミュレーション ＋ 実機（iOS / Android）で 1 ゲーム通し |

### Step 構成（各 Step 完了後に動作確認 → 次 Step へ）

```
Phase 7-A → 基盤（dvh / 縦持ち警告 / touch-action / :hover ガード）
Phase 7-B → 入力モデル切替（click-and-swap、ドラッグは温存）
Phase 7-C → スマホ用レイアウト（landscape メディアクエリ）
Phase 7-D → 実機検証＆微調整
```

各 Step 完了時に Git コミットを区切る：
```
phase7-a-viewport-foundation
phase7-b-click-and-swap
phase7-c-mobile-layout
phase7-d-device-polish
```

---

### Phase 7-A. 基盤

#### スコープ
- `100vh` を `100dvh`（フォールバック `100vh`）に置き換え。iOS Safari の URL バー伸縮による高さズレを解消
- 縦持ち検出オーバーレイを追加：`@media (orientation: portrait) and (pointer: coarse)` で画面全体を覆い「📱↻ Rotate to landscape」表示
- `body` に以下を付与：
  - `touch-action: manipulation`（ダブルタップズーム抑止）
  - `-webkit-touch-callout: none`（長押しメニュー抑止）
  - `user-select: none`（テキスト選択抑止）
- 既存の `:hover` ルールを `@media (hover: hover)` でガードし、タッチデバイスでの「貼り付き hover」を防ぐ

#### 完了チェック
- [ ] スマホで開いて縦 → 横回転で「Rotate to landscape」が消える
- [ ] PC では何も変わらず従来通り動作する
- [ ] iOS Safari でアドレスバー伸縮によるレイアウト崩れがない

---

### Phase 7-B. 入力モデル切替（click-and-swap）

#### スコープ
- `selectionState = { source, index } | null` を `dragState` と並列で導入
- hand / wall / battle のカード `click` ハンドラを拡張：
  - 選択中でない & クリック対象が操作可能カード → `selectionState` にセット、視覚ハイライト
  - 選択中で別の有効ターゲットをクリック → 既存ハンドラ（`handleWallDrop` / `action32` / `reorderHand` / `reorderWall`）を呼ぶ
  - 同じカード再クリック or 無効領域クリック → 選択解除
- 既存の 3-1 Face UP クリック / MAGIA 選択クリックとの優先順位整理：
  - 選択中でない時のみ従来の click 動作を発火
  - 選択中の時は「ターゲット選択」として解釈
- 既存ドラッグハンドラは**温存**（PC ユーザの操作感を壊さない）
- 視覚フィードバック：
  - 選択中カードに `.selected` クラス（黄色アウトライン等）
  - 有効ターゲットに pulse アニメーション（任意）

#### 対応すべき既存ドラッグ操作
1. hand → wall（3-3、表/裏オーバーレイ付き）
2. wall ↔ wall（並び替え）
3. wall → battle（3-2、または battle 空時の必須補充）
4. battle → wall（3-2 逆方向）
5. hand ↔ hand（並び替え）

#### 完了チェック
- [ ] **PC**: 既存ドラッグ操作 5 種が全て従来通り動く
- [ ] **PC**: 同じ操作がクリック 2 回でも実行できる
- [ ] **スマホ DevTools エミュ**: タップで hand→wall、wall↔wall、wall↔battle が動く
- [ ] **スマホ DevTools エミュ**: 3-3 の表/裏オーバーレイがタップで表示・選択できる
- [ ] 選択 → 無効領域タップで選択解除される
- [ ] CASTLE MAGIA の wall 選択・ターゲット選択がタップで動く

---

### Phase 7-C. スマホ用レイアウト

#### スコープ
- `@media (max-width: 900px) and (orientation: landscape)` ブロックを `style.css` に追加
- カードサイズトークン再調整：
  - `--card-h`: `min(20vh, 96px)` 程度
  - `--card-gap`: 縮小
- タップ領域確保：
  - デッキ構築 `＋` `－` ボタンを 44×44px（Apple HIG 推奨）に拡大
  - 中央ボタン群を `min-height: 44px`
  - center bar の `5.5vh` をスマホ用に調整
- `stack-zone`（deck / discard）の最小幅縮小
- `battle-label`（`position: absolute; right: calc(100% + 1vw)`）のはみ出し抑止
- hand 2 行レイアウトの幅再計算

#### 想定対応端末
- iPhone SE 横（667×375）
- iPhone 14 / 15 横（844×390）
- Pixel 7 横（915×412）

#### 完了チェック
- [ ] 上記 3 端末サイズで主要ゾーン（castle / wall / battle / hand / deck / discard）が見切れない
- [ ] タップ操作で誤タップが頻発しない
- [ ] hand 10 枚 2 行が画面内に収まる

---

### Phase 7-D. 実機検証＆微調整

#### スコープ
- ローカル簡易 HTTP サーバ経由で実機からアクセス：
  ```
  cd upload && python -m http.server 8000
  ```
  → スマホから `http://<PC の LAN IP>:8000/` にアクセス
- 実機（手元の iOS / Android）で 1 ゲーム通し
- 出た問題（タップ反応・誤操作・見切れ等）を潰す

#### 完了チェック
- [ ] デッキ構築 → ゲーム開始 → 1 ターン以上のプレイ
- [ ] CASTLE MAGIA を最低 1 種発動
- [ ] バトル宣言 → 勝敗判定 → 結果画面表示
- [ ] iOS Safari / Android Chrome の最新版で完走

---


## ファイル・アセット構成

```
upload/
├── index.html
├── style.css
├── main.js
├── game/
│   ├── state.js        # ゲーム状態管理
│   ├── deck.js         # デッキ構築・シャッフル
│   ├── turn.js         # ターンフロー制御
│   ├── battle.js       # バトル解決・属性相性
│   ├── magia.js        # CASTLE MAGIA 役判定・エフェクト
│   └── cpu.js          # CPU AI
├── cards/              # カード画像 PNG
└── metadeta/           # 背景・熊画像
```

---

## 実装上の注意事項・既知の複雑ポイント

### ルール解釈の注意
- `[release]` は「castle → hand」。手札に加わるのが正しい（discard ではない）
- `destory` 順は「右（または右上）から」。UI で並び替えてから発動する意味がここにある
- `3-3` の release 枚数は **destory されたカードの属性**で決まる（配置するカードの属性ではない）
- バトルの release は**勝者**が行う（castle が減るのは勝者側。castle が 0 になると勝利）
- deck 0 の補填は**引く直前に**行う（補填してから引く）

### UI の注意
- 中央ボタンは 1 つで状態に応じてラベルが変わる（複数ボタンではない）
- wall カードの選択（CASTLE MAGIA 用）は複数同時選択可
- battle に wall カードを置く強制配置（battle が空の場合）はターン開始の最優先処理

### PPTX 資料の誤記（確認済み）
- `WCW-UI-3card.pptx / page1` のボタンが `BUTTLE` → 正しくは `BATTLE`（スペルミス）
- `WCW-UI.pptx / page6` 以降の一部スライドでテキスト欠落 → `WCW_UIUX.md` の記載を優先

---

## 現在のフェーズ

**▶ Phase 1 実装中**

次の指示: `Phase 1 の実装を開始してください。` と伝えてください。
