(function() {
  const gridEl = document.getElementById('grid');
  const modalEl = document.getElementById('modal');
  const closeModalBtn = document.getElementById('closeModal');
  const questionTextEl = document.getElementById('questionText');
  const choicesEl = document.getElementById('choices');
  const scoreEl = document.getElementById('score');
  const progressEl = document.getElementById('progress');
  const feedbackEl = document.getElementById('feedback');
  const winSound = document.getElementById('winSound');
  const loseSound = document.getElementById('loseSound');
  const startBtn = document.getElementById('startBtn');
  const muteBtn = document.getElementById('muteBtn');

  let muted = false;
  function setMutedState(on) {
    muted = on;
    if (winSound) winSound.muted = muted;
    if (loseSound) loseSound.muted = muted;
    if (muted && 'speechSynthesis' in window) try { window.speechSynthesis.cancel(); } catch(e) {}
    if (muteBtn) muteBtn.textContent = muted ? '🔇' : '🔊';
  }
  if (muteBtn) muteBtn.addEventListener('click', () => setMutedState(!muted));

  const AR_DIGITS = ['٠','١','٢','٣','٤','٥','٦','٧','٨','٩'];
  function toArabicDigits(n) {
    return String(n).split('').map(ch => {
      if (ch === '-') return '−';
      if (ch === '.') return '٫';
      const code = ch.charCodeAt(0) - 48;
      return (code >= 0 && code <= 9) ? AR_DIGITS[code] : ch;
    }).join('');
  }

  function makePRNG(seed) { let s = seed >>> 0; return function() { s = (1664525 * s + 1013904223) >>> 0; return s / 4294967296; }; }

  function buildGrid() {
    for (let i = 1; i <= 40; i++) {
      const btn = document.createElement('button');
      btn.className = 'student-card';
      btn.dataset.studentId = String(i);
      const completed = localStorage.getItem('studentDone_' + i) === '1';
      btn.innerHTML = `<span class="number">${toArabicDigits(i)}</span>` + `<span class="status-icon">${completed ? '✅' : '\uD83D\uDD12'}</span>`;
      if (completed) btn.classList.add('completed');
      btn.addEventListener('click', () => startTestForStudent(i));
      gridEl.appendChild(btn);
    }
  }

  function generateQuestionsFor(studentId) {
    const prng = makePRNG( (studentId * 997) ^ 0x9e3779b9 );
    const questions = []; const used = new Set();
    while (questions.length < 5) {
      const a = 2 + Math.floor(prng() * 8);
      const b = 1 + Math.floor(prng() * 10);
      const key = a + 'x' + b; if (used.has(key)) continue; used.add(key);
      questions.push({ a, b, correct: a * b });
    }
    return questions;
  }

  function makeChoices(correct, a, b, prng) {
    const options = new Set([correct]);
    const candidates = [correct + a, correct - a, correct + b, correct - b, a * (b + 1), a * (b - 1), (a + b), a * (b + (Math.random() < 0.5 ? 2 : -2))];
    let idx = 0; while (options.size < 4 && idx < candidates.length) { const val = candidates[idx++]; if (val > 0) options.add(val); }
    while (options.size < 4) { const delta = 1 + Math.floor(prng() * 5); const sign = prng() < 0.5 ? -1 : 1; const val = correct + sign * delta; if (val > 0) options.add(val); }
    const arr = Array.from(options); for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(prng() * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
    return arr;
  }

  // --- TTS: لهجة سعودية خفيفة عند الخطأ ---
  function speakArabic(text) {
    if (!('speechSynthesis' in window) || muted) return;
    try { window.speechSynthesis.cancel(); } catch(e) {}

    const pickVoice = () => {
      const voices = window.speechSynthesis.getVoices() || [];
      let v = voices.find(v => /ar-SA/i.test(v.lang) && /Naayf|Majed|Maged|Tarik/i.test(v.name));
      if (!v) v = voices.find(v => /ar-SA/i.test(v.lang));
      if (!v) v = voices.find(v => /ar/i.test(v.lang));
      return v || voices[0] || null;
    };

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ar-SA';
    utter.rate = 0.95;
    utter.pitch = 0.9;
    utter.volume = 1.0;
    const voice = pickVoice(); if (voice) utter.voice = voice;

    const startSpeak = () => window.speechSynthesis.speak(utter);
    if ((window.speechSynthesis.getVoices() || []).length === 0) {
      window.speechSynthesis.onvoiceschanged = startSpeak;
    } else {
      startSpeak();
    }
  }

  let state = null;

  function startTestForStudent(studentId) {
    const prng = makePRNG( (studentId * 1315423911) ^ 0x85ebca6b );
    state = { studentId, prng, questions: generateQuestionsFor(studentId), index: 0, score: 0 };
    scoreEl.textContent = `الدرجة: ${toArabicDigits(state.score)}/٥`;
    progressEl.textContent = `السؤال ${toArabicDigits(1)} من ${toArabicDigits(5)}`;
    feedbackEl.textContent = '';
    modalEl.classList.remove('hidden');
    modalEl.setAttribute('aria-hidden', 'false');
    renderCurrentQuestion();
  }

  function renderCurrentQuestion() {
    const q = state.questions[state.index];
    questionTextEl.textContent = `${toArabicDigits(q.a)} × ${toArabicDigits(q.b)}`;
    choicesEl.innerHTML = '';
    const choices = makeChoices(q.correct, q.a, q.b, state.prng);
    choices.forEach(val => {
      const btn = document.createElement('button');
      btn.className = 'choice-btn';
      btn.textContent = toArabicDigits(val);
      btn.addEventListener('click', () => onChoose(val === q.correct, btn));
      choicesEl.appendChild(btn);
    });
  }

  function onChoose(isCorrect, btn) {
    Array.from(choicesEl.children).forEach(ch => ch.disabled = true);
    if (isCorrect) {
      btn.classList.add('correct');
      feedbackEl.textContent = 'أحسنت! إجابة صحيحة.';
      try { if (!muted) { winSound.currentTime = 0; winSound.play(); } } catch(e) {}
      state.score++;
    } else {
      btn.classList.add('wrong');
      feedbackEl.textContent = 'للأسف، إجابة غير صحيحة.';
      try { if (!muted) { loseSound.currentTime = 0; loseSound.play(); } } catch(e) {}
      // نطق بلهجة سعودية خفيفة
      speakArabic('الإجابة خاطئة');
    }
    scoreEl.textContent = `الدرجة: ${toArabicDigits(state.score)}/٥`;
    setTimeout(() => { state.index++; if (state.index < state.questions.length) { progressEl.textContent = `السؤال ${toArabicDigits(state.index + 1)} من ${toArabicDigits(5)}`; feedbackEl.textContent = ''; renderCurrentQuestion(); } else { showFinalResult(); } }, 850);
  }

  function showFinalResult() {
    const total = state.questions.length; const score = state.score;
    let msg = ''; if (score === 5) msg = 'ممتاز! نتيجتك هي '; else if (score >= 4) msg = 'رائع! نتيجتك هي '; else if (score >= 3) msg = 'جيد! نتيجتك هي '; else msg = 'حاول مجددًا! نتيجتك هي ';
    questionTextEl.textContent = `${msg}${toArabicDigits(score)}/${toArabicDigits(total)}`;
    choicesEl.innerHTML = ''; feedbackEl.textContent = '';
    localStorage.setItem('studentDone_' + state.studentId, '1');
    const card = document.querySelector(`.student-card[data-student-id="${state.studentId}"]`);
    if (card) { card.classList.add('completed'); const icon = card.querySelector('.status-icon'); if (icon) icon.textContent = '✅'; }
    setTimeout(closeModal, 2000);
  }

  function closeModal() { modalEl.classList.add('hidden'); modalEl.setAttribute('aria-hidden', 'true'); state = null; }
  closeModalBtn.addEventListener('click', closeModal);

  buildGrid();

  if (startBtn) startBtn.addEventListener('click', () => gridEl.scrollIntoView({ behavior: 'smooth', block: 'start' }));
})();
