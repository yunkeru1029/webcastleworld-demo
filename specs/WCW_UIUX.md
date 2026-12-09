# WebCastleWorld UI/UX解説

---

## 前提条件
- WCW_RuleBook.md を読んでからこのファイルを読んでください。このファイルの内容の多くは WCW_RuleBook.md に基づいています。
- 本ファイルはあくまで UI/UX の案の解説であり、完全に従う必要はありません。WCW_RuleBook.md に従い、もっと良い実装方法があった場合は独自の判断で進めてください。
- UI/UXの図解pptxは人間が作成している為、数字やロジックが間違っている場合があります。その際はフィードバックしてください。
- 図解pptxのスライドは全部順番に沿っているわけではない、それぞれ特定のシチュエーションを示している場合がある。

### 図解pptx一覧
- `uiux/WCW-UI.pptx`
- `uiux/WCW-UI-1pair.pptx`
- `uiux/WCW-UI-2pair.pptx`
- `uiux/WCW-UI-3card.pptx`
- `uiux/WCW-UI-Straight.pptx`
- `uiux/WCW-UI-Fullhouse.pptx`
- `uiux/WCW-UI-4card.pptx`
- `uiux/WCW-UI-5card.pptx`

### カードのMetadetaについて
- `upload/cards` に入っているpng画像を使う。

#### カードの裏面
- `upload/cards/back.png`

#### 「光」のカード
- `upload/cards/light-01.png`
- `upload/cards/light-02.png`
- `upload/cards/light-03.png`
- `upload/cards/light-04.png`
- `upload/cards/light-05.png`
- `upload/cards/light-06.png`
- `upload/cards/light-07.png`
- `upload/cards/light-08.png`
- `upload/cards/light-09.png`
- `upload/cards/light-10.png`

#### 「闇」のカード
- `upload/cards/dark-01.png`
- `upload/cards/dark-02.png`
- `upload/cards/dark-03.png`
- `upload/cards/dark-04.png`
- `upload/cards/dark-05.png`
- `upload/cards/dark-06.png`
- `upload/cards/dark-07.png`
- `upload/cards/dark-08.png`
- `upload/cards/dark-09.png`
- `upload/cards/dark-10.png`

#### 「火」のカードlv1
- `upload/cards/fire-lv1-01.png`
- `upload/cards/fire-lv1-02.png`
- `upload/cards/fire-lv1-03.png`
- `upload/cards/fire-lv1-04.png`
- `upload/cards/fire-lv1-05.png`
- `upload/cards/fire-lv1-06.png`
- `upload/cards/fire-lv1-07.png`
- `upload/cards/fire-lv1-08.png`
- `upload/cards/fire-lv1-09.png`
- `upload/cards/fire-lv1-10.png`

#### 「水」のカードlv1
- `upload/cards/water-lv1-01.png`
- `upload/cards/water-lv1-02.png`
- `upload/cards/water-lv1-03.png`
- `upload/cards/water-lv1-04.png`
- `upload/cards/water-lv1-05.png`
- `upload/cards/water-lv1-06.png`
- `upload/cards/water-lv1-07.png`
- `upload/cards/water-lv1-08.png`
- `upload/cards/water-lv1-09.png`
- `upload/cards/water-lv1-10.png`

#### 「草」のカードlv1
- `upload/cards/plant-lv1-01.png`
- `upload/cards/plant-lv1-02.png`
- `upload/cards/plant-lv1-03.png`
- `upload/cards/plant-lv1-04.png`
- `upload/cards/plant-lv1-05.png`
- `upload/cards/plant-lv1-06.png`
- `upload/cards/plant-lv1-07.png`
- `upload/cards/plant-lv1-08.png`
- `upload/cards/plant-lv1-09.png`
- `upload/cards/plant-lv1-10.png`

#### 「火」のカードlv2
- `upload/cards/fire-lv2-01.png`

#### 「水」のカードlv2
- `upload/cards/water-lv2-01.png`
- `upload/cards/water-lv2-02.png`

#### 「草」のカードlv2
- `upload/cards/plant-lv2-01.png`
- `upload/cards/plant-lv2-02.png`
- `upload/cards/plant-lv2-03.png`
- `upload/cards/plant-lv2-04.png`

---

## 基本の流れ：`uiux/WCW-UI.pptx`

### タイトル画面：`uiux/WCW-UI.pptx/page1`
- 「GAME START」押したらデッキ構築へ移る
- 背景画像：`upload/metadeta/BG-10201080.jpg`

### デッキ構築：`uiux/WCW-UI.pptx/page2`
- デッキ構築ルールは「WCW_RuleBook.md -【基本ルール】」を参照
- 初期状態は5属性★1が5枚ずつ合計25枚
- 「＋」「ー」ボタンで枚数を上下調整できますが5枚以下にはならない
- 30枚揃ったら「START」ボタンが薄い灰色から濃い灰色になり、クリック可能になる、クリックしたらゲームスタート
- 選択された枚数に応じて、`upload/cards`から該当するカードを適切に選んで採用する。同じ属性のカードが複数枚の場合はランダムで構わない。例えば火のカード5枚の場合は、01~05一枚ずつでも良いし、08を5枚でも良い。
- 初回プレイにて★2のカードは使用できない

### バトル画面・自身のターン・最初：`uiux/WCW-UI.pptx/page3`
- 対CPUの戦いではプレイヤーが永遠に先手なので「Your Turn」。
- DECK30枚から、CASTLE6枚・WALL5枚・BATTLE1枚・DECK18枚に振り分けられる
- ターン開始時、「WCW_RuleBook.md - 2.カードを1枚引く（必須）」が自動発動し、HANDに1枚入る、DECKが1枚減る。HANDのカードは自分には見えるが相手には見えない。
- 自身ののターン内で、[wall]と[hand]のカードはいつでもドロップで順番を入れ替えできる。自身や相手の何かの発動効果によってカードが[destory]される場合は、いつも右（または右上）から順に[discard]へ移動されるので、事前に[destory]されるカードまたは[destory]される恐れがあるカードをコントロールできる。
- [deck]と[discard]には枚数が表示されている。

### バトル画面・自身のターン・途中：`uiux/WCW-UI.pptx/page4`
- 表になったカードには分かりやすい様に、属性別に3pxのborderが付いている。
- 火：赤
- 水：青
- 草：緑
- 光：黄
- 闇：紫

### バトル画面・自身のターン・途中：`uiux/WCW-UI.pptx/page5`
- この画面を途中のプレイヤーのターンで「WCW_RuleBook.md - 2.カードを1枚引く」が実行された直後とする。
- [wall]の表のカードをクリックすると、カードが暗くなり、チェックマークが付けられる、これは選択されている状態を示す。もう一度クリックすると選択は解除され、暗さとチェックマークは消える。
- [wall]の表のカードをクリックすると、カードが暗くなり、「Face Up」と「Cancel」2つのボタンがカードの上に表示される。
- 「Face Up」をクリックするとそのカードが表になり、「WCW_RuleBook.md - 3-1. [wall] カード1枚を裏から表にする」が実行される。
- 「Cancel」を押すと暗さと二つのボタンが消える。

### バトル画面・自身のターン・途中：`uiux/WCW-UI.pptx/page6`
- [hand]のカードを[wall]にドロップすると、「WCW_RuleBook.md - 3-3. [hand] のカードを [wall] へ出す」が実行される。 [destory] される予定のカードは暗くなる。
- [wall]のカードを[battle]にドロップ、または[battle]のカードを[wall]にドロップすると、「WCW_RuleBook.md - 3-2. [battle] と [wall] のカードを1枚交換」が実行される。
- [wall]のカードが1枚 [destory]されたので、[discard]が1枚増加。

### バトル画面・自身のターン・途中：`uiux/WCW-UI.pptx/page7`
- 真ん中の「GO TO BATTLE」ボタンを押すと、「WCW_RuleBook.md - バトル宣言する： 相手と[battle] のカード同士が乱数生成で勝敗決める」が実行される。
- この際に、プレイヤーは「闇」、相手は「火」、なので乱数生成は「200vs100」で実行される。結果「161vs5」でプレイヤー勝利とする。
- ボタン「GO TO BATTLE」が「You Win!」に変化。逆に負けた場合は「You Loose！」に変化。

### バトル画面・自身のターン・途中：`uiux/WCW-UI.pptx/page8`
- 「You Win!」か「「You Loose！」」をクリックすると次へ進む。ボタンは「Turn End」に変化する。
- 相手が[destory]された[Buttle]カードは 「火」だったので、自身は1枚[release]する。[castle]からカード1枚が[hand]へ行く。

### バトル画面・自身のターン・途中：`uiux/WCW-UI.pptx/page9`
- この画面を「WCW_RuleBook.md - 3-3. [hand] のカードを [wall] へ出す」を実行した画面とする。
- 「3-3」を実行してしまったため、「WCW_RuleBook.md - 3-4. バトル宣言する： 相手と[battle] のカード同士が乱数生成で勝敗決める。」が出来なくなったので、真ん中の「GO TO BATTLE」ボタンが「Turn End」に変化した。
- 「3-1」「3-2」を実行した後も同様である。ターン内で「3-1」「3-2」「3-3」「3-4」何れかを1回しかできない。

### バトル画面・相手のターン：`uiux/WCW-UI.pptx/page10`
- 真ん中のボタンの色が変わり、「WAITING...」となる。

### ゲーム勝利：WCW_Stage.md を参照

### ゲーム敗北：WCW_Stage.md を参照

---

## CASTLE MAGIA の個別UI

### ワンペア ／ エレメンタルブースト：`uiux/WCW-UI-1pair.pptx`
- page1：例として「WCW_RuleBook.md - 3-4. バトル宣言する： 相手と[battle] のカード同士が乱数生成で勝敗決める」直後の状態とする。
- page2：[wall]で「水」カードを2枚選択、ボタンが「1 Pair : Elemental Boost」へ変化、ボタンを押すと page3へ進む。
- page2：同時に[hand]の上部に「＊ Distory 2cards in hand」記載が出現。
- page2：消費として[hand]2枚を[discard]へ送る必要があるので、[hand]の枚数が2枚以下の際に[wall]で発動必要のカードを選択しても、ボタン「1 Pair : Elemental Boost」をhoverまたはclickした期間中に記載が「Not Enough Hand」に変化するだけで、page3へ進まない。
- page3：発動後、[hand]右上から順に2枚減り[discard]へ行き、[deck]から1枚[hand]に入る。その後自分のターンで出来る事が全て終えたので自動的にターンエンドになる。
-

### ツーペア ／ インフェルノデストロイ：`uiux/WCW-UI-2pair.pptx`
- page1：例として「WCW_RuleBook.md - 3-4. バトル宣言する： 相手と[battle] のカード同士が乱数生成で勝敗決める」直後の状態とする。
- page2：[wall]で「水」と「草」カードをそれぞれ2枚選択、ボタンが「2 Pair : Inferno Destroy 」へ変化、ボタンを押すと page3へ進む。
- page2：同時に[hand]の上部に「＊ Distory 3cards in hand」記載が出現。
- page2：消費として[hand]3枚を[discard]へ送る必要があるので、[hand]の枚数が3枚以下の際に[wall]で発動必要のカードを選択しても、ボタン「2 Pair : Inferno Destroy」をhoverまたはclickした期間中に記載が「Not Enough Hand」に変化するだけで、page3へ進まない。
- page3：「2 Pair : Inferno Destroy 」をクリックし、ボタンが「Choose the card to destory」になる。
- page4：相手の[wall]のカードを1枚選択し、ボタンが「GO!」になる。ちなみにこの場合は偶々相手の[battle]にカードはありませんが、[battle]にあるカードを対象にもできる。
- page5：「GO!」を押すとpage4で選択されたカードが[destory]し[discard]へ送られる。消費として自身の[hand]右上から順に3枚減り[discard]へ送られる。その後自分のターンで出来る事が全て終えたので自動的にターンエンドになる。

### スリーカード ／ シャドウコントロール：`uiux/WCW-UI-3card.pptx`
- page1：例として「WCW_RuleBook.md - 2.カードを1枚引く」直後の状態とする。
- page2：[wall]で「水」カードを3枚選択、ボタンが「3 Card : Shadow Control 」へ変化、ボタンを押すと page3へ進む。
- page2：同時に[hand]の上部に「＊ Distory 3cards in hand」記載が出現。
- page2：消費として[hand]3枚を[discard]へ送る必要があるので、[hand]の枚数が3枚以下の際に[wall]で発動必要のカードを選択しても、ボタン「3 Card : Shadow Control」をhoverまたはclickした期間中に記載が「Not Enough Hand」に変化するだけで、page3へ進まない。
- page3：ボタン「3 Card : Shadow Control 」を押すと「Choose the card to face-down 」へ変化。
- page4：相手の[battle]のカードを1枚選択し、ボタンが「GO!」になる。ちなみにこの場合は[wall]のカードを1枚選択しても良い。
- page4：ただし[wall]と[battle]の表になっているカードしか選択できない、裏のカードは選択不可。
- page5：「GO!」を押すとpage4で選択されたカードが裏返される。消費として自身の[hand]右上から順に3枚減り[discard]へ送られる。その後自分のターンで出来る事が全て終えたので自動的にターンエンドになる。

### ストレート ／ ジャイーロ：`uiux/WCW-UI-Straight.pptx`
- page1：例として「WCW_RuleBook.md - 2.カードを1枚引く」直後の状態とする。
- page2：[wall]で「光/闇/火/水/草」全属性のカードをそれぞれ1枚計5枚選択。ボタンが「Straight : Gyro」へ変化、ボタンを押すと page3へ進む。
- page2: 同時に[hand]の上部に「＊ Distory ALL cards in hand」記載が出現。[hand]は何枚でも問題はない。
- page3：「＊ Distory ALL cards in hand」を押すと、自身も相手も[hand]が全て[discard]へ送られる。その後自分のターンで出来る事が全て終えたので自動的にターンエンドになる。

### フルハウス ／ ミシェルバーン：`uiux/WCW-UI-Fullhouse.pptx`
- page1：例として「WCW_RuleBook.md - 2.カードを1枚引く」直後の状態とする。
- page2：[wall]で「火」カードを3枚、「水」カードを2枚選択、ボタンが「Full House : Michel Burn」へ変化、ボタンを押すと page3へ進む。
- page2：同時に[hand]の上部に「＊ Distory 3cards in hand」記載が出現。
- page2：消費として[hand]3枚を[discard]へ送る必要があるので、[hand]の枚数が3枚以下の際に[wall]で発動必要のカードを選択しても、ボタン「Full House : Michel Burn」をhoverまたはclickした期間中に記載が「Not Enough Hand」に変化するだけで、page3へ進まない。
- page3：ボタン「Full House : Michel Burn」を押すと「Choose the card to swap between battle & wall  」へ変化。相手の[battle]が選択された状態になる。
- page4：相手の[wall]のカードを1枚選択。ボタンが「GO!」になる。
- page5：「GO!」を押すと選択された相手の[wall]と[battle]のカードが交換される。消費として自身の[hand]右上から順に3枚減り[discard]へ送られる。その後自分のターンで出来る事が全て終えたので自動的にターンエンドになる。

### 4カード ／ フォーユー：`uiux/WCW-UI-4card.pptx`
- page1：例として「WCW_RuleBook.md - 2.カードを1枚引く」直後の状態とする。
- page2：[wall]で「火」カードを4枚選択、ボタンが「4 Card : For You」へ変化、ボタンを押すと page3へ進む。
- page2：同時に[hand]の上部に「＊ Distory 4cards in hand」記載が出現。
- page2：消費として[hand]4枚を[discard]へ送る必要があるので、[hand]の枚数が4枚以下の際に[wall]で発動必要のカードを選択しても、ボタン「4 Card : For You」をhoverまたはclickした期間中に記載が「Not Enough Hand」に変化するだけで、page3へ進まない。
- page3：消費として自身の[hand]右上から順に4枚減り[discard]へ送られ、相手の[hand]からカード2枚が[castle]へ移動される。その後自分のターンで出来る事が全て終えたので自動的にターンエンドになる。

### 5カード ／ キャッスルビックバン：`uiux/WCW-UI-5card.pptx`
- page1：例として「WCW_RuleBook.md - 2.カードを1枚引く」直後の状態とする。
- page2：[wall]で「火」カードを5枚選択、ボタンが「5card : Castle Big Bang 」へ変化、ボタンを押すと page3へ進む。
- page2：同時に[hand]の上部に「＊ Distory 4cards in hand」記載が出現。
- page2：消費として[hand]4枚を[discard]へ送る必要があるので、[hand]の枚数が4枚以下の際に[wall]で発動必要のカードを選択しても、ボタン「5card : Castle Big Bang」をhoverまたはclickした期間中に記載が「Not Enough Hand」に変化するだけで、page3へ進まない。
- page3：消費として自身の[hand]右上から順に4枚減り[discard]へ送られ、自身の[castle]から3枚[hand]へ移動。その後自分のターンで出来る事が全て終えたので自動的にターンエンドになる。
- 
- 
-

