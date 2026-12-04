/* TICKET MONNAIE : OUTILS COMMUNS DES TESTS D'ECRAN (lots 0 et suivants).
 *
 * Caisse du compte d'essai ouverte et cloturee par l'ecran « Ouverture/clôture caisse » (les caisses deja ouvertes sont
 * mises de cote puis rendues), ventes au comptant par l'ecran de vente (CIP tape, montant recu tape, « TERMINER LA
 * VENTE »), mouvements de caisse par l'ecran « Mouvements de caisse », lecteurs de la caisse par les memes appels que
 * les ecrans (Ticket Z, balance, gestion de caisse, mouvements, liste de caisse, recapitulatif recette).
 */
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const { ok, q } = C;
const vues = L.vues;

const FOND = Number(process.env.FOND_TM || 5000);
const ECRAN_CAISSE = 'caisseouverturecloture';
const U = C.ADMIN;
const n = (s) => Number(String(s === undefined || s === null ? '' : s).replace(/[^\d-]/g, '')) || 0;
const auJour = () => q("SELECT DATE_FORMAT(NOW(), '%Y-%m-%d')");
const heure = (decalage) => q("SELECT DATE_FORMAT(NOW() + INTERVAL " + (decalage || 0) + " MINUTE, '%H:%i')");

/* caisses deja ouvertes et fonds en attente du compte d'essai : mis de cote le temps du test, puis rendus */
const deCote = q("SELECT IFNULL(GROUP_CONCAT(ld_CAISSE_ID), '') FROM t_resume_caisse WHERE lg_USER_ID = '" + U + "' AND str_STATUT = 'is_Using'").split(',').filter(Boolean);
const fondsDeCote = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(ID_COFFRE_CAISSE, '=', str_STATUT)), '') FROM t_coffre_caisse WHERE lg_USER_ID = '" + U
  + "' AND str_STATUT IN ('is_Waiting_validation', 'is_Assign')").split(',').filter(Boolean).map((x) => x.split('='));
const caisseAvant = q("SELECT IFNULL(MAX(CONCAT_WS('|', lg_CAISSE_ID, int_SOLDE, dt_UPDATED, IFNULL(lg_UPDATED_BY, ''))), '') FROM t_caisse WHERE lg_USER_ID = '" + U + "'");
const depuis = (table, col) => "FROM " + table + " WHERE lg_USER_ID = '" + U + "' AND " + col + " >= '" + C.DEBUT + "'";

function nettoyerCaisse() {
  q("CREATE TEMPORARY TABLE e2e_tm_r AS SELECT ld_CAISSE_ID id " + depuis('t_resume_caisse', 'dt_CREATED') + ";"
    + " DELETE FROM t_billetage_details WHERE lg_BILLETAGE_ID IN (SELECT lg_BILLETAGE_ID FROM t_billetage WHERE ld_CAISSE_ID IN (SELECT id FROM e2e_tm_r));"
    + " DELETE FROM t_billetage WHERE ld_CAISSE_ID IN (SELECT id FROM e2e_tm_r);"
    + " DELETE FROM ligne_resume_caisse WHERE resume_caisse_id IN (SELECT id FROM e2e_tm_r);"
    + " DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID IN (SELECT id FROM e2e_tm_r);"
    + " DELETE FROM t_coffre_caisse WHERE lg_USER_ID = '" + U + "' AND dt_CREATED >= '" + C.DEBUT + "';"
    + " DROP TEMPORARY TABLE e2e_tm_r");
  if (caisseAvant) {
    const [id, solde, maj, par] = caisseAvant.split('|');
    q("UPDATE t_caisse SET int_SOLDE = " + solde + ", dt_UPDATED = '" + maj + "', lg_UPDATED_BY = " + (par ? "'" + par + "'" : 'NULL') + " WHERE lg_CAISSE_ID = '" + id + "'");
  } else {
    q("DELETE FROM t_caisse WHERE lg_USER_ID = '" + U + "' AND dt_CREATED >= '" + C.DEBUT + "'");
  }
  if (deCote.length) { q("UPDATE t_resume_caisse SET str_STATUT = 'is_Using' WHERE ld_CAISSE_ID IN ('" + deCote.join("','") + "')"); }
  fondsDeCote.forEach(([id, st]) => q("UPDATE t_coffre_caisse SET str_STATUT = '" + st + "' WHERE ID_COFFRE_CAISSE = '" + id + "'"));
}

/* ---- ecran « Ouverture/clôture caisse » ---- */
async function attendreCaisse(p, ouverte) {
  return p.waitForFunction(([e, o]) => {
    const v = Ext.ComponentQuery.query(e).filter((x) => x.isVisible(true))[0];
    return v && v.down('#ocOuverture').isDisabled() === o && v.down('#ocCloture').isDisabled() === !o && /ferm|ouvert/.test(v.down('#ocEtat').getEl().dom.textContent);
  }, [ECRAN_CAISSE, ouverte], { timeout: 30000 }).then(() => true).catch(() => false);
}
async function ecranCaisse(p) {
  await L.ouvrirEcran(p, ECRAN_CAISSE);
  await L.visible(p, ECRAN_CAISSE + ' #ocBtnOuvrir');
}
async function ouvrirCaisse(p) {
  await ecranCaisse(p);
  if (!(await attendreCaisse(p, false))) { throw new Error('La caisse du compte d\'essai n\'est pas fermée'); }
  const champ = await p.evaluate((e) => Ext.ComponentQuery.query(e)[0].down('#ocMontant').inputEl.id, ECRAN_CAISSE);
  await p.click('#' + champ, { clickCount: 3 });
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(FOND), { delay: 30 });
  await vues.cliquer(p, ECRAN_CAISSE + ' #ocBtnOuvrir');
  if (await vues.attendreMessage(p, 'impression', 20000)) { await vues.repondre(p, 'no'); }
  if (!(await attendreCaisse(p, true))) { throw new Error('Ouverture de caisse non confirmée par l\'écran'); }
}
/* billetage : [nombre de 10 000, 5 000, 500] */
async function cloturerCaisse(p, billets) {
  await ecranCaisse(p);
  await attendreCaisse(p, true);
  await vues.cliquer(p, ECRAN_CAISSE + ' #ocBtnCloturer');
  await p.waitForTimeout(300);
  await vues.cliquer(p, ECRAN_CAISSE + ' #ocBtnCloturer');
  await p.waitForFunction(() => { const c = Ext.getCmp('int_NB_DIX'); return c && c.isVisible(true); }, null, { timeout: 30000 });
  for (const [id, nb] of [['int_NB_DIX', billets[0]], ['int_NB_CINQ', billets[1]], ['int_NB_CINQ_CENT', billets[2]]]) {
    if (!nb) { continue; }
    await p.click('#' + (await p.evaluate((x) => Ext.getCmp(x).inputEl.id, id)));
    await p.keyboard.type(String(nb));
  }
  await p.keyboard.press('Tab');
  await vues.cliquer(p, 'window[title=BILLETAGE] button[text=VALIDER]');
  const info = await vues.attendreMessage(p, 'succès', 30000);
  if (info) { await vues.repondre(p, 'ok'); }
  return !!info && await attendreCaisse(p, false);
}

/* ---- ecran de vente ---- */
const empreinte = (p) => p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x ? x.getStore().getRange()
  .map((r) => r.get('intCIP') + ':' + r.get('intQUANTITY') + ':' + r.get('intPRICE')).join(',') : ''; }, L.GRILLE);
async function ajouter(p, cip) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cip, { delay: 15 });
  const avant = await empreinte(p);
  const rep = p.waitForResponse((r) => /\/vente\/add\/(vno|item)/.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  const r = await rep;
  await p.waitForFunction(([g, a]) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getRange()
    .map((y) => y.get('intCIP') + ':' + y.get('intQUANTITY') + ':' + y.get('intPRICE')).join(',') !== a; }, [L.GRILLE, avant], { timeout: 60000, polling: 20 });
  await p.waitForTimeout(400);
  if (r.status() !== 200) { throw new Error('Ajout refusé (' + r.status() + ') : ' + cip); }
}
/* verse(net) : ce que le client tend ; renvoie net, recu et monnaie affiches par l'ecran, duree de la cloture */
async function terminer(p, verse) {
  const net = await p.evaluate(() => testextjs.app.getController('VenteCtr').current.intPRICE);
  const tendu = verse(net);
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(tendu), { delay: 40 });
    await p.waitForTimeout(300);
    const saisi = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue()).replace(/\D/g, '')));
    if (saisi === tendu) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(600);
  const monnaieEcran = await p.evaluate(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldset] [xtype=container] #montantRemis')[0];
    return f ? Number(String(f.getValue()).replace(/[^\d]/g, '')) || 0 : null; });
  const rep = p.waitForResponse((x) => /\/vente\/cloturer\/vno/.test(x.url()), { timeout: 120000 });
  rep.catch(() => {});
  const t0 = Date.now();
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  const x = await rep;
  await p.waitForFunction((g) => { const b = Ext.ComponentQuery.query('messagebox').some((m) => m.isVisible());
    const y = Ext.ComponentQuery.query(g)[0]; return b || (y && y.getStore().getCount() === 0); }, L.GRILLE, { timeout: 60000, polling: 20 });
  const ms = Date.now() - t0;
  await p.waitForTimeout(500);
  for (let i = 0; i < 5 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
  return { http: x.status(), net, tendu, monnaieEcran, ms };
}

/* ---- ecran « Mouvements de caisse » : entree (5) ou sortie (4) en especes ---- */
async function mouvementCaisse(p, sens, montant, commentaire) {
  await L.ouvrirEcran(p, 'mvtcaissemanager');
  await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('mvtcaissemanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
  await vues.cliquer(p, 'mvtcaissemanager button[text=Créer]');
  await p.waitForFunction(() => Ext.getCmp('paydebtID') && Ext.getCmp('paydebtID').isVisible(true), null, { timeout: 20000 });
  await p.waitForTimeout(600);
  await vues.choisir(p, '#lg_TYPE_MVT_CAISSE_ID', sens === 'entree' ? /^\s*Entr/i : /^\s*Sorties? de caisse/i);
  const type = await p.evaluate(() => Ext.getCmp('lg_TYPE_MVT_CAISSE_ID').getValue());
  await p.waitForTimeout(600);
  await vues.saisir(p, '#int_MONTANT_Add_MvtCaisse', String(montant));
  await vues.saisir(p, '#str_COMMENTAIRE_MOUVEMENT', commentaire);
  await vues.cliquer(p, '#btn_clt_saveID');
  const msg = await vues.attendreMessage(p, 'imprimer le ticket', 15000);
  if (!msg) { throw new Error('Mouvement de caisse refusé : ' + (await vues.texteMessage(p))); }
  await vues.repondre(p, 'cancel');
  await p.waitForTimeout(800);
  return type;
}

/* ---- lecteurs ---- */
const lire = (p, url) => p.evaluate(async (u) => { const r = await fetch(u); const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { brut: t.slice(0, 300) }; } }, url);
const poster = (p, url, corps) => p.evaluate(async ([u, c]) => { const r = await fetch(u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(c) });
  const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { brut: t.slice(0, 300) }; } }, [url, corps]);
/* lignes [libelle, montant] d'un tableau du Z */
const paires = (t) => { const o = {}; (t || []).forEach((x) => { o[x.modeLibelle] = n(x.montant); }); return o; };
async function ticketZ(p, description, debut, fin) {
  const j = await poster(p, '../api/v1/caisse/fetch-tickez', { dtStart: auJour(), dtEnd: auJour(), hrStart: debut, hrEnd: fin, userId: U, description });
  const d = (j.data && j.data.datas) || [];
  return { caissiers: d.length, modes: paires(d[0] && d[0].modePaymentAmounts), totaux: paires(d[0] && d[0].totaux), general: paires(j.data && j.data.totaux) };
}
const cle = (o, re) => Object.keys(o).find((k) => re.test(k));
const val = (o, re) => { const k = cle(o, re); return k === undefined ? 0 : o[k]; };

function mettreDeCote() {
  if (deCote.length) { q("UPDATE t_resume_caisse SET str_STATUT = 'E2ETM' WHERE ld_CAISSE_ID IN ('" + deCote.join("','") + "')"); }
  fondsDeCote.forEach(([id]) => q("UPDATE t_coffre_caisse SET str_STATUT = 'E2ETM' WHERE ID_COFFRE_CAISSE = '" + id + "'"));
}

/* retour du 03/12 : code PIN d'essai d'un compte (empreinte PBKDF2 salee, comme util.BadgePin), pour l'accord par
 * le code PIN seul ; l'ancienne empreinte est rendue par rendrePins */
const crypto = require('crypto');
const pinsAvant = {};
function garderPin(userId) {
  if (!(userId in pinsAvant)) {
    pinsAvant[userId] = q("SELECT IFNULL((SELECT CONCAT(sel, '|', empreinte, '|', dt_maj) FROM t_badge_pin WHERE lg_USER_ID = '" + userId + "'), '')");
  }
}
function definirPin(userId, pin) {
  garderPin(userId);
  const sel = crypto.randomBytes(16).toString('base64');
  const e = crypto.pbkdf2Sync(pin, Buffer.from(sel, 'base64'), 60000, 32, 'sha256').toString('hex');
  q("REPLACE INTO t_badge_pin (lg_USER_ID, sel, empreinte, dt_maj) VALUES ('" + userId + "', '" + sel + "', '" + e + "', NOW())");
}
function rendrePins() {
  Object.keys(pinsAvant).forEach((id) => {
    q("DELETE FROM t_badge_pin WHERE lg_USER_ID = '" + id + "'");
    if (pinsAvant[id]) { const [s, e, d] = pinsAvant[id].split('|'); q("INSERT INTO t_badge_pin (lg_USER_ID, sel, empreinte, dt_maj) VALUES ('" + id + "', '" + s + "', '" + e + "', '" + d + "')"); }
    delete pinsAvant[id];
  });
}
/* le code PIN est unique (retour du 03/12) : code d'essai valide (ni quatre fois le meme chiffre, ni une suite), qui
 * n'est celui d'aucun compte de la base ni d'un code deja tire par le test. Un code tire, verifie contre chaque
 * empreinte : pas une recherche des codes existants. */
const pinsTires = new Set();
function pinLibre() {
  const lignes = q("SELECT IFNULL(GROUP_CONCAT(CONCAT(sel, '|', empreinte) SEPARATOR ' '), '') FROM t_badge_pin").split(' ').filter(Boolean).map((l) => l.split('|'));
  for (;;) {
    const p = String(crypto.randomInt(10000)).padStart(4, '0');
    const d = [1, 2, 3].map((i) => p.charCodeAt(i) - p.charCodeAt(i - 1));
    if (pinsTires.has(p) || d.every((x) => x === 0) || d.every((x) => x === 1) || d.every((x) => x === -1)) { continue; }
    if (lignes.some(([s, e]) => crypto.pbkdf2Sync(p, Buffer.from(s, 'base64'), 60000, 32, 'sha256').toString('hex') === e)) { continue; }
    pinsTires.add(p);
    return p;
  }
}
/* le code tape est-il celui de la ligne t_badge_pin du compte ? */
function pinDe(userId, pin) {
  const l = q("SELECT IFNULL((SELECT CONCAT(sel, '|', empreinte) FROM t_badge_pin WHERE lg_USER_ID = '" + userId + "'), '')");
  if (!l) { return false; }
  const [s, e] = l.split('|');
  return crypto.pbkdf2Sync(pin, Buffer.from(s, 'base64'), 60000, 32, 'sha256').toString('hex') === e;
}
/* essais d'accord ecrits par un test : ceux de ses ventes, de ses tickets ou de ses responsables d'essai */
function nettoyerAccords(ventes, responsables) {
  /* table absente sur un code d'avant le 03/12 (test joue d'abord sur l'ancien code) */
  if (q("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'ticket_monnaie_accord'") !== '1') { return; }
  const v = "'" + (ventes || []).filter(Boolean).join("','") + "'", r = "'" + (responsables || []).filter(Boolean).join("','") + "'";
  q("DELETE FROM ticket_monnaie_accord WHERE vente_id IN (" + v + ") OR approbateur_id IN (" + r + ")"
    + " OR ticket_id IN (SELECT id FROM ticket_monnaie WHERE vente_origine_id IN (" + v + "))");
}

/* plan du 04/12, point 2 : code de controle d'essai d'un ticket, pose comme l'impression qui le remet au client
 * (empreinte PBKDF2 salee du numero et du code, TicketMonnaieControle) : les tickets des tests sont crees sans
 * impression (l'imprimante du poste est reelle). Rend null pour un ticket emis avant le code ou sur un code d'avant le
 * 04/12 ; le meme code est rendu a chaque appel pour un meme ticket. */
const codesEssai = {};
function codeEssai(numero) {
  if (!numero) { return null; }
  const cle = String(numero).toUpperCase();
  if (cle in codesEssai) { return codesEssai[cle]; }
  let code = null;
  if (q("SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'ticket_monnaie' AND COLUMN_NAME = 'controle_empreinte'") === '1'
    && q("SELECT IFNULL(MAX(controle_requis), 0) FROM ticket_monnaie WHERE numero = '" + cle + "'") === '1') {
    code = String(crypto.randomInt(10000)).padStart(4, '0');
    const sel = crypto.randomBytes(16).toString('base64');
    const e = crypto.pbkdf2Sync(cle + ':' + code, Buffer.from(sel, 'base64'), 20000, 32, 'sha256').toString('hex');
    q("UPDATE ticket_monnaie SET controle_sel = '" + sel + "', controle_empreinte = '" + e + "', controle_echecs = 0, controle_le = NOW(3) WHERE numero = '" + cle + "'");
  }
  codesEssai[cle] = code;
  return code;
}
/* tape le code du ticket affiche dans le champ masque « Code du ticket » s'il est demande et vide ; rend vrai s'il a tape */
async function taperCode(p, numero) {
  const etat = await p.evaluate(() => { const v = Ext.ComponentQuery.query('ticketsmonnaie').filter((x) => x.isVisible(true))[0]; const c = v && v.down('#tmCode');
    return c && c.isVisible(true) && !c.getValue() ? { id: c.inputEl.id, numero: v.ticket && v.ticket.numero } : null; });
  const code = etat && codeEssai(numero || etat.numero);
  if (!code) { return false; }
  /* selectOnFocus d'ExtJS : une frappe aussitot apres le clic peut perdre son premier chiffre ; on relit et on refait */
  for (let essai = 0; essai < 3; essai++) {
    await p.click('#' + etat.id);
    await p.waitForTimeout(150);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(code, { delay: 20 });
    await p.waitForTimeout(200);
    if (await p.evaluate((i) => document.getElementById(i).value, etat.id) === code) { break; }
  }
  return true;
}

module.exports = { C, L, ok, q, vues, FOND, ECRAN_CAISSE, U, n, auJour, heure, depuis, deCote, nettoyerCaisse, attendreCaisse, ecranCaisse,
  ouvrirCaisse, cloturerCaisse, empreinte, ajouter, terminer, mouvementCaisse, lire, poster, paires, ticketZ, cle, val, mettreDeCote,
  definirPin, garderPin, rendrePins, pinLibre, pinDe, nettoyerAccords, codeEssai, taperCode };
