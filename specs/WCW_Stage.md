# WebCastleWorld カードゲーム 追加ルール

---

## 【本追加ルールについて】
- デジタルゲームのみに存在する、ゲーム勝利した際に点数計上に関する仕様を記載しています。
- UI/UXは、`uiux/WCW-UI-Stage.pdf`を参照

## 【全体的の流れ】
- 1.ゲーム勝利画面：`uiux/WCW-UI-Stage.pdf/page1`
- 2.報酬選択画面：`uiux/WCW-UI-Stage.pdf/page2`
- 3.ゲーム敗北画面：`uiux/WCW-UI-Stage.pdf/page3`
- 4.戦歴集計画面：`uiux/WCW-UI-Stage.pdf/page4~5`

### ゲーム勝利画面
- 参照UI：`uiux/WCW-UI-Stage.pdf/page1`
- コンテンツ：熊、Total Score、ボタン NEXT GAME、ボタン EXIT 
- 熊の画像：`upload/metadeta/bear-win.png`
- Score：ゲーム勝利した際に、相手の[castle]に残ったカード枚数を点数とする
- Total Score：2回目の勝利以降、今回のScoreと以前のScoreが累計して、Total Score としてゲーム勝利画面に表示。
- ボタン NEXT GAME：「NEXT GAME」ボタンを押すと、「報酬選択画面」へ遷移する
- ボタン EXIT：「戦歴集計画面」へ遷移する。

### 報酬選択画面
- 参照UI：`uiux/WCW-UI-Stage.pdf/page2`
- 報酬が三つ、カードとして3つ並んでいる
- 3つのうち1つを選択すると、次の戦いの「デッキ構築画面 `uiux/WCW-UI.pptx/page2`」へ遷移する

#### 左：Get ★★ Card
- lv2のカードを1枚解禁、解放されるカードはここで表示される
- 次の戦いのデッキ構築画面で二行目の該当する「火★★/水★★/草★★/」の部分が使用できるようになる
- 勿論「火★★/水★★/草★★/」の追加できる枚数は解放されたlv2カードの枚数に依存する
- `upload/cards`にあるlv2のカードが全て追加されたら、この選択肢は報酬選択画面から消える

#### 中：Light+1
- 次の戦いのデッキ構築画面で光の枚数上限が1枚上がる
- 初期は5、最終上限は10、10に達した以降この選択肢は報酬選択画面から消える

#### 右：Dark+1
- 次の戦いのデッキ構築画面で闇の枚数上限が1枚上がる
- 初期は5、最終上限は10、10に達した以降この選択肢は報酬選択画面から消える

#### 報酬選択画面を飛ばすパターン
- 下記3つ条件を全て満たした場合、「ゲーム勝利画面」の「NEXT GAME」は「報酬選択画面」へ遷移せず、直接次の戦いの「デッキ構築画面 `uiux/WCW-UI.pptx/page2`」へ遷移する
- 1.`upload/cards`にあるlv2のカードが全て追加された
- 2.光カードの枚数上限が10まで解放された
- 3.闇カードの枚数上限が10まで解放された

### ゲーム敗北画面
- 参照UI：`uiux/WCW-UI-Stage.pdf/page3`
- コンテンツ：熊、Total Score、ボタン EXIT & VIEW SCORE
- 熊の画像：`upload/metadeta/bear-lose.png`
- ボタン EXIT & VIEW SCORE：「戦歴集計画面」へ遷移する。

### 戦歴集計画面
- 参照UI：`uiux/WCW-UI-Stage.pdf/page4`、`uiux/WCW-UI-Stage.pdf/page5`
- コンテンツ：Total Score、勝利した各戦闘の個別score
- ボタン SHARE：Xへシェアする
- ボタン EXIT：ゲームを最初から開始する、タイトル画面：`uiux/WCW-UI.pptx/page1`へ遷移。

#### Share内容（Xへの投稿内容）

【Web Castle World】Web版を遊びました！
最終得点：○○
あなたもやってみよう！#webcastleworld

↓ ここからプレイ
https://game.webcastleworld.com