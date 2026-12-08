# EMPRISES TOPO — géodésie et contrôle de terrain (V0.1)

## Référentiels — ne jamais les confondre
- Mesures source : trames NMEA GGA/GST. La réalisation et l'époque du récepteur GNSS doivent être vérifiées.
- EPSG:4326 = WGS84 ; EPSG:2154 = RGF93 v1 / Lambert-93 ; EPSG:9794 = RGF93 v2b / Lambert-93.
- EPSG:3942–3950 = RGF93 v1 / CC42–CC50 ; EPSG:9842–9850 = RGF93 v2b / CC42–CC50.
- Les formules Lambert ne remplacent pas une transformation géodésique WGS84 vers RGF93v2b. Validation sur repères connus obligatoire avant usage topographique contractuel.
- L'altitude MSL fournie dans la trame GGA n'est pas assimilée à NGF-IGN69. La hauteur ellipsoïdale h peut être reconstituée à partir des champs GGA hauteur MSL et séparation géoïde, si présents.
- RAF20 (RGF93v2b vers NGF-IGN69) : H = h - N_RAF20. Jamais de conversion sans vraie grille et sans confirmation de la réalisation GNSS.

## Grille officielle RAF20
- Télécharger la grille .tac depuis https://geodesie.ign.fr/grilles-de-conversion et la charger dans l'onglet EMPRISES TOPO.
- En-tête : longitude min, max ; latitude min, max ; pas longitude, pas latitude.
- Les données sont une succession de couples (correction en mètre, qualité) du nord-ouest vers le sud-est. Les retours à la ligne sont ARBITRAIRES, ce ne sont pas des rangées raster.
- Le code qualité 99 indique une cellule non exploitable. Le logiciel refuse d'interpoler lorsqu'une des quatre cellules voisines est invalide.
- L'interpolation bilinéaire fournit N_RAF20. La version exacte de la grille est tracée par son empreinte SHA-256.
- Exemple de vérification avec la grille publique RAF20.tac : longitude 4.200000°, latitude 44.400000°, N interpolé voisin de 50,655 m. Pour une hauteur ellipsoïdale TEST de 100,000 m, H = 49,345 m. Cet exemple est un calcul de grille, pas un repère géodésique certifié.

## Reproduire le contrôle QGIS
1. Ouvrir le même fichier RAF20 dans QGIS et vérifier son emprise et ses unités.
2. Charger un point de coordonnées géographiques WGS84 / réalisation compatible RGF93v2b correctement établie.
3. Échantillonner le raster en utilisant l'INTERPOLATION BILINÉAIRE, pas seulement la valeur du pixel le plus proche.
4. Comparer les corrections en mètres puis appliquer H = h - correction.
5. Contrôler plusieurs points sur des repères NGF connus, y compris les bords de la grille et les cellules invalides.
6. Archiver les références EPSG, géodésique, époques, trame brute, empreinte de la grille et les écarts constatés.

## GNSS, hors ligne et qualité
- Web Serial exige un navigateur et un récepteur exposant un port série compatible. iOS Safari ne prend pas en charge Web Serial. La prise en charge BLE, NTRIP et pont GNSS natif est une étape distincte.
- HDOP n'est pas une précision métrique. Les estimations GST sont utilisées si disponibles. Des seuils de qualité sont contrôlés localement et validés côté serveur. Un client Web ne fournit pas de preuve cryptographique de mesure instrumentale.
- Les points sont écrits dans IndexedDB avant tout envoi. Un UUID unique empêche les doublons lors des renvois, et Supabase permet la supervision en temps réel après synchronisation.
- La persistance IndexedDB n'est pas une garantie absolue si l'utilisateur vide le navigateur ou si le système purge les données. Export CSV conseillé avant longues sessions hors ligne.
- Le service worker met en cache le shell applicatif et les tuiles consultées dans le respect des politiques des fournisseurs. Il ne garantit pas encore le préchargement d'un chantier complet.

## Périmètre livré
- KML LineString pour les vols linéaires, sans contingence dans la radiocommande ; couloir et bande indicative sur l'export Préfecture.
- Stockage des lignes dans la table PostGIS flight_tracks (migration 015).
- Module EMPRISES TOPO : codification métier, deux angles liés pour chambre télécom, réception NMEA/GST, validation de précision, queue locale, supervision et synchronisation (migration 016).
- EPSG horizontal, import manuel de RAF20.tac, correction bilinéaire, traçabilité et export CSV.
- Le viewer LAS/LAZ avec mesure et coupe demeure à concevoir et N'EST PAS inclus dans cette préversion.
- Les migrations 015 et 016 doivent être appliquées manuellement dans Supabase, elles ne sont pas exécutées automatiquement par GitHub Pages.
