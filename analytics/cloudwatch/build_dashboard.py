"""Genera la definición de CloudWatch usando uno o más manifiestos autorizados."""

import argparse
import html
import json
from pathlib import Path

from merge_story_metrics import catalog_identity, read_json


QUERY_DIR = Path(__file__).resolve().parent / "queries"
REGION = "us-east-1"
LOG_GROUP = "/aws/lambda/LunyTalesSK"


def query_file(filename):
    return (QUERY_DIR / filename).read_text(encoding="utf-8").strip()


def literal(value):
    return json.dumps(value, ensure_ascii=False)


def by_id(values, fallback, field="cuentoId"):
    for story_id, label in reversed(sorted(values.items())):
        fallback = f"if({field} = {literal(story_id)}, {literal(label)}, {fallback})"
    return fallback


def story_query(aliases, stories):
    query = query_file("q02_finalizacion_por_cuento.sql")
    alias_ids = {alias: canonical for alias, canonical in aliases.items() if alias != canonical}
    if alias_ids:
        # Canonicalizar antes de agrupar para que un flujo conserve su identidad.
        query = query.replace("(?<cuentoId>", "(?<idOriginal>", 1)
        query = query.replace("ispresent(cuentoId)", "ispresent(idOriginal)", 1)
        canonical = by_id(alias_ids, "idOriginal", field="idOriginal")
        query = query.replace("| stats\n", f"| fields {canonical} as cuentoId\n| stats\n", 1)
    titles = {story_id: title for story_id, (title, _) in stories.items()}
    suffix = "if(strlen(cuentoId) > 8, substr(cuentoId, strlen(cuentoId) - 8, 8), cuentoId)"
    fallback = f'concat("Título pendiente · ", {suffix})'
    return query.rsplit("| display", 1)[0] + (
        f"| fields {by_id(titles, fallback)} as Cuento\n"
        "| fields `Se inicio` as Iniciados, `Se termino` as Completados, "
        "`% que llego al final` as `Finalización (%)`\n"
        "| display Cuento, Iniciados, Completados, `Finalización (%)`"
    )


def text_widget(y, height, markdown):
    return {
        "type": "text", "x": 0, "y": y, "width": 24, "height": height,
        "properties": {"markdown": markdown},
    }


def log_widget(x, y, width, height, title, query, view="table"):
    return {
        "type": "log", "x": x, "y": y, "width": width, "height": height,
        "properties": {
            "region": REGION, "title": title, "view": view,
            "query": f"SOURCE '{LOG_GROUP}' | {query}",
        },
    }


def build(catalogs):
    aliases, stories, active_stories = catalog_identity(catalogs)
    revision = read_json(catalogs[-1])["revision"]
    inventory = " · ".join(
        f"{html.escape(title)} ({html.escape(season or 'sin temporada')})"
        for title, season in sorted(active_stories.values())
    ) or "Sin cuentos publicados"
    return {
        "start": "-PT72H",
        "widgets": [
            text_widget(0, 2, "# Cuentos Luna · Actividad en Live\nUTC · 72 horas · Actualización manual"),
            log_widget(0, 2, 24, 5, "Preferencias de escucha · elecciones por canal",
                       query_file("q01_entradas_y_eleccion_inicial.sql")),
            log_widget(0, 7, 24, 5, "Experiencia narrativa · de la elección a la canción",
                       query_file("q04_fuente_de_verdad_del_flujo_cuento.sql")),
            log_widget(0, 12, 24, 6, "Rendimiento individual · cuentos con inicio observado",
                       story_query(aliases, stories)),
            text_widget(18, 3, f"**Inventario de referencia** · revisión `{revision}`\n\n"
                        f"{inventory}\n\n"
                        "Para contrastar los cuentos con cero inicios y consultar su temporada vigente, "
                        "cruzar q02 con el manifiesto actual mediante el exportador del repositorio."),
            log_widget(0, 21, 10, 6, "Experiencia musical · playlists",
                       query_file("q06_experiencia_musical.sql"), "bar"),
            log_widget(10, 21, 14, 6, "Salud del producto · errores registrados",
                       query_file("q07_salud_del_producto.sql")),
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("catalogs", nargs="+", help="Manifiestos del más antiguo al más reciente")
    args = parser.parse_args()
    print(json.dumps(build(args.catalogs), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
