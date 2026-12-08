const $ = id => document.getElementById(id);
const DEFAULT_API_URL = "https://script.google.com/macros/s/AKfycbwGe_fZ-Oc8w-HwzaYDcvJK_vvveYRIY7wqQLD1khGBkvnKRIP41vi8LADoJINnmBYxQA/exec";

function getAdminPass() {
  if (S.sheetAdminPass && String(S.sheetAdminPass).trim()) {
    return String(S.sheetAdminPass).trim();
  }
  return localStorage.getItem("qbp_admin_pass") || "admin123";
}

const S = {
  api: (localStorage.getItem("qbp_api") || DEFAULT_API_URL).trim(),
  lang: localStorage.getItem("qbp_lang") || "bn",
  generalFont: localStorage.getItem("qbp_general_font") || "'Kalpurush', 'Hind Siliguri', 'Inter', system-ui, sans-serif",
  generalFontSize: localStorage.getItem("qbp_general_font_size") || "16px",
  isAdmin: sessionStorage.getItem("qbp_is_admin") === "1",
  sheetAdminPass: "",
  classes: [], subjects: [], chapters: [], topics: [],
  questions: [], pendingQuestions: [], leaderboard: [], adminLoginLogs: [],
  boards: [], sources: [], papers: [], uploadLogs: [],
  tab: "classes",
  viewMode: "table",
  selectedIds: new Set(),
  manualSelectedIds: new Set(),
  duplicateIdsToRemove: [],
  drill: { classId: null, subjectId: null, chapterId: null, type: null },
  pendingBulk: { rows: [], type: "MCQ", isPolyBulk: false, fileName: "" },
  paperMode: "CQ_MCQ",
  showAnswerSheet: false,
  paperQuestions: [],
  manualBreaks: new Set(),
  paperLogo: "",
  replacingIndex: null,
  mock: { candidateName: "", chapterLabel: "", questions: [], answers: {}, secondsLeft: 0, timerId: null }
};

const PUBLIC_VIEWS = ["dashboard", "bank", "mocktest", "paper"];
const TYPES = ["MCQ", "CQ", "Short Question", "Broad Question", "Image-based Question"];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function normKey(v) {
  return String(v ?? "").trim().toLowerCase().replace(/\s+/g, " ");
}

function makeSlugId(prefix, label) {
  const clean = String(label ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "_")
    .replace(/^_+|_+$/g, "");
  return `${prefix}_${clean || Math.random().toString(36).slice(2, 8)}`;
}

/* AUTO-SYNC ACADEMIC DROPDOWNS & OPTIONS FROM ANY QUESTION/SHEET FIELDS */
function hydrateQuestionsAndAcademicAuto() {
  if (!Array.isArray(S.classes)) S.classes = [];
  if (!Array.isArray(S.subjects)) S.subjects = [];
  if (!Array.isArray(S.chapters)) S.chapters = [];
  if (!Array.isArray(S.topics)) S.topics = [];
  if (!Array.isArray(S.boards)) S.boards = [];
  if (!Array.isArray(S.questions)) S.questions = [];

  const ensureClass = (rawId, rawName) => {
    const cleanName = String(rawName ?? "").trim();
    const cleanId = String(rawId ?? "").trim();
    let found = S.classes.find(c =>
      (cleanId && (String(c.id) === cleanId || normKey(c.name) === normKey(cleanId))) ||
      (cleanName && (normKey(c.name) === normKey(cleanName) || String(c.id) === cleanName))
    );
    if (!found && (cleanName || cleanId)) {
      const nameVal = cleanName || cleanId;
      const idVal = cleanId && !normKey(cleanId).includes(" ") ? cleanId : makeSlugId("cls", nameVal);
      found = { id: idVal, name: nameVal, level: "", group: "" };
      S.classes.push(found);
    }
    return found;
  };

  const ensureSubject = (rawId, rawName, classId) => {
    const cleanName = String(rawName ?? "").trim();
    const cleanId = String(rawId ?? "").trim();
    let found = S.subjects.find(s =>
      (cleanId && (String(s.id) === cleanId || normKey(s.name) === normKey(cleanId))) ||
      (cleanName && (normKey(s.name) === normKey(cleanName) || String(s.id) === cleanName))
    );
    if (!found && (cleanName || cleanId)) {
      const nameVal = cleanName || cleanId;
      const idVal = cleanId && !normKey(cleanId).includes(" ") ? cleanId : makeSlugId("sub", nameVal);
      found = { id: idVal, name: nameVal, code: "", classId: classId || "", language: "" };
      S.subjects.push(found);
    } else if (found && classId && !found.classId) {
      found.classId = classId;
    }
    return found;
  };

  const ensureChapter = (rawId, rawName, subjectId, classId) => {
    const cleanName = String(rawName ?? "").trim();
    const cleanId = String(rawId ?? "").trim();
    let found = S.chapters.find(ch =>
      (cleanId && (String(ch.id) === cleanId || normKey(ch.name) === normKey(cleanId))) ||
      (cleanName && normKey(ch.name) === normKey(cleanName) && (!subjectId || !ch.subjectId || String(ch.subjectId) === String(subjectId)))
    );
    if (!found && (cleanName || cleanId)) {
      const nameVal = cleanName || cleanId;
      const idVal = cleanId && !normKey(cleanId).includes(" ") ? cleanId : makeSlugId("chap", `${subjectId || ""}_${nameVal}`);
      found = { id: idVal, name: nameVal, subjectId: subjectId || "", classId: classId || "", number: "" };
      S.chapters.push(found);
    } else if (found) {
      if (subjectId && !found.subjectId) found.subjectId = subjectId;
      if (classId && !found.classId) found.classId = classId;
    }
    return found;
  };

  const ensureTopic = (rawId, rawName, chapterId) => {
    const cleanName = String(rawName ?? "").trim();
    const cleanId = String(rawId ?? "").trim();
    if (!cleanName && !cleanId) return null;
    let found = S.topics.find(tp =>
      (cleanId && (String(tp.id) === cleanId || normKey(tp.name) === normKey(cleanId))) ||
      (cleanName && normKey(tp.name) === normKey(cleanName))
    );
    if (!found) {
      const nameVal = cleanName || cleanId;
      const idVal = cleanId && !normKey(cleanId).includes(" ") ? cleanId : makeSlugId("top", nameVal);
      found = { id: idVal, name: nameVal, chapterId: chapterId || "" };
      S.topics.push(found);
    } else if (chapterId && !found.chapterId) {
      found.chapterId = chapterId;
    }
    return found;
  };

  const ensureBoard = rawBoard => {
    const bName = String(rawBoard ?? "").trim();
    if (!bName) return;
    const exists = S.boards.some(b => normKey(b.name) === normKey(bName));
    if (!exists) {
      S.boards.push({ id: makeSlugId("brd", bName), name: bName, code: "" });
    }
  };

  S.questions = S.questions.map(q => {
    const item = { ...q };

    if (!item.text) {
      item.text = String(item.Question || item.question || item["Main Question"] || item.Main_Question || "").trim();
    }
    if (!item.type) {
      item.type = String(item.Type || item.type || (item["Option A"] || item["Option_A"] ? "MCQ" : item["Sub Question A"] ? "CQ" : "MCQ")).trim();
    }
    if (item.marks === undefined || item.marks === null || item.marks === "") {
      item.marks = Number(item.Marks || item.marks) || (item.type === "CQ" ? 10 : 1);
    }
    if (!item.difficulty) item.difficulty = String(item.Difficulty || item.difficulty || "Medium").trim();
    if (!item.board) item.board = String(item.Board || item.board || "").trim();
    if (!item.year) item.year = String(item.Year || item.year || "").trim();
    if (!item.sourceType) item.sourceType = String(item.Source || item.source || item.sourceType || "Own Questions").trim();
    if (!item.language) item.language = String(item.Language || item.language || "Bangla").trim();
    if (!item.tags) item.tags = String(item.Tags || item.tags || "").trim();
    if (!item.explanation) item.explanation = String(item.Explanation || item.explanation || "").trim();

    if (!Array.isArray(item.options) || !item.options.length) {
      const rawAns = String(item["Right Answer"] || item["Correct Answer"] || item.rightAnswer || item.answer || "").trim().toUpperCase();
      const mapAns = rawAns === "ক" ? "A" : rawAns === "খ" ? "B" : rawAns === "গ" ? "C" : rawAns === "ঘ" ? "D" : rawAns;
      const optPairs = [
        ["A", item["Option A"] ?? item["Option_A"] ?? item.optA ?? item.opt_0],
        ["B", item["Option B"] ?? item["Option_B"] ?? item.optB ?? item.opt_1],
        ["C", item["Option C"] ?? item["Option_C"] ?? item.optC ?? item.opt_2],
        ["D", item["Option D"] ?? item["Option_D"] ?? item.optD ?? item.opt_3]
      ];
      const builtOpts = optPairs
        .map(([ltr, val]) => ({ text: String(val ?? "").trim(), correct: mapAns === ltr }))
        .filter(o => o.text);
      if (builtOpts.length) item.options = builtOpts;
    }

    const clsObj = ensureClass(item.classId, item.class || item.Class || item.className);
    if (clsObj) item.classId = clsObj.id;

    const subObj = ensureSubject(item.subjectId, item.subject || item.Subject || item.subjectName, item.classId);
    if (subObj) item.subjectId = subObj.id;

    const chapObj = ensureChapter(item.chapterId, item.chapter || item.Chapter || item.chapterName, item.subjectId, item.classId);
    if (chapObj) item.chapterId = chapObj.id;

    const topObj = ensureTopic(item.topicId, item.topic || item.Topic || item.topicName, item.chapterId);
    if (topObj) item.topicId = topObj.id;

    if (item.board) ensureBoard(item.board);
    return item;
  });

  // Also hydrate any standalone Class/Subject/Chapter/Topic/Board entries from sheet arrays
  S.subjects.forEach(s => {
    const c = ensureClass(s.classId, s.class || s.Class || s.className);
    if (c && !s.classId) s.classId = c.id;
  });
  S.chapters.forEach(ch => {
    const c = ensureClass(ch.classId, ch.class || ch.Class || ch.className);
    if (c && !ch.classId) ch.classId = c.id;
    const s = ensureSubject(ch.subjectId, ch.subject || ch.Subject || ch.subjectName, ch.classId);
    if (s && !ch.subjectId) ch.subjectId = s.id;
  });
  S.topics.forEach(tp => {
    const ch = ensureChapter(tp.chapterId, tp.chapter || tp.Chapter || tp.chapterName, tp.subjectId, tp.classId);
    if (ch && !tp.chapterId) tp.chapterId = ch.id;
  });
}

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
  if (q?.isPoly) return true;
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

const clsName = id => S.classes.find(x => String(x.id) === String(id) || normKey(x.name) === normKey(id))?.name || String(id || "—");
const subjName = id => S.subjects.find(x => String(x.id) === String(id) || normKey(x.name) === normKey(id))?.name || String(id || "—");
const chapName = id => S.chapters.find(x => String(x.id) === String(id) || normKey(x.name) === normKey(id))?.name || String(id || "—");

let toastTimer = null;
function msg(t) {
  const x = $("toast");
  if (!x) return;
  x.textContent = t;
  x.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => x.classList.remove("show"), 3600);
}

function applyGeneralFont(fontVal, sizeVal) {
  S.generalFont = fontVal || "'Kalpurush', 'Hind Siliguri', 'Inter', system-ui, sans-serif";
  S.generalFontSize = sizeVal || "16px";
  localStorage.setItem("qbp_general_font", S.generalFont);
  localStorage.setItem("qbp_general_font_size", S.generalFontSize);
  document.documentElement.style.setProperty("--app-font", S.generalFont);
  document.documentElement.style.setProperty("--base-size", S.generalFontSize);
  document.body.style.fontFamily = S.generalFont;
  document.body.style.fontSize = S.generalFontSize;
  if ($("generalFontSelect")) $("generalFontSelect").value = S.generalFont;
  if ($("generalFontSizeSelect")) $("generalFontSizeSelect").value = S.generalFontSize;
}

function saveLocalExtras() {
  try {
    localStorage.setItem("qbp_pending_questions", JSON.stringify(S.pendingQuestions));
    localStorage.setItem("qbp_leaderboard", JSON.stringify(S.leaderboard));
    localStorage.setItem("qbp_admin_login_logs", JSON.stringify(S.adminLoginLogs));
  } catch (_) {}
}

function loadLocalExtras() {
  try {
    const p = JSON.parse(localStorage.getItem("qbp_pending_questions") || "[]");
    const l = JSON.parse(localStorage.getItem("qbp_leaderboard") || "[]");
    const logs = JSON.parse(localStorage.getItem("qbp_admin_login_logs") || "[]");
    if (Array.isArray(p) && p.length) S.pendingQuestions = p;
    if (Array.isArray(l) && l.length) S.leaderboard = l;
    if (Array.isArray(logs) && logs.length && !S.adminLoginLogs.length) S.adminLoginLogs = logs;
  } catch (_) {}
}

function setBgDock(visible, title = "", pct = 0, subText = "") {
  const dock = $("bgTaskDock");
  if (!dock) return;
  dock.classList.toggle("hidden", !visible);
  if (title && $("bgTaskTitle")) $("bgTaskTitle").textContent = title;
  if ($("bgTaskFill")) $("bgTaskFill").style.width = `${Math.max(0, Math.min(100, pct))}%`;
  if (subText && $("bgTaskText")) $("bgTaskText").textContent = subText;
}
if ($("closeBgDockBtn")) $("closeBgDockBtn").onclick = () => $("bgTaskDock").classList.add("hidden");

let activeLoaders = 0;
function setLoading(on) {
  if (on) activeLoaders++;
  else activeLoaders = Math.max(0, activeLoaders - 1);
  if ($("globalLoader")) $("globalLoader").classList.toggle("hidden", activeLoaders === 0);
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

function jsonpRequest(action, data = {}, timeoutMs = 35000) {
  return new Promise((resolve, reject) => {
    const cleanUrl = String(S.api || "").trim();
    if (!cleanUrl) return reject(new Error("Settings থেকে Google Apps Script /exec URL যুক্ত করুন।"));
    const cb = "qbp_" + Date.now() + "_" + Math.floor(Math.random() * 999999);
    const script = document.createElement("script");
    const payload = encodeURIComponent(JSON.stringify({ action, ...data }));
    const timer = setTimeout(() => {
      clean();
      reject(new Error("API timeout। Apps Script deployment access 'Anyone' আছে কি না পরীক্ষা করুন।"));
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
  const timeoutMs = opts.timeoutMs || 45000;
  if (showLoader) setLoading(true);
  try {
    if (!S.api) throw new Error("Settings থেকে Google Apps Script /exec URL যুক্ত করুন।");
    const serialized = JSON.stringify({ action, ...data });
    const encodedLen = encodeURIComponent(serialized).length;

    if (encodedLen <= 1850 && !opts.forcePost) {
      return await jsonpRequest(action, data, timeoutMs);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(S.api, {
        method: "POST",
        redirect: "follow",
        signal: controller.signal,
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: serialized
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const json = text ? JSON.parse(text) : {};
      if (!(json.ok || json.success)) throw new Error(json.error || json.message || "API error");
      return json;
    } catch (postErr) {
      clearTimeout(timer);
      if (encodedLen <= 4500) return await jsonpRequest(action, data, timeoutMs);
      throw postErr;
    }
  } finally {
    if (showLoader) setLoading(false);
  }
}

/* Admin Login & DB Log (Supports Google Sheet Password Override) */
async function recordAdminLoginToDB(status) {
  const entry = {
    id: "adm_log_" + Date.now(),
    event: "Admin Login",
    status,
    time: new Date().toLocaleString("bn-BD")
  };
  S.adminLoginLogs.unshift(entry);
  S.adminLoginLogs = S.adminLoginLogs.slice(0, 60);
  saveLocalExtras();
  renderAdminLogs();

  if (S.api) {
    try {
      await api("saveAdminLog", { log: entry });
    } catch (_) {}
  }
}

function applyAdminState() {
  const logged = S.isAdmin;
  if ($("adminBadge")) {
    $("adminBadge").textContent = logged ? "🔓 Admin Mode" : "🔒 Public";
    $("adminBadge").classList.toggle("ok", logged);
  }
  if ($("sidebarAdminBtn")) $("sidebarAdminBtn").textContent = logged ? "🔒 অ্যাডমিন লগআউট" : "🔐 অ্যাডমিন লগইন";
  if ($("topAdminToggleBtn")) $("topAdminToggleBtn").textContent = logged ? "🔒 লগআউট" : "🔐 অ্যাডমিন লগইন";
  if ($("adminMenuSection")) $("adminMenuSection").classList.toggle("hidden", !logged);
  document.querySelectorAll(".admin-only-ui").forEach(el => el.classList.toggle("hidden", !logged));
  if ($("sidePendingCount")) $("sidePendingCount").textContent = S.pendingQuestions.length;

  const activeViewEl = document.querySelector(".view.active");
  const activeViewName = activeViewEl ? activeViewEl.id.replace("view-", "") : "dashboard";
  if (!logged && !PUBLIC_VIEWS.includes(activeViewName)) {
    nav("dashboard");
  }

  renderBank();
  renderPendingQueue();
  renderAdminLogs();
}

function openAdminLoginModal() {
  if (S.isAdmin) {
    S.isAdmin = false;
    sessionStorage.removeItem("qbp_is_admin");
    applyAdminState();
    msg("অ্যাডমিন লগআউট সম্পন্ন হয়েছে। পাবলিক ভিউ সক্রিয়।");
    return;
  }
  if ($("adminPassInput")) $("adminPassInput").value = "";
  if ($("adminLoginModal")) {
    $("adminLoginModal").classList.remove("hidden");
    $("adminPassInput")?.focus();
  }
}

if ($("sidebarAdminBtn")) $("sidebarAdminBtn").onclick = openAdminLoginModal;
if ($("topAdminToggleBtn")) $("topAdminToggleBtn").onclick = openAdminLoginModal;
if ($("closeAdminLogin")) $("closeAdminLogin").onclick = () => $("adminLoginModal").classList.add("hidden");
if ($("cancelAdminLogin")) $("cancelAdminLogin").onclick = () => $("adminLoginModal").classList.add("hidden");

if ($("adminLoginForm")) {
  $("adminLoginForm").onsubmit = async e => {
    e.preventDefault();
    const pw = $("adminPassInput").value.trim();

    // If API is configured, check latest sheet password if returned
    if (S.api) {
      try {
        const chk = await api("verifyAdminPass", { password: pw }, { showLoader: false, timeoutMs: 8000 });
        if (chk && typeof chk.valid === "boolean") {
          if (chk.valid) {
            if (chk.adminPass) S.sheetAdminPass = String(chk.adminPass).trim();
            S.isAdmin = true;
            sessionStorage.setItem("qbp_is_admin", "1");
            $("adminLoginModal").classList.add("hidden");
            await recordAdminLoginToDB("Success");
            applyAdminState();
            msg("অ্যাডমিন প্যানেল আনলক হয়েছে!");
          } else {
            await recordAdminLoginToDB("Failed");
            msg("ভুল পাসওয়ার্ড!");
          }
          return;
        }
      } catch (_) {
        // Fallback to local/bootstrap password check
      }
    }

    if (pw === getAdminPass()) {
      S.isAdmin = true;
      sessionStorage.setItem("qbp_is_admin", "1");
      $("adminLoginModal").classList.add("hidden");
      await recordAdminLoginToDB("Success");
      applyAdminState();
      msg("অ্যাডমিন প্যানেল আনলক হয়েছে!");
    } else {
      await recordAdminLoginToDB("Failed");
      msg("ভুল পাসওয়ার্ড!");
    }
  };
}

function conn(ok, t) {
  if ($("status")) {
    $("status").textContent = t;
    $("status").classList.toggle("ok", ok);
  }
  if ($("sideStatus")) {
    $("sideStatus").textContent = ok ? "সংযুক্ত (Connected)" : "সংযুক্ত নয়";
    $("sideStatus").classList.toggle("ok", ok);
  }
}

async function refresh() {
  loadLocalExtras();
  if (!S.api) {
    conn(false, "সংযুক্ত নয়");
    hydrateQuestionsAndAcademicAuto();
    renderAll();
    return false;
  }
  try {
    const r = await api("bootstrap", {}, { showLoader: S.questions.length === 0 });
    if (r.data && typeof r.data === "object") {
      Object.assign(S, r.data);
    }
    const sheetPass = r.adminPass || r.data?.adminPass || r.settings?.adminPass || r.data?.settings?.adminPass || "";
    if (sheetPass) {
      S.sheetAdminPass = String(sheetPass).trim();
      localStorage.setItem("qbp_admin_pass", S.sheetAdminPass);
    }
    loadLocalExtras();
    hydrateQuestionsAndAcademicAuto();
    renderAll();
    conn(true, "Google Sheets সংযুক্ত");
    if ($("sideCounts")) $("sideCounts").textContent = `${S.questions.length} প্রশ্ন • ${S.classes.length} শ্রেণি`;
    if ($("connectMsg")) $("connectMsg").textContent = `সফলভাবে সংযুক্ত (v${r.version || "4.2"})। মোট ${S.questions.length}টি প্রশ্ন লোড হয়েছে।`;
    return true;
  } catch (e) {
    conn(false, "সংযোগ ব্যর্থ");
    if ($("connectMsg")) $("connectMsg").textContent = e.message;
    hydrateQuestionsAndAcademicAuto();
    renderAll();
    if (S.isAdmin) msg(e.message);
    return false;
  }
}

function nav(v) {
  if (!S.isAdmin && !PUBLIC_VIEWS.includes(v)) {
    msg("এই অংশটি শুধুমাত্র অ্যাডমিন প্যানেলের জন্য সংরক্ষিত।");
    return;
  }
  document.querySelectorAll(".view").forEach(x => x.classList.remove("active"));
  if ($("view-" + v)) $("view-" + v).classList.add("active");
  document.querySelectorAll(".nav").forEach(x => x.classList.toggle("active", x.dataset.view === v));
  const titles = {
    dashboard: "হোম / ড্যাশবোর্ড",
    bank: "প্রশ্ন ব্যাংক",
    mocktest: "মডেল টেস্ট দিন",
    paper: "প্রশ্নপত্র তৈরি",
    entry: "প্রশ্ন যুক্ত ও বাল্ক আপলোড",
    pending: "পেন্ডিং অনুমোদন",
    setup: "একাডেমিক সেটআপ",
    settings: "সেটিংস, ফন্ট ও পাসওয়ার্ড"
  };
  if ($("crumb")) $("crumb").textContent = titles[v] || v;
  if ($("sidebar")) $("sidebar").classList.remove("open");
  if (v === "paper") {
    renderPaperSelectors();
    renderManualFilters();
    renderManualCards();
    syncModeInputs();
    updatePaperTopBadges();
  }
}

document.querySelectorAll("[data-view]").forEach(x => (x.onclick = () => nav(x.dataset.view)));
document.querySelectorAll("[data-goto]").forEach(x => (x.onclick = () => nav(x.dataset.goto)));
if ($("goPaperFromBankBtn")) $("goPaperFromBankBtn").onclick = () => nav("paper");
if ($("menu")) $("menu").onclick = () => $("sidebar").classList.toggle("open");
if ($("refreshBtn")) $("refreshBtn").onclick = () => refresh();

function renderAll() {
  hydrateQuestionsAndAcademicAuto();
  renderAutoScrollRecentQuestions();
  renderDashboardLeaderboard();
  renderStats();
  renderDrilldown();
  renderRecent();
  renderFilters();
  renderBank();
  renderManualFilters();
  renderManualCards();
  renderMockSelectors();
  renderLeaderboard();
  renderPendingQueue();
  renderSetup();
  renderAdminLogs();
  renderUploadLogs();
  updatePaperTopBadges();
  applyAdminState();
}

function renderAutoScrollRecentQuestions() {
  const track = $("autoScrollTrack");
  if (!track) return;
  if ($("dashQCountBadge")) $("dashQCountBadge").textContent = `${S.questions.length} প্রশ্ন`;
  const recent = S.questions.slice(-8).reverse();
  if (!recent.length) {
    track.innerHTML = `<div class="empty">এখনো কোনো প্রশ্ন যুক্ত করা হয়নি।</div>`;
    return;
  }
  const html = recent.map((q, idx) => `
    <div class="scroll-q-item">
      <b>${formatSerialNum(idx + 1, "bn")}. ${esc(q.text).slice(0, 120)}</b>
      <small>${[q.type || "MCQ", clsName(q.classId), subjName(q.subjectId), chapName(q.chapterId)].filter(x => x && x !== "—").map(esc).join(" • ")}</small>
    </div>
  `).join("");
  track.innerHTML = html + html;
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
      <span class="badge">${formatSerialNum(row.score, "bn")}/${formatSerialNum(row.total, "bn")} (${formatSerialNum(row.pct, "bn")}%)</span>
    </div>
  `).join("");
}

function renderStats() {
  if ($("sQuestions")) $("sQuestions").textContent = S.questions.length;
  if ($("sClasses")) $("sClasses").textContent = S.classes.length;
  if ($("sSubjects")) $("sSubjects").textContent = S.subjects.length;
  if ($("sChapters")) $("sChapters").textContent = S.chapters.length;
  if ($("sMCQ")) $("sMCQ").textContent = S.questions.filter(q => q.type === "MCQ").length;
  if ($("sCQ")) $("sCQ").textContent = S.questions.filter(q => q.type === "CQ").length;
  if ($("sSQ")) $("sSQ").textContent = S.questions.filter(q => q.type === "Short Question").length;
  if ($("sBroad")) $("sBroad").textContent = S.questions.filter(q => q.type === "Broad Question").length;
  if ($("sImage")) $("sImage").textContent = S.questions.filter(q => q.type === "Image-based Question" || q.imageUrl).length;
}

function renderDrilldown() {
  const { classId, subjectId, chapterId, type } = S.drill;
  const crumb = $("drillBreadcrumb");
  const box = $("drillContent");
  if (!crumb || !box) return;
  let crumbsHtml = `<button type="button" class="chip-btn ${!classId ? "active" : ""}" onclick="resetDrill()">সব শ্রেণি</button>`;
  if (classId) crumbsHtml += `<span>›</span><button type="button" class="chip-btn ${!subjectId ? "active" : ""}" onclick="setDrillClass('${classId}')">${esc(clsName(classId))}</button>`;
  if (subjectId) crumbsHtml += `<span>›</span><button type="button" class="chip-btn ${!chapterId ? "active" : ""}" onclick="setDrillSubject('${subjectId}')">${esc(subjName(subjectId))}</button>`;
  if (chapterId) crumbsHtml += `<span>›</span><button type="button" class="chip-btn ${!type ? "active" : ""}" onclick="setDrillChapter('${chapterId}')">${esc(chapName(chapterId))}</button>`;
  if (type) crumbsHtml += `<span>›</span><button type="button" class="chip-btn active">${esc(type)}</button>`;
  crumb.innerHTML = crumbsHtml;

  if (!classId) {
    if (!S.classes.length) {
      box.style.display = "grid";
      box.innerHTML = `<div class="empty">কোনো শ্রেণি তৈরি করা নেই।</div>`;
      return;
    }
    box.style.display = "grid";
    box.innerHTML = S.classes.map(c => {
      const qCount = S.questions.filter(q => String(q.classId) === String(c.id)).length;
      const subCount = S.subjects.filter(s => !s.classId || String(s.classId) === String(c.id)).length;
      const chapCount = S.chapters.filter(ch => String(ch.classId) === String(c.id) || !ch.classId).length;
      return `<div class="drill-card" onclick="setDrillClass('${c.id}')">
        <div>
          <b>🎓 ${esc(c.name)}</b>
          <small>${esc(c.level || "Academic")} ${c.group ? "• " + esc(c.group) : ""}</small><br>
          <small style="color:#1d4ed8;font-weight:600">${subCount} বিষয় • ${chapCount} অধ্যায়</small>
        </div>
        <span class="dc-count">${qCount} প্রশ্ন</span>
      </div>`;
    }).join("");
  } else if (!subjectId) {
    const subs = S.subjects.filter(s => !s.classId || String(s.classId) === String(classId));
    box.style.display = "grid";
    box.innerHTML = subs.length
      ? subs.map(s => {
          const cnt = S.questions.filter(q => String(q.classId) === String(classId) && String(q.subjectId) === String(s.id)).length;
          return `<div class="drill-card" onclick="setDrillSubject('${s.id}')">
            <div><b>📘 ${esc(s.name)}</b><small>কোড: ${esc(s.code || "—")}</small></div>
            <span class="dc-count">${cnt} প্রশ্ন</span>
          </div>`;
        }).join("")
      : `<div class="empty">এই শ্রেণিতে কোনো বিষয় পাওয়া যায়নি।</div>`;
  } else if (!chapterId) {
    const chaps = S.chapters.filter(ch => String(ch.subjectId) === String(subjectId) && (!ch.classId || String(ch.classId) === String(classId)));
    box.style.display = "grid";
    box.innerHTML = chaps.length
      ? chaps.map(ch => {
          const cnt = S.questions.filter(q => String(q.chapterId) === String(ch.id)).length;
          return `<div class="drill-card" onclick="setDrillChapter('${ch.id}')">
            <div><b>📑 অধ্যায় ${esc(ch.number || "")}: ${esc(ch.name)}</b><small>${esc(subjName(subjectId))}</small></div>
            <span class="dc-count">${cnt} প্রশ্ন</span>
          </div>`;
        }).join("")
      : `<div class="empty">এই বিষয়ে কোনো অধ্যায় পাওয়া যায়নি।</div>`;
  } else if (!type) {
    box.style.display = "grid";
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
    box.innerHTML = qs.length
      ? qs.map((q, idx) => `<div class="recent-item" style="margin-bottom:8px">
          <div><b>${idx + 1}. ${esc(q.text)}</b><small>নম্বর: ${q.marks || 1} • মান: ${esc(q.difficulty || "Medium")} • বোর্ড: ${esc(q.board || "—")}</small></div>
          <div class="rowgap">
            <button type="button" class="actionbtn" onclick="openViewQ('${q.id}')">দেখুন</button>
            <button type="button" class="actionbtn" onclick="addSingleToPaper('${q.id}')">+ প্রশ্নপত্র</button>
            ${S.isAdmin ? `<button type="button" class="actionbtn" onclick="editQ('${q.id}')">এডিট</button>` : ""}
          </div>
        </div>`).join("")
      : `<div class="empty">এই ক্যাটাগরিতে কোনো প্রশ্ন নেই।</div>`;
  }
}

window.resetDrill = () => { S.drill = { classId: null, subjectId: null, chapterId: null, type: null }; renderDrilldown(); };
window.setDrillClass = id => { S.drill = { classId: id, subjectId: null, chapterId: null, type: null }; renderDrilldown(); };
window.setDrillSubject = id => { S.drill.subjectId = id; S.drill.chapterId = null; S.drill.type = null; renderDrilldown(); };
window.setDrillChapter = id => { S.drill.chapterId = id; S.drill.type = null; renderDrilldown(); };
window.setDrillType = t => { S.drill.type = t; renderDrilldown(); };

function renderRecent() {
  if ($("recentQuestionsList")) {
    const rq = S.questions.slice(-6).reverse();
    $("recentQuestionsList").innerHTML = rq.length
      ? rq.map(q => `<div class="recent-item">
          <div><b>${esc(q.text).slice(0, 95)}</b><small>${esc(q.type)} • ${esc(clsName(q.classId))} • ${esc(subjName(q.subjectId))}</small></div>
          <span class="badge">${q.marks || 1} নম্বর</span>
        </div>`).join("")
      : `<div class="empty">এখনো কোনো প্রশ্ন যুক্ত করা হয়নি।</div>`;
  }
  if ($("recentPapersList")) {
    const rp = S.papers.slice(-6).reverse();
    $("recentPapersList").innerHTML = rp.length
      ? rp.map(p => `<div class="recent-item">
          <div><b>${esc(p.title)}</b><small>${esc(clsName(p.classId))} • ${esc(subjName(p.subjectId))} • পূর্ণমান: ${esc(p.fullMarks || "—")}</small></div>
          <small>${String(p.createdAt || "").slice(0, 10)}</small>
        </div>`).join("")
      : `<div class="empty">এখনো কোনো প্রশ্নপত্র সংরক্ষণ করা হয়নি।</div>`;
  }
}

/* MODEL TEST */
function renderMockSelectors() {
  if (!$("mtClass")) return;
  const fill = (el, list, lbl) => {
    const v = el.value;
    el.innerHTML = `<option value="">${lbl}</option>` + list.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
    el.value = v;
  };
  fill($("mtClass"), S.classes, "সব শ্রেণি");
  fill($("mtSubject"), S.subjects, "সব বিষয়");
  fill($("mtChapter"), S.chapters, "সব অধ্যায়");
}

if ($("mtSubject")) {
  $("mtSubject").onchange = () => {
    const sid = $("mtSubject").value;
    const chaps = S.chapters.filter(c => !sid || String(c.subjectId) === String(sid));
    $("mtChapter").innerHTML = `<option value="">সব অধ্যায়</option>` + chaps.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  };
}

function formatClock(sec) {
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${formatSerialNum(String(m).padStart(2, "0"), "bn")}:${formatSerialNum(String(s).padStart(2, "0"), "bn")}`;
}

if ($("startMockTestBtn")) {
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
}

function renderMockArena() {
  if (!$("mockQuestionsList")) return;
  $("mockQuestionsList").innerHTML = S.mock.questions.map((q, qIdx) => {
    const chosen = S.mock.answers[qIdx];
    return `<div class="modern-q-card">
      <div class="mock-q-top">
        <span class="mock-q-num">প্রশ্ন ${formatSerialNum(qIdx + 1, "bn")}</span>
        <span class="badge">${esc(chapName(q.chapterId) || "MCQ")}</span>
      </div>
      <div class="mock-q-stem-middle">${esc(q.text).replace(/\n/g, "<br>")}</div>
      <div class="mock-opts-readable-grid">
        ${q.options.map((opt, oIdx) => `
          <button type="button" class="mock-opt-readable-btn ${chosen === oIdx ? "selected" : ""}" onclick="selectMockOption(${qIdx}, ${oIdx})">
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
      <div class="mock-opts-readable-grid">
        ${q.options.map((opt, oIdx) => {
          let cls = "mock-opt-readable-btn";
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
  S.leaderboard = S.leaderboard.slice(0, 60);
  saveLocalExtras();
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

if ($("submitMockTestBtn")) $("submitMockTestBtn").onclick = () => submitMockExam(false);
if ($("resetMockTestBtn")) {
  $("resetMockTestBtn").onclick = () => {
    if (S.mock.timerId) clearInterval(S.mock.timerId);
    $("mockExamArena").classList.add("hidden");
    $("mockConfigCard").classList.remove("hidden");
  };
}
if ($("retakeMockBtn")) {
  $("retakeMockBtn").onclick = () => {
    $("mockResultCard").classList.add("hidden");
    $("mockConfigCard").classList.remove("hidden");
  };
}

/* SEPARATE BULK EXCEL TEMPLATES & FAST NON-BLOCKING BACKGROUND UPLOAD */
const TEMPLATES = {
  MCQ: [
    { Class: "Class 11", Subject: "Chemistry", Chapter: "Electrochemistry", Topic: "Faraday's Law", Question: "১ ফ্যারাডে সমান কত কুলম্ব?", "Option A": "96500 C", "Option B": "9650 C", "Option C": "965 C", "Option D": "9.65 C", "Right Answer": "A", Marks: 1, Difficulty: "Easy", Board: "Dhaka", Year: 2024, Source: "Board Questions", Language: "Bangla", Tags: "faraday", Explanation: "1 mole electron = 96500 C" },
    { Class: "Class 11", Subject: "Chemistry", Chapter: "Electrochemistry", Topic: "Faraday's Law", Question: "1 Faraday is equal to how many Coulombs?", "Option A": "96500 C", "Option B": "9650 C", "Option C": "965 C", "Option D": "9.65 C", "Right Answer": "A", Marks: 1, Difficulty: "Easy", Board: "Dhaka", Year: 2024, Source: "Board Questions", Language: "English", Tags: "faraday, english-version", Explanation: "1 mole electron = 96500 C" }
  ],
  MCQ_POLY: [
    { Class: "Class 11", Subject: "Chemistry", Chapter: "Electrochemistry", Topic: "Electrolytes", Question: "তড়িৎ বিশ্লেষ্যের ক্ষেত্রে—", "Statement i": "এটি দ্রবণে আয়ন উৎপন্ন করে", "Statement ii": "তড়িৎ পরিবহন করে", "Statement iii": "গলিত অবস্থায় পরিবাহী হয়", Footer: "নিচের কোনটি সঠিক?", "Option A": "i ও ii", "Option B": "i ও iii", "Option C": "ii ও iii", "Option D": "i, ii ও iii", "Right Answer": "D", Marks: 1, Difficulty: "Medium", Board: "Dhaka", Year: 2024, Source: "Board Questions", Language: "Bangla", Tags: "poly", Explanation: "সবগুলো বিবৃতি সঠিক।" }
  ],
  CQ: [
    { Class: "Class 11", Subject: "Chemistry", Chapter: "Electrochemistry", Topic: "Galvanic Cell", "Main Question": "Zn(s) | Zn2+(aq) || Cu2+(aq) | Cu(s) কোষটি লক্ষ্য কর।", "Sub Question A": "তড়িৎদ্বার বিভব কী?", "Sub Question B": "লবণ সেতুর ভূমিকা লেখ।", "Sub Question C": "কোষটির EMF নির্ণয় কর।", "Sub Question D": "বিক্রিয়াটি স্বতঃস্ফূর্ত হবে কি না বিশ্লেষণ কর।", Marks: 10, Difficulty: "Medium", Board: "Chattogram", Year: 2023, Source: "Board Questions", Language: "Bangla", Tags: "galvanic", Explanation: "" }
  ],
  "Short Question": [
    { Class: "Class 10", Subject: "Physics", Chapter: "Motion", Topic: "Acceleration", Question: "ত্বরণ কাকে বলে? এর একক ও মাত্রা লেখ।", Marks: 2, Difficulty: "Easy", Board: "Rajshahi", Year: 2024, Source: "Board Questions", Language: "Bangla", Tags: "motion", Explanation: "" }
  ],
  "Broad Question": [
    { Class: "Class 12", Subject: "Chemistry", Chapter: "Organic Chemistry", Topic: "Benzene", Question: "বেনজিনের নাইট্রেশন বিক্রিয়ার কৌশল বর্ণনা কর।", Marks: 5, Difficulty: "Hard", Board: "Sylhet", Year: 2022, Source: "College Questions", Language: "Bangla", Tags: "organic", Explanation: "" }
  ],
  "Image-based Question": [
    { Class: "Class 11", Subject: "Chemistry", Chapter: "Electrochemistry", Topic: "Electrolysis", Question: "উপরের চিত্রের তড়িৎ বিশ্লেষ্য কোষটির বিক্রিয়া লেখ।", "Image URL": "https://drive.google.com/uc?export=view&id=EXAMPLE", "Image Caption": "চিত্র: তড়িৎ বিশ্লেষ্য কোষ", Marks: 5, Difficulty: "Medium", Board: "Dhaka", Year: 2024, Source: "Own Questions", Language: "Bangla", Tags: "diagram", Explanation: "" }
  ]
};

document.querySelectorAll("[data-dl-tpl]").forEach(btn => {
  btn.onclick = () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন এই সুবিধা ব্যবহার করতে পারেন।");
    const t = btn.dataset.dlTpl;
    if (!window.XLSX) return msg("SheetJS লোড হয়নি। ইন্টারনেট সংযোগ পরীক্ষা করুন।");
    const ws = XLSX.utils.json_to_sheet(TEMPLATES[t]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Questions");
    XLSX.writeFile(wb, `QuestionBankPro_${t.replace(/\s+/g, "_")}_Template.xlsx`);
  };
});

document.querySelectorAll("[data-ul-tpl]").forEach(btn => {
  btn.onclick = () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন বাল্ক আপলোড করতে পারেন।");
    const t = btn.dataset.ulTpl;
    S.pendingBulk.isPolyBulk = t === "MCQ_POLY";
    S.pendingBulk.type = t === "MCQ_POLY" ? "MCQ" : t;
    $("typedExcelInput").click();
  };
});

if ($("typedExcelInput")) {
  $("typedExcelInput").onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
      if (!raw.length) throw new Error("Excel ফাইলটি খালি।");

      const qType = S.pendingBulk.type;
      const isPolyBulk = S.pendingBulk.isPolyBulk;

      const mapped = raw
        .map(r => {
          let qText = String(r.Question || r.question || r["Main Question"] || r.Main_Question || r.text || "").trim();
          const s1 = String(r["Statement i"] || r["Statement_i"] || r.stmt1 || "").trim();
          const s2 = String(r["Statement ii"] || r["Statement_ii"] || r.stmt2 || "").trim();
          const s3 = String(r["Statement iii"] || r["Statement_iii"] || r.stmt3 || "").trim();
          const footer = String(r.Footer || r.footer || (isPolyBulk ? "নিচের কোনটি সঠিক?" : "")).trim();

          if (s1 || s2 || s3) {
            const polyLines = [s1 ? `i. ${s1}` : "", s2 ? `ii. ${s2}` : "", s3 ? `iii. ${s3}` : "", footer].filter(Boolean).join("\n");
            qText = qText ? `${qText}\n${polyLines}` : polyLines;
          }

          const base = {
            type: "MCQ",
            isPoly: Boolean(isPolyBulk || s1 || s2 || s3),
            class: String(r.Class || r.class || "").trim(),
            subject: String(r.Subject || r.subject || "").trim(),
            chapter: String(r.Chapter || r.chapter || "").trim(),
            topic: String(r.Topic || r.topic || "").trim(),
            text: qText,
            marks: Number(r.Marks || r.marks) || (qType === "CQ" ? 10 : qType === "Broad Question" ? 5 : qType === "Short Question" ? 2 : 1),
            difficulty: String(r.Difficulty || r.difficulty || "Medium").trim(),
            board: String(r.Board || r.board || "").trim(),
            year: String(r.Year || r.year || "").trim(),
            sourceType: String(r.Source || r.source || r.sourceType || "Own Questions").trim(),
            language: String(r.Language || r.language || "Bangla").trim(),
            tags: String(r.Tags || r.tags || (isPolyBulk ? "poly, mcq" : "")).trim(),
            explanation: String(r.Explanation || r.explanation || "").trim(),
            imageUrl: String(r["Image URL"] || r.Image_URL || r.imageUrl || "").trim(),
            imageCaption: String(r["Image Caption"] || r.Image_Caption || r.imageCaption || "").trim()
          };

          if (!isPolyBulk) base.type = String(r.Type || r.type || qType).trim();

          if (base.type === "MCQ" || r["Option A"] || r.Option_A) {
            const ans = String(r["Right Answer"] || r["Correct Answer"] || r["Right_Answer"] || r.answer || "").trim().toUpperCase();
            const mapAns = ans === "ক" ? "A" : ans === "খ" ? "B" : ans === "গ" ? "C" : ans === "ঘ" ? "D" : ans;
            base.rightAnswer = mapAns || "A";
            base.options = ["A", "B", "C", "D"]
              .map(ltr => ({ text: String(r["Option " + ltr] || r["Option_" + ltr] || "").trim(), correct: mapAns === ltr }))
              .filter(o => o.text);
          }
          if (base.type === "CQ" || r["Sub Question A"] || r.Sub_A) {
            base.subQuestions = ["A", "B", "C", "D"]
              .map((ltr, idx) => ({ label: ["ক", "খ", "গ", "ঘ"][idx], text: String(r["Sub Question " + ltr] || r["Sub_" + ltr] || "").trim(), marks: idx + 1 }))
              .filter(sq => sq.text);
          }
          return base;
        })
        .filter(x => x.text || x.subject);

      if (!mapped.length) throw new Error("ফাইলে কোনো বৈধ প্রশ্ন সারি পাওয়া যায়নি।");
      S.pendingBulk = { rows: mapped, type: qType, isPolyBulk, fileName: file.name };
      renderBulkPreview();
    } catch (err) {
      msg(err.message);
    } finally {
      e.target.value = "";
    }
  };
}

function renderBulkPreview() {
  const { rows, type, isPolyBulk, fileName } = S.pendingBulk;
  $("bulkPreviewArea").classList.remove("hidden");
  $("bulkSummaryReport").classList.add("hidden");
  $("bpTitle").textContent = `প্রিভিউ: ${fileName} (${isPolyBulk ? "বহুপদী → Poly_MCQ" : type})`;
  $("bpSubtitle").textContent = `মোট ${rows.length}টি সারি পাওয়া গেছে। দ্রুত ব্যাকগ্রাউন্ডে আপলোড শুরু করতে পারেন।`;
  $("bpHead").innerHTML = `<tr><th>#</th><th>Class</th><th>Subject</th><th>Chapter</th><th>Question</th><th>Marks</th><th>Difficulty</th></tr>`;
  $("bpBody").innerHTML = rows.slice(0, 50).map((r, i) => `<tr>
    <td>${i + 1}</td><td>${esc(r.class)}</td><td>${esc(r.subject)}</td><td>${esc(r.chapter)}</td>
    <td>${esc(r.text).slice(0, 120)}</td><td>${esc(r.marks)}</td><td>${esc(r.difficulty)}</td>
  </tr>`).join("");
}

if ($("cancelBulkBtn")) $("cancelBulkBtn").onclick = () => $("bulkPreviewArea").classList.add("hidden");

function buildAdaptiveBatches(rows, baseMeta) {
  const batches = [];
  let current = [];
  const MAX_BATCH_SIZE = 25;
  const MAX_ENCODED_LEN = 3800;

  for (let i = 0; i < rows.length; i++) {
    const candidate = [...current, rows[i]];
    const testPayload = encodeURIComponent(JSON.stringify({
      action: "bulkImport",
      rows: candidate,
      meta: { ...baseMeta, offset: i, isLastBatch: false }
    }));
    if (current.length > 0 && (current.length >= MAX_BATCH_SIZE || testPayload.length > MAX_ENCODED_LEN)) {
      batches.push(current);
      current = [rows[i]];
    } else {
      current = candidate;
    }
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

async function sendBulkBatchWithRetry(batchRows, meta, maxRetries = 2) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await api("bulkImport", { rows: batchRows, meta }, { showLoader: false, timeoutMs: 45000, forcePost: true });
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) await new Promise(r => setTimeout(r, 300 * attempt));
    }
  }
  throw lastErr;
}

if ($("confirmBulkBtn")) {
  $("confirmBulkBtn").onclick = async () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন বাল্ক ইমপোর্ট করতে পারেন।");
    const { rows, type, fileName } = S.pendingBulk;
    if (!rows.length) return;
    if (!S.api) return msg("Settings থেকে Google Apps Script /exec URL যুক্ত করুন।");

    $("bulkSummaryReport").classList.add("hidden");
    $("confirmBulkBtn").disabled = true;
    $("cancelBulkBtn").disabled = true;

    let imported = 0, failed = 0, duplicates = 0, processedCount = 0;
    const allErrors = [];
    const batches = buildAdaptiveBatches(rows, { fileName, defaultType: type, totalRows: rows.length });

    setBgDock(true, `☁️ দ্রুত আপলোড চলছে: ${fileName}`, 2, `০ / ${rows.length} প্রশ্ন প্রসেস হচ্ছে`);

    try {
      for (let bIdx = 0; bIdx < batches.length; bIdx++) {
        const batch = batches[bIdx];
        const isLastBatch = bIdx === batches.length - 1;
        const offset = processedCount;
        processedCount += batch.length;

        const pct = Math.min(99, Math.round((processedCount / rows.length) * 100));
        setBgDock(true, `☁️ দ্রুত আপলোড চলছে (${pct}%)`, pct, `${processedCount} / ${rows.length} প্রশ্ন শিট ট্যাবে যাচ্ছে...`);

        const meta = { fileName, defaultType: type, offset, totalRows: rows.length, prevImported: imported, prevFailed: failed, prevDuplicates: duplicates, isLastBatch };
        try {
          const res = await sendBulkBatchWithRetry(batch, meta);
          imported += Number(res.imported) || 0;
          failed += Number(res.failed) || 0;
          duplicates += Number(res.duplicates) || 0;
          if (Array.isArray(res.errors)) allErrors.push(...res.errors);
        } catch (batchErr) {
          if (batch.length > 1) {
            for (let k = 0; k < batch.length; k++) {
              const singleLast = isLastBatch && k === batch.length - 1;
              const singleMeta = { fileName, defaultType: type, offset: offset + k, totalRows: rows.length, prevImported: imported, prevFailed: failed, prevDuplicates: duplicates, isLastBatch: singleLast };
              try {
                const sRes = await sendBulkBatchWithRetry([batch[k]], singleMeta, 2);
                imported += Number(sRes.imported) || 0;
                failed += Number(sRes.failed) || 0;
                duplicates += Number(sRes.duplicates) || 0;
                if (Array.isArray(sRes.errors)) allErrors.push(...sRes.errors);
              } catch (singleErr) {
                failed++;
                allErrors.push(`Row ${offset + k + 2}: ${singleErr.message}`);
              }
            }
          } else {
            failed += batch.length;
            allErrors.push(`Row ${offset + 2}: ${batchErr.message}`);
          }
        }
      }

      setBgDock(true, "✅ ব্যাকগ্রাউন্ড আপলোড সম্পন্ন", 100, `সফল: ${imported} • ডুপ্লিকেট: ${duplicates} • ব্যর্থ: ${failed}`);
      $("bulkSummaryReport").classList.remove("hidden");
      $("bulkSummaryReport").innerHTML = `
        <b>${imported > 0 || duplicates > 0 ? "✅ বাল্ক ইমপোর্ট সম্পন্ন হয়েছে:" : "⚠️ বাল্ক ইমপোর্ট রিপোর্ট:"}</b><br>
        • মোট সারি: <b>${rows.length}</b> | সফল: <b style="color:#059669">${imported}</b> | ডুপ্লিকেট: <b style="color:#d97706">${duplicates}</b> | ব্যর্থ: <b style="color:#dc2626">${failed}</b>
        ${allErrors.length ? `<div style="margin-top:6px;color:#b91c1c;font-size:12px"><b>ত্রুটিসমূহ:</b> ${esc(allErrors.slice(0, 10).join(" | "))}</div>` : ""}
      `;
      try { await refresh(); } catch (_) {}
      if (imported > 0) msg(`সফলভাবে ${imported}টি প্রশ্ন ইমপোর্ট হয়েছে!`);
    } catch (err) {
      setBgDock(true, "⚠️ আপলোডে সমস্যা হয়েছে", 100, err.message);
      msg(err.message);
    } finally {
      $("confirmBulkBtn").disabled = false;
      $("cancelBulkBtn").disabled = false;
    }
  };
}

/* RICH QUESTION EDITOR (ADMIN ONLY) */
document.querySelectorAll("[data-open-entry]").forEach(btn => {
  btn.onclick = () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন নতুন প্রশ্ন যুক্ত করতে পারেন।");
    openQ(null, btn.dataset.openEntry);
  };
});

function openQ(item = null, defaultType = "MCQ") {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন প্রশ্ন যুক্ত বা এডিট করতে পারেন।");
  const x = item || {};
  const isPolyMode = defaultType === "MCQ_POLY" || Boolean(x.isPoly);
  const qType = defaultType === "MCQ_POLY" ? "MCQ" : (x.type || defaultType);
  const subQs = Array.isArray(x.subQuestions) ? x.subQuestions : [];
  const getSub = idx => subQs[idx]?.text || "";

  $("modalTitle").textContent = item
    ? "প্রশ্ন সম্পাদনা করুন (Edit Question)"
    : (defaultType === "MCQ_POLY" ? "নতুন বহুপদী সমাপ্তিসূচক MCQ (i, ii, iii) যুক্ত করুন" : `নতুন ${qType} যুক্ত করুন`);
  $("questionForm").dataset.id = x.id || "";
  $("questionForm").dataset.isPoly = isPolyMode ? "1" : "0";

  const defaultPolyOpts = [
    { text: "i ও ii", correct: true },
    { text: "i ও iii", correct: false },
    { text: "ii ও iii", correct: false },
    { text: "i, ii ও iii", correct: false }
  ];
  const initialOpts = x.options && x.options.length ? x.options : (defaultType === "MCQ_POLY" ? defaultPolyOpts : []);

  $("questionFields").innerHTML = `
    <div class="qformgrid">
      <div class="formgroup"><label>প্রশ্নের ধরন (Question Type)</label>
        <select name="type" id="qTypeSelect" required>
          ${TYPES.map(t => `<option value="${t}" ${qType === t ? "selected" : ""}>${t}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>শ্রেণি (Class)</label>
        <select name="classId" id="qClassSelect"><option value="">শ্রেণি নির্বাচন করুন</option>
          ${S.classes.map(c => `<option value="${c.id}" ${String(x.classId) === String(c.id) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>বিষয় (Subject) *</label>
        <select name="subjectId" id="qSubjSelect" required><option value="">বিষয় নির্বাচন করুন</option>
          ${S.subjects.map(s => `<option value="${s.id}" ${String(x.subjectId) === String(s.id) ? "selected" : ""}>${esc(s.name)}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>অধ্যায় (Chapter)</label>
        <select name="chapterId" id="qChapSelect"><option value="">অধ্যায় নির্বাচন করুন</option>
          ${S.chapters.map(ch => `<option value="${ch.id}" ${String(x.chapterId) === String(ch.id) ? "selected" : ""}>${esc(ch.name)}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>টপিক (Topic)</label>
        <select name="topicId" id="qTopicSelect"><option value="">টপিক (ঐচ্ছিক)</option>
          ${S.topics.map(tp => `<option value="${tp.id}" ${String(x.topicId) === String(tp.id) ? "selected" : ""}>${esc(tp.name)}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>নম্বর (Marks)</label><input name="marks" type="number" step="0.5" value="${esc(x.marks || (qType === "CQ" ? 10 : 1))}"></div>
      <div class="formgroup"><label>কঠিনতার মান / স্তর (Difficulty)</label>
        <select name="difficulty">
          ${["Easy", "Medium", "Hard"].map(d => `<option ${x.difficulty === d ? "selected" : ""}>${d}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>প্রশ্নের উৎস (Source)</label>
        <select name="sourceType">
          ${["Own Questions", "Board Questions", "School Questions", "College Questions", "Model Test Questions", "Admission Questions"].map(s => `<option ${x.sourceType === s ? "selected" : ""}>${s}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>বোর্ড / প্রতিষ্ঠানের নাম</label><input name="board" value="${esc(x.board || "")}" placeholder="যেমন: Dhaka / Faujdarhat Cadet College"></div>
      <div class="formgroup"><label>পরীক্ষার সাল (Year)</label><input name="year" type="number" value="${esc(x.year || "")}" placeholder="2026"></div>
      <div class="formgroup"><label>ভাষা (Language)</label>
        <select name="language">
          ${["Bangla", "English", "Both"].map(l => `<option ${x.language === l ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>ট্যাগ (Tags)</label><input name="tags" value="${esc(x.tags || "")}" placeholder="faraday, cell, organic"></div>

      <div class="formgroup wide">
        <label>প্রশ্ন / উদ্দীপক (LaTeX Math সাপোর্টেড)</label>
        <div class="editor-toolbar">
          <button type="button" class="tb-btn" data-wrap="**"><b>B</b></button>
          <button type="button" class="tb-btn" data-wrap="*"><i>I</i></button>
          <button type="button" class="tb-btn" data-insert="^{2}">x²</button>
          <button type="button" class="tb-btn" data-insert="_{2}">x₂</button>
          <button type="button" class="tb-btn" data-insert="$\\frac{a}{b}$">Fraction</button>
          <button type="button" class="tb-btn" data-insert="$\\sqrt{x}$">√ Root</button>
          <button type="button" class="tb-btn" data-insert="$\\int_{a}^{b} f(x)dx$">∫ Int</button>
          <button type="button" class="tb-btn" data-insert="$\\frac{d}{dx}$">d/dx</button>
          <button type="button" class="tb-btn" data-insert="$\\sum_{i=1}^{n}$">∑ Sum</button>
          <button type="button" class="tb-btn" data-insert="$\\alpha, \\beta, \\theta, \\Delta, \\pi$">α β θ</button>
          <button type="button" class="tb-btn" data-insert="$\\rightarrow$">→</button>
          <button type="button" class="tb-btn" data-insert="$\\rightleftharpoons$">⇌</button>
          <button type="button" class="tb-btn" id="insertPolyStmtBtn" style="background:#ccfbf1;color:#0f766e;font-weight:700">+ বহুপদী বিবৃতি (i, ii, iii)</button>
        </div>
        <textarea name="text" id="qTextArea" required placeholder="এখানে প্রশ্ন বা উদ্দীপক লিখুন...">${esc(x.text || "")}</textarea>
        <div class="math-panel">
          <small style="font-weight:700;color:#475569">লাইভ প্রিভিউ:</small>
          <div id="mathLivePreview" class="math-live-box">${esc(x.text || "")}</div>
        </div>
      </div>

      <div class="formgroup wide ${qType !== "MCQ" ? "hidden" : ""}" id="polyGroup" style="background:#f0fdfa;padding:12px;border-radius:10px;border:1px solid #99f6e4">
        <div class="rowbetween" style="margin-bottom:6px">
          <label style="margin:0;color:#0f766e">বহুপদী সমাপ্তিসূচক বিবৃতিসমূহ (i, ii, iii)</label>
          <button type="button" class="ghost" id="fillPolyOptionsBtn" style="padding:3px 9px;font-size:12px">⚡ অপশনে i ও ii, i ও iii... বসান</button>
        </div>
        <div class="qformgrid">
          <input id="poly_i" placeholder="i. প্রথম বিবৃতি...">
          <input id="poly_ii" placeholder="ii. দ্বিতীয় বিবৃতি...">
          <input id="poly_iii" placeholder="iii. তৃতীয় বিবৃতি...">
          <input id="poly_footer" value="${defaultType === "MCQ_POLY" ? "নিচের কোনটি সঠিক?" : ""}" placeholder="যেমন: নিচের কোনটি সঠিক?">
        </div>
      </div>

      <div class="formgroup wide ${qType !== "MCQ" ? "hidden" : ""}" id="optionsGroup">
        <label>MCQ অপশনসমূহ (সঠিক উত্তরের পাশে টিক দিন)</label>
        <div class="qformgrid">
          ${[0, 1, 2, 3].map(idx => {
            const opt = initialOpts[idx] || {};
            const ltr = ["ক (A)", "খ (B)", "গ (C)", "ঘ (D)"][idx];
            return `<div style="display:flex;gap:6px;align-items:center">
              <input type="radio" name="correctOpt" value="${idx}" ${opt.correct || (idx === 0 && !initialOpts.length) ? "checked" : ""} style="width:auto">
              <input name="opt_${idx}" id="opt_${idx}" value="${esc(opt.text || "")}" placeholder="অপশন ${ltr}">
            </div>`;
          }).join("")}
        </div>
        <div style="margin-top:8px"><label>ব্যাখ্যা (Explanation - ঐচ্ছিক)</label><input name="explanation" value="${esc(x.explanation || "")}"></div>
      </div>

      <div class="formgroup wide ${qType !== "CQ" ? "hidden" : ""}" id="cqGroup">
        <label>সৃজনশীল উপ-প্রশ্নসমূহ (ক, খ, গ, ঘ)</label>
        <div class="qformgrid">
          <input name="cq_a" value="${esc(getSub(0))}" placeholder="ক (জ্ঞানমূলক - ১ নম্বর)">
          <input name="cq_b" value="${esc(getSub(1))}" placeholder="খ (অনুধাবনমূলক - ২ নম্বর)">
          <input name="cq_c" value="${esc(getSub(2))}" placeholder="গ (প্রয়োগমূলক - ৩ নম্বর)">
          <input name="cq_d" value="${esc(getSub(3))}" placeholder="ঘ (উচ্চতর দক্ষতা - ৪ নম্বর)">
        </div>
      </div>

      <div class="formgroup wide">
        <label>ছবি / ডায়াগ্রাম যুক্ত করুন (Google Drive-এ সংরক্ষিত হবে)</label>
        <div class="qformgrid">
          <input type="file" name="imageFile" accept="image/*">
          <input name="imageCaption" value="${esc(x.imageCaption || "")}" placeholder="ছবির ক্যাপশন (Caption)">
          <select name="imageAlign">
            <option value="center" ${x.imageAlign === "center" ? "selected" : ""}>Center Align</option>
            <option value="left" ${x.imageAlign === "left" ? "selected" : ""}>Left Align</option>
            <option value="right" ${x.imageAlign === "right" ? "selected" : ""}>Right Align</option>
          </select>
          <select name="imageWidth">
            <option value="100%" ${x.imageWidth === "100%" ? "selected" : ""}>Full Width (100%)</option>
            <option value="70%" ${x.imageWidth === "70%" ? "selected" : ""}>Medium (70%)</option>
            <option value="45%" ${x.imageWidth === "45%" ? "selected" : ""}>Compact (45%)</option>
          </select>
        </div>
        ${x.imageUrl ? `<img src="${esc(x.imageUrl)}" style="max-height:110px;margin-top:8px;border-radius:6px">` : ""}
      </div>
    </div>
  `;

  $("modal").classList.remove("hidden");

  const subjSel = $("qSubjSelect"), chapSel = $("qChapSelect");
  subjSel.onchange = () => {
    const sid = subjSel.value;
    const filteredChaps = S.chapters.filter(c => !sid || String(c.subjectId) === String(sid));
    chapSel.innerHTML = `<option value="">অধ্যায় নির্বাচন করুন</option>` + filteredChaps.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  };

  $("qTypeSelect").onchange = e => {
    const val = e.target.value;
    $("optionsGroup").classList.toggle("hidden", val !== "MCQ");
    $("polyGroup").classList.toggle("hidden", val !== "MCQ");
    $("cqGroup").classList.toggle("hidden", val !== "CQ");
  };

  const ta = $("qTextArea"), live = $("mathLivePreview");
  const updateLive = () => {
    const p1 = $("poly_i")?.value.trim();
    const p2 = $("poly_ii")?.value.trim();
    const p3 = $("poly_iii")?.value.trim();
    const pf = $("poly_footer")?.value.trim();
    let combined = ta.value;
    if (p1 || p2 || p3) {
      combined += "\n" + [p1 ? `i. ${p1}` : "", p2 ? `ii. ${p2}` : "", p3 ? `iii. ${p3}` : "", pf].filter(Boolean).join("\n");
    }
    live.innerHTML = esc(combined).replace(/\n/g, "<br>");
    renderMath(live);
  };
  ta.oninput = updateLive;
  ["poly_i", "poly_ii", "poly_iii", "poly_footer"].forEach(pid => {
    if ($(pid)) $(pid).oninput = updateLive;
  });
  updateLive();

  $("fillPolyOptionsBtn").onclick = () => {
    $("opt_0").value = "i ও ii";
    $("opt_1").value = "i ও iii";
    $("opt_2").value = "ii ও iii";
    $("opt_3").value = "i, ii ও iii";
    updateLive();
  };

  $("insertPolyStmtBtn").onclick = () => {
    $("poly_i").focus();
    $("fillPolyOptionsBtn").click();
  };

  document.querySelectorAll("[data-insert]").forEach(b => {
    b.onclick = () => {
      const start = ta.selectionStart, end = ta.selectionEnd;
      ta.value = ta.value.slice(0, start) + b.dataset.insert + ta.value.slice(end);
      ta.focus();
      updateLive();
    };
  });
  document.querySelectorAll("[data-wrap]").forEach(b => {
    b.onclick = () => {
      const start = ta.selectionStart, end = ta.selectionEnd, w = b.dataset.wrap;
      ta.value = ta.value.slice(0, start) + w + ta.value.slice(start, end) + w + ta.value.slice(end);
      updateLive();
    };
  });
}

if ($("closeModal")) $("closeModal").onclick = () => $("modal").classList.add("hidden");
if ($("cancelModal")) $("cancelModal").onclick = () => $("modal").classList.add("hidden");

async function fileData(file) {
  return new Promise((resolve, reject) => {
    const img = new Image(), reader = new FileReader();
    reader.onload = () => {
      img.onload = () => {
        const c = document.createElement("canvas");
        const scale = Math.min(1, 1100 / Math.max(img.width, img.height));
        c.width = Math.round(img.width * scale);
        c.height = Math.round(img.height * scale);
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL("image/jpeg", 0.72));
      };
      img.onerror = () => reject(new Error("ছবি পড়া যায়নি।"));
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

async function uploadImage(data) {
  const base = data.split(",")[1], mime = data.match(/^data:(.*?);/)[1], name = "qbp_" + Date.now() + ".jpg";
  const start = await api("imageStart", { name, mime, total: base.length });
  const id = start.uploadId;
  for (let i = 0; i < base.length; i += 1800) {
    await api("imageChunk", { uploadId: id, index: Math.floor(i / 1800), chunk: base.slice(i, i + 1800) });
  }
  const done = await api("imageFinish", { uploadId: id, total: Math.ceil(base.length / 1800) });
  return done.url;
}

if ($("questionForm")) {
  $("questionForm").onsubmit = async e => {
    e.preventDefault();
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন প্রশ্ন সংরক্ষণ করতে পারেন।");
    const f = e.currentTarget, fd = new FormData(f), raw = Object.fromEntries(fd.entries());
    try {
      const file = f.querySelector('[name="imageFile"]').files[0];
      const correctIdx = Number(raw.correctOpt ?? 0);
      const options = [0, 1, 2, 3]
        .map(i => ({ text: String(raw["opt_" + i] || "").trim(), correct: i === correctIdx }))
        .filter(o => o.text);
      const subQuestions = ["a", "b", "c", "d"]
        .map((ltr, idx) => ({ label: ["ক", "খ", "গ", "ঘ"][idx], text: String(raw["cq_" + ltr] || "").trim(), marks: idx + 1 }))
        .filter(sq => sq.text);

      let finalQuestionText = String(raw.text || "").trim();
      const p1 = $("poly_i")?.value.trim();
      const p2 = $("poly_ii")?.value.trim();
      const p3 = $("poly_iii")?.value.trim();
      const pf = $("poly_footer")?.value.trim();
      const hasPolyInputs = Boolean(p1 || p2 || p3);
      if (raw.type === "MCQ" && hasPolyInputs) {
        finalQuestionText += "\n" + [p1 ? `i. ${p1}` : "", p2 ? `ii. ${p2}` : "", p3 ? `iii. ${p3}` : "", pf].filter(Boolean).join("\n");
      }

      const isPoly = Boolean(f.dataset.isPoly === "1" || hasPolyInputs || isPolyTextFrontend(finalQuestionText));

      const payload = {
        type: raw.type, isPoly, classId: raw.classId, subjectId: raw.subjectId, chapterId: raw.chapterId, topicId: raw.topicId,
        marks: Number(raw.marks) || 1, difficulty: raw.difficulty, sourceType: raw.sourceType, board: raw.board,
        year: raw.year, language: raw.language, tags: raw.tags, text: finalQuestionText, explanation: raw.explanation || "",
        options, subQuestions, imageCaption: raw.imageCaption || "", imageAlign: raw.imageAlign, imageWidth: raw.imageWidth, active: true
      };

      if (file) {
        msg("ছবি Google Drive-এ আপলোড হচ্ছে...");
        payload.imageUrl = await uploadImage(await fileData(file));
      } else {
        payload.imageUrl = S.questions.find(q => String(q.id) === String(f.dataset.id))?.imageUrl || "";
      }

      await api("saveQuestion", { id: f.dataset.id, data: payload });
      $("modal").classList.add("hidden");
      await refresh();
      msg("প্রশ্ন সফলভাবে সংরক্ষিত হয়েছে।");
    } catch (err) {
      msg(err.message);
    }
  };
}

function isPolyTextFrontend(txt) {
  const s = String(txt || "");
  return /\bi\.\s/i.test(s) && /\bii\.\s/i.test(s);
}

/* SMART CASCADING FILTERS, QUESTION BANK & PUBLIC PERMISSIONS */
function renderFilters() {
  if (!$("fClass")) return;
  const curCls = $("fClass").value;
  $("fClass").innerHTML = `<option value="">সব শ্রেণি (Class)</option>` + S.classes.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  $("fClass").value = S.classes.some(c => String(c.id) === String(curCls)) ? curCls : "";

  const activeCls = $("fClass").value;
  const availSubjects = S.subjects.filter(s => !activeCls || !s.classId || String(s.classId) === String(activeCls));
  const curSub = $("fSubject").value;
  $("fSubject").innerHTML = `<option value="">সব বিষয় (Subject)</option>` + availSubjects.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  $("fSubject").value = availSubjects.some(s => String(s.id) === String(curSub)) ? curSub : "";

  const activeSub = $("fSubject").value;
  const availChapters = S.chapters.filter(c =>
    (!activeSub || String(c.subjectId) === String(activeSub)) &&
    (!activeCls || !c.classId || String(c.classId) === String(activeCls))
  );
  const curChap = $("fChapter").value;
  $("fChapter").innerHTML = `<option value="">সব অধ্যায় (Chapter)</option>` + availChapters.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  $("fChapter").value = availChapters.some(c => String(c.id) === String(curChap)) ? curChap : "";

  if ($("bulkMoveChapter")) {
    const curBulkChap = $("bulkMoveChapter").value;
    $("bulkMoveChapter").innerHTML = `<option value="">অধ্যায় পরিবর্তন করুন...</option>` + S.chapters.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
    $("bulkMoveChapter").value = S.chapters.some(c => String(c.id) === String(curBulkChap)) ? curBulkChap : "";
  }

  if ($("fBoard")) {
    const bCur = $("fBoard").value;
    $("fBoard").innerHTML = `<option value="">সব বোর্ড</option>` + S.boards.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join("");
    $("fBoard").value = S.boards.some(b => String(b.name) === String(bCur)) ? bCur : "";
  }
}

function filteredQuestions() {
  if (!$("search")) return [...S.questions];
  const q = $("search").value.toLowerCase().trim();
  const cls = $("fClass").value, sub = $("fSubject").value, chap = $("fChapter").value;
  const type = $("fType").value, src = $("fSource").value, brd = $("fBoard").value;
  const yr = $("fYear").value.trim(), diff = $("fDifficulty").value, lang = $("fLanguage").value;
  const fav = $("fFavOnly").checked;
  const sortMode = $("fSort").value || "newest";

  const list = S.questions.filter(x => {
    const optText = Array.isArray(x.options) ? x.options.map(o => o.text).join(" ") : "";
    return (
      (!q || [x.text, optText, x.board, x.year, x.tags, clsName(x.classId), subjName(x.subjectId), chapName(x.chapterId)].join(" ").toLowerCase().includes(q)) &&
      (!cls || String(x.classId) === String(cls)) &&
      (!sub || String(x.subjectId) === String(sub)) &&
      (!chap || String(x.chapterId) === String(chap)) &&
      (!type || x.type === type) &&
      (!src || x.sourceType === src) &&
      (!brd || normKey(x.board) === normKey(brd)) &&
      (!yr || String(x.year) === yr) &&
      (!diff || normKey(x.difficulty) === normKey(diff)) &&
      (!lang || normKey(x.language) === normKey(lang)) &&
      (!fav || x.favourite)
    );
  });

  if (sortMode === "oldest") return list;
  if (sortMode === "marks_desc") return [...list].sort((a, b) => (Number(b.marks) || 0) - (Number(a.marks) || 0));
  if (sortMode === "marks_asc") return [...list].sort((a, b) => (Number(a.marks) || 0) - (Number(b.marks) || 0));
  return [...list].reverse();
}

if ($("fClass")) {
  $("fClass").addEventListener("change", () => { renderFilters(); renderBank(); });
  $("fSubject").addEventListener("change", () => { renderFilters(); renderBank(); });
  ["search", "fChapter", "fType", "fSource", "fBoard", "fYear", "fDifficulty", "fLanguage", "fFavOnly", "fSort"].forEach(id => {
    if ($(id)) $(id).addEventListener(id === "search" || id === "fYear" ? "input" : "change", renderBank);
  });
}

if ($("resetFiltersBtn")) {
  $("resetFiltersBtn").onclick = () => {
    ["search", "fClass", "fSubject", "fChapter", "fType", "fSource", "fBoard", "fYear", "fDifficulty", "fLanguage"].forEach(id => { if ($(id)) $(id).value = ""; });
    if ($("fSort")) $("fSort").value = "newest";
    if ($("fFavOnly")) $("fFavOnly").checked = false;
    renderFilters();
    renderBank();
  };
}

if ($("viewTableBtn")) $("viewTableBtn").onclick = () => { S.viewMode = "table"; $("viewTableBtn").classList.add("active"); $("viewCardBtn")?.classList.remove("active"); renderBank(); };
if ($("viewCardBtn")) $("viewCardBtn").onclick = () => { S.viewMode = "card"; $("viewCardBtn").classList.add("active"); $("viewTableBtn")?.classList.remove("active"); renderBank(); };

function renderOptionsBlockHtml(q) {
  if (!Array.isArray(q.options) || !q.options.length) return "";
  return `<div class="bank-opt-mini-grid">
    ${q.options.map((o, idx) => `
      <div class="bank-opt-item ${S.isAdmin && o.correct ? "is-ans" : ""}">
        <span class="opt-lbl">${getOptLabel(idx, "bn")}</span>
        <span class="opt-txt">${esc(o.text)} ${S.isAdmin && o.correct ? "✓" : ""}</span>
      </div>
    `).join("")}
  </div>`;
}

function renderActionButtonsHtml(x) {
  const viewBtn = `<button type="button" class="actionbtn" onclick="openViewQ('${x.id}')" title="View">👁️ ভিউ</button>`;
  const addPaperBtn = `<button type="button" class="actionbtn secondary" onclick="addSingleToPaper('${x.id}')" title="Add to Paper">+ প্রশ্নপত্র</button>`;
  if (!S.isAdmin) {
    return `${viewBtn} ${addPaperBtn}`;
  }
  return `
    ${viewBtn}
    ${addPaperBtn}
    <button type="button" class="actionbtn ${x.favourite ? "fav-on" : ""}" onclick="toggleFav('${x.id}')" title="Favourite">★</button>
    <button type="button" class="actionbtn" onclick="editQ('${x.id}')" title="Edit">✏️</button>
    <button type="button" class="actionbtn" onclick="dupQ('${x.id}')" title="Duplicate">📋</button>
    <button type="button" class="actionbtn" onclick="delQ('${x.id}')" title="Delete">🗑️</button>
  `;
}

function renderBank() {
  if (!$("questionRows") || !$("cardViewWrap")) return;
  const rows = filteredQuestions();
  if ($("questionCount")) $("questionCount").textContent = `${rows.length} টি প্রশ্ন পাওয়া গেছে`;
  if ($("bankEmpty")) $("bankEmpty").classList.toggle("hidden", rows.length > 0);
  updateBulkBar();

  if ($("tableViewWrap")) $("tableViewWrap").classList.toggle("hidden", S.viewMode !== "table");
  $("cardViewWrap").classList.toggle("hidden", S.viewMode !== "card");

  if (S.viewMode === "table") {
    $("questionRows").innerHTML = rows.map(x => `<tr>
      <td><input type="checkbox" class="row-chk" value="${x.id}" ${S.selectedIds.has(String(x.id)) ? "checked" : ""}></td>
      <td>
        <div class="q-stem-text"><b>${esc(x.text).replace(/\n/g, "<br>")}</b>${x.imageUrl ? " 🖼️" : ""}</div>
        ${renderOptionsBlockHtml(x)}
      </td>
      <td><span class="badge">${esc(x.type)}</span><br><small>${x.marks || 1} নম্বর</small></td>
      <td><b>${esc(clsName(x.classId))}</b> • ${esc(subjName(x.subjectId))}<br><small>${esc(chapName(x.chapterId))}</small></td>
      <td>${esc(x.sourceType || "Own")}<br><small>${esc(x.board || "—")} ${x.year ? `(${esc(x.year)})` : ""}</small></td>
      <td>${esc(x.difficulty || "Medium")}</td>
      <td>${renderActionButtonsHtml(x)}</td>
    </tr>`).join("");
    renderMath($("questionRows"));
  } else {
    $("cardViewWrap").innerHTML = rows.map(x => `<div class="q-card">
      <div class="qc-top">
        <label><input type="checkbox" class="row-chk" value="${x.id}" ${S.selectedIds.has(String(x.id)) ? "checked" : ""}> <span class="badge">${esc(x.type)}</span></label>
        <span>${x.marks || 1} নম্বর • ${esc(x.difficulty || "Medium")}</span>
      </div>
      <div class="qc-body">
        <div class="q-stem-text"><b>${esc(x.text).replace(/\n/g, "<br>")}</b></div>
        ${renderOptionsBlockHtml(x)}
      </div>
      <div class="qc-meta">${esc(clsName(x.classId))} › ${esc(subjName(x.subjectId))} › ${esc(chapName(x.chapterId))}</div>
      <div class="qc-actions">${renderActionButtonsHtml(x)}</div>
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

if ($("selectAllRows")) {
  $("selectAllRows").onchange = e => {
    const rows = filteredQuestions();
    if (e.target.checked) rows.forEach(r => S.selectedIds.add(String(r.id)));
    else S.selectedIds.clear();
    renderBank();
  };
}

function updateBulkBar() {
  if ($("bulkActionBar")) $("bulkActionBar").classList.toggle("hidden", S.selectedIds.size === 0);
  if ($("selectedCount")) $("selectedCount").textContent = S.selectedIds.size;
}

window.openViewQ = id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  $("viewQBody").innerHTML = `
    <p><b>ধরন:</b> ${esc(q.type)} | <b>নম্বর:</b> ${q.marks || 1} | <b>মান:</b> ${esc(q.difficulty)}</p>
    <p><b>শ্রেণি:</b> ${esc(clsName(q.classId))} | <b>বিষয়:</b> ${esc(subjName(q.subjectId))} | <b>অধ্যায়:</b> ${esc(chapName(q.chapterId))}</p>
    <hr>
    <div style="font-size:15.5px;line-height:1.7">${esc(q.text).replace(/\n/g, "<br>")}</div>
    ${q.imageUrl ? `<img src="${esc(q.imageUrl)}" style="max-width:100%;margin:10px 0;border-radius:8px">` : ""}
    ${q.options?.length ? `<ul style="margin-top:10px">${q.options.map((o, i) => `<li><b>${getOptLabel(i, "bn")}</b> ${esc(o.text)}</li>`).join("")}</ul>` : ""}
    ${q.subQuestions?.length ? `<ul style="margin-top:10px">${q.subQuestions.map(s => `<li><b>(${esc(s.label)})</b> ${esc(s.text)}</li>`).join("")}</ul>` : ""}
    ${q.explanation ? `<div class="iconic-explain-box"><div class="iconic-explain-icon">💡</div><div class="iconic-explain-content"><b>ব্যাখ্যা</b><div>${esc(q.explanation)}</div></div></div>` : ""}
  `;
  $("viewQModal").classList.remove("hidden");
  renderMath($("viewQBody"));
};
if ($("closeViewQ")) $("closeViewQ").onclick = () => $("viewQModal").classList.add("hidden");

window.editQ = id => {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন প্রশ্ন এডিট করতে পারেন।");
  openQ(S.questions.find(x => String(x.id) === String(id)));
};
window.dupQ = async id => {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন প্রশ্ন ডুপ্লিকেট করতে পারেন।");
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  const copy = { ...q, text: q.text + " (Copy)" };
  delete copy.id;
  await api("saveQuestion", { id: "", data: copy });
  await refresh();
  msg("প্রশ্নটি ডুপ্লিকেট করা হয়েছে।");
};
window.toggleFav = async id => {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন প্রিয় (Favourite) আপডেট করতে পারেন।");
  await api("toggleFavourite", { id });
  await refresh();
};
window.delQ = async id => {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন প্রশ্ন ডিলিট করতে পারেন।");
  if (!confirm("আপনি কি নিশ্চিতভাবে এই প্রশ্নটি ডিলিট করতে চান?")) return;
  await api("deleteQuestion", { id });
  await refresh();
  msg("প্রশ্নটি ডিলিট হয়েছে।");
};
window.addSingleToPaper = id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  S.manualSelectedIds.add(String(id));
  if (!S.paperQuestions.some(x => String(x.id) === String(id))) {
    S.paperQuestions.push({ ...q, section: q.type });
    updatePaperTopBadges();
    msg("প্রশ্নটি প্রশ্নপত্রে যুক্ত হয়েছে।");
  } else {
    msg("এই প্রশ্নটি ইতোমধ্যে প্রশ্নপত্রে আছে।");
  }
};

if ($("applyBulkEditBtn")) {
  $("applyBulkEditBtn").onclick = async () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন বাল্ক এডিট করতে পারেন।");
    const ids = [...S.selectedIds];
    const updates = {};
    if ($("bulkMoveChapter").value) updates.chapterId = $("bulkMoveChapter").value;
    if ($("bulkSetDiff").value) updates.difficulty = $("bulkSetDiff").value;
    if (!Object.keys(updates).length) return msg("পরিবর্তনের জন্য অধ্যায় বা মান নির্বাচন করুন।");
    await api("bulkUpdateQuestions", { ids, updates });
    S.selectedIds.clear();
    await refresh();
    msg("নির্বাচিত প্রশ্নগুলো আপডেট হয়েছে।");
  };
}

if ($("bulkDeleteBtn")) {
  $("bulkDeleteBtn").onclick = async () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন প্রশ্ন ডিলিট করতে পারেন।");
    const ids = [...S.selectedIds];
    if (!confirm(`আপনি কি নিশ্চিতভাবে ${ids.length}টি প্রশ্ন ডিলিট করতে চান?`)) return;
    await api("bulkDeleteQuestions", { ids });
    S.selectedIds.clear();
    await refresh();
    msg("নির্বাচিত প্রশ্নগুলো ডিলিট হয়েছে।");
  };
}

if ($("addSelectedToPaperBtn")) {
  $("addSelectedToPaperBtn").onclick = () => {
    [...S.selectedIds].forEach(id => window.addSingleToPaper(id));
    nav("paper");
    renderPaper();
  };
}

if ($("exportBtn")) {
  $("exportBtn").onclick = () => {
    if (!S.isAdmin) return msg("এক্সেল এক্সপোর্ট শুধুমাত্র অ্যাডমিনের জন্য সংরক্ষিত।");
    if (!window.XLSX) return msg("Excel লাইব্রেরি লোড হয়নি।");
    const data = filteredQuestions().map(x => ({
      Class: clsName(x.classId), Subject: subjName(x.subjectId), Chapter: chapName(x.chapterId),
      Type: x.type, Question: x.text, Marks: x.marks, Difficulty: x.difficulty, Source: x.sourceType, Board: x.board, Year: x.year
    }));
    const ws = XLSX.utils.json_to_sheet(data), wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Questions");
    XLSX.writeFile(wb, "QuestionBankPro_Filtered_Export.xlsx");
  };
}

/* SMART PAPER GENERATOR */
function updatePaperTopBadges() {
  if ($("manualPickedBadge")) $("manualPickedBadge").textContent = S.manualSelectedIds.size;
  if ($("manualBtnCount")) $("manualBtnCount").textContent = S.manualSelectedIds.size;
  if ($("previewCountBadge")) $("previewCountBadge").textContent = S.paperQuestions.length;
}

function switchPaperSubTab(tabName) {
  document.querySelectorAll("[data-ptab]").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.ptab === tabName);
  });
  if (tabName === "manual") {
    if ($("paperTab-auto")) $("paperTab-auto").classList.add("hidden");
    if ($("paperTab-manual")) $("paperTab-manual").classList.remove("hidden");
    renderManualFilters();
    renderManualCards();
  } else {
    if ($("paperTab-manual")) $("paperTab-manual").classList.add("hidden");
    if ($("paperTab-auto")) $("paperTab-auto").classList.remove("hidden");
    if (tabName === "preview" && S.paperQuestions.length && $("paperPreview")) {
      renderPaper();
      $("paperPreview").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }
}

document.querySelectorAll("[data-ptab]").forEach(btn => {
  btn.onclick = () => switchPaperSubTab(btn.dataset.ptab);
});

function renderManualFilters() {
  const mCls = $("mClass");
  if (!mCls) return;
  const curCls = mCls.value;
  mCls.innerHTML = `<option value="">সব শ্রেণি</option>` + S.classes.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  mCls.value = S.classes.some(c => String(c.id) === String(curCls)) ? curCls : "";

  const activeCls = mCls.value;
  const subs = S.subjects.filter(s => !activeCls || !s.classId || String(s.classId) === String(activeCls));
  const curSub = $("mSubject").value;
  $("mSubject").innerHTML = `<option value="">সব বিষয়</option>` + subs.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  $("mSubject").value = subs.some(s => String(s.id) === String(curSub)) ? curSub : "";

  const activeSub = $("mSubject").value;
  const chaps = S.chapters.filter(c =>
    (!activeSub || String(c.subjectId) === String(activeSub)) &&
    (!activeCls || !c.classId || String(c.classId) === String(activeCls))
  );
  const curChap = $("mChapter").value;
  $("mChapter").innerHTML = `<option value="">সব অধ্যায়</option>` + chaps.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  $("mChapter").value = chaps.some(c => String(c.id) === String(curChap)) ? curChap : "";

  const curBrd = $("mBoard").value;
  $("mBoard").innerHTML = `<option value="">সব বোর্ড</option>` + S.boards.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join("");
  $("mBoard").value = S.boards.some(b => String(b.name) === String(curBrd)) ? curBrd : "";
}

function getManualFilteredQuestions() {
  const term = ($("mSearch")?.value || "").toLowerCase().trim();
  const cls = $("mClass")?.value || "";
  const sub = $("mSubject")?.value || "";
  const chap = $("mChapter")?.value || "";
  const type = $("mType")?.value || "";
  const brd = $("mBoard")?.value || "";
  const yr = ($("mYear")?.value || "").trim();
  const diff = $("mDifficulty")?.value || "";

  return S.questions.filter(q => {
    const optStr = Array.isArray(q.options) ? q.options.map(o => o.text).join(" ") : "";
    return (
      (!term || [q.text, optStr, q.board, q.year, clsName(q.classId), subjName(q.subjectId), chapName(q.chapterId)].join(" ").toLowerCase().includes(term)) &&
      (!cls || String(q.classId) === String(cls)) &&
      (!sub || String(q.subjectId) === String(sub)) &&
      (!chap || String(q.chapterId) === String(chap)) &&
      (!type || q.type === type) &&
      (!brd || normKey(q.board) === normKey(brd)) &&
      (!yr || String(q.year) === yr) &&
      (!diff || normKey(q.difficulty) === normKey(diff))
    );
  });
}

function renderManualCards() {
  const grid = $("manualCardsGrid");
  if (!grid) return;
  const list = getManualFilteredQuestions();
  if ($("manualCountText")) $("manualCountText").textContent = `${list.length} টি প্রশ্ন পাওয়া গেছে • নির্বাচিত: ${S.manualSelectedIds.size}টি`;
  if ($("manualEmpty")) $("manualEmpty").classList.toggle("hidden", list.length > 0);
  updatePaperTopBadges();

  grid.innerHTML = list.map((q, i) => {
    const picked = S.manualSelectedIds.has(String(q.id));
    return `<div class="q-card ${picked ? "picked-card" : ""}" onclick="toggleManualPick('${q.id}')">
      <div class="qc-top">
        <label onclick="event.stopPropagation()">
          <input type="checkbox" ${picked ? "checked" : ""} onchange="toggleManualPick('${q.id}')">
          <span class="badge">${esc(q.type || "MCQ")}</span>
        </label>
        <span class="muted">#${formatSerialNum(i + 1, "bn")}</span>
      </div>
      <div class="qc-body">
        <div class="q-stem-text"><b>${esc(q.text).replace(/\n/g, "<br>")}</b></div>
        ${renderOptionsBlockHtml(q)}
      </div>
      <div class="qc-meta">${[clsName(q.classId), subjName(q.subjectId), chapName(q.chapterId), q.board, q.year].filter(x => x && x !== "—").map(esc).join(" • ")}</div>
    </div>`;
  }).join("");
  renderMath(grid);
}

window.toggleManualPick = id => {
  const key = String(id);
  if (S.manualSelectedIds.has(key)) S.manualSelectedIds.delete(key);
  else S.manualSelectedIds.add(key);
  renderManualCards();
};

if ($("selectAllManualVisible")) {
  $("selectAllManualVisible").onchange = e => {
    const list = getManualFilteredQuestions();
    if (e.target.checked) list.forEach(q => S.manualSelectedIds.add(String(q.id)));
    else list.forEach(q => S.manualSelectedIds.delete(String(q.id)));
    renderManualCards();
  };
}

if ($("clearManualSelectionBtn")) {
  $("clearManualSelectionBtn").onclick = () => {
    S.manualSelectedIds.clear();
    renderManualCards();
    msg("ম্যানুয়াল সিলেকশন ক্লিয়ার করা হয়েছে।");
  };
}

if ($("applyManualToPaperBtn")) {
  $("applyManualToPaperBtn").onclick = () => {
    if (!S.manualSelectedIds.size) return msg("আগে অন্তত ১টি প্রশ্ন বেছে নিন।");
    const pickedList = S.questions
      .filter(q => S.manualSelectedIds.has(String(q.id)))
      .map(q => ({ ...q, section: q.type || "MCQ" }));
    S.manualBreaks.clear();
    S.paperQuestions = pickedList;
    switchPaperSubTab("auto");
    renderPaper();
    msg(`${pickedList.length}টি বাছাইকৃত প্রশ্ন নিয়ে প্রশ্নপত্র তৈরি হয়েছে!`);
  };
}

if ($("mClass")) {
  $("mClass").addEventListener("change", () => { renderManualFilters(); renderManualCards(); });
  $("mSubject").addEventListener("change", () => { renderManualFilters(); renderManualCards(); });
  ["mSearch", "mChapter", "mType", "mBoard", "mYear", "mDifficulty"].forEach(id => {
    if ($(id)) $(id).addEventListener(id === "mSearch" || id === "mYear" ? "input" : "change", renderManualCards);
  });
  if ($("resetManualFiltersBtn")) {
    $("resetManualFiltersBtn").onclick = () => {
      ["mSearch", "mClass", "mSubject", "mChapter", "mType", "mBoard", "mYear", "mDifficulty"].forEach(id => { if ($(id)) $(id).value = ""; });
      renderManualFilters();
      renderManualCards();
    };
  }
}

document.querySelectorAll("[data-toggle-wiz]").forEach(h => {
  h.onclick = () => h.parentElement.classList.toggle("collapsed");
});

function syncModeInputs() {
  if (!$("mcqCountGroup")) return;
  const m = S.paperMode;
  $("mcqCountGroup").classList.toggle("hidden", m === "CQ");
  if ($("mcqCognitiveBox")) $("mcqCognitiveBox").classList.toggle("hidden", m === "CQ");
  $("cqCountGroup").classList.toggle("hidden", m === "MCQ");
  if ($("mixedSplitMode")) $("mixedSplitMode").parentElement.classList.toggle("hidden", m !== "CQ_MCQ");

  const hints = {
    MCQ: "শুধু MCQ মোড: জ্ঞান/অনুধাবন/প্রয়োগ % ও বহুপদী হার অনুযায়ী MCQ নির্বাচন হবে।",
    CQ: "শুধু CQ মোড: নির্বাচিত শ্রেণি/বিষয়/অধ্যায় থেকে কেবল সৃজনশীল (CQ) প্রশ্ন দিয়ে প্রশ্নপত্র তৈরি হবে।",
    CQ_MCQ: "মিক্সড (CQ + MCQ) মোড: পেজের অর্ধেকে MCQ এবং অর্ধেকে CQ সাজানো হবে।"
  };
  if ($("paperModeHint")) $("paperModeHint").textContent = hints[m] || hints.CQ_MCQ;
}

document.querySelectorAll("[data-pmode]").forEach(btn => {
  btn.onclick = () => {
    S.paperMode = btn.dataset.pmode;
    document.querySelectorAll("[data-pmode]").forEach(b => b.classList.toggle("active", b === btn));
    syncModeInputs();
  };
});

function renderPaperSelectors() {
  if (!$("pClass")) return;
  const fill = (el, list, lbl) => {
    const v = el.value;
    el.innerHTML = `<option value="">${lbl}</option>` + list.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
    if (v) el.value = v;
  };
  fill($("pClass"), S.classes, "সব শ্রেণি (Class)");
  fill($("pSubject"), S.subjects, "সব বিষয় (Subject)");
  if ($("pBoard")) $("pBoard").innerHTML = `<option value="">সকল বোর্ড</option>` + S.boards.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join("");
}

function addChapterRule(chapterId = "", pct = 25) {
  if (!$("chapterRules")) return;
  const row = document.createElement("div");
  row.className = "rule";
  const subId = $("pSubject")?.value || "";
  const chaps = S.chapters.filter(c => !subId || String(c.subjectId) === String(subId));
  row.innerHTML = `<select class="rule-chapter"><option value="">অধ্যায় নির্বাচন</option>${chaps.map(c => `<option value="${c.id}" ${String(c.id) === String(chapterId) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
    <input class="rule-pct" type="number" min="0" max="100" value="${pct}" placeholder="%">
    <button type="button">×</button>`;
  row.querySelector("button").onclick = () => row.remove();
  $("chapterRules").appendChild(row);
}
if ($("addChapterRule")) $("addChapterRule").onclick = () => addChapterRule();

if ($("paperLogoInput")) {
  $("paperLogoInput").onchange = async e => {
    const f = e.target.files[0];
    if (f) {
      S.paperLogo = await fileData(f);
      if (S.paperQuestions.length) renderPaper();
    }
  };
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pickMcqWithPriority(pool, neededCount, rules, rSum, cogShares, polyNeeded, usedIds, warnings) {
  if (neededCount <= 0) return [];
  const allMcq = pool.filter(q => q.type === "MCQ" && !usedIds.has(String(q.id)));
  const polyPool = allMcq.filter(q => isPolyQuestion(q));
  const nonPolyPool = allMcq.filter(q => !isPolyQuestion(q));

  const targetPoly = Math.min(neededCount, Math.max(0, polyNeeded));
  const targetNormal = Math.max(0, neededCount - targetPoly);
  const picked = [];

  if (targetPoly > 0) {
    if (rules.length) {
      rules.forEach(rule => {
        const portion = rSum ? rule.pct / rSum : 1 / rules.length;
        const cPoly = Math.round(targetPoly * portion);
        const cPool = shuffle(polyPool.filter(q => String(q.chapterId) === String(rule.id) && !usedIds.has(String(q.id))));
        cPool.slice(0, cPoly).forEach(q => { usedIds.add(String(q.id)); picked.push({ ...q, section: "MCQ" }); });
      });
    }
    if (picked.length < targetPoly) {
      shuffle(polyPool.filter(q => !usedIds.has(String(q.id))))
        .slice(0, targetPoly - picked.length)
        .forEach(q => { usedIds.add(String(q.id)); picked.push({ ...q, section: "MCQ" }); });
    }
    if (picked.length < targetPoly) warnings.push(`⚠️ বহুপদী MCQ: প্রয়োজন ${targetPoly}টি, পাওয়া গেছে ${picked.length}টি।`);
  }

  const cogTargets = [
    { key: "knowledge", count: Math.round(targetNormal * cogShares.k) },
    { key: "comprehension", count: Math.round(targetNormal * cogShares.c) },
    { key: "application", count: Math.round(targetNormal * cogShares.a) }
  ];

  const normalPicked = [];
  if (rules.length) {
    rules.forEach(rule => {
      const portion = rSum ? rule.pct / rSum : 1 / rules.length;
      const chapQuota = Math.round(targetNormal * portion);
      const chapAvail = nonPolyPool.filter(q => String(q.chapterId) === String(rule.id) && !usedIds.has(String(q.id)));

      cogTargets.forEach(ct => {
        const subQuota = Math.max(0, Math.round(ct.count * portion));
        const matchCog = shuffle(chapAvail.filter(q => getCognitiveTier(q) === ct.key && !usedIds.has(String(q.id))));
        matchCog.slice(0, subQuota).forEach(q => { usedIds.add(String(q.id)); normalPicked.push({ ...q, section: "MCQ" }); });
      });

      const alreadyInChap = normalPicked.filter(q => String(q.chapterId) === String(rule.id)).length;
      if (alreadyInChap < chapQuota) {
        shuffle(chapAvail.filter(q => !usedIds.has(String(q.id))))
          .slice(0, chapQuota - alreadyInChap)
          .forEach(q => { usedIds.add(String(q.id)); normalPicked.push({ ...q, section: "MCQ" }); });
      }
    });
  } else {
    cogTargets.forEach(ct => {
      const matchCog = shuffle(nonPolyPool.filter(q => getCognitiveTier(q) === ct.key && !usedIds.has(String(q.id))));
      matchCog.slice(0, ct.count).forEach(q => { usedIds.add(String(q.id)); normalPicked.push({ ...q, section: "MCQ" }); });
    });
  }

  if (normalPicked.length < targetNormal) {
    shuffle(nonPolyPool.filter(q => !usedIds.has(String(q.id))))
      .slice(0, targetNormal - normalPicked.length)
      .forEach(q => { usedIds.add(String(q.id)); normalPicked.push({ ...q, section: "MCQ" }); });
  }

  picked.push(...normalPicked.slice(0, targetNormal));

  if (picked.length < neededCount) {
    const fallback = shuffle(allMcq.filter(q => !usedIds.has(String(q.id)))).slice(0, neededCount - picked.length);
    fallback.forEach(q => { usedIds.add(String(q.id)); picked.push({ ...q, section: "MCQ" }); });
  }

  if (picked.length < neededCount) warnings.push(`⚠️ MCQ: প্রয়োজন ${neededCount}টি, ডাটাবেসে পাওয়া গেছে ${picked.length}টি।`);
  return picked.slice(0, neededCount);
}

function pickCqWithPriority(pool, neededCount, rules, rSum, cogShares, usedIds, warnings) {
  if (neededCount <= 0) return [];
  const byType = pool.filter(q => q.type === "CQ" && !usedIds.has(String(q.id)));
  const picked = [];

  if (rules.length) {
    rules.forEach(rule => {
      const portion = rSum ? rule.pct / rSum : 1 / rules.length;
      const chapCount = Math.max(0, Math.round(neededCount * portion));
      const chapPool = shuffle(byType.filter(q => String(q.chapterId) === String(rule.id) && !usedIds.has(String(q.id))));
      chapPool.slice(0, chapCount).forEach(q => { usedIds.add(String(q.id)); picked.push({ ...q, section: "CQ" }); });
    });
  }

  if (picked.length < neededCount) {
    shuffle(byType.filter(q => !usedIds.has(String(q.id))))
      .slice(0, neededCount - picked.length)
      .forEach(q => { usedIds.add(String(q.id)); picked.push({ ...q, section: "CQ" }); });
  }

  if (picked.length < neededCount) warnings.push(`⚠️ CQ: প্রয়োজন ${neededCount}টি, ডাটাবেসে পাওয়া গেছে ${picked.length}টি।`);
  return picked.slice(0, neededCount);
}

if ($("generate")) {
  $("generate").onclick = () => {
    const subjectId = $("pSubject").value;
    const classId = $("pClass").value;
    const mcqTarget = S.paperMode === "CQ" ? 0 : (Number($("pMcqTarget").value) || 0);
    const cqTarget = S.paperMode === "MCQ" ? 0 : (Number($("pCqTarget").value) || 0);

    if (mcqTarget <= 0 && cqTarget <= 0) return msg("অনুগ্রহ করে অন্তত ১টি MCQ বা CQ সংখ্যা দিন।");

    const kPct = Number($("knowledgePct")?.value) || 0;
    const cPct = Number($("comprehensionPct")?.value) || 0;
    const aPct = Number($("applicationPct")?.value) || 0;
    const cogSum = kPct + cPct + aPct || 100;
    const cogShares = { k: kPct / cogSum, c: cPct / cogSum, a: aPct / cogSum };

    const polyPct = Number($("polyMcqPct")?.value) || 0;
    const polyCountInput = Number($("polyMcqCount")?.value) || 0;
    const polyNeeded = polyPct > 0 ? Math.round((mcqTarget * polyPct) / 100) : polyCountInput;

    const rules = [...document.querySelectorAll(".rule")]
      .map(r => ({ id: r.querySelector(".rule-chapter").value, pct: Number(r.querySelector(".rule-pct").value) || 0 }))
      .filter(x => x.id);
    const rSum = rules.reduce((a, b) => a + b.pct, 0);

    const pool = S.questions.filter(q =>
      (!classId || !q.classId || String(q.classId) === String(classId)) &&
      (!subjectId || String(q.subjectId) === String(subjectId)) &&
      (!$("pSource")?.value || q.sourceType === $("pSource").value) &&
      (!$("pBoard")?.value || normKey(q.board) === normKey($("pBoard").value))
    );

    const warnings = [];
    const usedIds = new Set();
    const pickedMcq = pickMcqWithPriority(pool, mcqTarget, rules, rSum, cogShares, polyNeeded, usedIds, warnings);
    const pickedCq = pickCqWithPriority(pool, cqTarget, rules, rSum, cogShares, usedIds, warnings);

    if ($("selectionWarnings")) {
      $("selectionWarnings").classList.toggle("hidden", warnings.length === 0);
      $("selectionWarnings").innerHTML = warnings.join("<br>");
    }

    S.manualBreaks.clear();
    S.paperQuestions = [...pickedMcq, ...pickedCq];
    if (!S.paperQuestions.length) return msg("নির্বাচিত ফিল্টারে কোনো প্রশ্ন পাওয়া যায়নি।");
    switchPaperSubTab("auto");
    renderPaper();
    msg(`মোট ${S.paperQuestions.length}টি প্রশ্ন নিয়ে প্রশ্নপত্র তৈরি হয়েছে।`);
  };
}

function getColumnRuleCss() {
  const baseStyle = $("colLineStyle")?.value || "1px solid #475569";
  if (baseStyle === "none") return "none";
  const width = $("colLineWidth")?.value || "1px";
  return baseStyle.replace(/^\d+(\.\d+)?px/, width);
}

function buildQuestionBlockHtml(q, idx, serialStyle, optLayoutMode) {
  const qNumLabel = formatSerialNum(idx + 1, serialStyle);
  const formattedText = esc(q.text).replace(/\n/g, "<br>");
  const optsClass = optLayoutMode === "stacked" ? "opts stacked" : "opts";
  const isCq = (q.section === "CQ" || q.type === "CQ");
  const markClass = isCq ? "cq-mark-tag" : "mcq-mark-tag";
  const markKind = isCq ? "cq" : "mcq";

  return `
    <div class="qblock" draggable="true" data-pidx="${idx}">
      <span class="qtools">
        <button type="button" onclick="toggleManualBreak(${idx})" title="এই প্রশ্নের আগে নতুন পেজ শুরু করুন">📄+</button>
        <button type="button" onclick="translateSinglePaperQ(${idx})" title="রসায়ন পরিভাষাসহ অনুবাদ">🌐</button>
        <button type="button" onclick="replacePaperQ(${idx})" title="একই চ্যাপ্টারের প্রশ্ন থেকে বদলান">🔄</button>
        <button type="button" onclick="removePaperQ(${idx})" title="Remove">✕</button>
      </span>
      <span class="qtitle"><span class="q-serial-num">${qNumLabel}.</span> <span contenteditable="true" onblur="syncEditedQText(${idx}, this)">${formattedText}</span></span> <small class="${markClass}" data-mark-kind="${markKind}">[${formatSerialNum(q.marks || 1, serialStyle)}]</small>
      ${q.imageUrl ? `<img src="${esc(q.imageUrl)}" style="width:${q.imageWidth || "100%"};margin:6px auto;display:block">` : ""}
      ${q.options?.length ? `<div class="${optsClass}">${q.options.map((o, j) => `<div class="mcq-opt-cell ${o.correct ? "is-correct-opt" : ""}"><b>${getOptLabel(j, serialStyle)}</b> <span contenteditable="true" onblur="syncEditedOptText(${idx}, ${j}, this)">${esc(o.text)}</span></div>`).join("")}</div>` : ""}
      ${q.subQuestions?.length ? `<div class="subqs">${q.subQuestions.map((s, sj) => `<div><b>(${esc(s.label)})</b> <span contenteditable="true" onblur="syncEditedSubQText(${idx}, ${sj}, this)">${esc(s.text)}</span> <span class="cq-mark-tag" data-mark-kind="cq">[${formatSerialNum(s.marks, serialStyle)}]</span></div>`).join("")}</div>` : ""}
    </div>
  `;
}

function renderPaper() {
  updatePaperTopBadges();
  const preview = $("paperPreview");
  if (!preview) return;
  const size = ($("paperSize")?.value || "A4").toLowerCase();
  const orient = $("paperOrientation")?.value || "portrait";
  const fontFamily = $("paperFont")?.value || "'Kalpurush', 'Hind Siliguri', sans-serif";
  const serialStyle = $("optSerialStyle")?.value || "bn";
  const optLayoutMode = $("optLayoutMode")?.value || "grid";
  const col = Number($("paperColumns")?.value) || 2;
  const align = $("paperAlign")?.value || "left";
  const fontSize = $("paperFontSize")?.value || "11";
  const colRule = getColumnRuleCss();
  const autoBreakEvery = Number($("autoPageBreakAfter")?.value) || 0;
  const mixedSplitMode = $("mixedSplitMode")?.value || "continuous";

  preview.className = `paperpreview ${size} ${orient}`;
  preview.style.fontFamily = fontFamily;

  const totalSelectedMarks = S.paperQuestions.reduce((acc, q) => acc + (Number(q.marks) || 1), 0);
  const mcqCount = S.paperQuestions.filter(q => q.section === "MCQ" || q.type === "MCQ").length;
  const cqCount = S.paperQuestions.filter(q => q.section === "CQ" || q.type === "CQ").length;

  if ($("paperStatsStrip")) {
    $("paperStatsStrip").classList.remove("hidden");
    $("paperStatsStrip").innerHTML = `
      <span>মোড: <b>${S.paperMode === "CQ_MCQ" ? "CQ + MCQ" : S.paperMode}</b></span>
      <span>মোট প্রশ্ন: <b>${S.paperQuestions.length}টি</b> (MCQ: ${mcqCount}, CQ: ${cqCount})</span>
      <span>মোট নম্বর: <b>${totalSelectedMarks}</b></span>
      <span>কলাম: <b>${col}</b> • অপশন: <b>${optLayoutMode === "stacked" ? "নিচে নিচে" : "পাশাপাশি"}</b></span>
    `;
  }

  let bodyHtml = "";

  if (S.paperMode === "CQ_MCQ" && mixedSplitMode === "half_page" && mcqCount > 0 && cqCount > 0) {
    let mcqHtml = `<div class="sectionhead" contenteditable="true">ক-বিভাগ: বহুনির্বাচনী প্রশ্ন (MCQ)</div>`;
    let cqHtml = `<div class="sectionhead" contenteditable="true">খ-বিভাগ: সৃজনশীল প্রশ্ন (CQ)</div>`;

    S.paperQuestions.forEach((q, idx) => {
      const breakHtml = (S.manualBreaks.has(idx) || (autoBreakEvery > 0 && idx > 0 && idx % autoBreakEvery === 0))
        ? `<div class="page-break-marker">--- নতুন পেজ শুরু ---</div>`
        : "";
      const block = breakHtml + buildQuestionBlockHtml(q, idx, serialStyle, optLayoutMode);
      if (q.section === "MCQ" || q.type === "MCQ") mcqHtml += block;
      else cqHtml += block;
    });

    bodyHtml = `
      <div class="half-zone mcq-half">
        <div class="paperbody" style="column-count:${col};column-rule:${colRule};text-align:${align};font-size:${fontSize}pt">${mcqHtml}</div>
      </div>
      <div class="half-zone cq-half">
        <div class="paperbody" style="column-count:${col};column-rule:${colRule};text-align:${align};font-size:${fontSize}pt">${cqHtml}</div>
      </div>
    `;
  } else {
    let inner = "";
    let lastSec = "";
    S.paperQuestions.forEach((q, idx) => {
      if (S.manualBreaks.has(idx) || (autoBreakEvery > 0 && idx > 0 && idx % autoBreakEvery === 0)) {
        inner += `<div class="page-break-marker">--- নতুন পেজ শুরু ---</div>`;
      }
      if (q.section !== lastSec) {
        lastSec = q.section;
        const secLabel = lastSec === "MCQ" ? "বহুনির্বাচনী প্রশ্ন (MCQ)" : (lastSec === "CQ" ? "সৃজনশীল প্রশ্ন (CQ)" : lastSec);
        inner += `<div class="sectionhead" contenteditable="true" onclick="togglePaperSection(this)">${esc(secLabel)}</div>`;
      }
      inner += buildQuestionBlockHtml(q, idx, serialStyle, optLayoutMode);
    });
    bodyHtml = `<div class="paperbody" style="column-count:${col};column-rule:${colRule};text-align:${align};font-size:${fontSize}pt">${inner}</div>`;
  }

  preview.innerHTML = `
    <div class="paperhead">
      ${S.paperLogo ? `<img src="${S.paperLogo}" class="paper-logo">` : ""}
      <h2 contenteditable="true" id="editableInst">${esc($("pInstitution")?.value || "Institution Name")}</h2>
      <h3 contenteditable="true" id="editableExam">${esc($("pExam")?.value || "Examination")} — ${esc($("pExamYear")?.value || "")}</h3>
      <div class="paper-meta-row" contenteditable="true" id="editableMeta">
        <span>শ্রেণি: ${esc(clsName($("pClass")?.value))}</span>
        <span>বিষয়: ${esc(subjName($("pSubject")?.value))}</span>
        <span>সময়: ${esc($("pTime")?.value)}</span>
        <span>পূর্ণমান: ${esc($("pMarks")?.value)}</span>
      </div>
      <div class="paper-inst" contenteditable="true" id="editableInstNote">${esc($("pInstructions")?.value)}</div>
    </div>
    ${bodyHtml}
  `;

  applyPaperDisplayState();
  renderMath(preview);
  enablePaperDragDrop();
}

function applyPaperDisplayState() {
  const preview = $("paperPreview");
  if (!preview) return;
  const boldSerial = $("toggleSerialBold") ? $("toggleSerialBold").checked : true;
  const showCq = $("toggleCqMarks") ? $("toggleCqMarks").checked : true;
  const showMcq = $("toggleMcqMarks") ? $("toggleMcqMarks").checked : false;

  preview.classList.toggle("bold-serials", boldSerial);
  preview.classList.toggle("normal-serials", !boldSerial);
  preview.classList.toggle("hide-cq-marks", !showCq);
  preview.classList.toggle("hide-mcq-marks", !showMcq);
  preview.classList.toggle("show-answer-sheet", !!S.showAnswerSheet);

  const sheet = $("horizontalAnswerSheet");
  const grid = $("horizontalAnswerGrid");
  const header = $("answerSheetHeader");
  const btn = $("toggleAnswerSheetBtn");
  if (btn) btn.classList.toggle("active", !!S.showAnswerSheet);

  if (!sheet || !grid) return;
  if (!S.showAnswerSheet) {
    sheet.classList.add("hidden");
    return;
  }

  const inst = esc($("pInstitution")?.value || "");
  const exam = esc($("pExam")?.value || "");
  const yr = esc($("pExamYear")?.value || "");
  if (header) {
    header.innerHTML = `
      ${inst ? `<h3>${inst}</h3>` : ""}
      <p>${exam}${yr ? ` — ${yr}` : ""} | উত্তরমালা (Answer Key)</p>
    `;
  }

  const serialStyle = $("optSerialStyle") ? $("optSerialStyle").value : "bn";
  const mcqs = S.paperQuestions.filter(q => (q.section === "MCQ" || q.type === "MCQ") && Array.isArray(q.options) && q.options.length);
  if (!mcqs.length) {
    grid.innerHTML = `<tr><td>কোনো MCQ উত্তর পাওয়া যায়নি</td></tr>`;
    sheet.classList.remove("hidden");
    return;
  }

  const optLettersBn = ["ক", "খ", "গ", "ঘ"];
  const colsPerRow = 5;
  let tableRowsHtml = "";

  for (let i = 0; i < mcqs.length; i += colsPerRow) {
    let rowCells = "";
    for (let c = 0; c < colsPerRow; c++) {
      const qIndex = i + c;
      if (qIndex < mcqs.length) {
        const q = mcqs[qIndex];
        const qNo = formatSerialNum(qIndex + 1, serialStyle);
        const ansIdx = Math.max(0, q.options.findIndex(o => Boolean(o.correct)));
        const ansBadge = serialStyle === "bn"
          ? (optLettersBn[ansIdx] || "ক")
          : (serialStyle === "en_lower" ? String.fromCharCode(97 + ansIdx) : String.fromCharCode(65 + ansIdx));
        rowCells += `<td><strong>${qNo}।</strong> ${ansBadge}</td>`;
      } else {
        rowCells += `<td></td>`;
      }
    }
    tableRowsHtml += `<tr>${rowCells}</tr>`;
  }

  grid.innerHTML = tableRowsHtml;
  sheet.classList.remove("hidden");
}

window.syncPaperDisplayOptions = () => {
  applyPaperDisplayState();
};

window.toggleHorizontalAnswerSheet = () => {
  S.showAnswerSheet = !S.showAnswerSheet;
  applyPaperDisplayState();
};

window.formatSelectionText = cmd => {
  const preview = $("paperPreview");
  if (!preview) return;
  preview.setAttribute("contenteditable", "true");
  const sel = window.getSelection();
  if (sel && sel.rangeCount > 0 && preview.contains(sel.anchorNode)) {
    const range = sel.getRangeAt(0);
    const tag = document.createElement(cmd === "bold" ? "strong" : "em");
    try {
      range.surroundContents(tag);
      return;
    } catch (_) {}
  }
  document.execCommand(cmd, false, null);
};

window.toggleManualBreak = idx => {
  if (S.manualBreaks.has(idx)) S.manualBreaks.delete(idx);
  else S.manualBreaks.add(idx);
  renderPaper();
  msg("পেজ ব্রেক আপডেট হয়েছে।");
};

if ($("insertPageBreakBtn")) {
  $("insertPageBreakBtn").onclick = () => {
    if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
    const mid = Math.max(1, Math.floor(S.paperQuestions.length / 2));
    window.toggleManualBreak(mid);
  };
}

window.syncEditedQText = (idx, el) => { if (S.paperQuestions[idx]) S.paperQuestions[idx].text = el.innerText.trim(); };
window.syncEditedOptText = (qIdx, optIdx, el) => { if (S.paperQuestions[qIdx]?.options?.[optIdx]) S.paperQuestions[qIdx].options[optIdx].text = el.innerText.trim(); };
window.syncEditedSubQText = (qIdx, subIdx, el) => { if (S.paperQuestions[qIdx]?.subQuestions?.[subIdx]) S.paperQuestions[qIdx].subQuestions[subIdx].text = el.innerText.trim(); };

function enablePaperDragDrop() {
  let dragIdx = null;
  document.querySelectorAll(".qblock[draggable]").forEach(el => {
    el.ondragstart = () => { dragIdx = Number(el.dataset.pidx); };
    el.ondragover = e => e.preventDefault();
    el.ondrop = () => {
      const dropIdx = Number(el.dataset.pidx);
      if (dragIdx === null || dragIdx === dropIdx) return;
      const [moved] = S.paperQuestions.splice(dragIdx, 1);
      S.paperQuestions.splice(dropIdx, 0, moved);
      renderPaper();
    };
  });
}

window.removePaperQ = idx => { S.paperQuestions.splice(idx, 1); renderPaper(); };

/* SAME-CHAPTER QUESTION PICKER MODAL FOR REPLACE */
window.replacePaperQ = idx => {
  const cur = S.paperQuestions[idx];
  if (!cur) return;
  S.replacingIndex = idx;
  const usedIds = new Set(S.paperQuestions.map(x => String(x.id)));

  const sameChapterPool = S.questions.filter(q =>
    q.type === cur.type &&
    (!cur.subjectId || String(q.subjectId) === String(cur.subjectId)) &&
    (!cur.chapterId || String(q.chapterId) === String(cur.chapterId)) &&
    !usedIds.has(String(q.id))
  );

  $("replaceContextInfo").textContent = `শ্রেণি: ${clsName(cur.classId)} • বিষয়: ${subjName(cur.subjectId)} • অধ্যায়: ${chapName(cur.chapterId)} • ধরন: ${cur.type} (${sameChapterPool.length}টি প্রশ্ন পাওয়া গেছে)`;
  $("replaceSearchInput").value = "";
  renderReplaceCandidates(sameChapterPool);
  $("replaceModal").classList.remove("hidden");

  $("replaceSearchInput").oninput = () => {
    const term = $("replaceSearchInput").value.toLowerCase().trim();
    const filtered = !term
      ? sameChapterPool
      : sameChapterPool.filter(q => String(q.text || "").toLowerCase().includes(term));
    renderReplaceCandidates(filtered);
  };
};

function renderReplaceCandidates(list) {
  const box = $("replaceCandidatesList");
  if (!list.length) {
    box.innerHTML = `<div class="empty">এই চ্যাপ্টারে বদলানোর মতো আর কোনো নতুন প্রশ্ন পাওয়া যায়নি।</div>`;
    return;
  }
  box.innerHTML = list.map(q => `
    <div class="replace-item">
      <div style="flex:1">
        <b>${esc(q.text)}</b><br>
        <small style="color:#475569">নম্বর: ${q.marks || 1} • মান: ${esc(q.difficulty || "Medium")} • বোর্ড: ${esc(q.board || "—")}</small>
      </div>
      <button type="button" class="primary" onclick="confirmReplaceCandidate('${q.id}')">এই প্রশ্ন নিন</button>
    </div>
  `).join("");
  renderMath(box);
}

window.confirmReplaceCandidate = candId => {
  const idx = S.replacingIndex;
  const cur = S.paperQuestions[idx];
  const cand = S.questions.find(q => String(q.id) === String(candId));
  if (!cur || !cand) return;
  S.paperQuestions[idx] = { ...cand, section: cur.section };
  $("replaceModal").classList.add("hidden");
  renderPaper();
  msg("একই চ্যাপ্টারের প্রশ্ন দিয়ে সফলভাবে বদলানো হয়েছে।");
};

if ($("closeReplaceModal")) $("closeReplaceModal").onclick = () => $("replaceModal").classList.add("hidden");

/* CHEMISTRY-AWARE TRANSLATION WITH MULTI-SERVER FALLBACK & LATEX PROTECTION */
const CHEM_GLOSSARY_BN_TO_EN = [
  ["তড়িৎ বিশ্লেষ্য", "Electrolyte"],
  ["তড়িৎ বিশ্লেষণ", "Electrolysis"],
  ["তড়িৎদ্বার বিভব", "Electrode potential"],
  ["লবণ সেতু", "Salt bridge"],
  ["জারণ অর্ধবিক্রিয়া", "Oxidation half-reaction"],
  ["বিজারণ অর্ধবিক্রিয়া", "Reduction half-reaction"],
  ["কোষ বিভব", "Cell potential"],
  ["ফ্যারাডে", "Faraday"],
  ["মোলারিটি", "Molarity"],
  ["মোলালিটি", "Molality"],
  ["নরমানালিটি", "Normality"],
  ["অরবিটাল", "Orbital"],
  ["শক্তিস্তর", "Energy level"],
  ["বর্ণালি", "Spectrum"],
  ["সমযোজী", "Covalent"],
  ["আয়নিক", "Ionic"],
  ["ক্ষারক", "Base"],
  ["অম্ল", "Acid"],
  ["বিক্রিয়া", "Reaction"]
];

function applyGlossaryBeforeTranslate(text, targetLang) {
  let out = String(text || "");
  if (targetLang === "en") {
    CHEM_GLOSSARY_BN_TO_EN.forEach(([bn, en]) => {
      out = out.split(bn).join(en);
    });
  }
  return out;
}

function protectMathTokens(text) {
  const tokens = [];
  const masked = String(text || "").replace(/\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, match => {
    const idx = tokens.length;
    tokens.push(match);
    return `[[MATH_${idx}]]`;
  });
  return { masked, tokens };
}

function restoreMathTokens(text, tokens) {
  return String(text || "").replace(/\[\[\s*MATH_(\d+)\s*\]\]/gi, (_, idx) => {
    const i = Number(idx);
    return Number.isInteger(i) && tokens[i] !== undefined ? tokens[i] : "";
  });
}

async function fetchGoogleTranslateFree(preparedText, sl, tl) {
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${tl}&dt=t&q=${encodeURIComponent(preparedText)}`;
  const res = await fetch(url, { method: "GET" });
  if (!res.ok) throw new Error(`Google GTX HTTP ${res.status}`);
  const data = await res.json();
  const out = Array.isArray(data?.[0]) ? data[0].map(item => item?.[0] || "").join("") : "";
  if (!out.trim()) throw new Error("Empty Google GTX response");
  return out;
}

async function fetchMyMemoryTranslate(preparedText, sl, tl) {
  const langPair = `${sl === "bn" ? "bn-BD" : "en-GB"}|${tl === "en" ? "en-GB" : "bn-BD"}`;
  const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(preparedText)}&langpair=${encodeURIComponent(langPair)}`;
  const res = await fetch(url, { method: "GET" });
  if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
  const data = await res.json();
  const out = data?.responseData?.translatedText || "";
  if (!out.trim() || /MYMEMORY WARNING/i.test(out)) {
    throw new Error("MyMemory quota/empty response");
  }
  return out;
}

async function fetchAppsScriptTranslate(preparedText, sl, tl) {
  if (!S.api) throw new Error("Apps Script URL not configured");
  const res = await api("translateText", { text: preparedText, sourceLang: sl, targetLang: tl }, { showLoader: false, timeoutMs: 25000 });
  const out = res?.translatedText || res?.text || res?.data?.translatedText || "";
  if (!String(out).trim()) throw new Error("Apps Script returned empty translation");
  return String(out);
}

async function translateTextFree(text, targetLang = "en") {
  const clean = String(text || "").trim();
  if (!clean) return clean;

  const { masked, tokens } = protectMathTokens(clean);
  const prepared = applyGlossaryBeforeTranslate(masked, targetLang);
  const sl = targetLang === "en" ? "bn" : "en";

  const providers = [
    () => fetchGoogleTranslateFree(prepared, sl, targetLang),
    () => fetchMyMemoryTranslate(prepared, sl, targetLang),
    () => fetchAppsScriptTranslate(prepared, sl, targetLang)
  ];

  let lastError = null;
  for (const runProvider of providers) {
    try {
      const rawTranslated = await runProvider();
      return restoreMathTokens(rawTranslated, tokens).trim();
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(`সব অনুবাদ সার্ভার ব্যর্থ হয়েছে (${lastError?.message || "Network error"})।`);
}

window.translateSinglePaperQ = async idx => {
  const q = S.paperQuestions[idx];
  if (!q) return;
  const hasBengali = /[\u0980-\u09FF]/.test(q.text);
  const targetLang = hasBengali ? "en" : "bn";
  setBgDock(true, "🌐 কেমিস্ট্রি ও ম্যাথ সংরক্ষিত অনুবাদ...", 50, "অপেক্ষা করুন...");
  try {
    q.text = await translateTextFree(q.text, targetLang);
    if (Array.isArray(q.options)) {
      for (const opt of q.options) opt.text = await translateTextFree(opt.text, targetLang);
    }
    if (Array.isArray(q.subQuestions)) {
      for (const sq of q.subQuestions) sq.text = await translateTextFree(sq.text, targetLang);
    }
    if ($("optSerialStyle")) $("optSerialStyle").value = targetLang === "en" ? "en_lower" : "bn";
    renderPaper();
    setBgDock(false);
    msg(targetLang === "en" ? "প্রশ্নটি ইংরেজিতে অনূদিত হয়েছে।" : "প্রশ্নটি বাংলায় অনূদিত হয়েছে।");
  } catch (err) {
    setBgDock(false);
    msg(err.message);
  }
};

window.togglePaperSection = h => {
  let n = h.nextElementSibling;
  while (n && !n.classList.contains("sectionhead")) {
    n.classList.toggle("hidden");
    n = n.nextElementSibling;
  }
};

["paperFont", "optLayoutMode", "optSerialStyle", "paperColumns", "colLineStyle", "colLineWidth", "paperSize", "paperOrientation", "paperAlign", "paperFontSize", "autoPageBreakAfter", "mixedSplitMode"].forEach(id => {
  if ($(id)) $(id).onchange = () => { if (S.paperQuestions.length) renderPaper(); };
});

if ($("clearPaperBtn")) {
  $("clearPaperBtn").onclick = () => {
    S.paperQuestions = [];
    S.manualBreaks.clear();
    S.showAnswerSheet = false;
    updatePaperTopBadges();
    if ($("paperStatsStrip")) $("paperStatsStrip").classList.add("hidden");
    if ($("horizontalAnswerSheet")) $("horizontalAnswerSheet").classList.add("hidden");
    if ($("paperPreview")) $("paperPreview").innerHTML = `<div class="placeholder"><div>📄</div><b>প্রশ্নপত্র রিসেট করা হয়েছে</b></div>`;
  };
}
if ($("printPaper")) $("printPaper").onclick = () => { if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।"); window.print(); };

if ($("downloadDocxBtn")) {
  $("downloadDocxBtn").onclick = () => {
    if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
    const clone = $("paperPreview").cloneNode(true);
    clone.querySelectorAll(".qtools, .no-print").forEach(el => el.remove());
    clone.querySelectorAll("[contenteditable]").forEach(el => el.removeAttribute("contenteditable"));
    clone.querySelectorAll(".katex-mathml").forEach(el => el.remove());

    const col = Number($("paperColumns")?.value) || 2;
    const fontFamily = $("paperFont")?.value || "'Kalpurush', 'Hind Siliguri', sans-serif";
    const fontSize = $("paperFontSize")?.value || "11";
    const pageSize = $("paperSize")?.value || "A4";
    const isLegal = pageSize === "Legal";
    const pageW = isLegal ? "8.5in" : "210mm";
    const pageH = isLegal ? "14in" : "297mm";
    const showLine = ($("colLineStyle")?.value || "none") !== "none" ? "true" : "false";

    const wordHtml = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office"
            xmlns:w="urn:schemas-microsoft-com:office:word"
            xmlns="http://www.w3.org/TR/REC-html40">
      <head>
        <meta charset="utf-8">
        <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
        <title>Question Paper</title>
        <style>
          @page WordSection1 {
            size: ${pageW} ${pageH};
            margin: 0.5in 0.5in 0.5in 0.5in;
            mso-header-margin: 0.3in;
            mso-footer-margin: 0.3in;
            mso-columns: ${col} even 0.25in;
            mso-column-separator: ${showLine};
          }
          div.WordSection1 { page: WordSection1; }
          body { font-family: ${fontFamily}; font-size: ${fontSize}pt; line-height: 1.42; color: #000000; }
          table { border-collapse: collapse; width: 100%; }
          td, th { vertical-align: top; padding: 2pt 4pt; }
          .paperhead { text-align: center; border-bottom: 1.5pt solid #000; padding-bottom: 6pt; margin-bottom: 8pt; }
          .paperhead h2 { margin: 0; font-size: 15pt; font-weight: bold; }
          .paperhead h3 { margin: 2pt 0; font-size: 12pt; font-weight: bold; }
          .sectionhead { font-weight: bold; text-align: center; background: #f1f5f9; border-top: 1pt solid #000; border-bottom: 1pt solid #000; padding: 3pt; margin: 8pt 0 6pt; }
          .qblock { margin-bottom: 7pt; page-break-inside: avoid; }
          .opts { margin-left: 14pt; margin-top: 2pt; }
          .subqs { margin-left: 14pt; margin-top: 2pt; }
          .page-break-marker { page-break-before: always; break-before: page; }
        </style>
      </head>
      <body><div class="WordSection1">${clone.innerHTML}</div></body>
      </html>
    `;

    const blob = new Blob(["\ufeff", wordHtml], { type: "application/msword;charset=utf-8" });
    const a = document.createElement("a");
    const title = ($("editableExam")?.innerText || $("pExam")?.value || "Question_Paper")
      .trim()
      .replace(/[^\w\u0980-\u09FF]+/g, "_");
    a.href = URL.createObjectURL(blob);
    a.download = `${title}.doc`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
    msg("Editable Word (.doc) ফাইল ডাউনলোড শুরু হয়েছে!");
  };
}

if ($("downloadPdfBtn")) {
  $("downloadPdfBtn").onclick = async () => {
    if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
    const el = $("paperPreview");
    const clone = el.cloneNode(true);
    clone.querySelectorAll(".qtools").forEach(x => x.remove());
    clone.style.border = "none";
    clone.style.padding = "0";
    clone.style.transform = "none";

    const size = ($("paperSize")?.value || "A4").toLowerCase();
    const orient = $("paperOrientation")?.value || "portrait";
    const title = ($("editableExam")?.innerText || $("pExam")?.value || "Question_Paper").replace(/[^\w\u0980-\u09FF]+/g, "_");

    if (!window.html2pdf) {
      window.print();
      return;
    }

    setBgDock(true, "📕 PDF তৈরি হচ্ছে...", 60, "অপেক্ষা করুন...");
    try {
      await html2pdf().set({
        margin: [10, 10, 10, 10],
        filename: `${title}.pdf`,
        image: { type: "jpeg", quality: 0.98 },
        html2canvas: { scale: 2, useCORS: true },
        jsPDF: { unit: "mm", format: size, orientation: orient }
      }).from(clone).save();
      setBgDock(false);
      msg("PDF সফলভাবে ডাউনলোড হয়েছে!");
    } catch (err) {
      setBgDock(false);
      window.print();
    }
  };
}

if ($("savePaper")) {
  $("savePaper").onclick = async () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন প্রশ্নপত্র সংরক্ষণ করতে পারেন।");
    if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
    await api("savePaper", {
      title: $("editableExam")?.innerText || $("pExam")?.value || "Examination",
      institution: $("editableInst")?.innerText || $("pInstitution")?.value,
      subjectId: $("pSubject")?.value,
      classId: $("pClass")?.value,
      examName: $("editableExam")?.innerText || $("pExam")?.value,
      examYear: $("pExamYear")?.value,
      time: $("pTime")?.value,
      fullMarks: $("pMarks")?.value,
      layout: $("paperColumns")?.value,
      paperSize: $("paperSize")?.value,
      orientation: $("paperOrientation")?.value,
      instructions: $("editableInstNote")?.innerText || $("pInstructions")?.value,
      items: S.paperQuestions.map((q, i) => ({ questionId: q.id, section: q.section, order: i + 1, marks: q.marks || 1 }))
    });
    await refresh();
    msg("প্রশ্নপত্র ডাটাবেসে সংরক্ষিত হয়েছে।");
  };
}

/* PENDING APPROVAL QUEUE */
function renderPendingQueue() {
  const box = $("pendingQueueList");
  if (!box) return;
  if (!S.pendingQuestions.length) {
    box.innerHTML = `<div class="empty">অপেক্ষমাণ কোনো প্রশ্ন নেই।</div>`;
    return;
  }
  box.innerHTML = S.pendingQuestions.map((pq, idx) => `
    <div class="recent-item">
      <div>
        <b>${formatSerialNum(idx + 1, "bn")}. [${esc(pq.type || "MCQ")}] ${esc(pq.text)}</b>
        <small>${[clsName(pq.classId), subjName(pq.subjectId), chapName(pq.chapterId)].filter(x => x && x !== "—").map(esc).join(" • ") || "—"}</small>
      </div>
      <div class="rowgap">
        <button type="button" class="actionbtn" onclick="openQ(S.pendingQuestions[${idx}])">এডিট</button>
        <button type="button" class="actionbtn success-btn" onclick="approvePendingItem(${idx})">✔ Approve</button>
        <button type="button" class="actionbtn danger-btn" onclick="rejectPendingItem(${idx})">✕ Reject</button>
      </div>
    </div>
  `).join("");
}

window.approvePendingItem = async idx => {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন অনুমোদন দিতে পারেন।");
  const item = S.pendingQuestions[idx];
  if (!item) return;
  S.pendingQuestions.splice(idx, 1);
  saveLocalExtras();
  if (S.api) {
    try { await api("saveQuestion", { id: "", data: item }); await refresh(); }
    catch (_) { S.questions.push({ ...item, id: "q_" + Date.now() }); }
  } else {
    S.questions.push({ ...item, id: "q_" + Date.now() });
  }
  renderAll();
  msg("প্রশ্নটি অনুমোদিত হয়ে প্রশ্নব্যাংকে যুক্ত হয়েছে!");
};

window.rejectPendingItem = idx => {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন বাতিল করতে পারেন।");
  S.pendingQuestions.splice(idx, 1);
  saveLocalExtras();
  renderAll();
  msg("পেন্ডিং প্রশ্ন বাতিল করা হয়েছে।");
};

/* ADMIN DUPLICATE AUTO-SEARCH & CLEANER */
function normalizeDupKey(q) {
  const cleanText = String(q.text || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .trim();
  return `${q.type || "MCQ"}::${cleanText}`;
}

if ($("scanDuplicatesBtn")) {
  $("scanDuplicatesBtn").onclick = () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন ডুপ্লিকেট স্ক্যান করতে পারেন।");
    const seen = new Map();
    const dupGroups = [];
    const idsToDelete = [];

    S.questions.forEach(q => {
      const key = normalizeDupKey(q);
      if (!key || key.endsWith("::")) return;
      if (!seen.has(key)) {
        seen.set(key, [q]);
      } else {
        seen.get(key).push(q);
      }
    });

    seen.forEach(group => {
      if (group.length > 1) {
        dupGroups.push(group);
        for (let i = 1; i < group.length; i++) {
          idsToDelete.push(String(group[i].id));
        }
      }
    });

    S.duplicateIdsToRemove = idsToDelete;
    const listBox = $("duplicateGroupsList");

    if (!dupGroups.length) {
      $("duplicateScanSummary").innerHTML = `<span style="color:#15803d;font-weight:700">✅ কোনো ডুপ্লিকেট প্রশ্ন পাওয়া যায়নি!</span>`;
      $("removeAllDuplicatesBtn").classList.add("hidden");
      listBox.innerHTML = "";
      return;
    }

    $("duplicateScanSummary").innerHTML = `<b>${dupGroups.length}</b>টি ডুপ্লিকেট গ্রুপ পাওয়া গেছে। <b>১টি করে রেখে মোট ${idsToDelete.length}টি অতিরিক্ত ডুপ্লিকেট প্রশ্ন</b> মুছে ফেলা যাবে।`;
    $("removeAllDuplicatesBtn").classList.remove("hidden");
    $("removeAllDuplicatesBtn").textContent = `🗑️ ১টি রেখে সব ডুপ্লিকেট বাদ দিন (${idsToDelete.length}টি)`;

    listBox.innerHTML = dupGroups.slice(0, 25).map((grp, gIdx) => `
      <div class="recent-item">
        <div>
          <b>গ্রুপ #${formatSerialNum(gIdx + 1, "bn")} (${formatSerialNum(grp.length, "bn")}টি কপি — ১টি রাখা হবে, ${formatSerialNum(grp.length - 1, "bn")}টি বাদ যাবে)</b>
          <small>${esc(grp[0].text).slice(0, 140)}</small>
        </div>
        <span class="badge">${esc(grp[0].type || "MCQ")}</span>
      </div>
    `).join("");
  };
}

if ($("removeAllDuplicatesBtn")) {
  $("removeAllDuplicatesBtn").onclick = async () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন ডুপ্লিকেট মুছতে পারেন।");
    const ids = [...S.duplicateIdsToRemove];
    if (!ids.length) return;
    if (!confirm(`প্রতিটি ডুপ্লিকেট প্রশ্নের ১টি রেখে বাকি ${ids.length}টি ডুপ্লিকেট প্রশ্ন ডাটাবেস থেকে মুছে ফেলবেন?`)) return;

    try {
      if (S.api) {
        await api("bulkDeleteQuestions", { ids }, { showLoader: true });
        await refresh();
      } else {
        const delSet = new Set(ids);
        S.questions = S.questions.filter(q => !delSet.has(String(q.id)));
        renderAll();
      }
      S.duplicateIdsToRemove = [];
      $("removeAllDuplicatesBtn").classList.add("hidden");
      $("duplicateScanSummary").innerHTML = `<span style="color:#15803d;font-weight:700">✅ ${ids.length}টি ডুপ্লিকেট প্রশ্ন মুছে ফেলা হয়েছে এবং প্রতিটি প্রশ্নের ১টি কপি সংরক্ষিত আছে।</span>`;
      $("duplicateGroupsList").innerHTML = "";
      msg(`১টি করে রেখে ${ids.length}টি ডুপ্লিকেট প্রশ্ন বাদ দেওয়া হয়েছে!`);
    } catch (err) {
      msg(err.message);
    }
  };
}

/* ACADEMIC SETUP & SETTINGS/FONT/PASSWORD/BACKUP */
function renderSetup() {
  if (!$("setupTitle") || !$("setupRows")) return;
  const tab = S.tab;
  const headers = {
    classes: ["শ্রেণি (Class)", "স্তর (Level)", "বিভাগ (Group)"],
    subjects: ["বিষয় (Subject)", "কোড", "শ্রেণি", "ভাষা"],
    chapters: ["অধ্যায় (Chapter)", "বিষয়", "শ্রেণি", "নম্বর"],
    topics: ["টপিক (Topic)", "অধ্যায়"],
    boards: ["বোর্ড (Board)", "কোড"]
  };
  $("setupTitle").textContent = tab.toUpperCase();
  $("setupHead").innerHTML = "<tr>" + headers[tab].map(x => `<th>${x}</th>`).join("") + "<th>অ্যাকশন</th></tr>";
  const list = S[tab] || [];
  $("setupRows").innerHTML = list.map(x => {
    const vals = tab === "classes" ? [x.name, x.level, x.group]
      : tab === "subjects" ? [x.name, x.code, clsName(x.classId), x.language]
      : tab === "chapters" ? [x.name, subjName(x.subjectId), clsName(x.classId), x.number]
      : tab === "topics" ? [x.name, chapName(x.chapterId)]
      : [x.name, x.code];
    return `<tr>${vals.map(v => `<td>${esc(v || "—")}</td>`).join("")}
      <td><button type="button" class="actionbtn" onclick="openAcademic('${tab}','${x.id}')">এডিট</button>
      <button type="button" class="actionbtn" onclick="delAcademic('${tab}','${x.id}')">ডিলিট</button></td></tr>`;
  }).join("");
  if ($("setupEmpty")) $("setupEmpty").classList.toggle("hidden", list.length > 0);
}

document.querySelectorAll("[data-tab]").forEach(b => {
  b.onclick = () => {
    S.tab = b.dataset.tab;
    document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === b));
    renderSetup();
  };
});

window.openAcademic = (tab, id = null) => {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন একাডেমিক সেটআপ পরিবর্তন করতে পারেন।");
  const x = id ? S[tab].find(i => String(i.id) === String(id)) : {};
  $("academicModalTitle").textContent = (id ? "সম্পাদনা: " : "নতুন যুক্ত করুন: ") + tab;
  $("academicForm").dataset.tab = tab;
  $("academicForm").dataset.id = id || "";
  let html = `<div class="formgroup"><label>নাম (Name) *</label><input name="name" value="${esc(x.name || "")}" required></div>`;
  if (tab === "classes") {
    html += `<div class="formgroup"><label>স্তর (Level)</label><input name="level" value="${esc(x.level || "")}" placeholder="Secondary / Higher Secondary"></div>
             <div class="formgroup"><label>বিভাগ (Group)</label><input name="group" value="${esc(x.group || "")}" placeholder="Science / General"></div>`;
  } else if (tab === "subjects") {
    html += `<div class="formgroup"><label>কোড (Code)</label><input name="code" value="${esc(x.code || "")}"></div>
             <div class="formgroup"><label>শ্রেণি (Class)</label><select name="classId"><option value="">সকল শ্রেণি</option>${S.classes.map(c => `<option value="${c.id}" ${String(x.classId) === String(c.id) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>`;
  } else if (tab === "chapters") {
    html += `<div class="formgroup"><label>বিষয় (Subject) *</label><select name="subjectId" required><option value="">নির্বাচন করুন</option>${S.subjects.map(s => `<option value="${s.id}" ${String(x.subjectId) === String(s.id) ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></div>
             <div class="formgroup"><label>শ্রেণি (Class)</label><select name="classId"><option value="">নির্বাচন করুন</option>${S.classes.map(c => `<option value="${c.id}" ${String(x.classId) === String(c.id) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>
             <div class="formgroup"><label>অধ্যায় নম্বর</label><input name="number" type="number" value="${esc(x.number || "")}"></div>`;
  } else if (tab === "topics") {
    html += `<div class="formgroup"><label>অধ্যায় (Chapter) *</label><select name="chapterId" required><option value="">নির্বাচন করুন</option>${S.chapters.map(c => `<option value="${c.id}" ${String(x.chapterId) === String(c.id) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></div>`;
  } else if (tab === "boards") {
    html += `<div class="formgroup"><label>কোড</label><input name="code" value="${esc(x.code || "")}"></div>`;
  }
  $("academicFields").innerHTML = html;
  $("academicModal").classList.remove("hidden");
};

if ($("addAcademic")) $("addAcademic").onclick = () => window.openAcademic(S.tab);
if ($("closeAcademic")) $("closeAcademic").onclick = () => $("academicModal").classList.add("hidden");
if ($("cancelAcademic")) $("cancelAcademic").onclick = () => $("academicModal").classList.add("hidden");

if ($("academicForm")) {
  $("academicForm").onsubmit = async e => {
    e.preventDefault();
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন সেটআপ সংরক্ষণ করতে পারেন।");
    const f = e.currentTarget;
    const data = Object.fromEntries(new FormData(f).entries());
    await api("saveAcademic", { entity: f.dataset.tab, id: f.dataset.id, data });
    $("academicModal").classList.add("hidden");
    await refresh();
    msg("সফলভাবে সংরক্ষিত হয়েছে।");
  };
}

window.delAcademic = async (tab, id) => {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন ডিলিট করতে পারেন।");
  if (!confirm("আপনি কি নিশ্চিতভাবে এটি ডিলিট করতে চান?")) return;
  try {
    await api("deleteAcademic", { entity: tab, id });
    await refresh();
    msg("ডিলিট সম্পন্ন হয়েছে।");
  } catch (e) {
    msg(e.message);
  }
};

if ($("applyGeneralFontBtn")) {
  $("applyGeneralFontBtn").onclick = () => {
    applyGeneralFont($("generalFontSelect").value, $("generalFontSizeSelect").value);
    msg("ওয়েবসাইটের জেনারেল ফন্ট ও সাইজ পরিবর্তন করা হয়েছে!");
  };
}

if ($("changePassBtn")) {
  $("changePassBtn").onclick = async () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন পাসওয়ার্ড পরিবর্তন করতে পারেন।");
    const cur = $("curPassInput").value.trim();
    const next = $("newPassInput").value.trim();
    if (cur !== getAdminPass()) return msg("বর্তমান পাসওয়ার্ড সঠিক নয়।");
    if (next.length < 4) return msg("নতুন পাসওয়ার্ড কমপক্ষে ৪ অক্ষরের হতে হবে।");
    localStorage.setItem("qbp_admin_pass", next);
    S.sheetAdminPass = next;
    if (S.api) {
      try { await api("setAdminPass", { password: next }, { showLoader: false, timeoutMs: 10000 }); } catch (_) {}
    }
    $("curPassInput").value = "";
    $("newPassInput").value = "";
    msg("অ্যাডমিন পাসওয়ার্ড সফলভাবে আপডেট হয়েছে!");
  };
}

function renderAdminLogs() {
  const body = $("adminLoginLogsBody");
  if (!body) return;
  if (!S.adminLoginLogs.length) {
    body.innerHTML = `<tr><td colspan="4" style="text-align:center;color:#64748b">কোনো অ্যাডমিন লগইন লগ নেই।</td></tr>`;
    return;
  }
  body.innerHTML = S.adminLoginLogs.map((l, idx) => `<tr>
    <td>${formatSerialNum(idx + 1, "bn")}</td>
    <td>${esc(l.event)}</td>
    <td><span class="badge">${esc(l.status)}</span></td>
    <td><small>${esc(l.time)}</small></td>
  </tr>`).join("");
}

function renderUploadLogs() {
  if (!$("uploadLogsBody")) return;
  $("uploadLogsBody").innerHTML = (S.uploadLogs || []).map(l => `<tr>
    <td>${String(l.createdAt || "").slice(0, 16).replace("T", " ")}</td>
    <td>${esc(l.fileName)}</td><td>${esc(l.questionType)}</td><td>${l.totalRows}</td>
    <td style="color:#059669;font-weight:700">${l.imported}</td><td>${l.duplicates}</td><td style="color:#dc2626">${l.failed}</td>
    <td><small>${esc(l.errors || "OK")}</small></td>
  </tr>`).join("");
}

if ($("saveUrl")) $("saveUrl").onclick = () => { S.api = $("apiUrl").value.trim(); localStorage.setItem("qbp_api", S.api); msg("Web App URL সংরক্ষিত হয়েছে।"); };
if ($("testUrl")) $("testUrl").onclick = async () => { S.api = $("apiUrl").value.trim(); localStorage.setItem("qbp_api", S.api); await refresh(); };
if ($("migrateDbBtn")) {
  $("migrateDbBtn").onclick = async () => {
    if (!confirm("বিদ্যমান ডেটা অক্ষুণ্ণ রেখে ডাটাবেস v4.2-তে আপগ্রেড করতে চান?")) return;
    const res = await api("migrateDatabase");
    msg(res.message);
    await refresh();
  };
}

if ($("backupCloudBtn")) {
  $("backupCloudBtn").onclick = async () => {
    await api("backupDatabase");
    msg("Google Drive-এ স্ন্যাপশট ব্যাকআপ সম্পন্ন হয়েছে!");
  };
}

if ($("backupJsonBtn")) {
  $("backupJsonBtn").onclick = async () => {
    const res = await api("backupDatabase");
    const blob = new Blob([JSON.stringify(res.dump, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `QuestionBankPro_FullBackup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };
}

if ($("backupAll")) {
  $("backupAll").onclick = () => {
    if (!window.XLSX) return msg("Excel লাইব্রেরি লোড হয়নি।");
    const ws = XLSX.utils.json_to_sheet(S.questions), wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "AllQuestions");
    XLSX.writeFile(wb, "QuestionBankPro_All_Backup.xlsx");
  };
}

if ($("restoreJsonBtn")) $("restoreJsonBtn").onclick = () => $("restoreFileInput").click();
if ($("restoreFileInput")) {
  $("restoreFileInput").onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    if (!confirm("সতর্কতা: ব্যাকআপ রিস্টোর করলে বর্তমান শিটগুলো ব্যাকআপ ফাইল অনুযায়ী আপডেট হবে। এগিয়ে যাবেন?")) return;
    try {
      const json = JSON.parse(await file.text());
      const res = await api("restoreDatabase", { backupData: json });
      msg(res.message);
      await refresh();
    } catch (err) {
      msg(err.message);
    } finally {
      e.target.value = "";
    }
  };
}

if ($("lang")) {
  $("lang").onclick = () => {
    S.lang = S.lang === "bn" ? "en" : "bn";
    localStorage.setItem("qbp_lang", S.lang);
    document.querySelectorAll("[data-en][data-bn]").forEach(x => (x.textContent = x.dataset[S.lang]));
    $("lang").textContent = S.lang === "bn" ? "English" : "বাংলা";
  };
}

if ($("year")) $("year").textContent = new Date().getFullYear();
if ($("apiUrl")) $("apiUrl").value = S.api;
applyGeneralFont(S.generalFont, S.generalFontSize);
loadLocalExtras();
hydrateQuestionsAndAcademicAuto();
syncModeInputs();
renderAll();
if (S.api) refresh(); else conn(false, "সংযুক্ত নয়");

/* ENHANCEMENTS: ENGLISH FILTER, POPOVER CONFIG, FIT-TO-SCREEN & FULL PAPER TRANSLATION */
if ($("quickEnFilterBtn")) {
  $("quickEnFilterBtn").onclick = () => {
    const sel = $("fLanguage");
    const nextEn = sel.value !== "English";
    sel.value = nextEn ? "English" : "";
    $("quickEnFilterBtn").classList.toggle("active", nextEn);
    renderBank();
  };
}

document.querySelectorAll(".config-pop-btn").forEach(btn => {
  btn.onclick = () => {
    const targetId = btn.dataset.pop;
    const targetEl = $(targetId);
    if (!targetEl) return;
    const willOpen = targetEl.classList.contains("hidden");
    document.querySelectorAll(".config-popover").forEach(p => p.classList.add("hidden"));
    document.querySelectorAll(".config-pop-btn").forEach(b => b.classList.remove("active"));
    if (willOpen) {
      targetEl.classList.remove("hidden");
      btn.classList.add("active");
    }
  };
});

document.querySelectorAll(".close-pop-btn").forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll(".config-popover").forEach(p => p.classList.add("hidden"));
    document.querySelectorAll(".config-pop-btn").forEach(b => b.classList.remove("active"));
  };
});

if ($("fitScreenToggleBtn")) {
  $("fitScreenToggleBtn").onclick = () => {
    const vp = $("previewFitViewport");
    if (!vp) return;
    const isFit = vp.classList.toggle("fit-screen-mode");
    $("fitScreenToggleBtn").classList.toggle("active", isFit);
  };
}

function convertDigits(str, toEn = true) {
  const bn = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];
  const en = ["0", "1", "2", "3", "4", "5", "6", "7", "8", "9"];
  let s = String(str || "");
  for (let i = 0; i < 10; i++) {
    s = toEn ? s.split(bn[i]).join(en[i]) : s.split(en[i]).join(bn[i]);
  }
  return s;
}

if ($("translateAllBtn")) {
  $("translateAllBtn").onclick = async () => {
    if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
    const sampleText = [$("pInstitution")?.value || "", ...S.paperQuestions.map(q => q.text)].join(" ");
    const hasBengali = /[\u0980-\u09FF]/.test(sampleText);
    const targetLang = hasBengali ? "en" : "bn";
    const totalSteps = S.paperQuestions.length + 4;
    let step = 0;

    const updateProgress = label => {
      step++;
      const pct = Math.min(100, Math.round((step / totalSteps) * 100));
      setBgDock(true, `🌐 অনুবাদ চলছে (${pct}%)`, pct, label);
    };

    setBgDock(true, "🌐 কলেজের নাম ও সম্পূর্ণ প্রশ্নপত্র অনুবাদ হচ্ছে...", 5, "শুরু হচ্ছে...");
    try {
      for (const fid of ["pInstitution", "pExam", "pTime", "pInstructions"]) {
        updateProgress("হেডার ও পরীক্ষার তথ্য অনুবাদ হচ্ছে...");
        const el = $(fid);
        if (el && el.value.trim()) {
          el.value = await translateTextFree(el.value.trim(), targetLang);
        }
      }
      if ($("pExamYear")) $("pExamYear").value = convertDigits($("pExamYear").value, targetLang === "en");
      if ($("pMarks")) $("pMarks").value = convertDigits($("pMarks").value, targetLang === "en");

      for (let i = 0; i < S.paperQuestions.length; i++) {
        updateProgress(`${i + 1} / ${S.paperQuestions.length} প্রশ্ন অনুবাদ হচ্ছে...`);
        const q = S.paperQuestions[i];
        q.text = await translateTextFree(q.text, targetLang);
        if (Array.isArray(q.options)) {
          for (const opt of q.options) opt.text = await translateTextFree(opt.text, targetLang);
        }
        if (Array.isArray(q.subQuestions)) {
          for (const sq of q.subQuestions) sq.text = await translateTextFree(sq.text, targetLang);
        }
      }

      if ($("optSerialStyle")) $("optSerialStyle").value = targetLang === "en" ? "en_lower" : "bn";
      renderPaper();

      const metaEl = $("editableMeta");
      if (metaEl && targetLang === "en") {
        metaEl.innerHTML = await translateTextFree(metaEl.innerText, "en");
      }

      if ($("paperPreview")) {
        $("paperPreview").classList.toggle("lang-en", targetLang === "en");
      }
      applyPaperDisplayState();
      setBgDock(false);
      msg(targetLang === "en" ? "কলেজের নামসহ সম্পূর্ণ প্রশ্নপত্র ইংরেজিতে অনূদিত হয়েছে।" : "কলেজের নামসহ সম্পূর্ণ প্রশ্নপত্র বাংলায় অনূদিত হয়েছে।");
    } catch (err) {
      setBgDock(false);
      msg(err.message);
    }
  };
}
