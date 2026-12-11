import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
const html=fs.readFileSync(new URL('./index.html',import.meta.url),'utf8');
const engine=html.match(/<script id="engine">([\s\S]*?)<\/script>/)[1];
const a=vm.runInNewContext(engine+'\n({newRun,start,finishLap,place,choose,skip,withdraw,step})');
const rows=[];
for(const policy of ['none','risk','balanced','heal','retreat']){
  let wins=0,laps=0,loot=0,dead=0,retired=0,gear=0;
  for(let seed=0;seed<300;seed++){
    let r=a.newRun(seed);
    while(['plan','reward'].includes(r.phase)){
      if(policy==='retreat'&&r.cleared>=2){assert(a.withdraw(r));break;}
      while(r.phase==='reward'){
        if(policy==='none')a.skip(r);
        else{
          const pref=policy==='risk'?['blade','lens','venom','pulse','coil','guard','heart','leech','fang','spike']:['guard','venom','blade','leech','heart','lens','spike','pulse','coil','fang'];
          assert(a.choose(r,pref.find(id=>r.gearOffer.includes(id))));
        }
      }
      if(policy!=='none'){
        const pref=policy==='risk'?['ruin','nest','forge','thorn','spring']:policy==='heal'?['spring','forge','thorn']:r.lap===1?['nest','spring','forge']:['spring','forge','thorn','nest'];
        const id=pref.find(id=>r.tileOffer.includes(id));
        let pos=r.tiles.findIndex((t,i)=>t==='road'&&i>0);
        if(id&&pos>0)assert(a.place(r,id,pos));
      }
      assert(a.start(r));a.finishLap(r);
      assert(r.hp>=0&&r.hp<=r.maxHp);
      assert(new Set(r.gear).size===r.gear.length);
      assert(r.cleared<=5);
      if(r.phase==='lost')assert.equal(r.bank,0);
    }
    wins+=Number(r.phase==='won');dead+=Number(r.phase==='lost');retired+=Number(r.phase==='retired');laps+=r.cleared;loot+=r.bank;gear+=r.gear.length;
  }
  rows.push({policy,wins,dead,retired,laps:laps/300,bank:loot/300,gear:gear/300});
}
console.table(rows);
assert.deepEqual(rows.map(x=>x.wins),[0,0,221,187,0]);
assert.equal(rows[4].retired,300);
const r=a.newRun(3);
assert(!a.withdraw(r));assert(!a.place(r,r.tileOffer[0],2));assert(a.place(r,r.tileOffer[0],1));assert(!a.place(r,r.tileOffer[1],3));assert(a.start(r));assert(!a.start(r));assert(!a.place(r,r.tileOffer[1],3));
const t=JSON.parse(JSON.stringify(r));a.finishLap(r);while(['walk','fight'].includes(t.phase))a.step(t);assert.equal(JSON.stringify(r),JSON.stringify(t));
console.log('state invariants passed');
