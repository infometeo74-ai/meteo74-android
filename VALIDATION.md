# Météo74 0.10.21

26 décembre 2026 · Android 65. APK signé avec le certificat de la 0.10.20. 471 tests automatisés réussis. Pas d’essai sur téléphone physique.

## Neige et relief

Comparaison des versions 0.10.20 et 0.10.21 sur les mêmes données du 26 décembre. Modèle de 10 h UTC et 217 points récupérés à 10 h 32 UTC, dont 96 niveaux de domaines. Les valeurs calculées entre les postes ne sont pas des mesures de terrain.

Le contrôle parcourt 34 433 points du réseau de drainage. Pour évaluer la hausse, on descend de chaque point vers le premier point situé au moins 100 m plus bas, dans la limite de 35 mailles. On conserve les dénivelés de 100 à 200 m avec au moins 1 cm en aval dans les deux versions. Ces 6 791 comparaisons peuvent partager une partie du même trajet.

| Évolution de l’épaisseur en montant | 0.10.20 | 0.10.21 |
|---|---:|---:|
| Hausse stricte | 5 757 | 6 281 |
| Dont hausse de plus de 1 cm | 5 248 | 5 846 |
| Baisse de plus de 1 cm | 532 | 161 |

Un second contrôle relève la plus forte baisse par point par rapport aux 35 mailles en aval, avec un dénivelé strictement compris entre 20 et 300 m.

| Seuil dépassé | 0.10.20 | 0.10.21 | Nouveaux cas |
|---|---:|---:|---:|
| 3 cm | 601 | 215 | 23 |
| 5 cm | 410 | 144 | 5 |
| 10 cm | 212 | 68 | 4 |
| 20 cm | 35 | 3 | 0 |

Les six baisses de plus de 3 cm vers moins de 0,5 cm se concentrent autour de Gsteig, où le poste à 1 190 m indique 0 cm. La carte ne doit pas masquer un relevé plus faible en amont. Pour répéter ces contrôles, exécuter `node release/check-valleys.cjs model.json snow.json chemin/vers/ancienne-version/observations-field.js` avec les deux réponses du service et les sources de la version de référence.

Sur la grille de contrôle régionale de 200 m, on compare aussi les voisins nord et est avec moins de 50 m de dénivelé. Les écarts de plus de 10 cm passent de 3 520 à 2 069. Ceux de plus de 3 cm augmentent de 58 142 à 64 441. De petites variations restent donc plus fréquentes. Le premier calcul demande davantage de travail. Les profils de relief entre stations et mailles sont mis en cache pour les actualisations.

## Contrôle par retrait de postes

Chaque point non approximatif est retiré à son tour avec ses voisins à moins de 1 km et moins de 120 m de dénivelé. Sur les 195 points testés, l’écart absolu moyen passe de 22,22 à 18,53 cm et la médiane de 13,77 à 12,26 cm. Sur les 81 postes sous 1 500 m, la moyenne passe de 7,69 à 7,47 cm. Pour les 114 postes à partir de 1 500 m, elle passe de 32,55 à 26,39 cm. Le contrôle porte sur un seul instantané utilisé pendant le développement. Il ne garantit pas les mêmes performances à d’autres dates.

Certains points se dégradent en l’absence du poste. Aux Aiguilles Rouges, la simulation sans le relevé donne 147 cm contre 105 cm auparavant pour une mesure de 49 cm. Les mesures de la station gardent leur priorité quand elle est présente. Les 85 niveaux de domaines datés du jour sont conservés à leurs coordonnées et altitudes de référence.
