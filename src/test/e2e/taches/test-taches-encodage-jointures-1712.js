/*
 * Constat du 17/12 (Tenena, poste CAISSE1) : « compteur de tâches » 1 à 2,4 s et « messages à signaler » 1 à 1,6 s,
 * serveur au repos. Cause : t_tache_interne (utf8mb4) jointe aux ventes, articles et utilisateurs (utf8mb3) : MariaDB
 * convertit chaque identifiant de vente et parcourt TOUTES les ventes clôturées (1 014 101 lignes sur ferke pour une
 * seule tâche : 1,39 s).
 *
 * Le test passe par le vrai chemin de l'écran : connexion, le bandeau interroge lui-même le compteur et les messages à
 * signaler (toutes les 10 s) ; puis le menu « Tâches en attente ». Il vérifie :
 *  - structure : les 4 colonnes de jointure ont l'encodage de la colonne visée ;
 *  - plan : chaque jointure passe par la clé primaire de la table visée (plus de parcours des ventes) ;
 *  - délai : temps serveur (Server-Timing) des appels de l'écran sous un plafond ;
 *  - rapprochement : compteur de l'écran = compte en base ; grille = lignes en base (article, stock, statut) ;
 *  - bilan : seules les tâches d'essai (ZZE2E-ENC-) sont créées puis retirées.
 * Jeu varié : tâches en attente anciennes et récentes, faite, vente annulée, sans vente, quantités différentes.
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = A;

const MARQUE = 'ZZE2E-ENC-';
const PLAFOND_MS = 300;
const COLONNES = [
  ['produit_id', 't_famille', 'lg_FAMILLE_ID'],
  ['produit_id', 't_famille_stock', 'lg_FAMILLE_ID'],
  ['vente_id', 't_preenregistrement', 'lg_PREENREGISTREMENT_ID'],
  ['auteur_id', 't_user', 'lg_USER_ID'],
  ['traitee_par', 't_user', 'lg_USER_ID'],
];
const collation = (t, c) => q(`SELECT IFNULL(COLLATION_NAME, '') FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = '${t}' AND COLUMN_NAME = '${c}'`);
const nettoyer = () => exec(`DELETE FROM t_tache_interne_signal WHERE tache_id LIKE '${MARQUE}%'; DELETE FROM t_tache_interne WHERE id LIKE '${MARQUE}%'`);
const lignes = (sql) => q(sql).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
/* ventes clôturées non annulées parmi des identifiants donnés, lues par leur identifiant (aucune jointure) */
const ventesValides = (ids) => new Set(ids.length ? lignes("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN ('"
  + ids.join("','") + "') AND str_STATUT = 'is_Closed' AND IFNULL(b_IS_CANCEL, 0) = 0") : []);
/* tâches en attente visibles, calculées sans la jointure du serveur : [id, produit, quantite] */
function enAttenteVisibles() {
  const t = lignes("SELECT CONCAT_WS('|', id, produit_id, quantite, vente_id) FROM t_tache_interne WHERE statut = 'EN_ATTENTE' AND vente_id IS NOT NULL").map((x) => x.split('|'));
  const ok = ventesValides([...new Set(t.map((x) => x[3]))]);
  return t.filter((x) => ok.has(x[3]));
}
const enAttenteBase = () => enAttenteVisibles().length;
/* plan de la requete : table -> [type d'acces, cle] */
function plan(sql) {
  const lignes = q('EXPLAIN ' + sql).split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
  const r = {};
  lignes.forEach((c) => { r[c[2]] = [c[3], c[5]]; });
  return r;
}
/* metrique « app » de ServerTimingFilter ; NaN si absente (le controle de delai echoue alors, retour Codex) */
const dur = (rep) => { const m = /(?:^|,)\s*app;dur=([\d.]+)/.exec((rep.headers()['server-timing'] || '')); return m ? Number(m[1]) : NaN; };
/* pire delai, ou null si une reponse n'a pas de mesure ou n'est pas un 200 */
const pire = (l) => (l.length && l.every((x) => x.http === 200 && Number.isFinite(x.dur)) ? Math.max(...l.map((x) => x.dur)) : null);

(async () => {
  const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_TACHES_INTERNES');
  let sess, T0, moi, DEBUT;
  try {
    nettoyer();
    T0 = q('SELECT COUNT(*) FROM t_tache_interne');
    droit.remettre();
    droit.accorder();
    /* 1. structure */
    COLONNES.forEach(([col, t, c]) => {
      const a = collation('t_tache_interne', col), b = collation(t, c);
      ok(`Structure : t_tache_interne.${col} a l'encodage de ${t}.${c}`, a !== '' && a === b, a + ' / ' + b);
    });

    /* 2. jeu d'essai varie : ventes cloturees reelles, une annulee, des articles et utilisateurs reels */
    const ventes = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND IFNULL(b_IS_CANCEL, 0) = 0 ORDER BY dt_UPDATED DESC LIMIT 3").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const annulee = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND b_IS_CANCEL = 1 ORDER BY dt_UPDATED DESC LIMIT 1").trim();
    const produits = q("SELECT f.lg_FAMILLE_ID FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.str_STATUT = 'enable' ORDER BY MD5(CONCAT(f.lg_FAMILLE_ID, 'encodage-1712')) LIMIT 5").split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    moi = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`).trim();
    /* les taches d'un collegue sont signalees a l'utilisateur connecte (les siennes jamais) : c'est le cas de Tenena */
    const autre = q(`SELECT lg_USER_ID FROM t_user WHERE str_STATUT = 'enable' AND lg_USER_ID NOT IN ('00', '${moi}') ORDER BY lg_USER_ID LIMIT 1`).trim();
    ok('Précondition : 3 ventes clôturées, une annulée, 5 articles, l\'utilisateur d\'essai et un collègue', ventes.length === 3 && !!annulee && produits.length === 5 && !!moi && !!autre);
    const jeu = [
      // [n, produit, vente, quantite, statut, age en minutes, traitee_par, auteur]
      [1, produits[0], ventes[0], 1, 'EN_ATTENTE', 5, null, autre],
      [2, produits[1], ventes[1], 3, 'EN_ATTENTE', 600, null, autre],
      [3, produits[2], ventes[2], 12, 'EN_ATTENTE', 2000, null, autre],
      [4, produits[3], ventes[0], 2, 'FAITE', 30, moi, autre],
      [5, produits[4], annulee, 4, 'EN_ATTENTE', 15, null, autre],
      [6, produits[0], null, 1, 'EN_ATTENTE', 15, null, autre],
      [7, produits[3], ventes[1], 5, 'EN_ATTENTE', 10, null, moi],
    ];
    jeu.forEach(([n, prod, vente, qte, statut, age, par, auteur]) => exec("INSERT INTO t_tache_interne (id, type, reference, produit_id, cip, libelle, quantite, vente_id, vente_ref, auteur_id, cree_le, statut, traitee_par, traitee_le)"
      + ` SELECT '${MARQUE}${n}', 'VENTE_STOCK_NUL', '${MARQUE}${n}', '${prod}', f.int_CIP, f.str_NAME, ${qte}, ${vente ? "'" + vente + "'" : 'NULL'}, '${MARQUE}${n}', '${auteur}',`
      + ` NOW() - INTERVAL ${age} MINUTE, '${statut}', ${par ? "'" + par + "'" : 'NULL'}, ${par ? 'NOW()' : 'NULL'} FROM t_famille f WHERE f.lg_FAMILLE_ID = '${prod}'`));
    ok('Jeu d\'essai : 7 tâches posées (4 en attente visibles dont 1 à soi, 1 faite, 1 sur vente annulée, 1 sans vente)', q(`SELECT COUNT(*) FROM t_tache_interne WHERE id LIKE '${MARQUE}%'`) === '7');

    /* 3. plan : jointures par la cle primaire */
    const DEPUIS = " FROM t_tache_interne t JOIN t_preenregistrement v ON v.lg_PREENREGISTREMENT_ID = t.vente_id ";
    const pc = plan("SELECT COUNT(*)" + DEPUIS + " WHERE t.statut = 'EN_ATTENTE' AND v.str_STATUT = 'is_Closed' AND IFNULL(v.b_IS_CANCEL, 0) = 0");
    ok('Plan du compteur : la vente est lue par sa clé primaire (plus de parcours des ventes)', pc.v && pc.v[1] === 'PRIMARY' && pc.v[0] === 'eq_ref', JSON.stringify(pc));
    /* meme forme que TacheInterneService.liste : stock en sous-requete correlee (retour Codex) */
    const pl = plan("SELECT t.id, a.str_FIRST_NAME, tr.str_FIRST_NAME, f.int_PRICE, (SELECT s.int_NUMBER_AVAILABLE FROM t_famille_stock s WHERE s.lg_FAMILLE_ID = t.produit_id"
      + " AND s.lg_EMPLACEMENT_ID = '1' LIMIT 1)" + DEPUIS + " LEFT JOIN t_user a ON a.lg_USER_ID = t.auteur_id LEFT JOIN t_user tr ON tr.lg_USER_ID = t.traitee_par"
      + " LEFT JOIN t_famille f ON f.lg_FAMILLE_ID = t.produit_id WHERE 1 = 1");
    ok('Plan de la liste : article, auteur, traité par et stock lus par clé (jamais de parcours complet)',
      ['f', 'a', 'tr'].every((x) => pl[x] && pl[x][1] === 'PRIMARY') && pl.s && pl.s[0] !== 'ALL' && pl.v && pl.v[1] === 'PRIMARY', JSON.stringify(pl));

    /* 4. ecran : le bandeau appelle lui-meme le compteur et les messages a signaler */
    /* l'appel reel « a signaler » marque aussi les messages et taches preexistants du compte d'essai : ce que le test
       marque est remis en etat a la fin (retour Codex) */
    DEBUT = q('SELECT NOW(3)');
    sess = await A.connecter();
    const { p } = sess;
    const appels = { compteur: [], signaler: [] };
    p.on('response', async (r) => {
      const u = r.url();
      const k = /taches-internes\/compteur/.test(u) ? 'compteur' : /messages-internes\/a-signaler/.test(u) ? 'signaler' : null;
      if (k) { appels[k].push({ dur: dur(r), http: r.status(), corps: await r.json().catch(() => null) }); }
    });
    await p.evaluate(() => (typeof prestigeTachesBadge === 'function' ? prestigeTachesBadge() : null));
    const fin = Date.now() + 40000;
    while ((appels.compteur.length < 2 || appels.signaler.length < 2) && Date.now() < fin) {
      await p.waitForTimeout(1000);
      if (appels.compteur.length < 2) { await p.evaluate(() => (typeof prestigeTachesBadge === 'function' ? prestigeTachesBadge() : null)); }
    }
    ok('Écran : le bandeau a interrogé le compteur et les messages à signaler', appels.compteur.length >= 2 && appels.signaler.length >= 2,
      appels.compteur.length + ' / ' + appels.signaler.length);
    ok(`Délai : compteur sous ${PLAFOND_MS} ms côté serveur (pire des appels, chacun mesuré et en 200)`, pire(appels.compteur) !== null && pire(appels.compteur) < PLAFOND_MS,
      appels.compteur.map((x) => x.http + ':' + x.dur).join(' '));
    const signalees = appels.signaler.flatMap((x) => ((x.corps || {}).taches || []).map((t) => t.id)).filter((id) => String(id).indexOf(MARQUE) === 0).sort();
    ok('Rapprochement : sont signalées une seule fois les tâches d\'un collègue de moins de 24 h sur vente clôturée (1 et 2), jamais la sienne ni les autres',
      JSON.stringify(signalees) === JSON.stringify([MARQUE + '1', MARQUE + '2']), JSON.stringify(signalees));
    ok('Bilan : le signalement est noté en base pour ces deux tâches seulement',
      q(`SELECT GROUP_CONCAT(tache_id ORDER BY tache_id) FROM t_tache_interne_signal WHERE tache_id LIKE '${MARQUE}%' AND user_id = '${moi}'`) === MARQUE + '1,' + MARQUE + '2');
    ok(`Délai : messages à signaler sous ${PLAFOND_MS} ms côté serveur (pire des appels, chacun mesuré et en 200)`, pire(appels.signaler) !== null && pire(appels.signaler) < PLAFOND_MS,
      appels.signaler.map((x) => x.http + ':' + x.dur).join(' '));
    const dernier = appels.compteur[appels.compteur.length - 1].corps || {};
    /* depuis le 28/12 la pastille ajoute les BL a TVA incoherente */
    const tva = Number(((await p.evaluate(async () => (await fetch('../api/v1/tableau-bord/alertes?frais=1')).json())).tvaBl || {}).nombre || 0);
    const base = enAttenteBase() + tva;
    ok('Rapprochement : compteur de l\'écran = tâches en attente sur vente clôturée en base', Number(dernier.enAttente) === base,
      JSON.stringify(dernier).slice(0, 160) + ' / base ' + base + ' (' + typeof dernier.enAttente + ')');

    /* 5. menu « Tâches en attente » : chaque tache d'essai visible a son article et son stock reels */
    await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Tâches en attente');
    await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('tachesinternes')[0]; return e && e.isVisible(true) && !e.down('#grille').getStore().isLoading(); }, null, { timeout: 30000 });
    const grille = await p.evaluate((m) => Ext.ComponentQuery.query('tachesinternes')[0].down('#grille').getStore().getRange()
      .map((r) => r.raw || r.data).filter((d) => String(d.id || '').indexOf(m) === 0)
      .map((d) => [d.id, d.produitId, d.quantite, d.stockRayon].join('|')).sort(), MARQUE);
    const attendu = enAttenteVisibles().filter((x) => x[0].indexOf(MARQUE) === 0)
      .map((x) => [x[0], x[1], x[2], q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${x[1]}' AND lg_EMPLACEMENT_ID = '1' LIMIT 1`)].join('|')).sort();
    ok('Rapprochement : la grille montre exactement les 4 tâches d\'essai en attente, avec article, quantité et stock de la base',
      attendu.length === 4 && JSON.stringify(grille) === JSON.stringify(attendu), JSON.stringify(grille) + ' / ' + JSON.stringify(attendu));
  } catch (e) {
    ok('Parcours sans exception', false, String(e && e.message).slice(0, 300));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try {
      nettoyer();
      if (DEBUT && moi) {
        exec(`DELETE FROM t_tache_interne_signal WHERE user_id = '${moi}' AND signale_le >= '${DEBUT}';`
          + ` UPDATE t_message_interne_dest SET signale_le = NULL WHERE destinataire_id = '${moi}' AND signale_le >= '${DEBUT}'`);
      }
    } finally {
      droit.reprendre();
    }
    ok('Bilan : tâches d\'essai retirées, aucune autre tâche touchée', q(`SELECT COUNT(*) FROM t_tache_interne WHERE id LIKE '${MARQUE}%'`) === '0'
      && (T0 === undefined || q('SELECT COUNT(*) FROM t_tache_interne') === T0), T0);
    ok('Bilan : aucun signalement laissé par le test (tâches et messages du compte d\'essai remis comme avant)', !DEBUT || !moi
      || (q(`SELECT COUNT(*) FROM t_tache_interne_signal WHERE user_id = '${moi}' AND signale_le >= '${DEBUT}'`) === '0'
        && q(`SELECT COUNT(*) FROM t_message_interne_dest WHERE destinataire_id = '${moi}' AND signale_le >= '${DEBUT}'`) === '0'));
    ok('Bilan : droit d\'essai repris', q("SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = 'E2E-ACCORD-P_SM_TACHES_INTERNES'") === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
