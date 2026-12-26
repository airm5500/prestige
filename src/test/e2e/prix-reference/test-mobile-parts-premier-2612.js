/* RETOURS DU MOBILE DU 25/12/2026 (points 1, 3 et 5) SUR LES ROUTES DU PRIX DE REFERENCE.
 *
 * La vente est montee par le vrai chemin de la caisse (client a deux assurances, A = RO a 80 %, B = RC1 a 20 %, deux
 * produits, quantites 2 et 1) ; les routes sont appelees comme le fait l'application mobile.
 *  1. /parts : refuse (400) avec le motif exact de /premier quand une AUTRE assurance passe deja en premier, sans rien
 *     ecrire ; toujours accepte pour la meme assurance, ou sans marque.
 *  3. /premier rend « parts » : = « avant » de /parts juste apres = net du serveur = parts en base et a l'ecran.
 *  5. net non calculable (compte de tiers payant absent de la demande) : « msgNet », sans detail technique ; rien si
 *     aucun tiers payant n'est envoye.
 * Rien n'est cloture ; tout est retire a la fin.
 * Lancement seul : node src/test/e2e/prix-reference/test-mobile-parts-premier-2612.js
 */
const C = require('./commun');
const L = require('../ligne-comptant/commun');
const { ok, q, A } = C;
const net = (s) => { const r = {}; ((s.data || {}).tierspayants || []).forEach((t) => { r[t.compteTp] = t.tpnet; }); return r; };

(async () => {
  ['KEY_PRIX_REF_CAISSE', 'KEY_LIGNE_COMPTANT_VO', 'KEY_PRIX_REF_BASE_PAR_TP', 'KEY_PRISE_EN_CHARGE_TOTALE'].forEach((k) => A.parametre(k, '1'));
  const TA = A.tiersPayant('MP-A', '1'), TB = A.tiersPayant('MP-B', '1');
  const P1 = C.produitSansReference(12), P2 = C.produitSansReference(13), CIP1 = C.cip(P1), CIP2 = C.cip(P2);
  A.ouvrirCaisse();
  const sess = await C.connecterEtOuvrirVente(), { p, api } = sess;
  try {
    const cl = await A.clientAssure(api, 'MOBP', [{ tp: TA, taux: 80 }, { tp: TB, taux: 20 }]);
    const cA = cl.clientId + '-L0', cB = cl.clientId + '-L1';
    await C.passerEnAssurance(p); await C.choisirClient(p, C.MARQUE + ' MOBP'); await C.saisirBon(p, 1, C.MARQUE + '-BON-MPA');
    await C.taperArticle(p, CIP1); await C.taperArticle(p, CIP2);
    const v = await C.venteCourante(p); C.noterVente(v);
    await C.saisirQuantite(p, CIP1, 2);
    await C.ajouterTiersPayant(p, TB); await C.saisirBon(p, 2, C.MARQUE + '-BON-MPB');
    const d1 = (await C.ligne(p, CIP1)).detailId, d2 = (await C.ligne(p, CIP2)).detailId;
    const appel = (methode, detail, action, tp, tps) => p.evaluate(async ([m, u, t, liste]) => {
      const c = testextjs.app.getController('VenteCtr');
      const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tiersPayantId: t, remiseId: c.getVnoremise().getValue(), tierspayants: liste || c.buildAssuranceData() }) });
      return { http: r.status, corps: await r.json().catch(() => ({})) };
    }, [methode, '../api/v1/prix-reference/vente/' + v + '/ligne/' + detail + '/' + action, tp, tps || null]);
    const apercu = (d, tp, tps) => appel('POST', d, 'parts', tp, tps), premier = (d, tp, tps) => appel('PUT', d, 'premier', tp, tps);
    const part = (liste, tp) => ((liste || []).filter((x) => x.tiersPayantId === tp)[0] || {}).part;
    /* tout ce que ces routes pourraient toucher : lignes, marques, parts, saisies, fiche, journal, mouvements */
    const base = () => q("SELECT GROUP_CONCAT(CONCAT_WS('/', d.lg_FAMILLE_ID, d.int_QUANTITY, d.int_PRICE, IFNULL(d.tp_premier_id, '-')) ORDER BY d.lg_FAMILLE_ID SEPARATOR ';') FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = '" + v + "'")
      + ' ' + q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', lg_COMPTE_CLIENT_TIERS_PAYANT_ID, int_PERCENT, int_PRICE) ORDER BY lg_COMPTE_CLIENT_TIERS_PAYANT_ID SEPARATOR ';'), '-') FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + v + "'")
      + ' ' + C.saisiesGardees(P1.id) + ' ' + C.references(P1.id) + ' ' + C.journal(P1.id) + ' ' + q("SELECT COUNT(*) FROM mvttransaction WHERE pkey = '" + v + "'");
    const marque = (d) => q("SELECT IFNULL(tp_premier_id, '-') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_DETAIL_ID = '" + d + "'");
    const T1 = P1.pu * 2, a1 = Math.round(T1 * 0.8), a2 = Math.round(P2.pu * 0.8), r2 = P2.pu - a2;
    const stock = [A.stock(P1), A.stock(P2)];

    let av = base(); let x = await apercu(d1, TB);
    ok('Sans marque : aperçu accepté, B paierait ' + T1 + ', A 0 ; avant A ' + a1 + ', B ' + (T1 - a1), x.http === 200 && part(x.corps.parts, TB) === T1 && part(x.corps.parts, TA) === 0
      && part(x.corps.avant, TA) === a1 && part(x.corps.avant, TB) === T1 - a1 && base() === av, JSON.stringify(x));
    const annonce = JSON.stringify(x.corps.parts);

    /* 3. la marque rend les parts */
    const pose = await premier(d1, TB);
    ok('/premier : accepté, marque de B en base sur cette ligne seulement', pose.http === 200 && pose.corps.success === true && marque(d1) === cB && marque(d2) === '-', JSON.stringify(pose).slice(0, 300));
    x = await apercu(d1, TB);
    ok('/premier rend « parts » = « avant » de /parts = ce que l\'aperçu annonçait', Array.isArray(pose.corps.parts) && pose.corps.parts.length === 2 && x.http === 200
      && JSON.stringify(pose.corps.parts) === JSON.stringify(x.corps.avant) && part(pose.corps.parts, TB) === T1 && part(pose.corps.parts, TA) === 0 && annonce === JSON.stringify(x.corps.avant), JSON.stringify([pose.corps.parts, x.corps.avant, annonce]));
    /* la base est lue AVANT net/assurance, qui recalcule et enregistre : c'est bien /premier qui a ecrit */
    const enBase = {}; q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('=', lg_COMPTE_CLIENT_TIERS_PAYANT_ID, int_PRICE) SEPARATOR ';'), '') FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID = '" + v + "'")
      .split(';').forEach((c) => { const i = c.lastIndexOf('='); enBase[c.slice(0, i)] = Number(c.slice(i + 1)); });
    ok('Base : parts enregistrées de la vente = parts rendues', enBase[cA] === a2 && enBase[cB] === T1 + r2, JSON.stringify(enBase));
    const srv = await C.netServeur(sess, v), n = net(srv), np = net(pose.corps.net || {});
    ok('Net de /premier = net/assurance ; parts de la ligne 1 + ligne 2 = parts de la vente (A ' + a2 + ', B ' + (T1 + r2) + ')', JSON.stringify(n) === JSON.stringify(np)
      && n[cA] === (part(pose.corps.parts, TA) ?? 0) + a2 && n[cB] === (part(pose.corps.parts, TB) ?? T1) + r2 && !pose.corps.msgNet, JSON.stringify([n, np]));

    /* 1. une autre assurance passe deja en premier */
    av = base(); x = await apercu(d1, TA); const apres = base(); const r = await premier(d1, TA);
    ok('/parts pour A alors que B passe en premier : 400', x.http === 400 && x.corps.success === false && !x.corps.parts && !x.corps.avant, JSON.stringify(x));
    ok('Même motif que /premier, avec le nom de B', r.http === 400 && x.corps.msg === r.corps.msg && String(r.corps.msg).startsWith(TB + ' passe déjà en premier'), JSON.stringify([x.corps.msg, r.corps.msg]));
    ok('Refus : rien n\'est écrit (aperçu puis marque)', apres === av && base() === av && marque(d1) === cB, av + ' >>> ' + base());
    x = await apercu(d2, TA);
    ok('L\'autre ligne, sans marque, garde son aperçu (A ' + P2.pu + ')', x.http === 200 && part(x.corps.parts, TA) === P2.pu && part(x.corps.avant, TB) === r2, JSON.stringify(x));

    /* 5. net non calculable : un tiers payant sans son compte */
    x = await premier(d1, TB, [{ taux: 80, numBon: 'X' }]);
    ok('Net non calculé : « msgNet » présent, pas de « net », sans détail technique', x.http === 200 && x.corps.success === true && !x.corps.net && !!x.corps.msgNet && !/exception|null|java|select/i.test(x.corps.msgNet), JSON.stringify(x));
    ok('Net non calculé : la vente n\'a pas bougé', base() === av, base());
    x = await premier(d1, TB, []);
    ok('Aucun tiers payant envoyé : ni net ni msgNet, comme avant', x.http === 200 && x.corps.success === true && !x.corps.net && !x.corps.msgNet, JSON.stringify(x));
    ok('Le net redemandé ensuite est le même', JSON.stringify(net(await C.netServeur(sess, v))) === JSON.stringify(n));

    /* l'ecran de la caisse suit : B repasse a 20 %, la marque tombe, l'apercu de A redevient possible */
    /* la grille ne connait pas la marque posee par le mobile : 20 % retape a l'identique n'enverrait rien */
    await C.saisirEtEnregistrer(p, CIP1, TB, 'taux', 10);
    const s = await C.saisirEtEnregistrer(p, CIP1, TB, 'taux', 20);
    ok('Saisie à la caisse : « parts » de même forme que /premier', s.http === 200 && Array.isArray(s.parts) && Object.keys(s.parts[0]).sort().join() === Object.keys((pose.corps.parts || [{}])[0]).sort().join()
      && part(s.parts, TA) === a1 && part(s.parts, TB) === T1 - a1, JSON.stringify([s.parts, pose.corps.parts]));
    x = await apercu(d1, TA);
    ok('Marque retirée : l\'aperçu de A est de nouveau accepté', marque(d1) === '-' && x.http === 200 && part(x.corps.parts, TA) === T1, JSON.stringify(x));
    const rail = await L.rail(p), fin = (await C.netServeur(sess, v)).data;
    ok('Écran : part des assurances = serveur', rail.tp.valeur === fin.montantTp && fin.montantTp === T1 + P2.pu, JSON.stringify([rail.tp, fin.montantTp]));
    ok('Bilan : stock et mouvements intacts, vente toujours ouverte', A.stock(P1) === stock[0] && A.stock(P2) === stock[1] && q("SELECT COUNT(*) FROM mvttransaction WHERE pkey = '" + v + "'") === '0'
      && q("SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + v + "'") !== 'is_Closed');
  } catch (e) {
    ok('Parcours sans erreur', false, e.stack || e);
  } finally {
    C.noterVente(await C.venteCourante(p).catch(() => null));
    C.retirerReferences();
    await sess.b.close();
    C.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
