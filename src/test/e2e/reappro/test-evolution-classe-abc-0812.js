/* PLAN DU 08/12, POINT 6 : suivre les changements de classe A / B / C.
 * « Un produit qui etait en A passe en B » : badge sur la fiche article, la suggestion (et la commande en cours) et
 * l'ecran Classification ABC ; fleche verte = montee, tiret noir gras = maintien, fleche rouge = descente.
 * Decisions : historique ecrit a chaque changement, par les deux voies (« Appliquer aux fiches » et reclassement
 * automatique) ; depart sans fleche ; colonnes « Évolution » et « Si appliqué » (pale, compteur) ; un produit classe sans
 * vente sur la periode passe en C au reclassement automatique.
 *
 * Jeu d'essai (base de test) : la classification du trimestre (quantite) est lue, puis quatre produits recoivent une
 * classe enregistree choisie : P_MONTE (calculee A, enregistree C), P_DESC (calculee C, enregistree A), P_MAINT
 * (calculee B, enregistree B), P_NOUV (calculee A, sans classe). Trois fiches E2EABC sans vente : A active, C active,
 * A desactivee. Toutes les classes de la base sont sauvegardees avant et remises a la fin.
 * Parcours (1280×600, clics) : Classification ABC (periode, Rechercher, recherche par CIP, Appliquer aux fiches) ;
 * Fiche Article (icone Détail) ; Suggestion et Commande en cours ouvertes par leur liste ; reclassement automatique.
 * Lancement seul : node src/test/e2e/reappro/test-evolution-classe-abc-0812.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const V = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r/g, '').replace(/\n$/, '');
const lignes = (s) => { const t = q(s); return t ? t.split('\n') : []; };
const memes = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const nb = (n) => Number(n).toLocaleString('fr-FR').replace(/\s/g, ' ');

const M = 'E2EABC';
const SAUVE = 'e2e_abc_sauvegarde_0812';
const SUGG = M + '-SUGG', REF = M + '-REF', CMD = M + '-CMD';
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MOIS_COURANT = MOIS[new Date().getMonth()];
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const PARAMS = ['ABC_AUTO_RECLASS', 'ABC_LAST_RECLASS_DATE', 'ABC_LAST_RECLASS_INFO'];
const fr = (d) => d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4);

/* classe enregistree de chaque produit : lettre du code de t_classe_abc, '' sans classe */
const classes = () => new Map(lignes(`SELECT f.lg_FAMILLE_ID, IFNULL(c.str_CODE, '') FROM t_famille f LEFT JOIN t_classe_abc c ON c.lg_CLASSE_ABC_ID = f.lg_CLASSE_ABC_ID`).map((l) => l.split('\t')));
const histoMax = () => Number(q('SELECT IFNULL(MAX(id), 0) FROM t_famille_classe_abc_histo'));
const histoDepuis = (h) => lignes(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, str_CLASSE_AVANT, str_CLASSE_APRES, str_ORIGINE, IFNULL(lg_USER_ID, '-'), DATE_FORMAT(dt_CHANGEMENT, '%Y-%m-%d %H:%i:%s')) FROM t_famille_classe_abc_histo WHERE id > ${h} ORDER BY lg_FAMILLE_ID, id`);

function sauvegarder() {
  q(`DROP TABLE IF EXISTS ${SAUVE}; CREATE TABLE ${SAUVE} AS SELECT lg_FAMILLE_ID, lg_CLASSE_ABC_ID, dt_UPDATED_CLASSE_ABC FROM t_famille;
     DROP TABLE IF EXISTS ${SAUVE}_p; CREATE TABLE ${SAUVE}_p AS SELECT * FROM t_parameters WHERE str_KEY IN (${PARAMS.map((x) => `'${x}'`).join(',')});`);
}
/* le declencheur de t_famille copie chaque mise a jour dans t_famille_history : les lignes nees du test sont retirees */
const famHistoMax = () => Number(q('SELECT IFNULL(MAX(lg_ID), 0) FROM t_famille_history'));
function nettoyer(h0, fh0) {
  q(`SET FOREIGN_KEY_CHECKS = 0;
     DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}';
     DELETE FROM t_disponibilite_produit WHERE lg_SOURCE_ID IN ('${SUGG}', '${CMD}');
     DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${CMD}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${CMD}';
     DELETE FROM t_famille_classe_abc_histo WHERE lg_FAMILLE_ID LIKE '${M}-%'${h0 !== undefined ? ` OR id > ${h0}` : ''};
     DELETE FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}-%';
     SET FOREIGN_KEY_CHECKS = 1;`);
  if (q(`SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${SAUVE}'`) === '1') {
    q(`UPDATE t_famille f JOIN ${SAUVE} s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID SET f.lg_CLASSE_ABC_ID = s.lg_CLASSE_ABC_ID, f.dt_UPDATED_CLASSE_ABC = s.dt_UPDATED_CLASSE_ABC
         WHERE NOT (f.lg_CLASSE_ABC_ID <=> s.lg_CLASSE_ABC_ID) OR NOT (f.dt_UPDATED_CLASSE_ABC <=> s.dt_UPDATED_CLASSE_ABC);
       DELETE FROM t_parameters WHERE str_KEY IN (${PARAMS.map((x) => `'${x}'`).join(',')});
       INSERT INTO t_parameters SELECT * FROM ${SAUVE}_p;`);
  }
  if (fh0 !== undefined) { q(`DELETE FROM t_famille_history WHERE lg_ID > ${fh0}`); }
}

(async () => {
  let h0, fh0, b = null, etape = 'preparation';
  const err = [];
  try {
    h0 = histoMax();
    fh0 = famHistoMax();
    ok('Précondition : table d\'historique des classes présente, utilisateur d\'essai', h0 >= 0 && USER, h0 + ' / ' + USER);
    nettoyer();
    sauvegarder();
    const avant0 = q(`SELECT CONCAT(COUNT(*), '/', SUM(lg_CLASSE_ABC_ID IS NOT NULL)) FROM t_famille`);
    const derniere = q("SELECT DATE(MAX(dt_UPDATED)) FROM t_preenregistrement WHERE str_STATUT = 'is_Closed'");
    const du = q(`SELECT DATE_SUB('${derniere}', INTERVAL 91 DAY)`);

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await require('../support/question-nettoyage-suggestion').garder(p);
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* classification calculee (lecture de l'oracle : la grille entiere, procedure de la base) */
    const calcul = () => p.evaluate(async ([d, a]) => (await (await fetch('../api/v1/articles/abc?type=QTY&classe=ALL&limit=0&dtStart=' + d + '&dtEnd=' + a)).json()).data, [du, derniere]);
    let calc = await calcul();
    const calcDe = new Map();
    calc.forEach((r) => { if (r.produitId && !calcDe.has(r.produitId)) { calcDe.set(r.produitId, r.classe); } });
    const avecStock = new Set(lignes(`SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'
      WHERE f.str_STATUT = 'enable' AND f.int_CIP REGEXP '^[0-9]{6,13}$' AND (SELECT COUNT(*) FROM t_famille_stock y WHERE y.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND y.lg_EMPLACEMENT_ID = '1') = 1`));
    const pris = [];
    const choisir = (c) => { const r = calc.find((x) => x.classe === c && avecStock.has(x.produitId) && !pris.includes(x.produitId) && x.cip); pris.push(r.produitId); return r; };
    const P = { MONTE: choisir('A'), DESC: choisir('C'), MAINT: choisir('B'), NOUV: choisir('A') };
    const POSE = { MONTE: 'C', DESC: 'A', MAINT: 'B', NOUV: null };
    q(Object.keys(P).map((k) => `UPDATE t_famille SET lg_CLASSE_ABC_ID = ${POSE[k] ? `'ABC_CLASSE_${POSE[k]}'` : 'NULL'} WHERE lg_FAMILLE_ID = '${P[k].produitId}';`).join('\n'));
    /* fiches sans vente pour le reclassement automatique */
    const MODELE = P.MAINT.produitId;
    q(['1:A:enable', '2:C:enable', '3:A:disable'].map((x) => { const [k, c, st] = x.split(':');
      return `DROP TEMPORARY TABLE IF EXISTS e2e_f; CREATE TEMPORARY TABLE e2e_f AS SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${MODELE}';
        UPDATE e2e_f SET lg_FAMILLE_ID = '${M}-${k}', int_CIP = CONCAT('99', '${k}', LPAD(FLOOR(RAND() * 9999), 4, '0')), int_EAN13 = NULL, str_NAME = 'E2E ABC ${k}', str_DESCRIPTION = 'E2E ABC ${k}',
          str_STATUT = '${st}', lg_CLASSE_ABC_ID = 'ABC_CLASSE_${c}', dt_UPDATED_CLASSE_ABC = NOW() - INTERVAL 40 DAY;
        INSERT INTO t_famille SELECT * FROM e2e_f;`; }).join('\n'));
    ok('Jeu d\'essai : 4 produits classés au trimestre (calculées A, C, B, A ; enregistrées C, A, B, aucune), 3 fiches sans vente',
      Object.values(P).every(Boolean) && q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}-%'`) === '3',
      Object.entries(P).map(([k, r]) => k + '=' + r.cip + ':' + r.classe).join(' '));

    /* ---------- 1. ecran Classification ABC, avant application ---------- */
    etape = 'ecran ABC';
    const m = await p.evaluate(() => { let r = null; const nu = (t) => String(t || '').replace(/<[^>]*>/g, '').trim();
      Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (!r && n.get('id') === 'abcmanager') { r = { entree: nu(n.get('text')), parent: nu(n.parentNode && n.parentNode.get('text')) }; } }); return r; });
    await V.ouvrirMenu(p, m.parent, m.entree);
    await p.waitForFunction(() => Ext.ComponentQuery.query('abcmanager').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await p.waitForTimeout(800);
    await V.saisir(p, 'abcmanager #dtStart', fr(du));
    await V.saisir(p, 'abcmanager #dtEnd', fr(derniere));
    const grille = 'abcmanager gridpanel[store]';
    const attendreGrille = () => p.waitForFunction((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x && !x.getStore().isLoading() && x.getStore().getProxy().getReader().rawData; }, grille, { timeout: 180000 });
    const rechercher = async (texte) => {
      await V.saisir(p, 'abcmanager #searchField', texte);
      await V.cliquer(p, 'abcmanager #rechercher');
      await p.waitForTimeout(300);
      await attendreGrille();
      await p.waitForFunction(() => !Ext.ComponentQuery.query('abcmanager')[0].getEl().dom.querySelector('.abc-evo-place'), null, { timeout: 20000 }).catch(() => {});
      await p.waitForTimeout(400);
    };
    /* cellules telles qu'affichees pour un produit : Evolution, Si applique */
    const cellules = (id) => p.evaluate(([g, i]) => {
      const x = Ext.ComponentQuery.query(g)[0], idx = x.getStore().findExact('produitId', i);
      if (idx < 0) { return null; }
      const n = x.getView().getNode(idx), td = (it) => { const c = x.down('#' + it); return c ? n.querySelector('.x-grid-cell-' + c.getItemId()) : null; };
      const lire = (c, sel) => { const e = c && c.querySelector(sel); return e ? { sens: e.getAttribute('data-abc-sens'), texte: e.textContent.replace(/\s+/g, ' ').trim(),
        couleur: getComputedStyle(e).color, gras: Number(getComputedStyle(e).fontWeight) >= 600 } : null; };
      return { evolution: lire(td('colEvolutionAbc'), '.abc-evo'), si: lire(td('colSiApplique'), '.abc-si-applique'), place: !!n.querySelector('.abc-evo-place') };
    }, [grille, id]);
    await rechercher('');
    const S0 = classes();
    const ordre = (a, c) => (!a || !c ? '' : a === c ? 'maintien' : c < a ? 'monte' : 'descend');
    let monte = 0, descend = 0;
    calcDe.forEach((c, id) => { const s = ordre(S0.get(id) || '', c); if (s === 'monte') { monte++; } else if (s === 'descend') { descend++; } });
    const compteur = await p.evaluate(() => { const e = document.querySelector('.abc-compteur-si-applique'); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; });
    ok('1. Compteur « Si appliqué » = base (classe enregistrée) comparée au calcul, sur toute la liste', compteur === `· Si appliqué aux fiches : ↑ ${nb(monte)} en classe supérieure, ↓ ${nb(descend)} en classe inférieure` /* libelle du plan du 11/12, point 3 */, compteur + ' / attendu ' + monte + ' / ' + descend);
    const attenduSi = { MONTE: ['monte', '↑ C → A'], DESC: ['descend', '↓ A → C'], MAINT: ['maintien', '— B'], NOUV: null };
    for (const k of Object.keys(P)) {
      await rechercher(P[k].cip);
      const c = await cellules(P[k].produitId);
      const a = attenduSi[k];
      ok(`1. ${k} : « Si appliqué » ${a ? a[1] : 'vide (pas de classe enregistrée)'}, pâle ; aucune évolution encore`, c && (a ? c.si && c.si.sens === a[0] && c.si.texte === a[1] && !c.si.gras : !c.si) && !c.evolution && !c.place, JSON.stringify(c));
    }

    /* ---------- 2. Appliquer aux fiches ---------- */
    etape = 'appliquer';
    await rechercher('');
    const h1 = histoMax();
    const S1 = classes();
    await V.cliquer(p, 'abcmanager #appliquer');
    await p.waitForFunction(() => Ext.MessageBox.isVisible(), null, { timeout: 10000 });
    await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.yes.id));
    await p.waitForFunction(() => Ext.MessageBox.isVisible() && /appliquées sur/.test(Ext.MessageBox.msg.getEl ? Ext.MessageBox.msg.getEl().dom.textContent : ''), null, { timeout: 600000 });
    await p.click('#' + await p.evaluate(() => Ext.MessageBox.msgButtons.ok.id));
    await attendreGrille();
    const S1b = classes();
    const dates = new Map(lignes(`SELECT lg_FAMILLE_ID, DATE_FORMAT(dt_UPDATED_CLASSE_ABC, '%Y-%m-%d %H:%i:%s') FROM t_famille WHERE lg_FAMILLE_ID IN (${Object.values(P).map((r) => `'${r.produitId}'`).join(',')})`).map((l) => l.split('\t')));
    const attendu1 = [];
    calcDe.forEach((c, id) => { if (c && (S1.get(id) || '') !== c) { attendu1.push([id, S1.get(id) || '', c, 'APPLIQUER', USER].join('|')); } });
    attendu1.sort();
    const vu1 = histoDepuis(h1).map((l) => l.split('|').slice(0, 5).join('|'));
    ok('2. Bilan : une ligne d\'historique par produit qui change (ou reçoit sa première classe), ni plus ni moins, origine APPLIQUER, utilisateur', memes(vu1, attendu1), vu1.length + ' / ' + attendu1.length + ' ' + JSON.stringify(vu1.filter((x) => !attendu1.includes(x)).slice(0, 3)) + JSON.stringify(attendu1.filter((x) => !vu1.includes(x)).slice(0, 3)));
    ok('2. Bilan : classe enregistrée = classe calculée pour chaque produit classé ; les autres inchangées', [...calcDe].every(([id, c]) => !c || S1b.get(id) === c)
      && [...S1].every(([id, c]) => calcDe.has(id) || S1b.get(id) === c));
    const hP = histoDepuis(h1).filter((l) => Object.values(P).some((r) => l.startsWith(r.produitId + '|')));
    ok('2. Bilan : la ligne d\'historique et la fiche portent la même date (même écriture)', hP.length === 3 && hP.every((l) => { const [id, , , , , d] = l.split('|'); return dates.get(id) === d; }), JSON.stringify(hP) + JSON.stringify([...dates]));
    const attenduEvo = { MONTE: ['monte', '↑ C → A (' + MOIS_COURANT + ')', 'rgb(23, 122, 23)'], DESC: ['descend', '↓ A → C (' + MOIS_COURANT + ')', 'rgb(198, 40, 40)'],
      MAINT: ['maintien', '— B maintenue', 'rgb(0, 0, 0)'], NOUV: null };
    for (const k of Object.keys(P)) {
      await rechercher(P[k].cip);
      const c = await cellules(P[k].produitId);
      const a = attenduEvo[k];
      ok(`2. ${k} : « Évolution » ${a ? a[1] + ' (couleur ' + a[2] + ', gras)' : 'vide (première classe : départ sans flèche)'} ; « Si appliqué » = maintien`,
        c && (a ? c.evolution && c.evolution.sens === a[0] && c.evolution.texte === a[1] && c.evolution.couleur === a[2] && c.evolution.gras : !c.evolution) && c.si && c.si.sens === 'maintien' && !c.place, JSON.stringify(c));
    }

    /* ---------- 3. fiche article ---------- */
    etape = 'fiche article';
    await V.ouvrirMenu(p, 'GESTION DU STOCK', 'Fiche Article');
    await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager')[0] && Ext.ComponentQuery.query('famillemanager')[0].rendered, null, { timeout: 60000 });
    await p.waitForTimeout(1200);
    for (const k of ['MONTE', 'DESC', 'MAINT', 'NOUV']) {
      const r = P[k];
      await V.cliquer(p, '#rechecher'); await p.keyboard.press('Control+A'); await p.keyboard.type(r.cip, { delay: 20 }); await p.keyboard.press('Enter');
      await p.waitForFunction((x) => { const g = Ext.ComponentQuery.query('famillemanager')[0]; return !g.getStore().isLoading() && g.getStore().findExact('lg_FAMILLE_ID', x) >= 0; }, r.produitId, { timeout: 60000 });
      await p.waitForTimeout(500);
      /* action « Détail sur l'article » : icône de la ligne si elle est affichée, sinon menu « Autres actions » */
      const rangeeFiche = p.locator('.x-grid-row').filter({ visible: true, hasText: r.cip }).first();
      const icone = rangeeFiche.locator("img[data-qtip=\"Détail sur l'article\"]");
      if (await icone.count() && await icone.first().isVisible()) {
        await icone.first().click();
      } else {
        await rangeeFiche.locator('img[data-qtip="Autres actions"]').click();
        const entree = p.locator('.x-menu-item').filter({ visible: true, hasText: "Détail sur l'article" }).first();
        await entree.waitFor({ timeout: 10000 });
        await entree.click();
      }
      await p.waitForFunction((c) => { const f = Ext.getCmp('int_CIP'); return f && f.isVisible(true) && String(f.getValue()) === c; }, r.cip, { timeout: 30000 });
      await p.waitForTimeout(2000);
      const f = await p.evaluate(() => { const c = Ext.getCmp('classe_abc_evolution_detail'), l = Ext.getCmp('classe_abc_detail');
        const e = c && c.isVisible(true) ? c.getEl().dom.querySelector('.abc-evo') : null;
        return { lettre: l ? String(l.getValue()) : null, visible: !!(c && c.isVisible(true)), sens: e ? e.getAttribute('data-abc-sens') : null, texte: e ? e.textContent.replace(/\s+/g, ' ').trim() : '', couleur: e ? getComputedStyle(e).color : '' }; });
      const a = attenduEvo[k];
      ok(`3. Fiche ${k} : classe ${calcDe.get(r.produitId)} et badge ${a ? a[1] : 'absent'} = écran ABC = base`, f.lettre === calcDe.get(r.produitId)
        && (a ? f.visible && f.sens === a[0] && f.texte === a[1] && f.couleur === a[2] : !f.visible), JSON.stringify(f));
      await p.keyboard.press('Escape');
      const ferme = await p.waitForFunction(() => { const f = Ext.getCmp('int_CIP'); return !f || !f.isVisible(true); }, null, { timeout: 5000 }).then(() => true, () => false);
      if (!ferme) {
        const outil = await p.evaluate(() => { const w = Ext.getCmp('int_CIP').up('window'), t = w && w.down('tool[type=close]'); return t ? t.getId() : null; });
        await p.click('#' + outil);
        await p.waitForFunction(() => { const f = Ext.getCmp('int_CIP'); return !f || !f.isVisible(true); }, null, { timeout: 10000 });
      }
      await p.waitForTimeout(400);
    }

    /* ---------- 4. suggestion et commande en cours ---------- */
    etape = 'suggestion';
    const G = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY str_LIBELLE LIMIT 1");
    const PS = ['MONTE', 'DESC', 'MAINT', 'NOUV'];
    q(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${SUGG}', '${REF}', '${G}', 'is_Process', NOW(), NOW());
      INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg) VALUES `
      + PS.map((k, i) => `('${M}-L${i}', '${SUGG}', '${G}', '${P[k].produitId}', ${[1, 3, 0, 7][i]}, 100, 150, 100, NOW(), NOW(), 'is_Process', 0)`).join(',') + `;
      INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)
        VALUES ('${CMD}', '${CMD}', 4, '${G}', '${USER}', 'is_Process', NOW(), NOW(), 0, 0, 0);
      INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES `
      + PS.map((k, i) => `('${M}-O${i}', '${CMD}', '${P[k].produitId}', '${G}', ${[2, 1, 5, 4][i]}, 0, 'is_Process', NOW(), NOW())`).join(',') + ';');
    const badgesGrille = (g, champ) => p.evaluate(([gr, ch]) => { const x = Ext.getCmp(gr), col = x.columns.find((c) => c.dataIndex === ch);
      return x.getStore().getRange().map((r, i) => { const td = x.getView().getNode(i).querySelector('.x-grid-cell-' + col.getItemId()), e = td.querySelector('.abc-evo'), c = td.querySelector('.classe-abc');
        return { id: r.get('lg_FAMILLE_ID'), classe: c ? c.getAttribute('data-classe-abc') : '', sens: e ? e.getAttribute('data-abc-sens') : '', signe: e ? e.textContent.trim() : '', info: e ? e.getAttribute('data-qtip') : '', place: !!td.querySelector('.abc-evo-place') }; }); }, [g, champ]);
    const attenduGrille = (k) => ({ id: P[k].produitId, classe: calcDe.get(P[k].produitId), sens: attenduEvo[k] ? attenduEvo[k][0] : '', signe: attenduEvo[k] ? attenduEvo[k][1][0] : '' });
    const compare = (vu) => PS.map((k) => { const a = attenduGrille(k), v = vu.find((x) => x.id === a.id); return v && v.classe === a.classe && v.sens === a.sens && v.signe === a.signe && !v.place && (a.sens ? /reclassement|écran ABC|maintenue/.test(v.info) : true) ? null : k + ' ' + JSON.stringify(v); }).filter(Boolean);
    await V.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Suggestion de reappro.');
    await p.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
    await p.waitForTimeout(800);
    await V.cliquer(p, '#rechecher'); await p.keyboard.press('Control+A'); await p.keyboard.type(REF, { delay: 20 }); await p.keyboard.press('Enter');
    let rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: REF }).first();
    await rangee.waitFor({ timeout: 30000 });
    await rangee.locator('[data-qtip="Modifier"]').first().click({ timeout: 10000 });
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelSuggestionID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() === 4; }, null, { timeout: 60000 });
    await p.waitForFunction(() => !document.querySelector('#gridpanelSuggestionID .abc-evo-place'), null, { timeout: 15000 }).catch(() => {});
    const vuS = await badgesGrille('gridpanelSuggestionID', 'str_FAMILLE_NAME');
    ok('4. Suggestion : classe et badge (signe, info-bulle) de chaque ligne = écran ABC = base', vuS.length === 4 && compare(vuS).length === 0, JSON.stringify(compare(vuS)) + JSON.stringify(vuS));
    etape = 'commande';
    await V.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Commande en cours');
    await p.waitForFunction(() => Ext.getCmp('OderGrid') && Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true), null, { timeout: 60000 });
    await V.cliquer(p, '#rechecher'); await p.keyboard.press('Control+A'); await p.keyboard.type(CMD, { delay: 20 }); await p.keyboard.press('Enter');
    rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: CMD }).first();
    await rangee.waitFor({ timeout: 30000 });
    await rangee.locator('[data-qtip="Modifier"]').first().click({ timeout: 10000 });
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelID'); return g && g.isVisible(true) && !g.getStore().isLoading() && g.getStore().getCount() === 4; }, null, { timeout: 60000 });
    await p.waitForFunction(() => !document.querySelector('#gridpanelID .abc-evo-place'), null, { timeout: 15000 }).catch(() => {});
    const vuC = await badgesGrille('gridpanelID', 'lg_FAMILLE_NAME');
    ok('4. Commande en cours : classe et badge de chaque ligne = écran ABC = base', vuC.length === 4 && compare(vuC).length === 0, JSON.stringify(compare(vuC)) + JSON.stringify(vuC));

    /* ---------- 5. reclassement automatique (12 mois, toute la pharmacie) ---------- */
    etape = 'reclassement automatique';
    q(`UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = 'ABC_AUTO_RECLASS'; DELETE FROM t_parameters WHERE str_KEY = 'ABC_LAST_RECLASS_DATE';`);
    const h2 = histoMax();
    const S2 = classes();
    const t0 = Date.now();
    const auto = await p.evaluate(async () => (await (await fetch('../api/v1/articles/abc/auto-reclassify', { method: 'POST' })).json()));
    const S3 = classes();
    const attendu2 = [];
    S3.forEach((c, id) => { if (c && (S2.get(id) || '') !== c) { attendu2.push([id, S2.get(id) || '', c, 'AUTO', '-'].join('|')); } });
    attendu2.sort();
    const vu2 = histoDepuis(h2).map((l) => l.split('|').slice(0, 5).join('|'));
    ok('5. Reclassement automatique complet (' + Math.round((Date.now() - t0) / 1000) + ' s)', auto.success && auto.statut === 'OK' && auto.total > 0, JSON.stringify(auto));
    ok('5. Bilan : une ligne AUTO par produit dont la classe change, ni plus ni moins', memes(vu2, attendu2), vu2.length + ' / ' + attendu2.length);
    ok('5. Fiche active classée A sans vente : passée en C, flèche rouge (historique A → C)', S3.get(M + '-1') === 'C' && vu2.includes(M + '-1|A|C|AUTO|-'));
    ok('5. Fiche active déjà en C sans vente : inchangée, aucune ligne ; fiche désactivée classée A : inchangée', S3.get(M + '-2') === 'C' && S3.get(M + '-3') === 'A'
      && !vu2.some((l) => l.startsWith(M + '-2|') || l.startsWith(M + '-3|')));
    ok('5. Compte rendu : « sansVenteEnC » annoncé et ≥ 1', auto.sansVenteEnC >= 1 && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'ABC_LAST_RECLASS_INFO'").includes('sansVenteEnC=' + auto.sansVenteEnC), auto.sansVenteEnC);
    const evo1 = await p.evaluate(async (id) => (await (await fetch('../api/v1/articles/abc/evolutions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: [id] }) })).json()).data[id], M + '-1');
    ok('5. Évolution de la fiche passée en C : descente « A → C »', evo1 && evo1.sens === 'descend' && evo1.texte === 'A → C (' + MOIS_COURANT + ')', JSON.stringify(evo1));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
    await ctx.close();
  } catch (e) {
    ok('Parcours sans exception', false, etape + ' : ' + (e.stack || e.message).slice(0, 600));
  } finally {
    try {
      nettoyer(h0, fh0);
      const diff = q(`SELECT COUNT(*) FROM t_famille f JOIN ${SAUVE} s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID WHERE NOT (f.lg_CLASSE_ABC_ID <=> s.lg_CLASSE_ABC_ID) OR NOT (f.dt_UPDATED_CLASSE_ABC <=> s.dt_UPDATED_CLASSE_ABC)`);
      ok('Bilan final : classes et dates de toutes les fiches remises, historique et données d\'essai retirés', diff === '0' && histoMax() <= h0 && famHistoMax() <= fh0
        && q(`SELECT COUNT(*) FROM t_famille WHERE lg_FAMILLE_ID LIKE '${M}-%'`) === '0' && q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${SUGG}'`) === '0', diff);
      q(`DROP TABLE IF EXISTS ${SAUVE}; DROP TABLE IF EXISTS ${SAUVE}_p;`);
    } catch (x) { ok('Remise en état', false, x.message); }
    if (b) { await b.close(); }
    const n = res.filter((r) => r.c).length;
    console.log(n + '/' + res.length + (n === res.length ? ' OK' : ' ECHEC'));
    process.exit(n === res.length ? 0 : 1);
  }
})();
