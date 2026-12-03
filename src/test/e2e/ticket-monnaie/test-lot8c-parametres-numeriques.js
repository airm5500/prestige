/* LOT 8c : LES PARAMETRES NUMERIQUES NE SONT PAS DES INTERRUPTEURS (retour du 03/12, suite du lot 8a).
 *
 * Ecran « Gestion des parametres » (menu reel), chaque cle cherchee au clavier :
 *  - nombres a 0 ou a 1 (nombre de tickets, duree en mois, decalage en mm, delai en jours, indice, plafond) : aucun
 *    interrupteur ; un clic dans la cellule ne change rien en base ; la liste les dit « numerique » ; le serveur
 *    refuse leur bascule ;
 *  - non-regression : de vrais interrupteurs (numerotation des factures, lecture GS1) gardent leur interrupteur,
 *    « numerique » faux ; un clic bascule la base, un second la remet ;
 *  - rapprochement : interrupteur absent a l'ecran = « numerique » dans la reponse = bascule refusee par le serveur.
 * Tout parametre touche est remis a sa valeur d'avant.
 * Lancement seul : node src/test/e2e/ticket-monnaie/test-lot8c-parametres-numeriques.js
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = C;

const ECRAN = 'parametermanager';
/* [cle, valeur posee pour l'essai] : valeurs variees 0 et 1 */
const NOMBRES = [['KEY_NOMBRE_TICKETS_VNO', '0'], ['KEY_TICKET_COUNT', '1'], ['KEY_JOURNAL_CONSERVATION_MOIS', '0'],
  ['KEY_ETIQUETTE_DECALAGE_X_MM', '1'], ['KEY_PREVISION_DELAI_JOURS', '1'], ['KEY_INDICE_SECURITY', '0'],
  ['KEY_TICKET_MONNAIE_PLAFOND_SESSION', '1']];
const INTERRUPTEURS = [['KEY_CODE_NUMERARTION_FACTURE', '0'], ['KEY_VENTE_LECTURE_GS1', '1']];
const TOUS = NOMBRES.concat(INTERRUPTEURS);
const lireParam = (k) => q("SELECT IFNULL(MAX(str_VALUE), 'ABSENT') FROM t_parameters WHERE str_KEY = '" + k + "'");
const poser = (k, v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + k + "'");
const avant = TOUS.map(([k]) => [k, lireParam(k)]);

const ligne = (p, cle) => p.evaluate(([e, k]) => {
  const g = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0];
  const st = g.getStore(), i = st.findExact('str_KEY', k);
  if (i < 0) { return null; }
  const n = g.getView().getNode(st.getAt(i)), cell = n.querySelector('.x-grid-cell-paramSwitchColumn');
  const r = cell.getBoundingClientRect();
  return { valeur: st.getAt(i).get('str_VALUE'), numerique: st.getAt(i).get('numerique'), interrupteur: !!cell.querySelector('span'),
    x: r.left + r.width / 2, y: r.top + r.height / 2 };
}, [ECRAN, cle]);
const attendreListe = (p) => p.waitForResponse((r) => /app-params\/liste/.test(r.url()), { timeout: 30000 }).catch(() => null);
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible()).map((w) => w.title || w.xtype));
async function chercher(p, cle) {
  const rep = attendreListe(p);
  await p.click('#rechecher-inputEl', { clickCount: 3 });
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cle, { delay: 10 });
  await p.keyboard.press('Enter');
  const r = await rep;
  await p.waitForTimeout(500);
  const corps = r ? await r.json().catch(() => null) : null;
  return ((corps && corps.results) || []).find((x) => x.str_KEY === cle) || null;
}
const basculer = (p, cle, v) => p.evaluate(async ([k, val]) => { const r = await fetch('../api/v1/app-params/toggle', { method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'str_KEY=' + k + '&str_VALUE=' + val }); return r.json(); }, [cle, v]);

(async () => {
  let sess = null;
  try {
    TOUS.forEach(([k, v]) => poser(k, v));
    sess = await C.connecter();
    const p = sess.p;
    await L.ouvrirEcran(p, ECRAN);
    await L.visible(p, ECRAN);

    for (const [k, v] of NOMBRES) {
      const rep = await chercher(p, k);
      const l = await ligne(p, k);
      ok(k + ' à ' + v + ' : aucun interrupteur, ligne et réponse « numerique »', l && l.valeur === v && !l.interrupteur && l.numerique === true
        && rep && rep.numerique === true, JSON.stringify([l, rep && rep.numerique]));
      if (l) {
        await p.mouse.click(l.x, l.y);
        await p.waitForTimeout(900);
      }
      ok(k + ' : clic dans la cellule, base inchangée (' + v + ')', lireParam(k) === v, lireParam(k));
      const b = await basculer(p, k, v === '0' ? '1' : '0');
      ok(k + ' : bascule refusée par le serveur, base inchangée', String(b.success) === '0' && /crayon/.test(b.errors || '') && lireParam(k) === v, JSON.stringify(b));
    }

    for (const [k, v] of INTERRUPTEURS) {
      const rep = await chercher(p, k);
      let l = await ligne(p, k);
      ok(k + ' (vrai interrupteur) : interrupteur présent, « numerique » faux', l && l.interrupteur && l.numerique === false && rep && rep.numerique === false,
        JSON.stringify([l, rep && rep.numerique]));
      let rel = attendreListe(p);
      await p.mouse.click(l.x, l.y);
      await rel; await p.waitForTimeout(600);
      const apres1 = lireParam(k);
      l = await ligne(p, k);
      rel = attendreListe(p);
      await p.mouse.click(l.x, l.y);
      await rel; await p.waitForTimeout(600);
      const inverse = v === '0' ? '1' : '0';
      ok(k + ' : ' + v + ' → ' + inverse + ' → ' + v + ' en base, comme avant', apres1 === inverse && lireParam(k) === v, apres1 + ' ' + lireParam(k));
    }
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
