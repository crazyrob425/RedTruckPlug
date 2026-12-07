import { gameStore } from '../core/TelemetryAndStore.js';

export const COOP_TEAM_PALETTE = [
  { name: 'Red Team', hex: '#d0121e', num: 0xd0121e },
  { name: 'Blue Team', hex: '#1458d4', num: 0x1458d4 },
  { name: 'Black Team', hex: '#1b1f29', num: 0x1b1f29 },
  { name: 'Green Team', hex: '#28a848', num: 0x28a848 },
  { name: 'Amber Team', hex: '#e28816', num: 0xe28816 },
  { name: 'Violet Team', hex: '#a855f7', num: 0xa855f7 },
  { name: 'Cyan Team', hex: '#00c8ff', num: 0x00c8ff },
  { name: 'White Team', hex: '#e6edf7', num: 0xe6edf7 },
];

/**
 * Manages Co-Op Teams, Invite Queue / Pager Alerts, Combined Group Score,
 * Friendly-Fire Immunity, Random Unused Team Colors, and 50/50 Level Split.
 */
export class CoopTeamManager {
  constructor() {
    this.active = false;
    this.teamName = '';
    this.teamColorHex = '';
    this.teamColorNum = 0xd0121e;
    this.partnerId = null;
    this.partnerName = '';
    this.partnerIsAi = false;

    this.groupScore = 0;
    this.localScoreAtJoin = 0;
    this.partnerScoreAtJoin = 0;

    // Only one outgoing invite at a time
    this.outgoingInvite = null; // { targetId, targetName, isAi, sentAt }
    // Open incoming invites waiting for player acceptance
    this.incomingInvites = []; // [{ id, fromId, fromName, isAi, colorHex, partnerScore, receivedAt }]
    this.gamePaused = false;

    this.syncStore();
  }

  normalizeHex(hex) {
    return String(hex || '').trim().toLowerCase();
  }

  pickUnusedTeamColor(usedColorHexes = []) {
    const usedSet = new Set(usedColorHexes.map((h) => this.normalizeHex(h)).filter(Boolean));
    const available = COOP_TEAM_PALETTE.filter((c) => !usedSet.has(this.normalizeHex(c.hex)));
    const pool = available.length > 0 ? available : COOP_TEAM_PALETTE;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  setGamePaused(paused) {
    this.gamePaused = Boolean(paused);
    this.syncStore();
  }

  isTeammate(entityId) {
    if (!this.active || !entityId) return false;
    return this.partnerId === entityId;
  }

  setOutgoingInvite(target) {
    if (!target) return null;
    this.outgoingInvite = {
      targetId: target.id,
      targetName: target.name,
      isAi: Boolean(target.isAi),
      sentAt: Date.now(),
    };
    this.syncStore();
    return this.outgoingInvite;
  }

  clearOutgoingInvite() {
    this.outgoingInvite = null;
    this.syncStore();
  }

  addIncomingInvite({ fromId, fromName, isAi = false, colorHex = '#00e5ff', partnerScore = 0 }) {
    if (!fromId) return null;
    const existing = this.incomingInvites.find((inv) => inv.fromId === fromId);
    if (existing) {
      existing.fromName = fromName;
      existing.partnerScore = partnerScore;
      existing.receivedAt = Date.now();
      this.syncStore();
      return existing;
    }
    const inv = {
      id: `${fromId}-${Date.now()}`,
      fromId,
      fromName: fromName || 'AGENT',
      isAi: Boolean(isAi),
      colorHex,
      partnerScore: Number(partnerScore) || 0,
      receivedAt: Date.now(),
    };
    this.incomingInvites.push(inv);
    this.syncStore();
    return inv;
  }

  declineInvite(inviteId) {
    const idx = this.incomingInvites.findIndex((i) => i.id === inviteId);
    if (idx === -1) return null;
    const [removed] = this.incomingInvites.splice(idx, 1);
    this.syncStore();
    return removed;
  }

  /**
   * Establishes a Co-Op Team with combined score and a random unused matching team color.
   */
  formTeam({
    partnerId,
    partnerName,
    partnerIsAi = false,
    localScore = 0,
    partnerScore = 0,
    usedColorHexes = [],
    forcedColorObj = null,
  }) {
    const chosenColor = forcedColorObj || this.pickUnusedTeamColor(usedColorHexes);
    this.active = true;
    this.partnerId = partnerId;
    this.partnerName = partnerName || 'ALLY';
    this.partnerIsAi = Boolean(partnerIsAi);
    this.teamName = chosenColor.name;
    this.teamColorHex = chosenColor.hex;
    this.teamColorNum = chosenColor.num;

    this.localScoreAtJoin = Math.max(0, Number(localScore) || 0);
    this.partnerScoreAtJoin = Math.max(0, Number(partnerScore) || 0);
    this.groupScore = this.localScoreAtJoin + this.partnerScoreAtJoin;

    this.outgoingInvite = null;
    this.incomingInvites = this.incomingInvites.filter((i) => i.fromId !== partnerId);
    this.syncStore();

    return {
      teamName: this.teamName,
      teamColorHex: this.teamColorHex,
      teamColorNum: this.teamColorNum,
      groupScore: this.groupScore,
      partnerId: this.partnerId,
      partnerName: this.partnerName,
    };
  }

  addGroupPoints(delta) {
    if (!this.active) return this.groupScore;
    this.groupScore = Math.max(0, this.groupScore + (Number(delta) || 0));
    this.syncStore();
    return this.groupScore;
  }

  setGroupScore(score) {
    if (!this.active) return;
    this.groupScore = Math.max(0, Math.round(Number(score) || 0));
    this.syncStore();
  }

  /**
   * Splits combined Group Score 50/50 at the end of a level and clears round-level pairing if desired.
   */
  computeLevelSplit5050() {
    if (!this.active) return null;
    const total = Math.max(0, Math.round(this.groupScore));
    const each = Math.floor(total / 2);
    return {
      teamName: this.teamName,
      teamColorHex: this.teamColorHex,
      partnerId: this.partnerId,
      partnerName: this.partnerName,
      partnerIsAi: this.partnerIsAi,
      combinedScore: total,
      splitScore: each,
    };
  }

  disbandTeam() {
    this.active = false;
    this.teamName = '';
    this.teamColorHex = '';
    this.teamColorNum = 0xd0121e;
    this.partnerId = null;
    this.partnerName = '';
    this.partnerIsAi = false;
    this.groupScore = 0;
    this.outgoingInvite = null;
    this.syncStore();
  }

  resetCampaign() {
    this.incomingInvites = [];
    this.gamePaused = false;
    this.disbandTeam();
  }

  syncStore() {
    gameStore.getState().setSnapshot({
      coopActive: this.active,
      coopTeamName: this.teamName,
      coopTeamColor: this.teamColorHex,
      coopPartnerName: this.partnerName,
      coopGroupScore: this.groupScore,
      coopPendingInvitesCount: this.incomingInvites.length,
      gamePaused: this.gamePaused,
    });
  }
}
