"""Consolida la salida de q02 usando los alias de las revisiones del catálogo."""

import argparse
from collections import defaultdict
import csv
import json
import sys
from pathlib import Path


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def catalog_identity(catalogs):
    aliases = {}
    stories = {}
    for path in catalogs:
        active_stories = {}
        for record in read_json(path)["entradas"]:
            if record["tipo"] != "cuento":
                continue
            canonical = record["id"]
            for alias in (canonical, *record.get("idsAnteriores", [])):
                if alias in aliases and aliases[alias] != canonical:
                    raise ValueError(f"Alias ambiguo: {alias}")
                aliases[alias] = canonical
            active = record.get("activo")
            if active:
                story = (active["titulo"], record.get("temporada", ""))
                stories[canonical] = story
                active_stories[canonical] = story
    return aliases, stories, active_stories


def merge_metrics(results, aliases):
    if results["status"] != "Complete":
        raise ValueError("La consulta debe estar completa")
    counts = defaultdict(lambda: [0, 0])
    for row in results["results"]:
        fields = {item["field"]: item["value"] for item in row}
        raw_id = fields["cuentoId"]
        started = int(fields["Se inicio"])
        completed = int(fields["Se termino"])
        if not 0 <= completed <= started or not raw_id:
            raise ValueError("Conteos inválidos de q02")
        n = counts[aliases.get(raw_id, raw_id)]
        n[0] += started
        n[1] += completed
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("query", help="JSON de aws logs get-query-results")
    parser.add_argument("catalogs", nargs="+", help="Manifiestos del más antiguo al más reciente")
    args = parser.parse_args()
    aliases, stories, active_stories = catalog_identity(args.catalogs)
    counts = merge_metrics(read_json(args.query), aliases)
    for story_id in active_stories:
        counts.setdefault(story_id, [0, 0])
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(["Cuento ID", "Título", "Se inició", "Se terminó", "Finalización (%)", "Temporada", "Publicado"])
    for story_id, (started, completed) in sorted(counts.items()):
        rate = f"{100 * completed / started:.2f}" if started else "N/A"
        title, season = stories.get(story_id, ("Título no disponible", ""))
        published = "Sí" if story_id in active_stories else "No"
        writer.writerow([story_id, title, started, completed, rate, season, published])


if __name__ == "__main__":
    main()
