const ROUND_COUNT = 5;
const MAX_FOCUSED_ANSWERS = 6;

function createMatchQuestions(cards, kinds, pick, shuffle) {
  const costs = Array.from({ length: 11 }, (_, cost) => cost);
  const bodyTypes = ['student', 'teacher', 'vampire'];
  const kindName = type => kinds[type] || 'カード';
  const hasType = (card, type) => !type || card.type === type;
  const hasCost = (card, cost) => !card.noCost && card.cost === cost;
  const phrase = (card, words) => card.rule.includes(words.normalize('NFKC'));
  const quotes = name => '「' + name + '」';
  const types = Object.keys(kinds);
  const typesAndAny = [null, ...types];
  const paired = (left, right) => left.flatMap(a => right.map(b => [a, b]));
  const prompts = new Set();
  const answerSets = new Set();

  function makePrompt(label, prompt, matches) {
    return { label, prompt, answers: [...new Set(cards.filter(matches).map(card => card.name))] };
  }

  const templates = [];
  function template(label, slots, write, fulfills) {
    const variants = [];
    for (const slot of slots) {
      const round = makePrompt(label, write(slot), card => fulfills(card, slot));
      if (round.answers.length < 2 || round.answers.length > MAX_FOCUSED_ANSWERS) continue;
      const key = JSON.stringify([...round.answers].sort());
      if (prompts.has(round.prompt) || answerSets.has(key)) continue;
      prompts.add(round.prompt);
      answerSets.add(key);
      variants.push(round);
    }
    if (variants.length < 2) {
      for (const round of variants) {
        prompts.delete(round.prompt);
        answerSets.delete(JSON.stringify([...round.answers].sort()));
      }
      return;
    }
    templates.push(variants);
  }

  const names = ['アグロ', 'デザイン', '将棋', '食堂', 'U太', '質問', 'クイーン', 'キング', 'バカでかい',
    'パイア', 'ハイボール', 'あえー', 'ベストフレンド', 'TA', 'カレー', 'アクティング', '教室', 'ドア前'];
  template('名前に入る言葉', paired(names, typesAndAny),
    ([word, type]) => 'カード名に' + quotes(word) + 'が入る' + kindName(type) + 'といえば？',
    (card, [word, type]) => hasType(card, type) && card.name.includes(word));

  template('名前の先頭', ['デザイン', 'バカでかい', 'あえー', '一般', 'アグロ', '見習い', '後ろ', '学', '超', '前'],
    word => quotes(word) + 'で始まる名前のカードといえば？',
    (card, word) => card.name.startsWith(word));

  template('名前の末尾', ['ドア前', '講師', 'パイア', 'の学生', 'カレー', '学生たち', 'キング', 'クイーン', '教師', '大会'],
    word => quotes(word) + 'で終わる名前のカードといえば？',
    (card, word) => card.name.endsWith(word));

  template('名前の表記', paired(types, [
    ['記号「！」', /[!！]/], ['記号「？」', /[?？]/], ['数字', /[0-9０-９]/], ['アルファベット', /[A-Za-zＡ-Ｚａ-ｚ]/],
    ['かっこ', /[（(]/]
  ]), ([type, [label]]) => '名前に' + label + 'が入る' + kindName(type) + 'といえば？',
  (card, [type, [, pattern]]) => card.type === type && pattern.test(card.name));

  template('名前のテーマ', [
    ['item', '弁当', 'カレー', 'おにぎり'],
    ['item', '水', 'ハイボール'],
    ['environment', '教室', '授業', '図書館'],
    ['student', '窓', '通路', 'ドア前'],
    ['student', '将棋', 'サークル', 'インターン']
  ], ([type, ...words]) => '名前に' + words.map(quotes).join('・') + 'のどれかが入る' + kindName(type) + 'といえば？',
  (card, [type, ...words]) => card.type === type && words.some(word => card.name.includes(word)));

  const namedInRules = [...new Set(cards.flatMap(card =>
    [...card.rule.matchAll(/「([^」]+)」/g)].map(([, name]) => name)))];
  const printedNames = new Set(cards.map(card => card.name.normalize('NFKC')));
  template('効果文に登場するカード', namedInRules.filter(name => printedNames.has(name)),
    name => quotes(name) + 'のカード名が効果文に出てくるカードといえば？',
    (card, name) => card.name.normalize('NFKC') !== name && phrase(card, quotes(name)));

  const creation = [
    ['手札', /手札に.*生成/], ['デッキ', /デッキに.*生成/], ['講義室', /講義室.*出席させ/]
  ];
  template('カードが増える場所', paired(typesAndAny, creation),
    ([type, [zone]]) => zone + 'にカードを' + (zone === '講義室' ? '出席させる' : '生成する') + '効果を持つ' + kindName(type) + 'といえば？',
    (card, [type, [, pattern]]) => hasType(card, type) && card.sentences.some(line => pattern.test(line)));

  template('効果で呼び出すカード', namedInRules,
    name => quotes(name) + 'を効果で出席させるカードといえば？',
    (card, name) => card.sentences.some(line => {
      const tail = line.split(quotes(name))[1];
      return tail !== undefined && /^(?:[0-9]+人)?(?:ずつ|まで)?を?(?:[0-9]+人)?(?:ずつ|まで)?出席させ/.test(tail);
    }));

  const abilities = ['点数', '提出', '融合', '進化', '装備', '吸血', '足軽', '陽気', '超陽気', '注目', '超注目',
    '余裕', '負荷', '高負荷', '遅刻', '眠気', '保護'];
  template('持っている能力', paired(abilities, typesAndAny),
    ([ability, type]) => '最初から' + quotes(ability) + 'を持つ' + kindName(type) + 'といえば？',
    (card, [ability, type]) => hasType(card, type) && card.rule.split('\n').some(line =>
      line.startsWith('[' + ability + ']') || line.startsWith(ability + 'を持つ。')
      || (ability === '進化' && line.startsWith('進化:'))
      || (ability === '装備' && line.startsWith('装備カード。'))));

  template('効果で得る能力', paired(abilities, typesAndAny),
    ([ability, type]) => '効果で' + ability + 'を持つようになる' + kindName(type) + 'といえば？',
    (card, [ability, type]) => hasType(card, type) && card.sentences.some(line =>
      line.includes('、' + ability + 'を持つ') && /(?:とき|かぎり|なら|場合)/.test(line)));

  template('効果が発動する場面', paired(typesAndAny, [
    ['ターンの始め', 'ターン開始時'], ['ターンの終わり', 'ターン終了時'], ['進化したとき', '進化したとき'],
    ['移動したとき', '移動したとき'], ['手札から教卓マスに出席させたとき', '手札から教卓マスに出席させたとき'],
    ['反撃したとき', '反撃したとき'], ['攻撃したとき', 'を攻撃したとき'], ['装備したとき', 'を装備したとき'],
    ['校外エリアへ送られたとき', '校外エリアへ送られたとき']
  ]),
  ([type, [when]]) => when + 'に発動する効果を持つ' + kindName(type) + 'といえば？',
  (card, [type, [, words]]) => hasType(card, type) && phrase(card, words));

  template('ダメージの大きさ', paired(types, [1, 2, 3, 4, 5]),
    ([type, amount]) => '効果で' + amount + 'ダメージを与えられる' + kindName(type) + 'といえば？',
    (card, [type, amount]) => card.type === type && card.sentences.some(line =>
      new RegExp('(?:^|[^0-9])' + amount + 'ダメージ(?:を与え|$)').test(line)));

  template('気力の回復量', paired(typesAndAny, [1, 2, 3, 4, 5]),
    ([type, amount]) => '気力を' + amount + '回復できる' + kindName(type) + 'といえば？',
    (card, [type, amount]) => hasType(card, type) && phrase(card, '気力を' + amount + '回復'));

  template('引くカードの枚数', paired(typesAndAny, [1, 2, 3, 4, 5]),
    ([type, amount]) => 'デッキからカードを' + amount + '枚引ける' + kindName(type) + 'といえば？',
    (card, [type, amount]) => hasType(card, type) && phrase(card, 'カードを' + amount + '枚引く'));

  template('効果が関わる場所', paired(types, [
    ['相手の手札', '相手の手札'], ['校外エリア', '校外エリアから'], ['遅刻ゾーン', '遅刻ゾーン'],
    ['相手のデッキ', '相手のデッキ'], ['相手の教卓マス', '相手の教卓マス'],
    ['山札の上', 'デッキの上'], ['山札の下', 'デッキの下']
  ]),
  ([type, [zone]]) => zone + 'に関わる効果を持つ' + kindName(type) + 'といえば？',
  (card, [type, [, words]]) => card.type === type && phrase(card, words));

  template('盤面の位置', paired(typesAndAny, ['1行目', '2行目', '3行目', '1列目', '2列目', '3列目', '右隣', '左隣', '1行1列']),
    ([type, seat]) => seat + 'のマスに関わる効果を持つ' + kindName(type) + 'といえば？',
    (card, [type, seat]) => hasType(card, type) && phrase(card, seat));

  template('複数から選ぶ効果', paired(typesAndAny, [2, 3, 4]),
    ([type, choices]) => choices + 'つの効果から選んで使える' + kindName(type) + 'といえば？',
    (card, [type, choices]) => hasType(card, type) && card.sentences.some(line =>
      line.includes(choices + 'つの効果から') && /を選んで使用/.test(line)));

  template('融合相手', namedInRules,
    name => quotes(name) + 'との融合が効果文に書かれているカードといえば？',
    (card, name) => card.sentences.some(line =>
      line.includes(quotes(name) + 'と融合') || line.includes(quotes(name) + 'に融合')));

  const taskPrompts = [
    ['校外エリアから手札を補充したい。使える持ち物といえば？',
      card => card.type === 'item' && card.sentences.some(line => /校外エリア.*手札に(?:加え|戻)/.test(line))],
    ['相手の学生が何人も並んでいる。全員にダメージを与えられる教師といえば？',
      card => card.type === 'teacher' && card.sentences.some(line => /相手の(?:講義室にいる)?学生すべて.*ダメージ/.test(line))],
    ['手札を直接減らしたい。相手の手札を校外エリアへ送れる戦意4の持ち物といえば？',
      card => card.type === 'item' && hasCost(card, 4) && card.sentences.some(line => /相手の手札.*校外エリアへ送/.test(line))],
    ['カードを引くついでに気力も回復したい。両方の効果があるカードといえば？',
      card => /カードを[0-9]+枚引/.test(card.rule) && /気力を[0-9]+回復/.test(card.rule)]
  ];
  template('対戦中の場面', taskPrompts, ([question]) => question, (card, [, matches]) => matches(card));

  template('装備できるカード', costs,
    cost => '戦意' + cost + 'で出席者に装備できる持ち物といえば？',
    (card, cost) => card.type === 'item' && hasCost(card, cost) &&
      (card.rule.startsWith('装備カード。') || card.rule.startsWith('[装備]')));

  template('使う席マスの数', [null, ...costs],
    cost => '席マスを2つ使う' + (cost === null ? '' : '戦意' + cost + 'の') + '学生といえば？',
    (card, cost) => card.type === 'student' && (cost === null || hasCost(card, cost)) &&
      phrase(card, '席マスを2つ使用'));

  template('戦意からの絞り込み', paired(types, costs),
    ([type, cost]) => '戦意が' + cost + 'の' + kindName(type) + 'といえば？',
    (card, [type, cost]) => card.type === type && hasCost(card, cost));

  const impressions = [
    ['教室の入り口に貼るポスターにするなら、どのカード？', ['一般教室', '食堂', '早押しクイズ大会']],
    ['放課後に行くなら、どの環境カードの場所？', ['食堂', 'ナイトプール', '目黒区図書館']],
    ['お昼に食べたいのは、どの持ち物カード？', ['お弁当', 'おにぎりドロー', 'グリーンカレー', '流動性パスタ']],
    ['教卓に立っている姿がいちばん浮かぶのは、どの教師？', ['一般教師', '学長', '微笑み講師']],
    ['仲間を呼ぶ場面で、最初に思い浮かぶのはどのカード？', ['後ろにいるクイーン', 'チュギデス', '友よ、もう']],
    ['1枚だけフィギュアにするなら、どの学生？', ['U太', 'アグロ大学生', '一般学生', 'あえー学生']],
    ['この中で、いちばん「U太」らしい持ち物は？', ['U太の傘', '赤はっぴ', 'ハバヨセ!']]
  ];
  const knownNames = new Set(cards.map(card => card.name));
  template('みんなのイメージ', impressions.filter(([, options]) => options.every(name => knownNames.has(name))),
    ([situation, options]) => situation + '（' + options.map(quotes).join('／') + '）',
    (card, [, options]) => options.includes(card.name));

  const families = [
    ['名前に入る言葉', '名前の先頭', '名前の末尾', '名前の表記', '名前のテーマ'],
    ['効果文に登場するカード', '効果で呼び出すカード', '融合相手'],
    ['効果が発動する場面', '効果が関わる場所', '盤面の位置', '使う席マスの数'],
    ['持っている能力', '効果で得る能力', '複数から選ぶ効果', '装備できるカード'],
    ['対戦中の場面', 'カードが増える場所', 'ダメージの大きさ', '気力の回復量', '引くカードの枚数'],
    ['戦意からの絞り込み'],
    ['みんなのイメージ']
  ];
  const familyOf = round => families.findIndex(labels => labels.includes(round.label));
  const costFamily = familyOf({ label: '戦意からの絞り込み' });

  const broader = [
    ...[['student', 2], ['student', 3], ['student', 4], ['teacher', 4], ['item', 1], ['item', 2], ['environment', 2]]
      .map(([type, cost]) => makePrompt('広めのお題', '戦意' + cost + 'の' + kindName(type) + 'といえば？',
        card => card.type === type && hasCost(card, cost))),
    makePrompt('広めのお題', 'カード名に「デザイン」が入るカードといえば？', card => card.name.includes('デザイン'))
  ].filter(round => round.answers.length > MAX_FOCUSED_ANSWERS);

  const icons = new Set(['yuta', 'general_student', 'aggro_student', 'president', 'wonton_ki', 'ruler', 'onigiri_draw', 'cafeteria']);
  const representative = makePrompt('広めのお題', 'チバトルを代表するカードといえば？', card => icons.has(card.id));

  function matchRounds(used = new Set()) {
    const rounds = [];
    if (Math.random() < .5) {
      const broad = Math.random() < .2 && !used.has(representative.prompt) ? representative
        : pick(broader.filter(round => !used.has(round.prompt)));
      if (broad) {
        rounds.push(broad);
        used.add(broad.prompt);
      }
    }

    const initialTemplates = shuffle(templates);
    while (rounds.length < ROUND_COUNT) {
      const availableTemplates = initialTemplates
        .map(variants => variants.filter(round => !used.has(round.prompt)))
        .filter(variants => variants.length);
      if (!availableTemplates.length) {
        for (const round of templates.flat()) {
          if (!rounds.includes(round)) used.delete(round.prompt);
        }
        continue;
      }
      const unusedFamilies = [...new Set(availableTemplates.map(([round]) => familyOf(round)))]
        .filter(family => !rounds.some(round => familyOf(round) === family));
      const preferred = unusedFamilies.filter(family => !rounds.some(round => round.label === '広めのお題') || family !== costFamily);
      const family = pick(preferred.length ? preferred : unusedFamilies);
      const candidates = availableTemplates.filter(([round]) => familyOf(round) === family);
      const variants = candidates[0] || availableTemplates[0];
      const round = pick(variants);
      used.add(round.prompt);
      rounds.push(round);
    }
    return shuffle(rounds);
  }

  function matchPromptList() {
    return [...templates.flat(), ...broader, representative]
      .map(({ label, prompt, answers }) => ({ label, prompt, answer: answers.join('、') }));
  }

  return { matchRounds, matchPromptList };
}

module.exports = createMatchQuestions;
