/* Independent Sake Cup decision model; existing Shake/Bomb weights unchanged. */
((root)=>{
'use strict';
const ACTIONS=Object.freeze(['picture','single']);
const animalIds=new Set(['m2-1','m4-1','m5-1','m6-1','m7-1','m8-2','m10-1','m12-2']);
const piIds=new Set(['m1-3','m1-4','m2-3','m2-4','m3-3','m3-4','m4-3','m4-4','m5-3','m5-4','m6-3','m6-4','m7-3','m7-4','m8-3','m8-4','m9-3','m9-4','m10-3','m10-4','m11-2','m11-3','m11-4','m12-4']);
const double=id=>id==='m11-3'||id==='m12-4';
const valid=id=>typeof id==='string'&&/^m(?:[1-9]|1[0-2])-[1-4]$/.test(id);
const month=id=>Number(id.split('-')[0].slice(1));
function contextFromVisible(visible){
 const fields=['hand','floor','humanCaptured','computerCaptured'];
 if(fields.some(k=>!Array.isArray(visible?.[k])))return null;
 const all=fields.flatMap(k=>visible[k]);
 if(all.length>48||new Set(all).size!==all.length||all.some(id=>!valid(id))||
  !visible.humanCaptured.includes('m9-1'))return null;
 const own=visible.humanCaptured,hand=visible.hand,floor=visible.floor;
 const pictures=own.filter(id=>animalIds.has(id)).length;
 const singles=own.filter(id=>piIds.has(id)).reduce((n,id)=>n+(double(id)?2:1),0);
 const reachable=[...hand.filter(id=>floor.some(x=>month(x)===month(id))),
  ...floor.filter(id=>hand.some(x=>month(x)===month(id)))];
 return {kind:'sake-cup',pictures,singles,
  pictureRoutes:reachable.filter(id=>animalIds.has(id)).length,
  singleRoutes:reachable.filter(id=>piIds.has(id)).reduce((n,id)=>n+(double(id)?2:1),0),
  pictureGain:Math.max(0,pictures-3)-Math.max(0,pictures-4),
  singleGain:Math.max(0,singles-7)-Math.max(0,singles-9)};
}
const finite=w=>Array.isArray(w)&&w.length===16&&w.every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<=8);
const validContext=c=>c?.kind==='sake-cup'&&['pictures','singles','pictureRoutes','singleRoutes','pictureGain','singleGain'].every(k=>Number.isSafeInteger(c[k])&&c[k]>=0&&c[k]<=48);
function features(c,action){
 if(!validContext(c)||!ACTIONS.includes(action))return null;
 const row=Array(16).fill(0),i=action==='picture'?0:8;
 [1,c.pictures/8,c.singles/26,c.pictureRoutes/8,c.singleRoutes/26,
 c.pictureGain,c.singleGain/2,Number(c.singles>=7&&c.singles<10)].forEach((v,j)=>row[i+j]=Math.min(1,v));
 return row;
}
const dot=(a,b)=>a.reduce((s,w,i)=>s+w*b[i],0);
class SakeCupDecisionRanker{
 constructor(model){this.weights=model===undefined||model===null?Array(16).fill(0):[...model.weights];if(!finite(this.weights))throw Error('INVALID_SAKE_WEIGHTS');this.examples=Number.isSafeInteger(model?.examples)&&model.examples>=0?model.examples:0;this.games=new Set(model?.games||[]);}
 rank(context){if(!validContext(context))return null;return ACTIONS.map(action=>({action,score:dot(this.weights,features(context,action))})).sort((a,b)=>b.score-a.score||a.action.localeCompare(b.action))[0];}
 trainGame(game){if(!game?.complete||typeof game.id!=='string'||!Array.isArray(game.decisions))throw Error('Only completed games train');if(this.games.has(game.id))return 0;let count=0;for(const d of game.decisions){if(!ACTIONS.includes(d.chosenAction)||!validContext(d.context))continue;const win=features(d.context,d.chosenAction),lose=features(d.context,ACTIONS.find(a=>a!==d.chosenAction)),delta=win.map((v,i)=>v-lose[i]);const gain=.12/(1+Math.exp(Math.max(-30,Math.min(30,dot(this.weights,delta)))));this.weights=this.weights.map((w,i)=>Math.max(-8,Math.min(8,w+gain*delta[i])));count++;}if(count){this.examples+=count;this.games.add(game.id);}return count;}
 export(){return {examples:this.examples,weights:[...this.weights],games:[...this.games]};}
}
function guardedChoice(model,context,baseline){
 if(!ACTIONS.includes(baseline)||!validContext(context)||!Number.isSafeInteger(model?.examples)||model.examples<10||!finite(model?.weights)||
 context.pictureGain!==context.singleGain)return baseline;
 const ranked=new SakeCupDecisionRanker(model).rank(context);
 return ranked&&ranked.score-dot(model.weights,features(context,baseline))>.08?ranked.action:baseline;
}
const api=Object.freeze({ACTIONS,contextFromVisible,SakeCupDecisionRanker,guardedChoice});
root.GoStopSakeCupLearner=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
