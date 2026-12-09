import { db } from "../supabase.js";
import { loadClubContext } from "../club-context.js";
import { el, renderHeader, setMessage } from "../ui.js";
import { loadNames, nameOf } from "../profiles.js";

// ---------- 状態(先に宣言しておく) ----------
const heroBox = document.getElementById("hero");
const adminBox = document.getElementById("admin-box");
const formBox = document.getElementById("event-form-box");
const listBox = document.getElementById("event-list");
const pastBox = document.getElementById("past-box");

let ctx = null;
let events = [];
let names = new Map();                 // ユーザーid -> 表示名
let editingId = null;
let pastOpen = false;
let fDate, fStart, fEnd, fTitle, fPlace, fNote, saveBtn, cancelBtn, formMsg, formDetails, formSummary;

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"];
const pad = n => String(n).padStart(2, "0");

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function fmtDate(s) {
  const [y, m, d] = s.split("-").map(Number);
  return `${y}年${m}月${d}日(${WEEKDAYS[new Date(y, m - 1, d).getDay()]})`;
}

// ---------- サムネイル ----------
function renderHero() {
  heroBox.replaceChildren();
  heroBox.className = "";
  const url = ctx.club.thumbnail_url;
  if (!url) return;
  const img = el("img", { src: url, alt: "" });
  img.addEventListener("error", () => { heroBox.replaceChildren(); heroBox.className = ""; });
  heroBox.className = "hero";
  heroBox.append(img);
}

// 管理者だけに出る、サムネイルの設定欄
function buildThumbnailForm() {
  const input = el("input", { class: "input", type: "url", placeholder: "https://… 画像のURL", value: ctx.club.thumbnail_url || "" });
  const msg = el("p", { class: "msg", role: "alert" });
  const saveBtn = el("button", { class: "btn btn-primary btn-small", type: "submit" }, "保存");
  const clearBtn = el("button", { class: "btn btn-outline btn-small", type: "button" }, "画像を外す");
  const form = el("form", { class: "fold-body" },
    el("p", { class: "muted", style: "margin:0;font-size:0.85rem;" }, "https:// から始まる画像のURLを貼ってください。リポジトリの assets/images/ に画像を置いた場合は、公開後のURLを使えます。"),
    input,
    el("div", { class: "row" }, saveBtn, clearBtn),
    msg
  );

  async function update(url) {
    setMessage(msg, "");
    const { data, error } = await db.from("clubs").update({ thumbnail_url: url }).eq("id", ctx.clubId).select("id");
    if (error || !data || !data.length) { setMessage(msg, "保存できませんでした。URLが https:// から始まっているか確認してください。"); return; }
    ctx.club.thumbnail_url = url;
    input.value = url || "";
    renderHero();
    setMessage(msg, url ? "保存しました。" : "画像を外しました。", "ok");
  }
  form.addEventListener("submit", (e) => { e.preventDefault(); const v = input.value.trim(); if (v) update(v); });
  clearBtn.addEventListener("click", () => update(null));

  adminBox.replaceChildren(el("details", { class: "fold fold-outline" },
    el("summary", {}, "サムネイルを設定(管理者)"), form));
}

// ---------- 予定表:追加・編集フォーム ----------
function buildEventForm() {
  fDate = el("input", { class: "input", type: "date", required: "" });
  fStart = el("input", { class: "input", type: "time" });
  fEnd = el("input", { class: "input", type: "time" });
  fTitle = el("input", { class: "input", type: "text", maxlength: "80", placeholder: "例:練習試合 vs 一宮南" });
  fPlace = el("input", { class: "input", type: "text", maxlength: "80", placeholder: "例:北体育館" });
  fNote = el("textarea", { class: "input", maxlength: "500", placeholder: "持ち物・集合時間など(任意)" });
  formMsg = el("p", { class: "msg", role: "alert" });
  saveBtn = el("button", { class: "btn btn-primary", type: "submit" }, "追加する");
  cancelBtn = el("button", { class: "btn btn-outline", type: "button", hidden: "" }, "編集をやめる");
  cancelBtn.addEventListener("click", resetForm);

  const field = (label, input) => el("label", { class: "field" }, el("span", {}, label), input);
  const form = el("form", { class: "fold-body" },
    field("日付", fDate),
    el("div", { class: "row" }, field("開始(任意)", fStart), field("終了(任意)", fEnd)),
    field("タイトル", fTitle),
    field("場所(任意)", fPlace),
    field("メモ(任意)", fNote),
    saveBtn, cancelBtn, formMsg
  );

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setMessage(formMsg, "");
    const title = fTitle.value.trim();
    if (!fDate.value || !title) { setMessage(formMsg, "日付とタイトルを入力してください。"); return; }
    if (fStart.value && fEnd.value && fEnd.value < fStart.value) { setMessage(formMsg, "終了時刻が開始より前になっています。"); return; }

    const payload = {
      title,
      event_date: fDate.value,
      start_time: fStart.value || null,
      end_time: fEnd.value || null,
      place: fPlace.value.trim() || null,
      note: fNote.value.trim() || null
    };
    saveBtn.disabled = true;
    const result = editingId
      ? await db.from("events").update(payload).eq("id", editingId).select("id")
      : await db.from("events").insert({ ...payload, club_id: ctx.clubId, created_by: ctx.user.id }).select("id");
    saveBtn.disabled = false;

    if (result.error || !result.data || !result.data.length) {
      setMessage(formMsg, "保存できませんでした。" + (result.error ? result.error.message : "権限がありません。"));
      return;
    }
    const wasEdit = !!editingId;
    resetForm();
    setMessage(formMsg, wasEdit ? "更新しました。" : "追加しました。", "ok");
    await loadEvents();
  });

  formSummary = el("summary", {}, "＋ 予定を追加");
  formDetails = el("details", { class: "fold fold-primary" }, formSummary, form);
  formBox.replaceChildren(formDetails);
  resetForm();
}

function resetForm() {
  editingId = null;
  fDate.value = todayStr();
  fStart.value = ""; fEnd.value = ""; fTitle.value = ""; fPlace.value = ""; fNote.value = "";
  setMessage(formMsg, "");
  saveBtn.textContent = "追加する";
  cancelBtn.hidden = true;
  formSummary.textContent = "＋ 予定を追加";
}

function startEdit(ev) {
  editingId = ev.id;
  fDate.value = ev.event_date;
  fStart.value = ev.start_time ? ev.start_time.slice(0, 5) : "";
  fEnd.value = ev.end_time ? ev.end_time.slice(0, 5) : "";
  fTitle.value = ev.title;
  fPlace.value = ev.place || "";
  fNote.value = ev.note || "";
  setMessage(formMsg, "");
  saveBtn.textContent = "更新する";
  cancelBtn.hidden = false;
  formSummary.textContent = "予定を編集";
  formDetails.open = true;
  formDetails.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- 予定表:読み込みと表示 ----------
async function loadEvents() {
  const { data, error } = await db
    .from("events")
    .select("*")
    .eq("club_id", ctx.clubId)
    .order("event_date")
    .order("start_time", { nullsFirst: true });

  if (error) {
    listBox.replaceChildren(el("p", { class: "msg error" }, "予定を読み込めませんでした。db/04_club_home.sql を実行しましたか?"));
    return;
  }
  events = data;
  renderEvents();
}

function renderEvents() {
  const today = todayStr();
  const upcoming = events.filter(e => e.event_date >= today);
  const past = events.filter(e => e.event_date < today).reverse(); // 新しい順

  listBox.replaceChildren(...(upcoming.length
    ? groupByDate(upcoming, today)
    : [el("p", { class: "muted" }, "これからの予定はありません。")]));

  pastBox.replaceChildren();
  if (past.length) {
    const details = el("details", { class: "fold fold-outline" },
      el("summary", {}, `過去の予定(${past.length}件)`),
      el("div", { class: "fold-body" }, ...groupByDate(past, today)));
    details.open = pastOpen;
    details.addEventListener("toggle", () => { pastOpen = details.open; });
    pastBox.append(details);
  }
}

function groupByDate(list, today) {
  const nodes = [];
  let current = null;
  for (const ev of list) {
    if (ev.event_date !== current) {
      current = ev.event_date;
      nodes.push(el("h3", { class: "event-date" }, fmtDate(current), current === today ? el("span", { class: "badge" }, "今日") : ""));
    }
    nodes.push(eventCard(ev));
  }
  return nodes;
}

function eventCard(ev) {
  const time = ev.start_time
    ? ev.start_time.slice(0, 5) + (ev.end_time ? "–" + ev.end_time.slice(0, 5) : "〜")
    : "時間未定";
  const card = el("div", { class: "event" },
    el("span", { class: "event-time" }, time),
    el("span", { class: "event-title" }, ev.title)
  );
  if (ev.place) card.append(el("span", { class: "event-meta" }, "場所:" + ev.place));
  if (ev.note) card.append(el("p", { class: "event-note" }, ev.note));
  card.append(el("span", { class: "event-meta" }, "登録:" + nameOf(names, ev.created_by)));

  if (ev.created_by === ctx.user.id || ctx.isAdmin) {
    card.append(el("div", { class: "event-actions" },
      el("button", { class: "btn btn-outline btn-small", type: "button", onclick: () => startEdit(ev) }, "編集"),
      el("button", { class: "btn btn-outline btn-small", type: "button", onclick: async () => {
        if (!confirm(`「${ev.title}」を削除しますか?`)) return;
        const { data, error } = await db.from("events").delete().eq("id", ev.id).select("id");
        if (error || !data || !data.length) { alert("削除できませんでした。"); return; }
        if (editingId === ev.id) resetForm();
        await loadEvents();
      } }, "削除")
    ));
  }
  return card;
}

// ---------- 起動 ----------
ctx = await loadClubContext();
if (ctx) {
  renderHeader(ctx.user);
  document.title = ctx.club.name;
  document.getElementById("club-name").textContent = ctx.club.name;
  document.getElementById("videos-link").href = "videos.html?club=" + encodeURIComponent(ctx.clubId);
  renderHero();
  if (ctx.isAdmin) buildThumbnailForm();
  buildEventForm();
  names = await loadNames();
  await loadEvents();
}
