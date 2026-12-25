/* МЕМ-ГАРДЕРОБ — движок игры */
(function () {
  'use strict';

  /* ---------- Данные и константы ---------- */
  const MEMES = window.MEMES || [];
  const FAKES = window.FAKES || [];
  const STORE_KEY = 'memefit.v1';
  const TOTAL = MEMES.length;
  const CATS = {
    aesthetic: { label: 'эстетика', short: 'Эстетика', emoji: '✨' },
    thing: { label: 'вещи', short: 'Вещи', emoji: '👗' },
    beauty: { label: 'бьюти', short: 'Бьюти', emoji: '💄' },
    social: { label: 'соцсети', short: 'Соцсети', emoji: '📱' },
    slang: { label: 'сленг', short: 'Сленг', emoji: '🧠' },
    ru: { label: 'наше', short: 'Наше', emoji: '🇷🇺' }
  };
  const MODES = {
    classic: { label: 'Угадай мем', seconds: 22, size: 10, mult: 1 },
    emoji: { label: 'Только эмодзи', seconds: 16, size: 10, mult: 1.25 },
    truth: { label: 'Мем или нет', seconds: 0, size: 12, mult: 1 }
  };
  const LETTERS = ['A', 'B', 'C', 'D'];
  const REDUCED = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ---------- Утилиты ---------- */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const byId = (id) => MEMES.find((m) => m.id === id);
  const artOf = (m) => `assets/img/memes/${m.id}.webp`;
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function shuffle(arr, rand = Math.random) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function sample(arr, n, rand = Math.random) {
    return shuffle(arr, rand).slice(0, n);
  }
  function hashStr(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }
  function mulberry32(a) {
    return function () {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function todayKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  const dailyRng = (salt = '') => mulberry32(hashStr(todayKey() + salt));

  /* ---------- Профиль ---------- */
  const blankProfile = () => ({
    v: 1,
    unlocked: {},
    newIds: [],
    totals: { correct: 0, answered: 0, runs: 0, perfectRuns: 0, perfectNoHint: 0, truthCorrect: 0, truthAnswered: 0, maxStreak: 0, dailyDone: 0 },
    best: { classic: 0, emoji: 0, truth: 0 },
    bestDaily: {},
    modesPlayed: {},
    daily: { date: '', score: 0 },
    sound: true
  });

  let profile = loadProfile();

  function loadProfile() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return blankProfile();
      const p = Object.assign(blankProfile(), JSON.parse(raw));
      p.totals = Object.assign(blankProfile().totals, p.totals || {});
      p.best = Object.assign(blankProfile().best, p.best || {});
      p.unlocked = p.unlocked || {};
      p.newIds = Array.isArray(p.newIds) ? p.newIds : [];
      p.modesPlayed = p.modesPlayed || {};
      p.bestDaily = p.bestDaily || {};
      p.daily = p.daily || { date: '', score: 0 };
      return p;
    } catch (e) {
      return blankProfile();
    }
  }
  function saveProfile() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(profile)); } catch (e) { /* приватный режим */ }
  }

  const unlockedCount = () => Object.keys(profile.unlocked).length;
  const xp = () => profile.totals.correct * 10 + unlockedCount() * 5 + profile.totals.truthCorrect * 8;
  const level = () => 1 + Math.floor(xp() / 250);
  const bestOverall = () => Math.max(profile.best.classic || 0, profile.best.emoji || 0, profile.best.truth || 0);

  /* ---------- Звук ---------- */
  let audioCtx = null;
  function ensureAudio() {
    if (!profile.sound) return null;
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function beep(freq, dur = 0.09, type = 'sine', gain = 0.05, delay = 0) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
  const sfx = {
    click: () => beep(320, 0.05, 'triangle', 0.035),
    correct: () => { beep(523, 0.1, 'triangle', 0.06); beep(784, 0.14, 'triangle', 0.055, 0.08); beep(1046, 0.16, 'triangle', 0.04, 0.16); },
    wrong: () => { beep(180, 0.18, 'sawtooth', 0.04); beep(120, 0.24, 'sawtooth', 0.035, 0.1); },
    finish: () => { [523, 659, 784, 1046].forEach((f, i) => beep(f, 0.18, 'triangle', 0.05, i * 0.1)); },
    tick: () => beep(880, 0.03, 'square', 0.015)
  };
  function haptic(ms) { if (navigator.vibrate) navigator.vibrate(ms); }

  /* ---------- Навигация ---------- */
  const screens = {};
  let activeScreen = 'home';

  function nav(name) {
    if (!screens[name]) return;
    if (activeScreen === 'quiz') stopTimer();
    activeScreen = name;
    Object.entries(screens).forEach(([key, el]) => el.classList.toggle('is-active', key === name));
    $$('.nav-link').forEach((b) => b.classList.toggle('is-active', b.dataset.nav === name));
    window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' });
    if (name === 'collection') { renderCollection(); profile.newIds = []; saveProfile(); }
    if (name === 'achievements') renderAchievements();
    if (name === 'home') renderHome();
  }

  /* ---------- Главная ---------- */
  let currentFilter = 'all';

  function renderHome() {
    $('#statLevel').textContent = level();
    $('#statUnlocked').textContent = `${unlockedCount()}/${TOTAL}`;
    $('#statBest').textContent = bestOverall();
    $('#statStreak').textContent = profile.totals.maxStreak || 0;
    renderFilters();
    renderDaily();
    renderTicker();
  }

  function renderFilters() {
    const host = $('#catFilters');
    const items = [{ id: 'all', short: 'Все', emoji: '🎲' }].concat(
      Object.entries(CATS).map(([id, c]) => ({ id, short: c.short, emoji: c.emoji }))
    );
    host.innerHTML = items.map((c) =>
      `<button type="button" class="filter${currentFilter === c.id ? ' is-active' : ''}" data-filter="${c.id}">${c.emoji} ${c.short}</button>`
    ).join('');
    const count = currentFilter === 'all' ? TOTAL : MEMES.filter((m) => m.cat === currentFilter).length;
    $('#filtersToggle').textContent = `${currentFilter === 'all' ? 'Все категории' : CATS[currentFilter].short} · ${count} ▾`;
  }

  function renderTicker() {
    const names = MEMES.map((m) => m.name);
    const chunk = names.slice(0, 60).map((n) => `<span>${esc(n)}</span>`).join('');
    $('#tickerTrack').innerHTML = chunk + chunk;
  }

  function renderDaily() {
    const meme = MEMES[hashStr(todayKey()) % TOTAL];
    $('#dailyArt').src = artOf(meme);
    $('#dailyArt').alt = `Иллюстрация мема: ${meme.emoji}`;
    $('#dailyName').textContent = meme.name;
    $('#dailyTip').textContent = meme.tip;
    const done = profile.daily.date === todayKey() ? profile.daily.score : 0;
    $('#dailyBtn').innerHTML = done
      ? `Ещё раз · рекорд ${done} <span>↻</span>`
      : `Челлендж дня <span>→</span>`;
    $('#dailyCard').onclick = null;
    $('#dailyBtn').onclick = (e) => { e.stopPropagation(); startRun('classic', { daily: true }); };
    $('#dailyCard').onclick = () => openMeme(meme);
  }

  /* ---------- Генерация раунда ---------- */
  let run = null;
  function makeQuestion(meme, pool, rand = Math.random) {
    const others = pool.filter((m) => m.id !== meme.id);
    const distractors = sample(others, 3, rand);
    if (distractors.length < 3) {
      sample(MEMES.filter((m) => m.id !== meme.id), 3, rand).forEach((m) => {
        if (!distractors.some((d) => d.id === m.id)) distractors.push(m);
      });
    }
    return { meme, options: shuffle([meme, ...distractors.slice(0, 3)], rand) };
  }

  function startRun(mode, opts = {}) {
    ensureAudio();
    sfx.click();
    const daily = !!opts.daily;
    const rand = daily ? dailyRng('quiz') : Math.random;
    let pool = currentFilter === 'all' ? MEMES : MEMES.filter((m) => m.cat === currentFilter);
    if (pool.length < 8) pool = MEMES;
    const size = daily ? 5 : MODES[mode].size;
    const picked = sample(pool, Math.min(size, pool.length), rand);
    const questions = picked.map((m) => makeQuestion(m, pool, rand));

    run = {
      mode, daily,
      questions,
      index: 0,
      score: 0,
      streak: 0,
      maxStreak: 0,
      answers: [],
      lives: { fifty: true, hint: true, skip: true },
      seconds: MODES[mode].seconds,
      timeLeft: MODES[mode].seconds,
      timerId: null,
      locked: false,
      newUnlocks: [],
      startedAt: Date.now(),
      modeLabel: daily ? 'Челлендж дня' : MODES[mode].label
    };
    profile.modesPlayed[mode] = true;
    saveProfile();
    $('#qModeLabel').textContent = run.modeLabel;
    nav('quiz');
    renderQuestion();
  }

  /* ---------- Викторина ---------- */
  let tickCount = 0;

  function renderQuestion() {
    const q = run.questions[run.index];
    run.locked = false;
    run.timeLeft = run.seconds;
    tickCount = 0;

    $('#qCat').textContent = CATS[q.meme.cat].label;
    $('#qArt').src = artOf(q.meme);
    $('#qArt').alt = `Иллюстрация: ${q.meme.emoji}`;
    $('#clueCard').classList.toggle('is-emoji', run.mode === 'emoji');
    $('#qClue').textContent = run.mode === 'emoji'
      ? 'Никаких описаний. Угадай тренд по картинке из эмодзи — и не облажайся.'
      : q.meme.clue;

    $('#qHint').hidden = true;
    $('#qHint').textContent = '';
    $('#reveal').hidden = true;
    $('#answers').innerHTML = q.options.map((o, i) => `
      <button type="button" class="answer" data-id="${o.id}">
        <span class="answer-key">${LETTERS[i]}</span>
        <span>${esc(o.name)}</span>
      </button>
    `).join('');

    $$('#answers .answer').forEach((btn) => {
      btn.addEventListener('click', () => choose(btn.dataset.id));
    });

    $$('#lifelines button').forEach((btn) => {
      btn.disabled = !run.lives[btn.dataset.life];
    });

    $('#qScore').textContent = run.score;
    updateStreak();
    renderDots();
    updateTimerBar();
    startTimer();

    const upcoming = run.questions[run.index + 1];
    if (upcoming) {
      const pre = new Image();
      pre.src = artOf(upcoming.meme);
    }
  }

  function renderDots() {
    const host = $('#quizDots');
    host.innerHTML = run.questions.map((_, i) => {
      let cls = 'dot';
      const a = run.answers[i];
      if (a) cls += ` is-${a.status}`;
      if (i === run.index && !a) cls += ' is-current';
      return `<i class="${cls}"></i>`;
    }).join('');
  }

  function updateStreak() {
    const mult = run.streak >= 3 ? `x${Math.min(run.streak, 5)} · +${Math.min(run.streak, 5) * 15}` : 'x1';
    $('#qStreak').textContent = `🔥 ${mult}`;
    $('#qStreak').style.opacity = run.streak ? 1 : 0.55;
  }

  function updateTimerBar() {
    const ratio = run.seconds ? clamp(run.timeLeft / run.seconds, 0, 1) : 1;
    const bar = $('#timerBar');
    bar.style.width = `${ratio * 100}%`;
    bar.classList.toggle('is-warn', ratio <= 0.45 && ratio > 0.2);
    bar.classList.toggle('is-danger', ratio <= 0.2);
  }

  function startTimer() {
    stopTimer();
    if (!run.seconds) return;
    const step = 100;
    run.timerId = setInterval(() => {
      run.timeLeft = Math.max(0, run.timeLeft - step / 1000);
      updateTimerBar();
      if (run.timeLeft <= 5.05 && run.timeLeft > 0) {
        tickCount++;
        if (tickCount % 10 === 0 && run.timeLeft <= 5) sfx.tick();
      }
      if (run.timeLeft <= 0) {
        stopTimer();
        choose(null, true);
      }
    }, step);
  }
  function stopTimer() {
    if (run && run.timerId) { clearInterval(run.timerId); run.timerId = null; }
  }

  function choose(id, timeout = false) {
    if (!run || run.locked) return;
    run.locked = true;
    stopTimer();

    const q = run.questions[run.index];
    const isCorrect = id === q.meme.id;
    const ratio = run.seconds ? clamp(run.timeLeft / run.seconds, 0, 1) : 0;
    let gained = 0;
    let status = 'wrong';

    if (isCorrect) {
      status = 'correct';
      gained = Math.round((100 + 45 * ratio + Math.min(run.streak, 5) * 15) * (MODES[run.mode] ? MODES[run.mode].mult : 1));
      run.score += gained;
      run.streak++;
      run.maxStreak = Math.max(run.maxStreak, run.streak);
      profile.totals.correct++;
      const isNew = !profile.unlocked[q.meme.id];
      profile.unlocked[q.meme.id] = true;
      if (isNew) { run.newUnlocks.push(q.meme.id); profile.newIds.push(q.meme.id); }
      sfx.correct();
      haptic(24);
    } else {
      status = timeout ? 'timeout' : 'wrong';
      run.streak = 0;
      sfx.wrong();
      haptic([18, 40, 18]);
    }
    profile.totals.answered++;
    profile.totals.maxStreak = Math.max(profile.totals.maxStreak, run.maxStreak);
    run.answers.push({ id: q.meme.id, status, gained });
    saveProfile();

    // визуал ответов
    $$('#answers .answer').forEach((btn) => {
      btn.disabled = true;
      if (btn.dataset.id === q.meme.id) btn.classList.add('is-correct');
      else if (btn.dataset.id === id) btn.classList.add('is-wrong');
      else btn.classList.add('is-dim');
    });
    $$('#lifelines button').forEach((btn) => { btn.disabled = true; });

    $('#qScore').textContent = run.score;
    updateStreak();
    renderDots();

    const mark = isCorrect ? '✅' : timeout ? '⌛' : '❌';
    $('#revealMark').textContent = mark;
    $('#revealName').textContent = q.meme.name;
    $('#revealYear').textContent = `${q.meme.year} · ${CATS[q.meme.cat].label}${isCorrect ? ` · +${gained}` : ''}`;
    $('#revealTip').textContent = q.meme.tip;
    $('#nextBtn').innerHTML = run.index === run.questions.length - 1 ? 'Результат <span>→</span>' : 'Дальше <span>→</span>';
    $('#reveal').hidden = false;
    if (window.innerWidth < 760) {
      setTimeout(() => $('#reveal').scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'nearest' }), 60);
    }

    if (isCorrect && run.streak >= 3) smallConfetti();
  }

  function nextQuestion() {
    if (!run || !run.locked) return;
    if (run.index >= run.questions.length - 1) { finishRun(); return; }
    run.index++;
    renderQuestion();
    window.scrollTo({ top: 0, behavior: REDUCED ? 'auto' : 'smooth' });
    sfx.click();
  }

  function finishRun() {
    stopTimer();
    const total = run.questions.length;
    const correct = run.answers.filter((a) => a.status === 'correct').length;
    const accuracy = Math.round((correct / total) * 100);
    const perfect = correct === total;
    const usedLives = !run.lives.fifty || !run.lives.hint || !run.lives.skip;

    profile.totals.runs++;
    if (perfect) {
      profile.totals.perfectRuns++;
      if (!usedLives) profile.totals.perfectNoHint++;
    }
    if (run.daily) {
      const prev = profile.bestDaily[todayKey()] || 0;
      if (run.score > prev) profile.bestDaily[todayKey()] = run.score;
      profile.daily = { date: todayKey(), score: Math.max(prev, run.score) };
      profile.totals.dailyDone++;
    } else {
      profile.best[run.mode] = Math.max(profile.best[run.mode] || 0, run.score);
    }
    saveProfile();

    const rank = rankFor(accuracy);
    $('#resultEmoji').textContent = rank.emoji;
    $('#resultScore').textContent = run.score;
    $('#resultRank').textContent = rank.title;
    $('#resultSub').textContent = `${correct} из ${total} верно · ${accuracy}% · лучший стрик ${run.maxStreak}${run.daily ? ' · челлендж дня' : ''}`;
    $('#resultKicker').textContent = run.daily ? 'челлендж дня завершён' : 'раунд завершён';

    $('#shareGrid').innerHTML = run.answers.map((a, i) => {
      const icon = a.status === 'correct' ? '🟩' : a.status === 'skip' ? '🟨' : a.status === 'timeout' ? '⬛' : '🟥';
      return `<span style="animation-delay:${i * 40}ms">${icon}</span>`;
    }).join('');

    const unlockedEl = $('#unlockedList');
    if (run.newUnlocks.length) {
      unlockedEl.innerHTML = run.newUnlocks.map((id) => {
        const m = byId(id);
        return m ? `<span>${m.emoji} ${esc(m.name)}</span>` : '';
      }).join('');
      $('.unlocked-label').textContent = `Новые мемы в коллекции · +${run.newUnlocks.length}`;
    } else {
      unlockedEl.innerHTML = '<span class="old">Новых мемов нет — всё уже в шкафу 👑</span>';
      $('.unlocked-label').textContent = 'Коллекция';
    }

    const missed = run.answers.filter((a) => a.status !== 'correct').map((a) => byId(a.id)).filter(Boolean);
    $('#missedWrap').hidden = missed.length === 0;
    $('#missedList').innerHTML = missed.map((m) =>
      `<div class="missed-item"><b>${m.emoji} ${esc(m.name)} <span style="color:var(--muted);font-weight:400">· ${m.year}</span></b><small>${esc(m.tip)}</small></div>`
    ).join('');

    const lastRun = run;
    nav('result');
    sfx.finish();
    if (accuracy >= 60) confettiBurst(perfect ? 160 : 90);
    window.lastRun = lastRun;
  }

  function rankFor(acc) {
    if (acc === 100) return { title: 'Икона стиля', emoji: '👑' };
    if (acc >= 80) return { title: 'Звезда фэшн-вика', emoji: '🌟' };
    if (acc >= 60) return { title: 'Стилист-стажёр', emoji: '💅' };
    if (acc >= 40) return { title: 'Уверенный скроллер', emoji: '📱' };
    if (acc >= 20) return { title: 'Гость на показе', emoji: '🎟' };
    return { title: 'Ты просто вышел за хлебом', emoji: '🥖' };
  }

  /* ---------- Подсказки ---------- */
  function useLife(kind) {
    if (!run || run.locked || !run.lives[kind]) return;
    const q = run.questions[run.index];
    run.lives[kind] = false;
    sfx.click();
    haptic(12);

    if (kind === 'fifty') {
      const wrong = $$('#answers .answer').filter((b) => b.dataset.id !== q.meme.id);
      shuffle(wrong).slice(0, 2).forEach((b) => { b.classList.add('is-removed'); b.disabled = true; });
    }
    if (kind === 'hint') {
      const first = q.meme.name.trim()[0].toUpperCase();
      $('#qHint').hidden = false;
      $('#qHint').textContent = `💡 Год: ${q.meme.year} · категория: ${CATS[q.meme.cat].label} · первая буква: «${first}»`;
    }
    if (kind === 'skip') {
      run.locked = true;
      stopTimer();
      run.streak = 0;
      run.answers.push({ id: q.meme.id, status: 'skip', gained: 0 });
      $$('#answers .answer').forEach((b) => {
        b.disabled = true;
        if (b.dataset.id === q.meme.id) b.classList.add('is-correct');
        else b.classList.add('is-dim');
      });
      renderDots();
      updateStreak();
      $('#revealMark').textContent = '⏭';
      $('#revealName').textContent = q.meme.name;
      $('#revealYear').textContent = `${q.meme.year} · пропущено`;
      $('#revealTip').textContent = q.meme.tip;
      $('#nextBtn').innerHTML = run.index === run.questions.length - 1 ? 'Результат <span>→</span>' : 'Дальше <span>→</span>';
      $('#reveal').hidden = false;
    }
    $$('#lifelines button').forEach((b) => { b.disabled = !run.lives[b.dataset.life] || run.locked; });
  }

  /* ---------- «Мем или нет» ---------- */
  let truth = null;

  function startTruth() {
    ensureAudio();
    sfx.click();
    const reals = sample(MEMES, 6).map((m) => ({ real: true, item: m }));
    const fakes = sample(FAKES, 6).map((m) => ({ real: false, item: m }));
    truth = {
      cards: shuffle(reals.concat(fakes)),
      index: 0,
      score: 0,
      answers: [],
      missed: [],
      locked: false
    };
    profile.modesPlayed.truth = true;
    saveProfile();
    nav('truth');
    renderTruth();
  }

  function renderTruth() {
    const card = truth.cards[truth.index];
    const item = card.item;
    truth.locked = false;
    $('#truthEmoji').textContent = item.emoji;
    $('#truthName').textContent = item.name;
    $('#truthClue').textContent = item.clue;
    $('#truthReveal').hidden = true;
    $('#truthReal').disabled = false;
    $('#truthFake').disabled = false;
    $('#truthReal').classList.remove('is-correct', 'is-wrong');
    $('#truthFake').classList.remove('is-correct', 'is-wrong');
    $('#truthScore').textContent = truth.score;
    $('#truthDots').innerHTML = truth.cards.map((_, i) => {
      const a = truth.answers[i];
      let cls = 'dot';
      if (a) cls += a.correct ? ' is-correct' : ' is-wrong';
      if (i === truth.index && !a) cls += ' is-current';
      return `<i class="${cls}"></i>`;
    }).join('');
    $('#truthCard').style.animation = 'none';
    void $('#truthCard').offsetWidth;
    $('#truthCard').style.animation = '';
  }

  function answerTruth(saysReal) {
    if (!truth || truth.locked) return;
    truth.locked = true;
    const card = truth.cards[truth.index];
    const correct = saysReal === card.real;
    const gained = correct ? 100 + (card.real ? 0 : 20) : 0;
    if (correct) truth.score += gained;
    truth.answers.push({ correct });
    if (!correct) truth.missed.push(card);
    $('#truthScore').textContent = truth.score;

    $('#truthReal').disabled = true;
    $('#truthFake').disabled = true;
    const chosen = saysReal ? $('#truthReal') : $('#truthFake');
    const other = saysReal ? $('#truthFake') : $('#truthReal');
    chosen.classList.add(correct ? 'is-correct' : 'is-wrong');
    other.classList.add(correct ? 'is-dim' : 'is-correct');

    $('#truthVerdict').textContent = correct
      ? (card.real ? '✅ Верно! Это реальный тренд' : '✅ Верно! Это выдумка')
      : (card.real ? '❌ Мимо: тренд существует' : '❌ Попался: такого тренда нет');
    $('#truthVerdict').className = `truth-verdict ${correct ? 'good' : 'bad'}`;
    $('#truthFact').textContent = card.real
      ? `${card.item.tip} Год: ${card.item.year}.`
      : 'Название и описание придуманы специально для этой игры — в TikTok такого тренда не было.';
    $('#truthNext').innerHTML = truth.index === truth.cards.length - 1 ? 'Результат <span>→</span>' : 'Дальше <span>→</span>';
    $('#truthReveal').hidden = false;
    if (window.innerWidth < 760) {
      setTimeout(() => $('#truthReveal').scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'nearest' }), 60);
    }
    if (correct) { sfx.correct(); haptic(20); } else { sfx.wrong(); haptic([16, 40, 16]); }
    renderTruthDotsOnly();
  }

  function renderTruthDotsOnly() {
    $('#truthDots').innerHTML = truth.cards.map((_, i) => {
      const a = truth.answers[i];
      let cls = 'dot';
      if (a) cls += a.correct ? ' is-correct' : ' is-wrong';
      if (i === truth.index && !a) cls += ' is-current';
      return `<i class="${cls}"></i>`;
    }).join('');
  }

  function truthNext() {
    if (!truth) return;
    if (truth.index >= truth.cards.length - 1) { finishTruth(); return; }
    truth.index++;
    renderTruth();
    sfx.click();
  }

  function finishTruth() {
    const total = truth.cards.length;
    const correct = truth.answers.filter((a) => a.correct).length;
    const acc = Math.round((correct / total) * 100);
    const rank = acc >= 100 ? { title: 'Детектор мемов', emoji: '🕵️' }
      : acc >= 75 ? { title: 'Почти эксперт', emoji: '🔎' }
      : acc >= 50 ? { title: 'Подозрительный тип', emoji: '🤨' }
      : { title: 'Верит всему', emoji: '🙈' };

    profile.totals.truthCorrect += correct;
    profile.totals.truthAnswered += total;
    profile.best.truth = Math.max(profile.best.truth || 0, truth.score);
    saveProfile();

    $('#trEmoji').textContent = rank.emoji;
    $('#trScore').textContent = truth.score;
    $('#trRank').textContent = rank.title;
    $('#trSub').textContent = `${correct} из ${total} верно · ${acc}%`;
    $('#trGrid').innerHTML = truth.answers.map((a, i) =>
      `<span style="animation-delay:${i * 40}ms">${a.correct ? '🟩' : '🟥'}</span>`
    ).join('');
    $('#trMissed').innerHTML = truth.missed.length
      ? truth.missed.map((c) => `<div class="missed-item"><b>${c.item.emoji} ${esc(c.item.name)} <span style="color:var(--muted);font-weight:400">· ${c.real ? 'реальный тренд' : 'выдумка'}</span></b><small>${c.real ? esc(c.item.tip) : 'Такого тренда не существует.'}</small></div>`).join('')
      : '<div class="missed-item"><b>Идеально. Ни одного провала.</b><small>Можешь идти работать в фактчекинг.</small></div>';

    nav('truth-result');
    sfx.finish();
    if (acc >= 60) confettiBurst(100);
  }

  /* ---------- Коллекция ---------- */
  let colFilter = 'all';
  let colQuery = '';

  function renderCollection() {
    const host = $('#collectionGrid');
    $('#colLevel').textContent = level();
    const count = unlockedCount();
    const pct = Math.round((count / TOTAL) * 100);
    $('#colProgressLabel').textContent = `${count} из ${TOTAL}`;
    $('#colProgressPct').textContent = `${pct}%`;
    $('#colProgressBar').style.width = `${pct}%`;

    const filterHost = $('#colFilters');
    const items = [{ id: 'all', short: 'Все', emoji: '🎲' }].concat(
      Object.entries(CATS).map(([id, c]) => ({ id, short: c.short, emoji: c.emoji }))
    );
    filterHost.innerHTML = items.map((c) =>
      `<button type="button" class="filter${colFilter === c.id ? ' is-active' : ''}" data-col-filter="${c.id}">${c.emoji} ${c.short}</button>`
    ).join('');

    const q = colQuery.trim().toLowerCase();
    const list = MEMES.filter((m) => {
      if (colFilter !== 'all' && m.cat !== colFilter) return false;
      if (q && !m.name.toLowerCase().includes(q)) return false;
      return true;
    });

    host.innerHTML = list.map((m) => {
      const open = !!profile.unlocked[m.id];
      const isNew = profile.newIds.includes(m.id);
      return `
        <button type="button" class="col-card${open ? '' : ' locked'}${isNew ? ' new' : ''}" data-meme="${m.id}">
          <span class="col-thumb">
            <img src="${artOf(m)}" alt="" width="800" height="800" loading="lazy" decoding="async">
            ${open ? '' : '<span class="col-lock">🔒</span>'}
          </span>
          <span class="col-name">${open ? esc(m.name) : '???'}</span>
          <span class="col-meta">${open ? m.year : 'не открыт'}</span>
        </button>`;
    }).join('');

    $('#colEmpty').hidden = list.length > 0;
    $$('#collectionGrid .col-card').forEach((card) => {
      card.addEventListener('click', () => {
        const m = byId(card.dataset.meme);
        if (!m) return;
        if (!profile.unlocked[m.id]) { toast('Сначала угадай этот мем в игре 🔒'); sfx.click(); return; }
        openMeme(m);
      });
    });
  }

  function openMeme(m) {
    $('#modalArt').src = artOf(m);
    $('#modalArt').alt = `Иллюстрация: ${m.emoji}`;
    $('#modalEmoji').textContent = m.emoji;
    $('#modalCat').textContent = CATS[m.cat].label;
    $('#modalName').textContent = m.name;
    $('#modalYear').textContent = m.year;
    $('#modalClue').textContent = m.clue;
    $('#modalTip').textContent = '💡 ' + m.tip;
    $('#modal').hidden = false;
    document.body.style.overflow = 'hidden';
    sfx.click();
  }
  function closeModal() {
    $('#modal').hidden = true;
    document.body.style.overflow = '';
  }

  /* ---------- Достижения ---------- */
  const ACHS = [
    { id: 'first', emoji: '🎯', title: 'Первый лук', desc: 'Угадай хотя бы один мем.', check: (p) => p.totals.correct >= 1 },
    { id: 'streak5', emoji: '🔥', title: 'Стрик 5', desc: 'Пять верных ответов подряд.', check: (p) => p.totals.maxStreak >= 5 },
    { id: 'streak10', emoji: '⚡', title: 'Стрик 10', desc: 'Десять верных ответов подряд.', check: (p) => p.totals.maxStreak >= 10 },
    { id: 'perfect', emoji: '💯', title: 'Идеальный раунд', desc: 'Раунд без единой ошибки.', check: (p) => p.totals.perfectRuns >= 1 },
    { id: 'nohint', emoji: '🧠', title: 'Без подсказок', desc: 'Идеальный раунд без 50/50, подсказок и пропусков.', check: (p) => p.totals.perfectNoHint >= 1 },
    { id: 'col50', emoji: '🧺', title: 'Половина шкафа', desc: 'Открой 50 мемов в коллекции.', check: () => unlockedCount() >= 50 },
    { id: 'col100', emoji: '👗', title: 'Гардероб мечты', desc: 'Открой 100 мемов.', check: () => unlockedCount() >= 100 },
    { id: 'col200', emoji: '🏆', title: 'Все 200', desc: 'Собери всю коллекцию. Это уже профессия.', check: () => unlockedCount() >= TOTAL },
    { id: 'detective', emoji: '🕵️', title: 'Детектив', desc: 'Угадай 10 трендов в режиме «Мем или нет».', check: (p) => p.totals.truthCorrect >= 10 },
    { id: 'allmodes', emoji: '🎮', title: 'Все режимы', desc: 'Сыграй во все три режима.', check: (p) => ['classic', 'emoji', 'truth'].every((k) => p.modesPlayed[k]) },
    { id: 'daily', emoji: '📅', title: 'День прожит не зря', desc: 'Пройди челлендж дня.', check: (p) => p.totals.dailyDone >= 1 },
    { id: 'level5', emoji: '🌟', title: 'Уровень 5', desc: 'Прокачайся до пятого уровня.', check: () => level() >= 5 }
  ];

  function renderAchievements() {
    const done = ACHS.filter((a) => a.check(profile));
    $('#achCount').textContent = `${done.length}/${ACHS.length}`;
    $('#achList').innerHTML = ACHS.map((a) => {
      const ok = a.check(profile);
      return `<div class="ach${ok ? ' is-done' : ''}">
        <span class="ach-emoji">${a.emoji}</span>
        <div><b>${a.title}</b><small>${a.desc}</small></div>
      </div>`;
    }).join('');

    const avg = profile.totals.answered ? Math.round((profile.totals.correct / profile.totals.answered) * 100) : 0;
    $('#statsGrid').innerHTML = `
      <div><b>${profile.totals.runs}</b><span>раундов</span></div>
      <div><b>${profile.totals.correct}</b><span>верных</span></div>
      <div><b>${avg}%</b><span>точность</span></div>
      <div><b>${unlockedCount()}</b><span>мемов открыто</span></div>
      <div><b>${profile.totals.maxStreak}</b><span>лучший стрик</span></div>
      <div><b>${bestOverall()}</b><span>лучший счёт</span></div>`;
  }

  /* ---------- Шаринг ---------- */
  function shareResult() {
    if (!window.lastRun) return;
    const r = window.lastRun;
    const total = r.questions.length;
    const correct = r.answers.filter((a) => a.status === 'correct').length;
    const grid = r.answers.map((a) => a.status === 'correct' ? '🟩' : a.status === 'skip' ? '🟨' : a.status === 'timeout' ? '⬛' : '🟥').join('');
    const text = `МЕМ-ГАРДЕРОБ 👗\n${r.modeLabel} · ${correct}/${total}\n${grid}\n${r.score} очков · стрик x${r.maxStreak}\n${location.href}`;
    copyText(text).then((ok) => {
      toast(ok ? 'Результат скопирован — неси в чат 📋' : 'Не удалось скопировать');
    });
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (err) { return false; }
    }
  }

  /* ---------- Тосты ---------- */
  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.add('is-open');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-open'), 2400);
  }

  /* ---------- Конфетти ---------- */
  const canvas = $('#confetti');
  const ctx = canvas.getContext('2d');
  let particles = [];
  let confettiRunning = false;

  function sizeCanvas() {
    canvas.width = window.innerWidth * devicePixelRatio;
    canvas.height = window.innerHeight * devicePixelRatio;
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  }
  sizeCanvas();
  window.addEventListener('resize', sizeCanvas);

  function confettiBurst(n = 90) {
    if (REDUCED) return;
    const colors = ['#ff2e88', '#ffe45e', '#37e6d4', '#c6ff4f', '#8b5cff', '#ffffff'];
    for (let i = 0; i < n; i++) {
      particles.push({
        x: window.innerWidth / 2 + (Math.random() - 0.5) * 220,
        y: window.innerHeight * 0.42,
        vx: (Math.random() - 0.5) * 13,
        vy: -Math.random() * 13 - 4,
        g: 0.32 + Math.random() * 0.18,
        size: 5 + Math.random() * 8,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.35,
        color: colors[(Math.random() * colors.length) | 0],
        life: 1
      });
    }
    if (!confettiRunning) { confettiRunning = true; requestAnimationFrame(drawConfetti); }
  }
  function smallConfetti() {
    if (REDUCED) return;
    const colors = ['#ffe45e', '#37e6d4', '#ff2e88'];
    for (let i = 0; i < 18; i++) {
      particles.push({
        x: $('#revealMark').getBoundingClientRect().left + 20,
        y: $('#revealMark').getBoundingClientRect().top + 20,
        vx: (Math.random() - 0.5) * 8,
        vy: -Math.random() * 7 - 2,
        g: 0.3,
        size: 4 + Math.random() * 5,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.3,
        color: colors[(Math.random() * colors.length) | 0],
        life: 1
      });
    }
    if (!confettiRunning) { confettiRunning = true; requestAnimationFrame(drawConfetti); }
  }
  function drawConfetti() {
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    particles.forEach((p) => {
      p.x += p.vx; p.y += p.vy; p.vy += p.g; p.rot += p.vr; p.life -= 0.0065;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      ctx.restore();
    });
    particles = particles.filter((p) => p.life > 0 && p.y < window.innerHeight + 60);
    if (particles.length) requestAnimationFrame(drawConfetti);
    else { confettiRunning = false; ctx.clearRect(0, 0, window.innerWidth, window.innerHeight); }
  }

  /* ---------- Инициализация ---------- */
  function bindEvents() {
    $$('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => { sfx.click(); nav(btn.dataset.nav); });
    });

    $('#catFilters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-filter]');
      if (!btn) return;
      currentFilter = btn.dataset.filter;
      sfx.click();
      renderFilters();
      if (window.innerWidth <= 680) $('#catFilters').classList.remove('is-open');
    });
    $('#filtersToggle').addEventListener('click', () => {
      $('#catFilters').classList.toggle('is-open');
    });

    $$('.mode-card').forEach((card) => {
      card.addEventListener('click', () => {
        const mode = card.dataset.mode;
        if (mode === 'truth') startTruth();
        else startRun(mode);
      });
    });

    $$('#lifelines button').forEach((btn) => {
      btn.addEventListener('click', () => useLife(btn.dataset.life));
    });
    $('#nextBtn').addEventListener('click', nextQuestion);

    $('#againBtn').addEventListener('click', () => {
      const mode = window.lastRun ? window.lastRun.mode : 'classic';
      startRun(mode);
    });
    $('#shareBtn').addEventListener('click', shareResult);

    $('#truthReal').addEventListener('click', () => answerTruth(true));
    $('#truthFake').addEventListener('click', () => answerTruth(false));
    $('#truthNext').addEventListener('click', truthNext);
    $('#trAgain').addEventListener('click', startTruth);

    $('#colFilters').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-col-filter]');
      if (!btn) return;
      colFilter = btn.dataset.colFilter;
      sfx.click();
      renderCollection();
    });
    $('#colSearch').addEventListener('input', (e) => {
      colQuery = e.target.value;
      renderCollection();
    });

    $('#modal').addEventListener('click', (e) => {
      if (e.target.dataset.close) closeModal();
    });

    $('#soundBtn').addEventListener('click', () => {
      profile.sound = !profile.sound;
      saveProfile();
      $('#soundBtn').textContent = profile.sound ? '🔊' : '🔇';
      if (profile.sound) sfx.correct();
    });

    $('#resetBtn').addEventListener('click', () => {
      if (!confirm('Сбросить весь прогресс, коллекцию и достижения?')) return;
      profile = blankProfile();
      saveProfile();
      renderHome();
      renderAchievements();
      toast('Прогресс сброшен. Начинаем с чистого шкафа 🧺');
    });

    document.addEventListener('keydown', (e) => {
      if (activeScreen === 'quiz') {
        if (e.key === 'Enter' && run && run.locked) { nextQuestion(); return; }
        const n = parseInt(e.key, 10);
        if (n >= 1 && n <= 4 && run && !run.locked) {
          const btn = $$('#answers .answer')[n - 1];
          if (btn && !btn.disabled) btn.click();
        }
      }
      if (activeScreen === 'truth') {
        if (truth && !truth.locked) {
          if (e.key === '1') answerTruth(true);
          if (e.key === '2') answerTruth(false);
        } else if (e.key === 'Enter' && truth && truth.locked) {
          truthNext();
        }
      }
      if (e.key === 'Escape' && !$('#modal').hidden) closeModal();
    });
  }

  function init() {
    screens.home = $('#screen-home');
    screens.quiz = $('#screen-quiz');
    screens.result = $('#screen-result');
    screens.truth = $('#screen-truth');
    screens['truth-result'] = $('#screen-truth-result');
    screens.collection = $('#screen-collection');
    screens.achievements = $('#screen-achievements');

    $('#soundBtn').textContent = profile.sound ? '🔊' : '🔇';

    bindEvents();
    renderHome();

    // сбрасываем сломанный стейт после перезагрузки
    if (activeScreen !== 'home') nav('home');
  }

  document.addEventListener('DOMContentLoaded', init);
})();
