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


for(const actorSide of ['player','opponent'])for(const selected of ['extra_student',null,'wonton_greeting'])test(`万豚記の任意の校外送りと提出をオンライン双方・観戦へ同期 ${actorSide}/${selected||'skip'}`,async({browser})=>{
 test.setTimeout(90000);const contexts=await Promise.all(Array.from({length:3},()=>browser.newContext({viewport:{width:1440,height:900}})));const [host,guest,spectator]=await Promise.all(contexts.map(c=>c.newPage()));const errors=[];
 try{
  for(const p of [host,guest,spectator]){p.on('pageerror',e=>errors.push(e.message));await p.goto(gameUrl.href);await p.locator('#homeNavBattleButton').click();}
  for(const p of [host,guest])await p.locator('#onlinePrivateMatchButton').click();await host.locator('#onlineCreateRoomButton').click();await expect.poll(()=>host.evaluate(()=>state.online.role)).toBe('host');
  const code=await host.evaluate(()=>state.online.roomCode);await guest.locator('.private-code-entry > summary').click();await guest.locator('#onlineRoomInput').fill(code);await guest.locator('#onlineJoinRoomButton').click();
  for(const p of [host,guest]){await expect.poll(()=>p.evaluate(()=>state.online.connected)).toBe(true);await p.evaluate(()=>{state.deckBuilder.counts.player=createAutoDeckCounts();document.getElementById('onlineDeckSelect').dispatchEvent(new Event('change',{bubbles:true}));});await p.locator('#onlineReadyButton').click();}
  await expect.poll(()=>host.evaluate(()=>state.online.remoteReady)).toBe(true);await host.locator('#onlineStartButton').click();await expect.poll(()=>guest.evaluate(()=>state.online.started)).toBe(true);
  await host.evaluate(({side,selected})=>{startCardTest('wonton_ki');state.testMode=false;state.training.skipAnimations=true;state.currentSide=side;state.actionTurn=8;state.environment=makeBoardCard(createCardFromBase('wonton_ki',oppositeSide(side)));
   for(const owner of ['player','opponent'])Object.assign(state.players[owner],{board:{teacher:null,seats:Array(9).fill(null)},hand:[],deck:['ruler','general_student','onigiri_draw'].map(id=>createCardFromBase(id,owner)),trash:[],late:[],life:20,will:10,maxWill:10,submissionCounters:{}});
   state.players[side].hand=[selected||'extra_student','strong_student'].map(id=>createCardFromBase(id,side));render();onlineBroadcastState(true);
  },{side:actorSide,selected});
  await spectator.locator('#onlineSpectateButton').click();await spectator.locator('#onlineSpectateRoomInput').fill(code);await spectator.locator('#onlineSpectateSearchButton').click();await expect.poll(()=>spectator.evaluate(()=>state.online.started)).toBe(true);
  for(const p of [host,guest,spectator])await expect.poll(()=>p.evaluate(()=>battlePresentationBusy())).toBe(false);
  const actor=actorSide==='player'?host:guest,other=actorSide==='player'?guest:host;await actor.locator('#endTurnButton').click({force:true});
  await expect.poll(()=>actor.evaluate(()=>state.pendingCardChoice?.context?.kind)).toBe('wonton_exchange');
  expect(await host.evaluate(()=>state.currentSide)).toBe(actorSide);
  expect(await other.evaluate(()=>state.pendingCardChoice?.context?.kind||null)).toBeNull();expect(await spectator.evaluate(()=>state.pendingCardChoice?.context?.kind||null)).toBeNull();
  await expect(actor.locator('#wontonExchangeConsentModal')).toBeVisible();
  const resync = async () => {
    if(actorSide!=='opponent')return;
    const seq=await guest.evaluate(()=>state.online.lastSnapshotSeq);
    await host.evaluate(()=>onlineBroadcastState(true));
    await expect.poll(()=>guest.evaluate(()=>state.online.lastSnapshotSeq)).toBeGreaterThan(seq);
  };
  await resync();await expect(actor.locator('#wontonExchangeConsentModal')).toBeVisible();
  await expect(other.locator('#wontonExchangeConsentModal')).toBeHidden();await expect(spectator.locator('#wontonExchangeConsentModal')).toBeHidden();
  if(selected){await actor.locator('#wontonExchangeUseButton').click();await resync();await expect(actor.locator('#wontonExchangeConsentModal')).toBeHidden();await expect(actor.locator('#threeGesturesStage')).toBeVisible();await actor.evaluate(id=>toggleCardChoiceCard(state.pendingCardChoice.cards.find(c=>c.baseId===id).instanceId),selected);await actor.locator('#threeGesturesConfirmButton').click();}
  else await actor.locator('#wontonExchangeSkipButton').click();
  for(const p of [host,guest,spectator]){
   const own=p===guest?(actorSide==='player'?'opponent':'player'):actorSide;
   await expect.poll(()=>p.evaluate(own=>({side:state.currentSide,own,trash:state.players[own].trash.map(c=>c.baseId),count:wontonCount(own),deck:state.players[own].deck.length}),own),{timeout:15000}).toEqual({side:own==='player'?'opponent':'player',own,trash:selected?[selected]:[],count:selected==='wonton_greeting'?1:0,deck:selected==='wonton_greeting'?2:3});
  }
  const expected=selected==='wonton_greeting'?['strong_student','wonton_stall','ruler']:selected?['strong_student']:['extra_student','strong_student'];
  expect(await actor.evaluate(()=>state.players.player.hand.map(c=>c.baseId))).toEqual(expected);expect(errors).toEqual([]);
 }finally{await Promise.all(contexts.map(c=>c.close()));}
});
