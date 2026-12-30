// 24시간 원형 방학 하루 시간표 (겨울방학 생활계획표) 모듈
(function () {
  'use strict';

  const QUICK_PRESETS = [
    { label: '일어나 씻기', color: '#FFD166', cat: 'life' },
    { label: '아침먹기', color: '#F99D5C', cat: 'life' },
    { label: '공부하기', color: '#2EB7D8', cat: 'study' },
    { label: '책읽기', color: '#64A9F7', cat: 'study' },
    { label: '숙제하기', color: '#6ED0A6', cat: 'study' },
    { label: '점심먹기', color: '#F57EA9', cat: 'life' },
    { label: '신나게 놀기', color: '#F7C948', cat: 'play' },
    { label: '운동하기', color: '#2EC496', cat: 'play' },
    { label: '가족과 놀기', color: '#A78BFA', cat: 'play' },
    { label: '저녁먹기', color: '#F26B6B', cat: 'life' },
    { label: '티비·쉬기', color: '#8CC5E3', cat: 'play' },
    { label: '잠자기', color: '#6979D9', cat: 'sleep' }
  ];

  const PALETTE = [
    '#FFD166', '#F99D5C', '#2EB7D8', '#64A9F7', '#6ED0A6', '#F57EA9', '#F7C948',
    '#2EC496', '#A78BFA', '#F26B6B', '#8CC5E3', '#6979D9', '#94A3B8', '#52B788'
  ];

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function timeToMin(hhmm) {
    const [h, m] = String(hhmm || '00:00').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function durationMin(start, end) {
    const s = timeToMin(start);
    const e = timeToMin(end);
    if (e === s) return 0;
    return e > s ? e - s : 1440 - s + e;
  }

  function isOvernight(start, end) {
    return timeToMin(end) <= timeToMin(start);
  }

  function classifyCategory(label) {
    const s = String(label || '');
    if (/잠|수면|취침|자기/.test(s)) return 'sleep';
    if (/공부|책|독서|숙제|문제|학습|영어|수학|일기|프로젝트/.test(s)) return 'study';
    if (/운동|줄넘기|놀|가족|티비|TV|게임|쉬기|휴식|산책|그림|만들기|취미/.test(s)) return 'play';
    return 'life';
  }

  function polarToCartesian(cx, cy, r, angleDeg) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: cx + r * Math.cos(rad),
      y: cy + r * Math.sin(rad)
    };
  }

  function buildWedgePath(cx, cy, rOuter, rInner, startDeg, endDeg) {
    const sweep = endDeg - startDeg;
    if (sweep >= 359.9) {
      return `M ${cx} ${cy - rOuter} A ${rOuter} ${rOuter} 0 1 1 ${cx - 0.01} ${cy - rOuter} Z M ${cx} ${cy - rInner} A ${rInner} ${rInner} 0 1 0 ${cx - 0.01} ${cy - rInner} Z`;
    }
    const largeArc = sweep > 180 ? 1 : 0;
    const p1 = polarToCartesian(cx, cy, rOuter, startDeg);
    const p2 = polarToCartesian(cx, cy, rOuter, endDeg);
    const p3 = polarToCartesian(cx, cy, rInner, endDeg);
    const p4 = polarToCartesian(cx, cy, rInner, startDeg);
    return [
      `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`,
      `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`,
      `L ${p3.x.toFixed(2)} ${p3.y.toFixed(2)}`,
      `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x.toFixed(2)} ${p4.y.toFixed(2)}`,
      'Z'
    ].join(' ');
  }

  function buildTimetableSvg(items, size = 360) {
    const cx = 200;
    const cy = 200;
    const rOuter = 154;
    const rInner = 34;

    // 24시간 바깥 눈금 + 숫자
    let ticksHtml = '';
    for (let h = 0; h < 24; h++) {
      const deg = h * 15;
      const pOuter = polarToCartesian(cx, cy, rOuter, deg);
      const pTick = polarToCartesian(cx, cy, rOuter + 5, deg);
      const pLabel = polarToCartesian(cx, cy, rOuter + 18, deg);
      ticksHtml += `<line x1="${pOuter.x.toFixed(1)}" y1="${pOuter.y.toFixed(1)}" x2="${pTick.x.toFixed(1)}" y2="${pTick.y.toFixed(1)}" stroke="#9CB6C9" stroke-width="1.2"/>`;
      ticksHtml += `<text x="${pLabel.x.toFixed(1)}" y="${pLabel.y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="11.5" font-weight="700" fill="#466075" font-family="Noto Sans KR, Malgun Gothic, sans-serif">${h}</text>`;
    }

    // 배경 빈 원판 (24등분 점선 가이드)
    let bgLines = '';
    for (let h = 0; h < 24; h++) {
      const deg = h * 15;
      const p1 = polarToCartesian(cx, cy, rInner, deg);
      const p2 = polarToCartesian(cx, cy, rOuter, deg);
      bgLines += `<line x1="${p1.x.toFixed(1)}" y1="${p1.y.toFixed(1)}" x2="${p2.x.toFixed(1)}" y2="${p2.y.toFixed(1)}" stroke="#E6EFF6" stroke-width="1" stroke-dasharray="2 2"/>`;
    }

    // 활동 조각 렌더링
    let slicesHtml = '';
    (items || []).forEach((item) => {
      const sMin = timeToMin(item.start);
      const dur = durationMin(item.start, item.end);
      if (dur <= 0) return;

      const startDeg = (sMin / 1440) * 360;
      const sweepDeg = (dur / 1440) * 360;
      const endDeg = startDeg + sweepDeg;

      // 360도를 넘는 경우(자정 통과) 두 조각으로 분할하지 않고 그대로 경로 계산 가능 (polarToCartesian은 360+도 정상 처리)
      const path = buildWedgePath(cx, cy, rOuter, rInner, startDeg, endDeg);
      slicesHtml += `<path d="${path}" fill="${esc(item.color || '#64A9F7')}" stroke="#FFFFFF" stroke-width="1.8" opacity="0.94"><title>${esc(item.start)}~${esc(item.end)} ${esc(item.label)}</title></path>`;

      // 텍스트 라벨 (최소 30분 이상 조각에 표시)
      if (dur >= 30) {
        const midDeg = startDeg + sweepDeg / 2;
        const labelRadius = dur >= 90 ? (rOuter + rInner) * 0.52 : (rOuter + rInner) * 0.62;
        const pt = polarToCartesian(cx, cy, labelRadius, midDeg);
        const fontSize = dur >= 120 ? 13 : dur >= 60 ? 11 : 9.2;
        const textColor = '#1E2D3B';
        const shortText = item.label.length > 8 && dur < 90 ? item.label.slice(0, 7) + '…' : item.label;
        slicesHtml += `<text x="${pt.x.toFixed(1)}" y="${pt.y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="${fontSize}" font-weight="700" fill="${textColor}" font-family="Noto Sans KR, Malgun Gothic, sans-serif">${esc(shortText)}</text>`;
      }
    });

    return `
      <svg viewBox="0 0 400 400" width="${size}" height="${size}" style="max-width:100%;height:auto;display:block;margin:0 auto;" xmlns="http://www.w3.org/2000/svg">
        <circle cx="${cx}" cy="${cy}" r="${rOuter}" fill="#F8FBFE" stroke="#C5DFF0" stroke-width="2"/>
        ${bgLines}
        ${slicesHtml}
        ${ticksHtml}
        <circle cx="${cx}" cy="${cy}" r="${rInner}" fill="#FFFFFF" stroke="#3B7EA1" stroke-width="2"/>
        <text x="${cx}" y="${cy - 7}" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700" fill="#254E70" font-family="Noto Sans KR, Malgun Gothic, sans-serif">하루</text>
        <text x="${cx}" y="${cy + 9}" text-anchor="middle" dominant-baseline="central" font-size="11" font-weight="700" fill="#3B7EA1" font-family="Noto Sans KR, Malgun Gothic, sans-serif">24시간</text>
      </svg>
    `;
  }

  function computeBalance(items) {
    const totals = { study: 0, play: 0, sleep: 0, life: 0 };
    (items || []).forEach((it) => {
      const cat = it.cat || classifyCategory(it.label);
      totals[cat] = (totals[cat] || 0) + durationMin(it.start, it.end);
    });
    return totals;
  }

  function formatHours(mins) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (h === 0 && m === 0) return '0시간';
    if (m === 0) return `${h}시간`;
    if (h === 0) return `${m}분`;
    return `${h}시간 ${m}분`;
  }

  function buildTimeOptionsHtml(defaultVal) {
    let html = '';
    for (let h = 0; h < 24; h++) {
      for (const m of [0, 30]) {
        const v = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
        html += `<option value="${v}" ${v === defaultVal ? 'selected' : ''}>${v}</option>`;
      }
    }
    return html;
  }

  function downloadSvgAsPng(svgEl, filename) {
    if (!svgEl) return;
    const xml = new XMLSerializer().serializeToString(svgEl);
    const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      const cv = document.createElement('canvas');
      cv.width = 800;
      cv.height = 880;
      const ctx = cv.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.fillStyle = '#254E70';
      ctx.font = 'bold 34px "Malgun Gothic", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('겨울방학 하루 생활계획표', 400, 56);
      ctx.drawImage(img, 40, 80, 720, 720);
      URL.revokeObjectURL(url);
      const a = document.createElement('a');
      a.href = cv.toDataURL('image/png');
      a.download = filename;
      a.click();
    };
    img.src = url;
  }

  window.WINTER_TIMETABLE = {
    QUICK_PRESETS,
    PALETTE,
    buildTimetableSvg,
    buildTimeOptionsHtml,
    computeBalance,
    formatHours,
    durationMin,
    isOvernight,
    classifyCategory,
    downloadSvgAsPng
  };
})();
