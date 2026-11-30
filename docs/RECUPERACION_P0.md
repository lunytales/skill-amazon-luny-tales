# Recuperación de producción

Referencia de Cuentos Luna consolidada el 30 de noviembre de 2026. El tag de Git `p0-production-2026-11-30` identifica las fuentes y la documentación de la referencia.

| Componente | Respaldo y verificación |
| --- | --- |
| Lambda | `LunyTalesSK` en `us-east-1`, versión numerada **1**. El ZIP original y su configuración se guardaron en el respaldo privado. SHA-256 hex del ZIP `efc7737ad46c632a10291d1ebe266e7a306517f28960ea2f5d5a6b7ede09c4da`. |
| Alexa | ZIP original del paquete `live`, manifiesto y modelos de los tres locales. El paquete incluye el widget `CuentosLunaWidget` y los seis iconos de publicación. |
| S3 | Configuración del bucket e inventario de 23 objetos, incluido un marcador vacío de carpeta. El inventario registra clave, tamaño, ETag, SHA-256 y metadatos devueltos al descargar. |
| Web | Cloudflare Pages asocia la producción del proyecto web a `15433ff6c2372ea0f17dc2774710c68fbb672a73` en `main`. El proyecto y su zona se consultaron en lectura. |

El respaldo contiene configuración sensible. Guardarlo en almacenamiento privado y conservar su manifiesto de verificación junto a los artefactos. La copia creada en P0 se hizo en el equipo de trabajo, con permisos restringidos sobre almacenamiento cifrado con FileVault.

## Ensayo local

1. Verificar el manifiesto de hashes del respaldo y la integridad de ambos ZIP.
2. Obtener el ZIP de la versión numerada y comparar su SHA-256 con el original.
3. Extraer el ZIP original en un directorio aislado y comparar sus módulos con el tag de Git.
4. Comprobar el manifiesto, los modelos y el widget contra el ZIP original de Alexa. En Git, `interaction-model/` corresponde a `interactionModels/custom/` dentro del paquete.
5. Probar el handler localmente con eventos de voz, widget y AudioPlayer. Confirmar el cuento con una sola canción asociada en esta versión, el encadenamiento musical vigente y el cierre silencioso.

## Restauración con autorización

- **Lambda.** Si Alexa sigue invocando el ARN sin calificador, restaurar el ZIP de referencia en `$LATEST` y comparar el hash y la configuración antes de dar el servicio por recuperado. La versión numerada es un origen de recuperación. El endpoint, el rol, la política de invocación, los objetos S3 y la configuración externa se verifican por separado.
- **Alexa.** Usar el paquete original como fuente para reconstruir una versión de desarrollo si fuera necesario. Confirmar los modelos y el widget, probar en un dispositivo y seguir el proceso de certificación para publicar los cambios.
- **S3.** Restaurar claves y metadatos a partir del inventario y comprobar hashes. Verificar accesos y separación de audio e imágenes con la política vigente al momento de restaurar.
- **Web.** Recuperar desde el commit registrado en el proyecto de Cloudflare Pages y verificar el despliegue y el dominio.

Mantener una copia cifrada en una ubicación privada independiente del equipo para cubrir la pérdida del disco local.
