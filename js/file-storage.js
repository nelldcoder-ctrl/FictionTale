(() => {
  const DB_NAME = 'fictiontale-app-data';
  const STORE_NAME = 'records';
  const LARGE_RECORD_BYTES = 48 * 1024;
  const MARKER = '{"__fictionTaleIndexedDB":1}';
  const values = new Map();
  const generations = new Map();
  const writes = new Map();
  const writeErrors = new Map();
  const corruptedValues = new Map();
  let database = null;
  let storageInitialized = false;
  let localStorageAvailable = false;
  let unavailableIndexedData = false;
  let initializationPromise = null;

  function probeLocalStorage() {
    const key = 'FictionTales.__storage_probe__';
    try {
      localStorage.setItem(key, '1');
      localStorage.removeItem(key);
      return true;
    } catch {
      try {
        localStorage.removeItem(key);
      } catch {
        // The failed probe is reported to the app below.
      }
      return false;
    }
  }

  function isAppKey(key) {
    return key.startsWith('FictionTales.') || key.startsWith('fable.');
  }

  function isMarker(raw) {
    return raw === MARKER;
  }

  function hasUnavailableIndexedData() {
    if (unavailableIndexedData) return true;
    if (database && storageInitialized) return false;
    try {
      return Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
        .some((key) => key && isAppKey(key) && isMarker(localStorage.getItem(key)));
    } catch (error) {
      console.error('Could not check for saved IndexedDB data markers.', error);
      return true;
    }
  }

  function openDatabase() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('IndexedDB is unavailable.'));
        return;
      }
      const request = indexedDB.open(DB_NAME, 1);
      let settled = false;
      request.addEventListener('upgradeneeded', () => {
        if (!request.result.objectStoreNames.contains(STORE_NAME)) {
          request.result.createObjectStore(STORE_NAME);
        }
      });
      request.addEventListener('success', () => {
        if (settled) {
          request.result.close();
          return;
        }
        settled = true;
        database = request.result;
        database.addEventListener('versionchange', () => {
          database.close();
          database = null;
        });
        resolve(database);
      });
      request.addEventListener('error', () => {
        if (settled) return;
        settled = true;
        reject(request.error);
      });
      request.addEventListener('blocked', () => {
        if (settled) return;
        settled = true;
        reject(new Error('Opening IndexedDB was blocked by another open connection.'));
      });
    });
  }

  function requestResult(request) {
    return new Promise((resolve, reject) => {
      request.addEventListener('success', () => resolve(request.result));
      request.addEventListener('error', () => reject(request.error));
    });
  }

  function getRecord(key) {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    return requestResult(transaction.objectStore(STORE_NAME).get(key));
  }

  function getRecords(keys) {
    if (!keys.length) return Promise.resolve(new Map());
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = database.transaction(STORE_NAME, 'readonly');
      } catch (error) {
        reject(error);
        return;
      }

      const records = new Map();
      const objectStore = transaction.objectStore(STORE_NAME);
      keys.forEach((key) => {
        const request = objectStore.get(key);
        request.addEventListener('success', () => records.set(key, request.result), { once: true });
      });
      transaction.addEventListener('complete', () => resolve(records), { once: true });
      transaction.addEventListener('error', () => reject(transaction.error), { once: true });
      transaction.addEventListener('abort', () => {
        reject(transaction.error || new Error('IndexedDB read was aborted.'));
      }, { once: true });
    });
  }

  function putRecord(key, value) {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).put(value, key);
      transaction.addEventListener('complete', resolve, { once: true });
      transaction.addEventListener('error', () => reject(transaction.error), { once: true });
      transaction.addEventListener('abort', () => reject(transaction.error || new Error('IndexedDB write was aborted.')), { once: true });
    });
  }

  function deleteRecord(key) {
    return new Promise((resolve, reject) => {
      const transaction = database.transaction(STORE_NAME, 'readwrite');
      transaction.objectStore(STORE_NAME).delete(key);
      transaction.addEventListener('complete', resolve, { once: true });
      transaction.addEventListener('error', () => reject(transaction.error), { once: true });
      transaction.addEventListener('abort', () => reject(transaction.error || new Error('IndexedDB delete was aborted.')), { once: true });
    });
  }

  function notifyError(key, error) {
    console.error(`Could not save "${key}" in IndexedDB.`, error);
    window.dispatchEvent(new CustomEvent('fictiontale-storage-error', {
      detail: { key, message: error instanceof Error ? error.message : String(error) },
    }));
  }

  function refuseUnavailableIndexedData(key, operation) {
    if (!hasUnavailableIndexedData()) return false;
    const message = `Could not ${operation} "${key}" because previously saved IndexedDB data is unavailable. The saved data was left untouched. Restore browser storage or use a backup before editing or resetting content.`;
    console.error(message);
    window.dispatchEvent(new CustomEvent('fictiontale-storage-error', {
      detail: { key, message },
    }));
    return true;
  }

  function parseJson(raw) {
    try {
      return JSON.parse(raw);
    } catch {
      return undefined;
    }
  }

  function valuesMatch(first, second) {
    try {
      return JSON.stringify(first) === JSON.stringify(second);
    } catch {
      return false;
    }
  }

  function addRecordIfAbsent(key, value) {
    return new Promise((resolve, reject) => {
      let transaction;
      try {
        transaction = database.transaction(STORE_NAME, 'readwrite');
      } catch (error) {
        reject(error);
        return;
      }

      let inserted = false;
      const request = transaction.objectStore(STORE_NAME).add(value, key);
      request.addEventListener('success', () => { inserted = true; }, { once: true });
      request.addEventListener('error', (event) => {
        if (request.error?.name === 'ConstraintError') {
          event.preventDefault();
          event.stopPropagation();
        }
      }, { once: true });
      transaction.addEventListener('complete', () => resolve(inserted), { once: true });
      transaction.addEventListener('error', () => reject(transaction.error), { once: true });
      transaction.addEventListener('abort', () => {
        reject(transaction.error || new Error('IndexedDB migration write was aborted.'));
      }, { once: true });
    });
  }

  async function ensureRecord(key, value) {
    let storedValue = (await getRecords([key])).get(key);
    if (storedValue === undefined) {
      await addRecordIfAbsent(key, value);
      storedValue = (await getRecords([key])).get(key);
    }
    if (storedValue === undefined || !valuesMatch(storedValue, value)) {
      throw new Error(`IndexedDB verification failed for "${key}".`);
    }
  }

  async function runInBatches(items, batchSize, action) {
    for (let offset = 0; offset < items.length; offset += batchSize) {
      await Promise.all(items.slice(offset, offset + batchSize).map(action));
    }
  }

  function getAppStorageSnapshot() {
    const entries = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || !isAppKey(key)) continue;
      const raw = localStorage.getItem(key);
      if (raw !== null) entries.push({ key, raw });
    }
    return entries;
  }

  function reportCorruptedValue(key, raw) {
    if (corruptedValues.has(key)) return;
    corruptedValues.set(key, raw);
    const message = 'Some saved data could not be read. Its original stored value has been preserved. Import a valid backup before editing the affected section.';
    console.error(message, { key });
    window.dispatchEvent(new CustomEvent('fictiontale-storage-error', {
      detail: { key, message, corrupted: true },
    }));
  }

  function isCorrupted(key) {
    return corruptedValues.has(key);
  }

  function getCorruptedKeys() {
    return Array.from(corruptedValues.keys());
  }

  function restoreCorrupted(key) {
    if (!corruptedValues.has(key)) return false;
    try {
      localStorage.setItem(key, corruptedValues.get(key));
      generations.set(key, (generations.get(key) || 0) + 1);
      values.delete(key);
      window.dispatchEvent(new CustomEvent('fictiontale-storage-updated', { detail: { key } }));
      return true;
    } catch (error) {
      console.error(`Could not restore the preserved value for "${key}".`, error);
      return false;
    }
  }

  function clearCorrupted(key) {
    if (!corruptedValues.delete(key)) return false;
    window.dispatchEvent(new CustomEvent('fictiontale-storage-updated', { detail: { key } }));
    return true;
  }

  async function migrateLegacyKeys(entries) {
    const legacyEntries = entries.filter(({ key }) => key.startsWith('fable.'));
    await runInBatches(legacyEntries, 8, async ({ key: legacyKey }) => {
      try {
        const currentKey = `FictionTales.${legacyKey.slice('fable.'.length)}`;
        const legacyRaw = localStorage.getItem(legacyKey);
        if (legacyRaw === null) return;
        const currentRaw = localStorage.getItem(currentKey);
        if (currentRaw !== null) {
          if (currentRaw !== legacyRaw) return;
          if (legacyRaw === MARKER) {
            const records = await getRecords([legacyKey, currentKey]);
            const legacyValue = records.get(legacyKey);
            let currentValue = records.get(currentKey);
            if (legacyValue === undefined) return;
            if (currentValue === undefined) {
              await ensureRecord(currentKey, legacyValue);
              currentValue = (await getRecords([currentKey])).get(currentKey);
            }
            if (!valuesMatch(currentValue, legacyValue)) return;
          }
          await deleteRecord(legacyKey);
          if (localStorage.getItem(legacyKey) === legacyRaw) {
            localStorage.removeItem(legacyKey);
          }
          return;
        }

        if (isMarker(legacyRaw)) {
          const legacyValue = await getRecord(legacyKey);
          if (legacyValue === undefined || localStorage.getItem(currentKey) !== null) return;
          await ensureRecord(currentKey, legacyValue);
          localStorage.setItem(currentKey, MARKER);
        } else if (legacyRaw.length * 2 >= LARGE_RECORD_BYTES) {
          const legacyValue = parseJson(legacyRaw);
          if (legacyValue === undefined) {
            reportCorruptedValue(legacyKey, legacyRaw);
            return;
          }
          if (localStorage.getItem(currentKey) !== null) return;
          await ensureRecord(currentKey, legacyValue);
          localStorage.setItem(currentKey, MARKER);
        } else {
          if (localStorage.getItem(currentKey) !== null) return;
          localStorage.setItem(currentKey, legacyRaw);
          if (localStorage.getItem(currentKey) !== legacyRaw) return;
        }
        await deleteRecord(legacyKey);
        if (localStorage.getItem(legacyKey) === legacyRaw) localStorage.removeItem(legacyKey);
      } catch (error) {
        console.error(`Could not migrate legacy data from "${legacyKey}". The original data was left in place.`, error);
      }
    });
  }

  async function migrateLargeRecords(entries) {
    const currentEntries = entries.filter(({ key }) => key.startsWith('FictionTales.'));
    await runInBatches(currentEntries, 8, async ({ key }) => {
      try {
        const raw = localStorage.getItem(key);
        if (raw === null || isMarker(raw) || raw.length * 2 < LARGE_RECORD_BYTES) return;
        const value = parseJson(raw);
        if (value === undefined) {
          reportCorruptedValue(key, raw);
          return;
        }
        await ensureRecord(key, value);
        if (localStorage.getItem(key) !== raw) return;
        localStorage.setItem(key, MARKER);
      } catch (error) {
        console.error(`Could not migrate "${key}" to IndexedDB. Existing data was left in place.`, error);
      }
    });
  }

  async function loadIndexedRecords(entries) {
    const keys = entries.filter(({ raw }) => isMarker(raw)).map(({ key }) => key);
    for (let offset = 0; offset < keys.length; offset += 100) {
      const batch = keys.slice(offset, offset + 100);
      let records;
      try {
        records = await getRecords(batch);
      } catch (error) {
        records = new Map();
        for (const key of batch) {
          try {
            records.set(key, await getRecord(key));
          } catch (recordError) {
            console.error(`Could not load "${key}" from IndexedDB.`, recordError || error);
          }
        }
      }

      batch.forEach((key) => {
        const value = records.get(key);
        if (value === undefined) {
          unavailableIndexedData = true;
          console.error(`IndexedDB data for "${key}" is missing; the saved marker was preserved.`);
        } else values.set(key, value);
      });
    }
  }

  function scanLocalStorageCorruption(entries) {
    entries.forEach(({ key, raw }) => {
      if (!isMarker(raw) && parseJson(raw) === undefined) {
        reportCorruptedValue(key, raw);
      }
    });
  }

  async function initializeStorage() {
    localStorageAvailable = probeLocalStorage();
    try {
      await openDatabase();
      const initialEntries = getAppStorageSnapshot();
      await migrateLegacyKeys(initialEntries);
      await migrateLargeRecords(initialEntries);
      const finalEntries = getAppStorageSnapshot();
      scanLocalStorageCorruption(finalEntries);
      await loadIndexedRecords(finalEntries);
      storageInitialized = true;
      return true;
    } catch (error) {
      database?.close();
      database = null;
      try {
        unavailableIndexedData = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))
          .some((key) => key && isAppKey(key) && isMarker(localStorage.getItem(key)));
      } catch {
        unavailableIndexedData = true;
      }
      storageInitialized = true;
      console.error('IndexedDB storage could not be initialized. Existing browser data was left in place.', error);
      return false;
    }
  }

  function initialize() {
    if (!initializationPromise) initializationPromise = initializeStorage();
    return initializationPromise;
  }

  function read(key, fallback) {
    if (values.has(key)) return values.get(key);
    let raw;
    try {
      raw = localStorage.getItem(key);
    } catch (error) {
      console.error(`Could not read "${key}" from browser storage.`, error);
      return fallback;
    }
    if (raw === null || isMarker(raw)) return fallback;
    const value = parseJson(raw);
    if (value === undefined) {
      reportCorruptedValue(key, raw);
      return fallback;
    }
    return value;
  }

  function queueWrite(key, generation, serialized, previousValue, hadPreviousValue) {
    window.dispatchEvent(new CustomEvent('fictiontale-storage-pending', { detail: { key } }));
    const previous = writes.get(key) || Promise.resolve();
    const pending = previous.catch(() => {}).then(async () => {
      if (generations.get(key) !== generation) return;
      await putRecord(key, JSON.parse(serialized));
      if (generations.get(key) !== generation) return;
      localStorage.setItem(key, MARKER);
      if (key.startsWith('FictionTales.')) {
        localStorage.removeItem(`fable.${key.slice('FictionTales.'.length)}`);
      }
      if (writeErrors.get(key)?.generation === generation) writeErrors.delete(key);
      window.dispatchEvent(new CustomEvent('fictiontale-storage-updated', { detail: { key } }));
    }).catch((error) => {
      if (generations.get(key) === generation) {
        if (hadPreviousValue) values.set(key, previousValue);
        else values.delete(key);
        writeErrors.set(key, { generation, error });
        notifyError(key, error);
      }
    }).finally(() => {
      if (writes.get(key) === pending) writes.delete(key);
    });
    writes.set(key, pending);
    return pending;
  }

  function write(key, value, { replaceCorrupted = false } = {}) {
    if (refuseUnavailableIndexedData(key, 'save')) return false;
    if (isCorrupted(key) && !replaceCorrupted) {
      reportCorruptedValue(key, corruptedValues.get(key));
      return false;
    }
    let serialized;
    try {
      serialized = JSON.stringify(value);
      if (serialized === undefined) throw new TypeError('Storage values must be JSON serializable.');
    } catch (error) {
      console.error(`Could not serialize "${key}".`, error);
      return false;
    }

    const generation = (generations.get(key) || 0) + 1;
    generations.set(key, generation);
    let previousValue;
    let hadPreviousValue = false;
    try {
      previousValue = read(key, undefined);
      hadPreviousValue = previousValue !== undefined;
    } catch (error) {
      console.warn(`Could not read the previous value for "${key}" before saving.`, error);
    }
    if (database && serialized.length * 2 >= LARGE_RECORD_BYTES) {
      values.set(key, JSON.parse(serialized));
      queueWrite(key, generation, serialized, previousValue, hadPreviousValue);
      return true;
    }

    try {
      localStorage.setItem(key, serialized);
      values.delete(key);
      if (key.startsWith('FictionTales.')) {
        localStorage.removeItem(`fable.${key.slice('FictionTales.'.length)}`);
      }
      if (database) {
        const previous = writes.get(key) || Promise.resolve();
        const pending = previous.catch(() => {}).then(() => {
          if (generations.get(key) === generation) return deleteRecord(key);
          return undefined;
        }).then(() => {
          if (writeErrors.get(key)?.generation === generation) writeErrors.delete(key);
        }).catch((error) => {
          if (generations.get(key) === generation) {
            writeErrors.set(key, { generation, error });
          }
          notifyError(key, error);
        }).finally(() => {
          if (writes.get(key) === pending) writes.delete(key);
        });
        writes.set(key, pending);
      }
      window.dispatchEvent(new CustomEvent('fictiontale-storage-updated', { detail: { key } }));
      requestPersistenceOnce();
      return true;
    } catch (error) {
      if (generations.get(key) === generation) {
        values.delete(key);
      }
      console.error(`Could not save "${key}" in browser storage.`, error);
      return false;
    }
  }

  function remove(key) {
    if (refuseUnavailableIndexedData(key, 'remove')) return false;
    if (isCorrupted(key)) {
      reportCorruptedValue(key, corruptedValues.get(key));
      return false;
    }
    const generation = (generations.get(key) || 0) + 1;
    try {
      localStorage.removeItem(key);
    } catch (error) {
      console.error(`Could not remove "${key}" from browser storage.`, error);
      return false;
    }
    generations.set(key, generation);
    values.delete(key);
    if (database) {
      const previous = writes.get(key) || Promise.resolve();
      const pending = previous.catch(() => {}).then(() => {
        if (generations.get(key) === generation) return deleteRecord(key);
        return undefined;
      }).then(() => {
        if (writeErrors.get(key)?.generation === generation) writeErrors.delete(key);
      }).catch((error) => {
        if (generations.get(key) === generation) {
          writeErrors.set(key, { generation, error });
        }
        notifyError(key, error);
      }).finally(() => {
        if (writes.get(key) === pending) writes.delete(key);
      });
      writes.set(key, pending);
    }
    window.dispatchEvent(new CustomEvent('fictiontale-storage-updated', { detail: { key } }));
    return true;
  }

  function getUsageBytes() {
    let bytes = 0;
    try {
      for (let index = 0; index < localStorage.length; index += 1) {
        const key = localStorage.key(index);
        if (!key || !isAppKey(key)) continue;
        const raw = localStorage.getItem(key) || '';
        const value = isMarker(raw) ? values.get(key) : raw;
        bytes += key.length * 2 + (typeof value === 'string' ? value.length * 2 : JSON.stringify(value)?.length * 2 || 0);
      }
    } catch (error) {
      console.warn('Could not estimate Fiction Tale storage use.', error);
      return null;
    }
    return bytes;
  }

  async function flush() {
    while (writes.size) {
      await Promise.all(Array.from(writes.values()));
    }
    if (writeErrors.size) {
      const failures = Array.from(writeErrors.entries()).map(([key, entry]) => ({
        key,
        message: entry?.error instanceof Error ? entry.error.message : String(entry?.error || 'Write failed'),
      }));
      writeErrors.clear();
      const summary = failures.length === 1
        ? `Could not save "${failures[0].key}" to browser storage: ${failures[0].message}`
        : `Could not save ${failures.length} records to browser storage: ${failures.map((f) => f.key).join(', ')}.`;
      const err = new Error(summary);
      err.failedKeys = failures.map((f) => f.key);
      err.failures = failures;
      throw err;
    }
    requestPersistenceOnce();
  }

  async function verify(key, expected) {
    await (writes.get(key) || Promise.resolve());
    const raw = localStorage.getItem(key);
    let actual;
    if (raw === MARKER) {
      if (!database) return false;
      actual = await getRecord(key);
    } else if (raw === null) {
      if (database && (await getRecord(key)) !== undefined) return false;
      actual = undefined;
    } else {
      actual = parseJson(raw);
    }
    return JSON.stringify(actual) === JSON.stringify(expected);
  }

  async function clearAppData() {
    if (hasUnavailableIndexedData()) {
      throw new Error('Reset was blocked because previously saved IndexedDB data is unavailable. Restore browser storage or use a backup before resetting content.');
    }
    await flush();
    if (database) {
      await new Promise((resolve, reject) => {
        const transaction = database.transaction(STORE_NAME, 'readwrite');
        transaction.objectStore(STORE_NAME).clear();
        transaction.addEventListener('complete', resolve, { once: true });
        transaction.addEventListener('error', () => reject(transaction.error), { once: true });
        transaction.addEventListener('abort', () => reject(transaction.error || new Error('IndexedDB clear was aborted.')), { once: true });
      });
    }
    for (const key of Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index))) {
      if (key && isAppKey(key)) localStorage.removeItem(key);
    }
    values.clear();
    writes.clear();
    writeErrors.clear();
    corruptedValues.clear();
  }

  async function getPersistenceStatus() {
    try {
      const storageManager = navigator.storage;
      if (!storageManager || typeof storageManager.persisted !== 'function') return 'unsupported';
      return await storageManager.persisted() ? 'granted' : 'not-granted';
    } catch (error) {
      console.warn('Could not check persistent browser storage status.', error);
      return 'error';
    }
  }

  let persistenceRequestedOnSave = false;

  function requestPersistenceOnce() {
    if (persistenceRequestedOnSave) return;
    persistenceRequestedOnSave = true;
    try {
      Promise.resolve(requestPersistence()).catch(() => {});
    } catch {
      // Fail silently if the browser does not support or refuses persistent storage.
    }
  }

  async function requestPersistence() {
    try {
      const storageManager = navigator.storage;
      if (!storageManager || typeof storageManager.persisted !== 'function'
        || typeof storageManager.persist !== 'function') return 'unsupported';
      if (await storageManager.persisted()) return 'granted';
      return await storageManager.persist() ? 'granted' : 'not-granted';
    } catch (error) {
      console.warn('Could not request persistent browser storage.', error);
      return 'error';
    }
  }

  // Shared image validation policy used across FictionTale modules.
  const MAX_DATA_IMAGE_BYTES = 2 * 1024 * 1024;
  const DATA_IMAGE_PATTERN = /^data:(image\/(?:png|jpe?g|gif|webp));base64,([A-Za-z0-9+/=\s]+)$/i;

  function estimateBase64Bytes(base64) {
    const cleaned = base64.replace(/\s+/g, '');
    if (!cleaned || cleaned.length % 4 !== 0) return -1;
    if (!/^[A-Za-z0-9+/]*={0,2}$/.test(cleaned)) return -1;
    const padding = cleaned.endsWith('==') ? 2 : (cleaned.endsWith('=') ? 1 : 0);
    return Math.floor((cleaned.length * 3) / 4) - padding;
  }

  function validateImageSource(source, options = {}) {
    if (typeof source !== 'string') {
      return { ok: false, source: '', reason: 'Image source must be a string.', isRemote: false, isDataUrl: false, byteLength: 0 };
    }
    const trimmed = source.trim();
    if (!trimmed) {
      return { ok: true, source: '', reason: '', isRemote: false, isDataUrl: false, byteLength: 0 };
    }
    const allowDataUrl = options.allowDataUrl !== false;
    const allowBlob = Boolean(options.allowBlob);
    const allowRemote = options.allowRemote !== false;
    const maxDataBytes = typeof options.maxDataBytes === 'number' && options.maxDataBytes > 0
      ? options.maxDataBytes
      : MAX_DATA_IMAGE_BYTES;

    if (/^data:/i.test(trimmed)) {
      if (!allowDataUrl) {
        return { ok: false, source: '', reason: 'Embedded data images are not allowed here.', isRemote: false, isDataUrl: true, byteLength: 0 };
      }
      const match = trimmed.match(DATA_IMAGE_PATTERN);
      if (!match) {
        return { ok: false, source: '', reason: 'Only base64-encoded PNG, JPEG, GIF, or WebP data images are supported.', isRemote: false, isDataUrl: true, byteLength: 0 };
      }
      const byteLength = estimateBase64Bytes(match[2]);
      if (byteLength <= 0) {
        return { ok: false, source: '', reason: 'Embedded image data is malformed.', isRemote: false, isDataUrl: true, byteLength: 0 };
      }
      if (byteLength > maxDataBytes) {
        return {
          ok: false,
          source: '',
          reason: `Embedded image exceeds the ${Math.round((maxDataBytes / (1024 * 1024)) * 10) / 10} MB limit.`,
          isRemote: false,
          isDataUrl: true,
          byteLength,
        };
      }
      return { ok: true, source: trimmed, reason: '', isRemote: false, isDataUrl: true, byteLength };
    }

    if (/^blob:/i.test(trimmed)) {
      return allowBlob
        ? { ok: true, source: trimmed, reason: '', isRemote: false, isDataUrl: false, byteLength: 0 }
        : { ok: false, source: '', reason: 'Temporary blob image URLs are not accepted.', isRemote: false, isDataUrl: false, byteLength: 0 };
    }

    if (!trimmed.includes(':') && /^assets\//i.test(trimmed)) {
      if (trimmed.includes('..')) {
        return { ok: false, source: '', reason: 'Relative asset paths cannot traverse parent directories.', isRemote: false, isDataUrl: false, byteLength: 0 };
      }
      return { ok: true, source: trimmed, reason: '', isRemote: false, isDataUrl: false, byteLength: 0 };
    }

    try {
      const parsed = new URL(trimmed, window.location.href);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return { ok: false, source: '', reason: 'Only http and https image URLs are supported.', isRemote: false, isDataUrl: false, byteLength: 0 };
      }
      const isRemote = parsed.origin !== window.location.origin;
      if (isRemote && !allowRemote) {
        return { ok: false, source: '', reason: 'External image URLs are not allowed here.', isRemote: true, isDataUrl: false, byteLength: 0 };
      }
      return { ok: true, source: trimmed, reason: '', isRemote, isDataUrl: false, byteLength: 0 };
    } catch {
      return { ok: false, source: '', reason: 'Invalid image URL.', isRemote: false, isDataUrl: false, byteLength: 0 };
    }
  }

  function safeImageSource(source, options = {}) {
    const result = validateImageSource(source, options);
    return result.ok ? result.source : '';
  }

  window.FictionTaleImagePolicy = {
    MAX_DATA_IMAGE_BYTES,
    validateImageSource,
    safeImageSource,
  };

  window.FictionTaleStorage = {
    ready: initialize(),
    read,
    write,
    remove,
    getUsageBytes,
    flush,
    verify,
    clearAppData,
    isCorrupted,
    getCorruptedKeys,
    restoreCorrupted,
    clearCorrupted,
    getPersistenceStatus,
    requestPersistence,
    isAvailable: () => Boolean(database),
    canUseLocalStorage: () => {
      localStorageAvailable = probeLocalStorage();
      return localStorageAvailable;
    },
    hasUnavailableIndexedData,
  };
})();
