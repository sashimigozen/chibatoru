const { test, expect } = require("@playwright/test");
const { spawn } = require("node:child_process");
const net = require("node:net");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
let server, gameUrl;

test.beforeAll(async () => {
  const port = await new Promise(resolve => {
    const probe = net.createServer();
    probe.listen(0, "127.0.0.1", () => { const port = probe.address().port; probe.close(() => resolve(port)); });
  });
  gameUrl = pathToFileURL(path.join(__dirname, "..", "index.html"));
  gameUrl.searchParams.set("ws", `ws://127.0.0.1:${port}`);
  server = spawn(process.execPath, [path.join(__dirname, "..", "server", "server.js")], {
    env: { ...process.env, PORT: String(port) }, stdio: ["ignore", "pipe", "pipe"]
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("server startup timeout")), 5000);
    server.stdout.on("data", chunk => { if (String(chunk).includes("listening")) { clearTimeout(timer); resolve(); } });
    server.once("error", reject);
  });
});
test.afterAll(() => server?.kill("SIGTERM"));


for(const actorSide of ['player','opponent'])test(`オンライン双方・観戦でも高負荷のダメージを見せてから勝敗を出す ${actorSide}`,async({browser})=>{
 test.setTimeout(90000);const contexts=await Promise.all(Array.from({length:3},()=>browser.newContext({viewport:{width:1440,height:900}})));
 const [host,guest,spectator]=await Promise.all(contexts.map(c=>c.newPage()));const errors=[];
 try{
  for(const p of [host,guest,spectator]){p.on('pageerror',e=>errors.push(e.message));await p.goto(gameUrl.href);await p.locator('#homeNavBattleButton').click();}
  for(const p of [host,guest])await p.locator('#onlinePrivateMatchButton').click();
  await host.locator('#onlineCreateRoomButton').click();await expect.poll(()=>host.evaluate(()=>state.online.role)).toBe('host');
  const code=await host.evaluate(()=>state.online.roomCode);await guest.locator('.private-code-entry > summary').click();await guest.locator('#onlineRoomInput').fill(code);await guest.locator('#onlineJoinRoomButton').click();
  for(const p of [host,guest]){await expect.poll(()=>p.evaluate(()=>state.online.connected)).toBe(true);await p.evaluate(()=>{state.deckBuilder.counts.player=createAutoDeckCounts();document.getElementById('onlineDeckSelect').dispatchEvent(new Event('change',{bubbles:true}));});await p.locator('#onlineReadyButton').click();}
  await expect.poll(()=>host.evaluate(()=>state.online.remoteReady)).toBe(true);await host.locator('#onlineStartButton').click();await expect.poll(()=>guest.evaluate(()=>state.online.started)).toBe(true);
  await host.evaluate(side=>{startCardTest('failure_student');state.testMode=false;state.training.skipAnimations=false;state.currentSide=side;state.environment=null;
   for(const owner of ['player','opponent'])Object.assign(state.players[owner],{board:{teacher:null,seats:Array(9).fill(null)},hand:[],deck:Array.from({length:10},()=>createCardFromBase('general_student',owner)),trash:[],late:[],life:owner===side?4:20,will:10,maxWill:10});
   state.players[side].hand=Array.from({length:2},()=>Object.assign(createCardFromBase('general_student',side),{handLoadLevel:2}));render();onlineBroadcastState(true);
  },actorSide);
  await spectator.locator('#onlineSpectateButton').click();await spectator.locator('#onlineSpectateRoomInput').fill(code);await spectator.locator('#onlineSpectateSearchButton').click();await expect.poll(()=>spectator.evaluate(()=>state.online.started)).toBe(true);
  for(const p of [host,guest,spectator]){
   await expect.poll(()=>p.evaluate(()=>battlePresentationBusy())).toBe(false);
   await p.evaluate(()=>{window.resultFrames=[];const sample=()=>{if(state.screen!=='battle')return;resultFrames.push({at:Date.now(),own:document.querySelector('#playerLifeTarget .life-heart-value')?.textContent,enemy:document.querySelector('#opponentLifeTarget .life-heart-value')?.textContent,floating:!!document.querySelector('.floating-pop'),result:!elements.resultOverlay.classList.contains('hidden')});requestAnimationFrame(sample);};requestAnimationFrame(sample);});
  }
  const actor=actorSide==='player'?host:guest;await actor.locator('#endTurnButton').click();
  for(const p of [host,guest,spectator]){
   await expect.poll(()=>p.evaluate(()=>state.gameOver)).toBe(true);await expect(p.locator('#resultOverlay')).toBeVisible();await expect.poll(()=>p.evaluate(()=>resultFrames.some(f=>f.result))).toBe(true);
   const dyingSide=p===guest?(actorSide==='player'?'opponent':'player'):actorSide;
   const r=await p.evaluate(()=>({first:resultFrames.find(f=>f.result),until:drawEffectVisualUntil,frames:resultFrames}));
   expect(r.first.at).toBeGreaterThanOrEqual(r.until);expect(r.first.floating).toBe(false);expect(r.first[dyingSide==='player'?'own':'enemy']).toBe('0');
   expect(r.frames.some(f=>f.at<r.first.at&&f[dyingSide==='player'?'own':'enemy']==='0'&&!f.result)).toBe(true);
  }
  expect(errors).toEqual([]);
 }finally{await Promise.all(contexts.map(c=>c.close()));}
});
