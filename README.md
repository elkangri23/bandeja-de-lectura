# Bandeja de lectura

## De qué va

Una extensión de navegador para guardar la página actual o el texto seleccionado en una bandeja local de lecturas pendientes. Después permite revisar los elementos guardados, abrirlos y marcarlos como completados.

Es una aplicación pequeña para aprender las reglas y límites del navegador, no un servicio de lectura sincronizado.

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

## Cómo la desarrollaríamos

1. **Esqueleto instalable.** Crear el manifiesto y una ventana popup que se abra correctamente.
2. **Guardar página.** Leer URL y título de la pestaña activa con los permisos mínimos necesarios.
3. **Guardar selección.** Añadir comunicación con un script de contenido para extraer texto seleccionado, con límites de longitud.
4. **Bandeja local.** Persistir, listar, completar y eliminar lecturas.
5. **Usabilidad.** Añadir búsqueda o filtros sencillos, estados vacíos y tratamiento de páginas inaccesibles.
6. **Compatibilidad y empaquetado.** Probar carga local en navegadores objetivo y documentar diferencias de APIs si las hay.

## Alcance inicial

- Popup con acción para guardar la pestaña actual.
- Acción contextual o botón para guardar una selección.
- Lista de lecturas pendientes, estado leído y eliminación.
- Persistencia local y permisos explicados.

## Tecnologías candidatas

TypeScript y WebExtensions API con Manifest V3. Vite o una herramienta similar puede ayudar a compilar, siempre que no esconda el funcionamiento de los componentes.

## Terminado cuando

Se puede guardar una página y una selección, cerrar el navegador y recuperar la bandeja al volver a abrirlo. Las acciones principales funcionan sin cuenta y el manifiesto solo solicita permisos justificados.

## Fuera del primer prototipo

Sincronización entre dispositivos, servidor, cuentas, extracción automática de artículos y funciones de IA. Mantener el proyecto pequeño ayuda a centrarnos en el modelo de extensión.
