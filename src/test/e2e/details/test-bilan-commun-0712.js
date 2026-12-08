/* GESTION DES DETAILS (07/12/2026) : CONTROLE DES AIDES DE BILAN COMMUNES (commun-deconditionnement.js), 2e passage
 * de Codex, points laisses ouverts. Chaque defaut est remis a l'essai par une ecriture SQL directe, marquee ZZE2E, sur
 * une paire detail / boite de laborex_v1_db, puis retire ; aucune operation de l'application n'est appelee : ce test
 * verifie l'instrument de mesure des tests d'ecran (fiche, suggestion, vente), qui eux passent par l'ecran.
 *  1. stock NULL : releve() ne decale pas les champs (CONCAT_WS sautait les NULL) ; boite a int_NUMBER NULL, puis a
 *     int_NUMBER_AVAILABLE NULL ; Sauvegarde remet un stock NULL ;
 *  2. suggestion existante modifiee (quantite, puis date seule) : releve() voit le changement (il ne comptait que les
 *     lignes creees depuis le debut de l'essai) ;
 *  3. notification au mauvais contenu (meme nombre, meme entite) : releve() voit la difference ; attendu() decrit le
 *     contenu exact d'un deconditionnement (boite : code, boites, stock avant / apres ; detail : code, unites,
 *     stock avant / apres) ;
 *  4. mouvement et instantane du jour deja presents, dont le test change dt_UPDATED : remettre() rend la date, et
 *     l'empreinte la compare ;
 *  5. fermeture du navigateur en echec : fermer() ne leve pas, le nettoyage qui suit s'execute.
 * Nettoyage : lignes ZZE2E creees ici, stocks remis a l'identique.
 * Lancement seul : node src/test/e2e/details/test-bilan-commun-0712.js
 */
const C = require('../prix-reference/commun');
const { ok, q, exec, A } = C;
const D = require('./commun-deconditionnement');

const M = 'ZZE2E-BC-' + Date.now();
const ancienne = '2026-01-02 03:04:05';

(async () => {
  /* une paire sans mouvement, instantane, suggestion ni notification du jour */
  const P = D.paires(30, 'ASC').find((x) => q("SELECT (SELECT COUNT(*) FROM t_mouvement WHERE dt_DAY = CURDATE() AND lg_FAMILLE_ID IN ('" + x.b + "','" + x.d + "'))"
    + " + (SELECT COUNT(*) FROM t_mouvement_snapshot WHERE dt_DAY = CURDATE() AND lg_FAMILLE_ID IN ('" + x.b + "','" + x.d + "'))"
    + " + (SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN ('" + x.b + "','" + x.d + "'))"
    + " + (SELECT COUNT(*) FROM notification WHERE entity_ref IN ('" + x.b + "','" + x.d + "'))") === '0');
  if (!P) {
    ok('Préparation : une paire détail / boîte sans trace du jour', false);
    A.bilan();
    return;
  }
  const stock = (id) => q("SELECT CONCAT_WS('|', IFNULL(int_NUMBER_AVAILABLE, 'NULL'), IFNULL(int_NUMBER, 'NULL')) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "'");
  const stockB = stock(P.b), stockD = stock(P.d);
  const [dispoB0, nombreB0] = stockB.split('|'), [dispoD0, nombreD0] = stockD.split('|');
  /* valeurs d'essai toutes differentes, pour qu'un champ decale se voie */
  const [dispoB, nombreB, dispoD, nombreD] = ['13', '14', '5', '6'];
  const user = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + require('../outils/poste').LOGIN + "'");
  const typeDeco = q("SELECT id FROM categorie_notification WHERE name = 'DECONDITIONNEMENT' LIMIT 1") || '21';
  let nettoye = false;
  try {
    exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 13, int_NUMBER = 14 WHERE lg_FAMILLE_ID = '" + P.b + "';"
      + " UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 5, int_NUMBER = 6 WHERE lg_FAMILLE_ID = '" + P.d + "'");
    /* ---- 1. stock NULL ---- */
    exec("UPDATE t_famille_stock SET int_NUMBER = NULL WHERE lg_FAMILLE_ID = '" + P.b + "'");
    let r = D.releve(P);
    ok('1. Boîte à int_NUMBER NULL : releve() garde chaque champ à sa place (nb vide, nd = ' + nombreD + ', sd = ' + dispoD + ')',
      r.nb === null && String(r.nd) === nombreD && String(r.sd) === dispoD && String(r.sb) === dispoB && r.decoB === '' && r.mvtB === 0, JSON.stringify(r));
    exec("UPDATE t_famille_stock SET int_NUMBER = " + nombreB + ", int_NUMBER_AVAILABLE = NULL WHERE lg_FAMILLE_ID = '" + P.b + "'");
    r = D.releve(P);
    ok('1. Boîte à int_NUMBER_AVAILABLE NULL : sb vide, les autres champs à leur place', r.sb === null && String(r.sd) === dispoD && String(r.nb) === nombreB && String(r.nd) === nombreD,
      JSON.stringify(r));
    const S1 = new D.Sauvegarde([P]);
    exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 5 WHERE lg_FAMILLE_ID = '" + P.b + "'");
    ok('1. Sauvegarde : un stock NULL est remis à NULL', S1.remettre() === true && stock(P.b) === 'NULL|' + nombreB, stock(P.b));
    exec("UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = " + dispoB + " WHERE lg_FAMILLE_ID = '" + P.b + "'");

    /* ---- 2. suggestion existante modifiee ---- */
    /* valeurs lues d'abord : un declencheur de t_suggestion_order_details ecrit dans t_famille (pas d'INSERT ... SELECT) */
    const [gros, pafB] = q("SELECT CONCAT_WS('|', lg_GROSSISTE_ID, int_PAF) FROM t_famille WHERE lg_FAMILLE_ID = '" + P.b + "'").split('|');
    exec("INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, int_NUMBER, dt_CREATED, dt_UPDATED, str_STATUT)"
      + " VALUES ('" + M + "-SO', 'ZZE2E', '" + gros + "', 1, '" + ancienne + "', '" + ancienne + "', 'is_Process');"
      + " INSERT INTO t_suggestion_order_details (lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, lg_GROSSISTE_ID, lg_FAMILLE_ID, int_NUMBER, int_PRICE, dt_CREATED, dt_UPDATED, str_STATUT)"
      + " VALUES ('" + M + "-SD', '" + M + "-SO', '" + gros + "', '" + P.b + "', 4, " + Number(pafB) + ", '" + ancienne + "', '" + ancienne + "', 'is_Process')");
    let av = D.releve(P);
    exec("UPDATE t_suggestion_order_details SET int_NUMBER = 7 WHERE lg_SUGGESTION_ORDER_DETAILS_ID = '" + M + "-SD'");
    let ec = D.ecarts(D.releve(P), av);
    ok('2. Quantité d\'une ligne de suggestion existante changée (4 → 7) : vue par le relevé (' + ec.join(' ; ') + ')', ec.length > 0);
    av = D.releve(P);
    exec("UPDATE t_suggestion_order_details SET dt_UPDATED = NOW() WHERE lg_SUGGESTION_ORDER_DETAILS_ID = '" + M + "-SD'");
    ec = D.ecarts(D.releve(P), av);
    ok('2. Date seule d\'une ligne existante changée : vue par le relevé (' + ec.join(' ; ') + ')', ec.length > 0);
    /* 4e passage Codex (07/12) : ligne deplacee vers une autre suggestion, champs projetes inchanges ; statut change */
    exec("INSERT INTO t_suggestion_order (lg_SUGGESTION_ORDER_ID, str_REF, lg_GROSSISTE_ID, int_NUMBER, dt_CREATED, dt_UPDATED, str_STATUT)"
      + " VALUES ('" + M + "-SO2', 'ZZE2E', '" + gros + "', 1, '" + ancienne + "', '" + ancienne + "', 'is_Process')");
    av = D.releve(P);
    exec("UPDATE t_suggestion_order_details SET lg_SUGGESTION_ORDER_ID = '" + M + "-SO2', dt_UPDATED = (SELECT x.d FROM (SELECT dt_UPDATED d FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID = '" + M + "-SD') x)"
      + " WHERE lg_SUGGESTION_ORDER_DETAILS_ID = '" + M + "-SD'");
    ec = D.ecarts(D.releve(P), av);
    ok('2. Ligne existante déplacée vers une autre suggestion (quantité, prix, date, statut inchangés) : vue par le relevé (' + ec.join(' ; ') + ')', ec.length > 0);
    const S2 = new D.Sauvegarde([P]);
    exec("UPDATE t_suggestion_order_details SET str_STATUT = 'is_Closed', lg_SUGGESTION_ORDER_ID = '" + M + "-SO' WHERE lg_SUGGESTION_ORDER_DETAILS_ID = '" + M + "-SD'");
    const rendu2 = S2.remettre();
    const ligne2 = q("SELECT CONCAT_WS('|', lg_SUGGESTION_ORDER_ID, str_STATUT) FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID = '" + M + "-SD'");
    ok("2. remettre() rend le statut et la suggestion d'une ligne existante (" + ligne2 + ')', rendu2 === true && ligne2 === M + '-SO2|is_Process', 'remettre ' + rendu2 + ' / ' + ligne2);

    /* ---- 3. contenu des notifications ---- */
    const donnees = (k, sb, u, sd) => JSON.stringify({ detail: [{ code: P.bcip, description: 'ZZE2E', quantite: k, quantiteInit: sb, quantiteFinale: sb - k,
      detail: [{ code: P.dcip, description: 'ZZE2E', quantite: u, quantiteInit: sd, quantiteFinale: sd + u }] }], type: 'Déconditionnement' });
    const sb0 = Number(dispoB), sd0 = Number(dispoD);
    exec("INSERT INTO notification (id, created_at, modfied_at, user_id, message, statut, type_notification, entity_ref, donnees) VALUES ('" + M + "-N1', NOW(), NOW(), '" + user
      + "', 'ZZE2E', 'NOT_SEND', " + typeDeco + ", '" + P.b + "', '" + donnees(2, sb0, 2 * P.c, sd0).replace(/'/g, "''") + "')");
    av = D.releve(P);
    const juste = D.attendu(P, Object.assign({}, av, { notif: av.notif - 1, notifC: '' }), 2, 'fiche');
    ok('3. attendu() décrit le contenu de la notification d\'un déconditionnement de 2 boîtes (' + juste.notifC + ')',
      juste.notifC !== undefined && av.notifC === juste.notifC, 'relevé ' + av.notifC + ' / attendu ' + juste.notifC);
    exec("UPDATE notification SET donnees = '" + donnees(3, sb0, 2 * P.c, sd0).replace(/'/g, "''") + "' WHERE id = '" + M + "-N1'");
    ec = D.ecarts(D.releve(P), av);
    ok('3. Notification au mauvais nombre de boîtes (3 au lieu de 2), même entité et même compte : vue par le relevé (' + ec.join(' ; ') + ')', ec.length > 0);
    exec("UPDATE notification SET donnees = '" + donnees(2, sb0, 2 * P.c + 1, sd0).replace(/'/g, "''") + "' WHERE id = '" + M + "-N1'");
    ec = D.ecarts(D.releve(P), av);
    ok('3. Notification aux unités du détail fausses : vue par le relevé (' + ec.join(' ; ') + ')', ec.length > 0);
    /* 4e passage Codex (07/12) : element en trop (2e detail) et libelle faux, premiers elements intacts */
    const juste3 = JSON.parse(donnees(2, sb0, 2 * P.c, sd0));
    exec("UPDATE notification SET donnees = '" + JSON.stringify(juste3).replace(/'/g, "''") + "' WHERE id = '" + M + "-N1'");
    av = D.releve(P);
    const enTrop = JSON.parse(JSON.stringify(juste3));
    enTrop.detail[0].detail.push({ code: 'ZZE2E', description: 'en trop', quantite: 1, quantiteInit: 0, quantiteFinale: 1 });
    exec("UPDATE notification SET donnees = '" + JSON.stringify(enTrop).replace(/'/g, "''") + "' WHERE id = '" + M + "-N1'");
    ec = D.ecarts(D.releve(P), av);
    ok('3. Notification avec un 2e détail en trop, premiers éléments intacts : vue par le relevé (' + ec.join(' ; ') + ')', ec.length > 0);
    const autreBoite = JSON.parse(JSON.stringify(juste3));
    autreBoite.detail.push({ code: 'ZZE2E', description: 'en trop', quantite: 1, quantiteInit: 1, quantiteFinale: 0, detail: [] });
    exec("UPDATE notification SET donnees = '" + JSON.stringify(autreBoite).replace(/'/g, "''") + "' WHERE id = '" + M + "-N1'");
    ec = D.ecarts(D.releve(P), av);
    ok('3. Notification avec une 2e boîte en trop : vue par le relevé (' + ec.join(' ; ') + ')', ec.length > 0);
    /* 4e passage Codex (07/12) : deux deconditionnements dans la meme seconde, identifiants en ordre inverse des stocks :
       le releve les range comme les mouvements (la boite qui descend : stock avant decroissant) */
    /* meme seconde, prise maintenant : une date fixe (07/12) sortait du releve, qui ne lit que depuis le debut du test */
    const memeSeconde = q('SELECT NOW()');
    exec("DELETE FROM notification WHERE id LIKE '" + M + "-N%';"
      + " INSERT INTO notification (id, created_at, modfied_at, user_id, message, statut, type_notification, entity_ref, donnees) VALUES"
      + " ('" + M + "-NA', '" + memeSeconde + "', NOW(), '" + user + "', 'ZZE2E', 'NOT_SEND', " + typeDeco + ", '" + P.b + "', '" + donnees(1, sb0 - 1, P.c, sd0 + P.c).replace(/'/g, "''") + "'),"
      + " ('" + M + "-NB', '" + memeSeconde + "', NOW(), '" + user + "', 'ZZE2E', 'NOT_SEND', " + typeDeco + ", '" + P.b + "', '" + donnees(1, sb0, P.c, sd0).replace(/'/g, "''") + "')");
    const tri = D.releve(P).notifC.split(',').map((c) => c.split('/')[2]);
    ok('3. Deux notifications de la même seconde rangées par stock de boîte décroissant (' + tri.join(', ') + '), quel que soit l\u2019identifiant',
      tri.join(',') === [sb0, sb0 - 1].join(','), tri.join(','));

    exec("DELETE FROM notification WHERE id LIKE '" + M + "%'; DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID LIKE '" + M + "%';"
      + " DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID LIKE '" + M + "%'");

    /* ---- 4. dt_UPDATED d'un mouvement et d'un instantane existants ---- */
    exec("INSERT INTO t_mouvement (lg_MOUVEMENT_ID, lg_FAMILLE_ID, lg_USER_ID, P_KEY, str_TYPE_ACTION, str_ACTION, dt_DAY, dt_CREATED, dt_UPDATED, str_STATUT, int_NUMBER, int_NUMBERTRANSACTION, lg_EMPLACEMENT_ID)"
      + " VALUES ('" + M + "-MV', '" + P.b + "', '" + user + "', '" + M + "', 'REMOVE', 'DECONDITIONNEMENT', CURDATE(), '" + ancienne + "', '" + ancienne + "', 'enable', 7, 1, '1');"
      + " INSERT INTO t_mouvement_snapshot (lg_MOUVEMENT_SNAPSHOT_ID, lg_FAMILLE_ID, dt_DAY, dt_CREATED, dt_UPDATED, str_STATUT, int_STOCK_JOUR, int_STOCK_DEBUT, int_NUMBERTRANSACTION, lg_EMPLACEMENT_ID)"
      + " VALUES ('" + M + "-SN', '" + P.d + "', CURDATE(), '" + ancienne + "', '" + ancienne + "', 'enable', 9, 9, 2, '1')");
    const S4 = new D.Sauvegarde([P]);
    exec("UPDATE t_mouvement SET int_NUMBER = 8, int_NUMBERTRANSACTION = 2, dt_UPDATED = NOW() WHERE lg_MOUVEMENT_ID = '" + M + "-MV';"
      + " UPDATE t_mouvement_snapshot SET int_STOCK_JOUR = 8, dt_UPDATED = NOW() WHERE lg_MOUVEMENT_SNAPSHOT_ID = '" + M + "-SN'");
    const rendu = S4.remettre();
    const mv = q("SELECT CONCAT_WS('|', int_NUMBER, int_NUMBERTRANSACTION, dt_UPDATED) FROM t_mouvement WHERE lg_MOUVEMENT_ID = '" + M + "-MV'");
    const sn = q("SELECT CONCAT_WS('|', int_STOCK_JOUR, dt_UPDATED) FROM t_mouvement_snapshot WHERE lg_MOUVEMENT_SNAPSHOT_ID = '" + M + "-SN'");
    ok('4. remettre() rend le mouvement du jour (quantité, transactions, dt_UPDATED) et l\'instantané (stock, dt_UPDATED)',
      rendu === true && mv === '7|1|' + ancienne && sn === '9|' + ancienne, 'remettre ' + rendu + ' / mouvement ' + mv + ' / instantané ' + sn);
    exec("UPDATE t_mouvement SET dt_UPDATED = NOW() WHERE lg_MOUVEMENT_ID = '" + M + "-MV'");
    ok('4. L\'empreinte voit un dt_UPDATED changé sur un mouvement existant', S4.empreinte() !== S4.empreinte0);
    exec("UPDATE t_mouvement SET dt_UPDATED = '" + ancienne + "' WHERE lg_MOUVEMENT_ID = '" + M + "-MV'");

    /* ---- 5. fermeture du navigateur en echec ---- */
    let apres = false, leve = null;
    try {
      try {
        await (D.fermer || ((b) => b.close()))({ close: async () => { throw new Error('Target closed (essai)'); } });
      } finally {
        apres = true;
      }
    } catch (e) {
      leve = e.message;
    }
    ok('5. Fermeture du navigateur en échec : aucune exception, le nettoyage qui suit s\'exécute', apres && leve === null, String(leve));
  } catch (e) {
    ok('Déroulement sans exception', false, e.stack);
  } finally {
    exec("DELETE FROM t_suggestion_order_details WHERE lg_SUGGESTION_ORDER_DETAILS_ID LIKE '" + M + "%'; DELETE FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID LIKE '" + M + "%';"
      + " DELETE FROM notification WHERE id LIKE '" + M + "%'; DELETE FROM t_mouvement WHERE lg_MOUVEMENT_ID LIKE '" + M + "%';"
      + " DELETE FROM t_mouvement_snapshot WHERE lg_MOUVEMENT_SNAPSHOT_ID LIKE '" + M + "%';"
      + " UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = " + dispoB0 + ", int_NUMBER = " + nombreB0 + " WHERE lg_FAMILLE_ID = '" + P.b + "';"
      + " UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = " + dispoD0 + ", int_NUMBER = " + nombreD0 + " WHERE lg_FAMILLE_ID = '" + P.d + "';");
    nettoye = stock(P.b) === stockB && stock(P.d) === stockD
      && q("SELECT (SELECT COUNT(*) FROM t_suggestion_order WHERE lg_SUGGESTION_ORDER_ID LIKE '" + M + "%') + (SELECT COUNT(*) FROM notification WHERE id LIKE '" + M + "%')"
        + " + (SELECT COUNT(*) FROM t_mouvement WHERE lg_MOUVEMENT_ID LIKE '" + M + "%') + (SELECT COUNT(*) FROM t_mouvement_snapshot WHERE lg_MOUVEMENT_SNAPSHOT_ID LIKE '" + M + "%')") === '0';
    ok('Nettoyage : lignes ZZE2E retirées, stocks remis à l\'identique', nettoye, stock(P.b) + ' / ' + stock(P.d));
    A.bilan();
  }
})();
