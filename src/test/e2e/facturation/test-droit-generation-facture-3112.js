/* DEMANDE DU 31/12 : DROITS « GENERATION DE FACTURE » ET « ENTREE EN STOCK », AUTEUR DES FACTURES AU SURVOL.
 *
 * Mots de l'utilisateur : « Ajouter droit "Autorisation generation de facture" si actif on affiche le bouton creer facture ;
 * Ajouter l'utilisateur et la date+heure de generation au hover, on complete les infos des hover existant ; mettre le montant
 * NET et nombre de bons en gras ; Ajouter droit "Entree en stock" si actif on affiche le bouton entree en stock ».
 *
 *  A. avec le droit : « Créer » visible (Factures, Factures provisoires, carnet depot) ; une facture creee par chacun des
 *     chemins (selection massive, selection de bons, groupe, carnet depot) porte son auteur en base ;
 *     rapprochement ligne par ligne : survol REEL de chaque cellule = nom de l'utilisateur, date et heure de la base ;
 *     l'info d'avant reste en tete du survol ; NET et BONS en gras, valeurs = base ;
 *     une facture sans auteur connu le dit, avec sa date et son heure ;
 *  B. sans le droit : boutons absents, cinq routes et trois anciennes pages refusees (403), rien n'est cree ;
 *  C. entree en stock : bouton visible avec le droit, absent sans ; route refusee sans, ancienne page inutilisable ; BL intact ;
 *  D. les deux droits figurent dans la gestion des roles.
 * Bilan : factures, details, groupes, bons, encours, compteur, droits et BL identiques a la fin. Aucun nom affiche.
 */
const { ENV_E2E, ok, q, lignes, exec, sql, jouer, section, finir, vues, prete, FILTRE, JOINT, RECENT, empreinte, joursEssai, nouvelles, nettoyer, ecran } = require('./creer-facture-2412-commun');
const T = '#gridpanelID', GR = '#INGridGROUPE', B = '#notINGridSELECT';
const L = ENV_E2E.LOGIN, MOI = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${L}'`);
const NOM = q(`SELECT TRIM(CONCAT(TRIM(IFNULL(str_FIRST_NAME, '')), ' ', TRIM(IFNULL(str_LAST_NAME, '')))) FROM t_user WHERE lg_USER_ID = '${MOI}'`);
/* un organisme et un jour a au moins trois bons ; un groupe et un jour */
const [JB, TPB] = lignes(`SELECT DATE(p.dt_UPDATED) j, tp.lg_TIERS_PAYANT_ID t FROM ${JOINT} WHERE ${FILTRE} AND ${RECENT} AND tp.str_FULLNAME = TRIM(tp.str_FULLNAME) AND IFNULL(tp.is_depot, 0) = 0 GROUP BY j, t HAVING COUNT(*) BETWEEN 3 AND 10 ORDER BY COUNT(*), j DESC, t LIMIT 1`)[0] || [];
const nomTpb = q(`SELECT str_FULLNAME FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = '${TPB}'`);
const [JG, GRP] = lignes(`SELECT DATE(p.dt_UPDATED) j, tp.lg_GROUPE_ID g FROM ${JOINT} WHERE ${FILTRE} AND ${RECENT} AND tp.lg_GROUPE_ID IS NOT NULL AND tp.str_STATUT = 'enable' GROUP BY j, g ORDER BY COUNT(*), j DESC, g LIMIT 1`)[0] || [];
const nomGroupe = q(`SELECT str_LIBELLE FROM t_groupe_tierspayant WHERE lg_GROUPE_ID = '${GRP}'`);
joursEssai.push(JB, JG);

/* droits retires a TOUS les roles du compte, puis remis a l'identique (table de sauvegarde, reparee au lancement suivant) */
const SAUVE = 'e2e_droit_facture_3112', DROITS = "'P_GENERATION_FACTURE','P_ENTREE_EN_STOCK'";
const remettreDroits = () => exec(`CREATE TABLE IF NOT EXISTS ${SAUVE} AS SELECT * FROM t_role_privelege WHERE 1 = 0; INSERT IGNORE INTO t_role_privelege SELECT * FROM ${SAUVE}; DROP TABLE ${SAUVE};`);
const COND = `lg_ROLE_ID IN (SELECT lg_ROLE_ID FROM t_role_user WHERE lg_USER_ID = '${MOI}') AND lg_PRIVILEGE_ID IN (SELECT lg_PRIVELEGE_ID FROM t_privilege WHERE str_NAME IN (${DROITS}))`;
const retirerDroits = () => exec(`CREATE TABLE ${SAUVE} AS SELECT * FROM t_role_privelege WHERE ${COND}; DELETE FROM t_role_privelege WHERE ${COND};`);
const droits = () => q('SELECT CONCAT(COUNT(*), \':\', SUM(CRC32(CONCAT(lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID)))) FROM t_role_privelege');

/* BL d'essai, jamais entre en stock */
const M = 'ZZE2EDF' + String(Date.now()).slice(-6), BL = M + 'B', OR = M + 'O';
const [PROD, GRO] = lignes("SELECT f.lg_FAMILLE_ID, f.lg_GROSSISTE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.str_STATUT = 'enable' AND f.int_PAF > 0 AND f.lg_GROSSISTE_ID IS NOT NULL ORDER BY 1 LIMIT 1")[0];
const retirerBl = () => exec(`DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID LIKE 'ZZE2EDF%'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE 'ZZE2EDF%'; DELETE FROM t_order WHERE lg_ORDER_ID LIKE 'ZZE2EDF%';`);
const creerBl = () => exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import) VALUES ('${OR}', '${M}', 1, '${GRO}', '${MOI}', 'is_Process', NOW(), NOW(), 0, 0, 0);
  INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID) VALUES ('${BL}', '${M}', NOW(), 1000, 0, 1000, '${OR}', 'enable', NOW(), NOW(), '${MOI}');
  INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, lg_ZONE_GEO_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK)
  SELECT '${BL}-1', '${GRO}', lg_FAMILLE_ID, '${BL}', 2, 0, 0, int_PRICE, int_PRICE, int_PAF, int_PAF, lg_ZONE_GEO_ID, 'enable', NOW(), NOW(), 0, 0, 0 FROM t_famille WHERE lg_FAMILLE_ID = '${PROD}';`);
const etatBl = () => q(`SELECT CONCAT_WS('|', b.str_STATUT, d.str_STATUT, d.int_QTE_RECUE, (SELECT COUNT(*) FROM HMvtProduit h WHERE h.pkey = d.lg_BON_LIVRAISON_DETAIL), (SELECT SUM(int_NUMBER_AVAILABLE) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${PROD}')) FROM t_bon_livraison b JOIN t_bon_livraison_detail d USING (lg_BON_LIVRAISON_ID) WHERE b.lg_BON_LIVRAISON_ID = '${BL}'`);

const menu = async (p, x) => { await p.evaluate((n) => testextjs.app.getController('App').onLoadNewComponent(n, n, ''), x); await p.waitForFunction((n) => Ext.ComponentQuery.query(n).some((c) => c.isVisible(true)), x, { timeout: 60000 }); };
/* bouton affiche ? la reponse du droit est attendue, puis lue a l'ecran (taille reelle) */
const bouton = async (p, x, sel, onglet) => {
  const rep = p.waitForResponse((r) => /generation\/autorisation/.test(r.url()), { timeout: 15000 }).catch(() => null);
  await menu(p, x); await rep;
  if (onglet) { await p.evaluate(([n, o]) => { const v = Ext.ComponentQuery.query(n)[0]; v.setActiveTab(v.down(o)); }, [x, onglet]); }
  await p.waitForTimeout(700);
  return p.evaluate(([n, s]) => { const c = Ext.ComponentQuery.query(n + ' ' + s)[0]; if (!c || !c.isVisible(true)) { return false; } const r = c.getEl().dom.getBoundingClientRect(); return r.width > 10 && r.height > 10; }, [x, sel]);
};
const ECRANS = [['Factures', 'facturemanager', 'button[iconCls=addicon]'], ['Factures provisoires', 'factureprovisoire', '#newBtn'], ['Carnet dépôt', 'reglementdepot', '#btnCreerFactureDepot', '#facturesPanel']];
const poster = (p, u, corps, json) => p.evaluate(async ([a, c, j]) => { const r = await fetch(a, { method: 'POST', headers: { 'Content-Type': j ? 'application/json' : 'application/x-www-form-urlencoded' }, body: j ? JSON.stringify(c) : new URLSearchParams(c).toString() }); return { s: r.status, t: await r.text() }; }, [u, corps, !!json]);

/* ligne d'une facture : cellule survolee a la souris, texte de l'info-bulle affichee */
const COLONNE = q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_facture' AND COLUMN_NAME = 'genere_par'") === '1';
const COLS = ['str_CODE_FACTURE', 'str_CUSTOMER_NAME', 'str_PERIODE', 'int_NB_DOSSIER', 'MONTANTBRUT', 'dbl_MONTANT_CMDE', 'dbl_MONTANT_PAYE', 'dbl_MONTANT_RESTANT', 'dt_CREATED'];
async function chercherFacture(p, code) {
  await menu(p, 'facturemanager'); await prete(p, 'facturemanager'); await p.waitForTimeout(500);
  await vues.cliquer(p, '#rechecherFacture'); await p.waitForTimeout(300); await p.keyboard.press('Control+A'); await p.keyboard.type(code, { delay: 20 });
  const rep = p.waitForResponse((r) => /facture-tiers-payant\/list/.test(r.url()) && r.url().includes(encodeURIComponent(code)), { timeout: 30000 });
  await p.keyboard.press('Enter'); await rep; await prete(p, 'facturemanager'); await p.waitForTimeout(400);
}
async function survoler(p, id, col) {
  const s = await p.evaluate(([f, c]) => {
    const g = Ext.ComponentQuery.query('facturemanager')[0], i = g.getStore().findExact('lg_FACTURE_ID', f), k = g.query('gridcolumn').find((x) => x.dataIndex === c && x.isVisible());
    if (i < 0 || !k) { return null; }
    const td = g.getView().getNode(i).querySelector('.x-grid-cell-' + k.getId()); td.id = td.id || Ext.id(); td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const t = td.querySelector('.x-grid-cell-inner'); let e = t; while (e.firstElementChild) { e = e.firstElementChild; }
    return { id: td.id, texte: t.textContent.trim(), poids: Number(getComputedStyle(e).fontWeight) || getComputedStyle(e).fontWeight };
  }, [id, col]);
  if (!s) { return { texte: null, bulle: '' }; }
  await p.mouse.move(5, 5); await p.waitForTimeout(250);
  await p.evaluate(() => Ext.tip.QuickTipManager.getQuickTip().hide());
  await p.hover('#' + s.id);
  await p.waitForFunction(() => { const t = Ext.tip.QuickTipManager.getQuickTip(); return t.isVisible() && t.getEl().dom.innerText.trim(); }, null, { timeout: 4000 }).catch(() => {});
  s.bulle = await p.evaluate(() => { const t = Ext.tip.QuickTipManager.getQuickTip(); return t.isVisible() ? t.getEl().dom.innerText.replace(/ /g, ' ').trim() : ''; });
  return s;
}
const nb = (t) => Number(String(t).replace(/[^\d-]/g, ''));

(async () => {
  remettreDroits(); retirerBl();
  const avant = empreinte(), droitsAvant = droits();
  ok('Jeu d\'essai : organisme, groupe, produit', !!(JB && TPB && JG && GRP && PROD && NOM), [JB, JG].join(' / '));
  creerBl(); const blAvant = etatBl();
  const depotAvant = q(`SELECT IFNULL(is_depot + 0, 'NULL') FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = '${TPB}'`);
  const remettreDepot = () => exec(`UPDATE t_tiers_payant SET is_depot = ${depotAvant} WHERE lg_TIERS_PAYANT_ID = '${TPB}'`);
  await jouer(async (p) => {
    const E = ecran(p), nav = p.context().browser();
    /* controle d'une facture : base, survols, gras */
    const verifier = async (n, id) => {
      const [code, nbb, net, brut, jour, heure, auteur] = lignes(`SELECT str_CODE_FACTURE, int_NB_DOSSIER, ROUND(dbl_MONTANT_CMDE), ROUND(dbl_MONTANT_Brut), DATE_FORMAT(dt_CREATED, '%d/%m/%Y'), DATE_FORMAT(dt_CREATED, '%H:%i:%s'), ${COLONNE ? "IFNULL(genere_par, '')" : "'colonne absente'"} FROM t_facture WHERE lg_FACTURE_ID = '${id}'`)[0];
      ok(`${n} : auteur enregistré sur la facture`, auteur === MOI, auteur === MOI ? '' : COLONNE ? 'autre ou vide' : auteur);
      await chercherFacture(p, code);
      const r = {}; for (const c of COLS) { r[c] = await survoler(p, id, c); }
      const attendu = `Générée par ${NOM} le ${jour} à ${heure}`, manque = COLS.filter((c) => !r[c].bulle.includes(attendu));
      ok(`${n} : les ${COLS.length} survols donnent l'utilisateur, la date et l'heure de la base`, !manque.length, manque.join(', '));
      ok(`${n} : l'information d'avant reste en tête du survol`, r.str_CODE_FACTURE.bulle.startsWith('Numéro : ' + code) && r.int_NB_DOSSIER.bulle.startsWith('Bons : ' + nbb) && r.dbl_MONTANT_CMDE.bulle.startsWith('Montant net : ') && nb(r.dbl_MONTANT_CMDE.bulle.split('\n')[0].split(':')[1]) === Number(net));
      ok(`${n} : nombre de bons et montant net en gras, égaux à la base`, r.int_NB_DOSSIER.poids >= 700 && r.dbl_MONTANT_CMDE.poids >= 700 && nb(r.int_NB_DOSSIER.texte) === Number(nbb) && nb(r.dbl_MONTANT_CMDE.texte) === Number(net) && nb(r.MONTANTBRUT.texte) === Number(brut), [r.int_NB_DOSSIER.poids, r.dbl_MONTANT_CMDE.poids, r.int_NB_DOSSIER.texte + '/' + nbb, r.dbl_MONTANT_CMDE.texte + '/' + net].join(' '));
    };
    /* une section en echec rend ses factures et ferme sa fenetre avant la suivante */
    const cas = async (n, f) => { await section(n, f); await E.fermer(); if (nouvelles().length) { await E.retirer(); } };
    const rendre = async (n) => { await E.retirer(); await E.fermer(); ok(`${n} : facture d'essai retirée, bilan identique`, empreinte() === avant); };

    await section('A. Avec le droit', async () => {
      for (const [n, x, s, o] of ECRANS) { ok(`A. ${n} : bouton « Créer » affiché avec le droit`, await bouton(p, x, s, o)); }
    });
    await cas('A1. Sélection massive, un organisme', async () => {
      await E.ouvrir(); await E.mode('Sélection massive'); await E.periode(JB); await E.lister(T); await E.chercher(T, '#rechAssietteMassive', nomTpb); await E.cocher(T, TPB); await E.generer();
      const f = nouvelles(); ok('A1. Une facture créée', f.length === 1, f.length); await E.fermer(); await verifier('A1. Massive', f[0][0]);
      /* une facture d'avant, dont personne n'a garde l'auteur */
      if (COLONNE) exec(`UPDATE t_facture SET genere_par = NULL WHERE lg_FACTURE_ID = '${f[0][0]}'`);
      const [code, quand] = lignes(`SELECT str_CODE_FACTURE, DATE_FORMAT(dt_CREATED, '%d/%m/%Y|%H:%i:%s') FROM t_facture WHERE lg_FACTURE_ID = '${f[0][0]}'`)[0];
      await chercherFacture(p, code); const s = await survoler(p, f[0][0], 'dbl_MONTANT_CMDE');
      ok('A1. Auteur inconnu : date et heure données, et l\'absence est dite', s.bulle.includes(`Générée le ${quand.replace('|', ' à ')} (utilisateur non enregistré`), s.bulle.split('\n')[1]);
      await rendre('A1');
    });
    await cas('A2. Sélection de bons', async () => {
      await E.ouvrir(); await E.periode(JB); await E.mode('Par Sélection de bons');
      await vues.cliquer(p, '#cmb_fact_TIERS_PAYANT'); await p.waitForTimeout(300); await p.keyboard.press('Control+A'); await p.keyboard.type(nomTpb, { delay: 15 }); await p.waitForTimeout(1500);
      const n = await p.evaluate((id) => Ext.getCmp('cmb_fact_TIERS_PAYANT').getStore().findExact('lg_TIERS_PAYANT_ID', id), TPB);
      await p.locator('#' + await p.evaluate(() => Ext.getCmp('cmb_fact_TIERS_PAYANT').getPicker().getId()) + ' .x-boundlist-item').nth(n).click(); await prete(p, B);
      const l = await E.lister(B); await E.cocher(B, l.l[0][0]); await E.cocher(B, l.l[1][0]); await E.generer();
      const f = nouvelles(); ok('A2. Une facture de deux bons', f.length === 1 && f[0][3] === '2', JSON.stringify(f.map((x) => x[3]))); await E.fermer(); await verifier('A2. Bons', f[0][0]); await rendre('A2');
    });
    await cas('A3. Groupe', async () => {
      await E.ouvrir(); await E.periode(JG); await E.mode('Par groupes');
      await vues.cliquer(p, '#cmb_fact_GROUPECOMPAGNIES'); await p.waitForTimeout(300); await p.keyboard.press('Control+A'); await p.keyboard.type(nomGroupe, { delay: 15 }); await p.waitForTimeout(1500);
      const n = await p.evaluate((g) => Ext.getCmp('cmb_fact_GROUPECOMPAGNIES').getStore().findBy((r) => String(r.get('lg_GROUPE_ID')) === g), GRP);
      await p.locator('#' + await p.evaluate(() => Ext.getCmp('cmb_fact_GROUPECOMPAGNIES').getPicker().getId()) + ' .x-boundlist-item').nth(n).click(); await prete(p, GR);
      const l = await E.lister(GR); await E.cocher(GR, l.l[0][0]); await E.generer();
      const f = nouvelles(); ok('A3. Une facture de groupe créée', f.length === 1, f.length); await E.fermer(); await verifier('A3. Groupe', f[0][0]); await rendre('A3');
    });
    await cas('A4. Carnet dépôt', async () => {
      exec(`UPDATE t_tiers_payant SET is_depot = 1 WHERE lg_TIERS_PAYANT_ID = '${TPB}'`);
      try {
        const r = await poster(p, '../api/v1/facturation/carnet-depot/generer', { mode: 'TP', tpid: TPB, dtStart: JB, dtEnd: JB, datas: [] }, true);
        const f = nouvelles(); ok('A4. Une facture de carnet dépôt créée', r.s === 200 && f.length === 1, r.s + ' / ' + f.length);
        await verifier('A4. Carnet dépôt', f[0][0]);
      } finally { await E.retirer(); remettreDepot(); }
      ok('A4 : facture d\'essai retirée, bilan identique', empreinte() === avant);
    });
    await section('C1. Entrée en stock avec le droit', async () => { ok('C1. Bouton « ENTREE EN STOCK » affiché avec le droit', await boutonEntree(p)); });
    await section('D. Gestion des rôles', async () => {
      const role = q(`SELECT lg_ROLE_ID FROM t_role_user WHERE lg_USER_ID = '${MOI}' LIMIT 1`);
      const l = await p.evaluate(async (r) => { const u = '../api/v1/roles/privileges?lg_ROLE_ID=' + r + '&start=0&limit=50&search_value='; const lire = async (t) => { const x = await fetch(u + encodeURIComponent(t)); return x.ok ? (await x.text()) : String(x.status); }; return [await lire('génération de facture'), await lire('entrée en stock')]; }, role);
      ok('D. « Autorisation génération de facture » dans les droits du rôle, coché', /Autorisation génération de facture/.test(l[0]) && /"is_select":"true"/.test(l[0]), l[0].slice(0, 120));
      ok('D. « Autorisation entrée en stock » dans les droits du rôle, coché', /Autorisation entrée en stock/.test(l[1]) && /"is_select":"true"/.test(l[1]), l[1].slice(0, 120));
    });

    await section('B. Sans les droits', async () => {
      retirerDroits();
      const p2 = await (await nav.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
      try {
        await vues.connexion(p2, L, 'e2etest');
        for (const [n, x, s, o] of ECRANS) { ok(`B. ${n} : aucun bouton « Créer » sans le droit`, !await bouton(p2, x, s, o)); }
        const org = { mode: 'create facture tiers', MODE_SELECTION: 'SELECTED', dt_debut: JB, dt_fin: JB, uncheckedList: '[]', recordsToSend: JSON.stringify([TPB]) };
        const grp = { MODE_SELECTION: '0', lg_GROUPE_ID: GRP, dt_start: JG, dt_end: JG, unselectedrecords: '[]', listProductSelected: '[]' };
        const bon = { MODE_SELECTION: '0', lg_TIERS_PAYANT_ID: TPB, dt_start: JB, dt_end: JB, unselectedrecords: '[]', listProductSelected: '[]' };
        const carnet = { mode: 'TP', tpid: TPB, dtStart: JB, dtEnd: JB, datas: [] };
        const routes = [['organismes', '../api/v1/facture-tiers-payant/transaction', org], ['groupe', '../api/v1/groupe-tierspayant/facturation-groupe', grp], ['bons', '../api/v1/groupe-tierspayant/facturation-bons', bon],
          ['carnet dépôt', '../api/v1/facturation/carnet-depot/generer', carnet, true], ['provisoire', '../api/v1/facturation/summary/generer', carnet, true]];
        for (const [n, u, c, j] of routes) { const r = await poster(p2, u, c, j); ok(`B. Route ${n} : 403, motif lisible`, r.s === 403 && /Droit manquant : Autorisation génération de facture/.test(r.t), r.s + ' ' + r.t.slice(0, 100)); }
        const pages = [['organismes', '../webservices/sm_user/facturation/ws_transaction.jsp', org], ['groupe', '../webservices/configmanagement/groupe/ws_facturation.jsp', grp], ['bons', '../webservices/configmanagement/groupe/ws_selectedBons.jsp', bon]];
        for (const [n, u, c] of pages) { const r = await poster(p2, u, c); ok(`B. Ancienne page ${n} : 403`, r.s === 403, r.s); }
        ok('B. Aucune facture créée, bilan identique', empreinte() === avant);
        ok('C2. Aucun bouton « ENTREE EN STOCK » sans le droit', !await boutonEntree(p2));
        const v = await p2.evaluate(async (id) => { const r = await fetch('../api/v1/commande/validerbl/' + id + '?avoirs=differe', { method: 'PUT', headers: { 'Content-Type': 'application/json' } }); return r.status + ' ' + await r.text(); }, BL);
        ok('C2. Route d\'entrée en stock refusée, BL et stock intacts', /privilège requis/.test(v) && etatBl() === blAvant, v.slice(0, 160));
        const a = await poster(p2, '../webservices/commandemanagement/bonlivraison/ws_transaction.jsp', { mode: 'closureBonLivraison', lg_BON_LIVRAISON_ID: BL });
        /* cette page ne compile plus (bibliotheque disparue) : elle ne doit jamais redevenir un passage */
        ok('C2. Ancienne page d\'entrée en stock : inutilisable, BL et stock intacts', a.s >= 400 && etatBl() === blAvant, a.s + ' ' + etatBl());
      } finally {
        if (nouvelles().length) { await E.retirer(); }
        remettreDroits(); await p2.context().close();
      }
    });
  }, () => { remettreDroits(); remettreDepot(); retirerBl(); nettoyer(); });
  ok('Bilan : factures, bons, encours identiques', empreinte() === avant);
  ok('Bilan : droits identiques', droits() === droitsAvant, droitsAvant + ' / ' + droits());
  ok('Bilan : BL d\'essai retiré', q(`SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'`) === '0');
  finir();
})();

/* menu « Gestion des entrées », icone « Detail livraison » du BL d'essai, puis bouton d'entree en stock a l'ecran */
async function boutonEntree(p) {
  await menu(p, 'bonlivraisonmanager');
  await p.waitForFunction((id) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && !g.getStore().isLoading() && g.getStore().findExact('lg_BON_LIVRAISON_ID', id) >= 0; }, BL, { timeout: 60000 });
  await p.waitForTimeout(600);
  const s = await p.evaluate((id) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], n = g.getView().getNode(g.getStore().findExact('lg_BON_LIVRAISON_ID', id)); const i = n.querySelector('[data-qtip="Detail livraison"]'); i.id = i.id || Ext.id(); return '#' + i.id; }, BL);
  const rep = p.waitForResponse((r) => /commande\/entree-stock\/autorisation/.test(r.url()), { timeout: 20000 }).catch(() => null);
  await p.click(s, { timeout: 10000 }); if (!await rep) { throw new Error('droit d\'entrée en stock non demandé'); } await p.waitForTimeout(1200);
  return p.evaluate(() => { const b = Ext.getCmp('btn_enterstock'); if (!b || !b.isVisible(true)) { return false; } const r = b.getEl().dom.getBoundingClientRect(); return r.width > 10 && r.height > 10; });
}
