-- ============================================================
-- グループ機能の追加(setup.sql を実行したあとに、これを実行)
-- Supabase の「SQL Editor」に全部貼り付けて Run してください
-- ============================================================

-- グループ(YouTubeの再生リストのようなもの)
create table folders (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (club_id, name)                       -- 同じ名前は作れない
);

-- 「どの動画が、どのグループに入っているか」(1本の動画を複数のグループに入れられる)
create table folder_videos (
  folder_id uuid not null references folders(id) on delete cascade,
  video_id uuid not null references videos(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (folder_id, video_id)
);

alter table folders       enable row level security;
alter table folder_videos enable row level security;

-- ---------- folders ----------
create policy "folders: 所属部活だけ見える" on folders
  for select to authenticated
  using (club_id in (select club_id from members where user_id = auth.uid()));

create policy "folders: 部員なら作れる" on folders
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and club_id in (select club_id from members where user_id = auth.uid())
  );

create policy "folders: 部員なら名前を変えられる" on folders
  for update to authenticated
  using      (club_id in (select club_id from members where user_id = auth.uid()))
  with check (club_id in (select club_id from members where user_id = auth.uid()));

-- 削除は「作った本人」か「管理者」だけ
create policy "folders: 本人か管理者が削除できる" on folders
  for delete to authenticated
  using (
    created_by = auth.uid()
    or club_id in (select club_id from members where user_id = auth.uid() and role = 'admin')
  );

-- ---------- folder_videos ----------
create policy "folder_videos: 所属部活だけ見える" on folder_videos
  for select to authenticated
  using (folder_id in (
    select id from folders
    where club_id in (select club_id from members where user_id = auth.uid())
  ));

-- 同じ部活の動画だけを、同じ部活のグループに入れられる
create policy "folder_videos: 部員なら入れられる" on folder_videos
  for insert to authenticated
  with check (exists (
    select 1
    from folders f join videos v on v.club_id = f.club_id
    where f.id = folder_id
      and v.id = video_id
      and f.club_id in (select club_id from members where user_id = auth.uid())
  ));

create policy "folder_videos: 部員なら外せる" on folder_videos
  for delete to authenticated
  using (folder_id in (
    select id from folders
    where club_id in (select club_id from members where user_id = auth.uid())
  ));
