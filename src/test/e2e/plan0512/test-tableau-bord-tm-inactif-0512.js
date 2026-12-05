/* DEMANDE DU 04/12 (CAPITALE), POINT 2 : « carte Mouvements de caisse : si le ticket monnaie est inactif, la partie
 * ticket monnaie ne doit pas s'afficher ».
 * Vrai chemin : tableau de bord, bouton « Actualiser ». Jeu : deux tickets d'essai du jour (450 et 300 F, clients
 * differents) poses en base, donc un encours et des creations du jour : l'ancien code affichait le bloc meme inactif.
 *  A. creation inactive (KEY_TICKET_MONNAIE_CREATION_ACTIF = 0) : la reponse porte l'encours (750) et actif = faux ;
 *     la carte n'a AUCUN bloc « Ticket monnaie du jour » ; les lignes de caisse et le solde restent affiches.
 *  B. creation active (1) : le bloc revient, encours de fin et crees = base (rapprochement ecran = reponse = base).
 *  C. ergonomie 1 280 x 600 : carte sans debordement dans les deux cas ; « Actualiser » sous 3 s.
 * Tout est retire (tickets, clients, role, parametre et disposition du tableau de bord remis).
 * Lancement seul : node src/test/e2e/plan0512/test-tableau-bord-tm-inactif-0512.js
 */
const { C, L, ok, q, U, n } = require('../ticket-monnaie/commun');
const O = require('../ticket-monnaie/utilisation-commun')('51', { T1: ['X', 450, 1], T2: ['Y', 300, 2] });

const PARAM = 'KEY_TICKET_MONNAIE_CREATION_ACTIF';
const avantParam = q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + PARAM + "'");
const poser = (v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + PARAM + "'");
const prefAvant = q("SELECT IFNULL((SELECT txt_VALEUR FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'), '#AUCUNE#')");

function base() {
  const debut = n(q("SELECT IFNULL(SUM(sens * montant), 0) FROM ticket_monnaie_mouvement WHERE created_at < CURDATE()"));
  const fin = n(q("SELECT IFNULL(SUM(sens * montant), 0) FROM ticket_monnaie_mouvement"));
  const crees = q("SELECT CONCAT(COUNT(*), '/', IFNULL(SUM(montant), 0)) FROM ticket_monnaie_mouvement WHERE type = 'CREATION' AND created_at >= CURDATE()");
  return { debut, fin, crees };
}
async function tableauDeBord(p) {
  await p.reload();
  await p.waitForFunction(() => window.Ext && Ext.ComponentQuery.query('tableaubord').length && document.querySelector('[data-carte="mouvements"]'), null, { timeout: 120000 });
  await p.evaluate(() => document.querySelector('[data-carte="mouvements"]').scrollIntoView({ block: 'start' }));
  await p.waitForFunction(() => document.querySelector('[data-corps="mouvements"] table'), null, { timeout: 60000 });
}
async function actualiser(p) {
  const rep = p.waitForResponse((x) => /\/tableau-bord\/mouvements\?/.test(x.url()) && /frais=1/.test(x.url()), { timeout: 60000 });
  const t0 = Date.now();
  await p.click('[data-tb="actualiser"]');
  const j = await (await rep).json();
  await p.evaluate(() => document.querySelector('[data-carte="mouvements"]').scrollIntoView({ block: 'start' }));
  await p.waitForFunction(() => document.querySelector('[data-corps="mouvements"] table'), null, { timeout: 30000 });
  await p.waitForTimeout(400);
  return { j, ms: Date.now() - t0 };
}
const carte = (p) => p.evaluate(() => {
  const c = document.querySelector('[data-carte="mouvements"]'), corps = document.querySelector('[data-corps="mouvements"]');
  const b = corps.querySelector('.tb-tm');
  const o = {};
  if (b) {
    b.querySelectorAll('tr[data-tm]').forEach((tr) => { const td = tr.querySelectorAll('td'); o[tr.getAttribute('data-tm')] = { lib: td[0].innerText, val: td[1].innerText }; });
  }
  const solde = Array.from(corps.querySelectorAll(':scope > table tr')).some((tr) => /Solde/.test(tr.innerText));
  return { bloc: !!b, texte: corps.innerText, o, solde, deborde: c.scrollWidth > c.clientWidth + 1 || corps.scrollWidth > corps.clientWidth + 1 };
});
const nb = (s) => Number(String(s).replace(/[^\d-]/g, '')) || 0;

(async () => {
  let sess = null;
  try {
    q("DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'");
    O.preparer();
    O.poserTicket('T1');
    O.poserTicket('T2');
    poser('0');
    sess = await C.connecter();
    const p = sess.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));

    /* A : inactif */
    await tableauDeBord(p);
    const a = await actualiser(p);
    const cA = await carte(p);
    const bA = base();
    ok('A. Précondition : la réponse porte un encours et 2 tickets créés du jour (l\'ancien code affichait le bloc)',
      a.j.ticketMonnaie && a.j.ticketMonnaie.actif === false && a.j.ticketMonnaie.encoursFin === bA.fin && bA.fin >= 750
      && a.j.ticketMonnaie.crees.nombre + '/' + a.j.ticketMonnaie.crees.montant === bA.crees, JSON.stringify({ tm: a.j.ticketMonnaie, base: bA }));
    ok('A. Ticket monnaie inactif : aucun bloc « Ticket monnaie du jour » dans la carte', !cA.bloc && !/Ticket monnaie du jour/.test(cA.texte), cA.texte.slice(0, 300));
    ok('A. Les mouvements de caisse et le solde restent affichés', cA.solde, cA.texte.slice(0, 200));
    ok('C. Inactif : carte sans débordement à 1 280 × 600 ; « Actualiser » sous 3 s', !cA.deborde && a.ms < 3000, a.ms + ' ms');

    /* B : actif */
    poser('1');
    const b = await actualiser(p);
    await p.waitForFunction(() => document.querySelector('[data-corps="mouvements"] .tb-tm'), null, { timeout: 15000 }).catch(() => {});
    const cB = await carte(p);
    const bB = base();
    ok('B. Ticket monnaie actif : le bloc « Ticket monnaie du jour » revient', cB.bloc && b.j.ticketMonnaie.actif === true, cB.texte.slice(0, 300));
    ok('B. Rapprochement encours de fin : écran = réponse = base', cB.bloc && nb(cB.o.encoursFin.val) === b.j.ticketMonnaie.encoursFin && b.j.ticketMonnaie.encoursFin === bB.fin,
      JSON.stringify({ ecran: cB.o.encoursFin, rep: b.j.ticketMonnaie.encoursFin, base: bB.fin }));
    ok('B. Rapprochement « Créés » : écran = réponse = base (nombre et montant)', cB.bloc && cB.o.crees && (cB.o.crees.lib.match(/\((\d+)\)/) || [])[1] + '/' + nb(cB.o.crees.val) === bB.crees
      && b.j.ticketMonnaie.crees.nombre + '/' + b.j.ticketMonnaie.crees.montant === bB.crees, JSON.stringify({ ecran: cB.o.crees, base: bB.crees }));
    ok('C. Actif : carte sans débordement ; « Actualiser » sous 3 s', !cB.deborde && b.ms < 3000, b.ms + ' ms');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { O.nettoyerTout(); } catch (e) { ok('Nettoyage des tickets', false, e.message); }
    try { O.retirerClients(); } catch (e) { ok('Nettoyage des clients', false, e.message); }
    if (avantParam !== '') { poser(avantParam); }
    q("DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'");
    if (prefAvant !== '#AUCUNE#') {
      q("INSERT INTO t_preference_utilisateur (lg_USER_ID, str_CLE, txt_VALEUR) VALUES ('" + U + "', 'tableau-bord', '" + prefAvant.replace(/\\/g, '\\\\').replace(/'/g, "''") + "')");
    }
    C.nettoyer();
    ok('Données du test retirées, paramètre et disposition remis', q("SELECT COUNT(*) FROM ticket_monnaie WHERE id LIKE 'ZZE2E-TM51-%'") === '0'
      && q("SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID LIKE 'ZZE2E-TM51-%'") === '0'
      && q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + PARAM + "'") === avantParam
      && q("SELECT IFNULL((SELECT txt_VALEUR FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'), '#AUCUNE#')") === prefAvant, '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
