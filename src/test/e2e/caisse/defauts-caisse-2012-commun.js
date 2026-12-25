/* OUTILS COMMUNS — DÉFAUTS DE CAISSE PRÉEXISTANTS SOUPÇONNÉS PAR CODEX LE 20/12
 * (docs/notices/codex-icone-differe-2012/codex.log, sections 2.2, 2.3 et 3).
 * Lectures par les routes des écrans : balance vente caisse (balancesalecashdepot : même calcul que l'écran
 * « Balance Vente/Caisse2 », sans le cache de session de l'écran, pour lire avant / après sur les mêmes dates) et
 * ticket Z (fetch-tickez, la route de l'écran « Ticket Z »).
 * Les ventes passent par audits/commun.js (API de l'écran de vente, nettoyage par marque ZZAUDIT).
 */
const C = require('../audits/commun');

const n = (s) => Number(String(s === undefined || s === null ? '' : s).replace(/[^\d-]/g, '')) || 0;
const aujourdhui = () => C.q('SELECT CURDATE()');
const hier = () => C.q('SELECT CURDATE() - INTERVAL 1 DAY');

/* balance d'un emplacement sur une période : chiffre d'affaires net et différé clients (total, comptant, crédit) */
async function balance(api, emplacement, du, au) {
  const r = await api('GET', '../api/v1/balance/balancesalecashdepot?dtStart=' + du + '&dtEnd=' + (au || du)
    + '&emplacementId=' + encodeURIComponent(emplacement));
  const v = (r && r.ventilation) || {};
  const d = v.differeClients || {};
  const m = (r && r.metaData) || {};
  return { ca: n(m.montantNet), differe: n(d.montant), comptant: n(d.comptant), credit: n(d.credit), brut: r };
}

/* ticket Z du compte d'essai sur une période : TOTAL DIFFERE (absent = 0) et chiffre d'affaires global */
async function ticketZ(api, du, au) {
  const r = await api('POST', '../api/v1/caisse/fetch-tickez', { dtStart: du, dtEnd: au || du, hrStart: '00:00', hrEnd: '23:59',
    userId: C.ADMIN, description: 'VENTE' });
  const totaux = (r && r.data && r.data.totaux) || [];
  const ligne = (lib) => { const l = totaux.find((t) => t.modeLibelle === lib); return l ? n(l.montant) : 0; };
  return { differe: ligne('TOTAL DIFFERE'), ca: ligne("CHIFFRE D'AFFAIRES TOTAL GLOBAL"), totaux, brut: r };
}

/* client d'essai avec compte client (porte la dette d'une vente différée) */
function client(code) {
  const id = C.MARQUE + '-CL-' + code;
  C.exec("INSERT INTO t_client (lg_CLIENT_ID, str_FIRST_NAME, str_LAST_NAME, str_STATUT, dt_CREATED) VALUES ('" + id + "', 'Client', '" + C.MARQUE + ' ' + code + "', 'enable', NOW());"
    + "INSERT INTO t_compte_client (lg_COMPTE_CLIENT_ID, lg_CLIENT_ID, str_STATUT, dt_CREATED) VALUES ('" + id + "-cpt', '" + id + "', 'enable', NOW())");
  C.etat.clients.push(id);
  return id;
}

/* mouvement de caisse de vente d'une vente : reste dû, payé, réglé, reçu */
const mouvement = (v) => {
  const r = C.q("SELECT CONCAT_WS('|', montantRestant, montantPaye, montantRegle, montantVerse, montantNet, typeReglementId, checked) FROM mvttransaction WHERE pkey = '" + v + "' LIMIT 1").split('|');
  return { reste: Number(r[0]), paye: Number(r[1]), regle: Number(r[2]), verse: Number(r[3]), net: Number(r[4]), mode: r[5], checked: r[6] };
};
/* dette du client portée par la vente (lignes actives) */
const dette = (v) => Number(C.q("SELECT IFNULL(SUM(int_PRICE_RESTE), 0) FROM t_preenregistrement_compte_client WHERE lg_PREENREGISTREMENT_ID = '" + v + "' AND str_STATUT = 'is_Closed'"));
/* somme des règlements enregistrés pour la vente */
const reglements = (v) => Number(C.q("SELECT IFNULL(SUM(montant), 0) FROM vente_reglement WHERE vente_id = '" + v + "'"));

module.exports = { C, n, aujourdhui, hier, balance, ticketZ, client, mouvement, dette, reglements };
