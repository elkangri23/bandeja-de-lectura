const STORAGE_KEY = "readings";
const BACKUP_FORMAT = "bandeja-de-lectura";
const BACKUP_VERSION = 1;
const MAX_IMPORT_BYTES = 12 * 1024 * 1024;
const MAX_READINGS = 5000;
const MAX_STORAGE_BYTES = 8 * 1024 * 1024;

const elements = {
  exportButton: document.querySelector("#export-backup"),
  chooseImportButton: document.querySelector("#choose-import"),
  importFile: document.querySelector("#import-file"),
  status: document.querySelector("#status")
};

elements.exportButton.addEventListener("click", exportBackup);
elements.chooseImportButton.addEventListener("click", () => elements.importFile.click());
elements.importFile.addEventListener("change", importBackup);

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
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `bandeja-de-lectura-${dateForFilename()}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    setStatus(`Copia descargada con ${readings.length} ${readings.length === 1 ? "lectura" : "lecturas"}.`);
  } catch {
    setStatus("No se pudo crear la copia de seguridad.", true);
  } finally {
    setBusy(false);
  }
}

async function importBackup() {
  const file = elements.importFile.files?.[0];
  elements.importFile.value = "";
  if (!file) return;

  setBusy(true);
  setStatus("");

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
    const existing = Array.isArray(stored[STORAGE_KEY]) ? stored[STORAGE_KEY] : [];
    const knownItems = new Set(existing.map((item) => itemKey(item.url, item.excerpt)));
    const additions = imported.filter((item) => {
      const key = itemKey(item.url, item.excerpt);
      if (knownItems.has(key)) return false;
      knownItems.add(key);
      return true;
    });
    const merged = [...additions, ...existing].sort((a, b) => Number(b.createdAt) - Number(a.createdAt));

    if (merged.length > MAX_READINGS) throw new Error(`La bandeja superaría el límite de ${MAX_READINGS} lecturas.`);
    const serialized = JSON.stringify(merged);
    if (new TextEncoder().encode(serialized).length > MAX_STORAGE_BYTES) {
      throw new Error("La bandeja superaría el límite de almacenamiento reservado para la extensión.");
    }

    await chrome.storage.local.set({ [STORAGE_KEY]: merged });
    setStatus(additions.length === 0
      ? "La copia no contiene lecturas nuevas."
      : `Importadas ${additions.length} ${additions.length === 1 ? "lectura nueva" : "lecturas nuevas"}.`);
  } catch (error) {
    setStatus(error.message || "No se pudo importar la copia.", true);
  } finally {
    setBusy(false);
  }
}

function normalizeReading(value) {
  if (!value || typeof value !== "object" || typeof value.url !== "string" || !isWebUrl(value.url)) return null;
  if (typeof value.title !== "string" || typeof value.excerpt !== "string") return null;
  if (value.note !== undefined && typeof value.note !== "string") return null;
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
    createdAt,
    read: value.read === true
  };
}

function isWebUrl(value) {
  try {
    return ["http:", "https:"].includes(new URL(value).protocol);
  } catch {
    return false;
  }
}

function itemKey(url, excerpt) {
  return JSON.stringify([url, excerpt || ""]);
}

function dateForFilename() {
  return new Intl.DateTimeFormat("sv-SE").format(new Date());
}

function setBusy(isBusy) {
  elements.exportButton.disabled = isBusy;
  elements.chooseImportButton.disabled = isBusy;
}

function setStatus(message, isError = false) {
  elements.status.textContent = message;
  elements.status.dataset.error = String(isError);
}
