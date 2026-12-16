# Contre-verification : association sure et « Defaire » dans la reconciliation d'un BL (16/12, suivi point 2)

Branche `PRES-/ferke-suivi-1612`, commits `a6630f6e1` et `7a67451c9`. Diff a relire : `git diff 1ee496227 7a67451c9` (code et tests).
WAR de HEAD deploye sur domain8 (http://localhost:15090/prestige, base providence, copie d'essai).
Tu ne modifies aucun fichier du depot et n'ecris dans aucune base, sauf par les tests ci-dessous. Ne lis aucune
colonne nominative ; n'ouvre pas `D:\CONF\LABOREX\CONF`. Temporaires sous `D:/projet/p3/tmp-codex-1612` uniquement.
Tout test d'ecran passe par `D:/projet/p3/avec-verrou.sh domain8 "codex defaire" <commande>` (un seul a la fois).
Ecris ton retour dans `docs/notices/codex-association-defaire-1612/RETOUR_CODEX.md`.

## Defaut de depart (prouve par `test-association-concurrente-1612.js` sur l'ancien code)
L'association ordinaire d'une ligne non reconnue envoyait deux requetes separees (`PUT produit/update-cip`, puis
`POST commande/reconcilier-ligne`), sans verrou ni marque : la meme ligne associee dans deux onglets entrait deux fois
(7 -> 11 boites) ; deux associations simultanees en perdaient une. Aucune dissociation possible.

## Demande validee par l'utilisateur (« Tout ensemble sans regression »)
- Association sure : une seule fois par ligne, sous verrou, ancienne valeur des codes de la fiche enregistree.
- Bouton « Defaire » : confirmation dans le bouton (second clic), refuse une fois le BL cree.
- Inchanges : associations existantes, choix « Type de code » (ajout, remplacement chez le meme grossiste, CIP),
  regle du 07/12, lignes « a verifier », entree en stock.
- Migration V8.7.4 sans effet sur les associations deja faites.

## Ce qui a ete fait
- `V8.7.4__ligne_import_association.sql` : colonne `association` (TEXT NULL) sur `ligne_import_grossiste`.
- Import : chaque ligne non reconnue porte l'id de sa trace (`LignesCommandeImport.derniereTrace()`, ThreadLocal remis
  a zero a chaque ligne ; `OrderItem.traceId` ; `FileFormaManager.marquerTrace` / `buildItemsJsonArray` ;
  `ImportBlMasseService`). Les dossiers anciens sans `traceId` gardent l'ancien chemin, sans « Defaire ».
- `CommandeServiceImpl.associerLigne` (`POST v1/commande/reconciliation/associer`) : une transaction ; `t_order` et la
  trace `FOR UPDATE` ; refus si la trace a deja un produit ; `ProduitService.updateCodeCip` (meme code qu'avant, il
  rejoint la transaction) ; codes avant / apres (CIP, EAN13, lignes `t_famille_grossiste` du grossiste) ; cumul ;
  la trace recoit produit, ligne de commande et le JSON de l'association.
- `CommandeServiceImpl.defaireLigne` (`POST v1/commande/reconciliation/defaire`) : verrous ; refus si BL cree, si la
  trace n'a pas d'association, si les codes de la fiche ne sont plus ceux laisses par l'association ; codes d'avant
  remis (ligne produit-grossiste creee par l'association supprimee) ; retrait exact (`fileupload.DefaireAssociation`) ;
  trace remise a zero.
- `addLigneReconciliee` (bouton « Creer ») : meme verrou de commande ; si `traceId` est fourni, refus si la ligne est
  deja traitee, et la trace recoit produit et ligne.
- Reouverture (`FileFormaManager.lignesAssociees`, `OrderManager.js`) : les lignes associees reviennent « Associe » avec
  « Defaire ».
- Ecran `ReconciliationPanel.js` : `associerParTrace`, `defaire`, rendu « Associe » + bouton.

## Choix faits (a contester si faux)
- Avec la regle du 07/12 (meme grossiste : le code remplace), deux associations successives au meme produit changent
  le meme code article : seule la plus recente se defait, l'autre est refusee (« defaites d'abord la plus recente »).
- Les UG fusionnees (DPCI) restent sur la trace de la ligne payee ; la trace de la ligne d'UG reste sans produit.
- Une ligne creee par « Creer » n'a pas de « Defaire » (le produit cree reste).

## Tests a rejouer toi-meme (vrais clics), tous sous le verrou de domain8
`import-bl/test-association-defaire-1612.js` (nouveau), `import-bl/test-association-concurrente-1612.js`,
`import-bl/test-codes-contradictoires-1612.js`, `import-bl/test-association-code-grossiste-0712.js`,
`correspondance/test-correspondance-lot5.js`, `retours/test-reconciliation-desactives.js`,
`retours/test-reconciliation-0911.js`, `retours/test-reconciliation-code-produit-1311.js`,
`import-bl/test-analyse-codes-inconnus-0112.js`, `import-bl/test-journal-reconciliation-0712.js`,
`import-bl/test-numero-bl-0112.js`, `import-bl/test-import-bl-masse-0112.js`, `import-bl/test-import-bl-copharmed-1512.js`,
`audits/test-ecran-import-bl-meme-produit.js`, `import-bl/test-ug-filtre-reconciliation-0712.js`,
`import-bl/test-reconciliation-similarites-0312.js`, `import-bl/test-masse-et-creations-0912.js`.
Variables : `BASE=http://localhost:15090/prestige DB_TEST=providence E2E_BASE_LIBRE=1
PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain8 NODE_PATH='D:\outils-e2e\node_modules'
PLAYWRIGHT_BROWSERS_PATH='D:\pw-browsers'`.
Unitaires (JDK 11, `mvn -o -q test -Dtest=...`) : `DefaireAssociationCoherenceTest`, `CodesContradictoiresCoherenceTest`,
`*Correspondance*Test`, `*CodesAlternatifs*Test`, `*Import*Test`, `DecoupageBl*Test`, `*Reception*Test`,
`*Approchee*Test`, `CumulLigne*Test`, `FusionUg*Test` (89). Apres `mvn`, `git checkout --
src/main/java/rest/ProduitRessource.java src/main/java/rest/service/dto/EtatControlBon.java`.
Ergonomie : la fenetre de reconciliation avec une ligne « Associe » + « Defaire » a 1280x600, 1366x768, 1920x1080
(bouton visible, non recouvert, colonne Actions lisible).

## A chercher
- double prise d'une ligne (deux onglets, deux postes, Creer + Associer), perte d'une association simultanee ;
- « Defaire » qui laisse une trace : quantite, UG, montant, prix d'achat, ligne de commande, codes de la fiche, lignes
  produit-grossiste, correspondances ; « Defaire » possible apres creation du BL ;
- regression sur l'ancien chemin (dossiers sans traceId), les lignes a verifier, l'import en masse, les autres modeles ;
- trace mal rattachee (ligne non reconnue qui recoit l'id d'une autre trace) ;
- migration : effet sur les donnees existantes.
Pour chaque point : fichier et ligne, gravite, preuve (test qui echoue ou reproduction). Avis final favorable ou
defavorable a la fusion.
