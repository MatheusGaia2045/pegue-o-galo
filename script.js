/* ==========================================================================
   PEGUE O GALO - MOTOR 2D, GRÁFICOS PROCEDURAIS, IA, OVNI E ÁUDIO WEB
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------------
     1. REFERÊNCIAS DO DOM E ESTADO DE PONTUAÇÃO (localStorage)
     ------------------------------------------------------------------------ */
  const startScreen = document.getElementById('startScreen');
  const gameScreen = document.getElementById('gameScreen');
  const startBtn = document.getElementById('startBtn');
  const muteBtn = document.getElementById('muteBtn');
  const iconSoundOn = document.getElementById('iconSoundOn');
  const iconSoundOff = document.getElementById('iconSoundOff');
  const scoreDisplay = document.getElementById('scoreDisplay');
  const highScoreDisplay = document.getElementById('highScoreDisplay');
  const menuHighScore = document.getElementById('menuHighScore');
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const joystickZone = document.getElementById('joystickZone');
  const joystickBase = joystickZone.querySelector('.joystick-base');
  const joystickKnob = document.getElementById('joystickKnob');
  const catchBtn = document.getElementById('catchBtn');

  const STORAGE_KEY_RECORD = 'pegueOGalo_highScore';
  const STORAGE_KEY_MUTE = 'pegueOGalo_muted';

  let score = 0;
  let highScore = 0;

  function loadSavedData() {
    try {
      const savedScore = localStorage.getItem(STORAGE_KEY_RECORD);
      if (savedScore !== null) {
        const parsed = parseInt(savedScore, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) {
          highScore = parsed;
        }
      }
    } catch (_) {
      // Ambientes com bloqueio estrito de armazenamento continuam funcionando
    }
    updateScoreUI(false);
  }

  function saveHighScore(value) {
    try {
      localStorage.setItem(STORAGE_KEY_RECORD, String(value));
    } catch (_) {
      // Ignora falha caso o navegador esteja em modo restrito
    }
  }

  function triggerPopAnimation(el) {
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    setTimeout(() => el.classList.remove('pop'), 220);
  }

  function updateScoreUI(animate = false) {
    scoreDisplay.textContent = `Pontos: ${score}`;
    highScoreDisplay.textContent = `Recorde: ${highScore}`;
    menuHighScore.textContent = String(highScore);
    if (animate) {
      triggerPopAnimation(scoreDisplay);
    }
  }

  /* ------------------------------------------------------------------------
     2. ÁUDIO PROCEDURAL (WEB AUDIO API) COMPATÍVEL COM iOS SAFARI
     ------------------------------------------------------------------------ */
  const SoundFX = (() => {
    let audioCtx = null;
    let masterGain = null;
    let noiseBuffer = null;
    let muted = false;

    try {
      muted = localStorage.getItem(STORAGE_KEY_MUTE) === '1';
    } catch (_) {
      muted = false;
    }

    function syncMuteUI() {
      muteBtn.classList.toggle('is-muted', muted);
      muteBtn.setAttribute('aria-pressed', muted ? 'true' : 'false');
      muteBtn.setAttribute('aria-label', muted ? 'Ativar som' : 'Desativar som');
      iconSoundOn.classList.toggle('hidden', muted);
      iconSoundOff.classList.toggle('hidden', !muted);
    }

    function ensureContext() {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;

      if (!audioCtx) {
        audioCtx = new AudioContextClass();
        masterGain = audioCtx.createGain();
        masterGain.gain.value = muted ? 0 : 0.72;
        masterGain.connect(audioCtx.destination);

        // Buffer reutilizável de ruído branco para sons de madeira, poeira e whoosh
        const sampleRate = audioCtx.sampleRate;
        const length = Math.floor(sampleRate * 0.6);
        noiseBuffer = audioCtx.createBuffer(1, length, sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      }
      return audioCtx;
    }

    // Desbloqueio de áudio exigido pelo iOS Safari durante gesto do usuário
    function unlock() {
      const c = ensureContext();
      if (!c) return;

      if (c.state === 'suspended' || c.state === 'interrupted') {
        c.resume().catch(() => {});
      }

      try {
        const silent = c.createBuffer(1, 1, 22050);
        const src = c.createBufferSource();
        src.buffer = silent;
        src.connect(c.destination);
        src.start(0);
      } catch (_) {
        // Ignora caso já desbloqueado
      }
    }

    function setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      syncMuteUI();
      try {
        localStorage.setItem(STORAGE_KEY_MUTE, muted ? '1' : '0');
      } catch (_) {}

      if (audioCtx && masterGain) {
        const now = audioCtx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, now, 0.015);
      }
    }

    function toggleMute() {
      unlock();
      setMuted(!muted);
      if (!muted) {
        playWoodClick();
      }
    }

    // Clique rústico de madeira (botão COMEÇAR)
    function playWoodClick() {
      const c = ensureContext();
      if (!c || muted) return;
      const now = c.currentTime;

      const notes = [
        { t: 0, f1: 270, f2: 145, dur: 0.075 },
        { t: 0.05, f1: 410, f2: 250, dur: 0.085 }
      ];

      notes.forEach((n) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.f1, now + n.t);
        osc.frequency.exponentialRampToValueAtTime(n.f2, now + n.t + n.dur);

        gain.gain.setValueAtTime(0.001, now + n.t);
        gain.gain.linearRampToValueAtTime(0.38, now + n.t + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.dur);

        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(now + n.t);
        osc.stop(now + n.t + n.dur + 0.01);
      });

      if (noiseBuffer) {
        const noise = c.createBufferSource();
        noise.buffer = noiseBuffer;
        const filter = c.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(950, now);
        filter.Q.value = 3;

        const nGain = c.createGain();
        nGain.gain.setValueAtTime(0.22, now);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);

        noise.connect(filter);
        filter.connect(nGain);
        nGain.connect(masterGain);
        noise.start(now);
        noise.stop(now + 0.045);
      }
    }

    // Som curto de tentativa de captura (whoosh)
    function playWhoosh() {
      const c = ensureContext();
      if (!c || muted || !noiseBuffer) return;
      const now = c.currentTime;
      const dur = 0.17;

      const noise = c.createBufferSource();
      noise.buffer = noiseBuffer;

      const filter = c.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 2.0;
      filter.frequency.setValueAtTime(860, now);
      filter.frequency.exponentialRampToValueAtTime(210, now + dur);

      const gain = c.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.36, now + 0.028);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      noise.start(now);
      noise.stop(now + dur + 0.02);
    }

    // Cacarejo divertido + efeito alegre quando o galo é pego
    function playRoosterCaught() {
      const c = ensureContext();
      if (!c || muted) return;
      const now = c.currentTime;

      // 1) Cacarejo sintetizado ("có-có-ri-cóó!") com filtro formante
      const formant = c.createBiquadFilter();
      formant.type = 'bandpass';
      formant.frequency.value = 1220;
      formant.Q.value = 2.8;
      formant.connect(masterGain);

      const syllables = [
        { start: 0.00, dur: 0.065, fStart: 520, fPeak: 660, fEnd: 480 },
        { start: 0.08, dur: 0.065, fStart: 550, fPeak: 710, fEnd: 500 },
        { start: 0.16, dur: 0.075, fStart: 620, fPeak: 820, fEnd: 590 },
        { start: 0.25, dur: 0.220, fStart: 780, fPeak: 930, fEnd: 510 }
      ];

      syllables.forEach((s, idx) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'sawtooth';

        const t0 = now + s.start;
        osc.frequency.setValueAtTime(s.fStart, t0);
        osc.frequency.exponentialRampToValueAtTime(s.fPeak, t0 + s.dur * 0.35);
        osc.frequency.exponentialRampToValueAtTime(s.fEnd, t0 + s.dur);

        // Vibrato rápido na última sílaba do cacarejo
        if (idx === 3) {
          const vib = c.createOscillator();
          const vibGain = c.createGain();
          vib.frequency.value = 28;
          vibGain.gain.value = 34;
          vib.connect(vibGain);
          vibGain.connect(osc.frequency);
          vib.start(t0);
          vib.stop(t0 + s.dur);
        }

        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.32, t0 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + s.dur);

        osc.connect(gain);
        gain.connect(formant);
        osc.start(t0);
        osc.stop(t0 + s.dur + 0.02);
      });

      // 2) Fanfarra alegre arcade de pontuação
      const chimeNotes = [523.25, 659.25, 783.99, 1046.5];
      chimeNotes.forEach((freq, i) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        const t0 = now + i * 0.065;
        const dur = i === 3 ? 0.28 : 0.13;

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);

        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.2, t0 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      });
    }

    // Chegada clássica do disco voador
    function playUfoEnter() {
      const c = ensureContext();
      if (!c || muted) return;
      const now = c.currentTime;
      const dur = 0.62;

      const osc = c.createOscillator();
      const lfo = c.createOscillator();
      const lfoGain = c.createGain();
      const gain = c.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + dur);

      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(12, now);
      lfoGain.gain.setValueAtTime(65, now);

      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.14);
      gain.gain.setValueAtTime(0.2, now + dur - 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc.connect(gain);
      gain.connect(masterGain);

      osc.start(now);
      lfo.start(now);
      osc.stop(now + dur + 0.02);
      lfo.stop(now + dur + 0.02);
    }

    // Feixe de luz abduzindo/lançando o novo galo
    function playUfoBeam() {
      const c = ensureContext();
      if (!c || muted) return;
      const now = c.currentTime;
      const dur = 1.05;

      const freqs = [460, 692];
      freqs.forEach((baseF, idx) => {
        const osc = c.createOscillator();
        const lfo = c.createOscillator();
        const lfoGain = c.createGain();
        const gain = c.createGain();

        osc.type = idx === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(baseF * 1.12, now);
        osc.frequency.exponentialRampToValueAtTime(baseF * 0.78, now + dur);

        lfo.frequency.value = 9.5;
        lfoGain.gain.value = 22;
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);

        const peak = idx === 0 ? 0.18 : 0.11;
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(peak, now + 0.12);
        gain.gain.setValueAtTime(peak * 0.9, now + dur - 0.15);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        osc.connect(gain);
        gain.connect(masterGain);

        osc.start(now);
        lfo.start(now);
        osc.stop(now + dur + 0.02);
        lfo.stop(now + dur + 0.02);
      });
    }

    // Pouso do novo galo e partida acelerada do OVNI
    function playUfoExit() {
      const c = ensureContext();
      if (!c || muted) return;
      const now = c.currentTime;

      // Toque macio do galo pousando na grama
      const pop = c.createOscillator();
      const popGain = c.createGain();
      pop.type = 'sine';
      pop.frequency.setValueAtTime(210, now);
      pop.frequency.exponentialRampToValueAtTime(390, now + 0.09);
      popGain.gain.setValueAtTime(0.22, now);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
      pop.connect(popGain);
      popGain.connect(masterGain);
      pop.start(now);
      pop.stop(now + 0.11);

      // Disparo espacial do disco indo embora
      const dur = 0.44;
      const osc = c.createOscillator();
      const lfo = c.createOscillator();
      const lfoGain = c.createGain();
      const gain = c.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(1520, now + dur);

      lfo.frequency.value = 16;
      lfoGain.gain.value = 70;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      lfo.start(now);
      osc.stop(now + dur + 0.02);
      lfo.stop(now + dur + 0.02);
    }

    syncMuteUI();

    return {
      unlock,
      toggleMute,
      playWoodClick,
      playWhoosh,
      playRoosterCaught,
      playUfoEnter,
      playUfoBeam,
      playUfoExit
    };
  })();

  /* ------------------------------------------------------------------------
     3. UTILITÁRIOS MATEMÁTICOS E GERADOR PSEUDO-ALEATÓRIO DETERMINÍSTICO
     ------------------------------------------------------------------------ */
  const TAU = Math.PI * 2;

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function normalizeAngle(a) {
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return a;
  }

  function lerpAngle(current, target, t) {
    return current + normalizeAngle(target - current) * t;
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  // PRNG com semente fixa para que o cenário da roça não pisque ao girar a tela
  function createSeededRandom(seed) {
    let s = seed >>> 0;
    return () => {
      s += 0x6D2B79F5;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /* ------------------------------------------------------------------------
     4. MEDIÇÃO DE SAFE-AREA, DIMENSIONAMENTO DO CANVAS E TERRENO EM CACHE
     ------------------------------------------------------------------------ */
  // Elemento auxiliar invisível para ler env(safe-area-inset-*) em pixels reais
  const safeAreaProbe = document.createElement('div');
  safeAreaProbe.style.cssText =
    'position:fixed;inset:0;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);pointer-events:none;visibility:hidden;z-index:-1;';
  document.body.appendChild(safeAreaProbe);

  function getSafeAreaInsets() {
    const cs = window.getComputedStyle(safeAreaProbe);
    return {
      top: parseFloat(cs.paddingTop) || 0,
      right: parseFloat(cs.paddingRight) || 0,
      bottom: parseFloat(cs.paddingBottom) || 0,
      left: parseFloat(cs.paddingLeft) || 0
    };
  }

  const viewport = {
    width: window.innerWidth,
    height: window.innerHeight,
    dpr: Math.min(window.devicePixelRatio || 1, 3),
    unit: 1
  };

  // Limites internos da cerca de madeira (área jogável física)
  const arena = {
    fenceLeft: 20,
    fenceRight: 300,
    fenceTop: 20,
    fenceBottom: 500,
    minX: 30,
    maxX: 290,
    minY: 30,
    maxY: 490,
    width: 260,
    height: 460
  };

  // Dados normalizados [0..1] das decorações da roça
  const farmDecor = (() => {
    const rng = createSeededRandom(20261211);

    const grassPatches = [];
    for (let i = 0; i < 20; i++) {
      grassPatches.push({
        nx: rng(),
        ny: rng(),
        rx: 0.08 + rng() * 0.14,
        ry: 0.06 + rng() * 0.12,
        rot: rng() * Math.PI,
        light: rng() > 0.45
      });
    }

    const dirtPatches = [];
    const dirtCenters = [
      [0.24, 0.28],
      [0.74, 0.24],
      [0.50, 0.52],
      [0.22, 0.72],
      [0.77, 0.70],
      [0.48, 0.20],
      [0.54, 0.81]
    ];
    dirtCenters.forEach(([cx, cy]) => {
      const lobes = [];
      const lobeCount = 6 + Math.floor(rng() * 3);
      for (let i = 0; i < lobeCount; i++) {
        const ang = (i / lobeCount) * TAU + (rng() - 0.5) * 0.45;
        const dist = 0.22 + rng() * 0.42;
        lobes.push({
          ang,
          dist,
          r: 0.48 + rng() * 0.36
        });
      }
      const pebbles = [];
      for (let p = 0; p < 7; p++) {
        pebbles.push({
          ox: (rng() - 0.5) * 1.1,
          oy: (rng() - 0.5) * 1.1,
          size: 1.4 + rng() * 2.1,
          dark: rng() > 0.45
        });
      }
      dirtPatches.push({
        nx: cx + (rng() - 0.5) * 0.06,
        ny: cy + (rng() - 0.5) * 0.06,
        scaleX: 34 + rng() * 24,
        scaleY: 26 + rng() * 20,
        lobes,
        pebbles
      });
    });

    const tufts = [];
    for (let i = 0; i < 52; i++) {
      tufts.push({
        nx: 0.05 + rng() * 0.9,
        ny: 0.05 + rng() * 0.9,
        straw: rng() < 0.34,
        scale: 0.75 + rng() * 0.65,
        tilt: (rng() - 0.5) * 0.5
      });
    }

    const flowerColors = ['#fff9eb', '#ffe055', '#ffa6c1', '#bfe9ff'];
    const flowers = [];
    for (let i = 0; i < 28; i++) {
      flowers.push({
        nx: 0.07 + rng() * 0.86,
        ny: 0.07 + rng() * 0.86,
        color: flowerColors[Math.floor(rng() * flowerColors.length)],
        petals: rng() > 0.3 ? 5 : 4,
        rot: rng() * TAU,
        scale: 0.8 + rng() * 0.45
      });
    }

    return { grassPatches, dirtPatches, tufts, flowers };
  })();

  // Canvas offscreen para o cenário estático (gramado, manchas de terra, flores e cercas)
  const groundCache = document.createElement('canvas');
  const groundCtx = groundCache.getContext('2d');

  function renderGroundCache() {
    const w = viewport.width;
    const h = viewport.height;
    const dpr = viewport.dpr;
    const u = viewport.unit;

    groundCache.width = Math.max(1, Math.round(w * dpr));
    groundCache.height = Math.max(1, Math.round(h * dpr));

    groundCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1) Base de gramado verde vibrante
    const bgGrad = groundCtx.createRadialGradient(
      w * 0.45,
      h * 0.38,
      20,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.8
    );
    bgGrad.addColorStop(0, '#66ae3e');
    bgGrad.addColorStop(0.55, '#559932');
    bgGrad.addColorStop(1, '#447f26');
    groundCtx.fillStyle = bgGrad;
    groundCtx.fillRect(0, 0, w, h);

    // Faixas sutis de pasto
    groundCtx.save();
    groundCtx.fillStyle = 'rgba(255, 245, 190, 0.032)';
    const stripeStep = 38 * u;
    for (let x = -h; x < w + h; x += stripeStep * 2) {
      groundCtx.beginPath();
      groundCtx.moveTo(x, 0);
      groundCtx.lineTo(x + stripeStep, 0);
      groundCtx.lineTo(x + stripeStep - h * 0.35, h);
      groundCtx.lineTo(x - h * 0.35, h);
      groundCtx.closePath();
      groundCtx.fill();
    }
    groundCtx.restore();

    // Variações orgânicas de tom no gramado
    farmDecor.grassPatches.forEach((gp) => {
      groundCtx.save();
      groundCtx.translate(gp.nx * w, gp.ny * h);
      groundCtx.rotate(gp.rot);
      groundCtx.fillStyle = gp.light
        ? 'rgba(136, 208, 76, 0.16)'
        : 'rgba(46, 102, 24, 0.13)';
      groundCtx.beginPath();
      groundCtx.ellipse(0, 0, gp.rx * w, gp.ry * h, 0, 0, TAU);
      groundCtx.fill();
      groundCtx.restore();
    });

    const fL = arena.fenceLeft;
    const fR = arena.fenceRight;
    const fT = arena.fenceTop;
    const fB = arena.fenceBottom;
    const fW = fR - fL;
    const fH = fB - fT;

    // 2) Manchas irregulares de terra batida dentro da área da roça
    farmDecor.dirtPatches.forEach((dp) => {
      const cx = fL + 28 * u + dp.nx * Math.max(20, fW - 56 * u);
      const cy = fT + 28 * u + dp.ny * Math.max(20, fH - 56 * u);
      const sx = dp.scaleX * u;
      const sy = dp.scaleY * u;

      // Borda úmida externa da terra
      groundCtx.fillStyle = 'rgba(132, 89, 46, 0.42)';
      dp.lobes.forEach((lobe) => {
        const lx = cx + Math.cos(lobe.ang) * sx * lobe.dist;
        const ly = cy + Math.sin(lobe.ang) * sy * lobe.dist;
        groundCtx.beginPath();
        groundCtx.ellipse(lx, ly, sx * lobe.r * 0.68, sy * lobe.r * 0.68, lobe.ang, 0, TAU);
        groundCtx.fill();
      });

      // Camada principal de terra batida
      groundCtx.fillStyle = '#b6814c';
      dp.lobes.forEach((lobe) => {
        const lx = cx + Math.cos(lobe.ang) * sx * lobe.dist * 0.9;
        const ly = cy + Math.sin(lobe.ang) * sy * lobe.dist * 0.9;
        groundCtx.beginPath();
        groundCtx.ellipse(lx, ly, sx * lobe.r * 0.58, sy * lobe.r * 0.58, lobe.ang, 0, TAU);
        groundCtx.fill();
      });

      // Miolo mais claro de terra seca ao sol
      groundCtx.fillStyle = 'rgba(214, 169, 115, 0.55)';
      groundCtx.beginPath();
      groundCtx.ellipse(cx, cy, sx * 0.45, sy * 0.42, 0.2, 0, TAU);
      groundCtx.fill();

      // Pedrinhas sutis
      dp.pebbles.forEach((pb) => {
        groundCtx.fillStyle = pb.dark
          ? 'rgba(105, 68, 34, 0.55)'
          : 'rgba(232, 198, 152, 0.62)';
        groundCtx.beginPath();
        groundCtx.arc(
          cx + pb.ox * sx * 0.55,
          cy + pb.oy * sy * 0.55,
          pb.size * u,
          0,
          TAU
        );
        groundCtx.fill();
      });
    });

    // 3) Pequenos tufos de mato e palha seca
    farmDecor.tufts.forEach((tf) => {
      const tx = fL + 16 * u + tf.nx * Math.max(10, fW - 32 * u);
      const ty = fT + 16 * u + tf.ny * Math.max(10, fH - 32 * u);
      const s = tf.scale * u;

      groundCtx.save();
      groundCtx.translate(tx, ty);
      groundCtx.rotate(tf.tilt);
      groundCtx.strokeStyle = tf.straw ? '#d9b559' : '#356b1c';
      groundCtx.lineWidth = 1.9 * u;
      groundCtx.lineCap = 'round';

      // Três folhinhas em leque
      groundCtx.beginPath();
      groundCtx.moveTo(0, 2 * s);
      groundCtx.quadraticCurveTo(-4 * s, -3 * s, -6 * s, -6 * s);
      groundCtx.moveTo(0, 2 * s);
      groundCtx.quadraticCurveTo(0, -5 * s, 0.5 * s, -8 * s);
      groundCtx.moveTo(0, 2 * s);
      groundCtx.quadraticCurveTo(4 * s, -3 * s, 6 * s, -5.5 * s);
      groundCtx.stroke();
      groundCtx.restore();
    });

    // 4) Flores simples do campo
    farmDecor.flowers.forEach((fl) => {
      const fx = fL + 22 * u + fl.nx * Math.max(10, fW - 44 * u);
      const fy = fT + 22 * u + fl.ny * Math.max(10, fH - 44 * u);
      const r = 2.5 * fl.scale * u;

      groundCtx.save();
      groundCtx.translate(fx, fy);
      groundCtx.rotate(fl.rot);

      // Pétalas
      groundCtx.fillStyle = fl.color;
      for (let p = 0; p < fl.petals; p++) {
        const a = (p / fl.petals) * TAU;
        groundCtx.beginPath();
        groundCtx.arc(Math.cos(a) * r * 1.05, Math.sin(a) * r * 1.05, r * 0.78, 0, TAU);
        groundCtx.fill();
      }

      // Miolo amarelo/laranja
      groundCtx.fillStyle = fl.color === '#ffe055' ? '#d97218' : '#f5be22';
      groundCtx.beginPath();
      groundCtx.arc(0, 0, r * 0.62, 0, TAU);
      groundCtx.fill();
      groundCtx.restore();
    });

    // 5) Cercas de madeira contornando todas as quatro bordas da área jogável
    drawWoodenFences(groundCtx, fL, fT, fR, fB, u);
  }

  // Fallback para roundRect em navegadores mais antigos
  if (!CanvasRenderingContext2D.prototype.roundRect) {
    CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
      const radius = Math.min(r, w / 2, h / 2);
      this.moveTo(x + radius, y);
      this.arcTo(x + w, y, x + w, y + h, radius);
      this.arcTo(x + w, y + h, x, y + h, radius);
      this.arcTo(x, y + h, x, y, radius);
      this.arcTo(x, y, x + w, y, radius);
      this.closePath();
      return this;
    };
  }

  function drawFenceRail(g, x, y, w, h, horizontal, u) {
    // Sombra projetada na grama
    g.fillStyle = 'rgba(22, 42, 10, 0.30)';
    g.beginPath();
    g.roundRect(x + 3 * u, y + 4 * u, w, h, 3 * u);
    g.fill();

    // Corpo de madeira da travessa
    const grad = horizontal
      ? g.createLinearGradient(x, y, x, y + h)
      : g.createLinearGradient(x, y, x + w, y);
    grad.addColorStop(0, '#a86c3a');
    grad.addColorStop(0.45, '#865025');
    grad.addColorStop(1, '#613716');

    g.fillStyle = grad;
    g.strokeStyle = '#47260d';
    g.lineWidth = 1.6 * u;
    g.beginPath();
    g.roundRect(x, y, w, h, 3 * u);
    g.fill();
    g.stroke();

    // Veios sutis da madeira
    g.strokeStyle = 'rgba(255, 214, 162, 0.22)';
    g.lineWidth = 1 * u;
    g.beginPath();
    if (horizontal) {
      g.moveTo(x + 4 * u, y + h * 0.32);
      g.lineTo(x + w - 4 * u, y + h * 0.32);
    } else {
      g.moveTo(x + w * 0.32, y + 4 * u);
      g.lineTo(x + w * 0.32, y + h - 4 * u);
    }
    g.stroke();
  }

  function drawFencePost(g, cx, cy, radius, u) {
    // Sombra do mourão
    g.fillStyle = 'rgba(18, 34, 8, 0.34)';
    g.beginPath();
    g.arc(cx + 3 * u, cy + 4 * u, radius * 1.05, 0, TAU);
    g.fill();

    // Casca externa escura do tronco
    g.fillStyle = '#5c3416';
    g.strokeStyle = '#3b1f0a';
    g.lineWidth = 1.6 * u;
    g.beginPath();
    g.arc(cx, cy, radius, 0, TAU);
    g.fill();
    g.stroke();

    // Topo serrado mais claro do mourão
    g.fillStyle = '#c48d56';
    g.beginPath();
    g.arc(cx, cy - 0.6 * u, radius * 0.72, 0, TAU);
    g.fill();

    // Anel interno da madeira e prego central
    g.strokeStyle = 'rgba(125, 73, 31, 0.45)';
    g.lineWidth = 1 * u;
    g.beginPath();
    g.arc(cx, cy - 0.6 * u, radius * 0.42, 0, TAU);
    g.stroke();

    g.fillStyle = '#4a3d33';
    g.beginPath();
    g.arc(cx, cy - 0.6 * u, radius * 0.16, 0, TAU);
    g.fill();
  }

  function drawWoodenFences(g, fL, fT, fR, fB, u) {
    const railThick = 8.5 * u;
    const postRadius = 7.8 * u;
    const fW = fR - fL;
    const fH = fB - fT;

    // Travessas horizontais (superior e inferior) e verticais (esquerda e direita)
    drawFenceRail(g, fL, fT - railThick * 0.5, fW, railThick, true, u);
    drawFenceRail(g, fL, fB - railThick * 0.5, fW, railThick, true, u);
    drawFenceRail(g, fL - railThick * 0.5, fT, railThick, fH, false, u);
    drawFenceRail(g, fR - railThick * 0.5, fT, railThick, fH, false, u);

    // Mourões distribuídos uniformemente ao longo das 4 bordas
    const targetSpacing = 54 * u;
    const countX = Math.max(3, Math.round(fW / targetSpacing));
    const countY = Math.max(3, Math.round(fH / targetSpacing));

    for (let i = 0; i <= countX; i++) {
      const px = fL + (i / countX) * fW;
      drawFencePost(g, px, fT, postRadius, u);
      drawFencePost(g, px, fB, postRadius, u);
    }

    for (let j = 1; j < countY; j++) {
      const py = fT + (j / countY) * fH;
      drawFencePost(g, fL, py, postRadius, u);
      drawFencePost(g, fR, py, postRadius, u);
    }
  }

  /* ------------------------------------------------------------------------
     5. ENTIDADES DO JOGO: FAZENDEIRO, GALO, OVNI, PARTÍCULAS E TEXTOS
     ------------------------------------------------------------------------ */
  const CATCH_COOLDOWN = 0.35;

  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    radius: 17,
    walkPhase: 0,
    dustTimer: 0,
    cooldownTimer: 0,
    grabActiveTimer: 0,
    grabVisualTimer: 0,
    lungeSpeed: 0
  };

  const rooster = {
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    radius: 13,
    state: 'wander', // 'wander' | 'peck' | 'flee'
    stateTimer: 1.0,
    wanderTargetAngle: 0,
    runPhase: 0,
    peckPhase: 0,
    zigPhase: 0,
    zigDir: 1
  };

  const ufo = {
    active: false,
    phase: 'enter', // 'enter' | 'beam' | 'exit'
    timer: 0,
    duration: 0.65,
    x: 0,
    y: 0,
    startX: 0,
    startY: 0,
    targetX: 0,
    targetY: 0,
    exitX: 0,
    exitY: 0,
    tilt: 0,
    roosterDropProgress: 0,
    nextRoosterAngle: 0
  };

  const particles = [];
  const floatingTexts = [];

  /* ------------------------------------------------------------------------
     6. REDIMENSIONAMENTO E ROTAÇÃO AUTOMÁTICA EM TEMPO REAL
     ------------------------------------------------------------------------ */
  let arenaInitialized = false;

  function resizeAndReposition() {
    const rect = canvas.getBoundingClientRect();
    const newW = Math.max(240, Math.round(rect.width || window.innerWidth));
    const newH = Math.max(240, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

    // Salva limites anteriores para reposicionar entidades proporcionalmente se a tela girar
    const prevMinX = arena.minX;
    const prevMinY = arena.minY;
    const prevW = arena.width;
    const prevH = arena.height;

    viewport.width = newW;
    viewport.height = newH;
    viewport.dpr = dpr;
    viewport.unit = clamp(Math.min(newW, newH) / 420, 0.80, 1.38);

    canvas.width = Math.round(newW * dpr);
    canvas.height = Math.round(newH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const safe = getSafeAreaInsets();
    const u = viewport.unit;
    const outerPad = 14 * u;

    arena.fenceLeft = Math.round(Math.max(safe.left + 8, outerPad));
    arena.fenceRight = Math.round(newW - Math.max(safe.right + 8, outerPad));
    arena.fenceTop = Math.round(Math.max(safe.top + 8, outerPad));
    arena.fenceBottom = Math.round(newH - Math.max(safe.bottom + 8, outerPad));

    const innerMargin = 10 * u;
    arena.minX = arena.fenceLeft + innerMargin;
    arena.maxX = arena.fenceRight - innerMargin;
    arena.minY = arena.fenceTop + innerMargin;
    arena.maxY = arena.fenceBottom - innerMargin;
    arena.width = Math.max(80, arena.maxX - arena.minX);
    arena.height = Math.max(80, arena.maxY - arena.minY);

    player.radius = 17 * u;
    rooster.radius = 13 * u;

    renderGroundCache();

    if (arenaInitialized && prevW > 0 && prevH > 0) {
      // Reposiciona jogador, galo e OVNI mantendo posição relativa e garantindo que fiquem dentro da cerca
      const remapX = (x) => arena.minX + clamp((x - prevMinX) / prevW, 0, 1) * arena.width;
      const remapY = (y) => arena.minY + clamp((y - prevMinY) / prevH, 0, 1) * arena.height;

      player.x = clamp(remapX(player.x), arena.minX + player.radius, arena.maxX - player.radius);
      player.y = clamp(remapY(player.y), arena.minY + player.radius, arena.maxY - player.radius);

      if (rooster.active) {
        rooster.x = clamp(remapX(rooster.x), arena.minX + rooster.radius, arena.maxX - rooster.radius);
        rooster.y = clamp(remapY(rooster.y), arena.minY + rooster.radius, arena.maxY - rooster.radius);
      }

      if (ufo.active) {
        const ufoSafePad = 42 * u;
        ufo.targetX = clamp(
          remapX(ufo.targetX),
          arena.minX + ufoSafePad,
          arena.maxX - ufoSafePad
        );
        ufo.targetY = clamp(
          remapY(ufo.targetY),
          arena.minY + ufoSafePad,
          arena.maxY - ufoSafePad
        );
        if (ufo.phase === 'beam') {
          ufo.x = ufo.targetX;
          ufo.y = ufo.targetY;
        } else {
          ufo.x = clamp(ufo.x, -120 * u, newW + 120 * u);
          ufo.y = clamp(ufo.y, -120 * u, newH + 120 * u);
        }
      }
    }

    arenaInitialized = true;
  }

  let resizeTimeoutA = null;
  let resizeTimeoutB = null;

  function handleViewportChange() {
    resizeAndReposition();
    // Verificações extras após a animação nativa de rotação no iOS/Android concluir
    clearTimeout(resizeTimeoutA);
    clearTimeout(resizeTimeoutB);
    resizeTimeoutA = setTimeout(resizeAndReposition, 120);
    resizeTimeoutB = setTimeout(resizeAndReposition, 320);
  }

  window.addEventListener('resize', handleViewportChange);
  window.addEventListener('orientationchange', handleViewportChange);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', handleViewportChange);
  }

  /* ------------------------------------------------------------------------
     7. CONTROLES MULTI-TOUCH (POINTER EVENTS) E TECLADO SIMULTÂNEO
     ------------------------------------------------------------------------ */
  const input = {
    joyPointerId: null,
    joyX: 0,
    joyY: 0,
    catchPointers: new Set(),
    keys: {
      up: false,
      down: false,
      left: false,
      right: false
    }
  };

  function updateJoystickFromPointer(clientX, clientY) {
    const rect = joystickBase.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxRadius = Math.max(24, rect.width * 0.36);

    const dx = clientX - cx;
    const dy = clientY - cy;
    const dist = Math.hypot(dx, dy);

    let clampedX = dx;
    let clampedY = dy;
    if (dist > maxRadius) {
      const ratio = maxRadius / dist;
      clampedX = dx * ratio;
      clampedY = dy * ratio;
    }

    joystickKnob.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0)`;

    const rawMag = Math.min(dist / maxRadius, 1);
    const deadzone = 0.07;
    if (rawMag <= deadzone || dist === 0) {
      input.joyX = 0;
      input.joyY = 0;
    } else {
      const scaledMag = (rawMag - deadzone) / (1 - deadzone);
      input.joyX = (dx / dist) * scaledMag;
      input.joyY = (dy / dist) * scaledMag;
    }
  }

  function resetJoystick() {
    input.joyPointerId = null;
    input.joyX = 0;
    input.joyY = 0;
    joystickKnob.style.transform = 'translate3d(0px, 0px, 0px)';
    joystickZone.classList.remove('is-active');
  }

  // Eventos do Joystick com rastreamento exclusivo por pointerId
  joystickZone.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    SoundFX.unlock();
    if (input.joyPointerId !== null) return;

    input.joyPointerId = e.pointerId;
    joystickZone.classList.add('is-active');
    try {
      joystickZone.setPointerCapture(e.pointerId);
    } catch (_) {}
    updateJoystickFromPointer(e.clientX, e.clientY);
  });

  joystickZone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== input.joyPointerId) return;
    e.preventDefault();
    updateJoystickFromPointer(e.clientX, e.clientY);
  });

  function handleJoystickRelease(e) {
    if (e.pointerId !== input.joyPointerId) return;
    resetJoystick();
  }

  joystickZone.addEventListener('pointerup', handleJoystickRelease);
  joystickZone.addEventListener('pointercancel', handleJoystickRelease);
  joystickZone.addEventListener('lostpointercapture', handleJoystickRelease);

  // Eventos do Botão PEGAR independentes do polegar do joystick (multi-touch real)
  catchBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    SoundFX.unlock();

    input.catchPointers.add(e.pointerId);
    catchBtn.classList.add('is-pressed');
    try {
      catchBtn.setPointerCapture(e.pointerId);
    } catch (_) {}

    attemptCatch();
  });

  function handleCatchRelease(e) {
    if (!input.catchPointers.has(e.pointerId)) return;
    input.catchPointers.delete(e.pointerId);
    if (input.catchPointers.size === 0) {
      catchBtn.classList.remove('is-pressed');
    }
  }

  catchBtn.addEventListener('pointerup', handleCatchRelease);
  catchBtn.addEventListener('pointercancel', handleCatchRelease);
  catchBtn.addEventListener('lostpointercapture', handleCatchRelease);

  // Fallback Touch Events com rastreamento por identifier para navegadores mobile legados
  if (!window.PointerEvent) {
    joystickZone.addEventListener('touchstart', (e) => {
      e.preventDefault();
      SoundFX.unlock();
      if (input.joyPointerId !== null) return;
      const t = e.changedTouches[0];
      if (!t) return;
      input.joyPointerId = t.identifier;
      joystickZone.classList.add('is-active');
      updateJoystickFromPointer(t.clientX, t.clientY);
    }, { passive: false });

    joystickZone.addEventListener('touchmove', (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === input.joyPointerId) {
          e.preventDefault();
          updateJoystickFromPointer(t.clientX, t.clientY);
          break;
        }
      }
    }, { passive: false });

    const endTouchJoy = (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === input.joyPointerId) {
          resetJoystick();
          break;
        }
      }
    };
    joystickZone.addEventListener('touchend', endTouchJoy);
    joystickZone.addEventListener('touchcancel', endTouchJoy);

    catchBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      SoundFX.unlock();
      for (let i = 0; i < e.changedTouches.length; i++) {
        input.catchPointers.add(e.changedTouches[i].identifier);
      }
      catchBtn.classList.add('is-pressed');
      attemptCatch();
    }, { passive: false });

    const endTouchCatch = (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        input.catchPointers.delete(e.changedTouches[i].identifier);
      }
      if (input.catchPointers.size === 0) {
        catchBtn.classList.remove('is-pressed');
      }
    };
    catchBtn.addEventListener('touchend', endTouchCatch);
    catchBtn.addEventListener('touchcancel', endTouchCatch);

    muteBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      SoundFX.toggleMute();
    }, { passive: false });
  }

  // Controles de Teclado (WASD / Setas + Espaço)
  function setKeyFlag(code, key, isDown) {
    const k = key ? key.toLowerCase() : '';
    if (code === 'KeyW' || code === 'ArrowUp' || k === 'w' || key === 'ArrowUp') {
      input.keys.up = isDown;
      return true;
    }
    if (code === 'KeyS' || code === 'ArrowDown' || k === 's' || key === 'ArrowDown') {
      input.keys.down = isDown;
      return true;
    }
    if (code === 'KeyA' || code === 'ArrowLeft' || k === 'a' || key === 'ArrowLeft') {
      input.keys.left = isDown;
      return true;
    }
    if (code === 'KeyD' || code === 'ArrowRight' || k === 'd' || key === 'ArrowRight') {
      input.keys.right = isDown;
      return true;
    }
    return false;
  }

  window.addEventListener('keydown', (e) => {
    if (!gameRunning) return;

    if (setKeyFlag(e.code, e.key, true)) {
      e.preventDefault();
      return;
    }

    if (e.code === 'Space' || e.key === ' ') {
      e.preventDefault();
      if (!e.repeat) {
        SoundFX.unlock();
        catchBtn.classList.add('is-pressed');
        attemptCatch();
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    setKeyFlag(e.code, e.key, false);
    if ((e.code === 'Space' || e.key === ' ') && input.catchPointers.size === 0) {
      catchBtn.classList.remove('is-pressed');
    }
  });

  // Limpa estados se a janela perder o foco
  window.addEventListener('blur', () => {
    resetJoystick();
    input.catchPointers.clear();
    catchBtn.classList.remove('is-pressed');
    input.keys.up = false;
    input.keys.down = false;
    input.keys.left = false;
    input.keys.right = false;
  });

  // Bloqueio extra de menu de contexto e zoom por pinça no iOS
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });

  /* ------------------------------------------------------------------------
     8. PARTÍCULAS (POEIRA, PENAS, BRILHO DO OVNI) E TEXTO FLUTUANTE
     ------------------------------------------------------------------------ */
  function spawnDust(x, y, count = 1, speedScale = 1) {
    const u = viewport.unit;
    for (let i = 0; i < count; i++) {
      const ang = randRange(0, TAU);
      const spd = randRange(10, 34) * u * speedScale;
      particles.push({
        type: 'dust',
        x: x + randRange(-4, 4) * u,
        y: y + randRange(-4, 4) * u,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(3.2, 5.8) * u,
        alpha: randRange(0.38, 0.62),
        life: 0,
        maxLife: randRange(0.28, 0.46),
        color: Math.random() > 0.5 ? '#dec096' : '#c79f6d'
      });
    }
  }

  function spawnCaptureFeathers(x, y) {
    const u = viewport.unit;
    const featherColors = ['#fff8e8', '#fff8e8', '#c9642c', '#e02424', '#e89923', '#1d6b52'];

    for (let i = 0; i < 18; i++) {
      const ang = (i / 18) * TAU + randRange(-0.2, 0.2);
      const spd = randRange(55, 165) * u;
      particles.push({
        type: 'feather',
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        rot: randRange(0, TAU),
        vRot: randRange(-9, 9),
        length: randRange(7, 12.5) * u,
        width: randRange(2.6, 4.2) * u,
        life: 0,
        maxLife: randRange(0.55, 0.95),
        color: featherColors[i % featherColors.length]
      });
    }

    // Estrelinhas douradas de captura
    for (let s = 0; s < 10; s++) {
      const ang = randRange(0, TAU);
      const spd = randRange(40, 120) * u;
      particles.push({
        type: 'spark',
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(2.5, 4.5) * u,
        life: 0,
        maxLife: randRange(0.32, 0.52),
        color: s % 2 === 0 ? '#ffe46b' : '#ffffff'
      });
    }
  }

  function spawnUfoLandingBurst(x, y) {
    const u = viewport.unit;
    // Anel luminoso de pouso no gramado
    particles.push({
      type: 'ring',
      x,
      y,
      radius: 8 * u,
      maxRadius: 48 * u,
      life: 0,
      maxLife: 0.45,
      color: '#5effd8'
    });

    spawnDust(x, y, 10, 1.8);

    for (let i = 0; i < 12; i++) {
      const ang = (i / 12) * TAU;
      const spd = randRange(45, 105) * u;
      particles.push({
        type: 'spark',
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(2.4, 4.2) * u,
        life: 0,
        maxLife: randRange(0.30, 0.50),
        color: i % 2 === 0 ? '#6effda' : '#c4fff0'
      });
    }
  }

  function spawnFloatingText(x, y, text) {
    const u = viewport.unit;
    const clampedX = clamp(x, arena.minX + 65 * u, arena.maxX - 65 * u);
    const clampedY = clamp(y, arena.minY + 45 * u, arena.maxY - 20 * u);
    floatingTexts.push({
      x: clampedX,
      y: clampedY,
      vy: -52 * u,
      text,
      life: 0,
      maxLife: 1.05
    });
  }

  /* ------------------------------------------------------------------------
     9. MECÂNICA DE CAPTURA, IA DO GALO E EVENTO DO OVNI
     ------------------------------------------------------------------------ */
  function spawnInitialRooster() {
    const u = viewport.unit;
    const spot = findSafeFarmSpot(130 * u);
    rooster.active = true;
    rooster.x = spot.x;
    rooster.y = spot.y;
    rooster.vx = 0;
    rooster.vy = 0;
    rooster.angle = randRange(-Math.PI, Math.PI);
    rooster.state = 'wander';
    rooster.stateTimer = randRange(0.8, 1.8);
    rooster.wanderTargetAngle = rooster.angle;
    rooster.zigPhase = randRange(0, TAU);
    rooster.zigDir = Math.random() < 0.5 ? -1 : 1;
  }

  // Escolhe um ponto seguro dentro da roça, longe das cercas e longe do jogador
  function findSafeFarmSpot(minPlayerDist) {
    const u = viewport.unit;
    const padX = Math.min(58 * u, arena.width * 0.28);
    const padY = Math.min(58 * u, arena.height * 0.28);

    const minX = arena.minX + padX;
    const maxX = arena.maxX - padX;
    const minY = arena.minY + padY;
    const maxY = arena.maxY - padY;

    let bestSpot = { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5 };
    let bestDist = -1;

    for (let i = 0; i < 26; i++) {
      const cx = randRange(minX, maxX);
      const cy = randRange(minY, maxY);
      const d = Math.hypot(cx - player.x, cy - player.y);

      if (d > bestDist) {
        bestDist = d;
        bestSpot = { x: cx, y: cy };
      }
      if (d >= minPlayerDist) {
        return { x: cx, y: cy };
      }
    }
    return bestSpot;
  }

  function attemptCatch() {
    if (!gameRunning || player.cooldownTimer > 0) return;

    const u = viewport.unit;
    player.cooldownTimer = CATCH_COOLDOWN;
    player.grabActiveTimer = 0.14;
    player.grabVisualTimer = 0.24;
    player.lungeSpeed = 165 * u;

    catchBtn.classList.add('is-cooldown');
    SoundFX.playWhoosh();
    spawnDust(player.x, player.y, 3, 1.1);

    checkCaptureCollision();
  }

  function checkCaptureCollision() {
    if (!rooster.active) return;

    const u = viewport.unit;
    // Círculo de alcance projetado à frente do fazendeiro + proximidade imediata
    const reachCenterDist = 23 * u;
    const reachX = player.x + Math.cos(player.angle) * reachCenterDist;
    const reachY = player.y + Math.sin(player.angle) * reachCenterDist;
    const reachRadius = 35 * u + rooster.radius;

    const distToReach = Math.hypot(rooster.x - reachX, rooster.y - reachY);
    const distToBody = Math.hypot(rooster.x - player.x, rooster.y - player.y);

    if (distToReach <= reachRadius || distToBody <= player.radius + rooster.radius + 14 * u) {
      onRoosterCaptured();
    }
  }

  function onRoosterCaptured() {
    const capX = rooster.x;
    const capY = rooster.y;

    // Remove o galo capturado
    rooster.active = false;
    player.grabActiveTimer = 0;

    // Soma +1 ponto e atualiza Recorde
    score += 1;
    let beatRecord = false;
    if (score > highScore) {
      highScore = score;
      saveHighScore(highScore);
      beatRecord = true;
    }
    updateScoreUI(true);
    if (beatRecord) {
      triggerPopAnimation(highScoreDisplay);
    }

    // Feedback visual e sonoro
    SoundFX.playRoosterCaught();
    spawnCaptureFeathers(capX, capY);
    spawnFloatingText(capX, capY - 12 * viewport.unit, '+1 GALO PEGO!');

    // Inicia imediatamente o Evento do OVNI
    startUfoEvent();
  }

  function startUfoEvent() {
    const u = viewport.unit;
    const w = viewport.width;
    const h = viewport.height;

    const dropSpot = findSafeFarmSpot(145 * u);

    // Escolhe borda de entrada e saída oposta para um voo dramático
    const side = Math.floor(Math.random() * 4);
    const margin = 95 * u;
    let sx = 0;
    let sy = 0;
    let ex = 0;
    let ey = 0;

    if (side === 0) {
      sx = -margin;
      sy = randRange(h * 0.15, h * 0.75);
      ex = w + margin;
      ey = randRange(h * 0.15, h * 0.75);
    } else if (side === 1) {
      sx = w + margin;
      sy = randRange(h * 0.15, h * 0.75);
      ex = -margin;
      ey = randRange(h * 0.15, h * 0.75);
    } else if (side === 2) {
      sx = randRange(w * 0.2, w * 0.8);
      sy = -margin;
      ex = randRange(w * 0.2, w * 0.8);
      ey = h + margin;
    } else {
      sx = randRange(w * 0.15, w * 0.85);
      sy = -margin;
      ex = sx < w * 0.5 ? w + margin : -margin;
      ey = randRange(h * 0.15, h * 0.55);
    }

    ufo.active = true;
    ufo.phase = 'enter';
    ufo.timer = 0;
    ufo.duration = 0.62;
    ufo.startX = sx;
    ufo.startY = sy;
    ufo.x = sx;
    ufo.y = sy;
    ufo.targetX = dropSpot.x;
    ufo.targetY = dropSpot.y;
    ufo.exitX = ex;
    ufo.exitY = ey;
    ufo.tilt = 0;
    ufo.roosterDropProgress = 0;
    ufo.nextRoosterAngle = Math.atan2(player.y - dropSpot.y, player.x - dropSpot.x) + Math.PI;

    SoundFX.playUfoEnter();
  }

  function updateUfo(dt) {
    if (!ufo.active) return;

    ufo.timer += dt;
    const t = clamp(ufo.timer / ufo.duration, 0, 1);

    if (ufo.phase === 'enter') {
      // Desaceleração suave até parar sobre o ponto escolhido
      const ease = 1 - Math.pow(1 - t, 3);
      const prevX = ufo.x;
      ufo.x = lerp(ufo.startX, ufo.targetX, ease);
      ufo.y = lerp(ufo.startY, ufo.targetY, ease);
      const vx = (ufo.x - prevX) / Math.max(dt, 0.001);
      ufo.tilt = clamp(vx * 0.00045, -0.24, 0.24);

      if (t >= 1) {
        ufo.phase = 'beam';
        ufo.timer = 0;
        ufo.duration = 1.05;
        ufo.x = ufo.targetX;
        ufo.y = ufo.targetY;
        ufo.tilt = 0;
        SoundFX.playUfoBeam();
      }
    } else if (ufo.phase === 'beam') {
      ufo.x = ufo.targetX;
      ufo.y = ufo.targetY;
      ufo.tilt = Math.sin(perfTime * 5) * 0.04;
      // O novo galo desce pelo feixe de luz
      ufo.roosterDropProgress = clamp((t - 0.08) / 0.84, 0, 1);

      if (t >= 1) {
        // Ao tocar o gramado: efeito luminoso/poeira, galo começa a correr e OVNI vai embora
        spawnUfoLandingBurst(ufo.targetX, ufo.targetY);

        rooster.active = true;
        rooster.x = ufo.targetX;
        rooster.y = ufo.targetY;
        rooster.angle = ufo.nextRoosterAngle;
        rooster.vx = Math.cos(rooster.angle) * 90 * viewport.unit;
        rooster.vy = Math.sin(rooster.angle) * 90 * viewport.unit;
        rooster.state = 'flee';
        rooster.stateTimer = 0.7;
        rooster.zigPhase = randRange(0, TAU);
        rooster.zigDir = Math.random() < 0.5 ? -1 : 1;

        ufo.phase = 'exit';
        ufo.timer = 0;
        ufo.duration = 0.52;
        SoundFX.playUfoExit();
      }
    } else if (ufo.phase === 'exit') {
      const easeIn = t * t * (1.25 - 0.25 * t);
      const prevX = ufo.x;
      ufo.x = lerp(ufo.targetX, ufo.exitX, easeIn);
      ufo.y = lerp(ufo.targetY, ufo.exitY, easeIn);
      const vx = (ufo.x - prevX) / Math.max(dt, 0.001);
      ufo.tilt = clamp(vx * 0.0005, -0.30, 0.30);

      if (t >= 1) {
        ufo.active = false;
      }
    }
  }

  function updatePlayer(dt) {
    const u = viewport.unit;

    // Atualiza cooldown do botão PEGAR
    if (player.cooldownTimer > 0) {
      player.cooldownTimer = Math.max(0, player.cooldownTimer - dt);
      if (player.cooldownTimer === 0) {
        catchBtn.classList.remove('is-cooldown');
      }
    }

    if (player.grabVisualTimer > 0) {
      player.grabVisualTimer = Math.max(0, player.grabVisualTimer - dt);
    }

    // Vetor combinado de Joystick (proporcional em 360 graus) e Teclado
    let moveX = input.joyX;
    let moveY = input.joyY;

    const kbX = (input.keys.right ? 1 : 0) - (input.keys.left ? 1 : 0);
    const kbY = (input.keys.down ? 1 : 0) - (input.keys.up ? 1 : 0);

    if (kbX !== 0 || kbY !== 0) {
      const kbLen = Math.hypot(kbX, kbY);
      const normKbX = kbX / kbLen;
      const normKbY = kbY / kbLen;
      if (Math.hypot(moveX, moveY) < 0.1) {
        moveX = normKbX;
        moveY = normKbY;
      }
    }

    const moveMag = Math.min(1, Math.hypot(moveX, moveY));
    const baseSpeed = 232 * u;

    if (moveMag > 0.01) {
      const targetAngle = Math.atan2(moveY, moveX);
      player.angle = lerpAngle(player.angle, targetAngle, 1 - Math.exp(-16 * dt));
    }

    // Pequeno avanço ao apertar PEGAR
    if (player.lungeSpeed > 0) {
      player.lungeSpeed = Math.max(0, player.lungeSpeed - 980 * u * dt);
    }

    const targetVx = moveX * baseSpeed + Math.cos(player.angle) * player.lungeSpeed;
    const targetVy = moveY * baseSpeed + Math.sin(player.angle) * player.lungeSpeed;

    const accelFactor = 1 - Math.exp(-18 * dt);
    player.vx = lerp(player.vx, targetVx, accelFactor);
    player.vy = lerp(player.vy, targetVy, accelFactor);

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Limite físico nas cercas de madeira
    player.x = clamp(player.x, arena.minX + player.radius, arena.maxX - player.radius);
    player.y = clamp(player.y, arena.minY + player.radius, arena.maxY - player.radius);

    // Animação de passos e partículas de poeira ao correr
    const currentSpeed = Math.hypot(player.vx, player.vy);
    if (currentSpeed > 22 * u) {
      player.walkPhase += (currentSpeed / (32 * u)) * dt * 2.1;
      player.dustTimer -= dt * (currentSpeed / baseSpeed);
      if (player.dustTimer <= 0) {
        player.dustTimer = 0.085;
        const backX = player.x - Math.cos(player.angle) * (10 * u);
        const backY = player.y - Math.sin(player.angle) * (10 * u);
        spawnDust(backX, backY, 1, 0.75);
      }
    }

    // Janela curta ativa de captura durante o avanço
    if (player.grabActiveTimer > 0) {
      player.grabActiveTimer = Math.max(0, player.grabActiveTimer - dt);
      checkCaptureCollision();
    }
  }

  // IA do Galo: passeio/ciscar quando longe, fuga ágil com zigue-zague e desvio inteligente de cercas/cantos
  function updateRooster(dt) {
    if (!rooster.active) return;

    const u = viewport.unit;
    const dxFromPlayer = rooster.x - player.x;
    const dyFromPlayer = rooster.y - player.y;
    const distToPlayer = Math.hypot(dxFromPlayer, dyFromPlayer);

    // Escalonamento leve e justo de dificuldade conforme a pontuação sobe
    const difficulty = Math.min(score, 22) / 22; // 0.0 até 1.0
    const alertRadius = (158 + difficulty * 34) * u;
    const calmRadius = alertRadius + 46 * u;

    const fleeSpeed = (186 + difficulty * 36) * u; // Jogador tem 232*u + avanço de captura
    const wanderSpeed = 58 * u;

    if (distToPlayer < alertRadius) {
      rooster.state = 'flee';
    } else if (rooster.state === 'flee' && distToPlayer > calmRadius) {
      rooster.state = 'wander';
      rooster.stateTimer = randRange(0.9, 1.8);
      rooster.wanderTargetAngle = rooster.angle;
    }

    let desiredSpeed = 0;
    let desiredAngle = rooster.angle;

    if (rooster.state === 'flee') {
      desiredSpeed = fleeSpeed;
      rooster.zigPhase += dt * (7.2 + difficulty * 2.8);

      const zigOffset = Math.sin(rooster.zigPhase) * (0.48 + difficulty * 0.14) * rooster.zigDir;
      const lookahead = 66 * u;
      const wallMargin = 54 * u;

      // Avalia 16 direções ao redor do galo para fugir do jogador desviando de cercas e cantos sem travar
      let bestScore = -Infinity;
      let bestAngle = rooster.angle;
      const baseAwayAngle = Math.atan2(dyFromPlayer, dxFromPlayer) + zigOffset;

      for (let i = 0; i < 16; i++) {
        const candAngle = (i / 16) * TAU;
        const dirX = Math.cos(candAngle);
        const dirY = Math.sin(candAngle);

        const lx = rooster.x + dirX * lookahead;
        const ly = rooster.y + dirY * lookahead;

        // Penalidade progressiva ao se aproximar das 4 cercas
        let wallPenalty = 0;
        const dLeft = lx - arena.minX;
        const dRight = arena.maxX - lx;
        const dTop = ly - arena.minY;
        const dBottom = arena.maxY - ly;

        if (dLeft < wallMargin) wallPenalty += Math.pow((wallMargin - dLeft) / wallMargin, 2) * 230 * u;
        if (dRight < wallMargin) wallPenalty += Math.pow((wallMargin - dRight) / wallMargin, 2) * 230 * u;
        if (dTop < wallMargin) wallPenalty += Math.pow((wallMargin - dTop) / wallMargin, 2) * 230 * u;
        if (dBottom < wallMargin) wallPenalty += Math.pow((wallMargin - dBottom) / wallMargin, 2) * 230 * u;

        // Distância futura até o jogador (evita correr na direção do fazendeiro)
        const futurePlayerDist = Math.hypot(lx - player.x, ly - player.y);

        // Alinhamento com o ângulo de fuga em zigue-zague e continuidade de movimento
        const zigBonus = Math.cos(candAngle - baseAwayAngle) * 44 * u;
        const momentumBonus = Math.cos(candAngle - rooster.angle) * 34 * u;

        const totalScore = futurePlayerDist + zigBonus + momentumBonus - wallPenalty;
        if (totalScore > bestScore) {
          bestScore = totalScore;
          bestAngle = candAngle;
        }
      }

      desiredAngle = bestAngle;
    } else {
      // Passeio calmo pela roça com pausas curtas para ciscar
      rooster.stateTimer -= dt;
      if (rooster.stateTimer <= 0) {
        if (rooster.state === 'wander') {
          rooster.state = 'peck';
          rooster.stateTimer = randRange(0.55, 1.35);
          rooster.peckPhase = 0;
        } else {
          rooster.state = 'wander';
          rooster.stateTimer = randRange(1.1, 2.4);
          // Escolhe nova direção voltada para dentro do pasto se estiver perto da cerca
          const centerAngle = Math.atan2(
            arena.minY + arena.height * 0.5 - rooster.y,
            arena.minX + arena.width * 0.5 - rooster.x
          );
          const nearFence =
            rooster.x - arena.minX < 55 * u ||
            arena.maxX - rooster.x < 55 * u ||
            rooster.y - arena.minY < 55 * u ||
            arena.maxY - rooster.y < 55 * u;

          rooster.wanderTargetAngle = nearFence
            ? centerAngle + randRange(-0.8, 0.8)
            : randRange(-Math.PI, Math.PI);
        }
      }

      if (rooster.state === 'wander') {
        desiredSpeed = wanderSpeed;
        desiredAngle = rooster.wanderTargetAngle;

        // Se chegar perto da cerca durante o passeio, vira suavemente para o centro
        const margin = 42 * u;
        if (
          rooster.x < arena.minX + margin ||
          rooster.x > arena.maxX - margin ||
          rooster.y < arena.minY + margin ||
          rooster.y > arena.maxY - margin
        ) {
          rooster.wanderTargetAngle = Math.atan2(
            arena.minY + arena.height * 0.5 - rooster.y,
            arena.minX + arena.width * 0.5 - rooster.x
          );
          desiredAngle = rooster.wanderTargetAngle;
        }
      } else {
        // Ciscando o chão
        desiredSpeed = 0;
        const prevPeck = Math.floor(rooster.peckPhase / Math.PI);
        rooster.peckPhase += dt * 19;
        const currPeck = Math.floor(rooster.peckPhase / Math.PI);
        if (currPeck !== prevPeck && Math.random() < 0.45) {
          const beakX = rooster.x + Math.cos(rooster.angle) * 14 * u;
          const beakY = rooster.y + Math.sin(rooster.angle) * 14 * u;
          spawnDust(beakX, beakY, 1, 0.45);
        }
      }
    }

    const turnSpeed = rooster.state === 'flee' ? 12 + difficulty * 4 : 6;
    if (desiredSpeed > 0) {
      rooster.angle = lerpAngle(rooster.angle, desiredAngle, 1 - Math.exp(-turnSpeed * dt));
    }

    const targetVx = Math.cos(rooster.angle) * desiredSpeed;
    const targetVy = Math.sin(rooster.angle) * desiredSpeed;
    const accel = 1 - Math.exp(-14 * dt);

    rooster.vx = lerp(rooster.vx, targetVx, accel);
    rooster.vy = lerp(rooster.vy, targetVy, accel);

    rooster.x += rooster.vx * dt;
    rooster.y += rooster.vy * dt;

    // Limite físico da cerca
    rooster.x = clamp(rooster.x, arena.minX + rooster.radius, arena.maxX - rooster.radius);
    rooster.y = clamp(rooster.y, arena.minY + rooster.radius, arena.maxY - rooster.radius);

    const actualSpeed = Math.hypot(rooster.vx, rooster.vy);
    if (actualSpeed > 10 * u) {
      rooster.runPhase += (actualSpeed / (18 * u)) * dt * 1.9;
      if (rooster.state === 'flee' && Math.random() < dt * 11) {
        spawnDust(
          rooster.x - Math.cos(rooster.angle) * 8 * u,
          rooster.y - Math.sin(rooster.angle) * 8 * u,
          1,
          0.55
        );
      }
    }
  }

  function updateParticlesAndTexts(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }

      if (p.type === 'ring') {
        const t = p.life / p.maxLife;
        p.currentRadius = lerp(p.radius, p.maxRadius, 1 - Math.pow(1 - t, 2));
      } else {
        const drag = p.type === 'feather' ? Math.exp(-4.2 * dt) : Math.exp(-3.0 * dt);
        p.vx *= drag;
        p.vy *= drag;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.type === 'feather') {
          p.rot += p.vRot * dt;
        }
      }
    }

    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.life += dt;
      if (ft.life >= ft.maxLife) {
        floatingTexts.splice(i, 1);
        continue;
      }
      ft.y += ft.vy * dt;
      ft.vy *= Math.exp(-2.2 * dt);
    }
  }

  /* ------------------------------------------------------------------------
     10. RENDERIZAÇÃO PROCEDURAL NO CANVAS 2D (GALO, FAZENDEIRO, OVNI E EFEITOS)
     ------------------------------------------------------------------------ */
  function drawRoosterSprite(x, y, angle, runPhase, isFleeing, peckPhase, isPecking, scaleMultiplier = 1) {
    const u = viewport.unit * scaleMultiplier;

    ctx.save();
    ctx.translate(x, y);

    // Leve rebolado ao correr
    const waddle = Math.sin(runPhase) * (isFleeing ? 0.11 : 0.05);
    ctx.rotate(angle + waddle);

    // 1) Penas coloridas da cauda na parte traseira
    const tailSway = Math.sin(runPhase * 0.9) * 2.4 * u;
    const tailFeathers = [
      { color: '#1b6e53', ang: -0.45, len: 15 * u, w: 4.2 * u },
      { color: '#e89923', ang: -0.22, len: 17 * u, w: 4.4 * u },
      { color: '#c8372d', ang: 0.24, len: 16.5 * u, w: 4.4 * u },
      { color: '#1b6e53', ang: 0.46, len: 14.5 * u, w: 4.0 * u },
      { color: '#245947', ang: 0.0, len: 18.5 * u, w: 4.6 * u }
    ];

    tailFeathers.forEach((tf) => {
      ctx.save();
      ctx.translate(-8 * u, tailSway * 0.35);
      ctx.rotate(tf.ang + tailSway * 0.03);
      ctx.fillStyle = tf.color;
      ctx.strokeStyle = '#3d200d';
      ctx.lineWidth = 1.1 * u;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(-tf.len * 0.6, -tf.w, -tf.len, tf.w * 0.35);
      ctx.quadraticCurveTo(-tf.len * 0.45, tf.w * 1.1, 0, 0);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // 2) Asas laterais que balançam rápido quando o galo corre
    const wingFlap = isFleeing
      ? Math.abs(Math.sin(runPhase * 1.65)) * 0.58 + 0.12
      : Math.abs(Math.sin(runPhase * 0.9)) * 0.14;

    [-1, 1].forEach((side) => {
      ctx.save();
      ctx.translate(1 * u, side * 7.2 * u);
      ctx.rotate(side * wingFlap);
      ctx.fillStyle = '#b95724';
      ctx.strokeStyle = '#5c280e';
      ctx.lineWidth = 1.3 * u;
      ctx.beginPath();
      ctx.ellipse(-2 * u, side * 2.2 * u, 8.2 * u, 3.8 * u, side * 0.18, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Detalhe claro nas pontas das penas da asa
      ctx.fillStyle = '#e8a568';
      ctx.beginPath();
      ctx.ellipse(-5 * u, side * 2.4 * u, 3.4 * u, 1.7 * u, side * 0.18, 0, TAU);
      ctx.fill();
      ctx.restore();
    });

    // 3) Corpo roliço (dorso marrom-avermelhado + peito/pescoço branco-creme)
    ctx.fillStyle = '#a84b20';
    ctx.strokeStyle = '#4f240e';
    ctx.lineWidth = 1.6 * u;
    ctx.beginPath();
    ctx.ellipse(-0.5 * u, 0, 12.2 * u, 9.2 * u, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#fff6e5';
    ctx.beginPath();
    ctx.ellipse(3.2 * u, 0, 8.6 * u, 7.6 * u, 0, 0, TAU);
    ctx.fill();

    // 4) Cabeça, bico amarelo e crista vermelha (com movimento de ciscar)
    const peckOffset = isPecking ? Math.abs(Math.sin(peckPhase)) * 3.8 * u : 0;
    ctx.save();
    ctx.translate(8.5 * u + peckOffset, 0);

    // Bico amarelo pontudo
    ctx.fillStyle = '#fbbd23';
    ctx.strokeStyle = '#8c560b';
    ctx.lineWidth = 1.3 * u;
    ctx.beginPath();
    ctx.moveTo(4.5 * u, -3.1 * u);
    ctx.lineTo(12.2 * u, 0);
    ctx.lineTo(4.5 * u, 3.1 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Barbela vermelha discreta abaixo do bico
    ctx.fillStyle = '#d92323';
    ctx.beginPath();
    ctx.arc(5.2 * u, 2.8 * u, 2.1 * u, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(5.2 * u, -2.8 * u, 2.1 * u, 0, TAU);
    ctx.fill();

    // Cabeça branca-creme
    ctx.fillStyle = '#fff9ed';
    ctx.strokeStyle = '#5c3318';
    ctx.lineWidth = 1.4 * u;
    ctx.beginPath();
    ctx.arc(0, 0, 5.8 * u, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Olhinhos expressivos nas laterais
    ctx.fillStyle = '#1f130b';
    ctx.beginPath();
    ctx.arc(2.4 * u, -3.5 * u, 1.25 * u, 0, TAU);
    ctx.arc(2.4 * u, 3.5 * u, 1.25 * u, 0, TAU);
    ctx.fill();

    // Crista vermelha vibrante no topo da cabeça (contorno unificado + preenchimento limpo)
    const combJiggle = Math.sin(runPhase * 1.4) * 0.7 * u;
    const combLobes = [
      { x: -3.2 * u, y: combJiggle * 0.4, rx: 2.6 * u, ry: 2.1 * u },
      { x: 0, y: combJiggle * 0.7, rx: 3.1 * u, ry: 2.3 * u },
      { x: 3.0 * u, y: combJiggle * 0.4, rx: 2.4 * u, ry: 1.9 * u }
    ];

    ctx.fillStyle = '#7a0e0e';
    combLobes.forEach((lb) => {
      ctx.beginPath();
      ctx.ellipse(lb.x, lb.y, lb.rx + 1.0 * u, lb.ry + 1.0 * u, 0, 0, TAU);
      ctx.fill();
    });

    ctx.fillStyle = '#e62222';
    combLobes.forEach((lb) => {
      ctx.beginPath();
      ctx.ellipse(lb.x, lb.y, lb.rx, lb.ry, 0, 0, TAU);
      ctx.fill();
    });

    // Brilho da crista
    ctx.fillStyle = '#ff7373';
    ctx.beginPath();
    ctx.ellipse(0.2 * u, combJiggle * 0.7 - 0.5 * u, 2.2 * u, 0.9 * u, 0, 0, TAU);
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }

  function drawFarmer() {
    const u = viewport.unit;

    // 1) Arco visual rápido de alcance na frente do jogador ao apertar PEGAR
    if (player.grabVisualTimer > 0) {
      const progress = 1 - player.grabVisualTimer / 0.24;
      const alpha = (1 - progress) * 0.72;
      const arcRadius = lerp(22 * u, 46 * u, 1 - Math.pow(1 - progress, 2));

      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);

      const grad = ctx.createRadialGradient(8 * u, 0, 8 * u, 12 * u, 0, arcRadius + 10 * u);
      grad.addColorStop(0, `rgba(255, 244, 180, 0)`);
      grad.addColorStop(0.6, `rgba(255, 230, 115, ${alpha * 0.45})`);
      grad.addColorStop(1, `rgba(255, 250, 220, 0)`);

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(8 * u, 0, arcRadius + 8 * u, -1.15, 1.15);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 246, 200, ${alpha})`;
      ctx.lineWidth = (4.2 - progress * 2.2) * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(8 * u, 0, arcRadius, -0.95, 0.95);
      ctx.stroke();
      ctx.restore();
    }

    // 2) Sombra do fazendeiro no chão
    ctx.fillStyle = 'rgba(18, 36, 10, 0.28)';
    ctx.beginPath();
    ctx.ellipse(player.x + 2 * u, player.y + 4 * u, 18 * u, 16 * u, 0, 0, TAU);
    ctx.fill();

    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);

    const step = Math.sin(player.walkPhase);
    const grabReach = player.grabVisualTimer > 0
      ? Math.sin((player.grabVisualTimer / 0.24) * Math.PI) * 9.5 * u
      : 0;

    // 3) Botas animadas dando passos
    ctx.fillStyle = '#4e2c14';
    ctx.strokeStyle = '#291507';
    ctx.lineWidth = 1.3 * u;

    // Pé esquerdo e direito alternados
    ctx.beginPath();
    ctx.ellipse(step * 5.5 * u, -8.5 * u, 5.5 * u, 3.4 * u, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(-step * 5.5 * u, 8.5 * u, 5.5 * u, 3.4 * u, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // 4) Braços e mãos acompanhando a direção (e esticando ao tentar pegar o galo)
    const armSwing = step * 3.2 * u;
    [-1, 1].forEach((side) => {
      const forward = (side === -1 ? -armSwing : armSwing) + grabReach;
      const inward = grabReach > 0 ? -side * (grabReach * 0.25) : 0;

      // Manga da camisa
      ctx.fillStyle = '#2e6da1';
      ctx.strokeStyle = '#183f61';
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath();
      ctx.ellipse(4 * u + forward * 0.55, side * 13.2 * u + inward, 6.2 * u, 4.3 * u, side * -0.25, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Mão
      ctx.fillStyle = '#f0ba8a';
      ctx.strokeStyle = '#8c5830';
      ctx.lineWidth = 1.2 * u;
      ctx.beginPath();
      ctx.arc(9.2 * u + forward * 0.85, side * 11.8 * u + inward * 1.4, 3.5 * u, 0, TAU);
      ctx.fill();
      ctx.stroke();
    });

    // 5) Ombros / Camisa rústica do fazendeiro
    ctx.fillStyle = '#367cb5';
    ctx.strokeStyle = '#183f61';
    ctx.lineWidth = 1.8 * u;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11.5 * u, 16.2 * u, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Alças do macacão jeans nos ombros
    ctx.fillStyle = '#234e75';
    ctx.fillRect(-5 * u, -12 * u, 10 * u, 3.2 * u);
    ctx.fillRect(-5 * u, 8.8 * u, 10 * u, 3.2 * u);

    // 6) Chapéu de palha detalhado (visto de cima, com fita)
    const hatBob = Math.cos(player.walkPhase * 2) * 0.5 * u;
    ctx.save();
    ctx.translate(hatBob, 0);

    // Sombra suave da aba sobre os ombros
    ctx.fillStyle = 'rgba(28, 16, 6, 0.24)';
    ctx.beginPath();
    ctx.arc(-0.8 * u, 1.2 * u, 16.8 * u, 0, TAU);
    ctx.fill();

    // Aba larga de palha trançada
    const brimGrad = ctx.createRadialGradient(2 * u, -2 * u, 4 * u, 0, 0, 17 * u);
    brimGrad.addColorStop(0, '#f5d47e');
    brimGrad.addColorStop(0.72, '#e2b454');
    brimGrad.addColorStop(1, '#c79334');

    ctx.fillStyle = brimGrad;
    ctx.strokeStyle = '#7d5315';
    ctx.lineWidth = 1.7 * u;
    ctx.beginPath();
    ctx.ellipse(0, 0, 16.2 * u, 17.0 * u, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Textura circular e fibras radiais da palha na aba
    ctx.strokeStyle = 'rgba(138, 88, 22, 0.28)';
    ctx.lineWidth = 1 * u;
    ctx.beginPath();
    ctx.ellipse(0, 0, 13.0 * u, 13.7 * u, 0, 0, TAU);
    ctx.stroke();

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 9.5 * u, Math.sin(a) * 9.5 * u);
      ctx.lineTo(Math.cos(a) * 15.6 * u, Math.sin(a) * 16.2 * u);
      ctx.stroke();
    }

    // Pontinhas da fita do chapéu atrás
    ctx.fillStyle = '#b8291f';
    ctx.strokeStyle = '#6b130d';
    ctx.lineWidth = 1 * u;
    ctx.beginPath();
    ctx.moveTo(-8 * u, -2 * u);
    ctx.lineTo(-14.2 * u, -4.5 * u);
    ctx.lineTo(-12.8 * u, -1.2 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-8 * u, 2 * u);
    ctx.lineTo(-14.2 * u, 4.5 * u);
    ctx.lineTo(-12.8 * u, 1.2 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Fita vermelha rústica ao redor da copa
    ctx.fillStyle = '#c93024';
    ctx.strokeStyle = '#6e150e';
    ctx.lineWidth = 1.4 * u;
    ctx.beginPath();
    ctx.arc(0, 0, 9.8 * u, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Copa central de palha clara iluminada
    const crownGrad = ctx.createRadialGradient(2 * u, -2 * u, 1 * u, 0, 0, 8.2 * u);
    crownGrad.addColorStop(0, '#fff0b8');
    crownGrad.addColorStop(1, '#e6bc5c');

    ctx.fillStyle = crownGrad;
    ctx.strokeStyle = '#9c6a21';
    ctx.lineWidth = 1.1 * u;
    ctx.beginPath();
    ctx.arc(0, 0, 7.9 * u, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Detalhe trançado central da copa
    ctx.strokeStyle = 'rgba(156, 106, 33, 0.30)';
    ctx.lineWidth = 0.9 * u;
    ctx.beginPath();
    ctx.arc(0, 0, 4.2 * u, 0, TAU);
    ctx.stroke();

    ctx.restore();
    ctx.restore();
  }

  function drawUfoAndBeam() {
    if (!ufo.active) return;

    const u = viewport.unit;
    const hoverBob = Math.sin(perfTime * 7.5) * 3.5 * u;
    const altitude = 48 * u - hoverBob;

    const groundX = ufo.x;
    const groundY = ufo.y;
    const saucerX = ufo.x;
    const saucerY = ufo.y - altitude;

    // 1) Sombra do OVNI projetada no gramado
    ctx.fillStyle = 'rgba(12, 28, 12, 0.32)';
    ctx.beginPath();
    ctx.ellipse(groundX, groundY + 4 * u, 32 * u, 18 * u, 0, 0, TAU);
    ctx.fill();

    // 2) Feixe de luz verde/ciano e novo galo descendo (durante a fase 'beam')
    if (ufo.phase === 'beam') {
      const t = clamp(ufo.timer / ufo.duration, 0, 1);
      const beamAlpha = Math.sin(Math.min(1, t * 7) * (Math.PI * 0.5)) *
        (t > 0.88 ? (1 - t) / 0.12 : 1);

      // Luz projetada no chão
      const groundGlow = ctx.createRadialGradient(
        groundX,
        groundY,
        4 * u,
        groundX,
        groundY,
        42 * u
      );
      groundGlow.addColorStop(0, `rgba(140, 255, 224, ${0.65 * beamAlpha})`);
      groundGlow.addColorStop(0.55, `rgba(48, 242, 194, ${0.32 * beamAlpha})`);
      groundGlow.addColorStop(1, 'rgba(48, 242, 194, 0)');
      ctx.fillStyle = groundGlow;
      ctx.beginPath();
      ctx.ellipse(groundX, groundY, 42 * u, 26 * u, 0, 0, TAU);
      ctx.fill();

      // Cone do feixe de luz espacial
      const beamGrad = ctx.createLinearGradient(saucerX, saucerY + 6 * u, groundX, groundY);
      beamGrad.addColorStop(0, `rgba(130, 255, 232, ${0.58 * beamAlpha})`);
      beamGrad.addColorStop(0.6, `rgba(56, 245, 190, ${0.34 * beamAlpha})`);
      beamGrad.addColorStop(1, `rgba(90, 255, 208, ${0.14 * beamAlpha})`);

      ctx.fillStyle = beamGrad;
      ctx.beginPath();
      ctx.moveTo(saucerX - 13 * u, saucerY + 6 * u);
      ctx.lineTo(saucerX + 13 * u, saucerY + 6 * u);
      ctx.lineTo(groundX + 34 * u, groundY + 3 * u);
      ctx.lineTo(groundX - 34 * u, groundY + 3 * u);
      ctx.closePath();
      ctx.fill();

      // Anéis luminosos descendo pelo feixe
      ctx.strokeStyle = `rgba(190, 255, 240, ${0.55 * beamAlpha})`;
      ctx.lineWidth = 1.8 * u;
      for (let r = 0; r < 3; r++) {
        const ringP = ((perfTime * 2.2 + r / 3) % 1);
        const ry = lerp(saucerY + 10 * u, groundY, ringP);
        const rxRadius = lerp(13 * u, 32 * u, ringP);
        ctx.beginPath();
        ctx.ellipse(groundX, ry, rxRadius, rxRadius * 0.36, 0, 0, TAU);
        ctx.stroke();
      }

      // Novo galo descendo pelo feixe de luz
      const dp = ufo.roosterDropProgress;
      if (dp > 0) {
        const roosterY = lerp(saucerY + 10 * u, groundY, dp);
        const roosterScale = lerp(0.55, 1.0, dp);

        // Sombra do novo galo crescendo na grama conforme ele desce
        ctx.fillStyle = `rgba(15, 35, 12, ${0.28 * dp})`;
        ctx.beginPath();
        ctx.ellipse(groundX, groundY + 3 * u, 12 * u * dp, 9 * u * dp, 0, 0, TAU);
        ctx.fill();

        // Halo ciano suave ao redor do galo abduzido/lançado
        ctx.fillStyle = `rgba(130, 255, 224, ${(1 - dp * 0.5) * 0.38})`;
        ctx.beginPath();
        ctx.arc(groundX, roosterY, 18 * u * roosterScale, 0, TAU);
        ctx.fill();

        drawRoosterSprite(
          groundX,
          roosterY,
          ufo.nextRoosterAngle + (1 - dp) * 2.2,
          perfTime * 24,
          true,
          0,
          false,
          roosterScale
        );
      }
    }

    // 3) Disco Voador estilizado (disco metálico, luzes piscando e cúpula translúcida)
    ctx.save();
    ctx.translate(saucerX, saucerY);
    ctx.rotate(ufo.tilt);

    // Emissor inferior brilhante
    ctx.fillStyle = '#52ffd1';
    ctx.beginPath();
    ctx.ellipse(0, 7.5 * u, 13 * u, 5.5 * u, 0, 0, TAU);
    ctx.fill();

    // Corpo metálico principal do disco
    const hullGrad = ctx.createLinearGradient(0, -14 * u, 0, 12 * u);
    hullGrad.addColorStop(0, '#e3eef7');
    hullGrad.addColorStop(0.42, '#99aebf');
    hullGrad.addColorStop(0.75, '#627687');
    hullGrad.addColorStop(1, '#3d4c59');

    ctx.fillStyle = hullGrad;
    ctx.strokeStyle = '#26323d';
    ctx.lineWidth = 2 * u;
    ctx.beginPath();
    ctx.ellipse(0, 0, 35 * u, 16.5 * u, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Anel metálico interno
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.3 * u;
    ctx.beginPath();
    ctx.ellipse(0, -1.5 * u, 24 * u, 10 * u, 0, 0, TAU);
    ctx.stroke();

    // Luzes coloridas piscando em volta do disco
    const lightColors = ['#ff4d6d', '#ffd166', '#4dffb8', '#4cc9f0'];
    const numLights = 8;
    const spinOffset = perfTime * 5.5;
    for (let i = 0; i < numLights; i++) {
      const a = (i / numLights) * TAU + spinOffset;
      const lx = Math.cos(a) * 27.5 * u;
      const ly = Math.sin(a) * 11.2 * u + 0.5 * u;
      const blink = 0.55 + 0.45 * Math.sin(perfTime * 16 + i * 1.4);
      const col = lightColors[i % lightColors.length];

      ctx.save();
      ctx.globalAlpha = blink;
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 7 * u;
      ctx.beginPath();
      ctx.arc(lx, ly, 2.9 * u, 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    // Cúpula translúcida brilhante no topo
    const domeGrad = ctx.createRadialGradient(-4 * u, -10 * u, 2 * u, 0, -5 * u, 17 * u);
    domeGrad.addColorStop(0, 'rgba(225, 255, 250, 0.95)');
    domeGrad.addColorStop(0.55, 'rgba(86, 236, 216, 0.78)');
    domeGrad.addColorStop(1, 'rgba(25, 148, 168, 0.85)');

    ctx.fillStyle = domeGrad;
    ctx.strokeStyle = '#d4fff9';
    ctx.lineWidth = 1.4 * u;
    ctx.beginPath();
    ctx.ellipse(0, -5.5 * u, 16.5 * u, 11 * u, 0, Math.PI, TAU);
    ctx.quadraticCurveTo(0, -1 * u, -16.5 * u, -5.5 * u);
    ctx.fill();
    ctx.stroke();

    // Reflexo de vidro na cúpula
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.ellipse(-5.5 * u, -10 * u, 5.2 * u, 2.3 * u, -0.35, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  function drawParticlesAndFloatingTexts() {
    const u = viewport.unit;

    particles.forEach((p) => {
      const t = p.life / p.maxLife;
      const fade = 1 - t;

      if (p.type === 'dust') {
        ctx.fillStyle = p.color;
        ctx.globalAlpha = p.alpha * fade;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.7 + t * 0.7), 0, TAU);
        ctx.fill();
        ctx.globalAlpha = 1;
      } else if (p.type === 'feather') {
        ctx.save();
        ctx.globalAlpha = clamp(fade * 1.25, 0, 1);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.strokeStyle = 'rgba(65, 32, 12, 0.55)';
        ctx.lineWidth = 0.9 * u;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.length * 0.5, p.width * 0.5, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (p.type === 'spark') {
        ctx.save();
        ctx.globalAlpha = fade;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * fade, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else if (p.type === 'ring') {
        ctx.save();
        ctx.globalAlpha = fade * 0.85;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3.2 * u * fade;
        ctx.beginPath();
        ctx.ellipse(p.x, p.y, p.currentRadius, p.currentRadius * 0.65, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();
      }
    });

    // Textos flutuantes ("+1 GALO PEGO!")
    floatingTexts.forEach((ft) => {
      const t = ft.life / ft.maxLife;
      const alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
      const popScale = t < 0.16 ? lerp(0.65, 1.12, t / 0.16) : lerp(1.12, 1.0, Math.min(1, (t - 0.16) / 0.2));

      ctx.save();
      ctx.translate(ft.x, ft.y);
      ctx.scale(popScale, popScale);
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.font = `900 ${Math.round(20 * u)}px "Trebuchet MS", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.lineWidth = 4.5 * u;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#3d1e08';
      ctx.strokeText(ft.text, 0, 0);

      ctx.fillStyle = '#ffe45e';
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    });
  }

  function renderFrame() {
    // 1) Terreno de roça e cercas pré-renderizados em alta nitidez
    ctx.drawImage(groundCache, 0, 0, viewport.width, viewport.height);

    // 2) Partículas rasteiras de poeira
    // (desenhadas junto ao conjunto de partículas, mantendo o galo e o fazendeiro nítidos)
    if (rooster.active) {
      // Sombra do galo no chão
      const u = viewport.unit;
      ctx.fillStyle = 'rgba(18, 36, 10, 0.26)';
      ctx.beginPath();
      ctx.ellipse(rooster.x + 1.5 * u, rooster.y + 3.5 * u, 12 * u, 9.5 * u, 0, 0, TAU);
      ctx.fill();

      drawRoosterSprite(
        rooster.x,
        rooster.y,
        rooster.angle,
        rooster.runPhase,
        rooster.state === 'flee',
        rooster.peckPhase,
        rooster.state === 'peck',
        1
      );
    }

    // 3) Personagem do jogador (fazendeiro)
    drawFarmer();

    // 4) OVNI e feixe de luz espacial (sobrevoando a roça)
    drawUfoAndBeam();

    // 5) Penas, poeira, anéis luminosos e texto flutuante
    drawParticlesAndFloatingTexts();
  }

  /* ------------------------------------------------------------------------
     11. LOOP PRINCIPAL COM requestAnimationFrame E DELTA-TIME (60/90/120Hz)
     ------------------------------------------------------------------------ */
  let gameRunning = false;
  let lastFrameTime = 0;
  let perfTime = 0;

  function gameLoop(timestamp) {
    if (!gameRunning) return;

    if (!lastFrameTime) {
      lastFrameTime = timestamp;
    }

    // Delta-time limitado a 50ms para manter física estável em qualquer taxa de atualização
    const dt = clamp((timestamp - lastFrameTime) / 1000, 0, 0.05);
    lastFrameTime = timestamp;
    perfTime += dt;

    updatePlayer(dt);
    updateRooster(dt);
    updateUfo(dt);
    updateParticlesAndTexts(dt);

    renderFrame();

    requestAnimationFrame(gameLoop);
  }

  /* ------------------------------------------------------------------------
     12. INICIALIZAÇÃO DAS TELAS E BOTÕES DE INTERFACE
     ------------------------------------------------------------------------ */
  function startGame() {
    if (gameRunning) return;
    SoundFX.unlock();
    SoundFX.playWoodClick();

    startScreen.classList.add('hidden');
    gameScreen.classList.remove('hidden');

    score = 0;
    updateScoreUI(false);

    arenaInitialized = false;
    resizeAndReposition();

    // Posiciona o fazendeiro no centro da roça
    player.x = arena.minX + arena.width * 0.5;
    player.y = arena.minY + arena.height * 0.58;
    player.vx = 0;
    player.vy = 0;
    player.angle = -Math.PI * 0.5;
    player.cooldownTimer = 0;
    player.grabActiveTimer = 0;
    player.grabVisualTimer = 0;
    player.lungeSpeed = 0;

    particles.length = 0;
    floatingTexts.length = 0;
    ufo.active = false;

    spawnInitialRooster();

    if (!gameRunning) {
      gameRunning = true;
      lastFrameTime = 0;
      requestAnimationFrame(gameLoop);
    }
  }

  // Desbloqueio antecipado no primeiro toque do botão COMEÇAR para máxima compatibilidade no iOS Safari
  startBtn.addEventListener('pointerdown', () => {
    SoundFX.unlock();
  });
  startBtn.addEventListener('pointerup', (e) => {
    const r = startBtn.getBoundingClientRect();
    if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
      startGame();
    }
  });
  startBtn.addEventListener('touchstart', () => {
    SoundFX.unlock();
  }, { passive: true });
  startBtn.addEventListener('click', startGame);

  // Botão de som com resposta imediata em toque multi-touch e teclado
  muteBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    SoundFX.toggleMute();
  });
  muteBtn.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      SoundFX.toggleMute();
    }
  });

  // Inicializa recorde salvo ao carregar a página
  loadSavedData();
})();
