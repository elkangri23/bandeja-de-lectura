const STORAGE_KEY = "readings";
const MAX_EXCERPT_LENGTH = 500;

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: "save-selection",
      title: "Guardar selección en la bandeja",
      contexts: ["selection"]
    });
    chrome.contextMenus.create({
      id: "save-page",
      title: "Guardar página en la bandeja",
      contexts: ["page"]
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!["save-selection", "save-page"].includes(info.menuItemId)) return;

  const url = info.pageUrl || tab?.url;
  const isSelection = info.menuItemId === "save-selection";
  const excerpt = isSelection ? (info.selectionText || "").trim().slice(0, MAX_EXCERPT_LENGTH) : "";
  if (!isWebUrl(url) || (isSelection && !excerpt)) {
    await showBadge("!");
    return;
  }

  const fallbackTitle = hostnameFrom(url) || "Página guardada";
  try {
    const result = await saveReading({
      url,
      title: tab?.title?.trim() || fallbackTitle,
      excerpt
    });
    await showBadge(result.duplicate ? "YA" : "✓");
  } catch {
    await showBadge("!");
  }
});

chrome.commands.onCommand.addListener(async (command) => {
  if (command !== "save-current-page") return;

  try {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    if (!tab?.id) throw new Error("No se encontró la pestaña activa.");
    const result = await saveCurrentTab(tab.id);
    await showBadge(result.duplicate ? "YA" : "✓");
  } catch {
    await showBadge("!");
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type !== "save-current-page") return;

  saveCurrentTab(message.tabId)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => sendResponse({ ok: false, error: error.message }));

  return true;
});

async function saveCurrentTab(tabId) {
  const tab = await chrome.tabs.get(tabId);
  if (!isWebUrl(tab.url)) throw new Error("Solo puedes guardar páginas web con dirección http o https.");
  return saveReading({
    url: tab.url,
    title: tab.title?.trim() || hostnameFrom(tab.url) || "Página guardada",
    excerpt: ""
  });
}

async function saveReading({ url, title, excerpt }) {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
  const duplicate = readings.find((item) => item.url === url && item.excerpt === excerpt);

  if (duplicate) return { duplicate: true, reading: duplicate };

  const reading = {
    id: crypto.randomUUID(),
    url,
    title,
    excerpt,
    note: "",
    createdAt: Date.now(),
    read: false
  };

  await chrome.storage.local.set({ [STORAGE_KEY]: [reading, ...readings] });
  return { duplicate: false, reading };
}

async function showBadge(text) {
  await chrome.action.setBadgeBackgroundColor({ color: text === "!" ? "#a23d32" : "#355c45" });
  await chrome.action.setBadgeText({ text });
}

function isWebUrl(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function hostnameFrom(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
}
