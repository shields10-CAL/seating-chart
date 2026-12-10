(() => {
  const $ = selector => document.querySelector(selector);
  const $$ = selector => Array.from(document.querySelectorAll(selector));

  // Older classroom displays can lose glyphs when large text nodes are
  // repeatedly replaced. Only write when the displayed value changes.
  function updateText(element, value) {
    const text = String(value ?? '');
    if (element.textContent === text) return;
    const node = element.firstChild;
    if (node && node.nodeType === 3 && !node.nextSibling) node.nodeValue = text;
    else element.textContent = text;
  }
  function updateAttribute(element, name, value) {
    if (element.getAttribute(name) !== value) element.setAttribute(name, value);
  }
  function updateHidden(element, hidden) {
    if (element.hidden !== hidden) element.hidden = hidden;
  }

  const els = {
    board: $('.public-dashboard-board'),
    clockCard: $('#clockCard'),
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
    agendaCard: $('#agendaCard'),
    agendaToggleBtn: $('#agendaToggleBtn'),
    agendaPreview: $('#agendaPreview'),
    agendaEditor: $('#agendaEditor'),
    agendaInput: $('#agendaInput'),
    agendaEditBtn: $('#agendaEditBtn'),
    agendaDoneBtn: $('#agendaDoneBtn'),
    agendaHelpBtn: $('#agendaHelpBtn'),
    agendaHelpDialog: $('#agendaHelpDialog'),
    agendaHelpClose: $('#agendaHelpClose'),
    agendaHelpDone: $('#agendaHelpDone'),
    notesDayToggleBtn: $('#notesDayToggleBtn'),
    notesDaySymbol: $('#notesDaySymbol'),
    notesClockSymbol: $('#notesClockSymbol'),
    backgroundBtn: $('#backgroundBtn'),
    backgroundMenu: $('#backgroundMenu'),
    backgroundFile: $('#backgroundFile'),
    backgroundReplace: $('#backgroundReplace'),
    backgroundRemove: $('#backgroundRemove'),
    backgroundToggle: $('#backgroundToggle'),
    personalizationStatus: $('#personalizationStatus'),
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
  let notesShowDay = false;
  let agendaSelected = false, agendaEditing = false, agendaText = '';
  let background = { image: '', enabled: false };
  let backgroundRevision = 0;
  const agendaKey = 'cal-dashboard-agenda-v1';
  const backgroundKey = 'cal-dashboard-background-v1';
  function readLocal(key, fallback) {
    try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
  }
  function saveLocal(key, value) {
    try { localStorage.setItem(key, value); return true; }
    catch { return false; }
  }
  function personalMessage(message) {
    updateText(els.personalizationStatus, message);
    updateHidden(els.personalizationStatus, !message);
  }
  function validBackground(image) {
    return typeof image === 'string' && image.length <= 1800000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(image);
  }
  function renderBackground() {
    const active = background.enabled && validBackground(background.image);
    els.board.classList.toggle('photo-background', active);
    els.board.style.backgroundImage = active ? 'url("' + background.image + '")' : '';
    els.backgroundBtn.classList.toggle('background-active', active);
    els.backgroundToggle.textContent = active ? 'Disable' : 'Enable';
  }
  function storeBackground(next) {
    if (!saveLocal(backgroundKey, JSON.stringify(next))) {
      personalMessage('Could not save the background. Browser storage may be full or disabled.');
      return false;
    }
    background = next;
    renderBackground();
    personalMessage('');
    return true;
  }
  function setBackgroundMenu(open) {
    els.backgroundMenu.hidden = !open;
    els.backgroundBtn.setAttribute('aria-expanded', String(open));
  }
  function chooseBackground() {
    setBackgroundMenu(false);
    els.backgroundFile.value = '';
    els.backgroundFile.click();
  }
  function resizeBackground(file) {
    return new Promise((resolve, reject) => {
      if (!/^image\/(jpeg|png|webp|gif)$/.test(file.type) || file.size > 25000000) {
        reject(new Error('Choose a JPEG, PNG, WebP or GIF image under 25 MB.')); return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read the image.'));
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error('This image could not be opened.'));
        image.onload = () => {
          try {
            const scale = Math.min(1, 1920 / image.width, 1080 / image.height);
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            const ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            let result = canvas.toDataURL('image/jpeg', 0.82);
            if (result.length > 1800000) result = canvas.toDataURL('image/jpeg', 0.55);
            if (!validBackground(result)) throw new Error('The photo is too large to save. Try a smaller image.');
            resolve(result);
          } catch (error) { reject(error); }
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }
  els.backgroundBtn.addEventListener('click', () => {
    setLayoutMenu(false);
    if (!background.image) chooseBackground();
    else setBackgroundMenu(els.backgroundMenu.hidden);
  });
  els.backgroundReplace.addEventListener('click', chooseBackground);
  els.backgroundRemove.addEventListener('click', () => {
    backgroundRevision++;
    storeBackground({ image: '', enabled: false });
    setBackgroundMenu(false);
  });
  els.backgroundToggle.addEventListener('click', () => {
    backgroundRevision++;
    storeBackground({ ...background, enabled: !background.enabled });
    setBackgroundMenu(false);
  });
  els.backgroundFile.addEventListener('change', async () => {
    const file = els.backgroundFile.files && els.backgroundFile.files[0];
    if (!file) return;
    const revision = ++backgroundRevision;
    try {
      const image = await resizeBackground(file);
      if (revision === backgroundRevision) storeBackground({image, enabled:true});
    } catch (error) { if (revision === backgroundRevision) personalMessage(error.message || 'Could not load photo.'); }
    finally { els.backgroundFile.value = ''; }
  });
  document.addEventListener('click', event => {
    if (!els.backgroundMenu.hidden && !els.backgroundMenu.contains(event.target) && !els.backgroundBtn.contains(event.target)) setBackgroundMenu(false);
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !els.backgroundMenu.hidden) {
      setBackgroundMenu(false); els.backgroundBtn.focus();
    }
  });
  try {
    const stored = JSON.parse(readLocal(backgroundKey, '{}'));
    if (validBackground(stored.image)) background = {image:stored.image, enabled:stored.enabled === true};
  } catch {}
  renderBackground();

  // Small Markdown subset: tokenize raw text, escape each fragment, and
  // never run formatting substitutions over generated HTML or URL attributes.
  function renderAgendaMarkdown(source) {
    const escape = value => value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
    function safeLink(raw) {
      if (!/^https?:\/\//i.test(raw) || /[\s\u0000-\u001f\u007f\\]/.test(raw)) return null;
      try {
        const url = new URL(raw);
        return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname && !url.username && !url.password ? url.href : null;
      } catch { return null; }
    }
    function inline(value, allowLinks = true) {
      // One level of balanced parentheses in URLs is supported.
      const tokens = /\x60([^\x60\n]+)\x60|\[([^\]\n]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;
      let output = '', cursor = 0, match;
      while ((match = tokens.exec(value)) !== null) {
        output += escape(value.slice(cursor, match.index));
        if (match[1] !== undefined) output += '<code>' + escape(match[1]) + '</code>';
        else if (match[2] !== undefined) {
          const href = allowLinks && value[match.index - 1] !== '!' ? safeLink(match[3]) : null;
          output += href ? '<a href="' + escape(href) + '" target="_blank" rel="noopener noreferrer">' + inline(match[2], false) + '</a>' : escape(match[0]);
        } else if (match[4] !== undefined) output += '<strong>' + escape(match[4]) + '</strong>';
        else output += '<em>' + escape(match[5]) + '</em>';
        cursor = tokens.lastIndex;
      }
      return output + escape(value.slice(cursor));
    }
    let html = '', list = '';
    function closeList() { if (list) html += '</' + list + '>'; list = ''; }
    for (const line of String(source || '').replace(/\r\n?/g,'\n').split('\n')) {
      const heading = line.match(/^(#{1,3})\s+(.+)$/);
      const item = line.match(/^\s*(?:([-*])|(\d+)\.)\s+(.+)$/);
      if (item) {
        const kind = item[2] ? 'ol' : 'ul';
        if (list !== kind) { closeList(); list = kind; html += '<' + kind + '>'; }
        html += '<li>' + inline(item[3]) + '</li>';
      } else {
        closeList();
        if (heading) { const tag = 'h' + heading[1].length; html += '<' + tag + '>' + inline(heading[2]) + '</' + tag + '>'; }
        else if (line.trim()) html += '<p>' + inline(line) + '</p>';
        else html += '<div class="agenda-space"></div>';
      }
    }
    closeList();
    return html;
  }
  function renderAgenda() {
    els.agendaPreview.innerHTML = agendaText.trim() ? renderAgendaMarkdown(agendaText) : '<p class="agenda-empty">Click here to add learning targets or an agenda.</p>';
  }
  function saveAgenda() {
    agendaText = els.agendaInput.value.slice(0,6000);
    if (!saveLocal(agendaKey, agendaText)) personalMessage('Could not save class notes in this browser.');
    else personalMessage('');
  }
  function beginAgendaEdit() {
    if (agendaEditing || els.agendaCard.hidden) return;
    agendaEditing = true;
    els.agendaInput.value = agendaText;
    els.agendaPreview.hidden = true;
    els.agendaEditBtn.hidden = true;
    els.agendaEditor.hidden = false;
    els.agendaInput.focus();
  }
  function finishAgendaEdit() {
    if (!agendaEditing) return;
    saveAgenda();
    agendaEditing = false;
    renderAgenda();
    els.agendaEditor.hidden = true;
    els.agendaEditBtn.hidden = false;
    els.agendaPreview.hidden = false;
  }
  els.agendaPreview.addEventListener('click', event => {
    if (event && event.target && event.target.closest && event.target.closest('a')) return;
    beginAgendaEdit();
  });
  els.agendaPreview.addEventListener('keydown', event => {
    if (event.target && event.target !== els.agendaPreview) return;
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); beginAgendaEdit(); }
  });
  function closeAgendaHelp() {
    const dialog = els.agendaHelpDialog;
    if (typeof dialog.close === 'function' && dialog.open) dialog.close();
    else {
      dialog.removeAttribute('open');
      dialog.removeAttribute('aria-modal');
      dialog.classList.toggle('help-fallback', false);
      els.board.classList.toggle('agenda-help-open', false);
      els.board.removeAttribute('aria-hidden');
      els.board.removeAttribute('inert');
      els.agendaHelpBtn.focus();
    }
  }
  els.agendaHelpBtn.addEventListener('click', () => {
    finishAgendaEdit();
    const dialog = els.agendaHelpDialog;
    if (dialog.open || dialog.getAttribute('open') !== null) return;
    if (typeof dialog.showModal === 'function') dialog.showModal();
    else {
      dialog.setAttribute('open','');
      dialog.setAttribute('aria-modal','true');
      dialog.classList.toggle('help-fallback', true);
      els.board.classList.toggle('agenda-help-open', true);
      els.agendaHelpClose.focus();
      els.board.setAttribute('aria-hidden','true');
      els.board.setAttribute('inert','');
    }
  });
  els.agendaHelpClose.addEventListener('click', closeAgendaHelp);
  els.agendaHelpDone.addEventListener('click', closeAgendaHelp);
  els.agendaHelpDialog.addEventListener('close', () => els.agendaHelpBtn.focus());
  els.agendaHelpDialog.addEventListener('click', event => {
    if (event.target === els.agendaHelpDialog) closeAgendaHelp();
  });
  els.agendaHelpDialog.addEventListener('keydown', event => {
    const dialog = els.agendaHelpDialog;
    if (typeof dialog.showModal === 'function') return;
    if (event.key === 'Escape') { event.preventDefault(); closeAgendaHelp(); }
    if (event.key === 'Tab') {
      const items = Array.from(dialog.querySelectorAll('button, a[href]'));
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  els.agendaEditBtn.addEventListener('click', () => agendaEditing ? finishAgendaEdit() : beginAgendaEdit());
  els.agendaDoneBtn.addEventListener('click', finishAgendaEdit);
  els.agendaInput.addEventListener('input', saveAgenda);
  els.agendaInput.addEventListener('blur', finishAgendaEdit);
  els.agendaInput.addEventListener('keydown', event => {
    if (event.key === 'Escape' || (event.key === 'Enter' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault(); finishAgendaEdit(); els.agendaPreview.focus();
    }
  });
  agendaText = readLocal(agendaKey, '').slice(0,6000);
  agendaSelected = readLocal('cal-dashboard-agenda-visible', '0') === '1';
  renderAgenda();
  let musicPlayer = null, musicOpen = false, musicLoad = null;
  let musicReady = false, musicResumeOnReturn = false, musicPlaying = false;
  const musicBtn = $('#musicToggleBtn'), musicPanel = $('#musicPanel'), musicStatus = $('#musicStatus');
  const musicVolumeInput = $('#musicVolume'), musicVolumeValue = $('#musicVolumeValue'), musicMuteBtn = $('#musicMuteBtn');
  let musicVolume = 100, lastAudibleVolume = 100;
  try {
    const saved = localStorage.getItem('cal-dashboard-music-volume');
    if (saved !== null && saved !== '' && Number.isFinite(Number(saved))) musicVolume = Math.max(0, Math.min(100, Math.round(Number(saved))));
    const audible = localStorage.getItem('cal-dashboard-music-audible-volume');
    if (audible !== null && audible !== '' && Number(audible) > 0 && Number(audible) <= 100) lastAudibleVolume = Math.round(Number(audible));
    if (musicVolume > 0) lastAudibleVolume = musicVolume;
  } catch {}
  function renderMusicVolume() {
    musicVolumeInput.value = String(musicVolume);
    musicVolumeValue.textContent = musicVolume + '%';
    musicMuteBtn.setAttribute('aria-pressed', String(musicVolume === 0));
    musicMuteBtn.setAttribute('aria-label', musicVolume === 0 ? 'Unmute music' : 'Mute music');
    musicMuteBtn.title = musicVolume === 0 ? 'Unmute music' : 'Mute music';
    $('.music-volume-waves').hidden = musicVolume === 0;
    $('.music-muted-cross').hidden = musicVolume !== 0;
  }
  function setMusicVolume(value, apply = true) {
    if (!Number.isFinite(Number(value))) return;
    musicVolume = Math.max(0, Math.min(100, Math.round(Number(value))));
    if (musicVolume > 0) lastAudibleVolume = musicVolume;
    renderMusicVolume();
    try {
      localStorage.setItem('cal-dashboard-music-volume', String(musicVolume));
      localStorage.setItem('cal-dashboard-music-audible-volume', String(lastAudibleVolume));
    } catch {}
    if (apply && musicReady && musicPlayer) {
      musicPlayer.setVolume(musicVolume);
      if (musicVolume === 0) musicPlayer.mute();
      else musicPlayer.unMute();
    }
  }
  musicVolumeInput.addEventListener('input', () => setMusicVolume(musicVolumeInput.value));
  musicMuteBtn.addEventListener('click', () => setMusicVolume(musicVolume === 0 ? lastAudibleVolume : 0));
  renderMusicVolume();
  // Reflect volume changes made using YouTube's own player controls.
  setInterval(() => {
    if (!musicReady || !musicPlayer || document.hidden || document.activeElement === musicVolumeInput) return;
    const value = musicPlayer.isMuted() ? 0 : musicPlayer.getVolume();
    if (Number.isFinite(value) && value !== musicVolume) setMusicVolume(value, false);
  }, 1000);
  function setMusicPlaying(playing) {
    musicPlaying = Boolean(playing);
    musicBtn.classList.toggle('music-playing', musicPlaying);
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
    musicReady = false;
    musicResumeOnReturn = false;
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
      musicPlayer = new window.YT.Player('musicPlayer', {width:320,height:200,videoId:'rFZHOHl-L8A',playerVars:{autoplay:0,playsinline:1,origin:location.origin},events:{
        onReady:event => {
          if (!musicOpen || event.target !== musicPlayer) return;
          musicReady = true;
          setMusicVolume(musicVolume);
          if (document.hidden) { musicResumeOnReturn = true; musicStatus.textContent = 'Paused while dashboard is hidden.'; }
          else event.target.playVideo();
        },
        onStateChange:event => {
          if (!musicOpen || event.target !== musicPlayer) return;
          const playing = event.data === window.YT.PlayerState.PLAYING;
          if (playing && document.hidden) {
            musicResumeOnReturn = true;
            event.target.pauseVideo();
            setMusicPlaying(false);
            musicStatus.textContent = 'Paused while dashboard is hidden.';
            return;
          }
          setMusicPlaying(playing);
          musicStatus.textContent = document.hidden && musicResumeOnReturn ? 'Paused while dashboard is hidden.' : playing ? 'Playing on YouTube' : 'Use the player to start or resume music.';
        },
        onError:event => {
          if (!musicOpen || event.target !== musicPlayer) return;
          musicResumeOnReturn = false;
          setMusicPlaying(false);
          musicStatus.textContent='YouTube playback unavailable here. Use the link below.';
        }
      }});
    } catch(error) { if(musicOpen) musicStatus.textContent=error.message; }
  }
  musicBtn.addEventListener('click', toggleMusic);
  // YouTube embedded playback requires a visible player. Retain the session,
  // rather than destroying it, when switching away from the dashboard.
  document.addEventListener('visibilitychange', () => {
    if (!musicOpen || !musicReady || !musicPlayer) return;
    if (document.hidden) {
      const state = musicPlayer.getPlayerState();
      musicResumeOnReturn = musicPlaying || state === window.YT.PlayerState.PLAYING || state === window.YT.PlayerState.BUFFERING;
      if (musicResumeOnReturn) {
        musicPlayer.pauseVideo();
        setMusicPlaying(false);
        musicStatus.textContent = 'Paused while dashboard is hidden.';
      }
    } else if (musicResumeOnReturn) {
      musicResumeOnReturn = false;
      musicStatus.textContent = 'Resuming music…';
      musicPlayer.playVideo();
    }
  });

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
    const quadrant = dashboardLayout === 'quadrant';
    const notes = dashboardLayout === 'notes';
    const showAgenda = notes || (agendaSelected && !(quadrant && show));
    if (!showAgenda) finishAgendaEdit();
    els.timerCard.hidden = !show;
    els.board.classList.toggle('timer-visible', show);
    els.timerToggleBtn.setAttribute('aria-pressed', String(show));
    els.timerToggleBtn.setAttribute('aria-label', show ? 'Hide timer' : 'Show timer');
    els.clockCard.hidden = notes && (show || notesShowDay);
    els.dayCard.hidden = notes ? show || !notesShowDay : showAgenda || (quadrant && show);
    els.agendaCard.hidden = !showAgenda;
    els.agendaToggleBtn.hidden = notes;
    els.agendaToggleBtn.setAttribute('aria-pressed', String(showAgenda));
    els.agendaToggleBtn.setAttribute('aria-label', showAgenda ? 'Show A/B day' : 'Show agenda');
    els.agendaToggleBtn.title = showAgenda ? 'Show A/B day' : 'Show agenda';
    els.scheduleCard.hidden = notes;
    els.quadrantCountdownCard.hidden = !(quadrant || notes);
    els.scheduleSwapBtn.hidden = quadrant || notes;
    els.timerToggleBtn.hidden = false;
    els.notesDayToggleBtn.hidden = !notes;
    // The upper-right button offers the alternative to the current readout.
    // If a timer occupies that card, the button restores A/B day.
    const offerClock = notesShowDay && !show;
    els.notesDaySymbol.hidden = offerClock;
    els.notesClockSymbol.hidden = !offerClock;
    els.notesDayToggleBtn.setAttribute('aria-pressed', String(notesShowDay && !show));
    els.notesDayToggleBtn.setAttribute('aria-label', offerClock ? 'Show current time' : 'Show A/B day');
    els.notesDayToggleBtn.title = offerClock ? 'Show current time' : 'Show A/B day';
    els.timerCloseBtn.setAttribute('aria-label', 'Hide and reset timer');
    els.timerCloseBtn.title = 'Hide and reset timer';
  }

  els.notesDayToggleBtn.addEventListener('click', () => {
    if (dashboardLayout !== 'notes') return;
    const timerWasVisible = !els.timerCard.hidden;
    if (timerWasVisible) resetTimer();
    notesShowDay = timerWasVisible || !notesShowDay;
    saveLocal('cal-dashboard-notes-show-day', notesShowDay ? '1' : '0');
    setTimerVisible(false);
  });

  els.agendaToggleBtn.addEventListener('click', () => {
    if (dashboardLayout === 'notes') return;
    const timerWasReplacingDay = dashboardLayout === 'quadrant' && !els.timerCard.hidden;
    if (timerWasReplacingDay) {
      resetTimer();
      agendaSelected = true;
    } else {
      agendaSelected = !agendaSelected;
    }
    saveLocal('cal-dashboard-agenda-visible', agendaSelected ? '1' : '0');
    setTimerVisible(!timerWasReplacingDay && !els.timerCard.hidden);
  });

  function setLayout(layout) {
    dashboardLayout = ['classic','quadrant','notes'].includes(layout) ? layout : 'classic';
    els.board.classList.toggle('quadrant-layout', dashboardLayout === 'quadrant');
    els.board.classList.toggle('notes-layout', dashboardLayout === 'notes');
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

    updateText(els.timerRemaining, formatTimer(timerRemainingSeconds));
    const total = Math.max(1, timerDurationSeconds);
    const progress = Math.max(0, Math.min(100, timerRemainingSeconds / total * 100));
    const width = `${progress}%`;
    if (els.timerProgressFill.style.width !== width) els.timerProgressFill.style.width = width;
    updateAttribute(els.timerProgress, 'aria-valuenow', String(Math.round(progress)));

    updateHidden(els.timerSetup, timerStarted);
    updateHidden(els.timerRunning, !timerStarted);
    updateText(els.timerPauseIcon, timerRunning ? 'Ⅱ' : '▶');
    updateAttribute(els.timerPauseBtn, 'aria-label', timerRunning ? 'Pause timer' : 'Resume timer');
    if (els.timerPauseBtn.disabled !== timerCompleted) els.timerPauseBtn.disabled = timerCompleted;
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
    updateText(els.clockTime, now.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}));
    updateText(els.clockDate, now.toLocaleDateString([], {weekday:'long',month:'short',day:'numeric'}));
    if (!schoolConfig || !window.CALInfo) {
      syncTimerDisplay();
      return;
    }

    const snapshot = window.CALInfo.snapshot(schoolConfig, {
      dayOverride: 'auto',
      scheduleOverride: 'auto',
      fallbackDayType: 'A'
    }, now);

    els.dayCard.classList.toggle('a-day', snapshot.dayType === 'A');
    els.dayCard.classList.toggle('b-day', snapshot.dayType === 'B');
    els.dayCard.classList.toggle('neutral-day', !snapshot.dayType);
    updateText(els.dayLabel, snapshot.dayLabel);

    updateText(els.scheduleStatus, snapshot.scheduleStatus);
    updateText(els.scheduleTime, snapshot.scheduleTime);
    updateText(els.scheduleRemaining, snapshot.scheduleRemaining);
    updateText(els.dayScheduleLabel, snapshot.scheduleModeLabel.replace(/^[AB]-Day\s*·\s*/, ''));
    const hasCountdown = Number.isFinite(snapshot.secondsLeft);
    updateText(els.quadrantCountdownValue, hasCountdown ? formatTimer(snapshot.secondsLeft) : '—');
    updateText(els.quadrantCountdownDetail, hasCountdown ? snapshot.scheduleStatus : snapshot.scheduleRemaining || snapshot.scheduleStatus);

    if (Number.isFinite(snapshot.secondsLeft)) {
      const mins = Math.floor(snapshot.secondsLeft / 60);
      const secs = snapshot.secondsLeft % 60;
      const shortLabel = String(snapshot.titleLabel || '').replace(/^Period\s+/i, 'P');
      const title = `${mins}:${String(secs).padStart(2, '0')} · ${shortLabel} · CAL School Dashboard`;
      if (document.title !== title) document.title = title;
    } else {
      const title = snapshot.titleLabel
        ? `${snapshot.titleLabel} · CAL School Dashboard`
        : 'CAL School Dashboard';
      if (document.title !== title) document.title = title;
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

  els.layoutToggleBtn.addEventListener('click', () => { setBackgroundMenu(false); setLayoutMenu(els.layoutMenu.hidden); });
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
  els.timerToggleBtn.addEventListener('click', () => {
    unlockAudio();
    if (!els.timerCard.hidden) resetTimer();
    setTimerVisible(els.timerCard.hidden);
  });
  els.timerCloseBtn.addEventListener('click', () => {
    resetTimer();
    setTimerVisible(false);
    els.timerToggleBtn.focus();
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
  notesShowDay = readLocal('cal-dashboard-notes-show-day', '0') === '1';
  setLayout(dashboardLayout);
  setTimerVisible(false);
  render();
  loadConfig();
  setInterval(render, 1000);
  setInterval(() => { if (timerRunning) syncTimerDisplay(); }, 250);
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