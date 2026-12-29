const KEY = "mula_tracker_v1";
const FLOOR_CENTS = 1000;

const $ = (id) => document.getElementById(id);

function localDay(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function parseDay(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function listDays(startStr, endStr) {
  const out = [];
  const cur = parseDay(startStr);
  const end = parseDay(endStr);
  while (cur <= end) {
    out.push(localDay(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

function toCents(raw) {
  const clean = String(raw || "").trim().replace(/[^0-9.]/g, "");
  if (!clean) return NaN;
  const n = Number(clean);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
}

function fmt(cents) {
  const sign = cents < 0 ? "-" : "";
  return `${sign}$${(Math.abs(cents) / 100).toFixed(2)}`;
}

function defaultState() {
  const now = new Date();
  const start = localDay(now);
  const end = localDay(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  return {
    onboarded: false,
    cycle: { startDate: start, endDate: end, allowanceCents: 0, fixedReserveCents: 0 },
    expenses: [],
    vaultMoves: [],
    checkedInDays: []
  };
}

function loadState() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || defaultState();
  } catch {
    return defaultState();
  }
}

function saveState(next) {
  localStorage.setItem(KEY, JSON.stringify(next));
}
