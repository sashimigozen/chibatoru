const { test, expect } = require('@playwright/test');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const url = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;

async function setup(page, side) {
  await page.goto(url);
  await page.evaluate(() => {
    startCardTest('habayose');
    state.training.skipAnimations = true;
    scheduleOpponentAI = () => {};
  });
  await expect.poll(() => page.evaluate(() => battlePresentationBusy())).toBe(false);
  await page.evaluate(side => {
    state.training.active = true;
    state.training.leftController = 'ai';
    state.currentSide = side;
    state.actionTurn = 9;
    state.phase = 'battle';
    state.gameOver = false;
    state.environment = null;
    state.deckToHandLocks = [];
    for (const owner of ['player', 'opponent']) {
      Object.assign(state.players[owner], {
        life: 20, maxLife: 20, will: 8, maxWill: 8, hand: [], deck: [], trash: [], late: [],
        originalDeckCounts: {}, effectUseLockTurnsRemaining: 0
      });
      state.players[owner].board = { teacher: null, seats: Array(9).fill(null) };
    }
  }, side);
}

for (const side of ['player', 'opponent']) {
  test(`${side}: しゅきーで提出し、残り戦意3で裏U太を出席・装備する`, async ({ page }) => {
    await setup(page, side);
    const before = await page.evaluate(side => {
      const own = state.players[side];
      own.will = own.maxWill = 4;
      own.hand = ['shukii', 'habayose', 'alpha'].map(id => createCardFromBase(id, side));
      own.deck = ['dark_yuta', 'yuta'].map(id => createCardFromBase(id, side));
      const item = own.hand[0];
      const score = scoreAiFusionBatchItem(side, item);
      return { score, played: castImmediateItem(side, item, false) };
    }, side);
    expect(before.score).toBeGreaterThan(0);
    expect(before.played).toBe(true);
    await expect.poll(() => page.evaluate(() => fusionTasksBusy()), { timeout: 15000 }).toBe(false);
    const after = await page.evaluate(side => {
      const own = state.players[side];
      const attendee = listBoardRefs(side).map(getBoardCardFromRef).find(c => c.baseId === 'dark_yuta');
      return { will: own.will, hand: own.hand.map(c => c.baseId), attendee: attendee?.baseId,
        equipment: attendee && normalizeUtaEquipmentEntries(attendee).map(c => c.baseId) };
    }, side);
    expect(after.will).toBe(0);
    expect(after.hand).toContain('alpha');
    expect(after.hand).not.toContain('habayose');
    expect(after.attendee).toBe('dark_yuta');
    expect(after.equipment).toContain('habayose');
  });

  test(`${side}: 追加戦意不足と効果使用禁止を区別して提出を評価する`, async ({ page }) => {
    await setup(page, side);
    const result = await page.evaluate(side => {
      const own = state.players[side];
      own.hand = ['shukii', 'habayose', 'alpha'].map(id => createCardFromBase(id, side));
      own.deck = ['dark_yuta', 'yuta'].map(id => createCardFromBase(id, side));
      own.will = 3;
      const insufficient = scoreAiFusionBatchItem(side, own.hand[0]);
      own.will = 4;
      const sufficient = scoreAiFusionBatchItem(side, own.hand[0]);
      own.effectUseLockTurnsRemaining = 1;
      return { insufficient, sufficient, suppressed: submissionDiscardValue(side, own.hand[1]),
        cannotUse: scoreAiFusionBatchItem(side, own.hand[0]) };
    }, side);
    expect(result.insufficient).toBeLessThan(result.sufficient);
    // A lock on played effects prevents しゅきー, but does not erase 提出 itself.
    expect(result.suppressed).toBeGreaterThan(0);
    expect(result.cannotUse).toBe(0);
  });

  test(`${side}: 進化カードがない場合も、しゅきーで万豚記シリーズを進める`, async ({ page }) => {
    await setup(page, side);
    const before = await page.evaluate(side => {
      const own = state.players[side];
      own.hand = ['shukii', 'wonton_greeting', 'yuta'].map(id => createCardFromBase(id, side));
      own.deck = ['alpha', 'general_student'].map(id => createCardFromBase(id, side));
      return { score: scoreAiFusionBatchItem(side, own.hand[0]),
        used: side === 'opponent' ? useAiItem(own.hand[0]) : useTrainingYocchanItem(side, own.hand[0]) };
    }, side);
    expect(before.score).toBeGreaterThan(0);
    expect(before.used).toBe(true);
    await expect.poll(() => page.evaluate(() => fusionTasksBusy()), { timeout: 15000 }).toBe(false);
    const hand = await page.evaluate(side => state.players[side].hand.map(c => c.baseId), side);
    expect(hand).toContain('wonton_stall');
    expect(hand).toContain('yuta');
  });

  test(`${side}: ドロー禁止中のピニゲは空振りサーチより除去と戦意回復を選ぶ`, async ({ page }) => {
    await setup(page, side);
    await page.evaluate(side => {
      const own = state.players[side], enemy = oppositeSide(side);
      own.will = own.maxWill = 3;
      own.hand = [createCardFromBase('pinige', side)];
      own.deck = ['short_sleeve_student', 'short_sleeve_student', 'pinige'].map(id => createCardFromBase(id, side));
      const target = makeBoardCard(createCardFromBase('general_student', enemy));
      state.players[enemy].board.seats[0] = target;
      addDeckToHandLock(enemy);
      castImmediateItem(side, own.hand[0], false);
    }, side);
    await expect.poll(() => page.evaluate(() => fusionTasksBusy()), { timeout: 15000 }).toBe(false);
    const result = await page.evaluate(side => ({ will: state.players[side].will,
      deck: state.players[side].deck.length, hand: state.players[side].hand.length,
      enemies: listBoardRefs(oppositeSide(side)).length }), side);
    expect(result).toEqual({ will: 1, deck: 3, hand: 0, enemies: 0 });
  });

  test(`${side}: 〇〇デッキ〇〇抜きで引いた提出カードも、手札へ入った後に比較する`, async ({ page }) => {
    await setup(page, side);
    await page.evaluate(side => {
      const own = state.players[side];
      own.hand = ['deck_without', 'yuta', 'alpha'].map(id => createCardFromBase(id, side));
      own.deck = ['wonton_greeting', 'wonton_stall', 'general_student'].map(id => createCardFromBase(id, side));
      castImmediateItem(side, own.hand[0], false);
    }, side);
    await expect.poll(() => page.evaluate(() => fusionTasksBusy()), { timeout: 15000 }).toBe(false);
    const after = await page.evaluate(side => ({
      hand: state.players[side].hand.map(c => c.baseId),
      trash: state.players[side].trash.map(c => c.baseId)
    }), side);
    expect(after.trash).toEqual(expect.arrayContaining(['wonton_greeting', 'wonton_stall']));
    expect(after.hand).toEqual(expect.arrayContaining(['yuta', 'alpha', 'wonton_stall', 'wonton_fever']));
  });
}

test('更新・追加デッキは現行の通常ルールを満たし、点数と融合の条件を備える', async ({ page }) => {
  await page.goto(url);
  const result = await page.evaluate(() => {
    const revised = ChibattleAiBattleDecks.filter(d => d.updatedOn === '2026-12-02');
    return revised.map(deck => ({ name: deck.name,
      size: Object.values(deck.counts).reduce((sum, n) => sum + n, 0),
      valid: validateOnlineDeckForRule({ format: 'normal' }, deck.counts, 'normal').valid,
      direct: Object.keys(deck.counts).every(id => DIRECT_DECK_CARD_IDS.has(id)),
      point: Object.entries(deck.counts).reduce((n, [id, count]) => n + (CARD_BASES[id].hasPoint ? count : 0), 0),
      counts: deck.counts }));
  });
  expect(result).toHaveLength(11);
  for (const deck of result) {
    expect(deck, deck.name).toMatchObject({ size: 40, valid: true, direct: true });
    if (['点数ヴァンパイア', '単位クリエイター'].includes(deck.name)) expect(deck.point).toBeGreaterThanOrEqual(10);
  }
  const fusion = result.find(d => d.name === '爆発しちゃうー');
  expect(fusion.counts.chugidesu).toBe(2);
  expect(fusion.counts).toMatchObject({ single_cell: 2, yohabari: 2, rear_queen: 3 });
});
