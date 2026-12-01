const {test,expect}=require('@playwright/test');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
test.beforeEach(async({page})=>{
  await page.goto(pathToFileURL(path.join(__dirname,'..','index.html')).href);
  await page.evaluate(()=>{startCardTest('umaibo');state.environment=null;state.training.skipAnimations=true;scheduleOpponentAI=()=>{};});
});
test('完成品7種類は破壊以外では校外に残るが通常の回収対象にはしない',async({page})=>{
  const result=await page.evaluate(()=>{
    const ids=[...Object.values(HORSE_PAIR_RESULTS),'where_uma_bone_maibo'];state.players.player.trash=[];
    const cards=ids.map(id=>createCardFromBase(id,'player'));
    cards.forEach(card=>moveToTrash('player',card));
    return {tokens:cards.every(isTokenCard),vanished:cards.some(card=>card.tokenVanished),recoverable:cards.some(canRecoverTrashCard),trash:state.players.player.trash.length,
      untouched:[...HORSE_MATERIAL_IDS,'double_diamond','ultimate_yuta'].every(id=>!isTokenCard(createCardFromBase(id,'player')))};
  });
  expect(result).toEqual({tokens:true,vanished:false,recoverable:false,trash:7,untouched:true});
});
test('校外にある完成品は維持し、新たな破壊では本体を残さず素材だけを置く',async({page})=>{
  expect(await page.evaluate(()=>{
    const card=makeBoardCard(createCardFromBase('umaibo','player'));delete card.token;
    state.players.player.trash=[{...card}];removeLegacyTrashTokens();const oldTrash=state.players.player.trash.length;
    state.players.player.board={teacher:null,seats:Array(9).fill(null)};state.players.player.board.seats[0]=card;
    destroyBoardCard({owner:'player',zone:'seat',index:0});
    return {oldTrash,trash:state.players.player.trash.length,field:state.players.player.board.seats[0]};
  })).toEqual({oldTrash:1,trash:3,field:null});
});
test('直接手札に戻す処理はミジンコと同じ挙動を維持する',async({page})=>{
  expect(await page.evaluate(()=>{
    state.players.player.board={teacher:null,seats:Array(9).fill(null)};state.players.player.hand=[];state.players.player.will=10;
    const card=makeBoardCard(createCardFromBase('umaibo','player'));state.players.player.board.seats[0]=card;
    const item=createCardFromBase('go_home','player');state.players.player.hand=[item];
    castItemOnCard('player',item,'player','seat',0,false);
    return state.players.player.hand.some(card=>card.baseId==='umaibo'&&isTokenCard(card));
  })).toBe(true);
});
