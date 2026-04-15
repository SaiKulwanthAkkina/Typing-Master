// Typing Practice Platform - Vanilla JS
(function(){
  // Large-ish word dictionary for dynamic paragraph generation
  const DICT = (`the be to of and a in that have I it for not on with he as you do at this but his by from they we say her she or an will my one all would there their what so up out if about who get which go me when make can like time no just him know take people into year your good some could them see other than then now look only come its over think also back after use two how our work first well way even new want because any these give day most us`).split(' ');

  // DOM
  const paragraphEl = document.getElementById('paragraph');
  const inputEl = document.getElementById('input');
  const startBtn = document.getElementById('startBtn');
  const restartBtn = document.getElementById('restartBtn');
  const focusBtn = document.getElementById('focusBtn');
  const timeDisplay = document.getElementById('time');
  const liveWpmEl = document.getElementById('liveWpm');
  const wpmEl = document.getElementById('wpm');
  const accuracyEl = document.getElementById('accuracy');
  const charsEl = document.getElementById('chars');
  const mistakesEl = document.getElementById('mistakes');
  const resultsEl = document.getElementById('results');
  const performanceEl = document.getElementById('performance');
  const historyList = document.getElementById('historyList');
  const modeSelect = document.getElementById('modeSelect');
  const optionsEl = document.getElementById('options');
  const tabs = document.querySelectorAll('.tab');
  const tabPanels = document.querySelectorAll('.tab-panel');
  const gamesArea = document.getElementById('gameArea');
  const playGameBtns = document.querySelectorAll('.play-game');
  const modeToggle = document.getElementById('modeToggle');

  // State
  let mode = 'time'; // time | words
  let selectedOption = null;
  let duration = 30; // seconds for time mode
  let targetWords = 30; // word count for word mode
  let timeLeft = 0;
  let timerId = null;
  let started = false;
  let startTimestamp = null;
  let currentText = '';
  let totalTyped = 0;
  let correctTyped = 0;
  let mistakes = 0;
  let streak = 0;
  let achievements = [];

  // Auth
  let currentUser = null; // {username,password,history:[],best:0,totalTests:0,achievements:[]}


  // Mode options
  const OPTIONS = {
    time: [30,60,300,600],
    words: [30,100,300,1000]
  };

  // --- Paragraph generation ---
  function generateParagraphByWords(count){
    const out = [];
    const used = new Set();
    for(let i=0;i<count;i++){
      let w = DICT[Math.floor(Math.random()*DICT.length)];
      // avoid repeating same word consecutively
      if(out.length && out[out.length-1] === w){
        w = DICT[(DICT.indexOf(w)+3) % DICT.length];
      }
      // occasionally add punctuation
      if(Math.random() < 0.12 && i>2) w += Math.random()<0.5?',' : (Math.random()<0.5?'.':'!');
      out.push(w);
    }
    // natural sentence endings
    if(!out[out.length-1].match(/[.!?]$/)) out[out.length-1] += '.';
    return out.join(' ');
  }

  function generateParagraphForTime(sec){
    // approximate words per second target ~2.5–3 (75–180 WPM)
    const low = Math.max(10, Math.floor(sec*1.0));
    const high = Math.max(20, Math.floor(sec*1.8));
    const count = Math.floor(low + Math.random()*(high-low));
    return generateParagraphByWords(count);
  }

  function generateParagraph(){
    if(mode === 'time') currentText = generateParagraphForTime(duration);
    else currentText = generateParagraphByWords(targetWords);
    renderParagraph();
    resetStats();
  }

  function renderParagraph(){
    paragraphEl.innerHTML = '';
    for(const ch of currentText){
      const span = document.createElement('span');
      span.className = 'char';
      span.textContent = ch;
      paragraphEl.appendChild(span);
    }
  }

  // --- Toasts ---
  function showToast(msg, timeout=2500){
    const container = document.getElementById('toastContainer');
    if(!container) return;
    const t = document.createElement('div'); t.className='toast'; t.textContent = msg;
    container.appendChild(t);
    setTimeout(()=>{ t.style.transition='opacity .3s,transform .3s'; t.style.opacity='0'; t.style.transform='translateY(-6px)'; setTimeout(()=>t.remove(),300); }, timeout);
  }

  // --- Simple sounds (WebAudio) ---
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  const audioCtx = AudioCtx ? new AudioCtx() : null;
  function playClick(){
    if(!audioCtx) return;
    const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
    o.type='sine'; o.frequency.value = 800; g.gain.value = 0.02;
    o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime+0.04);
  }
  function playPop(){
    if(!audioCtx) return;
    const o = audioCtx.createOscillator(); const g = audioCtx.createGain();
    o.type='square'; o.frequency.value = 400; g.gain.value = 0.04;
    o.connect(g); g.connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime+0.08);
  }

  // --- Controls UI ---
  function renderOptions(){
    optionsEl.innerHTML = '';
    const arr = OPTIONS[mode];
    for(const val of arr){
      const btn = document.createElement('button');
      btn.className = 'option-btn';
      btn.textContent = mode === 'time' ? `${val}s` : `${val} words`;
      btn.dataset.val = val;
      btn.addEventListener('click', ()=>{
        document.querySelectorAll('.option-btn').forEach(b=>b.classList.remove('active'));
        btn.classList.add('active');
        if(mode === 'time'){ duration = Number(val); }
        else { targetWords = Number(val); }
        generateParagraph();
      });
      optionsEl.appendChild(btn);
    }
    // activate first
    const first = optionsEl.querySelector('.option-btn');
    if(first) first.click();
  }

  // --- Timer and stats ---
  function resetStats(){
    stopTimer();
    started = false;
    totalTyped = 0; correctTyped = 0; mistakes = 0;
    timeLeft = duration;
    updateLiveDisplays(0);
    inputEl.value = '';
    inputEl.disabled = true;
    resultsEl.classList.add('hidden');
    updateTimeDisplay();
    streak = 0; updateStreak();
  }

  function startTimer(){
    if(timerId) return;
    startTimestamp = Date.now();
    timeLeft = duration;
    timerId = setInterval(()=>{
      const elapsed = Math.floor((Date.now()-startTimestamp)/1000);
      timeLeft = Math.max(0, duration - elapsed);
      updateTimeDisplay();
      if(mode==='time' && timeLeft <= 0){ endRun(); }
      // update live WPM
      const minutes = Math.max(0.01, (elapsed)/60);
      const liveWpm = Math.round((totalTyped/5)/minutes) || 0;
      updateLiveDisplays(liveWpm);
    },200);
  }

  function stopTimer(){ clearInterval(timerId); timerId = null; }

  function updateTimeDisplay(){ timeDisplay.textContent = timeLeft; }

  function updateLiveDisplays(wpm){ liveWpmEl.textContent = wpm; }

  function endRun(){
    stopTimer();
    inputEl.disabled = true;
    started = false;
    showResults();
  }

  // --- Input handling & live feedback ---
  inputEl.addEventListener('input', (e)=>{
    if(!started){ started = true; startTimer(); }
    playClick();
    const typed = inputEl.value;
    totalTyped = typed.length;
    // compare
    correctTyped = 0; mistakes = 0;
    const spans = paragraphEl.querySelectorAll('.char');
    for(let i=0;i<spans.length;i++){
      spans[i].classList.remove('correct','incorrect','current');
      const ch = typed[i];
      if(ch == null) continue;
      if(ch === spans[i].textContent) { spans[i].classList.add('correct'); correctTyped++; }
      else { spans[i].classList.add('incorrect'); mistakes++; }
    }
    // mark current
    const idx = typed.length;
    if(spans[idx]) spans[idx].classList.add('current');

    // word-mode finish
    if(mode==='words'){
      const wordsTyped = typed.trim().split(/\s+/).filter(Boolean).length;
      if(wordsTyped >= targetWords){ endRun(); }
    }
    // track streaks when space pressed
    if(typed.endsWith(' ')){
      const lastWord = typed.trim().split(/\s+/).pop();
      const wordIndex = typed.trim().split(/\s+/).length - 1;
      const words = currentText.split(/\s+/);
      if(words[wordIndex] && lastWord === words[wordIndex]){ streak++; updateStreak(); playPop(); }
      else { streak = 0; updateStreak(); }
    }
  });

  function updateStreak(){
    let el = document.querySelector('.streak');
    if(!el){ const hud = document.createElement('div'); hud.className='hud'; el = document.createElement('div'); el.className='streak'; el.textContent = '🔥 Streak: 0'; hud.appendChild(el); const parent = document.querySelector('.card'); parent.insertBefore(hud, parent.firstChild.nextSibling);
    }
    el.textContent = `🔥 Streak: ${streak}`;
  }

  // --- Results and history ---
  function computeResults(){
    const typed = totalTyped;
    const correct = correctTyped;
    const mistakesCount = mistakes;
    const elapsed = Math.max(1, Math.floor((Date.now()-startTimestamp)/1000));
    const minutes = Math.max(0.01, elapsed/60);
    const wpm = Math.round((typed/5)/minutes) || 0;
    const accuracy = typed ? ((correct/typed)*100) : 0;
    return {wpm,accuracy:Math.max(0,Math.min(100,accuracy)),totalChars:typed,mistakes:mistakesCount,elapsed};
  }

  function showResults(){
    const res = computeResults();
    wpmEl.textContent = res.wpm;
    accuracyEl.textContent = res.accuracy.toFixed(1) + '%';
    charsEl.textContent = res.totalChars;
    mistakesEl.textContent = res.mistakes;
    // performance
    performanceEl.className = 'performance';
    if(res.wpm > 40) { performanceEl.classList.add('pro'); performanceEl.textContent = 'Pro'; }
    else if(res.wpm > 20) { performanceEl.classList.add('average'); performanceEl.textContent = 'Average'; }
    else { performanceEl.classList.add('beginner'); performanceEl.textContent = 'Beginner'; }

    saveUserHistory({wpm:res.wpm,accuracy:res.accuracy.toFixed(1),when:new Date().toLocaleString()});
    renderHistory();
    resultsEl.classList.remove('hidden'); resultsEl.classList.add('fade-in');
    setTimeout(()=>resultsEl.classList.remove('fade-in'),500);
    showToast('Test completed');
  }
  // --- User history (per-user) ---
  function saveUserHistory(item){
    // Store global history (no auth required)
    try{
      const hist = JSON.parse(localStorage.getItem('history')||'[]');
      hist.unshift(item);
      localStorage.setItem('history', JSON.stringify(hist.slice(0,50)));
    }catch(e){ console.warn(e); }
  }

  function renderHistory(){
    historyList.innerHTML = '';
    try{
      const hist = JSON.parse(localStorage.getItem('history')||'[]');
      if(hist && hist.length){
        for(const it of hist){
          const card = document.createElement('div'); card.className='hist-card';
          const left = document.createElement('div'); left.className='hist-left';
          const when = document.createElement('div'); when.className='small'; when.textContent = it.when;
          const meta = document.createElement('div'); meta.className='small'; meta.textContent = `WPM: ${it.wpm} • Acc: ${it.accuracy}%`;
          left.appendChild(when); left.appendChild(meta);
          const right = document.createElement('div'); right.className='hist-right'; right.textContent = it.wpm;
          card.appendChild(left); card.appendChild(right);
          historyList.appendChild(card);
        }
      } else {
        historyList.innerHTML = '<div class="small">No history yet.</div>';
      }
    }catch(e){ historyList.innerHTML = '<div class="small">No history yet.</div>'; }
  }

  // --- User management ---
  function loadUsers(){ try{ return JSON.parse(localStorage.getItem('users')||'[]'); }catch(e){return[];} }
  function saveUsers(arr){ localStorage.setItem('users', JSON.stringify(arr)); }
  // Authentication removed: signup/login/logout stubs
  function signup(username,password){ showToast('Signup disabled'); return false; }
  function login(username,password){ showToast('Login disabled'); return false; }
  function logout(){ try{ localStorage.removeItem('currentUser'); }catch(e){}; currentUser = null; updateUserUI(); showToast('Logged out'); }

  function updateUserUI(){
    const welcome = document.getElementById('welcome'); const loginBtn = document.getElementById('loginBtn'); const logoutBtn = document.getElementById('logoutBtn');
    if(currentUser){ welcome.textContent = `Welcome, ${currentUser.username}`; loginBtn && loginBtn.classList.add('hidden'); logoutBtn && logoutBtn.classList.remove('hidden'); }
    else { welcome.textContent = 'Not signed in'; loginBtn && loginBtn.classList.remove('hidden'); logoutBtn && logoutBtn.classList.add('hidden'); }
    renderHistory();
  }

  // Strict access enforcement
  function enforceAuth(){
    // Auth removed: no enforcement needed
    return;
  }

  function requireLogin(){
    // Auth removed — always allow
    return true;
  }

  function showLoginPage(){
    // fallback UI; primary enforcement is via redirects
    document.getElementById('loginPage').classList.remove('hidden');
    document.querySelector('.app').style.filter = 'blur(2px)';
    document.querySelector('.card').style.pointerEvents = 'none';
  }

  function showApp(){
    // hide any login UI (page or modal), remove blur, enable interaction
    const lp = document.getElementById('loginPage'); if(lp) lp.classList.add('hidden');
    const modal = document.getElementById('loginModal'); if(modal) modal.classList.add('hidden');
    const appEl = document.querySelector('.app'); if(appEl) appEl.style.filter = '';
    const card = document.querySelector('.card'); if(card) card.style.pointerEvents = '';
    navigateTo('home');
  }

  function renderUserProfile(){
    // Profile removed — no-op
    return;
  }

  // --- UI events ---
  startBtn.addEventListener('click', ()=>{
    inputEl.disabled = false; inputEl.focus(); started = false; startTimer();
  });
  restartBtn.addEventListener('click', ()=>{ resetStats(); generateParagraph(); });
  focusBtn.addEventListener('click', ()=>{ document.body.classList.toggle('focus'); });

  modeSelect.addEventListener('change',(e)=>{ mode = e.target.value; renderOptions(); });
  tabs.forEach(t=>t.addEventListener('click', ()=>{
    tabs.forEach(x=>x.classList.remove('active'));
    t.classList.add('active');
    const tag = t.dataset.tab;
    tabPanels.forEach(p=>p.id===tag? p.classList.remove('hidden') : p.classList.add('hidden'));
  }));

  playGameBtns.forEach(b=>b.addEventListener('click', (e)=>{ startGame(e.target.dataset.game); }));

  modeToggle.addEventListener('click', ()=>{
    document.body.classList.toggle('light');
    modeToggle.textContent = document.body.classList.contains('light')? '☀️' : '🌙';
  });

  // keyboard shortcuts
  document.addEventListener('keydown',(e)=>{
    if(e.key === 'Escape'){ resetStats(); generateParagraph(); }
  });

  // --- Games (simple placeholders) ---
  // Games implementation: Bubble, Falling, Speed
  let gameState = null;

  function startGame(name){
    stopAllGames();
    gamesArea.innerHTML = '';
    gameState = {name, score:0, misses:0, running:true, timer:null, items:[]};
    const header = document.createElement('div'); header.className='game-score';
    const scoreEl = document.createElement('div'); scoreEl.textContent = 'Score: 0';
    const missEl = document.createElement('div'); missEl.textContent = 'Misses: 0';
    const inp = document.createElement('input'); inp.className='game-input'; inp.placeholder='Type here...';
    header.appendChild(scoreEl); header.appendChild(missEl); header.appendChild(inp);
    gamesArea.appendChild(header);

    const field = document.createElement('div'); field.className='game-field'; field.style.position='relative'; field.style.height='300px'; field.style.overflow='hidden';
    gamesArea.appendChild(field);

    if(name === 'bubble'){
      // spawn bubbles upward
      gameState.timer = setInterval(()=>{
        spawnBubble(field, scoreEl, missEl);
      }, 900);
    } else if(name === 'falling'){
      gameState.timer = setInterval(()=>{
        spawnFalling(field, scoreEl, missEl);
      }, 900);
    } else if(name === 'speed'){
      startSpeedChallenge(gamesArea, scoreEl);
      return;
    }

    inp.addEventListener('input', ()=>{
      const val = inp.value.trim();
      if(!val) return;
      // check match bubbles/falling
      const items = Array.from(field.querySelectorAll('.bubble, .falling-word'));
      for(const it of items){
        if(it.dataset.word === val){
          // pop
          it.classList.add('pop');
          gameState.score++;
          scoreEl.textContent = `Score: ${gameState.score}`;
          // prevent double count
          it.dataset.popped = '1';
          setTimeout(()=>{ if(it.parentNode) it.parentNode.removeChild(it); },400);
          inp.value = '';
          showToast('Nice!');
          playPop();
          break;
        }
      }
    });
  }

  function stopAllGames(){
    if(gameState && gameState.timer) clearInterval(gameState.timer);
    gameState = null;
  }

  function spawnBubble(container, scoreEl, missEl){
    const word = generateParagraphByWords(1);
    const node = document.createElement('div'); node.className='bubble'; node.textContent = word; node.dataset.word = word;
    const left = Math.random() * 80; node.style.left = left + '%';
    const dur = 6 + Math.random()*6; node.style.animation = `rise ${dur}s linear forwards`;
    container.appendChild(node);
    // when animation ends (reached top) and not popped => miss
    node.addEventListener('animationend', ()=>{
      if(node.dataset.popped !== '1'){
        node.classList.add('missed');
        if(gameState){ gameState.misses++; missEl.textContent = `Misses: ${gameState.misses}`; }
        setTimeout(()=>{ if(node.parentNode) node.parentNode.removeChild(node); },500);
      }
    });
  }

  function spawnFalling(container, scoreEl, missEl){
    const word = generateParagraphByWords(1);
    const node = document.createElement('div'); node.className='falling-word'; node.textContent = word; node.dataset.word = word;
    const left = Math.random() * 80; node.style.left = left + '%';
    const dur = 5 + Math.random()*6; node.style.animation = `fall ${dur}s linear forwards`;
    container.appendChild(node);
    node.addEventListener('animationend', ()=>{
      if(node.dataset.popped !== '1'){
        node.classList.add('missed');
        if(gameState){ gameState.misses++; missEl.textContent = `Misses: ${gameState.misses}`; }
        setTimeout(()=>{ if(node.parentNode) node.parentNode.removeChild(node); },400);
        // lose condition: if misses > 5 end
        if(gameState && gameState.misses >= 5){
          showToast('Game over'); stopAllGames();
        }
      }
    });
  }

  // Speed Challenge
  function startSpeedChallenge(area, scoreEl){
    area.innerHTML = '';
    const words = generateParagraphByWords(15).split(' ');
    const display = document.createElement('div'); display.className='speed-words';
    const input = document.createElement('input'); input.className='game-input'; input.placeholder='Type the words...';
    let idx = 0; let startedAt = null;
    for(const w of words){ const s = document.createElement('div'); s.className='word'; s.textContent = w; display.appendChild(s); }
    area.appendChild(display); area.appendChild(input);
    input.addEventListener('input', ()=>{
      if(!startedAt) startedAt = Date.now();
      const val = input.value.trim();
      const target = words[idx];
      if(val === target){
        // mark completed
        display.children[idx].style.opacity = '0.4'; idx++; input.value='';
        if(idx >= words.length){
          const elapsed = (Date.now()-startedAt)/1000;
          const minutes = Math.max(0.01, elapsed/60);
          const chars = words.join(' ').length;
          const wpm = Math.round((chars/5)/minutes);
          showToast(`Done! Time: ${elapsed.toFixed(1)}s — WPM: ${wpm}`);
          saveBestSpeed(wpm);
        }
      }
    });
  }

  function saveBestSpeed(wpm){
    try{
      // store global best speed
      const prev = Number(localStorage.getItem('bestSpeed')||0);
      if(wpm > prev) localStorage.setItem('bestSpeed', String(wpm));
      showToast(`Best: ${Math.max(prev,wpm)} WPM`);
    }catch(e){console.warn(e)}
  }

  // --- Init ---
  function init(){
    renderOptions();
    generateParagraph();
    renderHistory();
    updateTimeDisplay();
    attachUiHandlers();
    // Authentication removed: app is available immediately
    showApp();
  }

  init();

  // --- UI handlers for login modal and nav buttons ---
  function attachUiHandlers(){
    const loginBtn = document.getElementById('loginBtn');
    const logoutBtn = document.getElementById('logoutBtn');
    const gotoTest = document.getElementById('gotoTest');
    const gotoBubble = document.getElementById('gotoBubble');
    const gotoFalling = document.getElementById('gotoFalling');
    const gotoSpeed = document.getElementById('gotoSpeed');

    // simplified handlers (auth removed)
    loginBtn && loginBtn.addEventListener('click', ()=>{ showToast('Authentication removed'); });
    logoutBtn && logoutBtn.addEventListener('click', ()=>{ try{ localStorage.removeItem('currentUser'); }catch(e){}; currentUser=null; updateUserUI(); showToast('Logged out'); });

    gotoTest && gotoTest.addEventListener('click', ()=>{ navigateTo('test'); document.getElementById('startBtn').click(); });
    gotoBubble && gotoBubble.addEventListener('click', ()=>{ navigateTo('games'); startGame('bubble'); });
    gotoFalling && gotoFalling.addEventListener('click', ()=>{ navigateTo('games'); startGame('falling'); });
    gotoSpeed && gotoSpeed.addEventListener('click', ()=>{ navigateTo('games'); startGame('speed'); });

    // tabs (no auth checks)
    document.querySelectorAll('.tab').forEach(t=> t.addEventListener('click', ()=>{ navigateTo(t.dataset.tab); }));
  }

  function navigateTo(tabId){
    document.querySelectorAll('.tab').forEach(x=> x.classList.toggle('active', x.dataset.tab===tabId));
    document.querySelectorAll('.tab-panel').forEach(p=> p.id===tabId? p.classList.remove('hidden') : p.classList.add('hidden'));
  }

})();
