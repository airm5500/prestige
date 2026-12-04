/* PLAN DU 03/12, POINT 14 : « DUPLICATA » sur toute reimpression d'un ticket, jamais sur la premiere edition.
 *
 * Tickets concernes : vente au comptant, avoir, depot, reglement de differe, reglement de facture. Meme principe que le
 * ticket monnaie : chaque impression reelle est tracee (table ticket_edition), la premiere est l'original, les
 * suivantes des duplicatas ; les deux exemplaires sortis a la cloture forment une seule edition ; l'apercu montre ce
 * que l'impression montrerait, sans rien tracer. Un document anterieur a la mise en service (aucune trace) a deja ete
 * imprime a sa cloture : sa reimpression porte « DUPLICATA ».
 *
 * Le poste d'essai a une imprimante de tickets reelle par defaut : aucune impression n'est lancee, le contenu est lu par
 * l'apercu (meme code que l'impression). Controles :
 *  A. documents anterieurs (lecture seule) : une vente au comptant, un avoir, un reglement de differe -> l'apercu de la
 *     reimpression porte « DUPLICATA » (titre du ticket, ligne du recu) ;
 *  B. vente au comptant neuve, jamais imprimee -> l'apercu ne porte pas « DUPLICATA » (premiere edition), deux fois de
 *     suite ; l'apercu n'ecrit aucune trace ;
 *  C. rapprochement : la reimpression de « Ventes terminees » (apercu de la reedition) et l'apercu du ticket donnent le
 *     meme titre ;
 *  D. avec E2E_IMPRESSION_REELLE=1 (imprimante sans papier par defaut) : cloture imprimee -> une trace ORIGINAL ;
 *     apercu suivant -> « DUPLICATA » ; reimpression -> une trace DUPLICATA ; ni plus ni moins.
 * Bilan : ventes, mouvements et traces des documents anterieurs inchanges ; la vente neuve est retiree a la fin.
 * Lancement seul : node src/test/e2e/caisse/test-duplicata-0312.js
 */
const C = require('../audits/commun');
const { ok, q } = C;

const REELLE = process.env.E2E_IMPRESSION_REELLE === '1';
const TABLE = () => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ticket_edition'") === '1';
const traces = (id) => (TABLE() ? q(`SELECT IFNULL(GROUP_CONCAT(type ORDER BY created_at SEPARATOR ','), '') FROM ticket_edition WHERE document_id = '${id}'`) : '');
const toutesTraces = () => (TABLE() ? q('SELECT COUNT(*) FROM ticket_edition') : '0');

/* documents anterieurs (identifiants et dates seulement, aucune colonne nominative) */
const ancienneVente = (avoir) => q('SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p JOIN mvttransaction m ON m.pkey = p.lg_PREENREGISTREMENT_ID'
  + " WHERE p.lg_TYPE_VENTE_ID = '1' AND p.str_STATUT = 'is_Closed' AND IFNULL(p.b_IS_CANCEL, 0) = 0 AND p.int_PRICE > 0"
  + ` AND IFNULL(p.b_IS_AVOIR, 0) = ${avoir ? 1 : 0} AND p.lg_VENTE_LIEE_ID IS NULL AND p.dt_UPDATED < NOW() - INTERVAL 2 DAY`
  + ' ORDER BY p.dt_UPDATED DESC LIMIT 1');
const ancienDiffere = () => q("SELECT d.lg_DOSSIER_REGLEMENT_ID FROM t_dossier_reglement d JOIN mvttransaction m ON m.pkey = d.lg_DOSSIER_REGLEMENT_ID"
  + " WHERE d.lg_FACTURE_ID IS NULL AND d.dt_CREATED < NOW() - INTERVAL 2 DAY ORDER BY d.dt_CREATED DESC LIMIT 1");

const texte = (docs) => (docs || []).map((d) => (d.blocs || []).map((b) => (b.elements || []).map((e) => [e.a, e.b, e.c, e.d].filter(Boolean).join(' ')).join(' | ')).join(' || ')).join(' ### ');
const titre = (docs) => { const d = (docs || [])[0]; const b = d && (d.blocs || []).find((x) => x.id === 'TITRE'); return b ? b.elements.map((e) => e.a).filter(Boolean).join(' / ') : ''; };

(async () => {
  C.ouvrirCaisse();
  const sess = await C.connecter();
  const { p, api, b } = sess;
  const imprime = [];
  try {
    if (!REELLE) {
      /* rien ne part a l'imprimante du poste : les demandes d'impression de l'ecran sont comptees et repondues */
      await p.route(/\/api\/v1\/(vente\/ticket\/(vno|depot)(\/[^/?]+)?|reglement\/ticket\/[^/?]+)(\?.*)?$/, (route) => {
        if (['POST', 'PUT'].includes(route.request().method())) { imprime.push(route.request().url()); return route.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); }
        return route.continue();
      });
    }
    const apercuVno = async (id) => (await api('GET', '../api/v1/vente/ticket/vno/' + id + '/apercu')).tickets;
    const apercuReedition = async (id) => (await api('GET', '../api/v1/vente/ticket/reedition/' + id + '/apercu')).tickets;
    const apercuDiffere = async (id) => (await api('GET', '../api/v1/reglement/ticket/' + id + '/apercu')).tickets;

    /* A. documents anterieurs : deja imprimes a leur cloture */
    const totalAvant = toutesTraces();
    const v0 = ancienneVente(false);
    const av0 = ancienneVente(true);
    const d0 = ancienDiffere();
    ok('Précondition : une vente au comptant antérieure existe', !!v0, [v0, av0, d0].join(' / '));
    for (const [nom, id, lire] of [['Vente au comptant', v0, apercuVno], ['Avoir', av0, apercuVno], ['Reçu de règlement de différé', d0, apercuDiffere]]) {
      if (!id) { console.log('INFO  A. ' + nom + ' : aucun document antérieur dans cette base, contrôle non joué.'); continue; }
      const t = await lire(id);
      ok('A. ' + nom + ' antérieure : la réimpression porte « DUPLICATA »', /DUPLICATA/.test(texte(t)), titre(t) || texte(t).slice(0, 200));
      ok('A. ' + nom + ' : une seule mention', (texte(t).match(/DUPLICATA/g) || []).length === 1, (texte(t).match(/DUPLICATA/g) || []).length);
    }
    const rv = await apercuReedition(v0);
    ok('C. Rapprochement : réédition de « Ventes terminées » et aperçu du ticket, même titre (vente antérieure)', titre(rv) === titre(await apercuVno(v0)) && /DUPLICATA/.test(titre(rv)), titre(rv));
    ok('A. L\'aperçu des documents antérieurs n\'écrit aucune trace', toutesTraces() === totalAvant, totalAvant + ' → ' + toutesTraces());

    /* B. vente neuve, jamais imprimee : premiere edition */
    const P1 = C.produit(0, 20);
    const P2 = C.produit(1, 20);
    const V = C.venteComptant(api);
    const id = await V.ajouter(P1, 2);
    await V.ajouter(P2, 3, id);
    const clo = await V.cloturer(id);
    ok('B. Vente au comptant neuve clôturée (2 lignes, quantités 2 et 3)', clo.success === true, JSON.stringify(clo).slice(0, 200));
    for (let k = 1; k <= 2; k++) {
      const t = await apercuVno(id);
      ok('B. Aperçu n°' + k + ' de la vente neuve jamais imprimée : pas de « DUPLICATA » (première édition)', t && t.length > 0 && !/DUPLICATA/.test(texte(t)), titre(t));
    }
    ok('B. L\'aperçu n\'écrit aucune trace pour la vente neuve', traces(id) === '', traces(id));
    const r1 = await apercuReedition(id);
    ok('C. Rapprochement : réédition et aperçu de la vente neuve, même titre, sans « DUPLICATA »', titre(r1) === titre(await apercuVno(id)) && !/DUPLICATA/.test(titre(r1)), titre(r1));

    /* D. impression reelle (imprimante sans papier seulement) */
    if (REELLE) {
      const clotureImp = await api('POST', '../api/v1/vente/ticket/vno', { venteId: id });
      ok('D. Impression de clôture (deux exemplaires) : une seule trace, ORIGINAL', clotureImp.success === true && traces(id) === 'ORIGINAL', traces(id));
      ok('D. Aperçu après la première impression : « DUPLICATA »', /DUPLICATA/.test(titre(await apercuVno(id))), titre(await apercuVno(id)));
      const re = await api('POST', '../api/v1/vente/ticket/vno/' + id + '?reedition=true');
      ok('D. Réimpression : une trace DUPLICATA de plus, ni plus ni moins', re.success === true && traces(id) === 'ORIGINAL,DUPLICATA', traces(id));
    } else {
      console.log('INFO  D. non joué : imprimante de tickets réelle par défaut (E2E_IMPRESSION_REELLE=1 avec une imprimante sans papier).');
    }
    ok('Bilan : aucune trace d\'édition en dehors de la vente neuve', q(`SELECT COUNT(*) FROM ticket_edition WHERE document_id <> '${id}'`) === totalAvant || !TABLE(), totalAvant);
    ok('Aucune impression envoyée au poste pendant le test', REELLE || imprime.length === 0, imprime.join(' '));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
    C.etat.ventes.forEach((v) => { if (TABLE()) { C.exec(`DELETE FROM ticket_edition WHERE document_id = '${v}'`); } });
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    try { if (TABLE()) { C.etat.ventes.forEach((v) => C.exec(`DELETE FROM ticket_edition WHERE document_id = '${v}'`)); } } catch (e) { /* rien */ }
    C.nettoyer();
    await b.close();
    C.bilan();
  }
})();
