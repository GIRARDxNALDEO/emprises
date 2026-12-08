# Carnet TOPO

## Connecter une antenne

Dans **Connexion antenne**, ajouter un profil avec un nom, un mode de connexion et, si souhaité, le modèle. Le profil est mémorisé sur cet appareil.

| Mode | Transport | Réglage |
| --- | --- | --- |
| Port série | Web Serial sur navigateur compatible | Sélecteur de port et débit NMEA |
| Bluetooth classique | Port Bluetooth SPP exposé à Web Serial | Sélecteur système et débit NMEA |
| Bluetooth BLE | Web Bluetooth sur navigateur compatible | UUID du service et de la caractéristique de notifications |
| TCP et UDP | Passerelle qui lit le flux NMEA et le relaie en WSS | URL de la passerelle sécurisée |

Le sélecteur dépend de l’API du navigateur et du transport exposé par le récepteur. Sur iPhone, la PWA reçoit le flux externe par une passerelle WebSocket sécurisée. Une passerelle doit transmettre des trames NMEA 0183 terminées par un saut de ligne. GGA et GST fournissent la position et les précisions requises. Le nom BLE ou les identifiants USB peuvent être affichés quand ils sont disponibles. Le modèle est un champ du profil.

Sur Android, associer l’antenne SPP dans les réglages Bluetooth, libérer la connexion Nuwa, puis utiliser **Choisir une antenne Bluetooth associée**. Le bouton peut être utilisé sans créer de profil. Si la PWA installée ne présente aucun sélecteur, utiliser **Ouvrir Emprises dans Chrome** et vérifier l’autorisation **Appareils à proximité** de Chrome. Pour un équipement BLE, la recherche affiche les appareils détectés, puis la connexion vérifie le service NMEA configuré.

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

## Passerelle Windows pour iPhone

1. Sur l’iPhone, ouvrir Emprises, le panneau antenne et **Lier une antenne via un PC**. Copier le code de liaison.
2. Sur Windows, associer le LUKA en Bluetooth et vérifier le port COM sortant. Fermer tout logiciel Windows qui utilise ce port. Si Nuwa utilise encore le Bluetooth du LUKA, libérer cette connexion. Activer les sorties NMEA GGA et GST sur le récepteur.
3. Depuis Emprises, télécharger la passerelle Windows. Décompresser l’archive, ouvrir **Lancer.cmd**, choisir le port sortant (COM9 par défaut), confirmer le débit (9600 par défaut) et coller le code de liaison. Le premier lancement utilise Python et télécharge les dépendances.
4. Sur l’iPhone, toucher **Connecter la passerelle PC** et vérifier la réception GNSS et le statut RTK. Garder la passerelle ouverte sur le PC pendant le levé.

Le PC et l’iPhone doivent avoir accès à Internet. Les messages NMEA sont chiffrés sur le PC avant envoi et déchiffrés dans Emprises. Le relais ne reçoit que des messages chiffrés et ne stocke pas les trames dans les tables de l’application. Garder le code privé et en générer un nouveau pour changer de liaison.

[Manuel du récepteur Tersus LUKA](https://tersus-gnss.com/product/luka_gnss_receiver)
