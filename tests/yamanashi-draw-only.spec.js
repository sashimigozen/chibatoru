const { test, expect } = require('@playwright/test');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const url = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
const text = '次の自分のターン開始時まで、お互いはデッキからカードを引けない。';

async function setup(page) {
  await page.goto(url);
  await page.evaluate(() => {
    startCardTest('yamanashi_minimum_wage');
    state.training.skipAnimations = true;
    scheduleOpponentAI = () => {};
    render();
  });
  await expect.poll(() => page.evaluate(() => battlePresentationBusy()), { timeout: 15000 }).toBe(false);
}

test('カード一覧のテストでドロー禁止と選択取得を実際に使い分けられる', async ({ page }) => {
  await page.goto(url);
  await page.locator('#homeNavDeckButton').click();
  await page.locator('[data-case-view="cards"]').click();
  await page.locator('#cardsCatalogSearch').fill('山梨最低賃金');
  await page.locator('[data-catalog-card="yamanashi_minimum_wage"]').click();
  await expect(page.getByRole('dialog', { name: 'カード詳細', exact: true })).toContainText(text);
  await page.locator('#cardTestStartButton').click();
  await page.evaluate(() => { state.training.skipAnimations = true; scheduleOpponentAI = () => {}; });
  await expect.poll(() => page.evaluate(() => battlePresentationBusy()), { timeout: 15000 }).toBe(false);
  const before = await page.evaluate(() => state.players.player.deck.length);
  await page.evaluate(() => beginItemUse(state.players.player.hand.find(c => c.baseId === 'yamanashi_minimum_wage')));
  await expect.poll(() => page.evaluate(() => battlePresentationBusy())).toBe(false);
  expect(await page.evaluate(() => state.players.player.will)).toBe(16);
  await page.evaluate(() => beginItemUse(state.players.player.hand.find(c => c.baseId === 'onigiri_draw')));
  await expect.poll(() => page.evaluate(() => battlePresentationBusy())).toBe(false);
  expect(await page.evaluate(() => state.players.player.deck.length)).toBe(before);
  await page.evaluate(() => beginItemUse(state.players.player.hand.find(c => c.baseId === 'habayose')));
  await expect.poll(() => page.evaluate(() => state.pendingCardChoice?.context?.kind)).toBe('habayose_search');
  await page.evaluate(() => {
    toggleCardChoiceCard(state.pendingCardChoice.cards.find(c => c.baseId === 'yuta').instanceId);
    confirmCardChoiceSelection();
  });
  await expect.poll(() => page.evaluate(() => fusionTasksBusy())).toBe(false);
  expect(await page.evaluate(() => state.players.player.hand.some(c => c.baseId === 'yuta'))).toBe(true);
  await page.locator('#playerActiveEffectsButton').click();
  await expect(page.locator('#battleDrawerInspector')).toContainText('デッキからカードを引けません。');
  await expect(page.locator('#battleDrawerInspector')).not.toContainText('手札に加えることも');
  await page.screenshot({ path: test.info().outputPath('yamanashi-draw-only.png') });
});

for (const side of ['player', 'opponent']) {
  test(`${side}: 戦意4・両者のドローと非公開サーチ禁止・期限・無効化`, async ({ page }) => {
    await setup(page);
    const result = await page.evaluate(side => {
      state.currentSide = side;
      const own = state.players[side], item = createCardFromBase('yamanashi_minimum_wage', side);
      own.hand = [item]; own.will = 3;
      const denied = castImmediateItem(side, item, false);
      own.will = 4;
      const used = castImmediateItem(side, item, false);
      const blocked = ['player', 'opponent'].map(s => {
        const p = state.players[s]; p.deck = ['yuta', 'general_student'].map(id => createCardFromBase(id, s));
        return [drawOne(s, false), pullCardsFromDeck(s, 'yuta', 1),
          pullRandomCardsFromDeck(s, c => c.type === 'student', 1), p.deck.length];
      });
      state.kashikashiActionTurn = state.actionTurn;
      const suppressed = drawOne(side, false);
      state.kashikashiActionTurn = null;
      state.actionTurn += 1; clearExpiredDeckToHandLocks(oppositeSide(side));
      const opponentTurn = isDeckToHandLocked();
      state.actionTurn += 1; clearExpiredDeckToHandLocks(side);
      return { denied, used, will: own.will, blocked, suppressed, opponentTurn,
        released: !isDeckToHandLocked(), drawnAfter: drawOne(oppositeSide(side), false),
        cost: CARD_BASES.yamanashi_minimum_wage.cost, text: cardRulesText(item) };
    }, side);
    expect(result).toEqual({ denied: false, used: true, will: 0,
      blocked: [[false, 0, 0, 2], [false, 0, 0, 2]], suppressed: true,
      opponentTurn: true, released: true, drawnAfter: true, cost: 4, text });
  });

  test(`${side}: 子曰く・3つジェスチャー・三敵・後攻の賢者の遺産は取得できる`, async ({ page }) => {
    await setup(page);
    const result = await page.evaluate(side => {
      const own = state.players[side]; state.currentSide = side;
      state.deckToHandLocks = [{ owner: oppositeSide(side), releaseAtActionTurn: 999 }];
      const reset = (id, ids) => {
        own.will = 20; own.hand = [createCardFromBase(id, side)]; own.trash = [];
        own.deck = ids.map(id => createCardFromBase(id, side));
        return own.hand[0];
      };
      let item = reset('confucius_says', ['general_student', 'yuta', 'ruler', 'cafeteria']);
      const ids = own.deck.slice(0, 2).map(c => c.instanceId);
      resolveConfuciusSays(side, item, 'student', ids, false);
      const confucius = own.hand.map(c => c.baseId);
      item = reset('three_gestures', ['general_student', 'yuta', 'ruler', 'cafeteria', 'general_teacher', 'alpha']);
      resolveThreeGesturesSelection(side, item, own.deck.slice(0, 3).map(c => c.instanceId), false);
      const gestures = { hand: own.hand.length, trash: own.trash.length };
      reset('triple_enemy', ['enemy_student', 'ruler', 'true_enemy', 'cafeteria']); own.hand = [];
      resolveTripleEnemyEffect(side, createCardFromBase('triple_enemy', side), []);
      const triple = own.hand.map(c => c.baseId);
      item = reset('sage_legacy', ['yuta', 'general_student']);
      const returned = createCardFromBase('ruler', side); own.hand.push(returned);
      state.firstSide = oppositeSide(side); own.turnsTaken = 1;
      resolveSageLegacyChoice(side, item, own.deck[0].instanceId, false, returned.instanceId);
      const specialSage = own.hand.map(c => c.baseId);
      item = reset('sage_legacy', ['yuta', 'general_student']);
      own.hand.push(createCardFromBase('ruler', side)); own.turnsTaken = 2;
      resolveSageLegacyChoice(side, item, null, false, own.hand[1].instanceId);
      return { confucius, gestures, triple, specialSage, normalSage: own.hand.length };
    }, side);
    expect(result).toEqual({ confucius: ['general_student', 'yuta'], gestures: { hand: 3, trash: 4 },
      triple: ['enemy_student', 'true_enemy'], specialSage: ['yuta'], normalSage: 0 });
  });

  test(`${side}: music洗剤は選ぶ1枚だけ取得し、追加ドローは止まる（AIも同じ）`, async ({ page }) => {
    await setup(page);
    const result = await page.evaluate(side => {
      state.currentSide = side;
      state.deckToHandLocks = [{ owner: oppositeSide(side), releaseAtActionTurn: 999 }];
      const own = state.players[side], outcomes = [];
      for (const auto of [false, true]) {
        own.will = 20; own.hand = [createCardFromBase('music_detergent', side)];
        own.deck = ['bird_a', 'general_student', 'ruler'].map(id => createCardFromBase(id, side));
        own.board.teacher = makeBoardCard(createCardFromBase('bird_a', side));
        const plan = aiHandGainPlan(side, own.hand[0]);
        if (auto) castImmediateItem(side, own.hand[0], false);
        else resolveMusicDetergentChoice(side, own.hand[0], own.deck[0].instanceId, false);
        outcomes.push({ hand: own.hand.map(c => c.baseId), deck: own.deck.length, forecast: plan.incoming });
      }
      return outcomes;
    }, side);
    expect(result).toEqual(Array(2).fill({ hand: ['bird_a'], deck: 2, forecast: 1 }));
  });
}

test('オンライン受信側と観戦者も同じドロー禁止を再現し、選択取得を許可する', async ({ page }) => {
  await setup(page);
  const result = await page.evaluate(() => {
    state.online.enabled = true; state.online.started = true; state.online.role = 'host';
    const item = state.players.player.hand.find(c => c.baseId === 'yamanashi_minimum_wage');
    castImmediateItem('player', item, false);
    const snapshot = onlineCreateSnapshot(), results = [];
    for (const role of ['guest', 'spectator']) {
      state.online.role = role;
      onlineApplySnapshot({ ...snapshot, seq: state.online.lastSnapshotSeq + 1 });
      // Host's player appears as opponent for the guest, and as player to spectators.
      const side = role === 'guest' ? 'opponent' : 'player';
      results.push({ role, locked: isDeckToHandLocked(), blocked: !drawOne(side, false),
        canSelect: habayoseSearchCandidates(side).some(c => c.baseId === 'yuta'),
        lines: playerActiveEffectLines(side).filter(s => s.startsWith('山梨最低')) });
    }
    return results;
  });
  for (const row of result) expect(row).toMatchObject({ locked: true, blocked: true, canSelect: true,
    lines: ['山梨最低賃金2円：デッキからカードを引けません。'] });
});
