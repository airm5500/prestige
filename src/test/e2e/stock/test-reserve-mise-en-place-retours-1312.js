/* RETOURS DU 13/12 (ferke, après la mise en place de la réserve sur ferkeinv) : MISE EN PLACE, trois ajouts.
 *  a. le prix de vente des deux produits (fiche R et principal), pour les comparer ; un prix différent est signalé ;
 *  b. un principal désactivé faisait refuser la ligne (3 refus à ferke) : « Réactiver le principal » sur la ligne
 *     (question dans le bouton), par le chemin habituel de réactivation, puis la ligne se valide ;
 *  c. « Imprimer » (PDF) et « Rapport Excel » suivent le filtre « Afficher ».
 *
 * Jeu d'essai (retiré à la fin) : 3 principaux (prix 1 500, 2 000, 900 ; le 2e désactivé) et 3 fiches RV (prix 1 500,
 * 2 000, 1 000 ; stocks 4, 6, 3), reconnues par « CIP sans le R ».
 * Parcours à la souris à 1280 × 600 :
 *  1. import ; colonnes « PV fiche R » et « PV principal » = base, ligne par ligne ; écart de prix signalé sur R3 ;
 *  2. R2 confirmée puis « Valider les lignes prêtes » : R1 et R3 ajoutées, R2 refusée (principal désactivé) ;
 *  3. « Réactiver le principal » : premier clic = question, rien en base ; second clic = principal actif en base, trace
 *     au journal ; la ligne se valide ; bilan : réserve du principal = avant + stock de R2, R2 à 0, un mouvement ;
 *  4. filtre « Validées » puis « Imprimer » : le PDF contient les lignes affichées (et elles seules) ; filtre
 *     « Toutes » : le PDF les contient toutes ; « Rapport Excel » avec le filtre : mêmes lignes, prix = base ;
 *  5. ergonomie à 1280 × 600, 1366 × 768 et 1920 × 1080 : Imprimer, Rapport Excel, Terminer visibles et cliquables.
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const ENV_E2E = require('../outils/poste');
const privilegeEssai = require('../support/privilege-essai');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ok, q, exec } = C;

const EMPL = '1';
const PR = [
  { k: 1, cip: '9797951', nom: 'ZZAUDIT MEPR UN 500MG CPR B/20', prix: 1500, actif: true, reserve: 2 },
  { k: 2, cip: '9797952', nom: 'ZZAUDIT MEPR DEUX SP FL/100ML', prix: 2000, actif: false, reserve: 1 },
  { k: 3, cip: '9797953', nom: 'ZZAUDIT MEPR TROIS 1G SACH', prix: 900, actif: true, reserve: 0 },
];
const FR = [
  { k: 1, cip: 'R9797951', nom: 'RV ZZAUDIT MEPR UN 500MG CPR', prix: 1500, stock: 4 },
  { k: 2, cip: 'R9797952', nom: 'RV ZZAUDIT MEPR DEUX SP', prix: 2000, stock: 6 },
  { k: 3, cip: 'R9797953', nom: 'RV ZZAUDIT MEPR TROIS 1G SACH', prix: 1000, stock: 3 },
];
const IDP = (k) => 'ZZAUDIT-MEPR-P' + k;
const IDR = (k) => 'ZZAUDIT-MEPR-R' + k;
const TOUS = PR.map((x) => IDP(x.k)).concat(FR.map((x) => IDR(x.k)));
const IDS = TOUS.map((x) => "'" + x + "'").join(',');
const LOGIN = ENV_E2E.LOGIN;
const droitMaj = privilegeEssai(q, exec, LOGIN, 'P_RESERVE_MAJ_RAPIDE');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const lireXlsx = (f) => JSON.parse(execFileSync('python', ['-X', 'utf8', '-c', `import json,sys,openpyxl
wb=openpyxl.load_workbook(sys.argv[1])
print(json.dumps([[c.value for c in r] for r in wb.worksheets[0].iter_rows()],ensure_ascii=False,default=str))`, f], { encoding: 'utf8', maxBuffer: 1 << 26 }));
const texte = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });

function retirer() {
  exec(`DELETE FROM maj_rapide_reserve WHERE id IN (SELECT maj_id FROM maj_rapide_reserve_ligne WHERE lg_FAMILLE_ID IN (${IDS}) OR lg_FAMILLE_SOURCE_ID IN (${IDS}));`
    + ` DELETE FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` CREATE TEMPORARY TABLE tmp_aj SELECT DISTINCT lg_AJUSTEMENT_ID FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_ajustement_detail WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_ajustement WHERE lg_AJUSTEMENT_ID IN (SELECT lg_AJUSTEMENT_ID FROM tmp_aj)`
    + `   AND NOT EXISTS (SELECT 1 FROM t_ajustement_detail d WHERE d.lg_AJUSTEMENT_ID = t_ajustement.lg_AJUSTEMENT_ID); DROP TEMPORARY TABLE tmp_aj;`
    + ` DELETE FROM t_event_log WHERE str_TYPE_LOG IN (${IDS}) OR str_DESCRIPTION LIKE '%ZZAUDIT MEPR%';`
    + ` DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN (${IDS}); DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN (${IDS});`
    + ` DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS});`);
}
function creer(modele, id, cip, nom, prix, rayon, reserve, actif) {
  exec(`CREATE TEMPORARY TABLE tmp_f SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${modele}';`
    + ` UPDATE tmp_f SET lg_FAMILLE_ID = '${id}', int_CIP = '${cip}', int_EAN13 = NULL, str_NAME = '${nom}', str_DESCRIPTION = '${nom}',`
    + ` bool_RESERVE = 0, lg_FAMILLE_PARENT_ID = '${id}', str_STATUT = '${actif ? 'enable' : 'disable'}', int_PAF = 100, int_PRICE = ${prix};`
    + ` INSERT INTO t_famille SELECT * FROM tmp_f; DROP TEMPORARY TABLE tmp_f;`
    + ` CREATE TEMPORARY TABLE tmp_s SELECT * FROM t_famille_stock WHERE lg_FAMILLE_ID = '${modele}' AND lg_EMPLACEMENT_ID = '${EMPL}' LIMIT 1;`
    + ` UPDATE tmp_s SET lg_FAMILLE_STOCK_ID = '${id}-S', lg_FAMILLE_ID = '${id}', int_NUMBER = ${rayon}, int_NUMBER_AVAILABLE = ${rayon}, str_STATUT = '${actif ? 'enable' : 'disable'}';`
    + ` INSERT INTO t_famille_stock SELECT * FROM tmp_s; DROP TEMPORARY TABLE tmp_s;`
    + ` INSERT INTO t_type_stock_famille (lg_TYPE_STOCK_FAMILLE_ID, lg_FAMILLE_ID, lg_TYPE_STOCK_ID, lg_EMPLACEMENT_ID, str_NAME, str_DESCRIPTION, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER)`
    + ` VALUES ('${id}-Y', '${id}', '1', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${rayon})`
    + (reserve === null ? '' : `, ('${id}-R', '${id}', '2', '${EMPL}', 'ESSAI', 'ESSAI', NOW(), NOW(), 'enable', ${reserve})`) + ';');
}
/* rayon | reserve | statut */
const etat = (id) => q(`SELECT CONCAT_WS('|', s.int_NUMBER_AVAILABLE, IFNULL((SELECT t.int_NUMBER FROM t_type_stock_famille t WHERE t.lg_FAMILLE_ID = f.lg_FAMILLE_ID`
  + ` AND t.lg_TYPE_STOCK_ID = '2' AND t.lg_EMPLACEMENT_ID = '${EMPL}'), '-'), f.str_STATUT) FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID`
  + ` AND s.lg_EMPLACEMENT_ID = '${EMPL}' WHERE f.lg_FAMILLE_ID = '${id}'`);

(async () => {
  retirer();
  droitMaj.remettre(); droitMaj.reprendre(); droitMaj.accorder();
  const modele = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
    + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 ORDER BY f.lg_FAMILLE_ID LIMIT 1");
  PR.forEach((x) => creer(modele, IDP(x.k), x.cip, x.nom, x.prix, 5 + x.k, x.reserve, x.actif));
  FR.forEach((x) => creer(modele, IDR(x.k), x.cip, x.nom, x.prix, x.stock, null, true));
  const avant = Object.fromEntries(TOUS.map((id) => [id, etat(id)]));
  ok('Jeu d\'essai : 3 principaux (prix différents, le 2e désactivé), 3 fiches RV', avant[IDP(2)] === '7|1|disable' && avant[IDR(2)] === '6|-|enable', JSON.stringify(avant));
  const autresRayon = q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER_AVAILABLE)) FROM t_famille_stock WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  const autresStatuts = q(`SELECT CONCAT(COUNT(*), '|', SUM(str_STATUT = 'enable')) FROM t_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`);
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'mise-en-place-retours-'));
  const fichier = path.join(dossier, 'reserve.csv');
  fs.writeFileSync(fichier, '﻿ID;CIP;Désignation;Stock rayon\r\n' + FR.map((x) => `${IDR(x.k)};${x.cip};${x.nom};${x.stock}`).join('\r\n') + '\r\n', 'utf8');

  const fenetres = [];
  let s = null, mep = 0;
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
    await p.waitForFunction((o) => { const l = Ext.ComponentQuery.query(o + ' #mlListe')[0]; return l && l.isVisible(true) && !l.getStore().isLoading(); }, O, { timeout: 30000 });
    const attente = p.waitForEvent('filechooser', { timeout: 30000 });
    attente.catch(() => {});
    await V.cliquer(p, O + ' #mlMiseEnPlace');
    await (await attente).setFiles(fichier);
    await p.waitForFunction((m) => { const g = Ext.ComponentQuery.query(m)[0]; return g && g.isVisible(true) && g.majId && g.donnees && g.donnees.id === g.majId; }, M, { timeout: 60000 });
    await pause(500);
    mep = await p.evaluate((m) => Ext.ComponentQuery.query(m)[0].majId, M);
    /* cellules affichees par fiche R, par dataIndex (ou en-tete) */
    const ecran = () => p.evaluate((m) => { const g = Ext.ComponentQuery.query(m)[0], cols = g.headerCt.getGridColumns();
      return Object.fromEntries(g.getStore().getRange().map((r) => { const td = Array.from(g.getView().getNode(r).querySelectorAll('td')), c = {};
        cols.forEach((col, i) => { c[col.dataIndex || ('#' + i)] = { t: td[i] ? td[i].innerText.trim() : '', ecart: !!(td[i] && td[i].classList.contains('mp-ecart')) }; });
        return [r.get('sourceId'), c]; })); }, M);
    const message = () => p.evaluate((m) => Ext.ComponentQuery.query(m + ' #mpMessage')[0].el.dom.innerText.trim(), M);
    const prixBase = (id) => q(`SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
    const fmt = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

    /* ---- 1. prix de vente ---- */
    let E = await ecran();
    FR.forEach((x) => {
      const l = E[IDR(x.k)] || {};
      ok(`1. ${x.nom} : « PV fiche R » ${fmt(prixBase(IDR(x.k)))} et « PV principal » ${fmt(prixBase(IDP(x.k)))} = base`,
        l.sourcePrix && l.sourcePrix.t === fmt(prixBase(IDR(x.k))) && l.principalPrix && l.principalPrix.t === fmt(prixBase(IDP(x.k))), JSON.stringify([l.sourcePrix, l.principalPrix]));
    });
    ok('1. Prix différent signalé sur R3 seulement (1 000 / 900)', E[IDR(3)].principalPrix.ecart && !E[IDR(1)].principalPrix.ecart && !E[IDR(2)].principalPrix.ecart);

    /* ---- 2. R2 confirmee, validation : R2 refusee (principal desactive) ---- */
    const n2 = await p.evaluate(([m, id]) => { const g = Ext.ComponentQuery.query(m)[0]; return g.getStore().findExact('sourceId', id); }, [M, IDR(2)]);
    const colConf = await p.evaluate((m) => Ext.ComponentQuery.query(m)[0].headerCt.getGridColumns().findIndex((c) => c.dataIndex === 'confirme'), M);
    const vue = await p.evaluate((m) => Ext.ComponentQuery.query(m)[0].getView().getEl().id, M);
    const confirmer = async () => {
      for (const k of [1, 2, 3]) {
        const i = await p.evaluate(([m, id]) => Ext.ComponentQuery.query(m)[0].getStore().findExact('sourceId', id), [M, IDR(k)]);
        const fiab = await p.evaluate(([m, id]) => { const r = Ext.ComponentQuery.query(m)[0].getStore().findRecord('sourceId', id, 0, false, true, true); return r.get('statut') + '|' + r.get('fiabilite') + '|' + r.get('confirme'); }, [M, IDR(k)]);
        if (/^A_VALIDER\|A_CONFIRMER\|false/.test(fiab)) {
          await p.locator('#' + vue + ' .x-grid-row').nth(i).locator('td').nth(colConf).click();
          await pause(700);
        }
      }
    };
    await confirmer();
    await p.waitForFunction((m) => /\(3\)/.test(Ext.ComponentQuery.query(m + ' #mpValider')[0].getText()), M, { timeout: 15000 }).catch(() => {});
    await V.cliquer(p, M + ' #mpValider');
    await pause(300);
    await V.cliquer(p, M + ' #mpValider');
    await p.waitForFunction((m) => /ajoutée/.test(Ext.ComponentQuery.query(m + ' #mpMessage')[0].el.dom.innerText), M, { timeout: 60000 });
    await pause(600);
    const m2 = await message();
    E = await ecran();
    const etatR2 = E[IDR(2)] ? E[IDR(2)].statut.t : '';
    ok('2. Validation : R1 et R3 ajoutées, R2 refusée (principal désactivé), bouton « Réactiver le principal » sur sa ligne',
      /^2 fiches R ajoutées à la réserve, 1 refusée/.test(m2) && /Réactiver le principal/.test(etatR2) && n2 >= 0, m2 + ' / ' + etatR2);

    /* ---- 3. reactivation ---- */
    const bouton = () => p.locator('#' + vue + ' .mp-reactiver').first();
    await bouton().click();
    await pause(400);
    const q3 = await bouton().innerText();
    const apres1 = etat(IDP(2));
    await bouton().click();
    await p.waitForFunction((m) => /réactivé/.test(Ext.ComponentQuery.query(m + ' #mpMessage')[0].el.dom.innerText), M, { timeout: 30000 }).catch(() => {});
    await pause(500);
    const m3 = await message();
    ok('3. « Réactiver le principal » : premier clic = question (« Réactiver 9797952 ? Oui »), rien en base', q3 === 'Réactiver 9797952 ? Oui' && apres1 === avant[IDP(2)], q3 + ' / ' + apres1);
    ok('3. Second clic : principal actif en base, trace au journal, message ; le bouton disparaît', etat(IDP(2)) === '7|1|enable'
      && Number(q(`SELECT COUNT(*) FROM t_event_log WHERE str_DESCRIPTION LIKE '%9797952%' AND dt_CREATED >= NOW() - INTERVAL 10 MINUTE`)) >= 1
      && /réactivé/.test(m3) && (await p.locator('#' + vue + ' .mp-reactiver').count()) === 0, etat(IDP(2)) + ' / ' + m3);
    ok('3. Réactivation par le chemin habituel : la ligne de stock du principal est rallumée aussi', q(`SELECT str_STATUT FROM t_famille_stock WHERE lg_FAMILLE_ID = '${IDP(2)}'`) === 'enable');
    await confirmer();
    await p.waitForFunction((m) => /\(1\)/.test(Ext.ComponentQuery.query(m + ' #mpValider')[0].getText()), M, { timeout: 15000 }).catch(() => {});
    await V.cliquer(p, M + ' #mpValider');
    await pause(300);
    await V.cliquer(p, M + ' #mpValider');
    await p.waitForFunction((m) => /ajoutée/.test(Ext.ComponentQuery.query(m + ' #mpMessage')[0].el.dom.innerText), M, { timeout: 60000 });
    await pause(500);
    ok('3. R2 validée après réactivation ; bilan : réserve du principal 1 + 6 = 7, rayon inchangé, R2 à 0, un mouvement de réserve par ligne',
      /^1 fiche R ajoutée/.test(await message()) && etat(IDP(2)) === '7|7|enable' && etat(IDR(2)).startsWith('0|')
      && etat(IDP(1)) === '6|6|enable' && etat(IDP(3)) === '8|3|enable'
      && q(`SELECT COUNT(*) FROM t_mouvement_reserve WHERE lg_FAMILLE_ID IN (${IDS})`) === '3', [etat(IDP(1)), etat(IDP(2)), etat(IDP(3)), etat(IDR(2))].join(' ; '));
    ok('3. Bilan : aucun autre produit touché (rayons, statuts)', q(`SELECT CONCAT(COUNT(*), '|', SUM(int_NUMBER_AVAILABLE)) FROM t_famille_stock WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresRayon
      && q(`SELECT CONCAT(COUNT(*), '|', SUM(str_STATUT = 'enable')) FROM t_famille WHERE lg_FAMILLE_ID NOT IN (${IDS})`) === autresStatuts);

    /* ---- 4. impression et rapport selon le filtre ---- */
    const pdf = async () => {
      const pop = p.waitForEvent('popup', { timeout: 60000 });
      await V.cliquer(p, M + ' #mpImprimer');
      const w = await pop;
      const url = w.url();
      await w.close().catch(() => {});
      const octets = Buffer.from(await p.evaluate(async (u) => Array.from(new Uint8Array(await (await fetch(u)).arrayBuffer())), url));
      const f = path.join(dossier, 'mep-' + Date.now() + '.pdf');
      fs.writeFileSync(f, octets);
      return { url, t: octets.slice(0, 4).toString() === '%PDF' ? texte(f) : '' };
    };
    const filtrer = async (libelle) => {
      await V.cliquer(p, M + ' #mpFiltre');
      await pause(300);
      await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: libelle }).first().click();
      await pause(500);
    };
    await filtrer('Validées');
    const affichees = await p.evaluate((m) => Ext.ComponentQuery.query(m)[0].getStore().getRange().map((r) => r.get('sourceCip')), M);
    const p1 = await pdf();
    ok('4. Filtre « Validées » + « Imprimer » : PDF des lignes affichées (3), titre et filtre en tête, prix', /filtre=VALIDEE/.test(p1.url) && affichees.length === 3
      && affichees.every((c) => p1.t.includes(c)) && /MISE EN PLACE DE LA R/.test(p1.t) && /Validées/.test(p1.t) && /1 ?500/.test(p1.t), p1.url + ' | ' + p1.t.slice(0, 300));
    await filtrer('À confirmer');
    const p2 = await pdf();
    ok('4. Filtre « À confirmer » (aucune ligne) : PDF sans aucune fiche', /filtre=A_CONFIRMER/.test(p2.url) && FR.every((x) => !p2.t.includes(x.cip)) && /0 ligne/.test(p2.t), p2.t.slice(0, 300));
    await filtrer('Validées');
    const tele = p.waitForEvent('download', { timeout: 60000 });
    await V.cliquer(p, M + ' #mpRapport');
    const dl = await tele;
    const fx = path.join(dossier, 'rapport.xlsx');
    await dl.saveAs(fx);
    const X = lireXlsx(fx);
    const iEnt = X.findIndex((l) => l.includes('CIP fiche R'));
    const ent = X[iEnt], lx = X.slice(iEnt + 1).filter((l) => l[ent.indexOf('CIP fiche R')]);
    const prixOk = lx.every((l) => { const k = FR.find((x) => x.cip === l[ent.indexOf('CIP fiche R')]); return k
      && Number(l[ent.indexOf('Prix de vente fiche R')]) === Number(prixBase(IDR(k.k))) && Number(l[ent.indexOf('Prix de vente principal')]) === Number(prixBase(IDP(k.k))); });
    ok('4. « Rapport Excel » avec le filtre « Validées » : les 3 lignes affichées, filtre en tête, prix de vente = base', lx.length === 3 && prixOk
      && X.slice(0, iEnt).some((l) => l.join(' ').includes('Validées')), JSON.stringify(lx).slice(0, 400));

    /* ---- 5. ergonomie ---- */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await pause(700);
      const r = await p.evaluate((m) => { const btn = (id) => { const b = Ext.ComponentQuery.query(m + ' ' + id)[0]; if (!b || !b.isVisible(true)) { return 'cache'; }
        const x = b.el.dom.getBoundingClientRect(), e = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2);
        return x.bottom <= window.innerHeight && x.top >= 0 && x.right <= window.innerWidth && b.el.dom.contains(e) ? 'ok' : 'recouvert'; };
        return { imprimer: btn('#mpImprimer'), rapport: btn('#mpRapport'), filtre: btn('#mpFiltre'), terminer: btn('#mpTerminer'), retour: btn('#mpRetour') }; }, M);
      ok(`5. ${w}×${h} : Imprimer, Rapport Excel, Afficher, Terminer, Retour visibles et non recouverts`, Object.values(r).every((v) => v === 'ok'), JSON.stringify(r));
    }
    ok('Aucune fenêtre surgissante, aucune erreur JavaScript', fenetres.length === 0 && s.erreurs.length === 0, fenetres.concat(s.erreurs).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (s) { await s.b.close().catch(() => {}); }
    retirer();
    droitMaj.reprendre(); droitMaj.remettre();
    ok('Nettoyage : produits, mise en place, mouvements et journal d\'essai retirés', q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID IN (${IDS})`) === '0'
      && q(`SELECT COUNT(*) FROM maj_rapide_reserve WHERE id = ${Number(mep) || 0}`) === '0');
    fs.rmSync(dossier, { recursive: true, force: true });
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
