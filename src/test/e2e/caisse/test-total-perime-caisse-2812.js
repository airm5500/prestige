/* TOTAUX DU BAS DE « LISTE DE CAISSE » ET « VISUALISATION DE LA CAISSE » QUAND LA RECHERCHE NE TROUVE RIEN (28/12).
 *
 * Defaut : la reponse d'une recherche sans mouvement n'avait pas de « metaData » ; la barre des totaux gardait alors
 * les montants de la recherche precedente, sous une liste vide.
 *
 * Par l'ecran, en lecture seule, sur les deux menus :
 *  1. periode avec mouvements : barre = totaux du serveur = totaux de l'export CSV ;
 *  2. periode sans mouvement (janvier 2010) : liste vide et aucune barre ;
 *  3. retour a la premiere periode : barre identique a l'etape 1 ;
 *  4. meme periode, type de reglement sans mouvement : liste vide et aucune barre ;
 *  5. meme periode, plage d'heures sans mouvement : liste vide et aucune barre ;
 *  6. un autre reglement, avec mouvements : barre = totaux du serveur.
 * Bilan : rien n'est ecrit en base ; aucune fenetre surgissante ni erreur JavaScript.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const V = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 700) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const entier = (t) => { const s = String(t || '').replace(/[^\d-]/g, ''); return s === '' || s === '-' ? 0 : Number(s); };
const EMPL = q("SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const empreinte = () => q("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM MvtTransaction), (SELECT COUNT(*) FROM t_preenregistrement), (SELECT COUNT(*) FROM vente_reglement), (SELECT COUNT(*) FROM t_parameters))");
const fr = (j) => j.split('-').reverse().join('/');
/* jour d'essai : sur les 400 derniers jours, celui qui a le plus de modes de reglement, au moins 20 mouvements et une
 * heure pleine sans mouvement */
const JOUR = q(`SELECT DATE(m.createdAt) FROM MvtTransaction m JOIN vente_reglement r ON r.vente_id = m.pkey WHERE m.lg_EMPLACEMENT_ID = '${EMPL}'`
  + ' AND m.typeTransaction <> 2 AND m.createdAt >= CURDATE() - INTERVAL 400 DAY AND m.createdAt < CURDATE() GROUP BY 1'
  + ' HAVING COUNT(*) >= 20 AND COUNT(DISTINCT HOUR(m.createdAt)) < 20 ORDER BY COUNT(DISTINCT r.type_regelement) DESC, 1 DESC LIMIT 1');
const HEURES = q(`SELECT DISTINCT HOUR(createdAt) FROM MvtTransaction WHERE lg_EMPLACEMENT_ID = '${EMPL}' AND typeTransaction <> 2 AND DATE(createdAt) = '${JOUR}'`).split('\n').map(Number);
const LIBRE = [...Array(24).keys()].filter((h) => HEURES.indexOf(h) < 0)[0];
const parReglement = q(`SELECT t.str_NAME, COUNT(m.pkey) FROM t_type_reglement t LEFT JOIN vente_reglement r ON r.type_regelement = t.lg_TYPE_REGLEMENT_ID`
  + ` LEFT JOIN MvtTransaction m ON m.pkey = r.vente_id AND m.lg_EMPLACEMENT_ID = '${EMPL}' AND m.typeTransaction <> 2 AND DATE(m.createdAt) = '${JOUR}' GROUP BY t.lg_TYPE_REGLEMENT_ID`)
  .split('\n').map((l) => l.split('\t')).map((l) => [l[0], Number(l[1])]);
const ECRANS = [['Liste de Caisse', 'listecaissemanager', 'listeCaisseGrid'], ['Visualisation de la caisse', 'visualisercaissemanager', 'visualisationGrid']];

(async () => {
  console.log('Jour ' + JOUR + ', heure sans mouvement ' + LIBRE + ' h');
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1280, height: 600 }, acceptDownloads: true })).newPage();
  const err = [], dialogues = [];
  p.on('pageerror', (e) => err.push(e.message));
  p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  try {
    await V.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const avant = empreinte();
    for (const [menu, xtype, grille] of ECRANS) {
      await V.ouvrirMenu(p, 'GESTION COURANTE', menu);
      await p.mouse.move(900, 400); await p.waitForTimeout(800);
      await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), xtype, { timeout: 60000 });
      const sel = xtype + '{isVisible(true)}';
      const dates = async (du, au) => { await V.saisir(p, sel + ' #startDate', '01/01/2010'); await V.saisir(p, sel + ' #endDate', fr(au)); await V.saisir(p, sel + ' #startDate', fr(du)); };
      const chercher = async () => {
        const [r] = await Promise.all([p.waitForResponse((x) => /listecaisse\?/.test(x.url()), { timeout: 60000 }), V.cliquer(p, sel + ' #rechercher')]);
        const json = await r.json();
        /* la reponse lue est bien celle des criteres affiches */
        const u = new URL(r.url()).searchParams;
        const crit = await p.evaluate((x) => { const v = (i) => Ext.ComponentQuery.query(x + ' ' + i)[0]; return ['startDate', 'endDate', 'startH', 'endH'].map((i) => v('#' + i).getSubmitValue()).concat([v('#reglement').getValue() || '']); }, sel);
        const envoyes = ['startDate', 'endDate', 'startH', 'endH', 'reglement'].map((i) => u.get(i) || '');
        if (JSON.stringify(crit.map((x) => x || '')) !== JSON.stringify(envoyes)) { ok(menu + ' : critères envoyés = critères affichés', false, envoyes + ' / ' + crit); }
        await p.waitForTimeout(600);
        const vu = await p.evaluate(([s, g]) => { const c = Ext.ComponentQuery.query(s)[0]; const barres = c.getDockedItems('#caisseTotauxBar');
          return { lignes: c.down(g).getStore().getCount(), total: c.down(g).getStore().getTotalCount(), barres: barres.length, texte: barres.length ? barres[0].getEl().dom.innerText : '' }; }, [sel, grille]);
        vu.totaux = (vu.texte.match(/[^:\n]+:\s*-?[\d\s\u202f\u00a0.,]+/g) || []).map((x) => { const i = x.lastIndexOf(':'); return [x.slice(0, i).trim(), entier(x.slice(i + 1))]; });
        vu.serveur = json.metaData ? json.metaData.map((m) => [m.modeReglement.trim(), m.amount]) : null;
        vu.url = r.url();
        return vu;
      };
      const vide = (nom, v) => {
        ok(menu + ', ' + nom + ' : aucun mouvement', v.lignes === 0 && v.total === 0, v.lignes + ' / ' + v.total);
        ok(menu + ', ' + nom + ' : aucun total affiché', v.barres === 0, v.texte.replace(/\s+/g, ' '));
        ok(menu + ', ' + nom + ' : le serveur envoie des totaux vides', Array.isArray(v.serveur) && v.serveur.length === 0, JSON.stringify(v.serveur));
      };
      const plein = (nom, v) => ok(menu + ', ' + nom + ' : totaux de l\'écran = totaux du serveur', v.lignes > 0 && v.barres === 1 && v.totaux.length > 0
        && JSON.stringify(v.totaux) === JSON.stringify(v.serveur), JSON.stringify(v.totaux) + ' / ' + JSON.stringify(v.serveur));

      await dates(JOUR, JOUR);
      const un = await chercher();
      plein('journée avec mouvements', un);
      await V.cliquer(p, sel + ' #exporter');
      const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 60000 }), V.cliquer(p, 'menuitem#exporterCsv{isVisible(true)}')]);
      const csv = fs.readFileSync(await dl.path(), 'utf8').split(/\r?\n/).map((l) => l.split(';').map((c) => c.replace(/^"|"$/g, ''))).filter((l) => l[0].replace(/^\ufeff/, '') === 'Total').map((l) => [l[1].trim(), entier(l[7])]);
      ok(menu + ' : totaux de l\'écran = totaux de l\'export', csv.length > 0 && JSON.stringify(csv) === JSON.stringify(un.totaux), JSON.stringify(csv));

      await dates('2010-01-01', '2010-01-31');
      vide('période sans mouvement', await chercher());
      await dates(JOUR, JOUR);
      const trois = await chercher();
      ok(menu + ' : retour à la journée, mêmes totaux', trois.barres === 1 && JSON.stringify(trois.totaux) === JSON.stringify(un.totaux), JSON.stringify(trois.totaux));

      const offerts = await p.evaluate((s) => { const c = Ext.ComponentQuery.query(s + ' #reglement')[0]; return new Promise((f) => c.getStore().load({ callback: (r) => f(r.map((x) => x.get(c.displayField))) })); }, sel);
      const sans = parReglement.filter((r) => r[1] === 0 && offerts.indexOf(r[0]) >= 0)[0];
      const avec = parReglement.filter((r) => r[1] > 0 && offerts.indexOf(r[0]) >= 0)[0];
      ok(menu + ' : règlements d\'essai trouvés', !!sans && !!avec, sans + ' / ' + avec);
      /* choisir un reglement lance deja une recherche : on l'attend avant de cliquer sur « Rechercher » */
      const filtrer = async (nom) => { await Promise.all([p.waitForResponse((x) => /listecaisse\?/.test(x.url()), { timeout: 60000 }), V.choisir(p, sel + ' #reglement', nom)]); await p.waitForTimeout(400); };
      await filtrer(sans[0]);
      vide('règlement sans mouvement', await chercher());
      await filtrer(avec[0]);
      plein('règlement avec mouvements', await chercher());
      const h = String(LIBRE).padStart(2, '0');
      await V.saisir(p, sel + ' #startH', h + ':00');
      await V.saisir(p, sel + ' #endH', h + ':59');
      vide('plage d\'heures sans mouvement', await chercher());
    }
    ok('Bilan : rien n\'est écrit en base', empreinte() === avant);
    ok('Aucune fenêtre surgissante', dialogues.length === 0 && await p.evaluate(() => !Ext.ComponentQuery.query('messagebox').some((w) => w.isVisible())), dialogues.join(' | '));
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); } finally { await b.close(); }
  const ko = res.filter((x) => !x).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
