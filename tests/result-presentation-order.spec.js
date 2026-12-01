const {test,expect}=require('@playwright/test');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const url=pathToFileURL(path.join(__dirname,'..','index.html')).href;
async function prepare(page){
 await page.setViewportSize({width:1440,height:900});await page.goto(url);
 await page.evaluate(()=>{startCardTest('failure_student');scheduleOpponentAI=()=>{};state.training.skipAnimations=false;state.environment=null;state.actionTurn=5;state.recentBoardTrash=[];
  for(const side of ['player','opponent'])Object.assign(state.players[side],{board:{teacher:null,seats:Array(9).fill(null)},hand:[],trash:[],deck:Array.from({length:8},()=>createCardFromBase('general_student',side)),life:20,will:10,maxWill:10});
  render();window.resultFrames=[];
  const sample=()=>{if(state.screen!=='battle')return;resultFrames.push({at:Date.now(),own:document.querySelector('#playerLifeTarget .life-heart-value')?.textContent,enemy:document.querySelector('#opponentLifeTarget .life-heart-value')?.textContent,floating:!!document.querySelector('.floating-pop'),result:!elements.resultOverlay.classList.contains('hidden'),ultimate:!elements.ultimateYutaOverlay.classList.contains('hidden')});window.requestAnimationFrame(sample);};window.requestAnimationFrame(sample);
 });
 await expect.poll(()=>page.evaluate(()=>battlePresentationBusy()),{timeout:15000}).toBe(false);
}
for(const side of ['player','opponent'])test(`${side}: 負荷の最後のダメージ表示と気力0の後に結果を表示`,async({page})=>{
 await prepare(page);
 await page.evaluate(side=>{state.currentSide=side;state.players[side].life=side==='player'?3:4;state.players[side].hand=Array.from({length:side==='player'?3:2},()=>Object.assign(createCardFromBase('general_student',side),{handLoadLevel:side==='player'?1:2}));render();},side);
 await expect.poll(()=>page.evaluate(()=>battlePresentationBusy())).toBe(false);
 if(side==='player')await page.locator('#endTurnButton').click();else await page.evaluate(()=>endTurn({fromAi:true}));
 await expect.poll(()=>page.evaluate(()=>state.gameOver)).toBe(true);
 const until=await page.evaluate(()=>drawEffectVisualUntil);
 await expect(page.locator('#resultOverlay')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>resultFrames.some(f=>f.result))).toBe(true);
 const frames=await page.evaluate(()=>resultFrames),first=frames.find(f=>f.result);
 expect(first.at).toBeGreaterThanOrEqual(until);expect(first.floating).toBe(false);
 expect(first[side==='player'?'own':'enemy']).toBe('0');
 expect(frames.some(f=>f.at<first.at&&f[side==='player'?'own':'enemy']==='0'&&!f.result&&!f.ultimate)).toBe(true);
 expect(await page.evaluate(()=>({winner:state.gameWinner,life:state.players[state.currentSide].life}))).toEqual({winner:side==='player'?'opponent':'player',life:0});
 await page.screenshot({path:test.info().outputPath(`load-result-${side}.png`)});
});
test('通常の効果ダメージでも、繰り返し描画しても最後の表示より先に結果を出さない',async({page})=>{
 await prepare(page);
 const until=await page.evaluate(()=>{state.players.opponent.life=2;render();damagePlayer('opponent',2);checkLifeVictory();render();showResultOverlay(state.gameWinner,state.gameResultOptions);render();return drawEffectVisualUntil;});
 await expect(page.locator('#resultOverlay')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>resultFrames.some(f=>f.result))).toBe(true);
 const frame=await page.evaluate(()=>resultFrames.find(f=>f.result));expect(frame.at).toBeGreaterThanOrEqual(until);expect(frame.floating).toBe(false);expect(frame.enemy).toBe('0');
});
test('UU太の文字演出も気力0と最後のダメージ表示の後に開始する',async({page})=>{
 await prepare(page);
 const until=await page.evaluate(()=>{state.players.player.ultimateYutaAttendance=true;state.players.opponent.life=1;render();damagePlayer('opponent',1);checkLifeVictory();render();return drawEffectVisualUntil;});
 await expect(page.locator('#ultimateYutaOverlay')).toBeVisible();
 await expect.poll(()=>page.evaluate(()=>resultFrames.some(f=>f.ultimate))).toBe(true);
 const frame=await page.evaluate(()=>resultFrames.find(f=>f.ultimate));expect(frame.at).toBeGreaterThanOrEqual(until);expect(frame.floating).toBe(false);expect(frame.enemy).toBe('0');
 await expect(page.locator('#resultOverlay')).toBeHidden();await expect(page.locator('#battleScreen')).toHaveClass(/ultimate-yuta-field/);
});
test('結果待ちの間に別の対戦へ移ったら古い結果を表示しない',async({page})=>{
 await prepare(page);
 await page.evaluate(()=>{state.players.opponent.life=1;damagePlayer('opponent',1);checkLifeVictory();render();startCardTest('failure_student');scheduleOpponentAI=()=>{};});
 await page.waitForTimeout(2000);await expect(page.locator('#resultOverlay')).toBeHidden();await expect(page.locator('#ultimateYutaOverlay')).toBeHidden();
 expect(await page.evaluate(()=>state.gameOver)).toBe(false);
});
test('演出ありの連続AI対戦も、結果表示より先に次の試合へ進めない',async({page})=>{
 await prepare(page);
 await page.evaluate(()=>{state.training.active=true;state.training.leftController='ai';state.training.replayRemaining=1;window.replayed=0;startNextTrainingReplay=()=>{window.replayed+=1;};state.players.opponent.life=1;render();damagePlayer('opponent',1);checkLifeVictory();render();});
 await expect(page.locator('#resultOverlay')).toBeVisible();expect(await page.evaluate(()=>window.replayed)).toBe(0);
 await expect.poll(()=>page.evaluate(()=>window.replayed)).toBe(1);
});

test('致死でない負荷では結果を出さず、ダメージ表示後に次のターンへ進む',async({page})=>{
 await prepare(page);
 await page.evaluate(()=>{state.players.player.life=3;state.players.player.hand=[Object.assign(createCardFromBase('general_student','player'),{handLoadLevel:1})];render();});
 await expect.poll(()=>page.evaluate(()=>battlePresentationBusy())).toBe(false);
 await page.locator('#endTurnButton').click();await expect.poll(()=>page.evaluate(()=>state.currentSide)).toBe('opponent');
 expect(await page.evaluate(()=>({life:state.players.player.life,over:state.gameOver}))).toEqual({life:2,over:false});await expect(page.locator('#resultOverlay')).toBeHidden();
});
test('演出を省略する連続AI対戦は結果待ちで停止しない',async({page})=>{
 await prepare(page);
 await page.evaluate(()=>{state.training.active=true;state.training.leftController='ai';state.training.skipAnimations=true;state.training.replayRemaining=1;window.replayed=0;startNextTrainingReplay=()=>{window.replayed+=1;};state.players.opponent.life=0;checkLifeVictory();render();});
 await expect.poll(()=>page.evaluate(()=>window.replayed)).toBe(1);await expect(page.locator('#resultOverlay')).toBeHidden();
});
