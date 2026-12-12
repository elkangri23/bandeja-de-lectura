const STORAGE_KEY = "readings";
const VIEW_SETTINGS_KEY = "viewSettings";
const BACKUP_FORMAT = "bandeja-de-lectura";
const BACKUP_VERSION = 1;
const MAX_IMPORT_BYTES = 12 * 1024 * 1024;
const MAX_IMPORT_FILES = 50;
const MAX_CSV_COLUMNS = 32;
const BROWSER_ROOT_FOLDER_NAMES = new Set([
  "bookmarks bar",
  "bookmarks toolbar",
  "bookmarks menu",
  "other bookmarks",
  "mobile bookmarks",
  "favorites bar",
  "other favorites",
  "barra de marcadores",
  "barra de favoritos",
  "menu de marcadores",
  "otros marcadores",
  "otros favoritos",
  "marcadores moviles"
]);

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
  exportUrlListButton: document.querySelector("#export-urls"),
  exportBookmarksButton: document.querySelector("#export-bookmarks"),
  chooseImportButton: document.querySelector("#choose-import"),
  importFile: document.querySelector("#import-file"),
  importDropzone: document.querySelector("#import-dropzone"),
  importPreview: document.querySelector("#import-preview"),
  importPreviewFile: document.querySelector("#import-preview-file"),
  importPreviewFiles: document.querySelector("#import-preview-files"),
  importPreviewFilesSummary: document.querySelector("#import-preview-files-summary"),
  importPreviewFileList: document.querySelector("#import-preview-file-list"),
  importPreviewSummary: document.querySelector("#import-preview-summary"),
  importPreviewSamples: document.querySelector("#import-preview-samples"),
  importPreviewItems: document.querySelector("#import-preview-items"),
  confirmImportButton: document.querySelector("#confirm-import"),
  cancelImportButton: document.querySelector("#cancel-import"),
  status: document.querySelector("#status")
};

elements.extensionVersion.textContent = chrome.runtime.getManifest().version;

let pendingImport = null;
let pendingImportFiles = [];
let pendingImportCanFit = false;
let pendingImportSnapshot = null;
let pendingImportSkippedCount = 0;
let themeWritePending = false;
let storageSummaryRequest = 0;
let importPreviewRefreshRequest = 0;
let themeChangeVersion = 0;

elements.exportButton.addEventListener("click", exportBackup);
elements.themeToggle.addEventListener("click", toggleTheme);
elements.exportMarkdownButton.addEventListener("click", exportMarkdown);
elements.exportCsvButton.addEventListener("click", exportCsv);
elements.exportTsvButton.addEventListener("click", exportTsv);
elements.exportUrlListButton.addEventListener("click", exportUrlList);
elements.exportBookmarksButton.addEventListener("click", exportBookmarks);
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
  setStatus("Preparando copia JSON…");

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
  setStatus("Preparando archivo Markdown…");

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
  setStatus("Preparando archivo CSV…");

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
  setStatus("Preparando archivo TSV…");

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

async function exportUrlList() {
  setBusy(true);
  setStatus("Preparando lista de URL…");

  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    downloadTextFile(createUrlListBackup(readings), "text/plain;charset=utf-8", `bandeja-de-lectura-${dateForFilename()}.txt`);
    setStatus(`Lista de URL descargada con ${readings.length} ${readings.length === 1 ? "lectura" : "lecturas"}.`);
  } catch {
    setStatus("No se pudo crear la lista de URL.", true);
  } finally {
    setBusy(false);
  }
}

async function exportBookmarks() {
  setBusy(true);
  setStatus("Preparando marcadores HTML…");

  try {
    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const readings = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    downloadTextFile(createBookmarkHtml(readings), "text/html;charset=utf-8", `bandeja-de-lectura-${dateForFilename()}.html`);
    setStatus(`Marcadores HTML descargados con ${readings.length} ${readings.length === 1 ? "lectura" : "lecturas"}.`);
  } catch {
    setStatus("No se pudieron crear los marcadores HTML.", true);
  } finally {
    setBusy(false);
  }
}

async function prepareImport(droppedFiles = null) {
  const files = droppedFiles
    ? (Array.isArray(droppedFiles) ? droppedFiles : [droppedFiles])
    : [...(elements.importFile.files || [])];
  elements.importFile.value = "";
  if (files.length === 0) return;

  pendingImport = null;
  pendingImportFiles = [];
  pendingImportCanFit = false;
  pendingImportSnapshot = null;
  pendingImportSkippedCount = 0;
  elements.importPreview.hidden = true;

  if (files.length > MAX_IMPORT_FILES) {
    setStatus(`Puedes importar hasta ${MAX_IMPORT_FILES} archivos a la vez.`, true);
    return;
  }

  const totalBytes = files.reduce((total, file) => total + file.size, 0);
  if (totalBytes > MAX_IMPORT_BYTES) {
    setStatus("El conjunto de archivos supera el límite de 12 MB.", true);
    return;
  }

  setBusy(true);
  setStatus("Leyendo y validando " + (files.length === 1 ? "el archivo…" : files.length + " archivos…"));

  try {
    const imported = [];
    const fileResults = [];
    for (const [index, file] of files.entries()) {
      setStatus(files.length === 1
        ? `Leyendo y validando ${file.name}…`
        : `Leyendo archivo ${index + 1} de ${files.length}: ${file.name}…`);
      try {
        const result = await parseImportFile(file);
        imported.push(...result.readings);
        pendingImportSkippedCount += result.skippedCount;
        fileResults.push({ file, readings: result.readings, readingCount: result.readings.length, skippedCount: result.skippedCount });
      } catch (error) {
        throw new Error(file.name + ": " + (error.message || "no se pudo leer el archivo."));
      }
      if (imported.length > MAX_READINGS) {
        throw new Error("El conjunto supera el límite de " + MAX_READINGS + " lecturas.");
      }
    }

    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const current = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    const fileLabel = files.length === 1
      ? "Archivo: " + files[0].name + " · " + formatBytes(totalBytes)
      : files.length + " archivos · " + formatBytes(totalBytes) + " en total";
    elements.importPreviewFile.textContent = fileLabel;
    elements.importPreviewFiles.hidden = files.length < 2;
    elements.importPreviewFiles.open = false;
    pendingImportFiles = fileResults;
    renderImportFileDetails(pendingImportFiles, current);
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

async function parseImportFile(file) {
    let imported;
    let skippedCount = 0;
    const isCsv = file.name.toLocaleLowerCase("es").endsWith(".csv") || file.type === "text/csv";
    const isTsv = file.name.toLocaleLowerCase("es").endsWith(".tsv") || file.type === "text/tab-separated-values";
    const isJson = file.name.toLocaleLowerCase("es").endsWith(".json") || file.type === "application/json";
    const isPlainText = file.name.toLocaleLowerCase("es").endsWith(".txt") || file.type === "text/plain";
    const isMarkdown = /\.(md|markdown)$/i.test(file.name) || file.type === "text/markdown";
    const isHtml = /\.(html|htm)$/i.test(file.name) || file.type === "text/html";
    const isUrlShortcut = /\.(url|webloc)$/i.test(file.name);
    if (!isCsv && !isTsv && !isJson && !isPlainText && !isMarkdown && !isHtml && !isUrlShortcut) {
      throw new Error("Selecciona una copia JSON, CSV, TSV, texto o Markdown, acceso directo web o marcadores HTML.");
    }
    const fileText = await readImportFileText(file);
    const firstLine = fileText.split(/\r\n|\n|\r/, 1)[0] || "";
    const isTabDelimitedText = isPlainText && detectCsvDelimiter(firstLine, true) === "\t";
    if (isMarkdown) {
      imported = parseMarkdownBackup(fileText);
    } else if (isCsv || isTsv || isTabDelimitedText) {
      imported = parseCsvBackup(fileText);
    } else if (isHtml) {
      const parsed = parseBookmarkHtml(fileText);
      imported = parsed.readings;
      skippedCount = parsed.skippedCount;
    } else if (isUrlShortcut) {
      imported = [parseUrlShortcut(fileText, file.name)];
    } else if (isPlainText) {
      imported = [];
      let nextTitle = "";
      let nextTags = [];
      let nextFavorite = false;
      let nextRead = false;
      let nextCreatedAt = null;
      let lineStart = 0;
      let lineNumber = 1;
      while (lineStart <= fileText.length) {
        const nextLineFeed = fileText.indexOf("\n", lineStart);
        const nextCarriageReturn = fileText.indexOf("\r", lineStart);
        const lineEnd = Math.min(
          nextLineFeed < 0 ? fileText.length : nextLineFeed,
          nextCarriageReturn < 0 ? fileText.length : nextCarriageReturn
        );
        const line = fileText.slice(lineStart, lineEnd).trim();
        if (line) {
          const titleComment = line.match(/^#\s*([^:]+)\s*:\s*(.*)$/);
          if (titleComment && ["titulo", "title"].includes(normalizeCsvValue(titleComment[1]))) {
            nextTitle = titleComment[2].trim();
            if (nextTitle.length > 500) {
              throw new Error(`El título de la línea ${lineNumber} supera los 500 caracteres.`);
            }
          } else if (titleComment && ["etiquetas", "tags"].includes(normalizeCsvValue(titleComment[1]))) {
            nextTags = parseUrlListTags(titleComment[2], lineNumber);
          } else if (titleComment && ["favorita", "favorite"].includes(normalizeCsvValue(titleComment[1]))) {
            nextFavorite = parseCsvBoolean(titleComment[2], "Favorita", lineNumber);
          } else if (titleComment && ["leida", "read"].includes(normalizeCsvValue(titleComment[1]))) {
            nextRead = parseCsvBoolean(titleComment[2], "Leída", lineNumber);
          } else if (titleComment && ["fecha", "fecha de guardado", "creada", "created", "saved"].includes(normalizeCsvValue(titleComment[1]))) {
            nextCreatedAt = parseUrlListTimestamp(titleComment[2], lineNumber);
          } else if (!line.startsWith("#")) {
            if (imported.length >= MAX_READINGS) {
              throw new Error(`El archivo supera el límite de ${MAX_READINGS} lecturas.`);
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
            const url = /^https?:\/\//i.test(pastedUrl) ? pastedUrl : `https://${pastedUrl}`;
            const reading = normalizeReading({
              url,
              title: nextTitle || inlineTitle,
              excerpt: "",
              tags: nextTags,
              favorite: nextFavorite,
              read: nextRead,
              createdAt: nextCreatedAt ?? undefined
            });
            if (!reading) {
              throw new Error(`La línea ${lineNumber} no contiene una URL http o https válida; no se ha importado nada.`);
            }
            imported.push(reading);
            nextTitle = "";
            nextTags = [];
            nextFavorite = false;
            nextRead = false;
            nextCreatedAt = null;
          }
        }
        if (lineEnd === fileText.length) break;
        lineStart = lineEnd + (fileText[lineEnd] === "\r" && fileText[lineEnd + 1] === "\n" ? 2 : 1);
        lineNumber += 1;
      }
      if (imported.length === 0) throw new Error("El archivo no contiene direcciones web.");
    } else {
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
    return { readings: imported, skippedCount };
}

function parseUrlListTags(value, lineNumber) {
  const tags = value.split(",").map((tag) => tag.trim()).filter(Boolean);
  if (tags.length > MAX_TAGS_PER_READING) {
    throw new Error(`La línea ${lineNumber} supera el límite de ${MAX_TAGS_PER_READING} etiquetas.`);
  }
  if (tags.some((tag) => tag.length > MAX_TAG_LENGTH)) {
    throw new Error(`Una etiqueta de la línea ${lineNumber} supera los ${MAX_TAG_LENGTH} caracteres.`);
  }
  return tags;
}

function parseUrlListTimestamp(value, lineNumber) {
  const timestamp = Date.parse(value.trim());
  if (!Number.isFinite(timestamp) || Math.abs(timestamp) > 8.64e15) {
    throw new Error(`La fecha de guardado de la línea ${lineNumber} no es válida.`);
  }
  return timestamp;
}

function parseMarkdownBackup(text) {
  const readings = [];
  let sectionRead = false;
  let sectionFavorite = false;
  let current = null;
  let currentField = "";

  const finishCurrent = () => {
    if (!current) return;
    if (readings.length >= MAX_READINGS) throw new Error(`El Markdown supera el límite de ${MAX_READINGS} lecturas.`);
    const reading = normalizeReading(current);
    if (!reading) throw new Error("El Markdown contiene una lectura con datos no válidos; no se ha importado nada.");
    readings.push(reading);
    current = null;
    currentField = "";
  };

  for (const line of text.split(/\r\n|\n|\r/)) {
    const section = line.match(/^##\s+(.+)$/);
    if (section) {
      const name = normalizeCsvValue(section[1]);
      if (["leidas", "read", "completed", "done"].includes(name)) {
        sectionRead = true;
        sectionFavorite = false;
      } else if (["pendientes", "pending", "unread", "to read"].includes(name)) {
        sectionRead = false;
        sectionFavorite = false;
      } else if (["favoritas", "favorites", "favorite"].includes(name)) {
        sectionRead = false;
        sectionFavorite = true;
      }
      currentField = "";
    }

    const entry = parseMarkdownEntryLine(line);
    if (entry) {
      finishCurrent();
      current = {
        url: entry.url,
        title: unescapeMarkdownText(entry.title),
        excerpt: "",
        note: "",
        tags: [],
        favorite: sectionFavorite,
        read: entry.read ?? sectionRead
      };
      continue;
    }
    if (!current) continue;

    const createdAt = line.match(/^\s*<!--\s*bandeja-created-at:\s*(-?\d+)\s*-->\s*$/i);
    if (createdAt) {
      current.createdAt = Number(createdAt[1]);
      currentField = "";
      continue;
    }
    if (/^\s*-\s+Guardada:/i.test(line)) {
      current.favorite = current.favorite || line.includes("★ Favorita");
      const savedDateText = line.replace(/^\s*-\s+Guardada:\s*/i, "").split("·", 1)[0].trim();
      const savedTimestamp = parseMarkdownSavedDate(savedDateText);
      if (current.createdAt === undefined && savedTimestamp !== null) current.createdAt = savedTimestamp;
      currentField = "";
      continue;
    }
    const tags = line.match(/^\s*-\s+Etiquetas:\s*(.*)$/i);
    if (tags) {
      current.tags = tags[1].split(",").map((tag) => unescapeMarkdownText(tag.trim())).filter(Boolean);
      currentField = "";
      continue;
    }
    if (/^\s*-\s+Fragmento:\s*$/i.test(line)) {
      currentField = "excerpt";
      continue;
    }
    if (/^\s*-\s+Nota:\s*$/i.test(line)) {
      currentField = "note";
      continue;
    }
    const quote = line.match(/^\s{4}>\s?(.*)$/);
    if (quote && currentField) {
      current[currentField] += `${current[currentField] ? "\n" : ""}${unescapeMarkdownText(quote[1])}`;
      continue;
    }
    if (line.trim()) currentField = "";
  }

  finishCurrent();
  if (readings.length === 0) throw new Error("El archivo Markdown no contiene enlaces de Bandeja válidos.");
  return readings;
}

function parseMarkdownEntryLine(line) {
  const marker = line.match(/^(?:[-*+]|\d+[.)])\s+(.+)$/);
  if (!marker) return null;
  let linkText = marker[1];
  let read = null;
  const checkbox = linkText.match(/^\[([ xX])\]\s+(.+)$/);
  if (checkbox) {
    read = checkbox[1].toLocaleLowerCase("es") === "x";
    linkText = checkbox[2];
  }
  const link = linkText.match(/^\[((?:\\.|[^\]])+)\]\(<(https?:\/\/[^>\s]+)>\)$/i) ||
    linkText.match(/^\[((?:\\.|[^\]])+)\]\((https?:\/\/[^)\s]+)\)$/i);
  if (!link) return null;
  return { title: link[1], url: link[2], read };
}

function unescapeMarkdownText(value) {
  return String(value).replace(/\\([\\`*_{}\[\]()#+.!|>])/g, "$1");
}

function parseMarkdownSavedDate(value) {
  const match = value.match(/^(\d{1,2})\s+(?:de\s+)?([a-záéíóú.]+)(?:\s+de)?\s+(\d{4})$/i);
  if (!match) return null;
  const months = {
    ene: 0, enero: 0,
    feb: 1, febrero: 1,
    mar: 2, marzo: 2,
    abr: 3, abril: 3,
    may: 4, mayo: 4,
    jun: 5, junio: 5,
    jul: 6, julio: 6,
    ago: 7, agosto: 7,
    sep: 8, sept: 8, septiembre: 8, setiembre: 8,
    oct: 9, octubre: 9,
    nov: 10, noviembre: 10,
    dic: 11, diciembre: 11
  };
  const day = Number(match[1]);
  const monthName = normalizeCsvValue(match[2]).replace(/\.$/, "");
  const month = months[monthName];
  const year = Number(match[3]);
  if (month === undefined) return null;
  const date = new Date(year, month, day);
  if (date.getFullYear() !== year || date.getMonth() !== month || date.getDate() !== day) return null;
  return date.getTime();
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
    ...(pendingImportSkippedCount > 0
      ? [`Se omitieron ${pendingImportSkippedCount} ${pendingImportSkippedCount === 1 ? "enlace no web o inválido" : "enlaces no web o inválidos"}.`]
      : []),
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

function renderImportFileDetails(fileResults, current) {
  elements.importPreviewFiles.hidden = fileResults.length < 2;
  elements.importPreviewFileList.replaceChildren();
  if (fileResults.length < 2) return;

  const importKeys = new Set(current.map((item) => itemKey(item.url, item.excerpt)));
  elements.importPreviewFilesSummary.textContent = `Ver los ${fileResults.length} archivos incluidos`;
  for (const result of fileResults) {
    let newCount = 0;
    let duplicateCount = 0;
    for (const reading of result.readings) {
      const key = itemKey(reading.url, reading.excerpt);
      if (importKeys.has(key)) duplicateCount += 1;
      else {
        newCount += 1;
        importKeys.add(key);
      }
    }

    const row = document.createElement("li");
    const name = document.createElement("span");
    const details = document.createElement("span");
    const readingLabel = result.readingCount === 1 ? "lectura" : "lecturas";
    const duplicateLabel = duplicateCount === 1 ? "duplicada" : "duplicadas";
    const skippedLabel = result.skippedCount === 1 ? "enlace omitido" : "enlaces omitidos";
    name.textContent = result.file.name;
    details.textContent = [
      formatBytes(result.file.size),
      `${formatCount(result.readingCount)} ${readingLabel}: ${formatCount(newCount)} nuevas, ${formatCount(duplicateCount)} ${duplicateLabel}`,
      ...(result.skippedCount > 0 ? [`${formatCount(result.skippedCount)} ${skippedLabel}`] : [])
    ].join(" · ");
    row.append(name, details);
    elements.importPreviewFileList.append(row);
  }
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
    renderImportFileDetails(pendingImportFiles, current);
    updateBusyState(false);
    if (confirmHadFocus && elements.confirmImportButton.disabled) {
      elements.importPreviewSummary.focus();
    }
    setStatus("La bandeja cambió. El resumen se actualizó; revísalo antes de importar.");
  } catch {
    if (
      requestId !== importPreviewRefreshRequest || pendingImport !== importBeingReviewed ||
      elements.importPreview.hidden || elements.importDropzone.dataset.busy === "true"
    ) return;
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
  if (files.length === 0) {
    setStatus("Suelta uno o varios archivos JSON, CSV, TSV, texto, Markdown, accesos directos web o marcadores HTML.", true);
    return;
  }
  void prepareImport(files);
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
      renderImportFileDetails(pendingImportFiles, current);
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
      renderImportFileDetails(pendingImportFiles, latestReadings);
      setStatus("La bandeja cambió justo al confirmar. Revisa el resumen actualizado y confirma otra vez.");
      return;
    }
    pendingImport = null;
    pendingImportFiles = [];
    pendingImportCanFit = false;
    pendingImportSnapshot = null;
    pendingImportSkippedCount = 0;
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
  pendingImportFiles = [];
  pendingImportCanFit = false;
  pendingImportSnapshot = null;
  pendingImportSkippedCount = 0;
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
    const createdAt = dateText ? parseCsvTimestamp(dateText) : undefined;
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

function parseBookmarkHtml(text) {
  const documentFromFile = new DOMParser().parseFromString(text, "text/html");
  const anchors = [...documentFromFile.querySelectorAll("a[href]")];
  if (anchors.length === 0) throw new Error("El archivo HTML no contiene marcadores con direcciones.");
  if (anchors.length > MAX_READINGS) throw new Error(`El archivo HTML supera el límite de ${MAX_READINGS} marcadores.`);

  const readings = [];
  let skippedCount = 0;
  for (const anchor of anchors) {
    const url = anchor.getAttribute("href")?.trim() || "";
    if (!isWebUrl(url)) {
      skippedCount += 1;
      continue;
    }
    const createdAt = parseBookmarkTimestamp(anchor);
    const reading = normalizeReading({
      url,
      title: anchor.textContent.trim(),
      excerpt: anchor.getAttribute("excerpt") || "",
      note: anchor.getAttribute("note") || "",
      createdAt,
      tags: bookmarkFolderTags(anchor),
      favorite: parseBookmarkFlag(anchor.getAttribute("favorite")),
      read: parseBookmarkFlag(anchor.getAttribute("read"))
    });
    if (!reading) {
      skippedCount += 1;
      continue;
    }
    readings.push(reading);
  }
  if (readings.length === 0) throw new Error("El archivo no contiene marcadores web válidos.");
  return { readings, skippedCount };
}

function parseUrlShortcut(text, filename) {
  let url = "";
  if (/\.webloc$/i.test(filename)) {
    const xml = new DOMParser().parseFromString(text, "application/xml");
    if (xml.getElementsByTagName("parsererror").length > 0) {
      throw new Error("El archivo .webloc no contiene XML válido.");
    }
    const urlKey = [...xml.querySelectorAll("key")]
      .find((key) => key.textContent.trim().toLocaleLowerCase("es") === "url");
    const value = urlKey?.nextElementSibling;
    if (value?.tagName.toLocaleLowerCase("es") === "string") url = value.textContent.trim();
  } else {
    url = text.match(/^\s*URL\s*=\s*(.*?)\s*$/im)?.[1]?.trim() || "";
  }
  const reading = normalizeReading({ url, title: "", excerpt: "" });
  if (!reading) throw new Error("El acceso directo no contiene una URL http o https válida.");
  return reading;
}

function bookmarkFolderTags(anchor) {
  const folders = [];
  for (let ancestor = anchor.parentElement; ancestor; ancestor = ancestor.parentElement) {
    if (ancestor.tagName !== "DL") continue;
    const owner = ancestor.parentElement;
    const heading = owner?.querySelector(":scope > h3");
    const folder = heading?.textContent.trim();
    const isBrowserRootFolder = heading?.getAttribute("personal_toolbar_folder")?.toLocaleLowerCase("es") === "true" ||
      BROWSER_ROOT_FOLDER_NAMES.has(normalizeCsvValue(folder || ""));
    if (folder && !isBrowserRootFolder && folder.length <= MAX_TAG_LENGTH) folders.unshift(folder);
  }
  const explicitTags = (anchor.getAttribute("tags") || "").split(",").map((tag) => tag.trim());
  return [...folders, ...explicitTags]
    .filter((tag) => tag && tag.length <= MAX_TAG_LENGTH)
    .slice(-MAX_TAGS_PER_READING);
}

function parseBookmarkFlag(value) {
  return ["1", "true", "yes", "si"].includes((value || "").trim().toLocaleLowerCase("es"));
}

function parseBookmarkTimestamp(anchor) {
  for (const attribute of ["add_date", "time_added", "timestamp"]) {
    const text = anchor.getAttribute(attribute) || "";
    if (!/^\d+(?:\.\d+)?$/.test(text)) continue;
    const value = Number(text);
    if (value >= 1_000_000_000_000 && value <= 8.64e15) return value;
    if (value >= 0 && value <= 8.64e12) return value * 1000;
  }
  return undefined;
}

function detectCsvDelimiter(line, preferTabs = false) {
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
  if (preferTabs && tabs > 0) return "\t";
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
  const normalized = normalizeCsvValue(value);
  const aliases = {
    link: "url",
    uri: "url",
    address: "url",
    website: "url",
    title: "titulo",
    name: "titulo",
    excerpt: "fragmento",
    selection: "fragmento",
    note: "nota",
    notes: "nota",
    tag: "etiquetas",
    tags: "etiquetas",
    labels: "etiquetas",
    favorite: "favorita",
    favourite: "favorita",
    "is favorite": "favorita",
    "is favourite": "favorita",
    read: "leida",
    "is read": "leida",
    status: "leida",
    "saved at": "fecha de guardado",
    "saved date": "fecha de guardado",
    "date added": "fecha de guardado",
    "created at": "fecha de guardado",
    "time added": "fecha de guardado",
    timestamp: "fecha de guardado",
    date: "fecha de guardado"
  };
  return aliases[normalized] || normalized;
}

function normalizeCsvValue(value) {
  return value.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("es").replace(/[_-]+/g, " ").replace(/\s+/g, " ");
}

function parseCsvTimestamp(value) {
  const text = value.trim();
  if (/^\d+(?:\.\d+)?$/.test(text)) {
    const numeric = Number(text);
    if (numeric >= 1_000_000_000 && numeric < 1_000_000_000_000) return numeric * 1000;
    if (numeric >= 1_000_000_000_000 && numeric <= 8.64e15) return numeric;
    if (numeric > 0 && numeric <= 2_958_465) return Date.UTC(1899, 11, 30) + numeric * 86_400_000;
  }
  const spanishDate = text.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/);
  if (spanishDate) {
    const [, dayText, monthText, yearText, hourText = "0", minuteText = "0", secondText = "0", millisecondText = "0"] = spanishDate;
    const day = Number(dayText);
    const month = Number(monthText);
    const year = Number(yearText);
    const hour = Number(hourText);
    const minute = Number(minuteText);
    const second = Number(secondText);
    const millisecond = Number(millisecondText.padEnd(3, "0"));
    const date = new Date(year, month - 1, day, hour, minute, second, millisecond);
    if (
      date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day &&
      hour <= 23 && minute <= 59 && second <= 59
    ) return date.getTime();
    return NaN;
  }
  return Date.parse(text);
}

function restoreCsvCell(value) {
  return value.replace(/^'(?=[\t\r\n ]*'*[\t\r\n ]*[=+\-@])/, "");
}

function parseCsvBoolean(value, column, rowNumber) {
  const normalized = normalizeCsvValue(value);
  if (!normalized || ["no", "n", "false", "falso", "0", "unread", "pending", "to read", "read later"].includes(normalized)) return false;
  if (["si", "yes", "y", "true", "verdadero", "1", "read", "archived", "completed", "done"].includes(normalized)) return true;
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
  elements.exportUrlListButton.disabled = isBusy;
  elements.exportBookmarksButton.disabled = isBusy;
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
