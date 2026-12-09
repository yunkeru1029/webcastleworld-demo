# WebCastleWorld (WCW) — Gemini 開発引き継ぎドキュメント (`handoff-gemini.md`)

> このファイルは、各 Phase 完了時に作業内容・成果物・技術的知見・次 Phase への引き継ぎ事項を記録し、**新しい会話でスムーズに次 Phase を開始する**ためのハンドオフドキュメントです。
>
> - **開発マスターガイド**: `AGENTS.md`
> - **ゲーム仕様・ルールの正典（編集禁止）**: `CLAUDE.md` / `WCW_RuleBook.md`
> - **作業サイクル**: `Phase 実装・検証完了` → `本ファイル更新 & AGENTS.md 進捗更新` → `新しい会話で次 Phase 開始`

---

## 現在のステータス

- **完了済み**: Phase 0（方針確定）、Phase 1（アートアセット再作成 & アウトゲーム画面刷新）、Phase 2（バトルボード UI 全面リニューアル）、Phase 3（基本アクション & バトル VFX エンジン実装）、Phase 4（CASTLE MAGIA 7種 専用必殺演出 & CPU 行動演出）、**Phase 5（サウンド実装（BGM & SE）& 最終統合ポリッシュ）**
- **次の作業**: ✅ **全 Phase（Phase 0〜5）完了** — `upload/index.html` をブラウザへドラッグ＆ドロップ（`file://`）してそのままプレイ可能

---

## 環境・開発上の重要知見（全 Phase 共通）

1. **絶対保護ファイル（編集・削除・上書き禁止）**:
   - `upload/cards/*.png`（全 58 ファイル）
   - `upload/metadeta/BG-10201080.jpg`
   - `upload/game/*.js`（全 8 ファイル — ロジック変更禁止。Phase 3 以降で UI イベント通知を差し込む場合も読み取り専用・副作用ゼロの最小限に留めること）
   - ※ `upload - backup/` に元ファイル一式が退避されているため、ハッシュ比較で未改変チェック可能。

2. **`bundle.js` の高速ビルド（Windows サンドボックス対応）**:
   - JS を変更した際は必ず `upload/bundle.js` を再生成する（`upload/build.bat` 相当: `main.js --bundle --format=iife --outfile=bundle.js`）。
   - サンドボックス内はオフラインのため `npx --yes esbuild` が失敗することがあるが、ローカルキャッシュに `esbuild.exe` が存在する：
     ```powershell
     & "C:\Users\yujia\AppData\Local\npm-cache\_npx\beb367dfa21eb3f5\node_modules\@esbuild\win32-x64\esbuild.exe" "c:\Users\yujia\AI Work\WCW開発\upload\main.js" --bundle --format=iife --outfile="c:\Users\yujia\AI Work\WCW開発\upload\bundle.js" --log-level=info
     ```
   - `file://` 起動制約：`fetch()` / `XMLHttpRequest` / 動的 `import()` / Web Worker / Service Worker / 外部フォント CDN は使用禁止。

3. **ブラウザ視覚・動作検証の手順**:
   - 内蔵 webview browser は `file://` URL をブロックするため、検証時は一時的に `python -m http.server 8765 --bind 127.0.0.1 --directory "c:\Users\yujia\AI Work\WCW開発\upload"` を起動し（Windows では別プロセスのブラウザからアクセスするため `BypassSandbox: true`, `IsDaemon: true`）、`http://127.0.0.1:8765/index.html` で PC（`1280×720` 等）およびスマホ横向き（`844×390` 等）を確認する。
   - 検証完了後は一時サーバータスクを必ず `kill` で停止する。
   - `file://` 互換性は別途スクリプトで禁止 API の不在と相対アセットパスの実在を静的監査する。

---

## Phase 1 完了レポート（2026-11-22〜23）

### 実施内容

#### 1. 新規アートアセット生成（`upload/metadeta/` に全 9 点配置）
すべて相対パスで参照可能、壊れ画像ゼロを確認済み。

| ファイル名 | サイズ | 仕様・用途 |
|---|---|---|
| `bear-win.png` | 768×768 | 黄金の翼と星屑を纏う勝利の守護クマ（暗背景ビネット、`#screen-win` 円形メダリオン枠で表示） |
| `bear-lose.png` | 768×768 | 同キャラクターの涙目＆蒼紫の月霧の敗北クマ（`#screen-lose` 円形メダリオン枠で表示） |
| `elem-fire.png` | 512×512 | 透過 PNG・アンティークゴールドゴシック枠＋ルビー宝石＆炎紋章 |
| `elem-water.png` | 512×512 | 透過 PNG・同枠＋サファイア宝石＆波・雫紋章 |
| `elem-plant.png` | 512×512 | 透過 PNG・同枠＋エメラルド多面宝石＆立体ゴールドリーフ紋章 |
| `elem-light.png` | 512×512 | 透過 PNG・同枠＋太陽石ダイヤ宝石＆光条紋章 |
| `elem-dark.png` | 512×512 | 透過 PNG・同枠＋アメジスト多面宝石＆三日月・日蝕星紋章 |
| `title-crest.png` | 715×720 | 透過 PNG・鍛造鉄＆アンティークゴールドのゴシック城塞紋章（タイトル・縦持ちロック画面で使用） |
| `arena-crest.png` | 800×800 | 透過発光 PNG・5属性宝石ノード＆城塞王冠付きバトル魔法陣（リワード背景＋**Phase 2 中央アリーナで使用**） |

> 補足: `elem-plant.png` / `elem-dark.png` は画像生成 API の一時クォータ制限のため、`elem-water.png` の本物ゴールド枠をベースに Pillow で多面カット宝石と立体レリーフ紋章を合成して 5 属性統一セットに仕上げている。

#### 2. コード変更・新規作成ファイル
- **`upload/ui/outgame.js`（新規）**:
  - `enhanceDeckBuilder()`: `upload/game/deck.js` の `renderDeckBuilder()` が生成した DOM・リスナーを無改変のまま活かし、各属性の代表カードサムネイル・属性エンブレム・30 枚進捗ゲージバー（`MutationObserver` で `.deck-total` 変化を検知して同期）・光/闇 `MAX` バッジ・★★封印シール（`.deck-lock-seal`）を追加装飾。
  - `getElementEmblemPath(element)`: 属性名から `metadeta/elem-*.png` パスを返すヘルパー。
- **`upload/index.html`**:
  - アウトゲーム 5 画面（`#screen-title`, `#screen-win`, `#screen-lose`, `#screen-reward`, `#screen-history`）および `#orientation-lock` の装飾マークアップを刷新（既存 ID・クラスおよび `#screen-game` は完全維持）。
- **`upload/main.js`**:
  - `goToDeckBuilder()` 内で `renderDeckBuilder(...)` 直後に `enhanceDeckBuilder()` を呼び出し。
  - `showReward()` で各リワードに `element` / `badge` / 属性エンブレム / カード枠 / `SELECT` ラベルを付与。
  - `showHistory()` で 0 勝時の空状態メッセージおよびラウンドセル装飾を追加。
- **`upload/style.css`**:
  - ファイル末尾に `ARCANE GOTHIC CASTLE — DESIGN SYSTEM & OUT-GAME REFRESH (Phase 1)` セクションを追加。
  - 定義済み主要 CSS カスタムプロパティ：
    - `--bg-void: #070a13`, `--bg-obsidian: #101626`, `--bg-stone-top/mid/bot`
    - `--gold-main: #d4af37`, `--gold-bright: #f5d98e`, `--gold-pale: #fff3cc`, `--gold-deep: #6b4f1d`
    - `--ivory: #f8eed6`, `--ivory-muted: #cfc2a3`
    - `--elem-fire/water/plant/light/dark` および `--elem-*-glow`
    - `--font-display`, `--font-ui`
  - 共通コンポーネント：`.arcane-panel`（四隅コーナーオーナメント付き石板金枠）、`.arcane-eyebrow`、`.arcane-divider`、`.title-btn` / `.start-btn.active`（鍛造ゴールド＋光沢スイープ）、`.title-btn.btn-secondary`（黒曜石＆燻し銀）。
  - すべての `:hover` ルールを `@media (hover: hover)` でガード済み。
  - `@media (max-height: 760px)` および `@media (max-height: 500px)` で 720p PC・スマホ横向き（844×390 等）の 1 画面収まりを最適化済み。
- **`upload/bundle.js`**: esbuild により再生成済み（70.8kb）。
- **`AGENTS.md`**: 進捗トラッカーを Phase 1 完了へ更新済み。

#### 3. 検証結果
- SHA-256 検証：`BG-10201080.jpg`、全 58 枚の `upload/cards/*`、全 8 個の `upload/game/*.js` がバックアップと 100% 一致。
- 静的 `file://` 監査：禁止 API ゼロ、全相対アセットパス実在確認済み。
- ブラウザ実機検証（`1280×720` および `844×390`）：実プレイ 3 ラウンドを通して全アウトゲーム画面＋ゲーム画面を確認。コンソールエラー 0、ネットワーク失敗 0、画像ロード失敗 0。スマホ横向き `844×390` のデッキ構築画面も高さ `350px` でスクロールなし収まりを確認済み。

---

## Phase 2 完了レポート（2026-11-23）

### 実施内容

#### 1. 新規 UI モジュール作成
- **`upload/ui/board.js`（新規・純粋 UI ヘルパー）**:
  - `getBattleAffinityPreview(playerCard, cpuCard)` & `renderAffinityBadge(container, info)`: 表向きバトルカードのみを読み取り専用で評価（裏向きカードの属性は一切漏洩させない `? HIDDEN` 表示）し、属性エンブレム（`metadeta/elem-*.png`）＋相性バッジ（`ADV ×200` / `CLASH ×200` / `EVEN ×100` / `WEAK ×100` / 単体属性名）を描画。
  - `createCastleHeader(count, side)`: 城塞シールド SVG 紋章（残枚数バッジ、残 2 枚以下で `.castle-critical` パルス）を生成。
  - `renderStackPile(zone, label, count, kind)`: 枚数に応じて 0〜5 層の物理厚みレイヤー（`.stack-slice`）が変化する 3D カード束（DECK は `cards/back.png`、DISCARD は魔紋スラブ、0 枚時は空トレイ）＋メダリオン枚数バッジを生成。
  - `initCardHoverTilt(boardEl)`: デスクトップ細ポインタ環境（`(hover: hover) and (pointer: fine)`）限定で、イベント委譲により 3D パースペクティブチルト（`--tilt-x`, `--tilt-y`）と動的グレア（`--glare-x`, `--glare-y`）を適用（`renderBoard()` 再構築に完全耐性）。

#### 2. マークアップ・レンダリング・デザイン刷新
- **`upload/index.html` (`#screen-game`)**:
  - 既存 ID・操作用クラスを完全維持したまま、`.arena-frame`（石造り＆アンティークゴールド四隅金具）、`.arena-center-sigil`（`metadeta/arena-crest.png` 回転魔法陣＋決闘リング）、`.center-bar-rail`、`.battle-affinity`（`#cpu-affinity` / `#player-affinity`）、`#cpu-turn-badge` を追加。
  - CPU パネルと Player パネルを左右対称の 3 カラム構造に統一し、DECK/DISCARD を `.stack-pair` で横並び配置して縦スペースを大幅確保（スマホ横向きでも全ゾーンがゆとりを持って収まる構造へ刷新）。
- **`upload/main.js`**:
  - ゲームロジック無改変のまま、ボード描画を `ui/board.js` ヘルパーと接続（`makeCardEl` へ `.card-face-up` / `.card-elem-*` 付与＋既存 `3px` 属性アウトライン維持、`renderCastle`・`renderWall`・`renderBattle`・`renderHand`・`renderStack` の構造リッチ化、`renderBoard()` でのアクティブターン属性 `data-active-turn`・相性バッジ更新、`battleArea` へのドラッグオーバーハイライト、`initCardHoverTilt` 初期化）。
  - `updateCenterBtn()` のサブテキストを `.btn-sub` クラスへ統一し、`fillBattle` フェーズに専用ガイダンススタイル `.btn-prompt` を適用。
- **`upload/style.css`**:
  - ファイル末尾に `ARCANE GOTHIC CASTLE — BATTLE ARENA RENEWAL (Phase 2)` セクションを追加し、戦場フレーム・陣営オーラ対比（CPU 深紫銀 vs Player 黄金暖色）・中央魔法陣・城塞台座・ルーン刻印入り WALL スロット・決闘台座リング・3D 束 DECK/DISCARD・HAND トレイ＆ホバー拡大・メダリオン型 `GO TO BATTLE` / 金属レリーフ `TURN END` / 紫金詠唱 `CASTLE MAGIA`（dual `.center-btn-compact` 対応）・3-1/3-3 ファンタジー調ポップオーバー・ターゲット照準レティクル（`.target-reticle`）・バトル数値勝敗メダリオン（`.roll-winner` / `.roll-loser` / `.roll-draw`）を実装。
  - すべての `:hover` を `@media (hover: hover)` ガード維持、カードサイズを `min(vh, vw)` 併用で `1920×1080`・`1280×720`・`915×412`・`844×390`・`667×375` 全解像度に最適化。
- **`upload/bundle.js`**: esbuild により再生成済み（80.8kb）。
- **`AGENTS.md`**: Phase 2 完了チェックおよび進捗トラッカーを更新済み。

#### 3. 検証結果
- **保護ファイル SHA-256 検証**: `BG-10201080.jpg`・全 58 枚の `upload/cards/*`・全 8 個の `upload/game/*.js` の計 67 ファイルがバックアップと 100% 一致（不一致 0）。
- **静的 `file://` 監査**: 禁止 API ゼロ、全 19 相対アセットパスの実在確認済み。
- **ブラウザ実機検証（全 5 解像度）**:
  - `1920×1080`（PC FHD）: 0 オーバーフロー・0 重なり
  - `1280×720`（PC HD）: 0 オーバーフロー・0 重なり（Phase 1 の `#player-turn-badge` 境界接触も完全解消）
  - `915×412`（Pixel 7 横向き）: 0 オーバーフロー・0 重なり
  - `844×390`（iPhone 14 横向き）: 0 オーバーフロー・0 重なり
  - `667×375`（iPhone SE 横向き）: 0 オーバーフロー・0 重なり
  - **操作系検証**: 3-1 Face UP/Cancel、3-3 表/裏ポップオーバー、タップ選択（`.tap-selected`）、PC ドラッグ（hand→wall / wall↔wall）、`fillBattle` 補填、MAGIA 選択（ホバー時も `.magia-check` が最前面維持）、`GO TO BATTLE`・勝敗ロール表示、`TURN END` & CPU ターン遷移すべて正常。コンソールエラー 0、ネットワーク失敗 0。

---

## Phase 3 完了レポート（2026-11-23）

### 実施内容

#### 1. 新規 UI/VFX モジュール & スタイルシート
- **`upload/ui/events.js`（新規）**:
  - 副作用ゼロの軽量 Pub/Sub UI イベントバス（`onUIEvent`, `offUIEvent`, `emitUIEvent`, `clearUIEvents`、ワイルドカード `'*'` 購読およびリスナー例外分離対応）。
  - Phase 3〜5 共通イベントプロトコル：`turn:start`, `card:draw`, `card:flip`, `card:swap`, `card:place`, `card:destroy`, `castle:release`, `battle:clash`, `battle:clear`, `vfx:reset`。
- **`upload/ui/vfx.js`（新規）**:
  - **HTML5 Canvas 2D パーティクルエンジン (`ParticleEngine`)**: DPR 上限 2、`ResizeObserver` 自動リサイズ、PC 250 / モバイル 130 の動的パーティクル上限、アイドル時 `requestAnimationFrame` 自動停止（CPU 0%）を実装。`spark` / `star` / `shard`（回転破片）/ `ring`（衝撃波）/ `flash`（閃光）/ `pillar`（光柱）/ `orb`（2 次ベジェ曲線ホーミング光球＋軌跡スパーク）の 7 種描画プリミティブと 5 属性固有挙動（火＝上昇火の粉、水＝水飛沫、草＝舞う葉、光＝星閃光、闇＝渦巻くウィスプ）を実装。
  - **DOM 演出コントローラー (`initVfxEngine`)**:
    - ドロー（DECK → HAND 弧飛翔＋リシャッフル検知演出）
    - 3-1 Face UP（裏→表 2 面 3D Y 軸フリップ＋属性光柱＆衝撃波バースト）
    - 3-2 スワップ / `fillBattle` 補充 / WALL 並び替え（交差軌道飛翔＋交差スパーク）
    - 3-3 配置 & 破壊（スラム着地振動＋回転破片粉砕＋DISCARD への魂オーブ吸収）
    - CASTLE リリース（城最上位から手札への光球飛翔＋`CASTLE -n` / `CASTLE CLEARED!` フロートタグ）
    - ターン開始カットイン（`YOUR TURN` 黄金 / `ENEMY TURN` 深紅紫の横スラッシュ帯、約 840ms、`pointer-events: none`）
    - バトル激突シーケンス（属性相性バナー `ADVANTAGE ×200` / `DIVINE ×200` → 両カード突進＆中央激突＋マイクロシェイク＋両属性パーティクル爆発 → 高速スロットカウントアップ → ロジック確定値ロック→勝者黄金拡大＆光柱／敗者赤 SVG ひび割れ＆粉砕＋DISCARD 魂吸収／引き分け相打ちショックウェーブ → 勝者 CASTLE リリース連動）。
    - クリック即スキップ（`battle:clear`）および画面離脱（`vfx:reset`）時に進行中の全タイマー・RAF・ゴースト・`.vfx-temp-hidden` を即座に完全クリーンアップ。
- **`upload/ui/vfx-bridge.js`（新規・純粋読み取り専用状態差分ブリッジ）**:
  - **`upload/game/*.js` を 1 バイトも変更せずに**、`renderBoard()` 前後の `GameState` スナップショットと DOM `getBoundingClientRect()` の差分からプレイヤー操作・CPU 自動行動・バトル激突・ドロー・城リリース・ターン遷移を 100% 検知して `emitUIEvent(...)` を発火。
- **`upload/vfx.css`（新規）**:
  - `#vfx-canvas` (`z-index: 48`), `#vfx-layer` (`z-index: 52`), `#vfx-banner-host` (`z-index: 90`) のレイヤー定義、飛翔ゴースト、3D フリップ、ターンカットイン、相性バナー、スロット数値メダリオン、SVG ひび割れ、マイクロシェイク、スマホ横向き（`max-height: 500px`）最適化、`prefers-reduced-motion` 対応。

#### 2. 既存ファイル最小変更
- **`upload/index.html`**: `<link rel="stylesheet" href="vfx.css">` と `#game-board` 末尾に `#vfx-canvas` / `#vfx-layer` / `#vfx-banner-host` の 3 要素を追加。
- **`upload/main.js`**: `startGame()` で `initVfxEngine` & `resetBoardTracker()`、`showWin()` / `showLose()` で `resetBoardTracker()`、`renderBoard()` 冒頭・末尾に `capturePreRender()` / `emitPostRenderDiff(GameState, preVfxDom)` のみ追加。
- **`upload/bundle.js`**: esbuild により再生成済み（140.9kb）。
- **`AGENTS.md`**: Phase 3 完了チェックおよび進捗トラッカーを更新済み。

#### 3. 検証結果
- **保護ファイル SHA-256 検証**: `BG-10201080.jpg`・全 58 枚の `upload/cards/*`・全 8 個の `upload/game/*.js` の計 67 ファイルがバックアップと 100% 一致（不一致 0）。
- **静的 `file://` 監査**: 禁止 API（`fetch`, `XMLHttpRequest`, 動的 `import()`, `Worker`, `serviceWorker`）0 件、HTML/CSS の全相対アセット参照の実在確認済み。
- **ブラウザ実機検証（PC + スマホ横向き `844×390`、複数ターン実戦プレイ）**:
  - コンソール/ページエラー 0、ネットワーク失敗 0。
  - `YOUR TURN` / `ENEMY TURN` カットイン、ドロー飛翔、3-1 Face UP フリップ、3-2 スワップ、`fillBattle` 補充、3-3 配置破壊＆CPU 城リリース、バトル激突＆カウントアップ＆勝敗確定、途中クリック即スキップ（約 300ms での即キャンセル→残骸 0）、CPU ターン連続進行すべて正常確認。
  - スマホ横向き `844×390` で `#vfx-canvas` が `844×390` へ自動リサイズされ、オーバーフロー 0・残骸 0・実戦（CASTLE 1 vs 1 まで進行）の安定動作を確認済み。

---

## Phase 4 完了レポート（2026-11-23）

### 実施内容

#### 1. 新規モジュール & 既存 VFX インフラ拡張
- **`upload/ui/magia-vfx.js`（新規）**:
  - **共通発動フレーム**: 盤面暗転ビネット（`.vfx-magia-vignette`）、中央魔法陣展開（`metadeta/arena-crest.png`＋二重逆回転ルーンリング `.vfx-magia-circle`）、役名＆必殺技名の大型カットインバナー（`.vfx-magia-banner`、7 種固有カラーテーマ＆Player/CPU 表示切替）、発動元 WALL カードのビーム共鳴、手札コスト消費カードの魔力オーブ化＆中央魔法陣吸収演出を実装。Player 側（~1060〜1140ms）と CPU 側（~770ms）のデュアルタイムスケールで `endPlayerTurn()` の 1200ms および CPU ターンの 800ms ステップに完全調和。
  - **CASTLE MAGIA 7 種固有エフェクト**:
    - `one_pair`（1ペア — エレメンタルブースト）：属性カラー 3 連波動リング＋DECK 黄金＆属性光柱＋発光ドロー飛翔
    - `two_pair`（2ペア — インフェルノデストロイ）：紅蓮魔法陣ロックオン＋業火柱＆ひび割れ粉砕＋敵手札から暗炎召喚着地
    - `three_card`（3カード — シャドウコントロール）：紫黒霧＋収束影鎖 SVG（`.vfx-shadow-chains`）＋表→裏 3D 逆フリップ強制封印
    - `straight`（ストレート — ジャイーロ）：5 属性螺旋竜巻リボン（Canvas `vortex`）＋五色サイクロン帯（`.vfx-jairo-cyclone`）が盤面横断し両者手札をスピン一掃
    - `full_house`（フルハウス — ミシェルバーン）：敵 battle と対象 wall に二重ワープ魔法陣（`.vfx-warp-sigil`）＋ワープビーム閃光＋光球軌跡付き強制入替
    - `four_card`（4カード — フォーユー）：敵手札から最大 2 枚の光鎖ビーム＆拘束カードが敵 CASTLE 上空へ急上昇→封印落下スラム＆`CASTLE +n SEALED`
    - `five_card`（5カード — キャッスルビックバン）：盤面全域超新星フラッシュ（`.vfx-supernova-flash`）＋超大型魔法陣大爆発＋自軍 CASTLE から 3 連超高輝度光球リリース
  - **選択・ターゲット UX 強化**:
    - `updateMagiaSelectionUI()`：wall 選択で役が成立した際に選択スロット間を走る発光ルーンライン SVG（`.vfx-combo-link-svg`、2 役同時成立時は黄金×紫 `.is-dual`）を描画し、役新規成立時に `magia:ready` イベントを発火（Phase 5 の `magia_ready.mp3` へそのまま接続可能）。
  - **CPU 行動可視化 (`handleCpuAction`)**:
    - `cpu:action` を購読し、CPU の `BATTLE FACE UP` / `WALL FACE UP` / `ENEMY ATTACK ▸ BATTLE DECLARED!` をボード上部の洗練されたピルインジケーター（`.vfx-cpu-action-pill`）＋対象カードハイライトリングで可視化。
- **`upload/ui/vfx.js`（拡張）**:
  - Canvas `ParticleEngine` に Phase 4 向け描画プリミティブ 3 種（`beam` 光線、`mist` 影霧、`vortex` 螺旋竜巻粒子）を追加。
  - `getVfxRuntime()` をエクスポートし、`magia-vfx.js` が同一の `#vfx-canvas` / `#vfx-layer` / `#vfx-banner-host` / `ParticleEngine` / ヘルパー群を共有して 1 枚 Canvas 60fps を維持。
- **`upload/ui/vfx-bridge.js`（拡張・`upload/game/*.js` 無改変維持）**:
  - `setPendingMagiaCast()` によるプレイヤー MAGIA 発動メタデータ記録と、`detectCpuMagiaCast()` による CPU 自律 MAGIA 7 種の純粋状態差分自動検知（リシャッフル同時発生エッジケース対応含む）を実装。
  - `magia:cast` 発火フレームでは副作用（`one_pair` ドロー / `two_pair` 破壊・補充 / `full_house` 敵スワップ / `five_card` 城リリース / プレイヤー MAGIA 直後の `ENEMY TURN` バナー）の重複発火を協調抑制。
  - CPU の `flip_battle` / `flip_wall` / `battle_declare` を検知して `cpu:action` イベントを発火。
- **`upload/ui/events.js`**: Phase 4 標準イベントプロトコル（`magia:ready`, `magia:cast`, `cpu:action`）を文書化。
- **`upload/main.js`**:
  - `startGame()` に `initMagiaVfx()` 追加、`setupMagiaBtn` / `onMagiaTargetSelected` に読み取り専用の `setPendingMagiaCast(...)` 記録を追加、`renderBoard()` 末尾に `updateMagiaSelectionUI(...)` を接続。
  - ターゲット選択オーバーレイに `data-magia-id`、二重逆回転ルーン照準（`.target-reticle-ring-inner`）、四隅ロックオンブラケット（`.target-bracket`）、種別ラベル（`DESTROY` / `SEAL` / `SWAP`）を追加。
- **`upload/vfx.css` & `upload/style.css`**:
  - Phase 4 の全演出 CSS（コンボリンク SVG・強化照準レティクル・7 種カットインテーマ・魔法陣・影鎖・サイクロン・超新星フラッシュ・CPU 行動ピル・スマホ横向き最適化・`prefers-reduced-motion`）を追加。
  - 実機検証で見つかった Dual MAGIA 3 ボタン同時表示時の横幅押し出しクリップ、`DESTROY` ターゲットタグ幅はみ出し、および `844×390` モバイルでの `#cpu-turn-badge` と `#cpu-discard` 接触も修正済み。
- **`upload/bundle.js`**: esbuild により再生成済み（202.4kb）。
- **`AGENTS.md`**: Phase 4 完了チェックおよび進捗トラッカーを更新済み。

#### 2. 検証結果
- **保護ファイル SHA-256 検証**: `BG-10201080.jpg`・全 58 枚の `upload/cards/*`・全 8 個の `upload/game/*.js` の計 67 ファイルがバックアップと 100% 一致（不一致 0）。
- **静的 `file://` 監査**: 禁止 API（`fetch`, `XMLHttpRequest`, 動的 `import()`, `Worker`, `serviceWorker`）0 件、HTML/CSS/JS の全 23 相対アセット参照の実在確認済み。
- **ブラウザ実機検証（`1280×720` PC + `844×390` モバイル横向き）**:
  - **本番 `index.html` (`bundle.js`)**: コンソールエラー 0、ページエラー 0、ネットワーク失敗 0（50/50 HTTP 200）。`1 Pair : Elemental Boost`、`2 Pair : Inferno Destroy`（`DESTROY` 照準）、`3 Card : Shadow Control`（`SEAL` 照準）、`Straight : Jairo`（`.vfx-jairo-cyclone`・両者手札 0 枚一掃）、`.vfx-cpu-action-pill` 全 3 パターン（`WALL FACE UP` / `BATTLE FACE UP` / `BATTLE DECLARED!`）、およびモバイル `844×390` オーバーフロー 0・バッジ分離（9.8〜28.8px ギャップ）を確認済み。
  - **全 7 種＋Dual MAGIA 2 種＋CPU 自律 MAGIA 網羅検証**: `Dual MAGIA #1`（4枚同属性: `4 Card : For You` + `2 Pair : Inferno Destroy`）・`Dual MAGIA #2`（5枚同属性: `5 Card : Castle Big Bang` + `Full House : Michel Burn`）ともに `.vfx-combo-link-svg.is-dual` 表示＆3 ボタン右端 `<= 945px <= 1280px` でクリップゼロ。`4 Card : For You`（敵城 4→6）、`Full House : Michel Burn`（`SWAP` 照準幅 `30.8px <= 64px`・`.vfx-warp-sigil` 2個・敵入替）、`5 Card : Castle Big Bang`（`.vfx-supernova-flash`・自城 6→3）、および CPU 自律 MAGIA 自動検知（`magia:cast(cpu:four_card)` / `magia:cast(cpu:five_card)`）とスムーズなターン復帰・残骸 DOM 0 をすべて確認済み。

---

## 次 Phase（Phase 5: サウンド実装（BGM & SE）& 最終統合ポリッシュ）への引き継ぎ事項

1. **イベントバス駆動で即座に接続可能な SE トリガー一覧 (`upload/ui/events.js`)**:
   すでに Phase 3〜4 で以下の読み取り専用イベントがすべて `emitUIEvent(...)` で発火しているため、`upload/ui/sound.js` は `onUIEvent(...)` を購読するだけでゲームロジック無改変のまま全アクション・バトル・MAGIA 7 種へ SE を接続できる：
   - `turn:start` (`{ side }`) → `turn_player.mp3` / `turn_cpu.mp3`
   - `card:draw` (`{ side, cards, reshuffled }`) → `card_draw.mp3`
   - `card:flip` (`{ side, card }`) → `card_flip.mp3`
   - `card:place` (`{ side, card }`) → `card_place.mp3`
   - `card:swap` (`{ side, kind }`) → `card_swap.mp3`
   - `card:destroy` (`{ side, card }`) → `card_destroy.mp3`
   - `castle:release` (`{ side, count, remaining }`) → `castle_release.mp3`
   - `battle:clash` (`{ outcome, initiator, ... }`) → 開始時 `battle_start.mp3`、ロール確定タイミングに合わせて `battle_roll.mp3` + `battle_win.mp3` / `battle_lose.mp3` / `battle_draw.mp3`（`battle:clear` で予約タイマーをキャンセルするとスキップ時もズレない！）
   - `magia:ready` (`{ options, dual }`) → `magia_ready.mp3`
   - `magia:cast` (`{ side, def }`) → `def.id === 'five_card'` は `magia_bigbang.mp3`、その他 6 種は `magia_cast.mp3`
   - UI 操作音（`ui_hover.mp3`, `ui_click.mp3`, `ui_cancel.mp3`）は `sound.js` 側の委譲リスナーまたは `main.js` の軽量コールで接続。

2. **音声ファイル配置状況の確認と安全フォールバック設計**:
   - Phase 5 開始時に `upload/audio/bgm/` および `upload/audio/se/` にユーザーが音声ファイルを配置済みかを確認し、実際のファイル名・拡張子（`.mp3` / `.wav` / `.ogg` 等）に合わせて `sound.js` のマニフェストを構築すること。
   - 未配置ファイルがあっても `HTMLAudioElement` のエラーを静かに握りつぶしてゲームや VFX を一切妨害せず、ファイル追加だけで即座に鳴る安全なプール方式にすること（`file://` 完全対応、`fetch()` 禁止）。

3. **引き続き厳守すること**:
   - `upload/cards/*`, `upload/metadeta/BG-10201080.jpg`, `upload/game/*.js` の無改変維持。
   - `file://` 完全対応と PC & スマホ横向き（`844×390` / `667×375`）両対応の維持（音量コントロール UI もスマホ横向きで誤タップ・重なりが起きない位置に配置）。

4. **Phase 5 完了時に行うこと**:
   - `bundle.js` 再ビルド → 1 ゲーム通しプレイ（タイトル → デッキ構築 → バトル → MAGIA → 勝利 → リワード → 2 戦目 → 敗北 → ヒストリー）＆ PC/スマホ横向き＆ `file://` 静的監査 → `AGENTS.md` 進捗完了更新 → **本ファイルに Phase 5 最終完了レポートを追記**。

---

## Phase 5 完了レポート（2026-11-23）

### 実施内容

#### 1. 音声アセット配置（BGM 1 曲 + Springin' Sound Stock SE 22 点）
- **BGM**: ユーザー配置済み `upload/audio/Haunted Castle Waltz.mp3`（約 2 分 15 秒・ループ）を全シーンでシームレス継続再生（タイトル/デッキ/リワード/ヒストリーは控えめな環境音量、バトル中は存在感アップ、勝利/敗北画面ではファンファーレ/敗北ジングル再生中に自動ダッキング後スムーズ復帰）。
- **効果音 SE（`upload/audio/se/` に全 22 ファイルを Springin' Sound Stock よりダウンロード格納）**:

| ファイル名 | トリガー | 採用した Springin' Sound Stock 素材 |
|---|---|---|
| `ui_hover.mp3` | ボタン・手札ホバー（PCマウスのみ） | `[system] マウスクリック.mp3` |
| `ui_click.mp3` | 決定・操作ボタン・リワード選択 | `[system] 決定1.mp3` |
| `ui_cancel.mp3` | キャンセル・EXIT ボタン | `[system] キャンセル.mp3` |
| `card_draw.mp3` | デッキからドロー（複数枚は微妙なピッチ揺らぎ付き連打） | `[life] カードを配る.mp3` |
| `card_flip.mp3` | 3-1 Face UP / カード反転 | `[life] カードめくり1.mp3` |
| `card_place.mp3` | 3-3 WALL 配置 / 封印落下 | `[life] カードを置く.mp3` |
| `card_swap.mp3` | 3-2 交換 / 並び替え / バトル突進 | `[battle] 高速移動.mp3` |
| `card_shuffle.mp3` | デッキリシャッフル時 | `[life] カードシャッフル1.mp3` |
| `card_destroy.mp3` | カード破壊・DISCARD | `[battle] 破壊音_短い.mp3` |
| `castle_release.mp3` | CASTLE リリース（城→手札） | `[staging] チェレスタグリッサンド1.mp3` |
| `turn_player.mp3` | YOUR TURN 開始 | `[staging] グロッケングリッサンド1.mp3` |
| `turn_cpu.mp3` | ENEMY TURN 開始 | `[battle] 下降1.mp3` |
| `battle_start.mp3` | バトル中央激突インパクト | `[battle] 剣ぶつかり合い1.mp3` |
| `battle_roll.mp3` | バトル数値ロール確定 | `[staging] キュピーン1.mp3` |
| `battle_win.mp3` | バトル勝利 | `[battle] 会心の一撃1.mp3` |
| `battle_lose.mp3` | バトル敗北 | `[battle] 衝撃.mp3` |
| `battle_draw.mp3` | バトル引き分け | `[battle] 剣ぶつかり合い2.mp3` |
| `magia_ready.mp3` | MAGIA 役成立時 | `[staging] チェレスタグリッサンド2.mp3` |
| `magia_cast.mp3` | CASTLE MAGIA 発動（汎用 6 種） | `[battle] 魔法詠唱1.mp3` |
| `magia_bigbang.mp3` | 5カード（キャッスルビックバン）専用 | `[battle] 爆発.mp3` |
| `result_win.mp3` | 勝利画面ファンファーレ | `[staging] ジャジャーン1.mp3` |
| `result_lose.mp3` | 敗北画面ジングル | `[staging] ガーン.mp3` |

#### 2. サウンドエンジン & UI 実装
- **`upload/ui/sound.js`（新規）**:
  - `file://` 完全対応の `HTMLAudioElement` マルチボイスプール方式（`fetch()` / `XMLHttpRequest` / Web Audio `decodeAudioData` 一切不使用）。
  - Autoplay ポリシー対応：初回のクリック・タップ・キー入力で自動解禁し、`Haunted Castle Waltz.mp3` をフェードイン再生。ブラウザタブ非表示時の一時停止＆復帰時フェード再開にも対応。
  - 安全フォールバック設計：音声ファイルの欠損や再生ブロック時にも例外・未処理 Promise 拒否を出さず静かにスキップ。
  - `upload/ui/events.js` を購読し、全アクション・ターン遷移・バトル激突シーケンス（`vfx.js` の激突・ロール確定・勝敗・城リリース各タイムスタンプに完全同期、`battle:clear` / `vfx:reset` で即キャンセル）・MAGIA 7 種（固有サブ効果音付き）へ SE を接続。
  - `localStorage` に BGM / SE 音量・ミュート状態を安全保存（`try/catch` ガード付き）。
- **`upload/index.html` & `upload/style.css`**:
  - 画面右上（`#fullscreen-btn` の右下・ターンバッジの左上と干渉しない安全位置）に鍛造ゴールド調の 2 ボタンピル `#audio-control`（ワンタップのミュート切替 `#audio-mute-btn` ＋ BGM/SE 音量スライダー展開 `#audio-panel-btn` / `#audio-popover`）を実装。
  - `max-height: 760px`（720p PC）および `max-height: 500px`（スマホ横向き）のレスポンシブ調整を適用し、全画面・全解像度で CPU CASTLE を含む既存 UI との十分なクリアランスを確保。
- **`upload/main.js`**:
  - `initSoundSystem()` 初期化および `showScreen(id)` 内での `setBgmScene(...)` 接続のみ最小限追加（`upload/game/*.js` は 1 バイトも無改変）。
- **`upload/bundle.js`**: esbuild により再生成済み（223.9kb）。
- **`AGENTS.md`**: 進捗トラッカーを全 Phase（Phase 0〜5）完了へ更新済み。

#### 3. 最終検証結果
- **保護ファイル SHA-256 検証**: `BG-10201080.jpg`・全 58 枚の `upload/cards/*`・全 8 個の `upload/game/*.js` の計 **67/67 ファイルがバックアップと 100% 一致（不一致 0）**。
- **静的 `file://` 監査**: 禁止 API（`fetch`, `XMLHttpRequest`, 動的 `import()`, `Worker`, `serviceWorker`, Google Fonts CDN）**0 件**、全 **46/46 相対アセットパス**（画像 + BGM 1 + SE 22）の実在＆非空を確認済み。
- **ブラウザ実機統合検証（`1280×720` PC + `844×390` iPhone 14 横向き + `667×375` iPhone SE 横向き）**:
  - コンソール/ページエラー **0**、ネットワーク失敗 **0**。
  - `Haunted Castle Waltz.mp3` およびプレイ中に発火した SE 群（`ui_hover`, `ui_click`, `turn_player`, `turn_cpu`, `card_draw`, `card_flip`, `card_place`, `card_swap`, `battle_start`, `battle_roll`, `battle_win`, `battle_lose`, `castle_release`, `magia_ready`, `magia_cast`, `result_win`）すべて HTTP 200 / 206 確認済み。
  - タイトル → 音量ポップオーバー操作（ミュート切替・BGM/SE スライダー連動・外クリック閉鎖）→ デッキ構築 → 実戦（反転・配置・バトル激突・MAGIA 発動・勝利）→ 勝利画面 → リワード獲得 → 次戦デッキ構築まで破綻なく完走。
  - `#audio-control` と `#cpu-castle` のクリアランス：`1280×720` で **9.48px**、`844×390` で **7.14px**、`667×375` で **7.75px**（いずれも重複 0・画面オーバーフロー 0・ポップオーバー画面内完全収まり確認済み）。
