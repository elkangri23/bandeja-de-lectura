# Bandeja de lectura

## De qué va

Una extensión de navegador para guardar páginas y fragmentos seleccionados en una bandeja local de lecturas pendientes. Permite añadir notas y etiquetas personales, buscar y filtrar elementos, editar sus datos, abrirlos, marcarlos como leídos y eliminarlos.

Los datos se guardan en el almacenamiento local del navegador. No hay cuenta ni sincronización entre dispositivos.

## Probar en Chrome

1. Clona el repositorio o descarga sus archivos.
2. Abre `chrome://extensions`.
3. Activa **Modo de desarrollador**.
4. Pulsa **Cargar descomprimida** y selecciona la carpeta del proyecto.
5. Abre una página y pulsa el icono de la extensión para guardarla.
6. También puedes abrir el menú contextual sobre la página para guardarla, o seleccionar un fragmento y elegir **Guardar selección en la bandeja**.
7. El atajo inicial es `Ctrl+Shift+Y` (`Command+Shift+Y` en macOS). Puedes cambiarlo en `chrome://extensions/shortcuts`.

No hace falta instalar dependencias ni compilar el proyecto.

Desde el popup puedes abrir la bandeja completa en una pestaña para buscar, filtrar y gestionar lecturas con más espacio.

## Crear un paquete ZIP

En PowerShell, ejecuta `./package.ps1`. El archivo se crea en `dist/` con la versión indicada en `manifest.json`; incluye solo los archivos de la extensión y el README, sin `.git`. Los iconos PNG se pueden regenerar en Windows con `./generate-icons.ps1`.

Para instalar el ZIP, descomprímelo y carga la carpeta extraída desde `chrome://extensions` con **Cargar descomprimida**.

## Copias de seguridad

Abre **Ajustes** desde el popup para consultar el número de lecturas y el espacio local ocupado, descargar todas las lecturas como JSON, exportarlas como Markdown, CSV o TSV, o importar copias JSON, CSV o TSV, incluidos archivos tabulados de Excel (`.txt`). La importación admite UTF-8 y UTF-16 con BOM y muestra una vista previa antes de fusionar los datos. Antes de importar, Ajustes muestra cuántas lecturas son nuevas, repetidas, favoritas y leídas; debes confirmar la fusión. En la bandeja completa puedes elegir JSON, Markdown, CSV o TSV para exportar los resultados actuales de búsqueda y filtros. La importación conserva las lecturas existentes y omite las repetidas. CSV y TSV ponen cada etiqueta en su propia columna y siguen leyendo el formato anterior con una sola columna de etiquetas; la importación no reemplaza ni borra la bandeja actual. Los archivos contienen direcciones, fragmentos, notas y etiquetas, así que deben tratarse como información privada.

## Permisos

- `activeTab`: permite leer la dirección y el título de la pestaña cuando el usuario abre el popup de la extensión.
- `storage`: guarda la bandeja en el perfil local del navegador.
- `contextMenus`: añade las acciones para guardar la página o una selección desde el menú contextual.

Solo se guardan direcciones web `http` y `https`. Al guardar desde el menú contextual, el icono muestra `✓`; si ya existía, muestra `YA`, y ante un error muestra `!`. Al abrir el popup se limpia la marca.

## Objetivo

Crear una extensión útil de principio a fin y entender cómo se comunican sus componentes con la página activa y con el almacenamiento del navegador.

## Qué queremos aprender

- Estructurar una extensión moderna con su manifiesto y permisos.
- Distinguir popup, página de opciones, script de contenido y service worker.
- Enviar mensajes entre contextos con ciclos de vida distintos.
- Guardar y consultar datos locales con la API de almacenamiento.
- Interactuar con una página respetando el aislamiento y las restricciones del navegador.
- Mantener permisos mínimos y explicar por qué se solicita cada uno.
- Probar y depurar la extensión en un navegador de escritorio.

## Concepto que probaremos

Desde el icono de la extensión se guarda la URL, el título y, si hay una selección, un fragmento del texto. La bandeja conserva los elementos localmente y permite buscarlos, eliminarlos o marcarlos como leídos. No necesita cuenta ni servidor.

## Estado del prototipo

La versión actual es `1.0.61`.

### Guardado y navegación

- Guarda páginas desde el popup, el menú contextual o un atajo, y guarda selecciones desde el menú contextual.
- Reabre páginas leídas al guardarlas otra vez y registra la posición al abrir pendientes desde títulos, búsqueda o navegación relativa.
- Abre pendientes filtradas en bloques de hasta diez, conserva el orden circular y omite lecturas que cambian de estado o dejan de coincidir con los filtros.

### Organización y búsqueda

- Marca lecturas como leídas, pendientes o favoritas; gestiona etiquetas individuales o en lote, notas y fragmentos.
- Busca en título, dirección, fragmento, nota y etiquetas, sin distinguir mayúsculas ni acentos; resalta y expande las coincidencias en textos largos.
- Filtra por estado, fecha, etiqueta o sitio; ordena por fecha, título, favoritas o sitio, y recuerda las preferencias entre sesiones.

### Accesibilidad y sincronización

- Incluye atajos de teclado, etiquetas accesibles, anuncios de resultados, foco visible en controles y enlaces, controles para expandir contenido y respeta la preferencia del sistema para reducir el movimiento.
- Mantiene borradores y foco durante actualizaciones cuando el control sigue disponible; sincroniza cambios entre ventanas.
- Permite deshacer eliminaciones durante la sesión, con controles accesibles y persistencia coordinada entre vistas.

### Copias de seguridad y almacenamiento

- Exporta la bandeja completa o filtrada como JSON, Markdown, CSV o TSV.
- Importa JSON, CSV, TSV y texto tabulado de Excel (`.txt`), en UTF-8 o UTF-16 con BOM. Muestra una vista previa y conserva las lecturas existentes al omitir duplicados.
- Valida columnas, comillas, fechas, estados y espacio disponible antes de importar o guardar cambios.
- Ajustes muestra la versión instalada y el uso de almacenamiento, y permite cambiar el tema. El script `package.ps1` genera el ZIP de distribución.
## Alcance inicial

- Popup con acción para guardar la pestaña actual.
- Acción contextual o botón para guardar una selección.
- Lista de lecturas pendientes, estado leído y eliminación.
- Persistencia local y permisos explicados.

## Tecnologías

JavaScript y Chrome Extensions API con Manifest V3. Se mantiene sin herramientas de compilación para facilitar el aprendizaje de los componentes del navegador.

## Terminado cuando

Se puede guardar una página y una selección, cerrar el navegador y recuperar la bandeja al volver a abrirlo. Las acciones principales funcionan sin cuenta y el manifiesto solo solicita permisos justificados.

## Fuera del primer prototipo

Sincronización entre dispositivos, servidor, cuentas, extracción automática de artículos y funciones de IA. Mantener el proyecto pequeño ayuda a centrarnos en el modelo de extensión.
