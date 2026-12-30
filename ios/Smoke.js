const wait=ms=>new Promise(r=>setTimeout(r,ms));
const el=s=>document.querySelector(s);
const visible=s=>el(s)?.getBoundingClientRect().width>1&&getComputedStyle(el(s)).visibility!=='hidden';
async function check(fn,label){for(let i=0;i<100;i++){if(fn())return;await wait(150)}throw Error(label)}
try{
 await check(()=>visible('#friendlyGamingBtn')&&visible('#competitiveGamingBtn'),'menu');
 if(el('#gostopBootSplash'))throw Error('startup gate');
 const origin=location.origin;
 const ping=fetch('https://gostop-authority.jwshin1.workers.dev/api/leaderboards',{credentials:'omit'}).then(async r=>r.ok&&(await r.json()).ok?'OK':String(r.status)).catch(()=>'unavailable');
 await wait(8000);
 if(el('#learnCenterBtn')||!visible('#howToBtn')||el('#howToBtn').parentElement.querySelectorAll('button').length!==3) throw Error('guide menu');
 el('#howToBtn').click();
 await check(()=>visible('#learnCenterModal')&&el('#learnCenterFrame').contentDocument?.querySelector('#heroTitle'),'illustrated guide');
 el('#learnCenterClose').click();
 await check(()=>!visible('#learnCenterModal')&&visible('#howToBtn'),'guide close');
 el('#friendlyGamingBtn').click();
 await check(()=>visible('#trainingModeBtn'),'training button');
 el('#trainingModeBtn').click();
 await check(()=>/opening strategy/i.test(document.body.innerText),'opening strategy');
 await wait(3000);
 const faces=Array.from(document.querySelectorAll('#playerHand img'));
 return 'PASS '+origin+' leaderboard='+await Promise.race([ping,wait(3000).then(()=>'timeout')])+' hands='+faces.length+' loaded='+faces.filter(i=>i.naturalWidth>0).length;
}catch(e){return 'FAIL '+e.message+' '+location.origin+' '+document.body.innerText.slice(0,240)}
