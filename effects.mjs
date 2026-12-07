export const timing = Object.freeze({
  slide: 400, glow: 480, feedback: 960, hud: 650,
  transition: 600, bar: 800, stagger: 70, log: 320,
});

export function duration(base, speed) {
  return base * 0.5 / Number(speed || 0.5);
}

export function createEffects({ document, getSettings, reduced }) {
  const active = new Set();
  const byChannel = new Map();
  const transient = new Set();
  let clearNavigationExit;

  const enabled = () => getSettings().motion && !reduced() && !document.hidden;
  const ms = key => duration(timing[key], getSettings().speed);

  function animate(node, frames, options, channel) {
    if (!node || !enabled()) return;
    try {
      if (channel) byChannel.get(channel)?.cancel();
      const animation = node.animate(frames, options);
      active.add(animation);
      if (channel) byChannel.set(channel, animation);
      const done = () => {
        active.delete(animation);
        if (byChannel.get(channel) === animation) byChannel.delete(channel);
      };
      animation.finished.then(done, done);
      return animation;
    } catch {
      return undefined;
    }
  }

  function withTransient(node, parent, frames, options, channel) {
    parent.append(node);
    transient.add(node);
    const animation = animate(node, frames, options, channel);
    const remove = () => { node.remove(); transient.delete(node); };
    if (animation) animation.finished.then(remove, remove);
    else remove();
  }

  function press(button, event, ripple) {
    if (!enabled() || button.disabled || event.button !== 0 || event.isPrimary === false) return;
    const face = button.querySelector('.count-face');
    animate(face, [
      { transform: 'translateY(0) scale(1)' },
      { transform: 'translateY(4px) scale(.955)', offset: .28 },
      { transform: 'translateY(0) scale(1)' },
    ], { duration: duration(180, getSettings().speed), easing: 'ease-out' }, face);
    if (!ripple || !getSettings().ripple) return;
    const rect = button.getBoundingClientRect();
    const node = document.createElement('span');
    node.className = 'count-ripple';
    node.setAttribute('aria-hidden', 'true');
    node.style.left = event.clientX - rect.left + 'px';
    node.style.top = event.clientY - rect.top + 'px';
    node.style.width = Math.hypot(rect.width, rect.height) * 2 + 'px';
    withTransient(node, button, [
      { opacity: .6, transform: 'translate(-50%, -50%) scale(0)' },
      { opacity: 0, transform: 'translate(-50%, -50%) scale(1)' },
    ], { duration: ms('glow'), easing: 'ease-out' }, 'ripple-' + button.id);
  }

  function count(button, number, panel, delta) {
    if (!enabled()) return;
    animate(number, [
      { transform: 'translateY(' + (delta > 0 ? '.45em' : '-.45em') + ')', opacity: .45 },
      { transform: 'translateY(0)', opacity: 1 },
    ], { duration: ms('slide'), easing: 'cubic-bezier(.15,.75,.25,1)' }, number);
    const face = panel.querySelector('.count-face');
    if (getSettings().glow) animate(face, [
      { boxShadow: '0 7px 0 var(--side), inset 0 0 20px 4px #ffffffd9' },
      { boxShadow: '0 7px 0 var(--side), inset 0 0 0 0 #ffffff00' },
    ], { duration: ms('glow') }, 'glow-' + panel.id);
    if (getSettings().feedback) {
      button.querySelector('.count-feedback')?.remove();
      const node = document.createElement('span');
      node.className = 'count-feedback';
      node.setAttribute('aria-hidden', 'true');
      node.textContent = delta > 0 ? '+1' : '−1';
      withTransient(node, button, [
        { transform: 'translateY(.2em)', opacity: 1 },
        { transform: 'translateY(-1.35em)', opacity: 0 },
      ], { duration: ms('feedback'), easing: 'ease-out' }, 'feedback-' + button.id);
    }
  }

  function navigation(nav, selected, destination, frame, backing) {
    if (!enabled() || !getSettings().transition) return;
    const total = ms('transition');
    if (!backing) {
      const rect = selected.getBoundingClientRect();
      if (rect.width && rect.height) {
        const node = document.createElement('div');
        node.className = 'nav-ghost';
        node.setAttribute('aria-hidden', 'true');
        Object.assign(node.style, { left: rect.left + 'px', top: rect.top + 'px',
          width: rect.width + 'px', height: rect.height + 'px',
          background: globalThis.getComputedStyle(selected).background });
        node.textContent = selected.textContent;
        withTransient(node, document.body, [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: 'translateY(10px) scale(1.45)' },
        ], { duration: total * .64, easing: 'ease-out' });
      }

      const navRect = nav.getBoundingClientRect();
      const leaving = [...nav.querySelectorAll('button')].filter(button => button !== selected)
        .map(button => {
          const bounds = button.getBoundingClientRect();
          const direction = bounds.left + bounds.width / 2 < navRect.left + navRect.width / 2 ? -1 : 1;
          return { button, direction };
        });

      const exits = [];
      const clear = () => {
        if (clearNavigationExit !== clear) return;
        clearNavigationExit = undefined;
        nav.removeAttribute('data-exiting');
        selected.removeAttribute('data-selected');
        nav.inert = false;
        for (const key of ['--exit-left', '--exit-top', '--exit-width']) nav.style.removeProperty(key);
        for (const exit of exits) exit.cancel();
      };
      clearNavigationExit = clear;
      nav.inert = true;
      nav.style.setProperty('--exit-left', navRect.left + 'px');
      nav.style.setProperty('--exit-top', navRect.top + 'px');
      nav.style.setProperty('--exit-width', navRect.width + 'px');
      nav.setAttribute('data-exiting', '');
      selected.setAttribute('data-selected', '');
      for (const { button, direction } of leaving) {
        const animation = animate(button, [
          { transform: 'translateX(0)' }, { transform: 'translateX(' + direction * 110 + 'vw)' },
        ], { duration: total * .64, easing: 'ease-in', fill: 'forwards' }, button);
        if (animation) exits.push(animation);
      }
      if (exits.length) Promise.allSettled(exits.map(animation => animation.finished)).then(clear);
      else clear();
    }
    animate(destination, [
      { opacity: .72, transform: backing ? 'translateY(-5px) scale(1.012)' : 'translateY(10px) scale(.99)' },
      { opacity: 1, transform: 'translateY(0) scale(1)' },
    ], { duration: total, easing: 'ease-out' }, 'navigation');
    animate(frame, [{ opacity: .78, transform: 'translateY(-3px)' }, { opacity: 1, transform: 'translateY(0)' }],
      { duration: total, easing: 'ease-out' }, 'frame');
    const flash = document.createElement('div');
    flash.className = 'nav-flash';
    flash.setAttribute('aria-hidden', 'true');
    withTransient(flash, document.body, [{ opacity: 0 }, { opacity: .26, offset: .25 }, { opacity: 0 }],
      { duration: total * .6 });
  }

  function bars(root) {
    if (!enabled()) return;
    [...root.querySelectorAll('.record-bar')].forEach((bar, index) => animate(bar,
      [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }],
      { duration: ms('bar'), delay: Math.min(index, 30) * ms('stagger'), fill: 'backwards', easing: 'ease-out' }, bar));
  }

  function mission(item, scan) {
    animate(item, [{ transform: 'translateX(-.8rem)', opacity: .5 }, { transform: 'translateX(0)', opacity: 1 }],
      { duration: ms('log'), easing: 'ease-out' });
    animate(scan, [{ transform: 'translateX(-120%)' }, { transform: 'translateX(120%)' }],
      { duration: ms('glow'), easing: 'ease-out' });
  }

  function cancel() {
    clearNavigationExit?.();
    for (const animation of active) animation.cancel();
    for (const node of transient) node.remove();
    transient.clear();
  }

  return { press, count, navigation, bars, mission, cancel, enabled };
}
