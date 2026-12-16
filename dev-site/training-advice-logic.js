/* Pure, removable Training-only presentation decisions.
 * Inputs are only cards already visible to the player.
 * Does not access game state, hidden deck/order or network.
 */
((root)=>{
'use strict';
const monthOf=id=>Number(/^m(\d{1,2})-/.exec(String(id||''))?.[1]);
const unique=ids=>[...new Set((ids||[]).filter(Boolean))];
const options=Object.freeze(['bright','godori','red','blue','grass','singles','pictures']);
const STRIPE_MONTHS={red:[1,2,3],blue:[6,9,10],grass:[4,5,7]};
function cardsFor(ids,deck){return unique(ids).map(id=>deck.find(c=>c.id===id)).filter(Boolean);}
function securedDiscard({cardId,hand=[],floor=[],humanCaptured=[],computerCaptured=[]}={}){
 const month=monthOf(cardId),same=ids=>unique(ids).filter(id=>monthOf(id)===month);
 if(!(month>=1&&month<=12)||!hand.includes(cardId))return false;
 const otherInHand=same(hand).filter(id=>id!==cardId);
 if(otherInHand.length!==1||same(floor).length)return false;
 const captured=unique([...humanCaptured,...computerCaptured]);
 if(same(captured).length!==2)return false;
 return new Set([...otherInHand,cardId,...same(captured)]).size===4;
}
// A delayed discard is genuinely locked only when the other same-month card
// is in our hand and all remaining family cards are already captured. This
// does NOT assume opponent cards or future deck order.
const LOCKED_DISCARD_COPY=Object.freeze({
 en:(name,family)=>name+' is locked in and secured: your other '+family+' card lets you capture it next turn.',
 ko:(name,family)=>name+'은 확보된 패입니다. 손에 남은 '+family+' 패로 다음 차례에 다시 먹을 수 있습니다.',
 es:(name,family)=>name+' está asegurada: tu otra carta de '+family+' permite recuperarla en el siguiente turno.',
 fr:(name,family)=>name+' est sécurisée : votre autre carte '+family+' permet de la reprendre au prochain tour.',
 de:(name,family)=>name+' ist gesichert: Mit deiner anderen '+family+'-Karte kannst du sie im nächsten Zug zurückholen.',
 ja:(name,family)=>name+'は確保済みです。手札のもう1枚の'+family+'の札で次の手番に取り戻せます。',
 zh:(name,family)=>name+'已经锁定：你手中另一张'+family+'牌可在下一轮收回它。'
});
function lockedDiscardReason(cardId,visible={},deck=[],locale='en',name=''){
 if(!securedDiscard({...visible,cardId})||!Array.isArray(deck))return null;
 const familyCards=deck.filter(card=>card.month===monthOf(cardId));
 const accounted=new Set([...(visible.hand||[]),...(visible.floor||[]),
  ...(visible.humanCaptured||[]),...(visible.computerCaptured||[])]);
 if(familyCards.length!==4||familyCards.some(card=>!accounted.has(card.id)))return null;
 const familyName=['Pine','Plum','Cherry','Vine','Iris','Rose','Bush','Hill',
  'Daisy','Star','Berry','Willow'][monthOf(cardId)-1];
 const display=name||deck.find(card=>card.id===cardId)?.id||'Card';
 return (LOCKED_DISCARD_COPY[locale]||LOCKED_DISCARD_COPY.en)(display,familyName);
}
function stripePotential(set,{hand=[],floor=[],humanCaptured=[],computerCaptured=[]},deck){
 const stripeCards=deck.filter(c=>c.type==='ribbon'&&c.ribbonSet===set&&STRIPE_MONTHS[set]?.includes(c.month));
 if(stripeCards.length!==3)return {possible:false,owned:0,reachable:0};
 const lost=stripeCards.filter(c=>computerCaptured.includes(c.id));
 if(lost.length)return {possible:false,owned:0,reachable:0};
 const owned=stripeCards.filter(c=>humanCaptured.includes(c.id)||hand.includes(c.id)).length;
 const reachable=stripeCards.filter(c=>floor.includes(c.id)&&hand.some(id=>monthOf(id)===c.month)).length;
 return {possible:true,owned,reachable};
}
function drawTargetScore(card,visible,deck){
 if(!card)return -1;
 if(card.type==='bright')return 1000;
 if(card.flags?.includes('godori')){
  const lost=deck.filter(c=>c.flags?.includes('godori')&&visible.computerCaptured?.includes(c.id)).length;
  return lost?360:890;
 }
 if(card.type==='ribbon'){
  const progress=stripePotential(card.ribbonSet,visible,deck);
  return 625+(progress.possible?progress.owned*80+progress.reachable*35:0);
 }
 if(card.flags?.includes('doublePi')||card.flags?.includes('switchPi'))return 575;
 if(card.type==='pi')return 450;
 return card.type==='animal'?330:0;
}
function recommendDrawTarget(targetIds,visible,deck){
 if(!Array.isArray(targetIds)||targetIds.length<2||!Array.isArray(deck))return null;
 const candidates=unique(targetIds).map(id=>deck.find(c=>c.id===id)).filter(Boolean);
 if(candidates.length<2)return null;
 candidates.sort((a,b)=>drawTargetScore(b,visible,deck)-drawTargetScore(a,visible,deck)||a.id.localeCompare(b.id));
 return {cardId:candidates[0].id,legalIds:candidates.map(c=>c.id),reason:'capture-value'};
}
const T={
 en:{draw:n=>'Choose '+n+'.',safe:n=>'Discard '+n+'. You hold the only matching card, so you can take it back.',paired:n=>'Discard '+n+'. Keep your stronger matching card.',noMatch:n=>'Discard '+n+'. No capture is available.'},
 ko:{draw:n=>n+'을 선택하세요.',safe:n=>n+'을 내세요. 남은 같은 무늬 패가 손에 있어 다시 가져올 수 있습니다.',paired:n=>n+'을 내고 가치가 높은 같은 무늬 패를 남기세요.',noMatch:n=>n+'을 내세요. 지금 먹을 패가 없습니다.'},
 es:{draw:n=>'Elige '+n+'.',safe:n=>'Descarta '+n+'. Conservas la única pareja, así que podrás recuperarla.',paired:n=>'Descarta '+n+'. Guarda la carta más valiosa del mismo grupo.',noMatch:n=>'Descarta '+n+'. No hay captura disponible.'},
 fr:{draw:n=>'Choisissez '+n+'.',safe:n=>'Défaussez '+n+'. Vous gardez la seule carte correspondante pour la récupérer.',paired:n=>'Défaussez '+n+'. Gardez la carte de même famille la plus précieuse.',noMatch:n=>'Défaussez '+n+'. Aucune prise possible.'},
 de:{draw:n=>'Wähle '+n+'.',safe:n=>'Wirf '+n+' ab. Du hältst die einzige passende Karte zum späteren Aufnehmen.',paired:n=>'Wirf '+n+' ab. Behalte die wertvollere Karte derselben Familie.',noMatch:n=>'Wirf '+n+' ab. Kein Treffer möglich.'},
 ja:{draw:n=>n+'を選びましょう。',safe:n=>n+'を捨てます。対になる札は手元にあり、あとで回収できます。',paired:n=>n+'を捨てて、価値の高い同じ組の札を残しましょう。',noMatch:n=>n+'を捨てます。取れる札はありません。'},
 zh:{draw:n=>'选择'+n+'。',safe:n=>'打出'+n+'。唯一匹配的牌还在手中，可再收回。',paired:n=>'打出'+n+'，保留同组价值更高的牌。',noMatch:n=>'打出'+n+'。目前无牌可收。'}
};
// Only claim a forced capture if there is exactly ONE legal hand-card/table
// target pair. A single matching hand card with two table targets is a choice,
// not a forced capture. No unseen cards or future draw assumptions.
function captureOptions({hand=[],floor=[]}={}){
 const captures=[];
 for(const h of unique(hand)){
  const hm=monthOf(h);
  if(!Number.isInteger(hm)||hm<1||hm>12)continue;
  for(const f of unique(floor))if(monthOf(f)===hm)captures.push({handId:h,floorId:f});
 }
 return captures;
}
function onlyCaptureOption(visible={}){
 const captures=captureOptions(visible);
 return captures.length===1?captures[0]:null;
}
const onlyCaptureCopy={
 en:(h,f)=>'Play '+h+' onto '+f+'. This is the only available capture.',
 ko:(h,f)=>h+'을 '+f+'에 내세요. 지금 먹을 수 있는 유일한 선택입니다.',
 es:(h,f)=>'Juega '+h+' sobre '+f+'. Es la única captura disponible.',
 fr:(h,f)=>'Jouez '+h+' sur '+f+'. C’est la seule prise possible.',
 de:(h,f)=>'Spiele '+h+' auf '+f+'. Das ist der einzige mögliche Fangzug.',
 ja:(h,f)=>h+'を'+f+'に出しましょう。今取れる唯一の組み合わせです。',
 zh:(h,f)=>'打出'+h+'匹配'+f+'。这是目前唯一能收牌的组合。'
};
function onlyCaptureText(handId,floorId,locale='en',handLabel=handId,floorLabel=floorId){
 if(!handId||!floorId)return null;
 return (onlyCaptureCopy[locale]||onlyCaptureCopy.en)(handLabel,floorLabel);
}
// Bomb blank turns flip a deck card without spending a real hand card.
// Never invent available turns or infer hidden cards: callers supply only
// visible hand/floor IDs and the number of enabled blank-turn buttons.
function recommendBombBlank({hand=[],floor=[],availableBlankTurns=0}={}){
 if(!Number.isInteger(availableBlankTurns)||availableBlankTurns<1)return false;
 const real=unique(hand),table=unique(floor);
 return real.every(id=>{
  const month=monthOf(id);
  return Number.isInteger(month)&&month>=1&&month<=12 &&
   !table.some(f=>monthOf(f)===month);
 });
}
const BOMB_BLANK_COPY=Object.freeze({
 en:'Use a blank Bomb turn to flip the deck. No hand card can capture now, so keep your real cards.',
 ko:'폭탄으로 얻은 빈 턴을 사용해 덱에서 패를 뒤집으세요. 지금 먹을 수 있는 손패가 없으므로 실제 손패를 보존하세요.',
 es:'Usa un turno vacío de Bomba para voltear el mazo. No puedes capturar ahora; conserva tus cartas reales.',
 fr:'Utilisez un tour vide de Bombe pour retourner le paquet. Aucune prise possible; gardez vos vraies cartes.',
 de:'Nutze einen leeren Bomben-Zug, um eine Karte vom Stapel aufzudecken. Du kannst jetzt nichts fangen; behalte deine Handkarten.',
 ja:'爆弾で得た空白ターンを使って山札をめくりましょう。今は取れる手札がないので、手札を残してください。',
 zh:'先使用炸弹获得的空白回合翻开牌堆。当前手牌无法收牌，应保留真正的手牌。'
});
function bombBlankText(locale='en'){return BOMB_BLANK_COPY[locale]||BOMB_BLANK_COPY.en;}
// When a Bomb used the final regular cards, the only legal hand action can
// be one of its remaining blank turns. Do not say to preserve nonexistent cards.
const BOMB_ONLY_COPY=Object.freeze({
 en:'You have no hand cards left. Play a blank Bomb card to flip a card from the deck.',
 ko:'손에 일반 패가 남아 있지 않습니다. 폭탄으로 얻은 빈 카드를 내고 덱에서 패를 뒤집으세요.',
 es:'No te quedan cartas en la mano. Juega una carta vacía de Bomba para voltear una carta del mazo.',
 fr:'Vous n’avez plus de cartes en main. Jouez une carte Bombe vide pour retourner une carte du paquet.',
 de:'Du hast keine Handkarten mehr. Spiele eine leere Bombenkarte, um eine Karte vom Stapel aufzudecken.',
 ja:'手札がもうありません。爆弾で得た空白カードを使って山札から1枚めくってください。',
 zh:'你已经没有普通手牌。使用一张炸弹空白牌，从牌堆翻开一张牌。'
});
function bombOnlyText(locale='en'){return BOMB_ONLY_COPY[locale]||BOMB_ONLY_COPY.en;}
// Evaluate the score the OPPONENT could get by capturing our discard with
// one hidden same-month card. This is a conditional public-information risk,
// never a claim about what is in the opponent's concealed hand.
function discardDanger(cardId,visible={},deck=[],scorePlayer=null){
 const candidate=deck.find(c=>c.id===cardId);
 const empty={cardId,maximumGain:0,reachable:false,critical:false,bonus:null,evidence:null};
 if(!candidate||typeof scorePlayer!=='function')return empty;
 const publicIds=new Set([...(visible.hand||[]),...(visible.floor||[]),
  ...(visible.humanCaptured||[]),...(visible.computerCaptured||[])]);
 const possible=deck.filter(c=>c.month===candidate.month&&!publicIds.has(c.id));
 const caught=cardsFor(visible.computerCaptured||[],deck);
 if(!possible.length)return empty;
 // The opponent's Gukjin conversion is unknown. Compare BOTH valid modes
 // against its best current mode, rather than inventing new score points.
 const scored=cards=>['animal','pi'].map(gukjinMode=>{
  const raw=scorePlayer({captured:cards,gukjinMode});
  if(!raw||!['total','piCount','animals','ribbons','bright',
   'piPts','animalPts','ribbonPts','brightPts'].every(k=>Number.isFinite(raw[k])))
   return null;
  return {...raw,gukjinMode};
 }).filter(Boolean).sort((a,b)=>b.total-a.total)[0]||null;
 const before=scored(caught);
 if(!before)return empty;
 const categories=[
  ['singles','piPts','piCount'],['pictures','animalPts','animals'],
  ['stripes','ribbonPts','ribbons'],['brights','brightPts','bright']
 ];
 let maximumGain=0,evidence=null;
 for(const matching of possible){
  const after=scored([...caught,candidate,matching]);
  if(!after)continue;
  const gain=Math.max(0,after.total-before.total);
  if(gain<=maximumGain)continue;
  maximumGain=gain;
  const [category,pointKey,countKey]=categories.find(([,pts])=>
   after[pts]>before[pts])||['other','total','total'];
  const setComplete=(cards,set,months)=>months.every(month=>cards.some(c=>c.month===month&&c.ribbonSet===set));
  const combined=[...caught,candidate,matching];
  const breakdown=[];
  for(const [name,pts,count] of categories){
   let delta=after[pts]-before[pts];
   if(name==='pictures'&&!before.godori&&after.godori){
    breakdown.push({category:'godori',points:5});delta-=5;
   }
   if(name==='stripes')for(const [set,months] of Object.entries(STRIPE_MONTHS)){
    if(!setComplete(caught,set,months)&&setComplete(combined,set,months)){
     breakdown.push({category:set,points:3});delta-=3;
    }
   }
   if(delta)breakdown.push({category:name,points:delta,afterCount:after[count],beforeCount:before[count]});
  }
  evidence={matchingId:matching.id,category,afterCount:after[countKey],
   beforeCount:before[countKey],pointsGained:gain,breakdown,
   opponentScoringMode:after.gukjinMode};
 }
 // A warning requires a reproducible scoring path: one concrete possible
 // matching card and a positive difference with the real game's scorer.
 if(!evidence||maximumGain<=0)return {...empty,reachable:true};
 const has=category=>evidence.breakdown.some(x=>x.category===category&&x.points>0);
 const blue=has('blue'),red=has('red'),grass=has('grass'),birds=has('godori');
 const bright=has('brights')&&evidence.breakdown.some(x=>x.category==='brights'&&x.afterCount>=3);
 return {cardId,maximumGain,reachable:true,
  critical:blue||red||grass||birds||bright||maximumGain>=3,
  bonus:blue?'blue':red?'red':grass?'grass':birds?'godori':bright?'bright':null,
  evidence};
}
// A low-value Single may be the only remaining hand card that can capture
// a future Bright, Bird Picture or opening-goal Stripe. Account for that
// opportunity only among equally safe discards; never assume future draws.
function futureCaptureOpportunity(cardId,visible,deck){
 const month=monthOf(cardId);
 if(unique(visible.hand).filter(id=>monthOf(id)===month).length!==1)return null;
 const known=new Set([...(visible.hand||[]),...(visible.floor||[]),...(visible.humanCaptured||[]),...(visible.computerCaptured||[])]);
 const opponent=new Set(visible.computerCaptured||[]);
 const goals=new Set(visible.goals||[]);
 const goalSet={'red-stripes':'red','blue-stripes':'blue','plain-stripes':'grass'};
 const sets=[...goals].map(g=>goalSet[g]).filter(Boolean);
 const birdsViable=!deck.some(c=>c.flags?.includes('godori')&&opponent.has(c.id));
 const priority=c=>c.type==='bright'?100:c.flags?.includes('godori')&&birdsViable?90:
  c.type==='ribbon'&&sets.includes(c.ribbonSet)&&stripePotential(c.ribbonSet,visible,deck).possible?80:0;
 const matches=deck.filter(c=>c.month===month&&!known.has(c.id)&&priority(c)>0)
  .sort((a,b)=>priority(b)-priority(a)||a.id.localeCompare(b.id));
 return matches.length?{targetId:matches[0].id,value:priority(matches[0])}:null;
}
function safestDiscard(visible={},deck=[],scorePlayer=null,preferredCardId=null){
 const hand=unique(visible.hand);
 if(!hand.length||!Array.isArray(deck)||typeof scorePlayer!=='function')return null;
 if(hand.some(id=>unique(visible.floor).some(f=>monthOf(id)===monthOf(f))))return null;
 const scored=hand.map(cardId=>{
  const danger=discardDanger(cardId,visible,deck,scorePlayer);
  const card=deck.find(c=>c.id===cardId);
  const value=card?.type==='bright'?100:card?.flags?.includes('godori')?75:
   card?.type==='ribbon'?45:card?.flags?.includes('doublePi')?60:
   card?.type==='pi'?10:30;
  return {...danger,preserveValue:value,future:futureCaptureOpportunity(cardId,visible,deck),secured:securedDiscard({...visible,cardId})};
 });
 scored.sort((a,b)=>a.maximumGain-b.maximumGain||
  Number(a.critical)-Number(b.critical)||
  Number(b.secured)-Number(a.secured)||Number(a.reachable)-Number(b.reachable)||
  (a.future?.value||0)-(b.future?.value||0)||a.preserveValue-b.preserveValue||Number(b.cardId===preferredCardId)-Number(a.cardId===preferredCardId)||
  a.cardId.localeCompare(b.cardId));
 return {choice:scored[0],alternatives:scored.slice(1)};
}
const DANGER_COPY={
 en:{blue:'three Blue Stripes for 3 points',red:'three Red Stripes for 3 points',
  grass:'three Plain Stripes for 3 points',godori:'5-BIRDIES for 5 points',
  bright:'three Brights',other:n=>n+(n===1?' point':' points'),
  explanation:(recommended,rejected,bonus)=>'Discard '+recommended+' instead. '+rejected+
   ' could let the computer complete '+bonus+'.'},
 ko:{blue:'청단 세 장으로 3점',red:'홍단 세 장으로 3점',grass:'초단 세 장으로 3점',
  godori:'고도리 5점',bright:'광 세 장',other:n=>n+'점',explanation:(a,b,c)=>b+'을 버리면 상대가 '+c+'을 얻을 수 있습니다. 대신 '+a+'을 버리세요.'},
 es:{blue:'tres cintas azules y 3 puntos',red:'tres cintas rojas y 3 puntos',grass:'tres cintas lisas y 3 puntos',
  godori:'5-BIRDIES y 5 puntos',bright:'tres brillantes',other:n=>n+' puntos',
  explanation:(a,b,c)=>'Descarta '+a+' en su lugar. '+b+' podría dar al rival '+c+'.'},
 fr:{blue:'trois rubans bleus pour 3 points',red:'trois rubans rouges pour 3 points',
  grass:'trois rubans simples pour 3 points',godori:'5 oiseaux pour 5 points',
  bright:'trois brillantes',other:n=>n+' points',
  explanation:(a,b,c)=>'Défaussez plutôt '+a+'. '+b+' pourrait offrir à l’adversaire '+c+'.'},
 de:{blue:'drei blaue Bänder für 3 Punkte',red:'drei rote Bänder für 3 Punkte',
  grass:'drei einfache Bänder für 3 Punkte',godori:'5 Vögel für 5 Punkte',
  bright:'drei Lichtkarten',other:n=>n+' Punkte',
  explanation:(a,b,c)=>'Wirf stattdessen '+a+' ab. '+b+' könnte dem Gegner '+c+' bringen.'},
 ja:{blue:'青短3枚の3点',red:'赤短3枚の3点',grass:'草短3枚の3点',
  godori:'五鳥の5点',bright:'光札3枚',other:n=>n+'点',
  explanation:(a,b,c)=>b+'を捨てると相手に'+c+'を与える恐れがあります。代わりに'+a+'を捨てましょう。'},
 zh:{blue:'三张蓝带的3分',red:'三张红带的3分',grass:'三张普通带的3分',
  godori:'五鸟的5分',bright:'三张光牌',other:n=>n+'分',
  explanation:(a,b,c)=>'建议改弃'+a+'。弃'+b+'可能让对手获得'+c+'。'}
};
// Never tell an expert that the opponent will gain "1 immediate points".
 // Explain the conditional card and real threshold, or omit the warning.
const RISK_LABELS={
 en:{singles:'effective Singles',pictures:'Pictures',stripes:'Stripes',brights:'Brights',
  format:(a,b,m,reason)=>'Discard '+a+' instead. If the computer has '+m+
   ', capturing '+b+' would reach '+reason+'.'},
 ko:{singles:'피',pictures:'열끗',stripes:'띠',brights:'광',
  format:(a,b,m,r)=>a+'을 버리세요. 상대가 '+m+'을 가지고 있다면 '+b+'을 먹어 '+r+'에 도달할 수 있습니다.'},
 es:{singles:'cartas simples efectivas',pictures:'imágenes',stripes:'cintas',brights:'brillantes',
  format:(a,b,m,r)=>'Descarta '+a+'. Si el rival tiene '+m+', capturar '+b+' alcanzaría '+r+'.'},
 fr:{singles:'cartes simples effectives',pictures:'images',stripes:'rubans',brights:'lumières',
  format:(a,b,m,r)=>'Défaussez '+a+'. Si le rival détient '+m+', capturer '+b+' atteindrait '+r+'.'},
 de:{singles:'wirksame Einzelkarten',pictures:'Bildkarten',stripes:'Bänder',brights:'Lichtkarten',
  format:(a,b,m,r)=>'Wirf '+a+' ab. Falls der Gegner '+m+' hält, könnte das Fangen von '+b+' '+r+' erreichen.'},
 ja:{singles:'カス札',pictures:'タネ札',stripes:'短冊',brights:'光札',
  format:(a,b,m,r)=>a+'を捨てましょう。相手が'+m+'を持っていれば、'+b+'を取って'+r+'に到達できます。'},
 zh:{singles:'散牌',pictures:'图牌',stripes:'短册',brights:'光牌',
  format:(a,b,m,r)=>'改弃'+a+'。如果对手持有'+m+'，收取'+b+'后可能达到'+r+'。'}
};
function riskyDiscardCopy(chosenName,rejectedName,risk={},locale='en',matchingName=''){
 const e=risk?.evidence;
 if(!e||!Number.isFinite(risk.maximumGain)||risk.maximumGain<=0||
  !Number.isFinite(e.afterCount)||!e.category)return null;
 const t=DANGER_COPY[locale]||DANGER_COPY.en;
 const local=RISK_LABELS[locale]||RISK_LABELS.en;
 const points=risk.maximumGain===1?'1 point':risk.maximumGain+' points';
 const contributions=Array.isArray(e.breakdown)?e.breakdown:[];
 const formatPoints=n=>n===1?'1 point':n+' points';
 const multi=contributions.length>1&&contributions.reduce((sum,x)=>sum+x.points,0)===risk.maximumGain;
 const reason=multi?contributions.map(part=>{
  if(t[part.category])return t[part.category];
  if(locale==='en')return (part.points<0?'lose ':'')+formatPoints(Math.abs(part.points))+
   ' from '+(local[part.category]||part.category)+(part.afterCount===undefined?'':' ('+part.afterCount+' '+(local[part.category]||part.category)+')');
  return (local[part.category]||part.category)+' ('+(part.points>0?'+':'')+part.points+')';
 }).join(' + ')+(locale==='en'?' (total gain: '+points+')':' = +'+risk.maximumGain):
  (t[risk.bonus]||
   (e.category==='other'?null:e.afterCount+' '+(local[e.category]||e.category)+
    (locale==='en'?' for '+points:' ('+points+')')));
 if(!reason)return null;
 const source=matchingName||(locale==='en'?'a matching card':rejectedName);
 return local.format(chosenName,rejectedName,source,reason);
}
// A second legal capture deserves a comparison, not a generic label.
function captureComparison({hand=[],floor=[],humanCaptured=[],computerCaptured=[]},
 handId,floorId,deck=[],scorePlayer=null){
 if(!handId||!floorId||typeof scorePlayer!=='function')return null;
 const actions=[];
 for(const h of unique(hand))for(const f of unique(floor))
  if(monthOf(h)===monthOf(f))actions.push({h,f});
 const others=actions.filter(a=>a.h!==handId||a.f!==floorId);
 if(!others.length)return null;
 const rec=actions.find(a=>a.h===handId&&a.f===floorId);
 if(!rec)return null;
 const byId=new Map(deck.map(c=>[c.id,c]));
 const captured=cardsFor(humanCaptured,deck);
 const score=cards=>Math.max(...['animal','pi'].map(gukjinMode=>
  scorePlayer({captured:cards,gukjinMode})?.total||0));
 const before=score(captured);
 const deferred=globalThis.GoStopDevTrainingSafeTwoTable?.eligible?.({
  handIds:hand,floorIds:floor,ownCapturedIds:humanCaptured,
  opponentCapturedIds:computerCaptured,deck,scorePlayer
 })||[];
 const details=a=>{
  const pair=[byId.get(a.h),byId.get(a.f)].filter(Boolean);
  const bonus=score([...captured,...pair])-before;
  const pi=pair.reduce((n,c)=>n+(c.type==='pi'?(c.flags?.includes('doublePi')?2:1):0),0);
  const visible=new Set([...hand,...floor,...humanCaptured,...computerCaptured]
   .filter(id=>monthOf(id)===monthOf(a.h)));
  // Locked-in means that all four actual cards in this month are already
  // visible (in hand, on the table, or captured by either side).
  // No unknown matching card can remain in the opponent's hand.
  const family=deck.filter(c=>c.month===monthOf(a.h));
  const secured=family.length===4&&family.every(c=>visible.has(c.id));
  const safeToWait=deferred.some(x=>x.handId===a.h&&x.floorIds.includes(a.f));
  // A bird capture is strategically distinguishable only when no opponent
  // has already captured one of the three required Godori bird cards.
  const birdieOpportunity=!!byId.get(a.f)?.flags?.includes('godori')&&
   !computerCaptured.some(id=>byId.get(id)?.flags?.includes('godori'));
  return {...a,bonus,pi,secured,safeToWait,birdieOpportunity,month:monthOf(a.h),
   targetType:byId.get(a.f)?.type||null};
 };
 const selected=details(rec);
 const alternatives=others.map(details)
  .sort((a,b)=>b.bonus-a.bonus||b.pi-a.pi||a.h.localeCompare(b.h));
 // A fully secured alternative is more relevant to the user's timing choice
 // than a generic comparison of immediate points.
 const alternative=(!selected.secured&&alternatives.find(a=>a.secured))||
  (!selected.safeToWait&&alternatives.find(a=>a.safeToWait))||alternatives[0];
 return {selected,alternative,matchingHandCount:new Set(actions.map(a=>a.h)).size,
  preferNow:selected.bonus>alternative.bonus||
  (selected.bonus===alternative.bonus&&selected.pi>alternative.pi)};
}
const CAPTURE_FAMILIES=['Pine','Plum','Cherry','Vine','Iris','Rose','Bush','Hill','Daisy','Star','Berry','Willow'];
const lockedName=r=>CAPTURE_FAMILIES[r.alternative.month-1]||'the other family';
const COMPARE_COPY={
 en:(first,other,r)=>{
  if(r.alternative.safeToWait&&!r.selected.safeToWait)
   return globalThis.GoStopDevTrainingSafeTwoTable?.explain?.(r.alternative.month,'en')||'';
  if(r.alternative.secured&&!r.selected.secured){
   const family=lockedName(r);
   return family+' is locked in and secured for your next turn.';
  }
  if(r.selected.secured&&r.alternative.secured){
   if(r.preferNow)return 'Both '+first+' and '+other+' are secured. Take '+first+
    ' first to build '+(r.selected.pi>r.alternative.pi?'Singles':'points')+
    ' sooner; '+other+' remains available.';
   return 'Both '+first+' and '+other+' are locked in and secured.';
  }
  if(r.selected.birdieOpportunity&&!r.alternative.birdieOpportunity)
   return 'Capture the Bird Picture to preserve a possible 5-BIRDIES set; '+other+' can wait.';
  // The native recommendation already includes any real scoring milestone.
  // Generic "no scoring advantage" and "more points" phrases add nothing.
  return '';
 },
 ko:(a,b,r)=>{
  if(r.alternative.safeToWait&&!r.selected.safeToWait)
   return globalThis.GoStopDevTrainingSafeTwoTable?.explain?.(r.alternative.month,'ko')||'';
  if(r.alternative.secured&&!r.selected.secured)
   return lockedName(r)+' 패는 내 몫으로 확보되어 상대가 바닥에서 먼저 먹을 수 없습니다. '+(CAPTURE_FAMILIES[r.selected.month-1]||'다른')+' 패를 먼저 먹으세요.';
  if(r.selected.secured&&r.alternative.secured)return '두 패 모두 확보되어 있습니다.';
  if(r.selected.birdieOpportunity&&!r.alternative.birdieOpportunity)return '고도리 5점을 노릴 수 있는 새 그림패를 먼저 먹으세요. '+b+'는 나중에 먹을 수 있습니다.';
  return '';
 },
 es:(a,b,r)=>{
  if(r.alternative.safeToWait&&!r.selected.safeToWait)
   return globalThis.GoStopDevTrainingSafeTwoTable?.explain?.(r.alternative.month,'es')||'';
  if(r.alternative.secured&&!r.selected.secured)
   return lockedName(r)+' está reservada para ti; el rival no puede tomar esa carta de la mesa. Captura primero '+(CAPTURE_FAMILIES[r.selected.month-1]||'la otra carta')+'.';
  if(r.selected.secured&&r.alternative.secured)return 'Ambas capturas están aseguradas.';
  if(r.selected.birdieOpportunity&&!r.alternative.birdieOpportunity)return 'Captura primero el pájaro para conservar la opción de 5-BIRDIES; '+b+' puede esperar.';
  return '';
 },
 fr:(a,b,r)=>{
  if(r.alternative.safeToWait&&!r.selected.safeToWait)
   return globalThis.GoStopDevTrainingSafeTwoTable?.explain?.(r.alternative.month,'fr')||'';
  if(r.alternative.secured&&!r.selected.secured)
   return lockedName(r)+' vous est réservée; l’adversaire ne peut pas prendre cette carte sur la table. Prenez d’abord '+(CAPTURE_FAMILIES[r.selected.month-1]||'l’autre carte')+'.';
  if(r.selected.secured&&r.alternative.secured)return 'Les deux prises sont assurées.';
  if(r.selected.birdieOpportunity&&!r.alternative.birdieOpportunity)return 'Prenez l’oiseau pour conserver la possibilité des 5-BIRDIES ; '+b+' peut attendre.';
  return '';
 },
 de:(a,b,r)=>{
  if(r.alternative.safeToWait&&!r.selected.safeToWait)
   return globalThis.GoStopDevTrainingSafeTwoTable?.explain?.(r.alternative.month,'de')||'';
  if(r.alternative.secured&&!r.selected.secured)
   return lockedName(r)+' ist für dich gesichert; der Gegner kann die '+lockedName(r)+'-Karte auf dem Tisch nicht nehmen. Nimm zuerst '+(CAPTURE_FAMILIES[r.selected.month-1]||'die andere Karte')+'.';
  if(r.selected.secured&&r.alternative.secured)return 'Beide Fänge sind gesichert.';
  if(r.selected.birdieOpportunity&&!r.alternative.birdieOpportunity)return 'Sichere zuerst den Vogel, um die Möglichkeit auf 5-BIRDIES zu behalten; '+b+' kann warten.';
  return '';
 },
 ja:(a,b,r)=>{
  if(r.alternative.safeToWait&&!r.selected.safeToWait)
   return globalThis.GoStopDevTrainingSafeTwoTable?.explain?.(r.alternative.month,'ja')||'';
  if(r.alternative.secured&&!r.selected.secured)
   return lockedName(r)+'は自分の取り札として確保されています。相手は場の'+lockedName(r)+'を先に取れません。先に'+(CAPTURE_FAMILIES[r.selected.month-1]||'もう一方')+'を取りましょう。';
  if(r.selected.secured&&r.alternative.secured)return 'どちらの組も確保されています。';
  if(r.selected.birdieOpportunity&&!r.alternative.birdieOpportunity)return '五鳥（5-BIRDIES）の可能性を残すため鳥の札を先に取りましょう。'+b+'は後回しにできます。';
  return '';
 },
 zh:(a,b,r)=>{
  if(r.alternative.safeToWait&&!r.selected.safeToWait)
   return globalThis.GoStopDevTrainingSafeTwoTable?.explain?.(r.alternative.month,'zh')||'';
  if(r.alternative.secured&&!r.selected.secured)
   return lockedName(r)+'已经为你锁定，对手无法抢先拿走桌上的'+lockedName(r)+'牌。先收'+(CAPTURE_FAMILIES[r.selected.month-1]||'另一张')+'牌。';
  if(r.selected.secured&&r.alternative.secured)return '两组牌都已锁定。';
  if(r.selected.birdieOpportunity&&!r.alternative.birdieOpportunity)return '先收鸟牌，保留凑成 5-BIRDIES 的机会；'+b+'可以稍后再收。';
  return '';
 }
};
const oneHandChoiceCopy={
 en:r=>r.selected.targetType==='pi'&&r.alternative.targetType==='ribbon'?
  'This is your only matching hand card; take the Single rather than the Stripe.':
  'This is your only matching hand card; choose the highlighted table card.',
 ko:r=>r.selected.targetType==='pi'&&r.alternative.targetType==='ribbon'?
  '지금 먹을 수 있는 유일한 손패입니다. 띠보다 피를 먼저 먹으세요.':
  '지금 먹을 수 있는 유일한 손패입니다. 표시된 바닥패를 선택하세요.',
 es:r=>r.selected.targetType==='pi'&&r.alternative.targetType==='ribbon'?
  'Es tu única carta en mano que puede capturar; toma el Simple antes que la Cinta.':
  'Es tu única carta en mano que puede capturar; elige la carta marcada.',
 fr:r=>r.selected.targetType==='pi'&&r.alternative.targetType==='ribbon'?
  'Seule cette carte en main peut capturer ; prenez le Simple plutôt que le Ruban.':
  'Seule cette carte en main peut capturer ; choisissez la carte indiquée.',
 de:r=>r.selected.targetType==='pi'&&r.alternative.targetType==='ribbon'?
  'Nur diese Handkarte kann fangen; nimm die Einzelkarte statt des Bandes.':
  'Nur diese Handkarte kann fangen; wähle die markierte Tischkarte.',
 ja:r=>r.selected.targetType==='pi'&&r.alternative.targetType==='ribbon'?
  '取れる手札はこの一枚だけです。短冊よりカス札を取ります。':
  '取れる手札はこの一枚だけです。強調された場札を選びます。',
 zh:r=>r.selected.targetType==='pi'&&r.alternative.targetType==='ribbon'?
  '只有这张手牌能收牌；先取普通牌，而不是彩带牌。':
  '只有这张手牌能收牌；选择高亮的桌牌。'
};
// Two physically distinct, identical-value table cards can be offered together.
function equivalentFloorTargets(handId,floorId,visible={},deck=[]){
 const hand=unique(visible.hand),floor=unique(visible.floor);
 if(!hand.includes(handId)||!floor.includes(floorId)||monthOf(handId)!==monthOf(floorId))return [];
 const family=deck.filter(c=>c.month===monthOf(handId)),byId=new Map(family.map(c=>[c.id,c]));
 const targets=floor.filter(id=>byId.has(id)),held=hand.filter(id=>byId.has(id));
 // Only the fully accounted two-hand/two-floor case is equivalent and secured.
 if(family.length!==4||targets.length!==2||held.length!==2||new Set([...targets,...held]).size!==4)return [];
 const signature=c=>JSON.stringify([c?.type,c?.ribbonSet||null,[...(c?.flags||[])].sort()]);
 return signature(byId.get(targets[0]))===signature(byId.get(targets[1]))?targets:[];
}
const EQUAL_TARGET_COPY={
 en:(h,f)=>'Play '+h+' onto either '+f+'. Both table cards are locked in and secured for you.',
 ko:(h,f)=>h+'을 두 '+f+' 중 하나에 내세요. 두 바닥패 모두 내 몫으로 확보되어 있습니다.',
 es:(h,f)=>'Juega '+h+' sobre cualquiera de las dos cartas '+f+'. Ambas están aseguradas.',
 fr:(h,f)=>'Jouez '+h+' sur l’une des deux cartes '+f+'. Les deux vous sont réservées.',
 de:(h,f)=>'Spiele '+h+' auf eine der beiden '+f+'-Karten. Beide sind gesichert.',
 ja:(h,f)=>h+'を'+f+'のどちらかに出しましょう。両方とも確保されています。',
 zh:(h,f)=>'用'+h+'配对任意一张'+f+'。两张桌牌都已为你锁定。'
};
function equivalentFloorCopy(h,f,locale='en'){return (EQUAL_TARGET_COPY[locale]||EQUAL_TARGET_COPY.en)(h,f);}
function captureComparisonCopy(firstName,otherName,result,locale='en'){
 if(!result)return null;
 if(result.matchingHandCount===1&&result.selected.h===result.alternative.h&&
    result.selected.f!==result.alternative.f)
  return (oneHandChoiceCopy[locale]||oneHandChoiceCopy.en)(result);
 return (COMPARE_COPY[locale]||COMPARE_COPY.en)(firstName,otherName,result);
}
// Explain a PROVEN immediate one-point Stripe threshold, not a generic
// capture advantage. This is advice text only; engine scoring remains frozen.
const STRIPE_POINT_COPY=Object.freeze({
 en:(h,f,b,a)=>'Play '+h+' onto '+f+'. This increases your Stripes from '+b+' to '+a+' and earns 1 point.',
 ko:(h,f,b,a)=>h+'을 '+f+'에 내세요. 띠가 '+b+'장에서 '+a+'장으로 늘어나 1점을 얻습니다.',
 es:(h,f,b,a)=>'Juega '+h+' sobre '+f+'. Pasas de '+b+' a '+a+' cintas y ganas 1 punto.',
 fr:(h,f,b,a)=>'Jouez '+h+' sur '+f+'. Vous passez de '+b+' à '+a+' rubans et gagnez 1 point.',
 de:(h,f,b,a)=>'Spiele '+h+' auf '+f+'. Du kommst von '+b+' auf '+a+' Bänder und erhältst 1 Punkt.',
 ja:(h,f,b,a)=>h+'を'+f+'に出しましょう。短冊が'+b+'枚から'+a+'枚になり、1点獲得します。',
 zh:(h,f,b,a)=>'将'+h+'打到'+f+'上。短册从'+b+'张增加到'+a+'张，获得1分。'
});
function immediateStripePointReason(handId,floorId,visible={},deck=[],scorePlayer=null,
 locale='en',handLabel='',floorLabel=''){
 if(!Array.isArray(deck)||typeof scorePlayer!=='function'||
   !visible.hand?.includes(handId)||!visible.floor?.includes(floorId))return null;
 const byId=new Map(deck.map(card=>[card.id,card]));
 const hand=byId.get(handId),target=byId.get(floorId);
 if(!hand||!target||hand.month!==target.month||hand.type!=='ribbon')return null;
 // Three table cards form a stack, whose full capture is a different rule.
 if(visible.floor.filter(id=>monthOf(id)===hand.month).length>=3)return null;
 const captured=cardsFor(visible.humanCaptured||[],deck);
 let oldStripeCount=null,newStripeCount=null;
 for(const gukjinMode of ['animal','pi']){
  let before,after;
  try{
   before=scorePlayer({captured,gukjinMode});
   after=scorePlayer({captured:[...captured,hand,target],gukjinMode});
  }catch{return null;}
  if(!Number.isFinite(before?.total)||!Number.isFinite(after?.total)||
    !Number.isInteger(before.ribbons)||before.ribbons<4||
    after.ribbons!==before.ribbons+1||
    after.ribbonPts-before.ribbonPts!==1||after.total-before.total!==1)return null;
  if(oldStripeCount!==null&&(oldStripeCount!==before.ribbons||
     newStripeCount!==after.ribbons))return null;
  oldStripeCount=before.ribbons;newStripeCount=after.ribbons;
 }
 return (STRIPE_POINT_COPY[locale]||STRIPE_POINT_COPY.en)(
  handLabel||handId,floorLabel||floorId,oldStripeCount,newStripeCount);
}
const CAPTURE_GAIN_COPY={
 en:(n,how)=>'This pair adds '+n+(n===1?' point':' points')+' from '+how+'.',
 ko:(n,how)=>'이 패로 '+how+'에서 '+n+'점을 얻습니다.',
 es:(n,how)=>'Esta pareja suma '+n+' puntos por '+how+'.',
 fr:(n,how)=>'Cette paire rapporte '+n+' point(s) avec '+how+'.',
 de:(n,how)=>'Dieses Paar bringt '+n+' Punkt(e) durch '+how+'.',
 ja:(n,how)=>'この組で'+how+'から'+n+'点入ります。',
 zh:(n,how)=>'这组牌通过'+how+'增加'+n+'分。'
};
function verifiedCaptureGain(handId,floorId,visible,deck,scorePlayer,locale){
 if(typeof scorePlayer!=='function')return '';
 const hand=deck.find(c=>c.id===handId),floor=deck.find(c=>c.id===floorId);
 if(!hand||!floor||hand.month!==floor.month||!visible.hand.includes(handId)||
  !visible.floor.includes(floorId))return '';
 const stack=cardsFor(visible.floor,deck).filter(c=>c.month===hand.month);
 const captured=cardsFor(visible.humanCaptured,deck);
 const added=[hand,...(stack.length===3?stack:[floor])];
 const best=cards=>['animal','pi'].map(gukjinMode=>scorePlayer({captured:cards,gukjinMode}))
  .sort((a,b)=>b.total-a.total)[0];
 const before=best(captured),after=best([...captured,...added]);
 const gain=after?.total-before?.total;
 if(!(gain>0))return '';
 const lang=RISK_LABELS[locale]?locale:'en';
 const labels=RISK_LABELS[lang];
 const categories=[];
 if(after.brightPts>before.brightPts)categories.push(labels.brights);
 if(after.godori&&!before.godori)categories.push(({en:'5-BIRDIES',ko:'고도리',es:'5 pájaros',fr:'5 oiseaux',de:'5 Vögel',ja:'五鳥',zh:'五鸟'})[lang]);
 if(after.animalPts-before.animalPts>(after.godori&&!before.godori?5:0))
  categories.push(labels.pictures);
 if(after.ribbonPts>before.ribbonPts)categories.push(labels.stripes);
 if(after.piPts>before.piPts)categories.push(locale==='en'?'Singles':labels.singles);
 const copy=CAPTURE_GAIN_COPY[lang];
 return categories.length?copy(gain,categories.join(lang==='en'?' + ':' / ')):'';
}
function discardText(cardId,visible,deck,locale='en',name=''){
 const fn=T[locale]||T.en;
 const card=deck?.find(c=>c.id===cardId);
 if(!card)return null;
 const label=name||card.id;
 const sameHand=unique(visible.hand).filter(id=>monthOf(id)===card.month);
 const matches=unique(visible.floor).some(id=>monthOf(id)===card.month);
 if(matches)return null;
 if(securedDiscard({...visible,cardId}))return fn.safe(label);
 if(sameHand.length>=2)return fn.paired(label);
 return fn.noMatch(label);
}

const DEV_FAMILY_NAMES=Object.freeze(['Pine','Plum','Cherry','Vine','Iris','Rose','Bush',
 'Hill','Daisy','Star','Berry','Willow']);
// Geometry alone is insufficient: a declared Shake still has three cards.
function trainingTripleMatchGroups(visible={},deck=[]){
 if(!Array.isArray(deck))return [];
 const hand=unique(visible.hand),floor=unique(visible.floor),groups=[];
 for(let month=1;month<=12;month++){
  const handIds=hand.filter(id=>monthOf(id)===month);
  const floorIds=floor.filter(id=>monthOf(id)===month);
  if(handIds.length!==3||floorIds.length!==1)continue;
  const family=deck.filter(c=>c.month===month);
  if(family.length!==4||!family.every(c=>handIds.includes(c.id)||floorIds.includes(c.id)))continue;
  groups.push(Object.freeze({month,handIds,floorId:floorIds[0]}));
 }
 return groups;
}
// The frozen game renders armed-bomb-card from armedBombMonths. Require
// positive native eligibility evidence for every card, not just card counts.
function trainingBombReadyGroups(visible={},deck=[]){
 const armed=new Set(unique(visible.armedHandIds));
 return trainingTripleMatchGroups(visible,deck).filter(group=>group.handIds.every(id=>armed.has(id)));
}
// Every card in a ready Bomb family is in our hand or on the table, so
// another player cannot take it. Do not spend that capture before a different
// matching family. A shaken (non-armed) triple is not a ready Bomb.
function trainingNonBombCaptureOptions(visible={},deck=[]){
 const groups=trainingBombReadyGroups(visible,deck);
 const locked=new Set(groups.flatMap(group=>group.handIds));
 return captureOptions(visible).filter(option=>!locked.has(option.handId));
}
const DEFER_BOMB_COPY=Object.freeze({
 en:(h,f)=>'Play '+h+' onto '+f+'. Save the locked Bomb until no other capture is available.',
 ko:(h,f)=>h+'을 '+f+'에 내세요. 다른 먹을 패가 없을 때까지 확보된 폭탄은 남겨두세요.',
 es:(h,f)=>'Juega '+h+' sobre '+f+'. Guarda la Bomba asegurada hasta que no haya otra captura.',
 fr:(h,f)=>'Jouez '+h+' sur '+f+'. Gardez la Bombe assurée tant qu’une autre prise est possible.',
 de:(h,f)=>'Spiele '+h+' auf '+f+'. Hebe die sichere Bombe auf, bis kein anderer Fangzug möglich ist.',
 ja:(h,f)=>h+'を'+f+'に出しましょう。他に取れる札がなくなるまで確保済みの爆弾を温存しましょう。',
 zh:(h,f)=>'用'+h+'配对'+f+'。等没有其他牌可收时，再使用已锁定的炸弹。'
});
function trainingDeferredBombReason(handLabel,floorLabel,locale='en',equivalent=false){
 const copy=(DEFER_BOMB_COPY[locale]||DEFER_BOMB_COPY.en)(handLabel,floorLabel);
 if(!equivalent)return copy;
 const first=/^[^.!?。]+[.!?。]\s*/;
 return equivalentFloorCopy(handLabel,floorLabel,locale).match(first)[0].trim()+' '+copy.replace(first,'');
}
const NON_BOMB_TRIPLE_COPY=Object.freeze({
 en:(h,f)=>'Play '+h+' onto '+f+'. A Bomb is not allowed for this family.',
 ko:(h,f)=>h+'을 '+f+'에 내세요. 이 월 패는 폭탄을 할 수 없습니다.',
 es:(h,f)=>'Juega '+h+' sobre '+f+'. Esta familia no puede hacer una Bomba.',
 fr:(h,f)=>'Jouez '+h+' sur '+f+'. Une Bombe est impossible pour cette famille.',
 de:(h,f)=>'Spiele '+h+' auf '+f+'. Für diese Familie ist keine Bombe möglich.',
 ja:(h,f)=>h+'を'+f+'に出しましょう。この月の札では爆弾はできません。',
 zh:(h,f)=>'用'+h+'配对'+f+'。这一花色不能使用炸弹。'
});
function trainingNormalTripleReason(handId,floorId,visible={},deck=[],locale='en',handLabel='',floorLabel=''){
 const group=trainingTripleMatchGroups(visible,deck).find(g=>g.handIds.includes(handId)&&g.floorId===floorId);
 if(!group||!Array.isArray(visible.armedHandIds)||trainingBombReadyGroups(visible,deck).some(g=>g.month===group.month))return null;
 return (NON_BOMB_TRIPLE_COPY[locale]||NON_BOMB_TRIPLE_COPY.en)(handLabel||handId,floorLabel||floorId);
}
const BOMB_GROUP_COPY=Object.freeze({
 en:f=>'BOMB! Play any of your three '+f+' cards to capture all four '+f+
  ' cards now. Take one computer Single if available and gain two blank turns.',
 ko:f=>'폭탄! 손에 있는 '+f+' 패 세 장 중 하나를 내고 같은 월 패 네 장을 모두 먹으세요. 상대의 피 한 장을 가져올 수 있고 빈 차례 두 번을 얻습니다.',
 es:f=>'¡BOMBA! Juega cualquiera de tus tres cartas '+f+' para capturar las cuatro. Roba un simple rival si lo tiene y obtén dos turnos en blanco.',
 fr:f=>'BOMBE ! Jouez l’une de vos trois cartes '+f+' pour prendre les quatre. Volez une carte simple si disponible et recevez deux tours blancs.',
 de:f=>'BOMBE! Spiele eine deiner drei '+f+'-Karten und nimm alle vier. Nimm falls verfügbar eine Einzelkarte und erhalte zwei leere Züge.',
 ja:f=>'爆弾！手札の'+f+'3枚のうちどれかを出して4枚すべてを獲得します。可能なら相手のカスを1枚奪い、空白の手番を2回得ます。',
 zh:f=>'炸弹！打出手中任一张'+f+'牌，一次收取该花色全部四张牌。可夺取对手一张散牌，并获得两次空白回合。'
});
function trainingBombReadyReason(month,locale='en'){
 const family=DEV_FAMILY_NAMES[month-1];
 return family?(BOMB_GROUP_COPY[locale]||BOMB_GROUP_COPY.en)(family):null;
}
// Explain why a two-in-hand/one-on-table family cannot safely be delayed:
// only the ONE unaccounted family card may be held by the opponent.
// If a capture scores immediately, retain the higher-priority score reason.
const FAMILY_TIMING_COPY=Object.freeze({
 en:(h,f,family)=>'Play '+h+' onto '+f+'. You hold two '+family+' cards, so take this capture now.',
 ko:(h,f,family)=>h+'을 '+f+'에 내세요. 손에 '+family+' 패가 두 장 있으니 지금 먹으세요.',
 es:(h,f,family)=>'Juega '+h+' sobre '+f+'. Tienes dos cartas '+family+', así que captura ahora.',
 fr:(h,f,family)=>'Jouez '+h+' sur '+f+'. Vous avez deux cartes '+family+', prenez celle-ci maintenant.',
 de:(h,f,family)=>'Spiele '+h+' auf '+f+'. Du hast zwei '+family+'-Karten, also fange jetzt.',
 ja:(h,f,family)=>h+'を'+f+'に出しましょう。'+family+'の札が手札に2枚あるので今取りましょう。',
 zh:(h,f,family)=>'用'+h+'配对'+f+'。你手中有两张'+family+'牌，现在收取。'
});
function familyPairTimingReason(handId,floorId,visible={},deck=[],scorePlayer=null,
 locale='en',handLabel=handId,floorLabel=floorId){
 const month=monthOf(handId);
 if(!Array.isArray(deck)||month<1||month>12||monthOf(floorId)!==month||
  !visible.hand?.includes(handId)||!visible.floor?.includes(floorId))return null;
 if(unique(visible.hand).filter(id=>monthOf(id)===month).length!==2||
    unique(visible.floor).filter(id=>monthOf(id)===month).length!==1)return null;
 const family=deck.filter(c=>c.month===month);
 const accounted=new Set([...(visible.hand||[]),...(visible.floor||[]),
  ...(visible.humanCaptured||[]),...(visible.computerCaptured||[])]);
 if(family.length!==4||family.filter(c=>!accounted.has(c.id)).length!==1)return null;
 if(typeof scorePlayer==='function'){
  const captured=cardsFor(visible.humanCaptured||[],deck);
  const played=family.find(c=>c.id===handId),target=family.find(c=>c.id===floorId);
  if(!played||!target)return null;
  try{
   for(const gukjinMode of ['animal','pi']){
    const before=scorePlayer({captured,gukjinMode})?.total;
    const after=scorePlayer({captured:[...captured,played,target],gukjinMode})?.total;
    if(!Number.isFinite(before)||!Number.isFinite(after)||after>before)return null;
   }
  }catch{return null;}
 }
 return (FAMILY_TIMING_COPY[locale]||FAMILY_TIMING_COPY.en)(
  handLabel,floorLabel,DEV_FAMILY_NAMES[month-1]);
}
// Use the same trusted score-based discard ranking for BOTH the recommended
// safe match and a stronger rejected threat. Do not guess unseen card owners.
const DISCARD_ACTION={
 en:n=>'Discard '+n+'.',ko:n=>n+'을 버리세요.',es:n=>'Descarta '+n+'.',
 fr:n=>'Défaussez '+n+'.',de:n=>'Wirf '+n+' ab.',ja:n=>n+'を捨てましょう。',zh:n=>'弃掉'+n+'。'
};
const DISCARD_CONSEQUENCE={
 en:(n,r)=>'Discarding '+n+' could give the computer '+r+'.',
 ko:(n,r)=>n+'을 버리면 상대가 '+r+'을 얻을 수 있습니다.',
 es:(n,r)=>'Descartar '+n+' podría dar al rival '+r+'.',
 fr:(n,r)=>'Défausser '+n+' pourrait donner '+r+' à l’adversaire.',
 de:(n,r)=>'Wirfst du '+n+' ab, könnte der Gegner '+r+' erhalten.',
 ja:(n,r)=>n+'を捨てると相手に'+r+'を与える可能性があります。',
 zh:(n,r)=>'弃掉'+n+'可能让对手获得'+r+'。'
};
const KEEP_CARD_COPY={
 en:n=>'Keep '+n+' in your hand.',
 ko:n=>n+'은 손에 남겨 두세요.',
 es:n=>'Conserva '+n+' en tu mano.',
 fr:n=>'Gardez '+n+' en main.',
 de:n=>'Behalte '+n+' auf der Hand.',
 ja:n=>n+'は手札に残しましょう。',
 zh:n=>'把'+n+'留在手中。'
};
function discardRiskSentence(name,risk,locale){
 const copy=DANGER_COPY[locale];
 const e=risk.evidence;
 const labels=RISK_LABELS[locale];
 const points=risk.maximumGain;
 const threshold=copy[risk.bonus]||
  (e.category==='other'?null:e.afterCount+' '+(labels[e.category]||e.category));
 const parts=e.breakdown||[];
 if(parts.length>1&&parts.reduce((sum,part)=>sum+part.points,0)===points){
  const reason=parts.map(part=>copy[part.category]||(locale==='en'?
   (part.points<0?'lose ':'')+copy.other(Math.abs(part.points))+' from '+(labels[part.category]||part.category):
   (labels[part.category]||part.category)+' ('+(part.points>0?'+':'')+part.points+')')).join(' + ')+
   (locale==='en'?' (total gain: '+copy.other(points)+')':' = +'+points);
  return DISCARD_CONSEQUENCE[locale](name,reason);
 }
 const reason=threshold&&locale==='en'&&!risk.bonus?
  copy.other(points)+' by reaching '+threshold:
  threshold&&risk.bonus&&e.breakdown.length===1?threshold:
  threshold?copy.other(points)+' ('+threshold+')':copy.other(points);
 return DISCARD_CONSEQUENCE[locale](name,reason);
}
// Explain the selected card's risk ONLY in the context of the comparison.
// Never tell a player to discard a card and then warn against that same card
// as if a safer choice existed. These statements concern a single matching
// capture, not a guarantee about the opponent's whole turn or hidden hand.
const DISCARD_RATIONALE=Object.freeze({
 en:{unavoidable:(points,only)=>only?'This is your only discard; if the computer can match it, it could gain '+points+'.':'Every available discard risks giving the computer points; this choice limits the possible gain from a matching capture to '+points+'.',safe:only=>only?'This is your only discard.':'This has the lowest immediate scoring risk of your available discards.',blocked:'The other cards in this family are accounted for, so the computer cannot match this discard.'},
 ko:{unavoidable:(p,o)=>o?'낼 수 있는 유일한 패입니다. 상대가 같은 월 패로 먹으면 '+p+'을 얻을 수 있습니다.':'어느 패를 내도 상대가 점수를 얻을 수 있습니다. 이 패를 먹혔을 때의 최대 점수 증가가 '+p+'으로 가장 낮습니다.',safe:o=>o?'낼 수 있는 유일한 패입니다.':'낼 수 있는 패 중 상대에게 즉시 점수를 줄 위험이 가장 낮습니다.',blocked:'같은 월의 나머지 패가 모두 확인되어 상대가 이 패를 먹을 수 없습니다.'},
 es:{unavoidable:(p,o)=>o?'Es tu único descarte; si el rival puede capturarlo, podría ganar '+p+'.':'Todos los descartes presentan riesgo; esta opción limita la posible ganancia de una captura a '+p+'.',safe:o=>o?'Es tu único descarte.':'Es el descarte con menor riesgo inmediato de puntuación.',blocked:'Las demás cartas de esta familia están localizadas; el rival no puede emparejar este descarte.'},
 fr:{unavoidable:(p,o)=>o?'C’est votre seule défausse ; si l’adversaire peut la prendre, il pourrait gagner '+p+'.':'Chaque défausse risque de donner des points ; ce choix limite le gain possible d’une prise à '+p+'.',safe:o=>o?'C’est votre seule défausse.':'Cette défausse présente le plus faible risque immédiat de points.',blocked:'Les autres cartes de cette famille sont connues ; l’adversaire ne peut pas apparier cette défausse.'},
 de:{unavoidable:(p,o)=>o?'Dies ist deine einzige Abwurfkarte; kann der Gegner sie fangen, könnte er '+p+' erhalten.':'Jeder Abwurf birgt ein Punkterisiko; diese Wahl begrenzt den möglichen Gewinn eines Fangs auf '+p+'.',safe:o=>o?'Dies ist deine einzige Abwurfkarte.':'Dieser Abwurf hat das geringste unmittelbare Punkterisiko.',blocked:'Alle anderen Karten dieser Familie sind bekannt; der Gegner kann diesen Abwurf nicht fangen.'},
 ja:{unavoidable:(p,o)=>o?'出せる唯一の札です。相手が同じ月の札で取れば'+p+'を得る可能性があります。':'どの札を捨てても相手に得点を与える可能性があります。この札なら同月の札で取られた場合の増加は最大'+p+'です。',safe:o=>o?'出せる唯一の札です。':'捨てられる札の中で相手の即時得点の危険が最も低い選択です。',blocked:'同月の残りの札はすべて確認済みなので、相手はこの札を取れません。'},
 zh:{unavoidable:(p,o)=>o?'这是唯一可弃的牌；若对手能配对收走，可能获得'+p+'。':'所有可弃牌都可能让对手得分；此选择将一次配对收牌的可能得分增量限制为'+p+'。',safe:o=>o?'这是唯一可弃的牌。':'这是可弃牌中即时得分风险最低的选择。',blocked:'同组其他牌均已确认，对手无法配对收走这张牌。'}
});
const FUTURE_DISCARD_COPY={
 en:(h,f)=>'Keep '+h+' to preserve the chance to capture '+f+' if it appears on the table.',
 ko:(h,f)=>f+'이 바닥에 나오면 먹을 수 있도록 '+h+'을 남겨 두세요.',
 es:(h,f)=>'Conserva '+h+' para poder capturar '+f+' si aparece en la mesa.',
 fr:(h,f)=>'Gardez '+h+' pour pouvoir prendre '+f+' si cette carte apparaît sur la table.',
 de:(h,f)=>'Behalte '+h+', um '+f+' fangen zu können, falls diese Karte auf den Tisch kommt.',
 ja:(h,f)=>f+'が場に出たときに取れるように'+h+'を手札に残しましょう。',
 zh:(h,f)=>'保留'+h+'，以便'+f+'出现在桌面时有机会收走。'
};
function safestDiscardExplanation(visible={},deck=[],scorePlayer=null,
 locale='en',label=id=>id,ranked=safestDiscard(visible,deck,scorePlayer)){
 if(!ranked?.choice)return null;
 const best=ranked.choice,name=label(best.cardId);
 const lang=T[locale]?locale:'en';
 const action=(DISCARD_ACTION[lang])(name);
 const secured=lockedDiscardReason(best.cardId,visible,deck,lang,name);
 const alternatives=ranked.alternatives
  .filter(r=>r.maximumGain>best.maximumGain&&r.evidence)
  .slice(0,2)
  .map(r=>{
   const alternative=label(r.cardId);
   return discardRiskSentence(alternative,r,lang)+' '+KEEP_CARD_COPY[lang](alternative);
  });
 const only=ranked.alternatives.length===0,copy=DISCARD_RATIONALE[lang];
 // Positive risk on the best ranked card means no zero-risk alternative
 // exists. Explain the tradeoff even when a worse alternative also exists.
 const reason=secured||(best.maximumGain>0
  ?copy.unavoidable(DANGER_COPY[lang].other(best.maximumGain),only)
  :(!best.reachable?copy.blocked:(!alternatives.length?copy.safe(only):'')));
 const future=ranked.alternatives.find(r=>r.maximumGain===best.maximumGain&&r.future&&r.future.value>(best.future?.value||0));
 const keepFuture=future?FUTURE_DISCARD_COPY[lang](label(future.cardId),label(future.future.targetId)):'';
 return [action,reason,...alternatives,keepFuture].filter(Boolean).join(' ');
}

const STRIPE_GOALS={
 'red-stripes':'red','blue-stripes':'blue','plain-stripes':'grass'
};
function exposedGoalStripe(goals,visible,deck){
 const hand=cardsFor(visible.hand,deck);
 const floor=cardsFor(visible.floor,deck);
 const opponent=new Set(visible.computerCaptured);
 const known=new Set([...visible.hand,...visible.floor,...visible.humanCaptured,...opponent]);
 for(const goal of goals){
  const set=STRIPE_GOALS[goal];
  if(!set)continue;
  const stripes=deck.filter(c=>c.type==='ribbon'&&c.ribbonSet===set);
  if(stripes.length!==3||stripes.some(c=>opponent.has(c.id)))continue;
  for(const stripe of stripes){
   if(!floor.includes(stripe)||!deck.some(c=>c.month===stripe.month&&!known.has(c.id)))continue;
   const matches=hand.filter(c=>c.month===stripe.month)
    .sort((a,b)=>drawTargetScore(b,visible,deck)-drawTargetScore(a,visible,deck));
   if(matches.length)return {handId:matches[0].id,floorId:stripe.id};
  }
 }
 return null;
}
const GOAL_STRIPE_COPY={
 en:'It’s part of your opening strategy, and the computer could take it first.',
 ko:'시작 전략에 필요한 띠입니다. 상대가 먼저 먹기 전에 지금 먹으세요.',
 es:'Captura esta cinta ahora. Ayuda a tu estrategia inicial y el rival podría llevársela.',
 fr:'Prenez ce ruban maintenant. Il sert votre stratégie de départ et l’adversaire pourrait le prendre.',
 de:'Fange dieses Band jetzt. Es passt zu deiner Startstrategie und der Gegner könnte es sonst nehmen.',
 ja:'開始時の作戦に必要な短冊です。相手に取られる前に取りましょう。',
 zh:'现在收下这张短册。它符合开局策略，对手也可能抢先收走。'
};
function exposedGoalStripeText(handId,floorId,locale,handName,floorName){
 const action=onlyCaptureText(handId,floorId,locale,handName,floorName).match(/^[^.!?。]+[.!?。]/)?.[0];
 return [action,GOAL_STRIPE_COPY[locale]||GOAL_STRIPE_COPY.en].filter(Boolean).join(' ');
}
const api=Object.freeze({exposedGoalStripe,exposedGoalStripeText,monthOf,securedDiscard,lockedDiscardReason,trainingTripleMatchGroups,trainingBombReadyGroups,trainingNonBombCaptureOptions,trainingDeferredBombReason,trainingBombReadyReason,trainingNormalTripleReason,familyPairTimingReason,safestDiscardExplanation,immediateStripePointReason,drawTargetScore,recommendDrawTarget,stripePotential,captureOptions,onlyCaptureOption,onlyCaptureText,discardDanger,safestDiscard,riskyDiscardCopy,captureComparison,captureComparisonCopy,verifiedCaptureGain,equivalentFloorTargets,equivalentFloorCopy,discardText,recommendBombBlank,bombBlankText,bombOnlyText,T,options,cardsFor});
root.GoStopDevTrainingAdviceLogic=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this);
