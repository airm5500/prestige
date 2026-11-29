/* PLAN DU 29/11, POINT 13 : « Liste des Bons par Organisme » : les trois onglets s'ouvrent sur la date du jour.
 * Avant : « Bons » et « Bordereaux » sur aujourd'hui → aujourd'hui, mais « Pointage » du 1er du mois à aujourd'hui.
 *
 * Par le vrai menu, à 1280×600 :
 *  - onglet Bons : Du = Au = aujourd'hui (non-régression) ;
 *  - onglet Pointage : Du = Au = aujourd'hui, champ « période » = « jj/mm/aaaa → jj/mm/aaaa » ;
 *  - organisme choisi : la requête envoyée au serveur porte les dates du jour, réponse sans erreur (rapprochement
 *    champ affiché = champs d'origine = requête) ;
 *  - aucune fenêtre surgissante, aucune erreur JavaScript.
 * Lecture seule : aucune écriture en base.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync } = require('child_process');
const q = (x) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', x], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const auj = new Date();
const D = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const fr = (d) => D(d).split('-').reverse().join('/');
const libelle = q("SELECT str_DESCRIPTION FROM t_sous_menu WHERE str_COMPOSANT = 'facturesubrogatoireother' AND str_Status = 'enable' LIMIT 1") || 'Liste des Bons par Organisme';

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  try {
    const p = await (await b.newContext({ viewport: { width: 1280, height: 600 } })).newPage();
    p.on('pageerror', (e) => err.push(e.message));
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await V.ouvrirMenu(p, 'GESTION COURANTE', libelle);
    await p.waitForFunction(() => Ext.ComponentQuery.query('bonsorganismeonglets').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await p.waitForTimeout(2000);
    const dates = (qd, qf) => p.evaluate(([a, z]) => { const d = Ext.ComponentQuery.query(a)[0], f = Ext.ComponentQuery.query(z)[0];
      return { du: d ? d.getSubmitValue() : null, au: f ? f.getSubmitValue() : null, champ: f && f.champPeriode ? f.champPeriode.getValue() : null }; }, [qd, qf]);
    const bons = await dates('bonsorganismeonglets #dtStart', 'bonsorganismeonglets #dtEnd');
    ok("Onglet Bons : Du = Au = aujourd'hui (inchangé)", bons.du === D(auj) && bons.au === D(auj), JSON.stringify(bons));

    await V.cliquer(p, 'bonsorganismeonglets #bo-pointage');
    await p.waitForFunction(() => { const f = Ext.ComponentQuery.query('pointagebons #ptFin')[0]; return f && f.champPeriode && f.champPeriode.rendered; }, null, { timeout: 20000 }).catch(() => {});
    const pt = await dates('pointagebons #ptDebut', 'pointagebons #ptFin');
    ok("Onglet Pointage : Du = Au = aujourd'hui, champ « " + fr(auj) + ' → ' + fr(auj) + ' »',
      pt.du === D(auj) && pt.au === D(auj) && pt.champ === fr(auj) + ' → ' + fr(auj), JSON.stringify(pt));

    const [rep] = await Promise.all([
      p.waitForResponse((r) => { const x = r.request(); const t = decodeURIComponent(x.url()) + ' ' + (x.postData() || '');
        return x.resourceType() === 'xhr' && /pointage/i.test(x.url()) && t.split(D(auj)).length >= 3; }, { timeout: 60000 }).catch(() => null),
      V.choisir(p, 'pointagebons #ptOrganisme', 0)]);
    const corps = rep ? await rep.text().catch(() => '') : '';
    ok("Organisme choisi : la requête porte Du = Au = aujourd'hui, réponse sans erreur",
      !!rep && rep.status() === 200 && !/"success"\s*:\s*false/.test(corps), rep ? rep.url().replace(/^.*\/prestige\//, '').slice(0, 200) : 'aucune requête aux dates du jour');

    const fenetres = await p.evaluate(() => Ext.ComponentQuery.query('messagebox').filter((x) => x.isVisible()).length);
    ok('Aucune fenêtre surgissante', fenetres === 0, fenetres);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
  }
  const n = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - n) + '/' + res.length + (n ? ' ECHEC' : ' OK'));
  process.exit(n ? 1 : 0);
})();
