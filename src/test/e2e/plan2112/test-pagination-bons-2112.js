/* PLAN DU 21/12, POINT 3 : « Page x / y » sur les editions de la liste des bons par organisme (liste, avec produits,
 * recapitulatif), lancees comme l'ecran le fait. Lecture seule. Le contenu ne perd aucune ligne. */
const C = require('../audits/commun');
const { lirePdf, pagination } = require('./pdf');
const { ok, q } = C;
(async () => {
  let s = null;
  try {
    /* le mois le plus fourni des bons, sur 5 jours : plusieurs pages sans charger la base */
    const j = q("SELECT DATE(p.dt_UPDATED) FROM t_preenregistrement p WHERE p.str_STATUT = 'is_Closed' AND p.lg_TYPE_VENTE_ID IN ('2', '3') AND p.dt_UPDATED > (SELECT MAX(dt_UPDATED) FROM t_preenregistrement) - INTERVAL 400 DAY GROUP BY DATE(p.dt_UPDATED) ORDER BY COUNT(*) DESC LIMIT 1");
    s = await C.connecter();
    ok('Précondition : un jour avec des bons', /^\d{4}-/.test(j), j);
    const nb = {};
    for (const [nom, mode] of [['liste', 'liste'], ['avec produits', 'produits'], ['récapitulatif', 'recap']]) {
      const t0 = Date.now(), d = await lirePdf(s.p, `../ListBonsServlet?dtStart=${j}&dtEnd=${j}&hStart=00:00&hEnd=23:59&query=&tiersPayantId=&groupeId=&typeTiersPayantId=&mode=${mode}`);
      nb[mode] = d.pages.length;
      ok(nom + ' : « Page x / y » sur chaque page, une seule fois', pagination(d.pages), d.pages.length + ' page(s) : ' + d.pages.slice(0, 3).map((x) => (x.match(/Page.*/) || ['—'])[0]).join(' ; '));
      ok(nom + ' : édition en moins de 10 s', Date.now() - t0 < 10000, (Date.now() - t0) + ' ms');
    }
    ok('Au moins une édition de plusieurs pages', Math.max(...Object.values(nb)) > 1, JSON.stringify(nb));
  } catch (e) { ok('Parcours sans exception', false, e.stack); }
  finally { if (s) { await s.b.close().catch(() => {}); } }
  process.exit(C.bilan() ? 1 : 0);
})();
