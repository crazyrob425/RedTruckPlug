const LOCAL_BOARD_KEY = 'red_truck_dealer_top20_v1';
const DRIVER_NAME_KEY = 'red_truck_dealer_callsign_v1';

export function getSavedDriverName() {
  try {
    return localStorage.getItem(DRIVER_NAME_KEY) || 'AGENT-X';
  } catch {
    return 'AGENT-X';
  }
}

export function setSavedDriverName(name) {
  const clean = String(name || 'AGENT-X')
    .replace(/[^a-zA-Z0-9 _.-]/g, '')
    .trim()
    .slice(0, 16) || 'AGENT-X';
  try {
    localStorage.setItem(DRIVER_NAME_KEY, clean);
  } catch {}
  return clean;
}

function readLocalBoard() {
  try {
    const raw = localStorage.getItem(LOCAL_BOARD_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalBoard(entries) {
  try {
    localStorage.setItem(LOCAL_BOARD_KEY, JSON.stringify(entries.slice(0, 20)));
  } catch {}
}

export async function fetchTop20Leaderboard() {
  try {
    const res = await fetch('/api/leaderboard', { cache: 'no-store' });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.entries)) {
        writeLocalBoard(data.entries);
        return { entries: data.entries.slice(0, 20), source: 'online' };
      }
    }
  } catch {
    // Fallback to local mirror if offline
  }
  return { entries: readLocalBoard().slice(0, 20), source: 'local' };
}

export async function submitLeaderboardScore({
  driverName,
  score,
  level,
  dayName,
  truckColor,
  servedTotal,
}) {
  const cleanName = setSavedDriverName(driverName);
  const payload = {
    driverName: cleanName,
    score: Math.max(0, Math.round(Number(score) || 0)),
    level: Math.max(1, Math.round(Number(level) || 1)),
    dayName: String(dayName || 'MONDAY'),
    truckColor: String(truckColor || '#d0121e'),
    servedTotal: Math.max(0, Math.round(Number(servedTotal) || 0)),
  };

  try {
    const res = await fetch('/api/leaderboard', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.entries)) {
        writeLocalBoard(data.entries);
        return {
          ok: true,
          rank: data.rank || null,
          entries: data.entries.slice(0, 20),
          source: 'online',
        };
      }
    }
  } catch {
    // Offline fallback below
  }

  const board = readLocalBoard();
  const entry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ...payload,
    updatedAt: Date.now(),
  };
  board.push(entry);
  board.sort((a, b) => (b.score - a.score) || (b.level - a.level));
  const top20 = board.slice(0, 20);
  writeLocalBoard(top20);
  const rank = top20.findIndex((item) => item.id === entry.id) + 1;
  return {
    ok: true,
    rank: rank > 0 ? rank : null,
    entries: top20,
    source: 'local',
  };
}
