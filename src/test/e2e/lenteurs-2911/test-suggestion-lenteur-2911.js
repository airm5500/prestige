/* LENTEURS DU 29/11 : « Créer suggestion » depuis la classification ABC, la feuille de match et les 20/80.
 *
 * Avant : la creation relancait la classification (ou le 20/80) complete, puis lisait chaque produit, son couple
 * produit-grossiste deux fois, ligne par ligne. Apres : la liste de l'ecran est reprise (meme session, memes filtres,
 * 5 min) ; les lignes ecrites sont les memes.
 *
 * Vrai chemin : menu du volet, Du / Au tapes, filtre grossiste choisi, « Rechercher », puis
 *  - ABC : « Créer suggestion » › « Suggérer les quantités vendues », « Oui » ;
 *  - feuille de match : « Créer suggestion » › « Suggérer les quantités de réappro », « Oui » ;
 *  - 20/80 (quantité) : bouton « suggestion ».
 * Cas varies : quantites vendues et quantites de reappro, trois ecrans, un mois filtre sur un grossiste (ABC, feuille)
 * un mois sans filtre (20/80, plusieurs grossistes) et un mois filtre sur une famille (20/80).
 *
 * Controles, pour chaque cas :
 *  - bilan avant / apres : exactement une suggestion « is_Process » par grossiste des produits retenus, une ligne par
 *    produit retenu, aucune autre suggestion modifiee ; couples produit-grossiste crees = produits retenus sans couple ;
 *  - rapprochement : produits, grossiste et quantite de chaque ligne = liste calculee par l'ANCIENNE procedure
 *    (V7.0.1 / V6.0.4), produits desactives et couples desactives ecartes ; prix d'achat de la ligne = PAF du couple
 *    (sinon de la fiche) ; nombre annonce a l'ecran = lignes ecrites ;
 *  - coherence : quantite > 0, montant de la ligne = quantite x prix d'achat ;
 *  - delai : clic « Oui » (ou « suggestion ») -> message < 3 s.
 * Les suggestions, lignes et couples crees sont retires a la fin (base d'essai uniquement).
 *
 * Lancement : BASE=http://localhost:11090/prestige DB_TEST=appaul E2E_BASE_LIBRE=1 node src/test/e2e/lenteurs-2911/test-suggestion-lenteur-2911.js
 */
const { chromium } = require('playwright-core');
const C = require('./commun');
const { ok, q, lignes, fr, decaler, nombre, vues } = C;

const ECRITURE = ['laborex_v1_db', 'laborex_audit', 'appaul', 'capitale'];

/* produits retenus a partir des lignes de la liste : [familleId, grossisteId, quantite vendue] */
function attendu(liste, reappro) {
  const ids = [...new Set(liste.map((x) => x[0]))];
  if (!ids.length) { return new Map(); }
  const fiches = new Map();
  for (let i = 0; i < ids.length; i += 500) {
    lignes(`SELECT lg_FAMILLE_ID, str_STATUT, COALESCE(int_QTE_REAPPROVISIONNEMENT,0), COALESCE(int_PAF,0) FROM t_famille WHERE lg_FAMILLE_ID IN ('${ids.slice(i, i + 500).join("','")}')`)
      .forEach((r) => fiches.set(r[0], r));
  }
  const couples = new Map();
  for (let i = 0; i < ids.length; i += 500) {
    lignes(`SELECT lg_FAMILLE_ID, lg_GROSSISTE_ID, str_STATUT, COALESCE(int_PAF,0) FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN ('${ids.slice(i, i + 500).join("','")}')`)
      .forEach((r) => { const k = r[0] + '|' + r[1]; if (!couples.has(k)) { couples.set(k, []); } couples.get(k).push(r); });
  }
  const res = new Map();
  for (const [fid, gid, qte] of liste) {
    if (!gid) { continue; }
    const f = fiches.get(fid);
    if (!f || f[1] !== 'enable') { continue; }
    const cs = couples.get(fid + '|' + gid) || [];
    const actifs = cs.filter((c) => c[2] === 'enable');
    if (cs.length && !actifs.length) { continue; }
    const k = fid + '|' + gid;
    const q_ = reappro ? (nombre(f[2]) > 0 ? nombre(f[2]) : 1) : nombre(qte);
    const prev = res.get(k);
    res.set(k, { fid, gid, qte: (prev ? prev.qte : 0) + q_, sansCouple: !cs.length,
      /* PAF : couple actif s'il est seul et non nul, sinon fiche ; plusieurs couples actifs : non verifie */
      paf: actifs.length > 1 ? null : (actifs.length && nombre(actifs[0][3]) !== 0 ? nombre(actifs[0][3]) : nombre(f[3])) });
  }
  return res;
}

(async () => {
  const base = C.ENV_E2E.BASE;
  ok(`Base d'essai accessible en écriture (${base})`, ECRITURE.includes(base));
  if (!ECRITURE.includes(base)) { process.exit(C.bilan() ? 0 : 1); }
  const derniere = C.derniereVente();
  const empl = C.emplacementLogin();
  const grossiste = q("SELECT f.lg_GROSSISTE_ID FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID=p.lg_PREENREGISTREMENT_ID JOIN t_famille f ON f.lg_FAMILLE_ID=d.lg_FAMILLE_ID"
    + ` WHERE p.dt_UPDATED >= DATE_SUB('${derniere}', INTERVAL 30 DAY) AND f.lg_GROSSISTE_ID IS NOT NULL GROUP BY f.lg_GROSSISTE_ID ORDER BY COUNT(*) DESC LIMIT 1 OFFSET 1`);
  const nomGrossiste = q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID='${grossiste}'`);
  const du = decaler(derniere, -30), au = derniere;
  /* famille d'articles la plus vendue du mois : le filtre famille du 20/80 n'etait pas transmis avant le 29/11 */
  const [famille, nomFamille] = lignes("SELECT fa.lg_FAMILLEARTICLE_ID, fa.str_LIBELLE FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID=p.lg_PREENREGISTREMENT_ID JOIN t_famille f ON f.lg_FAMILLE_ID=d.lg_FAMILLE_ID JOIN t_famillearticle fa ON fa.lg_FAMILLEARTICLE_ID=f.lg_FAMILLEARTICLE_ID"
    + ` WHERE p.dt_UPDATED >= DATE_SUB('${derniere}', INTERVAL 30 DAY) AND p.str_STATUT='is_Closed' AND p.b_IS_CANCEL=0 GROUP BY fa.lg_FAMILLEARTICLE_ID ORDER BY COUNT(*) DESC LIMIT 1`)[0] || [];
  const CAS = [
    { nom: 'ABC, quantités vendues, grossiste « ' + nomGrossiste + ' »', ecran: 'abcmanager', grille: 'abcmanager gridpanel[store]', menu: 'suggVendues', reappro: false,
      liste: () => C.appelAncien('abc_par_ca', du, au, empl, '', '', grossiste).map((r) => [r[15], r[16], r[10]]), message: /Suggestions créées pour (\d+)|Aucune suggestion/ },
    { nom: 'feuille de match, quantités de réappro, grossiste « ' + nomGrossiste + ' »', ecran: 'feuilledematch', grille: 'feuilledematch gridpanel[store]', menu: 'suggReappro', reappro: true,
      liste: () => C.appelAncien('abc_par_quantite', du, au, empl, '', '', grossiste).map((r) => [r[15], r[16], r[10]]), message: /Suggestions créées pour (\d+)|Aucune suggestion/ },
    { nom: '20/80 par quantité, tous grossistes', ecran: 'vingtquatrevingt', grille: 'vingtquatrevingt gridpanel', bouton: 'suggestion', reappro: false, critere: 'Quantité',
      /* l'ancien 20/80 ne departage pas les ex aequo : la liste attendue est celle de la procedure installee (celle de
         l'ecran), rapprochee de l'ancienne groupe d'ex aequo par groupe */
      liste: () => {
        const installee = lignes(`CALL analyse_20_80_par_quantite('${du}','${au}','${empl}','','','')`);
        const e = C.ecartExAequo(C.appelAncien('20_80_par_quantite', du, au, empl, '', '', '').map((r) => [r[0], r[3]].join('|')), installee.map((r) => [r[0], r[3]].join('|')), 1);
        ok('20/80 par quantité : liste installée = ancienne procédure (ex aequo comparés par groupe)', !e, e || installee.length + ' lignes');
        return installee.map((r) => [r[4], r[5], r[3]]);
      }, message: /Produits pris en compte (\d+)/ },
    { nom: '20/80 par quantité, famille « ' + nomFamille + ' »', ecran: 'vingtquatrevingt', grille: 'vingtquatrevingt gridpanel', bouton: 'suggestion', reappro: false, critere: 'Quantité', famille: nomFamille,
      liste: () => lignes(`CALL analyse_20_80_par_quantite('${du}','${au}','${empl}','${famille}','','')`).map((r) => [r[4], r[5], r[3]]),
      message: /Produits pris en compte (\d+)/ }
  ];
  ok(`Précondition : ventes jusqu'au ${derniere}, grossiste d'essai ${nomGrossiste}`, /^\d{4}-/.test(derniere) && empl && grossiste && famille);
  C.installerAnciennes();
  const { b, p, erreurs } = await C.demarrer(chromium);
  const crees = { ordres: [], couples: [] };
  try {
    for (const c of CAS) {
      await C.ouvrir(p, c.ecran);
      await vues.saisir(p, c.ecran + ' #dtStart', fr(du));
      await vues.saisir(p, c.ecran + ' #dtEnd', fr(au));
      if (c.critere) { await vues.choisir(p, c.ecran + ' #comboVingt', c.critere); }
      if (c.ecran !== 'vingtquatrevingt') { await C.choisirFiltre(p, c.ecran, 'grossiste', nomGrossiste); }
      /* la famille est choisie dans la liste de l'ecran, ou videe */
      if (c.famille) { await vues.choisir(p, c.ecran + ' #codeFamile', c.famille); } else if (c.ecran === 'vingtquatrevingt') { await p.evaluate(() => Ext.ComponentQuery.query('vingtquatrevingt #codeFamile')[0].clearValue()); }
      await vues.cliquer(p, c.ecran + ' #rechercher');
      await C.attendreGrille(p, c.grille, 180000);
      const att = attendu(c.liste(), c.reappro);
      const t0 = q('SELECT NOW()');
      const autresAvant = q(`SELECT COUNT(*) FROM t_suggestion_order WHERE dt_UPDATED >= '${t0}'`);
      let debut;
      if (c.menu) {
        await C.ouvrirMenuBouton(p, c.ecran + ' #creerSuggestion');
        await vues.cliquer(p, 'menuitem[itemId=' + c.menu + ']');
        await vues.attendreMessage(p, 'Créer des suggestions', 10000);
        debut = Date.now();
        await vues.repondre(p, 'yes');
      } else {
        debut = Date.now();
        await vues.cliquer(p, c.ecran + ' #' + c.bouton);
      }
      let texte = null;
      while (Date.now() - debut < 600000) { const t = await vues.texteMessage(p); if (c.message.test(t)) { texte = t; break; } await p.waitForTimeout(100); }
      const delai = Date.now() - debut;
      ok(`${c.nom} : message de fin affiché`, !!texte, texte);
      const annonce = texte && (texte.match(c.message) || [])[1];
      if (texte) { await vues.repondre(p, 'ok'); }
      /* bilan */
      const ordres = lignes(`SELECT lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, str_STATUT FROM t_suggestion_order WHERE dt_CREATED >= '${t0}'`);
      crees.ordres.push(...ordres.map((o) => o[0]));
      const det = ordres.length ? lignes(`SELECT d.lg_FAMILLE_ID, o.lg_GROSSISTE_ID, d.int_NUMBER, d.int_PAF_DETAIL, d.int_PRICE, d.str_STATUT FROM t_suggestion_order_details d JOIN t_suggestion_order o ON o.lg_SUGGESTION_ORDER_ID=d.lg_SUGGESTION_ORDER_ID WHERE o.lg_SUGGESTION_ORDER_ID IN ('${ordres.map((o) => o[0]).join("','")}')`) : [];
      const couples = lignes(`SELECT lg_FAMILLE_GROSSISTE_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID FROM t_famille_grossiste WHERE dt_CREATED >= '${t0}'`);
      crees.couples.push(...couples.map((x) => x[0]));
      const gAtt = new Set([...att.values()].map((x) => x.gid));
      ok(`${c.nom} : une suggestion « is_Process » par grossiste retenu (${gAtt.size})`, ordres.length === gAtt.size && ordres.every((o) => o[2] === 'is_Process' && gAtt.has(o[1]))
        && new Set(ordres.map((o) => o[1])).size === ordres.length, ordres.map((o) => o[1] + ':' + o[2]).join(', '));
      const ecart = [];
      const vus = new Set();
      for (const d of det) {
        const k = d[0] + '|' + d[1];
        const a = att.get(k);
        if (!a) { ecart.push('en trop ' + k); continue; }
        if (vus.has(k)) { ecart.push('en double ' + k); }
        vus.add(k);
        if (nombre(d[2]) !== a.qte) { ecart.push(`${k} quantité ${d[2]} / ${a.qte}`); }
        if (a.paf !== null && nombre(d[3]) !== a.paf) { ecart.push(`${k} PAF ${d[3]} / ${a.paf}`); }
      }
      for (const k of att.keys()) { if (!vus.has(k)) { ecart.push('manquante ' + k); } }
      ok(`${c.nom} : lignes écrites = liste de l'ancienne procédure (${att.size} produits retenus)`, ecart.length === 0 && det.length === att.size, ecart.slice(0, 5).join(' ; ') + ' ' + det.length);
      ok(`${c.nom} : nombre annoncé (${annonce}) = lignes écrites (${det.length})`, annonce === undefined ? det.length === 0 : nombre(annonce) === det.length);
      ok(`${c.nom} : quantité > 0, montant = quantité × prix d'achat`, det.every((d) => nombre(d[2]) > 0 && nombre(d[4]) === nombre(d[2]) * nombre(d[3])), '');
      const sansCouple = [...att.values()].filter((x) => x.sansCouple).map((x) => x.fid + '|' + x.gid).sort().join(',');
      ok(`${c.nom} : couples produit-grossiste créés = produits retenus sans couple`, couples.map((x) => x[1] + '|' + x[2]).sort().join(',') === sansCouple, couples.length + ' créé(s)');
      const autres = q(`SELECT COUNT(*) FROM t_suggestion_order WHERE dt_UPDATED >= '${t0}' AND dt_CREATED < '${t0}'`);
      ok(`${c.nom} : aucune autre suggestion modifiée`, nombre(autres) === 0 && nombre(autresAvant) === 0, autres);
      ok(`${c.nom} : délai < 3 000 ms`, delai < 3000, delai + ' ms');
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Déroulement', false, x.stack);
  } finally {
    await b.close();
    if (crees.ordres.length) {
      const l = "'" + crees.ordres.join("','") + "'";
      q(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID IN (${l}); DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN (${l});`);
    }
    if (crees.couples.length) { q(`DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_GROSSISTE_ID IN ('${crees.couples.join("','")}')`); }
    const restes = crees.ordres.length ? q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID IN ('${crees.ordres.join("','")}')`) : '0';
    ok(`Données d'essai retirées (${crees.ordres.length} suggestion(s), ${crees.couples.length} couple(s))`, restes === '0');
    C.retirerAnciennes();
    process.exit(C.bilan() ? 0 : 1);
  }
})();
