// TypeBot background: reads the text via the content script, then types it
// using the Chrome DevTools protocol so the keystrokes look like real keys.

let running = false;
let activeTab = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// [code, keyCode, needsShift]
const SPECIAL = {
  " ": ["Space", 32, false], "\n": ["Enter", 13, false],
  ".": ["Period", 190, false], ">": ["Period", 190, true],
  ",": ["Comma", 188, false], "<": ["Comma", 188, true],
  "/": ["Slash", 191, false], "?": ["Slash", 191, true],
  ";": ["Semicolon", 186, false], ":": ["Semicolon", 186, true],
  "'": ["Quote", 222, false], '"': ["Quote", 222, true],
  "-": ["Minus", 189, false], "_": ["Minus", 189, true],
  "=": ["Equal", 187, false], "+": ["Equal", 187, true],
  "[": ["BracketLeft", 219, false], "{": ["BracketLeft", 219, true],
  "]": ["BracketRight", 221, false], "}": ["BracketRight", 221, true],
  "\\": ["Backslash", 220, false], "|": ["Backslash", 220, true],
  "`": ["Backquote", 192, false], "~": ["Backquote", 192, true],
  "!": ["Digit1", 49, true], "@": ["Digit2", 50, true], "#": ["Digit3", 51, true],
  "$": ["Digit4", 52, true], "%": ["Digit5", 53, true], "^": ["Digit6", 54, true],
  "&": ["Digit7", 55, true], "*": ["Digit8", 56, true], "(": ["Digit9", 57, true],
  ")": ["Digit0", 48, true]
};

function keyInfo(ch) {
  if (/[a-zA-Z]/.test(ch)) {
    const up = ch.toUpperCase();
    return { code: "Key" + up, kc: up.charCodeAt(0), shift: ch === up };
  }
  if (/[0-9]/.test(ch)) return { code: "Digit" + ch, kc: ch.charCodeAt(0), shift: false };
  const s = SPECIAL[ch];
  if (s) return { code: s[0], kc: s[1], shift: s[2] };
  return { code: "", kc: 0, shift: false }; // anything else: still send the text
}

async function typeChar(tabId, ch) {
  const k = keyInfo(ch);
  const isEnter = ch === "\n";
  const base = {
    key: isEnter ? "Enter" : ch,
    code: k.code,
    windowsVirtualKeyCode: k.kc,
    nativeVirtualKeyCode: k.kc,
    modifiers: k.shift ? 8 : 0
  };
  const target = { tabId };
  await chrome.debugger.sendCommand(target, "Input.dispatchKeyEvent", {
    type: "keyDown", text: isEnter ? "\r" : ch, unmodifiedText: isEnter ? "\r" : ch, ...base
  });
  await chrome.debugger.sendCommand(target, "Input.dispatchKeyEvent", { type: "keyUp", ...base });
}

async function ensureContentScript(tabId) {
  await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
}

async function getText(tabId) {
  await ensureContentScript(tabId);
  const res = await chrome.tabs.sendMessage(tabId, { cmd: "getText" });
  return res && res.text ? res.text : "";
}

async function setStatus(msg) {
  await chrome.storage.local.set({ status: msg, running });
}

async function start(tabId) {
  if (running) return;
  const { wpm = 150, human = false } = await chrome.storage.local.get(["wpm", "human"]);

  let info;
  try {
    await ensureContentScript(tabId);
    info = await chrome.tabs.sendMessage(tabId, { cmd: "info" });
  } catch (e) {
    return setStatus("Can't run on this page: " + e.message);
  }

  let text = "";
  if (!info.live) {
    text = await getText(tabId);
    if (!text) return setStatus("No text found. Click “Pick text area” first.");
  }

  try {
    await chrome.debugger.attach({ tabId }, "1.3");
  } catch (e) {
    if (!String(e.message).includes("already attached")) return setStatus("Attach failed: " + e.message);
  }
  // Make the page believe it still has focus, so sites like Monkeytype
  // don't blur / show "Click anywhere to focus" when the popup opens.
  try {
    await chrome.debugger.sendCommand({ tabId }, "Emulation.setFocusEmulationEnabled", { enabled: true });
  } catch (_) {}
  await chrome.tabs.sendMessage(tabId, { cmd: "focus" });

  running = true;
  activeTab = tabId;
  await sleep(400);

  const baseDelay = wpm >= 2000 ? 0 : 60000 / (wpm * 5);
  const wait = () => baseDelay > 0 ? sleep(human ? baseDelay * (0.5 + Math.random()) : baseDelay) : null;
  let typed = 0;

  try {
    if (info.live) {
      // Live mode: read the current word from the page, type it + space, repeat.
      await setStatus("Live mode (Monkeytype): typing word by word…");
      let stalls = 0;
      while (running) {
        const r = await chrome.tabs.sendMessage(tabId, { cmd: "nextWord" });
        if (!r || r.done) break;
        if (r.same) { if (++stalls > 100) break; await sleep(20); continue; }
        stalls = 0;
        for (const ch of r.word + " ") {
          if (!running) break;
          await typeChar(tabId, ch);
          typed++;
          const w = wait(); if (w) await w;
        }
      }
      await setStatus(running ? `Test finished – typed ${typed} characters.` : `Stopped after ${typed} characters.`);
    } else {
      await setStatus(`Typing ${text.length} chars: “${text.slice(0, 30)}…”`);
      for (const ch of text) {
        if (!running) break;
        await typeChar(tabId, ch);
        typed++;
        const w = wait(); if (w) await w;
      }
      await setStatus(running ? `Done – typed ${typed} characters.` : `Stopped at ${typed}/${text.length}.`);
    }
  } catch (e) {
    await setStatus("Stopped: " + e.message);
  } finally {
    running = false;
    activeTab = null;
    try { await chrome.debugger.detach({ tabId }); } catch (_) {}
    await chrome.storage.local.set({ running: false });
  }
}

function stop() {
  running = false;
}

chrome.debugger.onDetach.addListener(() => { running = false; });

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  (async () => {
    if (msg.cmd === "pick") {
      try {
        await ensureContentScript(msg.tabId);
        await chrome.tabs.sendMessage(msg.tabId, { cmd: "pick" });
      } catch (e) {
        await setStatus("Can't run on this page: " + e.message);
      }
    } else if (msg.cmd === "start") {
      start(msg.tabId);
    } else if (msg.cmd === "stop") {
      stop();
    }
    sendResponse({ ok: true });
  })();
  return true;
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "toggle-typing") return;
  if (running) return stop();
  const t = tab || (await chrome.tabs.query({ active: true, currentWindow: true }))[0];
  if (t) start(t.id);
});
