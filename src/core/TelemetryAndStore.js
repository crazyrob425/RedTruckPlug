import * as Sentry from '@sentry/browser';
import * as v from 'valibot';
import { createStore } from 'zustand/vanilla';

// ---------------------------------------------------------------------------
// 1. VALIBOT SCHEMAS (Leaderboard, Campaign Save, Trystero P2P Convoy Packets)
// ---------------------------------------------------------------------------
export const LeaderboardSubmissionSchema = v.object({
  driverName: v.pipe(
    v.string(),
    v.transform((s) => s.replace(/[^a-zA-Z0-9 _.-]/g, '').trim().slice(0, 16) || 'AGENT-X')
  ),
  score: v.pipe(
    v.number(),
    v.transform((n) => Math.max(0, Math.min(99999999, Math.round(Number.isFinite(n) ? n : 0))))
  ),
  level: v.pipe(
    v.number(),
    v.transform((n) => Math.max(1, Math.min(999, Math.round(Number.isFinite(n) ? n : 1))))
  ),
  dayName: v.pipe(
    v.string(),
    v.transform((s) => s.trim().slice(0, 14) || 'MONDAY')
  ),
  truckColor: v.pipe(
    v.string(),
    v.transform((s) => (/^#[0-9a-fA-F]{6}$/.test(s) ? s : '#d0121e'))
  ),
  servedTotal: v.pipe(
    v.number(),
    v.transform((n) => Math.max(0, Math.min(999999, Math.round(Number.isFinite(n) ? n : 0))))
  ),
});

export const ConvoyPacketSchema = v.object({
  name: v.pipe(v.string(), v.transform((s) => s.replace(/[^a-zA-Z0-9 _.-]/g, '').slice(0, 16) || 'AGENT')),
  color: v.pipe(v.string(), v.transform((s) => (/^#[0-9a-fA-F]{6}$/.test(s) ? s : '#00d2ff'))),
  x: v.pipe(v.number(), v.minValue(-50), v.maxValue(50)),
  y: v.pipe(v.number(), v.minValue(-5), v.maxValue(20)),
  z: v.pipe(v.number(), v.minValue(-50), v.maxValue(50)),
  qx: v.number(),
  qy: v.number(),
  qz: v.number(),
  qw: v.number(),
  speed: v.pipe(v.number(), v.minValue(-5), v.maxValue(5)),
  nos: v.optional(v.boolean(), false),
  score: v.optional(v.number(), 0),
  health: v.optional(v.number(), 20),
  maxHealth: v.optional(v.number(), 25),
  bags: v.optional(v.number(), 24),
  brokenDown: v.optional(v.boolean(), false),
  coopTeam: v.optional(v.string(), ''),
});

export const CampaignSaveSchema = v.object({
  highScore: v.optional(v.pipe(v.number(), v.minValue(0)), 0),
  driverName: v.optional(v.string(), 'AGENT-X'),
  gpsEnabled: v.optional(v.boolean(), true),
  touchMode: v.optional(v.picklist(['buttons', 'joystick']), 'buttons'),
});

export function validateLeaderboardPayload(raw) {
  const res = v.safeParse(LeaderboardSubmissionSchema, raw);
  if (res.success) return res.output;
  return v.parse(LeaderboardSubmissionSchema, {
    driverName: String(raw?.driverName ?? 'AGENT-X'),
    score: Number(raw?.score ?? 0),
    level: Number(raw?.level ?? 1),
    dayName: String(raw?.dayName ?? 'MONDAY'),
    truckColor: String(raw?.truckColor ?? '#d0121e'),
    servedTotal: Number(raw?.servedTotal ?? 0),
  });
}

export function validateConvoyPacket(raw) {
  const res = v.safeParse(ConvoyPacketSchema, raw);
  return res.success ? res.output : null;
}

// ---------------------------------------------------------------------------
// 2. ZUSTAND VANILLA CENTRAL GAME STATE STORE
// ---------------------------------------------------------------------------
export const gameStore = createStore((set) => ({
  score: 0,
  bankPoints: 0,
  level: 1,
  dayName: 'MONDAY',
  health: 20,
  maxHealth: 25,
  poppedTires: 0,
  gpsEnabled: true,
  touchMode: 'buttons',
  convoyRoom: '',
  convoyPeersCount: 0,
  aiNpcCount: 0,
  voiceChatEnabled: false,
  voiceListening: false,
  voiceSpeakerEnabled: true,
  lastVoiceTranscript: '',
  lastAiSpeaker: '',
  lastAiReply: '',
  aiScoreboard: [],
  coopActive: false,
  coopTeamName: '',
  coopTeamColor: '',
  coopPartnerName: '',
  coopGroupScore: 0,
  coopPendingInvitesCount: 0,
  gamePaused: false,
  graphicsQuality: 'ultra',
  setSnapshot: (patch) => set((prev) => ({ ...prev, ...patch })),
}));

// ---------------------------------------------------------------------------
// 3. SENTRY TELEMETRY + WEBGL CONTEXT & CRASH RESILIENCE GUARD
// ---------------------------------------------------------------------------
const recentBreadcrumbs = [];
let sentryInitialized = false;

export function initTelemetryAndCrashGuard({ rendererDom, onContextLostToast } = {}) {
  if (!sentryInitialized) {
    sentryInitialized = true;
    const dsn = (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.VITE_SENTRY_DSN) || '';
    try {
      if (dsn) {
        Sentry.init({
          dsn,
          release: 'red-truck-dealer@1.0.0',
          tracesSampleRate: 0.15,
          beforeSend(event) {
            event.extra = {
              ...(event.extra || {}),
              gameState: gameStore.getState(),
              recentBreadcrumbs: recentBreadcrumbs.slice(-15),
            };
            return event;
          },
        });
      }
    } catch {
      // Never block game launch if Sentry init is offline
    }

    window.addEventListener('error', (ev) => {
      recordGameBreadcrumb('error', ev.message || 'Unhandled window error');
      if (dsn && ev.error) Sentry.captureException(ev.error);
    });

    window.addEventListener('unhandledrejection', (ev) => {
      recordGameBreadcrumb('rejection', String(ev.reason || 'Unhandled rejection'));
      if (dsn && ev.reason) Sentry.captureException(ev.reason);
    });
  }

  if (rendererDom) {
    rendererDom.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      recordGameBreadcrumb('webgl', 'webglcontextlost');
      if (onContextLostToast) onContextLostToast('GPU CONTEXT INTERRUPTED — RECOVERING...', 'amber');
    });
    rendererDom.addEventListener('webglcontextrestored', () => {
      recordGameBreadcrumb('webgl', 'webglcontextrestored');
      if (onContextLostToast) onContextLostToast('GPU CONTEXT RESTORED', 'green');
    });
  }
}

export function recordGameBreadcrumb(category, message, data = undefined) {
  const entry = { ts: Date.now(), category, message, data };
  recentBreadcrumbs.push(entry);
  if (recentBreadcrumbs.length > 40) recentBreadcrumbs.shift();
  try {
    Sentry.addBreadcrumb({ category, message, data, level: 'info' });
  } catch {
    // Safe fallback if Sentry isn't configured with a DSN
  }
}
