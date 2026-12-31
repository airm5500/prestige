/* CAPITALE, 01/12 a 12 h 29 : la suppression d'une facture de groupe ecrivait 7 erreurs GRAVE (NullPointerException dans
 * factureManagement.updateTPreenregistrementCompteClientTiersPayent) : une ligne de facture designait une part tiers payant
 * qui n'existe plus (la vente a ete modifiee apres facturation, ses parts ont ete recreees). 102 lignes de ce genre dans la
 * copie de travail. La suppression aboutissait, mais le journal se remplissait d'erreurs qui n'en sont pas.
 *
 * Par le vrai menu (FACTURATION > Factures Compagnies Ass), en 1366x768 :
 *  - jeu d'essai varie : deux organismes dans un groupe d'essai ; A : 2 ventes (quantites 1 et 3), B : 1 vente (quantite 2),
 *    taux 80 % ; facture de groupe generee par le chemin de l'ecran ; une ligne de A detachee de sa part (cas de capitale) ;
 *  - suppression par l'icone de la ligne, confirmation Oui, message « a ete supprimee », ligne retiree de la liste ;
 *  - bilan avant / apres : factures, lignes et rattachements du groupe retires (ni plus ni moins), une trace de suppression
 *    par facture ; parts encore liees : statut « unpaid », encours du compte diminue de leur reste ; part detachee intacte ;
 *  - journal server.log pendant la suppression : aucune NullPointerException, aucun « Echec de mise a jour de la vente ».
 * Lancement seul : node src/test/e2e/facturation/test-suppression-facture-groupe-0212.js
 */
const fs = require('fs');
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec, MARQUE } = C;
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded' };
const JOURNAL = C.ENV_E2E.JOURNAL_SERVEUR;
const lireJournalDepuis = (taille) => {
  const fd = fs.openSync(JOURNAL, 'r');
  try {
    const fin = fs.fstatSync(fd).size;
    const debut = fin >= taille ? taille : 0; /* journal tourne pendant le test : tout le nouveau fichier */
    const buf = Buffer.alloc(fin - debut);
    fs.readSync(fd, buf, 0, buf.length, debut);
    return buf.toString('utf8');
  } finally { fs.closeSync(fd); }
};
const liste = (ids) => ids.map((x) => "'" + x + "'").join(',');

(async () => {
  C.ouvrirCaisse();
  const compteur = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_CODE_FACTURE'");
  C.etat.restaurations.push("UPDATE t_parameters SET str_VALUE = '" + compteur + "' WHERE str_KEY = 'KEY_CODE_FACTURE'");
  const P = C.produit(8, 500, "AND f.lg_CODE_TVA_ID IN (SELECT lg_CODE_TVA_ID FROM t_code_tva WHERE int_VALUE = 0)");
  const sess = await C.connecter();
  const { api, p } = sess;
  const VO = C.venteAssurance(api);
  const jour = q('SELECT CURDATE()');
  const bon = (v) => q("SELECT lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + v + "'");
  const part = (b) => q("SELECT CONCAT_WS('|', str_STATUT_FACTURE, int_PRICE, int_PRICE_RESTE, lg_COMPTE_CLIENT_TIERS_PAYANT_ID)"
    + " FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = '" + b + "'").split('|');
  const conso = (lien) => Number(q("SELECT IFNULL(db_CONSOMMATION_MENSUELLE, 0) FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID = '" + lien + "'"));
  let orphelin = null;
  try {
    p.setViewportSize({ width: 1366, height: 768 });
    const assure = async (code) => {
      const tp = C.tiersPayant(code, '1');
      const cl = await C.clientAssure(api, code, [{ tp, taux: 80 }]);
      const vendre = async (n, qte) => (await VO.vendre(cl, [{ lien: cl.lien(tp), taux: 80, bon: MARQUE + '-' + code + '-' + n }], P, qte)).v;
      return { tp, cl, lien: cl.lien(tp), vendre };
    };
    const a = await assure('SG0212A'), b = await assure('SG0212B');
    const bonsA = [bon(await a.vendre(1, 1)), bon(await a.vendre(2, 3))];
    const bonsB = [bon(await b.vendre(1, 2))];
    const tous = bonsA.concat(bonsB);
    ok('Jeu d\'essai : 3 ventes assurées (A : quantités 1 et 3, B : 2), une part par vente, montants différents',
      tous.every(Boolean) && new Set(tous.map((x) => part(x)[1])).size === 3, tous.map((x) => part(x).slice(0, 3).join('/')).join(' ; '));

    await api('POST', '../api/v1/groupe-tierspayant/transaction', { mode: '0', str_LIBELLE: MARQUE + ' SG0212', str_ADRESSE: '', str_TELEPHONE: '', str_MODE_TRI_FACTURE: 'ALPHABETIQUE' }, FORM);
    const g = q("SELECT MAX(lg_GROUPE_ID) FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + MARQUE + " SG0212'");
    await api('POST', '../api/v1/groupe-tierspayant/transaction', { mode: '3', lg_GROUPE_ID: g, listtp: JSON.stringify([a.tp, b.tp]) }, FORM);
    await api('POST', '../api/v1/groupe-tierspayant/facturation-groupe', { MODE_SELECTION: '0', lg_GROUPE_ID: g, dt_start: jour, dt_end: jour,
      listProductSelected: '[]', unselectedrecords: '[]' }, FORM);
    const code = q('SELECT IFNULL(MAX(str_CODE_FACTURE), \'\') FROM t_groupe_factures WHERE lg_GROUPE_ID = ' + (g || 0));
    const factures = q('SELECT IFNULL(GROUP_CONCAT(lg_FACTURES_ID), \'\') FROM t_groupe_factures WHERE lg_GROUPE_ID = ' + (g || 0)).split(',').filter(Boolean);
    const nLignes = factures.length ? Number(q('SELECT COUNT(*) FROM t_facture_detail WHERE lg_FACTURE_ID IN (' + liste(factures) + ')')) : 0;
    ok('Facture de groupe générée par le chemin de l\'écran : 2 factures membres, 3 lignes, parts « charged »',
      code && factures.length === 2 && nLignes === 3 && tous.every((x) => part(x)[0] === 'charged'),
      'code ' + code + ' ; factures ' + factures.length + ' ; lignes ' + nLignes + ' ; statuts ' + tous.map((x) => part(x)[0]).join(','));

    /* cas de capitale : la ligne du 2e bon de A ne designe plus aucune part (part recreee apres modification de la vente) */
    orphelin = { bon: bonsA[1], ref: MARQUE + '-ORPHELIN-0212' };
    exec("UPDATE t_facture_detail SET str_REF = '" + orphelin.ref + "' WHERE str_REF = '" + orphelin.bon + "' AND lg_FACTURE_ID IN (" + liste(factures) + ')');
    const lies = [bonsA[0], bonsB[0]];
    const avant = {
      parts: Object.fromEntries(tous.map((x) => [x, part(x)])),
      consoA: conso(a.lien), consoB: conso(b.lien),
      factures: Number(q('SELECT COUNT(*) FROM t_facture')), lignes: Number(q('SELECT COUNT(*) FROM t_facture_detail')),
      groupes: Number(q('SELECT COUNT(*) FROM t_groupe_factures')),
      traces: Number(q("SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG = 'SUPPRESION_DE_FACTURE' OR str_DESCRIPTION LIKE '%a été supprimée par%'"))
    };
    ok('Précondition : une ligne détachée de sa part (cas de capitale), la part elle-même toujours présente',
      Number(q("SELECT COUNT(*) FROM t_facture_detail WHERE str_REF = '" + orphelin.ref + "'")) === 1 && avant.parts[orphelin.bon][0] === 'charged');

    /* ecran : FACTURATION > Factures Compagnies Ass, recherche du numero, icone de suppression de la ligne */
    await V.ouvrirMenu(p, 'FACTURATION', await V.libelleMenu(p, 'groupeInvoices', 'Factures Compagnies Ass'));
    await p.waitForFunction(() => { const g = Ext.getCmp('invoiceGRID'); return g && g.isVisible(true); }, null, { timeout: 60000 });
    await V.saisirPeriode(p, '#dt_end', jour.split('-').reverse().join('/'), jour.split('-').reverse().join('/'));
    await p.click('#groupeSearch-inputEl'); await p.fill('#groupeSearch-inputEl', code); await p.keyboard.press('Enter');
    await p.waitForFunction((c) => { const s = Ext.getCmp('invoiceGRID').getStore(); return !s.isLoading() && s.findExact('CODEFACTURE', c) >= 0; }, code, { timeout: 30000 });
    const cible = await p.evaluate((c) => {
      const g = Ext.getCmp('invoiceGRID'), s = g.getStore(), i = s.findExact('CODEFACTURE', c), rec = s.getAt(i);
      const cols = g.headerCt.getGridColumns();
      const tip = (col) => { try { const it = (col.items || [])[0]; return it && it.getTip ? String(it.getTip.call(col, null, {}, rec) || '') : String((it && it.tooltip) || ''); } catch (e) { return ''; } };
      const k = cols.findIndex((col) => col.xtype === 'actioncolumn' && /^Supprimer/.test(tip(col)));
      const ligne = g.getView().getNode(i);
      const cellule = ligne && k >= 0 ? ligne.querySelector('.x-grid-cell-' + cols[k].id) : null;
      const img = cellule && cellule.querySelector('img, .x-action-col-icon');
      if (!img) { return { erreur: 'icone introuvable', i, k, actions: cols.filter((c) => c.xtype === 'actioncolumn').map(tip) }; }
      const r = img.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, tip: tip(cols[k]) };
    }, code);
    ok('Écran : la ligne de la facture de groupe porte l\'icône « Supprimer »', cible && /Supprimer/.test(cible.tip), JSON.stringify(cible));
    if (!cible || !cible.tip) { throw new Error('icône de suppression introuvable'); }
    const taille = fs.statSync(JOURNAL).size;
    await p.mouse.click(cible.x, cible.y);
    const question = await V.attendreMessage(p, 'Voulez-vous supprimer', 10000);
    ok('Confirmation : la question nomme le groupe et le numéro', question && question.indexOf(code) >= 0 && question.indexOf(MARQUE + ' SG0212') >= 0, question);
    await V.repondre(p, 'yes');
    const message = await V.attendreMessage(p, 'supprim', 60000);
    ok('Message : « La facture du groupe … a été supprimée »', message && /a été supprimée|a &eacute;t&eacute; supprim&eacute;e/.test(message) && !/impossible/i.test(message), message);
    await V.repondre(p, 'ok');
    await p.waitForFunction((c) => { const s = Ext.getCmp('invoiceGRID').getStore(); return !s.isLoading() && s.findExact('CODEFACTURE', c) < 0; }, code, { timeout: 20000 }).catch(() => {});
    const resteListe = await p.evaluate((c) => Ext.getCmp('invoiceGRID').getStore().findExact('CODEFACTURE', c));
    ok('Liste : la facture de groupe n\'y figure plus', resteListe < 0, resteListe);
    await p.waitForTimeout(1500);
    const journal = lireJournalDepuis(taille);

    /* bilan avant / apres */
    const apres = {
      parts: Object.fromEntries(tous.map((x) => [x, part(x)])),
      consoA: conso(a.lien), consoB: conso(b.lien),
      factures: Number(q('SELECT COUNT(*) FROM t_facture')), lignes: Number(q('SELECT COUNT(*) FROM t_facture_detail')),
      groupes: Number(q('SELECT COUNT(*) FROM t_groupe_factures')),
      traces: Number(q("SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG = 'SUPPRESION_DE_FACTURE' OR str_DESCRIPTION LIKE '%a été supprimée par%'"))
    };
    ok('Bilan : exactement 2 factures, 3 lignes et 2 rattachements de groupe retirés ; 2 traces de suppression',
      avant.factures - apres.factures === 2 && avant.lignes - apres.lignes === 3 && avant.groupes - apres.groupes === 2 && apres.traces - avant.traces === 2
      && Number(q('SELECT COUNT(*) FROM t_facture WHERE lg_FACTURE_ID IN (' + liste(factures) + ')')) === 0,
      JSON.stringify({ factures: avant.factures - apres.factures, lignes: avant.lignes - apres.lignes, groupes: avant.groupes - apres.groupes, traces: apres.traces - avant.traces }));
    const resteA = Number(avant.parts[bonsA[0]][2]), resteB = Number(avant.parts[bonsB[0]][2]);
    ok('Parts encore liées : redevenues « unpaid » (facturables)', lies.every((x) => apres.parts[x][0] === 'unpaid'), lies.map((x) => apres.parts[x][0]).join(','));
    ok('Encours : compte de A diminué du reste de sa part liée (' + resteA + '), compte de B du sien (' + resteB + '), jamais négatif',
      apres.consoA === Math.max(0, avant.consoA - resteA) && apres.consoB === Math.max(0, avant.consoB - resteB),
      'A ' + avant.consoA + ' → ' + apres.consoA + ' ; B ' + avant.consoB + ' → ' + apres.consoB);
    ok('Part détachée : intacte (aucune ligne ne la désigne, rien à remettre)', apres.parts[orphelin.bon].join('|') === avant.parts[orphelin.bon].join('|'),
      avant.parts[orphelin.bon].join('|') + ' → ' + apres.parts[orphelin.bon].join('|'));
    const npe = (journal.match(/NullPointerException[\s\S]{0,200}updateTPreenregistrementCompteClientTiersPayent/g) || []).length;
    const echecs = (journal.match(/Echec de mise .{1,3}jour de la vente/g) || []).length;
    ok('Journal du serveur pendant la suppression : aucune NullPointerException, aucun « Echec de mise à jour de la vente »',
      npe === 0 && echecs === 0, 'NPE ' + npe + ' ; échecs ' + echecs + ' ; ' + journal.length + ' caractères lus');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    if (orphelin) { exec("UPDATE t_facture_detail SET str_REF = '" + orphelin.bon + "' WHERE str_REF = '" + orphelin.ref + "'"); }
    await sess.b.close();
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
