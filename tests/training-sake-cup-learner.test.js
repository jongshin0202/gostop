const test=require('node:test'),assert=require('node:assert/strict');
const {contextFromVisible,SakeCupDecisionRanker,guardedChoice}=require('../training-learning/sake-cup-learner.js');
const engine=require('../game-engine.js');
test('Sake Cup public scoring context matches native scorer for all captured prefixes',()=>{
 const cup=engine.masterDeck.find(c=>c.id==='m9-1'),deck=engine.masterDeck.filter(c=>c!==cup);
 for(let i=0;i<=deck.length;i++){const cards=deck.slice(0,i);const context=contextFromVisible({hand:[],floor:[],computerCaptured:[],humanCaptured:[cup,...cards].map(c=>c.id)});
 const before=engine.scorePlayer({captured:cards}).total;
 assert.equal(context.pictureGain,engine.scorePlayer({captured:[...cards,cup],gukjinMode:'animal'}).total-before);
 assert.equal(context.singleGain,engine.scorePlayer({captured:[...cards,cup],gukjinMode:'pi'}).total-before);}
});
test('confirmed choice trains independent model, guards immediate scoring and minimum examples',()=>{
 const visible={hand:[],floor:[],computerCaptured:[],humanCaptured:['m9-1','m2-1','m4-1','m5-1','m6-1','m7-1','m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m4-3']};
 const context=contextFromVisible(visible),model=new SakeCupDecisionRanker();
 assert.equal(context.pictures,5);assert.equal(context.singles,7);assert.equal(context.pictureGain,1);assert.equal(context.singleGain,0);
 for(let i=0;i<10;i++)model.trainGame({id:'game'+i,complete:true,decisions:[{context,chosenAction:'single'}]});
 assert.equal(model.rank(context).action,'single');assert.equal(guardedChoice(model.export(),context,'picture'),'picture');
 const tied=contextFromVisible({...visible,humanCaptured:['m9-1']});
 assert.equal(guardedChoice(model.export(),tied,'picture'),'single');
 assert.equal(guardedChoice({...model.export(),examples:9},tied,'picture'),'picture');
 assert.equal(contextFromVisible({...visible,floor:['m9-1']}),null);
});
