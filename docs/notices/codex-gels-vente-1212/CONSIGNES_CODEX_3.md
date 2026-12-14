# Contre-vérification Codex, troisième passe : frappe lente après un ajout d'article (12/12/2026)

Lecture seule. Ne modifie aucun fichier, ne te connecte à aucune base, ne lance ni Payara ni navigateur. Réponds en
français.

Constat de l'utilisateur : depuis le 01/12, les caractères tapés à la caisse s'affichent en retard. Bisection par test
d'écran (`src/test/e2e/gels-vente/test-frappe-affichage-1212.js`, cas C : vente de 12 lignes tapée d'un trait, réglage
VENTE_EFFET_CHARGEMENT=mieux comme aux caisses, Chromium ralenti 4 fois) : premier commit lent `e30748294` (02/12,
ajout sans boîte modale). Avant, la boîte modale avalait les touches frappées pendant l'ajout ; depuis, elles arrivent
au champ mais attendent derrière la réponse de l'ajout, qui faisait 2 à 4 mises en page de tout l'écran.

Correction : `git diff 17d738c65 HEAD -- src/main/webapp` sur la branche `PRES-/gels-vente-1212`.
- `apresAjout` joué par `enUneMiseEnPage` (suspension des mises en page, une seule à la sortie, ajustement de la
  grille ensuite) ;
- dans `addVenteVno` et `addVenteAssuarnce`, le `success` de l'ajout appelle `enUneMiseEnPage(options.succesAjout, …)`,
  `succesAjout` étant l'ancien corps, porté par la configuration de la requête (ExtJS 4.2 passe cette configuration en
  second argument du rappel).
Mesures : touches à plus de 50 ms 11 -> 2 à 4 ; mises en page 281 -> 191 pour 12 ajouts.

À vérifier, avec ligne et scénario, confirmé / suspecté / écarté, gravité, introduit ou préexistant :
1. `options` est-il toujours la configuration d'origine dans ExtJS 4.2 (`Ext.data.Connection.onComplete`,
   `Ext.callback(options.success, options.scope, [response, options])`) ? Cas d'échec réseau, de requête annulée,
   d'option `scope` ?
2. Tout ce que fait le corps sous mises en page suspendues reste-t-il juste : `focusProduitApresAjout`, `selectText`,
   `Ext.MessageBox.show` (ajout refusé), `toastVente`, `autoComputeNetVno`, `fitGridToPanel`, `finCreationVente` /
   `finAjout` (file des scans en attente : un ajout suivant lancé depuis le corps), mesure de tailles (`getHeight`,
   `getViewRegion`) faite pendant la suspension et donc fausse ?
3. Une exception dans le corps : `enUneMiseEnPage` relâche-t-il bien les mises en page (`finally`) ?
4. Autres appelants d'`apresAjout` (ligne ~1818 et autres) : effet du groupement.
5. Le test du cas C mesure-t-il bien le délai touche -> image (rapprochement de chaque caractère avec la dernière
   touche ; touches perdues comptées à part) ? Les plafonds (au plus 5 touches > 50 ms, aucune > 150 ms) séparent-ils
   l'ancien code du nouveau sans faux échec probable ?
6. Touches perdues en début de ligne (les 1 à 3 premiers chiffres du CIP tapés 250 ms après l'Entrée de la quantité),
   présentes aussi le 30/11 : origine probable (champ quantité en lecture seule pendant l'ajout, curseur rendu au
   produit seulement à la réponse ?), à citer avec lignes.
