/* Development build-only Training computer GO/STOP hook.
 * Protected app.js remains untouched. Other gameplay retains original logic.
 */
export function instrumentTrainingComputerGoStop(source){
 const needle="  function aiShouldGo(sc){\n    return aiGoStopDecision(engine.projectStateForViewer(state,PLAYER_B),sc).decision==='go';\n  }";
 if(typeof source!=='string'||source.split(needle).length!==2)
  throw new Error('Frozen aiShouldGo anchor changed; fail closed.');
 const replacement=[
  '  function aiShouldGo(sc){',
  '    if(presentation.trainingMode&&!onlineMode){',
  '      const dev=globalThis.GoStopDevTrainingComputerChoice;',
  '      if(dev?.choose){',
  '        try {',
  '        const suggestion=dev.choose({',
  '          deck:MASTER_DECK,floor:state?.floor,ai:state?.ai,',
  '          humanCaptured:state?.human?.captured,',
  '          humanHandCount:state?.human?.hand?.length||0,',
  '          aiScore:sc.total,humanScore:scorePlayer(state.human).total,engine,',
  '          humanPublic:{go:state.human.go,shakes:state.human.shakes,shakeMultiplier:state.human.shakeMultiplier,',
  '            gukjinMode:state.human.gukjinMode,firstPpeokPoints:state.human.firstPpeokPoints,lastGoScore:state.human.lastGoScore},',
  '          nagariCarryPower:state.matchContext.nagariCarryPower,remainingDeck:state.deck.length',
  '        });',
  "        const explicit=suggestion?.decision==='go'||suggestion?.decision==='stop';",
  "        const decision=explicit?suggestion.decision:aiGoStopDecision(engine.projectStateForViewer(state,PLAYER_B),sc).decision;",
  "        try{dev.recordDecision?.({suggestion,decision,aiScore:sc.total,humanScore:scorePlayer(state.human).total,goCount:state.ai.go||0,remainingHand:state.ai.hand.length,remainingDeck:state.deck.length,stopValue:calculateFinalScore('ai').total});}catch(_){}",
  "        return decision==='go';",
  '        }catch(_){ /* Preserve original AI if the dev advisor fails. */ }',
  '      }',
  '    }',
  "    return aiGoStopDecision(engine.projectStateForViewer(state,PLAYER_B),sc).decision==='go';",
  '  }'
 ].join('\n');
 return source.replace(needle,replacement);
}
