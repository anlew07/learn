const captions = new WeakMap();

// Describe the most recent lunge, never a counterfactual hit or a whole-room no-damage claim.
export function getLungeCueText(feedback, combat) {
  if (feedback.combat !== combat || combat.enemy.kind !== 'chaser') return '';
  const cue = feedback.lungeCue;
  if (!cue) return '';
  if (cue.kind === 'warning') return '扑击预警 · 落点已锁定';
  if (cue.kind === 'stopped') return '抢先击败 · 这次扑击终止';
  if (cue.kind === 'hit') return `扑击命中 · 生命 −${cue.hpLoss}`;
  if (cue.kind === 'miss') return '这次扑击落空';
  return '';
}

// A DOM caption stays readable when the canvas scales down on a narrow phone.
// It is absolute, non-interactive, and only changes its live text on an actual event.
export function renderLungeCue(canvas, combat, feedback) {
  if (!canvas?.ownerDocument || !canvas.parentElement) return;
  const text = getLungeCueText(feedback, combat);
  let caption = captions.get(canvas);
  if (!caption && !text) return;
  if (!caption) {
    caption = canvas.ownerDocument.createElement('div');
    caption.dataset.lungeCue = '';
    caption.setAttribute('role', 'status');
    caption.setAttribute('aria-live', 'polite');
    caption.setAttribute('aria-atomic', 'true');
    caption.style.cssText = 'position:absolute;top:8px;left:8px;right:8px;padding:6px 8px;'
      + 'border:1px solid #d6b779;border-radius:5px;background:#142017f2;color:#f4ead7;'
      + 'font:bold 12px/1.35 system-ui,sans-serif;text-align:center;pointer-events:none;';
    canvas.after(caption);
    captions.set(canvas, caption);
  }
  caption.hidden = !text;
  if (caption.textContent !== text) caption.textContent = text;
}
