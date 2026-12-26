# Météo74 0.10.20

26 décembre 2026 · Android 64. 470 tests automatisés réussis. APK signé avec le même certificat que la version 0.10.19. Pas d’essai sur téléphone physique.

## Contrôle du relief régional

Le réseau de drainage est dérivé de la mosaïque Mapterhorn embarquée. La grille d’analyse de 200 m couvre la région des cartes. Les dépressions sont comblées pour déterminer le sens d’écoulement. Le calcul retient les axes qui recueillent au moins 5 km² de terrain avec plus de 65 m de relief local et écarte les dépressions profondes. Les petits vallons et les plaines peuvent donc rester hors de ce calcul. Les hauteurs des stations restent prioritaires.

Comparaison sur les mêmes données du 26 décembre, modèle de 09 h UTC et 218 points de neige. Pour chaque point, le contrôle remonte les écarts avec les 35 cellules successives en aval, en comparant uniquement les points séparés par un dénivelé de 20 à 300 m. Un point peut être compté dans plusieurs seuils. Les 34 433 points évalués sur le réseau embarqué sont des cellules de calcul, pas des stations. Le premier diagnostic exploratoire portait sur 34 439 points avec des chaînages légèrement différents.

| Baisse en montant | Sans correction régionale | Avec correction régionale | Nouveaux cas |
|---|---:|---:|---:|
| Plus de 3 cm | 933 | 628 | 14 |
| Plus de 5 cm | 736 | 414 | 0 |
| Plus de 10 cm | 398 | 212 | 0 |
| Plus de 20 cm | 105 | 41 | 0 |

Les baisses de plus de 3 cm vers moins de 0,5 cm passent de 46 à 1. Certaines baisses correspondent à des bulletins différents, par exemple entre Praz et Megève. D’autres persistent notamment à Pralognan. Le contrôle de continuité se reproduit avec `node release/check-valleys.cjs model.json snow.json` sur les réponses des services modèle et neige.

Sur 196 points de référence hors niveaux approximatifs, retrait successif du point et de ses voisins proches (moins de 1 km et moins de 120 m de dénivelé). L’écart absolu moyen varie de 22,18 à 22,14 cm et la médiane de 13,54 à 14,33 cm. Sur les 82 points sous 1 500 m, la moyenne varie de 7,75 à 7,72 cm. La continuité progresse sur cet instantané. Le contrôle ne démontre pas de gain général de précision.
