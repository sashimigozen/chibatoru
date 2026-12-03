const { test, expect } = require('@playwright/test');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const url = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;

async function setup(page) {
  await page.goto(url);
  await page.evaluate(() => {
    startCardTest('general_student');
    scheduleOpponentAI = () => {};
    state.training.skipAnimations = true;
  });
  await expect.poll(() => page.evaluate(() => battlePresentationBusy())).toBe(false);
  await page.evaluate(() => {
    Object.assign(state, { phase: 'battle', currentSide: 'player', actionTurn: 9,
      testMode: false, environment: null, gameOver: false, log: [], noAttackUntilActionTurn: 0 });
    for (const side of ['player', 'opponent']) Object.assign(state.players[side], {
      life: 20, will: 10, maxWill: 10, hand: [], deck: [], trash: [], late: [],
      board: { teacher: null, seats: Array(9).fill(null) }
    });
    window.logTestSnapshot = () => JSON.stringify({
      players: Object.fromEntries(['player', 'opponent'].map(side => {
        const p = state.players[side];
        return [side, { hand: p.hand.map(c => c.instanceId), will: p.will, life: p.life,
          board: p.board, deck: p.deck, trash: p.trash, late: p.late }];
      })), environment: state.environment, log: state.log
    });
  });
}

test('拒否された出席・装備・条件付きの持ち物は、資源を消費せずログにも残さない', async ({ page }) => {
  await setup(page);
  const results = await page.evaluate(() => {
    const own = state.players.player;
    const rows = [];
    const attempt = (kind, use) => {
      const before = logTestSnapshot();
      rows.push({ kind, used: use(), unchanged: before === logTestSnapshot() });
    };
    const student = createCardFromBase('general_student', 'player'); own.hand = [student];
    attempt('wrong slot', () => placeCardFromHand('player', student.instanceId, 'environment', null, null, false));
    own.board.seats[0] = makeBoardCard(createCardFromBase('general_student', 'player'));
    attempt('occupied seat', () => placeCardFromHand('player', student.instanceId, 'seat', 'player', 0, false));
    for (const id of ['red_happi', 'quiet_please', 'handmade_ctoc']) {
      const item = createCardFromBase(id, 'player'); own.hand = [item];
      attempt(id, () => castItemOnCard('player', item, 'player', 'seat', 0, false));
    }
    for (const id of ['dry_meal_ticket', 'substitute_attendance', 'yutakun_yutakun', 'forbidden_book']) {
      const item = createCardFromBase(id, 'player'); own.hand = [item];
      attempt(id, () => castImmediateItem('player', item, false));
    }
    return rows;
  });
  for (const row of results) expect(row).toMatchObject({ used: false, unchanged: true });
});

test('攻撃を拒否した記録は残さず、実際に付与された攻撃制限はログと画面で確認できる', async ({ page }) => {
  await setup(page);
  await page.evaluate(() => {
    state.environment = makeBoardCard(createCardFromBase('meguro_library', 'opponent'));
    const card = makeBoardCard(createCardFromBase('general_student', 'player'));
    card.playedOnTurn = 1;
    state.players.player.board.seats[0] = card;
    render();
  });
  await expect.poll(() => page.evaluate(() => battleNewActionBlocked())).toBe(false);
  const result = await page.evaluate(async () => {
    const before = logTestSnapshot();
    state.selectedAttacker = { owner: 'player', zone: 'seat', index: 0 };
    await attackLife('opponent');
    const unchanged = before === logTestSnapshot();
    const item = createCardFromBase('handmade_ctoc', 'player');
    state.players.player.hand = [item];
    state.players.opponent.board.seats[0] = makeBoardCard(createCardFromBase('general_student', 'opponent'));
    const used = castItemOnCard('player', item, 'player', 'seat', 0, false);
    render();
    return { unchanged, used, log: state.log, locked: state.players.player.board.seats[0].sameNameAttackLocked };
  });
  expect(result).toMatchObject({ unchanged: true, used: true, locked: true });
  expect(result.log.some(text => text.includes('攻撃できなくなりました'))).toBe(true);
  await page.locator('#battleLogButton').click();
  await expect(page.locator('#log')).toContainText('お手製C to Cを使い');
  await expect(page.locator('#log')).not.toContainText('プレイヤーを攻撃できません');
});
