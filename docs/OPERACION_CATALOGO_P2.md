# Operación editorial de P2

Las carpetas estacionales de Development se describen en [Operación P3](OPERACION_TEMPORADAS_P3.md). Las claves planas de P2 siguen siendo compatibles durante la transición.

Google Drive es la fuente editorial. El proyecto Luma conserva los guiones, editables, másteres y exportaciones aprobadas. En Drive se verificó la carpeta de editables y el guion de «Un regalo de otro mundo». El registro editorial de cada entrega debe identificar la revisión del archivo de Drive, el título, el entorno, la clave S3 y el SHA-256 del MP3 aprobado. Se puede descargar o transferir desde Drive con los permisos del proyecto. El procedimiento funciona con cualquier carpeta local de trabajo.

GitHub mantiene el código, CloudFormation y estos procedimientos. Para reproducir lo publicado, la fuente del audio y sus metadatos efectivos es la versión aceptada en el catálogo S3 del entorno. Los respaldos técnicos tienen su propio [procedimiento de recuperación](RECUPERACION.md).

## Entornos

| Entorno | Bucket y región | Lambda de Alexa en `us-east-1` | Publicación |
| --- | --- | --- | --- |
| Live | `luny-tales-live-catalog-089534984729`, `us-east-2` | `LunyTalesSK` | Rol `LunyTalesLivePublisher` o identidad autorizada de publicación |
| Development | `luny-p1-audio-lab-audiobucket-5droyjzzerw4`, `us-east-2` | `LunyTalesSK-P1` | Rol OIDC `LunyTalesP2Publication` del laboratorio o identidad autorizada de publicación |

Elegir el entorno antes de operar. Usar credenciales temporales del proyecto y comprobar cuenta y rol con STS. El bucket legado `luma-tales-audio` sirve las imágenes y conserva el inventario histórico. La publicación editorial va al bucket del entorno elegido.

## Publicar, reemplazar y retirar

1. **Publicar.** Subir el MP3 aprobado a `publicacion/cuentos/` o `publicacion/musica/`, con nombre legible y `Content-Type: audio/mpeg`. El indexador valida tamaño, formato, duración y duplicados. Revisar que el puntero y el manifiesto activo registren la clave como `activo`, con la versión S3 y el SHA-256 de la carga. Una sola carga activa el flujo y la visibilidad en Alexa.
2. **Reemplazar.** Subir el archivo corregido a la **misma clave**. Se conservan el ID lógico y las versiones previas. Un reemplazo rechazado conserva el último audio válido si sigue disponible. Una nueva clave crea una entrada distinta y el indexador comprueba duplicados de contenido.
3. **Retirar.** En Development, usar `LunyTalesP2Publication` desde el flujo OIDC autorizado o una identidad de Development con permisos equivalentes. En Live, la baja corresponde a un operador autorizado para `s3:DeleteObject` sobre esa clave. El rol `LunyTalesLivePublisher` se limita a alta, reemplazo y verificación. Ejecutar la baja **sin especificar `VersionId`**. Eso crea un marcador de borrado. Verificar `observado.estado: retirado` y `activo: null` en el manifiesto. Se conserva el audio de las revisiones que puedan usar sesiones en curso. Para republicar, cargar otra vez el archivo aprobado en la misma clave.

Se puede trabajar desde la consola S3, un cliente con permisos temporales o con ayuda de Codex. Con AWS CLI, seleccionar el perfil autorizado y asignar `AUDIO_BUCKET` y `KEY` según la tabla y la operación. `MP3` es el archivo aprobado descargado de Drive en el equipo desde el que se opera.

```sh
# Alta. Se protege contra la sustitución accidental de una clave existente.
aws s3api put-object --region us-east-2 --bucket "$AUDIO_BUCKET" --key "$KEY" \
  --body "$MP3" --content-type audio/mpeg --if-none-match '*'

# Reemplazo deliberado. Se obtiene un VersionId nuevo.
aws s3api put-object --region us-east-2 --bucket "$AUDIO_BUCKET" --key "$KEY" \
  --body "$MP3" --content-type audio/mpeg

# Baja lógica. Reservar DeleteObjectVersion para el procedimiento de purga.
aws s3api delete-object --region us-east-2 --bucket "$AUDIO_BUCKET" --key "$KEY"
```

Para verificar, leer `catalogo/v1/actual.json` y el objeto `catalogo/v1/revisiones/<revision>.json` que señala el puntero. Si la entrada tarda, consultar la cola y el grupo de logs del indexador del entorno. Un MP3 inválido se informa en `observado.motivo`. Si hay una falla temporal, resolver la causa y reprocesar la DLQ con una identidad autorizada para la cola correspondiente.

## Diagnóstico y retención

- Development dispone de `infra/p2/probe-audio.mjs` para verificar una clave, un ID o una revisión específica, y de `infra/p2/reconcile.mjs` para solicitar conciliación paginada. Estos comandos tienen protecciones de destino de laboratorio. Para Live, verificar las rutas normales mediante SMAPI en etapa Live y contrastar el resultado con su grupo de CloudWatch.
- El catálogo conserva revisiones publicadas y las versiones MP3 a las que apuntan. Los tokens de una sesión fijan una revisión. Las cargas multiparte incompletas se cancelan a los siete días. El inventario de Development distingue candidatos huérfanos con antigüedad mínima de siete días y audios sin referencia detrás de un marcador con al menos 30 días. Una purga requiere comprobar todos los punteros retenidos, las sesiones, los respaldos y la ausencia de escritores concurrentes. Se elimina por clave y versión exactas y se verifica el catálogo al terminar.
- La Lambda reusa revisiones inmutables y verifica el puntero para sesiones nuevas. En frío, cuando falla esa lectura, revisa hasta seis versiones del puntero y usa la primera válida. En una sesión ya iniciada conserva la revisión fijada. Si el puntero requiere reparación, validar primero un manifiesto y sus audios, ejecutar una escritura condicional por ETag en una ventana sin escritores y reconciliar S3, catálogo y DLQ. [Contrato de P2](CONTRATO_CATALOGO_P2.md) · [Recuperación](RECUPERACION.md)
