/* PRODUITS SOUS SEUIL NON SUGGERES (09/12, copie clementine), POINT 4 : COHERENCE DE L'ETAT DE COMMANDE DE LA FICHE.
 *
 * Regle (t_famille.int_ORERSTATUS / b_CODEINDICATEUR), recalculee ici en JavaScript a partir des lignes, sans passer
 * par la procedure de la base :
 *   3/1 ligne passed ou pharma d'une commande non recue (recu = 0, statut <> delete) ;
 *   2/1 ligne is_Process d'une commande non recue ; 4/3 ligne ENTREE_STOCK d'une commande non recue ;
 *   1/1 ligne d'une suggestion auto, pending ou is_Process ; 0/0 sinon (dans cet ordre).
 * Partie 1 : toutes les fiches de la base (apres le rattrapage de V8.4.2) : etat stocke = regle.
 * Partie 2 : 300 operations tirees au hasard (graine fixe) sur 12 produits, comme les ecrans les font en base :
 *   ajout / suppression d'une ligne de suggestion ou de commande, changement de statut d'une ligne, d'une commande
 *   (recu, statut) ou d'une suggestion (auto, pending, is_Process, commandee, cloturee), suppression d'une suggestion
 *   ou d'une commande entiere. Apres chaque operation : etat stocke des 12 produits = regle (3 600 controles).
 * Aucune instruction ne lit t_famille en modifiant ces tables (erreur 1442 avec les declencheurs).
 * Jeu d'essai retire, fiches remises a l'identique.
 * Lancement : DB_TEST=clementine_sugg E2E_BASE_LIBRE=1 node src/test/e2e/reappro/test-etat-fiche-coherence-0912.js
 */
const C = require('./commun-sous-seuil-0912');
const { ok, q, exec, liste } = C;

const M = 'E2E-EFC-';
const GRAINE = 912;
let graine = GRAINE;
const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const choisir = (a) => a[Math.floor(hasard() * a.length)];

/* ---------- regle de reference ---------- */
function attendu(id, lignesCde, lignesSugg) {
  const cde = lignesCde.filter((l) => l.famille === id && Number(l.recu) === 0 && l.statutCde !== 'delete');
  if (cde.some((l) => ['passed', 'pharma'].includes(l.statut))) { return '3/1'; }
  if (cde.some((l) => l.statut === 'is_Process')) { return '2/1'; }
  if (cde.some((l) => l.statut === 'ENTREE_STOCK')) { return '4/3'; }
  if (lignesSugg.some((l) => l.famille === id && ['auto', 'pending', 'is_Process'].includes(l.statutSugg))) { return '1/1'; }
  return '0/0';
}
const lire = (filtre) => {
  const cde = q(`SELECT CONCAT_WS('|', d.lg_FAMILLE_ID, d.str_STATUT, IFNULL(o.recu, 0), o.str_STATUT) FROM t_order_detail d JOIN t_order o ON o.lg_ORDER_ID = d.lg_ORDER_ID ${filtre ? 'WHERE d.lg_FAMILLE_ID IN (' + filtre + ')' : ''}`)
    .split(/\r?\n/).filter(Boolean).map((l) => { const [famille, statut, recu, statutCde] = l.split('|'); return { famille, statut, recu, statutCde }; });
  const sugg = q(`SELECT CONCAT_WS('|', d.lg_FAMILLE_ID, s.str_STATUT) FROM t_suggestion_order_details d JOIN t_suggestion_order s ON s.lg_SUGGESTION_ORDER_ID = d.lg_SUGGESTION_ORDER_ID ${filtre ? 'WHERE d.lg_FAMILLE_ID IN (' + filtre + ')' : ''}`)
    .split(/\r?\n/).filter(Boolean).map((l) => { const [famille, statutSugg] = l.split('|'); return { famille, statutSugg }; });
  return { cde, sugg };
};
const etats = (filtre) => {
  const m = {};
  q(`SELECT CONCAT_WS('|', lg_FAMILLE_ID, CONCAT(IFNULL(int_ORERSTATUS, 'NULL'), '/', IFNULL(b_CODEINDICATEUR, 'NULL'))) FROM t_famille ${filtre ? 'WHERE lg_FAMILLE_ID IN (' + filtre + ')' : ''}`)
    .split(/\r?\n/).filter(Boolean).forEach((l) => { const [id, e] = l.split('|'); m[id] = e; });
  return m;
};

/* ---------- partie 2 : jeu d'essai ---------- */
const P = C.produitsLibres(12, 40);
const G = P.length ? P[0].grossiste : null;
const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${C.ENV_E2E.LOGIN}'`);
const commandes = [], suggestions = [];
let n = 0;
function nettoyer() {
  exec(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID LIKE '${M}%'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID LIKE '${M}%';`
    + `DELETE FROM t_order_detail WHERE lg_ORDER_ID LIKE '${M}%'; DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${M}%';`);
  C.remettre('e2e_efc');
}
const ops = {
  creerSuggestion() {
    const id = M + 'S' + (++n);
    exec(`INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${id}', '${id}', '${G}', '${choisir(['auto', 'pending', 'is_Process'])}', NOW(), NOW())`);
    suggestions.push(id);
    return 'suggestion ' + id;
  },
  ligneSuggestion() {
    if (!suggestions.length) { return ops.creerSuggestion(); }
    const s = choisir(suggestions), f = choisir(P).id, id = M + 'SL' + (++n);
    exec('INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, int_PRICE_DETAIL, int_PAF_DETAIL, dt_CREATED, dt_UPDATED, str_STATUT, b_falg)'
      + ` VALUES ('${id}', '${s}', '${G}', '${f}', ${1 + Math.floor(hasard() * 9)}, 100, 150, 100, NOW(), NOW(), 'is_Process', 0)`);
    return 'ligne de suggestion ' + f;
  },
  retirerLigneSuggestion() {
    const id = q(`SELECT lg_SUGGESTION_ORDER_DETAILS_ID FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID LIKE '${M}%' ORDER BY lg_SUGGESTION_ORDER_DETAILS_ID LIMIT 1 OFFSET ${Math.floor(hasard() * 5)}`);
    if (!id) { return ops.ligneSuggestion(); }
    exec(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID = '${id}'`);
    return 'retrait ' + id;
  },
  statutSuggestion() {
    if (!suggestions.length) { return ops.creerSuggestion(); }
    const s = choisir(suggestions), st = choisir(['auto', 'pending', 'is_Process', 'commandee', 'cloturee']);
    exec(`UPDATE t_suggestion_order SET str_STATUT = '${st}' WHERE lg_SUGGESTION_ORDER_ID = '${s}'`);
    return 'suggestion ' + s + ' -> ' + st;
  },
  supprimerSuggestion() {
    if (!suggestions.length) { return ops.creerSuggestion(); }
    const s = suggestions.splice(Math.floor(hasard() * suggestions.length), 1)[0];
    exec(`DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_ID = '${s}'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID = '${s}'`);
    return 'suppression suggestion ' + s;
  },
  creerCommande() {
    const id = M + 'O' + (++n);
    exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)`
      + ` VALUES ('${id}', '${id}', 0, '${G}', '${ADMIN}', 'is_Process', NOW(), NOW(), 0, 0, 0)`);
    commandes.push(id);
    return 'commande ' + id;
  },
  ligneCommande() {
    if (!commandes.length) { return ops.creerCommande(); }
    const o = choisir(commandes), f = choisir(P).id, id = M + 'OL' + (++n), st = choisir(['is_Process', 'passed', 'pharma', 'ENTREE_STOCK', 'is_Closed']);
    exec('INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED)'
      + ` VALUES ('${id}', '${o}', '${f}', '${G}', 2, 200, 100, 150, 100, 150, '${st}', NOW(), NOW())`);
    return 'ligne de commande ' + f + ' ' + st;
  },
  statutLigneCommande() {
    const id = q(`SELECT lg_ORDERDETAIL_ID FROM t_order_detail WHERE lg_ORDER_ID LIKE '${M}%' ORDER BY lg_ORDERDETAIL_ID LIMIT 1 OFFSET ${Math.floor(hasard() * 6)}`);
    if (!id) { return ops.ligneCommande(); }
    const st = choisir(['is_Process', 'passed', 'pharma', 'ENTREE_STOCK', 'is_Closed']);
    exec(`UPDATE t_order_detail SET str_STATUT = '${st}' WHERE lg_ORDERDETAIL_ID = '${id}'`);
    return 'ligne ' + id + ' -> ' + st;
  },
  retirerLigneCommande() {
    const id = q(`SELECT lg_ORDERDETAIL_ID FROM t_order_detail WHERE lg_ORDER_ID LIKE '${M}%' ORDER BY lg_ORDERDETAIL_ID LIMIT 1 OFFSET ${Math.floor(hasard() * 6)}`);
    if (!id) { return ops.ligneCommande(); }
    exec(`DELETE FROM t_order_detail WHERE lg_ORDERDETAIL_ID = '${id}'`);
    return 'retrait ligne ' + id;
  },
  /* cloture comme closureOrder : lignes is_Closed, puis commande is_Closed et recue */
  cloturerCommande() {
    if (!commandes.length) { return ops.creerCommande(); }
    const o = choisir(commandes);
    exec(`UPDATE t_order_detail SET str_STATUT = 'is_Closed' WHERE lg_ORDER_ID = '${o}'; UPDATE t_order SET str_STATUT = 'is_Closed', recu = 1 WHERE lg_ORDER_ID = '${o}'`);
    return 'cloture ' + o;
  },
  /* commande seule : statut ou recu change sans toucher ses lignes */
  enteteCommande() {
    if (!commandes.length) { return ops.creerCommande(); }
    const o = choisir(commandes), recu = hasard() < 0.5 ? 0 : 1, st = choisir(['is_Process', 'passed', 'is_Closed', 'delete']);
    exec(`UPDATE t_order SET str_STATUT = '${st}', recu = ${recu} WHERE lg_ORDER_ID = '${o}'`);
    return 'commande ' + o + ' -> ' + st + '/' + recu;
  },
  supprimerCommande() {
    if (!commandes.length) { return ops.creerCommande(); }
    const o = commandes.splice(Math.floor(hasard() * commandes.length), 1)[0];
    exec(`DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${o}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${o}'`);
    return 'suppression commande ' + o;
  }
};
const TIRAGE = ['creerSuggestion', 'ligneSuggestion', 'ligneSuggestion', 'ligneSuggestion', 'retirerLigneSuggestion', 'retirerLigneSuggestion', 'statutSuggestion', 'supprimerSuggestion',
  'creerCommande', 'ligneCommande', 'ligneCommande', 'ligneCommande', 'statutLigneCommande', 'statutLigneCommande', 'retirerLigneCommande', 'cloturerCommande', 'enteteCommande', 'supprimerCommande'];

(() => {
  /* ----- partie 1 : toute la base ----- */
  const t0 = Date.now();
  const tout = lire(null), stocke = etats(null);
  const parFamille = {};
  tout.cde.forEach((l) => { (parFamille[l.famille] = parFamille[l.famille] || { cde: [], sugg: [] }).cde.push(l); });
  tout.sugg.forEach((l) => { (parFamille[l.famille] = parFamille[l.famille] || { cde: [], sugg: [] }).sugg.push(l); });
  const ecarts = {};
  let nb = 0;
  Object.keys(stocke).forEach((id) => {
    nb++;
    const x = parFamille[id] || { cde: [], sugg: [] };
    const a = attendu(id, x.cde, x.sugg);
    if (stocke[id] !== a) { const k = stocke[id] + ' au lieu de ' + a; ecarts[k] = (ecarts[k] || 0) + 1; }
  });
  const nbEcarts = Object.values(ecarts).reduce((s, v) => s + v, 0);
  ok(`Partie 1 : sur les ${nb} fiches de la base, l'état stocké suit la règle`, nb > 1000 && nbEcarts === 0, nbEcarts + ' écart(s) : ' + JSON.stringify(ecarts) + ' (' + (Date.now() - t0) + ' ms)');

  /* ----- partie 2 : operations au hasard ----- */
  ok('Précondition : 12 produits sans suggestion ni commande ouverte', P.length === 12, P.length);
  if (P.length !== 12) { process.exit(C.bilan() ? 1 : 0); }
  nettoyer();
  C.sauver('e2e_efc', P.map((x) => x.id));
  const ids = liste(P.map((x) => x.id));
  /* depart juste (produits sans ligne ouverte : 0/0), pour ne juger que ce que font les declencheurs */
  exec(`UPDATE t_famille SET int_ORERSTATUS = 0, b_CODEINDICATEUR = 0 WHERE lg_FAMILLE_ID IN (${ids})`);
  let controles = 0, premierEcart = null, erreur = null;
  const compte = {};
  try {
    for (let i = 0; i < 300 && !premierEcart; i++) {
      const nom = choisir(TIRAGE);
      const quoi = ops[nom]();
      compte[nom] = (compte[nom] || 0) + 1;
      const l = lire(ids), e = etats(ids);
      P.forEach((x) => {
        controles++;
        const a = attendu(x.id, l.cde, l.sugg);
        if (!premierEcart && e[x.id] !== a) { premierEcart = `opération ${i + 1} (${quoi}) : produit ${x.id} ${e[x.id]} au lieu de ${a}`; }
      });
    }
  } catch (x) {
    erreur = String(x.message).split('\n').slice(0, 3).join(' ');
  }
  ok('Partie 2 : aucune opération refusée par la base (erreur 1442 ou autre)', !erreur, erreur);
  ok(`Partie 2 : graine ${GRAINE}, après chaque opération l'état des 12 fiches suit la règle (${controles} contrôles)`, !premierEcart && controles >= 3600, premierEcart || JSON.stringify(compte));
  const etatsAvantNettoyage = etats(ids);
  nettoyer();
  const apres = etats(ids);
  ok('Jeu d\'essai retiré, fiches remises à l\'identique', C.ecartRemise() === 0 && q(`SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID LIKE '${M}%'`) === '0'
    && q(`SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID LIKE '${M}%'`) === '0', JSON.stringify(apres).slice(0, 100) + ' / ' + Object.keys(etatsAvantNettoyage).length);
  process.exit(C.bilan() ? 1 : 0);
})();
