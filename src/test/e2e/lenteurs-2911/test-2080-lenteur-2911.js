/* LENTEURS DU 29/11 : « Les 20/80 du chiffre d'affaires » (ANALYSE DE GESTION).
 *
 * Avant : la procedure relisait toutes les ventes de chaque caissier (appaul : 5 a 12 s pour un trimestre), et
 * l'edition PDF, l'export CSV et la suggestion la relancaient chacun. Apres : ventes lues par la date (V7.6.44),
 * ex aequo departages ; edition, exports et suggestion reprennent la liste de l'ecran.
 *
 * Vrai chemin : menu ANALYSE DE GESTION › 20/80 ; Du / Au tapes, critere choisi, « Rechercher », « Exporter » › PDF,
 * bouton CSV. Cas varies : trimestre par CA, mois par quantite, an par marge, trimestre filtre sur un grossiste, mois par quantite filtre sur une famille.
 *
 * Controles, pour chaque cas :
 *  - rapprochement : grille (toutes les lignes) = ANCIENNE procedure (V6.0.4, reinstallee sous un nom d'essai) avec les
 *    memes parametres : CIP, montant, quantite, marge ; l'ancienne procedure ne departageant pas les ex aequo, chaque
 *    groupe d'ex aequo doit contenir les memes produits (le dernier, a la limite des 80 %, le meme nombre) ;
 *    CSV = grille ligne par ligne, dans l'ordre ; chaque CIP de la grille figure dans le PDF ;
 *  - coherence : liste triee par le critere ; CA de la liste <= 80 % du CA de la periode (meme definition que le 20/80) ;
 *    stock total = stock + reserve sur chaque ligne ;
 *  - delai : clic « Rechercher » -> grille < 4 s (un an : 12 s, procedure et affichage de 1 400 lignes) ; PDF < 4 s ; CSV < 3 s.
 * Lecture seule.
 *
 * Lancement : BASE=http://localhost:11090/prestige DB_TEST=appaul E2E_BASE_LIBRE=1 node src/test/e2e/lenteurs-2911/test-2080-lenteur-2911.js
 */
const { chromium } = require('playwright-core');
const C = require('./commun');
const { ok, q, lignes, fr, decaler, nombre, vues } = C;

const ECRAN = 'vingtquatrevingt';
const GRILLE = 'vingtquatrevingt gridpanel';
const CHAMPS = ['intCIP', 'intPRICE', 'intQUANTITY', 'marge', 'intQUANTITYSERVED', 'stockReserve', 'stockTotal'];

function lireCsv(octets) {
  return Buffer.from(octets).toString('utf8').replace(/^﻿/, '').split(/\r?\n/).slice(1).filter(Boolean)
    .map((l) => { const out = []; let c = '', g = false; for (let i = 0; i < l.length; i++) { const x = l[i]; if (g) { if (x === '"' && l[i + 1] === '"') { c += '"'; i++; } else if (x === '"') { g = false; } else { c += x; } } else if (x === '"') { g = true; } else if (x === ';') { out.push(c); c = ''; } else { c += x; } } out.push(c); return out; });
}

(async () => {
  const derniere = C.derniereVente();
  const empl = C.emplacementLogin();
  const grossiste = q("SELECT f.lg_GROSSISTE_ID FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID=p.lg_PREENREGISTREMENT_ID JOIN t_famille f ON f.lg_FAMILLE_ID=d.lg_FAMILLE_ID"
    + ` WHERE p.dt_UPDATED >= DATE_SUB('${derniere}', INTERVAL 30 DAY) AND f.lg_GROSSISTE_ID IS NOT NULL GROUP BY f.lg_GROSSISTE_ID ORDER BY COUNT(*) DESC LIMIT 1 OFFSET 1`);
  const nomGrossiste = q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID='${grossiste}'`);
  /* famille d'articles la plus vendue du mois (le filtre famille n'etait pas transmis a la grille avant le 29/11) */
  const [famille, nomFamille] = lignes("SELECT fa.lg_FAMILLEARTICLE_ID, fa.str_LIBELLE FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID=p.lg_PREENREGISTREMENT_ID JOIN t_famille f ON f.lg_FAMILLE_ID=d.lg_FAMILLE_ID JOIN t_famillearticle fa ON fa.lg_FAMILLEARTICLE_ID=f.lg_FAMILLEARTICLE_ID"
    + ` WHERE p.dt_UPDATED >= DATE_SUB('${derniere}', INTERVAL 30 DAY) AND p.str_STATUT='is_Closed' AND p.b_IS_CANCEL=0 GROUP BY fa.lg_FAMILLEARTICLE_ID ORDER BY COUNT(*) DESC LIMIT 1`)[0] || [];
  const CAS = [
    { nom: 'trimestre, chiffre d\'affaires', du: decaler(derniere, -91), au: derniere, libelle: 'Chiffre d\'Affaires', proc: '20_80_par_ca', crit: 1, max: 4000 },
    { nom: 'mois, quantité', du: decaler(derniere, -30), au: derniere, libelle: 'Quantité', proc: '20_80_par_quantite', crit: 2, max: 4000 },
    { nom: 'un an, marge', du: decaler(derniere, -364), au: derniere, libelle: 'Marge', proc: '20_80_par_marge', crit: 3, max: 12000 },
    { nom: 'trimestre, grossiste « ' + nomGrossiste + ' »', du: decaler(derniere, -91), au: derniere, libelle: 'Chiffre d\'Affaires', proc: '20_80_par_ca', crit: 1, max: 4000, grossiste, nomGrossiste },
    { nom: 'mois, quantité, famille « ' + nomFamille + ' »', du: decaler(derniere, -30), au: derniere, libelle: 'Quantité', proc: '20_80_par_quantite', crit: 2, max: 4000, famille, nomFamille }
  ];
  ok(`Précondition : ventes jusqu'au ${derniere}, emplacement ${empl}, grossiste d'essai ${nomGrossiste}`, /^\d{4}-/.test(derniere) && empl && grossiste && famille);
  C.installerAnciennes();
  const { b, p, erreurs, suivi } = await C.demarrer(chromium);
  try {
    await C.ouvrir(p, ECRAN);
    for (const c of CAS) {
      await vues.saisir(p, ECRAN + ' #dtStart', fr(c.du));
      await vues.saisir(p, ECRAN + ' #dtEnd', fr(c.au));
      await vues.choisir(p, ECRAN + ' #comboVingt', c.libelle);
      if (c.grossiste) { await vues.choisir(p, ECRAN + ' #grossiste', c.nomGrossiste); }
      if (c.famille) { await vues.choisir(p, ECRAN + ' #codeFamile', c.nomFamille); }
      /* cip 0, montant 2, quantite 3, marge 7 */
      const base = C.appelAncien(c.proc, c.du, c.au, empl, c.famille || '', '', c.grossiste || '').map((r) => [r[0], nombre(r[2]), nombre(r[3]), nombre(r[7])].join('|'));
      /* total du CA de la periode selon la definition du 20/80 (fiche active, grossiste de la fiche) : l'ABC compte
         autrement (produit deconditionne rattache a son parent) */
      const totalCa = c.crit === 1 ? nombre(q("SELECT SUM(pd.int_PRICE) FROM t_preenregistrement p STRAIGHT_JOIN t_preenregistrement_detail pd ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID"
        + " JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID JOIN t_famille f ON f.lg_FAMILLE_ID = pd.lg_FAMILLE_ID"
        + ` WHERE p.dt_UPDATED >= '${c.du}' AND p.dt_UPDATED < DATE_ADD('${c.au}', INTERVAL 1 DAY) AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.int_PRICE > 0`
        + ` AND p.lg_TYPE_VENTE_ID <> '5' AND u.lg_EMPLACEMENT_ID = '${empl}' AND f.str_STATUT = 'enable'` + (c.grossiste ? ` AND f.lg_GROSSISTE_ID = '${c.grossiste}'` : '')
        + (c.famille ? ` AND f.lg_FAMILLEARTICLE_ID = '${c.famille}'` : ''))) : null;
      suivi.vider();
      let t0 = Date.now();
      await vues.cliquer(p, ECRAN + ' #rechercher');
      await C.attendreGrille(p, GRILLE, 180000);
      const affichage = Date.now() - t0;
      const g = await C.lireGrille(p, GRILLE, CHAMPS);
      const ecran = g.lignes.map((l) => [l[0], nombre(l[1]), nombre(l[2]), nombre(l[3])].join('|'));
      const e = C.ecartExAequo(base, ecran, c.crit);
      ok(`${c.nom} : grille = ancienne procédure (${base.length} lignes, ex aequo comparés par groupe)`, base.length > 0 && !e, e || '');
      const crit = ecran.map((l) => Number(l.split('|')[c.crit]));
      ok(`${c.nom} : liste triée par le critère, stock total = stock + réserve`, crit.every((x, i) => i === 0 || x <= crit[i - 1])
        && g.lignes.every((l) => nombre(l[6]) === nombre(l[4]) + nombre(l[5])), '');
      if (totalCa !== null) {
        const ca = ecran.reduce((s, l) => s + Number(l.split('|')[1]), 0);
        ok(`${c.nom} : CA de la liste (${ca}) <= 80 % du CA de la période (${totalCa})`, ca <= totalCa * 0.8 + 1e-6, (100 * ca / totalCa).toFixed(2) + ' %');
      }
      /* PDF : Exporter › PDF */
      suivi.vider();
      t0 = Date.now();
      await C.ouvrirMenuBouton(p, ECRAN + ' #exporter');
      await vues.cliquer(p, 'menuitem[itemId=exporterpdf]');
      const rp = await suivi.attendre(/\/Vinght20x80\?mode=pdf|\/data\/reports\/pdf\/.*\.pdf/, 240000);
      const pdf = Date.now() - t0;
      const texte = rp ? C.textePdf(C.contenu(rp)) : '';
      const jetons = C.compact(texte);
      const absents = ecran.map((l) => l.split('|')[0]).filter((cip) => cip && !jetons.includes(cip.trim().slice(0, C.LARGEUR_CIP_PDF)));
      ok(`${c.nom} : PDF reçu, chaque CIP de la grille y figure`, rp && texte.length > 0 && absents.length === 0, absents.length + ' absent(s) : ' + absents.slice(0, 5).join(', '));
      for (const pg of p.context().pages().filter((x) => x !== p)) { await pg.close(); }
      /* CSV */
      suivi.vider();
      t0 = Date.now();
      await vues.cliquer(p, ECRAN + ' #btn_export_csv_2080');
      const rc = await suivi.attendre(/\/vingtQuatreVingt\/csv\?/, 240000);
      const csv = Date.now() - t0;
      const lc = rc ? lireCsv(C.contenu(rc)).map((l) => [l[0], nombre(l[2]), nombre(l[4]), nombre(l[3])].join('|')) : [];
      const dc = lc.findIndex((l, i) => l !== ecran[i]);
      ok(`${c.nom} : CSV = grille, ligne par ligne (${lc.length} lignes)`, lc.length === ecran.length && dc < 0, dc >= 0 ? `ligne ${dc + 1} : CSV ${lc[dc]} / écran ${ecran[dc]}` : lc.length + ' / ' + ecran.length);
      for (const pg of p.context().pages().filter((x) => x !== p)) { await pg.close(); }
      ok(`${c.nom} : délais (affichage < ${c.max} ms, PDF < 4 000 ms, CSV < 3 000 ms)`, affichage < c.max && pdf < 4000 && csv < 3000,
        `affichage ${affichage} ms, PDF ${pdf} ms, CSV ${csv} ms`);
      if (c.grossiste) { await p.evaluate(() => Ext.ComponentQuery.query('vingtquatrevingt #grossiste')[0].clearValue()); }
      if (c.famille) { await p.evaluate(() => Ext.ComponentQuery.query('vingtquatrevingt #codeFamile')[0].clearValue()); }
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Déroulement', false, x.stack);
  } finally {
    await b.close();
    C.retirerAnciennes();
    process.exit(C.bilan() ? 0 : 1);
  }
})();
