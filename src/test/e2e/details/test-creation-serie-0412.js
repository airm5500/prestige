/* GESTION DES DETAILS, LOT 2 (04/12/2026) : CREATION DES FICHES DETAIL EN SERIE (API DE L'ONGLET « CRÉATEUR MASSIF »).
 *
 * Decisions de l'utilisateur (04/12) : prix d'achat detail = partie entiere, aucun arrondi ; prix propose aux 5 F
 * superieurs ; prix saisi non multiple de 5 : alerte sans blocage ; tout ou rien, en disant ce qui a bloque ; droit
 * P_DETAIL_CREER_SERIE (Administrateur et Super administrateur a l'installation) ; contenance 2 a 5 000, seuil 0 a
 * 100 000, prix 1 a 10 000 000, panier de 200 lignes au plus ; creation depuis l'emplacement 1.
 * L'onglet arrive au lot 3 : ce test passe par l'API que l'onglet appellera (POST createur/controle, createur/creer,
 * GET createur/lot/{cle}).
 *
 *  1. droits : sans session 401 ; sans le droit 403 sur les trois routes et autorisation = false (le droit est retire
 *     au profil le temps de l'etape, puis remis a l'identique) ; panier vide ou de 201 lignes refuse ;
 *  2. controle d'un panier varie (12 lignes : prix propose, prix saisi non multiple de 5, contenances 2, 10 et 5 000,
 *     doublon, contenance 1, prix 0, seuil -1, prix boite change, boite inconnue, produit deja detail, detail deja
 *     existant) : etat de chaque ligne et prix recalcules ici independamment ; rien n'est ecrit ;
 *  3. creation du meme panier : refusee, la ligne bloquante nommee, les lignes pretes « Non créée : ... ligne 5 » ;
 *     rien d'ecrit hors historique ; historique relu (GET lot) = reponse ;
 *  4. creation d'un panier propre de 6 lignes (contenances, prix saisis, seuils varies) : rapprochement ligne par ligne
 *     reponse = historique relu = fiche en base = liste des produits detailles ; bilan : par detail exactement une
 *     fiche, un code grossiste, un stock a 0 sur l'emplacement 1, un type de stock, une trace ; boite marquee avec sa
 *     contenance, rien d'autre ne bouge ; aucun mouvement (hmvtproduit, t_mouvement, snapshot, deconditionnement) ;
 *  5. idempotence : la meme cle rejouee rend le meme lot, aucune fiche de plus ; un autre utilisateur qui presente la
 *     cle ne relit pas le lot et ne le rejoue pas (defaut n° 3, Codex 06/12) ;
 *  6. concurrence : deux lots de cles differentes sur les memes boites, lances ensemble : un seul cree, l'autre refuse
 *     (detail existant) ; deux appels simultanes de meme cle : un seul lot, memes fiches ;
 *  7. delais : controle de 50 lignes sous 3 s, creation de 50 lignes sous 30 s.
 *  8. panne au milieu d'un lot (2e fiche refusee par la base) : tout est annule ; 07/12 (Codex) : un journal hors
 *     transaction (MyISAM) prouve que la 1re fiche a bien ete ecrite avant l'erreur et que la 3e n'a jamais ete tentee
 *     (un code qui fabriquait l'echec sans ecrire, ou dans un autre ordre, passait) ;
 * 07/12 (Codex) : stocks des boites compares en valeur aux etapes 4 et 8 (stocks rendus tous differents a l'etape 4 ;
 * un stock de boite modifie en place passait le bilan, qui comptait les lignes) et remis a l'identique au nettoyage.
 * Nettoyage : fiches creees par le test (relevees par boite et par date), leurs codes, stocks, traces, historique des
 * prix ; boites remises a l'identique ; lots de cle ZZE2E.
 * Lancement seul : node src/test/e2e/details/test-creation-serie-0412.js
 */
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;
const ENV = require('../outils/poste');

const MARQUE = 'ZZE2E-SERIE-' + Date.now();
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const ROLE_ADMIN = '52141734344386747478';
const liste = (ids) => "('" + ids.join("','") + "')";
const n = (s) => (s === '' || s === 'NULL' ? null : Number(s));

/* boites sans detail, actives, CIP a 7 chiffres unique, « CIP + D » libre, nom court, prix d'achat < prix de vente */
const BOITES = q("SELECT GROUP_CONCAT(x.id ORDER BY x.cip SEPARATOR ',') FROM (SELECT f.lg_FAMILLE_ID id, f.int_CIP cip FROM t_famille f"
  + " WHERE f.str_STATUT = 'enable' AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.bool_DECONDITIONNE_EXIST, 0) = 0"
  + " AND f.int_CIP REGEXP '^[0-9]{7}$' AND f.int_PAF > 0 AND f.int_PRICE > f.int_PAF AND f.int_PRICE < 200000 AND CHAR_LENGTH(f.str_NAME) <= 50"
  + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille x WHERE x.int_CIP = CONCAT(f.int_CIP, 'D'))"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille_grossiste g WHERE g.str_CODE_ARTICLE = CONCAT(f.int_CIP, 'D'))"
  + " AND NOT EXISTS (SELECT 1 FROM t_famille d WHERE d.lg_FAMILLE_PARENT_ID = f.lg_FAMILLE_ID AND d.bool_DECONDITIONNE = 1)"
  + " ORDER BY f.int_CIP LIMIT 70) x").split(',').filter(Boolean);
const DETAIL_EXISTANT = q("SELECT CONCAT_WS('|', d.lg_FAMILLE_ID, p.lg_FAMILLE_ID) FROM t_famille d JOIN t_famille p ON p.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID"
  + " WHERE d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable' AND p.str_STATUT = 'enable' AND p.bool_DECONDITIONNE_EXIST = 1 ORDER BY d.int_CIP LIMIT 1").split('|');

const boite = (id) => {
  const r = q("SELECT CONCAT_WS('|', int_CIP, str_NAME, int_PAF, int_PRICE) FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'").split('|');
  return { id, cip: r[0], nom: r[1], paf: Number(r[2]), prix: Number(r[3]) };
};
/* regles du cahier, calculees ici sans le code serveur */
const pafDetail = (paf, c) => Math.floor(paf / c);
const propose = (prix, c) => { const qn = prix / c; return Math.ceil(qn / 5 - 1e-12) * 5; };
const theorique = (prix, c) => (Math.round(prix * 10000 / c) / 10000).toFixed(4);

/* tout ce qu'une creation peut ecrire pour un ensemble de boites (et leurs details) */
const RESTE_BOITE = "CONCAT_WS('|', str_NAME, int_CIP, int_PRICE, int_PRICE_TIPS, int_PAF, int_PAT, lg_GROSSISTE_ID, IFNULL(int_NUMBERDETAIL, 'NULL'),"
  + " IFNULL(bool_DECONDITIONNE_EXIST, 'NULL'), IFNULL(int_SEUILDETAIL, 'NULL'), str_STATUT, lg_ZONE_GEO_ID)";
const resteBoites = (ids) => q('SELECT GROUP_CONCAT(' + RESTE_BOITE + " ORDER BY lg_FAMILLE_ID SEPARATOR '#') FROM t_famille WHERE lg_FAMILLE_ID IN " + liste(ids));
const detailsDe = (ids) => q("SELECT IFNULL(GROUP_CONCAT(lg_FAMILLE_ID ORDER BY lg_FAMILLE_ID), '') FROM t_famille WHERE bool_DECONDITIONNE = 1 AND lg_FAMILLE_PARENT_ID IN " + liste(ids)
  + " AND dt_CREATED >= '" + DEBUT + "'").split(',').filter(Boolean);
const traces = (ids) => {
  const d = detailsDe(ids), tous = ids.concat(d);
  return {
    details: d.length,
    grossiste: n(q('SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN ' + liste(tous))),
    stock: n(q('SELECT COUNT(*) FROM t_famille_stock WHERE lg_FAMILLE_ID IN ' + liste(tous))),
    typeStock: n(q('SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN ' + liste(tous))),
    journal: n(q("SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= '" + DEBUT + "' AND str_TYPE_LOG IN " + liste(tous))),
    notification: n(q("SELECT COUNT(*) FROM notification WHERE created_at >= '" + DEBUT + "' AND entity_ref IN " + liste(tous))),
    mouvements: n(q('SELECT (SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN ' + liste(tous) + ') + (SELECT COUNT(*) FROM t_mouvement WHERE lg_FAMILLE_ID IN ' + liste(tous)
      + ') + (SELECT COUNT(*) FROM t_mouvement_snapshot WHERE lg_FAMILLE_ID IN ' + liste(tous) + ') + (SELECT COUNT(*) FROM t_deconditionnement WHERE lg_FAMILLE_ID IN ' + liste(tous) + ')'))
  };
};
/* 07/12 (Codex, 2e passage) : stocks des boites compares en valeur (un stock de boite modifie en place passait : le
   bilan comptait les lignes), et remis a l'identique au nettoyage */
const COL_STOCK = ['lg_FAMILLE_STOCK_ID', 'lg_FAMILLE_ID', 'lg_EMPLACEMENT_ID', 'int_NUMBER', 'int_NUMBER_AVAILABLE', 'int_UG', 'str_STATUT'];
const stocksBoites = (ids) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', " + COL_STOCK.map((c) => "IFNULL(" + c + ", 'NULL')").join(', ')
  + ") ORDER BY lg_FAMILLE_STOCK_ID SEPARATOR '#'), '') FROM t_famille_stock WHERE lg_FAMILLE_ID IN " + liste(ids))
  + ' ## ' + q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', lg_TYPE_STOCK_FAMILLE_ID, IFNULL(int_NUMBER, 'NULL'), IFNULL(str_STATUT, 'NULL')) ORDER BY lg_TYPE_STOCK_FAMILLE_ID SEPARATOR '#'), '')"
  + ' FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN ' + liste(ids));
function remettreStocks(sauve) {
  for (const l of sauve.split(' ## ')[0].split('#').filter(Boolean)) {
    const v = l.split('|');
    if (!/^(NULL|-?[0-9]+)$/.test(v[3]) || !/^(NULL|-?[0-9]+)$/.test(v[4]) || !/^(NULL|-?[0-9]+)$/.test(v[5])) { continue; }
    exec('UPDATE t_famille_stock SET int_NUMBER = ' + v[3] + ', int_NUMBER_AVAILABLE = ' + v[4] + ', int_UG = ' + v[5] + " WHERE lg_FAMILLE_STOCK_ID = '" + v[0] + "'"
      + ' AND (int_NUMBER <=> ' + v[3] + ' AND int_NUMBER_AVAILABLE <=> ' + v[4] + ' AND int_UG <=> ' + v[5] + ') = 0;');
  }
}
/* journal hors transaction (MyISAM : survit a l'annulation) des fiches reellement inserees, pour l'etape 8 */
/* 07/12 : un verrou sur t_famille (autre session) faisait attendre la creation du declencheur jusqu'a l'arret du test,
   sans nettoyage ; l'attente est bornee a 30 s, l'erreur arrive et le nettoyage s'execute */
const DDL = 'SET SESSION lock_wait_timeout = 30; ';
const JOURNAL = 'zze2e_serie_journal', DECL_JOURNAL = 'zze2e_serie_apres_insert';
const retirerJournal = () => exec(DDL + 'DROP TRIGGER IF EXISTS ' + DECL_JOURNAL + '; DROP TABLE IF EXISTS ' + JOURNAL + ';');
const lots = () => n(q("SELECT COUNT(*) FROM t_detail_creation_lot WHERE cle LIKE '" + MARQUE + "%'"));

function nettoyer(ids, avant) {
  const d = detailsDe(ids);
  if (d.length) {
    exec('DELETE FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN ' + liste(d) + '; DELETE FROM t_famille_stock WHERE lg_FAMILLE_ID IN ' + liste(d)
      + '; DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN ' + liste(d) + "; DELETE FROM notification WHERE entity_ref IN " + liste(d)
      + "; DELETE FROM t_event_log WHERE str_TYPE_LOG IN " + liste(d) + "; DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN " + liste(d)
      + '; DELETE FROM t_famille WHERE lg_FAMILLE_ID IN ' + liste(d) + ';');
  }
  for (const [id, v] of Object.entries(avant)) {
    exec('UPDATE t_famille SET bool_DECONDITIONNE_EXIST = ' + v.exist + ', int_NUMBERDETAIL = ' + v.nb + " WHERE lg_FAMILLE_ID = '" + id + "'"
      + ' AND (bool_DECONDITIONNE_EXIST <=> ' + v.exist + ' AND int_NUMBERDETAIL <=> ' + v.nb + ') = 0;');
  }
  exec("DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN " + liste(ids) + " AND dt_CREATED >= '" + DEBUT + "';"
    + " DELETE g FROM t_detail_creation_ligne g JOIN t_detail_creation_lot l ON l.id = g.lot_id WHERE l.cle LIKE '" + MARQUE + "%';"
    + " DELETE FROM t_detail_creation_lot WHERE cle LIKE '" + MARQUE + "%';");
}

(async () => {
  if (BOITES.length < 70 || DETAIL_EXISTANT.length < 2) {
    ok('Préparation : 70 boîtes sans détail et un détail existant', false, BOITES.length + ' boîtes');
    process.exit(1);
  }
  const B = BOITES.slice(0, 20).map(boite);
  /* contenance 5 000 : une boite dont le prix propose (5 F au moins) couvre le prix d'achat detail */
  const k5000 = B.findIndex((b, i) => i >= 3 && propose(b.prix, 5000) >= pafDetail(b.paf, 5000));
  [B[3], B[k5000]] = [B[k5000], B[3]];
  BOITES.splice(0, 20, ...B.map((b) => b.id));
  const avant = {};
  for (const id of BOITES) {
    const r = q("SELECT CONCAT_WS('|', IFNULL(bool_DECONDITIONNE_EXIST, 'NULL'), IFNULL(int_NUMBERDETAIL, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'").split('|');
    avant[id] = { exist: r[0], nb: r[1] };
  }
  const resteAvant = resteBoites(BOITES);
  const stocksAvant = stocksBoites(BOITES);
  const resteAutresAvant = resteBoites(BOITES.filter((id) => ![0, 1, 2, 3, 4, 5].map((i) => B[i].id).includes(id)));
  const tracesAvant = JSON.stringify(traces(BOITES));
  const privilege = q("SELECT CONCAT_WS('|', rp.lg_ROLE_PRIVILEGE, p.lg_PRIVELEGE_ID) FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID"
    + " WHERE p.str_NAME = 'P_DETAIL_CREER_SERIE' AND rp.lg_ROLE_ID = '" + ROLE_ADMIN + "'").split('|');
  ok('Préparation : le droit P_DETAIL_CREER_SERIE est donné au profil Administrateur (migration V8.2.2)', privilege.length === 2, privilege.join('|'));
  let sess = null;
  try {
    /* ---- 1. droits ---- */
    const brut = await fetch((process.env.BASE || 'http://localhost:8080/prestige').replace('//localhost', '//127.0.0.1') + '/api/v1/details/createur/controle',
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"lignes":[]}', signal: AbortSignal.timeout(15000) });
    ok('1. Sans session : 401', brut.status === 401, brut.status);
    exec("DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '" + privilege[0] + "'");
    try {
      const s0 = await A.connecter();
      const aut0 = await s0.api('GET', '../api/v1/details/createur/autorisation');
      const c0 = await s0.api('POST', '../api/v1/details/createur/controle', { lignes: [{ boiteId: B[0].id, contenance: 10 }] });
      const k0 = await s0.api('POST', '../api/v1/details/createur/creer', { cle: MARQUE + '-sansdroit', lignes: [{ boiteId: B[0].id, contenance: 10 }] });
      const l0 = await s0.api('GET', '../api/v1/details/createur/lot/' + MARQUE + '-sansdroit');
      ok('1. Sans le droit : onglet non autorisé, 403 sur contrôle, création et relecture', aut0.authorize === false && c0.http === 403 && k0.http === 403 && l0.http === 403,
        [aut0.authorize, c0.http, k0.http, l0.http].join(' / '));
      await s0.b.close();
    } finally {
      exec("INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES ('" + privilege[0] + "', '" + ROLE_ADMIN
        + "', '" + privilege[1] + "', NOW(), NOW())");
    }
    ok('1. Droit remis au profil à l\'identique', q("SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '" + privilege[0] + "' AND lg_ROLE_ID = '" + ROLE_ADMIN + "'") === '1');
    ok('1. Rien écrit sans le droit', JSON.stringify(traces(BOITES)) === tracesAvant && lots() === 0, JSON.stringify(traces(BOITES)));

    sess = await A.connecter();
    const { api } = sess;
    const aut = await api('GET', '../api/v1/details/createur/autorisation');
    ok('1. Avec le droit : onglet autorisé', aut.authorize === true, JSON.stringify(aut));
    const vide = await api('POST', '../api/v1/details/createur/controle', { lignes: [] });
    const trop = await api('POST', '../api/v1/details/createur/controle', { lignes: Array.from({ length: 201 }, (_, i) => ({ boiteId: BOITES[i % 70], contenance: 10 })) });
    ok('1. Panier vide refusé', vide.success === false && /vide/.test(vide.msg), vide.msg);
    ok('1. Panier de 201 lignes refusé', trop.success === false && /200/.test(trop.msg), trop.msg);

    /* ---- 2. controle d'un panier varie ---- */
    const manuel = propose(B[1].prix, 5) + 3; /* non multiple de 5 : alerte, sans blocage */
    const panier = [
      { boiteId: B[0].id, contenance: 10, pafBoiteVu: B[0].paf, prixBoiteVu: B[0].prix },
      { boiteId: B[1].id, contenance: 5, prixVente: manuel, seuil: 12 },
      { boiteId: B[2].id, contenance: 2, seuil: 0 },
      { boiteId: B[3].id, contenance: 5000 },
      { boiteId: B[0].id, contenance: 10 },
      { boiteId: B[4].id, contenance: 1 },
      { boiteId: B[5].id, contenance: 10, prixVente: 0 },
      { boiteId: B[6].id, contenance: 10, seuil: -1 },
      { boiteId: B[7].id, contenance: 10, pafBoiteVu: B[7].paf + 1, prixBoiteVu: B[7].prix },
      { boiteId: 'ZZE2E-INCONNUE', contenance: 10 },
      { boiteId: DETAIL_EXISTANT[0], contenance: 10 },
      { boiteId: DETAIL_EXISTANT[1], contenance: 10 }
    ];
    const attendus = ['PRET', 'PRET', 'PRET', 'PRET', 'DOUBLON', 'CONTENANCE_INVALIDE', 'PRIX_INVALIDE', 'SEUIL_INVALIDE', 'PRIX_SOURCE_CHANGE',
      'BOITE_INTROUVABLE', 'DEJA_DETAIL', 'EXISTANT'];
    const ctl = await api('POST', '../api/v1/details/createur/controle', { lignes: panier });
    ok('2. Contrôle : 12 lignes, 8 bloquées', ctl.success === true && ctl.lignes.length === 12 && ctl.bloquees === 8, JSON.stringify(ctl).slice(0, 300));
    ok('2. État de chaque ligne', ctl.lignes.map((l) => l.etat).join(',') === attendus.join(','), ctl.lignes.map((l) => l.etat).join(','));
    ok('2. Chaque ligne bloquée porte un message, aucune valeur à écrire',
      ctl.lignes.filter((l) => l.etat !== 'PRET').every((l) => l.message.length > 5 && l.prixFinal === null), '');
    const prixOk = [0, 1, 2, 3].every((i) => {
      const l = ctl.lignes[i], b = B[i], c = panier[i].contenance;
      const final = panier[i].prixVente || propose(b.prix, c);
      return l.pafDetail === pafDetail(b.paf, c) && l.prixPropose === propose(b.prix, c) && l.prixFinal === final && l.prixTheorique === theorique(b.prix, c)
        && l.cipDetail === b.cip + 'D' && l.nomDetail === b.nom.replace(/\s+/g, ' ').trim() + ' DET' && l.seuil === (panier[i].seuil || 0)
        && l.alerteMultipleDeCinq === (final % 5 !== 0);
    });
    ok('2. Prix recalculés indépendamment (partie entière, 5 F supérieurs, théorique à 4 décimales), CIP et nom', prixOk,
      JSON.stringify(ctl.lignes.slice(0, 4)).slice(0, 600));
    ok('2. Prix saisi ' + manuel + ' : alerte « multiple de 5 », ligne prête', ctl.lignes[1].alerteMultipleDeCinq === true && ctl.lignes[1].etat === 'PRET');
    ok('2. Contrôle : rien écrit', JSON.stringify(traces(BOITES)) === tracesAvant && resteBoites(BOITES) === resteAvant && lots() === 0);

    /* ---- 3. creation refusee : tout ou rien, en disant ce qui a bloque ---- */
    const cleRefus = MARQUE + '-refus';
    const ref = await api('POST', '../api/v1/details/createur/creer', { cle: cleRefus, lignes: panier });
    ok('3. Création refusée', ref.success === false && ref.statut === 'refuse', ref.statut + ' ' + ref.msg);
    ok('3. Lignes prêtes « Non créée », bloquées par la ligne 5 (première bloquée)', [0, 1, 2, 3].every((i) => ref.lignes[i].etat === 'NON_CREE' && /ligne 5\b/.test(ref.lignes[i].message)),
      ref.lignes.slice(0, 4).map((l) => l.etat + ':' + l.message).join(' | '));
    ok('3. Causes des lignes bloquées gardées', ref.lignes.slice(4).map((l) => l.etat).join(',') === attendus.slice(4).join(','));
    ok('3. Rien écrit (fiches, codes, stocks, traces, boîtes)', JSON.stringify(traces(BOITES)) === tracesAvant && resteBoites(BOITES) === resteAvant);
    const relu = await api('GET', '../api/v1/details/createur/lot/' + cleRefus);
    ok('3. Historique relu = réponse (statut, état et message de chaque ligne)', relu.statut === 'refuse' && relu.lignes.length === 12
      && relu.lignes.every((l, i) => l.etat === ref.lignes[i].etat && l.message === ref.lignes[i].message && l.boiteId === ref.lignes[i].boiteId),
      JSON.stringify(relu).slice(0, 300));
    ok('3. Base : un lot refusé, sans clé de succès, 12 lignes', q("SELECT CONCAT_WS('|', statut, IFNULL(cle_succes, 'NULL'), nb_lignes, (SELECT COUNT(*) FROM t_detail_creation_ligne g WHERE g.lot_id = l.id))"
      + " FROM t_detail_creation_lot l WHERE cle = '" + cleRefus + "'") === 'refuse|NULL|12|12');

    /* ---- 4. creation d'un panier propre : rapprochement et bilan ---- */
    const propre = [
      { boiteId: B[0].id, contenance: 10, pafBoiteVu: B[0].paf, prixBoiteVu: B[0].prix },
      { boiteId: B[1].id, contenance: 5, prixVente: manuel, seuil: 12 },
      { boiteId: B[2].id, contenance: 2, seuil: 0 },
      { boiteId: B[3].id, contenance: 5000 },
      { boiteId: B[4].id, contenance: 3, seuil: 100000 },
      { boiteId: B[5].id, contenance: 7, prixVente: propose(B[5].prix, 7) + 10 }
    ];
    const ids6 = propre.map((l) => l.boiteId);
    const cle1 = MARQUE + '-propre';
    const mvt6Avant = traces(ids6).mouvements;
    /* stocks des boites tous differents et non nuls le temps de l'etape (remis au nettoyage) : une remise a zero ou un
       echange se verrait */
    ids6.forEach((id, i) => exec('UPDATE t_famille_stock SET int_NUMBER = ' + (11 + 3 * i) + ', int_NUMBER_AVAILABLE = ' + (7 + 2 * i) + ", int_UG = " + i
      + " WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'"));
    const stocks6Avant = stocksBoites(ids6);
    const cr = await api('POST', '../api/v1/details/createur/creer', { cle: cle1, lignes: propre });
    ok('4. Lot créé', cr.success === true && cr.statut === 'cree' && cr.lignes.length === 6 && cr.lignes.every((l) => l.etat === 'CREE' && l.detailId),
      JSON.stringify(cr).slice(0, 400));
    const relu1 = await api('GET', '../api/v1/details/createur/lot/' + cle1);
    const listes = [];
    for (const b of B.slice(0, 6)) {
      listes.push(((await api('GET', '../api/v1/details/produits?rech=' + b.cip + '&limit=20')).data || []).find((x) => x.familleIdPP === b.id) || {});
    }
    let ecarts = [];
    propre.forEach((d, i) => {
      const b = B[i], l = cr.lignes[i], r = relu1.lignes[i], li = listes[i];
      const final = d.prixVente || propose(b.prix, d.contenance), seuil = d.seuil || 0;
      const base = q("SELECT CONCAT_WS('|', int_CIP, str_NAME, int_PAF, int_PAT, int_PRICE, int_PRICE_TIPS, int_NUMBERDETAIL, IFNULL(int_SEUILDETAIL, 'NULL'), bool_DECONDITIONNE,"
        + " lg_FAMILLE_PARENT_ID, str_STATUT, IFNULL(int_EAN13, '')) FROM t_famille WHERE lg_FAMILLE_ID = '" + l.detailId + "'");
      const attendu = [b.cip + 'D', l.nomDetail, pafDetail(b.paf, d.contenance), pafDetail(b.paf, d.contenance), final, final, 1, seuil, 1, b.id, 'enable', ''].join('|');
      if (base !== attendu) { ecarts.push('fiche ' + (i + 1) + ' : ' + base + ' <> ' + attendu); }
      const parent = q("SELECT CONCAT_WS('|', bool_DECONDITIONNE_EXIST, int_NUMBERDETAIL) FROM t_famille WHERE lg_FAMILLE_ID = '" + b.id + "'");
      if (parent !== '1|' + d.contenance) { ecarts.push('boîte ' + (i + 1) + ' : ' + parent); }
      const gros = q("SELECT CONCAT_WS('|', COUNT(*), MAX(str_CODE_ARTICLE), MAX(int_PAF), MAX(int_PRICE), MAX(str_STATUT)) FROM t_famille_grossiste WHERE lg_FAMILLE_ID = '" + l.detailId + "'");
      if (gros !== ['1', b.cip + 'D', pafDetail(b.paf, d.contenance), final, 'enable'].join('|')) { ecarts.push('code grossiste ' + (i + 1) + ' : ' + gros); }
      const stock = q("SELECT CONCAT_WS('|', COUNT(*), MAX(lg_EMPLACEMENT_ID), MAX(int_NUMBER_AVAILABLE), MAX(int_NUMBER)) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + l.detailId + "'");
      if (stock !== '1|1|0|0') { ecarts.push('stock ' + (i + 1) + ' : ' + stock); }
      const memes = ['detailId', 'cipDetail', 'nomDetail', 'contenance', 'pafDetail', 'prixTheorique', 'prixPropose', 'prixFinal', 'seuil', 'etat', 'alerteMultipleDeCinq', 'prixSaisi', 'pafBoite', 'prixBoite'];
      for (const k of memes) {
        if (String(l[k]) !== String(r[k])) { ecarts.push('ligne ' + (i + 1) + ' ' + k + ' : réponse ' + l[k] + ' <> historique ' + r[k]); }
      }
      if (li.cipPD !== b.cip + 'D' || Number(li.contenance) !== d.contenance || Number(li.seuilPD) !== seuil || li.familleIdPD !== l.detailId || Number(li.stockPD) !== 0) {
        ecarts.push('liste ' + (i + 1) + ' : ' + JSON.stringify(li));
      }
    });
    ok('4. Rapprochement réponse = historique relu = fiche = code grossiste = stock = liste des produits détaillés (6 lignes)', ecarts.length === 0, ecarts.slice(0, 6).join(' ; '));
    const t6 = traces(ids6);
    ok('4. Bilan : 6 fiches, 6 codes, 6 stocks, 6 types de stock, 6 traces, 6 notifications, aucun mouvement de plus',
      t6.details === 6 && t6.mouvements === mvt6Avant && t6.journal === 6 && t6.notification === 6
      && t6.grossiste === 6 + n(q('SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN ' + liste(ids6)))
      && t6.stock === 6 + n(q('SELECT COUNT(*) FROM t_famille_stock WHERE lg_FAMILLE_ID IN ' + liste(ids6)))
      && t6.typeStock === 6 + n(q('SELECT COUNT(*) FROM t_type_stock_famille WHERE lg_FAMILLE_ID IN ' + liste(ids6))), JSON.stringify(t6));
    ok('4. Stocks des 6 boîtes inchangés, valeur par valeur (quantités, disponible, UG, statut, types de stock)', stocksBoites(ids6) === stocks6Avant,
      stocksBoites(ids6) + ' / avant ' + stocks6Avant);
    ok("4. Les autres boîtes n'ont pas bougé", resteBoites(BOITES.filter((id) => !ids6.includes(id))) === resteAutresAvant);
    ok('4. Base : lot créé, clé de succès posée, 6 lignes CREE avec leur fiche', q("SELECT CONCAT_WS('|', statut, cle_succes = cle, nb_lignes,"
      + " (SELECT COUNT(*) FROM t_detail_creation_ligne g WHERE g.lot_id = l.id AND g.etat = 'CREE' AND g.lg_FAMILLE_DETAIL_ID IS NOT NULL)) FROM t_detail_creation_lot l WHERE cle = '" + cle1 + "'") === 'cree|1|6|6');

    /* ---- 5. idempotence ---- */
    const lotsAvantAutre = lots() + 0;
    const rejoue = await api('POST', '../api/v1/details/createur/creer', { cle: cle1, lignes: propre });
    ok('5. Même clé rejouée : même lot, aucune fiche de plus', rejoue.success === true && rejoue.rejoue === true && rejoue.lot === cr.lot && traces(ids6).details === 6,
      rejoue.lot + ' / ' + cr.lot + ' / ' + traces(ids6).details);

    const autre = await A.connecter(require('../outils/poste').LOGIN_SUPPORT);
    let luAutre, rejoueAutre;
    try {
      luAutre = await autre.api('GET', '../api/v1/details/createur/lot/' + cle1);
      rejoueAutre = await autre.api('POST', '../api/v1/details/createur/creer', { cle: cle1, lignes: propre });
    } finally {
      await autre.b.close();
    }
    ok('5. Défaut n° 3 : un autre utilisateur ne relit pas le lot par sa clé (ni lignes, ni fiches)',
      luAutre.success === false && !luAutre.lignes && !luAutre.lot, JSON.stringify(luAutre).slice(0, 200));
    ok('5. Défaut n° 3 : un autre utilisateur qui rejoue la clé : refus « déjà servi », aucun lot ni fiche de plus',
      rejoueAutre.success === false && /déjà servi/.test(rejoueAutre.msg || '') && !rejoueAutre.lignes && traces(ids6).details === 6 && lots() === lotsAvantAutre,
      JSON.stringify(rejoueAutre).slice(0, 200) + ' / lots ' + lots() + ' / ' + lotsAvantAutre);

    /* ---- 6. concurrence ---- */
    const duo = [B[8], B[9]].map((b, i) => ({ boiteId: b.id, contenance: 4 + i }));
    const [x, y] = await Promise.all([
      api('POST', '../api/v1/details/createur/creer', { cle: MARQUE + '-c1', lignes: duo }),
      api('POST', '../api/v1/details/createur/creer', { cle: MARQUE + '-c2', lignes: duo })
    ]);
    const crees = [x, y].filter((r) => r.statut === 'cree'), refuses = [x, y].filter((r) => r.statut === 'refuse');
    ok('6. Deux lots concurrents sur les mêmes boîtes : un créé, l\'autre refusé (détail existant)', crees.length === 1 && refuses.length === 1
      && refuses[0].lignes.every((l) => l.etat === 'EXISTANT' || l.etat === 'DETAIL_DESACTIVE' || l.etat === 'CIP_PRIS'), x.statut + ' / ' + y.statut + ' ' + JSON.stringify(refuses[0] || {}).slice(0, 300));
    ok('6. Exactement 2 fiches pour ces 2 boîtes', traces([B[8].id, B[9].id]).details === 2, traces([B[8].id, B[9].id]).details);
    const trio = [B[10], B[11]].map((b) => ({ boiteId: b.id, contenance: 6 }));
    const [u, v] = await Promise.all([1, 2].map(() => api('POST', '../api/v1/details/createur/creer', { cle: MARQUE + '-meme', lignes: trio })));
    ok('6. Deux appels simultanés de même clé : un seul lot, les mêmes fiches', u.success && v.success && u.lot === v.lot
      && traces([B[10].id, B[11].id]).details === 2 && q("SELECT COUNT(*) FROM t_detail_creation_lot WHERE cle_succes = '" + MARQUE + "-meme'") === '1',
      [u.statut, v.statut, u.lot, v.lot].join(' / '));

    /* ---- 7. delais ---- */
    const cinquante = BOITES.slice(20, 70).map((id, i) => ({ boiteId: id, contenance: 2 + (i % 40), seuil: i % 3 === 0 ? i : undefined }));
    let t0 = Date.now();
    const c50 = await api('POST', '../api/v1/details/createur/controle', { lignes: cinquante });
    const dc = Date.now() - t0;
    ok('7. Contrôle de 50 lignes sous 3 s (' + dc + ' ms)', c50.success && c50.bloquees === 0 && dc < 3000, dc + ' ms, ' + c50.bloquees + ' bloquées');
    t0 = Date.now();
    const k50 = await api('POST', '../api/v1/details/createur/creer', { cle: MARQUE + '-50', lignes: cinquante });
    const dk = Date.now() - t0;
    ok('7. Création de 50 lignes sous 30 s (' + dk + ' ms)', k50.statut === 'cree' && traces(BOITES.slice(20, 70)).details === 50 && dk < 30000, dk + ' ms ' + k50.statut + ' ' + k50.msg);

    /* ---- 8. panne au milieu d'un lot (Codex 06/12) : la 2e fiche refusee par la base, apres l'ecriture de la 1re ---- */
    const trio8 = [B[12], B[13], B[14]];
    const ids8 = trio8.map((b) => b.id);
    const reste8 = resteBoites(ids8), traces8 = JSON.stringify(traces(ids8)), stocks8 = stocksBoites(ids8);
    const DECL = 'zze2e_panne_lot_serie';
    exec(DDL + 'DROP TRIGGER IF EXISTS ' + DECL + ';');
    /* 07/12 (Codex) : preuve que la 1re fiche a bien ete ecrite avant la panne de la 2e, et la 3e jamais tentee */
    retirerJournal();
    exec(DDL + 'CREATE TABLE ' + JOURNAL + ' (n INT AUTO_INCREMENT PRIMARY KEY, cip VARCHAR(20)) ENGINE=MyISAM;'
      + ' CREATE TRIGGER ' + DECL_JOURNAL + ' AFTER INSERT ON t_famille FOR EACH ROW INSERT INTO ' + JOURNAL + " (cip) SELECT NEW.int_CIP FROM DUAL WHERE NEW.int_CIP IN ('"
      + trio8.map((b) => b.cip + 'D').join("','") + "');");
    /* une seule instruction (le client coupe aux points-virgules) : cle de la 2e fiche mise a NULL, refusee par la base */
    exec(DDL + 'CREATE TRIGGER ' + DECL + " BEFORE INSERT ON t_famille FOR EACH ROW FOLLOWS t_famille_before_ins_tr"
      + " SET NEW.lg_FAMILLE_ID = IF(NEW.int_CIP = '" + B[13].cip + "D', NULL, NEW.lg_FAMILLE_ID)");
    let k8;
    try {
      k8 = await api('POST', '../api/v1/details/createur/creer', { cle: MARQUE + '-panne', lignes: trio8.map((b, i) => ({ boiteId: b.id, contenance: 3 + i })) });
    } finally {
      exec(DDL + 'DROP TRIGGER IF EXISTS ' + DECL + '; DROP TRIGGER IF EXISTS ' + DECL_JOURNAL + ';');
    }
    const ecrites8 = q("SELECT IFNULL(GROUP_CONCAT(cip ORDER BY n), '') FROM " + JOURNAL);
    retirerJournal();
    ok("8. La 1re fiche (" + B[12].cip + "D) a été écrite avant l'erreur de la 2e, la 3e jamais tentée (fiches insérées : « " + ecrites8 + " »)", ecrites8 === B[12].cip + 'D');
    ok('8. Déclencheur de panne retiré', q("SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = DATABASE() AND TRIGGER_NAME = '" + DECL + "'") === '0');
    const etats8 = (k8.lignes || []).map((l) => l.etat).join(',');
    ok('8. Réponse : lot en échec, ligne 2 en échec nommée, lignes 1 et 3 « Non créée » (' + etats8 + ')', k8.success === false && k8.statut === 'echec' && etats8 === 'NON_CREE,ECHEC,NON_CREE'
      && /ligne 2/.test(k8.msg || '') && (k8.lignes || []).every((l) => !l.detailId), JSON.stringify(k8).slice(0, 300));
    ok('8. Bilan : la 1re fiche, déjà écrite, est annulée ; aucune fiche, code, stock, type de stock, trace, notification ni mouvement ; boîtes inchangées',
      JSON.stringify(traces(ids8)) === traces8 && resteBoites(ids8) === reste8 && stocksBoites(ids8) === stocks8, JSON.stringify(traces(ids8)) + ' / avant ' + traces8);
    const relu8 = await api('GET', '../api/v1/details/createur/lot/' + MARQUE + '-panne');
    ok('8. Historique relu = réponse (statut, états, messages)', relu8.statut === 'echec' && (relu8.lignes || []).map((l) => l.etat + ':' + l.message).join('|') === (k8.lignes || []).map((l) => l.etat + ':' + l.message).join('|'),
      JSON.stringify(relu8).slice(0, 300));
    ok('8. Base : un lot en échec, sans clé de succès, 3 lignes dont la 2e ECHEC, aucune fiche liée', q("SELECT CONCAT_WS('|', statut, IFNULL(cle_succes, 'NULL'), nb_lignes,"
      + " (SELECT GROUP_CONCAT(g.etat ORDER BY g.rang) FROM t_detail_creation_ligne g WHERE g.lot_id = l.id), (SELECT COUNT(*) FROM t_detail_creation_ligne g WHERE g.lot_id = l.id AND g.lg_FAMILLE_DETAIL_ID IS NOT NULL))"
      + " FROM t_detail_creation_lot l WHERE cle = '" + MARQUE + "-panne'") === 'echec|NULL|3|NON_CREE,ECHEC,NON_CREE|0');
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulement sans exception', false, e.stack);
  } finally {
    if (sess) { await require('./commun-deconditionnement').fermer(sess.b); } /* 07/12 (Codex) : une fermeture en echec n'empeche plus le nettoyage */
    retirerJournal();
    nettoyer(BOITES, avant);
    remettreStocks(stocksAvant);
    ok('Nettoyage : boîtes remises à l\'identique, fiches, codes, stocks, traces et lots du test retirés', resteBoites(BOITES) === resteAvant && stocksBoites(BOITES) === stocksAvant
      && JSON.stringify(traces(BOITES)) === tracesAvant && lots() === 0, JSON.stringify(traces(BOITES)));
    A.bilan();
  }
})();
