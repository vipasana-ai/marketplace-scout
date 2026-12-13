# Marketplace Scout

Extensión de VIPA para buscar automáticamente avisos públicos de Facebook Marketplace en Santiago de Chile, comparar precios en CLP y guardar favoritos. Versión preliminar para pruebas internas.

## Instalación

1. Instala Google Chrome si aún no lo tienes. Descarga [Marketplace Scout 0.3.0](https://github.com/vipasana-ai/marketplace-scout/releases/download/v0.3.0/marketplace-scout.mcpb).
2. En Claude Desktop abre Configuración → Extensiones → Configuración avanzada → Instalar extensión y selecciona el archivo. Esta extensión interna está sin firmar.
3. Prueba «Usa Marketplace Scout para buscar DDJ 400 en Santiago hasta $300.000. Compara las opciones y revisa el precio de la primera en su ficha».

El instalador incluye el controlador de Chrome. No requiere otro MCP, una clave de API ni una sesión de Facebook.

## Alcance de la búsqueda

Scout abre Chrome en segundo plano con un perfil temporal y lee los datos estructurados que Facebook entrega en la primera página pública. La búsqueda se centra en Santiago y puede devolver otras localidades o modelos. Puedes pedir una comuna exacta y límites de precio. Los filtros locales se aplican a los resultados disponibles en esa página. No hay filtro por radio ni cobertura exhaustiva. Los precios se interpretan como pesos chilenos. Verifica la moneda y el estado antes de comprar.

La integración es independiente y no oficial. Facebook puede cambiar el formato, limitar solicitudes o pedir inicio de sesión. En esos casos Scout avisa y permite pegar avisos manualmente. Utiliza la automatización solo donde tengas autorización. [Condiciones de Meta sobre recopilación automatizada](https://about.fb.com/news/2021/04/how-we-combat-scraping/).

## Herramientas

- `search_listings` busca automáticamente. `search_results` recupera el conjunto temporal durante 15 minutos. `refresh_listing` abre la ficha pública y compara el precio del ID solicitado con el de la búsqueda. Los avisos son contenido externo sin verificar.
- `get_listing` recupera una ficha local o temporal. `compare_listings` ordena por precio y `get_price_stats` calcula estadísticas por ID sin precios inferiores a $1.000. Selecciona modelos equivalentes. Son precios pedidos, no ventas.
- `import_listings` guarda los avisos que elijas. `list_listings` filtra el catálogo. `set_favorite` marca o desmarca un aviso. `get_price_history` muestra cambios desde la primera importación. Actualizar una ficha pública no guarda el precio automáticamente.
- `manual_search` conserva la alternativa de la versión 0.2. Abre el enlace local en el mismo computador, pega hasta 50 avisos de Facebook, revisa los campos y pulsa **Compartir con Claude**. Vuelve al chat y pide la comparación.

## Privacidad

Facebook recibe las solicitudes de búsqueda y detalle. Scout no usa tu perfil habitual de Chrome ni lee el llavero. Claude recibe los resultados de sus herramientas, que pueden incluir texto publicado por vendedores. Las búsquedas permanecen en memoria durante 15 minutos o hasta cerrar el proceso. El historial de chat depende de Claude.

La alternativa manual usa un enlace privado temporal en 127.0.0.1. No lo compartas. La página procesa el pegado localmente y envía el ID, título, comuna y precio tras confirmar.

Los avisos que elijas guardar se conservan sin cifrar en ~/.marketplace-scout/items. Para eliminar datos, cierra la extensión y borra los archivos correspondientes. Evita importaciones simultáneas sobre el mismo ID.

## Desarrollo

Usa Node 22 y npm. Ejecuta `npm ci` y `npm test`. Con Chrome instalado, `SCOUT_TEST_CHROME=1 npm test` incluye el flujo manual con datos ficticios. Añadir `SCOUT_TEST_LIVE=1` ejecuta una búsqueda real y una consulta de detalle desde el paquete extraído. El build genera marketplace-scout.mcpb y dist/server.cjs. Para otros clientes MCP usa Node con la ruta absoluta del segundo archivo por stdio y las dependencias instaladas.

Antes de distribuir revisa el historial y el paquete descomprimido. No incluyas sesiones, capturas ni avisos reales.
