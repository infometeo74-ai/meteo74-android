# Météo74 pour Android

Version 0.10.80 · 29 décembre 2026 · `fr.meteo74.android`

Sur la fiche d’un lieu, le nom et l’heure apparaissent en haut à gauche, à côté des commandes. La température est suivie de sa variation sur une heure, par exemple « +1,2 °C en 1 h ». L’icône météo agrandie apparaît en bas à gauche de la photo, face aux prévisions minimale et maximale. La description du ciel reste accessible au lecteur d’écran. Le bandeau sous la photo réunit le ressenti, le vent, l’humidité et l’altitude.

La flèche passe du jaune au rouge quand la température monte et du turquoise au bleu-violet quand elle baisse. Une flèche grise horizontale indique une température stable. L’inclinaison de la flèche et la valeur signée permettent de lire la tendance sans distinguer les couleurs.

Après arrondi au dixième de degré, un écart de 0 à 0,2 °C est considéré comme stable. Une hausse ou une baisse est légère de 0,3 à 0,9 °C, modérée de 1 à 1,9 °C et forte à partir de 2 °C. Ces seuils sont des choix d’affichage.

Pour connaître la source de la variation, dépliez le détail de la température sous le bandeau. Une variation mesurée compare deux relevés du même thermomètre de référence espacés d’une heure. Une estimation utilise les variations des stations proches retenues pour le lieu, pondérées après comparaison sur chaque poste, ou deux valeurs de la même série Open-Meteo au quart d’heure. La flèche disparaît quand les données sont périmées ou sans paire exploitable.

## Accueil et alertes

Le logo est centré entre les boutons d’actualisation et de réglages. Par défaut, l’accueil présente une grande carte pour le lieu principal, les autres favoris en tuiles puis le radar local. La fiche conserve le résumé et le graphique horaires. L’alerte de précipitations à 30 minutes repose exclusivement sur les échos radar récents et leur déplacement. Le délai est affiché à la minute. La température locale et les données du modèle servent uniquement à estimer la forme des précipitations. Elle fonctionne au premier plan sur l’accueil et la fiche, sans notification système.

Sur les petites et grandes tuiles de localité, l’icône météo apparaît sous les températures minimale et maximale. Le fondu s’étend plus loin vers la gauche, sous les informations. La photo redevient nette au même endroit à droite. Chaque lieu couvert par le radar peut afficher sa propre alerte de précipitations sous l’icône. Touchez cette ligne pour ouvrir le radar centré sur le lieu ou le reste de la tuile pour ouvrir sa fiche. Quand le radar est indisponible ou trop ancien, la ligne disparaît. Son absence ne garantit donc pas un temps sec.

## Personnaliser l’accueil

Un appui long sur une tuile ou le bouton **Modifier** ouvre l’éditeur. Le bouton **+** affiche les communes et stations, la position du téléphone, le radar local, les huit cartes, les webcams, les prévisions par heure et par jour, les mesures des stations météo, la neige et les pistes, les alertes et les heures de soleil. Les webcams avec photo affichent leur dernière vue disponible. Dans les tuiles visibles, le lecteur des webcams en direct démarre automatiquement sans son si le diffuseur le permet. Le toucher ouvre le lecteur agrandi. Les vidéos s’arrêtent hors écran, pendant la modification, à l’ouverture d’une boîte de dialogue et en arrière-plan. En cas d’échec, la photo de la caméra reste visible si elle existe.

Faites glisser une tuile. Le cadre en pointillés indique sa future place et les autres tuiles se déplacent sous vos yeux. Relâchez pour enregistrer. Revenir au point de départ avant de relâcher conserve la disposition initiale. La poignée bleue ajuste sa hauteur verticalement et sa largeur horizontalement. Un toucher permet de choisir **Gauche**, **Droite** ou **Toute la largeur**, puis de régler la hauteur et la répartition des deux colonnes de l’accueil. Lorsque deux bords sont proches, la poignée cale la hauteur sur la tuile voisine. Un trait bleu marque l’alignement. Pour deux tuiles côte à côte de hauteurs différentes, **Aligner les hauteurs** étend la plus courte. Les dimensions minimales dépendent de la largeur de l’écran et du contenu. Deux petites tuiles peuvent ainsi tenir à côté d’une grande. La flèche de retour dans la barre d’édition annule la dernière modification. Les modifications sont enregistrées sur l’appareil à chaque changement. **Terminé** revient à la consultation.

Le bouton **−** retire seulement la tuile. Dans le menu **•••**, **Lieux favoris** permet de modifier la liste des lieux et de choisir le premier lieu utilisé par le radar local et la tuile facultative **Alerte précipitations**. Les alertes intégrées à chaque commune restent indépendantes de ce choix. **Rétablir l’accueil par défaut** conserve les favoris. Sans lieu, le radar est centré sur la Haute-Savoie.

## Correction locale des prévisions

Chaque jour, Météo74 confronte les prévisions archivées à 24 et 72 heures aux mesures horaires validées de Haute-Savoie. Les températures futures sont ajustées dans les seuls secteurs où les essais récents montrent un gain. À 24 heures, une correction peut rester limitée à la nuit ou au jour. L’ajustement maximal est de 1 °C et diminue avec la distance et la différence d’altitude. Le téléphone utilise le relief embarqué pour éviter de reporter le réglage de l’autre côté d’une crête. Les observations actuelles et le radar conservent leur traitement distinct.

Le service `meteo74-learning` recalcule les résultats à partir de 28 jours glissants, jusqu’à J−2 UTC. Premier essai à 7 h 30 UTC, reprise à 15 h 30 si nécessaire. Une panne laisse les prévisions habituelles disponibles. L’application consulte le rapport régional en arrière-plan toutes les six heures au plus en fonctionnement normal. Un rapport de plus de cinq jours est écarté. La position du téléphone reste locale pour sélectionner la correction.

Depuis le 29 décembre, le service privé `meteo74-audit` enregistre aussi deux fois par jour les prévisions du moteur sur 18 postes publics. Le [protocole de suivi](validation/2026-12-29-suivi.md) décrit les mesures, les délais de validation et les limites.

La [note de météorologie locale](METEO_LOCALE.md) détaille les particularités régionales, les critères et les limites du calcul. Les résultats des essais figurent dans [VALIDATION.md](VALIDATION.md).

## Photos et prévisions

Les 279 communes de Haute-Savoie ont chacune une photo dans le catalogue. Le choix privilégie les panoramas, les vues du village et les paysages locaux. Loisin présente une vue d’archive signalée. Le catalogue comprend aussi 19 autres localités et 74 vues de stations ou de secteurs. Les 114 entrées de Montagne utilisent une vue du secteur ou de la commune associée. Ces images illustrent le lieu indépendamment du temps actuel. Les paramètres donnent accès aux crédits et aux licences individuelles.

Les photos se téléchargent à la demande. Sur les appareils compatibles, le cache conserve jusqu’à 24 images pour les prochaines consultations. Si le téléchargement échoue, l’application essaie la miniature de Wikimedia Commons. Le fond météo reste visible lorsque la photo est indisponible. Pour les communes de Haute-Savoie, la recherche locale utilise les noms et coordonnées de mairie de l’API Découpage administratif (Etalab, Licence Ouverte 2.0, décembre 2026).

Dans la région, la rubrique **Par période** de la fiche ouvre directement le créneau correspondant dans **Prévisions**. La carte et la fiche partagent les mêmes heures en heure de Paris. Les heures écoulées sont écartées du créneau en cours. Les cumuls sont rattachés à l’heure qui se termine à l’horodatage indiqué. Par exemple, la pluie cumulée à midi appartient à la matinée. Le résumé des six prochaines heures reste glissant et peut couvrir plusieurs périodes. La fiche affiche la durée du jour, les horaires du soleil, le point de rosée calculé et les rafales lorsque les données le permettent.

Un risque de précipitations à partir de 30 % apparaît dans le résumé même si le cumul prévu est nul. Lors de la comparaison des modèles, un relevé direct disponible dans l’heure de référence, à moins de 20 minutes de l’heure de la météo courante, peut ajuster les températures. La correction est plafonnée à 2,5 °C et décroît sur six heures. Un écart supérieur à 6 °C est écarté pour le modèle concerné.

En bas de fiche, le diagramme et le tableau présentent des estimations climatiques pour 1991–2020. Les données ERA5-Seamless sont demandées à Open-Meteo aux coordonnées du lieu à l’approche du graphique. Les douze derniers lieux consultés conservent leurs moyennes mensuelles en cache. Les températures sont les moyennes des minima, moyennes et maxima journaliers. Les précipitations sont les moyennes des cumuls mensuels. La ligne Année donne les moyennes des températures journalières sur les 10 958 jours et le cumul moyen annuel. Les compteurs indiquent les jours de gel (minimum inférieur à 0 °C) et les jours avec au moins 1 mm de précipitations par an. Une série incomplète est signalée comme indisponible.

Le graphique associe la température horaire (courbe orange) aux précipitations (barres bleues, en mm d’eau par heure). Le graphique couvre 7 jours avant et 7 jours après l’heure actuelle. La vue initiale de 12 h et le zoom de 6 h conservent le détail horaire et permettent d’avancer ou de reculer d’une heure avec les flèches. Le curseur parcourt les 337 heures de la série Open-Meteo. Les durées de 24 h à 7 jours restent disponibles. Faire glisser vers la droite pour remonter le temps et vers la gauche pour avancer. Le bouton « Maintenant » recentre le graphique. L’axe thermique est fixé à partir de toutes les heures disponibles pour le lieu, quelle que soit la durée affichée. Les graduations restent en place lors du défilement. Le trait bleu horizontal indique 0 °C. Minimum, maximum, moyenne et cumul concernent la fenêtre affichée. Toucher un extrême sélectionne son heure. Une heure manquante interrompt le tracé et le cumul reste vide si des précipitations sont inconnues. L’altitude dans « Ma position » correspond au terrain, avec l’altitude du modèle en secours.

La température sélectionnée reste visible au-dessus de la courbe. Quand la période est entièrement sèche, un message remplace les barres vides. Les journées alternent entre deux teintes, de minuit à minuit en heure de Paris. Les en-têtes s’adaptent à l’espace visible. La courbe lissée passe par les valeurs horaires sans marqueurs. Seule une valeur isolée entre deux lacunes conserve un point. Le glissement est continu avec une décélération en fin de geste, désactivée en mode de réduction des animations.

Les cartes horaires défilent sans ouvrir de fenêtre. La fiche et la carte partagent le même calcul. Au-delà des 120 premières heures, la comparaison des modèles disponibles se poursuit pour le ciel et la nature des précipitations jusqu’à J10 sur la fiche et J14 sur la carte. La série principale conserve les horaires et les cumuls à ces échéances. La fiche de station compare cinq jours, séparément pour chaque altitude.

À chaque actualisation, Météo74 compare la couverture nuageuse au début de l’heure et la durée d’ensoleillement prévue pendant cette heure. Même avec 85 % de nuages ou plus, le pictogramme peut montrer une éclaircie si au moins deux familles de modèles la prévoient. Ce calcul concerne les heures sèches de jour. Le ciel reste représenté comme très nuageux.

Le calcul demande au moins 20 minutes de soleil en moyenne pondérée et 40 % du poids des modèles en faveur d’une trouée d’au moins 15 minutes. Dès 90 % de couverture, en présence d’une couche basse importante ou en cas de pluie minoritaire, les seuils passent à 30 minutes et 55 %. Ces seuils sont des règles d’affichage. La durée réelle d’une éclaircie peut varier. Le résumé d’une période exige ce signal pendant au moins un tiers des heures de jour de la période, avec suffisamment de données disponibles.

Pour le ciel, la température et le soutien à un scénario de précipitations, les poids de départ sont de 36 % pour les grilles suisses ensemble, 26 % pour AROME, 22 % pour ICON du DWD, 8 % pour GFS et 8 % pour ECMWF IFS. Ces poids sont des choix de calcul. Ils ne mesurent ni la probabilité de pluie ni la fiabilité observée. La répartition s’adapte aux données disponibles pour chaque variable. Les références de résolution et de portée sont celles des fiches Open-Meteo de [MétéoSuisse](https://open-meteo.com/en/docs/meteoswiss-api), [Météo-France](https://open-meteo.com/en/docs/meteofrance-api) et du [DWD](https://open-meteo.com/en/docs/dwd-api).

ICON-CH1 reçoit au départ 80 % du poids suisse lorsque les deux grilles répondent. ICON-CH2 prend progressivement le relais. Les poids d’AROME et des grilles suisses diminuent en fin de série. AROME HD remplace AROME pour la température lorsqu’elle est disponible. Les deux grilles françaises ne comptent jamais deux fois. Pour le vent et les rafales, la priorité va à une paire de valeurs complète sur une grille fine.

Un modèle isolé a une influence limitée sur le ciel, les couches de nuages, l’ensoleillement et la température. Par temps sec, le résumé quotidien privilégie les heures de jour. Pour confirmer une pluie face à un ciel initialement sec, le calcul demande au moins deux familles de modèles et au moins 55 % du poids disponible. Chaque cumul horaire provient d’un seul scénario complet. Une pluie peu confirmée peut rester signalée comme possible. L’heure de l’alerte imminente dépend exclusivement du radar.

À chaque heure où des précipitations sont prévues, Météo74 distingue pluie, neige et mélange à l’altitude du lieu. Le calcul confronte la température humide près du sol, la hauteur prévue de la limite pluie-neige et les indications du modèle retenu. Seuls les scénarios avec précipitations sur le créneau participent au choix. L’altitude de l’isotherme 0 °C aide à repérer une couche douce en altitude. Une transition incertaine peut donner « Pluie et neige mêlées ». L’application conserve le cumul en eau. En station, elle affiche un tiret si le cumul de neige du modèle contredit les phases prévues sur la journée.

Le calcul utilise les deux flancs autour du point à 2 et 4 km, dans six directions, sur le relief embarqué à un niveau de zoom constant. En vallée encaissée ou sur une crête marquée, il réduit l’influence des grilles les plus larges sur la phase. Les modèles annonçant une simple trace ont moins de poids lors d’un épisode bien plus arrosé. Le poids de la dernière prévision régionale décroît à mesure que sa série se termine. La température humide est déjà calculée à l’altitude demandée.

Pour les orages, la série automatique peut reprendre le même signal qu’ICON. Un code 95 isolé et lointain est réexaminé en fonction du soutien des différentes familles de modèles à une heure près et de l’instabilité prévue (CAPE). Un signal incertain peut rester indiqué comme « orage possible ». Une CAPE élevée ne déclenche jamais à elle seule une icône d’orage. La modération conserve les signaux des prochaines 24 heures, les orages secs, les codes explicites de grêle et d’orage fort et la pluie verglaçante. Ces règles de synthèse ne remplacent pas la vigilance officielle. [Codes et variables horaires Open-Meteo](https://open-meteo.com/en/docs) · [Limite pluie-neige, Météo-France](https://meteofrance.com/meteo-a-z/la-limite-pluie-neige)

Les résumés tiennent compte de la quantité d’eau de chaque phase et de leur chronologie. Lorsque pluie et neige atteignent chacune un quart de l’épisode, le libellé précise leur succession ou leur alternance. Pour un cumul nocturne isolé atteignant au maximum 0,5 mm en une ou deux heures et une journée sèche bien renseignée, le pictogramme montre le ciel de jour et le texte conserve la mention nocturne. La fiche régionale inclut le dernier intervalle jusqu’au minuit qui suit J10 et continue d’afficher dix jours.

Les paramètres expliquent comment les valeurs sont estimées. Les crédits sont regroupés par thème dans **Paramètres → Sources et licences**. Les paramètres donnent accès à la vigilance officielle et aux limites de responsabilité.

Les webcams s’ouvrent en plein écran. La pastille **LIVE** signale un direct vidéo. Pour les photos, pincez pour zoomer, glissez pour déplacer la vue et touchez une fois pour masquer ou retrouver les commandes. « Vue entière » affiche le panorama complet.

Les cartes utilisent les stations des départements voisins, de Suisse et de la Vallée d’Aoste jusqu’à 50 km du département. La carte de neige suit les fonds de vallée repérés sur le relief embarqué, même quand les relevés sont espacés. Le réseau régional se régénère avec `python release/prepare-valleys.py` à partir de `alps.bin`. Le profil de neige en remontant une vallée utilise les écarts entre les étages du même domaine ou entre des stations du secteur. Les crêtes réduisent le poids des stations éloignées dans la correction du modèle. Sur les versants, le calcul repère les transitions entre sol nu et sol enneigé par pas de 200 m. Il en déduit une altitude de transition locale et la compare au relief de chaque pixel. Une crête ou un creux entre deux points réduit leur influence mutuelle. La profondeur peut donc varier à altitude égale d’une vallée à l’autre. Une même maille météo utilisée par plusieurs pistes compte une seule fois à ses coordonnées et à son altitude d’origine. Les mesures locales restent prioritaires. La carte conserve le poids maximal des mesures horaires pendant six heures, puis le réduit progressivement. Les bulletins de Praz-sur-Arly et de Flumet sont distincts. La hauteur entre deux points reste une estimation.

Les réseaux voisins incluent les données adaptées de l’[Institut WSL pour l’étude de la neige et des avalanches SLF](https://www.slf.ch/) (IMIS et postes manuels, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), de MétéoSuisse et du [Centre fonctionnel de la Vallée d’Aoste](https://presidi2.regione.vda.it/str_dataview). Les températures italiennes sont associées à la plage d’une heure publiée. Les cumuls sur une heure exigent six intervalles suisses de dix minutes ou dix intervalles français de six minutes.

Les cartes d’observations utilisent une seule grille de 300 × 300 cellules, du centre de la Haute-Savoie jusqu’au fondu extérieur. Les points supplémentaires de relief et de neige affinent les estimations. Le contour du département reste un repère visuel. La grille régionale est calculée avec ICON-CH1 ou, en secours, ICON-D2. Si ces deux grilles sont absentes, les heures encore valables du cycle précédent peuvent être utilisées. En cas de panne, une grille plus large de 42 points ICON-EU peut prendre le relais. Les mesures manquantes restent inconnues sans bloquer les autres variables. En dernier recours, l’affichage s’appuie sur les relevés locaux et signale les lacunes.

## Installation et mises à jour

[Télécharger Météo74 0.10.77 pour Android](https://raw.githubusercontent.com/infometeo74-ai/meteo74-android/telechargements/Meteo74-0.10.77.apk)

Pour une première installation sur Android 7 ou plus récent, ouvre le lien depuis le téléphone, puis ouvre le fichier APK téléchargé et confirme l’installation. Si tu utilises Météo74 0.3.3 ou une version antérieure, installe cet APK par-dessus l’application pour conserver tes favoris.

À partir de Météo74 0.3.4, ouvre **Paramètres → Rechercher une mise à jour**, puis **Télécharger**. La première fois, Android peut te demander l’autorisation d’installer la mise à jour. Le téléchargement fonctionne en Wi-Fi ou sur données mobiles et peut reprendre après une interruption. L’application vérifie le fichier et la signature de Météo74 avant d’ouvrir l’installateur Android.

### Être prévenu des prochaines versions

À partir de la version 0.10.63, Météo74 vérifie les mises à jour à l’ouverture puis toutes les 15 minutes quand l’application reste affichée. En arrière-plan, une vérification est programmée toutes les deux heures avec une connexion réseau. Android peut la décaler pour économiser la batterie. Seule la description de la version est consultée automatiquement.

Si les notifications sont autorisées, une notification signale chaque nouvelle version détectée. Touchez-la pour consulter les nouveautés et choisir **Télécharger** ou **Plus tard**. Le petit **1** sur la roue des paramètres reste visible jusqu’à l’installation, même si vous fermez la notification ou refusez cette autorisation. Dans les paramètres, **Mise à jour disponible** donne accès au même écran. Si le réseau est indisponible, le dernier état connu est conservé.

## Relief et altitudes dans les Alpes

Le relief apparaît directement dans **Carte**, **Montagne**, **Prévisions** et **Radar**. Les courbes de niveau s’affinent avec le zoom sur les cartes météo. Dans **Carte**, touchez un point ou un repère de montagne pour consulter l’altitude du terrain et sa source. La pente et l’orientation sont calculées sur deux axes de 10 m lorsque les quatre voisins sont exploitables. Les 1 181 repères regroupent 757 sommets, 355 cols et 69 lacs.

La consultation ponctuelle utilise le [MNT LiDAR HD de l’IGN](https://geoservices.ign.fr/lidarhd), RGE ALTI ou [swisstopo](https://www.swisstopo.admin.ch/), selon la couverture. La maille de 50 cm désigne le pas horizontal du MNT LiDAR HD. La qualité verticale varie selon le terrain, la date et la position choisie. Le point d’un nom de lieu peut être décalé par rapport au sommet. Les altitudes des glaciers et des dômes de neige évoluent.

Le paquet régional de [Mapterhorn](https://mapterhorn.com/attribution/) couvre la Haute-Savoie et ses environs. Il est embarqué dans l’application, avec un pas d’environ 106 m à cette latitude. Les tuiles fines sont chargées selon la vue et la couverture. Sur la carte de neige, si des altitudes manquent, la couche de secours complète les zones concernées avec un raccord progressif. Les altitudes détaillées disponibles ailleurs restent en place. La mention « aperçu » signale une altitude de moindre résolution. En l’absence de réseau, les estimations de relief restent disponibles indépendamment des nouvelles observations météo.

Les requêtes de prévision utilisent l’altitude du point sélectionné. Les hauteurs des 279 communes de Haute-Savoie proviennent du terrain IGN LiDAR HD aux coordonnées du catalogue. Les points fixes de la carte disposent aussi d’une hauteur embarquée, avec Copernicus GLO-90 via Open-Meteo en complément. Les 1 524 lieux accessibles au zoom disposent d’une altitude intégrée. Toucher une commune dans Prévisions montre cette hauteur à côté du nom. Les lieux sans hauteur connue sont interrogés séparément pour préserver les altitudes des autres points. En cas de réponse incomplète ou d’erreur temporaire, la carte réessaie une fois pour les seuls points manquants encore utiles. Une limitation de débit interrompt la reprise immédiate.

Les températures des fiches s’appuient sur le relief pour choisir les stations comparables. L’altitude publiée d’un instrument, d’un départ ou d’un sommet de piste reste la référence de sa mesure. Dans **Carte**, la température et la neige au sol sont réévaluées à l’altitude du point touché quand les données le permettent. La résolution du modèle météo reste distincte de celle du terrain.

Dans **Radar**, l’altitude est calculée une fois par cadrage. La limite pluie-neige est confrontée au terrain de chaque pixel et au point précis lors d’un appui sur un écho. La quantité en mm/h vient toujours du produit radar choisi. L’écho se déplace sur les versants, tandis que le relief reste fixe.

Une demande d’altitude précise envoie les coordonnées du point consulté aux services d’altimétrie. La commune principale et la fiche ouverte sont consultées à la demande de l’écran. Pour **Ma position**, la lecture externe est déclenchée explicitement depuis le détail de température. Les autres favoris peuvent utiliser les données locales.

Sources complémentaires du relief et des repères, extraction du 20 décembre 2026 · © IGN – BD TOPO®, MNT LiDAR HD et RGE ALTI®, [Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). © swisstopo – swissNAMES³D 2026, swissALTI3D et modèle régional. © Regione Autonoma Valle d’Aosta, dati estratti dal Modello Digitale del Terreno. INGV TINITALY 1.1. [Liste des contributions de Mapterhorn](https://download.mapterhorn.com/attribution.json).

## Actualisation des données

Météo74 vérifie les données de l’écran visible à la reprise de l’application et au retour du réseau. Le bouton **Actualiser** permet de relancer la consultation. Une source peut publier le même relevé plusieurs fois de suite.

| Écran | Quand les données sont vérifiées |
| --- | --- |
| Accueil et détail d’une ville | Au prochain quart d’heure, même si l’écran reste ouvert |
| Carte | Le temps actuel se renouvelle au quart d’heure. Les observations et le cumul radar sont vérifiés toutes les 3 minutes, les relevés de neige toutes les 10 minutes. Les grilles horaires changent de validité à chaque heure pleine. |
| Montagne | Bulletins vérifiés par l’application toutes les 15 minutes et répertoire partagé synchronisé toutes les 30 minutes. Météo des stations consultées toutes les 20 minutes. |
| Radars et webcams | Toutes les 5 minutes pour les catalogues radar et les webcams visibles. Toutes les 2 minutes pour le satellite si la couche est activée. |
| Carte des prévisions | À l’heure pleine pour la carte locale, au changement de jour à Paris et toutes les 12 heures pour EC46. La fiche récente du même point est réutilisée pendant 15 minutes. |

La carte de neige au sol et l’onglet Montagne partagent les mêmes mesures. Une grille sans hauteurs exploitables déclenche une nouvelle tentative. Les relevés anciens ont moins de poids. Si le bulletin d’un domaine est indisponible, la fiche indique la dernière vérification. Les ouvertures de la veille ou vérifiées il y a plus de 90 minutes sont masquées.

La pluie, la bruine et la neige ont priorité sur les nuages bas pour les pictogrammes et les libellés. Les heures de précipitations ne servent plus à confirmer une couche de stratus. Une probabilité de pluie seule ne suffit pas à afficher de la pluie.

## Carte des prévisions

Dans **Prévisions**, la vue **Températures** affiche les minimales en bleu et les maximales en rouge pour l’échéance choisie. Les boutons **Minimales** et **Maximales** choisissent la grandeur représentée par le fond. La palette est celle des observations. Les 24 repères de la vue générale correspondent à des localités. Le champ de température utilise également 50 points de prévision sur le relief et en bordure de la carte. **Temps sensible** affiche les pictogrammes. Les noms des villes principales apparaissent en majuscules, ceux des villes moyennes en gras et les autres en caractères ordinaires.

Les lieux visibles sont demandés en premier, par groupes de douze et deux groupes au maximum en parallèle. Si la comparaison des modèles prend du temps, une première estimation est affichée pendant le chargement. Seul le résultat final est conservé. Un créneau qui couvre le même lieu réutilise la prévision de la fiche récente, avec son ajustement de température éventuel. Le fond thermique et la préparation de la neige au sol utilisent des tâches en arrière-plan lorsque la WebView le permet.

Les créneaux des trois premiers jours utilisent les extrêmes horaires du créneau, puis la carte affiche les extrêmes quotidiens. Les couches de nuages suivent la pondération régionale. La bulle de la carte conserve les valeurs de nuages bas d’AROME, ICON et GFS lorsqu’elles sont disponibles. La mention « stratus possible » demande une couche basse persistante et humide, corroborée par plusieurs modèles. Les précipitations et le brouillard conservent leurs libellés spécifiques.

Le sélecteur propose les prévisions jusqu’à J10 et les tendances de J11 à J20 (J1 est aujourd’hui, à l’heure de Paris). À partir de J15, les températures représentent la médiane des scénarios de la maille régionale ECMWF EC46. Le ciel tient compte des nuages et de la durée d’ensoleillement rapportée à la longueur du jour pour chacun des 51 scénarios. « Tendance couverte » demande au moins deux tiers des scénarios exploitables avec 85 % de nuages ou plus et, si elle est disponible, une durée de soleil inférieure à 10 % du jour. Des villages dans la même maille peuvent partager cette tendance. La fiche donne l’intervalle interquartile et la part des scénarios atteignant 1 mm dans la journée. Les prévisions à courte échéance et les tendances se conservent séparément pour la consultation hors connexion. [Open-Meteo](https://open-meteo.com/en/docs) · [ECMWF EC46 via Open-Meteo](https://open-meteo.com/en/docs/seasonal-forecast-api)

## Températures et stations météo

**Carte → Stations** affiche les thermomètres récents avec leur source, l’altitude, la date et l’heure du relevé. Une recherche et un filtre par réseau permettent de choisir une station. Toucher sa ligne situe la mesure sur la carte. Depuis la fiche d’une commune, **Stations à proximité** classe ces mêmes points par distance. Les stations extérieures sont marquées **Hors 74**.

Sur l’accueil et les fiches de ski, la température actuelle se lit de quatre façons.

- **Relevé** désigne la mesure d’un thermomètre de référence situé à moins de 800 m environ, à 40 m de dénivelé au maximum et datant de 20 minutes au plus. Le lieu de mesure est indiqué dans la fiche.
- **Estimation locale** combine le modèle et des mesures proches, en réduisant l’influence des points éloignés, des observations vieillissantes et des altitudes différentes. La grille de relief écarte les transferts directs entre versants séparés. Aucune baisse systématique par tranche d’altitude n’est imposée aux relevés.
- **Estimation régionale** utilise l’écart entre les relevés de référence et les températures calculées à leur altitude et à leur heure. Cette correction est limitée à 3 °C. Elle exige au moins trois écarts de même sens dans des conditions comparables. Elle peut aussi compléter l’ajustement local.
- **Modèle** conserve la valeur fournie par Open-Meteo lorsque les stations ne permettent pas de correction. La température ressentie, les minimales et maximales prévues et les prochaines heures gardent leur origine prévisionnelle. La frise débute à la prochaine heure pleine.

Les références sont Météo-France via LiveStation et les bulletins SYNOP diffusés par le DWD, METAR, les thermomètres à 2 m du CREA Mont-Blanc et SwissMetNet. Les balises locales ont une influence limitée. La station UNIL de Lausanne–Mouline contribue aux estimations locales. La plateforme LéXPLORE au large de Pully et les thermomètres extérieurs de Sensor.Community restent indicatifs. Les mesures de la plateforme sur le Léman ne modifient donc pas la température des versants. La relève SYNOP utilise l’identifiant Météo-France des stations et tient compte des doublons avec les aéroports. Un capteur secondaire très éloigné d’au moins deux références comparables peut être écarté sans perdre son relevé de vent. L’heure de mesure est distincte de l’heure de téléchargement.

L’application consulte le lot partagé toutes les trois minutes pendant l’utilisation. Après un échec, les cartes peuvent relancer les relevés au contrôle suivant, au bout d’une minute. Le service partage les collectes entre les téléphones. Les stations Météo-France à six minutes de Haute-Savoie sont consultées par cycles de six minutes, les réseaux suisses et le lot régional par cycles de douze minutes. Sensor.Community et les METAR disposent chacun d’une deuxième voie de lecture. Les mesures périmées sont écartées. Les références expirent à 60 minutes et les mesures locales à 30 minutes. Pour les références Météo-France et CREA horodatées à l’heure ronde, l’influence décroît de 55 à 75 minutes pour couvrir le délai de publication. Les relevés de proximité affichés directement sur la carte ont moins d’une heure. La liste limite l’affichage aux 90 dernières minutes.

**Autres réseaux** rassemble les liens directs vers les observations des éditeurs. Les 39 entrées [ROMMA](https://www.romma.fr/reglement.php) et les 21 entrées [Infoclimat](https://www.infoclimat.fr/opendata/) sont distinctes des données intégrées. Aucun relevé ROMMA n’est importé. Le connecteur StatIC est inactif en l’absence de clé et de sélection autorisée. Pour le configurer côté serveur seulement, utiliser les secrets `INFOCLIMAT_API_TOKEN` et `INFOCLIMAT_SITES` (tableau JSON de fiches avec `id`, `name`, `lat`, `lon`, `alt`, `author`, `license`). Les licences prises en charge sont Etalab et CC BY. Les fiches CC BY-NC ne sont acceptées que pour un usage non commercial explicitement déclaré par `INFOCLIMAT_NON_COMMERCIAL=true`. Vérifier les droits et les réponses réelles avant toute activation.

Source: MétéoSuisse · [SwissMetNet](https://opendatadocs.meteoswiss.ch/a-data-groundbased/a1-automatic-weather-stations), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Météo-France via LiveStation](https://meteo.kstl.fr/fr/legal), Licence Ouverte. [CREA Mont-Blanc · Phénoclim](https://blog.creamontblanc.org/?p=3389), CC BY 4.0.

## Accueil et favoris

Le radar local est centré sur le premier lieu, y compris le départ d’un site de ski isolé. Il utilise OPERA par défaut ou MétéoSuisse selon le réglage. Il affiche l’intensité des précipitations. La phase pluie ou neige et les autres couches se consultent sur le radar complet. L’alerte conserve son analyse indépendante des échos de MétéoSuisse.

Dès que la tuile devient visible, le radar affiche le dernier relevé puis anime automatiquement jusqu’à sept balayages sur les trente dernières minutes disponibles. La commande de pause reste accessible. La lecture reprend après défilement sauf en cas de pause manuelle. Si une seule image est disponible, elle reste fixe. Les lacunes sont conservées sans interpolation entre des images distantes de plus de cinq minutes. La lecture se suspend quand on quitte l’écran. « Agrandir » ouvre le grand radar au même endroit. En l’absence de couverture au point central ou si le dernier balayage date de plus de trente minutes, un message remplace la lecture.

La rubrique **Webcams à proximité** se trouve uniquement sur les fiches des lieux sans caméra locale répertoriée. Une caméra de station associée, de secteur ou momentanément hors ligne compte comme une caméra locale. Le carrousel indique la distance à vol d’oiseau et propose jusqu’à six lieux distincts dans un rayon de 20 km, les plus proches en premier. La correspondance avec les secteurs utilise les contours communaux d’Etalab (Licence Ouverte 2.0).

La grande carte et chaque tuile de favori affichent la photo du lieu lorsqu’elle est disponible. Sur téléphone, les petites tuiles occupent deux colonnes. Les températures actuelles, minimales et maximales reprennent celles de la fiche. Toucher une tuile ouvre cette fiche, où restent les prochaines heures et les prévisions.

La recherche d’une commune et l’étoile de la station associée agissent sur un seul favori. Lors de la mise à jour, les anciens doublons se regroupent à la première place qu’ils occupaient. Pour les 25 communes associées de Haute-Savoie, le point de référence reste celui de la commune. Pour 33 autres localités, le rapprochement exige un nom complet et un emplacement cohérent. Un favori existant conserve ses coordonnées hors des 25 communes. Une station isolée ou un secteur distinct garde son accès propre.

Quand une station est associée, ses relevés complètent la météo. La hauteur au sol précise le lieu ou l’altitude du relevé quand le bulletin le permet. La neige fraîche concerne 24 h et les ouvertures correspondent au dernier bulletin valide. Une donnée absente ne devient pas un zéro. **Neige et pistes** ouvre le détail du domaine. Si le même lieu est épinglé pour le ski alpin et le ski de fond, la tuile propose aussi un accès **Ski de fond**.

Le bouton **+** permet d’ajouter une commune, la position du téléphone ou une station. L’étoile d’une station fonctionne depuis la liste comme depuis la fiche. Dans **Gérer**, les flèches déplacent les favoris, y compris les stations de ski. Le premier de la liste devient le lieu principal. Cocher **Grandes cartes pour tous les favoris** pour retrouver la présentation détaillée. Les favoris et leur ordre sont conservés sur le téléphone.

Dans **Paramètres → Apparence**, le choix par défaut **Système** suit le téléphone. **Clair** et **Sombre** permettent de choisir une apparence fixe. La météo de nuit reste identifiée par les pictogrammes et le ciel de la carte.

**Ma position** figure également dans le sélecteur. Elle occupe une seule tuile. En arrivant dans une commune déjà enregistrée, le favori fixe est masqué temporairement puis réapparaît au départ. La localisation démarre sur demande, suit les déplacements pendant l’utilisation et reprend au retour dans l’application. Les communes précédemment enregistrées restent disponibles après la mise à jour. La source Open-Meteo est indiquée une fois pour la liste.

Les pictogrammes des villes et des stations tiennent compte de la nébulosité. Un code d’averses peut ainsi s’afficher sous un ciel couvert. Une couverture inconnue produit un pictogramme de précipitations neutre. Les prévisions quotidiennes des villes utilisent la couverture moyenne des heures de jour.

## Cartes météo

**Temps actuel** ouvre la rubrique **Carte** à la première visite, y compris après la mise à jour. Viennent ensuite **Températures**, **Précipitations**, **Vent moyen**, **Rafales**, **Humidité**, **Pression** et **Neige**. L’application mémorise ensuite le dernier choix. Les raccourcis de l’accueil ouvrent directement la carte choisie.

Les pictogrammes de **Temps actuel** partent de l’estimation Open-Meteo au dernier quart d’heure. Touchez une icône pour lire le nom complet de la commune, le temps, l’heure et l’altitude. Zoomez pour voir d’autres communes. Les localités de Haute-Savoie ont priorité quand les repères se chevaucheraient.

Sur l’accueil, les fiches, la carte et les stations de montagne, l’application vérifie les risques de faux brouillard et de nuages bas dans la région. Elle compare le masque nuageux de Meteosat avec une image du satellite de troisième génération MTG. Elle utilise le visible de jour et l’infrarouge au crépuscule et la nuit. L’absence de soleil récent n’empêche plus la vérification. La visibilité, l’humidité, les autres couches nuageuses et les précipitations estimées restent prises en compte.

Quand le contrôle modifie un pictogramme, l’infobulle de la carte indique les heures des images utilisées. Les trois dernières images régionales restent disponibles au redémarrage tant qu’elles sont assez récentes. Si le produit MTG manque, deux masques successifs et de l’ensoleillement récent peuvent encore confirmer une éclaircie. Faute de données suffisantes, l’estimation initiale reste affichée. Un brouillard très local peut échapper au satellite. Le contrôle ne modifie ni les relevés ni les prévisions.

La carte réutilise les conditions récentes d’une fiche au même point. Pour les autres communes visibles, elle regroupe les demandes par lots de douze au maximum en séparant les lieux avec et sans altitude connue. L’heure de validité est affichée sous la carte. Si une actualisation échoue, les valeurs précédentes sont signalées et les pictogrammes disparaissent dès que les données ont 30 minutes. Un tiret indique une valeur indisponible.

Sur les cartes météo, le radar, les prévisions, la montagne, les webcams et les aperçus de l’accueil, les noms des communes sont noirs en mode clair et blancs en mode sombre. Les sommets et les cols sont en italique et passent au beige en mode sombre. L’application espace les noms selon le zoom et la taille de la carte. Les villes principales sont prioritaires et les villages apparaissent en zoomant. Les pictogrammes de prévision restent accessibles même si leur nom est masqué. Les noms sont embarqués dans l’application.

Le fond vectoriel provient d’[OpenStreetMap](https://www.openstreetmap.org/copyright). Les communes françaises sont géolocalisées en priorité à leur mairie avec l’[API Découpage administratif](https://geo.api.gouv.fr/). Les autres localités proviennent de [GeoNames](https://www.geonames.org/) ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)), avec les noms français de [Natural Earth](https://www.naturalearthdata.com/) lorsqu’ils sont disponibles. Le script `artwork/prepare-map-places.py` reconstruit l’index des noms.

Les fortes différences de température sont évaluées en comparant aussi la hauteur au-dessus du fond local. Les stations de référence comparables corrigent davantage le modèle quand leurs températures concordent. Les profils de température et de hauteur géopotentielle de DWD ICON-EU via Open-Meteo (25 colonnes, cinq niveaux de pression) interviennent sur les reliefs exposés au-dessus de 1 400 m, uniquement entre deux niveaux disponibles au-dessus du sol. Les profils ne remplacent pas une mesure au point de la station.

Pour régénérer le relief régional et ses distances à partir des tuiles Mapterhorn embarquées, lancer `python3 release/prepare-region.py` avec NumPy, Pillow et SciPy.

Dans **Carte**, les températures à deux mètres d’ICON-CH1 ou, à défaut, ICON-D2 complètent la grille française selon la distance et l’altitude des mailles. Les fonds de vallée sont repérés par deux versants opposés. Leur correction régionale demande au moins trois références concordantes dans des fonds de vallée comparables.

Dans **Carte**, deux stations de référence proches peuvent préciser la température entre leurs altitudes, même si le versant est plus chaud que le fond de vallée. Les relevés doivent être espacés de 20 minutes au maximum et les stations de 12 km au maximum. Le calcul vérifie le relief entre elles et le point estimé. Il conserve les mesures locales récentes et ne prolonge pas cette pente au-delà des deux altitudes.

Dans **Carte**, choisir la température, la pluie sur une heure, le vent moyen, les rafales, l’humidité, la pression ou la neige. La neige au sol utilise un seul calcul continu sur le relief, enrichi des points de vallée et des relevés des deux côtés de la limite. Les autres couches conservent leur grille centrale détaillée. Les sept couches et le fond des prévisions se prolongent sur environ 50 km au-delà du contour, puis disparaissent progressivement sur 10 km. Le fondu se termine un peu plus tôt à l’extrême est, à la limite du relief embarqué. La grille périphérique comprend 306 points ICON-CH1. Les prévisions utilisent 33 points supplémentaires. Les radars de plus grande étendue conservent leur couverture. Toucher un endroit affiche la valeur locale estimée. Le modèle Météo-France fourni par Open-Meteo est échantillonné en 132 points, puis interpolé sur le relief embarqué. Des gradients locaux corrigent l’effet de l’altitude sur la température. Les écarts entre les mesures et le modèle ajustent automatiquement la surface à proximité des stations, avec une influence qui diminue selon la distance, l’écart d’altitude et le décalage horaire.

La carte utilise les mesures récentes des réseaux décrits ci-dessus. Chaque variable dispose de son propre filtrage. La grille des températures part du modèle horaire Météo-France alors que les villes utilisent la prévision ponctuelle Open-Meteo au quart d’heure. Les estimations peuvent donc différer. Un marqueur de station affiche la mesure publiée. Le radar et les pluviomètres de MétéoSuisse donnent le cumul sur une heure, complété par la grille si nécessaire. Les pluviomètres de Haute-Savoie ajustent ce cumul lorsque dix mesures consécutives de six minutes sont disponibles. Le service regroupe les mesures par poste et par heure de validité. Dix copies du même relevé ne constituent jamais une heure de pluie. La carte indique son heure de validité, ses sources et le nombre de stations utilisées. Les services récupèrent une seule grille partagée pour les variables du département et la conservent sur trois heures. [Modèle Météo-France via Open-Meteo](https://open-meteo.com/en/docs/meteofrance-api) · [Phénoclim](https://spot.creamontblanc.org/programmes/phenoclim)

L’avertissement de données incomplètes précise le réseau concerné et se limite aux cartes qui en dépendent. Sur la température, le compteur correspond aux stations effectivement utilisées. L’heure de mesure privilégie les stations du département. Une grille régionale valide de la même heure reste disponible en cas d’échec de la requête suivante.

**Neige en déplacement.** Sur les cartes Montagne et Carte, un aperçu sur l’ensemble de la région est calculé à partir du relief embarqué. Il couvre dès le premier déplacement les zones qui n’ont pas encore leur rendu détaillé. Les deux rendus utilisent les mêmes profils, le même fondu et la même échelle de couleur. Le détail remplace entièrement la zone affinée, y compris les vallées sans neige. Chaque mode réutilise son dernier calcul tant que la carte est ouverte et que ses données restent identiques. La première ouverture et l’arrivée de nouveaux relevés nécessitent un calcul.

**Continuité des cartes.** La carte, les tuiles d’accueil et la carte de montagne partagent les mêmes données horaires. Le serveur conserve jusqu’à 12 heures de météo centrale et 6 heures de maillage régional et de neige par cycle. Il transmet à l’application jusqu’à cinq tranches régionales à venir, hors cumul de neige fraîche. En cas de refus pour excès de requêtes, le serveur espace les nouvelles tentatives d’au moins dix minutes. Le délai s’applique à tous les téléphones.

Si la grille de l’heure manque et que le serveur échoue ou tarde plus de trois secondes, l’application peut demander à Open-Meteo une grille ICON-CH1 de 42 points fixes avec les altitudes natives, sans transmettre la position du téléphone. Cette requête fournit douze heures de données dont l’heure courante et les 23 heures précédentes pour le calcul de la neige fraîche. Le maillage de secours est moins dense. Le relief et les relevés récents restent pris en compte. Les tranches conservées sont affichées uniquement à leur heure de validité, y compris après un redémarrage ou une mise à jour. La mention **Grille de secours** disparaît dès le retour du modèle principal. Si aucune tranche valide ne reste disponible, les secteurs sans données demeurent inconnus.

Dans **Montagne → Carte** et **Carte → Neige**, deux boutons permettent de changer de quantité sans déplacer la carte. Météo74 mémorise le dernier choix.

**Neige au sol** utilise les postes nommés du bulletin de chaque domaine à l’altitude publiée. Un poste partagé entre deux domaines compte une seule fois. Une hauteur sans altitude reste sur la fiche. Une position de secteur approximative reste identifiée comme telle. Pour les stations sans bulletin, Météo74 demande les mailles les plus proches à leur altitude native, avec un poids de deux tiers pour ICON-CH1 et un tiers pour ICON-D2 dans le complément au profil régional. Chaque maille distincte contribue une seule fois. La carte et les fiches utilisent ensuite ce profil corrigé par les relevés, évalué à l’altitude du point choisi. Les mailles sont réutilisées pendant six heures au maximum, en sélectionnant la valeur de l’heure correspondante. Les estimations n’entrent jamais dans la liste des mesures. Une mesure récente à altitude comparable dans la même vallée est prioritaire, y compris si elle indique zéro. Le relief intermédiaire limite les transferts entre versants.

Le calcul fonctionne également lors de l’ouverture directe d’une fiche. Si un modèle est indisponible, la carte utilise les autres données valides. Une prévision ponctuelle de secours sur la fiche ne fixe aucune hauteur sur un versant. Les mesures récentes prennent la priorité à leur altitude avec un raccord progressif. Les positions approximatives de domaine ont moins de poids près des capteurs. Deux vallées peuvent garder des hauteurs différentes à altitude égale. La carte atténue la couleur des très faibles épaisseurs avant l’arrondi au centimètre.

Près de la limite de neige au sol, chaque point de la carte utilise l’altitude locale et les corrections des seize points voisins de la grille de 200 m. Météo74 atténue les apports venant de plus haut. Cet ajustement diminue entre 4 et 10 cm pour conserver le profil des couches épaisses.

Quand une tuile détaillée manque, la carte raccorde les altitudes des deux résolutions avant de calculer les quantités. Ce raccord s’applique aussi à la neige fraîche. Les chiffres de la carte utilisent la même surface. Les postes gardent leur altitude publiée et la lecture ponctuelle peut affiner l'estimation avec un relevé de terrain plus précis.

Les hauteurs horaires de Météo-France incluent le Jura. Les sondes automatiques de MétéoSuisse complètent les postes manuels après contrôle de quatre valeurs consécutives sur trente minutes. Les données automatiques restent indicatives et expirent au bout de 45 minutes. Elles ne servent ni à calibrer les autres vallées ni à calculer la neige fraîche. Les bulletins des Mouilles, du sommet d’Hirmentaz et de La Ruelle sont rattachés à leurs sites respectifs. Les deux derniers sont localisés au niveau du site, la position exacte du capteur étant inconnue.

**Neige fraîche 24 h** estime le cumul des chutes pendant les 24 dernières heures complètes. Les deux dates sous la carte sont en heure de Paris. Les valeurs sont arrondies au dixième de centimètre et le dégradé atteint le noir à 60 cm. La neige tombée peut avoir fondu ou s’être tassée depuis.

À chaque heure, Météo74 convertit l’équivalent en eau de la neige en centimètres à partir de la température et du vent de la maille ICON. La formule de densité vient de [Vionnet et al., 2012, équation 1](https://doi.org/10.5194/gmd-5-773-2012). Si l’équivalent en eau est absent ou incohérent, le calcul retrouve la part solide à partir du rapport de 0,7 cm par millimètre publié par [Open-Meteo](https://open-meteo.com/en/docs/meteoswiss-api). Si la température ou le vent manque, le calcul conserve les centimètres de neige fournis pour cette heure. Le cumul exige 24 valeurs de chutes valides. Une couverture insuffisante est signalée par des hachures ou un message.

Pour déterminer où les chutes ont pu donner de la neige fraîche, Météo74 rapproche les températures ICON des températures, de l’humidité et des précipitations horaires de la grille [Météo-France](https://open-meteo.com/en/docs/meteofrance-api). Le calcul tient compte des altitudes de référence et de la température humide. Il utilise la limite pluie-neige du modèle pendant les heures de chute lorsqu’elle est disponible. La transition est progressive. Une averse qui descend plus bas que les autres n’entraîne plus tout le cumul de la journée avec elle. Faute de données horaires, l’influence d’une maille enneigée s’atténue en descendant sur le versant et cesse 250 m sous cette maille. Il n’y a pas de seuil fixe pour le département.

La carte charge en arrière-plan les 24 cumuls horaires [CombiPrecip de MétéoSuisse](https://opendatadocs.meteoswiss.ch/d-radar-data/d1-precipitation-radar-products), qui associent radar et pluviomètres. Elle sélectionne une seule fenêtre de 60 minutes par heure entière et conserve les échantillons utiles sur le téléphone. Les heures manquantes gardent l’estimation du modèle. La mention **Radar 24/24 h** indique la disponibilité des fichiers de la période. La couverture peut varier localement.

Pour une maille où le modèle signale des chutes et les conditions horaires sont exploitables, le calcul estime la fraction solide de chaque cumul d’eau. Le poids du radar passe progressivement de 60 % jusqu’à 1 500 m à 25 % au-dessus de 2 800 m, pour limiter l’effet des masques du relief. Ces réglages sont des hypothèses d’interpolation de Météo74. Les millimètres de pluie ne s’ajoutent jamais directement aux centimètres de neige. Quand une ancienne grille ne contient que le total des chutes, le calcul utilise la répartition des précipitations du modèle sur les mêmes 24 heures pour estimer leur répartition horaire.

La carte donne plus de poids aux mailles proches à altitude comparable. Les balises géolocalisées des [Contamines](https://www.lescontamines.net/meteo.html) et les postes manuels [WSL/SLF](https://measurement-data.slf.ch/) peuvent corriger cette estimation quand ils publient un cumul de 24 h horodaté. La carte retient la mesure la plus proche de la fin de la période, avec moins d’une heure d’écart. La fiche du point indique l’heure et la valeur relevées à proximité. La correction diminue avec la distance, le dénivelé et les crêtes intermédiaires. Elle cesse à 4 km ou à 350 m d’écart d’altitude. Les hauteurs totales des bulletins de ski servent uniquement à la carte de neige au sol.

**Neige au sol** affiche par défaut les couleurs du manteau neigeux et les noms de lieux. Touchez la carte pour lire la hauteur estimée en centimètres, l’altitude et, si un relevé proche existe à une altitude comparable, le nom du poste, la date et la valeur observée.

Le bouton **Chiffres** sous la carte affiche aussi des hauteurs ponctuelles sans pastille. Ce choix est mémorisé et commun à **Carte** et **Montagne**. Le nom du village peut se décaler pour laisser le chiffre à sa position sur le terrain. Sur une forte pente, une altitude plus précise peut donner une estimation différente. La fiche conserve le chiffre touché et indique alors aussi la valeur au point affiné.

En mode **Neige au sol**, le sol nu laisse apparaître le fond de carte. Les hachures signalent une hauteur inconnue. Le dégradé passe du bleu au violet, puis au bordeaux et au **noir à partir de 300 cm**. La fiche indique aussi les hauteurs supérieures à trois mètres.

Le modèle [MétéoSuisse ICON-CH1](https://open-meteo.com/en/docs/meteoswiss-api) est complété par ICON-D2 en secours. La grille de 132 points est complétée par 54 points de vallée et 34 points sur les versants et en altitude. Ces 220 échantillons proviennent du modèle, à l’altitude native des mailles. Le zoom affine le relief sans multiplier les observations de neige. La carte de neige au sol combine ces estimations avec les bulletins des stations de ski et les mesures de Météo-France. Chaque poste garde son propre horaire. L’altitude, l’ancienneté, la distance et les crêtes intermédiaires limitent l’influence d’un relevé. L’épaisseur réelle peut varier fortement entre deux points de mesure.

Dans un fond de vallée encaissé, la carte suit les passages que le relief laisse ouverts autour du poste. Sur les versants attenants, elle part de l’altitude du relevé et cherche par paliers de 50 m un niveau où le modèle prévoit davantage de neige. Elle utilise l’altitude du terrain pour raccorder ces deux hauteurs. La montée finale ne compte plus une deuxième fois comme un obstacle. Le raccord s’arrête à la crête et ne se prolonge pas sur la pente opposée.

Lorsque deux points d’un même bulletin du jour indiquent une hausse entre le fond de vallée et un versant accessible, la carte peut calculer la progression en centimètres par mètre de dénivelé entre ces deux points. Elle vérifie la continuité du terrain et limite ce raccord aux niveaux proches, espacés de 150 à 600 m en altitude. Une crête ou un autre domaine ne fournissent pas de second point par simple proximité.

Aux Contamines-Montjoie, la carte distingue le village, l’Étape, le Signal et l’arrivée du télésiège de l’Aiguille Croche. Le [bulletin en direct](https://www.lescontamines.net/meteo.html) et l’[historique du domaine](https://www.lescontamines.net/meteo_neige.html) distinguent les mesures automatiques des estimations du village et du sommet. Les valeurs sont actualisées à partir du bulletin.

La carte choisit le relevé de comparaison en fonction de la distance, de l’écart d’altitude et de la date. Elle signale l’absence de relevé proche à une altitude comparable. En haute montagne, une couleur peut reposer uniquement sur les mailles du modèle. La précision des altitudes affichées ne garantit pas celle des hauteurs de neige.

Le relevé de Balme apparaît dans les bulletins de Chamonix et de Vallorcine. Météo74 le compte une seule fois. Les points de la vallée correspondent aux altitudes de l’Index, de la Tête de Balme, de Bochard et du Prarion. [Bulletin des domaines de Chamonix](https://bulletinv3.lumiplan.pro/bulletin.php?lang=fr&station=chamonix) · [Plan de Brévent–Flégère](https://static.seetheworld.com/item_files/original/Plan_Hiver_BVT-FLG.pdf)

[Carte des températures](artwork/carte-observations.png) · [Carte de la neige au sol](artwork/carte-neige-au-sol.png)

### Stations WeatherLink

Le service de la carte accepte les observations de l’API officielle WeatherLink v2. Pour raccorder des stations, utiliser un compte dédié à Météo74 et y faire partager les stations destinées à la carte. Dans le compte WeatherLink, **Generate v2 Key** fournit les deux valeurs à enregistrer dans les secrets du service Météo74, `WEATHERLINK_API_KEY` et `WEATHERLINK_API_SECRET`. Le compte peut limiter la sélection avec `WEATHERLINK_STATION_IDS`, une liste facultative d’identifiants numériques séparés par des virgules. [Compte WeatherLink](https://www.weatherlink.com/account) · [Droits de partage Davis](https://weatherlink.github.io/v2-api/data-permissions)

Le service sélectionne les stations publiques actives situées en Haute-Savoie. Il utilise l’heure du capteur, le vent moyen et les rafales sur dix minutes, et le cumul glissant sur une heure lorsque l’appareil le fournit. Les températures extérieures, l’humidité et la pression dont la référence est précisée sont envoyées en unités métriques. Le partage Basic donne accès aux conditions courantes par pas de quinze minutes. Les observations reçues contribuent aux couleurs de la carte.

## Montagne et stations

L’onglet **Montagne** réunit 40 stations et accès de ski alpin et 22 sites de ski de fond en Haute-Savoie. S’y ajoutent 38 stations alpines et 14 sites nordiques en Savoie, dans l’Ain et le Jura, en Suisse et en Vallée d’Aoste. Les dix secteurs géographiques se déplient et la recherche accepte aussi le nom d’un domaine ou d’un secteur. Cet onglet fonctionne dès le premier lancement, même quand aucune commune n’a encore été choisie.

En Haute-Savoie, les 40 fiches alpines distinguent 49 secteurs de prévision. Chaque secteur a un point de départ et un sommet de pistes nommé, avec ses propres coordonnées et son altitude. Le catalogue conserve la référence de chaque sommet. Le signe ≈ distingue les hauteurs déterminées à partir des tracés de pistes de la DDT et du relief IGN. Les sites nordiques utilisent un point météo identifié. Les deux pratiques disposent de cinq jours de prévisions.

Dans les quatre secteurs voisins, les points météo alpins correspondent à des extrémités de remontées identifiées, sans garantie de représenter les extrêmes du domaine. Les points nordiques utilisent le centre du secteur et une altitude estimée. Données géographiques adaptées d’[OpenSkiMap](https://openskimap.org/) et © contributeurs [OpenStreetMap](https://www.openstreetmap.org/copyright), ODbL. Les 38 fiches alpines consultent quatre tableaux régionaux Skiinfo. Les ouvertures exigent une publication du jour. Une hauteur régionale estimée ne contribue à la carte que si son niveau correspond à un repère de la même station à 25 m de dénivelé près. Les 14 nouveaux sites nordiques ne sont pas reliés aux bulletins d’ouverture.

Le bouton **Carte** passe de la liste à la carte de neige et le bouton **Liste** revient aux lignes par secteur. L’application mémorise ce choix. La recherche, la pratique, les favoris, le secteur et le filtre **Pistes ouvertes** s’appliquent aux deux vues. Les flocons sur la carte ouvrent les fiches des stations. Les points proches se séparent en zoomant.

La liste compare la température au départ, les ouvertures et la neige au point de mesure le plus haut disponible. Sur l’accueil, la carte d’une station privilégie le relevé le plus proche de l’altitude du départ. Les hauteurs peuvent donc différer. La rubrique **Neige** de la fiche donne les relevés par altitude. Une absence de données est distincte d’une mesure à zéro.

Chaque fiche regroupe **Résumé**, **Pistes**, **Neige** et **5 jours**. Pour le ski alpin, le départ et le sommet apparaissent côte à côte. Toucher un niveau affiche les détails météo correspondants. Lorsqu’il existe des images, le bouton **Webcams** ouvre les vues associées à la station. Le retour depuis les webcams restaure la rubrique et les filtres de la fiche.

Ouvrir une station pour consulter les pistes par difficulté et les remontées. Le détail se filtre par nom, secteur et état. Les ouvertures prévues restent distinctes des ouvertures confirmées. La portée du décompte est précisée quand le bulletin regroupe plusieurs secteurs ou décrit seulement une partie du domaine. Les longueurs des boucles nordiques ne sont pas additionnées car elles peuvent partager le même tracé.

La rubrique **Neige au sol** affiche les relevés par altitude, leur date, la qualité de la neige et la dernière chute lorsque ces données sont publiées. Un cumul de chutes n’est jamais utilisé comme hauteur au sol. En l’absence de mesure exploitable, la fiche indique une estimation Open-Meteo pour le niveau sélectionné. Les mesures dont la localisation est connue peuvent aussi renseigner la carte de neige.

**Sources et actualisation**

- La fonction **meteo74-neige** lit notamment les bulletins des exploitants alpins, de leurs offices de tourisme, d’Explore Nordic France et d’Alpes du Léman. Les données complémentaires proviennent notamment de Skiinfo, de Bergfex, de Skipass et de [LiftRadar](https://liftradar.eu/fr/api) sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Les informations sont extraites, filtrées et présentées directement dans l’application.
- Les documents partagés sont récupérés une fois par passage. Le cache des fichiers LiftRadar utilise une durée minimale d’une heure et les validateurs HTTP disponibles. Les sources régionales sont consultées lors du traitement groupé. La consultation d’une fiche peut renouveler son bulletin direct.
- L’heure de vérification est distincte de celle de publication. Les informations sans date d’édition indiquent la date de consultation. Les hauteurs de neige gardent leur propre date dans les fiches et les archives de la carte. Quand les ouvertures du jour manquent, un dernier bilan daté de la veille ou de l’avant-veille peut rester consultable séparément. Les dates de saison sont prévisionnelles.

## Webcams

En bas des fiches de ski alpin et nordique, les vignettes se chargent au défilement et ouvrent le lecteur plein écran sans quitter la fiche. « Voir la carte » ouvre la sélection de la station. Seules les webcams explicitement rattachées au domaine apparaissent sur sa fiche. En l’absence de vue dédiée, le bouton et la section restent masqués. Les autres vues restent accessibles depuis la galerie et sa carte.

La carte au-dessus de la galerie suit la recherche et les filtres. Un chiffre rapproche la vue du groupe ou donne accès à ses webcams si elles sont trop proches. Une icône de caméra ouvre la vue en plein écran. Le bouton de recentrage cadre la sélection. Les positions sont indicatives, notamment quand le diffuseur ne fournit pas de coordonnées fiables. Repères de domaine issus des fiches de stations et des remontées [OpenSkiMap](https://openskimap.org/) © contributeurs OpenStreetMap.

L’onglet **Webcams** présente 685 vues réparties sur 267 lieux, dont 298 vues en Haute-Savoie, 164 en Savoie, 23 dans l’Ain, 30 dans le Jura, 7 dans le Doubs, 129 en Suisse et 34 en Italie. Le filtre **Ski de fond** regroupe 35 vues. Sur 114 fiches de ski, 96 disposent de webcams du domaine, dont 22 des 36 fiches nordiques. La recherche accepte le nom de la station associée. La date de l’image apparaît lorsque le diffuseur la fournit. [Thonon Léman Tourisme](https://www.thonon-leman-tourisme.com/organiser-son-sejour/informations-utiles/webcams/) · [Téléphérique du Salève](https://www.telepherique-du-saleve.com/webcam/) · [Cluses Arve & montagnes](https://www.cluses-montagnes-tourisme.com/nos-stations/webcams/)

Le filtre **LIVE** affiche 38 directs répartis sur 31 lieux, dont 15 vues sur 11 fiches de ski. Il se combine avec le secteur et la recherche. Dans l’onglet Webcams, les lecteurs se chargent à l’ouverture de la vue. La fermeture, le passage à la photo ou la mise en arrière-plan arrêtent le lecteur. Après une mise en veille, toucher « Voir le direct » pour le relancer. Sur les cinq vues sans photo publiée, une vignette avec le symbole de lecture ouvre directement la vidéo.

Les 25 lecteurs YouTube utilisent le mode de confidentialité avancée. Trois autres lecteurs intégrés proviennent d’Angelcam. Le décodage des neuf flux HLS utilise [hls.js 1.7.5](https://github.com/video-dev/hls.js) embarqué dans l’application. Nâves diffuse une suite d’images MJPEG. La pastille indique que le diffuseur propose de la vidéo en continu. L’état de la diffusion peut changer, notamment si l’exploitant remplace son lien. Le lien du diffuseur reste accessible en cas de difficulté. Aux Contamines, les deux flux réservés au site de l’exploitant sont accessibles depuis les vues « Télésiège du Col » et « Départ de Nant Rouge et Olympique ».

Autres sources des images et panoramas

[Inforoute 74](https://www.inforoute74.fr/) · [Inforoute Jura](https://www.inforoute39.fr/) · [Skaping](https://about.skaping.com/live/) · [Windy](https://www.windy.com/webcams) · [Les Contamines](https://www.lescontamines.net/webcam.html)

[Neige et stations](artwork/neige-stations.png) · [Galerie des webcams](artwork/webcams.png)

## Radar

Ouvrir **Radar** pour lancer la relecture des deux dernières heures disponibles. Le bouton **Réglages** regroupe la vitesse de lecture (0,5×, 1×, 2× ou 4×) et l’opacité. La pause et le curseur restent sous la carte. La première image disponible s’affiche pendant le chargement. La lecture démarre automatiquement quand plusieurs observations consécutives sont prêtes. Une vitesse élevée demande davantage d’images d’avance pour réduire les arrêts pendant la lecture. Selon la connexion, la préparation peut donc prendre quelques secondes. Un petit déplacement conserve les images déjà préparées. Après un grand déplacement ou un zoom, la carte prépare la nouvelle zone. La vitesse, l’option Neige et l’opacité sont mémorisées. L’onglet s’arrête lorsqu’on le quitte.

Sur le radar, la carte s’arrête quand on lève le doigt. Un pincement aux limites de zoom garde la carte dans ses limites. Après un grand déplacement, une bordure peut rester vide le temps de préparer les données du nouveau cadrage.

Une actualisation conserve les images communes et la position de lecture. Si une image attend plus de 1,2 seconde et que deux autres sont prêtes, la boucle peut sauter le relevé en retard. Le téléchargement continue. Si l’image arrive pendant l’attente, l’animation reprend au début de l’intervalle. La lecture évite tout fondu à travers une lacune. Avec le suivi du mouvement, les corrections de couleur en cours de lecture attendent la fin de l’intervalle. En pause, le curseur permet de demander précisément un relevé en cours de chargement. Le badge précise l’heure demandée. La fiche de mesure attend l’image correspondante.

Avec le déplacement expérimental activé, sur les vues régionales couvertes par une seule grille radar, l’application suit la forme des échos aux mêmes coordonnées géographiques après un déplacement ou un zoom. Le calcul utilise aussi les observations autour de la carte. Il vérifie le déplacement en sens inverse et limite les écarts de mouvement entre points voisins. À très fort zoom, trop peu de cellules radar sont visibles pour suivre un écho de façon fiable. Le déplacement estimé s’atténue progressivement puis laisse place à un fondu sur place. Les mesures et la teinte de neige propre à chaque versant restent indépendantes du suivi.

En cas d’indisponibilité du catalogue lors d’un changement de vue, la dernière liste OPERA obtenue dans la session peut servir à retrouver les observations encore disponibles. Un message signale l’échec d’actualisation. Les données de plus de 30 minutes sont signalées quand le dernier relevé lui-même est ancien. Une observation de plus de trois heures est exclue du catalogue de secours. Le service peut relire le fichier d’origine sur les deux miroirs si l’heure vient de sortir de la boucle.

En Europe, chaque tuile manquante est traitée séparément. Si disponible, la même tuile sans information de phase, puis la résolution de 256 pixels à la même heure peuvent compléter les données. En l’absence de la seconde mosaïque dans une zone, la lecture ponctuelle conserve l’heure de la première. Les hachures distinguent une donnée absente d’un secteur sans écho.

### Superposer les nuages

Activez **Nuages** en haut de la carte. À tous les niveaux de zoom, Météo74 dessine les nuages sur le fond habituel, sous les précipitations et les noms des villes. La première ouverture après la mise à jour sélectionne **Épaisseur des nuages**, y compris si une photo était mémorisée dans la version précédente. Une installation neuve laisse l’interrupteur Nuages désactivé jusqu’au premier usage.

Le ciel dégagé laisse la carte visible. Un voile est presque transparent. Quand l’épaisseur estimée augmente, les nuages passent au blanc puis au gris. Le gris indique l’épaisseur estimée du nuage. Les couleurs du radar donnent l’intensité de la pluie ou de la neige.

Dans **Réglages du radar**, le curseur **Intensité des nuages** agit séparément des précipitations. Les nuages les plus épais atteignent 58 % d’opacité au réglage par défaut et 75 % au maximum. Décochez **Assombrir le fond de carte** pour garder la luminosité d’origine. Ce choix et le réglage de la couche sont mémorisés.

| Affichage | Intervalle | Lecture |
| --- | --- | --- |
| Épaisseur des nuages, par défaut | 10 min | Couche transparente déduite des observations de jour et de nuit. |
| Masque nuageux | 15 min | Couverture du ciel issue de MSG, avec texture infrarouge si disponible. |
| GeoColour | 10 min | Photo en couleurs naturelles de jour. La nuit, les nuages apparaissent sur le fond nocturne fixe de la NASA. |
| Visible HD | 10 min | Image du jour. Une image noire est remplacée par l’infrarouge du même horaire quand il est disponible. |
| Infrarouge HD | 10 min | Image à 10,5 µm disponible de jour comme de nuit. |

Pour chaque observation MTG, Météo74 utilise le masque MSG le plus proche sur la même grille, à cinq minutes au plus. Les zones identifiées comme dégagées sont transparentes. Le jour, la réflectance visible du produit [Cloud Type](https://view.eumetsat.int/productviewer/productDetails/mtg_fd%3Argb_cloudtype) renseigne sur l’épaisseur optique. Le calcul atténue les signatures qui pourraient provenir de la neige au sol. La nuit, il utilise la différence de deux canaux infrarouges du produit [Night Microphysics](https://view.eumetsat.int/productviewer/productDetails/mtg_fd%3Argb_fog). Le passage entre les deux dépend de la hauteur du soleil sur la carte. En secours, le canal infrarouge à 10,5 µm donne une indication plus incertaine. L’épaisseur reste une estimation visuelle, sans valeur en mètres.

La lecture va jusqu’à la dernière mesure de précipitations, même si le satellite est en retard. Une pression sur l’heure à droite de la barre ramène directement à cette mesure. Le symbole **≈** signale une transition entre deux observations. Si un passage manque, le fondu relie les images qui l’encadrent et indique leurs heures.

Après la dernière observation satellite, **Projection +10 min · Dernière image à 12:00** signifie que les nuages sont estimés pour 12 h 10. Les précipitations restent celles du radar. Le téléphone compare les deux ou trois dernières observations à intervalles réguliers. En mode Épaisseur des nuages, il projette l’indice d’épaisseur avant de lui attribuer une couleur. Il estime le déplacement général et les déplacements locaux, en donnant moins de poids aux mouvements incertains. Chaque estimation repart de la dernière image réelle. Lorsqu’une nouvelle observation arrive, elle remplace la projection à cet horaire.

La projection s’arrête au bout d’une heure. Sa fiabilité diminue avec le temps. Elle ne prévoit pas la formation ni la dissipation des nuages. Si le déplacement ne peut pas être mesuré, **Radar seul** apparaît et la lecture continue. Pour retrouver les nuages en cas de panne à la réouverture, l’application conserve localement jusqu’à trois observations MTG récentes du même secteur et du même produit sous forme d’indices d’épaisseur ou de fichiers JPEG selon la couche choisie, si le téléphone le permet.

Dans les Alpes, le sol enneigé et les nuages peuvent tous deux apparaître clairs. Un zoom agrandit les pixels disponibles sans mesurer la couverture à l’échelle d’une rue. Le satellite ne modifie ni la pluie en mm/h, ni la limite de neige probable.

### Comparer les précipitations

Le radar affiche une seule carte. Pincez ou écartez deux doigts pour ajuster le zoom. Quand le cadrage déborde de la grille OPERA, RainViewer complète la couverture en périphérie. L’application n’ajoute aucune pondération entre les intensités OPERA et MétéoSuisse. Les résultats des [comparaisons avec les pluviomètres](VALIDATION.md) dépendent du lieu et de l’intensité de la pluie.

Touchez la carte pour arrêter la lecture sur le relevé le plus proche. Météo74 projette les coordonnées du toucher dans la grille d’origine et interpole les intensités en mm/h. En pause, la mesure reste associée à l’heure et aux coordonnées choisies. Avec les réglages par défaut, le chiffre et la couleur du point restent les mêmes pour des coordonnées, un horaire et des données identiques. En vue d’ensemble un pixel peut représenter plusieurs kilomètres. Le fond de précipitations autour du point dépend donc du zoom.

En changeant d’échelle, la carte conserve le cadrage choisi et reprend au relevé le plus proche. Le bouton de recentrage revient au lieu sélectionné. Le symbole ≈ désigne un instant estimé. Une image manquante interrompt le mouvement et une courte pause marque le retour en début de boucle.

Les choix suivants sont mémorisés dans **Réglages du radar**.

- **Fondu du radar** rend les couleurs progressives entre les neuf repères de la légende, pour la pluie comme pour la neige. Les faibles intensités sont plus transparentes. L’animation utilise toute la durée entre deux images, à vitesse constante. Par défaut, les relevés se fondent à leurs coordonnées réelles, sans déplacement artificiel. Le réglage expérimental **Déplacement estimé** réactive le suivi local des échos si WebGL et le traitement en arrière-plan sont disponibles. En pause, seule une image datée reste visible. Décochez pour retrouver les aplats et le fondu court.
- La **Priorité à OPERA** est activée par défaut. Décochez pour basculer automatiquement de MétéoSuisse à OPERA, puis à RainViewer selon la zone affichée. Un choix de sources locales déjà enregistré reste valable.
- **Comparer au toucher** est désactivé par défaut. Activez cette option puis touchez la zone de recouvrement pour consulter aussi l’intensité MétéoSuisse au même endroit et au même horaire. La carte et son animation restent inchangées. Un horaire décalé, une panne ou un point sans mesure donnent la mention « indisponible ». L’ancien réglage de croisement est ignoré.

Le catalogue OPERA fixe les heures communes, à cinq minutes d’intervalle sur les deux dernières heures disponibles. Le fichier nommé historiquement `.fusion.bin` contient uniquement la réflectivité maximale OPERA et son indice qualité, sur 1 440 × 1 300 cellules de 1 km. Si ce fichier manque, l’application essaie le recadrage national `.bin` du même relevé, sans indice qualité. Une case sans observation reste indisponible. Un indice qualité à zéro sur un écho visible déclenche un avertissement au toucher.

Depuis la version 0.10.1, le radar conserve les petits échos OPERA. Des traces faibles et isolées peuvent donc rester visibles. La lecture réutilise le déplacement déjà calculé pour deux observations identiques et les textures de même taille. Sur le fond du radar, les étangs trop petits pour que leur forme soit reconnaissable à l’échelle affichée passent au gris bleuté. Ils retrouvent leur couleur habituelle en zoomant.

RainViewer complète la carte en dehors de la grille OPERA. Dans ce secteur, la valeur à mi-chemin entre deux mosaïques espacées de dix minutes est estimée en mm/h et identifiée au toucher. Si la mosaïque suivante manque, la dernière disponible garde son heure et peut être affichée pendant dix minutes.

Quand **Priorité à OPERA** est désactivée, la couverture de la carte détermine les données affichées.

| Étendue visible | Observations d’origine | Pas de temps |
| --- | --- | --- |
| Dans la grille suisse | MétéoSuisse PRECIP, grille de 1 km, intensité estimée au sol | 5 min |
| Dans la grille OPERA | Météo-France et EUMETNET OPERA, réflectivité maximale à 1 km, recadrée sur la métropole et la Corse par le service Météo74 | 5 min |
| Au-delà de la grille OPERA | RainViewer, réflectivité décodée sur les tuiles d’origine. L’heure de la mosaïque peut différer des heures de mesure des radars | 10 min |

La réflectivité est convertie en intensité par la relation de Marshall–Palmer. Les sources peuvent observer des intensités différentes. Les hachures des grilles suisse et française indiquent l’absence de mesure. Le contour suit le tracé IGN et le fond extérieur au département est légèrement assombri. Les neuf repères ont des seuils fixes, avec une transparence réglable commune à toutes les échelles. **Carte → Précipitations sur 1 h** reprend les mêmes couleurs pour le cumul en mm. Le radar indique une intensité instantanée en mm/h.

### Pluie, neige et précipitations mêlées

Activez **Neige** sur le radar. Une couleur intermédiaire entre la pluie et le violet de la neige signifie que les deux peuvent se mêler. Le milieu de la légende donne un exemple à chaque intensité. La teinte est une estimation du type de précipitations, sans pourcentage mesuré de flocons. Les intensités gardent leur unité en équivalent eau. La présence de flocons ne garantit pas la tenue au sol.

Touchez un écho ou le nom d’un col puis ouvrez **Sources et calcul** pour consulter les données disponibles. La fiche distingue les précipitations mêlées possibles, les signaux contradictoires, le risque de précipitations verglaçantes et l’absence de données. Le relief est lu au point touché quand le service altimétrique est disponible. L’altitude du capteur et celle du terrain sont distinctes.

Durant l’animation WebGL, le déplacement s’applique uniquement à l’intensité. L’appli prend la teinte de la pente traversée à chaque instant, même si ce point était sec au relevé précédent. Le rendu 2D utilise le même fondu spatial et enchaîne les images fixes.

#### Calcul de la limite locale

Le radar utilise la même méthode à toutes les échelles sur le secteur alpin (5,75° à 7,125° E et 45,625° à 46,5° N).

- Le calcul interroge 175 points de modèles, dont 96 sur grille, 55 dans les vallées et stations de ski et 24 aux cols. Ce décompte est indépendant du nombre de thermomètres. La grille de terrain commune sert à repérer les vallées et les crêtes. Jusqu’à trois points ciblés participent progressivement au calcul autour d’une position, dans un rayon de 7 km et une tranche de terrain de 450 m de part et d’autre. La couche d’altitude fine reste disponible pour chaque pixel.
- La [limite pluie-neige](https://meteofrance.com/meteo-a-z/la-limite-pluie-neige) et la température humide proviennent des champs horaires d’[ICON-CH1](https://open-meteo.com/en/docs/meteoswiss-api) et ICON-EU via Open-Meteo. Pour chaque point de modèle, un niveau thermique indicatif à 1,3 °C de température humide est calculé avec un gradient de 0,6 °C par 100 m. Sa correction dépend du dénivelé entre le point du modèle et la limite brute et des indications du second modèle. Elle se réduit progressivement à zéro entre 250 et 550 m d’écart. La température humide du modèle affichée au toucher reste limitée aux terrains représentatifs.
- Le téléphone conserve jusqu’à trois heures de relevés reçus. Chaque image utilise seulement les stations de référence des 30 minutes qui la précèdent, heure de l’image incluse. Toute nouvelle mesure arrivée en retard relance le calcul des images concernées. Avec l’humidité, la température humide d’un capteur est calculée par [relation psychrométrique](https://www.weather.gov/media/epz/wxcalc/rhTdFromWetBulb.pdf). Une température sèche positive ne suffit pas à confirmer la pluie.
- Le calcul compare les températures à l’altitude du capteur et corrige la limite de la colonne d’air. Le poids local décroît selon la distance horizontale (5 km au maximum), l’âge et l’écart d’altitude avec la zone de fusion estimée (340 m au maximum). Le trajet est contrôlé sur la grille de relief. Deux sites distincts concordants entre 5 et 18 km, à moins de 225 m du niveau de référence, peuvent renforcer un diagnostic compatible. Les corrections par les capteurs sont bornées avant interpolation. À l’écart de la zone de fusion, la fiche privilégie les capteurs à moins de 150 m du terrain.
- Le [refroidissement par isothermie](https://meteofrance.com/meteo-a-z/comment-prevoit-on-la-neige-en-plaine) est difficile à prévoir. Dans un fond de vallée bordé de pentes opposées, le calcul peut renforcer un signal froid, jusqu’à 60 m supplémentaires. Il utilise la température humide, un vent modélisé faible et le plus petit de deux cumuls horaires successifs estimés par le modèle. Sans ces données, en présence d’indices chauds incompatibles ou de précipitations verglaçantes, ce renfort est désactivé. L’abri du relief ou une seule averse ne suffisent pas.
- La [couche neige RainViewer](https://www.rainviewer.com/faq.html) est un indice fondé sur la température, à la même heure ou en cas d’accord des deux masques à cinq minutes de part et d’autre. Son absence ne bloque pas la lecture. Elle ne modifie jamais les mm/h.

La limite ainsi estimée est interpolée sur une grille fixe de 221 × 176 nœuds, avec atténuation des variations brusques entre voisins. Le calcul compare ensuite ce niveau au terrain détaillé. Le fondu suit une courbe continue entre 140 m en dessous et 140 m au-dessus de la limite locale, indépendamment du réglage de lissage des intensités. Ces paramètres sont des choix de calcul et d’affichage, sans garantie de précision météorologique. L’altitude du terrain est arrondie au mètre, la limite à 50 m. En cas de panne des modèles, le diagnostic exige un appui thermique et un masque cohérents, sans afficher de limite chiffrée.

Hors du secteur, les produits de référence restent ICON-EU pour la France, les modèles ICON pour la grille suisse et la phase RainViewer pour la mosaïque européenne hors couverture commune.

## Météo locale

Les 113 pictogrammes proviennent des PNG transparents individuels du catalogue Météo74. Leurs proportions et leur canal alpha sont conservés dans les WebP de 384 × 384 px embarqués, consultables dans **Paramètres → Collection de pictogrammes**.

## Sources

- [GeoColour MTG, EUMETSAT et NASA](https://user.eumetsat.int/catalogue/EO%3AEUM%3ADAT%3A0913), [visible à 0,6 µm](https://view.eumetsat.int/productviewer/productDetails/mtg_fd%3Avis06_hrfi) et [infrarouge à 10,5 µm](https://view.eumetsat.int/productviewer/productDetails/mtg_fd%3Air105_hrfi) via EUMETView. Les images MTG sont recadrées et composées avec la carte. Pour le masque optionnel, Météo74 adapte le [masque MSG](https://view.eumetsat.int/productviewer/productDetails/msg_fes%3Aclm) et le [canal à 10,8 µm](https://view.eumetsat.int/productviewer/productDetails/msg_fes%3Air108). Produits sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- [MétéoSuisse, produit PRECIP (RZC)](https://opendatadocs.meteoswiss.ch/d-radar-data/d1-precipitation-radar-products). Source des données et de l’échantillon de test HDF5 fourni sous [CC BY 4.0](https://opendatadocs.meteoswiss.ch/general/terms-of-use). Projection et palette adaptées par Météo74.
- [Open-Meteo](https://open-meteo.com/en/docs) pour les températures modélisées et les prévisions. La [recherche géographique](https://open-meteo.com/en/docs/geocoding-api) utilise des données GeoNames.
- [Open-Meteo / ICON-CH1 de MétéoSuisse](https://open-meteo.com/en/docs/meteoswiss-api) pour la limite pluie-neige. [Terrain Tiles de Mapzen](https://registry.opendata.aws/terrain-tiles/) pour le relief radar hors de la zone alpine, consultation du 25 novembre 2026. Les [attributions par source](https://github.com/tilezen/joerd/blob/master/docs/attribution.md) détaillent notamment les contributions SRTM, USGS et GMTED.
- [EUMETNET OPERA](https://www.eumetnet.eu/observations/weather-radar-network/) et Météo-France pour le composite de réflectivité DBZH, recadré, quantifié et colorisé sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Les [points de distribution](https://eumetnet.github.io/openradardata-documentation/2-ORD-API-discovering-and-accessing-data/) publient les observations.
- [Contours administratifs IGN / Etalab](https://etalab-datasets.geo.data.gouv.fr/contours-administratifs/2025/geojson/departements-100m.geojson), édition 2025 à 100 m, pour la limite de la Haute-Savoie, sous [Licence Ouverte](https://www.etalab.gouv.fr/licence-ouverte-open-licence/). Le nom de la commune actuelle provient de l’[API Découpage administratif](https://geo.api.gouv.fr/decoupage-administratif/communes) ou de [Photon](https://photon.komoot.io/) et OpenStreetMap.
- [Relation réflectivité–intensité de Marshall–Palmer](https://www.weather.gov/tae/research-zrpaper) pour la conversion de la réflectivité en mm/h. [ICON-EU / Open-Meteo](https://open-meteo.com/en/docs/dwd-api) pour la limite pluie-neige en France.
- [RainViewer](https://www.rainviewer.com/api/weather-maps-api.html) et sa [table d’encodage RGBA](https://www.rainviewer.com/api/color-schemes.html) pour la mosaïque européenne et [OpenStreetMap](https://www.openstreetmap.org/copyright) pour la cartographie.
- [Leaflet](https://leafletjs.com/), [Proj4js](https://github.com/proj4js/proj4js) et [jsfive](https://github.com/usnistgov/jsfive) sont embarqués avec leurs licences dans `app/src/main/assets/web/vendor/`.

La collection actuelle se régénère avec Python et Pillow depuis le pack validé, avec la commande `python3 artwork/prepare-icons.py Meteo74_113_icones_transparentes.zip`. Chaque PNG est vérifié et redimensionné en entier. Les fichiers embarqués suffisent pour compiler l’application.

## Compiler le projet

Le projet utilise un JDK 17, Android SDK Platform 35, Build Tools 35.0.0 et Gradle 8.11.1. Définir `JAVA_HOME` et `ANDROID_HOME` pour sa machine. Pour signer, restaurer en local le dossier `.signing` depuis la sauvegarde privée Météo74. Git ignore ce dossier. La sauvegarde de la clé reste à la disposition du propriétaire. L’APK signé est le fichier destiné à la distribution.

```sh
node --test tests/*.test.cjs
./build.sh
```

L’APK produit est `app/build/outputs/apk/release/app-release.apk`. La WebView charge son interface embarquée depuis l’origine AndroidX WebViewAssetLoader. Le conteneur natif réserve l’espace des barres système, de la découpe d’écran et du clavier.

## Distribuer une nouvelle version dans l’appli

Conserver `applicationId` et la clé existante. Augmenter `versionCode`, actualiser `versionName` dans `app/build.gradle` et reporter ces valeurs dans `UpdateConfig.java`. Actualiser la version affichée dans l’interface.

La fonction Supabase `meteo74-updates` du projet `bepcgggpdtxwaifiyrah` sert le manifeste et vérifie l’empreinte de l’APK hébergé sur GitHub. Elle ne transmet aucun en-tête du téléphone à GitHub.

1. Déposer l’APK signé sur la branche `telechargements` sous le nom `Meteo74-VERSION.apk`, avec le numéro de version à la place de VERSION.
2. Exécuter `python3 release/prepare.py --source-commit SHA --notes "Description de la version"` avec le SHA complet du commit qui contient cet APK. Vérifier la présence de `sourceCommit` dans le manifeste avant le déploiement.
3. Déployer avec `supabase functions deploy meteo74-updates --project-ref bepcgggpdtxwaifiyrah`.
4. Exécuter `python3 release/verify.py` en indiquant le chemin de l’APK si le fichier se trouve ailleurs que dans le dossier de compilation par défaut.

Pour garder les contrôles de prévision synchronisés avec la version diffusée, [régénérer et déployer le moteur de contrôle](validation/2026-12-29-suivi.md#exploitation-et-reproduction) à partir des mêmes sources Android.

Le contrôle utilise l’adresse configurée dans l’application. Il compare le manifeste en ligne au manifeste local, vérifie le téléchargement octet par octet et teste la reprise d’un téléchargement interrompu avec une requête HTTP Range.
