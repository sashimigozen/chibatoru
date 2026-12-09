const { cards, kinds } = require('./prompt-cards.cjs');
const normalize = name => name.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
  .replace(/[\u30a1-\u30f6]/g, char => String.fromCharCode(char.charCodeAt(0) - 0x60));
const shuffle = values => {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};
const pick = values => values[Math.floor(Math.random() * values.length)];

const createQuizQuestions = require('./quiz-questions.cjs');
const { quizRounds, quizQuestionList } = createQuizQuestions(pick, shuffle);

const kanjiDigits = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
function isQuizAnswer(round, value) {
  if (typeof value !== 'string') return false;
  const answer = normalize(value);
  if ([round.answer, ...(round.aliases || [])].some(candidate => answer === normalize(candidate))) return true;
  if (!/^\d+$/.test(round.answer)) return false;
  if (Number(round.answer) === 0 && ['ぜろ', 'れい'].includes(answer)) return true;
  const plain = answer.replace(/^(?:戦意|体力|攻撃力|気力|かーど)[がをは]?/, '')
    .replace(/^\+/, '').replace(/です$/, '').replace(/(?:だめーじ|まい|かい|枚|人|回|ます|つ|点)$/, '');
  if (/^\d+$/.test(plain)) return Number(plain) === Number(round.answer);
  if (plain === kanjiDigits[Number(round.answer)]) return true;
  const tens = plain.match(/^([二三四五六七八九])?十([一二三四五六七八九])?$/);
  if (!tens) return false;
  const amount = (tens[1] ? kanjiDigits.indexOf(tens[1]) : 1) * 10 + (tens[2] ? kanjiDigits.indexOf(tens[2]) : 0);
  return amount === Number(round.answer);
}

const createMatchQuestions = require('./match-questions.cjs');
const { matchRounds, matchPromptList } = createMatchQuestions(cards, kinds, pick, shuffle);

module.exports = { isQuizAnswer, pick, quizRounds, matchRounds, quizQuestionList, matchPromptList };
