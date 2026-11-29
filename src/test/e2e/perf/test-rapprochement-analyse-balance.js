/* RAPPROCHEMENT : ANALYSE COMPARATIVE DE LA BALANCE = ONGLET « BALANCE » SUR LES MEMES DATES — lecture seule.
 *
 * Demande du 29/11 : sur « 3 dernieres annees » et « 3 dernieres semaines », chaque tranche de l'analyse est calculee
 * sur la fusion des lignes de ses mois (ou de ses jours) au lieu d'une requete sur la tranche entiere. Ce test prouve,
 * par le vrai chemin de l'ecran, que rien n'a change pour l'utilisateur :
 *  - onglet « Analyse comparative », periode choisie dans la liste : chaque ligne (annee, semaine) est comparee, champ
 *    par champ, a l'onglet « Balance » recherche sur les dates de la ligne (dates tapees dans Du / Au, bouton
 *    rechercher) : ventes, TTC, remise, net, achat, marge, panier moyen, especes, carte, cheque, virement, mobile,
 *    tiers payant, differe, et le montant de chaque mode de reglement ;
 *  - trois mois du graphique tires au hasard (graine fixe), et le mois en cours, compares de meme (net, ventes,
 *    especes, mobile, achats) ;
 *  - onglet « Evolution par mode de paiement », meme periode : chaque ligne et chaque mode egaux a l'analyse ;
 *  - en base : le nombre de ventes cloturees non annulees de chaque annee, pour qu'une analyse vide ne passe pas.
 *
 * Variables : BASE, DB_TEST + E2E_BASE_LIBRE=1, MARIADB_OPTIONS (outils/poste.js), PERIODES (TROIS_ANS,TROIS_SEMAINES).
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, saisir, cliquer } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();

const LIBELLES = { TROIS_ANS: '3 dernières années', TROIS_SEMAINES: '3 dernières semaines' };
const PERIODES = (process.env.PERIODES || 'TROIS_ANS,TROIS_SEMAINES').split(',');
const CHAMPS = ['nbreVente', 'montantTTC', 'montantRemise', 'montantNet', 'montantAchat', 'marge', 'panierMoyen', 'montantEsp',
  'montantCB', 'montantCheque', 'montantVirement', 'montantMobilePayment', 'montantTp', 'montantDiff'];
const fr = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
/* tirage reproductible */
let graine = 29112026;
const hasard = (n) => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine % n; };

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1500, height: 950 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    const sansMasque = () => p.waitForFunction(() => !Array.from(document.querySelectorAll('.x-mask')).some((m) => m.offsetParent !== null),
      null, { timeout: 600000, polling: 50 });
    const onglet = async (titre) => { await p.locator('.x-tab:visible').filter({ hasText: titre }).first().click(); await sansMasque(); };

    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'GESTION COURANTE', 'Balance Vente/Caisse2');
    await p.waitForFunction(() => Ext.ComponentQuery.query('balancesalecahs').length > 0, null, { timeout: 60000 });
    await sansMasque();

    /* l'onglet « Balance » sur [du, au] : dates tapees dans l'ordre que le champ accepte (le debut ne peut pas
       depasser la fin affichee, ni la fin preceder le debut affiche) : debut d'abord si la nouvelle periode commence
       avant la fin affichee, fin d'abord sinon (on avance dans le temps). La fin affichee au depart est aujourd'hui. */
    let finAffichee = new Date().toISOString().slice(0, 10);
    async function balance(du, au) {
      await onglet('Balance');
      const rep = p.waitForResponse((r) => /\/balance\/balancesalecash\?/.test(r.url()) && r.request().method() === 'GET', { timeout: 600000 });
      if (du <= finAffichee) { await saisir(p, 'balancesalecahs #dtStart', fr(du)); await saisir(p, 'balancesalecahs #dtEnd', fr(au)); }
      else { await saisir(p, 'balancesalecahs #dtEnd', fr(au)); await saisir(p, 'balancesalecahs #dtStart', fr(du)); }
      finAffichee = au;
      await cliquer(p, 'balancesalecahs #rechercher');
      const r = await rep;
      const url = new URL(r.url());
      await sansMasque();
      const brut = await p.evaluate(() => { const g = Ext.ComponentQuery.query('balancesalecahs #balanceGrid')[0]; return g.getStore().getProxy().getReader().rawData; });
      return { brut, du: url.searchParams.get('dtStart'), au: url.searchParams.get('dtEnd') };
    }

    for (const periode of PERIODES) {
      await onglet('Analyse comparative');
      const rep = p.waitForResponse((r) => /\/balance\/balancesalecash\/analyse/.test(r.url()) && r.request().method() === 'GET', { timeout: 600000 });
      const id = await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #typePeriode')[0].getId());
      const deja = await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #typePeriode')[0].getRawValue());
      if (deja === LIBELLES[periode]) { throw new Error(LIBELLES[periode] + ' déjà choisi'); }
      await p.click('#' + id + ' .x-form-trigger');
      await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: LIBELLES[periode] }).first().click();
      const analyse = await (await rep).json();
      await sansMasque();
      const lignesEcran = await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #grilleAnalyse')[0].getStore().getRange().map((r) => r.getData()));
      ok(periode + ' : analyse calculée, une ligne affichée par tranche', analyse.success && analyse.data.length >= 2
        && lignesEcran.filter((l) => l.cle).length === analyse.data.length, analyse.data.length + ' tranches, ' + lignesEcran.length + ' lignes');

      /* chaque tranche contre l'onglet Balance */
      for (const t of analyse.data) {
        const { brut, du, au } = await balance(t.debut, t.fin);
        const m = brut.metaData || {};
        const ecarts = CHAMPS.filter((c) => Number(t[c] || 0) !== Number(m[c] || 0)).map((c) => c + ' ' + t[c] + ' / ' + m[c]);
        const modes = ((brut.ventilation || {}).modes || []);
        modes.forEach((x) => { if (Number((t.parModes || {})[x.modeId] || 0) !== Number(x.montant || 0)) { ecarts.push('mode ' + x.modeId + ' ' + (t.parModes || {})[x.modeId] + ' / ' + x.montant); } });
        Object.keys(t.parModes || {}).forEach((k) => { if (!modes.some((x) => x.modeId === k) && Number(t.parModes[k]) !== 0) { ecarts.push('mode ' + k + ' absent de la balance'); } });
        const mobile = Number((((brut.ventilation || {}).mobile) || {}).montant || 0);
        if (Number(t.montantMobile || 0) !== mobile) { ecarts.push('mobile ' + t.montantMobile + ' / ' + mobile); }
        ok(periode + ' ' + t.libelle + ' (' + t.debut + ' → ' + t.fin + ') = onglet Balance', du === t.debut && au === t.fin && ecarts.length === 0,
          'balance du ' + du + ' au ' + au + ', net ' + m.montantNet + ', ventes ' + m.nbreVente + (ecarts.length ? ' ; ' + ecarts.join(', ') : ''));
        if (periode === 'TROIS_ANS') {
          const enBase = Number(q("SELECT COUNT(*) FROM t_preenregistrement WHERE dt_UPDATED >= '" + t.debut + "' AND dt_UPDATED < DATE_ADD('" + t.fin
            + "', INTERVAL 1 DAY) AND str_STATUT = 'is_Closed' AND b_IS_CANCEL = 0 AND int_PRICE > 0"));
          ok(periode + ' ' + t.libelle + ' : ventes en base et à l\'écran', enBase === 0 ? Number(t.nbreVente) === 0 : Number(t.nbreVente) > 0,
            'base ' + enBase + ', écran ' + t.nbreVente);
        }
      }

      /* les barres du graphique (un mois par barre, une serie par annee) : trois tirees au hasard, et le mois en
         cours ; chacune contre l'onglet Balance sur les dates de ce mois, bornees par l'annee */
      if (periode === 'TROIS_ANS') {
        const series = (analyse.graphique || {}).series || [];
        const barres = [];
        analyse.data.forEach((t, it) => {
          for (let mo = 0; mo < 12; mo++) {
            const premier = t.debut.slice(0, 4) + '-' + String(mo + 1).padStart(2, '0') + '-01';
            const dernier = new Date(Date.UTC(+t.debut.slice(0, 4), mo + 1, 0)).toISOString().slice(0, 10);
            const du = premier < t.debut ? t.debut : premier;
            const au = dernier > t.fin ? t.fin : dernier;
            if (du <= au && series[it]) { barres.push({ it, mo, du, au, v: series[it].valeurs }); }
          }
        });
        ok(periode + ' : une barre par mois de chaque année', barres.length >= 24 && series.length === analyse.data.length, barres.length + ' barres');
        const choix = new Set([barres.length - 1, hasard(barres.length), hasard(barres.length), hasard(barres.length)]);
        for (const i of [...choix].sort((x, y) => x - y)) {
          const bar = barres[i];
          const { brut } = await balance(bar.du, bar.au);
          const m = brut.metaData || {};
          const e = [];
          [['montantNet', 'montantNet'], ['nbreVente', 'nbreVente'], ['montantEsp', 'montantEsp'], ['montantAchat', 'montantAchat'],
            ['montantMobilePayment', 'montantMobilePayment']].forEach(([g, c]) => {
            const vu = Number(bar.v[g][bar.mo] || 0);
            const att = c === 'montantMobilePayment' ? Number((((brut.ventilation || {}).mobile) || {}).montant || 0) : Number(m[c] || 0);
            if (vu !== att) { e.push(g + ' ' + vu + ' / ' + att); }
          });
          ok(periode + ' : barre ' + bar.du + ' → ' + bar.au + ' = onglet Balance', e.length === 0, 'net ' + bar.v.montantNet[bar.mo] + (e.length ? ' ; ' + e.join(', ') : ''));
        }
      }

      /* l'onglet « Evolution par mode » sur la meme periode : memes lignes, memes modes */
      await onglet('volution par mode');
      const idm = await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #typePeriodeModes')[0].getId());
      const avantReprises = await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs')[0].analysesReprises || 0);
      if (await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #typePeriodeModes')[0].getRawValue()) !== LIBELLES[periode]) {
        await p.click('#' + idm + ' .x-form-trigger');
        await p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: LIBELLES[periode] }).first().click();
        /* la grille porte les periodes de l'analyse (et non plus celles de la periode precedente) */
        await p.waitForFunction((libelles) => { const s = Ext.ComponentQuery.query('balancesalecahs #grilleModes')[0].getStore();
          return libelles.every((l) => s.findExact('libelle', l) >= 0); }, analyse.data.map((t) => t.libelle), { timeout: 600000, polling: 50 });
        await sansMasque();
      }
      const reprise = (await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs')[0].analysesReprises || 0)) > avantReprises;
      const lignesModes = await p.evaluate(() => Ext.ComponentQuery.query('balancesalecahs #grilleModes')[0].getStore().getRange().map((r) => r.getData()));
      const ecartsModes = [];
      for (const t of analyse.data) {
        const l = lignesModes.find((x) => x.libelle === t.libelle);
        if (!l) { ecartsModes.push(t.libelle + ' absente'); continue; }
        ['nbreVente', 'montantNet', 'montantMobile', 'montantTp'].forEach((c) => {
          if (Number(l[c] || 0) !== Number(t[c] || 0)) { ecartsModes.push(t.libelle + ' ' + c + ' ' + t[c] + ' / ' + l[c]); }
        });
        analyse.modes.forEach((mode, i) => {
          const attendu = Number((t.parModes || {})[mode.modeId] || 0);
          if (Number(l['mode' + i] || 0) !== attendu) { ecartsModes.push(t.libelle + ' ' + mode.libelle + ' ' + attendu + ' / ' + l['mode' + i]); }
        });
      }
      ok(periode + ' : onglet « Évolution par mode » = analyse (reprise de l\'autre onglet : ' + (reprise ? 'oui' : 'non') + ')',
        ecartsModes.length === 0 && lignesModes.length >= analyse.data.length, ecartsModes.join(', ') || lignesModes.length + ' lignes');
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.slice(0, 3).join(' | '));
    await ctx.close();
  } catch (e) {
    ok('Parcours complet sans erreur', false, e.message.split('\n')[0]);
  } finally {
    await b.close();
  }
  const echecs = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - echecs) + '/' + res.length + ' PASS');
  process.exit(echecs ? 1 : 0);
})();
