const STORAGE_KEY = "readings";

const elements = {
  count: document.querySelector("#reading-count"),
  list: document.querySelector("#reading-list"),
  saveButton: document.querySelector("#save-page"),
  settingsButton: document.querySelector("#open-settings"),
  search: document.querySelector("#search"),
  filters: document.querySelector("#filters"),
  status: document.querySelector("#status")
};

let readings = [];
let activeFilter = "all";
let editingId = null;
let lastDeletedReading = null;

elements.saveButton.addEventListener("click", saveCurrentPage);
elements.settingsButton.addEventListener("click", openSettings);
elements.search.addEventListener("input", renderReadings);
elements.filters.addEventListener("click", handleFilterChange);
elements.list.addEventListener("click", handleListAction);
elements.list.addEventListener("submit", handleEditSubmit);
elements.status.addEventListener("click", handleStatusAction);
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !changes[STORAGE_KEY]) return;
  readings = Array.isArray(changes[STORAGE_KEY].newValue) ? changes[STORAGE_KEY].newValue : [];
  renderReadings();
});

loadReadings();
chrome.action.setBadgeText({ text: "" });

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

async function handleListAction(event) {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const { action, id } = button.dataset;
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
  if (action === "undo-delete") {
    await undoDelete();
    return;
  }
  const deletedReading = action === "delete" ? readings.find((item) => item.id === id) : null;
  if (action === "toggle-read") {
    readings = readings.map((item) => item.id === id ? { ...item, read: !item.read } : item);
  } else if (action === "delete") {
    readings = readings.filter((item) => item.id !== id);
    if (editingId === id) editingId = null;
  } else {
    return;
  }

  try {
    await chrome.storage.local.set({ [STORAGE_KEY]: readings });
    renderReadings();
    if (action === "delete" && deletedReading) {
      setStatus("Lectura eliminada.", false, deletedReading);
      elements.status.querySelector("button[data-action='undo-delete']")?.focus();
    } else {
      setStatus("Estado de lectura actualizado.");
    }
  } catch {
    setStatus("No se pudo actualizar la bandeja local.", true);
    await loadReadings();
  }
}

async function undoDelete() {
  if (!lastDeletedReading || readings.some((item) => item.id === lastDeletedReading.id)) return;

  const restoredReadings = [lastDeletedReading, ...readings]
    .sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
  try {
    await chrome.storage.local.set({ [STORAGE_KEY]: restoredReadings });
    readings = restoredReadings;
    renderReadings();
    setStatus("Lectura restaurada.");
  } catch {
    setStatus("No se pudo restaurar la lectura.", true);
    await loadReadings();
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
  if (readings.some((item) => item.id !== id && item.url === url && item.excerpt === excerpt)) {
    setStatus("Ya existe otra lectura con esa dirección y fragmento.", true);
    return;
  }

  const updatedReadings = readings.map((item) => item.id === id ? { ...item, title, url, excerpt, note } : item);
  try {
    await chrome.storage.local.set({ [STORAGE_KEY]: updatedReadings });
    readings = updatedReadings;
    editingId = null;
    renderReadings();
    setStatus("Cambios guardados.");
  } catch {
    setStatus("No se pudieron guardar los cambios.", true);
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

function renderReadings() {
  const query = elements.search.value.trim().toLocaleLowerCase("es");
  const byStatus = readings.filter((item) =>
    activeFilter === "all" || (activeFilter === "pending" ? !item.read : item.read)
  );
  const filtered = byStatus.filter((item) =>
    [item.title, item.url, item.excerpt, item.note].some((value) => value?.toLocaleLowerCase("es").includes(query))
  );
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
      title.textContent = activeFilter === "pending" ? "No tienes lecturas pendientes" : "Aún no has marcado lecturas como leídas";
      description.textContent = "Puedes cambiar el filtro para consultar el resto de la bandeja.";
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
  actions.append(editButton, readButton, deleteButton);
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

  form.append(titleLabel, urlLabel, excerptLabel, noteLabel, actions);
  return form;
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

function setStatus(message, isError = false, undoItem = null) {
  elements.status.replaceChildren(document.createTextNode(message));
  elements.status.dataset.error = String(isError);
  lastDeletedReading = undoItem;

  if (undoItem) {
    const undoButton = document.createElement("button");
    undoButton.className = "undo-button";
    undoButton.type = "button";
    undoButton.dataset.action = "undo-delete";
    undoButton.dataset.id = undoItem.id;
    undoButton.textContent = "Deshacer";
    elements.status.append(" ", undoButton);
  }
}
