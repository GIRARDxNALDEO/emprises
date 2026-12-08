# Carnet TOPO

## Connecter une antenne

Dans **Connexion antenne**, ajouter un profil avec un nom, un mode de connexion et, si souhaité, le modèle. Le profil est mémorisé sur cet appareil.

| Mode | Transport | Réglage |
| --- | --- | --- |
| Port série | Web Serial sur navigateur compatible | Sélecteur de port et débit NMEA |
| Bluetooth classique | Port Bluetooth SPP exposé à Web Serial | Sélecteur système et débit NMEA |
| Bluetooth BLE | Web Bluetooth sur navigateur compatible | UUID du service et de la caractéristique de notifications |
| TCP et UDP | Passerelle qui lit le flux NMEA et le relaie en WSS | URL de la passerelle sécurisée |

Le sélecteur dépend de l’API du navigateur et du transport exposé par le récepteur. Sur iPhone, la PWA utilise le GPS intégré. Une passerelle doit transmettre des trames NMEA 0183 terminées par un saut de ligne. GGA et GST fournissent la position et les précisions requises. Le nom BLE ou les identifiants USB peuvent être affichés quand ils sont disponibles. Le modèle est un champ du profil.

Sur Android, associer l’antenne SPP dans les réglages Bluetooth, libérer la connexion Nuwa, puis utiliser **Choisir une antenne Bluetooth associée**. Le bouton peut être utilisé sans créer de profil. Pour utiliser Emprises en application installée sur Android, effectuer l’installation depuis Chrome et vérifier son autorisation **Appareils à proximité**. Pour un équipement BLE, la recherche affiche les appareils détectés, puis la connexion vérifie le service NMEA configuré.

La correction NTRIP est gérée par le récepteur ou par l’outil qui le configure. Vérifier la réception des trames et du statut RTK FIX après avoir libéré la connexion Nuwa.

[Positionnement dans QField](https://docs.qfield.org/fr/how-to/navigation-and-positioning/gnss/) · [Web Serial](https://developer.mozilla.org/en-US/docs/Web/API/Web_Serial_API) · [Connexions TCP et UDP dans Chrome](https://developer.chrome.com/docs/iwa/direct-sockets)

## D-RTK 2

Choisir **GCP**, puis **Station DJI D-RTK 2**. Le levé exige un récepteur GNSS RTK FIX, un rattachement vérifié avec la grille RAF20 et au moins cinq positions retenues. Le nombre de positions par mesure se règle dans le paramétrage du chantier.

La fiche du point fournit la longitude et la latitude en degrés décimaux et en DMS au millième de seconde, ainsi que la hauteur ellipsoïdale issue du calcul **altitude NGF du repère + correction RAF20 + 1,805 m**. La hauteur de la canne utilisée pour mesurer le repère est déduite avant ce calcul. Le décalage de 1,805 m correspond au montage D-RTK 2 convenu pour ce flux.

## Codification et DAO

Le carnet reprend les 29 codes T01Z à T29Z de la table Nuwa–Covadis V4, avec les références de blocs, de styles et de calques du fichier de correspondance. Les dessins intégrés et les hachures de murs sont des tracés Emprises. Pour retrouver les dessins exacts des blocs et styles Covadis, utiliser la table V4 dans Covadis avec sa bibliothèque de ressources. L’export DXF contient des entités éditables et s’ouvre dans les outils DAO capables de lire le DXF. Le CSV conserve les codes de correspondance.

La bibliothèque de chantier peut masquer des codes, ajouter un code ou redéfinir un symbole. Les croquis à deux points sont orientés et dimensionnés à partir des deux ancrages levés. Les lignes et polygones se construisent au fil des sommets. Les points déjà levés conservent la définition associée lors de la mesure.

Les couches de référence acceptent un style manuel ou un QML à symbole simple ou un SLD à une règle simple. Les données de la couche restent en lecture seule. La transparence du fond de carte est propre à l’appareil.

[Géocodification Covadis](https://docs.sogelink.fr/geomedia-docs/covadis/18.1/1_Topographie/106_Geocodification/TGe01_Generalites.htm) · [Acquisition dans Land2Map](https://sogelink.zendesk.com/hc/fr/articles/36933619282450-Acquisition-de-points)

## Synchronisation et photos

Plusieurs opérateurs ayant accès au chantier peuvent lever simultanément. Les UUID des points et des groupes sont générés sur chaque appareil. Les mesures sont d’abord enregistrées dans IndexedDB, puis envoyées à Supabase. L’activité affiche la dernière présence dans le chantier et l’heure de la dernière mesure modifiée ou de la dernière photo.

Les originaux sont dans le compartiment privé `topo-photos` de Supabase Storage, sous `affaire / opérateur / photo`. L’archive contient les originaux, un CSV de métadonnées et les JPEG annotés lorsque le navigateur décode le format source. L’heure de prise de vue, le nom et l’azimut disponible figurent en bas à droite.

### Habillage DXF au 1/200

Le DXF s’ouvre dans l’environnement métrique. Régler le tirage Covadis ou AutoCAD au 1/200. Les textes de matricules font 2,5 mm sur le papier. Les cotes et les annotations de largeur font 2 mm. Les symboles ponctuels font 4 mm sur leur plus grande dimension au DN de référence, ou 5 mm pour les repères GCP et D-RTK 2. Les points GNSS bruts sont figurés par des croix de 1 mm. Les hachures de murs sont prévues avec un pas de 1 mm.

Les blocs conservent leur point d’insertion au point levé. Le DN applique un facteur autour de cet ancrage. Les chambres, lignes et autres objets levés à plusieurs points conservent les dimensions et les ancrages issus du levé. Les noms de bloc et calques sont repris de la correspondance Covadis V4 lorsqu’elle les fournit.

### Corriger un levé sur le terrain

Quand plusieurs points se recouvrent, le menu **Points superposés** permet de choisir le matricule à ouvrir. **Retirer la codification** conserve la mesure GNSS. Sur un objet à plusieurs points, les sommets deviennent des points indépendants. Une modification de codification déjà synchronisée se fait en ligne.
