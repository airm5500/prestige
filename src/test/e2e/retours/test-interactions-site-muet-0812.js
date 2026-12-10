/* SUPPORT DU 08/12 (capitale et appaul) : environ 2 400 « Requete lente (> 5s) » sur
 * GET v1/monographie/interactions/vente/<vente>, toute la journee, dans les deux officines.
 *
 * Cause : a chaque ligne ajoutee, l'ecran de vente redemande les interactions ; pour un produit pas encore en cache, le
 * serveur interrogeait le site des monographies et attendait jusqu'a KEY_MONOGRAPHIE_DELAI_SEC, sans retenir l'echec.
 * Regle de l'utilisateur (08/12) : la vente ne depend jamais d'un site internet, l'application est locale. A la vente,
 * les interactions ne se calculent qu'avec les fiches deja gardees en base ; le site n'est lu que depuis la fiche
 * article (monographie ouverte par l'utilisateur).
 *
 * Jeu d'essai : deux articles A (DOLIPRANE, paracetamol) et B (classe Antivitamines K) dont la fiche « interactions » a
 * ete consultee (cache rempli par l'appel de la fiche article, site joignable), et quatre articles C1..C4 jamais
 * consultes. Puis le faux site est rendu muet (connexion acceptee, aucune reponse).
 * Parcours a la souris et au clavier, ecran de vente : C1, A, C2, B, C3 ajoutes un par un (CIP tape, Entree), puis le
 * site revient et C4 est ajoute :
 *  - chaque demande d'interactions repond en moins de 1 s, et le site n'est JAMAIS interroge par la vente, muet ou non ;
 *  - des B ajoute : bandeau « precaution d'emploi » A <-> B (fiches en base), C1..C4 « sans fiche » ;
 *  - l'ajout de ligne n'est jamais ralenti, aucune fenetre, aucune erreur JavaScript.
 * Interactions en local (decisions du 08/12) : la vente ne lit plus que la table t_interaction ; les fiches du site
 * gardees en cache ne produisent plus d'alerte et aucun article n'est « sans fiche ». A, B et C1..C4 n'ont pas de DCI :
 * aucune alerte, bandeau masque (le calcul local est couvert par test-interactions-locales-0812).
 * Bilan : la vente n'ecrit rien dans le cache (t_monographie et t_monographie_produit inchanges par la vente) ; le test
 * retire sa vente, ses parametres et le cache qu'il a cree.
 * Lancement seul : node src/test/e2e/retours/test-interactions-site-muet-0812.js
 */
const L = require('../ligne-comptant/commun');
const { A, vues, ok, q, exec } = L;
const faux = require('./faux-pharmagora');

const DELAI_S = 3;
const FILTRE = " AND f.int_PRICE BETWEEN 1000 AND 9000 AND f.int_CIP REGEXP '^[0-9]{7}$'"
  + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
  + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1 AND COALESCE(f.is_scheduled, 0) = 0'
  + ' AND NOT EXISTS (SELECT 1 FROM t_monographie_produit m WHERE m.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
  + ' AND NOT EXISTS (SELECT 1 FROM t_famille_dci fd WHERE fd.lg_FAMILLE_ID = f.lg_FAMILLE_ID)';
const PRODUITS_SITE = "('506504', '900001')";

(async () => {
  let sess = null, site = null;
  const produits = [];
  const monoAvant = q('SELECT COUNT(*) FROM t_monographie WHERE str_PRODUIT IN ' + PRODUITS_SITE);
  try {
    A.ouvrirCaisse();
    for (let i = 0; i < 6; i++) { produits.push(A.produit(80 + i, 50, FILTRE)); }
    const [pA, pB, c1, c2, c3, c4] = produits;
    const ids = "('" + produits.map((x) => x.id).join("','") + "')";
    ok('Jeu d\'essai : 6 articles différents, sans correspondance en cache ; fiches du site absentes de la base',
      new Set(produits.map((x) => x.id)).size === 6 && q('SELECT COUNT(*) FROM t_monographie_produit WHERE lg_FAMILLE_ID IN ' + ids) === '0' && monoAvant === '0', monoAvant);
    /* retour de Codex : des fiches 506504 / 900001 deja en base seraient ecrasees par le faux site ; on s'arrete avant */
    if (monoAvant !== '0') { throw new Error('fiches ' + PRODUITS_SITE + ' deja en base : test arrete sans rien ecrire'); }

    /* migration V8.3.7 (demande du 08/12) : monographies et alerte coupees en attendant une source locale */
    const coupe = q("SELECT CONCAT((SELECT COUNT(*) FROM flyway_schema_history WHERE version = '8.3.7' AND success = 1), '|',"
      + " (SELECT GROUP_CONCAT(CONCAT(str_KEY, '=', str_VALUE) ORDER BY str_KEY) FROM t_parameters WHERE str_KEY IN ('KEY_MONOGRAPHIE_ACTIF', 'KEY_INTERACTIONS_VENTE')))");
    ok('Migration V8.3.7 passée : monographies et interactions à la vente coupées (0)', coupe === '1|KEY_INTERACTIONS_VENTE=0,KEY_MONOGRAPHIE_ACTIF=0', coupe);

    site = await faux.demarrer(L.cip(pA), L.cip(pB));
    A.parametre('KEY_MONOGRAPHIE_URL', 'http://127.0.0.1:' + site.port + '/diivision/');
    A.parametre('KEY_MONOGRAPHIE_ACTIF', '1');
    A.parametre('KEY_INTERACTIONS_VENTE', '1');
    A.parametre('KEY_MONOGRAPHIE_DELAI_SEC', String(DELAI_S));

    sess = await L.connecterEtOuvrirVente();
    const p = sess.p;
    const err = []; p.on('pageerror', (e) => err.push(String(e.message)));

    /* preparation : fiche « interactions » de A et B consultee depuis la fiche article (site joignable) */
    for (const x of [pA, pB]) {
      const f = await p.evaluate(async (id) => JSON.parse(await (await fetch('../api/v1/monographie/fiche/' + id + '?rubrique=3')).text()), x.id);
      if (!f.trouve) { throw new Error('fiche non lue pour la preparation : ' + JSON.stringify(f).slice(0, 200)); }
    }
    const cacheAvant = q("SELECT CONCAT((SELECT COUNT(*) FROM t_monographie_produit WHERE lg_FAMILLE_ID IN " + ids + "), '/', (SELECT COUNT(*) FROM t_monographie))");

    const demandes = [], debut = new Map();
    p.on('request', (r) => { if (/monographie\/interactions\/vente\//.test(r.url())) { debut.set(r, Date.now()); } });
    p.on('response', async (r) => {
      if (!debut.has(r.request())) { return; }
      const d = { ms: Date.now() - debut.get(r.request()), statut: r.status() };
      demandes.push(d);
      d.corps = await r.json().catch(() => null);
    });
    const ajouter = async (pr) => {
      const n = demandes.length;
      const t0 = Date.now();
      await L.taperArticle(p, L.cip(pr));
      const ajoutMs = Date.now() - t0;
      const limite = Date.now() + (DELAI_S + 20) * 1000;
      while (demandes.length === n && Date.now() < limite) { await p.waitForTimeout(50); }
      while (demandes.length && !('corps' in demandes[demandes.length - 1]) && Date.now() < limite) { await p.waitForTimeout(20); }
      for (let k = 0; k < 3 && await vues.texteMessage(p); k++) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(300); }
      return { ajoutMs, d: demandes.length > n ? demandes[demandes.length - 1] : null };
    };
    const bandeau = () => p.evaluate(() => { const c = Ext.ComponentQuery.query('doventemanager #bandeauInteractions')[0];
      return { visible: !!(c && c.isVisible()), txt: c && c.getEl() ? c.getEl().dom.textContent : '', lignes: c && c.getEl() ? c.getEl().dom.querySelectorAll('.inter-ligne').length : 0,
        fenetres: Ext.ComponentQuery.query('messagebox{isVisible()}').length }; });

    /* 1. site muet */
    site.muet = true;
    const appels0 = site.appels;
    const muet = [];
    for (const x of [c1, pA, c2, pB, c3]) {
      muet.push(await ajouter(x));
      if (muet.length === 1) { L.noterVente(await L.venteCourante(p)); }
    }
    const ms = muet.slice(1).map((x) => (x.d ? x.d.ms : -1));
    ok('Site muet : chaque demande d\'interactions répond en moins de 1 s', ms.every((x) => x >= 0 && x < 1000), ms.join(', ') + ' ms');
    ok('Site muet : la vente n\'interroge jamais le site', site.appels === appels0, (site.appels - appels0) + ' appel(s)');
    const fin1 = muet[muet.length - 1].d && muet[muet.length - 1].d.corps;
    const nomA = q("SELECT TRIM(str_NAME) FROM t_famille WHERE lg_FAMILLE_ID = '" + pA.id + "'"), nomB = q("SELECT TRIM(str_NAME) FROM t_famille WHERE lg_FAMILLE_ID = '" + pB.id + "'");
    ok('Base locale seule : les fiches du site en cache ne donnent aucune alerte, aucun article « sans fiche »', fin1 && fin1.success && fin1.active
      && fin1.alertes.length === 0 && fin1.sansFiche.length === 0 && fin1.indisponible === false, JSON.stringify(fin1).slice(0, 400));
    let v = await bandeau();
    ok('Bandeau masqué (' + nomA + ', ' + nomB + ' sans DCI), sans fenêtre', !v.visible && v.lignes === 0 && v.fenetres === 0, JSON.stringify(v));
    /* la 1re ligne cree la vente et ne demande pas d'interactions : les lignes suivantes, qui en demandent, comptent */
    ok('L\'ajout de ligne n\'est jamais ralenti par les interactions (lignes 2 à 5, moins de ' + DELAI_S + ' s)', muet.slice(1).every((x) => x.ajoutMs < DELAI_S * 1000),
      muet.map((x) => x.ajoutMs).join(', '));

    /* 2. le site revient : la vente ne l'interroge toujours pas */
    site.muet = false;
    const appels1 = site.appels;
    const c4r = await ajouter(c4);
    ok('Site joignable : la vente ne l\'interroge pas non plus, réponse en moins de 1 s', site.appels === appels1 && c4r.d && c4r.d.ms < 1000
      && c4r.d.corps.alertes.length === 0 && c4r.d.corps.sansFiche.length === 0, JSON.stringify({ appels: site.appels - appels1, d: c4r.d }).slice(0, 400));

    const grille = await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0].getStore().getTotalCount());
    ok('Écran : 6 lignes dans la grille', grille === 6, grille);
    const cacheApres = q("SELECT CONCAT((SELECT COUNT(*) FROM t_monographie_produit WHERE lg_FAMILLE_ID IN " + ids + "), '/', (SELECT COUNT(*) FROM t_monographie))");
    ok('Bilan : la vente n\'écrit rien dans le cache des monographies', cacheApres === cacheAvant, cacheAvant + ' -> ' + cacheApres);
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    if (site) { await site.fermer().catch(() => {}); }
    if (produits.length) { exec("DELETE FROM t_monographie_produit WHERE lg_FAMILLE_ID IN ('" + produits.map((x) => x.id).join("','") + "')"); }
    if (monoAvant === '0') { exec('DELETE FROM t_monographie WHERE str_PRODUIT IN ' + PRODUITS_SITE); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
