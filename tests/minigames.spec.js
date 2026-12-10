const { test, expect } = require("@playwright/test");
const { spawn } = require("node:child_process");
const { createServer } = require("node:net");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { isQuizAnswer, quizQuestionList, quizRounds } = require("../server/minigames/questions.cjs");
const createQuizQuestions = require("../server/minigames/quiz-questions.cjs");

let server;
let port;

test.beforeAll(async () => {
  const reservation = createServer();
  await new Promise((resolve, reject) => {
    reservation.once("error", reject);
    reservation.listen(0, "127.0.0.1", resolve);
  });
  port = reservation.address().port;
  await new Promise(resolve => reservation.close(resolve));
  server = spawn(process.execPath, [path.join(__dirname, "../server/server.js")], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"]
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("ミニゲームのテストサーバーが起動しませんでした")), 5000);
    server.stdout.on("data", chunk => {
      if (!chunk.toString().includes("listening on")) return;
      clearTimeout(timeout);
      resolve();
    });
    server.once("error", reject);
  });
});

test.afterAll(() => server?.kill("SIGTERM"));

async function joinRoom(host, guest, mode) {
  const url = pathToFileURL(path.join(__dirname, "../minigames/index.html"));
  url.searchParams.set("mode", mode);
  url.searchParams.set("ws", `ws://127.0.0.1:${port}`);
  await Promise.all([host.goto(url.href), guest.goto(url.href)]);
  await host.locator("#create").click();
  await expect(host.locator("#copy")).toHaveText(/^\d{6}$/);
  await guest.locator("#code").fill(await host.locator("#copy").textContent());
  await guest.locator("#join").click();
  await expect(guest.locator("#roomSettings")).toBeVisible();
}

async function enterSeconds(page, key, value) {
  const input = page.locator("#duration-" + key);
  await input.fill(value);
  await input.press("Enter");
}

test("早押しの制限時間が1秒刻みで同期され、時間切れの入力を次回に持ち越さない", async ({ page: host, context }, testInfo) => {
  const guest = await context.newPage();
  await joinRoom(host, guest, "quiz");
  await expect(guest.locator("#duration-seconds")).toBeDisabled();
  await enterSeconds(host, "seconds", "２３");
  await expect(guest.locator("#duration-seconds")).toHaveValue("23");
  await host.getByRole("button", { name: "1問の制限時間を長くする" }).dblclick();
  await expect(guest.locator("#duration-seconds")).toHaveValue("25");
  await enterSeconds(host, "buzzerSeconds", "6");
  await expect(guest.locator("#duration-buzzerSeconds")).toHaveValue("6");
  await host.locator("#roomSettings").screenshot({ path: testInfo.outputPath("quiz-settings.png") });

  await host.locator("#start").click();
  for (const player of [host, guest]) {
    await expect(player.locator("#countdown")).toBeVisible();
    await expect(player.locator("#question")).toBeHidden();
    await expect(player.locator("#buzz")).toBeHidden();
  }
  await host.keyboard.press("Space");
  for (const number of ["5", "4", "3", "2", "1"]) {
    await Promise.all([host, guest].map(player => expect(player.locator("#countdownNumber")).toHaveText(number)));
    if (number === "3") await host.locator("#countdown").screenshot({ path: testInfo.outputPath("quiz-countdown.png") });
  }
  await Promise.all([host, guest].map(async player => {
    await expect(player.locator("#countdown")).toBeHidden();
    await expect(player.locator("#prompt")).not.toBeEmpty();
    await expect(player.locator("#time")).toHaveText(/^(24|25)秒$/);
    await expect(player.locator("#quizAnswerForm")).toBeHidden();
  }));
  const buzz = host.locator("#buzz");
  const round = await host.locator("#round").boundingBox();
  const button = await buzz.boundingBox();
  expect(button.width).toBeGreaterThan(round.width - 24);
  expect(button.height).toBeGreaterThan(round.height - 24);
  await expect(buzz).toHaveCSS("user-select", "none");
  await host.locator("#prompt").dblclick();
  expect(await host.evaluate(() => getSelection().toString())).toBe("");
  await buzz.click();
  const answer = host.locator("#quizAnswer");
  await expect(answer).toHaveCSS("user-select", "text");
  await answer.fill("書きかけ");
  await expect(guest.locator("#time")).toHaveText(/^[1-6]秒$/);
  await expect(host.locator("#quizAnswerForm")).toBeHidden({ timeout: 8500 });
  await expect(answer).toHaveValue("");

  const prompt = await guest.locator("#prompt").textContent();
  const correct = quizQuestionList().find(question => question.prompt === prompt)?.answer;
  expect(correct).toBeTruthy();
  await guest.locator("#buzz").click();
  await guest.locator("#quizAnswer").fill(correct);
  await guest.locator("#quizAnswerForm button").click();
  await expect(host.locator("#count")).toHaveText("2 / 5 問", { timeout: 6500 });
  await expect(host.locator("#countdown")).toBeHidden();
  await host.locator("#buzz").click();
  await expect(answer).toBeVisible();
  await expect(answer).toHaveValue("");
});

test("開始中に人数が足りなくなるとロビーへ戻り、CPU戦でも開始演出が流れる", async ({ page: host, context }) => {
  const guest = await context.newPage();
  await joinRoom(host, guest, "quiz");
  await host.locator("#start").click();
  await expect(guest.locator("#countdown")).toBeVisible();
  await guest.locator("#menuButton").click();
  await guest.locator("#leave").click();
  await expect(host.locator("#roomSettings")).toBeVisible();
  await expect(host.locator("#countdown")).toBeHidden();
  await expect(host.locator("#start")).toBeDisabled();

  await host.locator("#lobbyBack").click();
  await host.locator("#solo").click();
  await host.locator("#start").click();
  await expect(host.locator("#countdownNumber")).toHaveText("5");
  await expect(host.locator("#question")).toBeVisible({ timeout: 6500 });
  await expect(host.locator("#countdown")).toBeHidden();
  await expect(host.locator("#players")).toContainText("CPU 1");
  await expect(host.locator("#players .profile-avatar.cpu")).toHaveCount(2);
});

test("早押しロビーで入力したメッセージは同じ部屋に届き、左上の戻るで退室できる", async ({ page: host, context }, testInfo) => {
  const guest = await context.newPage();
  const outsider = await context.newPage();
  await host.setViewportSize({ width: 1280, height: 800 });
  await joinRoom(host, guest, "quiz");
  await outsider.goto(host.url());
  await outsider.locator("#solo").click();
  const input = host.locator("#chatInput");
  await expect(host.locator("#lobbyLeave")).toBeHidden();
  await expect(host.locator("#lobbyBack")).toHaveText("‹ 戻る");
  const chat = await host.locator("#lobbyChat").boundingBox();
  const settings = await host.locator("#roomSettings").boundingBox();
  const players = await host.locator("#roster").boundingBox();
  expect(chat.y).toBeGreaterThan(settings.y + settings.height);
  expect(chat.x + chat.width).toBeCloseTo(players.x + players.width, 0);
  const history = host.locator("#chatLog");
  const screen = host.locator(".computer-content");
  const initialHistory = await history.boundingBox();
  await host.setViewportSize({ width: 1280, height: 940 });
  expect((await history.boundingBox()).height).toBeGreaterThan(initialHistory.height + 60);
  const expandedChat = await host.locator("#lobbyChat").boundingBox();
  const expandedScreen = await screen.boundingBox();
  const bottomGap = expandedScreen.y + expandedScreen.height - expandedChat.y - expandedChat.height;
  expect(bottomGap).toBeGreaterThan(0);
  expect(bottomGap).toBeLessThan(25);
  await input.fill("<b>タイピングの練習</b>");
  await input.dispatchEvent("compositionstart");
  await input.press("Enter");
  await expect(guest.locator("#chatLog")).toBeEmpty();
  await expect(input).toHaveValue("<b>タイピングの練習</b>");
  await input.dispatchEvent("compositionend");
  await input.press("Enter");
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("");
  await expect(guest.locator("#chatLog")).toContainText("<b>タイピングの練習</b>");
  await expect(guest.locator("#chatLog b")).toHaveCount(0);
  await expect(outsider.locator("#chatLog")).toBeEmpty();
  await outsider.locator("#chatInput").fill("一人で練習");
  await outsider.getByRole("button", { name: "送信", exact: true }).click();
  await expect(outsider.locator("#chatLog")).toContainText("一人で練習");
  await expect(host.locator("#chatLog")).not.toContainText("一人で練習");
  await host.locator("#lobbyChat").screenshot({ path: testInfo.outputPath("quiz-lobby-chat.png") });
  const code = await host.locator("#copy").textContent();
  await guest.locator("#lobbyBack").click();
  await expect(guest.locator("#entrance")).toBeVisible();
  await expect(guest.locator("#chatLog")).toBeEmpty();
  await guest.locator("#code").fill(code);
  await guest.locator("#join").click();
  await expect(guest.locator("#chatLog")).toContainText("タイピングの練習");
  await host.locator("#start").click();
  await expect(host.locator("#countdown")).toBeVisible();
  await expect(host.locator("#lobbyChat")).toBeHidden();
});

test("参加者のアイコンと出題履歴を共有し、リザルトでのみ振り返りを表示する", async ({ page: host, browser }, testInfo) => {
  test.setTimeout(48000);
  const guest = await browser.newPage();
  await host.setViewportSize({ width: 1440, height: 900 });
  await host.addInitScript(() => {
    localStorage.setItem("chibattle-player-profile-v1", JSON.stringify({ avatarId: "smile" }));
    localStorage.setItem("chibatoru-mini-name", "ホスト学生");
  });
  await guest.addInitScript(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const paint = canvas.getContext("2d");
    paint.fillStyle = "#2f8990";
    paint.fillRect(0, 0, 96, 96);
    localStorage.setItem("chibattle-player-profile-v1", JSON.stringify({ avatarId: "user", avatarPhoto: canvas.toDataURL() }));
    localStorage.setItem("chibatoru-mini-name", "ゲスト学生");
  });
  const published = [];
  host.on("websocket", socket => socket.on("framereceived", ({ payload }) => {
    const message = JSON.parse(payload);
    if (message.type === "state") published.push(message);
  }));
  await joinRoom(host, guest, "quiz");
  await expect(host.locator("#players .avatar-smile")).toBeVisible();
  await expect(host.locator("#players .profile-avatar-photo")).toBeVisible();
  await expect(guest.locator("#players .profile-avatar-photo")).toBeVisible();
  await host.locator("#start").click();
  const expected = [];
  for (let index = 0; index < 5; index++) {
    await expect(host.locator("#count")).toHaveText((index + 1) + " / 5 問", { timeout: 7500 });
    await expect(host.locator("#buzz")).toBeEnabled();
    await expect(host.locator("#quizReview")).toBeHidden();
    const prompt = await host.locator("#prompt").textContent();
    const answer = quizQuestionList().find(question => question.prompt === prompt).answer;
    expected.push({ prompt, answer });
    if (index === 1) {
      for (const player of [guest, host]) {
        await player.locator("#buzz").click();
        await player.locator("#quizAnswer").fill("不正解の回答");
        await player.locator("#quizAnswerForm button").click();
      }
    } else {
      const player = index === 0 ? guest : host;
      await player.locator("#buzz").click();
      if (index === 0) await expect(host.locator("#feedback .profile-avatar-photo")).toBeVisible();
      await player.locator("#quizAnswer").fill(answer);
      await player.locator("#quizAnswerForm button").click();
    }
    await expect(host.locator("#feedback")).toHaveText("正解　" + answer);
  }
  for (const player of [host, guest]) {
    const list = player.locator("#quizReviewList");
    await expect(list).toBeVisible({ timeout: 6500 });
    await expect(list.locator("> li > div > p")).toHaveText(expected.map(question => question.prompt));
    await expect(list.locator(".mini-review-answer > strong")).toHaveText(expected.map(question => question.answer));
    await expect(list.locator("> li").nth(1)).toContainText("正解者なし");
    await expect(list.locator("> li").first().locator(".profile-avatar-photo")).toBeVisible();
    await expect(list.locator("> li").first().locator(".mini-identity")).toHaveText("ゲスト学生");
  }
  expect(published.filter(state => state.phase !== "done").every(state => !("quizReview" in state))).toBe(true);
  expect(published.find(state => state.phase === "done").quizReview).toHaveLength(5);
  await host.locator("#game").screenshot({ path: testInfo.outputPath("quiz-review.png") });
  await host.locator("#start").click();
  await expect(host.locator("#countdown")).toBeVisible();
  await expect(host.locator("#quizReviewList > li")).toHaveCount(0);
  await guest.close();
});

test("結論パの時間設定と手書き・文字の下書きが回答機会ごとに切り替わる", async ({ page: host, context }) => {
  const guest = await context.newPage();
  await joinRoom(host, guest, "match");
  const seconds = host.locator("#duration-seconds");
  await expect(seconds).toHaveValue("");
  await host.getByRole("button", { name: "回答時間を長くする" }).click();
  await expect(guest.locator("#duration-seconds")).toHaveValue("15");
  await enterSeconds(host, "seconds", "17");
  await expect(guest.locator("#duration-seconds")).toHaveValue("17");
  await enterSeconds(host, "seconds", "");
  await expect(guest.locator("#duration-seconds")).toHaveValue("");
  await enterSeconds(host, "seconds", "15");
  await expect(guest.locator("#duration-seconds")).toHaveValue("15");
  await host.locator("#start").click();
  await expect(host.locator("#countdown")).toBeHidden();
  const canvas = host.locator("#inkCanvas");
  await canvas.click();
  await expect(host.locator("#sendInk")).toBeEnabled();
  await host.locator("#switchInput").click();
  await host.locator("#answer").fill("前のお題の途中入力");
  await guest.locator("#switchInput").click();
  await guest.locator("#answer").fill("U太");
  await guest.locator("#answerForm button").click();
  await expect(guest.locator("#matchInput")).toBeHidden();
  await expect(host.locator("#answer")).toHaveValue("前のお題の途中入力");

  await expect(host.locator("#open")).toBeVisible({ timeout: 17000 });
  await expect(host.locator("#answer")).toHaveValue("");
  await expect(host.locator("#sendInk")).toBeDisabled();
  expect(await canvas.evaluate(element => {
    const ctx = element.getContext("2d");
    return ctx.getImageData(element.width / 2, element.height / 2, 1, 1).data[3];
  })).toBe(0);
  await host.locator("#open").click();
  await host.locator("#markMismatch").click();
  await host.locator("#next").click();
  await expect(host.locator("#count")).toHaveText("第2問");
  await expect(canvas).toBeVisible();
  await host.locator("#switchInput").click();
  await expect(host.locator("#answer")).toHaveValue("");
});

test("結論パのお題本文に回答例を連結しない", async ({ request }) => {
  const response = await request.get(`http://127.0.0.1:${port}/minigames/match.json`);
  expect(response.ok()).toBeTruthy();
  const questions = await response.json();
  const impressions = questions.filter(question => question.label === "みんなのイメージ");
  expect(impressions.length).toBeGreaterThan(1);
  for (const question of impressions) {
    expect(question.prompt).toMatch(/？$/);
    expect(question.answer).toBeTruthy();
  }
});

test("早押しクイズに新しい形式が入り、問題が重複せず表記違いも判定できる", async ({ request }) => {
  const response = await request.get(`http://127.0.0.1:${port}/minigames/quiz.json`);
  expect(response.ok()).toBe(true);
  const questions = await response.json();
  expect(questions).toHaveLength(1000);
  for (const label of ["能力・用語を答える", "どっちが先？", "場面に合うカード", "攻撃と反撃", "席マスと移動", "デッキと手札"]) {
    expect(questions.filter(question => question.label === label).length).toBeGreaterThanOrEqual(7);
  }
  for (const label of ["カード名の穴埋め", "名前からタイプを見抜く", "講義室パズル", "カードの組み合わせを読む", "戦意のやりくり", "使える条件を見分ける"]) {
    expect(questions.filter(question => question.label === label).length).toBeGreaterThanOrEqual(10);
  }
  expect(questions.filter(question => question.label === "おまけ問題")).toHaveLength(8);
  const normalize = text => text.normalize("NFKC").replace(/[\p{P}\p{Z}]/gu, "");
  expect(new Set(questions.map(question => normalize(question.prompt))).size).toBe(questions.length);
  expect(questions.every(question => isQuizAnswer(question, question.answer))).toBe(true);
  const caps = questions.find(question => question.prompt.includes("万豚記カウントが7"));
  expect(isQuizAnswer(caps, "１０ダメージ")).toBe(true);
  expect(isQuizAnswer(caps, "１４ダメージ")).toBe(false);
  for (const count of [5, 10, 15]) {
    for (let i = 0; i < 20; i++) {
      const rounds = quizRounds(count);
      expect(rounds).toHaveLength(count);
      expect(new Set(rounds.map(round => round.prompt)).size).toBe(count);
      expect(rounds.every(round => isQuizAnswer(round, round.answer))).toBe(true);
    }
  }
  const bonusLast = createQuizQuestions(values => [...values].reverse()).quizRounds(8);
  expect(bonusLast.every(round => round.label === "おまけ問題")).toBe(true);
  expect(isQuizAnswer(bonusLast.find(round => round.answer === "3000"), "三千字")).toBe(true);
  const maxDeck = questions.find(question => question.label === "デッキと手札" && question.answer === "60");
  const handLimit = questions.find(question => question.label === "デッキと手札" && question.answer === "12");
  expect(isQuizAnswer(maxDeck, "六十枚")).toBe(true);
  expect(isQuizAnswer(maxDeck, "四十枚")).toBe(false);
  expect(isQuizAnswer(handLimit, "十二枚")).toBe(true);
});

test("早押しクイズは全問題を同じ抽選に入れ、対戦ごとに引き直す", () => {
  const questions = quizQuestionList();
  const totals = new Map(questions.map(({ prompt }) => [prompt, 0]));
  let offset = 0;
  const draw = createQuizQuestions(bank => {
    const start = offset++ % bank.length;
    return [...bank.slice(start), ...bank.slice(0, start)];
  }).quizRounds;

  for (let game = 0; game < questions.length; game++) {
    for (const { prompt } of draw(15)) totals.set(prompt, totals.get(prompt) + 1);
  }
  expect([...totals.values()]).toEqual(Array(1000).fill(15));
  expect(draw(5).map(({ prompt }) => prompt)).toEqual(questions.slice(0, 5).map(({ prompt }) => prompt));
});
