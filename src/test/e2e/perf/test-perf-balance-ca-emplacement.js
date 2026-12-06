/* PERFORMANCES : BALANCE VENTE / CAISSE COMPARATIVE (6 MOIS, 3 ANS) ET CA PAR EMPLACEMENT ET FAMILLE — lecture seule.
 *
 * Par le vrai chemin de l'ecran (demande du 29/11, bases d'appaul et de capitale) :
 *  - GESTION COURANTE > Balance Vente/Caisse2, onglet « Analyse comparative » puis onglet « Evolution par mode de
 *    paiement » : periode choisie dans la liste (« 6 derniers mois », « 3 dernieres annees »), ce qui lance le calcul ;
 *  - ANALYSE DE GESTION > CA emplacement / famille : chaque regroupement (zone, famille, zone puis famille) choisi
 *    dans la liste, puis chaque periode (6 mois, 3 ans).
 * Chaque mesure va du clic sur la periode (ou le regroupement) jusqu'a l'ecran pret : reponse recue, masque « Calcul en
 * cours » retire, grille remplie. Le temps du serveur (envoi -> premier octet) est releve a part. Chaque calcul est
 * fait REPET fois (3 par defaut) en alternant les periodes : le premier lit souvent le disque, les suivants la memoire
 * de MariaDB. Echec si un calcul depasse PLAFOND_S (15 s par defaut), si une grille reste vide alors que la base a des
 * ventes sur la periode, si un message d'erreur s'affiche ou si une erreur JavaScript survient.
 *
 * Variables : BASE, DB_TEST + E2E_BASE_LIBRE=1, MARIADB_OPTIONS (outils/poste.js), REPET (3), PLAFOND_S (15), SORTIE
 * (fichier JSON des mesures, facultatif), ECRANS (balance,ca : les ecrans a mesurer), REPONSES (dossier : chaque
 * reponse de l'API y est enregistree par ecran et periode, pour comparer deux versions avec compare-reponses.js).
 *
 * Depuis le 29/11, l'onglet « Evolution par mode » reprend la reponse que l'onglet « Analyse comparative » vient de
 * calculer pour la meme periode : aucune requete n'est alors envoyee, la mesure va du clic a la grille remplie.
 */
const fs = require('fs');
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu } = require('../outils/vues');

const REPET = Number(process.env.REPET || 3);
const PLAFOND_MS = Number(process.env.PLAFOND_S || 15) * 1000;
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();

const PERIODES = [['SIX_MOIS', '6 derniers mois', 6], ['TROIS_ANS', '3 dernières années', 36]];
/* l'ecran s'ouvre sur « Par zone geographique » : choisir la valeur deja affichee ne relance rien (ExtJS), on la prend en dernier */
const REGROUPEMENTS = [['FAMILLE', 'Par famille d\'articles'], ['ZONE_FAMILLE', 'Zone puis famille'], ['ZONE', 'Par zone géographique']];
const ECRANS = (process.env.ECRANS || 'balance,ca').split(',');
const mesures = [];
const mediane = (v) => { const s = v.slice().sort((a, b) => a - b); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [];
  try {
    /* ventes de la base sur 6 mois et 3 ans : une grille vide n'est normale que si la base n'en a pas */
    const ventes = {};
    for (const [id, , mois] of PERIODES) {
      ventes[id] = Number(q("SELECT COUNT(*) FROM t_preenregistrement WHERE dt_UPDATED >= CURDATE() - INTERVAL " + mois
        + " MONTH AND str_STATUT = 'is_Closed' AND b_IS_CANCEL = 0 AND int_PRICE > 0"));
    }
    console.log('base ' + ENV_E2E.BASE + ' : ventes sur 6 mois ' + ventes.SIX_MOIS + ', sur 3 ans ' + ventes.TROIS_ANS);

    const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));

    /* une liste deroulante ExtJS : clic sur son bouton, puis sur la ligne voulue de la liste affichee */
    async function choisirDansListe(requete, libelle) {
      const [id, affiche] = await p.evaluate((r) => { const c = Ext.ComponentQuery.query(r)[0]; return c && c.isVisible(true) ? [c.getId(), c.getRawValue()] : [null, null]; }, requete);
      if (!id) { throw new Error('liste introuvable : ' + requete); }
      if (affiche === libelle) { throw new Error('« ' + libelle + ' » est déjà choisi dans ' + requete + ' : le choisir ne relancerait rien'); }
      await p.click('#' + id + ' .x-form-trigger');
      const ligne = p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: libelle }).first();
      await ligne.waitFor({ timeout: 10000 });
      await ligne.click();
    }
    const sansMasque = () => p.waitForFunction(() => !Array.from(document.querySelectorAll('.x-mask')).some((m) => m.offsetParent !== null),
      null, { timeout: 600000, polling: 50 });
    const messageErreur = () => p.evaluate(() => { const m = Ext.ComponentQuery.query('messagebox{isVisible()}')[0];
      return m ? (m.down('displayfield') ? m.down('displayfield').getValue() : (m.msg && m.msg.getValue && m.msg.getValue()) || 'message') : ''; }).catch(() => '');

    /* une mesure : action (clic), reponse de l'API, ecran pret */
    const reprises = () => p.evaluate(() => { const e = Ext.ComponentQuery.query('balancesalecahs')[0]; return e ? e.analysesReprises || 0 : 0; });
    async function mesurer(ecran, quoi, motif, action, lignes, reprisePossible) {
      const avant = reprisePossible ? await reprises() : 0;
      const t0 = Date.now();
      const rep = p.waitForResponse((r) => motif.test(r.url()) && r.request().method() === 'GET', { timeout: 600000 });
      rep.catch(() => {});
      await action();
      /* reponse de l'API, ou reprise de celle de l'autre onglet (aucune requete) */
      const r = reprisePossible
        ? await Promise.race([rep, p.waitForFunction((n) => (Ext.ComponentQuery.query('balancesalecahs')[0].analysesReprises || 0) > n, avant, { timeout: 600000, polling: 20 }).then(() => null)])
        : await rep;
      const tRep = Date.now();
      let serveur = null;
      if (r) { try { const tm = r.request().timing(); if (tm.responseStart >= 0 && tm.requestStart >= 0) { serveur = Math.round(tm.responseStart - tm.requestStart); } } catch (e) { /* sans mesure */ } }
      if (r && process.env.REPONSES) {
        fs.mkdirSync(process.env.REPONSES, { recursive: true });
        fs.writeFileSync(require('path').join(process.env.REPONSES, (ecran + ' ' + quoi).replace(/[^\w]+/g, '_') + '.json'), await r.text());
      }
      await sansMasque();
      const ms = Date.now() - t0;
      const n = await lignes();
      const msg = await messageErreur();
      const statut = r ? r.status() : 200;
      const m = { ecran, quoi, ms, reponseMs: tRep - t0, serveurMs: serveur, statut, lignes: n, message: msg, reprise: !r };
      mesures.push(m);
      console.log('   ' + ecran + ' | ' + quoi + ' : ' + ms + ' ms (' + (r ? 'serveur ' + (serveur === null ? '?' : serveur) + ' ms' : 'reprise de l\'autre onglet') + '), ' + n + ' lignes'
        + (statut >= 400 ? ', HTTP ' + statut : '') + (msg ? ', message : ' + msg : ''));
      if (msg) { await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').forEach((x) => x.close())).catch(() => {}); }
      return m;
    }

    await connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* ---------------------------------------------------------------- balance vente / caisse */
    if (ECRANS.includes('balance')) {
    await ouvrirMenu(p, 'GESTION COURANTE', 'Balance Vente/Caisse2');
    await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahs').length > 0, null, { timeout: 60000 });
    await sansMasque();
    const onglets = [
      ['Analyse comparative', 'Analyse comparative', '#typePeriode', 'balancesalecahs #grilleAnalyse'],
      ['Évolution par mode', 'volution par mode', '#typePeriodeModes', 'balancesalecahs #grilleModes'],
    ];
    for (const [nom, titre, liste, grille] of onglets) {
      /* premier affichage de l'onglet : il se charge de lui-meme (3 dernieres semaines) */
      await mesurer('Balance', nom + ' : ouverture (3 semaines)', /\/balance\/balancesalecash\/analyse/, async () => {
        await p.locator('.x-tab:visible').filter({ hasText: titre }).first().click();
      }, () => p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getCount(), grille), true);
      for (let i = 0; i < REPET; i++) {
        for (const [id, libelle] of PERIODES) {
          const m = await mesurer('Balance', nom + ' : ' + libelle, /\/balance\/balancesalecash\/analyse/,
            () => choisirDansListe('balancesalecahs ' + liste, libelle),
            () => p.evaluate((g) => Ext.ComponentQuery.query(g)[0].getStore().getCount(), grille), true);
          m.periode = id; m.passage = i + 1;
        }
      }
    }

    }

    /* ---------------------------------------------------------------- CA par emplacement et famille */
    if (ECRANS.includes('ca')) {
    await ouvrirMenu(p, 'ANALYSE DE GESTION', 'Analyse du CA par emplacement et famille');
    const ouverture = Date.now();
    await p.waitForFunction(() => Ext.ComponentQuery.query('cazonegeomanager').length > 0, null, { timeout: 60000 });
    await sansMasque();
    console.log('   CA emplacement / famille : ouverture (mois par défaut) ' + (Date.now() - ouverture) + ' ms');
    const lignesCa = () => p.evaluate(() => Ext.ComponentQuery.query('cazonegeomanager #grille')[0].getStore().getCount());
    for (const [rid, rlib] of REGROUPEMENTS) {
      await mesurer('CA emplacement / famille', rlib + ' (période en cours)', /\/api\/v1\/ca-zone-geo\?/,
        () => choisirDansListe('cazonegeomanager #regroupement', rlib), lignesCa);
      for (let i = 0; i < REPET; i++) {
        for (const [id, libelle] of PERIODES) {
          const m = await mesurer('CA emplacement / famille', rlib + ' : ' + libelle, /\/api\/v1\/ca-zone-geo\?/,
            () => choisirDansListe('cazonegeomanager #typePeriode', libelle), lignesCa);
          m.periode = id; m.passage = i + 1; m.regroupement = rid;
        }
      }
    }

    }

    /* ---------------------------------------------------------------- verdicts */
    const groupes = {};
    mesures.filter((m) => m.periode).forEach((m) => { (groupes[m.ecran + ' | ' + m.quoi] = groupes[m.ecran + ' | ' + m.quoi] || []).push(m); });
    console.log('\nSynthèse (premier calcul / médiane des suivants / serveur médian) :');
    for (const [k, l] of Object.entries(groupes)) {
      const suivants = l.slice(1).map((x) => x.ms);
      console.log('   ' + k + ' : ' + l[0].ms + ' ms / ' + (mediane(suivants) === null ? '-' : mediane(suivants) + ' ms') + ' / '
        + mediane(l.map((x) => x.serveurMs).filter((x) => x !== null)) + ' ms');
      const pire = Math.max(...l.map((x) => x.ms));
      ok(k + ' en moins de ' + PLAFOND_MS / 1000 + ' s', pire <= PLAFOND_MS, 'pire ' + pire + ' ms');
      const vide = l.some((x) => x.lignes === 0) && ventes[l[0].periode] > 0;
      ok(k + ' : résultat affiché', !vide && l.every((x) => x.statut < 400 && !x.message),
        l.map((x) => x.lignes + ' lignes' + (x.message ? ' / ' + x.message : '')).join(', '));
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
    await ctx.close();
  } catch (e) {
    ok('Parcours complet sans erreur', false, e.message.split('\n')[0]);
  } finally {
    await b.close();
    if (process.env.SORTIE) { fs.writeFileSync(process.env.SORTIE, JSON.stringify({ base: ENV_E2E.BASE, mesures }, null, 1)); }
  }
  const echecs = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - echecs) + '/' + res.length + ' PASS');
  process.exit(echecs ? 1 : 0);
})();
