-- 1. 회의 방
create table if not exists rooms (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  name text not null,
  owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz default now()
);

-- 2. 방 참여자 (초대 링크로 이름만 입력해도 즉시 추가)
create table if not exists room_members (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references rooms(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  role text default '팀원',
  joined_at timestamptz default now(),
  unique(room_id, name),
  unique(room_id, user_id)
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
  user_id uuid not null unique references auth.users(id) on delete cascade,
  member_name text not null,
  content text default '',
  updated_at timestamptz default now()
);

-- AI 사용량은 사용자별 하루 20회로 제한해 공개 API 키 남용을 줄입니다.
create table if not exists ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  usage_date date not null default current_date,
  request_count integer not null default 0,
  primary key (user_id, usage_date)
);

-- 기존 테이블이 있는 프로젝트에도 이 파일을 적용할 수 있게 누락 열을 추가합니다.
alter table public.rooms
  add column if not exists owner_id uuid references auth.users(id) on delete cascade;
alter table public.room_members
  add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.personal_notes
  add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.personal_notes
  drop constraint if exists personal_notes_member_name_key;

create unique index if not exists room_members_room_user_uidx
  on public.room_members(room_id, user_id);
create unique index if not exists personal_notes_user_uidx
  on public.personal_notes(user_id);

-- Anonymous Supabase Auth users receive the authenticated database role.
-- Room data is visible only to members; notes are private to their auth user.
alter table public.rooms enable row level security;
alter table public.room_members enable row level security;
alter table public.meetings enable row level security;
alter table public.decisions enable row level security;
alter table public.open_questions enable row level security;
alter table public.action_items enable row level security;
alter table public.personal_notes enable row level security;
alter table public.ai_usage enable row level security;

create or replace function public.is_room_member(p_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.room_members rm
    where rm.room_id = p_room_id
      and rm.user_id = auth.uid()
  );
$$;

revoke all on function public.is_room_member(uuid) from public, anon;
grant execute on function public.is_room_member(uuid) to authenticated;

create or replace function public.consume_ai_request()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  used_requests integer;
begin
  if current_user_id is null then
    return false;
  end if;

  insert into public.ai_usage (user_id, usage_date, request_count)
  values (current_user_id, current_date, 1)
  on conflict (user_id, usage_date)
  do update set request_count = public.ai_usage.request_count + 1
  returning request_count into used_requests;

  return used_requests <= 20;
end;
$$;

revoke all on function public.consume_ai_request() from public, anon;
grant execute on function public.consume_ai_request() to authenticated;

-- Remove broad default Data API grants. The public publishable key alone grants no table access.
revoke all on public.rooms, public.room_members, public.meetings,
  public.decisions, public.open_questions, public.action_items,
  public.personal_notes, public.ai_usage from anon, authenticated;
grant select, insert on public.rooms to authenticated;
grant select, insert, update on public.room_members to authenticated;
grant select, insert, update on public.meetings to authenticated;
grant select, insert, update on public.decisions to authenticated;
grant select, insert, update on public.open_questions to authenticated;
grant select, insert, update on public.action_items to authenticated;
grant select, insert, update on public.personal_notes to authenticated;

drop policy if exists "Room members can read rooms" on public.rooms;
create policy "Room members can read rooms"
  on public.rooms for select to authenticated
  using (owner_id = auth.uid() or public.is_room_member(id));
drop policy if exists "Authenticated users can create rooms" on public.rooms;
create policy "Authenticated users can create rooms"
  on public.rooms for insert to authenticated
  with check (owner_id = auth.uid());

drop policy if exists "Room members can read members" on public.room_members;
create policy "Room members can read members"
  on public.room_members for select to authenticated
  using (user_id = auth.uid() or public.is_room_member(room_id));
drop policy if exists "Users can add their own membership" on public.room_members;
create policy "Users can add their own membership"
  on public.room_members for insert to authenticated
  with check (
    user_id = auth.uid()
    and (
      role <> '방장'
      or exists (
        select 1 from public.rooms r
        where r.id = room_id and r.owner_id = auth.uid()
      )
    )
  );
drop policy if exists "Users can update their own membership" on public.room_members;
create policy "Users can update their own membership"
  on public.room_members for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (
      role <> '방장'
      or exists (
        select 1 from public.rooms r
        where r.id = room_id and r.owner_id = auth.uid()
      )
    )
  );

drop policy if exists "Room members can read meetings" on public.meetings;
create policy "Room members can read meetings"
  on public.meetings for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists "Room members can add meetings" on public.meetings;
create policy "Room members can add meetings"
  on public.meetings for insert to authenticated
  with check (public.is_room_member(room_id));
drop policy if exists "Room members can update meetings" on public.meetings;
create policy "Room members can update meetings"
  on public.meetings for update to authenticated
  using (public.is_room_member(room_id))
  with check (public.is_room_member(room_id));

drop policy if exists "Room members can read decisions" on public.decisions;
create policy "Room members can read decisions"
  on public.decisions for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists "Room members can add decisions" on public.decisions;
create policy "Room members can add decisions"
  on public.decisions for insert to authenticated
  with check (public.is_room_member(room_id));
drop policy if exists "Room members can update decisions" on public.decisions;
create policy "Room members can update decisions"
  on public.decisions for update to authenticated
  using (public.is_room_member(room_id))
  with check (public.is_room_member(room_id));

drop policy if exists "Room members can read open questions" on public.open_questions;
create policy "Room members can read open questions"
  on public.open_questions for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists "Room members can add open questions" on public.open_questions;
create policy "Room members can add open questions"
  on public.open_questions for insert to authenticated
  with check (public.is_room_member(room_id));
drop policy if exists "Room members can update open questions" on public.open_questions;
create policy "Room members can update open questions"
  on public.open_questions for update to authenticated
  using (public.is_room_member(room_id))
  with check (public.is_room_member(room_id));

drop policy if exists "Room members can read action items" on public.action_items;
create policy "Room members can read action items"
  on public.action_items for select to authenticated
  using (public.is_room_member(room_id));
drop policy if exists "Room members can add action items" on public.action_items;
create policy "Room members can add action items"
  on public.action_items for insert to authenticated
  with check (public.is_room_member(room_id));
drop policy if exists "Room members can update action items" on public.action_items;
create policy "Room members can update action items"
  on public.action_items for update to authenticated
  using (public.is_room_member(room_id))
  with check (public.is_room_member(room_id));

drop policy if exists "Users can read their own notes" on public.personal_notes;
create policy "Users can read their own notes"
  on public.personal_notes for select to authenticated
  using (user_id = auth.uid());
drop policy if exists "Users can create their own notes" on public.personal_notes;
create policy "Users can create their own notes"
  on public.personal_notes for insert to authenticated
  with check (user_id = auth.uid());
drop policy if exists "Users can update their own notes" on public.personal_notes;
create policy "Users can update their own notes"
  on public.personal_notes for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

