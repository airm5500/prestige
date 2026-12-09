# Contre-vérification par Codex : liste « Sous seuil, à décider » des suggestions (09/12)

Relecture **en lecture seule** de la branche `PRES-/sous-seuil-a-decider-0912` (partie de
`origin/integration/recette-2026-10-29`, `d791dc7ab` ; un commit, `git diff d791dc7ab HEAD`). Ne rien modifier, ne
rien écrire en base, ne lancer aucun test d'écran ni aucun serveur. Rendre l'avis dans la réponse (il est recopié dans
`RETOUR_CODEX.md`).

## Le besoin

Sur la base d'une officine (08/12), 1 843 produits sous leur seuil n'étaient dans aucune suggestion ni commande. La
suggestion automatique n'est calculée qu'à un mouvement du produit (`SuggestionImpl.makeSuggestionAuto`, à la vente
surtout). Un produit retiré d'une suggestion, ou dont la suggestion ou la commande est supprimée, n'y revient qu'à sa
prochaine vente : jamais s'il est en rupture. Rien ne le montrait.

Décision de l'utilisateur : ne pas remettre ces produits tout seuls en suggestion (la commande gonflerait), mais les
montrer dans une liste à part, avec un compteur sur l'écran des suggestions et une ligne dans la carte Alertes du
pilotage.

## Ce qui a été fait

1. **Requête commune** `rest/service/suggestion/SousSeuilADecider.java` : produit actif, suggérable, non déconditionné,
   seuil renseigné, stock (réserve comprise si le produit y est géré) comparé au seuil selon `KEY_OPTION_SUGGESTION`
   (« < », « <= », « = ») ; exclus : ligne dans une suggestion `auto`, `pending`, `is_Process`, ou `commandee` depuis
   moins de 15 jours ; ligne d'une commande non reçue (`is_Process`, `pharma`, `passed`) ; report en cours.
2. **Service** `rest/service/impl/SousSeuilADeciderService.java` et **REST** `rest/SousSeuilADeciderRessource.java`
   (`v1/sous-seuil` : `compteur`, `liste`, `remettre`, `reporter`, `ne-plus-suggerer` ; 200 produits au plus par
   action). « Remettre » passe par `SuggestionService.proccessSuggetion` (chemin de la vente). La quantité affichée
   vient de `SuggestionImpl.quantiteProposee` (`calcQteReappro`).
3. **Traces** : `SuggestionImpl.deleteSuggestion` copie les lignes dans `t_suggestion_ligne_retiree` (motif
   `SUGGESTION_SUPPRIMEE`, utilisateur de la session) ; `OrderServiceImpl.removeItem` et `removeOrder` y copient les
   lignes d'une commande non reçue (motif `COMMANDE_SUPPRIMEE`, identifiant de la commande dans
   `lg_SUGGESTION_ORDER_ID`).
4. **Migration** `V8.4.1__sous_seuil_a_decider.sql` : table `t_sous_seuil_report`, index par produit sur
   `t_suggestion_ligne_retiree`.
5. **Écran** : `Suggestion_Manager.js` (bouton « Sous seuil, à décider (N) », `majSousSeuil`, délai du « tout créer »
   du diagnostic) ; `SousSeuilFenetre.js` (liste paginée, recherche, trois décisions confirmées dans le bouton, aucun
   message surgissant) ; styles `ss-` dans `vente-theme.css`.
6. **Pilotage** : `PilotageService.produitsVendusSousSeuilSansCommande`, une ligne dans les alertes de l'onglet
   « À suivre ».
7. **Diagnostic existant** : `diagnosticManques` et `creerSuggestionDepuisDiagnostic` suivent l'option de l'officine
   (avant : « <= » en dur, 6 334 lignes au lieu de 1 854 sur une officine réglée sur « < »).

## Test écrit

`src/test/e2e/reappro/test-sous-seuil-a-decider-0912.js` (écran réel, 1280 × 600) : ancien code, échec dès la mise en
place (table et bouton absents) ; nouveau code, 26/26 sur domain4 (copie `clementine`, 1 776 produits listés dont 775
vendus depuis 30 jours).

## Ce qui est demandé

Relire le diff et dire, point par point, avec fichier et ligne :

- **Régressions** : la vente, la suppression d'une suggestion, d'une ligne ou d'une commande, le diagnostic, le
  pilotage peuvent-ils échouer ou changer de résultat à cause de ce diff (transaction, exception, verrou, lenteur) ?
- **Calculs** : la requête commune applique-t-elle la même règle que `makeSuggestionAuto`, `verifierProduitCommande`
  et `verifierProduitDansSuggestion` ? Citer tout cas où un produit que la vente suggérerait manque dans la liste, ou
  l'inverse. Le nombre « remis » de `remettre` peut-il être faux ?
- **Données** : une trace peut-elle être écrite à tort (commande reçue, suggestion transformée en commande par
  `transformSuggestionToOrder`, fusion, éclatement) ou manquer (autres chemins de suppression, anciennes JSP) ? La
  fenêtre « Produits retirés » d'une suggestion peut-elle afficher ces nouvelles traces à tort ?
- **Ergonomie** : confirmation dans le bouton, cases cochées conservées d'une page à l'autre, clavier, fenêtre en
  1280 × 600.
- **Test** : ce que le test d'écran ne couvre pas, ou vérifie mal ; son nettoyage peut-il laisser des données ?
- **Sécurité** : injection (la colonne passée à `tracerCommandeSupprimee`, l'opérateur de l'option), droits.

Pour chaque point : gravité, et le scénario exact qui le montre. Dire aussi ce qui a été vérifié sans défaut.
