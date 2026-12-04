/* TICKET MONNAIE, LOT 8a : LES PLAFONDS NE SONT PAS DES INTERRUPTEURS (retour du 03/12).
 *
 * Ecran « Gestion des parametres » (menu reel), recherche « TICKET MONNAIE » tapee au clavier :
 *  - les plafonds (par ticket, par session, de remboursement) a 0 n'affichent pas l'interrupteur « Activation » ; un clic
 *    dans la cellule ne change rien en base (avant : le plafond passait a 1 F) ;
 *  - le serveur refuse aussi la bascule d'un plafond (appel direct de l'interrupteur) ;
 *  - non-regression : les parametres d'activation (creation, utilisation) gardent leur interrupteur, un clic bascule la
 *    base, un second clic la remet ;
 *  - le crayon « Editer » enregistre 1 000 : base = ligne de l'ecran ; toujours aucun interrupteur sur la ligne.
 * Tout parametre touche est remis a sa valeur d'avant.
 * Lancement seul : node src/test/e2e/ticket-monnaie/test-lot8a-interrupteur-plafonds.js
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = C;

const ECRAN = 'parametermanager';
const PLAFONDS = ['KEY_TICKET_MONNAIE_PLAFOND', 'KEY_TICKET_MONNAIE_PLAFOND_SESSION', 'KEY_TICKET_MONNAIE_PLAFOND_REMBOURSEMENT'];
const ACTIFS = ['KEY_TICKET_MONNAIE_CREATION_ACTIF', 'KEY_TICKET_MONNAIE_UTILISATION_ACTIF'];
const TOUS = PLAFONDS.concat(ACTIFS);
const lireParam = (k) => q("SELECT IFNULL(MAX(str_VALUE), 'ABSENT') FROM t_parameters WHERE str_KEY = '" + k + "'");
const poser = (k, v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + k + "'");
const avant = TOUS.map((k) => [k, lireParam(k)]);

/* cellule « Activation » et ligne d'une cle dans la grille de l'ecran */
const ligne = (p, cle) => p.evaluate(([e, k]) => {
  const g = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0];
  const st = g.getStore(), i = st.findExact('str_KEY', k);
  if (i < 0) { return null; }
  const cols = g.headerCt.getGridColumns(), ci = cols.findIndex((c) => c.itemId === 'paramSwitchColumn');
  const cell = { dom: g.getView().getNode(st.getAt(i)).querySelector(".x-grid-cell-paramSwitchColumn") };
  const r = cell.dom.getBoundingClientRect();
  const crayon = g.getView().getNode(st.getAt(i)).querySelector('.x-action-col-icon');
  const cr = crayon ? crayon.getBoundingClientRect() : null;
  return { valeur: st.getAt(i).get('str_VALUE'), interrupteur: !!cell.dom.querySelector('span'), x: r.left + r.width / 2, y: r.top + r.height / 2,
    crayon: cr ? { x: cr.left + cr.width / 2, y: cr.top + cr.height / 2 } : null, texte: g.getView().getNode(st.getAt(i)).innerText.replace(/\s+/g, ' ') };
}, [ECRAN, cle]);
const attendreListe = (p) => p.waitForResponse((r) => /app-params\/liste/.test(r.url()), { timeout: 30000 }).catch(() => null);
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible()).map((w) => w.title || w.xtype));

(async () => {
  let sess = null;
  try {
    PLAFONDS.forEach((k) => poser(k, '0'));
    ACTIFS.forEach((k) => poser(k, '0'));
    sess = await C.connecter();
    const p = sess.p;
    await L.ouvrirEcran(p, ECRAN);
    await L.visible(p, ECRAN);
    const chargee = attendreListe(p);
    await p.click('#rechecher-inputEl');
    await p.keyboard.type('TICKET MONNAIE', { delay: 20 });
    await p.keyboard.press('Enter');
    await chargee;
    await p.waitForTimeout(800);

    for (const k of PLAFONDS) {
      const l = await ligne(p, k);
      ok('Plafond ' + k + ' à 0 : aucun interrupteur « Activation »', l && l.valeur === '0' && !l.interrupteur, JSON.stringify(l));
    }
    const lp = await ligne(p, 'KEY_TICKET_MONNAIE_PLAFOND');
    await p.mouse.click(lp.x, lp.y);
    await p.waitForTimeout(1500);
    ok('Clic dans la cellule du plafond : la base reste à 0 (avant : 1 F)', lireParam('KEY_TICKET_MONNAIE_PLAFOND') === '0', lireParam('KEY_TICKET_MONNAIE_PLAFOND'));

    const bascule = await p.evaluate(async () => { const r = await fetch('../api/v1/app-params/toggle', { method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'str_KEY=KEY_TICKET_MONNAIE_PLAFOND_SESSION&str_VALUE=1' }); return r.json(); });
    ok('Serveur : la bascule d\'un plafond est refusée, base inchangée', String(bascule.success) === '0' && lireParam('KEY_TICKET_MONNAIE_PLAFOND_SESSION') === '0', JSON.stringify(bascule));

    /* non-regression : interrupteurs d'activation */
    for (const k of ACTIFS) {
      const l = await ligne(p, k);
      ok('Activation ' + k + ' : interrupteur présent', l && l.interrupteur, JSON.stringify(l));
    }
    let la = await ligne(p, 'KEY_TICKET_MONNAIE_CREATION_ACTIF');
    let rel = attendreListe(p);
    await p.mouse.click(la.x, la.y);
    await rel; await p.waitForTimeout(600);
    const apres1 = lireParam('KEY_TICKET_MONNAIE_CREATION_ACTIF');
    la = await ligne(p, 'KEY_TICKET_MONNAIE_CREATION_ACTIF');
    rel = attendreListe(p);
    await p.mouse.click(la.x, la.y);
    await rel; await p.waitForTimeout(600);
    ok('Interrupteur de création : 0 → 1 → 0 en base, comme avant', apres1 === '1' && lireParam('KEY_TICKET_MONNAIE_CREATION_ACTIF') === '0', apres1);

    /* crayon « Editer » : saisie du plafond */
    await p.mouse.move(300, 120); // l'infobulle de l'interrupteur recouvrirait le crayon
    await p.waitForTimeout(800);
    const lc = await ligne(p, 'KEY_TICKET_MONNAIE_PLAFOND');
    await p.mouse.click(lc.crayon.x, lc.crayon.y);
    await p.waitForFunction(() => { const c = Ext.getCmp('str_VALUE'); return c && c.isVisible(true); }, null, { timeout: 15000 });
    await p.click('#str_VALUE-inputEl', { clickCount: 3 });
    await p.keyboard.press('Control+A');
    await p.keyboard.type('1000');
    rel = attendreListe(p);
    await p.locator('.x-window .x-btn').filter({ hasText: /^\s*Enregistrer\s*$/ }).first().click();
    await p.waitForTimeout(1200);
    if (await p.locator('.x-message-box').filter({ visible: true }).count()) { await p.keyboard.press('Enter'); }
    await rel; await p.waitForTimeout(800);
    const lm = await ligne(p, 'KEY_TICKET_MONNAIE_PLAFOND');
    ok('Crayon « Editer » : plafond 1 000 enregistré, base = ligne de l\'écran, pas d\'interrupteur', lireParam('KEY_TICKET_MONNAIE_PLAFOND') === '1000' && lm.valeur === '1000' && !lm.interrupteur, JSON.stringify(lm));
    ok('Aucune fenêtre restée ouverte', (await fenetres(p)).length === 0, JSON.stringify(await fenetres(p)));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    avant.forEach(([k, v]) => { if (v !== 'ABSENT') { poser(k, v); } });
    ok('Paramètres remis à leur valeur d\'avant', avant.every(([k, v]) => lireParam(k) === v), JSON.stringify(avant));
    process.exit(C.bilan() ? 1 : 0);
  }
})();
