import assert from 'node:assert/strict';
import {courbeGeste,hauteurDribble,finitions,rotationVol,PROFILS} from './gestes-cosec.js';
const A=(nom,t,u)=>({nom,t,u});
const series={
 jet:[A('debut',0,.29),A('arme',760,.8*32/48),A('lacher',1120,32/48),A('fin',1570,1)],
 suspension:[A('debut',0,0),A('appel',360,12/42),A('lacher',600,23/42),A('reception',830,30/42),A('fin',1150,1)],
 parade:[A('debut',0,0),A('contact',175,13/27),A('retour',420,13/27+.04),A('fin',970,1)],
 passe:[A('debut',0,0),A('lacher',210,13/23),A('fin',520,1)]};
for(const [type,pts] of Object.entries(series)){
 const fns=PROFILS.map(m=>courbeGeste(m,type,pts));
 for(const fn of fns){for(const p of pts)assert.equal(fn(p.t),p.u);assert.equal(fn(-100),pts[0].u);assert.equal(fn(5000),pts.at(-1).u);let prev=pts[0].u;for(let i=1;i<=2048;i++){const v=fn(pts.at(-1).t*i/2048);assert.ok(v>=prev-1e-12&&v<=1);prev=v;}}
 const i=type==='jet'?1:0,mid=(pts[i].t+pts[i+1].t)/2,low=fns[0](mid),med=fns[1](mid),high=fns[2](mid);assert.ok(low>med&&med>high);
}
assert.equal(courbeGeste('haut','inconnu',[A('a',0,0),A('b',110,1)])(55),.5);
const pause=courbeGeste('haut','parade',[A('debut',0,0),A('contact',100,.4),A('retour',120,.4),A('fin',200,1)]);assert.equal(pause(110),.4);
assert.throws(()=>courbeGeste('haut','jet',[A('a',0,0),A('b',0,1)]),RangeError);
assert.equal(hauteurDribble('faible',.25,.09,1.02),null);
for(const m of ['moyen','haut']){assert.equal(hauteurDribble(m,0,.09,1.02,.43),1.02);assert.equal(hauteurDribble(m,.43,.09,1.02,.43),.09);assert.equal(hauteurDribble(m,1,.09,1.02,.43),1.02);assert.ok(hauteurDribble(m,.25,.09,1.02,.43)<.70);}
assert.equal(rotationVol(null,'faible',null,null),null);
assert.ok(finitions('faible').dispose);
console.log('OK : 4 familles, 3 profils, 24 576 pas monotones, événements exacts, rebond, repli.');
