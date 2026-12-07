/* GESTION DES DETAILS, LOT 5 (05/12/2026) : aides communes aux tests de deconditionnement (fiche article et onglet
 * « Suggestion détail »).
 *  - paires(n, ordre) : n couples detail / boite de laborex_v1_db, actifs, contenance 2 a 100, CIP uniques, un seul
 *    stock chacun (emplacement 1), seuil de suggestion 0 ;
 *  - Sauvegarde(ids) : fiches (contenance, seuil, statut), stocks (valeurs NULL comprises), mouvements et instantanes
 *    du jour, lignes de suggestion de ces produits et suggestions automatiques de leurs grossistes ; remettre() rend
 *    tout a l'identique et retire ce que le test a ecrit depuis DEBUT sur ces produits (deconditionnements,
 *    hmvtproduit, operations, journal, notifications, lignes et suggestions creees par la suggestion automatique,
 *    codes grossiste qu'elle a crees). Codex 06/12 : un stock NULL n'etait pas remis, une suggestion creee pendant
 *    l'essai restait ;
 *  - releve(paire) : stocks et traces d'une paire, pour les bilans avant / apres, y compris l'instantane du jour
 *    (t_mouvement_snapshot) de la boite et du detail et les notifications de la boite (Codex 06/12 : ils manquaient
 *    au bilan, un code qui ne mettait plus l'instantane a jour restait vert).
 */
const C = require('../prix-reference/commun');
const { q, exec } = C;

const liste = (ids) => "('" + ids.join("','") + "')";
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const COLONNES_MVT = ['lg_MOUVEMENT_ID', 'lg_FAMILLE_ID', 'lg_USER_ID', 'P_KEY', 'str_TYPE_ACTION', 'str_ACTION', 'dt_DAY', 'dt_CREATED', 'dt_UPDATED', 'str_STATUT',
  'int_NUMBER', 'int_NUMBERTRANSACTION', 'lg_EMPLACEMENT_ID'];
const LIGNE_MVT = "CONCAT_WS('|', " + COLONNES_MVT.map((c) => "IFNULL(" + c + ", 'NULL')").join(', ') + ')';
const TYPE_NOTIF_DECO = q("SELECT IFNULL((SELECT id FROM categorie_notification WHERE name = 'DECONDITIONNEMENT' LIMIT 1), 'absent')");
const tableOperation = () => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_deconditionnement_operation'") === '1';

function paires(n, ordre, exclure) {
  const brut = q("SELECT GROUP_CONCAT(CONCAT_WS(':', d.lg_FAMILLE_ID, b.lg_FAMILLE_ID, d.int_CIP, b.int_CIP, b.int_NUMBERDETAIL, b.int_SEUIL_MIN) ORDER BY b.int_CIP " + ordre + " SEPARATOR ',') FROM ("
    + "SELECT d.lg_FAMILLE_ID FROM t_famille d JOIN t_famille b ON b.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID"
    + " WHERE d.bool_DECONDITIONNE = 1 AND d.str_STATUT = 'enable' AND b.str_STATUT = 'enable' AND b.int_NUMBERDETAIL BETWEEN 2 AND 100"
    + " AND COALESCE(d.int_SEUILDETAIL, 0) = 0 AND b.int_SEUIL_MIN IS NOT NULL AND b.int_SEUIL_MIN BETWEEN 0 AND 1000"
    + " AND b.int_CIP REGEXP '^[0-9]{6,8}$' AND d.int_CIP REGEXP '^[0-9]{6,8}D$'"
    + (exclure && exclure.length ? ' AND d.lg_FAMILLE_ID NOT IN ' + liste(exclure) : '')
    + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = d.int_CIP) = 1 AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = b.int_CIP) = 1"
    + " AND (SELECT COUNT(*) FROM t_famille x WHERE x.lg_FAMILLE_PARENT_ID = b.lg_FAMILLE_ID) = 1"
    + " AND (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID) = 1"
    + " AND (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = d.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable') = 1"
    + " AND (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = b.lg_FAMILLE_ID) = 1"
    + " AND (SELECT COUNT(*) FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = b.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable') = 1"
    + ' ORDER BY b.int_CIP ' + ordre + ' LIMIT ' + n + ") x JOIN t_famille d ON d.lg_FAMILLE_ID = x.lg_FAMILLE_ID JOIN t_famille b ON b.lg_FAMILLE_ID = d.lg_FAMILLE_PARENT_ID");
  return (brut ? brut.split(',') : []).map((l) => {
    const c = l.split(':');
    return { d: c[0], b: c[1], dcip: c[2], bcip: c[3], c: Number(c[4]), seuilMin: Number(c[5]) };
  });
}

class Sauvegarde {
  constructor(lst) {
    this.lst = lst;
    this.ids = [].concat(...lst.map((x) => [x.d, x.b]));
    this.cips = [].concat(...lst.map((x) => [x.dcip, x.bcip]));
    this.fiche = {};
    for (const id of this.ids) {
      const f = q("SELECT CONCAT_WS('|', IFNULL(int_SEUILDETAIL, 'NULL'), IFNULL(int_NUMBERDETAIL, 'NULL'), str_STATUT, IFNULL(bool_SUGGERABLE + 0, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'").split('|');
      const s = q("SELECT CONCAT_WS('|', IFNULL(int_NUMBER_AVAILABLE, 'NULL'), IFNULL(int_NUMBER, 'NULL')) FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "'").split('|');
      this.fiche[id] = { seuil: f[0], nb: f[1], statut: f[2], sugg: f[3], dispo: s[0], nombre: s[1] };
    }
    /* 07/12 (Codex, 2e passage) : la ligne entiere, dt_UPDATED compris ; un test qui le changeait laissait sa trace */
    this.mvt = this.lignes('SELECT ' + LIGNE_MVT + ' FROM t_mouvement WHERE dt_DAY = CURDATE() AND lg_FAMILLE_ID IN ' + liste(this.ids));
    this.snap = this.lignes("SELECT CONCAT_WS('|', lg_MOUVEMENT_SNAPSHOT_ID, int_STOCK_JOUR, int_STOCK_DEBUT, int_NUMBERTRANSACTION, IFNULL(dt_UPDATED, 'NULL')) FROM t_mouvement_snapshot WHERE dt_DAY = CURDATE() AND lg_FAMILLE_ID IN " + liste(this.ids));
    this.sugg = this.lignes("SELECT CONCAT_WS('|', lg_SUGGESTION_ORDER_DETAILS_ID, IFNULL(int_NUMBER, 'NULL'), IFNULL(int_PRICE, 'NULL'), IFNULL(dt_UPDATED, 'NULL'), lg_SUGGESTION_ORDER_ID, IFNULL(str_STATUT, 'NULL')) FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN " + liste(this.ids));
    this.ordres = this.lignes("SELECT CONCAT_WS('|', lg_SUGGESTION_ORDER_ID, IFNULL(dt_UPDATED, 'NULL')) FROM t_suggestion_order WHERE " + this.grossistes());
    this.empreinte0 = this.empreinte();
  }

  /** suggestions des grossistes de ces produits (la suggestion automatique y ajoute ses lignes) */
  grossistes() {
    return 'lg_GROSSISTE_ID IN (SELECT lg_GROSSISTE_ID FROM t_famille WHERE lg_FAMILLE_ID IN ' + liste(this.ids) + ' AND lg_GROSSISTE_ID IS NOT NULL)';
  }

  lignes(sql) {
    const r = q('SELECT GROUP_CONCAT(x SEPARATOR \'#\') FROM (' + sql.replace(/^SELECT /, 'SELECT ').replace(/ FROM /, ' AS x FROM ') + ') t');
    return r && r !== 'NULL' ? r.split('#').map((l) => l.split('|')) : [];
  }

  /** fiches, stocks, mouvements et instantanes du jour, deconditionnements et traces depuis DEBUT */
  empreinte() {
    const L = liste(this.ids);
    return q("SELECT CONCAT_WS(' ## ',"
      + " (SELECT GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_ID, IFNULL(int_SEUILDETAIL, 'NULL'), IFNULL(int_NUMBERDETAIL, 'NULL'), str_STATUT, IFNULL(bool_SUGGERABLE + 0, 'NULL')) ORDER BY lg_FAMILLE_ID) FROM t_famille WHERE lg_FAMILLE_ID IN " + L + '),'
      + " (SELECT GROUP_CONCAT(CONCAT_WS('|', lg_FAMILLE_STOCK_ID, IFNULL(int_NUMBER_AVAILABLE, 'NULL'), IFNULL(int_NUMBER, 'NULL')) ORDER BY lg_FAMILLE_STOCK_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN " + L + '),'
      + " (SELECT GROUP_CONCAT(" + LIGNE_MVT + " ORDER BY lg_MOUVEMENT_ID) FROM t_mouvement WHERE dt_DAY = CURDATE() AND lg_FAMILLE_ID IN " + L + '),'
      + " (SELECT GROUP_CONCAT(CONCAT_WS('|', lg_MOUVEMENT_SNAPSHOT_ID, int_STOCK_JOUR, int_STOCK_DEBUT, int_NUMBERTRANSACTION, IFNULL(dt_UPDATED, 'NULL')) ORDER BY lg_MOUVEMENT_SNAPSHOT_ID) FROM t_mouvement_snapshot WHERE dt_DAY = CURDATE() AND lg_FAMILLE_ID IN " + L + '),'
      + " (SELECT COUNT(*) FROM t_deconditionnement WHERE lg_FAMILLE_ID IN " + L + " AND dt_CREATED >= '" + DEBUT + "'),"
      + " (SELECT COUNT(*) FROM hmvtproduit WHERE lg_FAMILLE_ID IN " + L + " AND createdAt >= '" + DEBUT + "'),"
      + " (SELECT GROUP_CONCAT(CONCAT_WS('|', lg_SUGGESTION_ORDER_DETAILS_ID, IFNULL(int_NUMBER, 'NULL'), IFNULL(int_PRICE, 'NULL'), IFNULL(dt_UPDATED, 'NULL'), lg_SUGGESTION_ORDER_ID, IFNULL(str_STATUT, 'NULL')) ORDER BY lg_SUGGESTION_ORDER_DETAILS_ID) FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN " + L + '),'
      + " (SELECT GROUP_CONCAT(CONCAT_WS('|', lg_SUGGESTION_ORDER_ID, IFNULL(dt_UPDATED, 'NULL')) ORDER BY lg_SUGGESTION_ORDER_ID) FROM t_suggestion_order WHERE " + this.grossistes() + '),'
      + " (SELECT COUNT(*) FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN " + L + '),'
      + " (SELECT COUNT(*) FROM notification WHERE entity_ref IN " + L + " AND created_at >= '" + DEBUT + "'),"
      + " (SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG IN " + liste(this.cips) + " AND dt_CREATED >= '" + DEBUT + "'))");
  }

  remettre() {
    const L = liste(this.ids);
    for (const id of this.ids) {
      const v = this.fiche[id];
      if (!/^(NULL|-?[0-9]+)$/.test(v.seuil) || !/^(NULL|-?[0-9]+)$/.test(v.nb) || !/^[a-z]+$/.test(v.statut) || !/^(NULL|[01])$/.test(v.sugg) || !/^(NULL|-?[0-9]+)$/.test(v.dispo) || !/^(NULL|-?[0-9]+)$/.test(v.nombre)) { continue; }
      exec('UPDATE t_famille SET int_SEUILDETAIL = ' + v.seuil + ', int_NUMBERDETAIL = ' + v.nb + ", str_STATUT = '" + v.statut + "', bool_SUGGERABLE = " + v.sugg + " WHERE lg_FAMILLE_ID = '" + id + "'"
        + ' AND (int_SEUILDETAIL <=> ' + v.seuil + ' AND int_NUMBERDETAIL <=> ' + v.nb + " AND str_STATUT = '" + v.statut + "' AND bool_SUGGERABLE <=> " + v.sugg + ') = 0;'
        + ' UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + v.dispo + ', int_NUMBER = ' + v.nombre + " WHERE lg_FAMILLE_ID = '" + id + "'"
        + ' AND (int_NUMBER_AVAILABLE <=> ' + v.dispo + ' AND int_NUMBER <=> ' + v.nombre + ') = 0;');
    }
    const garde = (rows) => (rows.length ? liste(rows.map((r) => r[0])) : "('')");
    /* chaque remise est independante : un echec n'empeche pas les suivantes */
    const essayer = (f) => { try { f(); } catch (e) { console.log('remise en echec : ' + String(e.message).slice(0, 200)); } };
    const date = (v) => (/^[0-9]{4}-[0-9]{2}-[0-9]{2} [0-9:.]+$/.test(v) ? "'" + v + "'" : 'NULL');
    /* t_mouvement_before_update force dt_UPDATED = NOW() : une ligne changee est reecrite a l'identique (suppression puis
       insertion, sans declencheur), une ligne intacte n'est pas touchee (avant : chaque ligne du jour etait mise a jour,
       donc datee de la remise) */
    const valeur = (v) => (v === 'NULL' ? 'NULL' : "'" + String(v).replace(/'/g, "''") + "'");
    for (const r of this.mvt) {
      const actuel = q('SELECT ' + LIGNE_MVT + " FROM t_mouvement WHERE lg_MOUVEMENT_ID = '" + r[0] + "'");
      if (actuel === r.join('|')) { continue; }
      essayer(() => exec("DELETE FROM t_mouvement WHERE lg_MOUVEMENT_ID = '" + r[0] + "'; INSERT INTO t_mouvement (" + COLONNES_MVT.join(', ') + ') VALUES (' + r.map(valeur).join(', ') + ');'));
    }
    for (const r of this.snap) {
      essayer(() => exec('UPDATE t_mouvement_snapshot SET int_STOCK_JOUR = ' + Number(r[1]) + ', int_STOCK_DEBUT = ' + Number(r[2]) + ', int_NUMBERTRANSACTION = ' + Number(r[3]) + ', dt_UPDATED = ' + date(r[4])
        + " WHERE lg_MOUVEMENT_SNAPSHOT_ID = '" + r[0] + "';"));
    }
    /* suggestion automatique : lignes remises ou retirees, suggestions creees pendant l'essai retirees si vides */
    const nombre = (v) => (/^-?[0-9]+$/.test(v) ? v : 'NULL');
    /* 4e passage Codex (07/12) : suggestion et statut de la ligne remis aussi (une ligne deplacee ou fermee restait) */
    const texte = (v) => (v === 'NULL' ? 'NULL' : "'" + String(v).replace(/'/g, "''") + "'");
    for (const r of this.sugg) {
      essayer(() => exec('UPDATE t_suggestion_order_details SET int_NUMBER = ' + nombre(r[1]) + ', int_PRICE = ' + nombre(r[2]) + ', dt_UPDATED = ' + date(r[3])
        + ', lg_SUGGESTION_ORDER_ID = ' + texte(r[4]) + ', str_STATUT = ' + texte(r[5]) + " WHERE lg_SUGGESTION_ORDER_DETAILS_ID = '" + r[0] + "';"));
    }
    essayer(() => exec('DELETE FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN ' + L + ' AND lg_SUGGESTION_ORDER_DETAILS_ID NOT IN ' + garde(this.sugg) + ';'
      + ' DELETE FROM t_suggestion_order WHERE ' + this.grossistes() + " AND dt_CREATED >= '" + DEBUT + "' AND lg_SUGGESTION_ORDER_ID NOT IN " + garde(this.ordres)
      + ' AND NOT EXISTS (SELECT 1 FROM t_suggestion_order_details x WHERE x.lg_SUGGESTION_ORDER_ID = t_suggestion_order.lg_SUGGESTION_ORDER_ID);'
      + ' DELETE FROM t_famille_grossiste WHERE lg_FAMILLE_ID IN ' + L + " AND dt_CREATED >= '" + DEBUT + "';"));
    for (const r of this.ordres) {
      essayer(() => exec('UPDATE t_suggestion_order SET dt_UPDATED = ' + date(r[1]) + " WHERE lg_SUGGESTION_ORDER_ID = '" + r[0] + "';"));
    }
    /* 06/12 : ce lot ne fait que supprimer (rejouable sans effet de bord) ; un verrou mortel (1213) avec une ecriture
       concurrente l'avait interrompu et laisse les traces du test : il est relance, trois fois au plus */
    const supprimer = (s) => {
      for (let essai = 1; ; essai++) {
        try { return exec(s); } catch (e) {
          if (essai >= 3 || !/^ERROR 1213 /.test(String(e.stderr || '').trimStart())) { throw e; }
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000 * essai);
        }
      }
    };
    supprimer('DELETE FROM t_mouvement WHERE dt_DAY = CURDATE() AND lg_FAMILLE_ID IN ' + L + ' AND lg_MOUVEMENT_ID NOT IN ' + garde(this.mvt) + ';'
      + ' DELETE FROM t_mouvement_snapshot WHERE dt_DAY = CURDATE() AND lg_FAMILLE_ID IN ' + L + ' AND lg_MOUVEMENT_SNAPSHOT_ID NOT IN ' + garde(this.snap) + ';'
      + ' DELETE FROM t_deconditionnement WHERE lg_FAMILLE_ID IN ' + L + " AND dt_CREATED >= '" + DEBUT + "';"
      + ' DELETE FROM hmvtproduit WHERE lg_FAMILLE_ID IN ' + L + " AND createdAt >= '" + DEBUT + "';"
      + ' DELETE FROM notification WHERE entity_ref IN ' + L + " AND created_at >= '" + DEBUT + "';"
      + ' DELETE FROM t_event_log WHERE str_TYPE_LOG IN ' + liste(this.cips) + " AND dt_CREATED >= '" + DEBUT + "';"
      + ' DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN ' + L + " AND dt_CREATED >= '" + DEBUT + "';"
      + (tableOperation() ? ' DELETE FROM t_deconditionnement_operation WHERE lg_FAMILLE_ID IN ' + L + " AND dt_CREATED >= '" + DEBUT + "';" : ''));
    return this.empreinte() === this.empreinte0;
  }
}

/** Stocks et traces d'une paire depuis DEBUT (deux operations dans la meme seconde : rangees par stock, boite qui
 * descend, detail qui monte). */
function releve(x) {
  /* 07/12 (Codex, 2e passage) : CONCAT_WS saute les NULL et decalait les champs suivants : chaque stock vaut 'NULL' */
  const r = q("SELECT CONCAT_WS('|',"
    + " IFNULL((SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + x.b + "'), 'NULL'),"
    + " IFNULL((SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + x.d + "'), 'NULL'),"
    + " IFNULL((SELECT int_NUMBER FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + x.b + "'), 'NULL'),"
    + " IFNULL((SELECT int_NUMBER FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + x.d + "'), 'NULL'),"
    + " (SELECT IFNULL(GROUP_CONCAT(int_NUMBER ORDER BY dt_CREATED, int_NUMBER), '') FROM t_deconditionnement WHERE lg_FAMILLE_ID = '" + x.b + "' AND dt_CREATED >= '" + DEBUT + "'),"
    + " (SELECT IFNULL(GROUP_CONCAT(int_NUMBER ORDER BY dt_CREATED, int_NUMBER), '') FROM t_deconditionnement WHERE lg_FAMILLE_ID = '" + x.d + "' AND dt_CREATED >= '" + DEBUT + "'),"
    + " (SELECT IFNULL(GROUP_CONCAT(CONCAT(typeMvt, '/', qteMvt, '/', qteDebut, '/', qteFinale, '/', lg_EMPLACEMENT_ID) ORDER BY createdAt, qteDebut DESC), '') FROM hmvtproduit WHERE lg_FAMILLE_ID = '" + x.b + "' AND createdAt >= '" + DEBUT + "'),"
    + " (SELECT IFNULL(GROUP_CONCAT(CONCAT(typeMvt, '/', qteMvt, '/', qteDebut, '/', qteFinale, '/', lg_EMPLACEMENT_ID) ORDER BY createdAt, qteDebut), '') FROM hmvtproduit WHERE lg_FAMILLE_ID = '" + x.d + "' AND createdAt >= '" + DEBUT + "'),"
    + " (SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_mouvement WHERE lg_FAMILLE_ID = '" + x.b + "' AND dt_DAY = CURDATE() AND str_ACTION = 'DECONDITIONNEMENT'),"
    + " (SELECT IFNULL(SUM(int_NUMBER), 0) FROM t_mouvement WHERE lg_FAMILLE_ID = '" + x.d + "' AND dt_DAY = CURDATE() AND str_ACTION = 'DECONDITIONNEMENT'),"
    + " (SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG = '" + x.bcip + "' AND dt_CREATED >= '" + DEBUT + "'),"
    + " (SELECT COUNT(*) FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN ('" + x.b + "', '" + x.d + "') AND dt_CREATED >= '" + DEBUT + "'),"
    + " (SELECT IFNULL(GROUP_CONCAT(int_STOCK_JOUR ORDER BY lg_MOUVEMENT_SNAPSHOT_ID), '') FROM t_mouvement_snapshot WHERE lg_FAMILLE_ID = '" + x.b + "' AND dt_DAY = CURDATE()),"
    + " (SELECT IFNULL(GROUP_CONCAT(int_STOCK_JOUR ORDER BY lg_MOUVEMENT_SNAPSHOT_ID), '') FROM t_mouvement_snapshot WHERE lg_FAMILLE_ID = '" + x.d + "' AND dt_DAY = CURDATE()),"
    + " (SELECT COUNT(*) FROM notification WHERE entity_ref = '" + x.b + "' AND created_at >= '" + DEBUT + "'))").split('|');
  const ops = tableOperation()
    ? q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', source, boites, contenance, unites, stock_boite_avant, stock_boite_apres, stock_detail_avant, stock_detail_apres, lg_EMPLACEMENT_ID) ORDER BY id), '') FROM t_deconditionnement_operation WHERE lg_FAMILLE_ID = '" + x.d + "' AND dt_CREATED >= '" + DEBUT + "'")
    : 'table absente';
  /* 07/12 (Codex, 2e passage) : les lignes de suggestion deja presentes, en entier (une quantite changee sur une
     ligne existante passait : seules les lignes creees etaient comptees), et le contenu des notifications de la boite
     (une notification au mauvais contenu passait avec le bon compte) */
  const suggC = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', lg_SUGGESTION_ORDER_DETAILS_ID, lg_SUGGESTION_ORDER_ID, IFNULL(int_NUMBER, 'NULL'), IFNULL(int_PRICE, 'NULL'), IFNULL(dt_UPDATED, 'NULL'), IFNULL(str_STATUT, 'NULL'))"
    + " ORDER BY lg_SUGGESTION_ORDER_DETAILS_ID SEPARATOR ' ; '), '') FROM t_suggestion_order_details WHERE lg_FAMILLE_ID IN ('" + x.b + "', '" + x.d + "')");
  const brutes = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(created_at, '~', type_notification, '~', IFNULL(donnees, '')) ORDER BY created_at, id SEPARATOR '#~#'), '') FROM notification WHERE entity_ref = '"
    + x.b + "' AND created_at >= '" + DEBUT + "'");
  /* deux operations dans la meme seconde : rangees comme les mouvements, la boite qui descend (stock avant decroissant) */
  const notifC = brutes === '' ? '' : brutes.split('#~#').map((b) => { const i = b.indexOf('~'); const c = contenuNotification(b.slice(i + 1)); return { t: b.slice(0, i), c, init: Number(c.split('/')[2]) }; })
    .sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : b.init - a.init)).map((n) => n.c).join(',');
  const nb = (v) => (v === 'NULL' ? null : Number(v));
  return { sb: nb(r[0]), sd: nb(r[1]), nb: nb(r[2]), nd: nb(r[3]), decoB: r[4], decoD: r[5], hB: r[6], hD: r[7], mvtB: Number(r[8]), mvtD: Number(r[9]), journal: Number(r[10]), sugg: Number(r[11]), snapB: r[12], snapD: r[13], notif: Number(r[14]), ops, suggC, notifC };
}

/** Contenu d'une notification de deconditionnement : boite (code / boites / stock avant / apres) > detail (code /
 * unites / stock avant / apres). */
function contenuNotification(brute) {
  const i = brute.indexOf('~');
  let j;
  try { j = JSON.parse(brute.slice(i + 1)); } catch (e) { return 'illisible:' + brute.slice(0, 80); }
  /* 4e passage Codex (07/12) : tous les elements (boites et details), un element en trop se voit */
  const boites = (j && j.detail) || [];
  return 'type ' + brute.slice(0, i) + ' ' + (boites.length ? boites : [{}]).map((b) => [b.code, b.quantite, b.quantiteInit, b.quantiteFinale].join('/') + '>'
    + ((b.detail && b.detail.length) ? b.detail : [{}]).map((d) => [d.code, d.quantite, d.quantiteInit, d.quantiteFinale].join('/')).join('+')).join(' ; ');
}

/** Fermeture du navigateur sans lever : une erreur de fermeture ne doit pas empecher le nettoyage qui suit (Codex). */
async function fermer(b) {
  try { await b.close(); } catch (e) { console.log('fermeture du navigateur en échec : ' + String(e.message).slice(0, 200)); }
}

/** Traces attendues d'un deconditionnement reussi de k boites (aucun autre ecrit).
 * D3 (decision du 05/12, option 2) : le mouvement 05 du detail porte les unites (k x contenance), comme le
 * deconditionnement automatique a la vente ; il portait le nombre de boites. Les mouvements passes ne changent pas. */
function attendu(x, av, k, source) {
  const u = k * x.c;
  const plus = (a, s) => (a ? a + ',' + s : s);
  return { sb: av.sb - k, sd: av.sd + u, nb: av.sb - k, nd: av.sd + u, decoB: plus(av.decoB, String(k)), decoD: plus(av.decoD, String(u)),
    hB: plus(av.hB, '06/' + k + '/' + av.sb + '/' + (av.sb - k) + '/1'), hD: plus(av.hD, '05/' + u + '/' + av.sd + '/' + (av.sd + u) + '/1'),
    mvtB: av.mvtB + k, mvtD: av.mvtD + u, journal: av.journal + 1, sugg: av.sugg, notif: av.notif + 1,
    /* 07/12 : contenu de la notification et lignes de suggestion existantes inchangees */
    notifC: plus(av.notifC, 'type ' + TYPE_NOTIF_DECO + ' ' + [x.bcip, k, av.sb, av.sb - k].join('/') + '>' + [x.dcip, u, av.sd, av.sd + u].join('/')), suggC: av.suggC,
    /* instantane du jour : cree au stock apres l'operation, ou deplace de la variation (boite : sortie, detail : entree) */
    snapB: av.snapB === '' ? String(av.sb - k) : /^-?[0-9]+$/.test(av.snapB) ? String(Number(av.snapB) - k) : av.snapB + ' (plusieurs)',
    snapD: av.snapD === '' ? String(av.sd + u) : /^-?[0-9]+$/.test(av.snapD) ? String(Number(av.snapD) + u) : av.snapD + ' (plusieurs)',
    ops: plus(av.ops === 'table absente' ? '' : av.ops, [source, k, x.c, u, av.sb, av.sb - k, av.sd, av.sd + u, '1'].join('/')) };
}

const ecarts = (lu, att) => Object.keys(att).filter((k) => String(lu[k]) !== String(att[k])).map((k) => k + ' : ' + lu[k] + ' / attendu ' + att[k]);

module.exports = { DEBUT, liste, paires, Sauvegarde, releve, attendu, ecarts, tableOperation, fermer };
