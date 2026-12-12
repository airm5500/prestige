/* DATE DE LIVRAISON FUTURE ET CONTRÔLE DE L'HORLOGE (support du 12/12, point 20).
 *
 * Sur un site, un BL (GNA/397028) a été daté du 30/08/2028. Son mouvement d'achat prend la date de livraison : le
 * contrôle de l'horloge le comptait comme « opération de caisse datée après aujourd'hui » et tous les postes
 * affichaient « La date ou l'heure n'est pas bonne », alors que l'horloge était juste.
 *
 *  - Contrôle de l'horloge (GET v1/horloge/etat) : un achat daté de 2028 n'est plus compté ; une vente datée de 2028
 *    l'est toujours (non-régression). Les deux mouvements d'essai sont des copies marquées ZZE2E-P20, retirées à la fin.
 *  - Création du BL (POST v1/commande/creerbl, celui du bouton « Créer BL ») : date de demain ou de 2028 refusée par le
 *    serveur, motif en clair, avant toute lecture de la commande (commande d'essai inexistante : rien n'est créé).
 *  - Modification du BL (POST v1/etat-control-bon/edit, fenêtre « Modifier ») : demain et 2028 refusés, le BL et son
 *    mouvement sont inchangés ; la même modification avec la date actuelle du BL reste acceptée (pas de faux refus).
 * Le calendrier des écrans borne déjà la date à celle du poste : un poste dont l'horloge avance, une saisie au clavier
 * ou une ancienne version passaient. Sur l'ancien code : FUTUR signalé pour l'achat, dates futures acceptées.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const vues = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const MARQUE = 'ZZE2E-P20';

/* copie d'un mouvement existant du type voulu, datée du 30/08/2028, référence marquée */
function mouvementFutur(type, suffixe) {
  const cols = q("SELECT GROUP_CONCAT(CONCAT('`', COLUMN_NAME, '`') ORDER BY ORDINAL_POSITION) FROM information_schema.COLUMNS"
    + " WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'mvttransaction'").split(',');
  const id = MARQUE + '-' + suffixe;
  const val = cols.map((c) => {
    if (c === '`uuid`') return "'" + id + "'";
    if (c === '`createdAt`') return "'2028-08-30 00:00:00'";
    if (c === '`mvtdate`' || c === '`mvtDate`') return "'2028-08-30'";
    if (c === '`reference`') return "'" + id + "'";
    if (c === '`pkey`') return "'" + id + "'"; // pkey unique : une vente ou un BL n'a qu'un mouvement
    if (c === '`vente_id`') return 'NULL';
    return c;
  });
  q('INSERT INTO mvttransaction (' + cols.join(',') + ') SELECT ' + val.join(',') + ' FROM mvttransaction WHERE typeTransaction = ' + type
    + " AND uuid NOT LIKE '" + MARQUE + "%' ORDER BY createdAt DESC LIMIT 1");
  return q("SELECT COUNT(*) FROM mvttransaction WHERE uuid = '" + id + "'") === '1';
}
const nettoyer = () => q("DELETE FROM mvttransaction WHERE uuid LIKE '" + MARQUE + "%'");

(async () => {
  nettoyer();
  /* un BL valide, avec son mouvement d'achat : sa modification à l'identique ne change rien */
  const bl = q("SELECT CONCAT_WS('|', b.lg_BON_LIVRAISON_ID, DATE_FORMAT(b.dt_DATE_LIVRAISON, '%Y-%m-%d'), o.lg_GROSSISTE_ID, b.str_REF_LIVRAISON, b.int_TVA, b.int_MHT)"
    + " FROM t_bon_livraison b JOIN t_order o ON o.lg_ORDER_ID = b.lg_ORDER_ID JOIN mvttransaction m ON m.pkey = b.lg_BON_LIVRAISON_ID AND m.typeTransaction = 2"
    + " WHERE b.str_STATUT = 'is_Closed' AND b.dt_DATE_LIVRAISON <= CURDATE() AND b.int_MHT = (SELECT SUM(d.int_PAF * d.int_QTE_CMDE) FROM t_bon_livraison_detail d"
    + " WHERE d.lg_BON_LIVRAISON_ID = b.lg_BON_LIVRAISON_ID) ORDER BY b.dt_UPDATED DESC LIMIT 1").split('|');
  const [blId, blDate, grossiste, blRef, blTva, blHt] = bl;
  const empreinte = () => q("SELECT CONCAT_WS('|', b.dt_DATE_LIVRAISON, b.int_MHT, b.int_TVA, b.str_REF_LIVRAISON, m.mvtdate, m.createdAt, m.montant)"
    + " FROM t_bon_livraison b JOIN mvttransaction m ON m.pkey = b.lg_BON_LIVRAISON_ID AND m.typeTransaction = 2 WHERE b.lg_BON_LIVRAISON_ID = '" + blId + "'");
  const blAvant = blId ? empreinte() : '';
  const debut = q('SELECT NOW()');
  const ecritures = () => q("SELECT CONCAT((SELECT COUNT(*) FROM t_bon_livraison WHERE dt_CREATED >= '" + debut + "' OR str_REF_LIVRAISON LIKE 'ZZE2EP20%'), '|', (SELECT COUNT(*) FROM mvttransaction"
    + " WHERE uuid NOT LIKE '" + MARQUE + "%' AND (createdAt >= '" + debut + "' OR createdAt > NOW())))");
  const ecritures0 = ecritures();

  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  try {
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const appel = (methode, url, corps) => p.evaluate(async ([m, u, c]) => {
      const r = await fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: c ? JSON.stringify(c) : undefined });
      const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = { brut: t.slice(0, 300) }; } j.http = r.status; return j; }, [methode, url, corps]);
    const etat = async () => appel('GET', '../api/v1/horloge/etat');
    const futur = (e) => (e.anomalies || []).some((a) => a.code === 'FUTUR');

    /* 1. Contrôle de l'horloge */
    const e0 = await etat();
    ok('Précondition : le serveur compte les opérations futures (heure réelle connue), aucune au départ',
      e0.operationsFutures === 0 && !futur(e0), JSON.stringify({ operationsFutures: e0.operationsFutures, anomalies: e0.anomalies }));
    ok('Précondition : achat d\'essai daté du 30/08/2028 inséré', mouvementFutur(2, 'A'));
    const e1 = await etat();
    ok('Achat daté de 2028 : pas compté, pas de « date ou heure pas bonne »', e1.operationsFutures === 0 && !futur(e1),
      JSON.stringify({ operationsFutures: e1.operationsFutures, anomalies: e1.anomalies }));
    ok('Précondition : vente d\'essai datée du 30/08/2028 insérée', mouvementFutur(0, 'V'));
    const e2 = await etat();
    ok('Vente datée de 2028 : toujours comptée et signalée (une seule)', e2.operationsFutures === 1 && futur(e2)
      && (e2.anomalies || []).some((a) => a.code === 'FUTUR' && /^1 opération de caisse est datée/.test(a.message)),
      JSON.stringify({ operationsFutures: e2.operationsFutures, anomalies: e2.anomalies }));
    nettoyer();
    const e3 = await etat();
    ok('Mouvements d\'essai retirés : plus rien de signalé', e3.operationsFutures === 0 && !futur(e3), JSON.stringify(e3.operationsFutures));

    /* 2. Création du BL */
    const serveur = new Date(q("SELECT DATE_FORMAT(NOW(), '%Y-%m-%dT%H:%i:%s')"));
    const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const demain = iso(new Date(serveur.getTime() + 86400000));
    for (const [nom, date] of [['de demain', demain], ['du 30/08/2028', '2028-08-30']]) {
      const r = await appel('POST', '../api/v1/commande/creerbl', { refParent: MARQUE + '-COMMANDE-INEXISTANTE', ref: 'ZZE2EP20', dtStart: date, value: 0, valueTwo: 0 });
      ok('Création d\'un BL daté ' + nom + ' : refusée, motif en clair', r.success === false && /livraison refusée.*dans le futur/.test(r.msg || ''), JSON.stringify(r));
    }
    const rPasse = await appel('POST', '../api/v1/commande/creerbl', { refParent: MARQUE + '-COMMANDE-INEXISTANTE', ref: 'ZZE2EP20', dtStart: iso(serveur), value: 0, valueTwo: 0 });
    ok('Création datée d\'aujourd\'hui : la date passe (refus suivant : commande inexistante)', rPasse.success === false && /commande n'existe pas/i.test(rPasse.msg || ''), JSON.stringify(rPasse));

    /* 2 bis. Ancienne JSP de création (retour de Codex, point 20) : plus appelée par un écran, mais joignable directement */
    const jsp = (date) => p.evaluate(async (d) => {
      const corps = new URLSearchParams({ lg_ORDER_ID: 'ZZE2E-P20-COMMANDE-INEXISTANTE', str_REF_LIVRAISON: 'ZZE2EP20J', dt_DATE_LIVRAISON: d, int_MHT: '0', int_TVA: '0' });
      const r = await fetch('../webservices/commandemanagement/order/ws_transaction.jsp?mode=createBL', { method: 'POST', body: corps });
      return (await r.text()).trim().slice(0, 400); }, date);
    const j1 = await jsp('2028/08/30');
    ok('Ancienne JSP, BL daté du 30/08/2028 : refusé, motif en clair', /livraison refus.{1,2}e : le 30\/08\/2028 est dans le futur/.test(j1) /* reponse de l'ancienne JSP hors UTF-8 */, j1);

    /* 3. Modification du BL */
    ok('Précondition : un BL valide avec son mouvement d\'achat', !!blId && !!blAvant, bl.join('|'));
    const corps = (date) => ({ bonId: blId, dateLivraison: date, grossisteId: grossiste, referenceBon: blRef, tva: Number(blTva), montantHt: Number(blHt) });
    for (const [nom, date] of [['de demain', demain], ['du 30/08/2028', '2028-08-30']]) {
      const r = await appel('POST', '../api/v1/etat-control-bon/edit', corps(date));
      ok('Modification du BL : date ' + nom + ' : refusée, motif en clair', r.status === 0 && /livraison refusée.*dans le futur/.test(r.message || ''), JSON.stringify(r));
      if (r.status === 1) { await appel('POST', '../api/v1/etat-control-bon/edit', corps(blDate)); } // ancien code : on remet la date
    }
    ok('BL et mouvement d\'achat inchangés après les refus', empreinte() === blAvant, empreinte() + ' / ' + blAvant);
    const rMeme = await appel('POST', '../api/v1/etat-control-bon/edit', corps(blDate));
    ok('Modification à l\'identique (date du BL ' + blDate + ') : acceptée', rMeme.status === 1, JSON.stringify(rMeme));
    ok('Bilan : aucun BL créé, aucun mouvement nouveau ni daté dans le futur', ecritures() === ecritures0, ecritures() + ' / ' + ecritures0);
  } catch (e) {
    ok('Exécution sans erreur JavaScript', false, e.stack);
  } finally {
    nettoyer();
    ok('Nettoyage : aucun mouvement ' + MARQUE + ' restant', q("SELECT COUNT(*) FROM mvttransaction WHERE uuid LIKE '" + MARQUE + "%'") === '0');
    await b.close();
    const ko = res.filter((r) => !r.c).length;
    console.log((res.length - ko) + '/' + res.length + (ko ? ' — ' + ko + ' constat(s) reproduit(s) ou precondition(s) en echec' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
