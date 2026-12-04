/* TICKET MONNAIE, LOT 9 : RAPPORT DU TICKET MONNAIE DANS LA CARTE « MOUVEMENTS DE CAISSE DU JOUR » (RETOUR DU 03/12).
 *
 * « On doit avoir un rapport ticket monnaie sur le dashboard pharmacien (carte mouvement de caisse). » Sous les
 * mouvements de caisse, le bloc « Ticket monnaie du jour » : encours au debut du jour, crees, utilises en vente,
 * rembourses, annules (nombre et montant), corrections s'il y en a, encours en fin de jour.
 * Vrai chemin des ecrans : tableau de bord (Actualiser), vente au comptant avec ticket (F7, « Tout conserver en
 * ticket »), « Tickets monnaie » (remboursement, confirmation dans le bouton), « Ventes terminées » (annulation).
 * Jeu varie : deux tickets de montants differents (450 et 300), un remboursement partiel (200), une annulation, et une
 * vente d'un client reglee par son ticket (ticket d'essai de 600 F pose en base avant la lecture « avant »).
 *  A. carte avant : bloc present (ticket monnaie active), carte = reponse = base.
 *  B. operations par les ecrans.
 *  C. carte apres « Actualiser » : carte = reponse = base, ligne par ligne ; ecarts avant / apres exactement : crees
 *     +2 (+750), rembourses +1 (+200), annules +1 (+300), utilises +1 (+u, la part reglee par le ticket), corrections
 *     inchangees, encours de debut inchange, encours de fin +250 - u ; a l'ecran, fin = debut + crees - utilises - rembourses - annules + corrections ; lignes de
 *     caisse « Monnaie conservee (ticket) » +450 et « Remboursement ticket monnaie » -200 (meme carte).
 *  D. ergonomie 1 280 x 600 : bloc lisible dans la carte, sans debordement ; delai d'« Actualiser » sous 3 s ; clic sur
 *     une ligne du bloc : ecran « Tickets monnaie ».
 * Tout ce que le test ecrit est retire (tickets, mouvements, ventes, preference du tableau de bord remise).
 * Lancement seul : node src/test/e2e/ticket-monnaie/test-lot9-tableau-bord.js
 */
const { C, L, ok, q, U, n, nettoyerCaisse, ouvrirCaisse, ajouter, lire, mettreDeCote, taperCode } = require('./commun');
/* client d'essai X et son ticket de 600 F (utilisation en vente, memes outils que les lots 6 et 7) */
const O = require('./utilisation-commun')('9', { T5: ['X', 600, 1] });

const PARAMS = ['KEY_TICKET_MONNAIE_CREATION_ACTIF', 'KEY_TICKET_MONNAIE_PLAFOND', 'KEY_TICKET_MONNAIE_PLAFOND_SESSION',
  'KEY_TICKET_MONNAIE_PLAFOND_REMBOURSEMENT'];
const avantParams = PARAMS.map((k) => [k, q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'")]);
const poser = (k, v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + k + "'");
const prefAvant = q("SELECT IFNULL((SELECT txt_VALEUR FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'), '#AUCUNE#')");
const ventesDuTest = [];
const VCTR = "testextjs.app.getController('VenteCtr')";
const ECRAN = 'ticketsmonnaie';
const ROLE_C = 'ZZE2E-TM9-' + String(Date.now()).slice(-6) + '-RC';
const CLES = ['encoursDebut', 'crees', 'utilises', 'rembourses', 'annules', 'encoursFin'];

/* ---- base : memes regles que la carte ---- */
function base() {
  const t = {};
  q("SELECT type, COUNT(*), SUM(montant), SUM(sens * montant) FROM ticket_monnaie_mouvement WHERE created_at >= CURDATE() GROUP BY type").split('\n').filter(Boolean)
    .forEach((l) => { const [ty, nb, m, s] = l.split('\t'); t[ty] = { nombre: n(nb), montant: n(ty === 'CORRECTION' ? s : m), signe: n(s) }; });
  const z = { nombre: 0, montant: 0, signe: 0 };
  const debut = n(q("SELECT IFNULL(SUM(sens * montant), 0) FROM ticket_monnaie_mouvement WHERE created_at < CURDATE()"));
  const variation = Object.values(t).reduce((s, x) => s + x.signe, 0);
  return { encoursDebut: debut, crees: t.CREATION || z, utilises: t.UTILISATION || z, rembourses: t.REMBOURSEMENT || z, annules: t.ANNULATION || z,
    corrections: t.CORRECTION || z, encoursFin: debut + variation };
}
const caisse = (libelle) => n(q("SELECT ROUND(IFNULL(SUM(m.int_AMOUNT), 0)) FROM t_mvt_caisse m JOIN t_type_mvt_caisse t ON t.lg_TYPE_MVT_CAISSE_ID = m.lg_TYPE_MVT_CAISSE_ID"
  + " WHERE t.str_NAME = '" + libelle + "' AND m.dt_CREATED >= CURDATE()"));

/* ---- tableau de bord ---- */
async function tableauDeBord(p) {
  await p.reload();
  await p.waitForFunction(() => window.Ext && Ext.ComponentQuery.query('tableaubord').length && document.querySelector('[data-carte="mouvements"]'), null, { timeout: 120000 });
  await p.evaluate(() => document.querySelector('[data-carte="mouvements"]').scrollIntoView({ block: 'start' }));
  await p.waitForFunction(() => document.querySelector('[data-corps="mouvements"] table'), null, { timeout: 60000 });
}
/* « Actualiser » : relit les cartes sans le cache ; rend la reponse de la carte et le delai jusqu'au bloc redessine */
async function actualiser(p) {
  await p.evaluate(() => { const c = document.querySelector('[data-corps="mouvements"]'); c.setAttribute('data-avant', '1'); });
  const rep = p.waitForResponse((x) => /\/tableau-bord\/mouvements\?/.test(x.url()) && /frais=1/.test(x.url()), { timeout: 60000 });
  const t0 = Date.now();
  await p.click('[data-tb="actualiser"]');
  const j = await (await rep).json();
  await p.evaluate(() => document.querySelector('[data-carte="mouvements"]').scrollIntoView({ block: 'start' }));
  await p.waitForFunction(() => document.querySelector('[data-corps="mouvements"] .tb-tm'), null, { timeout: 30000 });
  return { j, ms: Date.now() - t0 };
}
const nombre = (s) => Number(String(s).replace(/[^\d-]/g, '')) || 0;
const carte = (p) => p.evaluate(() => {
  const o = {};
  document.querySelectorAll('[data-corps="mouvements"] .tb-tm tr[data-tm]').forEach((tr) => {
    const td = tr.querySelectorAll('td');
    const m = (td[0].innerText.match(/\((\d+)\)/) || [0, 0])[1];
    o[tr.getAttribute('data-tm')] = { nombre: Number(m), texte: td[1].innerText };
  });
  const lignes = {};
  document.querySelectorAll('[data-corps="mouvements"] > table tr').forEach((tr) => { const td = tr.querySelectorAll('td'); if (td.length === 2) { lignes[td[0].innerText.trim()] = td[1].innerText; } });
  const b = document.querySelector('[data-corps="mouvements"] .tb-tm');
  const c = document.querySelector('[data-carte="mouvements"]');
  const rb = b.getBoundingClientRect(), rc = c.getBoundingClientRect();
  return { o, lignes, titre: b.querySelector('.vb-titre').innerText, note: b.querySelector('div.tb-note').innerText,
    dans: rb.left >= rc.left - 1 && rb.right <= rc.right + 1 && b.scrollWidth <= b.clientWidth + 1, largeur: window.innerWidth };
});
const deCarte = (c) => { const r = {}; CLES.concat(['corrections']).forEach((k) => { const x = c.o[k]; r[k] = x ? { nombre: x.nombre, montant: nombre(x.texte) } : { nombre: 0, montant: 0 }; });
  r.encoursDebut = r.encoursDebut.montant; r.encoursFin = r.encoursFin.montant; return r; };
const deReponse = (j) => { const t = j.ticketMonnaie; const r = { encoursDebut: t.encoursDebut, encoursFin: t.encoursFin };
  ['crees', 'utilises', 'rembourses', 'annules', 'corrections'].forEach((k) => { r[k] = { nombre: t[k].nombre, montant: t[k].montant }; }); return r; };
const plat = (r) => ['encoursDebut', 'crees', 'utilises', 'rembourses', 'annules', 'corrections', 'encoursFin']
  .map((k) => (typeof r[k] === 'number' ? k + '=' + r[k] : k + '=' + r[k].nombre + '/' + r[k].montant)).join(' ');

/* ---- vente avec ticket (memes gestes que le lot 3) ---- */
const venteEnCours = (p) => p.evaluate((c) => { const v = eval(c).current; return v ? v.lgPREENREGISTREMENTID : null; }, VCTR);
async function taperRecu(p, montant) {
  for (let essai = 0; essai < 4; essai++) {
    await L.vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(montant), { delay: 40 });
    await p.waitForTimeout(400);
    const saisi = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue()).replace(/\D/g, '')));
    if (saisi === montant) { break; }
  }
}
async function venteAvecTicket(p, cip, ticket) {
  await L.nouvelleVente(p);
  await ajouter(p, cip);
  const id = await venteEnCours(p);
  L.noterVente(id);
  ventesDuTest.push(id);
  const net = await p.evaluate((c) => eval(c).current.intPRICE, VCTR);
  await taperRecu(p, net + ticket);
  await p.keyboard.press('F7');
  await p.waitForTimeout(500);
  await L.vues.cliquer(p, 'doventemanager #contenu #tmTout');
  await p.waitForTimeout(400);
  const rep = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 120000 });
  await p.keyboard.press('Enter');
  const corps = await (await rep).json().catch(() => ({}));
  await p.waitForTimeout(1200);
  for (let i = 0; i < 5 && await L.vues.texteMessage(p); i++) { await L.vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
  if (!corps.success || !corps.ticketMonnaie) { throw new Error('Ticket non créé : ' + JSON.stringify(corps).slice(0, 300)); }
  return { id, numero: corps.ticketMonnaie.numero, montant: corps.ticketMonnaie.montant };
}

/* ---- ecran Tickets monnaie ---- */
const cmp = (p, itemId) => p.evaluate(([e, i]) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0]; const x = v && v.down('#' + i);
  return x ? { valeur: x.getValue ? x.getValue() : null, id: x.inputEl ? x.inputEl.id : null, bouton: x.getText ? x.getText() : null } : null; }, [ECRAN, itemId]);
async function taper(p, itemId, texte) {
  const c = await cmp(p, itemId);
  await p.click('#' + c.id);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(texte), { delay: 20 });
  await p.waitForTimeout(250);
}
async function rembourser(p, numero, montant) {
  await L.ouvrirEcran(p, ECRAN);
  await L.visible(p, ECRAN + ' #tmNumero');
  await p.waitForTimeout(400);
  let rep = p.waitForResponse((x) => /\/tickets-monnaie\/[^/]+$/.test(x.url()) && x.request().method() === 'GET', { timeout: 30000 });
  await taper(p, 'tmNumero', numero);
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(500);
  await taper(p, 'tmMontant', montant);
  /* plan du 04/12 : puis le code du ticket ; Entree depuis le code, comme depuis le montant */
  await taperCode(p, numero);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(300);
  rep = p.waitForResponse((x) => /\/remboursements$/.test(x.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  const j = await (await rep).json();
  await p.waitForTimeout(1200);
  return j;
}

function nettoyerTout() {
  const v = "'" + ventesDuTest.filter(Boolean).join("','") + "'";
  q("CREATE TEMPORARY TABLE e2e_tm9_t AS SELECT id FROM ticket_monnaie WHERE vente_origine_id IN (" + v + ") OR (createur_id = '" + U + "' AND created_at >= '" + C.DEBUT + "');"
    + " CREATE TEMPORARY TABLE e2e_tm9_m AS SELECT mvt_caisse_id id FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm9_t) AND mvt_caisse_id IS NOT NULL;"
    + " DELETE FROM ticket_monnaie_accord WHERE ticket_id IN (SELECT id FROM e2e_tm9_t) OR vente_id IN (" + v + ");"
    + " DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM e2e_tm9_m);"
    + " DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (SELECT id FROM e2e_tm9_m);"
    + " DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM e2e_tm9_m);"
    + " DELETE FROM ticket_monnaie_impression WHERE ticket_id IN (SELECT id FROM e2e_tm9_t);"
    + " DELETE FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm9_t);"
    + " DELETE FROM ticket_monnaie WHERE id IN (SELECT id FROM e2e_tm9_t);"
    + " DROP TEMPORARY TABLE e2e_tm9_t; DROP TEMPORARY TABLE e2e_tm9_m");
  avantParams.forEach(([k, val0]) => { if (val0 !== '') { poser(k, val0); } });
  q("DELETE FROM t_role_user WHERE lg_ROLE_ID = '" + ROLE_C + "'; DELETE FROM t_role_privelege WHERE lg_ROLE_ID = '" + ROLE_C + "'; DELETE FROM t_role WHERE lg_ROLE_ID = '" + ROLE_C + "'");
  q("DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'");
  if (prefAvant !== '#AUCUNE#') {
    q("INSERT INTO t_preference_utilisateur (lg_USER_ID, str_CLE, txt_VALEUR) VALUES ('" + U + "', 'tableau-bord', '" + prefAvant.replace(/\\/g, '\\\\').replace(/'/g, "''") + "')");
  }
}

(async () => {
  let sess = null;
  try {
    mettreDeCote();
    poser(PARAMS[0], '1'); poser(PARAMS[1], '1000'); poser(PARAMS[2], '5000'); poser(PARAMS[3], '1000');
    /* disposition par defaut du tableau de bord (la carte peut avoir ete retiree) ; remise a la fin */
    q("DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'");
    /* droits du menu « Tickets monnaie » pour le caissier d'essai (role d'essai, retire a la fin) */
    q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_C + "', '" + ROLE_C + "', '" + ROLE_C + "', 'CUSTOMER', 'enable', NOW(), NOW());"
      + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT LEFT(CONCAT('" + ROLE_C + "-', str_NAME), 40), '" + ROLE_C + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege"
      + " WHERE str_NAME IN ('P_TICKET_MONNAIE_CONSULTER', 'P_TICKET_MONNAIE_REMBOURSER');"
      + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_C + "', '" + ROLE_C + "', '" + U + "', NOW(), NOW())");
    O.preparer();
    O.poserTicket('T5');
    O.poser('1');
    const P = L.produitSimple(75);
    const cip = L.cip(P);
    sess = await C.connecter();
    const p = sess.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));

    /* ================= A : carte avant ================= */
    await tableauDeBord(p);
    const a1 = await actualiser(p);
    const cA = await carte(p);
    const bA = base();
    ok('A. Carte « Mouvements de caisse du jour » : bloc « Ticket monnaie du jour » présent', cA.titre === 'Ticket monnaie du jour' && Object.keys(cA.o).length >= 6, JSON.stringify(cA.o));
    ok('A. Avant : carte = réponse = base, ligne par ligne', plat(deCarte(cA)) === plat(deReponse(a1.j)) && plat(deReponse(a1.j)) === plat(bA),
      plat(deCarte(cA)) + ' | ' + plat(deReponse(a1.j)) + ' | ' + plat(bA));
    const caisseAvant = { conserve: caisse('Monnaie conservee (ticket)'), rembourse: caisse('Remboursement ticket monnaie') };

    /* ================= B : operations par les ecrans ================= */
    await ouvrirCaisse(p);
    const T1 = await venteAvecTicket(p, cip, 450);
    const T2 = await venteAvecTicket(p, cip, 300);
    ok('B. Deux ventes avec ticket : 450 et 300', T1.montant === 450 && T2.montant === 300, JSON.stringify([T1, T2]));
    const r = await rembourser(p, T1.numero, 200);
    ok('B. Remboursement partiel de 200 du premier ticket (confirmation dans le bouton)', r.success === true && r.soldeApres === 250, JSON.stringify(r));
    const ref2 = q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + T2.id + "'");
    await L.annulerVente(p, ref2);
    ok('B. Annulation de la seconde vente : ticket ANNULE', q("SELECT statut FROM ticket_monnaie WHERE numero = '" + T2.numero + "'") === 'ANNULE', '');
    const V = await O.nouvelleVente(p, cip);
    await O.associer(p, O.X);
    await O.clicUtiliser(p);
    await O.taperRecu(p, Math.max(0, V.net - 600));
    const tV = await O.terminer(p);
    const u = n(q("SELECT IFNULL(SUM(montant), 0) FROM ticket_monnaie_mouvement WHERE type = 'UTILISATION' AND vente_id = '" + V.id + "'"));
    ok('B. Vente du client X réglée par son ticket de 600 F : utilisé ' + u + ' F (min du net et du ticket)', tV.corps.success === true && u === Math.min(V.net, 600) && u > 0,
      JSON.stringify(tV.corps).slice(0, 200) + ' net ' + V.net);

    /* ================= C : carte apres ================= */
    await tableauDeBord(p);
    const a2 = await actualiser(p);
    const cC = await carte(p);
    const bC = base();
    const ec = deCarte(cC), er = deReponse(a2.j);
    ok('C. Après : carte = réponse = base, ligne par ligne', plat(ec) === plat(er) && plat(er) === plat(bC), plat(ec) + ' | ' + plat(er) + ' | ' + plat(bC));
    const av = deCarte(cA);
    const d = (k) => ({ nombre: ec[k].nombre - av[k].nombre, montant: ec[k].montant - av[k].montant });
    ok('C. Écarts avant / après exactement : créés +2 (+750), remboursés +1 (+200), annulés +1 (+300), utilisés +1 (+' + u + '), corrections inchangées',
      JSON.stringify([d('crees'), d('rembourses'), d('annules'), d('utilises'), d('corrections')])
        === JSON.stringify([{ nombre: 2, montant: 750 }, { nombre: 1, montant: 200 }, { nombre: 1, montant: 300 }, { nombre: 1, montant: u }, { nombre: 0, montant: 0 }]),
      JSON.stringify([d('crees'), d('rembourses'), d('annules'), d('utilises')]));
    ok('C. Encours de début inchangé, encours de fin +' + (250 - u) + ' (250 restant du premier ticket, moins ' + u + ' utilisé)', ec.encoursDebut === av.encoursDebut
      && ec.encoursFin - av.encoursFin === 250 - u, av.encoursFin + ' → ' + ec.encoursFin);
    ok('C. À l\'écran : fin = début + créés − utilisés − remboursés − annulés + corrections', ec.encoursFin === ec.encoursDebut + ec.crees.montant - ec.utilises.montant
      - ec.rembourses.montant - ec.annules.montant + ec.corrections.montant, plat(ec));
    const conserve = nombre(cC.lignes['Monnaie conservee (ticket)']), rembourseC = nombre(cC.lignes['Remboursement ticket monnaie']);
    ok('C. Même carte, lignes de caisse : « Monnaie conservee (ticket) » +450 (750 − 300 annulé), « Remboursement ticket monnaie » −200 ; écran = base',
      caisse('Monnaie conservee (ticket)') - caisseAvant.conserve === 450 && caisse('Remboursement ticket monnaie') - caisseAvant.rembourse === -200
      && conserve === caisse('Monnaie conservee (ticket)') && rembourseC === caisse('Remboursement ticket monnaie'),
      JSON.stringify({ ecran: cC.lignes, base: [caisse('Monnaie conservee (ticket)'), caisse('Remboursement ticket monnaie')], avant: caisseAvant }));

    /* ================= D : ergonomie, delai, lien ================= */
    ok('D. Ergonomie 1 280 × 600 : bloc dans la carte, sans débordement ; note « toutes caisses »', cC.dans && /toutes caisses/.test(cC.note), JSON.stringify({ dans: cC.dans, note: cC.note }));
    ok('D. Délai d\'« Actualiser » jusqu\'au bloc redessiné sous 3 s', a2.ms < 3000, a2.ms + ' ms');
    await p.click('[data-corps="mouvements"] .tb-tm tr[data-tm="crees"]');
    await p.waitForFunction((e) => Ext.ComponentQuery.query(e).some((x) => x.isVisible(true)), ECRAN, { timeout: 30000 }).catch(() => {});
    ok('D. Clic sur une ligne du bloc : écran « Tickets monnaie »', await p.evaluate((e) => Ext.ComponentQuery.query(e).some((x) => x.isVisible(true)), ECRAN), '');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { nettoyerTout(); } catch (e) { ok('Nettoyage', false, e.message); }
    try { O.nettoyerTout(); } catch (e) { ok('Nettoyage du ticket du client', false, e.message); }
    /* les ventes d'abord (elles renvoient au client), puis les clients */
    C.nettoyer();
    try { O.retirerClients(); } catch (e) { ok('Nettoyage des clients', false, e.message); }
    nettoyerCaisse();
    ok('Données du test retirées, paramètres et disposition du tableau de bord remis', q("SELECT COUNT(*) FROM ticket_monnaie WHERE created_at >= '" + C.DEBUT + "'") === '0'
      && q("SELECT COUNT(*) FROM ticket_monnaie_mouvement WHERE created_at >= '" + C.DEBUT + "'") === '0'
      && q("SELECT COUNT(*) FROM t_role WHERE lg_ROLE_ID = '" + ROLE_C + "'") === '0'
      && q("SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID IN ('" + O.X + "', '" + O.Y + "')") === '0'
      && q("SELECT IFNULL((SELECT txt_VALEUR FROM t_preference_utilisateur WHERE lg_USER_ID = '" + U + "' AND str_CLE = 'tableau-bord'), '#AUCUNE#')") === prefAvant
      && avantParams.every(([k, v]) => q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'") === v), '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
