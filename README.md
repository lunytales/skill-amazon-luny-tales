# Cuentos Luna (Luny Tales)

Skill de Alexa «cuentos luna» para escuchar cuentos y música. Live usa el catálogo dinámico y audio privado de P2 desde el 2 de diciembre de 2026.

- [Documentación técnica](DOCUMENTACION.md)
- [Corte de P2 a Live y reversión](docs/CORTE_P2_LIVE.md)
- [Publicación en Live y Development](docs/OPERACION_CATALOGO_P2.md)
- [Programación por temporadas en Development](docs/OPERACION_TEMPORADAS_P3.md)
- [Recuperación técnica y respaldos](docs/RECUPERACION.md)
- [Decisiones de producto y hoja de ruta](docs/DECISIONES_Y_HOJA_DE_RUTA.md)
- [Operación de CloudWatch](analytics/cloudwatch/README.md)

## Fuentes

| Ruta | Contenido |
| --- | --- |
| `lambda/` | Runtime de Alexa, indexador del catálogo y pruebas. |
| `skill.json` | Manifiesto del paquete publicado, con referencias relativas a los iconos incluidos. |
| `interaction-model/` | Modelos publicados para `es-ES`, `es-US` y `es-MX`. |
| `dataStorePackages/` | Widget publicado `CuentosLunaWidget` y fuentes de los widgets históricos. |
| `assets/images/` | Iconos del paquete exportado desde Alexa. |
| `assets/s3/` | Imágenes actuales de reproducción y del widget, organizadas por clave de S3. |
| `assets/legacy/widgets/` | Imágenes de los widgets históricos. |
| `infra/live/` | Infraestructura del catálogo de producción y herramienta de carga inicial. |
| `analytics/cloudwatch/` | Consultas y guías operativas. |
