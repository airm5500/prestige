/* PLAN DU 03/12, POINT 6 : IMPORT INITIAL DEPUIS LA FICHE ARTICLE, GROSSISTE OBLIGATOIRE.
 *
 * Par le vrai chemin (GESTION DU STOCK > Fiche Article > Importation > Importer), compte d'essai :
 *  - le champ « Grossiste principal » est affiche et obligatoire pour Basculement, Nouvelle installation, Fusion avec
 *    et sans stock ; masque pour « Mise à jour UBIPHARM » et « Importation DCI » ;
 *  - sans grossiste : l'envoi est refuse, rien n'est cree ;
 *  - Basculement de 3 articles (prix, TVA, quantites differents) dont le fichier porte LABOREX en colonne grossiste,
 *    grossiste choisi DPCI : les 3 produits ont DPCI comme grossiste principal (fiche et t_famille_grossiste), aucune
 *    fiche LABOREX ; fichier = base (nom, CIP, prix, prix d'achat, TVA) ;
 *  - Fusion sans stock, grossiste choisi TEDIS : le produit cree prend TEDIS ; le produit existant mis a jour (nom
 *    change) garde DPCI (decision du 03/12 : « créés seulement ») ;
 *  - bilan : exactement les 4 produits attendus ; fenetre lisible a 1280 x 600, 1366 x 768 et 1920 x 1080, boutons
 *    visibles et non recouverts ; aucune erreur JavaScript. Tout est retire a la fin (marque ZZE2E, codes 99xxxxx).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const C = require('../audits/commun');
const { ok, q, exec } = C;
const { connexion, ouvrirMenu } = require('../outils/vues');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MARQUE = 'ZZE2E';
const gros = (lib) => q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = '${lib}' AND str_STATUT = 'enable' LIMIT 1`);
const G = { DPCI: gros('DPCI'), LABOREX: gros('LABOREX-CI YOP'), TEDIS: gros('TEDIS PHARMA') };
const FAM = q("SELECT lg_FAMILLEARTICLE_ID FROM t_famillearticle WHERE str_LIBELLE = 'SPECIALITES PUBLIQUES' LIMIT 1");
const TABLES = q("SELECT c.TABLE_NAME FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME"
  + " WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'lg_FAMILLE_ID' AND t.TABLE_TYPE = 'BASE TABLE' ORDER BY 1").split(/\r?\n/).filter(Boolean);
const codes = [];
function codeLibre() {
  for (;;) {
    const c = '99' + String(10000 + Math.floor(Math.random() * 89999));
    if (!codes.includes(c) && q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '${c}%' OR int_EAN13 LIKE '${c}%') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '${c}%')`) === '0') {
      codes.push(c); return c;
    }
  }
}
const ids = () => q(`SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID), '') FROM t_famille WHERE int_CIP IN (${codes.map((c) => "'" + c + "'").join(',')})`).split(',').filter(Boolean);
function retirer() {
  const l = ids().map((x) => "'" + x + "'").join(',');
  if (l) {
    for (const t of TABLES.filter((x) => x !== 't_famille')) { exec(`DELETE FROM \`${t}\` WHERE lg_FAMILLE_ID IN (${l})`); }
    exec(`DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${l})`);
  }
}
const fiche = (code) => q(`SELECT CONCAT_WS('|', f.str_NAME, f.int_PRICE, f.int_PAF, f.lg_CODE_TVA_ID, f.lg_GROSSISTE_ID,
  (SELECT GROUP_CONCAT(CONCAT(g.lg_GROSSISTE_ID, ':', g.str_STATUT) ORDER BY g.lg_GROSSISTE_ID) FROM t_famille_grossiste g WHERE g.lg_FAMILLE_ID = f.lg_FAMILLE_ID))
  FROM t_famille f WHERE f.int_CIP = '${code}'`).split('|');

(async () => {
  ok('Préconditions : grossistes DPCI, LABOREX, TEDIS ; famille SPECIALITES PUBLIQUES', Object.values(G).every(Boolean) && !!FAM, JSON.stringify(G));
  /* basculement : [0] CIP ; [1] nom ; [2] prix ; [4] prix d'achat ; [5] PAT ; [6] remise ; [7] grossiste ; [8] famille ;
     [9] emplacement ; [10] TVA (0 → code 1, sinon code 2) ; [11] stock ; [12] EAN ; [13] seuil ; [14] reappro */
  const B = [
    { cip: codeLibre(), nom: MARQUE + ' INIT ALPHA', prix: 1500, paf: 1100, tva: 0, tvaId: '1', qte: 0 },
    { cip: codeLibre(), nom: MARQUE + ' INIT BRAVO', prix: 2750, paf: 2010, tva: 18, tvaId: '2', qte: 3 },
    { cip: codeLibre(), nom: MARQUE + ' INIT CHARLIE', prix: 640, paf: 455, tva: 18, tvaId: '2', qte: 12 },
  ];
  const csvB = 'CIP;NOM;PRIX;X;PAF;PAT;REMISE;GROSSISTE;FAMILLE;EMPLACEMENT;TVA;STOCK;EAN;SEUIL;REAPPRO\r\n'
    + B.map((l) => [l.cip, l.nom, l.prix, l.prix, l.paf, l.paf, '', G.LABOREX, FAM, '1', l.tva, l.qte, '', 2, 4].join(';')).join('\r\n') + '\r\n';
  /* fusion : [1] CIP ; [2] nom ; [3] prix ; [4] prix conseille ; [5] PAF ; [6] PAT ; [7] parent ; [13] grossiste ;
     [14] famille ; [15] emplacement ; [17] TVA (code) ; [19] stock */
  const nouveau = { cip: codeLibre(), nom: MARQUE + ' INIT DELTA', prix: 990, paf: 700, tvaId: '2' };
  const ligneFusion = (cip, nom, prix, paf) => ['', cip, nom, prix, prix, paf, paf, '', '', '', '', '', '', G.LABOREX, FAM, '1', '', '2', '', 0].join(';');
  const csvF = 'X;CIP;NOM;PRIX;PRIXC;PAF;PAT;PARENT;A;B;C;D;EAN;GROSSISTE;FAMILLE;EMPLACEMENT;T;TVA;E;STOCK\r\n'
    + ligneFusion(B[0].cip, MARQUE + ' INIT ALPHA MAJ', B[0].prix, B[0].paf) + '\r\n'
    + ligneFusion(nouveau.cip, nouveau.nom, nouveau.prix, nouveau.paf) + '\r\n';
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-init-'));
  const fB = path.join(dossier, 'e2e-import-initial-basculement.csv'); fs.writeFileSync(fB, csvB);
  const fF = path.join(dossier, 'e2e-import-initial-fusion.csv'); fs.writeFileSync(fF, csvF);

  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
  const erreurs = []; p.on('pageerror', (e) => erreurs.push(String(e.message)));
  const fenetre = () => p.locator('.x-window').filter({ visible: true, hasText: 'Information sur l\'importation' }).last();
  const ouvrir = async () => {
    await p.locator('.x-btn').filter({ visible: true, hasText: /^\s*Importation\s*$/ }).first().click();
    await p.locator('.x-menu-item').filter({ visible: true, hasText: /^\s*Importer\s*$/ }).first().click();
    await fenetre().waitFor({ timeout: 15000 });
    await p.waitForTimeout(500);
  };
  const champ = () => p.evaluate(() => { const c = Ext.ComponentQuery.query('#importGrossiste').filter((x) => !x.isDestroyed)[0];
    return c ? { visible: c.isVisible(true), requis: !c.allowBlank && !c.isDisabled() } : null; });
  const mode = async (libelle) => {
    await fenetre().locator('input[name=str_TYPE_TRANSACTION_IMPORT]').click();
    await p.locator('.x-boundlist-item:visible', { hasText: new RegExp('^' + libelle + '$') }).first().click();
    await p.waitForTimeout(300);
  };
  const grossiste = async (lib) => {
    await fenetre().locator('input[name=lg_GROSSISTE_ID]').click();
    await p.keyboard.type(lib.slice(0, 4), { delay: 30 });
    await p.locator('.x-boundlist-item:visible', { hasText: new RegExp('^' + lib + '$') }).first().click({ timeout: 20000 });
  };
  const envoyer = async () => {
    const [r] = await Promise.all([
      p.waitForResponse((x) => x.url().includes('/api/v1/fichearticle/import-initial'), { timeout: 120000 }),
      fenetre().locator('.x-btn').filter({ hasText: 'Enregistrer' }).click(),
    ]);
    await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click({ timeout: 30000 });
    await p.waitForTimeout(800);
    return r.text();
  };
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'GESTION DU STOCK', 'Fiche Article');
    await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await ouvrir();

    /* champ par mode */
    const etats = {};
    etats.ouverture = await champ();
    for (const [m, lib] of [['DCI', 'Importation DCI'], ['MAJ', 'Mise a jour des donnees par UBIPHARM'], ['INST', 'Nouvelle installation'],
      ['FAS', 'Fusion avec stock'], ['FSS', 'Fusion sans stock'], ['BASC', 'Basculement de donnees']]) {
      await mode(lib); etats[m] = await champ();
    }
    ok('Champ « Grossiste principal » : affiché et obligatoire à l\'ouverture (basculement), installation et fusions ; masqué pour UBIPHARM et DCI',
      ['ouverture', 'INST', 'FAS', 'FSS', 'BASC'].every((k) => etats[k] && etats[k].visible && etats[k].requis)
      && ['DCI', 'MAJ'].every((k) => etats[k] && !etats[k].visible && !etats[k].requis), JSON.stringify(etats));

    /* sans grossiste : refuse, rien de cree */
    await fenetre().locator('input[type=file]').setInputFiles(fB);
    await fenetre().locator('.x-btn').filter({ hasText: 'Enregistrer' }).click();
    await p.waitForTimeout(1500);
    const refus = await p.evaluate(() => Ext.ComponentQuery.query('#importGrossiste')[0].getActiveError());
    if (await p.locator('.x-message-box').filter({ visible: true }).count()) {
      await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click();
    }
    ok('Sans grossiste : envoi refusé (champ en erreur), aucun produit créé', !!refus && ids().length === 0, refus);

    /* ergonomie de la fenetre */
    for (const [w, h] of [[1280, 600], [1920, 1080], [1366, 768]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(600);
      const m = await p.evaluate(() => {
        const win = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && /importation/i.test(x.title || ''))[0];
        const r = win.getEl().dom.getBoundingClientRect();
        const boutons = Array.from(win.getEl().dom.querySelectorAll('.x-btn')).filter((x) => x.offsetWidth > 0).map((x) => {
          const b = x.getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          return b.bottom <= window.innerHeight && (x === e || x.contains(e));
        });
        const champ = win.down('#importGrossiste').getEl().dom.getBoundingClientRect();
        return { dansEcran: r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, boutons: boutons.length >= 2 && boutons.every(Boolean),
          champ: champ.bottom <= r.bottom && champ.height > 0 };
      });
      ok(`Ergonomie ${w} × ${h} : fenêtre dans l'écran, champ grossiste et boutons visibles et non recouverts`, m.dansEcran && m.boutons && m.champ, JSON.stringify(m));
    }

    /* basculement, grossiste choisi DPCI (le fichier porte LABOREX) */
    await grossiste('DPCI');
    const repB = await envoyer();
    ok('Basculement : succès', /"success":"1"/.test(repB), repB);
    for (const l of B) {
      const f = fiche(l.cip);
      ok(`Basculement ${l.cip} : fichier = base (${l.nom}, prix ${l.prix}, PAF ${l.paf}, TVA ${l.tva}) ; grossiste principal DPCI, fiche DPCI seule (pas LABOREX)`,
        f[0] === l.nom && Number(f[1]) === l.prix && Number(f[2]) === l.paf && f[3] === l.tvaId && f[4] === G.DPCI && f[5] === G.DPCI + ':enable', f.join('|'));
    }

    /* fusion sans stock, grossiste choisi TEDIS */
    await ouvrir();
    await mode('Fusion sans stock');
    await fenetre().locator('input[type=file]').setInputFiles(fF);
    await grossiste('TEDIS PHARMA');
    const repF = await envoyer();
    ok('Fusion sans stock : succès', /"success":"1"/.test(repF), repF);
    const fn = fiche(nouveau.cip), fe = fiche(B[0].cip);
    ok(`Fusion : produit créé ${nouveau.cip} → grossiste principal TEDIS (fichier : LABOREX)`, fn[0] === nouveau.nom && Number(fn[1]) === nouveau.prix && fn[4] === G.TEDIS && fn[5] === G.TEDIS + ':enable', fn.join('|'));
    ok(`Fusion : produit existant ${B[0].cip} mis à jour (nom) mais garde DPCI`, fe[0] === MARQUE + ' INIT ALPHA MAJ' && fe[4] === G.DPCI && !/LABOREX|TEDIS/.test(fe[5]) && fe[5].includes(G.DPCI), fe.join('|'));
    ok('Bilan : exactement 4 produits créés (3 + 1)', ids().length === 4, ids().join(','));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    retirer();
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('Remise en état : aucun produit d\'essai', ids().length === 0);
  }
  process.exit(C.bilan() ? 1 : 0);
})();
