# Operación de analytics en CloudWatch

El dashboard `LunyTales-Product-Pulse` usa el grupo Live `/aws/lambda/LunyTalesSK`. Development usa `/aws/lambda/LunyTalesSK-P1` y se consulta por separado. Mantener analytics en modo `cheap` y el registro completo de peticiones desactivado. Los eventos compactos incluyen la elección, inicio y término de cuentos, llegada a la canción, inicio de pistas, término de playlist y fallos de catálogo o reproducción. No se registran URLs firmadas.

## Consultas vigentes

| Consulta | Uso |
| --- | --- |
| [q01](queries/q01_entradas_y_eleccion_inicial.sql) | Preferencia inicial entre cuento y música. Widget principal. |
| [q02](queries/q02_finalizacion_por_cuento.sql) | Conteos y porcentaje de finalización por ID de cuento. Widget principal. |
| [q03](queries/q03_continuidad_hacia_la_cancion.sql) | Cuántos cuentos terminados llegaron a la canción. |
| [q04](queries/q04_fuente_de_verdad_del_flujo_cuento.sql) | Auditoría de inicio, finalización y llegada a canción por flujo. |
| [q05](queries/q05_voz_vs_widget.sql) | Elección desde voz, widget y superficie reconocida. |

Usar tres días como ventana de consulta habitual, sin actualización automática. Para una revisión semanal ampliar hasta la retención del grupo. Fijar el mismo grupo, intervalo y denominador al comparar resultados. Un inicio indica que se emitió la directiva. Un fin requiere el evento correspondiente de AudioPlayer. La continuidad de q03 se divide por los cuentos terminados y la de q04 por los cuentos iniciados.

## Comparabilidad por cuento

La consulta cuenta cada flujo una vez por ID y el dashboard muestra el ID registrado. Para comparar épocas o resolver títulos, exportar q02 en JSON con `aws logs get-query-results --query-id "$QUERY_ID"`, obtener el manifiesto Live vigente y, cuando haga falta, los manifiestos pertinentes desde S3 o el respaldo. La consulta utiliza el mismo par de eventos que en P0. El informe con alias suma primero inicios y finales y recalcula el porcentaje.

```sh
python3 analytics/cloudwatch/merge_story_metrics.py "$RESULTADOS_JSON" \
  "$MANIFIESTO_ANTIGUO" "$MANIFIESTO_ACTUAL"
```

Pueden pasarse uno o varios manifiestos en orden cronológico. El programa usa `id`, `idsAnteriores` y el último título conocido del catálogo. Los IDs que carezcan de correspondencia se conservan en una fila propia. Las consultas históricas y las guías duplicadas se recuperan del tag `p2-live-2026-12-02`.
