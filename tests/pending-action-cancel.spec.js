const { test, expect } = require('@playwright/test');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const url = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
test.use({ viewport: { width: 1440, height: 900 }, hasTouch: true });

test.beforeEach(async ({ page }) => {
  await page.goto(url);
  await page.evaluate(() => {
    startCardTest('corridor_student'); scheduleOpponentAI = () => {};
    state.training.skipAnimations = true; state.environment = null;
    for (const side of ['player', 'opponent']) Object.assign(state.players[side], {
      board: { teacher: null, seats: Array(9).fill(null) }, hand: [], deck: [], trash: [], will: 10, maxWill: 10, life: 20
    });
    render();
  });
  await expect.poll(() => page.evaluate(() => battlePresentationBusy())).toBe(false);
  await expect(page.locator('[data-cancel-pending-action]')).toHaveCount(0);
});

const outside = async page => {
  if (page.viewportSize().width < 1000) await page.touchscreen.tap(5, 5);
  else await page.mouse.click(5, 5);
};
const handState = page => page.evaluate(() => ({
  ids: state.players.player.hand.map(c => c.instanceId), will: state.players.player.will,
  trash: state.players.player.trash.map(c => c.instanceId), selected: state.selectedHandId,
  choice: state.pendingCardChoice?.mode || null
}));

test('4種類の手札融合は素材選択後も範囲外クリック・タップで消費せず取り消せる', async ({ page }) => {
  const cases = [
    ['openAnyHandFusionChoice', ['private_teacher', 'general_student']],
    ['openHorseFusionChoice', ['fusion_uma', 'fusion_maibo']],
    ['openRulerFusionChoice', ['ruler', 'ruler']],
    ['openUtaFusionChoice', ['tsurai_nara', 'yuta']]
  ];
  for (const width of [1440, 844]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 390 });
    for (const [open, ids] of cases) {
      await page.evaluate(ids => { state.players.player.hand = ids.map(id => createCardFromBase(id, 'player')); render(); }, ids);
      const before = await handState(page);
      await page.evaluate(open => window[open](state.players.player.hand[0]), open);
      await expect(page.locator('#threeGesturesStage')).toBeVisible();
      await page.locator('#threeGesturesHand button.card').first().click();
      await expect.poll(() => page.evaluate(() => state.pendingCardChoice?.selectedIds.length)).toBe(1);
      if (width === 1440) await page.mouse.click(5, 5);
      else await page.touchscreen.tap(5, 5);
      await expect(page.locator('#threeGesturesStage')).toBeHidden();
      expect(await handState(page)).toEqual(before);
      expect(await page.evaluate(() => battleNewActionBlocked())).toBe(false);
    }
  }
});

test('選択パネル内は閉じず、範囲外で取り消して選び直せる', async ({ page }) => {
  await page.evaluate(() => {
    state.players.player.hand = ['private_teacher', 'general_student'].map(id => createCardFromBase(id, 'player'));
    openAnyHandFusionChoice(state.players.player.hand[0]);
  });
  await page.locator('#threeGesturesTitle').click();
  await expect(page.locator('#threeGesturesStage')).toBeVisible();
  await outside(page);
  await expect(page.locator('#threeGesturesStage')).toBeHidden();
  await page.evaluate(() => openAnyHandFusionChoice(state.players.player.hand[0]));
  await page.locator('#threeGesturesHand button.card').first().click();
  await page.locator('#threeGesturesConfirmButton').click();
  await expect.poll(() => page.evaluate(() => state.players.player.hand.length)).toBe(1);
});

test('出席前の効果選択を取り消すと、教卓・戦意・デッキを変更せず戻れる', async ({ page }) => {
  await page.evaluate(() => {
    state.players.player.hand = [createCardFromBase('cornering_lecturer', 'player')];
    playCard(state.players.player.hand[0].instanceId, 'teacher', 'player');
  });
  await expect(page.locator('#threeGesturesStage')).toHaveClass(/effect-mode-choice/);
  await outside(page);
  expect(await page.evaluate(() => ({ choice: state.pendingCardChoice, hand: state.players.player.hand.map(c => c.baseId),
    desk: state.players.player.board.teacher, will: state.players.player.will, deck: state.players.player.deck.length })))
    .toEqual({ choice: null, hand: ['cornering_lecturer'], desk: null, will: 10, deck: 0 });
  await page.evaluate(() => playCard(state.players.player.hand[0].instanceId, 'teacher', 'player'));
  await expect(page.locator('#threeGesturesStage')).toBeVisible();
});

test('持ち物はPC・タップとも盤面の対象外を押すと消費せず取り消せ、再使用できる', async ({ page }) => {
  await page.evaluate(() => {
    state.players.player.board.seats[0] = makeBoardCard(createCardFromBase('general_student', 'player'));
    state.players.player.hand = [createCardFromBase('padlock', 'player')];
  });
  const selector = await page.evaluate(() => tutorialRefSelector({ owner: 'player', zone: 'seat', index: 0 }));
  const blank = await page.evaluate(() => tutorialRefSelector({ owner: 'opponent', zone: 'seat', index: 8 }));
  for (const viewport of [{ width: 1440, height: 900 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    await page.evaluate(() => beginItemUse(state.players.player.hand[0]));
    await page.locator(selector).click();
    await expect(page.locator('#itemTargetConfirmButton')).toBeEnabled();
    if (viewport.width < 1000) await page.locator(blank).tap();
    else await page.locator(blank).click();
    expect(await page.evaluate(() => ({ pending: state.pendingDestroyItem, will: state.players.player.will,
      hand: state.players.player.hand.map(c => c.baseId), locked: isPadlocked(state.players.player.board.seats[0]) })))
      .toEqual({ pending: null, will: 10, hand: ['padlock'], locked: false });
  }
  await page.evaluate(() => beginItemUse(state.players.player.hand[0]));
  await page.locator(selector).click();
  await page.locator('#itemTargetConfirmButton').click();
  await expect.poll(() => page.evaluate(() => isPadlocked(state.players.player.board.seats[0]))).toBe(true);
});

test('オンラインゲストの使用前キャンセルはコマンドを送信しない', async ({ page }) => {
  await page.evaluate(() => {
    state.online.role = 'guest'; state.online.started = true;
    onlineCanSendCommand = () => true;
    window.sentCommands = 0; onlineSendCommand = () => { window.sentCommands++; return true; };
    state.players.player.hand = ['ruler', 'ruler'].map(id => createCardFromBase(id, 'player'));
    openRulerFusionChoice(state.players.player.hand[0]);
  });
  await outside(page);
  expect(await page.evaluate(() => [window.sentCommands, state.players.player.hand.length, state.pendingCardChoice])).toEqual([0, 2, null]);
});

test('使用済みピニゲの効果選択は取り消さず、必要な効果を最後まで処理できる', async ({ page }) => {
  await page.evaluate(() => {
    const card = createCardFromBase('pinige', 'player'); state.players.player.hand = [card];
    castPinige('player', card);
  });
  await expect.poll(() => page.evaluate(() => state.pendingCardChoice?.context?.kind)).toBe('point_modes');
  expect(await page.evaluate(() => cancellableBattleSelection())).toBe(false);
  await page.mouse.click(5, 5);
  expect(await page.evaluate(() => state.pendingCardChoice?.context?.kind)).toBe('point_modes');
  await page.locator('.effect-mode-option').nth(0).click();
  await page.locator('.effect-mode-option').nth(1).click();
  await expect.poll(() => page.evaluate(() => fusionTasksBusy())).toBe(false);
  expect(await page.evaluate(() => state.players.player.trash.some(c => c.baseId === 'pinige'))).toBe(true);
});

test('非公開のデッキ上を確認済みの選択は範囲外を押しても取り消さない', async ({ page }) => {
  await page.evaluate(() => {
    const item = createCardFromBase('three_gestures', 'player'); state.players.player.hand = [item];
    state.players.player.deck = Array.from({ length: 6 }, () => createCardFromBase('general_student', 'player'));
    openThreeGesturesSelection(item);
  });
  expect(await page.evaluate(() => cancellableBattleSelection())).toBe(false);
  await page.mouse.click(5, 5);
  expect(await page.evaluate(() => Boolean(state.pendingThreeGestures))).toBe(true);
  for (let i = 0; i < 3; i++) await page.locator('#threeGesturesHand button.card').nth(i).click();
  await page.locator('#threeGesturesConfirmButton').click();
  await expect(page.locator('#threeGesturesStage')).toBeHidden();
});
