importScripts("storage-limits.js");

const STORAGE_KEY = "readings";
const VIEW_SETTINGS_KEY = "viewSettings";
const DELETE_UNDO_KEY = "deleteUndo";
const DELETE_UNDO_TOKEN_KEY = "deleteUndoToken";
const LAST_OPENED_PENDING_KEY = "lastOpenedPendingUrl";
const LAST_OPENED_PENDING_TOKEN_KEY = "lastOpenedPendingToken";
const MAX_EXCERPT_LENGTH = 500;
const MAX_NOTE_LENGTH = 2000;

let mutationQueue = Promise.resolve();
let viewSettingsQueue = Promise.resolve();
let deleteUndoQueue = Promise.resolve();
let lastOpenedPendingQueue = Promise.resolve();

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
  void refreshActionBadge();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local" || !changes[STORAGE_KEY]) return;
  const readings = Array.isArray(changes[STORAGE_KEY].newValue) ? changes[STORAGE_KEY].newValue : [];
  void updateActionBadge(readings).catch(() => undefined);
});

void refreshActionBadge();

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (!["save-selection", "save-page"].includes(info.menuItemId)) return;

  const url = info.pageUrl || tab?.url;
  const isSelection = info.menuItemId === "save-selection";
  const excerpt = isSelection ? (info.selectionText || "").trim().slice(0, MAX_EXCERPT_LENGTH) : "";
  if (!isWebUrl(url) || (isSelection && !excerpt)) {
    await showBadge("!");
    return;
  }

  try {
    const result = await saveReading({
      url,
      title: tab?.title?.trim() || hostnameFrom(url) || "Página guardada",
      excerpt
    });
    await showBadge(result.duplicate && !result.reopened ? "YA" : "✓");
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
    await showBadge(result.duplicate && !result.reopened ? "YA" : "✓");
  } catch {
    await showBadge("!");
  }
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (!message || typeof message.type !== "string") return;

  handleMessage(message)
    .then((result) => sendResponse({ ok: true, ...result }))
    .catch((error) => sendResponse({ ok: false, error: error.message || "No se pudo actualizar la bandeja." }));

  return true;
});

async function handleMessage(message) {
  switch (message.type) {
    case "save-current-page":
      return saveCurrentTab(message.tabId, message.tags, message.favorite, message.note);
    case "save-url":
      return saveUrl(message.url, message.title, message.tags, message.favorite, message.note);
    case "toggle-reading":
      return toggleReading(message.id);
    case "toggle-favorite":
      return toggleFavorite(message.id);
    case "delete-reading":
      return deleteReading(message.id);
    case "restore-reading":
      return restoreReading(message.reading);
    case "update-reading":
      return updateReading(message.id, message.changes);
    case "import-readings":
      return importReadings(message.readings, message.expectedSnapshot);
    case "update-view-settings":
      return updateViewSettings(message.changes);
    case "clear-delete-undo":
      return clearDeleteUndo(message.ids, message.token);
    case "remember-opened-pending":
      return rememberOpenedPending(message.url);
    case "rollback-opened-pending":
      return rollbackRememberedPending(
        message.expectedUrl,
        message.expectedToken,
        message.previousUrl,
        message.previousToken
      );
    case "mark-readings":
      return markReadings(message.ids, true);
    case "mark-pending-readings":
      return markReadings(message.ids, false);
    case "delete-readings":
      return deleteReadings(message.ids, message.onlyRead === true);
    case "restore-readings":
      return restoreReadings(message.readings);
    case "add-tag-to-readings":
      return addTagToReadings(message.ids, message.tag);
    case "remove-tag-from-readings":
      return removeTagFromReadings(message.ids, message.tag);
    case "set-favorites":
      return setFavorites(message.ids, message.favorite);
    default:
      throw new Error("La acción solicitada no está disponible.");
  }
}

function updateViewSettings(changes) {
  const validators = {
    sort: (value) => ["newest", "oldest", "title", "favorites", "site", "pending"].includes(value),
    dateFilter: (value) => ["all", "future", "today", "yesterday", "week", "month", "middle", "quarter", "older", "older90"].includes(value),
    filter: (value) => ["all", "pending", "read", "favorite"].includes(value),
    tag: (value) => typeof value === "string" && value.length <= MAX_TAG_LENGTH,
    untagged: (value) => typeof value === "boolean",
    domain: (value) => typeof value === "string" && value.length <= 253,
    compact: (value) => typeof value === "boolean",
    darkMode: (value) => typeof value === "boolean"
  };
  if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
    throw new Error("Las preferencias de vista no son válidas.");
  }
  const patch = {};
  for (const [key, value] of Object.entries(changes)) {
    if (!validators[key]?.(value)) throw new Error("Las preferencias de vista no son válidas.");
    patch[key] = value;
  }
  if (Object.keys(patch).length === 0) throw new Error("No hay preferencias de vista para guardar.");

  const operation = viewSettingsQueue.then(async () => {
    const stored = await chrome.storage.local.get(VIEW_SETTINGS_KEY);
    const settings = { ...(stored[VIEW_SETTINGS_KEY] || {}), ...patch };
    await chrome.storage.local.set({ [VIEW_SETTINGS_KEY]: settings });
    return { settings };
  });
  viewSettingsQueue = operation.catch(() => undefined);
  return operation;
}

function clearDeleteUndo(ids, expectedToken) {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > MAX_READINGS || ids.some((id) => typeof id !== "string")) {
    throw new Error("La selección para deshacer no es válida.");
  }
  const expectedIds = new Set(ids);
  return withDeleteUndoMutation(async () => {
    const stored = await chrome.storage.session.get([DELETE_UNDO_KEY, DELETE_UNDO_TOKEN_KEY]);
    const currentItems = stored[DELETE_UNDO_KEY];
    const idsMatch = Array.isArray(currentItems) && currentItems.length === expectedIds.size &&
      currentItems.every((item) => expectedIds.has(item?.id));
    const matches = typeof expectedToken === "string"
      ? stored[DELETE_UNDO_TOKEN_KEY] === expectedToken
      : !stored[DELETE_UNDO_TOKEN_KEY] && idsMatch;
    if (matches) await chrome.storage.session.remove([DELETE_UNDO_KEY, DELETE_UNDO_TOKEN_KEY]);
    return { cleared: matches };
  });
}

function withDeleteUndoMutation(operation) {
  const queued = deleteUndoQueue.then(operation);
  deleteUndoQueue = queued.catch(() => undefined);
  return queued;
}

async function saveCurrentTab(tabId, tags = [], favorite = false, note = "") {
  const tab = await chrome.tabs.get(tabId);
  if (!isWebUrl(tab.url)) throw new Error("Solo puedes guardar páginas web con dirección http o https.");
  return saveReading({
    url: tab.url,
    title: tab.title?.trim() || hostnameFrom(tab.url) || "Página guardada",
    excerpt: "",
    tags,
    favorite,
    note
  });
}

function saveUrl(value, titleValue = "", tags = [], favorite = false, note = "") {
  if (typeof value !== "string") throw new Error("Introduce una dirección web válida.");
  const enteredUrl = value.trim();
  if (enteredUrl.length > 4096) throw new Error("La dirección no puede superar los 4096 caracteres.");
  const hasExplicitScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(enteredUrl);
  if (hasExplicitScheme && !/^https?:\/\//i.test(enteredUrl)) {
    throw new Error("Solo puedes guardar direcciones con protocolo http o https.");
  }
  const rawUrl = /^https?:\/\//i.test(enteredUrl) ? enteredUrl : `https://${enteredUrl}`;
  if (!isWebUrl(rawUrl)) {
    throw new Error("Introduce una dirección web válida con protocolo http o https.");
  }
  if (typeof titleValue !== "string" || titleValue.trim().length > 500) {
    throw new Error("El título no puede superar los 500 caracteres.");
  }
  const url = new URL(rawUrl).href;
  if (url.length > 4096) throw new Error("La dirección no puede superar los 4096 caracteres.");
  return saveReading({ url, title: titleValue.trim() || hostnameFrom(url), excerpt: "", tags, favorite, note });
}

function rememberOpenedPending(value) {
  if (typeof value !== "string" || value.length > 4096 || !isWebUrl(value)) {
    throw new Error("La dirección de la lectura abierta no es válida.");
  }
  const token = crypto.randomUUID();
  const operation = lastOpenedPendingQueue.then(async () => {
    const previous = await chrome.storage.local.get([LAST_OPENED_PENDING_KEY, LAST_OPENED_PENDING_TOKEN_KEY]);
    await chrome.storage.local.set({
      [LAST_OPENED_PENDING_KEY]: value,
      [LAST_OPENED_PENDING_TOKEN_KEY]: token
    });
    return {
      url: value,
      token,
      previousUrl: previous[LAST_OPENED_PENDING_KEY],
      previousToken: previous[LAST_OPENED_PENDING_TOKEN_KEY]
    };
  });
  lastOpenedPendingQueue = operation.catch(() => undefined);
  return operation;
}

function rollbackRememberedPending(expectedUrl, expectedToken, previousUrl, previousToken) {
  if (typeof expectedUrl !== "string" || expectedUrl.length > 4096 || !isWebUrl(expectedUrl)) {
    return Promise.reject(new Error("La dirección de la lectura abierta no es válida."));
  }
  if (typeof expectedToken !== "string" || expectedToken.length > 128) {
    return Promise.reject(new Error("El identificador de navegación no es válido."));
  }
  const operation = lastOpenedPendingQueue.then(async () => {
    const stored = await chrome.storage.local.get([LAST_OPENED_PENDING_KEY, LAST_OPENED_PENDING_TOKEN_KEY]);
    if (stored[LAST_OPENED_PENDING_KEY] !== expectedUrl || stored[LAST_OPENED_PENDING_TOKEN_KEY] !== expectedToken) {
      return { rolledBack: false };
    }
    if (typeof previousUrl === "string" && isWebUrl(previousUrl)) {
      await chrome.storage.local.set({
        [LAST_OPENED_PENDING_KEY]: previousUrl,
        [LAST_OPENED_PENDING_TOKEN_KEY]: typeof previousToken === "string" ? previousToken : ""
      });
    } else {
      await chrome.storage.local.remove([LAST_OPENED_PENDING_KEY, LAST_OPENED_PENDING_TOKEN_KEY]);
    }
    return { rolledBack: true };
  });
  lastOpenedPendingQueue = operation.catch(() => undefined);
  return operation;
}

function saveReading({ url, title, excerpt, tags = [], favorite = false, note = "" }) {
  if (typeof url !== "string" || url.length > 4096 || !isWebUrl(url)) {
    throw new Error("La dirección debe ser una URL http o https de hasta 4096 caracteres.");
  }
  const normalizedTags = normalizeTags(tags);
  if (!normalizedTags) throw new Error(`Puedes añadir hasta ${MAX_TAGS_PER_READING} etiquetas de ${MAX_TAG_LENGTH} caracteres como máximo.`);
  if (typeof favorite !== "boolean") throw new Error("El estado de favorita no es válido.");
  if (typeof note !== "string" || note.trim().length > MAX_NOTE_LENGTH) {
    throw new Error(`La nota no puede superar los ${MAX_NOTE_LENGTH} caracteres.`);
  }
  const normalizedNote = note.trim();
  return withReadingMutation((readings) => {
    const duplicate = readings.find((item) => item.url === url && item.excerpt === excerpt);
    if (duplicate) {
      const currentTags = normalizeTags(duplicate.tags || []) || [];
      const mergedTags = normalizeTags([...currentTags, ...normalizedTags]);
      if (!mergedTags) throw new Error(`Una lectura no puede tener más de ${MAX_TAGS_PER_READING} etiquetas.`);
      const tagsAddedCount = mergedTags.length - currentTags.length;
      const favoriteAdded = favorite && duplicate.favorite !== true;
      const existingNote = typeof duplicate.note === "string" ? duplicate.note.trim() : "";
      const noteAdded = Boolean(normalizedNote && !existingNote);
      const noteSkipped = Boolean(normalizedNote && existingNote && normalizedNote !== existingNote);
      if (!duplicate.read && tagsAddedCount === 0 && !favoriteAdded && !noteAdded) {
        return { changed: false, result: { duplicate: true, reading: duplicate, tagsAddedCount: 0, favoriteAdded: false, noteAdded: false, noteSkipped } };
      }
      const reopened = duplicate.read === true;
      const reading = {
        ...duplicate,
        tags: mergedTags,
        favorite: duplicate.favorite === true || favorite,
        ...(noteAdded ? { note: normalizedNote } : {}),
        ...(reopened ? { read: false, createdAt: Date.now() } : {})
      };
      const next = readings.map((item) => item.id === duplicate.id ? reading : item);
      assertStorageLimits(next);
      return {
        changed: true,
        readings: next,
        result: { duplicate: true, reopened, tagsAddedCount, favoriteAdded, noteAdded, noteSkipped, reading }
      };
    }

    const reading = {
      id: crypto.randomUUID(),
      url,
      title: String(title || hostnameFrom(url) || "Página guardada").slice(0, 500),
      excerpt: String(excerpt || "").slice(0, MAX_EXCERPT_LENGTH),
      note: normalizedNote,
      tags: normalizedTags,
      favorite,
      createdAt: Date.now(),
      read: false
    };
    const next = [reading, ...readings];
    assertStorageLimits(next);
    return { changed: true, readings: next, result: { duplicate: false, tagsAddedCount: normalizedTags.length, favoriteAdded: favorite, noteAdded: Boolean(normalizedNote), reading } };
  });
}

function toggleReading(id) {
  return withReadingMutation((readings) => {
    const current = readings.find((item) => item.id === id);
    if (!current) throw new Error("No se encontró esa lectura.");
    const reading = { ...current, read: !current.read };
    return {
      changed: true,
      readings: readings.map((item) => item.id === id ? reading : item),
      result: { reading }
    };
  });
}

function toggleFavorite(id) {
  return withReadingMutation((readings) => {
    const current = readings.find((item) => item.id === id);
    if (!current) throw new Error("No se encontró esa lectura.");
    const reading = { ...current, favorite: !current.favorite };
    return {
      changed: true,
      readings: readings.map((item) => item.id === id ? reading : item),
      result: { reading }
    };
  });
}

function markReadings(ids, readState) {
  if (!Array.isArray(ids) || ids.length > MAX_READINGS || ids.some((id) => typeof id !== "string")) {
    return Promise.reject(new Error("La selección de lecturas no es válida."));
  }
  const selectedIds = new Set(ids);
  return withReadingMutation((readings) => {
    let updatedCount = 0;
    const next = readings.map((item) => {
      if (item.read !== readState && selectedIds.has(item.id)) {
        updatedCount += 1;
        return { ...item, read: readState };
      }
      return item;
    });
    return {
      changed: updatedCount > 0,
      readings: next,
      result: { updatedCount }
    };
  });
}

function addTagToReadings(ids, value) {
  if (!Array.isArray(ids) || ids.length > MAX_READINGS || ids.some((id) => typeof id !== "string")) {
    return Promise.reject(new Error("La selección de lecturas no es válida."));
  }
  if (typeof value !== "string") return Promise.reject(new Error("La etiqueta no es válida."));
  const tag = value.trim().toLocaleLowerCase("es");
  if (!tag || tag.length > MAX_TAG_LENGTH || tag.includes(",")) {
    return Promise.reject(new Error(`La etiqueta debe tener entre 1 y ${MAX_TAG_LENGTH} caracteres y no contener comas.`));
  }

  const selectedIds = new Set(ids);
  return withReadingMutation((readings) => {
    let updatedCount = 0;
    let alreadyTaggedCount = 0;
    let skippedCount = 0;
    const updatedIds = [];
    const next = readings.map((item) => {
      if (!selectedIds.has(item.id)) return item;
      const tags = Array.isArray(item.tags) ? item.tags : [];
      if (tags.includes(tag)) {
        alreadyTaggedCount += 1;
        return item;
      }
      if (tags.length >= MAX_TAGS_PER_READING) {
        skippedCount += 1;
        return item;
      }
      updatedCount += 1;
      updatedIds.push(item.id);
      return { ...item, tags: [...tags, tag] };
    });
    if (updatedCount > 0) assertStorageLimits(next);
    return {
      changed: updatedCount > 0,
      readings: next,
      result: { updatedCount, alreadyTaggedCount, skippedCount, updatedIds }
    };
  });
}

function removeTagFromReadings(ids, value) {
  if (!Array.isArray(ids) || ids.length > MAX_READINGS || ids.some((id) => typeof id !== "string")) {
    return Promise.reject(new Error("La selección de lecturas no es válida."));
  }
  if (typeof value !== "string") return Promise.reject(new Error("La etiqueta no es válida."));
  const tag = value.trim().toLocaleLowerCase("es");
  if (!tag || tag.length > MAX_TAG_LENGTH) {
    return Promise.reject(new Error(`La etiqueta debe tener entre 1 y ${MAX_TAG_LENGTH} caracteres.`));
  }

  const selectedIds = new Set(ids);
  return withReadingMutation((readings) => {
    const updatedIds = [];
    const next = readings.map((item) => {
      if (!selectedIds.has(item.id) || !Array.isArray(item.tags) || !item.tags.includes(tag)) return item;
      updatedIds.push(item.id);
      return { ...item, tags: item.tags.filter((itemTag) => itemTag !== tag) };
    });
    return {
      changed: updatedIds.length > 0,
      readings: next,
      result: { updatedCount: updatedIds.length, updatedIds }
    };
  });
}

function setFavorites(ids, favorite) {
  if (!Array.isArray(ids) || ids.length > MAX_READINGS || ids.some((id) => typeof id !== "string")) {
    return Promise.reject(new Error("La selección de lecturas no es válida."));
  }
  if (typeof favorite !== "boolean") return Promise.reject(new Error("El estado de favoritas no es válido."));

  const selectedIds = new Set(ids);
  return withReadingMutation((readings) => {
    const updatedIds = [];
    const next = readings.map((item) => {
      if (!selectedIds.has(item.id) || item.favorite === favorite) return item;
      updatedIds.push(item.id);
      return { ...item, favorite };
    });
    return {
      changed: updatedIds.length > 0,
      readings: next,
      result: { updatedCount: updatedIds.length, updatedIds }
    };
  });
}

function deleteReadings(ids, onlyRead = false) {
  if (!Array.isArray(ids) || ids.length > MAX_READINGS || ids.some((id) => typeof id !== "string")) {
    return Promise.reject(new Error("La selección de lecturas no es válida."));
  }
  const selectedIds = new Set(ids);
  return withReadingMutation((readings) => {
    const deleted = readings.filter((item) => selectedIds.has(item.id) && (!onlyRead || item.read === true));
    const deletedIds = new Set(deleted.map((item) => item.id));
    return {
      changed: deleted.length > 0,
      readings: readings.filter((item) => !deletedIds.has(item.id)),
      undoItems: deleted,
      result: { deleted, skippedCount: Math.max(0, selectedIds.size - deleted.length) }
    };
  });
}

function restoreReadings(values) {
  if (!Array.isArray(values) || values.length === 0 || values.length > MAX_READINGS) {
    return Promise.reject(new Error("No se pudieron restaurar esas lecturas."));
  }
  const restored = values.map((value) => normalizeReading(value));
  if (restored.some((item) => item === null)) {
    return Promise.reject(new Error("No se pudieron restaurar esas lecturas."));
  }

  return withReadingMutation((readings) => {
    const knownById = new Map(readings.map((item) => [item.id, item]));
    const knownItems = new Set(readings.map((item) => itemKey(item.url, item.excerpt)));
    const additions = [];
    let alreadyPresentCount = 0;
    for (const item of restored) {
      const key = itemKey(item.url, item.excerpt);
      const existingId = knownById.get(item.id);
      if (existingId) {
        if (itemKey(existingId.url, existingId.excerpt) !== key) {
          throw new Error("No se pudieron restaurar todas: hay un identificador en conflicto.");
        }
        alreadyPresentCount += 1;
        continue;
      }
      if (knownItems.has(key)) {
        alreadyPresentCount += 1;
        continue;
      }
      knownById.set(item.id, item);
      knownItems.add(key);
      additions.push(item);
    }
    const next = [...additions, ...readings].sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
    assertStorageLimits(next);
    return {
      changed: additions.length > 0,
      readings: next,
      result: { readings: additions, alreadyPresentCount }
    };
  });
}

function deleteReading(id) {
  return withReadingMutation((readings) => {
    const deleted = readings.find((item) => item.id === id);
    if (!deleted) throw new Error("No se encontró esa lectura.");
    return {
      changed: true,
      readings: readings.filter((item) => item.id !== id),
      undoItems: [deleted],
      result: { deleted }
    };
  });
}

function restoreReading(value) {
  return withReadingMutation((readings) => {
    const reading = normalizeReading(value);
    if (!reading) throw new Error("No se pudo restaurar esa lectura.");
    if (readings.some((item) => item.url === reading.url && item.excerpt === reading.excerpt)) {
      throw new Error("Esa lectura ya está en la bandeja.");
    }
    if (readings.some((item) => item.id === reading.id)) reading.id = crypto.randomUUID();
    const next = [reading, ...readings];
    assertStorageLimits(next);
    return { changed: true, readings: next, result: { reading } };
  });
}

function updateReading(id, changes) {
  return withReadingMutation((readings) => {
    const current = readings.find((item) => item.id === id);
    if (!current) throw new Error("No se encontró esa lectura.");
    const reading = normalizeReading({ ...current, ...changes, id: current.id, createdAt: current.createdAt, read: current.read });
    if (!reading) throw new Error("Revisa el título, la dirección y el texto de la lectura.");
    if (readings.some((item) => item.id !== id && item.url === reading.url && item.excerpt === reading.excerpt)) {
      throw new Error("Ya existe otra lectura con esa dirección y fragmento.");
    }
    const nextReadings = readings.map((item) => item.id === id ? reading : item);
    const currentBytes = new TextEncoder().encode(JSON.stringify(readings)).length;
    const nextBytes = new TextEncoder().encode(JSON.stringify(nextReadings)).length;
    if (nextBytes > MAX_STORAGE_BYTES && nextBytes > currentBytes) {
      throw new Error("El cambio supera el espacio reservado para guardar lecturas.");
    }
    return {
      changed: true,
      readings: nextReadings,
      result: { reading }
    };
  });
}

function importReadings(values, expectedSnapshot) {
  if (!Array.isArray(values)) return Promise.reject(new Error("La copia no contiene una lista de lecturas válida."));
  if (values.length > MAX_READINGS) return Promise.reject(new Error(`La copia supera el límite de ${MAX_READINGS} lecturas.`));
  if (expectedSnapshot !== undefined && typeof expectedSnapshot !== "string") {
    return Promise.reject(new Error("La versión de la bandeja para confirmar la importación no es válida."));
  }

  const imported = values.map((value) => normalizeReading(value, true));
  if (imported.some((item) => item === null)) {
    return Promise.reject(new Error("La copia contiene una lectura con datos no válidos; no se ha importado nada."));
  }

  return withReadingMutation((readings) => {
    if (expectedSnapshot !== undefined && JSON.stringify(readings) !== expectedSnapshot) {
      return { changed: false, readings, result: { snapshotChanged: true } };
    }
    const knownItems = new Set(readings.map((item) => itemKey(item.url, item.excerpt)));
    const additions = imported.filter((item) => {
      const key = itemKey(item.url, item.excerpt);
      if (knownItems.has(key)) return false;
      knownItems.add(key);
      return true;
    });
    const next = [...additions, ...readings].sort((a, b) => Number(b.createdAt) - Number(a.createdAt));
    assertStorageLimits(next);
    return {
      changed: additions.length > 0,
      readings: next,
      result: { addedCount: additions.length, duplicateCount: imported.length - additions.length }
    };
  });
}

function withReadingMutation(mutate) {
  const operation = mutationQueue.then(async () => {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    const outcome = await mutate(readings);
    if (outcome.changed) await chrome.storage.local.set({ [STORAGE_KEY]: outcome.readings });
    const undoToken = outcome.undoItems?.length > 0 ? crypto.randomUUID() : null;
    if (undoToken) {
      await withDeleteUndoMutation(async () => {
        try {
          await chrome.storage.session.set({
            [DELETE_UNDO_KEY]: outcome.undoItems,
            [DELETE_UNDO_TOKEN_KEY]: undoToken
          });
        } catch {
          // La eliminación ya quedó aplicada; se mantiene disponible el deshacer de la vista actual.
        }
      });
    }
    return undoToken ? { ...outcome.result, undoToken } : outcome.result;
  });
  mutationQueue = operation.catch(() => undefined);
  return operation;
}

function normalizeReading(value, newId = false) {
  if (!value || typeof value !== "object" || typeof value.url !== "string") return null;
  const url = value.url.trim();
  if (!isWebUrl(url)) return null;
  if (typeof value.title !== "string" || typeof value.excerpt !== "string") return null;
  if (value.note !== undefined && typeof value.note !== "string") return null;
  if (value.favorite !== undefined && typeof value.favorite !== "boolean") return null;
  if (value.read !== undefined && typeof value.read !== "boolean") return null;
  if (value.createdAt !== undefined && (
    typeof value.createdAt !== "number" ||
    !Number.isFinite(value.createdAt) ||
    Math.abs(value.createdAt) > 8.64e15
  )) return null;
  const note = value.note || "";
  const tags = normalizeTags(value.tags);
  if (tags === null) return null;
  if (url.length > 4096 || value.title.length > 500 || value.excerpt.length > MAX_EXCERPT_LENGTH || note.length > MAX_NOTE_LENGTH) return null;

  const createdAt = value.createdAt ?? Date.now();
  return {
    id: !newId && typeof value.id === "string" ? value.id : crypto.randomUUID(),
    url,
    title: value.title.trim() || hostnameFrom(url),
    excerpt: value.excerpt.trim(),
    note: note.trim(),
    tags,
    favorite: value.favorite === true,
    createdAt,
    read: value.read === true
  };
}

function normalizeTags(values) {
  if (values === undefined) return [];
  if (!Array.isArray(values) || values.length > MAX_TAGS_PER_READING || values.some((tag) => typeof tag !== "string" || tag.trim().length > MAX_TAG_LENGTH)) {
    return null;
  }

  const tags = [];
  const seen = new Set();
  for (const value of values) {
    const tag = value.trim().toLocaleLowerCase("es");
    if (tag && !seen.has(tag)) {
      seen.add(tag);
      tags.push(tag);
    }
  }
  return tags;
}

function assertStorageLimits(readings) {
  if (readings.length > MAX_READINGS) throw new Error(`La bandeja superaría el límite de ${MAX_READINGS} lecturas.`);
  if (new TextEncoder().encode(JSON.stringify(readings)).length > MAX_STORAGE_BYTES) {
    throw new Error("La bandeja superaría el límite de almacenamiento reservado para la extensión.");
  }
}

function itemKey(url, excerpt) {
  return JSON.stringify([url, excerpt || ""]);
}

async function showBadge(text) {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
  await updateActionBadge(readings, text);
}

async function refreshActionBadge() {
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    await updateActionBadge(readings);
  } catch {
    // Keep the extension usable even if local storage is temporarily unavailable.
  }
}

async function updateActionBadge(readings, feedback = "") {
  const pendingCount = readings.filter((item) => !item.read).length;
  const badgeText = pendingCount > 999 ? "999+" : pendingCount > 0 ? String(pendingCount) : "";
  const feedbackTitle = feedback === "!"
    ? "No se pudo guardar la lectura"
    : feedback === "YA" ? "La lectura ya estaba guardada"
      : feedback === "✓" ? "Lectura guardada" : "";
  const countTitle = `${pendingCount} ${pendingCount === 1 ? "lectura pendiente" : "lecturas pendientes"}`;

  await Promise.all([
    chrome.action.setBadgeBackgroundColor({ color: feedback === "!" ? "#a23d32" : "#355c45" }),
    chrome.action.setBadgeText({ text: badgeText }),
    chrome.action.setTitle({ title: `${feedbackTitle ? `${feedbackTitle} · ` : ""}Bandeja de lectura · ${countTitle}` })
  ]);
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
