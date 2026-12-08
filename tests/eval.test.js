require('../js/core.js');
const { evalCards, catOf } = PM.eval, { newDeck, parseHand } = PM.cards;
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log('FAIL', m); } };
// exhaustive 5-card frequencies (known values)
const d = newDeck(), freq = new Array(9).fill(0), h = [0,0,0,0,0];
for (let a=0;a<48;a++)for(let b=a+1;b<49;b++)for(let c=b+1;c<50;c++)for(let e=c+1;e<51;e++)for(let f=e+1;f<52;f++){h[0]=a;h[1]=b;h[2]=c;h[3]=e;h[4]=f;freq[catOf(evalCards(h))]++;}
const exp=[1302540,1098240,123552,54912,10200,5108,3744,624,40];
exp.forEach((v,i)=>ok(freq[i]===v,`5-card cat ${i}: ${freq[i]} != ${v}`));
// ordering sanity
const S=s=>evalCards(parseHand(s));
ok(S('As Ks Qs Js Ts')>S('9s 8s 7s 6s 5s'),'RF>SF');
ok(S('5c 4d 3h 2s Ac')<S('6c 5d 4h 3s 2c'),'wheel < six-high');
ok(S('Ac Ad Ah Ks Kd')>S('Kc Kd Kh As Ad'),'FH ordering');
ok(S('Ac Ad Ah As Kd 2c 2d')===S('Ac Ad Ah As Kd 3c 3d'),'7-card quads kicker');
ok(catOf(S('2c 3c 4c 5c 6c Ad Kd'))===8,'7-card SF');
ok(catOf(S('Ac 2c 3c 4c 5c 6d 6h'))===8,'7-card wheel SF');
ok(catOf(S('Ac Ad Ah Kc Kd Ks 2d'))===6,'two trips = FH');
ok(catOf(S('Ac Ad Kc Kd Qc Qd 2s'))===2,'3 pair = two pair');
console.log(freq.join(','), fail? 'FAILED':'eval OK'); process.exit(fail?1:0);
