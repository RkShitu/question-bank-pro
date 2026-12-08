(function () {
  function fixExplanationOnly() {
    const containers = Array.from(document.querySelectorAll("div, section, article"));

    containers.forEach(box => {
      if (box.dataset.expFixed === "1") return;
      if (box.querySelector("[data-pretty-exp-box='1']")) {
        box.dataset.expFixed = "1";
        return;
      }

      // যে ব্লকে 'ব্যাখ্যা' আছে কিন্তু পুরো প্রশ্ন/অপশন লিস্ট নেই, এমন ছোট ব্লক খুঁজি
      const text = (box.innerText || "").trim();
      if (!text.includes("ব্যাখ্যা")) return;
      if (text.includes("(ক)") && text.includes("(খ)") && text.includes("(গ)")) return;

      // শুধু ব্যাখ্যার টেক্সট অংশটুকু আলাদা করা
      const match = text.match(/(?:💡\s*)?ব্যাখ্যা\s*[:ঃ-]?\s*([\s\S]*)/);
      if (!match) return;

      const expBody = match[1].trim();
      if (!expBody) return;

      // অপশনের গায়ে লেগে থাকা (ক)(খ)(গ)(ঘ) থাকলে আলাদা লাইনে সাজানো
      const formattedBody = expBody
        .replace(/\s*\|\s*/g, "\n")
        .replace(/(⇒)/g, "\n$1");

      const safeHtml = formattedBody
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

      box.innerHTML = `
        <div data-pretty-exp-box="1" style="
          background: #fffbeb;
          border: 1px solid #fcd34d;
          border-left: 4px solid #f59e0b;
          border-radius: 8px;
          padding: 12px 14px;
          margin-top: 8px;
          color: #1e293b;
          font-family: 'Noto Sans Bengali', 'Hind Siliguri', 'Times New Roman', sans-serif;
          font-size: 14.5px;
          line-height: 1.75;
          white-space: pre-line;
          word-break: break-word;
        "><strong style="display:block;margin-bottom:4px;color:#92400e;">💡 ব্যাখ্যা</strong>${safeHtml}</div>
      `;
      box.dataset.expFixed = "1";
    });
  }

  const observer = new MutationObserver(fixExplanationOnly);
  observer.observe(document.body, { childList: true, subtree: true });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", fixExplanationOnly);
  } else {
    fixExplanationOnly();
  }
})();
