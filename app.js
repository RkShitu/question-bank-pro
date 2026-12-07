const $ = id => document.getElementById(id);
const DEFAULT_API_URL = "https://script.google.com/macros/s/AKfycbzxBusp7LFlJZCDE_Ohb7Qgf2ADPyvEZ0Sids8PdEx3i4G4sqRSYy8EAHso9Exswt2htA/exec";
const ADMIN_PASSCODE = localStorage.getItem("qbp_admin_pass") || "admin123";

const S = {
  api: (localStorage.getItem("qbp_api") || DEFAULT_API_URL).trim(),
  lang: localStorage.getItem("qbp_lang") || "bn",
  isAdmin: sessionStorage.getItem("qbp_is_admin") === "1",
  classes: [], subjects: [], chapters: [], topics: [],
  questions: [], pendingQuestions: [], leaderboard: [],
  boards: [], sources: [], papers: [],
  tab: "classes",
  viewMode: "table",
  selectedIds: new Set(),
  manualPickedIds: new Set(),
  drill: { classId: null, subjectId: null, chapterId: null, type: null },
  pendingBulk: { rows: [], type: "MCQ", isPolyBulk: false, fileName: "" },
  paperMode: "CQ_MCQ",
  paperStage: "choice",
  paperQuestions: [],
  manualBreaks: new Set(),
  paperLogo: "",
  replacingIndex: null,
  mock: { candidateName: "", chapterLabel: "", questions: [], answers: {}, secondsLeft: 0, totalSeconds: 0, timerId: null }
};

const TYPES = ["MCQ", "CQ", "Short Question", "Broad Question", "Image-based Question"];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clsName = id => S.classes.find(x => String(x.id) === String(id))?.name || "—";
const subjName = id => S.subjects.find(x => String(x.id) === String(id))?.name || "—";
const chapName = id => S.chapters.find(x => String(x.id) === String(id))?.name || "—";

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
function formatSerialNum(num, style) {
  if (style === "bn") return String(num).replace(/\d/g, d => BN_DIGITS[Number(d)]);
  return String(num);
}

function getOptLabel(idx, style) {
  if (style === "bn") return `(${["ক", "খ", "গ", "ঘ"][idx] || String.fromCharCode(65 + idx)})`;
  if (style === "en_lower") return `(${String.fromCharCode(97 + idx)})`;
  return `${String.fromCharCode(65 + idx)}.`;
}

function isPolyQuestion(q) {
  const txt = String(q?.text || "");
  return /\bi\.\s/i.test(txt) && /\bii\.\s/i.test(txt);
}

function getCognitiveTier(q) {
  const diff = String(q?.difficulty || "Medium").toLowerCase();
  const text = String(q?.text || "").toLowerCase();
  if (diff === "easy" || /কী|কাকে বলে|সংজ্ঞা|what is|define/.test(text)) return "knowledge";
  if (diff === "hard" || /বিশ্লেষণ|মূল্যায়ন|যাচাই|সম্ভাব্যতা|analyse|evaluate|prove/.test(text)) return "application";
  return "comprehension";
}

let toastTimer = null;
function msg(t) {
  const x = $("toast");
  if (!x) return;
  x.textContent = t;
  x.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => x.classList.remove("show"), 3600);
}

let activeLoaders = 0;
function setLoading(on) {
  if (on) activeLoaders++;
  else activeLoaders = Math.max(0, activeLoaders - 1);
  $("globalLoader").classList.toggle("hidden", activeLoaders === 0);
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

/* Local Persistence for Public Pending Queue & Leaderboard History */
function saveLocalExtras() {
  try {
    localStorage.setItem("qbp_pending_questions", JSON.stringify(S.pendingQuestions));
    localStorage.setItem("qbp_leaderboard", JSON.stringify(S.leaderboard));
  } catch (_) {}
}

function loadLocalExtras() {
  try {
    const p = JSON.parse(localStorage.getItem("qbp_pending_questions") || "[]");
    const l = JSON.parse(localStorage.getItem("qbp_leaderboard") || "[]");
    if (Array.isArray(p) && p.length) S.pendingQuestions = p;
    if (Array.isArray(l) && l.length) S.leaderboard = l;
  } catch (_) {}
}

function jsonpRequest(action, data = {}, timeoutMs = 35000) {
  return new Promise((resolve, reject) => {
    const cleanUrl = String(S.api || "").trim();
    if (!cleanUrl) return reject(new Error("Settings থেকে Google Apps Script /exec URL যুক্ত করুন।"));
    const cb = "qbp_" + Date.now() + "_" + Math.floor(Math.random() * 999999);
    const script = document.createElement("script");
    const payload = encodeURIComponent(JSON.stringify({ action, ...data }));
    const timer = setTimeout(() => {
      clean();
      reject(new Error("API timeout।"));
    }, timeoutMs);

    function clean() {
      clearTimeout(timer);
      delete window[cb];
      if (script.parentNode) script.remove();
    }

    window[cb] = r => {
      clean();
      r && (r.ok || r.success) ? resolve(r) : reject(new Error(r?.error || r?.message || "API error"));
    };
    script.onerror = () => {
      clean();
      reject(new Error("Apps Script API-তে সংযোগ করা যায়নি।"));
    };
    const sep = cleanUrl.includes("?") ? "&" : "?";
    script.src = `${cleanUrl}${sep}payload=${payload}&callback=${cb}`;
    document.body.appendChild(script);
  });
}

async function api(action, data = {}, opts = {}) {
  const showLoader = opts.showLoader === true;
  if (showLoader) setLoading(true);
  try {
    if (!S.api) throw new Error("Settings থেকে Google Apps Script /exec URL যুক্ত করুন।");
    return await jsonpRequest(action, data, opts.timeoutMs || 35000);
  } finally {
    if (showLoader) setLoading(false);
  }
}

function conn(ok, t) {
  $("status").textContent = t;
  $("status").classList.toggle("ok", ok);
  $("sideStatus").textContent = ok ? "সংযুক্ত (Connected)" : "সংযুক্ত নয়";
  $("sideStatus").classList.toggle("ok", ok);
}

/* Backend Admin Login & Role Sync */
function applyAdminUI() {
  const logged = S.isAdmin;
  $("adminBadge").textContent = logged ? "🔓 Admin Unlocked" : "🔒 Public View";
  $("adminBadge").classList.toggle("ok", logged);
  $("adminRoleLabel").textContent = logged ? "Backend Admin" : "Public User";
  $("adminSubLabel").textContent = logged ? "Approve ও Delete সক্রিয়" : "ডিলিট ও অ্যাপ্রুভাল লকড";
  $("adminAvatar").textContent = logged ? "AD" : "PB";
  $("adminAvatar").classList.toggle("admin-on", logged);
  $("sidebarAdminBtn").textContent = logged ? "🔒 ব্যাকএন্ড লগআউট" : "🔐 ব্যাকএন্ড লগইন";

  $("adminLoggedOutBox")?.classList.toggle("hidden", logged);
  $("adminLoggedInBox")?.classList.toggle("hidden", !logged);
  $("bulkDeleteBtn")?.classList.toggle("hidden", !logged);
  $("pendingHintText").textContent = logged
    ? "অ্যাডমিন মোড সক্রিয়: যেকোনো প্রশ্ন Approve করে মূল ব্যাংকে যুক্ত করতে বা Reject করতে পারেন।"
    : "প্রশ্নগুলো অনুমোদনের অপেক্ষায় আছে। Approve করতে ব্যাকএন্ডে লগইন করুন।";

  renderPendingQueue();
  renderBank();
}

function loginAdmin(pass) {
  if (String(pass || "").trim() === ADMIN_PASSCODE) {
    S.isAdmin = true;
    sessionStorage.setItem("qbp_is_admin", "1");
    applyAdminUI();
    msg("ব্যাকএন্ড অ্যাডমিন হিসেবে লগইন সফল হয়েছে!");
    return true;
  }
  msg("ভুল পাসওয়ার্ড! (ডিফল্ট পাসওয়ার্ড: admin123)");
  return false;
}

function logoutAdmin() {
  S.isAdmin = false;
  sessionStorage.removeItem("qbp_is_admin");
  applyAdminUI();
  msg("ব্যাকএন্ড লগআউট সম্পন্ন হয়েছে।");
}

$("sidebarAdminBtn").onclick = () => {
  if (S.isAdmin) return logoutAdmin();
  const pw = prompt("ব্যাকএন্ড অ্যাডমিন পাসওয়ার্ড লিখুন:");
  if (pw !== null) loginAdmin(pw);
};

$("adminLoginBtn").onclick = () => loginAdmin($("adminPassInput").value);
$("adminLogoutBtn").onclick = () => logoutAdmin();

async function refresh() {
  loadLocalExtras();
  if (!S.api) {
    conn(false, "সংযুক্ত নয়");
    renderAll();
    return false;
  }
  try {
    const r = await api("bootstrap", {}, { showLoader: S.questions.length === 0 });
    Object.assign(S, r.data);
    loadLocalExtras();
    renderAll();
    conn(true, "Google Sheets সংযুক্ত");
    $("sideCounts").textContent = `${S.questions.length} প্রশ্ন • ${S.classes.length} শ্রেণি`;
    $("connectMsg").textContent = `সফলভাবে সংযুক্ত। মোট ${S.questions.length}টি অনুমোদিত প্রশ্ন লোড হয়েছে।`;
    return true;
  } catch (e) {
    conn(false, "সংযোগ ব্যর্থ");
    $("connectMsg").textContent = e.message;
    renderAll();
    return false;
  }
}

function nav(v) {
  document.querySelectorAll(".view").forEach(x => x.classList.remove("active"));
  $("view-" + v).classList.add("active");
  document.querySelectorAll(".nav").forEach(x => x.classList.toggle("active", x.dataset.view === v));
  const titles = {
    dashboard: "ড্যাশবোর্ড",
    entry: "প্রশ্ন যুক্ত করুন",
    bank: "প্রশ্ন ব্যাংক",
    paper: "প্রশ্নপত্র তৈরি",
    mocktest: "মডেল টেস্ট",
    setup: "একাডেমিক সেটআপ",
    settings: "অ্যাডমিন ও সেটিংস"
  };
  $("crumb").textContent = titles[v] || v;
  $("sidebar").classList.remove("open");
  if (v === "paper") {
    renderPaperSelectors();
    syncPaperStageView();
    syncModeInputs();
  } else if (v === "mocktest") {
    renderMockSelectors();
    renderLeaderboard();
  }
}

document.querySelectorAll("[data-view]").forEach(x => (x.onclick = () => nav(x.dataset.view)));
document.querySelectorAll("[data-goto]").forEach(x => (x.onclick = () => nav(x.dataset.goto)));
$("menu").onclick = () => $("sidebar").classList.toggle("open");
$("refreshBtn").onclick = () => refresh();

function renderAll() {
  renderStats();
  renderDrilldown();
  renderRecent();
  renderPendingQueue();
  renderFilters();
  renderBank();
  renderSetup();
  renderPaperSelectors();
  renderMockSelectors();
  renderLeaderboard();
  applyAdminUI();
}

/* 1. DASHBOARD */
function renderStats() {
  $("sQuestions").textContent = S.questions.length;
  $("sPending").textContent = S.pendingQuestions.length;
  $("sClasses").textContent = S.classes.length;
  $("sSubjects").textContent = S.subjects.length;
  $("sChapters").textContent = S.chapters.length;
  $("sMCQ").textContent = S.questions.filter(q => q.type === "MCQ").length;
  $("sCQ").textContent = S.questions.filter(q => q.type === "CQ").length;
  $("sSQ").textContent = S.questions.filter(q => q.type === "Short Question").length;
}

function renderDrilldown() {
  const { classId, subjectId, chapterId, type } = S.drill;
  const crumb = $("drillBreadcrumb");
  let crumbsHtml = `<button class="chip-btn ${!classId ? "active" : ""}" onclick="resetDrill()">সব শ্রেণি</button>`;
  if (classId) crumbsHtml += `<span>›</span><button class="chip-btn ${!subjectId ? "active" : ""}" onclick="setDrillClass('${classId}')">${esc(clsName(classId))}</button>`;
  if (subjectId) crumbsHtml += `<span>›</span><button class="chip-btn ${!chapterId ? "active" : ""}" onclick="setDrillSubject('${subjectId}')">${esc(subjName(subjectId))}</button>`;
  if (chapterId) crumbsHtml += `<span>›</span><button class="chip-btn ${!type ? "active" : ""}" onclick="setDrillChapter('${chapterId}')">${esc(chapName(chapterId))}</button>`;
  if (type) crumbsHtml += `<span>›</span><button class="chip-btn active">${esc(type)}</button>`;
  crumb.innerHTML = crumbsHtml;

  const box = $("drillContent");
  if (!classId) {
    if (!S.classes.length) {
      box.innerHTML = `<div class="empty">কোনো শ্রেণি তৈরি করা নেই। Academic Setup থেকে শ্রেণি যুক্ত করুন।</div>`;
      return;
    }
    box.innerHTML = S.classes.map(c => {
      const qCount = S.questions.filter(q => String(q.classId) === String(c.id)).length;
      return `<div class="drill-card" onclick="setDrillClass('${c.id}')">
        <div><b>🎓 ${esc(c.name)}</b><small>${esc(c.level || "Academic")}</small></div>
        <span class="dc-count">${qCount} প্রশ্ন</span>
      </div>`;
    }).join("");
  } else if (!subjectId) {
    const subs = S.subjects.filter(s => !s.classId || String(s.classId) === String(classId));
    box.innerHTML = subs.map(s => {
      const cnt = S.questions.filter(q => String(q.classId) === String(classId) && String(q.subjectId) === String(s.id)).length;
      return `<div class="drill-card" onclick="setDrillSubject('${s.id}')">
        <div><b>📘 ${esc(s.name)}</b><small>কোড: ${esc(s.code || "—")}</small></div>
        <span class="dc-count">${cnt} প্রশ্ন</span>
      </div>`;
    }).join("");
  } else if (!chapterId) {
    const chaps = S.chapters.filter(ch => String(ch.subjectId) === String(subjectId));
    box.innerHTML = chaps.map(ch => {
      const cnt = S.questions.filter(q => String(q.chapterId) === String(ch.id)).length;
      return `<div class="drill-card" onclick="setDrillChapter('${ch.id}')">
        <div><b>📑 ${esc(ch.name)}</b><small>${esc(subjName(subjectId))}</small></div>
        <span class="dc-count">${cnt} প্রশ্ন</span>
      </div>`;
    }).join("");
  } else if (!type) {
    box.innerHTML = TYPES.map(t => {
      const cnt = S.questions.filter(q => String(q.chapterId) === String(chapterId) && q.type === t).length;
      return `<div class="drill-card" onclick="setDrillType('${t}')">
        <div><b>📌 ${esc(t)}</b><small>${esc(chapName(chapterId))}</small></div>
        <span class="dc-count">${cnt} প্রশ্ন</span>
      </div>`;
    }).join("");
  } else {
    const qs = S.questions.filter(q => String(q.chapterId) === String(chapterId) && q.type === type);
    box.style.display = "block";
    box.innerHTML = qs.map((q, idx) => `<div class="recent-item" style="margin-bottom:8px">
      <div><b>${idx + 1}. ${esc(q.text)}</b><small>নম্বর: ${q.marks || 1} • মান: ${esc(q.difficulty || "Medium")}</small></div>
      <button class="actionbtn" onclick="openViewQ('${q.id}')">দেখুন</button>
    </div>`).join("");
    return;
  }
  box.style.display = "grid";
}

window.resetDrill = () => { S.drill = { classId: null, subjectId: null, chapterId: null, type: null }; renderDrilldown(); };
window.setDrillClass = id => { S.drill = { classId: id, subjectId: null, chapterId: null, type: null }; renderDrilldown(); };
window.setDrillSubject = id => { S.drill.subjectId = id; S.drill.chapterId = null; S.drill.type = null; renderDrilldown(); };
window.setDrillChapter = id => { S.drill.chapterId = id; S.drill.type = null; renderDrilldown(); };
window.setDrillType = t => { S.drill.type = t; renderDrilldown(); };

function renderRecent() {
  const lb = S.leaderboard.slice(0, 5);
  $("dashLeaderboardList").innerHTML = lb.length
    ? lb.map((row, i) => `<div class="recent-item">
        <div><b>#${i + 1} ${esc(row.name)}</b><small>${esc(row.scope)} • ${esc(row.date)}</small></div>
        <span class="badge">${row.score}/${row.total} (${row.pct}%)</span>
      </div>`).join("")
    : `<div class="empty">এখনো কোনো মডেল টেস্ট লিডারবোর্ড এন্ট্রি নেই।</div>`;

  const rq = S.questions.slice(-5).reverse();
  $("recentQuestionsList").innerHTML = rq.length
    ? rq.map(q => `<div class="recent-item">
        <div><b>${esc(q.text).slice(0, 95)}</b><small>${esc(q.type)} • ${esc(subjName(q.subjectId))}</small></div>
        <span class="badge">${q.marks || 1} নম্বর</span>
      </div>`).join("")
    : `<div class="empty">এখনো কোনো অনুমোদিত প্রশ্ন নেই।</div>`;
}

/* 2. PUBLIC ADD QUESTION -> PENDING APPROVAL QUEUE */
function renderPendingQueue() {
  $("pendingCountBadge").textContent = S.pendingQuestions.length;
  const box = $("pendingQueueList");
  if (!box) return;
  if (!S.pendingQuestions.length) {
    box.innerHTML = `<div class="empty">অপেক্ষমাণ কোনো প্রশ্ন নেই।</div>`;
    return;
  }
  box.innerHTML = S.pendingQuestions.map((pq, idx) => `
    <div class="recent-item">
      <div style="flex:1">
        <b>${idx + 1}. [${esc(pq.type)}] ${esc(pq.text)}</b>
        <small>${esc(subjName(pq.subjectId) || pq.subject || "—")} • ${esc(chapName(pq.chapterId) || pq.chapter || "—")} • নম্বর: ${pq.marks || 1}</small>
      </div>
      <div class="rowgap">
        <button type="button" class="actionbtn" onclick="openViewPendingQ('${pq.id}')">দেখুন</button>
        ${S.isAdmin
          ? `<button type="button" class="actionbtn success-btn" onclick="approvePendingQ('${pq.id}')">✔ Approve</button>
             <button type="button" class="actionbtn danger-btn" onclick="rejectPendingQ('${pq.id}')">✕ Reject</button>`
          : `<span class="badge" style="background:#fef3c7;color:#92400e">Pending Approval</span>`
        }
      </div>
    </div>
  `).join("");
  renderMath(box);
}

window.openViewPendingQ = id => {
  const q = S.pendingQuestions.find(x => String(x.id) === String(id));
  if (!q) return;
  $("viewQBody").innerHTML = `
    <p><b>স্ট্যাটাস:</b> Pending Approval | <b>ধরন:</b> ${esc(q.type)} | <b>নম্বর:</b> ${q.marks || 1}</p>
    <hr>
    <div style="font-size:15px">${esc(q.text).replace(/\n/g, "<br>")}</div>
    ${q.options?.length ? `<ul>${q.options.map((o, i) => `<li><b>${String.fromCharCode(65 + i)}.</b> ${esc(o.text)} ${o.correct ? "✅" : ""}</li>`).join("")}</ul>` : ""}
    ${q.explanation ? `<p><b>ব্যাখ্যা:</b> ${esc(q.explanation)}</p>` : ""}
  `;
  $("viewQModal").classList.remove("hidden");
  renderMath($("viewQBody"));
};

window.approvePendingQ = async id => {
  if (!S.isAdmin) return msg("শুধুমাত্র ব্যাকএন্ড অ্যাডমিন প্রশ্ন Approve করতে পারেন।");
  const idx = S.pendingQuestions.findIndex(x => String(x.id) === String(id));
  if (idx === -1) return;
  const item = S.pendingQuestions[idx];
  const approvedItem = {
    ...item,
    id: item.id || "q_" + Date.now() + "_" + idx,
    approvedAt: new Date().toISOString()
  };

  if (S.api) {
    try {
      await api("saveQuestion", { id: "", data: approvedItem });
      await refresh();
    } catch (_) {
      S.questions.push(approvedItem);
    }
  } else {
    S.questions.push(approvedItem);
  }

  S.pendingQuestions.splice(idx, 1);
  saveLocalExtras();
  renderAll();
  msg("প্রশ্নটি অনুমোদিত হয়ে মূল প্রশ্নব্যাংকে যুক্ত হয়েছে!");
};

window.rejectPendingQ = id => {
  if (!S.isAdmin) return msg("শুধুমাত্র ব্যাকএন্ড অ্যাডমিন প্রশ্ন Reject করতে পারেন।");
  S.pendingQuestions = S.pendingQuestions.filter(x => String(x.id) !== String(id));
  saveLocalExtras();
  renderAll();
  msg("অপেক্ষমাণ প্রশ্নটি বাতিল করা হয়েছে।");
};

/* Bulk Templates & Pending Queue Submission */
const TEMPLATES = {
  MCQ: [{ Class: "Class 11", Subject: "Chemistry", Chapter: "Electrochemistry", Topic: "Faraday's Law", Question: "১ ফ্যারাডে সমান কত কুলম্ব?", "Option A": "96500 C", "Option B": "9650 C", "Option C": "965 C", "Option D": "9.65 C", "Correct Answer": "A", Explanation: "1 mole electron = 96500 C", Marks: 1, Difficulty: "Easy", Board: "Dhaka", Year: 2024, Tags: "faraday" }],
  MCQ_POLY: [{ Class: "Class 11", Subject: "Chemistry", Chapter: "Electrochemistry", Question: "তড়িৎ বিশ্লেষ্যের ক্ষেত্রে—", "Statement i": "এটি দ্রবণে আয়ন উৎপন্ন করে", "Statement ii": "তড়িৎ পরিবহন করে", "Statement iii": "গলিত অবস্থায় পরিবাহী হয়", Footer: "নিচের কোনটি সঠিক?", "Option A": "i ও ii", "Option B": "i ও iii", "Option C": "ii ও iii", "Option D": "i, ii ও iii", "Correct Answer": "D", Marks: 1, Difficulty: "Medium", Board: "Dhaka", Year: 2024, Tags: "poly" }],
  CQ: [{ Class: "Class 11", Subject: "Chemistry", Chapter: "Electrochemistry", Topic: "Galvanic Cell", "Main Question": "Zn(s) | Zn2+(aq) || Cu2+(aq) | Cu(s) কোষটি লক্ষ্য কর।", "Sub Question A": "তড়িৎদ্বার বিভব কী?", "Sub Question B": "লবণ সেতুর ভূমিকা লেখ।", "Sub Question C": "কোষটির EMF নির্ণয় কর।", "Sub Question D": "বিক্রিয়াটি স্বতঃস্ফূর্ত হবে কি না বিশ্লেষণ কর।", Marks: 10, Difficulty: "Medium", Board: "Chattogram", Year: 2023, Tags: "galvanic" }],
  "Short Question": [{ Class: "Class 10", Subject: "Physics", Chapter: "Motion", Topic: "Acceleration", Question: "ত্বরণ কাকে বলে? এর একক ও মাত্রা লেখ।", Marks: 2, Difficulty: "Easy", Board: "Rajshahi", Year: 2024, Tags: "motion" }]
};

document.querySelectorAll("[data-dl-tpl]").forEach(btn => {
  btn.onclick = () => {
    const t = btn.dataset.dlTpl;
    if (!window.XLSX) return msg("SheetJS লোড হয়নি।");
    const ws = XLSX.utils.json_to_sheet(TEMPLATES[t]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Questions");
    XLSX.writeFile(wb, `QuestionBankPro_${t.replace(/\s+/g, "_")}_Template.xlsx`);
  };
});

document.querySelectorAll("[data-ul-tpl]").forEach(btn => {
  btn.onclick = () => {
    const t = btn.dataset.ulTpl;
    S.pendingBulk.isPolyBulk = t === "MCQ_POLY";
    S.pendingBulk.type = t === "MCQ_POLY" ? "MCQ" : t;
    $("typedExcelInput").click();
  };
});

$("typedExcelInput").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
    const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
    if (!raw.length) throw new Error("Excel ফাইলটি খালি।");
    const qType = S.pendingBulk.type;
    const isPolyBulk = S.pendingBulk.isPolyBulk;

    const mapped = raw.map((r, i) => {
      let qText = String(r.Question || r.question || r["Main Question"] || r.text || "").trim();
      const s1 = String(r["Statement i"] || "").trim();
      const s2 = String(r["Statement ii"] || "").trim();
      const s3 = String(r["Statement iii"] || "").trim();
      const footer = String(r.Footer || (isPolyBulk ? "নিচের কোনটি সঠিক?" : "")).trim();
      if (s1 || s2 || s3) {
        qText = [qText, s1 ? `i. ${s1}` : "", s2 ? `ii. ${s2}` : "", s3 ? `iii. ${s3}` : "", footer].filter(Boolean).join("\n");
      }
      const ans = String(r["Correct Answer"] || r.answer || "").trim().toUpperCase();
      const options = ["A", "B", "C", "D"]
        .map((ltr, idx) => ({ text: String(r["Option " + ltr] || "").trim(), correct: ans === ltr || (idx === 0 && !ans) }))
        .filter(o => o.text);
      const subQuestions = ["A", "B", "C", "D"]
        .map((ltr, idx) => ({ label: ["ক", "খ", "গ", "ঘ"][idx], text: String(r["Sub Question " + ltr] || "").trim(), marks: idx + 1 }))
        .filter(sq => sq.text);

      return {
        id: "pend_" + Date.now() + "_" + i,
        type: isPolyBulk ? "MCQ" : String(r.Type || qType).trim(),
        class: String(r.Class || "").trim(),
        subject: String(r.Subject || "").trim(),
        chapter: String(r.Chapter || "").trim(),
        text: qText,
        marks: Number(r.Marks) || (qType === "CQ" ? 10 : 1),
        difficulty: String(r.Difficulty || "Medium").trim(),
        board: String(r.Board || "").trim(),
        year: String(r.Year || "").trim(),
        tags: String(r.Tags || "").trim(),
        explanation: String(r.Explanation || "").trim(),
        options,
        subQuestions
      };
    }).filter(x => x.text);

    S.pendingBulk = { rows: mapped, type: qType, isPolyBulk, fileName: file.name };
    $("bulkPreviewArea").classList.remove("hidden");
    $("bpTitle").textContent = `প্রিভিউ: ${file.name}`;
    $("bpSubtitle").textContent = `মোট ${mapped.length}টি প্রশ্ন অনুমোদনের তালিকায় পাঠানো যাবে।`;
    $("bpHead").innerHTML = `<tr><th>#</th><th>Subject</th><th>Chapter</th><th>Question</th><th>Marks</th></tr>`;
    $("bpBody").innerHTML = mapped.slice(0, 40).map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.subject)}</td><td>${esc(r.chapter)}</td><td>${esc(r.text).slice(0, 120)}</td><td>${esc(r.marks)}</td></tr>`).join("");
  } catch (err) {
    msg(err.message);
  } finally {
    e.target.value = "";
  }
};

$("cancelBulkBtn").onclick = () => $("bulkPreviewArea").classList.add("hidden");

$("confirmBulkBtn").onclick = () => {
  if (!S.pendingBulk.rows.length) return;
  S.pendingQuestions.push(...S.pendingBulk.rows);
  saveLocalExtras();
  $("bulkPreviewArea").classList.add("hidden");
  renderAll();
  msg(`${S.pendingBulk.rows.length}টি প্রশ্ন অনুমোদনের (Pending Approval) তালিকায় যুক্ত হয়েছে!`);
};

/* Rich Question Entry Modal (Submits to Pending Approval Queue) */
document.querySelectorAll("[data-open-entry]").forEach(btn => {
  btn.onclick = () => openQ(null, btn.dataset.openEntry);
});
$("newQuestion").onclick = () => openQ(null, "MCQ");

function openQ(item = null, defaultType = "MCQ") {
  const isPolyMode = defaultType === "MCQ_POLY";
  const qType = isPolyMode ? "MCQ" : (item?.type || defaultType);
  $("modalTitle").textContent = isPolyMode ? "নতুন বহুপদী MCQ যুক্ত করুন (Pending Approval)" : `নতুন ${qType} যুক্ত করুন (Pending Approval)`;
  $("questionForm").dataset.id = "";

  $("questionFields").innerHTML = `
    <div class="qformgrid">
      <div class="formgroup"><label>প্রশ্নের ধরন</label>
        <select name="type" id="qTypeSelect">
          ${TYPES.map(t => `<option value="${t}" ${qType === t ? "selected" : ""}>${t}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>শ্রেণি (Class)</label>
        <select name="classId"><option value="">নির্বাচন করুন</option>
          ${S.classes.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>বিষয় (Subject)</label>
        <select name="subjectId"><option value="">নির্বাচন করুন</option>
          ${S.subjects.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>অধ্যায় (Chapter)</label>
        <select name="chapterId"><option value="">নির্বাচন করুন</option>
          ${S.chapters.map(ch => `<option value="${ch.id}">${esc(ch.name)}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>নম্বর (Marks)</label><input name="marks" type="number" step="0.5" value="${qType === "CQ" ? 10 : 1}"></div>
      <div class="formgroup"><label>কঠিনতা</label>
        <select name="difficulty"><option>Easy</option><option selected>Medium</option><option>Hard</option></select>
      </div>
      <div class="formgroup"><label>বোর্ড / সাল</label><input name="board" placeholder="যেমন: Dhaka"></div>
      <div class="formgroup"><label>সাল (Year)</label><input name="year" type="number" placeholder="2026"></div>
      <div class="formgroup"><label>ট্যাগ (Tags)</label><input name="tags" placeholder="tag1, tag2"></div>
      <div class="formgroup"><label>উৎস</label><input name="sourceType" value="Public Submission"></div>

      <div class="formgroup wide">
        <label>প্রশ্ন / উদ্দীপক (LaTeX সাপোর্টেড)</label>
        <textarea name="text" id="qTextArea" required placeholder="এখানে প্রশ্ন লিখুন..."></textarea>
        <div class="math-panel">
          <small style="font-weight:700;color:#475569">লাইভ প্রিভিউ:</small>
          <div id="mathLivePreview" class="math-live-box"></div>
        </div>
      </div>

      <div class="formgroup wide ${qType !== "MCQ" ? "hidden" : ""}" id="optionsGroup">
        <label>MCQ অপশনসমূহ (সঠিক উত্তরের পাশে রেডিও বাটন দিন)</label>
        <div class="qformgrid">
          ${[0, 1, 2, 3].map(idx => `
            <div style="display:flex;gap:6px;align-items:center">
              <input type="radio" name="correctOpt" value="${idx}" ${idx === 0 ? "checked" : ""} style="width:auto">
              <input name="opt_${idx}" placeholder="অপশন ${["ক", "খ", "গ", "ঘ"][idx]}">
            </div>
          `).join("")}
        </div>
        <div style="margin-top:8px"><label>ব্যাখ্যা (Explanation - মডেল টেস্টে আইকনিক বক্সে দেখাবে)</label><input name="explanation" placeholder="সঠিক উত্তরের সংক্ষিপ্ত ব্যাখ্যা..."></div>
      </div>

      <div class="formgroup wide ${qType !== "CQ" ? "hidden" : ""}" id="cqGroup">
        <label>সৃজনশীল উপ-প্রশ্ন (ক, খ, গ, ঘ)</label>
        <div class="qformgrid">
          <input name="cq_a" placeholder="ক (জ্ঞানমূলক - ১)">
          <input name="cq_b" placeholder="খ (অনুধাবনমূলক - ২)">
          <input name="cq_c" placeholder="গ (প্রয়োগমূলক - ৩)">
          <input name="cq_d" placeholder="ঘ (উচ্চতর দক্ষতা - ৪)">
        </div>
      </div>
    </div>
  `;

  $("modal").classList.remove("hidden");
  $("qTypeSelect").onchange = e => {
    const val = e.target.value;
    $("optionsGroup").classList.toggle("hidden", val !== "MCQ");
    $("cqGroup").classList.toggle("hidden", val !== "CQ");
  };
  const ta = $("qTextArea"), live = $("mathLivePreview");
  const updateLive = () => {
    live.innerHTML = esc(ta.value).replace(/\n/g, "<br>");
    renderMath(live);
  };
  ta.oninput = updateLive;
  updateLive();
}

$("closeModal").onclick = $("cancelModal").onclick = () => $("modal").classList.add("hidden");

$("questionForm").onsubmit = e => {
  e.preventDefault();
  const raw = Object.fromEntries(new FormData(e.currentTarget).entries());
  const correctIdx = Number(raw.correctOpt ?? 0);
  const options = [0, 1, 2, 3]
    .map(i => ({ text: String(raw["opt_" + i] || "").trim(), correct: i === correctIdx }))
    .filter(o => o.text);
  const subQuestions = ["a", "b", "c", "d"]
    .map((ltr, idx) => ({ label: ["ক", "খ", "গ", "ঘ"][idx], text: String(raw["cq_" + ltr] || "").trim(), marks: idx + 1 }))
    .filter(sq => sq.text);

  const pendingItem = {
    id: "pend_" + Date.now(),
    type: raw.type,
    classId: raw.classId,
    subjectId: raw.subjectId,
    chapterId: raw.chapterId,
    marks: Number(raw.marks) || 1,
    difficulty: raw.difficulty,
    sourceType: raw.sourceType || "Public Submission",
    board: raw.board,
    year: raw.year,
    tags: raw.tags,
    text: String(raw.text || "").trim(),
    explanation: String(raw.explanation || "").trim(),
    options,
    subQuestions,
    submittedAt: new Date().toISOString()
  };

  S.pendingQuestions.push(pendingItem);
  saveLocalExtras();
  $("modal").classList.add("hidden");
  renderAll();
  msg("প্রশ্নটি অনুমোদনের তালিকায় জমা হয়েছে! ব্যাকএন্ডে লগইন করে Approve করলে যুক্ত হবে।");
};

/* 3. QUESTION BANK (NO PUBLIC DELETE BUTTON) */
function renderFilters() {
  const fill = (el, list, label) => {
    const cur = el.value;
    el.innerHTML = `<option value="">${label}</option>` + list.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
    el.value = cur;
  };
  fill($("fClass"), S.classes, "সব শ্রেণি (Class)");
  fill($("fSubject"), S.subjects, "সব বিষয় (Subject)");
  fill($("fChapter"), S.chapters, "সব অধ্যায় (Chapter)");

  const bCur = $("fBoard").value;
  $("fBoard").innerHTML = `<option value="">সব বোর্ড</option>` + S.boards.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join("");
  $("fBoard").value = bCur;
}

function filteredQuestions() {
  const q = $("search").value.toLowerCase().trim();
  const cls = $("fClass").value, sub = $("fSubject").value, chap = $("fChapter").value;
  const type = $("fType").value, brd = $("fBoard").value;
  const yr = $("fYear").value.trim(), diff = $("fDifficulty").value;

  return S.questions.filter(x =>
    (!q || [x.text, x.board, x.year, x.tags, clsName(x.classId), subjName(x.subjectId), chapName(x.chapterId)].join(" ").toLowerCase().includes(q)) &&
    (!cls || String(x.classId) === String(cls)) &&
    (!sub || String(x.subjectId) === String(sub)) &&
    (!chap || String(x.chapterId) === String(chap)) &&
    (!type || x.type === type) &&
    (!brd || String(x.board).toLowerCase() === brd.toLowerCase()) &&
    (!yr || String(x.year) === yr) &&
    (!diff || x.difficulty === diff)
  );
}

["search", "fClass", "fSubject", "fChapter", "fType", "fBoard", "fYear", "fDifficulty"].forEach(id => {
  $(id).addEventListener(id === "search" || id === "fYear" ? "input" : "change", renderBank);
});

$("resetFiltersBtn").onclick = () => {
  ["search", "fClass", "fSubject", "fChapter", "fType", "fBoard", "fYear", "fDifficulty"].forEach(id => ($(id).value = ""));
  renderBank();
};

$("viewTableBtn").onclick = () => { S.viewMode = "table"; $("viewTableBtn").classList.add("active"); $("viewCardBtn").classList.remove("active"); renderBank(); };
$("viewCardBtn").onclick = () => { S.viewMode = "card"; $("viewCardBtn").classList.add("active"); $("viewTableBtn").classList.remove("active"); renderBank(); };

function renderBank() {
  const rows = filteredQuestions();
  $("questionCount").textContent = `${rows.length} টি অনুমোদিত প্রশ্ন পাওয়া গেছে`;
  $("bankEmpty").classList.toggle("hidden", rows.length > 0);
  updateBulkBar();

  $("tableViewWrap").classList.toggle("hidden", S.viewMode !== "table");
  $("cardViewWrap").classList.toggle("hidden", S.viewMode !== "card");

  const adminDelBtn = id => S.isAdmin ? `<button class="actionbtn danger-btn" onclick="delQ('${id}')" title="Delete">🗑️</button>` : "";

  if (S.viewMode === "table") {
    $("questionRows").innerHTML = rows.map(x => `<tr>
      <td><input type="checkbox" class="row-chk" value="${x.id}" ${S.selectedIds.has(String(x.id)) ? "checked" : ""}></td>
      <td><b>${esc(x.text).slice(0, 150)}</b><br><small style="color:#64748b">${esc(x.tags || "")}</small></td>
      <td><span class="badge">${esc(x.type)}</span><br><small>${x.marks || 1} নম্বর</small></td>
      <td><b>${esc(clsName(x.classId))}</b> • ${esc(subjName(x.subjectId))}<br><small>${esc(chapName(x.chapterId))}</small></td>
      <td>${esc(x.sourceType || "—")}<br><small>${esc(x.board || "—")} ${x.year ? `(${esc(x.year)})` : ""}</small></td>
      <td>${esc(x.difficulty || "Medium")}</td>
      <td>
        <button class="actionbtn" onclick="openViewQ('${x.id}')" title="View">👁️</button>
        <button class="actionbtn" onclick="addSingleToPaper('${x.id}')" title="Select for Paper">+📄</button>
        ${adminDelBtn(x.id)}
      </td>
    </tr>`).join("");
    renderMath($("questionRows"));
  } else {
    $("cardViewWrap").innerHTML = rows.map(x => `<div class="q-card">
      <div class="qc-top">
        <label><input type="checkbox" class="row-chk" value="${x.id}" ${S.selectedIds.has(String(x.id)) ? "checked" : ""}> <span class="badge">${esc(x.type)}</span></label>
        <span>${x.marks || 1} নম্বর</span>
      </div>
      <div class="qc-body">${esc(x.text)}</div>
      <div class="qc-meta">${esc(clsName(x.classId))} › ${esc(subjName(x.subjectId))} › ${esc(chapName(x.chapterId))}</div>
      <div class="qc-actions">
        <button class="actionbtn" onclick="openViewQ('${x.id}')">দেখুন</button>
        <button class="actionbtn" onclick="addSingleToPaper('${x.id}')">+ প্রশ্নপত্র</button>
        ${adminDelBtn(x.id)}
      </div>
    </div>`).join("");
    renderMath($("cardViewWrap"));
  }

  document.querySelectorAll(".row-chk").forEach(chk => {
    chk.onchange = () => {
      if (chk.checked) S.selectedIds.add(chk.value);
      else S.selectedIds.delete(chk.value);
      updateBulkBar();
    };
  });
}

$("selectAllRows").onchange = e => {
  const rows = filteredQuestions();
  if (e.target.checked) rows.forEach(r => S.selectedIds.add(String(r.id)));
  else S.selectedIds.clear();
  renderBank();
};

function updateBulkBar() {
  $("bulkActionBar").classList.toggle("hidden", S.selectedIds.size === 0);
  $("selectedCount").textContent = S.selectedIds.size;
}

window.openViewQ = id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  $("viewQBody").innerHTML = `
    <p><b>ধরন:</b> ${esc(q.type)} | <b>নম্বর:</b> ${q.marks || 1} | <b>মান:</b> ${esc(q.difficulty)}</p>
    <hr>
    <div style="font-size:15px;line-height:1.7">${esc(q.text).replace(/\n/g, "<br>")}</div>
    ${q.options?.length ? `<ul>${q.options.map((o, i) => `<li><b>${String.fromCharCode(65 + i)}.</b> ${esc(o.text)} ${o.correct ? "✅" : ""}</li>`).join("")}</ul>` : ""}
    ${q.explanation ? `<div class="iconic-explain-box"><div class="iconic-explain-icon">💡</div><div class="iconic-explain-content"><b>ব্যাখ্যা</b><div>${esc(q.explanation)}</div></div></div>` : ""}
  `;
  $("viewQModal").classList.remove("hidden");
  renderMath($("viewQBody"));
};
$("closeViewQ").onclick = () => $("viewQModal").classList.add("hidden");

window.delQ = async id => {
  if (!S.isAdmin) return msg("পাবলিক ইউজার প্রশ্ন ডিলিট করতে পারবে না। ব্যাকএন্ডে লগইন করুন।");
  if (!confirm("আপনি কি নিশ্চিতভাবে এই প্রশ্নটি ডিলিট করতে চান?")) return;
  if (S.api) {
    try { await api("deleteQuestion", { id }); } catch (_) {}
  }
  S.questions = S.questions.filter(x => String(x.id) !== String(id));
  renderAll();
  msg("প্রশ্নটি ডিলিট হয়েছে।");
};

$("bulkDeleteBtn").onclick = async () => {
  if (!S.isAdmin) return msg("পাবলিক ইউজার প্রশ্ন ডিলিট করতে পারবে না।");
  const ids = [...S.selectedIds];
  if (!confirm(`আপনি কি নিশ্চিতভাবে ${ids.length}টি প্রশ্ন ডিলিট করতে চান?`)) return;
  for (const id of ids) await window.delQ(id);
  S.selectedIds.clear();
  renderBank();
};

window.addSingleToPaper = id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  S.manualPickedIds.add(String(q.id));
  if (!S.paperQuestions.some(x => String(x.id) === String(id))) {
    S.paperQuestions.push({ ...q, section: q.type });
    updateManualSelectionCounters();
    msg("প্রশ্নটি প্রশ্নপত্রে যুক্ত হয়েছে।");
  }
};

$("addSelectedToPaperBtn").onclick = () => {
  [...S.selectedIds].forEach(id => window.addSingleToPaper(id));
  S.paperStage = "setup";
  nav("paper");
  renderPaper();
};

$("exportBtn").onclick = () => {
  if (!window.XLSX) return msg("Excel লাইব্রেরি লোড হয়নি।");
  const data = filteredQuestions().map(x => ({
    Class: clsName(x.classId), Subject: subjName(x.subjectId), Chapter: chapName(x.chapterId),
    Type: x.type, Question: x.text, Marks: x.marks, Difficulty: x.difficulty
  }));
  const ws = XLSX.utils.json_to_sheet(data), wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Questions");
  XLSX.writeFile(wb, "QuestionBankPro_Export.xlsx");
};

/* 4. PAPER GENERATOR */
function syncPaperStageView() {
  $("paperEntryChoiceCard").classList.toggle("hidden", S.paperStage !== "choice");
  $("manualSelectorSection").classList.toggle("hidden", S.paperStage !== "manual");
  $("autoConfigSection").classList.toggle("hidden", S.paperStage !== "auto");
  $("paperSetupWorkspace").classList.toggle("hidden", S.paperStage !== "setup");
  updateManualSelectionCounters();
}

$("chooseManualBtn").onclick = () => { S.paperStage = "manual"; syncPaperStageView(); renderManualSelector(); };
$("chooseAutoBtn").onclick = () => { S.paperStage = "auto"; syncPaperStageView(); syncModeInputs(); };
$("backToChoiceFromManual").onclick = $("backToChoiceFromAuto").onclick = $("backToChoiceFromSetup").onclick = () => {
  S.paperStage = "choice"; syncPaperStageView();
};
document.querySelectorAll("[data-toggle-wiz]").forEach(h => { h.onclick = () => h.parentElement.classList.toggle("collapsed"); });

function syncModeInputs() {
  const m = S.paperMode;
  $("mcqCountGroup").classList.toggle("hidden", m === "CQ");
  $("mcqCognitiveBox").classList.toggle("hidden", m === "CQ");
  $("cqCountGroup").classList.toggle("hidden", m === "MCQ");
  $("mixedSplitMode").parentElement.classList.toggle("hidden", m !== "CQ_MCQ");
}

document.querySelectorAll("[data-pmode]").forEach(btn => {
  btn.onclick = () => {
    S.paperMode = btn.dataset.pmode;
    document.querySelectorAll("[data-pmode]").forEach(b => b.classList.toggle("active", b === btn));
    syncModeInputs();
  };
});

function renderPaperSelectors() {
  const fill = (el, list, lbl) => {
    const v = el.value;
    el.innerHTML = `<option value="">${lbl}</option>` + list.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
    if (v) el.value = v;
  };
  fill($("pClass"), S.classes, "সব শ্রেণি");
  fill($("pSubject"), S.subjects, "বিষয় নির্বাচন করুন");
  fill($("mClass"), S.classes, "সব শ্রেণি");
  fill($("mSubject"), S.subjects, "সব বিষয়");
  fill($("mChapter"), S.chapters, "সব অধ্যায়");

  const boardOpts = `<option value="">সব বোর্ড</option>` + S.boards.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join("");
  $("pBoard").innerHTML = boardOpts;
  $("mBoard").innerHTML = boardOpts;
  $("pfBoard").innerHTML = boardOpts;
}

function renderManualSelector() {
  const cls = $("mClass").value, sub = $("mSubject").value, chap = $("mChapter").value;
  const type = $("mType").value, brd = $("mBoard").value, yr = $("mYear").value.trim();
  const diff = $("mDifficulty").value, term = $("mTagSearch").value.toLowerCase().trim();

  const list = S.questions.filter(q =>
    (!cls || String(q.classId) === String(cls)) &&
    (!sub || String(q.subjectId) === String(sub)) &&
    (!chap || String(q.chapterId) === String(chap)) &&
    (!type || q.type === type) &&
    (!brd || String(q.board || "").toLowerCase() === brd.toLowerCase()) &&
    (!yr || String(q.year || "") === yr) &&
    (!diff || q.difficulty === diff) &&
    (!term || [q.text, q.tags, q.board, q.year, chapName(q.chapterId)].join(" ").toLowerCase().includes(term))
  );

  $("manualEmpty").classList.toggle("hidden", list.length > 0);
  $("manualCardsContainer").innerHTML = list.map((q, idx) => {
    const checked = S.manualPickedIds.has(String(q.id));
    return `<label class="pick-q-card ${checked ? "checked" : ""}">
      <input type="checkbox" class="manual-pick-chk" value="${q.id}" ${checked ? "checked" : ""}>
      <div style="flex:1">
        <div class="rowbetween" style="margin-bottom:4px">
          <span><b>${idx + 1}. <span class="badge">${esc(q.type)}</span></b> • <small>${esc(chapName(q.chapterId))}</small></span>
          <small><b>${q.marks || 1} নম্বর</b> • ${esc(q.difficulty || "Medium")}</small>
        </div>
        <div>${esc(q.text).replace(/\n/g, "<br>")}</div>
      </div>
    </label>`;
  }).join("");
  renderMath($("manualCardsContainer"));

  document.querySelectorAll(".manual-pick-chk").forEach(chk => {
    chk.onchange = () => {
      if (chk.checked) S.manualPickedIds.add(chk.value);
      else S.manualPickedIds.delete(chk.value);
      chk.closest(".pick-q-card").classList.toggle("checked", chk.checked);
      updateManualSelectionCounters();
    };
  });
}

function updateManualSelectionCounters() {
  const cnt = S.manualPickedIds.size;
  if ($("paperSelectedBadge")) $("paperSelectedBadge").textContent = `নির্বাচিত প্রশ্ন: ${cnt}টি`;
  if ($("manualCountBtn")) $("manualCountBtn").textContent = cnt;
  if ($("manualFooterCount")) $("manualFooterCount").textContent = cnt;
}

["mClass", "mSubject", "mChapter", "mType", "mBoard", "mYear", "mDifficulty", "mTagSearch"].forEach(id => {
  $(id).addEventListener(id === "mYear" || id === "mTagSearch" ? "input" : "change", renderManualSelector);
});

function goToPaperSetupWithPicked() {
  if (!S.manualPickedIds.size) return msg("অনুগ্রহ করে অন্তত ১টি প্রশ্ন সিলেক্ট করুন।");
  S.paperQuestions = [...S.manualPickedIds].map(id => S.questions.find(q => String(q.id) === String(id))).filter(Boolean).map(q => ({ ...q, section: q.type }));
  S.manualBreaks.clear();
  S.paperStage = "setup";
  syncPaperStageView();
  renderPaper();
  renderSetupRightFilterList();
}
$("proceedToSetupBtn").onclick = $("proceedToSetupBtnBottom").onclick = goToPaperSetupWithPicked;

function renderSetupRightFilterList() {
  const term = ($("pfSearch")?.value || "").toLowerCase().trim();
  const brd = $("pfBoard")?.value || "", yr = ($("pfYear")?.value || "").trim();
  const diff = $("pfDifficulty")?.value || "", type = $("pfType")?.value || "";
  const matches = S.questions.filter(q =>
    (!term || [q.text, q.tags, q.board, q.year, chapName(q.chapterId)].join(" ").toLowerCase().includes(term)) &&
    (!brd || String(q.board || "").toLowerCase() === brd.toLowerCase()) &&
    (!yr || String(q.year || "") === yr) &&
    (!diff || q.difficulty === diff) &&
    (!type || q.type === type)
  ).slice(0, 25);

  $("pfResultsList").innerHTML = matches.length
    ? matches.map(q => `<div class="recent-item">
        <div><b>[${esc(q.type)}] ${esc(q.text).slice(0, 100)}</b><small>${esc(chapName(q.chapterId))} • ${q.board || "—"} ${q.tags ? `• #${esc(q.tags)}` : ""}</small></div>
        <button type="button" class="actionbtn primary" onclick="addFilteredQuestionToSetup('${q.id}')">+ যোগ</button>
      </div>`).join("")
    : `<div class="empty">ফিল্টার অনুযায়ী প্রশ্ন পাওয়া যায়নি।</div>`;
}
["pfSearch", "pfBoard", "pfYear", "pfDifficulty", "pfType"].forEach(id => {
  if ($(id)) $(id).addEventListener(id === "pfSearch" || id === "pfYear" ? "input" : "change", renderSetupRightFilterList);
});
window.addFilteredQuestionToSetup = id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  S.paperQuestions.push({ ...q, section: q.type });
  renderPaper();
  msg("প্রশ্নটি প্রশ্নপত্রে যুক্ত হয়েছে।");
};

function addChapterRule(chapterId = "", pct = 25) {
  const row = document.createElement("div");
  row.className = "rule";
  const subId = $("pSubject").value;
  const chaps = S.chapters.filter(c => !subId || String(c.subjectId) === String(subId));
  row.innerHTML = `<select class="rule-chapter"><option value="">অধ্যায় নির্বাচন</option>${chaps.map(c => `<option value="${c.id}" ${String(c.id) === String(chapterId) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
    <input class="rule-pct" type="number" min="0" max="100" value="${pct}"><button type="button">×</button>`;
  row.querySelector("button").onclick = () => row.remove();
  $("chapterRules").appendChild(row);
}
$("addChapterRule").onclick = () => addChapterRule();

$("paperLogoInput").onchange = async e => {
  const f = e.target.files[0];
  if (f) {
    const r = new FileReader();
    r.onload = () => { S.paperLogo = r.result; if (S.paperQuestions.length) renderPaper(); };
    r.readAsDataURL(f);
  }
};

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

$("generate").onclick = () => {
  const subjectId = $("pSubject").value, classId = $("pClass").value;
  if (!subjectId) return msg("অনুগ্রহ করে বিষয় নির্বাচন করুন।");
  const mcqTarget = S.paperMode === "CQ" ? 0 : (Number($("pMcqTarget").value) || 0);
  const cqTarget = S.paperMode === "MCQ" ? 0 : (Number($("pCqTarget").value) || 0);
  const pool = S.questions.filter(q => String(q.subjectId) === String(subjectId) && (!classId || !q.classId || String(q.classId) === String(classId)));
  const used = new Set();
  const pickedMcq = shuffle(pool.filter(q => q.type === "MCQ")).slice(0, mcqTarget).map(q => { used.add(String(q.id)); return { ...q, section: "MCQ" }; });
  const pickedCq = shuffle(pool.filter(q => q.type === "CQ" && !used.has(String(q.id)))).slice(0, cqTarget).map(q => ({ ...q, section: "CQ" }));
  S.paperQuestions = [...pickedMcq, ...pickedCq];
  S.manualBreaks.clear();
  S.paperStage = "setup";
  syncPaperStageView();
  renderPaper();
  renderSetupRightFilterList();
};

function buildQuestionBlockHtml(q, idx, serialStyle, optLayoutMode) {
  const qNumLabel = formatSerialNum(idx + 1, serialStyle);
  const optsClass = optLayoutMode === "stacked" ? "opts stacked" : "opts";
  return `<div class="qblock" draggable="true" data-pidx="${idx}">
    <span class="qtools">
      <button type="button" onclick="replacePaperQ(${idx})" title="বদলান">🔄</button>
      <button type="button" onclick="removePaperQ(${idx})" title="Remove">✕</button>
    </span>
    <span class="qtitle"><b>${qNumLabel}.</b> <span contenteditable="true" onblur="syncEditedQText(${idx}, this)">${esc(q.text).replace(/\n/g, "<br>")}</span></span> <small>[${formatSerialNum(q.marks || 1, serialStyle)}]</small>
    ${q.options?.length ? `<div class="${optsClass}">${q.options.map((o, j) => `<div><b>${getOptLabel(j, serialStyle)}</b> ${esc(o.text)}</div>`).join("")}</div>` : ""}
    ${q.subQuestions?.length ? `<div class="subqs">${q.subQuestions.map(s => `<div><b>(${esc(s.label)})</b> ${esc(s.text)} [${formatSerialNum(s.marks, serialStyle)}]</div>`).join("")}</div>` : ""}
  </div>`;
}

function renderPaper() {
  const preview = $("paperPreview");
  const size = $("paperSize").value.toLowerCase(), orient = $("paperOrientation").value;
  const serialStyle = $("optSerialStyle").value, optLayoutMode = $("optLayoutMode").value;
  const col = Number($("paperColumns").value) || 2, align = $("paperAlign").value, fontSize = $("paperFontSize").value;
  const colRule = $("colLineStyle").value === "none" ? "none" : $("colLineStyle").value.replace(/^\d+(\.\d+)?px/, $("colLineWidth").value);

  preview.className = `paperpreview ${size} ${orient}`;
  preview.style.fontFamily = $("paperFont").value;
  $("paperStatsStrip").classList.remove("hidden");
  $("paperStatsStrip").innerHTML = `<span>মোট প্রশ্ন: <b>${S.paperQuestions.length}টি</b></span><span>কলাম: <b>${col}</b></span>`;

  let inner = "", lastSec = "";
  S.paperQuestions.forEach((q, idx) => {
    if (S.manualBreaks.has(idx)) inner += `<div class="page-break-marker">--- নতুন পেজ ---</div>`;
    if (q.section !== lastSec) {
      lastSec = q.section;
      inner += `<div class="sectionhead" contenteditable="true">${lastSec === "MCQ" ? "বহুনির্বাচনী প্রশ্ন (MCQ)" : "সৃজনশীল প্রশ্ন (CQ)"}</div>`;
    }
    inner += buildQuestionBlockHtml(q, idx, serialStyle, optLayoutMode);
  });

  preview.innerHTML = `<div class="paperhead">
    ${S.paperLogo ? `<img src="${S.paperLogo}" class="paper-logo">` : ""}
    <h2 contenteditable="true" id="editableInst">${esc($("pInstitution").value)}</h2>
    <h3 contenteditable="true" id="editableExam">${esc($("pExam").value)} — ${esc($("pExamYear").value)}</h3>
    <div class="paper-meta-row" contenteditable="true">
      <span>শ্রেণি: ${esc(clsName($("pClass").value))}</span>
      <span>বিষয়: ${esc(subjName($("pSubject").value))}</span>
      <span>সময়: ${esc($("pTime").value)}</span>
      <span>পূর্ণমান: ${esc($("pMarks").value)}</span>
    </div>
    <div class="paper-inst" contenteditable="true" id="editableInstNote">${esc($("pInstructions").value)}</div>
  </div><div class="paperbody" style="column-count:${col};column-rule:${colRule};text-align:${align};font-size:${fontSize}pt">${inner}</div>`;
  renderMath(preview);
}

window.syncEditedQText = (idx, el) => { if (S.paperQuestions[idx]) S.paperQuestions[idx].text = el.innerText.trim(); };
window.removePaperQ = idx => { S.paperQuestions.splice(idx, 1); renderPaper(); };
$("insertPageBreakBtn").onclick = () => { if (S.paperQuestions.length > 1) { S.manualBreaks.add(Math.floor(S.paperQuestions.length / 2)); renderPaper(); } };

window.replacePaperQ = idx => {
  const cur = S.paperQuestions[idx];
  if (!cur) return;
  S.replacingIndex = idx;
  const pool = S.questions.filter(q => q.type === cur.type && String(q.subjectId) === String(cur.subjectId) && String(q.id) !== String(cur.id));
  $("replaceContextInfo").textContent = `${subjName(cur.subjectId)} • ${chapName(cur.chapterId)} (${pool.length}টি প্রশ্ন)`;
  $("replaceCandidatesList").innerHTML = pool.map(q => `<div class="replace-item">
    <div><b>${esc(q.text)}</b><br><small>${chapName(q.chapterId)}</small></div>
    <button type="button" class="primary" onclick="confirmReplaceCandidate('${q.id}')">এই প্রশ্ন নিন</button>
  </div>`).join("") || `<div class="empty">বদলানোর মতো প্রশ্ন নেই।</div>`;
  $("replaceModal").classList.remove("hidden");
};
window.confirmReplaceCandidate = candId => {
  const cand = S.questions.find(q => String(q.id) === String(candId));
  if (cand && S.paperQuestions[S.replacingIndex]) {
    S.paperQuestions[S.replacingIndex] = { ...cand, section: S.paperQuestions[S.replacingIndex].section };
    $("replaceModal").classList.add("hidden");
    renderPaper();
  }
};
$("closeReplaceModal").onclick = () => $("replaceModal").classList.add("hidden");

["paperFont", "optLayoutMode", "optSerialStyle", "paperColumns", "colLineStyle", "colLineWidth", "paperSize", "paperOrientation", "paperAlign", "paperFontSize", "pInstitution", "pExam", "pExamYear", "pTime", "pMarks", "pInstructions"].forEach(id => {
  $(id).addEventListener(id.startsWith("p") && !id.startsWith("paper") ? "input" : "change", () => { if (S.paperQuestions.length) renderPaper(); });
});

$("clearPaperBtn").onclick = () => { S.paperQuestions = []; S.manualPickedIds.clear(); updateManualSelectionCounters(); $("paperPreview").innerHTML = `<div class="placeholder"><div>📄</div><b>রিসেট করা হয়েছে</b></div>`; };
$("printPaper").onclick = () => window.print();

/* Bangla-Safe DOCX & PDF Export */
$("downloadDocxBtn").onclick = () => {
  if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
  const serialStyle = $("optSerialStyle").value;
  const col = Number($("paperColumns").value) || 2;
  const fontSize = $("paperFontSize").value || "12";
  const inst = $("editableInst")?.innerText.trim() || $("pInstitution").value;
  const exam = $("editableExam")?.innerText.trim() || $("pExam").value;
  const note = $("editableInstNote")?.innerText.trim() || $("pInstructions").value;

  const qHtml = S.paperQuestions.map((q, idx) => {
    const num = formatSerialNum(idx + 1, serialStyle);
    const opts = Array.isArray(q.options) ? `<div style="margin-left:14pt;margin-top:3pt;">${q.options.map((o, j) => `<div><b>${esc(getOptLabel(j, serialStyle))}</b> ${esc(o.text)}</div>`).join("")}</div>` : "";
    const subs = Array.isArray(q.subQuestions) ? `<div style="margin-left:14pt;margin-top:3pt;">${q.subQuestions.map(s => `<div><b>(${esc(s.label)})</b> ${esc(s.text)}</div>`).join("")}</div>` : "";
    return `<div style="margin-bottom:8pt;line-height:1.45;"><div><b>${esc(num)}.</b> ${esc(q.text).replace(/\n/g, "<br>")} <b>[${formatSerialNum(q.marks || 1, serialStyle)}]</b></div>${opts}${subs}</div>`;
  }).join("");

  const docHtml = `<html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
    <head><meta http-equiv="Content-Type" content="text/html; charset=utf-8"><style>
      @page WordSection1 { size: 210mm 297mm; margin: 0.6in; mso-columns: ${col} even 0.25in; }
      body, div { font-family: 'Kalpurush', 'Hind Siliguri', sans-serif !important; font-size: ${fontSize}pt; color: #000; }
      .hdr { text-align: center; border-bottom: 1.5pt solid #000; padding-bottom: 6pt; margin-bottom: 10pt; }
    </style></head><body><div class="WordSection1">
      <div class="hdr"><h2 style="margin:0">${esc(inst)}</h2><h3 style="margin:2pt 0">${esc(exam)}</h3><div style="font-size:10.5pt">${esc(note)}</div></div>
      ${qHtml}
    </div></body></html>`;

  const blob = new Blob(["\ufeff", docHtml], { type: "application/msword;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${(exam || "Question_Paper").replace(/[^\w\u0980-\u09FF]+/g, "_")}.docx`;
  a.click();
};

$("downloadPdfBtn").onclick = async () => {
  if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
  if (!window.html2pdf) return window.print();
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-10000px;top:0;width:205mm;background:#fff;padding:8mm;";
  const clone = $("paperPreview").cloneNode(true);
  clone.querySelectorAll(".qtools").forEach(x => x.remove());
  clone.style.cssText += "border:none;padding:0;max-width:100%;min-height:auto;";
  host.appendChild(clone);
  document.body.appendChild(host);
  try {
    await html2pdf().set({
      margin: [8, 8, 8, 8],
      filename: "Question_Paper.pdf",
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, letterRendering: true },
      jsPDF: { unit: "mm", format: $("paperSize").value.toLowerCase(), orientation: $("paperOrientation").value }
    }).from(clone).save();
    msg("PDF ডাউনলোড সম্পন্ন হয়েছে!");
  } finally {
    host.remove();
  }
};

$("savePaper").onclick = async () => {
  if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
  if (S.api) {
    await api("savePaper", {
      title: $("editableExam")?.innerText || $("pExam").value,
      subjectId: $("pSubject").value,
      classId: $("pClass").value,
      items: S.paperQuestions.map((q, i) => ({ questionId: q.id, section: q.section, order: i + 1, marks: q.marks || 1 }))
    });
    await refresh();
  }
  msg("প্রশ্নপত্র সংরক্ষিত হয়েছে।");
};

/* 5. MODERN MODEL TEST CARDS + ICONIC EXPLANATION BOX + LEADERBOARD */
function renderMockSelectors() {
  const fill = (el, list, lbl) => {
    const v = el.value;
    el.innerHTML = `<option value="">${lbl}</option>` + list.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
    if (v) el.value = v;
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
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

$("startMockTestBtn").onclick = () => {
  const candidateName = ($("mtCandidateName").value || "").trim();
  if (!candidateName) return msg("মডেল টেস্ট শুরু করার আগে অনুগ্রহ করে আপনার নাম লিখুন।");

  const cls = $("mtClass").value, sub = $("mtSubject").value, chap = $("mtChapter").value;
  const count = Math.max(1, Number($("mtCount").value) || 10);
  const mins = Math.max(1, Number($("mtMinutes").value) || 10);

  let pool = S.questions.filter(q =>
    q.type === "MCQ" && Array.isArray(q.options) && q.options.length > 0 &&
    (!cls || String(q.classId) === String(cls)) &&
    (!sub || String(q.subjectId) === String(sub)) &&
    (!chap || String(q.chapterId) === String(chap))
  );
  if (!pool.length) pool = S.questions.filter(q => q.type === "MCQ" && Array.isArray(q.options) && q.options.length > 0);
  if (!pool.length) return msg("অপশনসহ কোনো MCQ প্রশ্ন পাওয়া যায়নি।");

  const picked = shuffle(pool).slice(0, Math.min(count, pool.length));
  S.mock = {
    candidateName,
    chapterLabel: chap ? chapName(chap) : (sub ? subjName(sub) : "সব অধ্যায়"),
    questions: picked,
    answers: {},
    secondsLeft: mins * 60,
    totalSeconds: mins * 60,
    timerId: null
  };

  $("mockConfigCard").classList.add("hidden");
  $("mockResultCard").classList.add("hidden");
  $("mockExamArena").classList.remove("hidden");
  $("mockExamTitle").textContent = `মডেল টেস্ট — ${S.mock.chapterLabel}`;
  $("mockExamMeta").textContent = `পরীক্ষার্থী: ${candidateName} • মোট প্রশ্ন: ${picked.length}টি • সময়: ${mins} মিনিট`;

  renderMockArena();
  startMockTimer();
};

function startMockTimer() {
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
}

function renderMockArena() {
  $("mockQuestionsList").innerHTML = S.mock.questions.map((q, qIdx) => {
    const chosen = S.mock.answers[qIdx];
    return `<div class="modern-q-card">
      <div class="mock-q-top">
        <span class="mock-q-num">প্রশ্ন ${formatSerialNum(qIdx + 1, "bn")}</span>
        <span class="badge">${esc(chapName(q.chapterId) || "MCQ")} • ${q.marks || 1} মার্ক</span>
      </div>
      <div class="mock-q-stem">${esc(q.text).replace(/\n/g, "<br>")}</div>
      <div class="mock-opts-grid">
        ${q.options.map((opt, oIdx) => `<button type="button" class="mock-opt-btn ${chosen === oIdx ? "selected" : ""}" onclick="selectMockOption(${qIdx}, ${oIdx})">
          <b>${getOptLabel(oIdx, "bn")}</b> <span>${esc(opt.text)}</span>
        </button>`).join("")}
      </div>
    </div>`;
  }).join("");
  renderMath($("mockQuestionsList"));
}

window.selectMockOption = (qIdx, oIdx) => { S.mock.answers[qIdx] = oIdx; renderMockArena(); };

function submitMockExam(autoSubmitted = false) {
  if (S.mock.timerId) { clearInterval(S.mock.timerId); S.mock.timerId = null; }

  let correctCnt = 0, wrongCnt = 0, skippedCnt = 0;
  const reviewHtml = S.mock.questions.map((q, qIdx) => {
    const userPick = S.mock.answers[qIdx];
    const correctIdx = q.options.findIndex(o => Boolean(o.correct));
    const effectiveCorrect = correctIdx >= 0 ? correctIdx : 0;

    let badgeHtml = "";
    if (userPick === undefined) {
      skippedCnt++;
      badgeHtml = `<span class="badge" style="background:#fef3c7;color:#92400e">উত্তর দেওয়া হয়নি</span>`;
    } else if (userPick === effectiveCorrect) {
      correctCnt++;
      badgeHtml = `<span class="badge" style="background:#dcfce7;color:#166534">সঠিক উত্তর ✓</span>`;
    } else {
      wrongCnt++;
      badgeHtml = `<span class="badge" style="background:#fee2e2;color:#991b1b">ভুল উত্তর ✕</span>`;
    }

    const expText = q.explanation && String(q.explanation).trim()
      ? esc(q.explanation)
      : `সঠিক উত্তর হলো <b>${getOptLabel(effectiveCorrect, "bn")} ${esc(q.options[effectiveCorrect]?.text || "")}</b>।`;

    return `<div class="modern-q-card">
      <div class="mock-q-top">
        <span class="mock-q-num">প্রশ্ন ${formatSerialNum(qIdx + 1, "bn")}</span>
        ${badgeHtml}
      </div>
      <div class="mock-q-stem">${esc(q.text).replace(/\n/g, "<br>")}</div>
      <div class="mock-opts-grid">
        ${q.options.map((opt, oIdx) => {
          let cls = "mock-opt-btn";
          if (oIdx === effectiveCorrect) cls += " correct";
          else if (userPick === oIdx && oIdx !== effectiveCorrect) cls += " wrong";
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

  const totalQ = S.mock.questions.length;
  const pct = totalQ ? Math.round((correctCnt / totalQ) * 100) : 0;
  S.leaderboard.unshift({
    name: S.mock.candidateName,
    scope: S.mock.chapterLabel,
    score: correctCnt,
    total: totalQ,
    pct,
    date: new Date().toLocaleString("bn-BD")
  });
  S.leaderboard = S.leaderboard.slice(0, 50);
  saveLocalExtras();
  renderLeaderboard();
  renderRecent();

  $("mockExamArena").classList.add("hidden");
  $("mockResultCard").classList.remove("hidden");
  $("mockScoreSummary").innerHTML = `${autoSubmitted ? "সময় শেষ হওয়ায় সাবমিট হয়েছে। " : ""}পরীক্ষার্থী: <b>${esc(S.mock.candidateName)}</b> • স্কোর: <b style="color:#15803d">${correctCnt}/${totalQ} (${pct}%)</b> • ভুল: <b style="color:#b91c1c">${wrongCnt}</b> • বাদ: <b>${skippedCnt}</b>`;
  $("mockReviewList").innerHTML = reviewHtml;
  renderMath($("mockReviewList"));
}

function renderLeaderboard() {
  const body = $("leaderboardBody");
  if (!body) return;
  if (!S.leaderboard.length) {
    body.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#64748b">এখনো কোনো মডেল টেস্ট লিডারবোর্ড হিস্ট্রি নেই।</td></tr>`;
    return;
  }
  const sorted = [...S.leaderboard].sort((a, b) => b.pct - a.pct || b.score - a.score);
  body.innerHTML = sorted.map((row, idx) => `<tr>
    <td><b>#${idx + 1}</b></td>
    <td><b>${esc(row.name)}</b></td>
    <td>${esc(row.scope)}</td>
    <td><b>${row.score} / ${row.total}</b></td>
    <td><span class="badge">${row.pct}%</span></td>
    <td><small>${esc(row.date)}</small></td>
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

/* 6. ACADEMIC SETUP & SETTINGS */
function renderSetup() {
  const tab = S.tab;
  const headers = {
    classes: ["শ্রেণি", "স্তর", "বিভাগ"],
    subjects: ["বিষয়", "কোড", "শ্রেণি"],
    chapters: ["অধ্যায়", "বিষয়", "নম্বর"],
    topics: ["টপিক", "অধ্যায়"],
    boards: ["বোর্ড", "কোড"]
  };
  $("setupTitle").textContent = tab.toUpperCase();
  $("setupHead").innerHTML = "<tr>" + headers[tab].map(x => `<th>${x}</th>`).join("") + "<th>অ্যাকশন</th></tr>";
  const list = S[tab] || [];
  $("setupRows").innerHTML = list.map(x => {
    const vals = tab === "classes" ? [x.name, x.level, x.group]
      : tab === "subjects" ? [x.name, x.code, clsName(x.classId)]
      : tab === "chapters" ? [x.name, subjName(x.subjectId), x.number]
      : tab === "topics" ? [x.name, chapName(x.chapterId)]
      : [x.name, x.code];
    return `<tr>${vals.map(v => `<td>${esc(v || "—")}</td>`).join("")}
      <td><button class="actionbtn" onclick="openAcademic('${tab}','${x.id}')">এডিট</button></td></tr>`;
  }).join("");
  $("setupEmpty").classList.toggle("hidden", list.length > 0);
}

document.querySelectorAll("[data-tab]").forEach(b => {
  b.onclick = () => {
    S.tab = b.dataset.tab;
    document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === b));
    renderSetup();
  };
});

window.openAcademic = (tab, id = null) => {
  const x = id ? S[tab].find(i => String(i.id) === String(id)) : {};
  $("academicModalTitle").textContent = (id ? "সম্পাদনা: " : "নতুন যুক্ত করুন: ") + tab;
  $("academicForm").dataset.tab = tab;
  $("academicForm").dataset.id = id || "";
  let html = `<div class="formgroup"><label>নাম *</label><input name="name" value="${esc(x.name || "")}" required></div>`;
  if (tab === "classes") html += `<div class="formgroup"><label>স্তর</label><input name="level" value="${esc(x.level || "")}"></div><div class="formgroup"><label>বিভাগ</label><input name="group" value="${esc(x.group || "")}"></div>`;
  else if (tab === "subjects") html += `<div class="formgroup"><label>কোড</label><input name="code" value="${esc(x.code || "")}"></div><div class="formgroup"><label>শ্রেণি</label><select name="classId"><option value="">সকল</option>${S.classes.map(c => `<option value="${c.id}" ${String(x.classId) === String(c.id) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>`;
  else if (tab === "chapters") html += `<div class="formgroup"><label>বিষয় *</label><select name="subjectId" required><option value="">নির্বাচন করুন</option>${S.subjects.map(s => `<option value="${s.id}" ${String(x.subjectId) === String(s.id) ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></div><div class="formgroup"><label>নম্বর</label><input name="number" type="number" value="${esc(x.number || "")}"></div>`;
  else if (tab === "topics") html += `<div class="formgroup"><label>অধ্যায় *</label><select name="chapterId" required><option value="">নির্বাচন করুন</option>${S.chapters.map(c => `<option value="${c.id}" ${String(x.chapterId) === String(c.id) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>`;
  else if (tab === "boards") html += `<div class="formgroup"><label>কোড</label><input name="code" value="${esc(x.code || "")}"></div>`;
  $("academicFields").innerHTML = html;
  $("academicModal").classList.remove("hidden");
};

$("addAcademic").onclick = () => window.openAcademic(S.tab);
$("closeAcademic").onclick = $("cancelAcademic").onclick = () => $("academicModal").classList.add("hidden");

$("academicForm").onsubmit = async e => {
  e.preventDefault();
  const f = e.currentTarget;
  const data = Object.fromEntries(new FormData(f).entries());
  if (S.api) {
    await api("saveAcademic", { entity: f.dataset.tab, id: f.dataset.id, data });
    await refresh();
  } else {
    const arr = S[f.dataset.tab];
    if (f.dataset.id) {
      const idx = arr.findIndex(i => String(i.id) === String(f.dataset.id));
      if (idx > -1) arr[idx] = { ...arr[idx], ...data };
    } else {
      arr.push({ id: f.dataset.tab + "_" + Date.now(), ...data });
    }
    renderAll();
  }
  $("academicModal").classList.add("hidden");
  msg("সফলভাবে সংরক্ষিত হয়েছে।");
};

$("saveUrl").onclick = () => { S.api = $("apiUrl").value.trim(); localStorage.setItem("qbp_api", S.api); msg("Web App URL সংরক্ষিত হয়েছে।"); };
$("testUrl").onclick = async () => { S.api = $("apiUrl").value.trim(); localStorage.setItem("qbp_api", S.api); await refresh(); };

$("backupJsonBtn").onclick = () => {
  const blob = new Blob([JSON.stringify({ questions: S.questions, pendingQuestions: S.pendingQuestions, leaderboard: S.leaderboard }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `QuestionBankPro_Backup_${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
};

$("backupAll").onclick = () => {
  if (!window.XLSX) return msg("Excel লাইব্রেরি লোড হয়নি।");
  const ws = XLSX.utils.json_to_sheet(S.questions), wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "AllQuestions");
  XLSX.writeFile(wb, "QuestionBankPro_All_Backup.xlsx");
};

$("restoreJsonBtn").onclick = () => $("restoreFileInput").click();
$("restoreFileInput").onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const json = JSON.parse(await file.text());
    if (Array.isArray(json.questions)) S.questions = json.questions;
    if (Array.isArray(json.pendingQuestions)) S.pendingQuestions = json.pendingQuestions;
    if (Array.isArray(json.leaderboard)) S.leaderboard = json.leaderboard;
    saveLocalExtras();
    renderAll();
    msg("ব্যাকআপ রিস্টোর সম্পন্ন হয়েছে!");
  } catch (err) {
    msg(err.message);
  } finally {
    e.target.value = "";
  }
};

$("lang").onclick = () => {
  S.lang = S.lang === "bn" ? "en" : "bn";
  localStorage.setItem("qbp_lang", S.lang);
  document.querySelectorAll("[data-en][data-bn]").forEach(x => (x.textContent = x.dataset[S.lang]));
  $("lang").textContent = S.lang === "bn" ? "English" : "বাংলা";
};

$("apiUrl").value = S.api;
loadLocalExtras();
syncPaperStageView();
syncModeInputs();
applyAdminUI();
if (S.api) refresh(); else { conn(false, "সংযুক্ত নয়"); renderAll(); }
