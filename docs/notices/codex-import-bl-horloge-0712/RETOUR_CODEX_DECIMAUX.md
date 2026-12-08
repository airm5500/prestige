Je vais lire la notice et vérifier l’état du dépôt avant d’appliquer les consignes.
exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command "git status --short; rg --files -g AGENTS.md -g '"'!node_modules'"'" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 exited 1 in 164ms:
 M src/main/java/fileupload/FileFormaManager.java
 M src/main/java/fileupload/FusionUgReconciliation.java
 M src/main/java/fileupload/OrderItem.java
 M src/main/java/rest/service/impl/ImportBlMasseService.java
 M src/test/java/fileupload/FusionUgReconciliationCoherenceTest.java
 M src/test/java/rest/service/impl/NonReconnuUgTest.java
?? 2026_12_7.log
?? src/test/e2e/import-bl/test-prix-decimaux-dpci-0712.js

exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command "Get-Content -Raw -Encoding UTF8 -LiteralPath 'docs/notices/codex-import-bl-horloge-0712/CONSIGNES_CODEX_DECIMAUX.md'" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 279ms:
# Contre-verification par Codex : prix decimaux d'un BL DPCI pris pour une ligne d'UG (08/12)

Relecture EN LECTURE SEULE des modifications non commitees (`git diff`, plus le nouveau fichier
`src/test/e2e/import-bl/test-prix-decimaux-dpci-0712.js`). Ne rien modifier, ne rien ecrire en base, ne lancer aucun
test d'ecran ni serveur.

Defaut (point 3 de `RETOUR_CODEX.md`) : une ligne DPCI est une ligne d'UG si PA et PV valent 0. La lecture classait
bien sur les prix decimaux, mais la liste des produits non reconnus porte des prix tronques en entiers ; la fusion des
UG (`FusionUgReconciliation`) reclassait sur ces prix : une ligne payee a 0.5 / 0.5 (ou 0.5 / 0.9) devenait une ligne
d'UG. Reproduit a l'ecran : F 4 payees a 0.5 + 2 UG sortait � 0 payee, 6 UG � ; G 3 payees a 0.5 / 0.9 sortait � 3 UG �.

Correction : le classement de la lecture est transmis dans le champ `ligneUg` et prime dans
`FusionUgReconciliation.ligneUg` (sans ce champ, reconciliation enregistree avant : regle des prix nuls comme avant).
- import d'une commande : `FileFormaManager` (DPCI) -> `OrderItem.ligneUg` -> JSON `ligneUg` ;
- import en masse : `ImportBlMasseService.nonReconnu` (DPCI), prix decimaux des colonnes D et E.
Les prix restent tronques en entiers (francs entiers partout dans Prestige) : hors sujet.

Tests : `test-prix-decimaux-dpci-0712.js` 5/9 sur l'ancien code (4 echecs), `NonReconnuUgTest.prixDecimaux` et
`FusionUgReconciliationCoherenceTest.marqueurLigneUg` en echec sur l'ancien code, verts apres. Journaux :
D:/projet/p3/wars-import-bl-0712/journaux (decimaux-ref.log, *-dec.log).

Questions : regression (ecran de reconciliation qui lirait `ligneUg`, autres modeles, reconciliation rouverte,
creation du produit et ligne de commande, import en masse) ? Les tests prouvent-ils ce qu'ils disent ? Liste
numerotee : fichier et ligne, gravite, introduit ou preexistant, scenario concret. � aucun point � s'il n'y a rien.


exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command 'git diff; Get-Content src/test/e2e/import-bl/test-prix-decimaux-dpci-0712.js' in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command "rg -n 'ligneUg|FusionUgReconciliation' src/main; Get-ChildItem 'D:/projet/p3/wars-import-bl-0712/journaux' -Name | Select-String 'dec'" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 529ms:
diff --git a/src/main/java/fileupload/FileFormaManager.java b/src/main/java/fileupload/FileFormaManager.java
index 025758a27..8e1663570 100644
--- a/src/main/java/fileupload/FileFormaManager.java
+++ b/src/main/java/fileupload/FileFormaManager.java
@@ -405,7 +405,9 @@ public class FileFormaManager extends HttpServlet {
                                 .prixUn(Double.valueOf(cSVRecord.get(4)).intValue())
                                 .cmde(Integer.valueOf(cSVRecord.get(7)))// c'est valeur n'est pas explique a cette
                                 // date19/12/2020
-                                .prixAchat(Double.valueOf(cSVRecord.get(3)).intValue());
+                                .prixAchat(Double.valueOf(cSVRecord.get(3)).intValue())
+                                /* contre-verification du 07/12 : classement sur les prix decimaux (0.5 : payee) */
+                                .ligneUg(ligneUg);
                         items.add(orderItem);
                     }
                     if ((count % 20) == 0) {
@@ -742,6 +744,9 @@ public class FileFormaManager extends HttpServlet {
             }
             obj.add("facture", item.getFacture() != null ? item.getFacture() : "");
             obj.add("ligne", item.getLigne() != null ? item.getLigne() : 0);
+            if (item.getLigneUg() != null) {
+                obj.add(FusionUgReconciliation.MARQUEUR_UG, item.getLigneUg());
+            }
             arrayBuilder.add(obj);
         }
         return arrayBuilder.build();
diff --git a/src/main/java/fileupload/FusionUgReconciliation.java b/src/main/java/fileupload/FusionUgReconciliation.java
index 77ccafe4d..d20b3e22a 100644
--- a/src/main/java/fileupload/FusionUgReconciliation.java
+++ b/src/main/java/fileupload/FusionUgReconciliation.java
@@ -28,11 +28,23 @@ public final class FusionUgReconciliation {
     private FusionUgReconciliation() {
     }
 
-    /** Ligne d'unites gratuites du modele DPCI : prix d'achat et prix de vente a 0. */
+    /**
+     * Ligne d'unites gratuites du modele DPCI : prix d'achat et prix de vente a 0.
+     * <p>
+     * Contre-verification du 07/12 : la liste porte des prix tronques en entiers ; une ligne payee a 0.5 / 0.5 y vaut 0
+     * / 0 et passait pour une ligne d'UG. Le classement fait a la lecture du fichier, sur les prix decimaux, est donc
+     * transmis dans {@code ligneUg} et prime ; sans lui (reconciliation enregistree avant), regle des prix nuls.
+     */
     static boolean ligneUg(JSONObject l) {
+        if (l.has(MARQUEUR_UG) && !l.isNull(MARQUEUR_UG)) {
+            return l.optBoolean(MARQUEUR_UG, false);
+        }
         return CumulLigneImport.estLigneUgDpci(l.optDouble("prixAchat", 0d), l.optDouble("prixUn", 0d));
     }
 
+    /** Champ de la liste : ligne d'unites gratuites selon les prix decimaux du fichier. */
+    public static final String MARQUEUR_UG = "ligneUg";
+
     private static String code(JSONObject l) {
         return l.optString("cip", "").trim();
     }
diff --git a/src/main/java/fileupload/OrderItem.java b/src/main/java/fileupload/OrderItem.java
index 7908d134e..11980b9b0 100644
--- a/src/main/java/fileupload/OrderItem.java
+++ b/src/main/java/fileupload/OrderItem.java
@@ -105,6 +105,21 @@ public class OrderItem implements Serializable {
         return this;
     }
 
+    /**
+     * Contre-verification du 07/12 : ligne d'unites gratuites DPCI selon les prix DECIMAUX du fichier (les prix gardes
+     * ici sont tronques : 0.5 devient 0) ; null hors DPCI.
+     */
+    private Boolean ligneUg;
+
+    public Boolean getLigneUg() {
+        return ligneUg;
+    }
+
+    public OrderItem ligneUg(Boolean ligneUg) {
+        this.ligneUg = ligneUg;
+        return this;
+    }
+
     public OrderItem prixUn(Integer prixUn) {
         this.prixUn = prixUn;
         return this;
diff --git a/src/main/java/rest/service/impl/ImportBlMasseService.java b/src/main/java/rest/service/impl/ImportBlMasseService.java
index 2a6e3c712..39312e2dd 100644
--- a/src/main/java/rest/service/impl/ImportBlMasseService.java
+++ b/src/main/java/rest/service/impl/ImportBlMasseService.java
@@ -313,6 +313,12 @@ public class ImportBlMasseService {
              */
             o.put("cmde", entier(c, 7)).put("cmdeL", l.getQuantite()).put("tva", tva(l)).put("facture", "").put("ligne",
                     entier(c, 0));
+            /*
+             * contre-verification du 07/12 : classement sur les prix DECIMAUX du fichier (colonnes D et E) ; les prix
+             * de la liste sont tronques (0.5 devient 0) et une ligne payee a 0.5 passait pour une ligne d'UG
+             */
+            o.put(fileupload.FusionUgReconciliation.MARQUEUR_UG,
+                    fileupload.CumulLigneImport.estLigneUgDpci(decimal(c, 3), decimal(c, 4)));
         } else {
             o.put("cmde", entier(c, 5)).put("cmdeL", l.getQuantite()).put("tva", tva(l))
                     .put("facture", c.size() > 1 ? c.get(1) : "").put("ligne", entier(c, 2));
@@ -321,6 +327,15 @@ public class ImportBlMasseService {
     }
 
     /** Plan du 03/12, point 4 : taux du fichier tel que lu ; null (et non plus 0) s'il est illisible. */
+    /** Valeur decimale de la colonne {@code i}, 0 si absente ou illisible (ligne deja controlee au decoupage). */
+    private static double decimal(List<String> c, int i) {
+        try {
+            return c.size() > i ? Double.parseDouble(c.get(i).trim()) : 0d;
+        } catch (RuntimeException e) {
+            return 0d;
+        }
+    }
+
     private static Object tva(DecoupageBl.Ligne l) {
         Double t = fileupload.TvaImport.taux(l.getTaux());
         return t == null ? JSONObject.NULL : t;
diff --git a/src/test/java/fileupload/FusionUgReconciliationCoherenceTest.java b/src/test/java/fileupload/FusionUgReconciliationCoherenceTest.java
index cdd4354a2..8671af1f1 100644
--- a/src/test/java/fileupload/FusionUgReconciliationCoherenceTest.java
+++ b/src/test/java/fileupload/FusionUgReconciliationCoherenceTest.java
@@ -74,6 +74,26 @@ class FusionUgReconciliationCoherenceTest {
         assertEquals(0, s.getJSONObject(3).getInt("ug"));
     }
 
+    @Test
+    @DisplayName("Marqueur « ligneUg » de la lecture du fichier : il prime sur les prix tronqués (0,5 lu, 0 affiché)")
+    void marqueurLigneUg() {
+        /* contre-verification Codex du 07/12 : ligne payee a 0.5 / 0.5, prix tronques a 0 dans la liste */
+        JSONObject payee = ligne("444", 4, 0, 0, 0).put("ligneUg", false);
+        JSONObject ug = ligne("444", 2, 0, 0, 0).put("ligneUg", true);
+        JSONArray s = FusionUgReconciliation.dpci(new JSONArray().put(payee).put(ug));
+        assertEquals(1, s.length(), s.toString());
+        assertEquals(4, s.getJSONObject(0).getInt("cmdeL"));
+        assertEquals(2, s.getJSONObject(0).getInt("ug"));
+        /* sans marqueur (reconciliation enregistree avant), la regle des prix nuls s'applique comme avant */
+        JSONArray t = FusionUgReconciliation.dpci(new JSONArray().put(ligne("555", 3, 0, 0, 0)));
+        assertEquals(0, t.getJSONObject(0).getInt("cmdeL"));
+        assertEquals(3, t.getJSONObject(0).getInt("ug"));
+        /* marqueur faux sur une ligne a prix non nuls, vrai sur une ligne a prix non nuls : le marqueur decide */
+        JSONArray u = FusionUgReconciliation.dpci(new JSONArray().put(ligne("666", 5, 0, 7, 9).put("ligneUg", true)));
+        assertEquals(0, u.getJSONObject(0).getInt("cmdeL"));
+        assertEquals(5, u.getJSONObject(0).getInt("ug"));
+    }
+
     @Test
     @DisplayName("Liste vide ou absente")
     void vide() {
diff --git a/src/test/java/rest/service/impl/NonReconnuUgTest.java b/src/test/java/rest/service/impl/NonReconnuUgTest.java
index 410586eed..6dc1e8b4c 100644
--- a/src/test/java/rest/service/impl/NonReconnuUgTest.java
+++ b/src/test/java/rest/service/impl/NonReconnuUgTest.java
@@ -39,6 +39,27 @@ class NonReconnuUgTest {
         assertEquals(0, o.getInt("ug"));
     }
 
+    @Test
+    @DisplayName("Prix décimaux 0,5 : ligne payée (tronquée à 0 pour l'affichage), sa ligne d'UG la rejoint")
+    void prixDecimaux() {
+        /*
+         * contre-verification Codex du 07/12 : PA et PV a 0.5, tronques a 0 dans la liste ; la fusion reclassait la
+         * ligne payee en ligne d'UG (4 payees devenaient 4 UG, puis 6 UG avec la vraie ligne d'UG)
+         */
+        JSONObject payee = dpci("8530141", "0.5", "0.5", "4");
+        assertEquals(4, payee.getInt("cmdeL"));
+        assertEquals(0, payee.getInt("ug"));
+        assertEquals(false, payee.getBoolean("ligneUg"));
+        assertEquals(true, dpci("8530141", "0.0", "0.0", "2").getBoolean("ligneUg"));
+        JSONArray s = FusionUgReconciliation.dpci(new JSONArray().put(payee).put(dpci("8530141", "0.0", "0.0", "2"))
+                .put(dpci("8530142", "0.5", "0.9", "3")));
+        assertEquals(2, s.length(), s.toString());
+        assertEquals(4, s.getJSONObject(0).getInt("cmdeL"), s.toString());
+        assertEquals(2, s.getJSONObject(0).getInt("ug"), s.toString());
+        assertEquals(3, s.getJSONObject(1).getInt("cmdeL"), s.toString());
+        assertEquals(0, s.getJSONObject(1).getInt("ug"), s.toString());
+    }
+
     @Test
     @DisplayName("Cas de l'officine : une seule ligne à créer, 10 payées et 1 UG")
     void fusion() {
/* CONTRE-VERIFICATION DU 07/12 : PRIX DECIMAUX D'UN BL DPCI (0,5) PRIS POUR UNE LIGNE D'UG.
 *
 * Une ligne DPCI est une ligne d'unites gratuites si son prix d'achat ET son prix de vente valent 0. La lecture du
 * fichier classait bien la ligne sur les prix decimaux (0.5 : payante), mais la liste des produits non reconnus,
 * aux prix tronques en entiers (0), etait reclassee : une ligne payante a 0,5 devenait une ligne d'UG (boites payees
 * passees en UG, ligne fusionnee a une autre).
 * Par le vrai chemin (compte d'essai, vrais clics), un BL DPCI de 5 lignes, 3 produits inconnus :
 *  - F : 4 payees a 0.5 / 0.5, puis 2 UG (0 / 0) ;
 *  - G : 3 payees a 0.5 / 0.9 ;
 *  - H : 6 payees a 1250 / 1700, puis 1 UG.
 * Rapprochement reponse de l'import = ecran (�� Qte liv. ��, UG) = fichier de reconciliation rouvert ; bilan : aucune
 * ligne de commande pour ces produits inconnus. Tout est retire a la fin.
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const fs = require('fs');
const os = require('os');
const path = require('path');

const DOMAINE = process.env.PAYARA_DOMAINE || 'D:\\payara5\\payara5\\glassfish\\domains\\domain1';
const WEB_INF = path.join(DOMAINE, 'applications', 'prestige', 'WEB-INF');
const MARQUE = 'ZZE2E';
const NOM = 'e2e-prix-decimaux-0712';
const DPCI = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = 'DPCI' AND str_STATUT = 'enable' LIMIT 1");
const TABLES = q("SELECT c.TABLE_NAME FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME"
  + " WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'lg_FAMILLE_ID' AND t.TABLE_TYPE = 'BASE TABLE' ORDER BY 1").split(/\r?\n/).filter(Boolean);

const codesPris = new Set();
function codeLibre() {
  for (;;) {
    const c = '99' + String(10000 + Math.floor(Math.random() * 89999));
    if (codesPris.has(c)) { continue; }
    const n = q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '${c}%' OR int_EAN13 LIKE '${c}%') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '${c}%')`);
    if (n === '0') { codesPris.add(c); return c; }
  }
}
const produitsDesCodes = (codes) => q(`SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE int_CIP IN (${codes.map((c) => "'" + c + "'").join(',')})`).split(',').filter(Boolean);
const commandes = [];
let parametre = null;

function retirer() {
  const ids = produitsDesCodes([...codesPris]);
  if (ids.length) {
    const l = ids.map((x) => "'" + x + "'").join(',');
    for (const t of TABLES.filter((x) => x !== 't_famille')) { exec(`DELETE FROM \`${t}\` WHERE lg_FAMILLE_ID IN (${l})`); }
    exec(`DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${l})`);
  }
  for (const c of commandes) {
    exec(`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}'; DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${c}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${c}';`);
  }
  if (parametre !== null) {
    exec("UPDATE t_parameters SET str_VALUE = '" + parametre.replace(/'/g, "''") + "' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
  }
  try {
    for (const f of fs.readdirSync(WEB_INF).filter((x) => x.startsWith(NOM))) { fs.unlinkSync(path.join(WEB_INF, f)); }
  } catch (e) { /* dossier absent */ }
}

/* lignes DPCI : [0] ligne ; [1] designation ; [2] code ; [3] PA ; [4] PV ; [5] TVA ; [6] qte ; [7] cmdee ; [8] n�� BL */
const dpci = (L, bl) => L.map((l, i) => [i + 1, l.des, l.code, l.pa.toFixed(1), l.pv.toFixed(1), l.tva, l.qte, l.qte, bl, ''].join(';')).join('\r\n') + '\r\n';

(async () => {
  ok('PrǸconditions : grossiste DPCI', !!DPCI, DPCI);
  parametre = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
  const P = {
    F: { des: MARQUE + ' DEC FOXTROT CPR B10', code: codeLibre(), pa: 0.5, pv: 0.5, tva: '18.0', payees: 4, ug: 2 },
    G: { des: MARQUE + ' DEC GOLF SACHET', code: codeLibre(), pa: 0.5, pv: 0.9, tva: '0.0', payees: 3, ug: 0 },
    H: { des: MARQUE + ' DEC HOTEL SIROP 100ML', code: codeLibre(), pa: 1250, pv: 1700, tva: '9.0', payees: 6, ug: 1 },
  };
  const payee = (k) => ({ des: P[k].des, code: P[k].code, pa: P[k].pa, pv: P[k].pv, tva: P[k].tva, qte: P[k].payees });
  const gratuite = (k, n) => ({ des: P[k].des, code: P[k].code, pa: 0, pv: 0, tva: P[k].tva, qte: n });
  const LIGNES = [payee('F'), gratuite('F', 2), payee('G'), payee('H'), gratuite('H', 1)];
  const ORDRE = ['F', 'G', 'H'];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-dec-'));
  const fichier = path.join(dossier, NOM + '-dpci.csv');
  fs.writeFileSync(fichier, dpci(LIGNES, 'BLZZE2EDEC0712'));

  const { b, p, erreurs } = await C.connecter();
  const fenetre = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => /RǸconciliation/.test(x.title || '') && x.isVisible())[0]; return w ? w.id : null; });
  const bouton = (texte) => p.locator('.x-window .x-btn').filter({ visible: true, hasText: texte }).first();
  let lien = null;
  const importer = async () => {
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('i_order_manager', '', '', ''));
    await p.locator('text=IMPORTER UNE COMMANDE').first().click({ timeout: 30000 });
    await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('formImport') && Ext.getCmp('formImport').rendered, null, { timeout: 15000 });
    await p.setInputFiles('#xlsxdialog input[type=file]', fichier);
    const champ = (n) => p.evaluate((x) => Ext.getCmp('formImport').down('[name=' + x + ']').inputEl.id, n);
    await p.click('#' + await champ('modeBL'));
    await p.keyboard.type('DPCI');
    await p.locator('.x-boundlist-item:visible', { hasText: /^DPCI$/ }).first().click();
    await p.click('#' + await champ('lg_GROSSISTE_ID'));
    await p.keyboard.type('DPCI');
    await p.locator('.x-boundlist-item:visible', { hasText: /^DPCI$/ }).first().click({ timeout: 20000 });
    const id = await p.evaluate(() => Ext.getCmp('formImport').down('button[text=Importer]').id);
    const [reponse] = await Promise.all([
      p.waitForResponse((r) => r.url().includes('/commande?action=import'), { timeout: 120000 }),
      p.click('#' + id),
    ]);
    const corps = JSON.parse(await reponse.text());
    if (corps.orderId) { commandes.push(corps.orderId); }
    /* message affiche apres l'import : texte et adresse du lien �� produits non pris en compte �� */
    await p.waitForFunction(() => Ext.MessageBox.isVisible() && Ext.MessageBox.msg.getEl().dom.querySelector('a'), null, { timeout: 20000 }).catch(() => {});
    lien = await p.evaluate(() => { const a = Ext.MessageBox.isVisible() ? Ext.MessageBox.msg.getEl().dom.querySelector('a') : null; return a ? { texte: a.innerText.trim(), href: a.href } : null; });
    await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click({ timeout: 20000 });
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /RǸconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 20000 });
    await p.waitForLoadState('networkidle').catch(() => {});
    await p.waitForTimeout(1200);
    return corps;
  };
  /* lignes AFFICHEES par la grille (noeuds du DOM), dans l'ordre : code, qte livree, UG, statut, badges */
  const affichees = () => p.evaluate((id) => {
    const g = Ext.getCmp(id).getGrid(), v = g.getView(), cols = g.columns.filter((c) => !c.hidden);
    const idx = (d) => cols.findIndex((c) => c.dataIndex === d);
    return Array.from(v.getEl().dom.querySelectorAll('.x-grid-row')).filter((n) => n.offsetHeight > 0).map((n) => {
      const td = n.querySelectorAll('td.x-grid-cell'), t = (d) => (td[idx(d)] ? td[idx(d)].innerText.trim() : null);
      return { cip: t('cip'), qte: t('cmdeL'), ug: t('ug'), statut: t('statut'),
        inc: !!n.querySelector('.reconcile-badge-incomplet'), vert: !!n.querySelector('.reconcile-badge-vert') };
    });
  }, fenetre_id);
  const codesAffiches = async () => (await affichees()).map((x) => x.cip);
  const attendus = (ks) => ks.map((k) => P[k].code);
  const nomFiltre = (t) => (t instanceof RegExp ? 'Tous' : t);
  const filtre = async (texte) => { await bouton(texte).click(); await p.waitForTimeout(400); return codesAffiches(); };
  let fenetre_id = null;

  try {
    await p.setViewportSize({ width: 1366, height: 768 });
    const corps = await importer();
    const commande = corps.orderId;
    fenetre_id = await fenetre();
    const nr = (corps.nonReconnus || []).map((x) => [x.cip, Number(x.cmdeL), Number(x.ug)]);
    const attendu = ORDRE.map((k) => [P[k].code, P[k].payees, P[k].ug]);
    ok("RǸponse de l'import : 3 produits, F 4 payǸes + 2 UG, G 3 payǸes, H 6 payǸes + 1 UG (prix �� 0,5 = ligne payǸe)",
      JSON.stringify(nr) === JSON.stringify(attendu), JSON.stringify(nr));
    await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetre_id, { timeout: 10000 }).catch(() => {});
    const g = await affichees();
    for (const k of ORDRE) {
      const r = g.filter((x) => x.cip === P[k].code);
      ok(`�%cran, ${k} (PA ${P[k].pa}, PV ${P[k].pv}) : une ligne, �� QtǸ liv. �� ${P[k].payees}, UG ${P[k].ug}`,
        r.length === 1 && r[0].qte === String(P[k].payees) && r[0].ug === String(P[k].ug), JSON.stringify(r));
    }
    ok("�%cran : 3 lignes, rien d'autre", g.length === 3, JSON.stringify(g.map((x) => x.cip)));
    const relu = await p.evaluate(async (id) => (await fetch('../commande?action=reconciliation&orderId=' + id)).json(), commande);
    const restants = (relu.nonReconnus || []).map((x) => [x.cip, Number(x.cmdeL), Number(x.ug)]);
    ok("RǸconciliation rouverte = rǸponse de l'import", JSON.stringify(restants) === JSON.stringify(attendu), JSON.stringify(restants));
    ok('Bilan : aucune ligne de commande pour ces produits inconnus', q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${commande}'`) === '0');
    await p.locator('.x-window .x-btn').filter({ visible: true, hasText: /^\s*Terminer\s*$/ }).last().click().catch(() => {});
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    retirer();
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('Remise en Ǹtat : produits, commandes, traces d\'import, numǸro de commande',
      produitsDesCodes([...codesPris]).length === 0
      && commandes.every((c) => q(`SELECT (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${c}')`) === '0')
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === parametre);
  }
  process.exit(C.bilan() ? 1 : 0);
})();

 succeeded in 6556ms:
src/main\java\fileupload\OrderItem.java:112:    private Boolean ligneUg;
src/main\java\fileupload\OrderItem.java:115:        return ligneUg;
src/main\java\fileupload\OrderItem.java:118:    public OrderItem ligneUg(Boolean ligneUg) {
src/main\java\fileupload\OrderItem.java:119:        this.ligneUg = ligneUg;
src/main\java\fileupload\FusionUgReconciliation.java:23: * Regles verifiees par {@code FusionUgReconciliationCoherenceTest} : total des boites payees et total des UG inchanges
src/main\java\fileupload\FusionUgReconciliation.java:26:public final class FusionUgReconciliation {
src/main\java\fileupload\FusionUgReconciliation.java:28:    private FusionUgReconciliation() {
src/main\java\fileupload\FusionUgReconciliation.java:36:     * transmis dans {@code ligneUg} et prime ; sans lui (reconciliation enregistree avant), regle des prix nuls.
src/main\java\fileupload\FusionUgReconciliation.java:38:    static boolean ligneUg(JSONObject l) {
src/main\java\fileupload\FusionUgReconciliation.java:46:    public static final String MARQUEUR_UG = "ligneUg";
src/main\java\fileupload\FusionUgReconciliation.java:62:            if (l != null && ligneUg(c)) {
src/main\java\fileupload\FusionUgReconciliation.java:78:            if (r == null || (ligneUg(copies.get(r)) && !ligneUg(c))) {
src/main\java\fileupload\FusionUgReconciliation.java:88:            if (r != null && r != i && ligneUg(c)) {
src/main\java\fileupload\FileFormaManager.java:164:                                + FusionUgReconciliation.libelleNonPrisEnCompte(nonReconnusArray.size(), items.size())
src/main\java\fileupload\FileFormaManager.java:396:                    boolean ligneUg = CumulLigneImport.estLigneUgDpci(paDpci, pvDpci);
src/main\java\fileupload\FileFormaManager.java:397:                    int ligne = createOrderDetailViaCsv(order, cSVRecord.get(2), ligneUg ? 0 : qteDpci, (int) paDpci,
src/main\java\fileupload\FileFormaManager.java:398:                            (int) pvDpci, ligneUg ? qteDpci : 0, null, null, cSVRecord.get(1));
src/main\java\fileupload\FileFormaManager.java:410:                                .ligneUg(ligneUg);
src/main\java\fileupload\FileFormaManager.java:710:    /** Liste DPCI des produits non reconnus, lignes d'unites gratuites fusionnees ({@link FusionUgReconciliation}). */
src/main\java\fileupload\FileFormaManager.java:712:        JSONArray fusion = FusionUgReconciliation.dpci(new JSONArray(lignes.toString()));
src/main\java\fileupload\FileFormaManager.java:748:                obj.add(FusionUgReconciliation.MARQUEUR_UG, item.getLigneUg());
src/main\java\rest\service\impl\ImportBlMasseService.java:188:            nonReconnus = fileupload.FusionUgReconciliation.dpci(nonReconnus);
src/main\java\rest\service\impl\ImportBlMasseService.java:320:            o.put(fileupload.FusionUgReconciliation.MARQUEUR_UG,

decimaux-ref.log



exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command "Get-Content src/main/java/fileupload/FusionUgReconciliation.java; rg -n 'reconciliation|nonReconnus' src/main/java/fileupload/FileFormaManager.java; rg -l 'cmdeL' src/main/webapp | Select-String 'reconcil'; rg -n 'parseDouble|DPCI' src/main/java/fileupload/DecoupageBl.java" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 0ms:
package fileupload;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Retours du 07/12, point 3 : produits non reconnus d'un BL DPCI, liste de la reconciliation.
 * <p>
 * Chez DPCI, les unites gratuites d'un produit arrivent sur une ligne a part, prix d'achat et prix de vente a 0
 * ({@link CumulLigneImport#estLigneUgDpci}). Pour un produit inconnu, cette ligne sortait comme un deuxieme produit a
 * creer (�� ! �� prix absent), et sa quantite etait ajoutee a la commande comme des boites payees. Desormais :
 * <ul>
 * <li>une ligne d'UG porte sa quantite dans {@code ug}, jamais dans {@code cmdeL} (boites payees) ;</li>
 * <li>les lignes d'UG d'un code sont ajoutees a la premiere ligne payee du meme code, et retirees de la liste ;</li>
 * <li>un code sans ligne payee garde une seule ligne d'UG (somme des UG), a sa premiere place ;</li>
 * <li>les lignes payees ne sont pas regroupees entre elles (meme code repete : �� a verifier ��, comme avant) ;</li>
 * <li>une ligne sans code n'est jamais fusionnee.</li>
 * </ul>
 * Regles verifiees par {@code FusionUgReconciliationCoherenceTest} : total des boites payees et total des UG inchanges
 * par code ; aucune ligne d'UG ne reste a cote d'une ligne payee du meme code ; ordre conserve.
 */
public final class FusionUgReconciliation {

    private FusionUgReconciliation() {
    }

    /**
     * Ligne d'unites gratuites du modele DPCI : prix d'achat et prix de vente a 0.
     * <p>
     * Contre-verification du 07/12 : la liste porte des prix tronques en entiers ; une ligne payee a 0.5 / 0.5 y vaut 0
     * / 0 et passait pour une ligne d'UG. Le classement fait a la lecture du fichier, sur les prix decimaux, est donc
     * transmis dans {@code ligneUg} et prime ; sans lui (reconciliation enregistree avant), regle des prix nuls.
     */
    static boolean ligneUg(JSONObject l) {
        if (l.has(MARQUEUR_UG) && !l.isNull(MARQUEUR_UG)) {
            return l.optBoolean(MARQUEUR_UG, false);
        }
        return CumulLigneImport.estLigneUgDpci(l.optDouble("prixAchat", 0d), l.optDouble("prixUn", 0d));
    }

    /** Champ de la liste : ligne d'unites gratuites selon les prix decimaux du fichier. */
    public static final String MARQUEUR_UG = "ligneUg";

    private static String code(JSONObject l) {
        return l.optString("cip", "").trim();
    }

    /**
     * Liste DPCI des produits non reconnus, lignes d'UG fusionnees. Rend une nouvelle liste ; l'entree n'est pas
     * modifiee.
     */
    public static JSONArray dpci(JSONArray lignes) {
        int n = lignes == null ? 0 : lignes.length();
        List<JSONObject> copies = new ArrayList<>(n);
        for (int i = 0; i < n; i++) {
            JSONObject l = lignes.optJSONObject(i);
            JSONObject c = l == null ? new JSONObject() : new JSONObject(l.toString());
            if (l != null && ligneUg(c)) {
                /* une ligne d'UG ne porte aucune boite payee : sa quantite livree est en UG */
                c.put("ug", Math.max(c.optInt("ug", 0), 0) + Math.max(c.optInt("cmdeL", 0), 0));
                c.put("cmdeL", 0);
            }
            copies.add(c);
        }
        /* ligne qui recoit les UG de chaque code : la premiere payee, sinon la premiere ligne d'UG */
        Map<String, Integer> receveur = new HashMap<>();
        for (int i = 0; i < n; i++) {
            JSONObject c = copies.get(i);
            String k = code(c);
            if (k.isEmpty()) {
                continue;
            }
            Integer r = receveur.get(k);
            if (r == null || (ligneUg(copies.get(r)) && !ligneUg(c))) {
                receveur.put(k, i);
            }
        }
        JSONArray sortie = new JSONArray();
        boolean[] retiree = new boolean[n];
        for (int i = 0; i < n; i++) {
            JSONObject c = copies.get(i);
            String k = code(c);
            Integer r = k.isEmpty() ? null : receveur.get(k);
            if (r != null && r != i && ligneUg(c)) {
                JSONObject cible = copies.get(r);
                cible.put("ug", cible.optInt("ug", 0) + c.optInt("ug", 0));
                retiree[i] = true;
            }
        }
        for (int i = 0; i < n; i++) {
            if (!retiree[i]) {
                sortie.put(copies.get(i));
            }
        }
        return sortie;
    }

    /**
     * Libelle du lien vers les lignes non reconnues : nombre de produits (comme la grille de reconciliation), et nombre
     * de lignes du BL quand il differe (ligne d'UG d'un produit deja compte).
     */
    static String libelleNonPrisEnCompte(int produits, int lignes) {
        /* contre-verification Codex : �� le produit �� pour un seul, jamais �� les 1 produit �� */
        String texte = produits > 1 ? "les " + produits + " produits non pris en compte"
                : "le produit non pris en compte";
        return lignes == produits ? texte : texte + " (" + lignes + " lignes du BL)";
    }
}
100:        if ("reconciliation".equals(request.getParameter("action"))) {
105:        if ("reconciliation-save".equals(request.getParameter("action"))) {
149:                javax.json.JsonArray nonReconnusArray = buildItemsJsonArray(items);
152:                    nonReconnusArray = fusionUgDpci(nonReconnusArray);
156:                 * reconciliation (lignes d'UG fusionnees), plus le nombre de lignes du BL qu'il ouvre s'il differe
164:                                + FusionUgReconciliation.libelleNonPrisEnCompte(nonReconnusArray.size(), items.size())
166:                json.add("nonReconnus", nonReconnusArray);
170:                // persistance pour pouvoir rouvrir la reconciliation plus tard
172:                        responseJson.getInt("count"), responseJson.getInt("ligne"), nonReconnusArray, finalFile);
755:    private java.nio.file.Path reconciliationFilePath(String orderId) {
761:            javax.json.JsonArray nonReconnus, String csvFile) {
772:            obj.add("nonReconnus", nonReconnus);
774:            Files.write(reconciliationFilePath(orderId), content.getBytes(StandardCharsets.UTF_8));
776:            LOG.log(Level.WARNING, "Impossible de persister le fichier de reconciliation", e);
795:            JSONArray remaining = payload.optJSONArray("nonReconnus");
796:            java.nio.file.Path path = reconciliationFilePath(orderId);
816:            LOG.log(Level.SEVERE, "Erreur sauvegarde fichier de reconciliation", e);
828:                out.println("{\"success\":false,\"nonReconnus\":[]}");
831:            java.nio.file.Path path = reconciliationFilePath(orderId);
833:                out.println("{\"success\":false,\"nonReconnus\":[]}");
841:            LOG.log(Level.SEVERE, "Erreur lecture fichier de reconciliation", e);
843:                out.println("{\"success\":false,\"nonReconnus\":[]}");

src/main/webapp\general\app\view\commandemanagement\bonlivraison\ReconciliationPanel.js
16: * Demande du 01/12 (import de BL en masse, lot B) : decoupage d'un fichier DPCI ou UBIPHARM en une commande par numero
19: * <li>DPCI, sans en-tete : C code, B designation, D prix d'achat, E prix public, F TVA, G quantite ; une ligne a prix
74:        /** Quantite payee (0 pour une ligne d'unites gratuites DPCI). */
91:        /** Taux de TVA tel que lu (DPCI : colonne F ; UBIPHARM : colonne L), null si la colonne manque. */
235:        return NumeroBlImport.DPCI.equals(modele) ? ligneDpci(rang, c, ignorees, n)
239:    /** Decoupe le fichier ; modele DPCI ou LABOREX (UBIPHARM), sinon refus. */
245:                    + " » ne porte pas de numéro de BL : seuls DPCI et UBIPHARM s'importent en masse."));
248:        boolean dpci = NumeroBlImport.DPCI.equals(modele);
372:            double d = Double.parseDouble(StringUtils.trim(s));



exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command "Get-ChildItem 'D:/projet/p3/wars-import-bl-0712/journaux' -Recurse -File | Where-Object Name -Match 'dec' | Select-Object FullName; rg -n 'function ok|const ok' src/test/e2e/audits/commun.js; rg -n 'reconciliation&orderId|await C.connecter|const retirer' src/test/e2e/import-bl/test-prix-decimaux-dpci-0712.js; Get-Content -Encoding UTF8 src/test/e2e/import-bl/test-prix-decimaux-dpci-0712.js | Select-String 'test\\(x.title'" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 410ms:

29:function ok(n, c, d) {
78:  const { b, p, erreurs } = await C.connecter();
143:    const relu = await p.evaluate(async (id) => (await fetch('../commande?action=reconciliation&orderId=' + id)).json(), commande);
FullName                                                  
--------                                                  
D:\projet\p3\wars-import-bl-0712\journaux\decimaux-ref.log
                                                          



exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command "rg -n 'prixUn|prixAchat|cmdeL|reconciliation-save|\\bug\\b|addOrder' src/main/webapp/general/app/view/commandemanagement/bonlivraison/ReconciliationPanel.js; rg -n 'prixAchat|prixUn|ug|reconciliation' src/main/java/rest/service/impl/ImportBlMasseService.java; rg -n 'new OrderItem|OrderItem.class' src/main/java | Select-Object -First 35" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 0ms:
334:                    return {cip: r.cip, libelle: r.libelle, prixAchat: r.prixAchat, prixUn: r.prixUn, codeTvaId: r.codeTvaId};
388:        if ((get('ug') || 0) > 0) {
389:            return get('cmdeL') || 0;
391:        return get('cmdeL') || get('cmde') || 0;
411:            url: '../commande?action=reconciliation-save&orderId=' + me.getOrderId(),
461:            fields: ['rang', 'cip', 'libelle', 'ligne', 'cmde', 'cmdeL', 'prixAchat', 'prixUn', 'ug', 'statut', 'familleName',
598:                {text: 'Qté liv.', dataIndex: 'cmdeL', width: 55, align: 'center'},
599:                {text: 'Prix achat', dataIndex: 'prixAchat', width: 72, align: 'right', renderer: prix},
600:                {text: 'Prix vente', dataIndex: 'prixUn', width: 72, align: 'right', renderer: prix},
601:                {text: 'UG', dataIndex: 'ug', width: 38, align: 'center'},
774:        var paf = parseInt(r.prixAchat, 10) || 0;
782:            int_PRICE: parseInt(r.prixUn, 10) || 0,
802:                    prixAchat: r.prixAchat || 0,
803:                    ug: r.ug || 0
885:                    + Ext.String.htmlEncode(record.get('libelle') || '') + '  |  Prix d\'achat : ' + prix(record.get('prixAchat'))
886:                    + '  |  Prix de vente : ' + prix(record.get('prixUn')),
1107:        var prixAchat = blRecord.get('prixAchat') || 0;
1108:        var ug = blRecord.get('ug') || 0;
1123:                    me.ajouterLigneCommande(familleId, qty, prixAchat, ug, function () {
1144:    ajouterLigneCommande: function (familleId, qty, prixAchat, ug, callback) {
1153:                prixAchat: prixAchat,
1154:                ug: ug
1273:                                    value: record.get('prixAchat') || 0
1283:                                    value: record.get('prixUn') || 0
1383:                        var prixAchat = blRecord.get('prixAchat') || 0;
1384:                        var ug = blRecord.get('ug') || 0;
1385:                        me.ajouterLigneCommande(familleId, qty, prixAchat, ug, function () {
101:     * reconnus, le fichier de reconciliation (meme forme que l'import d'une commande).
303:    /** Ligne non reconnue, sous la forme du panneau de reconciliation (memes champs que l'import d'une commande). */
307:                .put("libelle", l.getDesignation() == null ? "" : l.getDesignation()).put("prixAchat", l.getPrixAchat())
308:                .put("prixUn", l.getPrixVente()).put("ug", l.getUg());
311:             * retours du 07/12, point 3 : « Qte liv. » = boites payees ; les UG restent dans « ug » (avant : comptees
312:             * dans les deux, et la reconciliation les ajoutait a la commande comme payees ET comme gratuites)
353:     * Meme fichier que l'import d'une commande (recon_&lt;commande&gt;.json) : la reconciliation peut etre rouverte.
365:            LOG.log(Level.WARNING, "import de BL en masse : fichier de reconciliation non ecrit", e);
src/main/java\fileupload\FileFormaManager.java:237:                     * items.add(new OrderItem(row[1], Integer.valueOf(row[3]), row[1], Integer.valueOf(row[3]),
src/main/java\fileupload\FileFormaManager.java:314:                            OrderItem orderItem = new OrderItem().dateBl(cSVRecord.get(0))
src/main/java\fileupload\FileFormaManager.java:342:                        items.add(new OrderItem(Integer.parseInt(cSVRecord.get(0)), cSVRecord.get(1),
src/main/java\fileupload\FileFormaManager.java:366:                        items.add(new OrderItem(Integer.parseInt(cSVRecord.get(0)), cSVRecord.get(1),
src/main/java\fileupload\FileFormaManager.java:401:                        OrderItem orderItem = new OrderItem().refBl(cSVRecord.get(8)).cip(cSVRecord.get(2))
src/main/java\fileupload\FileFormaManager.java:437:                        items.add(new OrderItem().cip(cSVRecord.get(0)).cmde(qty));
src/main/java\fileupload\FileFormaManager.java:465:                        items.add(new OrderItem().cip(cSVRecord.get(0)).cmde(Integer.valueOf(cSVRecord.get(1)))
src/main/java\fileupload\FileFormaManager.java:703:        items.add(new OrderItem(cSVRecord.get(0), cSVRecord.get(1), Integer.valueOf(cSVRecord.get(2)), cSVRecord.get(3),

exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command "Get-Content 'D:/projet/p3/wars-import-bl-0712/journaux/decimaux-ref.log'; Get-ChildItem 'D:/projet/p3/wars-import-bl-0712/journaux' -Name; git diff --check; rg -n 'marqueurLigneUg|prixDecimaux|ligneDpci|double pa|double pv' src/test/java/fileupload/FusionUgReconciliationCoherenceTest.java src/test/java/rest/service/impl/NonReconnuUgTest.java src/main/java/fileupload/DecoupageBl.java" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 473ms:
PASS  PrǸconditions : grossiste DPCI  [51217123242587374880]
FAIL  RǸponse de l'import : 3 produits, F 4 payǸes + 2 UG, G 3 payǸes, H 6 payǸes + 1 UG (prix �� 0,5 = ligne payǸe)  [[["9923858",0,6],["9993075",0,3],["9988890",6,1]]]
FAIL  �%cran, F (PA 0.5, PV 0.5) : une ligne, �� QtǸ liv. �� 4, UG 2  [[{"cip":"9923858","qte":"0","ug":"6","statut":"�?� En attente","inc":true,"vert":true}]]
FAIL  �%cran, G (PA 0.5, PV 0.9) : une ligne, �� QtǸ liv. �� 3, UG 0  [[{"cip":"9993075","qte":"0","ug":"3","statut":"�?� En attente","inc":true,"vert":true}]]
PASS  �%cran, H (PA 1250, PV 1700) : une ligne, �� QtǸ liv. �� 6, UG 1  [[{"cip":"9988890","qte":"6","ug":"1","statut":"�?� En attente","inc":false,"vert":true}]]
PASS  �%cran : 3 lignes, rien d'autre  [["9923858","9993075","9988890"]]
FAIL  RǸconciliation rouverte = rǸponse de l'import  [[["9923858",0,6],["9993075",0,3],["9988890",6,1]]]
PASS  Bilan : aucune ligne de commande pour ces produits inconnus
PASS  Remise en Ǹtat : produits, commandes, traces d'import, numǸro de commande

5/9 �?" 4 constat(s) reproduit(s) ou precondition(s) en echec
code 1
0312-auto.log
0312-auto2.log
assoc-corrige.log
assoc-ref.log
decimaux-ref.log
desac-auto.log
final-test-association-code-grossiste-0712.log
final-test-reconciliation-similarites-0312.log
horloge-ref.log
lien-ref.log
mesure-similarites.log
serie-bilan.txt
serie-test-horloge-blocage-2411.log
serie-test-horloge-regularisation-2411.log
serie-test-horloge.log
serie-test-import-bl-masse-0112.log
serie-test-reconciliation-0911.log
serie-test-reconciliation-code-produit-1311.log
serie-test-reconciliation-similarites-0312.log
serie2-bilan.txt
serie2-test-association-code-grossiste-0712.log
serie2-test-fin-import-bl-0212.log
serie2-test-horloge-blocage-2411.log
serie2-test-import-bl-masse-0112.log
serie2-test-import-initial-grossiste-0312.log
serie2-test-ug-filtre-reconciliation-0712.log
test-analyse-codes-inconnus-0112-lien.log
test-association-code-grossiste-0712-auto.log
test-association-code-grossiste-0712-lien.log
test-association-code-grossiste-0712-lien2.log
test-ecran-import-bl-meme-produit-lien.log
test-import-bl-produit-repete-1111-lien.log
test-import-dpci-ug-1911-lien.log
test-import-dpci-ug-1911-lien2.log
test-numero-bl-0112-lien.log
test-numero-bl-0112-lien2.log
test-prix-decimaux-dpci-0712-dec.log
test-reconciliation-0911-auto.log
test-reconciliation-0911-lien.log
test-reconciliation-code-produit-1311-auto.log
test-reconciliation-code-produit-1311-lien.log
test-reconciliation-desactives-auto.log
test-reconciliation-similarites-0312-lien.log
test-ug-filtre-reconciliation-0712-lien.log
test-ug-filtre-reconciliation-0712-lien2.log
ug-auto.log
ug-auto2.log
ug-corrige.log
ug-lien2.log
ug-lien3.log
ug-ouverture-ref.log
ug-ref.log
src/main/java/fileupload/DecoupageBl.java:235:        return NumeroBlImport.DPCI.equals(modele) ? ligneDpci(rang, c, ignorees, n)
src/main/java/fileupload/DecoupageBl.java:264:                Ligne ligne = dpci ? ligneDpci(rang, c, erreurs, nbErreurs)
src/main/java/fileupload/DecoupageBl.java:288:    private static Ligne ligneDpci(int rang, List<String> c, List<Erreur> erreurs, int[] nbErreurs) {
src/test/java/rest/service/impl/NonReconnuUgTest.java:44:    void prixDecimaux() {
src/test/java/fileupload/FusionUgReconciliationCoherenceTest.java:79:    void marqueurLigneUg() {

exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command '$a=Get-Content src/main/java/fileupload/DecoupageBl.java; $a[287..318]; $a[365..383]; $b=Get-Content src/main/webapp/general/app/view/commandemanagement/bonlivraison/ReconciliationPanel.js; $b[381..425]; $b[740..813]; $b[1350..1395]; rg -n '"'prixAchat.*0|qty.*0' src/main/java/fileupload/FileFormaManager.java" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 0ms:
    private static Ligne ligneDpci(int rang, List<String> c, List<Erreur> erreurs, int[] nbErreurs) {
        if (c.size() < 9) {
            erreur(erreurs, nbErreurs, rang, "colonne manquante (" + c.size() + " colonnes, 9 attendues)");
            return null;
        }
        Double pa = decimal(c.get(3));
        Double pv = decimal(c.get(4));
        Integer qte = entier(c.get(6));
        String code = c.get(2); // tel quel, comme l'import d'une commande
        String refus = refus(StringUtils.trimToNull(code), qte, pa, pv, "G", "D", "E");
        if (refus != null) {
            erreur(erreurs, nbErreurs, rang, refus);
            return null;
        }
        boolean ug = CumulLigneImport.estLigneUgDpci(pa, pv);
        return new Ligne(rang, code, c.get(1), ug ? 0 : qte, ug ? qte : 0, pa.intValue(), pv.intValue(), c.get(5), c);
    }

    private static Ligne ligneUbipharm(int rang, List<String> c, List<Erreur> erreurs, int[] nbErreurs) {
        if (c.size() < 10) {
            erreur(erreurs, nbErreurs, rang, "colonne manquante (" + c.size() + " colonnes, 10 au moins attendues)");
            return null;
        }
        Integer qte = entier(c.get(7));
        Integer ug = entier(c.get(6));
        Double pa = decimal(c.get(8));
        Double pv = decimal(c.get(9));
        String code = c.get(3);
        String refus = refus(StringUtils.trimToNull(code), qte, pa, pv, "H", "I", "J");
        if (refus == null && (ug == null || ug < 0)) {
            refus = "unitǸs gratuites non numǸriques ou nǸgatives (colonne G : �� " + c.get(6) + " ��)";
        }
            return null;
        }
    }

    private static Double decimal(String s) {
        try {
            double d = Double.parseDouble(StringUtils.trim(s));
            return Double.isFinite(d) ? d : null;
        } catch (RuntimeException e) {
            return null;
        }
    }
}
     * (quantite livree, sinon commandee).
     */
    quantitePayee: function (r) {
        var get = function (k) {
            return r && r.get ? r.get(k) : (r ? r[k] : null);
        };
        if ((get('ug') || 0) > 0) {
            return get('cmdeL') || 0;
        }
        return get('cmdeL') || get('cmde') || 0;
    },

    afficherRapport: function (html) {
        var rapport = this.down('#rapport');
        if (rapport) {
            rapport.update(html);
            rapport.setVisible(!!html);
        }
    },

    // Met �� jour le fichier persistǸ c��tǸ serveur : on retire les lignes
    // dǸfinitivement traitǸes (associǸes/crǸǸes) pour Ǹviter tout doublon
    // si l'utilisateur rouvre la rǸconciliation ultǸrieurement.
    persistRemaining: function () {
        var me = this;
        var remaining = Ext.Array.filter(me.rows, function (r) {
            return r.statut !== 'associe' && r.statut !== 'cree';
        });
        Ext.Ajax.request({
            url: '../commande?action=reconciliation-save&orderId=' + me.getOrderId(),
            method: 'POST',
            jsonData: {
                grossisteId: me.getGrossisteId(),
                nbReconnus: me.getNbReconnus(),
                nbTotal: me.getNbTotal(),
                nonReconnus: Ext.Array.map(remaining, function (r) {
                    /* l'etat de la verification ne se garde pas : elle se refait a la reouverture */
                    var c = Ext.apply({}, r);
                    delete c.anomalies;
                    delete c.sim;
                    delete c.semblables;
                    delete c.coche;
                    delete c.rang;
                    return c;
                })
    /** Memes valeurs par defaut que la fenetre �� CrǸer �� : emplacement �� Default �� (ou 1), famille �� SPECIALITES PUBLIQUES ��. */
    valeursParDefaut: function (callback) {
        var storeEmplacement = Ext.create('Ext.data.Store', {
            fields: ['id', 'libelle'],
            proxy: {type: 'ajax', url: '../api/v1/common/emplacement', reader: {type: 'json', root: 'data'}}
        });
        var storeFamille = Ext.create('Ext.data.Store', {
            fields: ['lg_FAMILLEARTICLE_ID', 'libelle'],
            proxy: {type: 'ajax', url: '../api/v1/common/famillearticle', reader: {type: 'json', root: 'data'}}
        });
        storeEmplacement.load({
            callback: function () {
                var emp = storeEmplacement.findRecord('libelle', 'Default', 0, false, false, true)
                    || storeEmplacement.findRecord('id', '1');
                storeFamille.load({
                    callback: function () {
                        var fam = storeFamille.findRecord('libelle', 'SPECIALITES PUBLIQUES', 0, false, false, true);
                        if (!emp) {
                            callback(null, 'CrǸation impossible : emplacement par dǸfaut introuvable.');
                        } else if (!fam) {
                            callback(null, 'CrǸation impossible : famille �� SPECIALITES PUBLIQUES �� introuvable.');
                        } else {
                            callback({emplacement: emp.get('id'), famille: fam.get('lg_FAMILLEARTICLE_ID')});
                        }
                    }
                });
            }
        });
    },

    /** Une ligne : creation du produit puis ajout a la commande ; callback(ok, motif). */
    creerLigne: function (r, defauts, callback) {
        var me = this;
        var paf = parseInt(r.prixAchat, 10) || 0;
        var params = {
            int_CIP: r.cip,
            str_DESCRIPTION: r.libelle,
            lg_ZONE_GEO_ID: defauts.emplacement,
            lg_FAMILLEARTICLE_ID: defauts.famille,
            lg_CODE_TVA_ID: r.codeTvaId,
            int_PAF: paf,
            int_PRICE: parseInt(r.prixUn, 10) || 0,
            lg_GROSSISTE_ID: me.getGrossisteId() || '',
            EAN: '',
            int_T: '',
            int_PAT: paf
        };
        var marquer = function (familleId, familleName) {
            r.statut = 'cree';
            r.familleId = familleId;
            r.familleName = familleName || r.libelle;
            r.coche = false;
        };
        var ajouter = function (familleId, familleName) {
            Ext.Ajax.request({
                url: '../api/v1/commande/reconcilier-ligne',
                method: 'POST',
                jsonData: {
                    orderId: me.getOrderId(),
                    familleId: familleId,
                    qty: me.quantitePayee(r),
                    prixAchat: r.prixAchat || 0,
                    ug: r.ug || 0
                },
                success: function (response) {
                    var res = Ext.JSON.decode(response.responseText, true);
                    marquer(familleId, familleName);
                    if (res && res.success) {
                        callback(true);
                    } else {
                        callback(false, 'produit crǸǸ, mais la ligne n\'a pas pu Ǧtre ajoutǸe �� la commande');
                    }
                },
                failure: function () {
                        btn.setDisabled(true);
                        me.soumettreCreation(form.getValues(), record, rowIndex, dialog, btn);
                    }
                },
                {
                    text: 'Annuler',
                    handler: function () { dialog.destroy(); }
                }
            ]
        });

        dialog.show();
    },

    soumettreCreation: function (values, blRecord, rowIndex, dialog, btn) {
        var me = this;
        dialog.setLoading('CrǸation en cours...');

        var paf = parseInt(values.int_PAF, 10) || 0;
        var params = Ext.apply({}, values, { int_PAT: paf });

        Ext.Ajax.request({
            url: '../webservices/sm_user/famille/ws_transaction.jsp?mode=create',
            params: params,
            success: function (response) {
                var res = Ext.JSON.decode(response.responseText, true);
                if (res && res.success === '1') {
                    // L'ID du produit crǸǸ est renvoyǸ directement (res.ref) par le
                    // service de crǸation �?" on l'utilise pour ajouter la ligne �� la
                    // commande en cours sans dǸpendre d'une recherche.
                    var ajouterAvecFamille = function (familleId, familleName) {
                        var qty = me.quantitePayee(blRecord);
                        var prixAchat = blRecord.get('prixAchat') || 0;
                        var ug = blRecord.get('ug') || 0;
                        me.ajouterLigneCommande(familleId, qty, prixAchat, ug, function () {
                            blRecord.set('statut', 'cree');
                            blRecord.set('familleName', familleName || values.str_DESCRIPTION);
                            me.rows[rowIndex].statut = 'cree';
                            me.rows[rowIndex].familleId = familleId;
                            me.rows[rowIndex].familleName = familleName || values.str_DESCRIPTION;
                            me.rows[rowIndex].codeTvaId = values.lg_CODE_TVA_ID || me.rows[rowIndex].codeTvaId;
                            dialog.destroy();
                            me.updateScore();
                        });
                    };

727:            obj.add("prixAchat", item.getPrixAchat() != null ? item.getPrixAchat() : 0);

exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command "Get-Content 'D:/projet/p3/wars-import-bl-0712/journaux/test-prix-decimaux-dpci-0712-dec.log'; rg -n 'recon_|finalFile' src/main/java/fileupload/FileFormaManager.java; rg -n 'function retirer|b.close|async \\(\\)|codesPris|start[s]?With' src/test/e2e/import-bl/test-prix-decimaux-dpci-0712.js; rg -n 'cmdeL|Qte liv' src/main/java/rest/service/impl/ImportBlMasseService.java" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 333ms:
PASS  PrǸconditions : grossiste DPCI  [51217123242587374880]
PASS  RǸponse de l'import : 3 produits, F 4 payǸes + 2 UG, G 3 payǸes, H 6 payǸes + 1 UG (prix �� 0,5 = ligne payǸe)  [[["9932214",4,2],["9982496",3,0],["9973393",6,1]]]
PASS  �%cran, F (PA 0.5, PV 0.5) : une ligne, �� QtǸ liv. �� 4, UG 2  [[{"cip":"9932214","qte":"4","ug":"2","statut":"�?� En attente","inc":true,"vert":true}]]
PASS  �%cran, G (PA 0.5, PV 0.9) : une ligne, �� QtǸ liv. �� 3, UG 0  [[{"cip":"9982496","qte":"3","ug":"0","statut":"�?� En attente","inc":true,"vert":true}]]
PASS  �%cran, H (PA 1250, PV 1700) : une ligne, �� QtǸ liv. �� 6, UG 1  [[{"cip":"9973393","qte":"6","ug":"1","statut":"�?� En attente","inc":false,"vert":true}]]
PASS  �%cran : 3 lignes, rien d'autre  [["9932214","9982496","9973393"]]
PASS  RǸconciliation rouverte = rǸponse de l'import  [[["9932214",4,2],["9982496",3,0],["9973393",6,1]]]
PASS  Bilan : aucune ligne de commande pour ces produits inconnus
PASS  Remise en Ǹtat : produits, commandes, traces d'import, numǸro de commande

9/9 OK
code 0
146:                String finalFile = fichierReponse(request.getServletContext(),
162:                                + "\n</span> produits mis à jour <a href=\"../VericationCommande?fileName=" + finalFile
167:                json.add("csvFile", finalFile);
172:                        responseJson.getInt("count"), responseJson.getInt("ligne"), nonReconnusArray, finalFile);
757:        return Paths.get(jdom.path_commande + "recon_" + orderId + ".json");
28:const codesPris = new Set();
32:    if (codesPris.has(c)) { continue; }
34:    if (n === '0') { codesPris.add(c); return c; }
41:function retirer() {
42:  const ids = produitsDesCodes([...codesPris]);
55:    for (const f of fs.readdirSync(WEB_INF).filter((x) => x.startsWith(NOM))) { fs.unlinkSync(path.join(WEB_INF, f)); }
62:(async () => {
82:  const importer = async () => {
120:  const codesAffiches = async () => (await affichees()).map((x) => x.cip);
151:    await b.close();
155:      produitsDesCodes([...codesPris]).length === 0
311:             * retours du 07/12, point 3 : « Qte liv. » = boites payees ; les UG restent dans « ug » (avant : comptees
314:            o.put("cmde", entier(c, 7)).put("cmdeL", l.getQuantite()).put("tva", tva(l)).put("facture", "").put("ligne",
323:            o.put("cmde", entier(c, 5)).put("cmdeL", l.getQuantite()).put("tva", tva(l))

exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command '$a=Get-Content src/main/java/fileupload/FileFormaManager.java; $a[750..844]; rg -n '"'persistRemaining|Terminer|me.rows =|prix.*absent|incomplet' src/main/webapp/general/app/view/commandemanagement/bonlivraison/ReconciliationPanel.js; rg -n 'path_commande\\s*=' src/main/java; rg -n 'reconcilier-ligne|reconcilierLigne' src/main/java" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 419ms:
        }
        return arrayBuilder.build();
    }

    private java.nio.file.Path reconciliationFilePath(String orderId) {
        jdom.InitRessource();
        return Paths.get(jdom.path_commande + "recon_" + orderId + ".json");
    }

    private void persistReconciliationFile(String orderId, String grossisteId, int nbReconnus, int nbTotal,
            javax.json.JsonArray nonReconnus, String csvFile) {
        if (orderId == null || orderId.isEmpty()) {
            return;
        }
        try {
            JsonObjectBuilder obj = Json.createObjectBuilder();
            obj.add("orderId", orderId);
            obj.add("grossisteId", grossisteId != null ? grossisteId : "");
            obj.add("nbReconnus", nbReconnus);
            obj.add("nbTotal", nbTotal);
            obj.add("csvFile", csvFile != null ? csvFile : "");
            obj.add("nonReconnus", nonReconnus);
            String content = obj.build().toString();
            Files.write(reconciliationFilePath(orderId), content.getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            LOG.log(Level.WARNING, "Impossible de persister le fichier de reconciliation", e);
        }
    }

    private void handleReconciliationSave(HttpServletRequest request, HttpServletResponse response) throws IOException {
        String orderId = request.getParameter("orderId");
        try (PrintWriter out = response.getWriter()) {
            if (orderId == null || orderId.isEmpty()) {
                out.println("{\"success\":false}");
                return;
            }
            StringBuilder sb = new StringBuilder();
            try (BufferedReader reader = request.getReader()) {
                String line;
                while ((line = reader.readLine()) != null) {
                    sb.append(line);
                }
            }
            JSONObject payload = new JSONObject(sb.toString());
            JSONArray remaining = payload.optJSONArray("nonReconnus");
            java.nio.file.Path path = reconciliationFilePath(orderId);
            if (remaining == null || remaining.length() == 0) {
                Files.deleteIfExists(path);
            } else {
                // PrǸserve le nom du fichier CSV mǸmorisǸ �� l'import pour que le
                // tǸlǸchargement reste disponible apr��s rǸouverture.
                if (!payload.has("csvFile") && Files.exists(path)) {
                    try {
                        JSONObject previous = new JSONObject(
                                new String(Files.readAllBytes(path), StandardCharsets.UTF_8));
                        if (previous.has("csvFile")) {
                            payload.put("csvFile", previous.getString("csvFile"));
                        }
                    } catch (Exception ignore) {
                    }
                }
                Files.write(path, payload.toString().getBytes(StandardCharsets.UTF_8));
            }
            out.println("{\"success\":true}");
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Erreur sauvegarde fichier de reconciliation", e);
            try (PrintWriter out = response.getWriter()) {
                out.println("{\"success\":false}");
            } catch (Exception ignore) {
            }
        }
    }

    private void handleReconciliationRead(HttpServletRequest request, HttpServletResponse response) throws IOException {
        String orderId = request.getParameter("orderId");
        try (PrintWriter out = response.getWriter()) {
            if (orderId == null || orderId.isEmpty()) {
                out.println("{\"success\":false,\"nonReconnus\":[]}");
                return;
            }
            java.nio.file.Path path = reconciliationFilePath(orderId);
            if (!Files.exists(path)) {
                out.println("{\"success\":false,\"nonReconnus\":[]}");
                return;
            }
            String content = new String(Files.readAllBytes(path), StandardCharsets.UTF_8);
            JSONObject stored = new JSONObject(content);
            stored.put("success", true);
            out.println(stored.toString());
        } catch (Exception e) {
            LOG.log(Level.SEVERE, "Erreur lecture fichier de reconciliation", e);
            try (PrintWriter out = response.getWriter()) {
                out.println("{\"success\":false,\"nonReconnus\":[]}");
            } catch (Exception ignore) {
            }
9: *    incorrecte : TVA inconnue, prix absent...) ; une ligne avec le point d'exclamation ne se cree pas en masse ;
43:        me.rows = [];
98:                text: 'Terminer',
168:                        filtre('incomplets', 'Produits avec « ! »', 'Lignes dont une information manque ou est incorrecte'),
213:        var incomplets = Ext.Array.filter(me.rows, function (r) {
225:            + ' &nbsp;|&nbsp; <span class="reconcile-incomplets" style="color:#c62828;">' + incomplets + ' avec « ! »</span>'
247:        me.persistRemaining();
296:        if (valeur !== 'corrects' && valeur !== 'incomplets') {
306:        } else if (valeur === 'incomplets') {
405:    persistRemaining: function () {
450:            html += ' <span class="reconcile-badge reconcile-badge-incomplet" data-qtip="'
1337:                            Ext.Msg.alert('Formulaire incomplet', 'Veuillez remplir tous les champs obligatoires.');
src/main/java\rest\CommandeRessource.java:837:    @Path("reconcilier-ligne")
src/main/java\rest\CommandeRessource.java:838:    public Response reconcilierLigne(ReconcilierLigneDTO dto) throws JSONException {

exec
"C:\\WINDOWS\\System32\\WindowsPowerShell\\v1.0\\powershell.exe" -Command '$a=Get-Content src/main/webapp/general/app/view/commandemanagement/bonlivraison/ReconciliationPanel.js; $a[37..61]; $a[92..108]; $a[233..252]; $b=Get-Content src/main/java/rest/CommandeRessource.java; $b[830..860]; rg -n '"'path_commande' src/main | Select-Object -First 22; rg -n -i 'prix.*absent' src/main/java" in D:\projet\p3\prestige\.claude\worktrees\import-bl-horloge-0712
 succeeded in 604ms:
        parentGrid: null
    },

    initComponent: function () {
        var me = this;
        me.rows = [];
        me.reconcilesCount = 0;
        me.filtre = 'tous';
        me.verifie = false;

        /* la fenetre tient dans l'ecran (1280 x 600 compris) : jamais de defilement horizontal */
        var vue = Ext.getBody().getViewSize();
        me.width = Math.min(1280, Math.max(900, vue.width - 16));
        me.height = Math.min(560, Math.max(400, vue.height - 16));

        Ext.Array.each(me.getNonReconnus(), function (item, i) {
            /* Ext.apply(cible, valeurs, defauts) : la ligne garde son statut si elle en a un */
            var r = Ext.apply({}, item, {statut: 'pending', familleId: null, familleName: null});
            /* la verification se refait a chaque ouverture */
            me.rows.push(Ext.apply(r, {
                rang: i,
                codeTvaId: item.codeTvaId || null,
                anomalies: [],
                sim: null,
                semblables: [],
                    }
                }
            },
            '->',
            {
                text: 'Terminer',
                handler: function () {
                    var pg = me.getParentGrid();
                    if (pg) {
                        pg.getStore().reload();
                    }
                    me.destroy();
                }
            }
        ];

        me.callParent();
        Ext.Array.each(me.rows, function (r) {
            if (r.coche && !me.cochable(r)) {
                r.coche = false;
            }
        });

        var score = me.down('#score');
        if (score) {
            score.update(me.buildScoreHtml());
        }

        me.getGrid().getStore().reload();
        me.majBoutons();
        me.persistRemaining();
    },

    majBoutons: function () {
        var me = this;
        var n = me.lignesCochees().length;
        var creer = me.down('#btnCreerMasse');
            return Response.ok()
                    .entity(new JSONObject().put("success", false).put("msg", "RequǦte illisible.").toString()).build();
        }
    }

    @POST
    @Path("reconcilier-ligne")
    public Response reconcilierLigne(ReconcilierLigneDTO dto) throws JSONException {
        JSONObject json = commandeService.addLigneReconciliee(dto);
        return Response.ok().entity(json.toString()).build();
    }

    @javax.ejb.EJB
    private rest.service.impl.ReceptionMobileService receptionMobile;

    /** D11 : lots d'une ligne de BL, avec auteur et heure. */
    @GET
    @Path("bon/items/{detailId}/lots")
    public Response lots(@PathParam("detailId") String detailId) {
        return Droits.utilisateur(servletRequest) == null ? ReceptionMobileRessource.sansSession()
                : ReceptionMobileRessource.repondre(receptionMobile.lotsDeLigne(detailId));
    }

    /** D11 : effacer un seul lot (droit P_BL_MOBILE_CORRIGER, BL non entre en stock). */
    @javax.ws.rs.DELETE
    @Path("bon/lots/{lotId}")
    public Response supprimerLot(@PathParam("lotId") String lotId) {
        Response refus = Droits.refus(servletRequest, "Corriger la rǸception mobile", "P_BL_MOBILE_CORRIGER");
        return refus != null ? refus : ReceptionMobileRessource.repondre(receptionMobile.supprimerLot(lotId));
    }

src/main\java\fileupload\FileFormaManager.java:661:            String dirDisk = jdom.path_commande + fileName + ".csv";
src/main\java\fileupload\FileFormaManager.java:757:        return Paths.get(jdom.path_commande + "recon_" + orderId + ".json");
src/main\java\rest\service\impl\CreationBlImportesService.java:274:            Path p = Paths.get(jdom.path_commande + "recon_" + orderId + ".json");
src/main\java\rest\service\impl\ImportBlMasseService.java:362:            Files.write(Paths.get(jdom.path_commande + "recon_" + orderId + ".json"),
src/main/java\util\ControleReconciliation.java:24:    public static final String PA_ABSENT = "Prix d'achat absent";
src/main/java\util\ControleReconciliation.java:25:    public static final String PV_ABSENT = "Prix de vente absent";
src/main/java\fileupload\FusionUgReconciliation.java:15: * creer (« ! » prix absent), et sa quantite etait ajoutee a la commande comme des boites payees. Desormais :
src/main/java\fileupload\CumulLigneImport.java:44:     *            prix de vente du fichier, 0 si absent (on prend alors {@code prixVenteFiche}, comme avant)
src/main/java\commonTasks\dto\VenteDetailsDTO.java:122:     * seulement si KEY_PRIX_REF_CAISSE vaut 1 et en vente assurance ; null sinon, et alors absent du JSON.
src/main/java\rest\service\correspondance\PrixGrossisteRegles.java:11: * <li>un prix nul, negatif ou absent n'est pas un prix (ligne d'unites gratuites, colonne vide) : il n'est ni ecrit ni
src/main/java\rest\service\correspondance\PrixGrossisteRegles.java:22:    /** Une lecture de prix, ou une ligne de l'historique. Un prix absent est null. */
src/main/java\rest\service\correspondance\PrixGrossisteRegles.java:44:    /** Prix lu : null s'il est absent, nul, negatif ou hors des entiers. */
src/main/java\rest\service\correspondance\PrixGrossisteRegles.java:98:     * Comparaison en TTC seulement (le prix de vente Prestige est TTC) : un prix public d'une autre nature, absent, ou
src/main/java\rest\service\correspondance\PrixGrossisteRegles.java:99:     * un prix Prestige absent ou nul ne sont pas compares (null). Alerte si |ecart| depasse le seuil (un seuil negatif
src/main/java\rest\service\extranet\dpci\DpciLecteur.java:365:    /** Valeur « numerique » d'un prix {formatSite, numerique} ; null si absente. */
src/main/java\rest\service\calculation\BaseParTiersPayant.java:10: * Tout passe par le parametre {@code KEY_PRIX_REF_BASE_PAR_TP} : a 0 (ou absent, ou illisible), le moteur applique la
src/main/java\rest\service\OrderService.java:102:     * incomplete (produit retire, prix ou quantite absents) ne fait plus echouer la liste.
src/main/java\rest\service\dto\CommandeEncourDetailDTO.java:318:         * pas) -> plus d'erreur a l'ouverture de la commande ; prix absent = 0
src/main/java\rest\service\dto\CommandeEncourDetailDTO.java:436:         * pas) -> plus d'erreur a l'ouverture de la commande ; prix absent = 0
src/main/java\rest\service\promotion\PromotionLigne.java:33:     * prix promotionnel absent ou pas inferieur au prix de la ligne).
src/main/java\rest\service\impl\OrderServiceImpl.java:1534:        /* retours du 08/10 : prix absents de la ligne de suggestion -> prix de la fiche article */
src/main/java\rest\service\impl\PharmaMlMessages.java:412:        /** prix unitaire net (NETHT, sinon PHAHT), arrondi a l'unite ; null si absent */
src/main/java\rest\service\impl\PharmaMlServiceImpl.java:2195:         * retours du 08/10 : prix de vente (PUBTC) absent de la reponse (ex. DPCI, AFTAGEL : PHAHT et NETHT seulement)
src/main/java\rest\service\impl\PrevisionCommandeServiceImpl.java:1045:                dernierPrix.putIfAbsent(texte(a[0]), entier(a[1]));
src/main/java\rest\service\impl\ReceptionEtiquetteService.java:75:    /** Prix de l'etiquette en entier (francs CFA) ; null si absent ou illisible. */
src/main/java\rest\service\impl\ReponseGrossisteServiceImpl.java:99:                            prixAchat, "Code produit absent"));

codex
La correction DPCI est cohérente à la lecture du diff. Aucune régression fonctionnelle relevée. Le marqueur `ligneUg` transmet le classement effectué sur les prix décimaux dans les deux parcours d’import. Les autres modèles gardent leur traitement. À la réouverture, le serveur relit les quantités persistées, et l’écran utilise `cmdeL` et `ug` pour alimenter la ligne de commande.

1. **Faible · introduit par le nouveau test · nettoyage incomplet.** Après un import réussi, `retirer()` supprime la commande en base, mais laisse le fichier `recon_<orderId>.json` dans `jdom.path_commande`. Le clic sur « Terminer » ferme la fenêtre en laissant les trois lignes en attente. L’assertion de remise en état peut donc passer alors qu’un fichier de réconciliation subsiste. [Test E2E](D:/projet/p3/prestige/.claude/worktrees/import-bl-horloge-0712/src/test/e2e/import-bl/test-prix-decimaux-dpci-0712.js:41) · [Persistance serveur](D:/projet/p3/prestige/.claude/worktrees/import-bl-horloge-0712/src/main/java/fileupload/FileFormaManager.java:755)
2. **Faible · introduit dans le libellé du test · portée de la réouverture.** Le scénario lit la réponse de `GET ...action=reconciliation` et compare ses quantités aux valeurs attendues. Il valide la relecture côté serveur. Un défaut propre à l’ouverture de la fenêtre depuis la liste des commandes passerait ce contrôle. Le scénario s’arrête avant la création d’un produit et vérifie que la commande reste vide. [Test E2E](D:/projet/p3/prestige/.claude/worktrees/import-bl-horloge-0712/src/test/e2e/import-bl/test-prix-decimaux-dpci-0712.js:143)

Les journaux E2E confirment le passage de **5/9 à 9/9**. Les quatre échecs de référence concernent la réponse d’import, les deux lignes décimales à l’écran et leur relecture côté serveur. Les assertions unitaires couvrent la priorité du marqueur, le repli sur les prix nuls lorsque le marqueur est absent et la construction suivie de la fusion des lignes non reconnues en import de masse. Ce dernier contrôle s’exerce au niveau unitaire.

Relecture effectuée en lecture seule, sans modification, écriture en base, lancement de serveur ni exécution de test.

---

## Reconfirmation par Claude Code (08/12)

| Point Codex | Reconfirmation | Test | Suite |
|---|---|---|---|
| 1. Fichier `recon_<commande>.json` laissé par le test | Exact, mais commun à tous les tests de réconciliation existants (aucun ne le retire) ; le fichier n'est relu que pour une commande existante, et la commande d'essai est supprimée. | — | Non corrigé (mineur, préexistant dans la pratique des tests) |
| 2. Réouverture vérifiée côté serveur seulement | Exact ; l'ouverture depuis la liste des commandes est couverte par `test-reconciliation-similarites-0312.js`. | — | Rien à faire |

Point 3 de `RETOUR_CODEX.md` (prix 0,5 pris pour une UG) : **corrigé**. Écran `test-prix-decimaux-dpci-0712.js` 5/9 avant, 9/9 après ; unitaires `NonReconnuUgTest.prixDecimaux` et `FusionUgReconciliationCoherenceTest.marqueurLigneUg` en échec avant, verts après ; suite unitaire 3095, 0 échec ; non-régression : UG 48/48, 1911 24/24, masse 85/85, 0312 61/61, association 20/20, numéro de BL 36/36, produit répété 17/17.
