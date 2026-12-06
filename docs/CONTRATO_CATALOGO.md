# Contrato técnico del catálogo

Contrato vigente en Live y Development. Cada entorno conserva su catálogo privado y su Lambda de Alexa. Los lectores están en `us-east-1`, y los buckets e indexadores del catálogo en `us-east-2`. La invocación `cuentos luna`, el modelo de voz y los puntos de entrada de los widgets se conservan. [Operación editorial por entorno](OPERACION_CATALOGO.md)

## Publicar un MP3

| Tipo | Clave en el bucket del entorno |
| --- | --- |
| Cuento general | `publicacion/cuentos/generales/Un cuento.mp3` |
| Cuento estacional | `publicacion/cuentos/navidad/Un cuento de Navidad.mp3` |
| Música | `publicacion/musica/Una noche tranquila.mp3` |

Una carga es suficiente. Se admite un nombre de archivo legible con espacios y acentos, directamente dentro del prefijo correspondiente. Usar la extensión `.mp3` con los roles de publicación. El indexador reconoce también el formato en mayúsculas. El título sale de la etiqueta ID3 si es válida, o del nombre del archivo sin la extensión. La duración y el SHA-256 salen de los bytes. El indexador comprueba que el archivo sea MP3 reproducible, con duración positiva, antes de publicarlo. Los recursos nuevos usan la portada predeterminada de su tipo. Las portadas existentes se trasladan como datos del catálogo inicial. [Formatos de AudioPlayer](https://developer.amazon.com/en-US/docs/alexa/custom-skills/use-long-form-audio.html)

Joel puede cargar en S3 o delegar a Codex la preparación y carga con una identidad autorizada. La misma carga activa el proceso en ambos casos. Cuando Codex publica, comprueba el resultado de la versión que acaba de subir y devuelve el ID y el estado de publicación. El flujo opera sin Codex y sin edición manual de JSON o despliegues por cuento.

## Formato y reglas de publicación

El bucket guarda `catalogo/v1/actual.json` con `schemaVersion: 2`, `revision` y `elegibilidad`. Se conserva el prefijo S3 `catalogo/v1/` para compatibilidad. Cada manifiesto inmutable en `catalogo/v1/revisiones/<revision>.json` comparte esos campos y añade `entradas`, `calendario` y `traslados`. El calendario incluye sus reglas y el `VersionId` de la configuración de S3. La lista de entradas se ordena por ID y está vacía cuando no hay registros.

| Campo | Contrato |
| --- | --- |
| `id`, `tipo`, `key` | Identidad y ubicación S3 independientes en cuentos. Se conservan IDs de P2 y se asigna un UUID a nuevos cuentos. La música conserva la identidad P2 derivada de la clave. Un reemplazo sobre la misma clave o un traslado autorizado conserva el ID. |
| `temporada` | Carpeta del cuento, o `generales` para claves planas compatibles. Determina elegibilidad por separado del estado de publicación. |
| `activo` | Versión reproducible o `null`. Incluye `versionId` de S3, `sha256` hexadecimal del MP3, `titulo`, y los enteros `duracionMs` y `bytes`. `portadaKey` es opcional y referencia una imagen por separado. |
| `observado` | Última versión o marcador de borrado procesado. Incluye `versionId`, `estado` (`activo`, `rechazado`, `duplicado` o `retirado`) y un código `motivo` cuando corresponda. El registro omite URLs y datos de cuenta. |
| `idsAnteriores` | Lista opcional de referencias de P1 para resolver tokens anteriores durante la transición. Solo se genera en la migración inicial. |

| Operación | Resultado |
| --- | --- |
| Alta válida | Una entrada publicada. La regla de calendario determina cuándo es elegible un cuento. |
| Reenvío del evento o mismos bytes sobre la misma clave | Un solo ID y una sola revisión lógica de audio. El indexador puede registrar la nueva versión S3 que contiene los mismos bytes. |
| Mismos bytes bajo una clave distinta del mismo tipo | Se conserva el ID activo que ya publicó esos bytes. La otra carga queda marcada como duplicada. Si ambas son nuevas y concurrentes, gana la primera publicación confirmada. |
| Reemplazo válido | Sobrescribir la clave publica la nueva versión conservando el ID. |
| Archivo inválido o reemplazo duplicado | Registrar el rechazo. Se conserva la última versión publicada de esa clave si no hay un borrado posterior. Una clave nueva queda fuera de selección. |
| Eliminación | Borrar el objeto crea un marcador y retira el ID de nuevas sesiones. Una carga válida posterior sobre la misma clave reactiva el ID. Recuperar un objeto implica volver a cargar la versión que se desea publicar. |

## Indexación y consistencia

Development reutiliza el bucket privado de P1 y Live tiene un bucket propio. CloudFormation habilita el versionado en ambos. Los eventos de creación y borrado para `publicacion/` llegan a la cola SQS Standard de cada entorno, con su propia cola de fallos. Una Lambda indexadora en Ohio valida los MP3 fuera de la ruta de Alexa. La cola absorbe ráfagas y permite reintentos por mensaje con concurrencia acotada. Los errores transitorios se reintentan y los MP3 inválidos se registran como resultados definitivos. S3 puede emitir eventos duplicados o fuera de orden. [Eventos de S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/notification-how-to-event-types-and-destinations.html) · [Reintentos de SQS y Lambda](https://docs.aws.amazon.com/lambda/latest/dg/services-sqs-errorhandling.html)

1. Leer primero `actual.json` y su ETag. Cada evento pide conciliar una clave con su estado vigente en S3. Si una carga rechazada podría conservar una versión anterior, consultar el historial de la clave para detectar borrados posteriores a esa versión. Seguir ambos cursores de `ListObjectVersions` cuando corresponda. La hora del evento y el `VersionId` por sí solos no determinan el orden. [Paginación de versiones](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectVersions.html)
2. Aplicar los resultados a la revisión leída, comprobar unicidad y volver a comprobar las versiones de origen antes de publicar. Si hay cambios, escribir un manifiesto inmutable con un nuevo UUID y actualizar el puntero mediante `If-Match`. La inicialización usa `If-None-Match: *`. Un conflicto obliga a releer el catálogo y volver a conciliar las claves con S3. Si una carga llega durante la publicación, su evento activa otra conciliación. El puntero solo pasa a una revisión completa. [Escrituras condicionales de S3](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)
3. Conservar la última revisión válida si falla una actualización. Una reconciliación autorizada puede listar los prefijos con paginación, retirar entradas con borrado confirmado y reprocesar la cola de fallos. Una corrección de calendario publica sus reglas sobre el inventario vigente. Para reparar punteros, conservar la generación de elegibilidad confirmada y aplicar una escritura condicional por ETag en la [recuperación](RECUPERACION.md). Conservar los manifiestos y las versiones de audio que referencien el catálogo vigente, las sesiones abiertas o los respaldos. Limpiar los artefactos de prueba tras verificar esas dependencias.

Este volumen justifica un manifiesto en S3 y una cola con reintentos. Se reserva una base de datos para cuando las métricas de tamaño, latencia o contención indiquen que hace falta. CloudFormation conserva el bloqueo público, TLS y cifrado. El publicador escribe solo en los prefijos de contenido y el operador autorizado puede retirar objetos sin borrar sus versiones. La indexadora valida audio y escribe solo el catálogo. Cada función de Alexa lee exclusivamente el catálogo y las versiones de audio de su entorno. La política de SQS limita el envío al bucket y la cuenta del entorno. Las automatizaciones conservan credenciales temporales y OIDC restringido.

## Lectura y reproducción

- La skill carga la revisión activa al iniciar. Puede reutilizar en memoria manifiestos inmutables y volver a comprobar el puntero en sesiones nuevas. Una petición de voz no enumera objetos del bucket. La recuperación de cuentos requiere una revisión válida con la misma generación de elegibilidad que el puntero vigente. El modo música conserva la recuperación propia de P2. Los tokens previos siguen resolviendo su revisión exacta.
- Para iniciar un cuento P3, la lectura del puntero y su manifiesto comparte un límite de 2.100 ms con la recuperación. La recuperación histórica solo puede usar el tiempo restante, hasta 1.100 ms, y exige haber leído la generación vigente. En modo `cheap`, un fallo de catálogo conserva el evento `catalog_unavailable` con códigos de etapa y causa. Estos campos omiten mensajes de error, URLs y datos de la petición.
- En modo cuento, elige al azar entre cuentos elegibles, con peso 1 para cada general y `pesoEstacional` para cada estacional. Después elige una única canción independiente al azar si hay música activa. En modo música, reproduce toda la playlist activa barajada, con una sola aparición por pista. Al terminar, queda en silencio. Los catálogos vacíos y los que contienen una sola pista son casos válidos.
- Una sesión fija su revisión para que una carga o borrado no altere el orden de reproducción a mitad de la escucha. El token lleva una versión de formato, la revisión, una semilla, la posición y los datos compactos de continuidad. El orden se puede reconstruir a partir del catálogo y la semilla. El token conserva un tamaño acotado conforme crece la playlist y debe quedar dentro de los 1.024 caracteres de AudioPlayer. La migración de los 11 recursos de P1 se hace una vez y conserva sus referencias anteriores como datos durante la transición. [Referencia de AudioPlayer](https://developer.amazon.com/en-US/docs/alexa/custom-skills/audioplayer-interface-reference.html)
- Conservar el proveedor de acceso de P1. Firmar `GetObject` para el `VersionId` validado al emitir `Play` o `ENQUEUE`. Alexa lee directamente de S3. Las URLs quedan fuera del catálogo, de los tokens y de los logs. Una baja se aplica a sesiones nuevas y las firmas ya emitidas siguen sujetas a su vencimiento. Analytics registra tipo, ID y revisión de los datos de catálogo con validación de formato y sin listas de IDs ni conteos fijos. [Lectura de versiones de S3](https://docs.aws.amazon.com/AmazonS3/latest/API/API_GetObject.html)

## Validación en Development

La herramienta de prueba vive fuera del paquete Lambda. Recibe un ID o una clave de Development, recupera la entrada activa y comprueba con los módulos compartidos la versión del audio, la directiva y un GET por rango firmado. Los resultados omiten la URL. La herramienta usa una identidad IAM de Development y el modelo de voz permanece igual. SMAPI verifica por separado las rutas normales de Alexa contra Development.

- **Carga simultánea.** Publicar al menos 20 cuentos distintos en una sola operación por lote. Confirmar los 20 IDs activos exactamente una vez, la conservación de las entradas iniciales y su disponibilidad para selección y analytics. Verificar mediante la herramienta un audio concreto, como el cuento de Navidad, sin forzar la selección por voz.
- **Consistencia y límites.** Verificar duplicados, reemplazo inválido y válido, eliminación y reactivación. Reprocesar eventos fuera de orden y forzar un conflicto de escritura. Probar recuperación y reconciliación con varias páginas usando el mismo lote. Verificar tokens y orden sin repeticiones con una playlist mayor que la actual. Medir latencia de publicación y lectura, incluida una ejecución fría de Alexa.
- **Protección y limpieza.** Verificar GET anónimo denegado, acceso por rango firmado, permisos por rol y referencias del entorno. Conservar los paquetes y las revisiones compatibles con P3 para restaurarlos en Development. Retirar los archivos de prueba y revisiones huérfanas después de verificar que no los usan las sesiones, el catálogo vigente ni la recuperación. [Recuperación](RECUPERACION.md)
