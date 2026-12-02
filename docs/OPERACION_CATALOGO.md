# Operación editorial de Luny Tales

Google Drive es la fuente editorial. El proyecto Luma conserva los guiones, editables, másteres y exportaciones aprobadas. En Drive se verificó la carpeta de editables y el guion de «Un regalo de otro mundo». El registro editorial de cada entrega debe identificar la revisión del archivo de Drive, el título, el entorno, la clave S3 y el SHA-256 del MP3 aprobado. Se puede descargar o transferir desde Drive con los permisos del proyecto. El procedimiento funciona con cualquier carpeta local de trabajo.

GitHub mantiene el código, CloudFormation y estos procedimientos. Para reproducir lo publicado, la fuente del audio y sus metadatos efectivos es la versión aceptada en el catálogo S3 del entorno. Los respaldos técnicos tienen su propio [procedimiento de recuperación](RECUPERACION.md).

## Entornos

| Entorno | Bucket y región | Lambda de Alexa en `us-east-1` | Publicación |
| --- | --- | --- | --- |
| Live | `luny-tales-live-catalog-089534984729`, `us-east-2` | `LunyTalesSK` | Rol `LunyTalesLivePublisher` o identidad autorizada de publicación |
| Development | `luny-p1-audio-lab-audiobucket-5droyjzzerw4`, `us-east-2` | `LunyTalesSK-P1` | Rol OIDC `LunyTalesP2Publication` del laboratorio o identidad autorizada de publicación |

Elegir el entorno antes de operar. Usar credenciales temporales del proyecto y comprobar cuenta y rol con STS. El bucket legado `luma-tales-audio` sirve las imágenes y conserva el inventario histórico. Publicar en el bucket del entorno elegido. Alexa usa la misma invocación «cuentos luna» en los dos entornos.

## Publicar, reemplazar y retirar

1. **Publicar.** Subir el MP3 aprobado con nombre legible y `Content-Type: audio/mpeg`.
   - Cuentos generales en `publicacion/cuentos/generales/<archivo>.mp3`. Las claves planas vigentes de P2 se leen como generales. Las claves registradas como origen de un traslado quedan reservadas.
   - Cuentos estacionales en `publicacion/cuentos/<temporada>/<archivo>.mp3`.
   - Canciones en `publicacion/musica/<archivo>.mp3`.

   El indexador valida tamaño, formato, duración y duplicados. Revisar que el puntero y el manifiesto activo registren la clave como `activo`, con la versión S3 y el SHA-256 de la carga. Una sola carga activa el flujo. En los cuentos, la carpeta determina cuándo pueden entrar al sorteo.
2. **Reemplazar.** Subir el archivo corregido a la **misma clave** usando el ETag actual como condición. Verificar antes con `HeadObject` que el VersionId coincide con `observado.versionId`. Se conservan el ID lógico y las versiones previas. Un reemplazo rechazado conserva el último audio válido si sigue disponible. Una nueva clave crea otra entrada y el indexador comprueba duplicados de contenido. Para reclasificar conservando identidad, usar el traslado controlado.
3. **Retirar.** En Development, usar una identidad autorizada para la clave. El rol OIDC `LunyTalesP2Publication` tiene baja limitada a sus objetos de prueba. En Live, la baja corresponde a un operador autorizado para `s3:DeleteObject` sobre esa clave. El rol `LunyTalesLivePublisher` escribe MP3 y lee el catálogo. La lectura de metadatos de un MP3 y la baja requieren permisos propios. Verificar la versión actual y ejecutar la baja con su ETag **sin especificar `VersionId`**. Eso crea un marcador de borrado. Verificar `observado.estado: retirado` y `activo: null` en el manifiesto. Se conserva el audio de las revisiones que puedan usar sesiones en curso. Para republicar, cargar otra vez el archivo aprobado en la misma clave.

Se puede trabajar desde la consola S3, un cliente con permisos temporales o con ayuda de Codex. Con AWS CLI, seleccionar el perfil autorizado y asignar `AUDIO_BUCKET` y `KEY` según la tabla y la operación. `MP3` es el archivo aprobado descargado de Drive en el equipo desde el que se opera. Para reemplazo y baja, `ETAG` es el ETag exacto obtenido con la identidad autorizada y conservando sus comillas si S3 las devuelve.

```sh
# Alta. Se protege contra la sustitución accidental de una clave existente.
aws s3api put-object --region us-east-2 --bucket "$AUDIO_BUCKET" --key "$KEY" \
  --body "$MP3" --content-type audio/mpeg --if-none-match '*'

# Reemplazo deliberado. Se obtiene un VersionId nuevo.
aws s3api put-object --region us-east-2 --bucket "$AUDIO_BUCKET" --key "$KEY" \
  --body "$MP3" --content-type audio/mpeg --if-match "$ETAG"

# Baja lógica. Reservar DeleteObjectVersion para el procedimiento de purga.
aws s3api delete-object --region us-east-2 --bucket "$AUDIO_BUCKET" --key "$KEY" --if-match "$ETAG"
```

Para verificar, leer `catalogo/v1/actual.json` y el objeto `catalogo/v1/revisiones/<revision>.json` que señala el puntero. Si la entrada tarda, consultar la cola y el grupo de logs del indexador del entorno. Un MP3 inválido se informa en `observado.motivo`. Si hay una falla temporal, resolver la causa y reprocesar la DLQ con una identidad autorizada para la cola correspondiente.

## Calendario

Las ventanas se interpretan en la zona editorial `America/Tegucigalpa`, desde la medianoche de inicio hasta la medianoche del `finExclusivo`. El [calendario inicial](../infra/p3/calendario.json) contiene Navidad del 15 de noviembre al 6 de enero, Halloween durante octubre, San Valentín del 1 al 14 de febrero, Pascua de Domingo de Ramos a Domingo de Pascua, Acción de Gracias desde siete días antes hasta el cuarto jueves de noviembre y Año Nuevo del 26 de diciembre al 7 de enero. Las fechas finales descritas están incluidas. La selección combina todos los cuentos elegibles. Cada ID general tiene peso 1 y cada ID estacional elegible usa `pesoEstacional`, inicialmente 1,5. Cada cuento recibe un solo peso, incluso si varias temporadas coinciden. Las carpetas vacías quedan fuera del cómputo. Un cuento fuera de su ventana queda fuera del sorteo.

`pesoEstacional` es un número JSON finito y positivo configurado en el nivel raíz del calendario. Si un calendario histórico omite el campo, el lector usa 1,5. Una edición inválida conserva la última configuración válida. Con tres cuentos generales y un navideño elegible, los generales suman 3 de 4,5 (66,7 %) y el navideño 1,5 de 4,5 (33,3 %). La proporción de tres generales por cada estacional es una recomendación editorial. El sistema admite cualquier distribución del catálogo.

| Regla | Campos y significado |
| --- | --- |
| `fija` | `inicio` y `finExclusivo` con formato `MM-DD`. Si el fin precede al inicio, cae en el año siguiente. Las fechas existen todos los años. |
| `pascua-gregoriana` | `inicioDias` y `finExclusivoDias` relativos al Domingo de Pascua occidental. |
| `dia-semana-ordinal` | `mes` del 1 al 12, `diaSemana` del 0 (domingo) al 6 y `ordinal` del 1 al 5. Los desplazamientos se miden desde ese día. Si la ocurrencia no existe ese año, la ventana queda inactiva. |
| `fechas-por-anio` | Lista `ventanas` con `inicio` y `finExclusivo` de tipo `YYYY-MM-DD`, para celebraciones con fechas concretas. |

Cada ventana relativa dura entre 1 y 365 días y admite desplazamientos de hasta 366 días respecto a su fecha base. Los nombres de temporada son únicos, en minúsculas, con letras ASCII, números y guiones. `generales` se reserva para todo el año.

Una identidad autorizada para editar el calendario puede actualizar `publicacion/calendario.json` en el bucket del entorno elegido. En Live, `LunyTalesLiveRelease` tiene acceso limitado a esa clave y el rol de publicación de MP3 está separado. Validar primero la copia desde un clon con `node --input-type=module -e 'import {readFileSync} from "node:fs"; import {compileCalendar} from "./lambda/calendar.mjs"; compileCalendar(JSON.parse(readFileSync(process.argv[1])))' ruta/al/calendario.json`. Guardar con el ETag actual de S3 como condición si el cliente lo permite. Comprobar que el manifiesto publicado registre ese `VersionId` en `calendario.versionId`. Usar CloudWatch del indexador para diagnosticar `editorial_calendar` o una publicación con `UNKNOWN_SEASON`. Un calendario inválido o retirado conserva las últimas reglas válidas. Restaurar una configuración válida consiste en volver a cargar sus bytes como una nueva versión, aplicable al inventario vigente.

## Reclasificar un cuento publicado

Una simple carga en otra carpeta sigue las reglas de publicación y duplicados. Para conservar un ID existente, verificar el origen en el manifiesto vigente y reservar el destino con una copia de la versión exacta y `If-None-Match: *`. Mantener los objetos de origen disponibles y coordinar la operación con otros editores hasta generar el manifiesto definitivo.

Una identidad de operación autorizada invoca directamente el indexador del entorno con el siguiente contrato. Para un lote, incluir todos los traslados en `moves`.

```json
{
  "operation": "relocate",
  "bucket": "<bucket del entorno>",
  "calendarVersionId": "<versión vigente del calendario>",
  "moves": [
    {
      "from": "publicacion/cuentos/<archivo>.mp3",
      "to": "publicacion/cuentos/generales/<archivo>.mp3",
      "id": "<ID del manifiesto>",
      "sourceVersionId": "<versión de origen>",
      "destinationVersionId": "<versión de la copia>"
    }
  ]
}
```

El indexador verifica los hashes y las versiones antes de publicar una revisión por ETag. Confirmar que el destino conserva el ID y el SHA-256. Se puede ocultar la clave de origen con un marcador de borrado si su versión sigue siendo la esperada. Conservar las versiones exactas y los manifiestos de donde se iniciaron sesiones. Las notificaciones tardías del origen se descartan mediante el registro de traslados.

## Diagnóstico y retención

- Consultar el grupo de CloudWatch y la cola del indexador del entorno. Para recuperar fallos, resolver la causa y reprocesar la cola de errores con una identidad autorizada. Los scripts `infra/p2/probe-audio.mjs` y `infra/p2/reconcile.mjs` permiten comprobar un audio o reconciliar en Development. Para Live, usar SMAPI en etapa Live y contrastar con su grupo de CloudWatch.
- Los manifiestos y las versiones de audio retenidos permiten recuperar las sesiones. Una purga requiere comprobar los punteros vigentes e históricos, las sesiones, los respaldos y la ausencia de escritores concurrentes. El inventario de Development señala candidatos huérfanos de al menos siete días y audios sin referencia detrás de un marcador de al menos 30 días. Usar clave y versión exactas al purgar y verificar el catálogo al terminar.
- La protección de recuperación para cuentos exige la misma generación de elegibilidad. Si se necesita reparar el puntero o reconstruir el catálogo, seguir [recuperación](RECUPERACION.md). [Contrato del catálogo](CONTRATO_CATALOGO.md)
