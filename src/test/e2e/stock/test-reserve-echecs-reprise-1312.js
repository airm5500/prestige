/* RETOURS DU 13/12 (ferke) : « consulter les échecs d'une MAJ rapide, pouvoir les traiter et les réintégrer ».
 * Avant : à la sortie d'une MAJ (Terminer, Abandonner), les lignes refusées à la validation étaient supprimées ; on ne
 * savait plus quels articles avaient eu un souci (3 fiches R refusées à ferke : principal désactivé).
 * Attendu :
 *  1. mise en place R1, R2 ; validation : R1 ajoutée, R2 refusée (principal désactivé) ; le refus est daté en base ;
 *  2. « Abandonner » : la mise en place est gardée (terminée), R2 reste en ÉCHEC avec sa raison ; la liste des MAJ
 *     l'affiche (« 2 (1 traité) · 1 échec ») ; filtre État « Avec échecs » : seulement des MAJ qui ont des échecs ;
 *  3. « Reprendre les échecs (1) » (question dans le bouton, rien ne bouge au 1er clic) : nouvelle mise en place
 *     ouverte avec R2 seule (stock actuel), l'ancienne ligne passe à « Échec repris » et dit dans quelle MAJ ; aucun
 *     stock ni mouvement ne bouge ;
 *  4. dans la nouvelle : « Réactiver le principal » puis « Valider » : R2 ajoutée ; l'ancienne MAJ n'a plus d'échec à
 *     reprendre (bouton grisé, absente du filtre « Avec échecs ») ; l'ancienne mise en place, filtre « Échecs » : R2
 *     « Échec repris » ;
 *  5. MAJ habituelle fermée avec un échec (P3, stock inchangé depuis) : « Reprendre les échecs » ouvre la saisie d'une
 *     nouvelle MAJ avec P3 et ses saisies gardées ; l'ancienne ligne passe à « Échec repris » ;
 *  5b. contre-vérification Codex : la nouvelle MAJ abandonnée sans rien valider (« Annuler » de la saisie) garde la
 *     ligne en échec, toujours reprenable, et le lien de l'ancienne ligne désigne une MAJ qui existe ;
 *  2b. contre-vérification Codex : « Créer un inventaire » depuis la mise en place fermée ne prend que les produits
 *     traités (P1), pas le principal présumé d'une fiche en échec (P2) ;
 *  7. contre-vérification Codex 7 : fiche R en échec puis supprimée, autre fiche R de même CIP : la reprise ne la
 *     remplace pas par l'autre fiche (refus, aucune MAJ créée, l'échec reste reprenable) ;
 *  6. ergonomie à 1280 × 600, 1366 × 768 et 1920 × 1080 : « Reprendre les échecs » visible et cliquable dans la liste.
 * Le test retire tout ce qu'il a créé (produits ZZAUDIT-ECH-*, MAJ, mouvements, journal).
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const privilegeEssai = require('../support/privilege-essai');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ok, q, exec } = C;

const EMPL = '1';
const IDP = (k) => 'ZZAUDIT-ECH-P' + k;
const IDR = (k) => 'ZZAUDIT-ECH-R' + k;
const TOUS = [IDP(1), IDP(2), IDP(3), IDR(1), IDR(2), IDR(3), IDR(4)];
const IDS = TOUS.map((x) => "'" + x + "'").join(',');
const LOGIN = ENV_E2E.LOGIN;
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + LOGIN + "'");
const droitMaj = privilegeEssai(q, exec, LOGIN, 'P_RESERVE_MAJ_RAPIDE');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const MARQUE_INV = 'ZZE2E-ECH';

function retirer() {
  exec(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID IN (SELECT lg_INVENTAIRE_ID FROM t_inventaire WHERE str_DESCRIPTION LIKE '${MARQUE_INV}%');`
    + ` DELETE FROM t_inventaire WHERE str_DESCRIPTION LIKE '${MARQUE_INV}%';`
    + ` DELETE FROM maj_rapide_reserve WHERE id IN (SELECT maj_id FROM maj_rapide_reserve_ligne WHERE lg_FAMILLE_ID IN (${IDS}) OR lg_FAMILLE_SOURCE_ID IN (${IDS}));`
    + ` DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` CREATE TEMPORARY TABLE tmp_aj SELECT DISTINCT lg_AJUSTEMENT_ID FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_ajustement WHERE lg_AJUSTEMENT_ID IN (SELECT lg_AJUSTEMENT_ID FROM tmp_aj)`
    + `   AND NOT EXISTS (SELECT 1 FROM t_ajustement_detail d WHERE d.lg_AJUSTEMENT_ID = t_ajustement.lg_AJUSTEMENT_ID); DROP TEMPORARY TABLE tmp_aj;`
    + ` DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${IDS}) OR str_DESCRIPTION LIKE '%ZZAUDIT ECH%';`
    + ` DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS});`);
}
function creer(modele, id, cip, nom, rayon, reserve, actif) {
  exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modele}';`
    + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${id}', int_CIP = '${cip}', int_EAN13 = NULL, str_NAME = '${nom}', str_DESCRIPTION = '${nom}',`
    + ` bool_RESERVE = ${reserve === null ? 0 : 1}, lg_FAMILLE_PARENT_ID = '${id}', str_STATUT = '${actif ? 'enable' : 'disable'}', int_PAF = 100, int_PRICE = 1000;`
    + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
    + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modele}' AND lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1;`
    + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${id}-S', lg_FAMILLE_ID = '${id}', int_NUMBER = ${rayon}, int_NUMBER_AVAILABLE = ${rayon}, str_STATUT = '${actif ? 'enable' : 'disable'}';`
    + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`
    + ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
    + ` VALUES ('${id}-Y', '${id}', '1', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${rayon})`
    + (reserve === null ? '' : `, ('${id}-R', '${id}', '2', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${reserve})`) + ';');
}
const etat = (id) => q(`SELECT CONCAT_WS('|', s.int_NUMBER_AVAILABLE, IFNULL((SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID`
  + ` AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '${EMPL}'), '-'), f.str_STATUT) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID`
  + ` AND s.lg_EMPLACEMENT_ID = '${EMPL}' WHERE f.lg_FAMILLE_ID = '${id}'`);
const traces = () => q(`SELECT CONCAT((SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS})), '|',`
  + ` (SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${IDS})), '|', (SELECT COUNT(*) FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN (${IDS})))`);

(async () => {
  retirer();
  droitMaj.remettre(); droitMaj.reprendre(); droitMaj.accorder();
  const modele = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 1");
  creer(modele, IDP(1), '9696961', 'ZZAUDIT ECH UN 250MG CPR', 6, 2, true);
  creer(modele, IDP(2), '9696962', 'ZZAUDIT ECH DEUX SP FL', 7, 1, false);
  creer(modele, IDP(3), '9696963', 'ZZAUDIT ECH TROIS GEL', 9, 3, true);
  creer(modele, IDR(1), 'R9696961', 'RV ZZAUDIT ECH UN 250MG CPR', 4, null, true);
  creer(modele, IDR(2), 'R9696962', 'RV ZZAUDIT ECH DEUX SP FL', 6, null, true);
  /* MAJ habituelle fermee avec un echec (P3 : rayon 9 -> 7, reserve 3 -> 5 refuse ; stock inchange depuis) */
  exec(`INSERT INTO maj_rapide_reserve (lg_EMPLACEMENT_ID, lg_USER_ID, statut, dt_CREATED, dt_UPDATED, dt_VALIDATION) VALUES ('${EMPL}', '${USER}', 'VALIDEE', NOW(), NOW(), NOW());`
    + ` INSERT INTO maj_rapide_reserve_ligne (maj_id, lg_FAMILLE_ID, int_RAYON_VU, int_RESERVE_VU, int_RAYON, int_RESERVE, str_COMMENTAIRE, str_ETAT, dt_ECHEC, statut, dt_CREATED, dt_UPDATED)`
    + ` VALUES (LAST_INSERT_ID(), '${IDP(3)}', 9, 3, 7, 5, 'ZZAUDIT essai', 'Refus de test', NOW(), 'ECHEC', NOW(), NOW());`);
  const majP3 = q(`SELECT maj_id FROM maj_rapide_reserve_ligne WHERE lg_FAMILLE_ID = '${IDP(3)}'`);
  /* mise en place fermee : R3 en echec, R3 supprimee depuis ; R4 porte le meme CIP */
  creer(modele, IDR(3), 'R9696964', 'RV ZZAUDIT ECH QUATRE', 2, null, true);
  creer(modele, IDR(4), 'R9696964', 'RV ZZAUDIT ECH QUATRE BIS', 5, null, true);
  exec(`UPDATE t_famille SET str_STATUT = 'delete' WHERE lg_FAMILLE_ID = '${IDR(3)}';`
    + ` INSERT INTO maj_rapide_reserve (lg_EMPLACEMENT_ID, lg_USER_ID, statut, str_TYPE, dt_CREATED, dt_UPDATED, dt_VALIDATION) VALUES ('${EMPL}', '${USER}', 'VALIDEE', 'MISE_EN_PLACE', NOW(), NOW(), NOW());`
    + ` INSERT INTO maj_rapide_reserve_ligne (maj_id, lg_FAMILLE_ID, lg_FAMILLE_SOURCE_ID, int_SOURCE_VU, int_RAYON_VU, int_RESERVE_VU, str_FIABILITE, str_ETAT, dt_ECHEC, statut, dt_CREATED, dt_UPDATED)`
    + ` VALUES (LAST_INSERT_ID(), '${IDR(3)}', '${IDR(3)}', 2, 0, 0, 'SANS_PRINCIPAL', 'Refus de test', NOW(), 'ECHEC', NOW(), NOW());`);
  const mepR3 = q(`SELECT maj_id FROM maj_rapide_reserve_ligne WHERE lg_FAMILLE_SOURCE_ID = '${IDR(3)}'`);
  const avant = Object.fromEntries(TOUS.map((id) => [id, etat(id)]));
  const autresRayon = q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER_AVAILABLE)) FROM t_famille_stock WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'echecs-reprise-'));
  const fichier = path.join(dossier, 'reserve.csv');
  fs.writeFileSync(fichier, '﻿ID;CIP;Désignation;Stock rayon\r\n' + `${IDR(1)};R9696961;RV ZZAUDIT ECH UN 250MG CPR;4\r\n${IDR(2)};R9696962;RV ZZAUDIT ECH DEUX SP FL;6\r\n`, 'utf8');

  const fenetres = [];
  let s = null, mep = 0, mep2 = 0;
  const O = '#reservemanagerID #ongletMajRapide';
  const M = O + ' #mpCarte';
  try {
    s = await C.connecter(LOGIN);
    const p = s.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    p.on('dialog', (d) => { fenetres.push('dialog ' + d.message()); d.dismiss().catch(() => {}); });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().findChild('id', 'reservemanager', true); }, null, { timeout: 60000 });
    const menu = await p.evaluate(() => { const r = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'reservemanager', true); return [r.parentNode.get('text'), r.get('text')]; });
    await V.ouvrirMenu(p, menu[0], menu[1]);
    await p.waitForFunction(() => Ext.getCmp('reservemanagerID'), null, { timeout: 30000 });
    await pause(1500);
    await p.click('#' + await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletMajRapide').tab.getId()));
    const attendreListe = async () => { await p.waitForFunction((o) => { const l = Ext.ComponentQuery.query(o + ' #mlListe')[0]; return l && l.isVisible(true) && !l.getStore().isLoading(); }, O, { timeout: 30000 }); await pause(400); };
    await attendreListe();
    const message = () => p.evaluate((m) => Ext.ComponentQuery.query(m + ' #mpMessage')[0].el.dom.innerText.trim(), M);
    const texteBouton = (sel) => p.evaluate((x) => Ext.ComponentQuery.query(x)[0].getText(), sel);
    const vueMep = () => p.evaluate((m) => Ext.ComponentQuery.query(m)[0].getView().getEl().id, M);
    const valider = async () => {
      await V.cliquer(p, M + ' #mpValider'); await pause(600); await V.cliquer(p, M + ' #mpValider');
      await p.waitForFunction((m) => /ajoutée|refusée/.test(Ext.ComponentQuery.query(m + ' #mpMessage')[0].el.dom.innerText), M, { timeout: 60000 });
      await pause(600);
    };
    const confirmerTout = async () => {
      const vue = await vueMep();
      const col = await p.evaluate((m) => Ext.ComponentQuery.query(m)[0].headerCt.getGridColumns().findIndex((c) => c.dataIndex === 'confirme'), M);
      const n = await p.evaluate((m) => Ext.ComponentQuery.query(m)[0].getStore().getCount(), M);
      for (let i = 0; i < n; i++) {
        const a = await p.evaluate(([m, i]) => { const r = Ext.ComponentQuery.query(m)[0].getStore().getAt(i); return r.get('statut') === 'A_VALIDER' && r.get('fiabilite') === 'A_CONFIRMER' && !r.get('confirme'); }, [M, i]);
        if (a) { await p.locator('#' + vue + ' .x-grid-row').nth(i).locator('td').nth(col).click(); await pause(700); }
      }
    };
    /* ligne de la liste des MAJ par numero : cellules affichees */
    const ligneListe = (id) => p.evaluate(([o, id]) => { const g = Ext.ComponentQuery.query(o + ' #mlListe')[0], r = g.getStore().findRecord('id', id, 0, false, true, true);
      if (!r) { return null; } const td = Array.from(g.getView().getNode(r).querySelectorAll('td')), cols = g.headerCt.getGridColumns(), c = {};
      cols.forEach((col, i) => { c[col.dataIndex || ('#' + i)] = td[i] ? td[i].innerText.trim() : ''; }); return c; }, [O, Number(id)]);
    const selectionner = async (id) => {
      await p.evaluate((o) => Ext.ComponentQuery.query(o + ' #mlListe')[0].getSelectionModel().deselectAll(), O);
      const vue = await p.evaluate((o) => Ext.ComponentQuery.query(o + ' #mlListe')[0].getView().getEl().id, O);
      const i = await p.evaluate(([o, id]) => Ext.ComponentQuery.query(o + ' #mlListe')[0].getStore().findExact('id', id), [O, Number(id)]);
      const col = await p.evaluate((o) => Ext.ComponentQuery.query(o + ' #mlListe')[0].headerCt.getGridColumns().findIndex((c) => c.dataIndex === 'operateur'), O);
      await p.locator('#' + vue + ' .x-grid-row').nth(i).locator('td').nth(col).click();
      await pause(400);
    };

    /* ---- 1. mise en place, R2 refusee ---- */
    const attente = p.waitForEvent('filechooser', { timeout: 30000 });
    attente.catch(() => {});
    await V.cliquer(p, O + ' #mlMiseEnPlace');
    await (await attente).setFiles(fichier);
    await p.waitForFunction((m) => { const g = Ext.ComponentQuery.query(m)[0]; return g && g.isVisible(true) && g.majId && g.donnees && g.donnees.id === g.majId; }, M, { timeout: 60000 });
    await pause(500);
    mep = await p.evaluate((m) => Ext.ComponentQuery.query(m)[0].majId, M);
    await confirmerTout();
    await valider();
    const m1 = await message();
    const r2 = q(`SELECT CONCAT_WS('|', statut, dt_ECHEC IS NOT NULL, str_ETAT) FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND lg_FAMILLE_SOURCE_ID = '${IDR(2)}'`);
    ok('1. Validation : R1 ajoutée, R2 refusée (principal désactivé), refus daté en base', /^1 fiche R ajoutée à la réserve, 1 refusée/.test(m1) && /^A_VALIDER\|1\|.*désactivé/.test(r2), m1 + ' / ' + r2);
    const apresVal = Object.fromEntries(TOUS.map((id) => [id, etat(id)]));
    const tracesVal = traces();

    /* ---- 2. abandonner : l'echec est garde ---- */
    await V.cliquer(p, M + ' #mpAbandonner'); await pause(600); await V.cliquer(p, M + ' #mpAbandonner');
    await attendreListe();
    const L2 = await ligneListe(mep);
    ok('2. « Abandonner » : mise en place gardée (terminée), R2 en ÉCHEC avec sa raison, R1 validée',
      q(`SELECT statut FROM maj_rapide_reserve WHERE id = ${mep}`) === 'VALIDEE'
      && q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_SOURCE_ID, '=', statut) ORDER BY lg_FAMILLE_SOURCE_ID) FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep}`) === `${IDR(1)}=VALIDEE,${IDR(2)}=ECHEC`
      && /désactivé/.test(q(`SELECT str_ETAT FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND lg_FAMILLE_SOURCE_ID = '${IDR(2)}'`)));
    ok('2. Liste des MAJ : « 2 (1 traité) · 1 échec »', L2 && L2.nbLignes === '2 (1 traité) · 1 échec', JSON.stringify(L2));
    ok('2. Bilan : abandonner ne bouge ni stock ni mouvement', TOUS.every((id) => etat(id) === apresVal[id]) && traces() === tracesVal, traces() + ' / ' + tracesVal);
    await V.choisir(p, O + ' #mlStatut', 'Avec échecs');
    await attendreListe();
    const filtre = await p.evaluate((o) => Ext.ComponentQuery.query(o + ' #mlListe')[0].getStore().getRange().map((r) => [r.get('id'), r.get('nbEchecs')]), O);
    ok('2. Filtre État « Avec échecs » : la mise en place et la MAJ de P3, et seulement des MAJ avec échecs', filtre.some((x) => x[0] === Number(mep)) && filtre.some((x) => x[0] === Number(majP3))
      && filtre.every((x) => x[1] > 0), JSON.stringify(filtre).slice(0, 300));

    /* ---- 2b. inventaire depuis la mise en place fermee ---- */
    await V.choisir(p, O + ' #mlStatut', 'Tous');
    await attendreListe();
    await selectionner(mep);
    await V.saisir(p, O + ' #mlInventaireMotif', MARQUE_INV + ' inventaire mise en place');
    await V.cliquer(p, O + ' #mlInventaire');
    await p.waitForFunction((o) => /Inventaire créé|refus|Échec/i.test(Ext.ComponentQuery.query(o + ' #mlMessage')[0].el.dom.innerText + Ext.ComponentQuery.query(o + ' #mlInventaire')[0].getText()), O, { timeout: 30000 }).catch(() => {});
    await pause(800);
    const inv = q(`SELECT GROUP_CONCAT(f.lg_FAMILLE_ID ORDER BY f.lg_FAMILLE_ID) FROM t_inventaire_famille f JOIN t_inventaire i ON i.lg_INVENTAIRE_ID = f.lg_INVENTAIRE_ID WHERE i.str_DESCRIPTION LIKE '${MARQUE_INV}%'`);
    ok('2b. « Créer un inventaire » de la mise en place fermée : seulement P1 (traité), pas P2 (fiche en échec)', inv === IDP(1), inv);
    await V.choisir(p, O + ' #mlStatut', 'Avec échecs');
    await attendreListe();

    /* ---- 3. reprendre ---- */
    await selectionner(mep);
    const t3 = await texteBouton(O + ' #mlReprendre');
    await V.cliquer(p, O + ' #mlReprendre');
    await pause(300);
    const q3 = await texteBouton(O + ' #mlReprendre');
    const nbMaj = q('SELECT COUNT(*) FROM maj_rapide_reserve');
    ok('3. « Reprendre les échecs (1) » : 1er clic = question dans le bouton, rien en base', t3 === 'Reprendre les échecs (1)'
      && q3 === 'Reprendre 1 échec dans une nouvelle mise en place ?' && q(`SELECT statut FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND lg_FAMILLE_SOURCE_ID = '${IDR(2)}'`) === 'ECHEC', t3 + ' / ' + q3);
    await pause(500);
    await V.cliquer(p, O + ' #mlReprendre');
    await p.waitForFunction(([m, ancien]) => { const g = Ext.ComponentQuery.query(m)[0]; return g && g.isVisible(true) && g.majId && g.majId !== ancien && g.donnees && g.donnees.id === g.majId; }, [M, Number(mep)], { timeout: 60000 });
    await pause(600);
    mep2 = await p.evaluate((m) => Ext.ComponentQuery.query(m)[0].majId, M);
    const lignes2 = await p.evaluate((m) => Ext.ComponentQuery.query(m)[0].getStore().getRange().map((r) => [r.get('sourceId'), r.get('sourceVu'), r.get('principalId')]), M);
    ok('3. Second clic : nouvelle mise en place ouverte, R2 seule, stock actuel 6, principal retrouvé', Number(mep2) > Number(mep) && lignes2.length === 1
      && lignes2[0][0] === IDR(2) && lignes2[0][1] === 6 && lignes2[0][2] === IDP(2), JSON.stringify(lignes2));
    ok('3. Ancienne ligne : « Échec repris », dit dans quelle MAJ ; une seule MAJ créée', q(`SELECT CONCAT(statut, '|', str_ETAT) FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND lg_FAMILLE_SOURCE_ID = '${IDR(2)}'`).startsWith('REPRISE|')
      && q(`SELECT str_ETAT FROM maj_rapide_reserve_ligne WHERE maj_id = ${mep} AND lg_FAMILLE_SOURCE_ID = '${IDR(2)}'`).endsWith('Repris dans la MAJ n° ' + mep2)
      && q('SELECT COUNT(*) FROM maj_rapide_reserve') === String(Number(nbMaj) + 1));
    ok('3. Bilan : la reprise ne bouge ni stock ni mouvement', TOUS.every((id) => etat(id) === apresVal[id]) && traces() === tracesVal);

    /* ---- 4. traiter dans la nouvelle ---- */
    const vue = await vueMep();
    await p.locator('#' + vue + ' .mp-reactiver').first().click(); await pause(500);
    await p.locator('#' + vue + ' .mp-reactiver').first().click();
    await p.waitForFunction((m) => /réactivé/.test(Ext.ComponentQuery.query(m + ' #mpMessage')[0].el.dom.innerText), M, { timeout: 30000 }).catch(() => {});
    await pause(600);
    await confirmerTout();
    await valider();
    ok('4. Réactiver puis Valider : R2 ajoutée (réserve P2 1 + 6 = 7, R2 à 0)', /^1 fiche R ajoutée/.test(await message()) && etat(IDP(2)) === '7|7|enable' && etat(IDR(2)).startsWith('0|'), await message() + ' / ' + etat(IDP(2)));
    await V.cliquer(p, M + ' #mpTerminer'); await pause(600); await V.cliquer(p, M + ' #mpTerminer');
    await pause(1500);
    ok('4. « Terminer » : la nouvelle mise en place est terminée, sans échec', q(`SELECT CONCAT(statut, '|', (SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE maj_id = ${Number(mep2) || 0} AND statut = 'ECHEC')) FROM maj_rapide_reserve WHERE id = ${Number(mep2) || 0}`) === 'VALIDEE|0');
    await V.cliquer(p, M + ' #mpRetour');
    await attendreListe();
    await V.choisir(p, O + ' #mlStatut', 'Tous');
    await attendreListe();
    await selectionner(mep);
    const L4 = await ligneListe(mep);
    const b4 = await p.evaluate((o) => { const b = Ext.ComponentQuery.query(o + ' #mlReprendre')[0]; return b.isDisabled() + '|' + b.getText(); }, O);
    ok('4. Ancienne MAJ : plus d\'échec à reprendre (« 2 (1 traité) », bouton grisé)', L4 && L4.nbLignes === '2 (1 traité)' && b4 === 'true|Reprendre les échecs', JSON.stringify(L4) + ' / ' + b4);
    await V.choisir(p, O + ' #mlStatut', 'Avec échecs');
    await attendreListe();
    ok('4. Filtre « Avec échecs » : l\'ancienne mise en place n\'y est plus', !(await p.evaluate(([o, id]) => Ext.ComponentQuery.query(o + ' #mlListe')[0].getStore().findExact('id', id) >= 0, [O, Number(mep)])));
    await V.choisir(p, O + ' #mlStatut', 'Tous');
    await attendreListe();
    await selectionner(mep);
    await V.cliquer(p, O + ' #mlConsulter');
    await p.waitForFunction(([m, id]) => { const g = Ext.ComponentQuery.query(m)[0]; return g && g.isVisible(true) && g.majId === id && g.donnees && g.donnees.id === id; }, [M, Number(mep)], { timeout: 30000 });
    await pause(500);
    await V.choisir(p, M + ' #mpFiltre', 'Échecs');
    await pause(400);
    const ech = await p.evaluate((m) => { const g = Ext.ComponentQuery.query(m)[0], cols = g.headerCt.getGridColumns(), i = cols.findIndex((c) => c.dataIndex === 'statut');
      return g.getStore().getRange().map((r) => [r.get('sourceId'), g.getView().getNode(r).querySelectorAll('td')[i].innerText.trim()]); }, M);
    ok('4. Ancienne mise en place, filtre « Échecs » : R2 « Échec repris » avec la raison et la MAJ de reprise', ech.length === 1 && ech[0][0] === IDR(2)
      && /^Échec repris/.test(ech[0][1]) && ech[0][1].includes('Repris dans la MAJ n° ' + mep2), JSON.stringify(ech));
    await V.cliquer(p, M + ' #mpRetour');
    await attendreListe();

    /* ---- 5. MAJ habituelle ---- */
    await selectionner(majP3);
    await V.cliquer(p, O + ' #mlReprendre'); await pause(600);
    const q5 = await texteBouton(O + ' #mlReprendre');
    await V.cliquer(p, O + ' #mlReprendre');
    await p.waitForFunction((o) => Ext.ComponentQuery.query(o)[0].getLayout().getActiveItem().itemId === 'mrPanier', O, { timeout: 30000 });
    await pause(800);
    const maj5 = q(`SELECT MAX(id) FROM maj_rapide_reserve WHERE lg_USER_ID = '${USER}' AND statut = 'EN_COURS'`);
    const l5 = q(`SELECT CONCAT_WS('|', int_RAYON_VU, int_RESERVE_VU, int_RAYON, int_RESERVE, str_COMMENTAIRE, statut) FROM maj_rapide_reserve_ligne WHERE maj_id = ${Number(maj5) || 0} AND lg_FAMILLE_ID = '${IDP(3)}'`);
    const ecran5 = await p.evaluate((o) => { const g = Ext.ComponentQuery.query(o + ' #mrPanier')[0]; return g.getStore().getRange().map((r) => r.get('lg_FAMILLE_ID') || r.get('id')); }, O);
    ok('5. MAJ habituelle : « Reprendre 1 échec dans une nouvelle MAJ ? » puis la saisie s\'ouvre avec P3, saisies gardées (stock inchangé)',
      q5 === 'Reprendre 1 échec dans une nouvelle MAJ ?' && l5 === '9|3|7|5|ZZAUDIT essai|A_VALIDER' && ecran5.includes(IDP(3)), q5 + ' / ' + l5 + ' / ' + JSON.stringify(ecran5));
    ok('5. Ancienne ligne de P3 : « Échec repris » ; aucun stock touché', q(`SELECT statut FROM maj_rapide_reserve_ligne WHERE maj_id = ${majP3}`) === 'REPRISE' && etat(IDP(3)) === avant[IDP(3)]);
    /* ---- 5b. la nouvelle MAJ abandonnee sans rien valider ---- */
    await V.cliquer(p, O + ' #mrPanier #mrAnnuler'); await pause(600); await V.cliquer(p, O + ' #mrPanier #mrAnnuler');
    await pause(2500);
    const l5b = q(`SELECT CONCAT_WS('|', m.statut, l.statut) FROM maj_rapide_reserve m JOIN maj_rapide_reserve_ligne l ON l.maj_id = m.id WHERE m.id = ${Number(maj5) || 0} AND l.lg_FAMILLE_ID = '${IDP(3)}'`);
    const lien = q(`SELECT str_ETAT FROM maj_rapide_reserve_ligne WHERE maj_id = ${majP3}`);
    ok('5b. Nouvelle MAJ abandonnée sans validation : la ligne de P3 reste en échec, reprenable ; le lien désigne une MAJ qui existe',
      l5b === 'VALIDEE|ECHEC' && lien.endsWith('Repris dans la MAJ n° ' + maj5) && q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE id = ${Number(maj5) || 0}`) === '1', l5b + ' / ' + lien);
    await p.click('#' + await p.evaluate(() => Ext.getCmp('reservemanagerID').down('#ongletMajRapide').tab.getId()));
    await p.mouse.move(640, 450); /* l'infobulle de l'onglet se referme */
    await pause(1500);
    ok('Bilan : aucun autre produit touché', q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER_AVAILABLE)) FROM t_famille_stock WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresRayon);

    /* ---- 7. fiche R supprimee : pas de substitution ---- */
    await attendreListe();
    await selectionner(mepR3);
    const nbMaj7 = q('SELECT COUNT(*) FROM maj_rapide_reserve');
    await V.cliquer(p, O + ' #mlReprendre'); await pause(600); await V.cliquer(p, O + ' #mlReprendre');
    await pause(3000);
    const msg7 = await p.evaluate((o) => Ext.ComponentQuery.query(o + ' #mlMessage')[0].el.dom.innerText.trim(), O).catch(() => '');
    ok('7. Fiche R en échec supprimée depuis : reprise refusée, aucune MAJ créée, R4 (même CIP) jamais reprise à sa place, l\'échec reste reprenable',
      q('SELECT COUNT(*) FROM maj_rapide_reserve') === nbMaj7 && q(`SELECT COUNT(*) FROM maj_rapide_reserve_ligne WHERE lg_FAMILLE_SOURCE_ID = '${IDR(4)}'`) === '0'
      && q(`SELECT statut FROM maj_rapide_reserve_ligne WHERE maj_id = ${Number(mepR3) || 0}`) === 'ECHEC' && /aucun échec|repris/i.test(msg7), msg7 + ' / MAJ ' + nbMaj7 + ' → ' + q('SELECT COUNT(*) FROM maj_rapide_reserve'));
    if (await p.evaluate((o) => Ext.ComponentQuery.query(o)[0].getLayout().getActiveItem().itemId, O) !== 'mlListe') {
      await p.evaluate((o) => Ext.ComponentQuery.query(o)[0].afficherListe(), O);
    }

    /* ---- 6. ergonomie de la liste ---- */
    await p.evaluate((o) => { const pn = Ext.ComponentQuery.query(o)[0]; pn.afficherListe ? pn.afficherListe() : pn.getLayout().setActiveItem(0); }, O);
    await attendreListe();
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await pause(700);
      const r = await p.evaluate((o) => { const btn = (id) => { const b = Ext.ComponentQuery.query(o + ' ' + id)[0]; if (!b || !b.isVisible(true)) { return 'cache'; }
        const x = b.el.dom.getBoundingClientRect(), e = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2);
        return x.bottom <= window.innerHeight && x.top >= 0 && x.right <= window.innerWidth && b.el.dom.contains(e) ? 'ok' : 'recouvert'; };
        return { reprendre: btn('#mlReprendre'), consulter: btn('#mlConsulter'), statut: btn('#mlStatut'), nouvelle: btn('#mlNouvelle') }; }, O);
      ok(`6. ${w}×${h} : Reprendre les échecs, Consulter, État, Nouvelle MAJ visibles et non recouverts`, Object.values(r).every((v) => v === 'ok'), JSON.stringify(r));
    }
    ok('Aucune fenêtre surgissante, aucune erreur JavaScript', fenetres.length === 0 && s.erreurs.length === 0, fenetres.concat(s.erreurs).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (s) { await s.b.close().catch(() => {}); }
    retirer();
    droitMaj.reprendre(); droitMaj.remettre();
    ok('Nettoyage : produits, MAJ et traces d\'essai retirés', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})`) === '0'
      && q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE id IN (${Number(mep) || 0}, ${Number(mep2) || 0}, ${Number(majP3) || 0}, ${Number(mepR3) || 0})`) === '0');
    fs.rmSync(dossier, { recursive: true, force: true });
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
