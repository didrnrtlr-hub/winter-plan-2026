// 겨울 무한의 계단 미니게임 모듈 (어려움 단일 난이도 · 4학년 교과 퀴즈 5회 부활)
(function () {
  'use strict';

  const HARD_CFG = { baseDrain: 21, maxDrain: 45, recover: 6.5 };
  const MAX_REVIVES = 5;
  const STEP_X = 52;
  const STEP_Y = 30;

  const GRADE4_QUIZ = [
    { sub: '4학년 수학', q: '삼각형의 세 각의 크기의 합은 몇 도일까요?', opts: ['90도', '180도', '270도', '360도'], ans: 1, exp: '모든 삼각형의 세 각의 합은 항상 180도예요!' },
    { sub: '4학년 수학', q: '사각형의 네 각의 크기의 합은 몇 도일까요?', opts: ['180도', '240도', '360도', '400도'], ans: 2, exp: '사각형은 삼각형 2개로 나눌 수 있어 180도×2 = 360도예요!' },
    { sub: '4학년 수학', q: '직각(90도)보다 크고 180도보다 작은 각을 무엇이라고 할까요?', opts: ['예각', '직각', '둔각', '평각'], ans: 2, exp: '90도보다 작은 각은 예각, 90도보다 크고 180도보다 작은 각은 둔각이에요!' },
    { sub: '4학년 수학', q: '0.7 + 0.5의 계산 결과는 무엇일까요?', opts: ['0.12', '1.2', '1.02', '12'], ans: 1, exp: '0.1이 7개와 5개를 합하면 12개이므로 1.2예요!' },
    { sub: '4학년 수학', q: '세 변의 길이가 모두 같은 삼각형을 무엇이라고 할까요?', opts: ['직각삼각형', '정삼각형', '둔각삼각형', '사다리꼴'], ans: 1, exp: '세 변의 길이가 모두 같고 세 각이 모두 60도인 삼각형은 정삼각형이에요!' },
    { sub: '4학년 수학', q: '마주 보는 두 쌍의 변이 서로 평행한 사각형을 무엇이라고 할까요?', opts: ['사다리꼴', '평행사변형', '삼각형', '오각형'], ans: 1, exp: '두 쌍의 마주 보는 변이 평행한 사각형은 평행사변형이에요!' },
    { sub: '4학년 수학', q: '시간의 흐름에 따라 변하는 양을 점으로 찍어 선분으로 이은 그래프는?', opts: ['막대그래프', '그림그래프', '꺾은선그래프', '원그래프'], ans: 2, exp: '기온 변화처럼 시간에 따라 변하는 모습은 꺾은선그래프로 나타내요!' },
    { sub: '4학년 수학', q: '3.45에서 숫자 5는 어느 자리의 숫자일까요?', opts: ['일의 자리', '소수 첫째 자리', '소수 둘째 자리', '십의 자리'], ans: 2, exp: '소수점 아래 첫째 자리는 4, 둘째 자리는 5예요!' },
    { sub: '4학년 국어', q: '다음 중 맞춤법이 올바른 문장은 어느 것일까요?', opts: ['숙제를 다 했으면 놀아도 되.', '숙제를 다 했으면 놀아도 돼.', '감기가 얼른 낳았으면 좋겠다.', '어제 친구랑 같이 않 놀았다.'], ans: 1, exp: '‘되어’의 줄임말이므로 ‘놀아도 돼.’가 올바른 표현이에요!' },
    { sub: '4학년 국어', q: '‘감기가 빨리 (   ) 좋겠다.’ 빈칸에 알맞은 말은?', opts: ['낳으면', '나으면', '낮으면', '났으면'], ans: 1, exp: '병이나 상처가 고쳐지는 것은 ‘낫다 → 나으면’을 써요!' },
    { sub: '4학년 국어', q: '국어사전에서 가장 먼저 나오는 낱말은 어느 것일까요?', opts: ['겨울', '가을', '구름', '고구마'], ans: 1, exp: '모음 순서(ㅏ→ㅓ→ㅗ→ㅜ)에 따라 ‘가을’이 가장 먼저 나와요!' },
    { sub: '4학년 국어', q: '다음 중 ‘사실’이 아니라 ‘의견’인 문장은?', opts: ['대한민국의 수도는 서울이다.', '1년은 12개월이다.', '겨울방학이 여름방학보다 더 재미있다.', '물은 0도에서 언다.'], ans: 2, exp: '사람마다 생각이 다를 수 있는 말은 ‘의견’이에요!' },
    { sub: '4학년 국어', q: '‘할머니께 선물을 (   ).’ 높임 표현으로 알맞은 것은?', opts: ['주었다', '드렸다', '먹었다', '보았다'], ans: 1, exp: '웃어른께 물건을 건넬 때는 ‘드리다’를 사용해요!' },
    { sub: '4학년 과학', q: '액체인 물이 얼어서 고체인 얼음이 될 때 부피는 어떻게 변할까요?', opts: ['줄어든다', '늘어난다', '변하지 않는다', '사라진다'], ans: 1, exp: '물은 얼음이 될 때 부피가 늘어나요! 그래서 겨울철 수도관이 얼면 터질 수 있어요.' },
    { sub: '4학년 과학', q: '물이 끓어 수증기로 변하는 현상을 무엇이라고 할까요?', opts: ['응결', '증발', '끓음', '융해'], ans: 2, exp: '물 표면뿐 아니라 물속에서도 기포가 생기며 수증기로 변하는 현상은 끓음이에요!' },
    { sub: '4학년 과학', q: '오랜 세월 동안 자갈, 모래, 진흙 등이 쌓여 굳어진 암석을 무엇이라고 할까요?', opts: ['화성암', '퇴적암', '변성암', '용암'], ans: 1, exp: '퇴적물이 차곡차곡 쌓여 굳어진 암석은 퇴적암이에요!' },
    { sub: '4학년 과학', q: '거울에 비친 글자는 실제 글자와 어떻게 다를까요?', opts: ['위아래가 바뀐다', '좌우가 바뀐다', '색깔이 바뀐다', '크기가 두 배가 된다'], ans: 1, exp: '평면거울에 비친 모습은 실제와 좌우가 반대로 보여요!' },
    { sub: '4학년 과학', q: '식물이 자라는 데 꼭 필요한 조건이 아닌 것은?', opts: ['물', '적당한 온도', '햇빛', '플라스틱 장난감'], ans: 3, exp: '식물이 잘 자라려면 물, 햇빛, 적당한 온도가 필요해요!' },
    { sub: '4학년 사회', q: '지도에서 실제 거리를 줄인 정도를 무엇이라고 할까요?', opts: ['방위표', '축척', '범례', '등고선'], ans: 1, exp: '실제 거리를 지도에 줄여 나타낸 비율을 축척이라고 해요!' },
    { sub: '4학년 사회', q: '지역의 문제를 주민들이 함께 의논하고 해결하는 제도를 무엇이라고 할까요?', opts: ['지방 자치', '무역', '도시화', '교통'], ans: 0, exp: '우리 지역 일을 주민들이 스스로 결정하고 해결하는 것을 지방 자치라고 해요!' },
    { sub: '4학년 사회', q: '농사, 어업, 임업 등 자연을 이용해 살아가는 지역을 무엇이라고 할까요?', opts: ['도시', '촌락', '공업단지', '백화점'], ans: 1, exp: '농촌, 어촌, 산지촌 등을 통틀어 촌락이라고 해요!' },
    { sub: '4학년 사회', q: '우리나라의 국경일 중 3월 1일은 무슨 날일까요?', opts: ['제헌절', '광복절', '삼일절', '개천절'], ans: 2, exp: '3월 1일은 1919년 독립만세운동을 기념하는 삼일절이에요!' },
    { sub: '겨울 안전', q: '겨울철 화상을 입었을 때 가장 먼저 해야 할 올바른 응급처치는?', opts: ['얼음을 바로 문지른다', '찬물에 20~30분 정도 식힌다', '된장을 바른다', '뜨거운 물로 씻는다'], ans: 1, exp: '화상 부위는 흐르는 찬물에 20~30분 식힌 뒤 깨끗한 수건으로 감싸 병원에 가야 해요!' },
    { sub: '겨울 안전', q: '겨울철 빙판길을 걸을 때 안전한 행동은?', opts: ['주머니에 손을 넣고 뛴다', '장갑을 끼고 주머니에서 손을 빼고 걷는다', '슬리퍼를 신고 걷는다', '스마트폰을 보며 걷는다'], ans: 1, exp: '장갑을 끼고 주머니에서 손을 빼야 넘어져도 크게 다치지 않아요!' },
    { sub: '4학년 수학', q: '두 직선이 만나서 이루는 각이 직각(90도)일 때, 두 직선은 서로 무엇이라고 할까요?', opts: ['평행', '수직', '예각', '대각선'], ans: 1, exp: '두 직선이 만나 직각을 이루면 서로 수직이라고 해요!' },
    { sub: '4학년 수학', q: '분모가 같은 분수의 덧셈 3/7 + 2/7의 결과는 무엇일까요?', opts: ['5/14', '5/7', '6/7', '1/7'], ans: 1, exp: '분모는 그대로 두고 분자끼리 더해 5/7이 돼요!' },
    { sub: '4학년 국어', q: '다음 중 ‘며칠’이 올바르게 쓰인 문장은?', opts: ['오늘이 몇일이지?', '방학이 며칠 남았을까?', '몇일 뒤에 개학이다.', '몇일 동안 눈이 왔다.'], ans: 1, exp: '날짜를 물을 때도 ‘며칠’로 적는 것이 올바른 맞춤법이에요!' },
    { sub: '4학년 과학', q: '자석의 같은 극(N극과 N극)끼리 가까이 대면 어떻게 될까요?', opts: ['서로 끌어당긴다', '서로 밀어낸다', '아무 변화가 없다', '녹아 버린다'], ans: 1, exp: '자석의 같은 극끼리는 밀어내고, 다른 극(N극과 S극)끼리는 끌어당겨요!' },
    { sub: '4학년 사회', q: '우리나라의 전통 가옥으로, 온돌과 마루가 있는 집을 무엇이라고 할까요?', opts: ['이글루', '한옥', '통나무집', '게르'], ans: 1, exp: '겨울에 따뜻한 온돌과 여름에 시원한 마루가 있는 우리나라 전통 집은 한옥이에요!' },
    { sub: '겨울 안전', q: '온라인에서 모르는 사람이 쪽지로 만나자고 할 때 올바른 행동은?', opts: ['호기심에 혼자 만나러 간다', '절대 만나지 않고 부모님께 바로 알린다', '집 주소를 알려 준다', '사진을 보내 준다'], ans: 1, exp: '온라인에서 알게 된 사람은 절대 오프라인에서 만나지 말고 부모님께 꼭 알려야 해요!' }
  ];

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
    if (revivesLeft <= 0) {
      finishGame(reasonTitle);
      return;
    }
    quizActive = true;
    pendingFailReason = reasonTitle;

    let pool = GRADE4_QUIZ.map((_, idx) => idx).filter((idx) => !usedQuizIdx.has(idx));
    if (pool.length === 0) {
      usedQuizIdx.clear();
      pool = GRADE4_QUIZ.map((_, idx) => idx);
    }
    const qIdx = pool[Math.floor(Math.random() * pool.length)];
    usedQuizIdx.add(qIdx);
    const quiz = GRADE4_QUIZ[qIdx];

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
    resetToIdle,
    getQuizBank: () => GRADE4_QUIZ
  };
})();
