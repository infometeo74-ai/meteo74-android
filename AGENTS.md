# Météo74 pour Android

## Publication des mises à jour

Quand le propriétaire demande de réaliser une modification ou valide une proposition à intégrer, terminer le travail par la publication dans Météo74. La diffusion fait partie de la demande, sans nouvelle confirmation à chaque version. Respecter toute consigne contraire. Une demande limitée à une illustration, une analyse ou un essai privé ne déclenche aucune publication.

Suivre la section « Distribuer une nouvelle version dans l’appli » du README. Avant de publier, vérifier les versions, les tests, le comportement modifié et la signature du paquet avec le certificat existant. Ne jamais déposer les fichiers de signature dans Git. Si un contrôle échoue, corriger le problème avant de continuer.

Publier l’APK signé sur `telechargements`, vérifier les octets au commit publié, synchroniser les sources et le manifeste sur `main`, puis déployer `meteo74-updates` avec sa configuration d’accès existante. Contrôler le manifeste, le téléchargement et la reprise avec `python3 release/verify.py CHEMIN_APK`. En cas de blocage, préciser ce qui reste à faire. Annoncer la version disponible après vérification sur le canal de mise à jour de l’application.
