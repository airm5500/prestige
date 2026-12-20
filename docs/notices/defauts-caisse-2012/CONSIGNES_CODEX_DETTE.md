# Contre-vérification : dette client de −1 F après paiement de la part arrondie (20/12)

Tu relis en **lecture seule**. N'écris rien et ne lance aucune commande qui modifie un fichier ou une base. Réponds en
français, point par point, en citant le fichier et la ligne.

Dossier : `D:\projet\p3\prestige\.claude\worktrees\suspicious-gagarin-fe0945` (branche `PRES-/defauts-caisse-2012`).
Diff de ce point : `git diff 5ff5cdca4..HEAD`. Les quatre premiers points sont déjà contre-vérifiés
(`RETOUR_CODEX.md`) : ils sortent du périmètre.

Tu avais jugé ce défaut réel le 20/12 (`codex.log`, § 7.2, et § 8, ligne « P1 part brute 1 134, affichée et payée
1 135 »).

## Défaut

Le net affiché est la part client arrondie à 5 F (`NumberUtils.arrondiModuloOfNumber`) ; la vente garde la part
brute. À la clôture d'une vente à crédit en mode différé, `SalesServiceImpl.addDiffere` écrivait la dette sous la
forme part brute − montant payé, sans plancher. Si le client verse tout le net affiché, la dette devient négative. La
gestion des différés (`ReglementServiceImpl.getSoldeByClient`) additionne alors cette dette négative, alors que le
relevé des différés la plafonne à 0 (`DETTE_DIFFEREE`).

## Preuve

- e2e `src/test/e2e/caisse/test-dette-arrondi-differe-2012.js` (API de l'écran de vente assurance, mode 4, produits
  choisis par le calcul de l'arrondi, un produit différent par cas). Résultats sur le WAR de la branche avant
  correction (`5ff5cdca4`), domaine 6, base `laborex_v1_db` : **22/31**.
  - Cas A (80 %, 2 boîtes) : 1 484 → 1 485, dette −1.
  - Cas B (60 %, 1 boîte) : 1 548 → 1 550, dette −2.
  - Cas C (70 %, 3 boîtes) : 1 179 → 1 180, dette −1.
  - Pour chaque cas, la gestion des différés montre la dette négative et le relevé montre 0.
  - Témoins verts : D (part brute versée) et E (aucun arrondi).
- Test unitaire `DetteDiffereArrondiTest`, écrit contre le calcul isolé sans changement de comportement (commit
  `59ccee947`) : 2 échecs sur 3, témoins verts.

## Correction

`SalesServiceImpl.detteDiffere` renvoie `Math.max(0, part − payé)`, le même plancher que la clôture d'une vente
modifiée (`ctp.setIntPRICERESTE(Math.max(0, prix - paye - dejaRegle))`).

Résultats après correction :
- e2e : 31/31 ;
- tests voisins de la branche : `test-credit-differe-solde-2012` 18/18, `test-montants-incoherents-cloture-2012` 6/6 ;
- non-régression e2e des différés et des ventes : voir `COMPTE_RENDU.md` ;
- suite unitaire complète : voir `COMPTE_RENDU.md`.

## Cas laissé sans verdict

Cas I : part brute 551, net affiché et versé 550. Il reste 1 F de dette, sans différé de caisse (le reste du
mouvement est 0, car il est inférieur à 5 F). Le relevé et la gestion des différés montrent tous deux 1. Faut-il
l'abandonner ? C'est une règle métier à trancher : aucune correction.

## À vérifier

1. La correction est-elle à la bonne cause, au bon endroit, et complète ? D'autres chemins écrivent-ils une dette
   négative (autres appelants de `addDiffere`, comme la ligne 5953 ; vente au comptant différée ; vente modifiée ;
   tiers payant `int_PRICE_RESTE` ; règlements dans `reglementManager`) ?
2. **Régression** : un montant payé supérieur à la part servait-il quelque part de crédit ou d'avoir au client, que le
   plancher ferait perdre ? Vérifie les lecteurs de `int_PRICE_RESTE` (règlement des différés, soldes, relevés,
   balance, exports).
3. Le test e2e prouve-t-il bien le défaut (préconditions, nettoyage, choix des produits) ? Rejoue-le si tu peux, sans
   écrire en base. Sinon, dis ce que tu n'as pas pu rejouer.
4. Le cas I mérite-t-il un test ou une règle ?

Écris ton retour dans ta réponse, sous la forme : point, avis, gravité, fichier:ligne, test proposé.
