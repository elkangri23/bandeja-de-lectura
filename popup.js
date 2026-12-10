const STORAGE_KEY = "readings";
const VIEW_SETTINGS_KEY = "viewSettings";
const BACKUP_FORMAT = "bandeja-de-lectura";
const BACKUP_VERSION = 1;
const SORT_OPTIONS = ["newest", "oldest", "title"];

const elements = {
  count: document.querySelector("#reading-count"),
  list: document.querySelector("#reading-list"),
  saveButton: document.querySelector("#save-page"),
  settingsButton: document.querySelector("#open-settings"),
  inboxButton: document.querySelector("#open-inbox"),
  search: document.querySelector("#search"),
  filters: document.querySelector("#filters"),
  sort: document.querySelector("#reading-sort"),
  tagFilters: document.querySelector("#tag-filters"),
  markVisibleReadButton: document.querySelector("#mark-visible-read"),
  markVisiblePendingButton: document.querySelector("#mark-visible-pending"),
  deleteVisibleReadButton: document.querySelector("#delete-visible-read"),
  exportVisibleButton: document.querySelector("#export-visible"),
  tagVisibleForm: document.querySelector("#tag-visible-form"),
  tagVisibleInput: document.querySelector("#tag-visible-input"),
  removeVisibleTagButton: document.querySelector("#remove-visible-tag"),
  status: document.querySelector("#status")
};

let readings = [];
let activeFilter = "all";
let activeTag = "";
let activeSort = "newest";
let editingId = null;
let lastDeletedReadings = [];
let visiblePendingIds = [];
let visibleReadIds = [];
let visibleReadings = [];

elements.saveButton?.addEventListener("click", saveCurrentPage);
elements.settingsButton.addEventListener("click", openSettings);
elements.inboxButton?.addEventListener("click", openFullInbox);
elements.search.addEventListener("input", renderReadings);
elements.filters.addEventListener("click", handleFilterChange);
elements.sort.addEventListener("change", saveSortPreference);
elements.tagFilters.addEventListener("click", handleTagFilter);
elements.markVisibleReadButton?.addEventListener("click", markVisibleAsRead);
elements.markVisiblePendingButton?.addEventListener("click", markVisibleAsPending);
elements.deleteVisibleReadButton?.addEventListener("click", deleteVisibleReadings);
elements.exportVisibleButton?.addEventListener("click", exportVisibleReadings);
elements.tagVisibleForm?.addEventListener("submit", addTagToVisibleReadings);
elements.tagVisibleInput?.addEventListener("input", updateRemoveTagButton);
elements.removeVisibleTagButton?.addEventListener("click", removeTagFromVisibleReadings);
elements.list.addEventListener("click", handleListAction);
elements.list.addEventListener("submit", handleEditSubmit);
elements.status.addEventListener("click", handleStatusAction);
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;

  let shouldRender = false;
  if (changes[STORAGE_KEY]) {
    readings = Array.isArray(changes[STORAGE_KEY].newValue) ? changes[STORAGE_KEY].newValue : [];
    shouldRender = true;
  }
  if (changes[VIEW_SETTINGS_KEY]) {
    activeSort = validSort(changes[VIEW_SETTINGS_KEY].newValue?.sort) ? changes[VIEW_SETTINGS_KEY].newValue.sort : "newest";
    elements.sort.value = activeSort;
    shouldRender = true;
  }
  if (shouldRender) renderReadings();
});

loadReadings();
loadViewSettings();
chrome.action.setBadgeText({ text: "" });

async function loadViewSettings() {
  try {
    const stored = await chrome.storage.local.get(VIEW_SETTINGS_KEY);
    const sort = stored[VIEW_SETTINGS_KEY]?.sort;
    activeSort = validSort(sort) ? sort : "newest";
    elements.sort.value = activeSort;
    renderReadings();
  } catch {
    setStatus("No se pudo cargar la preferencia de orden.", true);
  }
}

async function saveSortPreference() {
  activeSort = validSort(elements.sort.value) ? elements.sort.value : "newest";
  renderReadings();
  try {
    await chrome.storage.local.set({ [VIEW_SETTINGS_KEY]: { sort: activeSort } });
  } catch {
    setStatus("No se pudo guardar la preferencia de orden.", true);
  }
}

function validSort(value) {
  return SORT_OPTIONS.includes(value);
}

async function loadReadings() {
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    renderReadings();
  } catch {
    setStatus("No se pudo cargar la bandeja local.", true);
  }
}

async function saveCurrentPage() {
  elements.saveButton.disabled = true;
  setStatus("");

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) throw new Error("No se encontró la pestaña activa.");

    const result = await chrome.runtime.sendMessage({ type: "save-current-page", tabId: tab.id });
    if (!result?.ok) throw new Error(result?.error || "No se pudo guardar esta página.");

    setStatus(result.duplicate ? "Esta lectura ya está en la bandeja." : "Página guardada.");
  } catch (error) {
    setStatus(error.message || "No se pudo guardar esta página.", true);
  } finally {
    elements.saveButton.disabled = false;
  }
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
  if (action === "filter-tag") {
    activeTag = button.dataset.tag || "";
    renderReadings();
    return;
  }
  if (action === "edit") {
    editingId = id;
    renderReadings();
    elements.list.querySelector("form[data-edit-form] input[name='title']")?.focus();
    return;
  }
  if (action === "cancel-edit") {
    editingId = null;
    renderReadings();
    return;
  }
  if (!["toggle-read", "toggle-favorite", "delete"].includes(action)) return;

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
    renderReadings();
    if (action === "delete" && lastDeletedReadings.length > 0) {
      setStatus("Lectura eliminada.", false, lastDeletedReadings);
      elements.status.querySelector("button[data-action='undo-delete']")?.focus();
    } else if (action === "toggle-favorite") {
      setStatus(result.reading.favorite ? "Añadida a favoritas." : "Quitada de favoritas.");
    } else {
      setStatus("Estado de lectura actualizado.");
    }
  } catch (error) {
    setStatus(error.message || "No se pudo actualizar la bandeja local.", true);
    await loadReadings();
  }
}

async function undoDelete() {
  if (lastDeletedReadings.length === 0) return;

  try {
    const result = await chrome.runtime.sendMessage({ type: "restore-readings", readings: lastDeletedReadings });
    if (!result?.ok) throw new Error(result?.error || "No se pudo restaurar la lectura.");
    const restoredIds = new Set(result.readings.map((item) => item.id));
    readings = [...result.readings, ...readings.filter((item) => !restoredIds.has(item.id))]
      .sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
    renderReadings();
    setStatus(result.readings.length === 1 ? "Lectura restaurada." : `Lecturas restauradas: ${result.readings.length}.`);
  } catch (error) {
    setStatus(error.message || "No se pudo restaurar la lectura.", true);
    await loadReadings();
  }
}

async function deleteVisibleReadings() {
  if (visibleReadIds.length === 0) return;
  const ids = [...visibleReadIds];
  if (!window.confirm(`¿Eliminar ${ids.length} ${ids.length === 1 ? "lectura leída" : "lecturas leídas"} visibles?`)) return;
  elements.deleteVisibleReadButton.disabled = true;

  try {
    const result = await chrome.runtime.sendMessage({ type: "delete-readings", ids });
    if (!result?.ok) throw new Error(result?.error || "No se pudieron eliminar las lecturas.");
    lastDeletedReadings = result.deleted;
    const deletedIds = new Set(result.deleted.map((item) => item.id));
    readings = readings.filter((item) => !deletedIds.has(item.id));
    if (editingId && deletedIds.has(editingId)) editingId = null;
    renderReadings();
    setStatus(`Eliminadas ${result.deleted.length} ${result.deleted.length === 1 ? "lectura leída" : "lecturas leídas"}.`, false, result.deleted);
    elements.status.querySelector("button[data-action='undo-delete']")?.focus();
  } catch (error) {
    setStatus(error.message || "No se pudieron eliminar las lecturas.", true);
    await loadReadings();
  } finally {
    elements.deleteVisibleReadButton.disabled = false;
  }
}

async function markVisibleAsRead() {
  if (visiblePendingIds.length === 0) return;
  elements.markVisibleReadButton.disabled = true;

  try {
    const result = await chrome.runtime.sendMessage({ type: "mark-readings", ids: visiblePendingIds });
    if (!result?.ok) throw new Error(result?.error || "No se pudieron marcar las lecturas.");
    const updatedIds = new Set(visiblePendingIds);
    readings = readings.map((item) => updatedIds.has(item.id) ? { ...item, read: true } : item);
    renderReadings();
    setStatus(`Marcadas como leídas: ${result.updatedCount}.`);
  } catch (error) {
    setStatus(error.message || "No se pudieron marcar las lecturas.", true);
    await loadReadings();
  } finally {
    elements.markVisibleReadButton.disabled = false;
  }
}

async function markVisibleAsPending() {
  if (visibleReadIds.length === 0) return;
  const ids = [...visibleReadIds];
  elements.markVisiblePendingButton.disabled = true;

  try {
    const result = await chrome.runtime.sendMessage({ type: "mark-pending-readings", ids });
    if (!result?.ok) throw new Error(result?.error || "No se pudieron devolver las lecturas a pendientes.");
    const updatedIds = new Set(ids);
    readings = readings.map((item) => updatedIds.has(item.id) ? { ...item, read: false } : item);
    renderReadings();
    setStatus(`Devueltas a pendientes: ${result.updatedCount}.`);
  } catch (error) {
    setStatus(error.message || "No se pudieron devolver las lecturas a pendientes.", true);
    await loadReadings();
  } finally {
    elements.markVisiblePendingButton.disabled = false;
  }
}

function exportVisibleReadings() {
  if (visibleReadings.length === 0) return;

  try {
    const backup = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      readings: visibleReadings
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `bandeja-de-lectura-filtrada-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    setStatus(`Exportadas ${visibleReadings.length} ${visibleReadings.length === 1 ? "lectura visible" : "lecturas visibles"}.`);
  } catch {
    setStatus("No se pudieron exportar las lecturas visibles.", true);
  }
}

async function addTagToVisibleReadings(event) {
  event.preventDefault();
  const ids = visibleReadings.map((item) => item.id);
  const tag = elements.tagVisibleInput.value.trim().toLocaleLowerCase("es");
  if (ids.length === 0) return;
  if (!tag || tag.length > 32 || tag.includes(",")) {
    setStatus("La etiqueta debe tener entre 1 y 32 caracteres y no contener comas.", true);
    elements.tagVisibleInput.focus();
    return;
  }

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
    renderReadings();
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
    submitButton.disabled = false;
  }
}

async function removeTagFromVisibleReadings() {
  const tag = elements.tagVisibleInput.value.trim().toLocaleLowerCase("es");
  const matchingIds = visibleReadings
    .filter((item) => (item.tags || []).includes(tag))
    .map((item) => item.id);
  if (matchingIds.length === 0) return;

  elements.removeVisibleTagButton.disabled = true;
  try {
    const result = await chrome.runtime.sendMessage({ type: "remove-tag-from-readings", ids: matchingIds, tag });
    if (!result?.ok) throw new Error(result?.error || "No se pudo quitar la etiqueta.");
    const updatedIds = new Set(result.updatedIds);
    readings = readings.map((item) => updatedIds.has(item.id)
      ? { ...item, tags: item.tags.filter((itemTag) => itemTag !== tag) }
      : item);
    renderReadings();
    setStatus(`Etiqueta quitada de ${result.updatedCount} ${result.updatedCount === 1 ? "lectura" : "lecturas"}.`);
  } catch (error) {
    setStatus(error.message || "No se pudo quitar la etiqueta.", true);
    await loadReadings();
  } finally {
    updateRemoveTagButton();
  }
}

function updateRemoveTagButton() {
  if (!elements.removeVisibleTagButton) return;
  const tag = elements.tagVisibleInput.value.trim().toLocaleLowerCase("es");
  elements.removeVisibleTagButton.disabled = !tag || !visibleReadings.some((item) => (item.tags || []).includes(tag));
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
  try {
    const result = await chrome.runtime.sendMessage({
      type: "update-reading",
      id,
      changes: { title, url, excerpt, note, tags }
    });
    if (!result?.ok) throw new Error(result?.error || "No se pudieron guardar los cambios.");
    readings = readings.map((item) => item.id === id ? result.reading : item);
    editingId = null;
    renderReadings();
    setStatus("Cambios guardados.");
  } catch (error) {
    setStatus(error.message || "No se pudieron guardar los cambios.", true);
    await loadReadings();
  }
}

function handleFilterChange(event) {
  const button = event.target.closest("button[data-filter]");
  if (!button) return;

  activeFilter = button.dataset.filter;
  for (const filterButton of elements.filters.querySelectorAll("button[data-filter]")) {
    const isActive = filterButton === button;
    filterButton.classList.toggle("is-active", isActive);
    filterButton.setAttribute("aria-pressed", String(isActive));
  }
  renderReadings();
}

function handleTagFilter(event) {
  const button = event.target.closest("button[data-tag-filter]");
  if (!button) return;
  activeTag = button.dataset.tagFilter;
  renderReadings();
}

function renderReadings() {
  const query = normalizeSearchText(elements.search.value);
  const availableTags = [...new Set(readings.flatMap((item) => item.tags || []))]
    .sort((a, b) => a.localeCompare(b, "es"));
  if (activeTag && !availableTags.includes(activeTag)) activeTag = "";
  renderTagFilters(availableTags);
  const byStatus = readings.filter((item) =>
    matchesActiveFilter(item) &&
    (!activeTag || (item.tags || []).includes(activeTag))
  );
  const filtered = byStatus.filter((item) =>
    [item.title, item.url, item.excerpt, item.note, ...(item.tags || [])]
      .some((value) => normalizeSearchText(value).includes(query))
  ).sort(compareReadings);
  visibleReadings = filtered;
  visiblePendingIds = filtered.filter((item) => !item.read).map((item) => item.id);
  visibleReadIds = filtered.filter((item) => item.read).map((item) => item.id);
  if (elements.markVisibleReadButton) {
    elements.markVisibleReadButton.hidden = visiblePendingIds.length === 0;
    elements.markVisibleReadButton.disabled = visiblePendingIds.length === 0;
    elements.markVisibleReadButton.textContent = `Marcar pendientes visibles (${visiblePendingIds.length})`;
  }
  if (elements.markVisiblePendingButton) {
    elements.markVisiblePendingButton.hidden = visibleReadIds.length === 0;
    elements.markVisiblePendingButton.disabled = visibleReadIds.length === 0;
    elements.markVisiblePendingButton.textContent = `Volver a pendientes (${visibleReadIds.length})`;
  }
  if (elements.deleteVisibleReadButton) {
    elements.deleteVisibleReadButton.hidden = visibleReadIds.length === 0;
    elements.deleteVisibleReadButton.disabled = visibleReadIds.length === 0;
    elements.deleteVisibleReadButton.textContent = `Eliminar leídas visibles (${visibleReadIds.length})`;
  }
  if (elements.exportVisibleButton) {
    elements.exportVisibleButton.hidden = visibleReadings.length === 0;
    elements.exportVisibleButton.textContent = `Exportar visibles (${visibleReadings.length})`;
  }
  if (elements.tagVisibleForm) elements.tagVisibleForm.hidden = visibleReadings.length === 0;
  updateRemoveTagButton();
  const pendingCount = readings.filter((item) => !item.read).length;

  elements.count.textContent = String(pendingCount);
  elements.count.setAttribute("aria-label", `${pendingCount} lecturas pendientes`);
  elements.list.replaceChildren();

  if (filtered.length === 0) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const title = document.createElement("strong");
    const description = document.createElement("span");

    if (readings.length === 0) {
      title.textContent = "Tu bandeja está vacía";
      description.textContent = "Guarda una página y vuelve a ella cuando tengas tiempo.";
    } else if (byStatus.length === 0) {
      title.textContent = activeTag
        ? `No hay lecturas con la etiqueta «${activeTag}» en este filtro`
        : activeFilter === "pending" ? "No tienes lecturas pendientes"
          : activeFilter === "read" ? "Aún no has marcado lecturas como leídas" : "Aún no tienes favoritas";
      description.textContent = activeTag
        ? "Prueba otra etiqueta o cambia el filtro de estado."
        : "Puedes cambiar el filtro para consultar el resto de la bandeja.";
    } else {
      title.textContent = "No hay resultados";
      description.textContent = "Prueba con otro título, dirección o fragmento.";
    }

    empty.append(title, description);
    elements.list.append(empty);
    return;
  }

  for (const item of filtered) elements.list.append(createReadingCard(item));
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

function renderTagFilters(tags) {
  elements.tagFilters.hidden = tags.length === 0;
  elements.tagFilters.replaceChildren();
  if (tags.length === 0) return;

  const allButton = document.createElement("button");
  allButton.className = `tag-filter-button${activeTag ? "" : " is-active"}`;
  allButton.type = "button";
  allButton.dataset.tagFilter = "";
  allButton.setAttribute("aria-pressed", String(!activeTag));
  allButton.textContent = "Todas las etiquetas";
  elements.tagFilters.append(allButton);

  for (const tag of tags) {
    const button = document.createElement("button");
    button.className = `tag-filter-button${activeTag === tag ? " is-active" : ""}`;
    button.type = "button";
    button.dataset.tagFilter = tag;
    button.setAttribute("aria-pressed", String(activeTag === tag));
    button.textContent = tag;
    elements.tagFilters.append(button);
  }
}

function compareReadings(left, right) {
  if (activeSort === "title") {
    return String(left.title || "").localeCompare(String(right.title || ""), "es", { sensitivity: "base" });
  }
  const difference = (Number(left.createdAt) || 0) - (Number(right.createdAt) || 0);
  return activeSort === "oldest" ? difference : -difference;
}

function createReadingCard(item) {
  const card = document.createElement("article");
  card.className = `reading-card${item.read ? " is-read" : ""}`;

  const meta = document.createElement("div");
  meta.className = "card-meta";
  const domain = document.createElement("span");
  domain.className = "domain";
  domain.textContent = hostnameFrom(item.url);
  const date = document.createElement("time");
  const createdAt = Number.isFinite(Number(item.createdAt)) ? Number(item.createdAt) : Date.now();
  date.dateTime = new Date(createdAt).toISOString();
  date.textContent = formatDate(createdAt);
  meta.append(domain, date);

  const title = document.createElement("a");
  title.className = "reading-title";
  title.href = isWebUrl(item.url) ? item.url : "#";
  if (!isWebUrl(item.url)) title.setAttribute("aria-disabled", "true");
  title.target = "_blank";
  title.rel = "noopener noreferrer";
  title.textContent = item.title || item.url;

  card.append(meta, title);
  if (item.excerpt) {
    const excerpt = document.createElement("p");
    excerpt.className = "excerpt";
    excerpt.textContent = item.excerpt;
    card.append(excerpt);
  }
  if (item.note) {
    const note = document.createElement("p");
    note.className = "note-preview";
    const label = document.createElement("strong");
    label.textContent = "Nota · ";
    note.append(label, document.createTextNode(item.note));
    card.append(note);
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
      tagButton.textContent = tag;
      tagButton.setAttribute("aria-label", `Filtrar por etiqueta ${tag}`);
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
  const editButton = document.createElement("button");
  editButton.className = "text-button edit";
  editButton.type = "button";
  editButton.dataset.action = "edit";
  editButton.dataset.id = item.id;
  editButton.textContent = "Editar";
  const favoriteButton = document.createElement("button");
  favoriteButton.className = "text-button favorite";
  favoriteButton.type = "button";
  favoriteButton.dataset.action = "toggle-favorite";
  favoriteButton.dataset.id = item.id;
  favoriteButton.setAttribute("aria-pressed", String(item.favorite === true));
  favoriteButton.setAttribute("aria-label", item.favorite ? "Quitar de favoritas" : "Añadir a favoritas");
  favoriteButton.title = item.favorite ? "Quitar de favoritas" : "Añadir a favoritas";
  favoriteButton.textContent = item.favorite ? "★" : "☆";
  const readButton = document.createElement("button");
  readButton.className = "text-button";
  readButton.type = "button";
  readButton.dataset.action = "toggle-read";
  readButton.dataset.id = item.id;
  readButton.textContent = item.read ? "Marcar pendiente" : "Marcar leída";
  const deleteButton = document.createElement("button");
  deleteButton.className = "text-button delete";
  deleteButton.type = "button";
  deleteButton.dataset.action = "delete";
  deleteButton.dataset.id = item.id;
  deleteButton.textContent = "Eliminar";
  actions.append(favoriteButton, editButton, readButton, deleteButton);
  card.append(actions);

  return card;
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
  tagsInput.maxLength = 329;
  tagsInput.placeholder = "trabajo, historia, por revisar";
  tagsInput.value = (item.tags || []).join(", ");
  tagsLabel.append(tagsInput);

  const actions = document.createElement("div");
  actions.className = "edit-actions";
  const saveButton = document.createElement("button");
  saveButton.className = "edit-save";
  saveButton.type = "submit";
  saveButton.textContent = "Guardar cambios";
  const cancelButton = document.createElement("button");
  cancelButton.className = "edit-cancel";
  cancelButton.type = "button";
  cancelButton.dataset.action = "cancel-edit";
  cancelButton.dataset.id = item.id;
  cancelButton.textContent = "Cancelar";
  actions.append(saveButton, cancelButton);

  form.append(titleLabel, urlLabel, excerptLabel, noteLabel, tagsLabel, actions);
  return form;
}

function parseTags(value) {
  const tags = [];
  const seen = new Set();
  const values = value.split(",").map((tag) => tag.trim()).filter(Boolean);
  if (values.length > 10 || values.some((tag) => tag.length > 32)) return null;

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

function setStatus(message, isError = false, undoItems = []) {
  elements.status.replaceChildren(document.createTextNode(message));
  elements.status.dataset.error = String(isError);
  lastDeletedReadings = undoItems;

  if (undoItems.length > 0) {
    const undoButton = document.createElement("button");
    undoButton.className = "undo-button";
    undoButton.type = "button";
    undoButton.dataset.action = "undo-delete";
    undoButton.dataset.id = undoItems.length === 1 ? undoItems[0].id : "multiple";
    undoButton.textContent = "Deshacer";
    elements.status.append(" ", undoButton);
  }
}
