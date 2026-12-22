import { analyzeReportTemplate } from './report-template.mjs';

export const RECORDS_KEY = 'form-counter-pwa-prod-v1';
export const SETTINGS_KEY = 'form-counter-pwa-prod-settings-v2';

export const REPORT_TEMPLATE_KEY = 'form-counter-pwa-prod-report-template-v1';
const REPORT_TEMPLATE_VERSION = 1;

export class StorageError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'StorageError';
    this.code = code;
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isDateKey(key) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key) || key.startsWith('0000-')) {
    return false;
  }
  const date = new Date(key + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === key;
}

function validateRecords(records) {
  return Object.entries(records).every(([day, counts]) =>
    isDateKey(day) &&
    isObject(counts) &&
    Object.keys(counts).length === 2 &&
    ['sent', 'failed'].every(field =>
      Object.hasOwn(counts, field) &&
      Number.isSafeInteger(counts[field]) &&
      counts[field] >= 0
    ) &&
    Number.isSafeInteger(counts.sent + counts.failed)
  );
}

function parse(raw, key) {
  try {
    const value = JSON.parse(raw);
    if (!isObject(value) || (key === RECORDS_KEY && !validateRecords(value))) {
      throw new TypeError('Unexpected stored value.');
    }
    if (key === REPORT_TEMPLATE_KEY) {
      if (Number.isSafeInteger(value.version) && value.version !== REPORT_TEMPLATE_VERSION) {
        throw new StorageError('unsupported-template-version', 'The stored report template version is unsupported.');
      }
      if (value.version !== REPORT_TEMPLATE_VERSION || Object.keys(value).length !== 2 ||
          !Object.hasOwn(value, 'template') ||
          (value.template !== null && analyzeReportTemplate(value.template).error)) {
        throw new TypeError('Unexpected report template.');
      }
    }
    return value;
  } catch (cause) {
    if (cause instanceof StorageError) throw cause;
    throw new StorageError('invalid-data', 'Stored data could not be validated.', cause);
  }
}

function emptyValue(key) {
  return key === REPORT_TEMPLATE_KEY ? { version: REPORT_TEMPLATE_VERSION, template: null } : {};
}

export function createStorage({
  getStorage = () => globalThis.localStorage,
  getLocks = () => globalThis.navigator?.locks,
  allowCreateRecords = false,
  canCreateRecords = () => allowCreateRecords,
} = {}) {
  const snapshots = new WeakMap();

  function readRaw(key) {
    try {
      return getStorage().getItem(key);
    } catch (cause) {
      throw new StorageError('read-failed', 'Local storage could not be read.', cause);
    }
  }

  function snapshot(key, raw) {
    const result = {
      status: raw === null ? 'missing' : 'loaded',
      value: raw === null ? emptyValue(key) : parse(raw, key),
    };
    snapshots.set(result, { key, raw });
    return result;
  }

  async function save(key, base, value) {
    const expected = snapshots.get(base);
    if (!expected || expected.key !== key) {
      throw new StorageError('invalid-snapshot', 'Load the corresponding storage before saving.');
    }

    let nextRaw;
    try {
      nextRaw = JSON.stringify(value);
      parse(nextRaw, key);
    } catch (cause) {
      throw new StorageError('invalid-input', 'The proposed data could not be validated.', cause);
    }

    let locks;
    try {
      locks = getLocks();
    } catch (cause) {
      throw new StorageError('lock-unavailable', 'Exclusive storage access is unavailable.', cause);
    }
    if (typeof locks?.request !== 'function') {
      throw new StorageError('lock-unavailable', 'Exclusive storage access is unavailable.');
    }

    let wrote = false;
    try {
      return await locks.request(key, { mode: 'exclusive' }, async () => {
        const currentRaw = readRaw(key);
        if (currentRaw !== expected.raw) {
          throw new StorageError('conflict', 'Stored data changed. Reload and reconcile before saving.');
        }

        if (key === RECORDS_KEY) {
          if (currentRaw === null && !canCreateRecords()) {
            throw new StorageError('unconfirmed-empty', 'Confirm a new storage before creating history.');
          }
          if (currentRaw !== null) {
            const next = JSON.parse(nextRaw);
            if (Object.keys(parse(currentRaw, key)).some(day => !Object.hasOwn(next, day))) {
              throw new StorageError('history-removal', 'Saving cannot remove an existing date.');
            }
          }
        }

        if (nextRaw !== currentRaw) {
          try {
            getStorage().setItem(key, nextRaw);
            wrote = true;
          } catch (cause) {
            throw new StorageError('write-failed', 'Local storage could not be written.', cause);
          }
        }
        return snapshot(key, nextRaw);
      });
    } catch (cause) {
      if (wrote) {
        throw new StorageError('commit-unknown', 'Storage was written but acknowledgement failed.', cause);
      }
      if (cause instanceof StorageError) throw cause;
      throw new StorageError('lock-unavailable', 'Exclusive storage access is unavailable.', cause);
    }
  }

  return {
    loadRecords: () => snapshot(RECORDS_KEY, readRaw(RECORDS_KEY)),
    loadReportTemplate: () => snapshot(REPORT_TEMPLATE_KEY, readRaw(REPORT_TEMPLATE_KEY)),
    saveReportTemplate: (base, template) => save(REPORT_TEMPLATE_KEY, base, {
      version: REPORT_TEMPLATE_VERSION,
      template,
    }),
    resetReportTemplate: base => save(REPORT_TEMPLATE_KEY, base, emptyValue(REPORT_TEMPLATE_KEY)),
    loadSettings: () => snapshot(SETTINGS_KEY, readRaw(SETTINGS_KEY)),
    saveRecords: (base, records) => save(RECORDS_KEY, base, records),
    saveSettings: (base, settings) => save(SETTINGS_KEY, base, settings),
    resetSettings: base => save(SETTINGS_KEY, base, {}),
  };
}
