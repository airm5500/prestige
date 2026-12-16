# Seconde contre-vérification des codes contradictoires Laborex du 16 décembre

**Avis défavorable à la fusion.** Sur domain8, le rejeu d’un choix de 200 boîtes consomme la trace d’une autre ligne de 7 boîtes du même code. La commande atteint **403 boîtes et 128 981 F**. Le choix légitime des 7 boîtes est ensuite refusé. Le BL complet devrait donner **210 boîtes et 67 151 F**. L’écart final est de 193 boîtes et 61 830 F.

Branche `PRES-/ferke-data-2ef7cb`, comparaison de `721d20096` à `208dd8a65`. Les résultats d’écran sont distingués ci-dessous des scénarios déduits du code.

## 1. Cumul du montant

**Correction juste pour le cumul, vérifiée sur les deux appelants.** Le défaut initial était préexistant. Dans `CommandeServiceImpl.java:1946–2003`, la branche existante repart du montant enregistré. `CumulLigneImport.java:55–64` ajoute seulement la quantité payée au prix de la ligne et retient le premier prix payé. Une ligne d’UG seule conserve le montant. Le prix de fiche sert de repli si le prix fourni est nul ou négatif.

- Choix en conflit, `CommandeRessource.java:905–912`. Mesuré après confirmation de PELADOL, 203 boîtes, PAF 327 F, montant 3 × 327 + 200 × 320 = 64 981 F. NATUREX reste à 4.
- Association ordinaire, `CommandeRessource.java:873`. Mesuré, une ligne, 5 payées, 1 UG et 2 × 615 + 3 × 622 = 3 096 F. Aucun autre appel direct trouvé.

**Limite préexistante du contrôle BL, gravité moyenne, lecture statique.** `OrderServiceImpl.java:219–227,1246–1254` et l’export `CommandeServiceImpl.java:1877–1898` lisent le montant cumulé. À la création du BL, le HT et la TVA viennent des paramètres du bon (`OrderServiceImpl.java:189–192`). Le détail reçoit la quantité et un seul PAF, également recopié en PA réel (265–275). `EtatControlBonServiceImpl.java:331–351,384,676–678` expose ces prix et lit les totaux d’en-tête. L’avoir est calculé au PAF unique. Avec 203 reçues à 327 affichés, une multiplication redonne 66 381 F. Un retour intégral valorisé ainsi serait supérieur de 1 400 F au montant d’achat. Aucun constat d’un écrasement automatique du HT par cette multiplication. Le détail ne permet pas de reconstituer la ventilation des prix. Contrôle et retour intégral non exécutés à l’écran.

## 2. Double ajout et attribution des traces

**Élevée, bloquant, correction partielle.** Le double ajout existait dans le premier parcours. La consommation d’une autre trace et le refus du choix restant sont propres à la correction. Avec une seule trace, le test fourni passe, le rejeu laisse 203 et 64 981 F. Le 409 est interne au service. `CommandeRessource.java:899–904` renvoie HTTP 200 avec `success:false` pour ce refus.

### Reproduction sur domain8, deux exécutions

1. Dans une copie temporaire de `test-codes-contradictoires-1612.js:167–175`, dupliquer juste après elle la première ligne de L2, même code E et mêmes autres codes. Donner à la copie 7 boîtes à 310 F. Conserver les 200 à 320 F et les deux lignes cohérentes.
2. Importer par l’écran. Deux lignes E sont hors commande. Cliquer deux fois sur le premier bouton « Prendre PELADOL » pour choisir puis confirmer. Les 3 boîtes déjà présentes deviennent 203 à 64 981 F.
3. Rejouer le POST du test (221–224) pour les 200. Réponse observée « Produit retenu pour ce code », succès. Une ligne PELADOL, quantité 403, PAF 327, montant 128 981. Les deux traces E portent PELADOL.
4. Dans la seconde exécution, envoyer ensuite le choix des 7 à 310 pour cette commande et cette fiche. Réponse « Cette ligne a déjà été traitée. » Les valeurs restent à 403 et 128 981. Les deux exécutions ont passé la remise en état.

`ReconciliationPanel.js:1199–1209` envoie code, famille, quantité, prix et UG sans identifiant de ligne. `CorrespondanceGrossisteService.java:705–716` prend le premier rang libre. `CommandeRessource.java:905–912` ajoute les valeurs du message. La trace contient déjà rang, quantité et prix (`TraceImportGrossiste.java:125–135`), ignorés lors de la prise. Même sans rejeu, traiter la seconde ligne en premier attribue son choix à la première trace. Des choix de fiches différents inverseraient les références des produits dans l’historique.

### Autres risques de la correction, par lecture

- **Élevée, libération du mauvais rang.** `CorrespondanceGrossisteService.java:729–738` libère le dernier rang de la même famille sans détail ni application. A prend le rang 1, B prend le 2 pour la même fiche, B réussit et A échoue. L’ajout réussi ne renseigne pas le détail dans la trace. La compensation de A peut donc libérer le rang 2 et laisser le 1 marqué. Une interruption entre les deux transactions peut aussi laisser la trace prise sans ajout. `CommandeRessource.java:912–916` ne compense qu’un retour explicite en échec.
- **Élevée, cumul concurrent préexistant encore possible.** Le verrou de correspondance (676–681) sérialise les prises. Il est relâché avant la transaction d’ajout (`CommandeServiceImpl.java:1954–1956,1985–2003`). La lecture en 1551–1559 ne verrouille pas le détail et `TOrderDetail` n’a pas de champ de version JPA. Deux choix distincts peuvent repartir des mêmes 3 boîtes et écrire 203 puis 10 au lieu de 210. Scénario non provoqué simultanément. Le défaut reproduit plus haut est séquentiel et ne dépend d’aucune course.
- **Réception, risque élevé si la trace est fausse.** `CorrespondanceGrossisteService.java:216–242,275–295` joint commande et famille sans exiger de détail de commande, regroupe par grossiste, code et fiche puis marque chaque trace appliquée. Les deux traces de la reproduction seraient éligibles à la clôture si PELADOL est reçu. Une seule confirmation serait comptée pour ce groupe. La réception ne compare ni quantités ni prix. Une trace réservée avant un échec peut même être appliquée si la fiche figure déjà sur le BL, puis exclue de la libération par la condition sur la date. En revanche, `CorrespondanceRegles.java:103–111` conserve une décision VALIDEE en cas de réception divergente et signale l’écart. Clôture non exécutée.

**Correction proposée avant fusion.** Transmettre et persister avec la réconciliation l’identifiant stable de chaque trace en conflit. Contrôler côté serveur son appartenance à la commande, son état, ses candidats et ses données de ligne, UG comprises. Prendre cette trace précise et cumuler sous verrou dans la même transaction, avec retour arrière commun. Sérialiser aussi la création du premier détail d’une fiche. Tester le rejeu avant traitement du second rang, l’ordre inversé, deux lignes identiques légitimes et un échec concurrent. Un rapprochement par quantité et prix seuls ne distingue pas deux lignes identiques.

## 3. Choix après décision et écran de correspondance

**Correction fonctionnelle du rejet, couverture partielle des candidats.** BL 4 vérifié, REJETEE laisse la ligne à vérifier, puis le choix ajoute 200 sur PELADOL et passe à VALIDEE. Le BL 3 confirme la priorité d’une validation active. `TraceImportGrossiste.java:64–106` conserve VALIDEE et REJETEE à l’import, enrichit la liste et déduplique les identifiants. Par lecture, A/B puis A/C garde B. `CorrespondanceGrossisteService.java:785–808` fournit l’union à `CorrespondancesGrossistes.js:45,563`. Le test lot 5 passe. Le cas de deux BL à candidats différents et celui de la fiche validée devenue inactive n’ont pas été joués séparément.

**Moyenne, nouvelle portée excessive du choix.** En 685–715, le service accepte tout candidat actif de l’union. Pour A/B puis A/C, un POST du premier BL indiquant C peut réussir alors que le bouton C n’y figure pas. Les contrôles d’état et de motif ont disparu. Les lignes inconnues ordinaires et celles en conflit ont les mêmes références nulles (`LignesCommandeImport.java:398,461`). La requête ne permet donc pas de prouver qu’une trace libre correspond à un conflit. Conserver l’union pour l’écran global et vérifier les candidats propres à la ligne lors du choix. De plus, une fiche passée en déconditionné tout en restant active satisfait le contrôle en 697–700, alors que `TraceImportGrossiste.java:36–41` l’exclut au BL suivant. Cette dernière asymétrie est antérieure au correctif. Scénarios statiques.

## 4. Analyse en masse

**Correction juste sur le parcours nominal.** Mesure par le compte support, deux lignes dont une à traiter. `ImportBlMasseService.java:83–97,186–203` conserve le cache de reconnaissance du principal et réévalue les codes M à Q pour chaque ligne Laborex reconnue. `LignesCommandeImport.java:332–341,375–400` donne priorité à la validation et utilise la même recherche de contradiction. Deux lignes d’un même code peuvent donc avoir des résultats différents. Aucun changement de cette règle pour les autres modèles.

## 5. Erreur de lecture

**Inchangé, défaut silencieux non démontré.** Je retire ce point des motifs de blocage. `LignesCommandeImport.java:311–324` transforme encore une exception en liste vide. Cela ne prouve pas que la transaction peut ensuite valider une ligne. Si JTA a marqué la transaction pour annulation, l’import ne peut pas être validé. Aucun essai avec erreur SQL injectée, aucune preuve de validation silencieuse. Un test d’intégration devrait vérifier le résultat du commit et l’absence d’écriture partielle. L’analyse préalable mérite une vérification distincte car elle ne crée pas la commande.

## Exécution et limites

- JDK 11.0.9.101, Maven hors ligne avec les sept filtres prescrits. 21 suites, 79 tests, aucun échec, erreur ou test ignoré. Les deux fichiers reformatés par le build ont été restaurés.
- Classe déployée vérifiée. Toutes les exécutions navigateur sont passées par `D:/projet/p3/avec-verrou.sh domain8 "codex codes conflit" bash <script>`, port 15090, base providence, sans redéploiement. Copies hors dépôt pour supprimer les lectures nominatives du harnais et le contrôle de l’identité du validateur. État, source HUMAIN et fiche vérifiés. Emplacement 1 fixé pour le test des désactivés.
- `test-codes-contradictoires-1612.js` 32/32, `test-association-code-grossiste-0712.js` 20/20, `test-correspondance-lot5.js` 18/18, `test-reconciliation-desactives.js` 13/13. Les 83 contrôles incluent la confirmation dans le bouton et l’accessibilité des boutons à 1280 × 600, 1366 × 768 et 1920 × 1080.
- Variante supplémentaire par clics Playwright réels puis rejeu HTTP depuis la page, sans session manuelle indépendante. Une assertion en échec sur 21 dans la variante à deux lignes. Les valeurs relevées et le refus du choix légitime fondent l’avis défavorable.
