-- ============================================================
-- 運営用:新しい団体を作り、指定したアカウントを管理者にする
-- 団体を作れるのは、SQL Editor を使える運営(あなた)だけです。
-- ★ 先にそのメールアドレスで、サイトに新規登録しておいてください。
-- ★ 3か所(団体名・合言葉・メール)を書き換えて、実行します。
-- ============================================================
with new_club as (
  insert into clubs (name, invite_code)
  values ('団体名', '長くて推測されにくい合言葉')
  returning id
)
insert into members (user_id, club_id, role)
select (select id from auth.users where email = '管理者にするメール'), id, 'admin'
from new_club;
