/* Big Two: every tap on the 13-card hand must pick the card under the finger, in every sort mode and phone width (Playwright, static server on :8099) */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();let bad=0,tot=0;
for(const w of [320,360,375,390,430]){for(const sortm of ['rank','suit','smart']){
const ctx=await b.newContext({viewport:{width:w,height:w<340?568:844},hasTouch:true,isMobile:true});
await ctx.addInitScript(m=>{localStorage.setItem('pm.bt.v1.cfg',JSON.stringify({seen:true,speed:'fast',sort:m}))},sortm);
const p=await ctx.newPage();await p.goto('http://localhost:8099/bigtwo/index.html');await p.waitForTimeout(300);await p.click('#gGo').catch(()=>{});
for(let i=0;i<80;i++){await p.waitForTimeout(150);if(await p.evaluate(()=>PM.bigtwo.state().inHand))break}
await p.waitForTimeout(900);
const slots=await p.evaluate(()=>{const r=document.querySelector('#handRow').getBoundingClientRect();const els=[...document.querySelectorAll('#handRow .card')];return {top:r.top,h:r.height,cards:els.map(e=>({c:+e.dataset.bc,x:+getComputedStyle(e).getPropertyValue('--x').replace('px',''),z:+e.style.zIndex})).sort((a,b)=>a.z-b.z),left:r.left,cw:parseFloat(getComputedStyle(document.querySelector('#handBar')).getPropertyValue('--cw'))}});
let mis=0,n=0,minStrip=1e9;
for(let i=0;i<slots.cards.length;i++){const c=slots.cards[i],nx=slots.cards[i+1];const x1=nx?nx.x:c.x+slots.cw;minStrip=Math.min(minStrip,x1-c.x);
 for(const fx of [0.15,0.5,0.85]){for(const fy of [0.25,0.9]){
  const x=slots.left+c.x+(x1-c.x)*fx,y=slots.top+slots.h*fy;
  await p.touchscreen.tap(x,y);await p.waitForTimeout(30);
  const got=await p.evaluate(()=>[...PM.bigtwo.sel]);n++;
  if(!(got.length===1&&got[0]===c.c)){mis++;if(w===320&&mis<4)console.log('miss',i,fx,fy,got,c.c,x,y,JSON.stringify(slots.top),slots.h)}
  await p.touchscreen.tap(x,y);await p.waitForTimeout(30);}}}
console.log(w,sortm,'min strip',minStrip.toFixed(1),'taps',n,'mismatch',mis);bad+=mis;tot+=n;await ctx.close()}}
console.log(bad?'HIT FAIL':'HIT OK',tot);await b.close()})();
