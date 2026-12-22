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
  let metallicFadeId = 0;
  let metallicSlideId = 0;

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

  function withTransient(node, parent, frames, options, channel, target = node) {
    parent.append(node);
    transient.add(node);
    const animation = animate(target, frames, options, channel);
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
    const metallicSlide = getSettings().countStyle === 'metallic' && getSettings().palette !== 'contrast';
    const slide = animate(number, [
      // Keep the established position/time curve, but do not dim the
      // metallic face while its clipped gradient is being composited.
      { transform: 'translateY(' + (delta > 0 ? '.45em' : '-.45em') + ')', opacity: metallicSlide ? 1 : .45 },
      { transform: 'translateY(0)', opacity: 1 },
    ], { duration: ms('slide'), easing: 'cubic-bezier(.15,.75,.25,1)' }, number);
    if (metallicSlide) {
      const marker = String(++metallicSlideId);
      number.setAttribute('data-metallic-slide', marker);
      const clear = () => {
        if (number.getAttribute('data-metallic-slide') === marker) number.removeAttribute('data-metallic-slide');
      };
      slide?.finished.then(clear, clear);
    } else number.removeAttribute('data-metallic-slide');
    const face = panel.querySelector('.count-face');
    const { glow, countStyle } = getSettings();
    if (glow && countStyle !== 'standard' && countStyle !== 'metallic') animate(face, [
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

  function confirmation(panel, number, { confirmed, pulse, expired, interrupted }) {
    const wasConfirmed = panel.hasAttribute('data-count-confirmed');
    const color = 'confirmation-color-' + panel.id;
    const glow = 'confirmation-glow-' + panel.id;
    const sweep = 'confirmation-sweep-' + panel.id;
    if (wasConfirmed !== confirmed) panel.toggleAttribute('data-count-confirmed', confirmed);
    if (wasConfirmed !== confirmed || pulse || interrupted) byChannel.get(color)?.cancel();
    if (!confirmed && (wasConfirmed || interrupted)) {
      byChannel.get(glow)?.cancel();
      byChannel.get(sweep)?.cancel();
      if (wasConfirmed && expired && !interrupted) animate(number,
        [{ color: 'var(--confirmation-ink)' }, { color: 'var(--count-ink)' }],
        { duration: 300, easing: 'ease-out' }, color);
    }
    if (!pulse || !enabled() || !getSettings().glow) return;

    const face = panel.querySelector('.count-face');
    animate(face, [
      { boxShadow: '0 7px 0 var(--side), inset 0 0 20px 4px #ffffffb3' },
      { boxShadow: '0 7px 0 var(--side), inset 0 0 0 0 #ffffff00' },
    ], { duration: 650 }, glow);

    const overlay = document.createElement('span');
    overlay.className = 'count-confirmation-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    const light = document.createElement('span');
    overlay.append(light);
    const sweepParent = getSettings().palette === 'contrast' ? face : panel;
    withTransient(overlay, sweepParent, [
      { transform: 'translateX(-160%)', opacity: 0 },
      { opacity: .72, offset: .2 },
      { opacity: .72, offset: .8 },
      { transform: 'translateX(320%)', opacity: 0 },
    ], { duration: 650, easing: 'linear' }, sweep, light);
  }

  function metallic(number, { confirmed, pulse, expired, interrupted, palette = 'a', points = 4 }) {
    const channel = 'metallic-' + number.id;
    const previous = number.hasAttribute('data-metallic');
    const fading = number.hasAttribute('data-metallic-fade');
    if (!confirmed && fading && expired && !interrupted) return;
    if (confirmed || interrupted) number.removeAttribute('data-metallic-fade');
    if (pulse || previous !== confirmed || interrupted || (confirmed && fading)) byChannel.get(channel)?.cancel();

    if (confirmed) {
      number.setAttribute('data-metallic', palette === 'b' ? 'b' : 'a');
      number.setAttribute('data-metallic-points', points === 6 ? '6' : '4');
      number.toggleAttribute('data-metallic-static', Boolean(getSettings().glow));
      if (pulse && getSettings().glow) animate(number, [
        { '--metallic-sweep': '-115%', '--metallic-sparkle': '0%' },
        { '--metallic-sparkle': '50%', offset: .4 },
        { '--metallic-sweep': '185%', '--metallic-sparkle': '0%' },
      ], { duration: 650, easing: 'linear' }, channel);
      return;
    }

    const clear = () => {
      number.removeAttribute('data-metallic');
      number.removeAttribute('data-metallic-points');
      number.removeAttribute('data-metallic-static');
    };
    if (previous && expired && !interrupted) {
      const animation = animate(number, [
        { '--metallic-strength': '100%' }, { '--metallic-strength': '0%' },
      ], { duration: 300, easing: 'ease-out' }, channel);
      if (animation) {
        const marker = String(++metallicFadeId);
        number.setAttribute('data-metallic-fade', marker);
        const finish = () => {
          // A newer pulse or recovery owns the same channel after replacement.
          if (number.getAttribute('data-metallic-fade') === marker) {
            number.removeAttribute('data-metallic-fade');
            clear();
          }
        };
        animation.finished.then(finish, finish);
        return;
      }
    }
    clear();
  }

  function clearConfirmation(panel, number) {
    for (const channel of [
      'confirmation-color-' + panel.id, 'confirmation-glow-' + panel.id,
      'confirmation-sweep-' + panel.id, 'metallic-' + number.id,
    ]) byChannel.get(channel)?.cancel();
    panel.removeAttribute('data-count-confirmed');
    number.removeAttribute('data-metallic');
    number.removeAttribute('data-metallic-points');
    number.removeAttribute('data-metallic-static');
    number.removeAttribute('data-metallic-fade');
    panel.querySelectorAll?.('.count-confirmation-overlay').forEach(node => node.remove());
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

  return { press, count, confirmation, metallic, clearConfirmation, navigation, bars, mission, cancel, enabled };
}
