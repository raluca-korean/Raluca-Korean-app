const pageTitleEl = document.getElementById("pageTitle");
const pageSubtitleEl = document.getElementById("pageSubtitle");
const langBtn = document.getElementById("langBtn");

const typeSelect = document.getElementById("type");
const levelBtnsEl = document.getElementById("levelBtns");
const questionEl = document.getElementById("question");
const helperEl = document.getElementById("helper");
const badgeEl = document.getElementById("badge");
const answersEl = document.getElementById("answers");
const feedbackEl = document.getElementById("feedback");
const numHintEl = document.getElementById("numHint");
function clearNumHint(){
  if(!numHintEl) return;
  numHintEl.style.display = "none";
  numHintEl.textContent = "";
}
function showNumHint(item){
  if(!numHintEl || !item || !item.numHint) { clearNumHint(); return; }
  numHintEl.textContent = "💡 " + (item.numHint[currentLang] || item.numHint.ro || item.numHint.en);
  numHintEl.style.display = "";
}
const checkBtn = document.getElementById("check");
const nextBtn = document.getElementById("next");

const bCorrect = document.getElementById("bCorrect");
const bTotal = document.getElementById("bTotal");
const bStreak = document.getElementById("bStreak");
const meterFill = document.getElementById("meterFill");
const wrongBtn = document.getElementById("wrongBtn");

const lessonParam = new URLSearchParams(window.location.search).get("lesson");

let currentLang = RKLang.get();
const _urlLevel = new URLSearchParams(location.search).get("level");
if(_urlLevel) localStorage.setItem("RK_LEVEL", _urlLevel);
const _urlType = new URLSearchParams(location.search).get("type");
if(_urlType && typeSelect.querySelector('option[value="' + _urlType + '"]')) typeSelect.value = _urlType;
let currentLevel = localStorage.getItem("RK_LEVEL") || "1";
if(currentLevel === "0") currentLevel = "test";
let allExercises = { "ko-ro": [], "ro-ko": [], "particle": [], "particlePlus": [], "conjug": [], "puzzle": [], "chain": [] };
let currentList = [];
let currentIndex = 0;
let selectedAnswer = null;
let answered = false;

let puzzleLine = [];
let puzzleBank = [];
let hintCount = 0;
let hintUsed  = false;

let total = 0;
let correct = 0;
let streak = 0;

let wrongsByType = {};
let wrongModeItems = [];
let isWrongMode = false;

let levelStreak = 0;
let levelSuggestDismissed = false;
const LEVEL_SUGGEST_THRESHOLD = 3;

// ── TIMER + SPEED RECORD ────────────────────────────────────────────────────
const SPEED_KEY = 'RK_SPEED';
let exStartTime = 0;
let timerInterval = null;

function speedLoad(){ return RKStorage.get(SPEED_KEY, {}); }
function speedSave(d){ RKStorage.set(SPEED_KEY, d); }

function timerStart(){
  clearInterval(timerInterval);
  exStartTime = Date.now();
  const b = document.getElementById('bTimer');
  if(b){ b.querySelector('span:last-child').textContent='⏱ 0.0s'; b.classList.remove('record'); }
  timerInterval = setInterval(()=>{
    const b = document.getElementById('bTimer');
    if(b) b.querySelector('span:last-child').textContent='⏱ '+((Date.now()-exStartTime)/1000).toFixed(1)+'s';
  },100);
}

function timerStop(){
  clearInterval(timerInterval); timerInterval=null;
  return parseFloat(((Date.now()-exStartTime)/1000).toFixed(1));
}

function recordCheck(elapsed, type, isCorrect){
  const b = document.getElementById('bTimer');
  if(!b) return;
  if(!isCorrect){ b.querySelector('span:last-child').textContent='⏱ '+elapsed+'s'; return; }
  const d = speedLoad();
  const prevBest = d.best || Infinity;
  const prevType = (d.byType||{})[type] || Infinity;
  const isRecord = elapsed < prevBest || elapsed < prevType;
  if(elapsed < prevBest) d.best = elapsed;
  if(elapsed < prevType){ d.byType = d.byType||{}; d.byType[type]=elapsed; }
  speedSave(d);
  b.querySelector('span:last-child').textContent = isRecord ? '🏆 '+elapsed+'s!' : '⏱ '+elapsed+'s';
  b.classList.toggle('record', isRecord);
  if(isRecord) setTimeout(()=>{ const fb=document.getElementById('feedback'); if(fb) fb.textContent+=' · 🏆 Record: '+elapsed+'s!'; },80);
}

// ── EXERCISE SRS (SM-2) ─────────────────────────────────────────────────
const EX_SRS_KEY = 'RK_EX_SRS';
const EX_SRS_NEW_CAP = 10;

// Algorithm lives in js/core/srs.js (shared with flashcards.js) — this file
// just points it at the exercises-specific storage key.
function exSrsLoad() {
  return RKSrs.load(EX_SRS_KEY);
}
function exSrsSave(s) {
  RKSrs.save(EX_SRS_KEY, s);
}

function exSrsUpdate(exerciseKey, quality) {
  // quality: 1=wrong, 2=hint-assisted, 4=correct (SM-2 adapted)
  return RKSrs.updateClassic(EX_SRS_KEY, exerciseKey, quality);
}

function exSrsStatus(exerciseKey) {
  return RKSrs.statusClassic(EX_SRS_KEY, exerciseKey);
}

// Called after each answer — skips drills and wrongMode
function updateExSrs(type, item, isRight, wasHintUsed) {
  if (isWrongMode || type.startsWith('drill-')) return;
  const quality = !isRight ? 1 : wasHintUsed ? 2 : 4;
  return exSrsUpdate(getExerciseKey(type, item), quality);
}

// Appends "· în N zile" to feedback after a correct answer
function appendSrsInfo(type, item, isRight) {
  if (isWrongMode || type.startsWith('drill-') || !isRight) return;
  const card = exSrsLoad()[getExerciseKey(type, item)];
  if (!card) return;
  const days = Math.round((card.due - Date.now()) / 86400000);
  const label = days <= 1
    ? (currentLang === 'ro' ? 'mâine' : 'tomorrow')
    : (currentLang === 'ro' ? `în ${days} zile` : `in ${days} days`);
  feedbackEl.textContent += '  ·  📅 ' + label;
}

// ── DRILL DATA ──────────────────────────────────────────────────────────
const DRILL_VERBS = [
  {ko:'가다',     ro:'a merge',       en:'to go'},
  {ko:'오다',     ro:'a veni',        en:'to come'},
  {ko:'먹다',     ro:'a mânca',       en:'to eat'},
  {ko:'마시다',   ro:'a bea',         en:'to drink'},
  {ko:'공부하다', ro:'a studia',      en:'to study'},
  {ko:'자다',     ro:'a dormi',       en:'to sleep'},
  {ko:'읽다',     ro:'a citi',        en:'to read'},
  {ko:'쓰다',     ro:'a scrie',       en:'to write'},
  {ko:'보다',     ro:'a vedea',       en:'to see'},
  {ko:'듣다',     ro:'a asculta',     en:'to listen'},
  {ko:'말하다',   ro:'a vorbi',       en:'to speak'},
  {ko:'만나다',   ro:'a întâlni',     en:'to meet'},
  {ko:'쉬다',     ro:'a se odihni',   en:'to rest'},
  {ko:'운동하다', ro:'a face sport',  en:'to exercise'},
  {ko:'사다',     ro:'a cumpăra',     en:'to buy'},
  {ko:'주다',     ro:'a da',          en:'to give'},
];

const DRILL_EXT = [
  {s1_ko:'밥을 먹어요', s1_ro:'Mănânc.',       s1_en:'I eat.',
   s2_ko:'물을 마셔요', s2_ro:'Beau apă.',      s2_en:'I drink water.',
   conn:'-고', conn_ro:'și (secvențial)', conn_en:'and (then)',
   correct:'밥을 먹고 물을 마셔요',
   wrongs:['밥을 먹어서 물을 마셔요','물을 마시고 밥을 먹어요','밥을 먹지만 물을 마셔요']},
  {s1_ko:'공부해요',    s1_ro:'Studiez.',        s1_en:'I study.',
   s2_ko:'쉬어요',      s2_ro:'Mă odihnesc.',   s2_en:'I rest.',
   conn:'-고', conn_ro:'și (secvențial)', conn_en:'and (then)',
   correct:'공부하고 쉬어요',
   wrongs:['공부해서 쉬어요','쉬고 공부해요','공부하지만 쉬어요']},
  {s1_ko:'책을 읽어요', s1_ro:'Citesc o carte.', s1_en:'I read a book.',
   s2_ko:'자요',        s2_ro:'Dorm.',           s2_en:'I sleep.',
   conn:'-고', conn_ro:'și (secvențial)', conn_en:'and (then)',
   correct:'책을 읽고 자요',
   wrongs:['책을 읽어서 자요','자고 책을 읽어요','책을 읽지만 자요']},
  {s1_ko:'운동해요',    s1_ro:'Fac sport.',      s1_en:'I exercise.',
   s2_ko:'물을 마셔요', s2_ro:'Beau apă.',      s2_en:'I drink water.',
   conn:'-고', conn_ro:'și (secvențial)', conn_en:'and (then)',
   correct:'운동하고 물을 마셔요',
   wrongs:['운동해서 물을 마셔요','물을 마시고 운동해요','운동하지만 물을 마셔요']},
  {s1_ko:'음악을 들어요', s1_ro:'Ascult muzică.',  s1_en:'I listen to music.',
   s2_ko:'공부해요',      s2_ro:'Studiez.',        s2_en:'I study.',
   conn:'-고', conn_ro:'și (secvențial)', conn_en:'and (then)',
   correct:'음악을 듣고 공부해요',
   wrongs:['음악을 들어서 공부해요','공부하고 음악을 들어요','음악을 듣지만 공부해요']},
  {s1_ko:'학교에 가요', s1_ro:'Merg la școală.',  s1_en:'I go to school.',
   s2_ko:'공부해요',    s2_ro:'Studiez.',          s2_en:'I study.',
   conn:'-아/어서', conn_ro:'deci (cauzal)', conn_en:'so (causal)',
   correct:'학교에 가서 공부해요',
   wrongs:['학교에 가고 공부해요','공부해서 학교에 가요','학교에 가지만 공부해요']},
  {s1_ko:'카페에 가요',   s1_ro:'Merg la cafenea.', s1_en:'I go to the café.',
   s2_ko:'커피를 마셔요', s2_ro:'Beau cafea.',       s2_en:'I drink coffee.',
   conn:'-아/어서', conn_ro:'deci (cauzal)', conn_en:'so (causal)',
   correct:'카페에 가서 커피를 마셔요',
   wrongs:['카페에 가고 커피를 마셔요','커피를 마셔서 카페에 가요','카페에 가지만 커피를 마셔요']},
  {s1_ko:'책을 사요',  s1_ro:'Cumpăr cartea.',   s1_en:'I buy the book.',
   s2_ko:'읽어요',     s2_ro:'Citesc.',           s2_en:'I read it.',
   conn:'-아/어서', conn_ro:'deci (cauzal)', conn_en:'so (causal)',
   correct:'책을 사서 읽어요',
   wrongs:['책을 사고 읽어요','읽어서 책을 사요','책을 사지만 읽어요']},
  {s1_ko:'음악을 들어요', s1_ro:'Ascult muzică.',  s1_en:'I listen to music.',
   s2_ko:'공부해요',      s2_ro:'Studiez.',        s2_en:'I study.',
   conn:'-지만', conn_ro:'dar (contrast)', conn_en:'but (contrast)',
   correct:'음악을 듣지만 공부해요',
   wrongs:['음악을 들어서 공부해요','음악을 듣고 공부해요','공부하지만 음악을 들어요']},
  {s1_ko:'말해요',     s1_ro:'Vorbesc.',           s1_en:'I speak.',
   s2_ko:'잘 들어요', s2_ro:'Ascult atent.',       s2_en:'I listen carefully.',
   conn:'-지만', conn_ro:'dar (contrast)', conn_en:'but (contrast)',
   correct:'말하지만 잘 들어요',
   wrongs:['말해서 잘 들어요','말하고 잘 들어요','잘 들어서 말해요']},
];

let drillConjQueue = [];
let drillExtQueue  = [];
let drillHonorQueue = [];
let DRILL_HONOR = []; // fetched from data/honorifics.json in loadExercises()
let drillNumbersQueue = [];
let DRILL_NUMBERS = []; // fetched from data/numbers.json in loadExercises()

const DRILL_TENSE_LABELS = {
  pres: {ro:'PREZENT', en:'PRESENT'},
  past: {ro:'TRECUT',  en:'PAST'},
  fut:  {ro:'VIITOR',  en:'FUTURE'},
};

function buildDrillConjQueue(){
  const q = [];
  DRILL_VERBS.forEach(v => ['pres','past','fut'].forEach(t => q.push({verb:v, tense:t})));
  return shuffle(q);
}

function drillGetForm(verbKo, tense){
  const c = window.Conjugation;
  if(!c) return verbKo;
  if(tense === 'pres') return c.present(verbKo);
  if(tense === 'past') return c.past(verbKo);
  return c.future(verbKo);
}

function buildDrillConjOptions(verbKo, tense){
  const correct = drillGetForm(verbKo, tense);
  const other1  = drillGetForm(verbKo, tense==='pres'?'past':tense==='past'?'fut':'pres');
  const other2  = drillGetForm(verbKo, tense==='pres'?'fut':tense==='past'?'pres':'past');
  const pool = [correct, other1, other2];
  const others = shuffle(DRILL_VERBS.filter(v => v.ko !== verbKo));
  for(let i = 0; i < others.length && pool.length < 4; i++){
    const f = drillGetForm(others[i].ko, tense);
    if(!pool.includes(f)) pool.push(f);
  }
  return {correct, options: shuffle(pool.slice(0, 4))};
}

const UI_TEXT = {
  ro: {
    title: "Exerciții TOPIK",
    subtitle: "Quiz bilingv • Lecții TOPIK • Română / English",
    correct: "Corecte",
    total: "Total",
    streak: "Streak",
    chooseAnswer: "Alege un răspuns.",
    chooseCorrectTranslation: "Alege traducerea corectă.",
    chooseCorrectKorean: "Alege propoziția coreeană corectă.",
    chooseParticle: "Alege particula corectă.",
    chooseParticlePlus: "Alege perechea corectă de particule.",
    chooseConjug: "Alege forma corectă de conjugare.",
    arrangeTiles: "Aranjează cuvintele în ordinea corectă.",
    placeTiles: "Plasează cel puțin un cuvânt în linie.",
    hint: "Indiciu",
    hintAssisted: "💡 Asistat — răspuns corect, dar nu contează la streak",
    modeParticle: "Particulă (1)",
    modeParticlePlus: "Particule multiple",
    modeConjug: "Conjugare",
    modePuzzle: "Puzzle",
    modeChain: "Chain",
    arrangeChain: "Aranjează replicile în ordinea corectă.",
    placeChain: "Plasează cel puțin o replică în linie.",
    correctAnswer: "✅ Corect",
    wrongAnswer: "❌ Greșit",
    answerFirst: "Alege mai întâi un răspuns.",
    noExercises: "Nu există exerciții pentru acest mod.",
    noLessonExercises: "Nu există exerciții pentru această lecție.",
    lessonMastered: "🎉 Ai stăpânit toate exercițiile acestei lecții — răspuns corect de 3 ori la rând, la fiecare!",
    lessonMasteredReset: "🔄 Exersează din nou",
    noVocabType: "Modul VOCAB e disponibil doar pentru KO→RO și RO→KO.",
    next: "Următorul",
    check: "Verifică",
    wrongModeBtn: "Greșeli",
    wrongModeLabel: "Mod Greșeli",
    topik: "TOPIK",
    lesson: "Lecția",
    modeKoRo: "KO → RO / EN",
    modeRoKo: "RO / EN → KO",
    loadError: "Nu am putut încărca exercises.json",
    retry: "Încearcă din nou",
    labelType: "Tip exercițiu",
    labelLevel: "Nivel TOPIK",
    allLevels: "Toate nivelele",
    modeDrillConjug: "🔤 Drill Conjugare",
    modeDrillExt: "🔗 Drill Extindere",
    modeDrillHonor: "🙏 Drill Onorifice",
    modeDrillNumbers: "🔢 Drill Numere",
    chooseDrillConjug: "Alege forma conjugată:",
    chooseDrillExt: "Combină propozițiile cu conectorul:",
    chooseDrillHonor: "Alege forma politicoasă corectă:",
    chooseDrillNumbers: "Completează spațiul liber:",
  },
  en: {
    title: "TOPIK Exercises",
    subtitle: "Bilingual quiz • TOPIK lessons • Romanian / English",
    correct: "Correct",
    total: "Total",
    streak: "Streak",
    chooseAnswer: "Choose an answer.",
    chooseCorrectTranslation: "Choose the correct translation.",
    chooseCorrectKorean: "Choose the correct Korean sentence.",
    chooseParticle: "Choose the correct particle.",
    chooseParticlePlus: "Choose the correct pair of particles.",
    chooseConjug: "Choose the correct conjugated form.",
    arrangeTiles: "Arrange the words in the correct order.",
    placeTiles: "Place at least one word in the line.",
    hint: "Hint",
    hintAssisted: "💡 Assisted — correct, but streak not counted",
    modeParticle: "Particle (1)",
    modeParticlePlus: "Multiple particles",
    modeConjug: "Conjugation",
    modePuzzle: "Puzzle",
    modeChain: "Chain",
    arrangeChain: "Arrange the lines in the correct order.",
    placeChain: "Place at least one line in the dialogue.",
    correctAnswer: "✅ Correct",
    wrongAnswer: "❌ Wrong",
    answerFirst: "Choose an answer first.",
    noExercises: "No exercises available for this mode.",
    noLessonExercises: "No exercises available for this lesson.",
    lessonMastered: "🎉 You've mastered every exercise in this lesson — 3 correct answers in a row, each!",
    lessonMasteredReset: "🔄 Practice again",
    noVocabType: "VOCAB mode is only available for KO→RO and RO→KO.",
    next: "Next",
    check: "Check",
    topik: "TOPIK",
    lesson: "Lesson",
    modeKoRo: "KO → RO / EN",
    modeRoKo: "RO / EN → KO",
    loadError: "Could not load exercises.json",
    retry: "Try again",
    labelType: "Exercise type",
    labelLevel: "TOPIK Level",
    allLevels: "All levels",
    wrongModeBtn: "Mistakes",
    wrongModeLabel: "Mistakes Mode",
    modeDrillConjug: "🔤 Drill Conjugation",
    modeDrillExt: "🔗 Drill Extension",
    modeDrillHonor: "🙏 Honorifics Drill",
    modeDrillNumbers: "🔢 Numbers Drill",
    chooseDrillConjug: "Choose the conjugated form:",
    chooseDrillExt: "Combine the sentences using the connector:",
    chooseDrillHonor: "Choose the correct polite form:",
    chooseDrillNumbers: "Fill in the blank:",
  }
};

function t(key){
  return UI_TEXT[currentLang][key];
}

function updateLevelButtons(){
  const activeStyle = "linear-gradient(135deg,#E96A9A,#D9548A)";
  const inactiveStyle = "linear-gradient(160deg,#fff,#faf3e3)";
  const activeShadow = "0 8px 20px rgba(233,106,154,.28)";
  const inactiveShadow = "0 4px 12px rgba(233,106,154,.10)";

  levelBtnsEl.querySelectorAll("button[data-level]").forEach(btn => {
    const isActive = btn.dataset.level === currentLevel;
    btn.style.background = isActive ? activeStyle : inactiveStyle;
    btn.style.color = isActive ? "#fff" : "var(--text)";
    btn.style.boxShadow = isActive ? activeShadow : inactiveShadow;
  });
}


function updateStaticTexts(){
  pageTitleEl.textContent = t("title");
  pageSubtitleEl.textContent = lessonParam
    ? (currentLang === "ro" ? "Lecția " : "Lesson ") + lessonParam + (currentLang === "ro" ? " · toate tipurile de exerciții" : " · every exercise type")
    : t("subtitle");
  checkBtn.textContent = t("check");
  nextBtn.textContent = t("next");

  const labelType = document.getElementById("labelType");
  if(labelType) labelType.textContent = t("labelType");

  const labelLevel = document.getElementById("labelLevel");
  if(labelLevel) labelLevel.textContent = t("labelLevel");

  const optionKoRo       = typeSelect.querySelector('option[value="ko-ro"]');
  const optionRoKo       = typeSelect.querySelector('option[value="ro-ko"]');
  const optionParticle   = typeSelect.querySelector('option[value="particle"]');
  const optionParticlePl = typeSelect.querySelector('option[value="particlePlus"]');
  const optionConjug     = typeSelect.querySelector('option[value="conjug"]');
  const optionPuzzle     = typeSelect.querySelector('option[value="puzzle"]');
  const optionChain      = typeSelect.querySelector('option[value="chain"]');

  if(optionKoRo)       optionKoRo.textContent       = t("modeKoRo");
  if(optionRoKo)       optionRoKo.textContent       = t("modeRoKo");
  if(optionParticle)   optionParticle.textContent   = t("modeParticle");
  if(optionParticlePl) optionParticlePl.textContent = t("modeParticlePlus");
  if(optionConjug)     optionConjug.textContent     = t("modeConjug");
  if(optionPuzzle)     optionPuzzle.textContent     = t("modePuzzle");
  if(optionChain)      optionChain.textContent      = t("modeChain");
  const optDrillConjug = typeSelect.querySelector('option[value="drill-conjug"]');
  const optDrillExt    = typeSelect.querySelector('option[value="drill-ext"]');
  const optDrillHonor  = typeSelect.querySelector('option[value="drill-honor"]');
  const optDrillNumbers = typeSelect.querySelector('option[value="drill-numbers"]');
  if(optDrillConjug) optDrillConjug.textContent = t("modeDrillConjug");
  if(optDrillExt)    optDrillExt.textContent    = t("modeDrillExt");
  if(optDrillHonor)  optDrillHonor.textContent  = t("modeDrillHonor");
  if(optDrillNumbers) optDrillNumbers.textContent = t("modeDrillNumbers");

  const cfgTrigger = document.getElementById("lmn-config-trigger");
  if(cfgTrigger) cfgTrigger.setAttribute("aria-label", currentLang==="ro" ? "Configurare exerciții" : "Exercise settings");
  const cfgLabel = document.getElementById("lmn-config-label");
  if(cfgLabel) cfgLabel.textContent = currentLang==="ro" ? "Exerciții" : "Exercises";
  const cfgBody = document.querySelector(".lmn-config-body");
  if(cfgBody) cfgBody.setAttribute("aria-label", currentLang==="ro" ? "Setări exerciții" : "Exercise settings");

  // Lesson practice always mixes every exercise type tied to that lesson —
  // the type/level picker has nothing to filter, so hide it to avoid a
  // dead control.
  const cfgPanel = document.getElementById("lmn-config");
  if(cfgPanel) cfgPanel.style.display = lessonParam ? "none" : "";
}

function updateBadges(){
  if(bCorrect) bCorrect.querySelector("span:last-child").textContent = `${t("correct")}: ${correct}`;
  if(bTotal) bTotal.querySelector("span:last-child").textContent = `${t("total")}: ${total}`;
  if(bStreak) bStreak.querySelector("span:last-child").textContent = `${t("streak")}: ${streak}`;

  const bXP = document.getElementById('bXP');
  if(bXP && window.RKGamification){
    const xpData = RKGamification.getXPData();
    const lvl = RKGamification.getLevelInfo(xpData.total);
    bXP.querySelector('span:last-child').textContent = '⭐ ' + xpData.total + ' XP · Lv.' + lvl.current.level;
  }

  const percent = total === 0 ? 0 : Math.round((correct / total) * 100);
  if(meterFill) meterFill.style.width = percent + "%";
}

// Restarts a toast's CSS "show" animation even if it's still mid-animation
// from a previous trigger (the offsetWidth read forces a reflow between the
// remove and re-add so the browser doesn't coalesce them into a no-op).
function retriggerShow(el, autoHideMs){
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  if(autoHideMs){
    clearTimeout(el._hideTimer);
    el._hideTimer = setTimeout(() => el.classList.remove('show'), autoHideMs);
  }
}

function showXPToast(amount, coins, boosted){
  const el = document.getElementById('xpToast');
  if(!el) return;
  el.textContent = '+' + amount + ' XP' + (boosted ? ' ⚡2x' : '') + (coins ? ' · 🪙+' + coins : '');
  retriggerShow(el);
}

function showBadgeNotif(badge){
  const el = document.getElementById('badgeNotif');
  if(!el) return;
  const iconEl = document.getElementById('badgeNotifIcon');
  iconEl.textContent = badge.icon;
  iconEl.classList.remove('rk-pop-in');
  void iconEl.offsetWidth;
  iconEl.classList.add('rk-pop-in');
  document.getElementById('badgeNotifLabel').textContent = currentLang === 'ro' ? '🏅 Badge obținut!' : '🏅 Badge unlocked!';
  document.getElementById('badgeNotifTitle').textContent = badge['title_' + currentLang] || badge.title_ro;
  retriggerShow(el, 3400);
}

function showLevelUp(newLevel, levelInfo){
  const el = document.getElementById('levelupOverlay');
  if(!el) return;
  document.getElementById('levelupNum').textContent = newLevel;
  document.getElementById('levelupTitle').textContent = levelInfo ? (levelInfo['title_' + currentLang] || levelInfo.title_ro) : '';
  document.getElementById('levelupLabel').textContent = currentLang === 'ro' ? 'NIVEL NOU!' : 'LEVEL UP!';
  el.classList.add('show');
  launchFireworks();
}

function showQuestComplete(){
  const el = document.getElementById('questCompleteToast');
  if(!el) return;
  el.textContent = currentLang === 'ro' ? '🎯 Misiunea zilei completată! +50 XP bonus' : '🎯 Daily quest done! +50 XP bonus';
  retriggerShow(el, 4500);
  if(window.RKGamification){
    RKGamification.addXPBonus(50);
    updateBadges();
  }
  launchFireworks();
}

const DAILY_TASK_TYPE_MAP = {
  'ko-ro':'vocab', 'ro-ko':'vocab', 'puzzle':'sentences', 'chain':'sentences',
  'particle':'grammar', 'particlePlus':'grammar', 'conjug':'grammar'
};

function processGamification(wasCorrect, exType){
  if(!wasCorrect || isWrongMode || !window.RKGamification) return;
  const G = RKGamification;

  const xpResult = G.addXP(streak, function(newLevel, levelInfo){
    showLevelUp(newLevel, levelInfo);
  });

  const taskCategory = DAILY_TASK_TYPE_MAP[exType];
  if(taskCategory) G.incrementDailyTask(taskCategory);

  const bXP = document.getElementById('bXP');
  if(bXP){
    const lvl = G.getLevelInfo(xpResult.total);
    bXP.querySelector('span:last-child').textContent = '⭐ ' + xpResult.total + ' XP · Lv.' + lvl.current.level;
  }

  showXPToast(xpResult.xpGained, xpResult.coinsGained, xpResult.boosted);

  const quest = G.incrementQuest();
  if(quest.completed) setTimeout(showQuestComplete, 500);

  const stats = RKStorage.get('RK_STATS', {});
  const newBadges = G.checkBadges(stats, xpResult.total, quest.total);
  const badgeDelay = quest.completed ? 2000 : (xpResult.levelUp ? 3200 : 800);
  newBadges.forEach((badge, i) => {
    setTimeout(() => showBadgeNotif(badge), badgeDelay + i * 2800);
  });
}

function markLessonDone(lessonId){
  if(!lessonId) return;
  const done = RKStorage.get("RK_LESSON_DONE", []);
  if(!done.includes(lessonId)){
    done.push(lessonId);
    RKStorage.set("RK_LESSON_DONE", done);
    localStorage.setItem("RK_LESSON_TODAY", new Date().toISOString().slice(0,10));
  }
}

function syncStudyToSW(currentStreak) {
  if (window.RKNotifications) RKNotifications.syncStudy(currentStreak);
}

function saveStats(isCorrect, type){
  if (window.RKStreak) RKStreak.touch();
  const today = RKUtils.todayISO();
  let s = RKStorage.get("RK_STATS", null);
  if(!s) s = { total:0, correct:0, bestStreak:0, today, todayTotal:0, todayCorrect:0, byType:{} };
  if(s.today !== today){ s.today = today; s.todayTotal = 0; s.todayCorrect = 0; }
  s.total++;
  s.todayTotal++;
  if(isCorrect){ s.correct++; s.todayCorrect++; }
  if(streak > s.bestStreak) s.bestStreak = streak;
  if(!s.byType[type]) s.byType[type] = { total:0, correct:0 };
  s.byType[type].total++;
  if(isCorrect) s.byType[type].correct++;
  RKStorage.set("RK_STATS", s);
  if(isCorrect) syncStudyToSW(streak);
  updateTypeStats();
}

function trackWrong(item, userAnswer, correctAnswer){
  const type = itemType(item);
  if(!wrongsByType[type]) wrongsByType[type] = [];
  if(!wrongsByType[type].includes(item)) wrongsByType[type].push(item);
  // Persist for mistakes.html
  try {
    const log = RKStorage.get('RK_WRONG_LOG', []);
    const ekey = getExerciseKey(type, item);
    const today = RKUtils.todayISO();
    const idx = log.findIndex(e => e.key === ekey);
    const detail = {
      wrong: userAnswer != null ? String(userAnswer) : null,
      correct: correctAnswer != null ? String(correctAnswer) : null,
      why: (item.hint && (item.hint[currentLang] || item.hint.ro || item.hint.en)) ||
           (item.context && (item.context[currentLang] || item.context.ro || item.context.en)) || null
    };
    if(idx >= 0){
      log[idx].count = (log[idx].count || 1) + 1;
      log[idx].date  = today;
      log[idx].wrong = detail.wrong;
      log[idx].correct = detail.correct;
      log[idx].why = detail.why;
      const entry = log.splice(idx, 1)[0];
      log.unshift(entry);
    } else {
      log.unshift({ type, key: ekey, topik: item.topik || 0, date: today, count: 1,
        wrong: detail.wrong, correct: detail.correct, why: detail.why });
    }
    if(log.length > 150) log.splice(150);
    RKStorage.set('RK_WRONG_LOG', log);
  } catch(e) {}
}

// ── PERSISTENT MISTAKES ────────────────────────────────────────────────────
function getPersistentWrongs(type) {
  try {
    const log = RKStorage.get('RK_WRONG_LOG', []);
    const items = allExercises[type] || [];
    const seen = new Set();
    return log
      .filter(e => e.type === type)
      .map(entry => items.find(item => getExerciseKey(type, item) === entry.key))
      .filter(item => { if (!item || seen.has(item)) return false; seen.add(item); return true; });
  } catch { return []; }
}

function updateWrongBtn(){
  // In lesson mode wrong answers already resurface via the mastery streak
  // (see LESSON PRACTICE MASTERY above), and the per-type wrong bucket
  // below doesn't apply cleanly once a session mixes several exercise types.
  if(lessonParam){ wrongBtn.style.display = 'none'; return; }
  const isDrill = typeSelect.value.startsWith('drill-');
  if(isDrill){ wrongBtn.style.display = 'none'; return; }
  const type = typeSelect.value;
  const sessionCount = (wrongsByType[type] || []).length;
  const persistentItems = sessionCount === 0 ? getPersistentWrongs(type) : [];
  const count = sessionCount || persistentItems.length;
  wrongBtn.style.display = (count > 0 && !isWrongMode) ? "" : "none";
  wrongBtn.textContent = sessionCount > 0
    ? `❌ ${t("wrongModeBtn")} (${sessionCount})`
    : currentLang === 'ro' ? `📋 Greșeli recente (${count})` : `📋 Recent mistakes (${count})`;
}

function enterWrongMode(){
  const sessionWrongs = wrongsByType[typeSelect.value] || [];
  const items = sessionWrongs.length > 0 ? sessionWrongs : getPersistentWrongs(typeSelect.value);
  if(!items.length) return;
  wrongModeItems = [...items];
  if(sessionWrongs.length > 0) wrongsByType[typeSelect.value] = [];
  isWrongMode = true;
  currentIndex = 0;
  total = 0; correct = 0; streak = 0;
  render();
  updateWrongBtn();
}

// ── PER-TYPE STATS ──────────────────────────────────────────────────────────
function updateTypeStats() {
  const el = document.getElementById('typeStats');
  if (!el) return;
  const type = typeSelect.value;
  if (type.startsWith('drill-')) { el.textContent = ''; return; }
  try {
    const s = RKStorage.get('RK_STATS', {});
    const bt = (s.byType || {})[type];
    if (!bt || !bt.total) { el.textContent = currentLang === 'ro' ? '— fără statistici' : '— no stats yet'; return; }
    const pct = Math.round((bt.correct / bt.total) * 100);
    el.textContent = `${bt.total} ex. · ${pct}% ✓`;
  } catch { el.textContent = ''; }
}

function exitWrongMode(){
  isWrongMode = false;
  wrongModeItems = [];
  currentIndex = 0;
}

// ── DIFFICULTY ADAPTIVĂ ──────────────────────────────────────────────────

function checkLevelSuggestion(isCorrect) {
  if (lessonParam || isWrongMode || typeSelect.value.startsWith('drill-')) return;
  const lvl = parseInt(currentLevel);
  if (isNaN(lvl) || lvl >= 6) return;
  if (isCorrect) {
    levelStreak++;
    if (levelStreak >= LEVEL_SUGGEST_THRESHOLD && !levelSuggestDismissed) {
      showLevelSuggestion();
    }
  } else {
    levelStreak = 0;
    const banner = document.getElementById('lvlBanner');
    if (banner && banner.classList.contains('show')) banner.classList.remove('show');
  }
}

function showLevelSuggestion() {
  const banner = document.getElementById('lvlBanner');
  if (!banner || banner.classList.contains('show')) return;
  const nextLevel = parseInt(currentLevel) + 1;
  const ro = currentLang === 'ro';
  banner.innerHTML =
    '<div class="lvl-banner-body">' +
    '<div class="lvl-banner-text">🎉 ' + (ro
      ? 'Ești pregătit pentru TOPIK ' + nextLevel + '!'
      : 'Ready for TOPIK ' + nextLevel + '!') + '</div>' +
    '<div class="lvl-banner-btns">' +
    '<button class="lvl-banner-yes" onclick="switchToLevel(' + nextLevel + ')">TOPIK ' + nextLevel + ' →</button>' +
    '<button class="lvl-banner-no" onclick="dismissLevelSuggestion()">' +
    (ro ? 'Rămân la ' + currentLevel : 'Stay at ' + currentLevel) + '</button>' +
    '</div></div>';
  banner.classList.add('show');
}

function dismissLevelSuggestion() {
  levelSuggestDismissed = true;
  const banner = document.getElementById('lvlBanner');
  if (banner) banner.classList.remove('show');
}

function switchToLevel(level) {
  const banner = document.getElementById('lvlBanner');
  if (banner) banner.classList.remove('show');
  const btn = levelBtnsEl.querySelector('button[data-level="' + level + '"]');
  if (btn) btn.click();
}

function setLanguage(lang){
  currentLang = lang;
  updateStaticTexts();
  updateBadges();
  updateTypeStats();
  render();
}


function shuffle(array){
  return RKUtils.shuffle(array);
}

async function loadExercises(){
  questionEl.innerHTML = `<div class="rk-spinner">${currentLang==="ro"?"Se încarcă exercițiile…":"Loading exercises…"}</div>`;
  answersEl.innerHTML = "";
  feedbackEl.textContent = ""; clearNumHint();

  try {
    const response = await fetch("./data/exercises.json");
    if (!response.ok) throw new Error("HTTP " + response.status);
    const data = await response.json();

    allExercises = {
      "ko-ro": Array.isArray(data["ko-ro"]) ? data["ko-ro"] : [],
      "ro-ko": Array.isArray(data["ro-ko"]) ? data["ro-ko"] : [],
      "particle": Array.isArray(data["particle"]) ? data["particle"] : [],
      "particlePlus": Array.isArray(data["particlePlus"]) ? data["particlePlus"] : [],
      "conjug": Array.isArray(data["conjug"]) ? data["conjug"] : [],
      "puzzle": Array.isArray(data["puzzle"]) ? data["puzzle"] : [],
      "chain": Array.isArray(data["chain"]) ? data["chain"] : []
    };

    try {
      const honorResponse = await fetch("./data/honorifics.json");
      if(honorResponse.ok) DRILL_HONOR = await honorResponse.json();
    } catch(honorError) {
      console.error("Honorifics drill load error:", honorError);
    }

    try {
      const numbersResponse = await fetch("./data/numbers.json");
      if(numbersResponse.ok) DRILL_NUMBERS = await numbersResponse.json();
    } catch(numbersError) {
      console.error("Numbers drill load error:", numbersError);
    }

    render();
  } catch (error) {
    console.error("Exercises load error:", error);
    questionEl.innerHTML =
      '<div class="rk-load-error">' +
      '<p>' + t("loadError") + '</p>' +
      '<button type="button" id="_retryLoad">' + t("retry") + '</button>' +
      '</div>';
    helperEl.textContent = "";
    answersEl.innerHTML = "";
    feedbackEl.textContent = ""; clearNumHint();
    var rb = document.getElementById("_retryLoad");
    if (rb) rb.addEventListener("click", loadExercises);
  }
}

// ── LESSON PRACTICE MASTERY (3-in-a-row) ─────────────────────────────────
// When arriving via "Practică lecția" (?lesson=X), a single exercise type
// for one lessonId often has only 1-4 items in exercises.json — nowhere
// near enough for a real practice session. Rather than padding with
// unrelated exercises from other lessons (which defeats the point of
// practicing *this* lesson), we pool every exercise TYPE tagged with this
// exact lessonId (ko-ro, ro-ko, particle, particlePlus, conjug, puzzle,
// chain) into one mixed session — every item shown is guaranteed to
// actually be about this lesson. Each item is tagged with its own
// `_exType` so rendering/checking can resolve the right format per item
// instead of relying on the (now hidden, in lesson mode) type dropdown.
// A per-item consecutive-correct streak is tracked per lesson: once an
// item hits LESSON_MASTERY_TARGET in a row it's retired from the pool; a
// wrong answer resets its streak to 0.
const LESSON_MASTERY_TARGET = 3;
const LESSON_MASTERY_KEY = "RK_LESSON_MASTERY";
const LESSON_TYPES = ["ko-ro", "ro-ko", "particle", "particlePlus", "conjug", "puzzle", "chain"];

let lessonAllMastered = false;
let lessonPoolCache = { key: null, pool: [] };
let lessonOrderCache = { key: null, order: [] };

// Resolves the real exercise type for an item: lesson-mode items carry
// their own `_exType` (since a lesson session mixes several types), while
// everything else falls back to whatever the type dropdown is set to.
function itemType(item){
  return (item && item._exType) ? item._exType : typeSelect.value;
}

function lessonMasteryLoad(){ return RKStorage.get(LESSON_MASTERY_KEY, {}); }
function lessonMasterySave(m){ RKStorage.set(LESSON_MASTERY_KEY, m); }

function lessonMasteryKey(type, item){
  return lessonParam + "||" + getExerciseKey(type, item);
}

function lessonMasteryStreak(type, item){
  return lessonMasteryLoad()[lessonMasteryKey(type, item)] || 0;
}

function lessonMasteryRecord(type, item, isRight){
  if(!lessonParam) return;
  const m = lessonMasteryLoad();
  const key = lessonMasteryKey(type, item);
  const streak = isRight ? (m[key] || 0) + 1 : 0;
  if(streak <= 0) delete m[key]; else m[key] = streak;
  lessonMasterySave(m);
}

function lessonMasteryReset(){
  if(!lessonParam) return;
  const m = lessonMasteryLoad();
  const prefix = lessonParam + "||";
  Object.keys(m).forEach(k => { if(k.startsWith(prefix)) delete m[k]; });
  lessonMasterySave(m);
}

function buildLessonPool(){
  if(lessonPoolCache.key === lessonParam) return lessonPoolCache.pool;

  const pool = [];
  LESSON_TYPES.forEach(t => {
    (allExercises[t] || []).forEach(item => {
      if(item.lessonId === lessonParam){
        item._exType = t;
        pool.push(item);
      }
    });
  });

  lessonPoolCache = { key: lessonParam, pool };
  return pool;
}

// render() calls getFilteredList() on every single question (not just when
// the pool changes), so shuffling the active items fresh each time makes
// "next" look almost random — with only a handful of items that means the
// same 1-2 sentences resurface constantly and a session can feel like it
// only has a couple of distinct exercises. Instead we keep one shuffled
// order per *set* of currently-active items and only reshuffle when that
// set actually changes (an item gets mastered/retired, or mastery is
// reset) — so "next" walks through every distinct item once before repeat.
function getLessonActiveOrder(pool){
  const active = pool.filter(item => lessonMasteryStreak(item._exType, item) < LESSON_MASTERY_TARGET && !isLearnedEx(item._exType, item));
  const signature = lessonParam + "||" + active.map(item => item._exType + ":" + getExerciseKey(item._exType, item)).sort().join(",");
  if(lessonOrderCache.key !== signature){
    lessonOrderCache = { key: signature, order: shuffle(active) };
  }
  return lessonOrderCache.order;
}

function getFilteredList(){
  if(isWrongMode) return wrongModeItems;
  const type = typeSelect.value;
  if(type === 'drill-conjug'){
    if(!drillConjQueue.length) drillConjQueue = buildDrillConjQueue();
    return drillConjQueue;
  }
  if(type === 'drill-ext'){
    if(!drillExtQueue.length) drillExtQueue = shuffle([...DRILL_EXT]);
    return drillExtQueue;
  }
  if(type === 'drill-honor'){
    if(!drillHonorQueue.length) drillHonorQueue = shuffle([...DRILL_HONOR]);
    return drillHonorQueue;
  }
  if(type === 'drill-numbers'){
    if(!drillNumbersQueue.length) drillNumbersQueue = shuffle([...DRILL_NUMBERS]);
    return drillNumbersQueue;
  }

  if(lessonParam){
    lessonAllMastered = false;
    const pool = buildLessonPool();
    if(pool.length === 0) return [];
    const order = getLessonActiveOrder(pool);
    if(order.length === 0){ lessonAllMastered = true; return []; }
    return order;
  }

  let list = allExercises[type] || [];
  if(currentLevel !== "test"){
    list = list.filter(item => String(item.topik) === currentLevel);
  }

  // Daily-mission exercises (no ?lesson= param, e.g. index.html's "Drumul de
  // azi" tasks): restrict to lessons already finished, so a vocab/grammar
  // task never surfaces grammar the learner hasn't seen yet. Items with no
  // lessonId (general `chain` dialogues) stay eligible either way. Fall back
  // to the whole level only when that would leave nothing — a brand-new
  // learner who hasn't finished any lesson at this level yet.
  if(currentLevel !== "test"){
    const doneLessons = RKStorage.get("RK_LESSON_DONE", []);
    const seen = list.filter(item => !item.lessonId || doneLessons.indexOf(item.lessonId) !== -1);
    if(seen.length > 0) list = seen;
  }

  // SRS ordering: due → new (capped) → learning → manually-learned
  const srs = exSrsLoad();
  const now = Date.now();
  const key = item => getExerciseKey(type, item);

  const active  = list.filter(item => !isLearnedEx(type, item));
  const learned = shuffle(list.filter(item =>  isLearnedEx(type, item)));

  const due      = shuffle(active.filter(item => { const c = srs[key(item)]; return c && c.due <= now; }));
  const newEx    = shuffle(active.filter(item => !srs[key(item)])).slice(0, EX_SRS_NEW_CAP);
  const learning = shuffle(active.filter(item => { const c = srs[key(item)]; return c && c.due > now; }));

  return [...due, ...newEx, ...learning, ...learned];
}

function renderInfoBadge(item){
  const parts = [];

  // SRS status badge
  const type = itemType(item);
  if (!type.startsWith('drill-') && !isWrongMode) {
    const status = exSrsStatus(getExerciseKey(type, item));
    if (status === 'new') {
      parts.push(`<span style="padding:5px 10px;border-radius:999px;background:rgba(233,106,154,.14);border:1px solid rgba(233,106,154,.32);font-weight:900;font-size:11px;color:#D9548A">✨ ${currentLang === 'ro' ? 'NOU' : 'NEW'}</span>`);
    } else if (status === 'due') {
      parts.push(`<span style="padding:5px 10px;border-radius:999px;background:rgba(245,158,11,.12);border:1px solid rgba(245,158,11,.28);font-weight:900;font-size:11px;color:#b45309">📅 ${currentLang === 'ro' ? 'DE AZI' : 'DUE'}</span>`);
    }
  }

  if(item.lessonId){
    parts.push(`<span style="padding:6px 10px;border-radius:999px;background:rgba(59,130,246,.10);border:1px solid rgba(59,130,246,.20);font-weight:900">${t("lesson")}: ${item.lessonId}</span>`);
  }

  if(lessonParam && !type.startsWith('drill-') && !isWrongMode){
    const streak = lessonMasteryStreak(type, item);
    parts.push(`<span style="padding:6px 10px;border-radius:999px;background:rgba(34,197,94,.10);border:1px solid rgba(34,197,94,.24);font-weight:900">🔥 ${streak}/${LESSON_MASTERY_TARGET}</span>`);
  }

  parts.push(`<span style="padding:6px 10px;border-radius:999px;background:rgba(34,211,238,.10);border:1px solid rgba(34,211,238,.20);font-weight:900">#${currentIndex + 1}/${currentList.length}</span>`);

  badgeEl.innerHTML = parts.join(" ");
}

function cleanConjugPrompt(prompt){
  const arrow = prompt.indexOf('→');
  if(arrow === -1) return prompt;
  const verb = prompt.slice(0, arrow + 1).trim();
  const desc = prompt.slice(arrow + 1).trim();
  // dacă descrierea conține caractere coreene, extrage doar sensul din paranteze
  if(/[가-힣ㄱ-ㆎ]/.test(desc)){
    const matches = [...desc.matchAll(/\(([^)]+)\)/g)];
    if(matches.length) return verb + ' ' + matches[matches.length - 1][1];
  }
  return prompt;
}

// Shared option renderer for every MC-style exercise (regular types + all
// drills) — any option containing Hangul gets its own 🔊 button so learners
// can hear it read aloud without that click also selecting it as the answer.
function renderAnswerOptions(options){
  options.forEach(option => {
    const el = document.createElement("div");
    el.className = "answer";
    const isKorean = /[가-힣]/.test(option);
    if(isKorean){
      el.innerHTML = GrammarColor.colorize(option) +
        (window.RKIntonation ? RKIntonation.arrowHTML(option) : "");
    } else {
      el.textContent = option;
    }

    if(isKorean){
      el.classList.add("has-speak");
      const speakBtn = document.createElement("button");
      speakBtn.type = "button";
      speakBtn.className = "ans-speak";
      speakBtn.textContent = "🔊";
      speakBtn.setAttribute("aria-label", currentLang === "ro" ? "Ascultă" : "Listen");
      speakBtn.addEventListener("click", (e) => {
        e.stopPropagation();
        speakKorean(option);
      });
      el.appendChild(speakBtn);
    }

    el.addEventListener("click", () => {
      if(answered) return;
      document.querySelectorAll("#answers .answer").forEach(node => node.classList.remove("selected"));
      el.classList.add("selected");
      selectedAnswer = option;
    });

    answersEl.appendChild(el);
  });

  updateBadges();
}

function render(){
  selectedAnswer = null;
  answered = false;
  hintUsed = false;
  timerStart();
  document.getElementById("answers").classList.remove("done");
  feedbackEl.textContent = ""; clearNumHint();
  answersEl.innerHTML = "";
  answersEl.style.display = "";
  document.getElementById("puzzleUI").style.display = "none";
  const hb = document.getElementById("hintBtn");
  if(hb) hb.style.display = "none";
  if(hintBtnMC){ hintBtnMC.style.display = "none"; hintBtnMC.disabled = false; }
  const lb = document.getElementById("learnBtn");
  if(lb) lb.style.display = "none";

  currentList = getFilteredList();

  if(currentList.length === 0){
    if(lessonParam && lessonAllMastered){
      renderLessonMasteredState();
    } else {
      questionEl.textContent = lessonParam ? t("noLessonExercises") : t("noExercises");
      helperEl.textContent = "";
      badgeEl.innerHTML = "";
      answersEl.innerHTML = "";
    }
    return;
  }

  if(currentIndex >= currentList.length){
    currentIndex = 0;
  }

  const item = currentList[currentIndex];
  const type = itemType(item);
  renderInfoBadge(item);

  let questionText = "";
  let helperText = "";
  let options = [];

  if(type === "drill-conjug"){
    const q = item;
    const data = buildDrillConjOptions(q.verb.ko, q.tense);
    const tLabel = DRILL_TENSE_LABELS[q.tense][currentLang];
    questionEl.innerHTML =
      `<span style="font-size:1.05em;font-weight:900">${q.verb.ko}</span>` +
      `<br><span style="font-size:.62em;color:var(--muted);font-weight:600">${q.verb[currentLang]}</span>` +
      `<br><span class="tenseTag ${q.tense}">${tLabel}</span>`;
    helperEl.textContent = t("chooseDrillConjug");
    document.getElementById("drillContext").style.display = "none";
    speakKorean(q.verb.ko);
    renderAnswerOptions(data.options);
    return;
  }

  if(type === "drill-ext"){
    const ex = item;
    const extOpts = shuffle([ex.correct, ...ex.wrongs]);
    questionEl.textContent = t("chooseDrillExt");
    helperEl.textContent = "";
    document.getElementById("drillContext").style.display = "";
    document.getElementById("drillContext").innerHTML =
      `<div class="drill-sent-pair">` +
        `<div class="drill-sent-box"><div class="drill-sent-ko">${ex.s1_ko}</div><div class="drill-sent-tr">${ex['s1_'+currentLang]}</div></div>` +
        `<div class="drill-sent-box"><div class="drill-sent-ko">${ex.s2_ko}</div><div class="drill-sent-tr">${ex['s2_'+currentLang]}</div></div>` +
      `</div>` +
      `<span class="drill-conn-tag">${ex.conn} — ${ex['conn_'+currentLang]}</span>`;
    speakKorean(ex.s1_ko + '. ' + ex.s2_ko);
    renderAnswerOptions(extOpts);
    return;
  }

  if(type === "drill-honor"){
    const h = item;
    questionEl.textContent = t("chooseDrillHonor");
    helperEl.textContent = "";
    document.getElementById("drillContext").style.display = "";
    document.getElementById("drillContext").innerHTML =
      `<div class="drill-sent-box" style="max-width:420px;margin:0 auto">` +
        `<div class="drill-sent-tr">${h.context[currentLang]}</div>` +
        `<div class="drill-sent-ko" style="margin-top:6px;font-size:17px">${h.casual}</div>` +
      `</div>` +
      `<span class="drill-conn-tag" style="margin-top:10px">반말 → ?</span>`;
    speakKorean(h.casual);
    renderAnswerOptions(h.options);
    return;
  }

  if(type === "drill-numbers"){
    const n = item;
    questionEl.innerHTML = GrammarColor.colorize(n.template.replace("___", "【 ___ 】"));
    helperEl.textContent = t("chooseDrillNumbers");
    document.getElementById("drillContext").style.display = "";
    document.getElementById("drillContext").innerHTML =
      `<div class="drill-sent-tr" style="text-align:center">${n.context[currentLang]}</div>`;
    renderAnswerOptions(n.options);
    return;
  }

  document.getElementById("drillContext").style.display = "none";

  if(type === "ko-ro"){
    questionText = item.q;
    helperText = t("chooseCorrectTranslation");
    options = shuffle(item.answers[currentLang] || []);
  } else if(type === "particle"){
    questionText = item.template.replace("___", "【 ___ 】");
    helperText = t("chooseParticle");
    options = shuffle(item.options || []);
  } else if(type === "particlePlus"){
    let n = 0;
    questionText = item.template.replace(/___/g, () => `【${++n}】`);
    helperText = t("chooseParticlePlus");
    options = shuffle((item.options || []).map(opt => Array.isArray(opt) ? opt.join(" · ") : opt));
  } else if(type === "conjug"){
    questionText = cleanConjugPrompt(item.prompt[currentLang]);
    helperText = t("chooseConjug");
    options = shuffle(item.options || []);
  } else if(type === "puzzle"){
    answersEl.style.display = "none";
    document.getElementById("puzzleUI").style.display = "";
    questionEl.textContent = item.hint ? item.hint[currentLang] : "";
    helperEl.textContent = t("arrangeTiles");
    hintCount = 0; hintUsed = false;
    puzzleLine = [];
    puzzleBank = shuffle([...item.tiles]);
    renderPuzzleUI();
    updateHintBtn(item);
    updateBadges();
    return;
  } else if(type === "chain"){
    answersEl.style.display = "none";
    document.getElementById("puzzleUI").style.display = "";
    questionEl.textContent = item.context ? item.context[currentLang] : "";
    helperEl.textContent = t("arrangeChain");
    hintCount = 0; hintUsed = false;
    puzzleLine = [];
    puzzleBank = shuffle([...item.tiles]);
    renderPuzzleUI();
    updateHintBtn(item);
    updateBadges();
    return;
  } else {
    questionText = item.prompt[currentLang];
    helperText = t("chooseCorrectKorean");
    options = shuffle(item.options || []);
  }

  if(/[가-힣]/.test(questionText)){
    questionEl.innerHTML = GrammarColor.colorize(questionText) +
      (window.RKIntonation ? RKIntonation.arrowHTML(questionText) : "");
  } else {
    questionEl.textContent = questionText;
  }
  helperEl.textContent = helperText;

  if(type === "ko-ro" || type === "particle" || type === "particlePlus"){
    speakKorean(questionText);
  } else if(type === "conjug"){
    // questionText mixes the Korean verb with a RO/EN gloss ("가다 → prezent
    // politicos") — only the verb before the arrow is safe to feed to ko-KR TTS.
    speakKorean(questionText.split("→")[0].trim());
  }

  if(hintBtnMC && MC_TYPES.has(type) && !isWrongMode) hintBtnMC.style.display = "";

  renderAnswerOptions(options);
}

function renderLessonMasteredState(){
  questionEl.textContent = t("lessonMastered");
  helperEl.textContent = "";
  badgeEl.innerHTML = "";
  feedbackEl.textContent = ""; clearNumHint();
  document.getElementById("puzzleUI").style.display = "none";
  answersEl.style.display = "";
  answersEl.innerHTML = "";

  const resetBtn = document.createElement("button");
  resetBtn.type = "button";
  resetBtn.className = "primary";
  resetBtn.textContent = t("lessonMasteredReset");
  resetBtn.addEventListener("click", () => {
    lessonMasteryReset();
    currentIndex = 0;
    render();
  });
  answersEl.appendChild(resetBtn);
}

function renderPuzzleUI(){
  const bankEl = document.getElementById("bank");
  const lineEl = document.getElementById("line");
  bankEl.innerHTML = "";
  lineEl.innerHTML = "";

  puzzleBank.forEach((tile, idx) => {
    const el = document.createElement("div");
    el.className = "chip";
    el.innerHTML = GrammarColor.colorize(tile);
    el.addEventListener("click", () => {
      if(answered) return;
      puzzleBank.splice(idx, 1);
      puzzleLine.push(tile);
      renderPuzzleUI();
    });
    bankEl.appendChild(el);
  });

  puzzleLine.forEach((tile, idx) => {
    const el = document.createElement("div");
    const isHintTile = idx < hintCount;
    el.className = "chip" + (isHintTile ? " chip-hint" : "");
    el.innerHTML = GrammarColor.colorize(tile);
    el.addEventListener("click", () => {
      if(answered || isHintTile) return;
      puzzleLine.splice(idx, 1);
      puzzleBank.push(tile);
      renderPuzzleUI();
    });
    lineEl.appendChild(el);
  });
}

function updateHintBtn(item){
  const btn = document.getElementById("hintBtn");
  if(!btn) return;
  const total = item ? item.correct.length : 0;
  const allRevealed = hintCount >= total;
  btn.style.display = (answered || total === 0) ? "none" : "";
  btn.disabled = allRevealed;
  btn.textContent = hintCount === 0 ? `💡 ${t("hint")}` : `💡 ${t("hint")} · ${hintCount}`;
}

function showHint(){
  const item = currentList[currentIndex];
  if(!item || answered) return;
  const correct = item.correct;
  if(hintCount >= correct.length) return;
  hintCount++;
  hintUsed = true;
  puzzleLine = correct.slice(0, hintCount);
  // Rebuild the bank from the item's full tile set minus what's now placed
  // in puzzleLine — not from `correct` alone, which silently dropped any
  // distractor tile whenever item.tiles.length !== item.correct.length.
  const remaining = [...item.tiles];
  puzzleLine.forEach(tile => {
    const idx = remaining.indexOf(tile);
    if(idx !== -1) remaining.splice(idx, 1);
  });
  puzzleBank = shuffle(remaining);
  renderPuzzleUI();
  updateHintBtn(item);
}

document.getElementById("hintBtn").addEventListener("click", showHint);

function getCorrectAnswer(item){
  const type = itemType(item);
  if(type === "ko-ro")        return item.correct[currentLang];
  if(type === "particlePlus") return Array.isArray(item.correct) ? item.correct.join(" · ") : item.correct;
  if(type === "drill-conjug") return drillGetForm(item.verb.ko, item.tense);
  if(type === "drill-ext")    return item.correct;
  if(type === "drill-honor")  return item.options[item.correct];
  if(type === "drill-numbers") return item.options[item.correct];
  return item.correct;
}

function checkCurrentAnswer(){
  if(answered || currentList.length === 0) return;
  const elapsed = timerStop();
  const item = currentList[currentIndex];
  const type = itemType(item);

  if(type === "puzzle" || type === "chain"){
    const emptyMsg = type === "chain" ? t("placeChain") : t("placeTiles");
    if(puzzleLine.length === 0){
      feedbackEl.textContent = emptyMsg;
      return;
    }
    const isRight = JSON.stringify(puzzleLine) === JSON.stringify(item.correct);
    const sep = type === "chain" ? " → " : " ";
    const speechSep = type === "chain" ? ". " : " ";
    speakKorean(item.correct.join(speechSep));
    const effectiveRight = isRight && !hintUsed;
    if(isRight && hintUsed){
      feedbackEl.textContent = t("hintAssisted");
    } else {
      feedbackEl.textContent = isRight
        ? t("correctAnswer")
        : `${t("wrongAnswer")} — ${item.correct.join(sep)}`;
    }
    showNumHint(item);
    total++;
    if(effectiveRight){ correct++; streak++; if(streak >= 2) showHeartFx(); if(!isWrongMode) markLessonDone(item.lessonId); }
    else { streak = 0; if(!isWrongMode && !type.startsWith('drill-')) trackWrong(item, puzzleLine.join(sep), item.correct.join(sep)); }
    if(!isWrongMode && lessonParam) lessonMasteryRecord(type, item, effectiveRight);
    if(!isWrongMode) saveStats(effectiveRight, type);
    recordCheck(elapsed, type, effectiveRight);
    updateExSrs(type, item, isRight, hintUsed);
    appendSrsInfo(type, item, effectiveRight);
    processGamification(effectiveRight, type);
    if(!isWrongMode) checkLevelSuggestion(effectiveRight);
    answered = true;
    const hb = document.getElementById("hintBtn");
    if(hb) hb.style.display = "none";
    document.getElementById("answers").classList.add("done");
    updateBadges();
    updateWrongBtn();
    const lb = document.getElementById("learnBtn");
    if(lb){ lb.style.display = ""; updateLearnBtn(); }
    return;
  }

  if(!selectedAnswer){
    feedbackEl.textContent = t("answerFirst");
    return;
  }

  const correctAnswer = getCorrectAnswer(item);
  const answerNodes = [...document.querySelectorAll("#answers .answer")];

  answerNodes.forEach(node => {
    if(node.textContent === correctAnswer) node.classList.add("correct");
  });

  const selectedNode = answerNodes.find(node => node.classList.contains("selected"));
  const isCorrect = selectedAnswer === correctAnswer;

  if(selectedNode && !isCorrect) selectedNode.classList.add("wrong");

  feedbackEl.textContent = isCorrect
    ? t("correctAnswer")
    : `${t("wrongAnswer")} — ${correctAnswer}`;
  showNumHint(item);

  total++;

  if(isCorrect){
    correct++;
    streak++;
    if(streak >= 2) showHeartFx();
    if(!isWrongMode) markLessonDone(item.lessonId);
  } else {
    streak = 0;
    if(!isWrongMode) trackWrong(item, selectedAnswer, correctAnswer);
  }

  if(!isWrongMode && lessonParam) lessonMasteryRecord(type, item, isCorrect);
  if(!isWrongMode) saveStats(isCorrect, type);
  recordCheck(elapsed, type, isCorrect);
  updateExSrs(type, item, isCorrect, hintUsed);
  appendSrsInfo(type, item, isCorrect);
  processGamification(isCorrect, type);
  if(!isWrongMode) checkLevelSuggestion(isCorrect);
  answered = true;
  if(hintBtnMC) hintBtnMC.style.display = "none";
  document.getElementById("answers").classList.add("done");
  updateBadges();
  updateWrongBtn();
  const lb = document.getElementById("learnBtn");
  if(lb){ lb.style.display = ""; updateLearnBtn(); }
}

function showHeartFx(){
  const el = document.getElementById("heartFx");
  el.classList.remove("active");
  void el.offsetWidth;
  el.classList.add("active");
}

function launchFireworks(){
  const canvas = document.getElementById("fxCanvas");
  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = ["#E96A9A","#6C5CE7","#0ea5e9","#f59e0b","#10b981","#f43f5e","#8B7CFF","#06b6d4"];
  const particles = [];

  for(let b = 0; b < 6; b++){
    const cx = canvas.width  * (0.15 + Math.random() * 0.7);
    const cy = canvas.height * (0.15 + Math.random() * 0.55);
    const color = colors[Math.floor(Math.random() * colors.length)];
    const count = 28 + Math.floor(Math.random() * 16);
    for(let i = 0; i < count; i++){
      const angle = (Math.PI * 2 / count) * i + Math.random() * 0.3;
      const speed = 4 + Math.random() * 7;
      particles.push({
        x: cx, y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1,
        color,
        alpha: 1,
        size: 3 + Math.random() * 5,
        gravity: 0.18,
        drag: 0.97
      });
    }
  }

  let rafId;
  function draw(){
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    for(const p of particles){
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.vy += p.gravity;
      p.x  += p.vx;
      p.y  += p.vy;
      p.alpha -= 0.013;
      if(p.alpha <= 0) continue;
      alive = true;
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if(alive) rafId = requestAnimationFrame(draw);
    else ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  cancelAnimationFrame(rafId);
  draw();
}

function nextQuestion(){
  if(currentList.length === 0) return;
  currentIndex = (currentIndex + 1) % currentList.length;
  render();
}

typeSelect.addEventListener("change", () => {
  exitWrongMode();
  levelStreak = 0;
  dismissLevelSuggestion();
  currentIndex = 0;
  if(typeSelect.value === 'drill-conjug') drillConjQueue = [];
  if(typeSelect.value === 'drill-ext')    drillExtQueue  = [];
  if(typeSelect.value === 'drill-honor')  drillHonorQueue = [];
  if(typeSelect.value === 'drill-numbers') drillNumbersQueue = [];
  const isDrill = typeSelect.value.startsWith('drill-');
  document.getElementById('levelRow').style.display = isDrill ? 'none' : '';
  render();
  updateWrongBtn();
  updateTypeStats();
});

levelBtnsEl.querySelectorAll("button[data-level]").forEach(btn => {
  btn.addEventListener("click", () => {
    exitWrongMode();
    levelStreak = 0;
    levelSuggestDismissed = false;
    const lvlBannerEl = document.getElementById('lvlBanner');
    if(lvlBannerEl) lvlBannerEl.classList.remove('show');
    currentLevel = btn.dataset.level;
    localStorage.setItem("RK_LEVEL", currentLevel);
    currentIndex = 0;
    updateLevelButtons();
    render();
    updateWrongBtn();
  });
});

wrongBtn.addEventListener("click", enterWrongMode);

checkBtn.addEventListener("click", checkCurrentAnswer);
nextBtn.addEventListener("click", nextQuestion);
RKLang.init(setLanguage);

const soundBtn = document.getElementById("soundBtn");
let soundOn = true;

function speakKorean(text){
  if(!soundOn || !text) return;
  // Blank markers (【 ___ 】, 【1】) are display-only — TTS would read them aloud
  // as symbols/numbers, so they become a short pause instead.
  const spoken = String(text).replace(/【[^】]*】/g, " , ").replace(/_{2,}/g, " , ").replace(/\s+/g, " ").trim();
  if(spoken) AudioEngine.speak(spoken);
}

function getLearnedEx(){
  return RKStorage.get("RK_LEARNED_EX", []);
}
function getExerciseKey(type, item){
  if(type === "ko-ro")      return "ko-ro||" + (item.q || "");
  if(type === "ro-ko")      return "ro-ko||" + (item.correct || "");
  if(type === "particle")   return "particle||" + (item.template || "") + "|" + (item.correct || "");
  if(type === "particlePlus") return "pp||" + (item.template || "") + "|" + (Array.isArray(item.correct) ? item.correct.join() : item.correct || "");
  if(type === "conjug")     return "conjug||" + (item.correct || "");
  if(type === "puzzle")     return "puzzle||" + (Array.isArray(item.correct) ? item.correct[0] : "");
  if(type === "chain")      return "chain||" + (Array.isArray(item.correct) ? item.correct[0] : "");
  return type + "||" + JSON.stringify(item.correct);
}
function isLearnedEx(type, item){
  return getLearnedEx().includes(getExerciseKey(type, item));
}
function toggleLearnedEx(type, item){
  const key = getExerciseKey(type, item);
  const list = getLearnedEx();
  const next = list.includes(key) ? list.filter(k => k !== key) : [...list, key];
  RKStorage.set("RK_LEARNED_EX", next);
  updateLearnBtn();
}
function updateLearnBtn(){
  const btn = document.getElementById("learnBtn");
  if(!btn) return;
  const item = currentList[currentIndex];
  if(!item) return;
  const type = itemType(item);
  const learned = isLearnedEx(type, item);
  btn.textContent = learned ? "✓ Învățat" : "○ Marchează";
  btn.style.background = learned ? "#22c55e" : "rgba(255,255,255,.1)";
  btn.style.borderColor = learned ? "#22c55e" : "rgba(255,255,255,.3)";
  btn.style.color = learned ? "#fff" : "";
}

soundBtn.addEventListener("click", () => {
  soundOn = !soundOn;
  soundBtn.classList.toggle("off", !soundOn);
  soundBtn.textContent = soundOn ? "🔊" : "🔇";
});

// ── MC HINT ────────────────────────────────────────────────────────────────
const hintBtnMC = document.getElementById('hintBtnMC');
const MC_TYPES = new Set(['ko-ro','ro-ko','particle','particlePlus','conjug']);

function showHintMC() {
  if (answered || hintUsed) return;
  const item = currentList[currentIndex];
  if (!item) return;
  const correct = getCorrectAnswer(item);
  const wrongNodes = [...document.querySelectorAll('#answers .answer')]
    .filter(n => n.textContent.trim() !== correct && !n.classList.contains('hint-elim'));
  if (!wrongNodes.length) return;
  const toElim = wrongNodes[Math.floor(Math.random() * wrongNodes.length)];
  toElim.classList.add('hint-elim');
  hintUsed = true;
  if (hintBtnMC) hintBtnMC.disabled = true;
}
if (hintBtnMC) hintBtnMC.addEventListener('click', showHintMC);

updateLevelButtons();
updateStaticTexts();
document.addEventListener("keydown", function(e){
  if(e.target.tagName === "INPUT" || e.target.tagName === "SELECT" || e.target.tagName === "TEXTAREA") return;
  if(e.ctrlKey || e.metaKey || e.altKey) return;
  if(document.getElementById("langPicker").classList.contains("open")) return;

  const type = itemType(currentList[currentIndex]);
  const isPuzzleChain = type === "puzzle" || type === "chain";

  if(e.key === "Enter"){
    e.preventDefault();
    if(!answered){ checkCurrentAnswer(); } else { nextQuestion(); }
    return;
  }

  if(!isPuzzleChain && !answered){
    const n = parseInt(e.key);
    if(n >= 1 && n <= 4){
      const opts = document.querySelectorAll("#answers .answer");
      if(opts[n - 1]){ opts[n - 1].click(); e.preventDefault(); }
    }
  }
});

updateBadges();
loadExercises();
