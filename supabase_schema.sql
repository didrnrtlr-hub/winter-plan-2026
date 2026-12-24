-- ============================================================
-- 2026학년도 4학년 겨울방학 계획서 실시간 웹앱 Supabase 스키마
-- 추후 Supabase 연동 시 SQL Editor에서 그대로 실행하세요.
-- ============================================================

-- 0. 학급(반) 테이블 (다른 반 선생님도 독립적으로 사용)
create table if not exists public.classes (
  id text primary key,                        -- 예: '4-1', '4-2'
  school text not null default '상탄초등학교',
  grade text not null default '4학년',
  class_name text not null,                   -- 예: '1반'
  teacher_pin text not null default '0000',
  min_reading_chars integer not null default 30,
  created_at timestamptz not null default now()
);

-- 1. 학생 명단 테이블 (반별 분리)
create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  class_id text not null references public.classes(id) on delete cascade,
  student_no integer not null,
  name text not null,
  pin_code text not null default '1234',
  created_at timestamptz not null default now(),
  unique (class_id, student_no)
);

-- 2. 학생별 계획서 전체 데이터 (작성일/수정일 자동 추적)
create table if not exists public.student_plans (
  student_id uuid primary key references public.students(id) on delete cascade,
  common_tasks jsonb not null default '{}'::jsonb,
  choice_task jsonb not null default '{}'::jsonb,
  bucket_list jsonb not null default '{}'::jsonb,
  promises jsonb not null default '[]'::jsonb,
  safety_checks jsonb not null default '{}'::jsonb,
  safety_pledge jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  edit_count integer not null default 0
);

-- 3. 독서 기록표 (권별 작성일/수정일 개별 추적)
create table if not exists public.reading_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  read_date date not null,
  book_title text not null,
  thought text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  edit_count integer not null default 0
);

-- 4. 습관 달력 기록 (날짜별 작성일/수정일 개별 추적)
create table if not exists public.habit_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  habit_date date not null,
  completed boolean not null default true,
  content text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  edit_count integer not null default 0,
  unique (student_id, habit_date)
);

-- 5. 실시간 활동 로그 (교사 대시보드 타임라인)
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  section text not null,         -- '과제' | '버킷리스트' | '독서기록' | '습관달력' | '안전서약'
  action text not null,          -- '최초 작성' | '수정'
  summary text not null,
  created_at timestamptz not null default now()
);

-- Realtime 구독 활성화
alter publication supabase_realtime add table public.student_plans;
alter publication supabase_realtime add table public.reading_logs;
alter publication supabase_realtime add table public.habit_logs;
alter publication supabase_realtime add table public.activity_logs;

-- 6. 선생님 응원 도장 · 한 줄 코멘트
create table if not exists public.teacher_cheers (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  stamp_id text not null,
  icon text not null,
  stamp_label text not null,
  message text not null default '',
  created_at timestamptz not null default now()
);

alter publication supabase_realtime add table public.teacher_cheers;
