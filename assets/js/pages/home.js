import { db } from "../supabase.js";
import { requireUser } from "../auth.js";
import { el, renderHeader, setMessage } from "../ui.js";

const listBox = document.getElementById("club-list");
const joinBox = document.getElementById("join-box");

const user = await requireUser();
if (user) {
  renderHeader(user);
  buildJoin();
  await loadClubs();
}

// 自分が所属している団体だけを表示する(他の団体は、RLSでそもそも取得できません)
async function loadClubs() {
  const { data, error } = await db
    .from("members")
    .select("club_id, role, clubs(name)")
    .eq("user_id", user.id);

  if (error) {
    listBox.replaceChildren(el("p", { class: "msg error" }, "団体を読み込めませんでした。ページを更新してください。"));
    return;
  }

  const mine = data.filter(m => m.clubs).sort((a, b) => a.clubs.name.localeCompare(b.clubs.name, "ja"));
  if (!mine.length) {
    listBox.replaceChildren(el("p", { class: "muted" }, "まだ参加している団体がありません。下の欄に、団体の合言葉を入力して参加してください。"));
    return;
  }

  listBox.replaceChildren(el("ul", { class: "club-list" }, ...mine.map(m =>
    el("li", {},
      el("a", { class: "club-card", href: "club.html?club=" + encodeURIComponent(m.club_id) },
        el("span", {},
          el("span", { class: "club-name" }, m.clubs.name),
          m.role === "admin" ? el("span", { class: "badge" }, "管理者") : ""
        ),
        el("span", { class: "arrow", "aria-hidden": "true" }, "›")
      )
    )
  )));
}

// 合言葉で団体に参加する
function buildJoin() {
  const code = el("input", { class: "input", type: "text", placeholder: "団体の合言葉", autocomplete: "off" });
  const btn = el("button", { class: "btn btn-outline", type: "submit" }, "参加する");
  const msg = el("p", { class: "msg", role: "alert" });
  const form = el("form", { class: "stack" }, code, btn, msg);

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setMessage(msg, "");
    const value = code.value.trim();
    if (!value) return;
    btn.disabled = true;
    const { error } = await db.rpc("join_club", { code: value });
    btn.disabled = false;
    if (error) { setMessage(msg, "合言葉が違います。"); return; }
    code.value = "";
    setMessage(msg, "参加しました。", "ok");
    await loadClubs();
  });

  joinBox.replaceChildren(form);
}
