const $ = id => document.getElementById(id);

const DEFAULT_API_URL =
  "https://script.google.com/macros/s/AKfycbzxBusp7LFlJZCDE_Ohb7Qgf2ADPyvEZ0Sids8PdEx3i4G4sqRSYy8EAHso9Exswt2htA/exec";

const S = {
  api: (localStorage.getItem("qbp_api") || DEFAULT_API_URL).trim(),
  lang: localStorage.getItem("qbp_lang") || "bn",
  classes: [], subjects: [], chapters: [], topics: [],
  questions: [], boards: [], sources: [], papers: [], uploadLogs: [],
  tab: "classes",
  viewMode: "table",
  selectedIds: new Set(),
  drill: { classId: null, subjectId: null, chapterId: null, type: null },
  pendingBulk: { rows: [], type: "MCQ", fileName: "" },
  paperQuestions: [],
  paperLogo: ""
};

const TYPES = ["MCQ", "CQ", "Short Question", "Broad Question", "Image-based Question"];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clsName = id => S.classes.find(x => String(x.id) === String(id))?.name || "—";
const subjName = id => S.subjects.find(x => String(x.id) === String(id))?.name || "—";
const chapName = id => S.chapters.find(x => String(x.id) === String(id))?.name || "—";

let toastTimer = null;
function msg(t) {
  const x = $("toast");
  if (!x) return console.log(t);
  x.textContent = t;
  x.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => x.classList.remove("show"), 3400);
}

let activeRequests = 0;
function setLoading(on) {
  if (on) activeRequests++;
  else activeRequests = Math.max(0, activeRequests - 1);
  const loader = $("globalLoader");
  if (loader) loader.classList.toggle("hidden", activeRequests === 0);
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

function callJsonp(action, data = {}, timeoutMs = 30000) {
  return new Promise((resolve, reject) => {
    const cleanUrl = String(S.api || "").trim();
    if (!cleanUrl || !cleanUrl.includes("/exec")) {
      return reject(new Error("সঠিক Google Apps Script (/exec) URL দিন।"));
    }

    const cb = "qbp_" + Date.now() + "_" + Math.floor(Math.random() * 999999);
    const script = document.createElement("script");
    const payload = encodeURIComponent(JSON.stringify({ action, ...data }));

    const timer = setTimeout(() => {
      clean();
      reject(new Error("API timeout। Apps Script-এ 'Who has access: Anyone' ও New version Deploy আছে কি না দেখুন।"));
    }, timeoutMs);

    function clean() {
      clearTimeout(timer);
      delete window[cb];
      if (script.parentNode) script.remove();
    }

    window[cb] = r => {
      clean();
      if (r && (r.ok === true || r.success === true)) resolve(r);
      else reject(new Error(r?.error || r?.message || "Apps Script থেকে ত্রুটি এসেছে।"));
    };

    script.onerror = () => {
      clean();
      reject(new Error("Apps Script API-তে সংযোগ করা যায়নি। লিংক ও Access ('Anyone') পরীক্ষা করুন।"));
    };

    const sep = cleanUrl.includes("?") ? "&" : "?";
    script.src = `${cleanUrl}${sep}payload=${payload}&callback=${cb}&_t=${Date.now()}`;
    document.body.appendChild(script);
  });
}

async function api(action, data = {}, opts = {}) {
  const showLoader = opts.showLoader !== false;
  const timeoutMs = opts.timeoutMs || 60000;
  if (showLoader) setLoading(true);

  try {
    if (!S.api) {
      throw new Error("Settings থেকে Google Apps Script /exec URL যুক্ত করুন।");
    }

    if (action === "bootstrap" || opts.forceJsonp === true) {
      return await callJsonp(action, data, timeoutMs);
    }

    const bodyObj = { action, ...data };
    const serialized = JSON.stringify(bodyObj);
    const usePost = opts.forcePost === true || action === "bulkImport" || action === "restoreDatabase" || serialized.length > 1400;

    if (usePost && typeof fetch === "function") {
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
        if (!res.ok) throw new Error(`সার্ভার ত্রুটি (${res.status})`);
        const txt = await res.text();
        const json = txt ? JSON.parse(txt) : {};
        if (!(json.ok || json.success)) {
          throw new Error(json.error || json.message || "API error");
        }
        return json;
      } catch (err) {
        clearTimeout(timer);
        if (err.name === "AbortError") {
          throw new Error("API timeout। বড় ব্যাচের ক্ষেত্রে রিকোয়েস্ট সময় পার করেছে।");
        }
        if (serialized.length <= 1400) {
          return await callJsonp(action, data, timeoutMs);
        }
        throw new Error(err.message || "Apps Script API-তে সংযোগ করা যায়নি।");
      }
    }

    return await callJsonp(action, data, timeoutMs);
  } finally {
    if (showLoader) setLoading(false);
  }
}


async function api(action, data = {}, opts = {}) {
  const showLoader = opts.showLoader !== false;
  const timeoutMs = opts.timeoutMs || 60000;
  if (showLoader) setLoading(true);

  try {
    if (!S.api) {
      throw new Error("Settings থেকে Google Apps Script /exec URL যুক্ত করুন।");
    }

    const bodyObj = { action, ...data };
    const serialized = JSON.stringify(bodyObj);
    const usePost = opts.forcePost === true || action === "bulkImport" || action === "restoreDatabase" || serialized.length > 1400;

    if (usePost && typeof fetch === "function") {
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
        if (!res.ok) {
          throw new Error(`সার্ভার ত্রুটি (${res.status})`);
        }
        const txt = await res.text();
        let json;
        try {
          json = txt ? JSON.parse(txt) : {};
        } catch {
          throw new Error("সার্ভার থেকে বৈধ JSON রেসপন্স পাওয়া যায়নি।");
        }
        if (!(json.ok || json.success)) {
          throw new Error(json.error || json.message || "API error");
        }
        return json;
      } catch (err) {
        clearTimeout(timer);
        if (err.name === "AbortError") {
          throw new Error("API timeout। বড় ব্যাচের ক্ষেত্রে রিকোয়েস্ট সময় পার করেছে।");
        }
        // ছোট ডেটার ক্ষেত্রে JSONP fallback চেষ্টা
        if (serialized.length <= 1400) {
          return await callJsonp(action, data, timeoutMs);
        }
        throw new Error(err.message || "Apps Script API-তে সংযোগ করা যায়নি।");
      }
    }

    return await callJsonp(action, data, timeoutMs);
  } finally {
    if (showLoader) setLoading(false);
  }
}

function conn(ok, t) {
  if ($("status")) {
    $("status").textContent = t;
    $("status").classList.toggle("ok", ok);
  }
  if ($("sideStatus")) {
    $("sideStatus").textContent = ok ? "সংযুক্ত (Connected)" : "সংযুক্ত নয়";
  }
}

async function refresh() {
  if (!S.api) {
    conn(false, "সংযুক্ত নয়");
    return false;
  }
  try {
    const r = await api("bootstrap");
    Object.assign(S, r.data || {});
    renderAll();
    conn(true, "Google Sheets সংযুক্ত");
    if ($("sideCounts")) $("sideCounts").textContent = `${S.questions.length} প্রশ্ন • ${S.classes.length} শ্রেণি`;
    if ($("connectMsg")) $("connectMsg").textContent = `সফলভাবে সংযুক্ত (v${r.version || "3.0"})। মোট ${S.questions.length}টি প্রশ্ন লোড হয়েছে।`;
    return true;
  } catch (e) {
    conn(false, "সংযোগ ব্যর্থ");
    if ($("connectMsg")) $("connectMsg").textContent = e.message;
    msg(e.message);
    return false;
  }
}

/* NAVIGATION */
document.querySelectorAll(".nav-item[data-view]").forEach(btn => {
  btn.onclick = () => {
    document.querySelectorAll(".nav-item[data-view]").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".view").forEach(v => v.classList.remove("active"));
    const target = $("view-" + btn.dataset.view);
    if (target) target.classList.add("active");
    if (btn.dataset.view === "bank") renderBank();
    if (btn.dataset.view === "dashboard") renderDashboard();
    if (btn.dataset.view === "settings") renderUploadLogs();
  };
});

document.querySelectorAll("[data-goto]").forEach(btn => {
  btn.onclick = () => {
    const nav = document.querySelector(`.nav-item[data-view="${btn.dataset.goto}"]`);
    if (nav) nav.click();
  };
});

/* DASHBOARD */
function renderDashboard() {
  if ($("sQuestions")) $("sQuestions").textContent = S.questions.length;
  if ($("sMcq")) $("sMcq").textContent = S.questions.filter(q => q.type === "MCQ").length;
  if ($("sCq")) $("sCq").textContent = S.questions.filter(q => q.type === "CQ").length;
  if ($("sSq")) $("sSq").textContent = S.questions.filter(q => q.type === "Short Question").length;
  if ($("sBroad")) $("sBroad").textContent = S.questions.filter(q => q.type === "Broad Question").length;
  if ($("sImage")) $("sImage").textContent = S.questions.filter(q => q.type === "Image-based Question" || q.imageUrl).length;
  if ($("sSubjects")) $("sSubjects").textContent = S.subjects.length;
  if ($("sPapers")) $("sPapers").textContent = S.papers.length;

  const recent = [...S.questions].slice(-8).reverse();
  if ($("recentQuestions")) {
    $("recentQuestions").innerHTML = recent.length ? recent.map(q => `
      <div class="recent-item">
        <div>
          <b>${esc(q.text).slice(0, 110)}</b>
          <div class="meta">${esc(q.type)} • ${esc(subjName(q.subjectId))} • ${esc(chapName(q.chapterId))}</div>
        </div>
        <span class="badge">${esc(q.marks || 1)}m</span>
      </div>
    `).join("") : `<p class="muted">এখনো কোনো প্রশ্ন যুক্ত করা হয়নি।</p>`;
  }

  const byType = TYPES.map(t => ({
    label: t,
    count: S.questions.filter(q => q.type === t).length
  }));
  const maxC = Math.max(1, ...byType.map(x => x.count));
  if ($("typeBreakdown")) {
    $("typeBreakdown").innerHTML = byType.map(x => `
      <div class="bar-row">
        <span>${esc(x.label)}</span>
        <div class="bar-track"><div class="bar-fill" style="width:${Math.round((x.count / maxC) * 100)}%"></div></div>
        <b>${x.count}</b>
      </div>
    `).join("");
  }
  renderMath($("view-dashboard"));
}

/* 1. SEPARATE BULK EXCEL UPLOAD (UNLIMITED ROWS WITH RETRY) */
const TEMPLATES = {
  "MCQ": [{ Class: "Class 12", Subject: "Chemistry", Chapter: "Electrochemistry", Topic: "Faraday Law", Question: "ফ্যারাডের প্রথম সূত্র কোনটির সাথে সম্পর্কিত?", "Option A": "তড়িৎ প্রবাহ ও সময়", "Option B": "তাপমাত্রা", "Option C": "চাপ", "Option D": "ঘনমাত্রা", "Correct Answer": "A", Explanation: "m = Zit", Marks: 1, Difficulty: "Easy", Board: "Dhaka", Year: 2024, Source: "Board Questions", Language: "Bangla", Tags: "electrochemistry" }],
  "CQ": [{ Class: "Class 12", Subject: "Chemistry", Chapter: "Chemical Change", Topic: "Buffer Solution", Question: "উদ্দীপকটি পড়ে নিচের প্রশ্নগুলোর উত্তর দাও।", "Sub Question A": "বাফার দ্রবণ কী?", "Sub Question B": "অম্লীয় বাফার কীভাবে কাজ করে?", "Sub Question C": "দ্রবণের pH নির্ণয় কর।", "Sub Question D": "কোন দ্রবণটি অধিক কার্যকর?", Marks: 10, Difficulty: "Medium", Board: "Chattogram", Year: 2023, Source: "College Questions", Language: "Bangla", Tags: "buffer" }],
  "Short Question": [{ Class: "Class 12", Subject: "Chemistry", Chapter: "Environmental Chemistry", Topic: "Acid-Base", Question: "BF3 একটি লুইস অম্ল—ব্যাখ্যা কর।", Marks: 2, Difficulty: "Easy", Board: "Rajshahi", Year: 2024, Source: "Own Questions", Language: "Bangla", Tags: "lewis" }],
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
    S.pendingBulk.type = btn.dataset.ulTpl;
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
    const mapped = raw
      .map(r => {
        const base = {
          type: String(r.Type || r.type || qType || "MCQ").trim(),
          class: String(r.Class || r.class || "").trim(),
          subject: String(r.Subject || r.subject || "").trim(),
          chapter: String(r.Chapter || r.chapter || "").trim(),
          topic: String(r.Topic || r.topic || "").trim(),
          text: String(r.Question || r.question || r["Main Question"] || r.Main_Question || r.text || "").trim(),
          marks: Number(r.Marks || r.marks) || (qType === "CQ" ? 10 : qType === "Broad Question" ? 5 : qType === "Short Question" ? 2 : 1),
          difficulty: String(r.Difficulty || r.difficulty || "Medium").trim(),
          board: String(r.Board || r.board || "").trim(),
          year: String(r.Year || r.year || "").trim(),
          sourceType: String(r.Source || r.source || r.sourceType || "Own Questions").trim(),
          language: String(r.Language || r.language || "Bangla").trim(),
          tags: String(r.Tags || r.tags || "").trim(),
          explanation: String(r.Explanation || r.explanation || "").trim(),
          imageUrl: String(r["Image URL"] || r.Image_URL || r.imageUrl || "").trim(),
          imageCaption: String(r["Image Caption"] || r.Image_Caption || r.imageCaption || "").trim()
        };
        if (qType === "MCQ" || r["Option A"] || r.Option_A) {
          const ans = String(r["Correct Answer"] || r.Correct_Answer || r.answer || "").trim().toUpperCase();
          base.options = ["A", "B", "C", "D"]
            .map(ltr => ({
              text: String(r["Option " + ltr] || r["Option_" + ltr] || "").trim(),
              correct: ans === ltr
            }))
            .filter(o => o.text);
        }
        if (qType === "CQ" || r["Sub Question A"] || r["Sub_A"] || r.SubA) {
          base.subQuestions = ["A", "B", "C", "D"]
            .map((ltr, idx) => ({
              label: ["ক", "খ", "গ", "ঘ"][idx],
              text: String(r["Sub Question " + ltr] || r["Sub_" + ltr] || r["Sub" + ltr] || "").trim(),
              marks: idx + 1
            }))
            .filter(sq => sq.text);
        }
        return base;
      })
      .filter(item => item.text || item.subject || item.chapter);

    if (!mapped.length) throw new Error("বৈধ কোনো প্রশ্ন সারি পাওয়া যায়নি।");

    S.pendingBulk = { rows: mapped, type: qType, fileName: file.name };
    renderBulkPreview();
  } catch (err) {
    msg(err.message);
  } finally {
    e.target.value = "";
  }
};

function renderBulkPreview() {
  const { rows, type, fileName } = S.pendingBulk;
  $("bulkPreviewArea").classList.remove("hidden");
  $("bulkSummaryReport").classList.add("hidden");
  $("bulkProgressWrap").classList.add("hidden");
  $("bpTitle").textContent = `প্রিভিউ: ${fileName} (${type})`;
  $("bpSubtitle").textContent = `মোট ${rows.length}টি সারি পাওয়া গেছে (আনলিমিটেড ব্যাচ মোড সক্রিয়)। যাচাই করে ইমপোর্ট বাটনে ক্লিক করুন।`;
  $("bpHead").innerHTML = `<tr><th>#</th><th>Class</th><th>Subject</th><th>Chapter</th><th>Question</th><th>Marks</th><th>Difficulty</th></tr>`;
  $("bpBody").innerHTML = rows.slice(0, 50).map((r, i) => `<tr>
    <td>${i + 1}</td><td>${esc(r.class)}</td><td>${esc(r.subject)}</td><td>${esc(r.chapter)}</td>
    <td>${esc(r.text).slice(0, 120)}</td><td>${esc(r.marks)}</td><td>${esc(r.difficulty)}</td>
  </tr>`).join("");
}

$("cancelBulkBtn").onclick = () => $("bulkPreviewArea").classList.add("hidden");

async function sendBatchWithRetry(batchPayload, maxRetries = 3) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await api("bulkImport", batchPayload, {
        showLoader: false,
        forcePost: true,
        timeoutMs: 60000
      });
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        await new Promise(r => setTimeout(r, 900 * attempt));
      }
    }
  }
  throw lastErr;
}

$("confirmBulkBtn").onclick = async () => {
  const { rows, type, fileName } = S.pendingBulk;
  if (!rows.length) return;
  if (!S.api) {
    msg("Settings থেকে Google Apps Script /exec URL যুক্ত করুন।");
    return;
  }

  $("bulkProgressWrap").classList.remove("hidden");
  $("bulkSummaryReport").classList.add("hidden");
  $("confirmBulkBtn").disabled = true;
  if ($("cancelBulkBtn")) $("cancelBulkBtn").disabled = true;
  setLoading(true);

  let imported = 0, failed = 0, duplicates = 0, batchFailures = 0;
  const allErrors = [];
  const batchSize = 10; // ১০টি করে ব্যাচ করলে বড় বাংলা/CQ প্রশ্নও টাইমআউট ছাড়া নির্ভুলভাবে সেভ হয়

  try {
    for (let i = 0; i < rows.length; i += batchSize) {
      const batch = rows.slice(i, i + batchSize);
      const isLastBatch = i + batchSize >= rows.length;
      const pct = Math.min(100, Math.round(((i + batch.length) / rows.length) * 100));
      $("bulkProgressFill").style.width = pct + "%";
      $("bulkProgressText").textContent = `আপলোড হচ্ছে: ${i + batch.length} / ${rows.length} (${pct}%)`;

      try {
        const res = await sendBatchWithRetry({
          rows: batch,
          meta: {
            fileName,
            defaultType: type,
            offset: i,
            totalRows: rows.length,
            prevImported: imported,
            prevFailed: failed,
            prevDuplicates: duplicates,
            isLastBatch
          }
        });
        imported += Number(res.imported) || 0;
        failed += Number(res.failed) || 0;
        duplicates += Number(res.duplicates) || 0;
        if (Array.isArray(res.errors)) allErrors.push(...res.errors);
      } catch (batchErr) {
        batchFailures++;
        failed += batch.length;
        allErrors.push(`Batch ${Math.floor(i / batchSize) + 1} (${batch.length} rows): ${batchErr.message}`);
      }
    }

    $("bulkProgressFill").style.width = "100%";
    $("bulkProgressText").textContent = `সম্পন্ন: ${rows.length} / ${rows.length} (100%)`;

    $("bulkSummaryReport").classList.remove("hidden");
    $("bulkSummaryReport").innerHTML = `
      <b>${imported > 0 ? "✅ বাল্ক ইমপোর্ট সম্পন্ন হয়েছে:" : "⚠️ বাল্ক ইমপোর্টে সমস্যা হয়েছে:"}</b><br>
      • মোট সারি (Total Rows): <b>${rows.length}</b> | সফল (Imported): <b style="color:#059669">${imported}</b> | ডুপ্লিকেট: <b style="color:#d97706">${duplicates}</b> | ব্যর্থ (Failed): <b style="color:#dc2626">${failed}</b>
      ${allErrors.length ? `<div style="margin-top:6px;color:#b91c1c;font-size:12px"><b>ত্রুটিসমূহ:</b> ${esc(allErrors.slice(0, 12).join(" | "))}</div>` : ""}
    `;

    await refresh();
    if (batchFailures > 0 && imported === 0) {
      msg("Apps Script API-তে সংযোগ করা যায়নি। Deployment Access ও Code.gs যাচাই করুন।");
    } else {
      msg(`সফলভাবে ${imported}টি প্রশ্ন ইমপোর্ট হয়েছে!`);
    }
  } catch (err) {
    msg(err.message || "Apps Script API-তে সংযোগ করা যায়নি।");
  } finally {
    setLoading(false);
    $("confirmBulkBtn").disabled = false;
    if ($("cancelBulkBtn")) $("cancelBulkBtn").disabled = false;
  }
};

/* 3. RICH QUESTION EDITOR */
document.querySelectorAll("[data-open-entry]").forEach(btn => {
  btn.onclick = () => openQ(null, btn.dataset.openEntry);
});
if ($("newQuestion")) $("newQuestion").onclick = () => openQ(null, "MCQ");

function populateSelect(el, list, labelKey = "name", placeholder = "-- নির্বাচন করুন --", selectedVal = "") {
  if (!el) return;
  el.innerHTML = `<option value="">${esc(placeholder)}</option>` + list.map(item =>
    `<option value="${esc(item.id)}" ${String(item.id) === String(selectedVal) ? "selected" : ""}>${esc(item[labelKey])}</option>`
  ).join("");
}

function openQ(q = null, defaultType = "MCQ") {
  const modal = $("questionModal");
  if (!modal) return;
  modal.classList.remove("hidden");
  const f = $("questionForm");
  f.dataset.id = q ? q.id : "";
  $("qModalTitle").textContent = q ? "প্রশ্ন সম্পাদনা করুন" : "নতুন প্রশ্ন যুক্ত করুন";

  populateSelect($("qClass"), S.classes, "name", "শ্রেণি নির্বাচন করুন", q?.classId || "");
  populateSelect($("qSubject"), S.subjects, "name", "বিষয় নির্বাচন করুন", q?.subjectId || "");
  populateSelect($("qChapter"), S.chapters, "name", "অধ্যায় নির্বাচন করুন", q?.chapterId || "");
  populateSelect($("qTopic"), S.topics, "name", "টপিক নির্বাচন করুন", q?.topicId || "");

  $("qType").value = q?.type || defaultType || "MCQ";
  $("qText").value = q?.text || "";
  $("qMarks").value = q?.marks ?? 1;
  $("qDifficulty").value = q?.difficulty || "Medium";
  $("qLanguage").value = q?.language || "Bangla";
  $("qSource").value = q?.sourceType || "Own Questions";
  $("qBoard").value = q?.board || "";
  $("qInstitution").value = q?.institution || "";
  $("qYear").value = q?.year || "";
  $("qTags").value = q?.tags || "";
  $("qExplanation").value = q?.explanation || "";
  $("qImageUrl").value = q?.imageUrl || "";
  $("qImageCaption").value = q?.imageCaption || "";
  if ($("qImageFile")) $("qImageFile").value = "";

  const opts = Array.isArray(q?.options) && q.options.length ? q.options : [
    { text: "", correct: true },
    { text: "", correct: false },
    { text: "", correct: false },
    { text: "", correct: false }
  ];
  ["A", "B", "C", "D"].forEach((ltr, idx) => {
    const inp = $("opt" + ltr);
    const chk = $("optCorrect" + ltr);
    if (inp) inp.value = opts[idx]?.text || "";
    if (chk) chk.checked = Boolean(opts[idx]?.correct);
  });

  const subs = Array.isArray(q?.subQuestions) && q.subQuestions.length ? q.subQuestions : [];
  ["ক", "খ", "গ", "ঘ"].forEach((lbl, idx) => {
    const found = subs.find(s => s.label === lbl) || subs[idx] || {};
    const inp = $("subQ" + (idx + 1));
    if (inp) inp.value = found.text || "";
  });

  toggleQuestionTypeFields();
}

function toggleQuestionTypeFields() {
  const t = $("qType")?.value || "MCQ";
  if ($("mcqBox")) $("mcqBox").classList.toggle("hidden", t !== "MCQ");
  if ($("cqBox")) $("cqBox").classList.toggle("hidden", t !== "CQ");
}
if ($("qType")) $("qType").onchange = toggleQuestionTypeFields;
if ($("closeQModal")) $("closeQModal").onclick = () => $("questionModal").classList.add("hidden");
if ($("cancelQModal")) $("cancelQModal").onclick = () => $("questionModal").classList.add("hidden");

function fileData(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function compressDataUrl(dataUrl, maxW = 900, quality = 0.72) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxW / img.width);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/jpeg", quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

async function uploadImage(dataUrl) {
  const compressed = await compressDataUrl(dataUrl);
  const base = compressed.split(",")[1] || "";
  const chunkSize = 1800;
  const totalChunks = Math.ceil(base.length / chunkSize);
  const start = await api("imageStart", { name: "question_" + Date.now() + ".jpg", mime: "image/jpeg", total: totalChunks });
  const id = start.uploadId;
  for (let i = 0; i < totalChunks; i++) {
    await api("imageChunk", { uploadId: id, index: i, chunk: base.slice(i * chunkSize, (i + 1) * chunkSize) });
  }
  const done = await api("imageFinish", { uploadId: id, total: totalChunks });
  return done.url;
}

if ($("questionForm")) {
  $("questionForm").onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    const type = $("qType").value;
    const payload = {
      type,
      classId: $("qClass").value,
      subjectId: $("qSubject").value,
      chapterId: $("qChapter").value,
      topicId: $("qTopic").value,
      text: $("qText").value.trim(),
      marks: Number($("qMarks").value) || 1,
      difficulty: $("qDifficulty").value,
      language: $("qLanguage").value,
      sourceType: $("qSource").value,
      board: $("qBoard").value.trim(),
      institution: $("qInstitution").value.trim(),
      year: $("qYear").value.trim(),
      tags: $("qTags").value.trim(),
      explanation: $("qExplanation").value.trim(),
      imageUrl: $("qImageUrl").value.trim(),
      imageCaption: $("qImageCaption").value.trim()
    };

    if (type === "MCQ") {
      payload.options = ["A", "B", "C", "D"]
        .map(ltr => ({
          text: ($("opt" + ltr)?.value || "").trim(),
          correct: Boolean($("optCorrect" + ltr)?.checked)
        }))
        .filter(o => o.text);
    }
    if (type === "CQ") {
      payload.subQuestions = ["ক", "খ", "গ", "ঘ"]
        .map((lbl, idx) => ({
          label: lbl,
          text: ($("subQ" + (idx + 1))?.value || "").trim(),
          marks: idx + 1
        }))
        .filter(sq => sq.text);
    }

    try {
      const file = $("qImageFile")?.files?.[0];
      if (file) {
        payload.imageUrl = await uploadImage(await fileData(file));
      } else if (!payload.imageUrl && f.dataset.id) {
        payload.imageUrl = S.questions.find(q => String(q.id) === String(f.dataset.id))?.imageUrl || "";
      }
      await api("saveQuestion", { id: f.dataset.id || "", data: payload });
      $("questionModal").classList.add("hidden");
      msg("প্রশ্ন সংরক্ষিত হয়েছে!");
      await refresh();
    } catch (err) {
      msg(err.message);
    }
  };
}

/* BANK & FILTERS */
function getFilteredQuestions() {
  const qSearch = ($("bankSearch")?.value || "").trim().toLowerCase();
  const fClass = $("filterClass")?.value || "";
  const fSubj = $("filterSubject")?.value || "";
  const fChap = $("filterChapter")?.value || "";
  const fType = $("filterType")?.value || "";

  return S.questions.filter(q => {
    if (S.drill.classId && String(q.classId) !== String(S.drill.classId)) return false;
    if (S.drill.subjectId && String(q.subjectId) !== String(S.drill.subjectId)) return false;
    if (S.drill.chapterId && String(q.chapterId) !== String(S.drill.chapterId)) return false;
    if (S.drill.type && q.type !== S.drill.type) return false;
    if (fClass && String(q.classId) !== String(fClass)) return false;
    if (fSubj && String(q.subjectId) !== String(fSubj)) return false;
    if (fChap && String(q.chapterId) !== String(fChap)) return false;
    if (fType && q.type !== fType) return false;
    if (qSearch) {
      const hay = `${q.text || ""} ${q.tags || ""} ${subjName(q.subjectId)} ${chapName(q.chapterId)}`.toLowerCase();
      if (!hay.includes(qSearch)) return false;
    }
    return true;
  });
}

function renderBank() {
  populateSelect($("filterClass"), S.classes, "name", "সকল শ্রেণি", $("filterClass")?.value || "");
  populateSelect($("filterSubject"), S.subjects, "name", "সকল বিষয়", $("filterSubject")?.value || "");
  populateSelect($("filterChapter"), S.chapters, "name", "সকল অধ্যায়", $("filterChapter")?.value || "");
  populateSelect($("bulkMoveChapter"), S.chapters, "name", "অধ্যায় পরিবর্তন করুন...", "");

  const list = getFilteredQuestions();
  if ($("bankCount")) $("bankCount").textContent = `${list.length}টি প্রশ্ন পাওয়া গেছে`;

  if ($("bankTbody")) {
    $("bankTbody").innerHTML = list.map((x, idx) => `
      <tr>
        <td><input type="checkbox" class="row-chk" data-id="${esc(x.id)}" ${S.selectedIds.has(String(x.id)) ? "checked" : ""}></td>
        <td>${idx + 1}</td>
        <td><span class="badge">${esc(x.type)}</span></td>
        <td><b>${esc(x.text).slice(0, 150)}</b>${x.imageUrl ? " 🖼️" : ""}<br><small style="color:#64748b">${esc(x.tags || "")}</small></td>
        <td>${esc(subjName(x.subjectId))}</td>
        <td>${esc(chapName(x.chapterId))}</td>
        <td>${esc(x.marks || 1)}</td>
        <td>${esc(x.difficulty || "Medium")}</td>
        <td class="actions-cell">
          <button class="light xs" onclick="viewQuestionById('${esc(x.id)}')">👁️</button>
          <button class="light xs" onclick="editQuestionById('${esc(x.id)}')">✏️</button>
          <button class="light xs" onclick="toggleFavById('${esc(x.id)}')">${x.favourite ? "⭐" : "☆"}</button>
          <button class="danger xs" onclick="deleteQuestionById('${esc(x.id)}')">🗑️</button>
        </td>
      </tr>
    `).join("");
  }

  document.querySelectorAll(".row-chk").forEach(chk => {
    chk.onchange = () => {
      const id = String(chk.dataset.id);
      if (chk.checked) S.selectedIds.add(id);
      else S.selectedIds.delete(id);
      updateBulkBar();
    };
  });
  updateBulkBar();
  renderMath($("view-bank"));
}

function updateBulkBar() {
  const bar = $("bulkActionBar");
  if (!bar) return;
  bar.classList.toggle("hidden", S.selectedIds.size === 0);
  if ($("selectedCount")) $("selectedCount").textContent = `${S.selectedIds.size}টি নির্বাচিত`;
}

window.viewQuestionById = id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q || !$("viewModal")) return;
  $("viewModal").classList.remove("hidden");
  $("viewModalBody").innerHTML = `
    <span class="badge">${esc(q.type)}</span> • <b>${esc(subjName(q.subjectId))}</b> • ${esc(chapName(q.chapterId))}
    <h3 style="margin-top:10px">${esc(q.text)}</h3>
    ${q.imageUrl ? `<img src="${esc(q.imageUrl)}" style="max-width:100%;margin:10px 0;border-radius:8px">` : ""}
    ${Array.isArray(q.options) && q.options.length ? `<ul style="margin:10px 0 10px 20px">${q.options.map(o => `<li>${esc(o.text)} ${o.correct ? "✅" : ""}</li>`).join("")}</ul>` : ""}
    ${Array.isArray(q.subQuestions) && q.subQuestions.length ? `<div style="margin:10px 0">${q.subQuestions.map(s => `<p><b>${esc(s.label)}.</b> ${esc(s.text)}</p>`).join("")}</div>` : ""}
    ${q.explanation ? `<p style="margin-top:10px;color:#334155"><b>ব্যাখ্যা:</b> ${esc(q.explanation)}</p>` : ""}
  `;
  renderMath($("viewModalBody"));
};
if ($("closeViewModal")) $("closeViewModal").onclick = () => $("viewModal").classList.add("hidden");

window.editQuestionById = id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (q) openQ(q, q.type);
};

window.toggleFavById = async id => {
  try {
    await api("toggleFavourite", { id });
    await refresh();
  } catch (e) { msg(e.message); }
};

window.deleteQuestionById = async id => {
  if (!confirm("প্রশ্নটি ডিলিট করতে চান?")) return;
  try {
    await api("deleteQuestion", { id });
    S.selectedIds.delete(String(id));
    msg("প্রশ্ন ডিলিট হয়েছে।");
    await refresh();
  } catch (e) { msg(e.message); }
};

if ($("applyBulkEditBtn")) {
  $("applyBulkEditBtn").onclick = async () => {
    const ids = [...S.selectedIds];
    if (!ids.length) return;
    const updates = {};
    if ($("bulkMoveChapter")?.value) updates.chapterId = $("bulkMoveChapter").value;
    if ($("bulkSetDiff")?.value) updates.difficulty = $("bulkSetDiff").value;
    try {
      await api("bulkUpdateQuestions", { ids, updates }, { forcePost: true });
      S.selectedIds.clear();
      msg("নির্বাচিত প্রশ্নগুলো আপডেট হয়েছে।");
      await refresh();
    } catch (e) { msg(e.message); }
  };
}

if ($("bulkDeleteBtn")) {
  $("bulkDeleteBtn").onclick = async () => {
    const ids = [...S.selectedIds];
    if (!ids.length || !confirm(`${ids.length}টি প্রশ্ন ডিলিট করতে চান?`)) return;
    try {
      await api("bulkDeleteQuestions", { ids }, { forcePost: true });
      S.selectedIds.clear();
      msg("নির্বাচিত প্রশ্নগুলো ডিলিট হয়েছে।");
      await refresh();
    } catch (e) { msg(e.message); }
  };
}

if ($("exportBtn")) {
  $("exportBtn").onclick = () => {
    if (!window.XLSX) return msg("Excel লাইব্রেরি লোড হয়নি।");
    const ws = XLSX.utils.json_to_sheet(getFilteredQuestions());
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "FilteredQuestions");
    XLSX.writeFile(wb, "QuestionBankPro_Filtered.xlsx");
  };
}

["bankSearch", "filterClass", "filterSubject", "filterChapter", "filterType"].forEach(id => {
  if ($(id)) $(id).addEventListener("input", renderBank);
});

/* ACADEMIC SETUP */
function renderAcademic() {
  const tab = S.tab || "classes";
  document.querySelectorAll("[data-acad-tab]").forEach(b => b.classList.toggle("active", b.dataset.acadTab === tab));
  const listMap = {
    classes: S.classes,
    subjects: S.subjects,
    chapters: S.chapters,
    topics: S.topics,
    boards: S.boards,
    sources: S.sources
  };
  const items = listMap[tab] || [];
  if ($("acadList")) {
    $("acadList").innerHTML = items.length ? items.map(it => `
      <div class="acad-item">
        <span><b>${esc(it.name)}</b> <small class="muted">${esc(it.code || it.level || "")}</small></span>
        <button class="danger xs" onclick="delAcad('${esc(tab)}','${esc(it.id)}')">🗑️</button>
      </div>
    `).join("") : `<p class="muted">কোনো তথ্য নেই।</p>`;
  }
}

document.querySelectorAll("[data-acad-tab]").forEach(b => {
  b.onclick = () => { S.tab = b.dataset.acadTab; renderAcademic(); };
});

if ($("acadForm")) {
  $("acadForm").onsubmit = async e => {
    e.preventDefault();
    const data = {
      name: $("acadName")?.value.trim() || "",
      code: $("acadCode")?.value.trim() || "",
      classId: $("acadClass")?.value || "",
      subjectId: $("acadSubject")?.value || "",
      chapterId: $("acadChapter")?.value || "",
      language: $("acadLang")?.value || "Bangla"
    };
    try {
      await api("saveAcademic", { entity: S.tab, id: "", data });
      if ($("acadName")) $("acadName").value = "";
      msg("সংরক্ষিত হয়েছে।");
      await refresh();
    } catch (err) { msg(err.message); }
  };
}

window.delAcad = async (tab, id) => {
  if (!confirm("মুছে ফেলতে চান?")) return;
  try {
    await api("deleteAcademic", { entity: tab, id });
    msg("মুছে ফেলা হয়েছে।");
    await refresh();
  } catch (err) { msg(err.message); }
};

/* PAPER BUILDER */
function renderPaperBuilder() {
  populateSelect($("paperClass"), S.classes, "name", "সকল শ্রেণি", $("paperClass")?.value || "");
  populateSelect($("paperSubject"), S.subjects, "name", "সকল বিষয়", $("paperSubject")?.value || "");
  renderPaperSelected();
}

function renderPaperSelected() {
  if (!$("paperSelectedList")) return;
  $("paperSelectedList").innerHTML = S.paperQuestions.map((q, i) => `
    <div class="paper-q-item">
      <span><b>${i + 1}.</b> ${esc(q.text).slice(0, 110)} (${esc(q.marks || 1)}m)</span>
      <button class="danger xs" onclick="removePaperQ(${i})">✕</button>
    </div>
  `).join("");
  if ($("paperTotalMarks")) {
    const sum = S.paperQuestions.reduce((acc, q) => acc + (Number(q.marks) || 0), 0);
    $("paperTotalMarks").textContent = sum;
  }
}

window.removePaperQ = idx => {
  S.paperQuestions.splice(idx, 1);
  renderPaperSelected();
};

if ($("savePaperBtn")) {
  $("savePaperBtn").onclick = async () => {
    try {
      await api("savePaper", {
        title: $("paperTitle")?.value.trim() || "Untitled Paper",
        institution: $("paperInst")?.value.trim() || "",
        classId: $("paperClass")?.value || "",
        subjectId: $("paperSubject")?.value || "",
        fullMarks: $("paperTotalMarks")?.textContent || "",
        items: S.paperQuestions.map((q, idx) => ({ questionId: q.id, order: idx + 1, marks: q.marks || 1 }))
      }, { forcePost: true });
      msg("প্রশ্নপত্র সংরক্ষিত হয়েছে।");
      await refresh();
    } catch (err) { msg(err.message); }
  };
}

/* UPLOAD LOGS & SETTINGS */
function renderUploadLogs() {
  if (!$("uploadLogsBody")) return;
  $("uploadLogsBody").innerHTML = (S.uploadLogs || []).map(l => `
    <tr>
      <td>${esc(l.fileName || "")}</td>
      <td>${esc(l.questionType || "")}</td>
      <td>${esc(l.totalRows ?? 0)}</td>
      <td style="color:#059669;font-weight:700">${esc(l.imported ?? 0)}</td>
      <td>${esc(l.duplicates ?? 0)}</td>
      <td style="color:#dc2626;font-weight:700">${esc(l.failed ?? 0)}</td>
      <td><small>${esc(l.errors || "")}</small></td>
    </tr>
  `).join("");
}

function renderAll() {
  renderDashboard();
  renderBank();
  renderAcademic();
  renderPaperBuilder();
  renderUploadLogs();
}

if ($("saveUrl")) {
  $("saveUrl").onclick = () => {
    S.api = $("apiUrl").value.trim() || DEFAULT_API_URL;
    localStorage.setItem("qbp_api", S.api);
    msg("Web App URL সংরক্ষিত হয়েছে।");
  };
}

if ($("testUrl")) {
  $("testUrl").onclick = async () => {
    S.api = $("apiUrl").value.trim() || DEFAULT_API_URL;
    localStorage.setItem("qbp_api", S.api);
    await refresh();
  };
}

if ($("migrateDbBtn")) {
  $("migrateDbBtn").onclick = async () => {
    if (!confirm("বিদ্যমান ডেটা অক্ষুণ্ণ রেখে ডাটাবেস v3.0-তে আপগ্রেড করতে চান?")) return;
    try {
      const res = await api("migrateDatabase");
      msg(res.message || "ডাটাবেস আপগ্রেড সম্পন্ন হয়েছে।");
      await refresh();
    } catch (err) { msg(err.message); }
  };
}

if ($("backupCloudBtn")) {
  $("backupCloudBtn").onclick = async () => {
    try {
      await api("backupDatabase");
      msg("Google Drive-এ স্ন্যাপশট ব্যাকআপ সম্পন্ন হয়েছে!");
    } catch (err) { msg(err.message); }
  };
}

if ($("backupJsonBtn")) {
  $("backupJsonBtn").onclick = async () => {
    try {
      const res = await api("backupDatabase");
      const blob = new Blob([JSON.stringify(res.dump, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `QuestionBankPro_FullBackup_${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
    } catch (err) { msg(err.message); }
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

if ($("restoreJsonBtn")) {
  $("restoreJsonBtn").onclick = () => $("restoreFileInput").click();
}

if ($("restoreFileInput")) {
  $("restoreFileInput").onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    if (!confirm("সতর্কতা: ব্যাকআপ রিস্টোর করলে বর্তমান শিটগুলো ব্যাকআপ ফাইল অনুযায়ী আপডেট হবে (আগে একটি সেফটি ব্যাকআপ নেওয়া হবে)। এগিয়ে যাবেন?")) return;
    try {
      const json = JSON.parse(await file.text());
      const res = await api("restoreDatabase", { backupData: json }, { forcePost: true, timeoutMs: 90000 });
      msg(res.message || "রিস্টোর সম্পন্ন হয়েছে।");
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
if (S.api) refresh(); else conn(false, "সংযুক্ত নয়");
