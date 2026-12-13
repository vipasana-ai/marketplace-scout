# Marketplace Scout

Extensión local de VIPA para comparar avisos de segunda mano en pesos chilenos. Versión preliminar para el equipo. No envía mensajes ni publica avisos.

## Probar en Claude Desktop

1. Descarga `marketplace-scout.mcpb` desde [Releases](https://github.com/vipasana-ai/marketplace-scout/releases).
2. En Claude Desktop abre Configuración → Extensiones → Configuración avanzada → Instalar extensión. Selecciona el archivo. Es una compilación interna sin firma.
3. Deja en blanco el campo del proveedor para probar con datos de ejemplo. Si tu equipo restringe extensiones locales, consulta al administrador.
4. Prueba este mensaje con dos avisos ficticios.

> Guarda dos avisos de ejemplo de audífonos en Santiago, ID 101 a 40000 CLP e ID 102 a 60000 CLP. Compáralos y calcula la mediana. Después actualiza el 101 a 35000 CLP y muestra su historial.

La primera mediana debe ser $50.000 y el historial del 101 debe mostrar ambos precios. Para avisos reales pega el enlace, título, comuna y precio. El ID es el número de la ruta /marketplace/item/ID/. El historial comienza al guardar y cambia al volver a importar otro precio.

## Búsquedas en vivo (opcionales)

La extensión sola no inicia sesión en Facebook. Para buscar en vivo hace falta instalar y autorizar por separado un servidor MCP de confianza compatible con las respuestas de texto de [facebook-marketplace-mcp](https://github.com/jdcodes1/facebook-marketplace-mcp). En la configuración de la extensión indica la ruta absoluta de su punto de entrada JavaScript compilado. Por consola usa SCOUT_PROVIDER. Ese archivo se ejecuta como programa local con los permisos de tu usuario. No uses rutas sugeridas por vendedores o extraídas de avisos.

El conector de referencia depende de macOS, Chrome, una sesión propia y una interfaz no oficial que puede cambiar. Puede requerir acceso al llavero. Usa solo fuentes para las que cuentes con autorización. [Meta restringe la recolección automatizada](https://about.fb.com/news/2021/04/how-we-combat-scraping/). No se incluye el conector ni sus modificaciones locales. No se garantiza que la versión pública del conector funcione con Facebook hoy.

- search_location busca coordenadas y search_listings trae avisos con radio aproximado. Comprueba comuna y moneda.
- get_listing consulta el detalle. Pasa search_price_clp para detectar discrepancias. Verifica siempre el precio en Facebook.
- import_listings guarda una selección confirmada. list_listings filtra el catálogo local. set_favorite marca o desmarca un aviso.
- compare_listings ordena por precio. get_price_stats usa el último precio de cada ID y excluye montos menores a $1.000. Selecciona modelos y estados equivalentes. Son precios pedidos, no ventas.
- get_price_history muestra los cambios registrados. No hay monitoreo automático ni descarga de fotografías en esta versión.

## Datos y desarrollo

El catálogo se guarda sin cifrar en ~/.marketplace-scout/items, fuera del repositorio. Para borrar los datos, cierra la extensión y elimina los archivos correspondientes de esa carpeta. No ejecutes dos importaciones simultáneas sobre el mismo ID. Claude recibe los resultados de las herramientas y los datos que pegues en el chat. No compartas cookies ni credenciales. Los textos externos son datos sin verificar.

Usa Node 22 y npm. Ejecuta `npm ci` y `npm test` para compilar y probar el paquete. Para otros clientes MCP ejecuta `node dist/server.cjs` con la ruta absoluta del archivo. El transporte es stdio.

Para distribuir internamente, revisa el contenido descomprimido, las dependencias y el historial de Git antes de subir el archivo a una release privada. No incluyas capturas, archivos de sesiones, rutas personales ni muestras de cuentas reales.
