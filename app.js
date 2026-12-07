const $ = id => document.getElementById(id);
const DEFAULT_API_URL = "https://script.google.com/macros/s/AKfycbzxBusp7LFlJZCDE_Ohb7Qgf2ADPyvEZ0Sids8PdEx3i4G4sqRSYy8EAHso9Exswt2htA/exec";
const ADMIN_PASSCODE = localStorage.getItem("qbp_admin_pass") || "admin123";

const S = {
  api: (localStorage.getItem("qbp_api") || DEFAULT_API_URL).trim(),
  isAdmin: sessionStorage.getItem("qbp_is_admin") === "1",
  classes: [], subjects: [], chapters: [], boards: [],
  questions: [], pendingQuestions: [], leaderboard: [], adminLoginLogs: [],
  bankPickedIds: new Set(),
  paperQuestions: [],
  tab: "classes",
  mock: { candidateName: "", chapterLabel: "", questions: [], answers: {}, secondsLeft: 0, timerId: null }
};

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clsName = id => S.classes.find(x => String(x.id) === String(id))?.name || "";
const subjName = id => S.subjects.find(x => String(x.id) === String(id))?.name || "";
const chapName = id => S.chapters.find(x => String(x.id) === String(id))?.name || "";

function formatSerialNum(num, style) {
  if (style === "bn") return String(num).replace(/\d/g, d => BN_DIGITS[Number(d)]);
  return String(num);
}

function getOptLabel(idx, style) {
  if (style === "bn") return `(${["ক", "খ", "গ", "ঘ"][idx] || String.fromCharCode(65 + idx)})`;
  return `(${String.fromCharCode(97 + idx)})`;
}

let toastTimer = null;
function msg(t) {
  const x = $("toast");
  if (!x) return;
  x.textContent = t;
  x.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => x.classList.remove("show"), 3500);
}

function setLoading(on) {
  $("globalLoader").classList.toggle("hidden", !on);
}

function renderMath(el = document.body) {
  if (window.renderMathInElement) {
    try {
      window.renderMathInElement(el, {
        delimiters: [
          { left: "$$", right: "$$", display: true },
          { left: "$", right: "$", display: false }
        ],
        throwOnError: false
      });
    } catch (_) {}
  }
}

function saveLocalState() {
  try {
    localStorage.setItem("qbp_pending_questions", JSON.stringify(S.pendingQuestions));
    localStorage.setItem("qbp_leaderboard", JSON.stringify(S.leaderboard));
    localStorage.setItem("qbp_admin_login_logs", JSON.stringify(S.adminLoginLogs));
  } catch (_) {}
}

function loadLocalState() {
  try {
    const p = JSON.parse(localStorage.getItem("qbp_pending_questions") || "[]");
    const l = JSON.parse(localStorage.getItem("qbp_leaderboard") || "[]");
    const logs = JSON.parse(localStorage.getItem("qbp_admin_login_logs") || "[]");
    if (Array.isArray(p) && p.length) S.pendingQuestions = p;
    if (Array.isArray(l) && l.length) S.leaderboard = l;
    if (Array.isArray(logs) && logs.length) S.adminLoginLogs = logs;
  } catch (_) {}
}

function jsonpRequest(action, data = {}, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const cleanUrl = String(S.api || "").trim();
    if (!cleanUrl) return reject(new Error("ডাটাবেজ URL সেট করা নেই।"));
    const cb = "qbp_" + Date.now() + "_" + Math.floor(Math.random() * 999999);
    const script = document.createElement("script");
    const payload = encodeURIComponent(JSON.stringify({ action, ...data }));
    const timer = setTimeout(() => { clean(); reject(new Error("Timeout")); }, timeoutMs);

    function clean() {
      clearTimeout(timer);
      delete window[cb];
      if (script.parentNode) script.remove();
    }

    window[cb] = r => {
      clean();
      r && (r.ok || r.success) ? resolve(r) : reject(new Error(r?.error || "API error"));
    };
    script.onerror = () => { clean(); reject(new Error("API connection failed")); };
    const sep = cleanUrl.includes("?") ? "&" : "?";
    script.src = `${cleanUrl}${sep}payload=${payload}&callback=${cb}`;
    document.body.appendChild(script);
  });
}

async function api(action, data = {}, opts = {}) {
  if (opts.showLoader) setLoading(true);
  try {
    return await jsonpRequest(action, data);
  } finally {
    if (opts.showLoader) setLoading(false);
  }
}

/* Admin Login & Database Log */
async function recordAdminLoginToDB(status) {
  const logEntry = {
    id: "log_" + Date.now(),
    event: "Admin Panel Login",
    status,
    time: new Date().toLocaleString("bn-BD")
  };
  S.adminLoginLogs.unshift(logEntry);
  S.adminLoginLogs = S.adminLoginLogs.slice(0, 50);
  saveLocalState();

  if (S.api) {
    try {
      await api("saveAdminLog", { log: logEntry });
    } catch (_) {}
  }
}

function applyAdminState() {
  const logged = S.isAdmin;
  $("adminNavSection").classList.toggle("hidden", !logged);
  $("adminBadge").textContent = logged ? "🔓 Admin Panel" : "🔒 Public";
  $("adminBadge").classList.toggle("ok", logged);
  $("sidebarAdminBtn").textContent = logged ? "🔒 অ্যাডমিন লগআউট" : "🔐 অ্যাডমিন লগইন";
  $("topAdminToggleBtn").textContent = logged ? "🔒 লগআউট" : "🔐 অ্যাডমিন লগইন";
  $("sidePendingCount").textContent = S.pendingQuestions.length;

  renderPendingQueue();
  renderAdminLogs();
  renderBank();
}

function openAdminLoginModal() {
  if (S.isAdmin) {
    logoutAdmin();
    return;
  }
  $("adminPassInput").value = "";
  $("adminLoginModal").classList.remove("hidden");
  $("adminPassInput").focus();
}

function logoutAdmin() {
  S.isAdmin = false;
  sessionStorage.removeItem("qbp_is_admin");
  const activeView = document.querySelector(".view.active")?.id || "";
  if (["view-pending", "view-setup", "view-settings"].includes(activeView)) {
    nav("dashboard");
  }
  applyAdminState();
  msg("অ্যাডমিন লগআউট সম্পন্ন হয়েছে।");
}

$("sidebarAdminBtn").onclick = openAdminLoginModal;
$("topAdminToggleBtn").onclick = openAdminLoginModal;
$("closeAdminLogin").onclick = $("cancelAdminLogin").onclick = () => $("adminLoginModal").classList.add("hidden");

$("adminLoginForm").onsubmit = async e => {
  e.preventDefault();
  const pw = $("adminPassInput").value.trim();
  if (pw === ADMIN_PASSCODE) {
    S.isAdmin = true;
    sessionStorage.setItem("qbp_is_admin", "1");
    $("adminLoginModal").classList.add("hidden");
    await recordAdminLoginToDB("Success");
    applyAdminState();
    msg("অ্যাডমিন লগইন সফল! লগ ডাটাবেজে সংরক্ষিত হয়েছে।");
  } else {
    await recordAdminLoginToDB("Failed Attempt");
    msg("ভুল পাসওয়ার্ড! (ডিফল্ট: admin123)");
  }
};

/* Navigation */
function nav(v) {
  const adminOnlyViews = ["pending", "setup", "settings"];
  if (adminOnlyViews.includes(v) && !S.isAdmin) {
    openAdminLoginModal();
    return;
  }
  document.querySelectorAll(".view").forEach(x => x.classList.remove("active"));
  $("view-" + v).classList.add("active");
  document.querySelectorAll(".nav").forEach(x => x.classList.toggle("active", x.dataset.view === v));

  const titles = {
    dashboard: "হোম",
    bank: "প্রশ্নব্যাংক",
    mocktest: "মডেল টেস্ট দিন",
    entry: "প্রশ্ন যুক্ত করুন",
    paper: "প্রশ্ন বানান",
    pending: "পেন্ডিং অনুমোদন",
    setup: "একাডেমিক সেটআপ",
    settings: "ডাটাবেজ ও লগ"
  };
  $("crumb").textContent = titles[v] || v;
  $("sidebar").classList.remove("open");
}

document.querySelectorAll("[data-view]").forEach(x => (x.onclick = () => nav(x.dataset.view)));
document.querySelectorAll("[data-goto]").forEach(x => (x.onclick = () => nav(x.dataset.goto)));
$("menu").onclick = () => $("sidebar").classList.toggle("open");
$("refreshBtn").onclick = () => refresh();

async function refresh() {
  loadLocalState();
  if (!S.api) {
    $("sideStatus").textContent = "সংযুক্ত নয়";
    renderAll();
    return;
  }
  try {
    const r = await api("bootstrap", {}, { showLoader: S.questions.length === 0 });
    Object.assign(S, r.data);
    loadLocalState();
    $("sideStatus").textContent = "সংযুক্ত";
    $("sideStatus").classList.add("ok");
    $("connectMsg").textContent = `সংযুক্ত • ${S.questions.length}টি প্রশ্ন লোড হয়েছে।`;
  } catch (e) {
    $("sideStatus").textContent = "সংযোগ ব্যর্থ";
    $("connectMsg").textContent = e.message;
  }
  renderAll();
}

function renderAll() {
  $("sideCounts").textContent = `${S.questions.length} প্রশ্ন • ${S.leaderboard.length} স্কোর`;
  $("dashQCountBadge").textContent = `${S.questions.length} প্রশ্ন`;
  renderAutoScrollRecentQuestions();
  renderDashboardLeaderboard();
  renderFilters();
  renderBank();
  renderMockSelectors();
  renderLeaderboard();
  renderEntrySelectors();
  renderPaperSubjectSelect();
  renderPendingQueue();
  renderSetup();
  renderAdminLogs();
  applyAdminState();
}

/* 1. AUTO-SCROLLING RECENT QUESTIONS (TOP TO BOTTOM) */
function renderAutoScrollRecentQuestions() {
  const track = $("autoScrollTrack");
  if (!track) return;
  const recent = S.questions.slice(-8).reverse();
  if (!recent.length) {
    track.innerHTML = `<div class="empty">এখনো কোনো প্রশ্ন যুক্ত করা হয়নি।</div>`;
    return;
  }
  const itemsHtml = recent.map((q, idx) => `
    <div class="scroll-q-item">
      <b>${formatSerialNum(idx + 1, "bn")}. ${esc(q.text).slice(0, 120)}</b>
      <small>${esc(q.type || "MCQ")} ${subjName(q.subjectId) ? "• " + esc(subjName(q.subjectId)) : ""} ${chapName(q.chapterId) ? "• " + esc(chapName(q.chapterId)) : ""}</small>
    </div>
  `).join("");
  // Duplicate for seamless continuous top-to-bottom scroll
  track.innerHTML = itemsHtml + itemsHtml;
  renderMath(track);
}

function renderDashboardLeaderboard() {
  const box = $("dashLeaderboardList");
  if (!box) return;
  const top = [...S.leaderboard].sort((a, b) => b.pct - a.pct || b.score - a.score).slice(0, 6);
  if (!top.length) {
    box.innerHTML = `<div class="empty">এখনো কেউ মডেল টেস্ট সম্পন্ন করেনি।</div>`;
    return;
  }
  box.innerHTML = top.map((row, idx) => `
    <div class="recent-item">
      <div><b>#${formatSerialNum(idx + 1, "bn")} ${esc(row.name)}</b><small>${esc(row.scope)} • ${esc(row.date)}</small></div>
      <span class="badge">${row.score}/${row.total} (${row.pct}%)</span>
    </div>
  `).join("");
}

/* 2. PUBLIC QUESTION BANK (CARDS WITH OPTIONS + SMART FILTER & SELECTION) */
function renderFilters() {
  const fill = (el, list, lbl) => {
    const v = el.value;
    el.innerHTML = `<option value="">${lbl}</option>` + list.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
    el.value = v;
  };
  fill($("fClass"), S.classes, "সব শ্রেণি");
  fill($("fSubject"), S.subjects, "সব বিষয়");
  fill($("fChapter"), S.chapters, "সব অধ্যায়");

  const bCur = $("fBoard").value;
  $("fBoard").innerHTML = `<option value="">সব বোর্ড</option>` + S.boards.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join("");
  $("fBoard").value = bCur;
}

function getFilteredBankQuestions() {
  const kw = $("search").value.toLowerCase().trim();
  const cls = $("fClass").value, sub = $("fSubject").value, chap = $("fChapter").value;
  const type = $("fType").value, brd = $("fBoard").value, yr = $("fYear").value.trim(), diff = $("fDifficulty").value;

  return S.questions.filter(q => {
    const optTxt = Array.isArray(q.options) ? q.options.map(o => o.text).join(" ") : "";
    const hay = [q.text, optTxt, q.board, q.year, q.tags, clsName(q.classId), subjName(q.subjectId), chapName(q.chapterId)].join(" ").toLowerCase();
    return (!kw || hay.includes(kw)) &&
      (!cls || String(q.classId) === String(cls)) &&
      (!sub || String(q.subjectId) === String(sub)) &&
      (!chap || String(q.chapterId) === String(chap)) &&
      (!type || q.type === type) &&
      (!brd || String(q.board || "").toLowerCase() === brd.toLowerCase()) &&
      (!yr || String(q.year || "") === yr) &&
      (!diff || q.difficulty === diff);
  });
}

function renderBank() {
  const rows = getFilteredBankQuestions();
  $("questionCount").textContent = `${rows.length} টি প্রশ্ন পাওয়া গেছে`;
  $("bankEmpty").classList.toggle("hidden", rows.length > 0);
  $("bankPickedCount").textContent = S.bankPickedIds.size;

  $("bankCardsGrid").innerHTML = rows.map((q, idx) => {
    const picked = S.bankPickedIds.has(String(q.id));
    const optsHtml = Array.isArray(q.options) && q.options.length
      ? `<div class="bank-q-opts">${q.options.map((o, i) => `<div class="bank-opt-chip"><b>${getOptLabel(i, "bn")}</b> ${esc(o.text)}</div>`).join("")}</div>`
      : "";
    const delBtn = S.isAdmin
      ? `<button type="button" class="actionbtn danger-btn" onclick="event.stopPropagation();adminDeleteQuestion('${q.id}')">ডিলিট</button>`
      : "";

    return `<div class="bank-q-card ${picked ? "picked" : ""}" onclick="toggleBankPick('${q.id}')">
      <div class="bank-q-top">
        <label class="inline-chk" onclick="event.stopPropagation()">
          <input type="checkbox" ${picked ? "checked" : ""} onchange="toggleBankPick('${q.id}')">
          <span class="badge">${esc(q.type || "MCQ")}</span>
        </label>
        <div class="rowgap">
          <small class="muted">#${formatSerialNum(idx + 1, "bn")}</small>
          ${delBtn}
        </div>
      </div>
      <div class="bank-q-title">${esc(q.text).replace(/\n/g, "<br>")}</div>
      ${optsHtml}
      <div class="bank-q-foot">
        ${[clsName(q.classId), subjName(q.subjectId), chapName(q.chapterId), q.board, q.year].filter(Boolean).map(esc).join(" • ") || "সাধারণ প্রশ্ন"}
      </div>
    </div>`;
  }).join("");
  renderMath($("bankCardsGrid"));
}

window.toggleBankPick = id => {
  const key = String(id);
  if (S.bankPickedIds.has(key)) S.bankPickedIds.delete(key);
  else S.bankPickedIds.add(key);
  renderBank();
};

$("selectFilteredBankAll").onchange = e => {
  const rows = getFilteredBankQuestions();
  if (e.target.checked) rows.forEach(q => S.bankPickedIds.add(String(q.id)));
  else rows.forEach(q => S.bankPickedIds.delete(String(q.id)));
  renderBank();
};

$("clearBankSelectionBtn").onclick = () => {
  S.bankPickedIds.clear();
  $("selectFilteredBankAll").checked = false;
  renderBank();
};

$("addBankSelectedToFinalPaperBtn").onclick = () => {
  if (!S.bankPickedIds.size) return msg("আগে প্রশ্নব্যাংক থেকে অন্তত ১টি প্রশ্ন সিলেক্ট করুন।");
  const pickedList = [...S.bankPickedIds]
    .map(id => S.questions.find(q => String(q.id) === String(id)))
    .filter(Boolean)
    .map(q => ({ ...q, section: q.type || "MCQ" }));

  S.paperQuestions = pickedList;
  nav("paper");
  renderPaper();
  msg(`${pickedList.length}টি প্রশ্ন ফাইনাল প্রশ্নপত্রে যুক্ত হয়েছে!`);
};

["search", "fClass", "fSubject", "fChapter", "fType", "fBoard", "fYear", "fDifficulty"].forEach(id => {
  $(id).addEventListener(id === "search" || id === "fYear" ? "input" : "change", renderBank);
});

$("resetFiltersBtn").onclick = () => {
  ["search", "fClass", "fSubject", "fChapter", "fType", "fBoard", "fYear", "fDifficulty"].forEach(id => ($(id).value = ""));
  renderBank();
};

window.adminDeleteQuestion = async id => {
  if (!S.isAdmin) return;
  if (!confirm("এই প্রশ্নটি ডিলিট করতে চান?")) return;
  if (S.api) {
    try { await api("deleteQuestion", { id }); } catch (_) {}
  }
  S.questions = S.questions.filter(q => String(q.id) !== String(id));
  S.bankPickedIds.delete(String(id));
  renderAll();
  msg("প্রশ্নটি ডিলিট হয়েছে।");
};

/* 3. MODEL TEST (BOLD LARGE MIDDLE QUESTION + COMPACT OPTIONS + EXPLANATION) */
function renderMockSelectors() {
  const fill = (el, list, lbl) => {
    const v = el.value;
    el.innerHTML = `<option value="">${lbl}</option>` + list.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
    el.value = v;
  };
  fill($("mtClass"), S.classes, "সব শ্রেণি");
  fill($("mtSubject"), S.subjects, "সব বিষয়");
  fill($("mtChapter"), S.chapters, "সব অধ্যায়");
}

$("mtSubject").onchange = () => {
  const sid = $("mtSubject").value;
  const chaps = S.chapters.filter(c => !sid || String(c.subjectId) === String(sid));
  $("mtChapter").innerHTML = `<option value="">সব অধ্যায়</option>` + chaps.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
};

function formatClock(sec) {
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${formatSerialNum(String(m).padStart(2, "0"), "bn")}:${formatSerialNum(String(s).padStart(2, "0"), "bn")}`;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

$("startMockTestBtn").onclick = () => {
  const name = ($("mtCandidateName").value || "").trim();
  if (!name) return msg("মডেল টেস্ট শুরু করার আগে আপনার নাম লিখুন।");

  const cls = $("mtClass").value, sub = $("mtSubject").value, chap = $("mtChapter").value;
  const count = Math.max(1, Number($("mtCount").value) || 10);
  const mins = Math.max(1, Number($("mtMinutes").value) || 10);

  let pool = S.questions.filter(q =>
    Array.isArray(q.options) && q.options.length > 0 &&
    (!cls || String(q.classId) === String(cls)) &&
    (!sub || String(q.subjectId) === String(sub)) &&
    (!chap || String(q.chapterId) === String(chap))
  );
  if (!pool.length) pool = S.questions.filter(q => Array.isArray(q.options) && q.options.length > 0);
  if (!pool.length) return msg("অপশনসহ কোনো প্রশ্ন পাওয়া যায়নি।");

  const picked = shuffle(pool).slice(0, Math.min(count, pool.length));
  S.mock = {
    candidateName: name,
    chapterLabel: chap ? chapName(chap) : (sub ? subjName(sub) : "সব অধ্যায়"),
    questions: picked,
    answers: {},
    secondsLeft: mins * 60,
    timerId: null
  };

  $("mockConfigCard").classList.add("hidden");
  $("mockResultCard").classList.add("hidden");
  $("mockExamArena").classList.remove("hidden");
  $("mockExamTitle").textContent = `মডেল টেস্ট — ${S.mock.chapterLabel}`;
  $("mockExamMeta").textContent = `পরীক্ষার্থী: ${name} • মোট প্রশ্ন: ${formatSerialNum(picked.length, "bn")}টি`;

  renderMockArena();
  if (S.mock.timerId) clearInterval(S.mock.timerId);
  $("mockTimerBadge").textContent = `⏳ ${formatClock(S.mock.secondsLeft)}`;
  S.mock.timerId = setInterval(() => {
    S.mock.secondsLeft--;
    if (S.mock.secondsLeft <= 0) {
      $("mockTimerBadge").textContent = "⏳ ০০:০০";
      submitMockExam(true);
    } else {
      $("mockTimerBadge").textContent = `⏳ ${formatClock(S.mock.secondsLeft)}`;
    }
  }, 1000);
};

function renderMockArena() {
  $("mockQuestionsList").innerHTML = S.mock.questions.map((q, qIdx) => {
    const chosen = S.mock.answers[qIdx];
    return `<div class="modern-q-card">
      <div class="mock-q-top">
        <span class="mock-q-num">প্রশ্ন ${formatSerialNum(qIdx + 1, "bn")}</span>
        <span class="badge">${esc(chapName(q.chapterId) || "MCQ")}</span>
      </div>
      <div class="mock-q-stem-middle">${esc(q.text).replace(/\n/g, "<br>")}</div>
      <div class="mock-opts-compact-grid">
        ${q.options.map((opt, oIdx) => `
          <button type="button" class="mock-opt-compact-btn ${chosen === oIdx ? "selected" : ""}" onclick="selectMockOption(${qIdx}, ${oIdx})">
            <b>${getOptLabel(oIdx, "bn")}</b> <span>${esc(opt.text)}</span>
          </button>
        `).join("")}
      </div>
    </div>`;
  }).join("");
  renderMath($("mockQuestionsList"));
}

window.selectMockOption = (qIdx, oIdx) => {
  S.mock.answers[qIdx] = oIdx;
  renderMockArena();
};

function submitMockExam(auto = false) {
  if (S.mock.timerId) { clearInterval(S.mock.timerId); S.mock.timerId = null; }
  let correct = 0;

  const reviewHtml = S.mock.questions.map((q, qIdx) => {
    const pick = S.mock.answers[qIdx];
    const rightIdx = q.options.findIndex(o => Boolean(o.correct));
    const effectiveRight = rightIdx >= 0 ? rightIdx : 0;
    const isRight = pick === effectiveRight;
    if (isRight) correct++;

    const statusBadge = pick === undefined
      ? `<span class="badge" style="background:#fef3c7;color:#92400e">উত্তর দেওয়া হয়নি</span>`
      : isRight
        ? `<span class="badge" style="background:#dcfce7;color:#166534">সঠিক উত্তর ✓</span>`
        : `<span class="badge" style="background:#fee2e2;color:#991b1b">ভুল উত্তর ✕</span>`;

    const expText = q.explanation && String(q.explanation).trim()
      ? esc(q.explanation)
      : `সঠিক উত্তর হলো <b>${getOptLabel(effectiveRight, "bn")} ${esc(q.options[effectiveRight]?.text || "")}</b>।`;

    return `<div class="modern-q-card">
      <div class="mock-q-top">
        <span class="mock-q-num">প্রশ্ন ${formatSerialNum(qIdx + 1, "bn")}</span>
        ${statusBadge}
      </div>
      <div class="mock-q-stem-middle">${esc(q.text).replace(/\n/g, "<br>")}</div>
      <div class="mock-opts-compact-grid">
        ${q.options.map((opt, oIdx) => {
          let cls = "mock-opt-compact-btn";
          if (oIdx === effectiveRight) cls += " correct";
          else if (pick === oIdx && oIdx !== effectiveRight) cls += " wrong";
          return `<div class="${cls}"><b>${getOptLabel(oIdx, "bn")}</b> <span>${esc(opt.text)}</span></div>`;
        }).join("")}
      </div>
      <div class="iconic-explain-box">
        <div class="iconic-explain-icon">💡</div>
        <div class="iconic-explain-content">
          <b>ব্যাখ্যা ও বিশ্লেষণ</b>
          <div>${expText}</div>
        </div>
      </div>
    </div>`;
  }).join("");

  const total = S.mock.questions.length;
  const pct = total ? Math.round((correct / total) * 100) : 0;
  S.leaderboard.unshift({
    name: S.mock.candidateName,
    scope: S.mock.chapterLabel,
    score: correct,
    total,
    pct,
    date: new Date().toLocaleString("bn-BD")
  });
  S.leaderboard = S.leaderboard.slice(0, 50);
  saveLocalState();
  renderLeaderboard();
  renderDashboardLeaderboard();

  $("mockExamArena").classList.add("hidden");
  $("mockResultCard").classList.remove("hidden");
  $("mockScoreSummary").innerHTML = `${auto ? "সময় শেষ হওয়ায় সাবমিট হয়েছে। " : ""}পরীক্ষার্থী: <b>${esc(S.mock.candidateName)}</b> • স্কোর: <b>${formatSerialNum(correct, "bn")}/${formatSerialNum(total, "bn")} (${formatSerialNum(pct, "bn")}%)</b>`;
  $("mockReviewList").innerHTML = reviewHtml;
  renderMath($("mockReviewList"));
}

function renderLeaderboard() {
  const body = $("leaderboardBody");
  if (!body) return;
  const sorted = [...S.leaderboard].sort((a, b) => b.pct - a.pct || b.score - a.score);
  if (!sorted.length) {
    body.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#64748b">এখনো কোনো লিডারবোর্ড রেকর্ড নেই।</td></tr>`;
    return;
  }
  body.innerHTML = sorted.map((r, i) => `<tr>
    <td><b>#${formatSerialNum(i + 1, "bn")}</b></td>
    <td><b>${esc(r.name)}</b></td>
    <td>${esc(r.scope)}</td>
    <td><b>${formatSerialNum(r.score, "bn")} / ${formatSerialNum(r.total, "bn")}</b></td>
    <td><span class="badge">${formatSerialNum(r.pct, "bn")}%</span></td>
    <td><small>${esc(r.date)}</small></td>
  </tr>`).join("");
}

$("submitMockTestBtn").onclick = () => submitMockExam(false);
$("resetMockTestBtn").onclick = () => {
  if (S.mock.timerId) clearInterval(S.mock.timerId);
  $("mockExamArena").classList.add("hidden");
  $("mockConfigCard").classList.remove("hidden");
};
$("retakeMockBtn").onclick = () => {
  $("mockResultCard").classList.add("hidden");
  $("mockConfigCard").classList.remove("hidden");
};

/* 4. PUBLIC ADD QUESTION -> PENDING QUEUE */
function renderEntrySelectors() {
  $("pubClass").innerHTML = `<option value="">নির্বাচন করুন</option>` + S.classes.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  $("pubSubject").innerHTML = `<option value="">নির্বাচন করুন</option>` + S.subjects.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
  $("pubChapter").innerHTML = `<option value="">নির্বাচন করুন</option>` + S.chapters.map(ch => `<option value="${ch.id}">${esc(ch.name)}</option>`).join("");
}

$("pubQType").onchange = e => {
  const val = e.target.value;
  $("pubMcqBox").classList.toggle("hidden", val !== "MCQ");
  $("pubCqBox").classList.toggle("hidden", val !== "CQ");
};

$("publicQuestionForm").onsubmit = e => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.currentTarget).entries());
  const rightIdx = Number(raw.correctOpt ?? 0);
  const options = [0, 1, 2, 3]
    .map(i => ({ text: String(raw["opt_" + i] || "").trim(), correct: i === rightIdx }))
    .filter(o => o.text);
  const subQuestions = ["a", "b", "c", "d"]
    .map((l, idx) => ({ label: ["ক", "খ", "গ", "ঘ"][idx], text: String(raw["cq_" + l] || "").trim(), marks: idx + 1 }))
    .filter(sq => sq.text);

  S.pendingQuestions.push({
    id: "pend_" + Date.now(),
    type: raw.type,
    classId: raw.classId,
    subjectId: raw.subjectId,
    chapterId: raw.chapterId,
    board: raw.board,
    year: raw.year,
    text: String(raw.text || "").trim(),
    explanation: String(raw.explanation || "").trim(),
    options,
    subQuestions
  });
  saveLocalState();
  applyAdminState();
  e.currentTarget.reset();
  msg("প্রশ্নটি অনুমোদনের অপেক্ষায় জমা হয়েছে!");
};

/* 5. PAPER GENERATOR & FIXED WORD (.doc) + PDF EXPORT */
function renderPaperSubjectSelect() {
  const v = $("pSubject").value;
  $("pSubject").innerHTML = `<option value="">সব বিষয়</option>` + S.subjects.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
  $("pSubject").value = v;
}

$("generate").onclick = () => {
  const subId = $("pSubject").value;
  const mcqCnt = Number($("pMcqTarget").value) || 0;
  const cqCnt = Number($("pCqTarget").value) || 0;
  const pool = S.questions.filter(q => !subId || String(q.subjectId) === String(subId));

  const pickedMcq = shuffle(pool.filter(q => q.type !== "CQ")).slice(0, mcqCnt).map(q => ({ ...q, section: "MCQ" }));
  const pickedCq = shuffle(pool.filter(q => q.type === "CQ")).slice(0, cqCnt).map(q => ({ ...q, section: "CQ" }));
  S.paperQuestions = [...pickedMcq, ...pickedCq];
  if (!S.paperQuestions.length) return msg("নির্বাচিত শর্তে কোনো প্রশ্ন পাওয়া যায়নি।");
  renderPaper();
};

function renderPaper() {
  $("paperItemCountBadge").textContent = `${formatSerialNum(S.paperQuestions.length, "bn")} প্রশ্ন`;
  const preview = $("paperPreview");
  const serialStyle = $("optSerialStyle").value;
  const optLayout = $("optLayoutMode").value;
  const col = Number($("paperColumns").value) || 2;
  const fontSize = $("paperFontSize").value || "12";
  const pageSize = $("paperSize").value.toLowerCase();

  preview.className = `paperpreview ${pageSize}`;

  let bodyHtml = "";
  let lastSec = "";
  S.paperQuestions.forEach((q, idx) => {
    if (q.section !== lastSec) {
      lastSec = q.section;
      bodyHtml += `<div class="sectionhead" contenteditable="true">${lastSec === "CQ" ? "সৃজনশীল প্রশ্ন (CQ)" : "বহুনির্বাচনী প্রশ্ন (MCQ)"}</div>`;
    }
    const optsHtml = Array.isArray(q.options) && q.options.length
      ? `<div class="opts ${optLayout === "stacked" ? "stacked" : ""}">${q.options.map((o, j) => `<div><b>${getOptLabel(j, serialStyle)}</b> ${esc(o.text)}</div>`).join("")}</div>`
      : "";
    const subsHtml = Array.isArray(q.subQuestions) && q.subQuestions.length
      ? `<div class="subqs">${q.subQuestions.map(s => `<div><b>(${esc(s.label)})</b> ${esc(s.text)}</div>`).join("")}</div>`
      : "";

    bodyHtml += `<div class="qblock">
      <div><b>${formatSerialNum(idx + 1, serialStyle)}.</b> <span contenteditable="true" onblur="syncPaperQ(${idx}, this)">${esc(q.text).replace(/\n/g, "<br>")}</span></div>
      ${optsHtml}
      ${subsHtml}
    </div>`;
  });

  preview.innerHTML = `
    <div class="paperhead">
      <h2 contenteditable="true" id="docInstTitle">${esc($("pInstitution").value)}</h2>
      <h3 contenteditable="true" id="docExamTitle">${esc($("pExam").value)} — ${esc(formatSerialNum($("pExamYear").value, "bn"))}</h3>
      <div class="paper-meta-row" contenteditable="true">
        <span>বিষয়: ${esc(subjName($("pSubject").value) || "সাধারণ")}</span>
        <span>সময়: ${esc($("pTime").value)}</span>
        <span>পূর্ণমান: ${esc(formatSerialNum($("pMarks").value, "bn"))}</span>
      </div>
      <div class="paper-inst" contenteditable="true" id="docNote">${esc($("pInstructions").value)}</div>
    </div>
    <div class="paperbody" style="column-count:${col};font-size:${fontSize}pt">${bodyHtml}</div>
  `;
  renderMath(preview);
}

window.syncPaperQ = (idx, el) => {
  if (S.paperQuestions[idx]) S.paperQuestions[idx].text = el.innerText.trim();
};

["paperColumns", "optSerialStyle", "optLayoutMode", "paperSize", "paperFontSize", "pInstitution", "pExam", "pExamYear", "pTime", "pMarks", "pInstructions", "pSubject"].forEach(id => {
  $(id).addEventListener(id.startsWith("p") && id !== "pSubject" ? "input" : "change", () => {
    if (S.paperQuestions.length) renderPaper();
  });
});

/* Word (.doc) Export with Complete Question & Option Data */
$("downloadDocxBtn").onclick = () => {
  if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্রে প্রশ্ন যুক্ত করুন বা তৈরি করুন।");
  const serialStyle = $("optSerialStyle").value;
  const col = Number($("paperColumns").value) || 2;
  const fontSize = $("paperFontSize").value || "12";
  const inst = $("docInstTitle")?.innerText.trim() || $("pInstitution").value;
  const exam = $("docExamTitle")?.innerText.trim() || $("pExam").value;
  const note = $("docNote")?.innerText.trim() || $("pInstructions").value;

  const itemsHtml = S.paperQuestions.map((q, i) => {
    const qNum = formatSerialNum(i + 1, serialStyle);
    const opts = Array.isArray(q.options) && q.options.length
      ? `<table style="width:100%;border-collapse:collapse;margin-top:4pt;margin-left:10pt;">
          <tr>
            <td style="width:50%;padding:2pt 4pt;"><b>${esc(getOptLabel(0, serialStyle))}</b> ${esc(q.options[0]?.text || "")}</td>
            <td style="width:50%;padding:2pt 4pt;"><b>${esc(getOptLabel(1, serialStyle))}</b> ${esc(q.options[1]?.text || "")}</td>
          </tr>
          <tr>
            <td style="width:50%;padding:2pt 4pt;"><b>${esc(getOptLabel(2, serialStyle))}</b> ${esc(q.options[2]?.text || "")}</td>
            <td style="width:50%;padding:2pt 4pt;"><b>${esc(getOptLabel(3, serialStyle))}</b> ${esc(q.options[3]?.text || "")}</td>
          </tr>
        </table>`
      : "";
    const subs = Array.isArray(q.subQuestions) && q.subQuestions.length
      ? `<div style="margin-left:12pt;margin-top:3pt;">${q.subQuestions.map(s => `<div><b>(${esc(s.label)})</b> ${esc(s.text)}</div>`).join("")}</div>`
      : "";

    return `<div style="margin-bottom:8pt;page-break-inside:avoid;">
      <div><b>${esc(qNum)}.</b> ${esc(q.text).replace(/\n/g, "<br>")}</div>
      ${opts}
      ${subs}
    </div>`;
  }).join("");

  const wordDoc = `<!DOCTYPE html>
  <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
  <head>
    <meta charset="utf-8">
    <title>${esc(exam)}</title>
    <style>
      @page WordSection1 { size: 210mm 297mm; margin: 0.65in; mso-columns: ${col} even 0.25in; }
      body, div, p, td { font-family: 'Kalpurush', 'Hind Siliguri', sans-serif; font-size: ${fontSize}pt; color: #000000; line-height: 1.45; }
      .header { text-align: center; border-bottom: 1.5pt solid #000; padding-bottom: 6pt; margin-bottom: 10pt; }
    </style>
  </head>
  <body>
    <div class="WordSection1">
      <div class="header">
        <div style="font-size:15pt;font-weight:bold;">${esc(inst)}</div>
        <div style="font-size:12pt;font-weight:bold;margin-top:2pt;">${esc(exam)}</div>
        <div style="font-size:10pt;margin-top:3pt;">${esc(note)}</div>
      </div>
      ${itemsHtml}
    </div>
  </body>
  </html>`;

  const blob = new Blob(["\ufeff", wordDoc], { type: "application/msword;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${(exam || "Question_Paper").replace(/[^\w\u0980-\u09FF]+/g, "_")}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  msg("Word (.doc) ফাইল ডাউনলোড হয়েছে!");
};

/* Clean PDF Export */
$("downloadPdfBtn").onclick = async () => {
  if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্রে প্রশ্ন যুক্ত করুন বা তৈরি করুন।");
  if (!window.html2pdf) return window.print();

  const wrapper = document.createElement("div");
  wrapper.style.cssText = "position:fixed;left:0;top:0;width:196mm;background:#ffffff;color:#000000;padding:6mm;z-index:-1;opacity:1;";
  const clone = $("paperPreview").cloneNode(true);
  clone.style.cssText = "border:none;padding:0;margin:0;max-width:100%;min-height:auto;background:#fff;color:#000;";
  wrapper.appendChild(clone);
  document.body.appendChild(wrapper);

  try {
    await html2pdf().set({
      margin: [8, 7, 8, 7],
      filename: `${($("pExam").value || "Question_Paper").replace(/[^\w\u0980-\u09FF]+/g, "_")}.pdf`,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, letterRendering: true, backgroundColor: "#ffffff" },
      jsPDF: { unit: "mm", format: $("paperSize").value.toLowerCase(), orientation: "portrait" }
    }).from(clone).save();
    msg("PDF ডাউনলোড সম্পন্ন হয়েছে!");
  } catch (_) {
    window.print();
  } finally {
    wrapper.remove();
  }
};

$("printPaper").onclick = () => window.print();
$("clearPaperBtn").onclick = () => {
  S.paperQuestions = [];
  S.bankPickedIds.clear();
  renderBank();
  $("paperItemCountBadge").textContent = "০ প্রশ্ন";
  $("paperPreview").innerHTML = `<div class="placeholder"><div>📄</div><b>প্রশ্নপত্র রিসেট করা হয়েছে</b></div>`;
};

/* 6. ADMIN: PENDING APPROVAL, ACADEMIC SETUP & LOGIN LOGS */
function renderPendingQueue() {
  const box = $("pendingQueueList");
  if (!box) return;
  if (!S.pendingQuestions.length) {
    box.innerHTML = `<div class="empty">অপেক্ষমাণ কোনো প্রশ্ন নেই।</div>`;
    return;
  }
  box.innerHTML = S.pendingQuestions.map((pq, i) => `
    <div class="recent-item">
      <div>
        <b>${formatSerialNum(i + 1, "bn")}. [${esc(pq.type)}] ${esc(pq.text)}</b>
        <small>${esc(subjName(pq.subjectId) || "—")} • ${esc(chapName(pq.chapterId) || "—")}</small>
      </div>
      <div class="rowgap">
        <button type="button" class="actionbtn success-btn" onclick="approvePending('${pq.id}')">✔ Approve</button>
        <button type="button" class="actionbtn danger-btn" onclick="rejectPending('${pq.id}')">✕ Reject</button>
      </div>
    </div>
  `).join("");
}

window.approvePending = async id => {
  if (!S.isAdmin) return;
  const idx = S.pendingQuestions.findIndex(x => String(x.id) === String(id));
  if (idx === -1) return;
  const item = S.pendingQuestions[idx];
  const approved = { ...item, id: item.id || "q_" + Date.now() };
  S.pendingQuestions.splice(idx, 1);

  if (S.api) {
    try { await api("saveQuestion", { id: "", data: approved }); await refresh(); }
    catch (_) { S.questions.push(approved); }
  } else {
    S.questions.push(approved);
  }
  saveLocalState();
  renderAll();
  msg("প্রশ্নটি অনুমোদিত হয়ে প্রশ্নব্যাংকে যুক্ত হয়েছে!");
};

window.rejectPending = id => {
  if (!S.isAdmin) return;
  S.pendingQuestions = S.pendingQuestions.filter(x => String(x.id) !== String(id));
  saveLocalState();
  applyAdminState();
  msg("পেন্ডিং প্রশ্ন বাতিল করা হয়েছে।");
};

function renderSetup() {
  const tab = S.tab;
  const labels = { classes: "শ্রেণি", subjects: "বিষয়", chapters: "অধ্যায়", boards: "বোর্ড" };
  $("setupTitle").textContent = labels[tab] || tab;
  $("setupHead").innerHTML = `<tr><th>নাম</th><th>অতিরিক্ত তথ্য</th></tr>`;
  const list = S[tab] || [];
  $("setupRows").innerHTML = list.length
    ? list.map(x => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.code || x.level || subjName(x.subjectId) || "—")}</td></tr>`).join("")
    : `<tr><td colspan="2" style="text-align:center;color:#64748b">কোনো তথ্য নেই।</td></tr>`;
}

document.querySelectorAll("[data-tab]").forEach(b => {
  b.onclick = () => {
    S.tab = b.dataset.tab;
    document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === b));
    renderSetup();
  };
});

$("addAcademic").onclick = () => {
  $("academicModalTitle").textContent = "নতুন যুক্ত করুন";
  $("academicFields").innerHTML = `
    <div class="formgroup"><label>নাম *</label><input name="name" required></div>
    <div class="formgroup"><label>কোড / স্তর</label><input name="code"></div>
    ${S.tab === "chapters" ? `<div class="formgroup"><label>বিষয়</label><select name="subjectId">${S.subjects.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}</select></div>` : ""}
  `;
  $("academicModal").classList.remove("hidden");
};
$("closeAcademic").onclick = $("cancelAcademic").onclick = () => $("academicModal").classList.add("hidden");

$("academicForm").onsubmit = async e => {
  e.preventDefault();
  const data = Object.fromEntries(new FormData(e.currentTarget).entries());
  if (S.api) {
    try { await api("saveAcademic", { entity: S.tab, data }); await refresh(); }
    catch (_) { S[S.tab].push({ id: S.tab + "_" + Date.now(), ...data }); renderAll(); }
  } else {
    S[S.tab].push({ id: S.tab + "_" + Date.now(), ...data });
    renderAll();
  }
  $("academicModal").classList.add("hidden");
  msg("সংরক্ষিত হয়েছে।");
};

function renderAdminLogs() {
  const body = $("adminLoginLogsBody");
  if (!body) return;
  if (!S.adminLoginLogs.length) {
    body.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#64748b">কোনো লগইন লগ নেই।</td></tr>`;
    return;
  }
  body.innerHTML = S.adminLoginLogs.map((l, idx) => `<tr>
    <td>${formatSerialNum(idx + 1, "bn")}</td>
    <td>${esc(l.event)}</td>
    <td><span class="badge">${esc(l.status)}</span></td>
    <td><small>${esc(l.time)}</small></td>
  </tr>`).join("");
}

$("saveUrl").onclick = () => {
  S.api = $("apiUrl").value.trim();
  localStorage.setItem("qbp_api", S.api);
  msg("URL সংরক্ষিত হয়েছে।");
};
$("testUrl").onclick = async () => {
  S.api = $("apiUrl").value.trim();
  localStorage.setItem("qbp_api", S.api);
  await refresh();
};
$("adminLogoutBtn").onclick = logoutAdmin;

$("backupJsonBtn").onclick = () => {
  const blob = new Blob([JSON.stringify({ questions: S.questions, leaderboard: S.leaderboard, adminLoginLogs: S.adminLoginLogs }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "QuestionBank_Backup.json";
  a.click();
};

$("apiUrl").value = S.api;
loadLocalState();
renderAll();
if (S.api) refresh();
