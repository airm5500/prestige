Je vais lire les consignes, puis examiner les quatre journaux pour établir le diagnostic demandé.
exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command 'Get-Content docs/notices/codex-import-bl-horloge-0712/CONSIGNES_CODEX_AUTO.md' in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 329ms:
# Contre-verification par Codex : similarites verifiees d'office a l'ouverture (07/12, suite)

Relecture EN LECTURE SEULE des modifications non commitees de la branche PRES-/import-bl-horloge-0712 (`git diff`).
Ne rien modifier, ne rien ecrire en base, ne lancer aucun test d'ecran ni serveur.

Demande de l'utilisateur : �� Active les similarites automatiques a l'ouverture �� de la fenetre de reconciliation d'un BL.
Mesure prealable (laborex_v1_db, 22 596 produits, seule sous le verrou global) : ~3,5 ms par ligne, 45 lignes 0,18 s,
200 lignes 0,7 s (sans similarites : 4-5 ms quelle que soit la taille).

Modification : `ReconciliationPanel.js`, a l'affichage (`afterrender`), `me.verifier(true)` au lieu de `me.verifier(false)`
(masque �� VǸrification des similaritǸs... �� sur la grille, `verifie = true`, badges vert / �� �? vǸrifier ��, �� Cocher les
conformes �� actif). Le bouton �� VǸrifier les similaritǸs �� reste pour relancer.

Tests :
- `test-ug-filtre-reconciliation-0712.js` : controles ajoutes (verifie sans clic en < 5 s, badges verts A/B/C/E,
  �� Cocher les conformes �� actif) : 39/45 sur l'ancien code (6 echecs), 45/45 apres.
- `test-reconciliation-similarites-0312.js` : l'ouverture attendait l'absence de badges et les boutons inactifs ; il
  attend maintenant les badges de chaque ligne et �� Cocher �� actif / �� CrǸer les produits cochǸs �� inactif : 58/58.
- `retours/test-reconciliation-desactives.js` : attendait l'ancienne fenetre �� code CIP �� (remplacement du CIP),
  supprimee par le point 1 du 07/12 (le code s'ajoute, confirmation dans le bouton). Ajuste : bouton �� Confirmer :
  ajouter le code 9999999 ? �� sans fenetre, sans second clic rien n'est ecrit (CIP et t_famille_grossiste) : 13/13.
- Sans changement : association 20/20, 0911 21/21, 1311 23/23.

Questions : regression possible (reouverture d'une reconciliation sauvegardee, grand BL, erreur serveur pendant la
verification, fenetre fermee avant la reponse, modification de TVA pendant la verification, cases cochees avant la
reponse, creation en masse) ? Les tests prouvent-ils ce qu'ils disent ? Liste numerotee : fichier et ligne, gravite,
introduit ou preexistant, scenario concret. �� aucun point �� s'il n'y a rien.

exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command 'git status --short; git diff --stat; git diff' in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command '$p='"'D:/projet/p3/wars-import-bl-0712/journaux'; foreach("'$n in @('"'ug-ouverture-ref.log','ug-auto.log','0312-auto.log','desac-auto.log')) { Get-Item \""'$p/$n" | Select-Object Name,Length; Get-Content "$p/$n" -Tail 85 }' in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 185ms:
 M src/main/webapp/general/app/view/commandemanagement/bonlivraison/ReconciliationPanel.js
 M src/test/e2e/import-bl/test-reconciliation-similarites-0312.js
 M src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js
 M src/test/e2e/retours/test-reconciliation-desactives.js
warning: in the working copy of 'src/test/e2e/import-bl/test-reconciliation-similarites-0312.js', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js', LF will be replaced by CRLF the next time Git touches it
 .../bonlivraison/ReconciliationPanel.js                   |  6 +++++-
 .../e2e/import-bl/test-reconciliation-similarites-0312.js | 15 ++++++++++-----
 .../e2e/import-bl/test-ug-filtre-reconciliation-0712.js   | 12 ++++++++++++
 src/test/e2e/retours/test-reconciliation-desactives.js    | 12 ++++++++----
 4 files changed, 35 insertions(+), 10 deletions(-)
warning: in the working copy of 'src/test/e2e/import-bl/test-reconciliation-similarites-0312.js', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js', LF will be replaced by CRLF the next time Git touches it
diff --git a/src/main/webapp/general/app/view/commandemanagement/bonlivraison/ReconciliationPanel.js b/src/main/webapp/general/app/view/commandemanagement/bonlivraison/ReconciliationPanel.js
index f22231cb2..e1e376523 100644
--- a/src/main/webapp/general/app/view/commandemanagement/bonlivraison/ReconciliationPanel.js
+++ b/src/main/webapp/general/app/view/commandemanagement/bonlivraison/ReconciliationPanel.js
@@ -108,8 +108,12 @@ Ext.define('testextjs.view.commandemanagement.bonlivraison.ReconciliationPanel',
 
         me.callParent();
         me.updateScore();
+        /*
+         * retours du 07/12 : similarites verifiees d'office a l'ouverture (mesure sur 22 596 produits : ~3,5 ms par
+         * ligne, 45 lignes 0,18 s, 200 lignes 0,7 s). Le bouton « Vérifier les similarités » reste pour relancer.
+         */
         me.on('afterrender', function () {
-            me.verifier(false);
+            me.verifier(true);
         }, me, {single: true});
     },
 
diff --git a/src/test/e2e/import-bl/test-reconciliation-similarites-0312.js b/src/test/e2e/import-bl/test-reconciliation-similarites-0312.js
index ad46fa7e3..b2681e477 100644
--- a/src/test/e2e/import-bl/test-reconciliation-similarites-0312.js
+++ b/src/test/e2e/import-bl/test-reconciliation-similarites-0312.js
@@ -8,7 +8,7 @@
  * Rapprochement fichier / reponse de l'import / colonne TVA de l'ecran, ligne par ligne.
  * Ecran DPCI :
  *  - a l'ouverture : point d'exclamation sur les lignes incompletes (TVA inconnue, prix nuls) ;
- *  - « Vérifier les similarités » : vert / « À vérifier » selon le cas attendu de chaque ligne ;
+ *  - similarites verifiees d'office a l'ouverture (07/12), puis « Vérifier les similarités » : vert / « À vérifier » ;
  *  - filtre « Produits corrects » / « Produits avec « ! » » ;
  *  - « Créer » d'une ligne : la TVA du fichier est proposee (TVA 9), le produit est cree (reference) ;
  *  - TVA choisie dans la ligne (liste) : le point d'exclamation disparait, la case apparait ;
@@ -199,15 +199,20 @@ function dpci(L, bl) {
     const corps = await importer(ecrire('dpci', dpci(L, 'BLZZE2E0312')), 'DPCI', 'DPCI');
     const commande = corps.orderId;
     ok('Import DPCI : 8 lignes non reconnues', (corps.nonReconnus || []).length === 8, JSON.stringify(corps).slice(0, 300));
+    /* retours du 07/12 : les similarites sont verifiees d'office a l'ouverture, sans clic */
+    ok('Ouverture : similarités vérifiées sans clic (moins de 5 s)',
+      await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, await fenetre(), { timeout: 5000 }).then(() => true).catch(() => false));
+    await p.waitForTimeout(500);
     let g = await etatGrille();
     for (const [i, l] of L.entries()) {
       const e = g[i] || {};
-      ok(`Ouverture, ligne ${i + 1} (${l.code}) : fichier = écran (code, prix, TVA « ${l.tva} »), « ! » ${l.inc ? 'affiché' : 'absent'}`,
-        e.cip === l.code && Number(e.pa) === l.pa && Number(e.pv) === l.pv && (e.tvaId || null) === l.tvaId && e.inc === l.inc && !e.caseVisible && !e.vert && !e.rouge,
+      ok(`Ouverture, ligne ${i + 1} (${l.code}) : fichier = écran (code, prix, TVA « ${l.tva} »), « ! » ${l.inc ? 'affiché' : 'absent'}, ${l.sim === 'vert' ? 'badge vert' : 'badge « À vérifier »'} sans clic`,
+        e.cip === l.code && Number(e.pa) === l.pa && Number(e.pv) === l.pv && (e.tvaId || null) === l.tvaId && e.inc === l.inc
+          && e.vert === (l.sim === 'vert') && e.rouge === (l.sim === 'rouge') && e.caseVisible === !l.inc && !e.coche,
         JSON.stringify(e));
     }
-    ok('Avant la vérification : « Cocher les conformes » et « Créer les produits cochés » inactifs',
-      await p.evaluate((id) => Ext.getCmp(id).down('#btnCocher').isDisabled() && Ext.getCmp(id).down('#btnCreerMasse').isDisabled(), await fenetre()));
+    ok('Ouverture : « Cocher les conformes » actif, « Créer les produits cochés » inactif (rien de coché)',
+      await p.evaluate((id) => !Ext.getCmp(id).down('#btnCocher').isDisabled() && Ext.getCmp(id).down('#btnCreerMasse').isDisabled(), await fenetre()));
 
     /* bouton « Vérifier les similarites » */
     await bouton('Vérifier les similarités').click();
diff --git a/src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js b/src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js
index 5374fe3c9..44cbb1b51 100644
--- a/src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js
+++ b/src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js
@@ -149,6 +149,18 @@ const dpci = (L, bl) => L.map((l, i) => [i + 1, l.des, l.code, l.pa.toFixed(1),
         r.length === 1 && r[0].qte === String(P[k].payees) && r[0].ug === String(P[k].ug) && /En attente/.test(r[0].statut) && r[0].inc === P[k].inc, JSON.stringify(r));
     }
 
+    /* ---------- retours du 07/12 : similarites verifiees d'office a l'ouverture, sans clic ---------- */
+    const t0 = Date.now();
+    const verifieSeul = await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetre_id, { timeout: 5000 }).then(() => true).catch(() => false);
+    ok(`Ouverture : similarités vérifiées sans clic, en moins de 5 s (${Date.now() - t0} ms après l'affichage)`, verifieSeul);
+    await p.waitForTimeout(500);
+    g = await affichees();
+    for (const k of ['A', 'B', 'C', 'E']) {
+      const r = g.find((x) => x.cip === P[k].code) || {};
+      ok(`Ouverture sans clic, ${k} : badge vert affiché`, r.vert === true, JSON.stringify(r));
+    }
+    ok('Ouverture sans clic : « Cocher les conformes » actif', await p.evaluate((id) => !Ext.getCmp(id).down('#btnCocher').isDisabled(), fenetre_id));
+
     /* ---------- point 2 : filtres, lignes affichees ---------- */
     await bouton('Vérifier les similarités').click();
     await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetre_id, { timeout: 60000 });
diff --git a/src/test/e2e/retours/test-reconciliation-desactives.js b/src/test/e2e/retours/test-reconciliation-desactives.js
index 5e2fbbe1e..5c3a0263d 100644
--- a/src/test/e2e/retours/test-reconciliation-desactives.js
+++ b/src/test/e2e/retours/test-reconciliation-desactives.js
@@ -62,11 +62,15 @@ const remettre = () => q(`UPDATE t_famille SET str_STATUT = 'enable' WHERE lg_FA
     ok('Associer : le bouton propose d\'activer le produit (sans fenêtre)', /activer/.test(arme.texte) && !arme.boite, JSON.stringify(arme));
     await p.waitForTimeout(600);
     await p.locator('.x-window .x-btn').filter({ visible: true, hasText: /activer/ }).first().click();
-    await p.waitForFunction(() => Ext.MessageBox.isVisible() && /code CIP/.test(Ext.MessageBox.msg.getEl().dom.innerHTML), null, { timeout: 10000 }).catch(() => {});
+    /* retours du 07/12, point 1 : le code du BL (7 caracteres) s'AJOUTE au produit, qui a deja un autre CIP ; la
+       confirmation se fait dans le bouton « Associer » (plus de fenetre « code CIP »). Le test ne confirme pas. */
+    await p.waitForFunction(() => /ajouter le code/.test(Ext.ComponentQuery.query('#btnAssocier')[0].getText()), null, { timeout: 10000 }).catch(() => {});
     ok('Produit activé en base', q(`SELECT str_STATUT FROM t_famille WHERE lg_FAMILLE_ID = '${ID}'`) === 'enable');
-    ok('L\'association se poursuit (confirmation du code)', await p.evaluate(() => Ext.MessageBox.isVisible() && /code CIP/.test(Ext.MessageBox.msg.getEl().dom.innerHTML)));
-    await p.evaluate(() => Ext.MessageBox.down('button[itemId=no]').btnEl.dom.click());
-    ok('CIP du produit inchangé (association refusée)', q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${ID}'`) === CIP);
+    const suite = await p.evaluate(() => ({ texte: Ext.ComponentQuery.query('#btnAssocier')[0].getText(), boite: Ext.MessageBox.isVisible() }));
+    ok('L\'association se poursuit : le bouton demande d\'ajouter le code 9999999 (sans fenêtre)', /^Confirmer : ajouter le code 9999999 \?$/.test(suite.texte) && !suite.boite, JSON.stringify(suite));
+    await p.waitForTimeout(3500);
+    ok('Sans second clic : CIP du produit inchangé', q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${ID}'`) === CIP);
+    ok('Sans second clic : aucun code 9999999 chez un grossiste', q("SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE = '9999999'") === '0');
     ok('Aucune erreur de page', err.length === 0, err.join(' | '));
   } catch (e) {
     ok('deroulement', false, e.stack);

 succeeded in 355ms:

Name                 Length
----                 ------
ug-ouverture-ref.log   6138
PASS  PrǸconditions : grossiste DPCI, famille par dǸfaut  [51217123242587374880]
PASS  Import : 9 lignes, 5 produits inconnus, chacun une seule fois dans la liste  [[["9974873",10,1],["9912526",3,2],["9977304",4,0],["9949011",0,5],["9979966",2,3]]]
PASS  RǸponse de l'import, A (ZZE2E UG DICLO SUPPO 100MG BT10) : 10 payǸes, 1 UG, PA 1506  [[{"ug":1,"ligne":1,"prixAchat":1506,"cmde":10,"codeTvaId":"1","libelle":"ZZE2E UG DICLO SUPPO 100MG BT10","cmdeL":10,"facture":"","cip":"9974873","prixUn":2305,"tva":0}]]
PASS  RǸponse de l'import, B (ZZE2E UG BRAVO SIROP 125ML) : 3 payǸes, 2 UG, PA 800  [[{"ug":2,"ligne":4,"prixAchat":800,"cmde":3,"codeTvaId":"2","libelle":"ZZE2E UG BRAVO SIROP 125ML","cmdeL":3,"facture":"","cip":"9912526","prixUn":1100,"tva":18}]]
PASS  RǸponse de l'import, C (ZZE2E UG CHARLIE CPR B30) : 4 payǸes, 0 UG, PA 505  [[{"ug":0,"ligne":5,"prixAchat":505,"cmde":4,"codeTvaId":"3","libelle":"ZZE2E UG CHARLIE CPR B30","cmdeL":4,"facture":"","cip":"9977304","prixUn":705,"tva":9}]]
PASS  RǸponse de l'import, D (ZZE2E UG DELTA GEL 50G) : 0 payǸes, 5 UG, PA 0  [[{"ug":5,"ligne":6,"prixAchat":0,"cmde":5,"codeTvaId":"1","libelle":"ZZE2E UG DELTA GEL 50G","cmdeL":0,"facture":"","cip":"9949011","prixUn":0,"tva":0}]]
PASS  RǸponse de l'import, E (ZZE2E UG ECHO GOUTTES) : 2 payǸes, 3 UG, PA 1200  [[{"ug":3,"ligne":7,"prixAchat":1200,"cmde":2,"codeTvaId":"2","libelle":"ZZE2E UG ECHO GOUTTES","cmdeL":2,"facture":"","cip":"9979966","prixUn":1540,"tva":18}]]
PASS  �%cran �� l'ouverture, A : une ligne, �� QtǸ liv. �� 10, UG 1, �� En attente ��  [[{"cip":"9974873","qte":"10","ug":"1","statut":"�?� En attente","inc":false,"vert":false}]]
PASS  �%cran �� l'ouverture, B : une ligne, �� QtǸ liv. �� 3, UG 2, �� En attente ��  [[{"cip":"9912526","qte":"3","ug":"2","statut":"�?� En attente","inc":false,"vert":false}]]
PASS  �%cran �� l'ouverture, C : une ligne, �� QtǸ liv. �� 4, UG 0, �� En attente ��  [[{"cip":"9977304","qte":"4","ug":"0","statut":"�?� En attente","inc":false,"vert":false}]]
PASS  �%cran �� l'ouverture, D : une ligne, �� QtǸ liv. �� 0, UG 5, �� En attente ��, �� ! ��  [[{"cip":"9949011","qte":"0","ug":"5","statut":"�?� En attente","inc":true,"vert":false}]]
PASS  �%cran �� l'ouverture, E : une ligne, �� QtǸ liv. �� 2, UG 3, �� En attente ��  [[{"cip":"9979966","qte":"2","ug":"3","statut":"�?� En attente","inc":false,"vert":false}]]
FAIL  Ouverture : similaritǸs vǸrifiǸes sans clic, en moins de 5 s (5006 ms apr��s l'affichage)
FAIL  Ouverture sans clic, A : badge vert affichǸ  [{"cip":"9974873","qte":"10","ug":"1","statut":"�?� En attente","inc":false,"vert":false}]
FAIL  Ouverture sans clic, B : badge vert affichǸ  [{"cip":"9912526","qte":"3","ug":"2","statut":"�?� En attente","inc":false,"vert":false}]
FAIL  Ouverture sans clic, C : badge vert affichǸ  [{"cip":"9977304","qte":"4","ug":"0","statut":"�?� En attente","inc":false,"vert":false}]
FAIL  Ouverture sans clic, E : badge vert affichǸ  [{"cip":"9979966","qte":"2","ug":"3","statut":"�?� En attente","inc":false,"vert":false}]
FAIL  Ouverture sans clic : �� Cocher les conformes �� actif
PASS  Filtre, clic 1 �� Produit avec �� ! �� �� : lignes affichǸes D  [["9949011"]]
PASS  Filtre, clic 2 �� Produit correct �� : lignes affichǸes A, B, C, E  [["9974873","9912526","9977304","9979966"]]
PASS  Filtre, clic 3 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9974873","9912526","9977304","9949011","9979966"]]
PASS  Filtre, clic 4 �� Produit correct �� : lignes affichǸes A, B, C, E  [["9974873","9912526","9977304","9979966"]]
PASS  Filtre, clic 5 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9974873","9912526","9977304","9949011","9979966"]]
PASS  Filtre, clic 6 �� Produit avec �� ! �� �� : lignes affichǸes D  [["9949011"]]
PASS  Filtre, clic 7 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9974873","9912526","9977304","9949011","9979966"]]
PASS  Filtre, clic 8 �� Produit correct �� : lignes affichǸes A, B, C, E  [["9974873","9912526","9977304","9979966"]]
PASS  Filtre, clic 9 �� Produit avec �� ! �� �� : lignes affichǸes D  [["9949011"]]
PASS  Filtre, clic 10 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9974873","9912526","9977304","9949011","9979966"]]
PASS  Filtre, clic 11 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9974873","9912526","9977304","9949011","9979966"]]
PASS  CrǸation en masse : 4 rǸussies, 0 Ǹchec  [CrǸation en masse : 4 rǸussies, 0 Ǹchec.]
PASS  Apr��s la crǸation en masse, clic 1 �� Produit correct �� : lignes affichǸes A, B, C, E  [["9974873","9912526","9977304","9979966"]]
PASS  Apr��s la crǸation en masse, clic 2 �� Produit avec �� ! �� �� : lignes affichǸes D  [["9949011"]]
PASS  Apr��s la crǸation en masse, clic 3 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9974873","9912526","9977304","9949011","9979966"]]
PASS  Apr��s la crǸation en masse, clic 4 �� Produit correct �� : lignes affichǸes A, B, C, E  [["9974873","9912526","9977304","9979966"]]
PASS  Apr��s la crǸation en masse, clic 5 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9974873","9912526","9977304","9949011","9979966"]]
PASS  Apr��s la crǸation : A, B, C, E �� CrǸǸ ��, D �� En attente ��  [[["9974873","�os CrǸǸ"],["9912526","�os CrǸǸ"],["9977304","�os CrǸǸ"],["9949011","�?� En attente"],["9979966","�os CrǸǸ"]]]
PASS  Bilan : un seul produit par code crǸǸ (A, B, C, E), aucun pour D
PASS  Bilan : 4 lignes de commande, rien d'autre
PASS  Ligne de commande A : 10 payǸes, 1 UG, PA 1506, montant 15060 (UG non facturǸes)  [1|10|1|1506|15060]
PASS  Ligne de commande B : 3 payǸes, 2 UG, PA 800, montant 2400 (UG non facturǸes)  [1|3|2|800|2400]
PASS  Ligne de commande C : 4 payǸes, 0 UG, PA 505, montant 2020 (UG non facturǸes)  [1|4|0|505|2020]
PASS  Ligne de commande E : 2 payǸes, 3 UG, PA 1200, montant 2400 (UG non facturǸes)  [1|2|3|1200|2400]
PASS  RǸconciliation rouverte : D seule, une fois, 0 payǸe et 5 UG  [[["9949011",0,5]]]
PASS  Aucune erreur JavaScript  []
PASS  Remise en Ǹtat : produits, commandes, traces d'import, numǸro de commande

39/45 �?" 6 constat(s) reproduit(s) ou precondition(s) en echec
code 1
ug-auto.log            6071
PASS  PrǸconditions : grossiste DPCI, famille par dǸfaut  [51217123242587374880]
PASS  Import : 9 lignes, 5 produits inconnus, chacun une seule fois dans la liste  [[["9978409",10,1],["9942311",3,2],["9980803",4,0],["9985677",0,5],["9929506",2,3]]]
PASS  RǸponse de l'import, A (ZZE2E UG DICLO SUPPO 100MG BT10) : 10 payǸes, 1 UG, PA 1506  [[{"ug":1,"ligne":1,"prixAchat":1506,"cmde":10,"codeTvaId":"1","libelle":"ZZE2E UG DICLO SUPPO 100MG BT10","cmdeL":10,"facture":"","cip":"9978409","prixUn":2305,"tva":0}]]
PASS  RǸponse de l'import, B (ZZE2E UG BRAVO SIROP 125ML) : 3 payǸes, 2 UG, PA 800  [[{"ug":2,"ligne":4,"prixAchat":800,"cmde":3,"codeTvaId":"2","libelle":"ZZE2E UG BRAVO SIROP 125ML","cmdeL":3,"facture":"","cip":"9942311","prixUn":1100,"tva":18}]]
PASS  RǸponse de l'import, C (ZZE2E UG CHARLIE CPR B30) : 4 payǸes, 0 UG, PA 505  [[{"ug":0,"ligne":5,"prixAchat":505,"cmde":4,"codeTvaId":"3","libelle":"ZZE2E UG CHARLIE CPR B30","cmdeL":4,"facture":"","cip":"9980803","prixUn":705,"tva":9}]]
PASS  RǸponse de l'import, D (ZZE2E UG DELTA GEL 50G) : 0 payǸes, 5 UG, PA 0  [[{"ug":5,"ligne":6,"prixAchat":0,"cmde":5,"codeTvaId":"1","libelle":"ZZE2E UG DELTA GEL 50G","cmdeL":0,"facture":"","cip":"9985677","prixUn":0,"tva":0}]]
PASS  RǸponse de l'import, E (ZZE2E UG ECHO GOUTTES) : 2 payǸes, 3 UG, PA 1200  [[{"ug":3,"ligne":7,"prixAchat":1200,"cmde":2,"codeTvaId":"2","libelle":"ZZE2E UG ECHO GOUTTES","cmdeL":2,"facture":"","cip":"9929506","prixUn":1540,"tva":18}]]
PASS  �%cran �� l'ouverture, A : une ligne, �� QtǸ liv. �� 10, UG 1, �� En attente ��  [[{"cip":"9978409","qte":"10","ug":"1","statut":"�?� En attente","inc":false,"vert":true}]]
PASS  �%cran �� l'ouverture, B : une ligne, �� QtǸ liv. �� 3, UG 2, �� En attente ��  [[{"cip":"9942311","qte":"3","ug":"2","statut":"�?� En attente","inc":false,"vert":true}]]
PASS  �%cran �� l'ouverture, C : une ligne, �� QtǸ liv. �� 4, UG 0, �� En attente ��  [[{"cip":"9980803","qte":"4","ug":"0","statut":"�?� En attente","inc":false,"vert":true}]]
PASS  �%cran �� l'ouverture, D : une ligne, �� QtǸ liv. �� 0, UG 5, �� En attente ��, �� ! ��  [[{"cip":"9985677","qte":"0","ug":"5","statut":"�?� En attente","inc":true,"vert":true}]]
PASS  �%cran �� l'ouverture, E : une ligne, �� QtǸ liv. �� 2, UG 3, �� En attente ��  [[{"cip":"9929506","qte":"2","ug":"3","statut":"�?� En attente","inc":false,"vert":true}]]
PASS  Ouverture : similaritǸs vǸrifiǸes sans clic, en moins de 5 s (4 ms apr��s l'affichage)
PASS  Ouverture sans clic, A : badge vert affichǸ  [{"cip":"9978409","qte":"10","ug":"1","statut":"�?� En attente","inc":false,"vert":true}]
PASS  Ouverture sans clic, B : badge vert affichǸ  [{"cip":"9942311","qte":"3","ug":"2","statut":"�?� En attente","inc":false,"vert":true}]
PASS  Ouverture sans clic, C : badge vert affichǸ  [{"cip":"9980803","qte":"4","ug":"0","statut":"�?� En attente","inc":false,"vert":true}]
PASS  Ouverture sans clic, E : badge vert affichǸ  [{"cip":"9929506","qte":"2","ug":"3","statut":"�?� En attente","inc":false,"vert":true}]
PASS  Ouverture sans clic : �� Cocher les conformes �� actif
PASS  Filtre, clic 1 �� Produit avec �� ! �� �� : lignes affichǸes D  [["9985677"]]
PASS  Filtre, clic 2 �� Produit correct �� : lignes affichǸes A, B, C, E  [["9978409","9942311","9980803","9929506"]]
PASS  Filtre, clic 3 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9978409","9942311","9980803","9985677","9929506"]]
PASS  Filtre, clic 4 �� Produit correct �� : lignes affichǸes A, B, C, E  [["9978409","9942311","9980803","9929506"]]
PASS  Filtre, clic 5 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9978409","9942311","9980803","9985677","9929506"]]
PASS  Filtre, clic 6 �� Produit avec �� ! �� �� : lignes affichǸes D  [["9985677"]]
PASS  Filtre, clic 7 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9978409","9942311","9980803","9985677","9929506"]]
PASS  Filtre, clic 8 �� Produit correct �� : lignes affichǸes A, B, C, E  [["9978409","9942311","9980803","9929506"]]
PASS  Filtre, clic 9 �� Produit avec �� ! �� �� : lignes affichǸes D  [["9985677"]]
PASS  Filtre, clic 10 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9978409","9942311","9980803","9985677","9929506"]]
PASS  Filtre, clic 11 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9978409","9942311","9980803","9985677","9929506"]]
PASS  CrǸation en masse : 4 rǸussies, 0 Ǹchec  [CrǸation en masse : 4 rǸussies, 0 Ǹchec.]
PASS  Apr��s la crǸation en masse, clic 1 �� Produit correct �� : lignes affichǸes A, B, C, E  [["9978409","9942311","9980803","9929506"]]
PASS  Apr��s la crǸation en masse, clic 2 �� Produit avec �� ! �� �� : lignes affichǸes D  [["9985677"]]
PASS  Apr��s la crǸation en masse, clic 3 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9978409","9942311","9980803","9985677","9929506"]]
PASS  Apr��s la crǸation en masse, clic 4 �� Produit correct �� : lignes affichǸes A, B, C, E  [["9978409","9942311","9980803","9929506"]]
PASS  Apr��s la crǸation en masse, clic 5 �� Tou �� : lignes affichǸes A, B, C, D, E  [["9978409","9942311","9980803","9985677","9929506"]]
PASS  Apr��s la crǸation : A, B, C, E �� CrǸǸ ��, D �� En attente ��  [[["9978409","�os CrǸǸ"],["9942311","�os CrǸǸ"],["9980803","�os CrǸǸ"],["9985677","�?� En attente"],["9929506","�os CrǸǸ"]]]
PASS  Bilan : un seul produit par code crǸǸ (A, B, C, E), aucun pour D
PASS  Bilan : 4 lignes de commande, rien d'autre
PASS  Ligne de commande A : 10 payǸes, 1 UG, PA 1506, montant 15060 (UG non facturǸes)  [1|10|1|1506|15060]
PASS  Ligne de commande B : 3 payǸes, 2 UG, PA 800, montant 2400 (UG non facturǸes)  [1|3|2|800|2400]
PASS  Ligne de commande C : 4 payǸes, 0 UG, PA 505, montant 2020 (UG non facturǸes)  [1|4|0|505|2020]
PASS  Ligne de commande E : 2 payǸes, 3 UG, PA 1200, montant 2400 (UG non facturǸes)  [1|2|3|1200|2400]
PASS  RǸconciliation rouverte : D seule, une fois, 0 payǸe et 5 UG  [[["9985677",0,5]]]
PASS  Aucune erreur JavaScript  []
PASS  Remise en Ǹtat : produits, commandes, traces d'import, numǸro de commande

45/45 OK
code 0
0312-auto.log         14150
PASS  PrǸconditions : grossistes, codes TVA 0 / 9 / 18, produits de rǸfǸrence, famille par dǸfaut  [{"G":{"DPCI":"51217123242587374880","LABOREX":"51217123167082947316","TEDIS":"51217123531215794892","COPHARMED":"51217123424022365243"},"TVA":{"0":"1","9":"3","18":"2"},"P1":["4290004","AIGUILLE PONCTION ORDINAIRE CH22"],"P2":["3230373","LOPRESSOR LP 200 CPR BTE 30"]}]
PASS  UBIPHARM 9938670 : fichier �� 18.0 �� ��' rǸponse 2 = Ǹcran �� TVA 18 ��  [{"r":{"cip":"9938670","libelle":"ZZE2E UBI UN","cmde":2,"cmdeL":2,"prixAchat":700,"prixUn":950,"ug":0,"tva":18,"codeTvaId":"2","facture":"FZZE2E","ligne":1},"e":{"rang":0,"cip":"9938670","libelle":"ZZE2E UBI UN","pa":700,"pv":950,"statut":"pending","tvaId":"2","tvaTexte":"TVA 18","vert":true,"rouge":false,"inc":false,"caseVisible":true,"coche":false}}]
PASS  UBIPHARM 9996106 : fichier �� 9.0 �� ��' rǸponse 3 = Ǹcran �� TVA 9 ��  [{"r":{"cip":"9996106","libelle":"ZZE2E UBI DEUX","cmde":3,"cmdeL":3,"prixAchat":713,"prixUn":967,"ug":0,"tva":9,"codeTvaId":"3","facture":"FZZE2E","ligne":2},"e":{"rang":1,"cip":"9996106","libelle":"ZZE2E UBI DEUX","pa":713,"pv":967,"statut":"pending","tvaId":"3","tvaTexte":"TVA 9","vert":true,"rouge":false,"inc":false,"caseVisible":true,"coche":false}}]
PASS  UBIPHARM 9952356 : fichier �� abc �� ��' rǸponse TVA vide = Ǹcran �� ? ��, �� ! ��  [{"r":{"cip":"9952356","libelle":"ZZE2E UBI TROIS","cmde":4,"cmdeL":4,"prixAchat":726,"prixUn":984,"ug":0,"tva":null,"codeTvaId":null,"facture":"FZZE2E","ligne":3},"e":{"rang":2,"cip":"9952356","libelle":"ZZE2E UBI TROIS","pa":726,"pv":984,"statut":"pending","tvaId":null,"tvaTexte":"?","vert":true,"rouge":false,"inc":true,"caseVisible":false,"coche":false}}]
PASS  TEDIS 9927099 : fichier �� 18 �� ��' rǸponse 2 = Ǹcran �� TVA 18 ��, �� ! ��  [{"r":{"cip":"9927099","libelle":"","cmde":0,"cmdeL":1,"prixAchat":400,"prixUn":600,"ug":0,"tva":18,"codeTvaId":"2","facture":"","ligne":1},"e":{"rang":0,"cip":"9927099","libelle":"","pa":400,"pv":600,"statut":"pending","tvaId":"2","tvaTexte":"TVA 18","vert":true,"rouge":false,"inc":true,"caseVisible":false,"coche":false}}]
PASS  TEDIS 9976171 : fichier �� 0 �� ��' rǸponse 1 = Ǹcran �� TVA 0 ��, �� ! ��  [{"r":{"cip":"9976171","libelle":"","cmde":0,"cmdeL":2,"prixAchat":407,"prixUn":609,"ug":0,"tva":0,"codeTvaId":"1","facture":"","ligne":2},"e":{"rang":1,"cip":"9976171","libelle":"","pa":407,"pv":609,"statut":"pending","tvaId":"1","tvaTexte":"TVA 0","vert":true,"rouge":false,"inc":true,"caseVisible":false,"coche":false}}]
PASS  TEDIS 9946970 : fichier �� 9 �� ��' rǸponse 3 = Ǹcran �� TVA 9 ��, �� ! ��  [{"r":{"cip":"9946970","libelle":"","cmde":0,"cmdeL":3,"prixAchat":414,"prixUn":618,"ug":0,"tva":9,"codeTvaId":"3","facture":"","ligne":3},"e":{"rang":2,"cip":"9946970","libelle":"","pa":414,"pv":618,"statut":"pending","tvaId":"3","tvaTexte":"TVA 9","vert":true,"rouge":false,"inc":true,"caseVisible":false,"coche":false}}]
PASS  COPHARMED 9942461 : fichier �� (pas de TVA) �� ��' rǸponse TVA vide = Ǹcran �� ? ��, �� ! ��  [{"r":{"cip":"9942461","libelle":"ZZE2E COPH UN","cmde":2,"cmdeL":2,"prixAchat":800,"prixUn":1100,"ug":0,"tva":null,"codeTvaId":null,"facture":"E2E-K","ligne":1},"e":{"rang":0,"cip":"9942461","libelle":"ZZE2E COPH UN","pa":800,"pv":1100,"statut":"pending","tvaId":null,"tvaTexte":"?","vert":true,"rouge":false,"inc":true,"caseVisible":false,"coche":false}}]
PASS  Import DPCI : 8 lignes non reconnues  [{"orderId":"JORCV3Wv0Sq5tcuBtDr7","numeroBl":"BLZZE2E0312","nbNumerosBl":1,"toBe":true,"success":"<span style='color:blue;font-weight:800;'>0/8\n</span> produits mis �� jour <a href=\"../VericationCommande?fileName=e2e-recon-sim-0312-dpci-verif1 \" style=\"color:red !important;\">Cliquez ici pour voi]
PASS  Ouverture : similaritǸs vǸrifiǸes sans clic (moins de 5 s)
PASS  Ouverture, ligne 1 (9981819) : fichier = Ǹcran (code, prix, TVA �� 18.0 ��), �� ! �� absent, badge vert sans clic  [{"rang":0,"cip":"9981819","libelle":"ZZE2E RECON ALPHA","pa":1150,"pv":1500,"statut":"pending","tvaId":"2","tvaTexte":"TVA 18","vert":true,"rouge":false,"inc":false,"caseVisible":true,"coche":false}]
PASS  Ouverture, ligne 2 (9927054) : fichier = Ǹcran (code, prix, TVA �� 0.0 ��), �� ! �� absent, badge vert sans clic  [{"rang":1,"cip":"9927054","libelle":"ZZE2E RECON BRAVO","pa":2040,"pv":2600,"statut":"pending","tvaId":"1","tvaTexte":"TVA 0","vert":true,"rouge":false,"inc":false,"caseVisible":true,"coche":false}]
PASS  Ouverture, ligne 3 (9991698) : fichier = Ǹcran (code, prix, TVA �� 9.0 ��), �� ! �� absent, badge vert sans clic  [{"rang":2,"cip":"9991698","libelle":"ZZE2E RECON CHARLIE","pa":505,"pv":705,"statut":"pending","tvaId":"3","tvaTexte":"TVA 9","vert":true,"rouge":false,"inc":false,"caseVisible":true,"coche":false}]
PASS  Ouverture, ligne 4 (9952028) : fichier = Ǹcran (code, prix, TVA �� 5.5 ��), �� ! �� affichǸ, badge vert sans clic  [{"rang":3,"cip":"9952028","libelle":"ZZE2E RECON DELTA","pa":830,"pv":1010,"statut":"pending","tvaId":null,"tvaTexte":"?","vert":true,"rouge":false,"inc":true,"caseVisible":false,"coche":false}]
PASS  Ouverture, ligne 5 (9921328) : fichier = Ǹcran (code, prix, TVA �� 18.0 ��), �� ! �� absent, badge �� �? vǸrifier �� sans clic  [{"rang":4,"cip":"9921328","libelle":"lopressor-lp-200-cpr-bte-30","pa":1200,"pv":1540,"statut":"pending","tvaId":"2","tvaTexte":"TVA 18","vert":false,"rouge":true,"inc":false,"caseVisible":true,"coche":false}]
PASS  Ouverture, ligne 6 (004290004) : fichier = Ǹcran (code, prix, TVA �� 18.0 ��), �� ! �� absent, badge �� �? vǸrifier �� sans clic  [{"rang":5,"cip":"004290004","libelle":"ZZE2E RECON FOXTROT","pa":300,"pv":410,"statut":"pending","tvaId":"2","tvaTexte":"TVA 18","vert":false,"rouge":true,"inc":false,"caseVisible":true,"coche":false}]
PASS  Ouverture, ligne 7 (9916573) : fichier = Ǹcran (code, prix, TVA �� 0.0 ��), �� ! �� affichǸ, badge vert sans clic  [{"rang":6,"cip":"9916573","libelle":"ZZE2E RECON GOLF","pa":0,"pv":0,"statut":"pending","tvaId":"1","tvaTexte":"TVA 0","vert":true,"rouge":false,"inc":true,"caseVisible":false,"coche":false}]
PASS  Ouverture, ligne 8 (9981819) : fichier = Ǹcran (code, prix, TVA �� 18.0 ��), �� ! �� absent, badge �� �? vǸrifier �� sans clic  [{"rang":7,"cip":"9981819","libelle":"ZZE2E RECON HOTEL","pa":990,"pv":1300,"statut":"pending","tvaId":"2","tvaTexte":"TVA 18","vert":false,"rouge":true,"inc":false,"caseVisible":true,"coche":false}]
PASS  Ouverture : �� Cocher les conformes �� actif, �� CrǸer les produits cochǸs �� inactif (rien de cochǸ)
PASS  SimilaritǸs, ligne 1 (ZZE2E RECON ALPHA) : badge vert  [{"rang":0,"cip":"9981819","libelle":"ZZE2E RECON ALPHA","pa":1150,"pv":1500,"statut":"pending","tvaId":"2","tvaTexte":"TVA 18","vert":true,"rouge":false,"inc":false,"caseVisible":true,"coche":false}]
PASS  SimilaritǸs, ligne 2 (ZZE2E RECON BRAVO) : badge vert  [{"rang":1,"cip":"9927054","libelle":"ZZE2E RECON BRAVO","pa":2040,"pv":2600,"statut":"pending","tvaId":"1","tvaTexte":"TVA 0","vert":true,"rouge":false,"inc":false,"caseVisible":true,"coche":false}]
PASS  SimilaritǸs, ligne 3 (ZZE2E RECON CHARLIE) : badge vert  [{"rang":2,"cip":"9991698","libelle":"ZZE2E RECON CHARLIE","pa":505,"pv":705,"statut":"pending","tvaId":"3","tvaTexte":"TVA 9","vert":true,"rouge":false,"inc":false,"caseVisible":true,"coche":false}]
PASS  SimilaritǸs, ligne 4 (ZZE2E RECON DELTA) : badge vert + �� ! ��  [{"rang":3,"cip":"9952028","libelle":"ZZE2E RECON DELTA","pa":830,"pv":1010,"statut":"pending","tvaId":null,"tvaTexte":"?","vert":true,"rouge":false,"inc":true,"caseVisible":false,"coche":false}]
PASS  SimilaritǸs, ligne 5 (lopressor-lp-200-cpr-bte-30) : badge �� �? vǸrifier ��  [{"rang":4,"cip":"9921328","libelle":"lopressor-lp-200-cpr-bte-30","pa":1200,"pv":1540,"statut":"pending","tvaId":"2","tvaTexte":"TVA 18","vert":false,"rouge":true,"inc":false,"caseVisible":true,"coche":false}]
PASS  SimilaritǸs, ligne 6 (ZZE2E RECON FOXTROT) : badge �� �? vǸrifier ��  [{"rang":5,"cip":"004290004","libelle":"ZZE2E RECON FOXTROT","pa":300,"pv":410,"statut":"pending","tvaId":"2","tvaTexte":"TVA 18","vert":false,"rouge":true,"inc":false,"caseVisible":true,"coche":false}]
PASS  SimilaritǸs, ligne 7 (ZZE2E RECON GOLF) : badge vert + �� ! ��  [{"rang":6,"cip":"9916573","libelle":"ZZE2E RECON GOLF","pa":0,"pv":0,"statut":"pending","tvaId":"1","tvaTexte":"TVA 0","vert":true,"rouge":false,"inc":true,"caseVisible":false,"coche":false}]
PASS  SimilaritǸs, ligne 8 (ZZE2E RECON HOTEL) : badge �� �? vǸrifier ��  [{"rang":7,"cip":"9981819","libelle":"ZZE2E RECON HOTEL","pa":990,"pv":1300,"statut":"pending","tvaId":"2","tvaTexte":"TVA 18","vert":false,"rouge":true,"inc":false,"caseVisible":true,"coche":false}]
PASS  Info-bulle �� �? vǸrifier �� : nomme le produit de mǦme nom, celui de CIP semblable et la ligne 1 du BL  [<b>�? vǸrifier</b><br>LOPRESSOR LP 200 CPR BTE 30 (3230373) : nom || <b>�? vǸrifier</b><br>AIGUILLE PONCTION ORDINAIRE CH22 (4290004) : CIP || <b>�? vǸrifier</b><br>ZZE2E RECON ALPHA (9981819) : ligne 1 du BL]
PASS  Filtre �� Produits avec �� ! �� �� : lignes 4 et 7  [["9952028","9916573"]]
PASS  Filtre �� Produits corrects �� : les 6 autres  [["9981819","9927054","9991698","9921328","004290004","9981819"]]
PASS  Filtre �� Tous �� : les 8 lignes
PASS  �� CrǸer �� : la TVA du fichier (9.0) est proposǸe, choisie dans la liste (pas de saisie)  [{"v":"3","t":"TVA 9","editable":false}]
PASS  Produit de rǸfǸrence crǸǸ par �� CrǸer ��  [16127215729142333424]
PASS  TVA choisie dans la ligne 4 : TVA 9, plus de �� ! ��, case �� cocher  [{"rang":3,"cip":"9952028","libelle":"ZZE2E RECON DELTA","pa":830,"pv":1010,"statut":"pending","tvaId":"3","tvaTexte":"TVA 9","vert":true,"rouge":false,"inc":false,"caseVisible":true,"coche":false}]
PASS  �� Cocher les conformes �� : lignes 1, 2 et 4 (vertes, sans �� ! ��, en attente)  [["9981819","9927054","9952028"]]
PASS  Ligne 7 (�� ! ��) : pas de case
PASS  Premier clic : �� Confirmer : crǸer 3 produits ? �� dans le bouton, sans fenǦtre, rien d'Ǹcrit  [{"t":"Confirmer : crǸer 3 produits ?","boite":false}]
PASS  Rapport : 3 rǸussies, 0 Ǹchec  [CrǸation en masse : 3 rǸussies, 0 Ǹchec.]
PASS  Lignes 1, 2, 3 et 4 : statut �� CrǸǸ ��  [["cree","cree","cree","cree","pending","pending","pending","pending"]]
PASS  Bilan : aucun produit pour les lignes non cochǸes et les autres fichiers
PASS  Bilan : un seul produit au code de la ligne 1 (la ligne 8, mǦme code, non crǸǸe)
PASS  Rapprochement fichier / Ǹcran / base, ligne 1 : ZZE2E RECON ALPHA, PA 1150, PV 1500, TVA 18, grossiste DPCI, ligne de commande 2 �- 1150  [16127215785496270207|ZZE2E RECON ALPHA|1150|1500|2|51217123242587374880|enable|1|2/1150/1]
PASS  Traces du produit crǸǸ en masse (ligne 1) = traces du produit crǸǸ par �� CrǸer ��  [{"t":{"t_famille":1,"t_famille_grossiste":1,"t_famille_history":2,"t_famille_stock":1,"t_famille_zonegeo":1,"t_order_detail":1,"t_type_stock_famille":1},"tracesRef":{"t_famille":1,"t_famille_grossiste":1,"t_famille_history":2,"t_famille_stock":1,"t_famille_zonegeo":1,"t_order_detail":1,"t_type_stock_famille":1}}]
PASS  Rapprochement fichier / Ǹcran / base, ligne 2 : ZZE2E RECON BRAVO, PA 2040, PV 2600, TVA 0, grossiste DPCI, ligne de commande 1 �- 2040  [16127215786607355607|ZZE2E RECON BRAVO|2040|2600|1|51217123242587374880|enable|1|1/2040/1]
PASS  Traces du produit crǸǸ en masse (ligne 2) = traces du produit crǸǸ par �� CrǸer ��  [{"t":{"t_famille":1,"t_famille_grossiste":1,"t_famille_history":2,"t_famille_stock":1,"t_famille_zonegeo":1,"t_order_detail":1,"t_type_stock_famille":1},"tracesRef":{"t_famille":1,"t_famille_grossiste":1,"t_famille_history":2,"t_famille_stock":1,"t_famille_zonegeo":1,"t_order_detail":1,"t_type_stock_famille":1}}]
PASS  Rapprochement fichier / Ǹcran / base, ligne 3 : ZZE2E RECON CHARLIE, PA 505, PV 705, TVA 9, grossiste DPCI, ligne de commande 3 �- 505  [16127215729142333424|ZZE2E RECON CHARLIE|505|705|3|51217123242587374880|enable|1|3/505/1]
PASS  Rapprochement fichier / Ǹcran / base, ligne 4 : ZZE2E RECON DELTA, PA 830, PV 1010, TVA 9, grossiste DPCI, ligne de commande 4 �- 830  [16127215787793642506|ZZE2E RECON DELTA|830|1010|3|51217123242587374880|enable|1|4/830/1]
PASS  Traces du produit crǸǸ en masse (ligne 4) = traces du produit crǸǸ par �� CrǸer ��  [{"t":{"t_famille":1,"t_famille_grossiste":1,"t_famille_history":2,"t_famille_stock":1,"t_famille_zonegeo":1,"t_order_detail":1,"t_type_stock_famille":1},"tracesRef":{"t_famille":1,"t_famille_grossiste":1,"t_famille_history":2,"t_famille_stock":1,"t_famille_zonegeo":1,"t_order_detail":1,"t_type_stock_famille":1}}]
PASS  Commande DPCI : 4 lignes (une par produit crǸǸ), rien d'autre
PASS  Import de 46 lignes : 45 non reconnues, 1 reconnue  [{"n":45}]
PASS  Ergonomie 1280 �- 600 : aucun dǸfilement horizontal, fenǦtre dans l'Ǹcran, boutons du haut et du bas visibles et non recouverts  [{"horiz":0,"dansEcran":true,"hauts":true,"bas":true,"lignes":45}]
PASS  Ergonomie 1280 �- 600 : molette jusqu'�� la derni��re ligne (45)  [ OK �?� En attente 45 9989036 ZZE2E ERGO 45 PRODUIT AU NOM ASSEZ LONG POUR LA COLONNE 3 3 584 732 0 TVA 18 - AssocierCrǸerIgnorer]
PASS  Ergonomie 1366 �- 768 : aucun dǸfilement horizontal, fenǦtre dans l'Ǹcran, boutons du haut et du bas visibles et non recouverts  [{"horiz":0,"dansEcran":true,"hauts":true,"bas":true,"lignes":45}]
PASS  Ergonomie 1366 �- 768 : molette jusqu'�� la derni��re ligne (45)  [ OK �?� En attente 45 9989036 ZZE2E ERGO 45 PRODUIT AU NOM ASSEZ LONG POUR LA COLONNE 3 3 584 732 0 TVA 18 - AssocierCrǸerIgnorer]
PASS  Ergonomie 1920 �- 1080 : aucun dǸfilement horizontal, fenǦtre dans l'Ǹcran, boutons du haut et du bas visibles et non recouverts  [{"horiz":0,"dansEcran":true,"hauts":true,"bas":true,"lignes":45}]
PASS  Ergonomie 1920 �- 1080 : molette jusqu'�� la derni��re ligne (45)  [ OK �?� En attente 45 9989036 ZZE2E ERGO 45 PRODUIT AU NOM ASSEZ LONG POUR LA COLONNE 3 3 584 732 0 TVA 18 - AssocierCrǸerIgnorer]
PASS  Aucune erreur JavaScript  []
PASS  Remise en Ǹtat : produits, commandes, traces d'import, numǸro de commande

58/58 OK
code 0
desac-auto.log          936
PASS  PrǸcondition : produit actif du dǸp��t  [SALVA CHEVIL LIGA ACTIVE T3]
PASS  Recherche de la vente : produit dǸsactivǸ absent (inchangǸe)
PASS  Case �� Rechercher dans les dǸsactivǸs �� non cochǸe par dǸfaut
PASS  Sans la case : produit dǸsactivǸ introuvable
PASS  Case cochǸe : effet immǸdiat, produit trouvǸ  [6314997]
PASS  AffichǸ en rouge avec �� (dǸsactivǸ) ��
PASS  Associer : le bouton propose d'activer le produit (sans fenǦtre)  [{"texte":"Confirmer : activer et associer ?","boite":false}]
PASS  Produit activǸ en base
PASS  L'association se poursuit : le bouton demande d'ajouter le code 9999999 (sans fenǦtre)  [{"texte":"Confirmer : ajouter le code 9999999 ?","boite":false}]
PASS  Sans second clic : CIP du produit inchangǸ
PASS  Sans second clic : aucun code 9999999 chez un grossiste
PASS  Aucune erreur de page
PASS  Aucun produit ne porte le code d'essai 9999999

13/13 verifications
code 0



exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command '$f=(rg --files | Where-Object {$_ -match '"'ReconciliationPanel\\.js"'$'"'} | Select-Object -First 1); rg -n 'verifier|masque|mask|unmask|destroy|checked|coche|TVA|tva|simil|timeout' "'$f; rg -n '"'avecSimilarites|verifierReconciliation' src/main" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 533ms:
6: *  - bouton « Vérifier les similarités » : chaque ligne est comparee aux produits existants par le code et par le nom
8: *  - badges : vert (aucun doublon), rouge (a verifier), point d'exclamation rouge (information manquante ou
9: *    incorrecte : TVA inconnue, prix absent...) ; une ligne avec le point d'exclamation ne se cree pas en masse ;
11: *  - TVA choisie dans la ligne, par une liste (point 4 : la TVA du fichier est deja rapprochee par sa valeur) ;
12: *  - creation en masse des lignes cochees, par le meme chemin et avec les memes valeurs par defaut que « Créer »
29:    closeAction: 'destroy',
63:                coche: false
70:            proxy: {type: 'ajax', url: '../webservices/sm_user/famille/ws_data_codetva.jsp', reader: {type: 'json', root: 'results'}},
104:                    me.destroy();
112:         * retours du 07/12 : similarites verifiees d'office a l'ouverture (mesure sur 22 596 produits : ~3,5 ms par
113:         * ligne, 45 lignes 0,18 s, 200 lignes 0,7 s). Le bouton « Vérifier les similarités » reste pour relancer.
116:            me.verifier(true);
157:                            text: 'Vérifier les similarités',
161:                                me.verifier(true);
177:                                me.cocherConformes();
224:            + (me.verifie ? ' &nbsp;|&nbsp; <span class="reconcile-a-verifier" style="color:#c62828;">' + aVerifier + ' à vérifier</span>' : '')
235:            if (r.coche && !me.cochable(r)) {
236:                r.coche = false;
258:        var cocher = me.down('#btnCocher');
259:        if (cocher) {
260:            cocher.setDisabled(!me.verifie || !!me.creationEnCours);
276:            return r.coche && me.cochable(r);
280:    cocherConformes: function () {
283:            r.coche = me.cochable(r) && r.sim === 'vert';
315:     * Verification par le serveur : code TVA et informations manquantes ; avec similarites, les produits semblables.
316:     * La TVA choisie dans la ligne est renvoyee : elle fait foi.
318:    verifier: function (similarites, apres) {
324:        if (similarites && grille) {
325:            grille.setLoading('Vérification des similarités...');
328:            url: '../api/v1/commande/reconciliation/verifier',
330:            timeout: 300000,
332:                similarites: !!similarites,
357:                    if (similarites) {
362:                if (similarites) {
423:                    delete c.coche;
462:                'codeTvaId', 'anomalies', 'sim', 'semblables', 'coche'],
493:                            me.verifier(false);
501:                    if (e.getTarget('.reconcile-coche')) {
504:                            r.coche = !r.coche;
505:                            record.set('coche', r.coche);
542:                    dataIndex: 'coche',
551:                        return '<input type="checkbox" class="reconcile-coche" ' + (v ? 'checked ' : '') + 'style="margin:0;cursor:pointer;">';
603:                    text: 'TVA',
606:                    tdCls: 'reconcile-tva',
610:                        valueField: 'lg_CODE_TVA_ID',
630:                        var t = v ? me.storeTva.findRecord('lg_CODE_TVA_ID', v, 0, false, false, true) : null;
632:                            meta.tdAttr = 'data-qtip="Cliquer pour choisir la TVA"';
678:     * Plan du 03/12, point 3b : creation en masse des lignes cochees, une a une, par le meme service que « Créer »
780:            lg_CODE_TVA_ID: r.codeTvaId,
792:            r.coche = false;
918:                            checked: false,
964:                    handler: function () { dialog.destroy(); }
1042:            // une fenêtre dédiée (Ext.Msg avec libellés longs masque les boutons).
1049:                choix.destroy();
1094:                        handler: function () { choix.destroy(); }
1129:                        dialog.destroy();
1184:        /* plan du 03/12, point 4 : la TVA du fichier, rapprochee par sa valeur, est proposee ; elle se choisit dans
1186:        var storeCodetva = me.storeTva;
1211:                                    maskRe: /[0-9.]/,
1253:                                    fieldLabel: 'Code TVA',
1254:                                    name: 'lg_CODE_TVA_ID',
1256:                                    store: storeCodetva,
1257:                                    valueField: 'lg_CODE_TVA_ID',
1263:                                    emptyText: 'Choisir un code TVA...'
1270:                                    maskRe: /[0-9.]/,
1280:                                    maskRe: /[0-9.]/,
1293:                                    maskRe: /[0-9.]/,
1357:                    handler: function () { dialog.destroy(); }
1391:                            me.rows[rowIndex].codeTvaId = values.lg_CODE_TVA_ID || me.rows[rowIndex].codeTvaId;
1392:                            dialog.destroy();
src/main\java\rest\CommandeRessource.java:818:    public Response verifierReconciliation(String corps) {

exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command '$f=(rg --files | Where-Object {$_ -match '"'ReconciliationPanel\\.js"'$'"'} | Select-Object -First 1); "'$a=Get-Content -Encoding UTF8 $f; foreach($range in @(@(31,108),@(225,390),@(470,520),@(675,760))){for($i=$range[0];$i -le $range[1];$i++){ '"'{0}: {1}' -f "'$i,$a[$i-1] }}; rg -n '"'similarites|verifierReconciliation' src/main/java" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 554ms:
31:     config: {
32:         orderId: null,
33:         grossisteId: null,
34:         nonReconnus: [],
35:         nbReconnus: 0,
36:         nbTotal: 0,
37:         csvLink: null,
38:         parentGrid: null
39:     },
40: 
41:     initComponent: function () {
42:         var me = this;
43:         me.rows = [];
44:         me.reconcilesCount = 0;
45:         me.filtre = 'tous';
46:         me.verifie = false;
47: 
48:         /* la fenetre tient dans l'ecran (1280 x 600 compris) : jamais de defilement horizontal */
49:         var vue = Ext.getBody().getViewSize();
50:         me.width = Math.min(1280, Math.max(900, vue.width - 16));
51:         me.height = Math.min(560, Math.max(400, vue.height - 16));
52: 
53:         Ext.Array.each(me.getNonReconnus(), function (item, i) {
54:             /* Ext.apply(cible, valeurs, defauts) : la ligne garde son statut si elle en a un */
55:             var r = Ext.apply({}, item, {statut: 'pending', familleId: null, familleName: null});
56:             /* la verification se refait a chaque ouverture */
57:             me.rows.push(Ext.apply(r, {
58:                 rang: i,
59:                 codeTvaId: item.codeTvaId || null,
60:                 anomalies: [],
61:                 sim: null,
62:                 semblables: [],
63:                 coche: false
64:             }));
65:         });
66: 
67:         me.storeTva = Ext.create('Ext.data.Store', {
68:             model: 'testextjs.model.CodeTva',
69:             autoLoad: true,
70:             proxy: {type: 'ajax', url: '../webservices/sm_user/famille/ws_data_codetva.jsp', reader: {type: 'json', root: 'results'}},
71:             listeners: {
72:                 load: function () {
73:                     if (me.gridStore && me.getGrid()) {
74:                         me.getGrid().getView().refresh();
75:                     }
76:                 }
77:             }
78:         });
79: 
80:         me.items = [
81:             me.buildHeaderPanel(),
82:             me.buildGrid()
83:         ];
84: 
85:         me.buttons = [
86:             {
87:                 text: 'T�l�charger le CSV des non reconnus',
88:                 handler: function () {
89:                     if (me.getCsvLink()) {
90:                         window.open(me.getCsvLink(), '_blank');
91:                     } else {
92:                         Ext.Msg.alert('Information', 'Le fichier CSV n\'est pas disponible pour cette commande.');
93:                     }
94:                 }
95:             },
96:             '->',
97:             {
98:                 text: 'Terminer',
99:                 handler: function () {
100:                     var pg = me.getParentGrid();
101:                     if (pg) {
102:                         pg.getStore().reload();
103:                     }
104:                     me.destroy();
105:                 }
106:             }
107:         ];
108: 
225:             + ' &nbsp;|&nbsp; <span class="reconcile-incomplets" style="color:#c62828;">' + incomplets + ' avec � ! �</span>'
226:             + '</div>';
227:     },
228: 
229:     updateScore: function () {
230:         var me = this;
231:         me.reconcilesCount = Ext.Array.filter(me.rows, function (r) {
232:             return r.statut !== 'pending';
233:         }).length;
234:         Ext.Array.each(me.rows, function (r) {
235:             if (r.coche && !me.cochable(r)) {
236:                 r.coche = false;
237:             }
238:         });
239: 
240:         var score = me.down('#score');
241:         if (score) {
242:             score.update(me.buildScoreHtml());
243:         }
244: 
245:         me.getGrid().getStore().reload();
246:         me.majBoutons();
247:         me.persistRemaining();
248:     },
249: 
250:     majBoutons: function () {
251:         var me = this;
252:         var n = me.lignesCochees().length;
253:         var creer = me.down('#btnCreerMasse');
254:         if (creer && !creer.prestigeConfirmation) {
255:             creer.setText('Cr�er les produits coch�s (' + n + ')');
256:             creer.setDisabled(n === 0 || !!me.creationEnCours);
257:         }
258:         var cocher = me.down('#btnCocher');
259:         if (cocher) {
260:             cocher.setDisabled(!me.verifie || !!me.creationEnCours);
261:         }
262:         var verif = me.down('#btnVerifier');
263:         if (verif) {
264:             verif.setDisabled(!!me.creationEnCours);
265:         }
266:     },
267: 
268:     /** Ligne creable en masse : en attente, verifiee, sans information manquante. */
269:     cochable: function (r) {
270:         return r.statut === 'pending' && !!r.sim && (!r.anomalies || r.anomalies.length === 0);
271:     },
272: 
273:     lignesCochees: function () {
274:         var me = this;
275:         return Ext.Array.filter(me.rows, function (r) {
276:             return r.coche && me.cochable(r);
277:         });
278:     },
279: 
280:     cocherConformes: function () {
281:         var me = this;
282:         Ext.Array.each(me.rows, function (r) {
283:             r.coche = me.cochable(r) && r.sim === 'vert';
284:         });
285:         me.getGrid().getStore().reload();
286:         me.majBoutons();
287:     },
288: 
289:     appliquerFiltre: function (valeur) {
290:         var me = this;
291:         me.filtre = valeur;
292:         var store = me.gridStore;
293:         /* retours du 07/12, point 2 : � Tous � vidait les filtres en silence (clearFilter(true)), puis le second
294:            clearFilter ne trouvait plus rien a vider et ne rafraichissait pas la grille : les lignes du filtre
295:            precedent restaient affichees. Le retrait silencieux ne sert plus qu'avant un nouveau filtre. */
296:         if (valeur !== 'corrects' && valeur !== 'incomplets') {
297:             store.clearFilter();
298:             return;
299:         }
300:         store.clearFilter(true);
301:         if (valeur === 'corrects') {
302:             store.filterBy(function (rec) {
303:                 var a = rec.get('anomalies');
304:                 return !a || a.length === 0;
305:             });
306:         } else if (valeur === 'incomplets') {
307:             store.filterBy(function (rec) {
308:                 var a = rec.get('anomalies');
309:                 return !!a && a.length > 0;
310:             });
311:         }
312:     },
313: 
314:     /**
315:      * Verification par le serveur : code TVA et informations manquantes ; avec similarites, les produits semblables.
316:      * La TVA choisie dans la ligne est renvoyee : elle fait foi.
317:      */
318:     verifier: function (similarites, apres) {
319:         var me = this;
320:         if (!me.rows.length) {
321:             return;
322:         }
323:         var grille = me.getGrid();
324:         if (similarites && grille) {
325:             grille.setLoading('V�rification des similarit�s...');
326:         }
327:         Ext.Ajax.request({
328:             url: '../api/v1/commande/reconciliation/verifier',
329:             method: 'POST',
330:             timeout: 300000,
331:             jsonData: {
332:                 similarites: !!similarites,
333:                 lignes: Ext.Array.map(me.rows, function (r) {
334:                     return {cip: r.cip, libelle: r.libelle, prixAchat: r.prixAchat, prixUn: r.prixUn, codeTvaId: r.codeTvaId};
335:                 })
336:             },
337:             success: function (response) {
338:                 if (me.isDestroyed) {
339:                     return;
340:                 }
341:                 if (grille) {
342:                     grille.setLoading(false);
343:                 }
344:                 var res = Ext.JSON.decode(response.responseText, true);
345:                 if (!res || !res.success || !res.data) {
346:                     me.afficherRapport('<span style="color:#c62828;">V�rification impossible'
347:                         + (res && res.msg ? ' : ' + Ext.String.htmlEncode(res.msg) : '') + '.</span>');
348:                     return;
349:                 }
350:                 Ext.Array.each(res.data, function (d) {
351:                     var r = me.rows[d.rang];
352:                     if (!r) {
353:                         return;
354:                     }
355:                     r.codeTvaId = d.codeTvaId || null;
356:                     r.anomalies = d.anomalies || [];
357:                     if (similarites) {
358:                         r.sim = d.statut;
359:                         r.semblables = d.semblables || [];
360:                     }
361:                 });
362:                 if (similarites) {
363:                     me.verifie = true;
364:                 }
365:                 me.updateScore();
366:                 if (apres) {
367:                     apres();
368:                 }
369:             },
370:             failure: function () {
371:                 if (grille && !me.isDestroyed) {
372:                     grille.setLoading(false);
373:                     me.afficherRapport('<span style="color:#c62828;">V�rification impossible : le serveur n\'a pas r�pondu.</span>');
374:                 }
375:             }
376:         });
377:     },
378: 
379:     /**
380:      * Retours du 07/12, point 3 : boites payees d'une ligne. Une ligne qui porte des unites gratuites (UG) a sa
381:      * quantite payee dans � Qte liv. �, meme 0 : les UG ne sont jamais ajoutees comme payees. Sans UG : comme avant
382:      * (quantite livree, sinon commandee).
383:      */
384:     quantitePayee: function (r) {
385:         var get = function (k) {
386:             return r && r.get ? r.get(k) : (r ? r[k] : null);
387:         };
388:         if ((get('ug') || 0) > 0) {
389:             return get('cmdeL') || 0;
390:         }
470:         };
471: 
472:         return {
473:             xtype: 'grid',
474:             region: 'center',
475:             itemId: 'reconcileGrid',
476:             store: store,
477:             stripeRows: true,
478:             forceFit: false,
479:             /* plan du 03/12 : aucun defilement horizontal */
480:             scroll: 'vertical',
481:             plugins: [
482:                 Ext.create('Ext.grid.plugin.CellEditing', {
483:                     clicksToEdit: 1,
484:                     listeners: {
485:                         beforeedit: function (editor, e) {
486:                             return e.field === 'codeTvaId' && e.record.get('statut') === 'pending' && !me.creationEnCours;
487:                         },
488:                         edit: function (editor, e) {
489:                             if (e.field !== 'codeTvaId' || e.value === e.originalValue) {
490:                                 return;
491:                             }
492:                             me.rows[e.record.get('rang')].codeTvaId = e.value || null;
493:                             me.verifier(false);
494:                         }
495:                     }
496:                 })
497:             ],
498:             listeners: {
499:                 cellclick: function (grid, td, cellIndex, record, tr, rowIndex, e) {
500:                     var rang = record.get('rang');
501:                     if (e.getTarget('.reconcile-coche')) {
502:                         var r = me.rows[rang];
503:                         if (me.cochable(r) && !me.creationEnCours) {
504:                             r.coche = !r.coche;
505:                             record.set('coche', r.coche);
506:                             record.commit();
507:                             me.majBoutons();
508:                         }
509:                         return;
510:                     }
511:                     var target = e.getTarget('.reconcile-action');
512:                     if (!target) {
513:                         return;
514:                     }
515:                     var action = target.getAttribute('data-action');
516:                     if (action === 'ignorer') {
517:                         if (record.get('statut') === 'ignore') {
518:                             // remettre en attente si ignor� par erreur
519:                             record.set('statut', 'pending');
520:                             me.rows[rang].statut = 'pending';
675:     },
676: 
677:     /**
678:      * Plan du 03/12, point 3b : creation en masse des lignes cochees, une a une, par le meme service que � Cr�er �
679:      * (webservices famille, mode create) et avec les memes valeurs par defaut que sa fenetre ; chaque produit cree est
680:      * ajoute a la commande comme apres � Cr�er �. Rapport des succes et des echecs dans l'ecran, sans fenetre.
681:      */
682:     creerEnMasse: function () {
683:         var me = this;
684:         var lignes = me.lignesCochees().slice();
685:         if (!lignes.length || me.creationEnCours) {
686:             return;
687:         }
688:         me.creationEnCours = true;
689:         me.majBoutons();
690:         me.afficherRapport('');
691:         var grille = me.getGrid();
692:         grille.setLoading('Pr�paration de la cr�ation...');
693:         me.valeursParDefaut(function (defauts, erreur) {
694:             if (erreur) {
695:                 grille.setLoading(false);
696:                 me.creationEnCours = false;
697:                 me.majBoutons();
698:                 me.afficherRapport('<span style="color:#c62828;font-weight:bold;">' + Ext.String.htmlEncode(erreur) + '</span>');
699:                 return;
700:             }
701:             var succes = 0, echecs = [], i = 0;
702:             var fin = function () {
703:                 grille.setLoading(false);
704:                 me.creationEnCours = false;
705:                 var html = '<span class="reconcile-rapport" style="font-weight:bold;">Cr�ation en masse : '
706:                     + '<span class="reconcile-rapport-succes" style="color:#2e7d32;">' + succes + ' r�ussie' + (succes > 1 ? 's' : '') + '</span>, '
707:                     + '<span class="reconcile-rapport-echecs" style="color:' + (echecs.length ? '#c62828' : '#2e7d32') + ';">'
708:                     + echecs.length + ' �chec' + (echecs.length > 1 ? 's' : '') + '</span>.</span>';
709:                 if (echecs.length) {
710:                     html += '<div class="reconcile-rapport-detail" style="color:#c62828;max-height:48px;overflow-y:auto;">'
711:                         + Ext.Array.map(echecs, function (e) {
712:                             return Ext.String.htmlEncode((e.r.libelle || '') + ' (' + (e.r.cip || '') + ') : ' + e.motif);
713:                         }).join('<br>') + '</div>';
714:                 }
715:                 me.afficherRapport(html);
716:                 me.updateScore();
717:             };
718:             var suivant = function () {
719:                 if (me.isDestroyed) {
720:                     return;
721:                 }
722:                 if (i >= lignes.length) {
723:                     fin();
724:                     return;
725:                 }
726:                 var r = lignes[i++];
727:                 grille.setLoading('Cr�ation des produits : ' + i + ' / ' + lignes.length + '...');
728:                 me.creerLigne(r, defauts, function (ok, motif) {
729:                     if (ok) {
730:                         succes++;
731:                     } else {
732:                         echecs.push({r: r, motif: motif});
733:                     }
734:                     suivant();
735:                 });
736:             };
737:             suivant();
738:         });
739:     },
740: 
741:     /** Memes valeurs par defaut que la fenetre � Cr�er � : emplacement � Default � (ou 1), famille � SPECIALITES PUBLIQUES �. */
742:     valeursParDefaut: function (callback) {
743:         var storeEmplacement = Ext.create('Ext.data.Store', {
744:             fields: ['id', 'libelle'],
745:             proxy: {type: 'ajax', url: '../api/v1/common/emplacement', reader: {type: 'json', root: 'data'}}
746:         });
747:         var storeFamille = Ext.create('Ext.data.Store', {
748:             fields: ['lg_FAMILLEARTICLE_ID', 'libelle'],
749:             proxy: {type: 'ajax', url: '../api/v1/common/famillearticle', reader: {type: 'json', root: 'data'}}
750:         });
751:         storeEmplacement.load({
752:             callback: function () {
753:                 var emp = storeEmplacement.findRecord('libelle', 'Default', 0, false, false, true)
754:                     || storeEmplacement.findRecord('id', '1');
755:                 storeFamille.load({
756:                     callback: function () {
757:                         var fam = storeFamille.findRecord('libelle', 'SPECIALITES PUBLIQUES', 0, false, false, true);
758:                         if (!emp) {
759:                             callback(null, 'Cr�ation impossible : emplacement par d�faut introuvable.');
760:                         } else if (!fam) {
src/main/java\rest\CommandeRessource.java:813:     * Plan du 03/12, point 3b : verification des lignes a reconcilier. Corps : { lignes: [...], similarites: bool }.
src/main/java\rest\CommandeRessource.java:818:    public Response verifierReconciliation(String corps) {
src/main/java\rest\CommandeRessource.java:828:                    .verifier(lignes == null ? new org.json.JSONArray() : lignes, j.optBoolean("similarites", false))
src/main/java\rest\service\impl\VerificationReconciliationService.java:24: * <li>sans les similarites (ouverture de l'ecran) : code TVA et informations manquantes de chaque ligne ;</li>
src/main/java\rest\service\impl\VerificationReconciliationService.java:25: * <li>avec les similarites (bouton « Vérifier les similarités ») : en plus, les produits existants de meme code (actifs
src/main/java\rest\service\impl\VerificationReconciliationService.java:30: * Statut : « vert » (aucun doublon), « rouge » (a verifier) ; null tant que les similarites n'ont pas ete cherchees.
src/main/java\rest\service\impl\VerificationReconciliationService.java:41:    public JSONObject verifier(JSONArray lignes, boolean similarites) {
src/main/java\rest\service\impl\VerificationReconciliationService.java:66:            if (similarites) {

exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command '$f='"'src/main/java/rest/service/impl/VerificationReconciliationService.java'; "'$i=0; Get-Content $f | % { $i++; if($i -le 255){ "${i}: $_" }}; $f=(rg --files | ? {$_ -match '"'ReconciliationPanel\\.js"'$'"'} | select -First 1); Select-String -Path "'$f -Pattern '"'persistRemaining','sauvegard','btnVerifier','isDestroyed' -Context 1,2; rg -n 'rouvert|verifie|waitForTimeout|Cocher les conformes|Confirmer' src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js src/test/e2e/import-bl/test-reconciliation-similarites-0312.js src/test/e2e/retours/test-reconciliation-desactives.js" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 522ms:
1: package rest.service.impl;
2: 
3: import fileupload.TvaImport;
4: import java.util.ArrayList;
5: import java.util.HashSet;
6: import java.util.List;
7: import java.util.Map;
8: import java.util.Set;
9: import javax.ejb.EJB;
10: import javax.ejb.Stateless;
11: import javax.ejb.TransactionAttribute;
12: import javax.ejb.TransactionAttributeType;
13: import javax.persistence.EntityManager;
14: import javax.persistence.PersistenceContext;
15: import org.apache.commons.lang3.StringUtils;
16: import org.json.JSONArray;
17: import org.json.JSONObject;
18: import util.ArticleSemblable;
19: import util.ControleReconciliation;
20: 
21: /**
22:  * Plan du 03/12, point 3b : verification des lignes a reconcilier apres l'import d'un BL. Lecture seule.
23:  * <ul>
24:  * <li>sans les similarites (ouverture de l'ecran) : code TVA et informations manquantes de chaque ligne ;</li>
25:  * <li>avec les similarites (bouton �� VǸrifier les similaritǸs ��) : en plus, les produits existants de meme code (actifs
26:  * ou desactives, CIP, EAN13 ou code article d'un grossiste), ceux au nom ou au CIP semblable (meme detection qu'a la
27:  * creation d'un article, {@link TracesFicheService#semblables}), et les lignes du meme BL qui reprennent le code ou le
28:  * nom d'une ligne precedente.</li>
29:  * </ul>
30:  * Statut : �� vert �� (aucun doublon), �� rouge �� (a verifier) ; null tant que les similarites n'ont pas ete cherchees.
31:  */
32: @Stateless
33: public class VerificationReconciliationService {
34: 
35:     @PersistenceContext(unitName = "JTA_UNIT")
36:     private EntityManager em;
37:     @EJB
38:     private TracesFicheService tracesFiche;
39: 
40:     @TransactionAttribute(TransactionAttributeType.NOT_SUPPORTED)
41:     public JSONObject verifier(JSONArray lignes, boolean similarites) {
42:         Map<Integer, String> table = TvaImport.table(em);
43:         Set<String> idsTva = new HashSet<>(table.values());
44:         List<String> codes = new ArrayList<>();
45:         List<String> noms = new ArrayList<>();
46:         for (int i = 0; i < lignes.length(); i++) {
47:             JSONObject l = lignes.optJSONObject(i);
48:             codes.add(l == null ? "" : StringUtils.trimToEmpty(l.optString("cip", "")));
49:             noms.add(l == null ? "" : StringUtils.trimToEmpty(l.optString("libelle", "")));
50:         }
51:         int[] doublons = ControleReconciliation.doublonsDuFichier(codes, noms);
52:         JSONArray data = new JSONArray();
53:         for (int i = 0; i < lignes.length(); i++) {
54:             JSONObject l = lignes.optJSONObject(i) == null ? new JSONObject() : lignes.optJSONObject(i);
55:             /*
56:              * Seule la cle codeTvaId fait foi (fichiers ecrits depuis le 03/12, ou TVA choisie a l'ecran) : les anciens
57:              * fichiers portaient tva = 0 pour un taux illisible, on ne la devine pas.
58:              */
59:             String codeTva = l.isNull("codeTvaId") ? null : StringUtils.trimToNull(l.optString("codeTvaId", null));
60:             if (codeTva != null && !idsTva.contains(codeTva)) {
61:                 codeTva = null;
62:             }
63:             JSONObject r = new JSONObject().put("rang", i).put("codeTvaId", codeTva == null ? JSONObject.NULL : codeTva)
64:                     .put("anomalies", new JSONArray(ControleReconciliation.anomalies(codes.get(i), noms.get(i), codeTva,
65:                             l.optInt("prixAchat", 0), l.optInt("prixUn", 0))));
66:             if (similarites) {
67:                 JSONArray semblables = new JSONArray();
68:                 if (doublons[i] >= 0) {
69:                     semblables.put(new JSONObject().put("id", "").put("cip", codes.get(doublons[i]))
70:                             .put("nom", noms.get(doublons[i])).put("par", "ligne " + (doublons[i] + 1) + " du BL"));
71:                 }
72:                 Set<String> vus = new HashSet<>();
73:                 for (JSONObject s : memeCode(codes.get(i))) {
74:                     if (vus.add(s.getString("id"))) {
75:                         semblables.put(s);
76:                     }
77:                 }
78:                 if (!codes.get(i).isEmpty() || !noms.get(i).isEmpty()) {
79:                     JSONArray sem = tracesFiche.semblables(codes.get(i), noms.get(i)).optJSONArray("data");
80:                     for (int k = 0; sem != null && k < sem.length(); k++) {
81:                         JSONObject s = sem.getJSONObject(k);
82:                         if (vus.add(s.optString("id"))) {
83:                             semblables.put(s);
84:                         }
85:                     }
86:                 }
87:                 r.put("semblables", semblables).put("statut", semblables.length() == 0 ? "vert" : "rouge");
88:             } else {
89:                 r.put("statut", JSONObject.NULL);
90:             }
91:             data.put(r);
92:         }
93:         return new JSONObject().put("success", true).put("data", data);
94:     }
95: 
96:     /** Produits non supprimes de meme code : CIP (avec ou sans cle), EAN13, code article d'un grossiste. */
97:     @SuppressWarnings("unchecked")
98:     private List<JSONObject> memeCode(String code) {
99:         List<JSONObject> l = new ArrayList<>();
100:         if (code.isEmpty()) {
101:             return l;
102:         }
103:         String cle = ArticleSemblable.cipEnregistre(code);
104:         List<Object[]> lus = em.createNativeQuery("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_DESCRIPTION, f.str_STATUT"
105:                 + " FROM t_famille f WHERE f.str_STATUT <> 'delete' AND (f.int_CIP = ?1 OR f.int_CIP = ?2"
106:                 + " OR f.int_EAN13 = ?1) UNION SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_DESCRIPTION, f.str_STATUT"
107:                 + " FROM t_famille_grossiste g JOIN t_famille f ON f.lg_FAMILLE_ID = g.lg_FAMILLE_ID"
108:                 + " WHERE g.str_CODE_ARTICLE = ?1 AND g.str_STATUT <> 'delete' AND f.str_STATUT <> 'delete' LIMIT 10")
109:                 .setParameter(1, code).setParameter(2, cle).getResultList();
110:         for (Object[] r : lus) {
111:             l.add(new JSONObject().put("id", r[0]).put("cip", StringUtils.trimToEmpty((String) r[1]))
112:                     .put("nom", StringUtils.trimToEmpty((String) r[2]))
113:                     .put("par", "enable".equals(r[3]) ? "code identique" : "code identique (dǸsactivǸ)"));
114:         }
115:         return l;
116:     }
117: }

  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:155:                         
   xtype: 'button',
> src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:156:                         
   itemId: 'btnVerifier',
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:157:                         
   text: 'V�rifier les similarit�s',
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:158:                         
   iconCls: 'searchicon',
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:246:        me.majBoutons();
> src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:247:        
me.persistRemaining();
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:248:    },
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:249:
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:261:        }
> src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:262:        var verif = 
me.down('#btnVerifier');
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:263:        if (verif) {
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:264:            
verif.setDisabled(!!me.creationEnCours);
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:337:            success: 
function (response) {
> src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:338:                if 
(me.isDestroyed) {
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:339:                    
return;
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:340:                }
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:370:            failure: 
function () {
> src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:371:                if 
(grille && !me.isDestroyed) {
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:372:                    
grille.setLoading(false);
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:373:                    
me.afficherRapport('<span style="color:#c62828;">V�rification impossible : le serveur n\'a pas r�pondu.</span>');
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:404:    // si l'utilisateur 
rouvre la r�conciliation ult�rieurement.
> src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:405:    persistRemaining: 
function () {
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:406:        var me = this;
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:407:        var remaining = 
Ext.Array.filter(me.rows, function (r) {
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:718:            var suivant 
= function () {
> src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:719:                if 
(me.isDestroyed) {
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:720:                    
return;
  src\main\webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js:721:                }
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:11: *  - similarites verifiees d'office a l'ouverture (07/12), puis « Vérifier les similarités » : vert / « À vérifier » ;
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:15: *  - « Cocher les conformes » ne coche que les vertes sans « ! » ; une ligne « ! » n'a pas de case ;
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:148:    await p.waitForTimeout(1200);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:202:    /* retours du 07/12 : les similarites sont verifiees d'office a l'ouverture, sans clic */
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:204:      await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, await fenetre(), { timeout: 5000 }).then(() => true).catch(() => false));
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:205:    await p.waitForTimeout(500);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:214:    ok('Ouverture : « Cocher les conformes » actif, « Créer les produits cochés » inactif (rien de coché)',
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:219:    await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, await fenetre(), { timeout: 60000 });
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:220:    await p.waitForTimeout(500);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:234:    await bouton('Produits avec « ! »').click(); await p.waitForTimeout(300);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:236:    await bouton('Produits corrects').click(); await p.waitForTimeout(300);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:238:    await bouton(/^\s*Tous\s*$/).click(); await p.waitForTimeout(300);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:247:    await p.waitForTimeout(1500);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:252:    await p.waitForTimeout(1000);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:265:    await p.waitForTimeout(1500);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:271:    /* « Cocher les conformes » : lignes vertes sans « ! » encore en attente (1, 2, 4) */
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:272:    await bouton('Cocher les conformes').click(); await p.waitForTimeout(400);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:275:    ok('« Cocher les conformes » : lignes 1, 2 et 4 (vertes, sans « ! », en attente)', JSON.stringify(coches) === JSON.stringify([L[0].code, L[1].code, L[3].code]), JSON.stringify(coches));
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:279:    await bouton('Créer les produits cochés (3)').click(); await p.waitForTimeout(500);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:281:    ok('Premier clic : « Confirmer : créer 3 produits ? » dans le bouton, sans fenêtre, rien d\'écrit',
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:282:      arme.t === 'Confirmer : créer 3 produits ?' && !arme.boite && produitsDesCodes([L[0].code, L[1].code, L[3].code]).length === 0, JSON.stringify(arme));
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:283:    await bouton('Confirmer : créer 3 produits ?').click();
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:326:      await p.waitForTimeout(500);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:337:      await p.waitForTimeout(1500);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:340:      await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetre_id, { timeout: 60000 });
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:341:      await p.waitForTimeout(500);
src/test/e2e/import-bl/test-reconciliation-similarites-0312.js:356:      await p.waitForTimeout(500);
src/test/e2e/retours/test-reconciliation-desactives.js:37:    await p.waitForTimeout(3000);
src/test/e2e/retours/test-reconciliation-desactives.js:52:    await p.waitForTimeout(1500);
src/test/e2e/retours/test-reconciliation-desactives.js:63:    await p.waitForTimeout(600);
src/test/e2e/retours/test-reconciliation-desactives.js:70:    ok('L\'association se poursuit : le bouton demande d\'ajouter le code 9999999 (sans fenêtre)', /^Confirmer : ajouter le code 9999999 \?$/.test(suite.texte) && !suite.boite, JSON.stringify(suite));
src/test/e2e/retours/test-reconciliation-desactives.js:71:    await p.waitForTimeout(3500);
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:11: * reconciliation rouvert), la quantite gratuite est dans la colonne UG, jamais dans « Qte liv. » ; apres la creation
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:110:    await p.waitForTimeout(1200);
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:126:  const filtre = async (texte) => { await bouton(texte).click(); await p.waitForTimeout(400); return codesAffiches(); };
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:152:    /* ---------- retours du 07/12 : similarites verifiees d'office a l'ouverture, sans clic ---------- */
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:154:    const verifieSeul = await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetre_id, { timeout: 5000 }).then(() => true).catch(() => false);
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:155:    ok(`Ouverture : similarités vérifiées sans clic, en moins de 5 s (${Date.now() - t0} ms après l'affichage)`, verifieSeul);
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:156:    await p.waitForTimeout(500);
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:162:    ok('Ouverture sans clic : « Cocher les conformes » actif', await p.evaluate((id) => !Ext.getCmp(id).down('#btnCocher').isDisabled(), fenetre_id));
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:166:    await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetre_id, { timeout: 60000 });
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:167:    await p.waitForTimeout(500);
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:181:    await bouton('Cocher les conformes').click(); await p.waitForTimeout(400);
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:182:    await bouton('Créer les produits cochés (4)').click(); await p.waitForTimeout(600);
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:183:    await bouton('Confirmer : créer 4 produits ?').click();
src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js:211:    ok('Réconciliation rouverte : D seule, une fois, 0 payée et 5 UG', JSON.stringify(restants) === JSON.stringify([[P.D.code, 0, 5]]), JSON.stringify(restants));



exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command '$f=(rg --files | ? {$_ -match '"'ReconciliationPanel\\.js"'$'"'} | select -First 1); "'$a=Get-Content $f; 404..447 | % { "${_}: "+$a[$_-1] }; 150..193 | % { "${_}: "+$a[$_-1] }; rg -n '"'public JSONObject semblables|LIMIT|setMaxResults' src/main/java/rest/service/impl/TracesFicheService.java; rg -n 'moins de 5|5 s' D:/projet/p3/wars-import-bl-0712/journaux/ug-auto.log; rg -n 'setLoading: function|isDestroyed = true' src/main/webapp -g 'ext-all-debug.js' -m 4" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 562ms:
404:     // si l'utilisateur rouvre la rǸconciliation ultǸrieurement.
405:     persistRemaining: function () {
406:         var me = this;
407:         var remaining = Ext.Array.filter(me.rows, function (r) {
408:             return r.statut !== 'associe' && r.statut !== 'cree';
409:         });
410:         Ext.Ajax.request({
411:             url: '../commande?action=reconciliation-save&orderId=' + me.getOrderId(),
412:             method: 'POST',
413:             jsonData: {
414:                 grossisteId: me.getGrossisteId(),
415:                 nbReconnus: me.getNbReconnus(),
416:                 nbTotal: me.getNbTotal(),
417:                 nonReconnus: Ext.Array.map(remaining, function (r) {
418:                     /* l'etat de la verification ne se garde pas : elle se refait a la reouverture */
419:                     var c = Ext.apply({}, r);
420:                     delete c.anomalies;
421:                     delete c.sim;
422:                     delete c.semblables;
423:                     delete c.coche;
424:                     delete c.rang;
425:                     return c;
426:                 })
427:             }
428:         });
429:     },
430: 
431:     badges: function (rec) {
432:         var sim = rec.get('sim');
433:         var anomalies = rec.get('anomalies') || [];
434:         var semblables = rec.get('semblables') || [];
435:         var html = '';
436:         if (sim === 'vert') {
437:             html += '<span class="reconcile-badge reconcile-badge-vert" data-qtip="Aucun produit semblable"'
438:                 + ' style="display:inline-block;padding:1px 6px;border-radius:9px;background:#2e7d32;color:#fff;font-size:11px;">OK</span>';
439:         } else if (sim === 'rouge') {
440:             var liste = Ext.Array.map(semblables, function (s) {
441:                 return Ext.String.htmlEncode((s.nom || '') + (s.cip ? ' (' + s.cip + ')' : '') + ' : ' + (s.par || ''));
442:             }).join('<br>');
443:             html += '<span class="reconcile-badge reconcile-badge-rouge" data-qtip="'
444:                 + Ext.String.htmlEncode('<b>�? vǸrifier</b><br>' + liste) + '"'
445:                 + ' style="display:inline-block;padding:1px 6px;border-radius:9px;background:#c62828;color:#fff;font-size:11px;">�? vǸrifier</span>';
446:         } else {
447:             html += '<span class="reconcile-badge reconcile-badge-attente" data-qtip="SimilaritǸs non vǸrifiǸes" style="color:#9e9e9e;">�?"</span>';
150:                     itemId: 'barreReconciliation',
151:                     border: false,
152:                     padding: '2 10',
153:                     items: [
154:                         {
155:                             xtype: 'button',
156:                             itemId: 'btnVerifier',
157:                             text: 'VǸrifier les similaritǸs',
158:                             iconCls: 'searchicon',
159:                             tooltip: 'Cherche, pour chaque ligne, un produit existant de mǦme code ou de nom semblable',
160:                             handler: function () {
161:                                 me.verifier(true);
162:                             }
163:                         },
164:                         '-',
165:                         {xtype: 'tbtext', text: 'Afficher :'},
166:                         filtre('tous', 'Tous', 'Toutes les lignes'),
167:                         filtre('corrects', 'Produits corrects', 'Lignes sans information manquante'),
168:                         filtre('incomplets', 'Produits avec �� ! ��', 'Lignes dont une information manque ou est incorrecte'),
169:                         '->',
170:                         {
171:                             xtype: 'button',
172:                             itemId: 'btnCocher',
173:                             text: 'Cocher les conformes',
174:                             tooltip: 'Coche les lignes vertes, sans point d\'exclamation (apr��s la vǸrification)',
175:                             disabled: true,
176:                             handler: function () {
177:                                 me.cocherConformes();
178:                             }
179:                         },
180:                         {
181:                             xtype: 'button',
182:                             itemId: 'btnCreerMasse',
183:                             text: 'CrǸer les produits cochǸs (0)',
184:                             iconCls: 'addicon',
185:                             disabled: true,
186:                             handler: function (b) {
187:                                 var n = me.lignesCochees().length;
188:                                 if (!n) {
189:                                     return;
190:                                 }
191:                                 PrestigeConfirmation.bouton(b, 'Confirmer : crǸer ' + n + ' produit' + (n > 1 ? 's' : '') + ' ?', function () {
192:                                     me.creerEnMasse();
193:                                 });
85:                .setParameter(1, id).setMaxResults(20).getResultList()) {
110:                refs, debut, finExclue).setMaxResults(HistoriqueFiche.MAXI + 1).getResultList()) {
168:                .setMaxResults(10).getResultList();
183:                    + " ORDER BY e.dt_CREATED DESC").setParameter(1, refs).setParameter(2, type).setMaxResults(1)
205:    public JSONObject semblables(String cipSaisi, String nomSaisi) {
13:PASS  Ouverture : similarités vérifiées sans clic, en moins de 5 s (4 ms après l'affichage)
src/main/webapp\general\ext\ext-all-debug.js:31609:                me.isDestroyed = true;
src/main/webapp\general\ext\ext-all-debug.js:43727:            me.isDestroyed = true;

codex
Les journaux confirment les six échecs attendus sur la version de référence et les six réussites après le changement. Je vérifie maintenant les cas où deux requêtes se chevauchent, ainsi que ce que les tests couvrent à la réouverture.
exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command "rg -n 'reconciliation-save|function setLoading|setLoading *:|getMaskTarget' src/main/webapp/general/ext/ext-all-debug.js src/main/java -m 12; "'$a=Get-Content src/main/java/rest/service/impl/TracesFicheService.java; 200..266 | % {"${_}: "+$a[$_-1]}; $a=Get-Content src/test/e2e/import-bl/test-reconciliation-similarites-0312.js; 323..345 | % {"${_}: "+$a[$_-1]}; rg -n '"'function importer|const importer|fenetre_id|waitForTimeout' src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 433ms:
src/main/webapp/general/ext/ext-all-debug.js:30870:            target = this.getMaskTarget(),
src/main/webapp/general/ext/ext-all-debug.js:30881:        this.getMaskTarget().unmask();
src/main/webapp/general/ext/ext-all-debug.js:30884:    getMaskTarget: function(){
src/main/webapp/general/ext/ext-all-debug.js:33761:    setLoading : function(load, targetEl) {
src/main/webapp/general/ext/ext-all-debug.js:40480:            target = me.getMaskTarget();
src/main/webapp/general/ext/ext-all-debug.js:40526:    getMaskTarget: function() {
src/main/webapp/general/ext/ext-all-debug.js:100544:    getMaskTarget: function(){
src/main/java\fileupload\FileFormaManager.java:105:        if ("reconciliation-save".equals(request.getParameter("action"))) {
200:      * candidats viennent des index de str_DESCRIPTION et de int_CIP (motifs LIKE en prefixe, moins de 2 ms sur 22 000
201:      * fiches) ; la regle est verifiee ici. Dix articles au plus ; nom avant CIP.
202:      */
203:     @SuppressWarnings("unchecked")
204:     @javax.ejb.TransactionAttribute(javax.ejb.TransactionAttributeType.NOT_SUPPORTED)
205:     public JSONObject semblables(String cipSaisi, String nomSaisi) {
206:         JSONArray data = new JSONArray();
207:         java.util.Set<String> vus = new java.util.HashSet<>();
208:         List<String> motifsNom = util.ArticleSemblable.motifsNom(nomSaisi);
209:         if (!motifsNom.isEmpty()) {
210:             StringBuilder cond = new StringBuilder(" WHERE f.str_STATUT = 'enable' AND (");
211:             for (int i = 0; i < motifsNom.size(); i++) {
212:                 cond.append(i == 0 ? "" : " OR ").append("f.str_DESCRIPTION LIKE ?").append(i + 1);
213:             }
214:             cond.append(")");
215:             /*
216:              * sans l'index impose, l'optimiseur part du statut : 8 ms au lieu de 2 ms (mesure du 02/12, 22 000 fiches)
217:              */
218:             List<Object[]> lus;
219:             try {
220:                 lus = candidats("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_DESCRIPTION FROM t_famille f"
221:                         + " FORCE INDEX (t_famille_str_Desc)" + cond, motifsNom);
222:             } catch (javax.persistence.PersistenceException e) {
223:                 lus = candidats("SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_DESCRIPTION FROM t_famille f" + cond,
224:                         motifsNom);
225:             }
226:             for (Object[] r : lus) {
227:                 if (data.length() < 10 && util.ArticleSemblable.nomSemblable(nomSaisi, (String) r[2])
228:                         && vus.add((String) r[0])) {
229:                     data.put(semblable(r, "nom"));
230:                 }
231:             }
232:         }
233:         List<String> motifsCip = util.ArticleSemblable.motifsCip(cipSaisi);
234:         if (!motifsCip.isEmpty() && StringUtils.trimToEmpty(cipSaisi).length() >= 6) {
235:             StringBuilder sql = new StringBuilder(
236:                     "SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_DESCRIPTION FROM t_famille f"
237:                             + " WHERE f.str_STATUT = 'enable' AND (");
238:             for (int i = 0; i < motifsCip.size(); i++) {
239:                 sql.append(i == 0 ? "" : " OR ").append("f.int_CIP LIKE ?").append(i + 1);
240:             }
241:             for (Object[] r : candidats(sql.append(")").toString(), motifsCip)) {
242:                 if (data.length() < 10 && util.ArticleSemblable.cipSemblable(cipSaisi, (String) r[1])
243:                         && vus.add((String) r[0])) {
244:                     data.put(semblable(r, "CIP"));
245:                 }
246:             }
247:         }
248:         return new JSONObject().put("success", true).put("data", data);
249:     }
250: 
251:     @SuppressWarnings("unchecked")
252:     private List<Object[]> candidats(String sql, List<String> motifs) {
253:         javax.persistence.Query q = em.createNativeQuery(sql);
254:         for (int i = 0; i < motifs.size(); i++) {
255:             q.setParameter(i + 1, motifs.get(i));
256:         }
257:         return q.getResultList();
258:     }
259: 
260:     private static JSONObject semblable(Object[] r, String par) {
261:         return new JSONObject().put("id", r[0]).put("cip", StringUtils.trimToEmpty((String) r[1]))
262:                 .put("nom", StringUtils.trimToEmpty((String) r[2])).put("par", par);
263:     }
264: }
265: 
266: 
323:     await fermer();
324:     for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
325:       await p.setViewportSize({ width: w, height: h });
326:       await p.waitForTimeout(500);
327:       /* reouverture par la liste des commandes (bouton �� RǸconcilier les produits non reconnus �� de la ligne) */
328:       await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('i_order_manager', '', '', ''));
329:       /* la commande est cherchee par sa reference, comme le fait l'utilisateur (champ �� Recherche �� puis Entree) */
330:       await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').rendered, null, { timeout: 30000 });
331:       await p.fill('#' + await p.evaluate(() => Ext.getCmp('rechecher').inputEl.id), refE);
332:       await p.keyboard.press('Enter');
333:       await p.waitForFunction((id) => Ext.getCmp('OderGrid') && Ext.getCmp('OderGrid').getStore().findExact('lg_ORDER_ID', id) >= 0, corpsE.orderId, { timeout: 30000 });
334:       const rang = await p.evaluate((id) => Ext.getCmp('OderGrid').getStore().findExact('lg_ORDER_ID', id), corpsE.orderId);
335:       await p.locator('#OderGrid .x-grid-row').nth(rang).locator('img[data-qtip="RǸconcilier les produits non reconnus"], img[data-qtip="RǸconcilier les produits non reconnus "]').first().click();
336:       await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((x) => /RǸconciliation/.test(x.title || '') && x.isVisible()), null, { timeout: 20000 });
337:       await p.waitForTimeout(1500);
338:       fenetre_id = await fenetre();
339:       await bouton('VǸrifier les similaritǸs').click();
340:       await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetre_id, { timeout: 60000 });
341:       await p.waitForTimeout(500);
342:       const mesure = await p.evaluate((id) => {
343:         const win = Ext.getCmp(id), g = win.getGrid(), v = g.getView().getEl().dom, r = win.getEl().dom.getBoundingClientRect();
344:         const dessus = (sel) => Array.from(win.getEl().dom.querySelectorAll(sel)).filter((x) => x.offsetWidth > 0).every((x) => {
345:           const b = x.getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
88:  const importer = async () => {
110:    await p.waitForTimeout(1200);
122:  }, fenetre_id);
126:  const filtre = async (texte) => { await bouton(texte).click(); await p.waitForTimeout(400); return codesAffiches(); };
127:  let fenetre_id = null;
133:    fenetre_id = await fenetre();
154:    const verifieSeul = await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetre_id, { timeout: 5000 }).then(() => true).catch(() => false);
156:    await p.waitForTimeout(500);
162:    ok('Ouverture sans clic : « Cocher les conformes » actif', await p.evaluate((id) => !Ext.getCmp(id).down('#btnCocher').isDisabled(), fenetre_id));
166:    await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetre_id, { timeout: 60000 });
167:    await p.waitForTimeout(500);
181:    await bouton('Cocher les conformes').click(); await p.waitForTimeout(400);
182:    await bouton('Créer les produits cochés (4)').click(); await p.waitForTimeout(600);
184:    await p.waitForFunction((id) => { const r = Ext.getCmp(id).down('#rapport'); return r.isVisible() && /Création en masse/.test(r.getEl().dom.innerText); }, fenetre_id, { timeout: 120000 });
185:    const rapport = await p.evaluate((id) => Ext.getCmp(id).down('#rapport').getEl().dom.innerText, fenetre_id);

exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command '$a=Get-Content src/main/java/rest/CommandeRessource.java; 818..838|%{"${_}: "+$a[$_-1]}; $a=Get-Content src/main/webapp/general/ext/ext-all-debug.js; 33761..33791|%{"${_}: "+$a[$_-1]}; 100538..100552|%{"${_}: "+$a[$_-1]}; git diff --check' in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 965ms:
818:     public Response verifierReconciliation(String corps) {
819:         if (servletRequest.getSession().getAttribute(Constant.AIRTIME_USER) == null) {
820:             return Response.ok()
821:                     .entity(new JSONObject().put("success", false).put("msg", Constant.DECONNECTED_MESSAGE).toString())
822:                     .build();
823:         }
824:         try {
825:             JSONObject j = new JSONObject(corps == null || corps.isEmpty() ? "{}" : corps);
826:             org.json.JSONArray lignes = j.optJSONArray("lignes");
827:             return Response.ok().entity(verificationReconciliation
828:                     .verifier(lignes == null ? new org.json.JSONArray() : lignes, j.optBoolean("similarites", false))
829:                     .toString()).build();
830:         } catch (JSONException e) {
831:             return Response.ok()
832:                     .entity(new JSONObject().put("success", false).put("msg", "RequǦte illisible.").toString()).build();
833:         }
834:     }
835: 
836:     @POST
837:     @Path("reconcilier-ligne")
838:     public Response reconcilierLigne(ReconcilierLigneDTO dto) throws JSONException {
33761:     setLoading : function(load, targetEl) {
33762:         var me = this,
33763:             config = {
33764:                 target: me
33765:             };
33766: 
33767:         if (me.rendered) {
33768:             Ext.destroy(me.loadMask);
33769:             me.loadMask = null;
33770: 
33771:             if (load !== false && !me.collapsed) {
33772:                 if (Ext.isObject(load)) {
33773:                     Ext.apply(config, load);
33774:                 } else if (Ext.isString(load)) {
33775:                     config.msg = load;
33776:                 }
33777:                 
33778:                 if (targetEl) {
33779:                     Ext.applyIf(config, {
33780:                         useTargetEl: true
33781:                     });
33782:                 }
33783:                 me.loadMask = new Ext.LoadMask(config);
33784:                 me.loadMask.show();
33785:             }
33786:         }
33787:         return me.loadMask;
33788:     },
33789: 
33790:     beforeSetPosition: function () {
33791:         var me = this,
100538:                 },
100539:                 element: 'el'
100540:             }
100541:         }; 
100542:     },
100543:     
100544:     getMaskTarget: function(){
100545:         
100546:         
100547:         return Ext.isGecko ? this.inputCmp.el : this.bodyEl;
100548:     },
100549: 
100550:     
100551:     setReadOnly: function(readOnly) {
100552:         var me = this,
warning: in the working copy of 'src/test/e2e/import-bl/test-reconciliation-similarites-0312.js', LF will be replaced by CRLF the next time Git touches it
warning: in the working copy of 'src/test/e2e/import-bl/test-ug-filtre-reconciliation-0712.js', LF will be replaced by CRLF the next time Git touches it

codex
La vérification automatique à l’ouverture est confirmée sur les petits BL des journaux. Le principal risque introduit est qu’une erreur dans la recherche de similarités prive aussi l’écran du contrôle de TVA et des champs manquants.

1. **Gravité moyenne · Introduit à l’ouverture · `ReconciliationPanel.js:116, 344–374`.** La même requête calcule désormais les anomalies et les similarités. Si une recherche catalogue échoue après le calcul des anomalies, l’écran retire le masque et affiche « Vérification impossible », mais les `!` restent absents et « Cocher les conformes » reste inactif. Auparavant, le contrôle initial pouvait aboutir indépendamment de la recherche catalogue. Le bouton permet une relance complète.

2. **Gravité moyenne · Préexistant, désormais possible dès l’ouverture · `ReconciliationPanel.js:156–162, 324–355, 482–493, 682–728`.** Le bouton de relance reste actif pendant la vérification automatique et chaque réponse peut retirer le masque. Sur un BL lent, une relance peut finir alors que la première requête tourne encore. L’utilisateur peut alors modifier la TVA, cocher des lignes et lancer une création en masse. Si la première réponse arrive ensuite, elle peut réappliquer l’ancienne TVA et retirer le masque de création. La création en masse conserve des références vers les lignes, donc une ligne encore dans la file peut être créée avec la TVA réappliquée. Avec une seule vérification initiale en cours, la grille est masquée et les cases sont indisponibles tant que les badges n’ont pas été calculés.

3. **Gravité moyenne · Coût introduit à chaque ouverture · `ReconciliationPanel.js:116, 324–330` et `VerificationReconciliationService.java:53–85`.** Chaque ouverture, y compris celle d’une réconciliation sauvegardée, lance des recherches catalogue par ligne. Les mesures fournies sont rassurantes jusqu’à 200 lignes avec une seule session. Un BL beaucoup plus grand ou plusieurs ouvertures simultanées peuvent prolonger le masque, avec un délai client de 300 s. Si l’utilisateur ferme entre-temps, les callbacks ignorent la fenêtre détruite (`ReconciliationPanel.js:337–374`), mais la recherche déjà lancée continue côté serveur.

4. **Gravité faible · Limite des nouveaux contrôles · `test-ug-filtre-reconciliation-0712.js:110, 153–162` et `test-reconciliation-similarites-0312.js:148, 203–205`.** Les six assertions UG passent bien de l’échec à la réussite, de **39/45 à 45/45**. Le **58/58** de 0312 confirme les badges attendus sur huit lignes DPCI, les cases initialement décochées et l’état des boutons, sans clic. Le délai de cinq secondes commence après l’attente déjà intégrée à l’ouverture. Les **4 ms** du journal UG mesurent le temps d’observation du drapeau à ce stade.

5. **Gravité faible · Couverture préexistante, devenue insuffisante pour le nouveau parcours · `test-ug-filtre-reconciliation-0712.js:165–183, 211` et `test-reconciliation-similarites-0312.js:218–220, 335–341`.** UG vérifie que seule la ligne D reste à la réouverture. Le scénario à 45 lignes vérifie l’ergonomie après un clic manuel. Les deux créations en masse passent elles aussi par une relance manuelle. Comme `verifie` reste à `true` après le premier succès, l’attente qui suit le clic peut se terminer avant la réponse de la relance. Ces scénarios laissent donc sans preuve le recalcul automatique à la réouverture, la fin effective d’une relance et la création en masse à partir du seul résultat automatique.

Le **13/13** de `desac-auto.log` confirme la réactivation du produit, la demande d’ajout affichée dans le bouton, puis le CIP inchangé et l’absence de code grossiste `9999999` après 3,5 s sans confirmation d’ajout. L’ajout confirmé est hors du scénario testé.

Relecture effectuée en lecture seule à partir du diff, du code et des quatre journaux. Aucun fichier modifié, aucun accès en écriture à la base, aucun serveur ni test d’écran lancé.

---

## Reconfirmation par Claude Code (07/12)

| Point Codex | Reconfirmation | Test | Suite |
|---|---|---|---|
| 1. Echec de la recherche de similarites : les « ! » ne s'affichent pas non plus | Exact en theorie : une seule requete pour les anomalies et les similarites. Jamais observe ; aucun moyen de provoquer l'echec par le vrai chemin. Le message « Vérification impossible » s'affiche et le bouton relance. | — | Non corrige (suspecte) |
| 2. Relance pendant la verification d'office : deux reponses croisees | Preexistant (double clic sur le bouton, deja possible). La grille est masquee pendant la verification ; le bouton reste cliquable. | — | Non corrige (suspecte, preexistant) |
| 3. Cout a chaque ouverture | Mesure : ~3,5 ms par ligne, 200 lignes 0,7 s ; 45 lignes rouvertes : verifiees en moins de 5 s aux trois tailles d'ecran. | 0312, reouverture | Rien a faire |
| 4. Le delai de 5 s part apres l'attente de l'ouverture | Exact : le plafond porte sur l'affichage de la fenetre, la mesure de duree est faite a part (mesure-similarites-0712.js). | — | Rien a faire |
| 5. Reouverture et creation en masse sans clic non prouvees | **Exact.** | UG : le clic manuel est retire, filtres / « Cocher les conformes » / creation en masse partent du resultat d'office (45/45) ; 0312 : reouverture de 45 lignes par la liste des commandes, verifiee sans clic (61/61) | **Tests completes** |
