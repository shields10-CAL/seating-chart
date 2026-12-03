(() => {
  const $ = selector => document.querySelector(selector);
  const $$ = selector => Array.from(document.querySelectorAll(selector));

  const els = {
    board: $('.public-dashboard-board'),
    clockTime: $('#clockTime'),
    clockDate: $('#clockDate'),
    dayCard: $('#dayCard'),
    dayLabel: $('#dayLabel'),
    scheduleCard: $('#scheduleCard'),
    scheduleStatus: $('#scheduleStatus'),
    scheduleTime: $('#scheduleTime'),
    scheduleRemaining: $('#scheduleRemaining'),
    dayScheduleLabel: $('#dayScheduleLabel'),
    scheduleSwapBtn: $('#scheduleSwapBtn'),
    timerToggleBtn: $('#timerToggleBtn'),
    layoutToggleBtn: $('#layoutToggleBtn'),
    layoutMenu: $('#layoutMenu'),
    dayTimerBtn: $('#dayTimerBtn'),
    quadrantCountdownCard: $('#quadrantCountdownCard'),
    quadrantCountdownValue: $('#quadrantCountdownValue'),
    quadrantCountdownDetail: $('#quadrantCountdownDetail'),
    timerCard: $('#timerCard'),
    timerCloseBtn: $('#timerCloseBtn'),
    timerSetup: $('#timerSetup'),
    timerRunning: $('#timerRunning'),
    timerInput: $('#timerInput'),
    timerStartBtn: $('#timerStartBtn'),
    timerRemaining: $('#timerRemaining'),
    timerProgress: $('#timerProgress'),
    timerProgressFill: $('#timerProgressFill'),
    timerPauseBtn: $('#timerPauseBtn'),
    timerPauseIcon: $('#timerPauseIcon'),
    timerResetBtn: $('#timerResetBtn'),
    dashboardError: $('#dashboardError')
  };

  let schoolConfig = null;
  let audioContext = null;
  let timerDurationSeconds = 300;
  let timerRemainingSeconds = 300;
  let timerEndAt = null;
  let timerRunning = false;
  let timerCompleted = false;
  let timerStarted = false;
  let dashboardLayout = 'classic';
  let musicPlayer = null, musicOpen = false, musicLoad = null;
  const musicBtn = $('#musicToggleBtn'), musicPanel = $('#musicPanel'), musicStatus = $('#musicStatus');
  function setMusicPlaying(playing) {
    musicBtn.classList.toggle('music-playing', playing);
    musicBtn.setAttribute('aria-label', musicOpen ? 'Stop classroom music' : 'Play classroom music');
  }
  function loadYoutube() {
    if (window.YT?.Player) return Promise.resolve();
    if (musicLoad) return musicLoad;
    musicLoad = new Promise((resolve,reject) => {
      window.onYouTubeIframeAPIReady = resolve;
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.onerror = () => reject(new Error('YouTube could not load.'));
      document.head.appendChild(script);
    }).catch(error => { musicLoad = null; throw error; });
    return musicLoad;
  }
  function stopMusic() {
    musicOpen = false;
    if (musicPlayer) { musicPlayer.destroy(); musicPlayer = null; }
    if (!$('#musicPlayer')) { const div = document.createElement('div'); div.id='musicPlayer'; musicPanel.prepend(div); }
    musicPanel.hidden = true;
    musicBtn.setAttribute('aria-pressed','false');
    setMusicPlaying(false);
  }
  async function toggleMusic() {
    if (musicOpen) { stopMusic(); return; }
    musicOpen = true; musicPanel.hidden = false;
    musicBtn.setAttribute('aria-pressed','true'); setMusicPlaying(false);
    musicStatus.textContent = 'Loading YouTube…';
    try {
      await loadYoutube();
      if (!musicOpen || musicPlayer) return;
      musicPlayer = new YT.Player('musicPlayer', {width:320,height:200,videoId:'rFZHOHl-L8A',playerVars:{autoplay:1,playsinline:1,origin:location.origin},events:{
        onReady:event => {if(musicOpen) event.target.playVideo();},
        onStateChange:event => {if(!musicOpen) return; setMusicPlaying(event.data === YT.PlayerState.PLAYING); musicStatus.textContent = event.data === YT.PlayerState.PLAYING ? 'Playing on YouTube' : 'Use the player to start or resume music.';},
        onError:() => {setMusicPlaying(false); musicStatus.textContent='YouTube playback unavailable here. Use the link below.';}
      }});
    } catch(error) { if(musicOpen) musicStatus.textContent=error.message; }
  }
  musicBtn.addEventListener('click', toggleMusic);
  document.addEventListener('visibilitychange', () => {if(document.hidden && musicOpen) stopMusic();});

  function ensureAudio() {
    if (audioContext) return audioContext;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return null;
    try {
      audioContext = new AudioContextClass();
      return audioContext;
    } catch {
      return null;
    }
  }

  function unlockAudio() {
    const context = ensureAudio();
    if (context?.state === 'suspended') context.resume().catch(() => {});
  }

  function playGentleDing() {
    const context = ensureAudio();
    if (!context || context.state !== 'running') return;
    const start = context.currentTime;
    [0, 0.38, 0.76, 0.89].forEach((offset, index) => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(index === 3 ? 1175 : 880, start + offset);
      gain.gain.setValueAtTime(0.0001, start + offset);
      gain.gain.exponentialRampToValueAtTime(0.18, start + offset + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + offset + 0.17);
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start(start + offset);
      oscillator.stop(start + offset + 0.18);
    });
  }

  function formatTimer(seconds) {
    const safe = Math.max(0, Math.floor(Number(seconds) || 0));
    const mins = Math.floor(safe / 60);
    const secs = safe % 60;
    return `${mins}:${String(secs).padStart(2, '0')}`;
  }

  function parseTimer(value) {
    const text = String(value || '').trim();
    if (!text) return 0;
    if (/^\d+$/.test(text)) return Math.max(0, Number(text) * 60);
    const match = text.match(/^(\d+):([0-5]?\d)$/);
    if (!match) return 0;
    return Number(match[1]) * 60 + Number(match[2]);
  }

  function setTimerVisible(visible) {
    const show = Boolean(visible);
    els.timerCard.hidden = !show;
    els.board.classList.toggle('timer-visible', show);
    els.timerToggleBtn.setAttribute('aria-pressed', show ? 'true' : 'false');
    els.timerToggleBtn.setAttribute('aria-label', show ? 'Hide timer' : 'Show timer');
    const quadrant = dashboardLayout === 'quadrant';
    els.dayCard.hidden = quadrant && show;
    els.dayTimerBtn.hidden = !quadrant;
    els.timerToggleBtn.hidden = quadrant;
    els.quadrantCountdownCard.hidden = !quadrant;
    els.scheduleSwapBtn.hidden = quadrant;
    $('.timer-close-symbol').hidden = quadrant;
    $('.timer-ab-symbol').hidden = !quadrant;
    els.timerCloseBtn.setAttribute('aria-label', quadrant ? 'Show A/B day' : 'Hide timer');
    els.timerCloseBtn.title = quadrant ? 'Show A/B day' : 'Hide timer';
  }

  function setLayout(layout) {
    dashboardLayout = layout === 'quadrant' ? 'quadrant' : 'classic';
    els.board.classList.toggle('quadrant-layout', dashboardLayout === 'quadrant');
    $$('[data-dashboard-layout]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.dashboardLayout === dashboardLayout)));
    setTimerVisible(!els.timerCard.hidden);
    try { localStorage.setItem('cal-dashboard-layout', dashboardLayout); } catch {}
  }

  function setLayoutMenu(open) {
    els.layoutMenu.hidden = !open;
    els.layoutToggleBtn.setAttribute('aria-expanded', String(open));
  }

  function syncTimerDisplay(now = Date.now()) {
    if (timerRunning && Number.isFinite(timerEndAt)) {
      timerRemainingSeconds = Math.max(0, Math.ceil((timerEndAt - now) / 1000));
      if (timerRemainingSeconds <= 0 && !timerCompleted) {
        timerRunning = false;
        timerEndAt = null;
        timerCompleted = true;
        playGentleDing();
      }
    }

    els.timerRemaining.textContent = formatTimer(timerRemainingSeconds);
    const total = Math.max(1, timerDurationSeconds);
    const progress = Math.max(0, Math.min(100, timerRemainingSeconds / total * 100));
    els.timerProgressFill.style.width = `${progress}%`;
    els.timerProgress.setAttribute('aria-valuenow', String(Math.round(progress)));

    els.timerSetup.hidden = timerStarted;
    els.timerRunning.hidden = !els.timerSetup.hidden;
    els.timerPauseIcon.textContent = timerRunning ? 'Ⅱ' : '▶';
    els.timerPauseBtn.setAttribute('aria-label', timerRunning ? 'Pause timer' : 'Resume timer');
    els.timerPauseBtn.disabled = timerCompleted;
  }

  function startTimer() {
    unlockAudio();
    if (timerStarted) return;
    const parsed = parseTimer(els.timerInput.value);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      els.timerInput.focus();
      return;
    }
    timerDurationSeconds = parsed;
    timerRemainingSeconds = parsed;
    els.timerInput.value = formatTimer(parsed);
    timerStarted = true;
    timerCompleted = false;
    timerEndAt = Date.now() + timerRemainingSeconds * 1000;
    timerRunning = true;
    syncTimerDisplay();
  }

  function toggleTimerPause() {
    unlockAudio();
    if (timerRunning) {
      timerRemainingSeconds = Math.max(0, Math.ceil((timerEndAt - Date.now()) / 1000));
      timerEndAt = null;
      timerRunning = false;
    } else if (timerRemainingSeconds > 0) {
      timerEndAt = Date.now() + timerRemainingSeconds * 1000;
      timerRunning = true;
      timerCompleted = false;
    }
    syncTimerDisplay();
  }

  function resetTimer() {
    timerRunning = false;
    timerEndAt = null;
    timerCompleted = false;
    timerStarted = false;
    timerRemainingSeconds = timerDurationSeconds;
    els.timerInput.value = formatTimer(timerDurationSeconds);
    syncTimerDisplay();
  }

  function addTimerSeconds(seconds) {
    const add = Math.max(0, Number(seconds) || 0);
    if (!add) return;
    const parsed = parseTimer(els.timerInput.value);
    const base = Number.isSafeInteger(parsed) && parsed > 0 ? parsed : 0;
    timerDurationSeconds = base + add;
    timerRemainingSeconds = timerDurationSeconds;
    timerCompleted = false;
    els.timerInput.value = formatTimer(timerDurationSeconds);
    if (timerRunning) timerEndAt = Date.now() + timerRemainingSeconds * 1000;
    syncTimerDisplay();
  }

  function render() {
    const now = new Date();
    els.clockTime.textContent = now.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
    els.clockDate.textContent = now.toLocaleDateString([], {weekday:'long',month:'short',day:'numeric'});
    if (!schoolConfig || !window.CALInfo) {
      syncTimerDisplay();
      return;
    }

    const snapshot = window.CALInfo.snapshot(schoolConfig, {
      dayOverride: 'auto',
      scheduleOverride: 'auto',
      fallbackDayType: 'A'
    }, now);

    els.clockTime.textContent = now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    els.clockDate.textContent = now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });

    els.dayCard.classList.toggle('a-day', snapshot.dayType === 'A');
    els.dayCard.classList.toggle('b-day', snapshot.dayType === 'B');
    els.dayCard.classList.toggle('neutral-day', !snapshot.dayType);
    els.dayLabel.textContent = snapshot.dayLabel;

    els.scheduleStatus.textContent = snapshot.scheduleStatus;
    els.scheduleTime.textContent = snapshot.scheduleTime;
    els.scheduleRemaining.textContent = snapshot.scheduleRemaining;
    els.dayScheduleLabel.textContent = snapshot.scheduleModeLabel.replace(/^[AB]-Day\s*·\s*/, '');
    const hasCountdown = Number.isFinite(snapshot.secondsLeft);
    els.quadrantCountdownValue.textContent = hasCountdown ? formatTimer(snapshot.secondsLeft) : '—';
    els.quadrantCountdownDetail.textContent = hasCountdown ? snapshot.scheduleStatus : snapshot.scheduleRemaining || snapshot.scheduleStatus;

    if (Number.isFinite(snapshot.secondsLeft)) {
      const mins = Math.floor(snapshot.secondsLeft / 60);
      const secs = snapshot.secondsLeft % 60;
      const shortLabel = String(snapshot.titleLabel || '').replace(/^Period\s+/i, 'P');
      document.title = `${mins}:${String(secs).padStart(2, '0')} · ${shortLabel} · CAL School Dashboard`;
    } else {
      document.title = snapshot.titleLabel
        ? `${snapshot.titleLabel} · CAL School Dashboard`
        : 'CAL School Dashboard';
    }

    syncTimerDisplay();
  }

  async function loadConfig(showError = true) {
    try {
      const response = await fetch('/api/public/school-info', { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load school schedule information.');
      const payload = await response.json();
      schoolConfig = payload.schoolConfig || null;
      els.dashboardError.hidden = true;
      render();
    } catch (error) {
      console.error(error);
      if (showError) {
        els.dashboardError.textContent = 'School schedule information is temporarily unavailable.';
        els.dashboardError.hidden = false;
      }
    }
  }

  els.scheduleSwapBtn.addEventListener('click', () => {
    const swapped = !els.scheduleCard.classList.contains('schedule-swapped');
    els.scheduleCard.classList.toggle('schedule-swapped', swapped);
    els.scheduleSwapBtn.setAttribute('aria-pressed', swapped ? 'true' : 'false');
    try { localStorage.setItem('cal-dashboard-schedule-swapped', swapped ? '1' : '0'); } catch {}
  });

  els.layoutToggleBtn.addEventListener('click', () => setLayoutMenu(els.layoutMenu.hidden));
  $$('[data-dashboard-layout]').forEach(button => button.addEventListener('click', () => {
    setLayout(button.dataset.dashboardLayout);
    setLayoutMenu(false);
    els.layoutToggleBtn.focus();
  }));
  document.addEventListener('click', event => {
    if (!els.layoutMenu.hidden && !els.layoutMenu.contains(event.target) && !els.layoutToggleBtn.contains(event.target)) setLayoutMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !els.layoutMenu.hidden) {
      setLayoutMenu(false);
      els.layoutToggleBtn.focus();
    }
  });
  els.dayTimerBtn.addEventListener('click', () => {
    unlockAudio();
    setTimerVisible(true);
    els.timerCloseBtn.focus();
  });
  els.timerToggleBtn.addEventListener('click', () => {
    unlockAudio();
    if (!els.timerCard.hidden) resetTimer();
    setTimerVisible(els.timerCard.hidden);
  });
  els.timerCloseBtn.addEventListener('click', () => {
    resetTimer();
    setTimerVisible(false);
    (dashboardLayout === 'quadrant' ? els.dayTimerBtn : els.timerToggleBtn).focus();
  });
  els.timerStartBtn.addEventListener('click', startTimer);
  els.timerPauseBtn.addEventListener('click', toggleTimerPause);
  els.timerResetBtn.addEventListener('click', resetTimer);
  $$('[data-add-timer]').forEach(button => {
    button.addEventListener('click', () => addTimerSeconds(button.dataset.addTimer));
  });
  els.timerInput.addEventListener('focus', () => {
    els.timerInput.select();
  });
  els.timerInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      startTimer();
    }
  });

  try {
    const swapped = localStorage.getItem('cal-dashboard-schedule-swapped') === '1';
    els.scheduleCard.classList.toggle('schedule-swapped', swapped);
    els.scheduleSwapBtn.setAttribute('aria-pressed', swapped ? 'true' : 'false');
  } catch {}

  try { dashboardLayout = localStorage.getItem('cal-dashboard-layout') || 'classic'; } catch {}
  setLayout(dashboardLayout);
  setTimerVisible(false);
  syncTimerDisplay();
  loadConfig();
  setInterval(render, 250);
  setInterval(() => loadConfig(false), 30000);
  document.addEventListener('pointerdown', unlockAudio, { once: true, passive: true });
  document.addEventListener('keydown', unlockAudio, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      loadConfig(false);
      syncTimerDisplay();
    }
  });
})();