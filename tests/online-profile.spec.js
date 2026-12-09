const { test, expect } = require("@playwright/test");
const { spawn } = require("node:child_process");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const port = 18790;
const storageKey = "chibattle-player-profile-v1";
const wsUrl = `ws://127.0.0.1:${port}`;
const gameFileUrl = pathToFileURL(path.join(__dirname, "..", "index.html"));
gameFileUrl.searchParams.set("ws", wsUrl);
const gameUrl = gameFileUrl.href;
let serverProcess;

test.beforeAll(async () => {
  serverProcess = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], {
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"]
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("オンラインテストサーバーの起動がタイムアウトしました。")), 5000);
    serverProcess.stdout.on("data", (chunk) => {
      if (!String(chunk).includes("listening")) return;
      clearTimeout(timer);
      resolve();
    });
    serverProcess.once("error", reject);
  });
});

test.afterAll(() => {
  if (serverProcess && !serverProcess.killed) serverProcess.kill("SIGTERM");
});

async function profilePage(browser, profile) {
  const context = await browser.newContext();
  await context.addInitScript(({ key, value }) => {
    localStorage.setItem(key, JSON.stringify(value));
  }, { key: storageKey, value: profile });
  const page = await context.newPage();
  await page.goto(gameUrl);
  await page.locator("#homeNavBattleButton").click();
  return { context, page };
}

test("ランダムマッチで双方のプロフィール名とアイコンを相手にも表示する", async ({ browser }) => {
  const leftProfile = { username: "左プレイヤー", avatarId: "glasses", favoriteCardId: "yocchan", favoriteCardStyle: "normal", commentParts: ["U太", "最強", "だぞ"] };
  const rightProfile = { username: "右プレイヤー", avatarId: "robot_antenna", favoriteCardId: "king_ghidorah_bed", favoriteCardStyle: "prism", commentParts: ["カニ", "しか勝たん", "で草"] };
  const left = await profilePage(browser, leftProfile);
  const right = await profilePage(browser, rightProfile);

  try {
    await left.page.locator("#onlineRandomMatchButton").click();
    await right.page.locator("#onlineRandomMatchButton").click();
    await expect.poll(() => left.page.evaluate(() => window.__chibattle.state.online.connected)).toBe(true);
    await expect.poll(() => right.page.evaluate(() => window.__chibattle.state.online.connected)).toBe(true);

    await left.page.evaluate(() => {
      window.__chibattle.state.online.remoteProfile = {
        username: "チバトル学生",
        avatarId: "user",
        favoriteCardId: ""
      };
      window.__chibattle.render();
    });
    await right.page.evaluate(() => {
      window.__chibattle.state.online.remoteProfile = {
        username: "チバトル学生",
        avatarId: "user",
        favoriteCardId: ""
      };
      window.__chibattle.render();
    });
    await right.page.evaluate((profile) => {
      window.__chibattle.state.online.conn.send({
        type: "playReveal",
        protocol: 1,
        profileSync: true,
        profileRole: window.__chibattle.state.online.role,
        profile
      });
    }, rightProfile);

    await expect(left.page.locator("#onlineRandomLocalPlayerName")).toHaveText("左プレイヤー");
    await expect(left.page.locator("#onlineRandomRemotePlayerName")).toHaveText("右プレイヤー");
    await expect(left.page.locator("#onlineRandomLocalAvatar")).toHaveClass(/avatar-glasses/);
    await expect(left.page.locator("#onlineRandomRemoteAvatar")).toHaveClass(/avatar-robot-antenna/);

    await expect(right.page.locator("#onlineRandomLocalPlayerName")).toHaveText("右プレイヤー");
    await expect(right.page.locator("#onlineRandomRemotePlayerName")).toHaveText("左プレイヤー");
    await expect(right.page.locator("#onlineRandomLocalAvatar")).toHaveClass(/avatar-robot-antenna/);
    await expect(right.page.locator("#onlineRandomRemoteAvatar")).toHaveClass(/avatar-glasses/);

    await left.page.locator("#onlineRandomRemoteAvatar").click();
    await expect(left.page.locator("#profileViewerModal")).toBeVisible();
    await expect(left.page.locator("#profileViewerName")).toHaveText("右プレイヤー");
    await expect(left.page.locator("#profileViewerComment")).toHaveText("カニ　しか勝たん　で草");
    await expect(left.page.locator("#profileViewerFavoriteName")).toHaveText("キングギドラベッド");
    await expect(left.page.locator("#profileViewerFavoriteCard .card")).toHaveClass(/reward-prism/);
    await expect(left.page.locator("#profileViewerAvatar")).toHaveClass(/avatar-robot-antenna/);
    await left.page.locator("#profileViewerCloseButton").click();

    await left.page.evaluate(() => {
      window.__chibattle.state.online.started = true;
      window.__chibattle.state.screen = "battle";
      window.__chibattle.render();
    });
    await right.page.evaluate(() => {
      window.__chibattle.state.online.started = true;
      window.__chibattle.state.screen = "battle";
      window.__chibattle.render();
    });
    await expect(left.page.locator("#playerBoardTitle")).toHaveText("左プレイヤーの講義室");
    await expect(left.page.locator("#opponentBoardTitle")).toHaveText("右プレイヤーの講義室");
    await expect(right.page.locator("#playerBoardTitle")).toHaveText("右プレイヤーの講義室");
    await expect(right.page.locator("#opponentBoardTitle")).toHaveText("左プレイヤーの講義室");
  } finally {
    await left.context.close();
    await right.context.close();
  }
});

test("プライベートマッチでも双方のプロフィール名とアイコンを表示する", async ({ browser }) => {
  const host = await profilePage(browser, {
    username: "部屋主",
    avatarId: "cap",
    favoriteCardId: "general_teacher",
    commentParts: ["講義室", "守る", "ます"]
  });
  const guest = await profilePage(browser, {
    username: "参加者",
    avatarId: "smile",
    favoriteCardId: "general_student",
    commentParts: ["学生", "出す", "だよ"]
  });

  try {
    await host.page.locator("#onlinePrivateMatchButton").click();
    await guest.page.locator("#onlinePrivateMatchButton").click();
    await host.page.locator("#onlineCreateRoomButton").click();
    await expect.poll(() => host.page.evaluate(() => window.__chibattle.state.online.role)).toBe("host");
    const roomCode = await host.page.evaluate(() => window.__chibattle.state.online.roomCode);
    await guest.page.getByText("部屋番号で入室", { exact: true }).click();
    await guest.page.locator("#onlineRoomInput").fill(roomCode);
    await guest.page.locator("#onlineJoinRoomButton").click();
    await expect.poll(() => host.page.evaluate(() => window.__chibattle.state.online.connected)).toBe(true);
    await expect.poll(() => guest.page.evaluate(() => window.__chibattle.state.online.connected)).toBe(true);

    await expect(host.page.locator("#onlineLocalPlayerName")).toHaveText("部屋主");
    await expect(host.page.locator("#onlineRemotePlayerName")).toHaveText("参加者");
    await expect(host.page.locator("#onlineLocalPlayerAvatar")).toHaveClass(/avatar-cap/);
    await expect(host.page.locator("#onlineRemotePlayerAvatar")).toHaveClass(/avatar-smile/);

    await expect(guest.page.locator("#onlineLocalPlayerName")).toHaveText("参加者");
    await expect(guest.page.locator("#onlineRemotePlayerName")).toHaveText("部屋主");
    await expect(guest.page.locator("#onlineLocalPlayerAvatar")).toHaveClass(/avatar-smile/);
    await expect(guest.page.locator("#onlineRemotePlayerAvatar")).toHaveClass(/avatar-cap/);

    await guest.page.getByRole("button", { name: "参加者のプロフィールを表示", exact: true }).click();
    await expect(guest.page.locator("#profileViewerName")).toHaveText("参加者");
    await expect(guest.page.locator("#profileViewerComment")).toHaveText("学生　出す　だよ");
    await expect(guest.page.locator("#profileViewerFavoriteName")).toHaveText("一般学生");
    await guest.page.locator("#profileViewerCloseButton").click();
    await guest.page.getByRole("button", { name: "部屋主のプロフィールを表示", exact: true }).click();
    await expect(guest.page.locator("#profileViewerName")).toHaveText("部屋主");
    await expect(guest.page.locator("#profileViewerComment")).toHaveText("講義室　守る　ます");
    await expect(guest.page.locator("#profileViewerFavoriteName")).toHaveText("一般教師");
  } finally {
    await host.context.close();
    await guest.context.close();
  }
});

test("プロフィール写真を対戦相手と途中から入った観戦者へ同期する", async ({ browser }) => {
  const host = await profilePage(browser, { username: "写真の部屋主", avatarId: "cap" });
  const guest = await profilePage(browser, { username: "参加者", avatarId: "smile" });
  const spectator = await profilePage(browser, { username: "観戦者" });
  try {
    const photo = await host.page.evaluate((key) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 96;
      const context = canvas.getContext("2d");
      context.fillStyle = "#497fa4";
      context.fillRect(0, 0, 96, 96);
      const avatarPhoto = canvas.toDataURL();
      const profile = { username: "写真の部屋主", avatarId: "cap", avatarPhoto };
      localStorage.setItem(key, JSON.stringify(profile));
      window.__chibattle.state.profile = profile;
      return avatarPhoto;
    }, storageKey);
    for (const { page } of [host, guest]) await page.locator("#onlinePrivateMatchButton").click();
    await host.page.locator("#onlineCreateRoomButton").click();
    await expect.poll(() => host.page.evaluate(() => window.__chibattle.state.online.role)).toBe("host");
    const roomCode = await host.page.evaluate(() => window.__chibattle.state.online.roomCode);
    await guest.page.getByText("部屋番号で入室", { exact: true }).click();
    await guest.page.locator("#onlineRoomInput").fill(roomCode);
    await guest.page.locator("#onlineJoinRoomButton").click();
    const hostAvatar = guest.page.getByRole("button", { name: "写真の部屋主のプロフィールを表示", exact: true });
    await expect(hostAvatar.locator("img")).toHaveAttribute("src", photo);
    await hostAvatar.click();
    await expect(guest.page.locator("#profileViewerAvatar img")).toHaveAttribute("src", photo);
    await guest.page.locator("#profileViewerCloseButton").click();

    for (const { page } of [host, guest]) {
      await page.evaluate(() => {
        const api = window.__chibattle;
        api.state.deckBuilder.counts.player = api.createAutoDeckCounts();
        document.getElementById("onlineDeckSelect").dispatchEvent(new Event("change", { bubbles: true }));
      });
      await page.locator("#onlineReadyButton").click();
    }
    await expect(host.page.locator("#onlineStartButton")).toBeEnabled();
    await host.page.locator("#onlineStartButton").click();
    await expect(guest.page.locator("#battleOpponentProfileButton img")).toHaveAttribute("src", photo);
    await spectator.page.locator("#onlineSpectateButton").click();
    await spectator.page.locator("#onlineSpectateRoomInput").fill(roomCode);
    await spectator.page.locator("#onlineSpectateSearchButton").click();
    await expect(spectator.page.locator("#battlePlayerProfileButton img")).toHaveAttribute("src", photo);
    const snapshot = await host.page.evaluate(() => JSON.stringify(window.__chibattle.onlineCreateSnapshot()));
    expect(snapshot).not.toContain(photo);
  } finally {
    await Promise.all([host.context.close(), guest.context.close(), spectator.context.close()]);
  }
});
