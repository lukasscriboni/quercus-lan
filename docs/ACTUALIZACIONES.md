# Actualizaciones del servidor principal

Compatible con Quercus 1.1.0 para Windows x64, PostgreSQL local en 55432 y servidor en 3210. Requiere la instalación principal existente con el acceso directo que invoca Abrir-Quercus.cmd. No usar sobre una instalación autónoma antigua, de prueba o en una PC cliente.

## PC nueva

Descargá Quercus-Setup.exe de la última publicación de GitHub. Ejecutalo con el usuario de Windows que va a usar Quercus. Guardá la clave de admin que aparece en la consola antes de presionar una tecla. La instalación incluye PostgreSQL, una base vacía y las actualizaciones activadas. El permiso de administrador se solicita para habilitar el acceso desde la red privada local.

## Activación única para instalaciones anteriores 1.1.0

1. Con la caja cerrada, hacé una copia de seguridad externa y cerrá Quercus.
2. Descargá Activar-Quercus.zip desde la publicación oficial de lukasscriboni/quercus-lan, extraelo en una carpeta aparte y ejecutá Activar-actualizaciones.cmd con el usuario de la instalación.
3. Abrí Quercus normalmente. El primer inicio descarga en segundo plano. Revisá el registro en %LOCALAPPDATA%\Programs\Quercus\updates\update.log y volvé a abrir la aplicación una vez que esté lista.
4. Desde la primera versión nueva usá Alt → Quercus → Buscar actualizaciones o Ctrl+Shift+U. La búsqueda se repite cada hora mientras la aplicación está abierta. Los puestos web deben recargar tras el reinicio del servidor.

## Publicación y pruebas

Cada cambio en main inicia la compilación de Windows. El flujo crea una versión quercus-N con el número de ejecución. El cliente confía en GitHub y en quienes pueden publicar en el repositorio. Verifica el SHA-256 informado por GitHub, sin firma independiente. Protegé main y los permisos de publicación. Nunca agregues archivos .env, respaldos ni datos reales al paquete.

Antes de habilitarlo en el negocio, probá en una instalación descartable 1.1.0 con datos ficticios. Verificá apertura sin internet, descarga, reinicio con caja abierta, instalación con caja cerrada, acceso LAN, impresión y restauración del respaldo en otra base. Simulá un error de inicio y comprobá que vuelve la aplicación anterior.

## Base y recuperación

Se requiere el esquema hasta 20261124120000_product_planning_controls inclusive. La comprobación de ProductAlternateSupplier es indicativa. Las migraciones nuevas deben ser transaccionales y compatibles con la versión anterior. Tras revisarlas, agregá sus nombres a scripts/compatible-migrations.json. El empaquetado falla si falta la revisión. No edites migraciones publicadas. La tabla quercus_updates registra las aplicadas en este canal.

Antes de actualizar se genera un respaldo en %LOCALAPPDATA%\Quercus\backups y se verifica su índice con pg_restore. Si falla una migración se revierte la transacción. Si falla el arranque se conserva la versión anterior del programa y los cambios de esquema ya confirmados. No se restaura automáticamente una base encima de ventas nuevas. Revisá periódicamente el espacio para respaldos.

Para suspender el canal con Quercus cerrado, guardá una copia de Abrir-Quercus.cmd y restaurá Abrir-Quercus.original.cmd con el nombre Abrir-Quercus.cmd en %LOCALAPPDATA%\Programs\Quercus. Esto vuelve al ejecutable original. El lanzador update.cjs de la raíz se renueva repitiendo la activación.
