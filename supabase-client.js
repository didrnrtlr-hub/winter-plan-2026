// Supabase 실시간 DB 연동 모듈 (winter-plan-2026)
(function () {
  'use strict';

  const SUPABASE_URL = 'https://dkhjcljabjqdbhwlruxp.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_3OhidUWlVlXV52WO-4OIBw_Hyy1jd1q';

  let client = null;
  let activeChannel = null;

  function initClient() {
    if (client) return client;
    if (window.supabase && typeof window.supabase.createClient === 'function') {
      client = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
    }
    return client;
  }

  function isReady() {
    return Boolean(initClient());
  }

  async function fetchClasses() {
    const sb = initClient();
    const { data, error } = await sb
      .from('classes')
      .select('id, school, grade, class_name, teacher_pin, min_reading_chars')
      .order('id', { ascending: true });
    if (error) throw error;
    return (data || []).map((row) => ({
      id: row.id,
      school: row.school,
      grade: row.grade,
      className: row.class_name,
      teacherPin: row.teacher_pin,
      settings: { minReadingChars: row.min_reading_chars || 30 },
      students: [],
      activityLogs: []
    }));
  }

  async function upsertClass(cls) {
    const sb = initClient();
    const { error } = await sb.from('classes').upsert({
      id: cls.id,
      school: cls.school,
      grade: cls.grade,
      class_name: cls.className,
      teacher_pin: cls.teacherPin || '0000',
      min_reading_chars: (cls.settings && cls.settings.minReadingChars) || 30
    });
    if (error) throw error;
  }

  async function fetchClassData(classId) {
    const sb = initClient();
    const [stRes, logRes] = await Promise.all([
      sb
        .from('students')
        .select('id, class_id, student_no, name, pin, plan, updated_at')
        .eq('class_id', classId)
        .order('student_no', { ascending: true }),
      sb
        .from('activity_logs')
        .select('id, class_id, student_id, student_label, section, action, summary, at')
        .eq('class_id', classId)
        .order('at', { ascending: false })
        .limit(60)
    ]);

    if (stRes.error) throw stRes.error;
    if (logRes.error) throw logRes.error;

    const students = (stRes.data || []).map((r) => ({
      id: r.id,
      no: r.student_no,
      name: r.name,
      pin: r.pin,
      plan: r.plan || {}
    }));

    const activityLogs = (logRes.data || []).map((r) => ({
      id: r.id,
      studentId: r.student_id,
      studentLabel: r.student_label,
      section: r.section,
      action: r.action,
      summary: r.summary,
      at: r.at
    }));

    return { students, activityLogs };
  }

  async function upsertStudent(classId, st) {
    const sb = initClient();
    const { error } = await sb.from('students').upsert({
      id: st.id,
      class_id: classId,
      student_no: st.no,
      name: st.name,
      pin: st.pin,
      plan: st.plan,
      updated_at: new Date().toISOString()
    });
    if (error) throw error;
  }

  async function deleteStudent(studentId) {
    const sb = initClient();
    const { error } = await sb.from('students').delete().eq('id', studentId);
    if (error) throw error;
  }

  async function replaceClassStudents(classId, students, clearLogs = true) {
    const sb = initClient();
    if (clearLogs) {
      const delLogs = await sb.from('activity_logs').delete().eq('class_id', classId);
      if (delLogs.error) throw delLogs.error;
    }
    const delSt = await sb.from('students').delete().eq('class_id', classId);
    if (delSt.error) throw delSt.error;

    if (students.length > 0) {
      const rows = students.map((st) => ({
        id: st.id,
        class_id: classId,
        student_no: st.no,
        name: st.name,
        pin: st.pin,
        plan: st.plan,
        updated_at: new Date().toISOString()
      }));
      const ins = await sb.from('students').insert(rows);
      if (ins.error) throw ins.error;
    }
  }

  async function insertStudentsBatch(classId, students) {
    if (!students.length) return;
    const sb = initClient();
    const rows = students.map((st) => ({
      id: st.id,
      class_id: classId,
      student_no: st.no,
      name: st.name,
      pin: st.pin,
      plan: st.plan,
      updated_at: new Date().toISOString()
    }));
    const { error } = await sb.from('students').insert(rows);
    if (error) throw error;
  }

  async function insertActivityLog(classId, log) {
    const sb = initClient();
    const { error } = await sb.from('activity_logs').insert({
      id: log.id,
      class_id: classId,
      student_id: log.studentId,
      student_label: log.studentLabel,
      section: log.section,
      action: log.action,
      summary: log.summary,
      at: log.at
    });
    if (error) throw error;
  }

  function subscribeClassRealtime(classId, onChange) {
    const sb = initClient();
    if (!sb) return;
    if (activeChannel) {
      sb.removeChannel(activeChannel);
      activeChannel = null;
    }
    activeChannel = sb
      .channel(`class-live-${classId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'students', filter: `class_id=eq.${classId}` },
        () => onChange('students')
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'activity_logs', filter: `class_id=eq.${classId}` },
        () => onChange('activity_logs')
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'classes', filter: `id=eq.${classId}` },
        () => onChange('classes')
      )
      .subscribe();
  }

  async function uploadChoiceFile(classId, studentId, file) {
    const sb = initClient();
    if (!sb) throw new Error('Supabase 미연결');
    const extMatch = String(file.name || '').match(/\.([a-zA-Z0-9]+)$/);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'bin';
    const safePath = `${classId}/${studentId}/${Date.now()}.${ext}`;
    const { error } = await sb.storage
      .from('choice-uploads')
      .upload(safePath, file, { upsert: true, contentType: file.type || 'application/octet-stream' });
    if (error) throw error;
    const { data } = sb.storage.from('choice-uploads').getPublicUrl(safePath);
    return {
      name: file.name,
      url: data.publicUrl,
      path: safePath,
      size: file.size,
      ext
    };
  }

  async function deleteChoiceFile(path) {
    if (!path) return;
    const sb = initClient();
    if (!sb) return;
    await sb.storage.from('choice-uploads').remove([path]);
  }

  window.WINTER_SB = {
    isReady,
    fetchClasses,
    upsertClass,
    fetchClassData,
    upsertStudent,
    deleteStudent,
    replaceClassStudents,
    insertStudentsBatch,
    insertActivityLog,
    subscribeClassRealtime,
    uploadChoiceFile,
    deleteChoiceFile
  };
})();
