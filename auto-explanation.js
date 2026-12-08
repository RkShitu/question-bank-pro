(function () {
  const style = document.createElement("style");
  style.textContent = `
    .pretty-exp-card {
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
    }
  `;
  document.head.appendChild(style);
})();
