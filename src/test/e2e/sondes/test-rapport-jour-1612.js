/*
 * RAPPORT DU JOUR (plan des sondes, etapes C et D, 16/12) : vrai navigateur, vrais clics, vrai journal du Payara.
 *
 *   A. Requete lente provoquee par l'ecran : la table t_serveur_vie est verrouillee 1,8 s (LOCK TABLES ... WRITE) au
 *      moment du clic reel sur l'onglet « Arrêts » de « Stabilité du serveur » : l'appel GET .../historique dure plus
 *      d'une seconde.
 *   B. Rapprochement : la ligne du journal du Payara (logs/requetes-lentes-AAAA-MM-JJ.log) = la ligne du rapport du
 *      jour (reponse de l'ecran) = la ligne de la grille « Requêtes lentes » (donnees ET texte affiche) = la page HTML
 *      telechargee : heure, route avec {id}, duree, statut, utilisateur, poste, identifiant de la sonde ; cet
 *      identifiant est celui que le navigateur a envoye (en-tete X-Sonde-Id de l'appel) ; total du poste dans la
 *      grille du haut = lignes du journal de ce poste ce jour.
 *   C. Periode saisie au clavier dans le champ « Période » (aujourd'hui seul) : la grille du haut ne montre que ce
 *      jour ; une periode de plus de 31 jours est refusee avec un message, sans fenetre.
 *   D. Ergonomie a 1280 x 600 : boutons Afficher et Télécharger visibles sans defilement horizontal, en-tetes de la
 *      grille du haut lisibles en entier, detail d'au moins 150 px, aucune fenetre, aucune erreur JavaScript.
 *   E. Bilan avant / apres : exactement une ligne de plus au journal pour l'appel provoque ; total du rapport + 1 ;
 *      rien en base (evenements du support, parametres, droits) ; aucun rapport garde pour aujourd'hui (seuls les
 *      jours passes le sont) ; la ligne du test retiree du journal a la fin, et elle seule.
 *
 * Verrou du domaine, pris puis leve. Rien de nominatif : le texte du test cherche aussi qu'aucun nom de client n'est
 * sorti (aucune lecture de colonnes nominatives).
 * Usage : BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 DB_TEST=providence E2E_BASE_LIBRE=1 \
 *         PAYARA_DOMAINE=D:/payara5/payara5/glassfish/domains/domain8 node sondes/test-rapport-jour-1612.js
 */
const fs = require('fs');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { chromium } = require('playwright-core');
const { verrouiller, leverVerrous } = require('../gels-vente/commun-gels');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, saisirPeriode } = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined && d !== '' ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-e', s], { encoding: 'utf8' });
const LOGIN = ENV_E2E.LOGIN_SUPPORT;
const droit = privilegeEssai(q, exec, LOGIN, 'P_SM_SUPPORT_SERVEUR');
const PARAM = 'SONDE_GELS_ACTIF';
const ROUTE = 'api/v1/support/serveur/historique';

const d2 = (n) => String(n).padStart(2, '0');
const maintenant = new Date();
const JOUR = maintenant.getFullYear() + '-' + d2(maintenant.getMonth() + 1) + '-' + d2(maintenant.getDate());
const JOUR_FR = JOUR.slice(8, 10) + '/' + JOUR.slice(5, 7) + '/' + JOUR.slice(0, 4);
const LOGS = path.join(ENV_E2E.PAYARA_DOMAINE, 'logs');
const FICHIER = path.join(LOGS, 'requetes-lentes-' + JOUR + '.log');
const RAPPORT_GARDE = path.join(LOGS, 'rapport-jour-' + JOUR + '.json');
const lignes = () => { try { return fs.readFileSync(FICHIER, 'utf8').split('\n').filter(Boolean); } catch (e) { return []; } };
const lire = (l) => { try { return JSON.parse(l); } catch (e) { return null; } };
let LIGNES_AVANT = null;
/* ligne du test : son identifiant de sonde (pris dans l'en-tete envoye), son compte et sa route ; jamais une autre
   ligne du meme compte (retour de Codex du 16/12) */
let SONDE_ID = null;
const estDuTest = (o) => o && SONDE_ID !== null && o.sondeId === SONDE_ID && o.utilisateur === LOGIN && o.route === ROUTE;
const nouvelles = () => LIGNES_AVANT === null ? [] : lignes().slice(LIGNES_AVANT.length).map(lire).filter(Boolean);
function retirerLignes() {
  if (LIGNES_AVANT === null) { return 0; }
  const t = lignes();
  const garde = t.filter((l, i) => i < LIGNES_AVANT.length || !estDuTest(lire(l)));
  if (garde.length !== t.length) { fs.writeFileSync(FICHIER, garde.length ? garde.join('\n') + '\n' : ''); }
  return t.length - garde.length;
}
const empreinteBase = () => q("SELECT CONCAT((SELECT COUNT(*) FROM t_application_event), '|', (SELECT COUNT(*) FROM t_role_privelege), '|', "
  + "(SELECT COUNT(*) FROM t_parameters))");

/* verrou de t_serveur_vie tenu ms millisecondes, par une connexion a part ; resolu quand le verrou est pose */
function verrouillerTable(ms) {
  const c = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '--unbuffered', '-e',
    'LOCK TABLES t_serveur_vie WRITE; SELECT \'pose\'; DO SLEEP(' + (ms / 1000) + '); UNLOCK TABLES;']);
  const fin = new Promise((r) => c.on('exit', r));
  const pose = new Promise((r, ko) => { c.stdout.on('data', (b) => { if (/pose/.test(String(b))) { r(); } }); c.on('error', ko); setTimeout(() => ko(new Error('verrou non pose')), 10000); });
  return { pose, fin };
}

/* une attente de reponse restee sans suite ne doit jamais arreter le test avant son nettoyage */
process.on('unhandledRejection', (e) => { console.log('attente abandonnee : ' + String(e && e.message || e).split('\n')[0]); });

(async () => {
  const erreurs = [], dialogues = [];
  let b = null, PARAM_AVANT = null, BASE_AVANT = null, DEBUT_SQL = null;
  verrouiller('test-rapport-jour-1612');
  try {
    droit.remettre();
    /* empreinte prise avant toute ecriture du test (droit d'essai, parametre), comparee apres leur retrait */
    DEBUT_SQL = q('SELECT NOW()');
    BASE_AVANT = empreinteBase();
    droit.accorder();
    PARAM_AVANT = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'");
    q("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = '" + PARAM + "'");
    LIGNES_AVANT = lignes();

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await connexion(p, LOGIN, 'e2etest');
    /* toute fenetre montree pendant le test est comptee, meme refermee ensuite */
    await p.evaluate(() => { window.__fenetres = []; Ext.util.Observable.observe(Ext.window.Window, { show: (w) => window.__fenetres.push(w.title || w.xtype) }); });
    await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Stabilité du serveur');
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    const onglet = (titre) => p.locator('.supportserveur .x-tab').filter({ hasText: titre }).first();

    /* ---------- rapport avant : total du jour pour ce poste ---------- */
    const rapportAvant = p.waitForResponse((r) => r.url().indexOf('/support/serveur/rapport-jour/' + JOUR) >= 0, { timeout: 120000 });
    await onglet('Rapport du jour').click();
    const avant = (await (await rapportAvant).json()).rapport;
    ok('rapport du jour affiche a l\'ouverture de l\'onglet', avant && avant.jour === JOUR, avant && avant.jour);
    ok('aucun rapport garde pour aujourd\'hui (seuls les jours passes)', !fs.existsSync(RAPPORT_GARDE));

    /* ---------- A. requete lente provoquee par le clic reel sur « Arrêts » ---------- */
    const v = verrouillerTable(1800);
    await v.pose;
    const requete = p.waitForRequest((r) => r.url().indexOf('/support/serveur/historique') >= 0, { timeout: 30000 });
    const reponse = p.waitForResponse((r) => r.url().indexOf('/support/serveur/historique') >= 0, { timeout: 60000 });
    const t0 = Date.now();
    await onglet('Arrêts').click();
    const enTetes = (await requete).headers();
    await reponse;
    const dureeNav = Date.now() - t0;
    await v.fin;
    const sondeId = enTetes['x-sonde-id'] || '';
    SONDE_ID = sondeId;
    ok('A. appel de l\'ecran de plus d\'une seconde', dureeNav >= 1000, dureeNav + ' ms');
    ok('A. la sonde marque l\'appel (X-Sonde-Id)', /^[A-Za-z0-9_.:-]{4,80}$/.test(sondeId), sondeId);
    let du = [];
    for (let i = 0; i < 40 && du.length === 0; i++) { await p.waitForTimeout(250); du = nouvelles().filter(estDuTest); }
    ok('E. exactement une ligne au journal pour l\'appel provoque', du.length === 1, JSON.stringify(du));
    const L = du[0] || {};
    ok('B. journal : route avec la forme des routes, duree, statut, compte', L.route === ROUTE && L.ms >= 1000 && L.ms <= dureeNav + 50
      && L.statut === 200 && L.utilisateur === LOGIN && L.methode === 'GET', JSON.stringify(L));
    ok('B. journal : identifiant de la sonde = en-tete envoye par le navigateur', L.sondeId === sondeId, L.sondeId + ' / ' + sondeId);
    ok('B. journal : poste renseigne, jamais une adresse', !!L.poste && !/^\d+\.\d+\.\d+\.\d+$/.test(L.poste), L.poste);

    /* ---------- C. periode saisie au clavier : aujourd'hui seul ---------- */
    await onglet('Rapport du jour').click();
    const periode = p.waitForResponse((r) => /\/support\/serveur\/rapport-jour\?/.test(r.url()), { timeout: 120000 });
    const detail = p.waitForResponse((r) => r.url().indexOf('/support/serveur/rapport-jour/' + JOUR) >= 0, { timeout: 120000 });
    await saisirPeriode(p, 'supportserveur #rjAu', JOUR_FR, JOUR_FR);
    await p.locator('.supportserveur .x-btn').filter({ hasText: 'Afficher' }).first().click();
    const P = await (await periode).json();
    const apres = (await (await detail).json()).rapport;
    ok('C. periode saisie : la requete porte du = au = aujourd\'hui', P.success && P.du === JOUR && P.au === JOUR, P.du + ' ' + P.au);
    const lignesHaut = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #rjPostes')[0].getStore().getRange().map((r) => r.data));
    ok('C. grille du haut : ce jour seulement', lignesHaut.length > 0 && lignesHaut.every((x) => x.jour === JOUR), lignesHaut.map((x) => x.jour + ' ' + x.poste).join(', '));

    /* ---------- B. rapprochement journal = rapport = grille = page telechargee ---------- */
    const R = (apres.requetesLentes.liste || []).filter((x) => x.sondeId === sondeId && x.route === ROUTE);
    ok('B. rapport : une ligne pour l\'appel', R.length === 1, JSON.stringify(R));
    const r0 = R[0] || {};
    const champs = ['date', 'poste', 'utilisateur', 'methode', 'route', 'ms', 'statut', 'sondeId'];
    ok('B. rapport = journal, champ par champ', champs.every((c) => r0[c] === L[c]), champs.filter((c) => r0[c] !== L[c]).map((c) => c + ':' + r0[c] + '/' + L[c]).join(' '));
    /* les appels du rapport lui-meme peuvent durer plus d'une seconde et sont notes a leur fin, apres son calcul : hors
       comparaison ; le reste du rapport = les lignes du journal du jour, une a une, et une de plus que le rapport d'avant */
    const horsRapport = (x) => !/support\/serveur\/rapport-jour/.test(x.route);
    const cle = (x) => [x.date, x.poste, x.route, x.ms, x.sondeId || ''].join('|');
    const duRapport = (r) => (r.requetesLentes.liste || []).filter(horsRapport).map(cle).sort();
    const duJournal = lignes().map(lire).filter((o) => o && o.route && String(o.date).slice(0, 10) === JOUR && horsRapport(o)).map(cle).sort();
    ok('E. rapport = journal du jour, ligne a ligne (hors appels du rapport)', JSON.stringify(duRapport(apres)) === JSON.stringify(duJournal),
      duRapport(apres).length + ' / ' + duJournal.length);
    ok('E. rapport : une ligne de plus qu\'avant, celle de l\'appel', duRapport(apres).length === duRapport(avant).length + 1
      && duRapport(apres).indexOf(cle(L)) >= 0 && duRapport(avant).indexOf(cle(L)) < 0, duRapport(avant).length + ' -> ' + duRapport(apres).length);
    const duPoste = lignes().map(lire).filter((o) => o && o.poste === L.poste && String(o.date).slice(0, 10) === JOUR).length;
    const haut = lignesHaut.find((x) => x.poste === L.poste) || {};
    ok('B. grille du haut : requetes lentes du poste = lignes du journal du poste', haut.requetesLentes === duPoste, haut.requetesLentes + ' / ' + duPoste);

    await p.locator('.supportserveur #' + await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #rjDetail')[0].getId()) + ' .x-tab').filter({ hasText: 'Requêtes lentes' }).first().click();
    const G = await p.evaluate((id) => {
      const g = Ext.ComponentQuery.query('supportserveur #rjRequetes')[0], st = g.getStore(), i = st.findBy((r) => r.get('sondeId') === id);
      if (i < 0) { return null; }
      const n = g.getView().getNode(i);
      return { data: st.getAt(i).data, texte: n ? Array.from(n.querySelectorAll('.x-grid-cell-inner')).map((c) => c.textContent.trim()) : [] };
    }, sondeId);
    ok('B. grille : une ligne pour l\'appel', !!G, JSON.stringify(G && G.data));
    ok('B. grille (donnees) = journal', G && champs.every((c) => G.data[c] === L[c]), G && champs.filter((c) => G.data[c] !== L[c]).join(' '));
    const ms = String(L.ms).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' ms';
    ok('B. grille (texte affiche) = journal : heure, poste, compte, route, duree, identifiant',
      G && G.texte[0] === String(L.date).slice(11) && G.texte[1] === L.poste && G.texte[2] === L.utilisateur
      && G.texte[3] === 'GET ' + ROUTE && G.texte[4] === ms && G.texte[7] === sondeId, G && G.texte.join(' | '));

    const telechargement = p.waitForEvent('download', { timeout: 60000 });
    await p.locator('.supportserveur a.x-btn, .supportserveur .x-btn').filter({ hasText: 'Télécharger' }).first().click();
    const dl = await telechargement;
    const html = fs.readFileSync(await dl.path(), 'utf8');
    ok('B. page telechargee : nom avec le jour', new RegExp('rapport-du-jour-.+-' + JOUR + '\\.html$').test(dl.suggestedFilename()), dl.suggestedFilename());
    const ligneHtml = (html.match(/<tr[\s\S]*?<\/tr>/g) || []).filter((t) => t.indexOf(sondeId) >= 0);
    ok('B. page telechargee : une ligne de l\'appel, avec sa route, sa duree, son poste et son compte', ligneHtml.length === 1
      && ligneHtml[0].indexOf(ROUTE) >= 0 && ligneHtml[0].indexOf('>' + L.ms + '<') >= 0 && ligneHtml[0].indexOf(L.poste) >= 0
      && ligneHtml[0].indexOf(L.utilisateur) >= 0, ligneHtml.join(' ').slice(0, 400));
    ok('B. page telechargee : aucun texte SQL', !/\bSELECT\b[^<]{0,80}\bFROM\b/i.test(html));

    /* minutes difficiles : l'heure de chaque minute est affichee (la requete provoquee en fait une) */
    await p.locator('.supportserveur #' + await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #rjDetail')[0].getId()) + ' .x-tab').filter({ hasText: 'Minutes difficiles' }).first().click();
    const minutes = await p.evaluate(() => { const g = Ext.ComponentQuery.query('supportserveur #rjFenetres')[0];
      return Array.from(g.getView().getEl().dom.querySelectorAll('.x-grid-row')).map((n) => n.querySelector('.x-grid-cell-inner').textContent.trim()); });
    const minuteAppel = String(L.date).slice(11, 16);
    ok('C. minutes difficiles : heure affichee, celle de l\'appel comprise', minutes.length > 0 && minutes.every((x) => /^\d\d:\d\d$/.test(x)) && minutes.indexOf(minuteAppel) >= 0, minutes.join(', '));

    /* deux jours choisis vite : la reponse d'hier, retardee, ne remplace pas celle d'aujourd'hui */
    const hier = new Date(maintenant.getTime() - 86400000);
    const HIER = hier.getFullYear() + '-' + d2(hier.getMonth() + 1) + '-' + d2(hier.getDate());
    const deux = p.waitForResponse((r) => /\/support\/serveur\/rapport-jour\?/.test(r.url()), { timeout: 120000 });
    await saisirPeriode(p, 'supportserveur #rjAu', HIER.slice(8, 10) + '/' + HIER.slice(5, 7) + '/' + HIER.slice(0, 4), JOUR_FR);
    await p.locator('.supportserveur .x-btn').filter({ hasText: 'Afficher' }).first().click();
    await deux;
    await p.waitForTimeout(1500);
    await p.route('**/support/serveur/rapport-jour/' + HIER, async (route) => { await new Promise((r) => setTimeout(r, 3000)); await route.continue(); });
    const ligneDuJour = (j) => p.locator('#' + await_id).locator('.x-grid-row').filter({ hasText: j.slice(8, 10) + '/' + j.slice(5, 7) + '/' + j.slice(0, 4) }).first();
    const await_id = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #rjPostes')[0].getView().getEl().id);
    const aHier = await ligneDuJour(HIER).count();
    ok('C. periode de deux jours : une ligne pour hier (journaux du domaine)', aHier > 0);
    if (aHier > 0) {
      const rHier = p.waitForResponse((r) => r.url().indexOf('/rapport-jour/' + HIER) >= 0, { timeout: 60000 });
      await ligneDuJour(HIER).click();
      await p.waitForTimeout(200);
      const rJour = p.waitForResponse((r) => r.url().indexOf('/rapport-jour/' + JOUR) >= 0, { timeout: 60000 });
      await ligneDuJour(JOUR).click();
      await rJour; await rHier; await p.waitForTimeout(500);
      const vu = await p.evaluate(() => { const o = Ext.ComponentQuery.query('supportserveur #ongletRapportJour')[0];
        return { jour: o.down('#rjResume').jour, resume: o.down('#rjResume').el.dom.textContent, choisi: o.down('#rjPostes').getSelectionModel().getSelection().map((r) => r.get('jour')),
          requete: o.down('#rjRequetes').getStore().findBy((r) => r.get('sondeId') === null) }; });
      ok('C. reponse d\'hier arrivee apres : le detail reste celui d\'aujourd\'hui', vu.jour === JOUR && vu.resume.indexOf(JOUR_FR) === 0 && vu.choisi.indexOf(JOUR) >= 0, JSON.stringify(vu).slice(0, 300));
    }
    await p.unroute('**/support/serveur/rapport-jour/' + HIER);

    /* periode trop longue : message dans l'ecran, aucune fenetre */
    const refus = p.waitForResponse((r) => /\/support\/serveur\/rapport-jour\?/.test(r.url()), { timeout: 60000 });
    const loin = new Date(maintenant.getTime() - 40 * 86400000);
    await saisirPeriode(p, 'supportserveur #rjAu', d2(loin.getDate()) + '/' + d2(loin.getMonth() + 1) + '/' + loin.getFullYear(), JOUR_FR);
    await p.locator('.supportserveur .x-btn').filter({ hasText: 'Afficher' }).first().click();
    const Rf = await (await refus).json();
    await p.waitForTimeout(300);
    const etat = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #rjEtat')[0].el.dom.textContent);
    ok('C. plus de 31 jours : refus dit dans l\'ecran', Rf.success === false && /31 jours/.test(etat), etat);
    const restes = await p.evaluate(() => ['#rjPostes', '#rjRequetes', '#rjGels'].map((i) => Ext.ComponentQuery.query('supportserveur ' + i)[0].getStore().getCount()));
    ok('C. plus de 31 jours : plus rien de l\'ancienne consultation', restes.every((n) => n === 0), restes.join(','));
    let telecharge = false; const ecoute = () => { telecharge = true; }; p.on('download', ecoute);
    await p.locator('.supportserveur .x-btn').filter({ hasText: 'Télécharger' }).first().click();
    await p.waitForTimeout(1500); p.off('download', ecoute);
    const etat2 = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #rjEtat')[0].el.dom.textContent);
    ok('C. telechargement d\'une periode refusee : rien n\'est telecharge, refus dit dans l\'ecran', !telecharge && /31 jours/.test(etat2), etat2);

    /* ---------- D. ergonomie a 1280 x 600 ---------- */
    const E = await p.evaluate(() => {
      const o = Ext.ComponentQuery.query('supportserveur #ongletRapportJour')[0];
      const boite = (c) => { const r = c.el.dom.getBoundingClientRect(); return { g: r.left, d: r.right, h: r.top, b: r.bottom }; };
      const entetes = Ext.ComponentQuery.query('supportserveur #rjPostes gridcolumn').map((c) => {
        const t = c.el.down('.x-column-header-text').dom; return { t: t.textContent, coupe: t.scrollWidth > t.parentNode.clientWidth + 1 };
      });
      return { afficher: boite(o.down('#rjAfficher')), telecharger: boite(o.down('#rjTelecharger')), periode: boite(o.down('#rjAu').champPeriode),
        detail: o.down('#rjDetail').getHeight(), entetes, largeurPage: document.documentElement.scrollWidth };
    });
    ok('D. Afficher et Télécharger visibles sans defiler a droite', E.afficher.d <= 1280 && E.telecharger.d <= 1280 && E.telecharger.b <= 600, JSON.stringify([E.afficher, E.telecharger]));
    ok('D. champ « Période » visible', E.periode.d <= 1280 && E.periode.b <= 600, JSON.stringify(E.periode));
    ok('D. en-tetes de la grille du haut lisibles en entier', E.entetes.every((x) => !x.coupe), E.entetes.filter((x) => x.coupe).map((x) => x.t).join(', '));
    ok('D. detail d\'au moins 150 px', E.detail >= 150, E.detail);
    const fenetres = await p.evaluate(() => window.__fenetres);
    ok('D. aucune fenetre ni boite de message, a aucun moment', dialogues.length === 0 && fenetres.length === 0, dialogues.concat(fenetres).join(' | '));
    ok('D. aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('deroulement', false, e.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    const nettoyage = [];
    let retirees = -1;
    try { retirees = retirerLignes(); } catch (e) { nettoyage.push('journal : ' + e.message); }
    try { if (PARAM_AVANT !== null) { q("UPDATE t_parameters SET str_VALUE = '" + PARAM_AVANT + "' WHERE str_KEY = '" + PARAM + "'"); } } catch (e) { nettoyage.push('parametre : ' + e.message); }
    try { droit.reprendre(); } catch (e) { nettoyage.push('droit : ' + e.message); }
    /* evenements du support que le test aurait provoques (erreur JavaScript de l'ecran) : retires ; l'erreur reste un
       echec du test par « aucune erreur JavaScript » */
    try { if (DEBUT_SQL) { exec("DELETE FROM t_application_event WHERE created_at >= '" + DEBUT_SQL + "' AND utilisateur LIKE '%(" + LOGIN + ")%'"); } } catch (e) { nettoyage.push('evenements : ' + e.message); }
    ok('E. nettoyage sans erreur', nettoyage.length === 0, nettoyage.join(' | '));
    if (LIGNES_AVANT !== null) {
      const t = lignes();
      ok('E. nettoyage : la ligne du test retiree, et elle seule', retirees === (SONDE_ID === null ? 0 : 1) && t.slice(0, LIGNES_AVANT.length).join('\n') === LIGNES_AVANT.join('\n')
        && t.slice(LIGNES_AVANT.length).every((l) => !estDuTest(lire(l))), retirees);
    }
    try {
      if (BASE_AVANT !== null) { const apres = empreinteBase(); ok('E. bilan : rien en base (evenements du support, droits, parametres)', apres === BASE_AVANT, BASE_AVANT + ' / ' + apres); }
      ok('E. bilan : parametre ' + PARAM + ' remis', PARAM_AVANT === null || q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'") === PARAM_AVANT);
    } catch (e) { ok('E. bilan lisible', false, e.message); }
    leverVerrous();
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' verifications');
    process.exit(ko ? 1 : 0);
  }
})();
