/* VALIDATEUR DE PRODUCTION : DECONDITIONNEMENT MANUEL DEPUIS LA FICHE ARTICLE, par le vrai ecran.
 *
 * Parcours : menu GESTION DU STOCK > Fiche Article (volet du menu), CIP de la boite tape dans la recherche + Entree,
 * action « Déconditionner l'article » de la ligne de la boite (icone, ou menu « ... » selon le parametrage),
 * nombre de boites tape dans la fenetre, « Enregistrer ».
 * Jeu d'essai : une boite qui a un seul article detail (N details par boite), boite au stock 5, detail au stock 2,
 * aucun mouvement du jour sur l'un ou l'autre avant le test.
 * Cas, dans l'ordre : 1 boite, 3 boites, 0, lettres « abc », 5 boites alors qu'il en reste 1 (plus que le stock),
 * puis 1 boite (exactement le stock restant).
 * Attendu pour un deconditionnement accepte (BILAN avant / apres, ni plus ni moins) : boite − n, detail + n × N ; un
 * mouvement 06 sur la boite (n, avant → avant − n) et un 05 sur le detail (n × N, avant → avant + n × N) ; deux
 * lignes t_deconditionnement (n et n × N) ; rien d'autre.
 * Attendu pour 0, lettres et plus que le stock : refus annonce (jamais « Le produit a été détaillé »), rien d'ecrit.
 * RAPPROCHEMENT : la fiche (colonne Stock de la liste) et le « Suivi de cet article » du jour (stock final,
 * « Décond Boite CH », « Décond. Detail ») = base.
 * Base de travail seulement. Tout est retire a la fin, meme en cas d'erreur : stocks et reglage « suggerable » remis,
 * mouvements, deconditionnements, journal, notifications, mouvements du jour et suggestions des deux articles.
 * Lancement seul : node src/test/e2e/validateur/test-deconditionnement-fiche.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).replace(/\s+/g, ' ').slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);

/* boite (CIP unique) a un seul article detail actif, 3 a 50 details par boite, une seule ligne de stock chacun, aucun
   mouvement du jour (ni hmvtproduit, ni t_mouvement, ni t_mouvement_snapshot) */
const sansJour = (x) => `NOT EXISTS (SELECT 1 FROM hmvtproduit h WHERE h.lg_FAMILLE_ID = ${x} AND h.mvtdate = CURDATE())`
  + ` AND NOT EXISTS (SELECT 1 FROM t_mouvement m WHERE m.lg_FAMILLE_ID = ${x} AND m.dt_DAY = CURDATE())`
  + ` AND NOT EXISTS (SELECT 1 FROM t_mouvement_snapshot s WHERE s.lg_FAMILLE_ID = ${x} AND s.dt_DAY = CURDATE())`
  + ` AND (SELECT COUNT(*) FROM t_famille_stock k WHERE k.lg_FAMILLE_ID = ${x}) = 1`;
const [P, PCIP, D, DCIP, NS] = q("SELECT CONCAT_WS('|', p.lg_FAMILLE_ID, p.int_CIP, f.lg_FAMILLE_ID, f.int_CIP, p.int_NUMBERDETAIL) FROM t_famille f"
  + " JOIN t_famille p ON p.lg_FAMILLE_ID = f.lg_FAMILLE_PARENT_ID"
  + " JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " JOIN t_famille_stock sp ON sp.lg_FAMILLE_ID = p.lg_FAMILLE_ID AND sp.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND p.str_STATUT = 'enable' AND f.bool_DECONDITIONNE = 1 AND COALESCE(p.bool_DECONDITIONNE, 0) = 0"
  + " AND p.bool_DECONDITIONNE_EXIST = 1 AND p.int_NUMBERDETAIL BETWEEN 3 AND 50 AND p.int_CIP REGEXP '^[0-9]{7,13}$'"
  + " AND (SELECT COUNT(*) FROM t_famille g WHERE g.int_CIP = p.int_CIP) = 1"
  + " AND (SELECT COUNT(*) FROM t_famille g WHERE g.lg_FAMILLE_PARENT_ID = p.lg_FAMILLE_ID) = 1"
  + ` AND ${sansJour('p.lg_FAMILLE_ID')} AND ${sansJour('f.lg_FAMILLE_ID')}`
  + " ORDER BY p.int_NUMBERDETAIL DESC, p.str_NAME LIMIT 1").split('|');
const N = parseInt(NS, 10);
const ligneStock = (f) => q(`SELECT CONCAT_WS('|', int_NUMBER_AVAILABLE, int_NUMBER) FROM t_famille_stock WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1'`);
const ORIGINE = { p: ligneStock(P), d: ligneStock(D), sugg: q(`SELECT IFNULL(bool_SUGGERABLE, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '${P}'`) };
const stock = (f) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1'`));
/* mouvements d'un article ecrits depuis t : type/quantite/avant/apres */
const mvts = (f, t) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', typeMvt, qteMvt, qteDebut, qteFinale) ORDER BY createdAt, typeMvt SEPARATOR ' ; '), 'aucun')`
  + ` FROM hmvtproduit WHERE lg_FAMILLE_ID = '${f}' AND createdAt >= '${t}'`);
const decs = (t) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(IF(lg_FAMILLE_ID = '${P}', 'boite', 'detail'), ':', int_NUMBER) ORDER BY lg_FAMILLE_ID = '${P}' DESC SEPARATOR ' ; '), 'aucun')`
  + ` FROM t_deconditionnement WHERE lg_FAMILLE_ID IN ('${P}', '${D}') AND dt_CREATED >= '${t}'`);
const maintenant = () => q('SELECT NOW()');

function retirer() {
  exec(`DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN ('${P}', '${D}') AND createdAt >= '${DEBUT}';`
    + `DELETE FROM t_deconditionnement WHERE lg_FAMILLE_ID IN ('${P}', '${D}') AND dt_CREATED >= '${DEBUT}';`
    + `DELETE FROM t_mouvement WHERE lg_FAMILLE_ID IN ('${P}', '${D}') AND dt_DAY = CURDATE() AND dt_CREATED >= '${DEBUT}';`
    + `DELETE FROM t_mouvement_snapshot WHERE lg_FAMILLE_ID IN ('${P}', '${D}') AND dt_DAY = CURDATE() AND dt_CREATED >= '${DEBUT}';`
    + `DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ADMIN}' AND str_TYPE_LOG IN ('${PCIP}', '${DCIP}');`
    + `DELETE FROM notification_client WHERE notification_id IN (SELECT id FROM notification WHERE created_at >= '${DEBUT}' AND entity_ref IN ('${P}', '${D}'));`
    + `DELETE FROM notification WHERE created_at >= '${DEBUT}' AND entity_ref IN ('${P}', '${D}');`
    + `DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN ('${P}', '${D}') AND dt_CREATED >= '${DEBUT}';`);
  for (const [f, o] of [[P, ORIGINE.p], [D, ORIGINE.d]]) {
    const [a, b] = o.split('|');
    exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ${a}, int_NUMBER = ${b} WHERE lg_FAMILLE_ID = '${f}' AND lg_EMPLACEMENT_ID = '1'`);
  }
  exec(`UPDATE t_famille SET bool_SUGGERABLE = ${ORIGINE.sugg} WHERE lg_FAMILLE_ID = '${P}'`);
}
let nettoye = false;
process.on('exit', () => { if (!nettoye && P) { try { retirer(); } catch (e) { /* rien */ } } });

(async () => {
  ok('Précondition : une boîte de ' + N + ' détails et son détail, sans mouvement du jour', !!P && !!D && N >= 3, PCIP + ' -> ' + DCIP);
  /* la boite ne declenche pas de suggestion de commande pendant le test (reglage remis a la fin) */
  exec(`UPDATE t_famille SET bool_SUGGERABLE = 0 WHERE lg_FAMILLE_ID = '${P}'`);
  exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 5, int_NUMBER = 5 WHERE lg_FAMILLE_ID = '${P}' AND lg_EMPLACEMENT_ID = '1';`
    + `UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 2, int_NUMBER = 2 WHERE lg_FAMILLE_ID = '${D}' AND lg_EMPLACEMENT_ID = '1';`);
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1600, height: 950 } });
    const p = await ctx.newPage();
    ctx.on('page', (pop) => { if (pop !== p) { pop.close().catch(() => {}); } });
    p.on('pageerror', (e) => err.push(e.message));
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const masquer = p.locator('text=Masquer').filter({ visible: true }).first();
    if (await masquer.count()) { await masquer.click().catch(() => {}); }
    const messages = () => p.evaluate(() => Ext.ComponentQuery.query('messagebox').filter((x) => x.isVisible()).map((x) => x.el.dom.innerText)
      .filter((t) => !/patienter/i.test(t)).join(' | ').replace(/\s+/g, ' ').trim());
    const fermerMessages = async () => {
      for (let i = 0; i < 3; i++) {
        const fait = await p.evaluate(() => { const box = Ext.ComponentQuery.query('messagebox').filter((x) => x.isVisible())[0]; if (!box) { return false; }
          const bt = ['ok', 'no', 'cancel'].map((k) => box.down('button[itemId=' + k + ']')).find((x) => x && x.isVisible()); if (bt) { bt.btnEl.dom.click(); } return !!bt; });
        if (!fait) { break; }
        await p.waitForTimeout(400);
      }
    };

    /* menu GESTION DU STOCK > Fiche Article, par le volet (libelles lus dans l'arbre du menu) */
    const lib = await p.evaluate(() => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode()
      .cascadeBy((n) => { if (!r && n.get('id') === 'famillemanager' && n.parentNode) { r = [n.parentNode.get('text'), n.get('text')]; } }); return r; });
    ok('Menu de la fiche article présent', !!lib, JSON.stringify(lib));
    await vues.ouvrirMenu(p, lib[0], lib[1]);
    await p.waitForTimeout(800);
    if (await p.locator('.prestige-nav .x-grid-row').filter({ visible: true }).count() > 0) { await p.mouse.click(1000, 33); }
    await p.waitForFunction(() => Ext.ComponentQuery.query('famillemanager #rechecher').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await p.waitForTimeout(800);

    /* recherche par le CIP tape, Entree ; attend la ligne de l'article */
    const chercher = async (cip, f) => {
      await vues.cliquer(p, 'famillemanager #rechecher');
      await p.keyboard.press('Control+A');
      await p.keyboard.type(cip, { delay: 30 });
      await p.keyboard.press('Enter');
      await p.waitForFunction((x) => { const g = Ext.ComponentQuery.query('famillemanager')[0]; const s = g.getStore();
        return !s.isLoading() && s.findExact('lg_FAMILLE_ID', x) >= 0; }, f, { timeout: 60000 });
      await p.waitForTimeout(800);
    };
    /* identifiant DOM de la ligne d'un article */
    const ligne = (f) => p.evaluate((x) => { const g = Ext.ComponentQuery.query('famillemanager')[0]; const s = g.getStore();
      return g.getView().getNode(s.getAt(s.findExact('lg_FAMILLE_ID', x))).id; }, f);
    /* action d'une ligne : icone si elle est en colonne, sinon entree du menu « ... » */
    const action = async (f, texte) => {
      const l = await ligne(f);
      const icone = p.locator(`#${l} img[data-qtip="${texte}"]`).filter({ visible: true });
      if (await icone.count()) { await icone.first().click(); return 'icône'; }
      await p.locator(`#${l} img[data-qtip="Autres actions"]`).first().click();
      const item = p.locator('.x-menu-item').filter({ visible: true, hasText: texte }).first();
      await item.waitFor({ timeout: 10000 });
      await item.click();
      return 'menu';
    };
    /* un deconditionnement tape a l'ecran ; rend la reponse, le message et la trace des ecritures */
    const deconditionner = async (texte) => {
      await chercher(PCIP, P);
      const t = maintenant();
      const av = { p: stock(P), d: stock(D) };
      const voie = await action(P, 'Déconditionner l\'article');
      const alerte = await p.waitForFunction(() => (Ext.getCmp('int_NUMBER_AVAILABLE') && Ext.getCmp('int_NUMBER_AVAILABLE').isVisible(true))
        || Ext.ComponentQuery.query('messagebox').some((x) => x.isVisible()), null, { timeout: 20000 }).then(() => null);
      let rep = null, msg = '';
      if (await p.evaluate(() => !!Ext.getCmp('int_NUMBER_AVAILABLE') && Ext.getCmp('int_NUMBER_AVAILABLE').isVisible(true))) {
        await p.waitForTimeout(500);
        await p.locator('#int_NUMBER_AVAILABLE-inputEl').click();
        await p.keyboard.press('Control+A');
        await p.keyboard.type(String(texte), { delay: 40 });
        await p.waitForTimeout(300);
        const r = p.waitForResponse((x) => /decondition\/deconditionner/.test(x.url()), { timeout: 30000 });
        await p.locator('.x-window').filter({ visible: true, has: p.locator('#int_NUMBER_AVAILABLE') }).getByText('Enregistrer', { exact: true }).click();
        const x = await r;
        rep = { http: x.status(), corps: (await x.text().catch(() => '')).slice(0, 150) };
        await p.waitForTimeout(1500);
      }
      /* message lu dans la fenetre (zone decoMessage, decision du 06/12 : ni reussite ni refus en boite de message) et,
         s'il y en a une, dans une boite de message */
      const dansFenetre = await p.evaluate(() => { const m = Ext.getCmp('decoMessage'); return m && !m.isDestroyed && m.isVisible(true) ? String(m.getValue() || '') : ''; });
      msg = [dansFenetre, await messages()].filter(Boolean).join(' | ').replace(/\s+/g, ' ').trim();
      await fermerMessages();
      /* fenetre restee ouverte (refus : « Annuler » ; reussite : « Fermer ») */
      const ouverte = await p.evaluate(() => !!Ext.getCmp('int_NUMBER_AVAILABLE') && Ext.getCmp('int_NUMBER_AVAILABLE').isVisible(true));
      if (ouverte) { await p.locator('.x-window').filter({ visible: true, has: p.locator('#int_NUMBER_AVAILABLE') }).getByText(/^(Annuler|Fermer)$/).first().click(); await p.waitForTimeout(600); }
      await p.waitForTimeout(1200);
      return { t, av, ap: { p: stock(P), d: stock(D) }, rep, msg, voie, alerte, mp: mvts(P, t), md: mvts(D, t), dec: decs(t) };
    };

    /* cas acceptes : n boites */
    const accepte = (nom, x, n) => {
      const attP = `06/${n}/${x.av.p}/${x.av.p - n}`, attD = `05/${n * N}/${x.av.d}/${x.av.d + n * N}`;
      ok(`${nom}. ${n} boîte(s) (${x.av.p} en stock) : stock boîte ${x.av.p} → ${x.av.p - n}, détail ${x.av.d} → ${x.av.d + n * N}`,
        x.ap.p === x.av.p - n && x.ap.d === x.av.d + n * N, `boîte ${x.av.p} → ${x.ap.p}, détail ${x.av.d} → ${x.ap.d} ; HTTP ${x.rep && x.rep.http} ; « ${x.msg} » ; par ${x.voie}`);
      ok(`${nom}. Mouvement boîte : un seul 06 (${attP})`, x.mp === attP, x.mp);
      ok(`${nom}. Mouvement détail : un seul 05 de ${n} × ${N} = ${n * N} (${attD})`, x.md === attD, x.md);
      ok(`${nom}. Deux lignes de déconditionnement (boîte ${n}, détail ${n * N}), rien d'autre`, x.dec === `boite:${n} ; detail:${n * N}`, x.dec);
    };
    const refuse = (nom, x, quoi) => {
      ok(`${nom}. ${quoi} : rien n'est écrit (stocks, mouvements, déconditionnements)`, x.ap.p === x.av.p && x.ap.d === x.av.d && x.mp === 'aucun' && x.md === 'aucun' && x.dec === 'aucun',
        `boîte ${x.av.p} → ${x.ap.p}, détail ${x.av.d} → ${x.ap.d} ; ${x.mp} ; ${x.md} ; ${x.dec}`);
      ok(`${nom}. ${quoi} : refus annoncé (jamais « détaillé »)`, !!x.msg && !/a été détaillé/i.test(x.msg), `« ${x.msg} » ; HTTP ${x.rep && x.rep.http} ${x.rep ? x.rep.corps : ''}`);
    };

    const c1 = await deconditionner(1);
    accepte('D1', c1, 1);
    const c3 = await deconditionner(3);
    accepte('D2', c3, 3);
    const c0 = await deconditionner(0);
    refuse('D3', c0, 'quantité 0');
    const cl = await deconditionner('abc');
    refuse('D4', cl, 'lettres « abc »');
    const reste = stock(P);
    const cx = await deconditionner(5);
    refuse('D5', cx, `5 boîtes pour ${reste} en stock`);
    ok('D5. Stock jamais négatif', stock(P) >= 0 && stock(D) >= 0, stock(P) + ' / ' + stock(D));
    const ce = await deconditionner(stock(P));
    accepte('D6', ce, ce.av.p);

    /* RAPPROCHEMENT : fiche (liste) et « Suivi de cet article » = base */
    const total = { p: stock(P), d: stock(D) };
    const sortiesBoite = Number(q(`SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_deconditionnement WHERE lg_FAMILLE_ID = '${P}' AND dt_CREATED >= '${DEBUT}'`));
    const entreesDetail = Number(q(`SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_deconditionnement WHERE lg_FAMILLE_ID = '${D}' AND dt_CREATED >= '${DEBUT}'`));
    const vuFiche = async (cip, f) => {
      await chercher(cip, f);
      return p.evaluate((x) => { const g = Ext.ComponentQuery.query('famillemanager')[0]; const s = g.getStore(); const r = s.getAt(s.findExact('lg_FAMILLE_ID', x));
        const col = g.headerCt.getGridColumns().filter((c) => c.itemId === 'stockUnifie')[0]; const cell = g.getView().getCell(r, col);
        return { valeur: Number(r.get('int_NUMBER_AVAILABLE')), texte: cell ? cell.dom.innerText.replace(/\s+/g, ' ').trim() : '' }; }, f);
    };
    const fP = await vuFiche(PCIP, P);
    ok('R1. Fiche article, ligne de la boîte : stock affiché = base', fP.valeur === total.p && Number((fP.texte.match(/^-?\d+/) || [])[0]) === total.p, JSON.stringify(fP) + ' base ' + total.p);
    const fD = await vuFiche(DCIP, D);
    ok('R2. Fiche article, ligne du détail : stock affiché = base', fD.valeur === total.d && Number((fD.texte.match(/^-?\d+/) || [])[0]) === total.d, JSON.stringify(fD) + ' base ' + total.d);

    /* « Suivi de cet article » : periode du jour (par defaut), « Valider » */
    const suivi = async (cip, f) => {
      await chercher(cip, f);
      await action(f, 'Suivi de cet article');
      await p.waitForFunction(() => Ext.getCmp('periodeform') && Ext.getCmp('periodeform').isVisible(true), null, { timeout: 20000 });
      await p.waitForTimeout(500);
      const rep = p.waitForResponse((x) => /produit\/monitoringproduct/.test(x.url()), { timeout: 30000 });
      await p.locator('.x-window').filter({ visible: true, has: p.locator('#periodeform') }).getByText('Valider', { exact: true }).click();
      await rep;
      await p.waitForTimeout(1500);
      const v = await p.evaluate(() => {
        const w = Ext.ComponentQuery.query('window').filter((x) => x.isVisible() && /Détail de l'article/.test(x.title || ''))[0];
        if (!w) { return null; }
        const g = w.down('gridpanel'); const recs = g.getStore().getRange().map((r) => r.getData());
        const champ = (i) => { const c = w.down('#' + i); return c ? Number(String(c.getValue()).replace(/[^\d-]/g, '')) : null; };
        return { lignes: recs.map((r) => ({ date: r.dateOp, debut: r.stockInit, fin: r.stockFinal, decSortant: r.qtyDecondSortant, decEntrant: r.qtyDeconEntrant })),
          decondSortant: champ('qtyDecondSortant'), decondEntrant: champ('qtyDeconEntrant'), id: w.id };
      });
      if (v) { await p.evaluate((i) => Ext.getCmp(i).close(), v.id); await p.waitForTimeout(500); }
      return v;
    };
    const sP = await suivi(PCIP, P);
    const dernierP = sP && sP.lignes.length ? sP.lignes[sP.lignes.length - 1] : {};
    ok('R3. Suivi de la boîte (jour) : stock final = base, « Décond Boite CH » = boîtes déconditionnées (' + sortiesBoite + ')',
      !!sP && dernierP.fin === total.p && sP.decondSortant === sortiesBoite, JSON.stringify(sP).slice(0, 300) + ' base ' + total.p);
    ok('R4. Suivi de la boîte : stock de début du jour = 5 (avant le test)', !!sP && sP.lignes.length >= 1 && sP.lignes[0].debut === 5, JSON.stringify(sP && sP.lignes).slice(0, 200));
    const sD = await suivi(DCIP, D);
    const dernierD = sD && sD.lignes.length ? sD.lignes[sD.lignes.length - 1] : {};
    ok('R5. Suivi du détail (jour) : stock final = base, « Décond. Detail » = détails entrés (' + entreesDetail + ')',
      !!sD && dernierD.fin === total.d && sD.decondEntrant === entreesDetail, JSON.stringify(sD).slice(0, 300) + ' base ' + total.d);
    ok('R6. Suivi du détail : stock de début du jour = 2 (avant le test)', !!sD && sD.lignes.length >= 1 && sD.lignes[0].debut === 2, JSON.stringify(sD && sD.lignes).slice(0, 200));
    /* sens des mouvements neufs : 06 sur la boite (destockage), 05 sur le detail (stockage), avant le retrait */
    require('./sens-neuf').verifierSens(ok, DEBUT, [P, D], ['05', '06']);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Déroulé sans erreur', false, x.stack + ' ' + err.join(' | '));
  } finally {
    await b.close();
    retirer();
    nettoye = true;
    ok('Données d\'essai retirées, stocks et réglage remis', ligneStock(P) === ORIGINE.p && ligneStock(D) === ORIGINE.d && mvts(P, DEBUT) === 'aucun' && mvts(D, DEBUT) === 'aucun'
      && decs(DEBUT) === 'aucun' && q(`SELECT IFNULL(bool_SUGGERABLE, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '${P}'`) === ORIGINE.sugg,
    ligneStock(P) + ' / ' + ORIGINE.p + ' ; ' + ligneStock(D) + ' / ' + ORIGINE.d);
  }
  const ko = res.filter((x) => !x).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
