const $ = id => document.getElementById(id);
const DEFAULT_API_URL = "https://script.google.com/macros/s/AKfycbzxBusp7LFlJZCDE_Ohb7Qgf2ADPyvEZ0Sids8PdEx3i4G4sqRSYy8EAHso9Exswt2htA/exec";

const S = {
  api: (localStorage.getItem("qbp_api") || DEFAULT_API_URL).trim(),
  lang: localStorage.getItem("qbp_lang") || "bn",
  classes: [], subjects: [], chapters: [], topics: [],
  questions: [], boards: [], sources: [], papers: [], uploadLogs: [],
  tab: "classes",
  viewMode: "table",
  selectedIds: new Set(),
  manualPickedIds: new Set(),
  drill: { classId: null, subjectId: null, chapterId: null, type: null },
  pendingBulk: { rows: [], type: "MCQ", isPolyBulk: false, fileName: "" },
  paperMode: "CQ_MCQ",
  paperStage: "choice", // choice | manual | auto | setup
  paperQuestions: [],
  manualBreaks: new Set(),
  paperLogo: "",
  replacingIndex: null,
  mock: { questions: [], answers: {}, secondsLeft: 0, timerId: null }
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

/* Non-blocking Background Dock Controller */
function setBgDock(visible, title = "", pct = 0, subText = "") {
  const dock = $("bgTaskDock");
  if (!dock) return;
  dock.classList.toggle("hidden", !visible);
  if (title) $("bgTaskTitle").textContent = title;
  $("bgTaskFill").style.width = `${Math.max(0, Math.min(100, pct))}%`;
  if (subText) $("bgTaskText").textContent = subText;
}
$("closeBgDockBtn").onclick = () => $("bgTaskDock").classList.add("hidden");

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

function conn(ok, t) {
  $("status").textContent = t;
  $("status").classList.toggle("ok", ok);
  $("sideStatus").textContent = ok ? "সংযুক্ত (Connected)" : "সংযুক্ত নয়";
  $("sideStatus").classList.toggle("ok", ok);
}

async function refresh() {
  if (!S.api) {
    conn(false, "সংযুক্ত নয়");
    return false;
  }
  try {
    const r = await api("bootstrap", {}, { showLoader: S.questions.length === 0 });
    Object.assign(S, r.data);
    renderAll();
    conn(true, "Google Sheets সংযুক্ত");
    $("sideCounts").textContent = `${S.questions.length} প্রশ্ন • ${S.classes.length} শ্রেণি`;
    $("connectMsg").textContent = `সফলভাবে সংযুক্ত (v${r.version || "3.5"})। মোট ${S.questions.length}টি প্রশ্ন লোড হয়েছে।`;
    return true;
  } catch (e) {
    conn(false, "সংযোগ ব্যর্থ");
    $("connectMsg").textContent = e.message;
    msg(e.message);
    return false;
  }
}

function nav(v) {
  document.querySelectorAll(".view").forEach(x => x.classList.remove("active"));
  $("view-" + v).classList.add("active");
  document.querySelectorAll(".nav").forEach(x => x.classList.toggle("active", x.dataset.view === v));
  const titles = {
    dashboard: "ড্যাশবোর্ড",
    entry: "প্রশ্ন যুক্ত ও বাল্ক আপলোড",
    bank: "প্রশ্ন ব্যাংক",
    paper: "প্রশ্নপত্র তৈরি",
    mocktest: "মডেল টেস্ট",
    setup: "একাডেমিক সেটআপ",
    settings: "সেটিংস ও ব্যাকআপ"
  };
  $("crumb").textContent = titles[v] || v;
  $("sidebar").classList.remove("open");
  if (v === "paper") {
    renderPaperSelectors();
    syncPaperStageView();
    syncModeInputs();
  } else if (v === "mocktest") {
    renderMockSelectors();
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
  renderFilters();
  renderBank();
  renderSetup();
  renderUploadLogs();
  renderPaperSelectors();
  renderMockSelectors();
}

/* 1. DASHBOARD KPI & CLEAR CLASS DRILLDOWN */
function renderStats() {
  $("sQuestions").textContent = S.questions.length;
  $("sClasses").textContent = S.classes.length;
  $("sSubjects").textContent = S.subjects.length;
  $("sChapters").textContent = S.chapters.length;
  $("sMCQ").textContent = S.questions.filter(q => q.type === "MCQ").length;
  $("sCQ").textContent = S.questions.filter(q => q.type === "CQ").length;
  $("sSQ").textContent = S.questions.filter(q => q.type === "Short Question").length;
  $("sBroad").textContent = S.questions.filter(q => q.type === "Broad Question").length;
  $("sImage").textContent = S.questions.filter(q => q.type === "Image-based Question" || q.imageUrl).length;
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
      const subCount = S.subjects.filter(s => String(s.classId) === String(c.id) || !s.classId).length;
      const chapCount = S.chapters.filter(ch => String(ch.classId) === String(c.id)).length;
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
          <button class="actionbtn" onclick="openViewQ('${q.id}')">দেখুন</button>
        </div>`).join("")
      : `<div class="empty">এই ক্যাটাগরিতে কোনো প্রশ্ন নেই।</div>`;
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
  const rq = S.questions.slice(-6).reverse();
  $("recentQuestionsList").innerHTML = rq.length
    ? rq.map(q => `<div class="recent-item">
        <div><b>${esc(q.text).slice(0, 95)}</b><small>${esc(q.type)} • ${esc(clsName(q.classId))} • ${esc(subjName(q.subjectId))}</small></div>
        <span class="badge">${q.marks || 1} নম্বর</span>
      </div>`).join("")
    : `<div class="empty">এখনো কোনো প্রশ্ন যুক্ত করা হয়নি।</div>`;

  const rp = S.papers.slice(-6).reverse();
  $("recentPapersList").innerHTML = rp.length
    ? rp.map(p => `<div class="recent-item">
        <div><b>${esc(p.title)}</b><small>${esc(clsName(p.classId))} • ${esc(subjName(p.subjectId))} • পূর্ণমান: ${esc(p.fullMarks || "—")}</small></div>
        <small>${String(p.createdAt || "").slice(0, 10)}</small>
      </div>`).join("")
    : `<div class="empty">এখনো কোনো প্রশ্নপত্র সংরক্ষণ করা হয়নি।</div>`;
}

/* 2. SEPARATE BULK EXCEL TEMPLATES (INCLUDING বহুপদী MCQ) & NON-BLOCKING BACKGROUND UPLOAD */
const TEMPLATES = {
  MCQ: [{ Class: "Class 11", Subject: "Chemistry", Chapter: "Electrochemistry", Topic: "Faraday's Law", Question: "১ ফ্যারাডে সমান কত কুলম্ব?", "Option A": "96500 C", "Option B": "9650 C", "Option C": "965 C", "Option D": "9.65 C", "Correct Answer": "A", Explanation: "1 mole electron = 96500 C", Marks: 1, Difficulty: "Easy", Board: "Dhaka", Year: 2024, Source: "Board Questions", Language: "Bangla", Tags: "faraday" }],
  MCQ_POLY: [{ Class: "Class 11", Subject: "Chemistry", Chapter: "Electrochemistry", Question: "তড়িৎ বিশ্লেষ্যের ক্ষেত্রে—", "Statement i": "এটি দ্রবণে আয়ন উৎপন্ন করে", "Statement ii": "তড়িৎ পরিবহন করে", "Statement iii": "গলিত অবস্থায় পরিবাহী হয়", Footer: "নিচের কোনটি সঠিক?", "Option A": "i ও ii", "Option B": "i ও iii", "Option C": "ii ও iii", "Option D": "i, ii ও iii", "Correct Answer": "D", Marks: 1, Difficulty: "Medium", Board: "Dhaka", Year: 2024, Source: "Board Questions", Language: "Bangla", Tags: "poly" }],
  CQ: [{ Class: "Class 11", Subject: "Chemistry", Chapter: "Electrochemistry", Topic: "Galvanic Cell", "Main Question": "Zn(s) | Zn2+(aq) || Cu2+(aq) | Cu(s) কোষটি লক্ষ্য কর।", "Sub Question A": "তড়িৎদ্বার বিভব কী?", "Sub Question B": "লবণ সেতুর ভূমিকা লেখ।", "Sub Question C": "কোষটির EMF নির্ণয় কর।", "Sub Question D": "বিক্রিয়াটি স্বতঃস্ফূর্ত হবে কি না বিশ্লেষণ কর।", Marks: 10, Difficulty: "Medium", Board: "Chattogram", Year: 2023, Source: "Board Questions", Language: "Bangla", Tags: "galvanic" }],
  "Short Question": [{ Class: "Class 10", Subject: "Physics", Chapter: "Motion", Topic: "Acceleration", Question: "ত্বরণ কাকে বলে? এর একক ও মাত্রা লেখ।", Marks: 2, Difficulty: "Easy", Board: "Rajshahi", Year: 2024, Source: "Board Questions", Language: "Bangla", Tags: "motion" }],
  "Broad Question": [{ Class: "Class 12", Subject: "Chemistry", Chapter: "Organic Chemistry", Topic: "Benzene", Question: "বেনজিনের নাইট্রেশন বিক্রিয়ার কৌশল বর্ণনা কর।", Marks: 5, Difficulty: "Hard", Board: "Sylhet", Year: 2022, Source: "College Questions", Language: "Bangla", Tags: "organic" }],
  "Image-based Question": [{ Class: "Class 11", Subject: "Chemistry", Chapter: "Electrochemistry", Topic: "Electrolysis", Question: "উপরের চিত্রের তড়িৎ বিশ্লেষ্য কোষটির বিক্রিয়া লেখ।", "Image URL": "https://drive.google.com/uc?export=view&id=EXAMPLE", "Image Caption": "চিত্র: তড়িৎ বিশ্লেষ্য কোষ", Marks: 5, Difficulty: "Medium", Board: "Dhaka", Year: 2024, Source: "Own Questions", Language: "Bangla", Tags: "diagram" }]
};

document.querySelectorAll("[data-dl-tpl]").forEach(btn => {
  btn.onclick = () => {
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

    const mapped = raw
      .map(r => {
        let qText = String(r.Question || r.question || r["Main Question"] || r.Main_Question || r.text || "").trim();
        const s1 = String(r["Statement i"] || r["Statement_i"] || r.stmt1 || "").trim();
        const s2 = String(r["Statement ii"] || r["Statement_ii"] || r.stmt2 || "").trim();
        const s3 = String(r["Statement iii"] || r["Statement_iii"] || r.stmt3 || "").trim();
        const footer = String(r.Footer || r.footer || (isPolyBulk ? "নিচের কোনটি সঠিক?" : "")).trim();

        if (s1 || s2 || s3) {
          const polyLines = [
            s1 ? `i. ${s1}` : "",
            s2 ? `ii. ${s2}` : "",
            s3 ? `iii. ${s3}` : "",
            footer
          ].filter(Boolean).join("\n");
          qText = qText ? `${qText}\n${polyLines}` : polyLines;
        }

        const base = {
          type: "MCQ",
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
          const ans = String(r["Correct Answer"] || r.Correct_Answer || r.answer || "").trim().toUpperCase();
          base.options = ["A", "B", "C", "D"]
            .map(ltr => ({ text: String(r["Option " + ltr] || r["Option_" + ltr] || "").trim(), correct: ans === ltr }))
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

function renderBulkPreview() {
  const { rows, type, isPolyBulk, fileName } = S.pendingBulk;
  $("bulkPreviewArea").classList.remove("hidden");
  $("bulkSummaryReport").classList.add("hidden");
  $("bpTitle").textContent = `প্রিভিউ: ${fileName} (${isPolyBulk ? "বহুপদী → MCQ" : type})`;
  $("bpSubtitle").textContent = `মোট ${rows.length}টি সারি পাওয়া গেছে। ব্যাকগ্রাউন্ডে আপলোড শুরু করতে পারেন।`;
  $("bpHead").innerHTML = `<tr><th>#</th><th>Class</th><th>Subject</th><th>Chapter</th><th>Question</th><th>Marks</th><th>Difficulty</th></tr>`;
  $("bpBody").innerHTML = rows.slice(0, 50).map((r, i) => `<tr>
    <td>${i + 1}</td><td>${esc(r.class)}</td><td>${esc(r.subject)}</td><td>${esc(r.chapter)}</td>
    <td>${esc(r.text).slice(0, 120)}</td><td>${esc(r.marks)}</td><td>${esc(r.difficulty)}</td>
  </tr>`).join("");
}

$("cancelBulkBtn").onclick = () => $("bulkPreviewArea").classList.add("hidden");

function buildAdaptiveBatches(rows, baseMeta) {
  const batches = [];
  let current = [];
  const MAX_ENCODED_LEN = 1650;
  for (let i = 0; i < rows.length; i++) {
    const candidate = [...current, rows[i]];
    const testPayload = encodeURIComponent(JSON.stringify({
      action: "bulkImport",
      rows: candidate,
      meta: { ...baseMeta, offset: i, isLastBatch: false }
    }));
    if (current.length > 0 && testPayload.length > MAX_ENCODED_LEN) {
      batches.push(current);
      current = [rows[i]];
    } else {
      current = candidate;
    }
  }
  if (current.length > 0) batches.push(current);
  return batches;
}

async function sendBulkBatchWithRetry(batchRows, meta, maxRetries = 3) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await api("bulkImport", { rows: batchRows, meta }, { showLoader: false, timeoutMs: 45000 });
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) await new Promise(r => setTimeout(r, 700 * attempt));
    }
  }
  throw lastErr;
}

$("confirmBulkBtn").onclick = async () => {
  const { rows, type, fileName } = S.pendingBulk;
  if (!rows.length) return;
  if (!S.api) return msg("Settings থেকে Google Apps Script /exec URL যুক্ত করুন।");

  $("bulkSummaryReport").classList.add("hidden");
  $("confirmBulkBtn").disabled = true;
  $("cancelBulkBtn").disabled = true;

  let imported = 0, failed = 0, duplicates = 0, processedCount = 0;
  const allErrors = [];
  const batches = buildAdaptiveBatches(rows, { fileName, defaultType: type, totalRows: rows.length });

  setBgDock(true, `☁️ আপলোড চলছে: ${fileName}`, 2, `০ / ${rows.length} প্রশ্ন প্রসেস হচ্ছে (অন্য ট্যাব/মেনু ব্যবহার করতে পারেন)`);

  try {
    for (let bIdx = 0; bIdx < batches.length; bIdx++) {
      const batch = batches[bIdx];
      const isLastBatch = bIdx === batches.length - 1;
      const offset = processedCount;
      processedCount += batch.length;

      const pct = Math.min(99, Math.round((processedCount / rows.length) * 100));
      setBgDock(true, `☁️ আপলোড চলছে (${pct}%)`, pct, `${processedCount} / ${rows.length} প্রশ্ন ডাটাবেসে যাচ্ছে...`);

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

/* 3. RICH QUESTION EDITOR */
document.querySelectorAll("[data-open-entry]").forEach(btn => {
  btn.onclick = () => openQ(null, btn.dataset.openEntry);
});
$("newQuestion").onclick = () => openQ(null, "MCQ");

function openQ(item = null, defaultType = "MCQ") {
  const x = item || {};
  const isPolyMode = defaultType === "MCQ_POLY";
  const qType = isPolyMode ? "MCQ" : (x.type || defaultType);
  const subQs = Array.isArray(x.subQuestions) ? x.subQuestions : [];
  const getSub = idx => subQs[idx]?.text || "";

  $("modalTitle").textContent = item
    ? "প্রশ্ন সম্পাদনা করুন (Edit Question)"
    : (isPolyMode ? "নতুন বহুপদী সমাপ্তিসূচক MCQ (i, ii, iii) যুক্ত করুন" : `নতুন ${qType} যুক্ত করুন`);
  $("questionForm").dataset.id = x.id || "";

  const defaultPolyOpts = [
    { text: "i ও ii", correct: true },
    { text: "i ও iii", correct: false },
    { text: "ii ও iii", correct: false },
    { text: "i, ii ও iii", correct: false }
  ];
  const initialOpts = x.options && x.options.length ? x.options : (isPolyMode ? defaultPolyOpts : []);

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
          <input id="poly_footer" value="${isPolyMode ? "নিচের কোনটি সঠিক?" : ""}" placeholder="যেমন: নিচের কোনটি সঠিক?">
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

$("closeModal").onclick = $("cancelModal").onclick = () => $("modal").classList.add("hidden");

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

$("questionForm").onsubmit = async e => {
  e.preventDefault();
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
    if (raw.type === "MCQ" && (p1 || p2 || p3)) {
      finalQuestionText += "\n" + [p1 ? `i. ${p1}` : "", p2 ? `ii. ${p2}` : "", p3 ? `iii. ${p3}` : "", pf].filter(Boolean).join("\n");
    }

    const payload = {
      type: raw.type, classId: raw.classId, subjectId: raw.subjectId, chapterId: raw.chapterId, topicId: raw.topicId,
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

/* 4. QUESTION MANAGEMENT & SMART MULTI-FILTER SEARCH */
function renderFilters() {
  const fill = (el, list, label) => {
    const cur = el.value;
    el.innerHTML = `<option value="">${label}</option>` + list.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
    el.value = cur;
  };
  fill($("fClass"), S.classes, "সব শ্রেণি (Class)");
  fill($("fSubject"), S.subjects, "সব বিষয় (Subject)");
  fill($("fChapter"), S.chapters, "সব অধ্যায় (Chapter)");
  fill($("bulkMoveChapter"), S.chapters, "অধ্যায় পরিবর্তন করুন...");

  const bCur = $("fBoard").value;
  $("fBoard").innerHTML = `<option value="">সব বোর্ড</option>` + S.boards.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join("");
  $("fBoard").value = bCur;
}

function filteredQuestions() {
  const q = $("search").value.toLowerCase().trim();
  const cls = $("fClass").value, sub = $("fSubject").value, chap = $("fChapter").value;
  const type = $("fType").value, src = $("fSource").value, brd = $("fBoard").value;
  const yr = $("fYear").value.trim(), diff = $("fDifficulty").value, lang = $("fLanguage").value;
  const fav = $("fFavOnly").checked;

  return S.questions.filter(x =>
    (!q || [x.text, x.board, x.year, x.tags, clsName(x.classId), subjName(x.subjectId), chapName(x.chapterId)].join(" ").toLowerCase().includes(q)) &&
    (!cls || String(x.classId) === String(cls)) &&
    (!sub || String(x.subjectId) === String(sub)) &&
    (!chap || String(x.chapterId) === String(chap)) &&
    (!type || x.type === type) &&
    (!src || x.sourceType === src) &&
    (!brd || String(x.board).toLowerCase() === brd.toLowerCase()) &&
    (!yr || String(x.year) === yr) &&
    (!diff || x.difficulty === diff) &&
    (!lang || x.language === lang) &&
    (!fav || x.favourite)
  );
}

["search", "fClass", "fSubject", "fChapter", "fType", "fSource", "fBoard", "fYear", "fDifficulty", "fLanguage", "fFavOnly"].forEach(id => {
  $(id).addEventListener(id === "search" || id === "fYear" ? "input" : "change", renderBank);
});

$("resetFiltersBtn").onclick = () => {
  ["search", "fClass", "fSubject", "fChapter", "fType", "fSource", "fBoard", "fYear", "fDifficulty", "fLanguage"].forEach(id => ($(id).value = ""));
  $("fFavOnly").checked = false;
  renderBank();
};

$("viewTableBtn").onclick = () => { S.viewMode = "table"; $("viewTableBtn").classList.add("active"); $("viewCardBtn").classList.remove("active"); renderBank(); };
$("viewCardBtn").onclick = () => { S.viewMode = "card"; $("viewCardBtn").classList.add("active"); $("viewTableBtn").classList.remove("active"); renderBank(); };

function renderBank() {
  const rows = filteredQuestions();
  $("questionCount").textContent = `${rows.length} টি প্রশ্ন পাওয়া গেছে`;
  $("bankEmpty").classList.toggle("hidden", rows.length > 0);
  updateBulkBar();

  $("tableViewWrap").classList.toggle("hidden", S.viewMode !== "table");
  $("cardViewWrap").classList.toggle("hidden", S.viewMode !== "card");

  if (S.viewMode === "table") {
    $("questionRows").innerHTML = rows.map(x => `<tr>
      <td><input type="checkbox" class="row-chk" value="${x.id}" ${S.selectedIds.has(String(x.id)) ? "checked" : ""}></td>
      <td><b>${esc(x.text).slice(0, 150)}</b>${x.imageUrl ? " 🖼️" : ""}<br><small style="color:#64748b">${esc(x.tags || "")}</small></td>
      <td><span class="badge">${esc(x.type)}</span><br><small>${x.marks || 1} নম্বর</small></td>
      <td><b>${esc(clsName(x.classId))}</b> • ${esc(subjName(x.subjectId))}<br><small>${esc(chapName(x.chapterId))}</small></td>
      <td>${esc(x.sourceType || "Own")}<br><small>${esc(x.board || "—")} ${x.year ? `(${esc(x.year)})` : ""}</small></td>
      <td>${esc(x.difficulty || "Medium")}</td>
      <td>
        <button class="actionbtn ${x.favourite ? "fav-on" : ""}" onclick="toggleFav('${x.id}')" title="Favourite">★</button>
        <button class="actionbtn" onclick="openViewQ('${x.id}')" title="View">👁️</button>
        <button class="actionbtn" onclick="editQ('${x.id}')" title="Edit">✏️</button>
        <button class="actionbtn" onclick="dupQ('${x.id}')" title="Duplicate">📋</button>
        <button class="actionbtn" onclick="addSingleToPaper('${x.id}')" title="Select for Paper">+📄</button>
        <button class="actionbtn" onclick="delQ('${x.id}')" title="Delete">🗑️</button>
      </td>
    </tr>`).join("");
    renderMath($("questionRows"));
  } else {
    $("cardViewWrap").innerHTML = rows.map(x => `<div class="q-card">
      <div class="qc-top">
        <label><input type="checkbox" class="row-chk" value="${x.id}" ${S.selectedIds.has(String(x.id)) ? "checked" : ""}> <span class="badge">${esc(x.type)}</span></label>
        <span>${x.marks || 1} নম্বর • ${esc(x.difficulty || "Medium")}</span>
      </div>
      <div class="qc-body">${esc(x.text)}</div>
      <div class="qc-meta">${esc(clsName(x.classId))} › ${esc(subjName(x.subjectId))} › ${esc(chapName(x.chapterId))}</div>
      <div class="qc-actions">
        <button class="actionbtn ${x.favourite ? "fav-on" : ""}" onclick="toggleFav('${x.id}')">★ প্রিয়</button>
        <button class="actionbtn" onclick="openViewQ('${x.id}')">দেখুন</button>
        <button class="actionbtn" onclick="editQ('${x.id}')">এডিট</button>
        <button class="actionbtn" onclick="addSingleToPaper('${x.id}')">+ প্রশ্নপত্র</button>
        <button class="actionbtn" onclick="delQ('${x.id}')">ডিলিট</button>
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
    <p><b>শ্রেণি:</b> ${esc(clsName(q.classId))} | <b>বিষয়:</b> ${esc(subjName(q.subjectId))} | <b>অধ্যায়:</b> ${esc(chapName(q.chapterId))}</p>
    <hr>
    <div style="font-size:15px;line-height:1.7">${esc(q.text).replace(/\n/g, "<br>")}</div>
    ${q.imageUrl ? `<img src="${esc(q.imageUrl)}" style="max-width:100%;margin:10px 0;border-radius:8px">` : ""}
    ${q.options?.length ? `<ul>${q.options.map((o, i) => `<li><b>${String.fromCharCode(65 + i)}.</b> ${esc(o.text)} ${o.correct ? "✅" : ""}</li>`).join("")}</ul>` : ""}
    ${q.subQuestions?.length ? `<ul>${q.subQuestions.map(s => `<li><b>(${esc(s.label)})</b> ${esc(s.text)}</li>`).join("")}</ul>` : ""}
  `;
  $("viewQModal").classList.remove("hidden");
  renderMath($("viewQBody"));
};
$("closeViewQ").onclick = () => $("viewQModal").classList.add("hidden");

window.editQ = id => openQ(S.questions.find(x => String(x.id) === String(id)));
window.dupQ = async id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  const copy = { ...q, text: q.text + " (Copy)" };
  delete copy.id;
  await api("saveQuestion", { id: "", data: copy });
  await refresh();
  msg("প্রশ্নটি ডুপ্লিকেট করা হয়েছে।");
};
window.toggleFav = async id => {
  await api("toggleFavourite", { id });
  await refresh();
};
window.delQ = async id => {
  if (!confirm("আপনি কি নিশ্চিতভাবে এই প্রশ্নটি ডিলিট করতে চান?")) return;
  await api("deleteQuestion", { id });
  await refresh();
  msg("প্রশ্নটি ডিলিট হয়েছে।");
};
window.addSingleToPaper = id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  S.manualPickedIds.add(String(q.id));
  if (!S.paperQuestions.some(x => String(x.id) === String(id))) {
    S.paperQuestions.push({ ...q, section: q.type });
    updateManualSelectionCounters();
    msg("প্রশ্নটি প্রশ্নপত্রে যুক্ত হয়েছে।");
  } else {
    msg("এই প্রশ্নটি ইতোমধ্যে প্রশ্নপত্রে আছে।");
  }
};

$("applyBulkEditBtn").onclick = async () => {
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

$("bulkDeleteBtn").onclick = async () => {
  const ids = [...S.selectedIds];
  if (!confirm(`আপনি কি নিশ্চিতভাবে ${ids.length}টি প্রশ্ন ডিলিট করতে চান?`)) return;
  await api("bulkDeleteQuestions", { ids });
  S.selectedIds.clear();
  await refresh();
  msg("নির্বাচিত প্রশ্নগুলো ডিলিট হয়েছে।");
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
    Type: x.type, Question: x.text, Marks: x.marks, Difficulty: x.difficulty, Source: x.sourceType, Board: x.board, Year: x.year
  }));
  const ws = XLSX.utils.json_to_sheet(data), wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Questions");
  XLSX.writeFile(wb, "QuestionBankPro_Filtered_Export.xlsx");
};

/* 5. SMART PAPER GENERATOR (CHOICE FIRST -> MANUAL PICKER OR AUTO -> SETUP & EXPORT) */
function syncPaperStageView() {
  $("paperEntryChoiceCard").classList.toggle("hidden", S.paperStage !== "choice");
  $("manualSelectorSection").classList.toggle("hidden", S.paperStage !== "manual");
  $("autoConfigSection").classList.toggle("hidden", S.paperStage !== "auto");
  $("paperSetupWorkspace").classList.toggle("hidden", S.paperStage !== "setup");
  updateManualSelectionCounters();
}

$("chooseManualBtn").onclick = () => {
  S.paperStage = "manual";
  syncPaperStageView();
  renderManualSelector();
};

$("chooseAutoBtn").onclick = () => {
  S.paperStage = "auto";
  syncPaperStageView();
  syncModeInputs();
};

$("backToChoiceFromManual").onclick = $("backToChoiceFromAuto").onclick = $("backToChoiceFromSetup").onclick = () => {
  S.paperStage = "choice";
  syncPaperStageView();
};

document.querySelectorAll("[data-toggle-wiz]").forEach(h => {
  h.onclick = () => h.parentElement.classList.toggle("collapsed");
});

function syncModeInputs() {
  const m = S.paperMode;
  $("mcqCountGroup").classList.toggle("hidden", m === "CQ");
  $("mcqCognitiveBox").classList.toggle("hidden", m === "CQ");
  $("cqCountGroup").classList.toggle("hidden", m === "MCQ");
  $("mixedSplitMode").parentElement.classList.toggle("hidden", m !== "CQ_MCQ");

  const hints = {
    MCQ: "শুধু MCQ মোড: জ্ঞানমূলক/অনুধাবনমূলক/প্রয়োগমূলক % এবং বহুপদী হার অনুযায়ী MCQ নির্বাচন হবে।",
    CQ: "শুধু CQ মোড: নির্বাচিত বিষয়/অধ্যায় থেকে কেবল সৃজনশীল (CQ) প্রশ্ন দিয়ে প্রশ্নপত্র তৈরি হবে।",
    CQ_MCQ: "মিক্সড (CQ + MCQ) মোড: পেজের প্রথম অংশে MCQ এবং পরের অংশে CQ সাজানো হবে; প্রশ্ন বেশি হলে স্বয়ংক্রিয়ভাবে পরের পেজে যাবে।"
  };
  $("paperModeHint").textContent = hints[m] || hints.CQ_MCQ;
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
  fill($("mSubject"), S.subjects, "বিষয় নির্বাচন করুন");
  fill($("mChapter"), S.chapters, "সব অধ্যায়");

  const boardOpts = `<option value="">সব বোর্ড</option>` + S.boards.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join("");
  $("pBoard").innerHTML = boardOpts;
  $("mBoard").innerHTML = boardOpts;
  $("pfBoard").innerHTML = boardOpts;
}

/* Manual Selector Logic */
function updateManualChapterOptions() {
  const subId = $("mSubject").value;
  const clsId = $("mClass").value;
  const chaps = S.chapters.filter(c =>
    (!subId || String(c.subjectId) === String(subId)) &&
    (!clsId || !c.classId || String(c.classId) === String(clsId))
  );
  const cur = $("mChapter").value;
  $("mChapter").innerHTML = `<option value="">সব অধ্যায় (${chaps.length})</option>` + chaps.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  if (chaps.some(c => String(c.id) === String(cur))) $("mChapter").value = cur;
}

function renderManualSelector() {
  updateManualChapterOptions();
  const cls = $("mClass").value;
  const sub = $("mSubject").value;
  const chap = $("mChapter").value;
  const type = $("mType").value;
  const brd = $("mBoard").value;
  const yr = $("mYear").value.trim();
  const diff = $("mDifficulty").value;
  const tagTerm = $("mTagSearch").value.toLowerCase().trim();

  const list = S.questions.filter(q =>
    (!cls || String(q.classId) === String(cls)) &&
    (!sub || String(q.subjectId) === String(sub)) &&
    (!chap || String(q.chapterId) === String(chap)) &&
    (!type || q.type === type) &&
    (!brd || String(q.board || "").toLowerCase() === brd.toLowerCase()) &&
    (!yr || String(q.year || "") === yr) &&
    (!diff || q.difficulty === diff) &&
    (!tagTerm || [q.text, q.tags, q.board, q.year, chapName(q.chapterId)].join(" ").toLowerCase().includes(tagTerm))
  );

  $("manualEmpty").classList.toggle("hidden", list.length > 0);
  $("manualCardsContainer").innerHTML = list.map((q, idx) => {
    const isChecked = S.manualPickedIds.has(String(q.id));
    return `
      <label class="pick-q-card ${isChecked ? "checked" : ""}">
        <input type="checkbox" class="manual-pick-chk" value="${q.id}" ${isChecked ? "checked" : ""}>
        <div style="flex:1">
          <div class="rowbetween" style="margin-bottom:4px">
            <span><b>${idx + 1}. <span class="badge">${esc(q.type)}</span></b> • <small>${esc(chapName(q.chapterId))}</small></span>
            <small><b>${q.marks || 1} নম্বর</b> • ${esc(q.difficulty || "Medium")} ${q.board ? `• ${esc(q.board)}` : ""} ${q.year ? `(${esc(q.year)})` : ""}</small>
          </div>
          <div style="font-size:14px">${esc(q.text).replace(/\n/g, "<br>")}</div>
          ${q.tags ? `<small style="color:#1d4ed8">ট্যাগ: ${esc(q.tags)}</small>` : ""}
        </div>
      </label>
    `;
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
  if ($("manualSelectionSummary")) {
    $("manualSelectionSummary").textContent = `এখন পর্যন্ত ${cnt}টি প্রশ্ন সিলেক্ট করা হয়েছে। পছন্দমতো টিক দিয়ে "প্রশ্ন সেটআপ করুন" বাটনে চাপুন।`;
  }
}

["mClass", "mSubject", "mChapter", "mType", "mBoard", "mYear", "mDifficulty", "mTagSearch"].forEach(id => {
  $(id).addEventListener(id === "mYear" || id === "mTagSearch" ? "input" : "change", renderManualSelector);
});

function goToPaperSetupWithPicked() {
  if (!S.manualPickedIds.size) return msg("অনুগ্রহ করে অন্তত ১টি প্রশ্ন সিলেক্ট করুন।");
  const picked = [...S.manualPickedIds]
    .map(id => S.questions.find(q => String(q.id) === String(id)))
    .filter(Boolean)
    .map(q => ({ ...q, section: q.type }));

  S.paperQuestions = picked;
  S.manualBreaks.clear();
  if (picked[0]?.classId) $("pClass").value = picked[0].classId;
  if (picked[0]?.subjectId) $("pSubject").value = picked[0].subjectId;
  S.paperStage = "setup";
  syncPaperStageView();
  renderPaper();
  renderSetupRightFilterList();
}

$("proceedToSetupBtn").onclick = goToPaperSetupWithPicked;
$("proceedToSetupBtnBottom").onclick = goToPaperSetupWithPicked;

/* Right-side Filter & Tag Drawer inside Setup Workspace */
function renderSetupRightFilterList() {
  const term = ($("pfSearch")?.value || "").toLowerCase().trim();
  const brd = $("pfBoard")?.value || "";
  const yr = ($("pfYear")?.value || "").trim();
  const diff = $("pfDifficulty")?.value || "";
  const type = $("pfType")?.value || "";

  const matches = S.questions.filter(q =>
    (!term || [q.text, q.tags, q.board, q.year, chapName(q.chapterId)].join(" ").toLowerCase().includes(term)) &&
    (!brd || String(q.board || "").toLowerCase() === brd.toLowerCase()) &&
    (!yr || String(q.year || "") === yr) &&
    (!diff || q.difficulty === diff) &&
    (!type || q.type === type)
  ).slice(0, 30);

  $("pfResultsList").innerHTML = matches.length
    ? matches.map(q => `
      <div class="recent-item">
        <div>
          <b>[${esc(q.type)}] ${esc(q.text).slice(0, 110)}</b>
          <small>${esc(chapName(q.chapterId))} • ${q.board ? esc(q.board) : "—"} ${q.year ? `(${esc(q.year)})` : ""} • ${esc(q.difficulty || "Medium")} ${q.tags ? `• #${esc(q.tags)}` : ""}</small>
        </div>
        <button type="button" class="actionbtn primary" onclick="addFilteredQuestionToSetup('${q.id}')">+ যোগ</button>
      </div>
    `).join("")
    : `<div class="empty">ফিল্টার অনুযায়ী প্রশ্ন পাওয়া যায়নি।</div>`;
}

["pfSearch", "pfBoard", "pfYear", "pfDifficulty", "pfType"].forEach(id => {
  if ($(id)) $(id).addEventListener(id === "pfSearch" || id === "pfYear" ? "input" : "change", renderSetupRightFilterList);
});

window.addFilteredQuestionToSetup = id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  S.paperQuestions.push({ ...q, section: q.type });
  S.manualPickedIds.add(String(q.id));
  renderPaper();
  msg("প্রশ্নটি প্রশ্নপত্রে যুক্ত হয়েছে।");
};

function addChapterRule(chapterId = "", pct = 25) {
  const row = document.createElement("div");
  row.className = "rule";
  const subId = $("pSubject").value;
  const chaps = S.chapters.filter(c => !subId || String(c.subjectId) === String(subId));
  row.innerHTML = `<select class="rule-chapter"><option value="">অধ্যায় নির্বাচন</option>${chaps.map(c => `<option value="${c.id}" ${String(c.id) === String(chapterId) ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>
    <input class="rule-pct" type="number" min="0" max="100" value="${pct}" placeholder="%">
    <button type="button">×</button>`;
  row.querySelector("button").onclick = () => row.remove();
  $("chapterRules").appendChild(row);
}
$("addChapterRule").onclick = () => addChapterRule();

$("paperLogoInput").onchange = async e => {
  const f = e.target.files[0];
  if (f) {
    S.paperLogo = await fileData(f);
    if (S.paperQuestions.length) renderPaper();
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
        shuffle(polyPool.filter(q => String(q.chapterId) === String(rule.id) && !usedIds.has(String(q.id))))
          .slice(0, cPoly)
          .forEach(q => { usedIds.add(String(q.id)); picked.push({ ...q, section: "MCQ" }); });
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
        shuffle(chapAvail.filter(q => getCognitiveTier(q) === ct.key && !usedIds.has(String(q.id))))
          .slice(0, subQuota)
          .forEach(q => { usedIds.add(String(q.id)); normalPicked.push({ ...q, section: "MCQ" }); });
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
      shuffle(nonPolyPool.filter(q => getCognitiveTier(q) === ct.key && !usedIds.has(String(q.id))))
        .slice(0, ct.count)
        .forEach(q => { usedIds.add(String(q.id)); normalPicked.push({ ...q, section: "MCQ" }); });
    });
  }

  if (normalPicked.length < targetNormal) {
    shuffle(nonPolyPool.filter(q => !usedIds.has(String(q.id))))
      .slice(0, targetNormal - normalPicked.length)
      .forEach(q => { usedIds.add(String(q.id)); normalPicked.push({ ...q, section: "MCQ" }); });
  }

  picked.push(...normalPicked.slice(0, targetNormal));

  if (picked.length < neededCount) {
    shuffle(allMcq.filter(q => !usedIds.has(String(q.id))))
      .slice(0, neededCount - picked.length)
      .forEach(q => { usedIds.add(String(q.id)); picked.push({ ...q, section: "MCQ" }); });
  }

  if (picked.length < neededCount) warnings.push(`⚠️ MCQ: প্রয়োজন ${neededCount}টি, ডাটাবেসে পাওয়া গেছে ${picked.length}টি।`);
  return picked.slice(0, neededCount);
}

function pickCqWithPriority(pool, neededCount, rules, rSum, usedIds, warnings) {
  if (neededCount <= 0) return [];
  const byType = pool.filter(q => q.type === "CQ" && !usedIds.has(String(q.id)));
  const picked = [];

  if (rules.length) {
    rules.forEach(rule => {
      const portion = rSum ? rule.pct / rSum : 1 / rules.length;
      const chapCount = Math.max(0, Math.round(neededCount * portion));
      shuffle(byType.filter(q => String(q.chapterId) === String(rule.id) && !usedIds.has(String(q.id))))
        .slice(0, chapCount)
        .forEach(q => { usedIds.add(String(q.id)); picked.push({ ...q, section: "CQ" }); });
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

$("generate").onclick = () => {
  const subjectId = $("pSubject").value;
  const classId = $("pClass").value;
  if (!subjectId) return msg("অনুগ্রহ করে বিষয় (Subject) নির্বাচন করুন।");

  const mcqTarget = S.paperMode === "CQ" ? 0 : (Number($("pMcqTarget").value) || 0);
  const cqTarget = S.paperMode === "MCQ" ? 0 : (Number($("pCqTarget").value) || 0);

  if (mcqTarget <= 0 && cqTarget <= 0) return msg("অনুগ্রহ করে অন্তত ১টি MCQ বা CQ সংখ্যা দিন।");

  const kPct = Number($("knowledgePct").value) || 0;
  const cPct = Number($("comprehensionPct").value) || 0;
  const aPct = Number($("applicationPct").value) || 0;
  const cogSum = kPct + cPct + aPct || 100;
  const cogShares = { k: kPct / cogSum, c: cPct / cogSum, a: aPct / cogSum };

  const polyPct = Number($("polyMcqPct").value) || 0;
  const polyCountInput = Number($("polyMcqCount").value) || 0;
  const polyNeeded = polyPct > 0 ? Math.round((mcqTarget * polyPct) / 100) : polyCountInput;

  const rules = [...document.querySelectorAll(".rule")]
    .map(r => ({ id: r.querySelector(".rule-chapter").value, pct: Number(r.querySelector(".rule-pct").value) || 0 }))
    .filter(x => x.id);
  const rSum = rules.reduce((a, b) => a + b.pct, 0);

  const pool = S.questions.filter(q =>
    String(q.subjectId) === String(subjectId) &&
    (!classId || !q.classId || String(q.classId) === String(classId)) &&
    (!$("pSource").value || q.sourceType === $("pSource").value) &&
    (!$("pBoard").value || String(q.board).toLowerCase() === $("pBoard").value.toLowerCase())
  );

  const warnings = [];
  const usedIds = new Set();
  const pickedMcq = pickMcqWithPriority(pool, mcqTarget, rules, rSum, cogShares, polyNeeded, usedIds, warnings);
  const pickedCq = pickCqWithPriority(pool, cqTarget, rules, rSum, usedIds, warnings);

  $("selectionWarnings").classList.toggle("hidden", warnings.length === 0);
  $("selectionWarnings").innerHTML = warnings.join("<br>");

  S.manualBreaks.clear();
  S.paperQuestions = [...pickedMcq, ...pickedCq];
  S.paperStage = "setup";
  syncPaperStageView();
  renderPaper();
  renderSetupRightFilterList();
  msg(`মোট ${S.paperQuestions.length}টি প্রশ্ন নিয়ে প্রশ্নপত্র তৈরি হয়েছে।`);
};

function getColumnRuleCss() {
  const baseStyle = $("colLineStyle").value;
  if (baseStyle === "none") return "none";
  const width = $("colLineWidth").value || "1px";
  return baseStyle.replace(/^\d+(\.\d+)?px/, width);
}

function buildQuestionBlockHtml(q, idx, serialStyle, optLayoutMode) {
  const qNumLabel = formatSerialNum(idx + 1, serialStyle);
  const formattedText = esc(q.text).replace(/\n/g, "<br>");
  const optsClass = optLayoutMode === "stacked" ? "opts stacked" : "opts";

  return `
    <div class="qblock" draggable="true" data-pidx="${idx}">
      <span class="qtools">
        <button type="button" onclick="toggleManualBreak(${idx})" title="এই প্রশ্নের আগে নতুন পেজ শুরু করুন">📄+</button>
        <button type="button" onclick="translateSinglePaperQ(${idx})" title="অনুবাদ (BN ↔ EN)">🌐</button>
        <button type="button" onclick="replacePaperQ(${idx})" title="একই চ্যাপ্টারের প্রশ্ন থেকে বদলান">🔄</button>
        <button type="button" onclick="removePaperQ(${idx})" title="Remove">✕</button>
      </span>
      <span class="qtitle"><b>${qNumLabel}.</b> <span contenteditable="true" onblur="syncEditedQText(${idx}, this)">${formattedText}</span></span> <small>[${formatSerialNum(q.marks || 1, serialStyle)}]</small>
      ${q.imageUrl ? `<img src="${esc(q.imageUrl)}" style="width:${q.imageWidth || "100%"};margin:6px auto;display:block">` : ""}
      ${q.options?.length ? `<div class="${optsClass}">${q.options.map((o, j) => `<div><b>${getOptLabel(j, serialStyle)}</b> <span contenteditable="true" onblur="syncEditedOptText(${idx}, ${j}, this)">${esc(o.text)}</span></div>`).join("")}</div>` : ""}
      ${q.subQuestions?.length ? `<div class="subqs">${q.subQuestions.map((s, sj) => `<div><b>(${esc(s.label)})</b> <span contenteditable="true" onblur="syncEditedSubQText(${idx}, ${sj}, this)">${esc(s.text)}</span> [${formatSerialNum(s.marks, serialStyle)}]</div>`).join("")}</div>` : ""}
    </div>
  `;
}

function renderPaper() {
  const preview = $("paperPreview");
  const size = $("paperSize").value.toLowerCase();
  const orient = $("paperOrientation").value;
  const fontFamily = $("paperFont").value;
  const serialStyle = $("optSerialStyle").value;
  const optLayoutMode = $("optLayoutMode").value;
  const col = Number($("paperColumns").value) || 2;
  const align = $("paperAlign").value;
  const fontSize = $("paperFontSize").value;
  const colRule = getColumnRuleCss();
  const autoBreakEvery = Number($("autoPageBreakAfter").value) || 0;
  const mixedSplitMode = $("mixedSplitMode").value;

  preview.className = `paperpreview ${size} ${orient}`;
  preview.style.fontFamily = fontFamily;

  const totalSelectedMarks = S.paperQuestions.reduce((acc, q) => acc + (Number(q.marks) || 1), 0);
  const mcqCount = S.paperQuestions.filter(q => q.section === "MCQ" || q.type === "MCQ").length;
  const cqCount = S.paperQuestions.filter(q => q.section === "CQ" || q.type === "CQ").length;

  $("paperStatsStrip").classList.remove("hidden");
  $("paperStatsStrip").innerHTML = `
    <span>মোট প্রশ্ন: <b>${S.paperQuestions.length}টি</b> (MCQ: ${mcqCount}, CQ: ${cqCount})</span>
    <span>মোট নম্বর: <b>${totalSelectedMarks}</b></span>
    <span>কলাম: <b>${col}</b> • অপশন: <b>${optLayoutMode === "stacked" ? "নিচে নিচে" : "পাশাপাশি"}</b></span>
  `;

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
      <h2 contenteditable="true" id="editableInst">${esc($("pInstitution").value || "Institution Name")}</h2>
      <h3 contenteditable="true" id="editableExam">${esc($("pExam").value || "Examination")} — ${esc($("pExamYear").value || "")}</h3>
      <div class="paper-meta-row" contenteditable="true" id="editableMeta">
        <span>শ্রেণি: ${esc(clsName($("pClass").value))}</span>
        <span>বিষয়: ${esc(subjName($("pSubject").value))}</span>
        <span>সময়: ${esc($("pTime").value)}</span>
        <span>পূর্ণমান: ${esc($("pMarks").value)}</span>
      </div>
      <div class="paper-inst" contenteditable="true" id="editableInstNote">${esc($("pInstructions").value)}</div>
    </div>
    ${bodyHtml}
  `;

  renderMath(preview);
  enablePaperDragDrop();
}

window.toggleManualBreak = idx => {
  if (S.manualBreaks.has(idx)) S.manualBreaks.delete(idx);
  else S.manualBreaks.add(idx);
  renderPaper();
  msg("পেজ ব্রেক আপডেট হয়েছে।");
};

$("insertPageBreakBtn").onclick = () => {
  if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
  const mid = Math.max(1, Math.floor(S.paperQuestions.length / 2));
  window.toggleManualBreak(mid);
};

window.syncEditedQText = (idx, el) => {
  if (S.paperQuestions[idx]) S.paperQuestions[idx].text = el.innerText.trim();
};
window.syncEditedOptText = (qIdx, optIdx, el) => {
  if (S.paperQuestions[qIdx]?.options?.[optIdx]) S.paperQuestions[qIdx].options[optIdx].text = el.innerText.trim();
};
window.syncEditedSubQText = (qIdx, subIdx, el) => {
  if (S.paperQuestions[qIdx]?.subQuestions?.[subIdx]) S.paperQuestions[qIdx].subQuestions[subIdx].text = el.innerText.trim();
};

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
    String(q.subjectId) === String(cur.subjectId) &&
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

$("closeReplaceModal").onclick = () => $("replaceModal").classList.add("hidden");

/* FREE TRANSLATION ENGINE (BANGLA <-> ENGLISH) */
async function translateTextFree(text, targetLang = "en") {
  const clean = String(text || "").trim();
  if (!clean) return clean;
  const sl = targetLang === "en" ? "bn" : "en";
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${sl}&tl=${targetLang}&dt=t&q=${encodeURIComponent(clean)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("অনুবাদ সার্ভারে সংযোগ ব্যর্থ হয়েছে।");
  const data = await res.json();
  return (data[0] || []).map(item => item[0]).join("");
}

window.translateSinglePaperQ = async idx => {
  const q = S.paperQuestions[idx];
  if (!q) return;
  const hasBengali = /[\u0980-\u09FF]/.test(q.text);
  const targetLang = hasBengali ? "en" : "bn";
  setBgDock(true, "🌐 প্রশ্ন অনুবাদ হচ্ছে...", 50, "অপেক্ষা করুন...");
  try {
    q.text = await translateTextFree(q.text, targetLang);
    if (Array.isArray(q.options)) {
      for (const opt of q.options) opt.text = await translateTextFree(opt.text, targetLang);
    }
    if (Array.isArray(q.subQuestions)) {
      for (const sq of q.subQuestions) sq.text = await translateTextFree(sq.text, targetLang);
    }
    $("optSerialStyle").value = targetLang === "en" ? "en_lower" : "bn";
    renderPaper();
    setBgDock(false);
    msg(targetLang === "en" ? "প্রশ্নটি ইংরেজিতে অনূদিত হয়েছে।" : "প্রশ্নটি বাংলায় অনূদিত হয়েছে।");
  } catch (err) {
    setBgDock(false);
    msg(err.message);
  }
};

$("translateAllBtn").onclick = async () => {
  if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
  const sampleText = S.paperQuestions.map(q => q.text).join(" ");
  const hasBengali = /[\u0980-\u09FF]/.test(sampleText);
  const targetLang = hasBengali ? "en" : "bn";
  setBgDock(true, "🌐 সম্পূর্ণ প্রশ্নপত্র অনুবাদ হচ্ছে...", 5, `০ / ${S.paperQuestions.length} প্রশ্ন`);
  try {
    for (let i = 0; i < S.paperQuestions.length; i++) {
      const pct = Math.round(((i + 1) / S.paperQuestions.length) * 100);
      setBgDock(true, `🌐 অনুবাদ চলছে (${pct}%)`, pct, `${i + 1} / ${S.paperQuestions.length} প্রশ্ন`);
      const q = S.paperQuestions[i];
      q.text = await translateTextFree(q.text, targetLang);
      if (Array.isArray(q.options)) {
        for (const opt of q.options) opt.text = await translateTextFree(opt.text, targetLang);
      }
      if (Array.isArray(q.subQuestions)) {
        for (const sq of q.subQuestions) sq.text = await translateTextFree(sq.text, targetLang);
      }
    }
    $("optSerialStyle").value = targetLang === "en" ? "en_lower" : "bn";
    renderPaper();
    setBgDock(false);
    msg(targetLang === "en" ? "সম্পূর্ণ প্রশ্নপত্র ইংরেজিতে অনূদিত হয়েছে!" : "সম্পূর্ণ প্রশ্নপত্র বাংলায় অনূদিত হয়েছে!");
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

["paperFont", "optLayoutMode", "optSerialStyle", "paperColumns", "colLineStyle", "colLineWidth", "paperSize", "paperOrientation", "paperAlign", "paperFontSize", "autoPageBreakAfter", "mixedSplitMode", "pInstitution", "pExam", "pExamYear", "pTime", "pMarks", "pInstructions"].forEach(id => {
  $(id).addEventListener(id.startsWith("p") && !id.startsWith("paper") ? "input" : "change", () => {
    if (S.paperQuestions.length) renderPaper();
  });
});

$("clearPaperBtn").onclick = () => {
  S.paperQuestions = [];
  S.manualPickedIds.clear();
  S.manualBreaks.clear();
  updateManualSelectionCounters();
  $("paperPreview").innerHTML = `<div class="placeholder"><div>📄</div><b>প্রশ্নপত্র রিসেট করা হয়েছে</b></div>`;
};
$("printPaper").onclick = () => { if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।"); window.print(); };

/* CLEAN BANGLA-SAFE DOCX EXPORT (AVOIDS BROKEN GLYPH STACKING) */
$("downloadDocxBtn").onclick = () => {
  if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
  const serialStyle = $("optSerialStyle").value;
  const col = Number($("paperColumns").value) || 2;
  const fontSize = $("paperFontSize").value || "12";
  const pageSize = $("paperSize").value;
  const isLegal = pageSize === "Legal";
  const pageW = isLegal ? "8.5in" : "210mm";
  const pageH = isLegal ? "14in" : "297mm";
  const showLine = $("colLineStyle").value !== "none" ? "true" : "false";

  const inst = $("editableInst")?.innerText.trim() || $("pInstitution").value;
  const exam = $("editableExam")?.innerText.trim() || `${$("pExam").value} — ${$("pExamYear").value}`;
  const note = $("editableInstNote")?.innerText.trim() || $("pInstructions").value;

  const questionsDocxHtml = S.paperQuestions.map((q, idx) => {
    const num = formatSerialNum(idx + 1, serialStyle);
    const qLines = esc(q.text).replace(/\n/g, "<br>");
    const optsHtml = Array.isArray(q.options) && q.options.length
      ? `<div style="margin-top:4pt;margin-left:14pt;">${q.options.map((o, j) =>
          `<div style="margin-bottom:2pt;font-family:'Kalpurush','Hind Siliguri',sans-serif;"><b>${esc(getOptLabel(j, serialStyle))}</b> ${esc(o.text)}</div>`
        ).join("")}</div>`
      : "";
    const subHtml = Array.isArray(q.subQuestions) && q.subQuestions.length
      ? `<div style="margin-top:4pt;margin-left:14pt;">${q.subQuestions.map(s =>
          `<div style="margin-bottom:2pt;font-family:'Kalpurush','Hind Siliguri',sans-serif;"><b>(${esc(s.label)})</b> ${esc(s.text)} [${formatSerialNum(s.marks, serialStyle)}]</div>`
        ).join("")}</div>`
      : "";
    const brk = S.manualBreaks.has(idx) ? `<br clear="all" style="page-break-before:always;mso-break-before:page">` : "";

    return `${brk}<div style="margin-bottom:9pt;font-family:'Kalpurush','Hind Siliguri',sans-serif;line-height:1.45;">
      <div><b>${esc(num)}.</b> ${qLines} <b>[${formatSerialNum(q.marks || 1, serialStyle)}]</b></div>
      ${optsHtml}${subHtml}
    </div>`;
  }).join("");

  const wordHtml = `
    <html xmlns:o='urn:schemas-microsoft-com:office:office'
          xmlns:w='urn:schemas-microsoft-com:office:word'
          xmlns='http://www.w3.org/TR/REC-html40'>
    <head>
      <meta http-equiv="Content-Type" content="text/html; charset=utf-8">
      <title>Question Paper</title>
      <style>
        @page WordSection1 {
          size: ${pageW} ${pageH};
          margin: 0.6in 0.6in 0.6in 0.6in;
          mso-columns: ${col} even 0.25in;
          mso-column-separator: ${showLine};
        }
        div.WordSection1 { page: WordSection1; }
        body, p, div {
          font-family: 'Kalpurush', 'Hind Siliguri', sans-serif !important;
          font-size: ${fontSize}pt;
          color: #000000;
          letter-spacing: 0;
          word-spacing: normal;
        }
        .hdr { text-align: center; border-bottom: 1.5pt solid #000; padding-bottom: 6pt; margin-bottom: 10pt; }
        .hdr h2 { margin: 0 0 3pt; font-size: 16pt; }
        .hdr h3 { margin: 0 0 4pt; font-size: 13pt; }
        .meta { font-size: 11pt; font-weight: bold; }
      </style>
    </head>
    <body>
      <div class="WordSection1">
        <div class="hdr">
          <h2>${esc(inst)}</h2>
          <h3>${esc(exam)}</h3>
          <div class="meta">শ্রেণি: ${esc(clsName($("pClass").value))} &nbsp;|&nbsp; বিষয়: ${esc(subjName($("pSubject").value))} &nbsp;|&nbsp; সময়: ${esc($("pTime").value)} &nbsp;|&nbsp; পূর্ণমান: ${esc($("pMarks").value)}</div>
          <div style="font-size:10.5pt;margin-top:3pt;">${esc(note)}</div>
        </div>
        ${questionsDocxHtml}
      </div>
    </body>
    </html>
  `;

  const blob = new Blob(["\ufeff", wordHtml], { type: "application/msword;charset=utf-8" });
  const a = document.createElement("a");
  const title = (exam || "Question_Paper").replace(/[^\w\u0980-\u09FF]+/g, "_");
  a.href = URL.createObjectURL(blob);
  a.download = `${title}.docx`;
  a.click();
  msg("বাংলা ফন্ট ঠিক রেখে DOCX ডাউনলোড শুরু হয়েছে!");
};

/* CLEAN PDF DOWNLOAD (RENDERS PRINT-FIDELITY CLONE SO BANGLA & LAYOUT DO NOT BREAK) */
$("downloadPdfBtn").onclick = async () => {
  if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
  const el = $("paperPreview");
  const size = $("paperSize").value.toLowerCase();
  const orient = $("paperOrientation").value;
  const title = ($("editableExam")?.innerText || $("pExam").value || "Question_Paper").replace(/[^\w\u0980-\u09FF]+/g, "_");

  if (!window.html2pdf) {
    window.print();
    return;
  }

  const host = document.createElement("div");
  host.style.position = "fixed";
  host.style.left = "-10000px";
  host.style.top = "0";
  host.style.width = orient === "landscape" ? "290mm" : "205mm";
  host.style.background = "#ffffff";
  host.style.padding = "8mm";

  const clone = el.cloneNode(true);
  clone.querySelectorAll(".qtools").forEach(x => x.remove());
  clone.style.border = "none";
  clone.style.padding = "0";
  clone.style.maxWidth = "100%";
  clone.style.minHeight = "auto";
  clone.style.transform = "none";
  host.appendChild(clone);
  document.body.appendChild(host);

  setBgDock(true, "📕 PDF তৈরি হচ্ছে...", 60, "অপেক্ষা করুন...");
  try {
    await html2pdf().set({
      margin: [8, 8, 8, 8],
      filename: `${title}.pdf`,
      image: { type: "jpeg", quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, letterRendering: true },
      jsPDF: { unit: "mm", format: size, orientation: orient }
    }).from(clone).save();
    setBgDock(false);
    msg("PDF সফলভাবে ডাউনলোড হয়েছে!");
  } catch (err) {
    setBgDock(false);
    window.print();
  } finally {
    host.remove();
  }
};

$("savePaper").onclick = async () => {
  if (!S.paperQuestions.length) return msg("আগে প্রশ্নপত্র তৈরি করুন।");
  await api("savePaper", {
    title: $("editableExam")?.innerText || $("pExam").value || "Examination",
    institution: $("editableInst")?.innerText || $("pInstitution").value,
    subjectId: $("pSubject").value,
    classId: $("pClass").value,
    examName: $("editableExam")?.innerText || $("pExam").value,
    examYear: $("pExamYear").value,
    time: $("pTime").value,
    fullMarks: $("pMarks").value,
    layout: $("paperColumns").value,
    paperSize: $("paperSize").value,
    orientation: $("paperOrientation").value,
    instructions: $("editableInstNote")?.innerText || $("pInstructions").value,
    items: S.paperQuestions.map((q, i) => ({ questionId: q.id, section: q.section, order: i + 1, marks: q.marks || 1 }))
  });
  await refresh();
  msg("প্রশ্নপত্র ডাটাবেসে সংরক্ষিত হয়েছে।");
};

/* 6. MODEL TEST / MOCK EXAM SYSTEM */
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
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

$("startMockTestBtn").onclick = () => {
  const cls = $("mtClass").value;
  const sub = $("mtSubject").value;
  const chap = $("mtChapter").value;
  const count = Math.max(1, Number($("mtCount").value) || 10);
  const mins = Math.max(1, Number($("mtMinutes").value) || 10);

  let pool = S.questions.filter(q =>
    q.type === "MCQ" &&
    Array.isArray(q.options) && q.options.length > 0 &&
    (!cls || String(q.classId) === String(cls)) &&
    (!sub || String(q.subjectId) === String(sub)) &&
    (!chap || String(q.chapterId) === String(chap))
  );

  if (!pool.length) {
    pool = S.questions.filter(q => q.type === "MCQ" && Array.isArray(q.options) && q.options.length > 0);
  }

  if (!pool.length) return msg("ডাটাবেসে অপশনসহ কোনো MCQ প্রশ্ন পাওয়া যায়নি।");

  const picked = shuffle(pool).slice(0, Math.min(count, pool.length));
  S.mock = {
    questions: picked,
    answers: {},
    secondsLeft: mins * 60,
    timerId: null
  };

  $("mockConfigCard").classList.add("hidden");
  $("mockResultCard").classList.add("hidden");
  $("mockExamArena").classList.remove("hidden");
  $("mockExamTitle").textContent = chap ? `মডেল টেস্ট: ${chapName(chap)}` : (sub ? `মডেল টেস্ট: ${subjName(sub)}` : "মডেল টেস্ট");
  $("mockExamMeta").textContent = `মোট প্রশ্ন: ${picked.length}টি • সময়: ${mins} মিনিট`;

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
    return `
      <div class="mock-q-card">
        <b>${qIdx + 1}. ${esc(q.text).replace(/\n/g, "<br>")}</b>
        <div>
          ${q.options.map((opt, oIdx) => `
            <button type="button" class="mock-opt-btn ${chosen === oIdx ? "selected" : ""}" onclick="selectMockOption(${qIdx}, ${oIdx})">
              <b>${getOptLabel(oIdx, "bn")}</b> <span>${esc(opt.text)}</span>
            </button>
          `).join("")}
        </div>
      </div>
    `;
  }).join("");
  renderMath($("mockQuestionsList"));
}

window.selectMockOption = (qIdx, oIdx) => {
  S.mock.answers[qIdx] = oIdx;
  renderMockArena();
};

function submitMockExam(autoSubmitted = false) {
  if (S.mock.timerId) {
    clearInterval(S.mock.timerId);
    S.mock.timerId = null;
  }

  let correctCnt = 0, wrongCnt = 0, skippedCnt = 0;
  const reviewHtml = S.mock.questions.map((q, qIdx) => {
    const userPick = S.mock.answers[qIdx];
    const correctIdx = q.options.findIndex(o => Boolean(o.correct));
    const effectiveCorrect = correctIdx >= 0 ? correctIdx : 0;

    let statusLabel = "";
    if (userPick === undefined) {
      skippedCnt++;
      statusLabel = `<span class="badge" style="background:#fef3c7;color:#92400e">উত্তর দেওয়া হয়নি</span>`;
    } else if (userPick === effectiveCorrect) {
      correctCnt++;
      statusLabel = `<span class="badge" style="background:#dcfce7;color:#166534">সঠিক ✓</span>`;
    } else {
      wrongCnt++;
      statusLabel = `<span class="badge" style="background:#fee2e2;color:#991b1b">ভুল ✕</span>`;
    }

    return `
      <div class="mock-q-card">
        <div class="rowbetween"><b>${qIdx + 1}. ${esc(q.text).replace(/\n/g, "<br>")}</b>${statusLabel}</div>
        <div>
          ${q.options.map((opt, oIdx) => {
            let cls = "mock-opt-btn";
            if (oIdx === effectiveCorrect) cls += " correct";
            else if (userPick === oIdx && oIdx !== effectiveCorrect) cls += " wrong";
            return `<div class="${cls}"><b>${getOptLabel(oIdx, "bn")}</b> <span>${esc(opt.text)}</span> ${oIdx === effectiveCorrect ? "<b>(সঠিক উত্তর)</b>" : ""}</div>`;
          }).join("")}
        </div>
        ${q.explanation ? `<div style="margin-top:8px;padding:8px 10px;background:#fff;border-radius:8px;font-size:13px;color:#334155"><b>ব্যাখ্যা:</b> ${esc(q.explanation)}</div>` : ""}
      </div>
    `;
  }).join("");

  $("mockExamArena").classList.add("hidden");
  $("mockResultCard").classList.remove("hidden");
  $("mockScoreSummary").innerHTML = `${autoSubmitted ? "সময় শেষ হওয়ায় পরীক্ষা সাবমিট হয়েছে। " : ""}মোট প্রশ্ন: <b>${S.mock.questions.length}</b> • সঠিক: <b style="color:#15803d">${correctCnt}</b> • ভুল: <b style="color:#b91c1c">${wrongCnt}</b> • বাদ দেওয়া: <b>${skippedCnt}</b>`;
  $("mockReviewList").innerHTML = reviewHtml;
  renderMath($("mockReviewList"));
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

/* 7. ACADEMIC SETUP & SETTINGS/BACKUP */
function renderSetup() {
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
      <td><button class="actionbtn" onclick="openAcademic('${tab}','${x.id}')">এডিট</button>
      <button class="actionbtn" onclick="delAcademic('${tab}','${x.id}')">ডিলিট</button></td></tr>`;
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

$("addAcademic").onclick = () => window.openAcademic(S.tab);
$("closeAcademic").onclick = $("cancelAcademic").onclick = () => $("academicModal").classList.add("hidden");

$("academicForm").onsubmit = async e => {
  e.preventDefault();
  const f = e.currentTarget;
  const data = Object.fromEntries(new FormData(f).entries());
  await api("saveAcademic", { entity: f.dataset.tab, id: f.dataset.id, data });
  $("academicModal").classList.add("hidden");
  await refresh();
  msg("সফলভাবে সংরক্ষিত হয়েছে।");
};

window.delAcademic = async (tab, id) => {
  if (!confirm("আপনি কি নিশ্চিতভাবে এটি ডিলিট করতে চান?")) return;
  try {
    await api("deleteAcademic", { entity: tab, id });
    await refresh();
    msg("ডিলিট সম্পন্ন হয়েছে।");
  } catch (e) {
    msg(e.message);
  }
};

function renderUploadLogs() {
  $("uploadLogsBody").innerHTML = (S.uploadLogs || []).map(l => `<tr>
    <td>${String(l.createdAt || "").slice(0, 16).replace("T", " ")}</td>
    <td>${esc(l.fileName)}</td><td>${esc(l.questionType)}</td><td>${l.totalRows}</td>
    <td style="color:#059669;font-weight:700">${l.imported}</td><td>${l.duplicates}</td><td style="color:#dc2626">${l.failed}</td>
    <td><small>${esc(l.errors || "OK")}</small></td>
  </tr>`).join("");
}

$("saveUrl").onclick = () => { S.api = $("apiUrl").value.trim(); localStorage.setItem("qbp_api", S.api); msg("Web App URL সংরক্ষিত হয়েছে।"); };
$("testUrl").onclick = async () => { S.api = $("apiUrl").value.trim(); localStorage.setItem("qbp_api", S.api); await refresh(); };
$("migrateDbBtn").onclick = async () => {
  if (!confirm("বিদ্যমান ডেটা অক্ষুণ্ণ রেখে ডাটাবেস v3.0-তে আপগ্রেড করতে চান?")) return;
  const res = await api("migrateDatabase");
  msg(res.message);
  await refresh();
};

$("backupCloudBtn").onclick = async () => {
  await api("backupDatabase");
  msg("Google Drive-এ স্ন্যাপশট ব্যাকআপ সম্পন্ন হয়েছে!");
};

$("backupJsonBtn").onclick = async () => {
  const res = await api("backupDatabase");
  const blob = new Blob([JSON.stringify(res.dump, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `QuestionBankPro_FullBackup_${new Date().toISOString().slice(0, 10)}.json`;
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

$("lang").onclick = () => {
  S.lang = S.lang === "bn" ? "en" : "bn";
  localStorage.setItem("qbp_lang", S.lang);
  document.querySelectorAll("[data-en][data-bn]").forEach(x => (x.textContent = x.dataset[S.lang]));
  $("lang").textContent = S.lang === "bn" ? "English" : "বাংলা";
};

$("year").textContent = new Date().getFullYear();
$("apiUrl").value = S.api;
syncPaperStageView();
syncModeInputs();
if (S.api) refresh(); else conn(false, "সংযুক্ত নয়");
