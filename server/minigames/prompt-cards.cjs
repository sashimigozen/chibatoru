const catalog = require('../card-catalog.json');
const kinds = { student: '学生', teacher: '教師', vampire: 'ヴァンパイア', item: '持ち物', environment: '環境' };
const rules = require('./card-rules.json');
const cards = catalog.direct.map(id => {
  const rule = (rules[id] || '').normalize('NFKC');
  return { ...catalog.display[id], id, name: catalog.names[id], rule, sentences: rule.split(/[。\n]/).filter(Boolean) };
}).filter(card => card.name && kinds[card.type]);

module.exports = { cards, kinds };
