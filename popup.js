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
const MAX_EXCERPT_LENGTH = 500;
const MAX_NOTE_LENGTH = 2000;
const TAG_SEPARATOR_LENGTH = 2;
const MAX_TAG_INPUT_LENGTH = MAX_TAGS_PER_READING * MAX_TAG_LENGTH + (MAX_TAGS_PER_READING - 1) * TAG_SEPARATOR_LENGTH;
const SORT_OPTIONS = ["newest", "oldest", "title", "favorites", "site", "pending"];
const FILTER_LABELS = { all: "Todas", pending: "Pendientes", read: "Leídas", favorite: "Favoritas" };
const DATE_FILTERS = ["all", "future", "today", "yesterday", "week", "month", "middle", "quarter", "older", "older90", "custom"];
const readingSearchIndex = new WeakMap();

const elements = {
  count: document.querySelector("#reading-count"),
  list: document.querySelector("#reading-list"),
  addUrlForm: document.querySelector("#add-url-form"),
  addUrlInput: document.querySelector("#add-url"),
  addUrlTitle: document.querySelector("#add-url-title"),
  addUrlNote: document.querySelector("#add-url-note"),
  addUrlTags: document.querySelector("#add-url-tags"),
  addUrlFavorite: document.querySelector("#add-url-favorite"),
  urlListForm: document.querySelector("#url-list-form"),
  urlListInput: document.querySelector("#url-list-input"),
  urlListPreview: document.querySelector("#url-list-preview"),
  saveButton: document.querySelector("#save-page"),
  savePageNote: document.querySelector("#save-page-note"),
  savePageTags: document.querySelector("#save-page-tags"),
  savePageFavorite: document.querySelector("#save-page-favorite"),
  settingsButton: document.querySelector("#open-settings"),
  inboxButton: document.querySelector("#open-inbox"),
  search: document.querySelector("#search"),
  filters: document.querySelector("#filters"),
  clearFiltersButton: document.querySelector("#clear-filters"),
  sort: document.querySelector("#reading-sort"),
  dateFilter: document.querySelector("#date-filter"),
  dateFrom: document.querySelector("#date-from"),
  dateTo: document.querySelector("#date-to"),
  customDateDetails: document.querySelector("#custom-date-details"),
  customDateForm: document.querySelector("#custom-date-form"),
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
  copyVisibleUrlsButton: document.querySelector("#copy-visible-urls"),
  copyVisibleMarkdownButton: document.querySelector("#copy-visible-markdown"),
  copyVisibleExcerptsButton: document.querySelector("#copy-visible-excerpts"),
  copyVisibleNotesButton: document.querySelector("#copy-visible-notes"),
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
  printFilterSummary: document.querySelector("#print-filter-summary"),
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
let tagFilterQuery = "";
let activeDomain = "";
let activeSort = "newest";
let activeDateFilter = "all";
let activeDateFrom = "";
let activeDateTo = "";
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
let urlListPreviewTimer = null;

elements.saveButton?.addEventListener("click", saveCurrentPage);
elements.addUrlForm?.addEventListener("submit", saveEnteredUrl);
elements.urlListForm?.addEventListener("submit", addUrlList);
elements.urlListInput?.addEventListener("input", updatePastedUrlPreview);
elements.settingsButton.addEventListener("click", openSettings);
elements.inboxButton?.addEventListener("click", openFullInbox);
elements.search.addEventListener("input", handleSearchInput);
elements.filters.addEventListener("click", handleFilterChange);
elements.clearFiltersButton?.addEventListener("click", clearFilters);
elements.sort.addEventListener("change", saveSortPreference);
elements.dateFilter?.addEventListener("change", handleDateFilterChange);
elements.dateFrom?.addEventListener("input", syncDateRangeConstraints);
elements.dateTo?.addEventListener("input", syncDateRangeConstraints);
elements.customDateForm?.addEventListener("submit", applyCustomDateFilter);
elements.densityToggle?.addEventListener("click", toggleCompactMode);
elements.themeToggle?.addEventListener("click", toggleDarkMode);
elements.printButton?.addEventListener("click", () => window.print());
elements.siteFilter?.addEventListener("click", handleSiteFilter);
elements.tagFilters.addEventListener("click", handleTagFilter);
elements.tagFilters.addEventListener("input", handleTagFilterSearch);
elements.markVisibleReadButton?.addEventListener("click", markVisibleAsRead);
elements.markVisiblePendingButton?.addEventListener("click", markVisibleAsPending);
elements.deleteVisibleReadButton?.addEventListener("click", deleteVisibleReadings);
elements.exportVisibleButton?.addEventListener("click", exportVisibleReadings);
elements.copyVisibleUrlsButton?.addEventListener("click", copyVisibleUrls);
elements.copyVisibleMarkdownButton?.addEventListener("click", copyVisibleMarkdown);
elements.copyVisibleExcerptsButton?.addEventListener("click", copyVisibleExcerpts);
elements.copyVisibleNotesButton?.addEventListener("click", copyVisibleNotes);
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
    if (elements.urlListInput?.value.trim()) updatePastedUrlPreview();
    shouldRender = true;
  }
  if (changes[VIEW_SETTINGS_KEY]) {
    viewSettingsChangeVersion += 1;
    const settings = changes[VIEW_SETTINGS_KEY].newValue || {};
    activeSort = validSort(settings.sort) ? settings.sort : "newest";
    activeDateFilter = validDateFilter(settings.dateFilter) ? settings.dateFilter : "all";
    setActiveDateRange(settings.dateFrom, settings.dateTo);
    if (activeDateFrom || activeDateTo) activeDateFilter = "custom";
    else if (activeDateFilter === "custom") activeDateFilter = "all";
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
    setActiveDateRange(settings.dateFrom, settings.dateTo);
    if (activeDateFrom || activeDateTo) activeDateFilter = "custom";
    else if (activeDateFilter === "custom") activeDateFilter = "all";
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

function isValidDateInput(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00`);
  const [year, month, day] = value.split("-").map(Number);
  return Number.isFinite(date.getTime()) && date.getFullYear() === year &&
    date.getMonth() === month - 1 && date.getDate() === day;
}

function setActiveDateRange(from, to) {
  activeDateFrom = isValidDateInput(from) ? from : "";
  activeDateTo = isValidDateInput(to) ? to : "";
  if (activeDateFrom && activeDateTo && activeDateFrom > activeDateTo) {
    activeDateFrom = "";
    activeDateTo = "";
  }
  if (elements.dateFrom) elements.dateFrom.value = activeDateFrom;
  if (elements.dateTo) elements.dateTo.value = activeDateTo;
  syncDateRangeConstraints();
  if (elements.customDateDetails) {
    elements.customDateDetails.open = Boolean(activeDateFrom || activeDateTo);
    const summary = elements.customDateDetails.querySelector("summary");
    if (summary) {
      const range = [
        activeDateFrom && `Desde ${formatCustomDate(activeDateFrom)}`,
        activeDateTo && `hasta ${formatCustomDate(activeDateTo)}`
      ].filter(Boolean);
      summary.textContent = range.length ? `Intervalo: ${range.join(" ")}` : "Intervalo personalizado";
    }
  }
}

function syncDateRangeConstraints() {
  if (!elements.dateFrom || !elements.dateTo) return;
  const from = isValidDateInput(elements.dateFrom.value) ? elements.dateFrom.value : "";
  const to = isValidDateInput(elements.dateTo.value) ? elements.dateTo.value : "";
  elements.dateFrom.max = to;
  elements.dateTo.min = from;
}

function validTimestamp(value) {
  const timestamp = Number(value);
  return Number.isFinite(timestamp) && Math.abs(timestamp) <= 8.64e15 ? timestamp : null;
}

function matchesDateFilter(item, now) {
  const createdAt = validTimestamp(item.createdAt);
  if (createdAt === null) return false;
  if (activeDateFrom || activeDateTo) {
    if (activeDateFrom && createdAt < new Date(`${activeDateFrom}T00:00:00`).getTime()) return false;
    if (activeDateTo) {
      const endExclusive = new Date(`${activeDateTo}T00:00:00`);
      endExclusive.setDate(endExclusive.getDate() + 1);
      if (createdAt >= endExclusive.getTime()) return false;
    }
    return true;
  }
  if (activeDateFilter === "all" || activeDateFilter === "custom") return true;
  return matchesRelativeDateFilter(item, now, activeDateFilter);
}

function matchesRelativeDateFilter(item, now, filter) {
  const createdAt = validTimestamp(item.createdAt);
  if (createdAt === null) return false;
  if (filter === "future") return createdAt > now;
  if (createdAt > now) return false;
  const savedDate = new Date(createdAt);
  const currentDate = new Date(now);
  if (filter === "today") {
    return savedDate.getFullYear() === currentDate.getFullYear() &&
      savedDate.getMonth() === currentDate.getMonth() && savedDate.getDate() === currentDate.getDate();
  }
  if (filter === "yesterday") {
    currentDate.setDate(currentDate.getDate() - 1);
    return savedDate.getFullYear() === currentDate.getFullYear() &&
      savedDate.getMonth() === currentDate.getMonth() && savedDate.getDate() === currentDate.getDate();
  }
  const age = now - createdAt;
  if (typeof filter === "number") return age <= filter * 24 * 60 * 60 * 1000;
  if (filter === "week") return age <= 7 * 24 * 60 * 60 * 1000;
  if (filter === "month") return age <= 30 * 24 * 60 * 60 * 1000;
  if (filter === "middle") return age > 30 * 24 * 60 * 60 * 1000 && age <= 90 * 24 * 60 * 60 * 1000;
  if (filter === "quarter") return age <= 90 * 24 * 60 * 60 * 1000;
  if (filter === "older90") return age > 90 * 24 * 60 * 60 * 1000;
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
    if (elements.urlListInput?.value.trim()) updatePastedUrlPreview();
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
  const tags = parseTags(elements.savePageTags?.value || "");
  if (tags === null) {
    setStatus(`Usa hasta ${MAX_TAGS_PER_READING} etiquetas de ${MAX_TAG_LENGTH} caracteres como máximo.`, true);
    elements.savePageTags?.focus();
    return;
  }
  elements.saveButton.disabled = true;
  elements.saveButton.setAttribute("aria-busy", "true");
  setStatus("Guardando página…");

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No se encontró la pestaña activa.");

    const result = await chrome.runtime.sendMessage({
      type: "save-current-page",
      tabId: tab.id,
      tags,
      favorite: elements.savePageFavorite.checked,
      note: elements.savePageNote.value
    });
    if (!result?.ok) throw new Error(result?.error || "No se pudo guardar esta página.");

    elements.savePageTags.value = "";
    elements.savePageNote.value = "";
    elements.savePageFavorite.checked = false;
    const details = savedReadingDetails(result);
    setStatus(result.reopened
      ? `Lectura devuelta a pendientes${details ? ` y actualizada: ${details}` : ""}.`
      : result.duplicate
        ? details ? `Lectura existente actualizada: ${details}.` : "Esta lectura ya está en la bandeja."
        : `Página guardada${details ? `; ${details}` : ""}.`);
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
  const tags = parseTags(elements.addUrlTags.value);
  if (tags === null) {
    setStatus(`Usa hasta ${MAX_TAGS_PER_READING} etiquetas de ${MAX_TAG_LENGTH} caracteres como máximo.`, true);
    elements.addUrlTags.focus();
    return;
  }
  submitButton.disabled = true;
  setStatus("Guardando enlace…");

  try {
    const result = await chrome.runtime.sendMessage({
      type: "save-url",
      url: elements.addUrlInput.value.trim(),
      title: elements.addUrlTitle.value.trim(),
      tags,
      favorite: elements.addUrlFavorite.checked,
      note: elements.addUrlNote.value
    });
    if (!result?.ok) throw new Error(result?.error || "No se pudo guardar el enlace.");
    const savedTitle = String(result.reading?.title || result.reading?.url || "Enlace");
    const statusTitle = savedTitle.length > 100 ? `${savedTitle.slice(0, 99)}…` : savedTitle;
    elements.addUrlInput.value = "";
    elements.addUrlTitle.value = "";
    elements.addUrlNote.value = "";
    elements.addUrlTags.value = "";
    elements.addUrlFavorite.checked = false;
    const details = savedReadingDetails(result);
    setStatus(result.reopened
      ? `«${statusTitle}» devuelta a pendientes${details ? ` y actualizada: ${details}` : ""}.`
      : result.duplicate
        ? details ? `«${statusTitle}» actualizada: ${details}.` : `«${statusTitle}» ya estaba en la bandeja.`
        : `Enlace guardado: «${statusTitle}»${details ? `; ${details}` : ""}.`);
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
  const submittedText = elements.urlListInput.value;
  submitButton.disabled = true;
  setStatus("Validando la lista de URL…");

  try {
    const readingsToAdd = parsePastedUrlList(submittedText);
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
    const inputChangedDuringSave = elements.urlListInput.value !== submittedText;
    if (!inputChangedDuringSave) elements.urlListInput.value = "";
    updatePastedUrlPreview();
    const resultMessage = result.addedCount === 0
      ? `No se añadieron lecturas; ${result.duplicateCount} ya estaban guardadas.`
      : `Añadidas ${result.addedCount} ${result.addedCount === 1 ? "lectura" : "lecturas"}; omitidas ${result.duplicateCount} repetidas.`;
    setStatus(inputChangedDuringSave
      ? `${resultMessage} Se conservó la lista que editaste durante la operación.`
      : resultMessage);
  } catch (error) {
    setStatus(error.message || "No se pudo añadir la lista de URL.", true);
  } finally {
    submitButton.disabled = false;
    if (hadInputFocus) elements.urlListInput.focus();
    else submitButton.focus();
  }
}

function updatePastedUrlPreview() {
  if (!elements.urlListPreview) return;
  if (urlListPreviewTimer !== null) clearTimeout(urlListPreviewTimer);
  const text = elements.urlListInput.value;
  if (!text.trim()) {
    elements.urlListPreview.textContent = "";
    elements.urlListPreview.classList.remove("has-error");
    return;
  }

  urlListPreviewTimer = setTimeout(() => {
    urlListPreviewTimer = null;
    try {
      const parsed = parsePastedUrlList(text);
      const uniqueReadings = new Map(parsed.map((reading) => [JSON.stringify([reading.url, reading.excerpt || ""]), reading]));
      const duplicateCount = parsed.length - uniqueReadings.size;
      const savedKeys = new Set(readings.map((reading) => JSON.stringify([reading.url, reading.excerpt || ""])));
      const noteSummary = (count, onlyNew = false) => {
        if (onlyNew) return count === 1 ? "1 lectura nueva con nota" : `${count} lecturas nuevas con nota`;
        return count === 1 ? "1 lectura con nota" : `${count} lecturas con nota`;
      };
      const alreadySavedCount = readingsLoaded
        ? [...uniqueReadings.values()].filter((reading) => savedKeys.has(JSON.stringify([reading.url, reading.excerpt || ""]))).length
        : null;
      if (alreadySavedCount === null) {
        const summary = duplicateCount > 0
          ? `${uniqueReadings.size} ${uniqueReadings.size === 1 ? "lectura distinta" : "lecturas distintas"}; ${duplicateCount} ${duplicateCount === 1 ? "repetida" : "repetidas"} en la lista.`
          : `${uniqueReadings.size} ${uniqueReadings.size === 1 ? "lectura" : "lecturas"} listas para añadir.`;
        const noteCount = [...uniqueReadings.values()].filter((reading) => reading.note?.trim()).length;
        elements.urlListPreview.textContent = `${summary}${noteCount > 0 ? ` ${noteSummary(noteCount)}.` : ""}`;
      } else {
        const newReadings = [...uniqueReadings.values()]
          .filter((reading) => !savedKeys.has(JSON.stringify([reading.url, reading.excerpt || ""])));
        const newCount = newReadings.length;
        const parts = [
          `${newCount} ${newCount === 1 ? "lectura nueva" : "lecturas nuevas"}`,
          `${alreadySavedCount} ${alreadySavedCount === 1 ? "ya guardada" : "ya guardadas"}`
        ];
        const noteCount = newReadings.filter((reading) => reading.note?.trim()).length;
        if (noteCount > 0) parts.push(noteSummary(noteCount, true));
        if (duplicateCount > 0) parts.push(`${duplicateCount} ${duplicateCount === 1 ? "repetido" : "repetidos"} en la lista`);
        elements.urlListPreview.textContent = `${parts.join("; ")}.`;
      }
      elements.urlListPreview.classList.remove("has-error");
    } catch (error) {
      elements.urlListPreview.textContent = error.message || "La lista contiene datos no válidos.";
      elements.urlListPreview.classList.add("has-error");
    }
  }, 250);
}

function parsePastedUrlList(text) {
  const readingsToAdd = [];
  let nextTitle = "";
  let nextNote = "";
  let nextTags = [];
  let nextFavorite = false;
  let nextRead = false;
  let nextCreatedAt = null;
  const quotedExcerptLines = [];
  let tsvHeaders = null;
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
      const detectedTsvHeaders = !line.startsWith("#") ? parsePastedTsvHeaders(line) : null;
      const citationAttribution = line.match(/^>\s*—\s+\[((?:\\.|[^\]])+)\]\((?:<([^>\s]+)>|(https?:\/\/[^)\s]+))\)$/i);
      if (line.startsWith(">") && !citationAttribution) {
        quotedExcerptLines.push(line.replace(/^>\s?/, ""));
      } else if (detectedTsvHeaders) {
        tsvHeaders = detectedTsvHeaders;
      } else if (titleComment && ["titulo", "title"].includes(normalizeSearchText(titleComment[1]))) {
        nextTitle = titleComment[2].trim();
        if (nextTitle.length > 500) throw new Error(`El título de la línea ${lineNumber} supera los 500 caracteres.`);
      } else if (titleComment && ["nota", "notas", "note", "notes"].includes(normalizeSearchText(titleComment[1]))) {
        const noteLine = parsePastedUrlNote(titleComment[2], lineNumber);
        nextNote = nextNote ? `${nextNote}\n${noteLine}` : noteLine;
        if (nextNote.length > MAX_NOTE_LENGTH) {
          throw new Error(`La nota acumulada antes de la línea ${lineNumber} supera los ${MAX_NOTE_LENGTH} caracteres.`);
        }
      } else if (titleComment && ["etiquetas", "tags"].includes(normalizeSearchText(titleComment[1]))) {
        nextTags = parsePastedUrlTags(titleComment[2], lineNumber);
      } else if (titleComment && ["favorita", "favorite"].includes(normalizeSearchText(titleComment[1]))) {
        nextFavorite = parsePastedUrlListFlag(titleComment[2], lineNumber, "Favorita");
      } else if (titleComment && ["leida", "read"].includes(normalizeSearchText(titleComment[1]))) {
        nextRead = parsePastedUrlListFlag(titleComment[2], lineNumber, "Leída");
      } else if (titleComment && ["fecha", "fecha de guardado", "creada", "created", "saved"].includes(normalizeSearchText(titleComment[1]))) {
        nextCreatedAt = parsePastedUrlTimestamp(titleComment[2], lineNumber);
      } else if (!line.startsWith("#")) {
        if (readingsToAdd.length >= MAX_READINGS) {
          throw new Error(`La lista supera el límite de ${MAX_READINGS} lecturas.`);
        }
        const tsvRow = parsePastedTsvUrlLine(line, tsvHeaders, lineNumber);
        const markdownLink = line.match(/^(?:[-*+]\s+|\d+[.)]\s+)?\[((?:\\.|[^\]])+)\]\((?:<([^>\s]+)>|(https?:\/\/[^)\s]+))\)$/i);
        const angleLink = line.match(/^(?:[-*+]\s+|\d+[.)]\s+)?<(https?:\/\/[^>\s]+)>$/i);
        const plainLine = line.replace(/^(?:[-*+]\s+|\d+[.)]\s+)/, "");
        const markdownUrl = citationAttribution?.[2] || citationAttribution?.[3] || markdownLink?.[2] || markdownLink?.[3];
        const pastedUrl = tsvRow?.url || markdownUrl || angleLink?.[1] || plainLine;
        const markdownTitle = citationAttribution?.[1] || markdownLink?.[1];
        const inlineTitle = tsvRow?.title || (markdownTitle ? unescapeMarkdownLinkLabel(markdownTitle).trim() : "");
        const excerpt = quotedExcerptLines.join("\n").replace(/\n+$/, "");
        if (excerpt.length > MAX_EXCERPT_LENGTH) {
          throw new Error(`El fragmento citado de la línea ${lineNumber} supera los ${MAX_EXCERPT_LENGTH} caracteres.`);
        }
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
          excerpt,
          note: tsvRow?.note ?? nextNote,
          tags: tsvRow?.tags ?? nextTags,
          favorite: tsvRow?.favorite ?? nextFavorite,
          createdAt: nextCreatedAt ?? Date.now(),
          read: tsvRow?.read ?? nextRead
        });
        nextTitle = "";
        nextNote = "";
        nextTags = [];
        nextFavorite = false;
        nextRead = false;
        nextCreatedAt = null;
        quotedExcerptLines.length = 0;
      }
    }
    if (lineEnd === text.length) break;
    lineStart = lineEnd + (text[lineEnd] === "\r" && text[lineEnd + 1] === "\n" ? 2 : 1);
    lineNumber += 1;
  }

  if (quotedExcerptLines.length > 0) throw new Error("Hay un fragmento citado sin una URL de origen.");
  if (readingsToAdd.length === 0) throw new Error("La lista no contiene direcciones web.");
  return readingsToAdd;
}

function parsePastedTsvHeaders(line) {
  const cells = line.split("\t").map((cell) => normalizeSearchText(cell.trim()));
  if (cells.length < 2) return null;
  const headers = { url: -1, title: -1, note: -1, tags: -1, favorite: -1, read: -1 };
  const aliases = {
    url: "url", enlace: "url", direccion: "url", "direccion web": "url", address: "url", link: "url", website: "url",
    titulo: "title", title: "title", nombre: "title", name: "title", "page title": "title",
    nota: "note", notas: "note", note: "note", notes: "note",
    etiquetas: "tags", tags: "tags", labels: "tags",
    favorita: "favorite", favorite: "favorite",
    leida: "read", read: "read"
  };
  cells.forEach((value, index) => {
    const field = aliases[value];
    if (!field) return;
    if (headers[field] !== -1) throw new Error(`La cabecera TSV repite la columna «${value}».`);
    headers[field] = index;
  });
  return headers.url === -1 ? null : { ...headers, columnCount: cells.length };
}

function parsePastedTsvUrlLine(line, headers, lineNumber) {
  const cells = line.split("\t");
  if (headers) {
    if (cells.length !== headers.columnCount) {
      throw new Error(`La fila ${lineNumber} no tiene el mismo número de columnas que la cabecera TSV.`);
    }
    const value = (field) => headers[field] === -1 ? undefined : cells[headers[field]].trim();
    return {
      url: value("url"),
      title: value("title") || "",
      note: headers.note === -1 ? undefined : parsePastedUrlNote(value("note") || "", lineNumber),
      tags: headers.tags === -1 ? undefined : parsePastedUrlTags(value("tags") || "", lineNumber),
      favorite: headers.favorite === -1 ? undefined : parsePastedUrlListFlag(value("favorite") || "", lineNumber, "Favorita"),
      read: headers.read === -1 ? undefined : parsePastedUrlListFlag(value("read") || "", lineNumber, "Leída")
    };
  }
  if (cells.length !== 2) return null;
  const [first, second] = cells.map((cell) => cell.trim());
  const firstIsUrl = looksLikePastedUrl(first);
  const secondIsUrl = looksLikePastedUrl(second);
  if (firstIsUrl === secondIsUrl) return null;
  return firstIsUrl
    ? { url: first, title: second }
    : { url: second, title: first };
}

function looksLikePastedUrl(value) {
  return /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)/i.test(value) ||
    /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?(?::\d+)?(?:[/?#][^\s]*)?$/i.test(value) && value.includes(".");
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

function unescapeMarkdownLinkLabel(value) {
  return String(value).replace(/\\([\\`*_{}\[\]<>!])/g, "$1");
}

function parsePastedUrlNote(value, lineNumber) {
  const note = String(value || "").trim();
  if (note.length > MAX_NOTE_LENGTH) {
    throw new Error(`La nota de la línea ${lineNumber} supera los ${MAX_NOTE_LENGTH} caracteres.`);
  }
  return note;
}

function parsePastedUrlListFlag(value, lineNumber, label) {
  const normalized = normalizeSearchText(value.trim());
  if (["si", "s", "yes", "y", "true", "verdadero", "1", "leida", "leido", "read", "favorita", "favorite"].includes(normalized)) return true;
  if (!normalized || ["no", "n", "false", "falso", "0", "unread", "pending", "pendiente"].includes(normalized)) return false;
  throw new Error(`El valor de ${label} en la línea ${lineNumber} debe ser Sí o No.`);
}

function parsePastedUrlTimestamp(value, lineNumber) {
  const timestamp = Date.parse(value.trim());
  if (!Number.isFinite(timestamp) || Math.abs(timestamp) > 8.64e15) {
    throw new Error(`La fecha de guardado de la línea ${lineNumber} no es válida.`);
  }
  return timestamp;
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
  if (action === "copy-url" || action === "copy-markdown") {
    const reading = readings.find((item) => item.id === id);
    if (!reading) return;
    const markdown = action === "copy-markdown";
    const text = markdown ? markdownLinkForReading(reading) : reading.url;
    try {
      await navigator.clipboard.writeText(text);
      setStatus(markdown ? "Enlace Markdown copiado al portapapeles." : "Enlace copiado al portapapeles.");
    } catch {
      setStatus(markdown ? "No se pudo copiar el enlace Markdown al portapapeles." : "No se pudo copiar el enlace al portapapeles.", true);
    }
    return;
  }
  if (action === "copy-excerpt") {
    const reading = readings.find((item) => item.id === id);
    if (!reading?.excerpt) return;
    try {
      await navigator.clipboard.writeText(reading.excerpt);
      setStatus("Fragmento copiado al portapapeles.");
    } catch {
      setStatus("No se pudo copiar el fragmento al portapapeles.", true);
    }
    return;
  }
  if (action === "copy-note") {
    const reading = readings.find((item) => item.id === id);
    if (!reading?.note) return;
    try {
      await navigator.clipboard.writeText(reading.note);
      setStatus("Nota copiada al portapapeles.");
    } catch {
      setStatus("No se pudo copiar la nota al portapapeles.", true);
    }
    return;
  }
  if (action === "toggle-text") {
    const textKind = button.dataset.textKind;
    if (!id || !["excerpt", "note"].includes(textKind)) return;
    const key = `${id}:${textKind}`;
    const expanded = button.getAttribute("aria-expanded") !== "true";
    const reading = readings.find((item) => item.id === id);
    const text = textKind === "excerpt" ? reading?.excerpt : reading?.note;
    const textTerms = parseSearchQuery(normalizeSearchText(elements.search.value)).highlightTerms;
    const matchesSearch = textTerms.length > 0 && textTerms.every((term) => normalizeSearchText(text).includes(term));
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

async function copyVisibleUrls() {
  const urls = [...new Set(visibleReadings.filter((item) => isWebUrl(item.url)).map((item) => item.url))];
  if (urls.length === 0) return;

  try {
    await navigator.clipboard.writeText(urls.join("\n"));
    setStatus(`Copiados ${urls.length} ${urls.length === 1 ? "enlace filtrado" : "enlaces filtrados"}.`);
  } catch {
    setStatus("No se pudieron copiar las URL filtradas.", true);
  }
}

async function copyVisibleMarkdown() {
  const uniqueReadings = [...new Map(
    visibleReadings
      .filter((item) => isWebUrl(item.url))
      .map((item) => [item.url, item])
  ).values()];
  if (uniqueReadings.length === 0) return;

  const markdown = uniqueReadings.map((item) => `- ${markdownLinkForReading(item)}`).join("\n");
  try {
    await navigator.clipboard.writeText(markdown);
    setStatus(`Copiados ${uniqueReadings.length} ${uniqueReadings.length === 1 ? "enlace Markdown" : "enlaces Markdown"} de los resultados filtrados.`);
  } catch {
    setStatus("No se pudieron copiar los enlaces Markdown filtrados.", true);
  }
}

async function copyVisibleExcerpts() {
  const excerpts = visibleReadings.filter((item) => item.excerpt && isWebUrl(item.url));
  if (excerpts.length === 0) return;

  const markdown = excerpts.map((item) => {
    const quote = String(item.excerpt).replace(/\r\n?/g, "\n").split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    return `${quote}\n>\n> — ${markdownLinkForReading(item)}`;
  }).join("\n\n");
  try {
    await navigator.clipboard.writeText(markdown);
    setStatus(`Copiados ${excerpts.length} ${excerpts.length === 1 ? "fragmento" : "fragmentos"} con su fuente.`);
  } catch {
    setStatus("No se pudieron copiar los fragmentos filtrados.", true);
  }
}

async function copyVisibleNotes() {
  const notedReadings = visibleReadings.filter((item) => item.note?.trim() && isWebUrl(item.url));
  if (notedReadings.length === 0) return;

  const pastedList = notedReadings.map((item) => {
    const noteLines = String(item.note).trim().replace(/\r\n?/g, "\n")
      .split("\n")
      .map((line) => `# Nota: ${line}`);
    const title = String(item.title || item.url).replace(/[\r\n]+/g, " ");
    return [`# Título: ${title}`, ...noteLines, item.url].join("\n");
  }).join("\n\n");
  try {
    await navigator.clipboard.writeText(pastedList);
    setStatus(`Copiadas ${notedReadings.length} ${notedReadings.length === 1 ? "nota" : "notas"} con sus fuentes.`);
  } catch {
    setStatus("No se pudieron copiar las notas filtradas.", true);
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
  const selectedFilter = validDateFilter(elements.dateFilter.value) ? elements.dateFilter.value : "all";
  if (selectedFilter === "custom") {
    if (elements.customDateDetails) elements.customDateDetails.open = true;
    if (!activeDateFrom && !activeDateTo) {
      activeDateFilter = "all";
      elements.dateFilter.value = "all";
    }
    return;
  }
  activeDateFilter = selectedFilter;
  setActiveDateRange("", "");
  renderedLimit = PAGE_SIZE;
  renderReadings();
  void saveFilterPreference({ dateFilter: activeDateFilter, dateFrom: "", dateTo: "" });
}

function applyCustomDateFilter(event) {
  event.preventDefault();
  const from = elements.dateFrom.value;
  const to = elements.dateTo.value;
  if (!from && !to) {
    setStatus("Elige al menos una fecha para el intervalo.", true);
    return;
  }
  if ((from && !isValidDateInput(from)) || (to && !isValidDateInput(to))) {
    setStatus("Introduce fechas válidas para el intervalo.", true);
    return;
  }
  if (from && to && from > to) {
    setStatus("La fecha «Desde» debe ser anterior o igual a «Hasta».", true);
    return;
  }
  activeDateFilter = "custom";
  if (elements.dateFilter) elements.dateFilter.value = activeDateFilter;
  setActiveDateRange(from, to);
  renderedLimit = PAGE_SIZE;
  renderReadings();
  void saveFilterPreference({ dateFilter: "custom", dateFrom: from, dateTo: to });
  setStatus("Intervalo de fechas aplicado.");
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
  tagFilterQuery = "";
  activeDomain = "";
  activeDateFilter = "all";
  setActiveDateRange("", "");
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
    dateFilter: activeDateFilter,
    dateFrom: activeDateFrom,
    dateTo: activeDateTo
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
    event.key.toLowerCase() === "l" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey &&
    !isEditingText && elements.urlListInput
  ) {
    event.preventDefault();
    const listDetails = elements.urlListInput.closest("details");
    if (listDetails) listDetails.open = true;
    elements.urlListInput.focus();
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
    event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey &&
    target === elements.urlListInput && elements.urlListForm
  ) {
    event.preventDefault();
    elements.urlListForm.requestSubmit();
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

  if (
    target instanceof HTMLInputElement && target.matches("input[data-tag-filter-search]") && tagFilterQuery
  ) {
    event.preventDefault();
    target.value = "";
    tagFilterQuery = "";
    applyTagFilterSearch();
    return;
  }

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
  if (activeFilter !== "all" || activeDomain || activeTag || activeUntagged || activeDateFilter !== "all" || activeDateFrom || activeDateTo) {
    event.preventDefault();
    activeFilter = "all";
    activeDomain = "";
    activeTag = "";
    activeUntagged = false;
    tagFilterQuery = "";
    activeDateFilter = "all";
    setActiveDateRange("", "");
    if (elements.dateFilter) elements.dateFilter.value = activeDateFilter;
    renderedLimit = PAGE_SIZE;
    syncFilterButtons();
    renderReadings();
    void saveFilterPreference({
      filter: activeFilter,
      tag: activeTag,
      untagged: activeUntagged,
      domain: activeDomain,
      dateFilter: activeDateFilter,
      dateFrom: activeDateFrom,
      dateTo: activeDateTo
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
  const query = normalizeSearchText(elements.search.value).trim();
  const searchQuery = parseSearchQuery(query);
  if (elements.clearFiltersButton) {
    const hasFilters = Boolean(query || tagFilterQuery.trim() || activeFilter !== "all" || activeTag || activeUntagged || activeDomain || activeDateFilter !== "all" || activeDateFrom || activeDateTo);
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
    if (searchQuery.clauses.length === 0) return true;
    const cached = searchMatches.get(item);
    if (cached !== undefined) return cached;
    const hostname = normalizeSearchText(hostnameFrom(item.url));
    const tags = (item.tags || []).map(normalizeSearchText);
    const fields = getNormalizedSearchFields(item);
    const matches = searchQuery.clauses.every((clause) => {
      let clauseMatches;
      if (clause.type === "status") {
        clauseMatches = clause.value === "pending" ? !item.read
          : clause.value === "read" ? item.read === true
            : clause.value === "untagged" ? !item.tags?.length
              : item.favorite === true;
      } else if (clause.type === "has") {
        clauseMatches = clause.value === "note" ? Boolean(item.note?.trim())
          : clause.value === "excerpt" ? Boolean(item.excerpt?.trim())
            : Boolean(item.tags?.length);
      } else if (clause.type === "field") {
        const fieldIndex = { title: 0, url: 1, excerpt: 2, note: 3 }[clause.field];
        clauseMatches = fields[fieldIndex].includes(clause.value);
      } else if (clause.type === "after" || clause.type === "before") {
        const createdAt = validTimestamp(item.createdAt);
        clauseMatches = createdAt !== null && (clause.type === "after" ? createdAt >= clause.value : createdAt < clause.value);
      } else if (clause.type === "during") {
        clauseMatches = matchesRelativeDateFilter(item, dateFilterNow, clause.value);
      } else if (clause.type === "tag") {
        clauseMatches = tags.some((tag) => tag.includes(clause.value));
      } else if (clause.type === "site") {
        clauseMatches = hostname === clause.value || hostname.endsWith(`.${clause.value}`);
      } else {
        clauseMatches = fields.some((value) => value.includes(clause.value));
      }
      return clause.negated ? !clauseMatches : clauseMatches;
    });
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
  if (elements.copyVisibleUrlsButton) {
    const uniqueUrlCount = new Set(visibleReadings.filter((item) => isWebUrl(item.url)).map((item) => item.url)).size;
    elements.copyVisibleUrlsButton.hidden = uniqueUrlCount === 0;
    elements.copyVisibleUrlsButton.textContent = `Copiar enlaces filtrados (${uniqueUrlCount})`;
  }
  if (elements.copyVisibleMarkdownButton) {
    const uniqueUrlCount = new Set(visibleReadings.filter((item) => isWebUrl(item.url)).map((item) => item.url)).size;
    elements.copyVisibleMarkdownButton.hidden = uniqueUrlCount === 0;
    elements.copyVisibleMarkdownButton.textContent = `Copiar Markdown filtrado (${uniqueUrlCount})`;
  }
  if (elements.copyVisibleExcerptsButton) {
    const excerptCount = visibleReadings.filter((item) => item.excerpt && isWebUrl(item.url)).length;
    elements.copyVisibleExcerptsButton.hidden = excerptCount === 0;
    elements.copyVisibleExcerptsButton.textContent = `Copiar citas filtradas (${excerptCount})`;
  }
  if (elements.copyVisibleNotesButton) {
    const noteCount = visibleReadings.filter((item) => item.note?.trim() && isWebUrl(item.url)).length;
    elements.copyVisibleNotesButton.hidden = noteCount === 0;
    elements.copyVisibleNotesButton.textContent = `Copiar notas filtradas (${noteCount})`;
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
  if (elements.printFilterSummary) elements.printFilterSummary.textContent = describePrintFilters();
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
      title.textContent = activeDateFrom || activeDateTo
        ? "No hay lecturas en este intervalo"
        : activeDateFilter === "today"
        ? "No hay lecturas de hoy"
        : activeDateFilter === "yesterday"
        ? "No hay lecturas de ayer"
        : activeDateFilter === "future" ? "No hay lecturas con fecha futura"
        : activeDateFilter === "week"
        ? "No hay lecturas de los últimos 7 días"
        : activeDateFilter === "month" ? "No hay lecturas de los últimos 30 días"
          : activeDateFilter === "middle" ? "No hay lecturas de hace entre 31 y 90 días"
          : activeDateFilter === "quarter" ? "No hay lecturas de los últimos 90 días"
            : activeDateFilter === "older90" ? "No hay lecturas anteriores a 90 días"
              : "No hay lecturas anteriores a 30 días";
      description.textContent = "Elige otras fechas o limpia los filtros.";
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

  for (const item of filtered.slice(0, renderedLimit)) elements.list.append(createReadingCard(item, searchQuery.highlightTerms));
  restoreEditingDraftFocus();
}

function describePrintFilters() {
  const filters = [];
  if (activeFilter !== "all") filters.push(FILTER_LABELS[activeFilter] || activeFilter);
  const dateLabels = {
    today: "Hoy",
    yesterday: "Ayer",
    future: "Fecha futura",
    week: "Últimos 7 días",
    month: "Últimos 30 días",
    middle: "Entre 31 y 90 días",
    quarter: "Últimos 90 días",
    older: "Más de 30 días",
    older90: "Más de 90 días"
  };
  if (dateLabels[activeDateFilter]) filters.push(dateLabels[activeDateFilter]);
  if (activeDateFrom) filters.push(`Desde: ${formatCustomDate(activeDateFrom)}`);
  if (activeDateTo) filters.push(`Hasta: ${formatCustomDate(activeDateTo)}`);
  if (activeDomain) filters.push(`Sitio: ${activeDomain}`);
  if (activeUntagged) filters.push("Sin etiqueta");
  else if (activeTag) filters.push(`Etiqueta: ${activeTag}`);
  const query = elements.search.value.trim();
  if (query) filters.push(`Búsqueda: «${query}»`);
  const sortLabels = {
    newest: "Más recientes",
    oldest: "Más antiguas",
    title: "Título A–Z",
    favorites: "Favoritas primero",
    site: "Sitio A–Z",
    pending: "Pendientes primero"
  };
  const order = sortLabels[activeSort] || sortLabels.newest;
  return filters.length
    ? `Filtros aplicados: ${filters.join(" · ")} · Orden: ${order}`
    : `Sin filtros adicionales · Orden: ${order}.`;
}

function formatCustomDate(value) {
  return new Intl.DateTimeFormat("es-ES", { dateStyle: "medium" })
    .format(new Date(`${value}T00:00:00`));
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

function markdownLinkForReading(reading) {
  const label = String(reading.title || reading.url)
    .replace(/[\r\n]+/g, " ")
    .replace(/([\\`*_{}\[\]<>!])/g, "\\$1");
  const destination = String(reading.url).replace(/[\s<>]/g, (character) => encodeURIComponent(character));
  return `[${label}](<${destination}>)`;
}

function parseSearchQuery(query) {
  const clauses = [];
  const highlightTerms = [];
  const tokens = query.match(/-?(?:[^\s"]+|"[^"]*")+/g) || [];
  for (const rawToken of tokens) {
    const negated = rawToken.startsWith("-") && rawToken.length > 1;
    const token = negated ? rawToken.slice(1) : rawToken;
    const addClause = (clause) => clauses.push({ ...clause, negated });
    const operator = token.match(/^(is|tag|site|has|after|before|during|title|url|note|excerpt):(.+)$/);
    if (operator) {
      const value = operator[2].replace(/^"|"$/g, "");
      if (operator[1] === "is") {
        const statusAliases = {
          pending: "pending", unread: "pending", pendiente: "pending", pendientes: "pending",
          read: "read", leida: "read", leidas: "read",
          favorite: "favorite", favorites: "favorite", favorita: "favorite", favoritas: "favorite",
          untagged: "untagged", "sin etiqueta": "untagged"
        };
        const status = Object.hasOwn(statusAliases, value) ? statusAliases[value] : null;
        if (status) {
          addClause({ type: "status", value: status });
          continue;
        }
      } else if (operator[1] === "tag" && value) {
        addClause({ type: "tag", value });
        if (!negated) highlightTerms.push(value);
        continue;
      } else if (["title", "url", "note", "excerpt"].includes(operator[1]) && value) {
        addClause({ type: "field", field: operator[1], value });
        if (!negated) highlightTerms.push(value);
        continue;
      } else if (operator[1] === "site" && /^[a-z0-9.-]+$/.test(value) && value.includes(".")) {
        addClause({ type: "site", value });
        continue;
      } else if (operator[1] === "has" && ["note", "excerpt", "tags"].includes(value)) {
        addClause({ type: "has", value });
        continue;
      } else if (operator[1] === "after" || operator[1] === "before") {
        const boundary = searchDateBoundary(value, operator[1] === "before");
        if (boundary !== null) {
          addClause({ type: operator[1], value: boundary });
          continue;
        }
      } else if (operator[1] === "during") {
        const dayCount = value.match(/^(\d{1,4})d$/);
        if (dayCount) {
          const days = Number(dayCount[1]);
          if (days >= 1 && days <= 3650) {
            addClause({ type: "during", value: days });
            continue;
          }
        } else if (["future", "today", "yesterday", "week", "month", "middle", "quarter", "older", "older90"].includes(value)) {
          addClause({ type: "during", value });
          continue;
        }
      }
    }
    const text = token.replace(/^"|"$/g, "");
    if (text) {
      addClause({ type: "text", value: text });
      if (!negated) highlightTerms.push(text);
    }
  }
  return { clauses, highlightTerms };
}

function searchDateBoundary(value, nextDay = false) {
  const match = value.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText) - 1;
  const day = Number(dayText);
  const date = new Date(year, month, day);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null;
  if (nextDay) date.setDate(date.getDate() + 1);
  return date.getTime();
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
  const needles = (Array.isArray(query) ? query : [query])
    .map((term) => Array.from(normalizeSearchText(term)))
    .filter((term) => term.length > 0)
    .sort((left, right) => right.length - left.length);
  if (needles.length === 0) return [];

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
  for (let index = 0; index < characters.length;) {
    let matchedLength = 0;
    for (const needle of needles) {
      if (index + needle.length > characters.length) continue;
      let matchesNeedle = true;
      for (let part = 0; part < needle.length; part += 1) {
        if (characters[index + part] !== needle[part]) {
          matchesNeedle = false;
          break;
        }
      }
      if (matchesNeedle) {
        matchedLength = needle.length;
        break;
      }
    }
    if (matchedLength > 0) {
      const start = ranges[index].start;
      const end = ranges[index + matchedLength - 1].end;
      if (start >= lastEnd) {
        matches.push({ start, end });
        lastEnd = end;
        index += matchedLength;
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
  if (tags.length === 0) tagFilterQuery = "";
  const focusedTagSearch = elements.tagFilters.querySelector("input[data-tag-filter-search]") === document.activeElement
    ? document.activeElement
    : null;
  const searchSelectionStart = focusedTagSearch?.selectionStart ?? null;
  const searchSelectionEnd = focusedTagSearch?.selectionEnd ?? null;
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
    if (focusedButton || focusedTagSearch) elements.search.focus();
    return;
  }

  if (tags.length >= 8 || tagFilterQuery) {
    const tagSearch = document.createElement("input");
    tagSearch.className = "tag-filter-search";
    tagSearch.type = "search";
    tagSearch.maxLength = MAX_TAG_LENGTH;
    tagSearch.placeholder = "Filtrar etiquetas…";
    tagSearch.setAttribute("aria-label", "Filtrar etiquetas por nombre");
    tagSearch.dataset.tagFilterSearch = "true";
    tagSearch.value = tagFilterQuery;
    elements.tagFilters.append(tagSearch);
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

  const noTagMatches = document.createElement("span");
  noTagMatches.className = "tag-filter-empty";
  noTagMatches.dataset.tagFilterEmpty = "true";
  noTagMatches.setAttribute("role", "status");
  noTagMatches.textContent = "Ninguna etiqueta coincide";
  noTagMatches.hidden = true;
  elements.tagFilters.append(noTagMatches);

  applyTagFilterSearch();

  if (focusedTagSearch) {
    const replacement = elements.tagFilters.querySelector("input[data-tag-filter-search]");
    if (replacement) {
      replacement.focus();
      if (searchSelectionStart !== null) replacement.setSelectionRange(searchSelectionStart, searchSelectionEnd);
    } else {
      elements.search.focus();
    }
  } else if (focusedButton) {
    const replacement = [...elements.tagFilters.querySelectorAll("button[data-tag-filter], button[data-untagged-filter]")]
      .find((button) => focusedUntagged
        ? button.dataset.untaggedFilter === "true"
        : button.dataset.tagFilter === focusedTag);
    (replacement || allButton).focus();
  }
}

function handleTagFilterSearch(event) {
  if (!(event.target instanceof HTMLInputElement) || !event.target.matches("input[data-tag-filter-search]")) return;
  tagFilterQuery = event.target.value;
  applyTagFilterSearch();
}

function applyTagFilterSearch() {
  const query = normalizeSearchText(tagFilterQuery.trim());
  let visibleTags = 0;
  for (const button of elements.tagFilters.querySelectorAll("button[data-tag-filter]")) {
    const tag = button.dataset.tagFilter;
    if (!tag) continue;
    button.hidden = query.length > 0 && tag !== activeTag && !normalizeSearchText(tag).includes(query);
    if (!button.hidden) visibleTags += 1;
  }
  const noTagMatches = elements.tagFilters.querySelector("[data-tag-filter-empty]");
  if (noTagMatches) noTagMatches.hidden = query.length === 0 || visibleTags > 0;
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
  if (activeSort === "pending") {
    const pendingDifference = Number(left.read === true) - Number(right.read === true);
    if (pendingDifference !== 0) return pendingDifference;
    return (Number(right.createdAt) || 0) - (Number(left.createdAt) || 0);
  }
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
  const titleMatchesSearch = query.length > 0 && query.every((term) => normalizeSearchText(visibleTitle).includes(term));
  const urlMatchesSearch = query.length > 0 && query.every((term) => normalizeSearchText(item.url).includes(term));
  if (
    query.length > 0 &&
    !titleMatchesSearch &&
    urlMatchesSearch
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
  const copyButton = document.createElement("button");
  copyButton.className = "text-button";
  copyButton.type = "button";
  copyButton.dataset.action = "copy-url";
  copyButton.dataset.id = item.id;
  copyButton.textContent = "Copiar enlace";
  copyButton.setAttribute("aria-label", `Copiar el enlace de «${readingLabel}»`);
  const copyMarkdownButton = document.createElement("button");
  copyMarkdownButton.className = "text-button";
  copyMarkdownButton.type = "button";
  copyMarkdownButton.dataset.action = "copy-markdown";
  copyMarkdownButton.dataset.id = item.id;
  copyMarkdownButton.textContent = "Copiar Markdown";
  copyMarkdownButton.setAttribute("aria-label", `Copiar «${readingLabel}» como enlace Markdown`);
  const actionButtons = [favoriteButton, editButton, copyButton, copyMarkdownButton];
  if (item.excerpt) {
    const copyExcerptButton = document.createElement("button");
    copyExcerptButton.className = "text-button";
    copyExcerptButton.type = "button";
    copyExcerptButton.dataset.action = "copy-excerpt";
    copyExcerptButton.dataset.id = item.id;
    copyExcerptButton.textContent = "Copiar fragmento";
    copyExcerptButton.setAttribute("aria-label", `Copiar el fragmento de «${readingLabel}»`);
    actionButtons.push(copyExcerptButton);
  }
  if (item.note) {
    const copyNoteButton = document.createElement("button");
    copyNoteButton.className = "text-button";
    copyNoteButton.type = "button";
    copyNoteButton.dataset.action = "copy-note";
    copyNoteButton.dataset.id = item.id;
    copyNoteButton.textContent = "Copiar nota";
    copyNoteButton.setAttribute("aria-label", `Copiar la nota de «${readingLabel}»`);
    actionButtons.push(copyNoteButton);
  }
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
  actions.append(...actionButtons, readButton, deleteButton);
  card.append(actions);

  return card;
}

function appendExpandableText(card, item, textKind, value, query) {
  const key = `${item.id}:${textKind}`;
  const matchedBySearch = query.length > 0 && query.every((term) => normalizeSearchText(value).includes(normalizeSearchText(term)));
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

function addedTagsLabel(count) {
  return `${count} ${count === 1 ? "etiqueta" : "etiquetas"}`;
}

function savedReadingDetails(result) {
  const details = [];
  if (result.tagsAddedCount > 0) details.push(addedTagsLabel(result.tagsAddedCount));
  if (result.favoriteAdded) details.push("marcada como favorita");
  if (result.noteAdded) details.push("nota añadida");
  if (result.noteSkipped) details.push("se conservó la nota existente; no se aplicó la nueva");
  return details.join(" y ");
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
