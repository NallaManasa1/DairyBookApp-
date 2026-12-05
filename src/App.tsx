import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Milk, Users, Wallet, Clock, Plus, Pencil, Trash2, MessageCircle, Download, Upload, Eraser, X, Check, Sparkles, Copy, MessageSquare, HelpCircle, Phone, QrCode, ScanLine, ExternalLink } from 'lucide-react';

type Customer = { id: string; name: string; phone: string; rate: number; pref: string };
type Entry = { id: string; customerId: string; month: string; day: number; session: string; qty: number };
type Payment = { id: string; customerId: string; month: string; amount: number; date: string };

const MONTHS = [
  { v: '2026-10', l: 'Oct 2026' }, { v: '2026-11', l: 'Nov 2026' }, { v: '2026-12', l: 'Dec 2026' },
  { v: '2027-01', l: 'Jan 2027' }, { v: '2027-02', l: 'Feb 2027' }, { v: '2027-03', l: 'Mar 2027' },
];
function qLabel(q: number) { if (!q) return ''; if (q === 0.25) return '1/4'; if (q === 0.5) return '1/2'; if (q === 0.75) return '3/4'; return String(q); }
function formatQty(q: number) { return q ? qLabel(q) : ''; }
function parseQtyInput(raw: string): number | null {
  const s = (raw || '').trim().replace(/\s+/g, '');
  if (!s) return 0;
  if (!/^[0-9./+]+$/.test(s)) return null;
  const parts = s.split('+').filter(Boolean);
  if (!parts.length) return null;
  let total = 0;
  for (const part of parts) {
    if (part.includes('/')) {
      const [n, d] = part.split('/');
      const num = parseFloat(n), den = parseFloat(d);
      if (isNaN(num) || isNaN(den) || den === 0) return null;
      total += num / den;
    } else {
      const v = parseFloat(part);
      if (isNaN(v)) return null;
      total += v;
    }
  }
  if (total < 0 || total > 20) return null;
  return Math.round(total * 100) / 100;
}
function inr(n: number) { return '₹' + Math.round(n).toLocaleString('en-IN'); }

function cleanPhone(raw: string): string {
  let d = raw.replace(/\D/g, '');
  if (d.startsWith('91') && d.length > 10) d = d.slice(2);
  if (d.startsWith('0')) d = d.slice(1);
  if (d.startsWith('91') && d.length > 10) d = d.slice(2);
  return d.slice(0, 10);
}
function phoneStatus(phone: string): { state: 'empty' | 'short' | 'invalid' | 'valid'; msg: string; remaining: number } {
  const p = cleanPhone(phone || '');
  if (!p) return { state: 'empty', msg: '10-digit mobile number ivvandi', remaining: 10 };
  if (p.length < 10) return { state: 'short', msg: `Inka ${10 - p.length} digits kavali...`, remaining: 10 - p.length };
  if (!/^[6-9]/.test(p)) return { state: 'invalid', msg: 'Indian mobile number 6,7,8,9 tho start avvali', remaining: 0 };
  return { state: 'valid', msg: 'Valid number - WhatsApp ki bill pampochu', remaining: 0 };
}
function isValidPhone(phone: string) { return phoneStatus(phone).state === 'valid'; }

function upiStatus(id: string): { state: 'empty' | 'invalid' | 'valid'; msg: string } {
  const s = (id || '').trim();
  if (!s) return { state: 'empty', msg: 'Mee UPI ID ikkada pettandi' };
  if (/\s/.test(s)) return { state: 'invalid', msg: 'UPI ID lo space undakudadu ❌' };
  if (!s.includes('@')) return { state: 'invalid', msg: 'UPI ID lo @ undali ❌ Ex: 98490XXXXX@okhdfcbank' };
  const parts = s.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return { state: 'invalid', msg: 'Correct UPI ID pettandi ❌' };
  return { state: 'valid', msg: 'Valid UPI ID ✅' };
}
function isValidUpi(id: string) { return upiStatus(id).state === 'valid'; }

// LOCAL SAVE FIX: browser localStorage lo save chesthundi - laptop lo pani chesthundi
type StoredRec = { id: string; value: any; key?: string };
function loadDB(): Record<string, StoredRec[]> {
  try { return JSON.parse(localStorage.getItem('milk-diary-db') || '{}'); } catch { return {}; }
}
function saveDB(db: Record<string, StoredRec[]>) {
  localStorage.setItem('milk-diary-db', JSON.stringify(db));
}
async function api(action: string, args: any) {
  const db = loadDB();
  const col = args?.collection || '';
  if (!db[col]) db[col] = [];
  if (action === 'records.list') {
    return { records: db[col] };
  }
  if (action === 'records.create') {
    const key = args?.idempotency_key;
    if (key) {
      const found = db[col].find((r: any) => r.key === key);
      if (found) return { id: found.id };
    }
    const id = (Math.random().toString(36).slice(2, 10) + Date.now().toString(36));
    db[col].push({ id, value: args.value, key });
    saveDB(db);
    return { id };
  }
  if (action === 'records.replace') {
    const idx = db[col].findIndex((r: any) => r.id === args.id);
    if (idx >= 0) db[col][idx].value = args.value;
    saveDB(db);
    return { id: args.id };
  }
  if (action === 'records.delete') {
    db[col] = db[col].filter((r: any) => r.id !== args.id);
    saveDB(db);
    return { id: args.id };
  }
  throw new Error('Save avvaledu, malli try cheyandi');
}
async function listAll(collection: string) {
  const d = await api("records.list", { collection });
  return (d.records || []) as any[];
}
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

/* ================= QR CODE GENERATOR (Pure JS, Local Canvas) ================= */
const ECC_PER_BLOCK = [
  [-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
  [-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],
  [-1,13,22,18,26,18,24,18,22,20,24,28,26,24,20,30,24,28,28,26,30,28,30,30,30,30,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
  [-1,17,28,22,16,22,28,26,26,24,28,24,28,22,24,24,30,28,28,26,28,30,24,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
];
const NUM_BLOCKS = [
  [1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],
  [1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49,51],
  [1,1,2,2,4,4,6,6,8,8,8,10,12,16,12,17,16,18,21,20,23,23,25,27,29,34,34,35,38,40,43,45,48,51,53,56,59,62,65,68],
  [1,1,2,4,4,8,4,4,8,4,4,8,4,4,8,4,4,8,4,4,8,4,4,8,4,4,8,4,4,8,4,4,8,4,4,8,4,4,8,4,4],
];
const GF_EXP = new Array(512).fill(0);
const GF_LOG = new Array(256).fill(0);
(function initGF() {
  let x = 1;
  for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x >= 256) x ^= 0x11D; }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();
function gfMultiply(x: number, y: number) {
  if (x === 0 || y === 0) return 0;
  return GF_EXP[GF_LOG[x] + GF_LOG[y]];
}
function rsDivisor(degree: number) {
  const result = new Array(degree).fill(0);
  result[result.length - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < result.length; j++) {
      result[j] = gfMultiply(result[j], root);
      if (j + 1 < result.length) result[j] ^= result[j + 1];
    }
    root = gfMultiply(root, 0x02);
  }
  return result;
}
function rsRemainder(data: number[], divisor: number[]) {
  const result = new Array(divisor.length).fill(0);
  for (const b of data) {
    const factor = b ^ result.shift()!;
    result.push(0);
    for (let i = 0; i < result.length; i++) result[i] ^= gfMultiply(divisor[i], factor);
  }
  return result;
}
function getNumRawDataModules(ver: number) {
  let result = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const numAlign = Math.floor(ver / 7) + 2;
    result -= (25 * numAlign - 10) * numAlign - 55;
    if (ver >= 7) result -= 36;
  }
  return result;
}
function getNumDataCodewords(ver: number, ecl: number) {
  return Math.floor(getNumRawDataModules(ver) / 8) - ECC_PER_BLOCK[ecl][ver] * NUM_BLOCKS[ecl][ver];
}
function getAlignmentPositions(ver: number): number[] {
  if (ver === 1) return [];
  const num = Math.floor(ver / 7) + 2;
  const step = ver === 32 ? 26 : Math.floor((ver * 8 + num * 3 + 5) / (num * 4 - 4)) * 2;
  const result = new Array(num).fill(0);
  result[0] = 6;
  for (let i = result.length - 1, pos = ver * 4 + 10; i >= 1; i--, pos -= step) result[i] = pos;
  return result;
}
class BitBuffer {
  bits: number[] = [];
  appendBits(val: number, len: number) { for (let i = len - 1; i >= 0; i--) this.bits.push((val >>> i) & 1); }
  get length() { return this.bits.length; }
}
function createQrMatrix(text: string, ecl = 1): boolean[][] {
  const bytes = Array.from(new TextEncoder().encode(text));
  let version = 1;
  for (version = 1; version <= 40; version++) {
    const capBits = getNumDataCodewords(version, ecl) * 8;
    const lenBits = version <= 9 ? 8 : 16;
    if (4 + lenBits + bytes.length * 8 <= capBits) break;
  }
  if (version > 40) throw new Error('Text too long for QR');
  const bb = new BitBuffer();
  bb.appendBits(0x4, 4);
  bb.appendBits(bytes.length, version <= 9 ? 8 : 16);
  for (const b of bytes) bb.appendBits(b, 8);
  const capBits = getNumDataCodewords(version, ecl) * 8;
  bb.appendBits(0, Math.min(4, capBits - bb.length));
  bb.appendBits(0, (8 - (bb.length % 8)) % 8);
  for (let pad = 0xEC; bb.length < capBits; pad ^= 0xEC ^ 0x11) bb.appendBits(pad, 8);
  const data: number[] = [];
  for (let i = 0; i < bb.bits.length; i += 8) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bb.bits[i + j];
    data.push(b);
  }
  const numBlocks = NUM_BLOCKS[ecl][version];
  const blockEccLen = ECC_PER_BLOCK[ecl][version];
  const rawCodewords = Math.floor(getNumRawDataModules(version) / 8);
  const numShortBlocks = numBlocks - (rawCodewords % numBlocks);
  const shortBlockLen = Math.floor(rawCodewords / numBlocks);
  const blocks: number[][] = [];
  const divisor = rsDivisor(blockEccLen);
  let k = 0;
  for (let i = 0; i < numBlocks; i++) {
    const datLen = shortBlockLen - blockEccLen + (i >= numShortBlocks ? 1 : 0);
    const block = data.slice(k, k + datLen);
    k += datLen;
    const ecc = rsRemainder(block, divisor);
    block.push(...ecc);
    blocks.push(block);
  }
  const result: number[] = [];
  const maxLen = Math.max(...blocks.map(b => b.length));
  for (let i = 0; i < maxLen; i++) for (const block of blocks) if (i < block.length) result.push(block[i]);

  const size = version * 4 + 17;
  const modules: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const isFunc: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  function setFunc(x: number, y: number, dark: boolean) {
    if (x >= 0 && x < size && y >= 0 && y < size) { modules[y][x] = dark; isFunc[y][x] = true; }
  }
  function getBit(x: number, i: number) { return ((x >>> i) & 1) !== 0; }
  function drawFinder(x: number, y: number) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const dist = Math.max(Math.abs(dx), Math.abs(dy));
      const xx = x + dx, yy = y + dy;
      if (xx >= 0 && xx < size && yy >= 0 && yy < size) setFunc(xx, yy, dist !== 2 && dist !== 4);
    }
  }
  function drawAlign(x: number, y: number) {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) setFunc(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  function drawFormat(mask: number) {
    let d = (ecl << 3) | mask;
    let rem = d;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((d << 10) | rem) ^ 0x5412;
    for (let i = 0; i <= 5; i++) setFunc(8, i, getBit(bits, i));
    setFunc(8, 7, getBit(bits, 6));
    setFunc(8, 8, getBit(bits, 7));
    setFunc(7, 8, getBit(bits, 8));
    for (let i = 9; i < 15; i++) setFunc(14 - i, 8, getBit(bits, i));
    for (let i = 0; i < 8; i++) setFunc(size - 1 - i, 8, getBit(bits, i));
    for (let i = 8; i < 15; i++) setFunc(8, size - 15 + i, getBit(bits, i));
    setFunc(8, size - 8, true);
  }
  function drawFunction() {
    for (let i = 0; i < size; i++) { setFunc(6, i, i % 2 === 0); setFunc(i, 6, i % 2 === 0); }
    drawFinder(3, 3); drawFinder(size - 4, 3); drawFinder(3, size - 4);
    const pos = getAlignmentPositions(version);
    const n = pos.length;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (!(i === 0 && j === 0 || i === 0 && j === n - 1 || j === 0 && i === n - 1)) drawAlign(pos[j], pos[i]);
    }
    drawFormat(0);
  }
  function drawCodewords(dataArr: number[]) {
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const upward = ((right + 1) & 2) === 0;
          const y = upward ? size - 1 - vert : vert;
          if (!isFunc[y][x] && i < dataArr.length * 8) {
            modules[y][x] = getBit(dataArr[i >>> 3], 7 - (i & 7));
            i++;
          }
        }
      }
    }
  }
  function applyMask(mask: number) {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let invert = false;
      switch (mask) {
        case 0: invert = (x + y) % 2 === 0; break;
        case 1: invert = y % 2 === 0; break;
        case 2: invert = x % 3 === 0; break;
        case 3: invert = (x + y) % 3 === 0; break;
        case 4: invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
        case 5: invert = (x * y) % 2 + (x * y) % 3 === 0; break;
        case 6: invert = ((x * y) % 2 + (x * y) % 3) % 2 === 0; break;
        case 7: invert = ((x + y) % 2 + (x * y) % 3) % 2 === 0; break;
      }
      if (!isFunc[y][x] && invert) modules[y][x] = !modules[y][x];
    }
  }
  function penaltyScore() {
    let result = 0;
    for (let y = 0; y < size; y++) {
      let runColor = false, runX = 0;
      for (let x = 0; x < size; x++) {
        if (modules[y][x] === runColor) { runX++; if (runX === 5) result += 3; else if (runX > 5) result++; }
        else { runColor = modules[y][x]; runX = 1; }
      }
    }
    for (let x = 0; x < size; x++) {
      let runColor = false, runY = 0;
      for (let y = 0; y < size; y++) {
        if (modules[y][x] === runColor) { runY++; if (runY === 5) result += 3; else if (runY > 5) result++; }
        else { runColor = modules[y][x]; runY = 1; }
      }
    }
    for (let y = 0; y < size - 1; y++) for (let x = 0; x < size - 1; x++) {
      const c = modules[y][x];
      if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) result += 3;
    }
    let dark = 0;
    for (const row of modules) for (const cell of row) if (cell) dark++;
    const total = size * size;
    const kk = Math.floor((Math.abs(dark * 20 - total * 10) + total - 1) / total) - 1;
    result += kk * 10;
    return result;
  }
  drawFunction();
  drawCodewords(result);
  const original = modules.map(r => r.slice());
  let bestMask = 0, bestPenalty = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) modules[y][x] = original[y][x];
    applyMask(mask);
    drawFormat(mask);
    const p = penaltyScore();
    if (p < bestPenalty) { bestPenalty = p; bestMask = mask; }
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) modules[y][x] = original[y][x];
  applyMask(bestMask);
  drawFormat(bestMask);
  return modules;
}

function QrCanvas({ text, size = 220 }: { text: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || !text) return;
    try {
      const matrix = createQrMatrix(text, 1);
      const n = matrix.length;
      const quiet = 4;
      const total = n + quiet * 2;
      const scale = Math.floor(size / total);
      const actual = scale * total;
      canvas.width = actual;
      canvas.height = actual;
      canvas.style.width = actual + 'px';
      canvas.style.height = actual + 'px';
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, actual, actual);
      ctx.fillStyle = '#111827';
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        if (matrix[y][x]) ctx.fillRect((x + quiet) * scale, (y + quiet) * scale, scale, scale);
      }
    } catch (e) {
      const ctx = canvas.getContext('2d');
      if (ctx) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = '#ef4444'; ctx.font = '12px sans-serif'; ctx.fillText('QR error', 10, 20); }
    }
  }, [text, size]);
  return <canvas ref={ref} className="rounded-xl border border-slate-200 bg-white" aria-label="UPI QR Code" />;
}

export default function App() {
  const [month, setMonth] = useState('2026-11');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [section, setSection] = useState<'entry' | 'customers' | 'bill' | 'pay'>('entry');
  const [activeSession, setActiveSession] = useState<'M' | 'E'>('M');
  const [cName, setCName] = useState(''); const [cPhone, setCPhone] = useState(''); const [cRate, setCRate] = useState('60'); const [cPref, setCPref] = useState('M');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [phoneShake, setPhoneShake] = useState(false);
  const [qCust, setQCust] = useState(''); const [qDay, setQDay] = useState(String(new Date().getDate())); const [qSession, setQSession] = useState<'M' | 'E' | 'Both'>('M'); const [qQty, setQQty] = useState('1/2');
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savedFlash, setSavedFlash] = useState<string | null>(null);
  const [cellErr, setCellErr] = useState<string | null>(null);
  const [pCust, setPCust] = useState(''); const [pAmt, setPAmt] = useState(''); const [pDate, setPDate] = useState(new Date().toISOString().slice(0, 10));
  const [showIO, setShowIO] = useState(false); const [ioText, setIOText] = useState(''); const [confirmClear, setConfirmClear] = useState(false);
  const [billFilter, setBillFilter] = useState<'All' | 'Pending' | 'Paid' | 'Partial'>('All'); const [billSearch, setBillSearch] = useState('');

  // UPI Settings
  const [upiId, setUpiId] = useState('');
  const [shopName, setShopName] = useState('Milk Diary');
  const [savedUpiId, setSavedUpiId] = useState('');
  const [savedShopName, setSavedShopName] = useState('Milk Diary');
  const [settingsRecordId, setSettingsRecordId] = useState<string | null>(null);
  const [qrCustomerId, setQrCustomerId] = useState<string | null>(null);
  const [installPrompt, setInstallPrompt] = useState<any>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  useEffect(() => {
    const h = (e: any) => { e.preventDefault(); setInstallPrompt(e); };
    const done = () => { setIsInstalled(true); setInstallPrompt(null); };
    window.addEventListener('beforeinstallprompt', h);
    window.addEventListener('appinstalled', done);
    // @ts-ignore
    if (window.matchMedia('(display-mode: standalone)').matches) setIsInstalled(true);
    return () => { window.removeEventListener('beforeinstallprompt', h); window.removeEventListener('appinstalled', done); };
  }, []);
  async function installApp() {
    if (installPrompt) { installPrompt.prompt(); const r = await installPrompt.userChoice; if (r.outcome === 'accepted') setInstallPrompt(null); return; }
    setMsg('Phone lo: Browser menu (3 dots) > Add to Home screen / Install app click cheyandi');
  }

  const pStatus = phoneStatus(cPhone);
  const phoneValid = pStatus.state === 'valid';
  const canSaveCustomer = cName.trim().length > 0 && phoneValid;
  const uStatus = upiStatus(upiId);
  const uValid = uStatus.state === 'valid';

  async function reload() {
    const [c, e, p] = await Promise.all([listAll('customers'), listAll('entries'), listAll('payments')]);
    const cust = c.map((r: any) => ({ id: r.id, ...r.value }));
    const ent = e.map((r: any) => ({ id: r.id, ...r.value }));
    const pay = p.map((r: any) => ({ id: r.id, ...r.value }));
    setCustomers(cust); setEntries(ent); setPayments(pay);
    if (cust.length && !qCust) setQCust(cust[0].id);
    if (cust.length && !pCust) setPCust(cust[0].id);
    return { cust, ent, pay };
  }

  async function loadSettings() {
    try {
      const all = await listAll('settings');
      const found = all.find((r: any) => r.value?.type === 'upi') || all[0];
      if (found) {
        const v = found.value || {};
        setSettingsRecordId(found.id);
        setUpiId(v.upiId || '');
        setShopName(v.shopName || 'Milk Diary');
        setSavedUpiId(v.upiId || '');
        setSavedShopName(v.shopName || 'Milk Diary');
      }
    } catch {}
  }

  async function seedDemo(cust: Customer[]) {
    const demo = [
      { name: 'Meher Kumar', phone: '9849012345', rate: 60, pref: 'M' },
      { name: 'Lakshmi', phone: '9849023456', rate: 60, pref: 'M' },
      { name: 'Ramesh', phone: '9849034567', rate: 60, pref: 'E' },
    ];
    const ids: string[] = [];
    for (const d of demo) {
      const r = await api("records.create", { collection: 'customers', value: d, idempotency_key: 'demo-' + d.phone });
      ids.push(r.id);
    }
    const sample: [number, number, string, number][] = [[0, 1, 'M', 1], [0, 2, 'M', 1], [0, 3, 'M', 0.5], [1, 1, 'M', 0.5], [1, 2, 'M', 0.5], [1, 3, 'M', 1], [2, 1, 'E', 1], [2, 2, 'E', 1.5], [2, 3, 'E', 1]];
    for (const [ci, day, sess, qty] of sample) {
      await api("records.create", { collection: 'entries', value: { customerId: ids[ci], month: '2026-11', day, session: sess, qty }, idempotency_key: `demo-e-${ci}-${day}-${sess}` });
    }
    await api("records.create", { collection: 'payments', value: { customerId: ids[0], month: '2026-11', amount: 300, date: '2026-11-05' }, idempotency_key: 'demo-pay-1' });
    await reload();
    setMsg('Demo data add ayyindi — Meher, Lakshmi, Ramesh');
  }

  useEffect(() => {
    (async () => {
      try { const { cust } = await reload(); await loadSettings(); if (!cust.length) await seedDemo(cust); }
      catch (e: any) { setErr('Data load avvaledu. App malli open cheyandi.'); }
      setLoading(false);
    })();
  }, []);

  const monthEntries = entries.filter(e => e.month === month);
  const monthPayments = payments.filter(p => p.month === month);
  const stats = useMemo(() => {
    let litres = 0, bill = 0;
    customers.forEach(c => {
      const t = monthEntries.filter(e => e.customerId === c.id).reduce((s, e) => s + e.qty, 0);
      litres += t; bill += t * c.rate;
    });
    const collected = monthPayments.reduce((s, p) => s + p.amount, 0);
    return { litres, bill, collected, pending: Math.max(0, bill - collected) };
  }, [customers, monthEntries, monthPayments]);

  function custStats(c: Customer) {
    const t = monthEntries.filter(e => e.customerId === c.id).reduce((s, e) => s + e.qty, 0);
    const b = t * c.rate;
    const paid = monthPayments.filter(p => p.customerId === c.id).reduce((s, p) => s + p.amount, 0);
    return { t, b, paid, bal: b - paid };
  }
  function entryQty(cid: string, day: number, sess: string) { return monthEntries.find(e => e.customerId === cid && e.day === day && e.session === sess)?.qty || 0; }

  async function saveCellQty(cid: string, day: number, sess: string, next: number) {
    const existing = monthEntries.find(e => e.customerId === cid && e.day === day && e.session === sess);
    if (next === 0 && existing) { await api("records.delete", { collection: 'entries', id: existing.id }); }
    else if (existing) { await api("records.replace", { collection: 'entries', id: existing.id, value: { customerId: cid, month, day, session: sess, qty: next } }); }
    else if (next > 0) { await api("records.create", { collection: 'entries', value: { customerId: cid, month, day, session: sess, qty: next }, idempotency_key: uid() }); }
  }
  async function commitCell(cid: string, day: number, key: string, raw: string) {
    const parsed = parseQtyInput(raw);
    if (parsed === null) { setCellErr('Quantity correct ga type cheyandi — Ex: 1/2, 1, 1+1'); return; }
    setCellErr(null); setErr('');
    try {
      await saveCellQty(cid, day, activeSession, parsed);
      setDrafts(prev => { const n = { ...prev }; delete n[key]; return n; });
      setSavedFlash(key);
      setTimeout(() => setSavedFlash(cur => cur === key ? null : cur), 1600);
      await reload();
    } catch (e: any) { setErr(e.message); }
  }
  function liveTotal(c: Customer) {
    let tot = 0;
    for (const d of days) {
      const otherSess = activeSession === 'M' ? 'E' : 'M';
      tot += entryQty(c.id, d, otherSess);
      const key = `${c.id}-${d}-${activeSession}`;
      if (drafts[key] !== undefined) { const p = parseQtyInput(drafts[key]); tot += p === null ? 0 : p; }
      else tot += entryQty(c.id, d, activeSession);
    }
    return Math.round(tot * 100) / 100;
  }

  async function saveCustomer() {
    if (!cName.trim()) { setErr('Name pettandi'); return; }
    if (!phoneValid) {
      setPhoneShake(true);
      setTimeout(() => setPhoneShake(false), 500);
      setErr(pStatus.msg);
      return;
    }
    const val = { name: cName.trim(), phone: cleanPhone(cPhone), rate: Number(cRate) || 60, pref: cPref };
    try {
      if (editingId) await api("records.replace", { collection: 'customers', id: editingId, value: val });
      else await api("records.create", { collection: 'customers', value: val, idempotency_key: uid() });
      setCName(''); setCPhone(''); setCRate('60'); setEditingId(null); setMsg('Customer save ayyindi'); await reload();
    } catch (e: any) { setErr(e.message); }
  }
  async function delCustomer(id: string) {
    try { await api("records.delete", { collection: 'customers', id }); setMsg('Customer delete ayyindi'); await reload(); } catch (e: any) { setErr(e.message); }
  }
  async function saveQuick() {
    if (!qCust) { setErr('First customer add cheyandi'); return; }
    const day = Number(qDay);
    if (!day || day < 1 || day > 31) { setErr('Day 1 nunchi 31 varaku enter cheyandi'); return; }
    const qty = parseQtyInput(qQty);
    if (qty === null) { setErr('Quantity correct ga type cheyandi — Ex: 1/2, 1, 1+1'); return; }
    const sessions = qSession === 'Both' ? ['M', 'E'] : [qSession];
    try {
      for (const sess of sessions) await saveCellQty(qCust, day, sess, qty);
      setMsg(`Saved! Day ${day} — ${qLabel(qty) || '0'} Litre`); await reload();
    } catch (e: any) { setErr(e.message); }
  }
  async function savePayment() {
    const amt = Number(pAmt); if (!pCust || !amt) { setErr('Customer + amount enter cheyandi'); return; }
    try { await api("records.create", { collection: 'payments', value: { customerId: pCust, month, amount: amt, date: pDate }, idempotency_key: uid() }); setPAmt(''); setMsg('Payment record ayyindi'); await reload(); }
    catch (e: any) { setErr(e.message); }
  }
  async function clearMonth() {
    try {
      for (const e of monthEntries) await api("records.delete", { collection: 'entries', id: e.id });
      for (const p of monthPayments) await api("records.delete", { collection: 'payments', id: p.id });
      setConfirmClear(false); setMsg('Ee month data clear ayyindi'); await reload();
    } catch (e: any) { setErr(e.message); }
  }
  async function deleteDemo() {
    try {
      const demoNames = ['Meher Kumar', 'Lakshmi', 'Ramesh'];
      const demo = customers.filter(c => demoNames.includes(c.name));
      const ids = new Set(demo.map(d => d.id));
      for (const e of entries.filter(x => ids.has(x.customerId))) await api("records.delete", { collection: 'entries', id: e.id });
      for (const p of payments.filter(x => ids.has(x.customerId))) await api("records.delete", { collection: 'payments', id: p.id });
      for (const d of demo) await api("records.delete", { collection: 'customers', id: d.id });
      setMsg('Demo data delete ayyindi'); await reload();
    } catch (e: any) { setErr(e.message); }
  }
  function doExport() { setIOText(JSON.stringify({ customers, entries, payments }, null, 2)); }
  async function doImport() {
    try {
      const d = JSON.parse(ioText);
      for (const c of (d.customers || [])) await api("records.create", { collection: 'customers', value: { name: c.name, phone: cleanPhone(c.phone || ''), rate: c.rate || 60, pref: c.pref || 'M' } , idempotency_key: uid() });
      setMsg('Import ayyindi'); setShowIO(false); await reload();
    } catch { setErr('Import fail — correct JSON paste cheyandi'); }
  }

  async function saveUpiSettings() {
    if (!uValid) { setErr(uStatus.msg); return; }
    if (!shopName.trim()) { setErr('Shop Peru pettandi'); return; }
    try {
      const val = { upiId: upiId.trim(), shopName: shopName.trim(), type: 'upi' };
      if (settingsRecordId) {
        await api("records.replace", { collection: 'settings', id: settingsRecordId, value: val });
      } else {
        const all = await listAll('settings');
        const found = all.find((r: any) => r.value?.type === 'upi');
        if (found) {
          await api("records.replace", { collection: 'settings', id: found.id, value: val });
          setSettingsRecordId(found.id);
        } else {
          const r = await api("records.create", { collection: 'settings', value: val, idempotency_key: uid() });
          setSettingsRecordId(r.id);
        }
      }
      setSavedUpiId(upiId.trim());
      setSavedShopName(shopName.trim());
      setMsg('UPI ID save ayyindi ✅');
      setErr('');
    } catch (e: any) { setErr(e.message); }
  }

  function scrollToSettings() {
    const el = document.getElementById('upi-settings');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function handleQrBill(c: Customer) {
    if (!savedUpiId || !isValidUpi(savedUpiId)) {
      setErr('Mundhu mee UPI ID pettandi');
      scrollToSettings();
      return;
    }
    setQrCustomerId(c.id);
  }

  function buildUpiLinkForCustomer(c: Customer, bal: number) {
    const tn = `Milk Bill ${monthLabel} ${c.name}`;
    const pn = savedShopName || 'Milk Diary';
    return `upi://pay?pa=${savedUpiId}&pn=${encodeURIComponent(pn)}&am=${Math.round(bal)}&cu=INR&tn=${encodeURIComponent(tn)}`;
  }
  function buildMyUpiLink() {
    const pn = savedShopName || 'Milk Diary';
    return `upi://pay?pa=${savedUpiId}&pn=${encodeURIComponent(pn)}&cu=INR`;
  }

  function copyText(text: string, okMsg: string) {
    const ta = document.createElement('textarea');
    ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    try { document.execCommand('copy'); } catch {}
    document.body.removeChild(ta);
    setMsg(okMsg); setErr('');
  }

  const monthLabel = MONTHS.find(m => m.v === month)?.l || month;
  function exportBillsPDF() {
    const rows = customers.map(c => { const s = custStats(c); return { name: c.name, phone: c.phone, rate: c.rate, litres: Math.round(s.t * 100) / 100, bill: Math.round(s.b), paid: Math.round(s.paid), bal: Math.round(s.bal) }; });
    const totalBill = rows.reduce((a, r) => a + r.bill, 0);
    const totalPaid = rows.reduce((a, r) => a + r.paid, 0);
    const totalBal = rows.reduce((a, r) => a + r.bal, 0);
    const totalLitres = rows.reduce((a, r) => a + r.litres, 0);
    const html = `<!DOCTYPE html><html><head><title>Monthly Bills - ${monthLabel}</title><style>
      body{font-family:Arial,sans-serif;padding:24px;color:#111} h1{font-size:22px;margin:0} p{color:#555}
      table{width:100%;border-collapse:collapse;margin-top:16px} th,td{border:1px solid #ccc;padding:8px;text-align:left;font-size:14px}
      th{background:#0b7a43;color:#fff} .tot{font-weight:bold;background:#f0f0f0}
      @media print{ button{display:none} }
    </style></head><body>
    <h1>Milk Diary - Monthly Bills</h1><p>${monthLabel} • Roju Roju Lekka</p>
    <table><thead><tr><th>Customer</th><th>Phone</th><th>Litres</th><th>Rate</th><th>Total Bill</th><th>Paid</th><th>Balance</th></tr></thead>
    <tbody>${rows.map(r => `<tr><td>${r.name}</td><td>${r.phone}</td><td>${r.litres} L</td><td>Rs.${r.rate}/L</td><td>Rs.${r.bill}</td><td>Rs.${r.paid}</td><td>Rs.${r.bal}</td></tr>`).join('')}
    <tr class="tot"><td colspan="2">Total (${rows.length} customers)</td><td>${Math.round(totalLitres * 100) / 100} L</td><td>-</td><td>Rs.${totalBill}</td><td>Rs.${totalPaid}</td><td>Rs.${totalBal}</td></tr>
    </tbody></table><p style="margin-top:16px">Print / Save as PDF cheyadaniki - Ctrl+P kotti, Destination lo Save as PDF select cheyandi.</p>
    <button onclick="window.print()" style="padding:10px 20px;background:#0b7a43;color:#fff;border:none;border-radius:8px;font-size:16px;cursor:pointer">Print / Save as PDF</button>
    </body></html>`;
    const w = window.open('', '_blank');
    if (!w) { setErr('Popup block ayyindi - browser lo popup allow cheyandi'); return; }
    w.document.write(html); w.document.close();
  }

  function billText(c: Customer) {
    const s = custStats(c);
    return `Namaste ${c.name}, Milk Bill - ${monthLabel}\nTotal Milk: ${Math.round(s.t * 100) / 100} Litres\nRate: ₹${c.rate}/L\nTotal Bill: ₹${Math.round(s.b)}\nPaid: ₹${Math.round(s.paid)}\nBalance: ₹${Math.round(s.bal)}\nDhanyavadalu!`;
  }
  function copyBill(c: Customer) {
    copyText(billText(c), 'Copied! WhatsApp lo paste cheyandi');
  }

  const days = Array.from({ length: 31 }, (_, i) => i + 1);
  const tabs = [
    { k: 'customers' as const, n: '1', l: 'Customers' },
    { k: 'entry' as const, n: '2', l: 'Daily Entry' },
    { k: 'bill' as const, n: '3', l: 'Monthly Bills' },
    { k: 'pay' as const, n: '4', l: 'Payments' },
  ];

  const inputCls = "w-full border border-slate-300 rounded-xl px-3 py-2.5 text-base bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 min-h-[48px]";

  const qrCustomer = qrCustomerId ? customers.find(c => c.id === qrCustomerId) : null;
  const qrStats = qrCustomer ? custStats(qrCustomer) : null;
  const qrUpiLink = qrCustomer && qrStats ? buildUpiLinkForCustomer(qrCustomer, qrStats.bal) : '';
  const myUpiLink = savedUpiId && isValidUpi(savedUpiId) ? buildMyUpiLink() : '';

  return (
    <div data-safe-area-inset-root style={{ boxSizing: 'border-box', paddingTop: 'var(--safe-area-inset-top)' }} className="min-h-screen bg-[#f6f8fb]">
      <style>{`@keyframes shakeX{0%,100%{transform:translateX(0)}20%{transform:translateX(-6px)}40%{transform:translateX(6px)}60%{transform:translateX(-4px)}80%{transform:translateX(4px)}} .shake{animation:shakeX .45s ease}`}</style>

      <div className="max-w-5xl mx-auto px-3 sm:px-4 pb-10">
        <header data-safe-area-sticky-top style={{ top: 'var(--safe-area-inset-top)' }} className="sticky z-20 mt-3 bg-white rounded-2xl shadow-sm border border-slate-200 px-4 py-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0"><Milk size={24} /></div>
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-900 leading-none">Milk Diary</h1>
                <p className="text-sm text-slate-500 mt-1">{monthLabel} • Roju Roju Lekka</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <select value={month} onChange={e => setMonth(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-2 font-semibold bg-white min-h-[44px]">{MONTHS.map(m => <option key={m.v} value={m.v}>{m.l}</option>)}</select>
              <button onClick={installApp} className="bg-slate-900 text-white rounded-xl px-3 py-2 font-bold text-sm min-h-[44px]">📥 {isInstalled ? 'App Installed ✓' : 'App Download'}</button>
              <button onClick={() => { setShowIO(true); doExport(); }} className="border border-slate-300 rounded-xl p-2.5 min-h-[44px] min-w-[44px] flex items-center justify-center bg-white hover:bg-slate-50" aria-label="Export Import"><Upload size={18} /></button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 mt-4">
            {[
              { l: 'Total Customers', v: String(customers.length), icon: Users },
              { l: 'Total Litres', v: String(Math.round(stats.litres * 100) / 100), icon: Milk },
              { l: 'Total Bill', v: inr(stats.bill), icon: Wallet },
              { l: 'Collected', v: inr(stats.collected), icon: Check },
              { l: 'Pending', v: inr(stats.pending), icon: Clock },
            ].map(c => (
              <div key={c.l} className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5">
                <div className="flex items-center gap-1.5 text-slate-500 text-xs font-semibold uppercase tracking-wide"><c.icon size={13} />{c.l}</div>
                <div className="font-extrabold text-lg text-slate-900 truncate mt-0.5">{c.v}</div>
              </div>
            ))}
          </div>

          <nav className="flex gap-1.5 mt-3 overflow-x-auto no-scrollbar pb-1">
            {tabs.map(t => (
              <button key={t.k} onClick={() => setSection(t.k)} className={`shrink-0 px-4 py-2 rounded-full min-h-[44px] text-sm font-semibold border ${section === t.k ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}`}>
                {t.n}. {t.l}
              </button>
            ))}
          </nav>
        </header>

        {/* My Payment / QR Settings - at top above customers */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 mt-4 min-h-[50vh]">
          {msg && <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-4 py-2.5 flex justify-between items-center mb-3 text-sm font-medium">{msg}<button onClick={() => setMsg('')} aria-label="Dismiss"><X size={16} /></button></div>}
          {err && <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-4 py-2.5 flex justify-between items-center mb-3 text-sm font-medium">{err}<button onClick={() => setErr('')} aria-label="Dismiss"><X size={16} /></button></div>}
          {loading && <p className="text-center py-12 text-slate-500">Loading...</p>}

          {section === 'entry' && !loading && (
            <>
              <div className="border-b border-slate-200 pb-4">
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <h2 className="text-xl font-bold text-slate-900">Quick Manual Entry</h2>
                  <div className="flex bg-slate-100 rounded-full p-1">{(['M', 'E'] as const).map(s => <button key={s} onClick={() => { setActiveSession(s); setQSession(s); }} className={`px-4 py-1.5 rounded-full text-sm font-semibold min-h-[40px] ${activeSession === s ? 'bg-emerald-600 text-white' : 'text-slate-600'}`}>{s === 'M' ? 'Morning' : 'Evening'}</button>)}</div>
                </div>
                <div className="grid grid-cols-2 gap-3 mt-3 [&>*]:min-w-0">
                  <select value={qCust} onChange={e => setQCust(e.target.value)} className={`${inputCls} col-span-2`}>{customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                  <input type="number" min={1} max={31} value={qDay} onChange={e => setQDay(e.target.value)} className={inputCls} aria-label="Day" placeholder="Day 1-31" />
                  <div className="flex bg-slate-100 rounded-xl p-1 min-w-0 col-span-2">{(['M', 'E', 'Both'] as const).map(s => <button key={s} onClick={() => setQSession(s)} className={`flex-1 min-w-0 px-2 py-1.5 rounded-lg text-sm font-semibold min-h-[44px] ${qSession === s ? 'bg-emerald-600 text-white' : 'text-slate-600'}`}>{s === 'M' ? 'Morning' : s === 'E' ? 'Evening' : 'Both'}</button>)}</div>
                  <input value={qQty} onChange={e => setQQty(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') saveQuick(); }} className={`${inputCls} col-span-2`} aria-label="Quantity" placeholder="Ex: 1/2, 1, 1+1" inputMode="decimal" />
                </div>
                <div className="flex gap-2 flex-wrap mt-3">
                  {['1/4', '1/2', '3/4', '1', '1.5', '2'].map(chip => (
                    <button key={chip} onClick={() => setQQty(chip)} className={`px-4 py-2 rounded-full text-sm font-bold border min-h-[44px] ${qQty === chip ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'}`}>{chip}</button>
                  ))}
                  <span className="text-sm text-slate-500 self-center ml-1">Chip click chesi kuda edit cheyochu</span>
                </div>
                <button onClick={saveQuick} className="w-full mt-4 bg-emerald-600 hover:bg-emerald-700 text-white text-base font-bold rounded-xl py-3 min-h-[52px]">Save Entry</button>
                <p className="text-sm text-slate-500 mt-2">Quantity manual ga type cheyandi: 0, 0.25, 0.5, 1, 1.5, 2 leda 1/4, 1/2, 3/4, 1+1, 1+1/2</p>
              </div>

              <div className="mt-5">
                <div className="flex items-center justify-between flex-wrap gap-2 mb-2">
                  <h2 className="text-lg font-bold text-slate-900">Daily Table — {monthLabel}</h2>
                  <span className="text-xs font-semibold bg-slate-100 border border-slate-200 px-3 py-1 rounded-full text-slate-600">{activeSession === 'M' ? 'Morning manual ga type cheyandi' : 'Evening manual ga type cheyandi'}</span>
                </div>
                {cellErr && <p className="text-sm text-red-600 mb-2">{cellErr}</p>}
                {customers.length === 0 ? <p className="text-slate-500 py-6">First customer add cheyandi — Customers page ki vellandi</p> : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="clean-table text-center min-w-[980px] w-full text-sm">
                      <thead><tr><th className="sticky left-0 bg-slate-100 p-2 text-left min-w-[130px] z-10 font-semibold">Customer</th>{days.map(d => <th key={d} className="p-1.5 min-w-[58px] font-semibold text-slate-600">{d}</th>)}<th className="p-2 min-w-[70px] bg-amber-50 font-bold">Total</th></tr></thead>
                      <tbody>{customers.map(c => { const tot = liveTotal(c); return (
                        <tr key={c.id}><td className="sticky left-0 bg-white p-2 text-left z-10"><span className="font-semibold text-slate-900" style={{ overflowWrap: 'anywhere' }}>{c.name}</span><br /><span className="text-xs text-slate-500">₹{c.rate}/L</span></td>
                          {days.map(d => { const key = `${c.id}-${d}-${activeSession}`; const savedQty = entryQty(c.id, d, activeSession); const val = drafts[key] !== undefined ? drafts[key] : formatQty(savedQty); const flash = savedFlash === key;
                            return <td key={d} className="p-0.5"><div className="relative"><input value={val} inputMode="decimal" placeholder="0" aria-label={`${c.name} day ${d}`} onChange={e => setDrafts(prev => ({ ...prev, [key]: e.target.value }))} onBlur={e => { if (drafts[key] !== undefined) commitCell(c.id, d, key, e.target.value); }} onKeyDown={e => { if (e.key === 'Enter') { commitCell(c.id, d, key, (e.target as HTMLInputElement).value); (e.target as HTMLInputElement).blur(); } }} className={`w-full min-w-[52px] text-center text-base py-2 px-1 rounded-lg border bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500 ${savedQty ? 'border-amber-300 bg-amber-50 font-bold' : 'border-slate-200'} ${flash ? '!border-emerald-500' : ''}`} />{flash && <span className="absolute -top-2 -right-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-1">Saved ✓</span>}</div></td>; })}
                          <td className="bg-amber-50 font-bold text-slate-900">{tot}</td>
                        </tr>); })}
                      </tbody>
                    </table>
                  </div>)}
                <p className="text-sm text-slate-500 mt-2">Cell lo direct ga type cheyandi — 1/2, 1, 1+1, 1+1/2 kuda ok. Enter / bayata click chesthe auto save avuthundi. Khali ga unte 0.</p>
              </div>
              <div className="flex gap-2 flex-wrap mt-4">
                {!confirmClear ? <button onClick={() => setConfirmClear(true)} className="flex items-center gap-2 border border-red-300 text-red-700 bg-white rounded-xl px-4 py-2 text-sm font-semibold min-h-[48px]"><Eraser size={16} /> Clear Month</button>
                  : <button onClick={clearMonth} className="bg-red-600 text-white rounded-xl px-4 py-2 text-sm font-semibold min-h-[48px]">Sure? Ee month clear cheyandi</button>}
                <button onClick={deleteDemo} className="flex items-center gap-2 border border-slate-300 rounded-xl px-4 py-2 text-sm font-semibold min-h-[48px] bg-white"><Sparkles size={16} /> Delete Demo Data</button>
              </div>
            </>
          )}

          {section === 'customers' && !loading && (
            <div>
              <h2 className="text-xl font-bold text-slate-900">{editingId ? 'Edit Customer' : 'Add Customer'}</h2>
              <div className="space-y-3 mt-4">
                <input value={cName} onChange={e => setCName(e.target.value)} placeholder="Name — Ex: Meher Kumar" className={inputCls} style={{ overflowWrap: 'anywhere' }} />
                <div>
                  <div className={`relative ${phoneShake ? 'shake' : ''}`}>
                    <Phone size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input value={cPhone} onChange={e => setCPhone(cleanPhone(e.target.value))} placeholder="Mobile number (10 digits)" type="tel" inputMode="numeric"
                      className={`${inputCls} pl-9 pr-12 ${pStatus.state === 'valid' ? '!border-emerald-500 bg-emerald-50/50' : pStatus.state === 'invalid' || phoneShake ? '!border-red-500 bg-red-50/50' : ''}`} />
                    <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm font-bold">
                      {pStatus.state === 'valid' ? <span className="text-emerald-600">✓</span> : pStatus.state === 'invalid' ? <span className="text-red-600">✕</span> : pStatus.state === 'short' ? <span className="text-amber-600">{cPhone.length}/10</span> : <span className="text-slate-400">10</span>}
                    </span>
                  </div>
                  <p className={`text-sm mt-1 ${pStatus.state === 'valid' ? 'text-emerald-600' : pStatus.state === 'invalid' ? 'text-red-600' : pStatus.state === 'short' ? 'text-amber-600' : 'text-slate-500'}`}>{pStatus.msg}</p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <input value={cRate} onChange={e => setCRate(e.target.value)} placeholder="Rate ₹/L" type="number" className={inputCls} />
                  <div className="flex gap-1">{(['M', 'E', 'Both'] as const).map(p => <button key={p} onClick={() => setCPref(p)} className={`flex-1 py-2 rounded-xl text-sm font-semibold min-h-[48px] border ${cPref === p ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white border-slate-300 text-slate-700'}`}>{p === 'M' ? 'Morning' : p === 'E' ? 'Evening' : 'Both'}</button>)}</div>
                </div>
                <button onClick={saveCustomer} disabled={!canSaveCustomer} className={`w-full text-base font-bold rounded-xl py-3 min-h-[52px] ${canSaveCustomer ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-slate-100 text-slate-400 cursor-not-allowed'}`}><Plus size={18} className="inline" /> {editingId ? 'Save Changes' : 'Add Customer'}</button>
                {!canSaveCustomer && <p className="text-sm text-center text-slate-500">Name + valid 10-digit number kavali</p>}
                {editingId && <button onClick={() => { setEditingId(null); setCName(''); setCPhone(''); }} className="w-full py-2 text-sm text-slate-500">Cancel</button>}
              </div>
              <div className="mt-6">
                <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">Customers ({customers.length})</h3>
                <div className="mt-2 divide-y divide-slate-100">
                {customers.map(c => { const s = custStats(c); const valid = isValidPhone(c.phone); return (
                  <div key={c.id} className="flex items-center gap-2 py-3">
                    <div className="flex-1 min-w-0"><p className="font-semibold text-slate-900" style={{ overflowWrap: 'anywhere' }}>{c.name}</p><p className="text-sm text-slate-500">{valid ? '✓' : '✕'} {c.phone || '—'} • ₹{c.rate}/L • {c.pref} • {Math.round(s.t * 100) / 100}L • Bal {inr(s.bal)}</p></div>
                    <button onClick={() => { setEditingId(c.id); setCName(c.name); setCPhone(cleanPhone(c.phone)); setCRate(String(c.rate)); setCPref(c.pref); }} className="p-3 rounded-xl bg-slate-100 min-h-[44px] min-w-[44px] flex items-center justify-center" aria-label="Edit"><Pencil size={16} /></button>
                    <button onClick={() => delCustomer(c.id)} className="p-3 rounded-xl bg-red-50 text-red-600 min-h-[44px] min-w-[44px] flex items-center justify-center" aria-label="Delete"><Trash2 size={16} /></button>
                  </div>); })}
                </div>
                {!customers.length && <p className="text-slate-500 py-4 text-center">No customers yet</p>}
              </div>
            </div>
          )}

          {section === 'bill' && !loading && (
            <>
              <div className="border border-emerald-200 rounded-2xl p-4 bg-emerald-50/60">
                <h2 className="text-base font-bold text-emerald-900 flex items-center gap-2"><HelpCircle size={18} /> How to Send Bill</h2>
                <ol className="mt-2 space-y-1 text-sm list-decimal list-inside text-slate-700">
                  <li>Month complete ayyaka customer row lo Bill check cheyandi</li>
                  <li>WhatsApp button click cheyandi — WhatsApp open avuthundi, Send press cheyandi</li>
                  <li>Number lekapothe Copy Bill chesi, ye app lo naina paste cheyandi</li>
                  <li>QR Bill click chesi, customer scan chesi pay cheyochu</li>
                </ol>
                <p className="text-sm mt-2 bg-white rounded-lg px-3 py-2 border border-slate-200 text-slate-600">Note: WhatsApp lo bill direct auto-send avvadhu, Send manam press cheyali — app message ready chesi isthundi</p>
                <div className="mt-3 bg-white rounded-xl p-3 border border-slate-200">
                  <p className="font-semibold text-slate-900 flex items-center gap-2 text-sm"><MessageCircle size={16} className="text-emerald-600" /> Send All Bills — Ela Pampali?</p>
                  <p className="text-sm mt-1 text-slate-500">Okkosari anni bills pampadam WhatsApp lo kudavadu. Oka customer ki WhatsApp open avuthundi, Send chesaka back vachi, next customer ki malli click cheyandi.</p>
                </div>
              </div>

              <div className="mt-6">
                <div className="flex items-center justify-between gap-2 flex-wrap"><h2 className="text-2xl font-extrabold text-slate-900">Monthly Bills</h2><button onClick={exportBillsPDF} className="bg-red-600 hover:bg-red-700 text-white font-bold px-4 py-2.5 rounded-xl min-h-[44px] text-sm">📄 PDF Export</button></div>
                <p className="text-sm text-slate-500 mt-1">Hisab / Lekka - Ee nelalo andarivi bills</p>
                <div className="flex flex-wrap items-center gap-2 mt-4">
                  <select value={month} onChange={e => setMonth(e.target.value)} className="border border-slate-300 rounded-xl px-3 py-2 font-semibold bg-white min-h-[44px]">{MONTHS.map(m => <option key={m.v} value={m.v}>{m.l}</option>)}</select>
                  <input value={billSearch} onChange={e => setBillSearch(e.target.value)} placeholder="Customer peru tho search cheyandi" className="flex-1 min-w-[200px] border border-slate-300 rounded-xl px-3 py-2.5 bg-white min-h-[44px]" style={{ overflowWrap: 'anywhere' }} />
                </div>
                <div className="grid grid-cols-3 gap-2 mt-3">
                  <div className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2.5"><div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total Bills</div><div className="font-extrabold text-lg text-slate-900">{inr(stats.bill)}</div></div>
                  <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-3 py-2.5"><div className="text-xs font-semibold uppercase tracking-wide text-emerald-600">Collected</div><div className="font-extrabold text-lg text-emerald-800">{inr(stats.collected)}</div></div>
                  <div className="bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5"><div className="text-xs font-semibold uppercase tracking-wide text-amber-600">Pending</div><div className="font-extrabold text-lg text-amber-800">{inr(stats.pending)}</div></div>
                </div>
                <div className="flex gap-2 flex-wrap mt-3">{(['All', 'Pending', 'Paid', 'Partial'] as const).map(f => <button key={f} onClick={() => setBillFilter(f)} className={`px-4 py-2 rounded-full text-sm font-semibold border min-h-[44px] ${billFilter === f ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white border-slate-300 text-slate-700'}`}>{f}</button>)}</div>
                <div className="mt-4 space-y-4">
                  {customers.filter(c => { const s = custStats(c); const st = s.paid > 0 && s.bal > 0 ? 'Partial' : (s.bal <= 0 && s.b > 0 ? 'Paid' : 'Pending'); if (billFilter !== 'All' && st !== billFilter) return false; if (billSearch.trim() && !c.name.toLowerCase().includes(billSearch.trim().toLowerCase())) return false; return true; }).map(c => { const s = custStats(c); const st = s.paid > 0 && s.bal > 0 ? 'Partial' : (s.bal <= 0 && s.b > 0 ? 'Paid' : 'Pending'); const paid = st === 'Paid'; const valid = isValidPhone(c.phone); const text = billText(c); const waHref = `https://wa.me/91${cleanPhone(c.phone)}?text=${encodeURIComponent(text)}`; const smsHref = `sms:91${cleanPhone(c.phone)}?body=${encodeURIComponent(text)}`;
                    return (
                      <div key={c.id} className="border border-slate-200 rounded-2xl p-4 bg-white">
                        <div className="flex items-start justify-between gap-2 flex-wrap">
                          <div className="min-w-0">
                            <p className="font-bold text-lg text-slate-900" style={{ overflowWrap: 'anywhere' }}>{c.name}</p>
                            <p className="text-sm text-slate-500">{valid ? '✓' : '✕'} {c.phone || 'No number'} &nbsp;•&nbsp; <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${st === 'Paid' ? 'bg-emerald-100 text-emerald-800' : st === 'Partial' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'}`}>{st === 'Paid' ? 'Paid ✅' : st === 'Partial' ? 'Partial' : 'Pending ❌'}</span></p>
                          </div>
                          <div className="text-right text-sm leading-relaxed text-slate-700">
                            <div>Total Litres: <b>{Math.round(s.t * 100) / 100} L</b> × ₹{c.rate}</div>
                            <div>Bill: <b>{inr(s.b)}</b></div>
                            <div>Paid: {inr(s.paid)}</div>
                            <div className="text-base font-bold text-slate-900">{Math.round(s.b)} − {Math.round(s.paid)} = {inr(s.bal)} Balance</div>
                          </div>
                        </div>
                        <div className="flex gap-2 flex-wrap mt-3">
                          {valid ? (
                            <a href={waHref} target="_blank" rel="noopener" className="inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2 rounded-xl min-h-[44px] text-sm"><MessageCircle size={16} /> WhatsApp</a>
                          ) : (
                            <button disabled title="Valid number ledu" className="inline-flex items-center justify-center gap-1.5 bg-slate-100 text-slate-400 font-semibold px-4 py-2 rounded-xl min-h-[44px] text-sm cursor-not-allowed"><MessageCircle size={16} /> WhatsApp</button>
                          )}
                          {valid ? (
                            <a href={smsHref} className="inline-flex items-center justify-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold px-4 py-2 rounded-xl min-h-[44px] text-sm"><MessageSquare size={16} /> SMS</a>
                          ) : (
                            <button disabled title="Valid number ledu" className="inline-flex items-center justify-center gap-1.5 bg-slate-100 text-slate-400 font-semibold px-4 py-2 rounded-xl min-h-[44px] text-sm cursor-not-allowed"><MessageSquare size={16} /> SMS</button>
                          )}
                          <button onClick={() => copyBill(c)} className="inline-flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold px-4 py-2 rounded-xl min-h-[44px] text-sm border border-slate-200"><Copy size={16} /> Copy Bill</button>
                          <button onClick={() => handleQrBill(c)} className="inline-flex items-center justify-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white font-semibold px-4 py-2 rounded-xl min-h-[44px] text-sm"><QrCode size={16} /> QR Bill / Scan to Pay</button>
                          {st !== 'Paid' && s.bal > 0 && <button onClick={async () => { try { await api("records.create", { collection: 'payments', value: { customerId: c.id, month, amount: Math.round(s.bal), date: new Date().toISOString().slice(0, 10) }, idempotency_key: uid() }); setMsg(`${c.name} ki payment record ayyindi`); await reload(); } catch (e: any) { setErr(e.message); } }} className="inline-flex items-center justify-center gap-1.5 bg-slate-900 hover:bg-slate-800 text-white font-semibold px-4 py-2 rounded-xl min-h-[44px] text-sm"><Check size={16} /> Mark as Paid</button>}
                          {!valid && <span className="text-sm text-red-600 self-center">Valid number ledu — Customers page lo correct cheyandi</span>}
                        </div>
                      </div>); })}
                  {!customers.length && <p className="text-slate-500 py-6">Bill kosam customer add cheyandi</p>}{customers.length > 0 && customers.filter(c => { const s = custStats(c); const st = s.paid > 0 && s.bal > 0 ? 'Partial' : (s.bal <= 0 && s.b > 0 ? 'Paid' : 'Pending'); if (billFilter !== 'All' && st !== billFilter) return false; if (billSearch.trim() && !c.name.toLowerCase().includes(billSearch.trim().toLowerCase())) return false; return true; }).length === 0 && <p className="text-slate-500 py-6 text-center">Ee filter lo evaru leru</p>}
                </div>
              </div>
            </>
          )}

          {section === 'pay' && !loading && (
            <>
              <h2 className="text-xl font-bold text-slate-900">Payment Record</h2>
              <div className="space-y-3 mt-4">
                <select value={pCust} onChange={e => setPCust(e.target.value)} className={inputCls}>{customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                <div className="grid grid-cols-2 gap-3"><input value={pAmt} onChange={e => setPAmt(e.target.value)} placeholder="Amount ₹" type="number" className={inputCls} /><input value={pDate} onChange={e => setPDate(e.target.value)} type="date" className={inputCls} /></div>
                <button onClick={savePayment} className="w-full bg-emerald-600 hover:bg-emerald-700 text-white text-base font-bold rounded-xl py-3 min-h-[52px]">Mark as Paid</button>
              </div>
              <div className="mt-6">
                <h3 className="text-base font-bold text-slate-900 border-b border-slate-200 pb-2">Payment History — {monthLabel}</h3>
                <div className="mt-2 divide-y divide-slate-100">{monthPayments.slice().reverse().map(p => { const c = customers.find(x => x.id === p.customerId); return (
                  <div key={p.id} className="flex items-center gap-2 py-3"><div className="flex-1 min-w-0"><p className="font-semibold text-slate-900" style={{ overflowWrap: 'anywhere' }}>{c?.name || '—'}</p><p className="text-sm text-slate-500">{p.date}</p></div><span className="font-bold text-emerald-700">{inr(p.amount)}</span>
                    <button onClick={async () => { await api("records.delete", { collection: 'payments', id: p.id }); await reload(); }} className="p-2.5 rounded-xl bg-red-50 text-red-600 min-h-[44px] min-w-[44px] flex items-center justify-center" aria-label="Delete payment"><Trash2 size={15} /></button></div>); })}
                  {!monthPayments.length && <p className="text-slate-500 py-3">No payments this month</p>}</div>
              </div>
{/* My Payment / QR Settings - ONLY in Payment section */}
<div id="upi-settings" className="bg-white rounded-2xl shadow-sm border border-slate-200 p-4 sm:p-5 mt-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2"><QrCode size={20} className="text-emerald-600" /> My Payment / QR Settings</h2>
            {savedUpiId && isValidUpi(savedUpiId) && <span className="text-xs font-bold bg-emerald-50 border border-emerald-200 text-emerald-700 px-3 py-1 rounded-full">✅ UPI Set ayyindi</span>}
          </div>
          <div className="grid sm:grid-cols-2 gap-3 mt-4">
            <div>
              <label className="text-sm font-semibold text-slate-700">Mee UPI ID</label>
              <div className="relative mt-1">
                <input value={upiId} onChange={e => setUpiId(e.target.value)} placeholder="Ex: 98490XXXXX@okhdfcbank / @paytm / @ybl" className={`${inputCls} pr-12 ${upiId ? (uValid ? '!border-emerald-500 bg-emerald-50/50' : '!border-red-400 bg-red-50/50') : ''}`} style={{ overflowWrap: 'anywhere' }} />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-lg">
                  {upiId ? (uValid ? <span className="text-emerald-600 font-bold">✅</span> : <span className="text-red-600 font-bold">❌</span>) : <span className="text-slate-300">—</span>}
                </span>
              </div>
              <p className={`text-sm mt-1 ${uValid ? 'text-emerald-600' : uStatus.state === 'invalid' ? 'text-red-600' : 'text-slate-500'}`}>{uStatus.msg}</p>
            </div>
            <div>
              <label className="text-sm font-semibold text-slate-700">Mee Peru / Shop Peru</label>
              <input value={shopName} onChange={e => setShopName(e.target.value)} placeholder="Ex: Milk Diary" className={`${inputCls} mt-1`} style={{ overflowWrap: 'anywhere' }} />
              <p className="text-sm text-slate-500 mt-1">QR meeda ee peru kanipistundi</p>
            </div>
          </div>
          <button onClick={saveUpiSettings} disabled={!uValid} className={`w-full mt-3 text-base font-bold rounded-xl py-3 min-h-[52px] ${uValid ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-slate-100 text-slate-400 cursor-not-allowed'}`}>Save UPI ID</button>
          <p className="text-sm text-slate-500 mt-2 text-center">Ee UPI ID ni customer QR scan cheste, dabbu direct mee account ki vasthundi</p>

          {/* My QR - permanent shop QR */}
          {savedUpiId && isValidUpi(savedUpiId) && (
            <div className="mt-5 border border-emerald-200 rounded-2xl p-4 bg-emerald-50/50">
              <h3 className="font-bold text-slate-900 flex items-center gap-2"><ScanLine size={18} className="text-emerald-600" /> My QR — Shop lo Chupinchandi</h3>
              <p className="text-sm text-slate-600 mt-1">Shop lo ee QR ni chupinchandi, customer scan chesi pay chestharu</p>
              <div className="flex flex-col sm:flex-row items-center gap-4 mt-3">
                <div className="bg-white p-3 rounded-2xl border border-slate-200">
                  <QrCanvas text={myUpiLink} size={200} />
                </div>
                <div className="flex-1 min-w-0 text-center sm:text-left">
                  <p className="font-bold text-lg text-slate-900" style={{ overflowWrap: 'anywhere' }}>{savedShopName || 'Milk Diary'}</p>
                  <p className="text-sm text-slate-600 mt-1" style={{ overflowWrap: 'anywhere' }}>{savedUpiId}</p>
                  <p className="text-sm text-slate-500 mt-2">GPay / PhonePe / Paytm — ye app tho aina scan cheyochu. Amount customer type chestharu.</p>
                  <div className="flex gap-2 flex-wrap mt-3 justify-center sm:justify-start">
                    <a href={myUpiLink} className="inline-flex items-center gap-1.5 bg-emerald-600 text-white font-semibold px-4 py-2 rounded-xl min-h-[44px] text-sm"><ExternalLink size={16} /> Pay with UPI App</a>
                    <button onClick={() => copyText(myUpiLink, 'UPI Link copied!')} className="inline-flex items-center gap-1.5 bg-white border border-slate-300 font-semibold px-4 py-2 rounded-xl min-h-[44px] text-sm"><Copy size={16} /> Copy UPI Link</button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>

        
                          </>
          )}
        </div>
        <p className="text-center text-slate-400 text-sm mt-3">Milk Diary • Roju Roju Lekka</p>
      </div>

      {showIO && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 pt-[max(1rem,var(--safe-area-inset-top))]">
          <div className="min-h-full flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl w-full max-w-lg p-5 shadow-2xl">
              <div className="flex justify-between items-center"><h2 className="text-lg font-bold text-slate-900 flex items-center gap-2"><Download size={18} /> Export / Import</h2><button onClick={() => setShowIO(false)} className="p-2 min-h-[44px] min-w-[44px]" aria-label="Close"><X /></button></div>
              <p className="text-sm text-slate-500 mt-1">Export copy chesi safe ga pettukondi. Import kosam JSON paste cheyandi.</p>
              <textarea value={ioText} onChange={e => setIOText(e.target.value)} rows={10} className="w-full border border-slate-300 rounded-xl p-3 mt-3 text-xs font-mono bg-slate-50" />
              <div className="flex gap-2 mt-3"><button onClick={doExport} className="flex-1 border border-slate-300 rounded-xl py-2 font-semibold min-h-[48px]">Export</button><button onClick={doImport} className="flex-1 bg-emerald-600 text-white rounded-xl py-2 font-semibold min-h-[48px]">Import</button></div>
            </div>
          </div>
        </div>
      )}

      {/* QR Bill Modal */}
      {qrCustomer && qrStats && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 pt-[max(1rem,var(--safe-area-inset-top))]">
          <div className="min-h-full flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl w-full max-w-md p-5 shadow-2xl">
              <div className="flex justify-between items-start">
                <div>
                  <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2"><QrCode size={22} className="text-violet-600" /> Scan to Pay</h2>
                  <p className="text-sm text-slate-500 mt-0.5">{monthLabel}</p>
                </div>
                <button onClick={() => setQrCustomerId(null)} className="p-2 min-h-[44px] min-w-[44px] rounded-xl bg-slate-100 flex items-center justify-center" aria-label="Close"><X size={20} /></button>
              </div>

              <div className="mt-4 bg-slate-50 border border-slate-200 rounded-2xl p-4">
                <p className="font-bold text-lg text-slate-900" style={{ overflowWrap: 'anywhere' }}>{qrCustomer.name}</p>
                <div className="grid grid-cols-3 gap-2 mt-3 text-center">
                  <div className="bg-white rounded-xl p-2 border border-slate-200">
                    <p className="text-xs text-slate-500 font-semibold">Total Bill</p>
                    <p className="font-bold text-slate-900">{inr(qrStats.b)}</p>
                  </div>
                  <div className="bg-white rounded-xl p-2 border border-slate-200">
                    <p className="text-xs text-slate-500 font-semibold">Paid</p>
                    <p className="font-bold text-emerald-700">{inr(qrStats.paid)}</p>
                  </div>
                  <div className="bg-white rounded-xl p-2 border border-slate-200">
                    <p className="text-xs text-slate-500 font-semibold">Litres</p>
                    <p className="font-bold text-slate-900">{Math.round(qrStats.t * 100) / 100} L</p>
                  </div>
                </div>
                <div className="mt-3 text-center">
                  <p className="text-sm text-slate-500">Balance to Pay</p>
                  <p className="text-4xl font-extrabold text-slate-900 leading-none mt-1">{inr(qrStats.bal)}</p>
                </div>
              </div>

              {qrStats.bal <= 0 ? (
                <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-2xl p-4 text-center">
                  <p className="font-bold text-emerald-800 text-lg">Already Paid ✅ - QR avasaram ledu</p>
                  <p className="text-sm text-emerald-700 mt-1">Ee customer full ga pay chesaru</p>
                </div>
              ) : (
                <>
                  <div className="mt-4 flex flex-col items-center">
                    <div className="bg-white p-3 rounded-2xl border-2 border-slate-200">
                      <QrCanvas text={qrUpiLink} size={240} />
                    </div>
                    <p className="text-sm text-slate-600 text-center mt-3 font-medium">Phone lo ye UPI app naina (GPay / PhonePe / Paytm) open chesi, Scan chesi Pay cheyandi</p>
                    <p className="text-xs text-slate-400 mt-1 text-center" style={{ overflowWrap: 'anywhere' }}>{savedShopName} • {savedUpiId}</p>
                  </div>

                  <div className="grid grid-cols-2 gap-2 mt-4">
                    <a href={qrUpiLink} className="inline-flex items-center justify-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white font-bold px-4 py-3 rounded-xl min-h-[52px] text-sm"><ExternalLink size={16} /> Pay with UPI App</a>
                    <button onClick={() => copyText(qrUpiLink, 'UPI Link copied!')} className="inline-flex items-center justify-center gap-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold px-4 py-3 rounded-xl min-h-[52px] text-sm border border-slate-200"><Copy size={16} /> Copy UPI Link</button>
                  </div>

                  <a
                    href={`https://wa.me/91${cleanPhone(qrCustomer.phone)}?text=${encodeURIComponent(`Namaste ${qrCustomer.name}, Milk Bill - ${monthLabel}\nTotal Bill: ${inr(qrStats.b)}\nPaid: ${inr(qrStats.paid)}\nBalance: ${inr(qrStats.bal)}\n\nUPI ID: ${savedUpiId}\nQR scan chesi pay cheyandi - GPay/PhonePe/Paytm\nDhanyavadalu!`)}`}
                    target="_blank" rel="noopener"
                    className="w-full mt-2 inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-4 py-3 rounded-xl min-h-[52px] text-sm"
                  >
                    <MessageCircle size={16} /> Share Bill with QR on WhatsApp
                  </a>

                  <button
                    onClick={() => {
                      setPCust(qrCustomer.id);
                      setPAmt(String(Math.round(qrStats.bal)));
                      setQrCustomerId(null);
                      setSection('pay');
                      setMsg(`${qrCustomer.name} ki ₹${Math.round(qrStats.bal)} pre-fill ayyindi — Mark as Paid click cheyandi`);
                    }}
                    className="w-full mt-2 bg-slate-900 hover:bg-slate-800 text-white font-bold px-4 py-3 rounded-xl min-h-[52px] text-sm"
                  >
                    Mark as Paid — Customer Pay Chesaka
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
