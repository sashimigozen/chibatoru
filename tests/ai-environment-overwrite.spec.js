const { test, expect } = require('@playwright/test');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const url = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;

async function setup(page, side) {
  await page.goto(url);
  await page.evaluate(side => {
    Object.assign(state, { screen: 'battle', phase: 'battle', currentSide: side,
      actionTurn: 9, gameOver: false, environment: null, log: [], kashikashiActionTurn: null });
    Object.assign(state.training, { active: true, leftController: 'ai', skipAnimations: true });
    for (const owner of ['player', 'opponent']) Object.assign(state.players[owner], {
      life: 20, maxLife: 20, will: 10, maxWill: 10, hand: [], deck: [], trash: [], late: [],
      turnsTaken: 5, originalDeckCounts: {}, board: { teacher: null, seats: Array(9).fill(null) }
    });
  }, side);
}

for (const side of ['player', 'opponent']) {
  test(`${side}: 全環境カードの同名禁止と例外は、設置者や継続効果の無効化で変わらない`, async ({ page }) => {
    await setup(page, side);
    const rows = await page.evaluate(side => {
      const rows = [];
      for (const [id, base] of Object.entries(CARD_BASES).filter(([, c]) => c.type === 'environment')) {
        for (const owner of ['player', 'opponent']) for (const suppressed of [false, true]) {
          state.kashikashiActionTurn = suppressed ? state.actionTurn : null;
          state.environment = makeBoardCard(createCardFromBase(id, owner));
          const card = createCardFromBase(id, side);
          rows.push({ id, owner, suppressed,
            allowed: canPlaceCard(side, card, 'environment', null, null),
            score: scoreAiEnvironment(card, side) });
        }
      }
      return rows;
    }, side);
    expect(rows.length).toBeGreaterThan(80);
    for (const row of rows) {
      expect(row.allowed, JSON.stringify(row)).toBe(row.id === 'seat_rules');
      if (row.id !== 'seat_rules') expect(row.score, JSON.stringify(row)).toBeLessThanOrEqual(0);
    }
  });

  test(`${side}: フィジカルスカイ・万豚記・シリーズを再使用せず、他の出席を選ぶ`, async ({ page }) => {
    await setup(page, side);
    const rows = await page.evaluate(side => {
      const own = state.players[side];
      state.players[oppositeSide(side)].life = 1;
      return ['physical_sky', 'wonton_ki', ...WONTON_SERIES_IDS].flatMap(id => {
        return [false, true].map(suppressed => {
          state.kashikashiActionTurn = suppressed ? state.actionTurn : null;
          state.environment = makeBoardCard(createCardFromBase(id, oppositeSide(side)));
          own.hand = [id, 'mini_test_star'].map(id => createCardFromBase(id, side));
          const before = JSON.stringify(state);
          const move = side === 'player' ? findTrainingAiPlayMove(side) : findAiPlayMove();
          return { id, suppressed, chosen: move?.card.baseId, zone: move?.zone,
            unchanged: before === JSON.stringify(state) };
        });
      });
    }, side);
    for (const row of rows) expect(row, JSON.stringify(row)).toMatchObject({
      chosen: 'mini_test_star', zone: 'seat', unchanged: true
    });
  });

  test(`${side}: 同名しかなければ配置せず、手札・戦意・環境・ログを変えない`, async ({ page }) => {
    await setup(page, side);
    const result = await page.evaluate(side => {
      const own = state.players[side];
      const card = createCardFromBase('wonton_ki', side);
      own.hand = [card];
      state.environment = makeBoardCard(createCardFromBase('wonton_ki', oppositeSide(side)));
      state.kashikashiActionTurn = state.actionTurn;
      const snapshot = () => JSON.stringify({ hand: own.hand.map(c => c.instanceId), will: own.will,
        life: own.life, deck: own.deck, trash: own.trash, environment: state.environment, log: state.log });
      const before = snapshot();
      const move = side === 'player' ? findTrainingAiPlayMove(side) : findAiPlayMove();
      const placed = placeCardFromHand(side, card.instanceId, 'environment', null, null, false);
      return { noMove: !move, placed, unchanged: before === snapshot() };
    }, side);
    expect(result).toEqual({ noMove: true, placed: false, unchanged: true });
  });

  test(`${side}: AIの実際の手番でも同名を繰り返さず、出席してターンを返す`, async ({ page }) => {
    await setup(page, side);
    await page.evaluate(side => {
      scheduleOpponentAI = () => {};
      scheduleTrainingTask = () => {};
      state.environment = makeBoardCard(createCardFromBase('physical_sky', oppositeSide(side)));
      for (const owner of ['player', 'opponent']) {
        state.players[owner].deck = Array.from({ length: 4 }, () => createCardFromBase('general_student', owner));
      }
      state.players[side].hand = ['physical_sky', 'mini_test_star', 'general_student'].map(id => createCardFromBase(id, side));
      window.environmentAiDone = false;
      (side === 'player' ? runTrainingLeftAI() : runOpponentAI()).then(() => { window.environmentAiDone = true; });
    }, side);
    await expect.poll(() => page.evaluate(() => window.environmentAiDone), { timeout: 15000 }).toBe(true);
    const result = await page.evaluate(side => ({
      next: state.currentSide, environment: state.environment.baseId,
      hand: state.players[side].hand.map(c => c.baseId),
      placed: listBoardRefs(side).map(getBoardCardFromRef).map(c => c.baseId),
      rejectedLogs: state.log.filter(text => text.includes('出席できません'))
    }), side);
    expect(result).toMatchObject({ next: side === 'player' ? 'opponent' : 'player',
      environment: 'physical_sky', hand: ['physical_sky'], rejectedLogs: [] });
    expect(result.placed).toEqual(expect.arrayContaining(['mini_test_star', 'general_student']));
  });

  test(`${side}: 別名の環境と明記された同名例外は上書きできる`, async ({ page }) => {
    await setup(page, side);
    const rows = await page.evaluate(side => {
      return [false, true].flatMap(suppressed => ['past_campus', 'seat_rules'].map(id => {
        state.kashikashiActionTurn = suppressed ? state.actionTurn : null;
        state.environment = makeBoardCard(createCardFromBase('seat_rules', oppositeSide(side)));
        const card = createCardFromBase(id, side);
        state.players[side].hand = [card];
        state.players[side].will = 10;
        const legal = canPlaceCard(side, card, 'environment', null, null);
        const placed = placeCardFromHand(side, card.instanceId, 'environment', null, null, false);
        return { id, suppressed, legal, placed, environment: state.environment.baseId,
          hand: state.players[side].hand.length, paid: 10 - state.players[side].will };
      }));
    }, side);
    for (const row of rows) {
      expect(row).toMatchObject({ legal: true, placed: true, environment: row.id, hand: 0 });
      expect(row.paid).toBeGreaterThan(0);
    }
  });
}
