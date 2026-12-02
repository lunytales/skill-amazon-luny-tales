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
    titles = {}
    for path in catalogs:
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
                titles[canonical] = active["titulo"]
    return aliases, titles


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
    aliases, titles = catalog_identity(args.catalogs)
    counts = merge_metrics(read_json(args.query), aliases)
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(["Cuento ID", "Titulo", "Se inicio", "Se termino", "% que llego al final"])
    for story_id, (started, completed) in sorted(counts.items()):
        rate = f"{100 * completed / started:.2f}" if started else ""
        writer.writerow([story_id, titles.get(story_id, ""), started, completed, rate])


if __name__ == "__main__":
    main()
