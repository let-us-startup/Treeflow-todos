// TreeFlow team mode: Google sign-in + one shared task tree through Firebase (Auth + Firestore).
//
// How it fits the app: index.html keeps working exactly as before on this device. When you are signed in,
// this file loads the team's tasks, views and tags into the app, and every time the app saves, it sends
// what changed (task by task) to Firestore. Changes from teammates arrive live and are applied the same way.
//
// Data (Firestore):
//   teams/main                     owner, members, invites, settings (prefs, locks, perms), tagGroups
//   teams/main/tasks/{taskId}      one document per task; subtasks point to their parent with parentId
//   teams/main/views/{viewId}      views the owner shared with the team
//   users/{uid}/views/{viewId}     each person's own views
// Who may do what is enforced by firestore.rules, not just here.

const SDK = "https://www.gstatic.com/firebasejs/13.5.0";
const firebaseConfig = {
  apiKey: "AIzaSyDhvBg13Hc45SZBSWtCuUK-ptdTnEK5-4o",
  authDomain: "treeflow-teams.firebaseapp.com",
  projectId: "treeflow-teams",
  storageBucket: "treeflow-teams.firebasestorage.app",
  messagingSenderId: "412797874866",
  appId: "1:412797874866:web:9dedb951b92f0f25c94fab"
};
// The only account that can create the team (must match OWNER_EMAIL in firestore.rules).
const OWNER_EMAIL = "shivam.friendly@gmail.com";
const TEAM_ID = "main";

// Preferences the owner can lock for everyone, and permissions for members.
const PREFS = [
  { key: "promptTimeTag", label: "Suggest an estimate and due date after adding a task", def: true },
  { key: "hideDoneParents", label: "Hide completed tasks (incl. parents with all subtasks done)", def: false },
  { key: "timerKeepAwake", label: "Keep screen on during timer", def: true }
];
const PERMS = [
  { key: "devSeeTeam", label: "Members can see the Team tab", sub: "When off, only you see Team and Workload", def: true },
  { key: "devSeeGoals", label: "Members can see the Goals box", sub: "When off, only you see Goals above the lists in Execute", def: true },
  { key: "devDeleteOwn", label: "Members can delete tasks they created", def: true },
  { key: "devDeleteAny", label: "Members can delete anyone's tasks", def: false },
  { key: "devReorderPrio", label: "Members can change priorities", sub: "When off, everyone follows your order and only you can star, add and reorder", def: false },
  { key: "devDoNow", label: "Members can use Do it now", sub: "Needs “Members can change priorities” too. When off, only you see it", def: false },
  { key: "devSeeAllDays", label: "Members can see the total of all days", sub: "Above the lists in Execute. When off, only you see it; everyone sees the total for today", def: false },
  { key: "devSeeOverall", label: "Members can see Overall hours", sub: "In Workload and when picking a person. When off, only you see it", def: false },
  { key: "devAssign", label: "Members can assign tasks to anyone", sub: "When off, members can only take unassigned tasks or hand back their own", def: false },
  { key: "devFilters", label: "Members can filter and save their own views", sub: "When off, only you see the filter button and the + after the views", def: false },
  { key: "devEditTags", label: "Members can edit tags", def: false }
];
const DEFAULT_SETTINGS = {
  prefs: Object.fromEntries(PREFS.map(p => [p.key, p.def])),
  locks: Object.fromEntries(PREFS.map(p => [p.key, false])),
  perms: Object.fromEntries(PERMS.map(p => [p.key, p.def])),
  prioStrict: true // teams from before the owner's order became the only one: see strictPrio
};
const DEFAULT_CAPACITY = 30;
const PUSH_KEY = "treeflow_push", PUSH_ASKED = "treeflow_push_asked", PUSH_WAIT = "treeflow_push_wait"; // notifications: this device's choices, and that it was asked
const DEVICE = /Android|iPhone|Mobile/.test(navigator.userAgent) ? "phone" : "computer";

const APP = window.TreeFlowApp;
const isLocal = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const useEmulator = isLocal && /[?&]emulator=1\b/.test(location.search);
const ownerEmail = (useEmulator && new URLSearchParams(location.search).get("owner")) || OWNER_EMAIL;


// ---------- tiny helpers ----------
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const lower = (s) => String(s || "").trim().toLowerCase();
const initials = (name, email) => {
  const src = String(name || email || "?").trim();
  const parts = src.split(/[\s@._-]+/).filter(Boolean);
  return ((parts[0] || "?")[0] + (parts[1] ? parts[1][0] : "")).toUpperCase();
};
// Stable JSON (sorted keys) so the same task always compares equal.
function canon(value, skip) {
  if (Array.isArray(value)) return "[" + value.map(v => canon(v)).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).filter(k => value[k] !== undefined && !(skip && skip.includes(k))).sort()
      .map(k => JSON.stringify(k) + ":" + canon(value[k])).join(",") + "}";
  }
  return JSON.stringify(value === undefined ? null : value);
}
const TASK_SKIP = ["id", "updatedBy"];
const SENT_MS = 3000; // how long a change made here may take to come back (from this device's own copy: also without internet)
// The settings of a built-in sub view (Timeline, By Time, Deadlines) that the owner shares with the team. gone: the owner deleted it.
const BUILTIN_FIELDS = ["groupByPrimary", "groupBySecondary", "sortBy", "showCompleted", "includeSubtasks", "flatView", "selectedTagIds", "dueFilter", "hiddenGroups", "showTotal", "showPriority", "hideGoals", "extraGroups", "groupOpts", "groupHides", "gone"];
function builtinFields(v) {
  const o = {};
  BUILTIN_FIELDS.forEach(k => { o[k] = v[k] === undefined ? null : JSON.parse(JSON.stringify(v[k])); });
  return o;
}
// Titles have no length limit in the app. The Firebase rules cap the "title" field, so a long title is
// stored as its start in "title" and the rest in "titleMore", and joined again when it is read.
const TITLE_PART = 400;
function toDoc(data) {
  delete data.titleMore;
  if (typeof data.title === "string" && data.title.length > TITLE_PART) {
    let cut = TITLE_PART;
    const code = data.title.charCodeAt(cut - 1);
    if (code >= 0xd800 && code <= 0xdbff) cut--; // don't split an emoji in two
    data.titleMore = data.title.slice(cut);
    data.title = data.title.slice(0, cut);
  }
  return data;
}
function fromDoc(d) {
  if (typeof d.titleMore === "string") { d.title = (d.title || "") + d.titleMore; }
  delete d.titleMore;
  return d;
}
const plain = (o) => JSON.parse(JSON.stringify(o));

// While a spinner would only cover tasks this device already shows (fast open), keep the app visible instead.
function loading(text) {
  if (APP.fastOpen && APP.fastOpen() && !document.body.classList.contains("team-gate")) return;
  gate({ spinner: true, text });
}
const LAST_KEY = "treeflow_team_last";
const rememberEntry = (uid) => { try { localStorage.setItem(LAST_KEY, uid); } catch (_) {} };
const forgetEntry = () => { try { localStorage.removeItem(LAST_KEY); } catch (_) {} };
function gate({ title = "", text = "", actions = [], spinner = false, small = "" }) {
  APP.openGate();
  const body = $("team-gate-body");
  body.innerHTML = (spinner ? `<div class="tg-spinner" aria-hidden="true"></div>` : "")
    + (title ? `<div class="tg-title">${esc(title)}</div>` : "")
    + (text ? `<div class="tg-text">${text}</div>` : "")
    + `<div class="tg-actions"></div>`
    + (small ? `<div class="tg-small">${small}</div>` : "");
  const box = body.querySelector(".tg-actions");
  actions.forEach(a => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "btn " + (a.cls || "");
    b.innerHTML = a.html || esc(a.label);
    b.addEventListener("click", a.onClick);
    box.appendChild(b);
  });
}
const GOOGLE_ICON = `<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>`;

// ---------- start ----------
async function start() {
  loading("Loading TreeFlow…");
  let fb;
  try {
    const [app, auth, fs] = await Promise.all([
      import(`${SDK}/firebase-app.js`),
      import(`${SDK}/firebase-auth.js`),
      import(`${SDK}/firebase-firestore.js`)
    ]);
    fb = { ...app, ...auth, ...fs };
  } catch (err) {
    console.error(err);
    gate({
      title: "Can't reach TreeFlow's servers",
      text: "You need an internet connection the first time you sign in on this device.",
      actions: [{ label: "Try again", cls: "btn-primary", onClick: () => location.reload() }]
    });
    return;
  }
  new Team(fb).init();
}

// Voice messages: see heard()
const ASK = "ask:", isAsk = (id) => String(id || "").startsWith(ASK); // a conversation without a task, where a task's id is used otherwise
const VOICE_TEXT = /^🎤 Voice message (\d+):(\d\d) \[voice:([a-f0-9]{32})\]$/, soundClock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, "0")}`;
const VM_PLAY = `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M4.5 2.3v11.4a.6.6 0 0 0 .9.5l9-5.7a.6.6 0 0 0 0-1l-9-5.7a.6.6 0 0 0-.9.5z"></path></svg>`;
const VM_PAUSE = `<svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><rect x="3" y="2" width="3.5" height="12" rx="1"></rect><rect x="9.5" y="2" width="3.5" height="12" rx="1"></rect></svg>`;
const VM_SILENT = "data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQIAAAAAAA==";
// The box to write a comment in: 🔒 makes it private
const COMMENT_BOX = `<div class="pv-note" role="status" hidden>🔒 Only you will see this</div><div class="pv-box"><textarea class="input" rows="1" maxlength="2000" placeholder="Comment, @ to tag" aria-label="Write a comment"></textarea><button type="button" class="pv-lock" aria-pressed="false" aria-label="Private comment" title="Private: only you will see it"><span>🔒</span></button></div><button type="button" class="btn btn-primary">Send</button>`;
class Team {
  constructor(fb) {
    this.fb = fb;
    this.user = null;
    this.teamData = null;
    this.ready = false;
    this.unsubs = [];
    this.veiled = new Map();          // id -> { t, c }: a teammate's new tasks that are still being uploaded (veil)
    this.remoteTasks = new Map();     // id -> task as the server (and pending local writes) has it
    this.synced = new Map();          // id -> canon() of what we last sent or received
    this.sent = new Map();            // id -> { t, c, at, late }: sent from here, not back in a snapshot yet
    this.syncedTags = null;
    this.syncedStatuses = null;
    this.syncedViewOrder = null;
    this.syncedViews = new Map();     // id -> canon() of shared/personal views
    this.syncedBuiltins = new Map();  // built-in view id -> canon() of the team's settings for it
    this.teamViews = [];
    this.personalViews = [];
    this.movedViews = new Set();      // ids of views just shared or made private again; the copy they had goes in the same save
    this.viewsLoaded = { team: false, personal: false };
    this.syncedFolds = null;          // canon() of this person's collapsed folders as last saved/received
    this.foldTimer = null;
    this.sheetTaskId = null;          // task open in the edit sheet (for comments)
    this.commentUnsub = null;
    this.comments = [];
    this.card = null;                 // newest comments on the open task's card: { taskId, comments, loaded, unsub }
    this.page = null;                 // the comments page, same shape
    this.seen = null;                 // task id -> time of the newest comment this person has read (null: not loaded yet)
    this.reading = new Set();         // the feeds of comments on screen in full
    this.commentDrafts = new Map();   // task id -> a comment typed on the page but not sent: { text, lock }
    this.privates = new Map();        // task id -> this person's private comments on it, oldest first
    this.reminders = new Map();       // task id -> this person's own reminder on it
    this.given = new Map();           // the owner's tasks given to Claude: task id -> { at, sig, title, description, subs }
    this.claudeStates = {};           // how far Claude is with them, from the server
    this.asks = new Map();           // conversations without a task (worker/ask.js): id → { id, people, list }
    this.unfollowed = new Set();      // the tasks they made whose comments they don't want to be notified of
    this.feeds = new Set();           // the comment feeds that are open, to show a new private comment in
  }

  init() {
    const { initializeApp, getAuth, initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
      connectAuthEmulator, connectFirestoreEmulator, onAuthStateChanged, getRedirectResult } = this.fb;
    this.app = initializeApp(firebaseConfig);
    this.auth = getAuth(this.app);
    let cache;
    try { cache = persistentLocalCache({ tabManager: persistentMultipleTabManager() }); } catch (_) { cache = undefined; }
    this.db = initializeFirestore(this.app, { ignoreUndefinedProperties: true, ...(cache ? { localCache: cache } : {}) });
    if (useEmulator) {
      connectAuthEmulator(this.auth, "http://localhost:9099", { disableWarnings: true });
      connectFirestoreEmulator(this.db, "localhost", 8080);
      window.__tfTeam = this;
      // Tests sign in without the Google popup.
      window.__tfTestSignIn = (email, name) => this.fb.signInWithCredential(this.auth,
        this.fb.GoogleAuthProvider.credential(JSON.stringify({ sub: "uid-" + lower(email).replace(/[^a-z0-9]/g, ""), email, email_verified: true, name: name || email.split("@")[0] })));
    }
    this.teamRef = this.fb.doc(this.db, "teams", TEAM_ID);
    this.wireSounds();
    // The app hooks
    APP.team = {
      onLocalSave: () => this.onLocalSave(),
      isOwner: () => this.isOwner(),
      // Why these tasks can't be deleted by this person ("" when they can): told before asking to confirm
      deleteBlocked: (ids) => (this.isOwner() || this.perm("devDeleteAny") || ids.every(id => { const t = this.remoteTasks.get(id); return !t || (this.perm("devDeleteOwn") && t.createdBy === this.user.uid); }) ? "" : this.noDeleteText()),
      video: (method, path, body) => this.videoCall(method, path, body),
      heldTasks: (list) => this.heldTasks(list),
      shareHeld: (id) => this.shareHeld(id),
      file: (method, path) => this.videoCall(method, path, null, "/api/file"),
      sendFile: (job, onSent, onStart) => this.sendUp("/api/file/" + job.id, job.blob, { "Content-Type": job.type || "application/octet-stream", "X-File-Name": encodeURIComponent(job.name) }, onSent, onStart),
      token: () => this.user.getIdToken(),
      sendSound: (taskId, id, sec, lock) => this.sendSound(taskId, id, sec, lock),
      stopSound: () => this.stopSound(),
      voice: (sound, day, comment) => this.voice(sound, day, comment),
      subtasks: (task) => this.subtasksOf(task),
      refine: (task) => this.refineTask(task),
      writing: (method, id, body, day) => this.writingCall(method, id, body, day),
      aiAway: (d) => this.aiAway(d),
      videoSound: (path, sound) => this.videoSound(path, sound),
      videoPart: (path, piece, onSent, onStart) => this.videoPart(path, piece, onSent, onStart),
      saveTips: (t) => { if (this.user) this.fb.setDoc(this.fb.doc(this.db, "users", this.user.uid, "prefs", "tips"), t, { merge: true }).catch(err => console.warn("Tips not saved:", err.code || err)); },
      saveOrder: (az) => this.saveOrder(az),
      canDeleteView: (v) => (v.scope === "team" ? this.isOwner() : true),
      // A private view became the team's: known at once, so it never drops out of the list in between
      viewShared: (v) => {
        this.personalViews = this.personalViews.filter(x => x.id !== v.id);
        this.teamViews = [...this.teamViews.filter(x => x.id !== v.id), { ...plain(v), scope: "team", builtin: false }];
        this.movedViews.add(v.id);
      },
      // And back: only the owner's again
      viewUnshared: (v) => {
        this.teamViews = this.teamViews.filter(x => x.id !== v.id);
        this.personalViews = [...this.personalViews.filter(x => x.id !== v.id), { ...plain(v), scope: "personal", builtin: false }];
        this.movedViews.add(v.id);
      },
      // (the Team tab and Goals are on until they're switched off, also in teams from before the switch)
      perm: (key) => (key === "devSeeTeam" || key === "devSeeGoals" ? (this.settings().perms || {})[key] !== false : this.perm(key)),
      startSort: () => (this.settings().start || {}).prioSort || "manual",
      allowMembers: (key, on = true) => this.fb.updateDoc(this.teamRef, { ["settings.perms." + key]: on }).then(() => true, e => { this.writeError(e); return false; }),
      canEditTags: () => this.isOwner() || this.perm("devEditTags"),
      canSeeTeamPage: () => this.canSeeTeamPage(),
      canAssignAny: () => this.perm("devAssign"),
      ready: () => this.ready,
      activity: (from) => this.activityFeed(from),
      activityStop: () => this.stopActivity(),
      // The Chat look: the messages and events of one task, live; and the newest entries of everyone, for the list of chats
      chatFeed: (id, onChange) => this.chatFeed(id, onChange),
      sendMessage: (id, text) => { const box = { value: text, style: {} }; return this.addComment(box, id).then(() => !box.value); },
      deleteMessage: (id, message) => this.deleteComment(message, id, true),
      recentLog: () => this.recentLog(),
      recentStop: () => { if (this.recent) { this.recent.unsub(); this.recent = null; } },
      // The Microsoft Teams meeting for "When done, move to … and call": one link for the whole team
      meetLink: () => String((this.teamData && this.teamData.settings && this.teamData.settings.meetLink) || ""),
      saveMeetLink: (url) => this.fb.updateDoc(this.teamRef, { "settings.meetLink": url }).then(() => true, e => { this.writeError(e); return false; }),
      // The place list of the whole team starts in this task (the owner pins it)
      startPlace: () => (this.teamData && this.teamData.settings && this.teamData.settings.startPlace) || null,
      saveStartPlace: (id) => {
        if (!this.isOwner()) return;
        this.teamData = { ...this.teamData, settings: { ...this.teamData.settings, startPlace: id || null } }; // shown at once
        this.fb.updateDoc(this.teamRef, { "settings.startPlace": id || null }).catch(e => this.writeError(e));
      },
      saveLook: (look) => this.fb.updateDoc(this.teamRef, { "settings.look": look }).catch(e => this.writeError(e)),
      // Questions without a task: only the people in them can read them
      asks: () => [...this.asks.values()].filter(a => a.list.length),
      askNew: (a) => this.askNew(a),
      askWords: (c) => this.heard(c).text,
      askTitle: (a) => this.askTitle(a),
      sendAsk: (to, text) => this.sendAsk(to, text),
      openAsk: (id) => { if (this.asks.has(id)) this.openCommentsPage(ASK + id); },
      askLook: () => this.askSoon(0),
      commentOn: (id, text, also) => { const box = { value: text, style: {} }; return this.addComment(box, id, also).then(() => !box.value); },
      known: (id) => this.remoteTasks.has(id),
      taggedIn: (text) => [...new Set(this.tagsIn(text).flatMap(g => g.uids))].filter(u => u !== this.user.uid),
      unread: (t) => this.unread(t),
      taggedMe: (t) => this.taggedMe(t),
      lastWords: (t) => this.lastWords(t),
      markAllRead: (ids) => this.markAllRead(ids),
      ago: (ms) => this.ago(ms),
      privateNotes: (id) => this.privates.get(id) || [],
      reminderOf: (id) => this.reminders.get(id) || null,
      claudeOf: (id) => this.claudeOf(id),
      claudeGive: (ids) => this.claudeGive(ids),
      claudeTake: (id) => this.claudeTake(id),
      setReminder: (id, rem) => this.setReminder(id, rem),
      keepFolds: () => this.queueFolds(true),
      pushState: () => (!this.pushCan() ? "none" : Notification.permission === "denied" ? "blocked" : this.pushChoice().on && Notification.permission === "granted" ? "on" : "off"),
      turnOnPush: () => this.turnOnPush(),
      openComments: (id) => { if (this.remoteTasks.has(id)) this.openCommentsPage(id); },
      members: () => (this.teamData && this.teamData.members) || {},
      user: () => this.user
    };
    getRedirectResult(this.auth).catch(err => this.authError(err));
    onAuthStateChanged(this.auth, (user) => this.onUser(user));
    window.addEventListener("treeflow:sheet", (e) => this.onSheet(e.detail || {}));
    window.addEventListener("treeflow:card", (e) => this.onCard((e.detail || {}).taskId || null));
    document.addEventListener("visibilitychange", () => this.reading.forEach(f => this.markRead(f)));
    window.addEventListener("online", () => this.renderHeader());
    window.addEventListener("offline", () => this.renderHeader());
  }

  isOwner() { return !!(this.user && this.teamData && this.teamData.ownerUid === this.user.uid); }
  noDeleteText() { return this.perm("devDeleteOwn") ? "You can only delete tasks you created" : "The team owner has turned off deleting tasks"; }
  perm(key) { const p = this.teamData && this.teamData.settings && this.teamData.settings.perms; return !!(p && p[key]); }
  // On unless the owner turned it off (teams from before this setting have no value)
  canSeeTeamPage() { const p = this.settings().perms; return this.isOwner() || !p || p.devSeeTeam !== false; }
  settings() { return (this.teamData && this.teamData.settings) || DEFAULT_SETTINGS; }

  // ---------- sign-in ----------
  showSignIn(note) {
    gate({
      title: "Sign in to TreeFlow",
      text: note || (/[?&](open|view)=/.test(location.search) ? "Sign in to open this link." : "Your team's tasks, in one shared tree."),
      actions: [{ html: `${GOOGLE_ICON}<span>Sign in with Google</span>`, cls: "tg-google", onClick: () => this.signIn() }],
      small: "Invite-only: ask the team owner to add your email."
    });
  }
  async signIn() {
    const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = this.fb;
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    try {
      await signInWithPopup(this.auth, provider);
    } catch (err) {
      if (["auth/popup-blocked", "auth/operation-not-supported-in-this-environment", "auth/cancelled-popup-request"].includes(err.code)) {
        try { await signInWithRedirect(this.auth, provider); } catch (e2) { this.authError(e2); }
      } else this.authError(err);
    }
  }
  authError(err) {
    if (!err || err.code === "auth/popup-closed-by-user" || err.code === "auth/user-cancelled") return;
    console.error(err);
    const msg = err.code === "auth/unauthorized-domain"
      ? `This site's address isn't allowed to sign in yet. In Firebase: Authentication → Settings → Authorized domains, add <b>${esc(location.hostname)}</b>.`
      : `Sign-in didn't work (${esc(err.code || err.message)}). Try again.`;
    this.showSignIn(msg);
  }
  async signOut() {
    await this.sendNews();
    await this.pushOff(true); // the next person on this device doesn't get theirs
    this.stop();
    await this.fb.signOut(this.auth);
  }

  async onUser(user) {
    this.stop();
    this.user = user;
    if (!user) { forgetEntry(); this.showSignIn(); return; }
    loading("Opening your team…");
    try {
      await this.enterTeam();
    } catch (err) {
      console.error(err);
      gate({
        title: "Couldn't open the team",
        text: esc(err.code === "unavailable" ? "You seem to be offline. Connect once to finish signing in." : (err.message || String(err))),
        actions: [{ label: "Try again", cls: "btn-primary", onClick: () => this.onUser(this.user) },
          { label: "Sign out", onClick: () => this.signOut() }]
      });
    }
  }

  async enterTeam() {
    const { getDoc, setDoc, updateDoc, serverTimestamp } = this.fb;
    const u = this.user, email = lower(u.email);
    let snap = null;
    // This device's copy of the team first (instant); the live listener checks it against the server right after.
    try {
      const cached = await this.fb.getDocFromCache(this.teamRef);
      const d = cached.exists() ? cached.data() : null;
      if (d && d.members && d.members[u.uid]) snap = cached;
    } catch (_) { /* not on this device yet */ }
    try {
      if (!snap) snap = await getDoc(this.teamRef);
    } catch (err) {
      if (err.code === "permission-denied") {
        if (email === lower(ownerEmail)) { this.rulesProblem(err); return; }
        this.notOnTeam(); return;
      }
      throw err;
    }
    if (!snap.exists()) {
      if (email !== lower(ownerEmail)) {
        gate({ title: "The team isn't set up yet", text: `The owner needs to sign in first. You're signed in as <b>${esc(u.email)}</b>.`,
          actions: [{ label: "Sign out", onClick: () => this.signOut() }] });
        return;
      }
      const personal = this.personalState();
      await setDoc(this.teamRef, {
        name: "TreeFlow team",
        ownerUid: u.uid,
        ownerEmail: email,
        createdAt: serverTimestamp(),
        members: { [u.uid]: { name: u.displayName || email, email, photo: u.photoURL || null, role: "owner", capacityHrs: DEFAULT_CAPACITY } },
        invites: [],
        settings: DEFAULT_SETTINGS,
        tagGroups: plain((personal && personal.tagGroups) || APP.getState().tagGroups || [])
      });
      snap = await getDoc(this.teamRef);
    }
    let data = snap.data();
    if (!data.members || !data.members[u.uid]) {
      if ((data.invites || []).map(lower).includes(email)) {
        await updateDoc(this.teamRef, {
          [`members.${u.uid}`]: { name: u.displayName || email, email, photo: u.photoURL || null, role: "member", capacityHrs: DEFAULT_CAPACITY }
        });
        snap = await getDoc(this.teamRef);
        data = snap.data();
      } else { this.notOnTeam(); return; }
    }
    this.teamData = data;
    this.listen();
  }

  // The owner was refused: Firebase's rules aren't the ones from firestore.rules (yet).
  rulesProblem(err) {
    console.warn("Owner refused by Firestore rules:", err && err.message);
    gate({
      title: "Firebase isn't letting TreeFlow in yet",
      text: `You're signed in as <b>${esc(this.user.email)}</b>, the team owner, but the database refused to open the team. `
        + `This almost always means the security rules in Firebase are missing or out of date.<br><br>`
        + `In the Firebase console: <b>Firestore Database → Rules</b>, replace everything with the contents of <b>firestore.rules</b> from the repo, then tap <b>Publish</b>. Wait a minute and tap Try again.`,
      actions: [{ label: "Try again", cls: "btn-primary", onClick: () => this.onUser(this.user) },
        { label: "Sign out", onClick: () => this.signOut() }],
      small: esc((err && err.code) || "")
    });
  }

  notOnTeam() {
    forgetEntry();
    gate({
      title: "You're not on this team yet",
      text: `You're signed in as <b>${esc(this.user && this.user.email)}</b>. TreeFlow is invite-only: ask the owner to add this email, then sign in again.`,
      actions: [{ label: "Use another account", cls: "btn-primary", onClick: async () => { await this.signOut(); this.signIn(); } },
        { label: "Sign out", onClick: () => this.signOut() }]
    });
  }

  personalState() {
    try { return JSON.parse(localStorage.getItem(APP.personalStorageKey) || "null"); } catch (_) { return null; }
  }

  // ---------- live listeners ----------
  listen() {
    const { onSnapshot, collection } = this.fb;
    let firstTasks = true;
    this.unsubs.push(onSnapshot(this.teamRef, (snap) => {
      if (!snap.exists()) return;
      const data = snap.data();
      if (!data.members || !data.members[this.user.uid]) { this.stop(); this.notOnTeam(); return; }
      this.teamData = data;
      this.applyTeamDoc();
    }, (err) => this.listenError(err, "team")));
    this.unsubs.push(onSnapshot(collection(this.teamRef, "tasks"), { includeMetadataChanges: true }, (snap) => {
      this.fromCache = snap.metadata.fromCache;
      this.renderHeader();
      if (snap.metadata.hasPendingWrites === false && !snap.docChanges().length && !firstTasks) return;
      this.applyTasks(snap);
      if (firstTasks) { firstTasks = false; this.afterFirstLoad(snap); }
    }, (err) => this.listenError(err, "team")));
    this.unsubs.push(onSnapshot(collection(this.teamRef, "views"), (snap) => {
      this.teamViews = snap.docs.map(d => ({ ...d.data(), id: d.id, scope: "team", builtin: false }));
      this.viewsLoaded.team = true;
      this.applyViews();
    }, (err) => { this.viewsLoaded.team = true; this.applyViews(); this.listenError(err, "extra"); }));
    // This person's collapsed folders and time chips, shared across their devices
    this.unsubs.push(onSnapshot(this.fb.doc(this.db, "users", this.user.uid, "prefs", "ui"), (snap) => this.applyFolds(snap), (err) => this.listenError(err, "extra")));
    // Hidden tasks they want a notification about: only what is really saved goes to the server (from any of their devices)
    this.unsubs.push(onSnapshot(this.fb.doc(this.db, "users", this.user.uid, "prefs", "ui"), { includeMetadataChanges: true }, (snap) => {
      if (snap.metadata.hasPendingWrites || (snap.metadata.fromCache && !this.wakesLive)) return; // (once known, what was last saved counts)
      const d = snap.data() || {};
      this.wakes = { snoozed: d.snoozed || {}, bell: d.snoozeBell || {} };
      this.wakesLive = true;
      if (this.remindersLive && this.ready && this.remindSent !== this.remindText()) { this.planFast = true; this.planSoon(); }
    }, (err) => this.listenError(err, "extra")));
    // Which comments they have read, on any of their devices
    this.unsubs.push(onSnapshot(this.fb.doc(this.db, "users", this.user.uid, "prefs", "seen"), (snap) => {
      const got = (snap.exists() && snap.data().seen) || {}, was = this.seen || new Map();
      this.seen = new Map(Object.entries(got));
      was.forEach((at, id) => { if (at > (this.seen.get(id) || 0)) this.seen.set(id, at); });
      if (this.ready) setTimeout(() => APP.applyRemote(() => {}, { soon: true }), 0);
      this.renderCard();
    }, (err) => this.listenError(err, "extra")));
    // Which first-time tips they have seen (asks for metadata too: otherwise "none yet" from the server doesn't come after "none" from the cache)
    this.unsubs.push(onSnapshot(this.fb.doc(this.db, "users", this.user.uid, "prefs", "tips"), { includeMetadataChanges: true }, (snap) => {
      if (!snap.metadata.hasPendingWrites && (snap.exists() || !snap.metadata.fromCache)) APP.tipsFrom(this.user.uid, snap.exists() ? snap.data() : {});
    }, (err) => this.listenError(err, "extra")));
    // Their private comments (🔒), kept in their own space: the rules let nobody else read it
    this.unsubs.push(onSnapshot(collection(this.db, "users", this.user.uid, "private"), (snap) => {
      const by = this.user.uid, all = snap.docs.map(d => this.heard({ ...d.data(), id: d.id, by, private: true })).sort((x, y) => x.at - y.at);
      this.privates = new Map();
      all.forEach(c => { if (!this.privates.has(c.taskId)) this.privates.set(c.taskId, []); this.privates.get(c.taskId).push(c); });
      this.feeds.forEach(f => { if (f.loaded) f.mix(); });
      this.renderSheetTeam();
      if (this.ready) setTimeout(() => APP.render(), 0);
    }, (err) => this.listenError(err, "extra")));
    // The owner's tasks for Claude, also in their own space: nobody else can give one, or sees which they are
    if (this.isOwner()) this.unsubs.push(onSnapshot(collection(this.db, "users", this.user.uid, "claude"), { includeMetadataChanges: true }, (snap) => {
      const first = !this.givenLive;
      this.given = new Map(snap.docs.map(d => [d.id, d.data()]));
      this.givenLive = !snap.metadata.fromCache;
      if (snap.docChanges().length) this.claudeChanged();
      this.claudeSoon();
      if (first && this.givenLive) this.claudeAsk();
    }, () => {}));
    // Their reminders, kept the same way. The server gets a copy with the plan (sendPlan), and sends them at their time
    this.unsubs.push(onSnapshot(collection(this.db, "users", this.user.uid, "reminders"), { includeMetadataChanges: true }, (snap) => {
      const before = JSON.stringify([...this.reminders].sort());
      this.reminders = new Map(snap.docs.map(d => [d.id, d.data()]));
      if (this.ready && before !== JSON.stringify([...this.reminders].sort())) setTimeout(() => APP.applyRemote(() => {}, { soon: true }), 0); // (the cards show them)
      this.remindersLive = !snap.metadata.fromCache;
      if (this.remindersLive && !snap.metadata.hasPendingWrites && this.ready && this.remindSent !== this.remindText()) { this.planFast = true; this.planSoon(); }
    }, (err) => this.listenError(err, "extra")));
    // What they unfollowed: the same way
    this.unsubs.push(onSnapshot(collection(this.db, "users", this.user.uid, "unfollowed"), { includeMetadataChanges: true }, (snap) => {
      this.unfollowed = new Set(snap.docs.map(d => d.id));
      this.unfollowLive = !snap.metadata.fromCache;
      this.drawFollow();
      if (this.remindersLive && this.unfollowLive && !snap.metadata.hasPendingWrites && this.ready && this.remindSent !== this.remindText()) { this.planFast = true; this.planSoon(); }
    }, (err) => this.listenError(err, "extra")));
    this.unsubs.push(onSnapshot(collection(this.db, "users", this.user.uid, "views"), (snap) => {
      this.personalViews = snap.docs.map(d => ({ ...d.data(), id: d.id, scope: "personal", builtin: false })).filter(v => !this.teamViews.some(t => t.id === v.id));
      this.viewsLoaded.personal = true;
      this.applyViews();
    }, (err) => { this.viewsLoaded.personal = true; this.applyViews(); this.listenError(err, "extra"); }));
  }
  // kind "team": the team itself or its tasks — a refusal means you lost access (or, for the owner, the rules are wrong).
  // kind "extra": views, synced folders, comments — a refusal only switches that feature off.
  listenError(err, kind) {
    if (err.code !== "permission-denied") { console.error(err); return; }
    if (kind === "extra") {
      console.warn("A team feature was refused by the Firebase rules:", err.message);
      if (!this.rulesNoteShown) {
        this.rulesNoteShown = true;
        APP.toast(this.isOwner() ? "Some features need the latest Firebase rules: paste firestore.rules in the Firebase console and Publish" : "Some features are off until the team owner updates the Firebase rules");
      }
      return;
    }
    this.stop();
    if (this.user && lower(this.user.email) === lower(ownerEmail)) { this.rulesProblem(err); return; }
    this.notOnTeam();
  }
  stop() {
    this.unsubs.forEach(u => { try { u(); } catch (_) {} });
    this.unsubs = [];
    this.news = [];
    if (this.recent) { this.recent.unsub(); this.recent = null; }
    this.ready = false;
    this.seen = null;
    this.remoteTasks.clear();
    this.veiled.clear();
    this.heldSent = null;
    clearTimeout(this.veilTimer);
    this.sent.clear();
    this.synced.clear();
    this.syncedViews.clear();
    this.syncedTags = null;
    this.syncedStatuses = null;
    this.syncedViewOrder = null;
    this.syncedFolds = null;
    clearTimeout(this.foldTimer);
    this.stopComments();
    this.stopCard();
    this.stopActivity();
    this.closeCommentsPage();
    this.commentDrafts.clear();
    this.stopSound();
    (this.soundUrls || new Map()).forEach(u => URL.revokeObjectURL(u));
    this.soundUrls = null;
    this.privates.clear();
    clearTimeout(this.askTimer);
    this.asks.clear();
    this.askAt = 0;
    this.reminders.clear();
    this.given.clear();
    this.givenLive = false;
    this.claudeSent = null;
    this.claudeStates = {};
    clearTimeout(this.claudeTimer);
    clearTimeout(this.claudeAsking);
    this.unfollowed.clear();
    this.wakes = null;
    this.remindersLive = this.unfollowLive = this.wakesLive = false;
    this.remindSent = null;
    this.viewsLoaded = { team: false, personal: false };
    const box = document.getElementById("team-menu-items");
    if (box) box.remove();
    const av = document.getElementById("team-avatar");
    if (av) av.remove();
  }

  afterFirstLoad(snap) {
    const personal = this.personalState();
    const personalTasks = (personal && Array.isArray(personal.tasks)) ? personal.tasks : [];
    if (this.isOwner() && snap.empty && !this.teamData.migratedAt && personalTasks.length) {
      gate({
        title: "Move your tasks into the team?",
        text: `You have <b>${personalTasks.length}</b> tasks on this device. Move them into the shared team space so your teammates see them too? Your copy on this device stays as it is.`,
        actions: [
          { label: `Move ${personalTasks.length} tasks`, cls: "btn-primary", onClick: () => this.migrate(personal) },
          { label: "Start with an empty team", onClick: () => { this.fb.updateDoc(this.teamRef, { migratedAt: Date.now() }); this.openApp(); } }
        ]
      });
      return;
    }
    this.openApp();
  }

  async migrate(personal) {
    const { writeBatch, doc, collection } = this.fb;
    const tasks = personal.tasks || [];
    gate({ spinner: true, text: `Moving ${tasks.length} tasks…` });
    try {
      const ops = tasks.map(t => {
        const data = plain(t);
        delete data.id;
        data.createdBy = this.user.uid;
        data.updatedBy = this.user.uid;
        toDoc(data);
        return (b) => b.set(doc(collection(this.teamRef, "tasks"), t.id), data);
      });
      (personal.views || []).filter(v => !v.builtin).forEach(v => {
        const data = plain(v); delete data.id; delete data.scope; data.builtin = false;
        ops.push((b) => b.set(doc(collection(this.teamRef, "views"), v.id), data));
      });
      ops.push((b) => b.update(this.teamRef, { migratedAt: Date.now(), tagGroups: plain(personal.tagGroups || []) }));
      for (let i = 0; i < ops.length; i += 400) {
        const b = writeBatch(this.db);
        ops.slice(i, i + 400).forEach(fn => fn(b));
        await b.commit();
      }
      APP.toast(`Moved ${tasks.length} tasks into the team`);
      this.openApp();
    } catch (err) {
      console.error(err);
      gate({ title: "Moving didn't finish", text: esc(err.message || String(err)),
        actions: [{ label: "Try again", cls: "btn-primary", onClick: () => this.migrate(personal) }, { label: "Skip", onClick: () => this.openApp() }] });
    }
  }

  openApp() {
    this.ready = true;
    rememberEntry(this.user.uid);
    this.renderHeader();
    APP.closeGate();
    APP.render();
    this.applyStart();
    this.pushStart();
    this.askSoon(0);
  }
  // Own order or A to Z in Plan, for everyone: settings.order = { az, at }. A new "at" makes each device take it over once.
  saveOrder(az) {
    this.fb.updateDoc(this.teamRef, { "settings.order": { az: !!az, at: Date.now() } })
      .then(() => APP.toast("Saved for the whole team")).catch(e => this.writeError(e));
  }
  // Where everyone starts: settings.start = { view, prioFilter, prioSort }, set by the owner
  applyStart() {
    if (!(this.ready && this.viewsLoaded.team && this.viewsLoaded.personal)) return;
    APP.takeTeamOrder(plain(this.settings().order || null));
    APP.teamStart(plain(this.settings().start || {}));
  }

  // ---------- incoming ----------
  applyTasks(snap) {
    snap.docChanges().forEach(ch => {
      const id = ch.doc.id;
      if (ch.type === "removed") { this.remoteTasks.delete(id); this.veiled.delete(id); this.synced.delete(id); this.sent.delete(id); return; }
      const t = fromDoc({ ...ch.doc.data(), id }), c = canon(t, TASK_SKIP), mine = this.sent.get(id);
      // An older version, while a newer one from here is on its way: that one follows in a moment. (If it never does, this one counts.)
      if (mine && c !== mine.c && Date.now() - mine.at < SENT_MS) { mine.late = { t, c }; return; }
      this.sent.delete(id);
      this.veiled.delete(id);
      this.remoteTasks.set(id, t);
      this.synced.set(id, c);
    });
    this.veil();
    const { tasks, trash } = this.sorted();
    if (this.sheetTaskId) setTimeout(() => this.renderSheetTeam(), 0);
    if (this.page) this.drawLikes($("comments-page"));
    this.claudeMark = null;
    if (this.given.size) this.claudeSoon();
    APP.applyRemote(st => {
      st.tasks = tasks; st.trash = trash;
      const ids = new Set(tasks.map(t => t.id));
      if (st.focusedTaskId && !ids.has(st.focusedTaskId)) { st.focusedTaskId = null; st.focusHistory = []; }
    }, { soon: true });
  }

  // A teammate's new task whose recording or files are still being uploaded isn't here yet, nor is what was put in it (task.uploading, see
  // index.html). What was here before stays: something that was moved into it.
  veil() {
    const me = this.user.uid, all = new Map([...this.remoteTasks, ...[...this.veiled].map(([id, v]) => [id, v.t])]), hide = new Set();
    const roots = [...all.values()].filter(t => t.uploading && t.createdBy !== me);
    if (!roots.length && !this.veiled.size) return;
    const kids = new Map();
    if (roots.length) all.forEach(t => { if (t.parentId) { if (!kids.has(t.parentId)) kids.set(t.parentId, []); kids.get(t.parentId).push(t); } });
    roots.forEach(r => { const go = (t) => { if (hide.has(t.id)) return; hide.add(t.id); (kids.get(t.id) || []).forEach(k => { if (k.createdBy !== me && (k.createdAt || 0) >= (r.uploading.at || 0)) go(k); }); }; go(r); });
    all.forEach((t, id) => {
      if (hide.has(id) === this.veiled.has(id)) return;
      if (hide.has(id)) { this.veiled.set(id, { t, c: this.synced.get(id) }); this.remoteTasks.delete(id); this.synced.delete(id); this.sent.delete(id); }
      else { this.synced.set(id, this.veiled.get(id).c); this.remoteTasks.set(id, t); this.veiled.delete(id); }
    });
    if (roots.length) this.veilSoon(0);
  }
  veilSoon(ms) { clearTimeout(this.veilTimer); this.veilTimer = setTimeout(() => this.veilAsk(), ms); }
  // The phone it comes from may have finished the upload with TreeFlow closed: then the storage knows, and whoever looks first shares it.
  // (Your own, too, on another device than the one that uploads.)
  async veilAsk() {
    clearTimeout(this.veilTimer);
    const list = () => (this.user && this.ready ? [...[...this.veiled.values()].map(v => v.t), ...APP.getState().tasks].filter(t => t.uploading && !t.trashedAt) : []);
    const complete = (t) => (t.video && !t.video.temp ? 1 : 0) + (t.files || []).filter(f => f.type !== "link").length >= (t.uploading.n || 1); // everything it was made with is on it
    if (this.veilBusy || !location.protocol.startsWith("http")) return;
    this.veilBusy = true;
    let again = 12000;
    if (!document.hidden) for (const t of list().slice(0, 10)) {
      const ups = [...(t.video && t.video.up ? [["", t.video.id, "/steps", "/api/video"]] : []), ...(t.files || []).filter(f => f.up).map(f => ["f", f.id, "/link", "/api/file"])];
      if (!ups.length || t.uploading.lost || Date.now() - t.uploading.at < 15000 || !complete(t) || (t.createdBy === this.user.uid && t.uploading.dev === APP.thisDevice())) continue; // (just made, not known yet, or this device is the one that uploads)
      try {
        let all = true;
        for (const [f, id, what, base] of ups) { const d = await this.videoCall("GET", `/${id}${what}`, null, base); if (!(f ? d.url : d.has)) { all = false; break; } }
        if (!all || !this.user) continue;
        // (its own phone does this itself, in a moment, when TreeFlow is open there)
        this.veilThere = this.veilThere || new Set();
        if (!this.veilThere.has(t.id)) { this.veilThere.add(t.id); again = 5000; continue; }
        // (as it is on the server now: its phone may be adding to it)
        const ref = this.fb.doc(this.fb.collection(this.teamRef, "tasks"), t.id), there = new Set(ups.map(x => x[1]));
        await this.fb.runTransaction(this.db, async (tx) => {
          const d = (await tx.get(ref)).data();
          if (!d || !d.uploading || d.uploading.lost || !complete(d) || (d.video && d.video.up && !there.has(d.video.id)) || (d.files || []).some(f => f.up && !there.has(f.id))) return;
          tx.update(ref, { uploading: this.fb.deleteField(), ...(d.video && d.video.up ? { "video.up": this.fb.deleteField() } : {}), ...((d.files || []).some(f => f.up) ? { files: d.files.map(({ up, ...f }) => f) } : {}) });
        });
      } catch (_) {}
    }
    this.veilBusy = false;
    if (list().length) this.veilSoon(again); else this.veilTimer = 0;
  }
  // Your own tasks that the others don't see yet: the server reminds you when that takes long
  heldTasks(list) {
    this.heldSent = this.heldSent || new Map();
    if (!this.veilTimer) this.veilSoon(12000);
    if (!location.protocol.startsWith("http")) return;
    list.forEach(t => {
      const wait = APP.uploadsLeft(t).left, lost = Boolean(t.uploading.lost), sig = canon([wait, lost, t.title]);
      if ((!wait.length && !lost) || this.heldSent.get(t.id) === sig) return;
      this.heldSent.set(t.id, sig);
      this.heldPost = this.videoCall("POST", "/held", { task: t.id, title: t.title, wait, lost }, "/api/push").catch(() => { this.heldSent.delete(t.id); });
    });
  }
  shareHeld(id) {
    if (this.heldSent) this.heldSent.delete(id);
    if (location.protocol.startsWith("http")) Promise.all([this.heldPost, this.fb.waitForPendingWrites(this.db)]).then(() => this.videoCall("POST", "/share", { task: id }, "/api/push")).catch(() => {});
  }
  // Is a task, or was it, still unknown to the others? was: how it and others were before
  unknownYet(t, was) {
    if (APP.uploadingRoot(t)) return true;
    const seen = new Set();
    for (let p = t; p && !seen.has(p.id); p = p.parentId && was.get(p.parentId)) { seen.add(p.id); if (p.uploading && (p === t || (t.createdAt || 0) >= p.uploading.at)) return true; }
    return false;
  }

  // Sent, but it never came back as it was sent: what the team has counts
  sentLate(id, mine) {
    if (this.sent.get(id) !== mine) return;
    this.sent.delete(id);
    if (!mine.late) return;
    this.remoteTasks.set(id, mine.late.t);
    this.synced.set(id, mine.late.c);
    const { tasks, trash } = this.sorted();
    APP.applyRemote(st => { st.tasks = tasks; st.trash = trash; }, { soon: true });
  }

  // Deleted tasks stay in the collection for 3 days, marked with trashedAt: the app keeps them apart, in state.trash
  sorted() {
    const all = [...new Map([...this.remoteTasks, ...[...this.sent].map(([id, m]) => [id, m.t])]).values()].map(t => ({ ...t }));
    return { all, tasks: all.filter(t => !t.trashedAt), trash: all.filter(t => t.trashedAt) };
  }

  // Once, for a team from before: only the owner sets priorities. It can be turned on again in Team settings.
  strictPrio() {
    const s = this.teamData && this.teamData.settings;
    if (!s || s.prioStrict || !this.isOwner() || this.strictSent) return;
    this.strictSent = true;
    this.fb.updateDoc(this.teamRef, { "settings.prioStrict": true, "settings.perms.devReorderPrio": false }).catch(e => { this.strictSent = false; console.warn("Priority setting not saved:", e.code || e); });
  }
  applyTeamDoc() {
    this.strictPrio();
    const d = this.teamData, st = APP.getState(), s = this.settings();
    const tagsJson = canon(d.tagGroups || []);
    const changes = [];
    if (Array.isArray(d.tagGroups) && tagsJson !== canon(st.tagGroups)) changes.push(x => { x.tagGroups = plain(d.tagGroups); });
    this.syncedTags = tagsJson;
    // The status list is the team's, set by the owner
    const stJson = canon(d.statusList || null);
    if (Array.isArray(d.statusList) && stJson !== canon(st.statusList || null)) changes.push(x => { x.statusList = plain(d.statusList); });
    this.syncedStatuses = Array.isArray(d.statusList) ? stJson : canon(null);
    // The order of the views bar is the team's, set by the owner
    const ordJson = canon(d.viewOrder || null);
    if (Array.isArray(d.viewOrder) && ordJson !== canon(st.teamViewOrder || null)) changes.push(x => { x.teamViewOrder = plain(d.viewOrder); });
    else if (!Array.isArray(d.viewOrder) && this.isOwner() && Array.isArray(st.viewOrder) && !Array.isArray(st.teamViewOrder)) changes.push(x => { x.teamViewOrder = [...st.viewOrder]; });
    this.syncedViewOrder = Array.isArray(d.viewOrder) ? ordJson : canon(null);
    // The look the owner chose for everyone
    if (canon(s.look || null) !== canon(st.teamLook || null)) changes.push(x => { const was = APP.lookNow(); x.teamLook = s.look ? plain(s.look) : null; if (APP.lookNow() !== was) APP.lookChanged(); });
    // First time on this device: start from the owner's preferences. Locked ones always follow the owner.
    const initKey = "treeflow_team_prefs_init_" + this.user.uid;
    let first = false;
    try { first = !localStorage.getItem(initKey); localStorage.setItem(initKey, "1"); } catch (_) {}
    PREFS.forEach(p => {
      const val = s.prefs && p.key in s.prefs ? !!s.prefs[p.key] : p.def;
      const locked = !!(s.locks && s.locks[p.key]);
      const cur = p.key === "timerKeepAwake" ? st.timerKeepAwake !== false : !!st[p.key];
      if ((locked || first) && cur !== val) changes.push(x => { x[p.key] = val; });
    });
    if (changes.length) APP.applyRemote(x => changes.forEach(fn => fn(x)));
    this.applyLocksUi();
    this.renderHeader();
    if (this.ready) { APP.syncDrawerInputs(); APP.render(); }
    this.applyStart();
    // Keep open team screens current
    if ($("team-modal") && $("team-modal").classList.contains("open")) this.renderTeamModal();
    if ($("team-settings-modal") && $("team-settings-modal").classList.contains("open")) this.renderSettingsModal();
  }

  applyLocksUi() {
    const s = this.settings(), owner = this.isOwner();
    document.body.classList.toggle("team-owner", owner); // the inspector is only for the owner
    const lockedEl = (el, locked) => {
      if (!el) return;
      el.disabled = locked && !owner;
      el.title = locked && !owner ? "Set for everyone by the team owner" : "";
      const label = el.closest("label") || el;
      label.classList.toggle("locked", locked && !owner);
      let note = label.querySelector(".locked-note");
      if (locked && !owner) {
        if (!note) { note = document.createElement("span"); note.className = "locked-note"; note.textContent = "🔒 set by owner"; label.appendChild(note); }
      } else if (note) note.remove();
    };
    lockedEl($("chk-prompt-time"), !!(s.locks && s.locks.promptTimeTag));
    lockedEl($("chk-hide-done-parents"), !!(s.locks && s.locks.hideDoneParents));
    lockedEl($("btn-timer-awake"), !!(s.locks && s.locks.timerKeepAwake));
    const tagsBtn = $("btn-manage-tags");
    if (tagsBtn) { tagsBtn.hidden = !owner && !this.perm("devEditTags"); }
    // Owner-only menu items
    ["btn-open-samples", "btn-open-delete-all"].forEach(id => { const el = $(id); if (el) el.hidden = !owner; });
    [["btn-open-samples", "Sample tasks"], ["btn-open-delete-all", "Delete all tasks"], ["btn-inspect", "Inspector"], ["btn-manage-tags", "Tags", this.perm("devEditTags")]].forEach(([id, name, all]) => {
      const el = $(id), tag = el && el.querySelector(".only-me"), mine = owner && !all;
      if (el && mine && !tag) el.insertAdjacentHTML("beforeend", APP.ownTag(name)); else if (tag && !mine) tag.remove();
    });
  }

  applyViews() {
    if (!this.viewsLoaded.team || !this.viewsLoaded.personal) return;
    const overrides = this.teamViews.filter(v => v.forBuiltin);
    const custom = [...this.teamViews.filter(v => !v.forBuiltin), ...this.personalViews];
    this.syncedViews.clear();
    custom.forEach(v => this.syncedViews.set(v.id, canon(v)));
    this.syncedBuiltins.clear();
    overrides.forEach(o => this.syncedBuiltins.set(o.id, canon(builtinFields(o))));
    APP.applyRemote(st => {
      const builtins = [...st.views.filter(v => v.builtin), ...(st.goneViews || [])];
      // The team's settings for Timeline, By Time and Deadlines
      overrides.forEach(o => {
        const b = builtins.find(v => v.id === o.id && APP.isSharedBuiltin(v));
        if (!b) return;
        const fields = builtinFields(o);
        if (canon(builtinFields(b)) === canon(fields)) return;
        // If it's on screen untouched, show the new settings too
        const showNow = !fields.gone && st.activeViewId === b.id && !APP.viewDiffers(b);
        BUILTIN_FIELDS.forEach(k => { if (fields[k] === null) delete b[k]; else b[k] = fields[k]; });
        if (showNow) APP.showViewFields(b);
      });
      st.goneViews = builtins.filter(v => v.gone);
      st.views = APP.orderViews(builtins.filter(v => !v.gone).concat(custom.map(v => ({ ...v }))));
      const home = APP.homeExecView();
      if (!st.views.some(v => v.id === st.lastExecuteViewId)) st.lastExecuteViewId = home.id;
      // The view on screen was deleted: Execute's first one instead
      if (!st.views.some(v => v.id === st.activeViewId) && !(st.activeViewId === "view-tree" && st.focusedTaskId)) { st.activeViewId = home.id; APP.showViewFields(home); }
    });
    this.applyStart();
  }

  // ---------- collapsed folders (per person, synced across their devices) ----------
  foldsOf(st) {
    const ids = new Set(st.tasks.map(t => t.id));
    const tasks = {};
    Object.entries(st.collapsedTaskIds || {}).forEach(([k, v]) => { if (v && ids.has(k)) tasks[k] = true; });
    const groups = {};
    Object.entries(st.collapsedGroupKeys || {}).slice(-400).forEach(([k, v]) => { groups[k] = !!v; });
    const viewOrder = (Array.isArray(st.viewOrder) ? st.viewOrder : []).filter(x => typeof x === "string").slice(0, 200);
    return { collapsedTaskIds: tasks, collapsedGroupKeys: groups, viewOrder, estimatePicks: Array.isArray(st.estimatePicks) ? st.estimatePicks.slice(0, 24) : null, ...(st.look ? { look: { v: st.look.v, at: st.look.at } } : {}), ...(st.subsSeen ? { subsSeen: Object.fromEntries(Object.entries(st.subsSeen).filter(([k]) => ids.has(k)).slice(-600)) } : {}), ...(st.myHides ? { myHides: plain(st.myHides) } : {}), ...(st.snoozed ? { snoozed: plain(st.snoozed) } : {}), ...(st.snoozeBell ? { snoozeBell: plain(st.snoozeBell) } : {}) };
  }
  applyFolds(snap) {
    if (snap.metadata.hasPendingWrites) return;
    const st = APP.getState();
    if (!snap.exists()) {
      // First device: start the shared copy from this one
      this.syncedFolds = "";
      if (this.ready) this.queueFolds(true);
      return;
    }
    const d = snap.data();
    // An older copy without a view order keeps this device's order
    const remote = { collapsedTaskIds: d.collapsedTaskIds || {}, collapsedGroupKeys: d.collapsedGroupKeys || {}, viewOrder: Array.isArray(d.viewOrder) ? d.viewOrder : (Array.isArray(st.viewOrder) ? st.viewOrder : []),
      estimatePicks: "estimatePicks" in d ? d.estimatePicks : Array.isArray(st.estimatePicks) ? st.estimatePicks : null };
    // The look: the newest choice of this person counts
    const look = d.look && !(st.look && st.look.at > d.look.at) ? d.look : st.look;
    if (d.look) remote.look = d.look;
    if (d.myHides) remote.myHides = d.myHides; // what this person hides in the groups of the team's views
    if (d.snoozed) remote.snoozed = d.snoozed; // hidden for a few hours: task -> until
    if (d.snoozeBell) remote.snoozeBell = d.snoozeBell; // and a notification then
    if (d.subsSeen) remote.subsSeen = d.subsSeen;
    const rc = canon(remote);
    this.syncedFolds = rc;
    if (canon(this.foldsOf(st)) === rc) return;
    // Subtasks seen on any device are seen
    const seen = { ...(st.subsSeen || {}) };
    Object.entries(d.subsSeen || {}).forEach(([k, v]) => { if (!(seen[k] >= v)) seen[k] = v; });
    APP.applyRemote(x => { if (Object.keys(seen).length) x.subsSeen = seen; if (remote.myHides && canon(remote.myHides) !== canon(x.myHides || null)) APP.takeMyHides(x, plain(remote.myHides)); if (remote.snoozed) APP.takeSnoozed(x, plain(remote.snoozed)); if (remote.snoozeBell) APP.takeSnoozeBell(x, plain(remote.snoozeBell)); x.collapsedTaskIds = { ...remote.collapsedTaskIds }; x.collapsedGroupKeys = { ...remote.collapsedGroupKeys }; x.viewOrder = [...remote.viewOrder]; if (look && canon(look) !== canon(x.look || null)) { const was = APP.lookNow(); x.look = plain(look); if (APP.lookNow() !== was) APP.lookChanged(); } if (Array.isArray(remote.estimatePicks)) x.estimatePicks = [...remote.estimatePicks]; else delete x.estimatePicks; }, { soon: true });
  }
  queueFolds(now) {
    clearTimeout(this.foldTimer);
    this.foldTimer = setTimeout(() => {
      if (!this.ready || !this.user || this.syncedFolds === null) return;
      const f = this.foldsOf(APP.getState());
      const c = canon(f);
      if (c === this.syncedFolds) return;
      this.syncedFolds = c;
      this.fb.setDoc(this.fb.doc(this.db, "users", this.user.uid, "prefs", "ui"), { ...f, at: Date.now() }).catch(err => console.warn("Folders not saved:", err.code || err));
    }, now ? 0 : 800);
  }

  // ---------- task sheet: who and when, comments ----------
  onSheet({ open, taskId }) {
    const box = $("sheet-team");
    if (!box) return;
    if (!open || !taskId || !this.ready) { this.stopComments(); box.hidden = true; box.innerHTML = ""; return; }
    if (this.sheetTaskId === taskId && this.commentUnsub) { this.renderSheetTeam(); return; }
    this.stopComments();
    this.sheetTaskId = taskId;
    this.comments = [];
    this.commentsLoaded = false;
    box.hidden = false;
    box.innerHTML = `<div class="st-meta"></div><div class="st-head">Comments<button type="button" class="follow-btn" hidden></button></div><div class="st-list"><div class="st-empty">Loading…</div></div>
      <div class="st-new">${COMMENT_BOX}</div>`;
    this.wireComposer(box, () => this.sheetTaskId);
    const { onSnapshot, collection, query, orderBy } = this.fb;
    this.commentUnsub = onSnapshot(query(collection(this.teamRef, "tasks", taskId, "comments"), orderBy("at", "asc")), (snap) => {
      this.comments = snap.docs.map(d => this.heard({ id: d.id, ...d.data() }));
      this.commentsLoaded = true;
      this.renderSheetTeam();
    }, (err) => { console.warn("Comments:", err.code || err); this.commentsLoaded = true; this.renderSheetTeam(); });
    this.renderSheetTeam();
  }
  stopComments() {
    if (this.sheetTaskId) this.stopSound();
    if (this.commentUnsub) { try { this.commentUnsub(); } catch (_) {} }
    this.commentUnsub = null;
    this.sheetTaskId = null;
    APP.drawVoice(); // (a comment being spoken waits)
  }
  ago(ms) {
    if (!ms) return "";
    const s = Math.max(0, (Date.now() - ms) / 1000);
    if (s < 60) return "just now";
    if (s < 3600) return Math.floor(s / 60) + "m ago";
    if (s < 86400) return Math.floor(s / 3600) + "h ago";
    if (s < 7 * 86400) return Math.floor(s / 86400) + "d ago";
    return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }
  nameOf(uid, fallback) {
    const m = this.teamData && this.teamData.members && this.teamData.members[uid];
    if (uid && this.user && uid === this.user.uid) return "You";
    return (m && (m.name || m.email)) || fallback || "Someone";
  }
  renderSheetTeam() {
    const box = $("sheet-team");
    if (!box || box.hidden || !this.sheetTaskId) return;
    const t = this.remoteTasks.get(this.sheetTaskId) || APP.getState().tasks.find(x => x.id === this.sheetTaskId);
    const meta = box.querySelector(".st-meta");
    if (t) {
      const parts = [];
      if (t.createdBy) parts.push(`Created by <b>${esc(this.nameOf(t.createdBy))}</b>${t.createdAt ? " · " + esc(this.ago(t.createdAt)) : ""}`);
      if (t.updatedBy && (t.updatedBy !== t.createdBy || (t.updatedAt && t.createdAt && t.updatedAt - t.createdAt > 60000))) parts.push(`edited by <b>${esc(this.nameOf(t.updatedBy))}</b>${t.updatedAt ? " " + esc(this.ago(t.updatedAt)) : ""}`);
      if (t.completed && t.completedBy) parts.push(`done by <b>${esc(this.nameOf(t.completedBy))}</b>${t.completedAt ? " " + esc(this.ago(t.completedAt)) : ""}`);
      meta.innerHTML = parts.join(" · ");
    } else meta.innerHTML = "";
    this.drawFollow();
    const list = box.querySelector(".st-list");
    if (!this.commentsLoaded) return;
    this.renderCommentList(list, this.withPrivate(this.comments, this.sheetTaskId), this.sheetTaskId);
  }
  avatarOf(c) {
    const m = this.teamData.members[c.by] || { name: c.byName };
    return `<span class="team-avatar">${m.photo ? `<img src="${esc(m.photo)}" alt="" referrerpolicy="no-referrer" />` : esc(initials(m.name || c.byName, m.email))}</span>`;
  }
  // ---------- voice messages ----------
  // The comment of a voice message is a text that names its sound file, so that it is kept like any other comment.
  // Everywhere else it reads "🎤 Voice message · 0:12"
  heard(c) {
    const m = VOICE_TEXT.exec(c.text || "");
    return m ? { ...c, text: `🎤 Voice message · ${m[1]}:${m[2]}`, sound: { id: m[3], sec: Number(m[1]) * 60 + Number(m[2]) } } : c;
  }
  // The file is uploaded already. true: it is in the comments
  async sendSound(taskId, id, sec, lock) {
    const s = Math.max(1, Math.round(sec)), box = { value: `🎤 Voice message ${soundClock(s)} [voice:${id}]`, style: {} };
    if (taskId === "ask") return APP.sendNewAsk(box.value); // (from the box in Activity)
    if (lock) await this.addPrivate(box, taskId); else await this.addComment(box, taskId);
    return !box.value;
  }
  soundHtml(s) {
    return `<div class="vm-line" data-sound="${s.id}" data-sec="${s.sec}"><button type="button" class="vm-play" aria-label="Play voice message">${VM_PLAY}</button><input type="range" class="vm-seek" min="0" max="${s.sec}" step="0.1" value="0" aria-label="Where in the voice message"><span class="vm-time">${soundClock(s.sec)}</span></div>`;
  }
  // One plays at a time. this.playing = { id, state: "load" | "on" | "off", at }: kept when the list is drawn again
  paintSounds() {
    const p = this.playing;
    document.querySelectorAll(".vm-line").forEach(el => {
      const mine = p && p.id === el.dataset.sound, on = mine && p.state !== "off", b = el.querySelector(".vm-play"), look = on ? "on" : "off", sec = Number(el.dataset.sec), at = mine ? Math.min(sec, p.at) : 0;
      el.classList.toggle("loading", Boolean(mine && p.state === "load"));
      if ((b.dataset.look || "off") !== look) { b.dataset.look = look; b.innerHTML = on ? VM_PAUSE : VM_PLAY; b.setAttribute("aria-label", on ? "Pause voice message" : "Play voice message"); }
      const seek = el.querySelector(".vm-seek");
      seek.value = at;
      seek.style.setProperty("--heard", `${at / sec * 100}%`);
      el.querySelector(".vm-time").textContent = soundClock(mine && (on || at) ? at : sec);
    });
  }
  stopSound() {
    if (!this.playing) return;
    this.playing = null;
    this.player.pause();
    this.paintSounds();
  }
  async playSound(id, from) {
    if (!this.player) {
      const a = this.player = new Audio(), tick = () => { if (this.playing && this.playing.state === "on") { this.playing.at = a.currentTime; this.paintSounds(); } };
      a.addEventListener("timeupdate", tick);
      a.addEventListener("ended", () => { if (this.playing && this.playing.state === "on") { this.playing.state = "off"; this.playing.at = 0; this.paintSounds(); } });
      a.addEventListener("pause", () => { if (this.playing && this.playing.state === "on" && !a.ended) { this.playing.state = "off"; this.paintSounds(); } }); // (a call came in)
    }
    const a = this.player, was = this.playing, p = this.playing = { id, state: "load", at: from !== undefined ? from : was && was.id === id ? was.at : 0 };
    this.soundUrls = this.soundUrls || new Map();
    a.pause();
    this.paintSounds();
    let url = this.soundUrls.get(id), why = "";
    try {
      if (!url) {
        a.src = VM_SILENT; a.play().catch(() => {}); // (iPhones let it play later only when it started with the tap)
        const d = await this.videoCall("GET", `/${id}/link`, null, "/api/file");
        if (!d.url) { why = d.why; throw new Error("no link"); }
        const res = await fetch(d.url);
        if (!res.ok) throw new Error("sound " + res.status);
        this.soundUrls.set(id, url = URL.createObjectURL(await res.blob()));
      }
      if (this.playing !== p) return; // stopped, or another one meanwhile
      if (a.src !== url) {
        a.src = url;
        await new Promise((ok, no) => { a.onloadedmetadata = ok; a.onerror = () => { why = "format"; no(new Error("format")); }; });
        // A recording doesn't know its own length until it was read to the end: without it, it can't jump
        if (!Number.isFinite(a.duration)) await new Promise(ok => { const t = setTimeout(ok, 1500); a.ondurationchange = () => { if (Number.isFinite(a.duration)) { clearTimeout(t); ok(); } }; a.currentTime = 1e7; });
      }
      if (this.playing !== p) return;
      a.currentTime = p.at;
      await a.play();
      if (this.playing !== p) return;
      p.state = "on";
    } catch (err) {
      if (this.playing !== p) return;
      this.playing = null;
      APP.toast(why === "gone" ? "This voice message is no longer there" : why === "format" ? "This phone or browser can't play this recording" : "Couldn't play it. Check your internet and tap again.");
    }
    this.paintSounds();
  }
  wireSounds() {
    document.addEventListener("click", (e) => {
      const b = e.target.closest && e.target.closest(".vm-play"), id = b && b.closest(".vm-line").dataset.sound, p = this.playing;
      if (!id) return;
      if (p && p.id === id && p.state === "load") this.stopSound();
      else if (p && p.id === id && p.state === "on") { p.state = "off"; this.player.pause(); this.paintSounds(); }
      else if (APP.recordingNow()) APP.toast("Finish your recording first");
      else this.playSound(id);
    });
    document.addEventListener("input", (e) => {
      const r = e.target.closest && e.target.closest(".vm-seek"), p = this.playing;
      if (!r) return;
      const id = r.closest(".vm-line").dataset.sound, at = Number(r.value);
      if (p && p.id === id && p.state === "on") { p.at = at; this.player.currentTime = at; }
      else if (!p || p.state !== "load") { if (p && p.id !== id) this.player.pause(); this.playing = { id, state: "off", at }; }
      this.paintSounds();
    });
  }
  // The words of a comment; a private one says so, and its "@" tags nobody
  commentHtml(c) { return `${c.sound ? this.soundHtml(c.sound) : `<div class="st-text">${c.private ? esc(c.text) : this.tagHtml(c.text)}</div>`}${c.private ? `<div class="pv-mark">🔒 Only you</div>` : ""}`; }
  // 👍 below a comment, with who tapped it. Kept on the task as likes: { comment: { person: when } }, because the rules let nobody change a comment
  likeHtml(c, taskId) { return c.private || isAsk(taskId) ? "" : `<button type="button" class="lk-btn" data-like="${esc(c.id)}" data-task="${esc(taskId)}" data-by="${esc(c.by)}">${this.likeWords(c.id, taskId)}</button>`; }
  likersOf(id, taskId) {
    const me = this.user.uid, by = (((this.remoteTasks.get(taskId) || {}).likes || {})[id]) || {};
    return Object.keys(by).sort((x, y) => (y === me) - (x === me) || by[x] - by[y]);
  }
  likeWords(id, taskId) { return `<i aria-hidden="true">👍</i>${this.likersOf(id, taskId).map((u, i, all) => `<span>${esc(this.nameOf(u).split(" ")[0])}${i < all.length - 1 ? "," : ""}</span>`).join("")}`; }
  wireLikes(list) {
    list.querySelectorAll(".lk-btn").forEach(b => b.addEventListener("click", () => this.likeComment(b.dataset.like, b.dataset.task, b.dataset.by)));
    this.drawLikes(list);
  }
  // Only the buttons, so that the comments themselves stay as they are
  drawLikes(box) {
    if (!this.user) return;
    box.querySelectorAll(".lk-btn").forEach(b => {
      const who = this.likersOf(b.dataset.like, b.dataset.task), mine = who.includes(this.user.uid), words = this.likeWords(b.dataset.like, b.dataset.task);
      if (b.lkWords !== words) { b.innerHTML = words; b.lkWords = words; }
      b.classList.toggle("on", mine);
      b.setAttribute("aria-pressed", String(mine));
      b.setAttribute("aria-label", "React with 👍" + (who.length ? ". From: " + who.map(u => this.nameOf(u)).join(", ") : ""));
      b.title = mine ? "Take back your 👍" : "React with 👍";
    });
  }
  async likeComment(id, taskId, by) {
    const t = this.remoteTasks.get(taskId), me = this.user.uid, on = !this.likersOf(id, taskId).includes(me);
    if (!t) return;
    const { updateDoc, doc, deleteField } = this.fb;
    this.sent.delete(taskId); // (a change made just before doesn't hold this one back)
    const saved = updateDoc(doc(this.teamRef, "tasks", taskId), { [`likes.${id}.${me}`]: on ? Date.now() : deleteField() });
    try { await saved; } catch (err) { this.writeError(err); return; }
    this.liked = this.liked || new Set(); // tapped again and again: its writer hears it once
    if (!on || by === me || this.liked.has(id) || !this.likersOf(id, taskId).includes(me)) return;
    const c = [...(this.page ? this.page.team : []), ...this.comments].find(x => x.id === id);
    this.tell([{ u: by, may: by === t.createdBy, kind: "like", about: id, task: taskId, title: t.title, text: c ? c.text : "" }]);
  }
  withPrivate(comments, taskId) {
    const own = this.privates.get(taskId);
    return own ? comments.concat(own).sort((x, y) => x.at - y.at) : comments;
  }
  renderCommentList(list, comments, taskId) {
    const owner = this.isOwner(), me = this.user.uid;
    list.innerHTML = comments.length ? comments.map(c => {
      return `<div class="st-comment" data-id="${esc(c.id)}">${this.avatarOf(c)}<div class="st-body"><div class="st-who"><b>${esc(this.nameOf(c.by, c.byName))}</b> · ${esc(this.ago(c.at))}${(c.by === me || owner) ? ` <button type="button" class="st-del" aria-label="Delete comment">Delete</button>` : ""}</div>${this.commentHtml(c)}</div>${this.likeHtml(c, taskId)}</div>`;
    }).join("") : `<div class="st-empty">No comments yet.</div>`;
    this.paintSounds();
    list.querySelectorAll(".st-del").forEach(b => b.addEventListener("click", () => this.deleteComment(b.closest(".st-comment").dataset.id, taskId)));
    this.wireLikes(list);
  }
  // The comment box in the task sheet and on the comments page
  wireComposer(box, taskIdOf) {
    const lock = box.querySelector(".pv-lock"), locked = () => lock.getAttribute("aria-pressed") === "true";
    const ta = box.querySelector("textarea"), send = () => { list.hidden = true; if (locked()) this.addPrivate(ta, taskIdOf()); else this.addComment(ta, taskIdOf()); };
    lock.addEventListener("pointerdown", (e) => e.preventDefault()); // (the keyboard stays open)
    lock.addEventListener("mousedown", (e) => e.preventDefault());
    lock.addEventListener("click", () => { this.setLock(box, !locked()); ta.focus(); look(); });
    // "@": the people to tag, above the box
    const list = document.createElement("div");
    list.className = "at-list"; list.hidden = true;
    list.setAttribute("role", "listbox"); list.setAttribute("aria-label", "Tag someone");
    box.querySelector(".st-new").appendChild(list);
    const typed = () => { if (locked()) return null; const m = /(?:^|\s)@([^@\n]{0,40})$/.exec(ta.value.slice(0, ta.selectionStart)); return m && ta.selectionStart === ta.selectionEnd ? m[1] : null; };
    const look = () => {
      const q = typed(), found = q === null ? [] : this.tagChoices(q, taskIdOf());
      list.hidden = !found.length;
      list.innerHTML = found.map((c, i) => `<button type="button" role="option" tabindex="-1" aria-selected="${!i}" data-tag="${esc(c.name)}">${c.uid ? this.avatarOf({ by: c.uid }) : `<span class="team-avatar">@</span>`}<span><b>${esc(c.uid ? c.name : "@all")}</b>${c.uid ? "" : "<small>Everyone in the team</small>"}</span></button>`).join("");
    };
    const pick = (b) => {
      const at = ta.selectionStart, from = at - typed().length, after = ta.value.slice(at);
      ta.value = ta.value.slice(0, from) + b.dataset.tag + " " + after.replace(/^ /, "");
      ta.focus();
      ta.setSelectionRange(from + b.dataset.tag.length + 1, from + b.dataset.tag.length + 1);
      ta.dispatchEvent(new Event("input"));
      list.hidden = true;
    };
    list.addEventListener("pointerdown", (e) => e.preventDefault()); // (the keyboard stays open)
    list.addEventListener("mousedown", (e) => e.preventDefault());
    list.addEventListener("click", (e) => { const b = e.target.closest("[data-tag]"); if (b && typed() !== null) pick(b); });
    ta.addEventListener("blur", () => { list.hidden = true; });
    ta.addEventListener("click", look);
    ta.addEventListener("input", () => { ta.style.height = "auto"; ta.style.height = Math.min(140, ta.scrollHeight) + "px"; if (document.activeElement === ta) look(); else list.hidden = true; });
    ta.addEventListener("keydown", (e) => {
      if (!list.hidden && e.key === "Escape") { e.preventDefault(); e.stopPropagation(); list.hidden = true; return; }
      if (!list.hidden && ["ArrowDown", "ArrowUp", "Enter", "Tab"].includes(e.key) && !e.shiftKey && !e.isComposing) {
        const all = [...list.children], now = all.findIndex(b => b.getAttribute("aria-selected") === "true");
        e.preventDefault(); e.stopPropagation();
        if (e.key === "Enter" || e.key === "Tab") return pick(all[now]);
        const next = (now + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length;
        all.forEach((b, i) => b.setAttribute("aria-selected", String(i === next)));
        return all[next].scrollIntoView({ block: "nearest" });
      }
      // Enter sends the comment (Shift+Enter: new line) instead of saving the task
      if (e.key === "Enter") { e.stopPropagation(); if (!e.shiftKey) { e.preventDefault(); send(); } }
    });
    box.querySelector(".st-new .btn").addEventListener("click", send);
    APP.wireTalk(box, taskIdOf, (on) => this.setLock(box, on)); // 🎤
  }
  // 🔒 on or off in a comment box
  setLock(box, on) {
    box.querySelector(".pv-lock").setAttribute("aria-pressed", String(on));
    box.querySelector(".pv-note").hidden = !on;
    box.querySelector("textarea").placeholder = on ? "Private comment" : box.classList.contains("asking") ? "Answer" : "Comment, @ to tag";
  }
  // Who fits what was typed after "@": the task's own people first, "all" for everyone
  tagChoices(q, taskId) {
    if (isAsk(taskId)) return []; // (only the people in it can read it)
    const me = this.user.uid, t = this.remoteTasks.get(taskId), own = t ? [...APP.effectivePeople(t), t.createdBy] : [];
    q = q.toLowerCase();
    const fits = (n) => n.toLowerCase().startsWith(q) || (q && n.toLowerCase().split(/\s+/).some(w => w.startsWith(q)));
    const people = Object.entries(this.teamData.members || {}).filter(([uid]) => uid !== me).map(([uid, m]) => ({ uid, name: String(m.name || m.email || "").trim() })).filter(c => c.name && fits(c.name))
      .sort((a, b) => own.includes(b.uid) - own.includes(a.uid) || a.name.localeCompare(b.name));
    return people.concat("all".startsWith(q) && Object.keys(this.teamData.members || {}).length > 1 ? [{ uid: null, name: "all" }] : []);
  }
  // The tags in a comment: [{ at, end, uids }]. "@all", a full name, or a first name that only one person has
  tagsIn(text) {
    const members = Object.entries(this.teamData.members || {}), names = new Map();
    const add = (n, uid) => { n = n.toLowerCase(); names.set(n, [...(names.get(n) || []), uid]); };
    members.forEach(([uid, m]) => { const n = String(m.name || m.email || "").trim(); if (n) add(n, uid); });
    const firsts = new Map();
    members.forEach(([uid, m]) => { const f = String(m.name || "").trim().split(/\s+/)[0].toLowerCase(); if (f) firsts.set(f, [...(firsts.get(f) || []), uid]); });
    firsts.forEach((uids, f) => { if (uids.length === 1 && !names.has(f)) names.set(f, uids); });
    names.set("all", members.map(([uid]) => uid));
    const any = [...names.keys()].sort((a, b) => b.length - a.length).map(n => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    return [...String(text || "").matchAll(new RegExp(`(^|[^\\p{L}\\p{N}_@.])@(${any})(?![\\p{L}\\p{N}_])`, "giu"))]
      .map(m => ({ at: m.index + m[1].length, end: m.index + m[0].length, uids: names.get(m[2].toLowerCase()) || [] }));
  }
  tagHtml(text) {
    let from = 0, out = "";
    this.tagsIn(text).forEach(g => { out += esc(text.slice(from, g.at)) + `<b class="at-tag">${esc(text.slice(g.at, g.end))}</b>`; from = g.end; });
    return out + esc(String(text || "").slice(from));
  }

  // ---------- videos on tasks: worker/video.js, with this person's sign-in ----------
  async videoCall(method, path, body, base = "/api/video") {
    const token = await this.user.getIdToken();
    const res = await fetch(base + path, { method, headers: { Authorization: "Bearer " + token, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return res.json();
  }
  async videoSound(path, sound) {
    const res = await fetch("/api/video" + path, { method: "PUT", headers: { Authorization: "Bearer " + await this.user.getIdToken(), "Content-Type": sound.type }, body: sound });
    return res.json();
  }
  // A task, or a comment, from what was said: worker/voice.js
  async voice(sound, day, comment) {
    const res = await fetch("/api/voice", { method: "POST", headers: { Authorization: "Bearer " + await this.user.getIdToken(), "Content-Type": sound.type, "X-Day": day, ...(comment ? { "X-For": "comment" } : {}) }, body: sound, signal: AbortSignal.timeout ? AbortSignal.timeout(180000) : undefined });
    return res.json();
  }
  // Subtasks from a task's description, only when asked for: worker/voice.js
  async subtasksOf(task) {
    const res = await fetch("/api/subtasks", { method: "POST", headers: { Authorization: "Bearer " + await this.user.getIdToken(), "Content-Type": "application/json" }, body: JSON.stringify(task), signal: AbortSignal.timeout ? AbortSignal.timeout(60000) : undefined });
    return res.json();
  }
  // A typed task, written clearly, only when asked for: worker/voice.js
  async refineTask(task) {
    const res = await fetch("/api/refine", { method: "POST", headers: { Authorization: "Bearer " + await this.user.getIdToken(), "Content-Type": "application/json" }, body: JSON.stringify(task), signal: AbortSignal.timeout ? AbortSignal.timeout(60000) : undefined });
    return res.json();
  }
  // The same for a task that exists already: the server goes on when the app is closed
  async writingCall(method, id, body, day) {
    const sound = body instanceof Blob;
    const res = await fetch("/api/writing/" + id, { method, headers: { Authorization: "Bearer " + await this.user.getIdToken(), ...(body ? { "Content-Type": sound ? body.type : "application/json" } : {}), ...(day ? { "X-Day": day } : {}) }, body: body ? (sound ? body : JSON.stringify(body)) : undefined, signal: AbortSignal.timeout ? AbortSignal.timeout(180000) : undefined });
    return res.json();
  }
  // The app is minimized while AI prepares tasks, or open again. false: this device gets no notifications
  async aiAway(d) {
    if (!this.pushAt || !this.user || !this.pushChoice().on) return false;
    const res = await fetch("/api/push/away", { method: "POST", keepalive: true, headers: { Authorization: "Bearer " + await this.user.getIdToken(), "Content-Type": "application/json" }, body: JSON.stringify({ ...d, endpoint: this.pushAt }) });
    return res.ok;
  }
  // One piece of an upload (XHR: fetch can't say how much has been sent)
  videoPart(path, piece, onSent, onStart) { return this.sendUp("/api/video" + path, piece, {}, onSent, onStart); }
  async sendUp(url, piece, headers, onSent, onStart) {
    const token = await this.user.getIdToken();
    return new Promise((ok, no) => {
      const x = new XMLHttpRequest();
      x.open("PUT", url);
      Object.entries(headers).forEach(([k, v]) => x.setRequestHeader(k, v));
      x.setRequestHeader("Authorization", "Bearer " + token);
      x.timeout = 5 * 60000;
      x.upload.onprogress = (e) => onSent(e.loaded);
      x.onload = () => { try { const d = JSON.parse(x.responseText); ok(d); } catch (e) { no(e); } };
      x.onerror = x.ontimeout = x.onabort = () => no(new Error("network"));
      onStart(() => x.abort());
      x.send(piece);
    });
  }
  withTrash() { const st = APP.getState(); return [...st.tasks, ...(st.trash || [])]; }
  // A deleted task's video goes too, once there's no undoing it any more
  dropVideoLater(id) {
    setTimeout(() => { if (!this.withTrash().some(t => t.video && t.video.id === id)) this.videoCall("DELETE", "/" + id).catch(() => {}); }, 60000);
  }

  // And its files, unless a task still has them
  dropFilesLater(files) {
    setTimeout(() => { const kept = new Set(this.withTrash().flatMap(t => (t.files || []).map(f => f.id))); files.forEach(f => { if (f.type !== "link" && !kept.has(f.id)) this.videoCall("DELETE", "/" + f.id, null, "/api/file").catch(() => {}); }); }, 60000);
  }

  // ---------- activity log: teams/{t}/activity ----------
  // One entry per change: { at, by, byName, type, taskId, title, text }. Written beside the change, never with it,
  // so a team whose rules don't have the log yet keeps working.
  writeActivity(entries) {
    const { writeBatch, doc, collection } = this.fb, col = collection(this.teamRef, "activity");
    const who = { at: Date.now(), by: this.user.uid, byName: String(this.user.displayName || this.user.email || "").slice(0, 200) };
    for (let i = 0; i < entries.length; i += 400) {
      const b = writeBatch(this.db);
      entries.slice(i, i + 400).forEach(({ id, ...e }) => b.set(id ? doc(col, id) : doc(col), { ...who, ...e }));
      b.commit().catch(err => console.warn("Activity not recorded:", err.code || err));
    }
  }
  // The log since `from`, live while the Activity view is open
  activityFeed(from) {
    if (this.act && this.act.from === from) return this.act;
    const old = this.act ? this.act.list : [];
    this.stopActivity();
    const { onSnapshot, collection, query, orderBy, where, limitToLast } = this.fb;
    const act = this.act = { from, list: old, loaded: false, off: false };
    const redraw = () => { if (this.act === act && APP.activityShown()) APP.render(); };
    act.unsub = onSnapshot(query(collection(this.teamRef, "activity"), where("at", ">=", from), orderBy("at", "asc"), limitToLast(1500)), (snap) => {
      act.list = snap.docs.map(d => ({ ...d.data(), id: d.id }));
      act.loaded = true;
      setTimeout(redraw, 0);
    }, (err) => { console.warn("Activity:", err.code || err); act.loaded = true; act.off = err.code === "permission-denied"; setTimeout(redraw, 0); });
    return act;
  }
  stopActivity() { if (this.act) { const a = this.act; this.act = null; if (a.unsub) a.unsub(); } }

  // ---------- comments on the open task's card, and their own page ----------
  // Live comments of a task, oldest first; `last` limits it to the newest few.
  commentFeed(taskId, last, onChange) {
    const { onSnapshot, collection, query, orderBy, limitToLast } = this.fb;
    // team: what everyone sees; comments: with this person's private ones among them
    const feed = { taskId, team: [], comments: [], loaded: false };
    feed.mix = () => { const all = this.withPrivate(feed.team, taskId); feed.comments = last ? all.slice(-last) : all; onChange(); };
    this.feeds.add(feed);
    const stop = onSnapshot(query(collection(this.teamRef, "tasks", taskId, "comments"), orderBy("at", "asc"), ...(last ? [limitToLast(last)] : [])), (snap) => {
      feed.team = snap.docs.map(d => this.heard({ id: d.id, ...d.data() }));
      feed.loaded = true;
      feed.mix();
    }, (err) => { console.warn("Comments:", err.code || err); feed.loaded = true; feed.mix(); });
    feed.unsub = () => { this.feeds.delete(feed); stop(); };
    return feed;
  }
  // Someone else tagged you, or wrote on a task that is yours (assigned to you or made by you), and you haven't opened its comments since
  unread(t) {
    const l = t && t.lastComment, me = this.user && this.user.uid;
    if (!l || !this.seen || !(t.commentCount > 0) || l.by === me || (this.seen.get(t.id) || 0) >= l.at) return false;
    if (l.tags && l.tags[me] > (this.seen.get(t.id) || 0)) return true;
    return t.createdBy === me || APP.effectivePeople(t).includes(me);
  }
  // Someone tagged you there, and you haven't opened its comments since
  taggedMe(t) { return this.unread(t) && Boolean(t.lastComment.tags) && t.lastComment.tags[this.user.uid] > (this.seen.get(t.id) || 0); }
  // The latest comment on a task: { text, by, byName, at }. null: being read, the screen is drawn again when it's here
  lastWords(t) {
    const key = t.id + "/" + (t.lastComment ? t.lastComment.id : "n" + t.commentCount), all = this.words = this.words || new Map();
    if (all.has(key)) return all.get(key);
    all.set(key, null);
    const { getDocs, collection, query, orderBy, limitToLast } = this.fb;
    const redraw = () => { clearTimeout(this.wordsTimer); this.wordsTimer = setTimeout(() => { if (APP.activityShown()) APP.render(); }, 30); };
    getDocs(query(collection(this.teamRef, "tasks", t.id, "comments"), orderBy("at", "asc"), limitToLast(1))).then(s => {
      if (s.docs.length) { all.set(key, this.heard(s.docs[0].data())); redraw(); }
    }).catch(err => { console.warn("Comments:", err.code || err); setTimeout(() => { all.delete(key); redraw(); }, 15000); });
    return null;
  }
  // Gives back what undoes it
  markAllRead(ids) {
    const save = (seen) => {
      Object.entries(seen).forEach(([id, at]) => this.seen.set(id, at));
      this.fb.setDoc(this.fb.doc(this.db, "users", this.user.uid, "prefs", "seen"), { seen }, { merge: true }).catch(err => console.warn("Read comments not saved:", err.code || err));
      this.renderCard();
      APP.render();
    };
    const was = {}, now = {};
    ids.forEach(id => { const l = isAsk(id) ? ((this.asks.get(id.slice(ASK.length)) || {}).list || []).at(-1) : (this.remoteTasks.get(id) || {}).lastComment; if (l) { was[id] = this.seen.get(id) || 0; now[id] = l.at; } });
    save(now);
    return () => save(was);
  }
  markRead(feed) {
    if (document.visibilityState !== "visible" || !feed.team.length || !this.seen) return;
    const id = feed.taskId, at = Math.max(...feed.team.map(c => c.at));
    if ((this.seen.get(id) || 0) >= at || feed.team.every(c => c.by === this.user.uid)) return;
    this.seen.set(id, at);
    this.fb.setDoc(this.fb.doc(this.db, "users", this.user.uid, "prefs", "seen"), { seen: { [id]: at } }, { merge: true }).catch(err => console.warn("Read comments not saved:", err.code || err));
    this.renderCard();
    APP.applyRemote(() => {}, { soon: true });
  }
  stopCard() { if (this.card) { this.card.unsub(); this.card = null; } }
  onCard(taskId) {
    if (!this.ready || !taskId || !this.remoteTasks.has(taskId)) { this.stopCard(); return; }
    if (!this.card || this.card.taskId !== taskId) {
      this.stopCard();
      this.card = this.commentFeed(taskId, 2, () => this.renderCard());
    }
    this.renderCard();
  }
  renderCard() {
    const el = $("focused-root-comments"), f = this.card;
    if (!el || !f || !f.loaded) return;
    const n = Math.max(f.team.length, (this.remoteTasks.get(f.taskId) || {}).commentCount || 0) + (this.privates.get(f.taskId) || []).length;
    const t = this.remoteTasks.get(f.taskId), news = this.unread(t), fresh = (c) => news && c.by !== this.user.uid && c.at > (this.seen.get(f.taskId) || 0) && c.at >= t.lastComment.at;
    el.innerHTML = `<span class="cc-head"><span>💬 ${f.comments.length ? `${n} comment${n === 1 ? "" : "s"}` : "Add a comment"}</span><i aria-hidden="true">›</i></span>`
      + f.comments.map(c => `<span class="cc-row${fresh(c) ? " unread" : ""}">${this.avatarOf(c)}<span class="cc-text"><b>${esc(this.nameOf(c.by, c.byName).split(" ")[0])}</b> ${c.private ? "🔒 " : ""}${esc(c.text)}</span><span class="cc-when">${esc(this.ago(c.at))}</span></span>`).join("");
    el.hidden = false;
    el.onclick = () => this.openCommentsPage(f.taskId);
  }
  openCommentsPage(taskId) {
    let pg = $("comments-page");
    if (!pg) {
      pg = document.createElement("div");
      pg.id = "comments-page";
      pg.className = "comments-page";
      pg.setAttribute("role", "dialog");
      pg.setAttribute("aria-modal", "true");
      pg.setAttribute("aria-label", "Comments");
      pg.innerHTML = `<div class="cp-head"><button type="button" class="btn" aria-label="Back">←</button><div class="cp-titles"><h3>Comments &amp; activity</h3><div class="cp-task"></div></div><button type="button" class="follow-btn" hidden></button></div>
        <div class="st-list"></div>
        <div class="st-new">${COMMENT_BOX}</div>`;
      pg.querySelector(".cp-head .btn").addEventListener("click", () => this.closeCommentsPage());
      document.addEventListener("keydown", (e) => { if (e.key !== "Escape" || !this.page) return; e.stopPropagation(); const l = pg.querySelector(".at-list"); if (!l.hidden) l.hidden = true; else this.closeCommentsPage(); }, true);
      document.body.appendChild(pg);
      this.wireComposer(pg, () => this.page && this.page.taskId);
    }
    this.closeCommentsPage();
    const t = this.remoteTasks.get(taskId) || {}, talk = isAsk(taskId) ? this.asks.get(taskId.slice(ASK.length)) : null;
    pg.classList.toggle("asking", Boolean(talk));
    pg.querySelector("h3").textContent = talk ? this.askTitle(talk) : "Comments & activity";
    pg.querySelector(".cp-task").textContent = talk ? APP.askSeen(talk.people.filter(u => u !== this.user.uid)).replace(/\.$/, "") : t.title || "";
    pg.querySelector(".st-list").innerHTML = `<div class="st-empty">Loading…</div>`;
    const ta = pg.querySelector("textarea");
    const draft = this.commentDrafts.get(taskId) || { text: "", lock: false }; // (a private one stays private)
    ta.value = draft.text;
    this.setLock(pg, draft.lock);
    pg.classList.add("open");
    ta.dispatchEvent(new Event("input"));
    const page = this.page = talk ? this.askFeed(taskId) : this.chatFeed(taskId, () => { if (this.page === page) this.renderCommentsPage(); });
    if (talk) { page.show(); this.askSoon(0); }
    APP.drawVoice();
    this.drawFollow();
  }
  // Every comment of a task, with what happened to it (events) in between
  chatFeed(taskId, onChange) {
    const { onSnapshot, collection, query, where } = this.fb, feed = this.commentFeed(taskId, 0, () => { this.markRead(feed); setTimeout(onChange, 0); }), stopComments = feed.unsub;
    this.reading.add(feed);
    feed.events = [];
    const stopEvents = onSnapshot(query(collection(this.teamRef, "activity"), where("taskId", "==", taskId)), (snap) => {
      feed.events = snap.docs.map(d => d.data()).filter(e => e.type !== "comment");
      setTimeout(onChange, 0);
    }, (err) => console.warn("Activity:", err.code || err));
    feed.unsub = () => { this.reading.delete(feed); stopComments(); stopEvents(); };
    return feed;
  }
  // ---------- questions without a task (worker/ask.js) ----------
  // The same page as a task's comments; new answers come with askSync
  askFeed(taskId) {
    const feed = { taskId, team: [], comments: [], events: [], loaded: true };
    feed.show = () => {
      const a = this.asks.get(taskId.slice(ASK.length));
      feed.team = feed.comments = (a ? a.list : []).map(c => this.heard(c));
      this.markRead(feed);
      if (this.page === feed) this.renderCommentsPage();
    };
    this.reading.add(feed);
    feed.unsub = () => { this.reading.delete(feed); };
    return feed;
  }
  askTitle(a) {
    const names = a.people.filter(u => u !== this.user.uid).map(u => this.nameOf(u, "Someone who left").split(a.people.length > 2 ? " " : "\n")[0]);
    return APP.askNames(names);
  }
  askNew(a) { const l = a.list.at(-1); return Boolean(l && this.seen && l.by !== this.user.uid && l.at > (this.seen.get(ASK + a.id) || 0)); }
  takeAsks(list) {
    let news = false;
    list.forEach(a => { const was = this.asks.get(a.id); if (was && JSON.stringify(was) === JSON.stringify(a)) return; this.asks.set(a.id, a); news = true; });
    if (!news) return;
    if (this.page && isAsk(this.page.taskId)) this.page.show();
    if (this.ready) APP.applyRemote(() => {}, { soon: true });
  }
  // The server doesn't call by itself: asked again while TreeFlow is open, more often while the comments are shown. A notification asks at once
  askSoon(ms) {
    clearTimeout(this.askTimer);
    if (this.askOff || !this.user) return;
    this.askTimer = setTimeout(() => this.askSync(), ms !== undefined ? ms : this.page && isAsk(this.page.taskId) ? 6000 : APP.talkShown() ? 20000 : 60000);
  }
  async askSync() {
    clearTimeout(this.askTimer);
    if (!this.user || !this.ready || this.askOff || document.visibilityState !== "visible") return; // (visible again: it goes on)
    if (this.askBusy) { this.askMore = true; return this.askBusy; }
    const uid = this.user.uid;
    this.askBusy = (async () => {
      try {
        for (let more = true, i = 0; more && i < 30; i++) {
          const res = await fetch("/api/ask?since=" + (this.askAt || 0), { headers: { Authorization: "Bearer " + await this.user.getIdToken() } });
          if (res.status === 404) this.askOff = true; // no server part here
          const d = res.ok ? await res.json() : null;
          if (!d || !Array.isArray(d.list) || !this.user || this.user.uid !== uid) break;
          this.askAt = d.at;
          this.takeAsks(d.list);
          more = d.more;
        }
      } catch (_) {} // no internet: the next time
    })();
    await this.askBusy;
    this.askBusy = null;
    if (this.askMore) { this.askMore = false; return this.askSync(); }
    this.askSoon();
  }
  // The conversation it is in. null: not sent
  async sendAsk(to, text) {
    const what = JSON.stringify([[...to].sort(), text]), id = this.askTry && this.askTry.what === what ? this.askTry.id : Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");
    this.askTry = { what, id }; // (tried again after a bad connection: it is there once)
    try {
      const res = await fetch("/api/ask", { method: "POST", headers: { Authorization: "Bearer " + await this.user.getIdToken(), "Content-Type": "application/json" }, body: JSON.stringify({ to, id, text }) });
      if (!res.ok) throw new Error(String(res.status));
      const a = await res.json();
      this.askTry = null;
      this.takeAsks([a]);
      return a;
    } catch (err) { console.warn("Not sent:", err.message); APP.toast("Couldn't send it. Check your internet and tap Send again."); return null; }
  }
  async answerAsk(ta, a) {
    const text = ta.value.trim();
    ta.value = ""; ta.style.height = "auto";
    if (await this.sendAsk(a.people.filter(u => u !== this.user.uid), text)) return;
    ta.value = ta.value ? text + "\n" + ta.value : text;
    if (ta.dispatchEvent) ta.dispatchEvent(new Event("input"));
  }
  async deleteAsk(id, c) {
    try {
      const a = await this.videoCall("DELETE", `/${id}/${c.id}`, null, "/api/ask");
      if (!a.list) throw new Error(a.why);
      if (c.sound) { if (this.playing && this.playing.id === c.sound.id) this.stopSound(); this.videoCall("DELETE", "/" + c.sound.id, null, "/api/file").catch(() => {}); }
      this.takeAsks([a]);
    } catch (_) { APP.toast("Couldn't delete it. Check your internet and try again."); }
  }
  // From a notification
  async openAskFrom(id, tries = 40) {
    if (this.settled() && !this.asks.has(id)) await this.askSync();
    if (!this.settled() || !this.asks.has(id)) {
      if (tries) setTimeout(() => this.openAskFrom(id, tries - 1), 500); else APP.toast("Couldn't open it. Check your internet and try again.");
      return;
    }
    this.closeBoxes();
    this.openCommentsPage(ASK + id);
    this.askSoon(0);
  }
  recentLog() {
    if (!this.recent) {
      const { onSnapshot, collection, query, orderBy, limitToLast } = this.fb, r = this.recent = { list: [], unsub: () => {} };
      r.unsub = onSnapshot(query(collection(this.teamRef, "activity"), orderBy("at", "asc"), limitToLast(200)), (snap) => {
        r.list = snap.docs.map(d => d.data());
        setTimeout(() => { if (this.recent === r) APP.chatNews(); }, 0);
      }, (err) => console.warn("Activity:", err.code || err));
    }
    return this.recent.list;
  }
  renderCommentsPage() {
    const pg = $("comments-page"), f = this.page;
    if (!pg || !f || !f.loaded) return;
    const list = pg.querySelector(".st-list");
    // Start at the newest, and stay there unless you scrolled up to read
    const atEnd = !f.shown || list.scrollHeight - list.scrollTop - list.clientHeight < 60;
    this.renderChat(list, f);
    f.shown = true;
    if (atEnd) list.scrollTop = list.scrollHeight;
  }
  // Comments as a chat, with what happened to the task as small lines in between
  renderChat(list, f) {
    const me = this.user.uid, owner = this.isOwner(), t = this.remoteTasks.get(f.taskId);
    const items = f.comments.map(c => ({ at: c.at, c })).concat((f.events || []).map(e => ({ at: e.at, e })));
    if (t && t.createdAt) items.push({ at: t.createdAt, e: { type: "created", by: t.createdBy } });
    items.sort((a, b) => a.at - b.at);
    const time = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    const dayOf = (ms) => {
      const d = new Date(ms), n = new Date(), ago = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
      return ago <= 0 ? "Today" : ago === 1 ? "Yesterday" : d.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", ...(d.getFullYear() === n.getFullYear() ? {} : { year: "numeric" }) });
    };
    const words = (e) => e.type === "created" ? "created this task" : e.type === "completed" ? "completed it" + (e.text ? ` · ${e.text}` : "")
      : e.type === "reopened" ? "reopened it" + (e.text ? ` · ${e.text}` : "") : e.type === "deleted" ? "deleted it" : "· " + e.text;
    let day = "";
    list.innerHTML = items.map(({ at, c, e }) => {
      const d = dayOf(at), head = d === day ? "" : `<div class="ch-day">${esc(d)}</div>`;
      day = d;
      if (e) return head + `<div class="ch-event">${esc(this.nameOf(e.by, e.byName).split(" ")[0])} ${esc(words(e))} · ${esc(time(at))}</div>`;
      const mine = c.by === me;
      return head + `<div class="st-comment${mine ? " mine" : ""}" data-id="${esc(c.id)}">${this.avatarOf(c)}<div class="st-body"><div class="st-who">${mine ? "" : `<b>${esc(this.nameOf(c.by, c.byName))}</b> · `}${esc(time(at))}${mine || (owner && !isAsk(f.taskId)) ? ` <button type="button" class="st-del" aria-label="Delete comment" title="Delete">✕</button>` : ""}</div>${this.commentHtml(c)}</div>${this.likeHtml(c, f.taskId)}</div>`;
    }).join("") + (f.comments.length ? "" : `<div class="st-empty">No comments yet.</div>`);
    this.paintSounds();
    list.querySelectorAll(".st-del").forEach(b => b.addEventListener("click", () => this.deleteComment(b.closest(".st-comment").dataset.id, f.taskId)));
    this.wireLikes(list);
  }
  closeCommentsPage() {
    if (!this.page) return;
    const pg = $("comments-page"), text = pg.querySelector("textarea").value;
    if (text.trim()) this.commentDrafts.set(this.page.taskId, { text, lock: pg.querySelector(".pv-lock").getAttribute("aria-pressed") === "true" }); else this.commentDrafts.delete(this.page.taskId);
    this.page.unsub();
    this.page = null;
    pg.classList.remove("open");
    this.stopSound();
    APP.drawVoice(); // (a comment being spoken waits)
    const el = $("focused-root-comments");
    if (el) el.focus({ preventScroll: true });
  }
  // also: who else is told, as if they were tagged
  async addComment(ta, taskId, also = []) {
    const text = ta.value.trim();
    if (!text || !taskId) return;
    if (isAsk(taskId)) { const a = this.asks.get(taskId.slice(ASK.length)); if (a) await this.answerAsk(ta, a); return; }
    if (!this.remoteTasks.has(taskId)) { APP.toast("Save the task first, then comment"); return; }
    const { writeBatch, doc, collection, increment } = this.fb;
    const b = writeBatch(this.db);
    const ref = doc(collection(this.teamRef, "tasks", taskId, "comments")), at = Date.now(), tagged = [...new Set([...this.tagsIn(text).flatMap(g => g.uids), ...also])].filter(u => u !== this.user.uid);
    const tags = { ...((this.remoteTasks.get(taskId).lastComment || {}).tags || {}) }; // who was tagged, and when: kept when others write after it
    tagged.forEach(u => { tags[u] = at; });
    b.set(ref, { text: text.slice(0, 2000), by: this.user.uid, byName: this.user.displayName || this.user.email, at });
    b.update(doc(this.teamRef, "tasks", taskId), { commentCount: increment(1), lastComment: { id: ref.id, at, by: this.user.uid, ...(Object.keys(tags).length ? { tags } : {}) } });
    ta.value = ""; ta.style.height = "auto";
    const quiet = APP.uploadingRoot(this.remoteTasks.get(taskId)); // (the others don't know this task yet)
    if (!quiet) this.writeActivity([{ id: ref.id, type: "comment", taskId, title: String(this.remoteTasks.get(taskId).title || "").slice(0, 500), text: this.heard({ text }).text.slice(0, 500) }]);
    try { await b.commit(); } catch (err) { ta.value = text; this.writeError(err); return; }
    const t = this.remoteTasks.get(taskId); // everyone assigned to it, who made it, and who is tagged; the others see the dot in TreeFlow
    if (t && !quiet) this.tell([...new Set([...APP.effectivePeople(t), t.createdBy, ...tagged])].filter(u => u !== this.user.uid).map(u => ({ u, may: u === t.createdBy && !tagged.includes(u), kind: "comment", task: taskId, title: t.title, text: this.heard({ text }).text })));
  }
  // A private comment: only in this person's own space, so no count on the task, nothing in the activity, nobody told
  async addPrivate(ta, taskId) {
    const text = ta.value.trim();
    if (!text || !taskId) return;
    if (!this.remoteTasks.has(taskId)) { APP.toast("Save the task first, then comment"); return; }
    const { doc, collection, setDoc } = this.fb;
    ta.value = ""; ta.style.height = "auto";
    try { await setDoc(doc(collection(this.db, "users", this.user.uid, "private")), { taskId, text: text.slice(0, 2000), at: Date.now() }); } catch (err) { ta.value = text; this.writeError(err); }
  }
  async deleteComment(id, taskId, sure) {
    if (!taskId || (!sure && !confirm("Delete this comment?"))) return;
    if (isAsk(taskId)) { const c = this.page && this.page.team.find(c => c.id === id); if (c) await this.deleteAsk(taskId.slice(ASK.length), c); return; }
    // Its sound goes with it
    const own = this.privates.get(taskId) || [], c = [...own, ...this.comments, ...(this.page ? this.page.team : [])].find(c => c.id === id), sound = c && c.sound && c.sound.id;
    const quietly = () => { if (!sound) return; if (this.playing && this.playing.id === sound) this.stopSound(); this.videoCall("DELETE", "/" + sound, null, "/api/file").catch(() => {}); };
    if (own.some(c => c.id === id)) {
      try { await this.fb.deleteDoc(this.fb.doc(this.db, "users", this.user.uid, "private", id)); quietly(); } catch (err) { this.writeError(err); }
      return;
    }
    const { writeBatch, doc, increment, deleteField } = this.fb;
    const b = writeBatch(this.db);
    b.delete(doc(this.teamRef, "tasks", taskId, "comments", id));
    const t = this.remoteTasks.get(taskId);
    if (t) b.update(doc(this.teamRef, "tasks", taskId), { commentCount: increment(-1), ...(t.lastComment && t.lastComment.id === id ? { lastComment: null } : {}), ...(t.likes && t.likes[id] ? { [`likes.${id}`]: deleteField() } : {}) });
    this.fb.deleteDoc(doc(this.teamRef, "activity", id)).catch(() => {});
    try { await b.commit(); quietly(); } catch (err) { this.writeError(err); }
  }

  // ---------- backup (owner) ----------
  async downloadBackup() {
    const { getDocs, collection } = this.fb;
    APP.toast("Preparing backup…");
    try {
      const tasksSnap = await getDocs(collection(this.teamRef, "tasks"));
      const tasks = tasksSnap.docs.map(d => fromDoc({ ...d.data(), id: d.id })).filter(t => !t.trashedAt);
      const viewsSnap = await getDocs(collection(this.teamRef, "views"));
      const views = viewsSnap.docs.map(d => ({ ...d.data(), id: d.id, builtin: false, scope: "team" }));
      const comments = {};
      for (const t of tasks.filter(t => t.commentCount > 0)) {
        const cs = await getDocs(collection(this.teamRef, "tasks", t.id, "comments"));
        if (!cs.empty) comments[t.id] = cs.docs.map(d => ({ id: d.id, ...d.data() }));
      }
      let activity = [];
      try { activity = (await getDocs(collection(this.teamRef, "activity"))).docs.map(d => ({ id: d.id, ...d.data() })); } catch (_) {}
      const team = plain({ ...this.teamData, createdAt: undefined });
      const st = APP.getState();
      // Top-level tasks / views / tagGroups keep it importable by TreeFlow's own Import too.
      const backup = {
        format: "treeflow-team-backup", version: 1, exportedAt: new Date().toISOString(),
        tasks, views: st.views.filter(v => v.builtin).concat(views), tagGroups: plain(this.teamData.tagGroups || []),
        team, comments, activity
      };
      const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `treeflow-team-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      APP.toast(`Backup saved: ${tasks.length} tasks`);
      return backup;
    } catch (err) { this.writeError(err); return null; }
  }

  // ---------- outgoing ----------
  onLocalSave() {
    if (!this.ready || !this.user) return;
    const st = APP.getState();
    const uid = this.user.uid, owner = this.isOwner();
    const { doc, collection, writeBatch } = this.fb;

    // 1) Deletions the owner hasn't allowed: put the tasks back.
    const trash = Array.isArray(st.trash) ? st.trash : [], every = [...st.tasks, ...trash];
    const localIds = new Set(every.map(t => t.id)), binned = new Set(trash.filter(t => { const r = this.remoteTasks.get(t.id); return r && !r.trashedAt; }).map(t => t.id)); // binned: just now
    const deleted = [...this.synced.keys()].filter(id => !localIds.has(id));
    if ((deleted.length || binned.size) && !owner) {
      const blocked = [...deleted, ...binned].filter(id => {
        const t = this.remoteTasks.get(id);
        if (this.perm("devDeleteAny")) return false;
        return !(this.perm("devDeleteOwn") && t && t.createdBy === uid);
      });
      if (blocked.length) {
        this.restoreFromRemote();
        APP.toast(this.noDeleteText());
        return;
      }
    }
    // 2) Priority changes the owner hasn't allowed: undo just those.
    if (!owner && !this.perm("devReorderPrio")) {
      let reverted = false;
      st.tasks.forEach(t => {
        const r = this.remoteTasks.get(t.id);
        const was = r ? (r.prioRank ?? null) : null;
        if ((t.prioRank ?? null) !== was) { t.prioRank = was; reverted = true; }
      });
      if (reverted) { APP.toast("Only the team owner can change priorities"); APP.render(); }
    }
    // 2b) Assigning: members may take an unassigned task or hand back their own, unless the owner allows more.
    if (!owner && !this.perm("devAssign")) {
      let reverted = false;
      st.tasks.forEach(t => {
        const r = this.remoteTasks.get(t.id);
        // One person in assigneeUid, or several in assigneeUids
        const ppl = (x) => (x && Array.isArray(x.assigneeUids) && x.assigneeUids.length ? x.assigneeUids : x && x.assigneeUid ? [x.assigneeUid] : []);
        const was = ppl(r), now = ppl(t);
        const add = now.filter(u => !was.includes(u)), rem = was.filter(u => !now.includes(u));
        if (!add.length && !rem.length) return;
        const ok = was.length ? (!add.length && rem.length === 1 && rem[0] === uid) : (add.length === 1 && add[0] === uid);
        if (!ok) { t.assigneeUid = r ? (r.assigneeUid || null) : null; t.assigneeUids = r ? (r.assigneeUids || null) : null; reverted = true; }
      });
      if (reverted) { APP.toast("Only the team owner can assign tasks to others"); APP.render(); }
    }

    // Remember when and by whom a task was finished (for Reports)
    st.tasks.forEach(t => {
      const r = this.remoteTasks.get(t.id);
      const was = !!(r && r.completed);
      if (t.completed && !was && !t.completedAt) { t.completedAt = Date.now(); t.completedBy = uid; }
      else if (t.completed && !was && r && !r.completed) { t.completedAt = Date.now(); t.completedBy = uid; }
      else if (!t.completed && (t.completedAt || t.completedBy)) { delete t.completedAt; delete t.completedBy; }
    });
    this.queueFolds();

    this.claudeKeepUp(st);
    const ops = [], changes = [];
    let news = [], wrote = deleted.length > 0;
    const tasksCol = collection(this.teamRef, "tasks");
    every.forEach(t => {
      const prev = this.synced.get(t.id);
      if (!prev) { t.createdBy = uid; }
      const c = canon(t, TASK_SKIP);
      if (c === prev) return;
      wrote = true;
      t.updatedBy = uid;
      if (prev && (!t.trashedAt || binned.has(t.id))) { const was = { ...JSON.parse(prev), id: t.id }; if (!was.trashedAt) changes.push({ prev: was, next: t.trashedAt ? null : t }); }
      if (!t.trashedAt) news.push(...this.newsOf(t, prev ? { ...JSON.parse(prev), id: t.id } : null));
      const data = plain(t);
      delete data.id;
      if (prev) {
        const r = this.remoteTasks.get(t.id);
        if (r && r.createdBy) data.createdBy = r.createdBy; // never changes after creation
      }
      const full = { ...data, id: t.id }, mine = { t: full, c: canon(full, TASK_SKIP), at: Date.now(), late: null };
      this.synced.set(t.id, mine.c);
      this.sent.set(t.id, mine);
      setTimeout(() => this.sentLate(t.id, mine), SENT_MS);
      toDoc(data);
      ops.push(b => b.set(doc(tasksCol, t.id), data));
    });
    deleted.forEach(id => { const { video: v, files } = JSON.parse(this.synced.get(id)); if (v && v.id) this.dropVideoLater(v.id); if (Array.isArray(files) && files.length) this.dropFilesLater(files); });
    deleted.forEach(id => { const was = { ...JSON.parse(this.synced.get(id)), id }; if (!was.trashedAt) changes.push({ prev: was, next: null }); this.synced.delete(id); this.sent.delete(id); ops.push(b => b.delete(doc(tasksCol, id))); });

    // 3) Tags
    const tagsJson = canon(st.tagGroups || []);
    if (this.syncedTags !== null && tagsJson !== this.syncedTags) {
      if (owner || this.perm("devEditTags")) {
        this.syncedTags = tagsJson;
        const groups = plain(st.tagGroups || []);
        ops.push(b => b.update(this.teamRef, { tagGroups: groups }));
      } else {
        const groups = plain(this.teamData.tagGroups || []);
        APP.applyRemote(x => { x.tagGroups = groups; });
        APP.toast("Only the team owner can change tags");
      }
    }

    // 3b) Statuses (owner only)
    const stJson = canon(st.statusList || null);
    if (this.syncedStatuses !== null && stJson !== this.syncedStatuses) {
      if (owner) {
        this.syncedStatuses = stJson;
        const list = plain(st.statusList || []);
        ops.push(b => b.update(this.teamRef, { statusList: list }));
      } else {
        const list = Array.isArray(this.teamData.statusList) ? plain(this.teamData.statusList) : null;
        APP.applyRemote(x => { if (list) x.statusList = list; else delete x.statusList; });
        APP.toast("Only the team owner can change statuses");
      }
    }

    // 3c) Order of the views bar (owner only)
    const ordJson = canon(st.teamViewOrder || null);
    if (this.syncedViewOrder != null && ordJson !== this.syncedViewOrder) {
      if (owner) {
        this.syncedViewOrder = ordJson;
        const order = (st.teamViewOrder || []).filter(x => typeof x === "string").slice(0, 200);
        ops.push(b => b.update(this.teamRef, { viewOrder: order }));
      } else {
        const order = Array.isArray(this.teamData.viewOrder) ? plain(this.teamData.viewOrder) : null;
        APP.applyRemote(x => { if (order) x.teamViewOrder = order; else delete x.teamViewOrder; });
      }
    }

    // 4) Views. Built-in sub views: the owner's settings are the team's (Plan and Activity stay on each device).
    if (owner && this.viewsLoaded.team && this.viewsLoaded.personal) {
      [...st.views, ...(st.goneViews || [])].filter(v => APP.isSharedBuiltin(v)).forEach(v => {
        const fields = builtinFields(v);
        const c = canon(fields);
        if (this.syncedBuiltins.get(v.id) === c) return;
        this.syncedBuiltins.set(v.id, c);
        const data = { forBuiltin: true };
        BUILTIN_FIELDS.forEach(k => { if (fields[k] !== null) data[k] = fields[k]; });
        ops.push(b => b.set(doc(collection(this.teamRef, "views"), v.id), data));
      });
    }
    const custom = st.views.filter(v => !v.builtin);
    const customIds = new Set(custom.map(v => v.id));
    custom.forEach(v => {
      const c = canon(v);
      if (this.syncedViews.get(v.id) === c) return;
      if (!v.scope) v.scope = "personal";
      if (v.scope === "team" && !owner) v.scope = "personal";
      const data = plain(v); delete data.id; delete data.scope;
      const ref = v.scope === "team" ? doc(collection(this.teamRef, "views"), v.id) : doc(this.db, "users", uid, "views", v.id);
      this.syncedViews.set(v.id, canon(v));
      const moved = owner && this.movedViews.delete(v.id), was = v.scope === "team" ? doc(this.db, "users", uid, "views", v.id) : doc(collection(this.teamRef, "views"), v.id);
      ops.push(b => { b.set(ref, data); if (moved) b.delete(was); });
    });
    [...this.syncedViews.keys()].filter(id => !customIds.has(id)).forEach(id => {
      const wasTeam = this.teamViews.some(v => v.id === id);
      if (wasTeam && !owner) return; // the next snapshot puts it back
      this.syncedViews.delete(id);
      const ref = wasTeam ? doc(collection(this.teamRef, "views"), id) : doc(this.db, "users", uid, "views", id);
      ops.push(b => b.delete(ref));
    });

    if (changes.length) {
      const gone = new Map(changes.filter(x => !x.next).map(x => [x.prev.id, x.prev]));
      try { const log = APP.activityEntries(changes.filter(x => !this.unknownYet(x.next || x.prev, gone))); if (log.length) this.writeActivity(log); } catch (err) { console.error("Activity:", err); }
    }
    if (!ops.length) return;
    const saved = [];
    for (let i = 0; i < ops.length; i += 400) {
      const b = writeBatch(this.db);
      ops.slice(i, i + 400).forEach(fn => fn(b));
      saved.push(b.commit().then(() => true, err => { this.writeError(err); return false; }));
    }
    if (wrote) Promise.all(saved).then(() => this.planSoon());
    news = this.forOthers(news);
    if (news.length) { this.waitNews(news); Promise.all(saved).then(ok => { if (ok.every(Boolean)) this.tell(news); else this.waitNews(news, true); }); }
  }

  // ---------- notifications: worker/push.js sends them, sw.js shows them ----------
  // What a saved change means for others: they have a task for today that they weren't told about, or a task they made or do has another
  // status. A finished one can also be a milestone in someone's day (kind cheer; the server knows which ones the whole team hears of)
  newsOf(t, was) {
    const people = (x) => (x && Array.isArray(x.assigneeUids) && x.assigneeUids.length ? x.assigneeUids : x && x.assigneeUid ? [x.assigneeUid] : []);
    const before = people(was), out = [], over = APP.finished(t);
    if (!over && APP.dueToday(t)) {
      people(t).filter(u => !before.includes(u) || !APP.dueToday(was)).forEach(u => out.push({ u, kind: "task", task: t.id, title: t.title }));
      // Moved to today: so are the tasks in it that follow its date
      if (was && !APP.dueToday(was)) APP.sameDate(t).forEach(k => people(k).forEach(u => out.push({ u, kind: "task", task: k.id, title: k.title })));
    }
    let m = null;
    try { m = was && APP.statusMove(was, t); } catch (err) { console.error("Notifications:", err); } // (saving goes on)
    if (m) {
      const call = m.all ? APP.callWhenDone(t) : null, base = { kind: "status", task: t.id, title: t.title, from: m.from, name: m.name, over: m.over.length > 0, part: m.part, note: m.note, by: m.over };
      // (whoever made it can have unfollowed it: the server knows. One change, one notification: not to whoever hears that the task is for today)
      new Set([t.createdBy, call, ...APP.effectivePeople(t)]).forEach(u => { if (u && !out.some(n => n.u === u && n.task === t.id)) out.push({ ...base, u, ...(u !== call && !APP.effectivePeople(t).includes(u) ? { may: true } : {}) }); });
      m.over.forEach(who => out.push({ kind: "cheer", who, task: t.id, title: t.title, from: m.from }));
    }
    return out;
  }
  // Sent a few seconds later, so that an Undo or a wrong tap reaches nobody, and several tasks at once make one notification
  forOthers(list) { const me = this.user.uid, members = this.teamData.members || {}; return list.filter(n => (n.kind === "cheer" ? members[n.who] && Object.keys(members).length > 1 : n.u && n.u !== me && members[n.u])); }
  tell(list) {
    list = this.forOthers(list);
    if (!list.length) return;
    this.waitNews(list);
    this.news = [...(this.news || []), ...list];
    clearTimeout(this.newsTimer);
    this.newsTimer = setTimeout(() => this.sendNews(), 5000);
  }
  // What still has to be told is kept on this device, so that no internet or a closed app loses nothing
  waitNews(list, gone) {
    const key = (n) => [n.kind, n.u || n.who, n.task, n.about || n.text || ""].join(" "), was = this.waiting(), old = was.filter(n => !list.some(x => key(x) === key(n)));
    if (!gone) list.forEach(n => { const x = n.from && was.find(x => key(x) === key(n)); if (x && x.from) n.from = x.from; }); // (changed twice: what it was before the first time)
    try { localStorage.setItem(PUSH_WAIT, JSON.stringify({ uid: this.user.uid, list: gone ? old : [...old, ...list.map(n => ({ ...n, at: Date.now() }))].slice(-200) })); } catch (_) {}
  }
  waiting() {
    try { const w = JSON.parse(localStorage.getItem(PUSH_WAIT)); return w && w.uid === this.user.uid ? w.list.filter(n => n.kind !== "done" && Date.now() - n.at < 86400000) : []; } catch (_) { return []; }
  }
  // Left from last time (a minute old: not what another tab is just sending)
  async tellWaiting() {
    const list = this.waiting().filter(n => Date.now() - n.at > 60000);
    if (!list.length) return;
    try { await this.fb.waitForPendingWrites(this.db); } catch (_) { return; }
    if (this.user && this.ready) this.tell(list);
  }
  async sendNews() {
    clearTimeout(this.newsTimer);
    const all = this.news || [], tasks = new Map(APP.getState().tasks.map(t => [t.id, t])), groups = new Map();
    this.news = [];
    if (!all.length || !this.user || !location.protocol.startsWith("http")) return;
    const notYet = [];
    all.forEach((n, i) => {
      const t = tasks.get(n.task), last = n.kind === "status" || n.kind === "cheer";
      if (!t || (n.kind === "task" && (APP.finished(t) || !APP.dueToday(t) || !APP.effectivePeople(t).includes(n.u))) || (last && n.from === APP.statusMarks(t))) return; // undone since
      if (n.kind === "like") { if (!this.likersOf(n.about, n.task).includes(this.user.uid)) return; this.liked = (this.liked || new Set()).add(n.about); } // (taken back)
      if (last && all.some((x, j) => j > i && x.kind === n.kind && x.u === n.u && x.who === n.who && x.task === n.task)) return; // changed again since: only the last one
      if (last && n.over !== false && t.parentId && all.some(x => x.kind === n.kind && x.over !== false && x.u === n.u && x.who === n.who && x.task === t.parentId)) return; // finished along with its parent
      // Its recording or files are still being uploaded: the server keeps it until they are there. (Not known there yet: in a moment)
      const up = n.kind === "task" ? APP.uploadsLeft(t) : { left: [], root: APP.uploadingRoot(t) };
      if (up.root) { // the others can't see it: only that it is there for them is told, and not before it is
        if (n.kind !== "task") return;
        if (!up.left.length || up.soon) { notYet.push(n); return; }
      }
      if (up.soon && !document.hidden && (n.tries || 0) < 12) { notYet.push({ ...n, tries: (n.tries || 0) + 1 }); return; }
      const key = n.kind === "comment" ? `c ${n.task} ${n.text}` : n.kind === "like" ? `l ${n.about}` : n.kind === "cheer" ? `cheer ${n.who}` : n.kind === "status" ? `s ${n.u} ${Boolean(n.over)} ${n.part} ${n.over ? "" : n.name} ${n.note} ${Boolean(n.may)}` : `${n.kind} ${n.u} ${up.left.join()}`, g = groups.get(key) || { kind: n.kind, to: new Set(), may: new Set(), tasks: new Map(), text: n.text || "", wait: up.left, held: up.root ? up.root.id : "", n, by: new Set() };
      if (n.kind === "status") { g.n = n; (n.by || []).forEach(u => g.by.add(u)); }
      g.to.add(n.u); if (n.may) g.may.add(n.u); g.tasks.set(n.task, t); groups.set(key, g);
    });
    const items = [...groups.values()].map(g => {
      const list = [...g.tasks.values()];
      if (g.kind === "cheer") return { kind: "cheer", who: g.n.who, day: new Date().toLocaleDateString("en-CA"), ...APP.daySoFar(g.n.who), task: list.at(-1).id, title: list.at(-1).title };
      return { kind: g.kind, to: [...g.to], ...(g.may.size ? { may: [...g.may] } : {}), ...(g.wait.length ? { wait: g.wait } : {}), ...(g.held ? { held: g.held } : {}), n: list.length, task: list[0].id, title: list.slice(0, 3).map(t => t.title).join(", ") + (list.length > 3 ? "…" : ""), list: list.slice(0, 40).map(t => String(t.title).slice(0, 80)), text: g.kind === "comment" || g.kind === "like" ? g.text : "", ...(g.kind === "like" ? { about: g.n.about } : {}),
        ...(g.kind === "status" ? { status: g.n.over && (list.length > 1 || g.n.name === APP.statuses().find(s => s.id === "closed").name) ? "" : g.n.name, over: g.n.over, part: g.n.part, note: g.n.note, by: [...g.by] } : {}) };
    }).sort((a, b) => (b.kind === "cheer") - (a.kind === "cheer")); // (the milestones go in the same call as what they came with)
    const over = all.filter(n => !notYet.some(x => x.kind === n.kind && x.u === n.u && x.task === n.task));
    if (notYet.length) { this.news = [...notYet, ...this.news]; this.newsTimer = setTimeout(() => this.sendNews(), 5000); }
    if (!items.length) return this.waitNews(over, true);
    const uid = this.user.uid;
    let sent = true;
    const told = new Set(), later = new Set(), silent = new Set(); // who gets the notification of a task they were given, and who has none turned on
    try {
      for (let i = 0; i < items.length && sent; i += 20) {
        const res = await fetch("/api/push", { method: "POST", keepalive: true, headers: { Authorization: "Bearer " + await this.user.getIdToken(), "Content-Type": "application/json" }, body: JSON.stringify({ items: items.slice(i, i + 20) }) });
        sent = res.status < 500;
        if (res.ok) { const d = await res.json().catch(() => null); Object.entries((d && d.told) || {}).forEach(([u, n]) => { if (n) told.add(u); else silent.add(u); }); Object.entries((d && d.later) || {}).forEach(([u, n]) => { if (n) later.add(u); else silent.add(u); }); }
      }
    } catch (_) { sent = false; }
    if (!this.user || this.user.uid !== uid) return;
    if (sent) {
      const names = (l) => [...l].map(u => (this.nameOf(u) || "They").split(" ")[0]), many = names(silent);
      if (told.size) APP.toast(`${names(told).join(", ")} will get a notification`);
      else if (later.size) APP.toast(`${names(later).join(", ")} will get a notification when the upload is done`);
      else if (many.length) APP.toast(`No notification: ${many.join(", ")} ${many.length > 1 ? "haven't" : "hasn't"} turned them on`);
      return this.waitNews(over, true);
    }
    // No internet: again in half a minute, or when TreeFlow is opened next
    this.news = [...over, ...this.news];
    clearTimeout(this.newsTimer);
    this.newsTimer = setTimeout(() => this.sendNews(), 30000);
  }

  // For the notification at 8 in the morning the server has everyone's tasks of the next two weeks, counted here:
  // sent a little after a change, and when TreeFlow opens
  setReminder(id, rem) {
    const was = this.reminders.get(id);
    if (!this.user || JSON.stringify(rem || null) === JSON.stringify(was || null)) return;
    const { doc, setDoc, deleteDoc } = this.fb, ref = doc(this.db, "users", this.user.uid, "reminders", id);
    if (rem) this.reminders.set(id, plain(rem)); else this.reminders.delete(id);
    (rem ? setDoc(ref, plain(rem)) : deleteDoc(ref)).catch(err => this.writeError(err));
  }
  // ---------- Tasks for Claude (owner only; worker/claude.js) ----------
  // What Claude reads is the text as it was when the owner gave it, with everything inside the task. When a teammate changes it, Claude
  // waits until the owner gives it again; the owner's own changes go along by themselves.
  claudeText(tasks, id, kids) {
    const t = tasks.get(id), subs = [], seen = new Set([id]);
    if (!t) return null;
    const down = (p) => (kids.get(p) || []).forEach(k => { if (seen.has(k.id)) return; seen.add(k.id); subs.push({ id: k.id, title: k.title || "", description: k.description || "" }); down(k.id); });
    down(id);
    return { title: t.title || "", description: t.description || "", subs };
  }
  claudeTree(list) {
    const tasks = new Map(), kids = new Map();
    list.forEach(t => { if (t.trashedAt) return; tasks.set(t.id, t); if (t.parentId) { if (!kids.has(t.parentId)) kids.set(t.parentId, []); kids.get(t.parentId).push(t); } });
    kids.forEach(l => l.sort((a, b) => ((a.order ?? 0) - (b.order ?? 0)) || (a.id < b.id ? -1 : 1)));
    return { tasks, kids };
  }
  // (the order of the subtasks doesn't matter)
  claudeSig(x) { return x ? canon([x.title, x.description, [...x.subs].sort((a, b) => (a.id < b.id ? -1 : 1)).map(s => [s.id, s.title, s.description])]) : ""; }
  // Before the owner's own change is saved: a given task that was unchanged until now takes the new text
  claudeKeepUp(st) {
    if (!this.given.size || !this.isOwner()) return;
    let news = false;
    const was = this.claudeTree([...this.synced].map(([id, c]) => ({ ...JSON.parse(c), id }))), now = this.claudeTree(st.tasks);
    this.given.forEach((g, id) => {
      const before = this.claudeText(was.tasks, id, was.kids), after = this.claudeText(now.tasks, id, now.kids);
      if (before && after && this.claudeSig(before) === this.claudeSig(g) && this.claudeSig(after) !== this.claudeSig(g)) { this.claudeWrite(id, { ...after, at: g.at }); news = true; }
    });
    this.claudeMark = null;
    if (news) this.claudeChanged();
    this.claudeSoon();
  }
  claudeWrite(id, g) {
    const ref = this.fb.doc(this.db, "users", this.user.uid, "claude", id);
    if (g) this.given.set(id, plain(g)); else this.given.delete(id);
    (g ? this.fb.setDoc(ref, plain(g)) : this.fb.deleteDoc(ref)).catch(err => this.writeError(err));
  }
  claudeGive(ids) {
    if (!this.isOwner()) return;
    const { tasks, kids } = this.claudeTree(APP.getState().tasks), at = Date.now();
    ids.forEach(id => { const x = this.claudeText(tasks, id, kids); if (x) this.claudeWrite(id, { ...x, at }); });
    this.claudeChanged(); this.claudeSoon(200);
  }
  claudeTake(id) { this.claudeWrite(id, null); this.claudeChanged(); this.claudeSoon(200); }
  // null, or { state: wait | chg | work | live | rev | ask, text, link, when }
  claudeOf(id) {
    const g = this.given.get(id), s = this.claudeStates[id];
    if (!g || !this.isOwner()) return null;
    if (s && s.at === g.at) return s;
    return { state: this.claudeNow()[id] === this.claudeSig(g) ? "wait" : "chg", text: "", link: "", when: g.at };
  }
  // The given tasks as they read now (worked out once for each set of tasks)
  claudeNow() {
    const list = APP.getState().tasks, mark = this.claudeMark;
    if (mark && mark.list === list && mark.n === list.length && Date.now() - mark.at < 500 && mark.given === this.given.size) return mark.sigs;
    const { tasks, kids } = this.claudeTree(list), sigs = {};
    this.given.forEach((g, id) => { sigs[id] = this.claudeSig(this.claudeText(tasks, id, kids)); });
    this.claudeMark = { list, n: list.length, at: Date.now(), given: this.given.size, sigs };
    return sigs;
  }
  claudeOpen() { return APP.getState().tasks.filter(t => this.given.has(t.id) && !APP.finished(t)); }
  claudeMenu() { const n = this.claudeOpen().length; return `Tasks with Claude${n ? ` (${n})` : ""} 🔒`; }
  claudeChanged() {
    this.claudeMark = null;
    if (!this.ready) return;
    const b = document.querySelector('[data-team="claude"]');
    if (b) b.textContent = this.claudeMenu();
    APP.applyRemote(() => {}, { soon: true });
    const bd = $("claude-modal");
    if (bd && bd.classList.contains("open")) this.drawClaude();
  }
  claudeSoon(ms = 1500) { if (!this.isOwner()) return; clearTimeout(this.claudeTimer); this.claudeTimer = setTimeout(() => this.claudeSend(), ms); }
  // The server gets the open ones, whenever something in them changed
  async claudeSend() {
    if (!this.user || !this.isOwner() || !location.protocol.startsWith("http")) return;
    if (!this.ready || this.fromCache || !this.givenLive) return this.claudeSoon(10000); // (not from an old copy)
    this.claudeMark = null;
    const st = APP.getState(), by = new Map(st.tasks.map(t => [t.id, t])), names = new Map(APP.statuses().map(s => [s.id, s.name])), tasks = {};
    this.claudeOpen().forEach(t => {
      const g = this.given.get(t.id);
      tasks[t.id] = { at: g.at, title: g.title, description: g.description, subs: (g.subs || []).map(s => ({ title: s.title, description: s.description, done: !by.has(s.id) || APP.finished(by.get(s.id)) })),
        status: names.get(t.status) || "", due: t.dueDate || "", hold: this.claudeNow()[t.id] !== this.claudeSig(g) };
    });
    const text = canon(tasks), uid = this.user.uid;
    if (text === this.claudeSent || (this.claudeSent === null && !Object.keys(tasks).length && !this.given.size)) return;
    try {
      const d = await this.videoCall("PUT", "", { tasks }, "/api/claude");
      if (d.ok && this.user && this.user.uid === uid) this.claudeSent = text; else if (d.why !== "off") this.claudeSoon(60000);
    } catch (_) { this.claudeSoon(60000); }
  }
  // How far it is: when TreeFlow opens or comes back on the screen, and every minute while there are tasks with Claude
  async claudeAsk() {
    clearTimeout(this.claudeAsking);
    if (!this.user || !this.isOwner() || !location.protocol.startsWith("http")) return;
    if (!document.hidden && (this.given.size || ($("claude-modal") || { classList: { contains: () => false } }).classList.contains("open"))) {
      const uid = this.user.uid;
      try {
        const d = await this.videoCall("GET", "", null, "/api/claude");
        if (!this.user || this.user.uid !== uid) return;
        if (d.states) { const news = canon(d.states) !== canon(this.claudeStates) || this.claudeKey !== d.key; this.claudeStates = d.states; this.claudeKey = d.key; if (news) this.claudeChanged(); }
      } catch (_) {}
    }
    clearTimeout(this.claudeAsking);
    this.claudeAsking = setTimeout(() => this.claudeAsk(), 60000);
  }
  openClaude() { this.modal("claude-modal", "Tasks with Claude 🔒").classList.add("open"); this.newKey = ""; this.drawClaude(); this.claudeAsk(); }
  drawClaude() {
    const bd = $("claude-modal"), body = bd.querySelector(".tm-body"), list = this.claudeOpen(), key = this.claudeKey;
    const made = key ? new Date(key).toLocaleDateString([], { day: "numeric", month: "short" }) : "";
    body.innerHTML = (list.length ? `<div class="claude-list">${list.map(t => `<button type="button" class="pick-item" data-id="${esc(t.id)}"><span class="pick-main"><span class="pick-name">${esc(t.title)}</span>${APP.claudeChip(this.claudeOf(t.id))}</span></button>`).join("")}</div>`
      : `<p class="data-note" style="font-size:14px">None yet. Open a task and tap “Give to Claude”, or use the ⋯ of a group. Then write “do my TreeFlow tasks” in your Claude project.</p>`)
      + `<div class="claude-key">${this.newKey ? `<b>Your new key</b><p class="data-note">Shown only this once. Never put it in a chat. In your Claude project, open Settings, Cloud environment, Network secrets, and add:</p>
          <dl><dt>Host</dt><dd>${esc(location.host)}</dd><dt>Header</dt><dd>X-TreeFlow-Key</dd><dt>Value</dt><dd>the key</dd></dl><button type="button" class="btn btn-primary claude-copy">Copy key</button>`
        : key === undefined ? "" : key ? `<b>Claude can open these tasks</b><p class="data-note">Key made on ${esc(made)}. It opens only the tasks in this list.</p><div class="claude-acts"><button type="button" class="btn claude-new">Make a new key</button><button type="button" class="btn danger-text claude-off">Stop Claude</button></div>`
        : `<b>Claude can't open these tasks yet</b><p class="data-note">Make a private key once. It opens only the tasks in this list.</p><button type="button" class="btn btn-primary claude-new">Make a key</button>`}</div>`;
    body.querySelectorAll("[data-id]").forEach(b => b.addEventListener("click", () => { bd.classList.remove("open"); APP.openTask(b.dataset.id); }));
    const on = (cls, fn) => { const b = body.querySelector(cls); if (b) b.addEventListener("click", () => fn(b)); };
    on(".claude-copy", () => APP.copyText(this.newKey, "Key copied"));
    on(".claude-new", async (b) => {
      if (key && !b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "The old key stops. Sure?"; return; }
      b.disabled = true;
      try { const d = await this.videoCall("POST", "/key", null, "/api/claude"); if (!d.key) throw new Error("key"); this.newKey = d.key; this.claudeKey = Date.now(); } catch (_) { APP.toast("Couldn't make a key. Check your internet."); }
      this.drawClaude();
    });
    on(".claude-off", async (b) => {
      if (!b.dataset.sure) { b.dataset.sure = "1"; b.textContent = "Tap again to stop"; return; }
      try { const d = await this.videoCall("DELETE", "/key", null, "/api/claude"); if (!d.ok) throw new Error("key"); this.claudeKey = 0; APP.toast("Stopped. The key doesn't work any more"); } catch (_) { APP.toast("Couldn't do that. Check your internet."); }
      this.drawClaude();
    });
  }
  // Whoever made a task is told of its comments and status changes, until they unfollow it (users/{uid}/unfollowed; the server leaves them out)
  setFollow(id, on) {
    const { doc, setDoc, deleteDoc } = this.fb, ref = doc(this.db, "users", this.user.uid, "unfollowed", id);
    if (on) this.unfollowed.delete(id); else this.unfollowed.add(id);
    (on ? deleteDoc(ref) : setDoc(ref, { at: Date.now() })).catch(err => this.writeError(err));
    this.drawFollow();
    APP.toast(on ? "Following: you get a notification for each comment and status change here" : "Unfollowed: no more notifications for this task, unless someone tags you");
  }
  // The button on the comments page and in the Edit box: only on a task you made
  drawFollow() {
    [["comments-page", this.page && this.page.taskId], ["sheet-team", this.sheetTaskId]].forEach(([box, id]) => {
      const b = $(box) && $(box).querySelector(".follow-btn"), t = id && this.remoteTasks.get(id);
      if (!b) return;
      b.hidden = !t || !this.user || t.createdBy !== this.user.uid;
      b.textContent = this.unfollowed.has(id) ? "Follow" : "Unfollow";
      b.title = this.unfollowed.has(id) ? "Get notifications for comments and status changes on this task again" : "Stop notifications for comments and status changes on this task";
      b.onclick = () => this.setFollow(id, this.unfollowed.has(id));
    });
  }
  // This person's reminders for the server: { zone, list: { task: { time, on, days, set, title } }, off: [tasks they unfollowed], wake: { task: { at, title } } (hidden until then) }
  remindText() {
    const st = APP.getState(), titles = new Map([...(st.trash || []), ...st.tasks].map(t => [t.id, t.title])), list = {};
    [...this.reminders.keys()].sort().forEach(id => { const { time, on, days, set } = this.reminders.get(id); if (titles.has(id)) list[id] = { time, on, days, set, title: String(titles.get(id)).slice(0, 120) }; });
    return JSON.stringify({ zone: Intl.DateTimeFormat().resolvedOptions().timeZone, list, ...(this.unfollowLive ? { off: [...this.unfollowed].filter(id => titles.has(id)).sort() } : {}), ...(this.wakesLive ? { wake: APP.wakesOf(this.wakes.snoozed, this.wakes.bell) } : {}) });
  }
  // (a changed reminder goes at once: it can be for the next minute)
  planSoon(ms = 15000) { this.planDue = true; if (this.planFast) ms = Math.min(ms, 800); clearTimeout(this.planTimer); this.planTimer = setTimeout(() => this.sendPlan(), ms); }
  async sendPlan() {
    clearTimeout(this.planTimer);
    if (!this.planDue || !this.user || !location.protocol.startsWith("http")) return;
    if (!this.ready || this.fromCache) return this.planSoon(30000); // (not from an old copy)
    this.planDue = this.planFast = false;
    const mine = this.remindersLive ? this.remindText() : null, news = mine && mine !== this.remindSent, uid = this.user.uid;
    try {
      const res = await fetch("/api/push/plan", { method: "POST", headers: { Authorization: "Bearer " + await this.user.getIdToken(), "Content-Type": "application/json" }, body: JSON.stringify({ people: APP.dayPlan(14), tasks: { ...Object.fromEntries([...this.veiled].filter(([, v]) => !v.t.completed && !v.t.trashedAt).map(([id]) => [id, ""])), ...APP.remindTasks() }, ...(news ? { mine: JSON.parse(mine) } : {}) }) });
      if (res.status >= 500) this.planSoon(60000);
      else if (res.ok && news && this.user && this.user.uid === uid) this.remindSent = mine;
    } catch (_) { this.planSoon(60000); }
  }

  // This device's own switch and choices, kept here; the server has a copy of them
  pushChoice() {
    let c = null;
    try { c = JSON.parse(localStorage.getItem(PUSH_KEY)); } catch (_) {}
    return { on: false, day: true, task: true, comment: true, status: true, team: true, quiet: true, ...(c && this.user && c.uid === this.user.uid ? c : {}) };
  }
  keepPush(c) { try { localStorage.setItem(PUSH_KEY, JSON.stringify({ ...c, uid: this.user.uid })); } catch (_) {} }
  pushCan() { return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window; }
  async pushStart() {
    if (this.pushBegun) return;
    this.pushBegun = true;
    document.addEventListener("visibilitychange", () => { if (document.hidden) { this.sendNews(); this.sendPlan(); if (this.given.size) this.claudeSend(); } else this.claudeAsk(); });
    window.addEventListener("online", () => this.sendNews());
    document.addEventListener("visibilitychange", () => { if (!document.hidden && this.veiled.size) this.veilSoon(0); });
    document.addEventListener("visibilitychange", () => this.askSoon(0));
    window.addEventListener("online", () => this.askSoon(0));
    this.tellWaiting();
    this.planSoon();
    // A tapped notification: the task it is about. Or a link that someone copied: a task, a view, a group
    const q = new URLSearchParams(location.search), id = q.get("open");
    if (q.has("today")) { q.delete("today"); history.replaceState(history.state, "", location.pathname + (String(q) ? "?" + q : "") + location.hash); this.openFromToday(); }
    if (q.has("ask")) { const talk = q.get("ask"); q.delete("ask"); history.replaceState(history.state, "", location.pathname + (String(q) ? "?" + q : "") + location.hash); this.openAskFrom(talk); }
    if (q.has("review")) { q.delete("review"); history.replaceState(history.state, "", location.pathname + (String(q) ? "?" + q : "") + location.hash); this.openFromReview(); }
    if (q.has("shared")) { q.delete("shared"); history.replaceState(history.state, "", location.pathname + (String(q) ? "?" + q : "") + location.hash); this.openShared(); }
    if (q.has("alerts")) {
      const mute = q.get("alerts") === "mute", about = q.get("about") || "";
      ["alerts", "about"].forEach(k => q.delete(k));
      history.replaceState(history.state, "", location.pathname + (String(q) ? "?" + q : "") + location.hash);
      this.openAlerts(mute, about);
    }
    if (id) { q.delete("open"); const talk = q.get("comments"); q.delete("comments"); history.replaceState(history.state, "", location.pathname + (String(q) ? "?" + q : "") + location.hash); this.openFrom(id, Boolean(talk)); }
    if (q.has("view")) {
      const view = q.get("view"), group = q.get("group") || "";
      ["view", "group"].forEach(k => q.delete(k));
      history.replaceState(history.state, "", location.pathname + (String(q) ? "?" + q : "") + location.hash);
      if (!id) this.openLinkedView(view, group);
    }
    if (!this.pushCan()) return;
    navigator.serviceWorker.addEventListener("message", (e) => { if (e.data && e.data.type === "tf-open") this.openFrom(e.data.task, e.data.comments); if (e.data && e.data.type === "tf-today") this.openFromToday(); if (e.data && e.data.type === "tf-review") this.openFromReview(); if (e.data && e.data.type === "tf-alerts") this.openAlerts(e.data.mute, e.data.task); if (e.data && e.data.type === "tf-asks") this.askSoon(0); if (e.data && e.data.type === "tf-ask") this.openAskFrom(e.data.ask); });
    const c = this.pushChoice();
    if (c.on) { if (Notification.permission === "granted") this.pushOn(c).catch(() => {}); else this.keepPush({ ...c, on: false }); return; } // (the browser may have made a new address for it)
    let asked = "1";
    try { asked = localStorage.getItem(PUSH_ASKED); } catch (_) {}
    if (asked || Notification.permission === "denied" || Object.keys(this.teamData.members || {}).length < 2 || !await this.pushKey()) return;
    const ask = () => { if (!this.ready || document.hidden || document.querySelector(".modal-backdrop.open, .pick-backdrop.open, #task-sheet.open, .comments-page.open")) setTimeout(ask, 15000); else this.askPush(); };
    setTimeout(ask, 4000);
  }
  // "5 tasks to review" was tapped: the bar's list. (What AI wrote is fetched first)
  openFromReview(tries = 40) {
    if (this.settled() && APP.openReviews(tries < 10)) return;
    if (tries) setTimeout(() => this.openFromReview(tries - 1), 500);
  }
  // A screen recording came from the phone's Share menu: into the Add Task box
  openShared(tries = 40) {
    if (!this.settled() || (!APP.videosKnown() && tries)) { if (tries) setTimeout(() => this.openShared(tries - 1), 500); return; }
    this.closeBoxes();
    APP.takeShared();
  }
  openFromToday(tries = 40) {
    if (!this.ready) { if (tries) setTimeout(() => this.openFromToday(tries - 1), 500); return; }
    this.closeBoxes();
    APP.openToday();
  }
  // From a team update: its button (mute: off at once), or a tap where notifications have no buttons. about: the task it named
  async openAlerts(mute, about, tries = 40) {
    if (!this.settled()) { if (tries) setTimeout(() => this.openAlerts(mute, about, tries - 1), 500); return; }
    this.closeBoxes();
    let sure = true;
    if (mute) try { await this.pushOn({ ...this.pushChoice(), team: false }); } catch (_) { sure = false; }
    this.openPush({ about });
    if (mute) APP.toast(sure ? `Team updates are off on this ${DEVICE}` : "Couldn't mute them. Check your internet and try again.");
  }
  closeBoxes() { document.querySelectorAll(".modal-backdrop.open .modal-header [aria-label='Close'], .pick-backdrop.open [aria-label='Close']").forEach(b => b.click()); }
  // Everything is here: tasks and views (so the starting screen doesn't come over it any more)
  settled() { return this.ready && this.viewsLoaded.team && this.viewsLoaded.personal; }
  // The task can still be on its way
  openFrom(id, comments, tries = 40) {
    const there = this.settled() && APP.getState().tasks.some(t => t.id === id);
    if (!there) {
      const gone = this.settled() && (APP.getState().trash || []).some(t => t.id === id);
      if (this.veiled.has(id) && tries % 6 === 0) this.veilSoon(0);
      if (tries && !(gone && !this.fromCache)) setTimeout(() => this.openFrom(id, comments, tries - 1), 500);
      else APP.toast(gone ? "That task was deleted" : this.veiled.has(id) ? "That task isn't shared yet: its files are still being uploaded" : "That task isn't there any more");
      return;
    }
    this.closeBoxes();
    APP.openTask(id);
    if (comments) this.openCommentsPage(id);
  }
  openLinkedView(view, group, tries = 40) {
    // (what this device kept can be old: a moment for the newest)
    if (!this.settled() || (this.fromCache && tries > 34)) { if (tries) setTimeout(() => this.openLinkedView(view, group, tries - 1), 500); return; }
    this.closeBoxes();
    if (!APP.openPlace(view, group)) APP.toast("That view was deleted, or it's private");
  }
  // null: the server part isn't there (or no internet)
  async pushKey() {
    if (!this.pushPub) try { this.pushPub = (await this.videoCall("GET", "", null, "/api/push")).key || null; } catch (_) {}
    return this.pushPub;
  }
  async pushOn(c) {
    const key = await this.pushKey();
    if (!key) throw new Error("net");
    const pub = Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), x => x.charCodeAt(0)), reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    const old = sub && sub.options && sub.options.applicationServerKey;
    if (old && String(new Uint8Array(old)) !== String(pub)) { await sub.unsubscribe(); sub = null; }
    sub = sub || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pub });
    const { day, task, comment, status, team, quiet } = c, d = await this.videoCall("POST", "/device", { sub: sub.toJSON(), prefs: { day, task, comment, status, team, quiet }, zone: Intl.DateTimeFormat().resolvedOptions().timeZone }, "/api/push");
    if (!d.ok) throw new Error("device");
    this.keepPush({ ...c, on: true });
    this.pushAt = sub.endpoint;
    APP.backAgain();
    return sub.endpoint;
  }
  async pushOff(quick) {
    if (!this.pushCan() || !this.user) return;
    const c = this.pushChoice();
    if (!c.on) return;
    this.keepPush({ ...c, on: false });
    const off = (async () => {
      const reg = await navigator.serviceWorker.getRegistration(), sub = reg && await reg.pushManager.getSubscription();
      if (!sub) return;
      const at = sub.endpoint;
      await sub.unsubscribe();
      await this.videoCall("DELETE", "/device", { endpoint: at }, "/api/push");
    })().catch(() => {});
    await (quick ? Promise.race([off, new Promise(r => setTimeout(r, 2500))]) : off);
  }
  // From a tap: the browser asks its own question first
  async turnOnPush() {
    if (Notification.permission !== "granted" && await Notification.requestPermission() !== "granted") { APP.toast(Notification.permission === "denied" ? "Notifications are blocked in this browser's settings" : "Not turned on"); return false; }
    try { await this.pushOn(this.pushChoice()); return true; } catch (err) { console.warn("Notifications:", err); APP.toast("Couldn't turn them on. Check your internet and try again."); return false; }
  }
  askPush() {
    const bd = this.modal("push-ask", `Get notifications on this ${DEVICE}?`), body = bd.querySelector(".tm-body"), stop = () => { try { localStorage.setItem(PUSH_ASKED, "1"); } catch (_) {} };
    stop(); // asked once, whatever the answer
    body.innerHTML = `<div class="push-why"><p>This ${DEVICE} will alert you:</p><ul><li>every morning at 8, with your tasks for today and overdue ones</li><li>when someone gives you a task for <b>today</b></li><li>when someone comments on a task you made or were given, or tags you like <b>@${esc(String((this.teamData.members[this.user.uid] || {}).name || "you").trim().split(/\s+/)[0])}</b> or <b>@all</b></li><li>when the status of a task you made or were given changes</li><li>when a teammate finishes their first task of the day, half of them, or all of them</li><li>at the time of a reminder you set on a task</li><li>when AI has prepared your new tasks and TreeFlow is minimized</li></ul><p>You get them even when TreeFlow is closed.</p></div><div class="push-acts"><button type="button" class="btn push-no">Not now</button><button type="button" class="btn btn-primary push-yes">Turn on</button></div>`;
    const close = () => bd.classList.remove("open");
    body.querySelector(".push-no").addEventListener("click", () => { close(); APP.toast("You can turn them on later: ⋯ › Notifications"); });
    body.querySelector(".push-yes").addEventListener("click", async (e) => { e.currentTarget.disabled = true; const ok = await this.turnOnPush(); close(); if (ok) APP.toast("Notifications are on"); });
    bd.classList.add("open");
  }
  openPush(from = null) { this.pushFrom = from; this.modal("push-modal", "Notifications").classList.add("open"); this.drawPush(); }
  async drawPush() {
    const body = $("push-modal").querySelector(".tm-body"), c = this.pushChoice();
    const note = (t) => { body.innerHTML = `<p class="data-note" style="font-size:14px">${t}</p>`; };
    if (!this.pushCan()) {
      const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
      return note(apple ? "On iPhone and iPad, first add TreeFlow to your Home Screen: open it in Safari, tap Share, then “Add to Home Screen”. Open it from there and come back to this page." : "This browser can't show notifications.");
    }
    if (Notification.permission === "denied") return note("They are blocked for this site. Open the browser's site settings, allow notifications for TreeFlow, then come back here.");
    const row = (k, on, label, sub) => `<label class="tset-row push-set"><span class="tset-label">${label}<small>${sub}</small></span><span class="switch"><input type="checkbox" data-push="${k}" ${on ? "checked" : ""} /><span></span></span></label>`;
    // Opened from a team update: what those are, with the switch as a button
    const f = this.pushFrom, there = f && APP.getState().tasks.some(t => t.id === f.about);
    const top = f && c.on ? `<div class="push-from"><b>${c.team ? "You came here from a team update" : `Team updates are off on this ${DEVICE}`}</b><p>They tell you when a teammate finishes their first task of the day, half of them, or all of them.</p><div class="push-acts">${there ? `<button type="button" class="btn push-about">Open the task</button>` : ""}<button type="button" class="btn ${c.team ? "btn-primary " : ""}push-mute">${c.team ? "Mute team updates" : "Turn on again"}</button></div></div>` : "";
    body.innerHTML = top + row("on", c.on, `On this ${DEVICE}`, "Each phone or computer has its own switch")
      + (c.on ? row("day", c.day, "Your day, every morning at 8", "Today's and overdue tasks, and the time planned") + row("task", c.task, "You get a task for today", "Not for other days or tasks without a date") + row("comment", c.comment, "A comment for you", "On a task you made or were given, or with @your name or @all. Also a 👍 on your own comments")
        + row("status", c.status, "Status changes", "A task you made or were given is finished or gets a new status") + row("team", c.team, "Team updates", "A teammate finished their first task of the day, half of them, or all of them") + row("quiet", c.quiet, "Quiet at night", "9 pm to 8 am: they wait until morning. Your own reminders still come on time")
        + `<button type="button" class="btn push-test">Send me a test</button>` : "");
    body.querySelectorAll("[data-push]").forEach(inp => inp.addEventListener("change", async () => {
      const k = inp.dataset.push;
      inp.disabled = true;
      if (k === "on") { if (inp.checked) await this.turnOnPush(); else await this.pushOff(); }
      else { try { await this.pushOn({ ...this.pushChoice(), [k]: inp.checked }); } catch (_) { APP.toast("Couldn't save that. Check your internet."); } }
      this.drawPush();
    }));
    const go = (cls, fn) => { const b = body.querySelector(cls); if (b) b.addEventListener("click", () => { b.disabled = true; fn(); }); };
    go(".push-about", () => { this.closeBoxes(); APP.openTask(f.about); });
    go(".push-mute", async () => { try { await this.pushOn({ ...this.pushChoice(), team: !c.team }); } catch (_) { APP.toast("Couldn't save that. Check your internet."); } this.drawPush(); });
    const test = body.querySelector(".push-test");
    if (test) test.addEventListener("click", async () => {
      test.disabled = true;
      let d = null;
      try { d = await this.videoCall("POST", "/test", { endpoint: await this.pushOn(this.pushChoice()) }, "/api/push"); } catch (_) {}
      APP.toast(d && d.ok ? "Sent. It should show in a few seconds." : "Couldn't send it. Try again in a minute.");
      test.disabled = false;
    });
  }

  restoreFromRemote() {
    this.sent.clear();
    const { all, tasks, trash } = this.sorted();
    this.synced.clear();
    all.forEach(t => this.synced.set(t.id, canon(t, TASK_SKIP)));
    APP.applyRemote(st => { st.tasks = tasks; st.trash = trash; });
  }

  writeError(err) {
    console.error("Write failed:", err);
    APP.toast(err.code === "permission-denied" ? "That change isn't allowed for your role, so it was undone" : "Couldn't save a change: " + (err.code || err.message));
    // The server's version comes back through the listeners; make sure the app shows it.
    setTimeout(() => this.restoreFromRemote(), 300);
  }

  // ---------- header + menu ----------
  renderHeader() {
    if (!this.user || !this.teamData) return;
    const moreBtn = $("btn-more");
    if (!moreBtn) return;
    let av = $("team-avatar");
    if (!av) {
      av = document.createElement("button");
      av.type = "button";
      av.id = "team-avatar";
      av.className = "team-avatar";
      av.addEventListener("click", (e) => { e.stopPropagation(); moreBtn.click(); });
      moreBtn.parentElement.insertBefore(av, moreBtn);
    }
    const u = this.user;
    const offline = !navigator.onLine;
    av.classList.toggle("offline", offline);
    av.title = `${u.displayName || u.email}${offline ? " · offline, changes will sync" : " · synced"}`;
    av.setAttribute("aria-label", av.title);
    av.innerHTML = (u.photoURL ? `<img src="${esc(u.photoURL)}" alt="" referrerpolicy="no-referrer" />` : esc(initials(u.displayName, u.email))) + `<span class="sync-dot"></span>`;

    const menu = $("more-menu");
    let box = $("team-menu-items");
    if (!box) {
      box = document.createElement("div");
      box.id = "team-menu-items";
      menu.insertBefore(box, menu.firstChild);
    }
    box.innerHTML = `<div class="more-item" style="cursor:default"><b>${esc(u.displayName || "Signed in")}</b><span class="more-item-note">${esc(u.email)} · ${this.isOwner() ? "Owner" : "Member"}</span></div>`
      + (this.canSeeTeamPage() ? `<button type="button" class="more-item" role="menuitem" data-team="workload">Workload</button>` : "")
      + `<button type="button" class="more-item" role="menuitem" data-team="plan">Week plan</button>`
      + `<button type="button" class="more-item" role="menuitem" data-team="reports">Reports</button>`
      + `<button type="button" class="more-item" role="menuitem" data-team="team">Team</button>`
      + (this.isOwner() ? `<button type="button" class="more-item" role="menuitem" data-team="settings">Team settings${APP.ownTag("Team settings")}</button>` : "")
      + (this.isOwner() ? `<button type="button" class="more-item" role="menuitem" data-team="backup">Download team backup${APP.ownTag("Backup")}</button>` : "")
      + (this.isOwner() ? `<button type="button" class="more-item" role="menuitem" data-team="claude">${this.claudeMenu()}</button>` : "")
      + `<button type="button" class="more-item" role="menuitem" data-team="push">Notifications</button>`
      + `<button type="button" class="more-item" role="menuitem" data-team="signout">Sign out</button>`;
    box.querySelector('[data-team="push"]').addEventListener("click", () => { closeMore(); this.openPush(); });
    box.querySelector('[data-team="team"]').addEventListener("click", () => { closeMore(); this.openTeamModal(); });
    const wl = box.querySelector('[data-team="workload"]');
    if (wl) wl.addEventListener("click", () => { closeMore(); APP.openWorkload(); });
    box.querySelector('[data-team="plan"]').addEventListener("click", () => { closeMore(); APP.openPlanner(); });
    box.querySelector('[data-team="reports"]').addEventListener("click", () => { closeMore(); APP.openReports(); });
    const bk = box.querySelector('[data-team="backup"]');
    if (bk) bk.addEventListener("click", () => { closeMore(); this.downloadBackup(); });
    const cl = box.querySelector('[data-team="claude"]');
    if (cl) cl.addEventListener("click", () => { closeMore(); this.openClaude(); });
    const sb = box.querySelector('[data-team="settings"]');
    if (sb) sb.addEventListener("click", () => { closeMore(); this.openSettingsModal(); });
    box.querySelector('[data-team="signout"]').addEventListener("click", () => { closeMore(); this.signOut(); });
  }

  // ---------- Team screen ----------
  modal(id, title) {
    let bd = $(id);
    if (!bd) {
      bd = document.createElement("div");
      bd.id = id;
      bd.className = "modal-backdrop team-modal";
      bd.setAttribute("role", "dialog");
      bd.setAttribute("aria-modal", "true");
      bd.innerHTML = `<div class="modal"><div class="modal-header"><h3 class="modal-title">${esc(title)}</h3><button type="button" class="icon-btn" aria-label="Close">✕</button></div><div class="tm-body"></div></div>`;
      bd.addEventListener("click", (e) => { if (e.target === bd) bd.classList.remove("open"); });
      bd.querySelector(".icon-btn").addEventListener("click", () => bd.classList.remove("open"));
      document.body.appendChild(bd);
    }
    return bd;
  }
  // The team site's address, to send to teammates
  siteLink() { return location.origin + location.pathname.replace(/index\.html$/, ""); }
  copySiteLink(btn) {
    const url = this.siteLink();
    const ok = () => { APP.toast("Link copied · send it to your teammates"); if (btn) { btn.textContent = "✓ Copied"; setTimeout(() => { btn.textContent = "Copy link"; }, 1800); } };
    const fallback = () => {
      const ta = document.createElement("textarea");
      ta.value = url; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      let done = false; try { done = document.execCommand("copy"); } catch (_) {}
      ta.remove();
      if (done) ok(); else APP.toast(url);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(ok, fallback);
    else fallback();
  }
  openTeamModal() { const bd = this.modal("team-modal", "Team"); this.renderTeamModal(); bd.classList.add("open"); }
  renderTeamModal() {
    const bd = $("team-modal"), body = bd.querySelector(".tm-body");
    const d = this.teamData, owner = this.isOwner();
    const members = Object.entries(d.members || {}).map(([uid, m]) => ({ uid, ...m }))
      .sort((a, b) => (a.role === "owner" ? -1 : b.role === "owner" ? 1 : String(a.name).localeCompare(String(b.name))));
    const memberEmails = new Set(members.map(m => lower(m.email)));
    const pending = (d.invites || []).filter(e => !memberEmails.has(lower(e)));
    body.innerHTML = `<div class="team-list">`
      + members.map(m => `<div class="team-member" data-uid="${esc(m.uid)}">
          <span class="team-avatar">${m.photo ? `<img src="${esc(m.photo)}" alt="" referrerpolicy="no-referrer" />` : esc(initials(m.name, m.email))}</span>
          <div class="tm-main"><div class="tm-name">${esc(m.name || m.email)}${m.uid === this.user.uid ? " (you)" : ""}</div><div class="tm-sub">${esc(m.email)} · ${m.role === "owner" ? "Owner" : "Member"}</div></div>
          ${owner ? `<label class="tm-cap-label">h/week<br><input class="input tm-cap" type="number" min="0" max="80" step="1" value="${Number(m.capacityHrs ?? DEFAULT_CAPACITY)}" aria-label="Weekly capacity for ${esc(m.name || m.email)}" /></label>` : `<span class="tm-cap-label">${Number(m.capacityHrs ?? DEFAULT_CAPACITY)}h/week</span>`}
          ${owner && m.role !== "owner" ? `<button type="button" class="icon-btn tm-remove" aria-label="Remove ${esc(m.email)}" title="Remove from team">✕</button>` : ""}
        </div>`).join("")
      + pending.map(e => `<div class="team-member" data-invite="${esc(e)}">
          <span class="team-avatar" style="background:var(--bg-surface-3);color:var(--text-secondary)">${esc(initials("", e))}</span>
          <div class="tm-main"><div class="tm-name">${esc(e)}</div><div class="tm-sub">Invited · hasn't signed in yet</div></div>
          ${owner ? `<button type="button" class="icon-btn tm-uninvite" aria-label="Cancel invite for ${esc(e)}" title="Cancel invite">✕</button>` : ""}
        </div>`).join("")
      + `</div>`
      + `<div class="tm-link"><span class="tm-link-url" title="${esc(this.siteLink())}">${esc(this.siteLink().replace(/^https?:\/\//, ""))}</span><button type="button" class="btn tm-copy-link">Copy link</button></div>`
      + (owner ? `<form class="team-add" autocomplete="off"><input class="input" type="email" placeholder="teammate@gmail.com" aria-label="Email to invite" required /><button type="submit" class="btn btn-primary">Invite</button></form>
          <p class="data-note" style="margin-top:8px">🔒 Only you can invite, remove and set the hours. They sign in with Google using this email. Only people you invite can open the team.</p>` : `<p class="data-note">Only the owner can add or remove people.</p>`);
    body.querySelector(".tm-copy-link").addEventListener("click", (ev) => this.copySiteLink(ev.currentTarget));
    if (!owner) return;
    const { updateDoc, arrayUnion, arrayRemove, deleteField } = this.fb;
    body.querySelectorAll(".tm-cap").forEach(inp => inp.addEventListener("change", () => {
      const uid = inp.closest(".team-member").dataset.uid;
      const v = Math.max(0, Math.min(80, Math.round(Number(inp.value) || 0)));
      updateDoc(this.teamRef, { [`members.${uid}.capacityHrs`]: v }).then(() => APP.toast(`Capacity: ${v}h a week`)).catch(e => this.writeError(e));
    }));
    body.querySelectorAll(".tm-remove").forEach(btn => btn.addEventListener("click", () => {
      const uid = btn.closest(".team-member").dataset.uid;
      const m = d.members[uid];
      if (!confirm(`Remove ${m.name || m.email} from the team? They lose access straight away. Their tasks stay.`)) return;
      updateDoc(this.teamRef, { [`members.${uid}`]: deleteField(), invites: arrayRemove(m.email, lower(m.email)) })
        .then(() => APP.toast(`Removed ${m.email}`)).catch(e => this.writeError(e));
    }));
    body.querySelectorAll(".tm-uninvite").forEach(btn => btn.addEventListener("click", () => {
      const e = btn.closest(".team-member").dataset.invite;
      updateDoc(this.teamRef, { invites: arrayRemove(e) }).then(() => APP.toast("Invite cancelled")).catch(er => this.writeError(er));
    }));
    body.querySelector(".team-add").addEventListener("submit", (ev) => {
      ev.preventDefault();
      const inp = ev.target.querySelector("input");
      const email = lower(inp.value);
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { APP.toast("Type a full email address"); return; }
      if (memberEmails.has(email) || (d.invites || []).map(lower).includes(email)) { APP.toast("Already on the team"); return; }
      updateDoc(this.teamRef, { invites: arrayUnion(email) }).then(() => APP.toast(`Invited ${email}: they can sign in now`)).catch(e => this.writeError(e));
      inp.value = "";
    });
  }

  // ---------- Team settings (owner) ----------
  openSettingsModal() { const bd = this.modal("team-settings-modal", "Team settings 🔒"); this.renderSettingsModal(); bd.classList.add("open"); this.loadCost(); }

  // ---------- Running cost (owner): worker/cost.js adds it up ----------
  async loadCost() {
    const was = this.cost;
    if (was && was.busy) return;
    this.cost = { ...was, busy: true, trouble: "" };
    this.drawCost();
    let d = null;
    try { d = await this.videoCall("GET", "", null, "/api/cost"); } catch (_) {}
    this.cost = d && d.months ? { data: d } : { data: was && was.data, trouble: d && d.why === "off" ? "off" : "net" };
    this.drawCost();
  }
  drawCost() {
    const line = $("team-settings-modal") && $("team-settings-modal").querySelector(".cost-line b"), { data, busy, trouble } = this.cost || {}, months = data ? data.months : [];
    if (line) line.textContent = months.length ? `${this.about(this.monthCost(months[months.length - 1]))} this month` : busy ? "…" : "";
    const bd = $("cost-modal");
    if (!bd || !bd.classList.contains("open")) return;
    const body = bd.querySelector(".tm-body"), at = Math.max(0, months.findIndex(x => x.m === this.costMonth)), x = months[at];
    if (!x) {
      body.innerHTML = busy ? `<p class="data-note" role="status">Adding it up…</p>` : `<p class="data-note" role="status">${trouble === "off" ? "The storage isn't set up yet." : "Couldn't load it. Check your internet."}</p>${trouble === "off" ? "" : `<button type="button" class="btn cost-again">Try again</button>`}`;
      const again = body.querySelector(".cost-again");
      if (again) again.addEventListener("click", () => this.loadCost());
      return;
    }
    const name = new Date(x.m + "-15T12:00:00Z").toLocaleDateString("en-GB", { month: "long", ...(x.m.slice(0, 4) === new Date().toISOString().slice(0, 4) ? {} : { year: "numeric" }) });
    const used = x.videos + x.files, last = at === months.length - 1, n = x.recordings, first = data.since.slice(0, 7) === x.m;
    const row = (icon, title, end, sub = "", more = "") => `<div class="cost-row"><span aria-hidden="true">${icon}</span><div class="cost-main"><div class="cost-top"><span>${title}</span>${end}</div>${sub ? `<small>${sub}</small>` : ""}${more}</div></div>`;
    const bill = (url, what) => `<a class="cost-bill" href="${url}" target="_blank" rel="noopener" aria-label="Open the ${what} bill">Open bill ›</a>`;
    body.innerHTML = `<div class="cost-month"><b>${name} · ${this.about(this.monthCost(x), true)}</b><button type="button" class="icon-btn" data-go="-1" aria-label="Month before" ${at ? "" : "disabled"}>‹</button><button type="button" class="icon-btn" data-go="1" aria-label="Next month" ${last ? "disabled" : ""}>›</button></div>`
      + row("✨", "AI steps", `<b>${this.rupees(x.ai)}</b>`, (n ? `${n} ${n === 1 ? "recording" : `recordings · about ${this.rupees((x.ai - (x.voiceAi || 0) - (x.listAi || 0) - (x.refineAi || 0)) / n)} each`}` : "No recordings") + (x.voices ? `<br>${x.voices} ${x.voices === 1 ? "voice task or comment" : "voice tasks and comments"} · about ${this.rupees(x.voiceAi / x.voices)} each` : "") + (x.lists ? `<br>${x.lists} ${x.lists === 1 ? "list" : "lists"} of subtasks · about ${this.rupees(x.listAi / x.lists)} each` : "") + (x.refines ? `<br>${x.refines} ${x.refines === 1 ? "prompt" : "prompts"} for AI · about ${this.rupees(x.refineAi / x.refines)} each` : "") + (first ? `<br>Counted from ${new Date(data.since + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : ""), bill("https://aistudio.google.com/spend", "Google AI"))
      + row("📦", "Storage", `<b>${this.rupees(x.storage)}</b>`, `${used > data.free ? `${this.gb(used)} · the first ${this.gb(data.free)} are free` : `${this.gb(used)} of ${this.gb(data.free)} free`}${last ? "" : " (without what was deleted since)"}`, `<div class="cost-bar" aria-hidden="true">${used ? `<i style="width:${Math.min(100, used / data.free * 100)}%"></i>` : ""}</div><small>Recordings ${this.gb(x.videos)} · Files ${this.gb(x.files)}</small>` + bill("https://dash.cloudflare.com/?to=/:account/billing", "Cloudflare storage"))
      + row("☁", "Website (Cloudflare)", bill("https://dash.cloudflare.com/?to=/:account/billing", "Cloudflare"))
      + row("🔥", "Tasks and sign-in (Firebase)", bill("https://console.firebase.google.com/project/treeflow-teams/usage", "Firebase"))
      + row("🎬", "Vimeo", bill("https://vimeo.com/settings/billing", "Vimeo"), "Your own plan")
      + `<p class="data-note" style="margin-top:12px">Estimates. The real bill is with each company.</p>`;
    body.querySelectorAll("[data-go]").forEach(b => b.addEventListener("click", () => { this.costMonth = months[at + Number(b.dataset.go)].m; this.drawCost(); }));
  }
  openCost() {
    const bd = this.modal("cost-modal", "Running cost 🔒"), months = this.cost && this.cost.data ? this.cost.data.months : [];
    this.costMonth = new Date().toISOString().slice(0, 7);
    if (months.length && !months.some(x => x.m === this.costMonth)) this.costMonth = months[months.length - 1].m;
    bd.classList.add("open");
    if (this.cost && this.cost.trouble) this.loadCost(); else this.drawCost();
  }
  monthCost(x) { return x.ai + x.storage; }
  rupees(v) { return v > 0 && v < 0.01 ? "under ₹0.01" : "₹" + (v < 1 ? (v ? v.toFixed(2) : "0") : v < 10 ? String(Number(v.toFixed(1))) : Math.round(v).toLocaleString("en-IN")); }
  about(v, small) { const t = this.rupees(v); return v < 0.01 ? t : (small ? "about " : "About ") + t; }
  gb(b) { return b >= 1e9 ? `${Number((b / 1e9).toFixed(1))} GB` : b >= 1e6 ? `${Math.round(b / 1e6)} MB` : b ? "under 1 MB" : "0 MB"; }

  renderSettingsModal() {
    const body = $("team-settings-modal").querySelector(".tm-body");
    const s = this.settings();
    const sw = (name, on) => `<span class="switch"><input type="checkbox" data-k="${name}" ${on ? "checked" : ""} /><span></span></span>`;
    const start = s.start || {}, ch = APP.startChoices();
    const pick = (key, label, items, cur) => `<label class="tset-row"><span class="tset-label">${label}</span><select class="select tset-select" data-start="${key}">${items.map(o => `<option value="${esc(o.id)}" ${o.id === cur ? "selected" : ""}>${esc(o.name)}</option>`).join("")}</select></label>`;
    const has = (list, id, other) => (list.some(o => o.id === id) ? id : other);
    body.innerHTML = `<button type="button" class="tset-row cost-line"><span class="tset-label">💰 Running cost${APP.ownTag("Running cost")}</span><b></b><span aria-hidden="true">›</span></button>
      <div class="tset-section">When someone opens TreeFlow</div>`
      + pick("view", "Sub view", ch.views, has(ch.views, start.view, ch.fallbackView))
      + pick("prioFilter", "Priority shows", [{ id: "", name: "All" }, ...ch.filters], has(ch.filters, start.prioFilter, ""))
      + pick("prioSort", "Priority sort", ch.sorts, has(ch.sorts, start.prioSort, "manual"))
      + `<p class="data-note" style="margin-top:8px">Everyone starts here when they refresh, open the app after 30 minutes, or come back after 4 hours with it left open. Each person starts on their own tasks.</p>
      <div class="tset-section">Preferences</div>
      <p class="data-note">Your choice is everyone's starting point. Lock it to make it the same for the whole team.</p>`
      + PREFS.map(p => `<div class="tset-row"><div class="tset-label">${esc(p.label)}</div>
          <label class="tset-lock"><input type="checkbox" data-lock="${p.key}" ${s.locks && s.locks[p.key] ? "checked" : ""} /> 🔒 Lock</label>
          ${sw("prefs." + p.key, s.prefs && p.key in s.prefs ? s.prefs[p.key] : p.def)}</div>`).join("")
      + `<div class="tset-section">Permissions</div>`
      + PERMS.map(p => `<div class="tset-row"><div class="tset-label">${esc(p.label)}${p.sub ? `<small>${esc(p.sub)}</small>` : ""}</div>${sw("perms." + p.key, s.perms && p.key in s.perms ? s.perms[p.key] : p.def)}</div>`).join("")
      + `<p class="data-note" style="margin-top:12px">Changes apply to everyone within a second or two. Firebase also enforces them, except Do it now, Overall hours, the total of all days, the Team tab and Goals, which are only hidden from view.</p>`;
    body.querySelector(".cost-line").addEventListener("click", () => this.openCost());
    this.drawCost();
    const { updateDoc } = this.fb;
    body.querySelectorAll("select[data-start]").forEach(sel => sel.addEventListener("change", () => {
      updateDoc(this.teamRef, { ["settings.start." + sel.dataset.start]: sel.value })
        .then(() => APP.toast("Saved for the whole team")).catch(e => this.writeError(e));
    }));
    body.querySelectorAll("input[data-k]").forEach(inp => inp.addEventListener("change", () => {
      updateDoc(this.teamRef, { ["settings." + inp.dataset.k]: inp.checked }).catch(e => this.writeError(e));
    }));
    body.querySelectorAll("input[data-lock]").forEach(inp => inp.addEventListener("change", () => {
      updateDoc(this.teamRef, { ["settings.locks." + inp.dataset.lock]: inp.checked })
        .then(() => APP.toast(inp.checked ? "Locked for the whole team" : "Unlocked: each person can choose"))
        .catch(e => this.writeError(e));
    }));
  }
}

function closeMore() {
  const menu = document.getElementById("more-menu");
  const btn = document.getElementById("btn-more");
  if (menu) menu.classList.remove("open");
  if (btn) btn.setAttribute("aria-expanded", "false");
}

if (APP && APP.teamMode) start();
