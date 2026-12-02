import { db } from "./supabase.js";

export async function getUser() {
  const { data: { session } } = await db.auth.getSession();
  return session ? session.user : null;
}

// ログインしていなければ login.html へ送る(ログイン後は元のページに戻る)
// ※ これは画面の案内です。データを守っているのは Supabase 側の鍵(RLS)です。
export async function requireUser() {
  const user = await getUser();
  if (!user) {
    const here = location.pathname.split("/").pop() || "index.html";
    location.replace("login.html?next=" + encodeURIComponent(here + location.search));
    return null;
  }
  return user;
}

export async function logout() {
  await db.auth.signOut();
  location.replace("login.html");
}
