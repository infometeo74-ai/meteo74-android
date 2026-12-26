# Météo74 0.10.17

26 décembre 2026 · Android 61. Calcul de neige de la 0.10.16 conservé. Les fonctions de repli utilisent les mêmes profils quand seule la grille intérieure est disponible.

Contrôle en ligne à 09 h 25 UTC pour les observations. 268 stations dont 204 hors du département et 198 températures extérieures. 30 cumuls horaires extérieurs dont 16 français et 14 suisses. Pour la neige, 109 postes extérieurs hors bulletins. Ces nombres dépendent des publications et des contrôles de fraîcheur.

La grille régionale était initialement absente. Contrôle après déploiement sur les 306 points de la grille ICON-CH1. Valeurs disponibles sur les sept couches aux points testés à Genève, Lausanne, Chambéry et Aoste. Contrôle de repli sans modèle régional, de l’expiration et des cumuls incomplets. 464 tests réussis. Pas d’essai sur téléphone physique.

# Météo74 0.10.16

Retour au code de la version 0.10.10, révision 7c53864. Le numéro Android 60 permet de mettre à jour les installations plus récentes. Les deux services de neige et d’observations ont été rétablis sans modification des données enregistrées. Les 456 tests de la version restaurée passent. Comparaison avec l’APK 0.10.10 d’origine, les ressources web sont identiques après prise en compte du numéro de version. Signature vérifiée, sans essai sur téléphone physique.

# Météo74 0.10.15

26 décembre 2026 · Android 59. Les contrôles archivés des versions 0.10.12 à 0.10.14 utilisaient des zéros LiveStation qui remplaçaient les hauteurs horaires. Leurs conclusions sur l’absence de neige sont invalidées. Les 25 hauteurs du flux rapide étaient nulles au sens de 0 cm, y compris au Grand-Bornand à 1 430 m où NEIGETOT donnait 78 cm à 05 h UTC. Le service utilise maintenant les hauteurs horaires françaises contrôlées, y compris les vrais zéros.

Comparaison sur le même lot corrigé de 09 h 02 UTC et le modèle ICON-CH1 de 08 h UTC. Retrait de chaque poste et des voisins à moins de 1 km et 120 m de dénivelé. Erreurs absolues moyennes en cm.

| Échantillon | 0.10.12 | 0.10.14 | 0.10.15 |
|---|---:|---:|---:|
| 122 postes hors domaines | 14,45 | 14,24 | 14,26 |
| 39 postes de 1 000 à moins de 1 800 m | 11,46 | 13,73 | 12,18 |

Sous 1 000 m, 136 des 9 843 points de grille sont colorés contre 398 en 0.10.12, sur données identiques. La grille ne constitue pas un relevé de terrain. Le centimètre du Bouchet à 925 m est conservé au poste mais reste sous-estimé si on le masque. Au Mont Lachat, la hauteur calculée au relief échantillonné à 2 006 m passe de 0 à environ 109 cm, pour 120 cm annoncés à 2 100 m. Les coordonnées des secteurs sont approximatives. Le contrôle porte sur une seule matinée.

466 tests réussis, signature et ressources de l’APK contrôlées. Aucun essai sur appareil physique.

# Météo74 0.10.14

26 décembre 2026 · Android 58. Même grille et mêmes relevés que pour la version 0.10.13. La carte affiche de la neige à 34 des 9 843 points sous 1 000 m. L’estimation du domaine à Lélex (15 cm à 900 m) est conservée au point publié. À altitude constante vers le nord, le calcul donne environ 8 cm à 1 km et 0 cm à 2,5 km. Ces valeurs intermédiaires sont des estimations. Les tests simulent aussi une crête et un poste sec voisin.

Après retrait, les 33 postes sous 1 000 m donnent toujours 0 cm à l’arrondi. Sur les 124 postes, erreur absolue moyenne de 15,74 cm. Les 465 tests passent. Pas de test sur téléphone physique.

# Météo74 0.10.13

26 décembre 2026 · Android 57. Contrôle avec le modèle de 08 h UTC et les relevés de 08 h 46 UTC. Aucun essai sur téléphone physique.

Sur 9 843 points du relief sous 1 000 m, 364 affichaient au moins 1 cm et 31 après correction. Cette grille mesure la surface d’affichage échantillonnée et ne donne pas le nombre de faux positifs. À 45,92° N et 6,41° E, le calcul à 944 m passe de 25 à 0 cm après arrondi.

Contrôle par retrait sur les 124 postes hors domaines. Pour chaque poste, retrait de son identifiant et des points à moins de 1 km et 120 m de dénivelé. Erreur absolue moyenne de 17,8 puis 15,8 cm. Sur les 33 postes sous 1 000 m, tous à 0 cm, un faux positif avant et aucun après arrondi. Aucun de ces postes ne permet de vérifier la neige présente à basse altitude ce matin-là. Un test synthétique contrôle la conservation d’une mesure positive de 12 cm à 825 m.

# Météo74 0.10.12

26 décembre 2026 · Android 56. Signature identique à la version précédente. APK de 12 482 712 octets. Pas de test sur téléphone physique.

À 08 h 30 UTC, 260 stations avec température dont 198 hors du département contre 71 hors département à 08 h 23. Parmi les 198, 177 satisfont les critères de fraîcheur et de qualité du calcul avant le filtrage géographique. Réponse partielle LiveStation. Pour la neige, 124 postes dont 111 extérieurs, 71 points de domaines localisés et 15 indications approximatives.

Contrôle de neige par retrait sur les 84 postes extérieurs de moins de 12 heures, hors bulletins. Même modèle de 08 h UTC et même relief dans les deux calculs, lots de stations de 08 h 23 et 08 h 30. Pour chaque estimation à l’altitude du poste, exclusion de son identifiant et des points à moins de 1 km et 120 m de dénivelé. Erreur absolue moyenne de 28,6 puis 21,0 cm. Amélioration sur 59 points, dégradation sur 17 et stabilité sur 8. Ce contrôle ponctuel ne mesure ni les températures ni la performance sur toute la saison.

# Météo74 0.10.11

26 décembre 2026. APK Android version 55, 12 482 192 octets. SHA-256 `39e287fd6d9f786c02b31081bc01838323dfacca12bf0aa5f89ee55e9ea6bb4b`. Même certificat que la version 54. Les 253 fichiers embarqués correspondent aux sources. Les 459 tests passent. Aucun essai sur téléphone physique.

La réponse neige contenait 35 relevés de Météo-France, 71 points de bulletins localisés par secteur dont quatre datés de la veille, et 15 indications génériques de domaine à faible poids. Les hauteurs des bulletins peuvent concerner de la neige travaillée. Un repère de secteur reste une position approximative.

## Contrôle par retrait de points

Grille du 26 décembre à 08 h UTC. Même relief embarqué de niveau 9, mêmes observations et mêmes altitudes pour les deux calculs. Pour chaque point du jour hors niveaux génériques, retrait du point et des voisins à moins de 1 km et à 120 m de dénivelé près. Reconstruction complète de la carte, puis lecture à la position et à l’altitude retirées.

| Altitude | Points | Erreur absolue moyenne 0.10.10 | Erreur absolue moyenne 0.10.11 |
|---|---:|---:|---:|
| Moins de 1 000 m | 19 | 0,84 cm | 0,81 cm |
| De 1 000 à moins de 1 800 m | 45 | 20,33 cm | 14,89 cm |
| Dès 1 800 m | 38 | 36,49 cm | 29,67 cm |
| Ensemble | 102 | 22,72 cm | 17,77 cm |

L’erreur absolue médiane passe de 12,53 à 11,16 cm. Le biais moyen passe de −15,39 à −5,64 cm. Ce contrôle a servi à la mise au point de la méthode. Il ne préjuge pas des performances sur une autre journée. Certaines erreurs dépassent un mètre en haute montagne lorsque le seul relevé proche est retiré.

Une fois tous les relevés rétablis, les 102 valeurs du jour sont retrouvées au centimètre arrondi à leur altitude publiée. Le profil de contrôle à 45,57° N et 6,73° E donne 48, 57 et 68 cm à 1 700, 1 800 et 1 900 m. Ces valeurs à position fixe testent la continuité verticale. Le contrôle horizontal du Bonhomme à 2 300 m conserve 301 valeurs finies avec un saut maximal inférieur à 0,02 cm entre deux positions consécutives.

# Météo74 0.10.10

26 décembre 2026. APK Android version 54, 12 479 524 octets. SHA-256 `b657ec08d44f3509e0d997e08ca37a33bebd5eb5f4d1e99419ed3d4798f438fe`. Même certificat que la version 53. Les 253 fichiers embarqués correspondent aux sources. Les 456 tests passent. Aucun essai sur téléphone physique.

Le contrôle entre la Gittaz et le Bonhomme suit le méridien 6,706° E entre 45,710 et 45,740° N. À 2 300 m fixés pour isoler le raccord, les 301 positions renvoient une valeur finie. Avec la grille de 07 h UTC et les 71 relevés retenus, la série varie de 116,71 à 117,97 cm. Ce contrôle vérifie la continuité du calcul, sans mesurer son erreur absolue sur le terrain.

Le répertoire a renvoyé les 38 nouvelles fiches alpines. À la vérification, 26 comprenaient des hauteurs récentes et 9 des compteurs d’ouverture du jour. La réponse neige comportait 23 points de ces domaines. Les repères de bulletin sont des estimations et ne valent pas une mesure hors piste.

# Météo74 0.10.9

26 décembre 2026. APK Android `fr.meteo74.android`, version 53, 12 475 396 octets. SHA-256 `8a3f4bfe1ceafe12de532836c241e05bac2624c9a58892cca484d5334cbe0eec`.

Les 454 tests passent. Certificat de la version 52 conservé. Les 253 fichiers embarqués correspondent aux sources. La réponse active contient 306 valeurs par variable pour les sept couches régionales, plus 25 colonnes de température en altitude. Les tests de grille vérifient le fondu, les bords, le maintien du centre et la couverture de points en Suisse, en Savoie et en Italie. Aucun essai sur téléphone physique.

Contrôle par retrait successif de chaque station de référence admissible dans la 0.10.8. Même heure, mêmes données d’entrée et même altitude du capteur dans les deux versions. Les mesures retirées sont comparées aux estimations ponctuelles. Erreurs absolues moyennes en heure de Paris.

| Lot | Références | 0.10.8 | 0.10.9 |
|---|---:|---:|---:|
| 07 h 50 | 27 | 2,17 °C | 1,73 °C |
| 08 h 02 | 42 | 1,77 °C | 1,42 °C |
| 08 h 10 | 42 | 1,77 °C | 1,41 °C |
| 08 h 17 | 42 | 1,71 °C | 1,34 °C |

Ces lots d’un même matin partagent de nombreux relevés. À 08 h 17, sans la mesure de la station évaluée, l’écart à Vallorcine reste proche de 3,9 °C et l’estimation à Flaine se dégrade. Les écarts ne représentent pas une garantie de précision pour les autres situations météo ni hors du département.

# Météo74 0.10.8

26 décembre 2026. APK Android `fr.meteo74.android`, version 52, 12 516 634 octets. SHA-256 `3468f22bfd3e7dc71cb2c82d4f5282d00aafa2bd2b742582b315ca88f6d98e70`.

Les 451 tests passent. Certificat de la version 51 conservé. Les 252 fichiers embarqués correspondent aux sources. La réponse du service contient 220 températures ICON-CH1 avec coordonnées et altitude de la maille.

Contrôle ponctuel en retirant successivement chaque référence admissible dans la version précédente, dans le masque du département. La température est estimée aux coordonnées et à l’altitude du capteur retiré. Erreurs absolues moyennes sur deux lots proches, en heure de Paris.

| Lot | Références | 0.10.7 | 0.10.8 |
|---|---:|---:|---:|
| 07 h 50 | 27 | 2,91 °C | 2,17 °C |
| 08 h 02 | 35 | 2,18 °C | 1,75 °C |

Ces deux lots partagent des mesures. Le gain varie selon les sites et ne préjuge pas des performances sur une saison. Pour le premier lot avec les stations rétablies, le test des étiquettes avec le relief embarqué donne −0,9 °C à Servoz (relevé de 07 h à 815 m), 0,2 °C à Passy et 4 °C à Saint-Gervais-les-Bains (estimations). Le relief affiné peut modifier les estimations. Aucun essai sur téléphone physique.

# Météo74 0.10.7

26 décembre 2026. APK Android `fr.meteo74.android`, version 51, 12 515 114 octets. SHA-256 `058415af3c2382aa7072149104956e15d81c2728a268d4eff509894f72b0770e`.

Les 447 tests passent. Certificat identique à la version 50 et 252 fichiers embarqués conformes. Les tests de carte couvrent le gel en vallée, le refroidissement avec l'altitude, le relief séparant les capteurs, l'absence de modèle, le décalage temporel et une troisième station intermédiaire.

Sur le lot de relevés du 26 décembre vers 7 h 50 (Paris), la carte utilise 39 stations. En retirant successivement chaque référence située dans le masque du département, l'erreur absolue moyenne sur 27 points est de 2,916 °C avant et de 2,914 °C après. Ce contrôle ponctuel ne démontre pas une amélioration générale.

# Météo74 0.10.6

26 décembre 2026. APK Android `fr.meteo74.android`, version 50, 12 514 362 octets. SHA-256 `975ad2f4b09a8c5abccd88439dd859914d347eb72d754440248c2198243e5ee5`.

Les 446 tests automatisés passent. Le certificat correspond à celui de la version 49. Les 252 fichiers embarqués correspondent aux sources. La disposition des températures et le passage au vent ont été contrôlés avec des coordonnées simulées sur des largeurs de 320, 393 et 480 pixels. Le rendu sur téléphone reste à vérifier.

# Météo74 0.10.5

20 décembre 2026. APK Android `fr.meteo74.android`, version 49, 12 513 494 octets. SHA-256 `1e7036a621f0977f74e986675297d6fdee4d23ce245922e017e9e69b2e080b9f`.

## Les Contamines-Montjoie et les altitudes des bulletins

Le bulletin du village existait dans la fiche. Les coordonnées manquaient dans le répertoire de la carte. La carte ne recevait que le point « Aiguille », placé à l’arrivée du Véleray. Elle retombait donc sur le modèle qui donnait 0 cm au village. Le répertoire comporte désormais quatre points pour ce domaine dans le département. Le calcul associe chaque hauteur au lieu, à l’altitude et au jour de son bulletin. Les chiffres ci-dessous correspondent au contrôle du 20 décembre au soir.

| Point touché | Altitude du terrain affichée | Avant | Après |
|---|---:|---:|---:|
| Village, point du bulletin | 1 161 m | 0 cm | 20 cm |
| Centre, à 200 m du point | 1 158 m | 0 cm | 20 cm |
| Départ de la Gorge | 1 182 m | 0 cm | 21 cm |
| Secteur nordique | 1 202 m | 0 cm | 21 cm |

Le [domaine](https://www.lescontamines.net/meteo_neige.html) donne une estimation de 20 cm à 1 160 m pour le village. La [sonde de l’Étape](https://www.lescontamines.net/meteo.html) indique 39 cm à 1 450 m. La fiche distingue ce relevé de l’estimation de 41 cm calculée sur le terrain à 1 479 m. La sonde du Signal est rattachée à l’altitude du récapitulatif automatique confirmée par l’historique. Une divergence dans le titre de la sonde ne crée plus un deuxième poste.

Avec les deux points rétablis, un premier essai retombait encore à 14,6 cm sur le versant à 1 309 m. La correction appliquée depuis le poste haut réintroduisait la forte baisse du modèle. En utilisant la même pente de neige en fonction de l’altitude depuis les deux postes reliés, le résultat atteint 29,8 cm à cet endroit. Ce calcul reste une estimation entre les postes.

### Contrôles

- À 20 h 11, 40 points de bulletins intégrés au lieu de 23, auxquels s’ajoutent 21 postes Météo-France. Le calcul redonne les 40 valeurs aux coordonnées et altitudes publiées. Un zéro explicite reste valable et une hauteur de neige fraîche seule ne fournit aucune épaisseur au sol.
- Le test de raccord vérifie chaque tranche de 10 m de dénivelé, l’ordre des points, la séparation entre domaines et le retour au modèle au-dessus. Aucune bande sèche détectée sur les coupes contrôlées aux Gaillands, à Chamonix, à La Clusaz et à Praz-sur-Arly.
- Affichage tactile simulé dans Chromium avec les fichiers extraits de l’APK signé. Sur 320 et 412 pixels de large, le nom du village et le chiffre 20 sont visibles dans Carte et Neige. Le flocon ouvre toujours le domaine. Contrôles supplémentaires sur 15 vues de vallées et sur la légende noire à partir de 300 cm. Aucun essai sur téléphone physique.
- 443 tests réussis, contrôle Deno des deux fonctions, compilation Android et signature valides. Lint Android relève 0 erreur et 7 avertissements. Le certificat correspond à celui de la 0.10.4. Les téléchargements depuis GitHub et le service intégré sont identiques. La reprise à 9 000 000 octets restitue les 3 513 494 octets attendus.

# Météo74 0.10.4

20 décembre 2026. APK Android `fr.meteo74.android`, version 48, 12 512 430 octets. SHA-256 `3084d9795569c454d910310346244d5269330133bea820a7654aec3a3d098cfd`.

## Altitude des versants

Le contrôle de la 0.10.3 suivait la vallée dans sa longueur. Une coupe transversale a révélé une baisse artificielle de l’enneigement sur chaque flanc. La montée pénalisait la correction du relevé à la fois dans le calcul du trajet et dans la pondération par altitude.

La 0.10.4 distingue le trajet en vallée de la montée sur un versant. Pour cette montée, elle cherche un niveau plus enneigé du modèle par paliers de 50 m, de 150 à 600 m au-dessus du poste. Elle raccorde le relevé au modèle en fonction de l’altitude locale. Si aucun niveau ne convient, le calcul conserve une correction locale. La montée ne peut pas continuer en redescendant derrière une crête.

### Coupe des Gaillands

Comparaison à données identiques, modèle du 20 décembre à 19 h et 36 relevés. Les chiffres ci-dessous sont des estimations arrondies au dixième pour comparer les versions.

| Point | Altitude | 0.10.3 | 0.10.4 |
|---|---:|---:|---:|
| Fond de vallée | 1 012 m | 8,5 cm | 8,5 cm |
| Versant nord-ouest | 1 200 m | 1,4 cm | 10,1 cm |
| Versant sud-est | 1 200 m | 4,0 cm | 10,0 cm |
| Versant nord-ouest | 1 271 m | 8,7 cm | 12,3 cm |

- Sur 47 coupes espacées de 50 m, on a recherché une perte d’au moins 3 cm et 25 % entre le fond et le versant, suivie d’une remontée sans baisse comparable du modèle. La 0.10.3 présentait ce creux sur 84 des 94 profils. La 0.10.4 n’en présente plus sur ces profils. Le contrôle a aussi été rejoué avec 45 relevés, puis avec le relief embarqué seul.
- Le même contrôle ne retrouve plus ces creux sur les profils affectés à La Clusaz et à Praz-sur-Arly. Le calcul conserve le zéro aux postes secs. La fiche de comparaison privilégie les relevés récents à une altitude comparable.
- Sur les fichiers extraits de l’APK signé, 24 vues ont été contrôlées dans Chromium en émulation tactile, sans erreur de page ni tuile manquante. Trois autres vues reprennent le cadrage de la capture 684 × 1 536, avec les deux résolutions de relief et les deux jeux de relevés.
- Les 438 tests passent. Gradle et Android Lint ont terminé sans erreur avec sept avertissements existants. Les 252 fichiers embarqués correspondent aux sources. La signature est valide et le certificat est celui de la 0.10.3.

Le contrôle porte sur l’interpolation, sans mesure indépendante entre les postes ni essai sur téléphone physique. À l’aiguille du Midi, la zone noire provient du modèle, avec deux mailles au-dessus de 300 cm dans le jeu de données. Le seuil et les valeurs du modèle sont conservés.

# Météo74 0.10.3

20 décembre 2026. APK Android `fr.meteo74.android`, version 47, 12 511 722 octets. SHA-256 `93392de9be10c454a6ea4da8f24e352bbd6bde2ac567a8b4a535f3e9eba1c6b9`.

## Neige dans les vallées

Les deux versions ont reçu les mêmes données du 20 décembre à 19 h, avec 220 points de modèle et 36 relevés. À Chamonix, deux postes indiquaient 10 cm à 1 042 m et le modèle seul donnait 0 cm. En retirant les relevés pour le test, la tache ronde de la 0.10.2 disparaissait. Elle venait de la décroissance de la correction avec la distance à vol d’oiseau.

La 0.10.3 détecte les fonds de vallée entre deux versants. Elle calcule des trajets sur le relief embarqué, en pénalisant les détours, les montées, les descentes et les traversées de versants raides. Aucune commune ne bénéficie d’un réglage particulier.

Sur un profil de l’Arve, les valeurs suivantes sont des estimations comparées aux mêmes coordonnées et altitudes. Seule la ligne du poste rapporte une hauteur mesurée.

| Point | Altitude | 0.10.2 | 0.10.3 |
|---|---:|---:|---:|
| Vers Les Houches, 45,91188° N et 6,84719° E | 1 016 m | 0 cm | 8,5 cm |
| Poste de Chamonix, 45,92333° N et 6,86733° E | 1 042 m | 10 cm | 10 cm |
| Vers Argentière, 45,95194° N et 6,89937° E | 1 085 m | 0 cm | 4,7 cm |

- Les 23 bulletins de domaine du jour conservent leur valeur à l’altitude du poste. Les mesures horaires restent pondérées par leur ancienneté. Les 19 789 mailles qui avaient une valeur restent renseignées, avec la même limite départementale.
- Trois tests supplémentaires couvrent le profil de Chamonix, une vallée en virage séparée d’une autre par une crête et un obstacle étroit visible dans le relief plus fin. Le test du virage vérifie aussi un relevé nul sur un modèle enneigé.
- 24 vues contrôlées dans Chromium en émulation tactile 411 × 844 avec les fichiers extraits de l’APK signé. Aucune erreur de page ni tuile manquante. À Chamonix, le calque est identique après un aller-retour par les autres vallées. La lecture au toucher donne 10 cm et le bouton **Chiffres** reste opérationnel.
- 435 tests réussis. Gradle et Android Lint ont terminé sans erreur avec sept avertissements existants. Les 252 fichiers embarqués correspondent aux sources. La signature est valide et le certificat est identique à celui de la 0.10.2.

Ces contrôles portent sur le calcul et le rendu. Ils ne mesurent pas la neige réelle entre les postes. L’installation sur un téléphone physique reste à vérifier.

# Météo74 0.10.2

20 décembre 2026. APK Android `fr.meteo74.android`, version 46, 12 510 242 octets. SHA-256 `30fe3fa246204126995d0ecc5000d0ae4971ae1d343b582f7c954a3386d20dfb`.

## Affichage de la neige au sol

La carte démarre sans les pastilles. Le bouton **Chiffres** permet d’afficher des hauteurs plus espacées sur le relief. La sélection est enregistrée. On peut consulter l’épaisseur estimée et le relevé proche en touchant le terrain, même quand les chiffres sont masqués.

Le dégradé atteint le noir à 300 cm. La zone noire reste visible en bout de légende. Les graduations sont alignées sur les couleurs. Le rendu maintient le noir opaque sur les pentes éclairées et à l’ombre. Les essais de la couche portent sur 0, 250, 275, 300 et 420 cm. Le rendu de secours conserve une lecture de 357 cm au toucher. Le calcul des hauteurs et les observations n’ont pas changé.

- 33 vues contrôlées dans Chromium en émulation tactile, sur les fichiers extraits de l’APK signé. Formats 320 × 680, 393 × 854 en mode sombre, 411 × 844 et 780 × 390 en paysage.
- Contrôles de la graduation, du noir sur la carte et la légende, des appuis dans les Aravis et à Chamonix, de la bascule des chiffres et du retour depuis une autre couche. Vérification des raccourcis vers les stations et des superpositions après stabilisation de la vue.
- 432 tests automatisés réussis. Gradle et Android Lint terminent sans erreur avec sept avertissements existants. Les 252 fichiers embarqués correspondent aux sources. La signature est identique à celle de la 0.10.1. Aucun essai sur téléphone physique.

# Météo74 0.10.1

20 décembre 2026. APK Android `fr.meteo74.android`, version 45, 12 509 758 octets. SHA-256 `3e661aa0e8b871a99ea4c8d1413469d329c414e438d08256ce1089f7c857b263`.

## Lecture du radar

Le filtre des très petits échos OPERA de la 0.10.0 et son réglage ont été retirés. Une trace faible peut rester visible. Le lecteur réutilise le suivi d’une même paire de relevés lorsque seule la phase pluie-neige évolue. Le rendu WebGL conserve les textures de même format et de mêmes dimensions.

Relecture sur la Dombes, de 15 h 10 à 15 h 25, sur les fichiers extraits de l’APK signé. Chacune des vues Suisse et Alpes, France et Europe présente 31 images distinctes sans image vide. À cadrage et source OPERA identiques, les 31 calques WebGL coïncident entre les trois vues. Le rendu de secours sans WebGL passe les mêmes contrôles de chronologie et de continuité. Les quatre séries de 64 vérifications passent.

Sur un rejeu local de 14 relevés, après un premier passage, la durée médiane de préparation d’une image sur la vue large passe de 118 à 58 ms entre les versions 0.10.0 et 0.10.1. Sur la vue alpine rapprochée, elle passe de 57 à 55 ms. Ces chiffres sont les médianes de trois séries sur la machine de test. La fréquence d’affichage réelle dépend du téléphone.

## Neige au sol

La carte et les pastilles chiffrées utilisent le même niveau de relief après le zoom. Les hachures distinguent une donnée manquante d’une hauteur nulle. Un point isolé d’une grille dégradée ne propage plus une hauteur de sommet au fond de la vallée. Les relevés frais conservent leur valeur à leurs coordonnées et à leur altitude. Les relevés horaires plus anciens ont moins d’influence. Le dernier relevé disponible est recherché séparément pour chaque poste.

- Sur 4 189 passages de part et d’autre des limites des mailles, aux mêmes altitudes du terrain et sur les mêmes données, le saut maximal entre deux points distants de moins de 50 cm passe de 92,92 cm à 0,027 cm. C’est un contrôle de continuité de la représentation.
- Le service de neige a fourni 132 points de grille, 54 points de vallée, 34 points complémentaires en montagne et 36 relevés, dont 23 de domaines skiables et 13 de Météo-France. Les 23 bulletins du jour sont reproduits au centimètre arrondi à leur altitude.
- Pour estimer l’incertitude entre les postes, un essai retire à tour de rôle un relevé et ses voisins à moins de 1 km et de 60 m de dénivelé. Sur ces 36 cas du 20 décembre, l’écart absolu médian est de 13 cm et la moyenne de 25 cm. L’écart atteint 130 cm aux Grands Montets. Un bulletin de domaine et un capteur naturel peuvent décrire des conditions locales très différentes. Cette journée seule ne permet pas de généraliser la précision à toute la saison.
- Les 38 vues contrôlées dans Chromium en émulation tactile couvrent quatre formats, 22 appuis et 512 affichages de quantités. Aucun chevauchement avec les noms et commandes, aucune valeur coupée. Les hauteurs touchées sont conservées dans la fiche. Les essais complémentaires couvrent le mode sombre, l’absence du modèle, la rotation, les déplacements, les zooms et le retour depuis l’onglet Neige.

Les 430 tests automatisés passent. Gradle et Android Lint terminent sans erreur avec sept avertissements existants. Les 252 fichiers embarqués correspondent aux sources. La signature est identique à celle de la 0.10.0. Aucun essai sur téléphone physique.

# Météo74 0.10.0

20 décembre 2026. APK Android `fr.meteo74.android`, version 44, 12 503 200 octets. SHA-256 `f36f88fa51e4c32043591863c5538cea57c0bea43ec01c3e08664d75894b6631`.

## Petits échos dispersés

Le rejeu de 15 h 19 entre Lyon et Bourg-en-Bresse montre à la fois de petits étangs fixes sur le fond OSM et des taches de précipitations très faibles. Les petits plans d’eau restent visibles dans une couleur moins bleue sur les vues éloignées du radar. Le filtre agit uniquement sur la grille OPERA avant interpolation. La valeur d’origine reste disponible au toucher.

Le filtre examine les traces de 0,01 à 0,04 mm/h. Il conserve celles situées à deux cellules ou moins d’une donnée manquante ou d’un écho supérieur, celles entourées d’au moins 16 cellules humides sur 25, les noyaux de 8 cellules humides sur 9 et les bandes continues sur au moins sept colonnes ou lignes. Il conserve une marge de six cellules aux bords de la grille. Les positions et heures des cas de test ne participent pas au calcul. L’indice de qualité seul ne déclenche aucun rejet.

### Contrôles sur l’APK signé

- À 15 h 19 sur la Dombes, 16 petites taches isolées dans la version précédente et une dans la nouvelle. Mesure sur le calque de précipitations, en excluant le fond. Centre 46,003° N, 5,430° E, zoom 8,4, zone de contrôle de 181 × 249 pixels. Les groupes sont comptés sur l’ensemble de la couche par voisinage à huit directions avec une opacité minimale de 64 sur 255. Le décompte retient les groupes de 24 à 525 pixels qui touchent la zone.
- De 15 h 10 à 15 h 25, les 31 étapes affichées sont distinctes et sans image vide. Les trois vues avec la même source OPERA et le même cadrage donnent des calques de précipitations identiques. Les 40 contrôles de manipulation passent. L’heure et le centre restent fixes pendant les bascules. La désactivation rétablit le rendu radar de la 0.9.9 et persiste au rechargement. Un appui à 15 h 15 près de 46,32448° N, 5,02215° E indique la trace filtrée de 0,01 mm/h.
- Sur 94 relevés, 62 831 des 23 915 403 cellules humides de métropole sont masquées (0,263 %). Aucune ne dépasse 0,04 mm/h. Aucune valeur brute, donnée manquante ou information de qualité n’est modifiée. Les 510 lectures aux 34 sites alpins sont identiques.
- Sur 597 heures avec précipitations mesurées en station, le calcul comparatif de cumul radar au même point change quatre fois, de moins de 0,004 mm. Aucun cumul non nul ne tombe à zéro. Cette comparaison utilise les relevés d’une seule journée. Elle ne démontre pas que tous les échos masqués sont parasites. Une trace de bruine ou de neige très localisée peut être filtrée.

Les essais mobiles ont été réalisés avec Chromium en émulation tactile, sans appareil physique. Les 415 tests automatisés passent. Gradle et Android Lint terminent sans erreur avec sept avertissements existants. Les 251 fichiers embarqués correspondent aux sources. La signature est identique à celle de la 0.9.9.

# Météo74 0.9.9

20 décembre 2026. APK Android `fr.meteo74.android`, version 43, 12 501 416 octets. SHA-256 `339cac329641dc9f7249e1521ee69c7fdf87c62dfb569c0357a320e0d48a070b`.

## Stabilité du radar

Le suivi de la 0.9.8 pouvait interpréter un changement de luminosité comme un déplacement. À fort zoom, il comparait des fragments agrandis d’une même cellule radar. Le suivi régional de la 0.9.9 compare la forme des échos dans les deux sens sur une grille géographique fixe, y compris au-delà du cadrage. Le rendu conserve les mesures d’origine. La grille de suivi sert uniquement à l’animation.

Pour les vues étroites, le déplacement estimé s’atténue entre 32 et 14 km sur le petit côté de l’image préparée, marges comprises. En dessous, la lecture continue en fondu fixe. Le déplacement interpolé reste limité à 9,5 % du petit côté. Ces seuils de rendu n’interviennent ni dans les intensités ni dans le calcul de la nature des précipitations.

### Comparaison des versions

Neuf relevés OPERA du 20 décembre, de 15 h 25 à 16 h 05, heure de Paris. Les contrôles portent sur les Bauges, Thônes, Chamonix, le Léman, Annecy, Paris, Bordeaux, Toulouse, Nantes et Genève. Pour les sept zooms testés, la simulation compare le cadrage initial, une translation de 70 et −58 pixels et un zoom de 0,20.

| Mesure graphique | 0.9.8 | 0.9.9 |
| --- | ---: | ---: |
| Risques de repliement sur 2 437 120 points de contrôle de la vue initiale | 41 801 | 0 |
| Déplacements sortant des images aux mêmes points | 538 | 0 |
| Écart des vecteurs après translation, zoom 11, moyenne des 90ᵉ centiles par secteur | 1 072 m | 11 m |
| Glissement supplémentaire après un geste simulé de 126 pixels en 48 ms | 203 px | 0 px |
| Saut de lecture au retour d’un relevé retardé dans le test d’horloge | 262 s météo | 0 s météo |

Les écarts en mètres décrivent la stabilité de l’animation quand le cadrage change. Ils ne mesurent pas la précision de la position réelle des précipitations. Le contrôle des replis porte sur les déplacements avant affichage. Un fondu fixe compte comme un déplacement nul.

### Relecture mobile

Dans les Bauges au zoom 11,6, de 15 h 55 à 16 h, 187 131 pixels ont une opacité d’au moins 180 sur 255 aux deux relevés. Sur les onze instants contrôlés, 1 195 de ces pixels disparaissaient entièrement au moins une fois en 0.9.8, dont 72 deux fois. Aucun ne disparaît dans la nouvelle version. Sur cinq séquences échantillonnées tous les 16,4 ms de lecture autour des milieux et des changements d’intervalle, la plus grande variation d’opacité par image passe de 162 à 26 sur 255.

Au zoom 10, les 31 captures du calque des précipitations coïncident entre Suisse & Alpes, France et Europe à cadrage et source OPERA identiques. Au zoom 12,7, les 31 étapes du fondu restent distinctes. Aux zooms 8 et 10, quelques pixels en bord de zone sèche peuvent encore disparaître deux fois dans un intervalle. Une bordure temporaire peut manquer pendant la préparation après un grand déplacement.

Sur les fichiers extraits de l’APK, le contrôle des 34 sites alpins aux quatre échéances de 15 h 25 à 15 h 40 donne 136 concordances sur 136 pour les couleurs et les intensités. Les dix scénarios de chargement, de retour du réseau et d’actualisation ne déplacent pas le centre de la carte. Les gestes rapides et les pincements aux limites de zoom sont simulés avec des événements tactiles.

Tests sous Chromium en émulation mobile et sur les fichiers extraits de l’APK signé. Les observations radar sont complètes pour le secteur des Bauges. Le cache hors ligne de certaines tuiles de fond ou de relief était incomplet. Aucun essai sur téléphone physique. Les 408 tests automatisés passent. Gradle et Android Lint terminent sans erreur avec sept avertissements existants. Les 251 fichiers embarqués correspondent aux sources. La signature est identique à celle de la 0.9.8.

# Météo74 0.9.8

20 décembre 2026. APK Android `fr.meteo74.android`, version 42, 12 498 816 octets. SHA-256 `26e3fc240b0e7ca56fc7e2909142dd6f88fcef21b40a2ccf4a7804014ba83972`.

## Relief et nature des précipitations

L’ancien calcul changeait brutalement de marge lorsque la hauteur du terrain s’écartait de plus de 300 m de l’altitude du modèle. La version 0.9.8 estime une surface de limite pluie-neige à partir des modèles et des thermomètres. La comparaison finale emploie la hauteur fine de chaque pixel ou du point touché. Les seuils de lissage et les coefficients thermiques sont des paramètres d’estimation.

Vingt nouveaux points en vallée complètent les 155 précédents. Sur ces 20 coordonnées, l’écart absolu entre l’altitude de référence Open-Meteo et le relevé ponctuel du MNT IGN LiDAR HD est de 5,18 m en moyenne et de 15,30 m au maximum. Cette comparaison porte sur les altitudes de référence. Elle ne mesure pas l’erreur de la limite météorologique.

Les tests vérifient que deux vallées à 1 000 m avec le même modèle peuvent donner des types différents avec des relevés différents. Ils contrôlent aussi les pannes de données, les crêtes, les unités de vent et de précipitation, le risque verglaçant et 486 profils verticaux simulés. Le renfort par isothermie est éprouvé sur des cas synthétiques. Le rejeu ne constitue pas un constat d’isothermie.

## Rejeux sur les ressources extraites de l’APK signé

Dans le secteur alpin, 218 profils verticaux ont été calculés autour des 175 points météorologiques et de 43 capteurs, en faisant varier l’altitude de 320 à 2 570 m, par pas de 5 m, aux mêmes coordonnées. Aucun profil ne franchit deux fois le milieu du fondu en montant. Sur la grille régionale Mapterhorn, neuf échéances de 15 h 25 à 16 h 05 ont permis de comparer 6 986 106 paires de points voisins à 10 m de dénivelé maximum, zones sèches comprises. Aucun saut du poids de la couleur neige ne dépasse 20 points sur 100. Le maximum est de 19,3 points. Ces contrôles évaluent la continuité graphique.

| Rejeu du 20 décembre à 15 h 40, heure de Paris | Terrain IGN | Limite affichée | Diagnostic |
| --- | ---: | ---: | --- |
| Col de la Croix Fry | 1 462 m | ≈ 1 350 m | Neige probable, qualité OPERA faible |
| Col des Montets | 1 463 m | ≈ 1 400 m | Pluie et neige mêlées possibles |
| Col des Aravis | 1 486 m | ≈ 1 350 m | Neige probable, qualité OPERA faible |
| Col de Leschaux | 898 m | ≈ 1 000 m | Pluie probable |
| Col de Saxel | 943 m | ≈ 1 000 m | Pluie et neige mêlées possibles |

- Sur le cadrage signalé près de Thônes et des Clefs, trois coupes de terrain sur quatre images de 15 h 50 à 16 h 05. Les 12 profils montraient un retour intempestif vers la pluie en 0.9.7. Aucun en 0.9.8. Les 1 536 600 valeurs d’intensité sont identiques aux anciennes. Les 256 nuances du fondu sont représentées. Aucune différence de pixel entre les images fixes 2D et WebGL.
- Sur 34 points consultés en émulation mobile, 33 lectures ponctuelles IGN LiDAR HD et une IGN RGE ALTI. Les 465 contrôles passent. Sur quatre trames en mode commun OPERA, les 136 comparaisons entre Suisse & Alpes, France et Europe conservent les mêmes débits et teintes. Les débits et les opacités concordent avec la version précédente. Les 31 étapes d’animation vérifiées sur chaque vue sont distinctes et sans image vide.
- 399 tests Node réussis. Lint Android relève 7 avertissements et aucune erreur. Vérification du certificat identique à la 0.9.7, de l’alignement et des 251 fichiers embarqués. Ces essais n’incluent ni un téléphone physique ni une confirmation des chutes de neige sur le terrain.

# Météo74 0.9.7

20 décembre 2026. APK Android `fr.meteo74.android`, version 41, 12 492 620 octets. SHA-256 `4adabd65d5c29dcfa4d971daf5231bc6245760c8473c0c5ba9601a6af2bf6ce1`.

## Pluie et neige dans les Alpes

Le cas signalé au col des Aravis a été étudié sur un rejeu du 20 décembre, heure de Paris. L’heure de l’incident initial est inconnue. Au zoom 11, un appui au centre du texte du col dans l’ancien cadrage pouvait viser 2,8 km plus à l’est, vers 1 367 m. L’appui sur le nom cible désormais le repère à 45,8723257° N, 6,464888° E. Le MNT IGN y donne 1 486,17 m. Le contrôle automatisé couvre les zooms 10 à 17. Les positions des passages routiers de la Faucille et du Cormet de Roselend ont également été revues.

À 15 h 40, la version 0.9.6 affichait au col une transition avec la couleur de la pluie. Avec les nouveaux points de modèles, les limites brutes sont voisines de 1 567 m pour ICON-CH1 et 1 557 m pour ICON-EU. Les températures humides modélisées près du sol sont légèrement négatives. Aucun thermomètre de référence suffisamment proche du col n’était disponible dans le flux. Deux relevés Météo-France via LiveStation à 15 h 30 ont contribué au calcul, Le Grand-Bornand à 1 430 m (+0,9 °C, 95 % d’humidité) et le col des Saisies à 1 614 m (−0,1 °C, humidité absente). L’indice thermique de RainViewer est concordant. La limite estimée est affichée vers 1 350 m, avec la mention « Neige probable ». La quantité d’OPERA reste de 1,46 mm/h, qualité faible.

| Autre site à 15 h 40 | Altitude du terrain | Écho OPERA | Diagnostic |
| --- | ---: | ---: | --- |
| Col de Leschaux | 898 m | 1,02 mm/h | Pluie probable |
| Le Bouchet SAPC | 930 m | 3,25 mm/h | Pluie probable malgré l’indice neige de RainViewer, capteur à +4,3 °C |
| Col du Corbier | 1 237 m | 1,29 mm/h | Transition pluie-neige |
| Col de la Croix Fry | 1 462 m | 2,06 mm/h | Neige probable |

## Contrôles de l’application

- 390 tests Node réussis. Lint Android relève 7 avertissements et aucune erreur. Signature, alignement, certificat identique à la 0.9.6 et contenu de 251 fichiers embarqués vérifiés.
- Rejeu en navigateur mobile Chromium à partir des ressources extraites de l’APK signé. Quatre images OPERA de 15 h 25 à 15 h 40, trois masques RainViewer de 15 h 20 à 15 h 40, données ICON et relevés archivés. Sur les trois vues avec OPERA commun, les couleurs et les codes d’intensité sont identiques pour les 120 comparaisons de pixels (30 points, quatre images successives). Au col des Aravis, vérification du diagnostic, du débit et de l’altitude aux zooms 8, 10, 13 et 17.
- Sur 30 points consultés à 15 h 40, concordance de la classification du pixel avec la lecture ponctuelle pour les 22 échos et 8 points sans écho. Altitude IGN LiDAR HD pour 17 points, aperçu régional Mapterhorn pour les 13 autres faute de réponse fine dans les données de test. L’intensité ponctuelle est comparée à un décodeur OPERA indépendant. Les pixels à petite échelle représentent une zone et leur débit peut différer de celui du point exact.
- Contrôle tactile au format 320 × 710 sans WebGL, ouverture des détails et défilement. Trois pannes simulées séparément aux Aravis. Sans RainViewer, la limite estimée reste vers 1 350 m. Sans stations, elle passe à 1 400 m. Sans modèles, les stations et l’indice de neige permettent une estimation du type sans limite chiffrée. Les trois essais conservent 1,46 mm/h.
- Ces essais vérifient le calcul et l’affichage en émulation mobile. Ils ne mesurent ni la nature réelle de la précipitation au sol, ni une erreur de prévision, ni les performances sur un téléphone physique. Ils ne couvrent pas toute la mosaïque européenne.

# Météo74 0.9.6

20 décembre 2026. APK Android `fr.meteo74.android`, version 40, 12 485 336 octets. SHA-256 `61d3ee58d291703a69a98653c8405bf2bc96fd204a73bc327d6e3db6cb8dea37`.

## Altitudes

La grille de calcul conserve ses 210 × 182 cellules en projection Web Mercator. Les altitudes de 19 552 des 20 162 nœuds actifs ont changé. Les valeurs précédentes ont été conservées pour 19 absences de données et 2 cas incertains. Le masque et les 18 058 nœuds extérieurs sont inchangés. Les lots IGN de grande taille fournissent des moyennes locales. Un contrôle complémentaire à haute résolution a été effectué sur 626 nœuds, notamment dans les pentes fortes.

Les 483 nœuds de contrôle ci-dessous sont distincts des 626 points revérifiés. La référence est une lecture ponctuelle du même MNT IGN. Ces résultats mesurent la fidélité de la grille à ce modèle, sans validation géodésique indépendante ni évaluation de la précision des prévisions.

| Écart absolu avec la lecture ponctuelle | 0.9.5 | 0.9.6 |
| --- | ---: | ---: |
| Moyenne | 22,50 m | 1,37 m |
| 95ᵉ centile | 73,01 m | 4,36 m |

Le script `release/prepare-terrain.py` regroupe 16 tuiles WebP Terrarium sans recompression. Le script `release/update-observation-terrain.py` actualise la grille des observations et affiche les écarts. Un nouveau relevé peut différer si la source est révisée. Parmi les 757 sommets, 132 ont été recalés sur un maximum local du MNT. Pour les autres, la position toponymique peut être imprécise de plusieurs dizaines de mètres.

## Contrôles de l’application

- 372 tests Node réussis. Lint Android relève 7 avertissements et aucune erreur. Signature, alignement, certificat identique à la 0.9.5 et contenu de 251 fichiers embarqués vérifiés.
- Essais Chromium mobile à partir des fichiers extraits de l’APK signé. Affichage de la carte, de la neige, de l’accueil, des prévisions et du radar. Contrôle du marqueur du mont Blanc au zoom 14 et du terrain au zoom 19, de Reignier au zoom 17 et du repli sur swisstopo à Genève. Les scénarios de l’accueil et des prévisions utilisent des réponses simulées.
- Relecture de quatre images OPERA du 20 décembre, de 13 h 25 à 13 h 40 à Paris. Les 31 étapes d’animation contrôlées sont distinctes et sans image vide. À Reignier (46,1333° N, 6,26667° E), lecture de 0,63 mm/h et de 483 m, du zoom 8 au zoom 17. Au point des Aravis (45,958° N, 6,56° E) les trois vues conservent 0,22 mm/h, 2 361 m et le diagnostic de neige probable à 13 h 40. Le drapeau de faible qualité OPERA reste présent.
- Essai sans WebGL et sans accès à l’IGN, à swisstopo ni aux tuiles fines. L’animation reste disponible et la lecture du terrain précise « aperçu ». Près du mont Blanc à 45,83262° N et 6,86517° E, le paquet régional donne environ 4 774 m contre 4 805 m pour la consultation fine. À quelques mètres de ce point, le repère du sommet donne environ 4 807 m dans le MNT.
- Ces relectures portent sur la Haute-Savoie. Les stations sont simulées indisponibles pour isoler l’effet du relief dans le test radar. Quelques points ICON-EU éloignés manquent dans les données enregistrées. La mosaïque européenne en dehors de la couverture OPERA est simulée. Aucun test physique sur téléphone Android.

# Météo74 0.9.5

20 décembre 2026. APK Android `fr.meteo74.android`, version 39, 9 604 251 octets. SHA-256 `4c829b132ed68ddff008917213efcd4c0eb64a1c77129499b7295b6d09ac9628`.

## Choix de la référence des précipitations

L’application utilise OPERA seul en vue France. Par défaut, la même grille définit les intensités et les horaires dans les trois vues sur sa zone de couverture. Le produit suisse RZC reste consultable séparément. La version intermédiaire 0.9.4 a servi à vérifier le changement de source. La mise à jour 0.9.5 inclut aussi les corrections de continuité.

Les chiffres du tableau sont des erreurs absolues moyennes sur des cumuls horaires, en mm. Les mesures proviennent des [pluviomètres de Météo-France](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-horaires) le 20 décembre 2026. Pour chaque station et chaque heure, le calcul retient les douze observations de H + 5 min à H + 60 min, espacées de cinq minutes. Il intègre les intensités estimées au point de mesure. Les comparaisons exigent douze valeurs disponibles pour chacune des trois méthodes.

| Échantillon, heure de Paris | RZC | OPERA | Croisement 0.9.3 |
| --- | ---: | ---: | ---: |
| 1 h à 6 h, hors Haute-Savoie, 1 072 couples station et heure | 0,169 | 0,251 | 0,195 |
| Parmi eux, 296 cumuls positifs | 0,540 | 0,612 | 0,530 |
| Parmi eux, 92 cumuls d’au moins 1 mm | 1,146 | 0,926 | 0,991 |
| 1 h à 6 h, Haute-Savoie, 107 cumuls positifs | 0,651 | 0,632 | 0,647 |
| 13 h à 14 h, hors Haute-Savoie, 35 postes, données provisoires | 0,066 | 0,374 | 0,147 |

Les 1 072 cumuls du matin proviennent de 240 postes sur 18 départements à moins de 170 km d’une antenne suisse participante. Les données horaires sont provisoires (RR1, QRR1 égal à 9). Pour l’après-midi, les dix mesures de six minutes par poste proviennent de [LiveStation](https://meteo.kstl.fr/fr/legal). Cette méthode de sommation a redonné les mêmes valeurs que le cumul horaire officiel sur 288 comparaisons matinales.

Sur 776 heures sèches, au seuil radar de 0,1 mm sur une heure, OPERA donne 209 fausses alertes, le croisement 142 et RZC 69. Sur les 296 cumuls positifs, les trois méthodes manquent respectivement 25, 43 et 106 cas. À 170 km ou plus des antennes, sur 123 cumuls positifs hors Haute-Savoie, RZC en manque 121 et OPERA 47.

Le croisement a aidé sur certains cumuls positifs. Le gain varie selon l’échantillon. OPERA offre une référence commune à l’échelle de la France et peut surestimer les faibles pluies. Ces essais sur une seule journée ne permettent pas d’établir quelle source est la plus précise en toute saison. L’indice de qualité à zéro est fréquent et ne vaut pas absence d’écho.

## Couverture et continuité

- **Grille.** Sur 17 paires OPERA, les 28 288 000 cellules communes aux deux formats fournissent les mêmes codes de réflectivité. Les deux fichiers correspondent à la même observation. Le service a également restitué les deux formats sur le dernier horaire disponible et sur un horaire sorti de la boucle, avec 1 664 000 cellules identiques dans chaque paire.
- **Lacunes.** Sur 83 images du 20 décembre et 549 173 centres de cellules dans le contour métropolitain, 335 absences sur 45 581 359 se situent toutes en Corse. Ce comptage porte sur le code de donnée absente. Il ne repère pas un éventuel faux zéro du fournisseur. En masquant 230 087 valeurs connues à moins de 15 km des lacunes, la médiane des huit voisins produit une erreur absolue moyenne de 0,71 mm/h. Les lacunes restent signalées.
- **Cohérence.** Rejeu des quatre observations du 20 décembre de 13 h 25 à 13 h 40 dans Chromium mobile sur les ressources extraites de l’APK signé. Les 112 lectures concordent avec un décodage indépendant du produit national. Les 320 421 pixels contrôlés à chaque horaire dans la zone commune sont identiques entre les trois vues à cadrage égal. Près de Reignier, à 46,14° N et 6,22° E, le relevé de 13 h 35 donne 0,39 mm/h sur les trois cartes. Les 28 lectures supplémentaires sans WebGL, avec le format national et MétéoSuisse indisponible, concordent également.
- **Lecture.** Panne des deux formats OPERA de 13 h 30, téléchargement lent, nouvel essai lent et sélection manuelle d’un relevé en attente. Les quatre scénarios passent. La lecture saute de 13 h 25 à 13 h 35 sans créer de relevé fictif. La réponse tardive retrouve sa place sans retour en arrière. L’heure choisie en pause est respectée à réception.
- **Europe.** Tests de perte d’une tuile, de repli sur la résolution de 256 pixels à la même heure, de phase indéterminée, de blocage réseau et d’épuisement du budget de requêtes. Les essais utilisent des tuiles contrôlées. Les mosaïques externes, stations, tuiles de relief et modèles sont partiellement simulés dans le rejeu mobile.
- **Neige.** Sur 31 pas de 30 secondes, aucune inversion de couleur sur les pixels testés dont le diagnostic reste stable entre deux mesures. Treize scénarios graphiques supplémentaires sur relief synthétique. Le test porte sur le rendu et ne valide pas la limite pluie-neige au sol.

## Distribution

341 tests Node réussis. Construction Android et analyse statique sans erreur, sept avertissements. Vérification du certificat de mise à jour, des 246 fichiers embarqués, de l’identité des fichiers téléchargés sur GitHub et depuis le service de mise à jour, et de la reprise à 9 000 000 octets. Essais mobiles en émulation, sans installation sur un téléphone physique.

# Météo74 0.9.3

20 décembre 2026. APK Android `fr.meteo74.android`, version 37, 9 605 211 octets. SHA-256 `45ad573a17e7e6010d29d4c578562479e1d935ddb534bd430c5183d5e889103d`.

## Raccord des précipitations et animation de la neige

La séquence du 20 décembre de 13 h 25 à 13 h 40, heure de Paris, a été rejouée avec les quatre couples d’observations RZC et OPERA. Le test utilise les fichiers extraits des deux APK signés, une vue France centrée sur 46,35° N et 4,07° E au zoom 5,4 et une opacité de 100 %. La relecture de 13 h 33 se situe à 60 % de l’intervalle entre deux mesures. Le navigateur mobile simulé utilise les enregistrements radar, des tuiles de relief et de carte et des réponses de modèles mises en cache. Les stations en direct n’ont pas été injectées.

- **Coupure au centre de la France.** Sur 1 948 traversées du bord ouest et de l’arc de couverture RZC, avec deux points situés à 20 m de chaque côté, 670 présentaient au moins 0,10 mm/h selon OPERA des deux côtés. Le côté suisse passait à zéro dans les 670 cas en version 0.9.2. Il ne le fait plus dans les essais de la version 0.9.3. À 13 h 30 près de 46,57407° N et 2,93579° E, le passage de 2,64 à 0 mm/h devient un passage de 2,64 à 2,68 mm/h. Le contrôle indépendant de 1 642 807 pixels et de 5 952 traversées des deux seuils de pondération ne relève aucun écart de calcul.
- **Bleus.** Sur les pixels bleus comparables de 13 h 33, l’indice moyen de luminosité passe de 121 à 106 sur 255. Les seuils de la légende et les opacités sont conservés.
- **Neige.** Sur 31 pas de 30 secondes, 87 occurrences de violet virant au bleu entre deux diagnostics stables ont été relevées avec la version précédente et aucune avec le nouveau rendu. Les 13 scénarios WebGL sur relief synthétique passent, y compris le déplacement d’un écho étroit sur un versant sec aux deux échéances. Les 40 016 échantillons de la palette animée correspondent au rendu de référence, y compris les très faibles intensités et les hachures.

Ces essais vérifient la continuité et la couleur. Ils ne mesurent ni la quantité de précipitations au sol, ni l’altitude réelle de la limite pluie-neige. L’animation avec neige demande davantage de calcul graphique. Le test logiciel de rendu dense sur 650 × 650 pixels passe de 3,79 à 9,44 ms par image sur SwiftShader. Aucune mesure sur téléphone physique.

## Contrôles de distribution

323 tests Node réussis. Dix scénarios supplémentaires en émulation mobile sur les ressources de la version signée, dont actualisation, changement de zone, indisponibilité des nuages, petit écran et comparaison des trois zooms. Construction et analyse Android sans erreur, sept avertissements existants. Les 246 ressources embarquées sont identiques aux sources. Certificat identique à la version 36. Fichier téléchargé depuis GitHub et depuis le service intégré vérifié octet par octet. La reprise à 9 000 000 octets a fourni les 605 211 octets attendus en HTTP 206.

# Météo74 0.9.2

20 décembre 2026. APK Android `fr.meteo74.android`, version 36, 9 602 975 octets. SHA-256 `e3a629168b1650b798ad739e372882373749ebdd70ff2b84e7e9dcb21bf35df6`.

## Comparer les trois vues

La version 0.9.1 interrogeait le centre du pixel dessiné. Son emplacement pouvait varier de plusieurs kilomètres en dézoomant. Le contour du département servait également de limite au croisement et la mosaïque européenne imposait un pas de dix minutes.

Avec les fichiers extraits de la version signée, 1 395 points ont été évalués dans les trois vues à 12 horaires du 20 décembre, avec des cadrages différents. Les 50 220 lectures concordent avec un second calcul à partir des grilles. Aucune différence de valeur, source ou pastille sur les 16 740 comparaisons. La pondération OPERA modifie 2 050 valeurs. Huit horaires nocturnes ont été rejoués sans mosaïque RainViewer. À 9 h 15 en France, les observations régionales de 9 h 15 restent utilisées entre les mosaïques de 9 h 10 et 9 h 20.

À cadrage identique, les couleurs des 5 580 triplets de pixels testés sont identiques. Avec les trois cadrages d’ensemble, 10 151 triplets de pixels diffèrent. À cette échelle, leur centre ne correspond pas au même point du territoire. Seuls le repère au toucher et sa fiche visent exactement les coordonnées demandées. À 45,90° N et 6,84° E à 9 h 10, les trois cartes aux zooms 4, 8 et 11 indiquent 0,35 mm/h. Avant correction, l’application indiquait 0,23, 0,34 ou 0,35 selon le zoom.

## Contrôle au sol

[Relevés horaires Météo-France](https://www.data.gouv.fr/datasets/donnees-climatologiques-de-base-horaires) de 30 pluviomètres du 74 disponibles pour cinq heures consécutives du 20 décembre 2026, de 1 h à 6 h en France. Pour chaque heure, la somme des douze intensités estimées au point de mesure, divisée par douze, est comparée à RR1. Le calcul à coordonnées exactes a été vérifié sur 1 800 couples de relevés [RZC](https://opendatadocs.meteoswiss.ch/d-radar-data/d1-precipitation-radar-products) et [OPERA](https://www.eumetnet.eu/wp-content/uploads/2024/06/OPERA_Max-Reflectivity_Product-Sheet_Ed-2.0.pdf). Les coefficients de pondération ont été conservés.

| Écart sur les cumuls horaires en mm | MétéoSuisse | OPERA | Croisement |
| --- | ---: | ---: | ---: |
| Erreur absolue moyenne sur les 150 cumuls | 0,472 | 0,481 | 0,469 |
| Biais moyen | −0,357 | −0,149 | −0,355 |
| Erreur absolue moyenne sur les 73 cumuls d’au moins 1 mm | 0,855 | 0,770 | 0,848 |

Le croisement sous-estime d’environ 33 % le cumul total de cet épisode. L’amélioration moyenne par rapport à MétéoSuisse est faible, et OPERA seul est plus proche des pluviomètres pour les cumuls d’au moins 1 mm. Les relevés sont provisoires et les deux produits radar peuvent partager des observations. Cet épisode ne permet pas de généraliser un gain de précision ni de définir une correction proportionnelle.

## Essais et distribution

- 319 tests Node réussis. Compilation et analyse Android sans erreur, sept avertissements existants. Signature compatible avec la version 35. Les 246 ressources embarquées sont identiques aux sources.
- 22 scénarios et 100 lectures sur Chromium en émulation mobile avec archives et pannes simulées. Essai complémentaire de maintien de la fiche du point entre les trois cartes sans nouveau toucher. Après rétablissement du second radar, une actualisation rétablit le croisement. Pas d’essai sur téléphone physique.
- Deux boucles à vitesse quadruple avec nuages après un zoom. Dans le test isolé, 95 % des intervalles entre images n’ont pas dépassé 17 ms, avec un maximum de 33 ms. Une exécution en parallèle d’autres navigateurs a montré un arrêt de 917 ms. Ces mesures dépendent de la charge de la machine.
- Vérification du service en ligne sur une observation commune. Les 1 664 000 cellules de l’ancien fichier France concordent avec la nouvelle grille, ainsi que les deux bandes de la découpe départementale. Sur le TIFF de 8 h 30 UTC, les 1 872 000 cellules de la nouvelle grille ont aussi été contrôlées directement sur les deux canaux.
- Téléchargement complet identique depuis GitHub et le service intégré. Reprise à 9 000 000 octets en HTTP 206 avec les 602 975 octets attendus.

# Météo74 0.9.1

20 décembre 2026. APK Android `fr.meteo74.android`, version 35, 9 600 239 octets. SHA-256 `8db8c56b95e5fff580d4eb2306bf21dcd029afb9b027578fb5f317db24f74f9c`.

## Reprise après un zoom

La carte du radar prépare les tuiles vectorielles sur un canevas 2D qui privilégie le processeur. Cela laisse davantage de temps au moteur graphique pour animer les nuages et les précipitations. Les données, les symboles géographiques et le calcul des nuages de la 0.9.0 sont conservés.

Le test rejoue les ressources extraites des deux APK dans Chromium avec WebGL logiciel SwiftShader, sur une fenêtre de 393 × 844 pixels. Il met la lecture en pause dans les Alpes, passe du zoom 10 au zoom 11 puis revient au zoom 10, déplace le curseur et redémarre la lecture à 4×. Un passage satellite manque et les données de nuages ont vingt minutes de retard. La mesure commence à la reprise et dure environ dix secondes.

| Version | Retours en début de boucle | Plus long intervalle entre deux affichages |
| --- | ---: | ---: |
| 0.9.0 | 0 | 6 750 ms |
| 0.9.1, essai 1 | 2 | 17 ms |
| 0.9.1, essai 2 | 2 | 33 ms |

Ces mesures caractérisent le scénario reproduit sur ce moteur de test. Elles ne garantissent pas la cadence sur un téléphone physique.

- 313 tests Node réussis. Analyse Android avec 0 erreur et 7 avertissements préexistants. Alignement et certificat vérifiés, 246 ressources embarquées identiques aux sources.
- Les contrôles de jour sur 320, 393 et 740 pixels et de nuit sur 393 pixels retrouvent la projection au dernier relevé. L’opacité maximale des nuages est de 74,9 % sur les quatre écrans testés.
- Même fichier par GitHub et depuis le service de mise à jour. La reprise à 9 000 000 octets a fourni 600 239 octets avec le statut HTTP 206.

# Météo74 0.9.0

20 décembre 2026. APK Android `fr.meteo74.android`, version 34, 9 600 003 octets. SHA-256 `d58349684a3118043df9091d67dfa0a5ee83b9d57c5647fca5fd8c376280e826`.

## Nuages sur le fond de carte

Le mode **Épaisseur des nuages** superpose un champ de densité au relief, aux routes et aux lacs. La pluie, la neige et les villes restent au-dessus. Les observations satellite servent au calcul de la couche. Les photographies restent disponibles sur sélection explicite. La mise à jour fait passer l’ancienne préférence GeoColour au mode cartographique.

| Vérification sur les fichiers extraits de l’APK | Résultat |
| --- | --- |
| 13 observations de jour et 10 de nuit du 20 décembre, grille alpine de 640 × 640 | Sur les 1 472 583 pixels identifiés comme dégagés par le masque, aucun pixel de nuage ajouté |
| Ciel dégagé, option d’assombrissement désactivée | Sur les trois écrans, au moins 99,96 % des 51 471 pixels échantillonnés sont identiques au fond initial |
| Cœur gris le plus dense | Opacité de 58,4 % au réglage par défaut et de 74,9 % au réglage maximal |
| Zoom et transition entre observation et projection | Dernière mesure atteinte à 12 h 10 de jour et 4 h 40 de nuit, heure de Paris, sans disparition de la couche sur les séquences observées |
| Panne des catalogues puis des images | Six réouvertures sur trois formats d’écran retrouvent les observations locales et la projection à 10 minutes |
| Démarrage sans historique et sans catalogue, masque ou mesure MTG | Le radar lit ses 25 relevés et indique « Radar seul » |

Le contrôle couvre le rendu du masque. Il ne permet pas de confirmer l’état du ciel au sol. En montagne, neige et nuages peuvent encore être confondus. L’épaisseur de nuit est plus incertaine.

### Projection sur des observations masquées

Le calcul utilise les trois derniers champs connus, puis compare les opacités projetées à celles produites par les observations suivantes mises de côté. Le témoin conserve la dernière observation immobile. Les séries se recoupent, sur une seule journée. Cette mesure évalue la ressemblance du rendu au fil du temps.

| Séquence | Échéance | Comparaisons | Écart absolu moyen sur 255 avec image fixe | Avec projection |
| --- | ---: | ---: | ---: | ---: |
| Jour | 10 min | 10 | 22,92 | 18,87 |
| Jour | 20 min | 9 | 30,99 | 26,26 |
| Nuit | 10 min | 7 | 33,89 | 29,64 |
| Nuit | 20 min | 6 | 41,41 | 36,52 |

### Application et publication

- 312 tests Node réussis. Analyse Android avec 0 erreur et 7 avertissements préexistants. Alignement et signature vérifiés. Même certificat que la 0.8.9 et 246 ressources embarquées identiques aux sources.
- Téléchargements identiques sur GitHub et via le service de mise à jour. La reprise à 9 000 000 octets a fourni les 600 003 octets restants avec le statut HTTP 206.
- Essais Chromium sur 320, 393 et 740 pixels avec des archives MétéoSuisse et EUMETSAT et des pannes simulées. Aucun essai sur téléphone physique.
- En lecture normale à 4× dans Chromium avec WebGL logiciel SwiftShader, deux boucles en 12,7 secondes et un écart maximal de 84 ms entre deux rafraîchissements. À la reprise après une pause et deux zooms successifs, le même moteur peut se bloquer plusieurs secondes. Le problème se reproduit aussi avec les nuages désactivés.

# Météo74 0.8.9

20 décembre 2026. APK Android `fr.meteo74.android`, version 33, 9 596 030 octets. SHA-256 `220b346e6e0dede8fc69911eb0a7c47968fad6f0bed39ebd5619ba70bacd39cb`.

## Radar et retard satellite

La lecture conserve toutes les mesures radar. Les périodes observées, les transitions entre observations et les projections portent des indications distinctes. La projection utilise deux ou trois passages réels du même canal et du même cadrage. Chaque image projetée est calculée directement à partir de la dernière observation. La projection s’arrête après 60 minutes ou si le mouvement ne peut pas être estimé.

### Comparaison avec les images masquées

Le test utilise des séries GeoColour archivées d’EUMETSAT sur le secteur alpin centré sur la Haute-Savoie, au format 640 × 640. Les séquences du 20 décembre comprennent 13 passages de jour et 10 de nuit. Les 10 passages de jour du 13 décembre servent de contrôle sur une autre journée. Pour chaque triplet successif, le calcul ignore les images suivantes. On compare ensuite chaque estimation à la vraie image correspondante. Le témoin conserve la dernière observation immobile.

| Échéance | Comparaisons | Erreur de l’image fixe | Erreur de la projection | Baisse de l’erreur moyenne |
| --- | ---: | ---: | ---: | ---: |
| 10 min | 24 | 12,45 | 10,16 | 18,4 % |
| 20 min | 21 | 16,07 | 13,77 | 14,3 % |
| 30 min | 18 | 18,00 | 16,05 | 10,8 % |
| 60 min | 9 | 22,05 | 20,34 | 7,7 % |

L’erreur mesure l’écart absolu moyen sur les trois canaux de couleur de 0 à 255, sur tout le cadrage. Les échantillons successifs se recoupent. Ces résultats décrivent la ressemblance visuelle sur ces séries. Ils ne mesurent ni la couverture réelle au-dessus d’une commune ni l’exactitude des pluies. Sur la seule série du 13 décembre, le gain tombe à 0,4 % à une heure et l’une des deux projections à cette échéance est moins bonne que le témoin. Les apparitions et dissipations de nuages ne sont pas modélisées.

### Essais de lecture

- Images réelles rejouées dans Chromium depuis les fichiers extraits de l’APK. Les 13 observations GeoColour décodées par le lecteur correspondent à leurs références sur 5 324 800 pixels. Les 12 raccords conservent leurs extrémités.
- Relecture de 25 composites MétéoSuisse et de la série Meteosat du 20 décembre. La dernière image satellite à 12 h devient « Projection +10 min » à 12 h 10, heure de Paris. La carte atteint le dernier radar avant le retour au début. Aucune disparition des nuages sur les 259 rafraîchissements échantillonnés pendant la fin de boucle.
- Essais de retard, pause, zoom et changement de produit sur des formats mobiles de 320, 393 et 740 pixels. Sans historique exploitable, la lecture radar continue seule. Les essais utilisent Chromium avec données archivées ou simulées. Aucun essai sur téléphone physique.
- Neuf réouvertures avec panne simulée. Catalogue indisponible, images refusées et catalogue plus récent sans accès aux nouveaux fichiers sur trois écrans. Les trois photos enregistrées et la projection à 20 minutes correspondent à celles obtenues en ligne. Un autre cadrage éloigné et un autre canal ne reprennent pas ces photos.
- 303 tests Node réussis. Analyse Android avec 0 erreur et 7 avertissements. Alignement, signature et compatibilité du certificat avec la 0.8.7 vérifiés. Les 245 ressources embarquées correspondent aux sources.
- L’APK téléchargé via GitHub et celui du service de mise à jour sont identiques. Une reprise à 9 000 000 octets a fourni les 596 030 octets restants avec le statut HTTP 206.

# Météo74 0.8.7

20 décembre 2026. APK Android `fr.meteo74.android`, version 31, 9 588 073 octets. SHA-256 `8de4b815797811e8a0d95d2dd4acd8bc2265b85a213e1cab0a1e0472af91cb35`.

## Lisibilité des nuages sur le radar

Les deux versions affichent le même secteur de Haute-Savoie à 393 × 844 pixels dans Chromium, avec les images Meteosat et MétéoSuisse archivées du 20 décembre, le fond OpenStreetMap et le relief Mapzen. L’opacité reste à 78 % pour les nuages et à 75 % pour les précipitations.

L’écart ci-dessous est la différence de luminosité médiane sur une échelle de 0 à 255 entre les zones nuageuses et dégagées. Le calcul exclut les textes, les commandes, les bords, les précipitations et les zones intermédiaires. Il décrit ces deux scènes. La luminosité d’un écran physique peut modifier le rendu perçu.

| Heure de Paris | Thème | 0.8.6 | 0.8.7 |
| --- | --- | ---: | ---: |
| 9 h 30 | Clair | 25,4 | 54,8 |
| 9 h 45 | Clair | 29,0 | 57,2 |
| 9 h 30 | Sombre | 56,2 | 71,2 |
| 9 h 45 | Sombre | 59,3 | 73,0 |

- Trois largeurs de 320, 393 et 740 pixels vérifiées sur les fichiers extraits de l’APK. Le radar retrouve son fond habituel dès que les nuages disparaissent. Sur le plus petit écran, Saint-Gervais-les-Bains tient au-dessus de l’heure satellite.
- Lecture avec et sans WebGL, trois sources radar, neige, retard satellite, pause et modification séparée des opacités contrôlés dans Chromium. Aucun essai sur téléphone physique.
- 288 tests Node réussis. Analyse Android avec 0 erreur et 7 avertissements. Alignement et signature vérifiés. Même certificat que la version 0.8.6 et 244 ressources embarquées identiques aux sources.
- APK identiques sur GitHub et dans le service de mise à jour. La reprise à 9 000 000 octets a fourni les 588 073 octets restants avec le statut HTTP 206.

# Météo74 0.8.6

20 décembre 2026. APK Android `fr.meteo74.android`, version 30, 9 587 741 octets. SHA-256 `2497d5ba149cc216cc7cda43ea4ebd58f86b425e183428b66651d0e4671ef8ac`.

## Couverture nuageuse et radar

Neuf couples de scènes EUMETView réelles ont été rejoués dans Chromium depuis les fichiers extraits de l’APK. Le masque CLM et le canal IR108 couvrent la Haute-Savoie et ses environs de 9 h 30 à 11 h 30 à Paris, le 20 décembre 2026. Le test utilise un rectangle Mercator de 240 × 206 pixels, le traitement dans un worker et WebGL via SwiftShader.

- Les neuf scènes ont été livrées en désordre. Chaque paire consécutive a produit un unique champ de déplacement identique à celui du chargement complet. Aucun raccord n’a traversé une image manquante. Les huit transitions ont rejoint l’observation suivante sans écart d’opacité.
- Sur la couche satellite seule, l’intervalle médian entre 95 rafraîchissements a été de 16,7 ms. Le 95ᵉ percentile a été de 16,8 ms. Les résultats décrivent la machine d’essai, avec les réponses réseau archivées.
- En simulation mobile à 320, 393 et 740 pixels de large, la carte, le curseur et la valeur en mm/h restent stables à l’activation des nuages. L’opacité du radar se règle indépendamment. Les trois vues, les deux thèmes, la neige probable et la lecture sans WebGL ont été contrôlés.
- Les pannes du masque et de l’infrarouge ont été simulées séparément. La première laisse le radar fonctionner seul. La seconde conserve la couverture sans la texture infrarouge. À 30 minutes de décalage, le dernier satellite est encore visible et daté. À 35 et 45 minutes il est masqué. Il revient en reculant sur la chronologie.
- Aucun appel satellite à la première ouverture tant que Nuages est désactivé. À cadrage et heures fixes, le passage entre les trois sources radar réutilise les scènes déjà chargées.

## Contrôles de livraison

- 288 tests Node réussis. Compilation et analyse Android en mode release réussies, 0 erreur et 7 avertissements.
- Signature et alignement vérifiés, même certificat que la version 0.8.5, 244 ressources embarquées identiques aux sources.
- Téléchargements GitHub et service de mise à jour identiques à l’APK signé. La reprise à 9 000 000 octets a fourni les 587 741 octets restants avec le statut HTTP 206.
- Les contrôles visuels et de fluidité ont été réalisés dans Chromium. L’installation et les performances sur un téléphone Android physique restent à confirmer.

# Météo74 0.8.5

20 décembre 2026. APK Android `fr.meteo74.android`, version 29, 9 578 310 octets. SHA-256 `1062b3173ee769e4c9ebe27b1c1f984302b5da75b60f9841bec72795b7ae9798`.

## Continuité du radar

Les deux APK ont été comparés sur les mêmes neuf images RZC du 20 décembre de 9 h à 9 h 40 à Paris. Essai à vitesse normale dans Chromium mobile, écran de 393 × 844, avec rendu WebGL par SwiftShader. Les données réseau sont rejouées localement. Les temps dépendent de la machine d’essai.

| Mesure sur une boucle | 0.8.4 | 0.8.5 |
| --- | ---: | ---: |
| Immobilisations programmées entre les relevés | 7 de 150 ms observées | 0 |
| Durée médiane d’un pas de cinq minutes | 817 ms | 817 ms |
| Positions distinctes du curseur | 9 | 394 |
| Horaires affichés | 9 | 41 |
| Maintien de la dernière image | 1 667 ms | 633 ms |
| Première image visible | 0,46 s | 0,48 s |
| Départ de la lecture | 1,65 s | 2,06 s |

- Les huit raccords ont utilisé les champs de déplacement issus du calcul en arrière-plan. Un appui avant le milieu du raccord 9 h 10 – 9 h 15 a figé l’image de 9 h 10. Un toucher après le milieu a figé celle de 9 h 15 et consulté les données de 9 h 15. Une lacune et le retour au début de la boucle ne génèrent aucun horaire intermédiaire.
- Les essais comprennent une série de 25 images à vitesse 4× sur réseau simulé irrégulier et les trois vues sans WebGL. Précharger les images peut décaler le départ. Une connexion qui ne suit pas le rythme de lecture peut toujours occasionner une attente.
- Les tests automatisés contrôlent le décalage du catalogue, le complément OPERA tardif, le maintien des images lorsqu’un remplacement arrive et le rétablissement après échec.

## Vérification des images

- Vingt-neuf observations suisses ont été rejouées à deux zooms, y compris avec des arrivées dans le désordre. Les 12 180 000 pixels mesurés et les 24 244 valeurs consultées correspondent aux observations affichées en 0.8.4. Les 50 paires consécutives donnent les pixels d’origine à leurs deux extrémités. Contrôle distinct sur une cellule synthétique en déplacement et après perte du contexte WebGL.
- Sur 17 instants près de Saint-Gervais évalués aux zooms 9 et 10, une observation a été retirée avant d’estimer l’image intermédiaire à partir des deux observations voisines. L’écart absolu moyen sur les canaux RGBA prémultipliés passe de 11,31 pour le fondu à 9,56 avec déplacement, soit une réduction de 15,52 % sur cet échantillon de 34 comparaisons. Une partie de ces images a servi au réglage du mouvement. Ce test porte sur l’apparence de l’animation et ne mesure aucune amélioration de la précision météo au sol.

## Contrôles de la version Android

- Les 274 tests Node passent, ainsi que la compilation, la vérification d’alignement et la vérification de signature. Certificat identique à la 0.8.4 et 241 fichiers embarqués identiques aux sources. Android Lint signale zéro erreur et les sept avertissements existants.
- Contrôles d’interface sous Chromium mobile en 320 × 640, 393 × 844 et 740 × 950. L’application n’a pas été installée sur un appareil Android physique.
- Le service de mise à jour renvoie le manifeste 0.8.5. Le téléchargement de 9 578 310 octets et la reprise depuis l’octet 9 000 000 avec 578 310 octets reçus correspondent au fichier signé publié sur GitHub.

# Météo74 0.8.4

20 décembre 2026. APK Android `fr.meteo74.android`, version 28, 9 572 184 octets. SHA-256 `ed8fe7dfd7515580a2d5052697d27d35b5e3e6e35a5e68268eff578cc54fa75f`.

## Comparer les sources et le rendu

Extraits de précipitations à 45,86484° N et 6,72404° E près de Saint-Gervais. Le tableau donne les intensités au point central en mm/h et le nombre de nuances sur une image de 55 × 61 pixels au zoom 9. L’option de croisement est active dans les deux rendus.

| Heure de Paris | RZC | OPERA | Indice OPERA interpolé | Valeur affichée | Aplats | Fondu |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 h 30 | 1,03 | 0,89 | 1,000 | 1,00 | 2 | 122 |
| 3 h 00 | 1,25 | 1,39 | 0,303 | 1,26 | 2 | 212 |

- À 1 h 30, 2 524 pixels se prêtent au croisement. Pour les 798 pixels de qualité OPERA nulle ou absente et les 33 présentant une divergence marquée, la valeur suisse reste inchangée. À 3 h, le faible indice OPERA au centre limite son influence.
- Les fichiers Web extraits de l’APK ont servi à reproduire 466 rendus, soit 1 563 430 lectures de pixels, répétitions comprises. Les comparaisons portent sur le rendu principal et celui de secours, les trois sources, la neige, le retour aux paliers et les pannes simulées. Les 124 comparaisons en configuration historique correspondent à la 0.8.3. Dans la fenêtre frontalière, les 1 390 pixels extérieurs au département conservent leur source d’origine.
- Sur le service en ligne, les 14 336 codes de réflectivité reçus pour le 74 correspondent au même rectangle du produit national à la même heure. L’indice de qualité occupe une seconde bande. Les deux produits sont issus du même fichier OPERA. La mosaïque européenne ne participe pas à la pondération.
- Ces contrôles vérifient la cohérence des cartes et des chiffres. Ils ne mesurent pas l’erreur par rapport aux précipitations au sol. L’effet du croisement doit être évalué sur des épisodes plus nombreux avec des pluviomètres et des durées de cumul alignées.

## Contrôles de la version Android

- Les 263 tests Node passent. La compilation de production, la vérification de signature et le contrôle de l’alignement réussissent. Certificat identique à la 0.8.3, code de version supérieur et 239 fichiers embarqués identiques aux sources. Android Lint signale zéro erreur et les sept avertissements existants.
- Essais Chromium mobile en 320 × 640, 393 × 844 et 740 × 950 sur les fichiers extraits. Les contrôles portent sur le défilement tactile du détail, les bords de carte, le cadrage en pause, la rotation, les réglages indépendants et les pannes de chaque source. Pas d’installation sur un appareil Android physique.
- Le service de mise à jour renvoie le manifeste 0.8.4. Le téléchargement de 9 572 184 octets et la reprise depuis l’octet 9 000 000 avec 572 184 octets reçus correspondent au fichier signé publié sur GitHub.

# Météo74 0.8.3

20 décembre 2026. APK Android `fr.meteo74.android`, version 27, 9 568 956 octets. SHA-256 `e9b463c47a88a237a80f128e811ff93d3124a070682128720b7edbc3335ef37c`.

## Radar et précipitations

- Au point 45,86484° N et 6,72404° E, près de Saint-Gervais, le 20 décembre à 9 h 10, heure de Paris, les données RZC, OPERA et RainViewer donnaient respectivement 0,02, 0,24 et 0,40 mm/h après interpolation. Les anciennes infobulles France et Europe donnaient 0,19 et 0,42 mm/h. Avec la référence commune, on lit désormais 0,02 mm/h sur les trois vues. Les valeurs d’origine restent accessibles. Le point est défini au centre d’un pixel au zoom 9. Un décalage d’un pixel ou un autre zoom peut modifier l’arrondi.
- Relecture de deux horaires, 9 h 10 et 9 h 40, sur un rectangle de 55 × 61 pixels dans le 74. Données réelles MétéoSuisse HDF5, OPERA et RainViewer. Chacune des 3 355 positions a été inspectée sur chaque image, avec et sans neige, dans le worker et dans le moteur de secours. Les 322 080 interrogations de la série principale correspondent à la couleur affichée. Les trois vues sont identiques en mode commun. En l’absence d’URL locale et en cas de réponse HTTP 503 du radar suisse, les données d’origine prennent le relais.
- La carte des cumuls a été vérifiée séparément avec un fichier CPC du 20 décembre à 10 h 40. Sur le département, 1 781 mailles présentent un cumul positif et 18 381 un cumul nul. Le zéro et l’absence de mesure restent distincts au toucher.

## Neige probable

- Les 131 points demandés pour le 74 ont renvoyé une limite pluie-neige et une température humide pour les deux modèles ICON. Près de Chamonix à 10 h, sur un terrain estimé à 1 064 m, les quatre sommets de la maille du modèle suisse donnent par interpolation 1 939 m. Le point ajouté dans la vallée ramène la limite estimée à 1 047 m. Le modèle ponctuel donne 1 030 m. Cet essai compare des estimations et ne constitue pas un relevé de flocons.
- Sur les 2 140 pixels avec écho dans la vue commune à 9 h 10, le calcul donne 506 pixels de pluie probable, 968 de transition et 666 de neige probable. La classification reste à confronter à des observations simultanées en vallée et en altitude.
- Essais distincts avec CH1 indisponible, panne complète de la prévision et observations de station simulées. Vérification du repli ICON-EU et du maintien de l’intensité quand le type est inconnu. Une température contradictoire valide rend la phase incertaine. Les relevés périmés, futurs et indicatifs ne changent pas le rendu.

## Contrôles de la version Android

- Les 243 tests Node passent. La compilation de production et le contrôle de signature passent. Certificat identique à la 0.8.2, code de version supérieur et 239 fichiers embarqués identiques aux sources. Android Lint signale zéro erreur et les sept avertissements existants.
- Tests Chromium sur les fichiers extraits de l’APK en 320 × 640, 393 × 844 et 740 × 950. Contrôle du cadrage et de l’heure en pause, de l’animation, du réglage commun, des teintes, de la rotation et des infobulles près des bords. L’installation et les performances sur un téléphone physique restent à vérifier.
- Le service de mise à jour renvoie le manifeste 0.8.3. Téléchargement complet de 9 568 956 octets puis reprise depuis l’octet 9 000 000, avec 568 956 octets renvoyés. Les deux contrôles concordent avec l’APK signé et son fichier publié sur GitHub.

# Météo74 0.8.2

20 décembre 2026. APK Android `fr.meteo74.android`, version 26, 9 560 265 octets. SHA-256 `bbbdefaf6bf58bc21799132214cbc4ec5acd6d53c02d5475e08bc1accd431f73`.

## Températures du 20 décembre, heure de Paris

- À 10 h 12, l’ancien service fournissait 61 températures dans le 74. Deux thermomètres participatifs ont signalé 16,2 °C près d’Arenthon et 21,9 °C près de Poisy. Le nouveau contrôle de cohérence les écarte lors du rejeu. Les autres variables de ces capteurs restent disponibles.
- À 10 h 18, le nouveau service fournissait 83 températures récentes dont 59 dans le 74 et 24 à proximité. Les sources étaient Météo-France via LiveStation (41), CREA Mont-Blanc (16), FFVL (11), MétéoSuisse (9) et Sensor.Community (6). Parmi ces 83, 66 provenaient des réseaux de référence. Les liens externes ne figurent pas dans ces décomptes.
- Au point de Reignier-Ésery (46,1333 N, 6,2667 E, 484 m), le modèle ponctuel de 10 h 15 donnait 5,5 °C. La correction obtenue à 10 h 18 donnait 3,6 °C avec le relevé de Contamine-sur-Arve de 10 h 12 (3,0 °C à 452 m) et les écarts régionaux. Cette valeur reste une estimation.
- À 10 h 23, le flux Sensor.Community était temporairement indisponible. Les 77 températures des autres réseaux restaient disponibles et le réseau manquant était signalé.

## Comparaison spatiale

Le script `node release/check-temperatures.cjs instantane.json` accepte une réponse du service en mode live. Il retire successivement chaque thermomètre de référence Météo-France et les sources secondaires dans les 800 m, y compris leurs écarts au modèle. Il compare le modèle à l’altitude et à l’heure de la mesure et le calcul de l’application avec les stations restantes. Les données sont limitées à une fenêtre de 20 minutes.

| Échantillon | Sites | Erreur absolue moyenne du modèle | Après correction | Amélioration | Dégradation | Inchangé |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 h 18 | 31 | 1,61 °C | 1,08 °C | 20 | 9 | 2 |
| 10 h 23 | 26 | 1,48 °C | 1,08 °C | 14 | 8 | 4 |

Ces deux contrôles portent sur la même matinée et partagent une partie de leurs données. Ils ne permettent pas d’estimer la précision sur une saison. Une première comparaison exploratoire à 10 h 15 avec la valeur du modèle au quart d’heure, avant alignement sur la minute de la station, donnait 1,66 et 1,10 °C sur 31 sites.

## Vérifications techniques

- Les 221 tests Node, le contrôle Deno de la fonction d’observations et la compilation de production passent. Android Lint signale zéro erreur et les sept avertissements existants.
- La signature correspond à la 0.8.1. Les 238 fichiers embarqués sont identiques aux sources. La mise à jour renvoie le même fichier que GitHub. La reprise HTTP à partir de l’octet 9 000 000 renvoie bien les 560 265 derniers octets.
- Les fichiers extraits de l’APK ont été testés sous Chromium à 320, 393 et 740 px. Les parcours couverts incluent l’accueil, la justification du calcul, les filtres du répertoire, les 60 liens, le marqueur de station, les températures en station de ski, le retour des webcams, la mise à jour vers 0 °C et la coupure réseau. Les scénarios réutilisent des réponses enregistrées et des cas simulés.
- Aucune installation sur téléphone physique ni requête authentifiée Infoclimat. L’import Infoclimat reste désactivé. Les pages ROMMA sont accessibles via des liens, sans import.

# Météo74 0.8.1

20 décembre 2026. APK Android `fr.meteo74.android`, version 25, 9 544 403 octets. SHA-256 `c1e66b072444be473c2b715fc000c14c65c0a30935ac02ca98849ab8f193eba9`.

- Compilation Android de production et vérification de la signature réussies. Le certificat correspond à celui de la version 0.8.0. Les 232 fichiers embarqués correspondent aux sources.
- Les 187 tests Node passent. Android Lint indique zéro erreur et sept avertissements existants concernant deux versions de bibliothèques, quatre libellés de mise à jour et l’activation de JavaScript dans la vue Android.
- Avec les fichiers extraits de l’APK sous Chromium à 320, 393 et 740 px, les favoris existants sont conservés. Le réordonnancement, le choix des grandes cartes et la station principale persistent au rechargement. Le retour depuis les prévisions ou le radar restaure le défilement dans les deux axes. Le retour depuis les webcams restaure les pistes filtrées ou la prévision à cinq jours.
- Les scénarios de rafraîchissement simulés vérifient une mesure de 0 cm, un changement de compteur d’ouverture, un bulletin plus ancien reçu après le nouveau, la pluie sous ciel couvert, une coupure réseau et la reprise.
- Les 62 fiches et leurs quatre rubriques ont été parcourues à 320 et 393 px avec des bulletins enregistrés. La liste a aussi été vérifiée à 334, 355 et 740 px. Les images du radar et des webcams sont simulées dans ces scénarios.
- Le manifeste distant indique la version 25. Le fichier complet fourni par le service de mise à jour est identique à la copie GitHub. La reprise HTTP à partir de l’octet 9 000 000 renvoie les 544 403 octets attendus.
- L’installation sur un appareil physique, l’apparence des barres système Android et la disponibilité instantanée de chaque caméra restent à vérifier sur le terrain.

# Météo74 0.8.0

20 décembre 2026. APK Android `fr.meteo74.android`, version 24, 9 518 992 octets. SHA-256 `3893bda96cc1c7254366bea7a80316fdcf768ad06092e7c57da16e9d77d53212`. Le certificat de signature correspond à la 0.7.9. Les 222 fichiers embarqués et l’alignement de l’APK ont été vérifiés. Les téléchargements depuis GitHub et le service intégré sont identiques. La reprise à 9 000 000 octets a fourni les 518 992 derniers octets avec le statut HTTP 206.

Les 166 tests Node passent, ainsi que la vérification Deno du service des stations. Android Lint indique zéro erreur et sept avertissements, dont deux versions de bibliothèques, quatre libellés de mise à jour et l’activation de JavaScript dans la vue intégrée. Les tests de navigation dans Chromium aux largeurs de 320, 393 et 740 pixels utilisent les fichiers extraits de l’APK et des réponses enregistrées. Ils couvrent la consultation des pistes, leur filtrage, l’actualisation et le changement d’altitude. L’installation sur appareil physique reste à vérifier.

**Contrôle du service le 20 décembre à 9 h 17, heure de Paris**

- Le relevé initial trouvait deux fiches avec compteurs et 18 avec des hauteurs de neige. Après synchronisation, 54 fiches sur 62 avaient un état du jour, dont 34 alpines et 20 nordiques. Sur ces 54, 53 proposaient des compteurs et le détail nominatif. Les 1 912 lignes de pistes et de remontées incluent les secteurs communs à plusieurs accès.
- 36 fiches affichaient des hauteurs datées, dont 31 du jour. Le calendrier de saison était disponible sur 38 fiches. Ces chiffres changent avec les publications.
- Aucune ouverture du jour vérifiable pour Mont-Saxonnex, Romme, Les Brasses, Montmin, le Col du Feu, le Salève alpin, Orange et le Val de Tamié. Le dernier bilan des Brasses, daté du 19 décembre, a été ajouté séparément depuis le bulletin public, car son diffuseur renvoyait HTTP 403 au service. Les dates de saison restent prévisionnelles.
- Les contrôles distinguent le jour de la mesure de neige, celui des ouvertures et les horaires annoncés. Les compteurs de Praz-sur-Arly restent distincts de ceux de l’Espace Diamant. La carte ne compte qu’une fois les relevés partagés entre les Carroz et Samoëns, ou entre Chamonix et Vallorcine.

# Météo74 0.7.9

20 décembre 2026. APK Android `fr.meteo74.android`, version 23, 9 513 896 octets. SHA-256 `12efc805dace13aa7e42a9ce382ba06d34771cc6a3bb35d787a5db30857201c0`. La signature correspond à celle de la 0.7.8. Les 222 fichiers embarqués et l’alignement de l’APK ont été vérifiés. Les téléchargements depuis GitHub et le service de mise à jour sont identiques. La reprise au décalage 9 000 000 renvoie bien les 513 896 derniers octets.

Les 101 tests Node passent. Android Lint signale zéro erreur et cinq avertissements dans le conteneur natif. Les parcours d’interface ont été testés dans Chromium au format mobile, avec une horloge contrôlée et des réponses réelles enregistrées ou simulées selon le scénario. L’installation sur appareil physique reste à vérifier.

- Accueil et détail de ville, passage au quart d’heure, pause de 65 minutes, double reprise, panne réseau et récupération. Le contrôle a été répété sur les fichiers extraits du paquet signé.
- Carte et Neige, changement d’onglet, reprise après une heure, mise à jour de la valeur au toucher et partage de la grille. Le service a renvoyé 132 points de grille, 54 points de vallée et 26 relevés de terrain lors du contrôle.
- Fiches de stations, maintien du sommet et des pistes dépliées, bascule de date à Paris. Lors d’une panne du diffuseur, les requêtes à Chamonix et La Clusaz ont conservé les hauteurs datées et masqué les pistes et remontées.
- Prévisions, actualisation de 24 repères en conservant la fiche ouverte. Pour Reignier-Ésery, sur 336 heures de prévision, les 95 heures avec précipitations n’affichent plus « Nuages bas » contre 34 occurrences auparavant. Cette comparaison porte sur le rendu d’une même prévision.
- Radars et webcams, essais simulés de reprise, d’expiration des images et de nouvelle tentative après un échec.

# Météo74 0.7.8

26 novembre 2026. APK Android `fr.meteo74.android`, version 22. La signature correspond à la 0.7.7. Les ressources du paquet, son intégrité ZIP, son alignement et les 69 tests ont été vérifiés. Android Lint rapporte six avertissements et zéro erreur.

Les vues des températures ont été contrôlées aux largeurs de 320, 393 et 740 pixels CSS avec les réponses des services de prévision. Les 24 repères et les dix noms sont visibles dans la vue d’ensemble contrôlée, sans chevauchement des chiffres ni des noms. Les fonds des minimales et des maximales diffèrent. Le passage en temps sensible affiche les 24 pictogrammes. Le sélecteur et le cache hors connexion ont été vérifiés jusqu’à J20.

Pour Annecy, la fiche de la nuit du 26 au 27 novembre indique une couverture à l’étage bas de 50 % pour AROME, 89 % pour ICON et 100 % pour GFS. Le test de désaccord vérifie qu’un ciel couvert avec des nuages surtout élevés conserve un libellé général. Pour le mardi 15 décembre (J20 du test), les 51 scénarios de la maille EC46 d’Annecy donnaient des médianes arrondies de −2 °C et 4 °C. Ces valeurs datent des données utilisées pour le contrôle.

# Météo74 0.7.7

26 novembre 2026. APK Android `fr.meteo74.android`, version 21, signé avec le certificat de la 0.7.6. Taille de 9 446 070 octets, SHA-256 `389bf5addac05e45af29e43673b061b2c3311feb44daa4a1d7a142330dd04a35`. Les ressources embarquées, l’alignement ZIP et les 66 tests sont validés. Android Lint retourne six avertissements et zéro erreur.

Sur le paquet signé, les 17 échéances ont été affichées aux largeurs de 320, 360, 393, 412 et 740 pixels CSS. Chaque vue conserve les 24 repères et les dix noms de la carte générale. Les contrôles géométriques n’ont détecté aucun recouvrement entre les pictogrammes, ni entre un nom et un pictogramme. La taille demandée augmente de 30 % par rapport à la 0.7.6 et s’ajuste localement si deux dessins risquent de se toucher. Les icônes des dix prévisions quotidiennes mesurent 56 pixels CSS. L’ouverture des fiches et la consultation des prévisions enregistrées hors connexion ont été vérifiées.

# Météo74 0.7.6

26 novembre 2026. APK Android `fr.meteo74.android`, version 20, signé avec le certificat de la 0.7.5. Taille de 9 445 482 octets, SHA-256 `d973dd61dab0a42645325e1c225e7da78d05901e7aa8d20ada2c5ef381a68f97`. Les ressources embarquées et l’alignement ZIP ont été contrôlés. Les 66 tests passent. Android Lint retourne six avertissements et zéro erreur.

Dans la prévision du 26 novembre au soir, Reignier-Ésery et Scientrier présentent environ 85 % de couverture basse moyenne. Les deux fiches de la carte affichent « Nuages bas ». À Arthaz-Pont-Notre-Dame, la prévision du vendredi matin comporte des ouvertures ensoleillées et indique « Nuages bas et éclaircies ». La comparaison avec la 0.7.5 sur 816 combinaisons de localité et d’échéance rattache les 163 changements de libellé ou d’icône aux situations de nuages bas.

La carte du paquet signé conserve les 24 icônes et les dix noms aux largeurs de 320, 393 et 740 pixels CSS. Le contrôle mesure un agrandissement de 20 % des icônes, sans recouvrement des noms. La mise à niveau des prévisions en cache, la consultation de J14 et la réouverture hors connexion ont été vérifiées.

# Météo74 0.7.5

26 novembre 2026. APK signé de `fr.meteo74.android`, version 19. Taille de 9 443 682 octets, SHA-256 `0e26c9ca80dd233ecaa6b2c3cf44f0b515e69b554c841c9ef9b0ee3a3fec11e1`. Le certificat correspond à celui de la 0.7.4. L’alignement ZIP et le contenu des ressources embarquées ont été vérifiés. Les 61 tests passent. Android Lint signale six avertissements et zéro erreur.

La vue d’ensemble contient 24 coordonnées vérifiées, dont 20 mairies françaises et quatre centres de localité suisses. Sur des largeurs de 320, 393 et 740 pixels CSS, les 24 pictogrammes et les dix noms de la maquette sont visibles. Le test mobile du paquet signé a ouvert La Pesse, sélectionné une demi-journée puis le quatorzième jour, zoomé sur le Genevois et rouvert la carte avec les prévisions enregistrées hors connexion. Les données horaires et quotidiennes provenaient du service de prévisions en ligne.

# Météo74 0.7.4

26 novembre 2026. APK Android signé de `fr.meteo74.android`, version 18. Taille de 9 256 883 octets, SHA-256 `9ba1dd677e5634c20e8dbabbe83064317b5733e2302fc1b0f58797c6176decfe`. Le certificat correspond à celui de la 0.7.3. L’alignement et toutes les ressources embarquées ont été vérifiés. Les 56 tests passent. Android Lint signale six avertissements et zéro erreur.

Comparaison des deux APK en émulation mobile, à position et zoom identiques sur un écran de 393 pixels CSS de large. Les valeurs indiquent le nombre de noms de communes affichés.

| Vue | 0.7.3 | 0.7.4 |
| --- | ---: | ---: |
| Carte départementale | 18 | 13 |
| Radar Suisse et Alpes | 16 | 10 |
| Radar France | 17 | 12 |
| Radar Europe | 14 | 9 |
| Carte du Genevois | 22 | 14 |

Le fond vectoriel de la 0.7.4 utilise exclusivement les couches de géométrie. Les contrôles en situation ont enregistré zéro texte tracé sur les tuiles de fond, y compris aux échelles des rues et du continent. Les noms de communes restent au premier plan et ne se chevauchent sur aucune des treize vues contrôlées. La carte a aussi été essayée aux largeurs de 320 et 780 pixels.

Le zoom autour de Reignier-Ésery révèle notamment Pers-Jussy et Scientrier. Les essais dans l’interface de l’APK couvrent les sept mesures météo, la neige, l’ouverture d’une station, la relecture radar et la lecture d’une intensité par appui. Les noms sont également disponibles sans les tuiles en ligne.

# Météo74 0.7.3

26 novembre 2026. APK signé de `fr.meteo74.android`, version 17. Taille de 9 256 947 octets et SHA-256 `089b9cf05459fce59d416fdcbb55afde2307c374df4011bcc0275ebedf7d3151`. Le certificat est identique à celui de la 0.7.2. L’alignement et les ressources embarquées ont été vérifiés. Les 55 tests passent. Android Lint signale cinq avertissements et zéro erreur.

Les essais en émulation mobile portent sur les fichiers extraits de l’APK. Les noms restent lisibles au-dessus des trois radars, des sept champs météo et de la carte des stations. Leurs rectangles ne se chevauchent pas dans les vues contrôlées. Les noms restent immobiles pendant la relecture et le toucher ouvre toujours la mesure radar ou la station de ski. La vue départementale affiche notamment Annecy et Thonon-les-Bains. À plus grande échelle, Reignier-Ésery, Pers-Jussy et Scientrier sont visibles. Les 279 communes du département ont été rapprochées de leurs coordonnées dans le référentiel officiel.

Le fond utilise les tuiles vectorielles d’OpenStreetMap. Sur un écran de 350 pixels de large, même en bloquant le téléchargement des tuiles, les libellés des communes s’affichent à partir des fichiers embarqués.

# Météo74 0.7.2

26 novembre 2026. L’APK signé de l’application `fr.meteo74.android` porte le numéro 16 et utilise le même certificat que la 0.7.1. Taille de 6 092 292 octets, SHA-256 `be5eb8057b7597660417d8fe0278ff49a2535c8e74ba5acd77359abab421562e`. L’alignement ZIP et les fichiers embarqués ont été contrôlés. Les 53 tests passent. Android Lint signale cinq avertissements et zéro erreur.

Les essais ont été réalisés dans Chromium en émulation mobile à partir des fichiers extraits de l’APK. Les 118 vignettes de webcams ont été chargées et décodées. Les 48 localités sont réparties en sept secteurs. La recherche a été essayée avec et sans accents, avec un filtre de secteur actif et avec une recherche sans résultat. Sept vues ont été ouvertes en grand, dont celles du Salève, de Sciez et de La Roche-sur-Foron.

Sur les trois radars, les relevés successifs sont restés alignés avec le fond de carte et les heures affichées correspondent aux observations. Aucune image vide n’a été relevée pendant les séquences. La boucle, la pause, le déplacement du curseur, le zoom, la lecture d’intensité et les changements rapides de source ont été vérifiés.

Les 113 PNG individuels de la collection approuvée ont été importés en conservant leur cadrage complet. Le canal alpha des WebP correspond pour chaque pixel aux originaux redimensionnés en 384 × 384. La deuxième image reprend le dernier soleil voilé de cirrus.

# Météo74 0.7.0

26 novembre 2026. Le paquet Android `fr.meteo74.android` porte le numéro 14. Les 4 718 672 octets de l’APK signé donnent le SHA-256 `7082e9fc08a77153681e1952623709beff858e2cf160d0019c4b92bf062e7f3d`. Le certificat correspond à celui de la 0.6.1. Les 93 fichiers de l’interface correspondent aux sources. Les contrôles d’alignement ZIP et les 53 tests passent. Android Lint signale zéro erreur et cinq avertissements.

En émulation mobile, la tuile de Reignier-Ésery a affiché « Couvert, pluie intermittente » pour une couverture nuageuse de 100 %. La relecture du cas d’averses avec un code 80, 100 % de nuages et des précipitations a produit « Couvert, averses » et le pictogramme de pluie.

Le service a renvoyé le modèle MétéoSuisse ICON-CH1 avec les 54 points de vallée. Le 26 novembre au matin, la lecture par appui sur la carte donnait 0 cm à Bonneville, Cluses, Magland et Sallanches. La surface conservait 3 cm près du relevé de Chamonix, et le relevé des Grandes Platières indiquait 250 cm à 2 500 m. Les tests de régression couvrent un épisode de neige en vallée, une mesure nulle et le voisinage d’un sommet enneigé.

Les 62 fiches figurent dans le répertoire partagé. La liste de Flaine a affiché les deux hauteurs avec leurs altitudes. Les flocons ont ouvert les fiches de Flaine et du site nordique des Glières. Les essais de navigation ont couvert le retour de fiche, le filtre de pratique, la recherche, les largeurs de 320, 393 et 600 pixels et l’absence de requêtes d’archives depuis les écrans de carte.

Les adresses d’images publiques des 22 webcams ont été vérifiées auprès des diffuseurs. La galerie extraite de l’APK a chargé l’image datée d’Annecy et celle du secteur du Mont-Blanc, le filtre géographique et le dialogue d’agrandissement. Les dates indiquées correspondent aux dernières images publiées par les opérateurs.

Le manifeste de l’application propose la 0.7.0. Les téléchargements depuis les paramètres et depuis le dépôt public correspondent octet pour octet à l’APK signé. La reprise de téléchargement renvoie 206 et un intervalle hors fichier 416. Le service de distribution accepte uniquement les lectures.

# Météo74 0.6.1

26 novembre 2026. Le paquet Android `fr.meteo74.android` porte le numéro 13. Son APK signé contient 4 713 325 octets. SHA-256 `726ffecbff86b863f7e2c208ca5d94eb623547ecd8f0b987ce7fbf5b24c37072`. Son certificat correspond à celui de la 0.6.0. L’alignement ZIP et les 92 fichiers de l’interface embarquée ont été vérifiés. Les 51 tests passent. Android Lint signale cinq avertissements et zéro erreur.

Le 26 novembre à 8 h 30, heure de Paris, le service en production renvoyait 65 stations météo distinctes. À 8 h 47, la carte de neige utilisait 25 lieux de mesure dont onze provenaient des bulletins déjà enregistrés pour les fiches de ski. Le point de Balme, commun à Chamonix et Vallorcine, figurait une seule fois. À Flaine, la fiche et la carte ont fourni 23 cm au Forum à 1 600 m et 250 cm aux Grandes Platières à 2 500 m. Les tests vérifient le filtrage par altitude, le dédoublonnage des points, les données expirées et le traitement d’une hauteur nulle. La carte lit les hauteurs archivées en base. La synchronisation des bulletins est planifiée toutes les heures.

Les sept couches de la grille de modèle ont renvoyé 132 valeurs chacune. L’interface extraite de l’APK a rendu les sept surfaces en couleurs sur 20 162 cellules à l’intérieur du département, avec un extérieur transparent. Lors de cet essai, 62 stations ajustaient la température et 20 pluviomètres la pluie sur une heure. Les essais dans Chromium en émulation mobile ont couvert les largeurs de 320, 393 et 600 pixels, la lecture par appui, les archives du 3 avril, la vue horaire et le changement de couche hors connexion après chargement.

Le manifeste diffusé par les paramètres annonce la version 0.6.1. Les téléchargements depuis l’application et depuis le dépôt public correspondent octet pour octet à l’APK signé. Les réponses HTTP 206 pour une reprise et 416 pour un intervalle hors fichier ont été vérifiées. Le service public de distribution accepte uniquement la lecture.

# Météo74 0.6.0

26 novembre 2026. Le paquet Android `fr.meteo74.android` porte le numéro 12. L’APK signé contient 4 711 533 octets. SHA-256 `6718a6521b559995888282450e9cf4135603318b8dd4593cb0306fc58dc4572b`. Son certificat correspond à celui de la 0.5.1. Les 92 fichiers de l’interface embarquée correspondent aux sources. L’alignement ZIP est validé.

Les 40 tests passent. Les nouveaux contrôles couvrent le contour et le relief du département, les stations frontalières, les mesures périmées, les unités de vent et de pression, les valeurs nulles, la qualité des relevés et le décodage du cumul CombiPrecip sur 60 minutes. Android Lint rapporte zéro erreur et cinq avertissements.

La fonction de production a renvoyé 22 stations récentes des réseaux FFVL, Sensor.Community et METAR, et 36 stations pour le dernier relevé horaire de Météo-France. Ce dernier comportait 35 mesures de température et 31 cumuls de précipitations. Le nombre de stations récentes varie avec l’heure et la disponibilité des réseaux. La trame CombiPrecip contrôlée couvrait les 20 162 cellules intérieures du relief embarqué.

Dans Chromium mobile, l’interface extraite de l’APK a chargé les deux modes et le cumul réel de MétéoSuisse. Les vérifications ont porté sur les couleurs, leur découpage à la limite du département, les unités, les fiches de station, la recherche d’Ésery dans le répertoire Infoclimat, le retour depuis les autres onglets, les données en cache hors connexion et l’affichage aux largeurs de 320, 393 et 600 pixels. La vérification mobile a été réalisée en émulation.

Les téléchargements complets depuis le dépôt et le service proposé dans les paramètres correspondent octet pour octet à l’APK signé. Le manifeste annonce 0.6.0. La reprise renvoie HTTP 206 et l’intervalle hors fichier HTTP 416. Le service de distribution de l’application accepte uniquement la lecture.

# Météo74 0.5.1

25 novembre 2026. Le paquet Android `fr.meteo74.android` porte le numéro 11. Les 4 637 550 octets de l’APK ont pour SHA-256 `b07b4e18eecdf9bc0db8f8603f69935ed6d2e52a14d09f6e673493e0e9feb33a`. La signature Android correspond à celle de la 0.5.0. Les 86 fichiers de l’interface correspondent aux sources et l’alignement ZIP est validé.

Les 34 tests passent. Les vérifications neige couvrent les 49 secteurs alpins, les altitudes et coordonnées des prévisions, les bulletins expirés, les préouvertures et le calcul des totaux quand le statut d’une piste manque.

Dans Chromium mobile, l’interface extraite de l’APK a affiché les prévisions au sommet de Bochard et les relevés du service en production. Une station alpine et un site nordique ont été ajoutés à l’accueil. Les essais ont couvert la persistance au rechargement, le retour depuis une tuile, le retrait hors connexion et le retrait du dernier favori. L’accueil a été contrôlé aux largeurs de 320, 393 et 600 pixels.

Le manifeste servi dans les paramètres propose la version 0.5.1. Les deux téléchargements complets, depuis l’application et depuis le dépôt public, correspondent à l’APK signé. Un intervalle de 1 024 octets renvoie HTTP 206 et un intervalle au-delà du fichier renvoie HTTP 416. Le service de distribution accepte uniquement les lectures.

# Météo74 0.5.0

25 novembre 2026. Le paquet Android `fr.meteo74.android` porte le numéro 10. Le fichier signé contient 4 635 158 octets. SHA-256 `bfe23083cdba173bbc592a08a7df8933bde4b0994d2ab299531f2d0861141064`. Le certificat correspond à celui de la version 0.4.1. Les 86 fichiers de l’interface embarquée correspondent aux sources. Le contrôle d’alignement ZIP passe.

Les 30 tests passent. Ils couvrent le catalogue alpin et nordique, la recherche par secteur et sans accents, la correspondance entre altitude et coordonnées, l’expiration d’un bulletin et la distinction entre une donnée absente et une mesure nulle. Android Lint rapporte zéro erreur et cinq avertissements.

Les essais dans Chromium mobile ont porté sur l’accès sans ville enregistrée, les favoris existants, l’ajout et le retrait du dernier lieu, les recherches, le retour depuis une fiche et les données en cache. Les deux points de prévision d’Argentière, les chiffres du bulletin de Passy et la date de l’ancien bulletin des Glières ont été contrôlés avec les services en ligne. La mise en page a été vérifiée sur des largeurs de 320, 393 et 600 pixels.

Le manifeste diffusé par la mise à jour intégrée annonce la version 0.5.0. Les téléchargements depuis le service Météo74 et le lien public GitHub ont renvoyé l’empreinte du fichier signé. Les réponses HTTP 206 pour une reprise et 416 pour un intervalle hors fichier ont été vérifiées.

# Météo74 0.4.1

25 novembre 2026. Le paquet Android signé `fr.meteo74.android` porte le numéro 9 et le même certificat que la version 0.4.0. L’APK mesure 4 620 669 octets. SHA-256 `4f694cea6ca7c3ecc34f5fa6a29a7b8480c9b07fa0c7703c2c7814de1363180d`. Les 82 fichiers de l’interface embarquée correspondent aux sources et l’alignement ZIP est validé.

Les 26 tests passent. Les tests de palette comparent la pluie et la neige aux neuf seuils suisses. Ils vérifient cinq intensités de 10 à 50 dBZ, le traitement des pixels transparents et le calcul des valeurs entre deux cellules. Android Lint signale zéro erreur et cinq avertissements.

Dans Chromium au format mobile, les trois zones ont chargé des observations réelles avec la même légende. La lecture de l’intensité au toucher a fonctionné sur les radars français et européen. Les essais couvrent les deux modes avec et sans distinction de la neige. En portrait sur un écran de 393 pixels, la France continentale occupe 96 % de la largeur de la carte. Le cadrage et le recentrage ont aussi été contrôlés en 320 × 680, 600 × 950 et 835 × 393. L’essai visuel a été réalisé sur navigateur mobile simulé.

Le service de mise à jour propose la version 0.4.1. Les téléchargements depuis le service utilisé par l’application et le lien public GitHub ont renvoyé exactement le même APK que le fichier signé. La reprise sur un intervalle de 1 024 octets a renvoyé HTTP 206, un intervalle hors fichier 416 et la voie temporaire de publication est fermée.

# Météo74 0.4.0

25 novembre 2026

Le paquet Android `fr.meteo74.android` porte le numéro 8. L’APK signé mesure 4 617 785 octets. SHA-256 `adfa8e1f08ba4d9f1d9fb3072df1571c99422f14f6e8377f4b94c47410e7c842`. Le certificat correspond à la version 0.3.4, l’alignement ZIP est correct et les 80 fichiers web embarqués correspondent aux sources.

Les 22 tests automatisés sont passés. Android Lint relève zéro erreur et cinq avertissements. Sur Chromium en format mobile, les essais couvrent l’accueil vide, les anciens favoris, l’ajout et la suppression, le défilement, les prévisions horaires et à dix jours, le refus de localisation et le suivi simulé entre Reignier-Ésery et Annecy avec mise en pause et reprise. À 320, 393 et 600 pixels de largeur, les tuiles de ville ont respectivement les mêmes dimensions que la carte de la version 0.3.4 (292 × 329, 353 × 338 et 544 × 401 pixels CSS).

Une vérification avec les données en ligne a chargé la météo d’Annecy, les catalogues des trois radars, animé des observations françaises et lu la réflectivité au toucher. Le contour et le masque s’affichent indépendamment des précipitations. La prise en main et la localisation sur un téléphone physique restent à confirmer.

Le manifeste de mise à jour de Météo74 a renvoyé la version 0.4.0. Les téléchargements complets depuis Supabase et GitHub correspondent à l’empreinte ci-dessus. Un téléchargement partiel a renvoyé HTTP 206 avec les octets demandés, un intervalle hors fichier a renvoyé 416. L’accès de publication temporaire est fermé.

# Météo74 0.3.4

25 novembre 2026

La version Android 7 (`versionName` 0.3.4) utilise le paquet `fr.meteo74.android`. Le certificat SHA-256 est identique à celui de la 0.3.3. L’APK signé mesure 4 607 165 octets. Son empreinte SHA-256 est `3176b9d22f5e9d944b015da0fb857a651fcd32192d6a2f9bb3ed2d18c3b41438`.

Les 20 tests des prévisions et du radar passent. Android Lint a terminé avec cinq avertissements et aucune erreur. Les 77 fichiers de l’interface présents dans l’APK correspondent aux sources. Le contrôle de signature Android et le contrôle d’alignement ZIP ont réussi.

Le service de mise à jour du projet `bepcgggpdtxwaifiyrah` renvoie le manifeste 0.3.4 et l’APK attendu. Le téléchargement complet correspond à l’empreinte ci-dessus. La reprise partielle a renvoyé HTTP 206 avec les octets demandés. Le service renvoie HTTP 416 pour un intervalle au-delà du fichier, 404 pour un autre nom et 405 pour une tentative d’écriture.

Le 25 novembre 2026, après le retrait du relais de migration, l’adresse embarquée dans la 0.3.3 a renvoyé HTTP 410 pour le manifeste et pour l’APK. Le service indépendant embarqué dans la 0.3.4 a renvoyé HTTP 200 pour les deux fichiers. L’empreinte de l’APK téléchargé correspond au manifeste. Les installations antérieures passent en 0.3.4 en ouvrant l’APK du dépôt Météo74.

## Vérifications de la version 0.3.3

25 novembre 2026

### Affichage mobile

Le logo est centré sur des écrans de 320, 360, 412 et 768 pixels CSS. Sa largeur mesurée est respectivement de 125, 140, 161 et 168 pixels. Les deux boutons disposent chacun de 44 pixels de largeur. Le fond du bandeau est transparent et son bord horizontal a été retiré.

Le contrôle de la collection ouvre les paramètres dans l’interface embarquée, affiche les 58 entrées et décode leurs images à 512 × 512 pixels. Les fichiers originaux comportent 49 dessins différents, signature comprise. Les dix prévisions journalières ont été vérifiées en format mobile, avec une description visible en ouvrant la journée. Les 58 PNG du fichier téléchargeable portent les noms d’origine et possèdent un canal alpha.

### Radar

La prochaine transition sur une paire d’observations contiguës peut démarrer sur le compositeur, à l’heure prévue, même si le fil principal reprend plus tard. Les estimations de mouvement sont calculées au moment de préparer les images. Une troisième surface accueille la prochaine observation. Un intervalle trop grand entre deux mesures garde sa coupure.

Les essais de l’interface dans Chromium mobile simulé ont utilisé des observations MétéoSuisse et des tuiles européennes. Ils ont couvert la lecture automatique, les réglages de vitesse, la pause, la recherche par heure, le zoom, l’inspection, la neige, le changement de source et le retour depuis les prévisions. Les animations de 14 transitions ont été enregistrées au moins 50 ms avant la bascule. En simulation à 4× avec un CPU ralenti, des délais réseau irréguliers et une observation indisponible, la première boucle s’est déroulée sans nouvel arrêt de chargement. Le ressenti sur un téléphone physique reste à confirmer.

### Paquet Android

Les 20 tests passent et Android Lint signale zéro erreur et cinq avertissements. L’identifiant est `fr.meteo74.android`, la version de paquet est 6 et le certificat de signature correspond à celui de la 0.3.2 téléchargée depuis le service de mise à jour. L’alignement ZIP a été contrôlé et les 77 fichiers web présents dans l’APK correspondent octet pour octet aux sources.

Taille : 4607165 octets.

SHA-256 : `93696add781c561a69b707c32fcf15ca152dde9551c26713dbf6c2dbec2c4a34`
