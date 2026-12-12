/* GELS DU 11/12, POINT 4 : RAFALE DE FRAPPES DANS « MONTANT RECU » (analyse du 12/12, § 3.2 et § 5 defaut 6).
 *
 * Constat (caisse2 de capitale, 17:32:59) : une quarantaine de caracteres arrivent en moins d'une seconde dans
 * « montant recu » (34 ms par touche, cadence d'une douchette). Chaque touche relance trois fois le calcul (change,
 * input, keyup : montantRecuChangeListener, montantRecuChangeCore, montantRecuHandler) et une mise en page ; 43 touches
 * attendent 1 a 1,35 s. A 14:33, l'alerte « monnaie anormalement elevee » s'ouvre au milieu de la rafale et 17 touches
 * tombent sur son bouton « Annuler ».
 * Attendu : les frappes rapprochees sont regroupees (un calcul a la fin de la rafale), la monnaie est juste, aucune touche
 * perdue ; la frappe ordinaire garde son retour touche par touche.
 *
 * Vrai chemin (clavier) : vente au comptant d'un produit (prix entre 1 000 et 4 000), net calcule, puis :
 *  A. rafale de 40 chiffres a 34 ms : aucune fenetre ouverte, curseur reste dans le champ, les 40 chiffres y sont,
 *     montant refuse (code-barres probable : champ en erreur, TERMINER LA VENTE desactive), calcul fait au plus
 *     PLAFOND_CALCULS fois ;
 *  B. montant juste tape a la meme cadence (5000) : monnaie = 5000 - net, TERMINER LA VENTE actif, calcul au plus
 *     PLAFOND_CALCULS fois ;
 *  C. frappe ordinaire (200 ms par touche, 4 5 0 0) : apres chaque touche, monnaie affichee = max(0, saisie - net) ;
 *  D. 5000 tape en rafale puis Entree aussitot (douchette) : la vente est cloturee avec 5000 recus et la bonne monnaie ;
 *  E. alerte annulee, champ efface puis meme montant recolle en moins de 60 ms : l alerte est reposee (retour de Codex).
 * Rapprochement : monnaie de l'ecran = 5000 - net = reglement en base (montant verse, montant). Bilan : vente close, un
 * reglement, un mouvement de caisse, stock du produit = avant - 1 ; jeu d'essai retire.
 *
 * Lancement seul, par exemple :
 *   BASE=http://localhost:15090/prestige E2E_DOMAINE=domain8 [E2E_SOURCES=<webapp de la branche>]
 *   node src/test/e2e/gels-vente/test-montant-recu-rafale-1212.js
 */
const G = require('./commun-gels');
G.verrouiller('montant recu en rafale');
const { A, L, vues } = G;
const { ok, q } = A;

const PLAFOND_CALCULS = Number(process.env.PLAFOND_CALCULS || 3);
const MONTANT = '#contenu #montantRecu';
const METHODES = ['montantRecuChangeListener', 'montantRecuChangeCore', 'montantRecuHandler'];
const nb = (r, m) => (r.appels[m] ? r.appels[m].n : 0);

const etat = (p) => p.evaluate(() => {
  const v = testextjs.app.getController('VenteCtr'), f = v.getMontantRecu(), b = v.getVnobtnCloture();
  const boite = Ext.ComponentQuery.query('messagebox').filter((x) => x.isVisible())[0];
  return { brut: f.getRawValue(), invalide: !!(f.getActiveError && f.getActiveError()), /* sans isValid(), qui revalide et efface la marque */ monnaie: Number(String(v.getMonnaie().getValue()).replace(/[^\d-]/g, '')) || 0,
    cloture: b ? !b.isDisabled() : null, boite: boite ? (boite.msg ? boite.msg.getEl().dom.textContent : 'fenetre') : '',
    curseur: document.activeElement === f.inputEl.dom, net: (v.getNetAmountToPay() || {}).montantNet };
});
async function viderMontant(p) {
  await p.click(await G.selecteur(p, 'doventemanager ' + MONTANT));
  await p.keyboard.press('Control+A');
  await p.keyboard.press('Delete');
  await p.waitForTimeout(700);
}

(async () => {
  let sess = null;
  try {
    A.ouvrirCaisse();
    const P = A.produit(90, 50, " AND f.int_PRICE BETWEEN 1000 AND 4000 AND f.int_CIP REGEXP '^[0-9]{7}$'"
      + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
      + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1 AND COALESCE(f.is_scheduled, 0) = 0');
    const cip = L.cip(P);
    const stockAvant = A.stock(P);
    ok('Precondition : produit a CIP unique, prix entre 1 000 et 4 000', !!cip, cip);

    sess = await G.connecter();
    const { p } = sess;
    await L.nouvelleVente(p);
    await L.taperArticle(p, cip);
    const venteId = await L.venteCourante(p); L.noterVente(venteId);
    await p.waitForFunction(() => { const d = testextjs.app.getController('VenteCtr').getNetAmountToPay(); return d && d.montantNet > 0; }, null, { timeout: 20000 });
    const net = (await etat(p)).net;
    ok('Precondition : net a payer calcule (entre 1 000 et 4 000)', net >= 1000 && net <= 4000, net);
    await G.instrumenter(p, METHODES);

    /* A. rafale de 40 chiffres */
    await viderMontant(p);
    const rafale = '3617453201174521698400123456789012345678';
    await G.zero(p);
    await p.keyboard.type(rafale, { delay: 34 });
    await p.waitForTimeout(1500);
    const rA = await G.releve(p), eA = await etat(p);
    console.log('   A. ' + JSON.stringify(eA) + ' ' + JSON.stringify(rA));
    ok('A. rafale : aucune fenetre ouverte, curseur toujours dans « montant recu »', eA.boite === '' && eA.curseur, JSON.stringify(eA));
    ok('A. rafale : aucune touche perdue (40 chiffres dans le champ)', eA.brut.replace(/\D/g, '') === rafale, eA.brut);
    ok('A. rafale : montant refuse (champ en erreur, TERMINER LA VENTE desactive)', eA.invalide && eA.cloture === false, JSON.stringify(eA));
    ok('A. rafale : calcul fait au plus ' + PLAFOND_CALCULS + ' fois', nb(rA, 'montantRecuChangeListener') <= PLAFOND_CALCULS, JSON.stringify(rA.appels));
    if (eA.boite) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(500); }

    /* B. montant juste a la cadence d'une douchette */
    await viderMontant(p);
    await G.zero(p);
    await p.keyboard.type('5000', { delay: 34 });
    await p.waitForTimeout(1200);
    const rB = await G.releve(p), eB = await etat(p);
    console.log('   B. ' + JSON.stringify(eB) + ' ' + JSON.stringify(rB));
    ok('B. 5000 en rafale : monnaie = 5000 - net, TERMINER LA VENTE actif, aucune fenetre', eB.monnaie === 5000 - net && eB.cloture === true && eB.boite === '' && eB.brut === '5000',
      JSON.stringify(eB));
    ok('B. 5000 en rafale : calcul fait au plus ' + PLAFOND_CALCULS + ' fois', nb(rB, 'montantRecuChangeListener') <= PLAFOND_CALCULS, JSON.stringify(rB.appels));

    /* C. frappe ordinaire : retour touche par touche */
    await viderMontant(p);
    const vus = [];
    let saisie = '';
    for (const k of '4500') {
      saisie += k;
      await p.keyboard.press(k);
      await p.waitForTimeout(200);
      const e = await etat(p);
      vus.push(saisie + '->' + e.monnaie + (e.cloture ? '' : ' (bloque)'));
      ok('C. frappe ordinaire, ' + saisie + ' : monnaie = ' + Math.max(0, Number(saisie) - net), e.monnaie === Math.max(0, Number(saisie) - net) && e.brut === saisie, JSON.stringify(e));
    }
    console.log('   C. ' + vus.join(' ; '));

    /* E. (retour de Codex) alerte annulee, puis champ efface et meme montant recolle aussitot (moins de 60 ms) :
       comme avant, la saisie vide leve le blocage et l'alerte est reposee ; le champ ne reste pas bloque en silence */
    await viderMontant(p);
    for (const k of '20000') { await p.keyboard.press(k); await p.waitForTimeout(150); }
    await p.waitForTimeout(800);
    const eE0 = await etat(p);
    ok('E. Precondition : 20000 tape a la main ouvre une alerte (monnaie elevee ou 5 chiffres)', eE0.boite !== '', JSON.stringify(eE0));
    if (eE0.boite) {
      await vues.repondre(p, 'no'); await p.waitForTimeout(800);
      const eE1 = await etat(p);
      /* comme sur l'integration a893fafff : TERMINER LA VENTE desactive (la marque d'erreur n'y reste pas non plus) */
      ok('E. Annuler : champ bloque (TERMINER LA VENTE desactive, fenetre fermee)', eE1.cloture === false && eE1.boite === '', JSON.stringify(eE1));
      await p.click(await G.selecteur(p, 'doventemanager ' + MONTANT));
      await p.keyboard.press('Control+A');
      await p.keyboard.press('Backspace');
      await p.keyboard.insertText('20000'); /* colle, dans la foulee de l'effacement */
      await p.waitForTimeout(1200);
      const eE2 = await etat(p);
      console.log('   E. ' + JSON.stringify(eE2));
      ok('E. efface puis recolle aussitot : l alerte est reposee comme avant (le champ vide a leve le blocage)', eE2.boite !== '', JSON.stringify(eE2));
      for (let i = 0; i < 3 && (await etat(p)).boite; i++) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
    }

    /* D. 5000 en rafale puis Entree aussitot : cloture */
    await viderMontant(p);
    const rep = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 60000 });
    rep.catch(() => {});
    await p.keyboard.type('5000', { delay: 34 });
    await p.keyboard.press('Enter');
    const monnaieAvant = (await etat(p).catch(() => ({}))).monnaie;
    const x = await rep;
    await p.waitForTimeout(1500);
    for (let i = 0; i < 4 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
    console.log('   D. cloture http ' + x.status() + ', monnaie a l\'ecran avant reponse ' + monnaieAvant);
    const statut = q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`);
    const regl = q(`SELECT CONCAT(COUNT(*), '|', IFNULL(MAX(montant), ''), '|', IFNULL(MAX(montant_verse), '')) FROM vente_reglement WHERE vente_id = '${venteId}'`).split('|');
    const mvt = q(`SELECT COUNT(*) FROM mvttransaction WHERE pkey = '${venteId}'`);
    console.log('   base : statut ' + statut + ', reglement ' + regl.join('|') + ', mouvements ' + mvt);
    ok('D. 5000 en rafale puis Entree : vente cloturee', x.status() === 200 && statut === 'is_Closed', statut);
    ok('D. Rapprochement : monnaie de l\'ecran = 5000 - net = reglement en base (montant verse 5000, montant = net)',
      monnaieAvant === 5000 - net && regl[0] === '1' && Number(regl[1]) === net && Number(regl[2]) === 5000, JSON.stringify({ monnaieAvant, net, regl }));
    ok('Bilan : un reglement, un mouvement de caisse, stock = avant - 1', regl[0] === '1' && mvt === '1' && A.stock(P) === stockAvant - 1,
      JSON.stringify({ regl, mvt, avant: stockAvant, apres: A.stock(P) }));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Deroule sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    G.leverVerrous();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
