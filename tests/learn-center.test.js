import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const source=read('dev-site/build.mjs');
const markup=read('dev-site/learn-center.html');
const css=read('dev-site/learn-center.css');
const logic=read('dev-site/learn-center.js');
const launcher=read('dev-site/learn-center-launcher.js');
const game=read('game-engine.js');
const protectedApp=read('app.js');

test('dev build includes only isolated learning-center files and does not modify protected game source',()=>{
 for(const name of ['learn-center.html','learn-center.css','learn-center.js','learn-center-launcher.js'])
  assert.ok(source.includes(name));
 assert.match(source,/copyFile\(join\(root,'dev-site\/learn-center-launcher\.js'\)/);
 assert.match(source,/html=html\.replace\('<\/body>'/);
 assert.match(source,/\/\/'?[\s\S]*learning center/i);
 // One addition to generated dev HTML, never source index.html, app.js or rules.
 assert.doesNotMatch(source,/writeFile\(join\(root,'\.\.\/?app\.js'/);
 assert.doesNotMatch(source,/writeFile\(join\(root,'index\.html'/);
 assert.ok(protectedApp.includes('GoStopEngine'));
 assert.ok(game.includes('GoStopEngine'));
});
test('standalone help has all requested learning topics and an accessible video controller',()=>{
 for(const id of ['watch','guide','basics','controls','modes','cross-device','rules','scores','specials','go-stop','faq','practice'])
  assert.match(markup,new RegExp('id="'+id+'"'));
 for(const id of ['filmPlay','filmProgress','filmPrev','filmNext','filmCaptions','filmNarration','filmSpeed','quickTourBtn','guideSearch'])
  assert.match(markup,new RegExp('id="'+id+'"'));
 assert.match(markup,/aria-label="Seek through the walkthrough"/);
 assert.match(markup,/Quick start · 90 sec/);
 assert.match(markup,/Seven points|7 points/i);
});
test('walkthrough offers all chapters, subtitles, seek, quick mode and navigation without mutable game state',()=>{
 for(const title of ['What is GoStop?','PC and Mobile Controls','Friendly & Competitive Modes','Keep playing across devices','How to play a turn','Scoring and special moves','The GO or STOP decision'])
  assert.ok(logic.includes(title),title);
 assert.match(logic,/chapterDefs/);
 assert.match(logic,/requestAnimationFrame\(tick\)/);
 assert.match(logic,/filmProgress/);
 assert.match(logic,/speechSynthesis/);
 assert.match(logic,/quickScenes/);
 assert.doesNotMatch(logic,/fetch\s*\(/);
 assert.doesNotMatch(logic,/localStorage\.setItem|sessionStorage\.setItem|submitAction\s*\(/);
});
test('illustrated guide has responsive controls, all card families and essential rule exceptions',()=>{
 assert.match(logic,/monthNames=\['Pine','Plum','Cherry'/);
 assert.match(markup,/Three Poops/);
 assert.match(markup,/No GO\/STOP choice/);
 assert.match(markup,/Competitive Solo/);
 assert.match(markup,/Friendly Play With Friend/);
 assert.match(markup,/Game Modes/);
 assert.match(markup,/2× Singles/);
 assert.match(css,/@media \(max-width:720px\)/);
 assert.match(css,/@media \(prefers-reduced-motion:reduce\)/);
});
test('launcher preserves existing How-to handlers, keeps overlay safe and does not force a game exit',()=>{
 assert.match(launcher,/oldButton\.insertAdjacentElement\('afterend',headerButton\)/);
 assert.match(launcher,/existingDialog\.close\(\)/);
 assert.match(launcher,/e\.origin!==location\.origin/);
 assert.match(launcher,/e\.source!==frame\.contentWindow/);
 assert.match(launcher,/Finish or quit the current game/);
 assert.doesNotMatch(launcher,/gameState\s*=|delete.*account|resetGame\s*\(/);
});
