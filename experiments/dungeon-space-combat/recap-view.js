import { BLESSING_TYPES, ELITE_REWARDS, WEAPON_TYPES } from './engine.js';
import { summarizeDungeonSession } from './session.js';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function stat(label, value) {
  const item = element('div', undefined, 'run-recap-stat');
  item.append(element('strong', value), element('small', label));
  return item;
}

function row(label, value) {
  const item = element('div', undefined, 'run-recap-room');
  item.append(element('span', label), element('span', value));
  return item;
}

function names(ids, catalog) {
  return ids.map(id => catalog[id].name).join('、') || '无';
}

export function renderDungeonRecap(ui, session) {
  const last = session.lastRunSummary;
  const complete = session.phase === 'complete';
  const visible = last && (complete || session.phase === 'between-runs' || session.phase === 'failed');
  ui.runRecap.hidden = !visible;
  if (!visible) return;

  const recap = complete ? summarizeDungeonSession(session) : last;
  ui.runRecapTitle.textContent = complete ? '本次挑战总结' : session.phase === 'failed' ? '本趟冒险记录' : '上一趟战绩';
  ui.runRecapHint.textContent = complete ? '全部冒险合计 · 按趟回顾' : '本趟房间与战斗的实际结算';
  ui.runRecapStats.replaceChildren(
    stat('房间', `${recap.roomsCleared}/${recap.roomsTotal}`),
    stat('造成伤害', recap.damageDealt),
    stat('承受伤害', recap.damageTaken),
    stat('攻击次数', recap.attacks),
    stat('侧闪尝试', recap.dodgeAttempts),
    stat('战斗用时', `${recap.elapsedSeconds.toFixed(1)}秒`),
  );

  const rows = complete
    ? session.runSummaries.map(run => row(
      `第 ${run.runNumber} 趟 · ${WEAPON_TYPES[run.weaponKind].name}`,
      `输出 ${run.damageDealt} · 承伤 ${run.damageTaken} · ${run.elapsedSeconds.toFixed(1)}秒`,
    ))
    : last.rooms.map(room => row(
      `${room.roomIndex + 1}. ${room.roomName} · ${room.enemyName}`,
      `${room.result === 'won' ? '清除' : '失败'} · 输出 ${room.damageDealt} · 承伤 ${room.damageTaken} · 余命 ${room.remainingHp}`,
    ));
  ui.runRecapRooms.replaceChildren(...rows);
  ui.runRecapBuild.textContent = complete
    ? `最终刻印：${names(session.awakenings, ELITE_REWARDS)}`
    : `本趟祝福：${names(last.blessings, BLESSING_TYPES)} · 已有刻印：${names(last.awakenings, ELITE_REWARDS)}`;
}
