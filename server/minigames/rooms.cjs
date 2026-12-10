'use strict';

const { randomInt } = require('node:crypto');
const { isQuizAnswer, pick, quizRounds, matchRounds } = require('./questions.cjs');
const { answerInk } = require('./ink.cjs');

const QUIZ_COUNTDOWN = 5000;
const QUIZ_REVEAL = 4500;
const MAX_SEATS = 12;
const CHAT_HISTORY_LIMIT = 40;
const CHAT_MESSAGE_LIMIT = 200;
const secondsBetween = (min, max) => Array.from({ length: max - min + 1 }, (_, i) => min + i);
const durationKeys = new Set(['seconds', 'buzzerSeconds']);
const settingChoices = {
  quiz: { questions: [5, 10, 15], seconds: secondsBetween(15, 60), buzzerSeconds: secondsBetween(6, 30) },
  match: { target: [1, 3, 5, 10], seconds: [0, ...secondsBetween(15, 90)], input: ['handwriting', 'text'], open: ['host', 'auto'] }
};
const defaultSettings = {
  quiz: { questions: 5, seconds: 20, buzzerSeconds: 15 },
  match: { target: 1, seconds: 0, input: 'handwriting', open: 'host' }
};
const modes = new Set(['quiz', 'match']);

function createMinigameRooms(normalizeProfile) {
  const rooms = new Map();
  const clients = new Set();

  function send(ws, value) {
    if (ws.readyState === 1) ws.send(JSON.stringify(value));
  }
  function currentRound(room) {
    return room.rounds?.[room.index % room.rounds.length];
  }
  function hasAnswer(member) {
    return Boolean(member.answer || member.ink);
  }
  function roomDirectory(mode) {
    return {
      type: 'rooms', rooms: [...rooms.values()].filter(room => room.mode === mode && !room.solo
        && room.phase === 'lobby' && room.members.length < room.seats).map(room => ({
        code: room.code, name: room.members[0].name, count: room.members.length, seats: room.seats
      }))
    };
  }
  function publishDirectory(mode) {
    const directory = roomDirectory(mode);
    for (const ws of clients) {
      if (ws.mode === mode && !ws.room) send(ws, directory);
    }
  }
  function publish(room) {
    const round = currentRound(room);
    const countdownRemaining = room.phase === 'countdown' ? Math.max(0, room.deadline - Date.now()) : undefined;
    const quizReview = room.mode === 'quiz' && room.phase === 'done'
      ? room.rounds.map(({ prompt, answer }, index) => ({ prompt, answer, correctPlayer: room.quizCorrectPlayers[index] }))
      : undefined;
    for (const member of room.members) {
      if (!member.ws) continue;
      const answering = room.mode === 'quiz' && room.active === member;
      send(member.ws, {
        type: 'state', mode: room.mode, code: room.code, solo: room.solo, phase: room.phase,
        isHost: member === room.members[0], you: member.id, index: room.index, total: room.rounds?.length ?? 5,
        prompt: answering ? undefined : round?.prompt, label: answering ? undefined : round?.label,
        deadline: room.active ? room.answerDeadline : room.deadline, settings: room.settings,
        countdownRemaining,
        seats: room.seats, maxSeats: MAX_SEATS,
        settingChoices: room.phase === 'lobby' ? settingChoices[room.mode] : undefined,
        durationStep: room.phase === 'lobby' ? 1 : undefined,
        matches: room.matches ?? 0,
        players: room.members.map(p => ({
          id: p.id, name: p.name, avatarId: p.avatarId, score: p.score,
          submitted: room.mode === 'match' && hasAnswer(p),
          answer: room.phase === 'reveal' && room.mode === 'match' ? p.answer : undefined,
          ink: room.phase === 'reveal' && room.mode === 'match' ? p.ink || undefined : undefined
        })),
        active: room.active?.id,
        tried: room.attempted.has(member),
        answer: room.phase === 'reveal' ? round?.answer : undefined,
        quizCorrect: room.phase === 'reveal' && room.mode === 'quiz' ? Boolean(room.quizCorrectPlayers[room.index]) : undefined,
        quizReview,
        matched: room.phase === 'reveal' && room.mode === 'match' ? room.matched : undefined
      });
    }
  }
  function later(room, ms, action) {
    const id = setTimeout(() => {
      room.timers.delete(id);
      action();
    }, ms);
    room.timers.add(id);
    return id;
  }
  function cancelTimers(room) {
    for (const timer of room.timers) clearTimeout(timer);
    room.timers.clear();
  }
  function reveal(room, correctPlayer = null) {
    cancelTimers(room);
    room.active = null;
    room.phase = 'reveal';
    if (room.mode === 'quiz') {
      room.quizCorrectPlayers[room.index] = correctPlayer
        ? { id: correctPlayer.id, name: correctPlayer.name, avatarId: correctPlayer.avatarId }
        : null;
    }
    room.deadline = room.mode === 'quiz' ? Date.now() + QUIZ_REVEAL : null;
    publish(room);
    if (room.mode === 'quiz') later(room, QUIZ_REVEAL, () => next(room));
  }
  function closeAnswers(room) {
    if (room.settings.open === 'auto') return reveal(room);
    cancelTimers(room);
    room.phase = 'ready';
    room.deadline = null;
    publish(room);
  }
  function quizAnswer(room, member, answer) {
    if (room.phase !== 'round' || room.active !== member) return;
    if (isQuizAnswer(currentRound(room), answer)) {
      member.score++;
      return reveal(room, member);
    }
    clearTimeout(room.answerTimer);
    room.timers.delete(room.answerTimer);
    room.active = null;
    if (room.members.every(p => room.attempted.has(p))) return reveal(room);
    startQuizClock(room, room.questionTimeLeft);
    publish(room);
  }
  function startQuizClock(room, duration) {
    room.deadline = Date.now() + duration;
    room.questionTimer = later(room, duration, () => reveal(room));
  }
  function buzz(room, member) {
    if (room.phase !== 'round' || Date.now() >= room.deadline || room.active || room.attempted.has(member)) return false;
    room.active = member;
    room.attempted.add(member);
    room.questionTimeLeft = Math.max(1, room.deadline - Date.now());
    clearTimeout(room.questionTimer);
    room.timers.delete(room.questionTimer);
    const duration = room.settings.buzzerSeconds * 1000;
    room.answerDeadline = Date.now() + duration;
    room.answerTimer = later(room, duration, () => quizAnswer(room, member, null));
    publish(room);
    return true;
  }
  function submit(room, member, answer, ink = '') {
    if (room.phase !== 'round' || hasAnswer(member) || (!answer && !ink)) return;
    member.answer = ink ? '' : answer;
    member.ink = ink;
    if (room.members.every(hasAnswer)) closeAnswers(room);
    else publish(room);
  }
  function next(room) {
    cancelTimers(room);
    if (room.mode === 'match' ? room.matches >= room.settings.target : room.index + 1 === room.rounds.length) {
      room.phase = 'done';
      room.deadline = null;
      return publish(room);
    }
    room.index++;
    if (room.mode === 'match' && room.index > 0 && room.index % room.rounds.length === 0) {
      room.rounds = matchRounds(room.usedPrompts);
    }
    room.phase = 'round';
    room.active = null;
    room.matched = null;
    room.attempted.clear();
    for (const member of room.members) { member.answer = ''; member.ink = ''; }
    const duration = room.settings.seconds * 1000;
    if (room.mode === 'quiz') startQuizClock(room, duration);
    else {
      room.deadline = duration ? Date.now() + duration : null;
      if (duration) later(room, duration, () => closeAnswers(room));
    }
    const round = currentRound(room);
    const sharedAnswer = room.mode === 'match' ? pick(round.answers) : undefined;
    for (const member of room.members.filter(p => !p.ws)) {
      if (room.mode === 'match') {
        later(room, randomInt(1500, 3500), () => submit(room, member, Math.random() < .8 ? sharedAnswer : pick(round.answers)));
      } else {
        const tryBuzz = () => {
          if (!buzz(room, member)) {
            if (room.phase === 'round' && !room.attempted.has(member) && (room.active || Date.now() < room.deadline)) {
              later(room, 550, tryBuzz);
            }
            return;
          }
          later(room, randomInt(1200, 2100), () => quizAnswer(room, member, Math.random() < .58 ? round.answer : null));
        };
        later(room, randomInt(3500, 7400), tryBuzz);
      }
    }
    publish(room);
  }
  function leave(ws) {
    const { room, member } = ws;
    if (!room) return;
    ws.room = null;
    ws.member = null;
    room.members = room.members.filter(p => p !== member);
    room.attempted.delete(member);
    if (!room.members.some(p => p.ws)) {
      cancelTimers(room);
      rooms.delete(room.code);
      return publishDirectory(room.mode);
    }
    const wasAnswering = room.active === member;
    if (wasAnswering) {
      room.active = null;
      clearTimeout(room.answerTimer);
      room.timers.delete(room.answerTimer);
    }
    if (['countdown', 'round', 'ready', 'reveal'].includes(room.phase) && room.members.length < 2) {
      cancelTimers(room);
      room.phase = 'lobby';
      room.index = -1;
      room.deadline = null;
      room.rounds = null;
      for (const p of room.members) { p.score = 0; p.answer = ''; p.ink = ''; }
    } else if (room.phase === 'round' && room.members.every(p => room.mode === 'match' ? hasAnswer(p) : room.attempted.has(p)) && !room.active) {
      return room.mode === 'match' ? closeAnswers(room) : reveal(room);
    } else if (wasAnswering) {
      startQuizClock(room, room.questionTimeLeft);
    }
    publish(room);
    publishDirectory(room.mode);
  }

  let nextId = 1;
  function addMember(room, name, ws, { avatarId, avatarPhoto } = { avatarId: 'cpu' }) {
    const member = { id: nextId++, name, avatarId, avatarPhoto, ws, score: 0, answer: '' };
    room.members.push(member);
    if (ws) { ws.member = member; ws.room = room; }
    return member;
  }
  function shareAvatarPhotos(room, newcomer) {
    const photos = [];
    for (const member of room.members) {
      if (member.avatarPhoto) photos.push([member.id, member.avatarPhoto]);
      if (member !== newcomer && member.ws && newcomer.avatarPhoto) {
        send(member.ws, { type: 'avatarPhotos', photos: [[newcomer.id, newcomer.avatarPhoto]] });
      }
    }
    if (photos.length) send(newcomer.ws, { type: 'avatarPhotos', photos });
  }
  function connect(ws) {
    clients.add(ws);
    ws.on('error', () => leave(ws));
    ws.on('close', () => {
      clients.delete(ws);
      leave(ws);
    });
    ws.on('message', (data, isBinary) => {
      if (isBinary || data.length > 202000) return;
      let message;
      try { message = JSON.parse(data.toString()); } catch { return; }
      if (!message || typeof message !== 'object') return;
      const { action, mode } = message;
      if (!ws.room) {
        if (action === 'watch' && modes.has(mode)) {
          ws.mode = mode;
          return send(ws, roomDirectory(mode));
        }
        if (!modes.has(mode) || !['create', 'solo', 'join'].includes(action)) return;
        let room;
        if (action === 'join') {
          room = rooms.get(message.code);
          if (!room || room.mode !== mode || room.solo) return send(ws, { type: 'error', text: '部屋が見つかりません' });
          if (room.phase !== 'lobby') return send(ws, { type: 'error', text: '対戦中です' });
          if (room.members.length >= room.seats) return send(ws, { type: 'error', text: '満員です' });
        } else {
          let code;
          do { code = String(randomInt(100000, 1000000)); } while (rooms.has(code));
          room = { mode, code, solo: action === 'solo', seats: action === 'solo' ? 3 : 4,
            members: [], phase: 'lobby', index: -1,
            settings: { ...defaultSettings[mode] }, timers: new Set(), attempted: new Set(), chat: [] };
          rooms.set(code, room);
        }
        ws.mode = mode;
        const name = typeof message.name === 'string' ? message.name.trim().slice(0, 20) : '';
        const member = addMember(room, name || 'チバトル学生', ws, normalizeProfile(message.avatar));
        shareAvatarPhotos(room, member);
        publishDirectory(mode);
        publish(room);
        if (room.chat.length) send(ws, { type: 'chat', code: room.code, messages: room.chat });
        return;
      }
      const { room, member } = ws;
      if (action === 'leave') { leave(ws); return send(ws, { type: 'left' }); }
      if (action === 'chat') {
        if (room.mode !== 'quiz' || room.phase !== 'lobby' || typeof message.text !== 'string') return;
        const text = message.text.trim();
        const now = Date.now();
        if (!text || text.length > CHAT_MESSAGE_LIMIT) return;
        if (now - (member.lastChatAt ?? 0) < 350) {
          return send(ws, { type: 'chatRateLimit', code: room.code, draft: text });
        }
        member.lastChatAt = now;
        const entry = { playerId: member.id, name: member.name, text };
        room.chat.push(entry);
        if (room.chat.length > CHAT_HISTORY_LIMIT) room.chat.shift();
        for (const participant of room.members) {
          if (participant.ws) send(participant.ws, { type: 'chat', code: room.code, messages: [entry] });
        }
        return;
      }
      const isHost = room.members[0] === member;
      if (action === 'seats' && isHost && room.phase === 'lobby') {
        if ((message.delta === -1 || message.delta === 1)
          && room.seats + message.delta >= Math.max(2, room.members.length)
          && room.seats + message.delta <= MAX_SEATS) {
          room.seats += message.delta;
          publish(room);
          publishDirectory(room.mode);
        }
        return;
      }
      if (action === 'setting' && isHost && room.phase === 'lobby') {
        const { key, delta } = message;
        if (typeof key !== 'string' || !Object.hasOwn(settingChoices[room.mode], key)) return;
        const choices = settingChoices[room.mode][key];
        const value = durationKeys.has(key) && (delta === -1 || delta === 1)
          ? choices[choices.indexOf(room.settings[key]) + delta]
          : message.value;
        if (choices.includes(value)) {
          room.settings[key] = value;
          publish(room);
        }
        return;
      }
      if (action === 'lobby' && isHost && room.phase === 'done') {
        room.members = room.members.filter(p => p.ws);
        room.phase = 'lobby';
        room.index = -1;
        room.rounds = null;
        publish(room);
        return publishDirectory(room.mode);
      }
      if (action === 'start' && isHost && (room.solo || room.members.length >= 2) && ['lobby', 'done'].includes(room.phase)) {
        if (room.solo) {
          room.members = room.members.filter(p => p.ws);
          for (let i = 1; i < room.seats; i++) addMember(room, 'CPU ' + i, null);
        }
        room.matches = 0;
        room.usedPrompts = new Set();
        room.rounds = room.mode === 'quiz'
          ? quizRounds(room.settings.questions)
          : matchRounds(room.usedPrompts);
        if (room.mode === 'quiz') room.quizCorrectPlayers = [];
        room.index = -1;
        for (const p of room.members) p.score = 0;
        if (room.mode === 'quiz') {
          room.phase = 'countdown';
          room.deadline = Date.now() + QUIZ_COUNTDOWN;
          later(room, QUIZ_COUNTDOWN, () => next(room));
          publish(room);
        } else {
          next(room);
        }
        return publishDirectory(room.mode);
      }
      if (message.index !== room.index) return;
      if (room.mode === 'match' && isHost) {
        if (action === 'open' && room.phase === 'ready') return reveal(room);
        if (action === 'verdict' && room.phase === 'reveal' && typeof message.matched === 'boolean') {
          room.matches += Number(message.matched) - Number(room.matched === true);
          room.matched = message.matched;
          return publish(room);
        }
        if (action === 'next' && room.phase === 'reveal' && room.matched !== null) return next(room);
      }
      const deadline = room.active ? room.answerDeadline : room.deadline;
      if (room.phase !== 'round' || deadline && Date.now() >= deadline) return;
      if (room.mode === 'quiz') {
        if (action === 'buzz') buzz(room, member);
        if (action === 'answer' && typeof message.answer === 'string' && message.answer.trim() && message.answer.length <= 80) {
          quizAnswer(room, member, message.answer);
        }
      } else if (action === 'answer' && typeof message.answer === 'string') {
        submit(room, member, message.answer.trim().slice(0, 80), room.settings.input === 'handwriting' ? answerInk(message.ink) : '');
      }
    });
  }

  return { connect };
}

module.exports = { createMinigameRooms };
