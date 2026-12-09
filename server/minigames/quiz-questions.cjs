const { cards } = require('./prompt-cards.cjs');

const byId = new Map(cards.map(card => [card.id, card]));
const quote = name => '「' + name + '」';
const containsAll = (card, clues) => clues.every(clue => card.rule.includes(clue.normalize('NFKC')));
const question = (label, prompt, answer, subject, aliases = []) => ({ label, prompt, answer, subject, aliases });

function cardQuestions(label, entries) {
  return entries.flatMap(([id, text, answer, clues, aliases = []]) => {
    const card = byId.get(id);
    return card && containsAll(card, clues)
      ? [question(label, typeof text === 'function' ? text(quote(card.name)) : text, answer || card.name, id, aliases)]
      : [];
  });
}

function ruleScenarios(label, entries) {
  return entries.map(([subject, prompt, answer, aliases]) => question(label, prompt, answer, subject, aliases));
}

const cardClues = [
  ['physical_sky', 'お互いに自分のターンに1回使える。自分の出席者を空きマスへ移動させるこの環境カードは？', null,
    ['お互いのプレイヤー', '自分のターンに1回', '移動させる']],
  ['mini_test_star', '移動すると、能力を持たない自分と同名の学生を呼び出す。この学生のカード名は？', null,
    ['このカードが移動したとき', '能力を持たない「ミニテストスター」']],
  ['hapa_english', '相手の手札にいる出席者カードに2ダメージを与える。対象は出席するまで公開されない。この持ち物は？', null,
    ['相手の手札にある', '2ダメージ', '出席するまでお互いに公開しない']],
  ['sudoku_queen', '移動先が1行目なら味方を強化し、3行目なら気力を回復する。足軽を持つこの学生は？', null,
    ['足軽を持つ', '1行目に移動したとき', '体力を+1', '3行目に移動したとき', '気力を1回復'], ['数独女王', 'スウドクイーン']],
  ['chugidesu', '手札から出席するには2枚以上の融合が必要。出席すると隣の席に「爆発する学生」を呼べる。この学生は？', null,
    ['2枚以上融合した後にのみ', '左右に隣接する', '「爆発する学生」']],
  ['aggro_student', '出席中、対応する相手の席マスにどのカードも出席できなくなる。戦意1のこの学生は？', null,
    ['出席している相手の講義室の席', 'どのカードも出席できない']],
  ['quick_quiz_tournament', '自分の講義室で横一列のビンゴを作ると、成立させた出席者の体力が1上がる。この環境カードは？', null,
    ['ビンゴが成立したとき', '横一列:そのビンゴを成立させた出席者の体力を+1']],
  ['yocchan', '手札にいる間、自分が持ち物を使うたびに攻撃力と体力が1ずつ上がる。この学生は？', null,
    ['手札にあるかぎり', '持ち物カードを使うたび', '攻撃力と体力を+1']],
  ['france_asakura', '出席したときに環境マスのカードを破壊する。破壊できると攻撃力が2上がる。この教師は？', null,
    ['環境マスにあるカードを破壊', '攻撃力を+2']],
  ['past_campus', '自分のターン終了時に手札が3枚以下なら、5枚になるまで引ける。この効果がお互いに働く環境カードは？', null,
    ['各プレイヤーは自分のターン終了時', '手札が3枚以下', '手札が5枚になるまで']],
  ['earphones', '装備した出席者が講義の効果を受けなくなる。この持ち物は？', null,
    ['装備者は講義の効果を受けない']],
  ['pro_k', '手札から教卓マスに出席すると「咆哮」を生成し、1行目の両端に「TA」を呼ぶ。この教師は？', null,
    ['手札から教卓マスに出席させたとき', '「咆哮」1枚を生成', '1行1列と1行3列に「TA」']],
  ['illness', '装備者の攻撃力を下げる。装備者の持ち主のターン終了時に、さらに弱らせるか同じ講義室に広がる。この持ち物は？', null,
    ['装備者の攻撃力を-1', '2つの効果から1つをランダム', '装備者と同じ講義室']],
  ['wet_meal_ticket', '使うとカードを1枚引く。手札に置いたまま自分のターン開始を3回迎えると「乾いた食券」になる。この持ち物は？', null,
    ['カードを1枚引く', '自分のターン開始を3回', '「乾いた食券」にする']]
];
const cardIdentity = cardQuestions('効果からカードを当てる', cardClues.filter(([id,,, clues]) => {
  const matches = cards.filter(card => containsAll(card, clues));
  return matches.length === 1 && matches[0].id === id;
}));

const resolution = cardQuestions('使うとどうなる？', [
  ['onigiri_draw', name => name + 'を使った。デッキに十分カードがあるとき、何枚引く？', '2', ['カードを2枚引き', '気力を2回復']],
  ['hapa_english', name => name + 'で体力が0になった出席者カードはどこに残る？', '手札', ['体力が0になっても手札に残る'], ['相手の手札', '持ち主の手札']],
  ['red_happi', name => name + 'を装備すると、装備者の攻撃力は何上がる？', '2', ['出席者の攻撃力を+2']],
  ['male_highball', name => name + 'で手札を校外エリアへ送った。指名した相手の出席者に何ダメージ？', '4', ['校外エリアへ送る', '4ダメージ']],
  ['female_highball', name => name + 'で手札を校外エリアへ送った。自分の気力を何回復する？', '2', ['校外エリアへ送る', '気力を2回復']],
  ['go_home', name => name + 'で指名した自分の学生はどこに戻る？', '手札', ['自分の学生1人を指名', 'そのカードを手札に戻す'], ['自分の手札']],
  ['france_asakura', name => name + 'が出席し、環境カードの破壊に成功した。攻撃力は何上がる？', '2', ['環境マスにあるカードを破壊', '攻撃力を+2']],
  ['illegal_cafeteria', name => name + 'で選んだ「食堂」の戦意は、いくつ下がる？', '1', ['「食堂」1枚', '戦意を-1']],
  ['quick_quiz_tournament', name => '環境が' + name + 'のとき、縦一列のビンゴを成立させた出席者は、攻撃力と体力のどちらが上がる？', '攻撃力',
    ['縦一列:そのビンゴを成立させた出席者の攻撃力を+1']],
  ['yocchan', name => name + 'が手札にある。ほかの効果を考えず持ち物を3回使った場合、このカードの攻撃力は合計で何上がる？', '3',
    ['手札にあるかぎり', '持ち物カードを使うたび', '攻撃力と体力を+1']],
  ['confucius_says', name => name + 'でタイプを宣言したあと、デッキの上から何枚公開する？', '3', ['デッキの上から3枚を公開']],
  ['sudoku_queen', name => name + 'が別の行から3行目に移動した。自分の気力を何回復する？', '1', ['3行目に移動したとき、自分の気力を1回復']]
]);

const conditions = cardQuestions('条件で変わる効果', [
  ['pinige', name => '単位を取得済み。' + name + 'を使ったら、4つの効果からいくつ選ぶ？', '3', ['単位取得済みなら、2つではなく3つ']],
  ['long_sleeve_student', name => name + 'に単位取得の効果だけがかかった。体力は通常より何上がる？', '3', ['単位取得済みなら', '体力は+3される']],
  ['chugidesu', name => name + 'に手札のカードを先に融合する。手札から出席させるには最低何枚必要？', '2', ['2枚以上融合した後にのみ']],
  ['past_campus', name => '環境が' + name + 'で、自分のターン終了時の手札は3枚。デッキに十分カードがあれば手札が何枚になるまで引く？', '5',
    ['ターン終了時、手札が3枚以下なら', '手札が5枚になるまで']],
  ['amphisbaena_sofa', name => '自分の戦意が8あるときに' + name + 'を使った。2つの効果のうち、いくつ使う？', '2',
    ['自分の戦意が8以上', '2つすべての効果']],
  ['physical_sky', name => '環境が' + name + 'のとき、1人のプレイヤーが自分のターンに効果を使えるのは何回？', '1',
    ['自分のターンに1回、自分の出席者1人']],
  ['dark_yuta', name => name + 'が同時につけられる装備カードは、最大何枚？', '2', ['装備カードを2枚までつけられる']]
]);

function fusionQuestions() {
  const combinations = new Map();
  for (const id of ['ruler', 'fusion_uma', 'fusion_maibo', 'fusion_bone', 'fusion_where']) {
    const card = byId.get(id);
    if (!card) continue;
    for (const [, material, product] of card.rule.matchAll(/「([^」]+)」と融合(?:して|し、)「([^」]+)」/g)) {
      const names = [card.name, material].sort();
      const key = JSON.stringify(names);
      const entry = combinations.get(key) || { names, products: new Set() };
      entry.products.add(product);
      combinations.set(key, entry);
    }
  }
  return [...combinations.values()].filter(entry => entry.products.size === 1)
    .map(({ names, products }) => {
      const answer = [...products][0];
      return question('融合・進化の組み合わせ', names.map(quote).join('と') + 'を融合した結果、できるカードは？',
        answer, 'fusion:' + names.join('+'));
    });
}

const combinations = [
  ...fusionQuestions(),
  ...cardQuestions('融合・進化の組み合わせ', [
    ['dark_yuta', name => '通常の進化で' + name + 'になるとき、進化元に使うカードは？', 'U太', ['進化:「U太」']],
    ['wet_meal_ticket', name => '手札の' + name + 'が、自分のターン開始を3回迎えると何に変わる？', '乾いた食券', ['を「乾いた食券」にする']]
  ])
];

const generated = cardQuestions('効果で登場するカード', [
  ['pro_k', name => name + 'を手札から教卓マスに出席させた。まず手札に生成されるカードは？', '咆哮', ['「咆哮」1枚を生成']],
  ['dark_yuta', name => name + 'が進化したとき、自分の手札に生成されるカードは？', 'U太', ['進化したとき、「U太」1枚を手札に生成']],
  ['mini_test_star', name => name + 'が移動したとき、能力を持たない何というカードが空き席マスに出席する？', 'ミニテストスター',
    ['能力を持たない「ミニテストスター」']],
  ['night_pool', name => '環境が' + name + 'のとき、ターンを終えたプレイヤーの空き席に出席するカードは？', '単細胞生物',
    ['「単細胞生物」1人をランダムに出席']],
  ['habayose', name => name + 'を使い、追加で戦意3を消費した。進化元を使わずに手札から出席させられるカードは？', '裏U太',
    ['さらに戦意3を消費', '「裏U太」1枚を選んでもよい', '進化元を必要とせず']],
  ['tomoyo_mou', name => name + 'を使った。効果で自分の席マスに出席するカードは？', '爆発する学生', ['「爆発する学生」を2人出席']]
]);

const ruleQuestions = [
  question('盤面と基本ルール', '通常対戦で、片方の講義室の席マスは全部でいくつ？ 教卓マスは数えない。', '9', 'seats'),
  question('盤面と基本ルール', '環境カードを置く専用のマスを何という？', '環境マス', 'environment-slot', ['環境枠']),
  question('盤面と基本ルール', '通常対戦で、0になると敗北するプレイヤーの数値を何という？', '気力', 'life'),
  question('盤面と基本ルール', '通常対戦で、手札からカードを使うときに支払う数値は何？', '戦意', 'will'),
  question('盤面と基本ルール', '対戦中、点数がいくつになると単位を取得する？', '10', 'points')
];

const vocabulary = [
  ['足軽', '行動権を使わず、自分のターンに1回だけ空きマスへ移動できる能力は？'],
  ['提出', 'カードを使ったときや、効果で手札から校外エリアへ送られたときなどに働く能力は？'],
  ['陽気', '出席したターンから相手の出席者を攻撃できる能力は？ 相手本体への攻撃には使えない。'],
  ['超陽気', '出席したターンから相手本体にも攻撃できる能力は？'],
  ['超注目', '相手の攻撃と効果の対象を、この出席者に限定する能力は？'],
  ['眠気', '攻撃時にコインを投げ、裏なら攻撃が失敗する能力は？'],
  ['高負荷', '手札に残るとターン終了時に気力に2ダメージ。効果で校外エリアへ送れない状態は？'],
  ['超吸血', '攻撃で与えたダメージに応じて、自分の気力を回復する能力は？'],
  ['講義', '教卓マスの教師が通常攻撃の代わりに行い、相手の対象にダメージを与える行動は？'],
  ['マリガン', '対戦前に、最初の手札から選んだカードを引き直す操作は？'],
  ['遅刻', '手札から使ったあと、指定された回数の自分のターンを待ってから出席する能力は？']
].map(([answer, prompt]) => question('能力・用語を答える', prompt, answer, 'term:' + answer, ['[' + answer + ']']));

const effectOrder = [
  ...ruleScenarios('どっちが先？', [
    ['load-vs-cafeteria', 'ターン終了時、手札の［負荷］のダメージと「食堂」の回復はどちらが先？', '負荷', ['［負荷］', '負荷のダメージ', 'ダメージ']],
    ['illness-vs-lecturer', '同じターン終了時に「病」と「かき揚げ教師」の回復が発動する。先に処理するカードは？', '病'],
    ['composure-vs-cafeteria', '出席者の［余裕］と環境の「食堂」。自分のターン終了時に先に回復するのはどちら？', '余裕', ['［余裕］', '出席者', '体力']],
    ['cafeteria-vs-point', '自分のターン終了時に「食堂」の回復と［点数］の1点獲得が両方発動する。先の効果は？', '食堂', ['食堂の回復', '回復']],
    ['opening-order', '対戦前、先攻・後攻を決めるコイントスとマリガンはどちらが先？', 'コイントス', ['先攻・後攻の決定', '先攻後攻の決定']],
    ['mulligan-shuffle', 'マリガンで選んだ手札をデッキに戻した。引き直す直前にデッキに対して何をする？', 'シャッフル', ['シャッフルする', '混ぜる']]
  ]),
  ...cardQuestions('どっちが先？', [
    ['pinige', name => name + 'で2番と4番を選んだ。先に処理するのは何番？', '2', ['選んだ効果を番号順に行う']],
    ['amphisbaena_sofa', name => name + 'の1番で出席者を2人破壊した直後、ダメージを受けるのは自分と相手のどちら？', '自分',
      ['相手の出席者2人を指名', 'その後、自分の気力に4ダメージ'], ['自分の気力', '自分本体']]
  ])
];

const cardChoices = [
  ['chameleon', 'red_happi', 'U太の体力を上げたい。どちらを装備する？', ['出席者の体力を+2'], ['出席者の攻撃力を+2']],
  ['male_highball', 'female_highball', '手札を1枚捨てて、相手の出席者に4ダメージを与えたい。どちらを使う？', ['4ダメージ'], ['気力を2回復']],
  ['earphones', 'padlock', '味方の攻撃を続けながら、相手の講義からその出席者を守りたい。どちらを装備する？',
    ['装備者は講義の効果を受けない'], ['攻撃と講義と進化を行えず']],
  ['shukii', 'footkiri', '手札を1枚校外エリアへ送り、デッキから進化カードを引く効果があるのはどちら？',
    ['進化カード1枚をランダムに選んで引く'], ['[提出]を持つカードか「万豚記」']],
  ['wonton_ki', 'past_campus', 'ターン終了時に自分の手札を1枚校外エリアへ送りたい。どちらの環境を使う？',
    ['自分の手札1枚を選び、校外エリアへ送ってもよい'], ['手札が5枚になるまで']],
  ['go_home', 'physical_sky', '自分の学生を、講義室から手札へ戻したい。どちらを使う？', ['そのカードを手札に戻す'], ['空きマスを1つ選び、そこに移動させる']],
  ['shogi_duel_field', 'cafeteria', '双方の最大気力を、それぞれのターン終了時に下げる環境はどちら？', ['そのプレイヤーの最大気力を2減らす'], ['自分の気力を1回復']],
  ['questioning_lecturer', 'lightning_n', '相手の席マスにいる出席者を相手の教卓マスへ移したい。どちらを出席させる？',
    ['相手の席マスにいる', '相手の教卓マスへ移動させる'], ['「定規」1枚を生成']],
  ['past_campus', 'night_pool', 'ターン終了時に残り少ない手札をデッキから補充したい。どちらの環境を使う？',
    ['手札が3枚以下', '手札が5枚になるまで'], ['「単細胞生物」1人をランダムに出席']],
  ['yohabari', 'tojirika', '手札から効果で校外エリアへ送ることで、デッキに「単細胞生物」を増やせるのはどちら？',
    ['[提出]', '自分のデッキに「単細胞生物」5枚を生成'], ['[提出]', '自分の手札に「ピニゲ」1枚を生成']]
].flatMap(([id, alternativeId, prompt, clues, alternativeClues], index) => {
  const correct = byId.get(id);
  const alternative = byId.get(alternativeId);
  if (!correct || !alternative || !containsAll(correct, clues) || !containsAll(alternative, alternativeClues)) return [];
  const names = index % 2 === 0 ? [correct.name, alternative.name] : [alternative.name, correct.name];
  return [question('場面に合うカード', prompt + ' ' + names.map(quote).join('／'), correct.name, id)];
});

const combat = [
  ...[[3, 5, 2, 3], [2, 3, 1, 4], [4, 2, 3, 5], [1, 4, 3, 2]].map(([atk, hp, otherAtk, otherHp], index) =>
    question('攻撃と反撃', `効果や補正なし。自分の攻撃力${atk}・体力${hp}の学生で、相手の攻撃力${otherAtk}・体力${otherHp}の学生を攻撃した。反撃後の自分の学生の体力は？`,
      String(Math.max(0, hp - otherAtk)), 'combat:attacker-hp:' + index)),
  ...[[2, 2], [3, 4], [5, 4]].map(([attack, life], index) =>
    question('攻撃と反撃', `相手の気力は${life}。効果での補正なしで、攻撃力${attack}の出席者が相手本体を攻撃した。相手の残り気力は？`,
      String(Math.max(0, life - attack)), 'combat:life:' + index)),
  ...ruleScenarios('攻撃と反撃', [
    ['combat:double-destruction', '補正なし。攻撃力3・体力2の学生同士が攻撃と反撃をした。破壊されるのは攻撃側・反撃側・両方のどれ？', '両方', ['両者', '両方とも', '2人', '2']],
    ['combat:direct-reply', '出席者が相手本体を直接攻撃した。カード効果がないとき、相手本体は反撃する？', '反撃しない', ['しない', 'いいえ', 'なし']]
  ])
];

const positioning = [
  ...cardQuestions('席マスと移動', [
    ['fifty_ninth_paia', name => name + 'を自分の2行2列に手札から出席させた。左右が空いているとき、コピーが出席するのは何行何列？',
      '2行3列', ['右隣の空いている席マスにこのカードのコピー'], ['2-3', '2,3']],
    ['group_sniper', name => name + 'を自分の1行1列に手札から出席させた。ほかの席が全部空いていても、効果で呼べるのは何人？', '1',
      ['左右に隣接する空いている席マスすべて']],
    ['sudoku_queen', name => name + 'が2行1列から2行2列に動いた。2行目へ移動したときのダメージ効果は発動する？', '発動しない',
      ['別の行から2行目に移動したとき'], ['しない', 'いいえ', '不発']],
    ['physical_sky', name => '環境は' + name + '。自分が効果を使ってターンを終えた。次のターン、相手も自分の出席者をこの効果で移動させられる？', '移動できる',
      ['お互いのプレイヤー', '自分のターンに1回'], ['できる', 'はい', '使える']],
    ['pro_k', name => name + 'を教卓マスに手札から出席させた。自分の1行2列しか空いていないとき、席に出席するTAは何人？', '0',
      ['1行1列と1行3列に「TA」']],
    ['night_pool', name => '環境は' + name + '。ターンを終える側の席が全部埋まっていて、相手側には空席がある。効果で何人出席する？', '0',
      ['ターンを終了したプレイヤー', '空いている席マス']],
    ['general_teacher', name => '自分の席マスに' + name + 'がいる。講義を行うために移す先は何マス？', '教卓マス', ['講義。'], ['教卓']]
  ]),
  ...ruleScenarios('席マスと移動', [
    ['ashigaru-after-move', '攻撃可能な出席者が自分のターンに［足軽］で移動した。それだけで攻撃の行動権を消費する？', '消費しない', ['しない', 'いいえ']],
    ['horizontal-neighbor', '自分の3行2列の席から左隣に1マス動く。移動先は何行何列？', '3行1列', ['3-1', '3,1']]
  ])
];

const zonesAndDeck = [
  ...ruleScenarios('デッキと手札', [
    ['normal-min', '通常デッキの合計は39枚。同名枚数など、ほかの条件は満たしている。最低あと何枚必要？', '1'],
    ['normal-max', '通常デッキに入れられるカードは最大何枚？', '60'],
    ['normal-copies', '通常デッキに同じ「一般学生」を4枚入れたい。入れられるのは最大何枚？', '3'],
    ['default-hand-limit', 'オンライン対戦の部屋を作った直後、初期設定の手札上限は何枚？', '12'],
    ['overflow-destination', '手札が上限に達している。カードを1枚引いたとき、入りきらないそのカードはどこへ送られる？', '校外エリア', ['校外']],
    ['unlimited-hand', 'オンライン対戦で手札上限の設定を空欄にした。上限はどうなる？', '上限なし', ['なし', '制限なし', '無制限']],
    ['opening-draw', '先攻と後攻のうち、1ターン目の通常ドローを行わないのはどちら？', '先攻'],
    ['library-out', 'デッキが空のまま自分のターンを迎えた。何のドローでカードを引けないと敗北する？', '通常ドロー', ['ターン開始時の通常ドロー', 'ターン開始時のドロー']]
  ]),
  ...cardQuestions('デッキと手札', [
    ['onigiri_draw', name => '自分のデッキは残り1枚で、手札には空きがある。' + name + 'を使って実際に引けるのは何枚？', '1', ['カードを2枚引き']],
    ['yamanashi_minimum_wage', name => name + 'の効果でドローが止まっている。「子曰く」で公開した候補に宣言したタイプのカードがあった。選んで手札に加えられる？', 'できる',
      ['カードを引けない'], ['はい', '手札に加えられる', '加えられる']]
  ])
];

const shortIds = ['general_student', 'aggro_student', 'yuta', 'ruler', 'cafeteria', 'onigiri_draw', 'quick_quiz_tournament',
  'wonton_ki', 'physical_sky', 'mini_test_star', 'long_sleeve_student', 'yocchan', 'pinige', 'hapa_english', 'aggro_boss'];
const baseStats = shortIds.map(id => byId.get(id)).filter(card => card && !card.noCost)
  .map(card => question('基本データ', quote(card.name) + 'の基本戦意は？', String(card.cost), card.id));
const cardIds = shortIds.map(id => byId.get(id)).filter(Boolean)
  .map(card => question('カードID', 'カードID「' + card.id + '」のカード名は？', card.name, card.id));

function createQuizQuestions(pick, shuffle) {
  const core = [cardIdentity, resolution, conditions, combinations, generated, ruleQuestions,
    vocabulary, effectOrder, cardChoices, combat, positioning, zonesAndDeck];
  const supplemental = [baseStats, cardIds];
  const all = [...core, ...supplemental].flat();

  function quizRounds(count = 5) {
    const selected = [];
    const usedSubjects = new Set();
    const usedAnswers = new Set();
    const extra = Math.random() < .45 ? pick(supplemental) : null;
    while (selected.length < count) {
      const groups = shuffle(core);
      if (!selected.length && extra) groups.unshift(extra);
      const start = selected.length;
      for (const group of groups) {
        const available = group.filter(item => !usedSubjects.has(item.subject));
        if (!available.length) continue;
        const fresh = available.filter(item => !usedAnswers.has(item.answer));
        const item = pick(fresh.length ? fresh : available);
        usedSubjects.add(item.subject);
        usedAnswers.add(item.answer);
        selected.push(item);
        if (selected.length === count) break;
      }
      if (selected.length === start) break;
    }
    return shuffle(selected);
  }

  function quizQuestionList() {
    return all.map(({ label, prompt, answer }) => ({ label, prompt, answer }));
  }

  return { quizRounds, quizQuestionList };
}

module.exports = createQuizQuestions;
