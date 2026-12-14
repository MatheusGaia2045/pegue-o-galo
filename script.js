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
  const charRangoBtn = document.getElementById('charRangoBtn');
  const charRanchoBtn = document.getElementById('charRanchoBtn');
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
  const catchBtnInner = catchBtn.querySelector('.catch-btn-inner');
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
      specialCallout: 'CORRIDA RÁPIDA!',
      actionLabel: 'PEGAR',
      weapon: 'melee'
    },
    jose: {
      id: 'jose',
      name: 'Sr José',
      specialShort: 'PULINHO',
      specialCallout: 'PULINHO RÁPIDO!',
      actionLabel: 'PEGAR',
      weapon: 'melee'
    },
    rango: {
      id: 'rango',
      name: 'Rango',
      specialShort: 'RAJADA',
      specialCallout: 'RAJADA TURBO!',
      actionLabel: 'ATIRAR',
      weapon: 'gun'
    },
    rancho: {
      id: 'rancho',
      name: 'Rancho',
      specialShort: 'MACHADOS',
      specialCallout: 'CHUVA DE MACHADOS!',
      actionLabel: 'LANÇAR',
      weapon: 'hatchet'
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
      const validCharId = CHARACTERS[entry.char] ? entry.char : 'miguel';
      dotSpan.className = `rank-char-dot is-${validCharId}`;
      const charText = document.createElement('span');
      charText.textContent = CHARACTERS[validCharId].name;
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

    const charButtons = [
      { id: 'miguel', el: charMiguelBtn },
      { id: 'jose', el: charJoseBtn },
      { id: 'rango', el: charRangoBtn },
      { id: 'rancho', el: charRanchoBtn }
    ];
    charButtons.forEach((btn) => {
      if (!btn.el) return;
      const isSelected = btn.id === charId;
      btn.el.classList.toggle('is-selected', isSelected);
      btn.el.setAttribute('aria-checked', isSelected ? 'true' : 'false');
    });

    activeFarmerDisplay.textContent = CHARACTERS[charId].name;
    specialBtnLabel.textContent = CHARACTERS[charId].specialShort;
    if (catchBtnInner) {
      catchBtnInner.textContent = CHARACTERS[charId].actionLabel || 'PEGAR';
    }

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

    // Som de água/mergulho no rio
    function playSplash() {
      const c = getReadyContext();
      if (!c || !noiseBuffer) return;
      const now = c.currentTime + 0.005;
      const dur = 0.28;

      const noise = c.createBufferSource();
      noise.buffer = noiseBuffer;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 1.4;
      bp.frequency.setValueAtTime(1100, now);
      bp.frequency.exponentialRampToValueAtTime(340, now + dur);

      const gain = c.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      noise.connect(bp);
      bp.connect(gain);
      gain.connect(masterGain);
      noise.start(now);
      noise.stop(now + dur + 0.02);
    }

    // Som poderoso ao montar no Jacaré (imune à gosma!)
    function playMountJacare() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;

      const notes = [196, 247, 294, 392];
      notes.forEach((f, idx) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        const t0 = now + idx * 0.055;
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, t0);

        const lp = c.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 950;

        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.22, t0 + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);

        osc.connect(lp);
        lp.connect(gain);
        gain.connect(masterGain);
        osc.start(t0);
        osc.stop(t0 + 0.18);
      });
    }

    // Som alegre e veloz ao montar na Capivara!
    function playMountCapivara() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;

      const notes = [330, 440, 554.37, 659.25];
      notes.forEach((f, idx) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        const t0 = now + idx * 0.05;
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f, t0);

        gain.gain.setValueAtTime(0.001, t0);
        gain.gain.linearRampToValueAtTime(0.24, t0 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);

        osc.connect(gain);
        gain.connect(masterGain);
        osc.start(t0);
        osc.stop(t0 + 0.2);
      });
    }

    // Som de rajada de ventania / furacão do El Niño
    function playWindGust() {
      const c = getReadyContext();
      if (!c || !noiseBuffer) return;
      const now = c.currentTime + 0.005;
      const dur = 0.95;

      const noise = c.createBufferSource();
      noise.buffer = noiseBuffer;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 3.2;
      bp.frequency.setValueAtTime(280, now);
      bp.frequency.exponentialRampToValueAtTime(680, now + dur * 0.45);
      bp.frequency.exponentialRampToValueAtTime(240, now + dur);

      const gain = c.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.20, now + 0.25);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      noise.connect(bp);
      bp.connect(gain);
      gain.connect(masterGain);
      noise.start(now);
      noise.stop(now + dur + 0.03);
    }

    // Disparo rápido e seco da metralhadora do Rango (militar)
    function playArmyGunShot() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;

      // Estalo de pólvora (ruído bandpass curto)
      if (noiseBuffer) {
        const noise = c.createBufferSource();
        noise.buffer = noiseBuffer;
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1650 + Math.random() * 250, now);
        bp.Q.value = 1.6;

        const nGain = c.createGain();
        nGain.gain.setValueAtTime(0.001, now);
        nGain.gain.linearRampToValueAtTime(0.24, now + 0.004);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(masterGain);
        noise.start(now);
        noise.stop(now + 0.075);
      }

      // Batida grave curta da metralhadora
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(210 + Math.random() * 35, now);
      osc.frequency.exponentialRampToValueAtTime(68, now + 0.055);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.068);
    }

    // Arremesso giratório do machadinho do Rancho (cozinheiro)
    function playHatchetThrow() {
      const c = getReadyContext();
      if (!c) return;
      const now = c.currentTime + 0.005;

      if (noiseBuffer) {
        const noise = c.createBufferSource();
        noise.buffer = noiseBuffer;
        const bp = c.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 2.6;
        bp.frequency.setValueAtTime(520, now);
        bp.frequency.exponentialRampToValueAtTime(1750, now + 0.08);
        bp.frequency.exponentialRampToValueAtTime(680, now + 0.16);

        const nGain = c.createGain();
        nGain.gain.setValueAtTime(0.001, now);
        nGain.gain.linearRampToValueAtTime(0.20, now + 0.03);
        nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);

        noise.connect(bp);
        bp.connect(nGain);
        nGain.connect(masterGain);
        noise.start(now);
        noise.stop(now + 0.18);
      }

      // Brilho metálico suave da lâmina girando
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(980, now);
      osc.frequency.exponentialRampToValueAtTime(1480, now + 0.07);
      osc.frequency.exponentialRampToValueAtTime(760, now + 0.14);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      osc.connect(gain);
      gain.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.16);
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
      playSplash,
      playMountJacare,
      playMountCapivara,
      playWindGust,
      playArmyGunShot,
      playHatchetThrow,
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
    landMaxY: 425,
    riverTop: 430,
    riverBottom: 492,
    riverY: 461,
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
    drawRiverBaseAndBridge(groundCtx, fL, fR, u);
    drawWoodenFences(groundCtx, fL, fT, fR, fB, u);

    // Faixa rústica abaixo da cerca inferior reservada para os controles no celular
    if (h - fB > 18) {
      const dockGrad = groundCtx.createLinearGradient(0, fB + 4 * u, 0, h);
      dockGrad.addColorStop(0, 'rgba(26, 52, 14, 0.36)');
      dockGrad.addColorStop(0.28, 'rgba(30, 58, 18, 0.56)');
      dockGrad.addColorStop(1, 'rgba(22, 42, 13, 0.72)');
      groundCtx.fillStyle = dockGrad;
      groundCtx.fillRect(0, fB + 4 * u, w, h - (fB + 4 * u));
    }
  }

  function drawRiverBaseAndBridge(g, fL, fR, u) {
    const rTop = arena.riverTop;
    const rBot = arena.riverBottom;
    const rH = Math.max(24 * u, rBot - rTop);
    const fW = fR - fL;

    g.save();
    // Margem arenosa/barrenta superior e inferior do rio
    g.fillStyle = '#c29963';
    g.beginPath();
    g.moveTo(fL, rTop - 5 * u);
    for (let x = fL; x <= fR; x += 28 * u) {
      const wave = Math.sin(x * 0.03) * 3.5 * u;
      g.lineTo(x, rTop - 4 * u + wave);
    }
    g.lineTo(fR, rBot + 4 * u);
    g.lineTo(fL, rBot + 4 * u);
    g.closePath();
    g.fill();

    // Água azul-turquesa viva do rio da roça
    const waterGrad = g.createLinearGradient(0, rTop, 0, rBot);
    waterGrad.addColorStop(0, '#3ab0db');
    waterGrad.addColorStop(0.45, '#258fc2');
    waterGrad.addColorStop(1, '#1c6f9c');

    g.fillStyle = waterGrad;
    g.beginPath();
    g.moveTo(fL, rTop + 2 * u);
    for (let x = fL; x <= fR; x += 26 * u) {
      const wave = Math.sin(x * 0.03) * 3.2 * u;
      g.lineTo(x, rTop + 2 * u + wave);
    }
    g.lineTo(fR, rBot);
    g.lineTo(fL, rBot);
    g.closePath();
    g.fill();

    // Brilho claro da espuma rasa nas margens
    g.strokeStyle = 'rgba(210, 245, 255, 0.45)';
    g.lineWidth = 2 * u;
    g.beginPath();
    g.moveTo(fL, rTop + 4 * u);
    for (let x = fL; x <= fR; x += 26 * u) {
      const wave = Math.sin(x * 0.03) * 3.2 * u;
      g.lineTo(x, rTop + 4 * u + wave);
    }
    g.stroke();

    // Vitórias-régias (lily pads) com florzinhas no rio
    const lilySpots = [0.16, 0.34, 0.68, 0.84];
    lilySpots.forEach((nx, idx) => {
      const lx = fL + fW * nx;
      const ly = rTop + rH * (idx % 2 === 0 ? 0.35 : 0.62);
      const lr = (6.8 + (idx % 2) * 1.6) * u;
      g.save();
      g.translate(lx, ly);
      g.fillStyle = '#2d8f3b';
      g.strokeStyle = '#1b5c25';
      g.lineWidth = 1 * u;
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, lr, 0.35, TAU - 0.15);
      g.closePath();
      g.fill();
      g.stroke();

      if (idx === 1 || idx === 3) {
        g.fillStyle = '#ff9ec4';
        g.beginPath();
        g.arc(-lr * 0.2, -lr * 0.1, 2.3 * u, 0, TAU);
        g.fill();
        g.fillStyle = '#ffe35c';
        g.beginPath();
        g.arc(-lr * 0.2, -lr * 0.1, 1.0 * u, 0, TAU);
        g.fill();
      }
      g.restore();
    });

    // Taboas / juncos nas margens
    const reedSpots = [0.09, 0.26, 0.74, 0.91];
    reedSpots.forEach((nx) => {
      const rx = fL + fW * nx;
      const ry = rTop + 1 * u;
      g.strokeStyle = '#2c691c';
      g.lineWidth = 1.8 * u;
      g.beginPath();
      g.moveTo(rx, ry + 3 * u);
      g.lineTo(rx - 4 * u, ry - 9 * u);
      g.moveTo(rx + 3 * u, ry + 3 * u);
      g.lineTo(rx + 4 * u, ry - 11 * u);
      g.stroke();

      g.fillStyle = '#633716';
      g.beginPath();
      g.ellipse(rx + 4 * u, ry - 9 * u, 2 * u, 4.2 * u, 0.1, 0, TAU);
      g.fill();
    });

    // Pontezinha rústica de madeira no centro do rio para alcançar jacarés/capivaras
    const bridgeW = 54 * u;
    const bridgeX = fL + fW * 0.5 - bridgeW * 0.5;
    g.fillStyle = 'rgba(12, 42, 62, 0.28)';
    g.fillRect(bridgeX + 4 * u, rTop - 2 * u, bridgeW, rH + 4 * u);

    const planks = 7;
    const plankH = (rH + 8 * u) / planks;
    for (let i = 0; i < planks; i++) {
      const py = rTop - 4 * u + i * plankH;
      g.fillStyle = i % 2 === 0 ? '#9c6230' : '#8c5527';
      g.strokeStyle = '#47260d';
      g.lineWidth = 1.2 * u;
      g.beginPath();
      g.roundRect(bridgeX, py, bridgeW, plankH - 1.5 * u, 2 * u);
      g.fill();
      g.stroke();
    }

    // Corrimãos laterais da pontezinha
    g.fillStyle = '#6e3f1a';
    g.strokeStyle = '#3d200a';
    g.lineWidth = 1.4 * u;
    g.fillRect(bridgeX - 3 * u, rTop - 5 * u, 4.5 * u, rH + 9 * u);
    g.strokeRect(bridgeX - 3 * u, rTop - 5 * u, 4.5 * u, rH + 9 * u);
    g.fillRect(bridgeX + bridgeW - 1.5 * u, rTop - 5 * u, 4.5 * u, rH + 9 * u);
    g.strokeRect(bridgeX + bridgeW - 1.5 * u, rTop - 5 * u, 4.5 * u, rH + 9 * u);
    g.restore();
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

    // Poço caipira de pedra e telhadinho no topo direito-centro para enriquecer o cenário
    const wellX = fR - 78 * u;
    const wellY = fT + 22 * u;
    if (fR - fL > 260 * u) {
      g.save();
      g.translate(wellX, wellY);
      g.fillStyle = 'rgba(18, 36, 8, 0.26)';
      g.beginPath();
      g.arc(2.5 * u, 4 * u, 14 * u, 0, TAU);
      g.fill();

      // Base de pedras do poço
      g.fillStyle = '#8b8d94';
      g.strokeStyle = '#47494f';
      g.lineWidth = 1.6 * u;
      g.beginPath();
      g.arc(0, 0, 12.5 * u, 0, TAU);
      g.fill();
      g.stroke();

      // Água escura no fundo do poço
      g.fillStyle = '#205b7a';
      g.beginPath();
      g.arc(0, 0, 8.2 * u, 0, TAU);
      g.fill();

      // Telhadinho de madeira sobre o poço
      g.fillStyle = '#8f5526';
      g.strokeStyle = '#4a260c';
      g.lineWidth = 1.4 * u;
      g.beginPath();
      g.roundRect(-14 * u, -9 * u, 28 * u, 8 * u, 2.5 * u);
      g.fill();
      g.stroke();
      g.restore();
    }

    // Moitas frondosas e canteiro de milho nos cantos superiores
    const cornX = fL + 22 * u;
    const cornY = fT + 58 * u;
    for (let c = 0; c < 3; c++) {
      const cy = cornY + c * 14 * u;
      g.save();
      g.translate(cornX, cy);
      g.fillStyle = '#367d22';
      g.beginPath();
      g.arc(0, 0, 6.2 * u, 0, TAU);
      g.fill();
      g.fillStyle = '#ffd43b';
      g.beginPath();
      g.ellipse(2.5 * u, -1 * u, 3.4 * u, 2 * u, 0.3, 0, TAU);
      g.fill();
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
    trailHistory: [],
    // Montaria temporária pega no rio ('jacare' = imune à gosma | 'capivara' = muito rápido)
    mountType: null,
    mountTimer: 0,
    mountStepPhase: 0,
    // Armas dos novos personagens (Rango: metralhadora | Rancho: machadinhos)
    gunBurstLeft: 0,
    gunBurstTimer: 0,
    weaponRecoil: 0,
    specialVolleyTimer: 0
  };

  // Projéteis disparados pelo jogador (balas do Rango e machadinhos giratórios do Rancho)
  const playerProjectiles = [];

  // Múltiplas galinhas/galos (limite de 3 no cenário) + múltiplos OVNIs
  const MAX_BIRDS = 3;
  const birds = [];
  const ufos = [];

  const birdDirector = {
    minTargetBirds: 1,
    multiBirdUnlocked: false,
    timeSinceLastCatch: 0,
    recentCatchTimes: []
  };

  // Criatura do rio: de vez em quando passa 1 Jacaré ou 1 Capivara
  const riverCreature = {
    active: false,
    type: 'jacare', // 'jacare' | 'capivara'
    spawnCooldown: 7.0,
    dir: 1,
    x: 0,
    y: 0,
    speed: 62,
    swimPhase: 0,
    radius: 20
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
    windForceX: 0,
    gustSoundTimer: 0,
    drops: [],
    ripples: [],
    leaves: [],
    tornadoes: []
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
    const isPortrait = newH >= newW;
    const isCompactLandscape = !isPortrait && newH <= 540;

    // Reserva espaço livre abaixo da cerca inferior para os controles touch não ficarem na frente do rio no celular
    let bottomControlPad;
    if (isPortrait) {
      const baseDock = newW <= 390 ? 136 : 154;
      bottomControlPad = clamp(Math.max(safe.bottom + baseDock, Math.round(newH * 0.21)), 126, Math.round(newH * 0.31));
    } else if (isCompactLandscape) {
      bottomControlPad = clamp(Math.max(safe.bottom + 108, Math.round(newH * 0.27)), 96, Math.round(newH * 0.34));
    } else {
      bottomControlPad = clamp(Math.max(safe.bottom + 128, Math.round(newH * 0.16)), 110, 168);
    }

    arena.fenceLeft = Math.round(Math.max(safe.left + 8, outerPad));
    arena.fenceRight = Math.round(newW - Math.max(safe.right + 8, outerPad));
    arena.fenceTop = Math.round(Math.max(safe.top + 8, outerPad));
    arena.fenceBottom = Math.round(Math.max(arena.fenceTop + 170, newH - bottomControlPad));

    const innerMarginX = 14 * u;
    const innerMarginTop = 22 * u;
    const innerMarginBottom = 10 * u;

    arena.minX = arena.fenceLeft + innerMarginX;
    arena.maxX = arena.fenceRight - innerMarginX;
    arena.minY = arena.fenceTop + innerMarginTop;
    arena.maxY = arena.fenceBottom - innerMarginBottom;
    arena.width = Math.max(80, arena.maxX - arena.minX);
    arena.height = Math.max(80, arena.maxY - arena.minY);

    // Faixa do rio correndo na parte de baixo do mapa (já elevada acima dos controles!)
    const riverH = clamp(arena.height * 0.17, 38 * u, 68 * u);
    arena.riverBottom = arena.fenceBottom - 6 * u;
    arena.riverTop = arena.riverBottom - riverH;
    arena.riverY = arena.riverTop + riverH * 0.52;
    arena.landMaxY = Math.max(arena.minY + 56 * u, arena.riverTop - 10 * u);

    player.radius = 16.5 * u;
    riverCreature.radius = 20 * u;

    renderGroundCache();

    if (arenaInitialized && prevW > 0 && prevH > 0) {
      const remapX = (x) => arena.minX + clamp((x - prevMinX) / prevW, 0, 1) * arena.width;
      const remapY = (y) => arena.minY + clamp((y - prevMinY) / prevH, 0, 1) * arena.height;

      player.x = clamp(remapX(player.x), arena.minX + player.radius, arena.maxX - player.radius);
      player.y = clamp(remapY(player.y), arena.minY + player.radius, arena.maxY - player.radius);

      birds.forEach((b) => {
        b.radius = 13 * u;
        b.x = clamp(remapX(b.x), arena.minX + b.radius, arena.maxX - b.radius);
        b.y = clamp(
          remapY(b.y),
          arena.minY + b.radius,
          b.state === 'escape_water' ? arena.riverBottom - 8 * u : arena.landMaxY - b.radius
        );
      });

      ufos.forEach((uItem) => {
        const ufoSafePad = 42 * u;
        uItem.targetX = clamp(remapX(uItem.targetX), arena.minX + ufoSafePad, arena.maxX - ufoSafePad);
        uItem.targetY = clamp(remapY(uItem.targetY), arena.minY + ufoSafePad, arena.landMaxY - 24 * u);
        if (uItem.phase === 'beam') {
          uItem.x = uItem.targetX;
          uItem.y = uItem.targetY;
        } else {
          uItem.x = clamp(uItem.x, -120 * u, newW + 120 * u);
          uItem.y = clamp(uItem.y, -120 * u, newH + 120 * u);
        }
      });

      if (riverCreature.active) {
        riverCreature.y = arena.riverY;
        riverCreature.x = clamp(riverCreature.x, -60 * u, newW + 60 * u);
      }

      weather.tornadoes.forEach((tn) => {
        tn.x = clamp(remapX(tn.x), arena.minX + 30 * u, arena.maxX - 30 * u);
        tn.y = clamp(remapY(tn.y), arena.minY + 35 * u, arena.landMaxY - 20 * u);
      });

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

      playerProjectiles.forEach((pr) => {
        pr.x = clamp(remapX(pr.x), arena.fenceLeft, arena.fenceRight);
        pr.y = clamp(remapY(pr.y), arena.fenceTop, arena.fenceBottom);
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
    } else if (selectedCharId === 'jose') {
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
    } else if (selectedCharId === 'rango') {
      // Rango: Rajada Turbo de Metralhadora!
      player.specialVolleyTimer = 0.16;
      [-0.16, 0, 0.16].forEach((off) => fireRangoBullet(off, true));
      spawnFootParticle(player.x, player.y + 14 * u, 6, 1.4);
      spawnFloatingText(
        player.x,
        player.y - 28 * u,
        CHARACTERS.rango.specialCallout,
        '#ffe066',
        '#2b3614'
      );
    } else if (selectedCharId === 'rancho') {
      // Rancho: Chuva de Machadinhos em Leque!
      player.specialVolleyTimer = 0.56;
      [-0.34, 0, 0.34].forEach((off) => throwRanchoHatchet(off, true));
      spawnFootParticle(player.x, player.y + 14 * u, 6, 1.4);
      spawnFloatingText(
        player.x,
        player.y - 28 * u,
        CHARACTERS.rancho.specialCallout,
        '#ff9e8a',
        '#4a130b'
      );
    }

    syncSpecialButtonUI();
  }

  // ---- PROJÉTEIS DOS NOVOS PERSONAGENS: RANGO (METRALHADORA) E RANCHO (MACHADINHOS) ----
  function fireRangoBullet(angleOffset = 0, isSpecialShot = false) {
    const u = viewport.unit;
    const ang = player.angle + angleOffset;
    const muzzleDist = 19 * u;
    const mx = player.x + Math.cos(ang) * muzzleDist;
    const my = player.y - 2 * u + Math.sin(ang) * muzzleDist;
    const speed = (isSpecialShot ? 520 : 475) * u;

    playerProjectiles.push({
      kind: 'bullet',
      x: mx,
      y: my,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      angle: ang,
      rot: ang,
      vRot: 0,
      radius: (isSpecialShot ? 9.5 : 8.5) * u,
      life: 0,
      maxLife: 0.62,
      special: isSpecialShot
    });

    player.weaponRecoil = 1.0;
    SoundFX.playArmyGunShot();

    // Clarão rápido e cápsula de bala saindo da metralhadora
    particles.push({
      type: 'spark',
      x: mx,
      y: my,
      vx: Math.cos(ang + randRange(-0.4, 0.4)) * randRange(45, 95) * u,
      vy: Math.sin(ang + randRange(-0.4, 0.4)) * randRange(45, 95) * u,
      size: randRange(2.8, 4.6) * u,
      life: 0,
      maxLife: 0.16,
      color: '#ffe26a'
    });
  }

  function throwRanchoHatchet(angleOffset = 0, isSpecialThrow = false) {
    const u = viewport.unit;
    const ang = player.angle + angleOffset;
    const startDist = 14 * u;
    const hx = player.x + Math.cos(ang) * startDist;
    const hy = player.y - 4 * u + Math.sin(ang) * startDist;
    const speed = (isSpecialThrow ? 395 : 355) * u;

    playerProjectiles.push({
      kind: 'hatchet',
      x: hx,
      y: hy,
      vx: Math.cos(ang) * speed,
      vy: Math.sin(ang) * speed,
      angle: ang,
      rot: ang,
      vRot: (player.facingX >= 0 ? 1 : -1) * 20,
      radius: (isSpecialThrow ? 15.5 : 13.5) * u,
      life: 0,
      maxLife: 0.86,
      special: isSpecialThrow
    });

    player.weaponRecoil = 1.0;
    SoundFX.playHatchetThrow();
  }

  function updatePlayerProjectiles(dt) {
    const u = viewport.unit;

    for (let i = playerProjectiles.length - 1; i >= 0; i--) {
      const pr = playerProjectiles[i];
      pr.life += dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (pr.kind === 'hatchet') {
        pr.rot += pr.vRot * dt;
        if (Math.random() < dt * 24) {
          particles.push({
            type: 'spark',
            x: pr.x + randRange(-4, 4) * u,
            y: pr.y + randRange(-4, 4) * u,
            vx: -pr.vx * 0.12,
            vy: -pr.vy * 0.12,
            size: randRange(2.0, 3.4) * u,
            life: 0,
            maxLife: 0.18,
            color: pr.special ? '#ffcf96' : '#e6f2fa'
          });
        }
      }

      // Saiu da cerca ou acabou o alcance
      if (
        pr.life >= pr.maxLife ||
        pr.x < arena.fenceLeft - 24 * u ||
        pr.x > arena.fenceRight + 24 * u ||
        pr.y < arena.fenceTop - 24 * u ||
        pr.y > arena.fenceBottom + 24 * u
      ) {
        playerProjectiles.splice(i, 1);
        continue;
      }

      // 1) Acertou alguma galinha ou galo -> captura imediata!
      let hitSomething = false;
      for (let bi = 0; bi < birds.length; bi++) {
        const b = birds[bi];
        const dist = Math.hypot(pr.x - b.x, pr.y - b.y);
        if (dist <= pr.radius + b.radius + 5 * u) {
          onBirdCaptured(bi);
          hitSomething = true;
          break;
        }
      }
      if (hitSomething) {
        playerProjectiles.splice(i, 1);
        continue;
      }

      // 2) Acertou o Jacaré ou Capivara no rio -> monta imediatamente!
      if (riverCreature.active) {
        const distRc = Math.hypot(pr.x - riverCreature.x, pr.y - riverCreature.y);
        if (distRc <= pr.radius + riverCreature.radius + 6 * u) {
          mountRiverCreature(riverCreature.type);
          playerProjectiles.splice(i, 1);
          continue;
        }
      }

      // 3) Acertou o ET fixo na lateral -> dispara a emboscada "ETS ATACAR!"
      if (alien.active && alien.phase === 'fixed' && !alienAmbush.active) {
        const distEt = Math.hypot(pr.x - alien.x, pr.y - alien.y);
        if (distEt <= pr.radius + alien.radius + 5 * u) {
          onAlienCaught();
          playerProjectiles.splice(i, 1);
          continue;
        }
      }
    }
  }

  function countTotalBirds() {
    let dropping = 0;
    for (let i = 0; i < ufos.length; i++) {
      if (ufos[i].phase !== 'exit') dropping++;
    }
    return birds.length + dropping;
  }

  function createBird(x, y, variant = 'galo') {
    const u = viewport.unit;
    const ang = randRange(-Math.PI, Math.PI);
    return {
      variant, // 'galo' | 'galinha'
      x,
      y,
      vx: 0,
      vy: 0,
      angle: ang,
      facingX: Math.cos(ang) >= 0 ? 1 : -1,
      radius: 13 * u,
      state: 'wander', // 'wander' | 'peck' | 'flee' | 'escape_water'
      stateTimer: randRange(0.6, 1.4),
      wanderTargetAngle: ang,
      runPhase: randRange(0, TAU),
      peckPhase: 0,
      zigPhase: randRange(0, TAU),
      zigDir: Math.random() < 0.5 ? -1 : 1,
      escapeDir: Math.random() < 0.5 ? -1 : 1,
      inWater: false
    };
  }

  function spawnInitialBird() {
    const u = viewport.unit;
    const spot = findSafeFarmSpot(115 * u);
    birds.length = 0;
    birds.push(createBird(spot.x, spot.y, 'galo'));
  }

  function findSafeFarmSpot(minPlayerDist) {
    const u = viewport.unit;
    const padX = Math.min(58 * u, arena.width * 0.26);
    const padY = Math.min(46 * u, arena.height * 0.22);

    const minX = arena.minX + padX;
    const maxX = arena.maxX - padX;
    const minY = arena.minY + padY;
    const maxY = Math.max(minY + 30 * u, arena.landMaxY - 16 * u);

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

  function mountRiverCreature(type) {
    const u = viewport.unit;
    riverCreature.active = false;
    player.grabActiveTimer = 0;

    player.mountType = type;
    player.mountTimer = type === 'jacare' ? 9.5 : 8.5;
    player.slowTimer = 0;
    player.stunTimer = 0;

    SoundFX.playSplash();
    spawnHopRing(player.x, player.y + 12 * u);

    if (type === 'jacare') {
      SoundFX.playMountJacare();
      spawnFloatingText(player.x, player.y - 30 * u, 'JACARÉ! IMUNE À GOSMA!', '#7eff95', '#0d3d18');
    } else {
      SoundFX.playMountCapivara();
      spawnFloatingText(player.x, player.y - 30 * u, 'CAPIVARA! SUPER VELOZ!', '#ffe278', '#4a2507');
    }

    // A partir da primeira montaria (jacaré ou capivara), libera +1 galinha (2 disponíveis ao mesmo tempo)
    if (!birdDirector.multiBirdUnlocked) {
      birdDirector.multiBirdUnlocked = true;
      birdDirector.minTargetBirds = 2;
      if (countTotalBirds() < 2) {
        startUfoEvent('galinha');
        spawnFloatingText(
          arena.minX + arena.width * 0.5,
          arena.minY + 52 * u,
          '+1 GALINHA NA ROÇA!',
          '#fff082',
          '#472206'
        );
      }
    }
  }

  function attemptCatch() {
    if (!gameRunning || player.cooldownTimer > 0) return;

    const u = viewport.unit;
    const slowMult = player.slowTimer > 0 ? 0.62 : 1.0;

    if (selectedCharId === 'rango') {
      // Rango: dispara rajada de 3 tiros de metralhadora para pegar tudo à distância!
      player.cooldownTimer = 0.30;
      player.grabActiveTimer = 0.10;
      player.grabVisualTimer = 0.16;
      player.lungeSpeed = 62 * u * slowMult;
      player.gunBurstLeft = 2;
      player.gunBurstTimer = 0.075;

      catchBtn.classList.add('is-cooldown');
      fireRangoBullet(randRange(-0.04, 0.04), false);
      checkCaptureCollision();
      return;
    }

    if (selectedCharId === 'rancho') {
      // Rancho: arremessa um machadinho giratório para pegar tudo à distância!
      player.cooldownTimer = 0.36;
      player.grabActiveTimer = 0.12;
      player.grabVisualTimer = 0.22;
      player.lungeSpeed = 105 * u * slowMult;

      catchBtn.classList.add('is-cooldown');
      throwRanchoHatchet(0, false);
      spawnFootParticle(player.x, player.y + 12 * u, 2, 0.9);
      checkCaptureCollision();
      return;
    }

    player.cooldownTimer = CATCH_COOLDOWN;
    player.grabActiveTimer = 0.15;
    player.grabVisualTimer = 0.25;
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

    // 1) Verifica captura de qualquer galo ou galinha no alcance (inclusive fugindo na água)
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const reachRadius = 35 * u + b.radius + earlyBonus;
      const distToReach = Math.hypot(b.x - reachX, b.y - reachY);
      const distToBody = Math.hypot(b.x - player.x, b.y - player.y);

      if (distToReach <= reachRadius || distToBody <= player.radius + b.radius + 14 * u + earlyBonus) {
        onBirdCaptured(i);
        return;
      }
    }

    // 2) Verifica captura do Jacaré ou Capivara passando no rio
    if (riverCreature.active) {
      const rcReachRadius = 36 * u + riverCreature.radius;
      const distRcReach = Math.hypot(riverCreature.x - reachX, riverCreature.y - reachY);
      const distRcBody = Math.hypot(riverCreature.x - player.x, riverCreature.y - player.y);

      if (distRcReach <= rcReachRadius || distRcBody <= player.radius + riverCreature.radius + 14 * u) {
        mountRiverCreature(riverCreature.type);
        return;
      }
    }

    // 3) Se o jogador sem querer (ou de propósito) pegar o ET fixo na lateral -> Surpresa "ETS ATACAR!"
    if (alien.active && alien.phase === 'fixed' && !alienAmbush.active) {
      const etReachRadius = 32 * u + alien.radius;
      const distEtReach = Math.hypot(alien.x - reachX, alien.y - reachY);
      const distEtBody = Math.hypot(alien.x - player.x, alien.y - player.y);

      if (distEtReach <= etReachRadius || distEtBody <= player.radius + alien.radius + 10 * u) {
        onAlienCaught();
      }
    }
  }

  function onBirdCaptured(birdIndex) {
    const u = viewport.unit;
    const b = birds[birdIndex];
    if (!b) return;

    const capX = b.x;
    const capY = b.y;
    const isHen = b.variant === 'galinha';

    birds.splice(birdIndex, 1);
    player.grabActiveTimer = 0;

    // Registra velocidade de captura do jogador (para acionar fuga pela água quando estiver muito rápido)
    birdDirector.timeSinceLastCatch = 0;
    birdDirector.recentCatchTimes.push(perfTime);
    while (birdDirector.recentCatchTimes.length > 0 && perfTime - birdDirector.recentCatchTimes[0] > 9.0) {
      birdDirector.recentCatchTimes.shift();
    }

    score += 1;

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
    spawnFloatingText(capX, capY - 14 * u, isHen ? '+1 GALINHA PEGA!' : '+1 GALO PEGO!');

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

    // Sempre repõe via OVNI quando estiver abaixo da meta (1 no início, 2 após montar jacaré/capivara)
    if (countTotalBirds() < birdDirector.minTargetBirds) {
      const nextVariant = birds.some((item) => item.variant === 'galo') ? 'galinha' : 'galo';
      startUfoEvent(nextVariant);
    }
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
      const landH = Math.max(80 * u, arena.landMaxY - arena.minY);
      const ey = arena.minY + landH * pos.ny;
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

    // Montado no Jacaré = IMUNE à gosma verde!
    if (player.mountType === 'jacare' && player.mountTimer > 0) {
      spawnSlimeBurst(player.x, player.y, 5);
      spawnFloatingText(player.x, player.y - 30 * u, 'IMUNE À GOSMA!', '#9effb8', '#0d4019');
      return;
    }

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
    // Montado no Jacaré = IMUNE à gosma verde!
    if (player.mountType === 'jacare' && player.mountTimer > 0) {
      spawnSlimeBurst(player.x, player.y, 6);
      spawnFloatingText(player.x, player.y - 30 * viewport.unit, 'IMUNE À GOSMA!', '#9effb8', '#0d4019');
      return;
    }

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

    // Posiciona o ET fixo na borda lateral (acima do rio) para jogar gosmas e provocar captura acidental
    const side = Math.random() < 0.5 ? -1 : 1;
    const landH = Math.max(80 * u, arena.landMaxY - arena.minY);
    const targetY = clamp(
      arena.minY + landH * randRange(0.24, 0.78),
      arena.minY + 38 * u,
      arena.landMaxY - 22 * u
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

  // ---- SISTEMA CLIMÁTICO: "LÁ VEM O EL NIÑO!" (CHUVA, VENTANIA E FURACÕES) ----
  function resetWeather() {
    weather.state = 'sunny';
    weather.timer = randRange(13, 18);
    weather.intensity = 0;
    weather.bannerTimer = 0;
    weather.lightningAlpha = 0;
    weather.windForceX = 0;
    weather.gustSoundTimer = 0;
    weather.drops.length = 0;
    weather.ripples.length = 0;
    weather.leaves.length = 0;
    weather.tornadoes.length = 0;
    elNinoBanner.classList.add('hidden');
    SoundFX.setRainIntensity(0);
  }

  function spawnElNinoTornadoes() {
    const u = viewport.unit;
    weather.tornadoes.length = 0;
    const count = arena.width > 520 * u ? 2 : 1;
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      weather.tornadoes.push({
        x: side === -1 ? arena.minX + 35 * u : arena.maxX - 35 * u,
        y: randRange(arena.minY + 45 * u, arena.landMaxY - 30 * u),
        vx: -side * randRange(42, 68) * u,
        vy: randRange(-24, 24) * u,
        spin: randRange(0, TAU),
        scale: 0.1,
        radius: 26 * u
      });
    }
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
      weather.windForceX = lerp(weather.windForceX, 0, 1 - Math.exp(-3 * dt));
      if (weather.timer <= 0) {
        weather.state = 'approaching';
        weather.timer = 2.2;
        weather.bannerTimer = 4.6;
        elNinoBanner.classList.remove('hidden');
        SoundFX.playThunder();
        SoundFX.playWindGust();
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
      weather.windForceX = lerp(weather.windForceX, -42 * u, 1 - Math.exp(-2 * dt));
      if (weather.timer <= 0) {
        weather.state = 'raining';
        weather.timer = randRange(13, 17);
        weather.lightningAlpha = 0.16;
        weather.gustSoundTimer = 3.2;
        spawnElNinoTornadoes();
      }
    } else if (weather.state === 'raining') {
      weather.intensity = clamp(weather.intensity + dt * 0.8, 0, 1);
      // Rajadas fortes de ventania oscilantes
      const targetWind = (-55 - Math.sin(perfTime * 2.1) * 28) * u;
      weather.windForceX = lerp(weather.windForceX, targetWind, 1 - Math.exp(-3 * dt));

      weather.gustSoundTimer -= dt;
      if (weather.gustSoundTimer <= 0) {
        weather.gustSoundTimer = randRange(3.5, 5.5);
        SoundFX.playWindGust();
      }

      if (Math.random() < dt * 0.14) {
        weather.lightningAlpha = 0.14;
        SoundFX.playThunder();
      }
      if (weather.timer <= 0) {
        weather.state = 'clearing';
        weather.timer = 2.5;
      }
    } else if (weather.state === 'clearing') {
      weather.intensity = Math.max(0, weather.intensity - dt * 0.45);
      weather.windForceX = lerp(weather.windForceX, 0, 1 - Math.exp(-3 * dt));
      if (weather.timer <= 0) {
        weather.state = 'sunny';
        weather.timer = randRange(18, 25);
        weather.intensity = 0;
        weather.windForceX = 0;
        weather.tornadoes.length = 0;
      }
    }

    SoundFX.setRainIntensity(weather.intensity);

    // Atualiza furacões do El Niño vagando pelo pasto
    for (let i = weather.tornadoes.length - 1; i >= 0; i--) {
      const tn = weather.tornadoes[i];
      tn.spin += dt * 11;
      const targetScale = weather.state === 'raining' ? 1.0 : 0.0;
      tn.scale = lerp(tn.scale, targetScale, 1 - Math.exp(-3.2 * dt));
      tn.radius = 26 * u * tn.scale;

      tn.x += tn.vx * dt;
      tn.y += tn.vy * dt + Math.sin(perfTime * 2.4 + i * 2) * 18 * u * dt;

      if (tn.x < arena.minX + 28 * u) {
        tn.x = arena.minX + 28 * u;
        tn.vx = Math.abs(tn.vx);
      } else if (tn.x > arena.maxX - 28 * u) {
        tn.x = arena.maxX - 28 * u;
        tn.vx = -Math.abs(tn.vx);
      }
      if (tn.y < arena.minY + 34 * u) {
        tn.y = arena.minY + 34 * u;
        tn.vy = Math.abs(tn.vy);
      } else if (tn.y > arena.landMaxY - 18 * u) {
        tn.y = arena.landMaxY - 18 * u;
        tn.vy = -Math.abs(tn.vy);
      }

      if (weather.state !== 'raining' && tn.scale < 0.06) {
        weather.tornadoes.splice(i, 1);
      }
    }

    if (weather.intensity > 0.05) {
      const targetDrops = Math.floor(92 * weather.intensity);
      while (weather.drops.length < targetDrops) {
        weather.drops.push({
          x: randRange(-40, w + 120),
          y: randRange(-h, h),
          len: randRange(12, 22) * u,
          speed: randRange(480, 650) * u
        });
      }

      const windTilt = 0.36 * weather.intensity;
      for (let i = weather.drops.length - 1; i >= 0; i--) {
        const d = weather.drops[i];
        d.x -= d.speed * windTilt * dt;
        d.y += d.speed * dt;
        if (d.y > h + 20 || d.x < -60) {
          if (weather.drops.length > targetDrops) {
            weather.drops.splice(i, 1);
          } else {
            d.x = randRange(0, w + 160);
            d.y = randRange(-60, -10);
          }
        }
      }

      // Folhas voando na ventania do El Niño
      const targetLeaves = Math.floor(18 * weather.intensity);
      while (weather.leaves.length < targetLeaves) {
        weather.leaves.push({
          x: randRange(w * 0.2, w + 80),
          y: randRange(0, h),
          vx: -randRange(140, 260) * u,
          vy: randRange(25, 80) * u,
          rot: randRange(0, TAU),
          vRot: randRange(-10, 10),
          size: randRange(3.2, 5.5) * u,
          color: Math.random() > 0.4 ? '#52a832' : '#d6a43e'
        });
      }
      for (let i = weather.leaves.length - 1; i >= 0; i--) {
        const lf = weather.leaves[i];
        lf.x += lf.vx * dt;
        lf.y += (lf.vy + Math.sin(perfTime * 7 + i) * 35 * u) * dt;
        lf.rot += lf.vRot * dt;
        if (lf.x < -30 || lf.y > h + 30) {
          if (weather.leaves.length > targetLeaves) {
            weather.leaves.splice(i, 1);
          } else {
            lf.x = w + randRange(10, 80);
            lf.y = randRange(-20, h * 0.85);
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
      weather.leaves.length = 0;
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
      if (bf.y > arena.landMaxY - 20) bf.angle = -Math.PI * 0.5;
    });
  }

  // ---- RIO: JACARÉ E CAPIVARA PASSANDO PERIODICAMENTE ----
  function updateRiverCreature(dt) {
    const u = viewport.unit;

    if (!riverCreature.active) {
      // Só prepara o próximo animal do rio quando o jogador não estiver montado
      if (player.mountTimer <= 0) {
        riverCreature.spawnCooldown -= dt;
        if (riverCreature.spawnCooldown <= 0) {
          riverCreature.active = true;
          riverCreature.type = Math.random() < 0.5 ? 'jacare' : 'capivara';
          riverCreature.dir = Math.random() < 0.5 ? 1 : -1;
          riverCreature.x = riverCreature.dir === 1 ? arena.fenceLeft - 38 * u : arena.fenceRight + 38 * u;
          riverCreature.y = arena.riverY;
          riverCreature.speed = (riverCreature.type === 'capivara' ? 68 : 54) * u;
          riverCreature.swimPhase = 0;
          riverCreature.radius = 20 * u;
          riverCreature.spawnCooldown = randRange(10, 15);
          SoundFX.playSplash();
        }
      }
      return;
    }

    riverCreature.swimPhase += dt * 6.5;
    riverCreature.x += riverCreature.dir * riverCreature.speed * dt;
    riverCreature.y = arena.riverY + Math.sin(riverCreature.swimPhase * 0.7) * 3.5 * u;

    // Saiu pelo outro lado do rio
    if (
      (riverCreature.dir === 1 && riverCreature.x > arena.fenceRight + 46 * u) ||
      (riverCreature.dir === -1 && riverCreature.x < arena.fenceLeft - 46 * u)
    ) {
      riverCreature.active = false;
    }
  }

  // ---- EVENTOS DE OVNI (SUPORTA MÚLTIPLOS OVNIS PARA ATÉ 3 GALINHAS) ----
  function startUfoEvent(variant = 'galo') {
    if (countTotalBirds() >= MAX_BIRDS) return;

    const u = viewport.unit;
    const w = viewport.width;
    const h = viewport.height;

    const dropSpot = findSafeFarmSpot(135 * u);
    const side = Math.floor(Math.random() * 4);
    const margin = 95 * u;
    let sx = 0, sy = 0, ex = 0, ey = 0;

    if (side === 0) {
      sx = -margin; sy = randRange(h * 0.15, h * 0.65);
      ex = w + margin; ey = randRange(h * 0.15, h * 0.65);
    } else if (side === 1) {
      sx = w + margin; sy = randRange(h * 0.15, h * 0.65);
      ex = -margin; ey = randRange(h * 0.15, h * 0.65);
    } else if (side === 2) {
      sx = randRange(w * 0.2, w * 0.8); sy = -margin;
      ex = randRange(w * 0.2, w * 0.8); ey = h + margin;
    } else {
      sx = randRange(w * 0.15, w * 0.85); sy = -margin;
      ex = sx < w * 0.5 ? w + margin : -margin;
      ey = randRange(h * 0.15, h * 0.55);
    }

    ufos.push({
      phase: 'enter',
      timer: 0,
      duration: 0.62,
      x: sx,
      y: sy,
      startX: sx,
      startY: sy,
      targetX: dropSpot.x,
      targetY: dropSpot.y,
      exitX: ex,
      exitY: ey,
      tilt: 0,
      roosterDropProgress: 0,
      nextRoosterAngle: Math.atan2(player.y - dropSpot.y, player.x - dropSpot.x) + Math.PI,
      variant
    });

    SoundFX.playUfoEnter();
  }

  function updateUfos(dt) {
    for (let i = ufos.length - 1; i >= 0; i--) {
      const uItem = ufos[i];
      uItem.timer += dt;
      const t = clamp(uItem.timer / uItem.duration, 0, 1);

      if (uItem.phase === 'enter') {
        const ease = 1 - Math.pow(1 - t, 3);
        const prevX = uItem.x;
        uItem.x = lerp(uItem.startX, uItem.targetX, ease);
        uItem.y = lerp(uItem.startY, uItem.targetY, ease);
        const vx = (uItem.x - prevX) / Math.max(dt, 0.001);
        uItem.tilt = clamp(vx * 0.00045, -0.24, 0.24);

        if (t >= 1) {
          uItem.phase = 'beam';
          uItem.timer = 0;
          uItem.duration = 1.05;
          uItem.x = uItem.targetX;
          uItem.y = uItem.targetY;
          uItem.tilt = 0;
          SoundFX.playUfoBeam();
        }
      } else if (uItem.phase === 'beam') {
        uItem.x = uItem.targetX;
        uItem.y = uItem.targetY;
        uItem.tilt = Math.sin(perfTime * 5) * 0.04;
        uItem.roosterDropProgress = clamp((t - 0.08) / 0.84, 0, 1);

        if (t >= 1) {
          spawnUfoLandingBurst(uItem.targetX, uItem.targetY);

          if (birds.length < MAX_BIRDS) {
            const newBird = createBird(uItem.targetX, uItem.targetY, uItem.variant);
            newBird.angle = uItem.nextRoosterAngle;
            newBird.facingX = Math.cos(newBird.angle) >= 0 ? 1 : -1;
            const launchSpd = (score < 3 ? 55 : 85) * viewport.unit;
            newBird.vx = Math.cos(newBird.angle) * launchSpd;
            newBird.vy = Math.sin(newBird.angle) * launchSpd;
            newBird.state = score < 2 ? 'wander' : 'flee';
            newBird.stateTimer = 0.8;
            birds.push(newBird);
          }

          uItem.phase = 'exit';
          uItem.timer = 0;
          uItem.duration = 0.52;
          SoundFX.playUfoExit();
        }
      } else if (uItem.phase === 'exit') {
        const easeIn = t * t * (1.25 - 0.25 * t);
        const prevX = uItem.x;
        uItem.x = lerp(uItem.targetX, uItem.exitX, easeIn);
        uItem.y = lerp(uItem.targetY, uItem.exitY, easeIn);
        const vx = (uItem.x - prevX) / Math.max(dt, 0.001);
        uItem.tilt = clamp(vx * 0.0005, -0.30, 0.30);

        if (t >= 1) {
          ufos.splice(i, 1);
        }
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

    if (player.weaponRecoil > 0) {
      player.weaponRecoil = Math.max(0, player.weaponRecoil - dt * 7.5);
    }

    // Disparo em rajada curta da metralhadora do Rango
    if (player.gunBurstLeft > 0) {
      player.gunBurstTimer -= dt;
      if (player.gunBurstTimer <= 0) {
        player.gunBurstLeft -= 1;
        player.gunBurstTimer = 0.075;
        fireRangoBullet(randRange(-0.055, 0.055), false);
      }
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

    // Temporizador da montaria (Jacaré ou Capivara)
    if (player.mountTimer > 0) {
      player.mountTimer = Math.max(0, player.mountTimer - dt);
      if (player.mountTimer === 0) {
        player.mountType = null;
        spawnFootParticle(player.x, player.y + 12 * u, 6, 1.2);
      }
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
    const specialBoost = isSpecialActive
      ? (selectedCharId === 'rango' ? 1.36 : selectedCharId === 'rancho' ? 1.40 : 1.78)
      : 1.0;
    const mountBoost =
      player.mountType === 'capivara' && player.mountTimer > 0
        ? 1.56
        : player.mountType === 'jacare' && player.mountTimer > 0
          ? 1.15
          : 1.0;
    const slowFactor = player.slowTimer > 0 ? 0.52 : 1.0;
    const baseSpeed = 238 * u * slowFactor * Math.max(specialBoost, mountBoost * (isSpecialActive ? 1.2 : 1.0));

    if (player.lungeSpeed > 0) {
      player.lungeSpeed = Math.max(0, player.lungeSpeed - 980 * u * dt);
    }

    // Empurrão suave da ventania e dos furacões do El Niño (Jacaré pesado resiste melhor!)
    const windResist = player.mountType === 'jacare' && player.mountTimer > 0 ? 0.35 : 1.0;
    let envPushX = weather.windForceX * 0.42 * windResist;
    let envPushY = 0;

    weather.tornadoes.forEach((tn) => {
      if (tn.scale < 0.2) return;
      const dx = player.x - tn.x;
      const dy = player.y - tn.y;
      const dist = Math.hypot(dx, dy);
      const pullRadius = tn.radius * 2.1;
      if (dist > 1 && dist < pullRadius) {
        const strength = (1 - dist / pullRadius) * 165 * u * windResist;
        // Força giratória tangencial + leve repulsão para ser divertido sem travar o jogador
        envPushX += (-dy / dist + (dx / dist) * 0.4) * strength;
        envPushY += (dx / dist + (dy / dist) * 0.4) * strength;
      }
    });

    const targetVx = moveX * baseSpeed + Math.cos(player.angle) * player.lungeSpeed + envPushX;
    const targetVy = moveY * baseSpeed + Math.sin(player.angle) * player.lungeSpeed + envPushY;

    const traction = weather.intensity > 0.4 ? 13 : 18;
    const accelFactor = 1 - Math.exp(-traction * dt);
    player.vx = lerp(player.vx, targetVx, accelFactor);
    player.vy = lerp(player.vy, targetVy, accelFactor);

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    player.x = clamp(player.x, arena.minX + player.radius, arena.maxX - player.radius);
    player.y = clamp(player.y, arena.minY + player.radius, arena.riverBottom - 10 * u);

    if (player.mountType && player.mountTimer > 0) {
      const mSpd = Math.hypot(player.vx, player.vy);
      player.mountStepPhase += (mSpd > 15 * u ? mSpd / (22 * u) : 1.5) * dt * 2.4;
    }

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
      } else if (selectedCharId === 'jose') {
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
      } else if (selectedCharId === 'rango') {
        // Rango: Rajada automática de metralhadora enquanto o Especial estiver ativo!
        player.specialHopOffset = 0;
        player.specialVolleyTimer -= dt;
        if (player.specialVolleyTimer <= 0) {
          player.specialVolleyTimer = 0.145;
          fireRangoBullet(randRange(-0.12, 0.12), true);
        }
        if (Math.random() < dt * 20) {
          particles.push({
            type: 'spark',
            x: player.x - Math.cos(player.angle) * 8 * u,
            y: player.y + randRange(-6, 10) * u,
            vx: -Math.cos(player.angle) * randRange(35, 80) * u,
            vy: randRange(-18, 18) * u,
            size: randRange(2.2, 3.8) * u,
            life: 0,
            maxLife: 0.24,
            color: '#ffe066'
          });
        }
      } else if (selectedCharId === 'rancho') {
        // Rancho: Chuva de machadinhos em leque enquanto o Especial estiver ativo!
        player.specialHopOffset = 0;
        player.specialVolleyTimer -= dt;
        if (player.specialVolleyTimer <= 0) {
          player.specialVolleyTimer = 0.56;
          [-0.34, 0, 0.34].forEach((off) => throwRanchoHatchet(off, true));
        }
        if (Math.random() < dt * 20) {
          particles.push({
            type: 'spark',
            x: player.x + randRange(-8, 8) * u,
            y: player.y + randRange(-8, 8) * u,
            vx: randRange(-25, 25) * u,
            vy: randRange(-25, 25) * u,
            size: randRange(2.2, 3.6) * u,
            life: 0,
            maxLife: 0.24,
            color: '#ff9070'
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

  // ---- IA DAS GALINHAS/GALOS (ATÉ 3 NO CENÁRIO, TEMPO DEMORADO E FUGA PELA ÁGUA) ----
  function updateBirds(dt) {
    const u = viewport.unit;

    // 1) Se ficar demorando para pegar galinha, aparece +1 (limite de 3 no cenário)
    birdDirector.timeSinceLastCatch += dt;
    if (birdDirector.timeSinceLastCatch >= 14.0 && countTotalBirds() < MAX_BIRDS) {
      birdDirector.timeSinceLastCatch = 0;
      startUfoEvent('galinha');
      spawnFloatingText(
        arena.minX + arena.width * 0.5,
        arena.minY + 52 * u,
        '+1 GALINHA NA ROÇA!',
        '#ffe875',
        '#4a2408'
      );
    }

    // Garante sempre a quantidade mínima ativa (1 no início, 2 após montar jacaré/capivara)
    if (countTotalBirds() < birdDirector.minTargetBirds) {
      const nextVar = birds.some((b) => b.variant === 'galo') ? 'galinha' : 'galo';
      startUfoEvent(nextVar);
    }

    // Verifica se o jogador está pegando galinhas muito rápido (para permitir fuga pela água!)
    while (birdDirector.recentCatchTimes.length > 0 && perfTime - birdDirector.recentCatchTimes[0] > 9.0) {
      birdDirector.recentCatchTimes.shift();
    }
    const isPlayerFastStreak = birdDirector.recentCatchTimes.length >= 2;
    let someoneEscapingWater = birds.some((b) => b.state === 'escape_water');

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

    for (let bi = birds.length - 1; bi >= 0; bi--) {
      const b = birds[bi];
      const dxFromPlayer = b.x - player.x;
      const dyFromPlayer = b.y - player.y;
      const distToPlayer = Math.hypot(dxFromPlayer, dyFromPlayer);

      // Fuga especial pela água quando o jogador está indo muito rápido!
      if (b.state === 'escape_water') {
        const swimTargetY = arena.riverY;
        if (b.y < arena.riverTop + 6 * u) {
          // Corre direto para pular no rio
          const toWaterAng = Math.atan2(swimTargetY - b.y, b.escapeDir * 45 * u);
          b.angle = lerpAngle(b.angle, toWaterAng, 1 - Math.exp(-12 * dt));
          b.vx = Math.cos(b.angle) * (fleeSpeed * 1.05);
          b.vy = Math.sin(b.angle) * (fleeSpeed * 1.05);
        } else {
          // Já caiu na água -> nada rápido pela correnteza para fugir!
          if (!b.inWater) {
            b.inWater = true;
            SoundFX.playSplash();
            spawnHopRing(b.x, b.y + 6 * u);
          }
          const swimSpeed = (128 + Math.min(score, 12) * 3) * u;
          b.vx = lerp(b.vx, b.escapeDir * swimSpeed, 1 - Math.exp(-8 * dt));
          b.vy = lerp(b.vy, (swimTargetY - b.y) * 4, 1 - Math.exp(-8 * dt));
          b.angle = Math.atan2(b.vy, b.vx);
          if (Math.random() < dt * 10) {
            particles.push({
              type: 'ring',
              x: b.x,
              y: b.y + 5 * u,
              radius: 4 * u,
              maxRadius: 15 * u,
              life: 0,
              maxLife: 0.35,
              color: '#ccf2ff'
            });
          }
        }

        b.facingX = b.vx >= 0 ? 1 : -1;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.runPhase += dt * 16;

        // Conseguiu fugir pela lateral do rio!
        if (b.x < arena.fenceLeft - 16 * u || b.x > arena.fenceRight + 16 * u) {
          spawnFloatingText(
            clamp(b.x, arena.minX + 60 * u, arena.maxX - 60 * u),
            arena.riverTop - 10 * u,
            'FUGIU PELA ÁGUA!',
            '#9ee8ff',
            '#0d334a'
          );
          birds.splice(bi, 1);
          continue;
        }
        continue;
      }

      // Se o jogador estiver pegando galinhas muito rápido, uma galinha assustada pode tentar fugir pelo rio!
      if (
        isPlayerFastStreak &&
        !someoneEscapingWater &&
        distToPlayer < alertRadius * 0.92 &&
        b.y > arena.minY + arena.height * 0.42 &&
        Math.random() < dt * 0.95
      ) {
        b.state = 'escape_water';
        b.escapeDir = b.x < arena.minX + arena.width * 0.5 ? -1 : 1;
        b.inWater = false;
        someoneEscapingWater = true;
        spawnFloatingText(b.x, b.y - 18 * u, 'FUGINDO PELO RIO!', '#9ee8ff', '#0d334a');
        continue;
      }

      if (distToPlayer < alertRadius) {
        b.state = 'flee';
      } else if (b.state === 'flee' && distToPlayer > calmRadius) {
        b.state = 'wander';
        b.stateTimer = randRange(0.9, 1.8);
        b.wanderTargetAngle = b.angle;
      }

      let desiredSpeed = 0;
      let desiredAngle = b.angle;

      if (b.state === 'flee') {
        desiredSpeed = fleeSpeed;
        b.zigPhase += dt * (5.5 + Math.min(score, 18) * 0.22);

        const zigOffset = Math.sin(b.zigPhase) * zigStrength * b.zigDir;
        const lookahead = 64 * u;
        const wallMargin = 54 * u;

        let bestScore = -Infinity;
        let bestAngle = b.angle;
        const baseAwayAngle = Math.atan2(dyFromPlayer, dxFromPlayer) + zigOffset;

        for (let i = 0; i < 16; i++) {
          const candAngle = (i / 16) * TAU;
          const lx = b.x + Math.cos(candAngle) * lookahead;
          const ly = b.y + Math.sin(candAngle) * lookahead;

          let wallPenalty = 0;
          const dLeft = lx - arena.minX;
          const dRight = arena.maxX - lx;
          const dTop = ly - arena.minY;
          const dBottom = arena.landMaxY - ly;

          if (dLeft < wallMargin) wallPenalty += Math.pow((wallMargin - dLeft) / wallMargin, 2) * 230 * u;
          if (dRight < wallMargin) wallPenalty += Math.pow((wallMargin - dRight) / wallMargin, 2) * 230 * u;
          if (dTop < wallMargin) wallPenalty += Math.pow((wallMargin - dTop) / wallMargin, 2) * 230 * u;
          if (dBottom < wallMargin) wallPenalty += Math.pow((wallMargin - dBottom) / wallMargin, 2) * 230 * u;

          const futurePlayerDist = Math.hypot(lx - player.x, ly - player.y);
          const zigBonus = Math.cos(candAngle - baseAwayAngle) * 44 * u;
          const momentumBonus = Math.cos(candAngle - b.angle) * 34 * u;

          const totalScore = futurePlayerDist + zigBonus + momentumBonus - wallPenalty;
          if (totalScore > bestScore) {
            bestScore = totalScore;
            bestAngle = candAngle;
          }
        }

        desiredAngle = bestAngle;
      } else {
        b.stateTimer -= dt;
        if (b.stateTimer <= 0) {
          if (b.state === 'wander') {
            b.state = 'peck';
            b.stateTimer = randRange(0.65, 1.5);
            b.peckPhase = 0;
          } else {
            b.state = 'wander';
            b.stateTimer = randRange(1.0, 2.2);
            const centerAngle = Math.atan2(
              arena.minY + (arena.landMaxY - arena.minY) * 0.5 - b.y,
              arena.minX + arena.width * 0.5 - b.x
            );
            const nearFence =
              b.x - arena.minX < 55 * u ||
              arena.maxX - b.x < 55 * u ||
              b.y - arena.minY < 55 * u ||
              arena.landMaxY - b.y < 45 * u;

            b.wanderTargetAngle = nearFence
              ? centerAngle + randRange(-0.8, 0.8)
              : randRange(-Math.PI, Math.PI);
          }
        }

        if (b.state === 'wander') {
          desiredSpeed = wanderSpeed;
          desiredAngle = b.wanderTargetAngle;

          const margin = 42 * u;
          if (
            b.x < arena.minX + margin ||
            b.x > arena.maxX - margin ||
            b.y < arena.minY + margin ||
            b.y > arena.landMaxY - 30 * u
          ) {
            b.wanderTargetAngle = Math.atan2(
              arena.minY + (arena.landMaxY - arena.minY) * 0.5 - b.y,
              arena.minX + arena.width * 0.5 - b.x
            );
            desiredAngle = b.wanderTargetAngle;
          }
        } else {
          desiredSpeed = 0;
          const prevPeck = Math.floor(b.peckPhase / Math.PI);
          b.peckPhase += dt * 18;
          const currPeck = Math.floor(b.peckPhase / Math.PI);
          if (currPeck !== prevPeck && Math.random() < 0.45) {
            spawnFootParticle(b.x + b.facingX * 11 * u, b.y + 8 * u, 1, 0.45);
          }
        }
      }

      const turnSpeed = b.state === 'flee' ? turnAgility : 5.5;
      if (desiredSpeed > 0) {
        b.angle = lerpAngle(b.angle, desiredAngle, 1 - Math.exp(-turnSpeed * dt));
      }

      // Leve empurrão do vento e furacões nas galinhas durante o El Niño
      let birdPushX = weather.windForceX * 0.25;
      let birdPushY = 0;
      weather.tornadoes.forEach((tn) => {
        if (tn.scale < 0.2) return;
        const dx = b.x - tn.x;
        const dy = b.y - tn.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1 && dist < tn.radius * 2.0) {
          const str = (1 - dist / (tn.radius * 2.0)) * 130 * u;
          birdPushX += (-dy / dist) * str;
          birdPushY += (dx / dist) * str;
        }
      });

      const targetVx = Math.cos(b.angle) * desiredSpeed + birdPushX;
      const targetVy = Math.sin(b.angle) * desiredSpeed + birdPushY;
      const accel = 1 - Math.exp(-13 * dt);

      b.vx = lerp(b.vx, targetVx, accel);
      b.vy = lerp(b.vy, targetVy, accel);

      if (Math.abs(b.vx) > 8 * u) {
        b.facingX = b.vx >= 0 ? 1 : -1;
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      b.x = clamp(b.x, arena.minX + b.radius, arena.maxX - b.radius);
      b.y = clamp(b.y, arena.minY + b.radius, arena.landMaxY - b.radius);

      const actualSpeed = Math.hypot(b.vx, b.vy);
      if (actualSpeed > 10 * u) {
        b.runPhase += (actualSpeed / (16 * u)) * dt * 2.1;
        if (b.state === 'flee' && Math.random() < dt * 10) {
          spawnFootParticle(b.x - b.facingX * 7 * u, b.y + 9 * u, 1, 0.5);
        }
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
  function drawRooster34(x, y, facingX, runPhase, isFleeing, peckPhase, isPecking, scaleMultiplier = 1, variant = 'galo', inWater = false) {
    const u = viewport.unit * scaleMultiplier;
    const isHen = variant === 'galinha';
    const bounce = inWater
      ? Math.sin(runPhase * 0.7) * 1.8 * u
      : (isFleeing ? Math.abs(Math.sin(runPhase)) * 3.2 * u : Math.abs(Math.sin(runPhase * 0.7)) * 1.2 * u);

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(facingX, 1);

    // Se estiver nadando no rio fugindo, desenha ondinhas d'água ao redor do corpo em vez de pernas no chão
    if (!inWater) {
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
    }

    ctx.translate(0, -bounce);

    const tailWag = Math.sin(runPhase * 1.1) * 0.14;
    const plumes = isHen
      ? [
          { col: '#d99343', ang: -0.25 + tailWag, rx: 8.5 * u, ry: 3.4 * u, ox: -10 * u, oy: -4 * u },
          { col: '#b56c26', ang: 0.05 + tailWag, rx: 9.0 * u, ry: 3.5 * u, ox: -10.5 * u, oy: -1 * u }
        ]
      : [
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

    ctx.fillStyle = isHen ? '#f7d89c' : '#fff6e5';
    ctx.strokeStyle = '#572d13';
    ctx.lineWidth = 1.7 * u;
    ctx.beginPath();
    ctx.ellipse(0, 0, 11.5 * u, 8.8 * u, -0.1, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isHen ? '#d98c3f' : '#bd5b28';
    ctx.beginPath();
    ctx.ellipse(-3 * u, 1.5 * u, 7.5 * u, 5.5 * u, 0.1, 0, TAU);
    ctx.fill();

    const flap = isFleeing || inWater ? Math.sin(runPhase * 1.8) * 0.55 - 0.25 : -0.1;
    ctx.save();
    ctx.translate(-1 * u, -0.5 * u);
    ctx.rotate(flap);
    ctx.fillStyle = isHen ? '#e6a253' : '#cf6a32';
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

    const combScale = isHen ? 0.65 : 1.0;
    const combLobes = [
      { x: -3.2 * u * combScale, y: -7.5 * u, r: 2.6 * u * combScale },
      { x: 0 * u, y: -8.5 * u, r: 3.0 * u * combScale },
      { x: 3.0 * u * combScale, y: -7.2 * u, r: 2.4 * u * combScale }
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

    ctx.fillStyle = isHen ? '#fae2b0' : '#fff9ed';
    ctx.strokeStyle = '#572d13';
    ctx.lineWidth = 1.5 * u;
    ctx.beginPath();
    ctx.arc(0.5 * u, -2.5 * u, 5.8 * u, 0, TAU);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e02222';
    ctx.beginPath();
    ctx.ellipse(5.0 * u, 1.6 * u, 1.8 * u, 2.4 * u, 0.2, 0, TAU);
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

    if (inWater) {
      ctx.strokeStyle = 'rgba(225, 248, 255, 0.85)';
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.ellipse(0, 6.5 * u, 13 * u, 4.2 * u, 0, 0, Math.PI);
      ctx.stroke();
    }

    ctx.restore();
  }

  // ---- DESENHO 3/4 DO JACARÉ E DA CAPIVARA (NO RIO E COMO MONTARIA) ----
  function drawJacareSprite(x, y, dir, phase, isMounted) {
    const u = viewport.unit;
    const wag = Math.sin(phase) * 3.5 * u;
    const step = Math.sin(phase * 1.2) * 3.2 * u;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);

    if (isMounted) {
      // Sombra no chão e patinhas correndo em terra
      ctx.fillStyle = 'rgba(14, 34, 9, 0.32)';
      ctx.beginPath();
      ctx.ellipse(0, 15 * u, 26 * u, 8 * u, 0, 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#25612c';
      ctx.strokeStyle = '#143818';
      ctx.lineWidth = 1.3 * u;
      ctx.beginPath();
      ctx.ellipse(-10 * u - step, 12 * u, 5 * u, 3.2 * u, 0, 0, TAU);
      ctx.ellipse(9 * u + step, 12 * u, 5 * u, 3.2 * u, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }

    // Cauda escamosa balançando
    ctx.fillStyle = '#2f7a38';
    ctx.strokeStyle = '#163d1b';
    ctx.lineWidth = 1.6 * u;
    ctx.beginPath();
    ctx.moveTo(-12 * u, 1 * u);
    ctx.quadraticCurveTo(-24 * u, -2 * u + wag, -34 * u, 4 * u + wag);
    ctx.quadraticCurveTo(-22 * u, 10 * u + wag * 0.5, -12 * u, 9 * u);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Corpo robusto verde do jacaré
    ctx.fillStyle = '#3b8c42';
    ctx.beginPath();
    ctx.ellipse(0, 5 * u, 18 * u, 8.2 * u, 0, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Escamas dorsais serrilhadas
    ctx.fillStyle = '#1f5424';
    for (let s = -12; s <= 8; s += 5.5) {
      ctx.beginPath();
      ctx.arc(s * u, -1.8 * u, 2.2 * u, 0, TAU);
      ctx.fill();
    }

    // Focinho comprido com dentinhos brancos fofos
    ctx.fillStyle = '#479c4c';
    ctx.beginPath();
    ctx.roundRect(11 * u, 1 * u, 19 * u, 7.5 * u, 3.8 * u);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(16 * u, 8.2 * u);
    ctx.lineTo(18 * u, 10.6 * u);
    ctx.lineTo(20 * u, 8.2 * u);
    ctx.moveTo(22 * u, 8.2 * u);
    ctx.lineTo(24 * u, 10.6 * u);
    ctx.lineTo(26 * u, 8.2 * u);
    ctx.fill();

    // Olhos amarelos salientes no topo da cabeça
    ctx.fillStyle = '#3b8c42';
    ctx.beginPath();
    ctx.arc(13 * u, -1.2 * u, 4.2 * u, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffe24d';
    ctx.beginPath();
    ctx.arc(14 * u, -1.6 * u, 2.3 * u, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#141414';
    ctx.fillRect(13.8 * u, -3.2 * u, 1.1 * u, 3.2 * u);

    if (!isMounted) {
      // Espuma da água cortada pelo jacaré nadando
      ctx.strokeStyle = 'rgba(218, 248, 255, 0.78)';
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.moveTo(-26 * u, 10 * u);
      ctx.quadraticCurveTo(0, 13 * u, 28 * u, 9 * u);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawCapivaraSprite(x, y, dir, phase, isMounted) {
    const u = viewport.unit;
    const bounce = isMounted ? Math.abs(Math.sin(phase)) * 3 * u : Math.sin(phase) * 1.5 * u;
    const step = Math.sin(phase * 1.3) * 4.5 * u;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);

    if (isMounted) {
      ctx.fillStyle = 'rgba(14, 34, 9, 0.30)';
      ctx.beginPath();
      ctx.ellipse(0, 15 * u, 21 * u, 7.5 * u, 0, 0, TAU);
      ctx.fill();

      ctx.fillStyle = '#5c381f';
      ctx.strokeStyle = '#361e0e';
      ctx.lineWidth = 1.3 * u;
      ctx.beginPath();
      ctx.roundRect(-12 * u - step, 8 * u, 5 * u, 7.5 * u, 2 * u);
      ctx.roundRect(7 * u + step, 8 * u, 5 * u, 7.5 * u, 2 * u);
      ctx.fill();
      ctx.stroke();
    }

    ctx.translate(0, -bounce);

    // Corpo roliço fofo marrom da capivara
    const furGrad = ctx.createRadialGradient(-2 * u, 1 * u, 2 * u, 0, 4 * u, 20 * u);
    furGrad.addColorStop(0, '#b57b4e');
    furGrad.addColorStop(0.65, '#8c5832');
    furGrad.addColorStop(1, '#663c1e');

    ctx.fillStyle = furGrad;
    ctx.strokeStyle = '#3d210e';
    ctx.lineWidth = 1.7 * u;
    ctx.beginPath();
    ctx.ellipse(-2 * u, 4 * u, 16.5 * u, 10.2 * u, -0.05, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Cabeça quadradinha clássica da capivara
    ctx.fillStyle = '#996239';
    ctx.beginPath();
    ctx.roundRect(7 * u, -7 * u, 16 * u, 12.5 * u, 5 * u);
    ctx.fill();
    ctx.stroke();

    // Orelhinha redonda
    ctx.fillStyle = '#734523';
    ctx.beginPath();
    ctx.arc(9.5 * u, -7.2 * u, 2.8 * u, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Focinho escuro e olhinho tranquilo ("capivara zen")
    ctx.fillStyle = '#382010';
    ctx.beginPath();
    ctx.ellipse(21.2 * u, -1.5 * u, 2.2 * u, 3.0 * u, 0, 0, TAU);
    ctx.fill();

    ctx.strokeStyle = '#241308';
    ctx.lineWidth = 1.6 * u;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(13.5 * u, -2.8 * u);
    ctx.lineTo(17.2 * u, -2.8 * u);
    ctx.stroke();

    if (!isMounted) {
      ctx.strokeStyle = 'rgba(218, 248, 255, 0.8)';
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.moveTo(-18 * u, 10 * u);
      ctx.quadraticCurveTo(0, 13 * u, 22 * u, 9.5 * u);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawRiverDynamic() {
    const u = viewport.unit;
    const fL = arena.fenceLeft;
    const fR = arena.fenceRight;
    const rTop = arena.riverTop;
    const rH = arena.riverBottom - rTop;

    // Correnteza animada do rio
    ctx.save();
    ctx.strokeStyle = 'rgba(214, 246, 255, 0.36)';
    ctx.lineWidth = 1.7 * u;
    ctx.lineCap = 'round';
    const spacing = 68 * u;
    const offset = (perfTime * 28 * u) % spacing;
    for (let x = fL - spacing + offset; x < fR; x += spacing) {
      const y1 = rTop + rH * 0.32;
      const y2 = rTop + rH * 0.68;
      ctx.beginPath();
      ctx.moveTo(x, y1);
      ctx.lineTo(x + 22 * u, y1);
      ctx.moveTo(x + 26 * u, y2);
      ctx.lineTo(x + 48 * u, y2);
      ctx.stroke();
    }
    ctx.restore();

    // Desenha o Jacaré ou Capivara nadando no rio
    if (riverCreature.active) {
      if (riverCreature.type === 'jacare') {
        drawJacareSprite(riverCreature.x, riverCreature.y, riverCreature.dir, riverCreature.swimPhase, false);
      } else {
        drawCapivaraSprite(riverCreature.x, riverCreature.y, riverCreature.dir, riverCreature.swimPhase, false);
      }

      // Etiqueta chamativa acima do animal do rio
      ctx.save();
      ctx.font = `900 ${Math.round(10.5 * u)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 2.8 * u;
      ctx.strokeStyle = '#0d2e3d';
      ctx.fillStyle = riverCreature.type === 'jacare' ? '#8dff9b' : '#ffe278';
      const hint = riverCreature.type === 'jacare' ? 'JACARÉ (IMUNE)' : 'CAPIVARA (VELOZ)';
      ctx.strokeText(hint, riverCreature.x, riverCreature.y - 16 * u);
      ctx.fillText(hint, riverCreature.x, riverCreature.y - 16 * u);
      ctx.restore();
    }
  }

  function drawPlayerProjectiles() {
    const u = viewport.unit;
    playerProjectiles.forEach((pr) => {
      if (pr.kind === 'bullet') {
        // Balas douradas da metralhadora do Rango com rastro luminoso
        ctx.save();
        ctx.translate(pr.x, pr.y);
        ctx.rotate(pr.angle);

        const trailLen = pr.special ? 20 * u : 15 * u;
        const grad = ctx.createLinearGradient(-trailLen, 0, 5 * u, 0);
        grad.addColorStop(0, 'rgba(255, 224, 96, 0)');
        grad.addColorStop(0.65, 'rgba(255, 210, 72, 0.72)');
        grad.addColorStop(1, '#fff9d6');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(-trailLen * 0.35, 0, trailLen * 0.65, 2.8 * u, 0, 0, TAU);
        ctx.fill();

        ctx.fillStyle = '#ffe052';
        ctx.strokeStyle = '#6e4009';
        ctx.lineWidth = 1.2 * u;
        ctx.beginPath();
        ctx.ellipse(2 * u, 0, 5.2 * u, 2.6 * u, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(3.5 * u, -0.5 * u, 1.3 * u, 0, TAU);
        ctx.fill();
        ctx.restore();
      } else {
        // Machadinho / cutelo giratório do Rancho (cozinheiro)
        ctx.save();
        ctx.translate(pr.x, pr.y);

        // Sombra no chão acompanhando o machadinho no ar
        ctx.fillStyle = 'rgba(18, 36, 10, 0.24)';
        ctx.beginPath();
        ctx.ellipse(0, 12 * u, 9 * u, 4 * u, 0, 0, TAU);
        ctx.fill();

        // Arco brilhante de movimento giratório
        ctx.strokeStyle = pr.special ? 'rgba(255, 195, 130, 0.62)' : 'rgba(220, 240, 255, 0.56)';
        ctx.lineWidth = 2.2 * u;
        ctx.beginPath();
        ctx.arc(0, 0, 11.5 * u, pr.rot - 1.5, pr.rot + 0.3);
        ctx.stroke();

        ctx.rotate(pr.rot);
        const s = pr.special ? 1.15 : 1.0;

        // Cabo de madeira do machadinho
        ctx.strokeStyle = '#47230a';
        ctx.lineWidth = 4.6 * u * s;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-9 * u * s, 0);
        ctx.lineTo(4 * u * s, 0);
        ctx.stroke();

        ctx.strokeStyle = '#a35d24';
        ctx.lineWidth = 2.8 * u * s;
        ctx.beginPath();
        ctx.moveTo(-8.5 * u * s, 0);
        ctx.lineTo(3.5 * u * s, 0);
        ctx.stroke();

        // Lâmina de aço afiada
        ctx.fillStyle = '#d7e3ed';
        ctx.strokeStyle = '#3a4854';
        ctx.lineWidth = 1.5 * u;
        ctx.beginPath();
        ctx.moveTo(0.5 * u * s, -2 * u * s);
        ctx.lineTo(9.5 * u * s, -7.5 * u * s);
        ctx.quadraticCurveTo(12.2 * u * s, 0.5 * u * s, 8.2 * u * s, 8.2 * u * s);
        ctx.lineTo(0.5 * u * s, 3.2 * u * s);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Fio brilhante da lâmina
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.5 * u;
        ctx.beginPath();
        ctx.moveTo(9.0 * u * s, -6.2 * u * s);
        ctx.quadraticCurveTo(11.1 * u * s, 0.4 * u * s, 7.8 * u * s, 6.8 * u * s);
        ctx.stroke();

        ctx.restore();
      }
    });
  }

  function drawFarmer34() {
    const u = viewport.unit;
    const isMiguel = selectedCharId === 'miguel';
    const isJose = selectedCharId === 'jose';
    const isRango = selectedCharId === 'rango';
    const isRancho = selectedCharId === 'rancho';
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
      ctx.strokeStyle = isMiguel
        ? 'rgba(255, 214, 74, 0.75)'
        : isJose
          ? 'rgba(156, 255, 94, 0.78)'
          : isRango
            ? 'rgba(255, 192, 68, 0.82)'
            : 'rgba(255, 118, 92, 0.82)';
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
    const isMounted = Boolean(player.mountType && player.mountTimer > 0);
    const step = isMoving && !isMounted ? Math.sin(player.walkPhase) : 0;
    const walkBounce = isMoving ? Math.abs(Math.sin(player.walkPhase)) * 2.6 * u : Math.sin(perfTime * 3.2) * 0.8 * u;
    const mountLift = isMounted ? 10 * u : 0;
    const totalLift = (hopOffset > 0 ? hopOffset : walkBounce) + mountLift;
    const grabReach = player.grabVisualTimer > 0
      ? Math.sin((player.grabVisualTimer / 0.25) * Math.PI) * 9 * u
      : 0;

    // Desenha o Jacaré ou Capivara por baixo quando o fazendeiro estiver montado!
    if (isMounted) {
      if (player.mountType === 'jacare') {
        drawJacareSprite(player.x, player.y + 3 * u - hopOffset * 0.5, player.facingX, player.mountStepPhase, true);
      } else {
        drawCapivaraSprite(player.x, player.y + 3 * u - hopOffset * 0.5, player.facingX, player.mountStepPhase, true);
      }
    }

    ctx.save();
    ctx.translate(player.x, player.y - totalLift);
    ctx.scale(player.facingX, 1);

    // Inclinação aerodinâmica para frente durante a Corrida Rápida do Sr Miguel
    if (isSpecial && isMiguel) {
      ctx.rotate(0.14);
    }

    // 3) Pernas e botas (dobram alegremente no ar durante o Pulinho Rápido do Sr José)
    const pantsColor = isMiguel
      ? '#265c8f'
      : isJose
        ? '#5e3c20'
        : isRango
          ? '#3b4d24'
          : '#2f343a';
    const bootColorA = isRango || isRancho ? '#1e2124' : '#4a260e';
    const bootColorB = isRango || isRancho ? '#2a2e33' : '#592f13';
    const isHoppingAir = isJose && hopOffset > 4 * u;
    const legAngleA = isHoppingAir ? -0.58 : -step * 0.44;
    const legAngleB = isHoppingAir ? 0.58 : step * 0.44;

    ctx.save();
    ctx.translate(-3.5 * u, 7 * u);
    ctx.rotate(legAngleA);
    ctx.fillStyle = pantsColor;
    ctx.fillRect(-3 * u, 0, 6 * u, 7 * u);
    ctx.fillStyle = bootColorA;
    ctx.strokeStyle = '#181410';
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
    ctx.fillStyle = bootColorB;
    ctx.strokeStyle = '#181410';
    ctx.lineWidth = 1.2 * u;
    ctx.beginPath();
    ctx.roundRect(-3.0 * u, 5.5 * u, 8.0 * u, 4.5 * u, 2 * u);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 4) Braço de trás
    const shirtColor = isMiguel
      ? '#d63e2f'
      : isJose
        ? '#3a8c3e'
        : isRango
          ? '#4f6632'
          : '#f7f5f0';
    const shirtStroke = isMiguel
      ? '#5c1811'
      : isJose
        ? '#1b451d'
        : isRango
          ? '#223013'
          : '#6b655d';
    const skinColor = isMiguel
      ? '#f5c193'
      : isJose
        ? '#e5ab7a'
        : isRango
          ? '#e8b384'
          : '#f5c397';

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
    ctx.fillStyle = skinColor;
    ctx.beginPath();
    ctx.arc(0.5 * u + grabReach * 0.3, 10 * u, 2.8 * u, 0, TAU);
    ctx.fill();
    ctx.restore();

    // 5) Tronco e roupas
    ctx.fillStyle = shirtColor;
    ctx.strokeStyle = isRancho ? '#59534c' : '#2b1508';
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
    } else if (isJose) {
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
    } else if (isRango) {
      // Manchas camufladas da farda + colete tático e cinto militar
      ctx.fillStyle = '#33441f';
      ctx.beginPath();
      ctx.ellipse(-4.5 * u, -1 * u, 3.8 * u, 2.8 * u, 0.3, 0, TAU);
      ctx.ellipse(4.5 * u, 4 * u, 4.0 * u, 2.8 * u, -0.2, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#6c8041';
      ctx.beginPath();
      ctx.ellipse(3.5 * u, -2.5 * u, 3.2 * u, 2.4 * u, 0.2, 0, TAU);
      ctx.fill();

      // Colete tático central e cinto com fivela dourada
      ctx.fillStyle = '#374722';
      ctx.fillRect(-3.8 * u, -5.5 * u, 7.6 * u, 13.5 * u);
      ctx.fillStyle = '#262119';
      ctx.fillRect(-9 * u, 4.2 * u, 18 * u, 3.2 * u);
      ctx.fillStyle = '#e0b84c';
      ctx.fillRect(-2.2 * u, 3.8 * u, 4.4 * u, 4.0 * u);
    } else if (isRancho) {
      // Lenço vermelho de chef + botões duplos do dólmã branco
      ctx.fillStyle = '#d93226';
      ctx.strokeStyle = '#751710';
      ctx.lineWidth = 1.1 * u;
      ctx.beginPath();
      ctx.moveTo(-5.5 * u, -5.8 * u);
      ctx.lineTo(5.5 * u, -5.8 * u);
      ctx.lineTo(1.0 * u, 1.2 * u);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#3d3935';
      [-2.5, 2.8].forEach((bx) => {
        [2.2, 6.0].forEach((by) => {
          ctx.beginPath();
          ctx.arc(bx * u, by * u, 1.2 * u, 0, TAU);
          ctx.fill();
        });
      });
    }

    // 6) Braço da frente (+ arma do Rango ou machadinho do Rancho)
    ctx.save();
    ctx.translate(-6.8 * u, -2 * u);
    const frontArmRot = isRango
      ? -0.22
      : isRancho
        ? (step * 0.35 - (player.weaponRecoil > 0 ? player.weaponRecoil * 1.15 : 0))
        : (isHoppingAir ? 0.55 : (step * 0.45 - (grabReach > 0 ? 0.85 : 0)));
    ctx.rotate(frontArmRot);
    ctx.fillStyle = shirtColor;
    ctx.strokeStyle = shirtStroke;
    ctx.lineWidth = 1.3 * u;
    ctx.beginPath();
    ctx.roundRect(-3 * u, 0, 5.6 * u, 9.5 * u + grabReach * 0.35, 2.5 * u);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = skinColor;
    ctx.strokeStyle = '#754420';
    ctx.lineWidth = 1 * u;
    ctx.beginPath();
    ctx.arc(-0.2 * u, 10 * u + grabReach * 0.45, 3.0 * u, 0, TAU);
    ctx.fill();
    ctx.stroke();

    // Machadinho na mão do Rancho (cozinheiro)
    if (isRancho) {
      ctx.save();
      ctx.translate(1.5 * u, 10 * u);
      ctx.rotate(-0.65);
      ctx.strokeStyle = '#7d4418';
      ctx.lineWidth = 2.6 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 3 * u);
      ctx.lineTo(0, -10 * u);
      ctx.stroke();

      ctx.fillStyle = '#dce7f0';
      ctx.strokeStyle = '#3f4d59';
      ctx.lineWidth = 1.2 * u;
      ctx.beginPath();
      ctx.moveTo(-1 * u, -10 * u);
      ctx.lineTo(8.5 * u, -12 * u);
      ctx.lineTo(7.5 * u, -3.5 * u);
      ctx.lineTo(-1 * u, -5 * u);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Metralhadora do Rango (exército) posicionada na frente do tronco
    if (isRango) {
      const kick = player.weaponRecoil * 3.8 * u;
      ctx.save();
      ctx.translate(2.5 * u - kick, 2.5 * u);

      // Coronha de madeira/polímero
      ctx.fillStyle = '#2d3136';
      ctx.strokeStyle = '#14171a';
      ctx.lineWidth = 1.2 * u;
      ctx.beginPath();
      ctx.roundRect(-10 * u, -2.4 * u, 7.5 * u, 5.2 * u, 1.5 * u);
      ctx.fill();
      ctx.stroke();

      // Carregador curvo
      ctx.fillStyle = '#23272b';
      ctx.beginPath();
      ctx.roundRect(1.5 * u, 2.2 * u, 4.0 * u, 7.2 * u, 1.4 * u);
      ctx.fill();
      ctx.stroke();

      // Corpo principal da metralhadora
      ctx.fillStyle = '#474f57';
      ctx.beginPath();
      ctx.roundRect(-3.5 * u, -3.2 * u, 15.5 * u, 6.2 * u, 2 * u);
      ctx.fill();
      ctx.stroke();

      // Cano metálico perfurado
      ctx.fillStyle = '#25292e';
      ctx.fillRect(11.5 * u, -1.7 * u, 8.5 * u, 3.0 * u);
      ctx.strokeRect(11.5 * u, -1.7 * u, 8.5 * u, 3.0 * u);

      // Detalhe dourado da mira/culatra
      ctx.fillStyle = '#e6c24c';
      ctx.fillRect(0.5 * u, -4.4 * u, 3.5 * u, 1.5 * u);

      // Clarão de disparo na ponta do cano!
      if (player.weaponRecoil > 0.45) {
        ctx.fillStyle = 'rgba(255, 226, 86, 0.92)';
        ctx.beginPath();
        ctx.arc(21.5 * u, -0.2 * u, 5.2 * u, 0, TAU);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(21.5 * u, -0.2 * u, 2.4 * u, 0, TAU);
        ctx.fill();
      }
      ctx.restore();
    }

    // 7) Cabeça e Rosto
    ctx.fillStyle = skinColor;
    ctx.strokeStyle = '#593216';
    ctx.lineWidth = 1.6 * u;
    ctx.beginPath();
    ctx.arc(0, -13.5 * u, 8.6 * u, 0, TAU);
    ctx.fill();
    ctx.stroke();

    if (!isRango) {
      ctx.fillStyle = 'rgba(235, 105, 90, 0.32)';
      ctx.beginPath();
      ctx.arc(5.5 * u, -11.5 * u, 1.8 * u, 0, TAU);
      ctx.fill();
    }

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
    } else if (isJose) {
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
    } else if (isRango) {
      // Pintura tática verde nas bochechas e sobrancelhas firmes
      ctx.fillStyle = '#293b18';
      ctx.fillRect(-5.0 * u, -11.8 * u, 4.2 * u, 1.8 * u);
      ctx.fillRect(3.2 * u, -11.8 * u, 4.2 * u, 1.8 * u);

      ctx.strokeStyle = '#2e1d10';
      ctx.lineWidth = 1.6 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-3.0 * u, -16.8 * u);
      ctx.lineTo(0.8 * u, -16.0 * u);
      ctx.moveTo(6.6 * u, -16.8 * u);
      ctx.lineTo(3.0 * u, -16.0 * u);
      ctx.stroke();

      ctx.strokeStyle = '#5e3418';
      ctx.lineWidth = 1.5 * u;
      ctx.beginPath();
      ctx.moveTo(-0.5 * u, -9.2 * u);
      ctx.lineTo(4.2 * u, -9.2 * u);
      ctx.stroke();
    } else if (isRancho) {
      // Bigodão clássico de chef cozinheiro
      ctx.fillStyle = '#4a2b14';
      ctx.beginPath();
      ctx.moveTo(2.0 * u, -10.8 * u);
      ctx.bezierCurveTo(-0.2 * u, -12.6 * u, -4.4 * u, -11.8 * u, -5.6 * u, -9.4 * u);
      ctx.bezierCurveTo(-2.8 * u, -8.4 * u, 0.4 * u, -9.2 * u, 2.0 * u, -10.0 * u);
      ctx.bezierCurveTo(3.6 * u, -9.2 * u, 6.6 * u, -8.4 * u, 8.2 * u, -9.6 * u);
      ctx.bezierCurveTo(7.4 * u, -12.0 * u, 4.0 * u, -12.6 * u, 2.0 * u, -10.8 * u);
      ctx.fill();
    }

    // 8) Chapéu / Capacete no topo
    ctx.save();
    ctx.translate(0, -20.5 * u);
    ctx.rotate(-0.05);

    if (isRango) {
      // Capacete militar camuflado do Exército
      ctx.fillStyle = '#4c662e';
      ctx.strokeStyle = '#202e12';
      ctx.lineWidth = 1.7 * u;
      ctx.beginPath();
      ctx.moveTo(-11.2 * u, 2.2 * u);
      ctx.bezierCurveTo(-11.5 * u, -8.2 * u, 11.5 * u, -8.2 * u, 11.2 * u, 2.2 * u);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Aba frontal do capacete e brilho
      ctx.fillStyle = '#384f20';
      ctx.beginPath();
      ctx.ellipse(0.5 * u, 2.2 * u, 12.2 * u, 3.0 * u, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = 'rgba(155, 194, 102, 0.55)';
      ctx.lineWidth = 2.0 * u;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-1 * u, -1.5 * u, 6.2 * u, Math.PI * 1.15, Math.PI * 1.72);
      ctx.stroke();
    } else if (isRancho) {
      // Chapéu alto fofo branco de cozinheiro (toque)
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#736c64';
      ctx.lineWidth = 1.6 * u;
      ctx.beginPath();
      ctx.moveTo(-8.6 * u, 1.5 * u);
      ctx.bezierCurveTo(-14.0 * u, -4.5 * u, -10.0 * u, -12.2 * u, -3.5 * u, -10.8 * u);
      ctx.bezierCurveTo(-1.5 * u, -14.8 * u, 4.5 * u, -14.5 * u, 5.6 * u, -10.5 * u);
      ctx.bezierCurveTo(11.8 * u, -11.5 * u, 13.8 * u, -4.0 * u, 8.6 * u, 1.5 * u);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Faixa dobrada na base do chapéu de chef
      ctx.fillStyle = '#ebe6de';
      ctx.beginPath();
      ctx.roundRect(-8.8 * u, -0.5 * u, 17.6 * u, 4.2 * u, 1.6 * u);
      ctx.fill();
      ctx.stroke();
    } else {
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
    }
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
    } else if (isMounted) {
      ctx.save();
      ctx.font = `900 ${Math.round(11 * u)}px "Trebuchet MS", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3 * u;
      ctx.strokeStyle = '#12290a';
      ctx.fillStyle = player.mountType === 'jacare' ? '#8cff9d' : '#ffe278';
      const mLabel =
        player.mountType === 'jacare'
          ? `JACARÉ IMUNE ${player.mountTimer.toFixed(1)}s`
          : `CAPIVARA ${player.mountTimer.toFixed(1)}s`;
      ctx.strokeText(mLabel, player.x, player.y - 34 * u - totalLift);
      ctx.fillText(mLabel, player.x, player.y - 34 * u - totalLift);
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

  function drawUfosAndBeams() {
    const u = viewport.unit;

    ufos.forEach((uItem) => {
      const hoverBob = Math.sin(perfTime * 7.5 + uItem.targetX * 0.01) * 3.5 * u;
      const altitude = 48 * u - hoverBob;

      const groundX = uItem.x;
      const groundY = uItem.y;
      const saucerX = uItem.x;
      const saucerY = uItem.y - altitude;

      ctx.fillStyle = 'rgba(12, 28, 12, 0.32)';
      ctx.beginPath();
      ctx.ellipse(groundX, groundY + 4 * u, 32 * u, 18 * u, 0, 0, TAU);
      ctx.fill();

      if (uItem.phase === 'beam') {
        const t = clamp(uItem.timer / uItem.duration, 0, 1);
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

        const dp = uItem.roosterDropProgress;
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
            Math.cos(uItem.nextRoosterAngle) >= 0 ? 1 : -1,
            perfTime * 24,
            true,
            0,
            false,
            roosterScale,
            uItem.variant || 'galo',
            false
          );
        }
      }

      ctx.save();
      ctx.translate(saucerX, saucerY);
      ctx.rotate(uItem.tilt);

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
    });
  }

  function drawTornadoes() {
    const u = viewport.unit;
    weather.tornadoes.forEach((tn) => {
      if (tn.scale < 0.08) return;
      const s = tn.scale * u;

      ctx.save();
      ctx.translate(tn.x, tn.y);

      // Sombra giratória no solo
      ctx.fillStyle = 'rgba(18, 36, 46, 0.30)';
      ctx.beginPath();
      ctx.ellipse(0, 6 * s, 20 * s, 9 * s, 0, 0, TAU);
      ctx.fill();

      // Funil em camadas espiraladas subindo para o céu
      for (let layer = 0; layer < 8; layer++) {
        const p = layer / 7;
        const swayX = Math.sin(tn.spin + layer * 0.9) * (3.5 + p * 8) * s;
        const ly = -p * 54 * s;
        const rx = lerp(8, 30, p) * s;
        const ry = rx * 0.34;

        ctx.fillStyle = `rgba(186, 214, 232, ${0.34 - p * 0.14})`;
        ctx.strokeStyle = `rgba(235, 248, 255, ${0.52 - p * 0.22})`;
        ctx.lineWidth = 1.6 * s;
        ctx.beginPath();
        ctx.ellipse(swayX, ly, rx, ry, 0, 0, TAU);
        ctx.fill();
        ctx.stroke();
      }

      // Folhinhas e poeira orbitando o furacão
      for (let d = 0; d < 5; d++) {
        const ang = tn.spin * 1.4 + (d / 5) * TAU;
        const dist = (12 + (d % 3) * 8) * s;
        const dy = -12 * s - d * 8 * s;
        ctx.fillStyle = d % 2 === 0 ? '#67b844' : '#e0b758';
        ctx.beginPath();
        ctx.ellipse(Math.cos(ang) * dist, dy + Math.sin(ang) * 4 * s, 3.2 * s, 1.8 * s, ang, 0, TAU);
        ctx.fill();
      }

      ctx.restore();
    });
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
        ctx.lineTo(d.x - d.len * 0.36, d.y + d.len);
      });
      ctx.stroke();

      // Folhas voando forte na ventania do El Niño
      weather.leaves.forEach((lf) => {
        ctx.save();
        ctx.translate(lf.x, lf.y);
        ctx.rotate(lf.rot);
        ctx.fillStyle = lf.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, lf.size, lf.size * 0.48, 0, 0, TAU);
        ctx.fill();
        ctx.restore();
      });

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
    drawRiverDynamic();
    drawAmbientSceneryAndWeather('ground');
    drawAlienAndSlime();

    // Ordenação por profundidade vertical (Y-sorting) entre o fazendeiro e todas as galinhas/galos
    const drawList = [{ kind: 'player', y: player.y }];
    birds.forEach((b) => drawList.push({ kind: 'bird', y: b.y, bird: b }));
    drawList.sort((a, b) => a.y - b.y);

    const u = viewport.unit;
    drawList.forEach((item) => {
      if (item.kind === 'player') {
        drawFarmer34();
      } else {
        const b = item.bird;
        if (!b.inWater) {
          ctx.fillStyle = 'rgba(16, 34, 9, 0.28)';
          ctx.beginPath();
          ctx.ellipse(b.x, b.y + 11 * u, 11.5 * u, 5 * u, 0, 0, TAU);
          ctx.fill();
        }
        drawRooster34(
          b.x,
          b.y,
          b.facingX,
          b.runPhase,
          b.state === 'flee' || b.state === 'escape_water',
          b.peckPhase,
          b.state === 'peck',
          1,
          b.variant,
          b.inWater
        );
      }
    });

    drawPlayerProjectiles();
    drawTornadoes();
    drawUfosAndBeams();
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
    updatePlayerProjectiles(dt);
    updateRiverCreature(dt);
    updateBirds(dt);
    updateAlienAndSlime(dt);
    updateUfos(dt);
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
    player.y = arena.minY + (arena.landMaxY - arena.minY) * 0.52;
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
    player.mountType = null;
    player.mountTimer = 0;
    player.mountStepPhase = 0;
    player.gunBurstLeft = 0;
    player.gunBurstTimer = 0;
    player.weaponRecoil = 0;
    player.specialVolleyTimer = 0;
    syncSpecialButtonUI();

    particles.length = 0;
    floatingTexts.length = 0;
    playerProjectiles.length = 0;
    slimeBalls.length = 0;
    slimeBullets.length = 0;
    slimePuddles.length = 0;
    ufos.length = 0;
    birds.length = 0;
    birdDirector.minTargetBirds = 1;
    birdDirector.multiBirdUnlocked = false;
    birdDirector.timeSinceLastCatch = 0;
    birdDirector.recentCatchTimes.length = 0;
    riverCreature.active = false;
    riverCreature.spawnCooldown = 7.5;
    alien.active = false;
    alien.respawnCooldown = 3.0;
    alienAmbush.active = false;
    alienAmbush.bannerTimer = 0;
    alienAmbush.squad.length = 0;
    radioAlertBanner.classList.add('hidden');

    resetWeather();
    initButterflies();
    spawnInitialBird();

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
    playerProjectiles.length = 0;
    player.gunBurstLeft = 0;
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

  if (charMiguelBtn) charMiguelBtn.addEventListener('click', () => selectCharacter('miguel', true));
  if (charJoseBtn) charJoseBtn.addEventListener('click', () => selectCharacter('jose', true));
  if (charRangoBtn) charRangoBtn.addEventListener('click', () => selectCharacter('rango', true));
  if (charRanchoBtn) charRanchoBtn.addEventListener('click', () => selectCharacter('rancho', true));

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
