/* LENTEURS DU 29/11 : « Classification ABC » (ANALYSE DE GESTION).
 *
 * Avant : chaque page de la grille, chaque impression et chaque export relancaient la procedure, qui relisait toutes
 * les ventes de chaque caissier (appaul : 6,5 a 8 s par appel). Apres : ventes lues par la date (V7.6.44) ; pages
 * suivantes, PDF et exports reprennent le calcul de la premiere page (meme principe que le calcul des gardes).
 *
 * Vrai chemin : menu ANALYSE DE GESTION › Classification ABC ; Du / Au tapes au clavier, critere choisi dans la liste,
 * « Rechercher », bouton de page suivante, « Imprimer », « Exporter » › « Exporter CSV ».
 * Cas varies : trimestre par chiffre d'affaires, mois par quantite, an par marge, trimestre filtre sur un grossiste.
 *
 * Controles, pour chaque cas :
 *  - rapprochement : page 1 et page 2 de la grille, CSV complet (toutes les lignes) et PDF = reponse de l'ANCIENNE
 *    procedure (V7.0.1, reinstallee sous un nom d'essai) avec les memes parametres, ligne par ligne : CIP, classe,
 *    quantite, CA, marge, part, cumul ; nombre de produits = total de la grille ; tout CIP de la base est dans le PDF ;
 *  - coherence : produits A + B + C du resume = total ; somme des parts = 100 % (a l'arrondi pres) ; cumul final 100 %
 *    (CA et quantite) ; classes dans l'ordre A, B, C ;
 *  - delai : clic « Rechercher » -> grille affichee < 3 s (un an : 5 s) ; page suivante < 1 s ; PDF < 10 s (mise en page de 5 000 lignes, 110 pages : 4 a 7 s, le calcul est repris) ;
 *    CSV < 6 s (ancien code, appaul : 7 a 9 s, puis autant pour chaque page, le PDF et le CSV).
 * Lecture seule : rien n'est ecrit en base (les procedures d'essai sont retirees a la fin).
 *
 * Lancement (un test d'ecran a la fois) :
 *   BASE=http://localhost:11090/prestige DB_TEST=appaul E2E_BASE_LIBRE=1 node src/test/e2e/lenteurs-2911/test-abc-lenteur-2911.js
 */
const { chromium } = require('playwright-core');
const C = require('./commun');
const { ok, q, fr, decaler, nombre, vues } = C;

const ECRAN = 'abcmanager';
const GRILLE = 'abcmanager gridpanel[store]';
const CHAMPS = ['cip', 'classe', 'quantiteVendue', 'chiffreAffaires', 'marge', 'partPourcentage', 'cumulPourcentage'];
/* colonnes de la procedure : cip 0, classe 3, quantite 10, CA 11, marge 12, part 13, cumul 14 */
const deBase = (r) => [r[0], r[3], nombre(r[10]), nombre(r[11]), nombre(r[12]), nombre(r[13]), nombre(r[14])].join('|');
const deGrille = (l) => [l[0], l[1], nombre(l[2]), nombre(l[3]), nombre(l[4]), nombre(l[5]), nombre(l[6])].join('|');

function lireCsv(octets) {
  const t = Buffer.from(octets).toString('utf8').replace(/^﻿/, '');
  const out = []; let champ = '', ligne = [], guil = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (guil) { if (ch === '"' && t[i + 1] === '"') { champ += '"'; i++; } else if (ch === '"') { guil = false; } else { champ += ch; } continue; }
    if (ch === '"') { guil = true; } else if (ch === ';') { ligne.push(champ); champ = ''; } else if (ch === '\n') { ligne.push(champ.replace(/\r$/, '')); out.push(ligne); ligne = []; champ = ''; } else { champ += ch; }
  }
  if (champ || ligne.length) { ligne.push(champ); out.push(ligne); }
  return out;
}

(async () => {
  const derniere = C.derniereVente();
  const empl = C.emplacementLogin();
  const grossiste = q("SELECT f.lg_GROSSISTE_ID FROM t_preenregistrement p JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_ID=p.lg_PREENREGISTREMENT_ID JOIN t_famille f ON f.lg_FAMILLE_ID=d.lg_FAMILLE_ID"
    + ` WHERE p.dt_UPDATED >= DATE_SUB('${derniere}', INTERVAL 30 DAY) AND f.lg_GROSSISTE_ID IS NOT NULL GROUP BY f.lg_GROSSISTE_ID ORDER BY COUNT(*) DESC LIMIT 1 OFFSET 1`);
  const nomGrossiste = q(`SELECT str_LIBELLE FROM t_grossiste WHERE lg_GROSSISTE_ID='${grossiste}'`);
  const CAS = [
    { nom: 'trimestre, chiffre d\'affaires', du: decaler(derniere, -91), au: derniere, type: 'CA', libelle: 'Chiffre d\'Affaires', proc: 'abc_par_ca', max: 3000 },
    { nom: 'mois, quantité', du: decaler(derniere, -30), au: derniere, type: 'QTY', libelle: 'Quantité', proc: 'abc_par_quantite', max: 3000 },
    { nom: 'un an, marge', du: decaler(derniere, -364), au: derniere, type: 'MARGE', libelle: 'Marge', proc: 'abc_par_marge', max: 6000 },
    { nom: 'trimestre, grossiste « ' + nomGrossiste + ' »', du: decaler(derniere, -91), au: derniere, type: 'CA', libelle: 'Chiffre d\'Affaires', proc: 'abc_par_ca', max: 3000, grossiste, nomGrossiste }
  ];
  ok(`Précondition : ventes jusqu'au ${derniere}, emplacement ${empl}, grossiste d'essai ${nomGrossiste}`, /^\d{4}-/.test(derniere) && empl && grossiste);
  C.installerAnciennes();
  const { b, p, erreurs, suivi } = await C.demarrer(chromium);
  try {
    await C.ouvrir(p, ECRAN);
    for (const c of CAS) {
      await vues.saisir(p, ECRAN + ' #dtStart', fr(c.du));
      await vues.saisir(p, ECRAN + ' #dtEnd', fr(c.au));
      await vues.choisir(p, ECRAN + ' #comboType', c.libelle);
      if (c.grossiste) { await C.choisirFiltre(p, ECRAN, 'grossiste', c.nomGrossiste); }
      const base = C.appelAncien(c.proc, c.du, c.au, empl, '', '', c.grossiste || '').map(deBase);
      /* 1. Rechercher */
      suivi.vider();
      let t0 = Date.now();
      await vues.cliquer(p, ECRAN + ' #rechercher');
      await C.attendreGrille(p, GRILLE, 180000);
      const premiere = Date.now() - t0;
      const g1 = await C.lireGrille(p, GRILLE, CHAMPS);
      const resume = await p.evaluate(() => { const s = Ext.ComponentQuery.query('abcmanager gridpanel[store]')[0].getStore().getProxy().getReader().rawData.summary;
        return ['A', 'B', 'C'].map((k) => (s[k] || {}).nbProduits || 0); });
      const e1 = g1.lignes.map(deGrille), b1 = base.slice(0, 50);
      const d1 = e1.findIndex((l, i) => l !== b1[i]);
      ok(`${c.nom} : page 1 de la grille = ancienne procédure, ligne par ligne (${e1.length} lignes)`, e1.length === b1.length && d1 < 0, d1 >= 0 ? `ligne ${d1 + 1} : écran ${e1[d1]} / base ${b1[d1]}` : '');
      ok(`${c.nom} : total de la grille = nombre de produits de la base (${base.length})`, g1.total === base.length, g1.total);
      ok(`${c.nom} : résumé A + B + C = total`, resume[0] + resume[1] + resume[2] === base.length, resume.join(' + '));
      /* 2. page suivante */
      let suivante = 0;
      if (base.length > 50) {
        t0 = Date.now();
        await C.pageSuivante(p, GRILLE);
        await p.waitForFunction((r) => { const s = Ext.ComponentQuery.query(r)[0].getStore(); return s.currentPage === 2 && !s.isLoading(); }, GRILLE, { timeout: 180000 });
        await C.attendreGrille(p, GRILLE, 180000);
        suivante = Date.now() - t0;
        const e2 = (await C.lireGrille(p, GRILLE, CHAMPS)).lignes.map(deGrille), b2 = base.slice(50, 100);
        const d2 = e2.findIndex((l, i) => l !== b2[i]);
        ok(`${c.nom} : page 2 = lignes 51 à ${50 + b2.length} de la base`, e2.length === b2.length && d2 < 0, d2 >= 0 ? `ligne ${d2 + 51} : écran ${e2[d2]} / base ${b2[d2]}` : '');
      }
      /* 3. Imprimer (PDF) */
      suivi.vider();
      t0 = Date.now();
      await vues.cliquer(p, ECRAN + ' #imprimer');
      const rp = await suivi.attendre(/\/api\/v1\/articles\/abc\/print\?/, 240000);
      const pdf = Date.now() - t0;
      const texte = rp ? C.textePdf(C.contenu(rp)) : '';
      const jetons = C.compact(texte);
      const absents = base.map((l) => l.split('|')[0]).filter((cip) => cip && !jetons.includes(cip.trim().slice(0, C.LARGEUR_CIP_PDF)));
      ok(`${c.nom} : PDF reçu, chaque CIP de la base y figure`, rp && texte.length > 0 && absents.length === 0, absents.length + ' absent(s) : ' + absents.slice(0, 5).join(', '));
      for (const pg of p.context().pages().filter((x) => x !== p)) { await pg.close(); }
      /* 4. Exporter CSV */
      suivi.vider();
      t0 = Date.now();
      await C.ouvrirMenuBouton(p, ECRAN + ' #btnExporter');
      await vues.cliquer(p, 'menuitem[itemId=exporterCsv]');
      const rc = await suivi.attendre(/\/api\/v1\/articles\/abc\/csv\?/, 240000);
      const csv = Date.now() - t0;
      const lc = rc ? lireCsv(C.contenu(rc)).slice(1).filter((l) => l.length > 16) : [];
      const ec = lc.map((l) => [l[0], l[3], nombre(l[12]), nombre(l[13]), nombre(l[14]), nombre(l[15]), nombre(l[16])].join('|'));
      const dc = ec.findIndex((l, i) => l !== base[i]);
      ok(`${c.nom} : CSV = ancienne procédure, ligne par ligne (${ec.length} lignes)`, ec.length === base.length && dc < 0, dc >= 0 ? `ligne ${dc + 1} : CSV ${ec[dc]} / base ${base[dc]}` : ec.length + ' / ' + base.length);
      for (const pg of p.context().pages().filter((x) => x !== p)) { await pg.close(); }
      /* coherence sur toutes les lignes */
      const parts = base.reduce((s, l) => s + Number(l.split('|')[5]), 0);
      const classes = base.map((l) => l.split('|')[1]).join('');
      const dernierCumul = base.length ? Number(base[base.length - 1].split('|')[6]) : 100;
      ok(`${c.nom} : parts sommées = 100 % (±${(base.length * 0.005 + 0.01).toFixed(2)}), classes dans l'ordre A, B, C${c.type !== 'MARGE' ? ', cumul final 100 %' : ''}`,
        base.length === 0 || (Math.abs(parts - 100) <= base.length * 0.005 + 0.01 && /^A*B*C*$/.test(classes) && (c.type === 'MARGE' || Math.abs(dernierCumul - 100) < 0.011)),
        `parts ${parts.toFixed(2)}, cumul final ${dernierCumul}`);
      ok(`${c.nom} : délais (affichage < ${c.max} ms, page suivante < 1 000 ms, PDF < 10 000 ms, CSV < 6 000 ms)`,
        premiere < c.max && suivante < 1000 && pdf < 10000 && csv < 6000, `affichage ${premiere} ms, page 2 ${suivante} ms, PDF ${pdf} ms, CSV ${csv} ms`);
      if (c.grossiste) { await C.choisirFiltre(p, ECRAN, 'grossiste', c.nomGrossiste, false); }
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
