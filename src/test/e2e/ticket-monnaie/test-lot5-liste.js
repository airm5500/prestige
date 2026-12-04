/* TICKET MONNAIE, LOT 5 : LISTE DU MENU « TICKETS MONNAIE », DETAIL, REIMPRESSION, FICHE CLIENT.
 *
 * Jeu d'essai (caisse du compte d'essai, plafond 3 000 F par ticket le temps du test) :
 *  - T1, exemple du cahier : 2 000 F, 800 utilises en reglement de vente, 500 rembourses (ecran du lot 4), solde 700 ;
 *    rattache a un client d'essai. L'utilisation (lot 6) et le rattachement (lot 7) n'ont pas encore d'ecrivain : ils
 *    sont poses en base, marques, et retires.
 *  - T2 : 600 F rembourse en entier (SOLDE) ; T3 : 450 F sans autre mouvement.
 *  - 22 tickets d'essai (numeros ZZT5...) pour la pagination.
 * Rapprochement : liste a l'ecran (lignes, colonnes, totaux) = reponse = base, pour chaque filtre ; T1 figure dans
 * « Règlement vente » avec 800 et dans « Hors règlement vente » avec 500, son initial n'est compte qu'une fois ;
 * detail (clic sur la ligne) = base ; fiche client = base ; ticket reimprime (apercu) = base.
 * Ergonomie et delais : 1 280 x 600, pagination (20 par page) et barre de pagination visibles ; affichage de la liste
 * et apercu de reimpression sous plafond ; aucune fenetre.
 * Lancement seul : node src/test/e2e/ticket-monnaie/test-lot5-liste.js
 */
const { C, L, ok, q, U, n, auJour, nettoyerCaisse, ouvrirCaisse, ajouter, lire, poster, val, mettreDeCote, codeEssai } = require('./commun');

const PARAMS = ['KEY_TICKET_MONNAIE_CREATION_ACTIF', 'KEY_TICKET_MONNAIE_PLAFOND', 'KEY_TICKET_MONNAIE_PLAFOND_SESSION',
  'KEY_TICKET_MONNAIE_PLAFOND_REMBOURSEMENT'];
const avantParams = PARAMS.map((k) => [k, q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'")]);
const poser = (k, v) => q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + k + "'");
const SUFFIXE = String(Date.now()).slice(-6);
const MARQUE = 'ZZE2E-TM5-' + SUFFIXE;
const ROLE_C = MARQUE + '-RC';
const CLIENT = MARQUE + '-CL', CODE_CLIENT = 'ZZ5' + SUFFIXE;
const PREFIXE_PAGES = 'ZZT5' + SUFFIXE.slice(-3);
const ventesDuTest = [];
const VCTR = "testextjs.app.getController('VenteCtr')";
const ECRAN = 'ticketsmonnaie';

function preparer() {
  q("INSERT INTO t_role (lg_ROLE_ID, str_NAME, str_DESIGNATION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_C + "', '" + ROLE_C + "', '" + ROLE_C + "', 'CUSTOMER', 'enable', NOW(), NOW());"
    + " INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT LEFT(CONCAT('" + ROLE_C + "-', str_NAME), 40), '" + ROLE_C + "', lg_PRIVELEGE_ID, NOW(), NOW() FROM t_privilege"
    + " WHERE str_NAME IN ('P_TICKET_MONNAIE_CONSULTER', 'P_TICKET_MONNAIE_REMBOURSER');"
    + " INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('" + ROLE_C + "', '" + ROLE_C + "', '" + U + "', NOW(), NOW());"
    + " INSERT INTO t_client (lg_CLIENT_ID, str_CODE_INTERNE, str_FIRST_NAME, str_LAST_NAME, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('" + CLIENT + "', '" + CODE_CLIENT + "', 'ZZE2E', '" + MARQUE + "', 'enable', NOW(), NOW())");
}
/* 22 tickets d'essai pour la pagination, montants differents (poses apres les controles des filtres) */
function ticketsPages() {
  const emp = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '" + U + "'");
  for (let i = 0; i < 22; i++) {
    const id = MARQUE + '-P' + i, mt = 100 + 7 * i;
    q("INSERT INTO ticket_monnaie (id, numero, montant_recu, montant_du, montant_remis, montant_initial, solde, emplacement_id, createur_id, statut)"
      + " VALUES ('" + id + "', '" + PREFIXE_PAGES + String(i).padStart(2, '0') + "', " + (mt + 1000) + ", " + mt + ", 0, " + mt + ", " + mt + ", '" + emp + "', '" + U + "', 'EN_COURS');"
      + " INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens, solde_avant, solde_apres, cle_idempotence, user_id)"
      + " VALUES ('" + id + "-M', '" + id + "', 'CREATION', " + mt + ", 1, 0, " + mt + ", '" + id + "-C', '" + U + "')");
  }
}

const venteEnCours = (p) => p.evaluate((c) => { const v = eval(c).current; return v ? v.lgPREENREGISTREMENTID : null; }, VCTR);
async function venteAvecTicket(p, cip, ticketVoulu) {
  await L.nouvelleVente(p);
  await ajouter(p, cip);
  const id = await venteEnCours(p);
  L.noterVente(id);
  ventesDuTest.push(id);
  const data = (await poster(p, '../api/v1/vente/net/vno', { venteId: id, remiseId: '', checkUg: false })).data || {};
  const net = data.montantNet;
  const recu = Math.ceil((net + ticketVoulu + 1) / 1000) * 1000 + 1000;
  const due = recu - net, remis = due - ticketVoulu;
  const corps = { venteId: id, typeVenteId: '1', natureVenteId: '1', devis: false, remiseId: '', userVendeurId: U, montantRecu: recu,
    montantRemis: remis, montantPaye: net, totalRecap: data.montant, partTP: 0, typeRegleId: '1', clientId: '', nom: '', commentaire: '',
    banque: '', lieux: '', marge: data.marge || 0, data, reglements: [{ typeReglement: '1', montant: net, montantAttentu: net }], monnaieRemiseEffective: remis };
  const r = await poster(p, '../api/v1/vente/cloturer/vno', corps);
  if (!r.success || !r.ticketMonnaie) { throw new Error('Ticket non créé : ' + JSON.stringify(r).slice(0, 300)); }
  await p.evaluate((c) => { try { eval(c).resetAll(); } catch (e) { /* ecran deja remis */ } }, VCTR);
  return { venteId: id, numero: r.ticketMonnaie.numero, montant: r.ticketMonnaie.montant, vente: q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'") };
}
const rembourserApi = (p, numero, montant, cle) => p.evaluate(async ([nu, m, k, cd]) => {
  const r = await fetch('../api/v1/tickets-monnaie/' + encodeURIComponent(nu) + '/remboursements', { method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Client-Ref': k }, body: JSON.stringify({ montant: m, code: cd }) }); return r.json(); }, [numero, montant, cle, codeEssai(numero)]);

/* ---- ecran ---- */
const ecran = (p, js) => p.evaluate(([e, code]) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0]; return v ? eval(code) : null; }, [ECRAN, js]);
async function cliquerFiltre(p, itemId) {
  const rep = p.waitForResponse((x) => /\/tickets-monnaie\/liste/.test(x.url()), { timeout: 30000 });
  rep.catch(() => {});
  await L.vues.cliquer(p, ECRAN + ' #' + itemId);
  const t0 = Date.now();
  const r = await rep;
  await p.waitForTimeout(700);
  return { corps: await r.json().catch(() => ({})), ms: Date.now() - t0 };
}
/* lignes affichees dans la grille (texte des cellules) et texte des totaux */
const grille = (p) => ecran(p, "v.down('#tmGrille').getStore().getRange().map((r) => [r.get('numero'), r.get('montantFiltre'), r.get('initial'), r.get('utilise'), r.get('rembourse'), r.get('solde'), r.get('client'), r.get('statut')])");
const cellules = (p) => p.evaluate((e) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0];
  return Array.from(v.down('#tmGrille').getEl().dom.querySelectorAll('.x-grid-row')).map((r) => Array.from(r.querySelectorAll('.x-grid-cell')).map((c) => c.innerText.trim())); }, ECRAN);
const totaux = (p) => ecran(p, "v.down('#tmTotaux').getEl().dom.innerText");
const sansEspaces = (t) => String(t || '').replace(/[\s  ]/g, ' ').replace(/(\d) (\d)/g, '$1$2');
const fenetres = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox, window').filter((w) => w.isVisible()).map((w) => w.title || w.xtype));

/* base : par filtre, les tickets du jour de cet emplacement et leurs mouvements retenus */
function baseFiltre(types, prefixe) {
  const cond = "t.created_at >= CURDATE()" + (prefixe ? " AND t.numero LIKE '" + prefixe + "%'" : " AND t.numero NOT LIKE 'ZZT5%'");
  const ligne = q("SELECT CONCAT_WS('|', COUNT(DISTINCT t.id), IFNULL(SUM(DISTINCT 0), 0)) FROM ticket_monnaie t WHERE " + cond);
  const tickets = q("SELECT IFNULL(GROUP_CONCAT(x.numero ORDER BY x.numero), '') FROM (SELECT DISTINCT t.numero FROM ticket_monnaie t JOIN ticket_monnaie_mouvement m ON m.ticket_id = t.id"
    + " WHERE " + cond + " AND m.created_at >= CURDATE()" + (types ? " AND m.type IN (" + types + ")" : "") + ") x");
  const montant = n(q("SELECT IFNULL(SUM(CASE WHEN m.type = 'CORRECTION' THEN m.sens * m.montant ELSE m.montant END), 0) FROM ticket_monnaie t JOIN ticket_monnaie_mouvement m ON m.ticket_id = t.id"
    + " WHERE " + cond + " AND m.created_at >= CURDATE()" + (types ? " AND m.type IN (" + types + ")" : " AND m.type IN ('UTILISATION', 'REMBOURSEMENT')")));
  const initial = n(q("SELECT IFNULL(SUM(t.montant_initial), 0) FROM ticket_monnaie t WHERE " + cond + " AND t.numero IN ('" + tickets.split(',').join("','") + "')"));
  return { ligne, tickets, montant, initial };
}

function nettoyerTout() {
  const v = "'" + ventesDuTest.filter(Boolean).join("','") + "'";
  q("CREATE TEMPORARY TABLE e2e_tm5_t AS SELECT id FROM ticket_monnaie WHERE vente_origine_id IN (" + v + ") OR (createur_id = '" + U + "' AND created_at >= '" + C.DEBUT + "') OR id LIKE '" + MARQUE + "%';"
    + " CREATE TEMPORARY TABLE e2e_tm5_m AS SELECT mvt_caisse_id id FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm5_t) AND mvt_caisse_id IS NOT NULL;"
    + " DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM e2e_tm5_m);"
    + " DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (SELECT id FROM e2e_tm5_m);"
    + " DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM e2e_tm5_m);"
    + " DELETE FROM ticket_monnaie_impression WHERE ticket_id IN (SELECT id FROM e2e_tm5_t);"
    + " DELETE FROM ticket_monnaie_mouvement WHERE ticket_id IN (SELECT id FROM e2e_tm5_t);"
    + " DELETE FROM ticket_monnaie WHERE id IN (SELECT id FROM e2e_tm5_t);"
    + " DROP TEMPORARY TABLE e2e_tm5_t; DROP TEMPORARY TABLE e2e_tm5_m;"
    + " DELETE FROM t_role_user WHERE lg_ROLE_ID = '" + ROLE_C + "'; DELETE FROM t_role_privelege WHERE lg_ROLE_ID = '" + ROLE_C + "'; DELETE FROM t_role WHERE lg_ROLE_ID = '" + ROLE_C + "';"
    + " DELETE FROM t_client WHERE lg_CLIENT_ID = '" + CLIENT + "'");
  avantParams.forEach(([k, val0]) => poser(k, val0));
}

(async () => {
  let sess = null;
  try {
    mettreDeCote();
    poser(PARAMS[0], '1'); poser(PARAMS[1], '3000'); poser(PARAMS[2], '10000'); poser(PARAMS[3], '1000');
    preparer();
    const P = L.produitSimple(77);
    const cip = L.cip(P);
    sess = await C.connecter();
    const p = sess.p;
    await p.setViewportSize({ width: 1280, height: 600 });
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    const impressions = [];
    await p.route('**/api/v1/tickets-monnaie/*/reimpression', (r) => { impressions.push(r.request().url()); r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); });
    await p.route('**/api/v1/tickets-monnaie/remboursements/*/impression', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
    await p.waitForFunction(() => { const nv = Ext.ComponentQuery.query('navigation')[0];
      return nv && nv.getStore().getRootNode().childNodes.length > 0 && !nv.getStore().isLoading(); }, null, { timeout: 120000 });
    await ouvrirCaisse(p);
    const T1 = await venteAvecTicket(p, cip, 2000);
    const T2 = await venteAvecTicket(p, cip, 600);
    const T3 = await venteAvecTicket(p, cip, 450);
    /* T1 : utilisation de 800 (ecrivain au lot 6) et rattachement au client (lot 7), poses en base */
    q("UPDATE ticket_monnaie SET solde = solde - 800, client_id = '" + CLIENT + "' WHERE numero = '" + T1.numero + "';"
      + " INSERT INTO ticket_monnaie_mouvement (id, ticket_id, type, montant, sens, solde_avant, solde_apres, cle_idempotence, user_id, motif)"
      + " SELECT '" + MARQUE + "-U', id, 'UTILISATION', 800, -1, 2000, 1200, '" + MARQUE + "-U', '" + U + "', 'fixture lot 5' FROM ticket_monnaie WHERE numero = '" + T1.numero + "'");
    const r1 = await rembourserApi(p, T1.numero, 500, 'r1-' + SUFFIXE);
    const r2 = await rembourserApi(p, T2.numero, 600, 'r2-' + SUFFIXE);
    ok('Préparation : T1 2 000 (800 utilisés, 500 remboursés, solde 700), T2 600 remboursé (soldé), T3 450', T1.montant === 2000 && T2.montant === 600 && T3.montant === 450
      && r1.success && r1.soldeApres === 700 && r2.success && r2.statut === 'SOLDE', JSON.stringify([r1, r2]));

    /* ================= liste : filtres sur les mouvements ================= */
    await L.ouvrirEcran(p, ECRAN);
    await L.visible(p, ECRAN + ' #tmNumero');
    ok('Ouverture sur l\'onglet « Ticket » (guichet), comme au lot 4', await ecran(p, "v.getActiveTab().itemId") === 'tmOngletTicket', '');
    const repListe = p.waitForResponse((x) => /\/tickets-monnaie\/liste/.test(x.url()), { timeout: 30000 });
  repListe.catch(() => {});
    const tL = Date.now();
    await p.locator('.x-tab').filter({ hasText: /^\s*Liste\s*$/ }).first().click();
    const premier = await (await repListe).json();
    const msListe = Date.now() - tL;
    await p.waitForTimeout(700);
    ok('Délai d\'affichage de la liste (onglet « Liste ») sous 2 s', msListe < 2000, msListe + ' ms');
    const attendus = {
      TOUS: { tickets: [T1, T2, T3].map((t) => t.numero).sort().join(','), montant: 800 + 500 + 600, initial: 3050 },
      REGLEMENT: { tickets: T1.numero, montant: 800, initial: 2000 },
      HORS_REGLEMENT: { tickets: [T1.numero, T2.numero].sort().join(','), montant: 1100, initial: 2600 } };
    const bases = { TOUS: baseFiltre(null), REGLEMENT: baseFiltre("'UTILISATION'"), HORS_REGLEMENT: baseFiltre("'REMBOURSEMENT', 'CORRECTION'") };
    for (const [filtre, bouton] of [['TOUS', 'tmFTous'], ['REGLEMENT', 'tmFReglement'], ['HORS_REGLEMENT', 'tmFHors']]) {
      const r = filtre === 'TOUS' ? { corps: premier } : await cliquerFiltre(p, bouton);
      const lignes = (await grille(p)).filter((x) => !String(x[0]).startsWith('ZZT5'));
      const tot = r.corps.totaux || {};
      const att = attendus[filtre], base = bases[filtre];
      const numeros = lignes.map((x) => x[0]).sort().join(',');
      const t1 = lignes.find((x) => x[0] === T1.numero);
      ok('Filtre ' + filtre + ' : écran = réponse = base = attendu (tickets ' + att.tickets + ', montant ' + att.montant + ', initial ' + att.initial + ' compté une fois)',
        numeros === att.tickets && base.tickets === att.tickets && n(tot.montantFiltre) - (filtre === 'TOUS' ? 0 : 0) === att.montant && base.montant === att.montant
        && n(tot.initial) === att.initial && base.initial === att.initial && n(tot.nombre) === att.tickets.split(',').length,
        JSON.stringify({ ecran: numeros, base, totaux: tot }));
      if (filtre === 'REGLEMENT') { ok('Règlement vente : T1 avec 800', t1 && t1[1] === 800, JSON.stringify(t1)); }
      if (filtre === 'HORS_REGLEMENT') { ok('Hors règlement vente : T1 avec 500, T2 avec 600 ; T1 figure dans les deux filtres', t1 && t1[1] === 500 && lignes.find((x) => x[0] === T2.numero)[1] === 600, JSON.stringify(lignes)); }
      const txt = sansEspaces(await totaux(p));
      ok('Filtre ' + filtre + ' : la barre des totaux affiche les mêmes chiffres', txt.includes(att.tickets.split(',').length + ' ticket(s)') && txt.includes('initial ' + att.initial + ' F')
        && (filtre === 'TOUS' || txt.includes('total du filtre ' + att.montant + ' F')), txt);
    }
    const cel = (await cellules(p)).find((x) => x[0] === T1.numero) || [];
    ok('Ligne T1 à l\'écran : client par son nom et ses prénoms (plan du 04/12, plus le code interne), vente, montants en F', cel.includes('ZZE2E ' + MARQUE) && cel.includes(T1.vente) && !cel.join(' ').includes(CODE_CLIENT)
      && sansEspaces(cel.join('|')).includes('2000 F') && sansEspaces(cel.join('|')).includes('700 F'), JSON.stringify(cel));
    /* etat SOLDE */
    await L.vues.cliquer(p, ECRAN + ' #tmFTous');
    await p.waitForTimeout(800);
    await L.vues.choisir(p, ECRAN + ' #tmStatut', /^Soldé$/);
    const rs = await cliquerFiltre(p, 'tmListeChercher');
    ok('État « Soldé » : T2 seul', (rs.corps.data || []).map((x) => x.numero).join(',') === T2.numero, JSON.stringify(rs.corps.data));
    await L.vues.choisir(p, ECRAN + ' #tmStatut', /^Tous$/);
    /* ================= pagination et ergonomie ================= */
    ticketsPages();
    /* par date de creation : memes tickets (tous crees aujourd'hui) */
    await L.vues.choisir(p, ECRAN + ' #tmDateSur', /^création$/);
    const rc = await cliquerFiltre(p, 'tmListeChercher');
    ok('Date de création : les trois tickets et les 22 d\'essai, mouvements de tout temps', (rc.corps.data || []).length === 20 && n(rc.corps.total) === 25, JSON.stringify(rc.corps.totaux));
    await L.vues.choisir(p, ECRAN + ' #tmDateSur', /^mouvement$/);

    await L.vues.saisir(p, ECRAN + ' #tmRecherche', PREFIXE_PAGES);
    const rp1 = await cliquerFiltre(p, 'tmListeChercher');
    const page1 = (await grille(p)).length;
    const ergo = await p.evaluate((e) => { const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0];
      const vis = (c) => { const b = c.getEl().dom.getBoundingClientRect(); return b.height > 0 && b.top >= 0 && b.bottom <= window.innerHeight + 1 && b.right <= window.innerWidth + 1; };
      const pager = v.down('#tmOngletListe').down('pagingtoolbar'); const g = v.down('#tmGrille'); const vue = g.getView().getEl().dom;
      return { pager: vis(pager), barre: vis(v.down('#tmBarreListe')), defile: vue.scrollHeight > vue.clientHeight, info: pager.getEl().dom.innerText }; }, ECRAN);
    ok('Pagination : 22 tickets d\'essai, 20 sur la première page ; barre des filtres et barre de pagination visibles à 1 280 × 600, la grille défile',
      n(rp1.corps.total) === 22 && page1 === 20 && ergo.pager && ergo.barre && ergo.defile, JSON.stringify(ergo));
    const repP2 = p.waitForResponse((x) => /\/tickets-monnaie\/liste/.test(x.url()), { timeout: 30000 });
  repP2.catch(() => {});
    await L.vues.cliquer(p, ECRAN + ' pagingtoolbar #next');
    const p2 = await (await repP2).json();
    await p.waitForTimeout(600);
    const attenduP = Array.from({ length: 22 }, (x, i) => 100 + 7 * i).reduce((a, b) => a + b, 0);
    ok('Page 2 : les 2 derniers ; les totaux portent sur les 22 (initial ' + attenduP + ' = base)', (await grille(p)).length === 2 && n(p2.totaux.initial) === attenduP
      && n(q("SELECT SUM(montant_initial) FROM ticket_monnaie WHERE numero LIKE '" + PREFIXE_PAGES + "%'")) === attenduP, JSON.stringify(p2.totaux));
    /* T1, le plus ancien, est en page 2 derriere les tickets d'essai : la caissiere le cherche par son numero */
    await L.vues.saisir(p, ECRAN + ' #tmRecherche', T1.numero);
    await cliquerFiltre(p, 'tmListeChercher');

    /* ================= detail par clic sur la ligne ================= */
    const repD = p.waitForResponse((x) => /\/tickets-monnaie\/TM\d+(\?|$)/.test(x.url()), { timeout: 30000 });
  repD.catch(() => {});
    await p.locator('.x-grid-row').filter({ visible: true, hasText: T1.numero }).first().click();
    await repD;
    await p.waitForTimeout(700);
    const fiche = sansEspaces(await ecran(p, "v.down('#tmFiche').getEl().dom.innerText"));
    ok('Clic sur T1 : onglet « Ticket », fiche = base (initial 2 000, solde 700, création, utilisation 800, remboursement 500)', await ecran(p, "v.getActiveTab().itemId") === 'tmOngletTicket'
      && fiche.includes('Montant initial : 2000 F') && fiche.includes('Solde : 700 F') && /Utilisation\s+-800 F/.test(fiche) && /Remboursement\s+-500 F/.test(fiche)
      && q("SELECT CONCAT_WS('|', montant_initial, solde) FROM ticket_monnaie WHERE numero = '" + T1.numero + "'") === '2000|700', fiche);

    /* ================= reimpression du ticket ================= */
    const tA = Date.now();
    const ap = await lire(p, '../api/v1/tickets-monnaie/' + T1.numero + '/apercu');
    const msAp = Date.now() - tA;
    const doc = (ap.tickets || [])[0];
    const lt = doc ? L.lireTicket(doc) : { paires: {} };
    const titre = doc ? doc.blocs.filter((b) => b.id === 'TITRE').map((b) => b.elements.map((e) => e.a).join(' ')).join(' ') : '';
    ok('Réimpression (aperçu) = base : n° ' + T1.numero + ', vente ' + T1.vente + ', montant 2 000, DUPLICATA', JSON.stringify(lt.paires).includes(T1.numero) && JSON.stringify(lt.paires).includes(T1.vente)
      && n(val(lt.paires, /^MONTANT$|^Montant$/)) === 2000 && /DUPLICATA/i.test(titre), JSON.stringify(lt.paires) + ' ' + titre);
    ok('Délai de la réimpression (construction complète) sous 2 s', msAp < 2000, msAp + ' ms');
    await L.vues.cliquer(p, ECRAN + ' #tmReimprimerTicket');
    await p.waitForTimeout(800);
    /* plan du 04/12 : un ticket a code se reimprime avec l'accord d'un responsable (joue par test-plan0412-code-liste.js) :
       le premier clic montre les champs de l'accord, sans rien demander au serveur */
    ok('Bouton « Réimprimer le ticket monnaie » : T1 a un code, accord d\'un responsable demandé dans l\'écran, aucune demande, aucune fenêtre', impressions.length === 0
      && await ecran(p, "v.down('#tmDupAccord').isVisible(true)") && (await fenetres(p)).length === 0, JSON.stringify(impressions));
    await p.keyboard.press('Escape');

    /* ================= fiche client ================= */
    const lc = await lire(p, '../api/v1/tickets-monnaie/liste?clientId=' + CLIENT + '&dateSur=creation&du=2000-01-01&au=' + auJour() + '&limit=50');
    ok('Fiche client (service) : T1 seul, solde 700 = base', (lc.data || []).map((x) => x.numero).join(',') === T1.numero && n(lc.totaux.solde) === 700
      && q("SELECT SUM(solde) FROM ticket_monnaie WHERE client_id = '" + CLIENT + "'") === '700', JSON.stringify(lc.totaux));
    await L.ouvrirEcran(p, 'ordonnanceclient').catch(() => {});
    const vueFiche = await p.evaluate((cl) => { const f = Ext.ComponentQuery.query('ordofichesclient')[0]; if (!f) { return false; }
      const onglets = f.up('tabpanel'); if (onglets) { onglets.setActiveTab(f); } f.ouvrir(cl); return true; }, CLIENT);
    await p.waitForTimeout(2500);
    const panneau = await p.evaluate(() => { const f = Ext.ComponentQuery.query('ordofichesclient')[0]; const x = f && f.down('#fcTicketsMonnaie');
      return x ? { visible: x.isVisible(true), texte: x.getEl() ? x.getEl().dom.innerText : '' } : null; });
    ok('Fiche client (écran) : panneau « Tickets monnaie », monnaie disponible 700 F, T1 « En cours »', vueFiche && panneau && panneau.visible && sansEspaces(panneau.texte).includes('Monnaie disponible : 700 F')
      && panneau.texte.includes(T1.numero) && /En cours/.test(panneau.texte), JSON.stringify(panneau));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { nettoyerTout(); } catch (e) { ok('Nettoyage', false, e.message); }
    C.nettoyer();
    nettoyerCaisse();
    ok('Données du test retirées, paramètres remis', q("SELECT COUNT(*) FROM ticket_monnaie WHERE created_at >= '" + C.DEBUT + "'") === '0'
      && q("SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID = '" + CLIENT + "'") === '0' && q("SELECT COUNT(*) FROM t_role WHERE lg_ROLE_ID = '" + ROLE_C + "'") === '0'
      && avantParams.every(([k, v]) => q("SELECT IFNULL(MAX(str_VALUE), '') FROM t_parameters WHERE str_KEY = '" + k + "'") === v), '');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
