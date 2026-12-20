/* Big Two: nothing may move under the finger while cards are selected (a wrapping status line or button label once shifted the hand and Play) */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();let bad=0;
for(const w of [320,375,430]){const ctx=await b.newContext({viewport:{width:w,height:w<340?568:844},hasTouch:true,isMobile:true});
await ctx.addInitScript(()=>{localStorage.setItem('pm.bt.v1.cfg',JSON.stringify({seen:true,speed:'fast'}))});
const p=await ctx.newPage();await p.goto('http://localhost:8099/bigtwo/index.html');await p.waitForTimeout(300);await p.click('#gGo').catch(()=>{});await p.waitForTimeout(3500);
const rects=()=>p.evaluate(()=>['#handRow','#bPlay','#bPass','#sortRow'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [s,Math.round(r.top),Math.round(r.height)].join(':')}).join(' '));
const base=await rects();
const box=await p.evaluate(()=>{const r=document.querySelector('#handRow').getBoundingClientRect();return {x:r.left,y:r.top+r.height*.6}});
for(let i=0;i<5;i++){await p.touchscreen.tap(box.x+14+i*30,box.y);await p.waitForTimeout(80);const r=await rects();if(r!==base){bad++;console.log('SHIFT',w,i,base,'->',r)}}
await ctx.close()}
console.log(bad?'STABLE FAIL':'STABLE OK');await b.close();process.exit(bad?1:0)})();
