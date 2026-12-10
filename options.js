const STORAGE_KEY = "readings";
const BACKUP_FORMAT = "bandeja-de-lectura";
const BACKUP_VERSION = 1;
const MAX_IMPORT_BYTES = 12 * 1024 * 1024;
const MAX_READINGS = 5000;

const elements = {
  exportButton: document.querySelector("#export-backup"),
  exportMarkdownButton: document.querySelector("#export-markdown"),
  chooseImportButton: document.querySelector("#choose-import"),
  importFile: document.querySelector("#import-file"),
  importPreview: document.querySelector("#import-preview"),
  importPreviewSummary: document.querySelector("#import-preview-summary"),
  confirmImportButton: document.querySelector("#confirm-import"),
  cancelImportButton: document.querySelector("#cancel-import"),
  status: document.querySelector("#status")
};

let pendingImport = null;
let pendingImportCanFit = false;

elements.exportButton.addEventListener("click", exportBackup);
elements.exportMarkdownButton.addEventListener("click", exportMarkdown);
elements.chooseImportButton.addEventListener("click", () => elements.importFile.click());
elements.importFile.addEventListener("change", prepareImport);
elements.confirmImportButton.addEventListener("click", confirmImport);
elements.cancelImportButton.addEventListener("click", cancelImport);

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

async function prepareImport() {
  const file = elements.importFile.files?.[0];
  elements.importFile.value = "";
  if (!file) return;

  setBusy(true);
  setStatus("");
  pendingImport = null;
  pendingImportCanFit = false;
  elements.importPreview.hidden = true;

  try {
    if (file.size > MAX_IMPORT_BYTES) throw new Error("El archivo supera el límite de 12 MB.");
    const backup = JSON.parse(await file.text());
    if (backup?.format !== BACKUP_FORMAT || backup?.version !== BACKUP_VERSION || !Array.isArray(backup.readings)) {
      throw new Error("El archivo no es una copia compatible de Bandeja de lectura.");
    }
    if (backup.readings.length > MAX_READINGS) throw new Error(`La copia supera el límite de ${MAX_READINGS} lecturas.`);

    const imported = backup.readings.map(normalizeReading);
    if (imported.some((item) => item === null)) {
      throw new Error("La copia contiene una lectura con datos no válidos; no se ha importado nada.");
    }

    const stored = await chrome.storage.local.get(STORAGE_KEY);
    const current = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    const existingKeys = new Set(current.map((item) => itemKey(item.url, item.excerpt)));
    let newCount = 0;
    let duplicateCount = 0;
    for (const item of imported) {
      const key = itemKey(item.url, item.excerpt);
      if (existingKeys.has(key)) {
        duplicateCount += 1;
      } else {
        existingKeys.add(key);
        newCount += 1;
      }
    }
    const favoriteCount = imported.filter((item) => item.favorite).length;
    const readCount = imported.filter((item) => item.read).length;
    pendingImport = imported;
    pendingImportCanFit = current.length + newCount <= MAX_READINGS;
    elements.importPreviewSummary.textContent = [
      `${imported.length} ${imported.length === 1 ? "lectura en la copia" : "lecturas en la copia"}.`,
      `${newCount} nuevas y ${duplicateCount} ${duplicateCount === 1 ? "duplicada" : "duplicadas"}.`,
      `${favoriteCount} favoritas y ${readCount} marcadas como leídas.`,
      pendingImportCanFit ? "Las nuevas se añadirán y las repetidas se omitirán." : `La bandeja superaría el límite de ${MAX_READINGS} lecturas.`
    ].join(" ");
    elements.confirmImportButton.textContent = newCount > 0
      ? `Importar ${newCount} ${newCount === 1 ? "lectura nueva" : "lecturas nuevas"}`
      : "No hay lecturas nuevas";
    elements.importPreview.hidden = false;
    setStatus("Revisa el resumen y confirma para importar.");
  } catch (error) {
    setStatus(error.message || "No se pudo leer la copia de seguridad.", true);
  } finally {
    setBusy(false);
  }
}

async function confirmImport() {
  if (!pendingImport || !pendingImportCanFit) return;
  setBusy(true);
  setStatus("Importando la copia…");

  try {
    const result = await chrome.runtime.sendMessage({ type: "import-readings", readings: pendingImport });
    if (!result?.ok) throw new Error(result?.error || "No se pudo importar la copia.");
    pendingImport = null;
    pendingImportCanFit = false;
    elements.importPreview.hidden = true;
    setStatus(result.addedCount === 0
      ? `No se añadieron lecturas; ${result.duplicateCount} ${result.duplicateCount === 1 ? "ya estaba guardada" : "ya estaban guardadas"}.`
      : `Importadas ${result.addedCount} ${result.addedCount === 1 ? "lectura nueva" : "lecturas nuevas"}; omitidas ${result.duplicateCount} repetidas.`);
  } catch (error) {
    setStatus(error.message || "No se pudo importar la copia.", true);
  } finally {
    setBusy(false);
  }
}

function cancelImport() {
  pendingImport = null;
  pendingImportCanFit = false;
  elements.importPreview.hidden = true;
  setStatus("Importación cancelada.");
  updateBusyState(false);
}

function normalizeReading(value) {
  if (!value || typeof value !== "object" || typeof value.url !== "string" || !isWebUrl(value.url)) return null;
  if (typeof value.title !== "string" || typeof value.excerpt !== "string") return null;
  if (value.note !== undefined && typeof value.note !== "string") return null;
  if (value.favorite !== undefined && typeof value.favorite !== "boolean") return null;
  if (value.tags !== undefined && (!Array.isArray(value.tags) || value.tags.length > 10 || value.tags.some((tag) => typeof tag !== "string" || tag.trim().length > 32))) return null;
  if (value.url.length > 4096 || value.title.length > 500 || value.excerpt.length > 500) return null;
  if ((value.note || "").length > 2000) return null;

  const timestamp = Number(value.createdAt);
  const createdAt = Number.isFinite(timestamp) && Math.abs(timestamp) <= 8.64e15 ? timestamp : Date.now();
  return {
    id: crypto.randomUUID(),
    url: value.url,
    title: value.title.trim() || new URL(value.url).hostname,
    excerpt: value.excerpt.trim(),
    note: (value.note || "").trim(),
    tags: normalizeTags(value.tags),
    favorite: value.favorite === true,
    createdAt,
    read: value.read === true
  };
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
  elements.chooseImportButton.disabled = isBusy;
  elements.confirmImportButton.disabled = isBusy || !pendingImport || !pendingImportCanFit || pendingImport.length === 0;
  elements.cancelImportButton.disabled = isBusy;
}

function setStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.status.dataset.error = String(isError);
}

function itemKey(url, excerpt) {
  return JSON.stringify([url, excerpt || ""]);
}
