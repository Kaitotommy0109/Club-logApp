import { db } from "./supabase.js";

export async function getUser() {
  const { data: { session } } = await db.auth.getSession();
  return session ? session.user : null;
}

// ログインしていなければ login.html へ、表示名が未設定なら profile.html へ送る
// (どちらも、済ませたあとは元のページに戻ります)
// ※ これは画面の案内です。データを守っているのは Supabase 側の鍵(RLS)です。
export async function requireUser({ needProfile = true } = {}) {
  const user = await getUser();
  const here = (location.pathname.split("/").pop() || "index.html") + location.search;

  if (!user) {
    location.replace("login.html?next=" + encodeURIComponent(here));
    return null;
  }

  const { data, error } = await db
    .from("profiles")
    .select("display_name")
    .eq("user_id", user.id)
    .maybeSingle();
  user.profile = error ? null : data;

  // プロフィール用のテーブルがまだない場合(error)は、止めずに通す
  if (needProfile && !error && !data) {
    location.replace("profile.html?next=" + encodeURIComponent(here));
    return null;
  }
  return user;
}

export async function logout() {
  await db.auth.signOut();
  location.replace("login.html");
}
