import fs from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";
const source=fs.readFileSync(new URL("./index.html",import.meta.url),"utf8").match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const a=vm.runInNewContext(source+"\n({newRun,start,finish,advance,swap,foe,step,CARDS})");
const copy=r=>JSON.parse(JSON.stringify(r));
const perms=[[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]];
const rows=[];
for(const policy of ["keep","random","greedy"]){
  let wins=0,depth=0;
  for(let seed=0;seed<200;seed++){
    let r=a.newRun(seed);
    while(r.phase==="ready"){
      assert(a.start(r));a.finish(r);
      if(r.phase==="reward"){
        assert.equal(new Set(r.offer).size,3);
        if(policy==="keep")a.advance(r);
        else if(policy==="random")a.advance(r,r.offer[seed%3],(seed+r.depth)%3);
        else{
          let best={score:-Infinity};
          for(const id of [null,...r.offer])for(let slot=0;slot<3;slot++){
            let t=copy(r);a.advance(t,id,slot);
            for(const perm of perms){
              let q=copy(t);q.chain=perm.map(i=>t.chain[i]);a.start(q);a.finish(q);
              const score=(q.phase==="lost"?-100:100)+q.hp-q.battle.beat*.1;
              if(score>best.score)best={score,id,slot,chain:perm.map(i=>t.chain[i])};
            }
          }
          a.advance(r,best.id,best.slot);r.chain=best.chain;
        }
      }
      assert(r.hp>=0&&r.hp<=20);
      assert(r.battle===null||r.battle.beat<=24);
    }
    wins+=Number(r.phase==="won");depth+=r.history.filter(x=>x.won).length;
  }
  rows.push({policy,wins,meanClears:depth/200});
}
console.log(rows);
assert.deepEqual(rows.map(r=>r.wins),[0,0,88]);
const r=a.newRun(7);
assert(!a.advance(r));assert(a.start(r));assert(!a.start(r));assert(!a.swap(r,0,1));
const t=copy(r);a.finish(r);while(t.phase==="fight")a.step(t);
assert.deepEqual(copy(r),copy(t));assert.equal(r.phase,"reward");
assert(!a.advance(r,"fake",0));assert(a.advance(r));assert.equal(r.depth,2);assert(!a.advance(r));
console.log("invariants passed");
