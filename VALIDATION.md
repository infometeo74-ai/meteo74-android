# Météo74 0.10.107

31 décembre 2026 · Android 151

## Actualisation des fiches et des cartes après minuit

- Relecture avec une ancienne fiche du 30 décembre à 12 h 15. Sur la version 0.10.106, en simulant 9 298 unités utilisées sur les 9 300 autorisées localement, la demande complète ne partait plus, même en appuyant sur Actualiser. Cette simulation reproduit le symptôme. Elle ne permet pas de déduire le niveau réel de consommation du téléphone concerné.
- Vérification des observations de 00 h 15 à Reignier-Ésery, Annecy et Chamonix. À Reignier-Ésery, pour le même point à 479 m, la requête courte et le bulletin complet renvoient les mêmes conditions avant prise en compte des stations. Les tests simulent aussi une prévision incomplète et une réponse tardive des modèles complémentaires.
- Sur une vue mobile simulée à Reignier-Ésery, budget local épuisé, la fiche du centre reprend les données de la carte Temps actuel de 00 h 15 sans appeler à nouveau le fournisseur. À une position décalée à 483 m, la grille de la carte et les stations permettent une estimation datée de 00 h 00. Les données de 00 h 15 reprennent le relais au retour du réseau. Contrôle du redémarrage hors ligne, de l’expiration des données et de la séparation des points d’altitudes différentes.
- Les plafonds restent inchangés. Le secours horaire porte la mention « Estimation » et ne modifie pas la date des observations. Lorsque les sources et les données de secours valides manquent, une valeur peut rester indisponible.

# Météo74 0.10.106

30 décembre 2026 · Android 150

## Neige sur le radar

- Sur une vue mobile simulée, relecture de sept grilles MétéoSuisse PRECIP de 22 h 55 à 23 h 25 locales. Le violet reste visible en cours de lecture et en pause. Le test retarde les modèles de 7,9 secondes et vérifie que la carte se complète sans action. Avec les modèles chargés, le point à 1 692 m indique 0,33 mm/h et « Neige probable ». La suppression de la grille fine laisse le modèle régional disponible. Son estimation peut différer localement de celle de la grille fine.
- Sans modèles ni masque de phase, au point à 1 797 m près du mont d’Arbois, l’image de 23 h 25 donne 0,54 mm/h et une neige probable. Les mesures du mont d’Arbois et du refuge des Prés concordent. Les stations retenues doivent précéder l’image de 30 minutes au plus. Un autre point à 1 692 m reste indéterminé sans modèle.
- Pour isoler le filtre d’intensité, relecture de 26 observations de neige en Haute-Savoie du 17 au 29 décembre, codes 70, 71 ou 73 des [observations de montagne Météo-France](https://meteofrance.s3.sbg.io.cloud.ovh.net/data/OBS/NIVOSE/nivo_2026.csv.gz). La phase est ici imposée à « neige ». Quinze échos franchissaient déjà 0,05 mm/h. Quatre autres atteignent les critères de continuité spatiale entre 0,02 et 0,04 mm/h à Lognan, La Clusaz, aux Contamines-Montjoie et au Tour Balme. Les sept zéros restent transparents. Ce test ne mesure pas la justesse du diagnostic de phase.
- Sur 138 couples station et image dont le pluviomètre indiquait un cumul horaire nul, deux échos franchissaient déjà le seuil pluie. Même en imposant une phase neige, le nouveau filtre n’en ajoute aucun. Les 12 sites du contrôle de 18 h 05 et de 18 h 20 restent sans écho visible à ces deux heures. Un cumul horaire nul ne permet pas à lui seul d’exclure des traces entre deux mesures.
- Vérification automatique du rendu fixe, des données d’animation et de la valeur au toucher pour un même écho à 0,03 mm/h sur deux versants de températures différentes. La tuile d’accueil conserve son seuil d’intensité. Les alertes ne sont pas modifiées.

# Météo74 0.10.105

30 décembre 2026 · Android 149

## Échos faibles sur le radar de Haute-Savoie

Relecture de 13 paires de grilles [OPERA DBZH](https://eumetnet.github.io/openradardata-documentation/1-ORD-API-overview/) et [MétéoSuisse PRECIP](https://opendatadocs.meteoswiss.ch/d-radar-data/d1-precipitation-radar-products) du 30 décembre, de 17 h 35 à 18 h 35 en France, toutes les cinq minutes. Le contrôle utilise les coordonnées exactes, la projection et le calcul du moteur mobile. Les deux captures sont comparées séparément aux observations de leur heure.

Les douze postes Météo-France du département dont le cumul horaire reçu couvrait les deux instants ont tous indiqué 0 mm. Le test retient chaque couple poste et balayage compris dans la fenêtre du cumul correspondant, borne de début exclue. Les grilles nationales, régionales et l’aperçu de l’accueil sont rejoués aux mêmes coordonnées.

| Échantillon | Équivalent OPERA ≥ 0,10 mm/h | Estimation régionale ≥ 0,10 mm/h |
| --- | ---: | ---: |
| 18 h 05 | 6 sur 12 | 0 sur 12 |
| 18 h 20 | 9 sur 12 | 0 sur 12 |
| Ensemble des passages couverts | 78 sur 138 | 1 sur 138 |

Au seuil visuel de 0,05 mm/h, deux des 138 comparaisons restent colorées, aucune aux deux instants ci-dessus. La nouvelle source conserve la bande vers Chalon-sur-Saône. Ce contrôle porte sur un épisode sec, avec plusieurs comparaisons par station. Une intensité instantanée et un cumul sur une heure sont deux grandeurs différentes. Un cumul nul peut inclure des traces sous la résolution du capteur.

À Genève-Cointrin, les quatre balayages de 20 h 25 à 20 h 40 le 19 décembre restent visibles pour 2,3 mm mesurés en vingt minutes. Sur la faible pluie du 22 décembre, de 11 h 45 à 12 h, deux des quatre balayages restent colorés pour 0,2 mm en vingt minutes. Source MétéoSuisse, PRECIP et SwissMetNet. Les traces restent consultables au toucher.

Les tests vérifient le maintien des zéros valides, le repli en cas de donnée absente, l’alignement temporel, le choix manuel, la comparaison inverse, la palette et les alertes sur deux balayages. Relecture dans Chromium mobile à 320 et 390 px avec les trames enregistrées, sans téléphone physique.

# Météo74 0.10.104

30 décembre 2026 · Android 148

## Lisibilité des écrans publics

- Paramètres refermés, les commandes, les rubriques et la version sont visibles sans défilement dans Chromium à 320 × 680 et à 390 × 852 px. Hauteurs mesurées de 571 et 594 px avec la taille de texte par défaut.
- Essais tactiles en clair et en sombre. Vérification des crédits, des pictogrammes, du réglage des statistiques après rechargement et des deux états du bouton de mise à jour. Test de l’accès privé avec un pont Android simulé.
- Vérification des douze types de tuiles et des détails de nuages bas par modèle, repliés à l’ouverture. Les alertes et les indications de données manquantes restent visibles. Les calculs météo sont inchangés.

# Météo74 0.10.103

30 décembre 2026 · Android 147

## Estimation de la fréquentation

L’accueil ne demande plus de participer. Un refus antérieur reste valable. Le réglage se trouve dans Paramètres, sous Statistiques d’utilisation. La mise à jour supprime l’ancien jeton local. Le serveur ignore les déclarations de l’ancienne version. Avant migration, le contrôle de la base a confirmé qu’aucune installation n’était enregistrée.

Chaque téléphone conserve temporairement la date et la version de son dernier comptage, sans identifiant permanent. Lorsqu’il revient, le compteur déplace une unité du groupe précédent vers le nouveau groupe. Les totaux d’un jour sont indépendants des groupes d’activité récente. Ainsi, si une installation revient le lendemain, les deux jours affichent une activité et la semaine compte une seule installation. Un changement de version le même jour modifie la répartition des versions sans augmenter la fréquentation. Aucun lien entre les deux groupes n’est conservé dans la base.

Les totaux restent estimatifs. Un appareil hors connexion, une réponse perdue, un refus et une réinstallation peuvent modifier les chiffres. En cas d’envoi incertain, l’application privilégie la prévention d’un double comptage. Le serveur ne peut pas vérifier l’unicité des déclarations sans identifiant. Le total représente les premières activités comptées dans la période conservée. Il ne permet pas de déduire le nombre de personnes ou de désinstallations.

## Contrôles de l’accès privé

- Sur base de test, les rôles ordinaires ne lisent pas les tables du compteur et ne peuvent pas lancer les procédures internes. Vérifications des retours dans les fenêtres de sept et trente jours, des changements de version et de la purge.
- L’accès privé requiert un téléphone associé et le code numérique, y compris au retour d’une validation biométrique. Le serveur rejette l’ancienne méthode. Cinq erreurs avec une clé d’activation valide bloquent la lecture pendant quinze minutes. Un code d’activation inconnu ne bloque pas le propriétaire.
- La protection locale utilise Android Keystore. La clé de déverrouillage biométrique exige une authentification forte à chaque utilisation. La fermeture, la mise en arrière-plan et le délai d’inactivité annulent la lecture. Le tableau n’est pas enregistré sur le téléphone.
- Tests Chromium à 320 et 390 px avec interface native simulée, tests Java avec réponses Android simulées, compilation Android et tests Node. L’essai du capteur physique sur téléphone reste à faire.

# Météo74 0.10.102

30 décembre 2026 · Android 146

## Participation aux statistiques

L’application attend un accord avant de produire un identifiant aléatoire sur l’appareil. Les refus et les suspensions ne génèrent aucune activité. Le serveur date la première participation et les jours actifs à l’heure de Paris. Les installations sont dédupliquées, y compris si la version change le même jour. Le retrait efface la participation et ses jours actifs à réception. Un envoi en retard est ignoré pendant quinze minutes après le retrait.

Le rapport présente les installations participantes conservées, les actives du jour et des sept et trente derniers jours, la courbe des actives et des nouvelles sur trente jours et la dernière version déclarée par chaque installation active sur trente jours. Les jours précédant le lancement de la mesure sont masqués. Les refus, les anciennes versions et les installations restées hors ligne limitent la couverture. Une réinstallation peut donner une nouvelle participation. Un client modifié peut fabriquer des déclarations. Les chiffres mesurent des installations volontaires et ne prouvent ni le nombre de personnes ni le nombre de téléchargements.

### Contrôles effectués

- Tests Node de la collecte, du refus, des reprises, du changement de version et de date, du contrôle d’accès et du verrouillage. Les mêmes tests se rejouent avec `node --test tests/*.test.cjs`.
- Tests Chromium à 320 et 390 px en thème clair et sombre avec données fictives. Vérification du premier jour sans activité, du graphique, du refus de lecture, du retour Android simulé, de la suspension et du délai de verrouillage.
- Base de test avec des rôles distincts et des dates situées de part et d’autre des limites de sept et trente jours. Contrôle du décompte distinct, du changement de version, de la purge et d’une requête retardée après retrait.
- En ligne, les rôles publics et les comptes ordinaires n’ont accès ni au schéma privé ni aux procédures. Un code absent ou incorrect ne renvoie aucune statistique. Deux déclarations de la même installation et un changement de version donnent une seule participation. Après retrait, le rapport complet retrouve son état initial, y compris après un nouvel envoi tardif de test.
- Aucune clé de lecture du rapport ni son empreinte dans les fichiers de l’APK. Le service vérifie l’accès avant de calculer les agrégats. Les procédures internes et les réponses ne transmettent pas les identifiants des installations au tableau de bord.

# Météo74 0.10.101

30 décembre 2026 · Android 145

## Hauteur de neige restante

Dans Prévisions, chaque heure de la carte Neige cumulée représente la neige tombée depuis le départ de la simulation et encore présente après fonte et tassement. Les centimètres peuvent diminuer même par temps froid. Dans un essai à −6 °C sans apport de chaleur, une chute initiale de 11,76 cm donne 8,34 cm après cinq jours. Les 10 mm d’eau restent dans la neige.

Le modèle mobile s’inspire de [Vionnet et al., 2012, Crocus](https://doi.org/10.5194/gmd-5-773-2012), sections 3.4, 3.9 et 3.10. Il simplifie le manteau en deux couches. Chaque heure, un douzième de la couche récente rejoint le fond. Une nouvelle chute après trois heures sèches enfouit toute la couche précédente. La masse de glace et d’eau liquide, l’épaisseur et le contenu en froid suivent ces transferts. Le tassement dépend de la charge, de la pente, de la densité, du froid et de l’eau liquide. Le réchauffement précède la fonte. L’eau retenue peut regeler sans créer de hauteur. L’excédent traverse la couche inférieure puis s’écoule.

La pente locale et l’horizon dans 36 directions modulent le soleil direct aux points de prévision. Le calcul utilise trois positions du soleil par heure, d’après les [équations NOAA](https://gml.noaa.gov/grad/solcalc/solareqns.PDF). L’effet dépend de l’ensoleillement fourni et s’annule à 500 m de dénivelé. Les profils sont ensuite interpolés sur la carte. La température interne évolue de façon approchée. Les échanges d’énergie complets, la transformation des grains et le transport par le vent restent hors du calcul.

Le partage pluie-neige conserve le volume d’eau accepté après limitation des pics entre modèles. La conversion standard de la neige tolère l’arrondi des données. Quand plusieurs familles annoncent des précipitations, les températures des scénarios neigeux sont pondérées par leur apport solide pendant la chute. La protection des fonds de vallée reste locale et évolue avec la météo.

### Résultats face à la version 0.10.100

Erreur absolue moyenne en centimètres. Les périodes peuvent se chevaucher.

| Données fournies au calcul | Durée | Périodes | 0.10.100 | 0.10.101 |
| --- | ---: | ---: | ---: | ---: |
| Météo observée, 11 postes | 24 h | 141 | 1,86 | 1,82 |
| Météo observée, 11 postes | 120 h | 249 | 3,52 | 2,53 |
| Modèles archivés, Chamonix et Vacheresse | 24 h | 561 | 0,422 | 0,424 |
| Modèles archivés, Chamonix et Vacheresse | 48 h | 181 | 0,397 | 0,398 |
| Modèles archivés, Chamonix et Vacheresse | 72 h | 180 | 0,564 | 0,579 |
| Modèles archivés, Chamonix et Vacheresse | 96 h | 169 | 0,757 | 0,772 |
| Modèles archivés, Chamonix et Vacheresse | 120 h | 174 | 0,917 | 0,927 |

**Météo mesurée.** Du 1er janvier 2025 au 28 décembre 2026, 11 postes de 452 à 1 611 m. Départ à 06 UTC sur sol nu, six heures d’historique, mesures horaires complètes de hauteur, température et précipitations, au moins 2 mm d’eau et température pondérée par les précipitations au plus égale à +3 °C. Le calcul utilise le vent et l’humidité disponibles. La hauteur observée sert au contrôle. Sur 92 périodes de cinq jours sans chevauchement au même poste, l’erreur passe de 3,21 à 2,57 cm. Ce résultat mesure l’évolution de la neige quand on connaît la météo de la période.

**Prévisions archivées.** Les séries horaires assemblent plusieurs simulations successives. Elles ne mesurent pas directement la qualité d’une prévision émise cinq jours auparavant. À 24 h, la référence est la neige fraîche. Au-delà, on compare la hauteur finale à partir d’un sol nu. Parmi les 174 périodes à cinq jours, les 23 avec neige observée à la fin donnent 9,22 cm mesurés en moyenne pour 7,20 cm de chute simulée avant pertes, puis 4,38 cm restants contre 4,58 cm auparavant. Certaines chutes sont donc déjà sous-estimées avant la fonte. En ne gardant que 58 périodes sans chevauchement par poste, dont neuf enneigées à l’arrivée, l’erreur passe de 0,82 à 0,79 cm. Le sens de la variation dépend de la sélection. Aucun gain général de précision des prévisions n’est établi.

Sources du contrôle du 30 décembre 2026, observations [horaires](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-horaires) et [quotidiennes](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-quotidiennes) de Météo-France sous Licence Ouverte 2.0 et [archives Open-Meteo](https://open-meteo.com/en/docs/historical-forecast-api) sous CC BY 4.0, adaptées par Météo74.

### Vérifications techniques

- Sur 34 profils de 240 heures et 201 altitudes, aucun stock négatif. L’écart maximal du bilan d’eau des couches reste inférieur à 0,000001 mm par pas avant encodage.
- Les tests du dépôt se lancent avec `node --test tests/*.test.cjs`. Ils couvrent notamment le tassement sans perte d’eau, la pluie, le regel, les ombres, les changements d’heure et le remplacement des séries enregistrées.
- Sous Chromium mobile à 320 et 390 px, les essais couvrent un démarrage sans données, une migration depuis la version précédente, un refus HTTP 429 et une réouverture hors ligne. Les 24 repères s’affichent à +24 h. La lecture avance à +25 h et le curseur atteint la dernière heure disponible. Le secours régional calcule ses 93 profils par petits groupes pour laisser la carte répondre aux gestes.

# Météo74 0.10.100

30 décembre 2026 · Android 144

## Redoux pluvieux et échelle de neige

Dans Prévisions, la carte Neige cumulée représente la neige nouvelle qui devrait subsister après fonte. Les couleurs de la légende et du rendu proviennent de la même palette. Elle atteint le noir à 150 cm et les chiffres restent libres de dépasser cette valeur. Les cartes Montagne gardent leurs propres échelles de 60 et 300 cm.

Le calcul conserve les chutes, les corrections de vallée, la température du sol et le terme thermique de la pluie. Seuls les scénarios où il pleut contribuent au vent utilisé pour le supplément de fonte. Le moteur estime séparément l’effet à chaque étage de 25 m. Le maximum ajouté est de 2,25 mm d’eau par degré et par jour. Il suppose un vent d’au moins 22 km/h, un redoux d’au moins +4 °C et une pluie établie. Le calcul conserve 80 % de l’indice de pluie douce d’une heure à l’autre. Chaque heure ajoute au plus deux unités selon la part liquide, la pluie et la température. Le supplément commence au-delà de deux unités, atteint sa pleine intensité à six et s’arrête avec la pluie. Il décroît sous 15 mm d’eau encore stockée, entre 700 et 1 150 m et entre +48 et +120 h. Le regel ou la disparition du stock efface la mémoire du redoux. Le tassement reste distinct de la fonte et n’est pas simulé.

### Comparaisons avec la version 0.10.99

- **Scénario contrôlé** — À 550 m, sur 20 cm de neige nouvelle représentant 25 mm d’eau, six heures à +5 °C avec 2 mm/h de pluie et 20 km/h de vent laissent 13,69 cm contre 15,16 cm auparavant. Vent calme, air à +0,5 °C ou pluie de 0,3 mm/h, testés séparément, laissent les résultats antérieurs inchangés.
- **Vacheresse** — Sur onze journées avec hauteur initiale positive, aucune neige fraîche relevée et au moins 1 mm de précipitations à +2 °C ou plus à la fois dans les relevés horaires voisins et dans les données modélisées, cinq cumulent au moins 10 mm dans les deux séries. Dans un essai à densité constante de 250 kg/m³, en initialisant exceptionnellement le stock avec la hauteur mesurée, l’erreur absolue moyenne à 24 h passe de 1,63 à 1,48 cm sur ces cinq journées et de 2,11 à 2,04 cm sur les onze. Les cinq épisodes donnent également une erreur moyenne plus faible aux autres densités testées, de 150 à 400 kg/m³ par pas de 50. Le résultat varie par épisode. Du 23 au 24 novembre 2025, sur 28 cm initiaux, le calcul laisse 20,11 cm contre 21,10 cm auparavant pour 15 cm relevés. Du 4 au 5 janvier 2025, il laisse 11,70 cm contre 11,94 pour 14 cm relevés.
- **Sensibilité** — Sur 45 périodes de six heures à Chamonix, au Bouchet, à Évian et à Usinens avec neige initiale mesurée et au moins 2 mm de précipitations par temps doux, l’erreur absolue moyenne à densité de 250 kg/m³ reste de 0,97 cm au centième près. Le vent manque sur certains sites. Ces essais utilisent la neige totale, dont la densité exacte est inconnue. Les changements de hauteur incluent aussi le tassement et d’éventuels déplacements de neige. La carte ne compte jamais la couche initiale dans le cumul prévu.
- **Rejeu habituel** — Les chutes brutes sont identiques sur les 1 265 fenêtres historiques de Chamonix et Vacheresse. Sur 561 périodes de 24 h, l’erreur absolue moyenne reste de 0,422 cm. Les hauteurs finales restent identiques sur les 181, 180 et 169 périodes de deux, trois et quatre jours. Sur 174 périodes de cinq jours, un seul cas change, du 19 au 24 novembre 2025 à Vacheresse. La couche déjà sous-estimée passe de 3,27 à 3,25 cm pour 15 cm mesurés. L’erreur moyenne à cinq jours passe de 0,91646 à 0,91657 cm. Les fenêtres se chevauchent et les archives combinent des sorties successives de modèles.
- **Écran et mise à jour** — Contrôle tactile dans Chromium à 320 et 390 px, lecture, curseur, reprise hors ligne, données de secours et passage de la version 0.10.99 à la version 0.10.100 en cas de refus HTTP 429 simulé. Le fond de carte externe est désactivé dans ces essais. Les 1 025 tests Node passent, notamment les tests du cumul et du rendu dans les fichiers forecast-snow, forecast-reserve, snow-layer et forecast-refresh.

Sources des essais du 30 décembre 2026, [observations quotidiennes](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-quotidiennes) et [horaires](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-horaires) de Météo-France, Licence Ouverte 2.0, et [archives Open-Meteo](https://open-meteo.com/en/docs/historical-forecast-api), CC BY 4.0, adaptées par Météo74. Les coefficients sont des hypothèses de calcul. Ces quelques épisodes ne prouvent pas un gain généralisé en Haute-Savoie.

# Météo74 0.10.99

30 décembre 2026 · Android 143

## Rétablir la carte Neige cumulée

La capture du 31 décembre à 15 h, échéance +24 h, montre le message de repli de la fiche en haut et des tirets sur toute la carte. Le code HTTP reçu sur le téléphone est inconnu. Dans Chromium mobile, une simulation de refus HTTP 429 sur la version 0.10.98 reproduit ces deux symptômes après une mise à jour depuis la 0.10.97 ou un changement d’heure. Dans les deux cas, des séries valides existaient encore. Le changement de version ou d’heure les excluait toutes. Une mise à jour partielle pouvait aussi écraser les séries longues.

La carte retient désormais les dernières séries compatibles dans une réserve séparée. Tous les points affichés ont le même départ. Les heures de début et de fin sont celles de la prévision retenue. La carte informe du recours à une prévision enregistrée et de la disponibilité partielle du secours. Une donnée absente reste distincte d’une hauteur de zéro. Les calculs de fonte et la correction des vallées sont inchangés.

## Vérifications

- **Écran signalé** — Échec simulé du fournisseur principal, aucun cumul enregistré et réponse réelle du service de secours du 30 décembre à 15 h 57, heure de Paris. Les 93 profils atteignent +24 h. Les 24 repères de la vue initiale sont chiffrés. Le bouton de lecture avance à +25 h. La série s’arrête à +226 h dans cette réponse. Les intervalles de six heures commencent à +65 h.
- **Hors connexion** — Après fermeture et réouverture une heure plus tard, la réponse MET Norway conservée est recalculée au nouveau départ. Une série déjà cumulée garde son heure d’origine. Le passage 0.10.97 et 0.10.98 vers 0.10.99 conserve respectivement les 85 et 93 profils simulés quand ils sont disponibles.
- **Stockage saturé** — Avec 4,1 millions de caractères déjà présents, le stockage synchrone a refusé la copie complète. La copie IndexedDB a permis le redémarrage hors ligne et la navigation jusqu’à +239 h sur une série synthétique de dix jours.
- **Retour du service** — Deux appels seulement ont atteint la source principale dans le scénario de refus au démarrage. Avec un délai de reprise annoncé de 160 s, aucun nouvel appel à +155 s, puis récupération des 93 profils à +165 s. En régime normal simulé, les 93 points sont disponibles au premier chargement. Les comparaisons couvrent successivement 12, 48, 84 et 93 points après trois avancées de 61 s de l’horloge.
- **Contrôle logiciel** — 1 018 tests Node, contrôle TypeScript des trois fonctions concernées et essais Chromium mobile. Ces contrôles portent sur le chargement, le calcul et le rendu. Ils ne mesurent pas la précision météorologique de la prévision de secours. Aucun essai physique sur le téléphone de l’utilisateur.

Lancer `node --test tests/*.test.cjs` pour rejouer les tests du dépôt. Les tests de la réserve, de la conversion horaire, des quotas et du cache serveur utilisent des données locales. La réponse météo du jour ne fait pas partie de l’application.

# Météo74 0.10.98

30 décembre 2026 · Android 142

## Neige prévue au fond des vallées alpines

Les deux versions ont été rejouées sur les mêmes données horaires du 30 décembre à 15 h, heure de Paris. Les réponses [Open-Meteo](https://open-meteo.com/en/docs) ont été recueillies en plusieurs lots pendant cette heure. Les 34 emplacements disponibles couvrent tous les poids des lieux comparés ci-dessous. La carte évalue la neige nouvelle qui reste après fonte, hors manteau initial. Les centièmes servent à comparer les calculs.

| Lieu | Altitude | 4 janvier 2027, midi, version 0.10.97 | Même échéance, version 0.10.98 |
|---|---:|---:|---:|
| Magland | 505 m | 0 cm | 1,11 cm |
| Sallanches | 555 m | 0 cm | 2,34 cm |
| Chamonix | 1 036 m | 20,89 cm | 24,94 cm |
| Les Houches | 1 010 m | 29,88 cm | 32,01 cm |
| Samoëns | 704 m | 5,70 cm | 6,36 cm |
| La Clusaz | 1 028 m | 39,54 cm | 40,98 cm |
| Annecy | 449 m | 0 cm | 0 cm |
| Bonneville | 451 m | 0 cm | 0 cm |

La version précédente estimait que les chutes successives fondaient intégralement à Magland et à Sallanches. À Sallanches, l’indicateur de sol restait vers +3,7 °C pendant plusieurs heures de gel. La nouvelle version refroidit progressivement la surface de contact au fond des vallées abritées. Le redoux laisse de nouveau zéro dans les deux communes le 5 janvier à 15 h. Le vent, l’ensoleillement et la pluie limitent la protection. Les prévisions évolueront avec les prochaines sorties.

Sur 34 points de fond de vallée entièrement couverts entre Cluses et Chamonix, 33 estimations augmentent et une diminue de 0,17 cm. À 45,9524° N et 6,6300° E vers 530 m, le calcul passe de 0,06 à 1,93 cm. À 45,9140° N et 6,8510° E vers 1 019 m, il passe de 19,61 à 23,64 cm. Quatre autres points plus au nord-est ont une couverture incomplète et sont écartés. Ces essais vérifient le comportement de la carte. Les quantités du 4 janvier sont encore inconnues.

## Contrôle rétrospectif

Le protocole de [rejeu](validation/replay-snow.cjs) et les entrées sont ceux de la version 0.10.97 décrits plus bas. Les séries de [Météo-France](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-quotidiennes) concernent CHAMONIX-OBS et VACHERESSE AUXI. Les [archives d’Open-Meteo](https://open-meteo.com/en/docs/historical-forecast-api) assemblent des sorties successives. Elles servent à contrôler le calcul horaire. Une séquence de 120 heures ainsi reconstruite ne mesure pas la qualité d’une prévision faite à cinq jours. Les périodes se chevauchent.

| Sélection | Cas | Erreur absolue moyenne 0.10.97 | Erreur absolue moyenne 0.10.98 |
|---|---:|---:|---:|
| 24 h, tous les jours | 561 | 0,434 cm | 0,422 cm |
| 24 h, neige mesurée | 75 | 3,12 cm | 3,02 cm |
| 24 h, janvier à mars 2025 | 177 | 0,281 cm | 0,285 cm |
| 120 h, sol nu au départ | 174 | 0,926 cm | 0,917 cm |
| 120 h, neige mesurée à la fin | 23 | 6,14 cm | 6,04 cm |
| 120 h, Chamonix | 26 | 1,246 cm | 1,233 cm |
| 120 h, Vacheresse | 148 | 0,870 cm | 0,861 cm |

À partir de 1 cm prévu, les cas détectés passent de 38 à 41 sur 75 en 24 h, puis de 10 à 11 sur 23 en 120 h. Le nombre d’excès atteignant 1 cm sur sol mesuré nu reste de trois en 24 h et deux en 120 h. Certains excès augmentent en hauteur. Le gain moyen est limité et l’erreur augmente légèrement sur janvier à mars 2025 en 24 h. Ces séries ne valident pas directement Magland et Sallanches.

## Portée et limites

Le mécanisme de refroidissement s’appuie sur les [travaux d’Unterstrasser et Zängl](https://doi.org/10.1256/qj.05.158) et [l’étude locale de l’isothermie](validation/2026-12-30-isothermie.md). Les paramètres restent empiriques. Chaque famille utilise son propre refroidissement résiduel quand la baisse de limite est déjà établie. La correction conserve le bilan d’eau et protège les situations verglaçantes. Le maintien d’une couche mince dépend aussi du vent et du contact avec le sol. Les tests couvrent les interruptions de l’historique, le retour du vent, le soleil et la pluie douce.

La carte passe de 85 à 93 profils en mode neige. Le nouveau profil bas de Passy utilise l’altitude du relief embarqué à 45,917° N et 6,725° E, soit 591 m. À cet emplacement, le relief se distingue du point communal à 693 m. Les 19 profils additionnels conservent individuellement plus de 90 % de leur poids au point de calcul sur un champ uniforme. Les données supplémentaires augmentent le volume transféré. Les autres cartes conservent leurs listes.

# Météo74 0.10.97

30 décembre 2026 · Android 141

## Cumul de neige en basse et moyenne montagne

Le calcul 0.10.96 comptait plusieurs fois le manque de confiance dans la phase. Une pluie classée comme telle par le modèle repoussait d’abord la limite au-dessus du village. Le déplacement partiel de cette limite pouvait ensuite ramener à presque zéro une fraction solide pourtant plausible. La version 0.10.97 applique la confiance à la proportion d’eau solide avant de la convertir en altitude. La densité change la hauteur obtenue pour cette eau. La chaleur d’un scénario pluvieux déjà incluse dans la température d’ensemble pèse moins une seconde fois quand d’autres modèles prévoient de la neige. Une pluie généralisée conserve sa fonte.

### Même météo en entrée, même relief, même échéance

Rejeu des 18 profils [Open-Meteo](https://open-meteo.com/en/docs) enregistrés pour la version précédente. Ils couvrent tous les poids de la carte aux deux emplacements. Heures de Paris, neige nouvelle restante après fonte au 4 janvier 2027 à midi.

| Départ du 30 décembre | Lieu | Altitude | 0.10.96 | 0.10.97 |
|---|---|---:|---:|---:|
| 14 h | La Clusaz | 1 028 m | 23,40 cm | 39,18 cm |
| 14 h | Chamonix | 1 036 m | 11,18 cm | 21,21 cm |
| 15 h | La Clusaz | 1 028 m | 23,33 cm | 39,54 cm |
| 15 h | Chamonix | 1 036 m | 10,95 cm | 20,89 cm |

Les centièmes servent au contrôle. Les deux requêtes peuvent partager des sorties de modèles. Le profil de La Clusaz conserve 94,1 % du poids au village. Aucun montant ni seuil par commune ne cible les 40 cm. Le 4 janvier est encore à venir. À 14 h, les profils directs à 555 m à Sallanches, à 449 m à Annecy et à 451 m à Bonneville restent à zéro à cette échéance. Le profil de Megève monte de 49,77 à 68,64 cm. Une surestimation locale reste possible.

### Contrôle sur des périodes passées

Les [relevés quotidiens Météo-France](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-quotidiennes) de Haute-Savoie, sous Licence Ouverte 2.0, ont été téléchargés le 30 décembre 2026. Deux postes ont une longue série de neige fraîche avec des zéros renseignés, CHAMONIX-OBS à 1 043 m et VACHERESSE AUXI à 790 m. Seuls les contrôles qualité 0 ou 1 sont retenus, aux coordonnées et à l’altitude du poste. Les absences restent inconnues.

Le [descriptif Météo-France](https://static.data.gouv.fr/resources/donnees-climatologiques-de-base-quotidiennes/20260603-085232/climatologie-donnees-quotidiennes-descriptif-20260603.pdf) distingue la neige fraîche HNEIGEF du jour J, encore présente le lendemain à 06 UTC, de NEIGETOT06, hauteur totale le matin à 06 UTC. Pour le contrôle de cinq jours, le manteau total mesuré doit être nul au départ. On compare au manteau mesuré à la fin, sans additionner les relevés intermédiaires. Le tassement, les déplacements par le vent et les erreurs des modèles peuvent contribuer aux écarts.

Les [archives horaires d’Open-Meteo](https://open-meteo.com/en/docs/historical-forecast-api) assemblent les premières heures de sorties successives. Ces essais évaluent le calcul du bilan au point, avec le relief embarqué, sans correction par station. Ils ne mesurent pas la fiabilité d’une prévision émise cinq jours auparavant. Les périodes peuvent se chevaucher et les deux postes subir la même perturbation. Les grilles suisses absentes début 2025 sont laissées manquantes.

| Durée et sélection | Cas | Avec neige mesurée | Erreur absolue moyenne 0.10.96 | Erreur absolue moyenne 0.10.97 |
|---|---:|---:|---:|---:|
| 24 h, tous les jours | 561 | 75 | 0,476 cm | 0,434 cm |
| 24 h, neige mesurée uniquement | 75 | 75 | 3,46 cm | 3,12 cm |
| 24 h, contrôle séparé janvier à mars 2025 | 177 | 16 | 0,278 cm | 0,281 cm |
| 120 h, tous les départs admissibles | 174 | 23 | 0,949 cm | 0,926 cm |
| 120 h, Chamonix | 26 | 4 | 1,084 cm | 1,246 cm |
| 120 h, Vacheresse | 148 | 19 | 0,925 cm | 0,869 cm |
| 120 h, neige mesurée uniquement | 23 | 23 | 6,45 cm | 6,14 cm |

Sur les 486 journées à zéro, trois simulations atteignent 1 cm ou plus dans chaque version. Sur les 151 périodes de cinq jours finissant à zéro, il y en a deux dans chaque version et leur hauteur augmente. Le biais moyen sur cinq jours passe de −0,65 à −0,52 cm. Seuls 10 des 23 cas positifs atteignent 1 cm prévu dans chaque version. À Vacheresse, 50 cm étaient mesurés le 21 novembre 2025, contre 14,2 puis 16,8 cm simulés depuis le 16. À Chamonix, le 30 mars 2026, 0 cm étaient mesurés, contre 8,9 puis 10,6 cm simulés depuis le 25. Le résultat moyen cache donc des sous-estimations persistantes et des excès, avec trop peu de cas pour conclure à un gain à Chamonix sur cinq jours ou extrapoler à toute la Haute-Savoie.

### Reproduire le contrôle

Utiliser Node, Python 3 et Pillow, le fichier Q_74_latest-2025-2026_autres-parametres.csv.gz et un fichier par mois de l’API Historical Forecast, en UTC. Les mois vont de janvier à mars 2025, de novembre 2025 à mars 2026 puis du 1er novembre au 28 décembre 2026 inclus. Les sorties de chaque mois couvrent du premier jour au premier jour du mois suivant inclus, sauf la dernière qui s’arrête le 28 décembre. Le script supprime les recouvrements et réserve deux heures après chaque fin de période pour le plafonnement de l’épisode.

- latitude=45.923333,46.315333 et longitude=6.867333,6.673333, elevation=1043,790, timeformat=unixtime
- models=meteofrance_arome_france,icon_seamless,gfs_seamless,meteoswiss_icon_ch1,meteoswiss_icon_ch2,ecmwf_ifs025,meteofrance_arome_france_hd,best_match
- hourly=temperature_2m,precipitation,snowfall,rain,showers,weather_code,wind_speed_10m,snowfall_height,freezing_level_height,wet_bulb_temperature_2m,relative_humidity_2m,sunshine_duration,snow_depth,soil_temperature_0cm,soil_temperature_6cm

Passer les fichiers JSON dans l’ordre chronologique. Les mêmes entrées servent aux deux versions, en changeant le chemin du répertoire web. Le répertoire de référence provient du commit 932c2022c79034e4395c6d99c429e8649dde0b16. Les archives peuvent évoluer.

```sh
node validation/replay-snow.cjs app/src/main/assets/web Q_74.csv.gz archives/*.json
DAYS=5 node validation/replay-snow.cjs app/src/main/assets/web Q_74.csv.gz archives/*.json
```

# Météo74 0.10.96

30 décembre 2026 · Android 140

## Chamonix et La Clusaz, cumul net prévu au 4 janvier 2027

Les deux versions ont été rejouées sur les mêmes réponses horaires d’[Open-Meteo](https://open-meteo.com/en/docs) et le relief de l’application. Les requêtes utilisent les coordonnées et altitudes de la carte. Les 18 emplacements téléchargés couvrent la totalité des poids utilisés pour ces deux points. Les relevés du 4 janvier ne sont pas encore disponibles. Le tableau compare le calcul et l’interpolation, sans établir de gain de précision météorologique.

| Départ en heure de Paris | Échéance | Version | Chamonix, 1 036 m | La Clusaz, 1 028 m |
|---|---|---|---:|---:|
| 30 décembre à 14 h | 4 janvier à 12 h | 0.10.95 | 7,04 cm | 41,41 cm |
| 30 décembre à 14 h | 4 janvier à 12 h | 0.10.96 | 11,18 cm | 23,40 cm |
| 30 décembre à 15 h | 4 janvier à 12 h | 0.10.95 | 7,07 cm | 41,59 cm |
| 30 décembre à 15 h | 4 janvier à 12 h | 0.10.96 | 10,95 cm | 23,33 cm |

Les centièmes servent à vérifier le calcul. Ces deux requêtes successives peuvent partager les mêmes sorties de modèles. Elles ne constituent pas deux épisodes indépendants.

### Effet géographique

Dans la première comparaison, Les Villards-sur-Thônes, à 765 m, fournissait 85,4 % du poids de La Clusaz. Le calcul donnait 2,89 cm au point des Villards et 43,62 cm sur ce même profil à 1 028 m. La Clusaz évaluée directement avec le moteur 0.10.95 donnait 5,43 cm. Une partie de l’écart venait donc de l’extrapolation verticale sur 263 m. Le profil de La Clusaz représente désormais 94,1 % du poids à son emplacement. Chamonix conserve 98,4 % de son profil. Les Houches et Le Grand-Bornand bénéficient également de leur propre point de calcul, sans ajouter de marqueurs à la carte Temps. Les six voisins de la grille initiale restent disponibles en secours.

### Phase des précipitations et fonte

Un zéro dans la colonne neige peut être une décision binaire. Les [grilles suisses](https://open-meteo.com/en/docs/meteoswiss-api) utilisent la limite native et l’altitude du lieu. La [documentation ICON](https://open-meteo.com/en/docs/dwd-api) décrit la limite à partir de la température humide. [Froidurot et al., 2014](https://doi.org/10.1175/JHM-D-13-073.1) étudient le rôle de la température et de l’humidité dans les Alpes suisses. [Fehlmann et al., 2018](https://dendrolab.ch/wp-content/uploads/2018/10/Fehlmann_et_al_2018.pdf) obtiennent des seuils de 0,3 et 0,8 °C de température humide dans leur échantillon. Une probabilité d’occurrence ne donne pas une fraction de neige au cours d’une heure.

Le calcul utilise 0,55 °C comme centre expérimental d’une transition verticale. Il tient compte de la limite propre au modèle, du vent, de l’épaisseur de la couche chaude et de l’isotherme zéro en fin d’heure. Deux familles humides doivent concorder et au moins un profil doit présenter des indices de neige, d’isothermie ou d’une couche de fusion mince. Les grilles suisses partagent un vote. Les paramètres et la forme de la transition sont des hypothèses à valider localement.

Pour le départ à 14 h, les profils directs calculent 18,37 cm de chute et 7,33 cm de fonte à Chamonix, contre 28,05 cm et 5,25 cm à La Clusaz. Les valeurs sont arrondies séparément avant affichage dans cette note. L’interpolation de la carte intervient ensuite. Les taux de fonte et les coefficients de conversion des modèles sont inchangés. Le 2 janvier, la température humide moyenne pondérée par les précipitations prévues est de +0,44 °C à Chamonix et de −0,12 °C à La Clusaz. Les moyennes portent sur les 24 intervalles terminés de 1 h à minuit, aux poids de la carte avant plafonnement des épisodes.

### Contrôles

Le nouveau calcul laisse les profils de Sallanches, Bonneville, Annecy et Faverges-Seythenex à 0 cm au 4 janvier à midi dans le premier rejeu. Les scénarios de contrôle couvrent 36 sites sur dix jours. Les 9 504 contrôles complémentaires sur 22 sites vérifient l’absence d’apport en cas de pluie chaude, de précipitations interrompues, de pluie verglaçante et de profils incomplets. Les tests de non-régression de `tests/forecast-valley-air.test.cjs` et `tests/forecast-snow.test.cjs` vérifient la transition, les heures sèches, le redoux, la continuité de la série et le poids des points locaux à altitude égale. Dix essais en navigateur mobile simulé couvrent aussi le chargement partiel et le fonctionnement hors ligne.

# Météo74 0.10.95

30 décembre 2026 · Android 139

## Cumul de neige nouvelle jusqu’à dix jours

La carte garde une seule quantité, la hauteur estimée de neige nouvelle encore présente à l’heure choisie, après fonte. Le bilan en eau passe d’une heure à l’autre sans remise à zéro à minuit. Il ne récupère aucune neige passée lors d’une actualisation. Les données archivées ne permettent pas de reconstituer tous les profils des modèles et l’état du sol du téléphone. Les comparaisons ci-dessous sont des simulations sur le relief embarqué, à conditions identiques entre versions. Elles évaluent le comportement du calcul et ne mesurent pas son erreur par rapport aux observations.

### Plusieurs jours de chutes et de fonte

Essai sur 36 localités, 16 scénarios de 240 heures chacun, soit 138 240 heures simulées. Les grilles régionales sont retirées progressivement. Dans le cas ci-dessous, les six dernières heures de chaque journée opposent IFS à +3 °C avec 2 mm/h de pluie et les autres familles disponibles à +0,3 °C avec 1 mm/h d’eau sous forme de neige. Entre les épisodes, l’air est sec à −0,5 °C. Chaque case présente le cumul net en centimètres aux coordonnées de la localité, avant interpolation de la carte.

| Localité et version | 24 h | 48 h | 72 h | 120 h | 168 h | 240 h |
|---|---:|---:|---:|---:|---:|---:|
| Chamonix, 0.10.94 | 1,08 | 1,62 | 2,26 | 3,38 | 4,17 | 5,34 |
| Chamonix, 0.10.95 | 2,50 | 4,20 | 5,68 | 8,34 | 10,52 | 13,74 |
| Sallanches, 0.10.94 | 1,89 | 3,12 | 4,19 | 5,65 | 6,45 | 7,63 |
| Sallanches, 0.10.95 | 2,97 | 5,01 | 6,83 | 9,84 | 11,99 | 15,21 |

Le calcul pondère désormais le supplément de fonte dû à la pluie par la part liquide prévue à chaque niveau. Dans le cas témoin de redoux après douze heures de neige à −2 °C, la hauteur restante à Sallanches à 72 h est de 13,32 cm au sec et de 7,25 cm sous 2 mm/h de pluie. Les deux cumuls atteignent zéro avant la fin de la simulation. Dans le cas de sept épisodes froids sans redoux, les deux versions gardent 67,49 cm à 240 h à Chamonix et à Sallanches.

### Durée et relief

Avec le profil de référence de la version 0.10.94 décrit plus bas, une pluie régulière de 2 mm/h sous vent de 2 km/h restait intégralement liquide pendant 24 h. Le calcul tient maintenant compte de l’eau des heures humides successives du même modèle, sans exiger deux heures intenses consécutives. Les seuils de la réponse à une pluie durable et la confiance à longue échéance restent expérimentaux. La chaleur déjà perdue dans le modèle est déduite. La quantité maximale d’eau disponible ne change pas.

Dans l’essai de douze heures à 4 mm/h commençant à H+133, la version précédente arrêtait tout effet d’isothermie à H+120. Le nouveau calcul donne au moins 0,5 cm à H+144 dans 16 des 36 sites. Aucun apport au point en cas de vent à 28 km/h ou d’isotherme zéro à 850 m au-dessus du village. Le contrôle complémentaire de 22 sites et 12 situations défavorables sur 12 h, avec trois modes de calcul, n’a détecté aucun faux cumul sur ces 9 504 cas.

### Actualisation et contrôles

Les cinq heures précédentes de chaque grille alimentent seulement le diagnostic de l’épisode en cours. Un décalage d’horodatage, du vent ou une coupure sèche interrompent la continuité. Les horaires de la prévision et les échéances des modèles restent inchangés. Quand une limite manque, les deux grilles suisses comptent pour une seule famille. L’appui d’une grille régionale diminue à l’approche de son expiration, y compris dans le contrôle des pics isolés.

Un essai en navigateur mobile simulé retarde le relief de 1,2 s et fait échouer la comparaison des modèles. Les 82 profils de secours utilisent le relief chargé. Auparavant les 82 pouvaient être enregistrés sans relief. Les essais de non-régression figurent dans `tests/forecast-snow.test.cjs` et `tests/forecast-valley-air.test.cjs`. La comparaison automatique des prévisions et des observations partage le moteur Android. La validation de la neige réelle sur plusieurs épisodes reste nécessaire.

# Météo74 0.10.94

30 décembre 2026 · Android 138

## Isothermie sous les précipitations

L’[étude Chamonix et Le Tour](validation/2026-12-30-isothermie.md) sépare deux vérifications. La première décrit les mesures du 1er janvier 2025 au 30 novembre 2026. La seconde porte sur la référence à 24 h et les observations de décembre 2026. Les cinq modèles ont chacun un biais moyen chaud pour les 19 heures retenues à Chamonix. Ce petit échantillon ne mesure pas le gain de la nouvelle version. Il manque en particulier les profils verticaux prévus au moment des épisodes.

### Calcul

La [description de MétéoSuisse](https://www.meteosuisse.admin.ch/dam/jcr%3A304a8b74-4f3e-4d03-a624-8028bec30eff/isothermie-ou-le-parcours-dun-flocon-de-neige.pdf) distingue la fusion en altitude et l’évaporation. On ne rajoute pas de refroidissement indépendant par évaporation. Pour une colonne saturée et isolée à gradient de 6 °C/km, [Unterstrasser et Zängl, 2006, équation 4 et tableau 1](https://elib.dlr.de/50027/1/fulltext.pdf) donnent une quantité d’eau fondue qui varie avec le carré de la hauteur H de l’isotherme zéro au-dessus du fond. Les [essais ICON sur cinq épisodes alpins, ICAM 2017, O-10.1](https://vedur.org/wp-content/uploads/2017/08/oral-abstractsbook.pdf) montrent que les modèles peuvent déjà simuler une partie ou la totalité du refroidissement. Ces expériences ne classent pas les versions actuelles des modèles.

Pour la prévision, le calcul prend comme échelle 0,0000194 × H² mm, avec H en mètres. Par prudence il retient au minimum 200 m et l’épaisseur suggérée par la température humide. Il utilise jusqu’à six heures du même modèle, au plus 6 mm par heure et 38 % du cumul liquide pondéré. Les heures anciennes pèsent moins. La contribution croît sur les trois premières heures, diminue avec la ventilation et l’arrivée d’air chaud et disparaît si la couche dépasse l’abri du relief. Les quantités horaires des modèles restent intactes. Les effets du froid piégé et de la fusion ne s’additionnent pas. Ces choix de calcul restent expérimentaux. La pluie mesurée ne suffit pas à quantifier la neige fondue en altitude.

### Essais sur le relief embarqué

Dans le scénario de pluie initiale à Sallanches (555 m), les six grilles donnent +1,8 °C, une température humide de +1,5 °C, 4 mm/h, une limite à 120 m au-dessus du site et un isotherme zéro à 350 m au-dessus. Sol à +0,5 °C. La pluie commence à la première heure de prévision.

| Configuration | H+1 | H+2 | H+3 | Phase à H+3 |
|---|---:|---:|---:|---|
| 0.10.93, vent de 2 km/h | +1,8 °C | +1,8 °C | +1,8 °C | Pluie |
| 0.10.94, vent de 2 km/h | +1,6 °C | +1,0 °C | +0,7 °C | Pluie et neige |
| 0.10.94, vent de 24 km/h | +1,8 °C | +1,8 °C | +1,8 °C | Pluie |

À Chamonix, le même scénario abrité atteint +0,5 °C à H+3. Les témoins de Thonon-les-Bains, Annemasse et Genève gardent +1,8 °C. Ces simulations ne donnent aucune mesure de température ni d’enneigement réel.

Sur 22 sites, les 12 scénarios sans apport neigeux au point ont été contrôlés pendant 12 h, en comparaison multimodèle, en secours et sur grilles brutes. Les 9 504 contrôles ne montrent aucun faux cumul. Les essais incluent la pluie interrompue, le redoux, la couche chaude en altitude, la pluie verglaçante et des champs absents. Les tests de régression de `tests/forecast-valley-air.test.cjs` couvrent aussi les grilles décalées, le vent AROME HD, les traces solides et les extrêmes journaliers.

## Météo74 0.10.93

30 décembre 2026 · Android 137

## Neige et redoux en fond de vallée

Les essais suivants utilisent le relief embarqué et des scénarios horaires synthétiques identiques pour les six grilles. Ils vérifient la réaction de la prévision à un changement de conditions. Les références sur Passy-2015 et l’isothermie citées en 0.10.92 motivent les mécanismes. Les amplitudes et les durées choisies restent à valider sur des épisodes observés.

### Abaissement en cours de précipitations

On impose +1,6 °C, une température humide de +1,3 °C, un vent de 2 km/h et 2 mm/h dont 20 % solides. La limite du modèle est à 80 m au-dessus du village, son isotherme zéro à 310 m au-dessus. On relève le premier niveau du profil, par pas de 25 m, où le gain net atteint 0,05 cm en une heure. Cet indicateur de tenue après fonte diffère de l’altitude des premiers flocons.

| Profil | Première heure | Sixième heure en 0.10.92 | Sixième heure en 0.10.93 |
|---|---:|---:|---:|
| Sallanches | 600 m | 575 m | 500 m |
| Magland | 550 m | 525 m | 450 m |
| Chamonix-Mont-Blanc | 1 075 m | 1 050 m | 975 m |

À Sallanches avec 30 km/h de vent, ce niveau reste à 600 m à la sixième heure. Dans un essai distinct, une pluie soutenue peut précéder le mélange. Une interruption ou un signal de pluie verglaçante bloque la progression. La pluie seule sous vent fort reste liquide même sans comparaison et avec une limite annoncée 1 m sous le point.

### Redoux

À Sallanches (555 m), les six premières heures sont à −4 °C. Puis les grilles passent à +2 °C, sans soleil ni pluie. Avec 2 km/h de vent, la température prévue au village passe à −0,9 °C à la première heure du redoux, −0,5 °C à la troisième, +0,1 °C à la sixième et +1,4 °C à la douzième. Avec 30 km/h elle atteint immédiatement +2 °C. Les témoins de Cordon et de Thonon-les-Bains restent à +2 °C.

Dans la variante avec 10 mm d’eau sous forme de neige la première heure froide et un redoux à +4 °C, la perte à Sallanches sur les six premières heures du redoux atteint 1,37 cm par vent calme et 2,17 cm par vent fort. La version précédente donnait 2,17 cm dans les deux cas.

### Contrôles de régression

Sur douze localités, sept scénarios sans apport neigeux au village ont été rejoués pendant douze heures avec et sans comparaison, ainsi que sur les grilles brutes. Aucun des 3 024 contrôles horaires n’a détecté de faux cumul. Le fichier `tests/forecast-valley-air.test.cjs` vérifie aussi le changement de jour, les lacunes horaires, le relief, les précipitations liquides et verglaçantes et la dissipation du froid. Le contrôle automatisé utilise désormais 49 points de relief pour chacun de ses 18 postes. Les observations actuelles et les relevés de neige restent inchangés.

## Météo74 0.10.92

30 décembre 2026 · Android 136

## Prévision de neige dans les vallées

La carte de neige utilise 82 profils au maximum. Les huit points ajoutés sont des prévisions aux coordonnées des communes. Les relevés des stations et la carte du manteau existant restent inchangés.

### Vérification géographique

Sur le relief embarqué `alps.bin`, tous les profils ont reçu une valeur témoin constante de 2 cm. On porte ensuite un seul profil à 3 cm et on mesure la variation au point visé. Les valeurs suivantes expriment l’influence de ce profil dans ce test. Elles ne mesurent ni la probabilité de neige ni l’erreur par rapport à une observation.

| Lieu testé | Profil dont on augmente la valeur de 1 cm | 0.10.91 | 0.10.92 |
|---|---|---:|---:|
| Flumet | Les Villards-sur-Thônes | 33,90 % | 0,02 % |
| La Giettaz | Les Villards-sur-Thônes | 42,45 % | 0,06 % |
| Abondance | Saint-Jean-d’Aulps | 68,27 % | 0,13 % |
| Magland | Samoëns | 23,95 % | 0,06 % |
| Praz-sur-Arly | Les Contamines-Montjoie | 50,70 % | 0,46 % |

À Praz-sur-Arly, Megève et Flumet pèsent ensemble 93,4 % dans ce test. À Sallanches, le profil local reste prédominant avec 95,44 %. Sur 68 972 points de coupe à altitude constante, autour de 43 localités, les profils synthétiques compris entre 3 et 13 cm n’ont produit aucune lacune. L’écart maximal entre deux points distants de 50 m atteint 0,18 cm. En retirant les huit nouveaux profils, une couche uniforme de 2 cm reste uniforme sur les 43 localités.

### Contrôles de comportement

Le calcul atténue les profils séparés par un relief supérieur de 90 à 430 m aux deux extrémités, sur un couloir étroit. La réduction atteint au maximum 88 %. Le poids varie continûment avec la distance et la hauteur de la crête. Les seuils restent à évaluer avec des observations de neige. La représentation du froid piégé s’appuie sur les mécanismes étudiés dans [la vallée de l’Arve pendant Passy-2015](https://doi.org/10.1002/qj.3776). Le refroidissement lié à la persistance des précipitations s’inspire de [l’explication de l’isothermie par MétéoSuisse](https://www.meteosuisse.admin.ch/dam/jcr%3A304a8b74-4f3e-4d03-a624-8028bec30eff/isothermie-ou-le-parcours-dun-flocon-de-neige.pdf). Ces sources ne fournissent pas les seuils choisis pour l’application.

La simulation de pluie seule donne zéro au niveau des huit profils. Dans un scénario limite où seule La Giettaz reçoit de la neige et atteint 95,39 cm à H+240, la carte calcule 0,046 cm à Flumet, sous le seuil d’affichage. Une fine couche partagée reste visible. Une forte ventilation prévue par AROME HD peut couper la correction locale même si la grille AROME principale donne peu de vent. Les essais de fonte à +0,5 °C restent couverts dans `tests/forecast-snow.test.cjs`.

### Vérification Android

Les 963 tests automatisés passent. Seize scénarios sous Chromium mobile (320 et 412 px) couvrent notamment le glissement, la lecture, les réponses retardées, les profils isolés ou manquants, le changement de date et la réouverture hors ligne. La simulation complète conserve les 82 profils jusqu’à H+240. Dans le scénario d’accès direct, les points tiennent en sept lots par source. Un profil de vallée isolé s’estompe jusqu’à 18 km même si aucun autre profil ne répond. Les 285 ressources web du paquet et les signatures Android v2 et v3 ont été vérifiées. Ces simulations ne remplacent ni une installation physique ni des relevés de neige.

## Météo74 0.10.91

30 décembre 2026 · Android 135

## Fonte proche de zéro et comparaison des modèles

Le rejeu avec le relief embarqué porte sur 1 677 couples lieu-heure. Les réponses du 29 décembre couvrent 239 heures comparables à Sallanches, Megève et Magland. Celles du 30 couvrent 240 heures à Thonon, Plaine-Joux, aux Brasses et à Chamonix. Ce contrôle compare les calculs des versions 0.10.90 et 0.10.91 aux indications des modèles disponibles. Il ne mesure pas l’erreur en centimètres sur le terrain.

| Situation dans les prévisions archivées | Heures | Hausses d’au moins 0,05 cm en 0.10.90 | En 0.10.91 |
| --- | ---: | ---: | ---: |
| Précipitations sans neige annoncée | 536 | 7 | 0 |
| Au moins deux familles, toutes à 0,05 cm de neige ou plus | 124 | 124 | 124 |
| Au moins trois familles, une seule atteint 0,05 cm dans un intervalle de deux heures de part et d’autre | 209 | 64 | 27 |

Sur les 512 heures où la pluie et les averses expliquent au moins 95 % du volume de chaque modèle humide sans neige, le cumul n’augmente jamais. Parmi les 24 autres heures sans neige annoncée, un écart de 0,01 cm subsiste à Plaine-Joux au cours d’une heure où la répartition des précipitations est incomplète. Les réponses archivées des quatre points du 30 décembre n’incluent pas les températures du sol. Le calcul utilise alors l’historique thermique.

### Simulations reproductibles

Dans `tests/forecast-snow.test.cjs`, une couche de 7 cm est soumise pendant six heures à une température de l’air constante de +0,5 °C. Les modèles s’accordent sur les conditions. La perte est de 0,10 cm sans soleil avec une température humide de −1 °C, de 0,26 cm en air saturé sans pluie et de 0,44 cm en air saturé sous 3 mm/h de pluie. Sous la même pluie à +2 °C, la perte atteint 1,75 cm. Ces exemples illustrent la sensibilité du calcul et ne fixent aucun taux de fonte à une température donnée.

Pour un épisode de 12 mm dont 1 % seulement sous forme solide à +0,5 °C, le test donne 0 cm après la fonte contre 8,36 cm dans la version précédente. Par −6 °C et vent de 2 km/h, une chute de 12 mm entièrement solide donne 11,38 cm, qu’elle soit simultanée ou décalée de deux heures de part et d’autre entre les cinq familles simulées. Les calculs gardent les horaires individuels. La pluie verglaçante ne produit aucun dépôt de neige à l’altitude du point sur huit altitudes testées pendant 240 heures.

### Vérification Android

Les 959 tests automatiques passent. Les 284 ressources web de l’APK signé correspondent aux sources. La signature a été vérifiée avec le certificat existant. Dix-sept scénarios mobiles sous Chromium, en 320 ou 412 pixels, couvrent notamment le curseur, la lecture, les données manquantes, le changement de jour, le relief différé et le mode hors ligne. Les 74 profils du test de charge restent disponibles à H+240 après réouverture sans connexion. Ces contrôles utilisent des écrans simulés. L’installation sur appareil physique reste à vérifier.

## Météo74 0.10.90

30 décembre 2026 · Android 134

## Tenue des faibles chutes sur le relief

Les 950 tests automatiques passent. Les ressources de l’APK signé ont été contrôlées dans Chromium sur des écrans mobiles simulés de 320 et 412 px. Les 17 scénarios incluent le geste tactile, la lecture, les données manquantes, le changement d’heure hors connexion, un épisode très humide et le chargement tardif du relief. Les 74 points restent exploitables sur 240 h dans le scénario de forte charge. Aucune requête météo supplémentaire pendant le balayage. Aucun essai sur appareil physique.

### Rejeu des données conservées

Les réponses du 30 décembre à 10 h pour Thonon, Plaine-Joux, les Brasses et Chamonix représentent 960 heures de prévision. Elles ne contiennent pas les nouvelles colonnes de température du sol. Le rejeu exerce donc le calcul de secours. La sauvegarde et la relecture conservent les 960 profils.

À Thonon, le profil à 425 m conservait entre 0,1475 et 0,79 cm de H+82 à H+146 dans la version 0.10.89. Sur ces mêmes 65 heures, la version 0.10.90 calcule 61 zéros et 4 valeurs comprises entre 0,01 et 0,03 cm, sous le seuil d’affichage de 0,05 cm inchangé. Cette comparaison porte sur la prévision ponctuelle avant interpolation horizontale. Elle ne démontre pas à elle seule une amélioration par rapport à la neige réellement tombée.

### Simulations avec température du sol et vent

Dans le secteur de Plaine-Joux à 1 250 m, une même faible chute laisse 0,32 cm à H+7 puis H+18 sur sol froid. Sur sol doux ou après une pluie douce, le cumul redescend à zéro. Le scénario de sol doux conserve de la neige à 2 600 m et une nouvelle chute à 1 250 m peut tenir à H+20. À Chamonix, dans une simulation de précipitations mixtes sur le relief embarqué à 1 037 m, le calcul donne 7,87 cm après six heures par vent faible de 2 km/h et 5,46 cm avec 35 km/h. Un chargement du relief retardé de 6,2 secondes restitue les mêmes valeurs. Les tests complémentaires couvrent 126 combinaisons de température et de hauteur initiale, 35 profils de terrain et sept échéances de pondération.

### Portée des comparaisons de modèles

La [comparaison de précipitations du 30 novembre au 27 décembre](validation/2026-12-29-pluie.csv) porte sur 29 postes de 375 à 1 611 m. À +24 h, AROME a la plus petite erreur absolue moyenne de quantité des modèles individuels testés, à 0,101 mm/h. À +72 h, IFS a le meilleur indice de détection CSI individuel, à 0,407, tandis que GFS obtient la plus petite erreur de quantité à 0,128 mm/h. La médiane donne moins d’erreurs mais sous-estime les totaux. Les poids retenus sont des choix de calcul qui conservent les mailles régionales. Les archives ne classent pas la neige au sol, la fonte ni CH1. Les coefficients de sol et de vallée demandent encore une validation par observations.

## Météo74 0.10.89

30 décembre 2026 · Android 133

## Neige prévue heure par heure

Les 943 tests automatiques passent. La prévision garde une seule carte. À chaque heure, les précipitations solides alimentent la neige nouvelle et la fonte réduit le stock en eau et la hauteur en centimètres. Les contrôles couvrent les 240 heures, le changement d’heure, la distinction entre une lacune et une heure sèche, le retour du froid et la reprise des chutes après fonte complète.

À 1 200 m, on part de 28 cm de neige simulée à 0 °C. La température atteint la consigne à la fin de la première heure puis reste constante. La pluie indiquée est appliquée pendant tout le créneau.

| Température cible | Pluie (mm/h) | Reste après 2 h | Reste après 6 h |
| --- | --- | --- | --- |
| 0 °C | 0 | 28,0 cm | 28,0 cm |
| +2 °C | 0 | 27,7 cm | 27,0 cm |
| +6 °C | 0 | 27,2 cm | 25,1 cm |
| +6 °C | 0,5 | 27,0 cm | 24,3 cm |
| +6 °C | 2 | 26,7 cm | 23,4 cm |
| +6 °C | 8 | 26,5 cm | 22,4 cm |

Ces scénarios vérifient la sensibilité du calcul. Les coefficients restent à étalonner avec des mesures de terrain. Le manteau déjà présent avant la prévision et le tassement sont exclus.

Le rejeu des réponses du 30 décembre à 10 h, heure de Paris, pour Thonon, le plateau de Plaine-Joux, la pointe des Brasses et Chamonix donne 240 profils horaires par lieu. Les 1 632 comparaisons aux huit anciennes échéances et aux 51 niveaux de chaque lieu restent sous le cumul brut à l’arrondi près ou lui sont égales. La restitution des profils après sauvegarde locale est identique.

Les ressources de l’APK signé ont été vérifiées dans Chromium en simulation mobile, sur 320 px en thème clair et sur 412 px en thème sombre. Les neuf essais avec météo simulée couvrent le glissement tactile, la lecture et la pause, les flèches, minuit et le changement d’année, H+240, les bulles, le zoom, la sortie de l’écran, le cache hors connexion et les données manquantes. La date et les valeurs sont mises à jour une fois la nouvelle image prête. Le test de glissement attend la fin de ce rendu et vérifie que le champ affiché correspond à la dernière demande. Les 14 requêtes initiales pour 74 points restent au même nombre pendant le défilement. Aucun essai sur téléphone physique.

## Météo74 0.10.88

30 décembre 2026 · Android 132

## Prévisions et cumuls de neige selon l’altitude

Les 933 tests automatiques passent. Les nouveaux contrôles portent sur l’onglet initial, les huit durées de cumul, la première heure à inclure, les changements d’heure, la distinction entre zéro et absence de prévision, les unités, la phase de chaque modèle, les grilles suisses, l’expiration d’AROME, les extrêmes isolés et l’interpolation sur le relief embarqué.

Les fichiers de l’APK signé ont été testés dans Chromium mobile en mode sombre à 412 pixels et en mode clair à 320 pixels. Les deux formats ouvrent Temps, y compris avec l’ancienne préférence pour les températures. Les essais couvrent les changements de carte et d’échéance, le zoom, le recentrage, les bulles de ville et de terrain et la réouverture hors ligne dans la même heure. Les valeurs sont conservées malgré l’absence des tuiles en ligne. Aucun essai sur appareil physique.

À Plaine-Joux sur le relief embarqué à 1 256 m, le scénario simulé donne 20 cm sur 24 h. Une hausse de 80 % des précipitations des modèles comparés, à prévision principale inchangée, fait passer l’affichage à 36 cm. Le scénario sec donne 0 cm. En coupant seulement la comparaison, la prévision de secours donne 19 cm et porte la mention de source unique. La suppression de la quatrième heure partout rend le cumul indisponible. Ces chiffres sont des données de test.

Les réponses horaires reçues pour Thonon, le plateau de Plaine-Joux, la pointe des Brasses et Chamonix à partir de 10 h, heure de Paris, ont aussi été rejouées sur le moteur signé. Les huit horizons étaient calculables aux quatre points, avec au moins deux familles sur les premières 24 heures de chaque série. Ce contrôle vérifie la lecture et la combinaison des modèles. La précision des cumuls futurs reste à confronter à la neige effectivement tombée.

## Météo74 0.10.87

30 décembre 2026 · Android 131

## Enneigement des versants sans relevé

Les versions 0.10.86 et 0.10.87 sont comparées à données constantes, avec les fichiers des APK signés, le relief embarqué et la grille de 10 h, heure de Paris. Les coordonnées de la capture ne sont pas connues. Les trois points ci-dessous reproduisaient l’affichage de 2 cm sur la crête des Voirons. Les valeurs sont calculées à 1 345 m avec les données récupérées à 10 h 24 et les 100 bulletins du répertoire.

| Latitude N | Longitude E | 0.10.86 | 0.10.87 |
| --- | --- | ---: | ---: |
| 46,22129° | 6,35460° | 2,4 cm | 9,5 cm |
| 46,21788° | 6,35822° | 2,4 cm | 9,0 cm |
| 46,21248° | 6,35977° | 2,3 cm | 8,9 cm |

Le domaine indique 10 cm à Plaine-Joux (1 250 m) et 25 cm à la Chaîne d’Or (1 200 m) comme estimations. La pointe des Brasses figure à 40 cm à 1 503 m. Ces valeurs restent attachées à leur site. La carte et les fiches concordent à l’arrondi pour les 117 points d’altitude du département, dont neuf associés à un bulletin et 108 à la carte. Le calcul du voisinage ne dépend d’aucun nom de lieu.

Avec les données de 10 h 05, sur 51 points des Voirons entre 1 335 et 1 355 m, la médiane passe de 2,05 à 7,85 cm. Sur les 114 345 points du contrôle départemental au pas d’environ 200 m, 1 417 hauteurs affichées augmentent. Aucun passage du seuil de 0,5 cm dans un sens ou dans l’autre. Aucun changement à l’arrondi sur les 65 085 points sous 1 100 m ni sur les 15 930 points de creux. Les 663 points entre 780 et 820 m près de Thonon et Évian restent sous 0,5 cm. Les 56 références récentes et précisément localisées, dont neuf zéros, sont conservées.

Sur 462 profils verticaux de 42 niveaux, aucune baisse supplémentaire de plus de 0,1 cm par pas de 5 m. Sur 131 560 couples de points voisins séparés de 20 m de dénivelé au moins, quatre nouvelles baisses dépassent 1 cm en montant, avec un maximum de 1,58 cm. L’exposition et les obstacles changent aussi entre ces emplacements.

Le contrôle par retrait successif de 32 groupes sur les données de 10 h 24 conserve une erreur absolue moyenne de 24,56 cm sur 54 références toutes altitudes confondues. Sept références positives restent sous 0,5 cm après retrait de leur groupe. Ce contrôle ne montre pas de gain global de précision. La hauteur réelle sur la crête sans capteur reste inconnue.

Les 925 tests automatiques passent. Les essais sous Chromium mobile en 320 et 412 pixels avec les ressources signées couvrent les cartes et les fiches des Brasses et des Moises. Le toucher du premier point affiche 9 cm à 1 344 m sur le relief embarqué et précise qu’il s’agit d’une estimation sans relevé sur place. Les prévisions ponctuelles sont simulées. Aucun essai sur appareil physique.

## Météo74 0.10.86

30 décembre 2026 · Android 130

## Reliefs voisins et contrôle départemental

Comparaison des versions signées 0.10.85 et 0.10.86 avec la grille de 10 h, heure de Paris, les 254 entrées du service neige récupérées à 10 h 05, les 100 bulletins et le relief embarqué. Aucun cache de prévisions propre à un téléphone. La comparaison porte sur des estimations et ne constitue pas un relevé de terrain.

Au Signal des Voirons, par 46,230387° N et 6,3552221° E, le calcul à 1 476 m passe de 1,64 à 6,14 cm. À 1 479 m il passe de 1,64 à 6,21 cm. Le contrôle sous Chromium mobile montre 6 cm sur le relief de secours à 1 458 m et signale l’absence de mesure voisine à cette altitude. Les valeurs au mont Forchat et à la pointe de Brantaz passent respectivement de 4,76 à 13,77 cm et de 1,39 à 4,36 cm sur le relief embarqué.

La grille dans le contour départemental comprend 114 345 points au pas de 0,0018° en latitude et 0,0026° en longitude. Les 942 changements de hauteur affichée sont des hausses. Aucun franchissement du seuil de 0,5 cm. Aucun chiffre modifié sur les 65 085 points sous 1 100 m, les 15 930 points encadrés de deux flancs au moins 170 m plus hauts à 1,5 km, ni les 35 462 points déjà à 20 cm ou davantage. Ces ensembles se recoupent. Les 663 points entre 780 et 820 m près de Thonon et Évian restent sous 0,5 cm.

Sur 55 références récentes dédoublonnées dont 9 zéros, la carte conserve toutes les valeurs arrondies aux postes. Le contrôle distinct par retrait de 33 groupes donne une erreur absolue moyenne de 23,09 cm pour les deux versions, toutes altitudes confondues. Sept références positives restent sous le seuil de 0,5 cm quand leur groupe est retiré. Le test ne démontre donc aucun gain global de précision ce matin. Les estimations sur les crêtes sans capteur restent à confronter à des observations indépendantes.

Les 923 tests automatiques passent. Les essais mobiles sur les ressources signées couvrent les cartes et les fiches en 320 et 412 pixels, avec les bulletins de 9 h et de 10 h, y compris les ouvertures non renseignées. Les prévisions ponctuelles sont simulées. Aucun essai sur appareil physique.

## Météo74 0.10.85

30 décembre 2026 · Android 129

## Neige au sol autour de Thonon et sur les versants voisins

Comparaison des ressources des APK signés 0.10.84 et 0.10.85 sur les mêmes entrées du matin du 30 décembre. Grille ICON-CH1 de 9 h, heure de Paris, relevés récupérés à 9 h 36 et relief embarqué. Aucun cache de prévisions propre à un téléphone.

Entre 46,27° et 46,43° N et 6,26° et 6,68° E, le maillage de contrôle retient 663 points entre 780 et 820 m. Le nombre d’estimations atteignant 0,5 cm passe de 171 à 0. Le centimètre d’Évian à 725 m subsiste au poste. Un essai distinct avec deux mesures concordantes conserve de la neige à basse altitude. Cette comparaison porte sur le calcul, sans observation indépendante à chacun des 663 points.

Sur la montée de Chaîne d’Or à la Pointe des Brasses, le bulletin donne 25 cm à 1 200 m et 40 cm à 1 503 m. À 1 280, 1 336 et 1 387 m, les estimations passent de 31,6 / 21,9 / 33,1 cm à 29,0 / 31,8 / 34,3 cm. Aux Moises, le foyer à 1 075 m reste distinct des trois relevés du 27 décembre à La Frastaz, Trécout et au mont Forchat. La valeur de 0 cm de Trécout apparaît dans le résumé.

Autour des Moises, entre 46,25° et 46,32° N et 6,41° et 6,56° E, le pas du contrôle est de 0,0015° en latitude et 0,002° en longitude. La comparaison porte sur les altitudes non arrondies du relief embarqué. Dans la tranche de 1 100 à moins de 1 200 m, les 549 points restent sous 0,5 cm. Entre 1 200 et moins de 1 300 m, 220 points sur 274 atteignent désormais ce seuil contre aucun auparavant. Entre 1 300 et moins de 1 400 m, le nombre passe de 0 à 115 sur 115. Avec les mêmes entrées, la hauteur estimée passe de 0 à 1,11 cm au mont d’Hermone, et de 0,41 à 1,61 cm au Signal des Voirons. Les essais synthétiques contrôlent une vallée sèche de 500 m de profondeur, une grande crête, deux relevés du même domaine, un zéro récent et un bulletin périmé.

Les 920 tests automatiques passent. Essais de la carte et des fiches de l’APK signé sous Chromium mobile en 320 et 412 pixels, modes clair et sombre, avec bulletins rejoués et prévisions ponctuelles simulées. Aucun essai sur appareil physique.

## Météo74 0.10.84

30 décembre 2026 · Android 128

## Bulletins de montagne

Le contrôle de 9 h 10, heure de Paris, couvre les 116 fiches. Cent bulletins distincts alimentent 102 fiches. Praz de Lys et Sommand partagent un bulletin par pratique. Quatorze sites nordiques hors Haute-Savoie proposent les prévisions sans bulletin d’exploitation.

Les quatre groupes ont répondu au passage de contrôle. Sur 41 fiches alpines de Haute-Savoie, 37 présentaient au moins une hauteur récente, 35 une information d’ouverture du jour. Sur 23 fiches de fond, ces nombres étaient respectivement de 10 et 21. Les hauteurs peuvent provenir d’un bulletin antérieur daté. Un résultat absent ne prouve ni la fermeture ni l’absence de neige.

La consultation de LiftRadar à 9 h a amorcé le cache horaire des Brasses avec son validateur HTTP. La liste et le détail ont renvoyé 25 cm à Chaîne d’Or et 40 cm à la Pointe, ainsi que 2 pistes sur 19 et 3 remontées sur 11 au passage du fournisseur à 8 h 21. À Plaine-Joux, 10 cm à 1 250 m et 3 pistes de fond sur 8. L’essai distinct de Praz de Lys–Sommand a conservé les pistes de la carte locale et les relevés de Lumiplan. Le bulletin de Praz-sur-Arly a fourni 12 pistes sur 26 et 6 remontées sur 11.

Essais des ressources de l’APK signé sous Chromium mobile en 320 et 412 pixels, modes clair et sombre, avec bulletins rejoués et températures simulées. Vérification des altitudes, crédits et affichages alpin et nordique. Aucun essai sur appareil physique.

## Météo74 0.10.83

30 décembre 2026 · Android 127

## Relevés et secours horaire

Sur le lot du 30 décembre à 8 h 38, le rejeu de quatre tableaux horaires a fourni les cumuls de 8 h à Cercier, Contamine-sur-Arve, Novel et Sallanches. Dans ces quatre cas la valeur publiée était de 0 mm. L’heure de fin est indépendante de la mesure de température. Au Couvercle, le relevé de 8 h contenait −0,9 °C, 39 % et 3 km/h. Le relevé de 6 h des Aiguilles Rouges était périmé, donc écarté. Le rejeu du 29 décembre à 23 h 04 a préservé à Annecy–Meythet le bulletin complet de 22 h 48 face au METAR de 23 h.

Les essais sous Chromium mobile à 320 et 412 pixels avec les ressources de l’APK signé ont vérifié le filtre départemental, les alertes par mesure, les fenêtres des thermomètres, le vent seul et la liste des postes en différé. Ces essais utilisent des captures rejouées et des interruptions simulées. Les connecteurs nécessitant une clé ont été testés sur des réponses synthétiques. Le test du registre StatIC vérifie notamment le refus des fiches CC BY-NC.

## Météo74 0.10.82

29 décembre 2026 · Android 126

## En-tête transparent

Le fond de page reste visible derrière le logo de l’accueil personnalisé et les titres des autres onglets. Les contrôles dans Chromium mobile avec les fichiers de l’APK signé ont porté sur les six onglets, le défilement, l’ouverture d’une fiche et le retour à l’accueil. Les deux configurations de l’accueil ont été comparées à la version 0.10.81 à 320 pixels en mode clair et à 412 pixels en mode sombre, avec des données météo simulées. Les emplacements du logo, des commandes et du contenu sont inchangés. Les 883 tests automatiques passent.

## Météo74 0.10.81

29 décembre 2026 · Android 125

## Sommand, Praz de Lys et stations météo

Les essais mobiles sous Chromium avec les fichiers de l’APK signé ont vérifié la migration du favori vers Praz de Lys, l’ajout de Sommand, le redémarrage, la recherche en alpin et en fond, le tableau de bord personnalisé et l’affectation des webcams. Les quatre fiches réutilisent deux bulletins communs, un par pratique. L’illustration de Sommand est la photo de Mieussy. Les essais de navigation sur 320, 390 et 412 pixels utilisent des réponses météo simulées.

À 22 h 18 et à 22 h 23, le service de production a livré 64 températures de moins de 90 minutes dans le département. Le détail comprend 34 Météo-France, 12 FFVL, 10 CREA Mont-Blanc et 8 Sensor.Community. Le lot régional a signalé un retour partiel de LiveStation. Au contrôle suivant à 22 h 24, le service a livré les 64 températures sans réseau manquant. Ces effectifs dépendent de la fraîcheur des observations.

Les deux températures horaires de [Nivôse](https://www.data.gouv.fr/datasets/donnees-dobservation-du-reseau-sol) datent de 22 h locales lors de ces contrôles. Les valeurs publiées par Météo Nord-Pas-de-Calais aux [Aiguilles Rouges](https://www.meteo-npdc.fr/observations-meteo/74056405) et au [Couvercle](https://www.meteo-npdc.fr/observations-meteo/74056421) ont aussi été comparées au fichier départemental des observations horaires. Les quatorze valeurs entre minuit et 6 h locales concordent avec les heures UTC correspondantes. Le contrôle automatique dépend du format de la page et écarte les horaires ambigus.

Le lot OpenWindMap a renvoyé 26 balises distinctes aux deux contrôles. Les dates ont évolué entre les appels. Pour Marlens et la pointe de Pelluaz, les coordonnées du registre FFVL ont suppléé une localisation GPS non confirmée. La sélection sur la carte de vent et de rafales, la recherche par commune, le filtre départemental, le retour aux thermomètres et le déroulement des mesures différées ont été testés sur 320 et 412 pixels avec les réponses capturées en production.

Les 14 postes en différé proviennent du [fichier horaire Météo-France](https://www.data.gouv.fr/datasets/6569b4473bedf2e7abad3b72). Aucun ne contribue au temps actuel. Les 20 nouveaux liens Weather Underground ont été contrôlés le 29 décembre entre 22 h 05 et 22 h 10. Les positions des capteurs sont cohérentes avec les communes annoncées et les altitudes IGN à 13 m près. La qualité des capteurs privés et l’unicité des sites entre réseaux ne sont pas garanties.

Les 883 tests Node passent. La vérification Deno des fonctions d’observation, d’audit et de mise à jour passe également.

## Météo74 0.10.80

29 décembre 2026 · Android 124

## Nuages bas après le coucher du soleil

À 17 h 15, les trois favoris ouverts dans la version 0.10.79 ne déclenchaient aucune requête satellite. La sélection des points à vérifier dépendait de la nébulosité, de l’humidité et des minutes de soleil estimées dans l’heure précédente. À Magland, cette durée était déjà nulle. Un essai en HTTPS avec l’origine de la WebView a permis de reproduire le problème et de vérifier que les deux services satellite répondaient.

La version 0.10.80 consulte aussi le produit visible Cloud Type ou le produit infrarouge Night Microphysics de l’imageur FCI. Les deux satellites ont des cadences différentes. L’application consulte leurs catalogues séparément. Elle examine les pixels aux alentours du lieu et conserve le ciel du modèle si un signal exploitable contredit le dégagement. La couleur d’une image composite n’est pas une mesure de visibilité au sol. Le brouillard givrant, les précipitations et les très faibles visibilités restent protégés.

| Commune | Affichage reproduit en 0.10.79 à 17 h 15 | Relecture en 0.10.80 à 17 h 15 | Essai en direct en 0.10.80 à 17 h 30 |
|---|---|---|---|
| Megève | Peu nuageux | Nuit dégagée | Nuit dégagée |
| Sallanches | Éclaircies | Nuit dégagée | Nuit dégagée |
| Magland | Nuages bas | Nuit dégagée | Nuit dégagée |

Les horaires sont ceux de Paris. À 17 h 15, la relecture utilise les masques de 16 h 45 et 17 h, et l’image infrarouge de 16 h 50. Annecy, Genève, Thonon-les-Bains et Reignier-Ésery gardent leurs nuages bas. À 17 h 30, les deux derniers produits effectivement reçus pour le ciel datent de 17 h. Les trois pictogrammes sont concordants sur les favoris, les fiches et la carte. Ces essais vérifient l’affichage et les échanges réseau. Ils ne constituent pas une observation au sol dans chaque commune.

Pendant les essais, une requête pour Sallanches a reçu le statut HTTP 429 lors de l’ouverture simultanée des trois favoris. L’application limite désormais à trois les requêtes simultanées vers le service de prévision. À 17 h 30, les six réponses Open-Meteo et les cinq réponses satellite ont toutes reçu le statut 200. Les autres services étaient isolés pendant cet essai. Les images régionales en cache sont réutilisées au démarrage et expirent indépendamment des prévisions. Quand une requête de carte ramène encore la même estimation, elle conserve le résultat de la comparaison des modèles de la fiche.

Les 862 tests Node, les 12 scénarios de navigation cartographique et les 10 scénarios de disponibilité des images passent. Les relectures des données de 16 h 45 et 17 h confirment la transition du soleil à la lune dans les trois communes, sans changement des températures ni des prévisions. L’alignement et les signatures Android v2 et v3 de l’APK ont été contrôlés. Les essais mobiles ont été réalisés sous Chromium avec l’interface extraite de l’APK signé. Aucun essai sur téléphone physique.

## Météo74 0.10.79

29 décembre 2026 · Android 123

## Vérification du ciel actuel

Les données Open-Meteo de 16 h 45 et les masques de nuages EUMETSAT MSG des 16 h 15 et 16 h 30 ont été rejoués dans l’interface de l’APK signé. Toutes les heures sont locales. Le tableau distingue le modèle brut, l’ancien affichage reproduit et le nouveau. Les durées de soleil couvrent les quatre quarts d’heure terminés à 16 h 45.

| Commune | Code | Visibilité estimée | Soleil estimé | Ancien affichage | Nouvel affichage |
|---|---:|---:|---:|---|---|
| Megève | 45 | 2 160 m | 2 371 s | Brouillard | Ciel dégagé |
| Sallanches | 2 | 6 080 m | 2 047 s | Éclaircies | Ciel dégagé |
| Magland | 2 | 6 080 m | 690 s | Nuages bas | Ciel dégagé |

Avec les données de 17 h et les passages de 16 h 30 et 16 h 45, les trois communes affichent « Nuit dégagée ». Dans les deux essais, les pictogrammes d’Annecy, Reignier-Ésery, Thonon-les-Bains, Genève et Bonneville sont restés inchangés. Cette vérification porte sur deux instants d’un même épisode. Elle ne représente pas une mesure de précision sur la saison.

Le contrôle utilise uniquement les classes explicitement dégagées dans un rayon d’environ 3 km sur les deux images. La plus récente doit avoir moins de 35 minutes. Un pixel inconnu ou nuageux dans ce rayon suffit pour abandonner la correction. Le code 45 exige notamment une visibilité estimée d’au moins 2 km, une humidité inférieure à 97 % et au moins 20 minutes de soleil dans la dernière heure. Au crépuscule, pour les nuages bas seuls, le contrôle peut aussi consulter l’heure terminée 15 minutes plus tôt si la dernière heure a encore reçu du soleil, avec une visibilité d’au moins 5 km et une humidité inférieure à 90 %. Les seuils sont des précautions empiriques. Le brouillard givrant et les précipitations sont exclus.

Les 852 tests Node et les 12 scénarios de navigation cartographique passent. Les essais sous Chromium mobile avec les fichiers extraits de l’APK signé couvrent l’accueil, les fiches, la carte avec et sans favoris, l’arrivée tardive d’une image, un passage absent et des données expirées. Le contrôle conserve les mêmes températures et prévisions horaires et quotidiennes. Les requêtes réelles des fiches, de la carte et des stations ont répondu avec les unités attendues. La signature Android et l’alignement ont été vérifiés. Aucun essai sur téléphone physique.

## Météo74 0.10.78

29 décembre 2026 · Android 122

## Carte du temps actuel

Les 844 tests Node passent. Sept nouveaux tests couvrent l’ordre des cartes, la première ouverture après mise à jour, les raccourcis, le rapprochement des réponses par commune, les altitudes, les favoris, le mode hors connexion, l’expiration, les réponses tardives et la priorité aux repères du département.

Douze scénarios dans Chromium mobile utilisent les fichiers extraits de l’APK signé et des réponses météo simulées. Les vues de 320 et 412 px affichent respectivement 15 et 19 pictogrammes sans chevauchement. Les contrôles incluent le zoom, le détail au toucher, le retour après mise en veille, le passage par les huit cartes, le rafraîchissement, les deux thèmes, la nuit et les réponses incomplètes ou indisponibles.

Sur la vue de 412 px, un essai complémentaire a interrogé Open-Meteo pour les 19 communes visibles en deux requêtes de 12 et 7 points. Les 19 pictogrammes se sont chargés. Ces vérifications portent sur le rendu et la correspondance des données. Les essais utilisent le relief embarqué sans les tuiles vectorielles distantes et ne couvrent pas de téléphone physique.

## Météo74 0.10.77 · Android 121

## Présentation de la fiche météo

Les 837 tests Node passent. Les nouveaux cas vérifient que le ressenti de 0° se distingue d’une donnée absente, que le pictogramme conserve sa description pour les lecteurs d’écran et que le signe, le libellé et la source de la variation concordent. En l’absence de températures comparables, la fiche masque la tendance.

Les fichiers extraits de l’APK signé ont été testés dans Chromium mobile sur 15 scénarios, en thèmes clair et sombre, de 320 à 768 px. La variation se place entre la température et l’icône météo. Les sept niveaux se distinguent par la forme et la couleur de la flèche. Le ressenti, le vent, l’humidité et l’altitude restent alignés, y compris à 320 px avec un vent de 122 km/h et une humidité de 100 %. Les essais couvrent un nom de lieu long, le gel, la pluie, le soleil et la nuit.

Sur six configurations à données figées et radar hors ligne, l’accueil des versions 0.10.76 et 0.10.77 est identique au pixel près en rendu déterministe. Aucun essai sur téléphone physique.

## Météo74 0.10.76 · Android 120

## Fiches des lieux et variation sur une heure

Les 835 tests Node passent, y compris les seuils dans les deux sens, le changement d’heure, la conservation de la mesure de référence après redémarrage, la révocation ou le déplacement d’un poste, la pondération par station et l’absence de deux températures comparables. Sur la requête de Reignier-Ésery, les cinq valeurs au quart d’heure vont de H−1 à H et la réponse conserve 264 pas horaires et 11 jours avant la découpe des prévisions.

Contrôle dans Chromium mobile avec les fichiers extraits de l’APK signé, sur neuf scénarios en thèmes clair et sombre de 320 à 768 px. Les sept niveaux ont des inclinaisons et des couleurs distinctes. Les essais incluent un nom long, une valeur négative à deux chiffres, le retour à l’accueil, le modèle, un relevé direct, une station voisine et une série manquante. À 412 px de large, la partie illustrée de Reignier-Ésery passe de 308 à 229 px de haut. Ces essais de l’interface ne remplacent pas un essai sur appareil physique.

## Météo74 0.10.75 · Android 119

## Contrôle des prévisions avant observation · 29 décembre 2026

Le [bilan des précipitations, du soleil et de la neige](validation/2026-12-29-suivi.md) sépare les comparaisons historiques et les prévisions effectivement calculées à l’avance sur 18 postes publics. La première collecte comporte 4 140 heures futures. Les [requêtes de contrôle](validation/audit-review.sql) suivent les absences de données et les écarts par échéance. Aucun gain du moteur sur ces nouvelles heures n’est établi au démarrage.

## Examen hivernal supplémentaire du 29 décembre 2026

L’[audit de trois périodes hivernales](validation/2026-12-29-hiver.md) ajoute une vérification par épisode, heure et régime de vent. Sur les 25 973 heures-stations récentes à 24 h, le calcul 0.10.75 améliore 10 074 erreurs absolues par rapport à la référence, en aggrave 4 036 et laisse 11 863 résultats inchangés. À 72 h, ces nombres sont respectivement de 8 481, 3 498 et 13 994. Les 234 lignes des contrôles historiques sont reproduites. Les essais spécifiques aux inversions portent sur dix postes. Ils ne démontrent pas un gain suffisant pour modifier le calcul diffusé.

Au 29 décembre à 10 h locales, le rapport de production est au 27 décembre, conformément au délai de deux jours. Un déclenchement de contrôle temporaire par le planificateur avec la commande de production a reçu une réponse HTTP 200 sans retraiter une journée déjà publiée. Son entrée s’est supprimée après exécution. Le traitement régulier reste actif à 07 h 30 et 15 h 30 UTC. Le calcul du prochain jour n’a pas encore eu lieu. Le manifeste 119, l’APK complet et la reprise ont été vérifiés à nouveau. Les 808 tests Node passent après ajout des contrôles hors application.

## Prévisions archivées et contrôles ultérieurs

Le rejeu porte sur 59 journées UTC du 31 octobre au 28 décembre 2026. Pour 33 postes de Haute-Savoie, les températures horaires validées de Météo-France sont appariées aux prévisions Open-Meteo Previous Runs émises à échéance constante, à la latitude, longitude et altitude du poste. Les mesures manquantes ou non validées sont exclues. Les comparaisons portent sur les heures pour lesquelles toutes les familles nécessaires sont disponibles.

Chaque journée cible du 25 novembre au 28 décembre inclus est contrôlée avec un calcul arrêté quatre jours avant la cible à 24 h et six jours avant à 72 h. Aucune observation du jour cible n’entre dans la construction de ses coefficients. Les 34 journées cibles comportent chacune une part des lieux sans correction. Ce rejeu rétrospectif ne mesure ni les températures effectivement affichées par une ancienne installation ni les performances de la prochaine saison. La maille suisse de référence des archives est CH2. La prévision en direct peut aussi faire intervenir CH1. Les comparaisons précèdent l’arrondi de l’écran.

| Échéance | Heures-stations comparées | Heures-stations ajustées | Erreur absolue moyenne de référence | Après ajustement |
| --- | ---: | ---: | ---: | ---: |
| 24 h | 25 973 | 14 111 | 1,7205 °C | 1,5470 °C |
| 72 h | 25 973 | 11 980 | 1,8691 °C | 1,7338 °C |

À 24 h, 27 postes progressent, quatre sont inchangés et deux régressent légèrement. À 72 h, 23 progressent, six sont inchangés et quatre régressent légèrement. La hausse maximale de l’erreur moyenne est de 0,021 °C à Bloye à 72 h. Voir le [détail par poste](validation/2026-12-29-temperature.csv). À Sallanches, l’erreur à 24 h passe de 2,27 à 2,18 °C et à Combloux de 1,16 à 1,04 °C. L’inversion du 26 décembre reste plus marquée que la correction autorisée. Une amélioration moyenne ne signifie pas que chaque inversion est détectée.

La séparation jour et nuit à 24 h améliore légèrement le score global par rapport au réglage commun de 1,554 à 1,547 °C. À 72 h, le gain moyen supplémentaire était inférieur à 0,003 °C avec des régressions locales. Le réglage commun a été conservé à cette échéance. L’outil de [rejeu](validation/replay-learning.mjs) et les [critères de sélection](METEO_LOCALE.md) permettent d’évaluer de futures modifications selon le même protocole.

## Exploitation et application

L’initialisation a chargé les 27 journées du 30 novembre au 26 décembre. Le traitement du 27 décembre lancé via le mécanisme de production a complété les 28 jours et publié le rapport. Le rapport du 27 comporte 35 postes, dont 17 ajustements à 24 h, huit à 72 h et 29 postes exploitables pour les scores de précipitations. Les trois profils qui distinguent le jour de la nuit concernent Bonneville, Servoz et Vacheresse. Le calcul répété sans nouvelle journée est resté sans effet. Lecture régionale avec la configuration publique vérifiée, écriture publique refusée. Les accès directs des rôles clients aux deux tables sont fermés.

Les 804 tests Node passent. Sous Chromium en affichage mobile, les fichiers extraits de l’APK signé ont passé 46 parcours couvrant notamment les caches 0.10.74, la reprise après réponse partielle, l’absence du service, les stations, le radar, les deux périodes du jour et le refus d’ARPÈGE. Le profil de production donne les mêmes extrêmes sur la carte et la fiche d’Annecy pendant dix jours. La traversée d’une crête à 626 m a bloqué une correction entre deux points proches de 450 m. Il ne s’agit pas d’un essai sur téléphone physique.

Le certificat des signatures Android v2 et v3 est identique à celui de 0.10.74. Le fichier publié sur la branche de téléchargement a été relu au commit immuable et comparé octet par octet. Son empreinte SHA-256 est `b46ea82ff9d55cfbee603cfdb533be81e66065d984c690234d6fd41dd09a1f6c`.

# Météo74 0.10.74

29 décembre 2026 · Android 118

## Rejeu des cartes du 3 et du 7 janvier

Les deux vues reconstituées utilisent des prévisions Open-Meteo du 29 décembre et les altitudes demandées aux 49 positions affichées. Sur la vue du 3 janvier, la version précédente donnait huit orages. La 0.10.74 affiche neuf prévisions de pluie faible, neuf passages de pluie à neige et sept prévisions d’averses sous ciel couvert. Les simulations séparées préservent les orages confirmés par deux familles à une heure près, les orages imminents, la grêle et le verglas.

Le 7 janvier, les 24 points ont un pictogramme de jour et sept conservent une mention de précipitations nocturnes. Dans un premier test, le lot a été amputé des réponses de Pully et Puidoux. L’application a redemandé ces deux points. Dans un second, une erreur HTTP 503 a déclenché une reprise du seul lot concerné. Dans les deux cas, les réponses finales concordent avec celles du test sans panne. La cause de l’interruption initiale sur le téléphone reste inconnue.

## Relief et nature des précipitations

Les 431 points préexistants conservent leur hauteur. Les 1 237 nouveaux points comprennent 944 hauteurs IGN LiDAR HD et 293 hauteurs Copernicus GLO-90. Le contrôle parcourt les 1 524 lieux accessibles par changement de zoom.

Un second jeu de 28 lieux sur 14 jours conserve les 4 482 créneaux humides et leurs quantités d’eau. Les 672 résumés communs aux fiches et à la carte ainsi que les 280 cumuls journaliers concordent. Les contrôles couvrent les variations locales de relief, la fin des séries régionales, les données manquantes et l’intervalle se terminant à minuit. Le 3 janvier, le rejeu distingue pluie à Sallanches, pluie puis neige à Chamonix et neige forte à Avoriaz. Il mesure la cohérence du calcul. La précision météorologique demande une comparaison ultérieure aux observations.

## Vérifications Android

784 tests automatisés réussis. Les 16 parcours sous Chromium mobile utilisent les ressources extraites de l’APK signé. Ils couvrent aussi la migration depuis la 0.10.73, sept vues zoomées, les niveaux de Morillon, une comparaison indisponible et les tendances. Aucun essai sur téléphone physique. Les 280 ressources web correspondent aux sources et les signatures v2 et v3 sont valides avec le certificat de la 0.10.73.

# Météo74 0.10.73

29 décembre 2026 · Android 117

## Pluie et neige à l’altitude du lieu

Les requêtes de contrôle transmettent l’altitude des 279 communes du catalogue et des 74 points fixes de prévision. Les réponses d’Open-Meteo aux huit sites de l’essai du matin ont repris les huit hauteurs demandées, de 425 à 1 812 m.

Le rejeu des mêmes données avec les calculs des versions 0.10.72 et 0.10.73 conserve les horaires et les quantités d’eau des 1 272 créneaux humides sur ces huit lieux. Le nombre de créneaux affichant de la neige seule au-dessus de 3 °C passe de 82 à 0 sur ce lot. Ce repère sert à examiner des cas, sans imposer un seuil de température sèche. Les tests incluent des vallées de même altitude sous des conditions différentes et une inversion thermique. À Morillon, pour le 31 décembre, la nouvelle version indique de la pluie faible à 699 m et de la neige à 2 118 m. Les essais artificiels de contradiction du cumul en station vérifient les deux sens et la conservation des chutes d’une partie de la journée.

## Ciel et prévisions par lieu

Les 192 résumés communs aux fiches et à la carte concordent. Les contrôles couvrent un court brouillard matinal, une couverture nocturne, un ciel durablement bouché et des scénarios divergents. Le lot EC46 de 24 lieux, de J15 à J20, donne 70 tendances variables, 61 journées avec nuages et éclaircies, 10 tendances nuageuses et 3 humides. Des points dans une même maille peuvent encore avoir la même tendance. Ce rejeu vérifie le comportement du calcul. Le gain de précision météorologique demande une comparaison ultérieure aux observations.

## Vérifications Android

Les 770 tests automatisés passent. Les ressources extraites de l’APK signé ont été testées en Chromium mobile avec des réponses enregistrées et des cas simulés, notamment une mise à jour depuis la 0.10.72, une comparaison indisponible, sept vues zoomées et plusieurs altitudes de station. Aucun essai sur téléphone physique. Les 280 ressources web correspondent aux sources. La signature v2 et v3 est valide avec le certificat de la 0.10.72.

# Météo74 0.10.72

28 décembre 2026 · Android 116

## Neige pendant les déplacements

Le trajet de contrôle comprend douze glissements successifs entre le Salève et les Aravis. Le chargement du relief détaillé a été retardé de deux secondes. Avec la 0.10.71, la neige disparaissait pendant 2,56 s. Avec la 0.10.72 signée, l’aperçu apparaît dès la première mesure à 9 ms. La couverture est estimée en échantillonnant les canevas visibles sur 96 × 96 points, hors hachures.

- Neige au sol, sept parcours et 1 519 images contrôlées sans disparition. Les sept rendus détaillés finaux retrouvent le nombre de points enneigés de la version précédente.
- Neige fraîche sur 24 h, trois parcours et 710 images sans disparition. Le premier calcul à la bascule a pris 478 ms. Le retour au sol a réutilisé le calcul précédent et produit une capture identique.
- Le test de charge avec quatre navigateurs a conservé l’aperçu. Le relief détaillé n’a pas toujours fini dans la fenêtre de 3,4 s. Les contrôles finaux ont été rejoués séparément. Ces résultats portent sur les déplacements après le premier calcul.
- Les données du 28 décembre à 17 h et le relief ont été rejoués localement. Les archives radar et les relevés de neige fraîche en ligne étaient coupés pour les tests de déplacement.

## Relevés et actualisation des cartes

Le service a répondu aux quatre requêtes de contrôle des grilles, des relevés, de la neige au sol et de la neige fraîche. Le lot de 22 h 25 comporte 132 points centraux et 306 points régionaux renseignés pour les sept variables. La carte et la liste de stations ont été vérifiées avec les données reçues. Sur 265 températures consultables, 226 stations distinctes ont contribué au calcul, dont 51 en Haute-Savoie. Les sources individuelles restent variables.

Les séries horaires de pluie de certains postes LiveStation restaient incomplètes. Le service exploite les cumuls valides et mémorise les intervalles réels de six minutes par poste. L’absence de dix intervalles valides ne crée pas de cumul nul. Les autres cartes ne signalent plus cette panne de pluie. Le réseau de secours Sensor.Community a fourni 26 stations extérieures dont 8 dans le département. Les températures de ces capteurs restent indicatives.

## Vérification de l’application

- 755 tests Node réussis. Les essais incluent la reprise, les tranches horaires, le relief, les nouveaux réseaux, le contrôle des dates et les cumuls de pluie.
- Sous Chromium mobile simulé, 21 scénarios météo, 49 états et 383 assertions sur les ressources de l’APK signé. Les essais incluent des pannes simulées, la reconnexion après une minute, l’actualisation manuelle et le maintien de l’heure de mesure.
- Alignement et signatures APK v2 et v3 contrôlés. Le certificat correspond à celui de la version 0.10.71. Les 279 ressources Web du paquet sont conformes. Aucun essai sur téléphone physique.

# Météo74 0.10.71

28 décembre 2026 · Android 115

## Noms sur les cartes

Sur le Salève à l’échelle de 3 km, la vue Montagne de 412 px passe de 15 à 6 repères. Genève, Annemasse, Collonges-sous-Salève, Reignier-Ésery, La Roche-sur-Foron et le Grand Piton du Salève restent visibles. Le nombre de noms dépend du zoom et de la surface disponible. Le changement de thème conserve leurs positions. Les calculs de neige et de météo sont inchangés.

## Contrôles de la version signée

- 736 tests Node réussis. Les deux nouveaux tests vérifient la densité, les tailles de texte, le cadrage du Salève et la protection des points près des commandes de zoom.
- Montagne, 48 vues sur des écrans simulés de 320, 390 et 412 px, dont les zooms 9 à 14 en clair et sombre. Vérification des chiffres de neige et des appuis sur commune, sommet et hauteur. Aucun nom coupé ou masqué par un contrôle dans les vues vérifiées.
- Cartes météo, radar, webcams et prévisions, 32 vues et 4 vignettes à 390 px. Les 190 libellés contrôlés sont noirs en mode clair et blancs en mode sombre, avec les sommets en beige italique en mode sombre. Sur le cadrage local à 18 symboles de prévision, les 18 restent affichés avec 6 noms.
- Sur l’accueil, les noms suivent le changement de thème à chaud sur les aperçus du vent, de la température et du radar local.
- Essais sous Chromium en émulation mobile avec les fichiers extraits de l’APK. Les données neige du 28 décembre à 17 h ont été rejouées hors ligne. Une partie des autres données météo et des fonds de carte a été simulée. Aucun essai sur téléphone physique.
- Alignement et signatures APK v2 et v3 vérifiés. Le certificat correspond à celui de la version 0.10.70. Les 279 ressources Web du paquet ont été contrôlées.

# Météo74 0.10.70

28 décembre 2026 · Android 114

## Hauteurs sur le Salève et les autres versants

Dans la 0.10.69, des valeurs arrondies issues de la même maille pouvaient imposer la même hauteur de neige à plusieurs altitudes de pistes. Sur le Salève, le point haut et le départ recevaient 1 cm. La 0.10.70 incorpore les compléments à leurs coordonnées et altitudes de modèle avant correction par les postes. Pour les 53 positions demandées, le rejeu contient 47 mailles ICON-D2 et 50 ICON-CH1 distinctes. Les prévisions ponctuelles des anciennes fiches ne fixent plus les quantités sur la carte.

- Sur le Salève à 17 h, 1 cm à 1 170 m et 7 cm à 1 290 m. Estimations issues du calcul de l’application. Sur 15 149 points reliés par le relief au-dessus de 1 040 m, comparaison des médianes dans sept tranches de 25 m représentées à la fois à moins de 300 m et entre 2,1 et 2,4 km des deux points du domaine. L’écart médian entre la zone éloignée et la zone proche passe de 7,71 à 1,26 cm.
- Au Bouchet, une estimation de limite de neige plus haute pouvait effacer le raccord au-dessus d'un poste enneigé à 925 m. La correction préserve le profil en amont d’un poste récent en tenant compte du chemin de vallée. Dans le contrôle local de 17 h, 177 points suspects avant cette seconde correction, 3 après.
- À Morzine, une variation proche du seuil de 1,25 cm dépend des mesures locales et du secteur de Joux Plane. La hauteur observée de 15 cm à 1 200 m aux Gets est conservée. Le relief et les relevés permettent des écarts entre vallées.

## Contrôle régional

Rejeu des données du 28 décembre sur une zone de 100 km sur 100 km, au pas de 50 m. Même méthode que pour la 0.10.69. Au seuil de 0,5 cm, le contour oblique cumule les segments déviant de plus de 20° de la courbe de niveau sur une pente de plus de 12 %. Les interruptions comptent les points secs entre deux points enneigés sur des profils monotones présentant au moins 20 m de dénivelé, sur 1 à 12 points secs. Les paires comparent les versions 0.10.69 et 0.10.70.

| Heure locale | Contour oblique | Points secs encadrés | Relevés reproduits | Positions des fiches conformes |
| --- | ---: | ---: | ---: | ---: |
| 15 h | 36,72 → 28,40 km | 141 → 76 | 121/121 | 201/201 |
| 16 h | 31,15 → 28,66 km | 98 → 75 | 121/121 | 201/201 |
| 17 h | 37,41 → 28,40 km | 168 → 79 | 118/118 | 201/201 |

Il reste des irrégularités locales. Ces indicateurs décrivent le tracé et la cohérence interne. Les mesures réutilisées pour le calcul ne permettent pas de valider la hauteur réelle entre les postes.

## Vérification de l’application

- 734 tests Node réussis. Vérification du dédoublonnage des mailles, des unités, du changement d’heure, de l’annulation de requêtes, de la séparation de la neige fraîche et du maintien des relevés.
- Comparaison des ressources extraites des APK signés dans Chromium mobile simulé. Le cadrage du Salève au zoom 11,75 reprend l’échelle de 2 km avec le relief de contrôle IGN LiDAR HD et un complément Copernicus pour les lacunes frontalières. Contrôles supplémentaires aux zooms 13,25 et 14. Aucun essai sur téléphone physique.
- Migration depuis la 0.10.69, démarrage sans carte ni cache depuis un favori ou la liste, passage à l’heure suivante, perte et retour du réseau, quota, mesure nulle, tuiles manquantes et bascule neige fraîche vérifiés. Au Salève à 17 h, le départ et le sommet donnent 4 et 10 cm avec le seul complément ICON-D2, 1 et 8 cm avec le seul complément ICON-CH1, 1 et 7 cm avec les deux. Les écarts dépendent de la disponibilité des modèles.
- 279 ressources web conformes aux sources. Manifeste, alignement, signatures Android v2 et v3 et certificat identique à la 0.10.69 contrôlés. Les octets de l’APK signé ont été vérifiés au commit de téléchargement.

# Météo74 0.10.69

28 décembre 2026 · Android 113

## Carte de neige au sol

- Rejeu du Salève à 17 h avec les ressources des deux APK signés, dans Chromium mobile simulé. Le cadrage à 46,12185° N et 6,17057° E au zoom 13,25 restitue la barre de 500 m et la position du flocon. Les deux versions indiquent 1 cm à La Croisette, une estimation. La nouvelle conserve les variations de relief sous le repère.
- Le serveur Mapterhorn a répondu HTTP 403 pendant les essais. Les deux versions ont donc utilisé les mêmes tuiles de contrôle issues du MNT LiDAR HD IGN en Lambert 93, échantillonnées en Web Mercator. Deux tuiles présentent des lacunes hors de la zone affichée. Dans le cadrage principal, 54 599 pixels sur 300 255 s’écartaient de plus de 20 cm du relief disponible avec la 0.10.68, contre zéro avec la 0.10.69. Ce contrôle compare les altitudes utilisées pour peindre la neige. Il ne confirme ni la profondeur réelle de la neige ni le service de tuiles sur un téléphone physique.
- Deux cadrages décalés sur le Salève et trois vues au zoom 14 dont le Rocher de Belchamp ont aussi passé ce contrôle. Un essai avec une tuile voisine manquante et un décalage artificiel de 100 m garde les écarts aux joints sous 1 m sur les deux axes mesurés.

## Vérification régionale

Chaque champ utilise le relief embarqué sur 4 millions de points au pas de 50 m dans un carré de 100 km de côté à partir de 5,81° E et 45,57° N. La première mesure cumule les parties du contour de 0,5 cm qui s’écartent de plus de 20° de la courbe de niveau sur une pente de plus de 12 %. La seconde compte les échantillons secs encadrés de neige sur 1 à 12 points d’un profil monotone d'au moins 20 m de dénivelé. Chaque paire va de la 0.10.68 à la 0.10.69.

| Heure locale | Contour oblique | Échantillons secs encadrés |
| --- | ---: | ---: |
| 15 h | 78,04 → 36,72 km | 1 509 → 141 |
| 16 h | 72,73 → 31,15 km | 1 775 → 98 |
| 17 h | 78,06 → 37,41 km | 1 834 → 168 |

Ces indicateurs géométriques varient avec la situation. Il reste des segments rectilignes. À 17 h, 20 alignements horizontaux ou verticaux d’au moins 500 m présentent un dénivelé d’au moins 40 m sur la grille de contrôle, contre 45 auparavant. Ce critère seul ne suffit pas à conclure à une erreur.

## Intégration Android

- 728 tests Node réussis. Vérification des lacunes dans et hors du cadre, du raccord de deux niveaux égaux, de la continuité près des repères et d'un éperon fin qui déborde de la grille de correction.
- Les 201 positions du catalogue concordent avec les fiches à 15 h. Les 73 postes de bulletin comparables conservent leurs relevés. Aucune réapparition de neige détectée sur les 36 directions testées autour de chacune des 53 références du modèle. En élargissant aux 174 postes, quatre sites présentent encore une reprise en aval, trois en Vallée d’Aoste et un à Notre-Dame-de-Bellecombe.
- Migration depuis la 0.10.68, démarrage sans cache, changement d'heure, données périmées, quota, fonctionnement hors réseau, capteur à zéro, reprise et neige fraîche vérifiés à 320 ou 390 px.
- 279 ressources web identiques aux sources, alignement, manifeste, signatures Android v2 et v3 et certificat identique à la 0.10.68 contrôlés. L’APK au commit de téléchargement correspond octet par octet au paquet signé.

# Météo74 0.10.68

28 décembre 2026 · Android 112

- 723 tests Node réussis. Les essais supplémentaires portent sur la neige en creux et sur épaulement, la continuité du relief de secours, les raccords horizontaux, verticaux et en angle, les altitudes au toucher et les données de terrain manquantes.
- Comparaison avec la 0.10.67 sur un carré de 100 km de côté autour de la Haute-Savoie, à partir de 5,81° E et 45,57° N. Chaque grille comprend quatre millions de points espacés de 50 m. Les calculs utilisent le relief embarqué, les champs de 15 h et 16 h et les observations du 28 décembre. Les estimations ponctuelles de 15 h ne servent que pour leur propre heure.
- Mesure géométrique au seuil de 0,5 cm. Sur les pentes de plus de 12 %, longueur cumulée des contours qui s’écartent de plus de 20° de la courbe de niveau locale. À 15 h, elle passe de 156,72 à 78,04 km. À 16 h, elle passe de 153,59 à 72,73 km. Le test caractérise le tracé sur ces deux situations. Il ne valide pas les épaisseurs réelles sur le terrain.
- Des segments droits subsistent. Dans les coupes sur pente monotone d'au moins 20 m de dénivelé, les échantillons sous le seuil encadrés de neige sur 1 à 12 points passent de 1 367 à 1 509 à 15 h et de 1 681 à 1 775 à 16 h. Aucun retour de neige en aval après coupure sur les 36 profils de chacun des 53 points estimés de 15 h. Le contrôle élargi aux 174 points repère cinq sites présentant encore cette configuration, dont Ollomont près du seuil.
- Concordance des 201 positions avec les fiches et des 73 postes de bulletin du jour à leur niveau. Neige fraîche inchangée sur les valeurs de référence. Au Salève, les 41 lignes centrales restent sans coupure aux échelles de 500 m et 1 km.
- Chromium mobile simulé à 320 et 390 px, migration depuis la 0.10.67 signée, démarrage à froid, changement d’heure, réseau absent, données anciennes, quota et capteur à zéro. Aucun téléphone physique. Les demandes de tuiles externes de niveau 14 ont reçu un code 403. Avec une tuile détaillée simulée décalée de 100 m et les tuiles voisines indisponibles, les écarts maximaux à la jonction sont passés de 100,65 à 0,61 m et de 100,60 à 0,97 m selon l’axe.
- Les 279 ressources web correspondent au paquet signé. Alignement, manifeste, signatures Android v2 et v3 et certificat identique à la 0.10.67 vérifiés.

# Météo74 0.10.67

28 décembre 2026 · Android 111

- 718 tests Node réussis. Nouveaux contrôles des profils sur pente, des relevés à zéro, des niveaux voisins, des crêtes, du poids des positions approximatives et du rendu des faibles épaisseurs.
- Rejeu du champ de 15 h et des observations récupérées à 15 h 32, heure de Paris. Concordance après arrondi des 201 positions distinctes avec les fiches et des 73 postes de bulletin du jour à leur niveau publié. Le calcul conserve les écarts entre versants et les mesures locales qui contredisent la tendance du modèle.
- Au Salève, contrôle à coordonnées fixes en descendant de 1 170 à 1 140 puis 1 090 m. Les estimations passent de 1,00 / 0,16 / 0,72 cm à 1,00 / 0,88 / 0,56 cm. La Croisette et le point à 1 174 m affichent 1 cm estimé. Aux deux zooms étudiés, les coupures sur les 41 lignes centrales de la vue du col disparaissent.
- Contrôle sur le relief embarqué dans 36 directions autour de chacune des 53 estimations, tous les 20 m jusqu’à 1,4 km ou reprise de la montée. Les retours de neige à au moins 0,65 cm après une coupure et une descente supplémentaire de plus de 10 m passent de 60 profils autour de 4 points à zéro. D’autres coupes à Lullin et Plaine-Joux présentent encore de faibles fluctuations autour du seuil de 0,5 cm. Ces contrôles évaluent la cohérence du calcul sur une situation donnée, sans valider la hauteur réelle partout.
- Chromium mobile simulé à 320 et 390 px avec les ressources signées. Démarrage, migration depuis la 0.10.66, heure suivante, données anciennes, mode hors connexion, limite de stockage, capteur à zéro et retour des données vérifiés. Aucun essai sur téléphone physique. Les tuiles externes de relief au zoom 14 ont renvoyé une erreur 403 lors des essais.
- Les 279 ressources web du paquet correspondent aux sources. Manifeste, alignement, signatures Android v2 et v3 et certificat identique à la 0.10.66 vérifiés.

# Météo74 0.10.66

28 décembre 2026 · Android 110

- 711 tests Node réussis. Vérification des altitudes, unités, changements d’heure, zéros, doublons, partages de postes, crêtes, creux et transitions sur la pente. Contrôle du refus des hauteurs non datées ou sans altitude pour le placement sur la carte.
- Données rejouées du 28 décembre pour 114 fiches et 201 positions distinctes avec altitude. Les valeurs de repli des fiches et la carte concordent après arrondi. Les 73 points de bulletin du jour identifiés hors niveaux génériques concordent à leur altitude publiée. Un bulletin plus ancien conserve sa date sur la fiche et pèse moins sur la carte.
- La Croisette à 1 170 m et le point à 1 174 m passent de 7 à 1 cm estimé. La réponse ponctuelle Open-Meteo a été vérifiée. Aucune mesure locale à cette altitude ne permet de confirmer cette quantité.
- Validation exploratoire du changement de profil régional seul sur 70 relevés masqués un à un le 28 décembre. L’erreur absolue moyenne après correction locale passe de 21,28 à 21,00 cm, de 12,24 à 10,95 cm pour les couches de 5 cm au plus, et de 22,09 à 22,44 cm à partir de 50 cm. Cette comparaison sur une seule situation ne permet pas de généraliser la précision à toute la saison.
- Service d’observations vérifié à 15 h 32, heure de Paris. Les 263 entrées comprennent huit sondes automatiques suisses indicatives, deux postes horaires du Jura et trois hauteurs de bulletin nouvellement rattachées. L’emplacement exact des instruments est incertain à Hirmentaz et à La Ruelle. Le nombre de points varie selon l’heure. Les 53 estimations ponctuelles utilisées à défaut de bulletin restent séparées.
- Huit scénarios réussis en Chromium mobile simulé à 320 et 390 px avec les ressources signées, sans téléphone physique. Vérifications de la migration depuis la 0.10.65, du changement d’heure, du réseau indisponible ou limité et du retour des données avec ou sans capteur local à zéro. La neige fraîche reste inchangée sur les 15 points comparés.
- 279 ressources embarquées contrôlées. Alignement, manifeste, signatures Android v2 et v3 et certificat identique à la 0.10.65 vérifiés.

# Météo74 0.10.65

28 décembre 2026 · Android 109

- 691 tests Node réussis. Vérification des créneaux UTC, du changement d’heure, du relief, des données manquantes, de la limitation des appels lorsque la grille est périmée, des réponses 429 et de la reprise du service partagé après temporisation.
- Panne de grille reproduite avec la 0.10.64 sans mise à jour. Contrôle du passage aux ressources signées de la 0.10.65 avec le même stockage, des favoris et de la disposition des tuiles. Essais Chromium mobile simulé à 320, 390 et 430 px en thèmes clair et sombre, sans téléphone physique.
- Huit couches et tuiles S, M et L contrôlées. Simulation de délais, erreurs 503 et 429, heures incohérentes, relance, expiration, récupération automatique et actualisation manuelle. Réponse réelle Open-Meteo de 42 points sur douze tranches, rejouée avec des stations simulées. Les zones sans données restent inconnues si toutes les sources échouent et que le cache a expiré.
- 277 ressources embarquées, alignement, manifeste, signatures Android v2 et v3 et certificat identique à la version 0.10.64 vérifiés.

# Météo74 0.10.64

28 décembre 2026 · Android 108

- 682 tests Node réussis. Vérification du changement de couverture radar en fonction de la zone visible, de la réception d’une image satellite et de la mise à jour des crédits dans les paramètres.
- Contrôles sur les ressources de l’APK signé dans Chromium mobile simulé à 320 et 390 px. Déplacement des autres tuiles avant relâchement, retour à l’origine et annulation sans écriture, permutation, alignement des bords et des hauteurs, déplacement d’une grande tuile sans séparer la paire voisine, annulation et rechargement de la disposition enregistrée.
- Radar et sources vérifiés aux largeurs de 320, 390, 430 et 768 px, en thèmes clair et sombre. Zoom à deux doigts à 320 et 390 px, déplacement à zoom constant, maintien de la pause et du relevé sélectionné, recentrage, lecture et commandes des couches neige et nuages. Utilisation de relevés OPERA enregistrés et d’un catalogue RainViewer simulé. Aucun essai sur appareil physique ni validation des flux en direct.
- 276 ressources embarquées, alignement, signatures Android v2 et v3 et certificat identique à la version 0.10.63 vérifiés.

# Météo74 0.10.63

28 décembre 2026 · Android 107

- 673 tests Node réussis. Vérification du maintien de la pastille lors de l’ouverture des paramètres, du libellé accessible et du retour à l’état normal.
- 30 scénarios Java avec Android et réseau simulés. Versions Android simulées de l’API 24 à 35, notification unique, autorisation refusée, canal désactivé, géolocalisation, mise à jour installée hors connexion, contrôle périodique, annulation et réponses tardives. Vérification de l’ouverture du dialogue depuis la notification avec application ouverte ou arrêtée. Aucune installation automatique.
- Contrôle tactile des ressources de l’APK signé dans Chromium mobile simulé à 320, 390, 430 et 768 px. Thèmes clair et sombre, état initial, pastille visible et masquée, appui sur la pastille et affichage du bouton dans les paramètres. Aucun essai sur téléphone physique.
- 276 ressources web vérifiées. Manifeste du paquet, service, récepteur de remplacement, autorisations, alignement, signatures Android v2 et v3 et certificat identique à la version 0.10.62 contrôlés.

# Météo74 0.10.62

28 décembre 2026 · Android 106

- 672 tests Node réussis. Un nouveau test vérifie que l’icône suit les informations météo et précède l’alerte sur la tuile principale et les favoris.
- Essais des ressources de l’APK signé dans Chromium mobile simulé à 320, 390, 430 et 768 px. Contrôle du fondu avec et sans photo, du maintien de la limite droite et de la position de l’icône sous les extrêmes. Vérification des noms longs, des températures négatives et des alertes locales avec des données de test.
- Douze scénarios tactiles réussis à 320 et 390 px en thèmes clair et sombre. Appuis sur les icônes et les alertes, édition, redimensionnement, stockage, favoris, radar et webcam. Aucun essai sur téléphone physique.
- 276 ressources embarquées contrôlées. Alignement, signatures Android v2 et v3 et certificat identique à la version 0.10.61 vérifiés.

# Météo74 0.10.61

28 décembre 2026 · Android 105

- 671 tests Node réussis. Les tests de suivi par coordonnées couvrent la mutualisation des grilles radar, les lieux masqués, les déplacements GPS, les changements de fiche, les réponses tardives, les délais et la suppression des alertes périmées.
- Contrôle du panneau de gauche sur les ressources de l’APK signé dans Chromium mobile simulé à 320, 390, 430 et 768 px. Photos locales de Reignier-Ésery, Pers-Jussy et La Roche-sur-Foron. Essais de températures négatives, noms longs, icônes de ciel couvert et de nuages bas, alertes simulées différentes et absence d’alerte. Vérification du centrage du radar sur les coordonnées du lieu touché.
- Dix scénarios tactiles sur les deux petits formats, en thèmes sombre et clair. Favoris, édition et redimensionnement, stockage, retour à la fiche, zones tactiles et tuile de surveillance indépendante. Relecture de grilles OPERA enregistrées, photo et flux HLS de test. Pas d’essai sur téléphone physique ni de validation météorologique en temps réel.
- 276 ressources embarquées contrôlées, alignement, signatures Android v2 et v3 et certificat identique à la version 0.10.60 vérifiés.

# Météo74 0.10.60

27 décembre 2026 · Android 104

- 663 tests Node réussis. Vérification des dimensions, des colonnes indépendantes, de la migration des dispositions, des gestes et des cas hors réseau. Les scénarios couvrent le chargement, l’arrêt, la reprise et le repli sur la photo.
- Essais tactiles sous Chromium mobile simulé à 320 et 390 px en thèmes clair et sombre. Une grande tuile partage la hauteur de deux petites. Contrôle du déplacement, du réglage vertical, de la poignée inversée à droite, du partage des colonnes, de l’annulation, de la persistance et du retour aux réglages initiaux.
- Relecture de sept grilles OPERA du 27 décembre de 21 h à 21 h 30, heure de Paris. Vérification du démarrage, de l’évolution de l’heure, de la pause manuelle et du retour à l’écran. La dernière observation reste fixe lorsque la séquence est incomplète et ne contient qu’une image.
- Lecture simultanée dans l’accueil des segments HLS de Genève (SIG, 1 280 × 720, son coupé), de la photo de Megève et du radar. Essai sur données préchargées du diffuseur, avec contrôle de la progression vidéo et de la reprise au retour de l’édition, du défilement et de la mise en veille.
- Les 38 points d’accès vidéo ont répondu pendant les vérifications. Une réponse HTTP du lecteur YouTube ou Angelcam ne garantit pas la lecture continue. Les restrictions du diffuseur, la connexion et les capacités du téléphone peuvent limiter les directs simultanés. Aucun essai sur téléphone physique.
- Alignement, 275 ressources embarquées, signatures Android v2 et v3 et certificat identique à la version 0.10.59 vérifiés.

# Météo74 0.10.59

27 décembre 2026 · Android 103

- 648 tests Node réussis. Vérification du passage à la grille personnalisée, du stockage, des doublons, du maintien des favoris masqués, des changements de taille, des aperçus et des données périmées.
- Essais tactiles sous Chromium mobile simulé à 320 et 390 px en thèmes clair et sombre. Appui long, déplacement et annulation, redimensionnement au doigt et par menu, retrait puis ajout d’une commune, fermeture, rechargement et retour aux réglages par défaut. Aucun essai sur téléphone physique.
- Essais sans favori, avec radar seul, avec toutes les tuiles retirées et avec la même commune fixe et localisée par GPS. Contrôle de la navigation vers les prévisions, la fiche locale, les cartes, la montagne et le radar.
- Contrôle des huit cartes avec une grille de test. Le service régional a renvoyé une erreur HTTP 503 pendant les essais réels. Vérification du repli sur les stations disponibles et de l’état indisponible lorsque le cumul de neige fraîche ne peut pas être établi.
- Contrôle des 275 ressources embarquées, de l’alignement, des signatures Android v2 et v3 et du certificat identique à la version 0.10.58.

# Météo74 0.10.58

27 décembre 2026 · Android 102

- 630 tests Node réussis. Vérifications de la source partagée du radar, des mesures périmées, des interruptions de lecture, du changement de lieu, des retours tardifs et du classement des webcams.
- Essais Chromium mobile simulé à 320 et 390 px en modes clair et sombre. Vérification du centrage du logo, des commandes latérales et du maintien des tuiles avec photos. Aucune validation sur téléphone Android physique.
- Relecture de sept grilles OPERA du 27 décembre de 19 h à 19 h 30, heure de Paris. Seule la dernière image est demandée avant la lecture. Contrôle de l’animation, de la pause, du passage à la vue Suisse & Alpes, du retour à l’accueil et de l’indication d’indisponibilité en cas d’échec.
- Sur la fiche de Reignier-Ésery, vérification des vues d’Étrembières et du Salève, de la distance, de l’agrandissement et du retour à la fiche. Aucune suggestion sur la fiche d’Annecy ni sur l’accueil. Les tests couvrent aussi La Roche-sur-Foron, Megève et les secteurs associés à une commune.
- Vérification des 267 ressources web, de l’alignement, des signatures Android v2 et v3 et du certificat identique à la version 0.10.57.

# Météo74 0.10.57

27 décembre 2026 · Android 101

- 621 tests Node réussis. Les 114 entrées alpines et nordiques ont chacune une correspondance photographique, y compris les départs sans fiche communale. Vérification des noms, des coordonnées, des pays, des licences et des adresses de secours.
- 279 communes, dont 31 avec une nouvelle vue et 21 avec le même cliché en meilleure résolution. Ajout de 19 localités et de 74 vues de stations ou de secteurs.
- Sept essais dans Chromium mobile simulé à 320, 360 et 390 px en modes clair et sombre. Vérification des photos sur la carte principale et les petites tuiles, des favoris unifiés, du passage en grandes cartes, de la navigation et des bulletins. Aucune validation sur téléphone Android physique.
- Essai complémentaire de réouverture hors réseau avec six photos en cache et une tuile sans correspondance. Aucune requête photo à la réouverture. Image principale illisible simulée, puis chargement de la source de secours. Vérification qu’une réponse tardive ne remplace pas le lieu affiché.
- Vérification des 265 ressources web, de l’alignement, des signatures Android v2 et v3 et du certificat identique à la version 0.10.56.

# Météo74 0.10.56

27 décembre 2026 · Android 100

- 618 tests Node réussis. Vérification des correspondances entre les deux catalogues, des homonymes, de la conservation des favoris et du rang du premier doublon. Le rapprochement couvre 25 communes de Haute-Savoie et 33 autres localités avec contrôle du nom et de la proximité du départ.
- Sept essais dans Chromium mobile simulé à 320, 360 et 390 px en modes clair et sombre. Essais de recherche avec et sans accent, d’étoile dans Montagne, de réouverture, de suppression, de réorganisation et de passage aux grandes cartes. Un doublon commune et station de Megève déclenche une requête de météo locale et un bulletin, sans requête météo supplémentaire au départ des remontées. Mégevette reste accessible séparément.
- Contrôle de la photo principale, de la grille, de l’alerte radar simulée, du retour depuis le domaine, des accès au ski de fond et du maintien d’un site isolé. Aucune validation sur téléphone Android physique.
- Essai avec cinq bulletins du 27 décembre consultés vers 19 h 03, heure de Paris, et des températures de test. Vérification du zéro de neige fraîche de Megève, de la mesure de 3 cm à 1 151 m et de la distinction entre les pistes prévues et réellement ouvertes. Les points des Contamines à des altitudes différentes restent distincts.
- Compilation JDK 17 et SDK Android 35. Vérification des 265 ressources web, de l’alignement, des signatures Android v2 et v3 et du certificat identique à la version 0.10.55. Les 3 397 classes des dépendances natives sont conservées.

# Météo74 0.10.55

27 décembre 2026 · Android 99

- 602 tests Node réussis. Vérification des transitions horaires, du relief, des chutes fortes et des cas de pluie, de neige ou de données manquantes. Contrôle du changement de cycle, des limites d’altitude et de la séparation des cartes au sol et sur 24 h.
- Relecture des 24 fichiers CombiPrecip aux heures entières du 26 décembre à 14 h UTC au 27 décembre à 13 h UTC inclus. Les 12 624 échantillons radar des 526 positions sont exploitables. Vérification des dates internes, des deux jours UTC, de l’absence de double comptage et de la réutilisation de 23 fichiers au changement d’heure.
- Pour la période terminée à 14 h à Paris, Open-Meteo limitait encore le renouvellement des données. Le service a pu fournir le contexte horaire de la grille en cache aux 220 points départementaux et à 59 points de la grille environnante. Les autres points conservent le calcul de repli. Essai séparé avec les séries ICON enregistrées de 19 sites. Les 59 couples horaires de hauteur de limite et de quantité concordent avec le recalcul indépendant.
- Avec les données de cette période, l’estimation passe de 0,42 à 0 cm au point de relief de 864 m près des Villards-sur-Thônes et de 0,51 à 0 cm au point de 712 m près de Morillon. Le cumul de Chamonix à 1 035 m passe de 1,33 à 0,35 cm. Il s’agit d’estimations locales. Les balises des Contamines conservent 3,9 cm à L’Étape et 4,8 cm au Signal.
- Essais en Chromium mobile simulé à 320 et 390 px, en clair et sombre, sur les réponses de production et les fichiers radar enregistrés. Vérification des 24 téléchargements distincts, du retour à la carte, des fiches de points et du passage par Montagne. Aucun téléphone Android physique utilisé.
- Compilation JDK 17 et outils Android 35. Conservation des ressources natives et des 3 397 classes de bibliothèques de la version 0.10.54. Contrôle des 264 ressources web, de l’alignement, des signatures Android v2 et v3 et du maintien du certificat.

# Météo74 0.10.54

27 décembre 2026 · Android 98

- 587 tests Node réussis. Vérification des unités, des heures manquantes, de la conversion de la neige avec et sans équivalent en eau, des zéros observés, de la sélection du relevé à minuit et des transitions entre cycles en cas de limitation du fournisseur.
- Comparaison aux Contamines pour les 24 h se terminant à 14 h, heure de Paris. L’ancienne carte donnait 1,40 cm à L’Étape (1 450 m) et 1,36 cm au Signal (1 870 m). Les [balises à 13 h 59](https://www.lescontamines.net/meteo.html) indiquaient 3,9 et 4,8 cm, pour des hauteurs totales respectives de 39 et 76 cm. La carte corrigée restitue les deux cumuls aux coordonnées et altitudes des balises. Ces relevés servent au calcul et ne constituent donc pas une validation indépendante de sa précision ailleurs.
- Recalcul séparé sur 132 séries horaires ICON enregistrées, dont 44 de la grille régionale. Les 132 cumuls concordent au centième de centimètre. Par rapport à la conversion constante, 29 augmentent, 43 baissent et 60 restent identiques.
- Sur 70 points ICON laissés hors de la grille de la carte, le changement de pondération spatiale seul réduit l’écart absolu moyen au modèle de 0,278 à 0,256 cm sur la période testée. Ce contrôle vérifie l’interpolation sur cet épisode. Il ne mesure pas l’erreur par rapport à la neige réellement tombée.
- À 14 h 20, Open-Meteo limitait les téléchargements (HTTP 429). La production a conservé les 132 + 88 + 306 cumuls valables pour 14 h de la grille précédente. La carte utilise déjà la nouvelle interpolation et les balises de 14 h 09. La conversion horaire a été vérifiée sur les séries enregistrées et doit prendre le relais lors du prochain renouvellement réussi. Si la première requête est limitée et que le cache reste utilisable, les autres lots attendent le prochain essai.
- Contrôle dans Chromium mobile simulé à 320 et 390 px en sombre et en clair. Vérification des infobulles, de la superposition des chiffres, de la conservation du cadrage et du retour à la hauteur au sol. Essais avec et sans relevés locaux, avec le relief embarqué et des tuiles de relief enregistrées. Aucun essai sur téléphone Android physique.
- Compilation JDK 17 et outils Android 35. Conservation des ressources natives et des 3 397 classes de bibliothèques de la version 0.10.53. Contrôle du contenu des 264 ressources web, de l’alignement, des signatures Android v2 et v3 et du maintien du certificat.

# Météo74 0.10.53

27 décembre 2026 · Android 97

- 572 tests Node réussis. Vérification des fenêtres glissantes de 24 heures, du changement d’heure de validité, des données manquantes ou futures, du repli en cas de panne et du maintien des sept couches existantes.
- Contrôle du service de production à 13 h, heure de Paris. Les 132 points de la grille départementale, les 88 points supplémentaires et les 306 points de la grille régionale fournissent tous un cumul. Les hauteurs au sol restent disponibles séparément. Ces cumuls proviennent du modèle et ne constituent pas une mesure de terrain.
- Dans Chromium mobile, contrôle de **Montagne → Carte** et **Carte → Neige** en clair et sombre, à 320 et 390 px. Tests avec une grille réelle et des données simulées, dont 75 cm au sol pour 4,2 cm de chutes, zéro centimètre de chutes et une grille sans cumul. Les boutons conservent le cadrage et le choix reste mémorisé. Vérification de la légende, des chiffres, des infobulles et des changements rapides de couche. Essais sans les tuiles vectorielles distantes et sans appareil Android physique.
- Compilation JDK 17 et outils Android 35. Conservation des ressources natives et des 3 397 classes de bibliothèques de la version 0.10.52. Contrôle du contenu des 264 ressources web, de l’alignement, des signatures Android v2 et v3 et du maintien du certificat.

# Météo74 0.10.52

27 décembre 2026 · Android 96

- 563 tests Node réussis. Vérification du filtre LIVE sur la galerie et la carte, de sa combinaison avec la recherche, des 114 sélections de ski, du retour à la photo, de l’arrêt en arrière-plan, du nettoyage des lecteurs et du rejet des listes HLS terminées.
- Les 662 vues précédentes sont conservées. 15 vues existantes et 23 nouvelles proposent une vidéo en direct. Sur les 38 directs, 15 sont rattachés à 11 domaines. Les autres restent accessibles depuis la galerie et sa carte. Les sites sans fiche de ski dans Météo74, dont Bessans et Les Karellis, y figurent sous leur propre nom.
- Contrôle des listes et segments des neuf directs HLS puis de leur décodage dans Chromium mobile. Lecture du flux MJPEG à Nâves. Vérification des trois sources Angelcam du Bouveret et lecture intégrée de Chablais-City. Deux autres lecteurs, réservés au site des Contamines, restent des liens sur les photos du domaine.
- Les 25 vidéos YouTube étaient signalées en direct et intégrables au contrôle. Les 25 pages du lecteur ont répondu en HTTP 200. Pour les deux essais de lecture intégrée aux Gets et au lac d’Annecy, le navigateur de test a bloqué les requêtes de vidéo pour absence d’en-tête CORS. La lecture de ces vidéos reste à confirmer sur téléphone. Le bouton « Ouvrir YouTube » reste accessible.
- Tests tactiles avec lecteurs simulés, y compris à 320 × 568 et 360 × 270. Correction du chevauchement en paysage et du risque de masquage des commandes après un appui rapide. Contrôles de navigation, des gestes et des changements de mode.
- Compilation JDK 17 et outils Android 35, ressources natives de la 0.10.51 et bibliothèques AndroidX existantes. Vérification des 264 ressources web embarquées, de l’alignement, des signatures v2 et v3 et du maintien du certificat. Aucun essai sur téléphone physique.

# Météo74 0.10.51

27 décembre 2026 · Android 95

- 557 tests Node réussis. Les 347 vues précédentes sont conservées. Les 315 ajouts incluent 130 vues en Haute-Savoie. Les 662 vues ont des adresses distinctes et 398 sont liées à au moins un domaine.
- Contrôle des 114 fiches de ski. Les 96 fiches avec caméras montrent les vues dédiées au domaine. Les 18 autres n’affichent ni bouton, ni section, ni suggestion de proximité.
- Chromium mobile en mode clair et sombre avec réponses réseau simulées. À 360 px, contrôle des transitions entre Cordon, Lullin, Romme et Mont-Saxonnex. À 390 px, contrôle du zoom tactile, du déplacement et des huit filtres. Le regroupement optimisé conserve les mêmes groupes sur 63 cas de test.
- Contrôle des images JPEG des 35 webcams Inforoute intégrées avec le code Java. La disponibilité des images dépend du diffuseur. Les repères sans coordonnées précises restent indicatifs.
- Compilation avec le JDK 17 et les outils Android 35. Ressources natives de la 0.10.50 et bibliothèques AndroidX existantes. Vérification des 261 ressources web embarquées, de l’alignement, des signatures v2 et v3 et du maintien du certificat. Aucun essai sur téléphone physique.

# Météo74 0.10.50

27 décembre 2026 · Android 94

- 556 tests Node réussis. L’actualisation simulée au quart d’heure suivant retire le petit soleil lorsque le signal devient isolé. Contrôles de nuit, de pluie, de brouillard, d’unité incorrecte, de données manquantes et de cumul décalé.
- Comparaison avec la 0.10.49 sur 1 560 heures de prévision pour 13 lieux, à partir de réponses Open-Meteo du 27 décembre. Sur 523 heures de jour, 26 pictogrammes de ciel couvert et 4 de nuages bas indiquent désormais des éclaircies possibles. Les 30 heures sont sèches. Les données météo, y compris les températures et les précipitations, restent identiques. La comparaison porte sur les sorties de l’application et ne mesure pas leur justesse par rapport au temps observé.
- À Reignier-Ésery, le jeu de données de 10 h donne des éclaircies possibles à 11 h et à midi et un ciel couvert de 13 h à 16 h. Contrôle de la fiche et de la carte sur 120 heures. Chromium mobile à 320 et 390 px en clair et en sombre, défilement tactile des 24 heures sans comparateur, concordance de la période sélectionnée sur les deux écrans.
- Code Android recompilé avec le JDK 17 et les outils Android 35. Ressources natives de la 0.10.49 et bibliothèques AndroidX existantes. Vérification des 261 ressources web embarquées, de l’alignement, des signatures v2 et v3 et du maintien du certificat. Aucun essai sur téléphone physique.

# Météo74 0.10.49

27 décembre 2026 · Android 93

- 551 tests Node réussis. Vérification des scénarios locaux opposés aux prévisions globales, de la limitation des valeurs isolées, des échéances courtes, des données manquantes et de la bascule entre les deux grilles suisses. Contrôle du remplacement de la température AROME par AROME HD et du maintien des scénarios complets de pluie et de neige.
- Relecture de 1 560 heures sur 13 points à partir des réponses Open-Meteo. Vérification des valeurs hors plage, de la cohérence des cumuls et de la phase. Comparaison de la fiche et de la carte de Reignier-Ésery sur 120 heures. Les données reçues comprenaient la température et le vent d’AROME HD, sans couverture totale ni code météo pour cette grille.
- Chromium mobile à 320 et 390 px en clair et en sombre. Les 24 heures défilent au toucher, sans fenêtre de comparaison. Le pictogramme, le libellé et les températures de la période sélectionnée restent identiques après passage à la carte.
- Code Android recompilé avec le JDK 17 et les outils Android 35. Ressources natives de la 0.10.48 et bibliothèques AndroidX existantes. Vérification des 261 ressources web, de l’alignement, des signatures v2 et v3 et de la continuité du certificat.
- Aucun essai sur téléphone physique ni mesure de la précision des prévisions sur la durée.

# Météo74 0.10.48

27 décembre 2026 · Android 92

- 544 tests Node réussis. Cas couverts incluant les désaccords à trois contre deux, les deux grilles suisses, les éclaircies brèves, le cumul horaire atypique, la pluie minoritaire, la neige, le verglas, les réponses incomplètes et le passage au modèle de secours.
- Relecture de 1 560 heures sur 13 points à partir de réponses Open-Meteo enregistrées. Vérification des plages inchangées hors de la comparaison et des groupes de précipitations. À Reignier-Ésery, les heures de la fiche et de la carte ont été comparées sur 120 heures. Pour le 27 décembre à 11 h, les six couvertures de 0, 100, 100, 91, 78 et 95 % donnent 93 % et un ciel couvert. À midi, la synthèse donne 82 % et un ciel nuageux avec éclaircies.
- Chromium mobile à 320 et 390 px, en clair et en sombre. Contrôle du comparateur à Reignier-Ésery et du passage de la fiche à la carte à Annecy, avec les réponses enregistrées et des données de test pour les points restants. Vérification des heures, des pictogrammes, des températures et du retour à la fiche.
- Code Android recompilé avec le JDK 17 et les outils Android 35. Ressources natives de la 0.10.47 et bibliothèques AndroidX existantes. Vérification des 261 ressources web, de l’alignement, des signatures v2 et v3 et de la continuité du certificat.
- Ces essais vérifient le fonctionnement de l'application. Aucun essai sur téléphone physique ni comparaison de la justesse des prévisions avec des observations sur plusieurs semaines.

# Météo74 0.10.47

27 décembre 2026 · Android 91

- 525 tests Node réussis. Vérifications des cumuls à midi et à minuit, des deux changements d’heure, des prévisions en désaccord, des réponses tardives, de la réutilisation des fiches et du chargement par groupes.
- Chromium mobile en 320 et 390 px, en clair et en sombre. Réponses Open-Meteo enregistrées à Annecy et sur douze communes, complétées par des données de test pour simuler les autres points. Contrôle du créneau, des températures, du pictogramme, du texte, des limites de la bulle et de trois retours successifs sur la carte. Aucun essai sur téléphone physique ni mesure de la justesse météorologique sur la durée.
- Grille thermique de 90 000 cellules comparée avec et sans tâche en arrière-plan. Contrôle de la neige avec relief embarqué et stations simulées sur 40 000 points. Pas d’écart de hauteur observé. Le temps de réponse dépend aussi du réseau et des fournisseurs.
- Code Android recompilé avec le JDK 17 et les outils Android 35. Ressources natives et bibliothèques AndroidX reprises de la 0.10.46. Les 261 ressources web embarquées ont été comparées aux sources. Alignement, signatures v2 et v3 et continuité du certificat contrôlés.

# Météo74 0.10.43

26 décembre 2026 · Android 87

- 506 tests Node réussis. Échos synthétiques en approche, en éloignement et immobiles, absence de données, expiration, neige et codes de précipitations verglaçantes.
- Chromium mobile à 320 et 390 px, données météo de test. Vérification du résumé, du graphique réservé à la fiche et du passage de l’alerte au radar. Deux fichiers RZC réels décodés dans le worker, risque de pluie verglaçante simulé. Pas de validation sur téléphone physique ni de mesure du taux de réussite en conditions réelles.
- APK signé, alignement, certificat et ressources web vérifiés.

# Météo74 0.10.42

26 décembre 2026 · Android 86

- 279 communes du département et 279 sources distinctes. Les entrées de recherche locales utilisent les coordonnées des mairies. Les homonymes hors du secteur sont exclus de la sélection des photos.
- 245 nouvelles photographies converties en WebP, téléchargées à la demande. Un échec de chargement déclenche une tentative sur Wikimedia Commons pour ces ajouts. La vue de Loisin est une archive signalée. La photo de Reignier-Ésery est prise depuis Lucinges.
- Paramètres avec crédits et liens vers les licences. Recadrage et réglages de contraste et saturation à l’affichage.
- 503 tests Node. Vérification sous Chromium mobile avec fichiers locaux et météo de test, chargement des 279 photos, affichage des 279 crédits, accueil et détail à Reignier. Aucun essai sur appareil physique.

# Météo74 0.10.41

26 décembre 2026 · Android 85

- Accueil et fiche avec logo sur le fond, contraste renforcé, altitude séparée et graphique horaire partagé.
- Catalogue de 34 communes. Vérification du nom, des limites rectangulaires et du pays lorsqu’il est connu. Images CC0 ou domaine public, prises au sol. Les 34 fichiers WebP servis en ligne ont été comparés aux originaux optimisés.
- 502 tests Node réussis. Vérification sous Chromium mobile avec données de test, thème clair à 320 px et sombre à 390 px, navigation et fiche sans photo. Aucun essai sur appareil physique.
- APK signé, signatures v2 et v3 contrôlées.

# Météo74 0.10.40

26 décembre 2026 · Android 84

501 tests réussis. Vérification du graphique sans chiffres sur la courbe et du tableau climatique sur mobile simulé. Contrôle indépendant du calcul sur les 10 958 journées de Gex de 1991 à 2020. Moyennes annuelles des minimales, moyennes et maximales de 5,9 °C, 9,8 °C et 13,7 °C. Précipitations moyennes de 1 530,5 mm par an, 76 jours de gel et 159 jours avec au moins 1 mm. Aucun essai sur téléphone physique.

Java recompilé avec JDK 17 et D8. Ressources et bibliothèques natives de la version 74 réutilisées. APK aligné, signatures v2 et v3 vérifiées et comparaison des fichiers web aux sources.

# Météo74 0.10.39

26 décembre 2026 · Android 83

500 tests réussis, notamment sur le risque de pluie sans cumul, le cumul à minuit, la provenance de l’ensoleillement, la correction temporaire par mesure directe et les moyennes climatiques. Contrôle du chargement des 10 958 journées à Gex et des douze lignes du tableau sur écran mobile simulé à 320 px. Pas de comparaison rétrospective des erreurs de prévision, ni d’essai sur téléphone physique.

Java recompilé avec JDK 17 et D8. Ressources et bibliothèques natives de la version 74 réutilisées. APK aligné, signatures v2 et v3 vérifiées et comparaison des fichiers web aux sources.

# Météo74 0.10.38

26 décembre 2026 · Android 82

496 tests réussis, avec contrôle du résumé sur six heures par temps sec, avec précipitations et avec valeurs manquantes. Fiche de Gex vérifiée dans Chromium mobile simulé à 320 et 390 px en modes clair et sombre. Contrôles de navigation sur les neuf durées, des extrêmes, de l’axe fixe et du défilement dans les deux sens. Aucun essai sur téléphone physique.

Java recompilé avec JDK 17 et D8. Ressources et bibliothèques natives de la version 74 réutilisées. APK aligné, signatures v2 et v3 vérifiées avec le certificat existant et comparaison des fichiers web aux sources.

# Météo74 0.10.37

26 décembre 2026 · Android 81

495 tests réussis. Vérification du graphique dans Chromium mobile simulé à 320 et 390 px en modes clair et sombre. Contrôle du changement de jour, de la continuité des bandes entre température et pluie, du défilement dans les deux sens et de la stabilité de l’axe. Aucun essai sur téléphone physique.

Java recompilé avec JDK 17 et D8. Ressources et bibliothèques natives de la version 74 réutilisées. APK aligné, signatures v2 et v3 vérifiées avec le certificat existant et comparaison des fichiers web aux sources.

# Météo74 0.10.36

26 décembre 2026 · Android 80

495 tests réussis, dont cinq nouveaux contrôles sur le lissage sans dépassement, les heures manquantes, les changements de modèle, le repli et la synchronisation avec le graphique. Essais dans Chromium mobile simulé avec des données de Gex, en vérifiant le déplacement entre deux heures, l’inertie, les deux directions et l’axe fixe. Pas de mesure de performance sur téléphone physique.

Dans la réponse de Gex, les séries AROME, ICON-CH1 et ICON-CH2 avaient des durées différentes. Le calcul vérifie la disponibilité à chaque heure. Aucune réduction d’erreur mesurée sur un historique de stations à ce stade.

Java recompilé, ressources et bibliothèques natives reprises de la base signée du code 74. Signature v2 et v3 vérifiée avec le certificat existant et comparaison des fichiers web embarqués.

# Météo74 0.10.35

26 décembre 2026 · Android 79

490 tests réussis. Vérification des bornes à 168 heures de part et d’autre de l’heure de référence, des lacunes, du cumul et de l’axe fixe. Série de 337 heures obtenue pour Gex. Contrôles dans Chromium mobile simulé à 320 et 390 px, en clair et sombre, des neuf durées, des graduations horaires, du curseur aux deux extrémités, des flèches et du retour à l’heure actuelle.

Java recompilé avec JDK 17 et D8. Ressources et bibliothèques natives de la version 74 réutilisées. APK aligné et signé avec le certificat existant, vérification v2 et v3 et comparaison des fichiers web aux sources. Aucun essai sur téléphone physique.

# Météo74 0.10.34

26 décembre 2026 · Android 78

490 tests réussis. Vérification des plages froides, des valeurs constantes et des lacunes. À Gex, sur les 576 heures testées, les graduations de −10 à 15 °C restent identiques sur les sept durées et lors des glissements. Contrôles en simulation mobile à 320 et 390 px, en clair et sombre, des extrema, du retour à l’heure actuelle et du cumul.

Java recompilé avec JDK 17 et D8. Ressources et bibliothèques natives de la version 74 réutilisées. APK aligné et signé avec le certificat existant, vérification v2 et v3 et comparaison des fichiers web aux sources. Aucun essai sur téléphone physique.

# Météo74 0.10.33

26 décembre 2026 · Android 77

488 tests réussis, avec contrôle du changement d’heure et des données manquantes. Simulation mobile à 320 et 390 px avec 576 heures obtenues pour Gex. Vérification des sept durées, du glissement horizontal dans les deux sens, des flèches, du début et de la fin de période, des extrêmes et du retour à l’heure actuelle. Contrôle du rendu en thèmes clair et sombre.

Java recompilé avec JDK 17 et D8. Ressources et bibliothèques natives de la version 74 réutilisées. APK aligné et signé avec le certificat existant, vérification v2 et v3 et comparaison des fichiers web aux sources. Aucun essai sur téléphone physique.

# Météo74 0.10.32

26 décembre 2026 · Android 76

487 tests réussis, dont la sélection des heures passées, les lacunes, le changement d’heure et la continuité des couches régionales. Sur Chromium mobile simulé à Gex, vérification des sept durées, des boutons Mini et Maxi, de la sélection tactile et des thèmes clair et sombre. Une interruption simulée du service historique laisse les prochaines heures disponibles. Vérification du changement rapide de couches et du rendu sur une seule grille.

Java recompilé avec JDK 17 et D8. Ressources et bibliothèques natives de la version 74 réutilisées. APK aligné, signatures v2 et v3 vérifiées, contenu web comparé aux sources et téléchargement GitHub vérifié. Aucun test sur téléphone physique.

# Météo74 0.10.31

26 décembre 2026 · Android 75

485 tests réussis. Vue mobile simulée à Gex en thème sombre, largeurs 320 et 390 px. Contrôle du libellé de l’altitude, des sept durées, de la dernière heure et du maintien de la sélection. Vérification du rendu régional avec les données téléchargées et en simulant la panne des deux modèles fins avec une réponse réelle ICON-EU de 42 points. Contrôle des valeurs calculées à Gex, Saint-Claude et Nyon et du cas sans aucune grille régionale.

Java recompilé avec JDK 17 et D8, bibliothèques et ressources natives reprises de la version 74. Fichiers web comparés aux sources et APK aligné, signatures v2 et v3 vérifiées avec le certificat existant. Aucun test sur téléphone physique.

# Météo74 0.10.30

26 décembre 2026 · Android 74

481 tests réussis. Vérification des associations des 114 fiches, dont 36 nordiques. Décodage dans Chromium des 136 nouvelles vues et de leurs vignettes à partir des images collectées chez les diffuseurs. Test Java de l’extraction d’une image du flux de Nâves et du rejet des trames invalides. Les positions des repères sont indicatives lorsque les coordonnées exactes manquent.

Simulation mobile 390 × 820 avec les sept filtres géographiques, le filtre Ski de fond et les 347 vues. Ouverture, zoom, carte et retour à la fiche pour Nâves, Plaine-Joux aux Brasses, le Val Ferret et la vallée de Chamonix. Aucun essai sur appareil physique. Ressources et bibliothèques natives de la version 70 réutilisées, Java recompilé, fichiers web comparés à ceux du projet, signatures v2 et v3 vérifiées. APK téléchargé depuis GitHub et comparé octet par octet.

# Météo74 0.10.29

26 décembre 2026 · Android 73

Les estimations sont expliquées dans les paramètres. Contrôle du rendu des cartes et des paramètres dans Chromium tactile simulé, avec contrôle du débordement à 320 et 390 px dans les paramètres. Tests des températures calculées et mesurées sans préfixe et des fiches de neige. APK signé avec le certificat existant, vérifié en v2 et v3. Les bibliothèques et ressources natives de la version 70 sont réutilisées avec le Java recompilé et les fichiers web vérifiés. Aucun essai sur appareil physique.

# Météo74 0.10.28

26 décembre 2026 · Android 72 · 479 tests réussis.

Contrôle des crédits repliables sur les cartes météo, radar, neige et prévisions dans Chromium tactile simulé. Paramètres testés à 320 et 390 px, sans défilement horizontal. Relecture de données météo enregistrées sur la carte. Test du symbole ≈ et du libellé de la fiche pour un relevé direct et une estimation. APK assemblé avec les outils Android 35, les ressources natives et bibliothèques de la version 70, les classes Java recompilées et les nouveaux fichiers web. Certificat v2/v3 identique. Pas de test sur téléphone physique.

# Météo74 0.10.27

26 décembre 2026 · Android 71 · 478 tests réussis.

## Sources

Contrôle dans Chromium sur écran tactile simulé de 390 × 820. Les crédits météo, neige et prévisions sont repliés par défaut, sans débordement à l’ouverture. APK assemblé avec les outils Android 35, les ressources natives et les bibliothèques de la version 70, les classes Java recompilées et les nouveaux fichiers web. Signature v2 et v3 vérifiée avec le certificat de la version 70. Pas de test sur téléphone physique.

# Météo74 0.10.26

26 décembre 2026 · Android 70 · 478 tests réussis après le correctif serveur.

## Températures observées

Reconstitution partielle du 26 décembre à 12 h 53 (Paris) avec 77 relevés CREA, Météo-France et SLF, les grilles de midi et le relief Android. Dans la maille locale des capteurs, le calcul passe de 18,7 à 7,7 °C au refuge des Prés et de 16,7 à 5,1 °C au Couvercle. Les valeurs calculées aux points de Chamonix, Albertville et Bourg-Saint-Maurice sont inchangées. Ce test contrôle la propagation des mesures, sans établir la température réelle de chaque maille.

Le serveur conserve les valeurs isolées à titre indicatif. Le contrôle exige au moins trois sites distincts de référence à moins de 370 m de dénivelé et dans un rayon de 45 km, dont un à 20 km au plus. Une confirmation à 15 km ou moins protège les épisodes chauds locaux. Les tests couvrent aussi les inversions, le vieillissement et les doublons.

## Webcams des fiches de ski

Contrôle des 114 fiches par rapport au catalogue. 60 disposent de vues associées au domaine, 22 présentent les alentours et 32 ne présentent aucune vignette. Les filtres de la galerie générale restent indépendants.

Essai tactile dans Chromium en 390 × 820 avec des images enregistrées localement. Vérification des quatre rubriques, du plein écran avec zoom, du retour depuis la carte, de Notre-Dame-de-Bellecombe, de Cordon, de Flumet, de Tignes et du site nordique des Saisies en mode sombre. Pas d’essai sur appareil physique.

# Météo74 0.10.25

26 décembre 2026 · Android 69 · 475 tests réussis après adaptation du sélecteur simulé pour les marqueurs.

## Carte des webcams

Les 211 entrées ont les mêmes identifiants, images et sources que dans la 0.10.24. Test de couverture sans doublon à trois échelles et test de deux points confondus. Les coordonnées combinent les indications des diffuseurs et des positions indicatives de lieux ou de remontées.

Essai Chromium tactile 390 × 820 avec des tuiles OpenStreetMap enregistrées localement. Vérification du zoom sur un groupe, du recentrage, du choix entre les deux vues de L’Étape, de la recherche vide de résultats, du filtre Val d’Arly, de l’ouverture de Flumet et du retour à la galerie après changement d’onglet. Pas d’essai sur appareil physique.

# Météo74 0.10.24

26 décembre 2026 · Android 68 · 474 tests réussis.

## Catalogue des webcams

211 vues dans 77 lieux. Les 93 ajouts comprennent 32 vues en Haute-Savoie, 37 en Savoie, 9 dans l’Ain et 15 dans le Jura. Vingt fiches de ski hors Haute-Savoie donnent accès à la galerie, dont le plateau de Retord avec la mention Aux alentours pour Les Plans d’Hotonnes.

Les 93 grandes images et 87 vignettes distinctes ont été téléchargées et décodées. Contrôle de la date de modification annoncée par le serveur au 26 décembre. Certaines images intégrées directement ne communiquent pas leur date à l’application. Les images du jour ont été rejouées dans Chromium en simulation mobile, avec contrôle de la largeur native de chaque nouvelle vue et des quatre filtres départementaux. Aucun essai sur téléphone physique. L’actualisation ultérieure dépend des diffuseurs.

# Météo74 0.10.23

26 décembre 2026 · Android 67 · 473 tests réussis.

## Webcams

Essai dans Chromium en simulation tactile avec le panorama Trinum de la télécabine de l’Essert à Abondance (3 480 × 600). En portrait de 390 × 820, le cadrage initial mesure 590 pixels CSS de haut, contre 67 en vue entière. Contrôles effectués sur le pincement, le déplacement à un doigt, le maintien du cadrage après actualisation, le masquage des commandes, le passage en paysage 820 × 390 et le retour à la galerie. Aucun essai sur téléphone physique. La résolution dépend de la caméra.

# Météo74 0.10.22

26 décembre 2026 · Android 66 · 472 tests réussis. Pas d’essai sur téléphone physique.

## Neige au sol

Comparaison avec la 0.10.21 sur le même instantané du 26 décembre, 216 points utilisés. Les bulletins des domaines du jour sont conservés à leur position et à leur altitude. La correction des pentes nécessite le modèle régional, le relief, le réseau de vallées et au moins six points de calibration. Elle ne modifie pas les hauteurs sous 1 000 m.

Grille de 200 m. Paires adjacentes, diagonales comprises, déjà enneigées des deux côtés (au moins 1 cm en 0.10.21), avec un dénivelé de 20 à moins de 200 m. Le secteur Jura testé couvre 5,83 à 6,12° E et 46,15 à 46,47° N. Ces chiffres mesurent la continuité, indépendamment de la justesse des hauteurs.

| Indicateur | 0.10.21 | 0.10.22 |
|---|---:|---:|
| Baisses supérieures à 5 cm en montée, Jura (17 412 paires) | 99 | 8 |
| Idem, région (981 047 paires) | 8 093 | 1 880 |
| Écarts absolus supérieurs à 20 cm, région | 31 400 | 17 288 |
| Écarts absolus supérieurs à 20 cm, Jura | 130 | 116 |

Contrôle complémentaire au pas de 50 m dans des carrés de 8 km de côté. Les baisses de plus de 2 cm pour au moins 5 m de montée diminuent autour de La Vattay (455 à 169) et de la Faucille (406 à 135). Elles augmentent près du Crêt de la Neige (8 à 13) et dans le secteur Flumet – La Giettaz (0 à 2).

## Écart aux mesures masquées

Dix groupes de blocs géographiques de 6 km. Pour chaque groupe, retrait des points testés et de leurs voisins à moins de 1 km et 120 m de dénivelé. Exclusion des étages approximatifs du calcul de l’erreur. Erreur absolue moyenne sur 194 relevés de 19,33 à 18,63 cm, dont 18,86 à 16,09 cm sur les neuf relevés du secteur Jura. Certains points se dégradent, notamment Notre-Dame-de-Bellecombe. Cette comparaison sur une seule situation a servi au réglage. Elle ne mesure pas la performance sur toute la saison.
