# LunyTales Product Pulse

El [dashboard en CloudWatch](https://us-east-1.console.aws.amazon.com/cloudwatch/home?region=us-east-1#dashboards/dashboard/LunyTales-Product-Pulse) usa exclusivamente el grupo Live `/aws/lambda/LunyTalesSK` en `us-east-1`. Su ventana predeterminada es de 72 horas. Conservar la actualización manual en la consola y elegir UTC para comparar fechas. Development se consulta por separado en `/aws/lambda/LunyTalesSK-P1`. Mantener analytics en modo `cheap` y siete días de retención.

## Cómo leer los cinco bloques

| Bloque | Consulta | Denominador y límites |
| --- | --- | --- |
| Preferencias de escucha | [q01](queries/q01_entradas_y_eleccion_inicial.sql) | Elecciones registradas. Los porcentajes de cuento y música usan las elecciones reconocidas. Las no reconocidas corresponden a `choice=unknown`. Voz y widget cuentan elecciones por canal. |
| Experiencia narrativa | [q04](queries/q04_fuente_de_verdad_del_flujo_cuento.sql) | Solicitados cuenta elecciones de cuento. La elección carece de ID de flujo en modo `cheap`. Finalización divide los flujos iniciados y completados por los iniciados. Continuidad divide los terminados que llegaron a la canción por los terminados. |
| Rendimiento individual | [q02](queries/q02_finalizacion_por_cuento.sql) | Cohorte por cuento y flujo con inicio observado. Deduplica inicios y finales. El generador resuelve títulos y aplica alias del manifiesto. |
| Experiencia musical | [q06](queries/q06_experiencia_musical.sql) | Una playlist iniciada es un flujo con al menos una pista iniciada. Solo se cuentan los finales de esa cohorte. La canción posterior al cuento se registra por separado. |
| Salud del producto | [q07](queries/q07_salud_del_producto.sql) | Cuenta eventos de catálogo y reproducción por fase, causa y canal. Los eventos anteriores al correctivo P3-001 pueden carecer de fase y causa. Una tabla sin filas indica que no se observaron esos eventos en el intervalo. |

Las [consultas de continuidad q03](queries/q03_continuidad_hacia_la_cancion.sql) y [superficies q05](queries/q05_voz_vs_widget.sql) quedan disponibles para investigaciones puntuales. El dashboard carga solo las cinco consultas principales. Un inicio de cuento indica que se emitió una directiva. Una finalización o llegada a la canción requiere la señal correspondiente de AudioPlayer. La ventana puede cortar flujos y los eventos no representan usuarios únicos. Las pruebas técnicas que usan Live pueden aparecer en estos recuentos. [Marcas de P3 y P3-001](../../docs/CORTE_P3_LIVE.md)

Para comparaciones históricas, mantener la misma ventana, grupo y denominador. La tasa de continuidad en el panel usa el denominador de q03. La versión anterior de q04 dividía el paso a canción por los iniciados. Las elecciones desconocidas quedan fuera del porcentaje de preferencias para preservar la comparación de elecciones reconocidas. Las métricas por cuento usan el mismo par de eventos históricos.

Cada cuento general tiene peso 1,0. El peso estacional de la configuración aprobada es 1,5 por cuento elegible. Comparar frecuencias en ventanas con el mismo calendario y catálogo, usando la zona editorial al determinar elegibilidad. El manifiesto vigente indica clasificación y publicación actuales. Una clasificación actual no reconstruye por sí sola la elegibilidad histórica. [Contrato de catálogo](../../docs/CONTRATO_CATALOGO.md)

## Inventario y títulos

El panel anterior solo listaba cuentos con inicio registrado en el rango seleccionado. El nuevo panel conserva esa cohorte y muestra sus títulos. Un ID nuevo entra automáticamente al aparecer un inicio. Si aún no está en la revisión usada por el panel se muestra como «Título pendiente» con un sufijo para distinguirlo. Para refrescar títulos y alias, regenerar la definición desde el manifiesto vigente. La reproducción y la publicación de contenido son independientes del panel.

CloudWatch Logs Insights opera sobre eventos del grupo. No consulta el manifiesto privado de S3 al renderizar el widget. El inventario de referencia del dashboard indica su revisión. Para obtener el inventario activo **completo y actual** con títulos, temporadas y cuentos con cero inicios, exportar [q02](queries/q02_finalizacion_por_cuento.sql) en formato JSON de `GetQueryResults` y usar el manifiesto vigente. Los conteos cero se muestran como `0 / 0` y la tasa como `N/A`. Se conservan las filas históricas con actividad, aunque ya no estén publicadas.

```sh
python3 analytics/cloudwatch/merge_story_metrics.py "$RESULTADOS_JSON" "$MANIFIESTO_ACTUAL"
```

También se pueden pasar manifiestos históricos antes del vigente para resolver alias y títulos de recursos retirados. El exportador consolida los conteos por ID canónico antes de calcular sus tasas. Consultar [el procedimiento vigente](../../docs/OPERACION_CATALOGO.md) para resolver el puntero y obtener el manifiesto del entorno correcto mediante una conexión autorizada.

## Reproducir, publicar y restaurar el dashboard

Con Python 3 y un manifiesto autorizado, generar la definición en un clon del repositorio. [La definición versionada](dashboard.json) es la salida generada para el inventario de referencia. Las consultas en `queries/` son la fuente editable. Usar el mismo orden de manifiestos indicado para el exportador cuando se requieran alias y títulos históricos.

```sh
python3 analytics/cloudwatch/build_dashboard.py "$MANIFIESTO_ACTUAL" > dashboard-generado.json
```

Antes de ajustar el dashboard, verificar la cuenta, el grupo y el costo estimado de apertura, y respaldar el cuerpo vigente con `GetDashboard`. Aplicar el cuerpo generado a `LunyTales-Product-Pulse` con `PutDashboard`. Revisar el resultado de validación y comparar el cuerpo devuelto por `GetDashboard`. Para revertir la actualización LUNY-ANALYTICS-002, aplicar [el respaldo original exacto](history/2026-12-06-previo-luny-analytics-002.json) al mismo nombre. Verificar previamente si el cuerpo fue editado desde el cambio. SHA-256 del respaldo `b1ba486a924fb5ae4a0a42352b119e0552309110920b36dc1515c29e16f1839c`.

La consola controla la frecuencia de actualización. Seleccionar **Desactivado** en el selector de actualización automática. Cada apertura o actualización manual ejecuta hasta cinco consultas. Para una estimación de lectura usar `estimate` sobre el grupo y rango antes de ejecutar consultas. Evitar ventanas solapadas y recargas innecesarias. En la validación de LUNY-ANALYTICS-002, las cinco consultas coincidieron con el registro privado LUNY-ANALYTICS-001 del 3 al 5 de diciembre de 2026 (UTC). Se comprobó además que un intervalo sin inicios genera una fila `N/A` por cada cuento activo en el exportador. [Estimación de Logs Insights](https://docs.aws.amazon.com/AmazonCloudWatch/latest/logs/CWL_QuerySyntax-Estimate.html) · [Precios de CloudWatch](https://aws.amazon.com/cloudwatch/pricing/)
