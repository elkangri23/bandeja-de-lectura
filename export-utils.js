function downloadTextFile(contents, mimeType, filename) {
  const blob = new Blob([contents], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

function dateForFilename() {
  return new Intl.DateTimeFormat("sv-SE").format(new Date());
}

function createMarkdownBackup(readings) {
  const pending = readings.filter((item) => !item.read);
  const read = readings.filter((item) => item.read);
  const lines = [
    "# Bandeja de lectura",
    "",
    `> Exportada: ${new Intl.DateTimeFormat("es-ES", { dateStyle: "long" }).format(new Date())}`,
    `> Total: ${readings.length} · Pendientes: ${pending.length} · Leídas: ${read.length}`,
    "",
    "## Pendientes",
    "",
    ...markdownSection(pending),
    "",
    "## Leídas",
    "",
    ...markdownSection(read)
  ];
  return `${lines.join("\n")}\n`;
}

function createCsvBackup(readings) {
  return createDelimitedBackup(readings, ",");
}

function createTsvBackup(readings) {
  return createDelimitedBackup(readings, "\t");
}

function createUrlListBackup(readings) {
  return readings.flatMap((item) => {
    const lines = [`# Título: ${String(item.title || "").replace(/\s+/g, " ").trim()}`];
    if (item.tags?.length) lines.push(`# Etiquetas: ${item.tags.join(", ")}`);
    if (item.favorite) lines.push("# Favorita: Sí");
    if (item.read) lines.push("# Leída: Sí");
    const timestamp = Number(item.createdAt);
    if (Number.isFinite(timestamp) && Math.abs(timestamp) <= 8.64e15) {
      lines.push(`# Fecha de guardado: ${new Date(timestamp).toISOString()}`);
    }
    lines.push(item.url);
    return lines;
  }).join("\n") + (readings.length ? "\n" : "");
}

function createBookmarkHtml(readings) {
  const root = { items: [], folders: new Map() };
  for (const item of readings) {
    let folder = root;
    for (const tag of item.tags || []) {
      if (!folder.folders.has(tag)) folder.folders.set(tag, { name: tag, items: [], folders: new Map() });
      folder = folder.folders.get(tag);
    }
    folder.items.push(item);
  }
  const bookmarkLines = renderBookmarkFolder(root);
  return [
    "<!DOCTYPE NETSCAPE-Bookmark-file-1>",
    '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">',
    "<TITLE>Bandeja de lectura</TITLE>",
    "<H1>Bandeja de lectura</H1>",
    "<DL><p>",
    ...bookmarkLines,
    "</DL><p>"
  ].join("\n") + "\n";
}

function renderBookmarkFolder(folder) {
  const lines = folder.items.map((item) => {
    const timestamp = Number(item.createdAt);
    const addDate = Number.isFinite(timestamp) && timestamp >= 0 && timestamp <= 8.64e15
      ? ` ADD_DATE="${Math.floor(timestamp / 1000)}"`
      : "";
    const tags = item.tags?.length ? ` TAGS="${escapeHtmlAttribute(item.tags.join(", "))}"` : "";
    const attributes = [
      `HREF="${escapeHtmlAttribute(item.url)}"${addDate}${tags}`,
      `EXCERPT="${escapeHtmlAttribute(item.excerpt || "")}"`,
      `NOTE="${escapeHtmlAttribute(item.note || "")}"`,
      `FAVORITE="${item.favorite ? "1" : "0"}"`,
      `READ="${item.read ? "1" : "0"}"`
    ].join(" ");
    return `<DT><A ${attributes}>${escapeHtml(item.title || item.url)}</A>`;
  });
  for (const child of folder.folders.values()) {
    lines.push(`<DT><H3>${escapeHtml(child.name)}</H3>`, "<DL><p>", ...renderBookmarkFolder(child), "</DL><p>");
  }
  return lines;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function escapeHtmlAttribute(value) {
  return escapeHtml(value).replace(/\r/g, "&#13;").replace(/\n/g, "&#10;").replace(/\t/g, "&#9;");
}

function createDelimitedBackup(readings, delimiter) {
  const tagHeaders = Array.from({ length: MAX_TAGS_PER_READING }, (_value, index) => `Etiqueta ${index + 1}`);
  const headers = ["Título", "URL", "Fragmento", "Nota", "Favorita", "Leída", "Fecha de guardado", ...tagHeaders];
  const rows = readings.map((item) => {
    const timestamp = Number(item.createdAt);
    const date = Number.isFinite(timestamp) && Math.abs(timestamp) <= 8.64e15
      ? new Date(timestamp).toISOString()
      : "";
    const tagValues = Array.from({ length: MAX_TAGS_PER_READING }, (_value, index) => item.tags?.[index] || "");
    return [
      item.title || item.url,
      item.url,
      item.excerpt || "",
      item.note || "",
      item.favorite ? "Sí" : "No",
      item.read ? "Sí" : "No",
      date,
      ...tagValues
    ];
  });
  const contents = [headers, ...rows].map((row) => row.map(csvCell).join(delimiter)).join("\r\n");
  return `\uFEFF${contents}\r\n`;
}

function csvCell(value) {
  let text = String(value ?? "");
  if (/^[\t\r\n ]*'*[\t\r\n ]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function markdownSection(readings) {
  if (readings.length === 0) return ["_No hay lecturas en esta sección._"];

  return readings.map((item) => {
    const title = escapeMarkdownText(String(item.title || item.url).replace(/\s+/g, " ").trim());
    const url = new URL(item.url).href;
    const timestamp = Number(item.createdAt);
    const dateValue = Number.isFinite(timestamp) && Math.abs(timestamp) <= 8.64e15 ? new Date(timestamp) : new Date();
    const date = new Intl.DateTimeFormat("es-ES", { dateStyle: "medium" }).format(dateValue);
    const metadata = [`Guardada: ${date}`];
    if (item.favorite) metadata.push("★ Favorita");
    const lines = [`- [${title}](<${url}>)`, `  - ${metadata.join(" · ")}`];
    if (Number.isFinite(timestamp) && Math.abs(timestamp) <= 8.64e15) {
      lines.push(`  <!-- bandeja-created-at: ${Math.trunc(timestamp)} -->`);
    }
    if (item.tags?.length) lines.push(`  - Etiquetas: ${item.tags.map((tag) => escapeMarkdownText(tag.replace(/\s+/g, " "))).join(", ")}`);
    if (item.excerpt) lines.push("  - Fragmento:", ...markdownBlockquote(item.excerpt));
    if (item.note) lines.push("  - Nota:", ...markdownBlockquote(item.note));
    return lines.join("\n");
  });
}

function markdownBlockquote(value) {
  return String(value).replace(/\r\n?/g, "\n").split("\n")
    .map((line) => `    > ${escapeMarkdownText(line)}`);
}

function escapeMarkdownText(value) {
  return String(value).replace(/([\\`*_{}\[\]()#+.!|>])/g, "\\$1");
}
