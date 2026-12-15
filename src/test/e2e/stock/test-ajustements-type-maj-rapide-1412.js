/* PLAN DU 14/12, POINT 2 : MENU DES AJUSTEMENTS, FILTRE « TYPE » (AJUSTEMENT OU MAJ RAPIDE).
 *
 * Jeu d'essai (posé en base, marque ZZAUDIT-AJT) : aujourd'hui, un ajustement saisi au menu (type AJUSTEMENT, 2 lignes :
 * +2 et -1) et un ajustement de MAJ rapide (type MAJ_RAPIDE, 3 lignes : -7, -12, -5) ; les gestes testés passent par
 * l'écran (GESTION DU STOCK > Ajustement du Stock).
 *  1. le filtre « Type » existe, à côté de la zone, avec « Tous les types », « Ajustement », « MAJ rapide » ;
 *  2. « MAJ rapide » : l'ajustement de MAJ rapide est listé (colonne Type « MAJ rapide »), pas celui du menu ;
 *     écran = base : nombre de lignes de la liste = nombre d'ajustements MAJ_RAPIDE actifs du jour ;
 *  3. « Ajustement » : l'inverse ; écran = base ;
 *  4. « Tous les types » : les deux, total = somme des deux ;
 *  5. PDF de la liste (bouton Imprimer, filtre MAJ rapide) : les produits de la MAJ rapide y sont, pas ceux de
 *     l'ajustement du menu ;
 *  6. ergonomie : à 1280 x 600, le filtre Type est dans l'écran et cliquable ;
 *  7. bilan : rien d'écrit par l'écran (lecture seule) ; jeu d'essai retiré.
 * Lancement seul : BASE=... DB_TEST=... E2E_BASE_LIBRE=1 node src/test/e2e/stock/test-ajustements-type-maj-rapide-1412.js
 */
const C = require('../audits/commun');
const V = require('../outils/vues');
const { ok, q, exec } = C;
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MQ = 'ZZAUDIT-AJT';
const G = 'ajustementgestion';
const USER = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + require('../outils/poste').LOGIN + "'");
const produits = q("SELECT GROUP_CONCAT(x.id ORDER BY x.n SEPARATOR ',') FROM (SELECT lg_FAMILLE_ID id, str_NAME n FROM t_famille"
  + " WHERE str_STATUT = 'enable' AND int_CIP REGEXP '^[0-9]{6,8}$' ORDER BY str_NAME LIMIT 5 OFFSET 40) x").split(',');
const cipDe = (id) => q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const typeEnBase = () => q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_ajustement' AND COLUMN_NAME = 'str_TYPE'") === '1';

function nettoyer() {
  exec(`DELETE d FROM t_ajustement_detail d JOIN t_ajustement a ON a.lg_AJUSTEMENT_ID = d.lg_AJUSTEMENT_ID WHERE a.lg_AJUSTEMENT_ID LIKE '${MQ}%';`
    + ` DELETE FROM t_ajustement WHERE lg_AJUSTEMENT_ID LIKE '${MQ}%';`);
}
function poser(id, type, lignes) {
  exec("INSERT INTO t_ajustement (lg_AJUSTEMENT_ID, lg_USER_ID, str_NAME, str_COMMENTAIRE, str_STATUT, dt_CREATED, dt_UPDATED, str_ZONE)"
    + ` VALUES ('${id}', '${USER}', 'Essai ${id}', '${id}', 'enable', NOW(), NOW(), 'RAYON')`);
  if (typeEnBase()) { exec(`UPDATE t_ajustement SET str_TYPE = '${type}' WHERE lg_AJUSTEMENT_ID = '${id}'`); }
  lignes.forEach(([pid, qte], i) => exec("INSERT INTO t_ajustement_detail (lg_AJUSTEMENTDETAIL_ID, lg_AJUSTEMENT_ID, lg_FAMILLE_ID, int_NUMBER,"
    + ` int_NUMBER_CURRENT_STOCK, int_NUMBER_AFTER_STOCK, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${id}-${i}', '${id}', '${pid}', ${qte}, 20, ${20 + qte}, 'enable', NOW(), NOW())`));
}
/* ajustements actifs du jour en base, par type (MAJ_RAPIDE, AUTRE) */
const enBase = (type) => q("SELECT COUNT(*) FROM t_ajustement a WHERE a.str_STATUT = 'enable' AND DATE(a.dt_UPDATED) = CURDATE()"
  + " AND EXISTS (SELECT 1 FROM t_ajustement_detail d WHERE d.lg_AJUSTEMENT_ID = a.lg_AJUSTEMENT_ID)"
  + (type === 'MAJ_RAPIDE' ? " AND a.str_TYPE = 'MAJ_RAPIDE'" : type === 'AJUSTEMENT' ? " AND IFNULL(a.str_TYPE, '') <> 'MAJ_RAPIDE'" : ''));

async function choisirType(p, libelle) {
  const combo = `${G} #natureFiltre`;
  await V.cliquer(p, combo);
  await p.waitForTimeout(400);
  const rep = p.waitForResponse((r) => /\/api\/v1\/ajustement\?/.test(r.url()), { timeout: 30000 });
  await p.locator('.x-boundlist-item:visible').filter({ hasText: new RegExp('^' + libelle + '$') }).first().click();
  await rep;
  await p.waitForTimeout(800);
}
/* ce que montre la liste : identifiant (commentaire), texte de la colonne Type, total de la pagination */
const liste = (p) => p.evaluate((g) => {
  const grid = Ext.ComponentQuery.query(g + ' gridpanel')[0];
  const cols = grid.headerCt.getGridColumns();
  const iType = cols.findIndex((c) => c.dataIndex === 'type');
  const lignes = grid.getStore().getRange().map((r) => {
    const n = grid.getView().getNode(r);
    return { id: r.get('lgAJUSTEMENTID'), type: n && iType >= 0 ? n.querySelectorAll('td')[iType].innerText.trim() : null };
  });
  return { total: grid.getStore().getTotalCount(), lignes };
}, G);

(async () => {
  nettoyer();
  const { b, p, erreurs } = await C.connecter();
  const pdfs = [];
  try {
    const A1 = MQ + '-MENU', A2 = MQ + '-MAJ';
    poser(A1, 'AJUSTEMENT', [[produits[0], 2], [produits[1], -1]]);
    poser(A2, 'MAJ_RAPIDE', [[produits[2], -7], [produits[3], -12], [produits[4], -5]]);
    const ecrits0 = q("SELECT CONCAT(COUNT(*), '|', IFNULL(MAX(dt_UPDATED), '-')) FROM t_ajustement");
    ok('0. Jeu d\'essai posé (colonne str_TYPE présente en base)', typeEnBase() && q(`SELECT COUNT(*) FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID LIKE '${MQ}%'`) === '5', String(typeEnBase()));

    await V.ouvrirMenu(p, 'GESTION DU STOCK', 'Ajustement du Stock');
    await p.waitForFunction((g) => { const x = Ext.ComponentQuery.query(g + ' gridpanel')[0]; return x && x.isVisible(true) && !x.getStore().isLoading(); }, G, { timeout: 60000 });
    await p.waitForTimeout(1000);
    const filtre = await p.evaluate((g) => { const c = Ext.ComponentQuery.query(g + ' #natureFiltre')[0];
      return c ? { visible: c.isVisible(true), valeurs: c.getStore().getRange().map((r) => r.get('libelle')) } : null; }, G);
    ok('1. Filtre « Type » présent : Tous les types, Ajustement, MAJ rapide', !!filtre && filtre.visible
      && JSON.stringify(filtre.valeurs) === JSON.stringify(['Tous les types', 'Ajustement', 'MAJ rapide']), JSON.stringify(filtre));
    if (!filtre) { throw new Error('filtre Type absent'); }

    await choisirType(p, 'MAJ rapide');
    const l2 = await liste(p);
    ok('2. « MAJ rapide » : l\'ajustement de MAJ rapide listé (Type « MAJ rapide »), pas celui du menu',
      l2.lignes.some((x) => x.id === A2 && x.type === 'MAJ rapide') && !l2.lignes.some((x) => x.id === A1), JSON.stringify(l2).slice(0, 400));
    ok('2. « MAJ rapide » : toutes les lignes sont des MAJ rapides ; écran = base', l2.lignes.every((x) => x.type === 'MAJ rapide')
      && String(l2.total) === enBase('MAJ_RAPIDE'), l2.total + ' / base ' + enBase('MAJ_RAPIDE'));

    await choisirType(p, 'Ajustement');
    const l3 = await liste(p);
    ok('3. « Ajustement » : l\'ajustement du menu listé (Type « Ajustement »), pas la MAJ rapide',
      l3.lignes.some((x) => x.id === A1 && x.type === 'Ajustement') && !l3.lignes.some((x) => x.id === A2), JSON.stringify(l3).slice(0, 400));
    ok('3. « Ajustement » : aucune MAJ rapide ; écran = base', l3.lignes.every((x) => x.type === 'Ajustement')
      && String(l3.total) === enBase('AJUSTEMENT'), l3.total + ' / base ' + enBase('AJUSTEMENT'));

    await choisirType(p, 'Tous les types');
    const l4 = await liste(p);
    ok('4. « Tous les types » : les deux ; total = MAJ rapides + ajustements = base',
      l4.lignes.some((x) => x.id === A1) && l4.lignes.some((x) => x.id === A2) && l4.total === l2.total + l3.total && String(l4.total) === enBase(''),
      `${l4.total} = ${l2.total} + ${l3.total} / base ${enBase('')}`);

    /* 5. PDF de la liste, filtre MAJ rapide (meme adresse que le bouton Imprimer) */
    await choisirType(p, 'MAJ rapide');
    const url = await p.evaluate(() => { const c = testextjs.app.getController('AjusteListCtr'); let u = null; const o = window.open;
      window.open = (x) => { u = x; return null; }; try { c.onPdfClick(); } finally { window.open = o; } return u; });
    /* adresse relative resolue par la page elle-meme (base du document), comme l'onglet ouvert par le bouton */
    const rep0 = await p.evaluate(async (u) => { const x = await fetch(u); const b = new Uint8Array(await x.arrayBuffer());
      let bin = ''; for (let i = 0; i < b.length; i++) { bin += String.fromCharCode(b[i]); }
      return { status: x.status, type: x.headers.get('content-type'), b64: btoa(bin), fin: x.url }; }, url);
    let corps = Buffer.from(rep0.b64, 'base64');
    /* poste de test : le dossier de sortie des editions vient de la configuration du poste (celui de domain1) ; sur un
       domaine secondaire la redirection repond 404 alors que le fichier est bien produit : on le lit sur le disque */
    if (corps.slice(0, 5).toString() !== '%PDF-' && rep0.status === 404 && /\/data\/reports\/pdf\//.test(rep0.fin || '')) {
      const nom = decodeURIComponent(rep0.fin.split('/').pop());
      const dossiers = [process.env.DOSSIER_PDF_POSTE, 'D:/payara5/payara5/glassfish/domains/domain1/applications/prestige/data/reports/pdf'].filter(Boolean);
      /* fichier de ce nom produit dans les deux dernieres minutes seulement (seconde contre-verification Codex) */
      const trouve = dossiers.map((d) => path.join(d, nom)).find((x) => fs.existsSync(x) && Date.now() - fs.statSync(x).mtimeMs < 120000);
      if (trouve) { corps = fs.readFileSync(trouve); rep0.status = 200; rep0.type = 'application/pdf (lu sur le disque)'; }
    }
    const rep = { status: () => rep0.status, headers: () => ({ 'content-type': rep0.type }) };
    const f = path.join(os.tmpdir(), 'ajt-' + Date.now() + '.pdf');
    fs.writeFileSync(f, corps);
    pdfs.push(f);
    let texte = '';
    const estPdf = corps.slice(0, 5).toString() === '%PDF-';
    if (!estPdf) { texte = 'PAS UN PDF (' + rep.status() + ', ' + (rep.headers()['content-type'] || '') + ') : ' + corps.slice(0, 300).toString().replace(/\s+/g, ' '); }
    else try { texte = execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8' }); } catch (e) { texte = 'ERREUR ' + e.message; }
    const cipsMaj = [2, 3, 4].map((i) => cipDe(produits[i])), cipsMenu = [0, 1].map((i) => cipDe(produits[i]));
    ok('5. PDF (filtre MAJ rapide, adresse avec nature=MAJ_RAPIDE) : produits de la MAJ rapide présents, pas ceux de l\'ajustement du menu',
      /nature=MAJ_RAPIDE/.test(url) && cipsMaj.every((c) => texte.includes(c)) && cipsMenu.every((c) => !texte.includes(c)),
      url + ' / ' + JSON.stringify({ cipsMaj, cipsMenu, presents: cipsMaj.concat(cipsMenu).filter((c) => texte.includes(c)) }) + (estPdf ? '' : ' / ' + texte));

    /* 6. ergonomie */
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForTimeout(800);
    const vu = await p.evaluate((g) => { const c = Ext.ComponentQuery.query(g + ' #natureFiltre')[0]; const r = c.el.dom.getBoundingClientRect();
      const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { dedans: r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width > 60, recoit: !!e && c.el.dom.contains(e) }; }, G);
    ok('6. [1280x600] filtre Type dans l\'écran, lisible et cliquable', vu.dedans && vu.recoit, JSON.stringify(vu));

    ok('7. Bilan : l\'écran n\'a rien écrit (ajustements inchangés)', q("SELECT CONCAT(COUNT(*), '|', IFNULL(MAX(dt_UPDATED), '-')) FROM t_ajustement") === ecrits0);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await Promise.race([b.close().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]);
    nettoyer();
    pdfs.forEach((f) => { try { fs.unlinkSync(f); } catch (e) { /* rien */ } });
    ok('Jeu d\'essai retiré', q(`SELECT COUNT(*) FROM t_ajustement WHERE lg_AJUSTEMENT_ID LIKE '${MQ}%'`) === '0');
  }
  process.exit(C.bilan() ? 1 : 0);
})();
