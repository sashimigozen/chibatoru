const { test, expect } = require("@playwright/test");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const gameUrl = pathToFileURL(path.join(__dirname, "..", "index.html")).href;
const storageKey = "chibattle-player-profile-v1";

test.beforeEach(async ({ page }) => {
  await page.goto(gameUrl);
  await page.evaluate((key) => localStorage.removeItem(key), storageKey);
  await page.reload();
});

test("未設定時は既定プロフィールを表示し、8種類の既存系統アイコンから選べる", async ({ page }) => {
  await expect(page.locator("#homeProfileName")).toHaveText("チバトル学生");
  await expect(page.locator("#homeProfileAvatar")).toHaveClass(/user/);

  await page.locator("#homeProfileButton").click();
  await expect(page.locator("#profileModal")).toBeVisible();
  await expect(page.locator("#profileAvatarGrid [data-profile-avatar]")).toHaveCount(8);
  await expect(page.locator("#profileAvatarGrid [aria-pressed=true]")).toHaveCount(1);
  await expect(page.locator("#profileCommentPreview")).toHaveText("対戦よろしく　お願いします　エンジョイ");
});

test("円の枠を固定して写真を拡大・移動し、切り抜いた画像だけを保存する", async ({ page }, testInfo) => {
  const image = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 300;
    const context = canvas.getContext("2d");
    context.fillStyle = "#f00";
    context.fillRect(0, 0, 300, 300);
    context.fillStyle = "#00f";
    context.fillRect(300, 0, 300, 300);
    return canvas.toDataURL().split(",")[1];
  });
  await page.locator("#homeProfileButton").click();
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "写真を選ぶ" }).click();
  await (await chooser).setFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from(image, "base64") });
  const dialog = page.getByRole("dialog", { name: "写真の調整" });
  await expect(dialog).toBeVisible();
  const canvas = page.locator("#profilePhotoCanvas");
  const frame = page.locator("#profilePhotoSelection");
  await expect(frame.locator(".profile-photo-handle")).toHaveCount(8);
  const originalFrame = await frame.boundingBox();
  const stage = await canvas.boundingBox();
  const center = { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 };
  const topAlpha = () => canvas.evaluate((element) => element.getContext("2d").getImageData(160, 20, 1, 1).data[3]);
  await expect.poll(topAlpha).toBe(0);

  // Chromium reports trackpad pinches as Ctrl+wheel events.
  await page.mouse.move(center.x, center.y);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -75);
  await expect.poll(topAlpha).toBe(255);
  await page.mouse.wheel(0, 75);
  await expect.poll(topAlpha).toBe(0);
  await page.keyboard.up("Control");

  const touch = await page.context().newCDPSession(page);
  const touchPoints = (radius) => [
    { id: 0, x: center.x - radius, y: center.y },
    { id: 1, x: center.x + radius, y: center.y }
  ];
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: touchPoints(20) });
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: touchPoints(80) });
  await expect.poll(topAlpha).toBe(255);
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: touchPoints(20) });
  await expect.poll(topAlpha).toBe(0);
  await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: touchPoints(80) });
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await touch.detach();
  expect(await frame.boundingBox()).toEqual(originalFrame);

  const rightHandle = await frame.locator('[data-crop-x="1"][data-crop-y="0"]').boundingBox();
  await page.mouse.move(rightHandle.x + rightHandle.width / 2, rightHandle.y + rightHandle.height / 2);
  await page.mouse.down();
  await page.mouse.move(center.x - 30, center.y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(topAlpha).toBe(0);
  expect(await frame.boundingBox()).toEqual(originalFrame);

  const corner = await frame.locator('[data-crop-x="-1"][data-crop-y="-1"]').boundingBox();
  await page.mouse.move(corner.x + corner.width / 2, corner.y + corner.height / 2);
  await page.mouse.down();
  await page.mouse.move(originalFrame.x - 35, originalFrame.y - 35, { steps: 4 });
  await page.mouse.up();
  await expect.poll(topAlpha).toBe(255);
  expect(await frame.boundingBox()).toEqual(originalFrame);

  await page.mouse.move(center.x, center.y);
  await page.mouse.down();
  await page.mouse.move(stage.x + stage.width * 0.8, stage.y + stage.height / 2, { steps: 4 });
  await page.mouse.up();
  await dialog.screenshot({ path: testInfo.outputPath("profile-photo-crop.png") });
  await dialog.getByRole("button", { name: "この写真を使う" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator("#profilePhotoGallery [aria-pressed=true] img")).toBeVisible();
  await expect(page.locator("#homeProfileAvatar img")).toHaveCount(0);
  await page.locator("#profileForm button[type=submit]").click();
  await page.reload();
  const avatar = page.locator("#homeProfileAvatar img");
  await expect(avatar).toBeVisible();
  const featuredPixels = await avatar.evaluate(async (imageElement) => {
    await imageElement.decode();
    const canvas = document.createElement("canvas");
    canvas.width = imageElement.naturalWidth;
    canvas.height = imageElement.naturalHeight;
    const context = canvas.getContext("2d");
    context.drawImage(imageElement, 0, 0);
    return {
      dimensions: [canvas.width, canvas.height],
      center: [...context.getImageData(48, 48, 1, 1).data],
      cornerAlpha: context.getImageData(0, 0, 1, 1).data[3]
    };
  });
  expect(featuredPixels).toEqual({ dimensions: [96, 96], center: [255, 0, 0, 255], cornerAlpha: 0 });
  await page.locator("#homeProfileButton").click();
  await page.locator("[data-profile-avatar=smile]").click();
  await page.locator("#profileForm button[type=submit]").click();
  await expect(avatar).toHaveCount(0);
  await expect(page.locator("#homeProfileAvatar")).toHaveClass(/avatar-smile/);
});

test("旧プロフィールの写真を引き継いで右に6枚まで追加し、切り替えと取り外しを保存できる", async ({ page }, testInfo) => {
  const photos = await page.evaluate(key => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 96;
    const context = canvas.getContext("2d");
    const images = ["#ab4b45", "#3b799d", "#72578d", "#d6a03a", "#368966", "#607281"].map(color => {
      context.fillStyle = color;
      context.fillRect(0, 0, 96, 96);
      return canvas.toDataURL();
    });
    localStorage.setItem(key, JSON.stringify({ username: "写真テスト", avatarId: "smile", avatarPhoto: images[0] }));
    return images;
  }, storageKey);
  await page.reload();
  await page.locator("#homeProfileButton").click();
  const gallery = page.locator("#profilePhotoGallery");
  const choose = page.locator("#profilePhotoButton");
  const tiles = gallery.locator(".profile-photo-option");
  await expect(tiles).toHaveCount(1);
  await expect(tiles.first().locator("img")).toHaveAttribute("src", photos[0]);
  for (const [index, photo] of photos.slice(1).entries()) {
    await page.locator("#profilePhotoInput").setInputFiles({
      name: "photo.png", mimeType: "image/png", buffer: Buffer.from(photo.split(",")[1], "base64")
    });
    await page.locator("#profilePhotoApplyButton").click();
    await expect(tiles).toHaveCount(index + 2);
    await expect(tiles.last()).toHaveAttribute("aria-pressed", "true");
  }
  await expect(choose).toBeDisabled();
  const bounds = await tiles.evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().x));
  expect(bounds).toEqual([...bounds].sort((left, right) => left - right));
  await page.locator("#profileModal .profile-dialog").screenshot({ path: testInfo.outputPath("profile-photo-gallery.png") });
  await tiles.first().click();
  await page.locator("#profileForm button[type=submit]").click();
  await page.reload();
  await expect(page.locator("#homeProfileAvatar img")).toHaveAttribute("src", photos[0]);

  await page.locator("#homeProfileButton").click();
  await page.locator("[data-profile-avatar=smile]").click();
  await expect(tiles).toHaveCount(6);
  await gallery.getByRole("button", { name: "写真1を外す" }).click();
  await expect(choose).toBeEnabled();
  await page.locator("#profileForm button[type=submit]").click();
  await page.reload();
  await expect(page.locator("#homeProfileAvatar")).toHaveClass(/avatar-smile/);
  await page.locator("#homeProfileButton").click();
  await expect(tiles).toHaveCount(5);
  await expect(tiles.first().locator("img")).not.toHaveAttribute("src", photos[0]);
});

test("ユーザー名を検証・整形して安全に保存し、再読み込み後も維持する", async ({ page }) => {
  await page.locator("#homeProfileButton").click();
  await page.locator("#profileUsernameInput").fill("   ");
  await page.locator("#profileForm button[type=submit]").click();
  await expect(page.locator("#profileUsernameError")).toContainText("入力してください");
  await expect(page.locator("#profileModal")).toBeVisible();

  await page.locator("#profileUsernameInput").fill("  <b>チバ</b>  ");
  await page.locator("[data-profile-avatar=glasses]").click();
  await page.locator("#profileForm button[type=submit]").click();
  await expect(page.locator("#homeProfileName")).toHaveText("<b>チバ</b>");
  await expect(page.locator("#homeProfileName b")).toHaveCount(0);

  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey)).toEqual({
    username: "<b>チバ</b>",
    avatarId: "glasses",
    favoriteCardId: "",
    favoriteCardStyle: "normal",
    commentParts: ["対戦よろしく", "お願いします", "エンジョイ"]
  });
  await page.reload();
  await expect(page.locator("#homeProfileName")).toHaveText("<b>チバ</b>");
  await expect(page.locator("#homeProfileAvatar")).toHaveClass(/avatar-glasses/);
});

test("3枠で共通の300ワードを検索し、重複を含むコメントを保存できる", async ({ page }) => {
  await page.locator("#homeProfileButton").click();
  const slots = page.locator("#profileCommentSlots [data-profile-comment-slot]");
  await expect(slots).toHaveCount(3);

  for (let slot = 0; slot < 3; slot += 1) {
    await slots.nth(slot).click();
    await expect(page.locator("#profileCommentPickerModal")).toBeVisible();
    if (slot === 0) await expect(page.locator("#profileCommentWordGrid .profile-word-option")).toHaveCount(300);
    await page.locator("#profileCommentSearchInput").fill("デス");
    await page.locator("#profileCommentWordGrid .profile-word-option", { hasText: /^デス$/ }).click();
  }

  await expect(page.locator("#profileCommentPreview")).toHaveText("デス　デス　デス");
  await page.locator("#profileForm button[type=submit]").click();
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).commentParts, storageKey))
    .toEqual(["デス", "デス", "デス"]);
  await page.reload();
  await page.locator("#homeProfileButton").click();
  await expect(page.locator("#profileCommentPreview")).toHaveText("デス　デス　デス");
});

test("既存カード検索と描画を使って好きなカードを保存する", async ({ page }) => {
  await page.locator("#homeProfileButton").click();
  await page.locator("#profileFavoriteCardButton").click();
  await page.locator("#profileCardSearchInput").fill("キングギドラベッド");
  await expect(page.locator("#profileCardGrid [data-profile-card-id=king_ghidorah_bed]")).toHaveCount(1);
  await page.locator("#profileCardGrid [data-profile-card-id=king_ghidorah_bed]").click();
  await expect(page.locator("#profileFavoriteCardName")).toHaveText("キングギドラベッド");
  await expect(page.locator("#profileFavoriteCardPreview .card-name")).toHaveText("キングギドラベッド");
  await page.locator("#profileForm button[type=submit]").click();
  await expect(page.locator("#homeProfileFavorite")).toContainText("キングギドラベッド");
  await page.reload();
  await expect(page.locator("#homeProfileFavorite")).toContainText("キングギドラベッド");
});

test("複数レアリティを持つ好きなカードは一覧で切り替え、選んだレアリティを保存する", async ({ page }) => {
  const styleKey = "chibattle-dungeon-card-styles-v1";
  await page.evaluate(({ styleKey, profileKey }) => {
    localStorage.setItem(styleKey, JSON.stringify({
      unlocked: { king_ghidorah_bed: true },
      prismUnlocked: { king_ghidorah_bed: true },
      selected: { king_ghidorah_bed: "normal" }
    }));
    localStorage.removeItem(profileKey);
  }, { styleKey, profileKey: storageKey });
  await page.reload();

  await page.locator("#homeProfileButton").click();
  await page.locator("#profileFavoriteCardButton").click();
  await expect(page.locator("#profileCardGrid [data-profile-card-style-cycle]")).toHaveCount(1);
  await expect(page.locator("#profileCardGrid [data-profile-card-id=yuta]").locator("xpath=..").locator("[data-profile-card-style-cycle]")).toHaveCount(0);
  await page.locator("#profileCardSearchInput").fill("キングギドラベッド");
  const option = page.locator("#profileCardGrid [data-profile-card-id=king_ghidorah_bed]");
  const cycle = page.locator("#profileCardGrid [data-profile-card-style-cycle=king_ghidorah_bed]");
  await expect(cycle).toHaveCount(1);
  await expect(option).not.toHaveClass(/reward-foil/);
  await cycle.click();
  await expect(option).toHaveClass(/reward-foil/);
  await expect(option).not.toHaveClass(/reward-prism/);
  await cycle.click();
  await expect(option).toHaveClass(/reward-prism/);
  await option.click();

  await expect(page.locator("#profileFavoriteCardPreview .card")).toHaveClass(/reward-prism/);
  await page.locator("#profileForm button[type=submit]").click();
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)), storageKey)).toMatchObject({
    favoriteCardId: "king_ghidorah_bed",
    favoriteCardStyle: "prism"
  });
  await expect.poll(() => page.evaluate((key) => JSON.parse(localStorage.getItem(key)).selected.king_ghidorah_bed, styleKey)).toBe("normal");
  await page.reload();
  await page.locator("#homeProfileButton").click();
  await expect(page.locator("#profileFavoriteCardPreview .card")).toHaveClass(/reward-prism/);
});

test("好きなカード一覧はカード全体を保ち、一覧部分だけ縦スクロールする", async ({ page }) => {
  await page.locator("#homeProfileButton").click();
  await page.locator("#profileFavoriteCardButton").click();

  const layout = await page.locator("#profileCardGrid").evaluate((grid) => {
    const firstCard = grid.querySelector("[data-profile-card-id]");
    const cardRect = firstCard.getBoundingClientRect();
    return {
      cardRatio: cardRect.width / cardRect.height,
      cardIsPortrait: cardRect.height > cardRect.width,
      overflowY: getComputedStyle(grid).overflowY,
      canScroll: grid.scrollHeight > grid.clientHeight
    };
  });

  expect(layout.cardRatio).toBeGreaterThan(0.6);
  expect(layout.cardRatio).toBeLessThan(0.8);
  expect(layout.cardIsPortrait).toBe(true);
  expect(layout.overflowY).toBe("auto");
  expect(layout.canScroll).toBe(true);
});

test("プロフィールはソロのユーザー側だけに反映し、CPUへ切り替えると既存表示へ戻る", async ({ page }) => {
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({
    username: "テスト観戦者",
    avatarId: "robot_antenna",
    favoriteCardId: "general_student"
  })), storageKey);
  await page.reload();
  await page.locator("#homeNavSoloButton").click();
  await page.locator("#soloTrainingButton").click();
  await expect(page.locator("#soloLeftRoleTitle")).toHaveText("テスト観戦者");
  await expect(page.locator("#soloLeftAvatar")).toHaveClass(/avatar-robot-antenna/);

  await page.locator("#soloLeftControllerButton").click();
  await expect(page.locator("#soloLeftRoleTitle")).toHaveText("CPU");
  await expect(page.locator("#soloLeftAvatar")).toHaveClass(/cpu/);
  await expect(page.locator("#soloLeftAvatar")).not.toHaveClass(/avatar-robot-antenna/);
  await expect(page.locator("#soloDeckScreen .training-player-panel").last().locator(".training-avatar")).toHaveClass(/cpu/);
});

test("壊れた保存値や存在しないカードIDは既定値へ正規化して画面を壊さない", async ({ page }) => {
  await page.evaluate((key) => localStorage.setItem(key, JSON.stringify({
    username: "   ",
    avatarId: "unknown-avatar",
    favoriteCardId: "missing-card",
    commentParts: ["U太", "存在しない", null, "余分"]
  })), storageKey);
  await page.reload();
  await expect(page.locator("#homeProfileName")).toHaveText("チバトル学生");
  await expect(page.locator("#homeProfileAvatar")).toHaveClass(/user/);
  await expect(page.locator("#homeProfileFavorite")).toContainText("未設定");
  await page.locator("#homeProfileButton").click();
  await expect(page.locator("#profileCommentPreview")).toHaveText("U太　お願いします　エンジョイ");
});
