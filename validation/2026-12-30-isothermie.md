# Isothermie et précipitations dans la vallée de Chamonix

Deux contrôles distincts au 30 décembre 2026. Le premier décrit le refroidissement mesuré. Le second compare des températures prévues 24 h à l’avance à des observations lors de précipitations. Aucun ne donne la phase des précipitations au sol.

## Sources et qualité

[Météo-France, données climatologiques horaires](https://www.data.gouv.fr/datasets/6569b4473bedf2e7abad3b72), département 74, [fichier H_74 de 2025 et 2026](https://meteofrance.s3.sbg.io.cloud.ovh.net/data/synchro_ftp/BASE/HOR/H_74_latest-2025-2026.csv.gz). Le fichier évolue. L’empreinte SHA-256 de la copie étudiée est `69256aa1392ff0b7dddb0c2aaee71d426ae6aa475402791d0e3ddf18f219b961`. Toutes les heures sont en UTC. Seules les valeurs renseignées avec indicateur de qualité 1 sont retenues pour la température T en °C, le vent FF en m/s et les précipitations RR1 en mm sur l’heure écoulée. Un vent manquant reste inconnu.

## Mesures appariées du 1er janvier 2025 au 30 novembre 2026

On exige T, FF et RR1 à Chamonix (1 042 m) et au Tour (1 500 m) aux quatre instants consécutifs de chaque fenêtre de trois heures. Chamonix doit commencer entre +1 et +4 °C inclus, puis recevoir au moins 0,2 mm à chacune des trois échéances suivantes et 2 mm au total. On retient le premier départ admissible puis le suivant distant d’au moins 12 h. Après cet espacement, on garde les cas avec FF moyen des trois échéances inférieur à 2 m/s à Chamonix et température initiale au Tour au plus égale à +0,5 °C.

Le tableau donne la médiane des baisses individuelles de T à Chamonix et le nombre de températures finales entre −0,5 et +0,5 °C inclus. Les cumuls sont arrondis au dixième avant comparaison au seuil. Le second espacement vérifie la sensibilité du résultat au choix des fenêtres.

| Espacement | Cumul en trois heures | Créneaux | Baisse médiane | Fin proche de 0 °C |
|---|---|---:|---:|---:|
| 12 h | 2 à moins de 5 mm | 10 | 0,45 °C | 1 |
| 12 h | 5 mm ou plus | 9 | 1,90 °C | 6 |
| 24 h | 2 à moins de 5 mm | 9 | 0,90 °C | 1 |
| 24 h | 5 mm ou plus | 6 | 2,05 °C | 3 |

Le 16 avril 2025 de 18 à 21 h, sous 12 mm de précipitations, Chamonix passe de +3,6 à +0,3 °C. Le Tour passe de +0,4 à −0,3 °C. L’écart entre les postes se réduit de 3,2 à 0,6 °C. Le 19 novembre 2026 de 05 à 08 h, malgré 10 mm et un vent faible à Chamonix, la température y passe seulement de +3,6 à +3,1 °C. Le Tour reste légèrement positif.

Ces postes sont décalés horizontalement. Ils ne constituent pas un sondage vertical. L’évolution de la masse d’air, l’évaporation et l’heure de la journée peuvent aussi expliquer une partie du changement. Les fenêtres sont peu nombreuses et plusieurs peuvent concerner une même perturbation. Les cas venteux à Chamonix sont trop rares pour isoler l’effet du vent.

## Référence à 24 h, du 1er au 28 décembre 2026

Les archives de [Previous Runs, Open-Meteo](https://open-meteo.com/en/docs/previous-runs-api) sont appariées aux observations selon [scores.mjs](../supabase/functions/meteo74-learning/scores.mjs). Le champ `t1` réunit AROME France HD, ICON Seamless, GFS Seamless, ICON-CH2 et ECMWF IFS 0,25°. Pour `r1`, AROME France remplace AROME HD. Les groupes doivent être complets à la même heure. La référence thermique applique les poids de 26, 22, 8, 36 et 8 % après limitation de chaque valeur entre la deuxième plus basse moins 3 °C et la deuxième plus haute plus 3 °C.

Les 513 couples extraits concordent avec T et RR1 de H_74 au poste et à l’heure visés. On retient une **température observée** de −1 à +4 °C inclus à l’échéance. À cette heure et aux deux heures précédentes dans la période, FF doit être compris entre 0 et 2 m/s inclus et RR1 atteindre au moins 0,1 mm chaque heure, pour un cumul de 2 mm ou plus. Les créneaux se chevauchent. Le biais est la moyenne des différences prévision moins mesure.

| Poste | Heures | Jours | T observée moyenne | Référence moyenne | Biais | Référence trop chaude |
|---|---:|---:|---:|---:|---:|---:|
| Chamonix | 19 | 4 | +0,479 °C | +2,686 °C | +2,207 °C | 19 |
| Le Tour | 18 | 5 | −0,267 °C | +0,890 °C | +1,157 °C | 16 |
| Bonneville | 1 | 1 | +4,000 °C | +3,754 °C | −0,246 °C | 0 |

À Chamonix, les biais moyens des cinq modèles dans l’ordre indiqué sont +2,789, +1,753, +2,963, +2,011 et +1,689 °C. Les 19 heures se concentrent les 10, 11, 13 et 20 décembre. À Sallanches, Samoëns et Châtel, le vent validé manque sur les heures appariées. La seule heure de Bonneville ne permet aucune généralisation.

La sélection sur la température mesurée et le vent observé utilise des informations inconnues lors de la prévision. Cette référence historique ne rejoue ni la fusion opérationnelle complète ni les corrections de l’application. Les écarts ne mesurent donc pas le gain du nouveau calcul. La phase, la limite de neige et l’isotherme zéro ne sont pas archivés dans ces paires. Ces résultats ne justifient aucune correction fixe.

## Reproduction locale

Depuis la racine du dépôt, avec Python 3 et sa bibliothèque standard, exécuter `python3 validation/isothermie.py obs.csv.gz` pour la première étude. Ajouter le chemin de `pairs.json` en second argument pour le contrôle de décembre. Les fichiers de données restent hors du dépôt.

Pour former le tableau JSON, exporter la valeur de la colonne `pairs` de la requête de lecture suivante depuis une copie autorisée de l’historique couvrant les dates concernées. L’historique courant est glissant. Chaque ligne contient le jour, l’identifiant du poste et deux tableaux composés de l’heure UTC, de l’observation puis des cinq prévisions.

```sql
SELECT jsonb_agg(jsonb_build_array(d.day, s.site->>'id', t.v, r.v)
                 ORDER BY d.day, s.site->>'id', (t.v->>0)::int) AS pairs
FROM public.meteo74_learning AS d
CROSS JOIN LATERAL jsonb_array_elements(d.samples) AS s(site)
CROSS JOIN LATERAL jsonb_array_elements(s.site->'t1') AS t(v)
CROSS JOIN LATERAL jsonb_array_elements(s.site->'r1') AS r(v)
WHERE d.day BETWEEN DATE '2026-12-01' AND DATE '2026-12-28'
  AND s.site->>'id' IN ('74056001','74056005','74042003','74256001','74258002','74063002')
  AND t.v->>0 = r.v->>0
  AND (r.v->>1)::numeric >= 0.1
```
