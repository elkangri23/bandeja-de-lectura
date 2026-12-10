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

En PowerShell, ejecuta `./package.ps1`. El archivo se crea en `dist/` con la versión indicada en `manifest.json`; incluye solo los archivos de la extensión y el README, sin `.git`.

Para instalar el ZIP, descomprímelo y carga la carpeta extraída desde `chrome://extensions` con **Cargar descomprimida**.

## Copias de seguridad

Abre **Ajustes** desde el popup para descargar todas las lecturas como JSON o importar una copia. En la bandeja completa también puedes exportar a JSON los resultados actuales de búsqueda y filtros. La importación fusiona las lecturas nuevas y omite las que ya existen; no reemplaza ni borra la bandeja actual. El archivo contiene direcciones, fragmentos, notas y etiquetas, así que debe tratarse como información privada.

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

El prototipo ya permite guardar páginas desde el popup, el menú contextual o un atajo de teclado, guardar selecciones, añadir y quitar etiquetas individualmente o en lote, marcar favoritas, buscar sin distinguir mayúsculas ni acentos, filtrar por estado, etiqueta o favoritas, ordenar por fecha o título y recordar ese orden entre sesiones, editar lecturas, cambiar el estado leído en lote, exportar resultados filtrados, eliminar las lecturas leídas visibles en lote con opción para deshacer, y eliminar una lectura con opción para deshacer mientras el popup siga abierto. Incluye una vista completa en pestaña y copias JSON. También genera un ZIP para distribuirlo. La versión actual es `0.20.0`.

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
