-- ============================================================
-- 表示名(プロフィール)
-- ログインしているアカウント(メールアドレス)ごとに、表示名を1つ持ちます。
-- 動画や予定には、メールアドレスではなく、この表示名が出ます。
-- Supabase の「SQL Editor」に全部貼り付けて Run してください
-- ============================================================

create table profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 20),
  updated_at timestamptz not null default now()
);

alter table profiles enable row level security;

-- 「自分と同じ団体に入っている人か」を調べる関数
-- (members テーブルは自分の分しか見えない設計なので、この関数を通して調べます)
create or replace function shares_club(other uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from members a
    join members b on a.club_id = b.club_id
    where a.user_id = auth.uid()
      and b.user_id = other
  );
$$;

revoke execute on function shares_club(uuid) from public, anon;
grant  execute on function shares_club(uuid) to authenticated;

-- 見られるのは「自分」と「同じ団体の人」の表示名だけ。メールアドレスは、誰にも見えません。
create policy "profiles: 自分と同じ団体の人だけ見える" on profiles
  for select to authenticated
  using (user_id = auth.uid() or shares_club(user_id));

-- 作る・変えるのは、自分の分だけ
create policy "profiles: 自分の分を作れる" on profiles
  for insert to authenticated
  with check (user_id = auth.uid());

create policy "profiles: 自分の分を変えられる" on profiles
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ============================================================
-- (任意)既存のアカウントに、先に表示名を付けておく場合
-- 付けなくても、次にログインしたときに、本人が入力する画面が出ます。
-- ============================================================
-- insert into profiles (user_id, display_name)
-- select id, '管理者' from auth.users where email = 'あなたのメール';
