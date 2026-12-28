/* === КИШЕНЬКОВИЙ ЗАВГОСП v2.2 — 100% OFFLINE TACTICAL PWA === */
'use strict';

// 0. РЕЄСТРАЦІЯ SERVICE WORKER
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./service-worker.js').catch(() => {});
  });
}

// ============================================================
// 1. ВБУДОВАНИЙ 100% ОФЛАЙН ГЕНЕРАТОР QR-КОДІВ (V1-V6, ECC L)
// ============================================================
const MiniQR = (() => {
  const VERSIONS = [
    { v: 1, size: 21, cap: 17,  dataCw: 19,  eccCw: 7,  blocks: 1, align: [] },
    { v: 2, size: 25, cap: 32,  dataCw: 34,  eccCw: 10, blocks: 1, align: [6, 18] },
    { v: 3, size: 29, cap: 53,  dataCw: 55,  eccCw: 15, blocks: 1, align: [6, 22] },
    { v: 4, size: 33, cap: 78,  dataCw: 80,  eccCw: 20, blocks: 1, align: [6, 26] },
    { v: 5, size: 37, cap: 106, dataCw: 108, eccCw: 26, blocks: 1, align: [6, 30] },
    { v: 6, size: 41, cap: 134, dataCw: 136, eccCw: 18, blocks: 2, align: [6, 34] }
  ];
  const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
  for (let x = 1, i = 0; i < 255; i++) {
    EXP[i] = x; LOG[x] = i;
    x <<= 1; if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
  const gfMul = (a, b) => (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];

  function rsEncode(data, eccLen) {
    let gen = [1];
    for (let i = 0; i < eccLen; i++) {
      const next = new Array(gen.length + 1).fill(0);
      for (let j = 0; j < gen.length; j++) {
        next[j] ^= gen[j];
        next[j + 1] ^= gfMul(gen[j], EXP[i]);
      }
      gen = next;
    }
    const res = data.concat(new Array(eccLen).fill(0));
    for (let i = 0; i < data.length; i++) {
      const coef = res[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) res[i + j] ^= gfMul(gen[j], coef);
      }
    }
    return res.slice(data.length);
  }

  function encodeMatrix(text) {
    let raw = Array.from(new TextEncoder().encode(String(text || '')));
    let ver = VERSIONS.find(v => raw.length <= v.cap);
    if (!ver) { raw = raw.slice(0, 134); ver = VERSIONS[VERSIONS.length - 1]; }
    const bits = [];
    const pushBits = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1); };
    pushBits(0b0100, 4);
    pushBits(raw.length, 8);
    raw.forEach(b => pushBits(b, 8));
    const totalBits = ver.dataCw * 8;
    pushBits(0, Math.min(4, totalBits - bits.length));
    while (bits.length % 8 !== 0) bits.push(0);
    const cw = [];
    for (let i = 0; i < bits.length; i += 8) {
      let val = 0;
      for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
      cw.push(val);
    }
    const pad = [0xEC, 0x11];
    for (let pi = 0; cw.length < ver.dataCw; pi++) cw.push(pad[pi % 2]);

    const bLen = ver.dataCw / ver.blocks;
    const dBlocks = [], eBlocks = [];
    for (let i = 0; i < ver.blocks; i++) {
      const db = cw.slice(i * bLen, (i + 1) * bLen);
      dBlocks.push(db);
      eBlocks.push(rsEncode(db, ver.eccCw));
    }
    const finalCw = [];
    for (let i = 0; i < bLen; i++) dBlocks.forEach(b => finalCw.push(b[i]));
    for (let i = 0; i < ver.eccCw; i++) eBlocks.forEach(b => finalCw.push(b[i]));

    const size = ver.size;
    const mat = Array.from({ length: size }, () => new Array(size).fill(false));
    const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));
    const setFunc = (r, c, val) => {
      if (r >= 0 && r < size && c >= 0 && c < size) { mat[r][c] = val; isFunc[r][c] = true; }
    };
    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) for (let dc = -1; dc <= 7; dc++) {
        const val = (dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6) &&
          (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r0 + dr, c0 + dc, val);
      }
    };
    drawFinder(0, 0); drawFinder(0, size - 7); drawFinder(size - 7, 0);
    ver.align.forEach(r0 => ver.align.forEach(c0 => {
      if (isFunc[r0][c0]) return;
      for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++)
        setFunc(r0 + dr, c0 + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
    }));
    for (let i = 8; i < size - 8; i++) {
      if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
      if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
    }
    setFunc(size - 8, 8, true);
    for (let i = 0; i < 9; i++) {
      if (!isFunc[8][i]) setFunc(8, i, false);
      if (!isFunc[i][8]) setFunc(i, 8, false);
    }
    for (let i = 0; i < 8; i++) {
      if (!isFunc[8][size - 1 - i]) setFunc(8, size - 1 - i, false);
      if (!isFunc[size - 1 - i][8]) setFunc(size - 1 - i, 8, false);
    }
    const dataBits = [];
    finalCw.forEach(b => { for (let i = 7; i >= 0; i--) dataBits.push((b >> i) & 1); });
    let idx = 0, up = true;
    for (let c = size - 1; c > 0; c -= 2) {
      if (c === 6) c--;
      for (let step = 0; step < size; step++) {
        const r = up ? (size - 1 - step) : step;
        for (const dc of [0, -1]) {
          const col = c + dc;
          if (!isFunc[r][col]) { mat[r][col] = idx < dataBits.length ? Boolean(dataBits[idx]) : false; idx++; }
        }
      }
      up = !up;
    }
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      if (!isFunc[r][c] && ((r + c) % 2 === 0)) mat[r][c] = !mat[r][c];
    }
    const fmt = 0x77c4; // ECC L (01), Mask 0 (000)
    const c1 = [[8,0],[8,1],[8,2],[8,3],[8,4],[8,5],[8,7],[8,8],[7,8],[5,8],[4,8],[3,8],[2,8],[1,8],[0,8]];
    const c2 = [[size-1,8],[size-2,8],[size-3,8],[size-4,8],[size-5,8],[size-6,8],[size-7,8],[8,size-8],[8,size-7],[8,size-6],[8,size-5],[8,size-4],[8,size-3],[8,size-2],[8,size-1]];
    for (let i = 0; i < 15; i++) {
      const bit = Boolean((fmt >> (14 - i)) & 1);
      mat[c1[i][0]][c1[i][1]] = bit;
      mat[c2[i][0]][c2[i][1]] = bit;
    }
    return mat;
  }

  function toSVG(text) {
    const m = encodeMatrix(text);
    const n = m.length, b = 2, full = n + b * 2;
    let rects = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (m[r][c]) rects += `<rect x="${c + b}" y="${r + b}" width="1" height="1"/>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><g fill="#000">${rects}</g></svg>`;
  }

  return { encodeMatrix, toSVG };
})();

// ============================================================
// 2. INDEXEDDB + STORAGE PERSISTENCE
// ============================================================
const IDBStore = (() => {
  const DB_NAME = 'zavgosp_idb_v2';
  const STORE = 'kv';
  let dbPromise = null;

  function open() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE);
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }

  async function get(key) {
    const d = await open();
    return new Promise((res, rej) => {
      const tx = d.transaction(STORE, 'readonly');
      const r = tx.objectStore(STORE).get(key);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }

  async function set(key, val) {
    const d = await open();
    return new Promise((res, rej) => {
      const tx = d.transaction(STORE, 'readwrite');
      const r = tx.objectStore(STORE).put(val, key);
      r.onsuccess = () => res();
      r.onerror = () => rej(r.error);
    });
  }

  async function clearAll() {
    const d = await open();
    return new Promise((res, rej) => {
      const tx = d.transaction(STORE, 'readwrite');
      const r = tx.objectStore(STORE).clear();
      r.onsuccess = () => res();
      r.onerror = () => rej(r.error);
    });
  }

  async function requestPersistence() {
    let persisted = false;
    try {
      if (navigator.storage && navigator.storage.persist) {
        persisted = await navigator.storage.persist();
      }
    } catch (_) {}
    return persisted;
  }

  return { get, set, clearAll, requestPersistence };
})();

// ============================================================
// 3. КРИПТОГРАФІЯ (AES-256-GCM + PBKDF2)
// ============================================================
const CryptoVault = (() => {
  const ITER = 120000;
  const hasCrypto = () => Boolean(window.crypto && window.crypto.subtle);

  function toB64(bytes) {
    let bin = '';
    const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    for (let i = 0; i < arr.length; i++) bin += String.fromCharCode(arr[i]);
    return btoa(bin);
  }

  function fromB64(str) {
    const bin = atob(str);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function randomBytes(len) {
    const arr = new Uint8Array(len);
    crypto.getRandomValues(arr);
    return arr;
  }

  async function deriveAesKey(secret, saltBytes) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: ITER, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function hashPin(pin, saltBytes) {
    const enc = new TextEncoder();
    const baseKey = await crypto.subtle.importKey('raw', enc.encode('ZG_HASH:' + pin), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: saltBytes, iterations: ITER, hash: 'SHA-256' },
      baseKey,
      256
    );
    return toB64(new Uint8Array(bits));
  }

  async function encryptObj(obj, aesKey) {
    const iv = randomBytes(12);
    const data = new TextEncoder().encode(JSON.stringify(obj));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, data);
    return { iv: toB64(iv), ct: toB64(ct) };
  }

  async function decryptObj(payload, aesKey) {
    const iv = fromB64(payload.iv);
    const ct = fromB64(payload.ct);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, ct);
    return JSON.parse(new TextDecoder().decode(pt));
  }

  async function encryptWithPassphrase(obj, pass) {
    const salt = randomBytes(16);
    const key = await deriveAesKey(pass, salt);
    const enc = await encryptObj(obj, key);
    return { format: 'ZAVGOSP_ENC_V2', kdf: 'PBKDF2-SHA256', iter: ITER, salt: toB64(salt), iv: enc.iv, ct: enc.ct };
  }

  async function decryptWithPassphrase(wrapper, pass) {
    const salt = fromB64(wrapper.salt);
    const key = await deriveAesKey(pass, salt);
    return decryptObj({ iv: wrapper.iv, ct: wrapper.ct }, key);
  }

  return { hasCrypto, toB64, fromB64, randomBytes, deriveAesKey, hashPin, encryptObj, decryptObj, encryptWithPassphrase, decryptWithPassphrase };
})();

// ============================================================
// 4. АУДІО-СИГНАЛ (WEB AUDIO) ТА ВІБРАЦІЯ
// ============================================================
function beep(freq = 1150, dur = 0.08) {
  try {
    if (db && db.settings && db.settings.soundEnabled === false) return;
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = freq;
    gain.gain.value = 0.06;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    setTimeout(() => { osc.stop(); ctx.close(); }, dur * 1000);
  } catch (_) {}
}

function haptic(pattern = 35) {
  try {
    if (db && db.settings && db.settings.hapticsEnabled === false) return;
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch (_) {}
}

// ============================================================
// 5. СТАН ЗАСТОСУНКУ ТА ДЕФОЛТНІ ДАНІ
// ============================================================
const CATEGORIES = ["Зв'язок", "Енергія", "Оптика", "Інструмент", "Медицина", "Інше"];

function makeDefaultDB() {
  const now = Date.now();
  return {
    version: 2,
    updatedAt: now,
    lastBackupAt: null,
    items: [
      { id: 101, type: 'serial', name: "Motorola DP4400e", cat: "Зв'язок", sn: "42170469", qty: 1, minQty: 1, status: 'stock', holder: null, issuedAt: null, repairInfo: '', note: "Заряд 100%", kit: ["Акумулятор", "Антена", "Кліпса"], kitMissing: [], photo: null, archived: false, archivedAt: null },
      { id: 102, type: 'serial', name: "EcoFlow Delta 2", cat: "Енергія", sn: "EF-02-9904", qty: 1, minQty: 1, status: 'issued', holder: "Сокіл", issuedAt: now - 3 * 86400000, repairInfo: '', note: "З кабелем 220В", kit: ["Кабель 220В", "Автозарядка"], kitMissing: [], photo: null, archived: false, archivedAt: null },
      { id: 103, type: 'serial', name: "Starlink Mini", cat: "Зв'язок", sn: "SLM-0842", qty: 1, minQty: 1, status: 'stock', holder: null, issuedAt: null, repairInfo: '', note: "Повний комплект", kit: ["Тарілка", "Кабель DC", "Блок живлення"], kitMissing: [], photo: null, archived: false, archivedAt: null },
      { id: 104, type: 'consumable', name: "Турнікет CAT Gen7", cat: "Медицина", sn: "", qty: 14, minQty: 5, status: 'stock', holder: null, issuedAt: null, repairInfo: '', note: "Запаковані", kit: [], kitMissing: [], photo: null, archived: false, archivedAt: null }
    ],
    people: [
      { name: "Сокіл", note: "", archived: false },
      { name: "Грім", note: "", archived: false },
      { name: "Беркут", note: "", archived: false },
      { name: "Махно", note: "", archived: false }
    ],
    logs: [
      { id: 1, ts: now - 3 * 86400000, time: new Date(now - 3 * 86400000).toLocaleString('uk-UA'), type: 'issue', itemId: 102, person: 'Сокіл', text: "Видано: EcoFlow Delta 2 → Сокіл (З кабелем 220В)" }
    ],
    settings: {
      theme: 'tactical',
      autoLockMin: 3,
      overdueDefaultDays: 14,
      soundEnabled: true,
      hapticsEnabled: true
    }
  };
}

function makeCivilianDecoyDB() {
  const now = Date.now();
  return {
    version: 2,
    updatedAt: now,
    lastBackupAt: now,
    items: [
      { id: 901, type: 'serial', name: "Шуруповерт Bosch GSR 12V", cat: "Інструмент", sn: "BS-1204", qty: 1, minQty: 1, status: 'stock', holder: null, issuedAt: null, repairInfo: '', note: "2 акумулятори", kit: ["Кейс", "Зарядка"], kitMissing: [], photo: null, archived: false, archivedAt: null },
      { id: 902, type: 'serial', name: "Подовжувач 10м", cat: "Енергія", sn: "EXT-10", qty: 1, minQty: 1, status: 'issued', holder: "Гараж", issuedAt: now - 86400000, repairInfo: '', note: "На котушці", kit: [], kitMissing: [], photo: null, archived: false, archivedAt: null },
      { id: 903, type: 'serial', name: "Ліхтар налобний", cat: "Інше", sn: "FL-03", qty: 1, minQty: 1, status: 'stock', holder: null, issuedAt: null, repairInfo: '', note: "USB-C", kit: [], kitMissing: [], photo: null, archived: false, archivedAt: null }
    ],
    people: [{ name: "Гараж", note: "", archived: false }, { name: "Дача", note: "", archived: false }],
    logs: [{ id: 1, ts: now - 86400000, time: new Date(now - 86400000).toLocaleString('uk-UA'), type: 'issue', itemId: 902, person: 'Гараж', text: "Взято: Подовжувач 10м → Гараж" }],
    settings: { theme: 'tactical', autoLockMin: 0, overdueDefaultDays: 14, soundEnabled: true, hapticsEnabled: true }
  };
}

let db = null;
let secMeta = { pinEnabled: false, salt: null, duressSalt: null, duressHash: null, failedAttempts: 0, maxAttempts: 5 };
let activeAesKey = null;

// UI State
let currentTab = 'stock';
let statusFilter = 'all'; // 'all' | 'stock' | 'issued' | 'repair'
let catFilter = 'all';
let logTypeFilter = 'all';

let editingItemId = null;
let formItemType = 'serial';
let tempItemPhoto = null;
let tempIssuePhoto = null;

let activeItemId = null;
let selectedCallsign = null;
let stickerItemId = null;
let activePersonName = null;
let pinSetupMode = 'main'; // 'main' | 'duress'

// Scanner & Audit & QR Transfer
let html5QrCode = null;
let scanTarget = 'search';
let torchOn = false;
let auditActive = false;
let auditScannedIds = new Set();
let lastScanCode = '';
let lastScanTs = 0;

let qrTransferTimer = null;
let qrRecvChunks = {};
let qrRecvTotal = 0;

// Import & Undo
let pendingImportRaw = null;
let pendingImportObj = null;
let undoSnapshot = null;
let undoTimer = null;

// Auto-lock & Search
let idleTimer = null;
let hiddenAt = null;
let pinBuffer = '';
let searchDebounceTimer = null;

// ============================================================
// 6. ІНІЦІАЛІЗАЦІЯ ТА МІГРАЦІЯ (v1.x -> v2.0)
// ============================================================
function normalizeDB(raw) {
  const base = makeDefaultDB();
  const out = {
    version: 2,
    updatedAt: raw.updatedAt || Date.now(),
    lastBackupAt: raw.lastBackupAt || null,
    items: [],
    people: [],
    logs: [],
    settings: Object.assign({}, base.settings, raw.settings || {})
  };

  if (Array.isArray(raw.items)) {
    out.items = raw.items.map((it, idx) => ({
      id: it.id || (Date.now() + idx),
      type: it.type === 'consumable' ? 'consumable' : 'serial',
      name: String(it.name || 'Без назви'),
      cat: it.cat || 'Інше',
      sn: it.sn != null ? String(it.sn) : '',
      qty: typeof it.qty === 'number' ? it.qty : 1,
      minQty: typeof it.minQty === 'number' ? it.minQty : 3,
      status: it.status || (it.holder ? 'issued' : 'stock'),
      holder: it.holder || null,
      issuedAt: it.issuedAt || (it.holder ? Date.now() : null),
      repairInfo: it.repairInfo || '',
      note: it.note || '',
      kit: Array.isArray(it.kit) ? it.kit : [],
      kitMissing: Array.isArray(it.kitMissing) ? it.kitMissing : [],
      photo: it.photo || null,
      archived: Boolean(it.archived),
      archivedAt: it.archivedAt || null
    }));
  }

  if (Array.isArray(raw.people)) {
    const seen = new Set();
    raw.people.forEach(p => {
      const name = typeof p === 'string' ? p.trim() : String(p.name || '').trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        out.people.push({ name, note: (typeof p === 'object' && p.note) ? p.note : '', archived: Boolean(p.archived) });
      }
    });
  }

  if (Array.isArray(raw.logs)) {
    out.logs = raw.logs.map((l, idx) => ({
      id: l.id || (Date.now() - idx),
      ts: l.ts || Date.now(),
      time: l.time || new Date().toLocaleString('uk-UA'),
      type: l.type || guessLogType(l.text || ''),
      itemId: l.itemId || null,
      person: l.person || null,
      text: String(l.text || '')
    }));
  }

  // Авто-очистка архіву старше 30 днів
  const cutoff = Date.now() - 30 * 86400000;
  out.items = out.items.filter(i => !(i.archived && i.archivedAt && i.archivedAt < cutoff));
  return out;
}

function guessLogType(txt) {
  const t = txt.toLowerCase();
  if (t.includes('видано') || t.includes('передано')) return 'issue';
  if (t.includes('повернуто')) return 'return';
  if (t.includes('ремонт') || t.includes('списано')) return 'repair';
  if (t.includes('інвентариз')) return 'audit';
  return 'other';
}

async function initApp() {
  const persisted = await IDBStore.requestPersistence();
  const storedMeta = await IDBStore.get('meta');
  if (storedMeta) secMeta = Object.assign(secMeta, storedMeta);

  // Міграція старої бази з localStorage (v1.x)
  const storedVault = await IDBStore.get('vault');
  if (!storedVault && !secMeta.pinEnabled) {
    const legacy = localStorage.getItem('zavgosp_db');
    if (legacy) {
      try {
        db = normalizeDB(JSON.parse(legacy));
        await saveDB();
        localStorage.removeItem('zavgosp_db');
      } catch (_) {
        db = makeDefaultDB();
        await saveDB();
      }
    } else {
      db = makeDefaultDB();
      await saveDB();
    }
  } else if (secMeta.pinEnabled) {
    showLockScreen();
  } else {
    db = normalizeDB(storedVault || makeDefaultDB());
  }

  initHoldButtons();
  initModalGuards();
  initPrivacyAndIdle();

  const elSt = document.getElementById('storageInfoSub');
  if (elSt) elSt.textContent = persisted ? 'Захищено (Storage Persist: ON)' : 'IndexedDB (локально)';

  if (!secMeta.pinEnabled) {
    applyTheme(db.settings.theme || 'tactical');
    renderAll();
  }
}

async function saveDB() {
  if (!db) return;
  db.updatedAt = Date.now();
  if (secMeta.pinEnabled && activeAesKey && CryptoVault.hasCrypto()) {
    const enc = await CryptoVault.encryptObj(db, activeAesKey);
    await IDBStore.set('vault', enc);
  } else if (!secMeta.pinEnabled) {
    await IDBStore.set('vault', db);
  }
  updateTopbarIndicators();
}

// ============================================================
// 7. PIN-БЛОКУВАННЯ, DURESS PIN ТА ШТОРКА ПРИВАТНОСТІ
// ============================================================
function showLockScreen() {
  pinBuffer = '';
  renderPinDots();
  document.getElementById('pinErr').textContent = '';
  document.getElementById('lockScreen').classList.remove('hidden');
}

function lockAppNow() {
  if (!secMeta.pinEnabled) return;
  activeAesKey = null;
  db = null;
  closeModals(true);
  showLockScreen();
}

function pinKey(d) {
  if (pinBuffer.length >= 8) return;
  pinBuffer += d;
  haptic(15);
  renderPinDots();
}

function pinClear() {
  pinBuffer = pinBuffer.slice(0, -1);
  renderPinDots();
}

function renderPinDots() {
  const len = Math.max(4, pinBuffer.length);
  let html = '';
  for (let i = 0; i < len; i++) {
    html += `<div class="pin-dot ${i < pinBuffer.length ? 'filled' : ''}"></div>`;
  }
  document.getElementById('pinDots').innerHTML = html;
}

async function pinSubmit() {
  const errEl = document.getElementById('pinErr');
  if (pinBuffer.length < 4) {
    errEl.textContent = 'Мінімум 4 цифри';
    return;
  }

  // 1. Перевірка ТРИВОЖНОГО PIN (Duress Code) -> тихе стирання + цивільна легенда
  if (secMeta.duressHash && secMeta.duressSalt) {
    const h = await CryptoVault.hashPin(pinBuffer, CryptoVault.fromB64(secMeta.duressSalt));
    if (h === secMeta.duressHash) {
      await IDBStore.clearAll();
      localStorage.clear();
      secMeta = { pinEnabled: false, salt: null, duressSalt: null, duressHash: null, failedAttempts: 0, maxAttempts: 5 };
      activeAesKey = null;
      db = makeCivilianDecoyDB();
      await IDBStore.set('meta', secMeta);
      await IDBStore.set('vault', db);
      document.getElementById('lockScreen').classList.add('hidden');
      applyTheme('tactical');
      renderAll();
      return;
    }
  }

  // 2. Спроба розшифрувати реальну базу (AES-256-GCM)
  try {
    const key = await CryptoVault.deriveAesKey(pinBuffer, CryptoVault.fromB64(secMeta.salt));
    const encVault = await IDBStore.get('vault');
    const decrypted = await CryptoVault.decryptObj(encVault, key);
    activeAesKey = key;
    db = normalizeDB(decrypted);
    secMeta.failedAttempts = 0;
    await IDBStore.set('meta', secMeta);
    document.getElementById('lockScreen').classList.add('hidden');
    applyTheme(db.settings.theme || 'tactical');
    renderAll();
    resetIdleTimer();
  } catch (_) {
    secMeta.failedAttempts = (secMeta.failedAttempts || 0) + 1;
    await IDBStore.set('meta', secMeta);
    pinBuffer = '';
    renderPinDots();
    haptic([60, 40, 60]);
    const left = (secMeta.maxAttempts || 5) - secMeta.failedAttempts;
    if (left <= 0) {
      await wipeAllData(true);
    } else {
      errEl.textContent = `Невірний PIN. Спроб до стирання: ${left}`;
    }
  }
}

function openPinSetupModal() {
  if (!CryptoVault.hasCrypto()) {
    alert('Web Crypto API доступний лише через HTTPS (GitHub Pages).');
    return;
  }
  pinSetupMode = 'main';
  document.getElementById('pinSetupTitle').textContent = secMeta.pinEnabled ? 'Змінити PIN (AES-256)' : 'Увімкнути PIN (AES-256)';
  document.getElementById('pinSetupDesc').textContent = 'База буде зашифрована ключем з вашого PIN. Після 5 невдалих спроб дані знищуються.';
  document.getElementById('setupPin1').value = '';
  document.getElementById('setupPin2').value = '';
  document.getElementById('disablePinRow').classList.toggle('hidden', !secMeta.pinEnabled);
  document.getElementById('pinSetupModal').classList.add('open');
}

function openDuressModal() {
  if (!secMeta.pinEnabled) {
    alert('Спочатку увімкніть основний PIN-код.');
    return;
  }
  pinSetupMode = 'duress';
  document.getElementById('pinSetupTitle').textContent = 'Тривожний PIN (Duress)';
  document.getElementById('pinSetupDesc').textContent = 'При введенні цього коду на екрані блокування реальна база миттєво знищується і відкривається цивільна легенда (3 побутові інструменти).';
  document.getElementById('setupPin1').value = '';
  document.getElementById('setupPin2').value = '';
  document.getElementById('disablePinRow').classList.add('hidden');
  document.getElementById('pinSetupModal').classList.add('open');
}

async function savePinSetup() {
  const p1 = document.getElementById('setupPin1').value.trim();
  const p2 = document.getElementById('setupPin2').value.trim();
  if (!/^\d{4,8}$/.test(p1)) { alert('PIN має містити від 4 до 8 цифр.'); return; }
  if (p1 !== p2) { alert('Коди не збігаються.'); return; }

  if (pinSetupMode === 'main') {
    const salt = CryptoVault.randomBytes(16);
    const key = await CryptoVault.deriveAesKey(p1, salt);
    secMeta.pinEnabled = true;
    secMeta.salt = CryptoVault.toB64(salt);
    secMeta.failedAttempts = 0;
    activeAesKey = key;
    await IDBStore.set('meta', secMeta);
    await saveDB();
    closeModals(true);
    renderSettings();
    updateTopbarIndicators();
    alert('Шифрування AES-256-GCM активовано.');
  } else {
    const dSalt = CryptoVault.randomBytes(16);
    secMeta.duressSalt = CryptoVault.toB64(dSalt);
    secMeta.duressHash = await CryptoVault.hashPin(p1, dSalt);
    await IDBStore.set('meta', secMeta);
    closeModals(true);
    renderSettings();
    alert('Тривожний PIN збережено.');
  }
}

async function disablePinProtection() {
  secMeta.pinEnabled = false;
  secMeta.salt = null;
  secMeta.duressSalt = null;
  secMeta.duressHash = null;
  secMeta.failedAttempts = 0;
  activeAesKey = null;
  await IDBStore.set('meta', secMeta);
  await saveDB();
  closeModals(true);
  renderSettings();
  updateTopbarIndicators();
}

async function wipeAllData(silent = false) {
  await IDBStore.clearAll();
  localStorage.clear();
  secMeta = { pinEnabled: false, salt: null, duressSalt: null, duressHash: null, failedAttempts: 0, maxAttempts: 5 };
  activeAesKey = null;
  db = makeDefaultDB();
  db.items = [];
  db.people = [];
  db.logs = [];
  await IDBStore.set('meta', secMeta);
  await IDBStore.set('vault', db);
  document.getElementById('lockScreen').classList.add('hidden');
  closeModals(true);
  renderAll();
  if (!silent) alert('Усі дані та ключі знищено.');
}

function initPrivacyAndIdle() {
  const curtain = document.getElementById('privacyCurtain');
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (secMeta.pinEnabled) curtain.classList.remove('hidden');
      hiddenAt = Date.now();
    } else {
      curtain.classList.add('hidden');
      if (secMeta.pinEnabled && db && db.settings.autoLockMin > 0 && hiddenAt) {
        const awayMin = (Date.now() - hiddenAt) / 60000;
        if (awayMin >= db.settings.autoLockMin) lockAppNow();
      }
      hiddenAt = null;
    }
  });
  window.addEventListener('blur', () => {
    if (secMeta.pinEnabled) curtain.classList.remove('hidden');
  });
  window.addEventListener('focus', () => curtain.classList.add('hidden'));

  ['pointerdown', 'keydown', 'scroll'].forEach(ev => {
    window.addEventListener(ev, resetIdleTimer, { passive: true });
  });
}

function resetIdleTimer() {
  if (idleTimer) clearTimeout(idleTimer);
  if (!secMeta.pinEnabled || !db || !db.settings.autoLockMin) return;
  idleTimer = setTimeout(() => lockAppNow(), db.settings.autoLockMin * 60000);
}

// ============================================================
// 8. ТЕМИ ВИДИМОСТІ (ТАКТИКА / НІЧ / СОНЦЕ)
// ============================================================
const THEME_ORDER = ['tactical', 'night', 'sun'];
const THEME_META = {
  tactical: { label: 'Тактика', color: '#101310', icon: '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>' },
  night:    { label: 'Ніч',     color: '#000000', icon: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/>' },
  sun:      { label: 'Сонце',   color: '#f4f5f2', icon: '<circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/><line x1="1" y1="12" x2="3" y2="12"/><line x1="21" y1="12" x2="23" y2="12"/>' }
};

function applyTheme(theme) {
  const t = THEME_META[theme] ? theme : 'tactical';
  document.body.classList.remove('theme-tactical', 'theme-night', 'theme-sun');
  document.body.classList.add('theme-' + t);
  document.getElementById('themeLabel').textContent = THEME_META[t].label;
  document.getElementById('themeIcon').innerHTML = THEME_META[t].icon;
  document.getElementById('metaThemeColor').setAttribute('content', THEME_META[t].color);
}

function cycleTheme() {
  if (!db) return;
  const idx = THEME_ORDER.indexOf(db.settings.theme || 'tactical');
  const next = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
  db.settings.theme = next;
  applyTheme(next);
  haptic(20);
  saveDB();
}

// ============================================================
// 9. OPSEC-ФІЛЬТР, ЗАХИСТ S/N, ФОТО БЕЗ EXIF, HOLD-КНОПКИ, UNDO
// ============================================================
function detectOpsecRisk(text) {
  if (!text) return null;
  if (/(\+?380|\b0\d{2})[\s\-]?\d{3}[\s\-]?\d{2}[\s\-]?\d{2}/.test(text)) return 'Виявлено схожість на номер телефону (OPSEC)!';
  if (/\b\d{2}\.\d{4,}[,\s]+\d{2}\.\d{4,}\b/.test(text)) return 'Виявлено схожість на GPS-координати (OPSEC)!';
  if (/\b(в\/ч|вч)\s*[а-яa-z]?\d{4}\b/i.test(text)) return 'Не вказуйте номер військової частини (OPSEC)!';
  if (/^[А-ЯІЇЄҐ][а-яіїєґ']+\s+[А-ЯІЇЄҐ][а-яіїєґ']+\s+[А-ЯІЇЄҐ][а-яіїєґ']+$/.test(text.trim())) return 'Схоже на повне ПІБ — краще використовувати лише позивний.';
  return null;
}

function checkCallsignOpsec() {
  const val = document.getElementById('newCallsign').value;
  const warn = detectOpsecRisk(val);
  const el = document.getElementById('callsignOpsecWarn');
  el.textContent = warn || '';
  el.classList.toggle('hidden', !warn);
}

function checkFieldOpsec(inputId, warnId) {
  const val = document.getElementById(inputId).value;
  const warn = detectOpsecRisk(val);
  const el = document.getElementById(warnId);
  el.textContent = warn || '';
  el.classList.toggle('hidden', !warn);
}

const CYR_TO_LAT = { 'А':'A','В':'B','С':'C','Е':'E','Н':'H','І':'I','К':'K','М':'M','О':'O','Р':'P','Т':'T','Х':'X','а':'a','в':'b','с':'c','е':'e','н':'h','і':'i','к':'k','м':'m','о':'o','р':'p','т':'t','х':'x' };

function checkSnQuality() {
  const sn = document.getElementById('fItemSn').value.trim();
  const box = document.getElementById('snWarnBox');
  if (!sn) { box.classList.add('hidden'); return; }

  // 1. Дублікат S/N
  const dup = db.items.find(i => !i.archived && i.id !== editingItemId && i.sn && i.sn.toLowerCase() === sn.toLowerCase());
  if (dup) {
    box.innerHTML = `<span>Такий S/N уже є: <strong>${escHtml(dup.name)}</strong></span><button onclick="openExistingFromDup(${dup.id})">Відкрити</button>`;
    box.classList.remove('hidden');
    return;
  }

  // 2. Змішана кирилиця в S/N
  const hasCyr = /[АВСЕНІКМОРТХавсенікмортх]/.test(sn);
  const hasLatOrNum = /[A-Za-z0-9]/.test(sn);
  if (hasCyr && hasLatOrNum) {
    box.innerHTML = `<span>Кириличні літери в S/N (С/Е/А)</span><button onclick="fixSnCyrillic()">На латиницю</button>`;
    box.classList.remove('hidden');
    return;
  }
  box.classList.add('hidden');
}

function fixSnCyrillic() {
  const inp = document.getElementById('fItemSn');
  inp.value = inp.value.replace(/[АВСЕНІКМОРТХавсенікмортх]/g, ch => CYR_TO_LAT[ch] || ch);
  checkSnQuality();
}

function openExistingFromDup(id) {
  closeModals(true);
  openItemModal(id);
}

// ФОТО БЕЗ EXIF (ПЕРЕМАЛЬОВКА НА CANVAS)
function handlePhotoUpload(ev, target) {
  const file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const MAX = 640;
      let w = img.width, h = img.height;
      if (w > MAX || h > MAX) {
        if (w >= h) { h = Math.round(h * MAX / w); w = MAX; }
        else { w = Math.round(w * MAX / h); h = MAX; }
      }
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      const cleanDataUrl = c.toDataURL('image/jpeg', 0.65);
      if (target === 'item') {
        tempItemPhoto = cleanDataUrl;
        const p = document.getElementById('fItemPhotoPrev');
        p.src = cleanDataUrl; p.classList.remove('hidden');
        document.getElementById('fItemPhotoClear').classList.remove('hidden');
      } else if (target === 'issue') {
        tempIssuePhoto = cleanDataUrl;
        const p = document.getElementById('issuePhotoPrev');
        p.src = cleanDataUrl; p.classList.remove('hidden');
      }
    };
    img.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function clearFormPhoto() {
  tempItemPhoto = null;
  document.getElementById('fItemPhotoPrev').classList.add('hidden');
  document.getElementById('fItemPhotoClear').classList.add('hidden');
}

function viewPhoto(itemId) {
  const it = db.items.find(i => i.id === itemId);
  if (!it || !it.photo) return;
  document.getElementById('photoViewImg').src = it.photo;
  document.getElementById('photoViewModal').classList.add('open');
}

// HOLD-TO-CONFIRM (2 СЕК УТРИМАННЯ)
function initHoldButtons() {
  document.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest('.btn-hold');
    if (!btn) return;
    e.preventDefault();
    btn.classList.add('holding');
    const action = btn.dataset.hold;
    const arg = btn.dataset.arg || '';
    const timer = setTimeout(() => {
      btn.classList.remove('holding');
      haptic([40, 30, 60]);
      if (action === 'wipeAllData') wipeAllData(false);
      else if (action === 'writeOffItemFromEdit') writeOffItemFromEdit();
      else if (action === 'returnAllFromPerson') returnAllFromPerson(arg);
    }, 2000);

    const cancel = () => {
      clearTimeout(timer);
      btn.classList.remove('holding');
      window.removeEventListener('pointerup', cancel);
      window.removeEventListener('pointercancel', cancel);
      btn.removeEventListener('pointerleave', cancel);
    };
    window.addEventListener('pointerup', cancel);
    window.addEventListener('pointercancel', cancel);
    btn.addEventListener('pointerleave', cancel);
  });
}

// ЗАХИСТ МОДАЛОК ВІД ВИПАДКОВОГО ЗАКРИТТЯ + КНОПКА "НАЗАД" НА ANDROID
function initModalGuards() {
  const observer = new MutationObserver((mutations) => {
    for (const mut of mutations) {
      if (mut.target.classList.contains('open')) {
        if (!history.state || !history.state.zgModal) {
          history.pushState({ zgModal: true }, '');
        }
        break;
      }
    }
  });

  document.querySelectorAll('.modal').forEach(m => {
    observer.observe(m, { attributes: true, attributeFilter: ['class'] });
    m.addEventListener('click', (e) => {
      if (e.target !== m) return;
      if (m.dataset.guard === 'true') return;
      if (m.id === 'scanModal') { stopScanner(); return; }
      if (m.id === 'qrTransferModal') { stopQrTransfer(); return; }
      closeModals(true);
    });
  });

  window.addEventListener('popstate', () => {
    if (document.getElementById('scanModal').classList.contains('open')) {
      stopScanner();
    } else if (document.getElementById('qrTransferModal').classList.contains('open')) {
      stopQrTransfer();
    } else if (document.querySelector('.modal.open')) {
      closeModals(true);
    }
  });
}

// UNDO TOAST (5 СЕК)
function pushUndo(label) {
  undoSnapshot = JSON.stringify(db);
  document.getElementById('undoText').textContent = label;
  const toast = document.getElementById('undoToast');
  toast.classList.remove('hidden');
  if (undoTimer) clearTimeout(undoTimer);
  undoTimer = setTimeout(() => {
    toast.classList.add('hidden');
    undoSnapshot = null;
  }, 5000);
}

async function executeUndo() {
  if (!undoSnapshot) return;
  db = JSON.parse(undoSnapshot);
  undoSnapshot = null;
  document.getElementById('undoToast').classList.add('hidden');
  haptic(25);
  await saveDB();
  renderAll();
}

// ============================================================
// 10. SVG-ІКОНКИ КАТЕГОРІЙ ТА УТИЛІТИ
// ============================================================
function getCatSvg(cat) {
  const map = {
    "Зв'язок":    '<path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9"/><path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5"/><circle cx="12" cy="12" r="2"/><path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5"/><path d="M19.1 4.9C23 8.8 23 15.1 19.1 19"/>',
    "Енергія":    '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    "Оптика":     '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>',
    "Інструмент": '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    "Медицина":   '<path d="M12 2v20M2 12h20"/>',
    "Інше":       '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>'
  };
  return `<svg class="ico ico-sm" viewBox="0 0 24 24">${map[cat] || map["Інше"]}</svg>`;
}

function escHtml(str) {
  return String(str || '').replace(/[&<>"']/g, s => ({ '&': '\x26amp;', '<': '\x26lt;', '>': '\x26gt;', '"': '\x26quot;', "'": '\x26#39;' }[s]));
}

function addLog(type, text, itemId = null, person = null) {
  db.logs.unshift({
    id: Date.now() + Math.floor(Math.random() * 1000),
    ts: Date.now(),
    time: new Date().toLocaleString('uk-UA'),
    type, itemId, person, text
  });
}

function ensureSn(item) {
  if (!item.sn) {
    item.sn = 'ZG-' + String(item.id).slice(-6);
    saveDB();
  }
  return item.sn;
}

function isOverdue(item) {
  if (item.status !== 'issued' || !item.issuedAt) return false;
  const days = (Date.now() - item.issuedAt) / 86400000;
  return days > (db.settings.overdueDefaultDays || 14);
}

function daysHeld(item) {
  if (!item.issuedAt) return 0;
  return Math.floor((Date.now() - item.issuedAt) / 86400000);
}

// ============================================================
// 11. НАВІГАЦІЯ ТА РЕНДЕРІНГ ЕКРАНІВ
// ============================================================
function openTab(tab) {
  currentTab = tab;
  ['stock', 'people', 'logs', 'settings'].forEach(t => {
    document.getElementById('tab-' + t).classList.toggle('hidden', t !== tab);
  });
  document.querySelectorAll('.nav-item').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tab);
  });
  document.getElementById('fabAdd').classList.toggle('hidden', tab !== 'stock');
  renderAll();
}

function updateTopbarIndicators() {
  if (!db) return;
  const quickLock = document.getElementById('quickLockBtn');
  const pinBanner = document.getElementById('pinBanner');
  const navBackupDot = document.getElementById('navBackupDot');

  if (quickLock) quickLock.classList.toggle('hidden', !secMeta.pinEnabled);
  if (pinBanner) pinBanner.classList.toggle('hidden', secMeta.pinEnabled);

  if (navBackupDot) {
    const needBackup = !db.lastBackupAt || ((Date.now() - db.lastBackupAt) / 86400000) > 3;
    navBackupDot.classList.toggle('hidden', !needBackup);
  }
}

function renderAll() {
  if (!db) return;
  updateTopbarIndicators();
  renderStock();
  renderPeople();
  renderLogs();
  renderSettings();
}

function setStatusFilter(st) {
  statusFilter = (statusFilter === st && st !== 'all') ? 'all' : st;
  renderStock();
}

function setCatFilter(c) {
  catFilter = (catFilter === c && c !== 'all') ? 'all' : c;
  renderStock();
}

function onSearchInput() {
  clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(renderStock, 150);
}

function clearSearch() {
  document.getElementById('searchInput').value = '';
  renderStock();
}

function renderStock() {
  const activeItems = db.items.filter(i => !i.archived);
  const cAll = activeItems.filter(i => i.status !== 'written_off').length;
  const cStock = activeItems.filter(i => i.status === 'stock').length;
  const cIssued = activeItems.filter(i => i.status === 'issued').length;
  const cRepair = activeItems.filter(i => i.status === 'repair').length;

  document.getElementById('summaryGrid').innerHTML = `
    <div class="sum-card ${statusFilter === 'all' ? 'active' : ''}" onclick="setStatusFilter('all')"><div class="sum-val">${cAll}</div><div class="sum-lbl">Всього</div></div>
    <div class="sum-card s-stock ${statusFilter === 'stock' ? 'active' : ''}" onclick="setStatusFilter('stock')"><div class="sum-val">${cStock}</div><div class="sum-lbl">Склад</div></div>
    <div class="sum-card s-issued ${statusFilter === 'issued' ? 'active' : ''}" onclick="setStatusFilter('issued')"><div class="sum-val">${cIssued}</div><div class="sum-lbl">Видано</div></div>
    <div class="sum-card s-repair ${statusFilter === 'repair' ? 'active' : ''}" onclick="setStatusFilter('repair')"><div class="sum-val">${cRepair}</div><div class="sum-lbl">Ремонт</div></div>
  `;

  document.getElementById('catChips').innerHTML =
    `<button class="chip ${catFilter === 'all' ? 'active' : ''}" onclick="setCatFilter('all')">Усі</button>` +
    CATEGORIES.map(c => `<button class="chip ${catFilter === c ? 'active' : ''}" onclick="setCatFilter('${escHtml(c).replace(/'/g,"\\'")}')">${getCatSvg(c)} ${escHtml(c)}</button>`).join('') +
    `<button class="chip ${statusFilter === 'written_off' ? 'active' : ''}" onclick="setStatusFilter('written_off')">Списано</button>`;

  const rawQ = document.getElementById('searchInput').value.trim();
  const q = rawQ.toLowerCase();
  document.getElementById('clearSearchBtn').classList.toggle('hidden', !rawQ);

  const filtered = activeItems.filter(i => {
    if (statusFilter === 'all' && i.status === 'written_off') return false;
    if (statusFilter !== 'all' && i.status !== statusFilter) return false;
    if (catFilter !== 'all' && i.cat !== catFilter) return false;
    if (q) {
      return i.name.toLowerCase().includes(q) ||
        (i.sn && i.sn.toLowerCase().includes(q)) ||
        (i.holder && i.holder.toLowerCase().includes(q)) ||
        (i.note && i.note.toLowerCase().includes(q));
    }
    return true;
  });

  const list = document.getElementById('stockList');
  if (filtered.length === 0 && rawQ) {
    list.innerHTML = `
      <div class="card" style="text-align:center;padding:18px;">
        <div class="card-title">Не знайдено: <span class="mono">${escHtml(rawQ)}</span></div>
        <div class="card-meta" style="margin-bottom:12px;">Цього S/N або назви ще немає на складі</div>
        <button class="btn btn-primary" style="width:100%" onclick="openItemModalWithSn()">+ Додати майно з цим S/N</button>
      </div>`;
    return;
  }

  list.innerHTML = filtered.map(i => {
    const overdue = isOverdue(i);
    const stripe = overdue ? 'stripe-overdue' : `stripe-${i.status}`;
    let statusBadge = '';
    if (i.type === 'consumable') {
      const low = i.qty <= i.minQty;
      statusBadge = `<span class="badge ${low ? 'repair' : 'stock'} mono">${i.qty} шт.${low ? ' (МАЛО)' : ''}</span>`;
    } else if (i.status === 'stock') {
      statusBadge = `<span class="badge stock">На складі</span>`;
    } else if (i.status === 'issued') {
      const d = daysHeld(i);
      statusBadge = `<span class="badge ${overdue ? 'repair' : 'issued'}">${escHtml(i.holder)} · ${d}д</span>`;
    } else if (i.status === 'repair') {
      statusBadge = `<span class="badge repair">У ремонті</span>`;
    } else {
      statusBadge = `<span class="badge muted">Списано</span>`;
    }

    const kitWarn = (i.kitMissing && i.kitMissing.length)
      ? `<span class="badge repair">Не вистачає: ${escHtml(i.kitMissing.join(', '))}</span>` : '';
    const repairLine = (i.status === 'repair' && i.repairInfo)
      ? `<div class="card-meta" style="color:var(--danger)">Ремонт: ${escHtml(i.repairInfo)}</div>` : '';

    let mainAction = '';
    if (i.type === 'consumable') {
      mainAction = `
        <button class="btn btn-primary" onclick="openIssueModal(${i.id})">Видати</button>
        <button class="btn btn-secondary" onclick="restockConsumable(${i.id})">+ Поповнити</button>`;
    } else if (i.status === 'stock') {
      mainAction = `<button class="btn btn-primary" onclick="openIssueModal(${i.id})">Видати</button>`;
    } else if (i.status === 'issued') {
      mainAction = `<button class="btn btn-secondary" onclick="openReturnModal(${i.id})">Повернути</button>`;
    } else if (i.status === 'repair') {
      mainAction = `<button class="btn btn-primary" onclick="returnFromRepair(${i.id})">Повернути з ремонту</button>`;
    } else {
      mainAction = `<button class="btn btn-secondary" onclick="restoreWrittenOff(${i.id})">Відновити</button>`;
    }

    return `
      <div class="card ${stripe}">
        <div class="card-top">
          <div class="card-head">
            <div class="cat-icon">${getCatSvg(i.cat)}</div>
            <div>
              <div class="card-title">${escHtml(i.name)}</div>
              <div class="card-meta">
                ${i.sn ? `<span class="mono">S/N: ${escHtml(i.sn)}</span>` : escHtml(i.cat)}
                ${i.note ? ' · ' + escHtml(i.note) : ''}
              </div>
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:6px;">
            ${i.photo ? `<img src="${i.photo}" class="thumb-mini" onclick="viewPhoto(${i.id})" alt="Фото">` : ''}
            ${statusBadge}
          </div>
        </div>
        ${repairLine}
        ${kitWarn ? `<div class="badges-row">${kitWarn}</div>` : ''}
        <div class="card-actions">
          ${mainAction}
          ${i.type === 'serial' ? `<button class="btn btn-secondary btn-sq" onclick="openStickerModal(${i.id})" title="QR-наліпка"><svg class="ico ico-sm" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM18 18h3v3h-3z"/></svg></button>` : ''}
          <button class="btn btn-secondary btn-sq" onclick="openItemModal(${i.id})" title="Редагувати"><svg class="ico ico-sm" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
        </div>
      </div>`;
  }).join('') || '<div class="card-meta" style="text-align:center;padding:24px;">Список порожній</div>';
}

// ============================================================
// 12. CRUD МАЙНА, КОМПЛЕКТИ, РЕМОНТ, АРХІВ
// ============================================================
function setFormItemType(type) {
  formItemType = type;
  document.getElementById('segSerial').classList.toggle('active', type === 'serial');
  document.getElementById('segConsumable').classList.toggle('active', type === 'consumable');
  document.getElementById('serialFields').classList.toggle('hidden', type !== 'serial');
  document.getElementById('consumableFields').classList.toggle('hidden', type !== 'consumable');
}

function openItemModal(editId = null) {
  editingItemId = editId;
  tempItemPhoto = null;
  document.getElementById('snWarnBox').classList.add('hidden');
  document.getElementById('itemNoteOpsec').classList.add('hidden');

  if (editId) {
    const it = db.items.find(i => i.id === editId);
    if (!it) return;
    document.getElementById('itemModalTitle').textContent = 'Редагувати майно';
    setFormItemType(it.type);
    document.getElementById('fItemName').value = it.name;
    document.getElementById('fItemCat').value = it.cat;
    document.getElementById('fItemSn').value = it.sn || '';
    document.getElementById('fItemKit').value = (it.kit || []).join(', ');
    document.getElementById('fItemQty').value = it.qty;
    document.getElementById('fItemMinQty').value = it.minQty;
    document.getElementById('fItemNote').value = it.note || '';
    tempItemPhoto = it.photo || null;
    const prev = document.getElementById('fItemPhotoPrev');
    if (tempItemPhoto) {
      prev.src = tempItemPhoto; prev.classList.remove('hidden');
      document.getElementById('fItemPhotoClear').classList.remove('hidden');
    } else {
      prev.classList.add('hidden');
      document.getElementById('fItemPhotoClear').classList.add('hidden');
    }
    document.getElementById('editDangerZone').classList.remove('hidden');
    document.getElementById('btnToggleRepair').classList.toggle('hidden', it.type !== 'serial' || it.status === 'repair');
  } else {
    document.getElementById('itemModalTitle').textContent = 'Нова одиниця майна';
    setFormItemType('serial');
    document.getElementById('fItemName').value = '';
    document.getElementById('fItemCat').value = "Зв'язок";
    document.getElementById('fItemSn').value = '';
    document.getElementById('fItemKit').value = '';
    document.getElementById('fItemQty').value = 10;
    document.getElementById('fItemMinQty').value = 3;
    document.getElementById('fItemNote').value = '';
    document.getElementById('fItemPhotoPrev').classList.add('hidden');
    document.getElementById('fItemPhotoClear').classList.add('hidden');
    document.getElementById('editDangerZone').classList.add('hidden');
  }
  document.getElementById('itemModal').classList.add('open');
}

function openItemModalWithSn() {
  const scanned = document.getElementById('searchInput').value.trim();
  clearSearch();
  openItemModal(null);
  document.getElementById('fItemSn').value = scanned;
  checkSnQuality();
  setTimeout(() => document.getElementById('fItemName').focus(), 80);
}

async function saveItemForm() {
  const name = document.getElementById('fItemName').value.trim();
  if (!name) { alert('Введіть назву майна.'); return; }
  const cat = document.getElementById('fItemCat').value;
  const note = document.getElementById('fItemNote').value.trim();
  const kitRaw = document.getElementById('fItemKit').value.trim();
  const kit = kitRaw ? kitRaw.split(',').map(s => s.trim()).filter(Boolean) : [];

  if (formItemType === 'serial') {
    const snInput = document.getElementById('fItemSn').value.trim();
    if (snInput) {
      const dup = db.items.find(i => !i.archived && i.id !== editingItemId && i.sn && i.sn.toLowerCase() === snInput.toLowerCase());
      if (dup) { alert(`Майно з S/N ${snInput} уже існує (${dup.name}).`); return; }
    }
    if (editingItemId) {
      const it = db.items.find(i => i.id === editingItemId);
      it.name = name; it.cat = cat; it.type = 'serial';
      it.sn = snInput || it.sn || ('ZG-' + String(it.id).slice(-6));
      it.kit = kit; it.note = note; it.photo = tempItemPhoto;
      addLog('other', `Оновлено картку: ${name} (S/N: ${it.sn})`, it.id);
    } else {
      const id = Date.now();
      const sn = snInput || ('ZG-' + String(id).slice(-6));
      db.items.unshift({
        id, type: 'serial', name, cat, sn, qty: 1, minQty: 1,
        status: 'stock', holder: null, issuedAt: null, repairInfo: '',
        note, kit, kitMissing: [], photo: tempItemPhoto, archived: false, archivedAt: null
      });
      addLog('other', `Додано на склад: ${name} (S/N: ${sn})`, id);
    }
  } else {
    const qty = Math.max(0, parseInt(document.getElementById('fItemQty').value, 10) || 0);
    const minQty = Math.max(0, parseInt(document.getElementById('fItemMinQty').value, 10) || 0);
    if (editingItemId) {
      const it = db.items.find(i => i.id === editingItemId);
      it.name = name; it.cat = cat; it.type = 'consumable';
      it.qty = qty; it.minQty = minQty; it.note = note; it.photo = tempItemPhoto;
      addLog('other', `Оновлено розхідник: ${name} (${qty} шт.)`, it.id);
    } else {
      const id = Date.now();
      db.items.unshift({
        id, type: 'consumable', name, cat, sn: '', qty, minQty,
        status: 'stock', holder: null, issuedAt: null, repairInfo: '',
        note, kit: [], kitMissing: [], photo: tempItemPhoto, archived: false, archivedAt: null
      });
      addLog('other', `Додано розхідник: ${name} (${qty} шт.)`, id);
    }
  }
  haptic(30);
  await saveDB();
  closeModals(true);
  renderAll();
}

async function restockConsumable(id) {
  const it = db.items.find(i => i.id === id);
  if (!it) return;
  const val = prompt(`Скільки додати до «${it.name}» (зараз ${it.qty} шт.)?`, '5');
  const add = parseInt(val, 10);
  if (!add || add <= 0) return;
  pushUndo(`Поповнено: ${it.name} (+${add})`);
  it.qty += add;
  addLog('other', `Поповнено розхідник: ${it.name} (+${add} шт., стало ${it.qty})`, id);
  await saveDB();
  renderAll();
}

function openRepairModalFromEdit() {
  activeItemId = editingItemId;
  const it = db.items.find(i => i.id === activeItemId);
  document.getElementById('repairTitle').textContent = `У ремонт: ${it.name}`;
  document.getElementById('repairInfoInput').value = it.repairInfo || '';
  closeModals(true);
  document.getElementById('repairModal').classList.add('open');
}

async function confirmRepair() {
  const it = db.items.find(i => i.id === activeItemId);
  if (!it) return;
  const info = document.getElementById('repairInfoInput').value.trim();
  pushUndo(`У ремонті: ${it.name}`);
  it.status = 'repair';
  it.holder = null;
  it.issuedAt = null;
  it.repairInfo = info;
  addLog('repair', `У ремонт: ${it.name}${info ? ' (' + info + ')' : ''}`, it.id);
  await saveDB();
  closeModals(true);
  renderAll();
}

async function returnFromRepair(id) {
  const it = db.items.find(i => i.id === id);
  if (!it) return;
  pushUndo(`Повернуто з ремонту: ${it.name}`);
  it.status = 'stock';
  it.repairInfo = '';
  addLog('return', `Повернуто з ремонту на склад: ${it.name}`, id);
  await saveDB();
  renderAll();
}

async function writeOffItemFromEdit() {
  const it = db.items.find(i => i.id === editingItemId);
  if (!it) return;
  it.status = 'written_off';
  it.holder = null;
  it.issuedAt = null;
  addLog('repair', `Списано / Втрачено: ${it.name} (S/N: ${it.sn})`, it.id);
  await saveDB();
  closeModals(true);
  renderAll();
}

async function restoreWrittenOff(id) {
  const it = db.items.find(i => i.id === id);
  if (!it) return;
  it.status = 'stock';
  addLog('other', `Відновлено зі списання: ${it.name}`, id);
  await saveDB();
  renderAll();
}

async function archiveItemFromEdit() {
  const it = db.items.find(i => i.id === editingItemId);
  if (!it) return;
  if (it.status === 'issued') {
    alert(`Не можна архівувати — річ зараз на руках у «${it.holder}». Спочатку поверніть.`);
    return;
  }
  pushUndo(`В архіві: ${it.name}`);
  it.archived = true;
  it.archivedAt = Date.now();
  addLog('other', `Переміщено в архів: ${it.name}`, it.id);
  await saveDB();
  closeModals(true);
  renderAll();
}

function openArchiveModal() {
  const archived = db.items.filter(i => i.archived);
  const el = document.getElementById('archiveList');
  if (!archived.length) {
    el.innerHTML = '<div class="card-meta" style="text-align:center;padding:18px;">Архів порожній</div>';
  } else {
    el.innerHTML = archived.map(i => `
      <div class="person-item-row">
        <div class="card-title">${escHtml(i.name)}</div>
        <div class="card-meta">${i.sn ? 'S/N: ' + escHtml(i.sn) : escHtml(i.cat)}</div>
        <div class="person-item-actions">
          <button class="btn btn-primary" onclick="restoreArchivedItem(${i.id})">Відновити</button>
          <button class="btn btn-danger" onclick="deleteArchivedForever(${i.id})">Видалити</button>
        </div>
      </div>`).join('');
  }
  document.getElementById('archiveModal').classList.add('open');
}

async function restoreArchivedItem(id) {
  const it = db.items.find(i => i.id === id);
  if (!it) return;
  it.archived = false; it.archivedAt = null;
  addLog('other', `Відновлено з архіву: ${it.name}`, id);
  await saveDB();
  openArchiveModal();
  renderAll();
}

async function deleteArchivedForever(id) {
  db.items = db.items.filter(i => i.id !== id);
  await saveDB();
  openArchiveModal();
  renderAll();
}

// ============================================================
// 13. ВИДАЧА, ПЕРЕДАЧА ТА ПОВЕРНЕННЯ (З ЧЕКЛІСТОМ КОМПЛЕКТУ)
// ============================================================
function appendNote(inputId, tag) {
  const el = document.getElementById(inputId);
  const cur = el.value.trim();
  if (!cur) el.value = tag;
  else if (!cur.includes(tag)) el.value = cur + ', ' + tag;
  haptic(15);
}

function openIssueModal(id) {
  activeItemId = id;
  tempIssuePhoto = null;
  const it = db.items.find(i => i.id === id);
  if (!it) return;
  const activePeople = db.people.filter(p => !p.archived);
  if (!activePeople.length) {
    alert('Спочатку додайте хоча б один позивний у вкладці «Позивні».');
    openTab('people');
    return;
  }
  selectedCallsign = activePeople[0].name;
  document.getElementById('issueTitle').textContent = (it.status === 'issued' ? 'Передати: ' : 'Видати: ') + it.name;
  document.getElementById('issueNote').value = '';
  document.getElementById('issueNoteOpsec').classList.add('hidden');
  document.getElementById('issuePhotoPrev').classList.add('hidden');

  const isCons = it.type === 'consumable';
  document.getElementById('issueQtyBox').classList.toggle('hidden', !isCons);
  if (isCons) {
    const qi = document.getElementById('issueQtyInput');
    qi.value = 1; qi.max = it.qty;
  }

  const hasKit = !isCons && it.kit && it.kit.length > 0;
  document.getElementById('issueKitBox').classList.toggle('hidden', !hasKit);
  if (hasKit) {
    document.getElementById('issueKitList').innerHTML = it.kit.map((k, idx) => {
      const checked = !(it.kitMissing || []).includes(k);
      return `<label class="kit-row"><input type="checkbox" data-kit-idx="${idx}" ${checked ? 'checked' : ''}><span>${escHtml(k)}</span></label>`;
    }).join('');
  }

  renderCallsignPicker();
  document.getElementById('issueModal').classList.add('open');
}

function renderCallsignPicker() {
  const activePeople = db.people.filter(p => !p.archived);
  document.getElementById('callsignPicker').innerHTML = activePeople.map(p => {
    const safe = escHtml(p.name).replace(/'/g, "\\'");
    return `<button class="callsign-btn ${p.name === selectedCallsign ? 'selected' : ''}" onclick="selectedCallsign='${safe}';renderCallsignPicker()">${escHtml(p.name)}</button>`;
  }).join('');
}

async function confirmIssue() {
  if (!selectedCallsign) return;
  const it = db.items.find(i => i.id === activeItemId);
  if (!it) return;
  const note = document.getElementById('issueNote').value.trim();

  if (it.type === 'consumable') {
    const qty = Math.max(1, parseInt(document.getElementById('issueQtyInput').value, 10) || 1);
    if (qty > it.qty) { alert(`На складі лише ${it.qty} шт.`); return; }
    pushUndo(`Видано: ${it.name} (${qty} шт.)`);
    it.qty -= qty;
    addLog('issue', `Видано розхідник: ${it.name} (${qty} шт.) → ${selectedCallsign}${note ? ' (' + note + ')' : ''}`, it.id, selectedCallsign);
  } else {
    pushUndo(`Видано: ${it.name} → ${selectedCallsign}`);
    const prev = it.holder;
    it.holder = selectedCallsign;
    it.status = 'issued';
    it.issuedAt = Date.now();
    if (note) it.note = note;
    if (tempIssuePhoto) it.photo = tempIssuePhoto;

    if (it.kit && it.kit.length) {
      const missing = [];
      document.querySelectorAll('#issueKitList input[type="checkbox"]').forEach(cb => {
        if (!cb.checked) missing.push(it.kit[Number(cb.dataset.kitIdx)]);
      });
      it.kitMissing = missing;
    }
    const missTxt = (it.kitMissing && it.kitMissing.length) ? ` [Без: ${it.kitMissing.join(', ')}]` : '';
    const act = prev && prev !== selectedCallsign
      ? `Передано: ${it.name} (${prev} → ${selectedCallsign})`
      : `Видано: ${it.name} → ${selectedCallsign}`;
    addLog('issue', `${act}${note ? ' (' + note + ')' : ''}${missTxt}`, it.id, selectedCallsign);
  }
  beep(1300, 0.06);
  haptic(35);
  await saveDB();
  closeModals(true);
  renderAll();
}

function openReturnModal(id) {
  activeItemId = id;
  const it = db.items.find(i => i.id === id);
  if (!it) return;
  document.getElementById('returnTitle').textContent = `Повернення: ${it.name}`;
  document.getElementById('returnNote').value = '';
  const hasKit = it.kit && it.kit.length > 0;
  document.getElementById('returnKitBox').classList.toggle('hidden', !hasKit);
  if (hasKit) {
    document.getElementById('returnKitList').innerHTML = it.kit.map((k, idx) => {
      const checked = !(it.kitMissing || []).includes(k);
      return `<label class="kit-row"><input type="checkbox" data-rkit-idx="${idx}" ${checked ? 'checked' : ''}><span>${escHtml(k)}</span></label>`;
    }).join('');
  }
  document.getElementById('returnModal').classList.add('open');
}

async function confirmReturn() {
  const it = db.items.find(i => i.id === activeItemId);
  if (!it) return;
  const prev = it.holder;
  const note = document.getElementById('returnNote').value.trim();
  pushUndo(`Повернуто: ${it.name}`);

  if (it.kit && it.kit.length) {
    const missing = [];
    document.querySelectorAll('#returnKitList input[type="checkbox"]').forEach(cb => {
      if (!cb.checked) missing.push(it.kit[Number(cb.dataset.rkitIdx)]);
    });
    it.kitMissing = missing;
  }
  it.holder = null;
  it.status = 'stock';
  it.issuedAt = null;
  if (note) it.note = note;
  const missTxt = (it.kitMissing && it.kitMissing.length) ? ` [НЕ ВИСТАЧАЄ: ${it.kitMissing.join(', ')}]` : '';
  addLog('return', `Повернуто на склад: ${it.name} (від ${prev})${note ? ' (' + note + ')' : ''}${missTxt}`, it.id, prev);
  beep(950, 0.06);
  haptic(35);
  await saveDB();
  closeModals(true);
  renderAll();
}

// ============================================================
// 14. ПОЗИВНІ, КАРТКА ПОЗИВНОГО, МАСОВА ВИДАЧА ТА АКТ
// ============================================================
function renderPeople() {
  const activePeople = db.people.filter(p => !p.archived);
  const list = document.getElementById('peopleList');
  list.innerHTML = activePeople.map(p => {
    const held = db.items.filter(i => !i.archived && i.status === 'issued' && i.holder === p.name);
    const hasOverdue = held.some(isOverdue);
    const safeP = escHtml(p.name).replace(/'/g, "\\'");
    return `
      <div class="card person-card ${held.length ? (hasOverdue ? 'stripe-overdue' : 'stripe-issued') : 'stripe-stock'}" onclick="openPersonModal('${safeP}')">
        <div class="card-top">
          <div class="card-title">${escHtml(p.name)}</div>
          <span class="badge ${held.length ? (hasOverdue ? 'repair' : 'issued') : 'stock'} mono">На руках: ${held.length} ›</span>
        </div>
        <div class="card-meta">${held.length ? held.map(h => escHtml(h.name)).join(' · ') : 'Майна на руках немає'}</div>
      </div>`;
  }).join('') || '<div class="card-meta" style="text-align:center;padding:24px;">Позивних ще немає</div>';
}

async function addPerson() {
  const inp = document.getElementById('newCallsign');
  const name = inp.value.trim().replace(/\s+/g, ' ');
  if (!name) return;
  const exists = db.people.find(p => p.name.toLowerCase() === name.toLowerCase());
  if (exists) {
    if (exists.archived) {
      exists.archived = false;
      await saveDB();
      inp.value = '';
      renderPeople();
      return;
    }
    alert(`Позивний «${exists.name}» уже існує.`);
    return;
  }
  db.people.push({ name, note: '', archived: false });
  inp.value = '';
  document.getElementById('callsignOpsecWarn').classList.add('hidden');
  haptic(25);
  await saveDB();
  renderPeople();
}

function openPersonModal(personName) {
  activePersonName = personName;
  renderPersonModalContent();
  document.getElementById('personModal').classList.add('open');
}

function renderPersonModalContent() {
  const p = activePersonName;
  const held = db.items.filter(i => !i.archived && i.status === 'issued' && i.holder === p);
  document.getElementById('personModalTitle').textContent = p;
  const cnt = document.getElementById('personModalCount');
  cnt.textContent = `На руках: ${held.length}`;
  cnt.className = `badge ${held.length ? 'issued' : 'stock'} mono`;

  const itemsEl = document.getElementById('personModalItems');
  if (!held.length) {
    itemsEl.innerHTML = '<div class="card-meta" style="text-align:center;padding:16px 0;">За цим позивним майно не закріплено.</div>';
  } else {
    itemsEl.innerHTML = held.map(i => `
      <div class="person-item-row">
        <div class="card-title" style="font-size:14px;">${escHtml(i.name)}</div>
        <div class="card-meta mono">${i.sn ? 'S/N: ' + escHtml(i.sn) : escHtml(i.cat)} · ${daysHeld(i)} дн.${i.note ? ' · ' + escHtml(i.note) : ''}</div>
        <div class="person-item-actions">
          <button class="btn btn-primary" onclick="quickReturnFromPerson(${i.id})">Повернути</button>
          <button class="btn btn-secondary" onclick="transferFromPerson(${i.id})">Передати</button>
          <button class="btn btn-secondary btn-sq" onclick="qrFromPerson(${i.id})" title="QR"><svg class="ico ico-sm" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg></button>
        </div>
      </div>`).join('');
  }

  const safeP = escHtml(p).replace(/'/g, "\\'");
  document.getElementById('personModalFooter').innerHTML = `
    ${held.length > 0 ? `
      <button class="btn btn-danger btn-hold" style="width:100%;margin-bottom:8px;" data-hold="returnAllFromPerson" data-arg="${escHtml(p)}">
        <div class="hold-fill"></div>
        <span>Утримуйте 2 сек — Повернути все (${held.length})</span>
      </button>` : `
      <button class="btn btn-danger" style="width:100%;margin-bottom:8px;" onclick="deletePerson('${safeP}')">Видалити позивний</button>`}
    <button class="btn btn-secondary" style="width:100%;" onclick="closeModals(true)">Закрити</button>
  `;
}

function quickReturnFromPerson(id) {
  closeModals(true);
  openReturnModal(id);
}

function transferFromPerson(id) {
  closeModals(true);
  openIssueModal(id);
}

function qrFromPerson(id) {
  closeModals(true);
  openStickerModal(id);
}

async function returnAllFromPerson(personName) {
  const held = db.items.filter(i => !i.archived && i.status === 'issued' && i.holder === personName);
  if (!held.length) return;
  pushUndo(`Повернуто все від ${personName} (${held.length} шт.)`);
  held.forEach(it => {
    it.holder = null;
    it.status = 'stock';
    it.issuedAt = null;
    addLog('return', `Масове повернення: ${it.name} (від ${personName})`, it.id, personName);
  });
  await saveDB();
  renderAll();
  renderPersonModalContent();
}

async function deletePerson(personName) {
  const held = db.items.filter(i => !i.archived && i.status === 'issued' && i.holder === personName);
  if (held.length) {
    alert(`Неможливо видалити позивний «${personName}» — на руках ще ${held.length} поз.: ${held.map(h => h.name).join(', ')}`);
    return;
  }
  const p = db.people.find(x => x.name === personName);
  if (p) p.archived = true;
  await saveDB();
  closeModals(true);
  renderPeople();
}

function openBulkIssueForPerson() {
  const p = activePersonName;
  const available = db.items.filter(i => !i.archived && i.type === 'serial' && i.status === 'stock');
  document.getElementById('bulkIssueTitle').textContent = `Видати для: ${p}`;
  const el = document.getElementById('bulkIssueList');
  if (!available.length) {
    el.innerHTML = '<div class="card-meta" style="text-align:center;padding:16px;">На складі немає вільного номерного майна.</div>';
  } else {
    el.innerHTML = available.map(i => `
      <div class="person-item-row" style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div>
          <div class="card-title" style="font-size:14px;">${escHtml(i.name)}</div>
          <div class="card-meta mono">${i.sn ? 'S/N: ' + escHtml(i.sn) : escHtml(i.cat)}</div>
        </div>
        <button class="btn btn-primary" style="flex:0 0 auto;min-height:38px;padding:8px 14px;" onclick="bulkIssueOne(${i.id})">+ Видати</button>
      </div>`).join('');
  }
  closeModals(true);
  document.getElementById('bulkIssueModal').classList.add('open');
}

async function bulkIssueOne(itemId) {
  const it = db.items.find(i => i.id === itemId);
  if (!it || !activePersonName) return;
  it.holder = activePersonName;
  it.status = 'issued';
  it.issuedAt = Date.now();
  addLog('issue', `Видано: ${it.name} → ${activePersonName}`, it.id, activePersonName);
  beep(1300, 0.05);
  haptic(25);
  await saveDB();
  renderAll();
  openBulkIssueForPerson();
}

// ДРУК АКТУ ПРИЙОМУ-ПЕРЕДАЧІ (А4)
function printHandoverAct() {
  const p = activePersonName;
  const held = db.items.filter(i => !i.archived && i.status === 'issued' && i.holder === p);
  const nowStr = new Date().toLocaleDateString('uk-UA');
  const rows = held.map((it, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td><strong>${escHtml(it.name)}</strong><br><small>${escHtml(it.cat)}</small></td>
      <td style="font-family:monospace">${escHtml(it.sn || '—')}</td>
      <td>${escHtml(it.note || 'Справне')}${it.kitMissing && it.kitMissing.length ? '<br>Без: ' + escHtml(it.kitMissing.join(', ')) : ''}</td>
    </tr>`).join('') || '<tr><td colspan="4" style="text-align:center;">Майно відсутнє</td></tr>';

  document.getElementById('printArea').innerHTML = `
    <div class="act-doc">
      <h1>Акт прийому-передачі майна (внутрішній облік)</h1>
      <div class="act-meta">
        <div><strong>Позивний отримувача:</strong> ${escHtml(p)}</div>
        <div><strong>Дата:</strong> ${nowStr}</div>
      </div>
      <table class="act-table">
        <thead><tr><th>№</th><th>Найменування</th><th>Серійний номер (S/N)</th><th>Комплектність / Примітка</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="act-signs">
        <div class="act-sign-col"><div><strong>Здав (відповідальний):</strong></div><div class="act-line"></div></div>
        <div class="act-sign-col"><div><strong>Прийняв (${escHtml(p)}):</strong></div><div class="act-line"></div></div>
      </div>
    </div>`;
  window.print();
}

// ============================================================
// 15. ІСТОРІЯ З ФІЛЬТРАЦІЄЮ
// ============================================================
function setLogTypeFilter(t) {
  logTypeFilter = t;
  renderLogs();
}

function renderLogs() {
  const types = [
    { id: 'all', lbl: 'Усі' },
    { id: 'issue', lbl: 'Видача' },
    { id: 'return', lbl: 'Повернення' },
    { id: 'repair', lbl: 'Ремонт/Спис.' },
    { id: 'audit', lbl: 'Інвентариз.' }
  ];
  document.getElementById('logTypeChips').innerHTML = types.map(t =>
    `<button class="chip ${logTypeFilter === t.id ? 'active' : ''}" onclick="setLogTypeFilter('${t.id}')">${t.lbl}</button>`
  ).join('');

  const q = (document.getElementById('logSearchInput').value || '').trim().toLowerCase();
  const filtered = db.logs.filter(l => {
    if (logTypeFilter !== 'all' && l.type !== logTypeFilter) return false;
    if (q && !l.text.toLowerCase().includes(q) && !l.time.toLowerCase().includes(q)) return false;
    return true;
  });

  document.getElementById('logsList').innerHTML = filtered.slice(0, 200).map(l => {
    const stripe = l.type === 'issue' ? 'stripe-issued' : l.type === 'return' ? 'stripe-stock' : l.type === 'repair' ? 'stripe-repair' : '';
    return `
      <div class="card ${stripe}">
        <div class="card-meta mono" style="margin-top:0">${escHtml(l.time)}</div>
        <div style="margin-top:4px;font-size:13px;font-weight:600;">${escHtml(l.text)}</div>
      </div>`;
  }).join('') || '<div class="card-meta" style="text-align:center;padding:24px;">Записів не знайдено</div>';
}

// ============================================================
// 16. НАЛАШТУВАННЯ
// ============================================================
async function renderSettings() {
  if (!db) return;
  document.getElementById('pinStatusSub').textContent = secMeta.pinEnabled
    ? 'Активно (AES-256-GCM, ліміт 5 спроб)'
    : 'Вимкнено — дані зберігаються без шифрування';
  document.getElementById('pinConfigBtn').textContent = secMeta.pinEnabled ? 'Змінити' : 'Увімкнути';
  document.getElementById('duressStatusSub').textContent = secMeta.duressHash
    ? 'Тривожний PIN активовано (легенда готова)'
    : 'Не задано — тихе стирання бази та показ легенди';
  document.getElementById('autoLockSelect').value = String(db.settings.autoLockMin ?? 3);
  document.getElementById('overdueDaysInput').value = db.settings.overdueDefaultDays || 14;
  document.getElementById('archiveCount').textContent = db.items.filter(i => i.archived).length;

  const rb = await IDBStore.get('rollback');
  document.getElementById('rollbackRow').classList.toggle('hidden', !rb);
}

async function updateSettings() {
  db.settings.autoLockMin = parseInt(document.getElementById('autoLockSelect').value, 10) || 0;
  db.settings.overdueDefaultDays = Math.max(1, parseInt(document.getElementById('overdueDaysInput').value, 10) || 14);
  resetIdleTimer();
  await saveDB();
  renderStock();
}

// ============================================================
// 17. СКАНЕР, ЛІХТАРИК, РЕЖИМ ІНВЕНТАРИЗАЦІЇ ТА ПРИЙОМ ПО QR
// ============================================================
function startScanner(target) {
  if (typeof Html5Qrcode === 'undefined') {
    alert('Файл html5-qrcode.min.js не знайдено.');
    return;
  }
  scanTarget = target;
  torchOn = false;
  auditActive = (target === 'audit');
  if (target === 'qr_receive') { qrRecvChunks = {}; qrRecvTotal = 0; }

  const titleMap = {
    search: 'Сканування QR / Штрихкоду',
    sn: 'Сканувати серійний номер',
    audit: 'Режим інвентаризації',
    qr_receive: 'Прийом даних по QR'
  };
  document.getElementById('scanModalTitle').textContent = titleMap[target] || 'Сканер';
  document.getElementById('auditLiveBox').classList.toggle('hidden', !auditActive);
  document.getElementById('finishAuditBtn').classList.toggle('hidden', !auditActive);
  document.getElementById('qrRecvBox').classList.toggle('hidden', target !== 'qr_receive');
  if (target === 'qr_receive') {
    document.getElementById('qrRecvBox').textContent = 'Наведіть камеру на QR-код передачі на іншому телефоні...';
  }
  if (auditActive) updateAuditLiveBox();

  document.getElementById('scanModal').classList.add('open');
  html5QrCode = new Html5Qrcode('reader');
  html5QrCode.start(
    { facingMode: 'environment' },
    { fps: 12, qrbox: { width: 250, height: 170 } },
    onScanSuccess,
    () => {}
  ).catch(() => {
    alert('Немає доступу до камери. Перевірте дозволи та HTTPS.');
    stopScanner();
  });
}

function onScanSuccess(decodedText) {
  const now = Date.now();
  if (decodedText === lastScanCode && now - lastScanTs < 1400) return;
  lastScanCode = decodedText;
  lastScanTs = now;

  // Авторозпізнавання передачі по QR (радіотиша) навіть зі звичайного сканера!
  if (decodedText.startsWith('ZGQ:')) {
    handleQrChunkReceived(decodedText);
    return;
  }

  beep(1250, 0.07);
  haptic(40);

  if (scanTarget === 'audit') {
    const it = db.items.find(i => !i.archived && i.sn && i.sn.toLowerCase() === decodedText.trim().toLowerCase());
    if (it) {
      auditScannedIds.add(it.id);
      updateAuditLiveBox(`Підтверджено: ${it.name} (${it.sn})`);
    } else {
      updateAuditLiveBox(`Невідомий код: ${decodedText}`);
    }
    return;
  }

  if (scanTarget === 'search') {
    openTab('stock');
    document.getElementById('searchInput').value = decodedText.trim();
    renderStock();
  } else if (scanTarget === 'sn') {
    document.getElementById('fItemSn').value = decodedText.trim();
    checkSnQuality();
  }
  stopScanner();
}

async function toggleTorch() {
  if (!html5QrCode || !html5QrCode.isScanning) return;
  try {
    torchOn = !torchOn;
    await html5QrCode.applyVideoConstraints({ advanced: [{ torch: torchOn }] });
    document.getElementById('torchBtn').style.borderColor = torchOn ? 'var(--warn)' : 'var(--border)';
  } catch (_) {
    torchOn = false;
    alert('Ліхтарик не підтримується цією камерою/браузером.');
  }
}

function stopScanner() {
  auditActive = false;
  if (html5QrCode && html5QrCode.isScanning) {
    html5QrCode.stop().then(() => {
      html5QrCode.clear();
      document.getElementById('scanModal').classList.remove('open');
    }).catch(() => {
      document.getElementById('scanModal').classList.remove('open');
    });
  } else {
    document.getElementById('scanModal').classList.remove('open');
  }
}

// ІНВЕНТАРИЗАЦІЯ
function startAuditMode() {
  auditScannedIds = new Set();
  startScanner('audit');
}

function updateAuditLiveBox(lastMsg = '') {
  const expected = db.items.filter(i => !i.archived && i.type === 'serial' && i.status === 'stock');
  document.getElementById('auditLiveBox').innerHTML = `
    <div class="mono" style="font-weight:800;">Підтверджено: ${auditScannedIds.size} з ${expected.length} на складі</div>
    ${lastMsg ? `<div class="card-meta" style="margin-top:4px;">${escHtml(lastMsg)}</div>` : ''}
  `;
}

async function finishAuditMode() {
  stopScanner();
  const expected = db.items.filter(i => !i.archived && i.type === 'serial' && i.status === 'stock');
  const found = expected.filter(i => auditScannedIds.has(i.id));
  const missing = expected.filter(i => !auditScannedIds.has(i.id));

  addLog('audit', `Інвентаризація: підтверджено ${found.length} з ${expected.length}. Відсутні: ${missing.length}`);
  await saveDB();
  renderLogs();

  document.getElementById('auditReportBody').innerHTML = `
    <div class="card stripe-stock">
      <div class="card-title">Підтверджено (${found.length})</div>
      <div class="card-meta">${found.length ? found.map(i => escHtml(i.name)).join(', ') : '—'}</div>
    </div>
    <div class="card ${missing.length ? 'stripe-repair' : 'stripe-stock'}">
      <div class="card-title">Не відскановано / Відсутні (${missing.length})</div>
      <div class="card-meta">${missing.length ? missing.map(i => `${escHtml(i.name)} (${escHtml(i.sn)})`).join('<br>') : 'Усе майно на місці!'}</div>
    </div>`;
  document.getElementById('auditReportModal').classList.add('open');
}

// ============================================================
// 18. QR-НАЛІПКИ ТА ПЕРЕДАЧА ПО QR (РАДІОТИША)
// ============================================================
function openStickerModal(id) {
  stickerItemId = id;
  const it = db.items.find(i => i.id === id);
  if (!it) return;
  const sn = ensureSn(it);
  document.getElementById('stickerQrBox').innerHTML = MiniQR.toSVG(sn);
  document.getElementById('stickerName').textContent = it.name;
  document.getElementById('stickerSn').textContent = 'S/N: ' + sn;
  document.getElementById('stickerCat').textContent = it.cat;
  document.getElementById('stickerModal').classList.add('open');
}

function buildStickersPrintHtml(items) {
  return '<div class="print-grid">' + items.filter(i => !i.archived && i.type === 'serial').map(it => {
    const sn = ensureSn(it);
    return `
      <div class="print-sticker">
        <div class="p-qr">${MiniQR.toSVG(sn)}</div>
        <div>
          <div class="p-name">${escHtml(it.name)}</div>
          <div class="p-sn">S/N: ${escHtml(sn)}</div>
          <div class="p-cat">${escHtml(it.cat)}</div>
        </div>
      </div>`;
  }).join('') + '</div>';
}

function printSingleSticker() {
  const it = db.items.find(i => i.id === stickerItemId);
  if (!it) return;
  document.getElementById('printArea').innerHTML = buildStickersPrintHtml([it]);
  window.print();
}

function printAllStickers() {
  const items = db.items.filter(i => !i.archived && i.type === 'serial');
  if (!items.length) { alert('Немає номерного майна для друку.'); return; }
  document.getElementById('printArea').innerHTML = buildStickersPrintHtml(items);
  window.print();
}

function downloadStickerPng() {
  const it = db.items.find(i => i.id === stickerItemId);
  if (!it) return;
  const sn = ensureSn(it);
  const m = MiniQR.encodeMatrix(sn);
  const canvas = document.createElement('canvas');
  canvas.width = 640; canvas.height = 280;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#000000';
  ctx.lineWidth = 4;
  ctx.setLineDash([10, 6]);
  ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
  ctx.setLineDash([]);

  const n = m.length;
  const cell = Math.floor(210 / n);
  const offset = 35;
  ctx.fillStyle = '#000000';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (m[r][c]) ctx.fillRect(offset + c * cell, offset + r * cell, cell, cell);
  }
  const tx = offset + n * cell + 28;
  ctx.fillStyle = '#000000';
  ctx.font = 'bold 28px sans-serif';
  ctx.fillText(it.name.slice(0, 22), tx, 95);
  if (it.name.length > 22) ctx.fillText(it.name.slice(22, 44), tx, 130);
  ctx.font = 'bold 24px monospace';
  ctx.fillText('S/N: ' + sn, tx, 180);
  ctx.font = '20px sans-serif';
  ctx.fillStyle = '#444444';
  ctx.fillText(it.cat.toUpperCase(), tx, 220);

  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `nalipka_${sn}.png`;
  a.click();
}

// РАДІОТИША: ПЕРЕДАЧА КАРТКИ АБО СПИСКУ ПОЗИВНОГО ЧЕРЕЗ QR-ЧАСТИНИ
function openSingleItemQrTransfer() {
  const it = db.items.find(i => i.id === stickerItemId);
  if (!it) return;
  closeModals(true);
  startQrTransfer(`Картка: ${it.name}`, { items: [stripPhotoForQr(it)], people: it.holder ? [it.holder] : [] });
}

function openPersonQrTransfer() {
  const p = activePersonName;
  const held = db.items.filter(i => !i.archived && i.status === 'issued' && i.holder === p);
  closeModals(true);
  startQrTransfer(`Майно позивного: ${p}`, { items: held.map(stripPhotoForQr), people: [p] });
}

function stripPhotoForQr(it) {
  const copy = Object.assign({}, it);
  copy.photo = null; // фото не передаються через QR
  return copy;
}

function startQrTransfer(title, payloadObj) {
  const b64 = CryptoVault.toB64(new TextEncoder().encode(JSON.stringify(payloadObj)));
  const CHUNK_SIZE = 100;
  const chunks = [];
  for (let i = 0; i < b64.length; i += CHUNK_SIZE) chunks.push(b64.slice(i, i + CHUNK_SIZE));
  const total = chunks.length;
  let idx = 0;

  document.getElementById('qrTransferTitle').textContent = title;
  const renderFrame = () => {
    const code = `ZGQ:${idx + 1}/${total}:${chunks[idx]}`;
    document.getElementById('qrTransferSvg').innerHTML = MiniQR.toSVG(code);
    document.getElementById('qrTransferStatus').textContent = total > 1
      ? `Кадр ${idx + 1} з ${total} (автозміна)`
      : '1 QR-код (готово до сканування)';
    idx = (idx + 1) % total;
  };
  renderFrame();
  if (qrTransferTimer) clearInterval(qrTransferTimer);
  if (total > 1) qrTransferTimer = setInterval(renderFrame, 850);
  document.getElementById('qrTransferModal').classList.add('open');
}

function stopQrTransfer() {
  if (qrTransferTimer) { clearInterval(qrTransferTimer); qrTransferTimer = null; }
  document.getElementById('qrTransferModal').classList.remove('open');
}

function handleQrChunkReceived(raw) {
  const m = raw.match(/^ZGQ:(\d+)\/(\d+):(.+)$/);
  if (!m) return;
  const idx = parseInt(m[1], 10);
  const total = parseInt(m[2], 10);
  const part = m[3];
  if (qrRecvTotal !== total) { qrRecvChunks = {}; qrRecvTotal = total; }
  if (!qrRecvChunks[idx]) {
    qrRecvChunks[idx] = part;
    beep(1400, 0.05);
    haptic(25);
  }
  const got = Object.keys(qrRecvChunks).length;
  const box = document.getElementById('qrRecvBox');
  box.classList.remove('hidden');
  box.textContent = `Прийнято частин QR: ${got} / ${total}`;

  if (got === total) {
    let joined = '';
    for (let i = 1; i <= total; i++) joined += qrRecvChunks[i];
    try {
      const jsonStr = new TextDecoder().decode(CryptoVault.fromB64(joined));
      const obj = JSON.parse(jsonStr);
      stopScanner();
      showImportCompareModal(normalizeDB(obj));
    } catch (_) {
      alert('Помилка декодування QR-передачі.');
      qrRecvChunks = {};
    }
  }
}

// ============================================================
// 19. ШИФРОВАНИЙ БЕКАП (.zgenc / BLUETOOTH / SHARE) ТА ІМПОРТ
// ============================================================
function openExportEncModal() {
  document.getElementById('exportPassInput').value = '';
  document.getElementById('exportEncModal').classList.add('open');
}

async function runEncryptedExport(useShare) {
  const pass = document.getElementById('exportPassInput').value.trim();
  if (pass.length < 4) { alert('Введіть пароль (мінімум 4 символи).'); return; }
  if (!CryptoVault.hasCrypto()) { alert('Шифрування потребує HTTPS.'); return; }

  const wrapper = await CryptoVault.encryptWithPassphrase(db, pass);
  const content = JSON.stringify(wrapper);
  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `zavgosp_${dateStr}.zgenc`;
  const blob = new Blob([content], { type: 'application/octet-stream' });

  db.lastBackupAt = Date.now();
  await saveDB();
  closeModals(true);

  if (useShare && navigator.share && navigator.canShare) {
    try {
      const file = new File([blob], filename, { type: 'application/octet-stream' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ title: 'Шифрований бекап Завгосп', files: [file] });
        return;
      }
    } catch (_) {}
  }
  downloadBlob(blob, filename);
}

function triggerImportFile() {
  document.getElementById('importFileInput').click();
}

function handleImportFile(ev) {
  const file = ev.target.files && ev.target.files[0];
  ev.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      pendingImportRaw = parsed;
      if (parsed && parsed.format === 'ZAVGOSP_ENC_V2') {
        document.getElementById('importPassInput').value = '';
        document.getElementById('importDecryptBox').classList.remove('hidden');
        document.getElementById('importCompareBox').classList.add('hidden');
        document.getElementById('importPreviewModal').classList.add('open');
      } else {
        showImportCompareModal(normalizeDB(parsed));
      }
    } catch (_) {
      alert('Пошкоджений або невірний файл бекапу.');
    }
  };
  reader.readAsText(file);
}

async function decryptPendingImport() {
  const pass = document.getElementById('importPassInput').value.trim();
  if (!pass) return;
  try {
    const dec = await CryptoVault.decryptWithPassphrase(pendingImportRaw, pass);
    showImportCompareModal(normalizeDB(dec));
  } catch (_) {
    alert('Невірний пароль для розшифрування.');
  }
}

function showImportCompareModal(candidateDB) {
  pendingImportObj = candidateDB;
  const curActive = db.items.filter(i => !i.archived).length;
  const newActive = candidateDB.items.filter(i => !i.archived).length;
  const curDate = new Date(db.updatedAt || Date.now()).toLocaleString('uk-UA');
  const newDate = new Date(candidateDB.updatedAt || Date.now()).toLocaleString('uk-UA');

  document.getElementById('importCompareStats').innerHTML = `
    <div style="margin-bottom:8px;"><strong>Зараз у телефоні:</strong> ${curActive} поз., ${db.people.length} позивних<br><span class="card-meta mono">Оновлено: ${curDate}</span></div>
    <div><strong>У файлі імпорту:</strong> ${newActive} поз., ${candidateDB.people.length} позивних<br><span class="card-meta mono">Дата файлу: ${newDate}</span></div>
  `;
  document.getElementById('importDecryptBox').classList.add('hidden');
  document.getElementById('importCompareBox').classList.remove('hidden');
  document.getElementById('importPreviewModal').classList.add('open');
}

async function applyPendingImport(mode) {
  if (!pendingImportObj) return;
  // Автоматична точка відкату
  await IDBStore.set('rollback', JSON.parse(JSON.stringify(db)));

  if (mode === 'replace') {
    db = pendingImportObj;
    addLog('other', 'Імпорт бази (повна заміна)');
  } else {
    // Розумне об'єднання (Merge)
    const bySn = new Map();
    db.items.forEach(i => { if (i.sn) bySn.set(i.sn.toLowerCase(), i); });
    pendingImportObj.items.forEach(inc => {
      const existing = (inc.sn && bySn.get(inc.sn.toLowerCase())) || db.items.find(x => x.id === inc.id);
      if (existing) {
        Object.assign(existing, inc);
      } else {
        db.items.unshift(inc);
      }
    });
    const pSet = new Set(db.people.map(p => p.name.toLowerCase()));
    pendingImportObj.people.forEach(p => {
      if (!pSet.has(p.name.toLowerCase())) { db.people.push(p); pSet.add(p.name.toLowerCase()); }
    });
    const lSet = new Set(db.logs.map(l => `${l.time}|${l.text}`));
    pendingImportObj.logs.forEach(l => {
      if (!lSet.has(`${l.time}|${l.text}`)) db.logs.push(l);
    });
    db.logs.sort((a, b) => (b.ts || 0) - (a.ts || 0));
    addLog('other', `Імпорт бази (об'єднання: +${pendingImportObj.items.length} поз.)`);
  }
  pendingImportObj = null;
  pendingImportRaw = null;
  await saveDB();
  closeModals(true);
  renderAll();
  alert('Імпорт успішно виконано.');
}

async function rollbackLastImport() {
  const rb = await IDBStore.get('rollback');
  if (!rb) return;
  db = normalizeDB(rb);
  await IDBStore.set('rollback', null);
  await saveDB();
  renderAll();
  alert('Попередній стан бази відновлено.');
}

function exportCSV() {
  const rows = [
    ["Назва", "Тип", "Категорія", "S/N", "Кількість", "Статус", "Позивний", "Примітка"],
    ...db.items.filter(i => !i.archived).map(i => [
      i.name, i.type === 'consumable' ? 'Розхідник' : 'Номерне',
      i.cat, i.sn || '', i.qty, i.status, i.holder || '', i.note || ''
    ])
  ];
  const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';')).join('\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), 'zavgosp_sklad.csv');
}

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function closeModals(force = false) {
  if (!force) return;
  document.querySelectorAll('.modal').forEach(m => m.classList.remove('open'));
}

// СТАРТ
initApp();
