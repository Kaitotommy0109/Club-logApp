-- ============================================================
-- 部活動サイト用 Supabase セットアップ
-- Supabase の「SQL Editor」に全部貼り付けて Run してください
-- ============================================================

-- 1) 部活テーブル(将来、他の部活を増やせるように最初から用意)
create table clubs (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text not null unique,      -- 部員が参加するときの合言葉
  created_at timestamptz not null default now()
);

-- 2) 部員テーブル(誰がどの部活に入っているか)
create table members (
  user_id uuid not null references auth.users(id) on delete cascade,
  club_id uuid not null references clubs(id) on delete cascade,
  role text not null default 'member' check (role in ('member', 'admin')),
  created_at timestamptz not null default now(),
  primary key (user_id, club_id)
);

-- 3) 動画テーブル
create table videos (
  id uuid primary key default gen_random_uuid(),
  club_id uuid not null references clubs(id) on delete cascade,
  title text not null,
  url text not null
    check (url ~ '^https://(www\.)?(youtube\.com|youtu\.be)/'),
  comment text,
  score text,
  played_on date,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

-- ============================================================
-- 鍵(RLS)を有効化:これが「関係者以外は見えない」の本体です
-- ============================================================
alter table clubs   enable row level security;
alter table members enable row level security;
alter table videos  enable row level security;

-- 自分が所属している部活だけ見られる
create policy "clubs: 所属部活だけ見える" on clubs
  for select to authenticated
  using (id in (select club_id from members where user_id = auth.uid()));

-- 自分の所属情報だけ見られる
create policy "members: 自分の分だけ見える" on members
  for select to authenticated
  using (user_id = auth.uid());

-- 動画:所属部活の動画だけ見られる
create policy "videos: 所属部活だけ見える" on videos
  for select to authenticated
  using (club_id in (select club_id from members where user_id = auth.uid()));

-- 動画:所属部活には、自分の名前で投稿できる
create policy "videos: 所属部活に投稿できる" on videos
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and club_id in (select club_id from members where user_id = auth.uid())
  );

-- 動画:削除は「投稿した本人」か「その部活の管理者」だけ
create policy "videos: 本人か管理者が削除できる" on videos
  for delete to authenticated
  using (
    created_by = auth.uid()
    or club_id in (
      select club_id from members where user_id = auth.uid() and role = 'admin'
    )
  );

-- ============================================================
-- 合言葉(招待コード)で部活に参加する関数
-- ============================================================
create or replace function join_club(code text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  cid uuid;
begin
  if auth.uid() is null then
    raise exception 'login required';
  end if;
  select id into cid from clubs where invite_code = code;
  if cid is null then
    raise exception 'invalid code';
  end if;
  insert into members (user_id, club_id) values (auth.uid(), cid)
  on conflict do nothing;
  return cid;
end;
$$;

revoke execute on function join_club(text) from public, anon;
grant  execute on function join_club(text) to authenticated;

-- ============================================================
-- 最初の部活を登録(★ 合言葉は長くて推測されにくいものに変えてください)
-- ============================================================
insert into clubs (name, invite_code)
values ('NIWA男子バレー部', 'ここを長くて推測されにくい合言葉に変える');

-- ============================================================
-- 自分(ログイン登録→合言葉で参加した後)を管理者にする:
-- 下の行の「あなたのメール」を書き換えて、1行だけ実行してください
-- ============================================================
-- update members set role = 'admin'
-- where user_id = (select id from auth.users where email = 'あなたのメール');
