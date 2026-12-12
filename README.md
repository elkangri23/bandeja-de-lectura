# Bandeja de lectura

**Guarda páginas para leerlas después y vuelve a encontrarlas cuando las necesites.** Bandeja de lectura es una extensión gratuita para Chrome y navegadores compatibles. Guarda artículos, enlaces y fragmentos seleccionados en una lista que puedes organizar con etiquetas, notas, favoritos y estados de lectura.

La extensión guarda los datos en el almacenamiento local del navegador. No necesitas crear una cuenta y la extensión no envía tu bandeja a un servidor propio. Los datos no se sincronizan entre dispositivos automáticamente: puedes moverlos mediante una copia de seguridad.

## Qué problema resuelve

Cuando encuentras algo interesante mientras trabajas, estudias o navegas, dejarlo abierto en una pestaña o enviártelo por mensaje hace difícil recuperarlo más tarde. La extensión guarda el enlace y su contexto en un solo lugar. Después puedes buscarlo, clasificarlo y retomar tu lectura, sin depender de una colección de pestañas abiertas.

## Funciones principales

- Guarda la página activa desde el botón de la extensión, con un atajo de teclado o desde el menú contextual. También puedes guardar el texto que hayas seleccionado en una página.
- Añade una URL directamente, pega una lista de enlaces o guarda varias páginas de una vez; el pegado reconoce enlaces Markdown con destino normal o entre ángulos, incluidos los que copia la extensión, y admite notas con una o varias líneas `# Nota:` o una columna `Nota`/`Notas` en TSV.
- Conserva título, fragmento, nota, etiquetas, fecha, estado de lectura y favorito. Puedes añadir una nota al guardar una página o una URL; si el duplicado ya tiene una nota distinta, se conserva la existente y la extensión te avisa.
- Busca en títulos, URL, fragmentos, notas y etiquetas. Combina texto y operadores para precisar los resultados.
- Filtra por estado, sitio, etiqueta y fecha; ordena por fecha, título, sitio, favoritas o lecturas pendientes.
- Edita, copia el enlace como URL o Markdown y copia las notas o fragmentos guardados. También puedes imprimir, marcar o eliminar lecturas. La bandeja completa incluye acciones en lote para los resultados filtrados y permite deshacer eliminaciones durante la sesión.
- Importa y exporta copias en varios formatos para conservar la información o llevarla a otras herramientas.

## Instalación

La extensión no requiere dependencias ni un paso de compilación. Necesitas Chrome o un navegador basado en Chromium compatible con extensiones de Chrome, como Microsoft Edge.

### Cargar el proyecto desde el código fuente

1. Clona el repositorio o descarga el proyecto y descomprímelo:

   ```powershell
   git clone https://github.com/elkangri23/bandeja-de-lectura.git
   ```

2. Abre `chrome://extensions` en Chrome o `edge://extensions` en Edge.
3. Activa **Modo de desarrollador**.
4. Pulsa **Cargar descomprimida** y selecciona la carpeta del proyecto que contiene `manifest.json`.
5. Si quieres tenerla siempre a mano, fija **Bandeja de lectura** en la barra de herramientas del navegador.

Al cambiar los archivos del proyecto, vuelve a cargar la extensión desde la página de extensiones para aplicar los cambios.

### Crear un ZIP

En Windows, abre PowerShell en la carpeta del proyecto y ejecuta:

```powershell
.\package.ps1
```

El ZIP aparece en `dist/` con la versión indicada en `manifest.json`. Descomprímelo y carga la carpeta extraída con **Cargar descomprimida**. El paquete contiene los archivos necesarios para usar la extensión y el README; no incluye `.git`.

## Cómo se usa

### Guardar una página o un fragmento

- **Desde el botón:** abre la página que quieras conservar y pulsa el icono de Bandeja de lectura. El popup muestra la página y permite guardarla con una nota personal, etiquetas o como favorita.
- **Desde el teclado:** el atajo inicial es `Ctrl+Mayús+Y` en Windows y Linux, o `⌘+Mayús+Y` en macOS. Puedes cambiarlo en `chrome://extensions/shortcuts` o `edge://extensions/shortcuts`.
- **Desde el menú contextual:** haz clic derecho en una página para guardarla. Selecciona un fragmento y usa la acción para guardar esa selección como parte de la lectura.

Si una URL ya estaba guardada, la extensión evita crear otra copia y combina las etiquetas nuevas que indiques.

### Organizar y retomar lecturas

Abre el popup para consultar la lista y la bandeja completa para trabajar con más espacio. En la bandeja puedes:

- añadir una URL o pegar una lista de enlaces;
- añadir una nota personal a una URL en el mismo formulario;
- marcar una lectura como pendiente, leída o favorita;
- editar su título, fragmento, nota y etiquetas;
- filtrar por estado, periodo, intervalo de fechas, sitio o etiqueta;
- ordenar la lista y elegir una vista compacta o cómoda;
- abrir una lectura o recorrer las pendientes filtradas;
- gestionar varios resultados, imprimirlos o exportarlos;
- copiar el enlace de una lectura como URL o Markdown con su título, o copiar su nota o fragmento guardados.

El tema claro u oscuro y las preferencias de orden y filtros se conservan en este navegador.

### Atajos de teclado

En el popup y la bandeja completa, pulsa `?` para consultar la ayuda integrada. Los atajos principales son:

| Acción | Windows/Linux | macOS |
| --- | --- | --- |
| Guardar la página actual | `Ctrl+Mayús+Y` | `⌘+Mayús+Y` |
| Guardar la página desde el popup | `Ctrl+S` | `⌘S` |
| Enfocar la búsqueda | `/` o `Ctrl+F` | `/` o `⌘F` |
| Enfocar el campo para añadir una URL | `A` | `A` |
| Enfocar el campo para pegar una lista | `L` | `L` |
| Abrir el primer resultado visible | `Enter` | `Enter` |
| Abrir la siguiente lectura pendiente | `N` | `N` |
| Abrir la pendiente anterior | `Mayús+N` | `Mayús+N` |
| Enviar una lista pegada o guardar una edición | `Ctrl+Enter` | `⌘Enter` |
| Deshacer una eliminación | `Ctrl+Z` | `⌘Z` |

Los atajos que actúan sobre la página no interfieren mientras escribes en un campo de texto.

## Buscar y filtrar

La búsqueda admite texto normal y operadores. Puedes combinarlos: cada condición añadida estrecha los resultados. Las búsquedas de texto ignoran mayúsculas y acentos; usa comillas para valores con espacios.

| Ejemplo | Qué encuentra |
| --- | --- |
| `cambio climático` | Lecturas que contienen ambas palabras |
| `title:"cambio climático"` | Coincidencias en el título |
| `url:example.com` o `site:example.com` | Coincidencias en la dirección o el sitio |
| `note:investigar` | Coincidencias en las notas |
| `excerpt:energía` | Coincidencias en el fragmento guardado |
| `is:pending`, `is:read`, `is:favorite` | Pendientes, leídas o favoritas |
| `is:untagged` | Lecturas sin etiquetas |
| `has:note`, `has:excerpt`, `has:tags` | Lecturas con nota, fragmento o etiquetas |
| `tag:"ciencia ficción"` | Lecturas con esa etiqueta |
| `during:today`, `during:yesterday`, `during:week`, `during:month` | Lecturas de esos periodos locales |
| `during:15d` | Lecturas de los últimos 15 días; admite de 1 a 3650 días |
| `during:middle`, `during:quarter`, `during:older`, `during:older90` | Intervalos de antigüedad de 31–90, hasta 90, más de 30 o más de 90 días |
| `during:future` | Lecturas con fecha de guardado futura |
| `after:2026-01-01` o `before:2026-01-31` | Lecturas desde o hasta esa fecha, incluidos ambos días indicados |
| `-tag:historia` o `-"palabra excluida"` | Excluye la etiqueta o el texto indicados |

También puedes usar los filtros visibles de estado, fecha, etiqueta y sitio. Si tienes muchas etiquetas, aparece un campo para buscar entre ellas. La búsqueda de etiquetas ignora mayúsculas y acentos; la etiqueta activa permanece visible.

## Importar, exportar y hacer copias

Abre **Ajustes y copias de seguridad** desde la bandeja para descargar una copia completa o importar archivos. La extensión permite exportar JSON, Markdown, CSV, TSV, una lista de URL o marcadores HTML. Desde la bandeja completa también puedes exportar los resultados filtrados, copiarlos como lista de enlaces Markdown o reunir sus fragmentos y notas personales con título y fuente. Las notas copiadas usan un formato que se puede pegar de nuevo en la bandeja.

Se pueden importar archivos JSON, CSV, TSV, texto tabulado (`.txt`), Markdown, marcadores HTML, listas de URL y accesos directos web `.url` de Windows o `.webloc` de macOS. Las citas Markdown copiadas desde los resultados filtrados se pueden pegar de nuevo; la extensión conserva el fragmento, título y enlace de origen. CSV y TSV sirven para trabajar con una hoja de cálculo; la lista de URL ofrece un formato sencillo de texto.

La importación muestra una vista previa antes de guardar. Puedes seleccionar o arrastrar hasta **50 archivos**, con un máximo conjunto de **12 MB**. Las lecturas nuevas se añaden a la bandeja y los duplicados se omiten; importar no reemplaza ni borra las lecturas existentes. La vista previa muestra los recuentos por archivo, indica cuántas lecturas nuevas incluyen notas y avisa de las URL omitidas o inválidas.

Para trasladar la bandeja a otro navegador o dispositivo, exporta una copia y llévala allí de forma segura. Luego instala la extensión en el otro navegador e importa el archivo.

## Privacidad y permisos

La bandeja se conserva con el almacenamiento local del navegador. La extensión no necesita cuenta ni servidor. Las copias exportadas pueden contener enlaces, fragmentos y notas personales; guárdalas en un lugar privado.

El manifiesto solicita estos permisos:

- **`activeTab`:** leer la dirección y el título de la pestaña activa tras una acción del usuario, como abrir el popup o usar el atajo.
- **`storage`:** guardar lecturas y preferencias localmente en el perfil del navegador.
- **`contextMenus`:** añadir acciones para guardar una página o una selección desde el menú contextual.
- **`clipboardWrite`:** copiar URL cuando usas las acciones de copia.

Solo se aceptan direcciones web `http` y `https`. Las páginas internas del navegador y otros tipos de URL no se guardan.

## Desarrollo

El proyecto utiliza **JavaScript**, **HTML** y **CSS**, con **Chrome Extensions API y Manifest V3**. No tiene una cadena de compilación. `package.ps1` crea el ZIP de distribución.

Archivos principales:

- `manifest.json`: versión, permisos y puntos de entrada de la extensión.
- `background.js`: acciones contextuales, almacenamiento y operaciones entre ventanas.
- `popup.html`, `popup.css` y `popup.js`: popup y lógica compartida con la bandeja completa.
- `inbox.html` e `inbox.css`: estructura y estilos de la bandeja en pestaña.
- `options.html`, `options.css` y `options.js`: ajustes, importación y exportación.
- `export-utils.js`: funciones para leer y generar formatos de intercambio.

## Estado del proyecto

La versión actual es `1.0.183`. El código fuente y el paquete ZIP permiten instalar la extensión localmente en navegadores Chromium compatibles.

### Hecho

- Guardado de páginas y selecciones desde el popup, el atajo de teclado y el menú contextual.
- Bandeja local con estados pendiente/leída, favoritos, etiquetas, fragmentos y notas; edición, búsqueda avanzada, filtros, orden, acciones en lote y deshacer eliminaciones.
- Añadido manual de URL y pegado de listas, con vista previa y soporte para notas, enlaces Markdown y citas copiadas desde la propia bandeja.
- Copia de seguridad e importación/exportación en JSON, Markdown, CSV, TSV, listas URL y marcadores HTML; también admite `.url` y `.webloc`.
- Ajustes de tema y vista, indicador de almacenamiento y empaquetado mediante `package.ps1`.
- README con instrucciones de instalación, uso, permisos y formatos.

### Pendiente para validar y distribuir

- Hacer una pasada manual de aceptación en Chrome y Edge: instalar, guardar páginas y selecciones, editar, buscar, importar/exportar y comprobar la persistencia tras reiniciar el navegador.
- Incorporar una suite automatizada de pruebas. El repositorio todavía no contiene pruebas automatizadas ni integración continua.
- Si se quiere publicar en una tienda, preparar y completar por separado el proceso de publicación, incluidos los materiales y metadatos de la ficha.

### Fuera del alcance actual

- Cuentas, servidor propio y sincronización automática entre dispositivos. Para transferir datos se usan las copias de seguridad.
- Descarga o extracción automática del contenido completo de los artículos. La extensión guarda los datos indicados y la página original puede seguir necesitando conexión a Internet.

Estos puntos pendientes no impiden cargar la extensión localmente desde `chrome://extensions` o `edge://extensions`.
