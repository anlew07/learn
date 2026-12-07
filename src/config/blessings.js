// An opt-in content experiment. No new currency, equipment slots or RNG stream.
export const BLESSING_MODE = "blessings-v1";
export const BLESSING_MODE_V2 = "blessings-v2";
export const BLESSING_MODE_V3 = "blessings-v3";
export const isBlessingMode = mode => [BLESSING_MODE, BLESSING_MODE_V2, BLESSING_MODE_V3].includes(mode);
export const BLESSING_LIMIT = 4;
export const GROWTH_BLESSING_LIMIT = 6;
export const blessingLimit = mode => mode === BLESSING_MODE_V3 || mode === undefined ? GROWTH_BLESSING_LIMIT : BLESSING_LIMIT;
export const BLESSING_VICTORY_MILESTONES = Object.freeze([4, 8]);
export const BLESSINGS = Object.freeze([
  {id:"edge",name:"破阵剑意",detail:"普通攻击伤害 +1",weaponDamage:1},
  {id:"tempo",name:"疾剑诀",detail:"普通攻击间隔缩短 20%",cooldown:0.8},
  {id:"range",name:"御剑千里",detail:"普通攻击射程 +24",range:24},
  {id:"ward",name:"金身护体",detail:"每场战斗生命上限 +2",hp:2},
  {id:"wind",name:"踏风步",detail:"战斗移动速度 +15%",speed:1.15},
  {id:"magnet",name:"聚宝灵引",detail:"战斗拾取半径 +14",pickup:14},
  {id:"harvest",name:"寻宝灵识",detail:"每次搜集额外获得 1 灵石",gather:1},
  {id:"survey",name:"洞察灵脉",detail:"每次探索额外增加 1.2% 救援准备",explore:1.2},
  {id:"insight",name:"悟道心得",detail:"真实战斗胜利额外获得 1 经验",winXp:1},
  {id:"purify",name:"净灵之息",detail:"真实战斗胜利额外降低 0.6% 危机",winRelief:0.6},
  {id:"salvage",name:"拾遗妙法",detail:"真实战斗拾到碎片时额外获得 1 灵石",shardStone:1},
  {id:"resilience",name:"不屈心印",detail:"真实战斗失利仍获得 1 经验",lossXp:1},
  {id:"orbit",name:"环身剑阵",detail:"每 3 秒对 90 范围内所有敌人造成 1 伤害",orbit:1},
  {id:"frost",name:"寒霜结界",detail:"100 范围内敌人移动减慢 25%",frost:0.75},
  {id:"renewal",name:"回春印",detail:"每实际击退 5 名敌人恢复 1 生命",renewal:1},
].map(Object.freeze));
// Keep the original pool and shuffle unchanged for v1 saves.
export const EXPANDED_BLESSINGS = Object.freeze([...BLESSINGS, ...[
  {id:"pierce",name:"穿云剑",detail:"普通剑气可穿透并命中 2 名不同敌人",pierce:1},
  {id:"split",name:"双生剑影",detail:"普通攻击同时向第二名不同敌人发射剑气",extraTargets:1},
  {id:"nova",name:"星落天火",detail:"每 6 秒在 150 范围内最近敌人处引爆，45 范围内敌人受 1 伤害",nova:1,rarity:"rare"},
  {id:"barrier",name:"镜光护符",detail:"每 12 秒可拦截一次命中的远程灵息，不抵挡近身伤害",barrier:1,rarity:"rare"},
  {id:"repulse",name:"震空诀",detail:"每 4 秒将 65 范围内敌人向外推开 35 距离",repulse:1},
  {id:"reversal",name:"逆境剑鸣",detail:"实际受伤且存活时，对 70 范围内敌人造成 1 伤害",reversal:1},
].map(Object.freeze)]);
export const blessingPool = mode => mode === BLESSING_MODE_V2 || mode === BLESSING_MODE_V3 ? EXPANDED_BLESSINGS : BLESSINGS;
export const blessingById = id => EXPANDED_BLESSINGS.find(b=>b.id===id);

// Combination effects are derived from owned IDs, never paid or stored twice.
export const BLESSING_COMBOS = Object.freeze([
  Object.freeze({id:"ice-sword",requires:Object.freeze(["orbit","frost"]),name:"霜剑领域",detail:"环身剑阵的作用范围扩大到 120",effect:"orbitRadius",value:120}),
  Object.freeze({id:"life-seal",requires:Object.freeze(["ward","renewal"]),name:"长生金印",detail:"每击退 5 名敌人恢复 2 生命",effect:"renewal",value:2}),
  Object.freeze({id:"treasure",requires:Object.freeze(["magnet","salvage"]),name:"聚宝灵阵",detail:"战斗拾到碎片时额外获得 2 灵石",effect:"shardStone",value:2}),
  Object.freeze({id:"twin-pierce",requires:Object.freeze(["pierce","split"]),name:"万剑穿云",detail:"每道剑气最多命中 3 名不同敌人",effect:"pierce",value:2}),
  Object.freeze({id:"frost-nova",requires:Object.freeze(["nova","frost"]),name:"冰火星陨",detail:"星落天火爆炸范围扩大到 65",effect:"novaRadius",value:65}),
  Object.freeze({id:"counter-wave",requires:Object.freeze(["repulse","reversal"]),name:"逆浪剑域",detail:"逆境剑鸣反击范围扩大到 95",effect:"reversalRadius",value:95}),
]);
export function activeBlessingCombos(ids) {
  return BLESSING_COMBOS.filter(c=>c.requires.every(id=>(ids||[]).includes(id)));
}
export function nextBlessingCombos(owned,id) {
  if((owned||[]).includes(id))return [];
  const active=new Set(activeBlessingCombos(owned).map(c=>c.id));
  return activeBlessingCombos([...(owned||[]),id]).filter(c=>!active.has(c.id));
}

export function isValidBlessings(ids, mode) {
  return ids === undefined || (Array.isArray(ids) && ids.length <= blessingLimit(mode) &&
    new Set(ids).size === ids.length && ids.every(id=>mode === undefined ? Boolean(blessingById(id)) : blessingPool(mode).some(b=>b.id===id)));
}
export function getWorldBlessings(run,world) {
  return isBlessingMode(run?.blessingMode) && world?.id === "lingzai" ?
    world.flags?.blessings || [] : undefined;
}
export function blessingEffects(ids) {
  if (!isValidBlessings(ids)) throw Error("Invalid blessings");
  const effects={weaponDamage:0,cooldown:1,range:0,hp:0,speed:1,pickup:0,
    gather:0,explore:0,winXp:0,winRelief:0,shardStone:0,lossXp:0,orbit:0,orbitRadius:90,frost:1,renewal:0,
    pierce:0,extraTargets:0,nova:0,novaRadius:45,barrier:0,repulse:0,reversal:0,reversalRadius:70};
  for(const id of ids||[]){
    const blessing=blessingById(id);
    for(const key of Object.keys(effects)){
      if(blessing[key]===undefined)continue;
      if(key==="cooldown"||key==="speed"||key==="frost") effects[key]*=blessing[key];
      else effects[key]+=blessing[key];
    }
  }
  for(const combo of activeBlessingCombos(ids))effects[combo.effect]=combo.value;
  return effects;
}
export function drawBlessings(owned, random, mode = BLESSING_MODE) {
  if(!isValidBlessings(owned,mode) || owned.length>=blessingLimit(mode))return [];
  if(mode===BLESSING_MODE_V2 || mode===BLESSING_MODE_V3){
    const pool=EXPANDED_BLESSINGS.filter(b=>!owned.includes(b.id));
    const choices=[];
    const weight=b=>b.rarity==="rare"?1:3;
    function take(candidates) {
      let roll=random()*candidates.reduce((sum,b)=>sum+weight(b),0);
      const chosen=candidates.find(b=>(roll-=weight(b))<0) ?? candidates[candidates.length-1];
      pool.splice(pool.indexOf(chosen),1);
      choices.push(chosen.id);
    }
    // At most one reserved synergy slot; the other two stay random.
    // Once a combo is complete, incomplete alternatives remain eligible.
    if(mode===BLESSING_MODE_V3){
      const partners=pool.filter(b=>nextBlessingCombos(owned,b.id).length>0);
      if(partners.length)take(partners);
    }
    while(choices.length<3&&pool.length)take(pool);
    // Preserve v2's exact RNG stream. V3 randomizes the guided slot position.
    if(mode===BLESSING_MODE_V3){
      for(let i=choices.length-1;i>0;i--){
        const j=Math.floor(random()*(i+1));
        [choices[i],choices[j]]=[choices[j],choices[i]];
      }
    }
    return choices;
  }
  const pool=BLESSINGS.filter(b=>!owned.includes(b.id)).map(b=>b.id);
  for(let i=pool.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1));
    [pool[i],pool[j]]=[pool[j],pool[i]];
  }
  return pool.slice(0,3);
}
