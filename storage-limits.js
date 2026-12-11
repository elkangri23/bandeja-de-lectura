const MAX_READINGS = 5000;
const MAX_STORAGE_BYTES = 8 * 1024 * 1024;
const MAX_TAGS_PER_READING = 10;
const MAX_TAG_LENGTH = 32;

async function saveViewSettingsChanges(changes) {
  const result = await chrome.runtime.sendMessage({ type: "update-view-settings", changes });
  if (!result?.ok) throw new Error(result?.error || "No se pudieron guardar las preferencias de vista.");
  return result.settings;
}
