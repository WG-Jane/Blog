const URL_ = "https://tffdngbaiawpkqibiaox.supabase.co";
const KEY = "sb_publishable_gTjlQdNzBOqW-0xpu4etNA_6oXa2B9n"; // never the secret or service_role key

const view = document.getElementById("view");
const $ = id => document.getElementById(id);
const esc = t => String(t ?? "").replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
// Formatting: stored as Markdown, cleaned before display
const fmt = t => DOMPurify.sanitize(marked.parse(t || "", { breaks: true }), { FORBID_TAGS: ["style", "form", "input", "button"], FORBID_ATTR: ["style", "class", "id"] });
const plain = t => new DOMParser().parseFromString(fmt(t), "text/html").body.textContent;
const marks = { Bold: ["**", "**"], Italic: ["*", "*"], Heading: ["## ", ""], Quote: ["> ", ""], List: ["- ", ""], Link: ["[", "](https://)"] };
const toolbar = () => `<div class="tools">${Object.keys(marks).map(k => `<button type="button" data-f="${k}">${k}</button>`).join("")}</div>`;
const preview = () => { if ($("pv")) $("pv").innerHTML = fmt($("b").value); };
document.addEventListener("input", e => { if (e.target.id === "b") preview(); });
document.addEventListener("click", e => {
  const k = e.target.dataset.f;
  if (!k) return;
  const b = $("b"), [open, close] = marks[k];
  const start = b.selectionStart, sel = b.value.slice(start, b.selectionEnd);
  const block = !close, lead = block && start && b.value[start - 1] !== "\n" ? "\n\n" : "";
  const text = block ? (sel || "text").split("\n").map(l => open + l).join("\n") : open + (sel || "text") + close;
  b.setRangeText(lead + text, start, b.selectionEnd, "end");
  b.focus(); preview();
});

let db, me = null, posts = [], about = "", comments = [];

const commentsFor = post => `<h2>Comments</h2>` +
  (comments.filter(c => c.post_id === post.id).map(c => `<article><strong>${esc(c.name)}</strong><p style="white-space:pre-wrap">${esc(c.body)}</p>${me.is_owner || c.user_id === me.uid ? `<button data-a="delc" data-id="${c.id}">Delete comment</button>` : ""}</article>`).join("") || "<p>No comments yet.</p>") +
  `<label>Your name<input id="cn" maxlength="60"></label><label>Comment<textarea id="cb" rows="4" maxlength="2000"></textarea></label><button data-a="comment" data-id="${post.id}">Post comment</button><p role="status"></p>`;

function render(note = "") {
  const h = location.hash.slice(1), [cmd, id] = h.split("-");
  $("nav").hidden = !me;
  $("write").hidden = !me?.is_owner;
  if (!me) {
    view.innerHTML = `<h1>A bit of everything</h1><p>This blog is for invited readers.</p><label>Email<input id="email" type="email"></label><label>Password<input id="pass" type="password"></label><button data-a="in">Log in</button><p role="status">${esc(note)}</p>`;
    return;
  }
  const p = posts.find(x => String(x.id) === (cmd === "write" ? id : h));
  if (me.is_owner && cmd === "write") {
    view.innerHTML = `<h1>${p ? "Edit post" : "New post"}</h1><label>Title<input id="t" value="${esc(p?.title)}"></label>${toolbar()}<textarea id="b" rows="12" aria-label="Post">${esc(p?.body)}</textarea><p>Preview</p><div id="pv" class="md">${fmt(p?.body)}</div><button data-a="save" data-id="${p?.id ?? ""}">Save post</button><p role="status">${esc(note)}</p>`;
  } else if (h === "about") {
    view.innerHTML = `<h1>About me</h1>` + (me.is_owner
      ? `${toolbar()}<textarea id="b" rows="8">${esc(about)}</textarea><button data-a="about">Save changes</button><p role="status">${esc(note)}</p>`
      : `<div class="md">${fmt(about)}</div>`);
  } else if (p) {
    view.innerHTML = `<h1>${esc(p.title)}</h1><p>${new Date(p.created_at).toDateString()}</p><div class="md">${fmt(p.body)}</div>` +
      (me.is_owner ? `<a href="#write-${p.id}">Edit</a> <button data-a="del" data-id="${p.id}">Delete post</button>` : "") + commentsFor(p);
  } else {
    view.innerHTML = `<h1>A bit of everything</h1>` + (posts.map(x => `<article><h2><a href="#${x.id}">${esc(x.title)}</a></h2><p>${esc(plain(x.body).slice(0, 180))}</p></article>`).join("") || "<p>No posts yet.</p>");
  }
}

async function load() {
  const { data: { user } } = await db.auth.getUser();
  me = null; posts = []; about = "";
  if (!user) return render();
  const m = await db.from("members").select("is_owner").maybeSingle();
  if (m.error || !m.data) return render(m.error ? "Couldn’t check your access. Reload to try again." : "This account hasn’t been given access.");
  me = { ...m.data, uid: user.id };
  const [a, b] = await Promise.all([db.from("posts").select("*").order("created_at", { ascending: false }), db.from("site").select("about").maybeSingle()]);
  const c = await db.from("comments").select("*").order("created_at");
  comments = c.data || [];
  posts = a.data || []; about = b.data?.about || "";
  render();
}

document.addEventListener("click", async e => {
  const { a, id } = e.target.dataset;
  if (!a) return;
  let r = {};
  if (a === "in") {
    r = await db.auth.signInWithPassword({ email: $("email").value.trim(), password: $("pass").value });
        if (r.error) return render(r.error.message);
  } else if (a === "out") {
    await db.auth.signOut();
  } else if (a === "del") {
    if (!confirm("Delete this post?")) return;
    r = await db.from("posts").delete().eq("id", id);
    location.hash = "home";
  } else if (a === "comment") {
    const row = { post_id: Number(id), name: $("cn").value.trim(), body: $("cb").value.trim() };
    const status = view.querySelector("[role=status]");
    if (!row.name || !row.body) { status.textContent = "Add your name and a comment."; return; }
    e.target.disabled = true;
    r = await db.from("comments").insert(row);
    if (r.error) { e.target.disabled = false; status.textContent = "That didn’t post. Please try again."; return; }
  } else if (a === "delc") {
    if (!confirm("Delete this comment?")) return;
    await db.from("comments").delete().eq("id", id);
  } else {
    const status = view.querySelector("[role=status]");
    if (a === "about") r = await db.from("site").upsert({ id: 1, about: $("b").value });
    else {
      const row = { title: $("t").value.trim(), body: $("b").value.trim() };
      if (!row.title || !row.body) { status.textContent = "Add a title and some text."; return; }
      r = id ? await db.from("posts").update(row).eq("id", id) : await db.from("posts").insert(row);
    }
    if (r.error) { status.textContent = "That didn’t save. Copy your text and try again."; return; }
    if (a === "save") location.hash = "home";
  }
  await load();
});

if (URL_.startsWith("PASTE")) view.textContent = "Add your Supabase URL and key in app.js.";
else {
  db = supabase.createClient(URL_, KEY);
  addEventListener("hashchange", () => render());
  load();
}
