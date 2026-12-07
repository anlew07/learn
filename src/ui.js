import "./style.css"; import "./art-direction.css"; import "./stage-shell.css"; import "./pixel-visual-language.css";
import "./support-pages.css";
import "./formal-title.css";
import "./world-encounter.css";
import "./world-gates.css";
import { applyTextSize, readTextSize, setTextSize, supportPageHtml } from "./ui/support-pages.js";
applyTextSize();
import Engine from "./engine.js";
import { ACTION_MODE } from "./systems/action-opportunities.js";
import { BLESSING_MODE, BLESSING_MODE_V2, BLESSING_MODE_V3, blessingLimit, isBlessingMode, blessingById, getWorldBlessings, activeBlessingCombos, nextBlessingCombos } from "./config/blessings.js";
import { ADVENTURE_STEP_MS, createAdventure, selectAdventureOpportunity, consumeAdventureAction, adventureStopReason } from "./systems/autonomous-adventure.js";
import { SORTIE } from "./config/sortie-data.js";
import { stepSortie, advanceSortie, chooseSortieSkill, retreatSortie, DURATION_TICKS } from "./systems/sortie-sim.js";
import { replaySortieProgress } from "./systems/sortie-trace.js";
import { getAutonomousEncounterDecision } from "./systems/encounter-controller.js";
import { advanceAutoEncounter, isAutoEncounter, AUTO_ENCOUNTER_SPEED, getOwnedAutoEncounterSkills } from "./systems/auto-encounter.js";
import { drawSortie } from "./ui/sortie-stage.js";
import { getStageView } from "./presentation/stage-view.js";
import { getCombatNextStep } from "./presentation/combat-next-step.js";
import { getEncounterMissionResult, getEncounterMissionView } from "./presentation/encounter-mission.js";
import { getEncounterAidView } from "./presentation/encounter-aid.js";
import { getAutomaticBattleFeedback } from "./presentation/automatic-battle-feedback.js";
import { captureDailyActionStart, settleDailyActionFeedback, getDailyActionFeedback } from "./presentation/daily-action-feedback.js";
import { DAY_DURATION_MS, readDayProgress } from "./presentation/day-progress.js";
import { nextNewDecision, pendingDecisions } from "./presentation/decision-attention.js";
import { startPixelStage, stopPixelStage } from "./ui/pixel-stage.js";
import { getOpeningBrief, getWorldGuidance, getTutorialGuidance, getOutcomeGuidance } from "./presentation/player-guidance.js";
import { ATTACK_PATTERNS } from "./systems/attack-patterns.js";
import { counteredEliteWaveLabels } from "./systems/survivor-waves.js";
import { cautiousAftermathSummary } from "./systems/clue-aftermath.js";
import { summarizeEasterEggCollection, summarizeCrossworldSecrets } from "./systems/easter-eggs.js";
import { mergeProfileSecrets, summarizeProfileSecrets, availableArchiveTitles, equipArchiveTitle, selectedArchiveTitle } from "./systems/profile-collection.js";
import { normalizeLegacyProfile, previewLegacyProgress, unlockLegacy, equipLegacy, resetLegacy } from "./systems/legacy-progression.js";
import { saveRepository, assertRestorableSnapshot } from "./services/persistence.js";
import { createExclusiveSession } from "./services/exclusive-session.js";
import { getWorldGateView, worldGatePanelHtml } from "./world-gates.js";

const app = document.querySelector("#app");
const TEMPOS = DAY_DURATION_MS;
const labelStrategies = {growth:"成长优先",clear:"排险优先",rescue:"拯救优先"};
const isDebug = new URLSearchParams(location.search).has("debug");
const blessingPreviewVersion = new URLSearchParams(location.search).get("blessings");
const blessingPreview = ["1","2","3"].includes(blessingPreviewVersion);
const actionPreview = blessingPreview || new URLSearchParams(location.search).get("action") === "1";
const isActionRun = () => run?.actionMode === ACTION_MODE;
let run = null, profile = {runCount:0,worldsSaved:0,shards:0,legacyUnlocks:[],activeLegacyId:""}, tab = isDebug ? "world" : "scene", tickStarted = performance.now();
let sceneWorldId = "lingzai", scenePanel = "", infoPage = "";
let tickHeldMs = 0;
let dailyActionReceipt = null;
let encounterBattle = null;
let encounterFrameId = 0;
let encounterLastFrame = null;
let encounterLastSaveAt = 0;
let encounterPointerId = null;
let encounterVector = { x: 0, y: 0 };
const encounterKeys = new Set();
let saveError = false, restoreError = false;
let sessionStatus = "starting";
let commandBusy = false;
let adventure = null, adventureMessage = "", nextAdventureAt = 0;
let encounterCommitPending = false;
let aidSourceId = null;
let aidTargetId = null;
let legacyTreeOpen = false;
const tutorialSeen = new Set();
let tutorialSkipped = false;
const session = createExclusiveSession({
  onLost() {
    sessionStatus = "readonly";
    stopAdventure();
    if (run) run.paused = true;
    render();
  },
});
const esc = value => String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const n = value => Number(value??0).toFixed(value%1===0?0:1);
const activeWorlds = () => run?.worlds.filter((world) => world.status === "running") || [];
function profileForRun(targetRun,targetProfile) {
  const next = normalizeLegacyProfile(targetProfile);
  if (Number.isInteger(targetRun?.worldsSavedCount)) {
    next.worldsSaved = Math.max(next.worldsSaved, targetRun.worldsSavedCount);
  }
  return mergeProfileSecrets(next,targetRun);
}
function queueSave() {
  // A pagehide or visibility save must never overwrite a pending atomic settlement.
  if (!session.isOwner||encounterCommitPending) return Promise.resolve();
  profile = profileForRun(run,profile);
  return saveRepository.enqueueSave(run, profile)
    .then(() => {
      if (saveError) {
        saveError = false;
        render();
      }
    })
    .catch((error) => {
      saveError = true;
      stopAdventure();
      if (run) run.paused = true;
      console.error("存档失败", error);
      render();
    });
}
function persistenceBanner() {
  return saveError
    ? '<p class="notice" role="alert">存档写入失败，模拟已暂停。请勿刷新或关闭页面，先重试保存。 <button data-action="retry-save">重试保存</button></p>'
    : "";
}
function sessionBanner() {
  if (session.isOwner) return "";
  const notice = sessionStatus === "starting"
    ? "正在取得本局的独占写入权限……"
    : restoreError
      ? "读取存档失败，已停止写入以保护原有存档。请检查存储权限后重试。"
    : session.supported
      ? "另一个标签页正在运行该游戏。本页面为只读，关闭原标签页后可重新取得控制权。"
      : "当前浏览器环境不支持安全的多标签页写入锁；请使用 HTTPS 或 localhost 的现代浏览器。";
  return '<section class="notice" role="alert">' + notice +
    (sessionStatus === "starting" ? "" : '<div style="margin-top:8px"><button data-action="retry-session">重新取得控制权并读取最新存档</button></div>') +
    '</section>';
}
function report(text){const el=document.querySelector("#toast");if(el){el.textContent=text;el.hidden=false;}}
function worldStatus(w){return w.status==="saved"?"已拯救":w.status==="failed"?"救援未完成":"演化中";}
function pill(status){return status==="saved"?"good":status==="failed"?"bad":"warn";}
function bar(w,key,label){return '<div><div class="bar-head"><span>'+label+'</span><b>'+n(w[key])+'%</b></div><div class="progress-track"><div class="progress-fill '+key+'" style="width:'+Math.min(100,Math.max(0,w[key]))+'%"></div></div></div>';}
/**
 * A lightweight, deterministic storyboard of the recorded three-wave outcome.
 * Rendering or replaying it never advances a day, spends resources or draws RNG.
 * Existing saved battles without spectacle simply omit the stage.
 */
function survivorReplayHtml(battle) {
 const battleData=battle?.spectacle;
 if(!Array.isArray(battleData?.waves)||battleData.waves.length!==3)return "";
 const waves=battleData.waves;
 const safeWaves=waves.map((wave,index)=>{
   const encountered=Math.max(0,Number(wave.encountered)||0);
   const defeated=Math.max(0,Math.min(encountered,Number(wave.defeated)||0));
   const clear=Boolean(wave.cleared);
   const visibleCount=Math.min(9,Math.max(3,Math.ceil(encountered/4)));
   const fallenCount=Math.round(visibleCount*(encountered?defeated/encountered:0));
   const attack=wave.attack||{style:"basic",label:"基础应对",icon:"✦",bonus:0};
   const style=["chain","pierce","fan","flurry","shockwave","storm","barrage","hunt","basic"].includes(attack.style)?
     attack.style:"basic";
   return '<div class="replay-wave attack-'+style+'" data-attack-style="'+style+'" data-wave-number="'+(index+1)+'" aria-label="第'+(index+1)+'波，'+esc(attack.label)+'，击退'+defeated+'个，共'+encountered+'个异常目标">'+
     '<span class="replay-wave-name">WAVE 0'+(index+1)+'</span>'+
     '<div class="replay-swarm" aria-hidden="true">'+Array.from({length:visibleCount},(_,i)=>
       '<span class="replay-foe'+(i<fallenCount?' replay-fallen':'')+'">◆</span>'
     ).join('')+'</div>'+
     '<div class="replay-hit" aria-hidden="true">'+esc(attack.icon)+'</div>'+
     '<span class="replay-wave-count">'+defeated+' / '+encountered+(clear?' · CLEAR':'')+'</span>'+
     (wave.trait?'<span class="replay-trait" data-wave-trait="'+esc(wave.trait.id)+'">'+
       esc(wave.trait.label)+(wave.trait.countered?' · 战技克制':' · 未克制')+'</span>':'')+
     '<span class="replay-attack-name">'+(attack.ultimate?'⚡ 终极战技 · ':'')+esc(attack.label)+
       (attack.bonus?' · 战技增击+'+Number(attack.bonus):'')+'</span>'+
   '</div>';
 }).join('');
 return '<section class="survivor-replay" aria-label="三波战斗回放" data-survivor-replay>'+
   '<div class="replay-head"><span>◉ 守护行动回放 · 第'+battle.day+'天</span>'+
   '<button data-action="replay-wave" type="button" aria-label="重播三波防线行动">▶ 重播</button></div>'+
   '<div class="replay-arena is-playing" data-replay-arena>'+
     '<div class="replay-hero" aria-hidden="true"><span>✦</span></div>'+
     '<div class="replay-wave-stack">'+safeWaves+'</div>'+
     (battleData.frenzy?'<div class="replay-frenzy" aria-label="狂热爆发">⚡ FRENZY! 狂热爆发</div>':'')+
   '</div>'+
   '<p class="hint replay-note">按真实排险数量生成的短时战斗演出；不是实时操作，重播不会改变本局结果。</p>'+
 '</section>';
}
function combatHtml(battle) {
 const bonus=battle.bonus||{xp:0,resource:0,doomReduced:0};
 const bonusText=[
   bonus.xp>0?"战技经验 +"+n(bonus.xp):"",
   bonus.resource>0?"额外资源 +"+n(bonus.resource):"",
   bonus.doomReduced>0?"额外减灾 "+n(bonus.doomReduced):""
 ].filter(Boolean);
 return '<div class="combat-recap" aria-label="最近一场防线行动">'+
   '<div class="row-between"><b>最近防线行动 · 第'+battle.day+'日</b>'+
   (battle.evolution?'<span class="pill good">✦ '+esc(battle.evolution)+'</span>':'')+'</div>'+
   (battle.spectacle?'<div class="survivor-score'+(battle.spectacle.frenzy?' frenzy-active':'')+'" aria-label="自动防线行动排险统计">'+
   '<div class="survivor-score-main"><strong>'+battle.spectacle.defeated+'</strong>'+
   '<span> / '+battle.spectacle.encountered+' 异常群体已稳控</span></div>'+
   '<span class="survivor-grade '+(battle.spectacle.fullClear?'survivor-clear':'')+'">'+
     (battle.spectacle.frenzy?'⚡ 狂热爆发 · ':battle.spectacle.burst?'✦ 进化爆发 · ':'')+esc(battle.spectacle.grade)+
     (battle.spectacle.momentum>1?' · 连战×'+battle.spectacle.momentum:'')+'</span>'+
   '<div class="survivor-wave-grid">'+battle.spectacle.waves.map(wave=>
     '<div class="survivor-wave"><span>第'+wave.wave+'波</span>'+
     '<b>'+wave.defeated+'/'+wave.encountered+'</b>'+
     '<i class="'+(wave.cleared?'cleared':'')+'"></i></div>'
   ).join('')+'</div></div>':'')+
 survivorReplayHtml(battle)+
 '<div class="combat-phases">'+(battle.stages||[]).map(x=>'<span>'+esc(x)+'</span>').join('<span class="combat-arrow">›</span>')+'</div>'+
   '<div class="hint">'+(battle.skills?.length?'使用战技：'+battle.skills.map(esc).join('、'):'本次依靠基础自动战斗')+'</div>'+
   '<div class="combat-rewards">'+(bonusText.length?bonusText.map(x=>'<span class="pill">'+esc(x)+'</span>').join(''):'<span class="hint">尚无额外战技收益</span>')+'</div>'+
 '</div>';
}
function crisisHtml(){
 const crises=Engine.advise(run);
 if(!crises.length)return "";
 return '<section class="panel crisis-panel" aria-label="危机决策提示">'+
 '<div class="row-between"><h2>危机观察 · 优先关注</h2>'+
 '<span class="pill warn">'+crises.length+'个世界需要注意</span></div>'+
 '<p class="hint">根据当前已发生的风险排序；这不是灾变结束日预测。查看建议不会花费资源或替你自动操作。</p>'+
 crises.map(item=>'<article class="crisis-item" data-crisis-world="'+esc(item.worldId)+'">'+
 '<div class="row-between"><b>'+esc(item.worldName)+'</b>'+
 '<span class="hint">D'+n(item.doom)+' · 截止还剩'+item.remainingDays+'天</span></div>'+
 '<p class="crisis-reasons">'+item.notes.map(esc).join('；')+'</p>'+
 (item.blockers.length?'<p class="crisis-blockers">当前限制：'+item.blockers.slice(0,2).map(esc).join('；')+'</p>':'')+
 '<div class="crisis-actions">'+item.actions.slice(0,2).map(action=>
   '<div class="crisis-action"><div class="hint">'+esc(action.detail)+'</div>'+
   '<button data-action="crisis-'+action.kind+'" data-world="'+esc(action.worldId)+'"'+
   (action.kind==="aid"?' data-from="'+esc(action.sourceId)+'" data-mode="'+action.mode+'"':'')+
   '>'+esc(action.label)+'</button></div>'
 ).join('')+'</div></article>').join('')+'</section>';
}
function finaleHtml(world, status) {
 const data = status.finale;
 if (!data || world.status !== "running" || (world.p < 65 && world.d < 70)) return "";
 const completed = data.checks.filter((check) => check.ready).length;
 const open = world.p >= 90 || world.d >= 75 || data.ready;
 return '<details class="finale-preview"'+(open?' open':'')+' aria-label="终局资格预览">'+
 '<summary>终局资格 · '+completed+'/'+data.checks.length+'项满足 · 截止剩余'+data.daysLeft+'天</summary>'+
 '<div class="finale-checks">'+data.checks.map((check) =>
   '<div class="finale-check '+(check.ready?'ready':'missing')+'">'+
   '<span>'+(check.ready?'✓':'○')+' '+esc(check.label)+'</span>'+
   '<span>'+esc(check.detail)+'</span></div>'
 ).join('')+'</div>'+
 (data.ready?'<p class="hint">条件已齐全，分身将在日结算时自动尝试终局。</p>':
 '<p class="hint">缺口只反映当前状态；合法灵魂借力需另外满足AP、灵魂与供力者条件。</p>')+
 '</details>';
}
function worldHtml(w){
 const v=Engine.info(run,w),stop=w.status!=="running";
 const newStrategy=w.strategy==="growth"?"clear":"growth";
 const strategyPreview=Engine.previewStrategy(run,w.id,newStrategy);
 
 const options = ['growth','clear','rescue'].map(k=>'<option value="'+k+'" '+(w.strategy===k?"selected":"")+'>'+labelStrategies[k]+'</option>').join("");
 const worldSpecific=w.id==="lingzai"?(w.retreat?"闭关剩余 "+w.retreat.remaining+" 天":w.level>=2?"可进行短期或深度闭关":"筑基解锁闭关"):w.id==="zombie"?(w.repairUsed?"安全区已进行过大修":"防线可在危机时消耗零件修复"):("兽王阶段："+(w.phase||"苏醒")+" · 要求 Lv"+v.bossRequirement+(w.suppression? " · 压制 "+w.suppression+"/2":""));
 const worldIdentity={lingzai:{glyph:"✦",label:"灵脉异变",category:"CULTIVATION"},zombie:{glyph:"☣",label:"失序禁区",category:"OUTBREAK"},beast:{glyph:"♜",label:"兽王领地",category:"BEASTFALL"}}[w.id]||{glyph:"◇",label:"异界",category:"WORLD"};
 return '<section class="world world-'+esc(w.id)+' '+(stop?w.status:"")+'" data-world-card="'+esc(w.id)+'">'+
 '<div class="world-hero"><div class="world-insignia" aria-hidden="true">'+worldIdentity.glyph+'</div>'+
 '<div class="world-identity"><span class="world-kicker">'+worldIdentity.category+' · '+worldIdentity.label+'</span>'+
 '<div class="world-head"><span class="world-title">'+esc(w.name)+'</span><span class="pill '+pill(w.status)+'">'+worldStatus(w)+'</span></div></div></div>'+
 '<div class="world-meta">Lv'+w.level+' · '+esc(v.stage)+'　|　'+esc(v.resourceName)+' <b class="resource">'+n(w.resource)+'</b>　|　剩余 '+Math.max(0,w.deadline-run.day)+' 天</div>'+
 '<div class="bars">'+bar(w,"p","拯救准备") +bar(w,"d","危机压力")+'</div>'+
 '<div class="world-note">正在进行：<strong>'+esc(w.action)+'</strong></div>'+
 '<div class="world-note world-goal">当前目标：'+esc(stop?worldStatus(w):v.goal)+'</div>'+
 finaleHtml(w,v)+
 '<details class="world-intel"'+(w.d>=75||w.threat&&w.threat.status!=="cleared"||cautiousAftermathSummary(w,run.day)?' open':'')+'>'+
 '<summary><span>◇ 作战情报</span><span class="intel-summary-hint">策略判断 · 状态效果</span></summary>'+
 (w.lastDecision&&!stop?'<div class="world-note"><span class="decision-label">自主判断：</span>'+esc(w.lastDecision.reason)+'</div>':'')+
 '<div class="world-extra"><span class="pill">'+esc(worldSpecific)+'</span>'+(w.threat&&w.threat.status!=="cleared"?'<span class="pill warn">活跃威胁 · 排险 '+w.threat.progress+'/2</span>':'')+
 (v.injured?'<span class="pill bad">受伤</span>':'')+(w.weaknessUntil>=run.day&&w.weaknessStart<=run.day?'<span class="pill warn">借力虚弱</span>':'')+
 (run.waves&&w.build.evolved?'<span class="pill good">✦ '+esc(w.build.evolutionName)+'</span>':run.waves&&w.build.count?'<span class="pill">已装备战技 '+(w.build.attack.length+w.build.support.length)+'/3</span>':'')+
 (w.flags.followupOutcome?'<span class="pill '+(w.flags.followupOutcome==="commit"?"good":"")+'">后续机缘：'+
 (w.flags.followupOutcome==="commit"?"已投入":w.flags.followupOutcome==="safe"?"已整理":"已放弃")+
 (w.followupEffect?.until>=run.day?' · 效果至第'+w.followupEffect.until+'日':'')+'</span>':'')+
 (cautiousAftermathSummary(w,run.day)?'<span class="pill good">'+esc(cautiousAftermathSummary(w,run.day))+'</span>':'')+'</div></details>'+
 (run.waves&&w.lastCombat?combatHtml(w.lastCombat):"")+
 (stop?'':'<div class="select-row"><label class="muted">长期策略 <select data-action="strategy" data-world="'+w.id+'"'+
 (strategyPreview.available?'':' disabled')+'>'+options+'</select></label>'+
 '<span class="hint strategy-price">'+(strategyPreview.available?
  (strategyPreview.cost===0?'前3天切换免费':'更换需1AP'):
  '当前无法更换：'+esc(strategyPreview.reason))+'</span>'+
 (w.id==="lingzai"?(w.retreat?'<button data-action="exit-retreat" data-world="'+w.id+'">强行出关</button>':'<button data-action="retreat" data-world="'+w.id+'" '+(w.level<2||Engine.availableAP(run)<1?'disabled':'')+'>闭关</button>'):'')+
 '</div>')+
 '</section>'+
 "";
}
function eventHtml(w){
 const preview=Engine.previewMajorEvent(run,w);
 if(!preview)return "";
 return '<section class="event" data-world="'+esc(w.id)+'" aria-label="重大事件干预">'+
 '<div class="row-between"><h3>⚠ '+esc(preview.title)+'</h3><span class="pill warn">第'+preview.expiry+'日自动结算</span></div>'+
 '<p class="event-summary">'+esc(preview.summary)+'</p>'+
 '<div class="event-default"><strong>不操作的结果：</strong>'+esc(preview.defaultOutcome)+'</div>'+
 '<div class="event-choice-list">'+preview.options.map(choice=>{
   const action=choice.id==="fusion"?"fusion":"event";
   return '<div class="event-choice">'+
    '<button data-action="'+action+'" data-mode="'+choice.id+'" data-world="'+w.id+'"'+
    (choice.available?'':' disabled')+'>'+esc(choice.label)+'</button>'+
    '<div class="event-choice-detail">'+esc(choice.summary)+
    (choice.available?'':'<p class="warning">暂不可选：'+esc(choice.unavailableReason)+'</p>')+
    '</div></div>';
 }).join("")+'</div></section>';
}

function buildHtml(w){
 const b=w.build.pending;
 if(b.kind==="blessing")return '<section class="panel build-panel" data-blessing-offer><h3>✧ 随机祝福'+(run.blessingMode===BLESSING_MODE_V3?' · '+(getWorldBlessings(run,w).length+1)+'/'+blessingLimit(run.blessingMode):'')+'</h3><p class="hint">三选一，本世界持续生效。</p><div class="build-choice">'+b.options.map(id=>{
  const blessing=blessingById(id);
  const combos=nextBlessingCombos(getWorldBlessings(run,w),id);
  return '<button data-action="build" data-world="'+w.id+'" data-power="'+id+'"><b>'+esc(blessing.name)+(blessing.rarity==='rare'?' · 稀有':'')+'</b><small class="build-counter-hint">'+esc(blessing.detail)+'</small>'+combos.map(c=>'<small class="success-text">联动：'+esc(c.name)+' · '+esc(c.detail)+'</small>').join("")+'</button>';
 }).join("")+'</div></section>';
 const combo=Engine.COMBOS[w.id];
 const owned=w.build.attack.concat(w.build.support).map(item=>item.id);
 const powerName=id=>Engine.POWERS[w.id].find(p=>p.id===id)?.name||id;
 const comboText=combo.slice(0,2).map(powerName).join(' + ')+' → '+combo[2];
 const label=w.build.evolved?'已完成进化':owned.includes(combo[0])||owned.includes(combo[1])?'已具备一项组合组件':'可以尝试收集组合组件';
 return '<section class="panel build-panel"><div class="row-between"><b>✧ '+esc(w.name)+' · 战技觉醒</b><span class="pill">第 '+b.due+' 日自动选择</span></div>'+
 '<div class="muted">可主动三选一，也可以继续挂机，分身将自动挑选。</div>'+
 '<div class="build-combo"><strong>组合目标：</strong>'+esc(comboText)+'<div class="hint">'+label+'</div></div>'+
 '<div class="build-choice">'+b.options.map(id=>{
 const power=Engine.POWERS[w.id].find(x=>x.id===id);
 const canEvolve=!w.build.evolved&&
   ((owned.includes(combo[0])&&id===combo[1])||(owned.includes(combo[1])&&id===combo[0]));
 const equipped=w.build.attack.concat(w.build.support).find(item=>item.id===id);
 return '<button data-action="build" data-world="'+w.id+'" data-power="'+id+'">'+
 esc(power.name)+(equipped?' · 升Lv'+(equipped.lv+1):'')+
 '<small style="display:block;color:#91a9bd">'+(power.kind==="clear"?"清潮":power.kind==="defense"?"减损":"资源")+'</small>'+
 (run.autoAdvance===true&&w.id==="lingzai"?'<small class="build-counter-hint">'+(id==="thunder"?"实时排险：Lv2 雷击会跳跃命中附近第二名敌人":id==="rune"?"实时排险：Lv2 护盾可额外抵挡1次伤害":"实时排险暂未接入此战技")+'</small>':"")+
 (ATTACK_PATTERNS[id]?'<small class="build-counter-hint">克制：'+
 esc(counteredEliteWaveLabels(ATTACK_PATTERNS[id].style).join('、')||'暂无限定敌群')+
 '</small>':'')+
 (canEvolve?'<small class="success-text">✦ 选择后进化'+(run.autoAdvance===true&&w.id==="lingzai"?"（实时排险尚未接入进化）":"")+'</small>':'')+
 '</button>';
 }).join("")+'</div></section>';
}

function controls(){
 const advice=Engine.advise(run)[0];
 const mostAtRisk=activeWorlds().sort((a,b)=>b.d-a.d)[0];
 const concern=advice?advice.worldName+" · "+advice.notes[0]:
 mostAtRisk?(mostAtRisk.d>0?mostAtRisk.name+" · 危机压力 "+n(mostAtRisk.d)+"%":"暂无紧急危机，可继续模拟观察分身行动"):"所有世界的救援已结束";
 return '<header class="topbar"><div class="game-brand"><div class="brand-mark" aria-hidden="true">✧</div><div>'+
 '<div class="brand">同时穿越</div><div class="micro">末日营地 · 救援手记</div></div></div>'+
 '<div class="stage-return-links"><button class="home-link" data-action="scene-return">▣ 游戏画面</button><button class="home-link" data-action="home">⌂ 首页</button></div></header>'+
 '<section class="run-dashboard'+(tab==="world"?"":" run-dashboard-compact")+'" aria-label="本局总览" data-rescue-board>'+
 '<div class="dashboard-heading"><div><span class="eyebrow">营地任务 · 同时穿越</span>'+
 '<h1>第 '+run.day+' 天 <span class="dashboard-subtitle">/ 同步推进</span></h1></div>'+
 '<span class="run-live">'+(run.active?(run.paused?'Ⅱ 已暂停':'▶ 自动进行中'):'◆ 本局结束')+'</span></div>'+
 '<p class="mission-line">每成功拯救一个世界，分身就会穿越到新世界；并行世界名额从1逐步成长到3。分身自动行动，你负责策略与关键支援。</p>'+
 '<div class="metrics"><div class="metric"><b>第 '+run.day+' 天</b><span>全局游戏日</span></div>'+
 '<div class="metric"><b>'+activeWorlds().length+' / '+run.worldSlots+'</b><span>当前并行世界</span></div>'+
 '<div class="metric"><b>'+Engine.availableAP(run)+' / '+run.apMax+'</b><span>可用支援点 AP</span></div>'+
 '<div class="metric"><b>'+run.soul+'</b><span>灵魂储备</span></div></div>'+
 '<div class="camp-alert"><span class="alert-symbol" aria-hidden="true">!</span><div><b>最需要关注</b><p>'+esc(concern)+'</p></div></div>'+
 '<div class="controls"><button class="btn run-toggle" data-action="toggle"'+(!run.active?' disabled':'')+'>'+
 (run.paused?'▶ 继续模拟 · 自动':'Ⅱ 暂停模拟 · 自动')+'</button>'+
 '<label class="speed-control"><span>模拟速度</span><select aria-label="模拟速度" data-action="speed">'+
 '<option value="1" '+(run.speed===1?"selected":"")+'>1× · 20秒/日</option>'+
 '<option value="2" '+(run.speed===2?"selected":"")+'>2× · 10秒/日</option>'+
 '<option value="4" '+(run.speed===4?"selected":"")+'>4× · 5秒/日</option></select></label>'+
 (new URLSearchParams(location.search).has("debug")?'<button data-action="step">调试：+1天</button>':'')+
 '</div><p class="hint camp-rule">不必每天点击行动。重大事件若不手动干预，将按事件提示自动结算。</p></section>';
}
function aidChoicesHtml(fromId,toId){
 const from=Engine.byId(run,fromId);
 const to=Engine.byId(run,toId);
 const materialWarning=from&&to&&from.id!==to.id&&
   from.resource>=Engine.WORLDS[from.id].finalCost&&
   from.resource-4<Engine.WORLDS[from.id].finalCost?
   '<p class="aid-warning">注意：这次援助会让来源世界的材料低于自身终局需求，可能延后救援。</p>':"";
 return '<p class="hint">目标现状：'+(to?('P'+n(to.p)+' / D'+n(to.d)+' · 截止剩余'+Math.max(0,to.deadline-run.day)+'天'):'未选择')+
   '。每次消耗来源4材料、1AP、1灵魂；同一目标两类援助共享冷却。</p>'+
 '<div class="aid-options">'+["p","d"].map(mode=>{
   const preview=Engine.previewAid(run,fromId,toId,mode);
   const title=mode==="p"?"增加拯救准备":"压制危机压力";
   const effect=mode==="p"?"P+"+n(preview.actualDelta):"D−"+n(preview.actualDelta);
   const detail=preview.available?
     '本次实际'+effect+'，来源援助后剩余'+n(preview.sourceAfter)+'材料。':
     '当前不可使用：'+preview.reason;
   return '<div class="aid-option"><button data-action="aid" data-mode="'+mode+'"'+
     (preview.available?'':' disabled')+'>'+title+' · '+effect+'</button>'+
     '<div class="hint">'+esc(detail)+'</div></div>';
 }).join("")+'</div>'+materialWarning;
}
function updateAidChoices(){
 const source=document.querySelector("#aid-from");
 const target=document.querySelector("#aid-to");
 const preview=document.querySelector("#aid-choice-preview");
 if(!source||!target||!preview||!run)return;
 aidSourceId=source.value;
 aidTargetId=target.value;
 preview.innerHTML=aidChoicesHtml(aidSourceId,aidTargetId);
}
function soulHtml(){
 const running=run.worlds.filter(w=>w.status==="running");
 if(!running.some(w=>w.id===aidSourceId))aidSourceId=running[0]?.id||null;
 if(!running.some(w=>w.id===aidTargetId))
   aidTargetId=running.find(w=>w.id!==aidSourceId)?.id||running[0]?.id||null;
 const options=(selected)=>running.map(w=>
   '<option value="'+w.id+'"'+(w.id===selected?' selected':'')+'>'+
   esc(w.name)+'（资源'+n(w.resource)+'）</option>').join("");
 const echoes=run.echoes.filter(e=>!e.used);
 return '<div class="stack"><section class="panel"><h2>万我同源</h2>'+
 '<p class="muted">比较实际收益再决定是否消耗灵魂。援助不占分身的每日主要行动，但不能给同一世界重复刷新冷却。</p>'+
 '<div class="select-row"><label>来源世界 <select id="aid-from">'+options(aidSourceId)+'</select></label></div>'+
 '<div class="select-row"><label>目标世界 <select id="aid-to">'+options(aidTargetId)+'</select></label></div>'+
 '<div id="aid-choice-preview" aria-live="polite">'+aidChoicesHtml(aidSourceId,aidTargetId)+'</div>'+
 '<p class="hint">闭关分身允许提供资源，但不能参与二人或三人之力。</p></section>'+
 '<section class="panel"><h2>灵魂融合</h2><p class="muted">二人之力第2局解锁；三人之力第3局解锁。当前冷却至第 '+run.fusionNext+' 天。</p>'+
 running.map(w=>{
 const f=Engine.previewFusion(run,w.id);
 const reason=f.available?
   f.kind+'：消耗'+f.apCost+'AP / '+f.soulCost+'灵魂；供力者'+f.donorIds.map(id=>Engine.WORLDS[id].name).join('、')+'未来3日收益−30%':
   '当前不可借力：'+f.reason+(f.apCost?'（需'+f.apCost+'AP / '+f.soulCost+'灵魂）':'');
 return '<div class="soul-row fusion-row"><div><b>'+esc(w.name)+'</b><div class="hint">'+esc(reason)+'</div></div>'+
 '<button data-action="fusion" data-world="'+w.id+'" '+(f.available?'':'disabled')+'>'+
 (f.available?'发动'+esc(f.kind):'条件未满足')+'</button></div>';
 }).join("")+'</section>'+
 '<section class="panel"><h2>世界回响</h2>'+(echoes.length?echoes.map(e=>'<div class="soul-row"><b>'+Engine.WORLDS[e.id].name+' 回响</b><div class="event-actions">'+running.filter(w=>w.id!==e.id).map(w=>'<button data-action="echo" data-from="'+e.id+'" data-world="'+w.id+'">支援'+w.name+'</button>').join("")+'</div></div>').join(""):'<div class="muted">还没有可使用的世界回响。已拯救世界不再参与普通援助。</div>')+'</section>'+interventionHtml(4)+'</div>';
}
function interventionHtml(limit=5){
 const entries=Array.isArray(run.interventions)?run.interventions.slice(-limit).reverse():[];
 if(!entries.length)return "";
 const precise=(value)=>String(Number(value.toFixed(2)));
 const signed=(value)=>value>0?"+"+precise(value):precise(value);
 const changes=(entry)=>entry.changes.flatMap((world)=>{
  const parts=[];
  for(const [key,label] of [["p","拯救准备"],["d","危机压力"],["resource","资源"],["xp","经验"]]){
   if(world.effects[key])parts.push(label+signed(world.effects[key]));
  }
  if(world.strategyFrom!==world.strategyTo){
   parts.push("策略："+(labelStrategies[world.strategyFrom]||world.strategyFrom)+" → "+
     (labelStrategies[world.strategyTo]||world.strategyTo));
  }
  if(world.statusFrom!==world.statusTo)parts.push("世界状态："+world.statusTo);
  if(world.buildAdded>0)parts.push("新增战技"+world.buildAdded+"项");
  if(world.eventResolved)parts.push("重大事件已处理");
  if(world.retreatFrom!==world.retreatTo)parts.push(world.retreatTo?"进入闭关":"退出闭关");
  return parts.length?['<div class="intervention-world"><b>'+esc(world.name)+'</b>：'+
    parts.map(esc).join(" · ")+'</div>']:[];
 }).join("");
 return '<section class="panel intervention-history" aria-label="已结算干预"><h2>你的决定带来了什么</h2>'+
 '<p class="hint">以下是当时真实结算的差额，不是未来天数预测；后续变化仍取决于世界自主行动。</p>'+
 entries.map(entry=>'<article class="intervention-item">'+
   '<div class="row-between"><b>第'+entry.day+'日 · '+esc(entry.title)+'</b>'+
   '<span class="pill">实际已结算</span></div>'+
   '<div class="hint">全局成本：'+
     (entry.apSpent?'AP−'+n(entry.apSpent)+' ':'')+
     (entry.soulSpent?'灵魂−'+n(entry.soulSpent):'')+
     (!entry.apSpent&&!entry.soulSpent?'无AP/灵魂消耗':'')+'</div>'+
   '<div class="intervention-effects">'+changes(entry)+'</div>'+
   (entry.nextAidDay?'<div class="hint">此目标再次援助：第'+entry.nextAidDay+'日起</div>':'')+
   (entry.nextFusionDay?'<div class="hint">灵魂借力冷却至第'+entry.nextFusionDay+'日</div>':'')+
 '</article>').join("")+'</section>';
}
function statsHtml(){
 return '<section class="panel session-stats"><h2>本局行动统计</h2>'+
 '<p class="hint">真实行动次数与防线行动累计额外收益；不计入第二次战利品。</p>'+
 run.worlds.slice(-8).reverse().map(w=>{
  const m=w.metrics||{},a=m.actions||{};
  return '<div class="stats-world"><b>第 '+(w.worldNumber||1)+' 界 · '+esc(w.name)+'</b>'+
   '<div class="muted">成长 '+(a.growth||0)+' · 采集 '+(a.gather||0)+
   ' · 排险 '+(a.fight||0)+' · 探索 '+(a.explore||0)+
   ' · 拯救准备 '+(a.rescue||0)+'</div>'+
   (run.waves?'<div class="muted">防线行动 '+(m.waveCombats||0)+' 场 · 战技进化 '+
    (m.evolutions||0)+' 次 · 额外XP '+n(m.extraXp||0)+
    ' · 额外资源 '+n(m.extraResources||0)+
    ' · 额外减灾 '+n(m.extraDoomReduction||0)+'</div>':'')+
  '</div>';
 }).join("")+'</section>';
}
function collectionHtml() {
 const collection = summarizeEasterEggCollection(run);
 return '<section class="panel" aria-label="本局彩蛋图鉴" data-collection>'+
 '<div class="row-between"><h2>隐藏发现 · 本局彩蛋图鉴</h2><span class="pill">'+collection.found+' / '+collection.total+'</span></div>'+
 '<p class="hint">发现记录属于本局存档；不会增加战力、资源或行动点。未解锁的世界不计入本局收集进度。</p>'+
 (collection.complete?'<p class="pill good">✦ 隐藏称号：三个世界都在摸鱼</p>':'')+
 '<div class="collection-list">'+collection.entries.map(entry=>
 '<article class="collection-entry" data-secret-world="'+esc(entry.worldId)+'" data-discovered="'+entry.found+'">'+
 '<b>'+esc(entry.worldName)+' · '+esc(entry.title)+'</b>'+
 '<p class="hint">'+esc(entry.detail)+'</p></article>'
 ).join('')+'</div>'+
 '<h3>跨世界秘密 · '+summarizeCrossworldSecrets(run).filter(item=>item.found).length+
 ' / '+summarizeCrossworldSecrets(run).length+'</h3>'+
 '<div class="collection-list">'+summarizeCrossworldSecrets(run).map(item=>
 '<article class="collection-entry" data-crossworld-secret="'+esc(item.id)+'" data-discovered="'+item.found+'">'+
 '<b>'+esc(item.title)+'</b><p class="hint">'+esc(item.detail)+'</p></article>'
 ).join('')+'</div></section>';
}
function logsHtml(){
 return collectionHtml()+'<section class="panel"><h2>世界战报</h2><div class="muted">普通行为自动合并，关键危机和突破保留记录。</div>'+
 run.logs.slice(-42).reverse().map(l=>'<div class="log '+esc(l.kind)+'"><b>Day '+l.day+' '+(l.world==="system"?"全局":Engine.WORLDS[l.world]?.name||"全局")+'</b>'+esc(l.text)+'</div>').join("")+'</section>'+interventionHtml(24);
}
function legacyProgressionHtml(){
 const progress=previewLegacyProgress(profile);
 const nodes=progress.nodes.map(node=>{
  let action="";
  if(node.status==="active")action='<span class="legacy-state legacy-state-active">当前启用</span>';
  else if(node.unlocked)action='<button type="button" data-action="equip-legacy" data-legacy-id="'+esc(node.id)+'">启用到下一局</button>';
  else if(node.status==="ready")action='<button type="button" data-action="unlock-legacy" data-legacy-id="'+esc(node.id)+'">永久解锁 · '+node.cost+' 碎片</button>';
  else if(node.status==="insufficient")action='<button type="button" disabled>还差 '+node.shortfall+' 枚碎片</button>';
  else action='<button type="button" disabled>完成第 '+node.minRuns+' 次远征后开放</button>';
  return '<article class="legacy-node" data-legacy-node="'+esc(node.id)+'" data-status="'+node.status+'">'+
   '<div class="legacy-node-head"><strong>'+esc(node.title)+'</strong><span>'+esc(node.branch)+'</span></div>'+
   '<p>'+esc(node.description)+'</p><small>'+esc(node.effectLabel)+' · 解锁 '+node.cost+' 碎片</small>'+action+
  '</article>';
 }).join("");
 const activeName=progress.active?.title||"未启用";
 const timing=run?.active?
  "传承只在下一次新远征开始时生效，不会改变正在进行的本局。":
  "启用后从下一次新远征开始生效。";
 return '<details class="panel legacy-progression" data-legacy-progression'+(legacyTreeOpen?" open":"")+' >'+
  '<summary><span><strong>文明传承</strong><small>'+progress.unlockedCount+'/3 已解锁 · 当前：'+esc(activeName)+'</small></span><span class="pill">展开图谱</span></summary>'+
  '<p class="hint">完成远征获得世界碎片，永久解锁传承。每次远征只能启用一项；可免费重整启用路线，已解锁节点和已花碎片不会回退。</p>'+
  '<div class="legacy-currency"><b>'+n(profile.shards)+'</b><span>可用世界碎片</span></div>'+
  '<div class="legacy-node-list">'+nodes+'</div>'+
  (progress.active?'<button class="legacy-reset" type="button" data-action="reset-legacy">免费重整 · 解除当前传承</button>':'<p class="hint">尚未启用传承。已解锁路线可以随时切换。</p>')+
  '<p class="hint" data-legacy-timing>'+timing+'</p>'+
 '</details>';
}
function profileArchiveHtml(){
 const archive=summarizeProfileSecrets(profile);
 return '<section class="panel" aria-label="跨局收藏" data-profile-archive>'+
 '<div class="row-between"><h2>灵魂收藏 · 永久发现</h2><span class="pill">'+archive.found+' / '+archive.total+'</span></div>'+
 '<p class="hint">跨局保留彩蛋与联动剧情的发现记录；仅在本浏览器的个人存档中保存，不影响每局难度。</p>'+
 (archive.complete?'<p class="pill good">✦ 已解锁永久称号：三界假期协调员</p>':'')+
 '<div class="collection-titles" aria-label="纪念称号选择"><h3>纪念称号</h3>'+
 '<p class="hint">已解锁的称号可以装备在首页展示；没有数值加成。</p>'+
 '<div class="event-actions">'+
 '<button data-action="equip-title" data-title=""'+(!selectedArchiveTitle(profile)?' disabled':'')+'>不展示称号</button>'+
 availableArchiveTitles(profile).map(item=>
 '<button data-action="equip-title" data-title="'+esc(item.id)+'"'+
 (!item.available||profile.selectedTitle===item.id?' disabled':'')+'>'+
 esc(item.label)+(item.available?'':' · 未解锁')+
 (profile.selectedTitle===item.id?' · 已装备':'')+'</button>'
 ).join('')+'</div></div>'+
 '<details class="archive-discoveries"><summary>查看发现记录 <span>'+archive.found+' / '+archive.total+' 已解锁</span></summary>'+
 '<div class="collection-list">'+archive.entries.map(item=>
 '<div class="collection-entry" data-archive-id="'+esc(item.id)+'" data-discovered="'+item.found+'">'+
 '<b>'+esc(item.title)+'</b><span class="hint">'+(item.type==="world"?"世界发现":"跨世界秘密")+'</span></div>'
 ).join('')+'</div></details></section>';
}
function homeHtml(){
 const opening = getOpeningBrief(profile);
 const title = selectedArchiveTitle(profile);
 return '<section class="formal-title" data-formal-title aria-label="游戏主菜单">'+
 '<header class="formal-title-top"><span>✦ 多世界生存冒险</span><span>开发版 V0.2</span></header>'+
 '<div class="formal-title-layout">'+
 '<div class="formal-title-art" role="img" aria-label="灵灾、废土和兽潮三个像素世界，修行者在世界交界处守望">'+
 '<div class="formal-title-worlds" aria-hidden="true">'+
 '<div class="formal-world formal-world-lingzai"><span>灵灾</span></div>'+
 '<div class="formal-world formal-world-zombie"><span>废土</span></div>'+
 '<div class="formal-world formal-world-beast"><span>兽潮</span></div></div>'+
 '<div class="formal-title-character" aria-hidden="true"></div>'+
 '<div class="formal-title-logo"><small>一人三界 · 共守黎明</small>'+
 '<h1>同时穿越</h1><p>末日模拟器</p></div></div>'+
 '<div class="formal-title-menu">'+
 '<p class="formal-title-tagline">世界在变化，下一步由你决定。</p>'+
 '<p class="formal-title-summary">观察分身、应对危机、收集资源，守护逐渐重建的家园。</p>'+
 (title?'<p class="pill good" data-equipped-title>✦ '+esc(title)+'</p>':'')+
 '<div class="hero-actions" role="group" aria-label="主菜单操作">'+
 (run?'<button class="btn" data-action="continue" data-formal-title-primary>▶ '+(run.active?(isActionRun()?'继续冒险':'继续第 '+run.day+' 日'):'查看本局结局')+'</button>':
  profile.runCount===0?
  '<button class="btn" data-action="new-run" data-onboarding="focus" data-formal-title-primary>▶ 开始冒险</button>':
  '<button class="btn" data-action="new-run" data-formal-title-primary>▶ 开始第 '+(profile.runCount+1)+' 次远征</button>')+
 (run?'<button class="btn-soft" data-action="new-run">重新开启</button>':'')+
 '</div>'+
 '<nav class="formal-title-utility" aria-label="游戏帮助与设置">'+
 '<button data-action="open-help">? 玩法帮助</button>'+
 '<button data-action="open-settings">⚙ 设置与本机数据</button></nav>'+
 '<p class="formal-title-save">进度保存在当前设备 · 可在设置中管理</p>'+
 '</div></div></section>'+
 '<section class="panel how-to-play" data-home-guide><h2>你的第一段冒险</h2>'+
 '<div class="how-steps">'+
 ((actionPreview||isActionRun())?'<div><b>01 · 出发</b><p>开启一段冒险。</p></div><div><b>02 · 冒险</b><p>分身自主探索与战斗。</p></div><div><b>03 · 成长</b><p>关键事件与战技由你决定。</p></div></div>':'<div><b>01 · 观察</b><p>分身自动探索和成长，世界不会静止。</p></div>'+
 '<div><b>02 · 决策</b><p>危机出现时暂停，选择救援或积蓄力量。</p></div>'+
 '<div><b>03 · 重建</b><p>积累准备和资源，让下一次行动更有把握。</p></div></div>'+
 '<p class="hint">'+esc(opening.automatic)+' '+esc(opening.playerRole)+'</p>')+
  (profile.runCount===0?'<p class="hint home-first-run">从一个世界开始。成功救援后，分身穿越新世界，并逐步增加同时经营的世界数量。</p>':'')+
 '</section>'+
 '<section class="panel progression-panel"><div class="row-between"><h2>旅程档案</h2><span class="eyebrow">本机进度</span></div>'+
 '<div class="progress-summary"><div><strong>'+profile.runCount+'</strong><span>完成远征</span></div>'+
 '<div><strong>'+profile.shards+'</strong><span>世界碎片</span></div>'+
 '<div><strong>'+Math.min(3,1+profile.worldsSaved)+'</strong><span>并行世界名额</span></div></div>'+
 '<p class="hint">累计成功拯救 '+profile.worldsSaved+' 个世界；每次成功救援都会开启新的穿越。</p>'+
 '<details class="advanced-settings"><summary>进阶设置 · 防线行动</summary>'+
 '<label class="experiment-toggle"><input id="waves-enabled" type="checkbox" checked /> 启用三波防线行动与战技构筑</label></details></section>'+
 legacyProgressionHtml()+profileArchiveHtml()+'<p id="toast" class="notice" role="status" hidden></p><p class="hint footnote">开发中版本 · 进度仅保存在当前浏览器</p>';
}
function inQuickStart(){
 return Boolean(
  run?.onboardingFocus && run.active && run.day<9 &&
  (run.worldsSavedThisRun||0)===0 && activeWorlds().length===1
 );
}
/**
 * Interrupt only when a decision becomes newly actionable. A dismissed but
 * unresolved choice may still follow the engine's documented automatic
 * outcome if the player explicitly resumes the simulation.
 */
function resetDayClock(now=performance.now()) {
 tickStarted=now;
 tickHeldMs=0;
}
function pauseDayClock(now=performance.now()) {
 if(!run?.paused)tickHeldMs=Math.max(0,Math.min(
  (TEMPOS[run.speed]||TEMPOS[1])-1,now-tickStarted
 ));
 tickStarted=now;
}
function resumeDayClock(now=performance.now()) {
 tickStarted=now-tickHeldMs;
 tickHeldMs=0;
}
/** Updates only the decorative HUD: no game days, payments or RNG. */
function updateDayClock(now=performance.now()) {
 if(!run||tab!=="scene"||isActionRun())return;
 const stage=app.querySelector("[data-game-stage]");
 if(!stage)return;
 const elapsed=run.paused?tickHeldMs:Math.max(0,now-tickStarted);
 const {percent,phase,label}=readDayProgress(elapsed,run.speed);
 const track=stage.querySelector(".stage-time-progress");
 const fill=track?.querySelector(".stage-time-fill");
 if(track) {
  track.setAttribute("aria-valuenow",String(percent));
  track.setAttribute("aria-valuetext",label+" · "+percent+"%");
 }
 if(fill)fill.style.width=percent+"%";
 const state=stage.querySelector("[data-stage-time-label]");
 if(state)state.textContent=label+" · "+(run.paused?"已暂停":"自动进行中");
 const window=stage.querySelector(".stage-window");
 if(window){window.dataset.timePhase=phase;window.dataset.dayProgress=String(percent);}
}
function pauseForDecision(existingKeys = new Set()) {
 if(!session.isOwner || !run?.active)return false;
 const decision=nextNewDecision(run,existingKeys);
 if(!decision)return false;
 run.paused=true;
 tickStarted=performance.now();
 // Classic debug mode keeps its existing inline decision board, but still
 // pauses time. Normal play always opens the actual choice drawer.
 if(tab==="scene" || !isDebug){
  tab="scene";infoPage="";scenePanel="event";
  if(!inQuickStart()||decision.worldId==="lingzai")sceneWorldId=decision.worldId;
 }
 return true;
}
function quickStartHtml(){
 const phase=run.day<=4?"观察分身每天的自主成长。点击「继续模拟」，或在调试模式按天推进。":
   run.day<=6?"留意等级与救援准备的变化，战技觉醒后也可以主动选择能力。":
   "你已经体验了几次行动与结算。成功救援会开启下一个世界，逐步扩展多世界营地。";
 return '<section class="panel onboarding-card" data-onboarding-guide="focus" aria-label="快速开局引导">'+
   '<div class="row-between"><strong>第一幕 · 灵脉守护</strong><span class="pill">入门 '+run.day+' / 8</span></div>'+
   '<p>'+phase+'</p>'+
   '<p class="hint">当前聚焦首个世界。成功救援后才会开启下一个世界；最多同时经营 3 个世界。</p>'+
   '<p class="hint">P 是救援准备（越高越接近目标）；D 是危机压力（达到100会失守）；AP 用于关键支援。</p>'+
   '<button class="btn-soft" data-action="show-all-worlds">立即进入深入模式 · 查看已解锁世界</button>'+
   '</section>';
}

function worldOverviewHtml(w) {
 const info=Engine.info(run,w);
 const guide=getWorldGuidance(run,w,Engine);
 const risk=w.status!=="running"?worldStatus(w):w.d>=75?"高危 · 尽快关注":w.d>=50?"风险上升":"持续推进";
 const ageDay=Math.max(1,(w.status==="running"?run.day:(w.endDay||run.day))-(w.bornDay||1)+1);
 const arriving=(w.bornDay||1)>run.day;
 const timeLabel=arriving?"明日抵达":w.status==="running"?"世界第"+ageDay+"天 · 救援期限剩余"+Math.max(0,w.deadline-run.day+1)+"天":"世界存续"+ageDay+"天";
 return '<article class="world-brief world-'+esc(w.id)+'" data-world-overview="'+esc(w.id)+'">'+
 '<div class="brief-scene" aria-hidden="true"></div>'+
 '<div class="brief-head"><div><span class="eyebrow">第 '+String(w.worldNumber||1).padStart(2,"0")+' 个世界</span>'+
 '<h3>'+esc(w.name)+'</h3></div><span class="pill '+pill(w.status)+'">'+risk+'</span></div>'+
 '<p class="brief-time hint">'+timeLabel+'</p>'+
 '<div class="brief-progress"><div class="bar-head"><span>救援准备</span><b>'+n(w.p)+'%</b></div>'+
 '<div class="progress-track"><div class="progress-fill p" style="width:'+Math.max(0,Math.min(100,w.p))+'%"></div></div>'+
 '<div class="bar-head"><span>危机压力</span><b>'+n(w.d)+'%</b></div>'+
 '<div class="progress-track"><div class="progress-fill d" style="width:'+Math.max(0,Math.min(100,w.d))+'%"></div></div></div>'+
 '<p class="brief-activity">今天：'+esc(w.action)+'</p>'+
 '<p class="brief-goal">当前目标：'+esc(w.status==="running"?info.goal:worldStatus(w))+'</p>'+ 
 '<p class="brief-advice hint">'+esc(guide?.headline||'')+'</p>'+
 '<details class="world-fold"'+(new URLSearchParams(location.search).has("debug")?' open':'')+'><summary>展开策略、世界档案与防线记录</summary>'+worldHtml(w)+'</details></article>';
}

function playerGuideHtml() {
 const tutorial = getTutorialGuidance(run, { seenIds:[...tutorialSeen], skipped:tutorialSkipped });
 const current = tutorial.current;
 return '<section class="panel player-guide" aria-label="玩法说明与引导" data-player-guidance>'+
  '<div class="row-between"><strong>生存手册</strong><span class="pill">随时可查看</span></div>'+
  (current ? '<div class="guide-tip" data-guide-tip><b>'+esc(current.title)+'</b><p>'+esc(current.text)+'</p>'+
   '<p class="hint">'+esc(current.actionHint)+'</p><div class="event-actions">'+
   '<button data-action="guide-seen">明白了</button><button data-action="guide-skip">暂时跳过</button></div></div>' :
   '<p class="hint">当前没有需要提示的新内容。你仍可查看全部玩法说明。</p>')+
  '<details class="guide-reference"><summary>查看全部玩法说明</summary>'+
  tutorial.steps.map(step => '<section class="hint"><b>'+esc(step.title)+'</b><p>'+esc(step.text)+'</p></section>').join('')+
  '</details>'+
  (tutorialSkipped ? '<button data-action="guide-resume">恢复教学提示</button>' : '')+
  '</section>';
}
function outcomeGuidanceHtml() {
 const outcome=getOutcomeGuidance(run,profile,Engine);
 if(!outcome)return '';
 return '<section class="panel outcome-guidance" aria-label="结算解释" data-outcome-guidance><h2>本局复盘 · 为什么会这样</h2>'+
  '<p class="hint">'+esc(outcome.summary)+'</p>'+
  outcome.worlds.map(w => '<section class="outcome-world"><h3>'+esc(w.name)+' · '+esc(w.result)+'</h3>'+
   '<p>'+esc(w.mainFactor)+'</p>'+
   w.observedGaps.map(g=>'<p class="hint">'+esc(g)+'</p>').join('')+
   '<p><b>下一局建议：</b>'+esc(w.nextTry[0]||'复盘本局行动记录。')+'</p></section>').join('')+
  '</section>';
}

function decisionQueueHtml(worlds=run.worlds) {
 const pending=worlds.filter(w=>w.status==="running"&&(w.pendingEvent?.state==="active"||w.build?.pending));
 const entries=pending.flatMap(w=>[
 ...(w.pendingEvent?.state==="active"?[eventHtml(w)]:[]),
 ...(w.build?.pending?[buildHtml(w)]:[])
 ]);
 return '<section class="decision-board" aria-label="当前需要处理的事情" data-decision-board>'+
 '<div class="section-banner"><div><span class="eyebrow">营地告示板</span><h2>现在需要留意</h2></div>'+
 '<span class="section-hint">'+(entries.length?entries.length+' 项可主动处理':'暂无必须处理的选择')+'</span></div>'+
 (entries.length?entries.join(''):'<div class="panel no-decisions"><b>分身正在自主行动</b>'+
 '<p>无需每天手动操作。可以继续模拟，展开世界档案调整策略，或前往「调度」提供跨界援助。</p></div>')+
 (inQuickStart()?'':crisisHtml())+'</section>';
}
function partyHtml() {
 return '<div class="stack party-page"><div class="section-banner"><div><span class="eyebrow">远征队伍</span><h2>分身与防线</h2></div></div>'+
 '<section class="panel"><p class="muted">各世界分身独立成长，自动搜集物资与战斗。战技随行动觉醒，无需手动攻击。</p></section>'+
 activeWorlds().map(w=>{
 const info=Engine.info(run,w);
 const powers=[...(w.build?.attack||[]),...(w.build?.support||[])];
 return '<section class="panel party-card world-'+esc(w.id)+'" data-party-world="'+esc(w.id)+'">'+
 '<div class="party-head"><span class="party-avatar" aria-hidden="true"></span><div>'+
 '<h3>'+esc(w.name)+' · Lv'+w.level+'</h3><p class="muted">'+esc(info.stage)+' · '+worldStatus(w)+'</p></div></div>'+
 '<p class="party-equipment"><b>已装备战技</b>　'+(powers.length?
 powers.map(p=>esc(Engine.POWERS[w.id]?.find(item=>item.id===p.id)?.name||p.id)+' Lv'+p.lv).join(' / '):'尚未觉醒')+'</p>'+
 (getWorldBlessings(run,w)!==undefined?'<section data-owned-blessings><b>已获祝福'+(run.blessingMode===BLESSING_MODE_V3?' '+getWorldBlessings(run,w).length+'/'+blessingLimit(run.blessingMode):'')+'</b>'+getWorldBlessings(run,w).map(id=>'<p><b>'+esc(blessingById(id).name)+'</b> · '+esc(blessingById(id).detail)+'</p>').join("")+activeBlessingCombos(getWorldBlessings(run,w)).map(c=>'<p class="success-text"><b>联动：'+esc(c.name)+'</b> · '+esc(c.detail)+'</p>').join("")+'</section>':'')+
 (w.build?.evolved?'<p class="pill good">已进化：'+esc(w.build.evolutionName)+'</p>':'')+
 (run.waves&&w.lastCombat?combatHtml(w.lastCombat):'<p class="hint">暂无防线记录，分身会自主应战。</p>')+
 '</section>';
 }).join('')+'</div>';
}


function tacticalPanelHtml(world) {
 const preview=Engine.previewTactic(run,world.id);
 const combat=world.lastCombat?.day===run.day-1?world.lastCombat?.tactic:null;
 return '<section class="stage-tactic-card" data-tactical-support data-state="'+
   (preview.armed?'armed':preview.available?'ready':'unavailable')+'">'+
   '<strong>'+esc(world.name)+' · 集中火力</strong>'+
   '<div class="stage-tactic-numbers" aria-label="战术消耗与收益上限">'+
   '<span>AP −'+preview.apCost+'</span><span>每波击退最多 +'+preview.wavePower+
   '</span><span>危机最多 −'+n(preview.dangerCap)+'</span></div>'+
   '<p class="hint">下次自动排险时生效，按实际新增击退结算。若世界提前结束，不返还 AP。</p>'+
   (preview.available?
    '<button class="btn" data-action="tactic" data-world="'+esc(world.id)+'">投入 '+preview.apCost+' AP · 准备集中火力</button>':
    '<p data-tactical-hint role="status">'+esc(preview.reason)+'</p>')+
   (combat?'<p data-tactical-receipt>上次实得：击退 +'+combat.extraDefeated+
    ' · 危机 −'+n(combat.dangerRelief)+'</p>':'')+
   '</section>';
}
function combatNextStepHtml(world) {
 const next=getCombatNextStep(run,world,Engine.previewTactic(run,world.id));
 if(!next)return "";
 return '<section class="stage-combat-followup" data-combat-followup data-next-panel="'+
   next.panel+'">'+
   '<div class="stage-combat-followup-copy"><strong>战后下一步</strong>'+
   '<p>'+esc(next.description)+'</p>'+
   (next.impact?'<small data-combat-impact>本场支援实得：击退 +'+
     n(next.impact.extraDefeated)+' · 危机缓解 '+n(next.impact.dangerRelief)+'</small>':'')+
   '</div><button type="button" data-action="scene-panel" data-panel="'+
   next.panel+'">'+esc(next.label)+'</button></section>';
}
function recentWorldHistoryHtml(){
 const ended=run.worlds.filter((world)=>world.status!=="running").slice(-5).reverse();
 if(!ended.length)return "";
 return '<section class="panel world-history"><h3>最近穿越记录</h3>'+
  ended.map((world)=>'<div class="row-between"><span>第'+(world.worldNumber||1)+'界 · '+esc(world.name)+'</span>'+
   '<span class="pill '+pill(world.status)+'">'+worldStatus(world)+'</span></div>'+
   (world.endReason?'<p class="hint">'+esc(world.endReason)+'</p>':'')).join('')+'</section>';
}
function resetEncounterInput() {
 encounterPointerId=null;
 encounterVector={x:0,y:0};
 encounterKeys.clear();
 app.querySelector("[data-encounter-knob]")?.style.setProperty(
  "transform","translate(0px, 0px)"
 );
}
function stopEncounterLoop() {
 if(encounterFrameId)cancelAnimationFrame(encounterFrameId);
 encounterFrameId=0;
 encounterLastFrame=null;
}
function restoreEncounterBattle() {
 const pending=run?.pendingEncounter;
 if(!pending){encounterBattle=null;return {ok:true};}
 const restored=replaySortieProgress(
  pending.seed,pending.danger,pending.actions,pending.forgeLevel,pending.missionId,
  "auto",pending.combatLevel??1,pending.skillLevels,pending.blessings
 );
 if(!restored.ok)return restored;
 encounterBattle=restored.battle;
 return {ok:true,battle:encounterBattle};
}
function moveEncounterPointer(event) {
 const joystick=app.querySelector("[data-encounter-joystick]");
 const knob=app.querySelector("[data-encounter-knob]");
 if(!joystick||!knob)return;
 const rect=joystick.getBoundingClientRect();
 const dx=event.clientX-rect.left-rect.width/2;
 const dy=event.clientY-rect.top-rect.height/2;
 const length=Math.hypot(dx,dy);
 const maxDistance=Math.max(1,rect.width*.3);
 const ratio=Math.min(1,length/maxDistance);
 encounterVector=length?{x:dx/length*ratio,y:dy/length*ratio}:{x:0,y:0};
 knob.style.transform="translate("+
  (encounterVector.x*maxDistance).toFixed(0)+"px, "+
  (encounterVector.y*maxDistance).toFixed(0)+"px)";
}
function encounterInput() {
 let x=encounterVector.x,y=encounterVector.y;
 if(encounterKeys.has("ArrowLeft")||encounterKeys.has("a"))x-=1;
 if(encounterKeys.has("ArrowRight")||encounterKeys.has("d"))x+=1;
 if(encounterKeys.has("ArrowUp")||encounterKeys.has("w"))y-=1;
 if(encounterKeys.has("ArrowDown")||encounterKeys.has("s"))y+=1;
 const length=Math.hypot(x,y);
 if(length>1){x/=length;y/=length;}
 return {x,y};
}
function encounterSkillLabel(battle) {
 const name=battle.skillId==="rune"?"聚灵阵纹":battle.skillId==="thunder"?"驭雷符":"等待觉醒";
 return battle.skillLevels?.[battle.skillId]===2?name+" Lv2":name;
}
function encounterHtml() {
 const pending=run.pendingEncounter;
 const battle=encounterBattle;
 if(!pending||!battle)return "";
 const remaining=Math.max(0,Math.ceil((DURATION_TICKS-battle.tick)/60));
 const automatic=isAutoEncounter(run);
 const skillChoice=battle.skillChoicePending&&!automatic;
 const missionView=getEncounterMissionView(battle.mission,battle.tick,SORTIE.mission.rewardStones);
 const missionId=battle.mission?.id==="salvage"?"salvage":"safe";
 const powerName=encounterSkillLabel(battle);
 return '<main class="encounter-screen" data-mission="'+missionId+'" data-encounter-screen aria-label="灵灾实时遭遇">'+
  '<header class="encounter-top"><div><small>'+(automatic?"分身自主排险 · "+AUTO_ENCOUNTER_SPEED+"×":"本源意识 · 正式世界遭遇")+'</small><strong>灵灾 · 第'+pending.day+'日排险</strong></div>'+
  '<span class="encounter-state">'+(run.paused?(skillChoice?"战技选择":"战斗暂停"):(automatic?"自动战斗":"意识接管"))+'</span></header>'+
  '<section class="encounter-hud" aria-label="战斗状态">'+
  '<div><small>生命</small><b data-encounter-hp>'+battle.hero.hp+'/'+battle.maxHp+'</b></div>'+
  '<div><small>剩余</small><b data-encounter-time>'+remaining+'秒</b></div>'+
  '<div><small>击退</small><b data-encounter-defeated>'+battle.defeated+'</b></div>'+
  '<div><small>碎片</small><b data-encounter-shards>'+battle.collectedShards+'</b></div>'+
  '<div class="encounter-skill"><small>战技</small><b data-encounter-skill>'+esc(powerName)+'</b></div></section>'+
  (battle.blessings?.length?'<p class="encounter-footnote" data-battle-blessings>祝福：'+esc(battle.blessings.map(id=>blessingById(id).name).join(" · "))+'</p>':"")+
  (missionView?'<section class="encounter-objective" data-state="'+missionView.state+'" data-encounter-objective aria-label="险地回收进度">'+
   '<span data-encounter-objective-label>'+esc(missionView.label)+'</span>'+
   '<div class="encounter-objective-track"><i data-encounter-objective-fill style="width:'+missionView.progress+'%"></i></div></section>':"")+
  '<section class="encounter-field" aria-label="灵灾战场">'+
  '<canvas width="320" height="448" data-encounter-canvas role="img" aria-label="'+(automatic?"灵灾战场：分身自主移动和攻击":"灵灾战场：分身自动攻击，玩家控制走位")+'"></canvas>'+
  '<div class="encounter-controls">'+
  (automatic?'<span></span>':'<div class="encounter-joystick" data-encounter-joystick role="group" aria-label="移动摇杆" aria-describedby="encounter-control-hint">'+
  '<span data-encounter-knob></span></div>')+
  '<div class="encounter-buttons">'+
  (pending.error?'<small class="encounter-error" role="alert">'+esc(pending.error)+'</small>':"")+
  (battle.outcome!=="running"?'<button data-action="encounter-settle">重试结算</button>':
   '<button data-action="encounter-toggle">'+(run.paused?"继续战斗":"暂停战斗")+'</button>')+
  (!automatic&&battle.outcome==="running"?'<button data-action="encounter-ai-handoff">交还 AI</button>':'')+
  (!automatic&&battle.outcome==="running"?'<button data-action="encounter-retreat">'+(missionView?.canBankObjective?"撤离 · +"+SORTIE.mission.rewardStones+"灵石":"撤离")+'</button>':'')+
  '<small id="encounter-control-hint">'+(automatic?"自主走位 · 自动攻击 · 自动战技":"自动攻击 · 拖动走位 · 松手停止")+'</small></div></div></section>'+
  '<p class="encounter-footnote">战斗期间世界日期暂停；结束后灵灾排险与其他世界本日行动只结算一次。</p>'+
  (skillChoice?'<div class="encounter-choice" role="presentation"><section role="dialog" aria-modal="true" aria-labelledby="encounter-choice-title">'+
   '<small>战斗暂停 · 第'+remaining+'秒</small><h2 id="encounter-choice-title">战技觉醒</h2>'+
   '<p>选择本场携带的战技。普通攻击仍会自动进行。</p>'+
   '<button data-action="encounter-skill" data-skill="thunder"><b>驭雷符</b><small>自动索敌雷击，偏进攻</small></button>'+
   '<button data-action="encounter-skill" data-skill="rune"><b>聚灵阵纹</b><small>每轮护盾抵挡'+(battle.skillLevels?.rune===2?2:1)+'次伤害，偏防御</small></button>'+
   '</section></div>':"")+
  '</main>';
}
function encounterAidHtml(){
 const view=getEncounterAidView(run);
 if(!view)return "";
 const heading='<div class="encounter-result-heading" data-encounter-aid><strong>灵石用途</strong><p>当前储备 '+n(view.resource)+' 灵石 · 可留作自身救援</p>';
 if(!view.targets.length)return heading+'<p class="hint">成功救援开启其他世界后，可提供跨界援助。</p></div>';
 return heading+view.targets.map(target=>{
  const effects=target.available.map(option=>(option.mode==="p"?"救援准备 +":"危机压力 −")+n(option.actualDelta)+"%").join(" / ");
  return '<div class="aid-option" data-encounter-aid-target="'+esc(target.id)+'"><b>'+esc(target.name)+'</b>'+
   (target.available.length?
    '<p class="hint">'+esc(effects)+' · 消耗 '+n(target.resourceCost)+' 灵石、'+n(target.apCost)+' AP、'+n(target.soulCost)+' 灵魂</p>'+
    '<p class="hint">援助后剩余 '+n(target.sourceAfter)+' 灵石'+(target.jeopardizesSourceFinale?' · 可能延后自身救援':'')+'</p>'+
    '<button class="btn-soft" data-action="result-aid" data-world="'+esc(target.id)+'">预览援助</button>':
    '<p class="hint">'+esc(target.reason)+'</p>')+'</div>';
 }).join("")+'</div>';
}
function encounterResultHtml() {
 const result=run?.lastEncounter;
 if(!result)return '<p class="hint">暂无已结算的实时遭遇。</p>';
 const battle=result.battle||{};
 const worlds=Array.isArray(result.worlds)?result.worlds:[];
 const ling=worlds.find(world=>world.id==="lingzai"&&world.actionId==="fight");
 const missionResult=getEncounterMissionResult(battle);
 return '<section class="encounter-result">'+
  '<div class="encounter-result-heading"><small>灵灾 · 第'+result.day+'日</small>'+
  '<h3>'+(battle.outcome==="won"?"排险完成":battle.outcome==="retreated"?"分身已撤离":"分身倒下")+'</h3>'+
  '<p>击退 '+n(battle.defeated)+' · 受伤 '+n(battle.hurt)+' · 回收碎片 '+n(battle.collectedShards)+'</p></div>'+
  (missionResult?'<p class="encounter-objective-result" data-state="'+missionResult.state+'">'+esc(missionResult.label)+'</p>':"")+
  '<div class="encounter-result-gains"><span>灵石 <b>+'+n(battle.stones)+'</b></span>'+
  '<span>经验 <b>+'+n(battle.experience)+'</b></span>'+
  '<span>救援准备 <b>+'+n(battle.progress)+'%</b></span></div>'+
  (ling?'<p>灵灾世界：资源 '+(ling.resourceDelta>=0?"+":"")+n(ling.resourceDelta)+
   ' · 危机 '+(ling.dDelta>=0?"+":"")+n(ling.dDelta)+'%</p>':"")+
  encounterAidHtml()+
  '<p class="hint">第'+result.nextDay+'日已开启。其他世界也已完成本日唯一一次行动。</p>'+
  '<div class="encounter-world-deltas">'+worlds.filter(world=>world.id!=="lingzai").map(world=>
   '<div><b>'+esc(Engine.WORLDS[world.id]?.name||world.id)+'</b><span>资源 '+(world.resourceDelta>=0?"+":"")+n(world.resourceDelta)+
   ' · 危机 '+(world.dDelta>=0?"+":"")+n(world.dDelta)+'%</span></div>').join("")+'</div></section>';
}
function startEncounterLoop() {
 const automatic=isAutoEncounter(run);
 if(encounterFrameId||!run?.pendingEncounter||(!automatic&&run.pendingEncounter.controller!=="player")||
  commandBusy||run.paused||document.hidden||!session.isOwner||!encounterBattle||
  encounterBattle.outcome!=="running"||(!automatic&&encounterBattle.skillChoicePending)||saveError)return;
 const ownedSkills=automatic?getOwnedAutoEncounterSkills(Engine.byId(run,"lingzai")?.build):[];
 const frame=(now)=>{
  encounterFrameId=0;
  if(!run?.pendingEncounter||(!isAutoEncounter(run)&&run.pendingEncounter.controller!=="player")||
   commandBusy||run.paused||document.hidden||!session.isOwner||saveError)return;
  if(encounterLastFrame===null)encounterLastFrame=now;
  const elapsed=Math.min(50,Math.max(0,now-encounterLastFrame));
  encounterLastFrame=now;
  if(automatic){
   try{advanceAutoEncounter(encounterBattle,run.pendingEncounter.actions,elapsed,ownedSkills);}
   catch(error){run.paused=true;run.pendingEncounter.error=String(error.message||error);stopEncounterLoop();queueSave();render();return;}
  }else advanceSortie(encounterBattle,encounterInput(),elapsed,(_battle,input)=>{
   run.pendingEncounter.actions.push(["tick",input.x,input.y]);
  });
  const canvas=app.querySelector("[data-encounter-canvas]");
  if(canvas)drawSortie(canvas,encounterBattle);
  const hp=app.querySelector("[data-encounter-hp]");
  const time=app.querySelector("[data-encounter-time]");
  const defeated=app.querySelector("[data-encounter-defeated]");
  const shards=app.querySelector("[data-encounter-shards]");
  if(hp)hp.textContent=encounterBattle.hero.hp+"/"+encounterBattle.maxHp;
  if(time)time.textContent=Math.max(0,Math.ceil((DURATION_TICKS-encounterBattle.tick)/60))+"秒";
  if(defeated)defeated.textContent=String(encounterBattle.defeated);
  if(shards)shards.textContent=String(encounterBattle.collectedShards);
  const skill=app.querySelector("[data-encounter-skill]");
  if(automatic&&skill)skill.textContent=encounterSkillLabel(encounterBattle);
  const missionView=getEncounterMissionView(encounterBattle.mission,encounterBattle.tick,SORTIE.mission.rewardStones);
  const objective=app.querySelector("[data-encounter-objective]");
  if(objective&&missionView){
   objective.dataset.state=missionView.state;
   const label=objective.querySelector("[data-encounter-objective-label]");
   const fill=objective.querySelector("[data-encounter-objective-fill]");
   if(label)label.textContent=missionView.label;
   if(fill)fill.style.width=missionView.progress+"%";
  }
  const retreatButton=app.querySelector('[data-action="encounter-retreat"]');
  if(retreatButton)retreatButton.textContent=missionView?.canBankObjective?
   "撤离 · +"+SORTIE.mission.rewardStones+"灵石":"撤离";
  const handoffButton=app.querySelector('[data-action="encounter-ai-handoff"]');
  if(handoffButton)handoffButton.textContent=
   encounterBattle.mission?.id==="salvage"&&encounterBattle.mission.status!=="completed"?
    "交还 AI（放弃回收）":"交还 AI";
  if(!automatic&&encounterBattle.skillChoicePending){
   stopEncounterLoop();
   run.paused=true;
   resetEncounterInput();
   queueSave();
   render();
   return;
  }
  if(encounterBattle.outcome!=="running"){
   stopEncounterLoop();
   void commitEncounterResult();
   return;
  }
  if(now-encounterLastSaveAt>=1000){
   encounterLastSaveAt=now;
   queueSave();
  }
  encounterFrameId=requestAnimationFrame(frame);
 };
 encounterFrameId=requestAnimationFrame(frame);
}
async function commitEncounterResult(alreadyBusy=false) {
 if(!session.isOwner||saveError||!run?.pendingEncounter||(commandBusy&&!alreadyBusy))return;
 commandBusy=true;
 stopEncounterLoop();
 resetEncounterInput();
 const autoContinue=!isActionRun()&&isAutoEncounter(run)&&!run.paused;
 const previousKeys=new Set(pendingDecisions(run).map(item=>item.key));
 const pendingId=run.pendingEncounter.id;
 const dailyBefore=captureDailyActionStart(run);
 const result=Engine.settleEncounter(run,{sortieId:pendingId});
 if(!result.ok){
  stopAdventure("manual");run.paused=true;
  if(run.pendingEncounter.controller==="ai"&&!isAutoEncounter(run))run.pendingEncounter.controller="player";
  run.pendingEncounter.error=result.error;
  queueSave();
  commandBusy=false;
  render();
  report(result.error||"战斗结算失败，请保留当前存档");
  return;
 }
 const nextRun=result.run;
 if(isActionRun())nextRun.paused=true;
 let nextProfile=profileForRun(nextRun,profile);
 if(nextRun.result&&!nextRun.rewarded){
  nextRun.rewarded=true;nextProfile.runCount++;nextProfile.shards+=nextRun.result.shards;
 }
 // Publish the candidate only after RunState and ProfileState commit together.
 encounterCommitPending=true;
 try{
  await saveRepository.enqueueSave(nextRun,nextProfile);
  const allowResume=autoContinue&&!run.paused;
  run=nextRun;profile=nextProfile;encounterBattle=null;
  dailyActionReceipt=settleDailyActionFeedback(dailyBefore,run);
  saveError=false;
  tab="scene";infoPage="";sceneWorldId="lingzai";
  if(isActionRun())finishAdventureAction(result.receipt.battle.outcome);
  const interrupted=pauseForDecision(previousKeys);
  if(!interrupted){
   if(isActionRun())scenePanel="";
   else if(allowResume&&nextRun.active&&result.receipt.battle.outcome==="won"&&session.isOwner&&!document.hidden){
    run.paused=false;scenePanel="";resetDayClock();
   }else scenePanel="encounter-result";
  }
 }catch(error){
  stopAdventure("manual");saveError=true;run.paused=true;
  if(run.pendingEncounter.controller==="ai"&&!isAutoEncounter(run))run.pendingEncounter.controller="player";
  console.error("存档失败",error);
 }finally{
  encounterCommitPending=false;commandBusy=false;render();
 }
}
async function runEncounterWithAI() {
 if(!session.isOwner||commandBusy||!run?.pendingEncounter||
  run.pendingEncounter.controller!=="ai")return;
 commandBusy=true;
 stopEncounterLoop();
 resetEncounterInput();
 try{
  await queueSave();
  if(saveError)throw new Error("正式存档写入失败，AI托管已暂停");
  if(!encounterBattle){
   const restored=restoreEncounterBattle();
   if(!restored.ok)throw new Error(restored.error);
  }
  const pending=run.pendingEncounter;
  let guard=0;
  while(encounterBattle.outcome==="running"&&guard<DURATION_TICKS+2){
   const decision=getAutonomousEncounterDecision(encounterBattle);
   if(decision.skillId){
    const selected=chooseSortieSkill(encounterBattle,decision.skillId);
    if(!selected.ok)throw new Error(selected.error);
    pending.actions.push(["skill",decision.skillId]);
   }else{
    stepSortie(encounterBattle,decision.input);
    pending.actions.push(["tick",decision.input.x,decision.input.y]);
   }
   guard++;
  }
  if(encounterBattle.outcome==="running"||encounterBattle.skillChoicePending)
   throw new Error("AI遭遇未能在规定时长内结束");
  await commitEncounterResult(true);
 }catch(error){
  run.paused=true;
  if(run.pendingEncounter?.controller==="ai"){
   run.pendingEncounter.controller="player";
   run.pendingEncounter.error=error?.message||"AI托管遭遇失败";
  }
  queueSave();
  commandBusy=false;
  render();
  report(error?.message||"AI托管遭遇失败");
 }
}
function chooseEncounterController(mode) {
 if(!run?.pendingEncounter||commandBusy||!session.isOwner)return;
 const selected=Engine.setEncounterMode(run,mode);
 if(!selected.ok){report(selected.error);return;}
 scenePanel="";
 if(mode==="ai"){
  queueSave();
  render();
  void runEncounterWithAI();
  return;
 }
 const restored=restoreEncounterBattle();
 if(!restored.ok){
  run.paused=true;queueSave();render();report(restored.error);return;
 }
 tab="scene";scenePanel="";infoPage="";sceneWorldId="lingzai";
 encounterLastSaveAt=performance.now();
 queueSave();
 render();
 startEncounterLoop();
}
function beginEncounterBeforeStep() {
 if(!run?.active||run.pendingEncounter)return Boolean(run?.pendingEncounter);
 const preview=Engine.previewNextAction(run,"lingzai");
 if(!preview.ok||preview.actionId!=="fight"||preview.status!=="running"||
  preview.pendingEvent||preview.pendingBuild)return false;
 const started=Engine.beginEncounter(run,"lingzai");
 if(!started.ok)return false;
 tab="scene";infoPage="";sceneWorldId="lingzai";
 if(run.autoAdvance===true){
  const mission=Engine.setEncounterMission(run,"safe");
  const mode=mission.ok?Engine.setEncounterMode(run,"ai"):mission;
  if(mode.ok){
   scenePanel="";run.paused=false;commandBusy=true;
   const saved=queueSave();render();
   void saved.then(()=>{commandBusy=false;render();});
   return true;
  }
  run.paused=true;
 }
 // Preserve the legacy experimental choice flow for existing/debug saves.
 scenePanel="encounter";
 queueSave();render();
 return true;
}

function stagePanelHtml(view) {
 if (!scenePanel) return "";
 const selected = Engine.byId(run,view.worldId) || activeWorlds()[0];
 const titles = { strategy:"世界档案与策略", event:"待处理事件与战技", aid:"跨世界援助",
  tactic:"战前支援", team:"队伍与战技", report:"战斗记录", guide:"生存手册",
  encounter:"真实排险遭遇", "encounter-result":"排险结算", gates:"跨界航路", all:"全部世界", menu:"更多功能" };
 const locked=scenePanel==="encounter";
 let content = "";
 if (scenePanel === "encounter") {
  const pending=run.pendingEncounter;
  const missionId=pending?.missionId==="salvage"?"salvage":"safe";
  const salvageSelected=missionId==="salvage";
  content=pending?
   '<p class="stage-decision-alert">第'+pending.day+'日，灵灾分身的真实自主行动为「排险」。这场战斗会替代当天排险，不会额外推进日期或重复发奖。</p>'+
   '<p>'+esc(pending.reason)+'</p>'+
   '<div class="encounter-mission-choices" role="group" aria-label="本场任务" aria-describedby="encounter-mission-help">'+
   '<button data-action="encounter-mission" data-mission="safe" aria-pressed="'+String(missionId==="safe")+'"><b>稳妥巡护</b><small>不接回收目标 · 专注生存与击退</small></button>'+
   '<button data-action="encounter-mission" data-mission="salvage" aria-pressed="'+String(salvageSelected)+'"><b>险地回收</b><small>10秒后出现 · 到达并守住1秒</small></button></div>'+
   '<div class="encounter-mode-choices">'+
   '<button class="btn" data-action="encounter-ai"'+(salvageSelected?" disabled":"")+'>'+(run.encounterPreference==="ai"?"继续交给 AI":"让分身自主处理")+'</button>'+
   '<button class="btn-soft" data-action="encounter-player">'+(run.encounterPreference==="player"?"继续本源接管":"本源意识接管")+'</button></div>'+
   '<p class="hint" id="encounter-mission-help">'+
   "险地回收：10秒后出现回收点，到达并守住1秒。完成后撤离可锁定 +"+
   SORTIE.mission.rewardStones+
   " 灵石；继续战斗可争取更多碎片与胜利奖励，但倒下会失去目标奖励。"+
   (salvageSelected?"本场需要本源意识接管。":"")+
   '其他世界会在这场战斗结束后完成本日行动。</p>':
   '<p class="hint">当前没有等待接管的遭遇。</p>';
 }
 if (scenePanel === "encounter-result") content=encounterResultHtml();
 if (scenePanel === "strategy") content = worldHtml(selected);
 if (scenePanel === "event") {
  const decisions = run.worlds.filter(w=>w.status==="running").flatMap(w=>[
    ...(w.pendingEvent?.state==="active"?['<h3 class="stage-pending-world">'+esc(w.name)+'</h3>'+eventHtml(w)]:[]),
    ...(w.build?.pending?[buildHtml(w)]:[]),
  ]);
  content = decisions.length?
    (isActionRun()?'<p class="stage-decision-alert" role="status">请完成关键选择，分身才能继续冒险。</p>':'<p class="stage-decision-alert" role="status">模拟已暂停 · 请决定如何处理。关闭面板可以稍后再选；主动继续模拟后，逾期事件会按显示的默认结果处理。</p>')+
    decisions.join(""):
    (isActionRun()?'<p class="hint">当前没有待处理的关键选择。可返回主屏开启冒险。</p>':'<p class="hint">当前没有待处理的关键选择。可返回主屏继续模拟。</p>');
 }
 if (scenePanel === "aid") content = soulHtml();
 if (scenePanel === "tactic") content = tacticalPanelHtml(selected);
 if (scenePanel === "team") content = partyHtml();
 if (scenePanel === "report") {
  const combat=selected.lastCombat?
   combatNextStepHtml(selected)+combatHtml(selected.lastCombat):"";
  const sortie=selected.id==="lingzai"&&run.lastEncounter?.day===run.day-1?
   encounterResultHtml():"";
  content=combat+sortie||'<p class="hint">本世界暂时没有战斗记录。</p>';
 }
 if (scenePanel === "guide") content = isActionRun()?'<p>开启冒险后，分身自动探索、搜集与战斗。遇到关键事件、战技、重大危机或本段结束时停下。未开启冒险、切到后台或刷新后不会自动推进。</p>':playerGuideHtml();
 if (scenePanel === "gates") content = worldGatePanelHtml(getWorldGateView(run, view.worldId), { canSwitch: !inQuickStart() });
 if (scenePanel === "all") content = activeWorlds().map(worldOverviewHtml).join("")+recentWorldHistoryHtml();
 if (scenePanel === "menu") content =
  (isActionRun()?'<p>开启一段冒险，分身自主行动。只在关键节点需要你的决定。</p>':'<p>这是自动生存模拟。你选择策略和关键干预，分身每天自主行动。</p>')+
  '<button data-action="scene-panel" data-panel="guide">玩法帮助</button>'+
  (isActionRun()?"":'<button data-action="scene-panel" data-panel="all">全部世界档案</button>')+
  '<button data-action="scene-panel" data-panel="gates">跨界航路</button>'+
  '<button data-action="scene-panel" data-panel="report">最近战报</button>'+
  (isActionRun()?"":'<button data-action="scene-classic">传统详细视图</button>')+
  '<button data-action="open-settings">设置与本机数据</button>'+
  '<button data-action="home">返回首页</button>'+
  '<p class="hint">存档仅在当前浏览器。设置支持字号调整，不提供云同步。</p>';
 return '<div class="stage-modal" role="presentation" data-stage-modal>'+
  (locked?'<div class="stage-shade" aria-hidden="true"></div>':
   '<button class="stage-shade" aria-label="关闭面板" data-action="scene-close"></button>')+
  '<section class="stage-sheet" data-stage-panel="'+esc(scenePanel)+'" role="dialog" aria-modal="true" aria-label="'+
  esc(titles[scenePanel]||"详细信息")+'">'+
  '<div class="stage-sheet-head"><strong>'+esc(titles[scenePanel]||"详细信息")+
  '</strong>'+(locked?"":'<button data-action="scene-close" aria-label="关闭面板">✕</button>')+'</div>'+
  '<div class="stage-sheet-body">'+content+'</div></section></div>';
}
const opportunityLabels = {
 gather:["搜寻物资","获取资源"], explore:["调查异常","推进救援"], fight:["巡护区域","应对危险"],
};
const adventureEndLabels = {
 limit:"本段冒险结束", world:"世界发生变化", risk:"危机升高，请确认是否继续", battle:"战斗失利，暂时停下", ended:"远征结束", manual:"冒险已暂停",
};
function stopAdventure(reason="") {
 adventure=null;nextAdventureAt=0;
 if(reason)adventureMessage=adventureEndLabels[reason]||"";
}
function finishAdventureAction(outcome) {
 if(!adventure)return;
 adventure=consumeAdventureAction(adventure);
 const reason=adventureStopReason(adventure,run,outcome);
 if(reason)stopAdventure(reason);
 else nextAdventureAt=performance.now()+ADVENTURE_STEP_MS;
}
function startAdventure() {
 if(!isActionRun()||!session.isOwner||commandBusy||saveError||run.pendingEncounter)return;
 if(pendingDecisions(run).length){scenePanel="event";render();return;}
 if(adventure)return;
 adventure=createAdventure(run);
 if(!adventure){report("当前没有可执行的冒险");return;}
 adventureMessage="";nextAdventureAt=performance.now();
 tab="scene";scenePanel="";infoPage="";render();
}
function opportunityControls(pending) {
 const active=Boolean(adventure);
 const available=Boolean(selectAdventureOpportunity(run));
 const label=pending?"处理关键选择":active?"暂停冒险":"开启冒险";
 const action=pending?"scene-panel":active?"stop-adventure":"start-adventure";
 return '<section class="stage-actions" data-action-opportunities data-adventure-controls aria-label="冒险操作">'+
 '<button class="primary" style="grid-column:span 10" data-action="'+action+'"'+(pending?' data-panel="event"':'')+
 (!session.isOwner||saveError||(!active&&!pending&&!available)?' disabled':'')+'><b>'+label+'</b></button>'+
 '<button class="stage-nav-action" style="grid-column:span 4" data-action="scene-panel" data-panel="event">'+(pending?'待处理 '+pendingDecisions(run).length:'关键事件')+'</button>'+
 '<button class="stage-nav-action" data-action="scene-panel" data-panel="aid">援助</button>'+
 '<button class="stage-nav-action" data-action="scene-panel" data-panel="team">队伍</button>'+
 '<button class="stage-nav-action" data-action="scene-panel" data-panel="guide">帮助</button></section>';
}
function opportunityReceipt(world) {
 const receipt=run.lastAction?.worlds?.find(item=>item.worldNumber===world.worldNumber&&item.actionId);
 if(!receipt)return adventure?"分身正在冒险":"分身待命";
 const delta=value=>(value>0?"+":"")+n(value);
 return (opportunityLabels[receipt.actionId]?.[0]||"行动")+" · 资源 "+delta(receipt.resourceDelta)+" · 经验 "+delta(receipt.xpDelta)+" · 救援 "+delta(receipt.pDelta)+" · 危机 "+delta(receipt.dDelta);
}
function sceneHtml() {
 const running = activeWorlds();
 if (running.length && !running.some((world) => world.id === sceneWorldId)) {
  sceneWorldId = running[0].id;
 }
 const view = getStageView(run,sceneWorldId);
 if (!view) return "";
 const canExplore = !inQuickStart();
 const visibleWorlds = canExplore ? view.worlds : view.worlds.filter(w=>w.id==="lingzai");
 const pending = view.pendingCount > 0;
 const statusText = view.paused ? "已暂停" : "自动进行中";
 const battleFeedback=getAutomaticBattleFeedback(run,Engine.byId(run,view.worldId));
 const dailyFeedback=!saveError&&!battleFeedback&&!view.progression?getDailyActionFeedback(run,Engine.byId(run,view.worldId),dailyActionReceipt):null;
 const feedback=battleFeedback&&!view.progression?battleFeedback:null;
 const actionFeedback=feedback||dailyFeedback;
 const showOpeningHint=inQuickStart()&&!actionFeedback&&!view.progression;
 const actionMarker = view.progression?.marker ?? actionFeedback?.marker ?? (view.encounter ? "昨日战报" :
   view.recentAction?.label ?? (view.statusCode === "running" ? "尚未行动" : "世界状态"));
 const actionText = view.progression?.shortText ?? actionFeedback?.shortText ?? (view.encounter ?
   "击退 " + view.encounter.defeated + "/" + view.encounter.encountered +
     (view.tacticResult ? " · 支援 +" + view.tacticResult.extraDefeated +
       " · 危机 −" + n(view.tacticResult.dangerRelief) : "") :
   view.recentAction?.text ??
     (view.statusCode === "running" ? "分身待命 · 继续模拟推进" : view.status));
 const canvasSummary = view.progression?.announcement ?? actionFeedback?.description ?? (view.encounter ? "上日交战回顾" :
   view.recentAction ? view.recentAction.label + " · " + view.recentAction.text :
     (view.statusCode === "running" ? "等待自动行动" : view.status));
 return '<main class="stage-game" data-stage-phase="'+esc(view.scene.phase)+'" aria-label="固定游戏主屏" data-game-stage>'+
  '<header class="stage-top">'+
  '<div class="stage-brand-group"><span class="stage-brand-seal" aria-hidden="true">✦</span>'+
  '<div class="stage-brand-copy"><span class="stage-brand">同时穿越</span><small>末日救援 · 世界守望</small></div></div>'+
  (isActionRun()?'<span class="stage-day"><b>自主冒险</b><small data-action-ready>'+esc(pending?'关键选择':adventure?'冒险中':adventureMessage||'待命')+'</small></span>':'<span class="stage-day"><b>第 '+view.day+' 天</b><small data-stage-time-label class="'+(view.paused?'is-paused':'is-running')+'">清晨 · '+statusText+'</small>'+
  '<span class="stage-time-progress" role="progressbar" aria-label="距下一天的计时进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" title="跟随真实模拟计时；日夜光照只是视觉提示"><span class="stage-time-fill"></span></span></span>')+
  '<button data-action="scene-panel" data-panel="menu" aria-label="更多功能" title="更多功能">☰</button></header>'+
  '<div class="stage-counters" aria-label="全局状态">'+
  '<button type="button" class="stage-stat stage-world-gate-trigger" data-action="scene-panel" data-panel="gates" data-stat="parallel" aria-label="当前同时守护'+view.activeWorldCount+'个世界，最多3个；本局已救援'+view.saved+'个；点击查看跨界航路"><span>并行世界</span><b>'+view.activeWorldCount+'<small>/3</small></b></button>'+
  '<span class="stage-stat" data-stat="ap"><span>干预点</span><b>'+view.ap+'</b></span>'+
  '<span class="stage-stat" data-stat="soul"><span>灵魂</span><b>'+view.soul+'</b></span>'+
  '<span class="stage-stat" data-stat="resource"><span>'+esc(Engine.info(run,Engine.byId(run,view.worldId)).resourceName)+'</span><b>'+view.resource+'</b></span></div>'+
  '<nav class="stage-worlds" aria-label="选择世界">'+
  visibleWorlds.map(w =>
   '<button data-action="scene-world" data-world="'+esc(w.id)+'"'+
   (w.id===view.worldId?' aria-current="page" class="active"':'')+
   ' aria-label="'+esc(w.title)+'，危机'+Math.round(w.danger)+'%">'+
   '<span class="stage-world-thumb" aria-hidden="true"></span>'+
   '<span class="stage-world-info"><b>'+esc(w.title)+'</b><span class="stage-world-indicator">'+
   (w.event||w.build?'! 待决策 · ':w.status==="saved"?'✓ 已获救 · ':w.status==="failed"?'× 未获救 · ':'危机 ')+
   Math.round(w.danger)+'%</span></span>'+
   '<span class="stage-world-risk" style="--risk:'+Math.round(w.danger)+'%"></span></button>').join("")+
  (canExplore?'':view.worlds.filter(w=>w.id!==view.worldId).map(w=>
   '<button data-action="show-all-worlds" data-preview-world="'+esc(w.id)+'" aria-label="展开全部世界">'+
   '<span class="stage-world-thumb" aria-hidden="true"></span>'+
   '<span class="stage-world-info"><b>'+esc(w.title)+'</b><span class="stage-world-indicator">'+
   (view.paused?'继续后同步行动':'正在同步行动')+'</span></span></button>').join(""))+
  '</nav>'+
  '<section class="stage-window" data-time-phase="morning" data-day-progress="0"'+(dailyFeedback?' data-daily-activity="'+esc(dailyFeedback.activity)+'"':'')+' aria-label="像素世界现场">'+
  '<canvas data-stage-canvas width="320" height="208" role="img" aria-label="'+
  esc(view.title+'像素场景：'+canvasSummary+',危机压力'+view.danger+'%')+'"></canvas>'+
  '<div class="stage-daylight" aria-hidden="true"></div>'+
  '<div class="stage-caption"><small>当前世界 · WORLD</small><b>'+esc(view.title)+'</b><span>Lv'+view.level+' · '+esc(view.status)+(isActionRun()?'':' · 剩余'+view.deadline+'天')+'</span></div>'+
  '<div class="stage-scene-status" data-scene-phase="'+esc(view.scene.phase)+'"><span class="stage-status-dot"></span>'+esc(view.scene.summary)+'</div>'+
  '<div class="stage-action-line'+(showOpeningHint?' stage-onboarding-hint':'')+(view.progression?' stage-progression-feedback':'')+((actionFeedback||isActionRun())?' stage-auto-battle-feedback':'')+'" aria-live="polite" aria-label="'+esc(view.progression?.announcement||actionFeedback?.description||"世界状态与当前行动")+'"'+(view.progression?' data-world-progression title="'+esc(view.progression.announcement)+'"':'')+(feedback?' data-auto-battle-feedback title="'+esc(feedback.description)+'"':'')+(dailyFeedback?' data-daily-action-feedback title="'+esc(dailyFeedback.description)+'"':'')+'>'+
  '<span class="stage-action-marker">'+esc(isActionRun()?"行动":actionMarker)+'</span><span class="stage-action-text"'+(isActionRun()?' data-action-receipt':'')+'>'+
  esc(isActionRun()?opportunityReceipt(Engine.byId(run,view.worldId)):showOpeningHint?getOpeningBrief(profile).stageHint:actionText)+'</span>'+
  ((feedback||((view.encounter||(view.worldId==="lingzai"&&run.lastEncounter?.day===run.day-1))&&!inQuickStart()))?
    '<button type="button" class="stage-action-report" data-action="scene-panel" data-panel="report" aria-label="查看第'+
      (feedback?.day??view.encounter?.day??run.lastEncounter.day)+'日真实战报">战报 ›</button>':'')+'</div>'+
  '</section>'+
  '<section class="stage-bars" aria-label="当前世界状况">'+
  '<div class="stage-meter stage-meter-rescue"><div class="stage-meter-head"><span>救援准备</span><b>'+Math.round(view.rescue)+'<small>%</small></b></div>'+
  '<progress max="100" value="'+view.rescue+'" aria-label="救援准备"></progress></div>'+
  '<div class="stage-meter stage-meter-danger"><div class="stage-meter-head"><span>危机压力</span><b>'+Math.round(view.danger)+'<small>%</small></b></div>'+
  '<progress class="danger" max="100" value="'+view.danger+'" aria-label="危机压力"></progress></div>'+
  '</section>'+
  (isActionRun()?opportunityControls(pending):'<section class="stage-actions" aria-label="主要游戏操作">'+
  '<button class="primary stage-play-button" data-action="toggle"'+(!view.active?' disabled':'')+'>'+
  '<span class="stage-play-icon" aria-hidden="true">'+(view.paused?'▶':'Ⅱ')+'</span>'+
  '<span>'+(view.paused?'继续模拟':'暂停模拟')+'</span></button>'+
  '<label class="stage-speed"><span>速度</span><select aria-label="模拟速度" data-action="speed">'+
  [1,2,4].map(speed=>'<option value="'+speed+'"'+(run.speed===speed?' selected':'')+'>'+speed+'×</option>').join("")+
  '</select></label>'+
  '<button class="stage-event-button'+(pending?' has-event':'')+'" data-action="scene-panel" data-panel="event">'+
  (pending?'待处理 '+view.pendingCount:'关键事件')+'</button>'+
  '<button class="stage-nav-action" data-action="scene-panel" data-panel="strategy" aria-label="策略与世界档案">策略</button>'+
  '<button class="stage-nav-action" data-action="scene-panel" data-panel="aid" aria-label="跨世界援助">援助</button>'+
  '<button class="stage-nav-action" data-action="scene-panel" data-panel="team">队伍</button>'+
  '<button class="stage-nav-action" data-action="scene-panel" data-panel="tactic" aria-label="战前支援">战术'+
  (view.tacticArmed?' ✓':'')+'</button>'+
  '<button class="stage-nav-action" data-action="scene-panel" data-panel="guide">帮助</button>'+
  '</section>')+
  stagePanelHtml(view)+
  '<p id="toast" class="notice stage-toast" hidden></p>'+
  '</main>';
}

function render(){
 if(isActionRun()&&run.active&&tab!=="home")tab="scene";
 // A pending encounter cannot be hidden behind another page or dismissed drawer.
 if(run?.pendingEncounter){
  tab="scene";infoPage="";sceneWorldId="lingzai";
  scenePanel=run.pendingEncounter.controller==="choice"?"encounter":"";
 }
 app.classList.toggle("readonly",!session.isOwner);
 app.classList.toggle("formal-title-mode", Boolean((!run||tab==="home")&&!infoPage));
 app.classList.toggle("stage-mode",Boolean(run?.active && tab==="scene" && !infoPage));
 if (tab!=="scene" || !run?.active || infoPage) stopPixelStage();
 const banner=sessionBanner();
 if(infoPage){
  app.innerHTML=banner+supportPageHtml(infoPage,{
   textSize:readTextSize(), hasRun:Boolean(run), readonly:!session.isOwner,
   saveFailed:saveError,
  })+persistenceBanner();
  return;
 }
 if(!run||tab==="home"){app.innerHTML=banner+homeHtml()+persistenceBanner();return;}
 if(!run.active){
  const content=tab==="log"?statsHtml()+logsHtml():tab==="party"?partyHtml():
   '<section class="panel result"><h2>本轮救援行动已结束</h2><p><strong>'+run.result.saved+' / '+(run.result.saved+run.result.failed)+'</strong></p>'+
   '<p>本轮成功拯救 '+run.result.saved+' 个世界，救援失败 '+run.result.failed+' 个；获得世界碎片 '+run.result.shards+'</p><div class="event-actions" style="justify-content:center"><button class="btn" data-action="new-run">开始下一次穿越</button><button data-action="tab" data-tab="log">查看本局经历</button></div></section>'+
   outcomeGuidanceHtml()+statsHtml()+run.worlds.slice(-8).reverse().map(worldOverviewHtml).join("");
  app.innerHTML=banner+controls()+'<div class="stack">'+content+'</div>'+footer()+persistenceBanner();return;
 }
 if(tab==="scene"&&(isAutoEncounter(run)||run.pendingEncounter?.controller==="player")){
  stopPixelStage();
  if(!encounterBattle){
   const restored=restoreEncounterBattle();
   if(!restored.ok){
    run.paused=true;restoreError=true;
    app.innerHTML=banner+'<section class="encounter-recovery-error" role="alert"><h2>战斗记录无法恢复</h2><p>'+
     esc(restored.error)+'</p><p>已停止写入以保护正式存档，请不要清除浏览器数据。</p></section>'+persistenceBanner();
    return;
   }
  }
  app.innerHTML=banner+encounterHtml()+persistenceBanner();
  const canvas=app.querySelector("[data-encounter-canvas]");
  if(canvas)drawSortie(canvas,encounterBattle);
  if(!run.paused&&(isAutoEncounter(run)||!encounterBattle.skillChoicePending))startEncounterLoop();
  else stopEncounterLoop();
  return;
 }
 if(tab==="scene"){
  // Preserve drawer scroll and focus during ordinary updates. Urgent choices
  // interrupt the simulation instead of silently evolving behind the drawer.
  const oldSheet=app.querySelector(".stage-sheet");
  const sameSheet=oldSheet?.dataset.stagePanel===scenePanel;
  const oldScroll=sameSheet?app.querySelector(".stage-sheet-body")?.scrollTop??0:0;
  const activeElement=oldSheet?.contains(document.activeElement)?document.activeElement:null;
  const focusKey=sameSheet&&activeElement?.dataset.action?[
    activeElement.dataset.action,activeElement.dataset.world,
    activeElement.dataset.mode,activeElement.dataset.power,
  ]:null;
  app.innerHTML=banner+sceneHtml()+persistenceBanner();
  const sheet=app.querySelector(".stage-sheet");
  if(sheet){
   sheet.querySelector(".stage-sheet-body").scrollTop=oldScroll;
   const matching=focusKey?[...sheet.querySelectorAll("[data-action]")].find(element=>
     [element.dataset.action,element.dataset.world,element.dataset.mode,
      element.dataset.power].every((value,index)=>value===focusKey[index])):null;
   (matching||sheet.querySelector(".stage-sheet-head button"))?.focus({preventScroll:true});
  }
  updateDayClock();
  const pixelView=getStageView(run,sceneWorldId);
  startPixelStage(app.querySelector("[data-stage-canvas]"),adventure&&!scenePanel&&!pendingDecisions(run).length?{...pixelView,paused:false}:pixelView);
  return;
 }
 const focus=inQuickStart();
 const worlds=focus?[activeWorlds()[0]].filter(Boolean):activeWorlds();
 app.innerHTML=banner+controls()+
 (tab==="world"?'<main class="stack game-content">'+
 (focus?quickStartHtml()+playerGuideHtml()+decisionQueueHtml(worlds):(run.onboardingFocus&&run.day===9?
  '<section class="panel onboarding-card"><strong>✓ 救援入门完成</strong><p class="hint">现在可以查看所有世界，或使用「调度」提供支援。</p></section>':'')+playerGuideHtml()+decisionQueueHtml())+
 '<section class="world-map" aria-label="世界总览"><div class="section-banner"><div><span class="eyebrow">穿越地图</span><h2>'+(focus?'第一站 · 灵脉救援':'当前世界')+'</h2></div><span class="section-hint">'+(focus?'当前聚焦 1 个世界':activeWorlds().length+' 个世界同步演化 · 上限 '+run.worldSlots)+'</span></div>'+
 worlds.map(worldOverviewHtml).join('')+'</section>'+interventionHtml(2)+'</main>':
 tab==="soul"?soulHtml():tab==="party"?partyHtml():statsHtml()+logsHtml())+
 footer()+'<p id="toast" class="notice" hidden></p>'+persistenceBanner();
}
function footer(){if(inQuickStart())return "";
 return '<nav class="footer-nav" aria-label="主要导航">'+
 '<button data-action="tab" data-tab="world" class="'+(tab==="world"?"active":"")+'"'+(tab==="world"?' aria-current="page"':'')+'><span class="nav-glyph" aria-hidden="true">⌂</span><span>营地</span></button>'+
 '<button data-action="tab" data-tab="soul" class="'+(tab==="soul"?"active":"")+'"'+(tab==="soul"?' aria-current="page"':'')+'><span class="nav-glyph" aria-hidden="true">↔</span><span>调度</span></button>'+
 '<button data-action="tab" data-tab="party" class="'+(tab==="party"?"active":"")+'"'+(tab==="party"?' aria-current="page"':'')+'><span class="nav-glyph" aria-hidden="true">♜</span><span>队伍</span></button>'+
 '<button data-action="tab" data-tab="log" class="'+(tab==="log"?"active":"")+'"'+(tab==="log"?' aria-current="page"':'')+'><span class="nav-glyph" aria-hidden="true">▤</span><span>手记</span></button></nav>';
}
async function executeAdventureOpportunity(selection) {
 if(!adventure||!isActionRun()||!session.isOwner||commandBusy||saveError||run.pendingEncounter||document.hidden)return;
 const previousKeys=new Set(pendingDecisions(run).map(item=>item.key));
 const result=Engine.executeOpportunity(run,selection);
 if(!result.ok){stopAdventure("manual");render();report(result.error);return;}
 commandBusy=true;
 encounterCommitPending=true;
 const nextRun=result.run;
 nextRun.paused=!result.pending||document.hidden;
 const nextProfile=profileForRun(nextRun,profile);
 if(nextRun.result&&!nextRun.rewarded){
  nextRun.rewarded=true;nextProfile.runCount++;nextProfile.shards+=nextRun.result.shards;
 }
 try{
  await saveRepository.enqueueSave(nextRun,nextProfile);
  run=nextRun;profile=nextProfile;encounterBattle=null;dailyActionReceipt=null;
  if(document.hidden||!session.isOwner||!adventure)run.paused=true;
  tab="scene";infoPage="";scenePanel="";
  if(!run.pendingEncounter){finishAdventureAction();pauseForDecision(previousKeys);}
 }catch(error){
  stopAdventure("manual");saveError=true;console.error("存档失败",error);
 }finally{
  encounterCommitPending=false;commandBusy=false;render();
 }
}
async function execute(type,args){
 if(!session.isOwner || commandBusy || saveError || !run||run.pendingEncounter) return;
 commandBusy=true;
 const result=Engine.applyCommand(run,{
   operationId:crypto.randomUUID(),
   type,
   args,
 });
 if(!result.ok){
   commandBusy=false;
   queueSave();
   render(); // Restore controls to authoritative state after a rejected change.
   report(result.error || "操作不满足条件");
   return;
 }
 if(!run.active)reward();
 const wasChoice=scenePanel==="event"&&["event","build","fusion"].includes(type);
 const done=wasChoice&&pendingDecisions(run).length===0;
 if(done)scenePanel="";
 const saved=queueSave();
 render();
 if(done)report(isActionRun()?(adventure?"选择已结算，继续冒险。":"选择已结算，可开启冒险。"):"选择已结算，模拟保持暂停。点击「继续模拟」进入下一天。");
 await saved;
 commandBusy=false;
}
function reward(){
 if(!run?.result||run.rewarded)return;
 run.rewarded=true;profile.runCount++;profile.shards+=run.result.shards;
}
function confirmNew(mode="full"){
 if(!session.isOwner || commandBusy || saveError)return false;
 if(run&&run.active&&!window.confirm("将放弃当前远征并开启新的一局。当前世界进度、分身等级、战技构筑和本局战报会重置；尚未结算的世界碎片不会发放。已成功拯救的世界数、并行名额、已完成远征数、现有碎片、永久传承解锁与纪念收藏都会保留。确定吗？"))return false;
 stopAdventure();adventureMessage="";
 tutorialSeen.clear();tutorialSkipped=false;
 profile=normalizeLegacyProfile(profile);
 if(Number.isInteger(run?.worldsSavedCount))profile.worldsSaved=Math.max(profile.worldsSaved,run.worldsSavedCount);
 profile=mergeProfileSecrets(profile,run);
 const seed=Date.now().toString(36)+"-"+Math.floor(Math.random()*100000);
 const waves=document.querySelector("#waves-enabled")?.checked??run?.waves??true;
 dailyActionReceipt=null;
 const actionMode=actionPreview||isActionRun();
 const blessingMode=blessingPreviewVersion==="3"?BLESSING_MODE_V3:blessingPreviewVersion==="2"?BLESSING_MODE_V2:blessingPreviewVersion==="1"?BLESSING_MODE:run?.blessingMode;
 run=(blessingMode===BLESSING_MODE_V3?Engine.freshBlessingRunV3:blessingMode===BLESSING_MODE_V2?Engine.freshBlessingRunV2:isBlessingMode(blessingMode)?Engine.freshBlessingRun:actionMode?Engine.freshActionRun:Engine.fresh)(seed,profile.runCount+1,waves,profile.activeLegacyId,profile.worldsSaved);
 if(!actionMode)run.autoAdvance=!isDebug;
 run.onboardingFocus=!actionMode&&mode==="focus"&&profile.runCount===0;
 tab=actionMode||!isDebug?"scene":"world";sceneWorldId="lingzai";scenePanel="";
 resetDayClock();queueSave();render();return true;
}
function handleClick(target){
 const action=target.dataset.action,id=target.dataset.world,mode=target.dataset.mode;
 if(action==="stop-adventure"){stopAdventure("manual");if(!commandBusy)render();return;}
 if(run?.pendingEncounter&&!action?.startsWith("encounter-")&&
  !["retry-save","retry-session"].includes(action))return;
 if(encounterCommitPending)return;
 if(action==="open-help"||action==="open-settings"){
  if(adventure)stopAdventure("manual");
  infoPage=action==="open-help"?"help":"settings";
  scenePanel="";render();return;
 }
 if(action==="support-back"){infoPage="";render();return;}
 if(action==="text-size"){setTextSize(target.dataset.value);render();return;}
 if(action==="retry-session"){claimSession();return;}
 if(action==="retry-save"){if(session.isOwner&&!commandBusy)queueSave();return;}
 if(action==="scene-return"){tab="scene";scenePanel="";render();return;}
 if(action==="scene-classic"){tab="world";scenePanel="";render();return;}
 if(action==="scene-world"){if(activeWorlds().some(w=>w.id===id)&&!inQuickStart()){sceneWorldId=id;scenePanel="";render();}return;}
 if(action==="scene-panel"){
  const nextPanel=target.dataset.panel||"";
  if(adventure&&nextPanel!=="event")stopAdventure("manual");
  const reviewAutoBattle=nextPanel==="report"&&run?.active&&getAutomaticBattleFeedback(run,Engine.byId(run,sceneWorldId));
  if(session.isOwner&&run?.active&&!run.paused&&((nextPanel==="event"&&pendingDecisions(run).length)||reviewAutoBattle)){
   pauseDayClock();run.paused=true;queueSave();
  }
  scenePanel=nextPanel;render();return;
 }
 if(action==="scene-close"){
  const closingPanel=scenePanel;
  scenePanel="";render();
  app.querySelector('[data-action="scene-panel"][data-panel="'+closingPanel+'"]')?.focus({preventScroll:true});
  return;
 }
 if(action==="home"){if(adventure)stopAdventure("manual");scenePanel="";tab="home";render();return;}
 if(action==="guide-seen"&&run){const current=getTutorialGuidance(run,{seenIds:[...tutorialSeen],skipped:tutorialSkipped}).current;if(current)tutorialSeen.add(current.id);render();return;}
 if(action==="guide-skip"){tutorialSkipped=true;render();return;}
 if(action==="guide-resume"){tutorialSkipped=false;render();return;}
 if(action==="continue"){tab=isDebug?"world":"scene";render();return;}
 if(action==="tab"){tab=target.dataset.tab;render();return;}
 if(action==="replay-wave"){
   const arena=target.closest("[data-survivor-replay]")?.querySelector("[data-replay-arena]");
   if(!arena)return;
   arena.classList.remove("is-playing");
   // Restart the storyboard even if its animation is already running.
   void arena.offsetWidth;
   arena.classList.add("is-playing");
   return;
 }
 if(action==="equip-title"){
   if(!session.isOwner || commandBusy)return;
   const updated=equipArchiveTitle(profile,target.dataset.title??"");
   if(!updated.ok){report(updated.reason);return;}
   profile=updated.profile;
   queueSave();
   render();
   return;
 }
 if(action==="unlock-legacy"||action==="equip-legacy"||action==="reset-legacy"){
   legacyTreeOpen=Boolean(document.querySelector("[data-legacy-progression]")?.open);
   if(!session.isOwner||commandBusy||saveError){report("当前无法修改传承，请确认存档可写且没有其他操作正在结算。");return;}
   const result=action==="unlock-legacy"?unlockLegacy(profile,target.dataset.legacyId):
     action==="equip-legacy"?equipLegacy(profile,target.dataset.legacyId):resetLegacy(profile);
   if(!result.ok){report(result.reason);return;}
   profile=result.profile;
   const saved=queueSave();
   render();
   report(result.message);
   void saved;
   return;
 }
 if(!session.isOwner){report("当前标签页是只读副本，请重新取得控制权。");return;}
 if(commandBusy||saveError)return;
 if(action==="new-run"){confirmNew(target.dataset.onboarding||"full");return;}
 if(action==="show-all-worlds"&&run){run.onboardingFocus=false;queueSave();render();return;}
 if(!run)return;
 if(action==="start-adventure"){startAdventure();return;}
 if(isActionRun()&&["toggle","step","retreat","exit-retreat","tactic","encounter-player","encounter-mission","encounter-ai-handoff","encounter-retreat"].includes(action))return;
 if(action==="encounter-mission"){
  const selected=Engine.setEncounterMission(run,target.dataset.mission);
  if(!selected.ok){report(selected.error);return;}
  queueSave();render();return;
 }
 if(action==="encounter-ai"){chooseEncounterController("ai");return;}
 if(action==="encounter-settle"){void commitEncounterResult();return;}
 if(action==="encounter-player"){chooseEncounterController("player");return;}
 if(action==="encounter-toggle"){
  if(!run.pendingEncounter||(!isAutoEncounter(run)&&run.pendingEncounter.controller!=="player"))return;
  if(run.paused){run.paused=false;encounterLastFrame=null;}
  else {stopAdventure("manual");run.paused=true;resetEncounterInput();stopEncounterLoop();}
  queueSave();render();
  if(!run.paused)startEncounterLoop();
  return;
 }
 if(action==="encounter-ai-handoff"){
  const handed=Engine.handoffEncounterToAI(run);
  if(!handed.ok){report(handed.error);return;}
  resetEncounterInput();stopEncounterLoop();scenePanel="";
  queueSave();void runEncounterWithAI();return;
 }
 if(action==="encounter-skill"){
  if(!encounterBattle||!encounterBattle.skillChoicePending)return;
  const selected=chooseSortieSkill(encounterBattle,target.dataset.skill);
  if(!selected.ok){report(selected.error);return;}
  run.pendingEncounter.actions.push(["skill",target.dataset.skill]);
  run.paused=false;encounterLastFrame=null;
  queueSave();render();startEncounterLoop();return;
 }
 if(action==="encounter-retreat"){
  if(!encounterBattle||encounterBattle.outcome!=="running")return;
  if(!window.confirm("撤离将结束本次排险，并消耗灵灾世界今天唯一的主要行动。确定撤离吗？"))return;
  const retreated=retreatSortie(encounterBattle);
  if(!retreated.ok){report(retreated.error);return;}
  run.pendingEncounter.actions.push(["retreat"]);
  run.paused=true;resetEncounterInput();stopEncounterLoop();
  void commitEncounterResult();return;
 }
 if(action==="result-aid"){
   const view=getEncounterAidView(run);
   if(!view?.targets.some(item=>item.id===id&&item.available.length)){render();return;}
   aidSourceId=view.sourceId;aidTargetId=id;tab="scene";scenePanel="aid";render();return;
 }
 if(action==="crisis-aid"){
   const choices=Engine.advise(run);
   const selected=choices.find(item=>item.worldId===id)?.actions.find(item=>
     item.kind==="aid"&&item.sourceId===target.dataset.from&&item.mode===mode);
   if(!selected){render();return;}
   aidSourceId=selected.sourceId;aidTargetId=id;if(tab==="scene"){scenePanel="aid";}else{tab="soul";}render();return;
 }
 if(action==="crisis-fusion"){
   if(!Engine.previewFusion(run,id).available){render();return;}
   if(tab==="scene"){scenePanel="aid";}else{tab="soul";}render();return;
 }
 if(action==="crisis-event"){
   if(!Engine.previewMajorEvent(run,Engine.byId(run,id))){render();return;}
   if(tab==="scene"){
    sceneWorldId=id;scenePanel="event";render();
   }else{
    tab="world";render();
    document.querySelector('.event[data-world="'+id+'"]')?.scrollIntoView({
      behavior:"smooth",block:"center"
    });
   }
   return;
 }
 if(action==="toggle"){
  if(run.pendingEncounter?.controller==="player"){
   if(run.paused){run.paused=false;encounterLastFrame=null;}
   else {run.paused=true;resetEncounterInput();stopEncounterLoop();}
   queueSave();render();
   if(!run.paused)startEncounterLoop();
   return;
  }
  if(run.paused){run.paused=false;resumeDayClock();}
  else {pauseDayClock();run.paused=true;}
  queueSave();render();return;
 }
 if(action==="step"){
  if(beginEncounterBeforeStep())return;
  const previous=new Set(pendingDecisions(run).map(item=>item.key));
  const dailyBefore=captureDailyActionStart(run);
  const result=Engine.step(run);
  dailyActionReceipt=result.ok?settleDailyActionFeedback(dailyBefore,run):null;
  resetDayClock();pauseForDecision(previous);
  if(!run.active)reward();queueSave();render();if(!result.ok)report(result.error);return;
 }
 if(action==="retreat"){
   const length=window.confirm("安排6天深度闭关吗？\n取消则安排4天短闭关。")?6:4;
   execute("retreat",[id,length]);return;
 }
 if(action==="exit-retreat"){
   if(window.confirm("强行出关将失去1点灵魂，危机进度+8，确定吗？"))execute("exitRetreat",[id]);
   return;
 }
 if(action==="event"){execute("event",[id,mode]);return;}
 if(action==="build"){execute("build",[id,target.dataset.power,false]);return;}
 if(action==="tactic"){execute("tactic",[id]);return;}
 if(action==="fusion"){execute("fusion",[id]);return;}
 if(action==="echo"){execute("echo",[target.dataset.from,id]);return;}
 if(action==="aid"){
   const a=document.querySelector("#aid-from")?.value,b=document.querySelector("#aid-to")?.value;
   const preview=Engine.previewAid(run,a,b,mode);
   if(!preview.available){report(preview.reason);return;}
   const effect=mode==="p"?"拯救准备+"+n(preview.actualDelta):
     "危机压力−"+n(preview.actualDelta);
   const reserve=preview.jeopardizesSourceFinale?
     "\n注意：来源本局终局所需材料将变得不足。":"";
   if(!window.confirm("本次实际"+effect+"；来源消耗4资源、1AP、1灵魂。"+reserve+"\n确认援助吗？"))return;
   execute("aid",[a,b,mode]);return;
 }
}
app.addEventListener("click",event=>{const t=event.target.closest("[data-action]");if(t)handleClick(t);});
app.addEventListener("pointerdown",event=>{
 const joystick=event.target.closest("[data-encounter-joystick]");
 if(!joystick||!run?.pendingEncounter||run.pendingEncounter.controller!=="player"||
  run.paused||encounterPointerId!==null||event.isPrimary===false||
  (event.pointerType==="mouse"&&event.button!==0))return;
 event.preventDefault();
 encounterPointerId=event.pointerId;
 try{joystick.setPointerCapture(event.pointerId);}
 catch{encounterPointerId=null;return;}
 moveEncounterPointer(event);
});
app.addEventListener("pointermove",event=>{
 if(encounterPointerId!==event.pointerId||run?.paused)return;
 if(event.cancelable)event.preventDefault();
 moveEncounterPointer(event);
});
function releaseEncounterPointer(event){
 if(encounterPointerId!==event.pointerId)return;
 encounterPointerId=null;
 encounterVector={x:0,y:0};
 const knob=app.querySelector("[data-encounter-knob]");
 if(knob)knob.style.transform="translate(0px, 0px)";
}
for(const kind of ["pointerup","pointercancel","lostpointercapture"]){
 app.addEventListener(kind,releaseEncounterPointer);
}
app.addEventListener("change",event=>{
 const t=event.target,action=t.dataset.action;
 if(!run||!session.isOwner||commandBusy||saveError)return;
 if(t.id==="aid-from"||t.id==="aid-to"){updateAidChoices();return;}
 if(action==="strategy"){execute("strategy",[t.dataset.world,t.value]);return;}
 if(action==="speed"){
  const now=performance.now(),priorDuration=TEMPOS[run.speed]||TEMPOS[1];
  const elapsed=run.paused?tickHeldMs:Math.max(0,now-tickStarted);
  run.speed=Number(t.value)||1;
  const nextDuration=TEMPOS[run.speed]||TEMPOS[1];
  const carried=Math.min(nextDuration-1,elapsed*nextDuration/priorDuration);
  if(run.paused)tickHeldMs=carried;
  else tickStarted=now-carried;
  queueSave();render();
 }
});
document.addEventListener("visibilitychange",()=>{
 if(document.hidden&&adventure){stopAdventure("manual");if(!commandBusy)render();}
 if(document.hidden&&run&&session.isOwner&&!run.paused){
  if(run.pendingEncounter?.controller==="player"||isAutoEncounter(run)){
   resetEncounterInput();stopEncounterLoop();
  }else pauseDayClock();
  run.paused=true;queueSave();render();
 }
});
window.addEventListener("pagehide",()=>{
 if(adventure)stopAdventure("manual");
 if(run&&session.isOwner){
  if(run.pendingEncounter?.controller==="player"||isAutoEncounter(run)){resetEncounterInput();stopEncounterLoop();}
  queueSave();
 }
});
window.addEventListener("keydown",e=>{
 if(run?.pendingEncounter?.controller==="player"&&!run.paused&&!encounterBattle?.skillChoicePending){
  const key=e.key.length===1?e.key.toLowerCase():e.key;
  if(["ArrowUp","ArrowDown","ArrowLeft","ArrowRight","w","a","s","d"].includes(key)){
   e.preventDefault();encounterKeys.add(key);return;
  }
 }
 if(run?.pendingEncounter){
  if(e.key==="Escape"&&run.pendingEncounter.controller==="player"&&!run.paused){
   run.paused=true;resetEncounterInput();stopEncounterLoop();queueSave();render();
  }
  if(e.key==="Escape")e.preventDefault();
  return;
 }
 if(scenePanel&&tab==="scene"){
  if(e.key==="Escape"){
   if(scenePanel==="encounter"){e.preventDefault();return;}
   const closingPanel=scenePanel;
   scenePanel="";render();
   app.querySelector('[data-action="scene-panel"][data-panel="'+closingPanel+'"]')?.focus({preventScroll:true});
   e.preventDefault();return;
  }
  if(e.key==="Tab"){
   const dialog=app.querySelector(".stage-sheet");
   const focusable=[...(dialog?.querySelectorAll('button:not(:disabled),select:not(:disabled),input:not(:disabled),a[href],summary,[tabindex]:not([tabindex="-1"])')||[])].filter(node=>node.getClientRects().length);
   const first=focusable[0],last=focusable[focusable.length-1];
   if(first&&(e.shiftKey?(document.activeElement===first||!dialog.contains(document.activeElement)):
      document.activeElement===last)){
    e.preventDefault();
    (e.shiftKey?last:first).focus();
   }
  }
  return;
 }
 if(e.key==="Escape"&&run&&tab!=="world"){tab="world";render();}
});
window.addEventListener("keyup",e=>{
 const key=e.key.length===1?e.key.toLowerCase():e.key;
 encounterKeys.delete(key);
});
window.addEventListener("blur",resetEncounterInput);
setInterval(()=>{
 if(!session.isOwner||commandBusy||saveError||!run||!run.active||document.hidden){
  tickStarted=performance.now();return;
 }
 if(run.pendingEncounter){
  tickStarted=performance.now();
  if(isAutoEncounter(run)){if(!run.paused)startEncounterLoop();}
  else if(run.pendingEncounter.controller==="player"&&!run.paused)startEncounterLoop();
  else if(run.pendingEncounter.controller==="ai"&&!commandBusy)void runEncounterWithAI();
  return;
 }
 if(isActionRun()){
  tickStarted=performance.now();
  if(!adventure)return;
  const reason=adventureStopReason(adventure,run);
  if(reason){stopAdventure(reason);render();return;}
  if(tab!=="scene"||infoPage||scenePanel||pendingDecisions(run).length||performance.now()<nextAdventureAt)return;
  const selection=selectAdventureOpportunity(run);
  if(!selection){stopAdventure("manual");render();return;}
  void executeAdventureOpportunity(selection);return;
 }
 if(run.paused){tickStarted=performance.now();return;}
 const now=performance.now();
 if(now-tickStarted >= (TEMPOS[run.speed] || TEMPOS[1])){
  // Only start a real-time battle when the authoritative next action is fight.
  resetDayClock(now);
  if(beginEncounterBeforeStep())return;
  const previous=new Set(pendingDecisions(run).map(item=>item.key));
  const dailyBefore=captureDailyActionStart(run);
  const result=Engine.step(run);
  dailyActionReceipt=result.ok?settleDailyActionFeedback(dailyBefore,run):null;
  if(!result.ok)run.paused=true;
  pauseForDecision(previous);
  if(!run.active)reward();
  queueSave();render();
 }else{
  updateDayClock(now);
 }
},300);
async function claimSession() {
 stopAdventure();adventureMessage="";
 dailyActionReceipt=null;
 let resumeAiEncounter=false;
 let settleRecoveredEncounter=false;
 sessionStatus="starting";
 render();
 const acquired=await session.acquire();
 sessionStatus=acquired?"owned":"readonly";
 try {
   // Always reload AFTER acquiring a lock: a previous tab may have progressed.
   const { run: saved, profile: account }=await saveRepository.load();
   assertRestorableSnapshot({run:saved,profile:account},Engine.VERSION);
   if(account&&typeof account.runCount==="number")profile=normalizeLegacyProfile(account);
   if(saved&&saved.version===Engine.VERSION&&Array.isArray(saved.worlds)){
     const hadUnpausedSave=!saved.paused;
     const needsReward=Boolean(acquired&&saved.result&&!saved.rewarded);
     const previousWorldsSaved=profile.worldsSaved;
     run=Engine.restore(saved,profile.worldsSaved);run.paused=true;
     if(!isDebug&&!run.pendingEncounter&&run.autoAdvance===undefined)run.autoAdvance=true;
     if(run.pendingEncounter){
      const restored=restoreEncounterBattle();
      if(!restored.ok)throw new Error("正式遭遇恢复失败："+restored.error);
      resumeAiEncounter=run.pendingEncounter.controller==="ai"&&!isAutoEncounter(run);
      settleRecoveredEncounter=(run.pendingEncounter.controller==="player"||isAutoEncounter(run))&&
       encounterBattle.outcome!=="running";
     }
     profile.worldsSaved=Math.max(profile.worldsSaved,run.worldsSavedCount||0);
     if(needsReward)reward();
     if(acquired&&(hadUnpausedSave||needsReward||profile.worldsSaved!==previousWorldsSaved))queueSave();
   }else{
     run=null;
   }
   if(acquired){
    tab=run?.pendingEncounter?"scene":isDebug?"world":"scene";
    saveError=false;restoreError=false;
    scenePanel=run?.pendingEncounter?.controller==="choice"?"encounter":"";
    if(run?.pendingEncounter)sceneWorldId="lingzai";
    else {
     // Older saves may already contain a choice that was never surfaced.
     // Reopening the dialog must not re-run the choice or advance a day.
     pauseForDecision();
    }
   }
 }catch(error){
   restoreError=true;
   console.error("恢复存档失败",error);
   if(acquired)await session.release();
   sessionStatus="readonly";
 }
 resetDayClock();
 render();
 if(acquired&&resumeAiEncounter)void runEncounterWithAI();
 else if(acquired&&settleRecoveredEncounter)void commitEncounterResult();
}
claimSession();
