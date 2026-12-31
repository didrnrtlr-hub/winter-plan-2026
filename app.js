// 2026학년도 4학년 겨울방학 실시간 계획서 웹앱 로직
(function () {
  'use strict';

  const LEGACY_STORAGE_KEY = 'sangtan_4th_winter_plan_2026_v1';
  const STORAGE_KEY = 'sangtan_4th_winter_plan_2026_v2';
  const DEFAULT_TEACHER_PIN = '0000';
  const CHANNEL_NAME = 'winter_plan_2026_sync';
  const DATA = window.WINTER_DATA;
  const SB = window.WINTER_SB || null;
  let cloudConnected = false;
  let realtimeTimer = null;

  const CHEER_STAMPS = [
    { id: 'star', icon: '🌟', label: '참 잘했어요!' },
    { id: 'snowman', icon: '☃️', label: '멋진 실천왕!' },
    { id: 'book', icon: '📚', label: '독서 박사님!' },
    { id: 'fire', icon: '🔥', label: '꾸준함 최고!' },
    { id: 'heart', icon: '💛', label: '선생님이 응원해!' },
    { id: 'party', icon: '🎉', label: '완벽해요!' }
  ];

  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;

  // 세션 상태
  let rootState = loadOrSeedRootState();
  let state = getActiveClass();
  let session = { role: null, studentId: null }; // role: 'student' | 'teacher' | null
  let selectedLoginStudentId = null;
  let activeCalendarMonth = '2027-01';

  // ---------- 유틸리티 ----------
  function nowIso() {
    return new Date().toISOString();
  }

  function todayLocalYmd() {
    const d = new Date();
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  function diffDaysFromToday(ymd) {
    // 오늘 날짜 - 대상 날짜 (일 단위). 0=오늘, 3=3일 전, 4=4일 전(기한 초과), 음수=미래
    const [ty, tm, td] = todayLocalYmd().split('-').map(Number);
    const [y, m, d] = String(ymd || '').split('-').map(Number);
    if (!y || !m || !d) return 0;
    const todayUtc = Date.UTC(ty, tm - 1, td);
    const targetUtc = Date.UTC(y, m - 1, d);
    return Math.floor((todayUtc - targetUtc) / 86400000);
  }

  function getHabitDatePolicy(dateKey, hasExistingLog) {
    const diff = diffDaysFromToday(dateKey);
    // 1) 해당 날짜로부터 3일이 지난 경우: 신규 작성 불가, 기존 기록 수정만 가능
    if (diff > 3) {
      if (hasExistingLog) {
        return { allowed: true, mode: 'edit_only', reason: '3일이 지난 날짜예요. 이미 쓴 기록의 수정만 가능합니다.' };
      }
      return { allowed: false, mode: 'expired', reason: '해당 날짜로부터 3일이 지나 새로 기록할 수 없어요. 매일 꾸준히 기록해 보아요!' };
    }
    // 2) 아직 오지 않은 미래 날짜는 지금부터 즉시 미리 체크 차단
    if (diff < 0 && !hasExistingLog) {
      return { allowed: false, mode: 'future', reason: '아직 오지 않은 날짜예요! 그날이 되면 실천하고 기록해 보아요 ❄️' };
    }
    return { allowed: true, mode: 'normal', reason: '' };
  }

  function sanitizeCsvCell(val) {
    const str = String(val ?? '');
    const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${safe.replace(/"/g, '""')}"`;
  }

  function formatDateTime(iso) {
    if (!iso) return '-';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${yyyy}.${mm}.${dd} ${hh}:${mi}`;
  }

  function formatShortDate(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    const el = document.getElementById('toastEl');
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => {
      el.hidden = true;
    }, 2600);
  }

  function generateDefaultPin(cls, studentNo) {
    const gradeMatch = String(cls?.grade || '4').match(/\d+/);
    const classMatch = String(cls?.className || '1').match(/\d+/);
    const g = gradeMatch ? gradeMatch[0] : '4';
    const c = classMatch ? classMatch[0] : '0';
    const n = String(studentNo || 1).padStart(2, '0');
    return `${g}${c}${n}`;
  }

  function createEmptyPlan() {
    return {
      commonTasks: { items: {}, createdAt: null, updatedAt: null, editCount: 0 },
      choiceTask: {
        type: '',
        detail: '',
        createdAt: null,
        updatedAt: null,
        editCount: 0,
        submission: { title: '', content: '', photoDataUrl: '', attachment: null, createdAt: null, updatedAt: null, editCount: 0 }
      },
      bucketList: { values: {}, promises: ['', '', ''], createdAt: null, updatedAt: null, editCount: 0 },
      readingLogs: [],
      habitLogs: {},
      safetyChecks: { items: {}, createdAt: null, updatedAt: null, editCount: 0 },
      safetyPledge: { signedName: '', createdAt: null, updatedAt: null, editCount: 0 },
      teacherCheers: [],
      timetable: { items: [], createdAt: null, updatedAt: null, editCount: 0 },
      game: { bestFloor: 0, playCount: 0, quizSolved: 0, lastPlayedAt: null, playsByDate: {}, quizTicketsByDate: {}, banUntil: null, banReason: '' }
    };
  }

  function normalizePlan(raw) {
    const base = createEmptyPlan();
    if (!raw || typeof raw !== 'object') return base;
    return {
      commonTasks: { ...base.commonTasks, ...(raw.commonTasks || {}), items: { ...((raw.commonTasks && raw.commonTasks.items) || {}) } },
      choiceTask: {
        ...base.choiceTask,
        ...(raw.choiceTask || {}),
        submission: { ...base.choiceTask.submission, ...((raw.choiceTask && raw.choiceTask.submission) || {}) }
      },
      bucketList: {
        ...base.bucketList,
        ...(raw.bucketList || {}),
        values: { ...((raw.bucketList && raw.bucketList.values) || {}) },
        promises: Array.isArray(raw.bucketList && raw.bucketList.promises) ? raw.bucketList.promises : ['', '', '']
      },
      readingLogs: Array.isArray(raw.readingLogs) ? raw.readingLogs : [],
      habitLogs: raw.habitLogs && typeof raw.habitLogs === 'object' ? raw.habitLogs : {},
      safetyChecks: { ...base.safetyChecks, ...(raw.safetyChecks || {}), items: { ...((raw.safetyChecks && raw.safetyChecks.items) || {}) } },
      safetyPledge: { ...base.safetyPledge, ...(raw.safetyPledge || {}) },
      teacherCheers: Array.isArray(raw.teacherCheers) ? raw.teacherCheers : [],
      timetable: {
        ...base.timetable,
        ...(raw.timetable || {}),
        items: Array.isArray(raw.timetable && raw.timetable.items) ? raw.timetable.items : []
      },
      game: {
        ...base.game,
        ...(raw.game || {}),
        playsByDate: { ...((raw.game && raw.game.playsByDate) || {}) },
        quizTicketsByDate: { ...((raw.game && raw.game.quizTicketsByDate) || {}) }
      }
    };
  }

  function isSameLocalDay(iso, ymd) {
    if (!iso) return false;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return false;
    const localYmd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    return localYmd === ymd;
  }

  function getGameBanInfo(st) {
    const g = st && st.plan && st.plan.game;
    if (!g || !g.banUntil) return { banned: false, untilIso: null, remainText: '', reason: '' };
    const untilMs = new Date(g.banUntil).getTime();
    const diffMs = untilMs - Date.now();
    if (Number.isNaN(untilMs) || diffMs <= 0) {
      return { banned: false, untilIso: null, remainText: '', reason: '' };
    }
    const totalMin = Math.ceil(diffMs / 60000);
    const days = Math.floor(totalMin / 1440);
    const hours = Math.floor((totalMin % 1440) / 60);
    const mins = totalMin % 60;
    const parts = [];
    if (days > 0) parts.push(`${days}일`);
    if (hours > 0) parts.push(`${hours}시간`);
    if (mins > 0 || parts.length === 0) parts.push(`${mins}분`);
    return {
      banned: true,
      untilIso: g.banUntil,
      remainText: parts.join(' '),
      reason: g.banReason || '독서록을 정성껏 다시 작성해 주세요!'
    };
  }

  function applyGamePenalty(st, hours, reasonText) {
    if (!st) return;
    if (!st.plan.game) st.plan.game = createEmptyPlan().game;
    if (hours <= 0) {
      st.plan.game.banUntil = null;
      st.plan.game.banReason = '';
      pushActivity(st, '게임제한', '수정', '선생님이 게임 이용 제한을 해제함');
    } else {
      const until = new Date(Date.now() + hours * 3600 * 1000).toISOString();
      st.plan.game.banUntil = until;
      st.plan.game.banReason = (reasonText || '').trim() || '독서록을 정성껏 다시 작성해 주세요!';
      pushActivity(st, '게임제한', '수정', `${hours}시간 게임 이용 제한 (${st.plan.game.banReason})`);
    }
    saveState();
    syncStudentToCloud(st);
  }

  function getTodayGameTicketInfo(st) {
    const today = todayLocalYmd();
    const p = st.plan || createEmptyPlan();
    const hasHabitToday = Object.entries(p.habitLogs || {}).some(
      ([dateKey, h]) => dateKey === today || isSameLocalDay(h && h.createdAt, today)
    );
    const hasReadingToday = (p.readingLogs || []).some(
      (r) => r.date === today || isSameLocalDay(r.createdAt, today)
    );
    const quizTicketsToday = Math.min(2, (p.game && p.game.quizTicketsByDate && p.game.quizTicketsByDate[today]) || 0);
    const earned = (hasHabitToday ? 2 : 0) + (hasReadingToday ? 2 : 0) + quizTicketsToday;
    const used = (p.game && p.game.playsByDate && p.game.playsByDate[today]) || 0;
    const remaining = Math.max(0, earned - used);
    return { today, hasHabitToday, hasReadingToday, quizTicketsToday, earned, used, remaining };
  }

  function setSyncPill(connected, label) {
    const pill = document.getElementById('syncStatusPill');
    if (!pill) return;
    pill.innerHTML = `<span class="sync-dot" style="background:${connected ? '#27AE60' : '#E67E22'};"></span>${escapeHtml(label)}`;
  }

  function syncStudentToCloud(st) {
    if (!cloudConnected || !SB || !st) return;
    SB.upsertStudent(rootState.activeClassId, st).catch((err) => {
      console.error('Supabase 학생 저장 오류:', err);
      showToast('⚠️ 클라우드 저장 중 오류가 발생했습니다. 인터넷 연결을 확인해 주세요.');
    });
  }

  function syncClassToCloud(cls) {
    if (!cloudConnected || !SB || !cls) return;
    SB.upsertClass(cls).catch((err) => {
      console.error('Supabase 반 정보 저장 오류:', err);
      showToast('⚠️ 반 정보 클라우드 저장에 실패했습니다.');
    });
  }

  async function loadActiveClassFromCloud(isRealtime = false) {
    if (!cloudConnected || !SB) return;
    const prevCheers = session.role === 'student' ? (getActiveStudent()?.plan?.teacherCheers?.length || 0) : 0;
    try {
      const { students, activityLogs } = await SB.fetchClassData(rootState.activeClassId);
      state.students = students.map((s) => ({ ...s, plan: normalizePlan(s.plan) }));
      state.activityLogs = activityLogs;
      rootState.classes[rootState.activeClassId] = state;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(rootState));
      } catch (e) {}

      renderClassSelectors();
      if (session.role === 'teacher') {
        renderTeacherDashboard();
        if (isRealtime) showToast('⚡ 새 학생 기록이 실시간 반영되었습니다!');
      } else if (session.role === 'student') {
        const st = getActiveStudent();
        if (st) {
          const nextCheers = (st.plan.teacherCheers || []).length;
          if (isRealtime) {
            // ★ 실시간 갱신 시 학생이 작성 중인 입력칸(버킷리스트·선택과제·시간표 등)을 절대 덮어쓰지 않고
            // 응원 도장과 우리 반 랭킹 카드만 안전하게 부분 갱신!
            renderStudentCheers(st);
            const rRank = document.getElementById('studentReadingRanking');
            if (rRank) rRank.innerHTML = buildRankingHtml('reading');
            const hRank = document.getElementById('studentHabitRanking');
            if (hRank) hRank.innerHTML = buildRankingHtml('habit');
            const gRank = document.getElementById('studentGameRanking');
            if (gRank) gRank.innerHTML = buildRankingHtml('game');
            renderGameBanUi(st);
            if (nextCheers > prevCheers) {
              showToast('💌 선생님께서 새 응원 도장을 보내주셨어요!');
            }
          } else {
            renderStudentWorkspace(st);
          }
        }
      } else {
        renderLoginStudents();
      }
    } catch (err) {
      console.error('Supabase 반 데이터 불러오기 오류:', err);
    }
  }

  function subscribeActiveClassCloud() {
    if (!cloudConnected || !SB) return;
    SB.subscribeClassRealtime(rootState.activeClassId, () => {
      clearTimeout(realtimeTimer);
      realtimeTimer = setTimeout(() => {
        loadActiveClassFromCloud(true);
      }, 350);
    });
  }

  async function bootstrapCloud() {
    if (!SB || !SB.isReady()) {
      cloudConnected = false;
      setSyncPill(false, '로컬 모드');
      return;
    }
    try {
      setSyncPill(false, '클라우드 연결 중...');
      const classes = await SB.fetchClasses();
      if (classes.length > 0) {
        const classMap = {};
        classes.forEach((c) => {
          classMap[c.id] = c;
        });
        const params = new URLSearchParams(window.location.search);
        const urlClass = params.get('class');
        const nextActiveId =
          (urlClass && classMap[urlClass] && urlClass) ||
          (classMap[rootState.activeClassId] && rootState.activeClassId) ||
          classes[0].id;
        rootState = { activeClassId: nextActiveId, classes: classMap };
        state = getActiveClass();
      }
      cloudConnected = true;
      setSyncPill(true, 'Supabase 실시간 연동');
      await loadActiveClassFromCloud(false);
      subscribeActiveClassCloud();
    } catch (err) {
      console.error('Supabase 초기 연결 실패(로컬 폴백):', err);
      cloudConnected = false;
      setSyncPill(false, '로컬 모드 (오프라인)');
    }
  }

  function touchMeta(obj) {
    const t = nowIso();
    const isEdit = Boolean(obj.createdAt);
    if (!obj.createdAt) {
      obj.createdAt = t;
      obj.updatedAt = t;
      obj.editCount = 0;
    } else {
      obj.updatedAt = t;
      obj.editCount = (obj.editCount || 0) + 1;
    }
    return isEdit ? '수정' : '최초 작성';
  }

  function renderTimestampBadge(meta) {
    if (!meta || !meta.createdAt) return '아직 기록 전';
    if (meta.editCount > 0 && meta.updatedAt !== meta.createdAt) {
      return `작성 ${formatDateTime(meta.createdAt)} · 수정 ${formatDateTime(meta.updatedAt)} (${meta.editCount}회)`;
    }
    return `작성 ${formatDateTime(meta.createdAt)}`;
  }

  function isEdited(meta) {
    return Boolean(meta && meta.editCount > 0 && meta.updatedAt && meta.updatedAt !== meta.createdAt);
  }

  // ---------- 멀티 학급(반) 데이터 관리 ----------
  function createEmptyClass(id, school, grade, className, teacherPin = DEFAULT_TEACHER_PIN) {
    return {
      id,
      school,
      grade,
      className,
      teacherPin,
      settings: { minReadingChars: 30 },
      students: [],
      activityLogs: []
    };
  }

  function buildSeededClass1() {
    const s1Plan = createEmptyPlan();
    s1Plan.commonTasks = {
      items: { ct1: true, ct2: true, ct3: false, ct4: true },
      createdAt: '2027-01-02T10:15:00+09:00',
      updatedAt: '2027-01-05T19:20:00+09:00',
      editCount: 1
    };
    s1Plan.choiceTask = {
      type: 'project',
      detail: '온작품읽기 - 꽃들에게 희망을 읽고 마인드맵 만들기',
      createdAt: '2027-01-02T10:20:00+09:00',
      updatedAt: '2027-01-02T10:20:00+09:00',
      editCount: 0
    };
    s1Plan.bucketList = {
      values: {
        b1: '물 한 잔 마시고 스트레칭',
        b2_num: '30',
        b2: '책 읽기',
        b3_num: '4',
        b3: '줄넘기 200번',
        b4: '영어 단어 외우기',
        b5: '오늘 감사한 일 1가지 쓰기',
        b6: '스스로 계획을 잘 지키는',
        b7_num: '3',
        b8: '가족과 함께 눈사람 만들기'
      },
      promises: ['스마트폰 하루 1시간만 사용하기', '자기 전에 내일 할 일 정리하기', '부모님께 먼저 인사하기'],
      createdAt: '2027-01-02T10:25:00+09:00',
      updatedAt: '2027-01-04T16:10:00+09:00',
      editCount: 1
    };
    s1Plan.readingLogs = [
      {
        id: 'r-seed-1',
        date: '2027-01-03',
        title: '꽃들에게 희망을',
        thought: '줄무늬 애벌레가 남들만 따라가지 않고 진짜 나비가 되는 과정이 감동적이었다. 나도 나만의 목표를 세우고 싶다.',
        createdAt: '2027-01-03T15:10:00+09:00',
        updatedAt: '2027-01-04T11:05:00+09:00',
        editCount: 1
      },
      {
        id: 'r-seed-2',
        date: '2027-01-06',
        title: '세종의 비밀일기(실록밖으로 나온)',
        thought: '세종대왕이 백성을 사랑해서 한글을 만든 이야기가 아주 흥미로웠다. 어려운 상황에서도 포기하지 않은 점이 존경스럽다.',
        createdAt: '2027-01-06T14:40:00+09:00',
        updatedAt: '2027-01-06T14:40:00+09:00',
        editCount: 0
      }
    ];
    s1Plan.habitLogs = {
      '2027-01-02': {
        completed: true,
        content: '독서 30분, 줄넘기 150번',
        createdAt: '2027-01-02T20:05:00+09:00',
        updatedAt: '2027-01-02T20:05:00+09:00',
        editCount: 0
      },
      '2027-01-03': {
        completed: true,
        content: '꽃들에게 희망을 완독, 스트레칭 20분',
        createdAt: '2027-01-03T19:40:00+09:00',
        updatedAt: '2027-01-04T09:12:00+09:00',
        editCount: 1
      },
      '2027-01-04': {
        completed: true,
        content: '수학 문제집 4쪽, 독서 40분',
        createdAt: '2027-01-04T20:15:00+09:00',
        updatedAt: '2027-01-04T20:15:00+09:00',
        editCount: 0
      }
    };
    s1Plan.safetyPledge = {
      signedName: '김서윤',
      createdAt: '2027-01-02T10:30:00+09:00',
      updatedAt: '2027-01-02T10:30:00+09:00',
      editCount: 0
    };
    s1Plan.teacherCheers = [
      {
        id: 'cheer-seed-1',
        stampId: 'book',
        icon: '📚',
        stampLabel: '독서 박사님!',
        message: '서윤아, 방학 시작부터 책도 2권이나 읽고 줄넘기까지 꾸준히 실천하는 모습이 정말 멋지구나! 선생님이 늘 응원해 😊',
        createdAt: '2027-01-06T16:00:00+09:00'
      }
    ];

    const s2Plan = createEmptyPlan();
    s2Plan.bucketList = {
      values: { b1: '이불 정리', b2_num: '20', b2: '수학 문제 풀기', b7_num: '2' },
      promises: ['일찍 자고 일찍 일어나기', '', ''],
      createdAt: '2027-01-03T11:00:00+09:00',
      updatedAt: '2027-01-03T11:00:00+09:00',
      editCount: 0
    };
    s2Plan.readingLogs = [
      {
        id: 'r-seed-3',
        date: '2027-01-05',
        title: '정승제의 수학 대모험 1-4',
        thought: '어렵게만 느껴졌던 수학 개념을 이야기로 읽으니까 훨씬 재미있고 이해가 잘 되었다. 2권도 꼭 읽어 보고 싶다.',
        createdAt: '2027-01-05T17:20:00+09:00',
        updatedAt: '2027-01-05T17:20:00+09:00',
        editCount: 0
      }
    ];
    s2Plan.habitLogs = {
      '2027-01-03': {
        completed: true,
        content: '독서 30분, 태권도 품새 연습',
        createdAt: '2027-01-03T18:30:00+09:00',
        updatedAt: '2027-01-03T18:30:00+09:00',
        editCount: 0
      },
      '2027-01-05': {
        completed: true,
        content: '수학 대모험 읽기, 줄넘기 100번',
        createdAt: '2027-01-05T19:00:00+09:00',
        updatedAt: '2027-01-05T19:00:00+09:00',
        editCount: 0
      }
    };

    const s3Plan = createEmptyPlan();
    s3Plan.habitLogs = {
      '2027-01-04': {
        completed: true,
        content: '방 청소하기, 영어 단어 10개 외우기',
        createdAt: '2027-01-04T18:00:00+09:00',
        updatedAt: '2027-01-04T18:00:00+09:00',
        editCount: 0
      }
    };

    return {
      id: '4-1',
      school: '상탄초등학교',
      grade: '4학년',
      className: '1반',
      teacherPin: DEFAULT_TEACHER_PIN,
      settings: { minReadingChars: 30 },
      students: [
        { id: 'st-1', no: 1, name: '김서윤', pin: '4101', plan: s1Plan },
        { id: 'st-2', no: 2, name: '이도현', pin: '4102', plan: s2Plan },
        { id: 'st-3', no: 3, name: '박지민', pin: '4103', plan: s3Plan },
        { id: 'st-4', no: 4, name: '최준서', pin: '4104', plan: createEmptyPlan() },
        { id: 'st-5', no: 5, name: '정수아', pin: '4105', plan: createEmptyPlan() },
        { id: 'st-6', no: 6, name: '한민재', pin: '4106', plan: createEmptyPlan() }
      ],
      activityLogs: [
        {
          id: 'log-4',
          studentId: 'st-1',
          studentLabel: '1번 김서윤',
          section: '독서기록',
          action: '최초 작성',
          summary: '「세종의 비밀일기(실록밖으로 나온)」 기록 추가',
          at: '2027-01-06T14:40:00+09:00'
        },
        {
          id: 'log-3',
          studentId: 'st-1',
          studentLabel: '1번 김서윤',
          section: '버킷리스트',
          action: '수정',
          summary: '버킷리스트·나와의 약속 내용 수정 (1회)',
          at: '2027-01-04T16:10:00+09:00'
        },
        {
          id: 'log-2',
          studentId: 'st-1',
          studentLabel: '1번 김서윤',
          section: '독서기록',
          action: '수정',
          summary: '「꽃들에게 희망을」 느낀 점 보완 (1회)',
          at: '2027-01-04T11:05:00+09:00'
        },
        {
          id: 'log-1',
          studentId: 'st-2',
          studentLabel: '2번 이도현',
          section: '습관달력',
          action: '최초 작성',
          summary: '1/3 실천 기록 (독서 30분, 태권도 품새 연습)',
          at: '2027-01-03T18:30:00+09:00'
        }
      ]
    };
  }

  function loadOrSeedRootState() {
    let root = null;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.classes && Object.keys(parsed.classes).length > 0) {
          root = parsed;
        }
      }
    } catch (e) {
      console.warn('저장소 읽기 오류:', e);
    }

    if (!root) {
      // 기존 v1 데이터가 있으면 4-1 반으로 자동 마이그레이션
      let class1 = buildSeededClass1();
      try {
        const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
        if (legacyRaw) {
          const legacy = JSON.parse(legacyRaw);
          if (legacy && Array.isArray(legacy.students)) {
            class1.students = legacy.students;
            class1.activityLogs = legacy.activityLogs || [];
            if (legacy.settings) class1.settings = legacy.settings;
          }
        }
      } catch (e) {
        console.warn('레거시 데이터 마이그레이션 무시:', e);
      }

      root = {
        activeClassId: '4-1',
        classes: {
          '4-1': class1,
          '4-2': createEmptyClass('4-2', '상탄초등학교', '4학년', '2반'),
          '4-3': createEmptyClass('4-3', '상탄초등학교', '4학년', '3반'),
          '4-4': createEmptyClass('4-4', '상탄초등학교', '4학년', '4반'),
          '4-5': createEmptyClass('4-5', '상탄초등학교', '4학년', '5반')
        }
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(root));
    }

    // 기존 샘플 학생이 기본값 '1234'로 남아 있으면 학번 PIN으로 자동 보정
    Object.values(root.classes).forEach((cls) => {
      (cls.students || []).forEach((st) => {
        if (/^st-[1-6]$/.test(st.id) && st.pin === '1234') {
          st.pin = generateDefaultPin(cls, st.no);
        }
      });
    });

    // URL ?class=4-2 파라미터 지원
    const params = new URLSearchParams(window.location.search);
    const urlClass = params.get('class');
    if (urlClass && root.classes[urlClass]) {
      root.activeClassId = urlClass;
    }
    if (!root.classes[root.activeClassId]) {
      root.activeClassId = Object.keys(root.classes)[0];
    }
    return root;
  }

  function getActiveClass() {
    return rootState.classes[rootState.activeClassId];
  }

  function getClassDisplayLabel(cls) {
    return `${cls.school} ${cls.grade} ${cls.className}`;
  }

  function saveState(broadcast = true) {
    rootState.classes[rootState.activeClassId] = state;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rootState));
    } catch (e) {
      console.error('저장 실패:', e);
      showToast('⚠️ 저장 공간이 부족하거나 저장에 실패했습니다. 불필요한 데이터를 정리하거나 Supabase 연동을 이용해 주세요.');
      return false;
    }
    if (broadcast && channel) {
      channel.postMessage({ type: 'STATE_UPDATED', classId: rootState.activeClassId, at: nowIso() });
    }
    return true;
  }

  function selectClass(classId) {
    if (!rootState.classes[classId]) return;
    rootState.activeClassId = classId;
    state = getActiveClass();
    session = { role: null, studentId: null };
    selectedLoginStudentId = null;
    document.getElementById('studentPinBox').hidden = true;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(rootState));
    } catch (e) {}
    const url = new URL(window.location.href);
    url.searchParams.set('class', classId);
    window.history.replaceState({}, '', url.toString());
    renderApp();
    if (cloudConnected) {
      loadActiveClassFromCloud(false);
      subscribeActiveClassCloud();
    }
    showToast(`${getClassDisplayLabel(state)}으로 전환했습니다.`);
  }

  function pushActivity(student, section, action, summary) {
    const entry = {
      id: 'log-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6),
      studentId: student.id,
      studentLabel: `${student.no}번 ${student.name}`,
      section,
      action,
      summary,
      at: nowIso()
    };
    state.activityLogs.unshift(entry);
    if (state.activityLogs.length > 100) {
      state.activityLogs = state.activityLogs.slice(0, 100);
    }
    if (cloudConnected && SB) {
      SB.insertActivityLog(rootState.activeClassId, entry).catch((err) => console.error('활동 로그 저장 오류:', err));
    }
  }

  function getActiveStudent() {
    return state.students.find((s) => s.id === session.studentId) || null;
  }

  function getStudentMetrics(student) {
    const p = student.plan;
    const bucketVals = Object.values(p.bucketList.values || {}).filter((v) => String(v || '').trim().length > 0).length;
    const bucketPct = Math.min(100, Math.round((bucketVals / 10) * 100));
    const readingCount = (p.readingLogs || []).length;
    const habitEntries = Object.values(p.habitLogs || {});
    const habitCount = habitEntries.filter((h) => h.completed).length;
    const safetyChecked = Object.values(p.safetyChecks.items || {}).filter(Boolean).length;
    const pledgeDone = Boolean(p.safetyPledge && p.safetyPledge.signedName);
    const choiceSub = p.choiceTask && p.choiceTask.submission;
    const choiceSubmitted = Boolean(choiceSub && (choiceSub.title || choiceSub.content || choiceSub.photoDataUrl || choiceSub.attachment));

    // 학생의 모든 기록에서 최초 작성일 / 최근 수정일 집계
    const timestamps = [];
    const collect = (m) => {
      if (m && m.createdAt) timestamps.push({ created: m.createdAt, updated: m.updatedAt || m.createdAt, edits: m.editCount || 0 });
    };
    collect(p.commonTasks);
    collect(p.choiceTask);
    collect(choiceSub);
    collect(p.timetable);
    collect(p.bucketList);
    collect(p.safetyChecks);
    collect(p.safetyPledge);
    (p.readingLogs || []).forEach(collect);
    habitEntries.forEach(collect);

    let firstAt = null;
    let lastAt = null;
    let totalEdits = 0;
    timestamps.forEach((t) => {
      if (!firstAt || t.created < firstAt) firstAt = t.created;
      if (!lastAt || t.updated > lastAt) lastAt = t.updated;
      totalEdits += t.edits;
    });

    return { bucketPct, readingCount, habitCount, safetyChecked, pledgeDone, choiceSubmitted, firstAt, lastAt, totalEdits };
  }

  // ---------- 우리 반 독서왕 · 성실왕 · 계단왕 1·2·3위 (동점자 전원 공동 순위 표시) ----------
  function computeTopRankings(type) {
    // type: 'reading' | 'habit' | 'game'
    const scored = state.students
      .map((st) => {
        if (type === 'reading') {
          return { st, score: (st.plan.readingLogs || []).length };
        }
        if (type === 'game') {
          return { st, score: (st.plan.game && st.plan.game.bestFloor) || 0 };
        }
        const habits = Object.values(st.plan.habitLogs || {}).filter((h) => h.completed);
        return { st, score: habits.length };
      })
      .filter((x) => x.score > 0);

    const groupMap = new Map();
    scored.forEach(({ st, score }) => {
      if (!groupMap.has(score)) groupMap.set(score, []);
      groupMap.get(score).push(st);
    });

    return Array.from(groupMap.entries())
      .sort((a, b) => b[0] - a[0])
      .slice(0, 3)
      .map(([score, students]) => ({
        score,
        students: students.sort((a, b) => a.no - b.no)
      }));
  }

  function buildRankingHtml(type) {
    const isReading = type === 'reading';
    const isGame = type === 'game';
    const topGroups = computeTopRankings(type);
    const medals = ['🥇', '🥈', '🥉'];
    const title = isReading
      ? `👑 현재 우리 반 독서왕 (${state.grade} ${state.className})`
      : isGame
      ? `☃️ 현재 우리 반 계단왕 (${state.grade} ${state.className})`
      : `🌟 현재 우리 반 성실왕 (${state.grade} ${state.className})`;
    const sub = isReading
      ? '독서 기록표 권수 TOP 3 (공동 수상)'
      : isGame
      ? '겨울 무한의 계단 최고 층수 TOP 3 (공동 수상)'
      : '습관 달력 ◯ 실천 일수 TOP 3 (공동 수상)';
    const unit = isReading ? '권' : isGame ? '층' : '일 실천';
    const emptyName = isReading ? '독서왕' : isGame ? '계단왕' : '성실왕';

    if (topGroups.length === 0) {
      return `
        <div class="ranking-head">
          <div class="ranking-title">${title}</div>
          <span class="ranking-sub">${sub}</span>
        </div>
        <div class="podium-empty">아직 기록이 없어요! 첫 번째 ${emptyName}에 도전해 보세요! ✨</div>
      `;
    }

    const cards = [0, 1, 2]
      .map((idx) => {
        const group = topGroups[idx];
        const rankNum = idx + 1;
        if (!group) {
          return `
            <div class="podium-item rank-${rankNum}" style="opacity:0.65;">
              <div class="podium-medal">${medals[idx]}</div>
              <div class="podium-rank-label">${rankNum}위</div>
              <div class="podium-name" style="color:#8C9AA6;">도전 중!</div>
              <span class="podium-score">-</span>
            </div>
          `;
        }

        const isTie = group.students.length > 1;
        const rankLabel = isTie ? `공동 ${rankNum}위 (${group.students.length}명)` : `${rankNum}위`;
        const namesHtml = isTie
          ? `<div class="podium-name-chips">${group.students
              .map((st) => `<span class="podium-chip">${st.no}번 ${escapeHtml(st.name)}</span>`)
              .join('')}</div>`
          : `<div class="podium-name">${group.students[0].no}번 ${escapeHtml(group.students[0].name)}</div>`;

        return `
          <div class="podium-item rank-${rankNum}">
            <div class="podium-medal">${medals[idx]}</div>
            <div class="podium-rank-label">${rankLabel}</div>
            ${namesHtml}
            <span class="podium-score">${group.score}${unit}</span>
          </div>
        `;
      })
      .join('');

    return `
      <div class="ranking-head">
        <div class="ranking-title">${title}</div>
        <span class="ranking-sub">${sub}</span>
      </div>
      <div class="podium-grid">${cards}</div>
    `;
  }

  function renderClassSelectors() {
    const optionsHtml = Object.values(rootState.classes)
      .map(
        (c) => `<option value="${escapeHtml(c.id)}" ${c.id === rootState.activeClassId ? 'selected' : ''}>${escapeHtml(c.school)} ${escapeHtml(c.grade)} ${escapeHtml(c.className)}</option>`
      )
      .join('');

    const topSelect = document.getElementById('classSelect');
    const loginSelect = document.getElementById('loginClassSelect');
    if (topSelect) topSelect.innerHTML = optionsHtml;
    if (loginSelect) loginSelect.innerHTML = optionsHtml;

    const label = getClassDisplayLabel(state);
    const subEl = document.getElementById('topbarClassSubtitle');
    if (subEl) subEl.textContent = `${label} 실시간 계획서`;
    const heroBadge = document.getElementById('heroClassBadge');
    if (heroBadge) heroBadge.textContent = `2026학년도 ${label} 겨울방학`;
    const teacherTitle = document.getElementById('teacherDashboardTitle');
    if (teacherTitle) teacherTitle.textContent = `${state.grade} ${state.className} 겨울방학 기록 모니터링`;
  }

  // ---------- 화면 전환 ----------
  function renderApp() {
    state = getActiveClass();
    renderClassSelectors();
    const loginView = document.getElementById('loginView');
    const studentView = document.getElementById('studentView');
    const teacherView = document.getElementById('teacherView');
    const sessionArea = document.getElementById('userSessionArea');
    const topClassWrap = document.getElementById('topbarClassSwitcherWrap');
    if (topClassWrap) topClassWrap.hidden = session.role === 'student';

    loginView.hidden = session.role !== null;
    studentView.hidden = session.role !== 'student';
    teacherView.hidden = session.role !== 'teacher';

    if (session.role === null) {
      sessionArea.innerHTML = '';
      renderLoginStudents();
    } else if (session.role === 'student') {
      const st = getActiveStudent();
      if (!st) {
        session = { role: null, studentId: null };
        renderApp();
        return;
      }
      sessionArea.innerHTML = `
        <span class="badge-soft">${st.no}번 ${escapeHtml(st.name)}</span>
        <button type="button" class="btn btn-outline btn-sm" id="logoutBtn">로그아웃</button>
      `;
      document.getElementById('logoutBtn').onclick = logout;
      renderStudentWorkspace(st);
    } else if (session.role === 'teacher') {
      sessionArea.innerHTML = `
        <span class="badge-soft" style="background:#F5DEC0;color:#7C4D1E;">👩‍🏫 담임 선생님</span>
        <button type="button" class="btn btn-outline btn-sm" id="logoutBtn">나가기</button>
      `;
      document.getElementById('logoutBtn').onclick = logout;
      renderTeacherDashboard();
    }
  }

  function logout() {
    session = { role: null, studentId: null };
    selectedLoginStudentId = null;
    document.getElementById('studentPinBox').hidden = true;
    document.getElementById('studentPinInput').value = '';
    document.getElementById('teacherPinInput').value = '';
    renderApp();
  }

  // ---------- 1. 로그인 화면 ----------
  function renderLoginStudents() {
    const grid = document.getElementById('loginStudentGrid');
    const sorted = [...state.students].sort((a, b) => a.no - b.no);
    if (sorted.length === 0) {
      grid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">아직 등록된 학생이 없습니다.<br>오른쪽 <b>선생님 현황판</b>에서 우리 반 학생 명단을 일괄 등록해 주세요!</div>`;
      return;
    }
    grid.innerHTML = sorted
      .map(
        (st) => `
      <button type="button" class="student-select-btn ${selectedLoginStudentId === st.id ? 'selected' : ''}" data-student-id="${st.id}">
        <span class="st-no">${st.no}번</span>
        <span class="st-name">${escapeHtml(st.name)}</span>
      </button>
    `
      )
      .join('');

    grid.querySelectorAll('.student-select-btn').forEach((btn) => {
      btn.onclick = () => {
        selectedLoginStudentId = btn.dataset.studentId;
        const st = state.students.find((s) => s.id === selectedLoginStudentId);
        document.getElementById('selectedStudentLabel').textContent = `${st.no}번 ${st.name}`;
        const helper = document.getElementById('studentPinHelper');
        if (helper) {
          const exPin = generateDefaultPin(state, st.no);
          helper.innerHTML = `💡 기본 비밀번호는 <b>자기 학번</b>입니다! (${escapeHtml(state.grade)} ${escapeHtml(state.className)} ${st.no}번 → <code>${exPin}</code>)`;
        }
        document.getElementById('studentPinBox').hidden = false;
        document.getElementById('studentPinError').hidden = true;
        document.getElementById('studentPinInput').value = '';
        document.getElementById('studentPinInput').focus();
        renderLoginStudents();
      };
    });
  }

  function handleStudentLogin() {
    const st = state.students.find((s) => s.id === selectedLoginStudentId);
    const pin = document.getElementById('studentPinInput').value.trim();
    const err = document.getElementById('studentPinError');
    if (!st) return;
    if (pin !== st.pin) {
      err.textContent = '비밀번호(PIN)가 일치하지 않아요. 다시 확인해 주세요!';
      err.hidden = false;
      return;
    }
    err.hidden = true;
    session = { role: 'student', studentId: st.id };
    showToast(`${st.name} 학생, 반가워요! 오늘도 멋진 겨울방학을 기록해 보자 ❄️`);
    renderApp();
  }

  function handleTeacherLogin() {
    const pin = document.getElementById('teacherPinInput').value.trim();
    const err = document.getElementById('teacherPinError');
    const expectedPin = state.teacherPin || DEFAULT_TEACHER_PIN;
    if (pin !== expectedPin) {
      err.textContent = `교사 비밀번호가 올바르지 않습니다. (기본: ${DEFAULT_TEACHER_PIN})`;
      err.hidden = false;
      return;
    }
    err.hidden = true;
    session = { role: 'teacher', studentId: null };
    renderApp();
  }

  // ---------- 2. 학생 워크스페이스 ----------
  function renderStudentWorkspace(st) {
    const m = getStudentMetrics(st);
    document.getElementById('studentAvatar').textContent = st.no;
    document.getElementById('activeStudentName').textContent = `${state.grade} ${state.className} ${st.no}번 ${st.name}`;
    document.getElementById('activeStudentLastSaved').textContent = m.lastAt
      ? `최근 기록: ${formatDateTime(m.lastAt)}`
      : '아직 기록 없음';
    document.getElementById('studentQuickStats').textContent =
      `버킷리스트 ${m.bucketPct}% · 독서 ${m.readingCount}권 · 습관 실천 ${m.habitCount}일 · 안전서약 ${m.pledgeDone ? '완료 ✅' : '미완료'}`;

    renderStudentCheers(st);
    renderTasksTab(st);
    renderTimetableTab(st);
    renderBucketTab(st);
    renderReadingTab(st);
    renderCalendarTab(st);
    renderSafetyTab(st);
    renderGameTab(st);
  }

  function renderGameBanUi(st) {
    const ban = getGameBanInfo(st);
    const banEl = document.getElementById('gameBanBanner');
    const startBtn = document.getElementById('gameStartBtn');
    const retryBtn = document.getElementById('gameRetryBtn');
    if (banEl) {
      if (ban.banned) {
        banEl.hidden = false;
        banEl.innerHTML = `
          <div class="ban-banner-title">🚫 선생님께서 계단 게임을 잠시 제한하셨어요!</div>
          <div style="font-size:13.5px;line-height:1.55;">
            <div><strong>사유:</strong> ${escapeHtml(ban.reason)}</div>
            <div><strong>해제 시각:</strong> ${formatDateTime(ban.untilIso)} <span class="ban-chip">남은 시간: ${ban.remainText}</span></div>
          </div>
        `;
        if (window.WINTER_STAIRS_GAME) window.WINTER_STAIRS_GAME.resetToIdle();
      } else {
        banEl.hidden = true;
        banEl.innerHTML = '';
      }
    }
    if (ban.banned) {
      if (startBtn) startBtn.textContent = `🚫 게임 제한 중 (${ban.remainText} 남음)`;
      if (retryBtn) retryBtn.textContent = `🚫 게임 제한 중 (${ban.remainText} 남음)`;
    }
  }

  function renderGameTab(st) {
    const rankEl = document.getElementById('studentGameRanking');
    if (rankEl) rankEl.innerHTML = buildRankingHtml('game');

    const ban = getGameBanInfo(st);
    const t = getTodayGameTicketInfo(st);
    const best = (st.plan.game && st.plan.game.bestFloor) || 0;
    const bestBadge = document.getElementById('gameMyBestBadge');
    if (bestBadge) bestBadge.textContent = `내 최고 기록: ${best}층`;

    const banner = document.getElementById('gameTicketBanner');
    if (banner) {
      banner.innerHTML = `
        <div>
          <strong>🎟️ 오늘의 보너스 게임 티켓 (하루 최대 6장)</strong>
          <div style="font-size:12.5px;color:#5B6B79;margin-top:2px;">
            습관 달력 ${t.hasHabitToday ? '완료 (+2장 ✅)' : '미완료 (+2장)'} ·
            독서록 ${t.hasReadingToday ? '완료 (+2장 ✅)' : '미완료 (+2장)'} ·
            4학년 퀴즈 <strong>${t.quizTicketsToday}/2장</strong>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <button type="button" class="btn ${t.quizTicketsToday >= 2 ? 'btn-outline' : 'btn-mint'} btn-sm" id="openTicketQuizBtn">
            ${t.quizTicketsToday >= 2 ? '✅ 퀴즈 티켓 2/2 완료' : `🧠 4학년 퀴즈로 티켓 얻기 (${t.quizTicketsToday}/2)`}
          </button>
          <span class="ticket-count-pill">남은 티켓: ${t.remaining}장</span>
        </div>
      `;
      const qBtn = document.getElementById('openTicketQuizBtn');
      if (qBtn) qBtn.onclick = openTicketQuizModal;
    }

    const startBtn = document.getElementById('gameStartBtn');
    const retryBtn = document.getElementById('gameRetryBtn');
    if (startBtn) {
      startBtn.textContent = t.remaining > 0 ? `🎟️ 티켓 1장으로 출발하기! (남은 ${t.remaining}장)` : '🔒 기록이나 퀴즈로 티켓을 얻어 보세요!';
    }
    if (retryBtn) {
      retryBtn.textContent = t.remaining > 0 ? `🔄 티켓으로 다시 도전하기 (남은 ${t.remaining}장)` : '🔒 오늘 남은 티켓이 없어요!';
    }
    renderGameBanUi(st);

    if (window.WINTER_STAIRS_GAME) {
      window.WINTER_STAIRS_GAME.init({
        canStart: () => {
          const cur = getActiveStudent();
          if (!cur) return false;
          const curBan = getGameBanInfo(cur);
          if (curBan.banned) {
            showToast(`🚫 게임 이용이 제한되어 있어요! (${curBan.remainText} 남음 — ${curBan.reason})`);
            renderGameBanUi(cur);
            return false;
          }
          const info = getTodayGameTicketInfo(cur);
          if (info.remaining <= 0) {
            showToast('🎟️ 습관 달력(+2장), 독서록(+2장), 또는 4학년 퀴즈(최대 2장)로 티켓을 얻어 보세요!');
            return false;
          }
          return true;
        },
        onConsumeTicket: () => {
          const cur = getActiveStudent();
          if (!cur) return;
          if (!cur.plan.game) cur.plan.game = { bestFloor: 0, playCount: 0, quizSolved: 0, lastPlayedAt: null, playsByDate: {} };
          if (!cur.plan.game.playsByDate) cur.plan.game.playsByDate = {};
          const today = todayLocalYmd();
          cur.plan.game.playsByDate[today] = (cur.plan.game.playsByDate[today] || 0) + 1;
          saveState();
          syncStudentToCloud(cur);
          renderGameTab(cur);
        },
        onFinish: ({ floor, quizSolved }) => {
          const cur = getActiveStudent();
          if (!cur) return;
          if (!cur.plan.game) cur.plan.game = { bestFloor: 0, playCount: 0, quizSolved: 0, lastPlayedAt: null, playsByDate: {} };
          const prevBest = cur.plan.game.bestFloor || 0;
          const isNewBest = floor > prevBest;
          if (isNewBest) cur.plan.game.bestFloor = floor;
          cur.plan.game.playCount = (cur.plan.game.playCount || 0) + 1;
          cur.plan.game.quizSolved = (cur.plan.game.quizSolved || 0) + (quizSolved || 0);
          cur.plan.game.lastPlayedAt = nowIso();
          pushActivity(
            cur,
            '계단게임',
            isNewBest ? '최초 작성' : '수정',
            `겨울 무한의 계단 ${floor}층 달성${isNewBest ? ' (신기록! 🎉)' : ''}${quizSolved > 0 ? ` · 교과퀴즈 ${quizSolved}문제 정답` : ''}`
          );
          saveState();
          syncStudentToCloud(cur);
          renderGameTab(cur);
          if (isNewBest) showToast(`🎉 신기록 ${floor}층 달성! 우리 반 계단왕 랭킹에 반영되었어요!`);
        }
      });
    }
  }

  function openTicketQuizModal() {
    const st = getActiveStudent();
    if (!st) return;
    const curBan = getGameBanInfo(st);
    if (curBan.banned) {
      showToast(`🚫 게임 이용이 제한되어 있어요! (${curBan.remainText} 남음 — ${curBan.reason})`);
      renderGameBanUi(st);
      return;
    }
    const info = getTodayGameTicketInfo(st);
    if (info.quizTicketsToday >= 2) {
      showToast('오늘 퀴즈로 얻을 수 있는 티켓 2장을 모두 받았어요! 내일 다시 도전해요 😊');
      return;
    }

    if (!window.WINTER_QUIZ || typeof window.WINTER_QUIZ.drawSet !== 'function') return;

    // 100문제 중복 방지 덱 + 동적 수학 문제에서 5문제 추출
    const shuffled = window.WINTER_QUIZ.drawSet(5);
    let idx = 0;
    let correctCount = 0;
    const bodyEl = document.getElementById('ticketQuizBody');

    function renderStep() {
      if (idx >= 5) {
        const passed = correctCount >= 3;
        if (passed) {
          if (!st.plan.game) st.plan.game = { bestFloor: 0, playCount: 0, quizSolved: 0, lastPlayedAt: null, playsByDate: {}, quizTicketsByDate: {} };
          if (!st.plan.game.quizTicketsByDate) st.plan.game.quizTicketsByDate = {};
          const today = todayLocalYmd();
          const curCnt = st.plan.game.quizTicketsByDate[today] || 0;
          if (curCnt < 2) {
            st.plan.game.quizTicketsByDate[today] = curCnt + 1;
          }
          st.plan.game.quizSolved = (st.plan.game.quizSolved || 0) + correctCount;
          pushActivity(st, '퀴즈티켓', '최초 작성', `4학년 퀴즈 5문제 중 ${correctCount}개 정답 → 게임 티켓 +1장 획득!`);
          saveState();
          syncStudentToCloud(st);
          renderGameTab(st);
        }

        const updatedInfo = getTodayGameTicketInfo(st);
        bodyEl.innerHTML = `
          <div style="text-align:center;padding:10px 4px;">
            <div style="font-size:44px;margin-bottom:6px;">${passed ? '🎉' : '💪'}</div>
            <h4 style="font-family:'Jua',sans-serif;font-size:22px;color:${passed ? '#2E7D6B' : '#C85A5A'};margin-bottom:6px;">
              ${passed ? '축하해요! 티켓 +1장 획득!' : '아쉬워요! 조금만 더 힘내 볼까요?'}
            </h4>
            <p style="font-size:14.5px;margin-bottom:14px;">
              5문제 중 <strong>${correctCount}문제</strong>를 맞췄어요! (3문제 이상 정답 시 티켓 +1장)
            </p>
            <div class="badge-soft" style="margin-bottom:16px;">오늘 퀴즈 티켓: ${updatedInfo.quizTicketsToday} / 2장 · 남은 총 티켓: ${updatedInfo.remaining}장</div>
            <div style="display:flex;gap:8px;justify-content:center;">
              ${updatedInfo.quizTicketsToday < 2 ? `<button type="button" class="btn btn-mint" id="retryTicketQuizBtn">🔄 새 5문제 다시 도전</button>` : ''}
              <button type="button" class="btn btn-primary" id="closeTicketQuizDoneBtn">확인</button>
            </div>
          </div>
        `;
        const retryBtn = document.getElementById('retryTicketQuizBtn');
        if (retryBtn) retryBtn.onclick = openTicketQuizModal;
        document.getElementById('closeTicketQuizDoneBtn').onclick = () => closeModal('ticketQuizModal');
        return;
      }

      const q = shuffled[idx];
      bodyEl.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <span class="quiz-subject-badge" style="margin-bottom:0;">${escapeHtml(q.sub)}</span>
          <span style="font-size:12.5px;font-weight:700;color:#5B6B79;">문제 ${idx + 1} / 5 · 현재 정답 ${correctCount}개</span>
        </div>
        <div class="quiz-question">${escapeHtml(q.q)}</div>
        <div class="quiz-options" id="ticketQuizOpts">
          ${q.opts.map((o, i) => `<button type="button" class="quiz-opt-btn" data-topt="${i}">${i + 1}. ${escapeHtml(o)}</button>`).join('')}
        </div>
        <div class="quiz-feedback" id="ticketQuizFb" hidden></div>
        <div style="margin-top:12px;text-align:right;">
          <button type="button" class="btn btn-primary btn-sm" id="ticketQuizNextBtn" hidden>${idx === 4 ? '결과 보기' : '다음 문제 →'}</button>
        </div>
      `;

      let answered = false;
      bodyEl.querySelectorAll('[data-topt]').forEach((btn) => {
        btn.onclick = () => {
          if (answered) return;
          answered = true;
          const pick = parseInt(btn.dataset.topt, 10);
          const ok = pick === q.ans;
          if (ok) correctCount++;

          bodyEl.querySelectorAll('[data-topt]').forEach((b, i) => {
            b.disabled = true;
            if (i === q.ans) b.classList.add('correct');
            else if (i === pick && !ok) b.classList.add('wrong');
          });

          const fb = document.getElementById('ticketQuizFb');
          fb.hidden = false;
          fb.className = `quiz-feedback ${ok ? 'ok' : 'fail'}`;
          fb.textContent = ok ? `✅ 정답이에요! ${q.exp}` : `❌ 아쉬워요! 정답은 ${q.ans + 1}번이에요. (${q.exp})`;
          document.getElementById('ticketQuizNextBtn').hidden = false;
        };
      });

      document.getElementById('ticketQuizNextBtn').onclick = () => {
        idx++;
        renderStep();
      };
    }

    renderStep();
    document.getElementById('ticketQuizModal').hidden = false;
  }

  function renderStudentCheers(st) {
    const wrap = document.getElementById('studentCheerBanner');
    const cheers = st.plan.teacherCheers || [];
    if (cheers.length === 0) {
      wrap.hidden = true;
      return;
    }
    wrap.hidden = false;
    wrap.innerHTML = `
      <div class="cheer-banner-head">
        <div class="cheer-banner-title">💌 선생님이 보내주신 응원 도장 (${cheers.length})</div>
      </div>
      <div class="cheer-list">
        ${cheers
          .map(
            (c) => `
          <div class="cheer-card">
            <span class="cheer-stamp-badge">${escapeHtml(c.icon)} ${escapeHtml(c.stampLabel)}</span>
            <div class="cheer-msg-wrap">
              <div class="cheer-msg-text">${escapeHtml(c.message || '멋진 겨울방학 응원해요!')}</div>
              <div class="cheer-msg-time">${formatDateTime(c.createdAt)}</div>
            </div>
          </div>
        `
          )
          .join('')}
      </div>
    `;
  }

  function renderTasksTab(st) {
    const p = st.plan;
    const commonWrap = document.getElementById('commonTasksContainer');
    commonWrap.innerHTML = DATA.commonTasks
      .map(
        (t) => `
      <label class="check-row">
        <input type="checkbox" data-common-id="${t.id}" ${p.commonTasks.items[t.id] ? 'checked' : ''}>
        <span>${escapeHtml(t.label)}</span>
      </label>
    `
      )
      .join('');

    const ctStamp = document.getElementById('commonTaskTimestamp');
    ctStamp.textContent = renderTimestampBadge(p.commonTasks);
    ctStamp.className = 'timestamp-tag' + (isEdited(p.commonTasks) ? ' edited' : '');

    commonWrap.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      cb.onchange = () => {
        p.commonTasks.items[cb.dataset.commonId] = cb.checked;
        const action = touchMeta(p.commonTasks);
        const doneCnt = Object.values(p.commonTasks.items).filter(Boolean).length;
        pushActivity(st, '공통과제', action, `공통 과제 ${doneCnt}/4 체크`);
        saveState();
        syncStudentToCloud(st);
        renderStudentWorkspace(st);
        showToast('공통 과제 체크가 저장되었어요!');
      };
    });

    const choiceWrap = document.getElementById('choiceTasksContainer');
    choiceWrap.innerHTML = DATA.choiceTasks
      .map(
        (c) => `
      <label class="check-row" style="margin-bottom:8px;">
        <input type="radio" name="choiceTaskType" value="${c.id}" ${p.choiceTask.type === c.id ? 'checked' : ''}>
        <div>
          <strong>${escapeHtml(c.title)}</strong>
          <div style="font-size:12.5px;color:#5B6B79;margin-top:2px;">${escapeHtml(c.desc)}</div>
        </div>
      </label>
    `
      )
      .join('');

    document.getElementById('choiceProjectDetail').value = p.choiceTask.detail || '';
    const chStamp = document.getElementById('choiceTaskTimestamp');
    chStamp.textContent = renderTimestampBadge(p.choiceTask);
    chStamp.className = 'timestamp-tag' + (isEdited(p.choiceTask) ? ' edited' : '');

    // 선택 과제 제출 영역 렌더링
    const sub = (p.choiceTask && p.choiceTask.submission) || { title: '', content: '', photoDataUrl: '' };
    document.getElementById('choiceSubmitTitle').value = sub.title || '';
    document.getElementById('choiceSubmitContent').value = sub.content || '';
    const subStamp = document.getElementById('choiceSubmitTimestamp');
    const isSubmitted = Boolean(sub.createdAt || sub.title || sub.content || sub.photoDataUrl || sub.attachment);
    subStamp.textContent = sub.createdAt ? `✅ 제출 완료 · ${renderTimestampBadge(sub)}` : '미제출';
    subStamp.className = 'timestamp-tag' + (isEdited(sub) ? ' edited' : '');
    const cancelBtn = document.getElementById('cancelChoiceSubmitBtn');
    if (cancelBtn) cancelBtn.hidden = !isSubmitted;

    pendingChoicePhotoDataUrl = sub.photoDataUrl || '';
    updateChoicePhotoPreview(pendingChoicePhotoDataUrl);
    pendingChoiceAttachment = sub.attachment || null;
    updateChoiceFilePreview(pendingChoiceAttachment);
  }

  let pendingChoicePhotoDataUrl = '';
  let pendingChoiceAttachment = null;

  function formatFileSize(bytes) {
    if (!bytes) return '';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))}KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  }

  function updateChoiceFilePreview(att) {
    const box = document.getElementById('choiceFileInfoBox');
    const rmBtn = document.getElementById('removeChoiceFileBtn');
    if (att && att.url) {
      box.hidden = false;
      rmBtn.hidden = false;
      box.innerHTML = `<span class="badge-soft" style="background:#FFF;border:1px solid #C5DFF0;">📄 ${escapeHtml(att.name)} (${formatFileSize(att.size)})</span> <a href="${escapeHtml(att.url)}" target="_blank" rel="noopener" style="font-weight:700;color:#254E70;margin-left:6px;">다운로드</a>`;
    } else {
      box.hidden = true;
      box.innerHTML = '';
      rmBtn.hidden = true;
    }
  }

  async function handleChoiceDocFileSelect(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('파일 크기는 최대 5MB까지 올릴 수 있어요! (용량이 큰 파일은 PDF로 줄여서 올려 주세요)');
      event.target.value = '';
      return;
    }
    const st = getActiveStudent();
    if (!st) return;
    if (!cloudConnected || !SB || typeof SB.uploadChoiceFile !== 'function') {
      showToast('⚠️ 문서 파일 업로드는 인터넷(Supabase) 연결 상태에서 이용할 수 있어요.');
      event.target.value = '';
      return;
    }
    try {
      showToast('📤 파일을 올리는 중입니다...');
      const oldPath = pendingChoiceAttachment && pendingChoiceAttachment.path;
      const uploaded = await SB.uploadChoiceFile(rootState.activeClassId, st.id, file);
      if (oldPath && oldPath !== uploaded.path && typeof SB.deleteChoiceFile === 'function') {
        SB.deleteChoiceFile(oldPath).catch(() => {});
      }
      pendingChoiceAttachment = uploaded;
      updateChoiceFilePreview(uploaded);
      showToast(`📄 「${file.name}」 업로드 완료! 아래 ‘제출 저장하기’를 눌러 주세요.`);
    } catch (err) {
      console.error('문서 파일 업로드 오류:', err);
      showToast('⚠️ 파일 업로드에 실패했습니다. 잠시 후 다시 시도해 주세요.');
      event.target.value = '';
    }
  }

  function updateChoicePhotoPreview(dataUrl) {
    const wrap = document.getElementById('choicePhotoPreviewWrap');
    const img = document.getElementById('choicePhotoPreview');
    const rmBtn = document.getElementById('removeChoicePhotoBtn');
    if (dataUrl) {
      img.src = dataUrl;
      wrap.hidden = false;
      rmBtn.hidden = false;
    } else {
      img.removeAttribute('src');
      wrap.hidden = true;
      rmBtn.hidden = true;
    }
  }

  function handleChoicePhotoSelect(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('이미지 파일(사진/그림)만 첨부할 수 있어요!');
      event.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        // 최대 800px · JPEG 0.72로 자동 압축 (약 50~90KB)
        const maxDim = 800;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w >= h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        const cctx = cv.getContext('2d');
        cctx.fillStyle = '#FFFFFF';
        cctx.fillRect(0, 0, w, h);
        cctx.drawImage(img, 0, 0, w, h);
        pendingChoicePhotoDataUrl = cv.toDataURL('image/jpeg', 0.72);
        updateChoicePhotoPreview(pendingChoicePhotoDataUrl);
        showToast('사진을 가볍게 압축해 첨부했어요! 아래 ‘제출 저장하기’를 눌러 완료해 주세요 📷');
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  }

  function submitChoiceWork() {
    const st = getActiveStudent();
    if (!st) return;
    const checked = document.querySelector('input[name="choiceTaskType"]:checked');
    const detail = document.getElementById('choiceProjectDetail').value.trim();
    const title = document.getElementById('choiceSubmitTitle').value.trim();
    const content = document.getElementById('choiceSubmitContent').value.trim();

    if (!title && !content && !pendingChoicePhotoDataUrl && !pendingChoiceAttachment) {
      showToast('제출 제목이나 내용, 사진, 또는 파일을 입력해 주세요!');
      return;
    }
    if (checked) st.plan.choiceTask.type = checked.value;
    if (detail) st.plan.choiceTask.detail = detail;
    if (!st.plan.choiceTask.submission) {
      st.plan.choiceTask.submission = { title: '', content: '', photoDataUrl: '', attachment: null, createdAt: null, updatedAt: null, editCount: 0 };
    }
    const sub = st.plan.choiceTask.submission;
    sub.title = title;
    sub.content = content;
    sub.photoDataUrl = pendingChoicePhotoDataUrl;
    sub.attachment = pendingChoiceAttachment;
    const action = touchMeta(sub);

    const extras = [];
    if (pendingChoicePhotoDataUrl) extras.push('사진 📷');
    if (pendingChoiceAttachment) extras.push(`파일 📎 ${pendingChoiceAttachment.name}`);
    pushActivity(st, '선택과제제출', action, `「${title || '선택 과제'}」 제출${extras.length ? ` (${extras.join(', ')})` : ''}`);
    saveState();
    syncStudentToCloud(st);
    renderStudentWorkspace(st);
    showToast(`선택 과제가 ${action === '수정' ? '수정 저장' : '제출'}되었어요! 🎉`);
  }

  function cancelChoiceSubmission() {
    const st = getActiveStudent();
    if (!st) return;
    if (!confirm('제출한 선택 과제(제목·내용·사진·첨부 파일)를 모두 삭제하고 미제출 상태로 되돌릴까요?')) {
      return;
    }
    const oldPath =
      (st.plan.choiceTask && st.plan.choiceTask.submission && st.plan.choiceTask.submission.attachment && st.plan.choiceTask.submission.attachment.path) ||
      (pendingChoiceAttachment && pendingChoiceAttachment.path);
    if (oldPath && cloudConnected && SB && typeof SB.deleteChoiceFile === 'function') {
      SB.deleteChoiceFile(oldPath).catch(() => {});
    }
    st.plan.choiceTask.submission = {
      title: '',
      content: '',
      photoDataUrl: '',
      attachment: null,
      createdAt: null,
      updatedAt: null,
      editCount: 0
    };
    pendingChoicePhotoDataUrl = '';
    pendingChoiceAttachment = null;
    document.getElementById('choiceSubmitPhotoInput').value = '';
    document.getElementById('choiceSubmitFileInput').value = '';
    pushActivity(st, '선택과제제출', '수정', '선택 과제 제출 취소 (미제출 상태로 되돌림)');
    saveState();
    syncStudentToCloud(st);
    renderStudentWorkspace(st);
    showToast('선택 과제 제출을 취소하고 미제출 상태로 되돌렸어요.');
  }

  function saveChoiceTask() {
    const st = getActiveStudent();
    if (!st) return;
    const checked = document.querySelector('input[name="choiceTaskType"]:checked');
    const detail = document.getElementById('choiceProjectDetail').value.trim();
    if (!checked) {
      showToast('선택 과제 두 가지 중 하나를 먼저 골라 주세요!');
      return;
    }
    st.plan.choiceTask.type = checked.value;
    st.plan.choiceTask.detail = detail;
    const action = touchMeta(st.plan.choiceTask);
    const title = DATA.choiceTasks.find((c) => c.id === checked.value)?.title || '';
    pushActivity(st, '선택과제', action, `${title}${detail ? ` (${detail})` : ''}`);
    saveState();
    syncStudentToCloud(st);
    renderStudentWorkspace(st);
    showToast('선택 과제가 저장되었어요! ✨');
  }

  // ---------- 1-2. 방학 하루 시간표 (24시간 원형 생활계획표) ----------
  let ttSelectedColor = '#2EB7D8';
  let ttControlsInitialized = false;

  function initTimetableControls() {
    if (ttControlsInitialized || !window.WINTER_TIMETABLE) return;
    ttControlsInitialized = true;
    const TT = window.WINTER_TIMETABLE;

    const startSel = document.getElementById('ttStartSelect');
    const endSel = document.getElementById('ttEndSelect');
    if (startSel) startSel.innerHTML = TT.buildTimeOptionsHtml('09:00');
    if (endSel) endSel.innerHTML = TT.buildTimeOptionsHtml('10:00');

    const presetWrap = document.getElementById('timetablePresets');
    if (presetWrap) {
      presetWrap.innerHTML = TT.QUICK_PRESETS.map(
        (p) => `<button type="button" class="tt-preset-chip" style="background:${p.color};" data-tt-label="${escapeHtml(p.label)}" data-tt-color="${p.color}">${escapeHtml(p.label)}</button>`
      ).join('');
      presetWrap.querySelectorAll('.tt-preset-chip').forEach((btn) => {
        btn.onclick = () => {
          document.getElementById('ttLabelInput').value = btn.dataset.ttLabel;
          ttSelectedColor = btn.dataset.ttColor;
          renderPaletteSwatches();
        };
      });
    }

    renderPaletteSwatches();
  }

  function renderPaletteSwatches() {
    const TT = window.WINTER_TIMETABLE;
    const wrap = document.getElementById('ttColorPalette');
    if (!wrap || !TT) return;
    wrap.innerHTML = TT.PALETTE.map(
      (hex) => `<button type="button" class="tt-swatch ${hex.toLowerCase() === ttSelectedColor.toLowerCase() ? 'selected' : ''}" style="background:${hex};" data-tt-hex="${hex}" aria-label="색상 선택"></button>`
    ).join('');
    wrap.querySelectorAll('.tt-swatch').forEach((btn) => {
      btn.onclick = () => {
        ttSelectedColor = btn.dataset.ttHex;
        renderPaletteSwatches();
      };
    });
  }

  function renderTimetableTab(st) {
    const TT = window.WINTER_TIMETABLE;
    if (!TT) return;
    initTimetableControls();

    const tt = st.plan.timetable || { items: [], createdAt: null, updatedAt: null, editCount: 0 };
    const items = [...(tt.items || [])].sort((a, b) => a.start.localeCompare(b.start));

    const stampEl = document.getElementById('timetableTimestamp');
    if (stampEl) {
      stampEl.textContent = renderTimestampBadge(tt);
      stampEl.className = 'timestamp-tag' + (isEdited(tt) ? ' edited' : '');
    }

    const svgWrap = document.getElementById('timetableSvgWrap');
    if (svgWrap) svgWrap.innerHTML = TT.buildTimetableSvg(items, 360);

    const legendWrap = document.getElementById('timetableLegend');
    if (legendWrap) {
      if (items.length === 0) {
        legendWrap.innerHTML = `<div style="grid-column:1/-1;text-align:center;color:#7B8A97;">아직 넣은 활동이 없어요. 오른쪽에서 활동을 추가해 보세요!</div>`;
      } else {
        legendWrap.innerHTML = items
          .map(
            (it) => `<div class="tt-legend-item"><span class="tt-color-dot" style="background:${escapeHtml(it.color)};"></span><span>${escapeHtml(it.label)}</span></div>`
          )
          .join('');
      }
    }

    // 하루 균형 점검 바
    const bal = TT.computeBalance(items);
    const balWrap = document.getElementById('timetableBalanceBars');
    if (balWrap) {
      const rows = [
        { label: '공부·독서', mins: bal.study, color: '#2EB7D8' },
        { label: '운동·놀이', mins: bal.play, color: '#2EC496' },
        { label: '잠자기', mins: bal.sleep, color: '#6979D9' },
        { label: '식사·생활', mins: bal.life, color: '#F99D5C' }
      ];
      balWrap.innerHTML = rows
        .map((r) => {
          const pct = Math.min(100, Math.round((r.mins / 720) * 100));
          return `
            <div class="balance-row">
              <span>${r.label}</span>
              <div class="balance-track"><div class="balance-fill" style="width:${pct}%;background:${r.color};"></div></div>
              <span style="text-align:right;color:#5B6B79;">${TT.formatHours(r.mins)}</span>
            </div>
          `;
        })
        .join('');
    }

    // 내가 넣은 활동 목록
    const listWrap = document.getElementById('ttItemList');
    if (listWrap) {
      if (items.length === 0) {
        listWrap.innerHTML = `<div class="empty-state" style="padding:14px;">오른쪽 위 ‘빠른 선택’을 눌러 첫 활동을 넣어 보세요!</div>`;
      } else {
        listWrap.innerHTML = items
          .map((it) => {
            const over = TT.isOvernight(it.start, it.end) ? ' (익일)' : '';
            return `
              <div class="tt-item-row">
                <div class="tt-item-left">
                  <span class="tt-color-dot" style="background:${escapeHtml(it.color)};"></span>
                  <span style="color:#5B6B79;font-weight:600;white-space:nowrap;">${escapeHtml(it.start)} → ${escapeHtml(it.end)}${over}</span>
                  <strong style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${escapeHtml(it.label)}</strong>
                </div>
                <button type="button" class="tt-del-btn" data-tt-del="${escapeHtml(it.id)}" aria-label="삭제">✕</button>
              </div>
            `;
          })
          .join('');

        listWrap.querySelectorAll('[data-tt-del]').forEach((btn) => {
          btn.onclick = () => {
            st.plan.timetable.items = (st.plan.timetable.items || []).filter((x) => x.id !== btn.dataset.ttDel);
            const action = touchMeta(st.plan.timetable);
            pushActivity(st, '하루시간표', action, '하루 시간표 활동 삭제');
            saveState();
            syncStudentToCloud(st);
            renderTimetableTab(st);
            showToast('활동을 삭제했어요.');
          };
        });
      }
    }
  }

  function addTimetableItem() {
    const st = getActiveStudent();
    const TT = window.WINTER_TIMETABLE;
    if (!st || !TT) return;
    const start = document.getElementById('ttStartSelect').value;
    const end = document.getElementById('ttEndSelect').value;
    const label = document.getElementById('ttLabelInput').value.trim();

    if (!label) {
      showToast('활동 이름을 입력하거나 빠른 선택 버튼을 눌러 주세요!');
      document.getElementById('ttLabelInput').focus();
      return;
    }
    if (start === end) {
      showToast('시작 시간과 끝나는 시간을 다르게 골라 주세요!');
      return;
    }

    if (!st.plan.timetable) st.plan.timetable = { items: [], createdAt: null, updatedAt: null, editCount: 0 };
    st.plan.timetable.items.push({
      id: 'tt-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
      start,
      end,
      label,
      color: ttSelectedColor,
      cat: TT.classifyCategory(label)
    });

    const action = touchMeta(st.plan.timetable);
    pushActivity(st, '하루시간표', action, `${start}~${end} ${label}`);
    saveState();
    syncStudentToCloud(st);

    // 다음 입력 편의를 위해 시작 시간을 방금 끝난 시간으로 자동 이동
    document.getElementById('ttStartSelect').value = end;
    document.getElementById('ttLabelInput').value = '';
    renderTimetableTab(st);
    showToast(`「${label}」 활동을 시간표에 쏙 넣었어요! 🕒`);
  }

  function clearAllTimetableItems() {
    const st = getActiveStudent();
    if (!st) return;
    const count = (st.plan.timetable && st.plan.timetable.items && st.plan.timetable.items.length) || 0;
    if (count === 0) return;
    if (!confirm('내가 넣은 하루 시간표 활동을 모두 지우고 새로 짤까요?')) return;
    st.plan.timetable.items = [];
    touchMeta(st.plan.timetable);
    pushActivity(st, '하루시간표', '수정', '하루 시간표 초기화');
    saveState();
    syncStudentToCloud(st);
    renderTimetableTab(st);
    showToast('하루 시간표를 모두 비웠어요.');
  }

  function renderBucketTab(st) {
    const bl = st.plan.bucketList;
    const bStamp = document.getElementById('bucketTimestamp');
    bStamp.textContent = renderTimestampBadge(bl);
    bStamp.className = 'timestamp-tag' + (isEdited(bl) ? ' edited' : '');

    const bWrap = document.getElementById('bucketFormContainer');
    bWrap.innerHTML = DATA.bucketPrompts
      .map((item, idx) => {
        const val = escapeHtml(bl.values[item.id] || '');
        const numVal = escapeHtml(bl.values[item.id + '_num'] || '');
        if (item.onlyNum) {
          return `
            <div class="bucket-row">
              <span class="bucket-num">${idx + 1}</span>
              <span>${item.prefix}</span>
              <input type="number" min="1" class="inline-num" data-bucket-key="${item.id}_num" value="${numVal}" placeholder="${item.numPlaceholder}">
              <span>${item.suffix}</span>
            </div>
          `;
        }
        if (item.hasNum) {
          return `
            <div class="bucket-row">
              <span class="bucket-num">${idx + 1}</span>
              <span>${item.prefix}</span>
              <input type="number" min="1" class="inline-num" data-bucket-key="${item.id}_num" value="${numVal}" placeholder="${item.numPlaceholder}">
              <span>${item.mid}</span>
              <input type="text" class="inline-input" data-bucket-key="${item.id}" value="${val}" placeholder="${item.placeholder}">
              <span>${item.suffix}</span>
            </div>
          `;
        }
        return `
          <div class="bucket-row">
            <span class="bucket-num">${idx + 1}</span>
            <span>${item.prefix}</span>
            <input type="text" class="inline-input" data-bucket-key="${item.id}" value="${val}" placeholder="${item.placeholder}">
            ${item.suffix ? `<span>${item.suffix}</span>` : ''}
          </div>
        `;
      })
      .join('');

    const pWrap = document.getElementById('promiseFormContainer');
    const promises = bl.promises || ['', '', ''];
    pWrap.innerHTML = [0, 1, 2]
      .map(
        (i) => `
      <div class="bucket-row">
        <span class="bucket-num" style="background:#F9E8D0;color:#7C4D1E;">${i + 1}</span>
        <input type="text" class="inline-input" data-promise-idx="${i}" value="${escapeHtml(promises[i] || '')}" placeholder="겨울방학 동안 꼭 지킬 나와의 약속 ${i + 1}">
      </div>
    `
      )
      .join('');
  }

  function saveBucketList() {
    const st = getActiveStudent();
    if (!st) return;
    const values = {};
    document.querySelectorAll('[data-bucket-key]').forEach((inp) => {
      values[inp.dataset.bucketKey] = inp.value.trim();
    });
    const promises = [0, 1, 2].map((i) => {
      const el = document.querySelector(`[data-promise-idx="${i}"]`);
      return el ? el.value.trim() : '';
    });

    st.plan.bucketList.values = values;
    st.plan.bucketList.promises = promises;
    const action = touchMeta(st.plan.bucketList);
    pushActivity(st, '버킷리스트', action, `버킷리스트·나와의 약속 ${action}`);
    saveState();
    syncStudentToCloud(st);
    renderStudentWorkspace(st);
    showToast(`버킷리스트가 저장되었어요! (${action} 시각 기록됨) ⭐`);
  }

  // ---------- 3. 독서 기록 & 권장도서 ----------
  function renderReadingTab(st) {
    document.getElementById('studentReadingRanking').innerHTML = buildRankingHtml('reading');
    const listWrap = document.getElementById('readingLogList');
    const logs = [...(st.plan.readingLogs || [])].sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    if (logs.length === 0) {
      listWrap.innerHTML = `<div class="empty-state">아직 기록한 책이 없어요. 위 ‘+ 새 책 기록하기’ 버튼이나 아래 권장도서 목록에서 첫 독서록을 써 보세요! 📚</div>`;
    } else {
      listWrap.innerHTML = logs
        .map(
          (log, idx) => `
        <div class="reading-card">
          <div class="reading-card-top">
            <div class="reading-card-title">${logs.length - idx}. ${escapeHtml(log.title)}</div>
            <span class="reading-card-date">${escapeHtml(log.date)}</span>
          </div>
          <div class="reading-card-thought">${escapeHtml(log.thought || '(내용 없음)')}</div>
          <div class="reading-card-footer">
            <div class="meta-dates">
              <div>작성: ${formatDateTime(log.createdAt)}</div>
              ${isEdited(log) ? `<div>수정: ${formatDateTime(log.updatedAt)} <span class="edited-chip">${log.editCount}회 수정</span></div>` : ''}
            </div>
            <button type="button" class="btn btn-outline btn-sm" data-edit-reading="${log.id}">수정</button>
          </div>
        </div>
      `
        )
        .join('');

      listWrap.querySelectorAll('[data-edit-reading]').forEach((btn) => {
        btn.onclick = () => openReadingModal(btn.dataset.editReading);
      });
    }

    renderRecommendedBooks();
  }

  function renderRecommendedBooks() {
    const q = (document.getElementById('bookSearchInput').value || '').trim().toLowerCase();
    const tbody = document.getElementById('recommendedBooksBody');
    const filtered = DATA.recommendedBooks.filter((b) => {
      if (!q) return true;
      return `${b.title} ${b.sub} ${b.pub} ${b.cat} ${b.note}`.toLowerCase().includes(q);
    });

    tbody.innerHTML = filtered
      .map(
        (b) => `
      <tr>
        <td style="text-align:center;font-weight:700;color:#3B7EA1;">${b.no}</td>
        <td>
          <strong>${escapeHtml(b.title)}</strong>
          ${b.sub ? `<div style="font-size:12px;color:#5B6B79;">${escapeHtml(b.sub)}</div>` : ''}
        </td>
        <td>${escapeHtml(b.pub)}</td>
        <td style="font-size:12.5px;color:#5B6B79;">${escapeHtml(b.cat)}</td>
        <td>${b.note ? `<span class="book-note-pill">${escapeHtml(b.note)}</span>` : ''}</td>
        <td><button type="button" class="btn btn-outline btn-sm" data-pick-book="${escapeHtml(b.title)}">독서록 쓰기</button></td>
      </tr>
    `
      )
      .join('');

    tbody.querySelectorAll('[data-pick-book]').forEach((btn) => {
      btn.onclick = () => openReadingModal(null, btn.dataset.pickBook);
    });
  }

  function getMinReadingChars() {
    const v = state.settings && Number(state.settings.minReadingChars);
    return v && v >= 10 ? v : 30;
  }

  function countMeaningfulChars(str) {
    // 공백과 한글 단독 자음·모음(ㄱ-ㅎ, ㅏ-ㅣ)은 글자 수에서 제외
    return Array.from(String(str || '').replace(/[\sㄱ-ㅎㅏ-ㅣ]/g, '')).length;
  }

  function countHangulSyllables(str) {
    const matches = String(str || '').match(/[가-힣]/g);
    return matches ? matches.length : 0;
  }

  function countJamoChars(str) {
    const matches = String(str || '').match(/[ㄱ-ㅎㅏ-ㅣ]/g);
    return matches ? matches.length : 0;
  }

  function countUniqueChars(str) {
    return new Set(Array.from(String(str || '').replace(/[\sㄱ-ㅎㅏ-ㅣ]/g, ''))).size;
  }

  function isRepetitivePattern(str) {
    const compact = String(str || '').replace(/\s+/g, '');
    if (compact.length < 12) return false;
    // 짧은 구절(2~10자)을 3회 이상 단순 반복하는 꼼수 감지
    return /(.{2,10})\1{2,}/.test(compact);
  }

  function updateReadingCharMeter() {
    const minChars = getMinReadingChars();
    const val = document.getElementById('readingThoughtInput').value || '';
    const count = countMeaningfulChars(val);
    const pct = Math.min(100, Math.round((count / minChars) * 100));
    const fill = document.getElementById('readingCharMeterFill');
    const text = document.getElementById('readingCharMeterText');
    const err = document.getElementById('readingThoughtError');
    const badge = document.getElementById('readingMinCharLabel');

    badge.textContent = `최소 ${minChars}자 이상`;
    fill.style.width = `${pct}%`;

    const jamoCount = countJamoChars(val);
    if (jamoCount > 0 && count < minChars) {
      fill.classList.remove('ok');
      text.classList.remove('ok');
      text.textContent = `유효 글자 ${count} / ${minChars}자 (자음·모음은 글자 수에 포함되지 않아요!)`;
    } else if (count >= minChars) {
      fill.classList.add('ok');
      text.classList.add('ok');
      text.textContent = `유효 글자 ${count}자 · 좋아요! 저장할 수 있어요 ✅`;
      err.hidden = true;
    } else {
      fill.classList.remove('ok');
      text.classList.remove('ok');
      text.textContent = `공백 제외 ${count} / ${minChars}자 (${minChars - count}자 더 써 보아요 ✍️)`;
    }
  }

  function openReadingModal(editId = null, prefillTitle = '') {
    const st = getActiveStudent();
    if (!st) return;
    const modal = document.getElementById('readingModal');
    const titleEl = document.getElementById('readingModalTitle');
    const editIdEl = document.getElementById('readingEditId');
    const dateEl = document.getElementById('readingDateInput');
    const bookEl = document.getElementById('readingTitleInput');
    const thoughtEl = document.getElementById('readingThoughtInput');
    const metaEl = document.getElementById('readingModalMeta');
    const delBtn = document.getElementById('deleteReadingBtn');

    if (editId) {
      const log = st.plan.readingLogs.find((l) => l.id === editId);
      if (!log) return;
      titleEl.textContent = '✏️ 독서 기록 수정하기';
      editIdEl.value = log.id;
      dateEl.value = log.date;
      bookEl.value = log.title;
      thoughtEl.value = log.thought;
      metaEl.hidden = false;
      metaEl.innerHTML = `
        <div><strong>최초 작성일시:</strong> ${formatDateTime(log.createdAt)}</div>
        <div><strong>최종 수정일시:</strong> ${isEdited(log) ? `${formatDateTime(log.updatedAt)} (${log.editCount}회 수정)` : '수정 이력 없음'}</div>
      `;
      delBtn.hidden = false;
    } else {
      titleEl.textContent = '📚 새 독서 기록 쓰기';
      editIdEl.value = '';
      dateEl.value = todayLocalYmd();
      bookEl.value = prefillTitle;
      thoughtEl.value = '';
      metaEl.hidden = true;
      delBtn.hidden = true;
    }
    document.getElementById('readingThoughtError').hidden = true;
    updateReadingCharMeter();
    modal.hidden = false;
    bookEl.focus();
  }

  function saveReadingLog() {
    const st = getActiveStudent();
    if (!st) return;
    const editId = document.getElementById('readingEditId').value;
    const date = document.getElementById('readingDateInput').value;
    const title = document.getElementById('readingTitleInput').value.trim();
    const thought = document.getElementById('readingThoughtInput').value.trim();
    const errEl = document.getElementById('readingThoughtError');
    const minChars = getMinReadingChars();

    if (!date || !title) {
      showToast('읽은 날짜와 책 제목을 입력해 주세요!');
      return;
    }

    const meaningfulLen = countMeaningfulChars(thought);
    const jamoLen = countJamoChars(thought);
    const hangulLen = countHangulSyllables(thought);

    if (jamoLen >= 3) {
      errEl.textContent = '자음·모음(ㄱㄴㄷ, ㅋㅎㅠ 등)만 입력하지 말고, 완성된 글자로 정성껏 적어 주세요!';
      errEl.hidden = false;
      document.getElementById('readingThoughtInput').focus();
      return;
    }

    if (meaningfulLen < minChars) {
      errEl.textContent = `공백과 자음·모음을 제외하고 최소 ${minChars}자 이상 적어 주세요! (현재 ${meaningfulLen}자)`;
      errEl.hidden = false;
      document.getElementById('readingThoughtInput').focus();
      return;
    }

    if (hangulLen < Math.ceil(minChars * 0.5)) {
      errEl.textContent = '기호나 숫자만 채우지 말고, 책을 읽고 느낀 생각을 한글 문장으로 적어 주세요!';
      errEl.hidden = false;
      document.getElementById('readingThoughtInput').focus();
      return;
    }

    if (countUniqueChars(thought) < 6 || isRepetitivePattern(thought)) {
      errEl.textContent = '같은 글자나 말을 반복하지 말고, 책을 읽고 느낀 생각을 정성껏 적어 주세요!';
      errEl.hidden = false;
      document.getElementById('readingThoughtInput').focus();
      return;
    }
    errEl.hidden = true;

    if (editId) {
      const log = st.plan.readingLogs.find((l) => l.id === editId);
      if (!log) return;
      log.date = date;
      log.title = title;
      log.thought = thought;
      const action = touchMeta(log);
      pushActivity(st, '독서기록', action, `「${title}」 독서록 수정`);
      showToast('독서 기록이 수정되었어요! (수정 시각 자동 기록)');
    } else {
      const newLog = {
        id: 'read-' + Date.now(),
        date,
        title,
        thought,
        createdAt: null,
        updatedAt: null,
        editCount: 0
      };
      const action = touchMeta(newLog);
      st.plan.readingLogs.push(newLog);
      pushActivity(st, '독서기록', action, `「${title}」 새 독서록 추가`);
      showToast('새 독서 기록이 저장되었어요! 📚');
    }

    saveState();
    syncStudentToCloud(st);
    closeModal('readingModal');
    renderStudentWorkspace(st);
  }

  function deleteReadingLog() {
    const st = getActiveStudent();
    if (!st) return;
    const editId = document.getElementById('readingEditId').value;
    if (!editId) return;
    const target = st.plan.readingLogs.find((l) => l.id === editId);
    if (!confirm(`「${target ? target.title : '이 책'}」 독서 기록을 정말 삭제할까요? 삭제하면 되돌릴 수 없어요.`)) {
      return;
    }
    st.plan.readingLogs = st.plan.readingLogs.filter((l) => l.id !== editId);
    if (target) pushActivity(st, '독서기록', '수정', `「${target.title}」 기록 삭제`);
    saveState();
    syncStudentToCloud(st);
    closeModal('readingModal');
    renderStudentWorkspace(st);
    showToast('독서 기록을 삭제했어요.');
  }

  // ---------- 4. 습관 달력 ----------
  function renderCalendarTab(st) {
    document.getElementById('studentHabitRanking').innerHTML = buildRankingHtml('habit');
    const monthObj = DATA.calendarMonths.find((m) => m.id === activeCalendarMonth) || DATA.calendarMonths[0];
    document.getElementById('calendarMonthTitle').textContent = monthObj.title;

    document.querySelectorAll('.month-switcher button').forEach((btn) => {
      const isActive = btn.dataset.month === activeCalendarMonth;
      btn.className = `btn btn-sm ${isActive ? 'btn-primary' : 'btn-outline'}`;
    });

    const habitLogs = st.plan.habitLogs || {};
    const rowsHtml = monthObj.weeks
      .map((week) => {
        const cells = week
          .map((cell) => {
            if (cell.type === 'empty') {
              return `<td style="background:#FAFBFD;"></td>`;
            }
            if (cell.type === 'example') {
              return `
                <td>
                  <div class="cal-example-cell">
                    <div style="font-weight:700;margin-bottom:4px;">예시</div>
                    <div style="white-space:pre-line;">${escapeHtml(cell.text)}</div>
                  </div>
                </td>
              `;
            }
            if (cell.type === 'opening') {
              return `
                <td colspan="${cell.colspan}" class="cal-opening-cell">
                  <div style="font-family:'Jua',sans-serif;font-size:16px;color:#254E70;margin-bottom:4px;">🎒 5학년 개학 안내</div>
                  <div style="font-size:13px;"><strong>${DATA.openingDay}</strong><br>${DATA.openingNote}</div>
                </td>
              `;
            }

            const log = habitLogs[cell.key];
            const policy = getHabitDatePolicy(cell.key, Boolean(log));
            const headClass = cell.isRed ? 'red' : cell.isSat ? 'sat' : '';
            const lockedClass = !policy.allowed ? 'locked' : '';
            return `
              <td>
                <button type="button" class="cal-day-btn ${log ? 'has-log' : ''} ${lockedClass}" data-habit-date="${cell.key}" data-habit-label="${cell.label}">
                  <div class="cal-day-head ${headClass}">
                    <span>${cell.label}</span>
                    <span class="cal-circle ${log && log.completed ? 'done' : ''}">${log && log.completed ? '◯' : !policy.allowed && policy.mode === 'expired' ? '🔒' : ''}</span>
                  </div>
                  ${cell.holiday ? `<span class="cal-holiday ${cell.isBlue ? 'blue' : ''}">${cell.holiday}</span>` : ''}
                  ${log ? `<div class="cal-preview">${escapeHtml(log.content)}</div>` : ''}
                  ${log ? `<div class="cal-stamp">${isEdited(log) ? `수정 ${formatShortDate(log.updatedAt)}` : `작성 ${formatShortDate(log.createdAt)}`}</div>` : !policy.allowed && policy.mode === 'expired' ? `<div class="cal-lock-tag">기한 마감</div>` : ''}
                </button>
              </td>
            `;
          })
          .join('');
        return `<tr>${cells}</tr>`;
      })
      .join('');

    document.getElementById('calendarContainer').innerHTML = `
      <table class="cal-table">
        <thead>
          <tr>
            <th class="sun">일</th><th>월</th><th>화</th><th>수</th><th>목</th><th>금</th><th class="sat">토</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
      </table>
    `;

    document.querySelectorAll('[data-habit-date]').forEach((btn) => {
      btn.onclick = () => openHabitModal(btn.dataset.habitDate, btn.dataset.habitLabel);
    });
  }

  function openHabitModal(dateKey, label) {
    const st = getActiveStudent();
    if (!st) return;
    const log = st.plan.habitLogs[dateKey];
    const policy = getHabitDatePolicy(dateKey, Boolean(log));
    if (!policy.allowed) {
      showToast(`🔒 ${policy.reason}`);
      return;
    }

    document.getElementById('habitDateKey').value = dateKey;
    document.getElementById('habitModalTitle').textContent = `📅 ${label} (${dateKey}) 습관 기록`;
    document.getElementById('habitCompletedCheck').checked = log ? log.completed : true;
    document.getElementById('habitContentInput').value = log ? log.content : '';

    const metaEl = document.getElementById('habitModalMeta');
    const delBtn = document.getElementById('deleteHabitBtn');
    if (log && log.createdAt) {
      metaEl.hidden = false;
      metaEl.innerHTML = `
        <div><strong>최초 작성일시:</strong> ${formatDateTime(log.createdAt)}</div>
        <div><strong>최종 수정일시:</strong> ${isEdited(log) ? `${formatDateTime(log.updatedAt)} (${log.editCount}회 수정)` : '수정 이력 없음'}</div>
        ${policy.mode === 'edit_only' ? `<div style="color:#9A5B13;margin-top:4px;"><strong>※ ${escapeHtml(policy.reason)}</strong></div>` : ''}
      `;
      delBtn.hidden = false;
    } else {
      metaEl.hidden = true;
      delBtn.hidden = true;
    }

    document.getElementById('habitModal').hidden = false;
    document.getElementById('habitContentInput').focus();
  }

  function saveHabitLog() {
    const st = getActiveStudent();
    if (!st) return;
    const dateKey = document.getElementById('habitDateKey').value;
    const completed = document.getElementById('habitCompletedCheck').checked;
    const content = document.getElementById('habitContentInput').value.trim();

    const hasExisting = Boolean(st.plan.habitLogs[dateKey]);
    const policy = getHabitDatePolicy(dateKey, hasExisting);
    if (!policy.allowed) {
      showToast(`🔒 ${policy.reason}`);
      closeModal('habitModal');
      return;
    }

    if (!content && !completed) {
      showToast('실천 표시나 활동 내역을 입력해 주세요!');
      return;
    }

    const existing = st.plan.habitLogs[dateKey] || { completed: true, content: '', createdAt: null, updatedAt: null, editCount: 0 };
    existing.completed = completed;
    existing.content = content;
    const action = touchMeta(existing);
    st.plan.habitLogs[dateKey] = existing;

    pushActivity(st, '습관달력', action, `${dateKey.slice(5)} 실천 기록 (${content || '◯ 체크'})`);
    saveState();
    syncStudentToCloud(st);
    closeModal('habitModal');
    renderStudentWorkspace(st);
    showToast(`${dateKey.slice(5)} 습관 기록이 저장되었어요! (${action})`);
  }

  function deleteHabitLog() {
    const st = getActiveStudent();
    if (!st) return;
    const dateKey = document.getElementById('habitDateKey').value;
    const warnMsg = diffDaysFromToday(dateKey) > 3
      ? `${dateKey} 기록을 정말 지울까요?\n(3일이 지난 날짜라 지우면 다시 새로 작성할 수 없어요!)`
      : `${dateKey} 습관 기록을 정말 지울까요?`;
    if (!confirm(warnMsg)) {
      return;
    }
    delete st.plan.habitLogs[dateKey];
    pushActivity(st, '습관달력', '수정', `${dateKey.slice(5)} 습관 기록 삭제`);
    saveState();
    syncStudentToCloud(st);
    closeModal('habitModal');
    renderStudentWorkspace(st);
    showToast('해당 날짜의 기록을 지웠어요.');
  }

  // ---------- 5. 안전 수칙 & 서약 ----------
  function renderSafetyTab(st) {
    const itemsMap = st.plan.safetyChecks.items || {};
    const totalItems = DATA.safetyCategories.reduce((acc, c) => acc + c.items.length, 0);
    const checkedCount = Object.values(itemsMap).filter(Boolean).length;
    document.getElementById('safetyCountBadge').textContent = `${checkedCount} / ${totalItems} 확인`;

    const wrap = document.getElementById('safetyCategoriesContainer');
    wrap.innerHTML = DATA.safetyCategories
      .map(
        (cat) => `
      <div class="safety-group ${cat.theme}">
        <div class="safety-group-head">
          <span>${escapeHtml(cat.title)}</span>
          ${cat.badge ? `<span class="badge-soft" style="background:#FFF;color:#C85A5A;">${escapeHtml(cat.badge)}</span>` : ''}
        </div>
        <div class="safety-items">
          ${cat.items
            .map((text, i) => {
              const key = `${cat.id}_${i}`;
              return `
              <label class="check-row" style="padding:7px 10px;">
                <input type="checkbox" data-safety-key="${key}" ${itemsMap[key] ? 'checked' : ''}>
                <span>${escapeHtml(text)}</span>
              </label>
            `;
            })
            .join('')}
        </div>
      </div>
    `
      )
      .join('');

    wrap.querySelectorAll('[data-safety-key]').forEach((cb) => {
      cb.onchange = () => {
        st.plan.safetyChecks.items[cb.dataset.safetyKey] = cb.checked;
        touchMeta(st.plan.safetyChecks);
        saveState();
        syncStudentToCloud(st);
        // 스크롤·포커스 유지를 위해 전체 재렌더링 대신 배지만 부분 갱신
        const nextChecked = Object.values(st.plan.safetyChecks.items || {}).filter(Boolean).length;
        document.getElementById('safetyCountBadge').textContent = `${nextChecked} / ${totalItems} 확인`;
        const m = getStudentMetrics(st);
        document.getElementById('activeStudentLastSaved').textContent = m.lastAt ? `최근 기록: ${formatDateTime(m.lastAt)}` : '아직 기록 없음';
      };
    });

    document.getElementById('pledgeNameInput').value = st.plan.safetyPledge.signedName || '';
    const pStamp = document.getElementById('pledgeTimestamp');
    pStamp.textContent = st.plan.safetyPledge.signedName
      ? `✅ 서약 완료 · ${renderTimestampBadge(st.plan.safetyPledge)}`
      : '아직 서약하지 않았어요';
    pStamp.className = 'timestamp-tag' + (isEdited(st.plan.safetyPledge) ? ' edited' : '');
  }

  function savePledge() {
    const st = getActiveStudent();
    if (!st) return;
    const name = document.getElementById('pledgeNameInput').value.trim();
    if (!name) {
      showToast('내 이름을 입력하고 안전 서약을 눌러 주세요!');
      return;
    }
    st.plan.safetyPledge.signedName = name;
    const action = touchMeta(st.plan.safetyPledge);
    pushActivity(st, '안전서약', action, `안전 서약 완료 (${name})`);
    saveState();
    syncStudentToCloud(st);
    renderStudentWorkspace(st);
    showToast('안전 서약이 완료되었어요! 건강한 겨울방학 보내자 🛡️');
  }

  // ---------- 6. 교사용 실시간 현황판 ----------
  function renderTeacherDashboard() {
    const students = [...state.students].sort((a, b) => a.no - b.no);
    const metricsList = students.map((st) => ({ st, m: getStudentMetrics(st) }));

    const activeCount = metricsList.filter((x) => x.m.lastAt).length;
    const totalBooks = metricsList.reduce((acc, x) => acc + x.m.readingCount, 0);
    const totalHabits = metricsList.reduce((acc, x) => acc + x.m.habitCount, 0);
    const pledgeCount = metricsList.filter((x) => x.m.pledgeDone).length;

    document.getElementById('teacherStatsGrid').innerHTML = `
      <div class="stat-card">
        <div class="stat-label">기록 참여 학생</div>
        <div class="stat-value">${activeCount} / ${students.length}명</div>
        <div class="stat-sub">실시간 자동 반영 중</div>
      </div>
      <div class="stat-card" id="readingStatCard" role="button" tabindex="0" style="cursor:pointer;" title="클릭해서 우리 반 제출된 독서록을 모두 모아보세요">
        <div class="stat-label">학급 누적 독서</div>
        <div class="stat-value">${totalBooks}권</div>
        <div class="stat-sub" style="color:#3B7EA1;font-weight:700;">👆 클릭해 독서록 모아보기</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">습관 달력 총 실천</div>
        <div class="stat-value">${totalHabits}일</div>
        <div class="stat-sub">날짜별 ◯ 체크 합계</div>
      </div>
      <div class="stat-card" id="safetyStatCard" role="button" tabindex="0" style="cursor:pointer;transition:transform 0.12s ease,box-shadow 0.12s ease;" title="클릭해서 안전 서약 제출/미제출 학생을 확인하세요">
        <div class="stat-label">안전 서약 완료</div>
        <div class="stat-value">${pledgeCount} / ${students.length}명</div>
        <div class="stat-sub" style="color:#3B7EA1;font-weight:700;">👆 클릭해 제출·미제출 확인</div>
      </div>
    `;

    const readingCard = document.getElementById('readingStatCard');
    if (readingCard) {
      readingCard.onclick = openClassReadingModal;
      readingCard.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openClassReadingModal();
        }
      };
    }

    const safetyCard = document.getElementById('safetyStatCard');
    if (safetyCard) {
      safetyCard.onclick = openSafetyStatusModal;
      safetyCard.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          openSafetyStatusModal();
        }
      };
    }

    document.getElementById('teacherReadingRanking').innerHTML = buildRankingHtml('reading');
    document.getElementById('teacherHabitRanking').innerHTML = buildRankingHtml('habit');
    const tGameRank = document.getElementById('teacherGameRanking');
    if (tGameRank) tGameRank.innerHTML = buildRankingHtml('game');

    const q = (document.getElementById('teacherSearchInput').value || '').trim().toLowerCase();
    const filtered = metricsList.filter(({ st }) => {
      if (!q) return true;
      return `${st.no} ${st.name}`.toLowerCase().includes(q);
    });

    const tbody = document.getElementById('teacherStudentTableBody');
    tbody.innerHTML = filtered
      .map(({ st, m }) => {
        const timeInfo = m.lastAt
          ? `<div><strong>최종:</strong> ${formatDateTime(m.lastAt)}</div>
             <div style="font-size:11.5px;color:#5B6B79;">최초: ${formatDateTime(m.firstAt)} ${m.totalEdits > 0 ? `<span class="edited-chip">수정 ${m.totalEdits}회</span>` : ''}</div>`
          : `<span style="color:#8C9AA6;">아직 기록 없음</span>`;

        const cheersCount = (st.plan.teacherCheers || []).length;
        const banInfo = getGameBanInfo(st);
        return `
          <tr>
            <td style="font-weight:700;color:#3B7EA1;">${st.no}번</td>
            <td><strong>${escapeHtml(st.name)}</strong>${banInfo.banned ? `<span class="ban-chip" title="${escapeHtml(banInfo.reason)}">🚫 ${banInfo.remainText}</span>` : ''}</td>
            <td><span class="badge-soft">${m.bucketPct}%</span></td>
            <td><strong>${m.readingCount}권</strong></td>
            <td><strong>${m.habitCount}일</strong></td>
            <td>${m.choiceSubmitted ? '<span class="badge-soft" style="background:#FEF1F0;color:#C85A5A;">제출 ✅</span>' : '<span style="color:#8C9AA6;">미제출</span>'}</td>
            <td>${m.pledgeDone ? '<span class="badge-soft" style="background:#ECF8F5;color:#2E7D6B;">완료 ✅</span>' : '<span style="color:#8C9AA6;">미완료</span>'}</td>
            <td>${cheersCount > 0 ? `<span class="badge-soft" style="background:#FEF1F0;color:#C85A5A;">💌 ${cheersCount}</span>` : '<span style="color:#8C9AA6;">-</span>'}</td>
            <td>${timeInfo}</td>
            <td><button type="button" class="btn btn-outline btn-sm" data-open-detail="${st.id}">보기</button></td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('[data-open-detail]').forEach((btn) => {
      btn.onclick = () => openStudentDetailModal(btn.dataset.openDetail);
    });

    const feedWrap = document.getElementById('activityFeedList');
    if (state.activityLogs.length === 0) {
      feedWrap.innerHTML = `<div class="empty-state">아직 기록된 활동이 없습니다.</div>`;
    } else {
      feedWrap.innerHTML = state.activityLogs
        .slice(0, 30)
        .map(
          (log) => `
        <div class="feed-item">
          <div class="feed-top">
            <div>
              <strong>${escapeHtml(log.studentLabel)}</strong>
              <span class="feed-badge ${log.action === '수정' ? 'edit' : 'create'}">${escapeHtml(log.section)} · ${escapeHtml(log.action)}</span>
            </div>
            <span class="feed-time">${formatShortDate(log.at)}</span>
          </div>
          <div style="color:#445462;">${escapeHtml(log.summary)}</div>
        </div>
      `
        )
        .join('');
    }

    renderTeacherTimetableGallery();
    renderTeacherBucketGallery();
  }

  function renderTeacherTimetableGallery() {
    const wrap = document.getElementById('teacherTimetableGallery');
    const TT = window.WINTER_TIMETABLE;
    if (!wrap || !TT) return;

    const onlyFilled = Boolean(document.getElementById('ttGalleryOnlyFilled')?.checked);
    const students = [...state.students].sort((a, b) => a.no - b.no);
    const list = students.filter((st) => {
      const items = (st.plan.timetable && st.plan.timetable.items) || [];
      return onlyFilled ? items.length > 0 : true;
    });

    if (list.length === 0) {
      wrap.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">표시할 생활계획표가 아직 없습니다.</div>`;
      return;
    }

    wrap.innerHTML = list
      .map((st) => {
        const tt = st.plan.timetable || { items: [] };
        const items = [...(tt.items || [])].sort((a, b) => a.start.localeCompare(b.start));
        const bal = TT.computeBalance(items);
        return `
          <div class="gallery-card clickable" data-gallery-detail="${st.id}">
            <div class="gallery-card-head">
              <div class="gallery-student-name">${st.no}번 ${escapeHtml(st.name)}</div>
              <span class="badge-soft">${items.length > 0 ? `${items.length}개 활동` : '미작성'}</span>
            </div>
            ${
              items.length > 0
                ? `<div>${TT.buildTimetableSvg(items, 240)}</div>
                   <div style="font-size:12px;color:#5B6B79;display:flex;justify-content:space-between;flex-wrap:wrap;gap:4px;">
                     <span>공부·독서 ${TT.formatHours(bal.study)}</span>
                     <span>운동·놀이 ${TT.formatHours(bal.play)}</span>
                     <span>잠자기 ${TT.formatHours(bal.sleep)}</span>
                   </div>`
                : `<div class="empty-state" style="padding:32px 10px;">아직 생활계획표를 작성하지 않았어요.</div>`
            }
          </div>
        `;
      })
      .join('');

    wrap.querySelectorAll('[data-gallery-detail]').forEach((card) => {
      card.onclick = () => openStudentDetailModal(card.dataset.galleryDetail);
    });
  }

  function formatSingleBucketItem(bl, key) {
    const vals = (bl && bl.values) || {};
    if (key === 'promises') {
      const ps = ((bl && bl.promises) || []).filter((x) => String(x || '').trim().length > 0);
      if (ps.length === 0) return '';
      return ps.map((p, i) => `${i + 1}. ${escapeHtml(p)}`).join('<br>');
    }
    const promptObj = DATA.bucketPrompts.find((p) => p.id === key);
    if (!promptObj) return '';
    const v = String(vals[key] || '').trim();
    const nv = String(vals[key + '_num'] || '').trim();
    if (!v && !nv) return '';
    if (promptObj.onlyNum) return `${promptObj.prefix} <b>${escapeHtml(nv)}</b>${promptObj.suffix}`;
    if (promptObj.hasNum) return `${promptObj.prefix} <b>${escapeHtml(nv || '?')}</b>${promptObj.mid} <b>${escapeHtml(v)}</b> ${promptObj.suffix}`;
    return `${promptObj.prefix} <b>${escapeHtml(v)}</b> ${promptObj.suffix}`;
  }

  function renderTeacherBucketGallery() {
    const wrap = document.getElementById('teacherBucketGallery');
    if (!wrap) return;
    const filterKey = document.getElementById('bucketItemFilterSelect')?.value || 'all';
    const onlyFilled = Boolean(document.getElementById('bucketGalleryOnlyFilled')?.checked);
    const students = [...state.students].sort((a, b) => a.no - b.no);

    const cards = students
      .map((st) => {
        const bl = st.plan.bucketList || { values: {}, promises: [] };
        if (filterKey === 'all') {
          const lines = DATA.bucketPrompts
            .map((p, idx) => {
              const txt = formatSingleBucketItem(bl, p.id);
              return txt ? `<li><b>${idx + 1}.</b> ${txt}</li>` : '';
            })
            .filter(Boolean);
          const promises = (bl.promises || []).filter((x) => String(x || '').trim().length > 0);
          const hasAny = lines.length > 0 || promises.length > 0;
          if (onlyFilled && !hasAny) return '';
          return `
            <div class="bucket-gallery-card clickable" data-gallery-detail="${st.id}">
              <div class="gallery-card-head">
                <div class="gallery-student-name">${st.no}번 ${escapeHtml(st.name)}</div>
                <span class="badge-soft">${hasAny ? `${lines.length}개 작성` : '미작성'}</span>
              </div>
              ${
                hasAny
                  ? `<ul class="bucket-gallery-list">${lines.join('')}</ul>
                     ${promises.length > 0 ? `<div style="margin-top:6px;padding-top:6px;border-top:1px dashed #EAD8BE;font-size:12.5px;color:#7C4D1E;"><strong>🤝 나와의 약속:</strong> ${promises.map(escapeHtml).join(' / ')}</div>` : ''}`
                  : `<div class="empty-state" style="padding:20px 10px;">아직 버킷리스트를 작성하지 않았어요.</div>`
              }
            </div>
          `;
        } else {
          const singleHtml = formatSingleBucketItem(bl, filterKey);
          if (onlyFilled && !singleHtml) return '';
          return `
            <div class="bucket-gallery-card clickable" data-gallery-detail="${st.id}">
              <div class="gallery-card-head">
                <div class="gallery-student-name">${st.no}번 ${escapeHtml(st.name)}</div>
                <span class="badge-soft">${singleHtml ? '작성 ✅' : '미작성'}</span>
              </div>
              ${
                singleHtml
                  ? `<div class="bucket-gallery-highlight">${singleHtml}</div>`
                  : `<div style="color:#8C9AA6;font-size:13px;padding:8px 2px;">아직 작성 전입니다.</div>`
              }
            </div>
          `;
        }
      })
      .filter(Boolean);

    if (cards.length === 0) {
      wrap.innerHTML = `<div class="empty-state" style="grid-column:1/-1;">조건에 맞는 버킷리스트가 없습니다.</div>`;
      return;
    }

    wrap.innerHTML = cards.join('');
    wrap.querySelectorAll('[data-gallery-detail]').forEach((card) => {
      card.onclick = () => openStudentDetailModal(card.dataset.galleryDetail);
    });
  }

  function openClassReadingModal() {
    const allLogs = [];
    state.students.forEach((st) => {
      (st.plan.readingLogs || []).forEach((log) => {
        allLogs.push({ st, log });
      });
    });

    // 최신 작성/수정순 정렬
    allLogs.sort((a, b) => String(b.log.updatedAt || b.log.createdAt || b.log.date || '').localeCompare(String(a.log.updatedAt || a.log.createdAt || a.log.date || '')));

    document.getElementById('detailModalTitle').textContent = `📚 ${state.grade} ${state.className} 독서록 모아보기 (총 ${allLogs.length}권)`;

    if (allLogs.length === 0) {
      document.getElementById('detailModalBody').innerHTML = `<div class="empty-state">아직 우리 반에서 제출된 독서록이 없습니다.</div>`;
    } else {
      document.getElementById('detailModalBody').innerHTML = `
        <div style="display:flex;flex-direction:column;gap:10px;">
          ${allLogs
            .map(
              ({ st, log }) => `
            <div style="padding:12px 14px;background:#FAFDFF;border:1.5px solid #BCE2D7;border-radius:12px;font-size:13.5px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-outline btn-sm" data-read-open-st="${st.id}" style="padding:3px 9px;font-size:12.5px;">${st.no}번 ${escapeHtml(st.name)}</button>
                  <strong style="color:#254E70;font-size:14.5px;">「${escapeHtml(log.title)}」</strong>
                  <span class="badge-soft" style="background:#ECF8F5;color:#2E7D6B;">${escapeHtml(log.date)}</span>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button type="button" class="btn btn-outline btn-sm" style="border-color:#F3B8B2;color:#A63636;" data-class-ban-st="${st.id}">🚫 게임제한</button>
                  <button type="button" class="btn btn-danger-outline btn-sm" data-class-del-read-st="${st.id}" data-class-del-read-id="${escapeHtml(log.id)}">삭제</button>
                </div>
              </div>
              <div style="white-space:pre-wrap;color:#2A343D;line-height:1.58;margin-bottom:6px;">${escapeHtml(log.thought)}</div>
              <div class="meta-dates">최초 작성: ${formatDateTime(log.createdAt)} ${isEdited(log) ? `· <b>최종 수정: ${formatDateTime(log.updatedAt)} (${log.editCount}회)</b>` : ''}</div>
            </div>
          `
            )
            .join('')}
        </div>
      `;
    }

    const pBtn = document.getElementById('detailPrintStudentBtn');
    const dBtn = document.getElementById('detailDownloadStudentBtn');
    if (pBtn) pBtn.hidden = true;
    if (dBtn) dBtn.hidden = true;

    document.querySelectorAll('[data-read-open-st]').forEach((btn) => {
      btn.onclick = () => openStudentDetailModal(btn.dataset.readOpenSt);
    });
    document.querySelectorAll('[data-class-ban-st]').forEach((btn) => {
      btn.onclick = () => {
        const st = state.students.find((s) => s.id === btn.dataset.classBanSt);
        if (!st) return;
        const hrsStr = prompt(`${st.no}번 ${st.name} 학생의 게임을 몇 시간 동안 제한할까요?\n(예: 1, 3, 6, 12, 24, 72 / 0 입력 시 해제)`, '24');
        if (hrsStr === null) return;
        const hrs = Number(hrsStr.trim());
        if (Number.isNaN(hrs) || hrs < 0) {
          showToast('올바른 시간(숫자)을 입력해 주세요.');
          return;
        }
        const reason = hrs > 0 ? prompt('학생에게 보여줄 제한 사유를 입력하세요:', '독서록을 정성껏 다시 작성해 주세요!') : '';
        if (hrs > 0 && reason === null) return;
        applyGamePenalty(st, hrs, reason);
        renderTeacherDashboard();
        showToast(hrs > 0 ? `${st.name} 학생에게 ${hrs}시간 게임 제한을 적용했습니다! 🚫` : `${st.name} 학생의 게임 제한을 해제했습니다.`);
      };
    });
    document.querySelectorAll('[data-class-del-read-id]').forEach((btn) => {
      btn.onclick = () => {
        const st = state.students.find((s) => s.id === btn.dataset.classDelReadSt);
        const rid = btn.dataset.classDelReadId;
        if (!st) return;
        const target = (st.plan.readingLogs || []).find((l) => l.id === rid);
        if (!confirm(`${st.name} 학생의 「${target ? target.title : '독서록'}」을 삭제할까요?`)) return;
        st.plan.readingLogs = (st.plan.readingLogs || []).filter((l) => l.id !== rid);
        saveState();
        syncStudentToCloud(st);
        renderTeacherDashboard();
        openClassReadingModal();
        showToast('독서 기록을 삭제했습니다.');
      };
    });

    document.getElementById('studentDetailModal').hidden = false;
  }

  function openSafetyStatusModal() {
    const students = [...state.students].sort((a, b) => a.no - b.no);
    const totalSafetyItems = DATA.safetyCategories.reduce((acc, c) => acc + c.items.length, 0);
    const doneList = [];
    const todoList = [];
    students.forEach((st) => {
      const pledge = st.plan.safetyPledge || {};
      const checkedCnt = Object.values((st.plan.safetyChecks && st.plan.safetyChecks.items) || {}).filter(Boolean).length;
      if (pledge.signedName) {
        doneList.push({ st, pledge, checkedCnt });
      } else {
        todoList.push({ st, checkedCnt });
      }
    });

    document.getElementById('detailModalTitle').textContent = `🛡️ ${state.grade} ${state.className} 안전 서약 제출 현황 (${doneList.length} / ${students.length}명)`;

    const todoHtml =
      todoList.length === 0
        ? '<p style="color:#2E7D6B;font-weight:700;font-size:14px;">🎉 우리 반 모든 학생이 안전 서약을 완료했어요!</p>'
        : `<div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${todoList
              .map(
                ({ st, checkedCnt }) =>
                  `<button type="button" class="btn btn-danger-outline btn-sm" data-safety-open-st="${st.id}">${st.no}번 ${escapeHtml(st.name)} <span style="font-size:11px;opacity:0.8;">(${checkedCnt}/${totalSafetyItems})</span></button>`
              )
              .join('')}
          </div>`;

    const doneHtml =
      doneList.length === 0
        ? '<p style="color:#8C9AA6;font-size:13.5px;">아직 안전 서약을 제출한 학생이 없습니다.</p>'
        : `<div style="display:flex;flex-wrap:wrap;gap:8px;">
            ${doneList
              .map(
                ({ st, checkedCnt }) =>
                  `<button type="button" class="btn btn-outline btn-sm" style="background:#ECF8F5;border-color:#BCE2D7;color:#1F5E50;" data-safety-open-st="${st.id}">✅ ${st.no}번 ${escapeHtml(st.name)} <span style="font-size:11px;opacity:0.8;">(${checkedCnt}/${totalSafetyItems})</span></button>`
              )
              .join('')}
          </div>`;

    document.getElementById('detailModalBody').innerHTML = `
      <div class="detail-section" style="border-color:#F5C7C3;background:#FFF7F6;">
        <h4 style="color:#C85A5A;">⏳ 아직 미제출 (${todoList.length}명)</h4>
        ${todoHtml}
      </div>
      <div class="detail-section" style="border-color:#BCE2D7;background:#F4FBF8;">
        <h4 style="color:#2E7D6B;">✅ 안전 서약 완료 (${doneList.length}명)</h4>
        ${doneHtml}
      </div>
      <p class="helper-text" style="margin-top:4px;">💡 학생 이름을 누르면 해당 학생의 상세 기록 화면으로 바로 이동합니다. (괄호 안 숫자는 안전 수칙 체크 개수)</p>
    `;

    // 하단 개별 인쇄/저장 버튼은 요약 모달에서는 숨김
    const pBtn = document.getElementById('detailPrintStudentBtn');
    const dBtn = document.getElementById('detailDownloadStudentBtn');
    if (pBtn) pBtn.hidden = true;
    if (dBtn) dBtn.hidden = true;

    document.querySelectorAll('[data-safety-open-st]').forEach((btn) => {
      btn.onclick = () => openStudentDetailModal(btn.dataset.safetyOpenSt);
    });

    document.getElementById('studentDetailModal').hidden = false;
  }

  function openStudentDetailModal(studentId) {
    const st = state.students.find((s) => s.id === studentId);
    if (!st) return;
    const p = st.plan;
    document.getElementById('detailModalTitle').textContent = `📋 ${st.no}번 ${st.name} 학생 상세 기록`;

    const bucketLines = DATA.bucketPrompts
      .map((item, idx) => {
        const v = p.bucketList.values[item.id] || '';
        const nv = p.bucketList.values[item.id + '_num'] || '';
        if (!v && !nv) return '';
        if (item.onlyNum) return `<li>${idx + 1}. ${item.prefix} <b>${escapeHtml(nv)}</b>${item.suffix}</li>`;
        if (item.hasNum) return `<li>${idx + 1}. ${item.prefix} <b>${escapeHtml(nv)}</b>${item.mid} <b>${escapeHtml(v)}</b> ${item.suffix}</li>`;
        return `<li>${idx + 1}. ${item.prefix} <b>${escapeHtml(v)}</b> ${item.suffix}</li>`;
      })
      .filter(Boolean)
      .join('');

    const readingHtml =
      p.readingLogs.length === 0
        ? '<p style="color:#6B7A88;font-size:13px;">기록한 책이 없습니다.</p>'
        : p.readingLogs
            .map(
              (r) => `
          <div style="padding:8px 10px;background:#FFF;border:1px solid #DCE8F0;border-radius:8px;margin-bottom:8px;font-size:13px;display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
            <div style="min-width:0;flex:1;">
              <div><strong>「${escapeHtml(r.title)}」</strong> (${escapeHtml(r.date)})</div>
              <div style="margin:4px 0;color:#3A4956;">${escapeHtml(r.thought)}</div>
              <div class="meta-dates">최초 작성: ${formatDateTime(r.createdAt)} ${isEdited(r) ? `· <b>최종 수정: ${formatDateTime(r.updatedAt)} (${r.editCount}회)</b>` : ''}</div>
            </div>
            <button type="button" class="btn btn-danger-outline btn-sm" data-teacher-del-reading="${escapeHtml(r.id)}" style="flex-shrink:0;">삭제</button>
          </div>
        `
            )
            .join('');

    const habitKeys = Object.keys(p.habitLogs || {}).sort();
    const habitHtml =
      habitKeys.length === 0
        ? '<p style="color:#6B7A88;font-size:13px;">습관 달력 기록이 없습니다.</p>'
        : habitKeys
            .map((k) => {
              const h = p.habitLogs[k];
              return `
          <div style="padding:7px 10px;background:#FFF;border:1px solid #D7EAE4;border-radius:8px;margin-bottom:6px;font-size:13px;display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
            <div style="min-width:0;flex:1;">
              <div><strong>${k}</strong> ${h.completed ? '◯ 실천 완료' : '미완료'} — ${escapeHtml(h.content)}</div>
              <div class="meta-dates">최초 작성: ${formatDateTime(h.createdAt)} ${isEdited(h) ? `· <b>최종 수정: ${formatDateTime(h.updatedAt)} (${h.editCount}회)</b>` : ''}</div>
            </div>
            <button type="button" class="btn btn-danger-outline btn-sm" data-teacher-del-habit="${escapeHtml(k)}" style="flex-shrink:0;">삭제</button>
          </div>
        `;
            })
            .join('');

    const cheers = p.teacherCheers || [];
    const cheersHtml =
      cheers.length === 0
        ? '<p style="color:#8C7A6B;font-size:12.5px;margin-top:8px;">아직 남긴 응원 도장이 없습니다.</p>'
        : `<div class="cheer-list" style="margin-top:10px;">
            ${cheers
              .map(
                (c) => `
              <div class="cheer-card">
                <span class="cheer-stamp-badge">${escapeHtml(c.icon)} ${escapeHtml(c.stampLabel)}</span>
                <div class="cheer-msg-wrap">
                  <div class="cheer-msg-text">${escapeHtml(c.message)}</div>
                  <div class="cheer-msg-time">${formatDateTime(c.createdAt)}</div>
                </div>
                <button type="button" class="btn btn-danger-outline btn-sm" data-del-cheer="${c.id}">삭제</button>
              </div>
            `
              )
              .join('')}
          </div>`;

    const banInfo = getGameBanInfo(st);
    document.getElementById('detailModalBody').innerHTML = `
      <div class="cheer-compose-box">
        <div style="font-family:'Jua',sans-serif;font-size:16px;color:#C85A5A;">💌 선생님 응원 도장 · 한 줄 코멘트 남기기</div>
        <div class="stamp-picker" id="detailStampPicker">
          ${CHEER_STAMPS.map(
            (s, i) => `<button type="button" class="stamp-option-btn ${i === 0 ? 'selected' : ''}" data-stamp-id="${s.id}">${s.icon} ${s.label}</button>`
          ).join('')}
        </div>
        <div class="cheer-input-row">
          <input type="text" id="detailCheerInput" placeholder="예: 매일 꾸준히 기록하는 모습이 정말 멋져요! 화이팅!">
          <button type="button" class="btn btn-coral btn-sm" id="detailSendCheerBtn" style="white-space:nowrap;">응원 보내기</button>
        </div>
        ${cheersHtml}
      </div>

      <div class="penalty-box">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <div style="font-family:'Jua',sans-serif;font-size:16px;color:#A63636;">🚫 계단 게임 이용 제한 (패널티)</div>
          ${banInfo.banned ? `<span class="ban-chip">제한 중 · ${formatDateTime(banInfo.untilIso)}까지 (${banInfo.remainText} 남음)</span>` : '<span class="badge-soft" style="background:#ECF8F5;color:#2E7D6B;">현재 정상 이용 중</span>'}
        </div>
        ${banInfo.banned ? `<div style="font-size:12.5px;color:#8F2D2D;margin-top:4px;"><strong>현재 사유:</strong> ${escapeHtml(banInfo.reason)}</div>` : ''}
        <div class="penalty-controls">
          <select id="detailPenaltyHours" class="class-select" style="font-size:13px;">
            <option value="1">1시간 제한</option>
            <option value="3">3시간 제한</option>
            <option value="6">6시간 제한</option>
            <option value="12">12시간 제한</option>
            <option value="24" selected>24시간 (1일) 제한</option>
            <option value="72">72시간 (3일) 제한</option>
            <option value="168">168시간 (7일) 제한</option>
          </select>
          <input type="text" id="detailPenaltyReason" placeholder="사유 (예: 독서록을 정성껏 다시 작성해 주세요!)" value="${escapeHtml(banInfo.banned ? banInfo.reason : '독서록을 정성껏 다시 작성해 주세요!')}" style="flex:1;min-width:180px;">
          <button type="button" class="btn btn-coral btn-sm" id="detailApplyPenaltyBtn">제한 적용</button>
          ${banInfo.banned ? `<button type="button" class="btn btn-outline btn-sm" id="detailClearPenaltyBtn">즉시 해제</button>` : ''}
        </div>
      </div>

      <div class="detail-section">
        <h4>✨ 선택 과제 제출 <span class="timestamp-tag ${isEdited(p.choiceTask && p.choiceTask.submission) ? 'edited' : ''}">${renderTimestampBadge(p.choiceTask && p.choiceTask.submission)}</span></h4>
        ${
          p.choiceTask && p.choiceTask.submission && (p.choiceTask.submission.title || p.choiceTask.submission.content || p.choiceTask.submission.photoDataUrl || p.choiceTask.submission.attachment)
            ? `<div style="font-size:13.5px;">
                 <div><strong>선택 유형:</strong> ${escapeHtml(DATA.choiceTasks.find((c) => c.id === p.choiceTask.type)?.title || '미선택')} ${p.choiceTask.detail ? `(${escapeHtml(p.choiceTask.detail)})` : ''}</div>
                 <div style="margin-top:4px;"><strong>제출 제목:</strong> ${escapeHtml(p.choiceTask.submission.title || '(제목 없음)')}</div>
                 <div style="margin-top:4px;white-space:pre-wrap;color:#3A4956;">${escapeHtml(p.choiceTask.submission.content || '')}</div>
                 ${p.choiceTask.submission.attachment && p.choiceTask.submission.attachment.url ? `<div style="margin-top:8px;"><a href="${escapeHtml(p.choiceTask.submission.attachment.url)}" target="_blank" rel="noopener" class="btn btn-outline btn-sm">📎 ${escapeHtml(p.choiceTask.submission.attachment.name)} 다운로드 (${formatFileSize(p.choiceTask.submission.attachment.size)})</a></div>` : ''}
                 ${p.choiceTask.submission.photoDataUrl ? `<div class="photo-preview-wrap"><img src="${p.choiceTask.submission.photoDataUrl}" alt="학생 제출 사진"></div>` : ''}
               </div>`
            : '<p style="color:#6B7A88;font-size:13px;">아직 선택 과제를 제출하지 않았습니다.</p>'
        }
      </div>

      <div class="detail-section">
        <h4>🕒 방학 하루 시간표 <span class="timestamp-tag ${isEdited(p.timetable) ? 'edited' : ''}">${renderTimestampBadge(p.timetable)}</span></h4>
        ${
          p.timetable && Array.isArray(p.timetable.items) && p.timetable.items.length > 0 && window.WINTER_TIMETABLE
            ? `<div style="display:grid;grid-template-columns:220px 1fr;gap:12px;align-items:center;">
                 <div>${window.WINTER_TIMETABLE.buildTimetableSvg(p.timetable.items, 210)}</div>
                 <ul style="list-style:none;font-size:12.5px;display:flex;flex-direction:column;gap:4px;">
                   ${[...p.timetable.items]
                     .sort((a, b) => a.start.localeCompare(b.start))
                     .map(
                       (it) => `<li style="display:flex;align-items:center;gap:6px;"><span class="tt-color-dot" style="background:${escapeHtml(it.color)};"></span><span>${escapeHtml(it.start)}~${escapeHtml(it.end)}</span><strong>${escapeHtml(it.label)}</strong></li>`
                     )
                     .join('')}
                 </ul>
               </div>`
            : '<p style="color:#6B7A88;font-size:13px;">아직 하루 시간표를 작성하지 않았습니다.</p>'
        }
      </div>

      <div class="detail-section">
        <h4>⭐ 버킷리스트 & 나와의 약속 <span class="timestamp-tag ${isEdited(p.bucketList) ? 'edited' : ''}">${renderTimestampBadge(p.bucketList)}</span></h4>
        ${bucketLines ? `<ul style="padding-left:18px;font-size:13.5px;line-height:1.7;">${bucketLines}</ul>` : '<p style="color:#6B7A88;font-size:13px;">아직 작성 전입니다.</p>'}
        ${(p.bucketList.promises || []).some(Boolean) ? `<div style="margin-top:8px;font-size:13px;"><strong>나와의 약속:</strong> ${p.bucketList.promises.filter(Boolean).map(escapeHtml).join(' / ')}</div>` : ''}
      </div>

      <div class="detail-section">
        <h4>📚 독서 기록표 (${p.readingLogs.length}권)</h4>
        ${readingHtml}
      </div>

      <div class="detail-section">
        <h4>
          <span>📅 습관 달력 (${habitKeys.length}일 기록)</span>
          ${habitKeys.length > 0 ? `<button type="button" class="btn btn-danger-outline btn-sm" id="teacherClearStudentHabitsBtn">이 학생 달력 모두 지우기</button>` : ''}
        </h4>
        ${habitHtml}
      </div>

      <div class="detail-section">
        <h4>🛡️ 안전 서약 <span class="timestamp-tag">${renderTimestampBadge(p.safetyPledge)}</span></h4>
        <div style="font-size:13.5px;">
          서약 서명: <strong>${p.safetyPledge.signedName ? escapeHtml(p.safetyPledge.signedName) + ' (완료 ✅)' : '미완료'}</strong>
        </div>
      </div>

      <div class="detail-section">
        <h4>☃️ 겨울 무한의 계단 기록</h4>
        <div style="font-size:13.5px;">
          최고 기록: <strong>${(p.game && p.game.bestFloor) || 0}층</strong> ·
          누적 도전: <strong>${(p.game && p.game.playCount) || 0}회</strong> ·
          교과 퀴즈 정답: <strong>${(p.game && p.game.quizSolved) || 0}문제</strong>
        </div>
      </div>
    `;

    const pBtn = document.getElementById('detailPrintStudentBtn');
    const dBtn = document.getElementById('detailDownloadStudentBtn');
    if (pBtn) {
      pBtn.hidden = false;
      pBtn.onclick = () => {
        if (window.WINTER_EXPORT) window.WINTER_EXPORT.printStudent(state, st, DATA);
      };
    }
    if (dBtn) {
      dBtn.hidden = false;
      dBtn.onclick = () => {
        if (window.WINTER_EXPORT) {
          window.WINTER_EXPORT.downloadStudentHtml(state, st, DATA);
          showToast(`${st.no}번 ${st.name} 학생 기록 파일을 저장했습니다! 💾`);
        }
      };
    }

    document.getElementById('studentDetailModal').hidden = false;

    let selectedStampId = CHEER_STAMPS[0].id;
    document.querySelectorAll('#detailStampPicker .stamp-option-btn').forEach((btn) => {
      btn.onclick = () => {
        selectedStampId = btn.dataset.stampId;
        document.querySelectorAll('#detailStampPicker .stamp-option-btn').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
      };
    });

    const sendCheer = () => {
      const msg = document.getElementById('detailCheerInput').value.trim();
      const stamp = CHEER_STAMPS.find((s) => s.id === selectedStampId) || CHEER_STAMPS[0];
      if (!st.plan.teacherCheers) st.plan.teacherCheers = [];
      st.plan.teacherCheers.unshift({
        id: 'cheer-' + Date.now(),
        stampId: stamp.id,
        icon: stamp.icon,
        stampLabel: stamp.label,
        message: msg || `${st.name} 학생, 겨울방학 계획 실천을 응원해요!`,
        createdAt: nowIso()
      });
      pushActivity(st, '선생님응원', '최초 작성', `${stamp.icon} ${stamp.label}${msg ? ` — ${msg}` : ''}`);
      saveState();
      syncStudentToCloud(st);
      renderTeacherDashboard();
      openStudentDetailModal(studentId);
      showToast(`${st.name} 학생에게 응원 도장을 보냈어요! 💌`);
    };

    document.getElementById('detailSendCheerBtn').onclick = sendCheer;
    document.getElementById('detailCheerInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') sendCheer();
    });

    const applyPenBtn = document.getElementById('detailApplyPenaltyBtn');
    if (applyPenBtn) {
      applyPenBtn.onclick = () => {
        const hrs = Number(document.getElementById('detailPenaltyHours').value) || 24;
        const reason = document.getElementById('detailPenaltyReason').value.trim();
        applyGamePenalty(st, hrs, reason);
        renderTeacherDashboard();
        openStudentDetailModal(studentId);
        showToast(`${st.name} 학생에게 ${hrs}시간 게임 이용 제한을 적용했습니다! 🚫`);
      };
    }
    const clearPenBtn = document.getElementById('detailClearPenaltyBtn');
    if (clearPenBtn) {
      clearPenBtn.onclick = () => {
        applyGamePenalty(st, 0, '');
        renderTeacherDashboard();
        openStudentDetailModal(studentId);
        showToast(`${st.name} 학생의 게임 제한을 즉시 해제했습니다! ✅`);
      };
    }

    document.querySelectorAll('[data-del-cheer]').forEach((btn) => {
      btn.onclick = () => {
        st.plan.teacherCheers = (st.plan.teacherCheers || []).filter((c) => c.id !== btn.dataset.delCheer);
        saveState();
        syncStudentToCloud(st);
        renderTeacherDashboard();
        openStudentDetailModal(studentId);
        showToast('응원 메시지를 삭제했습니다.');
      };
    });

    // 교사용 독서록 개별 삭제
    document.querySelectorAll('[data-teacher-del-reading]').forEach((btn) => {
      btn.onclick = () => {
        const rid = btn.dataset.teacherDelReading;
        const target = (st.plan.readingLogs || []).find((l) => l.id === rid);
        if (!confirm(`${st.name} 학생의 「${target ? target.title : '독서록'}」 기록을 삭제할까요?`)) return;
        st.plan.readingLogs = (st.plan.readingLogs || []).filter((l) => l.id !== rid);
        saveState();
        syncStudentToCloud(st);
        renderTeacherDashboard();
        openStudentDetailModal(studentId);
        showToast('독서 기록을 삭제했습니다.');
      };
    });

    // 교사용 습관 달력 개별 날짜 삭제
    document.querySelectorAll('[data-teacher-del-habit]').forEach((btn) => {
      btn.onclick = () => {
        const dateKey = btn.dataset.teacherDelHabit;
        if (!confirm(`${st.name} 학생의 ${dateKey} 습관 달력 기록을 삭제할까요?`)) return;
        delete st.plan.habitLogs[dateKey];
        saveState();
        syncStudentToCloud(st);
        renderTeacherDashboard();
        openStudentDetailModal(studentId);
        showToast(`${dateKey} 습관 기록을 삭제했습니다.`);
      };
    });

    // 교사용 학생 1명 습관 달력 전체 비우기
    const clearStHabitsBtn = document.getElementById('teacherClearStudentHabitsBtn');
    if (clearStHabitsBtn) {
      clearStHabitsBtn.onclick = () => {
        if (!confirm(`${st.name} 학생의 습관 달력 기록을 모두 삭제할까요?`)) return;
        st.plan.habitLogs = {};
        saveState();
        syncStudentToCloud(st);
        renderTeacherDashboard();
        openStudentDetailModal(studentId);
        showToast(`${st.name} 학생의 습관 달력을 모두 비웠습니다.`);
      };
    }
  }

  // ---------- 학생 명단 관리 (양식 다운로드 · CSV 업로드 · 붙여넣기) ----------
  function downloadRosterTemplate() {
    const rows = [
      ['번호', '이름', '비밀번호(PIN)'],
      ['1', '김하늘', generateDefaultPin(state, 1)],
      ['2', '이바다', generateDefaultPin(state, 2)],
      ['23', '박별', generateDefaultPin(state, 23)]
    ];
    const csv = '\uFEFF' + rows.map((r) => r.join(',')).join('\r\n') + '\r\n';
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.grade}_${state.className}_학생명단_등록양식.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('명단 등록 양식(CSV)을 내려받았습니다! 엑셀에서 편집 후 올려주세요 📥');
  }

  function handleRosterFileUpload(event) {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const buf = reader.result;
      let text = '';
      try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
      } catch (e) {
        // Windows 한글 엑셀 기본 저장(EUC-KR/CP949) 자동 지원
        text = new TextDecoder('euc-kr').decode(buf);
      }
      text = text.replace(/^\uFEFF/, '').trim();
      document.getElementById('bulkStudentTextarea').value = text;
      updateBulkPreview();
      const replace = document.getElementById('bulkReplaceCheck').checked;
      const maxNo = state.students.reduce((m, s) => Math.max(m, s.no), 0);
      const parsed = parseBulkStudents(text, replace ? 1 : maxNo + 1);
      showToast(`파일에서 ${parsed.length}명을 불러왔어요! 확인 후 ‘일괄 등록하기’를 눌러주세요.`);
      event.target.value = '';
    };
    reader.readAsArrayBuffer(file);
  }

  function parseBulkStudents(rawText, startNo = 1) {
    const lines = String(rawText || '')
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const parsed = [];
    let autoNo = startNo;
    lines.forEach((line, idx) => {
      // 첫 줄이 헤더(번호,이름,...)인 경우 자동 건너뛰기
      const normalizedHeader = line.replace(/["'\s]/g, '');
      if (idx === 0 && (normalizedHeader.startsWith('번호,이름') || normalizedHeader.startsWith('번호\t이름') || normalizedHeader === '이름')) {
        return;
      }

      // 1) CSV 또는 탭 구분 (예: 1,김하늘,2580 / 1\t김하늘\t1234)
      if (line.includes(',') || line.includes('\t')) {
        const cols = line.split(/[,\t]/).map((c) => c.replace(/^["']|["']$/g, '').trim());
        const firstNum = parseInt(cols[0], 10);
        if (!Number.isNaN(firstNum) && cols[1]) {
          const pin = cols[2] && /^\d{4,5}$/.test(cols[2]) ? cols[2] : '';
          parsed.push({ no: firstNum, name: cols[1], pin });
          autoNo = Math.max(autoNo, firstNum + 1);
          return;
        }
        if (cols[0]) {
          const pin = cols[1] && /^\d{4,5}$/.test(cols[1]) ? cols[1] : '';
          parsed.push({ no: autoNo++, name: cols[0], pin });
          return;
        }
      }

      // 2) 공백 구분 ("1 김하늘", "1번 김하늘", "1. 김하늘 4601")
      const m = line.match(/^(\d{1,2})\s*(?:번|[.-])?\s+([^\s]+)(?:\s+(\d{4,5}))?$/);
      if (m) {
        const no = parseInt(m[1], 10);
        const name = m[2].trim();
        const pin = m[3] || '';
        if (name) {
          parsed.push({ no, name, pin });
          autoNo = Math.max(autoNo, no + 1);
          return;
        }
      }

      // 3) 이름만 한 줄에 있는 경우
      const cleanName = line.replace(/^[-•*]\s*/, '').trim();
      if (cleanName) {
        parsed.push({ no: autoNo++, name: cleanName, pin: '' });
      }
    });
    return parsed;
  }

  function updateBulkPreview() {
    const raw = document.getElementById('bulkStudentTextarea').value;
    const replace = document.getElementById('bulkReplaceCheck').checked;
    const maxNo = state.students.reduce((m, s) => Math.max(m, s.no), 0);
    const list = parseBulkStudents(raw, replace ? 1 : maxNo + 1);
    document.getElementById('bulkPreviewCount').textContent = `${list.length}명 인식됨`;
  }

  function importBulkStudents() {
    const raw = document.getElementById('bulkStudentTextarea').value;
    const replace = document.getElementById('bulkReplaceCheck').checked;
    const customDefaultPin = document.getElementById('bulkDefaultPin').value.trim().slice(0, 5);
    const maxNo = state.students.reduce((m, s) => Math.max(m, s.no), 0);
    const parsed = parseBulkStudents(raw, replace ? 1 : maxNo + 1);

    if (parsed.length === 0) {
      showToast('붙여넣은 명단에서 학생 이름을 찾지 못했어요.');
      return;
    }

    // 중복 번호 사전 검증 (실제 출석번호 어긋남 방지)
    const seenInImport = new Set();
    const dupNos = [];
    parsed.forEach((item) => {
      if (seenInImport.has(item.no)) dupNos.push(item.no);
      seenInImport.add(item.no);
    });
    if (dupNos.length > 0) {
      showToast(`⚠️ 명단에 중복된 번호(${[...new Set(dupNos)].join(', ')}번)가 있습니다. 수정 후 다시 등록해 주세요.`);
      return;
    }

    if (!replace) {
      const existingNos = new Set(state.students.map((s) => s.no));
      const conflictNos = parsed.filter((p) => existingNos.has(p.no)).map((p) => p.no);
      if (conflictNos.length > 0) {
        showToast(`⚠️ 이미 등록된 번호(${conflictNos.join(', ')}번)와 겹칩니다. 번호를 확인해 주세요.`);
        return;
      }
    } else if (state.students.length > 0) {
      const hasAnyRecord = state.students.some((s) => getStudentMetrics(s).lastAt);
      const warnMsg = hasAnyRecord
        ? `기존 학생 ${state.students.length}명과 작성된 기록이 모두 삭제되고 새 명단 ${parsed.length}명으로 교체됩니다.\n정말 교체하시겠습니까?`
        : `기존 학생 ${state.students.length}명을 지우고 새 명단 ${parsed.length}명으로 교체할까요?`;
      if (!confirm(warnMsg)) return;
      state.students = [];
      state.activityLogs = [];
    }

    const newlyAdded = [];
    parsed.forEach((item, idx) => {
      const no = item.no;
      const pin = item.pin || customDefaultPin || generateDefaultPin(state, no);
      const newSt = {
        id: `st-${rootState.activeClassId}-${Date.now()}-${idx}`,
        no,
        name: item.name,
        pin,
        plan: createEmptyPlan()
      };
      state.students.push(newSt);
      newlyAdded.push(newSt);
    });

    saveState();
    if (cloudConnected && SB) {
      const op = replace
        ? SB.replaceClassStudents(rootState.activeClassId, state.students, true)
        : SB.insertStudentsBatch(rootState.activeClassId, newlyAdded);
      op.catch((err) => {
        console.error('Supabase 명단 일괄 저장 오류:', err);
        showToast('⚠️ 클라우드 명단 저장 중 오류가 발생했습니다.');
      });
    }
    document.getElementById('bulkStudentTextarea').value = '';
    updateBulkPreview();
    renderManageStudentList();
    renderTeacherDashboard();
    showToast(`학생 ${newlyAdded.length}명을 일괄 등록했습니다! (${customDefaultPin ? `기본 PIN: ${customDefaultPin}` : '학번 PIN 자동 적용'})`);
  }

  function openManageStudentsModal() {
    document.getElementById('bulkStudentTextarea').value = '';
    document.getElementById('editClassSchool').value = state.school || '상탄초등학교';
    document.getElementById('editClassGrade').value = state.grade || '4학년';
    document.getElementById('editClassName').value = state.className || '1반';
    document.getElementById('editTeacherPin').value = state.teacherPin || DEFAULT_TEACHER_PIN;
    document.getElementById('minReadingCharsInput').value = getMinReadingChars();
    updateBulkPreview();
    renderManageStudentList();
    document.getElementById('manageStudentsModal').hidden = false;
  }

  function saveClassInfo() {
    const school = document.getElementById('editClassSchool').value.trim();
    const grade = document.getElementById('editClassGrade').value.trim();
    const className = document.getElementById('editClassName').value.trim();
    const pin = document.getElementById('editTeacherPin').value.trim();
    if (!school || !grade || !className) {
      showToast('학교명, 학년, 반 이름을 모두 입력해 주세요.');
      return;
    }
    state.school = school;
    state.grade = grade;
    state.className = className;
    if (pin) state.teacherPin = pin;
    saveState();
    syncClassToCloud(state);
    renderApp();
    showToast(`반 정보가 '${getClassDisplayLabel(state)}'로 저장되었습니다!`);
  }

  function createNewClass() {
    const school = document.getElementById('newClassSchoolInput').value.trim() || '상탄초등학교';
    const grade = document.getElementById('newClassGradeInput').value.trim() || '4학년';
    const className = document.getElementById('newClassNameInput').value.trim();
    const pin = document.getElementById('newClassPinInput').value.trim() || DEFAULT_TEACHER_PIN;
    if (!className) {
      showToast('반 이름을 입력해 주세요! (예: 6반)');
      return;
    }
    const id = 'cls-' + Date.now().toString(36);
    const newCls = createEmptyClass(id, school, grade, className, pin);
    rootState.classes[id] = newCls;
    syncClassToCloud(newCls);
    closeModal('newClassModal');
    document.getElementById('newClassNameInput').value = '';
    selectClass(id);
  }

  function copyClassLink() {
    const url = new URL(window.location.href);
    url.searchParams.set('class', rootState.activeClassId);
    const link = url.toString();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).then(
        () => showToast(`${state.grade} ${state.className} 전용 링크를 복사했습니다! 🔗`),
        () => prompt('아래 반 전용 링크를 복사해 학생들에게 공유하세요:', link)
      );
    } else {
      prompt('아래 반 전용 링크를 복사해 학생들에게 공유하세요:', link);
    }
  }

  function saveMinReadingChars() {
    const val = parseInt(document.getElementById('minReadingCharsInput').value, 10);
    if (Number.isNaN(val) || val < 10 || val > 200) {
      showToast('최소 글자 수는 10~200자 사이로 입력해 주세요.');
      return;
    }
    if (!state.settings) state.settings = {};
    state.settings.minReadingChars = val;
    saveState();
    syncClassToCloud(state);
    showToast(`독서록 최소 글자 수를 ${val}자(공백 제외)로 설정했습니다!`);
  }

  function renderManageStudentList() {
    const wrap = document.getElementById('manageStudentList');
    const sorted = [...state.students].sort((a, b) => a.no - b.no);
    wrap.innerHTML = sorted
      .map(
        (st) => `
      <div class="manage-student-row">
        <div><strong>${st.no}번 ${escapeHtml(st.name)}</strong> <span style="font-size:12px;color:#5B6B79;">(PIN: ${escapeHtml(st.pin)})</span></div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn btn-outline btn-sm" data-reset-pin="${st.id}">PIN 초기화</button>
          <button type="button" class="btn btn-danger-outline btn-sm" data-remove-student="${st.id}">삭제</button>
        </div>
      </div>
    `
      )
      .join('');

    wrap.querySelectorAll('[data-reset-pin]').forEach((btn) => {
      btn.onclick = () => {
        const st = state.students.find((s) => s.id === btn.dataset.resetPin);
        if (!st) return;
        st.pin = generateDefaultPin(state, st.no);
        saveState();
        syncStudentToCloud(st);
        renderManageStudentList();
        showToast(`${st.name} 학생 PIN을 학번(${st.pin})으로 초기화했습니다.`);
      };
    });

    wrap.querySelectorAll('[data-remove-student]').forEach((btn) => {
      btn.onclick = () => {
        const target = state.students.find((s) => s.id === btn.dataset.removeStudent);
        if (!target) return;
        if (!confirm(`${target.no}번 ${target.name} 학생과 해당 학생의 모든 기록을 삭제할까요?`)) return;
        state.students = state.students.filter((s) => s.id !== btn.dataset.removeStudent);
        saveState();
        if (cloudConnected && SB) {
          SB.deleteStudent(target.id).catch((err) => console.error('학생 삭제 오류:', err));
        }
        renderManageStudentList();
        renderTeacherDashboard();
        showToast('학생을 명단에서 삭제했습니다.');
      };
    });
  }

  function addStudent() {
    const no = parseInt(document.getElementById('newStudentNo').value, 10);
    const name = document.getElementById('newStudentName').value.trim();
    const rawPin = document.getElementById('newStudentPin').value.trim().slice(0, 5);
    if (!no || !name) {
      showToast('번호와 이름을 입력해 주세요.');
      return;
    }
    if (state.students.some((s) => s.no === no)) {
      showToast('이미 등록된 번호입니다.');
      return;
    }
    const pin = rawPin || generateDefaultPin(state, no);
    const newSt = {
      id: `st-${rootState.activeClassId}-${Date.now()}`,
      no,
      name,
      pin,
      plan: createEmptyPlan()
    };
    state.students.push(newSt);
    saveState();
    syncStudentToCloud(newSt);
    document.getElementById('newStudentNo').value = '';
    document.getElementById('newStudentName').value = '';
    document.getElementById('newStudentPin').value = '';
    renderManageStudentList();
    renderTeacherDashboard();
    showToast(`${no}번 ${name} 학생을 추가했습니다. (PIN: ${pin})`);
  }

  function exportCsv() {
    const rows = [['번호', '이름', '버킷리스트(%)', '독서권수', '습관실천일', '안전서약', '최초기록일시', '최종수정일시', '총수정횟수']];
    [...state.students]
      .sort((a, b) => a.no - b.no)
      .forEach((st) => {
        const m = getStudentMetrics(st);
        rows.push([
          st.no,
          st.name,
          m.bucketPct,
          m.readingCount,
          m.habitCount,
          m.pledgeDone ? '완료' : '미완료',
          formatDateTime(m.firstAt),
          formatDateTime(m.lastAt),
          m.totalEdits
        ]);
      });

    const csv = '\uFEFF' + rows.map((r) => r.map((v) => sanitizeCsvCell(v)).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${state.grade}_${state.className}_겨울방학_기록현황_${todayLocalYmd()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('엑셀(CSV) 현황표를 다운로드했습니다!');
  }

  function closeModal(id) {
    document.getElementById(id).hidden = true;
  }

  // ---------- 이벤트 바인딩 ----------
  function bindEvents() {
    document.getElementById('classSelect').onchange = (e) => selectClass(e.target.value);
    document.getElementById('loginClassSelect').onchange = (e) => selectClass(e.target.value);
    document.getElementById('openNewClassModalBtn').onclick = () => {
      document.getElementById('newClassModal').hidden = false;
      document.getElementById('newClassNameInput').focus();
    };
    document.getElementById('createClassBtn').onclick = createNewClass;
    document.getElementById('copyClassLinkBtn').onclick = copyClassLink;
    document.getElementById('copyClassLinkBtn2').onclick = copyClassLink;
    document.getElementById('saveClassInfoBtn').onclick = saveClassInfo;

    document.getElementById('studentLoginBtn').onclick = handleStudentLogin;
    document.getElementById('studentPinInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleStudentLogin();
    });

    document.getElementById('teacherLoginBtn').onclick = handleTeacherLogin;
    document.getElementById('teacherPinInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') handleTeacherLogin();
    });

    document.getElementById('studentTabs').querySelectorAll('.tab-btn').forEach((btn) => {
      btn.onclick = () => {
        document.querySelectorAll('#studentTabs .tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
      };
    });

    document.getElementById('saveChoiceTaskBtn').onclick = saveChoiceTask;
    document.getElementById('choiceSubmitPhotoInput').onchange = handleChoicePhotoSelect;
    document.getElementById('removeChoicePhotoBtn').onclick = () => {
      pendingChoicePhotoDataUrl = '';
      document.getElementById('choiceSubmitPhotoInput').value = '';
      updateChoicePhotoPreview('');
    };
    document.getElementById('choiceSubmitFileInput').onchange = handleChoiceDocFileSelect;
    document.getElementById('removeChoiceFileBtn').onclick = () => {
      const oldPath = pendingChoiceAttachment && pendingChoiceAttachment.path;
      if (oldPath && cloudConnected && SB && typeof SB.deleteChoiceFile === 'function') {
        SB.deleteChoiceFile(oldPath).catch(() => {});
      }
      pendingChoiceAttachment = null;
      document.getElementById('choiceSubmitFileInput').value = '';
      updateChoiceFilePreview(null);
    };
    document.getElementById('submitChoiceWorkBtn').onclick = submitChoiceWork;
    document.getElementById('cancelChoiceSubmitBtn').onclick = cancelChoiceSubmission;
    document.getElementById('ttAddBtn').onclick = addTimetableItem;
    document.getElementById('ttClearAllBtn').onclick = clearAllTimetableItems;
    document.getElementById('timetableSavePngBtn').onclick = () => {
      const st = getActiveStudent();
      const svg = document.querySelector('#timetableSvgWrap svg');
      if (st && svg && window.WINTER_TIMETABLE) {
        window.WINTER_TIMETABLE.downloadSvgAsPng(svg, `${state.grade}_${state.className}_${st.no}번_${st.name}_하루시간표.png`);
        showToast('하루 시간표 이미지(PNG)를 저장했어요! 🖼️');
      }
    };
    document.getElementById('saveBucketBtn').onclick = saveBucketList;
    document.getElementById('openReadingModalBtn').onclick = () => openReadingModal(null, '');
    document.getElementById('readingThoughtInput').oninput = updateReadingCharMeter;
    document.getElementById('saveReadingBtn').onclick = saveReadingLog;
    document.getElementById('deleteReadingBtn').onclick = deleteReadingLog;
    document.getElementById('bookSearchInput').oninput = renderRecommendedBooks;

    document.querySelectorAll('.month-switcher button').forEach((btn) => {
      btn.onclick = () => {
        activeCalendarMonth = btn.dataset.month;
        const st = getActiveStudent();
        if (st) renderCalendarTab(st);
      };
    });

    document.getElementById('saveHabitBtn').onclick = saveHabitLog;
    document.getElementById('deleteHabitBtn').onclick = deleteHabitLog;
    document.getElementById('savePledgeBtn').onclick = savePledge;

    document.getElementById('studentPrintBtn').onclick = () => {
      const st = getActiveStudent();
      if (st && window.WINTER_EXPORT) window.WINTER_EXPORT.printStudent(state, st, DATA);
    };
    document.getElementById('studentDownloadBtn').onclick = () => {
      const st = getActiveStudent();
      if (st && window.WINTER_EXPORT) {
        window.WINTER_EXPORT.downloadStudentHtml(state, st, DATA);
        showToast('내 겨울방학 계획서 파일을 저장했어요! 💾');
      }
    };

    document.getElementById('changePinBtn').onclick = () => {
      const st = getActiveStudent();
      if (!st) return;
      const nextPin = prompt('새로 사용할 숫자 비밀번호(4~5자리)를 입력하세요:', st.pin);
      if (nextPin === null) return;
      if (!/^\d{4,5}$/.test(nextPin.trim())) {
        showToast('숫자 4~5자리로 입력해 주세요! (예: 4623)');
        return;
      }
      st.pin = nextPin.trim();
      saveState();
      syncStudentToCloud(st);
      showToast('비밀번호가 변경되었어요! 🔒');
    };

    document.getElementById('teacherSearchInput').oninput = renderTeacherDashboard;
    document.getElementById('teacherTabs').querySelectorAll('[data-teacher-tab]').forEach((btn) => {
      btn.onclick = () => {
        document.querySelectorAll('#teacherTabs .tab-btn').forEach((b) => b.classList.remove('active'));
        document.querySelectorAll('.teacher-tab-panel').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById('teacher-tab-' + btn.dataset.teacherTab).classList.add('active');
        if (btn.dataset.teacherTab === 'timetables') renderTeacherTimetableGallery();
        if (btn.dataset.teacherTab === 'buckets') renderTeacherBucketGallery();
      };
    });
    document.getElementById('ttGalleryOnlyFilled').onchange = renderTeacherTimetableGallery;
    document.getElementById('bucketItemFilterSelect').onchange = renderTeacherBucketGallery;
    document.getElementById('bucketGalleryOnlyFilled').onchange = renderTeacherBucketGallery;
    document.getElementById('manageStudentsBtn').onclick = openManageStudentsModal;
    document.getElementById('addStudentBtn').onclick = addStudent;
    document.getElementById('downloadTemplateBtn').onclick = downloadRosterTemplate;
    document.getElementById('uploadRosterFileInput').onchange = handleRosterFileUpload;
    document.getElementById('bulkStudentTextarea').oninput = updateBulkPreview;
    document.getElementById('bulkReplaceCheck').onchange = updateBulkPreview;
    document.getElementById('bulkImportBtn').onclick = importBulkStudents;
    document.getElementById('saveMinCharsBtn').onclick = saveMinReadingChars;
    document.getElementById('clearClassHabitsBtn').onclick = () => {
      if (!confirm(`${state.grade} ${state.className} 전체 학생(${state.students.length}명)의 습관 달력 기록을 모두 비울까요?\n(시간표·버킷리스트·독서록·과제는 그대로 유지됩니다)`)) {
        return;
      }
      state.students.forEach((st) => {
        if (st.plan && st.plan.habitLogs && Object.keys(st.plan.habitLogs).length > 0) {
          st.plan.habitLogs = {};
          syncStudentToCloud(st);
        }
      });
      state.activityLogs = (state.activityLogs || []).filter((l) => l.section !== '습관달력');
      saveState();
      renderTeacherDashboard();
      showToast(`${state.grade} ${state.className} 전체 습관 달력을 비웠습니다! 🧹`);
    };
    document.getElementById('printAllStudentsBtn').onclick = () => {
      if (!window.WINTER_EXPORT) return;
      if (!window.WINTER_EXPORT.printAllStudents(state, DATA)) {
        showToast('출력할 학생 명단이 없습니다.');
      }
    };
    document.getElementById('downloadAllStudentsBtn').onclick = () => {
      if (!window.WINTER_EXPORT) return;
      if (window.WINTER_EXPORT.downloadAllStudentsHtml(state, DATA)) {
        showToast(`${state.grade} ${state.className} 전체 학생 자료 파일을 저장했습니다! 📦`);
      } else {
        showToast('저장할 학생 명단이 없습니다.');
      }
    };
    document.getElementById('exportCsvBtn').onclick = exportCsv;

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.onclick = () => closeModal(btn.dataset.closeModal);
    });

    document.querySelectorAll('.modal-backdrop').forEach((bd) => {
      bd.addEventListener('click', (e) => {
        if (e.target === bd) bd.hidden = true;
      });
    });

    // 다른 탭에서 저장 시 실시간 반영
    const syncFromExternal = () => {
      const prevCheers = session.role === 'student' ? (getActiveStudent()?.plan?.teacherCheers?.length || 0) : 0;
      const curClassId = rootState.activeClassId;
      rootState = loadOrSeedRootState();
      if (rootState.classes[curClassId]) rootState.activeClassId = curClassId;
      state = getActiveClass();
      if (session.role === 'teacher') {
        renderTeacherDashboard();
        showToast('⚡ 새 학생 기록이 실시간 반영되었습니다!');
      } else if (session.role === 'student') {
        const st = getActiveStudent();
        if (st) {
          const nextCheers = (st.plan.teacherCheers || []).length;
          // 학생 입력칸(버킷리스트·선택과제·안전서약 등) 보호: 응원 도장과 랭킹만 부분 갱신
          renderStudentCheers(st);
          const rRank = document.getElementById('studentReadingRanking');
          if (rRank) rRank.innerHTML = buildRankingHtml('reading');
          const hRank = document.getElementById('studentHabitRanking');
          if (hRank) hRank.innerHTML = buildRankingHtml('habit');
          const gRank = document.getElementById('studentGameRanking');
          if (gRank) gRank.innerHTML = buildRankingHtml('game');
          if (nextCheers > prevCheers) {
            showToast('💌 선생님께서 새 응원 도장을 보내주셨어요!');
          }
        }
      }
    };

    if (channel) {
      channel.onmessage = (ev) => {
        if (ev.data && ev.data.type === 'STATE_UPDATED') syncFromExternal();
      };
    }
    window.addEventListener('storage', (ev) => {
      if (ev.key === STORAGE_KEY) syncFromExternal();
    });
  }

  bindEvents();
  renderApp();
  bootstrapCloud();
})();
