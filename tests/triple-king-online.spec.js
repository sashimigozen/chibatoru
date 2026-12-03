const { test, expect } = require("@playwright/test");
const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const baseDeck = require("./fixtures/lo-final-lecture-deck.json");

test("ゲストの融合・金の冠・出席・肩代わりがホストと観戦者に同期", async ({ browser }) => {
  test.setTimeout(90000);
  const port = await new Promise(resolve => {
    const probe = net.createServer();
    probe.listen(0, "127.0.0.1", () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
  const url = pathToFileURL(path.join(__dirname, "../index.html"));
  url.searchParams.set("ws", `ws://127.0.0.1:${port}`);
  const server = spawn(process.execPath, [path.join(__dirname, "../server/server.js")], {
    env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"]
  });
  const contexts = [];
  const errors = [];
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("WS startup timeout")), 5000);
      server.stdout.on("data", chunk => {
        if (String(chunk).includes("listening")) { clearTimeout(timeout); resolve(); }
      });
      server.once("error", error => { clearTimeout(timeout); reject(error); });
    });
    contexts.push(await browser.newContext(), await browser.newContext(), await browser.newContext());
    const [host, guest, spectator] = await Promise.all(contexts.map(c => c.newPage()));
    for (const page of [host, guest, spectator]) {
      page.on("pageerror", error => errors.push(error.message));
      await page.goto(url.href);
      await page.locator("#homeNavBattleButton").click();
    }
    for (const page of [host, guest]) await page.locator("#onlinePrivateMatchButton").click();
    await host.locator("#onlineCreateRoomButton").click();
    await expect.poll(() => host.evaluate(() => state.online.role)).toBe("host");
    const room = await host.evaluate(() => state.online.roomCode);
    await guest.locator(".private-code-entry > summary").click();
    await guest.locator("#onlineRoomInput").fill(room);
    await guest.locator("#onlineJoinRoomButton").click();
    const counts = { ...baseDeck.counts };
    counts[Object.keys(counts).find(key => counts[key] > 0)] -= 1;
    counts.triple_king = 1;
    for (const page of [host, guest]) {
      await expect.poll(() => page.evaluate(() => state.online.connected)).toBe(true);
      await page.evaluate(deck => {
        state.deckBuilder.counts.player = deck;
        document.getElementById("onlineDeckSelect").dispatchEvent(new Event("change", { bubbles: true }));
      }, counts);
      await page.locator("#onlineReadyButton").click();
    }
    await expect.poll(() => host.evaluate(() => state.online.remoteReady)).toBe(true);
    await host.locator("#onlineStartButton").click();
    await expect.poll(() => guest.evaluate(() => state.online.started)).toBe(true);
    await spectator.locator("#onlineSpectateButton").click();
    await spectator.locator("#onlineSpectateRoomInput").fill(room);
    await spectator.locator("#onlineSpectateSearchButton").click();
    await expect.poll(() => spectator.evaluate(() => state.online.started)).toBe(true);
    const seq = await host.evaluate(() => {
      startCardTest("triple_king");
      state.testMode = false;
      state.phase = "battle";
      state.currentSide = "opponent";
      state.training.skipAnimations = false;
      const owner = "opponent";
      const player = state.players[owner];
      player.hand = ["triple_king", "aggro_king", "aggro_king", "aggro_king"].map(id => createCardFromBase(id, owner));
      player.board = { teacher: null, seats: Array(9).fill(null) };
      player.board.seats[3] = makeBoardCard(createCardFromBase("general_student", owner));
      player.board.seats[3].playedOnTurn = 0;
      player.board.seats[3].currentHp = 1;
      player.will = 8;
      state.players.player.board.seats[3] = makeBoardCard(createCardFromBase("general_student", "player"));
      render();
      onlineBroadcastState(true);
      return state.online.lastSnapshotSeq;
    });
    for (const page of [guest, spectator]) await expect.poll(() => page.evaluate(() => state.online.lastSnapshotSeq)).toBeGreaterThanOrEqual(seq);
    await expect.poll(() => guest.evaluate(() => battlePresentationBusy())).toBe(false);
    await guest.locator('.hand-card[data-base-id="triple_king"]').click();
    await guest.locator("[data-preview-any-hand-fusion]").click();
    const materials = guest.locator("#threeGesturesHand .mulligan-card");
    await expect(materials).toHaveCount(3);
    for (const card of await materials.all()) await card.click();
    await guest.locator("#threeGesturesConfirmButton").click();
    await Promise.all([host, guest, spectator].map(page =>
      expect(page.locator(".royal-fusion .royal-fusion-title")).toHaveText("超キング")));
    await expect(guest.locator(".hand-card.triple-king")).toHaveClass(/crowned/);
    await expect.poll(() => guest.evaluate(() => battlePresentationBusy())).toBe(false);
    await guest.locator(".hand-card.triple-king").click();
    await guest.locator('#playerSeatGrid .slot[data-index="4"]').click();
    await Promise.all([host, guest, spectator].map(page =>
      expect(page.locator("#playRevealOverlay.royal-reveal-active .play-reveal-card > :only-child"))
        .toHaveClass("royal-attendance-crown")));
    for (const page of [host, guest, spectator]) {
      const crowned = page.locator(".board-card.triple-king.crowned");
      await expect(crowned.locator(".field-stat.attack")).toHaveText("6");
      await expect(crowned.locator(".field-stat.hp")).toHaveText("9");
      await expect.poll(() => page.evaluate(() => battlePresentationBusy())).toBe(false);
      const side = page === guest ? "player" : "opponent";
      expect(await page.evaluate(owner => {
        const king = state.players[owner].board.seats[4];
        return [canAttackSilently(king), canSelectedAttackerTargetLife(oppositeSide(owner), { attacker: king, ignoreAttention: true })];
      }, side)).toEqual([true, false]);
    }
    await guest.locator('#playerSeatGrid .board-card[data-index="3"]').click();
    await guest.locator('#opponentSeatGrid .board-card[data-index="3"]').click();
    for (const page of [host, guest, spectator]) {
      const side = page === guest ? "player" : "opponent";
      await expect.poll(() => page.evaluate(owner => {
        const player = state.players[owner];
        return [player.will, player.board.seats[3]?.currentHp, player.board.seats[4]?.currentHp, player.board.seats[4]?.handFusionStored?.length];
      }, side)).toEqual([2, 4, 7, 3]);
      await expect(page.locator(".board-card.triple-king.crowned .field-stat.hp")).toHaveText("7");
    }
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(contexts.map(c => c.close()));
    server.kill("SIGTERM");
  }
});
