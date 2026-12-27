/* PLAN DU 17/12, POINT 12 : APRES EXPORTATION CSV, LA SUGGESTION PASSE « COMMANDEE · CSV ».
 *
 * Constat : une suggestion manuelle exportee par l'icone CSV de la liste ou par « Exporter CSV » du traitement
 * restait « Manuelle » (aucun des deux chemins ne changeait le statut ; seule la fin de saisie le faisait).
 * Reponse de l'utilisateur (Q13) : « Commandée · CSV » pour toutes les suggestions.
 *
 * Parcours reel (liste des suggestions, vrais clics), jeu d'essai marque E2E-X17 retire a la fin :
 *  1. S1 manuelle (2 lignes, quantites 2 et 5) : icone CSV de la liste, « Confirmer ? » puis second clic : en base
 *     commandee, mode CSV, date, utilisateur ; le fichier telecharge = lignes de la base (CIP;QTE), ligne par ligne ;
 *     la liste affiche « COMMANDÉE · CSV » ;
 *  2. S2 automatique (1 ligne, quantite 1) : « Modifier » puis « Exporter CSV » : le premier clic demande
 *     « Exporter : passe Commandée ? » sans rien envoyer ; le second : commandee, mode CSV ; fichier = base ; retour a
 *     la liste, qui affiche « COMMANDÉE · CSV » ;
 *  3. S3 deja commandee en mode MANUEL : l'icone CSV genere toujours le fichier, le statut et le mode ne changent pas ;
 *  - bilan : seules S1 et S2 changent de statut ; aucune commande creee ; aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/plan1712/test-suggestion-export-commandee-1712.js
 */
const fs = require('fs');
const A = require('../audits/commun');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = A;

const S = ['E2E-X17-S1', 'E2E-X17-S2', 'E2E-X17-S3'], R = ['E2E-X17-REF1', 'E2E-X17-REF2', 'E2E-X17-REF3'];
const ids = "'" + S.join("','") + "'";
function nettoyer() {
  exec(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_SUGGESTION_ORDER_ID IN (${ids}); DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${ids});`
    + ` DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${ids});`);
}
const statut = (s) => q(`SELECT CONCAT_WS('|', str_STATUT, dt_COMMANDEE IS NOT NULL, IFNULL(str_MODE_COMMANDE, ''), IFNULL(lg_USER_COMMANDE_ID, '')) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${s}'`);
/* fichier attendu : code (EAN 13 complet, sinon code chez le grossiste, sinon CIP) ; QTE des lignes de la base (memes regles que buildBySuggestion : ordre indifferent) */
const lignesBase = (s) => q(`SELECT GROUP_CONCAT(CONCAT(CASE WHEN TRIM(f.int_EAN13) REGEXP '^[0-9]{13}$' THEN TRIM(f.int_EAN13) ELSE COALESCE((SELECT NULLIF(TRIM(x.str_CODE_ARTICLE), '') FROM t_famille_grossiste x WHERE x.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND x.lg_GROSSISTE_ID = d.lg_GROSSISTE_ID LIMIT 1), f.int_CIP) END, ';', d.int_NUMBER) ORDER BY f.int_CIP SEPARATOR '|') FROM t_suggestion_order_details d JOIN t_famille f ON f.lg_FAMILLE_ID = d.lg_FAMILLE_ID
  WHERE d.lg_SUGGESTION_ORDER_ID = '${s}'`).split('|').sort();

(async () => {
  nettoyer();
  /* l'export ne prend que les produits lies au grossiste de la suggestion (t_famille_grossiste) : grossiste choisi
     d'abord, produits lies ensuite */
  const g = q("SELECT g.lg_GROSSISTE_ID FROM t_grossiste g JOIN t_famille_grossiste fg ON fg.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID WHERE g.str_STATUT = 'enable'"
    + " GROUP BY g.lg_GROSSISTE_ID ORDER BY COUNT(*) DESC LIMIT 1");
  const arts = q("SELECT GROUP_CONCAT(lg_FAMILLE_ID ORDER BY lg_FAMILLE_ID SEPARATOR '|') FROM (SELECT DISTINCT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " JOIN t_famille_grossiste fg ON fg.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND fg.lg_GROSSISTE_ID = '" + g + "'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND f.int_CIP REGEXP '^[0-9]{6,13}$' ORDER BY MD5(CONCAT(f.lg_FAMILLE_ID, 'x17')) LIMIT 4) x").split('|');
  const moi = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
  exec("INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED, str_MODE_COMMANDE, dt_COMMANDEE) VALUES"
    + ` ('${S[0]}', '${R[0]}', '${g}', 'is_Process', NOW(), NOW(), NULL, NULL), ('${S[1]}', '${R[1]}', '${g}', 'auto', NOW(), NOW(), NULL, NULL),`
    + ` ('${S[2]}', '${R[2]}', '${g}', 'commandee', NOW(), NOW(), 'MANUEL', NOW())`);
  [[S[0], arts[0], 2, 'A'], [S[0], arts[1], 5, 'B'], [S[1], arts[2], 1, 'C'], [S[2], arts[3], 3, 'D']].forEach(([s, f, n, k]) => exec("INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID,"
    + " lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)"
    + ` VALUES ('E2E-X17-L${k}', '${s}', '${g}', '${f}', ${n}, 200, 150, 100, NOW(), NOW(), 'is_Process', 0)`));
  const S3_AVANT = statut(S[2]);
  const commandesAvant = q('SELECT COUNT(*) FROM t_order');
  ok('Jeu d\'essai : manuelle (2 lignes), automatique (1 ligne), commandée MANUEL (1 ligne)', arts.length === 4 && statut(S[0]).startsWith('is_Process|0') && statut(S[1]).startsWith('auto|0') && S3_AVANT.startsWith('commandee|1|MANUEL'));

  const sess = await A.connecter();
  const { p, erreurs } = sess;
  await require('../support/question-nettoyage-suggestion').garder(p);
  const csv = [];
  p.on('request', (r) => { if (/suggestion\/csv/.test(r.url())) { csv.push(r.url()); } });
  let marquages = 0;
  p.on('request', (r) => { if (/suggestion\/[^/]+\/commandee/.test(r.url())) { marquages++; } });
  const liste = async (ref) => {
    await p.evaluate((a) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; gr.down('#filtreStatut').setValue(''); Ext.getCmp('rechecher').setValue(a); gr.onRechClick(); }, ref);
    await p.waitForFunction(() => !Ext.ComponentQuery.query('i_sugg_manager')[0].getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(500);
    return p.evaluate((ref) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; const i = gr.getStore().findExact('str_REF', ref); if (i < 0) { return null; }
      const col = gr.query('gridcolumn[dataIndex=str_STATUT]')[0]; return gr.getView().getNode(i).querySelector('.x-grid-cell-' + col.getId()).textContent.trim(); }, ref);
  };
  const ouvrirListe = async () => {
    await p.evaluate(() => { testextjs.app.getController('App').onRedirectTo('i_sugg_manager', {}); });
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && Ext.ComponentQuery.query('i_sugg_manager')[0].isVisible(), null, { timeout: 30000 });
    await p.waitForTimeout(1500);
  };
  /* clic sur l'icone CSV de la ligne, puis sur « Confirmer ? » pose sur l'icone ; rend le texte du fichier telecharge */
  const csvDeLaListe = async (ref) => {
    await liste(ref);
    const marquer = async () => p.evaluate((ref) => { document.querySelectorAll('[data-e2e=csv]').forEach((x) => x.removeAttribute('data-e2e')); const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; const i = gr.getStore().findExact('str_REF', ref);
      const img = Array.from(gr.getView().getNode(i).querySelectorAll('.x-action-col-icon')).filter((x) => /csv/i.test(x.getAttribute('data-qtip') || x.className || '') || /CSV/.test(x.getAttribute('data-qtip') || ''))[0];
      if (img) { img.setAttribute('data-e2e', 'csv'); } return !!img; }, ref);
    if (!(await marquer())) { throw new Error('icône CSV introuvable pour ' + ref); }
    await p.click('[data-e2e=csv]');
    /* confirmation dans l'icone : « Confirmer ? » pose par-dessus, clique apres la garde de 400 ms */
    const confirmer = p.locator('.prestige-confirmer-icone').first();
    await confirmer.waitFor({ state: 'visible', timeout: 5000 });
    await p.waitForTimeout(600);
    const dl = p.waitForEvent('download', { timeout: 30000 });
    await confirmer.click();
    const f = await dl;
    const chemin = await f.path();
    await p.waitForTimeout(1500);
    return fs.readFileSync(chemin, 'utf8');
  };
  const lignesFichier = (t) => t.split(/\r?\n/).map((x) => x.trim()).filter((x) => /;/.test(x) && !/^CIP/i.test(x)).sort();
  try {
    await ouvrirListe();

    /* 1. manuelle, icone de la liste */
    const f1 = await csvDeLaListe(R[0]);
    ok('1. Manuelle exportée par l\'icône de la liste : commandée, mode CSV, date, utilisateur', statut(S[0]) === `commandee|1|CSV|${moi}`, statut(S[0]));
    ok('1. Rapprochement : fichier CSV = lignes de la base (CIP;QTE)', JSON.stringify(lignesFichier(f1)) === JSON.stringify(lignesBase(S[0])), JSON.stringify(lignesFichier(f1)) + ' / ' + JSON.stringify(lignesBase(S[0])));
    ok('1. La liste affiche « COMMANDÉE · CSV »', (await liste(R[0])) === 'COMMANDÉE · CSV', await liste(R[0]));

    /* 2. automatique, bouton du traitement */
    await liste(R[1]);
    await p.evaluate((ref) => { const gr = Ext.ComponentQuery.query('i_sugg_manager')[0]; gr.onManageDetailsClick(gr, gr.getStore().findExact('str_REF', ref)); }, R[1]);
    await p.waitForFunction(() => { const gr = Ext.getCmp('gridpanelSuggestionID'); return gr && gr.isVisible() && !gr.getStore().isLoading() && gr.getStore().getCount() === 1; }, null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    await require('../support/question-nettoyage-suggestion').repondre(p);
    const m0 = marquages;
    await p.click('#btn_export_csv');
    await p.waitForTimeout(700);
    const texte = await p.evaluate(() => Ext.getCmp('btn_export_csv').getText());
    ok('2. « Exporter CSV » : le premier clic demande « Exporter : passe Commandée ? », rien n\'est envoyé', texte === 'Exporter : passe Commandée ?' && marquages === m0 && statut(S[1]).startsWith('pending'), texte + ' ' + statut(S[1]));
    const dl2 = p.waitForEvent('download', { timeout: 30000 });
    await p.click('#btn_export_csv');
    const f2 = fs.readFileSync(await (await dl2).path(), 'utf8');
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_sugg_manager').length > 0 && Ext.ComponentQuery.query('i_sugg_manager')[0].isVisible(), null, { timeout: 30000 });
    await p.waitForTimeout(1200);
    ok('2. Second clic : commandée, mode CSV, utilisateur ; retour à la liste', statut(S[1]) === `commandee|1|CSV|${moi}`, statut(S[1]));
    ok('2. Rapprochement : fichier CSV = ligne de la base', JSON.stringify(lignesFichier(f2)) === JSON.stringify(lignesBase(S[1])), JSON.stringify(lignesFichier(f2)));
    ok('2. La liste affiche « COMMANDÉE · CSV »', (await liste(R[1])) === 'COMMANDÉE · CSV');

    /* 3. deja commandee */
    const f3 = await csvDeLaListe(R[2]);
    ok('3. Déjà commandée (MANUEL) : le fichier est généré, statut et mode inchangés', statut(S[2]) === S3_AVANT && JSON.stringify(lignesFichier(f3)) === JSON.stringify(lignesBase(S[2])), statut(S[2]) + ' / ' + S3_AVANT + ' ; fichier ' + JSON.stringify(lignesFichier(f3)) + ' / base ' + JSON.stringify(lignesBase(S[2])));

    ok('Bilan : trois fichiers, aucune commande créée', csv.length === 3 && q('SELECT COUNT(*) FROM t_order') === commandesAvant, csv.length);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/suggestion-export-1712-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    nettoyer();
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${ids})`) === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
