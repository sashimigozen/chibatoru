const get = id => document.getElementById(id);
const mode = miniMode;
const isQuiz = mode === 'quiz';
const title = isQuiz ? '問題一覧' : 'お題一覧';
const pageSize = 40;
let questions = [];
let page = 1;
get('listTitle').textContent = title;
document.title = title + '｜チバトル';
get('back').href = miniPage('index');
get('quizList').href = miniPage('questions', 'quiz');
get('matchList').href = miniPage('questions', 'match');
get(mode + 'List').setAttribute('aria-current', 'page');
get('promptHeading').textContent = isQuiz ? '問題' : 'お題';
get('answerHeading').textContent = isQuiz ? '答え' : '回答例';
get('answerLabel').textContent = isQuiz ? '答えを表示' : '回答例を表示';

function searchable(value) {
  return value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
}
function render() {
  const search = searchable(get('search').value);
  const label = get('format').value;
  const results = questions.filter(q => (!label || q.label === label) && searchable(q.prompt + ' ' + q.answer).includes(search));
  const count = results.length;
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  page = Math.min(page, pageCount);
  const start = (page - 1) * pageSize;
  const showAnswers = get('showAnswers').checked;
  get('table').hidden = !count;
  get('answerHeading').hidden = !showAnswers;
  const total = count.toLocaleString('ja-JP') + '件';
  get('listStatus').textContent = !count ? '該当する出題はありません'
    : pageCount === 1 ? total : total + '中 ' + (start + 1) + '〜' + Math.min(start + pageSize, count) + '件';
  get('paging').hidden = pageCount <= 1;
  get('prev').disabled = page === 1;
  get('next').disabled = page === pageCount;
  get('pageNumber').textContent = page + ' / ' + pageCount;
  get('questions').replaceChildren(...results.slice(start, start + pageSize).map(question => {
    const row = document.createElement('tr');
    for (const value of [question.label, question.prompt, ...(showAnswers ? [question.answer] : [])]) {
      row.insertCell().textContent = value;
    }
    return row;
  }));
}
async function start() {
  try {
    const response = await fetch(miniQuestionsUrl());
    if (!response.ok) throw new Error();
    questions = await response.json();
    for (const label of new Set(questions.map(question => question.label))) {
      get('format').add(new Option(label, label));
    }
    const applyFilter = () => { page = 1; render(); };
    get('search').addEventListener('input', applyFilter);
    get('format').addEventListener('change', applyFilter);
    get('showAnswers').addEventListener('change', render);
    get('prev').addEventListener('click', () => { page--; render(); });
    get('next').addEventListener('click', () => { page++; render(); });
    render();
  } catch {
    get('listStatus').textContent = '一覧を読み込めませんでした';
  }
}
start();
