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

Abre **Ajustes** desde el popup para consultar el número de lecturas y el espacio local ocupado, descargar todas las lecturas como JSON, exportarlas como Markdown o importar una copia JSON o CSV. Antes de importar, Ajustes muestra cuántas lecturas son nuevas, repetidas, favoritas y leídas; debes confirmar la fusión. En la bandeja completa puedes elegir JSON, Markdown o CSV para exportar los resultados actuales de búsqueda y filtros. La importación conserva las lecturas existentes y omite las repetidas. El CSV pone cada etiqueta en su propia columna y sigue leyendo el formato anterior con una sola columna de etiquetas; no reemplaza ni borra la bandeja actual. Los archivos contienen direcciones, fragmentos, notas y etiquetas, así que deben tratarse como información privada.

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

El prototipo ya permite guardar páginas desde el popup, el menú contextual o un atajo de teclado, devolver a pendientes una página leída al guardarla otra vez, guardar selecciones, consultar los atajos desde una ayuda desplegable, usar `/` o `Ctrl+F`/`⌘F` para buscar, abrir el primer resultado visible con `Enter` y limpiar de una vez los filtros activos, `Ctrl+S`/`⌘S` para guardar desde el popup, `N` y `Mayús+N` para avanzar o retroceder en pendientes y `Esc` para cerrar una edición, contraer texto expandido o retirar filtros, filtrar por sitio desde el dominio de cada tarjeta y retirar ese filtro al pulsarlo de nuevo, con estado accesible, añadir y quitar etiquetas individualmente o en lote con sugerencias de etiquetas existentes y conservar el foco tras las acciones por lote, filtrar lecturas sin etiqueta y quitar ese filtro volviendo a pulsarlo, con indicación visual y accesible de la etiqueta activa en las tarjetas, gestionar favoritas individualmente o en lote, y bloquear los controles individuales y por lote durante las operaciones incluso si la bandeja se refresca, ver el contador de pendientes en el icono, buscar sin distinguir mayúsculas ni acentos y resaltar las coincidencias en las tarjetas, ver contadores de resultados y de etiquetas según búsqueda y estado, anunciar los resultados incluso cuando un filtro no devuelve lecturas, filtrar por estado, etiqueta, sitio o antigüedad (hoy, ayer, últimos 7, 30 o 90 días, entre 31 y 90 días, y más de 30/90 días) y recordar esos filtros entre sesiones sin sobrescribir cambios simultáneos de otras vistas, ordenar por fecha, título, favoritas primero o sitio A–Z y recordar ese orden entre sesiones, elegir una vista compacta o cómoda y alternar el tema claro u oscuro en la bandeja, el popup y Ajustes, navegar los títulos de las lecturas como encabezados y distinguir las acciones de cada tarjeta por su título y consultar la fecha y hora completa de guardado en cada tarjeta, expandir fragmentos y notas largas con controles accesibles por lectura, guardar ediciones con `Ctrl+Enter`/`⌘Enter`, conservar los borradores y devolver el foco al editor tras refrescos mientras siga visible, y aplicar solo los campos editados para preservar cambios simultáneos de otras vistas, mantener el foco al cambiar filtros desde tarjetas y controles, y al actualizar acciones individuales o por lote, conservar los borradores y el foco de edición cuando la bandeja se refresca desde otra ventana, cargar lecturas en bloques y aclarar el alcance de las acciones por lote en bandejas grandes, también para lectores de pantalla, mantener siempre disponible la descripción del alcance de estas acciones cuando haya resultados, editar lecturas, cambiar el estado leído en lote, recorrer las pendientes visibles en primer plano recordando la última abierta, o abrir pendientes filtradas en bloques de hasta diez y continuar por el siguiente bloque, exportar en JSON, Markdown o CSV, previsualizar importaciones JSON y CSV y rechazar campos de estado y fechas proporcionadas con tipos o valores inválidos, exportar resultados filtrados en los tres formatos, eliminar las lecturas leídas que coincidan con los filtros en lote respetando su estado actual, incluso si cambia desde otra ventana, con opción para deshacer, y deshacer eliminaciones con el botón o `Ctrl+Z`/`⌘Z`, incluso al reabrir el popup durante la sesión actual, tolerando solicitudes repetidas y restauraciones hechas desde otras vistas sin duplicar lecturas ni perder la opción de reintentar si falla una operación, y devolviendo el foco a la lectura restaurada. En ajustes, muestra la versión instalada y permite cambiar el tema compartido, muestra el espacio utilizado respecto al límite reservado para guardar lecturas, avisa antes de alcanzarlo y limita las ediciones que lo aumentarían; la previsualización de importación estima el tamaño resultante, muestra ejemplos de lecturas nuevas se actualiza automáticamente si la bandeja cambia mientras la revisas recibe el foco al abrirse, permite confirmar con Ctrl+Enter/⌘Enter o cancelar con Esc, y devuelve el foco al cerrarse. Incluye una vista completa en pestaña adaptada a pantallas estrechas y copias JSON. También genera un ZIP para distribuirlo. La versión actual es `1.0.18`.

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
