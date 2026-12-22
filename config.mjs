export const defaults = Object.freeze({
  numberFont: 'orbitron', palette: 'standard', speed: '0.5', countStyle: 'classic',
  motion: true, rings: true, glow: true, feedback: true, ripple: true, transition: true,
  sound: false, volume: 30,
});
const options = {
  numberFont: ['orbitron', 'noto', 'system'],
  palette: ['standard', 'contrast'],
  speed: ['0.5', '0.75', '1', '1.5'],
  countStyle: ['classic', 'standard', 'metallic'],
};

export function validSetting(key, value) {
  if (Object.hasOwn(options, key)) return options[key].includes(value);
  if (key === 'volume') return Number.isInteger(value) && value >= 0 && value <= 100;
  return Object.hasOwn(defaults, key) && typeof value === 'boolean';
}

export function effectiveSettings(value) {
  return Object.fromEntries(Object.entries(defaults).map(([key, fallback]) =>
    [key, validSetting(key, value[key]) ? value[key] : fallback]));
}

export function createConfig(store) {
  let base;
  let applied = { ...defaults };
  let draft = { ...defaults };
  let resetting = false;
  let busy = false;

  function load() {
    base = store.loadSettings();
    applied = effectiveSettings(base.value);
    draft = { ...applied };
    resetting = false;
  }

  return {
    load,
    get applied() { return { ...applied }; },
    get draft() { return { ...draft }; },
    get busy() { return busy; },
    get dirty() { return resetting || Object.keys(defaults).some(key => draft[key] !== applied[key]); },
    set(key, value) {
      if (!busy && validSetting(key, value)) draft[key] = value;
    },
    reset() {
      if (!busy) {
        draft = { ...defaults };
        resetting = true;
      }
    },
    discard() {
      if (!busy) {
        draft = { ...applied };
        resetting = false;
      }
    },
    async save() {
      if (!base || busy) return;
      busy = true;
      try {
        const reset = resetting && Object.keys(defaults).every(key => draft[key] === defaults[key]);
        const next = reset ? await store.resetSettings(base) :
          await store.saveSettings(base, { ...(resetting ? {} : base.value), ...draft });
        base = next;
        applied = effectiveSettings(base.value);
        draft = { ...applied };
        resetting = false;
        return reset ? 'reset' : 'saved';
      } finally {
        busy = false;
      }
    },
  };
}
