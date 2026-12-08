/* ============================================================
   QuestionBankPro 4.0 — app.js
   Full app: admin, bulk Excel, quick paste, sheet pull,
   math editor, math solution card, mock test, paper gen
   (question / answer key / with solution), settings.
   ============================================================ */

const $ = id => document.getElementById(id);
const DEFAULT_API_URL = "https://script.google.com/macros/s/AKfycbzxBusp7LFlJZCDE_Ohb7Qgf2ADPyvEZ0Sids8PdEx3i4G4sqRSYy8EAHso9Exswt2htA/exec";

function getAdminPass() { return localStorage.getItem("qbp_admin_pass") || "admin123"; }

const S = {
  api: (localStorage.getItem("qbp_api") || DEFAULT_API_URL).trim(),
  lang: localStorage.getItem("qbp_lang") || "bn",
  generalFont: localStorage.getItem("qbp_general_font") || "'Kalpurush', 'Hind Siliguri', 'Inter', system-ui, sans-serif",
  generalFontSize: localStorage.getItem("qbp_general_font_size") || "16px",
  isAdmin: sessionStorage.getItem("qbp_is_admin") === "1",
  classes: [], subjects: [], chapters: [], topics: [],
  questions: [], pendingQuestions: [], leaderboard: [], adminLoginLogs: [],
  boards: [], sources: [], papers: [], uploadLogs: [],
  tab: "classes", viewMode: "table",
  selectedIds: new Set(), manualSelectedIds: new Set(),
  drill: { classId: null, subjectId: null, chapterId: null, type: null },
  pendingBulk: { rows: [], type: "MCQ", isPolyBulk: false, fileName: "" },
  paperMode: "CQ_MCQ", paperOutputMode: "question",
  showAnswerSheet: false, paperQuestions: [], manualBreaks: new Set(),
  paperLogo: "", replacingIndex: null,
  editingSolutionSteps: [],
  mock: { candidateName: "", chapterLabel: "", questions: [], answers: {}, secondsLeft: 0, timerId: null }
};

const PUBLIC_VIEWS = ["dashboard", "bank", "mocktest", "paper"];
const TYPES = ["MCQ", "CQ", "Short Question", "Broad Question", "Image-based Question"];
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clsName = id => S.classes.find(x => String(x.id) === String(id))?.name || "—";
const subjName = id => S.subjects.find(x => String(x.id) === String(id))?.name || "—";
const chapName = id => S.chapters.find(x => String(x.id) === String(id))?.name || "—";

const BN_DIGITS = ["০","১","২","৩","৪","৫","৬","৭","৮","৯"];
function formatSerialNum(num, style) {
  if (style === "bn") return String(num).replace(/\d/g, d => BN_DIGITS[Number(d)]);
  return String(num);
}
function getOptLabel(idx, style) {
  if (style === "bn") return `(${["ক","খ","গ","ঘ"][idx] || String.fromCharCode(65 + idx)})`;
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

/* Escape HTML but keep $...$ and $$...$$ math intact */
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

/* ---------------- Toast queue ---------------- */
let toastQueue = [], toastBusy = false;
function msg(t) { toastQueue.push(t); if (!toastBusy) flushToast(); }
function flushToast() {
  const t = toastQueue.shift();
  if (!t) { toastBusy = false; return; }
  toastBusy = true;
  const x = $("toast");
  if (!x) { toastBusy = false; return; }
  x.textContent = t;
  x.classList.add("show");
  setTimeout(() => { x.classList.remove("show"); setTimeout(flushToast, 250); }, 3600);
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

/* ============================================================
   MATH EDITOR ENGINE
   ============================================================ */
const ME_SYMBOLS = {
  "Fractions": [
    ["\\frac{a}{b}", "a/b"], ["\\dfrac{a}{b}", "a/b"], ["\\binom{n}{k}", "nCk"]
  ],
  "Roots & Powers": [
    ["\\sqrt{x}", "√"], ["\\sqrt[n]{x}", "n√"], ["x^{2}", "x²"], ["x^{n}", "xⁿ"], ["x_{i}", "xᵢ"]
  ],
  "Calculus": [
    ["\\int", "∫"], ["\\int_{a}^{b}", "∫ᵃᵇ"], ["\\iint", "∬"], ["\\oint", "∮"],
    ["\\frac{d}{dx}", "d/dx"], ["\\frac{\\partial}{\\partial x}", "∂/∂x"],
    ["\\lim_{x \\to \\infty}", "lim"], ["\\sum_{i=1}^{n}", "∑"], ["\\prod", "∏"], ["\\infty", "∞"]
  ],
  "Greek": [
    ["\\alpha", "α"], ["\\beta", "β"], ["\\gamma", "γ"], ["\\delta", "δ"],
    ["\\epsilon", "ε"], ["\\theta", "θ"], ["\\lambda", "λ"], ["\\mu", "μ"],
    ["\\pi", "π"], ["\\rho", "ρ"], ["\\sigma", "σ"], ["\\tau", "τ"],
    ["\\phi", "φ"], ["\\omega", "ω"], ["\\Delta", "Δ"], ["\\Omega", "Ω"]
  ],
  "Operators": [
    ["\\pm", "±"], ["\\mp", "∓"], ["\\times", "×"], ["\\div", "÷"],
    ["\\cdot", "·"], ["\\leq", "≤"], ["\\geq", "≥"], ["\\neq", "≠"],
    ["\\approx", "≈"], ["\\equiv", "≡"], ["\\propto", "∝"]
  ],
  "Arrows": [
    ["\\rightarrow", "→"], ["\\leftarrow", "←"], ["\\leftrightarrow", "↔"],
    ["\\Rightarrow", "⇒"], ["\\Leftarrow", "⇐"], ["\\leftrightarrow", "⇔"],
    ["\\uparrow", "↑"], ["\\downarrow", "↓"], ["\\rightleftharpoons", "⇌"]
  ],
  "Sets & Logic": [
    ["\\in", "∈"], ["\\notin", "∉"], ["\\subset", "⊂"], ["\\supset", "⊃"],
    ["\\cup", "∪"], ["\\cap", "∩"], ["\\emptyset", "∅"], ["\\forall", "∀"],
    ["\\exists", "∃"], ["\\neg", "¬"], ["\\land", "∧"], ["\\lor", "∨"]
  ],
  "Matrices": [
    ["\\begin{pmatrix} a & b \\\\ c & d \\end{pmatrix}", "( )"],
    ["\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}", "[ ]"],
    ["\\begin{vmatrix} a & b \\\\ c & d \\end{vmatrix}", "| |"],
    ["\\begin{cases} a & x > 0 \\\\ b & x < 0 \\end{cases}", "cases"]
  ],
  "Trig & Log": [
    ["\\sin", "sin"], ["\\cos", "cos"], ["\\tan", "tan"],
    ["\\csc", "csc"], ["\\sec", "sec"], ["\\cot", "cot"],
    ["\\log", "log"], ["\\ln", "ln"], ["e^{x}", "eˣ"]
  ]
};

class MathEditor {
  constructor(containerId, initialValue, options = {}) {
    this.containerId = containerId;
    this.value = initialValue || "";
    this.autoMath = options.autoMath !== false;
    this.placeholder = options.placeholder || "এখানে প্রশ্ন বা সমাধান লিখুন... $x^2 + \\frac{a}{b}$";
    this.rows = options.rows || 6;
    this.onChange = options.onChange || (() => {});
    this._activeTab = "write";
    this.symbolPopup = null;
    this._render();
  }

  _render() {
    const root = document.getElementById(this.containerId);
    if (!root) return;
    root.innerHTML = `
      <div class="math-editor">
        <div class="me-tabs">
          <button type="button" class="me-tab active" data-tab="write">✍️ লিখুন</button>
          <button type="button" class="me-tab" data-tab="preview">👁 প্রিভিউ</button>
          <button type="button" class="me-tab" data-tab="fix">🔧 ফিক্স ম্যাথ</button>
          <div class="me-tab-spacer"></div>
          <label class="me-auto-toggle" title="Auto-wrap math in $ ... $">
            <input type="checkbox" ${this.autoMath ? "checked" : ""} data-role="autoMath"> Auto-math
          </label>
        </div>
        <div class="me-toolbar" data-role="toolbar">${this._buildToolbar()}</div>
        <div class="me-body active" data-tab="write">
          <textarea class="me-textarea" data-role="input" rows="${this.rows}" placeholder="${esc(this.placeholder)}">${esc(this.value)}</textarea>
        </div>
        <div class="me-body" data-tab="preview">
          <div class="me-preview" data-role="preview"></div>
        </div>
        <div class="me-body" data-tab="fix">
          <div class="me-fix" data-role="fix"></div>
        </div>
      </div>
    `;
    this.textarea = root.querySelector('[data-role="input"]');
    this.previewEl = root.querySelector('[data-role="preview"]');
    this.fixEl = root.querySelector('[data-role="fix"]');
    this.toolbarEl = root.querySelector('[data-role="toolbar"]');
    this.autoToggle = root.querySelector('[data-role="autoMath"]');

    this.textarea.oninput = () => {
      this.value = this.textarea.value;
      this.onChange(this.value);
      if (this._activeTab === "preview") this._renderPreview();
      if (this._activeTab === "fix") this._renderFix();
    };
    this.autoToggle.onchange = () => { this.autoMath = this.autoToggle.checked; };
    this._bindTabs(root);
    this._bindToolbar();
    this._renderPreview();
  }

  _buildToolbar() {
    const group = (title, buttons) => `
      <div class="me-tb-group" title="${title}">
        ${buttons.map(([cmd, label, cls]) => `<button type="button" class="me-tb-btn ${cls||""}" data-cmd="${esc(cmd)}" title="${esc(cmd)}">${label}</button>`).join("")}
      </div>`;
    return [
      group("Basic math", [["x^{2}", "x²"], ["x_{2}", "x₂"], ["\\frac{a}{b}", "a/b"], ["\\sqrt{x}", "√"], ["\\sqrt[n]{x}", "n√"], ["\\pm", "±"]]),
      group("Calculus", [["\\int_{a}^{b}", "∫"], ["\\sum_{i=1}^{n}", "∑"], ["\\prod", "∏"], ["\\lim", "lim"], ["\\frac{d}{dx}", "d/dx"], ["\\infty", "∞"]]),
      group("Greek", [["\\alpha", "α"], ["\\beta", "β"], ["\\theta", "θ"], ["\\lambda", "λ"], ["\\pi", "π"], ["\\Delta", "Δ"], ["\\Omega", "Ω"]]),
      group("Relations", [["\\leq", "≤"], ["\\geq", "≥"], ["\\neq", "≠"], ["\\approx", "≈"], ["\\propto", "∝"]]),
      group("Arrows", [["\\rightarrow", "→"], ["\\Rightarrow", "⇒"], ["\\rightleftharpoons", "⇌"], ["\\uparrow", "↑"], ["\\downarrow", "↓"]]),
      `<div class="me-tb-group">
        <button type="button" class="me-tb-btn wide me-symbols-trigger" data-role="openSymbols" title="সব চিহ্ন">∑ Symbols</button>
        <button type="button" class="me-tb-btn fix wide" data-role="quickFix" title="অটো-ফিক্স ম্যাথ">🔧 Fix</button>
      </div>`
    ].join("");
  }

  _bindTabs(root) {
    root.querySelectorAll(".me-tab").forEach(tab => {
      tab.onclick = () => {
        this._activeTab = tab.dataset.tab;
        root.querySelectorAll(".me-tab").forEach(t => t.classList.toggle("active", t === tab));
        root.querySelectorAll(".me-body").forEach(b => b.classList.toggle("active", b.dataset.tab === this._activeTab));
        if (this._activeTab === "preview") this._renderPreview();
        if (this._activeTab === "fix") this._renderFix();
      };
    });
  }

  _bindToolbar() {
    this.toolbarEl.querySelectorAll("[data-cmd]").forEach(btn => {
      btn.onclick = () => this._insertAtCursor(btn.dataset.cmd);
    });
    const symbolsBtn = this.toolbarEl.querySelector('[data-role="openSymbols"]');
    if (symbolsBtn) symbolsBtn.onclick = (e) => this._openSymbols(e);
    const quickFixBtn = this.toolbarEl.querySelector('[data-role="quickFix"]');
    if (quickFixBtn) quickFixBtn.onclick = () => this._quickFix();
  }

  _insertAtCursor(cmd) {
    const ta = this.textarea;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const before = ta.value.slice(0, start);
    const selected = ta.value.slice(start, end);
    const after = ta.value.slice(end);

    let insert = cmd;
    const isMathCmd = /\\|[\^_]|\{.*\}/.test(cmd);
    const insideMath = this._isInsideMath(before);

    if (isMathCmd && this.autoMath && !insideMath) {
      if (selected) insert = insert.replace(/[a-z]/i, selected);
      insert = `$${insert}$`;
    } else if (selected && !/[a-z]/i.test(cmd.replace(/\\[a-zA-Z]+/g, ""))) {
      insert = cmd + selected + cmd;
    }

    ta.value = before + insert + after;
    const newPos = start + insert.length;
    ta.focus();
    ta.setSelectionRange(newPos, newPos);
    this.value = ta.value;
    this.onChange(this.value);
    if (this._activeTab === "preview") this._renderPreview();
  }

  _isInsideMath(str) {
    const dollars = (str.match(/\$/g) || []).length;
    return dollars % 2 === 1;
  }

  _openSymbols(e) {
    if (this.symbolPopup) { this.symbolPopup.remove(); this.symbolPopup = null; return; }
    const popup = document.createElement("div");
    popup.className = "me-symbols-popup";
    popup.innerHTML = Object.entries(ME_SYMBOLS).map(([section, items]) => `
      <div class="me-sym-section">
        <div class="me-sym-section-title">${section}</div>
        <div class="me-sym-grid">
          ${items.map(([cmd, label]) => `<button type="button" class="me-sym-btn" data-cmd="${esc(cmd)}" title="${esc(cmd)}">${label}</button>`).join("")}
        </div>
      </div>
    `).join("");
    document.body.appendChild(popup);
    const rect = e.target.getBoundingClientRect();
    popup.style.left = Math.min(window.innerWidth - 460, Math.max(10, rect.left)) + "px";
    popup.style.top = (rect.bottom + 6) + "px";
    popup.querySelectorAll(".me-sym-btn").forEach(btn => {
      btn.onclick = () => {
        this._insertAtCursor(btn.dataset.cmd);
      };
    });
    const close = (ev) => {
      if (!popup.contains(ev.target) && ev.target !== e.target) {
        popup.remove();
        this.symbolPopup = null;
        document.removeEventListener("mousedown", close);
      }
    };
    setTimeout(() => document.addEventListener("mousedown", close), 10);
    this.symbolPopup = popup;
  }

  _quickFix() {
    const { issues, fixed } = this._analyzeFix(this.value);
    if (!issues.length) { msg("✅ কোনো সমস্যা নেই।"); return; }
    this.textarea.value = fixed;
    this.value = fixed;
    this.onChange(fixed);
    this._renderPreview();
    this._renderFix();
    msg(`✅ ${issues.length}টি সমস্যা ঠিক করা হয়েছে।`);
  }

  _renderPreview() {
    if (!this.previewEl) return;
    const html = this._renderMathHtml(this.value || "<em style='color:#94a3b8'>লিখুন...</em>");
    this.previewEl.innerHTML = html.replace(/\n/g, "<br>");
    this._katexRender(this.previewEl);
  }

  _renderMathHtml(str) {
    const s = String(str);
    const parts = [];
    const regex = /\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g;
    let last = 0, m;
    while ((m = regex.exec(s)) !== null) {
      if (m.index > last) parts.push(esc(s.slice(last, m.index)));
      parts.push(m[0]);
      last = m.index + m[0].length;
    }
    if (last < s.length) parts.push(esc(s.slice(last)));
    return parts.join("");
  }

  _katexRender(el) {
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

  _analyzeFix(text) {
    const issues = [];
    let fixed = text || "";

    const singleDollars = (fixed.match(/(?<!\\)\$/g) || []).length;
    if (singleDollars % 2 !== 0) {
      issues.push({ icon: "💰", issue: "Unbalanced $ delimiters", detail: `${singleDollars} odd count` });
      fixed += "$";
    }

    const doubleDollars = (fixed.match(/\$\$/g) || []).length;
    if (doubleDollars % 2 !== 0) {
      issues.push({ icon: "💰", issue: "Unbalanced $$ delimiters", detail: `${doubleDollars} odd count` });
      fixed += "$$";
    }

    const mathCmdRe = /\\(frac|sqrt|int|sum|prod|lim|alpha|beta|gamma|delta|theta|lambda|mu|pi|sigma|omega|Delta|Omega|cdot|times|div|pm|mp|leq|geq|neq|approx|infty|partial|nabla|rightleftharpoons|rightarrow|leftarrow|Rightarrow|Leftarrow|Leftrightarrow)(\{[^}]*\}|_[^ ]|\^[^ ])?/g;
    const strippedTmp = fixed.replace(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g, "");
    let cmdCount = 0, m;
    while ((m = mathCmdRe.exec(strippedTmp)) !== null) cmdCount++;
    if (cmdCount > 0) {
      issues.push({ icon: "⚗️", issue: "LaTeX commands outside $ ... $", detail: `${cmdCount} command(s)` });
      fixed = this._wrapBareMathCommands(fixed);
    }

    const uniMap = { "⁰":"0","¹":"1","²":"2","³":"3","⁴":"4","⁵":"5","⁶":"6","⁷":"7","⁸":"8","⁹":"9" };
    let hasUni = false;
    Object.keys(uniMap).forEach(k => { if (fixed.includes(k)) hasUni = true; });
    if (hasUni) {
      issues.push({ icon: "🔢", issue: "Unicode superscripts (x²)", detail: "converted to $x^{2}$" });
      fixed = fixed.replace(/([A-Za-z0-9])([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/g, (_, base, sup) => {
        const n = sup.split("").map(c => uniMap[c] || c).join("");
        return `$${base}^{${n}}$`;
      });
    }

    if (/sqrt\s*\(/.test(fixed)) {
      issues.push({ icon: "√", issue: "Plain sqrt(x)", detail: "converted to $\\sqrt{x}$" });
      fixed = fixed.replace(/sqrt\s*\(([^)]+)\)/g, (_, inner) => `$\\sqrt{${inner}}$`);
    }

    const mathBlocks = fixed.match(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g) || [];
    mathBlocks.forEach((block, idx) => {
      const open = (block.match(/\{/g) || []).length;
      const close = (block.match(/\}/g) || []).length;
      if (open !== close) {
        issues.push({ icon: "{}", issue: "Mismatched braces in math block", detail: `block #${idx+1}: ${open} { vs ${close} }` });
        if (open > close) fixed = fixed.replace(block, block + "}".repeat(open - close));
      }
    });

    if (/\$\$?[^$]*\\\\[a-zA-Z]+[^$]*\$\$?/.test(fixed)) {
      issues.push({ icon: "\\\\", issue: "Double-escaped command (\\\\frac)", detail: "converted to \\frac" });
      fixed = fixed.replace(/(\$\$?[^$]*?)\\\\([a-zA-Z]+)/g, (_, pre, cmd) => pre + "\\" + cmd);
    }

    const bareExpRe = /(?<![$\w])([A-Za-z])\^(\{[^}]+\}|\d+)(?![$])/g;
    const tmpBare = fixed.replace(/\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g, "");
    if (bareExpRe.test(tmpBare)) {
      issues.push({ icon: "$", issue: "Bare x^n outside math", detail: "wrapped with $...$" });
      fixed = fixed.replace(/(?<![$\w])([A-Za-z])\^(\{[^}]+\}|\d+)(?![$])/g, (_, base, exp) => `$${base}^{${exp.replace(/[{}]/g, "")}}$`);
    }

    return { issues, fixed };
  }

  _wrapBareMathCommands(text) {
    const parts = [];
    const regex = /\$\$[\s\S]+?\$\$|\$[^$\n]+?\$/g;
    let last = 0, m;
    while ((m = regex.exec(text)) !== null) {
      if (m.index > last) parts.push({ text: text.slice(last, m.index), math: false });
      parts.push({ text: m[0], math: true });
      last = m.index + m[0].length;
    }
    if (last < text.length) parts.push({ text: text.slice(last), math: false });
    const cmdRe = /\\[a-zA-Z]+(?:\{[^}]*\})?(?:_[^\s]|\^[^\s])?/g;
    return parts.map(p => {
      if (p.math) return p.text;
      return p.text.replace(cmdRe, (mm) => `$${mm}$`);
    }).join("");
  }

  _renderFix() {
    if (!this.fixEl) return;
    const { issues, fixed } = this._analyzeFix(this.value);
    if (!issues.length) {
      this.fixEl.innerHTML = `<div class="me-fix-summary ok">✅ কোনো সমস্যা পাওয়া যায়নি। ম্যাথ ঠিক আছে।</div>`;
      return;
    }
    this.fixEl.innerHTML = `
      <div class="me-fix-summary problems">
        ⚠️ ${issues.length}টি সমস্যা পাওয়া গেছে — "Apply All Fixes" চাপলে স্বয়ংক্রিয়ভাবে ঠিক হবে।
      </div>
      <ul class="me-fix-list">
        ${issues.map(it => `
          <li>
            <span class="fix-icon">${it.icon}</span>
            <div class="fix-body">
              <div class="fix-issue">${esc(it.issue)}</div>
              <div class="fix-detail">${esc(it.detail)}</div>
            </div>
          </li>`).join("")}
      </ul>
      <div class="me-fix-actions">
        <button type="button" class="me-fix-apply" id="meFixApplyBtn">🔧 Apply All Fixes</button>
      </div>
    `;
    const applyBtn = this.fixEl.querySelector("#meFixApplyBtn");
    if (applyBtn) applyBtn.onclick = () => {
      this.textarea.value = fixed;
      this.value = fixed;
      this.onChange(fixed);
      this._renderFix();
      this._renderPreview();
      msg(`✅ ${issues.length}টি সমস্যা ঠিক হয়েছে।`);
    };
  }
}

/* ============================================================
   SOLUTION CARD RENDERER
   ============================================================ */
function renderSolutionHtml(q, { showIfEmpty = false } = {}) {
  const sol = q?.solution || {};
  const hasSteps = Array.isArray(sol.steps) && sol.steps.length > 0;
  const hasAny = sol.given || sol.formula || hasSteps || sol.finalAnswer || sol.note;
  if (!hasAny && !showIfEmpty) {
    if (q?.explanation) {
      return `<div class="solution-card">
        <div class="solution-card-header">
          <span class="sol-icon">💡</span>
          <span class="sol-title">ব্যাখ্যা (Explanation)</span>
        </div>
        <div class="solution-body">
          <div class="sol-given">${escWithMath(q.explanation).replace(/\n/g, "<br>")}</div>
        </div>
      </div>`;
    }
    return "";
  }

  let html = `<div class="solution-card">
    <div class="solution-card-header">
      <span class="sol-icon">🧮</span>
      <span class="sol-title">বিস্তারিত সমাধান (Detailed Solution)</span>
    </div>
    <div class="solution-body">`;

  if (sol.given) {
    html += `<div class="sol-section">
      <span class="sol-section-label given">দেওয়া আছে / Given</span>
      <div class="sol-given">${escWithMath(sol.given).replace(/\n/g, "<br>")}</div>
    </div>`;
  }
  if (sol.formula) {
    html += `<div class="sol-section">
      <span class="sol-section-label formula">সূত্র / Formula</span>
      <div class="sol-formula">${escWithMath(sol.formula).replace(/\n/g, "<br>")}</div>
    </div>`;
  }
  if (hasSteps) {
    html += `<div class="sol-section">
      <span class="sol-section-label solution">ধাপে ধাপে সমাধান / Step-by-Step</span>
      <div class="sol-steps">`;
    sol.steps.forEach((st, idx) => {
      const label = st.label || `Step ${idx + 1}`;
      html += `<div class="sol-step">
        <div class="sol-step-label">${esc(label)}</div>
        <div class="sol-step-text">${escWithMath(st.text || "").replace(/\n/g, "<br>")}</div>
      </div>`;
    });
    html += `</div></div>`;
  }
  if (sol.finalAnswer) {
    html += `<div class="sol-final">
      <span class="sol-final-icon">✅</span>
      <div class="sol-final-content"><b>চূড়ান্ত উত্তর:</b> ${escWithMath(sol.finalAnswer)}</div>
    </div>`;
  }
  if (sol.note) {
    html += `<div class="sol-note"><b>📝 নোট:</b> ${escWithMath(sol.note).replace(/\n/g, "<br>")}</div>`;
  }
  html += `</div></div>`;
  return html;
}

/* ============================================================
   API LAYER
   ============================================================ */
function jsonpRequest(action, data = {}, timeoutMs = 35000) {
  return new Promise((resolve, reject) => {
    const cleanUrl = String(S.api || "").trim();
    if (!cleanUrl) return reject(new Error("Settings থেকে Apps Script URL যুক্ত করুন।"));
    const cb = "qbp_" + Date.now() + "_" + Math.floor(Math.random() * 999999);
    const script = document.createElement("script");
    const payload = encodeURIComponent(JSON.stringify({ action, ...data }));
    const timer = setTimeout(() => { clean(); reject(new Error("API timeout।")); }, timeoutMs);
    function clean() {
      clearTimeout(timer);
      delete window[cb];
      if (script.parentNode) script.remove();
    }
    window[cb] = r => { clean(); r && (r.ok || r.success) ? resolve(r) : reject(new Error(r?.error || r?.message || "API error")); };
    script.onerror = () => { clean(); reject(new Error("Apps Script API সংযোগ করা যায়নি।")); };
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
    if (!S.api) throw new Error("Settings থেকে Apps Script URL যুক্ত করুন।");
    const serialized = JSON.stringify({ action, ...data });
    const encodedLen = encodeURIComponent(serialized).length;

    if (encodedLen <= 4000 && !opts.forcePost) {
      try { return await jsonpRequest(action, data, timeoutMs); }
      catch (jErr) { if (encodedLen > 3000) { /* fall to POST */ } else throw jErr; }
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

/* ============================================================
   ADMIN
   ============================================================ */
async function recordAdminLoginToDB(status) {
  const entry = { id: "adm_log_" + Date.now(), event: "Admin Login", status, time: new Date().toLocaleString("bn-BD") };
  S.adminLoginLogs.unshift(entry);
  S.adminLoginLogs = S.adminLoginLogs.slice(0, 60);
  saveLocalExtras();
  renderAdminLogs();
  if (S.api) { try { await api("saveAdminLog", { log: entry }); } catch (_) {} }
}

function applyAdminState() {
  const logged = S.isAdmin;
  if ($("adminBadge")) { $("adminBadge").textContent = logged ? "🔓 Admin Mode" : "🔒 Public"; $("adminBadge").classList.toggle("ok", logged); }
  if ($("sidebarAdminBtn")) $("sidebarAdminBtn").textContent = logged ? "🔒 অ্যাডমিন লগআউট" : "🔐 অ্যাডমিন লগইন";
  if ($("topAdminToggleBtn")) $("topAdminToggleBtn").textContent = logged ? "🔒 লগআউট" : "🔐 অ্যাডমিন লগইন";
  if ($("adminMenuSection")) $("adminMenuSection").classList.toggle("hidden", !logged);
  document.querySelectorAll(".admin-only-ui").forEach(el => el.classList.toggle("hidden", !logged));
  if ($("sidePendingCount")) $("sidePendingCount").textContent = S.pendingQuestions.length;

  const activeViewEl = document.querySelector(".view.active");
  const activeViewName = activeViewEl ? activeViewEl.id.replace("view-", "") : "dashboard";
  if (!logged && !PUBLIC_VIEWS.includes(activeViewName)) nav("dashboard");

  renderBank();
  renderPendingQueue();
  renderAdminLogs();
}

function openAdminLoginModal() {
  if (S.isAdmin) {
    S.isAdmin = false;
    sessionStorage.removeItem("qbp_is_admin");
    applyAdminState();
    msg("অ্যাডমিন লগআউট সম্পন্ন।");
    return;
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
    if (pw === getAdminPass()) {
      S.isAdmin = true;
      sessionStorage.setItem("qbp_is_admin", "1");
      $("adminLoginModal").classList.add("hidden");
      await recordAdminLoginToDB("Success");
      applyAdminState();
      msg("অ্যাডমিন প্যানেল আনলক হয়েছে!");
    } else {
      await recordAdminLoginToDB("Failed");
      msg("ভুল পাসওয়ার্ড!");
    }
  };
}

function conn(ok, t) {
  if ($("status")) { $("status").textContent = t; $("status").classList.toggle("ok", ok); }
  if ($("sideStatus")) { $("sideStatus").textContent = ok ? "সংযুক্ত" : "সংযুক্ত নয়"; $("sideStatus").classList.toggle("ok", ok); }
}

/* ============================================================
   BOOTSTRAP + NAV
   ============================================================ */
async function refresh() {
  loadLocalExtras();
  if (!S.api) { conn(false, "সংযুক্ত নয়"); renderAll(); return false; }
  try {
    const r = await api("bootstrap", {}, { showLoader: S.questions.length === 0 });
    Object.assign(S, r.data || {});
    loadLocalExtras();
    renderAll();
    conn(true, "Google Sheets সংযুক্ত");
    if ($("sideCounts")) $("sideCounts").textContent = `${S.questions.length} প্রশ্ন • ${S.classes.length} শ্রেণি`;
    if ($("connectMsg")) $("connectMsg").textContent = `সফলভাবে সংযুক্ত (v${r.version || "4.0"})। মোট ${S.questions.length}টি প্রশ্ন লোড হয়েছে।`;
    return true;
  } catch (e) {
    conn(false, "সংযোগ ব্যর্থ");
    if ($("connectMsg")) $("connectMsg").textContent = e.message;
    renderAll();
    if (S.isAdmin) msg(e.message);
    return false;
  }
}

function nav(v) {
  if (!S.isAdmin && !PUBLIC_VIEWS.includes(v)) {
    msg("এই অংশ শুধুমাত্র অ্যাডমিনের জন্য।");
    return;
  }
  document.querySelectorAll(".view").forEach(x => x.classList.remove("active"));
  if ($("view-" + v)) $("view-" + v).classList.add("active");
  document.querySelectorAll(".nav").forEach(x => x.classList.toggle("active", x.dataset.view === v));
  const titles = {
    dashboard: "হোম / ড্যাশবোর্ড", bank: "প্রশ্ন ব্যাংক", mocktest: "মডেল টেস্ট",
    paper: "প্রশ্নপত্র", entry: "প্রশ্ন যুক্ত ও বাল্ক আপলোড",
    pending: "পেন্ডিং অনুমোদন", setup: "একাডেমিক সেটআপ",
    settings: "সেটিংস, ফন্ট ও পাসওয়ার্ড"
  };
  if ($("crumb")) $("crumb").textContent = titles[v] || v;
  if ($("sidebar")) $("sidebar").classList.remove("open");
  if (v === "paper") {
    renderPaperSelectors(); renderManualFilters(); renderManualCards();
    syncModeInputs(); updatePaperTopBadges();
  }
}

document.querySelectorAll("[data-view]").forEach(x => x.onclick = () => nav(x.dataset.view));
if ($("menu")) $("menu").onclick = () => $("sidebar").classList.toggle("open");
if ($("refreshBtn")) $("refreshBtn").onclick = () => refresh();

/* ============================================================
   RENDERERS
   ============================================================ */
function renderAll() {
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
  applyGeneralFont(S.generalFont, S.generalFontSize);
  if ($("apiUrlInput")) $("apiUrlInput").value = S.api;
}

function renderAutoScrollRecentQuestions() {
  const track = $("autoScrollTrack");
  if (!track) return;
  if ($("dashQCountBadge")) $("dashQCountBadge").textContent = `${S.questions.length} প্রশ্ন`;
  const recent = S.questions.slice(-8).reverse();
  if (!recent.length) { track.innerHTML = `<div class="empty">এখনো কোনো প্রশ্ন যুক্ত হয়নি।</div>`; return; }
  const html = recent.map((q, idx) => `
    <div class="scroll-q-item">
      <b>${formatSerialNum(idx + 1, "bn")}. ${esc(q.text).slice(0, 120)}</b>
      <small>${[q.type || "MCQ", clsName(q.classId), subjName(q.subjectId), chapName(q.chapterId)].filter(x => x && x !== "—").map(esc).join(" • ")}</small>
    </div>`).join("");
  track.innerHTML = html + html;
  renderMath(track);
}

function renderDashboardLeaderboard() {
  const box = $("dashLeaderboardList");
  if (!box) return;
  const top = [...S.leaderboard].sort((a,b) => b.pct - a.pct || b.score - a.score).slice(0, 6);
  if (!top.length) { box.innerHTML = `<div class="empty">এখনো কেউ মডেল টেস্ট সম্পন্ন করেনি।</div>`; return; }
  box.innerHTML = top.map((row, idx) => `
    <div class="recent-item">
      <div><b>#${formatSerialNum(idx + 1, "bn")} ${esc(row.name)}</b><small>${esc(row.scope)} • ${esc(row.date)}</small></div>
      <span class="badge">${formatSerialNum(row.score,"bn")}/${formatSerialNum(row.total,"bn")} (${formatSerialNum(row.pct,"bn")}%)</span>
    </div>`).join("");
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
}

function renderDrilldown() {
  const { classId, subjectId, chapterId, type } = S.drill;
  const crumb = $("drillBreadcrumb");
  const box = $("drillContent");
  if (!crumb || !box) return;
  let crumbsHtml = `<button class="chip-btn ${!classId ? "active" : ""}" onclick="resetDrill()">সব শ্রেণি</button>`;
  if (classId) crumbsHtml += `<span>›</span><button class="chip-btn ${!subjectId ? "active" : ""}" onclick="setDrillClass('${classId}')">${esc(clsName(classId))}</button>`;
  if (subjectId) crumbsHtml += `<span>›</span><button class="chip-btn ${!chapterId ? "active" : ""}" onclick="setDrillSubject('${subjectId}')">${esc(subjName(subjectId))}</button>`;
  if (chapterId) crumbsHtml += `<span>›</span><button class="chip-btn ${!type ? "active" : ""}" onclick="setDrillChapter('${chapterId}')">${esc(chapName(chapterId))}</button>`;
  if (type) crumbsHtml += `<span>›</span><button class="chip-btn active">${esc(type)}</button>`;
  crumb.innerHTML = crumbsHtml;

  if (!classId) {
    if (!S.classes.length) { box.innerHTML = `<div class="empty">কোনো শ্রেণি নেই।</div>`; return; }
    box.innerHTML = S.classes.map(c => {
      const qCount = S.questions.filter(q => String(q.classId) === String(c.id)).length;
      return `<div class="drill-card" onclick="setDrillClass('${c.id}')">
        <div><b>🎓 ${esc(c.name)}</b><br><small>${esc(c.level || "Academic")}</small></div>
        <span class="dc-count">${qCount}</span>
      </div>`;
    }).join("");
  } else if (!subjectId) {
    const subs = S.subjects.filter(s => !s.classId || String(s.classId) === String(classId));
    box.innerHTML = subs.length ? subs.map(s => {
      const cnt = S.questions.filter(q => String(q.classId) === String(classId) && String(q.subjectId) === String(s.id)).length;
      return `<div class="drill-card" onclick="setDrillSubject('${s.id}')">
        <div><b>📘 ${esc(s.name)}</b></div><span class="dc-count">${cnt}</span>
      </div>`;
    }).join("") : `<div class="empty">বিষয় নেই।</div>`;
  } else if (!chapterId) {
    const chaps = S.chapters.filter(ch => String(ch.subjectId) === String(subjectId));
    box.innerHTML = chaps.length ? chaps.map(ch => {
      const cnt = S.questions.filter(q => String(q.chapterId) === String(ch.id)).length;
      return `<div class="drill-card" onclick="setDrillChapter('${ch.id}')">
        <div><b>📑 ${esc(ch.name)}</b></div><span class="dc-count">${cnt}</span>
      </div>`;
    }).join("") : `<div class="empty">অধ্যায় নেই।</div>`;
  } else if (!type) {
    box.innerHTML = TYPES.map(t => {
      const cnt = S.questions.filter(q => String(q.chapterId) === String(chapterId) && q.type === t).length;
      return `<div class="drill-card" onclick="setDrillType('${t}')">
        <div><b>📌 ${esc(t)}</b></div><span class="dc-count">${cnt}</span>
      </div>`;
    }).join("");
  } else {
    const qs = S.questions.filter(q => String(q.chapterId) === String(chapterId) && q.type === type);
    box.innerHTML = qs.length ? qs.map((q, idx) => `<div class="recent-item">
      <div><b>${idx + 1}. ${esc(q.text)}</b><small>${q.marks || 1} নম্বর</small></div>
      <div class="rowgap">
        <button class="actionbtn" onclick="openViewQ('${q.id}')">দেখুন</button>
        <button class="actionbtn" onclick="addSingleToPaper('${q.id}')">+ প্রশ্নপত্র</button>
      </div>
    </div>`).join("") : `<div class="empty">প্রশ্ন নেই।</div>`;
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
    $("recentQuestionsList").innerHTML = rq.length ? rq.map(q => `<div class="recent-item">
      <div><b>${esc(q.text).slice(0, 95)}</b><small>${esc(q.type)} • ${esc(clsName(q.classId))}</small></div>
      <span class="badge">${q.marks || 1}</span>
    </div>`).join("") : `<div class="empty">প্রশ্ন নেই।</div>`;
  }
  if ($("recentPapersList")) {
    const rp = S.papers.slice(-6).reverse();
    $("recentPapersList").innerHTML = rp.length ? rp.map(p => `<div class="recent-item">
      <div><b>${esc(p.title)}</b><small>${esc(clsName(p.classId))} • ${esc(subjName(p.subjectId))}</small></div>
    </div>`).join("") : `<div class="empty">প্রশ্নপত্র নেই।</div>`;
  }
}

/* ============================================================
   MOCK TEST
   ============================================================ */
function renderMockSelectors() {
  if (!$("mtClass")) return;
  const fill = (el, list, lbl) => {
    const v = el.value;
    el.innerHTML = `<option value="">${lbl}</option>` + list.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
    if (v) el.value = v;
  };
  fill($("mtClass"), S.classes, "সব শ্রেণি");
  fill($("mtSubject"), S.subjects, "সব বিষয়");
  fill($("mtChapter"), S.chapters, "সব অধ্যায়");
}
if ($("mtSubject")) {
  $("mtSubject").onchange = () => {
    const sid = $("mtSubject").value;
    const chaps = S.chapters.filter(c => !sid || String(c.subjectId) === String(sid));
    $("mtChapter").innerHTML = `<option value="">সব অধ্যায়</option>` + chaps.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  };
}
function formatClock(sec) {
  const m = Math.floor(sec / 60), s = sec % 60;
  return `${formatSerialNum(String(m).padStart(2,"0"), "bn")}:${formatSerialNum(String(s).padStart(2,"0"), "bn")}`;
}

if ($("startMockTestBtn")) {
  $("startMockTestBtn").onclick = () => {
    const name = ($("mtCandidateName").value || "").trim();
    if (!name) return msg("আগে নাম লিখুন।");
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
    if (!pool.length) return msg("MCQ প্রশ্ন নেই।");
    const picked = shuffle(pool).slice(0, Math.min(count, pool.length));
    S.mock = { candidateName: name, chapterLabel: chap ? chapName(chap) : (sub ? subjName(sub) : "সব অধ্যায়"), questions: picked, answers: {}, secondsLeft: mins * 60, timerId: null };
    $("mockConfigCard").classList.add("hidden");
    $("mockResultCard").classList.add("hidden");
    $("mockExamArena").classList.remove("hidden");
    $("mockExamTitle").textContent = `মডেল টেস্ট — ${S.mock.chapterLabel}`;
    $("mockExamMeta").textContent = `পরীক্ষার্থী: ${name} • ${picked.length}টি প্রশ্ন`;
    renderMockArena();
    if (S.mock.timerId) clearInterval(S.mock.timerId);
    $("mockTimerBadge").textContent = `⏳ ${formatClock(S.mock.secondsLeft)}`;
    S.mock.timerId = setInterval(() => {
      S.mock.secondsLeft--;
      if (S.mock.secondsLeft <= 0) { $("mockTimerBadge").textContent = "⏳ ০০:০০"; submitMockExam(true); }
      else $("mockTimerBadge").textContent = `⏳ ${formatClock(S.mock.secondsLeft)}`;
    }, 1000);
  };
}

function renderMockArena() {
  if (!$("mockQuestionsList")) return;
  $("mockQuestionsList").innerHTML = S.mock.questions.map((q, qIdx) => {
    const chosen = S.mock.answers[qIdx];
    return `<div class="modern-q-card">
      <div class="mock-q-top">
        <span class="mock-q-num">প্রশ্ন ${formatSerialNum(qIdx+1,"bn")}</span>
        <span class="badge">${esc(chapName(q.chapterId) || "MCQ")}</span>
      </div>
      <div class="mock-q-stem-middle">${escWithMath(q.text).replace(/\n/g,"<br>")}</div>
      <div class="mock-opts-readable-grid">
        ${q.options.map((opt,oIdx) => `<button type="button" class="mock-opt-readable-btn ${chosen===oIdx?'selected':''}" onclick="selectMockOption(${qIdx},${oIdx})">
          <b>${getOptLabel(oIdx,"bn")}</b> <span>${escWithMath(opt.text)}</span>
        </button>`).join("")}
      </div>
    </div>`;
  }).join("");
  renderMath($("mockQuestionsList"));
}
window.selectMockOption = (qIdx, oIdx) => { S.mock.answers[qIdx] = oIdx; renderMockArena(); };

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
      ? `<span class="badge" style="background:#fef3c7;color:#92400e">উত্তর দেওয়া হয়নি</span>`
      : isRight
        ? `<span class="badge" style="background:#dcfce7;color:#166534">সঠিক ✓</span>`
        : `<span class="badge" style="background:#fee2e2;color:#991b1b">ভুল ✕</span>`;
    const solHtml = renderSolutionHtml(q);
    return `<div class="modern-q-card">
      <div class="mock-q-top">
        <span class="mock-q-num">প্রশ্ন ${formatSerialNum(qIdx+1,"bn")}</span>
        ${statusBadge}
      </div>
      <div class="mock-q-stem-middle">${escWithMath(q.text).replace(/\n/g,"<br>")}</div>
      <div class="mock-opts-readable-grid">
        ${q.options.map((opt,oIdx) => {
          let cls = "mock-opt-readable-btn";
          if (oIdx === effectiveRight) cls += " correct";
          else if (pick === oIdx) cls += " wrong";
          return `<div class="${cls}"><b>${getOptLabel(oIdx,"bn")}</b> <span>${escWithMath(opt.text)}</span></div>`;
        }).join("")}
      </div>
      ${solHtml || `<div class="iconic-explain-box"><div class="iconic-explain-icon">💡</div><div class="iconic-explain-content"><b>সঠিক উত্তর</b><div><b>${getOptLabel(effectiveRight,"bn")}</b> ${escWithMath(q.options[effectiveRight]?.text||"")}</div></div></div>`}
    </div>`;
  }).join("");
  const total = S.mock.questions.length;
  const pct = total ? Math.round((correct / total) * 100) : 0;
  S.leaderboard.unshift({ name: S.mock.candidateName, scope: S.mock.chapterLabel, score: correct, total, pct, date: new Date().toLocaleString("bn-BD") });
  S.leaderboard = S.leaderboard.slice(0, 60);
  saveLocalExtras(); renderLeaderboard(); renderDashboardLeaderboard();
  $("mockExamArena").classList.add("hidden");
  $("mockResultCard").classList.remove("hidden");
  $("mockScoreSummary").innerHTML = `${auto ? "সময় শেষ। " : ""}<b>${esc(S.mock.candidateName)}</b> • ${formatSerialNum(correct,"bn")}/${formatSerialNum(total,"bn")} (${formatSerialNum(pct,"bn")}%)`;
  $("mockReviewList").innerHTML = reviewHtml;
  renderMath($("mockReviewList"));
}
if ($("submitMockTestBtn")) $("submitMockTestBtn").onclick = () => submitMockExam(false);
if ($("resetMockTestBtn")) $("resetMockTestBtn").onclick = () => {
  if (S.mock.timerId) clearInterval(S.mock.timerId);
  $("mockExamArena").classList.add("hidden");
  $("mockConfigCard").classList.remove("hidden");
};
if ($("retakeMockBtn")) $("retakeMockBtn").onclick = () => {
  $("mockResultCard").classList.add("hidden");
  $("mockConfigCard").classList.remove("hidden");
};

function renderLeaderboard() {
  const body = $("leaderboardBody");
  if (!body) return;
  const sorted = [...S.leaderboard].sort((a,b) => b.pct - a.pct || b.score - a.score);
  if (!sorted.length) { body.innerHTML = `<tr><td colspan="6" style="text-align:center;color:#64748b">কোনো রেকর্ড নেই।</td></tr>`; return; }
  body.innerHTML = sorted.map((r,i) => `<tr>
    <td><b>#${formatSerialNum(i+1,"bn")}</b></td>
    <td><b>${esc(r.name)}</b></td>
    <td>${esc(r.scope)}</td>
    <td>${formatSerialNum(r.score,"bn")} / ${formatSerialNum(r.total,"bn")}</td>
    <td><span class="badge">${formatSerialNum(r.pct,"bn")}%</span></td>
    <td><small>${esc(r.date)}</small></td>
  </tr>`).join("");
}

/* ============================================================
   TEMPLATES + MAPPER
   ============================================================ */
const TEMPLATES = {
  "MCQ": [{ Class:"Class 11", Subject:"Chemistry", Chapter:"Electrochemistry", Question:"১ ফ্যারাডে সমান কত কুলম্ব?", "Option A":"96500 C", "Option B":"9650 C", "Option C":"965 C", "Option D":"9.65 C", "Correct Answer":"A", Explanation:"1 mole electron = 96500 C", Marks:1, Difficulty:"Easy", Board:"Dhaka", Year:2024, Source:"Board Questions", Language:"Bangla" }],
  "MCQ_POLY": [{ Class:"Class 11", Subject:"Chemistry", Chapter:"Electrochemistry", Question:"তড়িৎ বিশ্লেষ্যের ক্ষেত্রে—", "Statement i":"দ্রবণে আয়ন উৎপন্ন করে", "Statement ii":"তড়িৎ পরিবহন করে", "Statement iii":"গলিত অবস্থায় পরিবাহী", Footer:"নিচের কোনটি সঠিক?", "Option A":"i ও ii", "Option B":"i ও iii", "Option C":"ii ও iii", "Option D":"i, ii ও iii", "Correct Answer":"D", Marks:1, Difficulty:"Medium", Board:"Dhaka", Year:2024, Source:"Board Questions", Language:"Bangla" }],
  "CQ": [{ Class:"Class 11", Subject:"Chemistry", Chapter:"Electrochemistry", "Main Question":"Zn | Zn²⁺ || Cu²⁺ | Cu কোষ লক্ষ্য কর।", "Sub Question A":"তড়িৎদ্বার বিভব কী?", "Sub Question B":"লবণ সেতুর ভূমিকা লেখ।", "Sub Question C":"কোষের EMF নির্ণয় কর।", "Sub Question D":"বিক্রিয়া স্বতঃস্ফূর্ত কি না বিশ্লেষণ কর।", Marks:10, Difficulty:"Medium", Board:"Chattogram", Year:2023, Source:"Board Questions", Language:"Bangla" }],
  "Short Question": [{ Class:"Class 10", Subject:"Physics", Chapter:"Motion", Question:"ত্বরণ কাকে বলে?", Marks:2, Difficulty:"Easy", Board:"Rajshahi", Year:2024, Source:"Board Questions", Language:"Bangla" }],
  "Broad Question": [{ Class:"Class 12", Subject:"Chemistry", Chapter:"Organic Chemistry", Question:"বেনজিনের নাইট্রেশন বিক্রিয়ার কৌশল বর্ণনা কর।", Marks:5, Difficulty:"Hard", Board:"Sylhet", Year:2022, Source:"College Questions", Language:"Bangla" }],
  "Image-based Question": [{ Class:"Class 11", Subject:"Chemistry", Chapter:"Electrochemistry", Question:"চিত্রের কোষের বিক্রিয়া লেখ।", "Image URL":"https://drive.google.com/uc?export=view&id=EXAMPLE", "Image Caption":"চিত্র: তড়িৎ বিশ্লেষ্য কোষ", Marks:5, Difficulty:"Medium", Board:"Dhaka", Year:2024, Source:"Own Questions", Language:"Bangla" }]
};

document.querySelectorAll("[data-dl-tpl]").forEach(btn => {
  btn.onclick = () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
    const t = btn.dataset.dlTpl;
    if (!window.XLSX) return msg("SheetJS লোড হয়নি।");
    const ws = XLSX.utils.json_to_sheet(TEMPLATES[t]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Questions");
    XLSX.writeFile(wb, `QBP_${t.replace(/\s+/g,"_")}.xlsx`);
  };
});

document.querySelectorAll("[data-ul-tpl]").forEach(btn => {
  btn.onclick = () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
    const t = btn.dataset.ulTpl;
    S.pendingBulk.isPolyBulk = t === "MCQ_POLY";
    S.pendingBulk.type = t === "MCQ_POLY" ? "MCQ" : t;
    $("typedExcelInput").click();
  };
});

function mapRowToQuestion(r, qType, isPolyBulk) {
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
    class: String(r.Class || r.class || "").trim(),
    subject: String(r.Subject || r.subject || "").trim(),
    chapter: String(r.Chapter || r.chapter || "").trim(),
    text: qText,
    marks: Number(r.Marks || r.marks) || (qType === "CQ" ? 10 : qType === "Broad Question" ? 5 : qType === "Short Question" ? 2 : 1),
    difficulty: String(r.Difficulty || r.difficulty || "Medium").trim(),
    board: String(r.Board || r.board || "").trim(),
    year: String(r.Year || r.year || "").trim(),
    sourceType: String(r.Source || r.source || r.sourceType || "Own Questions").trim(),
    language: String(r.Language || r.language || "Bangla").trim(),
    tags: String(r.Tags || r.tags || "").trim(),
    explanation: String(r.Explanation || r.explanation || "").trim(),
    solution: {
      given: String(r["Solution Given"] || r.sol_given || "").trim(),
      formula: String(r["Solution Formula"] || r.sol_formula || "").trim(),
      steps: [],
      finalAnswer: String(r["Final Answer"] || r.sol_final || "").trim(),
      note: String(r["Solution Note"] || r.sol_note || "").trim()
    },
    imageUrl: String(r["Image URL"] || r.Image_URL || r.imageUrl || "").trim(),
    imageCaption: String(r["Image Caption"] || r.Image_Caption || r.imageCaption || "").trim()
  };
  if (!isPolyBulk) base.type = String(r.Type || r.type || qType).trim();
  if (base.type === "MCQ" || r["Option A"] || r.Option_A) {
    const ans = String(r["Correct Answer"] || r.Correct_Answer || r.answer || "").trim().toUpperCase();
    base.options = ["A","B","C","D"].map(ltr => ({
      text: String(r["Option " + ltr] || r["Option_" + ltr] || "").trim(),
      correct: ans === ltr
    })).filter(o => o.text);
  }
  if (base.type === "CQ" || r["Sub Question A"] || r.Sub_A) {
    base.subQuestions = ["A","B","C","D"].map((ltr, idx) => ({
      label: ["ক","খ","গ","ঘ"][idx],
      text: String(r["Sub Question " + ltr] || r["Sub_" + ltr] || "").trim(),
      marks: idx + 1
    })).filter(sq => sq.text);
  }
  const stepKeys = ["Step 1","Step 2","Step 3","Step 4","Step 5"];
  stepKeys.forEach((k, i) => {
    const t = String(r[k] || "").trim();
    if (t) base.solution.steps.push({ label: `Step ${i+1}`, text: t });
  });
  return base;
}

if ($("typedExcelInput")) {
  $("typedExcelInput").onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const raw = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: "" });
      if (!raw.length) throw new Error("ফাইল খালি।");
      const mapped = raw.map(r => mapRowToQuestion(r, S.pendingBulk.type, S.pendingBulk.isPolyBulk)).filter(x => x.text || x.subject);
      if (!mapped.length) throw new Error("বৈধ সারি নেই।");
      S.pendingBulk = { rows: mapped, type: S.pendingBulk.type, isPolyBulk: S.pendingBulk.isPolyBulk, fileName: file.name };
      renderBulkPreview();
    } catch (err) { msg(err.message); }
    finally { e.target.value = ""; }
  };
}

function renderBulkPreview() {
  const { rows, type, isPolyBulk, fileName } = S.pendingBulk;
  $("bulkPreviewArea").classList.remove("hidden");
  $("bulkSummaryReport").classList.add("hidden");
  $("bpTitle").textContent = `প্রিভিউ: ${fileName} (${isPolyBulk ? "Poly → MCQ" : type})`;
  $("bpSubtitle").textContent = `মোট ${rows.length}টি সারি। Confirm চাপুন।`;
  $("bpHead").innerHTML = `<tr><th>#</th><th>Class</th><th>Subject</th><th>Chapter</th><th>Question</th><th>Marks</th><th>Diff</th></tr>`;
  $("bpBody").innerHTML = rows.slice(0, 50).map((r, i) => `<tr>
    <td>${i+1}</td><td>${esc(r.class)}</td><td>${esc(r.subject)}</td><td>${esc(r.chapter)}</td>
    <td>${esc(r.text).slice(0,120)}</td><td>${esc(r.marks)}</td><td>${esc(r.difficulty)}</td>
  </tr>`).join("");
}
if ($("cancelBulkBtn")) $("cancelBulkBtn").onclick = () => $("bulkPreviewArea").classList.add("hidden");

function buildAdaptiveBatches(rows, baseMeta) {
  const batches = [];
  let current = [];
  const MAX_ENCODED_LEN = 4000;
  for (let i = 0; i < rows.length; i++) {
    const candidate = [...current, rows[i]];
    const testPayload = encodeURIComponent(JSON.stringify({ action:"bulkImport", rows: candidate, meta: { ...baseMeta, offset:i, isLastBatch:false } }));
    if (current.length > 0 && testPayload.length > MAX_ENCODED_LEN) {
      batches.push(current);
      current = [rows[i]];
    } else current = candidate;
  }
  if (current.length > 0) batches.push(current);
  return batches;
}
async function sendBulkBatchWithRetry(batchRows, meta, maxRetries = 3) {
  let lastErr = null;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try { return await api("bulkImport", { rows: batchRows, meta }, { showLoader: false, timeoutMs: 45000, forcePost: true }); }
    catch (err) { lastErr = err; if (attempt < maxRetries) await new Promise(r => setTimeout(r, 700 * attempt)); }
  }
  throw lastErr;
}

if ($("confirmBulkBtn")) {
  $("confirmBulkBtn").onclick = async () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
    const { rows, type, fileName } = S.pendingBulk;
    if (!rows.length) return;
    if (!S.api) return msg("Apps Script URL যুক্ত করুন।");
    $("bulkSummaryReport").classList.add("hidden");
    $("confirmBulkBtn").disabled = true;
    $("cancelBulkBtn").disabled = true;
    let imported = 0, failed = 0, duplicates = 0, processedCount = 0;
    const allErrors = [];
    const batches = buildAdaptiveBatches(rows, { fileName, defaultType: type, totalRows: rows.length });
    setBgDock(true, `☁️ আপলোড: ${fileName}`, 2, `০ / ${rows.length}`);
    try {
      for (let bIdx = 0; bIdx < batches.length; bIdx++) {
        const batch = batches[bIdx];
        const isLastBatch = bIdx === batches.length - 1;
        const offset = processedCount;
        processedCount += batch.length;
        const pct = Math.min(99, Math.round((processedCount / rows.length) * 100));
        setBgDock(true, `☁️ আপলোড (${pct}%)`, pct, `${processedCount} / ${rows.length}`);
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
              } catch (singleErr) { failed++; allErrors.push(`Row ${offset+k+2}: ${singleErr.message}`); }
            }
          } else { failed += batch.length; allErrors.push(`Row ${offset+2}: ${batchErr.message}`); }
        }
      }
      setBgDock(true, "✅ সম্পন্ন", 100, `সফল: ${imported} • ডুপ: ${duplicates} • ব্যর্থ: ${failed}`);
      $("bulkSummaryReport").classList.remove("hidden");
      $("bulkSummaryReport").innerHTML = `
        <b>${imported > 0 || duplicates > 0 ? "✅ সম্পন্ন:" : "⚠️ রিপোর্ট:"}</b><br>
        মোট: <b>${rows.length}</b> | সফল: <b style="color:#059669">${imported}</b> | ডুপ: <b style="color:#d97706">${duplicates}</b> | ব্যর্থ: <b style="color:#dc2626">${failed}</b>
        ${allErrors.length ? `<div style="margin-top:6px;color:#b91c1c;font-size:12px"><b>ত্রুটি:</b> ${esc(allErrors.slice(0,10).join(" | "))}</div>` : ""}
      `;
      try { await refresh(); } catch (_) {}
      if (imported > 0) msg(`${imported}টি প্রশ্ন ইমপোর্ট হয়েছে!`);
    } catch (err) {
      setBgDock(true, "⚠️ সমস্যা", 100, err.message);
      msg(err.message);
    } finally {
      $("confirmBulkBtn").disabled = false;
      $("cancelBulkBtn").disabled = false;
    }
  };
}

/* ============================================================
   QUICK PASTE IMPORT
   ============================================================ */
const PASTE_HEADER_ALIASES = {
  "class":"Class","subject":"Subject","chapter":"Chapter","topic":"Topic",
  "question":"Question","main question":"Question",
  "option a":"Option A","option b":"Option B","option c":"Option C","option d":"Option D",
  "correct answer":"Correct Answer","answer":"Correct Answer",
  "explanation":"Explanation","marks":"Marks","difficulty":"Difficulty",
  "board":"Board","year":"Year","source":"Source","language":"Language","tags":"Tags",
  "type":"Type","image url":"Image URL","image caption":"Image Caption",
  "statement i":"Statement i","statement ii":"Statement ii","statement iii":"Statement iii","footer":"Footer",
  "sub question a":"Sub Question A","sub question b":"Sub Question B",
  "sub question c":"Sub Question C","sub question d":"Sub Question D",
  "solution given":"Solution Given","solution formula":"Solution Formula",
  "final answer":"Final Answer","solution note":"Solution Note",
  "step 1":"Step 1","step 2":"Step 2","step 3":"Step 3","step 4":"Step 4","step 5":"Step 5"
};

function parsePastedTSV(tsv) {
  const lines = tsv.replace(/\r/g,"").split("\n").filter(l => l.trim() !== "");
  if (lines.length < 2) throw new Error("কমপক্ষে ১টি হেডার + ১টি ডাটা সারি দরকার।");
  const rawHeaders = lines[0].split("\t").map(h => h.trim());
  const headers = rawHeaders.map(h => PASTE_HEADER_ALIASES[h.toLowerCase().trim()] || h);
  return lines.slice(1).map(line => {
    const cells = line.split("\t");
    const obj = {};
    headers.forEach((h, i) => { obj[h] = (cells[i] || "").trim(); });
    return obj;
  });
}

async function quickPasteImport() {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
  const raw = $("quickPasteArea").value;
  if (!raw.trim()) return msg("আগে পেস্ট করুন।");
  let rows;
  try { rows = parsePastedTSV(raw); } catch (e) { return msg(e.message); }
  const typeGuess = S.pendingBulk.type || "MCQ";
  const mapped = rows.map(r => mapRowToQuestion(r, typeGuess, false)).filter(x => x.text || x.subject);
  if (!mapped.length) return msg("বৈধ সারি নেই।");
  S.pendingBulk = { rows: mapped, type: typeGuess, isPolyBulk: false, fileName: "pasted-sheet" };
  renderBulkPreview();
  if (mapped.length <= 30) {
    msg(`${mapped.length}টি সারি — অটো ইমপোর্ট শুরু হচ্ছে...`);
    setTimeout(() => { const b = $("confirmBulkBtn"); if (b) b.click(); }, 400);
  } else {
    msg(`${mapped.length}টি সারি প্রস্তুত। Confirm চাপুন।`);
  }
}

if ($("quickPasteImportBtn")) $("quickPasteImportBtn").onclick = quickPasteImport;
if ($("quickPasteClearBtn")) $("quickPasteClearBtn").onclick = () => { $("quickPasteArea").value = ""; };

if ($("pullSheetBtn")) {
  $("pullSheetBtn").onclick = async () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
    const sheetId = $("sheetIdInput").value.trim();
    if (!sheetId) return msg("Sheet ID দিন।");
    try {
      const res = await api("pullSheetRows", { sheetId, tab: "Questions" });
      if (!res.rows || !res.rows.length) return msg("শীটে কোনো সারি নেই।");
      const mapped = res.rows.map(r => mapRowToQuestion(r, S.pendingBulk.type || "MCQ", false)).filter(x => x.text || x.subject);
      S.pendingBulk = { rows: mapped, type: S.pendingBulk.type || "MCQ", isPolyBulk: false, fileName: "google-sheet" };
      renderBulkPreview();
      msg(`${mapped.length}টি সারি পুল হয়েছে।`);
    } catch (e) { msg(e.message); }
  };
}

/* ============================================================
   RICH QUESTION EDITOR (with MathEditor + solution)
   ============================================================ */
document.querySelectorAll("[data-open-entry]").forEach(btn => {
  btn.onclick = () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
    openQ(null, btn.dataset.openEntry);
  };
});

let questionMathEditor = null;
let cqMathEditors = [];

function openQ(item = null, defaultType = "MCQ") {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
  const x = item || {};
  const isPolyMode = defaultType === "MCQ_POLY";
  const qType = isPolyMode ? "MCQ" : (x.type || defaultType);
  const subQs = Array.isArray(x.subQuestions) ? x.subQuestions : [];
  const getSub = idx => subQs[idx]?.text || "";

  $("modalTitle").textContent = item ? "প্রশ্ন সম্পাদনা" : (isPolyMode ? "নতুন Poly MCQ" : `নতুন ${qType}`);
  $("questionForm").dataset.id = x.id || "";

  S.editingSolutionSteps = (x.solution && Array.isArray(x.solution.steps)) ? [...x.solution.steps.map(s => ({...s}))] : [];

  const defaultPolyOpts = [
    { text:"i ও ii", correct:true }, { text:"i ও iii", correct:false },
    { text:"ii ও iii", correct:false }, { text:"i, ii ও iii", correct:false }
  ];
  const initialOpts = x.options && x.options.length ? x.options : (isPolyMode ? defaultPolyOpts : []);

  $("questionFields").innerHTML = `
    <div class="qformgrid">
      <div class="formgroup"><label>ধরন</label>
        <select name="type" id="qTypeSelect" required>
          ${TYPES.map(t => `<option value="${t}" ${qType===t?"selected":""}>${t}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>শ্রেণি</label>
        <select name="classId" id="qClassSelect"><option value="">শ্রেণি</option>
          ${S.classes.map(c => `<option value="${c.id}" ${String(x.classId)===String(c.id)?"selected":""}>${esc(c.name)}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>বিষয় *</label>
        <select name="subjectId" id="qSubjSelect" required><option value="">বিষয়</option>
          ${S.subjects.map(s => `<option value="${s.id}" ${String(x.subjectId)===String(s.id)?"selected":""}>${esc(s.name)}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>অধ্যায়</label>
        <select name="chapterId" id="qChapSelect"><option value="">অধ্যায়</option>
          ${S.chapters.map(ch => `<option value="${ch.id}" ${String(x.chapterId)===String(ch.id)?"selected":""}>${esc(ch.name)}</option>`).join("")}
        </select>
      </div>
      <div class="formgroup"><label>নম্বর</label><input name="marks" type="number" step="0.5" value="${esc(x.marks || (qType==="CQ"?10:1))}"></div>
      <div class="formgroup"><label>Difficulty</label>
        <select name="difficulty">${["Easy","Medium","Hard"].map(d => `<option ${x.difficulty===d?"selected":""}>${d}</option>`).join("")}</select>
      </div>
      <div class="formgroup"><label>Source</label>
        <select name="sourceType">${["Own Questions","Board Questions","School Questions","College Questions","Model Test Questions","Admission Questions"].map(s => `<option ${x.sourceType===s?"selected":""}>${s}</option>`).join("")}</select>
      </div>
      <div class="formgroup"><label>বোর্ড</label><input name="board" value="${esc(x.board||"")}"></div>
      <div class="formgroup"><label>সাল</label><input name="year" type="number" value="${esc(x.year||"")}"></div>
      <div class="formgroup"><label>ভাষা</label>
        <select name="language">${["Bangla","English","Both"].map(l => `<option ${x.language===l?"selected":""}>${l}</option>`).join("")}</select>
      </div>
      <div class="formgroup"><label>ট্যাগ</label><input name="tags" value="${esc(x.tags||"")}"></div>

      <div class="formgroup wide">
        <label>প্রশ্ন (LaTeX সমর্থিত — Math Editor)</label>
        <div id="qEditorContainer"></div>
        <input type="hidden" name="text" id="qTextHidden" value="">
      </div>

      <div class="formgroup wide ${qType !== "MCQ" ? "hidden" : ""}" id="polyGroup" style="background:#f0fdfa;padding:12px;border-radius:10px;border:1px solid #99f6e4">
        <div class="rowbetween" style="margin-bottom:6px">
          <label style="margin:0;color:#0f766e">Poly Statements (i, ii, iii)</label>
          <button type="button" class="ghost" id="fillPolyOptionsBtn" style="padding:3px 9px;font-size:12px">⚡ অপশন বসান</button>
        </div>
        <div class="qformgrid">
          <input id="poly_i" placeholder="i. ...">
          <input id="poly_ii" placeholder="ii. ...">
          <input id="poly_iii" placeholder="iii. ...">
          <input id="poly_footer" value="${isPolyMode ? "নিচের কোনটি সঠিক?" : ""}" placeholder="Footer">
        </div>
      </div>

      <div class="formgroup wide ${qType !== "MCQ" ? "hidden" : ""}" id="optionsGroup">
        <label>MCQ অপশন (LaTeX সমর্থিত)</label>
        <div class="qformgrid">
          ${[0,1,2,3].map(idx => {
            const opt = initialOpts[idx] || {};
            return `<div style="display:flex;gap:6px;align-items:center">
              <input type="radio" name="correctOpt" value="${idx}" ${opt.correct || (idx===0 && !initialOpts.length)?"checked":""}>
              <input name="opt_${idx}" id="opt_${idx}" value="${esc(opt.text||"")}" placeholder="Option ${String.fromCharCode(65+idx)}">
            </div>`;
          }).join("")}
        </div>
      </div>

      <div class="formgroup wide ${qType !== "CQ" ? "hidden" : ""}" id="cqGroup">
        <label>CQ উপ-প্রশ্ন (LaTeX সমর্থিত)</label>
        <div class="qformgrid">
          <input name="cq_a" value="${esc(getSub(0))}" placeholder="ক (১ নম্বর)">
          <input name="cq_b" value="${esc(getSub(1))}" placeholder="খ (২ নম্বর)">
          <input name="cq_c" value="${esc(getSub(2))}" placeholder="গ (৩ নম্বর)">
          <input name="cq_d" value="${esc(getSub(3))}" placeholder="ঘ (৪ নম্বর)">
        </div>
      </div>

      <div class="formgroup wide">
        <label>🧮 বিস্তারিত সমাধান (Math Solution)</label>
        <div class="solution-editor">
          <div class="sol-input-row">
            <label>দেওয়া আছে</label>
            <textarea name="sol_given" placeholder="দেওয়া আছে: $n = 2$, $F = 96500$ C/mol...">${esc((x.solution && x.solution.given) || "")}</textarea>
          </div>
          <div class="sol-input-row">
            <label>সূত্র</label>
            <textarea name="sol_formula" placeholder="$\\Delta G = -nFE$">${esc((x.solution && x.solution.formula) || "")}</textarea>
          </div>
          <div style="margin-bottom:8px">
            <label style="display:block;margin-bottom:6px">ধাপে ধাপে সমাধান (Steps)</label>
            <div id="solStepsContainer"></div>
            <button type="button" class="sol-add-step-btn" id="addSolStepBtn">+ নতুন ধাপ</button>
          </div>
          <div class="sol-input-row">
            <label>চূড়ান্ত উত্তর</label>
            <textarea name="sol_final" placeholder="$\\Delta G = -212.3$ kJ/mol">${esc((x.solution && x.solution.finalAnswer) || "")}</textarea>
          </div>
          <div class="sol-input-row">
            <label>নোট (ঐচ্ছিক)</label>
            <textarea name="sol_note" placeholder="বিক্রিয়া স্বতঃস্ফূর্ত কারণ $\\Delta G < 0$">${esc((x.solution && x.solution.note) || "")}</textarea>
          </div>
        </div>
      </div>

      <div class="formgroup wide">
        <label>ছবি</label>
        <div class="qformgrid">
          <input type="file" name="imageFile" accept="image/*">
          <input name="imageCaption" value="${esc(x.imageCaption||"")}" placeholder="Caption">
          <select name="imageAlign">
            <option value="center" ${x.imageAlign==="center"?"selected":""}>Center</option>
            <option value="left" ${x.imageAlign==="left"?"selected":""}>Left</option>
            <option value="right" ${x.imageAlign==="right"?"selected":""}>Right</option>
          </select>
          <select name="imageWidth">
            <option value="100%" ${x.imageWidth==="100%"?"selected":""}>Full</option>
            <option value="70%" ${x.imageWidth==="70%"?"selected":""}>Medium</option>
            <option value="45%" ${x.imageWidth==="45%"}">Compact</option>
          </select>
        </div>
        ${x.imageUrl ? `<img src="${esc(x.imageUrl)}" style="max-height:110px;margin-top:8px;border-radius:6px">` : ""}
      </div>
    </div>
  `;
  $("modal").classList.remove("hidden");

  questionMathEditor = new MathEditor("qEditorContainer", x.text || "", {
    rows: 6,
    onChange: (v) => { if ($("qTextHidden")) $("qTextHidden").value = v; }
  });
  if ($("qTextHidden")) $("qTextHidden").value = x.text || "";

  const subjSel = $("qSubjSelect"), chapSel = $("qChapSelect");
  subjSel.onchange = () => {
    const sid = subjSel.value;
    const filtered = S.chapters.filter(c => !sid || String(c.subjectId) === String(sid));
    chapSel.innerHTML = `<option value="">অধ্যায়</option>` + filtered.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join("");
  };
  $("qTypeSelect").onchange = e => {
    const val = e.target.value;
    $("optionsGroup").classList.toggle("hidden", val !== "MCQ");
    $("polyGroup").classList.toggle("hidden", val !== "MCQ");
    $("cqGroup").classList.toggle("hidden", val !== "CQ");
  };

  // Poly statements combine into editor on input
  ["poly_i","poly_ii","poly_iii","poly_footer"].forEach(pid => {
    const el = $(pid);
    if (!el) return;
    el.oninput = () => {
      const p1 = $("poly_i")?.value.trim();
      const p2 = $("poly_ii")?.value.trim();
      const p3 = $("poly_iii")?.value.trim();
      const pf = $("poly_footer")?.value.trim();
      const base = questionMathEditor.value.split("\n\n__POLY__")[0];
      const poly = [p1?`i. ${p1}`:"", p2?`ii. ${p2}`:"", p3?`iii. ${p3}`:"", pf].filter(Boolean).join("\n");
      // no-op, poly is appended at save time
    };
  });

  $("fillPolyOptionsBtn").onclick = () => {
    $("opt_0").value = "i ও ii";
    $("opt_1").value = "i ও iii";
    $("opt_2").value = "ii ও iii";
    $("opt_3").value = "i, ii ও iii";
  };

  // Solution steps editor
  function renderSolSteps() {
    const box = $("solStepsContainer");
    if (!box) return;
    box.innerHTML = S.editingSolutionSteps.map((st, i) => `
      <div class="sol-step-row">
        <input value="${esc(st.label || ("Step " + (i+1)))}" placeholder="Step ${i+1}" data-sol-label="${i}">
        <textarea placeholder="ধাপের বর্ণনা (LaTeX সমর্থিত)" data-sol-text="${i}">${esc(st.text || "")}</textarea>
        <button type="button" data-sol-remove="${i}" title="Remove">✕</button>
      </div>`).join("");
    box.querySelectorAll("[data-sol-label]").forEach(el => {
      el.oninput = () => { S.editingSolutionSteps[Number(el.dataset.solLabel)].label = el.value; };
    });
    box.querySelectorAll("[data-sol-text]").forEach(el => {
      el.oninput = () => { S.editingSolutionSteps[Number(el.dataset.solText)].text = el.value; };
    });
    box.querySelectorAll("[data-sol-remove]").forEach(el => {
      el.onclick = () => { S.editingSolutionSteps.splice(Number(el.dataset.solRemove), 1); renderSolSteps(); };
    });
  }
  if ($("addSolStepBtn")) {
    $("addSolStepBtn").onclick = () => {
      S.editingSolutionSteps.push({ label: `Step ${S.editingSolutionSteps.length + 1}`, text: "" });
      renderSolSteps();
    };
  }
  renderSolSteps();
}

if ($("closeModal")) $("closeModal").onclick = $("cancelModal").onclick = () => $("modal").classList.add("hidden");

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
      img.onerror = () => reject(new Error("ছবি পড়া যায়নি।"));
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
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
    const f = e.currentTarget, fd = new FormData(f), raw = Object.fromEntries(fd.entries());
    try {
      const file = f.querySelector('[name="imageFile"]').files[0];
      const correctIdx = Number(raw.correctOpt ?? 0);
      const options = [0,1,2,3].map(i => ({ text: String(raw["opt_"+i]||"").trim(), correct: i === correctIdx })).filter(o => o.text);
      const subQuestions = ["a","b","c","d"].map((ltr, idx) => ({ label: ["ক","খ","গ","ঘ"][idx], text: String(raw["cq_"+ltr]||"").trim(), marks: idx+1 })).filter(sq => sq.text);

      let finalQuestionText = (questionMathEditor ? questionMathEditor.value : String(raw.text || "")).trim();
      const p1 = $("poly_i")?.value.trim();
      const p2 = $("poly_ii")?.value.trim();
      const p3 = $("poly_iii")?.value.trim();
      const pf = $("poly_footer")?.value.trim();
      if (raw.type === "MCQ" && (p1 || p2 || p3)) {
        finalQuestionText += "\n" + [p1?`i. ${p1}`:"", p2?`ii. ${p2}`:"", p3?`iii. ${p3}`:"", pf].filter(Boolean).join("\n");
      }

      const payload = {
        type: raw.type, classId: raw.classId, subjectId: raw.subjectId, chapterId: raw.chapterId,
        marks: Number(raw.marks)||1, difficulty: raw.difficulty, sourceType: raw.sourceType,
        board: raw.board, year: raw.year, language: raw.language, tags: raw.tags,
        text: finalQuestionText, explanation: raw.explanation || "",
        solution: {
          given: raw.sol_given || "",
          formula: raw.sol_formula || "",
          steps: S.editingSolutionSteps.filter(s => (s.text || "").trim()).map((s, i) => ({ label: s.label || `Step ${i+1}`, text: s.text })),
          finalAnswer: raw.sol_final || "",
          note: raw.sol_note || ""
        },
        options, subQuestions, imageCaption: raw.imageCaption || "",
        imageAlign: raw.imageAlign, imageWidth: raw.imageWidth, active: true
      };
      if (file) {
        msg("ছবি আপলোড হচ্ছে...");
        payload.imageUrl = await uploadImage(await fileData(file));
      } else {
        payload.imageUrl = S.questions.find(q => String(q.id) === String(f.dataset.id))?.imageUrl || "";
      }
      await api("saveQuestion", { id: f.dataset.id, data: payload });
      $("modal").classList.add("hidden");
      await refresh();
      msg("প্রশ্ন সংরক্ষিত হয়েছে।");
    } catch (err) { msg(err.message); }
  };
}

/* ============================================================
   BANK FILTERS
   ============================================================ */
function renderFilters() {
  if (!$("fClass")) return;
  const curCls = $("fClass").value;
  $("fClass").innerHTML = `<option value="">সব শ্রেণি</option>` + S.classes.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  $("fClass").value = curCls;
  const availSubjects = S.subjects.filter(s => !curCls || !s.classId || String(s.classId) === String(curCls));
  const curSub = $("fSubject").value;
  $("fSubject").innerHTML = `<option value="">সব বিষয়</option>` + availSubjects.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  $("fSubject").value = availSubjects.some(s => String(s.id) === String(curSub)) ? curSub : "";
  const activeSub = $("fSubject").value;
  const availChapters = S.chapters.filter(c => (!activeSub || String(c.subjectId) === String(activeSub)) && (!curCls || !c.classId || String(c.classId) === String(curCls)));
  const curChap = $("fChapter").value;
  $("fChapter").innerHTML = `<option value="">সব অধ্যায়</option>` + availChapters.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  $("fChapter").value = availChapters.some(c => String(c.id) === String(curChap)) ? curChap : "";

  if ($("bulkMoveChapter")) {
    const curBulkChap = $("bulkMoveChapter").value;
    $("bulkMoveChapter").innerHTML = `<option value="">অধ্যায় পরিবর্তন...</option>` + S.chapters.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
    $("bulkMoveChapter").value = curBulkChap;
  }
  if ($("fBoard")) {
    const bCur = $("fBoard").value;
    $("fBoard").innerHTML = `<option value="">সব বোর্ড</option>` + S.boards.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join("");
    $("fBoard").value = bCur;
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
      (!brd || String(x.board).toLowerCase() === brd.toLowerCase()) &&
      (!yr || String(x.year) === yr) &&
      (!diff || x.difficulty === diff) &&
      (!lang || x.language === lang) &&
      (!fav || x.favourite)
    );
  });
  if (sortMode === "oldest") return list;
  if (sortMode === "marks_desc") return [...list].sort((a,b) => (Number(b.marks)||0) - (Number(a.marks)||0));
  if (sortMode === "marks_asc") return [...list].sort((a,b) => (Number(a.marks)||0) - (Number(b.marks)||0));
  return [...list].reverse();
}

if ($("fClass")) {
  $("fClass").addEventListener("change", () => { renderFilters(); renderBank(); });
  $("fSubject").addEventListener("change", () => { renderFilters(); renderBank(); });
  ["search","fChapter","fType","fSource","fBoard","fYear","fDifficulty","fLanguage","fFavOnly","fSort"].forEach(id => {
    $(id).addEventListener(id === "search" || id === "fYear" ? "input" : "change", renderBank);
  });
}
if ($("resetFiltersBtn")) {
  $("resetFiltersBtn").onclick = () => {
    ["search","fClass","fSubject","fChapter","fType","fSource","fBoard","fYear","fDifficulty","fLanguage"].forEach(id => ($(id).value = ""));
    $("fSort").value = "newest";
    $("fFavOnly").checked = false;
    renderFilters(); renderBank();
  };
}
if ($("viewTableBtn")) $("viewTableBtn").onclick = () => { S.viewMode = "table"; $("viewTableBtn").classList.add("active"); $("viewCardBtn").classList.remove("active"); renderBank(); };
if ($("viewCardBtn")) $("viewCardBtn").onclick = () => { S.viewMode = "card"; $("viewCardBtn").classList.add("active"); $("viewTableBtn").classList.remove("active"); renderBank(); };

function renderOptionsBlockHtml(q) {
  if (!Array.isArray(q.options) || !q.options.length) return "";
  return `<div class="bank-opt-mini-grid">${q.options.map((o, idx) => `
    <div class="bank-opt-item ${S.isAdmin && o.correct ? "is-ans" : ""}">
      <b>${getOptLabel(idx,"bn")}</b> ${escWithMath(o.text)} ${S.isAdmin && o.correct ? "✓" : ""}
    </div>`).join("")}</div>`;
}
function renderActionButtonsHtml(x) {
  const viewBtn = `<button class="actionbtn" onclick="openViewQ('${x.id}')">👁️</button>`;
  const addBtn = `<button class="actionbtn secondary" onclick="addSingleToPaper('${x.id}')">+ পত্র</button>`;
  if (!S.isAdmin) return viewBtn + addBtn;
  return `${viewBtn} ${addBtn}
    <button class="actionbtn ${x.favourite?"fav-on":""}" onclick="toggleFav('${x.id}')">★</button>
    <button class="actionbtn" onclick="editQ('${x.id}')">✏️</button>
    <button class="actionbtn" onclick="dupQ('${x.id}')">📋</button>
    <button class="actionbtn" onclick="delQ('${x.id}')">🗑️</button>`;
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
      <td><input type="checkbox" class="row-chk" value="${x.id}" ${S.selectedIds.has(String(x.id))?"checked":""}></td>
      <td><b>${escWithMath(x.text).replace(/\n/g,"<br>")}</b>${x.imageUrl?" 🖼️":""}${renderOptionsBlockHtml(x)}</td>
      <td><span class="badge">${esc(x.type)}</span><br><small>${x.marks||1}</small></td>
      <td><b>${esc(clsName(x.classId))}</b> • ${esc(subjName(x.subjectId))}<br><small>${esc(chapName(x.chapterId))}</small></td>
      <td>${esc(x.sourceType||"Own")}<br><small>${esc(x.board||"—")}</small></td>
      <td>${esc(x.difficulty||"Medium")}</td>
      <td>${renderActionButtonsHtml(x)}</td>
    </tr>`).join("");
    renderMath($("questionRows"));
  } else {
    $("cardViewWrap").innerHTML = rows.map(x => `<div class="q-card">
      <div class="qc-top">
        <label><input type="checkbox" class="row-chk" value="${x.id}" ${S.selectedIds.has(String(x.id))?"checked":""}> <span class="badge">${esc(x.type)}</span></label>
        <span>${x.marks||1} নম্বর</span>
      </div>
      <div class="qc-body"><div><b>${escWithMath(x.text).replace(/\n/g,"<br>")}</b></div>${renderOptionsBlockHtml(x)}</div>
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
    <p><b>ধরন:</b> ${esc(q.type)} | <b>নম্বর:</b> ${q.marks||1}</p>
    <p><b>শ্রেণি:</b> ${esc(clsName(q.classId))} | <b>বিষয়:</b> ${esc(subjName(q.subjectId))} | <b>অধ্যায়:</b> ${esc(chapName(q.chapterId))}</p>
    <hr>
    <div style="font-size:15.5px;line-height:1.7">${escWithMath(q.text).replace(/\n/g,"<br>")}</div>
    ${q.imageUrl ? `<img src="${esc(q.imageUrl)}" style="max-width:100%;margin:10px 0;border-radius:8px">` : ""}
    ${q.options?.length ? `<ul style="margin-top:10px">${q.options.map((o,i) => `<li><b>${getOptLabel(i,"bn")}</b> ${escWithMath(o.text)}</li>`).join("")}</ul>` : ""}
    ${q.subQuestions?.length ? `<ul style="margin-top:10px">${q.subQuestions.map(s => `<li><b>(${esc(s.label)})</b> ${escWithMath(s.text)}</li>`).join("")}</ul>` : ""}
    ${renderSolutionHtml(q)}
  `;
  $("viewQModal").classList.remove("hidden");
  renderMath($("viewQBody"));
};
if ($("closeViewQ")) $("closeViewQ").onclick = () => $("viewQModal").classList.add("hidden");

window.editQ = id => { if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।"); openQ(S.questions.find(x => String(x.id) === String(id))); };
window.dupQ = async id => {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  const copy = { ...q, text: q.text + " (Copy)" };
  delete copy.id;
  await api("saveQuestion", { id: "", data: copy });
  await refresh();
  msg("ডুপ্লিকেট সম্পন্ন।");
};
window.toggleFav = async id => { if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।"); await api("toggleFavourite", { id }); await refresh(); };
window.delQ = async id => {
  if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
  if (!confirm("প্রশ্নটি ডিলিট করবেন?")) return;
  await api("deleteQuestion", { id });
  await refresh();
  msg("ডিলিট সম্পন্ন।");
};
window.addSingleToPaper = id => {
  const q = S.questions.find(x => String(x.id) === String(id));
  if (!q) return;
  S.manualSelectedIds.add(String(id));
  if (!S.paperQuestions.some(x => String(x.id) === String(id))) {
    S.paperQuestions.push({ ...q, section: q.type });
    updatePaperTopBadges();
    msg("প্রশ্নপত্রে যুক্ত হয়েছে।");
  } else msg("ইতোমধ্যে আছে।");
};

if ($("applyBulkEditBtn")) {
  $("applyBulkEditBtn").onclick = async () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
    const ids = [...S.selectedIds];
    const updates = {};
    if ($("bulkMoveChapter").value) updates.chapterId = $("bulkMoveChapter").value;
    if ($("bulkSetDiff").value) updates.difficulty = $("bulkSetDiff").value;
    if (!Object.keys(updates).length) return msg("অধ্যায় বা মান নির্বাচন করুন।");
    await api("bulkUpdateQuestions", { ids, updates });
    S.selectedIds.clear();
    await refresh();
    msg("আপডেট সম্পন্ন।");
  };
}
if ($("bulkDeleteBtn")) {
  $("bulkDeleteBtn").onclick = async () => {
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
    const ids = [...S.selectedIds];
    if (!confirm(`${ids.length}টি প্রশ্ন ডিলিট করবেন?`)) return;
    await api("bulkDeleteQuestions", { ids });
    S.selectedIds.clear();
    await refresh();
    msg("ডিলিট সম্পন্ন।");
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
    if (!S.isAdmin) return msg("শুধুমাত্র অ্যাডমিন।");
    if (!window.XLSX) return msg("SheetJS নেই।");
    const data = filteredQuestions().map(x => ({
      Class: clsName(x.classId), Subject: subjName(x.subjectId), Chapter: chapName(x.chapterId),
      Type: x.type, Question: x.text, Marks: x.marks, Difficulty: x.difficulty, Source: x.sourceType, Board: x.board, Year: x.year
    }));
    const ws = XLSX.utils.json_to_sheet(data), wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Questions");
    XLSX.writeFile(wb, "QBP_Export.xlsx");
  };
}

/* ============================================================
   PAPER GENERATOR
   ============================================================ */
function updatePaperTopBadges() {
  if ($("manualPickedBadge")) $("manualPickedBadge").textContent = S.manualSelectedIds.size;
  if ($("manualBtnCount")) $("manualBtnCount").textContent = S.manualSelectedIds.size;
  if ($("previewCountBadge")) $("previewCountBadge").textContent = S.paperQuestions.length;
}

function switchPaperSubTab(tabName) {
  document.querySelectorAll("[data-ptab]").forEach(btn => btn.classList.toggle("active", btn.dataset.ptab === tabName));
  if (tabName === "manual") {
    $("paperTab-auto").classList.add("hidden");
    $("paperTab-manual").classList.remove("hidden");
    $("paperTab-preview").classList.add("hidden");
    renderManualFilters(); renderManualCards();
  } else if (tabName === "preview") {
    $("paperTab-auto").classList.add("hidden");
    $("paperTab-manual").classList.add("hidden");
    $("paperTab-preview").classList.remove("hidden");
    if (S.paperQuestions.length && $("paperPreview")) {
      renderPaper();
      $("paperPreview").scrollIntoView({ behavior: "smooth", block: "start" });
    }
  } else {
    $("paperTab-auto").classList.remove("hidden");
    $("paperTab-manual").classList.add("hidden");
    $("paperTab-preview").classList.add("hidden");
  }
}
document.querySelectorAll("[data-ptab]").forEach(btn => { btn.onclick = () => switchPaperSubTab(btn.dataset.ptab); });

function renderManualFilters() {
  const mCls = $("mClass");
  if (!mCls) return;
  const curCls = mCls.value;
  mCls.innerHTML = `<option value="">সব শ্রেণি</option>` + S.classes.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  mCls.value = curCls;
  const subs = S.subjects.filter(s => !curCls || !s.classId || String(s.classId) === String(curCls));
  const curSub = $("mSubject").value;
  $("mSubject").innerHTML = `<option value="">সব বিষয়</option>` + subs.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  $("mSubject").value = subs.some(s => String(s.id) === String(curSub)) ? curSub : "";
  const activeSub = $("mSubject").value;
  const chaps = S.chapters.filter(c => (!activeSub || String(c.subjectId) === String(activeSub)) && (!curCls || !c.classId || String(c.classId) === String(curCls)));
  const curChap = $("mChapter").value;
  $("mChapter").innerHTML = `<option value="">সব অধ্যায়</option>` + chaps.map(x => `<option value="${x.id}">${esc(x.name)}</option>`).join("");
  $("mChapter").value = chaps.some(c => String(c.id) === String(curChap)) ? curChap : "";
  if ($("mBoard")) {
    const curBrd = $("mBoard").value;
    $("mBoard").innerHTML = `<option value="">সব বোর্ড</option>` + S.boards.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join("");
    $("mBoard").value = curBrd;
  }
}
function getManualFilteredQuestions() {
  const term = ($("mSearch")?.value || "").toLowerCase().trim();
  const cls = $("mClass")?.value || "", sub = $("mSubject")?.value || "", chap = $("mChapter")?.value || "";
  const type = $("mType")?.value || "", brd = $("mBoard")?.value || "";
  const yr = ($("mYear")?.value || "").trim(), diff = $("mDifficulty")?.value || "";
  return S.questions.filter(q => {
    const optStr = Array.isArray(q.options) ? q.options.map(o => o.text).join(" ") : "";
    return (!term || [q.text, optStr, q.board, q.year, clsName(q.classId), subjName(q.subjectId)].join(" ").toLowerCase().includes(term))
      && (!cls || String(q.classId) === String(cls))
      && (!sub || String(q.subjectId) === String(sub))
      && (!chap || String(q.chapterId) === String(chap))
      && (!type || q.type === type)
      && (!brd || String(q.board).toLowerCase() === brd.toLowerCase())
      && (!yr || String(q.year) === yr)
      && (!diff || q.difficulty === diff);
  });
}
function renderManualCards() {
  const grid = $("manualCardsGrid");
  if (!grid) return;
  const list = getManualFilteredQuestions();
  if ($("manualCountText")) $("manualCountText").textContent = `${list.length} টি • নির্বাচিত: ${S.manualSelectedIds.size}`;
  if ($("manualEmpty")) $("manualEmpty").classList.toggle("hidden", list.length > 0);
  updatePaperTopBadges();
  grid.innerHTML = list.map((q, i) => {
    const picked = S.manualSelectedIds.has(String(q.id));
    return `<div class="q-card ${picked?"picked-card":""}" onclick="toggleManualPick('${q.id}')">
      <div class="qc-top">
        <label onclick="event.stopPropagation()">
          <input type="checkbox" ${picked?"checked":""} onchange="toggleManualPick('${q.id}')">
          <span class="badge">${esc(q.type||"MCQ")}</span>
        </label>
        <span class="muted">#${formatSerialNum(i+1,"bn")}</span>
      </div>
      <div class="qc-body"><b>${escWithMath(q.text).replace(/\n/g,"<br>")}</b>${renderOptionsBlockHtml(q)}</div>
      <div class="qc-meta">${[clsName(q.classId), subjName(q.subjectId), chapName(q.chapterId)].filter(x => x && x !== "—").map(esc).join(" • ")}</div>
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
  $("clearManualSelectionBtn").onclick = () => { S.manualSelectedIds.clear(); renderManualCards(); msg("ক্লিয়ার হয়েছে।"); };
}
if ($("applyManualToPaperBtn")) {
  $("applyManualToPaperBtn").onclick = () => {
    if (!S.manualSelectedIds.size) return msg("প্রশ্ন বেছে নিন।");
    const pickedList = S.questions.filter(q => S.manualSelectedIds.has(String(q.id))).map(q => ({ ...q, section: q.type || "MCQ" }));
    S.manualBreaks.clear();
    S.paperQuestions = pickedList;
    switchPaperSubTab("preview");
    renderPaper();
    msg(`${pickedList.length}টি প্রশ্ন নিয়ে প্রশ্নপত্র তৈরি।`);
  };
}
if ($("mClass")) {
  $("mClass").addEventListener("change", () => { renderManualFilters(); renderManualCards(); });
  $("mSubject").addEventListener("change", () => { renderManualFilters(); renderManualCards(); });
  ["mSearch","mChapter","mType","mBoard","mYear","mDifficulty"].forEach(id => {
    $(id).addEventListener(id === "mSearch" || id === "mYear" ? "input" : "change", renderManualCards);
  });
  $("resetManualFiltersBtn").onclick = () => {
    ["mSearch","mClass","mSubject","mChapter","mType","mBoard","mYear","mDifficulty"].forEach(id => ($(id).value = ""));
    renderManualFilters(); renderManualCards();
  };
}

function syncModeInputs() {
  if (!$("mcqCountGroup")) return;
  const m = S.paperMode;
  $("mcqCountGroup").classList.toggle("hidden", m === "CQ");
  if ($("mcqCognitiveBox")) $("mcqCognitiveBox").classList.toggle("hidden", m === "CQ");
  $("cqCountGroup").classList.toggle("hidden", m === "MCQ");
  if ($("mixedSplitMode")) $("mixedSplitMode").parentElement.classList.toggle("hidden", m !== "CQ_MCQ");
  const hints = { MCQ: "শুধু MCQ মোড।", CQ: "শুধু CQ মোড।", CQ_MCQ: "মিক্সড মোড (MCQ + CQ)।" };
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
  fill($("pClass"), S.classes, "সব শ্রেণি");
  fill($("pSubject"), S.subjects, "সব বিষয়");
  if ($("pBoard")) $("pBoard").innerHTML = `<option value="">সকল বোর্ড</option>` + S.boards.map(b => `<option value="${esc(b.name)}">${esc(b.name)}</option>`).join("");
}
function addChapterRule(chapterId = "", pct = 25) {
  if (!$("chapterRules")) return;
  const row = document.createElement("div");
  row.className = "rule";
  const subId = $("pSubject")?.value || "";
  const chaps = S.chapters.filter(c => !subId || String(c.subjectId) === String(subId));
  row.innerHTML = `<select class="rule-chapter"><option value="">অধ্যায়</option>${chaps.map(c => `<option value="${c.id}" ${String(c.id)===String(chapterId)?"selected":""}>${esc(c.name)}</option>`).join("")}</select>
    <input class="rule-pct" type="number" min="0" max="100" value="${pct}">
    <button type="button">×</button>`;
  row.querySelector("button").onclick = () => row.remove();
  $("chapterRules").appendChild(row);
}
if ($("addChapterRule")) $("addChapterRule").onclick = () => addChapterRule();
if ($("paperLogoInput")) {
  $("paperLogoInput").onchange = async e => {
    const f = e.target.files[0];
    if (f) { S.paperLogo = await fileData(f); if (S.paperQuestions.length) renderPaper(); }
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
    shuffle(polyPool.filter(q => !usedIds.has(String(q.id)))).slice(0, targetPoly).forEach(q => { usedIds.add(String(q.id)); picked.push({ ...q, section: "MCQ" }); });
    if (picked.length < targetPoly) warnings.push(`⚠️ Poly MCQ: প্রয়োজন ${targetPoly}, পাওয়া ${picked.length}`);
  }
  const cogTargets = [
    { key:"knowledge", count: Math.round(targetNormal * cogShares.k) },
    { key:"comprehension", count: Math.round(targetNormal * cogShares.c) },
    { key:"application", count: Math.round(targetNormal * cogShares.a) }
  ];
  const normalPicked = [];
  cogTargets.forEach(ct => {
    const matchCog = shuffle(nonPolyPool.filter(q => getCognitiveTier(q) === ct.key && !usedIds.has(String(q.id))));
    matchCog.slice(0, ct.count).forEach(q => { usedIds.add(String(q.id)); normalPicked.push({ ...q, section: "MCQ" }); });
  });
  if (normalPicked.length < targetNormal) {
    shuffle(nonPolyPool.filter(q => !usedIds.has(String(q.id)))).slice(0, targetNormal - normalPicked.length).forEach(q => { usedIds.add(String(q.id)); normalPicked.push({ ...q, section: "MCQ" }); });
  }
  picked.push(...normalPicked.slice(0, targetNormal));
  if (picked.length < neededCount) {
    const fallback = shuffle(allMcq.filter(q => !usedIds.has(String(q.id)))).slice(0, neededCount - picked.length);
    fallback.forEach(q => { usedIds.add(String(q.id)); picked.push({ ...q, section: "MCQ" }); });
  }
  if (picked.length < neededCount) warnings.push(`⚠️ MCQ: প্রয়োজন ${neededCount}, পাওয়া ${picked.length}`);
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
    shuffle(byType.filter(q => !usedIds.has(String(q.id)))).slice(0, neededCount - picked.length).forEach(q => { usedIds.add(String(q.id)); picked.push({ ...q, section: "CQ" }); });
  }
  if (picked.length < neededCount) warnings.push(`⚠️ CQ: প্রয়োজন ${neededCount}, পাওয়া ${picked.length}`);
  return picked.slice(0, neededCount);
}
if ($("generate")) {
  $("generate").onclick = () => {
    const subjectId = $("pSubject").value, classId = $("pClass").value;
    const mcqTarget = S.paperMode === "CQ" ? 0 : (Number($("pMcqTarget").value) || 0);
    const cqTarget = S.paperMode === "MCQ" ? 0 : (Number($("pCqTarget").value) || 0);
    if (mcqTarget <= 0 && cqTarget <= 0) return msg("MCQ বা CQ সংখ্যা দিন।");
    const kPct = Number($("knowledgePct")?.value) || 0;
    const cPct = Number($("comprehensionPct")?.value) || 0;
    const aPct = Number($("applicationPct")?.value) || 0;
    const cogSum = kPct + cPct + aPct || 100;
    const cogShares = { k: kPct/cogSum, c: cPct/cogSum, a: aPct/cogSum };
    const polyPct = Number($("polyMcqPct")?.value) || 0;
    const polyCountInput = Number($("polyMcqCount")?.value) || 0;
    const polyNeeded = polyPct > 0 ? Math.round((mcqTarget * polyPct) / 100) : polyCountInput;
    const rules = [...document.querySelectorAll(".rule")].map(r => ({ id: r.querySelector(".rule-chapter").value, pct: Number(r.querySelector(".rule-pct").value) || 0 })).filter(x => x.id);
    const rSum = rules.reduce((a,b) => a + b.pct, 0);
    const pool = S.questions.filter(q =>
      (!classId || !q.classId || String(q.classId) === String(classId)) &&
      (!subjectId || String(q.subjectId) === String(subjectId)) &&
      (!$("pSource")?.value || q.sourceType === $("pSource").value) &&
      (!$("pBoard")?.value || String(q.board).toLowerCase() === $("pBoard").value.toLowerCase())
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
    if (!S.paperQuestions.length) return msg("কোনো প্রশ্ন পাওয়া যায়নি।");
    switchPaperSubTab("preview");
    renderPaper();
    msg(`${S.paperQuestions.length}টি প্রশ্ন নিয়ে তৈরি।`);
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
  const formattedText = escWithMath(q.text).replace(/\n/g, "<br>");
  const optsClass = optLayoutMode === "stacked" ? "opts stacked" : "opts";
  const isCq = (q.section === "CQ" || q.type === "CQ");
  const markClass = isCq ? "cq-mark-tag" : "mcq-mark-tag";
  return `
    <div class="qblock" draggable="true" data-pidx="${idx}">
      <span class="qtools">
        <button type="button" onclick="toggleManualBreak(${idx})" title="Page break">📄+</button>
        <button type="button" onclick="replacePaperQ(${idx})" title="Replace">🔄</button>
        <button type="button" onclick="removePaperQ(${idx})" title="Remove">✕</button>
      </span>
      <span class="qtitle"><span class="q-serial-num">${qNumLabel}.</span> <span contenteditable="true" onblur="syncEditedQText(${idx}, this)">${formattedText}</span></span>
      <small class="${markClass}">[${formatSerialNum(q.marks || 1, serialStyle)}]</small>
      ${q.imageUrl ? `<img src="${esc(q.imageUrl)}" style="width:${q.imageWidth || "100%"};margin:6px auto;display:block">` : ""}
      ${q.options?.length ? `<div class="${optsClass}">${q.options.map((o,j) => `<div class="mcq-opt-cell ${o.correct ? "is-correct-opt" : ""}"><b>${getOptLabel(j, serialStyle)}</b> <span contenteditable="true" onblur="syncEditedOptText(${idx}, ${j}, this)">${escWithMath(o.text)}</span></div>`).join("")}</div>` : ""}
      ${q.subQuestions?.length ? `<div class="subqs">${q.subQuestions.map((s,sj) => `<div><b>(${esc(s.label)})</b> <span contenteditable="true" onblur="syncEditedSubQText(${idx}, ${sj}, this)">${escWithMath(s.text)}</span> <span class="cq-mark-tag">[${formatSerialNum(s.marks, serialStyle)}]</span></div>`).join("")}</div>` : ""}
    </div>
  `;
}

function buildAnswerKeyHtml(serialStyle) {
  const inst = esc($("pInstitution")?.value || "");
  const exam = esc($("pExam")?.value || "");
  const yr = esc($("pExamYear")?.value || "");
  const rows = S.paperQuestions.map((q, idx) => {
    const qNo = formatSerialNum(idx + 1, serialStyle);
    if (q.type === "MCQ" && Array.isArray(q.options)) {
      const ansIdx = Math.max(0, q.options.findIndex(o => o.correct));
      const label = serialStyle === "bn" ? ["ক","খ","গ","ঘ"][ansIdx] : serialStyle === "en_lower" ? String.fromCharCode(97+ansIdx) : String.fromCharCode(65+ansIdx);
      return `<tr><td>${qNo}</td><td><b>${label}</b> — ${escWithMath(q.options[ansIdx]?.text || "")}</td></tr>`;
    }
    if (q.type === "CQ" && Array.isArray(q.subQuestions)) {
      const sub = q.subQuestions.map(s => `<div><b>(${esc(s.label)})</b> ${escWithMath(s.text)}</div>`).join("");
      return `<tr><td>${qNo}</td><td>${sub}</td></tr>`;
    }
    return `<tr><td>${qNo}</td><td>${escWithMath(q.text)}</td></tr>`;
  }).join("");
  return `
    <div class="paperhead">
      <h2>${inst || "Institution"}</h2>
      <h3>${exam}${yr ? " — " + yr : ""} — উত্তরমালা (Answer Key)</h3>
      <div class="paper-meta-row">
        <span>শ্রেণি: ${esc(clsName($("pClass")?.value))}</span>
        <span>বিষয়: ${esc(subjName($("pSubject")?.value))}</span>
        <span>মোট: ${formatSerialNum(S.paperQuestions.length, serialStyle)}</span>
      </div>
    </div>
    <table class="answer-key-table">
      <thead><tr><th>প্রশ্ন</th><th>উত্তর</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}
function buildWithExplanationHtml(serialStyle, optLayoutMode, col, colRule, align, fontSize, autoBreakEvery) {
  let inner = "";
  let lastSec = "";
  S.paperQuestions.forEach((q, idx) => {
    if (S.manualBreaks.has(idx) || (autoBreakEvery > 0 && idx > 0 && idx % autoBreakEvery === 0)) {
      inner += `<div class="page-break-marker">--- নতুন পেজ ---</div>`;
    }
    if (q.section !== lastSec) {
      lastSec = q.section;
      const label = lastSec === "MCQ" ? "বহুনির্বাচনী প্রশ্ন (MCQ)" : "সৃজনশীল প্রশ্ন (CQ)";
      inner += `<div class="sectionhead">${esc(label)}</div>`;
    }
    inner += buildQuestionBlockHtml(q, idx, serialStyle, optLayoutMode);
    inner += renderSolutionHtml(q);
  });
  return `
    <div class="paperhead">
      <h2>${esc($("pInstitution")?.value || "")}</h2>
      <h3>${esc($("pExam")?.value || "")} — উত্তর ও সমাধানসহ</h3>
    </div>
    <div class="paperbody" style="column-count:${col};column-rule:${colRule};text-align:${align};font-size:${fontSize}pt">${inner}</div>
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
  const mode = S.paperOutputMode || "question";

  preview.className = `paperpreview ${size} ${orient}`;
  preview.style.fontFamily = fontFamily;

  const totalMarks = S.paperQuestions.reduce((acc, q) => acc + (Number(q.marks) || 1), 0);
  const mcqCount = S.paperQuestions.filter(q => q.section === "MCQ" || q.type === "MCQ").length;
  const cqCount = S.paperQuestions.filter(q => q.section === "CQ" || q.type === "CQ").length;
  if ($("paperStatsStrip")) {
    $("paperStatsStrip").classList.remove("hidden");
    $("paperStatsStrip").innerHTML = `
      <span>মোড: <b>${mode === "answer_key" ? "Answer Key" : mode === "with_explanation" ? "With Solution" : (S.paperMode === "CQ_MCQ" ? "CQ + MCQ" : S.paperMode)}</b></span>
      <span>মোট: <b>${S.paperQuestions.length}</b> (MCQ: ${mcqCount}, CQ: ${cqCount})</span>
      <span>নম্বর: <b>${totalMarks}</b></span>
      <span>কলাম: <b>${col}</b></span>
    `;
  }

  if (mode === "answer_key") {
    preview.innerHTML = buildAnswerKeyHtml(serialStyle);
    renderMath(preview);
    enablePaperDragDrop();
    return;
  }
  if (mode === "with_explanation") {
    preview.innerHTML = buildWithExplanationHtml(serialStyle, optLayoutMode, col, colRule, align, fontSize, autoBreakEvery);
    renderMath(preview);
    enablePaperDragDrop();
    applyPaperDisplayState();
    return;
  }

  let bodyHtml = "";
  if (S.paperMode === "CQ_MCQ" && mixedSplitMode === "half_page" && mcqCount > 0 && cqCount > 0) {
    let mcqHtml = `<div class="sectionhead">ক-বিভাগ: MCQ</div>`;
    let cqHtml = `<div class="sectionhead">খ-বিভাগ: CQ</div>`;
    S.paperQuestions.forEach((q, idx) => {
      const breakHtml = (S.manualBreaks.has(idx) || (autoBreakEvery > 0 && idx > 0 && idx % autoBreakEvery === 0))
        ? `<div class="page-break-marker">--- নতুন পেজ ---</div>` : "";
      const block = breakHtml + buildQuestionBlockHtml(q, idx, serialStyle, optLayoutMode);
      if (q.section === "MCQ" || q.type === "MCQ") mcqHtml += block;
      else cqHtml += block;
    });
    bodyHtml = `
      <div class="half-zone"><div class="paperbody" style="column-count:${col};column-rule:${colRule};text-align:${align};font-size:${fontSize}pt">${mcqHtml}</div></div>
      <div class="half-zone"><div class="paperbody" style="column-count:${col};column-rule:${colRule};text-align:${align};font-size:${fontSize}pt">${cqHtml}</div></div>
    `;
  } else {
    let inner = "", lastSec = "";
    S.paperQuestions.forEach((q, idx) => {
      if (S.manualBreaks.has(idx) || (autoBreakEvery > 0 && idx > 0 && idx % autoBreakEvery === 0)) {
        inner += `<div class="page-break-marker">--- নতুন পেজ ---</div>`;
      }
      if (q.section !== lastSec) {
        lastSec = q.section;
        const label = lastSec === "MCQ" ? "বহুনির্বাচনী প্রশ্ন (MCQ)" : "সৃজনশীল প্রশ্ন (CQ)";
        inner += `<div class="sectionhead">${esc(label)}</div>`;
      }
      inner += buildQuestionBlockHtml(q, idx, serialStyle, optLayoutMode);
    });
    bodyHtml = `<div class="paperbody" style="column-count:${col};column-rule:${colRule};text-align:${align};font-size:${fontSize}pt">${inner}</div>`;
  }

  preview.innerHTML = `
    <div class="paperhead">
      ${S.paperLogo ? `<img src="${S.paperLogo}" class="paper-logo">` : ""}
      <h2>${esc($("pInstitution")?.value || "Institution Name")}</h2>
      <h3>${esc($("pExam")?.value || "Examination")} — ${esc($("pExamYear")?.value || "")}</h3>
      <div class="paper-meta-row">
        <span>শ্রেণি: ${esc(clsName($("pClass")?.value))}</span>
        <span>বিষয়: ${esc(subjName($("pSubject")?.value))}</span>
        <span>সময়: ${esc($("pTime")?.value || "")}</span>
        <span>পূর্ণমান: ${esc($("pMarks")?.value || "")}</span>
      </div>
      <div class="paper-inst">${esc($("pInstructions")?.value || "")}</div>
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
  const boldSerial = $("toggleSerialBold")?.checked;
  const showCq = $("toggleCqMarks")?.checked;
  const showMcq = $("toggleMcqMarks")?.checked;
  preview.classList.toggle("bold-serials", boldSerial);
  preview.classList.toggle("normal-serials", !boldSerial);
  preview.classList.toggle("hide-cq-marks", !showCq);
  preview.classList.toggle("hide-mcq-marks", !showMcq);
  const sheet = $("horizontalAnswerSheet"), grid = $("horizontalAnswerGrid"), header = $("answerSheetHeader");
  const btn = $("toggleAnswerSheetBtn");
  if (btn) btn.classList.toggle("active", !!S.showAnswerSheet);
  if (!sheet || !grid) return;
  if (!S.showAnswerSheet) { sheet.classList.add("hidden"); return; }
  const inst = esc($("pInstitution")?.value || "");
  const exam = esc($("pExam")?.value || "");
  const yr = esc($("pExamYear")?.value || "");
  if (header) header.innerHTML = `${inst ? `<h3>${inst}</h3>` : ""}<p>${exam}${yr ? " — " + yr : ""} | উত্তরমালা</p>`;
  const serialStyle = $("optSerialStyle")?.value || "bn";
  const mcqs = S.paperQuestions.filter(q => (q.section === "MCQ" || q.type === "MCQ") && Array.isArray(q.options) && q.options.length);
  if (!mcqs.length) { grid.innerHTML = `<tr><td>কোনো MCQ নেই</td></tr>`; sheet.classList.remove("hidden"); return; }
  const optLettersBn = ["ক","খ","গ","ঘ"];
  const colsPerRow = 5;
  let html = "";
  for (let i = 0; i < mcqs.length; i += colsPerRow) {
    let row = "";
    for (let c = 0; c < colsPerRow; c++) {
      const qIdx = i + c;
      if (qIdx < mcqs.length) {
        const q = mcqs[qIdx];
        const qNo = formatSerialNum(qIdx + 1, serialStyle);
        const ansIdx = Math.max(0, q.options.findIndex(o => o.correct));
        const label = serialStyle === "bn" ? (optLettersBn[ansIdx] || "ক") : serialStyle === "en_lower" ? String.fromCharCode(97+ansIdx) : String.fromCharCode(65+ansIdx);
        row += `<td><strong>${qNo}।</strong> ${label}</td>`;
      } else row += `<td></td>`;
    }
    html += `<tr>${row}</tr>`;
  }
  grid.innerHTML = html;
  sheet.classList.remove("hidden");
}

window.syncPaperDisplayOptions = () => applyPaperDisplayState();
window.toggleHorizontalAnswerSheet = () => { S.showAnswerSheet = !S.showAnswerSheet; applyPaperDisplayState(); };

window.toggleManualBreak = idx => {
  if (S.manualBreaks.has(idx)) S.manualBreaks.delete(idx);
  else S.manualBreaks.add(idx);
  renderPaper();
  msg("পেজ ব্রেক আপডেট।");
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
  $("replaceContextInfo").textContent = `${clsName(cur.classId)} • ${subjName(cur.subjectId)} • ${chapName(cur.chapterId)} • ${cur.type} (${sameChapterPool.length}টি)`;
  $("replaceSearchInput").value = "";
  renderReplaceCandidates(sameChapterPool);
  $("replaceModal").classList.remove("hidden");
  $("replaceSearchInput").oninput = () => {
    const term = $("replaceSearchInput").value.toLowerCase().trim();
    const filtered = !term ? sameChapterPool : sameChapterPool.filter(q => String(q.text || "").toLowerCase().includes(term));
    renderReplaceCandidates(filtered);
  };
};
function renderReplaceCandidates(list) {
  const box = $("replaceCandidatesList");
  if (!list.length) { box.innerHTML = `<div class="empty">প্রশ্ন নেই।</div>`; return; }
  box.innerHTML = list.map(q => `<div class="replace-item">
    <div style="flex:1"><b>${escWithMath(q.text)}</b><br><small>${q.marks || 1} নম্বর</small></div>
    <button type="button" class="primary" onclick="confirmReplaceCandidate('${q.id}')">নিন</button>
  </div>`).join("");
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
  msg("বদলানো হয়েছে।");
};
if ($("closeReplaceModal")) $("closeReplaceModal").onclick = () => $("replaceModal").classList.add("hidden");

document.querySelectorAll("[data-paper-mode]").forEach(btn => {
  btn.onclick = () => {
    S.paperOutputMode = btn.dataset.paperMode;
    document.querySelectorAll("[data-paper-mode]").forEach(b => b.classList.toggle("active", b === btn));
    if (S.paperQuestions.length) renderPaper();
    else msg("আগে প্রশ্নপত্র তৈরি করুন।");
  };
});
if ($("savePaperPdfBtn")) {
  $("savePaperPdfBtn").onclick = () => {
    document.body.dataset.paperMode = S.paperOutputMode;
    window.print();
  };
}

/* ============================================================
   PENDING / SETUP / LOGS
   ============================================================ */
function renderPendingQueue() {
  const box = $("pendingQueueList");
  if (!box) return;
  if (!S.pendingQuestions.length) { box.innerHTML = `<div class="empty">পেন্ডিং নেই।</div>`; return; }
  box.innerHTML = S.pendingQuestions.map(p => `<div class="card">
    <b>${escWithMath(p.text||"")}</b><br><small>${esc(p.type||"MCQ")} • ${esc(p.subjectId||"")}</small>
  </div>`).join("");
}
function renderSetup() {
  if ($("setupClasses")) $("setupClasses").innerHTML = S.classes.length ? S.classes.map(c => `<div class="recent-item"><b>${esc(c.name)}</b><small>${esc(c.level||"")}</small></div>`).join("") : `<div class="empty">কিছু নেই।</div>`;
  if ($("setupSubjects")) $("setupSubjects").innerHTML = S.subjects.length ? S.subjects.map(s => `<div class="recent-item"><b>${esc(s.name)}</b><small>${esc(clsName(s.classId))}</small></div>`).join("") : `<div class="empty">কিছু নেই।</div>`;
  if ($("setupChapters")) $("setupChapters").innerHTML = S.chapters.length ? S.chapters.map(c => `<div class="recent-item"><b>${esc(c.name)}</b><small>${esc(subjName(c.subjectId))}</small></div>`).join("") : `<div class="empty">কিছু নেই।</div>`;
}
function renderAdminLogs() {
  if ($("adminLogsList")) {
    $("adminLogsList").innerHTML = S.adminLoginLogs.slice(0, 20).map(l => `<div class="recent-item"><b>${esc(l.status)}</b><small>${esc(l.time)}</small></div>`).join("") || `<div class="empty">কোনো লগ নেই।</div>`;
  }
}
function renderUploadLogs() {
  if ($("uploadLogs")) {
    $("uploadLogs").innerHTML = S.uploadLogs.slice(0, 20).map(l => `<div class="recent-item"><b>${esc(l.fileName||"file")}</b><small>${esc(l.status||"")}</small></div>`).join("") || `<div class="empty">কোনো আপলোড নেই।</div>`;
  }
}

/* ============================================================
   SETTINGS
   ============================================================ */
if ($("saveApiBtn")) {
  $("saveApiBtn").onclick = () => {
    const v = $("apiUrlInput").value.trim();
    localStorage.setItem("qbp_api", v);
    S.api = v;
    msg("API URL সংরক্ষিত।");
    refresh();
  };
}
if ($("generalFontSelect")) {
  $("generalFontSelect").onchange = () => applyGeneralFont($("generalFontSelect").value, $("generalFontSizeSelect").value);
  $("generalFontSizeSelect").onchange = () => applyGeneralFont($("generalFontSelect").value, $("generalFontSizeSelect").value);
}
if ($("saveAdminPassBtn")) {
  $("saveAdminPassBtn").onclick = () => {
    const p = $("adminPassSetInput").value.trim();
    if (!p) localStorage.removeItem("qbp_admin_pass");
    else localStorage.setItem("qbp_admin_pass", p);
    msg("পাসওয়ার্ড সংরক্ষিত।");
  };
}

/* ============================================================
   KEYBOARD SHORTCUTS
   ============================================================ */
document.addEventListener("keydown", e => {
  if (e.ctrlKey && e.key === "k") { e.preventDefault(); $("search")?.focus(); }
  if (e.ctrlKey && e.key === "Enter" && S.isAdmin) { $("confirmBulkBtn")?.click(); }
  if (e.key === "Escape") {
    $("modal")?.classList.add("hidden");
    $("viewQModal")?.classList.add("hidden");
    $("replaceModal")?.classList.add("hidden");
    $("adminLoginModal")?.classList.add("hidden");
  }
});

/* ============================================================
   STARTUP
   ============================================================ */
applyGeneralFont(S.generalFont, S.generalFontSize);
if ($("apiUrlInput")) $("apiUrlInput").value = S.api;
refresh();
