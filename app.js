const $ = id => document.getElementById(id);
const DEFAULT_API_URL = "আপনার Apps Script URL এখানে বসাবেন"; // অথবা সেটিংস থেকে সেভ করবেন

function getAdminPass() { return localStorage.getItem("qbp_admin_pass") || "admin123"; }

const S = {
  api: (localStorage.getItem("qbp_api") || DEFAULT_API_URL).trim(),
  lang: localStorage.getItem("qbp_lang") || "bn",
  generalFont: localStorage.getItem("qbp_general_font") || "'Kalpurush', 'Hind Siliguri', 'Inter', system-ui, sans-serif",
  generalFontSize: localStorage.getItem("qbp_general_font_size") || "16px",
  isAdmin: sessionStorage.getItem("qbp_is_admin") === "1",
  
  // শীট থেকে আসা ডাটা
  classes: [], subjects: [], chapters: [], 
  questions: [], // সব প্রশ্ন (MCQ + Poly + CQ) একসাথে
  leaderboard: [], adminLoginLogs: [],
  
  viewMode: "table", selectedIds: new Set(), manualSelectedIds: new Set(),
  paperMode: "CQ_MCQ", paperOutputMode: "question",
  showAnswerSheet: false, paperQuestions: [], manualBreaks: new Set(),
  replacingIndex: null,
  mock: { candidateName: "", chapterLabel: "", questions: [], answers: {}, secondsLeft: 0, timerId: null }
};

const PUBLIC_VIEWS = ["dashboard", "bank", "mocktest", "paper"];
const TYPES = ["MCQ", "CQ", "Short Question", "Broad Question", "Image-based Question"];

// Helper Functions
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function escWithMath(str) {
  const s = String(str ?? "");
  const parts = [];
  const regex = /\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g;
  let m, last = 0;
  while ((m = regex.exec(s)) !== null) {
    if (m.index > last) parts.push({ text: s.slice(last, m.index), math: false });
    parts.push({ text: m[0], math: true });
    last = m.index + m[0].length;
  }
  if (last < s.length) parts.push({ text: s.slice(last), math: false });
  return parts.map(p => p.math ? p.text : esc(p.text)).join("");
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
  const txt = String(q?.text || "");
  return /\bi\.\s/i.test(txt) && /\bii\.\s/i.test(txt);
}
function getCognitiveTier(q) {
  const diff = String(q?.difficulty || "Medium").toLowerCase();
  const text = String(q?.text || "").toLowerCase();
  if (diff === "easy" || /কী|কাকে বলে|সংজ্ঞা|what is|define/.test(text)) return "knowledge";
  if (diff === "hard" || /বিশ্লেষণ|মূল্যায়ন|যাচাই|সম্ভাব্যতা|analyse|evaluate|prove/.test(text)) return "application";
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

function applyGeneralFont(fontVal, sizeVal) {
  S.generalFont = fontVal || "'Kalpurush', 'Hind Siliguri', 'Inter', system-ui, sans-serif";
  S.generalFontSize = sizeVal || "16px";
  localStorage.setItem("qbp_general_font", S.generalFont);
  localStorage.setItem("qbp_general_font_size", S.generalFontSize);
  document.documentElement.style.setProperty("--app-font", S.generalFont);
  document.documentElement.style.setProperty("--base-size", S.generalFontSize);
  document.body.style.fontFamily = S.generalFont;
  document.body.style.fontSize = S.generalFontSize;
}

function saveLocalExtras() {
  try {
    localStorage.setItem("qbp_leaderboard", JSON.stringify(S.leaderboard));
    localStorage.setItem("qbp_admin_login_logs", JSON.stringify(S.adminLoginLogs));
  } catch (_) {}
}
function loadLocalExtras() {
  try {
    const l = JSON.parse(localStorage.getItem("qbp_leaderboard") || "[]");
    const logs = JSON.parse(localStorage.getItem("qbp_admin_login_logs") || "[]");
    if (Array.isArray(l) && l.length) S.leaderboard = l;
    if (Array.isArray(logs) && logs.length) S.adminLoginLogs = logs;
  } catch (_) {}
}

function setBgDock(visible, title = "", pct = 0, subText = "") {
  const dock = $("bgTaskDock");
  if (!dock) return;
  dock.classList.toggle("hidden", !visible);
  if (title) $("bgTaskTitle").textContent = title;
  if ($("bgTaskFill")) $("bgTaskFill").style.width = `${Math.max(0, Math.min(100, pct))}%`;
  if (subText) $("bgTaskText").textContent = subText;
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
        delimiters: [{ left: "$$", right: "$$", display: true }, { left: "$", right: "$", display: false }],
        throwOnError: false
      });
    } catch (_) {}
  }
}

// API CALLS
function jsonpRequest(action, data = {}, timeoutMs = 35000) {
  return new Promise((resolve, reject) => {
    const cleanUrl = String(S.api || "").trim();
    if (!cleanUrl) return reject(new Error("Settings থেকে Google Apps Script URL যুক্ত করুন।"));
    const cb = "qbp_" + Date.now() + "_" + Math.floor(Math.random() * 999999);
    const script = document.createElement("script");
    const payload = encodeURIComponent(JSON.stringify({ action, ...data }));
    const timer = setTimeout(() => { clean(); reject(new Error("API timeout।")); }, timeoutMs);
    function clean() { clearTimeout(timer); delete window[cb]; if (script.parentNode) script.remove(); }
    window[cb] = r => { clean(); r && (r.ok || r.success) ? resolve(r) : reject(new Error(r?.error || "API error")); };
    script.onerror = () => { clean(); reject(new Error("Apps Script API-তে সংযোগ করা যায়নি।")); };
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
    if (!S.api) throw new Error("Apps Script URL যুক্ত করুন।");
    const serialized = JSON.stringify({ action, ...data });
    const encodedLen = encodeURIComponent(serialized).length;

    if (encodedLen <= 4000 && !opts.forcePost) {
      try { return await jsonpRequest(action, data, timeoutMs); } 
      catch (jErr) { if (encodedLen > 3000) {} else throw jErr; }
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(S.api, {
        method: "POST", redirect: "follow", signal: controller.signal,
        headers: { "Content-Type": "text/plain;charset=utf-8" }, body: serialized
      });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const json = text ? JSON.parse(text) : {};
      if (!(json.ok || json.success)) throw new Error(json.error || "API error");
      return json;
    } catch (postErr) {
      clearTimeout(timer);
      if (encodedLen <= 4500) return await jsonpRequest(action, data, timeoutMs);
      throw postErr;
    }
  } finally { if (showLoader) setLoading(false); }
}

// Admin
async function recordAdminLoginToDB(status) {
  const entry = { id: "adm_log_" + Date.now(), event: "Admin Login", status, time: new Date().toLocaleString("bn-BD") };
  S.adminLoginLogs.unshift(entry);
  S.adminLoginLogs = S.adminLoginLogs.slice(0, 60);
  saveLocalExtras(); renderAdminLogs();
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

  const activeViewEl = document.querySelector(".view.active");
  const activeViewName = activeViewEl ? activeViewEl.id.replace("view-", "") : "dashboard";
  if (!logged && !PUBLIC_VIEWS.includes(activeViewName)) nav("dashboard");

  renderBank();
}

function openAdminLoginModal() {
  if (S.isAdmin) {
    S.isAdmin = false; sessionStorage.removeItem("qbp_is_admin");
    applyAdminState(); msg("অ্যাডমিন লগআউট সম্পন্ন হয়েছে।"); return;
  }
  $("adminPassInput").value = "";
  $("adminLoginModal").classList.remove("hidden");
  $("adminPassInput").focus();
}

if ($("sidebarAdminBtn")) $("sidebarAdminBtn").onclick = openAdminLoginModal;
if ($("topAdminToggleBtn")) $("topAdminToggleBtn").onclick = openAdminLoginModal;
if ($("closeAdminLogin")) $("closeAdminLogin").onclick = $("cancelAdminLogin").onclick = () => $("adminLoginModal").classList.add("hidden");

if ($("adminLoginForm")) {
  $("adminLoginForm").onsubmit = async e => {
    e.preventDefault();
    const pw = $("adminPassInput").value.trim();
    try {
      setLoading(true);
      const res = await api("verifyLogin", { pass: pw });
      if (res.valid) {
        S.isAdmin = true; sessionStorage.setItem("qbp_is_admin", "1");
        $("adminLoginModal").classList.add("hidden");
        await recordAdminLoginToDB("Success");
        applyAdminState(); msg("অ্যাডমিন প্যানেল আনলক হয়েছে!");
      } else {
        await recordAdminLoginToDB("Failed"); msg("ভুল পাসওয়ার্ড!");
      }
    } catch (err) { msg("লগইন ব্যর্থ: " + err.message); } 
    finally { setLoading(false); }
  };
}

function conn(ok, t) {
  if ($("status")) { $("status").textContent = t; $("status").classList.toggle("ok", ok); }
  if ($("sideStatus")) { $("sideStatus").textContent = ok ? "সংযুক্ত (Connected)" : "সংযুক্ত নয়"; $("sideStatus").classList.toggle("ok", ok); }
}

// MAIN REFRESH (Load from Sheet)
async function refresh() {
  loadLocalExtras();
  if (!S.api) { conn(false, "সংযুক্ত নয়"); renderAll(); return false; }
  try {
    setLoading(true);
    const r = await api("loadAll");
    const allQuestions = [];
    
    // 1. Process MCQ
    if(r.mcq) r.mcq.forEach((q, i) => {
      allQuestions.push({
        id: 'mcq_' + i, sheetName: 'MCQ', rowIndex: q._rowIndex, type: 'MCQ',
        class: q.Class || '', subject: q.Subject || '', chapter: q.Chapter || '',
        classId: q.Class || '', subjectId: q.Subject || '', chapterId: q.Chapter || '',
        text: q.Question, marks: q.Marks || 1, difficulty: q.Difficulty || 'Medium', board: q.Board || '', year: q.Year || '',
        options: [
          { text: q['Option A'], correct: q['Correct Answer'] === 'A' },
          { text: q['Option B'], correct: q['Correct Answer'] === 'B' },
          { text: q['Option C'], correct: q['Correct Answer'] === 'C' },
          { text: q['Option D'], correct: q['Correct Answer'] === 'D' }
        ].filter(o => o.text),
        explanation: q.Explanation || '',
        solution: {
          given: q['Solution Given'], formula: q['Solution Formula'],
          steps: [
            q['Step 1'] ? { label: 'Step 1', text: q['Step 1'] } : null,
            q['Step 2'] ? { label: 'Step 2', text: q['Step 2'] } : null,
            q['Step 3'] ? { label: 'Step 3', text: q['Step 3'] } : null
          ].filter(Boolean),
          finalAnswer: q['Final Answer']
        }
      });
    });

    // 2. Process Poly MCQ
    if(r.poly) r.poly.forEach((q, i) => {
      let polyText = q.Question + '\n' + 
        (q['Statement i'] ? `i. ${q['Statement i']}\n` : '') + 
        (q['Statement ii'] ? `ii. ${q['Statement ii']}\n` : '') + 
        (q['Statement iii'] ? `iii. ${q['Statement iii']}\n` : '') + 
        (q.Footer ? q.Footer : '');
        
      allQuestions.push({
        id: 'poly_' + i, sheetName: 'Poly_MCQ', rowIndex: q._rowIndex, type: 'MCQ',
        class: q.Class || '', subject: q.Subject || '', chapter: q.Chapter || '',
        classId: q.Class || '', subjectId: q.Subject || '', chapterId: q.Chapter || '',
        text: polyText, marks: q.Marks || 1, difficulty: q.Difficulty || 'Medium',
        options: [
          { text: q['Option A'], correct: q['Correct Answer'] === 'A' },
          { text: q['Option B'], correct: q['Correct Answer'] === 'B' },
          { text: q['Option C'], correct: q['Correct Answer'] === 'C' },
          { text: q['Option D'], correct: q['Correct Answer'] === 'D' }
        ].filter(o => o.text)
      });
    });

    // 3. Process CQ
    if(r.cq) r.cq.forEach((q, i) => {
      allQuestions.push({
        id: 'cq_' + i, sheetName: 'CQ', rowIndex: q._rowIndex, type: 'CQ',
        class: q.Class || '', subject: q.Subject || '', chapter: q.Chapter || '',
        classId: q.Class || '', subjectId: q.Subject || '', chapterId: q.Chapter || '',
        text: q['Main Question'], marks: q.Marks || 10, difficulty: q.Difficulty || 'Medium', board: q.Board || '', year: q.Year || '',
        subQuestions: [
          { label: 'ক', text: q['Sub Question A'], marks: 1 },
          { label: 'খ', text: q['Sub Question B'], marks: 2 },
          { label: 'গ', text: q['Sub Question C'], marks: 3 },
          { label: 'ঘ', text: q['Sub Question D'], marks: 4 }
        ].filter(sq => sq.text),
        explanation: q.Explanation || '',
        solution: {
          steps: [
            q['Step 1'] ? { label: 'Step 1', text: q['Step 1'] } : null,
            q['Step 2'] ? { label: 'Step 2', text: q['Step 2'] } : null,
            q['Step 3'] ? { label: 'Step 3', text: q['Step 3'] } : null
          ].filter(Boolean),
          finalAnswer: q['Final Answer']
        }
      });
    });

    S.questions = allQuestions;
    S.classes = [...new Set(allQuestions.map(q => q.class).filter(Boolean))].map(c => ({ id: c, name: c }));
    S.subjects = [...new Set(allQuestions.map(q => q.subject).filter(Boolean))].map(s => ({ id: s, name: s }));
    S.chapters = [...new Set(allQuestions.map(q => q.chapter).filter(Boolean))].map(c => ({ id: c, name: c }));
    S.boards = [...new Set(allQuestions.map(q => q.board).filter(Boolean))].map(b => ({ id: b, name: b }));

    renderAll();
    conn(true, "Google Sheets সংযুক্ত");
    if ($("sideCounts")) $("sideCounts").textContent = `${S.questions.length} প্রশ্ন লোড হয়েছে`;
    return true;
  } catch (e) {
    conn(false, "সংযোগ ব্যর্থ");
    if ($("connectMsg")) $("connectMsg").textContent = e.message;
    msg("ডাটা লোড ব্যর্থ: " + e.message);
    renderAll();
    return false;
  } finally { setLoading(false); }
}

function nav(v) {
  if (!S.isAdmin && !PUBLIC_VIEWS.includes(v)) return msg("এই অংশটি শুধুমাত্র অ্যাডমিনের জন্য।");
  document.querySelectorAll(".view").forEach(x => x.classList.remove("active"));
  if ($("view-" + v)) $("view-" + v).classList.add("active");
  document.querySelectorAll(".nav").forEach(x => x.classList.toggle("active", x.dataset.view === v));
  const titles = { dashboard: "হোম / ড্যাশবোর্ড", bank: "প্রশ্ন ব্যাংক", mocktest: "মডেল টেস্ট দিন", paper: "প্রশ্নপত্র তৈরি", entry: "প্রশ্ন যুক্ত", settings: "সেটিংস" };
  if ($("crumb")) $("crumb").textContent = titles[v] || v;
  if ($("sidebar")) $("sidebar").classList.remove("open");
  if (v === "paper") { renderPaperSelectors(); renderManualFilters(); renderManualCards(); syncModeInputs(); updatePaperTopBadges(); }
}

document.querySelectorAll("[data-view]").forEach(x => (x.onclick = () => nav(x.dataset.view)));
if ($("menu")) $("menu").onclick = () => $("sidebar").classList.toggle("open");
if ($("refreshBtn")) $("refreshBtn").onclick = () => refresh();

function renderAll() {
  renderAutoScrollRecentQuestions();
  renderDashboardLeaderboard();
  renderStats();
  renderFilters();
  renderBank();
  renderManualFilters();
  renderManualCards();
  renderMockSelectors();
  renderLeaderboard();
  renderAdminLogs();
  updatePaperTopBadges();
  applyAdminState();
  applyGeneralFont(S.generalFont, S.generalFontSize);
  if ($("apiUrlInput")) $("apiUrlInput").value = S.api;
}

// Renderers
function renderAutoScrollRecentQuestions() {
  const track = $("autoScrollTrack"); if (!track) return;
  if ($("dashQCountBadge")) $("dashQCountBadge").textContent = `${S.questions.length} প্রশ্ন`;
  const recent = S.questions.slice(-8).reverse();
  if (!recent.length) { track.innerHTML = `<div class="empty">কোনো প্রশ্ন নেই।</div>`; return; }
  const html = recent.map((q, idx) => `
    <div class="scroll-q-item">
      <b>${formatSerialNum(idx + 1, "bn")}. ${esc(q.text).slice(0, 120)}</b>
      <small>${[q.type || "MCQ", q.class, q.subject, q.chapter].filter(Boolean).map(esc).join(" • ")}</small>
    </div>`).join("");
  track.innerHTML = html + html; renderMath(track);
}

function renderDashboardLeaderboard() {
  const box = $("dashLeaderboardList"); if (!box) return;
  const top = [...S.leaderboard].sort((a, b) => b.pct - a.pct || b.score - a.score).slice(0, 6);
  if (!top.length) { box.innerHTML = `<div class="empty">কোনো রেকর্ড নেই।</div>`; return; }
  box.innerHTML = top.map((row, idx) => `
    <div class="recent-item">
      <div><b>#${formatSerialNum(idx + 1, "bn")} ${esc(row.name)}</b><small>${esc(row.scope)} • ${esc(row.date)}</small></div>
      <span class="badge">${formatSerialNum(row.score, "bn")}/${formatSerialNum(row.total, "bn")} (${formatSerialNum(row.pct, "bn")}%)</span>
    </div>`).join("");
}

function renderStats() {
  if ($("sQuestions")) $("sQuestions").textContent = S.questions.length;
  if ($("sClasses")) $("sClasses").textContent = S.classes.length;
  if ($("sSubjects")) $("sSubjects").textContent = S.subjects.length;
  if ($("sMCQ")) $("sMCQ").textContent = S.questions.filter(q => q.type === "MCQ").length;
  if ($("sCQ")) $("sCQ").textContent = S.questions.filter(q => q.type === "CQ").length;
}

// FILTERS & BANK
function renderFilters() {
  if (!$("fClass")) return;
  $("fClass").innerHTML = `<option value="">সব শ্রেণি (Class)</option>` + S.classes.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  $("fSubject").innerHTML = `<option value="">সব বিষয় (Subject)</option>` + S.subjects.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  $("fChapter").innerHTML = `<option value="">সব অধ্যায় (Chapter)</option>` + S.chapters.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  if ($("fBoard")) $("fBoard").innerHTML = `<option value="">সব বোর্ড</option>` + S.boards.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join("");
}

function filteredQuestions() {
  if (!$("search")) return [...S.questions];
  const q = $("search").value.toLowerCase().trim();
  const cls = $("fClass").value, sub = $("fSubject").value, chap = $("fChapter").value, type = $("fType").value;
  
  const list = S.questions.filter(x => {
    const optText = Array.isArray(x.options) ? x.options.map(o => o.text).join(" ") : "";
    return (
      (!q || [x.text, optText, x.board, x.year, x.class, x.subject].join(" ").toLowerCase().includes(q)) &&
      (!cls || String(x.class) === String(cls)) &&
      (!sub || String(x.subject) === String(sub)) &&
      (!chap || String(x.chapter) === String(chap)) &&
      (!type || x.type === type)
    );
  });
  return [...list].reverse();
}

if ($("fClass")) {
  $("fClass").addEventListener("change", () => { renderBank(); });
  $("fSubject").addEventListener("change", () => { renderBank(); });
  ["search", "fChapter", "fType", "fBoard", "fYear", "fDifficulty"].forEach(id => {
    if($(id)) $(id).addEventListener(id === "search" || id === "fYear" ? "input" : "change", renderBank);
  });
}

if ($("resetFiltersBtn")) {
  $("resetFiltersBtn").onclick = () => {
    ["search", "fClass", "fSubject", "fChapter", "fType", "fSource", "fBoard", "fYear", "fDifficulty"].forEach(id => { if($(id)) $(id).value = ""; });
    renderBank();
  };
}

function renderOptionsBlockHtml(q) {
  if (!Array.isArray(q.options) || !q.options.length) return "";
  return `<div class="bank-opt-mini-grid">${q.options.map((o, idx) => `
    <div class="bank-opt-item ${S.isAdmin && o.correct ? "is-ans" : ""}">
      <b>${getOptLabel(idx, "bn")}</b> ${escWithMath(o.text)} ${S.isAdmin && o.correct ? "✓" : ""}
    </div>`).join("")}</div>`;
}

function renderActionButtonsHtml(x) {
  const viewBtn = `<button class="actionbtn" onclick="openViewQ('${x.id}')">👁️</button>`;
  const addBtn = `<button class="actionbtn secondary" onclick="addSingleToPaper('${x.id}')">+ পত্র</button>`;
  if (!S.isAdmin) return viewBtn + addBtn;
  return `${viewBtn} ${addBtn} <button class="actionbtn" onclick="delQ('${x.id}')">🗑️</button>`;
}

function renderBank() {
  if (!$("questionRows") || !$("cardViewWrap")) return;
  const rows = filteredQuestions();
  if ($("questionCount")) $("questionCount").textContent = `${rows.length} টি প্রশ্ন`;
  if ($("bankEmpty")) $("bankEmpty").classList.toggle("hidden", rows.length > 0);
  updateBulkBar();

  if ($("tableViewWrap")) $("tableViewWrap").classList.toggle("hidden", S.viewMode !== "table");
  $("cardViewWrap").classList.toggle("hidden", S.viewMode !== "card");

  if (S.viewMode === "table") {
    $("questionRows").innerHTML = rows.map(x => `<tr>
      <td><input type="checkbox" class="row-chk" value="${x.id}" ${S.selectedIds.has(String(x.id)) ? "checked" : ""}></td>
      <td><b>${escWithMath(x.text).replace(/\n/g, "<br>")}</b>${renderOptionsBlockHtml(x)}</td>
      <td><span class="badge">${esc(x.type)}</span><br><small>${x.marks || 1} নম্বর</small></td>
      <td><b>${esc(x.class)}</b> • ${esc(x.subject)}<br><small>${esc(x.chapter)}</small></td>
      <td>${renderActionButtonsHtml(x)}</td>
    </tr>`).join("");
    renderMath($("questionRows"));
  } else {
    $("cardViewWrap").innerHTML = rows.map(x => `<div class="q-card">
      <div class="qc-top">
        <label><input type="checkbox" class="row-chk" value="${x.id}" ${S.selectedIds.has(String(x.id)) ? "checked" : ""}> <span class="badge">${esc(x.type)}</span></label>
        <span>${x.marks || 1} নম্বর</span>
      </div>
      <div class="qc-body"><b>${escWithMath(x.text).replace(/\n/g, "<br>")}</b>${renderOptionsBlockHtml(x)}</div>
      <div class="qc-meta">${esc(x.class)} › ${esc(x.subject)} › ${esc(x.chapter)}</div>
      <div class="qc-actions">${renderActionButtonsHtml(x)}</div>
    </div>`).join("");
    renderMath($("cardViewWrap"));
  }

  document.querySelectorAll(".row-chk").forEach(chk => {
    chk.onchange = () => { if (chk.checked) S.selectedIds.add(chk.value); else S.selectedIds.delete(chk.value); updateBulkBar(); };
  });
}

function updateBulkBar() {
  if ($("bulkActionBar")) $("bulkActionBar").classList.toggle("hidden", S.selectedIds.size === 0);
  if ($("selectedCount")) $("selectedCount").textContent = S.selectedIds.size;
}

window.openViewQ = id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  $("viewQBody").innerHTML = `
    <p><b>ধরন:</b> ${esc(q.type)} | <b>নম্বর:</b> ${q.marks || 1}</p>
    <p><b>শ্রেণি:</b> ${esc(q.class)} | <b>বিষয়:</b> ${esc(q.subject)} | <b>অধ্যায়:</b> ${esc(q.chapter)}</p><hr>
    <div style="font-size:15.5px;line-height:1.7">${escWithMath(q.text).replace(/\n/g, "<br>")}</div>
    ${q.options?.length ? `<ul style="margin-top:10px">${q.options.map((o, i) => `<li><b>${getOptLabel(i, "bn")}</b> ${escWithMath(o.text)}</li>`).join("")}</ul>` : ""}
    ${q.subQuestions?.length ? `<ul style="margin-top:10px">${q.subQuestions.map(s => `<li><b>(${esc(s.label)})</b> ${escWithMath(s.text)}</li>`).join("")}</ul>` : ""}
  `;
  $("viewQModal").classList.remove("hidden"); renderMath($("viewQBody"));
};
if ($("closeViewQ")) $("closeViewQ").onclick = () => $("viewQModal").classList.add("hidden");

window.delQ = async id => {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  if (!confirm("প্রশ্নটি ডিলিট করবেন?")) return;
  try {
    setLoading(true);
    await api("deleteRow", { sheetName: q.sheetName, rowIndex: q.rowIndex });
    await refresh(); msg("ডিলিট সম্পন্ন।");
  } catch(e) { msg(e.message); } finally { setLoading(false); }
};

window.addSingleToPaper = id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  S.manualSelectedIds.add(String(id));
  if (!S.paperQuestions.some(x => String(x.id) === String(id))) {
    S.paperQuestions.push({ ...q, section: q.type });
    updatePaperTopBadges(); msg("প্রশ্নপত্রে যুক্ত হয়েছে।");
  } else msg("ইতোমধ্যে আছে।");
};

if ($("addSelectedToPaperBtn")) {
  $("addSelectedToPaperBtn").onclick = () => {
    [...S.selectedIds].forEach(id => window.addSingleToPaper(id));
    nav("paper"); renderPaper();
  };
}

// MODAL / NEW QUESTION
document.querySelectorAll("[data-open-entry]").forEach(btn => {
  btn.onclick = () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
    openQ(null, btn.dataset.openEntry);
  };
});

function openQ(item = null, defaultType = "MCQ") {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
  const isPolyMode = defaultType === "MCQ_POLY";
  const qType = isPolyMode ? "MCQ" : defaultType;

  $("modalTitle").textContent = isPolyMode ? "নতুন Poly MCQ" : `নতুন ${qType}`;
  $("questionForm").dataset.type = defaultType;

  $("questionFields").innerHTML = `
    <div class="qformgrid">
      <div class="formgroup"><label>শ্রেণি</label><input name="class" required placeholder="যেমন: Class 11"></div>
      <div class="formgroup"><label>বিষয় *</label><input name="subject" required placeholder="যেমন: Chemistry"></div>
      <div class="formgroup"><label>অধ্যায়</label><input name="chapter" placeholder="যেমন: Electrochemistry"></div>
      <div class="formgroup"><label>নম্বর</label><input name="marks" type="number" value="${qType==="CQ"?10:1}"></div>
      
      <div class="formgroup wide">
        <label>প্রশ্ন (LaTeX সাপোর্টেড)</label>
        <textarea name="text" id="qTextArea" required placeholder="এখানে প্রশ্ন লিখুন..."></textarea>
      </div>

      ${isPolyMode ? `
      <div class="formgroup wide" style="background:#f0fdfa;padding:10px;border-radius:8px">
        <label>Statements (i, ii, iii)</label>
        <div class="qformgrid">
          <input name="p1" placeholder="i. প্রথম বিবৃতি">
          <input name="p2" placeholder="ii. দ্বিতীয় বিবৃতি">
          <input name="p3" placeholder="iii. তৃতীয় বিবৃতি">
          <input name="footer" value="নিচের কোনটি সঠিক?" placeholder="Footer">
        </div>
      </div>` : ""}

      ${qType === "MCQ" ? `
      <div class="formgroup wide">
        <label>MCQ অপশন (সঠিক উত্তরে টিক দিন)</label>
        <div class="qformgrid">
          ${[0,1,2,3].map(idx => `<div style="display:flex;gap:6px"><input type="radio" name="correctOpt" value="${idx}" ${idx===0?"checked":""}><input name="opt_${idx}" placeholder="Option ${idx+1}"></div>`).join("")}
        </div>
      </div>` : ""}

      ${qType === "CQ" ? `
      <div class="formgroup wide">
        <label>CQ উপ-প্রশ্ন (ক, খ, গ, ঘ)</label>
        <div class="qformgrid">
          <input name="cq_a" placeholder="ক">
          <input name="cq_b" placeholder="খ">
          <input name="cq_c" placeholder="গ">
          <input name="cq_d" placeholder="ঘ">
        </div>
      </div>` : ""}

      <div class="formgroup"><label>Difficulty</label><select name="difficulty"><option>Easy</option><option selected>Medium</option><option>Hard</option></select></div>
      <div class="formgroup"><label>Board</label><input name="board"></div>
      <div class="formgroup"><label>Year</label><input name="year" type="number"></div>
      <div class="formgroup wide"><label>Explanation (ঐচ্ছিক)</label><input name="explanation"></div>
    </div>
  `;
  $("modal").classList.remove("hidden");
}

if ($("closeModal")) $("closeModal").onclick = $("cancelModal").onclick = () => $("modal").classList.add("hidden");

if ($("questionForm")) {
  $("questionForm").onsubmit = async e => {
    e.preventDefault();
    const type = e.currentTarget.dataset.type;
    const raw = Object.fromEntries(new FormData(e.currentTarget).entries());
    let sheetName = 'MCQ', dataToSave = {};

    if (type === 'MCQ_POLY') {
      sheetName = 'Poly_MCQ';
      dataToSave = {
        'Class': raw.class, 'Subject': raw.subject, 'Chapter': raw.chapter, 'Question': raw.text,
        'Statement i': raw.p1, 'Statement ii': raw.p2, 'Statement iii': raw.p3, 'Footer': raw.footer,
        'Option A': raw.opt_0, 'Option B': raw.opt_1, 'Option C': raw.opt_2, 'Option D': raw.opt_3,
        'Correct Answer': ['A','B','C','D'][Number(raw.correctOpt)], 'Marks': raw.marks, 'Explanation': raw.explanation,
        'Difficulty': raw.difficulty, 'Board': raw.board, 'Year': raw.year
      };
    } else if (type === 'CQ') {
      sheetName = 'CQ';
      dataToSave = {
        'Class': raw.class, 'Subject': raw.subject, 'Chapter': raw.chapter, 'Main Question': raw.text,
        'Sub Question A': raw.cq_a, 'Sub Question B': raw.cq_b, 'Sub Question C': raw.cq_c, 'Sub Question D': raw.cq_d,
        'Marks': raw.marks, 'Explanation': raw.explanation, 'Difficulty': raw.difficulty, 'Board': raw.board, 'Year': raw.year
      };
    } else {
      sheetName = 'MCQ';
      dataToSave = {
        'Class': raw.class, 'Subject': raw.subject, 'Chapter': raw.chapter, 'Question': raw.text,
        'Option A': raw.opt_0, 'Option B': raw.opt_1, 'Option C': raw.opt_2, 'Option D': raw.opt_3,
        'Correct Answer': ['A','B','C','D'][Number(raw.correctOpt)], 'Marks': raw.marks, 'Explanation': raw.explanation,
        'Difficulty': raw.difficulty, 'Board': raw.board, 'Year': raw.year
      };
    }

    try {
      setLoading(true);
      await api("saveRow", { sheetName: sheetName, data: dataToSave });
      $("modal").classList.add("hidden");
      await refresh();
      msg("সফলভাবে Google Sheet-এ সেভ হয়েছে!");
    } catch (err) { msg(err.message); } finally { setLoading(false); }
  };
}

// PAPER GENERATOR
function updatePaperTopBadges() {
  if ($("previewCountBadge")) $("previewCountBadge").textContent = S.paperQuestions.length;
}

function renderManualFilters() {
  if (!$("mClass")) return;
  $("mClass").innerHTML = `<option value="">সব শ্রেণি</option>` + S.classes.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  $("mSubject").innerHTML = `<option value="">সব বিষয়</option>` + S.subjects.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
}

function renderManualCards() {
  const grid = $("manualCardsGrid");
  if (!grid) return;
  const cls = $("mClass").value, sub = $("mSubject").value, type = $("mType").value;
  const filtered = S.questions.filter(x => (!cls || x.class === cls) && (!sub || x.subject === sub) && (!type || x.type === type));
  
  if ($("manualCountText")) $("manualCountText").textContent = `${filtered.length} টি • নির্বাচিত: ${S.manualSelectedIds.size}`;
  
  grid.innerHTML = filtered.map((x, i) => {
    const picked = S.manualSelectedIds.has(x.id);
    return `<div class="q-card ${picked ? 'picked-card' : ''}" onclick="toggleManualPick('${x.id}')">
      <div class="qc-top">
        <input type="checkbox" ${picked ? 'checked' : ''} onclick="event.stopPropagation(); toggleManualPick('${x.id}')">
        <span class="badge">${esc(x.type)}</span>
      </div>
      <div class="qc-body"><b>${escWithMath(x.text).slice(0,100)}</b></div>
      <div class="qc-meta">${esc(x.class)} • ${esc(x.subject)}</div>
    </div>`;
  }).join("");
  renderMath(grid);
}

window.toggleManualPick = id => {
  if (S.manualSelectedIds.has(id)) S.manualSelectedIds.delete(id); else S.manualSelectedIds.add(id);
  renderManualCards();
};

if ($("applyManualToPaperBtn")) {
  $("applyManualToPaperBtn").onclick = () => {
    if (!S.manualSelectedIds.size) return msg("প্রশ্ন বেছে নিন।");
    S.paperQuestions = S.questions.filter(x => S.manualSelectedIds.has(x.id)).map(q => ({ ...q, section: q.type }));
    switchPaperSubTab("preview"); renderPaper(); msg("প্রশ্নপত্র তৈরি হয়েছে।");
  };
}

function switchPaperSubTab(tab) {
  document.querySelectorAll("[data-ptab]").forEach(btn => btn.classList.toggle("active", btn.dataset.ptab === tab));
  if (tab === "manual") {
    if ($("paperTab-manual")) $("paperTab-manual").classList.remove("hidden");
    if ($("paperTab-preview")) $("paperTab-preview").classList.add("hidden");
  } else {
    if ($("paperTab-manual")) $("paperTab-manual").classList.add("hidden");
    if ($("paperTab-preview")) $("paperTab-preview").classList.remove("hidden");
    renderPaper();
  }
}
document.querySelectorAll("[data-ptab]").forEach(btn => { btn.onclick = () => switchPaperSubTab(btn.dataset.ptab); });

function buildQuestionBlockHtml(q, idx, serialStyle) {
  const qNumLabel = formatSerialNum(idx + 1, serialStyle);
  const isCq = (q.section === "CQ" || q.type === "CQ");
  return `<div class="qblock">
    <span class="qtitle"><span class="q-serial-num">${qNumLabel}.</span> ${escWithMath(q.text).replace(/\n/g, "<br>")}</span>
    <small class="${isCq ? 'cq-mark-tag' : 'mcq-mark-tag'}">[${formatSerialNum(q.marks || 1, serialStyle)}]</small>
    ${q.options?.length ? `<div class="opts">${q.options.map((o,j) => `<div class="mcq-opt-cell"><b>${getOptLabel(j, serialStyle)}</b> ${escWithMath(o.text)}</div>`).join("")}</div>` : ""}
    ${q.subQuestions?.length ? `<div class="subqs">${q.subQuestions.map((s,sj) => `<div><b>(${esc(s.label)})</b> ${escWithMath(s.text)}</div>`).join("")}</div>` : ""}
  </div>`;
}

function renderPaper() {
  const preview = $("paperPreview");
  if (!preview) return;
  const serialStyle = $("optSerialStyle")?.value || "bn", col = Number($("paperColumns")?.value) || 2;
  const mode = S.paperOutputMode || "question";

  if ($("paperStatsStrip")) {
    $("paperStatsStrip").classList.remove("hidden");
    $("paperStatsStrip").innerHTML = `<span>মোড: <b>${mode === "answer_key" ? "Answer Key" : mode === "with_explanation" ? "With Solution" : "Question Paper"}</b></span><span>মোট: <b>${S.paperQuestions.length}</b></span>`;
  }

  if (mode === "answer_key") {
    preview.innerHTML = `<div class="paperhead"><h2>${esc($("pInstitution")?.value || "Institution")}</h2><h3>উত্তরমালা</h3></div>
      <table style="width:100%;border-collapse:collapse;margin-top:10px;font-size:0.9em">
      ${S.paperQuestions.map((q, i) => `<tr><td style="border:1px solid #ccc;padding:4px">${formatSerialNum(i+1, serialStyle)}</td><td style="border:1px solid #ccc;padding:4px">${q.type === 'MCQ' ? (getOptLabel(q.options.findIndex(o => o.correct), serialStyle)) : 'সৃজনশীল'}</td></tr>`).join("")}
      </table>`;
    return;
  }

  let bodyHtml = "";
  if (mode === "with_explanation") {
    bodyHtml = S.paperQuestions.map((q, i) => {
      let html = buildQuestionBlockHtml(q, i, serialStyle);
      if (q.solution && (q.solution.given || q.solution.finalAnswer || (q.solution.steps && q.solution.steps.length))) {
         html += `<div class="solution-card" style="margin-top:8px; background:#f8fafc; padding:8px; border-radius:6px; font-size:0.9em; border-left:3px solid #3b82f6"><b>সমাধান:</b> `;
         if (q.solution.given) html += `<div>${escWithMath(q.solution.given)}</div>`;
         if (q.solution.steps && q.solution.steps.length) html += `<div>${q.solution.steps.map(s => `<div>${escWithMath(s.text)}</div>`).join("")}</div>`;
         if (q.solution.finalAnswer) html += `<div style="color:green; font-weight:bold">উত্তর: ${escWithMath(q.solution.finalAnswer)}</div>`;
         html += `</div>`;
      }
      return html;
    }).join("");
  } else {
    bodyHtml = S.paperQuestions.map((q, i) => buildQuestionBlockHtml(q, i, serialStyle)).join("");
  }

  preview.innerHTML = `<div class="paperhead"><h2>${esc($("pInstitution")?.value || "Institution Name")}</h2><h3>${esc($("pExam")?.value || "Examination")}</h3></div>
    <div class="paperbody" style="column-count:${col}">${bodyHtml}</div>`;
  renderMath(preview);
}

document.querySelectorAll("[data-paper-mode]").forEach(btn => {
  btn.onclick = () => { S.paperOutputMode = btn.dataset.paperMode; document.querySelectorAll("[data-paper-mode]").forEach(b => b.classList.toggle("active", b === btn)); renderPaper(); };
});
if ($("savePaperPdfBtn")) $("savePaperPdfBtn").onclick = () => window.print();

// SETTINGS
if ($("saveApiBtn")) $("saveApiBtn").onclick = () => { localStorage.setItem("qbp_api", $("apiUrlInput").value.trim()); S.api = $("apiUrlInput").value.trim(); refresh(); };
if ($("generalFontSelect")) $("generalFontSelect").onchange = () => applyGeneralFont($("generalFontSelect").value, $("generalFontSizeSelect").value);
if ($("generalFontSizeSelect")) $("generalFontSizeSelect").onchange = () => applyGeneralFont($("generalFontSelect").value, $("generalFontSizeSelect").value);

// STARTUP
applyAdminState();
applyGeneralFont(S.generalFont, S.generalFontSize);
refresh();
