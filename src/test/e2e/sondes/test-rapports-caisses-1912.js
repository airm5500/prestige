/*
 * RAPPORTS DES CAISSES (demande du 19/12) : le serveur rassemble les rapports du jour des caisses qui ont leur propre
 * Payara. Vrai navigateur, vrais clics, deux vrais Payara :
 *   - le SERVEUR : domaine de BASE (domain8, base providence) ;
 *   - une CAISSE : un second domaine avec SA base (CAISSE_URL, CAISSE_DB, CAISSE_DOMAINE : domain6, laborex_v1_db).
 *     La cle partagee, ecrite par le serveur dans sa base, est recopiee dans celle de la caisse (en officine, la base
 *     est commune : rien a recopier).
 *   - trois fausses caisses servies par ce test : une repond 404 (Prestige trop ancien), une ne repond jamais (delai),
 *     une adresse fermee (injoignable) ; et le serveur lui-meme inscrit comme caisse (deja compte).
 *
 *   A. Liste reglee a l'ecran, par les clics de l'utilisateur (« Ajouter une caisse », saisie dans la grille,
 *      « Enregistrer la liste » confirme dans le bouton) ; adresse fausse refusee avec un message, sans fenetre ; la
 *      cle n'est jamais renvoyee au navigateur.
 *   B. Rapprochement : le fichier rapport-jour-AAAA-MM-JJ.json de la caisse (jour passe) = la ligne de la grille
 *      (donnees et texte) = la reponse du detail = la grille « Requetes lentes » du detail = la page HTML telechargee ;
 *      totaux du jour = serveur + caisse.
 *   C. Etats des caisses dits au-dessus de la grille : joignable, version trop ancienne, injoignable (delai et port
 *      ferme), deja comptee ; l'ecran repond en moins de 12 s malgre la caisse qui ne repond jamais.
 *   D. Route de la caisse protegee : sans signature, signature fausse, heure de plus de 5 min : 403 ; la cle n'apparait
 *      dans aucune reponse vue par le navigateur ni dans le journal des deux Payara.
 *   E. Ergonomie a 1280 x 600, 1366 x 768 et 1920 x 1080 : boutons visibles, en-tetes lisibles, molette jusqu'a la
 *      derniere ligne, detail d'au moins 150 px, aucune fenetre, aucune erreur JavaScript.
 *   F. Bilan avant / apres : parametres des deux bases remis, fichier de la caisse remis, rien d'autre en base.
 *
 * Usage (sous /d/projet/p3/avec-verrou.sh domain6 ...) :
 *   BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 DB_TEST=providence E2E_BASE_LIBRE=1 \
 *   PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain8 CAISSE_URL=http://localhost:13090/prestige \
 *   CAISSE_DB=laborex_v1_db CAISSE_DOMAINE=D:/payara5/payara5/glassfish/domains/domain6 \
 *   node sondes/test-rapports-caisses-1912.js
 */
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFileSync } = require('child_process');
const { chromium } = require('playwright-core');
const { verrouiller, leverVerrous } = require('../gels-vente/commun-gels');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, saisirPeriode } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');

const res = [];
/* cle partagee : jamais dans une ligne de commande ni dans la sortie (Codex 6.2) ; tout detail affiche est masque */
let cleTiree = '';
/* toutes les cles vues (tiree par le test, anciennes du serveur et de la caisse) sont masquees (Codex 6.2, 3e relecture) */
const clesConnues = [];
const retenirCle = (v) => { const j = String(v || '').split('|').pop(); if (j && j !== '<absent>' && clesConnues.indexOf(j) < 0) { clesConnues.push(j); } };
const masquer = (t) => { let x = String(t); for (const k of clesConnues.concat(cleTiree ? [cleTiree] : [])) { if (k.length >= 8) { x = x.split(k).join('<cle>'); } } return x; };
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + masquer(d).slice(0, 600) + ']' : '')); }
/* requete passee par l'entree standard : un echec de mariadb ne cite jamais la requete (donc jamais la cle) */
const sql = (base) => (s) => { try { return execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', base, '-sN'], { input: s, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }).replace(/\r/g, '').trim(); } catch (e) { throw new Error(masquer('mariadb : ' + (e.stderr || e.message))); } };
const q = sql(ENV_E2E.BASE);
const exec = (s) => q(s);
const CAISSE_DB = process.env.CAISSE_DB || 'laborex_v1_db';
const qc = sql(CAISSE_DB);
const CAISSE_URL = process.env.CAISSE_URL || 'http://localhost:13090/prestige';
const CAISSE_DOMAINE = process.env.CAISSE_DOMAINE || 'D:/payara5/payara5/glassfish/domains/domain6';
const CAISSE_PORT = Number(new URL(CAISSE_URL).port);
const SERVEUR_PORT = Number(new URL(process.env.BASE || 'http://localhost:15090/prestige').port);
const LOGIN = ENV_E2E.LOGIN_SUPPORT;
const droit = privilegeEssai(q, exec, LOGIN, 'P_SM_SUPPORT_SERVEUR');
const MARQUE = 'ZZE2E-CAISSE-1912';
const LIBELLE = 'Caisse essai';

const d2 = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + d2(d.getMonth() + 1) + '-' + d2(d.getDate());
const fr = (j) => j.slice(8, 10) + '/' + j.slice(5, 7) + '/' + j.slice(0, 4);
const maintenant = new Date();
const JOUR = iso(maintenant);
const PASSE = iso(new Date(maintenant.getTime() - 2 * 86400000));
const FICHIER = path.join(CAISSE_DOMAINE, 'logs', 'rapport-jour-' + PASSE + '.json');
const nombre = (v) => String(v).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/* rapport du jour passe de la caisse, tel que sa tache de nuit l'aurait garde ; valeurs differentes d'une colonne a
   l'autre, plusieurs postes, des zeros */
function rapportCaisse() {
  const postes = [
    { poste: MARQUE, payara: true, releves: 41, gels: 7, gelsDemarrage: 1, pireGelMs: 4321, causes: {}, origines: {}, veilles: 0, touchesBloquees: 0,
      operationsLentes: 5, originesOperations: {}, requetesLentes: 3, requetesLentesMs: 6900, requetesLentesPireMs: 3100, mariadbLentes: 2,
      mariadbPireS: 1.75, pausesNotables: 4, minutesCoupure: 6, redemarrages: 2 },
    { poste: MARQUE + '-B', payara: false, releves: 12, gels: 0, gelsDemarrage: 0, pireGelMs: 0, causes: {}, origines: {}, veilles: 0, touchesBloquees: 0,
      operationsLentes: 0, originesOperations: {}, requetesLentes: 1, requetesLentesMs: 1250, requetesLentesPireMs: 1250, mariadbLentes: 0,
      mariadbPireS: 0, pausesNotables: 0, minutesCoupure: 0, redemarrages: 0 }];
  const liste = [
    { date: PASSE + 'T09:14:03', poste: MARQUE, utilisateur: 'e2e-caisse', methode: 'GET', route: 'api/v1/vente/{id}/lignes', ms: 3100, statut: 200, coupure: false, sondeId: 'zz1912-a' },
    { date: PASSE + 'T10:40:12', poste: MARQUE, utilisateur: 'e2e-caisse', methode: 'POST', route: 'api/v1/vente/{id}/valider', ms: 2050, statut: 200, coupure: true, sondeId: 'zz1912-b' },
    { date: PASSE + 'T11:02:59', poste: MARQUE, utilisateur: 'e2e-caisse', methode: 'GET', route: 'api/v1/produit/recherche', ms: 1750, statut: 500, coupure: false, sondeId: 'zz1912-c' },
    { date: PASSE + 'T16:20:00', poste: MARQUE + '-B', utilisateur: 'e2e-caisse', methode: 'GET', route: 'api/v1/client/{id}', ms: 1250, statut: 200, coupure: false, sondeId: 'zz1912-d' }];
  return { version: 1, jour: PASSE, produitLe: PASSE + 'T23:59:00', machine: 'CAISSE-ESSAI', domaine: 'domain6', postes,
    totaux: { gels: 7, requetesLentes: 4, operationsLentes: 5, mariadbLentes: 3, pausesNotables: 4, minutesCoupure: 6, redemarrages: 2 },
    postesSansReleve: ['ZZE2E-SANS'], gels: [{ heure: '10:40:15', poste: MARQUE, ms: 4321, cause: 'retour Ajax', origine: 'reseau', ecran: 'vente', chemin: 'api/v1/vente/{id}/valider' }],
    requetesLentes: { seuilMs: 1000, total: 4, totalMs: 8150, pireMs: 3100, plafondAtteint: false, parRoute: [], liste, listeTronquee: false },
    mariadb: { disponible: false, raison: 'MariaDB tourne sur une autre machine : son journal est dans le rapport du serveur', total: 0, totalS: 0, pireS: 0, parClient: [], liste: [], listeTronquee: false },
    ramasseMiettes: { disponible: true, raison: '', pauses: 9, totalMs: 812.5, pireMs: 240.1, notables: 4, seuilNotableMs: 100,
      liste: [{ date: PASSE + 'T10:41:00', ms: 240.1, type: 'Pause Young' }] },
    machineMesures: { mesures: 1440, cpuMachineMax: 97.5, cpuMachineMoyen: 21.3, ramLibreMinMo: 812, disqueLibreMinMo: 20480, disqueEcritureMaxMs: 35.2, gcCollections: 120, gcMs: 900 },
    coupures: [{ debutMinute: PASSE + 'T10:38:00', finMinute: PASSE + 'T10:43:00', minutes: 6, raison: 'base injoignable' }], minutesCoupure: 6,
    redemarrages: [{ date: PASSE + 'T07:30:00', type: 'démarrage' }, { date: PASSE + 'T13:00:00', type: 'démarrage' }],
    fenetres: [{ minute: PASSE + 'T10:40:00', gels: 1, requetesLentes: 1, mariadb: 0, pausesMs: 240.1, coupure: true, postes: [MARQUE] }],
    plafondSonde: false };
}

/* fausses caisses : 404, jamais de reponse */
function fausseCaisse(mode) {
  return new Promise((r) => {
    const s = http.createServer((req, rep) => { if (mode === '404') { rep.writeHead(404); rep.end('Not Found'); } /* sinon : rien, jamais */ });
    s.listen(0, '127.0.0.1', () => r(s));
  });
}
function appelCaisse(route, entetes) {
  return new Promise((r) => {
    const u = new URL(CAISSE_URL + '/api/v1/support/rapport-caisse/' + route);
    http.get({ host: u.hostname, port: u.port, path: u.pathname + u.search, headers: entetes || {} }, (rep) => {
      let t = ''; rep.on('data', (c) => { t += c; }); rep.on('end', () => r({ statut: rep.statusCode, corps: t }));
    }).on('error', (e) => r({ statut: 0, corps: e.message }));
  });
}
const signer = (cle, route, h) => crypto.createHmac('sha256', cle).update('GET\n' + route + '\n' + h).digest('base64url');

process.on('unhandledRejection', (e) => { console.log('attente abandonnee : ' + String(e && e.message || e).split('\n')[0]); });

(async () => {
  const erreurs = [], dialogues = [], reponses = [];
  let b = null, avant = null, fichierAvant = null, faux404 = null, fauxMuet = null, cle = '';
  verrouiller('test-rapports-caisses-1912');
  /* liste des caisses (t_rapport_caisse) et cle partagee */
  const liste = (f) => f("SELECT IFNULL(GROUP_CONCAT(CONCAT(ordre, ',', adresse, ',', port, ',', libelle) ORDER BY ordre SEPARATOR ';'), '') FROM t_rapport_caisse");
  const params = (f) => { const v = liste(f) + '|' + f("SELECT IFNULL((SELECT str_VALUE FROM t_parameters WHERE str_KEY='SUPPORT_RAPPORT_JETON'),'<absent>')"); retenirCle(v); return v; };
  const empreinte = (f) => f("SELECT CONCAT((SELECT COUNT(*) FROM t_application_event), '|', (SELECT COUNT(*) FROM t_role_privelege), '|', (SELECT COUNT(*) FROM t_parameters))");
  try {
    droit.remettre();
    /* fichier lu AVANT de marquer le test commence : une lecture en echec ne fait rien supprimer */
    fichierAvant = fs.existsSync(FICHIER) ? fs.readFileSync(FICHIER) : null;
    avant = { serveur: params(q), caisse: params(qc), empS: empreinte(q), empC: empreinte(qc), debut: q('SELECT NOW()'),
      /* evenements du compte d'essai deja presents : jamais retires (Codex 6.4) */
      evenements: q("SELECT id FROM t_application_event WHERE utilisateur LIKE '%(" + LOGIN + ")%'").split('\n').filter(Boolean) };
    droit.accorder();
    const R = rapportCaisse();
    fs.writeFileSync(FICHIER, JSON.stringify(R));
    faux404 = await fausseCaisse('404');
    fauxMuet = await fausseCaisse('muet');

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    p.on('response', async (r) => { if (/\/api\//.test(r.url())) { try { reponses.push(await r.text()); } catch (e) { /* binaire ou ferme */ } } });
    await connexion(p, LOGIN, 'e2etest');
    await p.evaluate(() => { window.__fenetres = []; Ext.util.Observable.observe(Ext.window.Window, { show: (w) => window.__fenetres.push(w.title || w.xtype) }); });
    await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Rapports des caisses');
    await p.waitForFunction(() => Ext.ComponentQuery.query('rapportscaisses').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    const ecran = '.supportserveur';
    const onglet = (t) => p.locator(ecran + ' .x-tab').filter({ hasText: t }).first();
    const bouton = (t) => p.locator(ecran + ' .x-btn').filter({ hasText: t }).first();

    /* ---------- A. liste reglee a l'ecran, par les clics ---------- */
    await onglet('Caisses à interroger').click();
    await p.waitForTimeout(800);
    const vider = await p.evaluate(() => Ext.ComponentQuery.query('rapportscaisses #rcListe')[0].getStore().getCount());
    for (let i = 0; i < vider; i++) { await p.locator(ecran + ' #' + await p.evaluate(() => Ext.ComponentQuery.query('rapportscaisses #rcListe')[0].getView().getEl().id) + ' .fa-times').first().click(); }
    const saisir = async (adresse, port, libelle) => {
      await bouton('Ajouter une caisse').click();
      await p.waitForTimeout(250);
      await p.keyboard.press('Control+A'); await p.keyboard.type(adresse); await p.keyboard.press('Tab');
      await p.waitForTimeout(150);
      await p.keyboard.press('Control+A'); await p.keyboard.type(String(port)); await p.keyboard.press('Tab');
      await p.waitForTimeout(150);
      await p.keyboard.press('Control+A'); await p.keyboard.type(libelle); await p.keyboard.press('Enter');
      await p.waitForTimeout(150);
    };
    /* adresse fausse : refus dans l'ecran */
    await saisir('http://x/y', 8080, 'Fausse');
    const refusListe = p.waitForResponse((r) => /rapports-caisses\/liste/.test(r.url()) && r.request().method() === 'POST', { timeout: 30000 });
    await bouton('Enregistrer la liste').click();
    const armé = await bouton('Confirmer').count();
    await bouton('Confirmer').click();
    const Rl = await (await refusListe).json();
    const etatListe = await p.evaluate(() => Ext.ComponentQuery.query('rapportscaisses #rcEtat')[0].el.dom.textContent);
    ok('A. 1er clic : le bouton demande confirmation (aucune fenetre)', armé === 1);
    ok('A. adresse fausse : refus dit dans l\'ecran', Rl.success === false && /adresse incorrecte/.test(etatListe), etatListe);
    /* jamais la cle en clair dans la sortie du test (retour de Codex du 19/12) */
    ok('A. adresse fausse : rien d\'enregistre', params(q) === avant.serveur);
    await p.locator(ecran + ' #' + await p.evaluate(() => Ext.ComponentQuery.query('rapportscaisses #rcListe')[0].getView().getEl().id) + ' .fa-times').first().click();
    await saisir('127.0.0.1', CAISSE_PORT, LIBELLE);
    await saisir('127.0.0.1', faux404.address().port, 'Caisse ancienne');
    await saisir('127.0.0.1', fauxMuet.address().port, 'Caisse muette');
    await saisir('127.0.0.1', 1, 'Caisse eteinte');
    await saisir('localhost', SERVEUR_PORT, 'Serveur en double');
    const enreg = p.waitForResponse((r) => /rapports-caisses\/liste/.test(r.url()) && r.request().method() === 'POST', { timeout: 30000 });
    await bouton('Enregistrer la liste').click();
    await bouton('Confirmer').click();
    const El = await (await enreg).json();
    ok('A. liste enregistree : 5 caisses', El.success && El.caisses.length === 5, JSON.stringify(El).slice(0, 300));
    const enBase = liste(q).split(';').map((x) => { const c = x.split(','); return { adresse: c[1], port: Number(c[2]), libelle: c[3] }; });
    ok('A. base = ecran : adresse, port et nom de chaque caisse, dans l\'ordre', JSON.stringify(enBase.map((c) => [c.adresse, c.port, c.libelle]))
      === JSON.stringify([['127.0.0.1', CAISSE_PORT, LIBELLE], ['127.0.0.1', faux404.address().port, 'Caisse ancienne'], ['127.0.0.1', fauxMuet.address().port, 'Caisse muette'],
        ['127.0.0.1', 1, 'Caisse eteinte'], ['localhost', SERVEUR_PORT, 'Serveur en double']]), JSON.stringify(enBase));
    cle = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY='SUPPORT_RAPPORT_JETON'");
    cleTiree = cle;
    ok('A. cle partagee tiree au hasard (43 caracteres)', /^[A-Za-z0-9_-]{43}$/.test(cle), cle.length);
    ok('A. la cle n\'est pas renvoyee a l\'ecran', El.clePrete === true && JSON.stringify(El).indexOf(cle) < 0);
    /* base commune en officine : ici, la caisse a sa propre base, la cle y est recopiee */
    qc("UPDATE t_parameters SET str_VALUE='" + cle + "' WHERE str_KEY='SUPPORT_RAPPORT_JETON'");

    /* ---------- D. route de la caisse protegee ---------- */
    const route = 'periode?du=' + PASSE + '&au=' + JOUR;
    const h = Math.floor(Date.now() / 1000);
    ok('D. sans signature : 403', (await appelCaisse(route)).statut === 403);
    ok('D. signature fausse : 403', (await appelCaisse(route, { 'X-Prestige-Heure': String(h), 'X-Prestige-Signature': signer(cle + 'x', route, h) })).statut === 403);
    ok('D. heure de plus de 5 min : 403', (await appelCaisse(route, { 'X-Prestige-Heure': String(h - 400), 'X-Prestige-Signature': signer(cle, route, h - 400) })).statut === 403);
    ok('D. signature d\'une autre route : 403', (await appelCaisse(route, { 'X-Prestige-Heure': String(h), 'X-Prestige-Signature': signer(cle, 'jour?jour=' + JOUR, h) })).statut === 403);
    const bon = await appelCaisse(route, { 'X-Prestige-Heure': String(h), 'X-Prestige-Signature': signer(cle, route, h) });
    ok('D. bonne signature : 200', bon.statut === 200 && JSON.parse(bon.corps).success === true, bon.statut);

    /* ---------- B / C. periode saisie, grille fusionnee ---------- */
    await onglet('Rapports du jour').click();
    await saisirPeriode(p, 'rapportscaisses #rjAu', fr(PASSE), fr(JOUR));
    /* le champ « Période » peut deja avoir lance l'affichage : seule la demande du clic compte */
    await p.waitForTimeout(300);
    const periode = p.waitForResponse((r) => /\/support\/serveur\/rapports-caisses\?/.test(r.url()) && r.url().indexOf('du=' + PASSE) > 0, { timeout: 60000 });
    const t0 = Date.now();
    await bouton('Afficher').click();
    const P = await (await periode).json();
    const duree = Date.now() - t0;
    await p.waitForFunction((n) => { const o = Ext.ComponentQuery.query('rapportscaisses #ongletRapportJour')[0];
      return o.down('#rjPostes').getStore().getCount() === n && o.el.dom.querySelectorAll('.rc-caisse').length === 5; }, P.postes.length, { timeout: 30000 });
    ok('C. l\'ecran repond malgre la caisse muette : apres le delai de 8 s, avant 12 s', duree >= 7500 && duree < 12000, duree + ' ms');
    const etats = {};
    (P.caisses || []).forEach((c) => { etats[c.libelle] = c.etat; });
    ok('C. etats : joignable, trop ancienne, injoignable (delai, port ferme), deja comptee', etats[LIBELLE] === 'OK' && etats['Caisse ancienne'] === 'ANCIENNE'
      && etats['Caisse muette'] === 'INJOIGNABLE' && etats['Caisse eteinte'] === 'INJOIGNABLE' && etats['Serveur en double'] === 'DOUBLON', JSON.stringify(etats));
    await p.waitForTimeout(400);
    const affiche = await p.evaluate(() => Array.from(document.querySelectorAll('.rapportscaisses .rc-caisse, .supportserveur .rc-caisse')).map((n) => n.textContent));
    ok('C. etats affiches au-dessus de la grille, un par caisse', affiche.length === 5 && /Caisse ancienne : version trop ancienne/.test(affiche.join('|'))
      && /Caisse muette : injoignable \(Pas de réponse en 8 s\.\)/.test(affiche.join('|')) && /Serveur en double : déjà comptée/.test(affiche.join('|')), affiche.join(' | '));
    const source = (P.caisses.find((c) => c.libelle === LIBELLE) || {}).source;
    const lignesG = await p.evaluate(() => Ext.ComponentQuery.query('rapportscaisses #rjPostes')[0].getStore().getRange().map((r) => r.data));
    const champs = ['gels', 'pireGelMs', 'releves', 'requetesLentes', 'requetesLentesPireMs', 'operationsLentes', 'mariadbLentes', 'mariadbPireS', 'pausesNotables', 'minutesCoupure', 'redemarrages', 'payara'];
    R.postes.forEach((x) => {
      const g = lignesG.filter((l) => l.source === source && l.jour === PASSE && l.poste === x.poste);
      ok('B. grille (donnees) = fichier de la caisse : ' + x.poste, g.length === 1 && champs.every((c) => g[0][c] === x[c]) && g[0].sourceLibelle === LIBELLE,
        g.length + ' ' + (g[0] ? champs.filter((c) => g[0][c] !== x[c]).join(',') : ''));
    });
    ok('B. grille : aucune ligne de la caisse en double, aucune du serveur en double', lignesG.some((l) => l.source === source) && lignesG.some((l) => l.source === 'serveur') && lignesG.filter((l) => l.source === 'c:localhost:' + SERVEUR_PORT).length === 0
      && new Set(lignesG.map((l) => l.jour + l.poste + l.source)).size === lignesG.length);
    const vue = await p.evaluate(() => Ext.ComponentQuery.query('rapportscaisses #rjPostes')[0].getView().getEl().id);
    const texte = await p.locator('#' + vue + ' .x-grid-row').filter({ hasText: MARQUE + ' ' }).or(p.locator('#' + vue + ' .x-grid-row').filter({ hasText: 'Payara de la caisse' })).first()
      .locator('.x-grid-cell-inner').allTextContents();
    ok('B. grille (texte) : jour, source, poste, gels, pire gel, requetes', texte[0] === fr(PASSE) && texte[1] === LIBELLE && texte[2].indexOf(MARQUE) === 0
      && /Payara de la caisse/.test(texte[2]) && texte[4] === '7' && texte[5] === nombre(4321) + ' ms' && texte[6] === '3', texte.join(' | '));
    const serveur = P.jours.find((j) => j.jour === PASSE);
    const local = await p.evaluate(async (j) => (await (await fetch('../api/v1/support/serveur/rapport-jour?du=' + j + '&au=' + j)).json()), PASSE);
    const tl = (local.jours[0] || {}).totaux || {};
    ok('B. totaux du jour = serveur + caisse, colonne par colonne', serveur && Object.keys(R.totaux).every((k) => serveur.totaux[k] === (tl[k] || 0) + R.totaux[k]),
      JSON.stringify(serveur && serveur.totaux) + ' / ' + JSON.stringify(tl));

    /* detail : clic sur la ligne de la caisse */
    const detail = p.waitForResponse((r) => /rapports-caisses\/jour\?/.test(r.url()) && r.url().indexOf(encodeURIComponent(source)) > 0, { timeout: 60000 });
    await p.locator('#' + vue + ' .x-grid-row').filter({ hasText: 'Payara de la caisse' }).first().click();
    const D = await (await detail).json();
    const trier = (o) => Array.isArray(o) ? o.map(trier) : o && typeof o === 'object' ? Object.keys(o).sort().reduce((a, k) => { a[k] = trier(o[k]); return a; }, {}) : o;
    const sansGarde = (o) => { const c = trier(o); delete c.garde; return c; };
    const sansCompte = (o) => { const c = JSON.parse(JSON.stringify(o)); c.requetesLentes.liste.forEach((x) => { delete x.utilisateur; }); return c; };
    ok('B. detail (reponse) = fichier de la caisse, entierement, hors compte des utilisateurs', D.success && JSON.stringify(sansGarde(D.rapport)) === JSON.stringify(trier(sansCompte(R))), JSON.stringify(D).slice(0, 200));
    ok('D. le compte des utilisateurs ne passe pas d\'un poste a l\'autre', JSON.stringify(D).indexOf('e2e-caisse') < 0);
    await p.waitForTimeout(500);
    const det = await p.evaluate(() => { const o = Ext.ComponentQuery.query('rapportscaisses #ongletRapportJour')[0];
      return { resume: o.down('#rjResume').el.dom.textContent, req: o.down('#rjRequetes').getStore().getRange().map((r) => r.data), gels: o.down('#rjGels').getStore().getCount(),
        pauses: o.down('#rjPauses').getStore().getCount(), ev: o.down('#rjEvenements').getStore().getCount() }; });
    ok('B. detail : resume nomme la caisse, le jour et les totaux du fichier', det.resume.indexOf(LIBELLE + ', ' + fr(PASSE) + ' : 7 gel(s), 4 requête(s)') === 0, det.resume.slice(0, 200));
    ok('B. detail : requetes lentes = fichier, ligne a ligne', JSON.stringify(det.req.map((x) => [x.date, x.poste, x.route, x.ms, x.statut, x.sondeId]))
      === JSON.stringify(R.requetesLentes.liste.map((x) => [x.date, x.poste, x.route, x.ms, x.statut, x.sondeId])));
    ok('B. detail : gels, pauses, coupures et demarrages = fichier', det.gels === 1 && det.pauses === 1 && det.ev === 3, JSON.stringify(det).slice(-80));

    /* page telechargee */
    const tel = p.waitForEvent('download', { timeout: 120000 });
    await bouton('Télécharger').click();
    const dl = await tel;
    const html = fs.readFileSync(await dl.path(), 'utf8');
    ok('B. page : nom de la periode', new RegExp('rapports-caisses-.+-' + PASSE + '-au-' + JOUR + '\\.html$').test(dl.suggestedFilename()), dl.suggestedFilename());
    const partie = html.split('<h1 class="source">' + LIBELLE + '</h1>')[1] || '';
    ok('B. page : une partie pour la caisse, apres celle du serveur', html.indexOf('<h1 class="source">Serveur ') > 0 && partie.length > 0);
    const lignesHtml = R.requetesLentes.liste.filter((x) => (partie.match(/<tr>[\s\S]*?<\/tr>/g) || []).some((t) => t.indexOf('>' + x.sondeId + '<') >= 0
      && t.indexOf('>' + x.route + '<') >= 0 && t.indexOf('>' + x.ms + '<') >= 0 && t.indexOf('>' + x.poste + '<') >= 0));
    ok('B. page : chaque requete lente du fichier, avec route, duree, poste', lignesHtml.length === R.requetesLentes.liste.length, lignesHtml.length);
    ok('B. page : aucun compte d\'utilisateur de la caisse', partie.indexOf('e2e-caisse') < 0);
    ok('B. page : totaux du fichier', partie.indexOf('Gels : 7 ; opérations lentes de la vente : 5 ; requêtes lentes de Payara (plus d\'1 s) : 4') >= 0);
    ok('B. page : caisses non lues nommees, serveur en double non repete', /Caisses non lues :[^<]*Caisse ancienne[^<]*Caisse muette[^<]*Caisse eteinte[^<]*Serveur en double/.test(html)
      && html.indexOf('<h1 class="source">Serveur en double</h1>') < 0, (html.match(/Caisses non lues :[^<]*/) || [''])[0]);

    /* ---------- D. la cle ne sort pas ---------- */
    ok('D. cle absente de toute reponse vue par le navigateur', reponses.length > 5 && reponses.every((t) => t.indexOf(cle) < 0), reponses.length);
    const journaux = [ENV_E2E.PAYARA_DOMAINE, CAISSE_DOMAINE].map((d) => { try { return fs.readFileSync(path.join(d, 'logs', 'server.log'), 'utf8'); } catch (e) { return null; } });
    ok('D. cle absente du journal des deux Payara (journaux lus)', journaux.every((t) => t !== null && t.length > 0 && t.indexOf(cle) < 0));

    /* ---------- E. ergonomie, trois tailles ---------- */
    for (const [w, hh] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: hh });
      await p.waitForTimeout(700);
      const box = await p.evaluate(() => Ext.ComponentQuery.query('rapportscaisses #rjPostes')[0].getView().getEl().dom.getBoundingClientRect().toJSON());
      await p.mouse.move(box.x + 40, box.y + 20);
      for (let i = 0; i < 15; i++) { await p.mouse.wheel(0, 300); await p.waitForTimeout(40); }
      const E = await p.evaluate(() => {
        const o = Ext.ComponentQuery.query('rapportscaisses #ongletRapportJour')[0], g = o.down('#rjPostes'), v = g.getView().getEl().dom;
        const r = (c) => c.el.dom.getBoundingClientRect();
        const rows = v.querySelectorAll('.x-grid-row'), last = rows[rows.length - 1], st = g.getStore();
        /* la derniere ligne visible est le dernier enregistrement du magasin (Codex 6.3) */
        const dernierNoeud = st.getCount() ? g.getView().getNode(st.getAt(st.getCount() - 1)) : null;
        const dessus = (el) => { const x = el.getBoundingClientRect(); const e = document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2); return el.contains(e) || e === el; };
        return { afficher: r(o.down('#rjAfficher')).right, telB: r(o.down('#rjTelecharger')).bottom, telR: r(o.down('#rjTelecharger')).right,
          cliquables: dessus(o.down('#rjAfficher').el.dom) && dessus(o.down('#rjTelecharger').el.dom),
          derniere: !!last && last === dernierNoeud && last.getBoundingClientRect().bottom <= v.getBoundingClientRect().bottom + 1,
          coupes: Ext.ComponentQuery.query('rapportscaisses #rjPostes gridcolumn').filter((c) => !c.hidden).filter((c) => { const t = c.el.down('.x-column-header-text').dom; return t.scrollWidth > t.parentNode.clientWidth + 1; }).map((c) => c.text),
          detail: o.down('#rjDetail').getHeight(), largeur: document.documentElement.scrollWidth };
      });
      const W = w;
      ok('E. ' + w + 'x' + hh + ' : Afficher et Télécharger visibles et cliquables', E.afficher <= W && E.telR <= W && E.telB <= hh && E.cliquables, JSON.stringify(E));
      ok('E. ' + w + 'x' + hh + ' : en-tetes lisibles (colonne Source comprise)', E.coupes.length === 0, E.coupes.join(', '));
      ok('E. ' + w + 'x' + hh + ' : molette jusqu\'a la derniere ligne', E.derniere);
      ok('E. ' + w + 'x' + hh + ' : detail d\'au moins 150 px', E.detail >= 150, E.detail);
    }
    const fen = await p.evaluate(() => window.__fenetres);
    ok('E. aucune fenetre ni boite de message', dialogues.length === 0 && fen.length === 0, dialogues.concat(fen).join(' | '));
    ok('E. aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('deroulement', false, e.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    [faux404, fauxMuet].forEach((s) => { if (s) { s.closeAllConnections && s.closeAllConnections(); s.close(); } });
    const net = [];
    /* remise en une seule transaction : une erreur au milieu ne laisse jamais une liste a moitie remise (Codex 6.4) */
    const remettre = (f, v, liste) => {
      const [l, j] = v.split('|');
      const ordres = ['START TRANSACTION;'];
      if (j === '<absent>') { ordres.push("DELETE FROM t_parameters WHERE str_KEY='SUPPORT_RAPPORT_JETON';"); }
      if (liste) {
        ordres.push('DELETE FROM t_rapport_caisse;');
        l.split(';').filter(Boolean).forEach((x) => { const c = x.split(','); ordres.push("INSERT INTO t_rapport_caisse (ordre, adresse, port, libelle) VALUES (" + Number(c[0]) + ", '"
          + c[1].replace(/'/g, "''") + "', " + Number(c[2]) + ", '" + c.slice(3).join(',').replace(/'/g, "''") + "');"); });
      }
      if (j !== '<absent>') { ordres.push("UPDATE t_parameters SET str_VALUE='" + j.replace(/'/g, "''") + "' WHERE str_KEY='SUPPORT_RAPPORT_JETON';"); }
      ordres.push('COMMIT;');
      f(ordres.join('\n'));
    };
    /* deux remises independantes : l'echec de l'une n'empeche jamais l'autre (Codex 6.4, 3e relecture) */
    try { if (avant) { remettre(q, avant.serveur, true); } } catch (e) { net.push('parametres du serveur : ' + masquer(e.message)); }
    try { if (avant) { remettre(qc, avant.caisse, false); } } catch (e) { net.push('parametres de la caisse : ' + masquer(e.message)); }
    try { if (fichierAvant) { fs.writeFileSync(FICHIER, fichierAvant); } else if (avant) { fs.rmSync(FICHIER, { force: true }); } } catch (e) { net.push('fichier : ' + e.message); }
    try { droit.reprendre(); } catch (e) { net.push('droit : ' + e.message); }
    try { if (avant) { exec("DELETE FROM t_application_event WHERE created_at >= '" + avant.debut + "' AND utilisateur LIKE '%(" + LOGIN + ")%'"
      + (avant.evenements.length ? " AND id NOT IN (" + avant.evenements.map((x) => "'" + x.replace(/'/g, "''") + "'").join(',') + ')' : '')); } } catch (e) { net.push('evenements : ' + e.message); }
    ok('F. nettoyage sans erreur', net.length === 0, net.join(' | '));
    if (avant) {
      ok('F. bilan : parametres du serveur et de la caisse remis', params(q) === avant.serveur && params(qc) === avant.caisse);
      ok('F. bilan : fichier de la caisse remis', fichierAvant ? fs.readFileSync(FICHIER).equals(fichierAvant) : !fs.existsSync(FICHIER));
      ok('F. bilan : rien d\'autre en base (evenements, droits, parametres), serveur et caisse', empreinte(q) === avant.empS && empreinte(qc) === avant.empC,
        avant.empS + ' / ' + empreinte(q) + ' ; ' + avant.empC + ' / ' + empreinte(qc));
    }
    leverVerrous();
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' verifications');
    process.exit(ko ? 1 : 0);
  }
})();
