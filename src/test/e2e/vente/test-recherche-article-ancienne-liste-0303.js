/* RECHERCHE D'ARTICLE : LA LISTE NE MONTRE PLUS LES RESULTATS DE LA RECHERCHE PRECEDENTE (retour du 03/12).
 *
 * Geste : dans l'ecran de vente, on tape le nom d'un premier article (la liste s'ouvre sur lui), puis on efface et on
 * tape le nom d'un second. Retour : pendant la nouvelle recherche, la liste montrait encore le premier article.
 * Joue dans les trois modes de VENTE_EFFET_CHARGEMENT, reponse de la recherche ralentie de 1,5 s pour voir l'attente.
 * Controles : pendant la seconde recherche, aucune ligne visible du premier article ; a la reponse, la liste montre
 * le second article (libelle = base) ; aucun voile hors « actuel ».
 *   BASE=http://localhost:10090/prestige node src/test/e2e/vente/test-recherche-article-ancienne-liste-0303.js
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = A;
const vues = L.vues;
const MODES = (process.env.MODES || 'actuel,simple,mieux').split(',');

/* lignes de la liste reellement visibles (ni masquees, ni sous un voile) */
const visibles = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.x-boundlist-item, .x-boundlist .x-grid-row'))
  .filter((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden')
  .filter((e) => !Array.from(document.querySelectorAll('.x-mask')).some((m) => m.offsetParent !== null && getComputedStyle(m).visibility !== 'hidden'
    && m.parentNode && m.parentNode.contains(e)))
  .map((e) => e.textContent.trim().slice(0, 80)));

(async () => {
  let sess = null;
  try {
    const P = [L.produitSimple(96), L.produitSimple(97)];
    const noms = P.map((x) => q(`SELECT str_NAME FROM t_famille WHERE lg_FAMILLE_ID = '${x.id}'`));
    const cles = noms.map((n) => n.slice(0, 12));
    ok('Précondition : deux articles aux libellés distincts', !!noms[0] && !!noms[1] && cles[0] !== cles[1]
      && !noms[1].startsWith(cles[0]) && !noms[0].startsWith(cles[1]), JSON.stringify(noms));
    for (const mode of MODES) {
      A.parametre('VENTE_EFFET_CHARGEMENT', mode);
      sess = await L.connecterEtOuvrirVente();
      const p = sess.p;
      /* recherche ralentie de 1,5 s (toute la liste des articles de la vente) */
      await p.route(/produit|famille|search/i, async (r) => {
        if (r.request().method() === 'GET' && !/findone/.test(r.request().url())) { await new Promise((ok2) => setTimeout(ok2, 1500)); }
        await r.continue();
      });
      await vues.cliquer(p, L.CHAMP_PRODUIT);
      await p.keyboard.type(cles[0], { delay: 30 });
      await p.waitForFunction((c) => Array.from(document.querySelectorAll('.x-boundlist-item, .x-boundlist .x-grid-row'))
        .some((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden' && e.textContent.indexOf(c) >= 0), cles[0], { timeout: 30000 });
      const premiere = await visibles(p);
      /* seconde recherche : on efface et on tape le second nom ; on observe la liste pendant l'attente */
      await p.keyboard.press('Control+A');
      await p.keyboard.type(cles[1], { delay: 30 });
      const vus = [];
      const t0 = Date.now();
      let videAffiche = 0;
      const texteVide = () => p.evaluate(() => Array.from(document.querySelectorAll('.x-boundlist'))
        .some((e) => e.offsetParent !== null && /Pas de donn/i.test(e.textContent)));
      while (Date.now() - t0 < 1200) { vus.push(...(await visibles(p))); if (await texteVide()) { videAffiche++; } await p.waitForTimeout(60); }
      const anciens = vus.filter((t) => t.indexOf(cles[0]) >= 0);
      await p.waitForFunction((c) => Array.from(document.querySelectorAll('.x-boundlist-item, .x-boundlist .x-grid-row'))
        .some((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden' && e.textContent.indexOf(c) >= 0), cles[1], { timeout: 30000 }).catch(() => {});
      const finale = await visibles(p);
      ok(`[${mode}] première recherche : la liste montre le premier article`, premiere.some((t) => t.indexOf(cles[0]) >= 0), JSON.stringify(premiere.slice(0, 3)));
      /* « actuel » garde le chemin d'origine (l'ancienne liste reste affichee pendant la pause de frappe) : constat note */
      if (mode === 'actuel') {
        console.log(`NOTE  [actuel] anciens résultats vus pendant l'attente : ${anciens.length} (chemin d'origine)`);
      } else {
        ok(`[${mode}] seconde recherche : aucun résultat de la recherche précédente visible pendant l'attente`, anciens.length === 0, JSON.stringify(anciens.slice(0, 3)));
      }
      ok(`[${mode}] seconde recherche : « Pas de données trouvées » jamais affiché pendant l'attente`, videAffiche === 0, 'relevés : ' + videAffiche);
      ok(`[${mode}] seconde recherche : la liste montre le second article (libellé = base)`, finale.some((t) => t.indexOf(cles[1]) >= 0), JSON.stringify(finale.slice(0, 3)));
      /* fleche bas dans la liste ouverte : la liste n'est pas videe */
      const avantFleche = (await visibles(p)).length;
      await p.keyboard.press('ArrowDown');
      await p.waitForTimeout(300);
      const apresFleche = (await visibles(p)).length;
      ok(`[${mode}] flèche bas : la liste garde ses lignes`, avantFleche > 0 && apresFleche === avantFleche, avantFleche + ' -> ' + apresFleche);
      await p.keyboard.press('Escape');

      /* recherche sans resultat : « Pas de donnees trouvees » reste affiche a la reponse */
      await vues.cliquer(p, L.CHAMP_PRODUIT);
      await p.keyboard.press('Control+A');
      await p.keyboard.type('ZQXWZQXW', { delay: 30 });
      const aucun = await p.waitForFunction(() => Array.from(document.querySelectorAll('.x-boundlist'))
        .some((e) => e.offsetParent !== null && /Pas de donn/i.test(e.textContent)), null, { timeout: 15000 }).then(() => true).catch(() => false);
      ok(`[${mode}] recherche sans résultat : « Pas de données trouvées » affiché à la réponse`, aucun, String(aucun));
      await p.keyboard.press('Escape');

      /* Entree pendant la pause de frappe : le premier article, seul dans la liste, ne doit pas etre pris a la place
       * du texte tape */
      await vues.cliquer(p, L.CHAMP_PRODUIT);
      await p.keyboard.press('Control+A');
      await p.keyboard.type(noms[0], { delay: 20 });
      await p.waitForFunction((c) => Array.from(document.querySelectorAll('.x-boundlist-item, .x-boundlist .x-grid-row'))
        .filter((e) => e.offsetParent !== null && getComputedStyle(e).visibility !== 'hidden').length === 1
        && Array.from(document.querySelectorAll('.x-boundlist-item, .x-boundlist .x-grid-row')).some((e) => e.offsetParent !== null && e.textContent.indexOf(c) >= 0),
      cles[0], { timeout: 30000 }).catch(() => {});
      await p.keyboard.press('Control+A');
      await p.keyboard.type(cles[1], { delay: 15 });
      await p.keyboard.press('Enter');
      await p.waitForTimeout(3500);
      for (let i = 0; i < 3 && await vues.texteMessage(p).catch(() => null); i++) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(400); }
      const idV = await L.venteCourante(p).catch(() => null);
      if (idV) { L.noterVente(idV); }
      const prisAncien = idV ? Number(q(`SELECT COUNT(*) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${idV}' AND lg_FAMILLE_ID = '${P[0].id}'`)) : 0;
      if (mode === 'actuel') {
        console.log(`NOTE  [actuel] Entrée pendant la pause : ancien produit pris ${prisAncien} fois (chemin d'origine)`);
      } else {
        ok(`[${mode}] Entrée pendant la pause de frappe : l'ancien produit n'est pas ajouté à la vente`, prisAncien === 0, "lignes de l'ancien produit : " + prisAncien);
      }
      await p.keyboard.press('Escape');
      ok(`[${mode}] aucune erreur JavaScript`, sess.erreurs.length === 0, sess.erreurs.join(' | '));
      await sess.b.close().catch(() => {});
      sess = null;
    }
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
