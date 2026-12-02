# Programación editorial P3 en Development

El entorno de pruebas usa la Lambda `LunyTalesSK-P1` en Virginia y su bucket privado `luny-p1-audio-lab-audiobucket-5droyjzzerw4` en Ohio. Live sigue el [contrato de P2](CONTRATO_CATALOGO_P2.md). «cuentos luna» ofrece el catálogo del entorno correspondiente tanto por voz como por widget.

## Publicar contenido

Subir un MP3 aprobado a `publicacion/cuentos/generales/<archivo>.mp3` para todo el año, o a `publicacion/cuentos/<temporada>/<archivo>.mp3` para una ventana estacional. Las claves planas de P2 siguen funcionando en Development como generales. Para música, usar `publicacion/musica/<archivo>.mp3`. El índice actualiza el catálogo a partir de la misma carga. Reemplazar mediante la misma clave y retirar mediante un marcador de borrado, según [la operación editorial](OPERACION_CATALOGO_P2.md). Google Drive conserva los originales editoriales.

El manifiesto muestra el estado del MP3 en `observado` y la versión validada en `activo`. La propiedad `temporada` determina la elegibilidad por fecha. Un MP3 válido en una carpeta aún desconocida queda catalogado y fuera del sorteo. Al registrar su temporada queda disponible en su ventana sin volver a subirlo. Una duplicación de bytes entre carpetas conserva la primera publicación activa.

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

Una identidad autorizada para editar el calendario puede actualizar `publicacion/calendario.json` en el bucket de Development. Validar primero la copia desde un clon con `node --input-type=module -e 'import {readFileSync} from "node:fs"; import {compileCalendar} from "./lambda/calendar.mjs"; compileCalendar(JSON.parse(readFileSync(process.argv[1])))' ruta/al/calendario.json`. Guardar con la revisión actual de S3 como condición si el cliente lo permite. Comprobar que el manifiesto publicado registre ese `VersionId` en `calendario.versionId`. Usar CloudWatch del indexador para diagnosticar `editorial_calendar` o una publicación con `UNKNOWN_SEASON`. Un calendario inválido o retirado conserva las últimas reglas válidas. Restaurar una configuración válida consiste en volver a cargar sus bytes como una nueva versión, aplicable al inventario vigente.

## Despliegue, traslado y recuperación

El workflow de la rama `p2/catalog-development` instala primero el lector compatible con P2 y P3. El ZIP del indexador incluye `calendar.mjs`, `catalog-schema.mjs`, `indexer/*.mjs`, `indexer/seed.json` e `indexer/node_modules/`. El ZIP del lector incluye `lambda/*.mjs` en la raíz, `package.json`, `package-lock.json` y `node_modules/`. Ejecutar `npm ci --prefix lambda --ignore-scripts`, `npm ci --prefix lambda/indexer --ignore-scripts` y `npm test --prefix lambda` antes de empaquetar. GitHub Actions reconstruye los paquetes a partir del commit y publica solo en las dos funciones de Development.

La activación inicial migra los tres cuentos originales a `generales/` y «Un regalo de otro mundo» a `navidad/`. Preparar el calendario y los destinos desde las versiones exactas del manifiesto original. Copiar con `If-None-Match: *` para reservar cada destino. Durante la preparación, el manifiesto P2 sigue vigente. Reservar los orígenes y destinos para la operación editorial hasta validar el cambio. Invocar directamente la Lambda indexadora con credenciales de operación autorizadas y este contrato de datos:

```json
{
  "operation": "relocate",
  "bucket": "luny-p1-audio-lab-audiobucket-5droyjzzerw4",
  "calendarVersionId": "<versión del calendario validado>",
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

El indexador verifica los hashes y versiones y publica todos los traslados por ETag. Conservar los objetos de origen versionados para sesiones y recuperación. Después de comprobar el puntero, se pueden ocultar las claves de origen con marcadores de borrado. El catálogo recuerda las claves trasladadas para descartar notificaciones tardías. La compatibilidad con claves planas se aplica a las que permanecen sin trasladar. El operador de catálogos conserva el permiso de invocación directa separado de la publicación de MP3.

Tras activar y verificar P3, fijar `CATALOG_SCHEMA_MIN=2` en el lector de Development, conservando sus demás variables. En CloudFormation el parámetro correspondiente es `CatalogSchemaMinimum`. Guardar versiones numeradas del lector y el indexador compatibles con P3. Después del corte, la reversión restaura esas versiones mediante sus ZIP exactos y conserva el mínimo de esquema. Las revisiones P2 siguen disponibles para los tokens en curso. La versión del lector P2 se puede recuperar antes de activar P3.

Un puntero existente pero con un manifiesto inaccesible permite recuperar solo otra revisión con la misma generación de reglas y clasificaciones. Si no se puede leer el puntero actual, se suspenden las nuevas selecciones de cuento. La música puede usar el catálogo recuperado y los tokens en curso siguen resolviendo sus revisiones por ID. Finalizar en silencio es parte del contrato de reproducción.

Las pruebas con reloj controlado están en `lambda/test/editorial.test.mjs`. Cubren medianoche de Honduras, cambio de año, superposiciones, fechas variables, traslado, recuperación y continuidad del token. Para verificar contenido concreto, usar `infra/p2/probe-audio.mjs` con el bucket de Development y el ID o la clave. El reloj de prueba se inyecta en el código de prueba y queda fuera del contrato de voz.

## Evidencias de Development

Validación del 2 de diciembre de 2026:

| Comprobación | Resultado |
| --- | --- |
| Referencia de código y despliegue | `9f7ae99`. [Ejecución OIDC de GitHub Actions](https://github.com/lunytales/skill-amazon-luny-tales/actions/runs/46981800490). |
| Revisiones del corte | P2 `1861e823-89fb-4cbf-9912-412c082475ff`. P3 tras el traslado `1b9aa9b9-ad47-42c6-9bb6-c5a2b2eae82f`. P3 tras la limpieza `46d01bd7-bbc7-44a2-8dee-44be9bb49051`. |
| Catálogo final | Tres cuentos generales, un cuento de Navidad y ocho canciones. Se conservaron los 12 IDs, alias y SHA-256. Las ocho versiones musicales permanecieron iguales. Los cuatro orígenes históricos siguen disponibles por versión. |
| Calendario y una sola carga | El mismo MP3 y su versión permanecieron en el catálogo al registrar su temporada sin desplegar. Una edición inválida conservó el calendario previo. Con la revisión real y reloj controlado, el conjunto bajó de cuatro a tres cuentos al cerrar Navidad. |
| Notificaciones y recuperación | Se reprocesaron 12 notificaciones duplicadas o tardías de origen y destino sin alterar el catálogo. Las pruebas de recuperación en frío y en caliente rechazaron reglas de elegibilidad anteriores. |
| Alexa y analytics | SMAPI ejecutó «abre cuentos luna» y «cuento» en Development. La versión numerada del lector continuó un token P2, procesó un evento del widget, encoló una sola canción tras el cuento y recorrió ocho pistas musicales distintas con final silencioso. CloudWatch registró el ID de cuento conservado en Development y cero eventos con la revisión P3 en Live. |
| Audio y limpieza | El audio devuelto por Alexa respondió `206` por rango con firma y `403` sin ella. Se restauró el calendario aprobado, quedaron cero versiones del MP3 de prueba y se retiraron las dos versiones temporales del calendario. Se conservaron los manifiestos históricos para sesiones y recuperación. La cola de fallos quedó vacía. |
| Recuperación y reproducibilidad | `LunyTalesSK-P1:3` y `LunyTalesP2Indexer:1` conservan P3. Un clon limpio pasó 23 pruebas y reprodujo los mismos bytes de cada archivo de los ZIP desplegados (3.440 y 3.834 archivos). El ensayo de continuidad invocó directamente el lector numerado con sesiones P2 y P3. |

El calendario aprobado después de la limpieza es la versión S3 `DazHGzKeJy05JiyZ5lTQnQwHRNP6UcNB`. Live conservó su endpoint, hash de código y revisión de catálogo P2 `14b95526-1274-4b2b-b689-7b05d4e0a2df`. El widget se validó mediante su evento en Lambda.

### Validación de la selección ponderada

El código ponderado se desplegó desde `a52a941` solo en Development. Pasaron las cinco pruebas focalizadas de pesos, límites de sorteo y recuperación. [Ejecución del despliegue](https://github.com/lunytales/skill-amazon-luny-tales/actions/runs/46985557406)

Con el manifiesto real `6d8b7528-ea44-4c3e-af43-aa87b4011f9f` y reloj controlado, 9.000 sorteos deterministas dieron 6.000 a los generales y 3.000 al cuento de Navidad. Al cerrar la temporada, los 9.000 correspondieron a generales. Una edición del calendario cambió el peso de 1,5 a 3, un peso de 0 fue rechazado y el valor final de 1,5 quedó en la versión S3 `kiH9hTTfiqwqOPqY3hSkuuZlLvFQQDwS`. Los despliegues conservaron sus revisiones durante las ediciones. Se retiraron las versiones de prueba del calendario.

Las referencias de recuperación que conservan la ponderación son `LunyTalesSK-P1:4` y `LunyTalesP2Indexer:2`. El catálogo de Live sigue bajo P2.
