const byId = id => document.getElementById(id);
const mode = miniMode;
const title = mode === 'quiz' ? '早押しクイズ大会' : '全員一致結論パ';
byId('title').textContent = title;
document.body.dataset.mode = mode;
document.title = title + '｜チバトル';
byId('questionList').href = miniPage('questions');
byId('lobbyBack').addEventListener('click', event => {
  if (mode !== 'quiz' || state?.phase !== 'lobby') return;
  event.preventDefault();
  send('leave');
});
configureMiniBack(byId('lobbyBack'));
byId('questionList').textContent = mode === 'quiz' ? '問題一覧' : 'お題一覧';
let localAvatar;
try {
  const profileName = miniEmbedded ? sessionStorage.getItem('chibatoru-minigame-name') : '';
  byId('name').value = profileName || localStorage.getItem('chibatoru-mini-name') || byId('name').value;
  const profile = JSON.parse(localStorage.getItem('chibattle-player-profile-v1') || 'null');
  if (profile) localAvatar = { avatarId: profile.avatarId, avatarPhoto: profile.avatarPhoto };
} catch {}
const avatarPhotos = new Map();
let state;
let chatRoom;
let composingChat = false;
let socket;
let clock;
let countdownFrame;
let answerSession = null;
let clockKey;
let clockSpan;
let textEntry = false;
const matchPhases = ['round', 'ready', 'reveal'];
const joinActions = new Set(['create', 'solo', 'join']);
const durationKeys = new Set(['seconds', 'buzzerSeconds']);
const handwriting = createHandwriting(byId('inkCanvas'), hasInk => {
  byId('clearInk').disabled = !hasInk;
  byId('sendInk').disabled = !hasInk;
});
const labels = {
  questions: ['問題数', value => value + '問'],
  seconds: [mode === 'quiz' ? '1問の制限時間' : '回答時間', value => value ? value + '秒' : '制限なし'],
  buzzerSeconds: ['早押し後の回答時間', value => value + '秒'],
  target: ['クリアに必要な全員一致', value => value + '回'],
  input: ['回答方法', value => value === 'handwriting' ? '手書き' : '文字入力'],
  open: ['回答の公開', value => value === 'host' ? 'ホストがオープン' : '自動でオープン']
};

function status(message) {
  byId('status').textContent = message;
  byId('status').hidden = !message;
}
function send(action, extra = {}) {
  if (socket?.readyState !== WebSocket.OPEN) {
    status('接続が切れました');
    return false;
  }
  const name = byId('name').value.trim();
  try { localStorage.setItem('chibatoru-mini-name', name); } catch {}
  const avatar = joinActions.has(action) ? localAvatar : undefined;
  socket.send(JSON.stringify({ action, mode, name, index: state?.index, avatar, ...extra }));
  return true;
}
function setConnected(connected) {
  for (const id of ['create', 'solo', 'join']) byId(id).disabled = !connected;
}
function connect() {
  socket = new WebSocket(miniSocketUrl());
  socket.addEventListener('open', () => { setConnected(true); status(''); send('watch'); });
  socket.addEventListener('close', () => {
    setConnected(false);
    avatarPhotos.clear();
    state = undefined;
    render();
    status('再接続中…');
    setTimeout(connect, 1200);
  });
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (message.type === 'error') return status(message.text);
    if (message.type === 'rooms') return renderDirectory(message.rooms);
    if (message.type === 'chat') {
      if (message.code === chatRoom) {
        status('');
        appendChat(message.messages);
      }
      return;
    }
    if (message.type === 'chatRateLimit') {
      if (message.code === chatRoom) {
        const input = byId('chatInput');
        if (!input.value) input.value = message.draft;
        status('少し待ってから送信してください');
      }
      return;
    }
    if (message.type === 'avatarPhotos') {
      for (const [id, photo] of message.photos) avatarPhotos.set(id, photo);
      return;
    }
    if (message.type === 'left') avatarPhotos.clear();
    status('');
    state = message.type === 'state' ? message : undefined;
    render();
  });
}
function appendChat(messages) {
  const log = byId('chatLog');
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 12;
  for (const { name, text, playerId } of messages) {
    const row = document.createElement('p');
    const speaker = document.createElement('strong');
    speaker.textContent = name;
    row.append(speaker, '　', text);
    log.append(row);
    if (log.childElementCount > 40) log.firstElementChild.remove();
    if (atBottom || playerId === state?.you) log.scrollTop = log.scrollHeight;
  }
}
function renderDirectory(rooms) {
  byId('roomListCount').textContent = rooms.length + 'ルーム';
  if (!rooms.length) {
    const empty = document.createElement('p');
    empty.className = 'directory-empty';
    empty.textContent = '募集中の部屋はありません';
    byId('roomList').replaceChildren(empty);
    return;
  }
  byId('roomList').replaceChildren(...rooms.map(room => {
    const row = document.createElement('div');
    row.className = 'directory-room';
    const name = document.createElement('strong');
    name.textContent = room.name + 'の部屋';
    const code = document.createElement('span');
    code.className = 'directory-code';
    code.textContent = room.code;
    const count = document.createElement('span');
    count.textContent = room.count + ' / ' + room.seats;
    const join = document.createElement('button');
    join.className = 'secondary';
    join.type = 'button';
    join.textContent = '入室';
    join.setAttribute('aria-label', name.textContent + 'に入室');
    join.addEventListener('click', () => send('join', { code: room.code }));
    row.append(name, code, count, join);
    return row;
  }));
}
function durationText(value) {
  return value === 0 ? '' : String(value);
}
function durationSetting(key, name, choices) {
  const field = document.createElement('div');
  field.className = 'mini-duration-setting';
  field.dataset.duration = key;
  const label = document.createElement('label');
  const input = document.createElement('input');
  input.id = 'duration-' + key;
  input.type = 'text';
  input.inputMode = 'numeric';
  input.autocomplete = 'off';
  input.spellcheck = false;
  label.htmlFor = input.id;
  label.textContent = name;
  const allowsUnlimited = choices[0] === 0;
  if (allowsUnlimited) input.placeholder = '制限なし';
  input.title = (allowsUnlimited ? '制限なし、または' : '') + choices[allowsUnlimited ? 1 : 0] + '〜' + choices.at(-1) + '秒';
  input.addEventListener('change', () => {
    if (!state?.isHost || state.phase !== 'lobby') return;
    const text = input.value.normalize('NFKC').trim();
    const value = Number(text);
    if ((text ? /^\d+$/.test(text) : allowsUnlimited) && choices.includes(value)) {
      input.value = durationText(value);
      send('setting', { key, value });
    } else {
      input.value = durationText(state.settings[key]);
    }
  });
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') input.blur();
  });
  const stepper = document.createElement('div');
  stepper.className = 'mini-duration-stepper';
  const value = document.createElement('span');
  value.className = 'mini-duration-value';
  const seconds = document.createElement('span');
  seconds.textContent = '秒';
  seconds.setAttribute('aria-hidden', 'true');
  value.append(input, seconds);
  for (const delta of [-1, 1]) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'secondary';
    button.textContent = delta === -1 ? '−' : '＋';
    button.setAttribute('aria-label', name + (delta === -1 ? 'を短くする' : 'を長くする'));
    button.addEventListener('click', () => {
      input.blur();
      send('setting', { key, delta });
    });
    if (delta === 1) stepper.append(value);
    stepper.append(button);
  }
  field.append(label, stepper);
  return field;
}
function renderSettings() {
  byId('roomSettings').hidden = state?.phase !== 'lobby';
  const fields = byId('settingFields');
  if (state?.phase !== 'lobby') {
    if (fields.childElementCount) fields.replaceChildren();
    return;
  }
  if (!fields.childElementCount) {
    for (const [key, choices] of Object.entries(state.settingChoices)) {
      const [name, format] = labels[key];
      if (state.durationStep === 1 && durationKeys.has(key)) {
        fields.append(durationSetting(key, name, choices));
        continue;
      }
      const label = document.createElement('label');
      const select = document.createElement('select');
      label.textContent = name;
      select.dataset.key = key;
      for (const value of choices) select.add(new Option(format(value), value));
      select.addEventListener('change', () => send('setting', { key, value: choices[select.selectedIndex] }));
      label.append(select);
      fields.append(label);
    }
  }
  fields.disabled = !state.isHost;
  for (const select of fields.querySelectorAll('select')) select.value = state.settings[select.dataset.key];
  for (const field of fields.querySelectorAll('[data-duration]')) {
    const key = field.dataset.duration;
    const input = field.querySelector('input');
    const value = state.settings[key];
    if (input !== document.activeElement || !state.isHost) input.value = durationText(value);
    const [decrease, increase] = field.querySelectorAll('button');
    decrease.disabled = value === state.settingChoices[key][0];
    increase.disabled = value === state.settingChoices[key].at(-1);
  }
}
function resetWriting() {
  byId('answer').value = '';
  handwriting.clear();
}
function changeAnswerSession(key) {
  if (key === answerSession) return false;
  answerSession = key;
  if ([byId('answer'), byId('quizAnswer')].includes(document.activeElement)) document.activeElement.blur();
  byId('quizAnswer').value = '';
  textEntry = false;
  resetWriting();
  return true;
}
function canAnswerMatch() {
  return mode === 'match' && state?.phase === 'round'
    && state.players.some(player => player.id === state.you && !player.submitted);
}
function syncAnswerInput() {
  const visible = canAnswerMatch();
  const handwritingMode = visible && state.settings.input === 'handwriting';
  byId('matchInput').hidden = !visible;
  byId('inkEditor').hidden = !handwritingMode || textEntry;
  byId('switchInput').hidden = !handwritingMode;
  byId('switchInput').textContent = textEntry ? '手書きに戻る' : '文字入力に切り替え';
  byId('answerForm').hidden = !visible || (handwritingMode && !textEntry);
}
function miniIdentity(player, text = player.name) {
  const identity = document.createElement('span');
  identity.className = 'mini-identity';
  const frame = document.createElement('span');
  frame.className = 'mini-avatar';
  frame.setAttribute('aria-hidden', 'true');
  const icon = document.createElement('span');
  icon.className = 'profile-avatar';
  icon.append(document.createElement('span'));
  if (typeof applyPlayerProfileAvatar === 'function') {
    applyPlayerProfileAvatar(icon, { avatarId: player.avatarId, avatarPhoto: avatarPhotos.get(player.id) });
  } else {
    icon.classList.add(player.avatarId === 'cpu' ? 'cpu' : 'user');
  }
  frame.append(icon);
  const name = document.createElement('strong');
  name.textContent = text;
  identity.append(frame, name);
  return identity;
}
function playerTile(player) {
  const node = document.createElement('li');
  node.className = 'mini-player';
  if (player.id === state.you) node.classList.add('is-you');
  const answering = player.id === state.active;
  if (answering) node.classList.add('is-answering');
  node.append(miniIdentity(player));
  const status = document.createElement('span');
  status.className = 'mini-player-status';
  if (state.phase === 'lobby') {
    if (player.id === state.players[0].id) status.textContent = 'ホスト';
  } else if (mode === 'match') {
    status.textContent = player.submitted ? '回答済み' : '未回答';
    if (player.submitted) node.classList.add('is-submitted');
  } else {
    status.textContent = answering ? '回答中' : player.score + ' 点';
  }
  if (status.textContent) node.append(status);
  return node;
}
function emptySeat(index) {
  const row = document.createElement('li');
  row.className = 'mini-player mini-empty-seat';
  const label = document.createElement('span');
  label.textContent = state.solo ? 'CPU' : '空席';
  row.append(label);
  if (state.isHost && state.seats > 2) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'secondary mini-seat-remove';
    remove.textContent = '−';
    remove.setAttribute('aria-label', (index + 1) + '人目の席を減らす');
    remove.addEventListener('click', () => send('seats', { delta: -1 }));
    row.append(remove);
  }
  return row;
}
function answerTile(player) {
  const node = document.createElement('figure');
  node.className = 'mini-answer-tile';
  const revealed = state.phase === 'reveal';
  const answer = document.createElement('div');
  answer.className = 'mini-player-answer';
  if (revealed && player.ink) {
    const ink = document.createElement('img');
    ink.className = 'mini-revealed-ink';
    ink.src = player.ink;
    ink.alt = player.name + 'の手書き回答';
    answer.append(ink);
  } else {
    answer.textContent = revealed ? player.answer || '未回答' : player.submitted ? '回答済み' : '未回答';
  }
  const name = document.createElement('figcaption');
  name.append(miniIdentity(player));
  node.append(answer, name);
  return node;
}
function renderQuizReview(questions = []) {
  const section = byId('quizReview');
  if (!section) return;
  section.hidden = questions.length === 0;
  byId('game').classList.toggle('is-quiz-finished', !section.hidden);
  const list = byId('quizReviewList');
  list.replaceChildren(...questions.map(({ prompt, answer, correctPlayer }, index) => {
    const item = document.createElement('li');
    const question = document.createElement('div');
    const number = document.createElement('span');
    number.className = 'mini-review-meta';
    number.textContent = '第' + (index + 1) + '問';
    const text = document.createElement('p');
    text.textContent = prompt;
    question.append(number, text);

    const result = document.createElement('div');
    result.className = 'mini-review-answer';
    const label = document.createElement('span');
    label.className = 'mini-review-meta';
    label.textContent = '正解';
    const correctAnswer = document.createElement('strong');
    correctAnswer.textContent = answer;
    result.append(label, correctAnswer);
    if (correctPlayer) result.append(miniIdentity(correctPlayer));
    else {
      const noWinner = document.createElement('span');
      noWinner.className = 'mini-review-meta';
      noWinner.textContent = '正解者なし';
      result.append(noWinner);
    }
    item.append(question, result);
    return item;
  }));
}
function updateTime(deadline) {
  const remaining = Math.max(0, deadline - Date.now());
  byId('time').textContent = Math.ceil(remaining / 1000) + '秒';
  byId('bar').style.transform = 'scaleX(' + Math.min(1, remaining / clockSpan) + ')';
}
function showCountdown(remaining) {
  const end = performance.now() + remaining;
  const number = byId('countdownNumber');
  const sweep = byId('countdownSweep');
  function frame(now) {
    const ms = Math.max(0, end - now);
    const seconds = Math.max(1, Math.ceil(ms / 1000));
    if (number.textContent !== String(seconds)) number.textContent = seconds;
    sweep.style.setProperty('--mini-sweep-angle', ((seconds * 1000 - ms) * .36) + 'deg');
    if (ms > 0) countdownFrame = requestAnimationFrame(frame);
  }
  frame(performance.now());
}
function syncMenuScale() {
  // Use the desktop battle's 1200 × 826 reference size for the shared control.
  const scale = window.innerWidth <= 760 ? 1
    : Math.max(.1, Math.min((window.innerWidth - 24) / 1200, (window.innerHeight - 24) / 826));
  byId('menu').style.setProperty('--mini-menu-scale', String(scale));
}
function setMenuOpen(open, returnFocus = false) {
  const panel = byId('menuPanel');
  const button = byId('menuButton');
  panel.classList.toggle('open', open);
  panel.inert = !open;
  button.hidden = open;
  button.setAttribute('aria-expanded', String(open));
  if (open) byId('menuClose').focus({ preventScroll: true });
  if (returnFocus) button.focus();
}
function render() {
  clearInterval(clock);
  cancelAnimationFrame(countdownFrame);
  const inLobby = state?.phase === 'lobby';
  const countdown = byId('countdown');
  const countingDown = Boolean(countdown) && state?.phase === 'countdown';
  const showBattleMenu = Boolean(state) && !inLobby;
  byId('entrance').hidden = !!state;
  byId('game').hidden = !state || countingDown;
  if (countdown) countdown.hidden = !countingDown;
  byId('lobbyBack').hidden = showBattleMenu;
  byId('lobbyBack').textContent = mode === 'quiz' && inLobby ? '‹ 戻る' : '‹ バトル';
  byId('lobbyLeave').hidden = !inLobby || mode === 'quiz';
  byId('lobbyChat').hidden = !inLobby || mode !== 'quiz';
  const nextChatRoom = mode === 'quiz' ? state?.code : undefined;
  if (chatRoom !== nextChatRoom) {
    chatRoom = nextChatRoom;
    byId('chatLog').replaceChildren();
    byId('chatInput').value = '';
    composingChat = false;
  }
  byId('menu').hidden = !showBattleMenu;
  byId('topbar').classList.toggle('is-playing', showBattleMenu);
  if (!showBattleMenu && !byId('menuPanel').inert) setMenuOpen(false);
  byId('roomNumber').hidden = !inLobby || state.solo;
  renderSettings();
  const isAnswerer = mode === 'quiz' && state?.phase === 'round' && state.active === state.you;
  const answerKey = isAnswerer || canAnswerMatch()
    ? [state.code, state.you, state.index, isAnswerer ? state.deadline : 'match'].join(':')
    : null;
  const newAnswerSession = changeAnswerSession(answerKey);
  renderQuizReview(state?.phase === 'done' ? state.quizReview : undefined);
  if (!state) { byId('quizAnswerForm').hidden = true; return; }
  if (countingDown) {
    showCountdown(state.countdownRemaining);
    return;
  }
  const revealed = mode === 'match' && state.phase === 'reveal';
  const showAnswerBoard = revealed || state.phase === 'ready';
  const inRound = matchPhases.includes(state.phase);
  const showRoster = !showAnswerBoard && (mode === 'quiz' || state.phase !== 'done');
  byId('game').dataset.phase = state.phase;
  byId('game').classList.toggle('is-quiz-answering', isAnswerer);
  byId('game').classList.toggle('is-quiz-correct', state.quizCorrect === true);
  byId('copy').textContent = state.code;
  byId('count').textContent = mode === 'quiz' ? (state.index + 1) + ' / ' + state.total + ' 問' : '第' + (state.index + 1) + '問';
  byId('roster').hidden = !showRoster;
  byId('rosterTitle').textContent = mode === 'quiz' && state.phase !== 'lobby' ? '得点' : '参加者';
  byId('playerCount').textContent = inLobby ? state.players.length + ' / ' + state.seats : state.players.length + '人';
  const roster = showRoster ? state.players.map(playerTile) : [];
  if (inLobby) for (let i = roster.length; i < state.seats; i++) roster.push(emptySeat(i));
  byId('players').replaceChildren(...roster);
  byId('addSeat').hidden = !inLobby || !state.isHost || state.seats >= state.maxSeats;
  byId('matchProgress').hidden = mode !== 'match' || !inRound;
  byId('matchCount').textContent = mode === 'match' ? state.matches + ' / ' + state.settings.target : '';
  const matchResult = revealed
    ? state.matched === null ? '判定待ち' : state.matched ? '全員一致！' : '不一致'
    : state.phase === 'ready' ? '公開待ち' : '';
  byId('matchResult').textContent = matchResult;
  byId('matchResult').hidden = !matchResult;
  byId('matchResult').classList.toggle('is-matched', revealed && state.matched === true);
  byId('verdict').hidden = !revealed || !state.isHost;
  byId('markMatch').setAttribute('aria-pressed', String(state.matched === true));
  byId('markMismatch').setAttribute('aria-pressed', String(state.matched === false));
  byId('answerBoard').hidden = !showAnswerBoard;
  byId('answerBoard').classList.toggle('is-revealed', revealed);
  byId('answerBoard').classList.toggle('is-matched', revealed && state.matched === true);
  byId('answerBoard').classList.toggle('is-ready', state.phase === 'ready' && state.players.every(p => p.submitted));
  byId('answerBoard').setAttribute('aria-label', revealed ? '公開された回答' : '回答状況');
  byId('answerBoard').replaceChildren(...(showAnswerBoard ? state.players.map(answerTile) : []));
  const canStart = ['lobby', 'done'].includes(state.phase) && state.isHost;
  byId('start').hidden = !canStart;
  byId('start').disabled = !state.solo && state.players.length < 2;
  byId('start').textContent = state.phase === 'done' ? 'もう一度' : 'ゲームスタート';
  byId('summary').hidden = state.phase !== 'done';
  byId('open').hidden = !state.isHost || state.phase !== 'ready';
  byId('next').hidden = mode !== 'match' || !state.isHost || state.phase !== 'reveal';
  byId('next').disabled = state.matched === null;
  byId('lobby').hidden = !state.isHost || state.phase !== 'done';
  byId('question').hidden = !inRound;
  byId('round').hidden = !inRound;
  if (!inRound) {
    byId('quizAnswerForm').hidden = true;
    if (state.phase === 'done') {
      const highest = Math.max(...state.players.map(player => player.score));
      const winners = state.players.filter(player => player.score === highest);
      const result = mode === 'match' ? state.matches + '回一致！'
        : winners.length === 1 ? miniIdentity(winners[0], winners[0].name + 'の勝ち') : '同点';
      byId('summary').replaceChildren(result);
    }
    return;
  }

  const { prompt, phase, active, you } = state;
  byId('category').textContent = isAnswerer ? '回答' : revealed ? '回答オープン' : state.label || 'お題';
  byId('prompt').hidden = isAnswerer;
  byId('prompt').textContent = isAnswerer ? '' : prompt;
  byId('quizAnswerForm').hidden = !isAnswerer;
  if (isAnswerer && newAnswerSession) {
    const player = state.players.find(player => player.id === you);
    byId('quizAnswerName').replaceChildren(miniIdentity(player, player.name + 'さん、答えをどうぞ！'));
    byId('quizAnswer').focus({ preventScroll: true });
  }
  const deadline = state.deadline;
  byId('time').hidden = !deadline;
  byId('timerTrack').hidden = !deadline;
  if (deadline) {
    if (clockKey !== deadline) {
      clockKey = deadline;
      clockSpan = Math.max(1, deadline - Date.now());
    }
    updateTime(deadline);
    clock = setInterval(() => updateTime(deadline), 100);
  }

  const answering = phase === 'round';
  byId('buzz').hidden = mode !== 'quiz' || !answering || !!active;
  byId('buzz').disabled = state.tried;
  byId('buzz').textContent = state.tried ? '回答済み' : '挙手';
  syncAnswerInput();
  let feedback = '';
  if (phase === 'reveal' && mode === 'quiz') feedback = '正解　' + state.answer;
  else if (mode === 'quiz' && active && active !== you) {
    const player = state.players.find(player => player.id === active);
    feedback = miniIdentity(player, player.name + 'が回答中');
  }
  else if (mode === 'match' && phase === 'round' && byId('matchInput').hidden) feedback = '回答を送りました';
  byId('feedback').replaceChildren(feedback);
  byId('feedback').hidden = !feedback;
  byId('roundControls').hidden = [byId('buzz'), byId('matchInput'), byId('feedback')].every(node => node.hidden);
}
for (const action of ['create', 'solo', 'start', 'open', 'next', 'lobby', 'buzz']) byId(action).addEventListener('click', () => send(action));
syncMenuScale();
window.addEventListener('resize', syncMenuScale);
byId('menuButton').addEventListener('click', () => setMenuOpen(true));
byId('menuClose').addEventListener('click', () => setMenuOpen(false, true));
byId('lobbyLeave').addEventListener('click', () => send('leave'));
byId('chatInput').addEventListener('compositionstart', () => { composingChat = true; });
byId('chatInput').addEventListener('compositionend', () => { composingChat = false; });
byId('chatForm').addEventListener('submit', event => {
  event.preventDefault();
  const input = byId('chatInput');
  const text = input.value.trim();
  if (mode === 'quiz' && state?.phase === 'lobby' && !composingChat && text && send('chat', { text })) {
    input.value = '';
    input.focus({ preventScroll: true });
  }
});
byId('leave').addEventListener('click', () => {
  setMenuOpen(false, true);
  send('leave');
});
document.addEventListener('pointerdown', event => {
  if (!byId('menuPanel').inert && !byId('menu').contains(event.target)) setMenuOpen(false);
});
byId('joinForm').addEventListener('submit', event => {
  event.preventDefault();
  send('join', { code: byId('code').value });
});
byId('answerForm').addEventListener('submit', event => {
  event.preventDefault();
  send('answer', { answer: byId('answer').value });
});
byId('quizAnswerForm').addEventListener('submit', event => {
  event.preventDefault();
  if (byId('quizAnswer').value.trim()) send('answer', { answer: byId('quizAnswer').value });
});
byId('sendInk').addEventListener('click', () => send('answer', { answer: '', ink: handwriting.image() }));
byId('addSeat').addEventListener('click', () => send('seats', { delta: 1 }));
byId('markMatch').addEventListener('click', () => send('verdict', { matched: true }));
byId('markMismatch').addEventListener('click', () => send('verdict', { matched: false }));
byId('clearInk').addEventListener('click', () => { resetWriting(); syncAnswerInput(); });
byId('switchInput').addEventListener('click', () => {
  textEntry = !textEntry;
  syncAnswerInput();
  if (textEntry) byId('answer').focus({ preventScroll: true });
});
byId('copy').addEventListener('click', async () => {
  if (!state) return;
  try { await navigator.clipboard.writeText(state.code); status('コピーしました'); }
  catch { status('部屋番号 ' + state.code); }
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !byId('menuPanel').inert) {
    event.preventDefault();
    setMenuOpen(false, true);
  } else if (event.code === 'Space' && !event.repeat && event.target === document.body
    && state?.phase === 'round' && byId('menuPanel').inert && !byId('buzz').hidden && !byId('buzz').disabled) {
    event.preventDefault();
    send('buzz');
  }
});
connect();
