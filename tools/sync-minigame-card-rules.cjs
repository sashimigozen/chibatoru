'use strict';

const fs = require('node:fs');
const path = require('node:path');
const catalog = require('../server/card-catalog.json');

const root = path.join(__dirname, '..');
const index = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const cardRules = index.indexOf('function cardRulesText(card) {');
const start = index.indexOf('      const rules = {', cardRules);
const end = index.indexOf('\n      };', start);
const text = index.slice(start, end);
const entries = new Map(Array.from(text.matchAll(/^\s*(\w+): ("(?:[^"\\]|\\.)*"),?$/gm),
  ([, id, rule]) => [id, JSON.parse(rule)]));
if (cardRules < 0 || start < 0 || end < 0 || !entries.size) {
  throw new Error('Could not read the printed card rules for the mini-games');
}
const rules = Object.fromEntries(catalog.direct.filter(id => entries.has(id)).map(id => [id, entries.get(id)]));
const filename = path.join(root, 'server/minigames/card-rules.json');
const expected = JSON.stringify(rules, null, 2) + '\n';
if (process.argv.includes('--check')) {
  if (fs.readFileSync(filename, 'utf8') !== expected) {
    throw new Error('Run node tools/sync-minigame-card-rules.cjs to refresh printed text for the mini-games.');
  }
} else {
  fs.writeFileSync(filename, expected);
}
