-- ============================================================
-- 出欠確認(予定ごとに「参加・未定・不参加」を選ぶ)
-- Supabase の「SQL Editor」に全部貼り付けて Run してください
-- ※ 先に db/04_club_home.sql と db/05_profiles.sql を実行しておいてください
-- ============================================================

create table attendance (
  event_id uuid not null references events(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  status text not null check (status in ('yes', 'maybe', 'no')),   -- 参加 / 未定 / 不参加
  comment text check (comment is null or char_length(comment) <= 60),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)                                   -- 1人1予定につき1つ
);

alter table attendance enable row level security;

-- 所属している団体の予定の出欠だけ見られる
-- ★ 「自分の分と管理者だけ」にしたい場合は、下の using を次のものに置き換えてください:
--   user_id = auth.uid() or event_id in (select e.id from events e join members m
--     on m.club_id = e.club_id where m.user_id = auth.uid() and m.role = 'admin')
create policy "attendance: 所属団体の予定の出欠が見える" on attendance
  for select to authenticated
  using (event_id in (
    select id from events
    where club_id in (select club_id from members where user_id = auth.uid())
  ));

-- 出欠を入れる・変える・取り消すのは、自分の分だけ
create policy "attendance: 自分の出欠を入れられる" on attendance
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and event_id in (
      select id from events
      where club_id in (select club_id from members where user_id = auth.uid())
    )
  );

create policy "attendance: 自分の出欠を変えられる" on attendance
  for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and event_id in (
      select id from events
      where club_id in (select club_id from members where user_id = auth.uid())
    )
  );

create policy "attendance: 自分の出欠を取り消せる" on attendance
  for delete to authenticated
  using (user_id = auth.uid());

-- ------------------------------------------------------------
-- 団体の部員の一覧(「未回答の人」を出すために使います)
-- members テーブルは自分の分しか見えない設計なので、この関数を通して調べます。
-- 返すのは、表示名と権限だけ(メールアドレスは返しません)。
-- 自分がその団体の部員でなければ、何も返りません。
-- ------------------------------------------------------------
create or replace function club_members(cid uuid)
returns table (user_id uuid, display_name text, role text)
language sql
stable
security definer
set search_path = public
as $$
  select m.user_id, p.display_name, m.role
  from members m
  left join profiles p on p.user_id = m.user_id
  where m.club_id = cid
    and exists (
      select 1 from members me
      where me.club_id = cid and me.user_id = auth.uid()
    );
$$;

revoke execute on function club_members(uuid) from public, anon;
grant  execute on function club_members(uuid) to authenticated;
