/* ==========================================================================
   PEGUE O GALO - MOTOR 2D, ESPECIAIS, RECORDE EM TEMPO REAL, ET E EL NIÑO
   ========================================================================== */

(() => {
  'use strict';

  /* ------------------------------------------------------------------------
     CONFIGURAÇÃO DO RANK ONLINE EM TEMPO REAL (FIREBASE REALTIME DATABASE)
     ------------------------------------------------------------------------
     Cole abaixo a URL do seu Firebase Realtime Database (plano gratuito), ex:
     const FIREBASE_DB_URL = 'https://pegue-o-galo-default-rtdb.firebaseio.com';
     Enquanto estiver vazio (''), o jogo usa o armazenamento local do aparelho.
     ------------------------------------------------------------------------ */
  const FIREBASE_DB_URL = 'https://pegue-o-galo-default-rtdb.firebaseio.com';

  /* ------------------------------------------------------------------------
     1. REFERÊNCIAS DO DOM, PERSONAGENS E RECORDE/RANK EM TEMPO REAL
     ------------------------------------------------------------------------ */
  const startScreen = document.getElementById('startScreen');
  const gameScreen = document.getElementById('gameScreen');
  const playerNameInput = document.getElementById('playerNameInput');
  const nameErrorMsg = document.getElementById('nameErrorMsg');
  const charMiguelBtn = document.getElementById('charMiguelBtn');
  const charJoseBtn = document.getElementById('charJoseBtn');
  const rankListEl = document.getElementById('rankList');
  const rankSyncStatusEl = document.getElementById('rankSyncStatus');
  const adminBtn = document.getElementById('adminBtn');
  const adminModal = document.getElementById('adminModal');
  const adminLoginForm = document.getElementById('adminLoginForm');
  const adminUserInput = document.getElementById('adminUserInput');
  const adminPassInput = document.getElementById('adminPassInput');
  const adminErrorMsg = document.getElementById('adminErrorMsg');
  const adminCancelBtn = document.getElementById('adminCancelBtn');
  const adminLoginSubmit = document.getElementById('adminLoginSubmit');
  const startBtn = document.getElementById('startBtn');
  const backMenuBtn = document.getElementById('backMenuBtn');
  const muteBtn = document.getElementById('muteBtn');
  const iconSoundOn = document.getElementById('iconSoundOn');
  const iconSoundOff = document.getElementById('iconSoundOff');
  const activeFarmerDisplay = document.getElementById('activeFarmerDisplay');
  const scoreDisplay = document.getElementById('scoreDisplay');
  const highScoreDisplay = document.getElementById('highScoreDisplay');
  const recordHolderNameEl = document.getElementById('recordHolderNameEl');
  const recordCountEl = document.getElementById('recordCountEl');
  const menuHighScore = document.getElementById('menuHighScore');
  const elNinoBanner = document.getElementById('elNinoBanner');
  const radioAlertBanner = document.getElementById('radioAlertBanner');
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const joystickZone = document.getElementById('joystickZone');
  const joystickBase = joystickZone.querySelector('.joystick-base');
  const joystickKnob = joystickKnobEl();
  const catchBtn = document.getElementById('catchBtn');
  const specialBtn = document.getElementById('specialBtn');
  const specialBtnLabel = document.getElementById('specialBtnLabel');
  const specialBtnTimer = document.getElementById('specialBtnTimer');

  function joystickKnobEl() {
    return document.getElementById('joystickKnob');
  }

  const STORAGE_KEY_RECORD = 'pegueOGalo_highScore';
  const STORAGE_KEY_RECORD_HOLDER = 'pegueOGalo_recordHolder';
  const STORAGE_KEY_MUTE = 'pegueOGalo_muted';
  const STORAGE_KEY_RANK = 'pegueOGalo_ranking';
  const STORAGE_KEY_NAME = 'pegueOGalo_playerName';
  const STORAGE_KEY_CHAR = 'pegueOGalo_selectedChar';

  const CHARACTERS = {
    miguel: {
      id: 'miguel',
      name: 'Sr Miguel',
      specialShort: 'CORRER',
      specialCallout: 'CORRIDA RÁPIDA!'
    },
    jose: {
      id: 'jose',
      name: 'Sr José',
      specialShort: 'PULINHO',
      specialCallout: 'PULINHO RÁPIDO!'
    }
  };

  let score = 0;
  let highScore = 0;
  let recordHolderName = '';
  let currentPlayerName = '';
  let selectedCharId = 'miguel';
  let rankingData = [];
  let isAdminMode = false;

  const ADMIN_DIGEST = '111029148-653359040';

  function computeAdminDigest(user, pass) {
    const s = `pg_salt_v2::${user.toLowerCase()}::${pass}`;
    let a = 17;
    let b = 31;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      a = (a * 131 + c) % 1000000007;
      b = (b * 257 + c) % 1000000009;
    }
    return `${a}-${b}`;
  }

  function formatGalos(count) {
    return `${count} ${count === 1 ? 'galo' : 'galos'}`;
  }

  function toPlayerKey(name) {
    const clean = (name || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '');
    return clean || 'jogador';
  }

  function sortRanking(list) {
    list.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }

  // Sincronização em tempo real do Rank Global via Firebase Realtime Database (REST + SSE)
  const CloudRank = (() => {
    const baseUrl = (FIREBASE_DB_URL || '').trim().replace(/\/+$/, '');
    const enabled = /^https?:\/\/.+/i.test(baseUrl);
    let eventSource = null;
    let pollTimer = null;
    let sseConnected = false;
    const cloudMap = {};

    function setBadge(online) {
      if (!rankSyncStatusEl) return;
      rankSyncStatusEl.classList.toggle('is-online', online);
      rankSyncStatusEl.classList.toggle('is-local', !online);
      rankSyncStatusEl.textContent = online ? 'Ao vivo' : 'Local';
      rankSyncStatusEl.title = online
        ? 'Rank global sincronizado em tempo real'
        : 'Rank local (configure FIREBASE_DB_URL no script.js para rank global)';
    }

    function applyCloudMapToLocalRank() {
      const merged = [];
      Object.keys(cloudMap).forEach((k) => {
        const item = cloudMap[k];
        if (item && typeof item.name === 'string' && typeof item.score === 'number') {
          merged.push({
            name: item.name.trim().slice(0, 14),
            char: CHARACTERS[item.char] ? item.char : 'miguel',
            score: Math.max(0, Math.floor(item.score)),
            updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : 0
          });
        }
      });

      sortRanking(merged);
      rankingData = merged.slice(0, 25);

      const prevHolder = recordHolderName;
      const prevHigh = highScore;

      if (rankingData.length > 0 && rankingData[0].score > 0) {
        highScore = rankingData[0].score;
        recordHolderName = rankingData[0].name;
      } else {
        highScore = 0;
        recordHolderName = '';
      }

      const leaderChanged =
        highScore !== prevHigh ||
        (recordHolderName || '').toLowerCase() !== (prevHolder || '').toLowerCase();

      saveRankingAndRecord();
      renderRankList();
      updateScoreUI(false, leaderChanged);
    }

    function applyFirebaseSnapshot(path, data) {
      if (path === '/' || !path) {
        Object.keys(cloudMap).forEach((k) => delete cloudMap[k]);
        if (data && typeof data === 'object') {
          Object.keys(data).forEach((k) => {
            if (data[k]) cloudMap[k] = data[k];
          });
        }
      } else {
        const key = path.replace(/^\/+/, '').split('/')[0];
        if (!key) return;
        if (data === null) {
          delete cloudMap[key];
        } else if (typeof data === 'object') {
          cloudMap[key] = data;
        }
      }
      applyCloudMapToLocalRank();
    }

    async function migrateLocalPlayersToCloud(localSnapshot) {
      if (!enabled || !localSnapshot || localSnapshot.length === 0) return;
      for (let i = 0; i < localSnapshot.length; i++) {
        const item = localSnapshot[i];
        if (!item || !item.name) continue;
        const key = toPlayerKey(item.name);
        const remote = cloudMap[key];
        // Envia apenas jogadores locais que ainda não estão na nuvem ou têm pontuação maior
        if (!remote || typeof remote.score !== 'number' || item.score > remote.score) {
          await pushPlayerEntry(item);
        }
      }
    }

    async function fetchOnce() {
      if (!enabled) return;
      try {
        const resp = await fetch(`${baseUrl}/ranking.json`, { cache: 'no-store' });
        if (!resp.ok) return;
        const data = await resp.json();
        setBadge(true);
        applyFirebaseSnapshot('/', data);
      } catch (_) {
        if (!sseConnected) setBadge(false);
      }
    }

    function startRealtimeStream() {
      if (!enabled) {
        setBadge(false);
        return;
      }

      // Captura os jogadores antigos do localStorage antes de sincronizar com a nuvem
      const initialLocalPlayers = rankingData.slice();
      fetchOnce().then(() => {
        migrateLocalPlayersToCloud(initialLocalPlayers);
      });

      if (typeof window.EventSource === 'function') {
        try {
          eventSource = new EventSource(`${baseUrl}/ranking.json`);

          eventSource.addEventListener('put', (ev) => {
            sseConnected = true;
            setBadge(true);
            try {
              const payload = JSON.parse(ev.data);
              applyFirebaseSnapshot(payload.path, payload.data);
            } catch (_) {}
          });

          eventSource.addEventListener('patch', (ev) => {
            sseConnected = true;
            setBadge(true);
            try {
              const payload = JSON.parse(ev.data);
              if (payload.data && typeof payload.data === 'object') {
                Object.keys(payload.data).forEach((k) => {
                  const fullPath = payload.path === '/' ? `/${k}` : payload.path;
                  applyFirebaseSnapshot(fullPath, payload.data[k]);
                });
              }
            } catch (_) {}
          });

          eventSource.onerror = () => {
            sseConnected = false;
          };
        } catch (_) {
          sseConnected = false;
        }
      }

      // Fallback automático a cada 5s caso o stream SSE seja interrompido em rede móvel
      pollTimer = setInterval(() => {
        if (document.visibilityState === 'visible' && !sseConnected) {
          fetchOnce();
        }
      }, 5000);
    }

    async function pushPlayerEntry(entry) {
      if (!enabled || !entry || !entry.name) return;
      const key = toPlayerKey(entry.name);
      const existing = cloudMap[key];

      // Nunca sobrescreve um recorde maior do mesmo jogador na nuvem
      if (existing && typeof existing.score === 'number' && existing.score > entry.score) {
        return;
      }

      const payload = {
        name: entry.name,
        char: entry.char,
        score: entry.score,
        updatedAt: entry.updatedAt || Date.now()
      };

      cloudMap[key] = payload;

      try {
        const resp = await fetch(`${baseUrl}/ranking/${encodeURIComponent(key)}.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
        if (resp.ok) {
          setBadge(true);
        }
      } catch (_) {}
    }

    async function deletePlayerEntry(playerName) {
      const key = toPlayerKey(playerName);
      delete cloudMap[key];
      if (!enabled) return;

      try {
        await fetch(`${baseUrl}/ranking/${encodeURIComponent(key)}.json`, {
          method: 'DELETE'
        });
      } catch (_) {}
    }

    return {
      isEnabled: () => enabled,
      start: startRealtimeStream,
      pushPlayerEntry,
      deletePlayerEntry
    };
  })();

  function loadSavedData() {
    try {
      const savedScore = localStorage.getItem(STORAGE_KEY_RECORD);
      if (savedScore !== null) {
        const parsed = parseInt(savedScore, 10);
        if (!Number.isNaN(parsed) && parsed >= 0) {
          highScore = parsed;
        }
      }

      const savedHolder = localStorage.getItem(STORAGE_KEY_RECORD_HOLDER);
      if (savedHolder) {
        recordHolderName = savedHolder.trim().slice(0, 14);
      }

      const savedName = localStorage.getItem(STORAGE_KEY_NAME);
      if (savedName) {
        currentPlayerName = savedName.slice(0, 14);
        playerNameInput.value = currentPlayerName;
      }

      const savedChar = localStorage.getItem(STORAGE_KEY_CHAR);
      if (savedChar && CHARACTERS[savedChar]) {
        selectedCharId = savedChar;
      }

      const savedRank = localStorage.getItem(STORAGE_KEY_RANK);
      if (savedRank) {
        const parsedRank = JSON.parse(savedRank);
        if (Array.isArray(parsedRank)) {
          rankingData = parsedRank
            .filter((item) => item && typeof item.name === 'string' && typeof item.score === 'number')
            .map((item) => ({
              name: item.name.trim().slice(0, 14),
              char: CHARACTERS[item.char] ? item.char : 'miguel',
              score: Math.max(0, Math.floor(item.score)),
              updatedAt: typeof item.updatedAt === 'number' ? item.updatedAt : 0
            }))
            .filter((item) => item.name.length > 0);
        }
      }
    } catch (_) {
      // Ambientes com armazenamento restrito continuam funcionando normalmente
    }

    sortRanking(rankingData);

    // Garante que o recorde esteja sempre vinculado a um jogador real com nome (migração limpa de versões anteriores)
    if (rankingData.length > 0 && rankingData[0].score > 0) {
      highScore = rankingData[0].score;
      recordHolderName = rankingData[0].name;
    } else if (!recordHolderName) {
      highScore = 0;
    }

    selectCharacter(selectedCharId, false);
    updateScoreUI(false, false);
    renderRankList();
  }

  function saveRankingAndRecord() {
    try {
      localStorage.setItem(STORAGE_KEY_RECORD, String(highScore));
      localStorage.setItem(STORAGE_KEY_RECORD_HOLDER, recordHolderName);
      localStorage.setItem(STORAGE_KEY_RANK, JSON.stringify(rankingData));
    } catch (_) {}
  }

  function recordPlayerScoreInRank(playerName, charId, currentScore) {
    const cleanName = (playerName || '').trim().slice(0, 14);
    if (!cleanName) return;

    const now = Date.now();
    const playerKey = toPlayerKey(cleanName);
    const existingIdx = rankingData.findIndex((item) => toPlayerKey(item.name) === playerKey);

    if (existingIdx >= 0) {
      if (currentScore > rankingData[existingIdx].score) {
        rankingData[existingIdx].name = cleanName;
        rankingData[existingIdx].score = currentScore;
        rankingData[existingIdx].char = charId;
        rankingData[existingIdx].updatedAt = now;
      } else if (currentScore === rankingData[existingIdx].score) {
        rankingData[existingIdx].name = cleanName;
        rankingData[existingIdx].char = charId;
      }
    } else {
      rankingData.push({
        name: cleanName,
        char: charId,
        score: currentScore,
        updatedAt: now
      });
    }

    sortRanking(rankingData);
    if (rankingData.length > 25) {
      rankingData.length = 25;
    }

    if (rankingData.length > 0 && rankingData[0].score > highScore) {
      highScore = rankingData[0].score;
      recordHolderName = rankingData[0].name;
    }

    saveRankingAndRecord();
    renderRankList();

    // Envia para o Rank Global em tempo real (se Firebase estiver configurado)
    const savedEntry = rankingData.find((item) => toPlayerKey(item.name) === playerKey);
    if (savedEntry) {
      CloudRank.pushPlayerEntry(savedEntry);
    }
  }

  function renderRankList() {
    rankListEl.innerHTML = '';

    if (rankingData.length === 0) {
      const emptyLi = document.createElement('li');
      emptyLi.className = 'rank-empty';
      emptyLi.textContent = 'Nenhum registro ainda. Digite seu nome e inaugure o Rank da Roça!';
      rankListEl.appendChild(emptyLi);
      return;
    }

    const activeNorm = currentPlayerName.trim().toLowerCase();
    const medals = ['\uD83E\uDD47', '\uD83E\uDD48', '\uD83E\uDD49'];

    rankingData.slice(0, 15).forEach((entry, index) => {
      const li = document.createElement('li');
      li.className = 'rank-row';
      if (index === 0) li.classList.add('is-top1');
      if (activeNorm && entry.name.toLowerCase() === activeNorm) {
        li.classList.add('is-current');
      }

      const posSpan = document.createElement('span');
      posSpan.className = 'rank-pos';
      posSpan.textContent = index < 3 ? medals[index] : `${index + 1}º`;

      const infoDiv = document.createElement('div');
      infoDiv.className = 'rank-player-info';

      const nameSpan = document.createElement('span');
      nameSpan.className = 'rank-name';
      nameSpan.textContent = entry.name;

      const charSpan = document.createElement('span');
      charSpan.className = 'rank-char-badge';
      const dotSpan = document.createElement('span');
      dotSpan.className = `rank-char-dot ${entry.char === 'jose' ? 'is-jose' : 'is-miguel'}`;
      const charText = document.createElement('span');
      charText.textContent = CHARACTERS[entry.char] ? CHARACTERS[entry.char].name : 'Sr Miguel';
      charSpan.appendChild(dotSpan);
      charSpan.appendChild(charText);

      infoDiv.appendChild(nameSpan);
      infoDiv.appendChild(charSpan);

      const scoreSpan = document.createElement('span');
      scoreSpan.className = 'rank-score';
      scoreSpan.textContent = formatGalos(entry.score);

      li.appendChild(posSpan);
      li.appendChild(infoDiv);
      li.appendChild(scoreSpan);

      if (isAdminMode) {
        const removeBtn = document.createElement('button');
        removeBtn.type = 'button';
        removeBtn.className = 'rank-remove-btn';
        removeBtn.textContent = '\u2715';
        removeBtn.title = `Remover ${entry.name} do Rank`;
        removeBtn.setAttribute('aria-label', `Remover ${entry.name} do Rank`);
        removeBtn.addEventListener('click', () => removePlayerFromRank(entry));
        li.appendChild(removeBtn);
      }

      rankListEl.appendChild(li);
    });
  }

  function removePlayerFromRank(entry) {
    if (!isAdminMode || !entry || !entry.name) return;
    const confirmed = window.confirm(`Remover "${entry.name}" (${formatGalos(entry.score)}) do Rank da Roça?`);
    if (!confirmed) return;

    const keyToRemove = toPlayerKey(entry.name);
    rankingData = rankingData.filter((item) => toPlayerKey(item.name) !== keyToRemove);
    sortRanking(rankingData);

    // Recalcula o recordista atual após remover o jogador
    if (rankingData.length > 0 && rankingData[0].score > 0) {
      highScore = rankingData[0].score;
      recordHolderName = rankingData[0].name;
    } else {
      highScore = 0;
      recordHolderName = '';
    }

    saveRankingAndRecord();
    CloudRank.deletePlayerEntry(entry.name);
    SoundFX.unlock();
    SoundFX.playWoodClick();
    renderRankList();
    updateScoreUI(false, false);
  }

  function setAdminMode(active) {
    isAdminMode = Boolean(active);
    adminBtn.classList.toggle('is-admin-on', isAdminMode);
    adminBtn.textContent = isAdminMode ? '\uD83D\uDD13 Sair Admin' : '\uD83D\uDD12 Admin';
    renderRankList();
  }

  function openAdminModal() {
    if (isAdminMode) {
      SoundFX.unlock();
      SoundFX.playWoodClick();
      setAdminMode(false);
      return;
    }
    adminErrorMsg.classList.add('hidden');
    adminUserInput.value = '';
    adminPassInput.value = '';
    adminModal.classList.remove('hidden');
    setTimeout(() => adminUserInput.focus(), 40);
  }

  function closeAdminModal() {
    adminModal.classList.add('hidden');
    adminErrorMsg.classList.add('hidden');
  }

  function submitAdminLogin() {
    const user = adminUserInput.value.trim();
    const pass = adminPassInput.value.trim();

    if (computeAdminDigest(user, pass) === ADMIN_DIGEST) {
      SoundFX.unlock();
      SoundFX.playWoodClick();
      closeAdminModal();
      setAdminMode(true);
    } else {
      SoundFX.unlock();
      SoundFX.playErrorKnock();
      adminErrorMsg.classList.remove('hidden');
      adminPassInput.value = '';
      adminPassInput.focus();
    }
  }

  function selectCharacter(charId, playSound = true) {
    if (!CHARACTERS[charId]) return;
    selectedCharId = charId;

    const isMiguel = charId === 'miguel';
    charMiguelBtn.classList.toggle('is-selected', isMiguel);
    charMiguelBtn.setAttribute('aria-checked', isMiguel ? 'true' : 'false');
    charJoseBtn.classList.toggle('is-selected', !isMiguel);
    charJoseBtn.setAttribute('aria-checked', !isMiguel ? 'true' : 'false');

    activeFarmerDisplay.textContent = CHARACTERS[charId].name;
    specialBtnLabel.textContent = CHARACTERS[charId].specialShort;

    try {
      localStorage.setItem(STORAGE_KEY_CHAR, charId);
    } catch (_) {}

    if (playSound) {
      SoundFX.unlock();
      SoundFX.playWoodClick();
    }
  }

  function triggerPopAnimation(el) {
    el.classList.remove('pop');
    void el.offsetWidth;
    el.classList.add('pop');
    setTimeout(() => el.classList.remove('pop'), 260);
  }

  function updateScoreUI(animateScore = false, animateRecord = false) {
    scoreDisplay.textContent = `Pontos: ${score}`;

    // Exibe o nome da última pessoa que mais pegou galos e a quantidade ex: "Matheus" "33 galos"
    if (highScore > 0 && recordHolderName) {
      recordHolderNameEl.textContent = recordHolderName;
      recordCountEl.textContent = formatGalos(highScore);
      menuHighScore.textContent = `${recordHolderName} • ${formatGalos(highScore)}`;
    } else {
      const fallbackHolder = currentPlayerName || '---';
      recordHolderNameEl.textContent = fallbackHolder;
      recordCountEl.textContent = '0 galos';
      menuHighScore.textContent = '0 galos';
    }

    if (animateScore) {
      triggerPopAnimation(scoreDisplay);
    }
    if (animateRecord) {
      triggerPopAnimation(highScoreDisplay);
    }
  }

  /* ------------------------------------------------------------------------
     2. ÁUDIO PROCEDURAL (WEB AUDIO API) COMPATÍVEL COM iOS SAFARI
     ------------------------------------------------------------------------ */
  const SoundFX = (() => {
    let audioCtx = null;
    let masterGain = null;
    let noiseBuffer = null;
    let rainSource = null;
    let rainGain = null;
    let muted = false;
    let htmlAudioUnlocked = false;
    let silentHtmlAudio = null;

    // Micro WAV silencioso (44 bytes + 1 amostra) para forçar sessão Playback no iOS mesmo no modo silencioso
    const SILENT_WAV_URI =
      'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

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

    function enableIosPlaybackSession() {
      // iOS 17+ Safari AudioSession API: permite som de jogo mesmo com a chave lateral no silencioso
      try {
        if (navigator.audioSession && navigator.audioSession.type !== 'playback') {
          navigator.audioSession.type = 'playback';
        }
      } catch (_) {}

      // Fallback para iOS 13-16 e WebViews: reproduz um micro WAV silencioso via elemento <audio playsinline>
      if (!htmlAudioUnlocked) {
        try {
          if (!silentHtmlAudio) {
            silentHtmlAudio = document.createElement('audio');
            silentHtmlAudio.setAttribute('playsinline', '');
            silentHtmlAudio.setAttribute('webkit-playsinline', '');
            silentHtmlAudio.preload = 'auto';
            silentHtmlAudio.src = SILENT_WAV_URI;
            silentHtmlAudio.volume = 0.01;
          }
          const playPromise = silentHtmlAudio.play();
          if (playPromise && typeof playPromise.then === 'function') {
            playPromise
              .then(() => {
                htmlAudioUnlocked = true;
              })
              .catch(() => {});
          } else {
            htmlAudioUnlocked = true;
          }
        } catch (_) {}
      }
    }

    function ensureContext() {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return null;

      if (!audioCtx) {
        audioCtx = new AudioContextClass();
        masterGain = audioCtx.createGain();
        masterGain.gain.value = muted ? 0 : 0.78;
        masterGain.connect(audioCtx.destination);

        const sampleRate = audioCtx.sampleRate || 44100;
        const length = Math.floor(sampleRate * 1.6);
        noiseBuffer = audioCtx.createBuffer(1, length, sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      }
      return audioCtx;
    }

    function getReadyContext() {
      const c = ensureContext();
      if (!c || muted) return null;
      if (c.state !== 'running') {
        try {
          c.resume().catch(() => {});
        } catch (_) {}
      }
      return c;
    }

    function unlock() {
      enableIosPlaybackSession();

      const c = ensureContext();
      if (!c) return;

      if (c.state !== 'running') {
        try {
          const p = c.resume();
          if (p && typeof p.catch === 'function') p.catch(() => {});
        } catch (_) {}
      }

      try {
        const sr = c.sampleRate || 44100;
        const silent = c.createBuffer(1, 1, sr);
        const src = c.createBufferSource();
        src.buffer = silent;
        src.connect(c.destination);
        if (typeof src.start === 'function') {
          src.start(0);
        } else if (typeof src.noteOn === 'function') {
          src.noteOn(0);
        }
      } catch (_) {}
    }

    // Desbloqueio global em touchend/click/pointerup/touchstart exigido pelo WebKit no iOS
    const handleGlobalUnlock = () => {
      unlock();
    };
    document.addEventListener('touchend', handleGlobalUnlock, { capture: true, passive: true });
    document.addEventListener('pointerup', handleGlobalUnlock, { capture: true, passive: true });
    document.addEventListener('click', handleGlobalUnlock, { capture: true, passive: true });
    document.addEventListener('touchstart', handleGlobalUnlock, { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && audioCtx && audioCtx.state !== 'running') {
        try { audioCtx.resume().catch(() => {}); } catch (_) {}
      }
    });

    function setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      syncMuteUI();
      try {
        localStorage.setItem(STORAGE_KEY_MUTE, muted ? '1' : '0');
      } catch (_) {}

      if (audioCtx && masterGain) {
        const now = audioCtx.currentTime;
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(muted ? 0 : 0.78, now, 0.015);
      }

      if (muted && 'speechSynthesis' in window) {
        try { window.speechSynthesis.cancel(); } catch (_) {}
      }
    }

    function toggleMute() {
      unlock();
      setMuted(!muted);
      if (!muted) {
        playWoodClick();
      }
    }

    function playWoodClick() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;

      const notes = [
        { t: 0, f1: 270, f2: 145, dur: 0.07 },
        { t: 0.048, f1: 410, f2: 250, dur: 0.08 }
      ];

      notes.forEach((n) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.f1, now + n.t);
        osc.frequency.exponentialRampToValueAtTime(n.f2, now + n.t + n.dur);

        gain.gain.setValueAtTime(0.001, now + n.t);
        gain.gain.linearRampToValueAtTime(0.35, now + n.t + 0.006);
        gain.gain.exponentialRampToValueAtTime(0.001, now + n.t + n.dur);

        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(now + n.t);
        osc.stop(now + n.t + n.dur + 0.01);
      });
    }

    function playErrorKnock() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(155, now);
      osc.frequency.exponentialRampToValueAtTime(95, now + 0.14);
      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.16);
    }

    function playWhoosh() {
      const c = getReadyContext();
      if (!c || !noiseBuffer) return;
      const now = c.currentTime + 0.005;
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
      gain.gain.linearRampToValueAtTime(0.34, now + 0.028);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      noise.start(now);
      noise.stop(now + dur + 0.02);
    }

    // Som do Especial do Sr Miguel: Disparada / Corrida Rápida
    function playMiguelSprint() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;

      // Subida energética turbo + sopro de vento
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(220, now);
      osc.frequency.exponentialRampToValueAtTime(660, now + 0.22);

      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, now);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.24, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.26);

      if (noiseBuffer) {
        const noise = c.createBufferSource();
        noise.buffer = noiseBuffer;
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 1.6;
        bp.frequency.setValueAtTime(420, now);
        bp.frequency.exponentialRampToValueAtTime(1350, now + 0.28);

        const nGain = c.createGain();
        nGain.gain.setValueAtTime(0.001, now);
        nGain.gain.linearRampToValueAtTime(0.26, now + 0.05);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.30);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(masterGain);
        noise.start(now);
        noise.stop(now + 0.32);
      }
    }

    // Som do Especial do Sr José: Pulinho Rápido ("boing!" leve e alegre a cada salto)
    function playJoseHop(stepIndex = 0) {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;

      const baseFreqs = [310, 360, 410];
      const f0 = baseFreqs[stepIndex % baseFreqs.length];
      const osc = c.createOscillator();
      const gain = c.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.72, now + 0.11);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.14);
    }

    // Fanfarra extra quando alguém bate o recorde de outra pessoa ao vivo
    function playNewRecordFanfare() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;
      const notes = [587.33, 739.99, 880, 1174.66];
      notes.forEach((f, idx) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        const t0 = now + 0.12 + idx * 0.07;
        const dur = idx === 3 ? 0.34 : 0.12;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);
        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.22, t0 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      });
    }

    function playRoosterCaught() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;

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
        gain.gain.linearRampToValueAtTime(0.30, t0 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + s.dur);

        osc.connect(gain);
        gain.connect(formant);
        osc.start(t0);
        osc.stop(t0 + s.dur + 0.02);
      });

      const chimeNotes = [523.25, 659.25, 783.99, 1046.5];
      chimeNotes.forEach((freq, i) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        const t0 = now + i * 0.065;
        const dur = i === 3 ? 0.28 : 0.13;

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t0);

        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.19, t0 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + dur);

        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(t0);
        osc.stop(t0 + dur + 0.02);
      });
    }

    function playAlienPeek() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;

      [0, 0.09].forEach((offset, i) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'sine';
        const base = i === 0 ? 520 : 740;
        osc.frequency.setValueAtTime(base, now + offset);
        osc.frequency.exponentialRampToValueAtTime(base * 1.35, now + offset + 0.07);

        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(0.18, now + offset + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.08);

        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(now + offset);
        osc.stop(now + offset + 0.09);
      });
    }

    function playSlimeThrow() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(680, now + 0.07);
      osc.frequency.exponentialRampToValueAtTime(220, now + 0.18);

      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.19);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.2);
    }

    function playSlimeSplat() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;

      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(78, now + 0.22);

      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(620, now);
      lp.frequency.exponentialRampToValueAtTime(160, now + 0.22);

      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.25);
    }

    // Barulho de rádio + voz "ETS ATACAR!" quando o jogador pega o ET da lateral
    function playAlienRadioAttack() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;

      // 1) Chiado de rádio (squelch de abertura e fechamento)
      if (noiseBuffer) {
        [0, 0.85].forEach((offset) => {
          const noise = c.createBufferSource();
          noise.buffer = noiseBuffer;
          const bp = c.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(2100, now + offset);
          bp.Q.value = 3.2;

          const nGain = c.createGain();
          nGain.gain.setValueAtTime(0.001, now + offset);
          nGain.gain.linearRampToValueAtTime(0.26, now + offset + 0.02);
          nGain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);

          noise.connect(bp);
          bp.connect(nGain);
          nGain.connect(masterGain);
          noise.start(now + offset);
          noise.stop(now + offset + 0.16);
        });
      }

      // 2) Bipes de rádio comunicador ("BIP-BIP!")
      const beeps = [
        { t: 0.04, f: 1180, dur: 0.065 },
        { t: 0.12, f: 1560, dur: 0.085 },
        { t: 0.82, f: 1020, dur: 0.07 }
      ];
      beeps.forEach((b) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(b.f, now + b.t);
        gain.gain.setValueAtTime(0.001, now + b.t);
        gain.gain.linearRampToValueAtTime(0.14, now + b.t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.001, now + b.t + b.dur);
        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(now + b.t);
        osc.stop(now + b.t + b.dur + 0.01);
      });

      // 3) Voz de rádio falando "ETs atacar!" (via Web Speech API quando disponível)
      if ('speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance('E T s, atacar!');
          utter.lang = 'pt-BR';
          utter.pitch = 1.45;
          utter.rate = 1.22;
          utter.volume = 0.95;
          setTimeout(() => {
            if (!muted) {
              try { window.speechSynthesis.speak(utter); } catch (_) {}
            }
          }, 95);
        } catch (_) {}
      }
    }

    // Disparo rápido da metralhadora de gosma
    function playMinigunSlimeShot() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520 + Math.random() * 140, now);
      osc.frequency.exponentialRampToValueAtTime(170, now + 0.065);

      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.08);
    }

    // Som pegajoso de paralisia por gosma
    function playParalyzeZap() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(360, now);
      osc.frequency.exponentialRampToValueAtTime(92, now + 0.24);

      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.28);
    }

    function playThunder() {
      const c = getReadyContext();
      if (!c || !noiseBuffer) return;
      const now = c.currentTime + 0.005;
      const dur = 1.1;

      const noise = c.createBufferSource();
      noise.buffer = noiseBuffer;

      const lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(240, now);
      lp.frequency.exponentialRampToValueAtTime(75, now + dur);

      const gain = c.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      noise.connect(lp);
      lp.connect(gain);
      gain.connect(masterGain);
      noise.start(now);
      noise.stop(now + dur + 0.05);
    }

    function setRainIntensity(level) {
      const clamped = clamp(level, 0, 1);
      if (clamped <= 0.005 && !audioCtx) return;
      const c = ensureContext();
      if (!c || !noiseBuffer) return;

      if (clamped > 0.01 && !rainSource) {
        rainSource = c.createBufferSource();
        rainSource.buffer = noiseBuffer;
        rainSource.loop = true;

        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 1100;
        bp.Q.value = 0.7;

        rainGain = c.createGain();
        rainGain.gain.value = 0.0001;

        rainSource.connect(bp);
        bp.connect(rainGain);
        rainGain.connect(masterGain);
        rainSource.start(0);
      }

      if (rainGain) {
        const now = c.currentTime;
        const target = clamped * 0.085;
        rainGain.gain.setTargetAtTime(target, now, 0.08);

        if (clamped <= 0.005 && rainSource) {
          try {
            rainSource.stop(now + 0.25);
          } catch (_) {}
          rainSource = null;
          rainGain = null;
        }
      }
    }

    function playUfoEnter() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;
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

    function playUfoBeam() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;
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

    function playUfoExit() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;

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
      playErrorKnock,
      playWhoosh,
      playMiguelSprint,
      playJoseHop,
      playNewRecordFanfare,
      playRoosterCaught,
      playAlienPeek,
      playSlimeThrow,
      playSlimeSplat,
      playAlienRadioAttack,
      playMinigunSlimeShot,
      playParalyzeZap,
      playThunder,
      setRainIntensity,
      playUfoEnter,
      playUfoBeam,
      playUfoExit
    };
  })();

  /* ------------------------------------------------------------------------
     3. UTILITÁRIOS MATEMÁTICOS E GERADOR PSEUDO-ALEATÓRIO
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

  function createSeededRandom(seed) {
    let s = seed >>> 0;
    return () => {
      s += 0x6D2B79F5;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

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

  /* ------------------------------------------------------------------------
     4. SAFE-AREA, DIMENSIONAMENTO DO CANVAS E CENÁRIO RICO DA ROÇA EM CACHE
     ------------------------------------------------------------------------ */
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

  const arena = {
    fenceLeft: 20,
    fenceRight: 300,
    fenceTop: 20,
    fenceBottom: 500,
    minX: 32,
    maxX: 288,
    minY: 36,
    maxY: 488,
    width: 256,
    height: 452
  };

  const farmDecor = (() => {
    const rng = createSeededRandom(20261212);

    const grassPatches = [];
    for (let i = 0; i < 22; i++) {
      grassPatches.push({
        nx: rng(),
        ny: rng(),
        rx: 0.08 + rng() * 0.14,
        ry: 0.06 + rng() * 0.12,
        rot: rng() * Math.PI,
        light: rng() > 0.44
      });
    }

    const dirtPatches = [];
    const dirtCenters = [
      [0.24, 0.30],
      [0.75, 0.26],
      [0.50, 0.50],
      [0.23, 0.72],
      [0.76, 0.70],
      [0.49, 0.22],
      [0.53, 0.80]
    ];
    dirtCenters.forEach(([cx, cy]) => {
      const lobes = [];
      const lobeCount = 6 + Math.floor(rng() * 3);
      for (let i = 0; i < lobeCount; i++) {
        const ang = (i / lobeCount) * TAU + (rng() - 0.5) * 0.45;
        const dist = 0.22 + rng() * 0.42;
        lobes.push({ ang, dist, r: 0.48 + rng() * 0.36 });
      }
      const pebbles = [];
      for (let p = 0; p < 8; p++) {
        pebbles.push({
          ox: (rng() - 0.5) * 1.1,
          oy: (rng() - 0.5) * 1.1,
          size: 1.3 + rng() * 2.0,
          corn: p < 3,
          dark: rng() > 0.45
        });
      }
      dirtPatches.push({
        nx: cx + (rng() - 0.5) * 0.05,
        ny: cy + (rng() - 0.5) * 0.05,
        scaleX: 35 + rng() * 22,
        scaleY: 26 + rng() * 18,
        lobes,
        pebbles
      });
    });

    const steppingStones = [];
    for (let i = 0; i < 8; i++) {
      steppingStones.push({
        t: (i + 0.5) / 8,
        rot: (rng() - 0.5) * 0.35
      });
    }

    const tufts = [];
    for (let i = 0; i < 58; i++) {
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
    for (let i = 0; i < 32; i++) {
      flowers.push({
        nx: 0.07 + rng() * 0.86,
        ny: 0.07 + rng() * 0.86,
        color: flowerColors[Math.floor(rng() * flowerColors.length)],
        petals: rng() > 0.3 ? 5 : 4,
        rot: rng() * TAU,
        scale: 0.8 + rng() * 0.48
      });
    }

    const sunflowers = [
      { corner: 'bl', ox: 26, oy: -18, scale: 1.0 },
      { corner: 'bl', ox: 42, oy: -12, scale: 0.85 },
      { corner: 'br', ox: -26, oy: -18, scale: 1.0 },
      { corner: 'br', ox: -42, oy: -13, scale: 0.82 },
      { corner: 'tr', ox: -54, oy: 16, scale: 0.9 }
    ];

    return { grassPatches, dirtPatches, steppingStones, tufts, flowers, sunflowers };
  })();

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

    const bgGrad = groundCtx.createRadialGradient(
      w * 0.46,
      h * 0.38,
      20,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.82
    );
    bgGrad.addColorStop(0, '#6bb441');
    bgGrad.addColorStop(0.55, '#559932');
    bgGrad.addColorStop(1, '#3f7823');
    groundCtx.fillStyle = bgGrad;
    groundCtx.fillRect(0, 0, w, h);

    groundCtx.save();
    groundCtx.fillStyle = 'rgba(255, 246, 195, 0.036)';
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

    farmDecor.grassPatches.forEach((gp) => {
      groundCtx.save();
      groundCtx.translate(gp.nx * w, gp.ny * h);
      groundCtx.rotate(gp.rot);
      groundCtx.fillStyle = gp.light
        ? 'rgba(144, 218, 82, 0.16)'
        : 'rgba(42, 96, 20, 0.14)';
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

    // Trilha curva de terra batida
    groundCtx.save();
    groundCtx.lineCap = 'round';
    groundCtx.strokeStyle = 'rgba(136, 91, 46, 0.35)';
    groundCtx.lineWidth = 32 * u;
    groundCtx.beginPath();
    groundCtx.moveTo(fL + fW * 0.18, fT + 22 * u);
    groundCtx.bezierCurveTo(
      fL + fW * 0.65, fT + fH * 0.28,
      fL + fW * 0.32, fT + fH * 0.68,
      fL + fW * 0.80, fB - 22 * u
    );
    groundCtx.stroke();

    groundCtx.strokeStyle = 'rgba(188, 136, 82, 0.48)';
    groundCtx.lineWidth = 22 * u;
    groundCtx.stroke();

    farmDecor.steppingStones.forEach((st) => {
      const t = st.t;
      const it = 1 - t;
      const p0x = fL + fW * 0.18, p0y = fT + 22 * u;
      const p1x = fL + fW * 0.65, p1y = fT + fH * 0.28;
      const p2x = fL + fW * 0.32, p2y = fT + fH * 0.68;
      const p3x = fL + fW * 0.80, p3y = fB - 22 * u;
      const sx = it * it * it * p0x + 3 * it * it * t * p1x + 3 * it * t * t * p2x + t * t * t * p3x;
      const sy = it * it * it * p0y + 3 * it * it * t * p1y + 3 * it * t * t * p2y + t * t * t * p3y;

      groundCtx.save();
      groundCtx.translate(sx, sy);
      groundCtx.rotate(st.rot);
      groundCtx.fillStyle = 'rgba(150, 128, 106, 0.38)';
      groundCtx.beginPath();
      groundCtx.ellipse(0, 0, 7 * u, 4 * u, 0, 0, TAU);
      groundCtx.fill();
      groundCtx.restore();
    });
    groundCtx.restore();

    // Manchas de terra batida com milho e pedrinhas
    farmDecor.dirtPatches.forEach((dp) => {
      const cx = fL + 28 * u + dp.nx * Math.max(20, fW - 56 * u);
      const cy = fT + 28 * u + dp.ny * Math.max(20, fH - 56 * u);
      const sx = dp.scaleX * u;
      const sy = dp.scaleY * u;

      groundCtx.fillStyle = 'rgba(132, 89, 46, 0.42)';
      dp.lobes.forEach((lobe) => {
        const lx = cx + Math.cos(lobe.ang) * sx * lobe.dist;
        const ly = cy + Math.sin(lobe.ang) * sy * lobe.dist;
        groundCtx.beginPath();
        groundCtx.ellipse(lx, ly, sx * lobe.r * 0.68, sy * lobe.r * 0.68, lobe.ang, 0, TAU);
        groundCtx.fill();
      });

      groundCtx.fillStyle = '#b6814c';
      dp.lobes.forEach((lobe) => {
        const lx = cx + Math.cos(lobe.ang) * sx * lobe.dist * 0.9;
        const ly = cy + Math.sin(lobe.ang) * sy * lobe.dist * 0.9;
        groundCtx.beginPath();
        groundCtx.ellipse(lx, ly, sx * lobe.r * 0.58, sy * lobe.r * 0.58, lobe.ang, 0, TAU);
        groundCtx.fill();
      });

      groundCtx.fillStyle = 'rgba(214, 169, 115, 0.55)';
      groundCtx.beginPath();
      groundCtx.ellipse(cx, cy, sx * 0.45, sy * 0.42, 0.2, 0, TAU);
      groundCtx.fill();

      dp.pebbles.forEach((pb) => {
        if (pb.corn) {
          groundCtx.fillStyle = '#ffd23f';
        } else {
          groundCtx.fillStyle = pb.dark
            ? 'rgba(105, 68, 34, 0.55)'
            : 'rgba(232, 198, 152, 0.62)';
        }
        groundCtx.beginPath();
        groundCtx.arc(
          cx + pb.ox * sx * 0.55,
          cy + pb.oy * sy * 0.55,
          (pb.corn ? 1.8 : pb.size) * u,
          0,
          TAU
        );
        groundCtx.fill();
      });
    });

    // Tufos e flores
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

    farmDecor.flowers.forEach((fl) => {
      const fx = fL + 22 * u + fl.nx * Math.max(10, fW - 44 * u);
      const fy = fT + 22 * u + fl.ny * Math.max(10, fH - 44 * u);
      const r = 2.5 * fl.scale * u;

      groundCtx.save();
      groundCtx.translate(fx, fy);
      groundCtx.rotate(fl.rot);

      groundCtx.fillStyle = fl.color;
      for (let p = 0; p < fl.petals; p++) {
        const a = (p / fl.petals) * TAU;
        groundCtx.beginPath();
        groundCtx.arc(Math.cos(a) * r * 1.05, Math.sin(a) * r * 1.05, r * 0.78, 0, TAU);
        groundCtx.fill();
      }

      groundCtx.fillStyle = fl.color === '#ffe055' ? '#d97218' : '#f5be22';
      groundCtx.beginPath();
      groundCtx.arc(0, 0, r * 0.62, 0, TAU);
      groundCtx.fill();
      groundCtx.restore();
    });

    drawFarmCornerProps(groundCtx, fL, fT, fR, fB, u);
    drawWoodenFences(groundCtx, fL, fT, fR, fB, u);
  }

  function drawFarmCornerProps(g, fL, fT, fR, fB, u) {
    const coopX = fL + 28 * u;
    const coopY = fT + 26 * u;
    g.save();
    g.translate(coopX, coopY);
    g.fillStyle = 'rgba(20, 38, 10, 0.28)';
    g.beginPath();
    g.ellipse(3 * u, 6 * u, 24 * u, 15 * u, 0, 0, TAU);
    g.fill();

    g.strokeStyle = '#e5bd56';
    g.lineWidth = 2 * u;
    for (let i = -3; i <= 3; i++) {
      g.beginPath();
      g.moveTo(i * 4 * u, 6 * u);
      g.lineTo(i * 5.2 * u, 13 * u);
      g.stroke();
    }

    const roofGrad = g.createLinearGradient(0, -14 * u, 0, 12 * u);
    roofGrad.addColorStop(0, '#c44530');
    roofGrad.addColorStop(0.5, '#9e3322');
    roofGrad.addColorStop(1, '#782315');
    g.fillStyle = roofGrad;
    g.strokeStyle = '#4a170d';
    g.lineWidth = 1.8 * u;
    g.beginPath();
    g.roundRect(-20 * u, -12 * u, 40 * u, 22 * u, 4 * u);
    g.fill();
    g.stroke();

    g.fillStyle = '#e06b53';
    g.fillRect(-19 * u, -2 * u, 38 * u, 3.5 * u);
    g.restore();

    const hayX = fR - 28 * u;
    const hayY = fT + 24 * u;
    [
      { dx: 0, dy: 0, r: 12.5 * u },
      { dx: -17 * u, dy: 5 * u, r: 10.5 * u }
    ].forEach((b) => {
      const bx = hayX + b.dx;
      const by = hayY + b.dy;
      g.fillStyle = 'rgba(22, 40, 10, 0.26)';
      g.beginPath();
      g.arc(bx + 2 * u, by + 3.5 * u, b.r, 0, TAU);
      g.fill();

      const hGrad = g.createRadialGradient(bx - 3 * u, by - 3 * u, 2 * u, bx, by, b.r);
      hGrad.addColorStop(0, '#fae07f');
      hGrad.addColorStop(0.7, '#dfb148');
      hGrad.addColorStop(1, '#b88928');
      g.fillStyle = hGrad;
      g.strokeStyle = '#7d5914';
      g.lineWidth = 1.5 * u;
      g.beginPath();
      g.arc(bx, by, b.r, 0, TAU);
      g.fill();
      g.stroke();

      g.strokeStyle = 'rgba(130, 88, 20, 0.38)';
      g.lineWidth = 1 * u;
      g.beginPath();
      g.arc(bx, by, b.r * 0.55, 0.3, Math.PI * 1.7);
      g.stroke();
    });

    const troughX = fL + 72 * u;
    const troughY = fT + 18 * u;
    if (fR - fL > 240 * u) {
      g.save();
      g.translate(troughX, troughY);
      g.fillStyle = 'rgba(18, 36, 8, 0.25)';
      g.beginPath();
      g.roundRect(-16 * u, -5 * u, 34 * u, 15 * u, 4 * u);
      g.fill();

      g.fillStyle = '#6e411e';
      g.strokeStyle = '#3d200b';
      g.lineWidth = 1.5 * u;
      g.beginPath();
      g.roundRect(-17 * u, -7 * u, 34 * u, 14 * u, 4 * u);
      g.fill();
      g.stroke();

      g.fillStyle = '#5ec8f2';
      g.beginPath();
      g.roundRect(-14 * u, -4.5 * u, 28 * u, 9 * u, 2.5 * u);
      g.fill();

      g.fillStyle = 'rgba(255, 255, 255, 0.45)';
      g.fillRect(-10 * u, -2.5 * u, 12 * u, 2 * u);
      g.restore();
    }

    farmDecor.sunflowers.forEach((sf) => {
      let sx = fL;
      let sy = fB;
      if (sf.corner === 'br') { sx = fR; sy = fB; }
      if (sf.corner === 'tr') { sx = fR; sy = fT; }
      sx += sf.ox * u;
      sy += sf.oy * u;
      const r = 6.2 * sf.scale * u;

      g.save();
      g.translate(sx, sy);
      g.fillStyle = '#2f6e1c';
      g.beginPath();
      g.ellipse(-4 * u, 3 * u, 5 * u, 2.6 * u, -0.4, 0, TAU);
      g.ellipse(4 * u, 3 * u, 5 * u, 2.6 * u, 0.4, 0, TAU);
      g.fill();

      g.fillStyle = '#ffc826';
      for (let p = 0; p < 10; p++) {
        const a = (p / 10) * TAU;
        g.beginPath();
        g.ellipse(Math.cos(a) * r * 0.85, Math.sin(a) * r * 0.85, r * 0.55, r * 0.28, a, 0, TAU);
        g.fill();
      }
      g.fillStyle = '#5c3314';
      g.beginPath();
      g.arc(0, 0, r * 0.52, 0, TAU);
      g.fill();
      g.restore();
    });
  }

  function drawFenceRail(g, x, y, w, h, horizontal, u) {
    g.fillStyle = 'rgba(22, 42, 10, 0.30)';
    g.beginPath();
    g.roundRect(x + 3 * u, y + 4 * u, w, h, 3 * u);
    g.fill();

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
    g.fillStyle = 'rgba(18, 34, 8, 0.34)';
    g.beginPath();
    g.arc(cx + 3 * u, cy + 4 * u, radius * 1.05, 0, TAU);
    g.fill();

    g.fillStyle = '#5c3416';
    g.strokeStyle = '#3b1f0a';
    g.lineWidth = 1.6 * u;
    g.beginPath();
    g.arc(cx, cy, radius, 0, TAU);
    g.fill();
    g.stroke();

    g.fillStyle = '#c48d56';
    g.beginPath();
    g.arc(cx, cy - 0.6 * u, radius * 0.72, 0, TAU);
    g.fill();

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

    drawFenceRail(g, fL, fT - railThick * 0.5, fW, railThick, true, u);
    drawFenceRail(g, fL, fB - railThick * 0.5, fW, railThick, true, u);
    drawFenceRail(g, fL - railThick * 0.5, fT, railThick, fH, false, u);
    drawFenceRail(g, fR - railThick * 0.5, fT, railThick, fH, false, u);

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
     5. ENTIDADES DO JOGO: FAZENDEIRO (COM ESPECIAL), GALO, OVNI, ET E CHUVA
     ------------------------------------------------------------------------ */
  const CATCH_COOLDOWN = 0.35;
  const SPECIAL_DURATION = 2.45;
  const SPECIAL_COOLDOWN = 6.5;

  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    facingX: 1,
    radius: 17,
    walkPhase: 0,
    dustTimer: 0,
    cooldownTimer: 0,
    grabActiveTimer: 0,
    grabVisualTimer: 0,
    lungeSpeed: 0,
    slowTimer: 0,
    slimeDripTimer: 0,
    stunTimer: 0,
    stunGraceTimer: 0,
    // Estado da habilidade especial (Sr Miguel: Correr Rápido | Sr José: Pulinho Rápido)
    specialActiveTimer: 0,
    specialCooldownTimer: 0,
    specialHopPhase: 0,
    specialHopOffset: 0,
    trailTimer: 0,
    trailHistory: []
  };

  const rooster = {
    active: false,
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    facingX: 1,
    radius: 13,
    state: 'wander',
    stateTimer: 1.0,
    wanderTargetAngle: 0,
    runPhase: 0,
    peckPhase: 0,
    zigPhase: 0,
    zigDir: 1
  };

  const ufo = {
    active: false,
    phase: 'enter',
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

  // ET fixo na lateral jogando gosmas para provocar captura acidental
  const alien = {
    active: false,
    respawnCooldown: 3.5,
    side: -1,
    phase: 'enter', // 'enter' | 'fixed'
    timer: 0,
    duration: 0.7,
    throwCooldown: 3.6,
    windupTimer: 0,
    x: 0,
    y: 0,
    hiddenX: 0,
    peekX: 0,
    radius: 16
  };

  // Emboscada surpresa: vários ETs com metralhadoras de gosma após pegar o ET da lateral
  const alienAmbush = {
    active: false,
    phase: 'enter', // 'enter' | 'attack' | 'exit'
    timer: 0,
    duration: 0.55,
    bannerTimer: 0,
    squad: []
  };

  const slimeBalls = [];
  const slimeBullets = [];
  const slimePuddles = [];

  const weather = {
    state: 'sunny',
    timer: 16.0,
    intensity: 0,
    bannerTimer: 0,
    lightningAlpha: 0,
    drops: [],
    ripples: []
  };

  const butterflies = [];
  const particles = [];
  const floatingTexts = [];

  function initButterflies() {
    butterflies.length = 0;
    const colors = ['#ffe566', '#ffffff', '#9be8ff'];
    for (let i = 0; i < 3; i++) {
      butterflies.push({
        x: randRange(arena.minX + 30, arena.maxX - 30),
        y: randRange(arena.minY + 30, arena.maxY - 30),
        angle: randRange(0, TAU),
        phase: randRange(0, TAU),
        color: colors[i % colors.length]
      });
    }
  }

  /* ------------------------------------------------------------------------
     6. REDIMENSIONAMENTO E ROTAÇÃO AUTOMÁTICA EM TEMPO REAL
     ------------------------------------------------------------------------ */
  let arenaInitialized = false;

  function resizeAndReposition() {
    const rect = canvas.getBoundingClientRect();
    const newW = Math.max(240, Math.round(rect.width || window.innerWidth));
    const newH = Math.max(240, Math.round(rect.height || window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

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

    const innerMarginX = 14 * u;
    const innerMarginTop = 22 * u;
    const innerMarginBottom = 12 * u;

    arena.minX = arena.fenceLeft + innerMarginX;
    arena.maxX = arena.fenceRight - innerMarginX;
    arena.minY = arena.fenceTop + innerMarginTop;
    arena.maxY = arena.fenceBottom - innerMarginBottom;
    arena.width = Math.max(80, arena.maxX - arena.minX);
    arena.height = Math.max(80, arena.maxY - arena.minY);

    player.radius = 16.5 * u;
    rooster.radius = 13 * u;

    renderGroundCache();

    if (arenaInitialized && prevW > 0 && prevH > 0) {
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
        ufo.targetX = clamp(remapX(ufo.targetX), arena.minX + ufoSafePad, arena.maxX - ufoSafePad);
        ufo.targetY = clamp(remapY(ufo.targetY), arena.minY + ufoSafePad, arena.maxY - ufoSafePad);
        if (ufo.phase === 'beam') {
          ufo.x = ufo.targetX;
          ufo.y = ufo.targetY;
        } else {
          ufo.x = clamp(ufo.x, -120 * u, newW + 120 * u);
          ufo.y = clamp(ufo.y, -120 * u, newH + 120 * u);
        }
      }

      if (alien.active) {
        alien.y = clamp(remapY(alien.y), arena.minY + 42 * u, arena.maxY - 42 * u);
        alien.hiddenX = alien.side === -1 ? -42 * u : newW + 42 * u;
        alien.peekX = alien.side === -1 ? arena.fenceLeft + 18 * u : arena.fenceRight - 18 * u;
        alien.x = alien.phase === 'fixed' ? alien.peekX : clamp(alien.x, -50 * u, newW + 50 * u);
        alien.radius = 16 * u;
      }

      if (alienAmbush.active) {
        alienAmbush.squad.forEach((et) => {
          et.y = clamp(remapY(et.y), arena.minY + 38 * u, arena.maxY - 38 * u);
          et.hiddenX = et.side === -1 ? -46 * u : newW + 46 * u;
          et.peekX = et.side === -1 ? arena.fenceLeft + 14 * u : arena.fenceRight - 14 * u;
          if (alienAmbush.phase === 'attack') {
            et.x = et.peekX;
          }
        });
      }

      slimePuddles.forEach((sp) => {
        sp.x = clamp(remapX(sp.x), arena.minX + 15 * u, arena.maxX - 15 * u);
        sp.y = clamp(remapY(sp.y), arena.minY + 15 * u, arena.maxY - 15 * u);
      });

      slimeBalls.forEach((sb) => {
        sb.targetX = clamp(remapX(sb.targetX), arena.minX + 15 * u, arena.maxX - 15 * u);
        sb.targetY = clamp(remapY(sb.targetY), arena.minY + 15 * u, arena.maxY - 15 * u);
      });
    }

    arenaInitialized = true;
  }

  let resizeTimeoutA = null;
  let resizeTimeoutB = null;

  function handleViewportChange() {
    resizeAndReposition();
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
     7. CONTROLES MULTI-TOUCH (JOYSTICK + PEGAR + ESPECIAL) E TECLADO
     ------------------------------------------------------------------------ */
  const input = {
    joyPointerId: null,
    joyX: 0,
    joyY: 0,
    catchPointers: new Set(),
    specialPointers: new Set(),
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

  // Botão PEGAR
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

  // Botão ESPECIAL (independente do polegar do joystick e do botão PEGAR)
  specialBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    SoundFX.unlock();

    input.specialPointers.add(e.pointerId);
    specialBtn.classList.add('is-pressed');
    try {
      specialBtn.setPointerCapture(e.pointerId);
    } catch (_) {}

    attemptSpecial();
  });

  function handleSpecialRelease(e) {
    if (!input.specialPointers.has(e.pointerId)) return;
    input.specialPointers.delete(e.pointerId);
    if (input.specialPointers.size === 0) {
      specialBtn.classList.remove('is-pressed');
    }
  }

  specialBtn.addEventListener('pointerup', handleSpecialRelease);
  specialBtn.addEventListener('pointercancel', handleSpecialRelease);
  specialBtn.addEventListener('lostpointercapture', handleSpecialRelease);

  // Fallback Touch Events por identifier para navegadores mobile legados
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

    specialBtn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      e.stopPropagation();
      SoundFX.unlock();
      for (let i = 0; i < e.changedTouches.length; i++) {
        input.specialPointers.add(e.changedTouches[i].identifier);
      }
      specialBtn.classList.add('is-pressed');
      attemptSpecial();
    }, { passive: false });

    const endTouchSpecial = (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        input.specialPointers.delete(e.changedTouches[i].identifier);
      }
      if (input.specialPointers.size === 0) {
        specialBtn.classList.remove('is-pressed');
      }
    };
    specialBtn.addEventListener('touchend', endTouchSpecial);
    specialBtn.addEventListener('touchcancel', endTouchSpecial);
  }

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

    if (e.key === 'Escape') {
      e.preventDefault();
      returnToMenu();
      return;
    }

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
      return;
    }

    // Atalho do Especial no computador: Shift ou tecla E
    if (
      e.code === 'ShiftLeft' ||
      e.code === 'ShiftRight' ||
      e.code === 'KeyE' ||
      e.key === 'Shift' ||
      (e.key && e.key.toLowerCase() === 'e')
    ) {
      e.preventDefault();
      if (!e.repeat) {
        SoundFX.unlock();
        specialBtn.classList.add('is-pressed');
        attemptSpecial();
      }
    }
  });

  window.addEventListener('keyup', (e) => {
    setKeyFlag(e.code, e.key, false);
    if ((e.code === 'Space' || e.key === ' ') && input.catchPointers.size === 0) {
      catchBtn.classList.remove('is-pressed');
    }
    if (
      (e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        e.code === 'KeyE' ||
        e.key === 'Shift' ||
        (e.key && e.key.toLowerCase() === 'e')) &&
      input.specialPointers.size === 0
    ) {
      specialBtn.classList.remove('is-pressed');
    }
  });

  window.addEventListener('blur', () => {
    resetJoystick();
    input.catchPointers.clear();
    input.specialPointers.clear();
    catchBtn.classList.remove('is-pressed');
    specialBtn.classList.remove('is-pressed');
    input.keys.up = false;
    input.keys.down = false;
    input.keys.left = false;
    input.keys.right = false;
  });

  window.addEventListener('contextmenu', (e) => {
    if (e.target !== playerNameInput && e.target !== adminUserInput && e.target !== adminPassInput) {
      e.preventDefault();
    }
  });
  document.addEventListener('gesturestart', (e) => e.preventDefault(), { passive: false });
  document.addEventListener('gesturechange', (e) => e.preventDefault(), { passive: false });

  /* ------------------------------------------------------------------------
     8. PARTÍCULAS (POEIRA, ÁGUA, GOSMA VERDE, PENAS) E TEXTOS FLUTUANTES
     ------------------------------------------------------------------------ */
  function spawnFootParticle(x, y, count = 1, speedScale = 1) {
    const u = viewport.unit;
    const isWet = weather.intensity > 0.35;
    for (let i = 0; i < count; i++) {
      const ang = randRange(0, TAU);
      const spd = randRange(10, 34) * u * speedScale;
      particles.push({
        type: 'dust',
        x: x + randRange(-4, 4) * u,
        y: y + randRange(-3, 3) * u,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(2.8, 5.2) * u,
        alpha: randRange(0.4, 0.65),
        life: 0,
        maxLife: randRange(0.24, 0.42),
        color: isWet
          ? (Math.random() > 0.5 ? '#bfeaff' : '#8fd4f5')
          : (Math.random() > 0.5 ? '#dec096' : '#c79f6d')
      });
    }
  }

  function spawnSlimeBurst(x, y, count = 12) {
    const u = viewport.unit;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * TAU + randRange(-0.25, 0.25);
      const spd = randRange(35, 115) * u;
      particles.push({
        type: 'slime',
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: randRange(3.2, 6.2) * u,
        life: 0,
        maxLife: randRange(0.35, 0.65),
        color: i % 2 === 0 ? '#57ff3b' : '#9dff66'
      });
    }
  }

  function spawnHopRing(x, y) {
    const u = viewport.unit;
    particles.push({
      type: 'ring',
      x,
      y,
      radius: 5 * u,
      maxRadius: 24 * u,
      life: 0,
      maxLife: 0.28,
      color: '#ffe875'
    });
    spawnFootParticle(x, y, 3, 1.15);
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

    spawnFootParticle(x, y, 10, 1.8);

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

  function spawnFloatingText(x, y, text, fillColor = '#ffe45e', strokeColor = '#3d1e08') {
    const u = viewport.unit;
    const clampedX = clamp(x, arena.minX + 82 * u, arena.maxX - 82 * u);
    const clampedY = clamp(y, arena.minY + 42 * u, arena.maxY - 22 * u);
    floatingTexts.push({
      x: clampedX,
      y: clampedY,
      vy: -48 * u,
      text,
      fillColor,
      strokeColor,
      life: 0,
      maxLife: 1.15
    });
  }

  /* ------------------------------------------------------------------------
     9. HABILIDADES ESPECIAIS, CAPTURA, RECORDE AO VIVO, ET, EL NIÑO E OVNI
     ------------------------------------------------------------------------ */
  function syncSpecialButtonUI() {
    specialBtnLabel.textContent = CHARACTERS[selectedCharId].specialShort;

    if (player.specialActiveTimer > 0) {
      specialBtn.classList.add('is-active-special');
      specialBtn.classList.remove('is-recharging');
      specialBtnTimer.textContent = 'ATIVO!';
    } else if (player.specialCooldownTimer > 0) {
      specialBtn.classList.remove('is-active-special');
      specialBtn.classList.add('is-recharging');
      specialBtnTimer.textContent = `${player.specialCooldownTimer.toFixed(1)}s`;
    } else {
      specialBtn.classList.remove('is-active-special', 'is-recharging');
      specialBtnTimer.textContent = 'PRONTO';
    }
  }

  // Ativa o Especial exclusivo do personagem escolhido
  function attemptSpecial() {
    if (!gameRunning || player.specialCooldownTimer > 0 || player.specialActiveTimer > 0) {
      return;
    }

    const u = viewport.unit;
    player.specialActiveTimer = SPECIAL_DURATION;
    player.specialCooldownTimer = SPECIAL_COOLDOWN;
    player.trailHistory.length = 0;
    player.trailTimer = 0;

    // Usar o especial limpa imediatamente a gosma verde e a paralisia do ET!
    if (player.slowTimer > 0 || player.stunTimer > 0) {
      player.slowTimer = 0;
      player.stunTimer = 0;
      spawnSlimeBurst(player.x, player.y + 8 * u, 8);
    }

    if (selectedCharId === 'miguel') {
      // Sr Miguel: Especial de Correr Rápido
      SoundFX.playMiguelSprint();
      spawnFootParticle(player.x, player.y + 14 * u, 8, 1.8);
      spawnFloatingText(
        player.x,
        player.y - 28 * u,
        CHARACTERS.miguel.specialCallout,
        '#ffd659',
        '#4a2104'
      );
    } else {
      // Sr José: Especial Rápido Dando Pulinho
      player.specialHopPhase = 0.18;
      SoundFX.playJoseHop(0);
      spawnHopRing(player.x, player.y + 14 * u);
      spawnFloatingText(
        player.x,
        player.y - 28 * u,
        CHARACTERS.jose.specialCallout,
        '#b8ff66',
        '#173d08'
      );
    }

    syncSpecialButtonUI();
  }

  function spawnInitialRooster() {
    const u = viewport.unit;
    const spot = findSafeFarmSpot(115 * u);
    rooster.active = true;
    rooster.x = spot.x;
    rooster.y = spot.y;
    rooster.vx = 0;
    rooster.vy = 0;
    rooster.angle = randRange(-Math.PI, Math.PI);
    rooster.facingX = Math.cos(rooster.angle) >= 0 ? 1 : -1;
    rooster.state = 'wander';
    rooster.stateTimer = randRange(0.6, 1.4);
    rooster.wanderTargetAngle = rooster.angle;
    rooster.zigPhase = randRange(0, TAU);
    rooster.zigDir = Math.random() < 0.5 ? -1 : 1;
  }

  function findSafeFarmSpot(minPlayerDist) {
    const u = viewport.unit;
    const padX = Math.min(58 * u, arena.width * 0.26);
    const padY = Math.min(58 * u, arena.height * 0.26);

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
    player.grabActiveTimer = 0.15;
    player.grabVisualTimer = 0.25;
    const slowMult = player.slowTimer > 0 ? 0.62 : 1.0;
    player.lungeSpeed = 165 * u * slowMult;

    catchBtn.classList.add('is-cooldown');
    SoundFX.playWhoosh();
    spawnFootParticle(player.x, player.y + 12 * u, 3, 1.1);

    checkCaptureCollision();
  }

  function checkCaptureCollision() {
    const u = viewport.unit;
    const earlyBonus = score < 2 ? 5 * u : 0;
    const reachCenterDist = 23 * u;
    const reachX = player.x + Math.cos(player.angle) * reachCenterDist;
    const reachY = player.y + Math.sin(player.angle) * reachCenterDist;

    // 1) Prioriza sempre capturar o galo se estiver no alcance
    if (rooster.active) {
      const reachRadius = 35 * u + rooster.radius + earlyBonus;
      const distToReach = Math.hypot(rooster.x - reachX, rooster.y - reachY);
      const distToBody = Math.hypot(rooster.x - player.x, rooster.y - player.y);

      if (distToReach <= reachRadius || distToBody <= player.radius + rooster.radius + 14 * u + earlyBonus) {
        onRoosterCaptured();
        return;
      }
    }

    // 2) Se o jogador sem querer (ou de propósito) pegar o ET fixo na lateral -> Surpresa "ETS ATACAR!"
    if (alien.active && alien.phase === 'fixed' && !alienAmbush.active) {
      const etReachRadius = 32 * u + alien.radius;
      const distEtReach = Math.hypot(alien.x - reachX, alien.y - reachY);
      const distEtBody = Math.hypot(alien.x - player.x, alien.y - player.y);

      if (distEtReach <= etReachRadius || distEtBody <= player.radius + alien.radius + 10 * u) {
        onAlienCaught();
      }
    }
  }

  function onRoosterCaptured() {
    const u = viewport.unit;
    const capX = rooster.x;
    const capY = rooster.y;

    rooster.active = false;
    player.grabActiveTimer = 0;

    score += 1;

    // Verifica em tempo real se o jogador atual acabou de passar o recorde anterior
    let beatRecord = false;
    let overtookAnotherPlayer = false;

    if (score > highScore) {
      if (
        recordHolderName &&
        highScore > 0 &&
        recordHolderName.toLowerCase() !== currentPlayerName.toLowerCase()
      ) {
        overtookAnotherPlayer = true;
      }
      highScore = score;
      recordHolderName = currentPlayerName;
      beatRecord = true;
    }

    recordPlayerScoreInRank(currentPlayerName, selectedCharId, score);
    updateScoreUI(true, beatRecord);

    SoundFX.playRoosterCaught();
    spawnCaptureFeathers(capX, capY);
    spawnFloatingText(capX, capY - 14 * u, '+1 GALO PEGO!');

    if (overtookAnotherPlayer) {
      SoundFX.playNewRecordFanfare();
      spawnFloatingText(
        player.x,
        player.y - 34 * u,
        `NOVO RECORDE: ${currentPlayerName.toUpperCase()}!`,
        '#7dff9b',
        '#0c3b18'
      );
    }

    startUfoEvent();
  }

  // ---- ET FIXO NA LATERAL E EMBOSCADA SURPRESA COM METRALHADORAS DE GOSMA ----
  function onAlienCaught() {
    const u = viewport.unit;
    const ax = alien.x;
    const ay = alien.y;

    alien.active = false;
    player.grabActiveTimer = 0;

    spawnSlimeBurst(ax, ay, 18);
    spawnFloatingText(ax, ay - 22 * u, 'UPS! PEGOU O ET!', '#9dff66', '#113808');

    startAlienAmbush();
  }

  function startAlienAmbush() {
    const u = viewport.unit;
    const w = viewport.width;

    SoundFX.playAlienRadioAttack();

    alienAmbush.active = true;
    alienAmbush.phase = 'enter';
    alienAmbush.timer = 0;
    alienAmbush.duration = 0.55;
    alienAmbush.bannerTimer = 3.2;
    alienAmbush.squad.length = 0;

    radioAlertBanner.classList.remove('hidden');

    // Cria 4 ETs armados com metralhadoras de gosma nas duas laterais
    const positions = [
      { side: -1, ny: 0.30 },
      { side: -1, ny: 0.70 },
      { side: 1, ny: 0.30 },
      { side: 1, ny: 0.70 }
    ];

    positions.forEach((pos, idx) => {
      const hiddenX = pos.side === -1 ? -46 * u : w + 46 * u;
      const peekX = pos.side === -1 ? arena.fenceLeft + 14 * u : arena.fenceRight - 14 * u;
      const ey = arena.minY + arena.height * pos.ny;
      alienAmbush.squad.push({
        side: pos.side,
        x: hiddenX,
        y: ey,
        hiddenX,
        peekX,
        fireCooldown: 0.35 + idx * 0.24,
        burstLeft: 0,
        recoil: 0
      });
    });
  }

  function fireMinigunSlimeFrom(et) {
    const u = viewport.unit;
    const facing = et.side === -1 ? 1 : -1;
    const muzzleX = et.x + facing * 19 * u;
    const muzzleY = et.y + 1 * u;

    const aimAngle = Math.atan2(player.y - muzzleY, player.x - muzzleX) + randRange(-0.24, 0.24);
    const speed = 305 * u;

    slimeBullets.push({
      x: muzzleX,
      y: muzzleY,
      vx: Math.cos(aimAngle) * speed,
      vy: Math.sin(aimAngle) * speed,
      life: 0,
      maxLife: 2.2
    });

    et.recoil = 1.0;
    SoundFX.playMinigunSlimeShot();
  }

  function applyParalyzeAndSlowFromMinigun() {
    const u = viewport.unit;
    // Se o Sr José estiver no alto do pulinho do Especial, esquiva do tiro
    if (
      selectedCharId === 'jose' &&
      player.specialActiveTimer > 0 &&
      player.specialHopOffset > 6 * u
    ) {
      return;
    }

    if (player.stunGraceTimer <= 0) {
      // Paralisia breve + lentidão, com proteção anti-stunlock para não frustrar
      player.stunTimer = 0.42;
      player.stunGraceTimer = 1.65;
      player.slowTimer = Math.max(player.slowTimer, 2.0);
      SoundFX.playParalyzeZap();
      spawnSlimeBurst(player.x, player.y, 12);
      spawnFloatingText(player.x, player.y - 28 * u, 'PARALISADO!', '#8cff57', '#133b08');
    } else {
      player.slowTimer = Math.max(player.slowTimer, 1.35);
      spawnSlimeBurst(player.x, player.y, 6);
    }
  }

  function applySlimeSlowToFarmer(duration = 2.4) {
    if (
      selectedCharId === 'jose' &&
      player.specialActiveTimer > 0 &&
      player.specialHopOffset > 5 * viewport.unit
    ) {
      return;
    }

    if (player.specialActiveTimer > 0) {
      player.specialActiveTimer = Math.max(0, player.specialActiveTimer - 0.8);
    }

    const wasAlreadySlow = player.slowTimer > 1.2;
    player.slowTimer = Math.max(player.slowTimer, duration);
    SoundFX.playSlimeSplat();
    spawnSlimeBurst(player.x, player.y, 14);

    if (!wasAlreadySlow) {
      const charName = CHARACTERS[selectedCharId].name.toUpperCase();
      spawnFloatingText(
        player.x,
        player.y - 26 * viewport.unit,
        `${charName} LENTO!`,
        '#7dff59',
        '#143d09'
      );
    }
  }

  function spawnFixedLateralAlien() {
    const u = viewport.unit;
    const w = viewport.width;

    // Posiciona o ET fixo na borda lateral para jogar gosmas e provocar captura acidental
    const side = Math.random() < 0.5 ? -1 : 1;
    const targetY = clamp(
      arena.minY + arena.height * randRange(0.28, 0.72),
      arena.minY + 48 * u,
      arena.maxY - 48 * u
    );

    alien.active = true;
    alien.side = side;
    alien.phase = 'enter';
    alien.timer = 0;
    alien.duration = 0.68;
    alien.throwCooldown = 2.2;
    alien.windupTimer = 0;
    alien.hiddenX = side === -1 ? -40 * u : w + 40 * u;
    alien.peekX = side === -1 ? arena.fenceLeft + 18 * u : arena.fenceRight - 18 * u;
    alien.x = alien.hiddenX;
    alien.y = targetY;
    alien.radius = 16 * u;

    SoundFX.playAlienPeek();
  }

  function launchAlienSlime() {
    const u = viewport.unit;
    const difficulty = clamp((score - 1) / 16, 0, 1);

    const leadTime = 0.16 + difficulty * 0.22;
    const tx = clamp(
      player.x + player.vx * leadTime + randRange(-20, 20) * u,
      arena.minX + 24 * u,
      arena.maxX - 24 * u
    );
    const ty = clamp(
      player.y + player.vy * leadTime + randRange(-20, 20) * u,
      arena.minY + 24 * u,
      arena.maxY - 24 * u
    );

    const startX = alien.x + (alien.side === -1 ? 14 * u : -14 * u);
    const startY = alien.y - 8 * u;
    const dist = Math.hypot(tx - startX, ty - startY);
    const speed = (235 + difficulty * 85) * u;
    const flightDuration = clamp(dist / speed, 0.44, 1.15);

    slimeBalls.push({
      startX,
      startY,
      x: startX,
      y: startY,
      targetX: tx,
      targetY: ty,
      timer: 0,
      duration: flightDuration,
      arcHeight: clamp(dist * 0.22, 22 * u, 58 * u)
    });

    SoundFX.playSlimeThrow();
  }

  function updateAlienAndSlime(dt) {
    const u = viewport.unit;

    // 1) Atualiza banner do rádio "ETS ATACAR!"
    if (alienAmbush.bannerTimer > 0) {
      alienAmbush.bannerTimer -= dt;
      if (alienAmbush.bannerTimer <= 0) {
        radioAlertBanner.classList.add('hidden');
      }
    }

    // 2) Atualiza ET fixo na lateral (entra a partir de 1 ponto e fica fixo provocando e jogando gosmas)
    if (!alienAmbush.active) {
      if (!alien.active) {
        if (score >= 1) {
          alien.respawnCooldown -= dt;
          if (alien.respawnCooldown <= 0) {
            spawnFixedLateralAlien();
          }
        }
      } else if (alien.phase === 'enter') {
        alien.timer += dt;
        const t = clamp(alien.timer / alien.duration, 0, 1);
        const ease = 1 - Math.pow(1 - t, 3);
        alien.x = lerp(alien.hiddenX, alien.peekX, ease);
        if (t >= 1) {
          alien.phase = 'fixed';
          alien.x = alien.peekX;
        }
      } else if (alien.phase === 'fixed') {
        alien.x = alien.peekX;
        if (alien.windupTimer > 0) {
          alien.windupTimer -= dt;
          if (alien.windupTimer <= 0) {
            launchAlienSlime();
            const freqProgress = clamp((score - 1) / 16, 0, 1);
            alien.throwCooldown = lerp(5.6, 3.1, freqProgress) + randRange(-0.4, 0.6);
          }
        } else {
          alien.throwCooldown -= dt;
          if (alien.throwCooldown <= 0) {
            alien.windupTimer = 0.65;
          }
        }
      }
    }

    // 3) Atualiza Emboscada do Esquadrão de ETs com Metralhadoras de Gosma (curta e equilibrada)
    if (alienAmbush.active) {
      alienAmbush.timer += dt;
      const t = clamp(alienAmbush.timer / alienAmbush.duration, 0, 1);

      if (alienAmbush.phase === 'enter') {
        const ease = 1 - Math.pow(1 - t, 3);
        alienAmbush.squad.forEach((et) => {
          et.x = lerp(et.hiddenX, et.peekX, ease);
        });
        if (t >= 1) {
          alienAmbush.phase = 'attack';
          alienAmbush.timer = 0;
          alienAmbush.duration = 5.4;
        }
      } else if (alienAmbush.phase === 'attack') {
        alienAmbush.squad.forEach((et) => {
          et.x = et.peekX;
          if (et.recoil > 0) et.recoil = Math.max(0, et.recoil - dt * 6);

          et.fireCooldown -= dt;
          if (et.fireCooldown <= 0) {
            if (et.burstLeft <= 0) {
              et.burstLeft = 3;
            }
            fireMinigunSlimeFrom(et);
            et.burstLeft -= 1;
            et.fireCooldown = et.burstLeft > 0 ? 0.16 : randRange(1.05, 1.55);
          }
        });

        if (t >= 1) {
          alienAmbush.phase = 'exit';
          alienAmbush.timer = 0;
          alienAmbush.duration = 0.55;
        }
      } else if (alienAmbush.phase === 'exit') {
        const easeIn = t * t;
        alienAmbush.squad.forEach((et) => {
          et.x = lerp(et.peekX, et.hiddenX, easeIn);
        });
        if (t >= 1) {
          alienAmbush.active = false;
          alienAmbush.squad.length = 0;
          // Dá uma folga de 9s antes de o ET fixo voltar para a lateral
          alien.respawnCooldown = 9.0;
        }
      }
    }

    // 4) Atualiza tiros das metralhadoras de gosma
    for (let i = slimeBullets.length - 1; i >= 0; i--) {
      const b = slimeBullets[i];
      b.life += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;

      if (
        b.life >= b.maxLife ||
        b.x < -30 ||
        b.x > viewport.width + 30 ||
        b.y < -30 ||
        b.y > viewport.height + 30
      ) {
        slimeBullets.splice(i, 1);
        continue;
      }

      const d = Math.hypot(b.x - player.x, b.y - player.y);
      if (d <= player.radius + 7 * u) {
        applyParalyzeAndSlowFromMinigun();
        slimeBullets.splice(i, 1);
      }
    }

    for (let i = slimeBalls.length - 1; i >= 0; i--) {
      const sb = slimeBalls[i];
      sb.timer += dt;
      const p = clamp(sb.timer / sb.duration, 0, 1);

      const groundX = lerp(sb.startX, sb.targetX, p);
      const groundY = lerp(sb.startY, sb.targetY, p);
      const zOffset = Math.sin(p * Math.PI) * sb.arcHeight;

      sb.x = groundX;
      sb.y = groundY - zOffset;

      if (Math.random() < dt * 22) {
        particles.push({
          type: 'slime',
          x: sb.x,
          y: sb.y,
          vx: randRange(-14, 14) * u,
          vy: randRange(5, 25) * u,
          size: randRange(2.2, 3.8) * u,
          life: 0,
          maxLife: 0.25,
          color: '#76ff4d'
        });
      }

      if (p > 0.62) {
        const dPlayer = Math.hypot(groundX - player.x, groundY - player.y);
        if (dPlayer <= player.radius + 13 * u) {
          applySlimeSlowToFarmer(2.5);
          slimeBalls.splice(i, 1);
          continue;
        }
      }

      if (p >= 1) {
        const dSplash = Math.hypot(sb.targetX - player.x, sb.targetY - player.y);
        if (dSplash <= player.radius + 20 * u) {
          applySlimeSlowToFarmer(2.4);
        } else {
          SoundFX.playSlimeSplat();
          spawnSlimeBurst(sb.targetX, sb.targetY, 8);
          slimePuddles.push({
            x: sb.targetX,
            y: sb.targetY,
            radius: 20 * u,
            life: 0,
            maxLife: 4.0,
            seed: Math.random() * TAU
          });
        }
        slimeBalls.splice(i, 1);
      }
    }

    for (let i = slimePuddles.length - 1; i >= 0; i--) {
      const sp = slimePuddles[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        slimePuddles.splice(i, 1);
        continue;
      }

      // Sr José pulando com o especial passa por cima das poças de gosma verde!
      const isJoseVaulting =
        selectedCharId === 'jose' &&
        player.specialActiveTimer > 0 &&
        player.specialHopOffset > 3.5 * u;

      if (!isJoseVaulting) {
        const d = Math.hypot(player.x - sp.x, player.y - sp.y);
        if (d <= player.radius + sp.radius * 0.72) {
          applySlimeSlowToFarmer(1.9);
          slimePuddles.splice(i, 1);
        }
      }
    }
  }

  // ---- SISTEMA DE CHUVA: "LÁ VEM O EL NIÑO!" ----
  function resetWeather() {
    weather.state = 'sunny';
    weather.timer = randRange(13, 18);
    weather.intensity = 0;
    weather.bannerTimer = 0;
    weather.lightningAlpha = 0;
    weather.drops.length = 0;
    weather.ripples.length = 0;
    elNinoBanner.classList.add('hidden');
    SoundFX.setRainIntensity(0);
  }

  function updateWeather(dt) {
    const u = viewport.unit;
    const w = viewport.width;
    const h = viewport.height;

    if (weather.bannerTimer > 0) {
      weather.bannerTimer -= dt;
      if (weather.bannerTimer <= 0) {
        elNinoBanner.classList.add('hidden');
      }
    }

    if (weather.lightningAlpha > 0) {
      weather.lightningAlpha = Math.max(0, weather.lightningAlpha - dt * 0.85);
    }

    weather.timer -= dt;

    if (weather.state === 'sunny') {
      weather.intensity = Math.max(0, weather.intensity - dt * 0.5);
      if (weather.timer <= 0) {
        weather.state = 'approaching';
        weather.timer = 2.2;
        weather.bannerTimer = 4.2;
        elNinoBanner.classList.remove('hidden');
        SoundFX.playThunder();
        spawnFloatingText(
          arena.minX + arena.width * 0.5,
          arena.minY + 46 * u,
          'LÁ VEM O EL NIÑO!',
          '#a6e7ff',
          '#102a42'
        );
      }
    } else if (weather.state === 'approaching') {
      weather.intensity = clamp(weather.intensity + dt * 0.45, 0, 1);
      if (weather.timer <= 0) {
        weather.state = 'raining';
        weather.timer = randRange(12, 16);
        weather.lightningAlpha = 0.16;
      }
    } else if (weather.state === 'raining') {
      weather.intensity = clamp(weather.intensity + dt * 0.8, 0, 1);
      if (Math.random() < dt * 0.14) {
        weather.lightningAlpha = 0.14;
        SoundFX.playThunder();
      }
      if (weather.timer <= 0) {
        weather.state = 'clearing';
        weather.timer = 2.4;
      }
    } else if (weather.state === 'clearing') {
      weather.intensity = Math.max(0, weather.intensity - dt * 0.45);
      if (weather.timer <= 0) {
        weather.state = 'sunny';
        weather.timer = randRange(18, 25);
        weather.intensity = 0;
      }
    }

    SoundFX.setRainIntensity(weather.intensity);

    if (weather.intensity > 0.05) {
      const targetDrops = Math.floor(85 * weather.intensity);
      while (weather.drops.length < targetDrops) {
        weather.drops.push({
          x: randRange(-40, w + 80),
          y: randRange(-h, h),
          len: randRange(11, 20) * u,
          speed: randRange(460, 620) * u
        });
      }

      for (let i = weather.drops.length - 1; i >= 0; i--) {
        const d = weather.drops[i];
        d.x -= d.speed * 0.22 * dt;
        d.y += d.speed * dt;
        if (d.y > h + 20) {
          if (weather.drops.length > targetDrops) {
            weather.drops.splice(i, 1);
          } else {
            d.x = randRange(-20, w + 100);
            d.y = randRange(-60, -10);
          }
        }
      }

      if (Math.random() < dt * 26 * weather.intensity) {
        weather.ripples.push({
          x: randRange(arena.fenceLeft + 10, arena.fenceRight - 10),
          y: randRange(arena.fenceTop + 10, arena.fenceBottom - 10),
          life: 0,
          maxLife: 0.38,
          maxR: randRange(5, 9.5) * u
        });
      }
    } else {
      weather.drops.length = 0;
    }

    for (let i = weather.ripples.length - 1; i >= 0; i--) {
      const rp = weather.ripples[i];
      rp.life += dt;
      if (rp.life >= rp.maxLife) {
        weather.ripples.splice(i, 1);
      }
    }

    butterflies.forEach((bf) => {
      bf.phase += dt * 11;
      bf.angle += Math.sin(bf.phase * 0.23) * dt * 1.4;
      const spd = 26 * u;
      bf.x += Math.cos(bf.angle) * spd * dt;
      bf.y += Math.sin(bf.angle) * spd * dt;
      if (bf.x < arena.minX + 20) bf.angle = 0;
      if (bf.x > arena.maxX - 20) bf.angle = Math.PI;
      if (bf.y < arena.minY + 20) bf.angle = Math.PI * 0.5;
      if (bf.y > arena.maxY - 20) bf.angle = -Math.PI * 0.5;
    });
  }

  // ---- EVENTO DO OVNI ----
  function startUfoEvent() {
    const u = viewport.unit;
    const w = viewport.width;
    const h = viewport.height;

    const dropSpot = findSafeFarmSpot(140 * u);
    const side = Math.floor(Math.random() * 4);
    const margin = 95 * u;
    let sx = 0, sy = 0, ex = 0, ey = 0;

    if (side === 0) {
      sx = -margin; sy = randRange(h * 0.15, h * 0.75);
      ex = w + margin; ey = randRange(h * 0.15, h * 0.75);
    } else if (side === 1) {
      sx = w + margin; sy = randRange(h * 0.15, h * 0.75);
      ex = -margin; ey = randRange(h * 0.15, h * 0.75);
    } else if (side === 2) {
      sx = randRange(w * 0.2, w * 0.8); sy = -margin;
      ex = randRange(w * 0.2, w * 0.8); ey = h + margin;
    } else {
      sx = randRange(w * 0.15, w * 0.85); sy = -margin;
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
      ufo.roosterDropProgress = clamp((t - 0.08) / 0.84, 0, 1);

      if (t >= 1) {
        spawnUfoLandingBurst(ufo.targetX, ufo.targetY);

        rooster.active = true;
        rooster.x = ufo.targetX;
        rooster.y = ufo.targetY;
        rooster.angle = ufo.nextRoosterAngle;
        rooster.facingX = Math.cos(rooster.angle) >= 0 ? 1 : -1;
        const launchSpd = (score < 3 ? 55 : 85) * viewport.unit;
        rooster.vx = Math.cos(rooster.angle) * launchSpd;
        rooster.vy = Math.sin(rooster.angle) * launchSpd;
        rooster.state = score < 2 ? 'wander' : 'flee';
        rooster.stateTimer = 0.8;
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

  // ---- ATUALIZAÇÃO DO JOGADOR E SEUS ESPECIAIS ----
  function updatePlayer(dt) {
    const u = viewport.unit;

    if (player.cooldownTimer > 0) {
      player.cooldownTimer = Math.max(0, player.cooldownTimer - dt);
      if (player.cooldownTimer === 0) {
        catchBtn.classList.remove('is-cooldown');
      }
    }

    if (player.grabVisualTimer > 0) {
      player.grabVisualTimer = Math.max(0, player.grabVisualTimer - dt);
    }

    // Temporizadores do Especial
    let specialChanged = false;
    if (player.specialActiveTimer > 0) {
      player.specialActiveTimer = Math.max(0, player.specialActiveTimer - dt);
      specialChanged = true;
      if (player.specialActiveTimer === 0) {
        player.specialHopOffset = 0;
        player.trailHistory.length = 0;
      }
    }

    if (player.specialCooldownTimer > 0) {
      player.specialCooldownTimer = Math.max(0, player.specialCooldownTimer - dt);
      specialChanged = true;
    }

    if (specialChanged) {
      syncSpecialButtonUI();
    }

    if (player.stunTimer > 0) {
      player.stunTimer = Math.max(0, player.stunTimer - dt);
    }
    if (player.stunGraceTimer > 0) {
      player.stunGraceTimer = Math.max(0, player.stunGraceTimer - dt);
    }

    if (player.slowTimer > 0) {
      player.slowTimer = Math.max(0, player.slowTimer - dt);
      player.slimeDripTimer -= dt;
      if (player.slimeDripTimer <= 0) {
        player.slimeDripTimer = 0.14;
        particles.push({
          type: 'slime',
          x: player.x + randRange(-8, 8) * u,
          y: player.y + randRange(4, 14) * u,
          vx: randRange(-10, 10) * u,
          vy: randRange(4, 16) * u,
          size: randRange(2.5, 4.2) * u,
          life: 0,
          maxLife: 0.32,
          color: '#63ff40'
        });
      }
    }

    let moveX = input.joyX;
    let moveY = input.joyY;

    const kbX = (input.keys.right ? 1 : 0) - (input.keys.left ? 1 : 0);
    const kbY = (input.keys.down ? 1 : 0) - (input.keys.up ? 1 : 0);

    if (kbX !== 0 || kbY !== 0) {
      const kbLen = Math.hypot(kbX, kbY);
      if (Math.hypot(moveX, moveY) < 0.1) {
        moveX = kbX / kbLen;
        moveY = kbY / kbLen;
      }
    }

    // Paralisia breve causada pelas metralhadoras de gosma dos ETs
    if (player.stunTimer > 0) {
      moveX = 0;
      moveY = 0;
    }

    let moveMag = Math.min(1, Math.hypot(moveX, moveY));

    if (moveMag > 0.01) {
      const targetAngle = Math.atan2(moveY, moveX);
      player.angle = lerpAngle(player.angle, targetAngle, 1 - Math.exp(-16 * dt));
      if (Math.abs(moveX) > 0.08) {
        player.facingX = moveX >= 0 ? 1 : -1;
      }
    } else if (player.specialActiveTimer > 0) {
      // Se ativar o especial parado, avança automaticamente na direção para onde está olhando
      moveX = Math.cos(player.angle) * 0.78;
      moveY = Math.sin(player.angle) * 0.78;
      moveMag = 0.78;
    }

    const isSpecialActive = player.specialActiveTimer > 0;
    const specialBoost = isSpecialActive ? 1.78 : 1.0;
    const slowFactor = player.slowTimer > 0 ? 0.52 : 1.0;
    const baseSpeed = 238 * u * slowFactor * specialBoost;

    if (player.lungeSpeed > 0) {
      player.lungeSpeed = Math.max(0, player.lungeSpeed - 980 * u * dt);
    }

    const targetVx = moveX * baseSpeed + Math.cos(player.angle) * player.lungeSpeed;
    const targetVy = moveY * baseSpeed + Math.sin(player.angle) * player.lungeSpeed;

    const traction = weather.intensity > 0.4 ? 13 : 18;
    const accelFactor = 1 - Math.exp(-traction * dt);
    player.vx = lerp(player.vx, targetVx, accelFactor);
    player.vy = lerp(player.vy, targetVy, accelFactor);

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    player.x = clamp(player.x, arena.minX + player.radius, arena.maxX - player.radius);
    player.y = clamp(player.y, arena.minY + player.radius, arena.maxY - player.radius);

    // Animação específica de cada Especial enquanto ativo
    if (isSpecialActive) {
      if (selectedCharId === 'miguel') {
        // Sr Miguel: rastro de alta velocidade e faíscas douradas de corrida
        player.specialHopOffset = 0;
        player.trailTimer -= dt;
        if (player.trailTimer <= 0) {
          player.trailTimer = 0.042;
          player.trailHistory.unshift({
            x: player.x,
            y: player.y,
            facingX: player.facingX
          });
          if (player.trailHistory.length > 5) {
            player.trailHistory.length = 5;
          }
        }
        if (Math.random() < dt * 26) {
          particles.push({
            type: 'spark',
            x: player.x - Math.cos(player.angle) * 10 * u,
            y: player.y + randRange(-4, 12) * u,
            vx: -Math.cos(player.angle) * randRange(40, 95) * u,
            vy: randRange(-20, 20) * u,
            size: randRange(2.4, 4.2) * u,
            life: 0,
            maxLife: 0.25,
            color: '#ffd147'
          });
        }
      } else {
        // Sr José: corrida rápida dando pulinhos seguidos!
        const prevHopIndex = Math.floor(player.specialHopPhase / Math.PI);
        player.specialHopPhase += dt * 13.8;
        const currHopIndex = Math.floor(player.specialHopPhase / Math.PI);

        player.specialHopOffset = Math.abs(Math.sin(player.specialHopPhase)) * 16.5 * u;

        if (currHopIndex !== prevHopIndex) {
          spawnHopRing(player.x, player.y + 14 * u);
          SoundFX.playJoseHop(currHopIndex);
        }

        if (Math.random() < dt * 22) {
          particles.push({
            type: 'spark',
            x: player.x + randRange(-6, 6) * u,
            y: player.y + 10 * u - player.specialHopOffset,
            vx: randRange(-20, 20) * u,
            vy: randRange(10, 30) * u,
            size: randRange(2.2, 3.8) * u,
            life: 0,
            maxLife: 0.26,
            color: '#baff66'
          });
        }
      }
    } else {
      player.specialHopOffset = 0;
    }

    const currentSpeed = Math.hypot(player.vx, player.vy);
    if (currentSpeed > 20 * u) {
      player.walkPhase += (currentSpeed / (28 * u)) * dt * 2.3;
      player.dustTimer -= dt * (currentSpeed / (238 * u));
      if (player.dustTimer <= 0) {
        player.dustTimer = isSpecialActive ? 0.055 : 0.09;
        if (player.specialHopOffset < 4 * u) {
          spawnFootParticle(player.x, player.y + 13 * u, 1, isSpecialActive ? 1.15 : 0.75);
        }
      }
    }

    if (player.grabActiveTimer > 0) {
      player.grabActiveTimer = Math.max(0, player.grabActiveTimer - dt);
      checkCaptureCollision();
    }
  }

  // ---- IA DO GALO COM INÍCIO BEM FÁCIL E PROGRESSÃO GRADUAL ----
  function updateRooster(dt) {
    if (!rooster.active) return;

    const u = viewport.unit;
    const dxFromPlayer = rooster.x - player.x;
    const dyFromPlayer = rooster.y - player.y;
    const distToPlayer = Math.hypot(dxFromPlayer, dyFromPlayer);

    let fleeSpeed;
    let alertRadius;
    let zigStrength;
    let turnAgility;

    if (score === 0) {
      fleeSpeed = 106 * u;
      alertRadius = 102 * u;
      zigStrength = 0.12;
      turnAgility = 6.2;
    } else if (score === 1) {
      fleeSpeed = 122 * u;
      alertRadius = 114 * u;
      zigStrength = 0.18;
      turnAgility = 7.4;
    } else if (score === 2) {
      fleeSpeed = 138 * u;
      alertRadius = 126 * u;
      zigStrength = 0.25;
      turnAgility = 8.6;
    } else {
      const midLate = clamp((score - 2) / 18, 0, 1);
      fleeSpeed = lerp(146, 214, midLate) * u;
      alertRadius = lerp(132, 188, midLate) * u;
      zigStrength = lerp(0.30, 0.60, midLate);
      turnAgility = lerp(9.5, 15.5, midLate);
    }

    const calmRadius = alertRadius + 46 * u;
    const wanderSpeed = (score < 2 ? 46 : 58) * u;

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
      rooster.zigPhase += dt * (5.5 + Math.min(score, 18) * 0.22);

      const zigOffset = Math.sin(rooster.zigPhase) * zigStrength * rooster.zigDir;
      const lookahead = 64 * u;
      const wallMargin = 54 * u;

      let bestScore = -Infinity;
      let bestAngle = rooster.angle;
      const baseAwayAngle = Math.atan2(dyFromPlayer, dxFromPlayer) + zigOffset;

      for (let i = 0; i < 16; i++) {
        const candAngle = (i / 16) * TAU;
        const lx = rooster.x + Math.cos(candAngle) * lookahead;
        const ly = rooster.y + Math.sin(candAngle) * lookahead;

        let wallPenalty = 0;
        const dLeft = lx - arena.minX;
        const dRight = arena.maxX - lx;
        const dTop = ly - arena.minY;
        const dBottom = arena.maxY - ly;

        if (dLeft < wallMargin) wallPenalty += Math.pow((wallMargin - dLeft) / wallMargin, 2) * 230 * u;
        if (dRight < wallMargin) wallPenalty += Math.pow((wallMargin - dRight) / wallMargin, 2) * 230 * u;
        if (dTop < wallMargin) wallPenalty += Math.pow((wallMargin - dTop) / wallMargin, 2) * 230 * u;
        if (dBottom < wallMargin) wallPenalty += Math.pow((wallMargin - dBottom) / wallMargin, 2) * 230 * u;

        const futurePlayerDist = Math.hypot(lx - player.x, ly - player.y);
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
      rooster.stateTimer -= dt;
      if (rooster.stateTimer <= 0) {
        if (rooster.state === 'wander') {
          rooster.state = 'peck';
          rooster.stateTimer = randRange(0.65, 1.5);
          rooster.peckPhase = 0;
        } else {
          rooster.state = 'wander';
          rooster.stateTimer = randRange(1.0, 2.2);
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
        desiredSpeed = 0;
        const prevPeck = Math.floor(rooster.peckPhase / Math.PI);
        rooster.peckPhase += dt * 18;
        const currPeck = Math.floor(rooster.peckPhase / Math.PI);
        if (currPeck !== prevPeck && Math.random() < 0.45) {
          spawnFootParticle(rooster.x + rooster.facingX * 11 * u, rooster.y + 8 * u, 1, 0.45);
        }
      }
    }

    const turnSpeed = rooster.state === 'flee' ? turnAgility : 5.5;
    if (desiredSpeed > 0) {
      rooster.angle = lerpAngle(rooster.angle, desiredAngle, 1 - Math.exp(-turnSpeed * dt));
    }

    const targetVx = Math.cos(rooster.angle) * desiredSpeed;
    const targetVy = Math.sin(rooster.angle) * desiredSpeed;
    const accel = 1 - Math.exp(-13 * dt);

    rooster.vx = lerp(rooster.vx, targetVx, accel);
    rooster.vy = lerp(rooster.vy, targetVy, accel);

    if (Math.abs(rooster.vx) > 8 * u) {
      rooster.facingX = rooster.vx >= 0 ? 1 : -1;
    }

    rooster.x += rooster.vx * dt;
    rooster.y += rooster.vy * dt;

    rooster.x = clamp(rooster.x, arena.minX + rooster.radius, arena.maxX - rooster.radius);
    rooster.y = clamp(rooster.y, arena.minY + rooster.radius, arena.maxY - rooster.radius);

    const actualSpeed = Math.hypot(rooster.vx, rooster.vy);
    if (actualSpeed > 10 * u) {
      rooster.runPhase += (actualSpeed / (16 * u)) * dt * 2.1;
      if (rooster.state === 'flee' && Math.random() < dt * 10) {
        spawnFootParticle(rooster.x - rooster.facingX * 7 * u, rooster.y + 9 * u, 1, 0.5);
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
     10. RENDERIZAÇÃO 2D EM VISÃO 3/4 (PERSONAGENS, ESPECIAIS, GALO, ET, CHUVA)
     ------------------------------------------------------------------------ */
  function drawRooster34(x, y, facingX, runPhase, isFleeing, peckPhase, isPecking, scaleMultiplier = 1) {
    const u = viewport.unit * scaleMultiplier;
    const bounce = isFleeing ? Math.abs(Math.sin(runPhase)) * 3.2 * u : Math.abs(Math.sin(runPhase * 0.7)) * 1.2 * u;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facingX, 1);

    const legSwing = Math.sin(runPhase * 1.3) * (isFleeing ? 6.5 * u : 2.5 * u);
    ctx.strokeStyle = '#e08b19';
    ctx.lineWidth = 2.2 * u;
    ctx.lineCap = 'round';

    ctx.beginPath();
    ctx.moveTo(-2 * u, 4 * u - bounce * 0.4);
    ctx.lineTo(-3 * u - legSwing, 11.5 * u);
    ctx.lineTo(-0.5 * u - legSwing, 11.5 * u);
    ctx.moveTo(2.5 * u, 4 * u - bounce * 0.4);
    ctx.lineTo(2.5 * u + legSwing, 11.5 * u);
    ctx.lineTo(5.5 * u + legSwing, 11.5 * u);
    ctx.stroke();

    ctx.translate(0, -bounce);

    const tailWag = Math.sin(runPhase * 1.1) * 0.14;
    const plumes = [
      { col: '#186b51', ang: -0.35 + tailWag, rx: 11 * u, ry: 4 * u, ox: -11 * u, oy: -6 * u },
      { col: '#e89820', ang: -0.10 + tailWag, rx: 12 * u, ry: 4 * u, ox: -12 * u, oy: -3 * u },
      { col: '#c93328', ang: 0.18 + tailWag, rx: 10.5 * u, ry: 3.6 * u, ox: -11 * u, oy: 0 * u }
    ];
    plumes.forEach((pl) => {
      ctx.save();
      ctx.translate(pl.ox, pl.oy);
      ctx.rotate(pl.ang);
      ctx.fillStyle = pl.col;
      ctx.strokeStyle = '#3d1e0c';
      ctx.lineWidth = 1.2 * u;
      ctx.beginPath();
      ctx.ellipse(0, 0, pl.rx, pl.ry, -0.35, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    ctx.fillStyle = '#fff6e5';
    ctx.strokeStyle = '#572d13';
    ctx.lineWidth = 1.7 * u;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11.5 * u, 8.8 * u, -0.1, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#bd5b28';
    ctx.beginPath();
    ctx.ellipse(-3 * u, 1.5 * u, 7.5 * u, 5.5 * u, 0.1, 0, TAU);
    ctx.fill();

    const flap = isFleeing ? Math.sin(runPhase * 1.8) * 0.55 - 0.25 : -0.1;
    ctx.save();
    ctx.translate(-1 * u, -0.5 * u);
    ctx.rotate(flap);
    ctx.fillStyle = '#cf6a32';
    ctx.strokeStyle = '#57280e';
    ctx.lineWidth = 1.3 * u;
    ctx.beginPath();
    ctx.ellipse(-2 * u, 1.5 * u, 6.8 * u, 4.2 * u, -0.15, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    const peckRot = isPecking ? Math.abs(Math.sin(peckPhase)) * 0.75 : 0;
    ctx.save();
    ctx.translate(7.5 * u, -4.5 * u);
    ctx.rotate(peckRot);

    const combLobes = [
      { x: -3.2 * u, y: -7.5 * u, r: 2.6 * u },
      { x: 0 * u, y: -8.8 * u, r: 3.0 * u },
      { x: 3.0 * u, y: -7.2 * u, r: 2.4 * u }
    ];
    ctx.fillStyle = '#730d0d';
    combLobes.forEach((c) => {
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r + 0.9 * u, 0, TAU);
      ctx.fill();
    });
    ctx.fillStyle = '#e82323';
    combLobes.forEach((c) => {
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, TAU);
      ctx.fill();
    });

    ctx.fillStyle = '#fff9ed';
    ctx.strokeStyle = '#572d13';
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath();
    ctx.arc(0.5 * u, -2.5 * u, 5.8 * u, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e02222';
    ctx.beginPath();
    ctx.ellipse(5.0 * u, 1.6 * u, 2.0 * u, 2.8 * u, 0.2, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#fbbd23';
    ctx.strokeStyle = '#87520a';
    ctx.lineWidth = 1.2 * u;
    ctx.beginPath();
    ctx.moveTo(5.2 * u, -4.5 * u);
    ctx.lineTo(12.0 * u, -2.0 * u);
    ctx.lineTo(5.2 * u, 0.3 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#1f1209';
    ctx.beginPath();
    ctx.arc(2.6 * u, -3.5 * u, 1.55 * u, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(3.0 * u, -4.0 * u, 0.55 * u, 0, TAU);
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }

  function drawFarmer34() {
    const u = viewport.unit;
    const isMiguel = selectedCharId === 'miguel';
    const isSlowed = player.slowTimer > 0;
    const isSpecial = player.specialActiveTimer > 0;
    const hopOffset = player.specialHopOffset;

    // 0) Rastro visual do Especial de Corrida Rápida do Sr Miguel
    if (isSpecial && isMiguel && player.trailHistory.length > 0) {
      player.trailHistory.forEach((tr, idx) => {
        const alpha = (1 - idx / player.trailHistory.length) * 0.32;
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(tr.x, tr.y);
        ctx.scale(tr.facingX, 1);
        ctx.fillStyle = '#ffbe3b';
        ctx.beginPath();
        ctx.ellipse(0, -19 * u, 14 * u, 4.5 * u, 0, 0, TAU);
        ctx.roundRect(-8 * u, -6 * u, 16 * u, 16 * u, 5 * u);
        ctx.fill();
        ctx.restore();
      });

      // Linhas de vento de velocidade atrás do Sr Miguel
      ctx.save();
      ctx.translate(player.x, player.y);
      ctx.rotate(player.angle);
      ctx.strokeStyle = 'rgba(255, 234, 130, 0.72)';
      ctx.lineWidth = 2.2 * u;
      ctx.lineCap = 'round';
      for (let w = -1; w <= 1; w++) {
        const wy = w * 10 * u;
        const wx = -14 * u - ((perfTime * 90 + Math.abs(w) * 11) % 14) * u;
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.lineTo(wx - 15 * u, wy);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 1) Arco visual de alcance ao apertar PEGAR
    if (player.grabVisualTimer > 0) {
      const progress = 1 - player.grabVisualTimer / 0.25;
      const alpha = (1 - progress) * 0.78;
      const arcRadius = lerp(24 * u, 48 * u, 1 - Math.pow(1 - progress, 2));

      ctx.save();
      ctx.translate(player.x, player.y - hopOffset * 0.5);
      ctx.rotate(player.angle);

      const grad = ctx.createRadialGradient(8 * u, 0, 8 * u, 12 * u, 0, arcRadius + 10 * u);
      grad.addColorStop(0, 'rgba(255, 244, 180, 0)');
      grad.addColorStop(0.6, `rgba(255, 226, 98, ${alpha * 0.48})`);
      grad.addColorStop(1, 'rgba(255, 250, 220, 0)');

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(8 * u, 0, arcRadius + 8 * u, -1.15, 1.15);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 248, 205, ${alpha})`;
      ctx.lineWidth = (4.4 - progress * 2.2) * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(8 * u, 0, arcRadius, -0.95, 0.95);
      ctx.stroke();
      ctx.restore();
    }

    // 2) Sombra no chão (diminui sutilmente quando o Sr José dá pulinhos no Especial!)
    const shadowScale = clamp(1 - hopOffset / (42 * u), 0.62, 1);
    ctx.fillStyle = 'rgba(16, 34, 9, 0.32)';
    ctx.beginPath();
    ctx.ellipse(player.x, player.y + 15 * u, 14.5 * u * shadowScale, 6.2 * u * shadowScale, 0, 0, TAU);
    ctx.fill();

    if (isSpecial) {
      ctx.strokeStyle = isMiguel ? 'rgba(255, 214, 74, 0.75)' : 'rgba(156, 255, 94, 0.78)';
      ctx.lineWidth = 2.2 * u;
      ctx.beginPath();
      ctx.ellipse(player.x, player.y + 15 * u, 18 * u * shadowScale, 7.8 * u * shadowScale, 0, 0, TAU);
      ctx.stroke();
    }

    if (isSlowed) {
      ctx.fillStyle = 'rgba(88, 255, 58, 0.48)';
      ctx.strokeStyle = '#2d8f16';
      ctx.lineWidth = 1.4 * u;
      ctx.beginPath();
      ctx.ellipse(player.x, player.y + 15 * u, 18 * u, 8 * u, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    // Indicador discreto de direção no chão
    ctx.save();
    ctx.translate(player.x, player.y + 14 * u);
    ctx.rotate(player.angle);
    ctx.fillStyle = 'rgba(255, 244, 196, 0.42)';
    ctx.beginPath();
    ctx.moveTo(22 * u, 0);
    ctx.lineTo(15 * u, -4 * u);
    ctx.lineTo(15 * u, 4 * u);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const spd = Math.hypot(player.vx, player.vy);
    const isMoving = spd > 18 * u;
    const step = isMoving ? Math.sin(player.walkPhase) : 0;
    const walkBounce = isMoving ? Math.abs(Math.sin(player.walkPhase)) * 2.6 * u : Math.sin(perfTime * 3.2) * 0.8 * u;
    const totalLift = (hopOffset > 0 ? hopOffset : walkBounce);
    const grabReach = player.grabVisualTimer > 0
      ? Math.sin((player.grabVisualTimer / 0.25) * Math.PI) * 9 * u
      : 0;

    ctx.save();
    ctx.translate(player.x, player.y - totalLift);
    ctx.scale(player.facingX, 1);

    // Inclinação aerodinâmica para frente durante a Corrida Rápida do Sr Miguel
    if (isSpecial && isMiguel) {
      ctx.rotate(0.14);
    }

    // 3) Pernas e botas (dobram alegremente no ar durante o Pulinho Rápido do Sr José)
    const pantsColor = isMiguel ? '#265c8f' : '#5e3c20';
    const isHoppingAir = !isMiguel && hopOffset > 4 * u;
    const legAngleA = isHoppingAir ? -0.58 : -step * 0.44;
    const legAngleB = isHoppingAir ? 0.58 : step * 0.44;

    ctx.save();
    ctx.translate(-3.5 * u, 7 * u);
    ctx.rotate(legAngleA);
    ctx.fillStyle = pantsColor;
    ctx.fillRect(-3 * u, 0, 6 * u, 7 * u);
    ctx.fillStyle = '#4a260e';
    ctx.strokeStyle = '#241104';
    ctx.lineWidth = 1.2 * u;
    ctx.beginPath();
    ctx.roundRect(-3.2 * u, 5.5 * u, 7.8 * u, 4.5 * u, 2 * u);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.translate(4.0 * u, 7 * u);
    ctx.rotate(legAngleB);
    ctx.fillStyle = pantsColor;
    ctx.fillRect(-3 * u, 0, 6 * u, 7 * u);
    ctx.fillStyle = '#592f13';
    ctx.strokeStyle = '#241104';
    ctx.lineWidth = 1.2 * u;
    ctx.beginPath();
    ctx.roundRect(-3.0 * u, 5.5 * u, 8.0 * u, 4.5 * u, 2 * u);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 4) Braço de trás
    const shirtColor = isMiguel ? '#d63e2f' : '#3a8c3e';
    const shirtStroke = isMiguel ? '#5c1811' : '#1b451d';
    ctx.save();
    ctx.translate(6.5 * u, -2 * u);
    ctx.rotate(isHoppingAir ? -0.65 : (-step * 0.45 - (grabReach > 0 ? 0.5 : 0)));
    ctx.fillStyle = shirtColor;
    ctx.strokeStyle = shirtStroke;
    ctx.lineWidth = 1.3 * u;
    ctx.beginPath();
    ctx.roundRect(-2.5 * u, 0, 5.5 * u, 9.5 * u, 2.5 * u);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isMiguel ? '#f5c193' : '#e5ab7a';
    ctx.beginPath();
    ctx.arc(0.5 * u + grabReach * 0.3, 10 * u, 2.8 * u, 0, TAU);
    ctx.fill();
    ctx.restore();

    // 5) Tronco e roupas
    ctx.fillStyle = shirtColor;
    ctx.strokeStyle = '#2b1508';
    ctx.lineWidth = 1.7 * u;
    ctx.beginPath();
    ctx.roundRect(-9.2 * u, -6 * u, 18.4 * u, 15.5 * u, 5.5 * u);
    ctx.fill();
    ctx.stroke();

    if (isMiguel) {
      ctx.fillStyle = '#2f6fa8';
      ctx.beginPath();
      ctx.roundRect(-7.2 * u, -0.5 * u, 14.4 * u, 10 * u, 3 * u);
      ctx.fill();
      ctx.fillRect(-6.8 * u, -6 * u, 3.4 * u, 7 * u);
      ctx.fillRect(3.4 * u, -6 * u, 3.4 * u, 7 * u);

      ctx.fillStyle = '#ffd24c';
      ctx.beginPath();
      ctx.arc(-5.1 * u, 0.2 * u, 1.3 * u, 0, TAU);
      ctx.arc(5.1 * u, 0.2 * u, 1.3 * u, 0, TAU);
      ctx.fill();
    } else {
      ctx.fillStyle = '#784520';
      ctx.beginPath();
      ctx.roundRect(-8.8 * u, -5.5 * u, 5.8 * u, 14.5 * u, 2 * u);
      ctx.roundRect(3.0 * u, -5.5 * u, 5.8 * u, 14.5 * u, 2 * u);
      ctx.fill();

      ctx.fillStyle = '#ffd24c';
      ctx.strokeStyle = '#8c5811';
      ctx.lineWidth = 1 * u;
      ctx.beginPath();
      ctx.moveTo(-4.5 * u, -5.5 * u);
      ctx.lineTo(4.5 * u, -5.5 * u);
      ctx.lineTo(1.2 * u, 1.5 * u);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // 6) Braço da frente
    ctx.save();
    ctx.translate(-6.8 * u, -2 * u);
    ctx.rotate(isHoppingAir ? 0.55 : (step * 0.45 - (grabReach > 0 ? 0.85 : 0)));
    ctx.fillStyle = shirtColor;
    ctx.strokeStyle = shirtStroke;
    ctx.lineWidth = 1.3 * u;
    ctx.beginPath();
    ctx.roundRect(-3 * u, 0, 5.6 * u, 9.5 * u + grabReach * 0.35, 2.5 * u);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = isMiguel ? '#f5c193' : '#e5ab7a';
    ctx.strokeStyle = '#754420';
    ctx.lineWidth = 1 * u;
    ctx.beginPath();
    ctx.arc(-0.2 * u, 10 * u + grabReach * 0.45, 3.0 * u, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 7) Cabeça e Rosto
    const skinColor = isMiguel ? '#f5c193' : '#e5ab7a';
    ctx.fillStyle = skinColor;
    ctx.strokeStyle = '#593216';
    ctx.lineWidth = 1.6 * u;
    ctx.beginPath();
    ctx.arc(0, -13.5 * u, 8.6 * u, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(235, 105, 90, 0.32)';
    ctx.beginPath();
    ctx.arc(5.5 * u, -11.5 * u, 1.8 * u, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#21130a';
    ctx.beginPath();
    ctx.arc(-1.0 * u, -14.2 * u, 1.45 * u, 0, TAU);
    ctx.arc(4.8 * u, -14.2 * u, 1.45 * u, 0, TAU);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-0.6 * u, -14.7 * u, 0.5 * u, 0, TAU);
    ctx.arc(5.2 * u, -14.7 * u, 0.5 * u, 0, TAU);
    ctx.fill();

    if (isMiguel) {
      ctx.strokeStyle = '#ede8e1';
      ctx.lineWidth = 1.6 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-2.8 * u, -16.6 * u);
      ctx.lineTo(0.4 * u, -16.4 * u);
      ctx.moveTo(3.4 * u, -16.4 * u);
      ctx.lineTo(6.4 * u, -16.6 * u);
      ctx.stroke();

      ctx.fillStyle = '#f5f2ed';
      ctx.strokeStyle = '#7d7268';
      ctx.lineWidth = 1.1 * u;
      ctx.beginPath();
      ctx.moveTo(2.0 * u, -11.2 * u);
      ctx.bezierCurveTo(0 * u, -13.0 * u, -5.0 * u, -12.0 * u, -6.2 * u, -9.5 * u);
      ctx.bezierCurveTo(-3.5 * u, -8.2 * u, 0.2 * u, -9.2 * u, 2.0 * u, -10.0 * u);
      ctx.bezierCurveTo(3.8 * u, -9.2 * u, 7.2 * u, -8.2 * u, 8.6 * u, -9.8 * u);
      ctx.bezierCurveTo(7.8 * u, -12.2 * u, 4.0 * u, -13.0 * u, 2.0 * u, -11.2 * u);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.strokeStyle = '#331e10';
      ctx.lineWidth = 1.2 * u;
      ctx.beginPath();
      ctx.arc(-1.0 * u, -14.2 * u, 2.7 * u, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(4.8 * u, -14.2 * u, 2.7 * u, 0, TAU);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(1.7 * u, -14.2 * u);
      ctx.lineTo(2.1 * u, -14.2 * u);
      ctx.stroke();

      ctx.fillStyle = '#593217';
      ctx.beginPath();
      ctx.moveTo(-6.8 * u, -11.5 * u);
      ctx.quadraticCurveTo(1.8 * u, -9.8 * u, 8.2 * u, -11.5 * u);
      ctx.quadraticCurveTo(7.4 * u, -4.5 * u, 1.2 * u, -4.5 * u);
      ctx.quadraticCurveTo(-5.8 * u, -4.8 * u, -6.8 * u, -11.5 * u);
      ctx.fill();
    }

    // 8) Chapéu de palha no topo
    ctx.save();
    ctx.translate(0, -20.5 * u);
    ctx.rotate(-0.05);

    const brimColor = isMiguel ? '#ebc163' : '#cfa052';
    const crownColor = isMiguel ? '#f7d883' : '#e0b469';
    const ribbonColor = isMiguel ? '#c92e24' : '#236e38';

    ctx.fillStyle = brimColor;
    ctx.strokeStyle = '#6b4411';
    ctx.lineWidth = 1.6 * u;
    ctx.beginPath();
    ctx.ellipse(0, 1.5 * u, 15.8 * u, 4.6 * u, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = crownColor;
    ctx.beginPath();
    ctx.moveTo(-9.2 * u, 0.8 * u);
    ctx.quadraticCurveTo(-8.5 * u, -8.5 * u, 0, -8.5 * u);
    ctx.quadraticCurveTo(8.5 * u, -8.5 * u, 9.2 * u, 0.8 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = ribbonColor;
    ctx.lineWidth = 2.8 * u;
    ctx.beginPath();
    ctx.moveTo(-8.8 * u, 0.2 * u);
    ctx.quadraticCurveTo(0, 2.0 * u, 8.8 * u, 0.2 * u);
    ctx.stroke();
    ctx.restore();

    if (isSlowed) {
      ctx.fillStyle = 'rgba(92, 255, 62, 0.78)';
      ctx.beginPath();
      ctx.arc(-4 * u, 2 * u, 3.8 * u, 0, TAU);
      ctx.arc(4.5 * u, -1 * u, 3.0 * u, 0, TAU);
      ctx.arc(-7 * u, -20 * u, 2.8 * u, 0, TAU);
      ctx.fill();
    }

    ctx.restore();

    if (isSlowed || player.stunTimer > 0) {
      ctx.save();
      if (player.stunTimer > 0) {
        ctx.fillStyle = 'rgba(90, 255, 58, 0.45)';
        ctx.strokeStyle = '#1e780c';
        ctx.lineWidth = 2 * u;
        ctx.beginPath();
        ctx.ellipse(player.x, player.y + 6 * u, 16 * u, 13 * u, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }
      ctx.font = `900 ${Math.round(11.5 * u)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3 * u;
      ctx.strokeStyle = '#123608';
      ctx.fillStyle = '#80ff5e';
      const labelY = player.y - 34 * u - totalLift;
      const statusLabel = player.stunTimer > 0 ? 'PARALISADO!' : 'GOSMA! LENTO';
      ctx.strokeText(statusLabel, player.x, labelY);
      ctx.fillText(statusLabel, player.x, labelY);
      ctx.restore();
    }
  }

  function drawAlienAndSlime() {
    const u = viewport.unit;

    slimePuddles.forEach((sp) => {
      const fade = sp.life > sp.maxLife - 0.8 ? (sp.maxLife - sp.life) / 0.8 : 1;
      const pulse = 1 + Math.sin(perfTime * 7 + sp.seed) * 0.06;

      ctx.save();
      ctx.globalAlpha = clamp(fade * 0.85, 0, 1);
      ctx.translate(sp.x, sp.y);
      ctx.scale(pulse, pulse * 0.65);

      ctx.fillStyle = '#3bd622';
      ctx.strokeStyle = '#1e780f';
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.arc(0, 0, sp.radius, 0, TAU);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#8cff69';
      ctx.beginPath();
      ctx.arc(-sp.radius * 0.3, -sp.radius * 0.2, sp.radius * 0.35, 0, TAU);
      ctx.arc(sp.radius * 0.32, sp.radius * 0.22, sp.radius * 0.22, 0, TAU);
      ctx.fill();
      ctx.restore();
    });

    slimeBalls.forEach((sb) => {
      const p = clamp(sb.timer / sb.duration, 0, 1);
      const groundX = lerp(sb.startX, sb.targetX, p);
      const groundY = lerp(sb.startY, sb.targetY, p);

      ctx.save();
      ctx.strokeStyle = 'rgba(110, 255, 75, 0.52)';
      ctx.lineWidth = 1.8 * u;
      ctx.beginPath();
      ctx.ellipse(sb.targetX, sb.targetY, 15 * u, 9 * u, 0, 0, TAU);
      ctx.stroke();

      ctx.fillStyle = 'rgba(15, 45, 10, 0.28)';
      ctx.beginPath();
      ctx.ellipse(groundX, groundY, 8 * u, 4.8 * u, 0, 0, TAU);
      ctx.fill();

      const wobble = Math.sin(perfTime * 24) * 1.4 * u;
      const grad = ctx.createRadialGradient(sb.x - 2 * u, sb.y - 2 * u, 1 * u, sb.x, sb.y, 9 * u);
      grad.addColorStop(0, '#d8ff9e');
      grad.addColorStop(0.55, '#59ff38');
      grad.addColorStop(1, '#229c11');

      ctx.fillStyle = grad;
      ctx.strokeStyle = '#155c09';
      ctx.lineWidth = 1.4 * u;
      ctx.beginPath();
      ctx.ellipse(sb.x, sb.y, 8.2 * u + wobble, 7.0 * u - wobble * 0.6, p * 4, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Tiros rápidos das metralhadoras de gosma dos ETs
    slimeBullets.forEach((b) => {
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.atan2(b.vy, b.vx));

      ctx.fillStyle = 'rgba(85, 255, 58, 0.35)';
      ctx.beginPath();
      ctx.ellipse(-6 * u, 0, 8 * u, 3.2 * u, 0, 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#7dff57';
      ctx.strokeStyle = '#18630a';
      ctx.lineWidth = 1.2 * u;
      ctx.beginPath();
      ctx.ellipse(0, 0, 6.2 * u, 3.6 * u, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    // Helper para desenhar corpo do ET (normal fixo ou armado com metralhadora de gosma)
    const drawAlienCharacter = (x, y, side, opts) => {
      const facing = side === -1 ? 1 : -1;
      const bob = Math.sin(perfTime * 8 + y * 0.05) * 2 * u;

      ctx.save();
      ctx.translate(x, y + bob);
      ctx.scale(facing, 1);

      // Sombra
      ctx.fillStyle = 'rgba(12, 28, 10, 0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 15 * u, 13 * u, 5.5 * u, 0, 0, TAU);
      ctx.fill();

      // Traje espacial
      ctx.fillStyle = opts.hasMinigun ? '#4c268a' : '#6c3bb8';
      ctx.strokeStyle = '#2d1457';
      ctx.lineWidth = 1.6 * u;
      ctx.beginPath();
      ctx.roundRect(-8 * u, 0, 16 * u, 14 * u, 5 * u);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#cfdce8';
      ctx.beginPath();
      ctx.ellipse(0, 1 * u, 8.5 * u, 3 * u, 0, 0, TAU);
      ctx.fill();

      // Antenas luminosas
      ctx.strokeStyle = '#3ca127';
      ctx.lineWidth = 1.8 * u;
      ctx.beginPath();
      ctx.moveTo(-4 * u, -20 * u);
      ctx.lineTo(-7 * u, -26 * u);
      ctx.moveTo(4 * u, -20 * u);
      ctx.lineTo(7 * u, -26 * u);
      ctx.stroke();

      ctx.fillStyle = opts.hasMinigun ? '#ff5e5e' : '#7dff59';
      ctx.beginPath();
      ctx.arc(-7 * u, -26.5 * u, 2.4 * u, 0, TAU);
      ctx.arc(7 * u, -26.5 * u, 2.4 * u, 0, TAU);
      ctx.fill();

      // Cabeça verde do ET
      const headGrad = ctx.createRadialGradient(2 * u, -13 * u, 2 * u, 0, -11 * u, 13 * u);
      headGrad.addColorStop(0, '#a8ff78');
      headGrad.addColorStop(0.65, '#56cc3b');
      headGrad.addColorStop(1, '#2f851e');

      ctx.fillStyle = headGrad;
      ctx.strokeStyle = '#1d5711';
      ctx.lineWidth = 1.6 * u;
      ctx.beginPath();
      ctx.ellipse(0, -11.5 * u, 11 * u, 10 * u, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      // Olhos cósmicos (ou visor tático vermelho nos ETs da emboscada)
      if (opts.hasMinigun) {
        ctx.fillStyle = '#ff3838';
        ctx.strokeStyle = '#5c0b0b';
        ctx.lineWidth = 1.2 * u;
        ctx.beginPath();
        ctx.roundRect(-7.5 * u, -14.2 * u, 16 * u, 5.2 * u, 2.6 * u);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = 'rgba(255, 220, 220, 0.65)';
        ctx.fillRect(-5 * u, -13.2 * u, 8 * u, 1.4 * u);
      } else {
        ctx.fillStyle = '#11161c';
        ctx.beginPath();
        ctx.ellipse(-3.5 * u, -11 * u, 3.2 * u, 4.5 * u, -0.28, 0, TAU);
        ctx.ellipse(4.5 * u, -11 * u, 3.2 * u, 4.5 * u, 0.28, 0, TAU);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-2.5 * u, -12.8 * u, 1.1 * u, 0, TAU);
        ctx.arc(5.3 * u, -12.8 * u, 1.1 * u, 0, TAU);
        ctx.fill();
      }

      // Boca
      ctx.strokeStyle = '#194d0e';
      ctx.lineWidth = 1.3 * u;
      ctx.beginPath();
      ctx.arc(1 * u, -6.5 * u, 3.2 * u, 0.15, Math.PI - 0.15);
      ctx.stroke();

      if (opts.hasMinigun) {
        // Metralhadora de gosma verde com tambor giratório e recuo
        const kick = (opts.recoil || 0) * 3.5 * u;
        ctx.save();
        ctx.translate(4 * u - kick, 3 * u);

        // Corpo metálico da metralhadora
        ctx.fillStyle = '#4f5d6b';
        ctx.strokeStyle = '#202830';
        ctx.lineWidth = 1.4 * u;
        ctx.beginPath();
        ctx.roundRect(-2 * u, -3.5 * u, 13 * u, 7.5 * u, 2.2 * u);
        ctx.fill();
        ctx.stroke();

        // Tanque transparente cheio de gosma verde brilhante em cima da arma
        ctx.fillStyle = '#5eff3d';
        ctx.strokeStyle = '#1b690c';
        ctx.lineWidth = 1.2 * u;
        ctx.beginPath();
        ctx.roundRect(1 * u, -7.8 * u, 7.5 * u, 4.8 * u, 2 * u);
        ctx.fill();
        ctx.stroke();

        // Canos da metralhadora
        ctx.fillStyle = '#8b9bab';
        ctx.strokeStyle = '#232c36';
        ctx.lineWidth = 1.1 * u;
        ctx.fillRect(10.5 * u, -2.8 * u, 8 * u, 2.1 * u);
        ctx.strokeRect(10.5 * u, -2.8 * u, 8 * u, 2.1 * u);
        ctx.fillRect(10.5 * u, 0.4 * u, 8 * u, 2.1 * u);
        ctx.strokeRect(10.5 * u, 0.4 * u, 8 * u, 2.1 * u);

        // Clarão verde na ponta ao disparar
        if (opts.recoil > 0.4) {
          ctx.fillStyle = 'rgba(130, 255, 85, 0.85)';
          ctx.beginPath();
          ctx.arc(20 * u, 0, 4.5 * u, 0, TAU);
          ctx.fill();
        }
        ctx.restore();
      } else {
        // Mão segurando a bola de gosma verde do ET fixo
        ctx.fillStyle = '#56cc3b';
        ctx.strokeStyle = '#1d5711';
        ctx.lineWidth = 1.3 * u;
        ctx.beginPath();
        ctx.arc(11.5 * u, 2 * u, 3.5 * u, 0, TAU);
        ctx.fill();
        ctx.stroke();

        if (opts.holdingSlime) {
          ctx.fillStyle = '#6aff47';
          ctx.strokeStyle = '#1c6e0a';
          ctx.beginPath();
          ctx.arc(14 * u, -2 * u, 5.5 * u, 0, TAU);
          ctx.fill();
          ctx.stroke();
        }
      }

      ctx.restore();
    };

    // 3) ET fixo na lateral jogando gosmas
    if (alien.active && !alienAmbush.active) {
      const windingUp = alien.phase === 'fixed' && alien.windupTimer > 0;
      drawAlienCharacter(alien.x, alien.y, alien.side, {
        hasMinigun: false,
        holdingSlime: windingUp
      });

      if (windingUp) {
        ctx.save();
        ctx.font = `900 ${Math.round(15 * u)}px "Trebuchet MS", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.2 * u;
        ctx.strokeStyle = '#1b4a0c';
        ctx.fillStyle = '#8cff66';
        ctx.strokeText('!', alien.x, alien.y - 32 * u);
        ctx.fillText('!', alien.x, alien.y - 32 * u);
        ctx.restore();
      }
    }

    // 4) Esquadrão de ETs com metralhadoras de gosma durante a emboscada "ETS ATACAR!"
    if (alienAmbush.active) {
      alienAmbush.squad.forEach((et) => {
        drawAlienCharacter(et.x, et.y, et.side, {
          hasMinigun: true,
          recoil: et.recoil
        });
      });
    }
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

    ctx.fillStyle = 'rgba(12, 28, 12, 0.32)';
    ctx.beginPath();
    ctx.ellipse(groundX, groundY + 4 * u, 32 * u, 18 * u, 0, 0, TAU);
    ctx.fill();

    if (ufo.phase === 'beam') {
      const t = clamp(ufo.timer / ufo.duration, 0, 1);
      const beamAlpha = Math.sin(Math.min(1, t * 7) * (Math.PI * 0.5)) *
        (t > 0.88 ? (1 - t) / 0.12 : 1);

      const groundGlow = ctx.createRadialGradient(groundX, groundY, 4 * u, groundX, groundY, 42 * u);
      groundGlow.addColorStop(0, `rgba(140, 255, 224, ${0.65 * beamAlpha})`);
      groundGlow.addColorStop(0.55, `rgba(48, 242, 194, ${0.32 * beamAlpha})`);
      groundGlow.addColorStop(1, 'rgba(48, 242, 194, 0)');
      ctx.fillStyle = groundGlow;
      ctx.beginPath();
      ctx.ellipse(groundX, groundY, 42 * u, 26 * u, 0, 0, TAU);
      ctx.fill();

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

      const dp = ufo.roosterDropProgress;
      if (dp > 0) {
        const roosterY = lerp(saucerY + 10 * u, groundY, dp);
        const roosterScale = lerp(0.55, 1.0, dp);

        ctx.fillStyle = `rgba(15, 35, 12, ${0.28 * dp})`;
        ctx.beginPath();
        ctx.ellipse(groundX, groundY + 8 * u, 12 * u * dp, 6 * u * dp, 0, 0, TAU);
        ctx.fill();

        ctx.fillStyle = `rgba(130, 255, 224, ${(1 - dp * 0.5) * 0.38})`;
        ctx.beginPath();
        ctx.arc(groundX, roosterY, 18 * u * roosterScale, 0, TAU);
        ctx.fill();

        drawRooster34(
          groundX,
          roosterY,
          Math.cos(ufo.nextRoosterAngle) >= 0 ? 1 : -1,
          perfTime * 24,
          true,
          0,
          false,
          roosterScale
        );
      }
    }

    ctx.save();
    ctx.translate(saucerX, saucerY);
    ctx.rotate(ufo.tilt);

    ctx.fillStyle = '#52ffd1';
    ctx.beginPath();
    ctx.ellipse(0, 7.5 * u, 13 * u, 5.5 * u, 0, 0, TAU);
    ctx.fill();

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

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.3 * u;
    ctx.beginPath();
    ctx.ellipse(0, -1.5 * u, 24 * u, 10 * u, 0, 0, TAU);
    ctx.stroke();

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

    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.beginPath();
    ctx.ellipse(-5.5 * u, -10 * u, 5.2 * u, 2.3 * u, -0.35, 0, TAU);
    ctx.fill();

    ctx.restore();
  }

  function drawAmbientSceneryAndWeather(layer) {
    const u = viewport.unit;

    if (layer === 'ground') {
      if (weather.intensity > 0.08) {
        const fL = arena.fenceLeft;
        const fT = arena.fenceTop;
        const fW = arena.fenceRight - fL;
        const fH = arena.fenceBottom - fT;

        ctx.save();
        ctx.fillStyle = `rgba(118, 198, 240, ${0.32 * weather.intensity})`;
        farmDecor.dirtPatches.forEach((dp, idx) => {
          if (idx % 2 === 0) {
            const cx = fL + 28 * u + dp.nx * Math.max(20, fW - 56 * u);
            const cy = fT + 28 * u + dp.ny * Math.max(20, fH - 56 * u);
            ctx.beginPath();
            ctx.ellipse(cx, cy, dp.scaleX * 0.36 * u, dp.scaleY * 0.30 * u, 0.25, 0, TAU);
            ctx.fill();
          }
        });

        weather.ripples.forEach((rp) => {
          const t = rp.life / rp.maxLife;
          ctx.strokeStyle = `rgba(200, 240, 255, ${(1 - t) * 0.55 * weather.intensity})`;
          ctx.lineWidth = 1.1 * u;
          ctx.beginPath();
          ctx.ellipse(rp.x, rp.y, rp.maxR * t, rp.maxR * t * 0.55, 0, 0, TAU);
          ctx.stroke();
        });
        ctx.restore();
      }
      return;
    }

    if (weather.intensity < 0.35) {
      const bfAlpha = 1 - weather.intensity / 0.35;
      butterflies.forEach((bf) => {
        const flap = Math.abs(Math.sin(bf.phase)) * 4.2 * u + 1.2 * u;
        ctx.save();
        ctx.globalAlpha = bfAlpha * 0.9;
        ctx.translate(bf.x, bf.y);
        ctx.rotate(bf.angle);
        ctx.fillStyle = bf.color;
        ctx.beginPath();
        ctx.ellipse(0, -2.5 * u, 2.8 * u, flap, 0.2, 0, TAU);
        ctx.ellipse(0, 2.5 * u, 2.8 * u, flap, -0.2, 0, TAU);
        ctx.fill();
        ctx.restore();
      });
    }

    if (weather.intensity > 0.03) {
      ctx.save();
      ctx.fillStyle = `rgba(18, 42, 68, ${0.22 * weather.intensity})`;
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      ctx.strokeStyle = `rgba(195, 234, 255, ${0.52 * weather.intensity})`;
      ctx.lineWidth = 1.4 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      weather.drops.forEach((d) => {
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * 0.22, d.y + d.len);
      });
      ctx.stroke();

      if (weather.lightningAlpha > 0) {
        ctx.fillStyle = `rgba(230, 248, 255, ${weather.lightningAlpha})`;
        ctx.fillRect(0, 0, viewport.width, viewport.height);
      }
      ctx.restore();
    }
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
      } else if (p.type === 'slime') {
        ctx.save();
        ctx.globalAlpha = fade * 0.9;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * fade, 0, TAU);
        ctx.fill();
        ctx.restore();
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

    floatingTexts.forEach((ft) => {
      const t = ft.life / ft.maxLife;
      const alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
      const popScale = t < 0.16
        ? lerp(0.65, 1.12, t / 0.16)
        : lerp(1.12, 1.0, Math.min(1, (t - 0.16) / 0.2));

      ctx.save();
      ctx.translate(ft.x, ft.y);
      ctx.scale(popScale, popScale);
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.font = `900 ${Math.round(18.5 * u)}px "Trebuchet MS", "Segoe UI", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.lineWidth = 4.5 * u;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = ft.strokeColor || '#3d1e08';
      ctx.strokeText(ft.text, 0, 0);

      ctx.fillStyle = ft.fillColor || '#ffe45e';
      ctx.fillText(ft.text, 0, 0);
      ctx.restore();
    });
  }

  function renderFrame() {
    ctx.drawImage(groundCache, 0, 0, viewport.width, viewport.height);
    drawAmbientSceneryAndWeather('ground');
    drawAlienAndSlime();

    const drawRoosterNow = () => {
      if (!rooster.active) return;
      const u = viewport.unit;
      ctx.fillStyle = 'rgba(16, 34, 9, 0.28)';
      ctx.beginPath();
      ctx.ellipse(rooster.x, rooster.y + 11 * u, 11.5 * u, 5 * u, 0, 0, TAU);
      ctx.fill();

      drawRooster34(
        rooster.x,
        rooster.y,
        rooster.facingX,
        rooster.runPhase,
        rooster.state === 'flee',
        rooster.peckPhase,
        rooster.state === 'peck',
        1
      );
    };

    if (rooster.active && rooster.y < player.y) {
      drawRoosterNow();
      drawFarmer34();
    } else {
      drawFarmer34();
      drawRoosterNow();
    }

    drawUfoAndBeam();
    drawParticlesAndFloatingTexts();
    drawAmbientSceneryAndWeather('sky');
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

    const dt = clamp((timestamp - lastFrameTime) / 1000, 0, 0.05);
    lastFrameTime = timestamp;
    perfTime += dt;

    updatePlayer(dt);
    updateRooster(dt);
    updateAlienAndSlime(dt);
    updateUfo(dt);
    updateWeather(dt);
    updateParticlesAndTexts(dt);

    renderFrame();

    requestAnimationFrame(gameLoop);
  }

  /* ------------------------------------------------------------------------
     12. FLUXO DE TELAS: VALIDAR NOME, INICIAR PARTIDA E VOLTAR AO MENU
     ------------------------------------------------------------------------ */
  function validatePlayerName() {
    const typed = playerNameInput.value.trim();
    if (!typed) {
      SoundFX.unlock();
      SoundFX.playErrorKnock();
      nameErrorMsg.classList.remove('hidden');
      playerNameInput.classList.remove('input-invalid');
      void playerNameInput.offsetWidth;
      playerNameInput.classList.add('input-invalid');
      playerNameInput.focus();
      return null;
    }

    nameErrorMsg.classList.add('hidden');
    playerNameInput.classList.remove('input-invalid');
    return typed.slice(0, 14);
  }

  function startGame() {
    if (gameRunning) return;

    const validName = validatePlayerName();
    if (!validName) return;

    currentPlayerName = validName;
    try {
      localStorage.setItem(STORAGE_KEY_NAME, currentPlayerName);
    } catch (_) {}

    playerNameInput.blur();
    SoundFX.unlock();
    SoundFX.playWoodClick();

    recordPlayerScoreInRank(currentPlayerName, selectedCharId, 0);

    startScreen.classList.add('hidden');
    gameScreen.classList.remove('hidden');
    activeFarmerDisplay.textContent = CHARACTERS[selectedCharId].name;

    score = 0;
    updateScoreUI(false, false);

    arenaInitialized = false;
    resizeAndReposition();

    player.x = arena.minX + arena.width * 0.5;
    player.y = arena.minY + arena.height * 0.50;
    player.vx = 0;
    player.vy = 0;
    player.angle = 0;
    player.facingX = 1;
    player.cooldownTimer = 0;
    player.grabActiveTimer = 0;
    player.grabVisualTimer = 0;
    player.lungeSpeed = 0;
    player.slowTimer = 0;
    player.stunTimer = 0;
    player.stunGraceTimer = 0;
    player.specialActiveTimer = 0;
    player.specialCooldownTimer = 0;
    player.specialHopPhase = 0;
    player.specialHopOffset = 0;
    player.trailHistory.length = 0;
    syncSpecialButtonUI();

    particles.length = 0;
    floatingTexts.length = 0;
    slimeBalls.length = 0;
    slimeBullets.length = 0;
    slimePuddles.length = 0;
    ufo.active = false;
    alien.active = false;
    alien.respawnCooldown = 3.0;
    alienAmbush.active = false;
    alienAmbush.bannerTimer = 0;
    alienAmbush.squad.length = 0;
    radioAlertBanner.classList.add('hidden');

    resetWeather();
    initButterflies();
    spawnInitialRooster();

    gameRunning = true;
    lastFrameTime = 0;
    requestAnimationFrame(gameLoop);
  }

  function returnToMenu() {
    if (!gameRunning) return;

    SoundFX.unlock();
    SoundFX.playWoodClick();
    SoundFX.setRainIntensity(0);

    recordPlayerScoreInRank(currentPlayerName, selectedCharId, score);
    updateScoreUI(false, false);

    gameRunning = false;
    resetJoystick();
    input.catchPointers.clear();
    input.specialPointers.clear();
    catchBtn.classList.remove('is-pressed', 'is-cooldown');
    specialBtn.classList.remove('is-pressed', 'is-active-special', 'is-recharging');
    elNinoBanner.classList.add('hidden');
    radioAlertBanner.classList.add('hidden');
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }

    gameScreen.classList.add('hidden');
    startScreen.classList.remove('hidden');
  }

  playerNameInput.addEventListener('input', () => {
    if (playerNameInput.value.trim()) {
      nameErrorMsg.classList.add('hidden');
      playerNameInput.classList.remove('input-invalid');
    }
  });

  playerNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      startGame();
    }
  });

  charMiguelBtn.addEventListener('click', () => selectCharacter('miguel', true));
  charJoseBtn.addEventListener('click', () => selectCharacter('jose', true));

  startBtn.addEventListener('pointerdown', () => {
    SoundFX.unlock();
  });
  startBtn.addEventListener('touchstart', () => {
    SoundFX.unlock();
  }, { passive: true });
  startBtn.addEventListener('click', startGame);

  backMenuBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    returnToMenu();
  });
  backMenuBtn.addEventListener('click', () => {
    returnToMenu();
  });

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

  // Eventos do Painel Admin (login, formulário mobile e fechamento do modal)
  adminBtn.addEventListener('click', openAdminModal);
  adminCancelBtn.addEventListener('click', closeAdminModal);
  adminLoginForm.addEventListener('submit', (e) => {
    e.preventDefault();
    submitAdminLogin();
  });
  adminModal.addEventListener('click', (e) => {
    if (e.target === adminModal) closeAdminModal();
  });
  adminUserInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      adminPassInput.focus();
    }
  });

  // Sincroniza em tempo real entre abas abertas no mesmo navegador
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY_RANK || e.key === STORAGE_KEY_RECORD || e.key === STORAGE_KEY_RECORD_HOLDER) {
      loadSavedData();
    }
  });

  loadSavedData();
  CloudRank.start();
})();
