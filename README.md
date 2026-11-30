# Cuentos Luna (Luny Tales)

Skill de Alexa para escuchar cuentos y música. Esta revisión conserva el comportamiento publicado y consolida sus fuentes.

- [Documentación técnica](DOCUMENTACION.md)
- [Recuperación de producción](docs/RECUPERACION_P0.md)
- [Decisiones de producto y hoja de ruta](docs/DECISIONES_Y_HOJA_DE_RUTA.md)
- [Operación de CloudWatch](analytics/cloudwatch/README.md)
- [Plan histórico de catálogo y rotación](PLAN_FUTURO_CATALOGO_DINAMICO_Y_ROTACION.md)

## Fuentes

| Ruta | Contenido |
| --- | --- |
| `lambda/` | Los dos módulos desplegados de Lambda. |
| `skill.json` | Manifiesto del paquete publicado, con referencias relativas a los iconos incluidos. |
| `interaction-model/` | Modelos publicados para `es-ES`, `es-US` y `es-MX`. |
| `dataStorePackages/` | Widget publicado `CuentosLunaWidget` y fuentes de los widgets históricos. |
| `assets/images/` | Iconos del paquete exportado desde Alexa. |
| `assets/s3/` | Imágenes actuales de reproducción y del widget, organizadas por clave de S3. |
| `assets/legacy/widgets/` | Imágenes de los widgets históricos. |
| `analytics/cloudwatch/` | Consultas y guías operativas. |
