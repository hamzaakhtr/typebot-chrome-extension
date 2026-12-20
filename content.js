// TypeBot content script: lets you click the text block once, remembers it
// per website, and hands its text to the background script.
(() => {
  if (window.__typeBotLoaded) return;
  window.__typeBotLoaded = true;

  const storeKey = "sel:" + location.hostname;

  function clean(t) {
    return t
      .replace(/[\u2018\u2019]/g, "'")
      .replace(/[\u201C\u201D]/g, '"')
      .replace(/[\u2013\u2014]/g, "-")
      .replace(/\u00A0/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function cssPath(el) {
    const parts = [];
    while (el && el.nodeType === 1 && el !== document.body) {
      if (el.id && !/\d{3,}/.test(el.id)) { parts.unshift("#" + CSS.escape(el.id)); break; }
      let part = el.tagName.toLowerCase();
      const parent = el.parentElement;
      if (parent) {
        const same = [...parent.children].filter((c) => c.tagName === el.tagName);
        if (same.length > 1) part += `:nth-of-type(${same.indexOf(el) + 1})`;
      }
      parts.unshift(part);
      el = parent;
    }
    return parts.join(" > ");
  }

  function toast(msg) {
    const t = document.createElement("div");
    t.textContent = msg;
    Object.assign(t.style, {
      position: "fixed", bottom: "20px", right: "20px", zIndex: 2147483647,
      background: "#222", color: "#fff", padding: "10px 14px", borderRadius: "8px",
      font: "14px system-ui, sans-serif", boxShadow: "0 4px 12px rgba(0,0,0,.3)"
    });
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 3500);
  }

  function pick() {
    const box = document.createElement("div");
    Object.assign(box.style, {
      position: "fixed", pointerEvents: "none", zIndex: 2147483647,
      outline: "3px solid #3b82f6", background: "rgba(59,130,246,.12)", borderRadius: "4px"
    });
    document.body.appendChild(box);
    toast("Click the text you want typed.  ↑ = bigger area, Esc = cancel");

    let current = null;
    const draw = () => {
      if (!current) return;
      const r = current.getBoundingClientRect();
      Object.assign(box.style, { left: r.left + "px", top: r.top + "px", width: r.width + "px", height: r.height + "px" });
    };
    const onMove = (e) => { current = e.target; draw(); };
    const cleanup = () => {
      document.removeEventListener("mousemove", onMove, true);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("keydown", onKey, true);
      box.remove();
    };
    const onClick = async (e) => {
      e.preventDefault(); e.stopPropagation();
      const sel = cssPath(current);
      await chrome.storage.local.set({ [storeKey]: sel });
      cleanup();
      const preview = readElement(current).slice(0, 60);
      toast(`Saved! Text starts: “${preview}…”  Press Alt+Shift+T to type.`);
    };
    const onKey = (e) => {
      if (e.key === "Escape") { cleanup(); toast("Pick cancelled"); }
      if (e.key === "ArrowUp" && current && current.parentElement) {
        e.preventDefault(); current = current.parentElement; draw();
      }
    };
    document.addEventListener("mousemove", onMove, true);
    document.addEventListener("click", onClick, true);
    document.addEventListener("keydown", onKey, true);
  }

  // typing.com-style pages put every letter in its own <span>, and the HTML
  // whitespace between those spans was being read as extra spaces
  // ("F r a n k"), which made every second keystroke wrong.
  // So: if the block is made of single-letter spans, read the spans directly.
  function readElement(el) {
    const leaves = [...el.querySelectorAll("*")].filter(
      (n) => n.children.length === 0 && n.offsetParent !== null
    );
    const single = leaves.filter((n) => n.textContent.length === 1).length;
    if (leaves.length > 20 && single / leaves.length > 0.6) {
      let out = "";
      let prevParent = null;
      for (const n of leaves) {
        const t = n.textContent.replace(/\u00A0/g, " ");
        const piece = t.trim() === "" ? " " : t;
        // New word box with no space between (Monkeytype-style) -> add one
        if (prevParent && n.parentElement !== prevParent && !out.endsWith(" ") && piece !== " ") out += " ";
        out += piece;
        prevParent = n.parentElement;
      }
      return clean(out);
    }
    return clean(el.innerText);
  }

  async function getText() {
    const selected = window.getSelection().toString();
    if (selected.trim()) return clean(selected);           // highlighted text wins
    const data = await chrome.storage.local.get(storeKey);
    const el = data[storeKey] && document.querySelector(data[storeKey]);
    return el ? readElement(el) : "";
  }

  // ---- Monkeytype: words keep appearing as you type, so read them live
  function isLive() {
    return !!document.querySelector("#words .word");
  }
  function nextWord() {
    const w = document.querySelector("#words .word.active");
    if (!w || w.offsetParent === null) return { done: true };
    if (w.dataset.typebot) return { same: true };  // page hasn't moved on yet
    w.dataset.typebot = "1";
    const letters = [...w.querySelectorAll("letter")].filter((l) => !l.classList.contains("extra"));
    return { word: letters.map((l) => l.textContent).join("") };
  }
  function focusInput() {
    const input = document.querySelector("#wordsInput");
    if (input) input.focus();
  }

  chrome.runtime.onMessage.addListener((msg, _s, sendResponse) => {
    if (msg.cmd === "pick") { pick(); sendResponse({ ok: true }); }
    if (msg.cmd === "info") sendResponse({ live: isLive() });
    if (msg.cmd === "nextWord") sendResponse(nextWord());
    if (msg.cmd === "focus") { focusInput(); sendResponse({ ok: true }); }
    if (msg.cmd === "getText") { getText().then((text) => sendResponse({ text })); return true; }
  });
})();
