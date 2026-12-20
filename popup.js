const $ = (id) => document.getElementById(id);

function showWpm(v) {
  $("wpmLabel").textContent = v >= 2000 ? "MAX (as fast as possible)" : v + " WPM";
}

async function tabId() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab.id;
}

chrome.storage.local.get(["wpm", "human", "status"]).then((s) => {
  $("wpm").value = s.wpm ?? 150;
  $("human").checked = !!s.human;
  showWpm(+$("wpm").value);
  $("status").textContent = s.status || "";
});

$("wpm").addEventListener("input", (e) => {
  showWpm(+e.target.value);
  chrome.storage.local.set({ wpm: +e.target.value });
});
$("human").addEventListener("change", (e) => chrome.storage.local.set({ human: e.target.checked }));

$("pick").onclick = async () => {
  await chrome.runtime.sendMessage({ cmd: "pick", tabId: await tabId() });
  window.close();
};
$("start").onclick = async () => {
  await chrome.runtime.sendMessage({ cmd: "start", tabId: await tabId() });
  window.close();
};
$("stop").onclick = () => chrome.runtime.sendMessage({ cmd: "stop" });

chrome.storage.onChanged.addListener((c) => {
  if (c.status) $("status").textContent = c.status.newValue;
});
