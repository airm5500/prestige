/* 22/12, BASE PROPRE A CHAQUE ORGANISME ACTIVE PAR DEFAUT : TAUX IMPRIMES SUR LE TICKET.
 *
 * « P[base] * T[taux%] : part » doit se verifier a la lecture. Le ticket plafonnait le total des taux a 100 % : avec des bases
 * differentes, une assurance a 30 % imprimait « 20 % » a cote d'une part calculee a 30 %.
 * Parcours reel : vente assurance A 70 % / B 20 %, deux lignes (qte 1 et 2), references saisies dans la grille, cloture, apercu :
 *   ligne 1 : A moitie du prix a 80 %, B 40 % du prix a 30 % (total 110 %, rien n'est borne) -> 80 et 30 ;
 *   ligne 2 : A 80 % du prix a 90 %, B 90 % du prix a 60 % -> B prend le reste (28 % du prix) : taux de sa part sur sa base.
 * Rapprochement : parts du ticket = base = regle ; base x taux imprime = part. Tout est retire a la fin.
 * Lancement seul : node src/test/e2e/prix-reference/test-ticket-taux-bases-propres-2212.js
 */
const C = require('./commun');
const L = require('../ligne-comptant/commun');
const { ok, A } = C;
const CLE = 'KEY_PRIX_REF_BASE_PAR_TP';

(async () => {
  A.parametre('KEY_PRIX_REF_CAISSE', '1');
  A.parametre('KEY_LIGNE_COMPTANT_VO', '1');
  A.parametre(CLE, '1');
  const TA = A.tiersPayant('B7A', '1'), TB = A.tiersPayant('B7B', '1');
  const P1 = C.produitSansReference(8), P2 = C.produitSansReference(9);
  const CIP1 = C.cip(P1), CIP2 = C.cip(P2);
  const a1 = Math.round(P1.pu * 0.5), b1 = Math.round(P1.pu * 0.4), a2 = Math.round(P2.pu * 0.8), b2 = Math.round(P2.pu * 0.9);
  A.ouvrirCaisse();
  const sess = await C.connecterEtOuvrirVente();
  const { p, api } = sess;
  let venteId = null;
  try {
    await A.clientAssure(api, 'REF7', [{ tp: TA, taux: 70 }, { tp: TB, taux: 20 }]);
    await C.passerEnAssurance(p);
    await C.choisirClient(p, C.MARQUE + ' REF7');
    await C.saisirBon(p, 1, C.MARQUE + '-BON-R7');
    await C.taperArticle(p, CIP1);
    await C.taperArticle(p, CIP2);
    venteId = await C.venteCourante(p);
    C.noterVente(venteId);
    await C.saisirQuantite(p, CIP2, 2);
    await C.ajouterTiersPayant(p, TB);
    await C.saisirBon(p, 2, C.MARQUE + '-BON-R7B');
    let acceptees = 0;
    for (const s of [[CIP1, TA, 'valeur', a1], [CIP1, TA, 'taux', 80], [CIP1, TB, 'valeur', b1], [CIP1, TB, 'taux', 30],
      [CIP2, TA, 'valeur', a2], [CIP2, TA, 'taux', 90], [CIP2, TB, 'valeur', b2], [CIP2, TB, 'taux', 60]]) {
      const r = await C.saisirEtEnregistrer(p, s[0], s[1], s[2], s[3]); if (r.http === 200 && r.success === true) { acceptees++; } }
    ok('Huit saisies de référence acceptées', acceptees === 8, acceptees + '/8');
    const l1A = Math.round(a1 * 0.8), l1B = Math.round(b1 * 0.3), l2A = Math.round(a2 * 2 * 0.9), l2B = Math.min(Math.round(b2 * 2 * 0.6), P2.pu * 2 - l2A);
    ok('Jeu d\'essai : la ligne 2 est bien bornée pour B', l2B < Math.round(b2 * 2 * 0.6) && l2B > 0, l2B);
    await C.netServeur(sess, venteId);
    const clot = await L.terminerVente(p, false);
    ok('TERMINER LA VENTE : succès', clot.http === 200 && clot.success === true, JSON.stringify(clot).slice(0, 300));
    const tp = {}; A.lignesTp(venteId).split(' ; ').forEach((x) => { const c = x.split('/'); tp[c[0]] = Number(c[2]); });
    ok('Base : parts de A et de B = règle (à 1 F d\'arrondi près)', Math.abs(tp[TA] - l1A - l2A) <= 1 && Math.abs(tp[TB] - l1B - l2B) <= 1, A.lignesTp(venteId) + ' attendu ' + (l1A + l2A) + ' / ' + (l1B + l2B));
    const apercu = await C.apercuTicket(p, venteId);
    const t = C.lireTicket(apercu.tickets[0]);
    const cr = (i, nom) => (t.articles[i] && t.articles[i].credits.find((c) => c.nom === nom)) || { taux: null, part: null, pref: null };
    const vus = t.articles.map((a) => a.credits.map((c) => c.texte).join(' / ')).join(' ; ');
    ok('Ticket : parts par ligne = règle ; leur somme par organisme = base', [[0, TA, l1A], [0, TB, l1B], [1, TA, l2A], [1, TB, l2B]].every(([i, n, v]) => Math.abs(cr(i, n).part - v) <= 1)
      && cr(0, TA).part + cr(1, TA).part === tp[TA] && cr(0, TB).part + cr(1, TB).part === tp[TB], vus);
    ok('Ticket, ligne 1 : taux appliqués 80 et 30, même si leur total dépasse 100', cr(0, TA).taux === 80 && cr(0, TB).taux === 30, vus);
    ok('Ticket, ligne 2 : A 90 ; B = le taux que sa part représente sur sa base (' + Math.round(l2B * 100 / (b2 * 2)) + ')', cr(1, TA).taux === 90 && cr(1, TB).taux === Math.round(l2B * 100 / (b2 * 2)), vus);
    ok('Ticket : P.REF × quantité × taux imprimé = part imprimée, à un demi-point près', [[0, TA, 1], [0, TB, 1], [1, TA, 2], [1, TB, 2]].every(([i, n, k]) => {
      const c = cr(i, n); return c.pref > 0 && Math.abs(c.pref * k * c.taux / 100 - c.part) <= Math.max(1.5, c.pref * k * 0.0051); }), vus);
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack + ' ' + sess.erreurs.join(' | '));
  } finally {
    C.noterVente(await C.venteCourante(p).catch(() => null));
    C.retirerReferences();
    await sess.b.close();
    C.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
