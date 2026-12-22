# Requisitos — DRAXEN MARKET

## Producto
Sitio responsive en español latinoamericano para Albion Online, servidor exclusivo Américas (West), con identidad visual negra/roja, botones activos, navegación independiente y breadcrumbs. Portada minimalista DRAXEN + CONTINUAR; menú con Mercado, Oportunidades, Refinamiento, Crafteo, Comida y pociones, Transporte, Rutas y DRAXEN AI. Usar el logo original de DRAXEN suministrado por el usuario, sin inventarlo ni alterarlo.

## Datos y búsqueda
- Catálogo completo del dump `ao-data/ao-bin-dumps`, nombres ES-ES, IDs reales y búsqueda tolerante a tildes, mayúsculas, términos parciales y orden de palabras; sugerencias e imágenes del render oficial.
- Categorías de mercado solicitadas, tiers y solo encantamientos presentes en el dump. Calidad normal por defecto; selector 1–5.
- Precios solo vía `west.albion-online-data.com`, ciudades y localidades pedidas, Black Market solo como destino de venta. `sell_price_min` es compra inmediata y `buy_price_max` venta inmediata. Cero significa sin dato; marcar cotizaciones de más de 24 h y distinguir hora de actualización de cada lado.
- Respetar los límites de solicitudes del API; agrupar consultas cuando proceda.

## Módulos
- Oportunidades: mostrar solo mejoras .0→.1/.2/.3 disponibles en recetas verificables, materiales reales y estado Premium. No calcular ganancia neta sin tarifas de juego verificadas.
- Refinamiento, Crafteo, Comida/Pociones: receta y conteos solo desde datos fuente, controles de cantidad/ciudad/foco; presentar coste de insumos cuando haya precios. No inventar devolución, bonos de ciudad o tasas.
- Transporte: objeto/cantidad/origen/destino, precios West y peligros solo si la ruta del mapa se pudo calcular. No inventar tarifas logísticas ni netos.
- Rutas: `cluster/world.json`, posiciones y conexiones del dump; alternativas segura/corta y advertencia por zonas letales. Indicar la naturaleza relativa de las distancias si no son tiempos oficiales.
- DRAXEN AI: módulo independiente. En esta fase responde consultas de precio por búsqueda determinista y fuentes reales; no llamar modelos de IA ni servicios de pago sin autorización.

## Límites de la primera entrega
El dump es externo y su descarga puede fallar; en ese caso, la UI debe mostrar error/alternativa de reintento y no fingir cobertura. Los datos de recetas no bastan por sí solos para aplicar impuestos, devolución, bonos de ciudad, foco efectivo o tarifas; esos cálculos quedan marcados como no disponibles hasta contar con valores/fórmulas verificadas. La primera entrega no se publica automáticamente.

## No solicitado
No agregar comparador independiente, cobertura ni ajustes innecesarios. No usar precios/datos de otros servidores. No agregar costos externos ni publicar sin autorización.
