const STORAGE_KEY = "readings";
const VIEW_SETTINGS_KEY = "viewSettings";
const BACKUP_FORMAT = "bandeja-de-lectura";
const BACKUP_VERSION = 1;
const MAX_IMPORT_BYTES = 12 * 1024 * 1024;
const MAX_CSV_COLUMNS = 32;

const elements = {
  themeToggle: document.querySelector("#theme-toggle"),
  extensionVersion: document.querySelector("#extension-version"),
  totalCount: document.querySelector("#total-count"),
  pendingCount: document.querySelector("#pending-count"),
  readCount: document.querySelector("#read-count"),
  favoriteCount: document.querySelector("#favorite-count"),
  storageSize: document.querySelector("#storage-size"),
  storageUsage: document.querySelector("#storage-usage"),
  storagePercent: document.querySelector("#storage-percent"),
  storageProgress: document.querySelector("#storage-progress"),
  storageUsageNote: document.querySelector("#storage-usage-note"),
  exportButton: document.querySelector("#export-backup"),
  exportMarkdownButton: document.querySelector("#export-markdown"),
  exportCsvButton: document.querySelector("#export-csv"),
  exportTsvButton: document.querySelector("#export-tsv"),
  chooseImportButton: document.querySelector("#choose-import"),
  importFile: document.querySelector("#import-file"),
  importDropzone: document.querySelector("#import-dropzone"),
  importPreview: document.querySelector("#import-preview"),
  importPreviewSummary: document.querySelector("#import-preview-summary"),
  importPreviewSamples: document.querySelector("#import-preview-samples"),
  importPreviewItems: document.querySelector("#import-preview-items"),
  confirmImportButton: document.querySelector("#confirm-import"),
  cancelImportButton: document.querySelector("#cancel-import"),
  status: document.querySelector("#status")
};

elements.extensionVersion.textContent = chrome.runtime.getManifest().version;

let pendingImport = null;
let pendingImportCanFit = false;
let pendingImportSnapshot = null;
let themeWritePending = false;
let storageSummaryRequest = 0;
let importPreviewRefreshRequest = 0;
let themeChangeVersion = 0;

elements.exportButton.addEventListener("click", exportBackup);
elements.themeToggle.addEventListener("click", toggleTheme);
elements.exportMarkdownButton.addEventListener("click", exportMarkdown);
elements.exportCsvButton.addEventListener("click", exportCsv);
elements.exportTsvButton.addEventListener("click", exportTsv);
elements.chooseImportButton.addEventListener("click", () => elements.importFile.click());
elements.importFile.addEventListener("change", () => void prepareImport());
elements.importDropzone.addEventListener("dragenter", handleImportDragEnter);
elements.importDropzone.addEventListener("dragover", handleImportDragOver);
elements.importDropzone.addEventListener("dragleave", handleImportDragLeave);
elements.importDropzone.addEventListener("drop", handleImportDrop);
elements.confirmImportButton.addEventListener("click", confirmImport);
elements.cancelImportButton.addEventListener("click", cancelImport);
document.addEventListener("keydown", handleImportPreviewShortcuts);
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  if (changes[STORAGE_KEY]) {
    void updateStorageSummary();
    void refreshPendingImportPreview();
  }
  if (changes[VIEW_SETTINGS_KEY]) {
    themeChangeVersion += 1;
    applyTheme(changes[VIEW_SETTINGS_KEY].newValue?.darkMode === true);
  }
});

void updateStorageSummary();
void loadTheme();

async function loadTheme() {
  const versionAtStart = themeChangeVersion;
  try {
    const stored = await chrome.storage.local.get(VIEW_SETTINGS_KEY);
    if (versionAtStart !== themeChangeVersion) return;
    applyTheme(stored[VIEW_SETTINGS_KEY]?.darkMode === true);
  } catch {
    if (versionAtStart !== themeChangeVersion) return;
    applyTheme(false);
  }
}

function applyTheme(isDark) {
  document.documentElement.dataset.theme = isDark ? "dark" : "light";
  const action = isDark ? "Activar tema claro" : "Activar tema oscuro";
  elements.themeToggle.setAttribute("aria-pressed", String(isDark));
  elements.themeToggle.setAttribute("aria-label", action);
  elements.themeToggle.title = action;
  elements.themeToggle.textContent = isDark ? "☼" : "◐";
}

async function toggleTheme() {
  if (themeWritePending) return;
  themeChangeVersion += 1;
  themeWritePending = true;
  elements.themeToggle.disabled = true;
  const previous = document.documentElement.dataset.theme === "dark";
  const next = !previous;
  applyTheme(next);

  try {
    await saveViewSettingsChanges({ darkMode: next });
  } catch {
    const stored = await chrome.storage.local.get(VIEW_SETTINGS_KEY).catch(() => null);
    applyTheme(stored
      ? stored[VIEW_SETTINGS_KEY]?.darkMode === true
      : previous);
    setStatus("No se pudo guardar la preferencia de tema.", true);
  } finally {
    themeWritePending = false;
    elements.themeToggle.disabled = false;
  }
}

async function updateStorageSummary() {
  const requestId = ++storageSummaryRequest;
  try {
    const [stored, bytes] = await Promise.all([
      chrome.storage.local.get(STORAGE_KEY),
      chrome.storage.local.getBytesInUse(STORAGE_KEY)
    ]);
    if (requestId !== storageSummaryRequest) return;
    const readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    elements.totalCount.textContent = formatCount(readings.length);
    elements.pendingCount.textContent = formatCount(readings.filter((item) => !item.read).length);
    elements.readCount.textContent = formatCount(readings.filter((item) => item.read).length);
    elements.favoriteCount.textContent = formatCount(readings.filter((item) => item.favorite === true).length);
    elements.storageSize.textContent = formatBytes(bytes);
    updateStorageUsage(readings);
  } catch {
    if (requestId !== storageSummaryRequest) return;
    elements.storageSize.textContent = "No disponible";
    elements.storagePercent.textContent = "—";
    elements.storageUsageNote.textContent = "No se pudo calcular el espacio de guardado disponible.";
  }
}

function updateStorageUsage(readings) {
  const bytes = new TextEncoder().encode(JSON.stringify(readings)).length;
  const percent = Math.min(100, Math.round((bytes / MAX_STORAGE_BYTES) * 100));
  const remaining = Math.max(0, MAX_STORAGE_BYTES - bytes);
  elements.storageProgress.value = percent;
  elements.storagePercent.textContent = `${percent} %`;
  elements.storageUsage.dataset.level = percent >= 95 ? "critical" : percent >= 80 ? "warning" : "normal";
  elements.storageUsageNote.textContent = percent >= 95
    ? `Queda ${formatBytes(remaining)} del espacio de guardado. Exporta una copia y elimina lecturas que ya no necesites.`
    : percent >= 80
      ? `Queda ${formatBytes(remaining)} del espacio de guardado reservado. Puedes exportar una copia desde esta página.`
      : `${formatBytes(bytes)} usados de ${formatBytes(MAX_STORAGE_BYTES)}; quedan ${formatBytes(remaining)}.`;
}

function formatCount(value) {
  return new Intl.NumberFormat("es").format(value);
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB"];
  let value = bytes / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  return `${new Intl.NumberFormat("es", { maximumFractionDigits: 1 }).format(value)} ${units[unitIndex]}`;
}

async function exportBackup() {
  setBusy(true);
  setStatus("");

  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    const backup = {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      exportedAt: new Date().toISOString(),
      readings
    };
    downloadTextFile(JSON.stringify(backup, null, 2), "application/json", `bandeja-de-lectura-${dateForFilename()}.json`);
    setStatus(`Copia descargada con ${readings.length} ${readings.length === 1 ? "lectura" : "lecturas"}.`);
  } catch {
    setStatus("No se pudo crear la copia de seguridad.", true);
  } finally {
    setBusy(false);
  }
}

async function exportMarkdown() {
  setBusy(true);
  setStatus("");

  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    const markdown = createMarkdownBackup(readings);
    downloadTextFile(markdown, "text/markdown;charset=utf-8", `bandeja-de-lectura-${dateForFilename()}.md`);
    setStatus(`Markdown descargado con ${readings.length} ${readings.length === 1 ? "lectura" : "lecturas"}.`);
  } catch {
    setStatus("No se pudo crear el archivo Markdown.", true);
  } finally {
    setBusy(false);
  }
}

async function exportCsv() {
  setBusy(true);
  setStatus("");

  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    downloadTextFile(createCsvBackup(readings), "text/csv;charset=utf-8", `bandeja-de-lectura-${dateForFilename()}.csv`);
    setStatus(`CSV descargado con ${readings.length} ${readings.length === 1 ? "lectura" : "lecturas"}.`);
  } catch {
    setStatus("No se pudo crear el archivo CSV.", true);
  } finally {
    setBusy(false);
  }
}

async function exportTsv() {
  setBusy(true);
  setStatus("");

  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    downloadTextFile(createTsvBackup(readings), "text/tab-separated-values;charset=utf-8", `bandeja-de-lectura-${dateForFilename()}.tsv`);
    setStatus(`TSV descargado con ${readings.length} ${readings.length === 1 ? "lectura" : "lecturas"}.`);
  } catch {
    setStatus("No se pudo crear el archivo TSV.", true);
  } finally {
    setBusy(false);
  }
}

async function prepareImport(droppedFile = null) {
  const file = droppedFile || elements.importFile.files?.[0];
  elements.importFile.value = "";
  if (!file) return;

  setBusy(true);
  setStatus("");
  pendingImport = null;
  pendingImportCanFit = false;
  pendingImportSnapshot = null;
  elements.importPreview.hidden = true;

  try {
    if (file.size > MAX_IMPORT_BYTES) throw new Error("El archivo supera el límite de 12 MB.");
    let imported;
    const isCsv = file.name.toLocaleLowerCase("es").endsWith(".csv") || file.type === "text/csv";
    const isTsv = file.name.toLocaleLowerCase("es").endsWith(".tsv") || file.type === "text/tab-separated-values";
    const isJson = file.name.toLocaleLowerCase("es").endsWith(".json") || file.type === "application/json";
    const isPlainText = file.name.toLocaleLowerCase("es").endsWith(".txt") || file.type === "text/plain";
    if (!isCsv && !isTsv && !isJson && !isPlainText) {
      throw new Error("Selecciona una copia JSON, CSV, TSV o texto tabulado.");
    }
    const fileText = await readImportFileText(file);
    const firstLine = fileText.split(/\r\n|\n|\r/, 1)[0] || "";
    const isTabDelimitedText = isPlainText && detectCsvDelimiter(firstLine) === "\t";
    if (isCsv || isTsv || isTabDelimitedText) {
      imported = parseCsvBackup(fileText);
    } else {
      if (!isJson) throw new Error("El archivo de texto debe estar separado por tabuladores.");
      const backup = JSON.parse(fileText);
      if (backup?.format !== BACKUP_FORMAT || backup?.version !== BACKUP_VERSION || !Array.isArray(backup.readings)) {
        throw new Error("El archivo no es una copia JSON compatible de Bandeja de lectura.");
      }
      if (backup.readings.length > MAX_READINGS) throw new Error(`La copia supera el límite de ${MAX_READINGS} lecturas.`);
      imported = backup.readings.map(normalizeReading);
    }
    if (imported.some((item) => item === null)) {
      throw new Error("La copia contiene una lectura con datos no válidos; no se ha importado nada.");
    }
    if (imported.length > MAX_READINGS) throw new Error(`La copia supera el límite de ${MAX_READINGS} lecturas.`);

    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const current = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    pendingImport = imported;
    renderImportPreview(imported, current);
    elements.importPreview.hidden = false;
    setStatus("Revisa el resumen y confirma para importar.");
    elements.importPreviewSummary.focus();
  } catch (error) {
    setStatus(error.message || "No se pudo leer la copia de seguridad.", true);
  } finally {
    setBusy(false);
  }
}

async function readImportFileText(file) {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let encoding = "utf-8";
  if (bytes[0] === 0xff && bytes[1] === 0xfe) encoding = "utf-16le";
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) encoding = "utf-16be";
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(buffer);
  } catch {
    throw new Error("La copia debe estar codificada en UTF-8 o UTF-16 con BOM.");
  }
}

function renderImportPreview(imported, current) {
  const existingKeys = new Set(current.map((item) => itemKey(item.url, item.excerpt)));
  const newReadings = [];
  let duplicateCount = 0;
  for (const item of imported) {
    const key = itemKey(item.url, item.excerpt);
    if (existingKeys.has(key)) {
      duplicateCount += 1;
    } else {
      existingKeys.add(key);
      newReadings.push(item);
    }
  }
  const newCount = newReadings.length;
  const favoriteCount = imported.filter((item) => item.favorite).length;
  const readCount = imported.filter((item) => item.read).length;
  const projectedCount = current.length + newCount;
  const projectedBytes = new TextEncoder().encode(JSON.stringify([...newReadings, ...current])).length;
  const countCanFit = projectedCount <= MAX_READINGS;
  const storageCanFit = projectedBytes <= MAX_STORAGE_BYTES;
  pendingImportCanFit = countCanFit && storageCanFit;
  pendingImportSnapshot = JSON.stringify(current);
  elements.importPreviewSummary.textContent = [
    `${imported.length} ${imported.length === 1 ? "lectura en la copia" : "lecturas en la copia"}.`,
    `${newCount} nuevas y ${duplicateCount} ${duplicateCount === 1 ? "duplicada" : "duplicadas"}.`,
    `${favoriteCount} favoritas y ${readCount} marcadas como leídas.`,
    `Tras la fusión ocuparía ${formatBytes(projectedBytes)} de ${formatBytes(MAX_STORAGE_BYTES)}.`,
    !countCanFit
      ? `No se puede importar porque se superaría el límite de ${MAX_READINGS} lecturas.`
      : !storageCanFit
        ? "No se puede importar porque se superaría el espacio de guardado reservado."
        : "Las nuevas se añadirán y las repetidas se omitirán."
  ].join(" ");
  renderImportPreviewItems(newReadings);
  elements.confirmImportButton.textContent = newCount > 0
    ? `Importar ${newCount} ${newCount === 1 ? "lectura nueva" : "lecturas nuevas"}`
    : "No hay lecturas nuevas";
}

async function refreshPendingImportPreview() {
  if (
    !pendingImport || !pendingImportSnapshot || elements.importPreview.hidden ||
    elements.importDropzone.dataset.busy === "true"
  ) return;
  const requestId = ++importPreviewRefreshRequest;
  const importBeingReviewed = pendingImport;
  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    if (
      requestId !== importPreviewRefreshRequest ||
      pendingImport !== importBeingReviewed || elements.importPreview.hidden ||
      elements.importDropzone.dataset.busy === "true"
    ) return;
    const current = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    if (JSON.stringify(current) === pendingImportSnapshot) return;
    const confirmHadFocus = document.activeElement === elements.confirmImportButton;
    renderImportPreview(importBeingReviewed, current);
    updateBusyState(false);
    if (confirmHadFocus && elements.confirmImportButton.disabled) {
      elements.importPreviewSummary.focus();
    }
    setStatus("La bandeja cambió. El resumen se actualizó; revísalo antes de importar.");
  } catch {
    setStatus("No se pudo actualizar el resumen de importación.", true);
  }
}

function handleImportDragEnter(event) {
  event.preventDefault();
  if (elements.importDropzone.dataset.busy === "true") return;
  elements.importDropzone.classList.add("is-dragging");
}

function handleImportDragOver(event) {
  event.preventDefault();
  if (elements.importDropzone.dataset.busy === "true") {
    event.dataTransfer.dropEffect = "none";
    return;
  }
  event.dataTransfer.dropEffect = "copy";
  elements.importDropzone.classList.add("is-dragging");
}

function handleImportDragLeave(event) {
  if (!elements.importDropzone.contains(event.relatedTarget)) {
    elements.importDropzone.classList.remove("is-dragging");
  }
}

function handleImportDrop(event) {
  event.preventDefault();
  elements.importDropzone.classList.remove("is-dragging");
  if (elements.importDropzone.dataset.busy === "true") return;
  const files = [...(event.dataTransfer?.files || [])];
  if (files.length !== 1) {
    setStatus("Suelta un solo archivo JSON, CSV, TSV o texto tabulado cada vez.", true);
    return;
  }
  void prepareImport(files[0]);
}

function renderImportPreviewItems(readings) {
  elements.importPreviewItems.replaceChildren();
  elements.importPreviewSamples.hidden = readings.length === 0;
  const examples = readings.slice(0, 3);

  for (const item of examples) {
    const row = document.createElement("li");
    const title = document.createElement("strong");
    const domain = document.createElement("span");
    title.textContent = item.title || item.url;
    domain.textContent = new URL(item.url).hostname;
    row.append(title, domain);
    elements.importPreviewItems.append(row);
  }

  if (readings.length > examples.length) {
    const remaining = document.createElement("li");
    remaining.className = "preview-more";
    remaining.textContent = `Y ${formatCount(readings.length - examples.length)} lecturas nuevas más`;
    elements.importPreviewItems.append(remaining);
  }
}

async function confirmImport() {
  if (!pendingImport || !pendingImportCanFit) return;
  let previewClosed = false;
  setBusy(true);
  setStatus("Importando la copia…");

  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const current = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    if (JSON.stringify(current) !== pendingImportSnapshot) {
      renderImportPreview(pendingImport, current);
      setStatus("La bandeja cambió desde que preparaste la copia. Revisa el resumen actualizado y confirma otra vez.");
      return;
    }

    const result = await chrome.runtime.sendMessage({
      type: "import-readings",
      readings: pendingImport,
      expectedSnapshot: pendingImportSnapshot
    });
    if (!result?.ok) throw new Error(result?.error || "No se pudo importar la copia.");
    if (result.snapshotChanged) {
      const latest = await chrome.storage.local.get(STORAGE_KEY);
      const latestReadings = Array.isArray(latest[STORAGE_KEY]) ? latest[STORAGE_KEY] : [];
      renderImportPreview(pendingImport, latestReadings);
      setStatus("La bandeja cambió justo al confirmar. Revisa el resumen actualizado y confirma otra vez.");
      return;
    }
    pendingImport = null;
    pendingImportCanFit = false;
    pendingImportSnapshot = null;
    elements.importPreview.hidden = true;
    previewClosed = true;
    setStatus(result.addedCount === 0
      ? `No se añadieron lecturas; ${result.duplicateCount} ${result.duplicateCount === 1 ? "ya estaba guardada" : "ya estaban guardadas"}.`
      : `Importadas ${result.addedCount} ${result.addedCount === 1 ? "lectura nueva" : "lecturas nuevas"}; omitidas ${result.duplicateCount} repetidas.`);
  } catch (error) {
    setStatus(error.message || "No se pudo importar la copia.", true);
  } finally {
    setBusy(false);
    if (previewClosed) elements.chooseImportButton.focus();
  }
}

function cancelImport() {
  if (elements.importDropzone.dataset.busy === "true") return;
  pendingImport = null;
  pendingImportCanFit = false;
  pendingImportSnapshot = null;
  elements.importPreview.hidden = true;
  setStatus("Importación cancelada.");
  updateBusyState(false);
  elements.chooseImportButton.focus();
}

function handleImportPreviewShortcuts(event) {
  if (elements.importPreview.hidden || elements.importDropzone.dataset.busy === "true") return;
  if (event.key === "Escape") {
    event.preventDefault();
    cancelImport();
    return;
  }
  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) {
    if (elements.confirmImportButton.disabled) return;
    event.preventDefault();
    void confirmImport();
  }
}

function normalizeReading(value) {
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
  if (value.tags !== undefined && (!Array.isArray(value.tags) || value.tags.length > MAX_TAGS_PER_READING || value.tags.some((tag) => typeof tag !== "string" || tag.trim().length > MAX_TAG_LENGTH))) return null;
  if (url.length > 4096 || value.title.length > 500 || value.excerpt.length > 500) return null;
  if ((value.note || "").length > 2000) return null;

  const createdAt = value.createdAt ?? Date.now();
  return {
    id: crypto.randomUUID(),
    url,
    title: value.title.trim() || new URL(url).hostname,
    excerpt: value.excerpt.trim(),
    note: (value.note || "").trim(),
    tags: normalizeTags(value.tags),
    favorite: value.favorite === true,
    createdAt,
    read: value.read === true
  };
}

function parseCsvBackup(text) {
  const contents = text.replace(/^\uFEFF/, "");
  const firstLine = contents.split(/\r\n|\n|\r/, 1)[0] || "";
  const delimiter = detectCsvDelimiter(firstLine);
  const rows = parseCsvRows(contents, delimiter);
  if (rows.length === 0) throw new Error("El CSV está vacío.");

  const headers = rows.shift().map(normalizeCsvHeader);
  const seenHeaders = new Set();
  for (const header of headers) {
    if (!header) continue;
    if (seenHeaders.has(header)) {
      throw new Error(`La cabecera CSV repite la columna «${header}».`);
    }
    seenHeaders.add(header);
  }
  const indexes = new Map(headers.map((header, index) => [header, index]));
  const tagIndexes = Array.from({ length: MAX_TAGS_PER_READING }, (_value, index) => indexes.get(`etiqueta ${index + 1}`))
    .filter((index) => index !== undefined);
  if (!indexes.has("url")) throw new Error("El CSV debe incluir una columna URL.");
  if (!indexes.has("titulo")) throw new Error("El CSV debe incluir una columna Título.");

  const readings = rows.filter((row) => row.some((value) => value.trim() !== ""));
  if (readings.length > MAX_READINGS) throw new Error(`El CSV supera el límite de ${MAX_READINGS} lecturas.`);

  return readings.map((row, rowIndex) => {
    if (row.length !== headers.length) {
      throw new Error(`La fila ${rowIndex + 2} no tiene el mismo número de columnas que la cabecera.`);
    }
    const value = (name) => {
      const index = indexes.get(name);
      return index === undefined ? "" : restoreCsvCell(row[index] || "");
    };
    const dateText = value("fecha de guardado");
    const createdAt = dateText ? Date.parse(dateText) : undefined;
    if (dateText && !Number.isFinite(createdAt)) {
      throw new Error(`La fecha de guardado de la fila ${rowIndex + 2} no es válida.`);
    }
    return {
      url: value("url"),
      title: value("titulo"),
      excerpt: value("fragmento"),
      note: value("nota"),
      tags: tagIndexes.length > 0
        ? tagIndexes.map((index) => restoreCsvCell(row[index] || "").trim()).filter(Boolean)
        : value("etiquetas").split(",").map((tag) => tag.trim()).filter(Boolean),
      favorite: parseCsvBoolean(value("favorita"), "Favorita", rowIndex + 2),
      read: parseCsvBoolean(value("leida"), "Leída", rowIndex + 2),
      createdAt
    };
  });
}

function detectCsvDelimiter(line) {
  let commas = 0;
  let semicolons = 0;
  let tabs = 0;
  let inQuotes = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"') {
      if (inQuotes && line[index + 1] === '"') index += 1;
      else inQuotes = !inQuotes;
    } else if (!inQuotes && character === ",") {
      commas += 1;
    } else if (!inQuotes && character === ";") {
      semicolons += 1;
    } else if (!inQuotes && character === "\t") {
      tabs += 1;
    }
  }
  if (tabs > commas && tabs > semicolons) return "\t";
  return semicolons > commas ? ";" : ",";
}

function parseCsvRows(text, delimiter) {
  const rows = [];
  let row = [];
  let field = "";
  let inQuotes = false;
  let quoteClosed = false;

  function pushField() {
    if (row.length >= MAX_CSV_COLUMNS) {
      throw new Error(`El CSV supera el límite de ${MAX_CSV_COLUMNS} columnas.`);
    }
    row.push(field);
    field = "";
  }

  function pushRow() {
    pushField();
    if (row.some((value) => value.trim() !== "")) {
      if (rows.length >= MAX_READINGS + 1) {
        throw new Error(`El CSV supera el límite de ${MAX_READINGS} lecturas.`);
      }
      rows.push(row);
    }
    row = [];
  }

  for (let index = 0; index < text.length; index += 1) {
    const character = text[index];
    if (inQuotes) {
      if (character === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (character === '"') {
        inQuotes = false;
        quoteClosed = true;
      } else {
        field += character;
      }
    } else if (quoteClosed) {
      if (character === delimiter) {
        pushField();
        quoteClosed = false;
      } else if (character === "\n" || character === "\r") {
        if (character === "\r" && text[index + 1] === "\n") index += 1;
        pushRow();
        quoteClosed = false;
      } else if (character !== " " && character !== "\t") {
        throw new Error("El CSV contiene texto después de cerrar una celda entrecomillada.");
      }
    } else if (character === '"') {
      if (field.length !== 0) {
        throw new Error("El CSV contiene una comilla dentro de una celda sin entrecomillar.");
      }
      inQuotes = true;
    } else if (character === delimiter) {
      pushField();
    } else if (character === "\n" || character === "\r") {
      if (character === "\r" && text[index + 1] === "\n") index += 1;
      pushRow();
    } else {
      field += character;
    }
  }

  if (inQuotes) throw new Error("El CSV contiene una celda con comillas sin cerrar.");
  if (field.length > 0 || row.length > 0) {
    pushRow();
  }
  return rows;
}

function normalizeCsvHeader(value) {
  return value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es");
}

function restoreCsvCell(value) {
  return value.replace(/^'(?=[\t\r\n ]*'*[\t\r\n ]*[=+\-@])/, "");
}

function parseCsvBoolean(value, column, rowNumber) {
  const normalized = normalizeCsvHeader(value.trim());
  if (!normalized || ["no", "false", "0"].includes(normalized)) return false;
  if (["si", "true", "1"].includes(normalized)) return true;
  throw new Error(`El valor de ${column} en la fila ${rowNumber} debe ser Sí o No.`);
}

function normalizeTags(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((tag) => tag.trim().toLocaleLowerCase("es")).filter(Boolean))];
}

function isWebUrl(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function setBusy(isBusy) {
  updateBusyState(isBusy);
}

function updateBusyState(isBusy) {
  elements.exportButton.disabled = isBusy;
  elements.exportMarkdownButton.disabled = isBusy;
  elements.exportCsvButton.disabled = isBusy;
  elements.exportTsvButton.disabled = isBusy;
  elements.chooseImportButton.disabled = isBusy;
  elements.confirmImportButton.disabled = isBusy || !pendingImport || !pendingImportCanFit || pendingImport.length === 0;
  elements.cancelImportButton.disabled = isBusy;
  elements.importDropzone.dataset.busy = String(isBusy);
}

function setStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.status.dataset.error = String(isError);
}

function itemKey(url, excerpt) {
  return JSON.stringify([url, excerpt || ""]);
}
