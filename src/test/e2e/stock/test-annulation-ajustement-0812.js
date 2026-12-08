/* PLAN DU 08/12, POINT 10 : ANNULER UN AJUSTEMENT CLOTURE PAR LE MOUVEMENT INVERSE. Par la liste « Gestion des
 * ajustements », compte e2e, en cliquant comme l'utilisateur.
 *
 * Defaut reproduit (ancien code) : un ajustement cloture ne s'annulait pas (aucune icone, la suppression etait
 * refusee ou ne rendait rien). Ce test echoue donc sur l'ancien code (icone « Annuler » absente).
 *
 *  1. Ajustement du rayon a 2 lignes : produit 1 a -2 (sortie, lots), produit 2 a +3 (entree). Icone « Annuler »,
 *     menu des motifs ancre sur l'icone, motif arme puis confirme dans le menu (aucune fenetre).
 *  2. Bilan avant / apres : stocks revenus exactement, lots du produit 1 rendus ; un seul mouvement de plus par
 *     produit, de type et de quantite opposes (08 +2, 07 -3) ; ajustement inverse « Annulation de … » cloture, lie a
 *     l'origine, lignes avant / apres justes ; une trace d'annulation ; journal des fiches. Rien d'autre.
 *  3. Rapprochement : liste (origine barree « Annulé » + infobulle motif ; inverse sans icone), suivi des mouvements
 *     (ajustements du jour, stock final) = base.
 *  4. Refus : deuxieme annulation, annulation de l'inverse, stock devenu insuffisant (rien ne change), ajustement en
 *     cours (« se supprime »), ancienne JSP de suppression d'un ajustement cloture.
 *  5. Reserve : ajustement de la reserve (+4) annule par l'ecran, la reserve revient, le rayon ne bouge pas.
 *  6. Sans le droit P_ANNULER_AJUSTEMENT : pas d'icone, le serveur refuse.
 * Tout ce que le test a cree est retire (identifiants notes dans un fichier) ; stocks, lots et reserve remis.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const privilegeEssai = require('../support/privilege-essai');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const URL = process.env.BASE || 'http://localhost:8080/prestige';
/* le client mariadb de Windows finit ses lignes par \r\n : retire */
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const NOTE = 'ZZE2E-ANNUL-AJUST';
const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_ANNULER_AJUSTEMENT');
const listeIds = (l) => l.length ? l.map((x) => "'" + x + "'").join(',') : "''";
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const FICHIER_IDS = path.join(ENV_E2E.TMP, 'e2e-annulation-ajustement-0812-ids.txt');
const idsCrees = () => (fs.existsSync(FICHIER_IDS) ? fs.readFileSync(FICHIER_IDS, 'utf8').split(/\s+/).filter((x) => x.length > 8) : []);
const DEBUT = q('SELECT NOW()');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const EMPL = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);

/* trois produits actifs en stock au rayon de l'emplacement du compte (> 10), avec lots pour le premier si possible ;
   un quatrieme avec une reserve a cet emplacement */
const PRODUITS = lignes(q(`SELECT s.lg_FAMILLE_ID FROM t_famille_stock s JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND f.str_STATUT = 'enable'
  WHERE s.lg_EMPLACEMENT_ID = '${EMPL}' AND s.int_NUMBER_AVAILABLE BETWEEN 11 AND 400 AND s.int_NUMBER_AVAILABLE = s.int_NUMBER
  AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = s.lg_EMPLACEMENT_ID) = 1
  ORDER BY (SELECT COALESCE(SUM(l.current_stock), 0) FROM t_lot l WHERE l.lg_FAMILLE_ID = s.lg_FAMILLE_ID) >= 2 DESC, s.lg_FAMILLE_ID LIMIT 3`));
const [P1, P2, P3] = PRODUITS;
const PR = q(`SELECT r.lg_FAMILLE_ID FROM t_type_stock_famille r JOIN t_famille f ON f.lg_FAMILLE_ID = r.lg_FAMILLE_ID AND f.str_STATUT = 'enable'
  WHERE r.lg_TYPE_STOCK_ID = '2' AND r.lg_EMPLACEMENT_ID = '${EMPL}' AND r.int_NUMBER BETWEEN 1 AND 200
  AND (SELECT COUNT(*) FROM t_type_stock_famille x WHERE x.lg_FAMILLE_ID = r.lg_FAMILLE_ID AND x.lg_TYPE_STOCK_ID = '2' AND x.lg_EMPLACEMENT_ID = r.lg_EMPLACEMENT_ID) = 1
  AND r.lg_FAMILLE_ID NOT IN (${listeIds(PRODUITS)}) ORDER BY r.lg_FAMILLE_ID LIMIT 1`);
/* retour Codex du 08/12 (point 1) : un produit avec au moins 2 lots, pour un ajustement de 2 lignes du meme produit */
const PL = q(`SELECT s.lg_FAMILLE_ID FROM t_famille_stock s JOIN t_famille f ON f.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND f.str_STATUT = 'enable'
  WHERE s.lg_EMPLACEMENT_ID = '${EMPL}' AND s.int_NUMBER_AVAILABLE BETWEEN 11 AND 400 AND s.int_NUMBER_AVAILABLE = s.int_NUMBER
  AND (SELECT COUNT(*) FROM t_famille_stock x WHERE x.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND x.lg_EMPLACEMENT_ID = s.lg_EMPLACEMENT_ID) = 1
  AND (SELECT COUNT(*) FROM t_lot l WHERE l.lg_FAMILLE_ID = s.lg_FAMILLE_ID) >= 2
  AND s.lg_FAMILLE_ID NOT IN (${listeIds(PRODUITS.concat(PR ? [PR] : []))}) ORDER BY s.lg_FAMILLE_ID LIMIT 1`);
const LOTS_PL = PL ? lignes(q(`SELECT lg_LOT_ID FROM t_lot WHERE lg_FAMILLE_ID = '${PL}' ORDER BY lg_LOT_ID LIMIT 2`)) : [];
const TOUS = PRODUITS.concat(PR ? [PR] : []).concat(PL ? [PL] : []);
const stock = (f) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '${EMPL}'`));
const reserve = (f) => Number(q(`SELECT COALESCE(SUM(int_NUMBER), 0) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = '${f}' AND lg_TYPE_STOCK_ID = '2' AND lg_EMPLACEMENT_ID = '${EMPL}'`));
const lots = (f) => Number(q(`SELECT COALESCE(SUM(current_stock), 0) FROM t_lot WHERE lg_FAMILLE_ID = '${f}'`));
const mvts = (f) => Number(q(`SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${f}'`));
const traces = (id) => Number(q(`SELECT COUNT(*) FROM t_annulation_stock WHERE type_operation = 'AJUSTEMENT' AND operation_id = '${id}'`));
const inverseDe = (id) => q(`SELECT lg_AJUSTEMENT_ID FROM t_ajustement WHERE lg_AJUSTEMENT_ORIGINE_ID = '${id}'`);

const DEPART = {}, RESERVE_DEPART = {};
TOUS.forEach((f) => { DEPART[f] = q(`SELECT CONCAT(int_NUMBER_AVAILABLE, '|', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '${EMPL}'`); });
if (PR) { RESERVE_DEPART[PR] = q(`SELECT CONCAT(lg_TYPE_STOCK_FAMILLE_ID, '|', int_NUMBER) FROM t_type_stock_famille WHERE lg_FAMILLE_ID = '${PR}' AND lg_TYPE_STOCK_ID = '2' AND lg_EMPLACEMENT_ID = '${EMPL}'`); }
const LOTS_DEPART = lignes(q(`SELECT CONCAT(lg_LOT_ID, '|', COALESCE(current_stock, 'NULL')) FROM t_lot WHERE lg_FAMILLE_ID IN (${listeIds(TOUS)})`));
const CIPS = lignes(q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID IN (${listeIds(TOUS)})`));

function retirer() {
  const origines = idsCrees();
  const ids = lignes(q(`SELECT lg_AJUSTEMENT_ID FROM t_ajustement WHERE lg_AJUSTEMENT_ID IN (${listeIds(origines)}) OR lg_AJUSTEMENT_ORIGINE_ID IN (${listeIds(origines)})`));
  const det = listeIds(lignes(q(`SELECT lg_AJUSTEMENTDETAIL_ID FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID IN (${listeIds(ids)})`)));
  exec(`DELETE FROM hmvtproduit WHERE pkey IN (${det});`
    + `DELETE FROM t_mouvement_reserve WHERE lg_USER_ID = '${USER}' AND dt_CREATED >= '${DEBUT}' AND lg_FAMILLE_ID IN (${listeIds(TOUS)});`
    + `DELETE FROM t_annulation_stock WHERE operation_id IN (${listeIds(ids)});`
    + `DELETE FROM t_event_log WHERE lg_USER_ID = '${USER}' AND dt_CREATED >= '${DEBUT}' AND str_TYPE_LOG IN (${listeIds(CIPS)});`
    + `DELETE FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID IN (${listeIds(ids)});`
    + `DELETE FROM t_ajustement WHERE lg_AJUSTEMENT_ID IN (${listeIds(ids)});`);
  if (fs.existsSync(FICHIER_IDS)) { fs.unlinkSync(FICHIER_IDS); }
}
function remettreStocks() {
  let sql = '';
  TOUS.forEach((f) => { const [a, n] = DEPART[f].split('|'); sql += `UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${a}, int_NUMBER = ${n} WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '${EMPL}';`; });
  Object.keys(RESERVE_DEPART).forEach((f) => { const [id, n] = RESERVE_DEPART[f].split('|'); sql += `UPDATE t_type_stock_famille SET int_NUMBER = ${n} WHERE lg_TYPE_STOCK_FAMILLE_ID = '${id}';`; });
  LOTS_DEPART.forEach((l) => { const [id, c] = l.split('|'); sql += `UPDATE t_lot SET current_stock = ${c} WHERE lg_LOT_ID = '${id}';`; });
  if (sql) { exec(sql); }
}

(async () => {
  droit.remettre();
  retirer();
  const b = await ENV_E2E.lancer(chromium);
  const err = [], dialogues = [];
  const connecter = async () => {
    const p = await (await b.newContext({ viewport: { width: 1600, height: 950 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.waitForTimeout(1500);
    return p;
  };
  const api = (p, url, methode, corps) => p.evaluate(async ([u, m, c]) => {
    const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: c === undefined ? undefined : JSON.stringify(c) });
    const t = await r.text(); try { return Object.assign({ http: r.status }, JSON.parse(t)); } catch (e) { return { http: r.status, texte: t.slice(0, 200) }; }
  }, [url, methode, corps]);
  let TYPE = '';
  /* preparation (hors du chemin teste) : ajustement saisi puis cloture comme le fait l'ecran de saisie */
  const creerAjustement = async (p, lignesAj, zone, clore) => {
    let id = null;
    for (const [f, n, lot] of lignesAj) {
      const r = await api(p, id ? '../api/v1/ajustement/add/item' : '../api/v1/ajustement/creeation', 'POST',
        { refParent: id, value: n, description: NOTE, refTwo: f, valueTwo: stock(f), valueFour: TYPE, lotId: lot || null, zone });
      if (!id) {
        id = r.data && r.data.lgAJUSTEMENTID;
        if (id) { fs.appendFileSync(FICHIER_IDS, id + ' '); } else { console.log('Création refusée : ' + JSON.stringify(r).slice(0, 300)); return null; }
      }
    }
    if (clore) {
      const c = await api(p, '../api/v1/ajustement/' + id, 'PUT', { description: NOTE });
      if (!c.success) { console.log('Clôture refusée : ' + JSON.stringify(c).slice(0, 300)); }
    }
    return id;
  };
  /* liste des ajustements du jour ; ligne de l'ajustement */
  const ouvrirListe = async (p, id) => {
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('ajustementmanager', '', '', ''));
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('ajustementgestion gridpanel')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 30000 });
    await p.evaluate(() => { Ext.ComponentQuery.query('ajustementgestion gridpanel')[0].getStore().load(); return true; });
    await p.waitForTimeout(500);
    await p.waitForFunction(() => !Ext.ComponentQuery.query('ajustementgestion gridpanel')[0].getStore().isLoading(), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    return p.evaluate((aid) => {
      const g = Ext.ComponentQuery.query('ajustementgestion gridpanel')[0], st = g.getStore(), i = st.findExact('lgAJUSTEMENTID', aid);
      if (i < 0) { return { present: false, total: st.getCount() }; }
      const n = g.getView().getNode(st.getAt(i)), el = n.querySelector('img.ajustement-annuler');
      if (el) { el.id = 'e2e-annuler-' + aid; }
      return { present: true, texte: n.textContent.replace(/\s+/g, ' '), annuler: !!el && !el.classList.contains('x-hide-display') && el.offsetWidth > 0,
        barre: !!n.querySelector('.ajustement-annule'), estAnnulation: !!n.querySelector('.ajustement-annulation'),
        infobulle: [...n.querySelectorAll('[data-qtip]')].map((c) => c.getAttribute('data-qtip')).join(' | ') };
    }, id);
  };
  const avis = async (p) => {
    await p.waitForSelector('.prestige-toast', { timeout: 20000 }).catch(() => {});
    const t = await p.evaluate(() => { const el = document.querySelector('.prestige-toast'); return el ? { niveau: el.getAttribute('data-niveau'), texte: el.textContent } : null; });
    await p.evaluate(() => document.querySelectorAll('.prestige-toast').forEach((e) => e.remove()));
    return t || {};
  };
  const annulerParLEcran = async (p, id, libelle) => {
    await p.click('#e2e-annuler-' + id);
    await p.waitForSelector('.prestige-motif-vente .x-menu-item-text', { timeout: 10000 });
    const item = p.locator('.prestige-motif-vente .x-menu-item', { hasText: libelle });
    await item.click();
    await p.waitForTimeout(150);
    const arme = await item.textContent();
    const boite = await p.evaluate(() => Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible()));
    await p.waitForTimeout(450);
    await p.locator('.prestige-motif-vente .x-menu-item', { hasText: 'Annuler l\'ajustement (' }).click();
    return { arme, boite, avis: await avis(p) };
  };
  let p;
  try {
    ok('Précondition : 3 produits en stock au rayon' + (PR ? ', 1 produit avec réserve' : ''), PRODUITS.length === 3, TOUS.join(','));
    p = await connecter();
    const types = await api(p, '../api/v1/common/type-ajustements', 'GET');
    TYPE = ((types.data || types.results || [])[0] || {}).id || ((types.data || [])[0] || {}).value || '';
    ok('Précondition : un type d\'ajustement', !!TYPE, JSON.stringify(types).slice(0, 200));

    /* ----- 1. ajustement de 2 lignes cloture, annule par l'ecran ----- */
    const s0 = { [P1]: stock(P1), [P2]: stock(P2) }, l0 = { [P1]: lots(P1), [P2]: lots(P2) };
    const a1 = await creerAjustement(p, [[P1, -2], [P2, 3]], 'RAYON', true);
    ok('Préparation : ajustement clôturé (−2 et +3)', !!a1 && q(`SELECT str_STATUT FROM t_ajustement WHERE lg_AJUSTEMENT_ID = '${a1}'`) === 'enable'
      && stock(P1) === s0[P1] - 2 && stock(P2) === s0[P2] + 3, a1 + ' ' + stock(P1) + '/' + stock(P2));
    const m1 = { [P1]: mvts(P1), [P2]: mvts(P2) }, l1 = { [P1]: lots(P1), [P2]: lots(P2) };
    const lg1 = await ouvrirListe(p, a1);
    ok('Liste : ajustement clôturé → icône « Annuler »', lg1.present && lg1.annuler && !lg1.barre, JSON.stringify(lg1));
    const r1 = await annulerParLEcran(p, a1, 'Mauvaise quantité');
    ok('Premier clic sur le motif : « Annuler l\'ajustement (Mauvaise quantité) ? », aucune fenêtre', /Annuler l'ajustement \(Mauvaise quantité\) \?/.test(r1.arme) && !r1.boite, JSON.stringify(r1));
    ok('Second clic : avis « Ajustement annulé : 2 ligne(s) »', r1.avis.niveau === 'ok' && /Ajustement annulé : 2 ligne/.test(r1.avis.texte), JSON.stringify(r1.avis));

    /* ----- 2. bilan ----- */
    const inv = inverseDe(a1);
    ok('Bilan : stocks revenus exactement', stock(P1) === s0[P1] && stock(P2) === s0[P2], s0[P1] + '→' + stock(P1) + ' ; ' + s0[P2] + '→' + stock(P2));
    ok('Bilan : lots du produit sorti rendus, lots du produit entré inchangés par l\'annulation', lots(P1) === l0[P1] && lots(P2) === l1[P2], l0[P1] + '→' + l1[P1] + '→' + lots(P1) + ' ; ' + l1[P2] + '→' + lots(P2));
    ok('Bilan : un seul mouvement de plus par produit', mvts(P1) === m1[P1] + 1 && mvts(P2) === m1[P2] + 1, (mvts(P1) - m1[P1]) + ' / ' + (mvts(P2) - m1[P2]));
    const mv = (f) => q(`SELECT CONCAT_WS(':', h.typeMvt, h.qteMvt, h.qteDebut, h.qteFinale) FROM hmvtproduit h JOIN t_ajustement_detail d ON d.lg_AJUSTEMENTDETAIL_ID = h.pkey WHERE d.lg_AJUSTEMENT_ID = '${inv}' AND h.lg_FAMILLE_ID = '${f}'`);
    ok('Bilan : mouvements inverses (08 +2, 07 −3), stock avant / après justes', mv(P1) === `08:2:${s0[P1] - 2}:${s0[P1]}` && mv(P2) === `07:-3:${s0[P2] + 3}:${s0[P2]}`, mv(P1) + ' ' + mv(P2));
    const entete = q(`SELECT CONCAT_WS('|', str_STATUT, str_ZONE, str_NAME LIKE 'Annulation de «%', str_COMMENTAIRE) FROM t_ajustement WHERE lg_AJUSTEMENT_ID = '${inv}'`);
    ok('Bilan : ajustement inverse clôturé, lié à l\'origine, « Annulation de … »', /^enable\|RAYON\|1\|Annulation : Mauvaise quantité$/.test(entete), entete);
    const det = q(`SELECT GROUP_CONCAT(CONCAT_WS(':', lg_FAMILLE_ID = '${P1}', int_NUMBER, int_NUMBER_CURRENT_STOCK, int_NUMBER_AFTER_STOCK) ORDER BY lg_FAMILLE_ID = '${P1}' DESC) FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID = '${inv}'`);
    ok('Bilan : lignes de l\'inverse (quantité, stock avant, après)', det === `1:2:${s0[P1] - 2}:${s0[P1]},0:-3:${s0[P2] + 3}:${s0[P2]}`, det);
    const tr = q(`SELECT CONCAT_WS('|', a.lignes, a.quantite, a.motif_id, a.operation_inverse_id = '${inv}', u.str_LOGIN) FROM t_annulation_stock a JOIN t_user u ON u.lg_USER_ID = a.operateur_id WHERE a.type_operation = 'AJUSTEMENT' AND a.operation_id = '${a1}'`);
    ok('Bilan : une trace d\'annulation (2 lignes, 5 unités, motif, inverse, opérateur)', tr === `2|5|MAS_QUANTITE|1|${ENV_E2E.LOGIN}`, tr);
    ok('Bilan : journal des fiches, une ligne par produit', q(`SELECT COUNT(*) FROM t_event_log WHERE lg_USER_ID = '${USER}' AND dt_CREATED >= '${DEBUT}' AND str_DESCRIPTION LIKE 'Annulation de l''ajustement%'`) === '2');

    /* ----- 3. rapprochement ----- */
    const lg2 = await ouvrirListe(p, a1), lgInv = await ouvrirListe(p, inv);
    ok('Rapprochement : l\'origine est barrée « Annulé », plus d\'icône Annuler', lg2.present && lg2.barre && /Annulé/.test(lg2.texte) && !lg2.annuler, JSON.stringify(lg2));
    ok('Rapprochement : infobulle « Annulé le … par … : Mauvaise quantité · stock rendu »', /Annulé le .+ par .+ : Mauvaise quantité · stock rendu/.test(lg2.infobulle), lg2.infobulle);
    ok('Rapprochement : l\'inverse apparaît, marqué comme annulation, sans icône Annuler', lgInv.present && lgInv.estAnnulation && !lgInv.annuler && /Annulation de/.test(lgInv.texte), JSON.stringify(lgInv));
    for (const f of [P1, P2]) {
      const jour = q('SELECT CURDATE()');
      const suivi = await api(p, `../api/v1/produit/monitoringproduct?dtStart=${jour}&dtEnd=${jour}&produitId=${f}&start=0&limit=50`, 'GET');
      const ligne = (suivi.data || []).find((x) => String(x.dateOperation || '').startsWith(jour)) || {};
      const b07 = Number(q(`SELECT COALESCE(SUM(qteMvt), 0) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${f}' AND typeMvt = '07' AND mvtdate = CURDATE() AND lg_EMPLACEMENT_ID = '${EMPL}'`));
      const b08 = Number(q(`SELECT COALESCE(SUM(qteMvt), 0) FROM hmvtproduit WHERE lg_FAMILLE_ID = '${f}' AND typeMvt = '08' AND mvtdate = CURDATE() AND lg_EMPLACEMENT_ID = '${EMPL}'`));
      const ecran = { ajust: ligne.qtyAjust, sortie: ligne.qtyAjustSortie, stockFinal: ligne.stockFinal };
      ok('Rapprochement suivi des mouvements = base (' + f + ') : ajustements du jour et stock final',
        Math.abs(Number(ligne.qtyAjust)) === Math.abs(b08) && Math.abs(Number(ligne.qtyAjustSortie)) === Math.abs(b07) && Number(ligne.stockFinal) === stock(f),
        JSON.stringify({ ecran, b07, b08, stock: stock(f) }));
    }

    /* ----- 4. refus ----- */
    const deux = await api(p, '../api/v1/annulation-stock/ajustement/' + a1, 'POST', { motifId: 'MAS_SAISIE' });
    ok('Deuxième annulation refusée, stock inchangé', deux.success === false && /déjà été annulé/.test(deux.msg) && stock(P1) === s0[P1] && traces(a1) === 1, JSON.stringify(deux));
    const surInv = await api(p, '../api/v1/annulation-stock/ajustement/' + inv, 'POST', { motifId: 'MAS_SAISIE' });
    ok('Annuler l\'inverse est refusé (« lui-même une annulation »)', surInv.success === false && /lui-même une annulation/.test(surInv.msg) && stock(P2) === s0[P2], JSON.stringify(surInv));
    const sansMotif = await api(p, '../api/v1/annulation-stock/ajustement/' + a1, 'POST', {});
    ok('Sans motif : refusé', sansMotif.success === false && sansMotif.code === 'MOTIF', JSON.stringify(sansMotif));

    const s3 = stock(P3);
    const a2 = await creerAjustement(p, [[P3, 5]], 'RAYON', true);
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 2, int_NUMBER = 2 WHERE lg_FAMILLE_ID = '${P3}' AND lg_EMPLACEMENT_ID = '${EMPL}'`);
    const m3 = mvts(P3);
    await ouvrirListe(p, a2);
    const r2 = await annulerParLEcran(p, a2, 'Opération en double');
    ok('Stock devenu insuffisant : refus « 2 en stock, il faudrait en retirer 5 », rien ne change', r2.avis.niveau === 'erreur' && /2 en stock, il faudrait en retirer 5/.test(r2.avis.texte)
      && stock(P3) === 2 && mvts(P3) === m3 && traces(a2) === 0 && !inverseDe(a2) && stock(P3) !== s3 + 5, JSON.stringify(r2.avis));
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${s3 + 5}, int_NUMBER = ${s3 + 5} WHERE lg_FAMILLE_ID = '${P3}' AND lg_EMPLACEMENT_ID = '${EMPL}'`);

    const a3 = await creerAjustement(p, [[P3, 1]], 'RAYON', false);
    const enCours = await api(p, '../api/v1/annulation-stock/ajustement/' + a3, 'POST', { motifId: 'MAS_SAISIE' });
    ok('Ajustement en cours : refusé (« se supprime »)', enCours.success === false && /en cours se supprime/.test(enCours.msg) && traces(a3) === 0, JSON.stringify(enCours));
    const lg3 = await ouvrirListe(p, a3);
    ok('Ajustement en cours : absent de la liste des clôturés (pas d\'icône)', !lg3.present || !lg3.annuler, JSON.stringify(lg3));
    const jsp = await p.evaluate(async (id) => (await fetch('../webservices/stockmanagement/ajustementmanagement/ws_transaction.jsp?mode=delete', { method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'lg_AJUSTEMENT_ID=' + encodeURIComponent(id) })).text(), a2);
    ok('Ancienne JSP : supprimer un ajustement clôturé est refusé, rien ne change', q(`SELECT str_STATUT FROM t_ajustement WHERE lg_AJUSTEMENT_ID = '${a2}'`) === 'enable' && stock(P3) === s3 + 5,
      jsp.replace(/\s+/g, ' ').slice(0, 200));

    /* ----- 5. reserve ----- */
    if (PR) {
      const rs0 = reserve(PR), ry0 = stock(PR);
      const a4 = await creerAjustement(p, [[PR, 4]], 'RESERVE', true);
      ok('Préparation : ajustement de la réserve (+4) clôturé', !!a4 && reserve(PR) === rs0 + 4 && stock(PR) === ry0, rs0 + '→' + reserve(PR));
      await ouvrirListe(p, a4);
      const r4 = await annulerParLEcran(p, a4, 'Erreur de saisie');
      ok('Réserve : annulation par l\'écran, la réserve revient, le rayon ne bouge pas', r4.avis.niveau === 'ok' && reserve(PR) === rs0 && stock(PR) === ry0 && traces(a4) === 1, JSON.stringify(r4.avis) + ' ' + reserve(PR));
    } else {
      ok('Réserve : aucun produit avec réserve à cet emplacement (cas non joué)', true);
    }

    /* ----- 5b. retour Codex du 08/12 (point 1) : deux lignes du meme produit (une par lot) ----- */
    if (PL && LOTS_PL.length === 2) {
      const sl0 = stock(PL);
      const a6 = await creerAjustement(p, [[PL, -2, LOTS_PL[0]], [PL, -3, LOTS_PL[1]]], 'RAYON', true);
      const nl = q(`SELECT COUNT(*) FROM t_ajustement_detail WHERE lg_AJUSTEMENT_ID = '${a6}'`);
      ok('Préparation : ajustement de 2 lignes du même produit (−2 et −3, deux lots)', nl === '2' && stock(PL) === sl0 - 5, nl + ' lignes, ' + sl0 + '→' + stock(PL));
      await ouvrirListe(p, a6);
      const r6 = await annulerParLEcran(p, a6, 'Erreur de saisie');
      const inv6 = inverseDe(a6);
      const chaine = lignes(q(`SELECT CONCAT_WS(':', h.qteMvt, h.qteDebut, h.qteFinale) FROM hmvtproduit h JOIN t_ajustement_detail d ON d.lg_AJUSTEMENTDETAIL_ID = h.pkey
        WHERE d.lg_AJUSTEMENT_ID = '${inv6}' ORDER BY h.qteDebut`));
      const attendu = [[2, 3], [3, 2]].map(([x, y]) => [`${x}:${sl0 - 5}:${sl0 - 5 + x}`, `${y}:${sl0 - 5 + x}:${sl0}`]);
      ok('Même produit sur 2 lignes : stock revenu (somme des deux lignes), mouvements chaînés (avant = après de la ligne précédente)',
        r6.avis.niveau === 'ok' && stock(PL) === sl0 && attendu.some((a) => a.join(' ') === chaine.join(' ')),
        sl0 + '→' + (sl0 - 5) + '→' + stock(PL) + ' ; ' + chaine.join(' ') + ' ; ' + JSON.stringify(r6.avis));
    } else {
      ok('Même produit sur 2 lignes : aucun produit avec 2 lots (cas non joué)', true);
    }

    /* ----- 6. sans le droit ----- */
    const a5 = await creerAjustement(p, [[P3, 1]], 'RAYON', true);
    await p.context().close();
    droit.retirer();
    p = await connecter();
    const lg5 = await ouvrirListe(p, a5);
    const sansDroit = await api(p, '../api/v1/annulation-stock/ajustement/' + a5, 'POST', { motifId: 'MAS_SAISIE' });
    ok('Sans le droit : pas d\'icône « Annuler », le serveur refuse', lg5.present && !lg5.annuler && sansDroit.success !== true && traces(a5) === 0, JSON.stringify(sansDroit).slice(0, 200));
    droit.remettre();
    ok('Aucune fenêtre surgissante, aucune erreur JavaScript', dialogues.length === 0 && err.length === 0, dialogues.concat(err).join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack);
  } finally {
    droit.remettre();
    try { retirer(); remettreStocks(); } catch (e) { console.log('Nettoyage : ' + e.message); }
    const restes = q(`SELECT COUNT(*) FROM t_ajustement WHERE lg_USER_ID = '${USER}' AND dt_CREATED >= '${DEBUT}'`);
    const stocks = TOUS.every((f) => q(`SELECT CONCAT(int_NUMBER_AVAILABLE, '|', int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '${EMPL}'`) === DEPART[f]);
    ok('Nettoyage : rien ne reste, stocks remis', restes === '0' && stocks, restes);
    await b.close();
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' PASS');
    process.exit(ko ? 1 : 0);
  }
})();
