# Club Log

団体(部活など)ごとに、動画やスケジュールを共有するサイトです。
GitHub Pages で公開し、ログインやデータは Supabase が担当します。

## はじめに
1. `assets/js/config.js` に、Supabase の URL と anon キーを書く(編集するのはこのファイルだけ)
2. 新しい Supabase プロジェクトの場合は、`db/01_setup.sql` → `db/02_groups.sql` を SQL Editor で実行する
3. 新しい団体を作るときは、`db/03_new_club.sql` を書き換えて実行する

## 構成
- `index.html` … ホーム(自分が所属する団体の一覧)
- `login.html` … ログイン・新規登録
- `club.html` … 団体ごとのトップ(仮)
- `assets/js/pages/` … ページごとの処理
- `db/` … Supabase に貼った SQL の保存場所
