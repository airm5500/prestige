/* AUDIT DU 24/12 : AIDE COMMUNE DES TESTS DE « CREER UNE FACTURE » : vrai parcours (menu Factures, « Créer »), cases
 * cochees a la souris, factures d'essai retirees par la route de l'ecran, et bilan complet. Aucun nom n'est affiche. */
const C = require('../filtres/jsp-rest-2412-commun');
const { q, lignes, exec, sql, vues, recharger } = C;
const fr = (d) => d.split('-').reverse().join('/');
const FILTRE = "p.str_STATUT = 'is_Closed' AND cp.str_STATUT = 'is_Closed' AND cp.str_STATUT_FACTURE = 'unpaid' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0 AND p.b_WITHOUT_BON = 0 AND cp.int_PRICE > 0";
const JOINT = 't_preenregistrement_compte_client_tiers_payent cp JOIN t_preenregistrement p USING (lg_PREENREGISTREMENT_ID) JOIN t_compte_client_tiers_payant ct USING (lg_COMPTE_CLIENT_TIERS_PAYANT_ID) JOIN t_tiers_payant tp ON tp.lg_TIERS_PAYANT_ID = ct.lg_TIERS_PAYANT_ID';
const RECENT = 'p.dt_UPDATED > (SELECT MAX(dt_UPDATED) FROM t_preenregistrement) - INTERVAL 200 DAY';
const empreinte = () => q("SELECT CONCAT_WS('/', (SELECT CONCAT(COUNT(*), ':', SUM(dbl_MONTANT_CMDE)) FROM t_facture), (SELECT COUNT(*) FROM t_facture_detail), (SELECT COUNT(*) FROM t_groupe_factures), (SELECT GROUP_CONCAT(x.t) FROM (SELECT CONCAT(str_STATUT_FACTURE, '=', COUNT(*), ':', SUM(CRC32(CONCAT_WS('|', lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID, int_PRICE_RESTE)))) t FROM t_preenregistrement_compte_client_tiers_payent GROUP BY str_STATUT_FACTURE ORDER BY 1) x), (SELECT SUM(CRC32(CONCAT_WS('|', lg_COMPTE_CLIENT_TIERS_PAYANT_ID, IFNULL(db_CONSOMMATION_MENSUELLE, 'NULL'), IFNULL(b_CANBEUSE + 0, 'NULL')))) FROM t_compte_client_tiers_payant), (SELECT SUM(CRC32(CONCAT_WS('|', lg_TIERS_PAYANT_ID, IFNULL(db_CONSOMMATION_MENSUELLE, 'NULL'), IFNULL(b_CANBEUSE + 0, 'NULL')))) FROM t_tiers_payant))");
const compteur = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_CODE_FACTURE'");
const avantIds = new Set(lignes('SELECT lg_FACTURE_ID FROM t_facture').map((x) => x[0]));
/* factures creees par l'essai seulement : absentes au depart, creees depuis, sur un jour d'essai */
const debut = q('SELECT NOW()'), joursEssai = [];
const nouvelles = () => lignes(`SELECT lg_FACTURE_ID, str_CUSTOMER, dbl_MONTANT_CMDE, int_NB_DOSSIER, DATE(dt_DEBUT_FACTURE) FROM t_facture WHERE dt_CREATED >= '${debut}'`).filter((x) => !avantIds.has(x[0]) && joursEssai.includes(x[4]));
const toutes = () => lignes('SELECT lg_FACTURE_ID FROM t_facture').filter((x) => !avantIds.has(x[0]));
const bonsDe = (ids) => (ids.length ? lignes('SELECT str_REF FROM t_facture_detail WHERE lg_FACTURE_ID IN (' + ids.map((x) => "'" + x + "'").join(',') + ')').map((x) => x[0]) : []);
/* facturer ou supprimer une facture recalcule l'encours de TOUS les liens de l'organisme et celui de l'organisme (regle
   existante, EncoursTiersPayant) : valeurs d'origine de toutes les lignes, remises la ou elles different */
const ENCOURS = [['t_compte_client_tiers_payant', 'lg_COMPTE_CLIENT_TIERS_PAYANT_ID'], ['t_tiers_payant', 'lg_TIERS_PAYANT_ID']].map(([table, cle]) => {
  const lire = () => new Map(lignes(`SELECT ${cle}, IFNULL(db_CONSOMMATION_MENSUELLE, 'NULL'), IFNULL(b_CANBEUSE + 0, 'NULL') FROM ${table}`).map((x) => [x[0], x[1] + '|' + x[2]]));
  return { table, cle, lire, origine: lire() };
});
const remettreEncours = () => { for (const t of ENCOURS) { const l = t.lire(); for (const [id, v] of t.origine) { if (l.has(id) && l.get(id) !== v) { const [c, b] = v.split('|'); exec(`UPDATE ${t.table} SET db_CONSOMMATION_MENSUELLE = ${c}, b_CANBEUSE = ${b} WHERE ${t.cle} = '${sql(id)}'`); } } } };
/* compteur remis seulement si aucune facture ne reste, de l'essai ou d'un autre poste */
const nettoyer = () => { remettreEncours(); if (toutes().length) { C.ok('Nettoyage : aucune facture ajoutée', false, toutes().length); } else { exec(`UPDATE t_parameters SET str_VALUE = '${sql(compteur)}' WHERE str_KEY = 'KEY_CODE_FACTURE'`); } };

const GRILLES = { '#gridpanelID': [/facture-tiers-payant\/assiette/, 'lg_TIERS_PAYANT_ID', '#btn_add'], '#INGridGROUPE': [/groupe-tierspayant\/bons-groupe/, 'lgTIERSPAYANTID', '#btn_add'], '#notINGridSELECT': [/groupe-tierspayant\/tous-bons/, 'lg_PCMT_ID', '#btn_add'] };
const ecran = (p) => {
  const E = {
    ouvrir: async () => {
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('facturemanager', 'Factures', ''));
      await p.waitForFunction(() => Ext.ComponentQuery.query('facturemanager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
      await p.waitForTimeout(800);
      await p.locator('.x-btn').filter({ visible: true, hasText: /^\s*Créer\s*$/ }).first().click();
      await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('#fenetreCreerFacture')[0]; return w && w.isVisible() && Ext.getCmp('btn_create_facture'); }, null, { timeout: 30000 });
      await p.waitForTimeout(1000);
    },
    mode: async (libelle) => { await vues.choisir(p, '#MODE_SELECTION', libelle); await p.waitForTimeout(400); },
    periode: (du, au) => vues.saisirPeriode(p, '#dt_fin', fr(du), fr(au || du)).catch(async () => { await vues.saisir(p, '#dt_debut', fr(du)); await vues.saisir(p, '#dt_fin', fr(au || du)); }),
    lister: (g) => recharger(p, GRILLES[g][0], g, () => vues.cliquer(p, '#btn_add'), [GRILLES[g][1], 'isChecked']),
    chercher: (g, champ, texte) => recharger(p, GRILLES[g][0], g, async () => { await vues.cliquer(p, champ); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); if (texte) { await p.keyboard.type(texte, { delay: 20 }); } await p.waitForTimeout(200); await p.keyboard.press('Enter'); }, [GRILLES[g][1], 'isChecked']),
    /* clic de souris dans la case de la ligne */
    cocher: async (g, id) => {
      const s = await p.evaluate(([r, c, v]) => { const x = Ext.ComponentQuery.query(r)[0], n = x.getView().getNode(x.getStore().findExact(c, v)), i = n && n.querySelector('.x-grid-checkcolumn'); if (!i) { return null; } i.scrollIntoView({ block: 'nearest' }); if (!i.id) { i.id = Ext.id(); } return '#' + i.id; }, [g, GRILLES[g][1], id]);
      if (!s) { throw new Error('case absente'); }
      await p.click(s); await p.waitForTimeout(250);
    },
    /* cases affichees cochees, lues dans la page */
    cochees: (g) => p.evaluate(([r, c]) => { const x = Ext.ComponentQuery.query(r)[0]; return x.getStore().getRange().filter((l) => { const i = x.getView().getNode(l).querySelector('.x-grid-checkcolumn'); return i && /checkcolumn-checked/.test(i.className); }).map((l) => l.get(c)); }, [g, GRILLES[g][1]]),
    tous: async (id) => { await p.click('#' + id + '-inputEl'); await p.waitForTimeout(400); },
    bouton: async () => { const id = await p.evaluate(() => Ext.ComponentQuery.query('#fenetreCreerFacture button').filter((x) => x.text === 'Générer facture' && x.isVisible(true))[0].getId()); await p.click('#' + id); },
    generer: async () => {
      const rep = p.waitForResponse((r) => /facture-tiers-payant\/transaction|facturation-(groupe|bons)/.test(r.url()), { timeout: 120000 });
      rep.catch(() => {});
      await E.bouton(); await rep; await p.waitForTimeout(1000);
      if (await vues.attendreMessage(p, 'imprimer', 10000)) { await vues.repondre(p, 'no'); }
      await p.waitForTimeout(800);
    },
    fermer: async () => { for (let i = 0; i < 3; i++) { const b = p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: /OK|Non/ }); if (!await b.count()) { break; } await b.first().click(); await p.waitForTimeout(300); } await p.evaluate(() => Ext.ComponentQuery.query('#fenetreCreerFacture').forEach((w) => w.close())); await p.waitForTimeout(400); },
    retirer: async () => { for (const f of nouvelles()) { await p.evaluate(async (id) => (await fetch('../api/v1/facture-tiers-payant/transaction', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ mode: 'delete', lg_FACTURE_ID: id }).toString() })).text(), f[0]); } remettreEncours(); }
  };
  return E;
};
module.exports = { ...C, fr, FILTRE, JOINT, RECENT, empreinte, joursEssai, nouvelles, bonsDe, remettreEncours, nettoyer, ecran };
