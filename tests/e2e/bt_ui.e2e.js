/* Big Two browser regression: Hint then Play, malformed storage, a dead Play button explains itself (Playwright, static server on :8099) */
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();let bad=0;const ck=(c,m)=>{if(!c){bad++;console.log('FAIL',m)}else console.log('ok',m)};
// malformed storage
{const ctx=await b.newContext({viewport:{width:390,height:844},hasTouch:true});await ctx.addInitScript(()=>{localStorage.setItem('pm.bt.v1.stats',JSON.stringify({hands:12,hist:null}));localStorage.setItem('pm.bt.v1.cfg',JSON.stringify({seen:true,bank:'500',rules:{bombs:'false'},opps:'x'}))});
 const p=await ctx.newPage();const er=[];p.on('pageerror',e=>er.push(e.message));await p.goto('http://localhost:8099/bigtwo/index.html');await p.waitForTimeout(600);
 ck(er.length===0,'starts with malformed storage '+er.join('|'));await ctx.close()}
// hint then play, mid-hand rule change
{const ctx=await b.newContext({viewport:{width:390,height:844},hasTouch:true});await ctx.addInitScript(()=>{localStorage.setItem('pm.bt.v1.cfg',JSON.stringify({seen:true,speed:'fast'}))});
 const p=await ctx.newPage();const er=[];p.on('pageerror',e=>er.push(e.message));p.on('console',m=>m.type()==='error'&&er.push(m.text()));
 await p.goto('http://localhost:8099/bigtwo/index.html');await p.waitForTimeout(400);await p.click('#gGo').catch(()=>{});
 let did=0;
 for(let i=0;i<400&&did<2;i++){await p.waitForTimeout(200);
  if(!await p.evaluate(()=>PM.bigtwo.state().humanLive&&!PM.bigtwo.G.done))continue;
  const canP=await p.evaluate(()=>PM.bigtwo.G.legal(0).length>0);if(!canP){continue}
  const n0=await p.evaluate(()=>PM.bigtwo.G.hands[0].length);
  await p.tap('#bHint');await p.waitForTimeout(100);
  const sel=await p.evaluate(()=>({n:PM.bigtwo.sel.size,off:document.querySelector('#bPlay').classList.contains('off')}));
  if(sel.n===0){const ch=await p.evaluate(()=>document.querySelector('#statusChip').textContent);if(/pass/i.test(ch)){await p.tap('#bPass');continue}}
  ck(sel.n>0&&!sel.off,'hint selects cards and enables Play');
  await p.evaluate(()=>{const c=PM.bigtwo.cfg();c.rules=Object.assign({},c.rules,{bombs:true,straights:'plain',pass:'free'})});
  await p.tap('#bPlay');await p.waitForTimeout(400);
  const n1=await p.evaluate(()=>PM.bigtwo.G.hands[0].length);ck(n1<n0,'hint then play plays the cards');did++}
 ck(er.length===0,'no errors '+er.join('|'));await ctx.close()}
// off-turn tap on Play gives feedback instead of nothing
{const ctx=await b.newContext({viewport:{width:390,height:844},hasTouch:true});await ctx.addInitScript(()=>{localStorage.setItem('pm.bt.v1.cfg',JSON.stringify({seen:true}))});
 const p=await ctx.newPage();await p.goto('http://localhost:8099/bigtwo/index.html');await p.waitForTimeout(400);await p.click('#gGo').catch(()=>{});await p.waitForTimeout(1500);
 await p.tap('#bPlay',{force:true});await p.waitForTimeout(150);ck(await p.evaluate(()=>document.querySelector('#toast').classList.contains('on')),'dead Play button explains itself');await ctx.close()}
console.log(bad?'REG FAIL':'REG OK');await b.close()})();
// (appended) a wheel straight is shown in reading order
(async()=>{const {chromium}=require('playwright');const b=await chromium.launch();const p=await b.newPage();await p.addInitScript(()=>localStorage.setItem('pm.bt.v1.cfg',JSON.stringify({seen:true})));await p.goto('http://localhost:8099/bigtwo/index.html');await p.waitForTimeout(500);
const r=await p.evaluate(()=>{const E=BT.engine,C=s=>s.split(' ').map(E.parse),R=E.makeRules(),f=s=>PM.bigtwo.displayOrder(E.classify(C(s),R)).map(E.label).join(' ');return [f('3d 4h 5c Ad 2s'),f('2d 3c 4h 5s 6d'),f('3d 4c 5h 6s 7d')]});
console.log(r.join(' | '));const ok=r[0].startsWith('A')&&r[0].split(' ')[1].startsWith('2')&&r[1].startsWith('2')&&r[2].startsWith('3');console.log(ok?'WHEEL OK':'WHEEL FAIL');await b.close()})();
