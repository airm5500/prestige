# Retour de Codex (09/12, relecture de c03b550f8, lecture seule)

**Avis sur `c03b550f8` — corrections nécessaires avant intégration.** Les deux points prioritaires sont le contrôle des droits sur « Ne plus suggérer » et la possibilité qu’un échec de journalisation bloque une suppression existante. La liste applique aussi des règles de couverture différentes de celles de la vente, avec des effets concrets sur les produits proposés et sur le résultat de « Remettre ».

Relecture statique du commit et de sa base `d791dc7ab`, en lecture seule, sans serveur, test d’écran ni accès à la base. Les lignes citées correspondent au commit. Le répertoire de travail contient des modifications locales sur le service, la fenêtre et le test, entre autres. Le résultat **26/26** est celui rapporté dans la notice.

## 1. Régressions

- **Élevée — Une erreur de trace bloque désormais une suppression.** Si le schéma de journalisation est absent, si l’insertion échoue ou si elle rencontre un interblocage, la suppression d’une suggestion entière, d’une commande entière ou d’une ligne de commande échoue dans la même transaction. L’`INSERT … SELECT` précède la suppression. Sur une grosse commande, il ajoute du travail et peut prolonger la contention avec une modification ou une réception concurrente. La suppression d’une ligne de suggestion utilisait déjà sa propre journalisation. La transaction commune garantit que la trace est annulée si la suppression échoue ensuite. [SuggestionImpl.java, lignes 1077 et 2157](src/main/java/rest/service/impl/SuggestionImpl.java#L2157) · [OrderServiceImpl.java, lignes 1207 et 1553–1580](src/main/java/rest/service/impl/OrderServiceImpl.java#L1553)
- **Moyenne — « Remettre » peut modifier une suggestion automatique existante.** Le parcours d’une vente reste inchangé dans le diff. En revanche, si une vente a déjà remis le produit en suggestion entre l’affichage et la confirmation, l’action rejoue le parcours de vente sur ce produit et peut recalculer la quantité de la ligne existante. Elle agit donc sur une sélection devenue périmée. [SousSeuilADeciderService.java, lignes 197–214](src/main/java/rest/service/impl/SousSeuilADeciderService.java#L197) · [SuggestionImpl.java, lignes 267–279 et 443–466](src/main/java/rest/service/impl/SuggestionImpl.java#L443)
- **Moyenne — Le diagnostic perd des candidats en mode `=`.** Avec un rayon à 3, une réserve à 2 et un seuil à 5, la vente déclenche une suggestion. Avant le commit, le filtre `rayon <= seuil` laissait passer ce produit et le contrôle de réserve de la liste l’acceptait. Après le commit, `rayon = seuil` l’écarte de la liste et de « Tout créer ». En mode `<`, écarter les produits au seuil exact est cohérent, mais un rayon à 3 et une réserve à 2 passent encore le filtre de la liste avant d’être refusés par le calcul de vente. La création par identifiants explicites conserve son parcours. Le délai AJAX de 40 minutes ne change que le temps d’attente du navigateur. [SuggestionImpl.java, lignes 1554–1567 et 1593–1628](src/main/java/rest/service/impl/SuggestionImpl.java#L1554) · [Suggestion_Manager.js, ligne 1322](src/main/webapp/general/app/view/commandemanagement/suggestion/Suggestion_Manager.js#L1322)
- **Moyenne — Coût supplémentaire sur le pilotage et les suggestions.** Le pilotage attend l’agrégation des ventes sur 30 jours et le calcul des exclusions avant de rendre les alertes. Une exception SQL est journalisée et l’alerte disparaît, mais une requête lente retarde la réponse. À l’ouverture de la fenêtre, compteur, total filtré et page refont des agrégations. La page appelle aussi le calcul de quantité produit par produit, avec des lectures de stock, de réserve ou d’historique selon la fiche. Le coût sera surtout visible sur une officine à fort volume et lors de recherches successives. Aucun plan d’exécution ni temps de réponse n’a été mesuré. [PilotageService.java, lignes 54, 1405 et 2944–2958](src/main/java/rest/service/impl/PilotageService.java#L2944) · [SousSeuilADeciderService.java, lignes 63–68 et 94–150](src/main/java/rest/service/impl/SousSeuilADeciderService.java#L94) · [SousSeuilADecider.java, lignes 65–69](src/main/java/rest/service/suggestion/SousSeuilADecider.java#L65)

## 2. Calculs et résultat de « Remettre »

Le comparateur et le stock de réserve concordent sur les données ordinaires. Les deux parcours gèrent `<`, `<=`, `=`, utilisent `<=` par défaut et additionnent la réserve active du même emplacement, ramenée à zéro si son total est négatif. Les deux acceptent `bool_SUGGERABLE = NULL` et exigent un seuil renseigné. La quantité affichée appelle bien `calcQteReappro` quand le stock actif est unique. Les divergences portent surtout sur l’éligibilité. [SousSeuilADecider.java, lignes 26–52](src/main/java/rest/service/suggestion/SousSeuilADecider.java#L26) · [SuggestionImpl.java, lignes 378–426, 434–443 et 605–623](src/main/java/rest/service/impl/SuggestionImpl.java#L378)

| Gravité | Scénario et effet |
|---|---|
| **Moyenne** | Un produit sous le seuil figure dans une suggestion `pending` ou `is_Process`, ou dans une suggestion `commandee` depuis moins de 15 jours. La liste le masque. La vente peut créer une ligne automatique, car elle ne reconnaît que les détails `auto` ou `is_Process` d’un parent `auto`. Dans ce dernier cas, la vente peut mettre la ligne à jour et son exclusion de la liste est cohérente avec le besoin. Un parent `auto` dont le détail porte un autre statut est également exclu par la liste alors que la vente ignore ce détail comme couverture. [SousSeuilADecider.java, lignes 53–56](src/main/java/rest/service/suggestion/SousSeuilADecider.java#L53) · [SuggestionImpl.java, lignes 685–707](src/main/java/rest/service/impl/SuggestionImpl.java#L685) |
| **Moyenne** | Une commande non reçue `passed` masque le produit dans la liste, alors que la vente ne recherche que les parents `is_Process` et `pharma`. Pour ces deux statuts, la liste exclut indépendamment du statut du détail. La vente bloque si le détail trouvé est `is_Process` ou `is_Closed`. Avec un autre statut de détail, elle peut suggérer. Avec plusieurs détails candidats, son `setMaxResults(1)` sans tri rend le résultat dépendant de la ligne trouvée. [SousSeuilADecider.java, lignes 57–59](src/main/java/rest/service/suggestion/SousSeuilADecider.java#L57) · [SuggestionImpl.java, lignes 711–740](src/main/java/rest/service/impl/SuggestionImpl.java#L711) |
| **Moyenne** | Un produit reporté et toujours sous le seuil disparaît de la liste et de l’alerte. Une vente peut le suggérer pendant le report. C’est cohérent avec un report limité à la liste. Un report fait dans un emplacement masque aussi le produit dans les autres, car la clé est uniquement le produit. [SousSeuilADecider.java, lignes 60–61](src/main/java/rest/service/suggestion/SousSeuilADecider.java#L60) · [V8.4.1__sous_seuil_a_decider.sql, lignes 4–11](src/main/resources/db/migration/V8.4.1__sous_seuil_a_decider.sql#L4) · [SuggestionImpl.java, lignes 434–469](src/main/java/rest/service/impl/SuggestionImpl.java#L434) |
| **Moyenne** | Sans grossiste, le produit peut être listé avec une quantité proposée, mais la vente et « Remettre » ne créent aucune ligne. Avec deux stocks actifs au même emplacement, la liste peut afficher le produit deux fois et gonfler les compteurs. Java refuse ce stock ambigu et affiche une quantité indisponible. Sur une ancienne fiche où `bool_DECONDITIONNE` est nul, le SQL accepte la fiche, tandis que le test Java `== 1` peut échouer par déballage. La vente d’un enfant déconditionné peut déclencher le calcul pour son parent, même si l’enfant est exclu de la liste. [SousSeuilADecider.java, lignes 44–52](src/main/java/rest/service/suggestion/SousSeuilADecider.java#L44) · [SuggestionImpl.java, lignes 299–317, 341–354 et 434–450](src/main/java/rest/service/impl/SuggestionImpl.java#L299) |
| **Moyenne** | Le nombre « remis » est la différence entre deux décomptes de produits distincts dans des parents `auto`. Si le produit est déjà présent à la confirmation et que sa quantité est modifiée, l’écran annonce zéro remis et un refus. Un détail initialement compté par le SQL mais ignoré par le contrôle Java peut aussi laisser le compteur à zéro après création d’une ligne. Une remise refusée efface quand même le report du produit soumis. Enfin, deux remises concurrentes ou une remise et une vente peuvent toutes deux décider de créer avant que l’autre opération soit visible. Le delta ne prouve ni l’origine ni l’unicité de la création. [SousSeuilADeciderService.java, lignes 185–214](src/main/java/rest/service/impl/SousSeuilADeciderService.java#L185) · [SuggestionImpl.java, lignes 443–466 et 692–701](src/main/java/rest/service/impl/SuggestionImpl.java#L443) |

**Pilotage, gravité moyenne.** Le compteur des suggestions et la liste utilisent l’emplacement de l’utilisateur. Le pilotage force l’emplacement `1`. Un article sous le seuil dans le second emplacement seulement donne donc des résultats différents. De plus, l’agrégat des ventes est global et utilise `p.dt_UPDATED`. Une vente ancienne modifiée récemment peut compter dans les 30 jours, et une vente dans un autre emplacement peut classer un produit comme « vendu » localement. [SousSeuilADeciderRessource.java, lignes 64–76](src/main/java/rest/SousSeuilADeciderRessource.java#L64) · [PilotageService.java, ligne 2953](src/main/java/rest/service/impl/PilotageService.java#L2953) · [SousSeuilADecider.java, lignes 65–69](src/main/java/rest/service/suggestion/SousSeuilADecider.java#L65)

## 3. Traces et « Produits retirés »

- **Moyenne — Une trace peut manquer ou attribuer la mauvaise cause.** `recu = 0` protège une commande marquée reçue. Un ancien `recu = NULL` ne produit aucune trace. À l’inverse, supprimer une commande fermée avec `recu = 0` peut enregistrer « Commande supprimée » alors que cette commande ne couvrait déjà plus le produit. Supprimer une seule ligne utilise aussi ce motif alors que l’en-tête peut subsister. La JSP historique passe par `stock.deleteOrder` pour la commande et `ObllBase.delete` pour le détail, en dehors du nouveau journal. La purge de maintenance des suggestions contourne également le journal. [OrderServiceImpl.java, lignes 1207–1218 et 1569–1578](src/main/java/rest/service/impl/OrderServiceImpl.java#L1569) · [ws_transaction.jsp, lignes 236 et 257](src/main/webapp/webservices/commandemanagement/order/ws_transaction.jsp#L236) · [SupportMaintenanceServiceImpl.java, lignes 116–117](src/main/java/rest/service/impl/SupportMaintenanceServiceImpl.java#L116)
- **Moyenne — La fenêtre « Produits retirés » mélange les types de traces si les identifiants coïncident.** La lecture filtre par identifiant et `dt_RAMENE IS NULL`. Elle ne filtre ni le type de source ni le motif. Une commande supprimée portant le même identifiant qu’une suggestion existante injecte donc ses lignes dans les résultats de cette suggestion. Une consultation par l’identifiant d’une suggestion supprimée peut aussi renvoyer ses nouvelles traces. En usage normal, l’en-tête supprimé disparaît de l’écran, ce qui limite ce second cas. [OrderServiceImpl.java, lignes 1572–1577](src/main/java/rest/service/impl/OrderServiceImpl.java#L1572) · [SuggestionImpl.java, lignes 1158–1172 et 2165–2172](src/main/java/rest/service/impl/SuggestionImpl.java#L1158)
- **Faible — La raison affichée peut être périmée ou instable.** Une ligne de vente ouverte ou annulée créée après le retrait suffit à masquer celui-ci, car la « dernière vente » prend le maximum de toutes les lignes sans filtre sur l’en-tête. Deux retraits dans la même seconde peuvent aussi donner un motif différent selon l’ordre SQL, qui ne départage pas les égalités. [SousSeuilADeciderService.java, lignes 102–105 et 137–168](src/main/java/rest/service/impl/SousSeuilADeciderService.java#L137)

**Vérifié sans défaut de trace sur les transferts.** `transformSuggestionToOrder` crée les lignes de commande et retire directement la suggestion, sans appeler le nouveau journal. Les fusions retirent directement leurs en-têtes sources. L’éclatement déplace les lignes vers les nouvelles suggestions. Ces parcours ne créent donc pas de fausse trace de suppression par ce diff. [OrderServiceImpl.java, lignes 1492–1500 et 1749–1778](src/main/java/rest/service/impl/OrderServiceImpl.java#L1492) · [SuggestionImpl.java, lignes 2218–2246, 2320–2344 et 2446–2457](src/main/java/rest/service/impl/SuggestionImpl.java#L2446)

## 4. Ergonomie

- **Moyenne — Sélection persistante, limite silencieuse.** Les identifiants cochés survivent à la pagination et à la recherche. Le compteur du pied porte sur toute la sélection et la case d’en-tête agit sur la page. En cochant cinq pages de 50 et en confirmant « 250 produit(s) », le serveur retient 200 identifiants au maximum, puis le client efface toute la sélection après succès. Les 50 produits restants doivent être retrouvés et recochés. [SousSeuilFenetre.js, lignes 118–159 et 199–228](src/main/webapp/general/app/view/commandemanagement/suggestion/SousSeuilFenetre.js#L118) · [SousSeuilADeciderService.java, lignes 173–182](src/main/java/rest/service/impl/SousSeuilADeciderService.java#L173)
- **Moyenne — Une lecture tardive peut réafficher une ancienne page et réactiver les actions.** Lancer une recherche A, puis une recherche B avant sa réponse suffit. Si A finit en dernier, son callback remplace les lignes, alors que le rendu utilise les filtres et l’offset courants. Pendant un POST, les boutons du pied sont désactivés, mais une réponse de lecture peut reconstruire le pied avec des boutons actifs et permettre une seconde soumission. [SousSeuilFenetre.js, lignes 67–87, 199–234 et 255–298](src/main/webapp/general/app/view/commandemanagement/suggestion/SousSeuilFenetre.js#L67)
- **Faible — Confirmation et clavier.** Le premier clic arme le bouton sans envoi. Le second valide après 400 ms et avant le désarmement prévu à 6 secondes. Changer la sélection ou la durée désarme la confirmation. Entrée lance la recherche et lui rend le focus. Échap ferme la fenêtre. En revanche, après « Suivant » au clavier, le bouton focalisé est détruit par le redessin, sans restitution explicite du focus. Les cases individuelles n’ont pas de libellé accessible associé au produit. [SousSeuilFenetre.js, lignes 53–64, 90–109, 156–195 et 265–308](src/main/webapp/general/app/view/commandemanagement/suggestion/SousSeuilFenetre.js#L156)
- **Faible — Contrôle 1280 × 600 partiel.** La fenêtre fixe de 1180 × 560 tient nominalement dans ce viewport. Le test rapporté observe le cadre et le pied dans leur état initial. Un bouton armé avec un libellé de confirmation plus long ou un message de résultat sur plusieurs lignes n’est pas vérifié dans cet état. [SousSeuilFenetre.js, lignes 18–27 et 169–177](src/main/webapp/general/app/view/commandemanagement/suggestion/SousSeuilFenetre.js#L18) · [vente-theme.css, lignes 3972–3979](src/main/webapp/general/resources/css/vente-theme.css#L3972) · [test-sous-seuil-a-decider-0912.js, lignes 123–126](src/test/e2e/reappro/test-sous-seuil-a-decider-0912.js#L123)

## 5. Test et nettoyage

- **Moyenne — L’oracle reprend la règle SQL de production.** Un même écart métier, par exemple l’exclusion de `passed`, peut faire réussir les deux calculs. Les cinq produits ont un rayon strictement sous le seuil, sans réserve ni code de gestion, et le test lit l’option de la base. Il ne départage donc pas les trois opérateurs à la frontière du seuil. Il ne couvre pas la vente réelle, le diagnostic, le pilotage, les droits, les conflits de statut, une commande reçue, la suppression d’un détail de commande ou la concurrence. La quantité est comparée à la ligne créée par le même calcul métier. [test-sous-seuil-a-decider-0912.js, lignes 30–47, 63–80 et 142–147](src/test/e2e/reappro/test-sous-seuil-a-decider-0912.js#L30)
- **Moyenne — Plusieurs assertions sont plus faibles que leur libellé.** Le test lit le texte après le premier clic sans vérifier à cet instant l’absence de POST. Il compare le premier produit des deux pages sans vérifier la conservation des coches. Après les suppressions, le délai d’attente du compteur est absorbé et aucune assertion ne vérifie ensuite son nouveau texte. [test-sous-seuil-a-decider-0912.js, lignes 103, 127–130 et 187–190](src/test/e2e/reappro/test-sous-seuil-a-decider-0912.js#L103)
- **Élevée sur une base partagée — Le nettoyage peut laisser ou supprimer des données.** Un échec de connexion, de préparation du navigateur ou de `close()` peut sauter la restauration. Le fichier d’état permet une reprise au prochain lancement, donc les données restent modifiées jusque-là. La restauration supprime tout report sur les cinq produits, y compris un report préexistant, ainsi que des traces et des lignes automatiques sur une plage de temps. Elle peut aussi supprimer une suggestion auto vide créée par une autre activité dans cette plage. Une ligne créée par le test puis transférée dans une suggestion devenue `pending` échappe au nettoyage filtré sur `auto`. Enfin, le contrôle `0005` ne vérifie ni les traces, ni les lignes auto, ni `dt_UPDATED` de la fiche modifiée. [test-sous-seuil-a-decider-0912.js, lignes 49–60, 74–94 et 206–213](src/test/e2e/reappro/test-sous-seuil-a-decider-0912.js#L49) · [SousSeuilADeciderService.java, lignes 247–252](src/main/java/rest/service/impl/SousSeuilADeciderService.java#L247)

## 6. Sécurité

- **Élevée — La session suffit pour modifier la fiche d’un produit.** La ressource vérifie la présence d’un utilisateur. Les POST ne vérifient ni un droit métier ni l’appartenance des identifiants à la liste courante. Un utilisateur connecté dont le profil devrait interdire l’édition produit peut faire décocher « suggérable » sur une fiche active hors liste, y compris un produit dont le stock est au-dessus du seuil. L’effet est global pour la fiche. « Reporter » accepte aussi tout produit existant et écrase son report. Le filtre d’onglet contrôle la cohérence de l’utilisateur de session lorsque l’en-tête est fourni, sans contrôle de rôle. [SousSeuilADeciderRessource.java, lignes 42–44 et 78–104](src/main/java/rest/SousSeuilADeciderRessource.java#L78) · [SousSeuilADeciderService.java, lignes 218–256](src/main/java/rest/service/impl/SousSeuilADeciderService.java#L218) · [UtilisateurOngletFilter.java, lignes 40–49](src/main/java/filter/UtilisateurOngletFilter.java#L40)
- **Vérifié sans défaut d’injection sur les deux concaténations demandées.** `tracerCommandeSupprimee` est privée et ses deux appels fournissent des noms de colonne littéraux. L’identifiant et le motif sont liés comme paramètres. Le comparateur SQL est choisi parmi trois littéraux, y compris lorsque la valeur de configuration est inattendue. La recherche, les identifiants du lot et la durée du report sont également liés comme paramètres. [OrderServiceImpl.java, lignes 1210 et 1562–1578](src/main/java/rest/service/impl/OrderServiceImpl.java#L1569) · [SousSeuilADecider.java, lignes 26–35](src/main/java/rest/service/suggestion/SousSeuilADecider.java#L26) · [SousSeuilADeciderService.java, lignes 109–112 et 225–234](src/main/java/rest/service/impl/SousSeuilADeciderService.java#L109)

---

# Reconfirmation point par point (09/12)

Chaque point a été relu dans le code et, quand c'était possible, mesuré sur la copie `clementine` (domain4). N'est
corrigé que ce qu'un contrôle en échec a prouvé.

## Corrigé (contrôle en échec avant, au vert après)

| Point de Codex | Preuve avant correction | Correction |
|---|---|---|
| Une requête envoyée hors de l'écran décide d'un produit qui n'est pas dans la liste (§ 6) | Produit au-dessus de son seuil : fiche décochée « suggérable » et report créé (`traites: 1` deux fois) | `SousSeuilADeciderService.encoreDansLaListe` : les trois actions ne gardent que les produits encore dans la liste ; les autres sont comptés dans `ecartes` et dits au pied |
| « Remettre » rejoue la vente sur un produit déjà resuggéré entre-temps (§ 1) | Même cause | Même correction : le produit sorti de la liste est écarté, sa ligne n'est pas recalculée |
| Diagnostic : le filtre compare le rayon seul, la réserve à part (§ 1) | 1 825 produits listés pour 1 823 selon la règle de la vente (2 produits gérés en réserve, au seuil exact réserve comprise) | `SuggestionImpl.seuilAtteintJpql` : rayon plus réserve si le produit y est géré, avec l'opérateur de l'officine, dans la liste et dans « tout créer » |
| Une lecture en retard réaffiche une ancienne page et réactive les boutons (§ 4) | Deux recherches de suite, la première ralentie : la fenêtre montrait la première (0 ligne) | `SousSeuilFenetre.charger` : seule la dernière lecture lancée dessine ; une action en cours annule les lectures en vol |
| Plus de 200 produits cochés : le surplus est décoché sans être traité (§ 4) | 250 cochés, 200 reportés, pied « Cochez les produits à traiter » | La fenêtre envoie 200 produits, ne décoche que ceux-là et écrit « Les 50 autres restent cochés : relancez pour eux. » |

Test : `src/test/e2e/reappro/test-sous-seuil-a-decider-0912.js`, 31/31. Non-régression rejouée :
`reappro/test-suggestion-nettoyage-0312.js` 18/18, `retours/test-suggestion-reserve.js` 9/9,
`commande/test-effet-ajout-commande-0612.js` 11/11.

## Confirmé, laissé en l'état : à décider

- **Droit métier sur les trois actions (§ 6).** Exact : la session suffit. C'est la règle de tout l'écran des
  suggestions (`SuggestionRessource` ne contrôle aucun privilège, suppression d'une suggestion comprise). Créer un
  privilège est une décision de l'utilisateur ; non fait.
  **Décision de l'utilisateur (09/12) : pas de droit dédié, « comme l'écran », mais on doit savoir qui a décidé.**
  Fait : chaque décision écrit une ligne au journal (`t_event_log`, type « Suggestions de commande », écran
  « Fichier Journal ») avec l'utilisateur, la date, la décision et les produits (liste complète dans le détail).
  Contrôle ajouté au test (0 / 0 / 0 avant, 1 / 1 / 1 après) ; test d'écran 32/32. Le type de journal est repris tel
  quel de la branche `PRES-/suggestions-sous-seuil-0912` (même ligne, même rang).
- **Commande `passed` non reçue, suggestion `pending` ou `commandee` de moins de 15 jours (§ 2).** Voulu : la liste
  montre ce qui n'est « dans aucune suggestion ni commande ». La vente, elle, ne regarde que `is_Process` et `pharma`.
  Sur la copie, une seule commande non reçue (`is_Process`).
- **Report commun à tous les emplacements, pilotage sur l'emplacement de l'officine, ventes des 30 jours tous
  emplacements (§ 2).** Exact. Sans effet sur une officine à un emplacement (cas de la copie) ; à revoir avec un dépôt.
- **Trace manquante par les anciennes pages JSP et la purge de maintenance (§ 3).** Exact : le produit apparaît alors
  avec la raison « Dans aucune suggestion » au lieu de « Commande supprimée ». Il est tout de même listé.
- **Motif « Commande supprimée » pour une seule ligne retirée d'une commande (§ 3).** Exact, libellé approximatif.

## Non retenu

- **Une erreur de trace bloque la suppression (§ 1, élevé).** Même construction que la trace existante des lignes
  retirées (`journaliserRetrait`, même transaction, depuis V6.9.74). La table est posée par Flyway, sans quoi
  l'application ne démarre pas. Aucun échec reproduit ; suppression d'une suggestion et d'une commande jouées à l'écran.
- **Deux stocks actifs au même emplacement, `bool_DECONDITIONNE` nul, `recu` nul (§ 2, § 3).** 0 cas sur la copie.
- **Fenêtre « Produits retirés » qui mélangerait les traces (§ 3).** Il faudrait qu'une commande et une suggestion
  portent le même identifiant ; les identifiants sont tirés à part. Non reproduit.
- **Coût sur le pilotage (§ 1).** Mesuré : compteur en 0,7 s environ sur la copie (1 776 produits). Pas de mesure sur
  une base plus grosse.
- **Nettoyage du test (§ 5).** Le test restaure à son lancement suivant s'il a été interrompu (fichier d'état) ; ses
  reports sont retirés par leur auteur d'essai et leur date. Reste vrai : il modifie cinq fiches réelles d'une copie.

## Relecture du commit du journal (`51b6bbdf6`), le 09/12

Relecture Codex en lecture seule, puis reconfirmation point par point sur la copie `clementine` (domain4).

| Point relevé | Reconfirmation | Suite |
|---|---|---|
| Rang de `SUGGESTION` | Ajouté après `KIT` : aucun rang existant ne bouge ; 0 ligne de type 51 en base avant. | Sans défaut. |
| Description trop longue pour la colonne | `str_DESCRIPTION` est en `varchar(2000)`, `str_DETAIL` en `text` : la description (1 700 + libellé) tient. | Non retenu. |
| Lecture des noms dans la transaction de la décision | Lecture de `t_famille` par clé : si elle échoue, la base ne répond plus et la décision échouerait de toute façon. Aucun essai ne le reproduit. | Laissé en l'état. |
| Trace validée alors que la décision est annulée ensuite | Propre à l'écriture en transaction séparée, comme pour les retraits de lignes. Aucun essai ne le reproduit. | Laissé en l'état, consigné. |
| « Remettre » : produit attribué à tort après une vente simultanée | La liste écarte déjà les produits en suggestion automatique, et la base est en lecture répétable : la vente d'un autre poste n'est pas vue dans la transaction. | Non retenu. |
| « Reporter » : produits cités alors que l'écriture rend zéro | Les fiches ne sont jamais supprimées ; l'écriture ne rend zéro que si le même report existe déjà à la même seconde, et le produit est alors bien reporté. | Non retenu. |
| Lenteur | Une seule lecture groupée pour 200 produits. | Sans défaut. |
| Contrôle du journal trop lâche dans le test | Exact : ni le type, ni le détail, ni la table n'étaient contrôlés, et rien ne vérifiait le retrait des lignes. | Corrigé : type 51, table, détail et forme « nom (CIP) » contrôlés ; contrôle final « aucune ligne de journal du test ne reste ». Test 33/33. |
| Nettoyage du test : lignes d'un autre onglet du même compte | Les tests d'écran passent un par un sur un domaine ; le compte d'essai ne sert qu'à eux. | Non retenu. |
| Balisage d'un nom de produit interprété par « Fichier Journal » | Exact dans le lecteur (`logGrid.js`, ligne 121 : description non encodée), pour tous les types de journal et depuis avant ce commit. Sur `clementine` : aucun nom de produit ne contient « < » ; 53 contiennent « & ». | Hors de ce commit : à corriger dans le lecteur du journal, avec son test. Signalé. |

Non-régression rejouée sur `51b6bbdf6` : nettoyage des suggestions 18/18, suggestion et réserve 9/9, ajout en commande 11/11.

## « Fichier Journal » : textes affichés mot pour mot (09/12)

Suite au point signalé ci-dessus. Test d'écran `src/test/e2e/journal/test-description-encodee-0912.js` (1280 × 600,
menu « Fichier Journal », période, poste, « Rechercher », liste des postes ouverte par sa flèche).

- **Description d'une ligne** : avant, 5/8 (le script du nom piégé partait à l'affichage) ; après encodage dans
  `logGrid.js`, 8/8. Commit `1e5c1aa76`.
- Relecture Codex de cette correction, reconfirmée point par point :

| Point relevé | Reconfirmation | Suite |
|---|---|---|
| Description ancienne qui comptait sur du balisage ou une entité | 0 ligne sur les cinq copies locales (670 000 lignes de journal environ) ; aucun écrivain de ce genre dans le code. | Sans régression. |
| Liste des postes : nom de poste interprété | Exact : le script partait à l'ouverture de la liste (contrôle en échec). Le nom du poste est saisi librement par chacun dans « Ce poste ». | Corrigé (gabarit de la liste encodé). Test 9/9. |
| Colonne « ACTION » d'une ligne sans type | D'abord écarté à tort : l'essai était faussé (la ligne d'essai, mise à jour après son insertion, sortait de la période). Refait avec une ligne sans type posée dès l'insertion : elle s'affiche et son libellé piégé s'exécutait. 1 899 lignes sans type sur `clementine`. | Corrigé (voir plus bas). |
| Colonne « Opérateur » et liste des utilisateurs | Exact : prouvé avec un compte d'essai sans mot de passe au prénom piégé (contrôles en échec, 9/11). | Corrigé à la demande du 09/12 (voir plus bas). |
| Nettoyage du test par préfixe `E2E-ENC-` | Préfixe propre à ce test ; tests lancés un par un. | Non retenu. |

Non-régression du journal après les deux corrections : journal complet 18/18, hauteur 21/21 ; export 10/10 (rejoué
après la première).

### Colonnes « Opérateur » et « ACTION », liste des utilisateurs (09/12)

- Colonne « Opérateur » et liste des utilisateurs : test 9/11 avant, 11/11 après (commit `678f88737`).
- Relecture Codex de ce commit : aucune régression relevée (sélection, filtre par utilisateur, valeur du champ après
  choix, tri, export inchangés). Points reconfirmés :
  - colonne « ACTION » d'une ligne sans type : prouvé (10/12), corrigé, 12/12 ;
  - compte d'essai : sans mot de passe (colonne à `NULL` par défaut), retiré à la fin même si le navigateur est déjà
    fermé ; contrôle final « ni ligne ni compte d'essai ne restent » ;
  - nettoyage par identifiants `E2E-ENC-` : propres à ce test, lancé seul sur son domaine. Non retenu.
- Non-régression après la dernière correction : journal complet 18/18, export 10/10, hauteur 21/21.

### Relecture Codex de l'état final de l'écran (09/12)

Relecture de `logGrid.js` après les quatre commits (`1e5c1aa76`, `21ca67693`, `678f88737`, `7eea91d79`) : aucune
régression de la colonne « ACTION » (tri, filtre par type, libellés accentués, export, alertes), aucun double encodage,
aucun texte libre venu du serveur encore affiché sans encodage. Seule remarque, sur le test : colonnes contrôlées de
façon trop lâche. Corrigé : chaque contrôle lit la cellule de sa colonne sur la ligne voulue, le nom de la liste des
utilisateurs est comparé en entier, et un contrôle vérifie qu'une ligne typée garde le libellé de son type. Test 13/13.
