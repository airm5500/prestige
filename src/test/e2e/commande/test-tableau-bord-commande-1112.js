/* PLAN DU 11/12, POINT 1 : TABLEAU DE BORD DU CHARGE DE COMMANDE (sous-menu de GESTION DES COMMANDES ; retour de
 * l'utilisateur du 11/12 : « pas en onglet mais en sous menu de gestion des commandes »).
 *
 * Parcours par les gestes de l'utilisateur : connexion, clic sur GESTION DES COMMANDES puis sur « Tableau de bord commande »
 * dans le volet (« Commande en cours » n'a plus d'onglet du tableau), molette, clics sur
 * les interrupteurs (date saisie / date BL, mois / quinzaine, jour / 7 jours / mois), Personnaliser (retirer, remettre).
 * Le jour du tableau est force (statique dateForcee, comme les tests du tableau de bord de l'accueil) sur un jour de la
 * copie qui a des BL saisis par plusieurs utilisateurs.
 *
 * Rapprochements (chaque chiffre affiche, ligne par ligne) :
 *  - achats par utilisateur = base (BL clotures du jour, par utilisateur) ; total = tuile « Achats du jour » (BL, TTC) ;
 *    dans les deux modes (date de saisie, date du BL) ;
 *  - achats par grossiste (mois et quinzaine) = base ; mois = « Voir plus » de la carte de l'accueil (meme route) ;
 *  - temps et delai de saisie des BL = route du menu « Analyse des équipes » (v1/activite-equipes/analyses), jour et mois ;
 *  - retires de la suggestion sous le seuil = liste « sous seuil, à décider » de la suggestion (v1/sous-seuil/liste),
 *    produits et motifs ; jeu d'essai : retrait compte, retrait ramene, retrait anterieur a la derniere vente ;
 *  - controle des suggestions reserve / rayon = liste des suggestions (v1/suggestion-reserve/liste, controle N / O) ;
 *    jeu d'essai : deux suggestions traitees marquees controlees (remises en etat a la fin) ;
 *  - BL du jour a controler = etat de controle des achats (v1/etat-control-bon/list, « Non contrôlé ») ;
 *  - alertes = carte de l'accueil (v1/tableau-bord/alertes) pour les neuf alertes demandees, et seulement elles ;
 *  - tops 5 du jour = route de l'accueil (v1/tableau-bord/top-jour).
 * Droit : sans P_CEC_TDB_COMMANDE, pas de sous-menu, pas d'onglet et routes refusees (403).
 * Bilan : le tableau ne laisse qu'une trace, sa preference (tableau-bord-commande) ; celle de l'accueil est intacte.
 * Ergonomie a 1280×600, 1366×768 et 1920×1080 : entree du volet visible et entiere, titre de l'ecran visible, molette jusqu'a la derniere carte, aucune zone
 * coupee, ecrasee ou recouverte, aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/commande/test-tableau-bord-commande-1112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const V = require('../outils/vues');
const Z = require('../outils/zones-visibles');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 900) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--raw', '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN'], { input: s, encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r/g, '').replace(/\n$/, '');
const lignes = (s) => { const t = q(s); return t ? t.split('\n').map((l) => l.split('\t')) : []; };
const memes = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const M = 'ZZE2E-TDBC';
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const ROLES = lignes(`SELECT ru.lg_ROLE_ID FROM t_role_user ru WHERE ru.lg_USER_ID = '${USER}'`).map((l) => l[0]);
const ROLES_SQL = ROLES.map((r) => `'${r}'`).join(',');
const DROIT = 'P_CEC_TDB_COMMANDE';
const TAILLES = [[1280, 600], [1366, 768], [1920, 1080]];
/* retour Codex (11/12, 6) : lignes du droit relevees avant le test (identifiant, role, dates), remises a l'identique */
const LIGNES_DROIT = () => lignes(`SELECT rp.lg_ROLE_PRIVILEGE, rp.lg_ROLE_ID, rp.lg_PRIVILEGE_ID, rp.dt_CREATED, rp.dt_UPDATED FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE p.str_NAME = '${DROIT}' ORDER BY rp.lg_ROLE_PRIVILEGE`);
const droitAvant = LIGNES_DROIT();
/* preference de l'onglet deja enregistree avant le test : remise telle quelle a la fin */
const PREF_AVANT = lignes(`SELECT HEX(txt_VALEUR) FROM t_preference_utilisateur WHERE lg_USER_ID = '${USER}' AND str_CLE = 'tableau-bord-commande'`);
const prefs = () => lignes(`SELECT str_CLE, MD5(IFNULL(txt_VALEUR, '')) FROM t_preference_utilisateur WHERE lg_USER_ID = '${USER}' ORDER BY str_CLE`).map((l) => l.join('='));

/* jour du tableau : le plus recent qui a des BL clotures saisis par au moins trois utilisateurs */
const JOUR = q(`SELECT DATE(dt_UPDATED) d FROM t_bon_livraison WHERE str_STATUT = 'is_Closed' GROUP BY d HAVING COUNT(DISTINCT lg_USER_ID) >= 3 ORDER BY d DESC LIMIT 1`);
const MOIS = JOUR.slice(0, 8) + '01';
const QUINZ = Number(JOUR.slice(8)) <= 15 ? MOIS : JOUR.slice(0, 8) + '16';

/* ---------- jeu d'essai ---------- */
let controlees = [];
function nettoyer() {
  q(`DELETE FROM t_suggestion_ligne_retiree WHERE lg_ID LIKE '${M}%';`);
  if (controlees.length) { q(`UPDATE t_suggestion_reserve SET dt_CONTROLE = NULL, lg_USER_CONTROLE_ID = NULL WHERE lg_SUGGESTION_RESERVE_ID IN (${controlees.map((x) => `'${x}'`).join(',')});`); }
  if (PREF_AVANT.length) {
    q(`UPDATE t_preference_utilisateur SET txt_VALEUR = UNHEX('${PREF_AVANT[0][0]}') WHERE lg_USER_ID = '${USER}' AND str_CLE = 'tableau-bord-commande';`);
  } else {
    q(`DELETE FROM t_preference_utilisateur WHERE lg_USER_ID = '${USER}' AND str_CLE = 'tableau-bord-commande';`);
  }
  if (droitAvant.length) {
    q(`INSERT IGNORE INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES `
      + droitAvant.map((l) => `('${l[0]}', '${l[1]}', '${l[2]}', '${l[3]}', '${l[4]}')`).join(',') + ';');
  }
}

/* nombres affiches (espaces fines des milliers) */
const num = (t) => Number(String(t).replace(/[\s  ]/g, '').replace(',', '.').replace(/[^0-9.-]/g, '')) || 0;

(async () => {
  let b = null;
  const err = [];
  const prefsAvant = prefs();
  const controleAvant = q('SELECT COUNT(*) FROM t_suggestion_reserve WHERE dt_CONTROLE IS NOT NULL');
  try {
    ok('Précondition : jour avec des BL de plusieurs utilisateurs, droit en base', /^\d{4}-\d{2}-\d{2}$/.test(JOUR) && q(`SELECT COUNT(*) FROM t_privilege WHERE str_NAME = '${DROIT}'`) === '1', JOUR);
    nettoyer();
    /* suggestions de reserve et de rayon : une traitee de chaque marquee controlee (le reste a faire) */
    controlees = ['RESERVE', 'RAYON'].map((c) => q(`SELECT lg_SUGGESTION_RESERVE_ID FROM t_suggestion_reserve WHERE str_CATEGORIE = '${c}' AND str_STATUT = 'TRAITEE' AND dt_CONTROLE IS NULL ORDER BY lg_SUGGESTION_RESERVE_ID LIMIT 1`)).filter(Boolean);
    q(`UPDATE t_suggestion_reserve SET dt_CONTROLE = NOW(), lg_USER_CONTROLE_ID = '${USER}' WHERE lg_SUGGESTION_RESERVE_ID IN (${controlees.map((x) => `'${x}'`).join(',')});`);

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const api = (url) => p.evaluate(async (u) => { const r = await fetch(u); return { statut: r.status, corps: await r.json().catch(() => null) }; }, url);

    /* produits sous le seuil, sans raison connue : trois recoivent un retrait (compte, ramene, anterieur a une vente) */
    const ss = (await api('../api/v1/sous-seuil/liste?start=0&limit=200')).corps;
    const libres = (ss && ss.data || []).filter((x) => x.motif === 'JAMAIS_SUGGERE' || x.motif === 'SANS_GROSSISTE');
    const vendu = libres.find((x) => x.derniereVente);
    const autres = libres.filter((x) => x !== vendu);
    ok('Jeu d\'essai : au moins trois produits sous le seuil sans raison, dont un déjà vendu', vendu && autres.length >= 2, libres.length);
    const [P_COMPTE, P_RAMENE, P_ANCIEN] = [autres[0], autres[1], vendu];
    q(`INSERT INTO t_suggestion_ligne_retiree (lg_ID, lg_SUGGESTION_ORDER_ID, lg_FAMILLE_ID, int_NUMBER, str_MOTIF, lg_USER_ID, dt_RETRAIT, dt_RAMENE) VALUES
       ('${M}-1', '${M}', '${P_COMPTE.id}', 3, 'SUGGESTION_SUPPRIMEE', '${USER}', NOW(), NULL),
       ('${M}-2', '${M}', '${P_RAMENE.id}', 2, 'SUGGESTION_SUPPRIMEE', '${USER}', NOW(), NOW()),
       ('${M}-3', '${M}', '${P_ANCIEN.id}', 1, 'COMMANDE_SUPPRIMEE', '${USER}', '2000-01-01', NULL);`);

    /* ---------- ouverture par le sous-menu de GESTION DES COMMANDES ---------- */
    await p.evaluate(() => new Promise((r) => Ext.require('testextjs.view.tableaubord.TableauBord', r)));
    await p.evaluate((j) => { testextjs.view.tableaubord.TableauBord.dateForcee = j; }, JOUR);
    const noeud = (pg, id) => pg.evaluate((x) => { let r = null; const nu = (t) => String(t || '').replace(/<[^>]*>/g, '').trim();
      Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (!r && n.get('id') === x) { r = { entree: nu(n.get('text')), parent: nu(n.parentNode && n.parentNode.get('text')), survol: nu(n.get('qtip') || n.get('str_VALUE') || '') }; } }); return r; }, id);
    /* la migration du sous-menu (V8.5.6) est passee, et aucune migration n'est en echec (un echec bloque les suivantes) */
    const fly = q("SELECT CONCAT(IFNULL(MAX(success), 'absente'), '/', (SELECT COUNT(*) FROM flyway_schema_history WHERE success = 0)) FROM flyway_schema_history WHERE version = '8.5.6'");
    ok('Migration V8.5.6 appliquée, aucune migration en échec', fly === '1/0', fly);
    const sm = lignes("SELECT str_DESCRIPTION, lg_MENU_ID, P_KEY, str_Status, CHAR_LENGTH(str_VALUE) FROM t_sous_menu WHERE str_COMPOSANT = 'tableaubordcommande'");
    ok('Base : une seule entrée, dans GESTION DES COMMANDES (6), droit P_CEC_TDB_COMMANDE, active', sm.length === 1 && sm[0][0] === 'Tableau de bord commande' && sm[0][1] === '6' && sm[0][2] === DROIT && sm[0][3] === 'enable', JSON.stringify(sm));
    const m = await noeud(p, 'tableaubordcommande');
    ok('Sous-menu « Tableau de bord commande » dans GESTION DES COMMANDES (droit donné)', !!m && /GESTION DES COMMANDES/i.test(m.parent) && m.entree === 'Tableau de bord commande', JSON.stringify(m));
    if (!m) { throw new Error('sous-menu absent'); }
    const entreeVolet = async (pg) => { await V.ouvrirMenu(pg, m.parent, m.entree); };
    await entreeVolet(p);
    /* plus d'onglet dans « Commandes en cours » : verifie a la fin (11 bis), pour garder l'ecran du tableau ici */
    const onglet = 'commandesencours #cec-tdbCommande';
    await p.waitForFunction(() => Ext.ComponentQuery.query('tableaubordcommande').some((c) => c.isVisible(true) && c.body.dom.querySelector('.tb-carte')), null, { timeout: 60000 });
    const tdb = '[id^="tableaubordcommande"]';
    const corps = (id) => p.evaluate((i) => { const c = Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelector('[data-corps="' + i + '"]'); return c ? c.innerText : null; }, id);
    const charge = (id) => p.waitForFunction((i) => { const c = Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelector('[data-corps="' + i + '"]');
      return c && !c.querySelector('.tb-attente:not(:empty)') || (c && !/Chargement/.test(c.innerText)); }, id, { timeout: 120000 });
    /* molette jusqu'en bas : chaque carte se lit en devenant visible */
    const molette = async () => {
      const r = await p.evaluate(() => { const b = Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + 80 }; });
      await p.mouse.move(r.x, r.y);
      for (let i = 0; i < 30; i++) { await p.mouse.wheel(0, 300); await p.waitForTimeout(60); }
    };
    await molette();
    const CARTES = ['achatsUtilisateurs', 'blControle', 'alertes', 'topca', 'topqte', 'grossistesPeriode', 'saisieBl', 'delaiBl', 'sousSeuil', 'controleSugg'];
    for (const c of CARTES) { await charge(c); }
    await p.waitForTimeout(800);
    const titres = await p.evaluate(() => Array.from(Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelectorAll('.tb-carte')).map((e) => e.getAttribute('data-carte')));
    ok('Les dix cartes demandées sont affichées, et elles seules', memes(titres.slice().sort(), CARTES.slice().sort()), titres.join(','));
    const tuiles = await p.evaluate(() => Array.from(Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelectorAll('.tb-tuile')).map((e) => e.getAttribute('data-id')));
    ok('Tuiles : Achats du jour et Ruptures seulement (ni CA, ni marge, ni panier)', memes(tuiles, ['tuile-achats', 'tuile-ruptures']), tuiles.join(','));
    const titre = await p.evaluate(() => Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelector('[data-tb="titre"]').textContent);
    ok('Titre « Tableau de bord du chargé de commande »', titre === 'Tableau de bord du chargé de commande', titre);

    /* ---------- 1. achats par utilisateur = base = tuile ---------- */
    const achatsEcran = () => p.evaluate(() => Array.from(Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelectorAll('[data-corps="achatsUtilisateurs"] tr[data-utilisateur]'))
      .map((tr) => [tr.getAttribute('data-utilisateur')].concat(Array.from(tr.cells).map((c) => c.innerText.trim()))));
    const tuileAchats = () => p.evaluate(() => Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelector('[data-tuile="achats"]').innerText);
    for (const mode of ['saisie', 'bl']) {
      const col = mode === 'bl' ? 'b.dt_DATE_LIVRAISON' : 'b.dt_UPDATED';
      if (mode === 'bl') {
        await p.evaluate(() => Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelector('[data-tuile="achats"]').scrollIntoView());
        await p.click(`${tdb} [data-seg="achats"] button[data-v="bl"]`);
        await p.waitForTimeout(2500);
        await charge('achatsUtilisateurs');
      }
      const base = lignes(`SELECT b.lg_USER_ID, COUNT(*), COALESCE(SUM(b.int_MHT), 0), COALESCE(SUM(b.int_HTTC), 0) FROM t_bon_livraison b
        WHERE b.str_STATUT = 'is_Closed' AND ${col} >= '${JOUR}' AND ${col} < DATE_ADD('${JOUR}', INTERVAL 1 DAY) GROUP BY b.lg_USER_ID ORDER BY COUNT(*) DESC, b.lg_USER_ID`);
      const ecran = await achatsEcran();
      const e = ecran.map((l) => [l[0], num(l[2]), num(l[4]), num(l[5])]).sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1));
      ok(`1. [${mode}] Achats par utilisateur, ligne par ligne = base (BL, HT, TTC)`, memes(e, base.map((l) => [l[0], +l[1], +l[2], +l[3]])), JSON.stringify(e) + ' / ' + JSON.stringify(base));
      ok(`1. [${mode}] Trié par utilisateur : le plus de BL d'abord`, ecran.every((l, i) => i === 0 || num(ecran[i - 1][2]) >= num(l[2])));
      const tu = await tuileAchats();
      const totBl = base.reduce((s, l) => s + +l[1], 0), totTtc = base.reduce((s, l) => s + +l[3], 0);
      const tuBl = num((tu.match(/·\s*([\d\s\u202f\u00a0]+)\s*BL/) || [])[1]);
      const tuTtc = await p.evaluate(() => Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelector('[data-tuile="achats"] .tb-v').textContent);
      ok(`1. [${mode}] Total = tuile « Achats du jour » (BL et TTC)`, tuBl === totBl && num(tuTtc) === totTtc, tu.replace(/\n/g, ' | ') + ' / ' + totBl + ' BL ' + totTtc);
      ok(`1. [${mode}] La tuile ne montre pas le ratio vente / achat (pas de chiffre d'affaires)`, !/Ratio/.test(tu), tu.replace(/\n/g, ' | '));
      ok(`1. [${mode}] Jeu varié : plusieurs utilisateurs, plus d'un BL pour l'un d'eux`, mode === 'bl' || (base.length >= 3 && base.some((l) => +l[1] > 1)), base.length);
    }
    await p.click(`${tdb} [data-seg="achats"] button[data-v="saisie"]`);
    await p.waitForTimeout(1500);

    /* ---------- 2. achats par grossiste, mois et quinzaine ---------- */
    const grossistesEcran = () => p.evaluate(() => Array.from(Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelectorAll('[data-corps="grossistesPeriode"] tr'))
      .slice(1).map((tr) => Array.from(tr.cells).map((c) => c.innerText.trim())));
    const parPeriode = {};
    for (const per of ['mois', 'quinzaine']) {
      if (per === 'quinzaine') {
        await p.evaluate(() => Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelector('[data-carte="grossistesPeriode"]').scrollIntoView());
        await p.click(`${tdb} [data-seg="perGros"] button[data-v="quinzaine"]`);
        await p.waitForTimeout(2500);
      }
      const debut = per === 'mois' ? MOIS : QUINZ;
      const base = lignes(`SELECT g.str_LIBELLE, COUNT(*), SUM(b.int_MHT) FROM t_bon_livraison b, t_order o, t_grossiste g WHERE o.lg_ORDER_ID = b.lg_ORDER_ID
        AND o.lg_GROSSISTE_ID = g.lg_GROSSISTE_ID AND b.dt_UPDATED >= '${debut}' AND b.dt_UPDATED < DATE_ADD('${JOUR}', INTERVAL 1 DAY) AND b.str_STATUT = 'is_Closed'
        GROUP BY g.lg_GROSSISTE_ID, g.str_LIBELLE ORDER BY SUM(b.int_MHT) DESC, g.str_LIBELLE`);
      const ecran = await grossistesEcran();
      const lignesE = ecran.filter((l) => l[0] !== 'Total');
      parPeriode[per] = lignesE.map((l) => [l[0], num(l[1]), num(l[3])]);
      ok(`2. [${per}] Achats par grossiste, ligne par ligne = base (grossiste, BL, HT)`, memes(lignesE.map((l) => [l[0], num(l[1]), num(l[3])]), base.map((l) => [l[0], +l[1], +l[2]])),
        JSON.stringify(lignesE.slice(0, 4)) + ' / ' + JSON.stringify(base.slice(0, 4)));
      const tot = ecran.find((l) => l[0] === 'Total');
      ok(`2. [${per}] Ligne Total = somme des lignes (BL et HT), parts ≈ 100 %`, tot && num(tot[1]) === base.reduce((s, l) => s + +l[1], 0) && num(tot[3]) === base.reduce((s, l) => s + +l[2], 0)
        && Math.abs(lignesE.reduce((s, l) => s + num(l[4]), 0) - 100) <= lignesE.length, JSON.stringify(tot));
      const note = await corps('grossistesPeriode');
      ok(`2. [${per}] Période affichée : du ${debut} au ${JOUR}`, note.includes('Du ' + debut.split('-').reverse().join('/') + ' au ' + JOUR.split('-').reverse().join('/')), note.slice(-120));
      if (per === 'mois') {
        const acc = (await api(`../api/v1/tableau-bord/grossistes?date=${JOUR}&limite=0`)).corps;
        ok('2. [mois] = « Voir plus » de la carte « Achats par grossiste » de l\'accueil', memes((acc.data || []).map((x) => [x.libelle, x.valeur]).sort(), lignesE.map((l) => [l[0], num(l[3])]).sort()));
      }
    }
    {
      const mois = new Map((parPeriode.mois || []).map((l) => [l[0], l]));
      const hors = (parPeriode.quinzaine || []).filter((l) => !mois.has(l[0]) || l[1] > mois.get(l[0])[1] || l[2] > mois.get(l[0])[2]);
      ok('2. La quinzaine est incluse dans le mois (chaque grossiste : BL et HT de la quinzaine ≤ ceux du mois)', parPeriode.quinzaine && parPeriode.quinzaine.length > 0 && hors.length === 0, JSON.stringify(hors));
    }

    /* ---------- 3. temps et delai de saisie des BL = Analyse des equipes ---------- */
    for (const per of ['jour', 'mois']) {
      if (per === 'mois') {
        await p.evaluate(() => Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelector('[data-carte="saisieBl"]').scrollIntoView());
        await p.click(`${tdb} [data-outils="saisieBl"] [data-seg="perBl"] button[data-v="mois"]`);
        await p.waitForTimeout(4000);
        await charge('saisieBl'); await charge('delaiBl');
      }
      const debut = per === 'jour' ? JOUR : MOIS;
      const an = (await api(`../api/v1/activite-equipes/analyses?debut=${debut}&fin=${JOUR}`)).corps.data;
      const tdbS = await p.evaluate(() => Array.from(Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelectorAll('[data-corps="saisieBl"] tr')).slice(1)
        .map((tr) => Array.from(tr.cells).map((c) => c.innerText.trim())));
      const blAn = an.jours.reduce((s, j) => s + j.bl, 0);
      ok(`3. [${per}] Saisie des BL par grossiste = Analyse des équipes (grossiste, BL, lignes par BL)`, memes(tdbS.map((l) => [l[0], num(l[1]), num(l[2])]),
        an.grossistes.map((g) => [g.nom, g.bl, Math.round(g.lignesParBl * 10) / 10])), JSON.stringify(tdbS.slice(0, 3)) + ' / ' + JSON.stringify(an.grossistes.slice(0, 3)));
      const texte = await corps('saisieBl');
      ok(`3. [${per}] Nombre de BL = somme des jours de l'analyse (${blAn})`, num(texte.split('\n')[0]) === blAn, texte.split('\n').slice(0, 2).join(' | '));
      const tdbD = await p.evaluate(() => Array.from(Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelectorAll('[data-corps="delaiBl"] tr[data-tranche]'))
        .map((tr) => [tr.getAttribute('data-tranche'), tr.cells[1].innerText.trim()]));
      ok(`3. [${per}] Délai de saisie par tranche = Analyse des équipes`, memes(tdbD.map((l) => [l[0], num(l[1])]), an.retardBl.map((t) => [t.code, t.nombre])), JSON.stringify(tdbD));
      const d = await corps('delaiBl');
      const delaiEcran = num((d.match(/([\d\s  ]+(?:,\d+)?)\s*j\s+délai moyen/) || [])[1]);
      ok(`3. [${per}] Délai moyen affiché = résumé de l'analyse, arrondi au dixième (${an.resume.delaiMoyenBl})`, an.resume.delaiMoyenBl != null && delaiEcran === Math.round(an.resume.delaiMoyenBl * 10) / 10, d.split('\n')[0] + ' / ' + an.resume.delaiMoyenBl);
      ok(`3. [${per}] Délai moyen et BL mesurés = résumé de l'analyse`, d.includes(an.resume.blMesures.toLocaleString('fr-FR').replace(/\s/g, ' ') + ' BL mesurés') || d.replace(/\s/g, ' ').includes(String(an.resume.blMesures) + ' BL mesurés') || num((d.match(/\(([\d\s ]+) BL mesurés/) || [])[1]) === an.resume.blMesures,
        d.split('\n')[0] + ' ' + d.split('\n')[1] + ' / ' + an.resume.delaiMoyenBl + ' ' + an.resume.blMesures);
    }

    /* ---------- 4. retires de la suggestion sous le seuil = liste sous seuil ---------- */
    const liste = (await api('../api/v1/sous-seuil/liste?start=0&limit=200')).corps.data;
    const retires = liste.filter((x) => x.motif === 'SUGGESTION_SUPPRIMEE' || x.motif === 'COMMANDE_SUPPRIMEE').map((x) => x.id).sort();
    const ssE = await p.evaluate(() => Array.from(Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelectorAll('[data-corps="sousSeuil"] tr[data-produit]')).map((tr) => tr.getAttribute('data-produit')));
    const ssT = await corps('sousSeuil');
    ok('4. Retirés sous le seuil = liste « sous seuil, à décider » (motif suggestion ou commande supprimée)', memes(ssE.slice().sort(), retires) && num(ssT.split('\n')[0]) === retires.length, JSON.stringify(ssE) + ' / ' + JSON.stringify(retires));
    ok('4. Jeu d\'essai : le retrait récent compte ; ramené ou antérieur à la dernière vente, non', ssE.includes(P_COMPTE.id) && !ssE.includes(P_RAMENE.id) && !ssE.includes(P_ANCIEN.id));
    ok('4. Ligne affichée : CIP, stock, seuil, retiré le / par', ssT.includes(P_COMPTE.cip) && ssT.includes(q(`SELECT DATE_FORMAT(dt_RETRAIT, '%d/%m/%Y') FROM t_suggestion_ligne_retiree WHERE lg_ID = '${M}-1'`)), ssT.slice(0, 300));

    /* ---------- 5. controle des suggestions = liste des suggestions ---------- */
    const cs = await p.evaluate(() => Array.from(Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelectorAll('[data-corps="controleSugg"] tr[data-categorie]'))
      .map((tr) => [tr.getAttribute('data-categorie'), tr.cells[1].innerText.trim(), tr.cells[2].innerText.trim()]));
    for (const [cat, lib] of [['RESERVE', 'reserve'], ['RAYON', 'rayon']]) {
      const n = (await api(`../api/v1/suggestion-reserve/liste?categorie=${cat}&controle=N&start=0&limit=1`)).corps.total;
      const o = (await api(`../api/v1/suggestion-reserve/liste?categorie=${cat}&controle=O&start=0&limit=1`)).corps.total;
      const l = cs.find((x) => x[0] === lib) || [];
      ok(`5. ${cat} : à contrôler et contrôlées = liste des suggestions (filtres Contrôle)`, num(l[1]) === n && num(l[2]) === o && o >= 1, JSON.stringify(l) + ' / ' + n + ' ' + o);
    }

    /* ---------- 6. BL du jour a controler = etat de controle des achats ---------- */
    const ec = (await api(`../api/v1/etat-control-bon/list?dtStart=${JOUR}&dtEnd=${JOUR}&dateType=ENTREE&statutControle=NON_CONTROLE&lignes=0&start=0&limit=10`)).corps;
    const blE = await p.evaluate(() => Array.from(Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelectorAll('[data-corps="blControle"] tr[data-bl]'))
      .map((tr) => [tr.getAttribute('data-bl'), tr.cells[3].innerText])).then((l) => l.map((x) => [x[0], num(x[1])]));
    const blT = await corps('blControle');
    ok('6. BL du jour à contrôler : nombre = état de contrôle des achats (« Non contrôlé »)', num(blT.split('\n')[0]) === ec.total, blT.split('\n')[0] + ' / ' + ec.total);
    ok('6. Premiers BL, ligne par ligne (BL, montant) = état de contrôle', memes(blE, (ec.data || []).slice(0, 10).map((x) => [x.lgBONLIVRAISONID, x.intHTTC])), JSON.stringify(blE.slice(0, 3)));

    /* ---------- 7. alertes = accueil, neuf alertes seulement ---------- */
    const al = await p.evaluate(() => Array.from(Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelectorAll('[data-corps="alertes"] .tb-pastille')).map((x) => x.textContent.trim()));
    const attendues = ['Rupture', 'Péremption', 'Sugg. réserve', 'Sugg. rayon', 'Sugg. commande', 'Avoirs', 'Stock négatif', 'Articles créés', 'Prix modifiés']; /* ordre de la carte de l'accueil */
    ok('7. Alertes : ruptures, péremption, réserve, rayon, commande, avoirs, stock négatif, prix modifiés, articles créés, et aucune autre', memes(al, attendues), al.join(','));
    const acc = (await api('../api/v1/tableau-bord/alertes?per=6&rup=7&ren=7&sug=2&nv=30&cr=30&ev=7&imp=3&off=renouvellements,nonvendus,retours,annulees,ajustements,impayes')).corps;
    const alT = await corps('alertes');
    const lu = (re) => num((alT.match(re) || [])[1]);
    ok('7. Chiffres des alertes = route de l\'accueil (ruptures, péremptions, négatifs, prix, créés, réserve, rayon)',
      lu(/Rupture\s*([\d\s ]+) produits/) === acc.ruptures.produits && lu(/Péremption\s*([\d\s ]+) lots/) === acc.peremptions.lots && lu(/négatif\s*([\d\s ]+) articles/) === acc.negatifs
      && lu(/modifiés\s*([\d\s ]+) modifications/) === acc.prix.nombre && lu(/créés\s*([\d\s ]+) articles/) === acc.crees.produits
      && lu(/réserve\s*([\d\s ]+) suggestions/) === acc.suggestionsReserve && lu(/rayon\s*([\d\s ]+) suggestions/) === acc.suggestionsRayon, alT.slice(0, 400).replace(/\n/g, ' | '));

    /* ---------- 8. tops du jour = accueil ---------- */
    const top = (await api(`../api/v1/tableau-bord/top-jour?date=${JOUR}&limite=5`)).corps;
    const tops = await p.evaluate(() => ['topca', 'topqte'].map((id) => Array.from(Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelectorAll('[data-corps="' + id + '"] tr'))
      .map((tr) => [tr.cells[0].innerText.replace(/^\d+\.\s*/, '').trim(), tr.cells[2].innerText.trim()])));
    ok('8. Top 5 du chiffre d\'affaires (jour) = route de l\'accueil', memes(tops[0].map((l) => [l[0], num(l[1])]), (top.ca || []).slice(0, 5).map((x) => [x.libelle, x.valeur])), JSON.stringify(tops[0]));
    ok('8. Top 5 des quantités (jour) = route de l\'accueil', memes(tops[1].map((l) => [l[0], num(l[1])]), (top.quantites || []).slice(0, 5).map((x) => [x.libelle, x.valeur])), JSON.stringify(tops[1]));

    /* ---------- 9. personnalisation : retirer une carte, la remettre ; preferences a part ---------- */
    await p.evaluate(() => Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.scrollTop = 0);
    await p.click(`${tdb} [data-tb="perso"]`);
    await p.click(`${tdb} [data-id="topqte"] .tb-masquer`);
    await p.waitForTimeout(1200);
    const retire = q(`SELECT txt_VALEUR FROM t_preference_utilisateur WHERE lg_USER_ID = '${USER}' AND str_CLE = 'tableau-bord-commande'`);
    ok('9. Carte retirée : enregistrée dans la préférence « tableau-bord-commande »', /"retires":\["topqte"\]/.test(retire), retire);
    await p.click(`${tdb} [data-remettre="topqte"]`);
    await p.waitForTimeout(1200);
    await p.click(`${tdb} [data-tb="perso"]`);
    const remis = q(`SELECT txt_VALEUR FROM t_preference_utilisateur WHERE lg_USER_ID = '${USER}' AND str_CLE = 'tableau-bord-commande'`);
    ok('9. Carte remise : plus rien de retiré', /"retires":\[\]/.test(remis) && await p.evaluate(() => !!Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelector('[data-carte="topqte"]')), remis);

    /* ---------- 10. ergonomie a chaque taille ---------- */
    for (const [w, h] of TAILLES) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(1000);
      const t = `[${w}x${h}]`;
      /* entree du volet : visible, entiere et non recouverte (c'est elle qui recoit le clic), a chaque taille */
      /* retour Codex 4 : le clic doit reussir (pas d'erreur avalee) et rouvrir un NOUVEL ecran */
      const avantId = await p.evaluate(() => Ext.ComponentQuery.query('tableaubordcommande')[0].getId());
      await V.ouvrirMenu(p, m.parent, m.entree);
      await p.waitForFunction((id) => Ext.ComponentQuery.query('tableaubordcommande').some((c) => c.getId() !== id && c.isVisible(true) && c.body.dom.querySelector('[data-tb="titre"]')), avantId, { timeout: 60000 });
      await p.waitForTimeout(1500);
      const o = await p.evaluate(() => { const t = Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelector('[data-tb="titre"]').getBoundingClientRect(), x = document.elementFromPoint(t.left + Math.min(t.width, 40) / 2, t.top + t.height / 2);
        return { titreVisible: t.top >= 0 && t.bottom <= window.innerHeight && t.right <= window.innerWidth, titreLibre: !!x && !!x.closest('[data-tb="titre"]'), dessus: x ? (x.className || x.tagName) : null }; });
      ok(`${t} Entrée « Tableau de bord commande » du volet cliquée, écran rouvert, titre visible et non recouvert`, o.titreVisible && o.titreLibre, JSON.stringify(o));
      await p.evaluate(() => { Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.scrollTop = 0; });
      await molette();
      await p.waitForTimeout(600);
      const bas = await p.evaluate(() => { const b = Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom, cartes = b.querySelectorAll('.tb-carte'), d = cartes[cartes.length - 1].getBoundingClientRect(), r = b.getBoundingClientRect();
        return { fin: Math.abs(b.scrollHeight - b.clientHeight - b.scrollTop) <= 2, visible: d.bottom <= r.bottom + 2 && d.top < r.bottom }; });
      ok(`${t} Molette jusqu'en bas : la dernière carte est entièrement visible`, bas.fin && bas.visible, JSON.stringify(bas));
      const d = await Z.controler(p, 'tableaubordcommande', { entetes: false });
      ok(`${t} Aucune zone écrasée, coupée ou recouverte`, d.length === 0, Z.resume(d));
      const deb = await p.evaluate(() => Array.from(Ext.ComponentQuery.query('tableaubordcommande')[0].body.dom.querySelectorAll('.tb-carte')).filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.getAttribute('data-carte')));
      ok(`${t} Aucune carte ne déborde en largeur`, deb.length === 0, deb.join(','));
    }
    await p.setViewportSize({ width: 1280, height: 600 });

    /* ---------- 11 bis. avec le droit, « Commandes en cours » n'a plus l'onglet (une seule entree) ---------- */
    const cec1 = await noeud(p, 'i_order_manager');
    await V.ouvrirMenu(p, cec1.parent, cec1.entree);
    await p.waitForFunction(() => Ext.ComponentQuery.query('commandesencours').some((c) => c.isVisible(true) && c.droits), null, { timeout: 60000 });
    const onglets = await p.evaluate(() => Ext.ComponentQuery.query('commandesencours')[0].query('[id^=cec-]').filter((x) => x.isVisible(true)).map((x) => x.text || x.getItemId()));
    ok('11 bis. Avec le droit : « Commandes en cours » sans onglet du tableau (seul le sous-menu y mène)',
      await p.evaluate((o) => { const x = Ext.ComponentQuery.query(o)[0]; return !x || !x.isVisible(true); }, onglet) && !onglets.some((t) => /chargé de commande/.test(t)), onglets.join(' | '));

    /* ---------- 11. sans le droit : pas de sous-menu ni d'onglet, routes refusees ---------- */
    q(`DELETE rp FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE rp.lg_ROLE_ID IN (${ROLES_SQL}) AND p.str_NAME = '${DROIT}';`);
    const ctx2 = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p2 = await ctx2.newPage();
    p2.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p2, ENV_E2E.LOGIN, 'e2etest');
    ok('11. Sans le droit : pas de sous-menu « Tableau de bord commande »', (await noeud(p2, 'tableaubordcommande')) === null);
    const cec = await noeud(p2, 'i_order_manager');
    /* retour Codex 4 : le volet GESTION DES COMMANDES reellement ouvert au clic ne montre pas l'entree */
    const ouvrirVolet = async (pg) => {
      if (await pg.locator('.prestige-nav .x-grid-row').filter({ visible: true }).count() === 0) {
        const id = await pg.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n.placeholder ? n.placeholder.getId() : null; });
        if (id) { await pg.click('#' + id); }
      }
      await pg.locator('.prestige-nav .x-grid-row').filter({ visible: true }).filter({ hasText: cec.parent }).first().click();
      await pg.locator('.prestige-flyout-menu .x-menu-item').filter({ visible: true }).first().waitFor({ timeout: 10000 });
      return pg.evaluate(() => Array.from(document.querySelectorAll('.prestige-flyout-menu .x-menu-item')).filter((e) => e.offsetParent).map((e) => e.innerText.trim()));
    };
    const voletSans = await ouvrirVolet(p2);
    ok('11. Sans le droit : volet GESTION DES COMMANDES ouvert au clic, sans « Tableau de bord commande »', voletSans.length > 0 && voletSans.includes(cec.entree) && !voletSans.includes('Tableau de bord commande'), voletSans.join(' | '));
    await p2.keyboard.press('Escape');
    await V.ouvrirMenu(p2, cec.parent, cec.entree);
    await p2.waitForFunction(() => Ext.ComponentQuery.query('commandesencours').some((c) => c.isVisible(true) && c.droits), null, { timeout: 60000 });
    ok('11. Sans le droit : pas d\'onglet du tableau dans « Commandes en cours »', await p2.evaluate((o) => { const x = Ext.ComponentQuery.query(o)[0]; return !x || !x.isVisible(true); }, onglet));
    const refus = await p2.evaluate(async () => Promise.all(['achats-utilisateurs', 'grossistes', 'saisie-bl', 'sous-seuil', 'controle-suggestions', 'bl-a-controler']
      .map(async (r) => (await fetch('../api/v1/tableau-bord-commande/' + r)).status)));
    ok('11. Sans le droit : les six routes répondent 403', refus.every((s) => s === 403), refus.join(','));
    await p2.close();
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack);
  } finally {
    if (b) { await b.close(); }
    nettoyer();
    /* ---------- bilan : seule la preference de ce tableau a ete ecrite, puis retiree ---------- */
    ok('Bilan : préférences de l\'utilisateur identiques à avant (accueil intact), droit et jeu d\'essai remis',
      memes(prefs(), prefsAvant) && q(`SELECT COUNT(*) FROM t_suggestion_ligne_retiree WHERE lg_ID LIKE '${M}%'`) === '0'
      && memes(LIGNES_DROIT(), droitAvant)
      && q(`SELECT COUNT(*) FROM t_suggestion_reserve WHERE dt_CONTROLE IS NOT NULL`) === controleAvant
      && (!controlees.length || q(`SELECT COUNT(*) FROM t_suggestion_reserve WHERE dt_CONTROLE IS NULL AND lg_USER_CONTROLE_ID IS NULL AND lg_SUGGESTION_RESERVE_ID IN (${controlees.map((x) => `'${x}'`).join(',')})`) === String(controlees.length)),
      prefs().join(' ') + ' / ' + prefsAvant.join(' ') + ' | droit ' + LIGNES_DROIT().length + ' / ' + droitAvant.length);
  }
  const echecs = res.filter((r) => !r.c).length;
  console.log(`\n${res.length - echecs}/${res.length} PASS`);
  process.exit(echecs ? 1 : 0);
})();
