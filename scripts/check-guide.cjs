const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROME});
try{
for (const width of [1720, 393]){
 const page=await b.newPage({viewport:{width,height:width>700?970:850},isMobile:width<700,hasTouch:width<700});
 page.setDefaultTimeout(12000);
 const path='learn-center-launcher.js',src=fs.readFileSync(path,'utf8');
 let served=false;
 if(process.env.PREVIEW==='yes')await page.route('**/learn-center-launcher.js*',r=>r.fulfill({contentType:'application/javascript',body:src}));
 page.on('response',async r=>{if(new URL(r.url()).pathname==='/'+path)served=(await r.text())===src});
 await page.goto('https://gostoplive.com/',{waitUntil:'domcontentloaded'});
 const splash=page.locator('#gostopBootSplash');
 for(let i=0;i<3;i++){await page.waitForTimeout(900);if(await splash.isVisible())await (width<700?splash.tap({timeout:3500}):splash.click({timeout:3500})).catch(()=>{})}
 const help=page.locator('#howToBtn');await help.waitFor();
 assert(served,'wrong guide script');
 const ids=await help.evaluate(el=>[...el.parentElement.querySelectorAll('button')].map(n=>n.id));
 console.log(width,ids);assert.deepEqual(ids,['friendsMenuBtn','leaderboardMenuBtn','howToBtn']);
 assert.equal(await page.locator('#learnCenterBtn').count(),0);
 await page.screenshot({path:'menu-'+width+'.png'});
 await (width<700?help.tap():help.click());
 await page.frameLocator('#learnCenterFrame').locator('#heroTitle').waitFor();
 await page.locator('#learnCenterClose').click();await page.locator('#learnCenterModal').waitFor({state:'hidden'});
 await (width<700?help.tap():help.click());await page.locator('#learnCenterModal').waitFor();await page.keyboard.press('Escape');await page.locator('#learnCenterModal').waitFor({state:'hidden'});
 const check=await page.evaluate(async()=>{let r=await fetch('/api/auth/register',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});return [r.status,(await r.json()).error.code]});
 assert.deepEqual(check,[400,'INCOMPLETE_REGISTRATION']);
 console.log('PASS',width,'guide, return, signup validation');await page.close()
}
}finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});