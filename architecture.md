# Arquitectura — DRAXEN MARKET

## Plataforma
Aplicación Node.js 22 sin dependencias externas: servidor HTTP (`server.js`) y cliente JavaScript nativo servido desde `public/`. Se usa un backend ligero para consultar fuentes públicas, cachear respuestas y evitar depender de CORS en el navegador. El proyecto escucha en el puerto `PORT` (3000 por defecto), sin base de datos ni credenciales propias.

## Fuentes de datos
- Catálogo, nombres españoles, clasificación y recetas: `ao-data/ao-bin-dumps` (`formatted/items.json`, `items.json`). Carga perezosa en el servidor, caché en memoria y fallos visibles.
- Mapa y conexiones: `ao-data/ao-bin-dumps/cluster/world.json`. Las aristas se forman a partir de los IDs de salida/conexión del dump; no se inventan enlaces.
- Precios: Albion Online Data Project, endpoint del servidor West. Una llamada agrupada consulta ubicaciones y calidad seleccionadas. Caché corta y límite global del proxy para respetar cuotas.
- Iconos de objetos: servicio de render oficial de Albion Online con el identificador del objeto.

## Diseño
Alternativas iniciales: Interfaz de tablero táctico (0.08), catálogo editorial oscuro (0.06), consola compacta de datos (0.05). Se elige **tablero táctico minimalista** por corresponder al menú de juego pedido.

- **Movimiento:** interfaz de equipo táctico inspirada en menús de videojuegos, sin reproducir marcas ajenas.
- **Principios:** datos primero; jerarquía clara; controles táctiles; transparencia sobre cobertura y frescura.
- **Color:** negro `#000000`, panel `#141414`, rojo de identidad `#E3343A`, texto blanco y gris `#9AA0A6`. Verde se reserva a ganancias confirmadas. Azul solo para identificar zonas azules en el mapa, como se pide expresamente.
- **Estructura:** navegación lateral/menú que se adapta a móvil y un área de trabajo por sección, con breadcrumbs y controles del módulo.
- **Motivos:** líneas de división de alto contraste y marcador rojo discreto para sección activa. Se usa el PNG original del gremio entregado por el usuario en portada y navegación.
- **Interacción:** botones y formularios ejecutan acciones reales; búsquedas con sugerencias, estados de carga, vacío y error.
- **Animación:** transiciones breves y reducidas; sin brillos ni efectos parallax.
- **Tipografía:** sistema sans serif del dispositivo; títulos compactos y etiquetas legibles.
- **Esencia:** herramienta de mercado y logística West para DRAXEN; precisa, táctica y directa.
- **Voz:** rótulos cortos y español latinoamericano. Ejemplos: “Precios de West”; “Sin datos recientes para esta ubicación”.
- **Logotipo:** se utiliza el archivo oficial `public/assets/draxen-guild-logo.png` entregado por el usuario; no se crea ni altera un emblema.

## API HTTP
`/api/health`, `/api/catalog`, `/api/catalog/recipe`, `/api/prices` y `/api/world`. Validación de parámetros, límite de URL y tamaño de respuesta, caché en memoria y errores legibles. Las rutas de interfaz se enumeran en `public/manus-routes.json`.

## Cálculos
Recetas y materiales se toman de `craftingrequirements`/`enchantments` del dump. La interfaz puede sumar los precios consultados de materiales y mostrar el coste de insumos; no muestra ganancia neta, impuesto, tarifa de estación, foco aplicado ni devolución hasta que la fórmula pertinente pueda verificarse. Transporte muestra precios y diferencia bruta antes de costes no disponibles. La sección DRAXEN AI opera como asistente determinista de consultas de precios; no invoca un LLM ni consume presupuesto de IA.
