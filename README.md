# DRAXEN MARKET

Plataforma web responsive en español para Albion Online, fijada al servidor Américas (West). No requiere credenciales propias, base de datos ni paquetes de terceros. El logo original de DRAXEN fue proporcionado por el usuario y se muestra en la portada y navegación; archivo: `public/assets/draxen-guild-logo.png`.

## Ejecutar

Requiere Node.js 22 o posterior. Desde la carpeta raíz:

```bash
pnpm start
```

El servidor escucha en `0.0.0.0` y usa `PORT` (valor por defecto `3000`). Para desarrollo con reinicio al guardar, `pnpm dev`. Pruebas: `pnpm test`.

La primera búsqueda de objetos descarga `formatted/items.json` e `items.json` desde `ao-data/ao-bin-dumps`; la sección Rutas descarga `cluster/world.json`. La carga es perezosa y se conserva en memoria durante un tiempo limitado. Se requiere acceso saliente a GitHub raw, a `west.albion-online-data.com` y a `render.albiononline.com`. Si una fuente falla, el sitio muestra el error; no sustituye datos inventados.

## Publicar en Render

Crear un servicio tipo **Web Service** desde el repositorio del proyecto. Configuración recomendada: runtime Node, Build Command `pnpm install`, Start Command `pnpm start`. No hay compilación frontend. Render debe proveer `PORT`; no se requiere otra variable. El proceso lee `PORT` en tiempo de ejecución y escucha en `0.0.0.0`. La caché de datos vive en memoria y se vuelve a cargar después de reiniciar; no hay datos de usuarios persistidos. Antes de hacerlo público, revisar cuotas del API, políticas vigentes de Render y visibilidad deseada.

## APIs y fuentes

- Albion Online Data Project, solo West: `/api/v2/stats/prices/{IDs}.json?locations=…&qualities=…`. El servidor agrupa las 11 ubicaciones y conserva caché breve para reducir solicitudes. La API del juego tiene cuotas; el proxy añade un límite global conservador.
- `ao-data/ao-bin-dumps`: `formatted/items.json` para nombres traducidos; `items.json` para categorías, recetas y mejoras; `cluster/world.json` para coordenadas y conexiones.
- Servicio de iconos de Albion Online: `https://render.albiononline.com/v1/item/{ID}.png`.

El servidor transforma la fuente a `/api/catalog`, `/api/catalog/recipe`, `/api/prices`, `/api/world` y `/api/health`. No se envían secretos de servidor al navegador. No se configura LLM ni una API de pago.

## Interpretación de precios

` sell_price_min ` (sin espacios en el nombre del campo) corresponde a comprar de inmediato; `buy_price_max` a vender de inmediato. `0` equivale a no tener dato. El Mercado Negro se presenta solo como opción de venta. Cada tipo de precio conserva su fecha y se marca si supera 24 horas.

## Verificación y límites

### Comprobaciones ejecutadas en la vista previa

El 22 de diciembre de 2026 se probaron las rutas reales del servidor gestionado, no solo datos simulados. `pnpm test` aprobó 6/6 pruebas; `node --check` pasó para el servidor, el dominio y la aplicación. Las comprobaciones HTTP confirmaron `/api/health` en West; búsqueda «caballo» (30 objetos base); búsqueda parcial «armadura de m» (incluye Chaqueta de mercenario); la categoría de chaquetas sin filas duplicadas por encantamiento; familia T4 de cuero con .1–.4 y tiers T2/T3 sin encantamientos; receta T4 con 16 × T4_LEATHER; precios consultados con ID 4.3 y respuesta limitada a las 11 ubicaciones solicitadas; y el grafo real de 947 nodos/821 conexiones. De Martlock a Caerleon, la ruta corta toma 7 transiciones y cruza 4 zonas rojas; la alternativa segura toma 8 y cruza 3, por lo que se muestra advertencia de riesgo.

En la vista previa se repitió desde el navegador la búsqueda «armadura de m»: la interfaz mostró 556 coincidencias, incluyendo Chaqueta de mercenario. Se capturaron Inicio, Mercado y Rutas a 390 × 844 px tras el último cambio visual; no se observó desbordamiento horizontal ni texto estático cortado, aunque el mapa queda pequeño en móvil. Esto no sustituye una prueba en teléfono físico. El precio se vuelve a consultar desde la fuente y no se guarda ningún precio de prueba como valor actual.

La prueba visual de DRAXEN AI no se completó: la sesión de navegador no encontró el campo de chat tras intentar abrir el módulo. Por ello, no se afirma que la consulta de precios del chat funcione; el parser actualizado solo pasó las comprobaciones de sintaxis y la suite automatizada.

### Estado de aceptación

- **CUMPLE:** portada, navegación a ocho secciones independientes, buscadores propios, nombres e imágenes derivadas de IDs reales, búsqueda «caballo» y búsqueda parcial de armaduras, selección de tier/encantamiento solo cuando la fuente lo confirma, mercado West con calidad y las 11 ubicaciones solicitadas, indicadores de antigüedad/ausencia, receta T4 verificada, grafo del mundo desde `cluster/world.json`, selección de rutas Martlock–Caerleon y advertencias para zonas rojas. La respuesta de precios se filtra a la lista solicitada, aunque la API fuente devuelva otras ubicaciones.
- **NO CUMPLE:** subcategorías jerárquicas completas como «Armaduras > Pecho > Placas/Cuero/Tela»; cálculo neto completo de Oportunidades (tarifas y ganancia); cálculos completos de refinamiento, crafteo, comida y pociones (bonos, retorno, impuestos, foco efectivo y ganancia); costo/riesgo completo de Transporte; y una IA generativa. Esos módulos tienen buscadores y componentes de cálculo parcial, pero no deben presentarse como funciones terminadas. Tampoco se implementó una vista separada de Outlands/portales.
- **NO VERIFICADO:** despliegue en Render, prueba en un teléfono físico, consulta de precios en DRAXEN AI y disponibilidad futura de las fuentes/CDN. El proyecto no se publicó. El mapa usa posiciones del dump y tiene zoom por botones; no se afirma tiempo de viaje oficial ni se inventan conexiones.

No se fingen impuestos, devolución de recursos, bono de ciudad, retornos de foco, tarifa de transporte ni tarifas netas: necesitan datos y fórmulas vigentes que no están confirmados en esta entrega. Oportunidades expone materiales y cotizaciones, no una ganancia neta. Transporte puede mostrar diferencia bruta antes de costos.

## Rutas API

`GET /api/health` comprueba que el proceso está activo. `GET /api/catalog?q=…&category=…&page=…` busca nombres y categorías; `family=…` trae tiers de una misma familia. `GET /api/catalog/recipe?id=…&level=…` obtiene receta y materiales desde el dump. `GET /api/prices?ids=…&quality=1` consulta un grupo de IDs, únicamente en West. `GET /api/world` devuelve nodos y aristas validados desde el dump.
