/* PLAN DU 31/12, POINT 4 : VENTES TERMINEES, SOUS LE TICKET : ENVOI PAR WHATSAPP (PDF) ET BOUTON PDF.
 * Quatre ventes au comptant closes (quantites et prix differents) : sans numero, numero sur la vente, numero invalide
 * note sur la vente, client avec numero de fiche. Par la vue « Vente terminées » (1280 x 600), service WhatsApp Web
 * d'essai lance par le test (rien ne sort du poste) :
 *  - numero propose et son origine = base ; vide, invalide : refus sous le champ, rien ne part ;
 *  - envoi : un message, bon numero, PDF, legende sans nom ni montant ; numero note sur la vente si elle n'en avait
 *    pas, jamais remplace sinon ;
 *  - rapprochement : PDF recu = PDF du bouton « PDF » = images de l'apercu (pages, taille du papier, encre) ;
 *    journal des messages (origine TICKET_VENTE, utilisateur) ; montant et articles : le texte du ticket de l'apercu ;
 *  - double clic : un seul envoi ; compte en mode test : « simulé », rien ne part ;
 *  - bilan : montants, statut, dates, stock, mouvements de la vente inchanges ; delai du PDF sous 5 s. */
const C = require('../audits/commun');
const { ok, q, ADMIN, ENV_E2E } = C;
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const droit = require('../support/privilege-essai')(q, C.exec, ENV_E2E.LOGIN, 'P_SM_VENTE');
const N = { vente: '0700003112', neuf: '0500003113', fiche: '0100003114' };
const JETON = crypto.randomBytes(18).toString('hex'), SAUV = 'e2e_wa_compte_3112';
const RECUS = [];
const service = http.createServer((req, rep) => { let c = ''; req.on('data', (x) => { c += x; }); req.on('end', () => {
  if (req.method === 'POST' && /\/messages$/.test(req.url)) { let m = {}; try { m = JSON.parse(c); } catch (e) { /* illisible */ } RECUS.push(m);
    const bon = req.headers.authorization === 'Bearer ' + JETON; rep.writeHead(bon ? 200 : 401, { 'Content-Type': 'application/json' }); rep.end(JSON.stringify(bon ? { id: 'E2E-3112-' + RECUS.length } : { error: 'jeton' })); return; }
  rep.writeHead(200, { 'Content-Type': 'application/json' }); rep.end('{}'); }); });
const lirePdf = (o) => { const f = path.join(os.tmpdir(), 'e2e-3112-' + crypto.randomBytes(4).toString('hex')); fs.writeFileSync(f + '.pdf', o);
  try { const i = execFileSync('pdfinfo', [f + '.pdf'], { encoding: 'utf8' }); execFileSync('pdftoppm', ['-r', '60', '-gray', f + '.pdf', f]);
    const im = fs.readdirSync(os.tmpdir()).filter((x) => x.startsWith(path.basename(f) + '-')).sort().map((x) => path.join(os.tmpdir(), x));
    const e = im.map((x) => { const b = fs.readFileSync(x); fs.unlinkSync(x); return crypto.createHash('md5').update(b).digest('hex') + ':' + (b.reduce((s, v) => s + (v < 128 ? 1 : 0), 0) > 300); });
    const t = i.match(/Page size:\s+([\d.]+) x ([\d.]+)/); return { pages: Number(i.match(/Pages:\s+(\d+)/)[1]), l: Number(t[1]), h: Number(t[2]), empreinte: e.join(','),
      images: execFileSync('pdfimages', ['-list', f + '.pdf'], { encoding: 'utf8' }).split(/\r?\n/).slice(2).filter((x) => x.trim() && !/smask/.test(x)).map((x) => x.trim().split(/\s+/).slice(3, 5).join('x')).join(',') }; } finally { fs.unlinkSync(f + '.pdf'); } };
const vente = (id) => q("SELECT CONCAT_WS('|', str_STATUT, int_PRICE, int_CUST_PART, b_IS_CANCEL, dt_CREATED, dt_UPDATED, (SELECT COUNT(*) FROM hmvtproduit h JOIN t_preenregistrement_detail d USING(lg_PREENREGISTREMENT_DETAIL_ID) WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID), (SELECT COUNT(*) FROM mvttransaction m WHERE m.vente_id = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
const note = (id) => q("SELECT IFNULL(str_PHONE_CUSTOME, '') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
const journal = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', telephone, origine, simule, utilisateur_id) ORDER BY created_at, id), '') FROM whatsapp_message WHERE created_at >= '" + DEBUT + "' AND telephone IN ('" + Object.values(N).join("','") + "')");

(async () => {
  q('DROP TABLE IF EXISTS ' + SAUV + '; CREATE TABLE ' + SAUV + " AS SELECT * FROM whatsapp_compte WHERE mode = 'WEB'");
  const defaut = q("SELECT QUOTE(str_VALUE) FROM t_parameters WHERE str_KEY = 'KEY_WHATSAPP_MODE_DEFAUT'");
  await new Promise((r) => service.listen(0, '127.0.0.1', r));
  const compte = (test) => q("UPDATE whatsapp_compte SET actif = 1, mode_test = " + test + ", web_url = 'http://127.0.0.1:" + service.address().port + "', web_jeton = '" + JETON + "', web_regles = NULL WHERE mode = 'WEB'");
  compte(0); q("UPDATE t_parameters SET str_VALUE = 'WEB' WHERE str_KEY = 'KEY_WHATSAPP_MODE_DEFAUT'");
  droit.remettre(); C.ouvrirCaisse();
  const { b, p, api, erreurs } = await C.connecter();
  let clientAvant = null, client = null;
  try {
    const v = C.venteComptant(api), P = [C.produit(0, 60), C.produit(1, 60), C.produit(2, 60)];
    const creer = async (l) => { let id = null; for (const [x, n] of l) { id = await v.ajouter(x, n, id); } await v.cloturer(id); return id; };
    const v1 = await creer([[P[0], 2], [P[1], 1]]), v2 = await creer([[P[1], 3]]), v3 = await creer([[P[2], 1]]), v4 = await creer([[P[0], 1], [P[1], 2], [P[2], 4]]);
    client = q("SELECT lg_CLIENT_ID FROM t_client WHERE str_STATUT = 'enable' LIMIT 1");
    clientAvant = q("SELECT CONCAT_WS(',', CONCAT('str_TELEPHONE = ', QUOTE(str_TELEPHONE)), CONCAT('str_ADRESSE = ', QUOTE(str_ADRESSE)), CONCAT('bool_CONSENT_WHATSAPP = ', IFNULL(bool_CONSENT_WHATSAPP + 0, 'NULL'))) FROM t_client WHERE lg_CLIENT_ID = '" + client + "'");
    q("UPDATE t_client SET str_TELEPHONE = '" + N.fiche + "', str_ADRESSE = 'RUE DU TEST', bool_CONSENT_WHATSAPP = 1 WHERE lg_CLIENT_ID = '" + client + "'");
    q("UPDATE t_preenregistrement SET str_PHONE_CUSTOME = '" + N.vente + "' WHERE lg_PREENREGISTREMENT_ID = '" + v2 + "'; UPDATE t_preenregistrement SET str_PHONE_CUSTOME = '123' WHERE lg_PREENREGISTREMENT_ID = '" + v3 + "'; UPDATE t_preenregistrement SET lg_CLIENT_ID = '" + client + "', str_PHONE_CUSTOME = '' WHERE lg_PREENREGISTREMENT_ID = '" + v4 + "'; UPDATE t_preenregistrement SET str_PHONE_CUSTOME = '' WHERE lg_PREENREGISTREMENT_ID = '" + v1 + "'");
    const toutes = [v1, v2, v3, v4], avant = toutes.map(vente);
    ok('Préparation : quatre ventes closes', avant.every((x) => /^is_Closed/.test(x)), avant.join(' ; '));
    await p.setViewportSize({ width: 1280, height: 600 });
    await require('../ligne-comptant/commun').ouvrirEcran(p, 'ventemanager');
    await p.waitForFunction(() => Ext.ComponentQuery.query('ventemanager #query').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    const W = 'window[itemId=apercuTicketVente] ';
    const ouvrir = async (id) => {
      const ref = q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
      await vues.saisir(p, 'ventemanager #query', ref); await vues.cliquer(p, 'ventemanager #rechercher');
      const l = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first(); await l.waitFor({ timeout: 30000 }); await p.waitForTimeout(500);
      const num = p.waitForResponse((r) => /ticket-vente\/.*\/numero/.test(r.url()), { timeout: 20000 }).catch(() => null);
      const img = p.waitForResponse((r) => /\/image(\?|$)/.test(r.url()), { timeout: 60000 });
      await l.locator('img[data-qtip="Aperçu du ticket"]').first().click(); const j = await (await img).json(); await num; await p.waitForTimeout(500); return j;
    };
    const champ = () => p.evaluate((w) => { const c = Ext.ComponentQuery.query(w + '#apercuTicketNumero')[0]; return c ? c.getValue() : 'absent'; }, W);
    const retour = () => p.evaluate((w) => { const c = Ext.ComponentQuery.query(w + '#apercuTicketRetour')[0]; return c ? c.el.dom.textContent : ''; }, W);
    const envoyer = async (double) => { const r = p.waitForResponse((x) => /\/whatsapp$/.test(x.url()), { timeout: 60000 }); const id = await p.evaluate((w) => Ext.ComponentQuery.query(w + '#apercuTicketWhatsApp')[0].getId(), W);
      await (double ? p.dblclick('#' + id) : p.click('#' + id)); const j = await (await r).json(); await p.waitForTimeout(700); return j; };
    const fermer = async () => { await p.evaluate((w) => Ext.ComponentQuery.query(w.trim()).forEach((x) => x.close()), W); await p.waitForTimeout(300); };
    const pdf = async () => { const r = p.context().waitForEvent('request', { predicate: (x) => /ticket-vente\/.*\/pdf/.test(x.url()), timeout: 20000 }); r.catch(() => {}); await vues.cliquer(p, W + '#apercuTicketPdf'); const u = (await r).url(); const t = Date.now();
      const o = await p.evaluate(async (x) => { const f = await fetch(x); const a = new Uint8Array(await f.arrayBuffer()); let s = ''; a.forEach((c) => { s += String.fromCharCode(c); }); return { type: f.headers.get('content-type'), nom: f.headers.get('content-disposition'), b: btoa(s) }; }, u);
      for (const g of p.context().pages()) { if (g !== p) { await g.close().catch(() => {}); } } return Object.assign(o, { ms: Date.now() - t, octets: Buffer.from(o.b, 'base64') }); };

    /* 1. vente sans numero */
    const i1 = await ouvrir(v1);
    const geo = await p.evaluate((w) => ['#apercuTicketNumero', '#apercuTicketWhatsApp', '#apercuTicketPdf', '#apercuTicketImprimer'].map((x) => { const r = Ext.ComponentQuery.query(w + x)[0].el.dom.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), Math.round(r.top), Math.round(r.bottom)]; }), W);
    const bas = await p.evaluate(() => { const r = document.querySelectorAll('.apercu-ticket-image')[0].getBoundingClientRect(), c = Ext.ComponentQuery.query('#apercuTicketContenu')[0].el.dom.getBoundingClientRect(); return [r.left >= c.left - 1 && r.right <= c.right + 1, c.bottom]; });
    ok('Ergonomie 1280 x 600 : champ et boutons visibles, sous le ticket, sans se couvrir', geo.every((g) => g[0] >= 0 && g[1] <= 1280 && g[3] <= 600 && g[2] >= bas[1] - 1) && geo[0][1] <= geo[1][0] && bas[0], JSON.stringify(geo) + ' ' + bas);
    if (process.env.E2E_CAPTURES) { await p.screenshot({ path: process.env.E2E_CAPTURES + '/ticket-whatsapp-3112.png' }); }
    ok('Vente sans numéro : champ vide, invitation à saisir', await champ() === '' && /Aucun numéro/.test(await retour()), await retour());
    await vues.cliquer(p, W + '#apercuTicketWhatsApp'); await p.waitForTimeout(400); const e1 = await retour();
    await vues.saisir(p, W + '#apercuTicketNumero', '12345'); await vues.cliquer(p, W + '#apercuTicketWhatsApp'); await p.waitForTimeout(600);
    ok('Vide ou invalide : refus expliqué, rien ne part, rien n\'est noté', /invalide/i.test(e1) && /invalide/i.test(await retour()) && RECUS.length === 0 && note(v1) === '', e1 + ' / ' + await retour());
    await vues.saisir(p, W + '#apercuTicketNumero', '05 00 00 31 13');
    const r1 = await envoyer(true);
    ok('Double clic : un seul message, au numéro saisi', r1.success && RECUS.length === 1 && String(RECUS[0].to).endsWith(N.neuf), JSON.stringify(r1));
    ok('Numéro enregistré sur la vente, et c\'est dit', note(v1) === N.neuf && /enregistré sur la vente/.test(await retour()), note(v1) + ' ' + await retour());
    const media = RECUS[0].media || {}; const recu = Buffer.from(String(media.data || media.base64 || media.contenu || '').replace(/^data:[^,]*,/, ''), 'base64');
    const f1 = await pdf();
    ok('Bouton PDF : document PDF affiché dans l\'onglet, sous 5 s', /application\/pdf/.test(f1.type) && /^inline; filename="Ticket_/.test(f1.nom) && f1.ms < 5000, f1.nom + ' ' + f1.ms + ' ms');
    if (recu.length && process.env.E2E_CAPTURES) { fs.writeFileSync(process.env.E2E_CAPTURES + '/ticket-3112.pdf', recu); }
    const a = lirePdf(recu), c = lirePdf(f1.octets);
    ok('Rapprochement : PDF reçu = PDF du bouton = tickets de l\'aperçu (pages, papier, encre)', JSON.stringify(a) === JSON.stringify(c) && a.pages === i1.tickets.length && /true/.test(a.empreinte)
      && Math.abs(a.h / a.l - i1.tickets[0].hauteurPoints / i1.tickets[0].largeurPoints) < 0.03
      && a.images === i1.tickets.map((t) => t.largeurPoints + 'x' + t.hauteurPoints).join(','), JSON.stringify([a, c, i1.tickets[0].largeurPoints, i1.tickets[0].hauteurPoints]));
    const leg = String(RECUS[0].text || RECUS[0].caption || '');
    ok('Légende : référence et date, ni produit ni montant', /^Votre ticket n° /.test(leg) && ![P[0], P[1]].some((x) => leg.includes(String(x.nom || '§').trim().slice(0, 12))) && !/ F\b/.test(leg), leg);
    await fermer();

    /* 2. numero sur la vente : jamais remplace */
    await ouvrir(v2);
    ok('Numéro de la vente proposé', await champ() === N.vente && /enregistré sur la vente/.test(await retour()), await champ());
    await vues.saisir(p, W + '#apercuTicketNumero', N.neuf); await envoyer();
    ok('Autre numéro saisi : envoyé, celui de la vente gardé', RECUS.length === 2 && String(RECUS[1].to).endsWith(N.neuf) && note(v2) === N.vente, note(v2));
    await fermer();
    /* 3. numero inutilisable */
    await ouvrir(v3); ok('Numéro inutilisable sur la vente : non proposé', await champ() === '', await champ());
    await vues.saisir(p, W + '#apercuTicketNumero', N.neuf); await envoyer(); ok('Remplacé par le numéro saisi', note(v3) === N.neuf && RECUS.length === 3, note(v3)); await fermer();
    /* refus du service : le numero saisi n'est pas garde */
    q("UPDATE t_preenregistrement SET str_PHONE_CUSTOME = '' WHERE lg_PREENREGISTREMENT_ID = '" + v3 + "'; UPDATE whatsapp_compte SET actif = 0 WHERE mode = 'WEB'");
    await ouvrir(v3); await vues.saisir(p, W + '#apercuTicketNumero', N.neuf); const rf = await envoyer();
    ok('Envoi refusé (compte coupé) : dit, et le numéro n\'est pas noté sur la vente', rf.success === false && /non envoyé/.test(await retour()) && note(v3) === '' && RECUS.length === 3, await retour());
    compte(0); await fermer();
    /* 4. fiche du client */
    await ouvrir(v4); ok('Numéro de la fiche proposé', await champ() === N.fiche && /fiche du client/.test(await retour()), await champ());
    q("UPDATE t_client SET bool_CONSENT_WHATSAPP = 0 WHERE lg_CLIENT_ID = '" + client + "'");
    const envois = RECUS.length, rs = await envoyer();
    ok('Client ayant demandé l\'arrêt (STOP), numéro dans le champ téléphone : rien ne part', rs.success === false && /STOP/.test(await retour()) && RECUS.length === envois, await retour());
    q("UPDATE t_client SET str_TELEPHONE = '01 (00) 00-31 14' WHERE lg_CLIENT_ID = '" + client + "'");
    const rp = await envoyer();
    ok('Même client, numéro saisi avec parenthèses : rien ne part', rp.success === false && /STOP/.test(await retour()) && RECUS.length === envois, await retour());
    q("UPDATE t_client SET str_TELEPHONE = '" + N.fiche + "' WHERE lg_CLIENT_ID = '" + client + "'");
    q("UPDATE t_client SET bool_CONSENT_WHATSAPP = 1 WHERE lg_CLIENT_ID = '" + client + "'");
    compte(1); const r4 = await envoyer();
    ok('Compte en mode test : « simulé », rien ne part, le numéro de la fiche n\'est pas recopié sur la vente', r4.success && /simul/i.test(await retour()) && RECUS.length === 3 && note(v4) === '', await retour());
    await fermer();
    ok('Journal des messages : trois envois, la tentative refusée et la simulation, bon utilisateur', journal() === [N.neuf + '/TICKET_VENTE/0/', N.neuf + '/TICKET_VENTE/0/', N.neuf + '/TICKET_VENTE/0/', N.neuf + '/TICKET_VENTE/0/', N.fiche + '/TICKET_VENTE/1/'].map((x) => x + ADMIN).join(), journal());
    ok('Bilan : ventes (montants, statut, dates, stock, règlements) inchangées', JSON.stringify(toutes.map(vente)) === JSON.stringify(avant));
    const anonyme = await (await b.newContext()).newPage(); const u = (process.env.BASE || '') + '/api/v1/ticket-vente/reedition/' + v1 + '/pdf';
    const an = await anonyme.request.get(u); ok('Sans connexion : refusé', an.status() === 401, an.status());
    droit.retirer();
    const p2 = await (await b.newContext()).newPage(); await vues.connexion(p2, ENV_E2E.LOGIN, 'e2etest'); /* droits lus a la connexion */
    const sd = await p2.evaluate(async (id) => { const l = []; for (const [m, x, c] of [['GET', 'reedition/' + id + '/pdf'], ['GET', id + '/numero'], ['POST', 'reedition/' + id + '/whatsapp', '{"numero":"0500003113"}']]) { l.push((await fetch('../api/v1/ticket-vente/' + x, { method: m, headers: { 'Content-Type': 'application/json' }, body: c })).status); } return l.join(); }, v1);
    droit.remettre();
    ok('Sans le droit « Ventes terminées » : PDF, numéro et envoi refusés', sd === '403,403,403', sd);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) { ok('Parcours sans exception', false, x.stack); await p.screenshot({ path: (process.env.E2E_CAPTURES || '.') + '/ticket-erreur-3112.png' }).catch(() => {}); } finally {
    droit.remettre();
    if (clientAvant) { q('UPDATE t_client SET ' + clientAvant + " WHERE lg_CLIENT_ID = '" + client + "'"); }
    const nums = "('" + Object.values(N).join("','") + "')";
    q('DELETE FROM whatsapp_message WHERE telephone IN ' + nums + " AND created_at >= '" + DEBUT + "'; DELETE FROM whatsapp_discussion WHERE numero IN " + nums + " AND created_at >= '" + DEBUT + "'");
    q('UPDATE whatsapp_compte w JOIN ' + SAUV + ' s ON s.mode = w.mode SET w.actif = s.actif, w.mode_test = s.mode_test, w.web_url = s.web_url, w.web_jeton = s.web_jeton, w.web_regles = s.web_regles, w.updated_at = s.updated_at, w.updated_by = s.updated_by, w.sante = s.sante, w.sante_raison = s.sante_raison, w.sante_maj = s.sante_maj');
    q('DROP TABLE ' + SAUV + '; UPDATE t_parameters SET str_VALUE = ' + defaut + " WHERE str_KEY = 'KEY_WHATSAPP_MODE_DEFAUT'");
    C.nettoyer(); await b.close(); service.close();
    ok('Retrait complet', q("SELECT COUNT(*) FROM t_preenregistrement WHERE str_PHONE_CUSTOME IN " + nums) === '0' && journal() === '' && q("SELECT CONCAT(actif, mode_test) FROM whatsapp_compte WHERE mode = 'WEB'") === '01');
  }
  process.exit(C.bilan() ? 1 : 0);
})();
