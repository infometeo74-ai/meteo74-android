"""Contrôles horaires locaux. Voir 2026-12-30-isothermie.md pour les deux entrées."""
import argparse
import csv
import gzip
import json
from collections import defaultdict
from datetime import datetime, timedelta
from math import isfinite
from statistics import mean, median

CHAM, TOUR = "74056001", "74056005"
SITES = {CHAM: "Chamonix", TOUR: "Le Tour", "74042003": "Bonneville",
         "74256001": "Sallanches", "74258002": "Samoëns", "74063002": "Châtel"}
HOUR = timedelta(hours=1)
DEC = datetime(2026, 12, 1)
END = datetime(2026, 12, 29)


def observations(path):
    obs = defaultdict(dict)
    with gzip.open(path, "rt", encoding="utf-8-sig") as src:
        reader = csv.reader(src, delimiter=";")
        header = next(reader)
        site, timestamp = map(header.index, ("NUM_POSTE", "AAAAMMJJHH"))
        cols = [(header.index(k), header.index("Q" + k)) for k in ("T", "RR1", "FF")]
        for row in reader:
            if not row or row[site] not in SITES or not "2025010100" <= row[timestamp] < "2026122900":
                continue
            t = datetime.strptime(row[timestamp], "%Y%m%d%H")
            station = obs[row[site]]
            if t in station:
                raise ValueError(f"Doublon H_74 {row[site]} {t}")
            station[t] = tuple(float(row[k]) if row[q] == "1" and row[k] else None for k, q in cols)
    return obs


def before_december(obs, spacing):
    # Premier départ admissible, puis espacement avant le classement par vent et par intensité.
    earliest = datetime(2025, 1, 1)
    groups = defaultdict(list)
    for t in sorted(obs[CHAM]):
        if t < earliest or t + 3 * HOUR >= DEC:
            continue
        low, high = [[obs[site].get(t + j * HOUR) for j in range(4)] for site in (CHAM, TOUR)]
        if any(not row or None in row for row in low + high):
            continue
        temp, rain, wind = zip(*low)
        amount = round(sum(rain[1:]), 1)
        if not (1 <= temp[0] <= 4 and min(rain[1:]) >= .2 and amount >= 2):
            continue
        earliest = t + spacing * HOUR
        if mean(wind[1:]) >= 2 or high[0][0] > .5:
            continue
        groups[amount >= 5].append((temp[0] - temp[3], abs(temp[3]) <= .5))
    for strong, values in sorted(groups.items()):
        drops, near = zip(*values)
        print(f"Espacement {spacing} h, {'≥5' if strong else '2 à <5'} mm, n={len(values)}, "
              f"baisse médiane {median(drops):.2f} °C, fin proche de zéro {sum(near)}")


def baseline(values):
    # scores.mjs, baseline(t1). Les modèles restent dans l'ordre de l'archive.
    ordered = sorted(values)
    low, high = ordered[1] - 3, ordered[3] + 3
    return sum(w * max(low, min(high, x)) for w, x in zip((26, 22, 8, 36, 8), values)) / 100


def december(obs, path):
    groups, seen = defaultdict(list), set()
    with open(path, encoding="utf-8") as src:
        pairs = json.load(src)
    matched = 0
    for day, site, temp, rain in pairs:
        if (len(temp) != 7 or len(rain) != 7 or temp[0] != rain[0] or
                not isinstance(temp[0], int) or not 0 <= temp[0] <= 23 or
                not all(isfinite(x) for x in temp + rain)):
            raise ValueError(f"Paire invalide {day} {site}")
        t = datetime.strptime(day, "%Y-%m-%d") + temp[0] * HOUR
        if (site, t) in seen:
            raise ValueError(f"Doublon de prévision {site} {t}")
        seen.add((site, t))
        if site not in SITES or not DEC <= t < END:
            continue
        current = obs[site].get(t)
        if not current or current[:2] != (temp[1], rain[1]):
            continue
        matched += 1
        hist = [obs[site].get(t - j * HOUR) if t - j * HOUR >= DEC else None for j in range(3)]
        if any(not row or None in row[1:] or not 0 <= row[2] <= 2 or row[1] < .1 for row in hist):
            continue
        if -1 <= temp[1] <= 4 and round(sum(row[1] for row in hist), 1) >= 2:
            groups[site].append((day, temp[1], baseline(temp[2:]), temp[2:]))
    print(f"Décembre, mesures concordantes {matched}/{len(pairs)}")
    for site, name in SITES.items():
        rows = groups[site]
        if not rows:
            print(f"{name}, aucune heure admissible")
            continue
        days, actual, model, members = zip(*rows)
        errors = [p - x for p, x in zip(model, actual)]
        print(f"{name}, n={len(rows)}, jours={len(set(days))}, observé {mean(actual):.3f}, "
              f"référence {mean(model):.3f}, biais {mean(errors):+.3f} °C, "
              f"trop chaud {sum(x > 0 for x in errors)}")
        print("  Biais par modèle", " ".join(f"{mean(col) - mean(actual):+.3f}" for col in zip(*members)))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("h74", help="H_74 au format CSV gzip")
    parser.add_argument("pairs", nargs="?", help="Tableau JSON de paires t1/r1")
    args = parser.parse_args()
    readings = observations(args.h74)
    for hours in (12, 24):
        before_december(readings, hours)
    if args.pairs:
        december(readings, args.pairs)
