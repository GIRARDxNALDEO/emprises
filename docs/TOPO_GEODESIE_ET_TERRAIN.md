# EMPRISES TOPO — géodésie et contrôle de terrain

## Référentiels — ne jamais les confondre
- Mesures source : trames NMEA GGA, GST et GSA. La réalisation et l'époque du récepteur GNSS doivent être vérifiées.
- EPSG:4326 = WGS84 ; EPSG:2154 = RGF93 v1 / Lambert-93 ; EPSG:9794 = RGF93 v2b / Lambert-93.
- EPSG:3942–3950 = RGF93 v1 / CC42–CC50 ; EPSG:9842–9850 = RGF93 v2b / CC42–CC50.
- Les formules Lambert ne remplacent pas une transformation géodésique WGS84 vers RGF93v2b. Validation sur repères connus obligatoire avant usage topographique contractuel.
- L'altitude MSL fournie dans la trame GGA n'est pas assimilée à NGF-IGN69. La hauteur ellipsoïdale h peut être reconstituée à partir des champs GGA hauteur MSL et séparation géoïde, si présents.
- RAF20 (RGF93v2b vers NGF-IGN69) : H = h - N_RAF20. Jamais de conversion sans vraie grille et sans confirmation de la réalisation GNSS.

## Grille officielle RAF20
- La grille officielle est intégrée à Emprises TOPO. Les appareils utilisent la même version.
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
- Projection horizontale, RAF20 intégrée, hauteur d’antenne, correction bilinéaire, traçabilité et export CSV.
- Le viewer LAS/LAZ avec mesure et coupe demeure à concevoir et N'EST PAS inclus dans cette préversion.
- Les migrations Supabase sont déployées séparément de GitHub Pages.

## Tablette terrain, bibliothèque et DAO

Depuis **TOPO → Terrain**, la barre basse affiche le code de l’objet et la commande de levé. Le badge GNSS ouvre les seuils et paramètres du récepteur. Les boutons sur la carte ouvrent les couches, l’implantation et les photos, ou recentrent la vue. L’icône réseau ouvre la synchronisation et les exports.

| Géométrie | Saisie terrain |
| --- | --- |
| Point | Une mesure. Pour une pièce, viser le point de référence défini par le symbole. |
| Paire | Deux mesures. Chambre télécom : angles opposés d’un rectangle aligné sur le plan. Largeur de mur : une mesure sur chaque face. |
| Ligne | Deux sommets ou plus, dans l’ordre du tracé. Lever séparément les lignes de haut et de pied de mur ou de bordure. |
| Polygone | Trois sommets ou plus, dans l’ordre du contour. La fermeture est automatique, sans reprise du premier point. |

Pour une ligne ou un polygone, utiliser **Terminer** avant de commencer l’objet suivant. Un objet en cours est repris sur le même appareil à la réouverture du chantier. Une interruption conserve les mesures déjà effectuées. La carte et le DXF ne dessinent un objet que si le nombre minimal et la séquence de sommets sont disponibles. La liste et le CSV conservent les mesures même en cas de tracé incomplet.

Dans **Contrôle → Bibliothèque de codes et autoshapes**, télécharger la bibliothèque active comme modèle. Importer un JSON contenant `version: 1` et un tableau `codes`. Chaque code associe `code`, `label`, `family`, `geometry` (`point`, `pair`, `line` ou `polygon`), `color` (hexadécimal) et `layer` (calque DAO). Un code ponctuel peut contenir `shape.paths`, une liste de tracés `{"points":[[x,y],…],"closed":true}`. Les coordonnées locales sont en mètres. L’origine `[0,0]` représente le point levé. Positionner le dessin autour de cette origine selon la référence terrain de la pièce. Pour un symbole à DN variable, renseigner `shape.referenceDn` et `shape.defaultDn` en millimètres. L’échelle en DAO vaut DN mesuré / DN de référence, avec rotation autour de l’origine. Exemple pour un Té : le DN200 est à l’échelle 1,6 en prenant le DN125 comme référence.

Les formes livrées sont des exemples modifiables. L’import par un administrateur publie les personnalisations pour son organisation. Les objets enregistrent une copie de leur définition à l’acquisition et restent lisibles si la bibliothèque évolue.

Le **DXF ZWCAD** contient un calque de points mesurés, les blocs et polylignes sur leurs calques métier et les largeurs de mur annotées. Le plan est en mètres dans la projection choisie. Pour le DXF 3D, chaque mesure doit avoir une altitude NGF vérifiée. Le contour reconstruit d’une chambre télécom reste en 2D et ses deux angles mesurés figurent dans le calque de points en 3D. Le CSV conserve les coordonnées et la provenance verticale des acquisitions.

La synchronisation des nouveaux codes, la bibliothèque partagée et la correction des codes synchronisés requièrent `202612080017_topo_coding.sql` dans Supabase, après la création du module TOPO par la migration 016.

## Carnet terrain et réglages par chantier

Sur tablette, le carnet s’ouvre en plein écran. Le symbole de l’objet en cours reste à côté du bouton de levé. Le volet des outils redimensionne la carte en largeur sur tablette et en hauteur sur téléphone. Le bouton **Couches** filtre les levés, photos et calques de référence. Le plan OpenStreetMap, l’imagerie satellite et l’orthophoto IGN sont des fonds alternatifs.

Dans **Contrôle**, l’administrateur peut créer un chantier TOPO ou paramétrer une affaire existante. Il fixe le CRS métrique, le rattachement RGF93 v2b, la hauteur d’antenne par défaut, le protocole de mesure et la tolérance d’implantation. Après affectation du responsable, celui-ci attribue des accès terrain aux membres actifs de l’organisation. Dans le carnet, chaque opérateur peut corriger la hauteur réelle de sa canne et connecter son récepteur. Les réglages du chantier restent réservés aux administrateurs.

**RAF20 et Z.** La grille version IGN fournie est intégrée à la compilation et contrôlée par empreinte SHA-256. La correction verticale est calculée par interpolation bilinéaire. Le carnet soustrait d’abord la hauteur d’antenne à la hauteur ellipsoïdale du récepteur, puis soustrait la valeur RAF20 pour produire l’altitude du point en NGF-IGN69, si le rattachement est confirmé. La cote MSL transmise par le récepteur est conservée à part, brute et corrigée de la hauteur d’antenne. Lorsque le rattachement n’est pas confirmé, le Z du CSV est la hauteur ellipsoïdale corrigée et la colonne NGF reste vide. L’antenne doit transmettre la hauteur de son point de référence : désactiver dans son propre contrôleur la correction de canne lorsque celle-ci est déjà saisie dans Emprises.

**Acquisition prolongée.** Le nombre de positions (5 à 120) et leur intervalle minimal sont définis par chantier. Chaque époque doit satisfaire les seuils GNSS. Le carnet détecte les valeurs aberrantes en plan et en hauteur au moyen de la médiane et de la déviation absolue médiane. Il moyenne les positions retenues et conserve l’effectif, la dispersion horizontale et verticale et une estimation conservatrice fondée sur le maximum de la dispersion et des précisions du récepteur. Une série trop dispersée est refusée. La dispersion mesure la répétabilité de la série. L’exactitude absolue dépend aussi du rattachement, du matériel et des conditions de mesure.

**Imports.** Les couches sont consultables en lecture seule et filtrables individuellement. Les SHP nécessitent leur .prj, et leur .dbf peut être ajouté. Les GeoPackages vectoriels sont répartis par table. Le DXF ASCII est réparti par calques et transformé à partir du CRS source déclaré. Il prend en charge les points, blocs, lignes, polylignes, arcs et cercles. Les rasters GeoPackage et les entités CAO complexes comme les hachures ne sont pas rasterisés.

**Implantation.** Importer un TXT (X;Y;Z ou nom;X;Y;Z, Z facultatif) ou un DXF contenant des points ou blocs dans le CRS du chantier. Choisir la cible. La flèche est orientée selon la boussole si disponible et par rapport au nord sinon. À courte distance, un point mobile matérialise l’écart dans le réticule. L’écart vertical est calculé si le Z cible est déclaré en NGF et que le point courant dispose d’une altitude NGF corrigée. Les contrôles enregistrés sur l’appareil s’exportent au CSV.

**Photos.** Les originaux et leurs métadonnées s’exportent dans un ZIP. L’application utilise les coordonnées EXIF si présentes, sinon la position GNSS ou tablette récente. La direction est issue de l’EXIF référencé au nord vrai ou de la boussole du terminal. Les clichés sont mis en file locale avant leur envoi dans le stockage privé du chantier.

**Traçabilité.** Les nouvelles mesures conservent X/Y, Z et sa référence, hauteur d’antenne, hauteurs et altitudes disponibles, satellites, HDOP/VDOP/PDOP, précision H/V, sources, horodatage et trame. Les DOP proviennent des trames GGA/GSA et les précisions métriques du GST correspondant à la même époque. Les mesures historiques gardent leurs cotes et peuvent comporter des champs vides.

Source de la grille intégrée : [IGN – grilles de conversion altimétrique](https://geodesie.ign.fr/grilles-de-conversion).

## Interface TOPO, modules et bathymétrie

Dans **Mes affaires**, l’administrateur choisit le mode **TOPO seul** ou **TOPO + drone** à la création et sélectionne un membre actif de l’organisation. Le mode **TOPO seul** ouvre directement le carnet et masque les écrans du drone pour cette affaire. L’administrateur peut changer le mode depuis les réglages du chantier. Les dossiers existants commencent en mode mixte. Les emprises et missions historiques restent en base si le mode change. Un chargé d’affaires responsable peut continuer à déléguer des accès terrain.

Le bouton **Canne** ouvre une vue compacte avec le matricule, la hauteur de canne, le nombre de points, le fix et les précisions H/V. Le compteur et l’heure du dernier enregistrement local restent visibles pendant le levé. Le compteur distingue les points présents sur la tablette des points en attente de synchronisation. **Dessin seul** coupe les tuiles cartographiques et conserve les couches métier sélectionnées. Le menu **Couches** permet aussi d’afficher les matricules MAT et les altitudes ALTI. L’administrateur y trouve un raccourci direct vers l’import. **Contrôle → Précision exigée** permet de régler le nombre de positions par mesure pour le chantier.

Avec le code **Bathymétrie → Fond de rivière**, poser le pied de la canne sur le fond et relever la hauteur d’eau entre ce pied et la surface, en centimètres. La hauteur verticale de l’antenne est comptée depuis le pied de la canne. Un seul point GNSS est sauvegardé. L’altitude de la surface au même X/Y vaut la cote du fond plus la hauteur d’eau divisée par 100. Le CSV donne les deux cotes et, dans un DXF 3D, la surface calculée figure séparément sur **EAU_SURFACE**. En plan 2D, la valeur reste disponible dans l’annotation **ALTI_SURFACE**. Le préfixe `h` indique une hauteur ellipsoïdale lorsque l’altitude NGF est indisponible.

Dans **Exports**, les entités DXF sont organisées en calques. **MAT** porte les matricules et **ALTI** les cotes. Un matricule automatique est dérivé de l’identifiant du point si l’opérateur ne le renseigne pas. Les symboles métier utilisent leur calque de codification. Il est possible d’inclure les couches de référence visibles, exportées en 2D.

Références de conception : [Tersus Nuwa](https://www.tersus-gnss.com/product/nuwa) pour la carte de terrain et les outils de levé, [IZItopo Field](https://tcract.fr/fr/app/) pour la lecture rapide sur canne. Les symboles Emprises sont dessinés avec leurs propres géométries, ancrées au point mesuré.
