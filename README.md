# Club Log

団体(部活など)ごとに、動画やスケジュールを共有するサイトです。
GitHub Pages で公開し、ログインやデータは Supabase が担当します。

## はじめに
1. `assets/js/config.js` に、Supabase の URL と anon キーを書く(編集するのはこのファイルだけ)
2. 新しい Supabase プロジェクトの場合は、`db/01_setup.sql` → `db/02_groups.sql` を SQL Editor で実行する
3. 団体トップ(サムネイル・予定表)を使うには、`db/04_club_home.sql` を実行する
4. 表示名を使うには、`db/05_profiles.sql` を実行する
5. 出欠確認を使うには、`db/06_attendance.sql` を実行する
6. 新しい団体を作るときは、`db/03_new_club.sql` を書き換えて実行する

## 構成
- `index.html` … ホーム(自分が所属する団体の一覧)
- `profile.html` … 表示名の設定
- `login.html` … ログイン・新規登録
- `videos.html` … 動画一覧(投稿・検索・グループ)
- `club.html` … 団体ごとのトップ(サムネイル + 予定表)
- `assets/js/club-context.js` … 団体ページ共通の「所属の確認」
- `assets/js/pages/` … ページごとの処理
- `db/` … Supabase に貼った SQL の保存場所
