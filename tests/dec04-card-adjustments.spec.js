const { test, expect } = require("@playwright/test");
const { spawn } = require("node:child_process");
const net = require("node:net");
const { pathToFileURL } = require("node:url");
const path = require("node:path");
const catalog = require("../server/card-catalog.json");
const url = pathToFileURL(path.join(__dirname, "..", "index.html")).href;

async function openTest(page, id, name) {
  await page.goto(url);
  await page.locator("#homeNavDeckButton").click();
  await page.locator('[data-case-view="cards"]').click();
  await page.locator("#cardsCatalogSearch").fill(name);
  await page.locator(`[data-catalog-card="${id}"]`).click();
  await page.locator("#cardTestStartButton").click();
  await expect.poll(() => page.evaluate(() => battlePresentationBusy())).toBe(false);
  await page.evaluate(() => { state.training.skipAnimations = true; });
}

async function play(page, id, zone, index = null) {
  await page.evaluate(({ id, zone, index }) => {
    const card = state.players.player.hand.find(card => card.baseId === id);
    placeCardFromHand("player", card.instanceId, zone, "player", index, true);
  }, { id, zone, index });
  await expect.poll(() => page.evaluate(() => battleNewActionBlocked())).toBe(false);
}

test("環境破壊の成否で朝倉の攻撃力が変わる", async ({ page }) => {
  await openTest(page, "france_asakura", "フランスの朝倉");
  await play(page, "france_asakura", "teacher");
  expect(await page.evaluate(() => ({
    attack: state.players.player.board.teacher.attack,
    environment: state.environment,
    trash: state.players.player.trash.map(card => card.baseId)
  }))).toEqual({ attack: 6, environment: null, trash: ["cafeteria"] });
  await play(page, "france_asakura", "seat", 4);
  expect(await page.evaluate(() => state.players.player.board.seats[4].attack)).toBe(4);
  expect(await page.evaluate(() => {
    state.environment = makeBoardCard(createCardFromBase("cafeteria", "opponent"));
    const card = makeBoardCard(createCardFromBase("france_asakura", "player"));
    attendCard("player", card, "seat", 2, { attendanceSource: ATTENDANCE_SOURCE.GENERATED });
    return [card.attack, state.environment, state.players.opponent.trash[0].baseId];
  })).toEqual([6, null, "cafeteria"]);
});

test("鬼島哀は陽気なしの6/6に進化し、相手の学生だけにダメージを与える", async ({ page }) => {
  await openTest(page, "oni_shima_ai", "鬼島哀");
  await play(page, "oni_shima_ai", "seat", 4);
  await expect.poll(() => page.evaluate(() => {
    const own = state.players.player.board, enemy = state.players.opponent.board;
    const card = own.seats[4];
    return { attack: card.attack, hp: card.currentHp, cheerful: hasKeyword(card, "陽気"),
      defeated: enemy.seats[0] === null, student: enemy.seats[4].currentHp,
      vampire: enemy.seats[8].currentHp, teacher: enemy.teacher.currentHp };
  })).toEqual({ attack: 6, hp: 6, cheerful: false, defeated: true, student: 6, vampire: 10, teacher: 2 });
});

test("デザインフェアリーは1/2で、1行目の空席分だけ学生を移す", async ({ page }) => {
  await openTest(page, "fairy_t", "デザインフェアリー");
  await play(page, "fairy_t", "teacher");
  expect(await page.evaluate(() => ({
    hp: state.players.player.board.teacher.currentHp,
    first: state.players.opponent.board.seats.slice(0, 3).filter(Boolean).length,
    third: state.players.opponent.board.seats.slice(6).filter(Boolean).length
  }))).toEqual({ hp: 2, first: 3, third: 1 });
});

test("デーモンスレイヤーは3/3で、定規を生成して1枚引く", async ({ page }) => {
  await openTest(page, "lightning_n", "デザインデーモンスレイヤー");
  await play(page, "lightning_n", "teacher");
  expect(await page.evaluate(() => {
    const own = state.players.player;
    return [own.board.teacher.attack, own.board.teacher.currentHp,
      own.hand.filter(card => card.baseId === "ruler").length, own.deck.length];
  })).toEqual([3, 3, 2, 44]);
});

test("準伝学生は通常デッキに登録され、出席ターンに出席者へ攻撃できる", async ({ page }) => {
  await openTest(page, "jun_den_student", "準伝学生");
  await play(page, "jun_den_student", "seat", 4);
  const result = await page.evaluate(() => {
    const card = state.players.player.board.seats[4];
    const ids = getDeckEditorIds("");
    return [card.attack, card.currentHp, state.players.player.will, cardRulesText(card),
      canAttackSilently(card), DIRECT_DECK_CARD_IDS.has(card.baseId), ids[ids.indexOf(card.baseId) - 1]];
  });
  expect(result).toEqual([9, 9, 0, "[陽気]", true, true, "infight_shogi"]);
  expect(catalog.deckOrder[catalog.deckOrder.indexOf("jun_den_student") - 1]).toBe(result[6]);
});

test("どんぐりのカードテストで、出席したターンに残り戦意0でデッキから進化できる", async ({ page }) => {
  await openTest(page, "donguri", "どんぐり");
  const rules = await page.evaluate(() => cardRulesText(makePreviewCard("donguri", "player")));
  expect(rules).toContain("自分のデッキから「デザインデストロイファルコン」1枚を選ぶ。");
  expect(rules).toContain("このカードを含む手札の「どんぐり」2枚を使い");
  await play(page, "bird_a", "seat", 4);
  await page.evaluate(() => beginItemUse(state.players.player.hand.find(card => card.baseId === "donguri")));
  await page.locator('.board-card[data-owner="player"][data-index="4"]').click();
  await page.locator("#itemTargetConfirmButton").click();
  await page.locator("#threeGesturesHand button.card").first().click();
  expect(await page.evaluate(() => state.players.player.hand.filter(card => card.baseId === "donguri").length)).toBe(2);
  await page.locator("#threeGesturesConfirmButton").click();
  await expect.poll(() => page.evaluate(() => {
    const own = state.players.player;
    return [own.will, own.board.seats[4]?.baseId, own.trash.filter(card => card.baseId === "donguri").length, own.deck.length];
  })).toEqual([0, "demon_a_plus", 2, 44]);
});

for (const side of ["player", "opponent"]) test(`${side} AIは進化先をデッキから取り、手札の進化先を消費しない`, async ({ page }) => {
  await page.goto(url);
  const result = await page.evaluate(side => {
    startCardTest("donguri");
    Object.assign(state.training, { active: true, leftController: "ai", skipAnimations: true });
    state.currentSide = side;
    const own = state.players[side];
    own.will = 0;
    own.hand = ["donguri", "donguri", "demon_a_plus"].map(id => createCardFromBase(id, side));
    const deckCard = createCardFromBase("demon_a_plus", side);
    own.deck = [deckCard];
    own.board.teacher = makeBoardCard(createCardFromBase("bird_a", side));
    own.board.teacher.playedOnTurn = state.actionTurn;
    const used = side === "player" ? useTrainingYocchanItem(side, own.hand[0]) : useAiItem(own.hand[0]);
    return [used, own.board.teacher.instanceId === deckCard.instanceId, own.hand.map(c => c.baseId), own.deck.length, own.will];
  }, side);
  expect(result).toEqual([true, true, ["demon_a_plus"], 0, 0]);
});

test("オンラインのどんぐりはゲスト本人だけに候補を表示し、選んだカードで進化する", async ({ browser }) => {
  test.setTimeout(45_000);
  const port = await new Promise(resolve => {
    const probe = net.createServer();
    probe.listen(0, "127.0.0.1", () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
  const server = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], {
    env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "inherit"]
  });
  const contexts = [];
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("server startup timeout")), 5000);
      server.stdout.on("data", chunk => {
        if (!String(chunk).includes("listening")) return;
        clearTimeout(timer);
        resolve();
      });
      server.once("error", reject);
    });
    const gameUrl = new URL(url);
    gameUrl.searchParams.set("ws", `ws://127.0.0.1:${port}`);
    for (let i = 0; i < 2; i++) contexts.push(await browser.newContext({ viewport: { width: 1440, height: 900 } }));
    const [host, guest] = await Promise.all(contexts.map(context => context.newPage()));
    for (const page of [host, guest]) {
      await page.goto(gameUrl.href);
      await page.locator("#homeNavBattleButton").click();
      await page.locator("#onlinePrivateMatchButton").click();
    }
    await host.locator("#onlineCreateRoomButton").click();
    await expect.poll(() => host.evaluate(() => state.online.role)).toBe("host");
    await guest.locator(".private-code-entry > summary").click();
    await guest.locator("#onlineRoomInput").fill(await host.evaluate(() => state.online.roomCode));
    await guest.locator("#onlineJoinRoomButton").click();
    for (const page of [host, guest]) {
      await expect.poll(() => page.evaluate(() => state.online.connected)).toBe(true);
      await page.evaluate(() => {
        state.deckBuilder.counts.player = createAutoDeckCounts();
        document.querySelector("#onlineDeckSelect").dispatchEvent(new Event("change", { bubbles: true }));
      });
      await page.locator("#onlineReadyButton").click();
    }
    await expect.poll(() => host.evaluate(() => state.online.remoteReady)).toBe(true);
    await host.locator("#onlineStartButton").click();
    await expect.poll(() => guest.evaluate(() => state.online.started)).toBe(true);
    const chosen = await host.evaluate(() => {
      startCardTest("donguri");
      state.testMode = false;
      state.training.skipAnimations = true;
      state.currentSide = "opponent";
      const player = state.players.opponent;
      player.will = 0;
      player.hand = ["donguri", "donguri"].map(id => createCardFromBase(id, "opponent"));
      player.deck = ["demon_a_plus", "demon_a_plus", "ruler"].map(id => createCardFromBase(id, "opponent"));
      player.board.seats[4] = makeBoardCard(createCardFromBase("bird_a", "opponent"));
      player.board.seats[4].playedOnTurn = state.actionTurn;
      render();
      onlineBroadcastState(true);
      return player.deck[1].instanceId;
    });
    await expect.poll(() => guest.evaluate(() => state.players.player.hand.map(card => card.baseId))).toEqual(["donguri", "donguri"]);
    await expect.poll(() => guest.evaluate(() => battlePresentationBusy())).toBe(false);
    await guest.evaluate(() => beginItemUse(state.players.player.hand[0]));
    await guest.locator('.board-card[data-owner="player"][data-index="4"]').click();
    await guest.locator("#itemTargetConfirmButton").click();
    const choices = guest.locator("#threeGesturesHand button.card");
    await expect(choices).toHaveCount(2);
    await expect(host.locator("#threeGesturesStage")).toBeHidden();
    await choices.nth(1).click();
    await guest.locator("#threeGesturesConfirmButton").click();
    for (const [page, side] of [[host, "opponent"], [guest, "player"]]) {
      await expect.poll(() => page.evaluate(side => {
        const own = state.players[side];
        return [own.board.seats[4]?.instanceId, own.hand.length, own.trash.map(card => card.baseId)];
      }, side)).toEqual([chosen, 0, ["donguri", "donguri"]]);
    }
  } finally {
    await Promise.all(contexts.map(context => context.close()));
    server.kill("SIGTERM");
  }
});
