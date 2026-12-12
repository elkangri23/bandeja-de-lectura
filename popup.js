const STORAGE_KEY = "readings";
const VIEW_SETTINGS_KEY = "viewSettings";
const DELETE_UNDO_KEY = "deleteUndo";
const DELETE_UNDO_TOKEN_KEY = "deleteUndoToken";
const LAST_OPENED_PENDING_KEY = "lastOpenedPendingUrl";
const LAST_OPENED_PENDING_TOKEN_KEY = "lastOpenedPendingToken";
const BACKUP_FORMAT = "bandeja-de-lectura";
const BACKUP_VERSION = 1;
const MAX_OPEN_TABS = 10;
const PAGE_SIZE = 50;
const TAG_SEPARATOR_LENGTH = 2;
const MAX_TAG_INPUT_LENGTH = MAX_TAGS_PER_READING * MAX_TAG_LENGTH + (MAX_TAGS_PER_READING - 1) * TAG_SEPARATOR_LENGTH;
const SORT_OPTIONS = ["newest", "oldest", "title", "favorites", "site"];
const FILTER_LABELS = { all: "Todas", pending: "Pendientes", read: "Leídas", favorite: "Favoritas" };
const DATE_FILTERS = ["all", "today", "yesterday", "week", "month", "middle", "quarter", "older", "older90"];
const readingSearchIndex = new WeakMap();

const elements = {
  count: document.querySelector("#reading-count"),
  list: document.querySelector("#reading-list"),
  addUrlForm: document.querySelector("#add-url-form"),
  addUrlInput: document.querySelector("#add-url"),
  addUrlTitle: document.querySelector("#add-url-title"),
  urlListForm: document.querySelector("#url-list-form"),
  urlListInput: document.querySelector("#url-list-input"),
  saveButton: document.querySelector("#save-page"),
  settingsButton: document.querySelector("#open-settings"),
  inboxButton: document.querySelector("#open-inbox"),
  search: document.querySelector("#search"),
  filters: document.querySelector("#filters"),
  clearFiltersButton: document.querySelector("#clear-filters"),
  sort: document.querySelector("#reading-sort"),
  dateFilter: document.querySelector("#date-filter"),
  densityToggle: document.querySelector("#density-toggle"),
  themeToggle: document.querySelector("#theme-toggle"),
  printButton: document.querySelector("#print-readings"),
  siteFilter: document.querySelector("#site-filter"),
  tagFilters: document.querySelector("#tag-filters"),
  tagSuggestions: document.querySelector("#tag-suggestions"),
  markVisibleReadButton: document.querySelector("#mark-visible-read"),
  markVisiblePendingButton: document.querySelector("#mark-visible-pending"),
  deleteVisibleReadButton: document.querySelector("#delete-visible-read"),
  exportVisibleButton: document.querySelector("#export-visible"),
  exportFormatControl: document.querySelector("#export-format-control"),
  exportFormat: document.querySelector("#export-format"),
  tagVisibleForm: document.querySelector("#tag-visible-form"),
  tagVisibleInput: document.querySelector("#tag-visible-input"),
  removeVisibleTagButton: document.querySelector("#remove-visible-tag"),
  openVisiblePendingButton: document.querySelector("#open-visible-pending"),
  openNextPendingButton: document.querySelector("#open-next-pending"),
  openPreviousPendingButton: document.querySelector("#open-previous-pending"),
  toggleVisibleFavoritesButton: document.querySelector("#toggle-visible-favorites"),
  bulkScopeNote: document.querySelector("#bulk-scope-note"),
  status: document.querySelector("#status"),
  resultsSummary: document.querySelector("#results-summary"),
  showMoreButton: document.querySelector("#show-more-readings"),
  shortcutHelp: document.querySelector(".shortcut-help")
};

let readings = [];
let readingsLoaded = false;
let readingsChangeVersion = 0;
let orderedReadingsSource = null;
let orderedReadingsSort = "";
let orderedReadingsCache = [];
let availableTagsSource = null;
let availableTagsCache = [];
let viewSettingsChangeVersion = 0;
let deleteUndoChangeVersion = 0;
let statusChangeVersion = 0;
const pendingReadingActions = new Set();
const pendingEditSaves = new Set();
const pendingBulkActions = new Set();
const pendingPreferenceWrites = new Set();
const openingReadingUrls = new Set();
let activeFilter = "all";
let activeTag = "";
let activeUntagged = false;
let activeDomain = "";
let activeSort = "newest";
let activeDateFilter = "all";
let compactMode = false;
let darkMode = false;
let editingId = null;
let editingDraft = null;
let lastDeletedReadings = [];
let lastDeletedUndoToken = null;
let undoInProgress = false;
const expandedReadingTexts = new Set();
const collapsedSearchTexts = new Set();
let visiblePendingIds = [];
let visiblePendingUrls = [];
let openingPending = false;
let openingPendingBatch = false;
let visibleReadIds = [];
let visibleReadings = [];
let openingSearchResult = false;
let visibleFavoriteIdsToUpdate = [];
let visibleFavoriteTarget = true;
let renderedLimit = PAGE_SIZE;

elements.saveButton?.addEventListener("click", saveCurrentPage);
elements.addUrlForm?.addEventListener("submit", saveEnteredUrl);
elements.urlListForm?.addEventListener("submit", addUrlList);
elements.settingsButton.addEventListener("click", openSettings);
elements.inboxButton?.addEventListener("click", openFullInbox);
elements.search.addEventListener("input", handleSearchInput);
elements.filters.addEventListener("click", handleFilterChange);
elements.clearFiltersButton?.addEventListener("click", clearFilters);
elements.sort.addEventListener("change", saveSortPreference);
elements.dateFilter?.addEventListener("change", handleDateFilterChange);
elements.densityToggle?.addEventListener("click", toggleCompactMode);
elements.themeToggle?.addEventListener("click", toggleDarkMode);
elements.printButton?.addEventListener("click", () => window.print());
elements.siteFilter?.addEventListener("click", handleSiteFilter);
elements.tagFilters.addEventListener("click", handleTagFilter);
elements.markVisibleReadButton?.addEventListener("click", markVisibleAsRead);
elements.markVisiblePendingButton?.addEventListener("click", markVisibleAsPending);
elements.deleteVisibleReadButton?.addEventListener("click", deleteVisibleReadings);
elements.exportVisibleButton?.addEventListener("click", exportVisibleReadings);
elements.tagVisibleForm?.addEventListener("submit", addTagToVisibleReadings);
elements.tagVisibleInput?.addEventListener("input", updateRemoveTagButton);
elements.removeVisibleTagButton?.addEventListener("click", removeTagFromVisibleReadings);
elements.openVisiblePendingButton?.addEventListener("click", openVisiblePending);
elements.openNextPendingButton?.addEventListener("click", openNextPending);
elements.openPreviousPendingButton?.addEventListener("click", openPreviousPending);
elements.toggleVisibleFavoritesButton?.addEventListener("click", updateVisibleFavorites);
elements.showMoreButton?.addEventListener("click", showMoreReadings);
elements.list.addEventListener("click", handleReadingTitleClick);
elements.list.addEventListener("auxclick", handleReadingTitleClick);
elements.list.addEventListener("click", handleListAction);
elements.list.addEventListener("submit", handleEditSubmit);
elements.status.addEventListener("click", handleStatusAction);
document.addEventListener("keydown", handleKeyboardShortcuts);
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === "session" && (changes[DELETE_UNDO_KEY] || changes[DELETE_UNDO_TOKEN_KEY])) {
    deleteUndoChangeVersion += 1;
    const itemsChanged = Boolean(changes[DELETE_UNDO_KEY]);
    const deleted = itemsChanged ? changes[DELETE_UNDO_KEY].newValue : lastDeletedReadings;
    const undoToken = changes[DELETE_UNDO_TOKEN_KEY]?.newValue ?? lastDeletedUndoToken;
    if (Array.isArray(deleted) && deleted.length > 0) {
      if (!sameUndoItems(lastDeletedReadings, deleted) || lastDeletedUndoToken !== undoToken) {
        setStatus(
          `${deleted.length} ${deleted.length === 1 ? "lectura eliminada" : "lecturas eliminadas"} listas para recuperar.`,
          false,
          deleted,
          undoToken
        );
      }
    } else if (itemsChanged && lastDeletedReadings.length > 0) {
      setStatus("El deshacer se ha usado en otra ventana.", false, [], lastDeletedUndoToken);
    } else if (!itemsChanged) {
      void loadDeleteUndoState();
    }
    return;
  }
  if (areaName !== "local") return;

  let shouldRender = false;
  if (changes[STORAGE_KEY]) {
    readingsChangeVersion += 1;
    readings = Array.isArray(changes[STORAGE_KEY].newValue) ? changes[STORAGE_KEY].newValue : [];
    readingsLoaded = true;
    updateTagSuggestions();
    shouldRender = true;
  }
  if (changes[VIEW_SETTINGS_KEY]) {
    viewSettingsChangeVersion += 1;
    const settings = changes[VIEW_SETTINGS_KEY].newValue || {};
    activeSort = validSort(settings.sort) ? settings.sort : "newest";
    activeDateFilter = validDateFilter(settings.dateFilter) ? settings.dateFilter : "all";
    activeFilter = validFilter(settings.filter) ? settings.filter : "all";
    activeTag = typeof settings.tag === "string" ? settings.tag : "";
    activeUntagged = settings.untagged === true;
    if (activeUntagged) activeTag = "";
    activeDomain = typeof settings.domain === "string" ? settings.domain : "";
    compactMode = settings.compact === true;
    darkMode = settings.darkMode === true;
    elements.sort.value = activeSort;
    if (elements.dateFilter) elements.dateFilter.value = activeDateFilter;
    syncFilterButtons();
    applyCompactMode();
    applyDarkMode();
    shouldRender = true;
  }
  if (shouldRender) {
    const focusedReadingControl = captureReadingControlFocus();
    renderReadings();
    restoreReadingControlFocus(focusedReadingControl);
  }
});

loadReadings();
loadViewSettings();
loadDeleteUndoState();

let printPreviousLimit = null;
window.addEventListener("beforeprint", () => {
  if (!elements.printButton) return;
  printPreviousLimit = renderedLimit;
  renderedLimit = MAX_READINGS;
  renderReadings();
});
window.addEventListener("afterprint", () => {
  if (!elements.printButton || printPreviousLimit === null) return;
  renderedLimit = printPreviousLimit;
  printPreviousLimit = null;
  renderReadings();
});

function sameUndoItems(first, second) {
  if (first.length !== second.length) return false;
  const firstById = new Map(first.map((item) => [item.id, JSON.stringify(item)]));
  return second.every((item) => firstById.get(item.id) === JSON.stringify(item));
}

async function loadViewSettings() {
  const versionAtStart = viewSettingsChangeVersion;
  const statusVersionAtStart = statusChangeVersion;
  try {
    const stored = await chrome.storage.local.get(VIEW_SETTINGS_KEY);
    if (versionAtStart !== viewSettingsChangeVersion) return;
    const settings = stored[VIEW_SETTINGS_KEY] || {};
    const sort = settings.sort;
    activeSort = validSort(sort) ? sort : "newest";
    activeDateFilter = validDateFilter(settings.dateFilter) ? settings.dateFilter : "all";
    activeFilter = validFilter(settings.filter) ? settings.filter : "all";
    activeTag = typeof settings.tag === "string" ? settings.tag : "";
    activeUntagged = settings.untagged === true;
    if (activeUntagged) activeTag = "";
    activeDomain = typeof settings.domain === "string" ? settings.domain : "";
    compactMode = settings.compact === true;
    darkMode = settings.darkMode === true;
    elements.sort.value = activeSort;
    if (elements.dateFilter) elements.dateFilter.value = activeDateFilter;
    syncFilterButtons();
    applyCompactMode();
    applyDarkMode();
    renderReadings();
  } catch {
    if (versionAtStart !== viewSettingsChangeVersion || statusVersionAtStart !== statusChangeVersion) return;
    setStatus("No se pudieron cargar las preferencias de vista.", true);
  }
}

async function saveSortPreference() {
  viewSettingsChangeVersion += 1;
  activeSort = validSort(elements.sort.value) ? elements.sort.value : "newest";
  renderedLimit = PAGE_SIZE;
  renderReadings();
  try {
    await saveViewSettingsChanges({ sort: activeSort });
  } catch {
    setStatus("No se pudo guardar la preferencia de orden.", true);
  }
}

async function toggleCompactMode() {
  if (pendingPreferenceWrites.has("compact")) return;
  viewSettingsChangeVersion += 1;
  pendingPreferenceWrites.add("compact");
  const previous = compactMode;
  compactMode = !compactMode;
  elements.densityToggle.disabled = true;
  applyCompactMode();
  try {
    await saveViewSettingsChanges({ compact: compactMode });
  } catch {
    const stored = await chrome.storage.local.get(VIEW_SETTINGS_KEY).catch(() => null);
    compactMode = stored
      ? stored[VIEW_SETTINGS_KEY]?.compact === true
      : previous;
    applyCompactMode();
    setStatus("No se pudo guardar la preferencia de vista.", true);
  } finally {
    pendingPreferenceWrites.delete("compact");
    elements.densityToggle.disabled = false;
  }
}

function applyCompactMode() {
  document.body.classList.toggle("is-compact", compactMode);
  if (!elements.densityToggle) return;
  elements.densityToggle.classList.toggle("is-active", compactMode);
  elements.densityToggle.setAttribute("aria-pressed", String(compactMode));
  elements.densityToggle.textContent = compactMode ? "Vista cómoda" : "Vista compacta";
  elements.densityToggle.setAttribute("aria-label", compactMode ? "Cambiar a vista cómoda" : "Activar vista compacta");
}

async function toggleDarkMode() {
  if (pendingPreferenceWrites.has("darkMode")) return;
  viewSettingsChangeVersion += 1;
  pendingPreferenceWrites.add("darkMode");
  const previous = darkMode;
  darkMode = !darkMode;
  elements.themeToggle.disabled = true;
  applyDarkMode();
  try {
    await saveViewSettingsChanges({ darkMode });
  } catch {
    const stored = await chrome.storage.local.get(VIEW_SETTINGS_KEY).catch(() => null);
    darkMode = stored
      ? stored[VIEW_SETTINGS_KEY]?.darkMode === true
      : previous;
    applyDarkMode();
    setStatus("No se pudo guardar la preferencia de tema.", true);
  } finally {
    pendingPreferenceWrites.delete("darkMode");
    elements.themeToggle.disabled = false;
  }
}

function applyDarkMode() {
  document.body.classList.toggle("is-dark", darkMode);
  if (!elements.themeToggle) return;
  const action = darkMode ? "Activar tema claro" : "Activar tema oscuro";
  elements.themeToggle.setAttribute("aria-pressed", String(darkMode));
  elements.themeToggle.setAttribute("aria-label", action);
  elements.themeToggle.title = action;
  elements.themeToggle.textContent = darkMode ? "☼" : "◐";
}

function validSort(value) {
  return SORT_OPTIONS.includes(value);
}

function validFilter(value) {
  return Object.hasOwn(FILTER_LABELS, value);
}

function validDateFilter(value) {
  return DATE_FILTERS.includes(value);
}

function validTimestamp(value) {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) && Math.abs(timestamp) <= 8.64e15 ? timestamp : null;
}

function matchesDateFilter(item, now) {
  if (activeDateFilter === "all") return true;
  const createdAt = validTimestamp(item.createdAt);
  if (createdAt === null || createdAt > now) return false;
  if (activeDateFilter === "today") {
    const savedDate = new Date(createdAt);
    const currentDate = new Date(now);
    return savedDate.getFullYear() === currentDate.getFullYear() &&
      savedDate.getMonth() === currentDate.getMonth() &&
      savedDate.getDate() === currentDate.getDate();
  }
  if (activeDateFilter === "yesterday") {
    const savedDate = new Date(createdAt);
    const yesterday = new Date(now);
    yesterday.setDate(yesterday.getDate() - 1);
    return savedDate.getFullYear() === yesterday.getFullYear() &&
      savedDate.getMonth() === yesterday.getMonth() &&
      savedDate.getDate() === yesterday.getDate();
  }
  const age = now - createdAt;
  if (activeDateFilter === "week") return age <= 7 * 24 * 60 * 60 * 1000;
  if (activeDateFilter === "month") return age <= 30 * 24 * 60 * 60 * 1000;
  if (activeDateFilter === "middle") return age > 30 * 24 * 60 * 60 * 1000 && age <= 90 * 24 * 60 * 60 * 1000;
  if (activeDateFilter === "quarter") return age <= 90 * 24 * 60 * 60 * 1000;
  if (activeDateFilter === "older90") return age > 90 * 24 * 60 * 60 * 1000;
  return age > 30 * 24 * 60 * 60 * 1000;
}

async function saveFilterPreference(changes) {
  viewSettingsChangeVersion += 1;
  try {
    await saveViewSettingsChanges(changes);
  } catch {
    setStatus("No se pudo guardar el filtro de vista.", true);
  }
}

function syncFilterButtons() {
  for (const button of elements.filters.querySelectorAll("button[data-filter]")) {
    const isActive = button.dataset.filter === activeFilter;
    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  }
}

async function loadReadings() {
  const versionAtStart = readingsChangeVersion;
  const statusVersionAtStart = statusChangeVersion;
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    if (versionAtStart !== readingsChangeVersion) return;
    readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    readingsLoaded = true;
    updateTagSuggestions();
    renderReadings();
  } catch {
    if (versionAtStart !== readingsChangeVersion || statusVersionAtStart !== statusChangeVersion) return;
    setStatus("No se pudo cargar la bandeja local.", true);
  }
}

async function renderAfterConcurrentReadingsChange(versionAtStart) {
  if (versionAtStart === readingsChangeVersion) renderReadings();
  else await loadReadings();
}

async function loadDeleteUndoState() {
  const versionAtStart = deleteUndoChangeVersion;
  const statusVersionAtStart = statusChangeVersion;
  try {
    const stored = await chrome.storage.session.get([DELETE_UNDO_KEY, DELETE_UNDO_TOKEN_KEY]);
    if (versionAtStart !== deleteUndoChangeVersion) return;
    const deleted = stored[DELETE_UNDO_KEY];
    if (!Array.isArray(deleted) || deleted.length === 0) return;
    const statusHasChanged = statusVersionAtStart !== statusChangeVersion;
    setStatus(
      statusHasChanged
        ? elements.status.firstChild?.textContent || ""
        : `${deleted.length} ${deleted.length === 1 ? "lectura eliminada" : "lecturas eliminadas"} listas para recuperar.`,
      statusHasChanged && elements.status.dataset.error === "true",
      deleted,
      stored[DELETE_UNDO_TOKEN_KEY]
    );
  } catch {
    if (versionAtStart !== deleteUndoChangeVersion) return;
    // La recuperación entre aperturas es opcional; la bandeja sigue funcionando sin ella.
  }
}

async function clearPersistedDeleteUndoIfMatches(items, token) {
  try {
    await chrome.runtime.sendMessage({
      type: "clear-delete-undo",
      ids: items.map((item) => item.id),
      token
    });
  } catch {
    // La bandeja ya se ha actualizado; el estado temporal se limpiará al cerrar la sesión.
  }
}

async function saveCurrentPage() {
  elements.saveButton.disabled = true;
  elements.saveButton.setAttribute("aria-busy", "true");
  setStatus("Guardando página…");

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No se encontró la pestaña activa.");

    const result = await chrome.runtime.sendMessage({ type: "save-current-page", tabId: tab.id });
    if (!result?.ok) throw new Error(result?.error || "No se pudo guardar esta página.");

    setStatus(result.reopened
      ? "Lectura devuelta a pendientes."
      : result.duplicate ? "Esta lectura ya está en la bandeja." : "Página guardada.");
  } catch (error) {
    setStatus(error.message || "No se pudo guardar esta página.", true);
  } finally {
    elements.saveButton.removeAttribute("aria-busy");
    elements.saveButton.disabled = false;
  }
}

async function saveEnteredUrl(event) {
  event.preventDefault();
  const submitButton = elements.addUrlForm.querySelector("button[type='submit']");
  const activeElement = document.activeElement;
  const focusedField = elements.addUrlForm.contains(activeElement) ? activeElement : null;
  submitButton.disabled = true;
  setStatus("Guardando enlace…");

  try {
    const result = await chrome.runtime.sendMessage({
      type: "save-url",
      url: elements.addUrlInput.value.trim(),
      title: elements.addUrlTitle.value.trim()
    });
    if (!result?.ok) throw new Error(result?.error || "No se pudo guardar el enlace.");
    const savedTitle = String(result.reading?.title || result.reading?.url || "Enlace");
    const statusTitle = savedTitle.length > 100 ? `${savedTitle.slice(0, 99)}…` : savedTitle;
    elements.addUrlInput.value = "";
    elements.addUrlTitle.value = "";
    setStatus(result.reopened
      ? `«${statusTitle}» devuelta a pendientes.`
      : result.duplicate ? `«${statusTitle}» ya estaba en la bandeja.` : `Enlace guardado: «${statusTitle}».`);
  } catch (error) {
    setStatus(error.message || "No se pudo guardar el enlace.", true);
  } finally {
    submitButton.disabled = false;
    if (focusedField) focusedField.focus();
    else submitButton.focus();
  }
}

async function addUrlList(event) {
  event.preventDefault();
  const submitButton = elements.urlListForm.querySelector("button[type='submit']");
  const hadInputFocus = document.activeElement === elements.urlListInput;
  submitButton.disabled = true;
  setStatus("Validando la lista de URL…");

  try {
    const readingsToAdd = parsePastedUrlList(elements.urlListInput.value);
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const current = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    const result = await chrome.runtime.sendMessage({
      type: "import-readings",
      readings: readingsToAdd,
      expectedSnapshot: JSON.stringify(current)
    });
    if (!result?.ok) throw new Error(result?.error || "No se pudo añadir la lista de URL.");
    if (result.snapshotChanged) {
      await loadReadings();
      setStatus("La bandeja cambió mientras preparabas la lista. Revísala y vuelve a añadirla.", true);
      return;
    }
    elements.urlListInput.value = "";
    setStatus(result.addedCount === 0
      ? `No se añadieron enlaces; ${result.duplicateCount} ya estaban guardados.`
      : `Añadidos ${result.addedCount} ${result.addedCount === 1 ? "enlace" : "enlaces"}; omitidos ${result.duplicateCount} repetidos.`);
  } catch (error) {
    setStatus(error.message || "No se pudo añadir la lista de URL.", true);
  } finally {
    submitButton.disabled = false;
    if (hadInputFocus) elements.urlListInput.focus();
    else submitButton.focus();
  }
}

function parsePastedUrlList(text) {
  const readingsToAdd = [];
  let nextTitle = "";
  let nextTags = [];
  let nextFavorite = false;
  let nextRead = false;
  let lineStart = 0;
  let lineNumber = 1;

  while (lineStart <= text.length) {
    const nextLineFeed = text.indexOf("\n", lineStart);
    const nextCarriageReturn = text.indexOf("\r", lineStart);
    const lineEnd = Math.min(
      nextLineFeed < 0 ? text.length : nextLineFeed,
      nextCarriageReturn < 0 ? text.length : nextCarriageReturn
    );
    const line = text.slice(lineStart, lineEnd).trim();
    if (line) {
      const titleComment = line.match(/^#\s*([^:]+)\s*:\s*(.*)$/);
      if (titleComment && ["titulo", "title"].includes(normalizeSearchText(titleComment[1]))) {
        nextTitle = titleComment[2].trim();
        if (nextTitle.length > 500) throw new Error(`El título de la línea ${lineNumber} supera los 500 caracteres.`);
      } else if (titleComment && ["etiquetas", "tags"].includes(normalizeSearchText(titleComment[1]))) {
        nextTags = parsePastedUrlTags(titleComment[2], lineNumber);
      } else if (titleComment && ["favorita", "favorite"].includes(normalizeSearchText(titleComment[1]))) {
        nextFavorite = parsePastedUrlListFlag(titleComment[2], lineNumber, "Favorita");
      } else if (titleComment && ["leida", "read"].includes(normalizeSearchText(titleComment[1]))) {
        nextRead = parsePastedUrlListFlag(titleComment[2], lineNumber, "Leída");
      } else if (!line.startsWith("#")) {
        if (readingsToAdd.length >= MAX_READINGS) {
          throw new Error(`La lista supera el límite de ${MAX_READINGS} lecturas.`);
        }
        const markdownLink = line.match(/^(?:[-*+]\s+|\d+[.)]\s+)?\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/i);
        const angleLink = line.match(/^(?:[-*+]\s+|\d+[.)]\s+)?<(https?:\/\/[^>\s]+)>$/i);
        const plainLine = line.replace(/^(?:[-*+]\s+|\d+[.)]\s+)/, "");
        const pastedUrl = markdownLink?.[2] || angleLink?.[1] || plainLine;
        const inlineTitle = markdownLink?.[1]?.trim() || "";
        const hasExplicitScheme = /^[a-z][a-z0-9+.-]*:/i.test(pastedUrl);
        if (hasExplicitScheme && !/^https?:\/\//i.test(pastedUrl)) {
          throw new Error(`La línea ${lineNumber} usa un protocolo no compatible; se admite http o https.`);
        }
        const rawUrl = /^https?:\/\//i.test(pastedUrl) ? pastedUrl : `https://${pastedUrl}`;
        if (!isWebUrl(rawUrl)) throw new Error(`La línea ${lineNumber} no contiene una URL válida.`);
        const url = new URL(rawUrl).href;
        if (url.length > 4096) throw new Error(`La URL de la línea ${lineNumber} supera los 4096 caracteres.`);
        const title = nextTitle || inlineTitle || new URL(url).hostname;
        if (title.length > 500) throw new Error(`El título de la línea ${lineNumber} supera los 500 caracteres.`);
        readingsToAdd.push({
          url,
          title,
          excerpt: "",
          note: "",
          tags: nextTags,
          favorite: nextFavorite,
          createdAt: Date.now(),
          read: nextRead
        });
        nextTitle = "";
        nextTags = [];
        nextFavorite = false;
        nextRead = false;
      }
    }
    if (lineEnd === text.length) break;
    lineStart = lineEnd + (text[lineEnd] === "\r" && text[lineEnd + 1] === "\n" ? 2 : 1);
    lineNumber += 1;
  }

  if (readingsToAdd.length === 0) throw new Error("La lista no contiene direcciones web.");
  return readingsToAdd;
}

function parsePastedUrlTags(value, lineNumber) {
  const tags = value.split(",").map((tag) => tag.trim()).filter(Boolean);
  if (tags.length > MAX_TAGS_PER_READING) {
    throw new Error(`La línea ${lineNumber} supera el límite de ${MAX_TAGS_PER_READING} etiquetas.`);
  }
  if (tags.some((tag) => tag.length > MAX_TAG_LENGTH)) {
    throw new Error(`Una etiqueta de la línea ${lineNumber} supera los ${MAX_TAG_LENGTH} caracteres.`);
  }
  return [...new Set(tags.map((tag) => tag.toLocaleLowerCase("es")))];
}

function parsePastedUrlListFlag(value, lineNumber, label) {
  const normalized = normalizeSearchText(value.trim());
  if (["si", "s", "yes", "y", "true", "verdadero", "1"].includes(normalized)) return true;
  if (["no", "n", "false", "falso", "0"].includes(normalized)) return false;
  throw new Error(`El valor de ${label} en la línea ${lineNumber} debe ser Sí o No.`);
}

async function openSettings() {
  try {
    await chrome.runtime.openOptionsPage();
  } catch {
    setStatus("No se pudieron abrir los ajustes.", true);
  }
}

async function openFullInbox() {
  try {
    await chrome.tabs.create({ url: chrome.runtime.getURL("inbox.html") });
  } catch {
    setStatus("No se pudo abrir la bandeja completa.", true);
  }
}

async function handleListAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const { action, id } = button.dataset;
  if (action === "toggle-text") {
    const textKind = button.dataset.textKind;
    if (!id || !["excerpt", "note"].includes(textKind)) return;
    const key = `${id}:${textKind}`;
    const expanded = button.getAttribute("aria-expanded") !== "true";
    const reading = readings.find((item) => item.id === id);
    const text = textKind === "excerpt" ? reading?.excerpt : reading?.note;
    const matchesSearch = Boolean(normalizeSearchText(elements.search.value)) &&
      normalizeSearchText(text).includes(normalizeSearchText(elements.search.value));
    if (expanded) {
      expandedReadingTexts.add(key);
      collapsedSearchTexts.delete(key);
    } else {
      expandedReadingTexts.delete(key);
      if (matchesSearch) collapsedSearchTexts.add(key);
      else collapsedSearchTexts.delete(key);
    }
    const card = button.closest(".reading-card");
    const paragraph = card?.querySelector(`.${textKind}`);
    if (!paragraph) return;
    paragraph.classList.toggle("is-expanded", expanded);
    button.setAttribute("aria-expanded", String(expanded));
    button.textContent = textExpansionLabel(textKind, expanded);
    if (reading) button.setAttribute("aria-label", textExpansionAccessibleLabel(reading, textKind, expanded));
    return;
  }
  if (action === "filter-tag") {
    toggleTagFilter(button.dataset.tag || "", false);
    return;
  }
  if (action === "filter-domain") {
    const selectedDomain = button.dataset.domain || "";
    activeDomain = activeDomain === selectedDomain ? "" : selectedDomain;
    renderedLimit = PAGE_SIZE;
    renderReadings();
    const siteFilterButton = elements.siteFilter.querySelector("button[data-clear-domain-filter]");
    (siteFilterButton || elements.search).focus();
    void saveFilterPreference({ domain: activeDomain });
    return;
  }
  if (action === "edit") {
    editingId = id;
    const reading = readings.find((item) => item.id === id);
    const values = editableValuesForReading(reading || {});
    editingDraft = { id, baseline: values, values, activeFieldName: "", selectionStart: null, selectionEnd: null };
    renderReadings();
    elements.list.querySelector("form[data-edit-form] input[name='title']")?.focus();
    return;
  }
  if (action === "cancel-edit") {
    editingId = null;
    renderReadings();
    if (editingDraft?.id === id) editingDraft = null;
    focusEditButton(id);
    return;
  }
  if (!["toggle-read", "toggle-favorite", "delete"].includes(action) || !id) return;
  const actionKey = `${id}:${action}`;
  if (pendingReadingActions.has(actionKey)) return;
  pendingReadingActions.add(actionKey);
  button.disabled = true;
  const versionAtStart = readingsChangeVersion;

  try {
    const type = action === "delete"
      ? "delete-reading"
      : action === "toggle-favorite" ? "toggle-favorite" : "toggle-reading";
    const result = await chrome.runtime.sendMessage({ type, id });
    if (!result?.ok) throw new Error(result?.error || "No se pudo actualizar la bandeja local.");

    if (action === "delete") {
      lastDeletedReadings = [result.deleted];
      readings = readings.filter((item) => item.id !== id);
      if (editingId === id) editingId = null;
    } else {
      readings = readings.map((item) => item.id === id ? result.reading : item);
    }
    pendingReadingActions.delete(actionKey);
    if (versionAtStart !== readingsChangeVersion) await loadReadings();
    else renderReadings();
    if (action === "delete" && editingDraft?.id === id) editingDraft = null;
    if (action === "delete" && lastDeletedReadings.length > 0) {
      setStatus("Lectura eliminada.", false, lastDeletedReadings, result.undoToken);
      elements.status.querySelector("button[data-action='undo-delete']")?.focus();
    } else if (action === "toggle-favorite") {
      focusListAction(action, id);
      setStatus(result.reading.favorite ? "Añadida a favoritas." : "Quitada de favoritas.");
    } else {
      focusListAction(action, id);
      setStatus("Estado de lectura actualizado.");
    }
  } catch (error) {
    setStatus(error.message || "No se pudo actualizar la bandeja local.", true);
    await loadReadings();
  } finally {
    pendingReadingActions.delete(actionKey);
    syncReadingActionDisabled(id);
  }
}

function syncReadingActionDisabled(id) {
  for (const button of elements.list.querySelectorAll("button[data-id]")) {
    if (button.dataset.id !== id || !["toggle-read", "toggle-favorite", "delete"].includes(button.dataset.action)) continue;
    button.disabled = pendingReadingActions.has(`${id}:${button.dataset.action}`);
  }
}

async function undoDelete() {
  if (lastDeletedReadings.length === 0 || undoInProgress) return;
  undoInProgress = true;
  const pendingUndo = [...lastDeletedReadings];
  const undoTokenAtStart = lastDeletedUndoToken;
  const versionAtStart = readingsChangeVersion;
  const undoButton = elements.status.querySelector("button[data-action='undo-delete']");
  if (undoButton) undoButton.disabled = true;

  try {
    const result = await chrome.runtime.sendMessage({ type: "restore-readings", readings: pendingUndo });
    if (!result?.ok) throw new Error(result?.error || "No se pudo restaurar la lectura.");
    if (versionAtStart === readingsChangeVersion) {
      const restoredIds = new Set(result.readings.map((item) => item.id));
      readings = [...result.readings, ...readings.filter((item) => !restoredIds.has(item.id))]
        .sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
      renderReadings();
    } else {
      await loadReadings();
    }
    const statusMessage = result.readings.length === 0
      ? "Estas lecturas ya estaban en la bandeja."
      : result.readings.length === 1
        ? "Lectura restaurada."
        : `Lecturas restauradas: ${result.readings.length}.`;
    const undoStillMatches = lastDeletedUndoToken === undoTokenAtStart &&
      sameUndoItems(lastDeletedReadings, pendingUndo);
    setStatus(statusMessage, false, undoStillMatches ? [] : undefined);
    const focusReading = result.readings.find((item) => visibleReadings.some((visible) => visible.id === item.id))
      || result.readings[0];
    if (focusReading) focusListAction("edit", focusReading.id);
    else elements.search.focus();
  } catch (error) {
    setStatus(error.message || "No se pudo restaurar la lectura.", true, pendingUndo, undoTokenAtStart);
    await loadReadings();
  } finally {
    undoInProgress = false;
    const currentUndoButton = elements.status.querySelector("button[data-action='undo-delete']");
    if (currentUndoButton) currentUndoButton.disabled = false;
  }
}

function handleReadingTitleClick(event) {
  if (!(event.target instanceof Element)) return;
  const link = event.target.closest("a.reading-title");
  if (!link) return;
  const card = link.closest(".reading-card");
  const reading = readings.find((item) => item.id === card?.dataset.id);
  if (!reading || reading.read || !isWebUrl(reading.url)) return;
  const isPrimaryClick = event.type === "click" && event.button === 0 && !event.altKey && !event.shiftKey;
  const isMiddleClick = event.type === "auxclick" && event.button === 1;
  if (!isPrimaryClick && !isMiddleClick) {
    void rememberOpenedPending(reading.url).catch(() => undefined);
    return;
  }
  event.preventDefault();
  if (openingReadingUrls.has(reading.url)) return;
  openingReadingUrls.add(reading.url);
  const active = isPrimaryClick && !event.ctrlKey && !event.metaKey;
  void openReadingTitle(reading.url, active)
    .catch(() => setStatus("No se pudo abrir la lectura.", true))
    .finally(() => openingReadingUrls.delete(reading.url));
}

async function rememberOpenedPending(url) {
  const result = await chrome.runtime.sendMessage({ type: "remember-opened-pending", url });
  if (!result?.ok) throw new Error(result?.error || "No se pudo recordar la lectura abierta.");
  return result;
}

async function rollbackOpenedPending(url, token, previousUrl, previousToken) {
  if (!token) return;
  await chrome.runtime.sendMessage({
    type: "rollback-opened-pending",
    expectedUrl: url,
    expectedToken: token,
    previousUrl,
    previousToken
  }).catch(() => undefined);
}

async function openReadingTitle(url, active) {
  let previousUrl;
  let previousToken;
  let positionToken;
  let previousPositionKnown = false;
  try {
    const position = await rememberOpenedPending(url);
    previousUrl = position.previousUrl;
    previousToken = position.previousToken;
    positionToken = position.token;
    previousPositionKnown = true;
  } catch {
    // Keep opening the reading if saving its navigation position fails.
  }
  try {
    await chrome.tabs.create({ url, active });
  } catch {
    const openedWindow = window.open(url, "_blank");
    if (!openedWindow) setStatus("No se pudo abrir la lectura.", true);
    else openedWindow.opener = null;
    if (!openedWindow && previousPositionKnown) {
      await rollbackOpenedPending(url, positionToken, previousUrl, previousToken);
    }
  }
}

async function deleteVisibleReadings() {
  if (visibleReadIds.length === 0) return;
  const ids = [...visibleReadIds];
  if (!window.confirm(`¿Eliminar ${ids.length} ${ids.length === 1 ? "lectura leída" : "lecturas leídas"} de los resultados filtrados? Se incluirán también las que aún no estén cargadas en pantalla.`)) return;
  if (pendingBulkActions.has("delete")) return;
  pendingBulkActions.add("delete");
  elements.deleteVisibleReadButton.disabled = true;
  const versionAtStart = readingsChangeVersion;

  try {
    const result = await chrome.runtime.sendMessage({ type: "delete-readings", ids, onlyRead: true });
    if (!result?.ok) throw new Error(result?.error || "No se pudieron eliminar las lecturas.");
    if (result.deleted.length > 0) lastDeletedReadings = result.deleted;
    const deletedIds = new Set(result.deleted.map((item) => item.id));
    readings = readings.filter((item) => !deletedIds.has(item.id));
    if (editingId && deletedIds.has(editingId)) editingId = null;
    await renderAfterConcurrentReadingsChange(versionAtStart);
    if (editingDraft && deletedIds.has(editingDraft.id)) editingDraft = null;
    const deletedMessage = result.deleted.length === 0
      ? "No se eliminó ninguna lectura."
      : result.deleted.length === 1
        ? "Eliminada 1 lectura leída."
        : `Eliminadas ${result.deleted.length} lecturas leídas.`;
    const skippedMessage = result.skippedCount === 1
      ? " Se omitió 1 lectura porque ya no estaba leída o había desaparecido."
      : result.skippedCount > 1
        ? ` Se omitieron ${result.skippedCount} lecturas porque ya no estaban leídas o habían desaparecido.`
        : "";
    setStatus(
      `${deletedMessage}${skippedMessage}`,
      false,
      result.deleted.length > 0 ? result.deleted : undefined,
      result.undoToken
    );
    if (result.deleted.length > 0) {
      elements.status.querySelector("button[data-action='undo-delete']")?.focus();
    }
  } catch (error) {
    setStatus(error.message || "No se pudieron eliminar las lecturas.", true);
    await loadReadings();
  } finally {
    pendingBulkActions.delete("delete");
    syncBulkActionDisabled();
  }
}

async function markVisibleAsRead() {
  if (visiblePendingIds.length === 0) return;
  if (pendingBulkActions.has("mark-read")) return;
  pendingBulkActions.add("mark-read");
  const versionAtStart = readingsChangeVersion;
  const actionButton = elements.markVisibleReadButton;
  const restoreFocus = document.activeElement === actionButton;
  actionButton.disabled = true;

  try {
    const result = await chrome.runtime.sendMessage({ type: "mark-readings", ids: visiblePendingIds });
    if (!result?.ok) throw new Error(result?.error || "No se pudieron marcar las lecturas.");
    const updatedIds = new Set(visiblePendingIds);
    readings = readings.map((item) => updatedIds.has(item.id) ? { ...item, read: true } : item);
    pendingBulkActions.delete("mark-read");
    await renderAfterConcurrentReadingsChange(versionAtStart);
    restoreBulkActionFocus(actionButton, restoreFocus);
    setStatus(`Marcadas como leídas: ${result.updatedCount}.`);
  } catch (error) {
    setStatus(error.message || "No se pudieron marcar las lecturas.", true);
    await loadReadings();
    restoreBulkActionFocus(actionButton, restoreFocus);
  } finally {
    pendingBulkActions.delete("mark-read");
    syncBulkActionDisabled();
  }
}

async function markVisibleAsPending() {
  if (visibleReadIds.length === 0) return;
  if (pendingBulkActions.has("mark-pending")) return;
  pendingBulkActions.add("mark-pending");
  const versionAtStart = readingsChangeVersion;
  const ids = [...visibleReadIds];
  const actionButton = elements.markVisiblePendingButton;
  const restoreFocus = document.activeElement === actionButton;
  actionButton.disabled = true;

  try {
    const result = await chrome.runtime.sendMessage({ type: "mark-pending-readings", ids });
    if (!result?.ok) throw new Error(result?.error || "No se pudieron devolver las lecturas a pendientes.");
    const updatedIds = new Set(ids);
    readings = readings.map((item) => updatedIds.has(item.id) ? { ...item, read: false } : item);
    pendingBulkActions.delete("mark-pending");
    await renderAfterConcurrentReadingsChange(versionAtStart);
    restoreBulkActionFocus(actionButton, restoreFocus);
    setStatus(`Devueltas a pendientes: ${result.updatedCount}.`);
  } catch (error) {
    setStatus(error.message || "No se pudieron devolver las lecturas a pendientes.", true);
    await loadReadings();
    restoreBulkActionFocus(actionButton, restoreFocus);
  } finally {
    pendingBulkActions.delete("mark-pending");
    syncBulkActionDisabled();
  }
}

async function openVisiblePending() {
  if (visiblePendingUrls.length === 0 || openingPending || openingPendingBatch) return;
  const actionButton = elements.openVisiblePendingButton;
  const restoreFocus = document.activeElement === actionButton;
  let pendingUrls = [...visiblePendingUrls];
  let batchSize = Math.min(MAX_OPEN_TABS, pendingUrls.length);
  if (batchSize > 1 && !window.confirm(`¿Abrir el siguiente bloque de hasta ${batchSize} páginas pendientes en segundo plano? Se seguirá el orden actual de los resultados.`)) return;
  openingPendingBatch = true;
  actionButton.disabled = true;
  setPendingNavigationDisabled(true);
  let openedCount = 0;
  let skippedCount = 0;
  let startIndex = 0;
  try {
    const stored = await chrome.storage.local.get([LAST_OPENED_PENDING_KEY, LAST_OPENED_PENDING_TOKEN_KEY]);
    pendingUrls = [...visiblePendingUrls];
    if (pendingUrls.length === 0) {
      setStatus("Los resultados ya no contienen lecturas pendientes para abrir.");
      return;
    }
    const refreshedBatchSize = Math.min(MAX_OPEN_TABS, pendingUrls.length);
    if (refreshedBatchSize > batchSize && refreshedBatchSize > 1 &&
      !window.confirm(`La lista cambió. ¿Abrir ahora ${refreshedBatchSize} páginas pendientes en segundo plano?`)) return;
    batchSize = refreshedBatchSize;
    const lastIndex = pendingUrls.indexOf(stored[LAST_OPENED_PENDING_KEY]);
    startIndex = lastIndex < 0 ? 0 : (lastIndex + 1) % pendingUrls.length;
    const urls = Array.from(
      { length: batchSize },
      (_value, offset) => pendingUrls[(startIndex + offset) % pendingUrls.length]
    );

    for (const url of urls) {
      if (!visiblePendingUrls.includes(url)) {
        skippedCount += 1;
        continue;
      }
      const position = await rememberOpenedPending(url);
      try {
        await chrome.tabs.create({ url, active: false });
      } catch (error) {
        await rollbackOpenedPending(
          url,
          position.token,
          position.previousUrl,
          position.previousToken
        );
        throw error;
      }
      openedCount += 1;
    }
    setStatus(openedCount === 0 && skippedCount > 0
      ? "Los pendientes del bloque ya no coinciden con la lista actual."
      : `Abiertas ${openedCount} ${openedCount === 1 ? "página pendiente" : "páginas pendientes"} en segundo plano, desde la posición ${startIndex + 1} de ${pendingUrls.length}.${skippedCount > 0 ? ` Se omitieron ${skippedCount} que cambiaron durante la apertura.` : ""}`);
  } catch (error) {
    const message = error.message || "No se pudieron abrir todas las páginas pendientes.";
    setStatus(openedCount > 0 ? `Se abrieron ${openedCount} páginas del bloque antes del error. ${message}` : message, true);
  } finally {
    openingPendingBatch = false;
    actionButton.disabled = visiblePendingUrls.length === 0;
    setPendingNavigationDisabled(visiblePendingUrls.length === 0);
    restoreBulkActionFocus(actionButton, restoreFocus);
  }
}

async function openPendingRelative(direction) {
  const button = direction > 0 ? elements.openNextPendingButton : elements.openPreviousPendingButton;
  if (!button || openingPending || openingPendingBatch) return;
  const pendingUrls = [...visiblePendingUrls];
  if (pendingUrls.length === 0) return;
  openingPending = true;
  setPendingNavigationDisabled(true);
  let opened = false;
  let positionRemembered = true;

  try {
    const stored = await chrome.storage.local.get([LAST_OPENED_PENDING_KEY, LAST_OPENED_PENDING_TOKEN_KEY]);
    const lastOpenedUrl = stored[LAST_OPENED_PENDING_KEY];
    const lastIndex = pendingUrls.indexOf(lastOpenedUrl);
    const targetIndex = lastIndex < 0
      ? direction > 0 ? 0 : pendingUrls.length - 1
      : (lastIndex + direction + pendingUrls.length) % pendingUrls.length;
    const url = pendingUrls[targetIndex];
    let position;
    try {
      position = await rememberOpenedPending(url);
    } catch {
      positionRemembered = false;
    }
    try {
      await chrome.tabs.create({ url, active: true });
    } catch (error) {
      await rollbackOpenedPending(
        url,
        position?.token,
        position?.previousUrl,
        position?.previousToken
      );
      throw error;
    }
    opened = true;
    const relative = direction > 0 ? "siguiente" : "anterior";
    setStatus(positionRemembered
      ? `Abierta la lectura ${relative} (${targetIndex + 1} de ${pendingUrls.length}).`
      : `Abierta la lectura ${relative}, pero no se pudo recordar la posición.`);
  } catch (error) {
    setStatus(opened
      ? "La lectura se abrió, pero no se pudo recordar la posición."
      : error.message || "No se pudo abrir la siguiente lectura pendiente.", true);
  } finally {
    openingPending = false;
    setPendingNavigationDisabled(visiblePendingUrls.length === 0);
  }
}

function setPendingNavigationDisabled(disabled) {
  if (elements.openNextPendingButton) elements.openNextPendingButton.disabled = disabled;
  if (elements.openPreviousPendingButton) elements.openPreviousPendingButton.disabled = disabled;
}

function openNextPending() {
  return openPendingRelative(1);
}

function openPreviousPending() {
  return openPendingRelative(-1);
}

async function updateVisibleFavorites() {
  if (visibleFavoriteIdsToUpdate.length === 0) return;
  if (pendingBulkActions.has("favorites")) return;
  pendingBulkActions.add("favorites");
  const versionAtStart = readingsChangeVersion;
  const ids = [...visibleFavoriteIdsToUpdate];
  const favorite = visibleFavoriteTarget;
  const actionButton = elements.toggleVisibleFavoritesButton;
  const restoreFocus = document.activeElement === actionButton;
  actionButton.disabled = true;

  try {
    const result = await chrome.runtime.sendMessage({ type: "set-favorites", ids, favorite });
    if (!result?.ok) throw new Error(result?.error || "No se pudieron actualizar las favoritas.");
    const updatedIds = new Set(result.updatedIds);
    readings = readings.map((item) => updatedIds.has(item.id) ? { ...item, favorite } : item);
    pendingBulkActions.delete("favorites");
    await renderAfterConcurrentReadingsChange(versionAtStart);
    restoreBulkActionFocus(actionButton, restoreFocus);
    setStatus(favorite
      ? `Añadidas a favoritas: ${result.updatedCount}.`
      : `Quitadas de favoritas: ${result.updatedCount}.`);
  } catch (error) {
    setStatus(error.message || "No se pudieron actualizar las favoritas.", true);
    await loadReadings();
    restoreBulkActionFocus(actionButton, restoreFocus);
  } finally {
    pendingBulkActions.delete("favorites");
    syncBulkActionDisabled();
  }
}

function exportVisibleReadings() {
  if (visibleReadings.length === 0) return;

  try {
    const date = dateForFilename();
    if (elements.exportFormat?.value === "markdown") {
      downloadTextFile(createMarkdownBackup(visibleReadings), "text/markdown;charset=utf-8", `bandeja-de-lectura-filtrada-${date}.md`);
      setStatus(`Markdown exportado con ${visibleReadings.length} ${visibleReadings.length === 1 ? "resultado filtrado" : "resultados filtrados"}.`);
      return;
    }
    if (elements.exportFormat?.value === "csv") {
      downloadTextFile(createCsvBackup(visibleReadings), "text/csv;charset=utf-8", `bandeja-de-lectura-filtrada-${date}.csv`);
      setStatus(`CSV exportado con ${visibleReadings.length} ${visibleReadings.length === 1 ? "resultado filtrado" : "resultados filtrados"}.`);
      return;
    }
    if (elements.exportFormat?.value === "tsv") {
      downloadTextFile(createTsvBackup(visibleReadings), "text/tab-separated-values;charset=utf-8", `bandeja-de-lectura-filtrada-${date}.tsv`);
      setStatus(`TSV exportado con ${visibleReadings.length} ${visibleReadings.length === 1 ? "resultado filtrado" : "resultados filtrados"}.`);
      return;
    }
    if (elements.exportFormat?.value === "urls") {
      downloadTextFile(createUrlListBackup(visibleReadings), "text/plain;charset=utf-8", `bandeja-de-lectura-filtrada-${date}.txt`);
      setStatus(`Lista de URL exportada con ${visibleReadings.length} ${visibleReadings.length === 1 ? "resultado filtrado" : "resultados filtrados"}.`);
      return;
    }
    if (elements.exportFormat?.value === "html") {
      downloadTextFile(createBookmarkHtml(visibleReadings), "text/html;charset=utf-8", `bandeja-de-lectura-filtrada-${date}.html`);
      setStatus(`Marcadores HTML exportados con ${visibleReadings.length} ${visibleReadings.length === 1 ? "resultado filtrado" : "resultados filtrados"}.`);
      return;
    }
    const backup = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      readings: visibleReadings
    };
    downloadTextFile(JSON.stringify(backup, null, 2), "application/json", `bandeja-de-lectura-filtrada-${date}.json`);
    setStatus(`Exportados ${visibleReadings.length} ${visibleReadings.length === 1 ? "resultado filtrado" : "resultados filtrados"}.`);
  } catch {
    setStatus("No se pudieron exportar las lecturas visibles.", true);
  }
}

async function addTagToVisibleReadings(event) {
  event.preventDefault();
  const ids = visibleReadings.map((item) => item.id);
  const focusOrigin = elements.tagVisibleForm.contains(document.activeElement) ? document.activeElement : null;
  const tag = elements.tagVisibleInput.value.trim().toLocaleLowerCase("es");
  if (ids.length === 0) return;
  if (!tag || tag.length > MAX_TAG_LENGTH || tag.includes(",")) {
    setStatus("La etiqueta debe tener entre 1 y 32 caracteres y no contener comas.", true);
    elements.tagVisibleInput.focus();
    return;
  }
  if (pendingBulkActions.has("add-tag")) return;
  pendingBulkActions.add("add-tag");
  const versionAtStart = readingsChangeVersion;

  const submitButton = elements.tagVisibleForm.querySelector("button[type='submit']");
  submitButton.disabled = true;
  try {
    const result = await chrome.runtime.sendMessage({ type: "add-tag-to-readings", ids, tag });
    if (!result?.ok) throw new Error(result?.error || "No se pudo añadir la etiqueta.");
    const updatedIds = new Set(result.updatedIds);
    readings = readings.map((item) => updatedIds.has(item.id)
      ? { ...item, tags: [...(item.tags || []), tag] }
      : item);
    elements.tagVisibleInput.value = "";
    pendingBulkActions.delete("add-tag");
    await renderAfterConcurrentReadingsChange(versionAtStart);
    restoreTagFormFocus(focusOrigin);
    let message = result.updatedCount > 0
      ? `Etiqueta añadida a ${result.updatedCount} ${result.updatedCount === 1 ? "lectura" : "lecturas"}.`
      : result.skippedCount > 0 && result.alreadyTaggedCount === 0
        ? "No se pudo añadir la etiqueta a ninguna lectura."
        : "La etiqueta ya estaba aplicada a las lecturas visibles.";
    if (result.skippedCount > 0) message += ` Omitidas ${result.skippedCount} por el límite de 10 etiquetas.`;
    if (result.alreadyTaggedCount > 0 && result.updatedCount > 0) message += ` Ya la tenían ${result.alreadyTaggedCount}.`;
    setStatus(message);
  } catch (error) {
    setStatus(error.message || "No se pudo añadir la etiqueta.", true);
    await loadReadings();
  } finally {
    pendingBulkActions.delete("add-tag");
    syncBulkActionDisabled();
  }
}

async function removeTagFromVisibleReadings() {
  if (pendingBulkActions.has("remove-tag")) return;
  const focusOrigin = elements.tagVisibleForm.contains(document.activeElement) ? document.activeElement : null;
  const tag = elements.tagVisibleInput.value.trim().toLocaleLowerCase("es");
  const matchingIds = visibleReadings
    .filter((item) => (item.tags || []).includes(tag))
    .map((item) => item.id);
  if (matchingIds.length === 0) return;

  pendingBulkActions.add("remove-tag");
  const versionAtStart = readingsChangeVersion;
  elements.removeVisibleTagButton.disabled = true;
  try {
    const result = await chrome.runtime.sendMessage({ type: "remove-tag-from-readings", ids: matchingIds, tag });
    if (!result?.ok) throw new Error(result?.error || "No se pudo quitar la etiqueta.");
    const updatedIds = new Set(result.updatedIds);
    readings = readings.map((item) => updatedIds.has(item.id)
      ? { ...item, tags: item.tags.filter((itemTag) => itemTag !== tag) }
      : item);
    pendingBulkActions.delete("remove-tag");
    await renderAfterConcurrentReadingsChange(versionAtStart);
    restoreTagFormFocus(focusOrigin);
    setStatus(`Etiqueta quitada de ${result.updatedCount} ${result.updatedCount === 1 ? "lectura" : "lecturas"}.`);
  } catch (error) {
    setStatus(error.message || "No se pudo quitar la etiqueta.", true);
    await loadReadings();
  } finally {
    pendingBulkActions.delete("remove-tag");
    syncBulkActionDisabled();
  }
}

function updateRemoveTagButton() {
  if (!elements.removeVisibleTagButton) return;
  const tag = elements.tagVisibleInput.value.trim().toLocaleLowerCase("es");
  elements.removeVisibleTagButton.disabled = pendingBulkActions.has("remove-tag") || !tag || !visibleReadings.some((item) => (item.tags || []).includes(tag));
}

function syncBulkActionDisabled() {
  if (elements.markVisibleReadButton) {
    elements.markVisibleReadButton.disabled = visiblePendingIds.length === 0 || pendingBulkActions.has("mark-read");
  }
  if (elements.markVisiblePendingButton) {
    elements.markVisiblePendingButton.disabled = visibleReadIds.length === 0 || pendingBulkActions.has("mark-pending");
  }
  if (elements.deleteVisibleReadButton) {
    elements.deleteVisibleReadButton.disabled = visibleReadIds.length === 0 || pendingBulkActions.has("delete");
  }
  if (elements.toggleVisibleFavoritesButton) {
    elements.toggleVisibleFavoritesButton.disabled = visibleFavoriteIdsToUpdate.length === 0 || pendingBulkActions.has("favorites");
  }
  if (elements.tagVisibleForm) {
    const submitButton = elements.tagVisibleForm.querySelector("button[type='submit']");
    if (submitButton) submitButton.disabled = pendingBulkActions.has("add-tag");
  }
  updateRemoveTagButton();
}

function restoreTagFormFocus(focusOrigin) {
  if (!focusOrigin) return;
  if (document.activeElement !== focusOrigin && document.activeElement !== document.body) return;
  if (elements.tagVisibleForm.hidden) {
    elements.search.focus();
  } else {
    elements.tagVisibleInput.focus();
  }
}

function restoreBulkActionFocus(button, shouldRestore) {
  if (!shouldRestore) return;
  if (document.activeElement !== button && document.activeElement !== document.body) return;
  if (button.isConnected && !button.hidden && !button.disabled) {
    button.focus();
  } else {
    elements.search.focus();
  }
}

async function handleStatusAction(event) {
  if (!event.target.closest("button[data-action='undo-delete']")) return;
  await undoDelete();
}

async function handleEditSubmit(event) {
  const form = event.target.closest("form[data-edit-form]");
  if (!form) return;
  event.preventDefault();

  const id = form.dataset.id;
  const title = form.elements.namedItem("title").value.trim();
  const url = form.elements.namedItem("url").value.trim();
  const excerpt = form.elements.namedItem("excerpt").value.trim();
  const note = form.elements.namedItem("note").value.trim();
  const tags = parseTags(form.elements.namedItem("tags").value);

  if (!title || title.length > 500) {
    setStatus("El título debe tener entre 1 y 500 caracteres.", true);
    return;
  }
  if (!isWebUrl(url) || url.length > 4096) {
    setStatus("Introduce una dirección http o https válida, de hasta 4096 caracteres.", true);
    return;
  }
  if (excerpt.length > 500) {
    setStatus("El fragmento no puede superar los 500 caracteres.", true);
    return;
  }
  if (note.length > 2000) {
    setStatus("La nota no puede superar los 2000 caracteres.", true);
    return;
  }
  if (tags === null) {
    setStatus("Usa hasta 10 etiquetas de un máximo de 32 caracteres cada una.", true);
    return;
  }
  const baseline = editingDraft?.id === id
    ? editingDraft.baseline
    : editableValuesForReading(readings.find((item) => item.id === id) || {});
  const changes = {};
  for (const [name, value] of Object.entries({ title, url, excerpt, note })) {
    if (value !== baseline[name]) changes[name] = value;
  }
  const baselineTags = parseTags(baseline.tags) || [];
  if (JSON.stringify(tags) !== JSON.stringify(baselineTags)) changes.tags = tags;

  if (Object.keys(changes).length === 0) {
    editingId = null;
    renderReadings();
    if (editingDraft?.id === id) editingDraft = null;
    focusEditButton(id);
    setStatus("No había cambios que guardar.");
    return;
  }
  if (pendingEditSaves.has(id)) return;
  pendingEditSaves.add(id);
  form.querySelector("button[type='submit']").disabled = true;
  const versionAtStart = readingsChangeVersion;
  try {
    const result = await chrome.runtime.sendMessage({
      type: "update-reading",
      id,
      changes
    });
    if (!result?.ok) throw new Error(result?.error || "No se pudieron guardar los cambios.");
    editingId = null;
    if (versionAtStart !== readingsChangeVersion) await loadReadings();
    else {
      readings = readings.map((item) => item.id === id ? result.reading : item);
      renderReadings();
    }
    if (editingDraft?.id === id) editingDraft = null;
    focusEditButton(id);
    setStatus("Cambios guardados.");
  } catch (error) {
    setStatus(error.message || "No se pudieron guardar los cambios.", true);
    await loadReadings();
  } finally {
    pendingEditSaves.delete(id);
    syncEditSaveDisabled(id);
  }
}

function syncEditSaveDisabled(id) {
  const form = [...elements.list.querySelectorAll("form[data-edit-form]")]
    .find((item) => item.dataset.id === id);
  const saveButton = form?.querySelector("button[type='submit']");
  if (saveButton) saveButton.disabled = pendingEditSaves.has(id);
}

function handleFilterChange(event) {
  const button = event.target.closest("button[data-filter]");
  if (!button || !validFilter(button.dataset.filter)) return;

  activeFilter = button.dataset.filter;
  renderedLimit = PAGE_SIZE;
  syncFilterButtons();
  renderReadings();
  void saveFilterPreference({ filter: activeFilter });
}

function handleDateFilterChange() {
  activeDateFilter = validDateFilter(elements.dateFilter.value) ? elements.dateFilter.value : "all";
  renderedLimit = PAGE_SIZE;
  renderReadings();
  void saveFilterPreference({ dateFilter: activeDateFilter });
}

function handleTagFilter(event) {
  const button = event.target.closest("button[data-tag-filter], button[data-untagged-filter]");
  if (!button) return;
  toggleTagFilter(button.dataset.tagFilter || "", button.dataset.untaggedFilter === "true");
}

function toggleTagFilter(tag, selectingUntagged) {
  const isAlreadySelected = selectingUntagged
    ? activeUntagged
    : !activeUntagged && activeTag === tag;
  activeUntagged = selectingUntagged && !isAlreadySelected;
  activeTag = activeUntagged || isAlreadySelected ? "" : tag;
  renderedLimit = PAGE_SIZE;
  renderReadings();
  focusTagFilter(activeTag, activeUntagged);
  void saveFilterPreference({ tag: activeTag, untagged: activeUntagged });
}

function handleSiteFilter(event) {
  if (!event.target.closest("button[data-clear-domain-filter]")) return;
  activeDomain = "";
  renderedLimit = PAGE_SIZE;
  renderReadings();
  elements.search.focus();
  void saveFilterPreference({ domain: activeDomain });
}

function focusTagFilter(tag, untagged) {
  const buttons = [...elements.tagFilters.querySelectorAll("button[data-tag-filter], button[data-untagged-filter]")];
  const button = buttons.find((item) => untagged
    ? item.dataset.untaggedFilter === "true"
    : item.dataset.tagFilter === tag);
  (button || elements.search).focus();
}

function focusListAction(action, id) {
  const button = [...elements.list.querySelectorAll("button[data-action]")]
    .find((item) => item.dataset.action === action && item.dataset.id === id);
  (button || elements.search).focus();
}

function captureReadingControlFocus() {
  const activeElement = document.activeElement;
  if (!(activeElement instanceof HTMLElement) || !elements.list.contains(activeElement)) return null;
  const card = activeElement.closest(".reading-card");
  if (!card) return null;
  if (activeElement.matches("a.reading-title")) return { id: card.dataset.id, kind: "title" };
  const action = activeElement.closest("button[data-action]");
  if (!action) return null;
  return {
    id: card.dataset.id,
    kind: "action",
    action: action.dataset.action,
    tag: action.dataset.tag,
    textKind: action.dataset.textKind
  };
}

function restoreReadingControlFocus(focus) {
  if (!focus) return;
  const card = [...elements.list.querySelectorAll(".reading-card")]
    .find((item) => item.dataset.id === focus.id);
  const target = focus.kind === "title"
    ? card?.querySelector("a.reading-title")
    : [...(card?.querySelectorAll("button[data-action]") || [])].find((button) =>
      button.dataset.action === focus.action &&
      button.dataset.tag === focus.tag &&
      button.dataset.textKind === focus.textKind
    );
  (target && !target.disabled ? target : elements.search).focus();
}

function handleSearchInput() {
  collapsedSearchTexts.clear();
  renderedLimit = PAGE_SIZE;
  renderReadings();
}

function clearFilters() {
  activeFilter = "all";
  activeTag = "";
  activeUntagged = false;
  activeDomain = "";
  activeDateFilter = "all";
  elements.search.value = "";
  if (elements.dateFilter) elements.dateFilter.value = activeDateFilter;
  renderedLimit = PAGE_SIZE;
  syncFilterButtons();
  renderReadings();
  void saveFilterPreference({
    filter: activeFilter,
    tag: activeTag,
    untagged: activeUntagged,
    domain: activeDomain,
    dateFilter: activeDateFilter
  });
  elements.search.focus();
}

function handleKeyboardShortcuts(event) {
  const target = event.target;
  const editForm = target instanceof HTMLElement ? target.closest("form[data-edit-form]") : null;
  const isEditingText = target instanceof HTMLElement && (
    target.isContentEditable || target.matches("input, textarea, select") || target.closest("[contenteditable='true']")
  );

  if (
    event.key === "?" && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditingText && elements.shortcutHelp
  ) {
    event.preventDefault();
    elements.shortcutHelp.open = true;
    elements.shortcutHelp.querySelector("summary")?.focus();
    return;
  }

  if (
    event.key.toLowerCase() === "a" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey &&
    !isEditingText && elements.addUrlInput
  ) {
    event.preventDefault();
    elements.addUrlInput.focus();
    return;
  }

  if (
    event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && editForm
  ) {
    event.preventDefault();
    editForm.requestSubmit();
    return;
  }
  if (
    event.key === "Enter" && target === elements.search && !event.ctrlKey && !event.metaKey && !event.altKey &&
    !event.shiftKey && !event.repeat && !event.isComposing && visibleReadings.length > 0 && !openingSearchResult
  ) {
    const reading = visibleReadings.find((item) => isWebUrl(item.url));
    if (!reading) return;
    event.preventDefault();
    openSearchResult(reading);
    return;
  }
  if (
    event.key.toLowerCase() === "z" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey &&
    !isEditingText && lastDeletedReadings.length > 0
  ) {
    event.preventDefault();
    undoDelete();
    return;
  }
  if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditingText) {
    event.preventDefault();
    elements.search.focus();
    elements.search.select();
    return;
  }
  if (
    event.key.toLowerCase() === "f" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey && !isEditingText
  ) {
    event.preventDefault();
    elements.search.focus();
    elements.search.select();
    return;
  }
  if (
    event.key.toLowerCase() === "s" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey &&
    !isEditingText && elements.saveButton && !elements.saveButton.disabled
  ) {
    event.preventDefault();
    saveCurrentPage();
    return;
  }
  if (
    event.key.toLowerCase() === "n" && event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditingText &&
    elements.openPreviousPendingButton && !elements.openPreviousPendingButton.hidden && !elements.openPreviousPendingButton.disabled
  ) {
    event.preventDefault();
    openPreviousPending();
    return;
  }
  if (
    event.key.toLowerCase() === "n" && !event.ctrlKey && !event.metaKey && !event.altKey && !isEditingText &&
    !event.shiftKey &&
    elements.openNextPendingButton && !elements.openNextPendingButton.hidden && !elements.openNextPendingButton.disabled
  ) {
    event.preventDefault();
    openNextPending();
    return;
  }
  if (event.key !== "Escape") return;

  if (editingId) {
    event.preventDefault();
    const id = editingId;
    editingId = null;
    renderReadings();
    if (editingDraft?.id === id) editingDraft = null;
    focusEditButton(id);
    setStatus("Edición cancelada.");
    return;
  }
  const openDetailsSummary = target instanceof HTMLElement
    ? target.closest("details[open] > summary")
    : null;
  if (openDetailsSummary) {
    event.preventDefault();
    openDetailsSummary.parentElement.open = false;
    return;
  }
  const expandedTextButton = target instanceof HTMLElement
    ? target.closest("button[data-action='toggle-text'][aria-expanded='true']")
    : null;
  if (expandedTextButton) {
    event.preventDefault();
    expandedTextButton.click();
    return;
  }
  if (target === elements.search && elements.search.value) {
    event.preventDefault();
    elements.search.value = "";
    handleSearchInput();
    return;
  }
  if (
    elements.addUrlForm && elements.addUrlForm.contains(target) &&
    (elements.addUrlInput.value || elements.addUrlTitle.value)
  ) {
    event.preventDefault();
    elements.addUrlForm.reset();
    setStatus("Campos para añadir URL vaciados.");
    return;
  }
  if (isEditingText && target !== elements.search) return;
  if (activeFilter !== "all" || activeDomain || activeTag || activeUntagged || activeDateFilter !== "all") {
    event.preventDefault();
    activeFilter = "all";
    activeDomain = "";
    activeTag = "";
    activeUntagged = false;
    activeDateFilter = "all";
    if (elements.dateFilter) elements.dateFilter.value = activeDateFilter;
    renderedLimit = PAGE_SIZE;
    syncFilterButtons();
    renderReadings();
    void saveFilterPreference({
      filter: activeFilter,
      tag: activeTag,
      untagged: activeUntagged,
      domain: activeDomain,
      dateFilter: activeDateFilter
    });
    elements.search.focus();
  }
}

async function openSearchResult(reading) {
  openingSearchResult = true;
  let positionRemembered = true;
  let previousUrl;
  let previousToken;
  let positionToken;
  let previousPositionKnown = false;
  try {
    if (!reading.read) {
      try {
        const position = await rememberOpenedPending(reading.url);
        previousUrl = position.previousUrl;
        previousToken = position.previousToken;
        positionToken = position.token;
        previousPositionKnown = true;
      } catch {
        positionRemembered = false;
      }
    }
    try {
      await chrome.tabs.create({ url: reading.url, active: true });
    } catch (error) {
      if (!reading.read && previousPositionKnown) {
        await rollbackOpenedPending(reading.url, positionToken, previousUrl, previousToken);
      }
      throw error;
    }
    setStatus(positionRemembered
      ? "Abriendo el primer resultado visible."
      : "Resultado abierto; no se pudo recordar la posición de navegación.");
  } catch (error) {
    setStatus(error.message || "No se pudo abrir el primer resultado visible.", true);
  } finally {
    openingSearchResult = false;
  }
}

function showMoreReadings() {
  renderedLimit += PAGE_SIZE;
  renderReadings();
  if (elements.showMoreButton?.hidden && !editingId) {
    elements.list.querySelector(".reading-card:last-child .reading-title")?.focus();
  }
}

function renderReadings() {
  captureEditingDraft();
  const query = normalizeSearchText(elements.search.value);
  if (elements.clearFiltersButton) {
    const hasFilters = Boolean(query || activeFilter !== "all" || activeTag || activeUntagged || activeDomain || activeDateFilter !== "all");
    elements.clearFiltersButton.hidden = !hasFilters;
  }
  const previousTag = activeTag;
  const previousUntagged = activeUntagged;
  const previousDomain = activeDomain;
  const availableTags = getAvailableTags();
  if (activeDomain && !readings.some((item) => hostnameFrom(item.url) === activeDomain)) activeDomain = "";
  if (activeTag && !availableTags.includes(activeTag)) activeTag = "";
  if (activeUntagged && !readings.some((item) => !item.tags?.length)) activeUntagged = false;
  if (readingsLoaded) {
    const changedFilters = {};
    if (activeTag !== previousTag) changedFilters.tag = activeTag;
    if (activeUntagged !== previousUntagged) changedFilters.untagged = activeUntagged;
    if (activeDomain !== previousDomain) changedFilters.domain = activeDomain;
    if (Object.keys(changedFilters).length > 0) void saveFilterPreference(changedFilters);
  }
  renderSiteFilter();
  const searchMatches = new WeakMap();
  const matchesSearch = (item) => {
    if (query.length === 0) return true;
    const cached = searchMatches.get(item);
    if (cached !== undefined) return cached;
    const matches = getNormalizedSearchFields(item).some((value) => value.includes(query));
    searchMatches.set(item, matches);
    return matches;
  };
  const byDomain = getOrderedReadings().filter((item) => !activeDomain || hostnameFrom(item.url) === activeDomain);
  const dateFilterNow = Date.now();
  const byDate = byDomain.filter((item) => matchesDateFilter(item, dateFilterNow));
  const matchingForTagCounts = byDate.filter(matchesActiveFilter).filter(matchesSearch);
  renderTagFilters(availableTags, matchingForTagCounts);
  const byTag = byDate.filter((item) => activeUntagged
    ? !item.tags?.length
    : !activeTag || (item.tags || []).includes(activeTag));
  const byStatus = byTag.filter(matchesActiveFilter);
  const matchingSearch = byTag.filter(matchesSearch);
  const filtered = byStatus.filter(matchesSearch);
  if (editingDraft?.activeFieldName && !filtered.slice(0, renderedLimit).some((item) => item.id === editingDraft.id)) {
    editingDraft.activeFieldName = "";
    editingDraft.selectionStart = null;
    editingDraft.selectionEnd = null;
  }
  renderFilterCounts(matchingSearch);
  visibleReadings = filtered;
  visiblePendingIds = filtered.filter((item) => !item.read).map((item) => item.id);
  visiblePendingUrls = [...new Set(filtered.filter((item) => !item.read && isWebUrl(item.url)).map((item) => item.url))];
  visibleReadIds = filtered.filter((item) => item.read).map((item) => item.id);
  const nonFavoriteIds = filtered.filter((item) => item.favorite !== true).map((item) => item.id);
  visibleFavoriteTarget = nonFavoriteIds.length > 0;
  visibleFavoriteIdsToUpdate = visibleFavoriteTarget
    ? nonFavoriteIds
    : filtered.filter((item) => item.favorite === true).map((item) => item.id);
  if (elements.markVisibleReadButton) {
    elements.markVisibleReadButton.hidden = visiblePendingIds.length === 0;
    elements.markVisibleReadButton.disabled = visiblePendingIds.length === 0;
    elements.markVisibleReadButton.textContent = `Marcar leídas filtradas (${visiblePendingIds.length})`;
  }
  if (elements.markVisiblePendingButton) {
    elements.markVisiblePendingButton.hidden = visibleReadIds.length === 0;
    elements.markVisiblePendingButton.disabled = visibleReadIds.length === 0;
    elements.markVisiblePendingButton.textContent = `Volver a pendientes filtradas (${visibleReadIds.length})`;
  }
  if (elements.deleteVisibleReadButton) {
    elements.deleteVisibleReadButton.hidden = visibleReadIds.length === 0;
    elements.deleteVisibleReadButton.disabled = visibleReadIds.length === 0;
    elements.deleteVisibleReadButton.textContent = `Eliminar leídas filtradas (${visibleReadIds.length})`;
  }
  if (elements.exportVisibleButton) {
    elements.exportVisibleButton.hidden = visibleReadings.length === 0;
    elements.exportVisibleButton.textContent = `Exportar filtradas (${visibleReadings.length})`;
  }
  if (elements.printButton) elements.printButton.hidden = visibleReadings.length === 0;
  if (elements.exportFormatControl) elements.exportFormatControl.hidden = visibleReadings.length === 0;
  if (elements.toggleVisibleFavoritesButton) {
    elements.toggleVisibleFavoritesButton.hidden = visibleFavoriteIdsToUpdate.length === 0;
    elements.toggleVisibleFavoritesButton.disabled = visibleFavoriteIdsToUpdate.length === 0;
    elements.toggleVisibleFavoritesButton.textContent = visibleFavoriteTarget
      ? `Marcar favoritas filtradas (${visibleFavoriteIdsToUpdate.length})`
      : `Quitar favoritas filtradas (${visibleFavoriteIdsToUpdate.length})`;
  }
  if (elements.tagVisibleForm) elements.tagVisibleForm.hidden = visibleReadings.length === 0;
  updateRemoveTagButton();
  syncBulkActionDisabled();
  if (elements.openVisiblePendingButton) {
    elements.openVisiblePendingButton.hidden = visiblePendingUrls.length === 0;
    elements.openVisiblePendingButton.disabled = visiblePendingUrls.length === 0 || openingPendingBatch;
    elements.openVisiblePendingButton.textContent = visiblePendingUrls.length > MAX_OPEN_TABS
      ? `Abrir ${MAX_OPEN_TABS} pendientes filtradas (de ${visiblePendingUrls.length})`
      : `Abrir pendientes filtradas (${visiblePendingUrls.length})`;
  }
  if (elements.openNextPendingButton) {
    elements.openNextPendingButton.hidden = visiblePendingUrls.length === 0;
    elements.openNextPendingButton.disabled = visiblePendingUrls.length === 0 || openingPending || openingPendingBatch;
  }
  if (elements.openPreviousPendingButton) {
    elements.openPreviousPendingButton.hidden = visiblePendingUrls.length === 0;
    elements.openPreviousPendingButton.disabled = visiblePendingUrls.length === 0 || openingPending || openingPendingBatch;
  }
  const pendingCount = readings.filter((item) => !item.read).length;

  elements.count.textContent = String(pendingCount);
  elements.count.setAttribute("aria-label", `${pendingCount} lecturas pendientes`);
  elements.list.replaceChildren();
  const renderedCount = Math.min(filtered.length, renderedLimit);
  if (elements.bulkScopeNote) elements.bulkScopeNote.hidden = filtered.length === 0;
  if (elements.resultsSummary) {
    elements.resultsSummary.textContent = filtered.length === 0
      ? "Sin resultados"
      : `Mostrando ${renderedCount} de ${filtered.length} ${filtered.length === 1 ? "resultado" : "resultados"}`;
  }
  if (elements.showMoreButton) {
    const remaining = filtered.length - renderedCount;
    elements.showMoreButton.hidden = remaining <= 0;
    elements.showMoreButton.textContent = `Mostrar ${Math.min(PAGE_SIZE, remaining)} más`;
  }

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const title = document.createElement("strong");
    const description = document.createElement("span");

    if (readings.length === 0) {
      title.textContent = "Tu bandeja está vacía";
      description.textContent = elements.addUrlForm
        ? "Guarda una página o pega su URL para volver a ella cuando tengas tiempo."
        : "Guarda una página y vuelve a ella cuando tengas tiempo.";
    } else if (byDate.length === 0) {
      title.textContent = activeDateFilter === "today"
        ? "No hay lecturas de hoy"
        : activeDateFilter === "yesterday"
        ? "No hay lecturas de ayer"
        : activeDateFilter === "week"
        ? "No hay lecturas de los últimos 7 días"
        : activeDateFilter === "month" ? "No hay lecturas de los últimos 30 días"
          : activeDateFilter === "middle" ? "No hay lecturas de hace entre 31 y 90 días"
          : activeDateFilter === "quarter" ? "No hay lecturas de los últimos 90 días"
            : activeDateFilter === "older90" ? "No hay lecturas anteriores a 90 días"
              : "No hay lecturas anteriores a 30 días";
      description.textContent = "Elige otro periodo o limpia los filtros.";
    } else if (byStatus.length === 0) {
      title.textContent = activeDomain
        ? `No hay lecturas de ${activeDomain} en este filtro`
        : activeUntagged
        ? "No hay lecturas sin etiquetas en este filtro"
        : activeTag ? `No hay lecturas con la etiqueta «${activeTag}» en este filtro`
        : activeFilter === "pending" ? "No tienes lecturas pendientes"
          : activeFilter === "read" ? "Aún no has marcado lecturas como leídas" : "Aún no tienes favoritas";
      description.textContent = activeDomain || activeTag || activeUntagged
        ? "Prueba con otro filtro de sitio o etiqueta, o cambia el estado."
        : "Puedes cambiar el filtro para consultar el resto de la bandeja.";
    } else {
      title.textContent = "No hay resultados";
      description.textContent = "Prueba con otro título, dirección o fragmento.";
    }

    empty.append(title, description);
    elements.list.append(empty);
    return;
  }

  for (const item of filtered.slice(0, renderedLimit)) elements.list.append(createReadingCard(item, query));
  restoreEditingDraftFocus();
}

function captureEditingDraft() {
  const form = elements.list.querySelector("form[data-edit-form]");
  if (!form || form.dataset.id !== editingId) return;
  const activeElement = document.activeElement;
  const activeField = form.contains(activeElement) ? activeElement : null;
  let selectionStart = null;
  let selectionEnd = null;
  if (activeField && typeof activeField.selectionStart === "number") {
    selectionStart = activeField.selectionStart;
    selectionEnd = activeField.selectionEnd;
  }
  editingDraft = {
    id: form.dataset.id,
    baseline: editingDraft?.id === form.dataset.id
      ? editingDraft.baseline
      : editableValuesForReading(readings.find((item) => item.id === form.dataset.id) || {}),
    values: Object.fromEntries(["title", "url", "excerpt", "note", "tags"].map((name) => [
      name,
      form.elements.namedItem(name).value
    ])),
    activeFieldName: activeField?.name || "",
    selectionStart,
    selectionEnd
  };
}

function editableValuesForReading(item) {
  return {
    title: item.title || "",
    url: item.url || "",
    excerpt: item.excerpt || "",
    note: item.note || "",
    tags: (item.tags || []).join(", ")
  };
}

function restoreEditingDraftFocus() {
  if (!editingDraft?.activeFieldName) return;
  const form = [...elements.list.querySelectorAll("form[data-edit-form]")]
    .find((item) => item.dataset.id === editingDraft.id);
  const field = form?.elements.namedItem(editingDraft.activeFieldName);
  if (!field) return;
  field.focus();
  if (editingDraft.selectionStart !== null && typeof field.setSelectionRange === "function") {
    try {
      field.setSelectionRange(editingDraft.selectionStart, editingDraft.selectionEnd);
    } catch {
      // Some input types do not support restoring a text selection.
    }
  }
}

function matchesActiveFilter(item) {
  if (activeFilter === "pending") return !item.read;
  if (activeFilter === "read") return item.read;
  if (activeFilter === "favorite") return item.favorite === true;
  return true;
}

function normalizeSearchText(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es");
}

function getNormalizedSearchFields(item) {
  let fields = readingSearchIndex.get(item);
  if (!fields) {
    fields = [item.title, item.url, item.excerpt, item.note, ...(item.tags || [])]
      .map(normalizeSearchText);
    readingSearchIndex.set(item, fields);
  }
  return fields;
}

function searchMatchRanges(value, query) {
  const needle = Array.from(normalizeSearchText(query));
  if (needle.length === 0) return [];

  const characters = [];
  const ranges = [];
  for (let offset = 0; offset < value.length;) {
    const character = String.fromCodePoint(value.codePointAt(offset));
    const end = offset + character.length;
    const normalized = Array.from(normalizeSearchText(character));
    if (normalized.length === 0 && /[\u0300-\u036f]/u.test(character) && ranges.length > 0) {
      ranges[ranges.length - 1].end = end;
    } else {
      for (const normalizedCharacter of normalized) {
        characters.push(normalizedCharacter);
        ranges.push({ start: offset, end });
      }
    }
    offset = end;
  }

  const matches = [];
  let lastEnd = 0;
  for (let index = 0; index <= characters.length - needle.length;) {
    let matchesNeedle = true;
    for (let part = 0; part < needle.length; part += 1) {
      if (characters[index + part] !== needle[part]) {
        matchesNeedle = false;
        break;
      }
    }
    if (matchesNeedle) {
      const start = ranges[index].start;
      const end = ranges[index + needle.length - 1].end;
      if (start >= lastEnd) {
        matches.push({ start, end });
        lastEnd = end;
        index += needle.length;
        continue;
      }
    }
    index += 1;
  }
  return matches;
}

function appendHighlightedText(element, value, query) {
  const matches = searchMatchRanges(value, query);
  if (matches.length === 0) {
    element.append(document.createTextNode(value));
    return;
  }

  let offset = 0;
  for (const match of matches) {
    element.append(document.createTextNode(value.slice(offset, match.start)));
    const highlight = document.createElement("mark");
    highlight.className = "search-match";
    highlight.textContent = value.slice(match.start, match.end);
    element.append(highlight);
    offset = match.end;
  }
  element.append(document.createTextNode(value.slice(offset)));
}

function renderFilterCounts(items) {
  const counts = {
    all: items.length,
    pending: items.filter((item) => !item.read).length,
    read: items.filter((item) => item.read).length,
    favorite: items.filter((item) => item.favorite === true).length
  };
  for (const button of elements.filters.querySelectorAll("button[data-filter]")) {
    const filter = button.dataset.filter;
    const label = FILTER_LABELS[filter];
    if (!label) continue;
    button.textContent = `${label} (${counts[filter]})`;
    button.setAttribute("aria-label", `${label}: ${counts[filter]} ${counts[filter] === 1 ? "lectura" : "lecturas"}`);
  }
}

function renderTagFilters(tags, matchingItems) {
  const focusedButton = elements.tagFilters.contains(document.activeElement)
    ? document.activeElement.closest("button[data-tag-filter], button[data-untagged-filter]")
    : null;
  const focusedTag = focusedButton?.dataset.tagFilter;
  const focusedUntagged = focusedButton?.dataset.untaggedFilter === "true";
  const tagCounts = new Map(tags.map((tag) => [tag, 0]));
  let untaggedCount = 0;
  for (const item of matchingItems) {
    if (!item.tags?.length) {
      untaggedCount += 1;
      continue;
    }
    for (const tag of item.tags) {
      if (tagCounts.has(tag)) tagCounts.set(tag, tagCounts.get(tag) + 1);
    }
  }
  elements.tagFilters.hidden = tags.length === 0 && untaggedCount === 0;
  elements.tagFilters.replaceChildren();
  if (tags.length === 0 && untaggedCount === 0) {
    if (focusedButton) elements.search.focus();
    return;
  }

  const allButton = document.createElement("button");
  allButton.className = `tag-filter-button${!activeTag && !activeUntagged ? " is-active" : ""}`;
  allButton.type = "button";
  allButton.dataset.tagFilter = "";
  allButton.setAttribute("aria-pressed", String(!activeTag && !activeUntagged));
  allButton.textContent = `Todas las etiquetas (${matchingItems.length})`;
  allButton.setAttribute("aria-label", `Todas las etiquetas: ${matchingItems.length} ${matchingItems.length === 1 ? "lectura" : "lecturas"}`);
  elements.tagFilters.append(allButton);

  if (untaggedCount > 0) {
    const untaggedButton = document.createElement("button");
    untaggedButton.className = `tag-filter-button${activeUntagged ? " is-active" : ""}`;
    untaggedButton.type = "button";
    untaggedButton.dataset.untaggedFilter = "true";
    untaggedButton.setAttribute("aria-pressed", String(activeUntagged));
    untaggedButton.setAttribute("aria-label", `Sin etiqueta: ${untaggedCount} ${untaggedCount === 1 ? "lectura" : "lecturas"}`);
    untaggedButton.textContent = `Sin etiqueta (${untaggedCount})`;
    elements.tagFilters.append(untaggedButton);
  }

  for (const tag of tags) {
    const button = document.createElement("button");
    button.className = `tag-filter-button${!activeUntagged && activeTag === tag ? " is-active" : ""}`;
    button.type = "button";
    button.dataset.tagFilter = tag;
    button.setAttribute("aria-pressed", String(!activeUntagged && activeTag === tag));
    const count = tagCounts.get(tag) || 0;
    button.textContent = `${tag} (${count})`;
    button.setAttribute("aria-label", `${tag}: ${count} ${count === 1 ? "lectura" : "lecturas"}`);
    elements.tagFilters.append(button);
  }

  if (focusedButton) {
    const replacement = [...elements.tagFilters.querySelectorAll("button[data-tag-filter], button[data-untagged-filter]")]
      .find((button) => focusedUntagged
        ? button.dataset.untaggedFilter === "true"
        : button.dataset.tagFilter === focusedTag);
    (replacement || allButton).focus();
  }
}

function updateTagSuggestions() {
  if (!elements.tagSuggestions) return;
  const counts = new Map();
  for (const item of readings) {
    const tags = Array.isArray(item.tags) ? item.tags : [];
    for (const tag of tags) counts.set(tag, (counts.get(tag) || 0) + 1);
  }
  const suggestions = [...counts.entries()]
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0], "es", { sensitivity: "base" }))
    .slice(0, 50)
    .map(([tag]) => {
      const option = document.createElement("option");
      option.value = tag;
      return option;
    });
  elements.tagSuggestions.replaceChildren(...suggestions);
}

function renderSiteFilter() {
  if (!elements.siteFilter) return;
  const hadFocus = elements.siteFilter.contains(document.activeElement);
  elements.siteFilter.hidden = !activeDomain;
  elements.siteFilter.replaceChildren();
  if (!activeDomain) {
    if (hadFocus) elements.search.focus();
    return;
  }

  const button = document.createElement("button");
  button.className = "tag-filter-button is-active";
  button.type = "button";
  button.dataset.clearDomainFilter = "true";
  button.setAttribute("aria-label", `Quitar el filtro del sitio ${activeDomain}`);
  button.textContent = `Sitio: ${activeDomain} ×`;
  elements.siteFilter.append(button);
  if (hadFocus) button.focus();
}

function compareReadings(left, right) {
  if (activeSort === "site") {
    const siteDifference = hostnameFrom(left.url).localeCompare(hostnameFrom(right.url), "es", { sensitivity: "base" });
    if (siteDifference !== 0) return siteDifference;
    return (Number(right.createdAt) || 0) - (Number(left.createdAt) || 0);
  }
  if (activeSort === "favorites") {
    const favoriteDifference = Number(right.favorite === true) - Number(left.favorite === true);
    if (favoriteDifference !== 0) return favoriteDifference;
    return (Number(right.createdAt) || 0) - (Number(left.createdAt) || 0);
  }
  if (activeSort === "title") {
    return String(left.title || "").localeCompare(String(right.title || ""), "es", { sensitivity: "base" });
  }
  const difference = (Number(left.createdAt) || 0) - (Number(right.createdAt) || 0);
  return activeSort === "oldest" ? difference : -difference;
}

function getOrderedReadings() {
  if (orderedReadingsSource !== readings || orderedReadingsSort !== activeSort) {
    orderedReadingsSource = readings;
    orderedReadingsSort = activeSort;
    orderedReadingsCache = [...readings].sort(compareReadings);
  }
  return orderedReadingsCache;
}

function getAvailableTags() {
  if (availableTagsSource !== readings) {
    availableTagsSource = readings;
    availableTagsCache = [...new Set(readings.flatMap((item) => item.tags || []))]
      .sort((a, b) => a.localeCompare(b, "es"));
  }
  return availableTagsCache;
}

function createReadingCard(item, query) {
  const card = document.createElement("article");
  card.className = `reading-card${item.read ? " is-read" : ""}${item.favorite ? " is-favorite" : ""}`;
  card.dataset.id = item.id;

  const meta = document.createElement("div");
  meta.className = "card-meta";
  const domain = document.createElement("button");
  domain.className = "domain-filter";
  domain.type = "button";
  domain.dataset.action = "filter-domain";
  const hostname = hostnameFrom(item.url);
  const isActiveDomain = activeDomain === hostname;
  domain.dataset.domain = hostname;
  domain.textContent = hostname;
  domain.setAttribute("aria-pressed", String(isActiveDomain));
  domain.setAttribute("aria-label", isActiveDomain
    ? `Quitar el filtro del sitio ${hostname}`
    : `Filtrar por sitio ${hostname}`);
  const date = document.createElement("time");
  const createdAt = validTimestamp(item.createdAt) ?? Date.now();
  date.dateTime = new Date(createdAt).toISOString();
  date.textContent = formatDate(createdAt);
  const fullDate = formatFullDate(createdAt);
  date.title = fullDate;
  date.setAttribute("aria-label", `Guardada el ${fullDate}`);
  meta.append(domain, date);

  const title = document.createElement("a");
  title.className = "reading-title";
  title.href = isWebUrl(item.url) ? item.url : "#";
  if (!isWebUrl(item.url)) title.setAttribute("aria-disabled", "true");
  title.target = "_blank";
  title.rel = "noopener noreferrer";
  appendHighlightedText(title, item.title || item.url, query);

  const heading = document.createElement("h2");
  heading.className = "reading-heading";
  heading.append(title);

  card.append(meta, heading);
  const printState = document.createElement("p");
  printState.className = "print-reading-state";
  printState.textContent = [item.read ? "Leída" : "Pendiente", item.favorite ? "Favorita" : ""]
    .filter(Boolean)
    .join(" · ");
  card.append(printState);
  const visibleTitle = item.title || item.url;
  if (
    query &&
    !normalizeSearchText(visibleTitle).includes(query) &&
    normalizeSearchText(item.url).includes(query)
  ) {
    const urlMatch = document.createElement("p");
    urlMatch.className = "reading-url-match";
    urlMatch.append(document.createTextNode("Coincidencia en dirección: "));
    appendHighlightedText(urlMatch, item.url, query);
    card.append(urlMatch);
  }
  if (item.excerpt) {
    appendExpandableText(card, item, "excerpt", item.excerpt, query);
  }
  if (item.note) {
    appendExpandableText(card, item, "note", item.note, query);
  }
  if (item.tags?.length) {
    const tags = document.createElement("div");
    tags.className = "reading-tags";
    for (const tag of item.tags) {
      const tagButton = document.createElement("button");
      tagButton.className = "tag-chip";
      tagButton.type = "button";
      tagButton.dataset.action = "filter-tag";
      tagButton.dataset.tag = tag;
      appendHighlightedText(tagButton, tag, query);
      const isActiveTag = !activeUntagged && activeTag === tag;
      tagButton.setAttribute("aria-pressed", String(isActiveTag));
      tagButton.setAttribute("aria-label", isActiveTag
        ? `Quitar el filtro de la etiqueta ${tag}`
        : `Filtrar por etiqueta ${tag}`);
      tags.append(tagButton);
    }
    card.append(tags);
  }

  if (editingId === item.id) {
    card.append(createEditForm(item));
    return card;
  }

  const actions = document.createElement("div");
  actions.className = "card-actions";
  const readingLabel = item.title || item.url;
  const editButton = document.createElement("button");
  editButton.className = "text-button edit";
  editButton.type = "button";
  editButton.dataset.action = "edit";
  editButton.dataset.id = item.id;
  editButton.textContent = "Editar";
  editButton.setAttribute("aria-label", `Editar «${readingLabel}»`);
  const favoriteButton = document.createElement("button");
  favoriteButton.className = "text-button favorite";
  favoriteButton.type = "button";
  favoriteButton.dataset.action = "toggle-favorite";
  favoriteButton.dataset.id = item.id;
  favoriteButton.disabled = pendingReadingActions.has(`${item.id}:toggle-favorite`);
  favoriteButton.setAttribute("aria-pressed", String(item.favorite === true));
  favoriteButton.setAttribute("aria-label", item.favorite
    ? `Quitar «${readingLabel}» de favoritas`
    : `Añadir «${readingLabel}» a favoritas`);
  favoriteButton.title = item.favorite ? "Quitar de favoritas" : "Añadir a favoritas";
  favoriteButton.textContent = item.favorite ? "★" : "☆";
  const readButton = document.createElement("button");
  readButton.className = "text-button";
  readButton.type = "button";
  readButton.dataset.action = "toggle-read";
  readButton.dataset.id = item.id;
  readButton.disabled = pendingReadingActions.has(`${item.id}:toggle-read`);
  readButton.textContent = item.read ? "Marcar pendiente" : "Marcar leída";
  readButton.setAttribute("aria-label", item.read
    ? `Marcar «${readingLabel}» como pendiente`
    : `Marcar «${readingLabel}» como leída`);
  const deleteButton = document.createElement("button");
  deleteButton.className = "text-button delete";
  deleteButton.type = "button";
  deleteButton.dataset.action = "delete";
  deleteButton.dataset.id = item.id;
  deleteButton.disabled = pendingReadingActions.has(`${item.id}:delete`);
  deleteButton.textContent = "Eliminar";
  deleteButton.setAttribute("aria-label", `Eliminar «${readingLabel}»`);
  actions.append(favoriteButton, editButton, readButton, deleteButton);
  card.append(actions);

  return card;
}

function appendExpandableText(card, item, textKind, value, query) {
  const key = `${item.id}:${textKind}`;
  const matchedBySearch = Boolean(query) && normalizeSearchText(value).includes(query);
  const expanded = expandedReadingTexts.has(key) || (matchedBySearch && !collapsedSearchTexts.has(key));
  const paragraph = document.createElement("p");
  paragraph.className = textKind === "excerpt" ? "excerpt" : "note-preview";
  paragraph.id = `reading-${textKind}-${item.id}`;
  if (textKind === "note") {
    const label = document.createElement("strong");
    label.textContent = "Nota · ";
    paragraph.append(label);
    appendHighlightedText(paragraph, value, query);
  } else {
    appendHighlightedText(paragraph, value, query);
  }
  paragraph.classList.toggle("is-expanded", expanded);
  card.append(paragraph);

  if (value.length <= 120) return;
  const button = document.createElement("button");
  button.className = "expand-text-button";
  button.type = "button";
  button.dataset.action = "toggle-text";
  button.dataset.id = item.id;
  button.dataset.textKind = textKind;
  button.setAttribute("aria-expanded", String(expanded));
  button.setAttribute("aria-controls", paragraph.id);
  button.textContent = textExpansionLabel(textKind, expanded);
  button.setAttribute("aria-label", textExpansionAccessibleLabel(item, textKind, expanded));
  card.append(button);
}

function textExpansionLabel(textKind, expanded) {
  const subject = textKind === "excerpt" ? "fragmento" : "nota";
  const genderedComplete = textKind === "excerpt" ? "completo" : "completa";
  return expanded ? `Ocultar ${subject}` : `Ver ${subject} ${genderedComplete}`;
}

function textExpansionAccessibleLabel(item, textKind, expanded) {
  return `${textExpansionLabel(textKind, expanded)} de «${item.title || item.url}»`;
}

function focusEditButton(id) {
  const button = [...elements.list.querySelectorAll("button[data-action='edit']")]
    .find((item) => item.dataset.id === id);
  (button || elements.search).focus();
}

function createEditForm(item) {
  const form = document.createElement("form");
  form.className = "edit-form";
  form.dataset.editForm = "";
  form.dataset.id = item.id;

  const titleLabel = document.createElement("label");
  titleLabel.className = "edit-field";
  titleLabel.textContent = "Título";
  const titleInput = document.createElement("input");
  titleInput.name = "title";
  titleInput.type = "text";
  titleInput.maxLength = 500;
  titleInput.required = true;
  titleInput.value = item.title || "";
  titleLabel.append(titleInput);

  const urlLabel = document.createElement("label");
  urlLabel.className = "edit-field";
  urlLabel.textContent = "Dirección web";
  const urlInput = document.createElement("input");
  urlInput.name = "url";
  urlInput.type = "url";
  urlInput.maxLength = 4096;
  urlInput.required = true;
  urlInput.value = item.url;
  urlLabel.append(urlInput);

  const excerptLabel = document.createElement("label");
  excerptLabel.className = "edit-field";
  excerptLabel.textContent = "Fragmento";
  const excerptInput = document.createElement("textarea");
  excerptInput.name = "excerpt";
  excerptInput.maxLength = 500;
  excerptInput.rows = 3;
  excerptInput.value = item.excerpt || "";
  excerptLabel.append(excerptInput);

  const noteLabel = document.createElement("label");
  noteLabel.className = "edit-field";
  noteLabel.textContent = "Nota personal";
  const noteInput = document.createElement("textarea");
  noteInput.name = "note";
  noteInput.maxLength = 2000;
  noteInput.rows = 3;
  noteInput.value = item.note || "";
  noteLabel.append(noteInput);

  const tagsLabel = document.createElement("label");
  tagsLabel.className = "edit-field";
  tagsLabel.textContent = "Etiquetas (separadas por comas)";
  const tagsInput = document.createElement("input");
  tagsInput.name = "tags";
  tagsInput.type = "text";
  tagsInput.maxLength = MAX_TAG_INPUT_LENGTH;
  tagsInput.setAttribute("list", "tag-suggestions");
  tagsInput.placeholder = "trabajo, historia, por revisar";
  tagsInput.value = (item.tags || []).join(", ");
  tagsLabel.append(tagsInput);

  const actions = document.createElement("div");
  actions.className = "edit-actions";
  const saveButton = document.createElement("button");
  saveButton.className = "edit-save";
  saveButton.type = "submit";
  saveButton.setAttribute("aria-keyshortcuts", "Control+Enter Meta+Enter");
  saveButton.title = "Atajo: Ctrl+Enter / ⌘Enter";
  saveButton.textContent = "Guardar cambios";
  saveButton.disabled = pendingEditSaves.has(item.id);
  const cancelButton = document.createElement("button");
  cancelButton.className = "edit-cancel";
  cancelButton.type = "button";
  cancelButton.dataset.action = "cancel-edit";
  cancelButton.dataset.id = item.id;
  cancelButton.textContent = "Cancelar";
  actions.append(saveButton, cancelButton);

  form.append(titleLabel, urlLabel, excerptLabel, noteLabel, tagsLabel, actions);
  if (editingDraft?.id === item.id) {
    for (const [name, value] of Object.entries(editingDraft.values)) {
      const field = form.elements.namedItem(name);
      if (field) field.value = value;
    }
  }
  return form;
}

function parseTags(value) {
  const tags = [];
  const seen = new Set();
  const values = value.split(",").map((tag) => tag.trim()).filter(Boolean);
  if (values.length > MAX_TAGS_PER_READING || values.some((tag) => tag.length > MAX_TAG_LENGTH)) return null;

  for (const value of values) {
    const tag = value.toLocaleLowerCase("es");
    if (!seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
  }
  return tags;
}

function hostnameFrom(url) {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

function isWebUrl(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function formatDate(timestamp) {
  return new Intl.DateTimeFormat("es", { day: "numeric", month: "short" }).format(new Date(timestamp));
}

function formatFullDate(timestamp) {
  return new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(timestamp));
}

function setStatus(message, isError = false, undoItems = undefined, undoToken = undefined) {
  statusChangeVersion += 1;
  const undoButtonHadFocus = elements.status.querySelector("button[data-action='undo-delete']") === document.activeElement;
  elements.status.replaceChildren(document.createTextNode(message));
  elements.status.dataset.error = String(isError);
  const hadUndoItems = lastDeletedReadings.length > 0;
  const previousUndoItems = [...lastDeletedReadings];
  const previousUndoToken = lastDeletedUndoToken;
  const nextUndoItems = undoItems === undefined ? lastDeletedReadings : undoItems;
  lastDeletedReadings = nextUndoItems;
  if (undoItems !== undefined && nextUndoItems.length === 0 && hadUndoItems) {
    void clearPersistedDeleteUndoIfMatches(previousUndoItems, undoToken ?? previousUndoToken);
  }
  if (undoItems !== undefined) {
    lastDeletedUndoToken = nextUndoItems.length > 0 ? (undoToken ?? lastDeletedUndoToken) : null;
  }

  if (nextUndoItems.length > 0) {
    const undoButton = document.createElement("button");
    undoButton.className = "undo-button";
    undoButton.type = "button";
    undoButton.dataset.action = "undo-delete";
    undoButton.dataset.id = nextUndoItems.length === 1 ? nextUndoItems[0].id : "multiple";
    undoButton.setAttribute("aria-keyshortcuts", "Control+Z Meta+Z");
    undoButton.title = "Atajo: Ctrl+Z / ⌘Z";
    undoButton.textContent = "Deshacer";
    undoButton.setAttribute("aria-label", nextUndoItems.length === 1
      ? `Deshacer eliminación de «${nextUndoItems[0].title || nextUndoItems[0].url}»`
      : `Deshacer eliminación de ${nextUndoItems.length} lecturas`);
    undoButton.disabled = undoInProgress;
    elements.status.append(" ", undoButton);
    if (undoButtonHadFocus && !undoButton.disabled) undoButton.focus();
  }
}
