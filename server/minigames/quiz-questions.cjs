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

const shortIds = ['general_student', 'aggro_student', 'yuta', 'ruler', 'cafeteria', 'onigiri_draw', 'quick_quiz_tournament',
  'wonton_ki', 'physical_sky', 'mini_test_star', 'long_sleeve_student', 'yocchan', 'pinige', 'hapa_english', 'aggro_boss'];
const baseStats = shortIds.map(id => byId.get(id)).filter(card => card && !card.noCost)
  .map(card => question('基本データ', quote(card.name) + 'の基本戦意は？', String(card.cost), card.id));
const cardIds = shortIds.map(id => byId.get(id)).filter(Boolean)
  .map(card => question('カードID', 'カードID「' + card.id + '」のカード名は？', card.name, card.id));

function createQuizQuestions(pick, shuffle) {
  const core = [cardIdentity, resolution, conditions, combinations, generated, ruleQuestions];
  const supplemental = [baseStats, cardIds];
  const all = [...core, ...supplemental].flat();

  function quizRounds(count = 5) {
    const selected = [];
    const usedSubjects = new Set();
    const usedAnswers = new Set();
    const extra = Math.random() < .45 ? pick(supplemental) : null;
    for (let offset = 0; offset < count; offset += 5) {
      const includeExtra = offset === 0 && extra;
      const size = Math.min(5, count - offset);
      const groups = shuffle(core);
      if (includeExtra) groups.unshift(extra);
      const batch = [];
      for (const group of groups) {
        const available = group.filter(item => !usedSubjects.has(item.subject));
        if (!available.length) continue;
        const fresh = available.filter(item => !usedAnswers.has(item.answer));
        const item = pick(fresh.length ? fresh : available);
        usedSubjects.add(item.subject);
        usedAnswers.add(item.answer);
        batch.push(item);
        if (batch.length === size) break;
      }
      selected.push(...shuffle(batch));
    }
    return selected;
  }

  function quizQuestionList() {
    return all.map(({ label, prompt, answer }) => ({ label, prompt, answer }));
  }

  return { quizRounds, quizQuestionList };
}

module.exports = createQuizQuestions;
