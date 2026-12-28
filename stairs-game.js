// 겨울 무한의 계단 미니게임 모듈 (어려움 단일 난이도 · 4학년 교과 퀴즈 5회 부활)
(function () {
  'use strict';

  const HARD_CFG = { baseDrain: 21, maxDrain: 45, recover: 6.5 };
  const MAX_REVIVES = 5;
  const STEP_X = 52;
  const STEP_Y = 30;

  let initialized = false;
  let canvas, ctx, floorText, gaugeFill, reviveBadge, startOverlay, quizOverlay, resultOverlay, leftBtn, rightBtn, soundToggle, bgmToggle;
  let audioCtx = null;
  let bgmTimer = null;
  let bgmStep = 0;
  let callbacks = { canStart: () => true, onConsumeTicket: () => {}, onFinish: () => {} };

  // 경쾌한 겨울 오르골·칩튠 오리지널 멜로디 (C장조, 8분음표 기준)
  const BGM_MELODY = [
    523.25, 659.25, 783.99, 659.25, 880.0, 783.99, 659.25, 587.33,
    523.25, 587.33, 659.25, 783.99, 659.25, 0, 587.33, 0,
    523.25, 659.25, 783.99, 1046.5, 987.77, 880.0, 783.99, 659.25,
    587.33, 659.25, 783.99, 587.33, 523.25, 0, 0, 0
  ];
  const BGM_BASS = [
    261.63, 0, 196.0, 0, 220.0, 0, 196.0, 0,
    174.61, 0, 196.0, 0, 261.63, 0, 196.0, 0,
    261.63, 0, 246.94, 0, 220.0, 0, 196.0, 0,
    174.61, 0, 196.0, 0, 261.63, 0, 196.0, 0
  ];

  function ensureAudio() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }

  function startBgm() {
    stopBgm();
    if (!bgmToggle || !bgmToggle.checked) return;
    bgmStep = 0;
    const stepMs = 195; // 밝고 통통 튀는 겨울 리듬 (~154 BPM)
    bgmTimer = setInterval(() => {
      if (!running || !bgmToggle || !bgmToggle.checked) {
        stopBgm();
        return;
      }
      // 다른 탭으로 이동하면 자동 정지
      const gameTab = document.getElementById('tab-game');
      if (gameTab && !gameTab.classList.contains('active')) {
        stopBgm();
        return;
      }
      try {
        const ac = ensureAudio();
        const now = ac.currentTime;
        const volScale = quizActive ? 0.35 : 1.0; // 퀴즈 풀 때는 배경음 부드럽게 낮춤

        const mel = BGM_MELODY[bgmStep % BGM_MELODY.length];
        if (mel > 0) {
          const osc = ac.createOscillator();
          const g = ac.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(mel, now);
          g.gain.setValueAtTime(0.055 * volScale, now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
          osc.connect(g);
          g.connect(ac.destination);
          osc.start(now);
          osc.stop(now + 0.17);
        }

        const bass = BGM_BASS[bgmStep % BGM_BASS.length];
        if (bass > 0) {
          const oscB = ac.createOscillator();
          const gB = ac.createGain();
          oscB.type = 'sine';
          oscB.frequency.setValueAtTime(bass, now);
          gB.gain.setValueAtTime(0.04 * volScale, now);
          gB.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
          oscB.connect(gB);
          gB.connect(ac.destination);
          oscB.start(now);
          oscB.stop(now + 0.22);
        }
      } catch (e) {}
      bgmStep++;
    }, stepMs);
  }

  function stopBgm() {
    if (bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }

  let bgSnow = [];
  let stairs = [];
  let player = { idx: 0, x: 0, y: 0, dir: 1, jumpAnim: 0, falling: false, fallVy: 0, fallOffsetY: 0 };
  let cam = { x: 0, y: 0 };
  let gauge = 100;
  let started = false;
  let running = false;
  let quizActive = false;
  let revivesLeft = MAX_REVIVES;
  let quizSolvedThisRun = 0;
  let usedQuizIdx = new Set();
  let floats = [];
  let lastTs = 0;
  let pendingFailReason = '';

  function playTone(freq, dur = 0.07, type = 'triangle', vol = 0.11) {
    if (!soundToggle || !soundToggle.checked) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      g.gain.setValueAtTime(vol, audioCtx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
      osc.connect(g);
      g.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + dur);
    } catch (e) {}
  }

  function generateStairs(count) {
    let last = stairs[stairs.length - 1];
    let streak = 0;
    let curDir = 1;
    for (let i = 0; i < count; i++) {
      const changeProb = streak >= 4 ? 0.85 : streak >= 2 ? 0.42 : 0.25;
      if (Math.random() < changeProb) {
        curDir = -curDir;
        streak = 0;
      } else {
        streak++;
      }
      const nextY = last.y + 1;
      const nextX = last.x + curDir;
      const hasGift = nextY > 5 && nextY % 12 === 0;
      last = { x: nextX, y: nextY, hasGift };
      stairs.push(last);
    }
  }

  function startNewRun() {
    if (!callbacks.canStart()) return;
    ensureAudio(); // iOS Safari 오디오 잠금 해제
    callbacks.onConsumeTicket();

    stairs = [{ x: 0, y: 0, hasGift: false }];
    generateStairs(40);
    const firstDir = stairs[1].x - stairs[0].x;
    player = { idx: 0, x: 0, y: 0, dir: firstDir, jumpAnim: 0, falling: false, fallVy: 0, fallOffsetY: 0 };
    cam = { x: 0, y: 0 };
    gauge = 100;
    started = false;
    running = true;
    quizActive = false;
    revivesLeft = MAX_REVIVES;
    quizSolvedThisRun = 0;
    usedQuizIdx = new Set();
    floats = [];
    floorText.textContent = '0층';
    reviveBadge.textContent = `🆘 퀴즈 부활 ${revivesLeft}회 남음`;
    gaugeFill.style.width = '100%';
    gaugeFill.classList.remove('low');
    startOverlay.hidden = true;
    quizOverlay.hidden = true;
    resultOverlay.hidden = true;
    lastTs = performance.now();
    startBgm();
  }

  function triggerReviveQuiz(reasonTitle) {
    if (revivesLeft <= 0 || !window.WINTER_QUIZ) {
      finishGame(reasonTitle);
      return;
    }
    quizActive = true;
    pendingFailReason = reasonTitle;

    const quiz = window.WINTER_QUIZ.drawOne();

    document.getElementById('gameQuizSubject').textContent = `${quiz.sub} · 남은 부활 ${revivesLeft}회`;
    document.getElementById('gameQuizQuestion').textContent = quiz.q;
    const fb = document.getElementById('gameQuizFeedback');
    fb.hidden = true;

    const optsWrap = document.getElementById('gameQuizOptions');
    optsWrap.innerHTML = quiz.opts
      .map((opt, i) => `<button type="button" class="quiz-opt-btn" data-opt="${i}">${i + 1}. ${opt}</button>`)
      .join('');

    let answered = false;
    optsWrap.querySelectorAll('.quiz-opt-btn').forEach((btn) => {
      btn.onclick = () => {
        if (answered) return;
        answered = true;
        const pick = parseInt(btn.dataset.opt, 10);
        const isCorrect = pick === quiz.ans;

        optsWrap.querySelectorAll('.quiz-opt-btn').forEach((b, i) => {
          b.disabled = true;
          if (i === quiz.ans) b.classList.add('correct');
          else if (i === pick && !isCorrect) b.classList.add('wrong');
        });

        fb.hidden = false;
        if (isCorrect) {
          quizSolvedThisRun++;
          fb.className = 'quiz-feedback ok';
          fb.textContent = `🎉 정답! ${quiz.exp} 잠시 후 ${player.idx}층에서 부활해요!`;
          playTone(660, 0.1, 'sine', 0.14);
          setTimeout(() => playTone(880, 0.16, 'sine', 0.14), 110);
          setTimeout(() => {
            revivesLeft--;
            reviveBadge.textContent = revivesLeft > 0 ? `🆘 퀴즈 부활 ${revivesLeft}회 남음` : '🆘 부활 기회 모두 사용';
            const safeStair = stairs[player.idx];
            player.x = safeStair.x;
            player.y = safeStair.y;
            player.falling = false;
            player.fallVy = 0;
            player.fallOffsetY = 0;
            gauge = 100;
            gaugeFill.style.width = '100%';
            gaugeFill.classList.remove('low');
            started = false;
            quizActive = false;
            quizOverlay.hidden = true;
            floats.push({ x: player.x, y: player.y + 1.3, text: '✨ 부활 성공!', color: '#80DEEA', life: 1.0 });
          }, 1200);
        } else {
          fb.className = 'quiz-feedback fail';
          fb.textContent = `아쉬워요! 정답은 ${quiz.ans + 1}번이에요. (${quiz.exp})`;
          playTone(200, 0.2, 'sawtooth', 0.1);
          setTimeout(() => {
            quizActive = false;
            quizOverlay.hidden = true;
            finishGame(pendingFailReason);
          }, 1750);
        }
      };
    });

    quizOverlay.hidden = false;
  }

  function stepDirection(moveDir) {
    if (!running || player.falling || quizActive) return;
    started = true;
    player.dir = moveDir;

    const nextIdx = player.idx + 1;
    if (nextIdx + 20 > stairs.length) generateStairs(30);

    const target = stairs[nextIdx];
    const nextX = player.x + moveDir;

    if (target && target.x === nextX) {
      player.idx = nextIdx;
      player.x = target.x;
      player.y = target.y;
      player.jumpAnim = 1;
      gauge = Math.min(100, gauge + HARD_CFG.recover);

      if (target.hasGift) {
        target.hasGift = false;
        gauge = Math.min(100, gauge + 24);
        floats.push({ x: player.x, y: player.y + 1.2, text: '🎁 체력 UP!', color: '#FFD54F', life: 0.9 });
        playTone(784, 0.12, 'sine', 0.14);
      } else if (player.idx % 10 === 0) {
        floats.push({ x: player.x, y: player.y + 1.2, text: `✨ ${player.idx}층 돌파!`, color: '#80DEEA', life: 0.9 });
        playTone(660, 0.1, 'triangle', 0.13);
      } else {
        playTone(moveDir < 0 ? 480 : 560, 0.055, 'triangle', 0.1);
      }
      floorText.textContent = `${player.idx}층`;
    } else {
      player.x = nextX;
      player.y = player.y + 1;
      player.falling = true;
      player.fallVy = -140;
      playTone(180, 0.22, 'sawtooth', 0.12);
      setTimeout(() => triggerReviveQuiz('앗! 반대쪽 계단이었어요 ☃️'), 360);
    }
  }

  function finishGame(reasonTitle) {
    if (!running) return;
    running = false;
    stopBgm();
    document.getElementById('gameOverTitle').textContent = reasonTitle;
    document.getElementById('gameFinalFloor').textContent = `${player.idx}층`;
    document.getElementById('gameOverSub').textContent =
      `이번 판 교과 퀴즈 정답 ${quizSolvedThisRun}문제! 최고 기록이 우리 반 계단왕 랭킹에 반영되었어요.`;
    resultOverlay.hidden = false;
    callbacks.onFinish({ floor: player.idx, quizSolved: quizSolvedThisRun });
  }

  function drawSnowman(sx, sy, dir, jumpOffset) {
    ctx.save();
    ctx.translate(sx, sy - jumpOffset);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(0, 12 + jumpOffset * 0.4, 15, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.strokeStyle = '#C5DFF0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#E87A7A';
    ctx.fillRect(-10, -13, 20, 5);
    ctx.fillRect(dir > 0 ? -9 : 4, -10, 5, 9);

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(0, -19, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#254E70';
    ctx.fillRect(-9, -32, 18, 5);
    ctx.fillRect(-6, -38, 12, 7);

    const eyeX = dir > 0 ? 3.5 : -3.5;
    ctx.fillStyle = '#222';
    ctx.beginPath();
    ctx.arc(eyeX, -21, 1.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FF8A3D';
    ctx.beginPath();
    ctx.moveTo(dir > 0 ? 5 : -5, -18);
    ctx.lineTo(dir > 0 ? 13 : -13, -16.5);
    ctx.lineTo(dir > 0 ? 5 : -5, -15);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function renderLoop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (running && started && !player.falling && !quizActive) {
      const drain = Math.min(HARD_CFG.maxDrain, HARD_CFG.baseDrain + player.idx * 0.22);
      gauge = Math.max(0, gauge - drain * dt);
      gaugeFill.style.width = `${gauge}%`;
      if (gauge < 28) gaugeFill.classList.add('low');
      else gaugeFill.classList.remove('low');
      if (gauge <= 0) {
        playTone(160, 0.24, 'sawtooth', 0.12);
        triggerReviveQuiz('⏰ 시간이 다 되었어요!');
      }
    }

    if (player.jumpAnim > 0) player.jumpAnim = Math.max(0, player.jumpAnim - dt * 8);
    if (player.falling) {
      player.fallVy += 920 * dt;
      player.fallOffsetY += player.fallVy * dt;
    }

    cam.x += (player.x * STEP_X - cam.x) * Math.min(1, dt * 12);
    cam.y += (player.y * STEP_Y - cam.y) * Math.min(1, dt * 12);

    const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
    if (player.idx >= 60) {
      grad.addColorStop(0, '#131B3A');
      grad.addColorStop(1, '#2D4D76');
    } else if (player.idx >= 30) {
      grad.addColorStop(0, '#173A4A');
      grad.addColorStop(1, '#2E6F7E');
    } else {
      grad.addColorStop(0, '#1A3452');
      grad.addColorStop(1, '#3B7097');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    bgSnow.forEach((f) => {
      f.y += f.s;
      if (f.y > canvas.height) { f.y = -4; f.x = Math.random() * canvas.width; }
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    });

    const originX = canvas.width / 2;
    const originY = canvas.height * 0.72;
    const minIdx = Math.max(0, player.idx - 8);
    const maxIdx = Math.min(stairs.length - 1, player.idx + 16);

    for (let i = minIdx; i <= maxIdx; i++) {
      const st = stairs[i];
      const sx = originX + (st.x * STEP_X - cam.x);
      const sy = originY - (st.y * STEP_Y - cam.y);

      ctx.fillStyle = i === player.idx ? '#FFE082' : '#B8DCF2';
      ctx.fillRect(sx - 28, sy, 56, 15);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(sx - 28, sy, 56, 6);
      ctx.strokeStyle = '#6BA1C4';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(sx - 28, sy, 56, 15);

      if (st.hasGift) {
        ctx.font = '22px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🎁', sx, sy - 6);
      }
    }

    const px = originX + (player.x * STEP_X - cam.x);
    const py = originY - (player.y * STEP_Y - cam.y) - 10 + player.fallOffsetY;
    const jumpArc = Math.sin(player.jumpAnim * Math.PI) * 16;
    drawSnowman(px, py, player.dir, jumpArc);

    for (let i = floats.length - 1; i >= 0; i--) {
      const fl = floats[i];
      fl.life -= dt;
      if (fl.life <= 0) { floats.splice(i, 1); continue; }
      const fx = originX + (fl.x * STEP_X - cam.x);
      const fy = originY - (fl.y * STEP_Y - cam.y) - (1 - fl.life) * 35;
      ctx.save();
      ctx.globalAlpha = Math.min(1, fl.life * 1.5);
      ctx.font = 'bold 17px "Jua", sans-serif';
      ctx.fillStyle = fl.color;
      ctx.textAlign = 'center';
      ctx.fillText(fl.text, fx, fy);
      ctx.restore();
    }

    requestAnimationFrame(renderLoop);
  }

  function init(opts) {
    if (opts) callbacks = { ...callbacks, ...opts };
    if (initialized) return;
    initialized = true;

    canvas = document.getElementById('stairsGameCanvas');
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    floorText = document.getElementById('gameFloorText');
    gaugeFill = document.getElementById('gameGaugeFill');
    reviveBadge = document.getElementById('gameReviveBadge');
    startOverlay = document.getElementById('gameStartOverlay');
    quizOverlay = document.getElementById('gameQuizOverlay');
    resultOverlay = document.getElementById('gameResultOverlay');
    leftBtn = document.getElementById('gameLeftBtn');
    rightBtn = document.getElementById('gameRightBtn');
    soundToggle = document.getElementById('gameSoundToggle');
    bgmToggle = document.getElementById('gameBgmToggle');
    if (bgmToggle) {
      bgmToggle.onchange = () => {
        if (bgmToggle.checked && running) startBgm();
        else stopBgm();
      };
    }

    bgSnow = Array.from({ length: 34 }, () => ({
      x: Math.random() * canvas.width,
      y: Math.random() * canvas.height,
      r: 1.4 + Math.random() * 2.1,
      s: 0.4 + Math.random() * 0.8
    }));

    stairs = [{ x: 0, y: 0, hasGift: false }];
    generateStairs(25);

    document.getElementById('gameStartBtn').onclick = startNewRun;
    document.getElementById('gameRetryBtn').onclick = startNewRun;
    leftBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); stepDirection(-1); });
    rightBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); stepDirection(1); });

    window.addEventListener('keydown', (e) => {
      const gameTab = document.getElementById('tab-game');
      if (!gameTab || !gameTab.classList.contains('active')) return;
      if (quizActive || !running) return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA' || e.code === 'KeyJ') {
        e.preventDefault();
        leftBtn.classList.add('pressed');
        stepDirection(-1);
        setTimeout(() => leftBtn.classList.remove('pressed'), 80);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD' || e.code === 'KeyK') {
        e.preventDefault();
        rightBtn.classList.add('pressed');
        stepDirection(1);
        setTimeout(() => rightBtn.classList.remove('pressed'), 80);
      }
    });

    // 모바일 전화/알림/앱 전환 시 자동 일시정지(게이지 소진 방지) 및 BGM 정지
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && running) {
        started = false;
        stopBgm();
      } else if (!document.hidden && running && bgmToggle && bgmToggle.checked) {
        startBgm();
      }
    });

    lastTs = performance.now();
    requestAnimationFrame(renderLoop);
  }

  function resetToIdle() {
    running = false;
    quizActive = false;
    stopBgm();
    if (startOverlay) startOverlay.hidden = false;
    if (quizOverlay) quizOverlay.hidden = true;
    if (resultOverlay) resultOverlay.hidden = true;
  }

  window.WINTER_STAIRS_GAME = {
    init,
    resetToIdle
  };
})();
