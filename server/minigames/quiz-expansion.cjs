const fs = require('node:fs');
const path = require('node:path');
const { cards, kinds } = require('./prompt-cards.cjs');

const byId = new Map(cards.map(card => [card.id, card]));
const quote = name => '「' + name + '」';
const toQuestion = (label, prompt, answer, subject, aliases = []) => ({ label, prompt, answer, subject, aliases });
const refinedClues = {
  adjective_vs_cynical: '横2マスを使う。出席時は、コイン次第で繰り返すランダム破壊か、相手の手札と盤面の攻撃力低下を選ぶ',
  college_student_vibe: '注目を持ち、席に出席すると右隣の空き席にコピーを置く',
  cursed_students: '出席時に空き席を3つ選び、アグロ大学生を1人ずつ置く',
  diligent_student: '前列にしか出席できず、相手教師の講義ダメージを受ける代わりに体力を回復する',
  group_sniper: '手札から出ると空いている左右に自分を並べ、単位取得後は各自の出席時に相手本体も狙える',
  happy_blue_bird: '相手本体を攻撃できず、倒した相手がいた席には同名の学生が現れる',
  lucky_man: '出席時の指名ダメージに気力の回復が続き、単位取得後はその一連の処理を2回行う',
  plump_student: '横2マスを使う陽気持ち。出席時の別の効果は持たず、基本体力は5',
  sports_spectator_student: 'ランダムな出席者への1ダメージ2回か、自身の+2/+2。単位取得後は両方を2セット行う',
  suit_student: '教師からダメージを受けず、これまで双方に出席した同名カードの数だけ戦意が下がる',
  ta_squad: '中央の行に出席し、空いている同じ行の席をTAで埋める',
  triple_enemy: '山札の上3枚から「敵」とつく出席者を手札に加え、選んだカードをランダムな空き席へ出せる',
  true_enemy: '攻撃時に引いたカードが「敵」とつく出席者なら、もう一度攻撃できる',
  two_achievers: '横2マスを使い、ランダムな1ダメージを4回与えてから、学生のドローか相手の手札への負荷を選ぶ',
  aki_helper: '手札から出席させると、味方の出席者1人を3行目の空席へ動かせる',
  yuta: '余裕を持ち、装備を得た時に陽気になる。赤はっぴを装備できる進化前の学生',
  chugidesu: '手札を最大3枚融合でき、3枚なら出席時に爆発する学生・ドロー・気力回復をまとめて得られる',
  endless_talker: '戦意が10のときだけ出席でき、出席効果で双方の最大戦意を3に戻す',
  aggro_eater: '味方1人の体力を1回復してから自分の気力を1回復する',
  bento: '味方の体力を全回復するが、代わりに攻撃力を2下げる',
  brother_capital: '戦意2以下の出席者を手札から選び、それぞれ戦意を払わず講義室に出す',
  childhood_memory_tutuapp: '持ち物を1枚引ける。使わず手札で3度の自分のターン開始を迎えるとジェイルブレイクソフトに変わる',
  confucius_says: 'タイプを宣言し、山札の上から公開した3枚のうち、そのタイプだけを手札へ加える',
  crotch_febreze: '味方の「あえー」とつく出席者の体力を1にし、その人数まで相手教師の出席時効果を借りる',
  destructive_lie: '味方1人を破壊して、山札から2枚引く。相手の盤面は破壊しない',
  diamond_dust: '指定のデザイン教師と校外の融合定規をそろえ、双方の出席者と環境を破壊する',
  environment_setup: 'デッキから環境をランダムに引く効果と、校外から環境をランダムに戻す効果を選べる',
  favorite_number_s: '相手の教卓の教師を1人破壊し、その教師と同名のカードを自分の手札に加える',
  full_throttle: '自分の手札の持ち物を好きな枚数だけ校外へ送り、その枚数を相手の出席者へのダメージに変える',
  handmade_ctoc: 'お互いに同名の出席者がいる場合、その片方が相手に同名がいるかぎり攻撃できないようにする',
  handy_jet_engine: '使用者は手札1枚、相手は手札2枚をランダムに校外へ送る',
  happy_experience: '味方と手札の進化先を使う。進化を行うが、進化時の能力は使わない',
  illness: '装備者の終了時に、その攻撃力をさらに下げるか、同じ講義室の出席者へ装備が広がる',
  pinige: '戦意回復、点数持ちの学生サーチ、同名サーチ、ランダムダメージの4つから選んで使う',
  stand_up: '将棋部の環境が必要。次の相手ターン中の致死ダメージを一度だけ気力1で耐える',
  stress_hair: 'U太系に装備すると体力が下がるが、装備が校外へ送られると付けていた出席者に大きな強化が入る',
  tojirika: '食堂では戦意0。食堂以外で戦意を消費して使い、手札のヴァンパイアを見せると破壊効果を狙える',
  chaos_world: '出したときと各ターン開始時、双方の手札の戦意と盤面の攻撃力・体力をランダムに決める',
  full_lock: '出した時点で空いていた双方の席が出席不可になる。元から埋まっていた席は空いても封鎖しない',
  physical_sky: '各自の手番に一度、味方出席者1人と出席可能な空きマスを選んで移動させられる',
  cornering_lecturer: '教卓から怖い質問を山札に10枚作るか、手札の怖い質問を戻してその分発動するかを選ぶ',
  gitch: '木っちから進化して2枚引き、さらに効果を持たない木っちを空きマスへ呼ぶ',
  kansai_voice_t: '教卓へ出席したときに指名した相手の出席者を、攻撃できない状態にする',
  small_omata: '教卓に出る教師。戦意10で手札から出すと、自陣の席を全て使う出席者へつながる',
  smiling_lecturer: '講義を持たず、自身と同名の効果を除く味方の気力回復に反応して追加で回復する',
  apprentice_vampire: '右隣にコピーを出せる。食堂があると基本戦意5から3下がる',
  fifty_ninth_paia: '右隣にコピーを出す。食堂があると戦意8になるヴァンパイア',
  delayed_student: '3行目にしか置けず、出席するとカウントダウン中の効果を双方まとめて延長する',
  short_sleeve_student: '通常はランダムに2ダメージ。単位取得後は代わりに2人までを指名して各3ダメージ',
  one_eyed_peek: '相手の手札を見られるが、カードを捨てさせたり負荷を付けたりはしない',
  no_late_time: '自分か相手かを問わず、遅刻の効果をなくす',
  red_happi: 'U太か裏U太に装備すると、攻撃力を2上げる',
  chameleon: 'U太か裏U太に装備すると、体力を2上げる',
  big_laughter: '自分の講義室のマスが4つ以上埋まっていると使える',
  absolute_woman: '陽気を持ち、攻撃した出席者を破壊できる。1ターンに3回まで攻撃できる',
  lightning_n: '手札から出すと定規を生成し、教卓に出せば山札からも定規を引ける',
  academic_move: '各ターン最初に出席した1人に超陽気を与え、その出席者をターン終了時に校外へ送る',
  king_ghidorah_bed: '相手全体へのダメージ、手札1枚を校外に送ってからの指名破壊、相手本体へのダメージから選べる',
  starbucks_student: '味方学生に1ダメージを与えた後、校外にいる固定戦意4以下の教師を教卓に戻す',
  signal_professor_m: '手札から教卓に出ると、相手の盤面全体を削り、さらに相手の手札すべてに負荷を付ける',
  design_domain: '教卓にデザイン教師がいると置ける。ヴァンパイアからの攻撃を防げるのは「デザイン」とつく教師',
  gigi_blood: '技議っちから進化し、手札のカードをすべて怨念に変化させる'
};

function authoredGroups() {
  const source = fs.readFileSync(path.join(__dirname, 'quiz-situations.txt'), 'utf8');
  const groups = new Map();
  let label;
  for (const raw of source.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('# ')) {
      label = line.slice(2);
      if (!groups.has(label)) groups.set(label, []);
      continue;
    }
    const [subject, prompt, answer, ...aliases] = line.split('|').map(value => value.trim());
    const card = byId.get(subject);
    if (!label || !answer || !prompt || (!card && !subject.startsWith('rule:'))) {
      throw new Error('Invalid quiz situation: ' + line);
    }
    groups.get(label).push(toQuestion(label, card ? prompt.replaceAll('@', quote(card.name)) : prompt, answer, subject, aliases));
  }
  return [...groups.values()];
}

// Give only enough of a real, distinct effect to identify its card.
// Shared effects, named giveaways and purely numerical stats aren't useful clues.
function effectClues(excluded) {
  const normalized = text => text.normalize('NFKC').replace(/[\p{P}\p{Z}]/gu, '');
  const ownsClue = new Map();
  for (const card of cards) {
    for (const sentence of card.sentences) {
      const clue = normalized(sentence);
      if (!ownsClue.has(clue)) ownsClue.set(clue, new Set());
      ownsClue.get(clue).add(card.id);
    }
  }
  const labels = { student: '学生の効果から推理', teacher: '教師の効果から推理', vampire: 'ヴァンパイアの効果から推理',
    item: '持ち物の効果から推理', environment: '環境の効果から推理' };
  const result = new Map();
  for (const card of cards) {
    if (excluded.has(card.id)) continue;
    const name = normalized(card.name);
    const clue = refinedClues[card.id] ?? card.sentences.map(sentence => sentence.trim()).find(sentence => {
      const text = normalized(sentence);
      return sentence.length >= 22 && sentence.length <= 64 && ownsClue.get(text)?.size === 1
        && !text.includes(name) && !/^(?:\[|[0-9]+:|この効果|その後|そうした|以降|ただし|選んだ|それら|手札からこのカードを出席させたとき、相手の講義室の空いている席)/.test(sentence)
        && (sentence.match(/「/g) || []).length === (sentence.match(/」/g) || []).length;
    });
    if (!clue) continue;
    const label = labels[card.type];
    if (!result.has(label)) result.set(label, []);
    result.get(label).push(toQuestion(label, clue.replace(/^\d+[.:]\s*/, '') + '。この' + kinds[card.type] + 'は？', card.name, card.id));
  }
  return [...result.values()];
}

module.exports = { authoredGroups, effectClues };
