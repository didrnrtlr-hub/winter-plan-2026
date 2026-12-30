// 학생 개별 및 학급 전체 겨울방학 계획서 인쇄 / PDF / HTML 파일 저장 모듈
(function () {
  'use strict';

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtDateTime(iso) {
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

  function fmtStamp(meta) {
    if (!meta || !meta.createdAt) return '미작성';
    if (meta.editCount > 0 && meta.updatedAt && meta.updatedAt !== meta.createdAt) {
      return `작성 ${fmtDateTime(meta.createdAt)} / 수정 ${fmtDateTime(meta.updatedAt)} (${meta.editCount}회)`;
    }
    return `작성 ${fmtDateTime(meta.createdAt)}`;
  }

  function todayYmd() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function buildStudentBodyHtml(cls, st, data) {
    const p = st.plan || {};
    const commonItems = (p.commonTasks && p.commonTasks.items) || {};
    const choice = p.choiceTask || {};
    const bucket = p.bucketList || { values: {}, promises: ['', '', ''] };
    const readingLogs = [...(p.readingLogs || [])].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    const habitLogs = p.habitLogs || {};
    const habitKeys = Object.keys(habitLogs).sort();
    const completedHabits = habitKeys.filter((k) => habitLogs[k] && habitLogs[k].completed).length;
    const safetyItems = (p.safetyChecks && p.safetyChecks.items) || {};
    const totalSafety = data.safetyCategories.reduce((acc, c) => acc + c.items.length, 0);
    const checkedSafety = Object.values(safetyItems).filter(Boolean).length;
    const pledge = p.safetyPledge || {};
    const cheers = p.teacherCheers || [];

    const commonHtml = data.commonTasks
      .map((t) => `<li>${commonItems[t.id] ? '☑' : '☐'} ${esc(t.label)}</li>`)
      .join('');

    const choiceTitle = data.choiceTasks.find((c) => c.id === choice.type)?.title || '미선택';

    const bucketHtml = data.bucketPrompts
      .map((item, idx) => {
        const v = (bucket.values && bucket.values[item.id]) || '';
        const nv = (bucket.values && bucket.values[item.id + '_num']) || '';
        let line = '';
        if (item.onlyNum) {
          line = `${item.prefix} <span class="val">${esc(nv || '___')}</span>${item.suffix}`;
        } else if (item.hasNum) {
          line = `${item.prefix} <span class="val">${esc(nv || '___')}</span>${item.mid} <span class="val">${esc(v || '___________')}</span> ${item.suffix}`;
        } else {
          line = `${item.prefix} <span class="val">${esc(v || '________________')}</span> ${item.suffix}`;
        }
        return `<li><span class="num">${idx + 1}</span><span>${line}</span></li>`;
      })
      .join('');

    const promisesHtml = [0, 1, 2]
      .map((i) => `<li><span class="num cream">${i + 1}</span><span>${esc((bucket.promises && bucket.promises[i]) || '(미작성)')}</span></li>`)
      .join('');

    const readingRowsHtml =
      readingLogs.length === 0
        ? `<tr><td colspan="5" style="text-align:center;color:#7B8A97;padding:12px;">작성된 독서 기록이 없습니다.</td></tr>`
        : readingLogs
            .map(
              (r, i) => `
          <tr>
            <td style="text-align:center;font-weight:700;">${i + 1}</td>
            <td style="text-align:center;white-space:nowrap;">${esc(r.date)}</td>
            <td style="font-weight:700;">${esc(r.title)}</td>
            <td style="white-space:pre-wrap;">${esc(r.thought)}</td>
            <td style="font-size:8pt;color:#5B6B79;">${esc(fmtStamp(r))}</td>
          </tr>
        `
            )
            .join('');

    const habitRowsHtml =
      habitKeys.length === 0
        ? `<tr><td colspan="4" style="text-align:center;color:#7B8A97;padding:12px;">작성된 습관 달력 기록이 없습니다.</td></tr>`
        : habitKeys
            .map((k) => {
              const h = habitLogs[k];
              return `
          <tr>
            <td style="text-align:center;font-weight:700;white-space:nowrap;">${esc(k)}</td>
            <td style="text-align:center;font-weight:700;color:${h.completed ? '#2E7D6B' : '#8C9AA6'};">${h.completed ? '◯ 실천' : '미완료'}</td>
            <td style="white-space:pre-wrap;">${esc(h.content || '-')}</td>
            <td style="font-size:8pt;color:#5B6B79;">${esc(fmtStamp(h))}</td>
          </tr>
        `;
            })
            .join('');

    const cheersHtml =
      cheers.length === 0
        ? ''
        : `
      <div class="box cheer-box">
        <div class="box-title">💌 선생님 응원 도장 (${cheers.length})</div>
        <ul class="cheer-list">
          ${cheers
            .map(
              (c) => `<li><strong>${esc(c.icon)} ${esc(c.stampLabel)}</strong> — ${esc(c.message)} <span class="stamp">(${fmtDateTime(c.createdAt)})</span></li>`
            )
            .join('')}
        </ul>
      </div>
    `;

    return `
      <article class="student-report">
        <div class="report-hero">
          <div class="hero-kicker">2026학년도 겨울방학 계획서 실천 기록부</div>
          <h1>${esc(cls.school)} ${esc(cls.grade)} ${esc(cls.className)} ${st.no}번 ${esc(st.name)}</h1>
          <div class="hero-summary">
            독서 <strong>${readingLogs.length}권</strong> · 습관 실천 <strong>${completedHabits}일</strong> · 안전 수칙 확인 <strong>${checkedSafety}/${totalSafety}</strong> · 안전 서약 <strong>${pledge.signedName ? '완료 ✅' : '미완료'}</strong>
          </div>
        </div>

        ${cheersHtml}

        <div class="grid-2">
          <div class="box mint-box">
            <div class="box-head">
              <div class="box-title">📌 공통 과제</div>
              <div class="stamp">${esc(fmtStamp(p.commonTasks))}</div>
            </div>
            <ul class="plain-list">${commonHtml}</ul>
          </div>
          <div class="box coral-box">
            <div class="box-head">
              <div class="box-title">✨ 선택 과제 및 제출물</div>
              <div class="stamp">${esc(fmtStamp((choice && choice.submission && choice.submission.createdAt) ? choice.submission : choice))}</div>
            </div>
            <div style="font-size:9.2pt;">
              <div><strong>선택 항목:</strong> ${esc(choiceTitle)} ${choice.detail ? `(${esc(choice.detail)})` : ''}</div>
              ${
                choice.submission && (choice.submission.title || choice.submission.content || choice.submission.photoDataUrl || choice.submission.attachment)
                  ? `<div style="margin-top:5px;padding-top:5px;border-top:1px dashed #F2C9C5;">
                       <div><strong>제출 제목:</strong> ${esc(choice.submission.title || '(제목 없음)')}</div>
                       <div style="margin-top:3px;white-space:pre-wrap;">${esc(choice.submission.content || '')}</div>
                       ${choice.submission.attachment && choice.submission.attachment.url ? `<div style="margin-top:4px;"><strong>첨부 파일:</strong> <a href="${esc(choice.submission.attachment.url)}" target="_blank">${esc(choice.submission.attachment.name)}</a></div>` : ''}
                       ${choice.submission.photoDataUrl ? `<div style="margin-top:6px;text-align:center;"><img src="${choice.submission.photoDataUrl}" alt="선택 과제 첨부 사진" style="max-width:100%;max-height:150px;border-radius:6px;border:1px solid #F2C9C5;"></div>` : ''}
                     </div>`
                  : '<div style="margin-top:4px;color:#8C9AA6;">제출물: 미제출</div>'
              }
            </div>
          </div>
        </div>

        <div class="box">
          <div class="box-head">
            <div class="box-title">🕒 겨울방학 하루 시간표 (24시간 생활계획표)</div>
            <div class="stamp">${esc(fmtStamp(p.timetable))}</div>
          </div>
          ${
            p.timetable && Array.isArray(p.timetable.items) && p.timetable.items.length > 0 && window.WINTER_TIMETABLE
              ? `<div style="display:grid;grid-template-columns:230px 1fr;gap:14px;align-items:center;">
                   <div>${window.WINTER_TIMETABLE.buildTimetableSvg(p.timetable.items, 220)}</div>
                   <ul style="list-style:none;font-size:9pt;display:flex;flex-direction:column;gap:4px;">
                     ${[...p.timetable.items]
                       .sort((a, b) => a.start.localeCompare(b.start))
                       .map(
                         (it) => `<li style="display:flex;align-items:center;gap:6px;"><span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${esc(it.color)};"></span><span>${esc(it.start)} ~ ${esc(it.end)}</span><strong>${esc(it.label)}</strong></li>`
                       )
                       .join('')}
                   </ul>
                 </div>`
              : '<div style="font-size:9pt;color:#8C9AA6;">아직 작성된 하루 시간표가 없습니다.</div>'
          }
        </div>

        <div class="box blue-box">
          <div class="box-head">
            <div class="box-title">⭐ 나의 겨울방학 버킷리스트 & 나와의 약속</div>
            <div class="stamp">${esc(fmtStamp(bucket))}</div>
          </div>
          <ol class="num-list">${bucketHtml}</ol>
          <div class="sub-title">🤝 나와의 약속</div>
          <ol class="num-list">${promisesHtml}</ol>
        </div>

        <div class="box">
          <div class="box-head">
            <div class="box-title">📚 생각을 키우는 독서 기록표 (${readingLogs.length}권)</div>
          </div>
          <table class="rep-table">
            <thead>
              <tr>
                <th style="width:36px;">순서</th>
                <th style="width:76px;">읽은 날짜</th>
                <th style="width:150px;">책 제목</th>
                <th>내용 · 느낌 · 생각</th>
                <th style="width:135px;">작성 · 수정일시</th>
              </tr>
            </thead>
            <tbody>${readingRowsHtml}</tbody>
          </table>
        </div>

        <div class="box">
          <div class="box-head">
            <div class="box-title">📅 습관 달력 실천 기록 (${completedHabits}일 실천 / 총 ${habitKeys.length}일 기록)</div>
          </div>
          <table class="rep-table">
            <thead>
              <tr>
                <th style="width:82px;">날짜</th>
                <th style="width:66px;">실천</th>
                <th>활동 내역 · 시간 · 권수</th>
                <th style="width:135px;">작성 · 수정일시</th>
              </tr>
            </thead>
            <tbody>${habitRowsHtml}</tbody>
          </table>
        </div>

        <div class="box pledge-box">
          <div class="box-head">
            <div class="box-title">🛡️ 겨울방학 안전 수칙 및 서약</div>
            <div class="stamp">${esc(fmtStamp(pledge))}</div>
          </div>
          <div style="font-size:9.5pt;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;">
            <span>영역별 안전 수칙 확인: <strong>${checkedSafety} / ${totalSafety}개</strong></span>
            <span>안전 서약 서명: <strong>${pledge.signedName ? esc(pledge.signedName) + ' (서약 완료 ✅)' : '미완료'}</strong></span>
          </div>
        </div>

        <div class="report-footer">
          <span>${esc(cls.school)} ${esc(cls.grade)} ${esc(cls.className)} 겨울방학 실시간 계획서</span>
          <span>출력일: ${todayYmd()}</span>
        </div>
      </article>
    `;
  }

  function buildStandaloneHtml(docTitle, bodyContent) {
    return `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(docTitle)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  body { font-family: 'Malgun Gothic', 'Apple SD Gothic Neo', 'Noto Sans KR', sans-serif; color: #2A343D; background: #EFF5FA; line-height: 1.5; padding: 18px; }
  .toolbar { max-width: 210mm; margin: 0 auto 14px; display: flex; justify-content: space-between; align-items: center; gap: 10px; background: #254E70; color: #FFF; padding: 12px 18px; border-radius: 12px; }
  .toolbar-btn { background: #FFF; color: #254E70; border: none; border-radius: 8px; padding: 8px 16px; font-weight: 700; font-size: 13.5px; cursor: pointer; font-family: inherit; }
  .toolbar-btn:hover { background: #EBF5FB; }
  .student-report { max-width: 210mm; margin: 0 auto 24px; background: #FFFFFF; padding: 14mm 14mm 12mm; border-radius: 14px; box-shadow: 0 4px 16px rgba(37,78,112,0.10); page-break-after: always; break-after: page; }
  .student-report:last-child { page-break-after: auto; break-after: auto; }
  .report-hero { background: linear-gradient(135deg, #EBF5FB 0%, #FFFBF2 100%); border: 1.8px solid #C5DFF0; border-radius: 12px; padding: 14px 18px; text-align: center; margin-bottom: 12px; }
  .hero-kicker { display: inline-block; background: #254E70; color: #FFF; font-size: 8.5pt; font-weight: 700; padding: 2px 10px; border-radius: 999px; margin-bottom: 6px; }
  .report-hero h1 { font-size: 17pt; color: #254E70; margin-bottom: 6px; }
  .hero-summary { font-size: 9.5pt; color: #3B556B; }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px; }
  .box { border: 1.3px solid #D3E2EE; border-radius: 10px; padding: 10px 13px; margin-bottom: 10px; background: #FFFFFF; page-break-inside: avoid; }
  .grid-2 .box { margin-bottom: 0; }
  .blue-box { background: #FAFDFF; border-color: #C5DFF0; }
  .mint-box { background: #F4FBF8; border-color: #BCE2D7; }
  .coral-box { background: #FFF7F6; border-color: #F5C7C3; }
  .cheer-box { background: #FFFBF2; border-color: #F0DBC0; }
  .pledge-box { background: #F5FAFD; border-color: #C5DFF0; }
  .box-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 7px; padding-bottom: 4px; border-bottom: 1px dashed #DCE7F0; }
  .box-title { font-size: 11pt; font-weight: 700; color: #254E70; }
  .stamp { font-size: 8pt; color: #6B7B8A; }
  .plain-list { list-style: none; font-size: 9.2pt; display: flex; flex-direction: column; gap: 3px; }
  .num-list { list-style: none; font-size: 9.2pt; display: flex; flex-direction: column; gap: 5px; }
  .num-list li { display: flex; align-items: baseline; gap: 6px; }
  .num { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; background: #EBF5FB; color: #254E70; font-weight: 700; font-size: 8.5pt; flex-shrink: 0; }
  .num.cream { background: #F9E8D0; color: #7C4D1E; }
  .val { font-weight: 700; color: #254E70; border-bottom: 1px solid #9EC1D8; padding: 0 3px; }
  .sub-title { font-size: 10pt; font-weight: 700; color: #7C4D1E; margin: 10px 0 6px; padding-top: 8px; border-top: 1px dashed #E5DFD5; }
  .cheer-list { list-style: none; font-size: 9.2pt; display: flex; flex-direction: column; gap: 4px; }
  .rep-table { width: 100%; border-collapse: collapse; font-size: 8.8pt; }
  .rep-table th { background: #EBF5FB; color: #254E70; border: 1px solid #C5DFF0; padding: 5px 6px; text-align: center; }
  .rep-table td { border: 1px solid #DCE7F0; padding: 5px 6px; vertical-align: top; }
  .report-footer { margin-top: 8px; padding-top: 6px; border-top: 1px dashed #D8E3EC; display: flex; justify-content: space-between; font-size: 8pt; color: #6B7B8A; }
  @media print {
    body { background: #FFFFFF; padding: 0; }
    .no-print { display: none !important; }
    .student-report { max-width: none; margin: 0; padding: 0; border-radius: 0; box-shadow: none; }
    .box { page-break-inside: auto; }
    tr { page-break-inside: avoid; }
  }
</style>
</head>
<body>
  <div class="toolbar no-print">
    <div><strong>❄️ ${esc(docTitle)}</strong> <span style="font-size:12px;opacity:0.85;margin-left:8px;">프린터 출력 또는 ‘PDF로 저장’을 선택하세요</span></div>
    <button type="button" class="toolbar-btn" onclick="window.print()">🖨️ 인쇄 / PDF 저장</button>
  </div>
  ${bodyContent}
</body>
</html>`;
  }

  function openPrintPreview(docTitle, htmlDoc) {
    const win = window.open('', '_blank');
    if (!win) {
      alert('팝업이 차단되어 인쇄 창을 열 수 없습니다. 브라우저 주소창 오른쪽의 팝업 허용을 켜거나 ‘파일 저장(.html)’을 이용해 주세요.');
      return;
    }
    win.document.open();
    win.document.write(htmlDoc);
    win.document.close();
    win.focus();
  }

  function downloadFile(filename, htmlDoc) {
    const blob = new Blob([htmlDoc], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function printStudent(cls, st, data) {
    const title = `${cls.grade} ${cls.className} ${st.no}번 ${st.name} 겨울방학 계획서`;
    const html = buildStandaloneHtml(title, buildStudentBodyHtml(cls, st, data));
    openPrintPreview(title, html);
  }

  function downloadStudentHtml(cls, st, data) {
    const title = `${cls.grade} ${cls.className} ${st.no}번 ${st.name} 겨울방학 계획서`;
    const html = buildStandaloneHtml(title, buildStudentBodyHtml(cls, st, data));
    const safeName = `${cls.grade}_${cls.className}_${st.no}번_${st.name}_겨울방학계획서_${todayYmd()}.html`;
    downloadFile(safeName, html);
  }

  function printAllStudents(cls, data) {
    const sorted = [...(cls.students || [])].sort((a, b) => a.no - b.no);
    if (sorted.length === 0) return false;
    const title = `${cls.school} ${cls.grade} ${cls.className} 전체 학생 겨울방학 계획서 (${sorted.length}명)`;
    const bodies = sorted.map((st) => buildStudentBodyHtml(cls, st, data)).join('\n');
    const html = buildStandaloneHtml(title, bodies);
    openPrintPreview(title, html);
    return true;
  }

  function downloadAllStudentsHtml(cls, data) {
    const sorted = [...(cls.students || [])].sort((a, b) => a.no - b.no);
    if (sorted.length === 0) return false;
    const title = `${cls.school} ${cls.grade} ${cls.className} 전체 학생 겨울방학 계획서 (${sorted.length}명)`;
    const bodies = sorted.map((st) => buildStudentBodyHtml(cls, st, data)).join('\n');
    const html = buildStandaloneHtml(title, bodies);
    const filename = `${cls.grade}_${cls.className}_전체학생_${sorted.length}명_겨울방학자료_${todayYmd()}.html`;
    downloadFile(filename, html);
    return true;
  }

  window.WINTER_EXPORT = {
    printStudent,
    downloadStudentHtml,
    printAllStudents,
    downloadAllStudentsHtml
  };
})();
