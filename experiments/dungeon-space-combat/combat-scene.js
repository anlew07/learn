import { ROOM, ENEMY_TYPES, WEAPON_TYPES } from './engine.js';
import { renderLungeCue } from './lunge-cue.js';

const ROOMS = [
  { floor: '#29392f', tile: '#344439', seam: '#233129', wall: '#60745a', trim: '#91a37a' },
  { floor: '#293a2b', tile: '#344a32', seam: '#233127', wall: '#617548', trim: '#9aab68' },
  { floor: '#343040', tile: '#41394c', seam: '#2c2937', wall: '#756382', trim: '#b19baf' },
];

const HERO = [
  '....4444....',
  '...444444...',
  '...433334...',
  '...433334...',
  '....3333....',
  '..11222211..',
  '.1122222211.',
  '.1322222231.',
  '..12222221..',
  '..11555511..',
  '..11111111..',
  '...11..11...',
  '...55..55...',
  '..555..555..',
];

const MONSTERS = {
  spitter: [
    '....22.22....',
    '...2211122...',
    '..211111112..',
    '.21134343112.',
    '2111111111112',
    '2111133311112',
    '.21133333112.',
    '..211111112..',
    '.22.22222.22.',
    '22...2.2...22',
  ],
  chaser: [
    '..2........2...',
    '.22.......22...',
    '.21222222212...',
    '21111111111122.',
    '211131111311112',
    '211111111111112',
    '.2111114444112.',
    '..21111111112..',
    '...222222222...',
    '...2.2...2.2...',
    '..22.2..22.2...',
  ],
  brute: [
    '....222222....',
    '...22111122...',
    '...21311312...',
    '...21111112...',
    '..2224444222..',
    '.221144441122.',
    '22111444411122',
    '21112444421112',
    '21112111121112',
    '22222222222222',
    '..2111111112..',
    '..2111111112..',
    '..2222..2222..',
    '..2112..2112..',
    '.22222..22222.',
  ],
};

function label(ctx, value, x, y, color = '#f4ead7', size = 11) {
  ctx.font = 'bold ' + size + 'px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#111713';
  ctx.lineWidth = 3;
  ctx.strokeText(value, x, y);
  ctx.fillStyle = color;
  ctx.fillText(value, x, y);
}

function pixelSprite(ctx, x, y, sprite, colors, scale = 2) {
  const width = Math.max(...sprite.map(row => row.length));
  const left = Math.round(x - width * scale / 2);
  const top = Math.round(y - sprite.length * scale / 2);
  for (let row = 0; row < sprite.length; row += 1) {
    for (let col = 0; col < sprite[row].length; col += 1) {
      const color = colors[sprite[row][col]];
      if (!color) continue;
      ctx.fillStyle = color;
      ctx.fillRect(left + col * scale, top + row * scale, scale, scale);
    }
  }
}

function shadow(ctx, actor, radius = 12) {
  ctx.fillStyle = '#0d161180';
  ctx.beginPath();
  ctx.ellipse(actor.x, actor.y + 10, radius, 5, 0, 0, Math.PI * 2);
  ctx.fill();
}

function line(ctx, a, b, color, width = 2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
}

function ring(ctx, center, radius, color, width = 2, start = 0, end = Math.PI * 2) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, start, end);
  ctx.stroke();
}

function floor(ctx, index) {
  const palette = ROOMS[index] ?? ROOMS[0];
  const { width, height } = ROOM;
  ctx.fillStyle = palette.floor;
  ctx.fillRect(0, 0, width, height);
  for (let y = 24; y < height - 24; y += 24) {
    for (let x = 24; x < width - 24; x += 24) {
      const offset = (y / 24) % 2 ? 6 : 0;
      const left = x + offset;
      const w = Math.min(20, width - 24 - left);
      if (w <= 0) continue;
      ctx.fillStyle = palette.tile;
      ctx.fillRect(left, y, w, 18);
      ctx.fillStyle = palette.seam;
      ctx.fillRect(left, y + 18, w, 2);
    }
  }
  ctx.strokeStyle = palette.wall;
  ctx.lineWidth = 10;
  ctx.strokeRect(12, 12, width - 24, height - 24);
  ctx.strokeStyle = palette.trim;
  ctx.lineWidth = 2;
  ctx.strokeRect(7, 7, width - 14, height - 14);
  // Decoration is outside the actor bounds, never an invisible obstacle.
  for (const x of [26, width - 34]) {
    ctx.fillStyle = '#171b19';
    ctx.fillRect(x, 8, 8, 12);
    ctx.fillStyle = '#d7a969';
    ctx.fillRect(x + 2, 10, 4, 5);
  }
  ctx.fillStyle = '#111914';
  ctx.fillRect(140, height - 18, 40, 12);
  ctx.fillStyle = palette.trim;
  ctx.fillRect(138, height - 20, 44, 3);
}

function drawTelegraph(ctx, enemy, type) {
  if (enemy.hp <= 0 || enemy.windup <= 0) return;
  const center = { x: enemy.targetX, y: enemy.targetY };
  const radius = type.impactReach ?? type.reach;
  ctx.fillStyle = '#e0a84a33';
  ctx.beginPath();
  ctx.arc(center.x, center.y, radius, 0, Math.PI * 2);
  ctx.fill();
  ring(ctx, center, radius, '#e5bd75', 2);
  const progress = Math.max(0, Math.min(1, 1 - enemy.windup / type.windup));
  ring(ctx, center, radius + 3, '#ffebad', 2, -Math.PI / 2, -Math.PI / 2 + progress * Math.PI * 2);
  if (enemy.lunge) {
    ctx.save();
    ctx.setLineDash([4, 4]);
    line(ctx, enemy, center, '#e5bd75');
    ctx.restore();
  }
  label(ctx, enemy.lunge ? '扑击落点' : '危险区域', center.x, Math.max(14, center.y - radius - 6), '#ffebad', 10);
}

function drawHero(ctx, player, enemy, hurt) {
  const weapon = WEAPON_TYPES[player.weapon];
  shadow(ctx, player);
  pixelSprite(ctx, player.x, player.y, HERO, {
    1: '#34332c', 2: hurt ? '#df9a85' : weapon.color, 3: '#efd3ae', 4: '#7f6246', 5: '#b79b70',
  });
  const angle = Math.atan2(enemy.y - player.y, enemy.x - player.x);
  ctx.save();
  ctx.translate(Math.round(player.x), Math.round(player.y));
  ctx.rotate(angle);
  const length = player.weapon === 'spear' ? 25 : player.weapon === 'staff' ? 19 : 17;
  ctx.fillStyle = '#92754a';
  ctx.fillRect(5, 4, length, 3);
  ctx.fillStyle = player.weapon === 'staff' ? '#b6b0ef' : '#e2e9e4';
  if (player.weapon === 'spear') ctx.fillRect(length + 3, 2, 7, 7);
  else if (player.weapon === 'staff') ctx.fillRect(length + 3, 1, 8, 9);
  else {
    ctx.fillRect(11, 3, 13, 4);
    ctx.fillRect(9, 1, 3, 8);
  }
  ctx.restore();
  label(ctx, '你', player.x, Math.max(13, player.y - 20), '#f6e3ad', 11);
}

function drawMonster(ctx, enemy, type, hurt) {
  if (enemy.hp <= 0) return;
  shadow(ctx, enemy, enemy.kind === 'brute' ? 17 : 13);
  pixelSprite(ctx, enemy.x, enemy.y, MONSTERS[enemy.kind], {
    1: hurt ? '#f0c6a1' : type.color,
    2: '#252820',
    3: enemy.enraged ? '#f79b6d' : '#e8d989',
    4: enemy.enraged ? '#c66b55' : '#a3b2ac',
  });
  ctx.fillStyle = '#1c1718';
  ctx.fillRect(enemy.x - 15, enemy.y - 19, 30, 4);
  ctx.fillStyle = enemy.enraged ? '#e1966d' : '#db997f';
  ctx.fillRect(enemy.x - 15, enemy.y - 19, 30 * enemy.hp / enemy.maxHp, 4);
  label(ctx, enemy.enraged ? type.name + '·狂怒' : type.name, enemy.x, Math.max(13, enemy.y - 23), '#f2e5d3', 10);
}

function drawEffect(ctx, effect, elapsed, reducedMotion) {
  const age = Math.max(0, Math.min(1, (elapsed - effect.at) / effect.duration));
  const offset = reducedMotion ? 0 : age * 13;
  ctx.save();
  ctx.globalAlpha = 1 - age * 0.7;
  if (effect.kind === 'attack') {
    const { from, to, weapon, amount, combos } = effect;
    const color = combos.length ? '#ffe195' : WEAPON_TYPES[weapon].color;
    if (!reducedMotion && age < 0.5) {
      if (weapon === 'shortblade') {
        const angle = Math.atan2(to.y - from.y, to.x - from.x);
        ring(ctx, from, Math.hypot(to.x - from.x, to.y - from.y), color, 4, angle - 0.44, angle + 0.44);
      } else if (weapon === 'spear') {
        line(ctx, from, to, color, 3);
        ring(ctx, to, 6 + age * 8, '#f6ecbd', 2);
      } else {
        line(ctx, from, to, '#c3b4f0', 2);
        ring(ctx, to, 7 + age * 10, '#c3b4f0', 3);
      }
    }
    label(ctx, '−' + amount, to.x, Math.max(15, to.y - 30 - offset), '#ffdfa0', 15);
    if (combos.length) label(ctx, combos.join(' · '), to.x, Math.max(12, to.y - 46 - offset), '#ffe195', 10);
  } else if (effect.kind === 'impact') {
    if (!reducedMotion && age < 0.55) ring(ctx, effect.center, effect.radius, '#eea66c', 3);
    label(ctx, effect.hit ? '−' + effect.amount : '落空', effect.target.x,
      Math.max(15, effect.target.y - 30 - offset), effect.hit ? '#ff9b88' : '#b8d9be', 14);
  } else if (effect.kind === 'dodge') {
    if (!reducedMotion) ring(ctx, effect.from, 12 + age * 5, '#b1d2b7', 2);
    label(ctx, '侧闪', effect.to.x, Math.min(ROOM.height - 10, effect.to.y + 27), '#c2dfcd', 10);
  } else if (effect.kind === 'rage') {
    label(ctx, '狂怒！', effect.center.x, Math.max(14, effect.center.y - 41 - offset), '#ffba7c', 14);
  }
  ctx.restore();
}

export function renderCombatScene(ctx, state, feedback, reducedMotion = false) {
  const { combat } = state;
  const { player, enemy } = combat;
  const enemyType = ENEMY_TYPES[enemy.kind];
  ctx.save();
  ctx.clearRect(0, 0, ROOM.width, ROOM.height);
  floor(ctx, state.roomIndex);
  drawTelegraph(ctx, enemy, enemyType);
  const effects = feedback.combat === combat ? feedback.effects : [];
  const recent = kind => !reducedMotion && effects.some(effect =>
    effect.kind === kind && combat.elapsed - effect.at < 0.11 && (kind !== 'impact' || effect.hit),
  );
  drawMonster(ctx, enemy, enemyType, recent('attack'));
  drawHero(ctx, player, enemy, recent('impact'));
  for (const effect of effects) drawEffect(ctx, effect, combat.elapsed, reducedMotion);
  const message = {
    ready: '等待出发', reward: '精英战胜利', won: '探索完成',
    lost: '冒险者倒下', paused: '已暂停', choice: '房间清理完成',
  }[state.phase];
  if (message) {
    ctx.fillStyle = '#142017df';
    ctx.fillRect(66, 163, 188, 38);
    label(ctx, message, 160, 186, state.phase === 'lost' ? '#f2a995' : '#f6dda1', 16);
  }
  renderLungeCue(ctx.canvas, combat, feedback);
  ctx.restore();
}
