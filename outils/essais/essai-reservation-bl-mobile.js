/* 24/12, demande mobile 90 : essai de l'application 5.24.0 sur un vrai serveur. Fiche : docs/notices/ESSAI_MOBILE_5.24.0.md
 *
 *   node essai-reservation-bl-mobile.js mener [minutes]  pose un BL et trois comptes d'essai, suit la reservation en
 *                                                        direct, puis retire tout (60 min, ou fichier STOP)
 *   node essai-reservation-bl-mobile.js simuler          joue l'application par HTTP, bon et mauvais comportements :
 *                                                        prouve que le suivi voit les deux
 *   node essai-reservation-bl-mobile.js retirer          apres un arret brutal
 *
 * Variables : BASE (adresse du serveur), DB_TEST (sa base), E2E_BASE_LIBRE=1, ESSAI_DOSSIER (obligatoire, hors du depot :
 * comptes et journal). A lancer sous le verrou du domaine. Le suivi ne fait que lire. Mots de passe tires a chaque pose. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const C = require('../../src/test/e2e/mobile/commun-8788');
const { q, exec, ok } = C;
const M = 'ZZE524-', BL = M + 'BL1', LOGINS = { paul: 'zzpaul', marie: 'zzmarie', tiers: 'zztiers' };
const DOSSIER = path.resolve(process.env.ESSAI_DOSSIER || '.'), DEPOT = path.resolve(__dirname, '../..');
if (!process.env.ESSAI_DOSSIER || !path.relative(DEPOT, DOSSIER).startsWith('..') && !path.isAbsolute(path.relative(DEPOT, DOSSIER))) { console.log('ESSAI_DOSSIER : un dossier hors du dépôt est obligatoire'); process.exit(2); }
const COMPTES = Object.keys(LOGINS).map((c) => M + c), IDS = COMPTES.map((c) => `'${c}'`).join(', ');
const STOP = path.join(DOSSIER, 'STOP'), JOURNAL = path.join(DOSSIER, 'journal.txt');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

function retirer() {
  /* les comptes d'abord : ils ont tous les droits et ne doivent jamais survivre a l'essai */
  exec(`UPDATE t_user SET str_STATUT = 'disable', str_PASSWORD = '' WHERE lg_USER_ID IN (${IDS})`);
  fs.rmSync(path.join(DOSSIER, 'comptes.txt'), { force: true });
  /* un BL entre en stock ou un lot saisi a touche le stock : on ne supprime pas, on le dit */
  const touche = q(`SELECT CONCAT((SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}' AND str_STATUT <> 'enable'), '|', (SELECT COUNT(*) FROM t_lot WHERE str_REF_LIVRAISON = '${BL}'))`);
  if (touche !== '0|0') { throw new Error('BL d\'essai entré en stock ou lot saisi (' + touche + ') : comptes désactivés, le reste est gardé, à défaire à la main'); }
  exec(`DELETE FROM t_event_log WHERE str_TYPE_LOG = '${BL}' OR lg_USER_ID IN (${IDS});
    DELETE FROM t_reception_explication WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_reception_reservation WHERE lg_BON_LIVRAISON_ID = '${BL}';
    DELETE FROM t_reception_session WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}';
    DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${M}C1';
    DELETE FROM t_session_utilisateur WHERE lg_USER_ID IN (${IDS});
    DELETE FROM t_role_user WHERE lg_USER_ID IN (${IDS}); DELETE FROM t_user WHERE lg_USER_ID IN (${IDS})`);
}
const restes = () => q('SELECT ' + [['t_user', 'lg_USER_ID'], ['t_role_user', 'lg_USER_ID'], ['t_session_utilisateur', 'lg_USER_ID'], ['t_event_log', 'lg_USER_ID']]
  .map(([t, c]) => `(SELECT COUNT(*) FROM ${t} WHERE ${c} IN (${IDS}))`)
  .concat(['t_bon_livraison', 't_bon_livraison_detail', 't_reception_session', 't_reception_reservation', 't_reception_explication'].map((t) => `(SELECT COUNT(*) FROM ${t} WHERE lg_BON_LIVRAISON_ID = '${BL}')`))
  .concat([`(SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${M}C1')`, `(SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG = '${BL}')`]).join(' + '));

function poser() {
  if (restes() !== '0' || q(`SELECT COUNT(*) FROM t_user WHERE str_LOGIN IN ('${Object.values(LOGINS).join("', '")}')`) !== '0') { throw new Error('un essai précédent est encore en base, ou un de ces noms est pris : regarder, puis lancer « retirer »'); }
  try { return poserDonnees(); } catch (e) { retirer(); throw e; }
}
function poserDonnees() {
  const mdp = {}, g = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY 1 LIMIT 1");
  [['paul', 'Paul'], ['marie', 'Marie'], ['tiers', 'Tiers']].forEach(([c, nom]) => {
    mdp[c] = String(crypto.randomInt(10000000, 100000000));
    C.creerCompte(M + c, LOGINS[c], 'Essai', nom, 'disable'); // inactif tant que son mot de passe n'est pas le sien
    exec(`UPDATE t_user SET str_STATUT = 'enable', str_PASSWORD = MD5('${mdp[c]}') WHERE lg_USER_ID = '${M + c}'`);
  });
  exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import) VALUES ('${M}C1', '${M}C1', 3, '${g}', '${M}paul', 'is_Closed', NOW(), NOW(), 0, 0, 0);
    INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID, direct_import) VALUES ('${BL}', '${BL}', CURDATE(), 10000, 0, 10000, '${M}C1', 'enable', NOW(), NOW(), '${M}paul', 0)`);
  q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' AND int_CIP <> '' ORDER BY str_NAME LIMIT 3").split('\n').forEach((f, i) => exec(`INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PAF, int_PRIX_VENTE, int_PA_REEL, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK, lg_ZONE_GEO_ID)
    SELECT '${M}D${i + 1}', '${g}', lg_FAMILLE_ID, '${BL}', ${[10, 6, 24][i]}, 0, ${[10, 6, 24][i]}, 1000, 1500, 1000, 'enable', NOW(), NOW(), 0, 0, 0, lg_ZONE_GEO_ID FROM t_famille WHERE lg_FAMILLE_ID = '${f}'`));
  fs.mkdirSync(DOSSIER, { recursive: true }); fs.rmSync(STOP, { force: true });
  fs.writeFileSync(path.join(DOSSIER, 'comptes.txt'), Object.keys(LOGINS).map((c) => LOGINS[c] + '  ' + mdp[c]).join('\r\n') + '\r\n');
  return mdp;
}

/* une seule lecture : detenteur, appareil, age du signal, passages au journal des operations, quantites */
function lire() {
  const [u, a, age, depuis, passages, lignes] = q(`SELECT CONCAT_WS('|', COALESCE(r.lg_USER_ID, ''), COALESCE(r.appareil, ''),
    COALESCE((SELECT TIMESTAMPDIFF(SECOND, s.dernier_signal, NOW()) FROM t_reception_session s WHERE s.lg_BON_LIVRAISON_ID = '${BL}' AND s.lg_USER_ID = r.lg_USER_ID AND s.appareil = r.appareil), ''),
    COALESCE((SELECT s.depuis FROM t_reception_session s WHERE s.lg_BON_LIVRAISON_ID = '${BL}' AND s.lg_USER_ID = r.lg_USER_ID AND s.appareil = r.appareil), ''),
    (SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG = '${BL}' AND str_DESCRIPTION LIKE '%repris sur le m%me terminal%'),
    (SELECT GROUP_CONCAT(RIGHT(lg_BON_LIVRAISON_DETAIL, 2), '=', COALESCE(quantite_controle, '-'), ' ', COALESCE(lg_CONTROLE_USER, '-') ORDER BY 1) FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID = '${BL}'))
    FROM (SELECT 1) x LEFT JOIN t_reception_reservation r ON r.lg_BON_LIVRAISON_ID = '${BL}'`).split('|');
  return { t: Date.now(), u: u.replace(M, ''), a, age: age === '' ? null : +age, depuis, passages: +passages, lignes: lignes || '' };
}

/* Suite d'etats -> faits. La reservation ne redevient vide que par un DELETE ; une expiration laisse le detenteur. Une
   perte trop breve pour etre lue se voit quand meme : « depuis » ne repart que si le signal a ete retire ou a expire. */
class Suivi {
  constructor(ecrire) { this.ecrire = ecrire; this.av = null; this.apps = []; this.faits = []; this.libere = null; this.expire = false; }
  term(a) { if (!this.apps.includes(a)) { this.apps.push(a); } return 'terminal ' + 'ABCDEFGH'[this.apps.indexOf(a) % 8]; }
  fait(t, type, texte) { this.faits.push({ t, type }); this.ecrire(new Date(t).toLocaleTimeString('fr-FR') + '  ' + texte); }
  voir(e) {
    const p = this.av || { u: '', a: '', age: null, depuis: '', passages: e.passages, lignes: e.lignes }; this.av = e;
    const trace = e.passages > p.passages;
    if (e.u !== p.u || e.a !== p.a) {
      this.expire = false;
      if (!e.u) { this.libere = p; this.libereA = e.t; this.fait(e.t, 'LIBERE', `${p.u} libère le BL (${this.term(p.a)})`); }
      else if (p.u && p.a === e.a && !trace && (p.age === null || p.age >= 119)) { this.fait(e.t, 'PRIS', `${e.u} ouvre le BL (${this.term(e.a)}), après l'expiration de ${p.u}`); }
      else if (p.u && p.a === e.a) { this.fait(e.t, trace ? 'PASSAGE' : 'LIBERE_PUIS_PRIS', `${p.u} -> ${e.u} sur ${this.term(e.a)}` + (trace ? ' : réservation reprise sans avoir été libérée' : ' : libérée puis reprise aussitôt')); }
      else {
        this.fait(e.t, 'PRIS', `${e.u} ouvre le BL (${this.term(e.a)})` + (p.u ? `, après ${p.u} sur ${this.term(p.a)}` : ''));
        const l = this.libere;
        if (!p.u && l && l.u === e.u && l.a === e.a && e.t - this.libereA < 30000) { this.fait(e.t, 'ALERTE', `À VÉRIFIER : la réservation de ${e.u} a disparu ${Math.round((e.t - this.libereA) / 1000)} s sur le même terminal. Normal seulement si ${e.u} a fermé puis rouvert le BL.`); }
      }
    } else if (e.u && !this.expire && (e.age === null || e.age > 120)) { this.expire = true; this.fait(e.t, 'EXPIRE', `réservation de ${e.u} expirée (plus de signal depuis 120 s) : BL libre`); }
    else if (e.u && this.expire && e.age !== null && e.age <= 120) { this.expire = false; this.fait(e.t, 'REPRIS', `${e.u} redonne signe`); }
    else if (e.u && e.depuis !== p.depuis && p.age !== null && p.age < 119) { this.fait(e.t, 'ALERTE', `À VÉRIFIER : la réservation de ${e.u} a été retirée puis reprise entre deux lectures. Normal seulement si ${e.u} a fermé puis rouvert le BL.`); }
    if (e.lignes !== p.lignes) { this.fait(e.t, 'QUANTITE', 'quantités : ' + e.lignes.split(M).join('')); }
  }
}
async function suivre(suivi, fini) { while (!fini()) { suivi.voir(lire()); await pause(400); } suivi.voir(lire()); }

async function connecter(c, mdp) {
  const r = await fetch(C.API + 'v1/user/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ login: LOGINS[c], password: mdp[c] }) });
  const j = await r.json(), cookie = (r.headers.get('set-cookie') || '').split(';')[0];
  if (!j.success) { throw new Error('connexion refusée : ' + c); }
  return (m, u, corps) => C.appeler(cookie, m, u, corps);
}

async function mener(minutes) {
  poser();
  const ecrire = (s) => { console.log(s); fs.appendFileSync(JOURNAL, s + '\n'); };
  const suivi = new Suivi(ecrire), limite = Date.now() + minutes * 60000;
  let arret = false; ['SIGINT', 'SIGTERM'].forEach((s) => process.on(s, () => { arret = true; }));
  try {
  fs.writeFileSync(JOURNAL, '');
  console.log(`BL ${BL} posé. Comptes : ${path.join(DOSSIER, 'comptes.txt')}. Pour finir : créer ${STOP}`);
  await suivre(suivi, () => arret || Date.now() > limite || fs.existsSync(STOP)); } finally { retirer(); }
  ecrire(`Fin : ${suivi.faits.length} faits, ${suivi.faits.filter((f) => f.type === 'ALERTE').length} à vérifier ; restes en base : ${restes()}`);
}

async function simuler() {
  const mdp = poser(), T = 'c4'.repeat(32), U = 'd4'.repeat(32), R = `v1/reception/${BL}/reservation`, P = `v1/reception/${BL}/presence?appareil=`;
  try {
    const s = {}; for (const c of ['paul', 'marie', 'tiers']) { s[c] = await connecter(c, mdp); }
    const ouvrir = (c, a) => s[c]('POST', R, { appareil: a }), fermer = (c, a) => s[c]('DELETE', P + a);
    const jouer = async (actions) => {
      exec(`DELETE FROM t_reception_reservation WHERE lg_BON_LIVRAISON_ID = '${BL}'; DELETE FROM t_reception_session WHERE lg_BON_LIVRAISON_ID = '${BL}'`);
      let fini = false; const suivi = new Suivi((x) => console.log('      ' + x)), boucle = suivre(suivi, () => fini);
      await pause(1200); const codes = []; for (const a of actions) { const r = await a(); if (r) { codes.push(r.http); } await pause(1200); }
      fini = true; await boucle; return codes.join(',') + ' ' + suivi.faits.map((f) => f.type).join(' ');
    };
    const vieillir = async () => exec(`UPDATE t_reception_session SET dernier_signal = NOW() - INTERVAL 121 SECOND WHERE lg_BON_LIVRAISON_ID = '${BL}'`);
    const cas = async (nom, attendu, actions) => { const v = await jouer(actions); ok(nom, v === attendu, v); };
    const vus = await s.marie('GET', 'v1/commande/list-bons?query=' + BL);
    ok('Le BL est dans la liste lue par l\'application', vus.http === 200 && vus.brut.includes(BL), vus.http);
    await cas('5.24 : Paul libère, Marie prend, l\'autre terminal est refusé', '200,200,200,409 PRIS LIBERE PRIS', [() => ouvrir('paul', T), () => fermer('paul', T), () => ouvrir('marie', T), () => ouvrir('tiers', U)]);
    await cas('Libération trop rapide pour être vue vide : reconnue sans trace', '200,200 PRIS LIBERE_PUIS_PRIS', [() => ouvrir('paul', T), async () => { await fermer('paul', T); return ouvrir('marie', T); }]);
    await cas('Libération non partie : passage direct', '200,200 PRIS PASSAGE', [() => ouvrir('paul', T), () => ouvrir('marie', T)]);
    await cas('Défaut d\'avant : libération sous la session de Marie, alerte', '200,200,200,200 PRIS PASSAGE LIBERE PRIS ALERTE', [() => ouvrir('paul', T), () => ouvrir('marie', T), () => fermer('marie', T), () => ouvrir('marie', T)]);
    await cas('Même défaut, perte de quelques millisecondes : alerte quand même', '200,200,200 PRIS PASSAGE ALERTE', [() => ouvrir('paul', T), () => ouvrir('marie', T), async () => { await fermer('marie', T); return ouvrir('marie', T); }]);
    await cas('Marie tient le BL, signaux répétés : aucune alerte', '200,200,200,200 PRIS', [1, 2, 3, 4].map(() => () => ouvrir('marie', T)));
    await cas('Défaut d\'avant, BL pris par l\'autre terminal : Marie refusée', '200,200,200,200,409 PRIS PASSAGE LIBERE PRIS', [() => ouvrir('paul', T), () => ouvrir('marie', T), () => fermer('marie', T), () => ouvrir('tiers', U), () => ouvrir('marie', T)]);
    await cas('Réseau coupé : expiration, puis l\'autre terminal', '200,200 PRIS EXPIRE PRIS', [() => ouvrir('paul', T), vieillir, () => ouvrir('tiers', U)]);
    await cas('Quantité de Marie : vue avec son auteur', '200,202 PRIS QUANTITE', [() => ouvrir('marie', T), () => s.marie('POST', 'v1/commande/bon/items/checked-quantities', { id: M + 'D1', checked: true, checkedQuantity: 8, appareil: T })]);
    ok('Quantité lue = base', /D1=8 ZZE524-marie/.test(lire().lignes), lire().lignes);
  } finally { retirer(); }
  ok('Tout est retiré', restes() === '0', restes());
  C.fin();
}

const [mode, n] = process.argv.slice(2);
const faire = { mener: () => mener(+n || 60), simuler, retirer: async () => { retirer(); console.log('restes en base : ' + restes()); } }[mode];
if (!faire) { console.log('mener [minutes] | simuler | retirer'); process.exit(2); }
faire().catch((e) => { console.error('ERREUR : ' + e.message); process.exit(1); });
