# Decisiones de producto y hoja de ruta

Decisiones aprobadas el 30 de noviembre de 2026. El comportamiento consolidado en P0 se describe en [documentación técnica](../DOCUMENTACION.md).

## Comportamiento objetivo

- **Cuento.** Elegir un cuento aleatorio del catálogo activo. Después, elegir y reproducir una sola canción aleatoria del catálogo musical activo. La elección musical es independiente del cuento. Terminar en silencio.
- **Música.** Barajar la playlist activa y reproducirla completa, con cada pista una sola vez por sesión y sin límite de aproximadamente 20 minutos. Terminar en silencio.
- **Cierre permanente.** La terminación normal es silenciosa. Conservar el acceso por voz, el widget y la presentación visual en dispositivos compatibles.

## Publicación

1. Joel puede entregar un MP3 en la ubicación de publicación del bucket.
2. Joel puede delegar a Codex la preparación del archivo, la carga y la comprobación de su incorporación.
3. Ambas modalidades usan el mismo flujo de validación e indexación. Un archivo válido queda disponible para selección aleatoria por la skill. La publicación funciona aunque Codex esté desconectado.

El contrato debe permitir publicar con un solo archivo, sin editar el código, el manifiesto o asociaciones entre pistas. El diseño de P2 definirá cómo llevar los metadatos en el MP3 o derivarlos de su ubicación de manera inequívoca. Las entradas requieren IDs estables, revisiones identificables, validación y una ruta de recuperación.

## Orden de ejecución

| Fase | Alcance |
| --- | --- |
| P0 | Consolidar en Git lo publicado, respaldar recursos y configuración y probar la recuperación. |
| P1 | Probar entrega temporal, proteger los MP3 y observar fallos de reproducción. Las firmas de S3 se evaluarán primero. CloudFront con OAC y URLs firmadas sigue como alternativa. |
| P2 | Incorporar MP3 válidos mediante un catálogo independiente de la skill. Evaluar un manifiesto privado generado por eventos de S3 y aplicar el comportamiento objetivo. |

El diseño conserva Lambda de Alexa en `us-east-1` y S3 en `us-east-2`. Una eventual indexadora en Ohio es independiente. Cualquier cambio de región requiere justificación y validación específicas.

Diseñar con mínimo privilegio, costos bajos e infraestructura como código proporcional. Mantener separadas las responsabilidades de publicación, selección y reproducción. La arquitectura podrá admitir nuevas reglas de selección cuando exista necesidad de producto.

El [plan de catálogo y rotación](../PLAN_FUTURO_CATALOGO_DINAMICO_Y_ROTACION.md) se conserva como registro histórico. La automatización se prioriza con el tamaño actual del catálogo.
