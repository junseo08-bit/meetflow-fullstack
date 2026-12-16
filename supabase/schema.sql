-- 1. 회의 방
create table if not exists rooms (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  created_at timestamptz default now()
);

-- 2. 방 참여자 (초대 링크로 이름만 입력해도 즉시 추가)
create table if not exists room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms(id) on delete cascade,
  name text not null,
  role text default '팀원',
  joined_at timestamptz default now(),
  unique(room_id, name)
);

-- 3. 회의 원문 기록
create table if not exists meetings (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms(id) on delete cascade,
  meeting_date date not null default current_date,
  raw_input text not null,
  summary_3lines jsonb default '[]'::jsonb,
  created_at timestamptz default now()
);

-- 4. 확정된 결정 사항 (충돌 감지 기준 데이터)
create table if not exists decisions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms(id) on delete cascade,
  meeting_id uuid references meetings(id) on delete set null,
  topic text not null,
  decision text not null,
  source_quote text,
  is_active boolean default true,
  decided_at date default current_date,
  created_at timestamptz default now()
);

-- 5. 보류 / 미결 안건
create table if not exists open_questions (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms(id) on delete cascade,
  topic text not null,
  context text,
  resolved boolean default false,
  created_at timestamptz default now()
);

-- 6. 할 일 (Action Items) - 임시 담당자(assignee_name) 매칭 지원
create table if not exists action_items (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms(id) on delete cascade,
  meeting_id uuid references meetings(id) on delete set null,
  task text not null,
  assignee_name text,
  member_id uuid references room_members(id) on delete set null,
  due_date date,
  status_flag text default '확정',
  ambiguity_reason text,
  source_quote text,
  done boolean default false,
  ping_note text,
  created_at timestamptz default now()
);

-- 7. 참가자 개인 비공개 메모장
create table if not exists personal_notes (
  id uuid primary key default gen_random_uuid(),
  member_name text unique not null,
  content text default '',
  updated_at timestamptz default now()
);
