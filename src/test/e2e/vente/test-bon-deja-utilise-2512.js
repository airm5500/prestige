/* NUMERO DE BON DEJA UTILISE, par l'ecran de vente (25/12) : la caissiere doit lire la vraie raison du refus (le numero
 * et l'organisme), et non « La validation a échouée ».
 * Parcours : vente assurance close avec un bon ; seconde vente du meme client avec le meme bon : refus lu a l'ecran ;
 * bilan : rien n'est clos, ni stock, ni encours, ni caisse ne bougent ; bon corrige sur place : la vente passe, une fois.
 * Lancement seul : node src/test/e2e/vente/test-bon-deja-utilise-2512.js
 */
const L = require('../ligne-comptant/commun');
const { ok, q, A, vues } = L;
const BON = L.MARQUE + '-BON-DEUX-FOIS';
(async () => {
  A.ouvrirCaisse();
  let s = null;
  try {
    s = await L.connecterEtOuvrirVente();
    const { p, api } = s;
    const T1 = A.tiersPayant('BDU1', '1'), P = [L.produitSimple(3), L.produitSimple(4)];
    await A.clientAssure(api, 'BDU', [{ tp: T1, taux: 70 }]);
    const nom = q("SELECT str_FULLNAME FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = '" + T1 + "'");
    const preparer = async (produits, bon) => {
      await L.passerEnAssurance(p); await L.choisirClient(p, L.MARQUE + ' BDU'); await L.saisirBon(p, 1, bon);
      for (const x of produits) { await L.taperArticle(p, L.cip(x)); }
      const id = await L.venteCourante(p); L.noterVente(id); return id;
    };
    const v1 = await preparer([P[0]], BON);
    const c1 = await L.terminerVente(p, false);
    ok('Première vente close avec le bon', c1.success === true && L.vente(v1).statut === 'is_Closed', JSON.stringify(c1).slice(0, 200));
    const etat = (id) => JSON.stringify([P.map((x) => A.stock(x)), A.encoursTp(T1), L.mouvements(id), L.recettes(id), L.reglements(id), L.vente(id).statut]);
    await L.nouvelleVente(p);
    const v2 = await preparer(P, BON), avant = etat(v2);
    const c2 = await L.terminerVente(p, false);
    const lu = ((await vues.texteMessage(p)) + ' ' + (c2.bandeau || '')).replace(/\s+/g, ' ');
    ok('Même bon : refus, et l\'écran donne le numéro et l\'organisme', c2.success === false && lu.includes(BON) && lu.includes(nom) && !/validation a échou/i.test(lu + c2.msg), lu.slice(0, 300) + ' / ' + (c2.msg || '').replace(/<[^>]+>/g, ''));
    const s0 = P.map((x) => A.stock(x));
    ok('Bilan du refus : vente non close, stock, encours et caisse inchangés', etat(v2) === avant && s0.every((x) => x > 0), avant + ' -> ' + etat(v2));
    if (await vues.texteMessage(p)) { await vues.repondre(p, 'ok'); }
    await p.waitForTimeout(800);
    await L.saisirBon(p, 1, BON + '-B');
    const c3 = await L.terminerVente(p, false);
    ok('Bon corrigé sur place : la vente passe, une seule fois, avec le bon corrigé', c3.success === true && L.vente(v2).statut === 'is_Closed'
      && q("SELECT GROUP_CONCAT(str_REF_BON) FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + v2 + "'") === BON + '-B' && L.mouvements(v2).split(' ; ').length === 1, JSON.stringify(c3).slice(0, 200) + ' ' + L.mouvements(v2));
    ok('Bilan : la vente corrigée sort une boîte de chaque article', P.every((x, i) => A.stock(x) === s0[i] - 1), s0.join('/') + ' -> ' + P.map((x) => A.stock(x)).join('/'));
    ok('Aucune erreur JavaScript', s.erreurs.length === 0, s.erreurs.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); }
  finally { if (s) { L.noterVente(await L.venteCourante(s.p).catch(() => null)); await s.b.close().catch(() => {}); } A.nettoyer(); process.exit(A.bilan() ? 1 : 0); }
})();
