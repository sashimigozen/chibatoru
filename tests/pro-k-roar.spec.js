const { test, expect } = require('@playwright/test');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const catalog = require('../server/card-catalog.json');
const url = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const proText = 'このカードを手札から教卓マスに出席させたとき、自分の手札に「咆哮」1枚を生成する。その後、自分の1行1列と1行3列に「TA」を1人ずつ出席させる。';

async function setup(page, side = 'player') {
  await page.goto(url);
  await page.evaluate(() => { startCardTest('pro_k'); scheduleOpponentAI = () => {}; state.training.skipAnimations = true; });
  await expect.poll(() => page.evaluate(() => battlePresentationBusy())).toBe(false);
  await page.evaluate(side => {
    clearOrderedAttendance(); clearSelections();
    Object.assign(state, { currentSide: side, actionTurn: 9, testMode: false, environment: null, gameOver: false, log: [] });
    for (const owner of ['player', 'opponent']) Object.assign(state.players[owner], createPlayerState(), {
      life: 20, will: 10, maxWill: 10, turnsTaken: 5
    });
    window.putProTest = (id, owner, index) => {
      const c = makeBoardCard(createCardFromBase(id, owner));
      if (index === null) state.players[owner].board.teacher = c;
      else state.players[owner].board.seats[index] = c;
      return c;
    };
  }, side);
}

test('本文・戦意表示・生成専用分類・サーバー登録を揃える', async ({ page }) => {
  await setup(page);
  const result = await page.evaluate(() => {
    const roar = createCardFromBase('roar', 'player');
    return { pro: cardRulesText(createCardFromBase('pro_k', 'player')),
      cost: effectiveCardCost(roar), displayed: cardShellTemplate(roar),
      generated: roar.generated, direct: DIRECT_DECK_CARD_IDS.has('roar') };
  });
  expect(result).toMatchObject({ pro: proText, cost: 2, generated: true, direct: false });
  expect(result.displayed).toContain('>2<');
  expect(catalog.display.roar.cost).toBe(2);
  expect(catalog.direct).not.toContain('roar');
});

for (const side of ['player', 'opponent']) {
  test(`${side}: AIは残り戦意2で咆哮を評価・使用できる`, async ({ page }) => {
    await setup(page, side);
    const result = await page.evaluate(side => {
      const own = state.players[side];
      Object.assign(state.training, { active: true, leftController: 'ai' });
      own.will = 2;
      own.hand = [createCardFromBase('roar', side)];
      for (const index of [0, 4]) putProTest('strong_student', oppositeSide(side), index);
      const item = own.hand[0];
      const score = side === 'player' ? scoreTrainingYocchanItem(side, item) : scoreAiItem(item);
      const used = side === 'player' ? useTrainingYocchanItem(side, item) : useAiItem(item);
      return { score, used, will: own.will,
        hp: [0, 4].map(index => state.players[oppositeSide(side)].board.seats[index].currentHp) };
    }, side);
    expect(result.score).toBeGreaterThan(0);
    expect(result).toMatchObject({ used: true, will: 0, hp: [1, 1] });
  });

  test(`${side}: 咆哮を先に生成し、空いている指定席だけに2/1のTAを出席させる`, async ({ page }) => {
    await setup(page, side);
    for (const blocked of [[], [0], [0, 2]]) {
      const start = await page.evaluate(({ side, blocked }) => {
        const own = state.players[side];
        own.board = { teacher: null, seats: Array(9).fill(null) };
        own.will = 10; own.hand = [createCardFromBase('pro_k', side)]; state.log = [];
        blocked.forEach(i => putProTest('general_student', side, i));
        const existing = putProTest('ta', side, 7);
        const used = placeCardFromHand(side, own.hand[0].instanceId, 'teacher', side, null, false);
        return { used, generated: own.hand.map(c => [c.baseId, c.cost]), existing: existing.currentHp };
      }, { side, blocked });
      expect(start).toEqual({ used: true, generated: [['roar', 2]], existing: 1 });
      await expect.poll(() => page.evaluate(() => state.resolvingOrderedAttendance)).toBe(false);
      const after = await page.evaluate(side => {
        const own = state.players[side];
        return { will: own.will, seats: [0, 2].map(i => own.board.seats[i]?.baseId),
          ta: own.board.seats.filter(c => c?.baseId === 'ta').map(c => [c.attack, c.currentHp, c.maxHp]),
          ongoing: boardActiveEffectLines(side), log: [...state.log].reverse() };
      }, side);
      expect(after.will).toBe(5);
      expect(after.seats).toEqual([0, 2].map(i => blocked.includes(i) ? 'general_student' : 'ta'));
      expect(after.ta).toEqual(Array.from({ length: 3 - blocked.length }, () => [2, 1, 1]));
      expect(after.ongoing.join('')).not.toContain('プロ言の長');
      expect(after.log.findIndex(t => t.includes('手札に生成しました')))
        .toBeLessThan(after.log.findIndex(t => t.includes('指定の席マス')));
    }
  });

  test(`${side}: 効果による出席・席マスへの出席・効果禁止では生成もTA出席も行わない`, async ({ page }) => {
    await setup(page, side);
    const rows = await page.evaluate(side => ['generated', 'trash', 'seat', 'suppressed'].map(mode => {
      const own = state.players[side];
      own.board = { teacher: null, seats: Array(9).fill(null) }; own.hand = [];
      own.effectUseLockTurnsRemaining = mode === 'suppressed' ? 1 : 0;
      const card = putProTest('pro_k', side, mode === 'seat' ? 4 : null);
      resolveAttendEffects(side, card, mode === 'seat' ? 'seat' : 'teacher', mode === 'seat' ? 4 : null,
        { attendanceSource: ['generated', 'trash'].includes(mode) ? mode : 'hand' });
      return { mode, hand: own.hand.length, ta: own.board.seats.filter(c => c?.baseId === 'ta').length,
        pending: state.resolvingOrderedAttendance };
    }), side);
    for (const row of rows) expect(row).toMatchObject({ hand: 0, ta: 0, pending: false });
  });

  test(`${side}: 咆哮は学生だけへ一度ダメージを与え、防御・南京錠と最大体力を維持する`, async ({ page }) => {
    await setup(page, side);
    const result = await page.evaluate(side => {
      const own = state.players[side], other = oppositeSide(side);
      const normal = putProTest('strong_student', other, 0);
      const defended = putProTest('strong_student', other, 1); defended.defense = defended.baseDefense = 2;
      const locked = putProTest('strong_student', other, 2);
      attachPadlock(locked, createCardFromBase('padlock', other));
      const vampire = putProTest('cafeteria_lady', other, 4);
      const teacher = putProTest('general_teacher', other, 8);
      const teacherStudent = putProTest('enemy_student', other, null);
      const multi = putProTest('plump_student', side, 3);
      own.board.seats[4] = multi; multi.occupiedSeatIndexes = [3, 4];
      const weak = putProTest('ta', side, 7);
      const hp = c => [c.currentHp, c.maxHp];
      const before = [normal, defended, locked, vampire, teacher, teacherStudent, multi, weak].map(hp);
      const item = createCardFromBase('roar', side); own.hand = [item];
      const used = castItemGlobal(side, item, false);
      return { used, will: own.will, before,
        after: [normal, defended, locked, vampire, teacher, teacherStudent, multi, weak].map(hp),
        trash: own.trash.map(c => c.baseId), hand: own.hand.length };
    }, side);
    expect(result).toMatchObject({ used: true, will: 8, trash: ['roar'], hand: 0 });
    expect(result.after.map(c => c[0])).toEqual([1, 3, result.before[2][0], result.before[3][0], result.before[4][0], 1, 1, 1]);
    expect(result.after.map(c => c[1])).toEqual(result.before.map(c => c[1]));
  });
}

for (const id of ['pro_k', 'roar']) test(`${id}: 詳細のテストボタンから開始し、開始状態を変えず効果を試せる`, async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(url);
  await page.locator('#homeNavDeckButton').click();
  await page.locator('[data-case-view="cards"]').click();
  await page.locator('#cardsCatalogSearch').fill('プロ言');
  await page.locator('[data-catalog-card="pro_k"]').click();
  if (id === 'roar') await page.locator('#cardTestText [data-related-card="roar"]').first().click();
  await page.locator('#cardTestStartButton').click();
  await expect.poll(() => page.evaluate(() => battlePresentationBusy())).toBe(false);
  await page.evaluate(() => { scheduleOpponentAI = () => {}; state.training.skipAnimations = true; });
  expect(await page.evaluate(() => state.testCardBaseId)).toBe(id);
  if (id === 'pro_k') {
    await page.evaluate(() => {
      const c = state.players.player.hand.find(c => c.baseId === 'pro_k');
      placeCardFromHand('player', c.instanceId, 'teacher', 'player', null, true);
    });
    await expect.poll(() => page.evaluate(() => state.resolvingOrderedAttendance)).toBe(false);
  }
  await expect.poll(() => page.evaluate(() => battleNewActionBlocked())).toBe(false);
  const used = await page.evaluate(() => {
    const item = state.players.player.hand.find(c => c.baseId === 'roar');
    return castItemGlobal('player', item, true);
  });
  expect(used).toBe(true);
  await expect.poll(() => page.evaluate(() => battleNewActionBlocked())).toBe(false);
  await page.evaluate(() => {
    const c = state.players.player.hand.find(c => c.baseId === 'sunglasses_ta');
    placeCardFromHand('player', c.instanceId, 'seat', 'player', 5, true);
  });
  await expect.poll(() => page.evaluate(() => battleNewActionBlocked())).toBe(false);
  const result = await page.evaluate(() => ({
    students: listBoardRefs('opponent').map(getBoardCardFromRef).filter(c => c.type === 'student').length,
    vampires: listBoardRefs('opponent').map(getBoardCardFromRef).filter(c => c.type === 'vampire').length,
    will: state.players.player.will,
    taHp: state.players.player.board.seats.filter(c => c?.baseId === 'ta').map(c => c.currentHp)
  }));
  expect(result).toMatchObject({ students: 0, vampires: 1, will: id === 'pro_k' ? 0 : 5 });
  expect(result.taHp.every(hp => hp === 1)).toBe(true);
  await page.screenshot({ path: `/tmp/chibatoru-${id}-test.png` });
});

test('ゲストのプロ言の長と生成した咆哮をホストで解決し、戦意・TAの体力・対象を同期する', async ({ page: host, browser }) => {
  await setup(host, 'opponent');
  const guest = await browser.newPage();
  try {
    await setup(guest);
    for (const [page, role] of [[host, 'host'], [guest, 'guest']]) await page.evaluate(role => {
      Object.assign(state.online, { role, started: true, connected: true, conn: {} });
      window.outbox = []; onlineSend = m => { outbox.push(JSON.parse(JSON.stringify(m))); return true; };
    }, role);
    const first = await host.evaluate(() => {
      state.players.opponent.hand = [createCardFromBase('pro_k', 'opponent')];
      putProTest('strong_student', 'player', 4);
      render(); return onlineCreateSnapshot();
    });
    const sync = snapshot => guest.evaluate(snapshot => onlineHandleMessage({ type: 'gameState', protocol: ONLINE_PROTOCOL_VERSION, snapshot }), snapshot);
    await sync(first);
    for (const command of ['playCard', 'itemGlobal']) {
      await guest.evaluate(command => {
        outbox.length = 0;
        const card = state.players.player.hand.find(c => c.baseId === (command === 'playCard' ? 'pro_k' : 'roar'));
        onlineSendCommand(command, { instanceId: card.instanceId, zone: 'teacher', owner: 'player', index: null });
      }, command);
      const message = await guest.evaluate(() => outbox.find(m => m.command));
      await host.evaluate(m => onlineHandleMessage({ ...m, type: 'command', protocol: ONLINE_PROTOCOL_VERSION }), message);
      await expect.poll(() => host.evaluate(() => battlePresentationBusy())).toBe(false);
      await sync(await host.evaluate(() => onlineCreateSnapshot()));
    }
    expect(await guest.evaluate(() => ({ will: state.players.player.will,
      ta: [0, 2].map(i => [state.players.player.board.seats[i].baseId, state.players.player.board.seats[i].currentHp]),
      hp: state.players.opponent.board.seats[4].currentHp,
      trash: state.players.player.trash.map(c => c.baseId) }))).toEqual({ will: 3, ta: [['ta', 1], ['ta', 1]], hp: 1, trash: ['roar'] });
  } finally { await guest.close(); }
});
