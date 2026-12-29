# Météorologie locale de Météo74

## Ce que l'application peut déjà apprendre

La version 0.10.75 relie chaque correction de température à un poste Météo-France, à ses coordonnées, à son altitude et à une échéance de prévision. Un modèle mieux adapté à un fond de vallée peut être moins bon sur le versant voisin. Le recalcul quotidien sur 28 jours permet de retirer une correction qui a cessé de fonctionner. Les relevés horaires des stations publiques suffisent. Aucun historique de déplacements des utilisateurs n’est collecté pour cet apprentissage.

Le mélange de référence à 24 h associe AROME HD, ICON, GFS, ICON CH2 et IFS. À 72 h, le mélange sans AROME est comparé aussi à ARPÈGE Europe. Si le meilleur modèle sur les jours d’entraînement a une erreur plus faible, il contribue à hauteur de 15 % de son écart borné à la référence. Une fraction du biais résiduel moyen est ajoutée. La valeur absolue de la correction finale ne dépasse jamais 1 °C. Dans l’application, le modèle suisse plus fin CH1 reste utilisé en début de prévision quand il est disponible. Les archives comparables ne comprennent que CH2.

Les six derniers jours constituent le contrôle. Au moins 14 journées antérieures et cinq journées de contrôle doivent contenir chacune 16 heures comparables ou plus. La correction doit gagner sur les deux tiers des jours de contrôle, avec au moins 90 heures comparées et un gain d’au moins 0,08 °C et 5 % sur l’erreur absolue moyenne. À 24 h, un ajustement distinct entre nuit et jour doit en plus améliorer d’au moins 0,05 °C le résultat de la solution commune. La transition est progressive autour du lever et du coucher. À 72 h, le surcroît de précision obtenu par cette séparation variait trop selon le lieu.

La correction s’atténue avec la distance, le dénivelé et l’écart à l’échéance vérifiée. Elle est nulle à 10 km et à 150 m d’écart d’altitude. Un échantillonnage du relief tous les 400 m au plus interrompt le transfert si le trajet traverse une crête ou un creux de plus de 150 m par rapport aux extrémités. Sans relief, la portée tombe à 800 m et 40 m de dénivelé. Ces valeurs sont des garde-fous techniques à réévaluer, sans prétention de définir une frontière météorologique.

## Phénomènes à vérifier par secteur

| Secteur | Indices et cas de contrôle | Ce que ces indices permettent de décider |
| --- | --- | --- |
| Vallée de l’Arve, Sallanches, Passy, Combloux | Comparer de nuit la température au fond et sur le versant. Le 26 décembre 2026 à 7 h locales, Sallanches (542 m) mesurait −2,0 °C et Combloux (1 183 m) +5,9 °C. Le mélange archivé à 24 h donnait respectivement +5,0 °C et +4,1 °C. | Les deux sites apprennent séparément. Tester aussi le signe de l’écart, les inversions manquées et les fausses détections. Deux postes éloignés de 4,4 km ne décrivent pas tout le profil vertical. |
| Chamonix, Les Houches et Le Tour | Examiner les poches froides, l’orientation du flux et la chronologie de la dissipation en vallée. Contrôler chaque poste. | Vérifier les minimums et les précipitations à chaque altitude. Le modèle qui repère une inversion à Sallanches peut échouer ici. |
| Bassin genevois et Léman | Distinguer bise, brouillard de rayonnement et stratus en comparant vent, humidité, visibilité et ensoleillement de part et d’autre du plafond nuageux. | Une erreur de température seule ne justifie ni le retrait d’un nuage bas ni une icône de soleil. Rechercher des observations de nébulosité ou de rayonnement avant de modifier les pictogrammes. |
| Chablais et Bas-Valais | Lors du foehn, contrôler simultanément l’assèchement, la rotation du vent, les rafales et les températures en vallée et en altitude. Une poche froide peut persister sous le courant. | Un signal au col ne suffit pas pour réchauffer le lac ou le fond de vallée. Conserver les protections des alertes. |
| Bornes, Aravis, Giffre et Mont-Blanc | Pour la limite pluie-neige, examiner la température humide, la durée et l’intensité des précipitations ainsi que l’air froid piégé. Distinguer les versants au vent et sous le vent. | Un cumul horaire en mm ne donne ni la phase observée ni la neige au sol. Recouper avec des observations de temps présent ou de neige horodatées avant de modifier la limite. |
| Lac d’Annecy, Albanais et Préalpes | Suivre les brises, les contrastes lac–versant et le démarrage des averses. Pour les orages, compter les éclairs observés ou les signalements vérifiables en plus des échos radar. | Compter les fausses alertes et les événements manqués. L’énergie disponible pour la convection ne démontre pas à elle seule qu’un orage s’est produit. |

## Inversions hivernales dans l’Arve

La [campagne Passy-2015](https://www.peren-revues.fr/pollutionatmospherique/5903) a mesuré les températures à plusieurs niveaux. Pendant l’épisode du 9 au 13 février, le réchauffement diurne des basses couches n’a pas systématiquement dissipé l’inversion située plus haut. [Arduini et al. (2020)](https://rmets.onlinelibrary.wiley.com/doi/10.1002/qj.3776) expliquent le rôle conjoint du refroidissement au sol et de l’arrivée d’air chaud en altitude. Une erreur sur le minimum nocturne peut subsister même si le modèle reproduit une grande partie de la structure verticale.

Le contrôle `node validation/replay-learning.mjs --inversions < historique.json` suit six couples de postes à 24 et 72 heures. Il compare les mêmes heures UTC, sans déduire une inversion des minima journaliers. L’écart mesuré est la température du poste haut moins celle du poste bas. Le seuil de +1 °C sert à compter les contrastes nets et à éviter les écarts dus aux arrondis. Ce choix ne donne ni l’altitude du sommet de l’inversion ni son épaisseur. Les stations de surface ne remplacent pas un sondage vertical.

### Du 25 novembre au 28 décembre 2026

Chaque ligne compte 238 heures appariées, de 1 h à 7 h locales incluses, à 24 heures d’échéance. Plusieurs heures peuvent appartenir à un même épisode. Dans les deux dernières colonnes, le premier nombre indique les heures correctement repérées et le second les détections sans contraste observé. La référence et les corrections sont rejouées sur les archives, avec CH2 pour la famille suisse.

| Postes | Heures avec contraste mesuré | Référence, détections / fausses détections | Après correction, détections / fausses détections |
| --- | ---: | ---: | ---: |
| Sallanches – Combloux | 111 | 2 / 0 | 15 / 4 |
| Sallanches – Mont Arbois | 103 | 0 / 0 | 2 / 0 |
| Chamonix – Le Tour | 123 | 0 / 0 | 0 / 0 |
| Évian – Évian SA | 12 | 0 / 0 | 0 / 0 |
| Samoëns – Les Carroz | 75 | 30 / 16 | 21 / 9 |
| Les Carroz – Flaine | 11 | 0 / 0 | 0 / 0 |

À Sallanches et Combloux, l’erreur absolue moyenne sur l’écart passe de 3,18 à 2,81 °C. Le 26 décembre à 7 h, même après correction, l’ordre des deux températures reste incorrect. ICON seul repère 61 des 111 heures mais ajoute dix faux positifs. À Chamonix et au Tour, il n’en retrouve que sept sur 123. Le [tableau complet](validation/2026-12-29-contrastes.csv) détaille les échéances, les modèles et les erreurs sur l’écart.

**À approfondir.** Tester la stabilité près du sol avec les profils verticaux de température, le vent dans et au-dessus de la vallée, le rayonnement nocturne, la couverture nuageuse et la neige au sol. Contrôler séparément la mise en place, le maintien en journée et la dissipation de la poche froide. Avant toute intégration, garder des épisodes entiers hors réglage et comparer les erreurs sur les deux postes, les contrastes manqués et les fausses détections. Ne pas généraliser à toutes les vallées l’avantage ponctuel d’un modèle.

### Contrôle par épisode et par régime de vent

Le [bilan hivernal du 29 décembre](validation/2026-12-29-hiver.md) étudie trois périodes de 34 nuits. Le passage par une crête entre Samoëns et Les Carroz ainsi qu’entre Les Carroz et Flaine en fait des contrôles entre secteurs. Pour estimer une inversion dans une vallée, rechercher des postes étagés sur le même versant. Les vents observés sont comptés séparément des vents prévus. La pondération supplémentaire d’ICON par ciel peu nuageux et vent faible a aggravé davantage de prévisions qu’elle n’en a amélioré sur les trois périodes. Elle reste hors de l’application.

## Soleil, précipitations et neige · 29 décembre 2026

Au bord du Léman, Genève-Cointrin et Nyon-Changins ont chacune neuf journées sans soleil du 30 novembre au 21 décembre, dont huit en commun. Le 7 décembre, le soleil brille 428 minutes à La Dôle et aucune à ces deux stations. Le contraste s’inverse le 14. Comparer les rives, les versants et les hauteurs heure par heure avant de conclure à une couche de stratus. La durée d’ensoleillement seule ne prouve pas sa présence.

À 24 h, la médiane de cinq modèles réduit les heures humides manquées de 351 par rapport à AROME et ajoute 435 fausses alertes. Les quantités restent sous-estimées. La neige fraîche encore présente à 06 UTC et le cumul des chutes suivent deux évolutions différentes en cas de fonte ou de tassement. Les postes de Flaine et de Chamonix demandent une vérification par identifiant, même lorsque les altitudes sont proches.

Le [suivi des prévisions émises](validation/2026-12-29-suivi.md) rassemble les données, sources, résultats et critères à vérifier lors des prochains épisodes.

## Vérification au fil des saisons

Pour chaque évolution, conserver une période postérieure aux observations utilisées pour la régler. Comptabiliser aussi les lieux où l’application ne change rien et détailler les éventuelles dégradations. Séparer erreurs de température, présence de précipitations, nature des précipitations et phénomènes dangereux. Un changement de fournisseur ou de maille demande une nouvelle vérification. Vérifier la concordance entre les fiches, les cartes et les stations avant diffusion.

Le programme `node validation/replay-learning.mjs < historique.json` utilise une liste de journées UTC au format `[{day,samples}]` produit par `pack` dans `supabase/functions/meteo74-learning/scores.mjs`. Il applique à chaque heure cible les seules corrections que permettaient les données antérieures à l’émission, avec trois jours de marge calendaire pour la validation des mesures. Il affiche l’erreur absolue moyenne par poste, par échéance et par période de la journée. Les données brutes ne font pas partie du paquet Android.

## Références de travail

- [Campagne Passy et contrôle des poches d’air froid dans la vallée de l’Arve](https://rmets.onlinelibrary.wiley.com/doi/10.1002/qj.3776).
- [Vents locaux et expérience Passy-2015](https://www.mdpi.com/2073-4433/9/4/118).
- [MétéoSuisse, climatologie de Genève, bise et brouillard](https://www.meteoschweiz.admin.ch/dam/jcr%3A4798dc3a-cc29-4ee7-92f9-705743e2f9aa/aeronauticalclimatologicalinformationgenevalsgg.pdf).
- [MétéoSuisse, foehn et contre-foehn en Bas-Valais](https://www.meteosuisse.admin.ch/dam/jcr%3A78af50a4-f413-4185-8b98-7e5613e11235/le-foehn-et-contre-foehn-en-bas-valais-.pdf).
- [Météo-France, la limite pluie-neige](https://meteofrance.com/meteo-a-z/la-limite-pluie-neige).
- [Mesures horaires Météo-France](https://www.data.gouv.fr/datasets/6569b4473bedf2e7abad3b72) et [archives à échéance constante Open-Meteo](https://open-meteo.com/en/docs/previous-runs-api).
