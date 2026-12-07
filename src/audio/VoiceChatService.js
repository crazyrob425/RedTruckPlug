import { gameStore } from '../core/TelemetryAndStore.js';

/**
 * Web Speech API Voice Chat + Realistic Human TTS + Context-Aware Paranoid Agent AI Responder.
 * - Listens to player speech via SpeechRecognition / webkitSpeechRecognition (continuous + interim).
 * - Understands what the player is saying, wanting, and currently doing (HP, cops, speed, score, customers, garages).
 * - Commands AI NPC trucks in real-time (follow, deliver, hunt_cops, garage, boost, hold) and responds via
 *   ranked natural/neural human voices from window.speechSynthesis with distinct pitch/rate per AI operative.
 * - Includes WebAudio tactical radio squelch clicks and fallback manual text utterance submission.
 */
export function createVoiceChatService({
  aiManager,
  paperboy,
  physics,
  convoy,
  onToast,
} = {}) {
  const SpeechRecognitionCtor =
    typeof window !== 'undefined'
      ? window.SpeechRecognition || window.webkitSpeechRecognition || null
      : null;
  const synth =
    typeof window !== 'undefined' && 'speechSynthesis' in window
      ? window.speechSynthesis
      : null;

  let recognition = null;
  let micStream = null;
  let voiceEnabled = false;
  let listening = false;
  let speakerEnabled = true;
  let cachedVoices = [];
  let squelchCtx = null;
  let lastReplyAt = 0;

  function loadVoices() {
    if (!synth) return [];
    const list = synth.getVoices() || [];
    if (list.length > 0) cachedVoices = list;
    return cachedVoices;
  }

  if (synth) {
    loadVoices();
    if (typeof synth.addEventListener === 'function') {
      synth.addEventListener('voiceschanged', loadVoices);
    } else {
      synth.onvoiceschanged = loadVoices;
    }
  }

  /**
   * Ranks available system/cloud voices to prefer realistic neural/natural human voices
   * (e.g. Microsoft Natural, Google US/UK, Apple Enhanced/Siri/Daniel/Samantha) over robotic defaults.
   */
  function pickHumanVoiceForAgent(agent) {
    const voices = cachedVoices.length ? cachedVoices : loadVoices();
    if (!voices.length) return null;

    const genderHint = agent?.voicePrefs?.genderHint || 'male';
    const femaleHints = ['samantha', 'victoria', 'karen', 'ava', 'allison', 'aria', 'jenny', 'sara', 'sonia', 'libby', 'female', 'google us english', 'google uk english female'];
    const maleHints = ['daniel', 'alex', 'ryan', 'guy', 'christopher', 'eric', 'thomas', 'oliver', 'liam', 'male', 'google uk english male'];

    const scored = voices.map((v) => {
      const n = (v.name || '').toLowerCase();
      const lang = (v.lang || '').toLowerCase();
      let score = 0;

      if (lang.startsWith('en-us') || lang.startsWith('en-gb') || lang.startsWith('en')) score += 20;
      else score -= 30;

      if (n.includes('natural') || n.includes('neural') || n.includes('online')) score += 65;
      if (n.includes('enhanced') || n.includes('premium') || n.includes('wavenet')) score += 50;
      if (n.includes('google')) score += 38;
      if (n.includes('apple') || n.includes('samantha') || n.includes('daniel') || n.includes('alex') || n.includes('ava')) score += 34;
      if (n.includes('espeak') || n.includes('festival') || n.includes('robot')) score -= 60;

      const targets = genderHint === 'female' ? femaleHints : maleHints;
      if (targets.some((h) => n.includes(h))) score += 22;

      // Spread voices across agents when multiple human voices exist
      return { voice: v, score };
    });

    scored.sort((a, b) => b.score - a.score);
    const idxOffset = Math.max(0, Number(agent?.index || 0));
    const topPool = scored.filter((s) => s.score >= (scored[0]?.score ?? 0) - 25);
    const pick = topPool[idxOffset % Math.max(1, topPool.length)] || scored[0];
    return pick?.voice || null;
  }

  function playRadioClick(high = true) {
    if (!speakerEnabled) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!squelchCtx) squelchCtx = new AC();
      if (squelchCtx.state === 'suspended') squelchCtx.resume();
      const now = squelchCtx.currentTime;
      const osc = squelchCtx.createOscillator();
      const gain = squelchCtx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(high ? 1680 : 940, now);
      osc.frequency.exponentialRampToValueAtTime(high ? 1120 : 520, now + 0.045);
      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      osc.connect(gain);
      gain.connect(squelchCtx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch {
      // Non-fatal audio squelch failure
    }
  }

  function syncStorePatch(patch) {
    gameStore.getState().setSnapshot({
      voiceChatEnabled: voiceEnabled,
      voiceListening: listening,
      voiceSpeakerEnabled: speakerEnabled,
      ...patch,
    });
  }

  function speakAsAgent(agent, text, { interrupt = false } = {}) {
    if (!text) return;
    const speakerLabel = agent?.callsign || 'DISPATCH-0';
    syncStorePatch({
      lastAiSpeaker: speakerLabel,
      lastAiReply: text,
    });

    if (!speakerEnabled || !synth) return;

    try {
      if (interrupt) synth.cancel();
      playRadioClick(true);
      const utter = new SpeechSynthesisUtterance(text);
      const chosenVoice = pickHumanVoiceForAgent(agent);
      if (chosenVoice) utter.voice = chosenVoice;
      utter.pitch = agent?.voicePrefs?.pitch ?? 0.98;
      utter.rate = agent?.voicePrefs?.rate ?? 1.03;
      utter.volume = 0.96;
      utter.onend = () => playRadioClick(false);
      synth.speak(utter);
    } catch {
      // Fallback gracefully if browser blocks speechSynthesis without gesture
    }
  }

  function pickRespondingAgent(transcriptLower) {
    const active = aiManager?.getActiveAgents?.() || [];
    if (!active.length) {
      return {
        id: 'dispatch',
        index: 0,
        callsign: 'BLACKHAT-HQ',
        colorHex: '#00e5ff',
        voicePrefs: { pitch: 0.92, rate: 1.04, genderHint: 'male' },
      };
    }
    const named = active.find((a) => {
      const cs = a.callsign.toLowerCase();
      const base = cs.split('-')[0];
      return transcriptLower.includes(cs) || transcriptLower.includes(base);
    });
    if (named) return named;
    return active[Math.floor(Math.random() * active.length)];
  }

  function buildContextSnapshot() {
    const st = physics?.state || {};
    const gs = paperboy?.gameState || {};
    const chasingCops = (paperboy?.trafficCars || []).filter((c) => c.isPolice && c.pursuitTimer > 0).length;
    const activeAgents = aiManager?.getActiveAgents?.() || [];
    const topAi = [...activeAgents].sort((a, b) => b.score - a.score)[0] || null;
    const scaleKmh = Math.round(Math.abs(st.speed || 0) * 340);
    return {
      hp: st.health ?? 20,
      maxHp: st.maxHealth ?? 25,
      scaleKmh,
      nosActive: (st.nosBoostTimer || 0) > 0,
      score: gs.score ?? 0,
      served: gs.servedCount ?? 0,
      total: gs.totalCustomers ?? 8,
      bags: gs.bags ?? 0,
      level: gs.level ?? 1,
      dayName: gs.dayName ?? 'MONDAY',
      chasingCops,
      topAi,
      agentCount: activeAgents.length,
    };
  }

  /**
   * Parses player speech + live game telemetry to execute authentic AI team actions and generate
   * dark-humored paranoid blackhat agent voice replies tailored to what the player wants/does.
   */
  function processUtterance(rawText, { fromPeerName = null } = {}) {
    const clean = String(rawText || '').trim();
    if (!clean) return null;

    syncStorePatch({
      lastVoiceTranscript: fromPeerName ? `${fromPeerName}: ${clean}` : clean,
    });

    if (!fromPeerName && convoy?.isActive?.()) {
      convoy.sendVoiceTranscript?.(clean);
    }

    const lower = clean.toLowerCase();
    const ctx = buildContextSnapshot();
    const speaker = pickRespondingAgent(lower);
    const activeAgents = aiManager?.getActiveAgents?.() || [];
    const targetCallsign = activeAgents.some((a) => lower.includes(a.callsign.toLowerCase().split('-')[0]))
      ? speaker.callsign
      : null;

    let reply = '';

    if (/\b(follow|escort|cover|with me|backup|watch my back|behind me|convoy)\b/.test(lower)) {
      const affected = aiManager?.setTacticalOrder?.('follow', targetCallsign) || [];
      reply = affected.length
        ? `Copy that, rolling into diamond escort on your six. Keep your paranoia warm—if a black van blinks twice, I am blaming your browser history.`
        : `Solo frequency check, boss. Spawn some AI wheels on the title screen if you want live trigger pullers behind you.`;
    } else if (/\b(cop|cops|police|5-o|five oh|siren|heat|ram|distract|bait|pigs|arrest)\b/.test(lower)) {
      const affected = aiManager?.setTacticalOrder?.('hunt_cops', targetCallsign) || [];
      if (ctx.chasingCops > 0) {
        reply = `Siren lock confirmed—${ctx.chasingCops} cruisers sniffing your bumper. Diverting ${affected.length || 1} trucks to bait 5-O. Smile for the dashcam mugshot!`;
      } else {
        reply = `Switching to cop-hunter protocol. No active pursuit right now, unless you count the CIA satellite currently reading our pudding recipe.`;
      }
    } else if (/\b(garage|race|racing|mini|green|kart|mario|grand prix)\b/.test(lower)) {
      aiManager?.setTacticalOrder?.('garage', targetCallsign);
      reply = `Vectoring to the neon green garage portal. Nothing beats washing away felony stress with illegal street karting under false license plates.`;
    } else if (/\b(boost|nos|faster|floor it|gas|hurry|speed|send it|full throttle)\b/.test(lower)) {
      aiManager?.setTacticalOrder?.('boost', targetCallsign);
      reply = `Injecting illegal telemetry boost! You are doing ${ctx.scaleKmh} K M H—either we beat the sunrise or our airbags deploy into orbit.`;
    } else if (/\b(stop|hold|wait|freeze|park|chill|brake)\b/.test(lower)) {
      aiManager?.setTacticalOrder?.('hold', targetCallsign);
      reply = `Hard brakes locked, running dark with headlights clipped. Tell my imaginary lawyer I died doing what I loved: ignoring traffic laws.`;
    } else if (/\b(deliver|drop|house|customers|pudding|bag|score|grind|work|spread)\b/.test(lower)) {
      aiManager?.setTacticalOrder?.('deliver', targetCallsign);
      reply = `Back on aggressive porch drops! You have ${ctx.served} of ${ctx.total} customers served at ${ctx.score} points—trust no homeowner wearing slippers at 3 A.M.`;
    } else if (/\b(status|report|how|where|hp|health|damage|score|winning|losing|leaderboard)\b/.test(lower)) {
      const rivalStr = ctx.topAi
        ? `${ctx.topAi.callsign} sits at ${ctx.topAi.score} points.`
        : `Zero AI wingmen deployed.`;
      reply = `Status check: Level ${ctx.level} ${ctx.dayName}, truck armor ${ctx.hp} of ${ctx.maxHp}, ${ctx.bags} bags left, pushing ${ctx.scaleKmh}. ${rivalStr} Anxiety levels: delightfully lethal.`;
    } else if (/\b(scared|nervous|stress|stressed|afraid|panic|die|dead|wreck|crash|help)\b/.test(lower)) {
      reply = `Hey, breathe deep through the exhaust fumes—fear is just spice for your cortisol! Your hull is ${ctx.hp} of ${ctx.maxHp}, and statistically we have not exploded yet tonight.`;
    } else if (/\b(hello|hi|hey|yo|check|testing|mic|comms|agent|team|squad)\b/.test(lower)) {
      reply = `Encrypted burner mic is hot, ${ctx.agentCount} AI sleeper trucks armed and off-grid. Whisper the mission or scream into the void—both trigger our delivery triggers.`;
    } else {
      // Dynamic contextual banter referencing what player is literally doing right now
      if (ctx.chasingCops > 0) {
        reply = `Heard you loud and paranoid over comms while ${ctx.chasingCops} cruisers tail your F-150 at ${ctx.scaleKmh}! Say "ram cops" or drop a donut before they read your plates.`;
      } else if (ctx.hp <= 8) {
        reply = `Transmission received, boss, though with ${ctx.hp} HP your truck is basically held together by duct tape and denial. Hit the green garage or stay off the curbs!`;
      } else if (ctx.scaleKmh > 65) {
        reply = `Copy that at ${ctx.scaleKmh} K M H! Keep slinging those ${ctx.bags} pudding bags—nothing cures existential dread like reckless suburban felonies.`;
      } else {
        reply = `Loud and clear over encrypted burner audio: "${clean.slice(0, 48)}". ${ctx.served} of ${ctx.total} porches hit tonight—keep your head on a swivel, trust no lawn gnome.`;
      }
    }

    lastReplyAt = performance.now();
    speakAsAgent(speaker, reply, { interrupt: true });
    if (onToast) onToast(`${speaker.callsign}: COMMS RECEIVED`, 'cyan');
    return { speaker: speaker.callsign, reply };
  }

  function triggerEventReaction(agent, eventType, detail = '') {
    if (!speakerEnabled && !voiceEnabled) return;
    const now = performance.now();
    if (now - lastReplyAt < 7500) return;

    const linesByEvent = {
      delivery: [
        `${agent.callsign} bagging ${detail || 'a porch'}. Customer stayed quiet, wiretap clean.`,
        `Drop confirmed by ${agent.callsign}. One step ahead of the HOA surveillance vans.`,
      ],
      cop_ram: [
        `${agent.callsign} T-boned a cruiser! Dispatch is crying into their coffee.`,
        `Interceptor baited by ${agent.callsign}. Keep running dirty, red truck!`,
      ],
    };
    const pool = linesByEvent[eventType] || [];
    if (!pool.length) return;
    lastReplyAt = now;
    const line = pool[Math.floor(Math.random() * pool.length)];
    speakAsAgent(agent, line, { interrupt: false });
  }

  function ensureRecognition() {
    if (!SpeechRecognitionCtor) return null;
    if (recognition) return recognition;

    const rec = new SpeechRecognitionCtor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = 'en-US';
    rec.maxAlternatives = 1;

    rec.onstart = () => {
      listening = true;
      syncStorePatch({});
    };

    rec.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        const text = res[0]?.transcript || '';
        if (res.isFinal) {
          processUtterance(text);
        } else {
          interim += text;
        }
      }
      if (interim.trim()) {
        syncStorePatch({ lastVoiceTranscript: `${interim.trim()}...` });
      }
    };

    rec.onerror = (ev) => {
      const err = ev?.error || 'unknown';
      if (err === 'not-allowed' || err === 'service-not-allowed') {
        voiceEnabled = false;
        listening = false;
        syncStorePatch({});
        if (onToast) onToast('MIC PERMISSION DENIED — USE QUICK-SAY OR ENABLE MIC', 'amber');
      } else if (err !== 'no-speech' && err !== 'aborted') {
        listening = false;
        syncStorePatch({});
      }
    };

    rec.onend = () => {
      listening = false;
      syncStorePatch({});
      if (voiceEnabled) {
        setTimeout(() => {
          if (!voiceEnabled) return;
          try {
            rec.start();
          } catch {
            // Already starting or permission revoked
          }
        }, 280);
      }
    };

    recognition = rec;
    return rec;
  }

  async function startVoiceChat() {
    voiceEnabled = true;
    syncStorePatch({});

    if (navigator?.mediaDevices?.getUserMedia) {
      try {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
      } catch {
        // Proceed anyway so SpeechRecognition or manual command still gives clear feedback
      }
    }

    const rec = ensureRecognition();
    if (rec) {
      try {
        rec.start();
        listening = true;
      } catch {
        // Ignore InvalidStateError if already running
      }
      syncStorePatch({});
      const opener = pickRespondingAgent('');
      speakAsAgent(
        opener,
        `Encrypted burner channel open. Say "follow me", "ram cops", "hit green garage", or just vent your paranoia—I am listening.`,
        { interrupt: true }
      );
      if (onToast) onToast('BURNER VOICE CHAT LIVE (AI + CONVOY)', 'green');
    } else {
      listening = false;
      syncStorePatch({});
      const opener = pickRespondingAgent('');
      speakAsAgent(
        opener,
        `Browser blocked Web Speech microphone capture, paranoia intact. AI voice output is active and Quick-Say text comms are standing by.`,
        { interrupt: true }
      );
      if (onToast) onToast('AI VOICE TTS READY (MIC SPEECH API UNAVAILABLE)', 'amber');
    }
    return voiceEnabled;
  }

  function stopVoiceChat() {
    voiceEnabled = false;
    listening = false;
    if (recognition) {
      try {
        recognition.stop();
      } catch {}
    }
    if (micStream) {
      for (const track of micStream.getTracks()) {
        try {
          track.stop();
        } catch {}
      }
      micStream = null;
    }
    if (synth) {
      try {
        synth.cancel();
      } catch {}
    }
    syncStorePatch({});
    if (onToast) onToast('BURNER VOICE CHAT DISCONNECTED', 'amber');
    return voiceEnabled;
  }

  function toggleVoiceChat() {
    if (voiceEnabled) return stopVoiceChat();
    return startVoiceChat();
  }

  function setSpeakerEnabled(on) {
    speakerEnabled = Boolean(on);
    if (!speakerEnabled && synth) {
      try {
        synth.cancel();
      } catch {}
    }
    syncStorePatch({});
    return speakerEnabled;
  }

  function toggleSpeaker() {
    return setSpeakerEnabled(!speakerEnabled);
  }

  function dispose() {
    stopVoiceChat();
    if (squelchCtx) {
      try {
        squelchCtx.close();
      } catch {}
      squelchCtx = null;
    }
  }

  syncStorePatch({});

  function speakCustomLine(agentOrCallsign, text, interrupt = false) {
    if (!text) return;
    const active = aiManager?.getActiveAgents?.() || [];
    const agent =
      typeof agentOrCallsign === 'object' && agentOrCallsign
        ? agentOrCallsign
        : active.find((a) => a.callsign === agentOrCallsign) || {
            index: 0,
            callsign: String(agentOrCallsign || 'DISPATCH-0'),
            voicePrefs: { pitch: 0.96, rate: 1.04, genderHint: 'male' },
          };
    speakAsAgent(agent, text, { interrupt });
  }

  return {
    startVoiceChat,
    stopVoiceChat,
    toggleVoiceChat,
    setSpeakerEnabled,
    toggleSpeaker,
    processUtterance,
    triggerEventReaction,
    speakCustomLine,
    isVoiceEnabled: () => voiceEnabled,
    isSpeakerEnabled: () => speakerEnabled,
    isSpeechApiSupported: () => Boolean(SpeechRecognitionCtor),
    dispose,
  };
}
