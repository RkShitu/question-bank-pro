(function () {
  function beautifyExplanations() {
    const headings = Array.from(document.querySelectorAll("h1, h2, h3, h4, h5, h6, strong, b, div, span, p"));

    headings.forEach(el => {
      const text = (el.textContent || "").trim();
      if (text !== "ব্যাখ্যা") return;

      const box = el.closest(".modal, .popup, .dialog, [role='dialog']") || el.parentElement;
      if (!box || box.dataset.styledExplanation === "1") return;

      const target = box.lastElementChild;
      if (!target || target === el || target.dataset.prettyDone === "1") return;

      const raw = (target.textContent || "").trim();
      if (!raw || raw === "ব্যাখ্যা") return;

      const escaped = raw
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

      target.innerHTML = `
        <div style="
          background: #fffbeb;
          border: 1px solid #fcd34d;
          border-left: 4px solid #f59e0b;
          border-radius: 8px;
          padding: 12px 14px;
          margin-top: 6px;
          color: #1e293b;
          font-family: 'Noto Sans Bengali', 'Hind Siliguri', 'Times New Roman', sans-serif;
          font-size: 14.5px;
          line-height: 1.75;
          white-space: pre-line;
          word-break: break-word;
        ">${escaped}</div>
      `;
      target.dataset.prettyDone = "1";
      box.dataset.styledExplanation = "1";
    });
  }

  const observer = new MutationObserver(beautifyExplanations);
  observer.observe(document.body, { childList: true, subtree: true });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", beautifyExplanations);
  } else {
    beautifyExplanations();
  }
})();
