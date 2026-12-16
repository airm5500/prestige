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
const estDuTest = (o) => o && o.utilisateur === LOGIN && o.route === ROUTE;
const nouvelles = () => LIGNES_AVANT === null ? [] : lignes().slice(LIGNES_AVANT.length).map(lire).filter(Boolean);
function retirerLignes() {
  if (LIGNES_AVANT === null) { return 0; }
  const t = lignes();
  const garde = t.filter((l, i) => i < LIGNES_AVANT.length || !estDuTest(lire(l)));
  if (garde.length !== t.length) { fs.writeFileSync(FICHIER, garde.length ? garde.join('\n') + '\n' : ''); }
  return t.length - garde.length;
}
const empreinteBase = () => q("SELECT CONCAT((SELECT COUNT(*) FROM t_support_event), '|', (SELECT COUNT(*) FROM t_role_privelege), '|', "
  + "(SELECT COUNT(*) FROM t_parameters), '|', (SELECT COALESCE(MAX(id), 0) FROM t_support_event))");

/* verrou de t_serveur_vie tenu ms millisecondes, par une connexion a part ; resolu quand le verrou est pose */
function verrouillerTable(ms) {
  const c = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e',
    'LOCK TABLES t_serveur_vie WRITE; SELECT \'pose\'; DO SLEEP(' + (ms / 1000) + '); UNLOCK TABLES;']);
  const fin = new Promise((r) => c.on('exit', r));
  const pose = new Promise((r, ko) => { c.stdout.on('data', (b) => { if (/pose/.test(String(b))) { r(); } }); c.on('error', ko); setTimeout(() => ko(new Error('verrou non pose')), 10000); });
  return { pose, fin };
}

(async () => {
  const erreurs = [], dialogues = [];
  let b = null, PARAM_AVANT = null, BASE_AVANT = null;
  verrouiller('test-rapport-jour-1612');
  try {
    droit.remettre(); droit.accorder();
    PARAM_AVANT = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'");
    q("UPDATE t_parameters SET str_VALUE = '1' WHERE str_KEY = '" + PARAM + "'");
    BASE_AVANT = empreinteBase();
    LIGNES_AVANT = lignes();
    const gardeAvant = fs.existsSync(RAPPORT_GARDE);

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    p.on('pageerror', (e) => erreurs.push(String(e.message)));
    await connexion(p, LOGIN, 'e2etest');
    await ouvrirMenu(p, 'CENTRE DE SUPPORT', 'Stabilité du serveur');
    await p.waitForFunction(() => Ext.ComponentQuery.query('supportserveur').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    const onglet = (titre) => p.locator('.supportserveur .x-tab').filter({ hasText: titre }).first();

    /* ---------- rapport avant : total du jour pour ce poste ---------- */
    const rapportAvant = p.waitForResponse((r) => r.url().indexOf('/support/serveur/rapport-jour/' + JOUR) >= 0, { timeout: 120000 });
    await onglet('Rapport du jour').click();
    const avant = (await (await rapportAvant).json()).rapport;
    ok('rapport du jour affiche a l\'ouverture de l\'onglet', avant && avant.jour === JOUR, avant && avant.jour);
    ok('aucun rapport garde pour aujourd\'hui (seuls les jours passes)', fs.existsSync(RAPPORT_GARDE) === gardeAvant);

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
    const ajout = nouvelles().length;
    ok('E. total du rapport = avant + lignes ajoutees au journal', apres.requetesLentes.total === avant.requetesLentes.total + ajout,
      avant.requetesLentes.total + ' + ' + ajout + ' -> ' + apres.requetesLentes.total);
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
    ok('B. page telechargee : la ligne de l\'appel (identifiant, route, duree)', html.indexOf(sondeId) >= 0 && html.indexOf(ROUTE) >= 0 && html.indexOf(String(L.ms)) >= 0);
    ok('B. page telechargee : aucun texte SQL', !/\bSELECT\b[^<]{0,80}\bFROM\b/i.test(html));

    /* periode trop longue : message dans l'ecran, aucune fenetre */
    const refus = p.waitForResponse((r) => /\/support\/serveur\/rapport-jour\?/.test(r.url()), { timeout: 60000 });
    const loin = new Date(maintenant.getTime() - 40 * 86400000);
    await saisirPeriode(p, 'supportserveur #rjAu', d2(loin.getDate()) + '/' + d2(loin.getMonth() + 1) + '/' + loin.getFullYear(), JOUR_FR);
    const Rf = await (await refus).json();
    await p.waitForTimeout(300);
    const etat = await p.evaluate(() => Ext.ComponentQuery.query('supportserveur #rjEtat')[0].el.dom.textContent);
    ok('C. plus de 31 jours : refus dit dans l\'ecran', Rf.success === false && /31 jours/.test(etat), etat);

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
    ok('D. aucune fenetre ni boite de message', dialogues.length === 0 && await p.evaluate(() => Ext.ComponentQuery.query('window{isVisible()}').length) === 0, dialogues.join(' | '));
    ok('D. aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('deroulement', false, e.stack);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    const retirees = retirerLignes();
    try { if (PARAM_AVANT !== null) { q("UPDATE t_parameters SET str_VALUE = '" + PARAM_AVANT + "' WHERE str_KEY = '" + PARAM + "'"); } } catch (e) { erreurs.push('parametre : ' + e.message); }
    try { droit.reprendre(); } catch (e) { erreurs.push('droit : ' + e.message); }
    if (LIGNES_AVANT !== null) {
      const t = lignes();
      ok('E. nettoyage : la ligne du test retiree, et elle seule', retirees === 1 && t.slice(0, LIGNES_AVANT.length).join('\n') === LIGNES_AVANT.join('\n')
        && t.slice(LIGNES_AVANT.length).every((l) => !estDuTest(lire(l))), retirees);
    }
    if (BASE_AVANT !== null) { ok('E. bilan : rien en base (evenements du support, droits, parametres)', empreinteBase() === BASE_AVANT, BASE_AVANT); }
    ok('E. bilan : parametre ' + PARAM + ' remis', PARAM_AVANT === null || q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + PARAM + "'") === PARAM_AVANT);
    leverVerrous();
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' verifications');
    process.exit(ko ? 1 : 0);
  }
})();
