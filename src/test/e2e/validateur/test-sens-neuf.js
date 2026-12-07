/* VALIDATEUR : test de sens-neuf.js sans base. Des scripts temoins remplacent invariants-base.js.
 * Retour Codex du 07/12 (3e passage) : un sous-processus qui sort en erreur apres un PASS donnait une assertion verte.
 * Retour Codex du 07/12 (4e passage) : un seul PASS et le code 0 donnaient vert alors que deux types etaient attendus ;
 * le parent ne verifiait ni les regles attendues ni le bilan final.
 *  - PASS puis code 1 (controle interrompu) : echec ;
 *  - aucune regle et code 0 : echec ;
 *  - PASS et FAIL, code 1 : le FAIL est transmis ;
 *  - un seul PASS, code 0, sans bilan (temoin Codex) : echec ;
 *  - sortie complete mais sans la regle de sens d'un type attendu : echec ;
 *  - bilan qui ne compte pas les regles affichees : echec ;
 *  - ventes demandees mais aucune regle « Ventes closes » : echec ;
 *  - sortie complete, code 0 : toutes les assertions vertes.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { verifierSens } = require('./sens-neuf');

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'sens-neuf-'));
const temoin = (nom, lignes, code) => {
  const f = path.join(dossier, nom + '.js');
  fs.writeFileSync(f, lignes.map((l) => 'console.log(' + JSON.stringify(l) + ');').join('\n') + '\nprocess.exit(' + code + ');\n');
  return f;
};
const jouer = (script, types, options) => { const vu = []; verifierSens((n, c, d) => vu.push({ n, c: !!c, d }), '2026-12-07', ['A'], types || ['02'], script, options); return vu; };
/* libelles reels d'invariants-base.js ; « present » = types en base (detail de la premiere regle), par defaut ceux joues */
const VENTES = ['Ventes closes (1) : une et une seule transaction de caisse chacune', 'Ventes closes : montant de la transaction de caisse = prix de la vente',
  'Ventes closes : prix de la vente = somme de ses lignes', 'Ventes closes : chaque ligne vendue a son mouvement de stock (vente) de la meme quantite',
  'Ventes closes : somme des reglements = montant paye de la transaction de caisse'];
/* comme le producteur : la ligne des types joues reprend le detail de la periode, la chaine compte autant de
   mouvements que ce detail, chaque regle de sens le compte de son type */
const regles = (types, ventes, present) => ['PASS  La periode contient des mouvements de stock a juger  [' + (present || types).map((t) => t + '=1').join(' ') + ']',
  'PASS  Tous les sens joues par le test sont en base (' + types.join(', ') + ')  [' + (present || types).map((t) => t + '=1').join(' ') + ']']
  .concat(types.map((t) => 'PASS  Sens destockage type ' + t + ' : fin = debut - |quantite| sur 1 mouvement(s)  [1 conformes]'))
  .concat(['PASS  Chaine : le stock de debut de chaque mouvement = le stock de fin du mouvement precedent du meme produit (' + (present || types).length + ' mouvements)  [aucune rupture]'])
  .concat(ventes ? VENTES.slice(0, ventes === true ? 5 : ventes).map((v) => 'PASS  ' + v) : [])
  .concat(['PASS  Aucun stock negatif parmi les produits mouvementes']);
const avecBilan = (ls) => ls.concat(['', ls.length + '/' + ls.length + ' OK']);

try {
  const a = jouer(temoin('pass-code1', ['PASS  Regle une  [ok]'], 1));
  ok('PASS puis code 1 : un echec est transmis', a.some((x) => !x.c), JSON.stringify(a));
  const b = jouer(temoin('muet', [], 0));
  ok('Aucune regle, code 0 : un echec est transmis', b.length > 0 && b.every((x) => !x.c), JSON.stringify(b));
  const c = jouer(temoin('pass-fail', ['PASS  Regle une', 'FAIL  Regle deux  [ecart]'], 1));
  ok('PASS et FAIL, code 1 : le FAIL est transmis', c.some((x) => /Regle deux/.test(x.n) && !x.c), JSON.stringify(c));
  const d = jouer(temoin('un-pass', ['PASS  Une seule regle'], 0), ['02', '12']);
  ok('Un seul PASS, code 0, deux types attendus (temoin Codex) : un echec est transmis', d.some((x) => !x.c), JSON.stringify(d));
  const e = jouer(temoin('sans-type', avecBilan(regles(['02'])), 0), ['02', '12']);
  ok('Sortie complete sans la regle de sens du type 12 attendu : un echec est transmis', e.some((x) => !x.c && /12/.test(x.n + x.d)), JSON.stringify(e.filter((x) => !x.c)));
  const f = jouer(temoin('bilan-faux', regles(['02']).concat(['', '9/9 OK']), 0));
  ok('Bilan qui ne compte pas les regles affichees : un echec est transmis', f.some((x) => !x.c), JSON.stringify(f.filter((x) => !x.c)));
  const g = jouer(temoin('sans-ventes', avecBilan(regles(['02'])), 0), ['02'], { ventes: true });
  ok('Ventes demandees sans regle « Ventes closes » : un echec est transmis', g.some((x) => !x.c && /ventes/i.test(x.n + x.d)), JSON.stringify(g.filter((x) => !x.c)));
  /* temoins Codex du 07/12 (5e passage) */
  const i = jouer(temoin('ventes-partielles', avecBilan(regles(['02'], 1)), 0), ['02'], { ventes: true });
  ok('Ventes demandees, une seule des cinq regles de vente : un echec est transmis', i.some((x) => !x.c && /ventes/i.test(x.n + x.d)), JSON.stringify(i.filter((x) => !x.c)));
  const j = jouer(temoin('type-present-sans-regle', avecBilan(regles(['12'], true, ['01', '12'])), 0), ['12'], { ventes: true });
  ok('Type 01 en base, non attendu et sans sa regle de sens : un echec est transmis', j.some((x) => !x.c && /01/.test(x.n + x.d)), JSON.stringify(j.filter((x) => !x.c)));
  const k2 = regles(['02'], true);
  const kk = jouer(temoin('bilan-echec-sans-fail', k2.concat(['', k2.length + '/' + k2.length + ' ECHEC']), 0), ['02'], { ventes: true });
  ok('Bilan « ECHEC » sans aucun FAIL, code 0 : un echec est transmis', kk.some((x) => !x.c), JSON.stringify(kk.filter((x) => !x.c)));
  /* temoins Codex du 07/12 (6e passage) */
  const sansDetail = avecBilan(regles(['12'], true)).map((l) => l.replace(/\s+\[[^\]]*\]$/, ''));
  const l1 = jouer(temoin('detail-absent', sansDetail, 0), ['12'], { ventes: true });
  ok('Periode annoncee sans le detail des types en base : un echec est transmis', l1.some((x) => !x.c && /detail/i.test(x.n + x.d)), JSON.stringify(l1.filter((x) => !x.c)));
  const illisible = avecBilan(regles(['12'], true)).map((l) => l.replace(/\[[^\]]*\]$/, '[??]'));
  const l2 = jouer(temoin('detail-illisible', illisible, 0), ['12'], { ventes: true });
  ok('Detail des types illisible : un echec est transmis', l2.some((x) => !x.c && /detail/i.test(x.n + x.d)), JSON.stringify(l2.filter((x) => !x.c)));
  const rg = regles(['12'], true);
  const avant = rg.slice(0, -1).concat(['', rg.length + '/' + rg.length + ' OK', rg[rg.length - 1]]);
  const l3 = jouer(temoin('bilan-avant-derniere-regle', avant, 0), ['12'], { ventes: true });
  ok('Bilan place avant la derniere regle : un echec est transmis', l3.some((x) => !x.c && /bilan/i.test(x.n)), JSON.stringify(l3.filter((x) => !x.c)));
  const l4 = jouer(temoin('bilan-puis-texte', avecBilan(rg).concat(['verdict ???']), 0), ['12'], { ventes: true });
  ok('Bilan suivi d\'un texte illisible : un echec est transmis', l4.some((x) => !x.c && /bilan/i.test(x.n)), JSON.stringify(l4.filter((x) => !x.c)));
  /* temoins Codex du 07/12 (7e passage) */
  const avecDetail = (d) => avecBilan(regles(['12'], true)).map((l) => l.replace(/\[12=1\]$/, '[' + d + ']'));
  const n1 = jouer(temoin('detail-duplique', avecDetail('12=1 12=1'), 0), ['12'], { ventes: true });
  ok('Detail des types avec un type en double : un echec est transmis', n1.some((x) => !x.c && /detail/i.test(x.n + x.d)), JSON.stringify(n1.filter((x) => !x.c)));
  const n2 = jouer(temoin('detail-compte-nul', avecDetail('01=0 12=1'), 0), ['12'], { ventes: true });
  ok('Detail des types avec un compte nul : un echec est transmis', n2.some((x) => !x.c && /detail/i.test(x.n + x.d)), JSON.stringify(n2.filter((x) => !x.c)));
  const rp = regles(['12'], true);
  const deux = avecBilan(['PASS  La periode contient des mouvements de stock a juger  [12=1]'].concat(rp.map((l, i) => (i === 0 ? l.replace(/\[12=1\]$/, '[01:1 12:1]') : l))));
  const n3 = jouer(temoin('deux-lignes-periode', deux, 0), ['12'], { ventes: true });
  ok('Deux lignes de periode (la seconde mal formee) : un echec est transmis', n3.some((x) => !x.c && /periode|detail/i.test(x.n + x.d)), JSON.stringify(n3.filter((x) => !x.c)));
  /* temoins Codex du 07/12 (8e passage) : inventaires contradictoires dans une meme sortie */
  const rc = avecBilan(regles(['12'], true, ['01', '12'])).map((l) => l.replace('a juger  [01=1 12=1]', 'a juger  [01=1]'));
  const c1 = jouer(temoin('inventaires-differents', rc, 0), ['12'], { ventes: true });
  ok('Periode [01=1] mais types joues [01=1 12=1] : un echec est transmis', c1.some((x) => !x.c && /inventaire|detail/i.test(x.n + x.d)), JSON.stringify(c1.filter((x) => !x.c)));
  const rn = avecBilan(regles(['12'], true)).map((l) => l.replace('a juger  [12=1]', 'a juger  [12=9]'));
  const c2 = jouer(temoin('compte-chaine-different', rn, 0), ['12'], { ventes: true });
  ok('Periode [12=9] mais regle de sens « sur 1 mouvement(s) » et chaine sur 3 : un echec est transmis', c2.some((x) => !x.c && /inventaire|compte/i.test(x.n + x.d)), JSON.stringify(c2.filter((x) => !x.c)));
  /* temoin Codex du 07/12 (9e passage) : comptes a un format inattendu */
  const rf = avecBilan(regles(['12'], true)).map((l) => l.replace('sur 1 mouvement(s)', 'pour 9 mouvement(s)').replace(/\((\d+) mouvements\)/, '(9 mouvements controles)'));
  const c3 = jouer(temoin('comptes-format-inattendu', rf, 0), ['12'], { ventes: true });
  ok('Comptes de sens et de chaine a un format inattendu : un echec est transmis', c3.some((x) => !x.c && /inventaire|compte|format/i.test(x.n + x.d)), JSON.stringify(c3.filter((x) => !x.c)));
  /* temoins Codex du 07/12 (10e passage) : texte ajoute apres un compte de sens, seconde ligne de chaine */
  const rt = avecBilan(regles(['12'], true)).map((l) => l.replace('sur 1 mouvement(s)', 'sur 1 mouvement(s) et 9 autres non controles'));
  const c4 = jouer(temoin('texte-apres-compte', rt, 0), ['12'], { ventes: true });
  ok('Texte ajoute apres le compte de sens : un echec est transmis', c4.some((x) => !x.c && /inventaire|compte|format/i.test(x.n + x.d)), JSON.stringify(c4.filter((x) => !x.c)));
  const r2 = regles(['12'], true);
  const iChaine = r2.findIndex((l) => /Chaine :/.test(l));
  const deuxChaines = avecBilan(r2.slice(0, iChaine + 1).concat([r2[iChaine].replace('(1 mouvements)', '(7 mouvements)')], r2.slice(iChaine + 1)));
  const c5 = jouer(temoin('deux-lignes-chaine', deuxChaines, 0), ['12'], { ventes: true });
  ok('Seconde ligne de chaine a un autre compte : un echec est transmis', c5.some((x) => !x.c && /chaine|inventaire/i.test(x.n + x.d)), JSON.stringify(c5.filter((x) => !x.c)));
  /* temoins Codex du 07/12 (11e passage) : formats synthetiques encore acceptes, chacun seul */
  const base11 = () => avecBilan(regles(['02', '12'], true));
  const formats = [
    ['sens au nom inconnu et au signe contraire', (ls) => ls.map((l) => l.replace('Sens destockage type 12 : fin = debut -', 'Sens inconnu type 12 : fin = debut +'))],
    ['signe contraire au nom', (ls) => ls.map((l) => l.replace('Sens destockage type 12 : fin = debut -', 'Sens destockage type 12 : fin = debut +'))],
    ['type de hausse sous le nom destockage', (ls) => ls.map((l) => l.replace('Sens destockage type 12', 'Sens destockage type 01')).map((l) => l.replace(/12=1/g, '01=1')), ['02', '01']],
    ['texte entre deux paires de crochets', (ls) => ls.map((l) => (/type 12 :/.test(l) ? l + '  [1 conformes] texte [x]' : l))],
    ['regle de sens repetee', (ls) => { const i = ls.findIndex((l) => /type 12 :/.test(l)); return ls.slice(0, i + 1).concat([ls[i]], ls.slice(i + 1)); }],
    ['libelle de chaine change', (ls) => ls.map((l) => l.replace(/Chaine : .* \((\d+) mouvements\)/, 'Chaine : controle omis ($1 mouvements)'))],
    ['compte de chaine masque', (ls) => ls.map((l) => l.replace(/\((\d+) mouvements\) {2}\[aucune rupture\]$/, '(9 mouvements)  [texte] ($1 mouvements)  [aucune rupture]'))],
    /* temoins Codex du 07/12 (12e passage) : detail contraire au verdict, compte non canonique */
    ['PASS de sens au detail « en ecart »', (ls) => ls.map((l) => l.replace('type 12 : fin = debut - |quantite| sur 1 mouvement(s)  [1 conformes]', 'type 12 : fin = debut - |quantite| sur 1 mouvement(s)  [99 en ecart]'))],
    ['compte de chaine a zero en tete', (ls) => ls.map((l) => l.replace(/\((\d+) mouvements\)/, '(00$1 mouvements)'))],
    ['PASS de chaine au detail « rupture »', (ls) => ls.map((l) => l.replace('[aucune rupture]', '[3 rupture(s) ; exemples x]'))]
  ];
  formats.forEach(([nom, alterer, types], i) => {
    const ls = alterer(base11());
    const n = ls.filter((l) => /^(PASS|FAIL)/.test(l)).length;
    const v = jouer(temoin('format-' + i, ls.filter((l) => !/^\d+\/\d+ /.test(l)).concat([n + '/' + n + ' OK']), 0), types || ['02', '12'], { ventes: true });
    ok('Format synthetique « ' + nom + ' », bilan coherent : un echec est transmis', v.some((x) => !x.c), JSON.stringify(v.filter((x) => !x.c)));
  });
  const h = jouer(temoin('complet', avecBilan(regles(['02', '12'], true)), 0), ['02', '12'], { ventes: true });
  ok('Sortie complete, code 0 : toutes les assertions vertes, une par regle', h.length === regles(['02', '12'], true).length && h.every((x) => x.c), JSON.stringify(h.filter((x) => !x.c)));
} finally {
  fs.rmSync(dossier, { recursive: true, force: true });
}
const ko = res.filter((x) => !x).length;
console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
process.exit(ko ? 1 : 0);
