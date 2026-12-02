const { test, expect } = require('@playwright/test');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const url = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;

async function openConsent(page) {
  await page.goto(url);
  await page.evaluate(() => {
    startCardTest('wonton_ki');
    scheduleOpponentAI = () => {};
    state.training.skipAnimations = true;
  });
  await expect.poll(() => page.evaluate(() => battlePresentationBusy())).toBe(false);
  await page.evaluate(() => playCard(state.players.player.hand.find(c => c.baseId === 'wonton_ki').instanceId, 'environment', 'player'));
  await expect.poll(() => page.evaluate(() => battlePresentationBusy())).toBe(false);
  await page.locator('#endTurnButton').click({ force: true });
  await expect(page.locator('#wontonExchangeConsentModal')).toBeVisible();
}

for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }]) {
  test(`${viewport.width}×${viewport.height}: カード・本文・使う／使わないを同じ確認レイアウトで表示`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await openConsent(page);
    const modal = page.locator('#wontonExchangeConsentModal');
    await expect(modal.getByRole('heading')).toHaveText('万豚記の効果を使いますか？');
    await expect(modal.locator('.item-confirm-card .card')).toHaveCount(1);
    await expect(modal.locator('#wontonExchangeConsentText')).toContainText('校外エリアへ送ってもよい。');
    await expect(modal.locator('[data-related-card]')).toHaveCount(0);
    const peek = modal.getByRole('button', { name: '講義室を見る', exact: true });
    await expect(peek).toHaveClass('selection-peek-button');
    await expect(peek.locator('.eye-icon.closed')).toHaveCount(1);
    await expect(peek).toHaveText('');
    await expect(page.locator('#threeGesturesStage')).toBeHidden();
    const box = await modal.locator('.item-confirm-dialog').boundingBox();
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    await page.screenshot({ path: test.info().outputPath('wonton-consent.png') });
    await modal.getByRole('button', { name: '使わない', exact: true }).click();
    await expect(modal).toBeHidden();
    await expect.poll(() => page.evaluate(() => state.currentSide)).toBe('opponent');
    expect(await page.evaluate(() => state.players.player.trash.map(c => c.baseId))).toEqual([]);
  });
}

test('講義室を確認して戻れ、使うを選んでから手札1枚を送る', async ({ page }) => {
  await openConsent(page);
  const modal = page.locator('#wontonExchangeConsentModal');
  await modal.getByRole('button', { name: '講義室を見る', exact: true }).click();
  await expect(modal).toBeHidden();
  await expect(page.locator('#threeGesturesStage')).toBeHidden();
  await page.locator('#selectionPeekReturnButton').click();
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: '使う', exact: true }).click();
  await expect(modal).toBeHidden();
  await expect(page.locator('#threeGesturesStage')).toBeVisible();
  const id = await page.evaluate(() => state.pendingCardChoice.cards.find(c => c.baseId === 'wonton_greeting').instanceId);
  await page.locator(`#threeGesturesHand [data-card-id="${id}"]`).click();
  await page.screenshot({ path: test.info().outputPath('wonton-hand-choice.png') });
  await page.locator('#threeGesturesConfirmButton').click();
  await expect.poll(() => page.evaluate(() => fusionTasksBusy())).toBe(false);
  expect(await page.evaluate(() => ({ count: wontonCount('player'), trash: state.players.player.trash.map(c => c.baseId) })))
    .toEqual({ count: 1, trash: ['wonton_greeting'] });
});

test('対戦を切り替えた後に古い確認画面を残さない', async ({ page }) => {
  await openConsent(page);
  await page.evaluate(() => startCardTest('general_student'));
  await expect(page.locator('#wontonExchangeConsentModal')).toBeHidden();
  expect(await page.evaluate(() => state.pendingCardChoice)).toBeNull();
});
