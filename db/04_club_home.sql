-- ============================================================
-- 団体トップ画面用:サムネイル画像 + 予定表
-- Supabase の「SQL Editor」に全部貼り付けて Run してください
-- ============================================================

-- 1) サムネイル画像のURL(https:// から始まるものだけ)
alter table clubs
  add column thumbnail_url text
  check (thumbnail_url is null or thumbnail_url ~ '^https://');

-- 管理者だけが、自分の団体の情報(サムネイルなど)を更新できる
create policy "clubs: 管理者が更新できる" on clubs
  for update to authenticated
  using      (id in (select club_id from members where user_id = auth.uid() and role = 'admin'))
  with check (id in (select club_id from members where user_id = auth.uid() and role = 'admin'));

-- 2) 予定表
create table events (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  event_date date not null,
  start_time time,
  end_time time,
  place text check (place is null or char_length(place) <= 80),
  note text check (note is null or char_length(note) <= 500),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  check (end_time is null or start_time is null or end_time >= start_time)
);
create index events_club_date on events (club_id, event_date);

alter table events enable row level security;

-- 所属している団体の予定だけ見られる
create policy "events: 所属団体だけ見える" on events
  for select to authenticated
  using (club_id in (select club_id from members where user_id = auth.uid()));

-- 部員なら誰でも、自分の名前で予定を追加できる
create policy "events: 部員なら追加できる" on events
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and club_id in (select club_id from members where user_id = auth.uid())
  );

-- 編集と削除は「作った本人」か「管理者」だけ
-- ★ 「管理者だけ」にしたい場合は、下の2つの「created_by = auth.uid() or」を消してください
create policy "events: 本人か管理者が編集できる" on events
  for update to authenticated
  using (
    created_by = auth.uid()
    or club_id in (select club_id from members where user_id = auth.uid() and role = 'admin')
  )
  with check (club_id in (select club_id from members where user_id = auth.uid()));

create policy "events: 本人か管理者が削除できる" on events
  for delete to authenticated
  using (
    created_by = auth.uid()
    or club_id in (select club_id from members where user_id = auth.uid() and role = 'admin')
  );
