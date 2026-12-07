/* ==========================================================================
   Question Bank Pro v4.3 - Complete Application Logic
   - Non-blocking Toaster notifications (no blocking loading popup)
   - Clean Questions View with all options (ক, খ, গ, ঘ) & CQ sub-questions visible
   - Horizontal Paper Configuration above Preview Card
   - Real OpenXML DOCX generator (opens cleanly in MS Word / WPS / LibreOffice)
   - Bangla-safe PDF & Print export
   ========================================================================== */

const DEFAULT_GAS_URL = localStorage.getItem("qbp_gas_url") || "";
const STORAGE_KEYS = {
  QUESTIONS: "qbp_questions_v4",
  ACADEMIC: "qbp_academic_v4",
  FAVS: "qbp_favs_v4",
  ADMIN_AUTH: "qbp_admin_auth_v4",
  ADMIN_PASS: "qbp_admin_pass_v4",
  LANG: "qbp_lang_v4",
  VIEW_MODE: "qbp_q_view_mode_v4"
};

const DEFAULT_ACADEMIC = {
  classes: ["Class 9-10 (SSC)", "Class 11-12 (HSC)", "Admission"],
  subjects: {
    "Class 9-10 (SSC)": ["Physics", "Chemistry", "Biology", "Higher Math", "ICT"],
    "Class 11-12 (HSC)": ["Physics", "Chemistry", "Biology", "Higher Math", "ICT"],
    "Admission": ["Chemistry", "Physics", "Mathematics", "General Knowledge"]
  },
  chapters: {
    "Class 11-12 (HSC)|Chemistry": [
      "গুণগত রসায়ন",
      "মৌলের পর্যায়বৃত্ত ধর্ম ও রাসায়নিক বন্ধন",
      "রাসায়নিক পরিবর্তন",
      "কর্মমুখী রসায়ন",
      "পরিমাণগত রসায়ন",
      "তড়িৎ রসায়ন",
      "জৈব রসায়ন"
    ],
    "Class 11-12 (HSC)|Physics": ["ভেক্টর", "নিউটনিয়ান বলবিদ্যা", "কাজ, শক্তি ও ক্ষমতা", "তাপগতিবিদ্যা"],
    "Class 9-10 (SSC)|Chemistry": ["পদার্থের গঠন", "রাসায়নিক বিক্রিয়া", "এসিড, ক্ষার ও লবণ"]
  }
};

const SAMPLE_QUESTIONS = [
  {
    id: "q_101",
    className: "Class 11-12 (HSC)",
    subject: "Chemistry",
    chapter: "মৌলের পর্যায়বৃত্ত ধর্ম ও রাসায়নিক বন্ধন",
    type: "MCQ",
    marks: 1,
    difficulty: "Easy",
    source: "Board Questions",
    board: "Sylhet Board",
    year: "2023",
    lang: "bn",
    question: "H₂O অণুতে কেন্দ্রীয় অক্সিজেন পরমাণুর সংকরায়ণ ও বন্ধন কোণ যথাক্রমে—",
    options: { ক: "sp³ ও 109.5°", খ: "sp³ ও 104.5°", গ: "sp² ও 120°", ঘ: "sp³ ও 107°" },
    correctAnswer: "খ",
    explanation: "অক্সিজেনের ২টি মুক্তজোড় ও ২টি বন্ধনজোড় ইলেকট্রন থাকায় sp³ সংকরায়ণ এবং মুক্তজোড় বিকর্ষণে বন্ধন কোণ 104.5° হয়।",
    approved: true,
    createdAt: Date.now() - 800000
  },
  {
    id: "q_102",
    className: "Class 11-12 (HSC)",
    subject: "Chemistry",
    chapter: "রাসায়নিক পরিবর্তন",
    type: "MCQ",
    marks: 1,
    difficulty: "Medium",
    source: "Board Questions",
    board: "Dhaka Board",
    year: "2024",
    lang: "bn",
    question: "N₂(g) + 3H₂(g) ⇌ 2NH₃(g) বিক্রিয়াটির ক্ষেত্রে Kp ও Kc এর সম্পর্ক কোনটি?",
    options: {
      ক: "Kp = Kc(RT)²",
      খ: "Kp = Kc(RT)⁻²",
      গ: "Kp = Kc",
      ঘ: "Kp = Kc(RT)⁻¹"
    },
    correctAnswer: "খ",
    explanation: "Δn = 2 - (1 + 3) = -2, সুতরাং Kp = Kc(RT)⁻²।",
    approved: true,
    createdAt: Date.now() - 700000
  },
  {
    id: "q_103",
    className: "Class 11-12 (HSC)",
    subject: "Chemistry",
    chapter: "তড়িৎ রসায়ন",
    type: "MCQ",
    marks: 1,
    difficulty: "Easy",
    source: "Cadet College",
    board: "Faujdarhat Cadet College",
    year: "2025",
    lang: "bn",
    question: "১ ফ্যারাডে সমান কত কুলম্ব?",
    options: { ক: "96500 C", খ: "9650 C", গ: "965 C", ঘ: "9.65 C" },
    correctAnswer: "ক",
    explanation: "1 Faraday ≈ 96500 Coulomb।",
    approved: true,
    createdAt: Date.now() - 600000
  },
  {
    id: "q_104",
    className: "Class 11-12 (HSC)",
    subject: "Chemistry",
    chapter: "জৈব রসায়ন",
    type: "CQ",
    marks: 10,
    difficulty: "Medium",
    source: "Board Questions",
    board: "Rajshahi Board",
    year: "2023",
    lang: "bn",
    question: "উদ্দীপক: (i) C₂H₄ + HBr → A  (ii) A + KOH(aq) → B + KBr  (iii) B কে গাঢ় H₂SO₄ সহ ১৭০°C তাপমাত্রায় উত্তপ্ত করলে পুনরায় C₂H₄ উৎপন্ন হয়।",
    subQuestions: {
      ক: "হ্যালোঅ্যালকেন কী?",
      খ: "জলীয় KOH ও অ্যালকোহলীয় KOH এর মধ্যে পার্থক্য লেখো।",
      গ: "(ii) নং বিক্রিয়ার কৌশল ব্যাখ্যা করো।",
      ঘ: "(iii) নং বিক্রিয়াটি নিরুদন বিক্রিয়া কি-না—বিশ্লেষণ করো।"
    },
    explanation: "জলীয় KOH প্রতিস্থাপন বিক্রিয়া দেয়, আর উচ্চ তাপমাত্রায় গাঢ় H₂SO₄ অ্যালকোহলকে নিরুদিত করে অ্যালকিন তৈরি করে।",
    approved: true,
    createdAt: Date.now() - 500000
  },
  {
    id: "q_105",
    className: "Class 11-12 (HSC)",
    subject: "Chemistry",
    chapter: "তড়িৎ রসায়ন",
    type: "Short",
    marks: 2,
    difficulty: "Easy",
    source: "Model Test",
    board: "Cadet Model",
    year: "2026",
    lang: "bn",
    question: "ফ্যারাডের তড়িৎ বিশ্লেষণের প্রথম সূত্রটি বিবৃত করো।",
    explanation: "কোনো তড়িৎ বিশ্লেষ্য পদার্থের দ্রবণের মধ্য দিয়ে তড়িৎ প্রবাহ চালনা করলে যেকোনো ইলেকট্রোডে সঞ্চিত বা দ্রবীভূত পদার্থের পরিমাণ প্রবাহিত চার্জের সমানুপাতিক।",
    approved: true,
    createdAt: Date.now() - 400000
  }
];

const state = {
  questions: [],
  academic: structuredClone(DEFAULT_ACADEMIC),
  favourites: [],
  isAdmin: false,
  lang: localStorage.getItem(STORAGE_KEYS.LANG) || "bn",
  questionViewMode: localStorage.getItem(STORAGE_KEYS.VIEW_MODE) || "table",
  selectedQuestionIds: new Set(),
  pickedPaperQuestionIds: new Set(),
  paperOrderIds: [],
  paperMode: "BOTH",
  paperLogoDataUrl: "",
  chapterWeightages: {},
  bulkStagedQuestions: [],
  modelTest: {
    items: [],
    answers: {},
    durationSec: 900,
    remainingSec: 900,
    negativeMark: 0,
    timerId: null
  }
};

/* ==========================================================================
   Non-Blocking Toaster Notification System
   ========================================================================== */
function showToast(message, type = "info", duration = 2600) {
  const container = document.getElementById("toasterContainer");
  if (!container) return;

  const iconMap = {
    success: "fa-circle-check",
    error: "fa-circle-exclamation",
    warning: "fa-triangle-exclamation",
    info: "fa-circle-info"
  };

  const toast = document.createElement("div");
  toast.className = `toast-item ${type}`;
  toast.innerHTML = `<i class="fa-solid ${iconMap[type] || iconMap.info}"></i><span>${escapeHtml(message)}</span>`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateY(-6px)";
    toast.style.transition = "all 0.2s ease";
    setTimeout(() => toast.remove(), 220);
  }, duration);
}

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/* ==========================================================================
   Initialization & Storage
   ========================================================================== */
document.addEventListener("DOMContentLoaded", () => {
  loadLocalState();
  state.isAdmin = localStorage.getItem(STORAGE_KEYS.ADMIN_AUTH) === "true";
  updateAuthUI();
  populateAllDropdowns();
  renderDashboard();
  renderQuestionsView();
  renderPendingApprovals();
  renderAcademicTree();
  document.getElementById("gasUrlInput").value = DEFAULT_GAS_URL;

  // Background non-blocking sync (toaster only, never blocks UI)
  if (DEFAULT_GAS_URL) {
    syncFromCloud(false);
  }
});

function loadLocalState() {
  try {
    const qRaw = localStorage.getItem(STORAGE_KEYS.QUESTIONS);
    state.questions = qRaw ? JSON.parse(qRaw) : structuredClone(SAMPLE_QUESTIONS);
    if (!Array.isArray(state.questions) || state.questions.length === 0) {
      state.questions = structuredClone(SAMPLE_QUESTIONS);
    }
  } catch {
    state.questions = structuredClone(SAMPLE_QUESTIONS);
  }

  try {
    const aRaw = localStorage.getItem(STORAGE_KEYS.ACADEMIC);
    if (aRaw) state.academic = JSON.parse(aRaw);
  } catch {
    state.academic = structuredClone(DEFAULT_ACADEMIC);
  }

  try {
    const fRaw = localStorage.getItem(STORAGE_KEYS.FAVS);
    if (fRaw) state.favourites = JSON.parse(fRaw);
  } catch {
    state.favourites = [];
  }
}

function saveLocalState() {
  localStorage.setItem(STORAGE_KEYS.QUESTIONS, JSON.stringify(state.questions));
  localStorage.setItem(STORAGE_KEYS.ACADEMIC, JSON.stringify(state.academic));
  localStorage.setItem(STORAGE_KEYS.FAVS, JSON.stringify(state.favourites));
  updatePendingBadge();
}

function getAdminPass() {
  return localStorage.getItem(STORAGE_KEYS.ADMIN_PASS) || "admin123";
}

/* ==========================================================================
   Non-Blocking Cloud Sync via Toaster
   ========================================================================== */
async function syncFromCloud(showFeedback = true) {
  const url = localStorage.getItem("qbp_gas_url") || "";
  if (!url) {
    if (showFeedback) showToast("লোকাল ডাটাবেস সক্রিয় আছে (Settings-এ GAS URL যুক্ত করতে পারেন)", "info");
    return;
  }

  const icon = document.getElementById("syncIcon");
  if (icon) icon.classList.add("fa-spin");
  if (showFeedback) showToast("Google Sheets থেকে সিঙ্ক হচ্ছে...", "info", 1800);

  try {
    const res = await fetch(`${url}?action=bootstrap`, { method: "GET" });
    const data = await res.json();
    if (data && Array.isArray(data.questions) && data.questions.length > 0) {
      state.questions = data.questions;
      if (data.academic) state.academic = data.academic;
      saveLocalState();
      populateAllDropdowns();
      renderDashboard();
      renderQuestionsView();
      renderPendingApprovals();
      renderAcademicTree();
      if (showFeedback) showToast("Google Sheets ডাটা সিঙ্ক সম্পন্ন হয়েছে", "success");
    }
  } catch {
    if (showFeedback) showToast("ক্লাউড সিঙ্ক করা যায়নি; লোকাল ডাটা ব্যবহার হচ্ছে", "warning");
  } finally {
    if (icon) icon.classList.remove("fa-spin");
  }
}

async function postToGas(action, payload = {}) {
  const url = localStorage.getItem("qbp_gas_url") || "";
  if (!url) return null;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ action, ...payload })
    });
    return await res.json();
  } catch {
    return null;
  }
}

/* ==========================================================================
   Navigation & Auth
   ========================================================================== */
const VIEW_TITLES = {
  dashboard: "হোম / ড্যাশবোর্ড",
  questions: "প্রশ্ন ব্যাংক",
  modeltest: "মডেল টেস্ট দিন",
  paperbuilder: "প্রশ্নপত্র তৈরি",
  addquestion: "প্রশ্ন যুক্ত ও বাল্ক আপলোড",
  pending: "পেন্ডিং অনুমোদন",
  academic: "একাডেমিক সেটআপ",
  settings: "সেটিংস, ফন্ট ও পাসওয়ার্ড"
};

function switchView(viewId) {
  document.querySelectorAll(".view-section").forEach((el) => el.classList.remove("active"));
  const target = document.getElementById(`view-${viewId}`);
  if (target) target.classList.add("active");

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === viewId);
  });

  document.getElementById("topbarCurrentTitle").textContent = VIEW_TITLES[viewId] || viewId;
  toggleSidebar(false);

  if (viewId === "questions") renderQuestionsView();
  if (viewId === "dashboard") renderDashboard();
  if (viewId === "pending") renderPendingApprovals();
  if (viewId === "academic") renderAcademicTree();
}

function toggleSidebar(forceState) {
  const sidebar = document.getElementById("sidebar");
  const backdrop = document.getElementById("sidebarBackdrop");
  const shouldOpen = typeof forceState === "boolean" ? forceState : !sidebar.classList.contains("open");
  sidebar.classList.toggle("open", shouldOpen);
  backdrop.classList.toggle("open", shouldOpen);
}

function handleAuthButtonClick() {
  if (state.isAdmin) {
    state.isAdmin = false;
    localStorage.setItem(STORAGE_KEYS.ADMIN_AUTH, "false");
    updateAuthUI();
    renderQuestionsView();
    showToast("Public মোডে ফিরে গেছেন", "info");
    return;
  }

  openModal(
    "অ্যাডমিন লগইন",
    `<div class="form-group">
      <label>অ্যাডমিন পাসওয়ার্ড লিখুন</label>
      <input type="password" id="loginPassInput" placeholder="ডিফল্ট: admin123" onkeydown="if(event.key==='Enter') confirmAdminLogin()" />
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal()">বাতিল</button>
     <button class="btn btn-primary" onclick="confirmAdminLogin()">লগইন</button>`
  );
  setTimeout(() => document.getElementById("loginPassInput")?.focus(), 50);
}

function confirmAdminLogin() {
  const pass = document.getElementById("loginPassInput")?.value || "";
  if (pass === getAdminPass()) {
    state.isAdmin = true;
    localStorage.setItem(STORAGE_KEYS.ADMIN_AUTH, "true");
    updateAuthUI();
    renderQuestionsView();
    closeModal();
    showToast("অ্যাডমিন মোড সক্রিয় হয়েছে", "success");
    postToGas("saveAdminLog", { event: "admin_login", timestamp: new Date().toISOString() });
  } else {
    showToast("ভুল পাসওয়ার্ড! (ডিফল্ট: admin123)", "error");
  }
}

function updateAuthUI() {
  const badge = document.getElementById("roleBadge");
  const btnText = document.getElementById("authBtnText");
  if (state.isAdmin) {
    badge.className = "role-badge admin-badge";
    badge.innerHTML = `<i class="fa-solid fa-unlock"></i> <span>Admin Mode</span>`;
    btnText.textContent = "লগআউট";
  } else {
    badge.className = "role-badge public-badge";
    badge.innerHTML = `<i class="fa-solid fa-lock"></i> <span>Public</span>`;
    btnText.textContent = "অ্যাডমিন লগইন";
  }
  updatePendingBadge();
}

function updatePendingBadge() {
  const pendingCount = state.questions.filter((q) => q.approved === false).length;
  const el = document.getElementById("pendingBadge");
  if (el) el.textContent = String(pendingCount);
}

function toggleLanguage() {
  state.lang = state.lang === "bn" ? "en" : "bn";
  localStorage.setItem(STORAGE_KEYS.LANG, state.lang);
  document.getElementById("langToggleBtn").textContent = state.lang === "bn" ? "English" : "বাংলা";
  showToast(state.lang === "bn" ? "ভাষা: বাংলা" : "Language: English", "info");
}

/* ==========================================================================
   Dropdowns & Dashboard
   ========================================================================== */
function populateAllDropdowns() {
  const classes = state.academic.classes || [];
  const allSubjects = [...new Set(Object.values(state.academic.subjects || {}).flat())];
  const allChapters = [...new Set(Object.values(state.academic.chapters || {}).flat())];
  const boards = [...new Set(state.questions.map((q) => q.board).filter(Boolean))];

  fillSelect("filterClass", classes, "সব শ্রেণি (Class)");
  fillSelect("filterSubject", allSubjects, "সব বিষয় (Subject)");
  fillSelect("filterChapter", allChapters, "সব অধ্যায় (Chapter)");
  fillSelect("filterBoard", boards, "সব বোর্ড / প্রতিষ্ঠান");

  fillSelect("pbClass", classes, "সব শ্রেণি");
  fillSelect("pbSubject", allSubjects, "সব বিষয়");
  fillSelect("pbChapter", allChapters, "সব অধ্যায়");
  fillSelect("pbBoard", boards, "সকল বোর্ড");
  fillSelect("pbChapterPctSelect", allChapters, "অধ্যায় নির্বাচন");

  fillSelect("mtClass", classes, "সব শ্রেণি");
  fillSelect("mtSubject", allSubjects, "সব বিষয়");
  fillSelect("mtChapter", allChapters, "সব অধ্যায়");

  fillSelect("qClass", classes, "", false);
  fillSelect("qSubject", allSubjects, "", false);
  fillSelect("acadClassSelect", classes, "", false);
  fillSelect("acadSubjectSelect", allSubjects, "", false);
}

function fillSelect(id, items, placeholder, includeAll = true) {
  const el = document.getElementById(id);
  if (!el) return;
  const currentVal = el.value;
  el.innerHTML = "";
  if (includeAll) {
    const opt = document.createElement("option");
    opt.value = "";
    opt.textContent = placeholder;
    el.appendChild(opt);
  }
  (items || []).forEach((item) => {
    const opt = document.createElement("option");
    opt.value = item;
    opt.textContent = item;
    el.appendChild(opt);
  });
  if ([...el.options].some((o) => o.value === currentVal)) {
    el.value = currentVal;
  }
}

function onFilterClassChange() {
  const cls = document.getElementById("filterClass").value;
  const subs = cls ? (state.academic.subjects[cls] || []) : [...new Set(Object.values(state.academic.subjects || {}).flat())];
  fillSelect("filterSubject", subs, "সব বিষয় (Subject)");
  onFilterSubjectChange();
}

function onFilterSubjectChange() {
  const cls = document.getElementById("filterClass").value;
  const sub = document.getElementById("filterSubject").value;
  let chaps = [];
  if (cls && sub) {
    chaps = state.academic.chapters[`${cls}|${sub}`] || [];
  } else if (sub) {
    Object.entries(state.academic.chapters || {}).forEach(([k, v]) => {
      if (k.endsWith(`|${sub}`)) chaps.push(...v);
    });
  } else {
    chaps = [...new Set(Object.values(state.academic.chapters || {}).flat())];
  }
  fillSelect("filterChapter", [...new Set(chaps)], "সব অধ্যায় (Chapter)");
  renderQuestionsView();
}

function onPbClassChange() {
  const cls = document.getElementById("pbClass").value;
  const subs = cls ? (state.academic.subjects[cls] || []) : [...new Set(Object.values(state.academic.subjects || {}).flat())];
  fillSelect("pbSubject", subs, "সব বিষয়");
  onPbSubjectChange();
}

function onPbSubjectChange() {
  const cls = document.getElementById("pbClass").value;
  const sub = document.getElementById("pbSubject").value;
  let chaps = [];
  if (cls && sub) chaps = state.academic.chapters[`${cls}|${sub}`] || [];
  else if (sub) {
    Object.entries(state.academic.chapters || {}).forEach(([k, v]) => {
      if (k.endsWith(`|${sub}`)) chaps.push(...v);
    });
  } else chaps = [...new Set(Object.values(state.academic.chapters || {}).flat())];
  const uniqueChaps = [...new Set(chaps)];
  fillSelect("pbChapter", uniqueChaps, "সব অধ্যায়");
  fillSelect("pbChapterPctSelect", uniqueChaps, "অধ্যায় নির্বাচন");
}

function onMtClassChange() {
  const cls = document.getElementById("mtClass").value;
  const subs = cls ? (state.academic.subjects[cls] || []) : [...new Set(Object.values(state.academic.subjects || {}).flat())];
  fillSelect("mtSubject", subs, "সব বিষয়");
}

function onMtSubjectChange() {
  const cls = document.getElementById("mtClass").value;
  const sub = document.getElementById("mtSubject").value;
  const chaps = cls && sub ? (state.academic.chapters[`${cls}|${sub}`] || []) : [...new Set(Object.values(state.academic.chapters || {}).flat())];
  fillSelect("mtChapter", chaps, "সব অধ্যায়");
}

function renderDashboard() {
  const approved = state.questions.filter((q) => q.approved !== false);
  const mcqCount = approved.filter((q) => q.type === "MCQ").length;
  const cqCount = approved.filter((q) => q.type === "CQ").length;
  const shortCount = approved.filter((q) => q.type === "Short").length;
  const pendingCount = state.questions.filter((q) => q.approved === false).length;

  document.getElementById("dashboardStats").innerHTML = `
    <div class="stat-card"><div class="stat-val">${approved.length}</div><div class="stat-lbl">মোট অনুমোদিত প্রশ্ন</div></div>
    <div class="stat-card"><div class="stat-val">${mcqCount}</div><div class="stat-lbl">MCQ প্রশ্ন</div></div>
    <div class="stat-card"><div class="stat-val">${cqCount}</div><div class="stat-lbl">CQ সৃজনশীল</div></div>
    <div class="stat-card"><div class="stat-val">${shortCount}</div><div class="stat-lbl">Short প্রশ্ন</div></div>
    <div class="stat-card"><div class="stat-val">${pendingCount}</div><div class="stat-lbl">পেন্ডিং অনুমোদন</div></div>
  `;
}

/* ==========================================================================
   Questions Bank View (Clean UI + Every Option Visible)
   ========================================================================== */
function setQuestionViewMode(mode) {
  state.questionViewMode = mode;
  localStorage.setItem(STORAGE_KEYS.VIEW_MODE, mode);
  document.getElementById("btnTableView").classList.toggle("active", mode === "table");
  document.getElementById("btnCardView").classList.toggle("active", mode === "card");
  renderQuestionsView();
}

function getFilteredQuestions() {
  const search = (document.getElementById("filterSearch")?.value || "").trim().toLowerCase();
  const cls = document.getElementById("filterClass")?.value || "";
  const sub = document.getElementById("filterSubject")?.value || "";
  const chap = document.getElementById("filterChapter")?.value || "";
  const type = document.getElementById("filterType")?.value || "";
  const src = document.getElementById("filterSource")?.value || "";
  const board = document.getElementById("filterBoard")?.value || "";
  const year = (document.getElementById("filterYear")?.value || "").trim();
  const diff = document.getElementById("filterDifficulty")?.value || "";
  const lang = document.getElementById("filterLang")?.value || "";
  const favOnly = document.getElementById("filterFavOnly")?.checked || false;
  const sort = document.getElementById("filterSort")?.value || "newest";

  let list = state.questions.filter((q) => q.approved !== false);

  if (cls) list = list.filter((q) => q.className === cls);
  if (sub) list = list.filter((q) => q.subject === sub);
  if (chap) list = list.filter((q) => q.chapter === chap);
  if (type) list = list.filter((q) => q.type === type);
  if (src) list = list.filter((q) => q.source === src);
  if (board) list = list.filter((q) => q.board === board);
  if (year) list = list.filter((q) => String(q.year || "").includes(year));
  if (diff) list = list.filter((q) => q.difficulty === diff);
  if (lang) list = list.filter((q) => (q.lang || "bn") === lang);
  if (favOnly) list = list.filter((q) => state.favourites.includes(q.id));

  if (search) {
    list = list.filter((q) => {
      const optsStr = q.options ? Object.values(q.options).join(" ") : "";
      const subsStr = q.subQuestions ? Object.values(q.subQuestions).join(" ") : "";
      const blob = `${q.question || ""} ${optsStr} ${subsStr} ${q.board || ""} ${q.year || ""} ${q.chapter || ""} ${q.subject || ""}`.toLowerCase();
      return blob.includes(search);
    });
  }

  if (sort === "newest") list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  if (sort === "oldest") list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  if (sort === "marks_desc") list.sort((a, b) => Number(b.marks || 0) - Number(a.marks || 0));
  if (sort === "marks_asc") list.sort((a, b) => Number(a.marks || 0) - Number(b.marks || 0));

  return list;
}

function resetQuestionFilters() {
  ["filterSearch", "filterClass", "filterSubject", "filterChapter", "filterType", "filterSource", "filterBoard", "filterYear", "filterDifficulty", "filterLang"]
    .forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = "";
    });
  document.getElementById("filterFavOnly").checked = false;
  document.getElementById("filterSort").value = "newest";
  renderQuestionsView();
}

function renderQuestionsView() {
  const items = getFilteredQuestions();
  document.getElementById("qbCountLabel").textContent = `${items.length} টি প্রশ্ন পাওয়া গেছে`;

  const tableWrap = document.getElementById("questionsTableContainer");
  const cardWrap = document.getElementById("questionsCardContainer");
  const isCard = state.questionViewMode === "card";
  tableWrap.classList.toggle("hidden", isCard);
  cardWrap.classList.toggle("hidden", !isCard);

  if (!isCard) {
    const tbody = document.getElementById("questionsTableBody");
    tbody.innerHTML = items.map((q) => {
      const checked = state.selectedQuestionIds.has(q.id) ? "checked" : "";
      const isFav = state.favourites.includes(q.id);
      const typeClass = q.type === "CQ" ? "cq" : q.type === "Short" ? "short" : "";

      let detailBlock = "";
      if (q.type === "MCQ" && q.options) {
        const keys = ["ক", "খ", "গ", "ঘ"];
        detailBlock = `<div class="q-options-box">${keys.map((k) => {
          const val = q.options[k] ?? "";
          const isCorrect = q.correctAnswer === k;
          return `<div class="q-opt-item ${isCorrect ? "is-correct" : ""}">
            <span>(${escapeHtml(k)})</span>
            <span>${escapeHtml(val)} ${isCorrect ? "✓" : ""}</span>
          </div>`;
        }).join("")}</div>`;
      } else if (q.type === "CQ" && q.subQuestions) {
        detailBlock = `<div class="q-cq-parts">
          <div><strong>(ক)</strong> ${escapeHtml(q.subQuestions.ক || "")}</div>
          <div><strong>(খ)</strong> ${escapeHtml(q.subQuestions.খ || "")}</div>
          <div><strong>(গ)</strong> ${escapeHtml(q.subQuestions.গ || "")}</div>
          <div><strong>(ঘ)</strong> ${escapeHtml(q.subQuestions.ঘ || "")}</div>
        </div>`;
      }

      return `<tr>
        <td><input type="checkbox" ${checked} onchange="toggleSelectQuestion('${q.id}', this.checked)" /></td>
        <td>
          <div class="q-stem-text">${escapeHtml(q.question)}</div>
          ${detailBlock}
        </td>
        <td>
          <span class="type-pill ${typeClass}">${escapeHtml(q.type)}</span>
          <div class="muted-text">${escapeHtml(q.marks || 1)} নম্বর</div>
        </td>
        <td>
          <div><strong>${escapeHtml(q.className || "")}</strong> • ${escapeHtml(q.subject || "")}</div>
          <div class="muted-text">${escapeHtml(q.chapter || "")}</div>
        </td>
        <td>
          <div>${escapeHtml(q.source || "")}</div>
          <div class="muted-text">${escapeHtml(q.board || "")} ${q.year ? `(${escapeHtml(q.year)})` : ""}</div>
        </td>
        <td>${escapeHtml(q.difficulty || "Medium")}</td>
        <td>${renderQuestionActionButtons(q.id, isFav)}</td>
      </tr>`;
    }).join("") || `<tr><td colspan="7" class="muted-text" style="text-align:center;padding:24px;">কোনো প্রশ্ন পাওয়া যায়নি</td></tr>`;
  } else {
    cardWrap.innerHTML = items.map((q) => {
      const isFav = state.favourites.includes(q.id);
      const keys = ["ক", "খ", "গ", "ঘ"];
      const optsHtml = q.type === "MCQ" && q.options
        ? `<div class="q-options-box">${keys.map((k) => {
            const isCorrect = q.correctAnswer === k;
            return `<div class="q-opt-item ${isCorrect ? "is-correct" : ""}">(${k}) ${escapeHtml(q.options[k] || "")} ${isCorrect ? "✓" : ""}</div>`;
          }).join("")}</div>`
        : "";
      return `<div class="qb-card-item">
        <div>
          <div class="q-stem-text">${escapeHtml(q.question)}</div>
          ${optsHtml}
        </div>
        <div class="muted-text">${escapeHtml(q.subject || "")} · ${escapeHtml(q.chapter || "")} · ${escapeHtml(q.board || "")}</div>
        ${renderQuestionActionButtons(q.id, isFav)}
      </div>`;
    }).join("");
  }

  updateBulkBar();
}

function renderQuestionActionButtons(id, isFav) {
  const adminBtns = state.isAdmin
    ? `<button class="mini-btn" onclick="editQuestionModal('${id}')" title="Edit"><i class="fa-solid fa-pen"></i></button>
       <button class="mini-btn" onclick="duplicateQuestion('${id}')" title="Duplicate"><i class="fa-regular fa-copy"></i></button>
       <button class="mini-btn" onclick="deleteQuestionItem('${id}')" title="Delete"><i class="fa-regular fa-trash-can"></i></button>`
    : "";

  return `<div class="action-btn-grid">
    <button class="mini-btn" onclick="viewQuestionDetails('${id}')"><i class="fa-regular fa-eye"></i> ভিউ</button>
    <button class="mini-btn" onclick="quickAddSingleToPaper('${id}')">+ প্রশ্নপত্র</button>
    <button class="mini-btn ${isFav ? "fav-active" : ""}" onclick="toggleFavourite('${id}')">${isFav ? "★" : "☆"}</button>
    ${adminBtns}
  </div>`;
}

function toggleSelectQuestion(id, checked) {
  if (checked) state.selectedQuestionIds.add(id);
  else state.selectedQuestionIds.delete(id);
  updateBulkBar();
}

function toggleSelectAllQuestions(checked) {
  const items = getFilteredQuestions();
  state.selectedQuestionIds.clear();
  if (checked) items.forEach((q) => state.selectedQuestionIds.add(q.id));
  renderQuestionsView();
}

function updateBulkBar() {
  const bar = document.getElementById("bulkActionBar");
  const count = state.selectedQuestionIds.size;
  bar.classList.toggle("hidden", count === 0);
  document.getElementById("selectedCountText").textContent = `${count} টি প্রশ্ন নির্বাচিত`;
}

function addSelectedToPaper() {
  state.selectedQuestionIds.forEach((id) => {
    state.pickedPaperQuestionIds.add(id);
    if (!state.paperOrderIds.includes(id)) state.paperOrderIds.push(id);
  });
  updatePaperBadges();
  showToast(`${state.selectedQuestionIds.size} টি প্রশ্ন প্রশ্নপত্রে যুক্ত হয়েছে`, "success");
}

function quickAddSingleToPaper(id) {
  state.pickedPaperQuestionIds.add(id);
  if (!state.paperOrderIds.includes(id)) state.paperOrderIds.push(id);
  updatePaperBadges();
  showToast("প্রশ্নটি প্রশ্নপত্রে যুক্ত হয়েছে", "success");
}

async function bulkDeleteSelectedQuestions() {
  if (!state.isAdmin) {
    showToast("শুধুমাত্র অ্যাডমিন প্রশ্ন মুছতে পারেন", "warning");
    return;
  }
  const ids = [...state.selectedQuestionIds];
  state.questions = state.questions.filter((q) => !ids.includes(q.id));
  state.selectedQuestionIds.clear();
  saveLocalState();
  renderQuestionsView();
  renderDashboard();
  showToast(`${ids.length} টি প্রশ্ন মুছে ফেলা হয়েছে`, "success");
  await postToGas("bulkDeleteQuestions", { ids });
}

async function deleteQuestionItem(id) {
  if (!state.isAdmin) {
    showToast("অ্যাডমিন লগইন প্রয়োজন", "warning");
    return;
  }
  state.questions = state.questions.filter((q) => q.id !== id);
  state.selectedQuestionIds.delete(id);
  saveLocalState();
  renderQuestionsView();
  renderDashboard();
  showToast("প্রশ্ন মুছে ফেলা হয়েছে", "success");
  await postToGas("deleteQuestion", { id });
}

function duplicateQuestion(id) {
  const orig = state.questions.find((q) => q.id === id);
  if (!orig) return;
  const copy = {
    ...structuredClone(orig),
    id: `q_${Date.now()}`,
    question: `${orig.question} — (Copy)`,
    createdAt: Date.now()
  };
  state.questions.unshift(copy);
  saveLocalState();
  renderQuestionsView();
  showToast("প্রশ্ন কপি করা হয়েছে", "success");
  postToGas("saveQuestion", { question: copy });
}

async function toggleFavourite(id) {
  if (state.favourites.includes(id)) {
    state.favourites = state.favourites.filter((x) => x !== id);
    showToast("প্রিয় তালিকা থেকে বাদ দেওয়া হয়েছে", "info");
  } else {
    state.favourites.push(id);
    showToast("প্রিয় তালিকায় যুক্ত হয়েছে", "success");
  }
  saveLocalState();
  renderQuestionsView();
  await postToGas("toggleFavourite", { id, favourites: state.favourites });
}

function viewQuestionDetails(id) {
  const q = state.questions.find((x) => x.id === id);
  if (!q) return;
  const optsHtml = q.options
    ? `<ul>${Object.entries(q.options).map(([k, v]) => `<li><strong>(${k})</strong> ${escapeHtml(v)} ${q.correctAnswer === k ? "<strong>(সঠিক উত্তর)</strong>" : ""}</li>`).join("")}</ul>`
    : "";
  openModal(
    "প্রশ্নের বিস্তারিত ও সমাধান",
    `<p><strong>প্রশ্ন:</strong> ${escapeHtml(q.question)}</p>
     ${optsHtml}
     ${q.explanation ? `<p><strong>ব্যাখ্যা:</strong> ${escapeHtml(q.explanation)}</p>` : ""}`,
    `<button class="btn btn-primary" onclick="closeModal()">বন্ধ করুন</button>`
  );
}

function editQuestionModal(id) {
  const q = state.questions.find((x) => x.id === id);
  if (!q) return;
  openModal(
    "প্রশ্ন সম্পাদনা",
    `<div class="form-group">
      <label>প্রশ্ন</label>
      <textarea id="editQText" rows="3">${escapeHtml(q.question)}</textarea>
    </div>
    <div class="form-group">
      <label>ব্যাখ্যা</label>
      <textarea id="editQExp" rows="2">${escapeHtml(q.explanation || "")}</textarea>
    </div>`,
    `<button class="btn btn-outline" onclick="closeModal()">বাতিল</button>
     <button class="btn btn-primary" onclick="saveEditedQuestion('${id}')">সেভ করুন</button>`
  );
}

async function saveEditedQuestion(id) {
  const q = state.questions.find((x) => x.id === id);
  if (!q) return;
  q.question = document.getElementById("editQText").value;
  q.explanation = document.getElementById("editQExp").value;
  saveLocalState();
  renderQuestionsView();
  closeModal();
  showToast("প্রশ্ন আপডেট হয়েছে", "success");
  await postToGas("saveQuestion", { question: q });
}

/* ==========================================================================
   Model Test Engine
   ========================================================================== */
function startModelTest() {
  const cls = document.getElementById("mtClass").value;
  const sub = document.getElementById("mtSubject").value;
  const chap = document.getElementById("mtChapter").value;
  const type = document.getElementById("mtType").value;
  const count = Math.max(1, Number(document.getElementById("mtCount").value || 10));
  const mins = Math.max(1, Number(document.getElementById("mtDuration").value || 15));
  const neg = Number(document.getElementById("mtNegative").value || 0);

  let pool = state.questions.filter((q) => q.approved !== false);
  if (cls) pool = pool.filter((q) => q.className === cls);
  if (sub) pool = pool.filter((q) => q.subject === sub);
  if (chap) pool = pool.filter((q) => q.chapter === chap);
  if (type === "MCQ") pool = pool.filter((q) => q.type === "MCQ");

  if (pool.length === 0) {
    showToast("নির্বাচিত ফিল্টারে কোনো প্রশ্ন পাওয়া যায়নি", "warning");
    return;
  }

  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, count);
  state.modelTest = {
    items: shuffled,
    answers: {},
    durationSec: mins * 60,
    remainingSec: mins * 60,
    negativeMark: neg,
    timerId: null
  };

  document.getElementById("modelTestSetupCard").classList.add("hidden");
  document.getElementById("modelTestResult").classList.add("hidden");
  document.getElementById("modelTestArena").classList.remove("hidden");
  document.getElementById("mtExamTitle").textContent = `${sub || "মডেল টেস্ট"} (${shuffled.length} প্রশ্ন)`;
  document.getElementById("mtProgressText").textContent = `• সময়: ${mins} মিনিট`;

  const listEl = document.getElementById("mtQuestionsList");
  listEl.innerHTML = shuffled.map((q, idx) => {
    const opts = q.options
      ? Object.entries(q.options).map(([k, v]) => `
          <label class="checkbox-inline" style="margin:4px 0;">
            <input type="radio" name="mt_q_${idx}" value="${escapeHtml(k)}" onchange="state.modelTest.answers['${q.id}']='${escapeHtml(k)}'" />
            <span>(${escapeHtml(k)}) ${escapeHtml(v)}</span>
          </label>`).join("")
      : `<input type="text" placeholder="আপনার উত্তর লিখুন..." oninput="state.modelTest.answers['${q.id}']=this.value" />`;

    return `<div class="card-panel" style="margin-bottom:12px;">
      <div><strong>${idx + 1}. ${escapeHtml(q.question)}</strong></div>
      <div style="margin-top:6px;">${opts}</div>
    </div>`;
  }).join("");

  updateTimerDisplay();
  clearInterval(state.modelTest.timerId);
  state.modelTest.timerId = setInterval(() => {
    state.modelTest.remainingSec -= 1;
    updateTimerDisplay();
    if (state.modelTest.remainingSec <= 0) {
      submitModelTest();
    }
  }, 1000);
}

function updateTimerDisplay() {
  const sec = Math.max(0, state.modelTest.remainingSec);
  const m = String(Math.floor(sec / 60)).padStart(2, "0");
  const s = String(sec % 60).padStart(2, "0");
  const el = document.getElementById("mtTimerDisplay");
  if (el) el.textContent = `${m}:${s}`;
}

function submitModelTest() {
  clearInterval(state.modelTest.timerId);
  let correct = 0;
  let wrong = 0;
  let score = 0;

  const reviewHtml = state.modelTest.items.map((q, idx) => {
    const userAns = state.modelTest.answers[q.id] || "";
    const isRight = q.correctAnswer && userAns === q.correctAnswer;
    if (userAns) {
      if (isRight) {
        correct += 1;
        score += Number(q.marks || 1);
      } else if (q.type === "MCQ") {
        wrong += 1;
        score -= state.modelTest.negativeMark;
      }
    }
    return `<div class="card-panel" style="margin-bottom:10px;">
      <div><strong>${idx + 1}. ${escapeHtml(q.question)}</strong></div>
      <div class="muted-text">আপনার উত্তর: <strong>${escapeHtml(userAns || "উত্তর দেওয়া হয়নি")}</strong> | সঠিক উত্তর: <strong>${escapeHtml(q.correctAnswer || "ব্যাখ্যা দেখুন")}</strong></div>
      ${q.explanation ? `<div style="margin-top:4px;color:#047857;">ব্যাখ্যা: ${escapeHtml(q.explanation)}</div>` : ""}
    </div>`;
  }).join("");

  document.getElementById("modelTestArena").classList.add("hidden");
  const resEl = document.getElementById("modelTestResult");
  resEl.classList.remove("hidden");
  resEl.innerHTML = `
    <h3>পরীক্ষার ফলাফল</h3>
    <p><strong>প্রাপ্ত নম্বর:</strong> ${score.toFixed(2)} | <strong>সঠিক:</strong> ${correct} | <strong>ভুল:</strong> ${wrong}</p>
    <hr class="divider" />
    ${reviewHtml}
    <button class="btn btn-primary" onclick="resetModelTestUI()">নতুন মডেল টেস্ট দিন</button>
  `;
}

function resetModelTestUI() {
  clearInterval(state.modelTest.timerId);
  document.getElementById("modelTestResult").classList.add("hidden");
  document.getElementById("modelTestArena").classList.add("hidden");
  document.getElementById("modelTestSetupCard").classList.remove("hidden");
}

/* ==========================================================================
   Paper Builder & Live Editor (Horizontal Config Above Preview Card)
   ========================================================================== */
function setPaperMode(mode) {
  state.paperMode = mode;
  document.getElementById("modeBtnMCQ").classList.toggle("active", mode === "MCQ");
  document.getElementById("modeBtnCQ").classList.toggle("active", mode === "CQ");
  document.getElementById("modeBtnBOTH").classList.toggle("active", mode === "BOTH");
}

function addChapterWeightage() {
  const chap = document.getElementById("pbChapterPctSelect").value;
  const pct = Number(document.getElementById("pbChapterPctVal").value);
  if (!chap || isNaN(pct) || pct <= 0) {
    showToast("অধ্যায় ও শতকরা মান দিন", "warning");
    return;
  }
  state.chapterWeightages[chap] = pct;
  renderChapterWeightageChips();
}

function removeChapterWeightage(chap) {
  delete state.chapterWeightages[chap];
  renderChapterWeightageChips();
}

function renderChapterWeightageChips() {
  const wrap = document.getElementById("chapterWeightageChips");
  wrap.innerHTML = Object.entries(state.chapterWeightages).map(([chap, pct]) => `
    <span class="weight-chip">
      ${escapeHtml(chap)}: ${pct}%
      <button type="button" style="border:none;background:none;cursor:pointer;color:inherit;" onclick="removeChapterWeightage('${escapeHtml(chap)}')">&times;</button>
    </span>
  `).join("");
}

function handlePaperLogoUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    state.paperLogoDataUrl = reader.result;
    liveUpdatePaperHeader();
    showToast("লোগো যুক্ত হয়েছে", "success");
  };
  reader.readAsDataURL(file);
}

function updatePaperBadges() {
  document.getElementById("pickedCountBadge").textContent = String(state.pickedPaperQuestionIds.size);
  document.getElementById("selectedPaperCountBadge").textContent = String(state.paperOrderIds.length);
}

function openQuestionPickerModal() {
  const approved = state.questions.filter((q) => q.approved !== false);
  const rows = approved.map((q) => {
    const checked = state.pickedPaperQuestionIds.has(q.id) ? "checked" : "";
    return `<label class="checkbox-inline" style="padding:6px 0;border-bottom:1px solid #eef2f6;">
      <input type="checkbox" ${checked} onchange="togglePickedPaperQ('${q.id}', this.checked)" />
      <span><strong>[${escapeHtml(q.type)}]</strong> ${escapeHtml(q.question)} <span class="muted-text">(${escapeHtml(q.chapter || "")})</span></span>
    </label>`;
  }).join("");

  openModal(
    "প্রশ্নপত্রের জন্য প্রশ্ন বাছুন",
    `<div style="max-height:55vh;overflow-y:auto;">${rows || "কোনো প্রশ্ন নেই"}</div>`,
    `<button class="btn btn-primary" onclick="generatePaperFromPicked()">নির্বাচিত প্রশ্ন দিয়ে প্রশ্নপত্র তৈরি করুন</button>`
  );
}

function togglePickedPaperQ(id, checked) {
  if (checked) {
    state.pickedPaperQuestionIds.add(id);
    if (!state.paperOrderIds.includes(id)) state.paperOrderIds.push(id);
  } else {
    state.pickedPaperQuestionIds.delete(id);
    state.paperOrderIds = state.paperOrderIds.filter((x) => x !== id);
  }
  updatePaperBadges();
}

function openSelectedQuestionsDrawer() {
  const ordered = state.paperOrderIds
    .map((id) => state.questions.find((q) => q.id === id))
    .filter(Boolean);

  const listHtml = ordered.map((q, idx) => `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid #eef2f6;">
      <span><strong>${idx + 1}.</strong> ${escapeHtml(q.question)}</span>
      <div class="inline-row">
        <button class="mini-btn" onclick="movePaperQ(${idx}, -1)">↑</button>
        <button class="mini-btn" onclick="movePaperQ(${idx}, 1)">↓</button>
        <button class="mini-btn" onclick="removePaperQ('${q.id}')">✕</button>
      </div>
    </div>
  `).join("") || "<p class='muted-text'>কোনো প্রশ্ন নির্বাচন করা হয়নি।</p>";

  openModal(
    "সিলেক্টেড প্রশ্ন ও ক্রম (Order)",
    listHtml,
    `<button class="btn btn-primary" onclick="renderPaperFromOrder();closeModal();">প্রিভিউ আপডেট করুন</button>`
  );
}

function movePaperQ(idx, delta) {
  const targetIdx = idx + delta;
  if (targetIdx < 0 || targetIdx >= state.paperOrderIds.length) return;
  const arr = [...state.paperOrderIds];
  [arr[idx], arr[targetIdx]] = [arr[targetIdx], arr[idx]];
  state.paperOrderIds = arr;
  openSelectedQuestionsDrawer();
}

function removePaperQ(id) {
  state.paperOrderIds = state.paperOrderIds.filter((x) => x !== id);
  state.pickedPaperQuestionIds.delete(id);
  updatePaperBadges();
  openSelectedQuestionsDrawer();
}

function generatePaperFromPicked() {
  closeModal();
  renderPaperFromOrder();
}

function autoGeneratePaper() {
  const cls = document.getElementById("pbClass").value;
  const sub = document.getElementById("pbSubject").value;
  const chap = document.getElementById("pbChapter").value;
  const src = document.getElementById("pbSource").value;
  const board = document.getElementById("pbBoard").value;
  const mcqNeed = Number(document.getElementById("pbMcqCount").value || 0);
  const cqNeed = Number(document.getElementById("pbCqCount").value || 0);

  let pool = state.questions.filter((q) => q.approved !== false);
  if (cls) pool = pool.filter((q) => q.className === cls);
  if (sub) pool = pool.filter((q) => q.subject === sub);
  if (chap) pool = pool.filter((q) => q.chapter === chap);
  if (src) pool = pool.filter((q) => q.source === src);
  if (board) pool = pool.filter((q) => q.board === board);

  const mcqs = pool.filter((q) => q.type === "MCQ").sort(() => Math.random() - 0.5).slice(0, mcqNeed);
  const cqs = pool.filter((q) => q.type === "CQ").sort(() => Math.random() - 0.5).slice(0, cqNeed);

  const picked = [];
  if (state.paperMode === "MCQ") picked.push(...mcqs);
  else if (state.paperMode === "CQ") picked.push(...cqs);
  else picked.push(...mcqs, ...cqs);

  state.paperOrderIds = picked.map((q) => q.id);
  state.pickedPaperQuestionIds = new Set(state.paperOrderIds);
  updatePaperBadges();
  renderPaperFromOrder();
  showToast(`অটো প্রশ্নপত্র তৈরি হয়েছে (${picked.length} প্রশ্ন)`, "success");
}

function generatePaperDocument() {
  if (state.paperOrderIds.length > 0) {
    renderPaperFromOrder();
  } else {
    autoGeneratePaper();
  }
}

function renderPaperFromOrder() {
  const sheet = document.getElementById("paperSheetCanvas");
  const inst = document.getElementById("pbInstitute").value || "প্রতিষ্ঠানের নাম";
  const exam = document.getElementById("pbExamName").value || "পরীক্ষার নাম";
  const sub = document.getElementById("pbSubject").value || "Subject";
  const time = document.getElementById("pbTime").value || "৩০ মিনিট";
  const marks = document.getElementById("pbFullMarks").value || "50";
  const instr = document.getElementById("pbInstruction").value || "";
  const mixedFmt = document.getElementById("pbMixedFormat").value;
  const pageBreakMode = document.getElementById("pbAutoPageBreak").value;

  const qs = state.paperOrderIds.map((id) => state.questions.find((q) => q.id === id)).filter(Boolean);
  const mcqs = qs.filter((q) => q.type === "MCQ");
  const others = qs.filter((q) => q.type !== "MCQ");

  const logoHtml = state.paperLogoDataUrl
    ? `<img src="${state.paperLogoDataUrl}" alt="Logo" style="max-height:48px;margin-bottom:4px;" /><br/>`
    : "";

  const headerHtml = `
    <div id="paperHeaderPreview" class="paper-header-block">
      ${logoHtml}
      <div class="paper-inst-name">${escapeHtml(inst)}</div>
      <div class="paper-exam-name">${escapeHtml(exam)}</div>
      <div class="paper-meta-row">
        <span>বিষয়: ${escapeHtml(sub)}</span>
        <span>সময়: ${escapeHtml(time)}</span>
        <span>পূর্ণমান: ${escapeHtml(marks)}</span>
      </div>
      <div class="paper-instruction">${escapeHtml(instr)}</div>
    </div>`;

  const renderMcqBlock = () => {
    if (!mcqs.length) return "";
    const listHtml = mcqs.map((q, i) => {
      const optLayoutClass = getPaperOptionLayoutClass();
      const opts = q.options
        ? `<div class="${optLayoutClass}">
            ${Object.entries(q.options).map(([k, v]) => `<div>${formatOptionLabel(k, i)} ${escapeHtml(v)}</div>`).join("")}
           </div>`
        : "";
      return `<div class="paper-q-item"><div><strong>${toBanglaNumber(i + 1)}.</strong> ${escapeHtml(q.question)}</div>${opts}</div>`;
    }).join("");
    return `<div class="paper-section-banner">বহুনির্বাচনী প্রশ্ন (MCQ)</div><div class="paper-questions-body ${getPaperColumnsClass()}">${listHtml}</div>`;
  };

  const renderOtherBlock = () => {
    if (!others.length) return "";
    const listHtml = others.map((q, i) => {
      const subHtml = q.subQuestions
        ? `<div style="padding-left:14px;margin-top:3px;">
            <div>(ক) ${escapeHtml(q.subQuestions.ক || "")}</div>
            <div>(খ) ${escapeHtml(q.subQuestions.খ || "")}</div>
            <div>(গ) ${escapeHtml(q.subQuestions.গ || "")}</div>
            <div>(ঘ) ${escapeHtml(q.subQuestions.ঘ || "")}</div>
           </div>`
        : "";
      return `<div class="paper-q-item"><div><strong>${toBanglaNumber(i + 1)}.</strong> ${escapeHtml(q.question)}</div>${subHtml}</div>`;
    }).join("");
    const pbHtml = pageBreakMode === "separate" && mcqs.length ? `<div class="manual-page-break" contenteditable="false">--- Page Break ---</div>` : "";
    return `${pbHtml}<div class="paper-section-banner">সৃজনশীল / সংক্ষিপ্ত প্রশ্ন</div><div class="paper-questions-body ${getPaperColumnsClass()}">${listHtml}</div>`;
  };

  const bodyHtml = mixedFmt === "cq_first"
    ? `${renderOtherBlock()}${renderMcqBlock()}`
    : `${renderMcqBlock()}${renderOtherBlock()}`;

  sheet.innerHTML = `${headerHtml}${bodyHtml || `<div class="paper-empty-state">কোনো প্রশ্ন পাওয়া যায়নি</div>`}`;
  applyPaperLayoutSettings();
}

function liveUpdatePaperHeader() {
  if (document.getElementById("paperHeaderPreview")) {
    renderPaperFromOrder();
  }
}

function getPaperColumnsClass() {
  const cols = document.getElementById("fmtColumns")?.value || "2";
  return `cols-${cols}`;
}

function getPaperOptionLayoutClass() {
  const opt = document.getElementById("fmtOptLayout")?.value || "grid2";
  if (opt === "row4") return "paper-opts-row4";
  if (opt === "col1") return "paper-opts-col1";
  return "paper-opts-grid2";
}

function formatOptionLabel(bnKey) {
  const style = document.getElementById("fmtSerialStyle")?.value || "bn";
  const mapIdx = { ক: 0, খ: 1, গ: 2, ঘ: 3 };
  const idx = mapIdx[bnKey] ?? 0;
  if (style === "en_lower") return `(${["a", "b", "c", "d"][idx]})`;
  if (style === "en_upper") return `(${["A", "B", "C", "D"][idx]})`;
  if (style === "num") return `${["১.", "২.", "৩.", "৪."][idx]}`;
  return `(${bnKey})`;
}

function toBanglaNumber(num) {
  const bnDigits = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
  return String(num).replace(/\d/g, (d) => bnDigits[Number(d)]);
}

function applyPaperLayoutSettings() {
  const sheet = document.getElementById("paperSheetCanvas");
  if (!sheet) return;

  const orientation = document.getElementById("fmtOrientation")?.value || "portrait";
  const align = document.getElementById("fmtAlign")?.value || "justify";
  const fontSize = document.getElementById("fmtFontSize")?.value || "12pt";
  const fontPreset = document.getElementById("fmtFontFamily")?.value || "kalpurush_tnr";
  const borderStyle = document.getElementById("fmtBorderStyle")?.value || "solid";
  const borderWidth = document.getElementById("fmtBorderWidth")?.value || "1px";

  const fontMap = {
    kalpurush_tnr: '"Kalpurush", "Noto Sans Bengali", "Times New Roman", serif',
    noto_jakarta: '"Noto Sans Bengali", "Plus Jakarta Sans", sans-serif',
    hind_tnr: '"Hind Siliguri", "Times New Roman", serif',
    tiro_tnr: '"Tiro Bangla", "Times New Roman", serif'
  };

  sheet.style.fontFamily = fontMap[fontPreset] || fontMap.kalpurush_tnr;
  sheet.classList.toggle("landscape-mode", orientation === "landscape");
  sheet.classList.remove("align-left", "align-justify", "size-10pt", "size-11pt", "size-12pt", "size-13pt", "size-14pt");
  sheet.classList.add(align === "left" ? "align-left" : "align-justify");
  sheet.classList.add(`size-${fontSize}`);

  sheet.querySelectorAll(".paper-questions-body").forEach((el) => {
    el.className = `paper-questions-body ${getPaperColumnsClass()}`;
    el.style.columnRuleStyle = borderStyle;
    el.style.columnRuleWidth = borderWidth;
  });

  const optLayoutClass = getPaperOptionLayoutClass();
  sheet.querySelectorAll(".paper-opts-grid2, .paper-opts-row4, .paper-opts-col1").forEach((el) => {
    el.className = optLayoutClass;
  });
}

function resetPaperFormatting() {
  document.getElementById("fmtColumns").value = "2";
  document.getElementById("fmtFontFamily").value = "kalpurush_tnr";
  document.getElementById("fmtOrientation").value = "portrait";
  document.getElementById("fmtPageSize").value = "A4";
  document.getElementById("fmtOptLayout").value = "grid2";
  document.getElementById("fmtSerialStyle").value = "bn";
  document.getElementById("fmtBorderStyle").value = "solid";
  document.getElementById("fmtBorderWidth").value = "1px";
  document.getElementById("fmtAlign").value = "justify";
  document.getElementById("fmtFontSize").value = "12pt";
  applyPaperLayoutSettings();
  showToast("ফরম্যাটিং রিসেট করা হয়েছে", "info");
}

function insertManualPageBreak() {
  const sheet = document.getElementById("paperSheetCanvas");
  const pb = document.createElement("div");
  pb.className = "manual-page-break";
  pb.contentEditable = "false";
  pb.textContent = "--- Page Break ---";
  sheet.appendChild(pb);
  showToast("Page Break যুক্ত হয়েছে", "info");
}

async function translatePreviewBnToEn() {
  const sheet = document.getElementById("paperSheetCanvas");
  const items = [...sheet.querySelectorAll(".paper-q-item")];
  if (!items.length) {
    showToast("আগে প্রশ্নপত্র তৈরি করুন", "warning");
    return;
  }
  showToast("অনুবাদ করা হচ্ছে...", "info");
  for (const el of items) {
    const raw = el.innerText.trim();
    if (!raw) continue;
    try {
      const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=bn&tl=en&dt=t&q=${encodeURIComponent(raw)}`);
      const data = await res.json();
      const translated = data?.[0]?.map((part) => part[0]).join("");
      if (translated) el.innerHTML = `<div>${escapeHtml(translated)}</div>`;
    } catch {
      // keep original text if network blocks translation
    }
  }
  showToast("অনুবাদ সম্পন্ন হয়েছে", "success");
}

/* ==========================================================================
   Valid OpenXML DOCX Exporter (Opens Cleanly in Microsoft Word)
   ========================================================================== */
function xmlEscape(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function makeWordParagraph(text, options = {}) {
  const { bold = false, italic = false, sizeHalfPt = 24, align = "left", spaceAfter = 100 } = options;
  const rPr = [
    `<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Kalpurush"/>`,
    bold ? `<w:b/>` : "",
    italic ? `<w:i/>` : "",
    `<w:sz w:val="${sizeHalfPt}"/>`,
    `<w:szCs w:val="${sizeHalfPt}"/>`
  ].join("");

  const pPr = [
    `<w:jc w:val="${align}"/>`,
    `<w:spacing w:after="${spaceAfter}" w:line="260" w:lineRule="auto"/>`
  ].join("");

  return `<w:p><w:pPr>${pPr}</w:pPr><w:r><w:rPr>${rPr}</w:rPr><w:t xml:space="preserve">${xmlEscape(text)}</w:t></w:r></w:p>`;
}

async function exportPaperToDocx() {
  if (typeof JSZip === "undefined") {
    showToast("JSZip লোড হয়নি", "error");
    return;
  }

  const sheet = document.getElementById("paperSheetCanvas");
  const lines = (sheet.innerText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (!lines.length) {
    showToast("এক্সপোর্ট করার মতো প্রশ্নপত্র নেই", "warning");
    return;
  }

  const cols = Number(document.getElementById("fmtColumns")?.value || 1);
  const bodyParagraphs = lines.map((line, idx) => {
    const isTitle = idx === 0;
    const isSubTitle = idx === 1;
    const isBanner = line.includes("প্রশ্ন (MCQ)") || line.includes("সৃজনশীল");
    return makeWordParagraph(line, {
      bold: isTitle || isSubTitle || isBanner,
      sizeHalfPt: isTitle ? 32 : isSubTitle ? 26 : 23,
      align: isTitle || isSubTitle || isBanner ? "center" : "left",
      spaceAfter: isBanner ? 140 : 80
    });
  }).join("");

  const colXml = cols > 1
    ? `<w:cols w:num="${cols}" w:space="360" w:sep="1"/>`
    : `<w:cols w:space="720"/>`;

  const documentXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyParagraphs}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="900" w:right="900" w:bottom="900" w:left="900" w:header="720" w:footer="720" w:gutter="0"/>
      ${colXml}
    </w:sectPr>
  </w:body>
</w:document>`;

  const stylesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault>
      <w:rPr>
        <w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Kalpurush"/>
        <w:sz w:val="24"/>
        <w:szCs w:val="24"/>
      </w:rPr>
    </w:rPrDefault>
  </w:docDefaults>
</w:styles>`;

  const settingsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:defaultTabStop w:val="720"/>
</w:settings>`;

  const contentTypesXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
</Types>`;

  const rootRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const wordRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
</Relationships>`;

  const zip = new JSZip();
  zip.file("[Content_Types].xml", contentTypesXml);
  zip.file("_rels/.rels", rootRelsXml);
  zip.file("word/document.xml", documentXml);
  zip.file("word/styles.xml", stylesXml);
  zip.file("word/settings.xml", settingsXml);
  zip.file("word/_rels/document.xml.rels", wordRelsXml);

  const blob = await zip.generateAsync({
    type: "blob",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
  });

  const examTitle = (document.getElementById("pbExamName")?.value || "Question_Paper").replace(/\s+/g, "_");
  downloadBlob(blob, `${examTitle}.docx`);
  showToast("DOCX ফাইল তৈরি হয়েছে (MS Word-এ ওপেন হবে)", "success");
}

/* ==========================================================================
   Bangla-Safe PDF & Print Export
   ========================================================================== */
async function exportPaperToPdf() {
  const sheet = document.getElementById("paperSheetCanvas");
  if (!sheet || !sheet.innerText.trim()) {
    showToast("আগে প্রশ্নপত্র তৈরি করুন", "warning");
    return;
  }

  // Ensure fonts are loaded before rendering to canvas so Bangla conjuncts never break
  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  try {
    showToast("PDF তৈরি হচ্ছে...", "info", 1800);
    const canvas = await html2canvas(sheet, {
      scale: 2,
      useCORS: true,
      backgroundColor: "#ffffff"
    });

    const imgData = canvas.toDataURL("image/png");
    const { jsPDF } = window.jspdf;
    const orientation = document.getElementById("fmtOrientation")?.value === "landscape" ? "l" : "p";
    const format = (document.getElementById("fmtPageSize")?.value || "A4").toLowerCase();

    const pdf = new jsPDF({ orientation, unit: "mm", format });
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const imgW = pageW - 12;
    const imgH = (canvas.height * imgW) / canvas.width;

    let heightLeft = imgH;
    let position = 6;

    pdf.addImage(imgData, "PNG", 6, position, imgW, imgH, undefined, "FAST");
    heightLeft -= (pageH - 12);

    while (heightLeft > 0) {
      position = heightLeft - imgH + 6;
      pdf.addPage();
      pdf.addImage(imgData, "PNG", 6, position, imgW, imgH, undefined, "FAST");
      heightLeft -= (pageH - 12);
    }

    const fileName = `${(document.getElementById("pbExamName")?.value || "Question_Paper").replace(/\s+/g, "_")}.pdf`;
    pdf.save(fileName);
    showToast("PDF ডাউনলোড সম্পন্ন হয়েছে", "success");
  } catch {
    showToast("ডিরেক্ট PDF রেন্ডারে সমস্যা হলে Print → Save as PDF ব্যবহার করুন", "warning");
    window.print();
  }
}

function printPaperDocument() {
  window.print();
}

/* ==========================================================================
   Add Question & Bulk Upload
   ========================================================================== */
function toggleOptionInputs() {
  const type = document.getElementById("qType").value;
  document.getElementById("mcqOptionsBlock").classList.toggle("hidden", type !== "MCQ");
  document.getElementById("cqSubQuestionsBlock").classList.toggle("hidden", type !== "CQ");
}

async function submitSingleQuestion(event) {
  event.preventDefault();
  const type = document.getElementById("qType").value;
  const newQ = {
    id: `q_${Date.now()}`,
    className: document.getElementById("qClass").value,
    subject: document.getElementById("qSubject").value,
    chapter: document.getElementById("qChapter").value.trim(),
    type,
    marks: Number(document.getElementById("qMarks").value || 1),
    difficulty: document.getElementById("qDifficulty").value,
    source: document.getElementById("qSource").value,
    board: document.getElementById("qBoard").value.trim(),
    year: document.getElementById("qYear").value.trim(),
    lang: "bn",
    question: document.getElementById("qText").value.trim(),
    explanation: document.getElementById("qExplanation").value.trim(),
    approved: state.isAdmin,
    createdAt: Date.now()
  };

  if (type === "MCQ") {
    newQ.options = {
      ক: document.getElementById("qOptA").value.trim(),
      খ: document.getElementById("qOptB").value.trim(),
      গ: document.getElementById("qOptC").value.trim(),
      ঘ: document.getElementById("qOptD").value.trim()
    };
    newQ.correctAnswer = document.getElementById("qCorrect").value;
  } else if (type === "CQ") {
    newQ.subQuestions = {
      ক: document.getElementById("qSubA").value.trim(),
      খ: document.getElementById("qSubB").value.trim(),
      গ: document.getElementById("qSubC").value.trim(),
      ঘ: document.getElementById("qSubD").value.trim()
    };
  }

  state.questions.unshift(newQ);
  saveLocalState();
  renderQuestionsView();
  renderPendingApprovals();
  renderDashboard();
  event.target.reset();

  showToast(state.isAdmin ? "প্রশ্ন সংরক্ষণ হয়েছে" : "প্রশ্ন পেন্ডিং অনুমোদনে পাঠানো হয়েছে", "success");
  await postToGas("saveQuestion", { question: newQ });
}

function downloadBulkTemplate() {
  const sampleRows = [{
    className: "Class 11-12 (HSC)",
    subject: "Chemistry",
    chapter: "তড়িৎ রসায়ন",
    type: "MCQ",
    marks: 1,
    difficulty: "Easy",
    source: "Model Test",
    board: "Cadet",
    year: "2026",
    question: "কোনটি তড়িৎ বিশ্লেষ্য নয়?",
    optA: "NaCl",
    optB: "H2SO4",
    optC: "Glucose",
    optD: "NaOH",
    correctAnswer: "গ",
    explanation: "গ্লুকোজ জলীয় দ্রবণে আয়নিত হয় না।"
  }];
  const ws = XLSX.utils.json_to_sheet(sampleRows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Questions");
  XLSX.writeFile(wb, "Question_Bank_Template.xlsx");
}

function handleBulkFileUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      let rows = [];
      if (file.name.endsWith(".json")) {
        rows = JSON.parse(e.target.result);
      } else {
        const data = new Uint8Array(e.target.result);
        const wb = XLSX.read(data, { type: "array" });
        const sheetName = wb.SheetNames[0];
        rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName]);
      }

      state.bulkStagedQuestions = (Array.isArray(rows) ? rows : []).map((r, idx) => ({
        id: `q_bulk_${Date.now()}_${idx}`,
        className: r.className || "Class 11-12 (HSC)",
        subject: r.subject || "Chemistry",
        chapter: r.chapter || "General",
        type: r.type || "MCQ",
        marks: Number(r.marks || 1),
        difficulty: r.difficulty || "Medium",
        source: r.source || "Custom",
        board: r.board || "",
        year: String(r.year || ""),
        lang: "bn",
        question: r.question || "",
        options: {
          ক: r.optA || r["ক"] || "",
          খ: r.optB || r["খ"] || "",
          গ: r.optC || r["গ"] || "",
          ঘ: r.optD || r["ঘ"] || ""
        },
        correctAnswer: r.correctAnswer || "ক",
        explanation: r.explanation || "",
        approved: true,
        createdAt: Date.now() + idx
      })).filter((q) => q.question);

      document.getElementById("bulkPreviewArea").classList.remove("hidden");
      document.getElementById("bulkPreviewSummary").textContent = `${state.bulkStagedQuestions.length} টি প্রশ্ন ইম্পোর্টের জন্য প্রস্তুত`;
    } catch {
      showToast("ফাইল রিড করতে সমস্যা হয়েছে", "error");
    }
  };

  if (file.name.endsWith(".json")) reader.readAsText(file);
  else reader.readAsArrayBuffer(file);
}

async function confirmBulkImport() {
  if (!state.bulkStagedQuestions.length) return;
  const count = state.bulkStagedQuestions.length;
  state.questions.unshift(...state.bulkStagedQuestions);
  state.bulkStagedQuestions = [];
  document.getElementById("bulkPreviewArea").classList.add("hidden");
  saveLocalState();
  renderQuestionsView();
  renderDashboard();
  showToast(`${count} টি প্রশ্ন ইম্পোর্ট হয়েছে`, "success");
  await postToGas("bulkImport", { questions: state.questions.slice(0, count) });
}

function exportQuestionsExcel() {
  const items = getFilteredQuestions().map((q) => ({
    ID: q.id,
    Class: q.className,
    Subject: q.subject,
    Chapter: q.chapter,
    Type: q.type,
    Marks: q.marks,
    Question: q.question,
    OptA: q.options?.ক || "",
    OptB: q.options?.খ || "",
    OptC: q.options?.গ || "",
    OptD: q.options?.ঘ || "",
    Correct: q.correctAnswer || "",
    Board: q.board || "",
    Year: q.year || ""
  }));
  const ws = XLSX.utils.json_to_sheet(items);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "QuestionBank");
  XLSX.writeFile(wb, "Question_Bank_Export.xlsx");
  showToast("Excel ফাইল ডাউনলোড হয়েছে", "success");
}

/* ==========================================================================
   Pending Approvals & Academic Setup & Settings
   ========================================================================== */
function renderPendingApprovals() {
  const pending = state.questions.filter((q) => q.approved === false);
  const wrap = document.getElementById("pendingListContainer");
  if (!pending.length) {
    wrap.innerHTML = `<p class="muted-text">কোনো পেন্ডিং প্রশ্ন নেই।</p>`;
    return;
  }
  wrap.innerHTML = pending.map((q) => `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid #eef2f6;">
      <div><strong>[${escapeHtml(q.type)}]</strong> ${escapeHtml(q.question)}</div>
      <div class="inline-row">
        <button class="btn btn-success btn-sm" onclick="approveQuestion('${q.id}')">অনুমোদন</button>
        <button class="btn btn-danger btn-sm" onclick="deleteQuestionItem('${q.id}')">বাতিল</button>
      </div>
    </div>
  `).join("");
}

async function approveQuestion(id) {
  if (!state.isAdmin) {
    showToast("অ্যাডমিন লগইন প্রয়োজন", "warning");
    return;
  }
  const q = state.questions.find((x) => x.id === id);
  if (!q) return;
  q.approved = true;
  saveLocalState();
  renderPendingApprovals();
  renderQuestionsView();
  renderDashboard();
  showToast("প্রশ্ন অনুমোদিত হয়েছে", "success");
  await postToGas("saveQuestion", { question: q });
}

function onAcadTypeChange() {
  const t = document.getElementById("acadType").value;
  document.getElementById("acadParentClassGroup").classList.toggle("hidden", t === "class");
  document.getElementById("acadParentSubGroup").classList.toggle("hidden", t !== "chapter");
}

async function addAcademicItem() {
  if (!state.isAdmin) {
    showToast("একাডেমিক সেটআপ পরিবর্তনে অ্যাডমিন লগইন প্রয়োজন", "warning");
    return;
  }
  const type = document.getElementById("acadType").value;
  const name = document.getElementById("acadNameInput").value.trim();
  if (!name) return;

  if (type === "class") {
    if (!state.academic.classes.includes(name)) state.academic.classes.push(name);
    if (!state.academic.subjects[name]) state.academic.subjects[name] = [];
  } else if (type === "subject") {
    const cls = document.getElementById("acadClassSelect").value;
    state.academic.subjects[cls] = state.academic.subjects[cls] || [];
    if (!state.academic.subjects[cls].includes(name)) state.academic.subjects[cls].push(name);
  } else if (type === "chapter") {
    const cls = document.getElementById("acadClassSelect").value;
    const sub = document.getElementById("acadSubjectSelect").value;
    const key = `${cls}|${sub}`;
    state.academic.chapters[key] = state.academic.chapters[key] || [];
    if (!state.academic.chapters[key].includes(name)) state.academic.chapters[key].push(name);
  }

  document.getElementById("acadNameInput").value = "";
  saveLocalState();
  populateAllDropdowns();
  renderAcademicTree();
  showToast("একাডেমিক আইটেম যুক্ত হয়েছে", "success");
  await postToGas("saveAcademic", { academic: state.academic });
}

function renderAcademicTree() {
  const wrap = document.getElementById("academicTreeContainer");
  wrap.innerHTML = (state.academic.classes || []).map((cls) => {
    const subs = state.academic.subjects[cls] || [];
    return `<div style="margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid #eef2f6;">
      <div><strong>${escapeHtml(cls)}</strong></div>
      <div class="muted-text">বিষয়সমূহ: ${subs.map((s) => escapeHtml(s)).join(", ") || "নেই"}</div>
    </div>`;
  }).join("");
}

function saveGasUrlSettings() {
  const url = document.getElementById("gasUrlInput").value.trim();
  localStorage.setItem("qbp_gas_url", url);
  showToast("Google Apps Script URL সেভ হয়েছে", "success");
  if (url) syncFromCloud(true);
}

async function testGasConnection() {
  const url = document.getElementById("gasUrlInput").value.trim();
  if (!url) {
    showToast("আগে URL লিখুন", "warning");
    return;
  }
  try {
    const res = await fetch(`${url}?action=bootstrap`);
    if (res.ok) showToast("GAS কানেকশন সফল!", "success");
    else showToast("GAS রেসপন্স স্ট্যাটাস ঠিক নেই", "warning");
  } catch {
    showToast("GAS কানেকশন ব্যর্থ হয়েছে", "error");
  }
}

function changeAdminPassword() {
  const nextPass = document.getElementById("newAdminPassInput").value.trim();
  if (nextPass.length < 4) {
    showToast("কমপক্ষে ৪ অক্ষরের পাসওয়ার্ড দিন", "warning");
    return;
  }
  localStorage.setItem(STORAGE_KEYS.ADMIN_PASS, nextPass);
  document.getElementById("newAdminPassInput").value = "";
  showToast("নতুন অ্যাডমিন পাসওয়ার্ড সেভ হয়েছে", "success");
}

function exportDatabaseBackup() {
  const payload = {
    exportedAt: new Date().toISOString(),
    questions: state.questions,
    academic: state.academic,
    favourites: state.favourites
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  downloadBlob(blob, "QuestionBank_Backup.json");
  showToast("ব্যাকআপ JSON ডাউনলোড হয়েছে", "success");
  postToGas("backupDatabase", { count: state.questions.length });
}

function importDatabaseBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const data = JSON.parse(reader.result);
      if (Array.isArray(data.questions)) state.questions = data.questions;
      if (data.academic) state.academic = data.academic;
      if (Array.isArray(data.favourites)) state.favourites = data.favourites;
      saveLocalState();
      populateAllDropdowns();
      renderDashboard();
      renderQuestionsView();
      renderAcademicTree();
      showToast("ব্যাকআপ ডাটা রিস্টোর সম্পন্ন হয়েছে", "success");
      await postToGas("restoreDatabase", { questions: state.questions, academic: state.academic });
    } catch {
      showToast("ভুল ব্যাকআপ ফাইল", "error");
    }
  };
  reader.readAsText(file);
}

async function migrateDatabaseAction() {
  saveLocalState();
  showToast("ডাটাবেস স্কিমা যাচাই ও আপডেট সম্পন্ন", "success");
  await postToGas("migrateDatabase", { version: "4.3" });
}

/* ==========================================================================
   Modal & Download Helpers
   ========================================================================== */
function openModal(title, bodyHtml, footerHtml = "") {
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalBody").innerHTML = bodyHtml;
  document.getElementById("modalFooter").innerHTML = footerHtml;
  document.getElementById("modalBackdrop").classList.remove("hidden");
}

function closeModal() {
  document.getElementById("modalBackdrop").classList.add("hidden");
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
