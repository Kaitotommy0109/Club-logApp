import { db } from "../supabase.js";
import { loadClubContext } from "../club-context.js";
import { el, renderHeader, setMessage } from "../ui.js";
import { getYouTubeId, isYouTubeUrl } from "../lib/youtube.js";
import { loadNames, nameOf } from "../profiles.js";

// ---------- 状態(先に宣言しておく) ----------
const postBox = document.getElementById("post-box");
const filterBox = document.getElementById("filter-box");
const folderBox = document.getElementById("folder-box");
const countEl = document.getElementById("count");
const gridBox = document.getElementById("video-grid");

let ctx = null;
let allVideos = [];                    // 取得した動画すべて
let names = new Map();                 // ユーザーid -> 表示名
let allFolders = [];                   // グループ [{id, name, created_by}]
const videoFolders = new Map();        // 動画id -> 入っているグループidの Set
const filters = { q: "", month: "", folder: "", mine: false };
let openPanel = null;                  // 「グループに入れる」を開いている動画のid
let monthSelect, folderSelect, folderList;

const field = (label, input) => el("label", { class: "field" }, el("span", {}, label), input);
const canEdit = (createdBy) => createdBy === ctx.user.id || ctx.isAdmin;

// ---------- 動画を投稿する ----------
function buildPostForm() {
  const title = el("input", { class: "input", type: "text", maxlength: "100", placeholder: "例:vs一宮南 第1セット" });
  const url = el("input", { class: "input", type: "url", placeholder: "https://www.youtube.com/watch?v=…" });
  const comment = el("input", { class: "input", type: "text", placeholder: "コメント" });
  const score = el("input", { class: "input", type: "text", placeholder: "例:25-20" });
  const date = el("input", { class: "input", type: "date" });
  const msg = el("p", { class: "msg", role: "alert" });
  const btn = el("button", { class: "btn btn-primary", type: "submit" }, "投稿する");

  const form = el("form", { class: "fold-body" },
    el("p", { class: "muted", style: "margin:0;font-size:0.85rem;" }, "YouTubeに「限定公開」でアップロードしてから、そのURLを貼ってください。"),
    field("タイトル", title),
    field("YouTubeのURL", url),
    field("コメント(任意)", comment),
    field("スコア(任意)", score),
    field("試合日(任意)", date),
    btn, msg
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setMessage(msg, "");
    const t = title.value.trim();
    const u = url.value.trim();
    if (!t) { setMessage(msg, "タイトルを入力してください。"); return; }
    if (!isYouTubeUrl(u)) { setMessage(msg, "YouTubeのURLを入力してください。"); return; }

    btn.disabled = true;
    const { error } = await db.from("videos").insert({
      club_id: ctx.clubId,
      created_by: ctx.user.id,
      title: t,
      url: u,
      comment: comment.value.trim() || null,
      score: score.value.trim() || null,
      played_on: date.value || null
    });
    btn.disabled = false;
    if (error) { setMessage(msg, "投稿できませんでした:" + error.message); return; }

    [title, url, comment, score, date].forEach(i => (i.value = ""));
    setMessage(msg, "投稿しました。", "ok");
    await loadAll();
  });

  postBox.replaceChildren(el("details", { class: "fold fold-primary" }, el("summary", {}, "＋ 動画を投稿する"), form));
}

// ---------- 検索・絞り込み ----------
function buildFilterBar() {
  const q = el("input", { class: "input", type: "search", placeholder: "キーワードで探す(投稿者名もOK。スペースで複数指定)" });
  monthSelect = el("select", { class: "input" });
  folderSelect = el("select", { class: "input" });
  const mine = el("input", { type: "checkbox", id: "mine-only" });

  q.addEventListener("input", () => { filters.q = q.value; render(); });
  monthSelect.addEventListener("change", () => { filters.month = monthSelect.value; render(); });
  folderSelect.addEventListener("change", () => { filters.folder = folderSelect.value; render(); });
  mine.addEventListener("change", () => { filters.mine = mine.checked; render(); });

  filterBox.replaceChildren(el("div", { class: "filters" },
    el("div", { class: "grow" }, q),
    monthSelect,
    folderSelect,
    el("label", { class: "check", for: "mine-only" }, mine, "自分の投稿だけ")
  ));

  // グループを管理する欄
  folderList = el("div", { class: "fold-body" });
  folderBox.replaceChildren(el("details", { class: "fold fold-outline" }, el("summary", {}, "グループを管理"), folderList));
}

function updateMonthOptions() {
  const months = [...new Set(allVideos.map(v => (v.played_on || "").slice(0, 7)).filter(Boolean))].sort().reverse();
  monthSelect.replaceChildren(
    el("option", { value: "" }, "すべての月"),
    ...months.map(m => el("option", { value: m }, m.replace("-", "年") + "月"))
  );
  monthSelect.value = months.includes(filters.month) ? filters.month : "";
  filters.month = monthSelect.value;
}

function updateFolderOptions() {
  folderSelect.replaceChildren(
    el("option", { value: "" }, "すべてのグループ"),
    el("option", { value: "none" }, "グループなし"),
    ...allFolders.map(f => el("option", { value: f.id }, f.name))
  );
  const ok = filters.folder === "" || filters.folder === "none" || allFolders.some(f => f.id === filters.folder);
  folderSelect.value = ok ? filters.folder : "";
  filters.folder = folderSelect.value;
}

// 条件に合うか(キーワードは、スペース区切りで「すべて含む」)
function matches(v) {
  const words = filters.q.trim().toLowerCase().split(/[\s\u3000]+/).filter(Boolean);
  if (words.length) {
    const text = [v.title, v.comment, v.score, nameOf(names, v.created_by)].filter(Boolean).join(" ").toLowerCase();
    if (!words.every(w => text.includes(w))) return false;
  }
  if (filters.month && !(v.played_on || "").startsWith(filters.month)) return false;
  if (filters.folder) {
    const ids = videoFolders.get(v.id) || new Set();
    if (filters.folder === "none" ? ids.size > 0 : !ids.has(filters.folder)) return false;
  }
  if (filters.mine && v.created_by !== ctx.user.id) return false;
  return true;
}

// ---------- 一覧の表示 ----------
function render() {
  gridBox.replaceChildren();
  if (!allVideos.length) {
    countEl.textContent = "";
    gridBox.replaceChildren(el("p", { class: "muted" }, "まだ動画がありません。上のボタンから、最初の1本を投稿しましょう。"));
    return;
  }
  const list = allVideos.filter(matches);
  countEl.textContent = list.length === allVideos.length
    ? `${allVideos.length}件`
    : `${allVideos.length}件中 ${list.length}件を表示`;
  if (!list.length) { gridBox.replaceChildren(el("p", { class: "muted" }, "条件に合う動画がありません。")); return; }
  list.forEach(v => gridBox.append(createCard(v)));
}

function createCard(v) {
  const id = getYouTubeId(v.url);
  const open = () => window.open(v.url, "_blank", "noopener");

  const placeholder = () => {
    const d = el("div", { class: "video-thumb-empty" }, "▶ YouTubeで見る");
    d.addEventListener("click", open);
    return d;
  };
  let thumb;
  if (id) {
    thumb = el("img", { class: "video-thumb", src: `https://img.youtube.com/vi/${id}/hqdefault.jpg`, alt: "YouTubeで見る", loading: "lazy" });
    thumb.addEventListener("click", open);
    thumb.addEventListener("error", () => thumb.replaceWith(placeholder()));
  } else {
    thumb = placeholder();
  }

  const body = el("div", { class: "video-body" }, el("span", { class: "video-title" }, v.title));
  if (v.comment) body.append(el("p", { class: "video-sub" }, v.comment));
  if (v.score) body.append(el("p", { class: "video-sub" }, v.score));

  // 入っているグループ(押すと、そのグループで絞り込み)
  const chips = el("div", { class: "chips" });
  [...(videoFolders.get(v.id) || [])]
    .map(fid => allFolders.find(f => f.id === fid)).filter(Boolean)
    .forEach(f => chips.append(el("button", {
      class: "chip", type: "button",
      onclick: () => { filters.folder = f.id; folderSelect.value = f.id; render(); }
    }, f.name)));
  body.append(chips);

  body.append(el("p", { class: "video-by" }, "投稿:" + nameOf(names, v.created_by)));
  if (v.played_on) body.append(el("p", { class: "video-date" }, v.played_on.replace(/-/g, "/")));

  const actions = el("div", { class: "card-actions" },
    el("button", {
      class: "btn btn-outline btn-small", type: "button",
      onclick: () => { openPanel = openPanel === v.id ? null : v.id; render(); }
    }, "グループに入れる"));
  if (canEdit(v.created_by)) {
    actions.append(el("button", {
      class: "btn btn-danger btn-small", type: "button",
      onclick: async () => {
        if (!confirm("この動画を削除しますか?")) return;
        const { data, error } = await db.from("videos").delete().eq("id", v.id).select("id");
        if (error || !data || !data.length) alert("削除できませんでした。");
        else loadAll();
      }
    }, "削除"));
  }
  body.append(actions);
  if (openPanel === v.id) body.append(buildFolderPanel(v));

  return el("article", { class: "video-card" }, thumb, body);
}

// ---------- グループ ----------
function buildFolderPanel(v) {
  const box = el("div", { class: "panel" });
  if (!allFolders.length) {
    box.append("先に「グループを管理」でグループを作ってください。");
    return box;
  }
  allFolders.forEach(f => {
    const cb = el("input", { type: "checkbox" });
    cb.checked = (videoFolders.get(v.id) || new Set()).has(f.id);
    cb.addEventListener("change", async () => {
      const want = cb.checked;
      cb.disabled = true;
      const { error } = want
        ? await db.from("folder_videos").insert({ folder_id: f.id, video_id: v.id })
        : await db.from("folder_videos").delete().eq("folder_id", f.id).eq("video_id", v.id);
      if (error) { alert("変更できませんでした:" + error.message); cb.checked = !want; cb.disabled = false; return; }
      const set = videoFolders.get(v.id) || new Set();
      if (want) set.add(f.id); else set.delete(f.id);
      videoFolders.set(v.id, set);
      renderFolderManager();
      render();
    });
    box.append(el("label", {}, cb, f.name));
  });
  return box;
}

function renderFolderManager() {
  const input = el("input", { class: "input", type: "text", maxlength: "40", placeholder: "新しいグループ名(例:秋季大会、サーブ練習)" });
  const msg = el("p", { class: "msg", role: "alert" });
  const addBtn = el("button", { class: "btn btn-primary", type: "submit" }, "作成");
  const form = el("form", { class: "folder-row" }, input, addBtn);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setMessage(msg, "");
    const name = input.value.trim();
    if (!name) return;
    const { error } = await db.from("folders").insert({ club_id: ctx.clubId, name, created_by: ctx.user.id });
    if (error) setMessage(msg, error.code === "23505" ? "同じ名前のグループがあります。" : "作成できませんでした:" + error.message);
    else loadAll();
  });

  const rows = allFolders.map(f => {
    const n = allVideos.filter(v => (videoFolders.get(v.id) || new Set()).has(f.id)).length;
    const row = el("div", { class: "folder-row" },
      el("span", {}, `${f.name}(${n}本)`),
      el("button", {
        class: "btn btn-outline btn-small", type: "button",
        onclick: async () => {
          const name = (prompt("新しいグループ名", f.name) || "").trim();
          if (!name || name === f.name) return;
          const { error } = await db.from("folders").update({ name }).eq("id", f.id);
          if (error) alert(error.code === "23505" ? "同じ名前のグループがあります。" : "変更できませんでした:" + error.message);
          else loadAll();
        }
      }, "名前を変える"));
    if (canEdit(f.created_by)) {
      row.append(el("button", {
        class: "btn btn-danger btn-small", type: "button",
        onclick: async () => {
          if (!confirm(`グループ「${f.name}」を削除しますか?(中の動画は消えません)`)) return;
          const { error } = await db.from("folders").delete().eq("id", f.id);
          if (error) alert("削除できませんでした:" + error.message);
          else loadAll();
        }
      }, "削除"));
    }
    return row;
  });

  folderList.replaceChildren(form, msg, ...rows);
}

// ---------- 読み込み ----------
async function loadAll() {
  const [vr, fr, lr, nm] = await Promise.all([
    db.from("videos").select("*").eq("club_id", ctx.clubId)
      .order("played_on", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    db.from("folders").select("*").eq("club_id", ctx.clubId).order("name"),
    db.from("folder_videos").select("video_id, folder_id"),
    loadNames()
  ]);
  names = nm;

  if (vr.error) { gridBox.replaceChildren(el("p", { class: "msg error" }, "動画を読み込めませんでした。ページを更新してください。")); return; }
  allVideos = vr.data;

  // グループ用のテーブルが未作成でも、動画は表示できるようにしておく
  if (fr.error || lr.error) console.warn("グループを読み込めません(db/02_groups.sql を実行しましたか?)", fr.error || lr.error);
  allFolders = fr.error ? [] : fr.data;

  // 複数の団体に入っていても、この団体の分だけを使う
  const folderIds = new Set(allFolders.map(f => f.id));
  const videoIds = new Set(allVideos.map(v => v.id));
  videoFolders.clear();
  (lr.error ? [] : lr.data).forEach(l => {
    if (!folderIds.has(l.folder_id) || !videoIds.has(l.video_id)) return;
    if (!videoFolders.has(l.video_id)) videoFolders.set(l.video_id, new Set());
    videoFolders.get(l.video_id).add(l.folder_id);
  });

  updateMonthOptions();
  updateFolderOptions();
  renderFolderManager();
  render();
}

// ---------- 起動 ----------
ctx = await loadClubContext();
if (ctx) {
  renderHeader(ctx.user);
  document.title = `動画一覧 - ${ctx.club.name}`;
  const back = document.getElementById("back-link");
  back.href = "club.html?club=" + encodeURIComponent(ctx.clubId);
  back.textContent = `‹ ${ctx.club.name} に戻る`;
  buildPostForm();
  buildFilterBar();
  await loadAll();
}
