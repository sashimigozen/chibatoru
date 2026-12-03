const { test, expect } = require("@playwright/test");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const catalog = require("../server/card-catalog.json");
const url = pathToFileURL(path.join(__dirname, "../index.html")).href;
const original = "[キング]\n(キング)「***キング***」キング一キングをキングしてキングする。このキングにキングする。キング、これは[超キング]を持つ。";

async function waitForBoard(page) {
  await expect.poll(() => page.evaluate(() => battlePresentationBusy())).toBe(false);
}

for (const width of [1440, 390]) {
  test(`カード一覧から戴冠し、回復・肩代わりと金色の出席演出を確認 ${width}px`, async ({ page }, testInfo) => {
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto(url);
    await page.locator("#homeNavDeckButton").click();
    await page.locator('[data-case-view="cards"]').click();
    await page.locator("#cardsCatalogSearch").fill("キングキングキング");
    await page.locator('[data-catalog-card="triple_king"]').click();
    await page.locator("#cardTestStartButton").click();
    await waitForBoard(page);
    const king = page.locator('.hand-card[data-base-id="triple_king"]');
    await expect(king.locator(".card-art-panel")).not.toHaveCSS("background-image", /triple-king-rust\.jpg/);
    await expect(king.locator(".card-art-name")).toBeVisible();
    await expect(king.locator(".card-art-panel")).toHaveCSS("box-shadow", /rgba\(131, 82, 53/);
    await king.click();
    const preview = page.locator("#battleCardPreview");
    await expect(preview.locator(".battle-card-preview-rules strong em")).toHaveText("キング");
    await expect(preview.locator(".triple-king-detail")).toContainText("戦意3／攻撃力3／体力3/3");
    await expect(preview.locator(".card-effect-panel .stat-attack")).toHaveText("キング");
    await page.screenshot({ path: testInfo.outputPath("rust.png") });
    await preview.locator("[data-preview-any-hand-fusion]").click();
    const choice = page.locator("#threeGesturesHand .mulligan-card");
    await expect(choice).toHaveCount(3);
    await expect(page.locator("#threeGesturesConfirmButton")).toBeDisabled();
    for (const card of await choice.all()) await card.click();
    await page.locator("#threeGesturesConfirmButton").click();
    const fusion = page.locator(".royal-fusion");
    const centerCard = fusion.locator(".royal-fusion-anchor");
    await expect(centerCard.locator(".card-art-name")).toBeVisible();
    await expect(fusion.locator(".fusion-visual-card:not(.royal-fusion-anchor, .fusion-result) .card-name"))
      .toHaveText(["アグロキング", "アグロキング", "アグロキング"]);
    expect(await centerCard.evaluate(card => {
      const r = card.getBoundingClientRect();
      return Math.abs(r.x + r.width / 2 - innerWidth / 2) + Math.abs(r.y + r.height / 2 - innerHeight / 2);
    })).toBeLessThan(1.5);
    const crown = fusion.locator(".royal-fusion-crown");
    await expect(fusion).not.toContainText("超キング");
    await expect.poll(() => crown.evaluate(image => Number(getComputedStyle(image).opacity)),
      { intervals: [25, 40, 65] }).toBeGreaterThan(.95);
    expect(await crown.evaluate(image => {
      const picture = image.getBoundingClientRect();
      const card = image.parentElement.querySelector(".card-scale-stage").getBoundingClientRect();
      return image.naturalWidth > 0 && picture.top >= 0 && picture.bottom < card.top
        && Math.abs(picture.x + picture.width / 2 - card.x - card.width / 2) < 1.5;
    })).toBe(true);
    await expect(fusion.locator(".fusion-result .card-art-name")).toBeVisible();
    await expect(fusion.locator(".fusion-result .card-art-panel")).not.toHaveCSS("background-image", /triple-king-crown\.jpg/);
    await page.screenshot({ path: testInfo.outputPath("fusion-crown.png") });
    await waitForBoard(page);
    await expect(king).toHaveClass(/crowned/);
    await expect(king.locator(".card-art-panel")).not.toHaveCSS("background-image", /triple-king-crown\.jpg/);
    await expect(king.locator(".card-art-name")).toBeVisible();
    await expect(king.locator(".card-art-panel")).toHaveCSS("box-shadow", /rgba\(199, 152, 74/);
    expect(await king.locator(".card-art-panel").evaluate(panel => {
      const shine = getComputedStyle(panel, "::after");
      return [shine.animationName, shine.backgroundSize];
    })).toEqual(["royal-hand-shine", "220% 8px, 220% 8px, 8px 260%, 8px 260%"]);
    await expect(king.locator(".card-art-name")).toHaveText("キングキングキング");
    await page.screenshot({ path: testInfo.outputPath("crowned-hand.png") });
    await king.click();
    await expect(preview.locator(".triple-king-detail")).toContainText("戦意6／攻撃力6／体力9/9");
    await expect(preview.locator(".battle-card-preview-rules")).toContainText("[超キング]");
    await expect(preview.locator(".battle-card-preview-rules")).toContainText("[陽気]");
    await page.locator('#playerSeatGrid .slot[data-index="4"]').click();
    const reveal = page.locator("#playRevealOverlay.royal-reveal-active");
    await expect(reveal).toBeVisible();
    await expect(reveal.locator(".play-reveal-card > *")).toHaveCount(2);
    await expect(reveal.locator(".play-reveal-card .card")).toHaveCount(0);
    const royalTitle = reveal.locator(".royal-attendance-title");
    await expect(royalTitle).toHaveText("超キング");
    await expect(reveal.locator("img.royal-attendance-crown")).toHaveAttribute("src", "./assets/triple-king-crown.jpg");
    await expect(royalTitle).toHaveCSS("opacity", "1");
    const frame = await reveal.evaluate(overlay => {
      const board = overlay.getBoundingClientRect();
      const crown = overlay.querySelector(".royal-attendance-crown");
      const art = crown.getBoundingClientRect();
      const title = overlay.querySelector(".royal-attendance-title").getBoundingClientRect();
      return {
        offsetX: Math.abs(art.x + art.width / 2 - (board.x + board.width / 2)),
        offsetY: Math.abs(art.y + art.height / 2 - (board.y + board.height / 2)),
        artFits: art.top >= board.top && art.bottom <= board.bottom && art.left >= board.left && art.right <= board.right,
        titleFits: title.top >= art.bottom && title.bottom <= board.bottom && title.left >= board.left && title.right <= board.right,
        loaded: crown.naturalWidth > 0,
        emblem: getComputedStyle(overlay, "::after").animationName
      };
    });
    expect(frame.offsetX).toBeLessThan(1.5);
    expect(frame.offsetY).toBeLessThan(1.5);
    expect(frame.artFits && frame.loaded).toBe(true);
    expect(frame.titleFits).toBe(true);
    expect(frame.emblem).toBe("royal-attendance-emblem");
    await page.screenshot({ path: testInfo.outputPath("coronation.png") });
    await waitForBoard(page);
    await expect(reveal).toHaveCount(0);
    const placedKing = page.locator('#playerSeatGrid .board-card.crowned[data-index="4"]');
    await expect(placedKing.locator(".field-card-art-name")).toHaveText("キングキングキング");
    await expect(placedKing.locator(".field-card-art-name")).not.toHaveCSS("background-image", /triple-king-crown\.jpg/);
    await expect(placedKing.locator(".field-stat.attack")).toHaveText("6");
    await expect(placedKing.locator(".field-stat.hp")).toHaveText("9");
    const studentBadgeSize = await page.locator('#playerSeatGrid .board-card[data-index="3"] .field-stat.hp')
      .evaluate(badge => getComputedStyle(badge).fontSize);
    await expect(placedKing.locator(".field-stat.hp")).toHaveCSS("font-size", studentBadgeSize);
    expect(await placedKing.locator(".field-card-art-name").evaluate(name =>
      name.scrollHeight <= name.clientHeight && name.scrollWidth <= name.clientWidth)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath("crowned-board.png") });
    expect(await page.evaluate(() => [1, 3, 4, 5].map(i => {
      const c = state.players.player.board.seats[i];
      return [c.name, c.attack, c.currentHp];
    }))).toEqual([
      ["一般学生", 2, 2], ["一般学生", 4, 4], ["キングキングキング", 6, 9], ["一般学生", 4, 4]
    ]);
    for (const i of [3, 5]) {
      await page.locator(`#playerSeatGrid .board-card[data-index="${i}"]`).click();
      await page.locator(`#opponentSeatGrid .board-card[data-index="${i}"]`).click();
      await waitForBoard(page);
    }
    expect(await page.evaluate(() => [3, 4, 5].map(i => state.players.player.board.seats[i].currentHp))).toEqual([4, 7, 2]);
    await expect(placedKing.locator(".field-stat.hp")).toHaveText("7");
    expect(errors).toEqual([]);
  });
}

test("融合していないキングも手札ではキング、盤面では3/3と表示する", async ({ page }) => {
  await page.goto(url);
  await page.evaluate(() => startCardTest("triple_king"));
  await waitForBoard(page);
  const hand = page.locator('.hand-card[data-base-id="triple_king"]');
  await expect(hand.locator(".card-effect-panel .stat-attack")).toHaveText("キング");
  await expect(hand.locator(".card-effect-panel .stat-hp")).toHaveText("キング");
  await hand.click();
  await page.locator('#playerSeatGrid .slot[data-index="4"]').click();
  await waitForBoard(page);
  const king = page.locator('#playerSeatGrid .board-card.triple-king:not(.crowned)[data-index="4"]');
  await expect(king.locator(".field-stat.attack")).toHaveText("3");
  await expect(king.locator(".field-stat.hp")).toHaveText("3");
});

test("動きを減らす設定では狭い画面でも戴冠を静止表示し、出席を完了する", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(url);
  await page.evaluate(() => {
    startCardTest("triple_king");
    state.training.skipAnimations = true;
    const [king, ...materials] = state.players.player.hand;
    fuseAnyHandCards("player", king.instanceId, materials.slice(0, 3).map(card => card.instanceId));
  });
  await waitForBoard(page);
  await page.evaluate(() => {
    state.training.skipAnimations = false;
    playCard(state.players.player.hand[0].instanceId, "seat", "player", 4);
  });
  const reveal = page.locator("#playRevealOverlay.royal-reveal-active");
  await expect(reveal).toBeVisible();
  await expect(reveal.locator(".play-reveal-card")).toHaveCSS("animation-name", "none");
  const title = reveal.locator(".royal-attendance-title");
  await expect(title).toHaveText("超キング");
  expect(await title.evaluate(banner => banner.getBoundingClientRect().bottom <= innerHeight)).toBe(true);
  await waitForBoard(page);
  await expect(page.locator('#playerSeatGrid .board-card.crowned[data-index="4"]')).toBeVisible();
});

test("登録と本文、素材・戦意・ターンごとの制限、校外での分解を確認", async ({ page }) => {
  await page.goto(url);
  const result = await page.evaluate(() => {
    startCardTest("triple_king");
    state.training.skipAnimations = true;
    const player = state.players.player;
    const king = player.hand[0];
    const ids = player.hand.slice(1, 4).map(c => c.instanceId);
    const rules = cardRulesText(king);
    const invalid = [
      fuseAnyHandCards("player", king.instanceId, ids.slice(0, 2)),
      fuseAnyHandCards("player", king.instanceId, [ids[0], ids[1], ids[1]]),
      fuseAnyHandCards("player", king.instanceId, [ids[0], ids[1], player.hand[4].instanceId])
    ];
    const fused = fuseAnyHandCards("player", king.instanceId, ids);
    player.will = 5;
    const affordableAtFive = placeCardFromHand("player", king.instanceId, "seat", "player", 4, false);
    player.will = 6;
    const placed = placeCardFromHand("player", king.instanceId, "seat", "player", 4, false);
    const kingOnBoard = player.board.seats[4];
    const immediateAttack = canAttackSilently(kingOnBoard);
    const immediateFace = canSelectedAttackerTargetLife("opponent", { attacker: kingOnBoard, ignoreAttention: true });
    const ally = player.board.seats[3];
    const target = state.players.opponent.board.seats[3];
    const counter = [aiAttackCounterDamage(ally, target), findTripleKingProtector(player.board.seats[1], 2)];
    resolveCardAttack(ally, target);
    const afterUse = aiAttackCounterDamage(ally, target);
    state.actionTurn += 2;
    const nextTurn = aiAttackCounterDamage(ally, target);
    destroyBoardCard({ owner: "player", zone: "seat", index: 4 });
    return {
      rules, invalid, fused, affordableAtFive, placed, counter, afterUse, nextTurn, immediateAttack, immediateFace,
      trash: player.trash.map(c => [c.baseId, c.cost]),
      catalogNeighbors: getDeckEditorIds("").slice(getDeckEditorIds("").indexOf("triple_king") - 1).slice(0, 3)
    };
  });
  expect(result).toEqual({
    rules: original, invalid: [false, false, false], fused: true, affordableAtFive: false, placed: true,
    counter: [0, null], afterUse: 2, nextTurn: 0, immediateAttack: true, immediateFace: false,
    trash: [["aggro_king", 1], ["aggro_king", 1], ["aggro_king", 1], ["triple_king", 3]],
    catalogNeighbors: ["dream_park_student", "triple_king", "ta_squad"]
  });
  const content = readFileSync(path.join(__dirname, "../カード管理台帳.html"), "utf8");
  const ledger = JSON.parse(content.match(/const CARDS = (\[[^\r\n]*\]);/)[1]);
  expect(ledger.find(c => c.id === "triple_king")).toMatchObject({ effect: original, statLabel: "キング" });
  expect(catalog.deckOrder.slice(catalog.deckOrder.indexOf("triple_king") - 1).slice(0, 3)).toEqual(result.catalogNeighbors);
});

test("CPUは必要戦意と同じ行の強化を評価し、3枚だけ融合する", async ({ page }) => {
  await page.goto(url);
  expect(await page.evaluate(() => {
    startCardTest("triple_king");
    state.training.skipAnimations = true;
    state.currentSide = "opponent";
    const own = state.players.opponent;
    own.hand = ["triple_king", "aggro_king", "ruler", "aggro_king", "aggro_king"].map(id => createCardFromBase(id, "opponent"));
    own.will = 5;
    const atFive = tryFuseAnyHandCardForAi("opponent");
    own.will = 6;
    const atSix = tryFuseAnyHandCardForAi("opponent");
    const king = own.hand[0];
    const goodRow = scoreAiPlacementAuras("opponent", king, "seat", 4);
    const emptyRow = scoreAiPlacementAuras("opponent", king, "seat", 1);
    return [atFive, atSix, isCrownedTripleKing(king), own.hand.map(c => c.baseId), goodRow > emptyRow];
  })).toEqual([false, true, true, ["triple_king", "ruler"], true]);
});
