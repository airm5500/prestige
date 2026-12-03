/* VENTES EN ATTENTE A MINUIT (retour du 03/12).
 *
 * Constat : des ventes en attente du 02/12 (12:30 a 17:53) restaient dans « Ventes en attente » apres minuit, jusque
 * vers 1 h. Cause : la garde de nuit du 01/12 faisait partir la liste du debut du jour de vente, c'est-a-dire de la
 * VEILLE entiere tant que la garde dure (VENTE_FIN_GARDE, 06:10). Regle convenue : a minuit, les ventes en attente de
 * la veille sortent de la liste, sauf celle a cheval sur minuit (derniere activite dans les 2 minutes avant minuit, ou
 * signal de l'ecran de saisie apres minuit).
 *
 * L'heure du serveur ne se deplace pas : on se place « pendant la garde » en fixant la fin de garde deux heures apres
 * l'heure actuelle ; les ventes d'essai sont datees de la veille (preparation hors parcours teste).
 * Par les vues (admin), SERVICE CLIENT > Ventes (liste des ventes en attente) :
 *  1. rapprochement : chaque ligne de la liste = la base (reference, montant, heure) ; chaque vente que la regle
 *     designe en base est dans la liste, ni plus ni moins ;
 *  2. veille 12:30 (quantite 1), 17:53 (quantite 3) : absentes ; veille 23:59 et veille 23:40 avec signal apres minuit
 *     (a cheval) : presentes ; vente du jour : presente ; avant-veille : absente ;
 *  3. bilan : la liste filtre, elle n'efface rien : les six ventes d'essai sont intactes en base (montant, statut,
 *     lignes) ; la vente de 17:53 se reprend encore par son ticket pendant la garde (regle du 01/12 conservee) ;
 *  4. aucune erreur JavaScript, aucune fenetre du navigateur.
 * Le parametre est remis, les preventes d'essai retirees par la route de l'ecran Ventes.
 * Lancement seul : node src/test/e2e/vente/test-attente-minuit-0312.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const ADMIN = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const produits = q("SELECT f.lg_FAMILLE_ID, f.int_PRICE FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE > 20 AND f.int_PRICE > 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = ''"
  + ' ORDER BY f.int_CIP LIMIT 3').split(/\r?\n/).map((l) => l.split('\t'));
const CLE = 'VENTE_FIN_GARDE';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const avant = q(`SELECT IFNULL(MAX(str_VALUE), '<absent>') FROM t_parameters WHERE str_KEY = '${CLE}'`);
  const fixer = async (v) => {
    q(`INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED) VALUES ('${CLE}', '${v}', 'FIN DE LA GARDE DE NUIT', 'CUSTOMER', 'enable', NOW(), NOW())`
      + ` ON DUPLICATE KEY UPDATE str_VALUE = '${v}'`);
    await pause(62000); /* la valeur est relue au plus une fois par minute */
  };
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
  const erreurs = [], dialogues = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  const api = (m, u, c) => p.evaluate(([m2, u2, c2]) => new Promise((r) => Ext.Ajax.request({ url: u2, method: m2, jsonData: c2 || undefined,
    success: (x) => { try { r(JSON.parse(x.responseText)); } catch (e) { r({}); } }, failure: (x) => r({ success: false, status: x.status }) })), [m, u, c]);
  const preventes = [];
  const creer = async (k, qte, quand, signal) => {
    const [fid, pu] = produits[k % produits.length];
    const add = await api('POST', '../api/v1/vente/add/vno', { typeVenteId: '1', natureVenteId: '1', produitId: fid, itemPu: parseInt(pu, 10), qte, qteServie: qte,
      devis: false, prevente: true, remiseId: '', userVendeurId: ADMIN });
    const id = add.data && add.data.lgPREENREGISTREMENTID;
    preventes.push(id);
    await api('PUT', '../api/v1/vente/terminerprevente/' + id);
    q(`UPDATE t_preenregistrement SET dt_UPDATED = ${quand}, dt_CREATED = ${quand}, saisie_signal = ${signal || 'saisie_signal'} WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
    return { id, ref: q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`), qte };
  };
  const base = (id) => q(`SELECT CONCAT_WS('|', p.int_PRICE, p.str_STATUT, IFNULL(p.etat_saisie, ''), (SELECT GROUP_CONCAT(d.int_QUANTITY ORDER BY d.int_QUANTITY) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${id}'`);
  /* liste attendue, ecrite ici a part de l'application (meme regle, autre ecriture) */
  const attendue = (garde) => q("SELECT p.str_REF, p.int_PRICE, DATE_FORMAT(p.dt_UPDATED, '%H:%i:%s') FROM t_preenregistrement p"
    + " WHERE p.str_STATUT IN ('is_Process', 'pending') AND p.lg_NATURE_VENTE_ID <> '3' AND (p.etat_saisie IS NULL OR p.etat_saisie = 'EN_ATTENTE')"
    + ' AND EXISTS (SELECT 1 FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)'
    + ' AND p.dt_UPDATED < CURDATE() + INTERVAL 1 DAY AND (DATE(p.dt_UPDATED) = CURDATE()'
    + ` OR (DATE(p.dt_UPDATED) = CURDATE() - INTERVAL 1 DAY AND CURTIME() < '${garde}:00'`
    + '     AND (p.dt_UPDATED >= CURDATE() - INTERVAL 2 MINUTE OR p.saisie_signal >= CURDATE() - INTERVAL 2 MINUTE)))'
    + ' ORDER BY p.str_REF').split(/\r?\n/).filter(Boolean);
  const liste = async () => {
    await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager gridpanel').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('cloturerventemanager gridpanel').find((x) => x.isVisible(true)); return g && !g.getStore().isLoading() && g.getStore().lastOptions; }, null, { timeout: 60000 });
    await p.waitForTimeout(800);
    return p.evaluate(() => { const g = Ext.ComponentQuery.query('cloturerventemanager gridpanel').find((x) => x.isVisible(true)); const l = [];
      g.getStore().each((r) => l.push([r.get('strREF'), r.get('intPRICE'), r.get('heure')].join('\t'))); return l.sort(); });
  };
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const HIER = (h) => `CURDATE() - INTERVAL 1 DAY + INTERVAL '${h}' HOUR_SECOND`;
    const v1230 = await creer(0, 1, HIER('12:30:00'));
    const v1753 = await creer(1, 3, HIER('17:53:00'));
    const v2359 = await creer(2, 2, HIER('23:59:10'));
    const v2340 = await creer(0, 4, HIER('23:40:00'), 'CURDATE() + INTERVAL 20 SECOND');
    const vJour = await creer(1, 2, 'NOW() - INTERVAL 1 MINUTE');
    const vAvVeille = await creer(2, 1, 'CURDATE() - INTERVAL 1 DAY - INTERVAL 1 MINUTE');
    const toutes = [v1230, v1753, v2359, v2340, vJour, vAvVeille];
    const avantBase = {};
    toutes.forEach((v) => { avantBase[v.id] = base(v.id); });
    ok('Préparation : six préventes (veille 12:30, 17:53, 23:59, 23:40 signal après minuit ; jour ; avant-veille), quantités 1, 3, 2, 4, 2, 1',
      toutes.every((v) => v.id && /^\d{6}_\d{5}$/.test(v.ref)), toutes.map((v) => v.ref).join(' '));

    const garde = q("SELECT DATE_FORMAT(NOW() + INTERVAL 2 HOUR, '%H:%i')");
    ok('Précondition : fin de garde après l\'heure actuelle, le même jour', garde > q("SELECT DATE_FORMAT(NOW(), '%H:%i')"), garde);
    await fixer(garde);
    const ecran = await liste();
    const refs = ecran.map((l) => l.split('\t')[0]);
    /* ---- 1. rapprochement ---- */
    const att = attendue(garde);
    ok('1. Rapprochement : liste à l\'écran = base, ligne par ligne (référence, montant, heure)', ecran.join('\n') === att.join('\n'),
      'écran ' + ecran.length + ' / base ' + att.length + ' : ' + ecran.filter((l) => !att.includes(l)).concat(['|'], att.filter((l) => !ecran.includes(l))).join(' ; '));
    /* ---- 2. regle de minuit ---- */
    ok('2. Veille 12:30 et 17:53 : sorties de la liste à minuit', !refs.includes(v1230.ref) && !refs.includes(v1753.ref), refs.join(' '));
    ok('2. À cheval sur minuit (veille 23:59, et 23:40 encore en saisie après minuit) : restent', refs.includes(v2359.ref) && refs.includes(v2340.ref), refs.join(' '));
    ok('2. Vente du jour présente, avant-veille absente', refs.includes(vJour.ref) && !refs.includes(vAvVeille.ref), refs.join(' '));
    /* ---- 3. bilan ---- */
    ok('3. Bilan : la liste n\'efface rien, les six préventes sont intactes en base', toutes.every((v) => base(v.id) === avantBase[v.id]),
      toutes.map((v) => base(v.id) + ' / ' + avantBase[v.id]).join(' ; '));
    const rappel = await api('POST', '../api/v1/vente/rappel/' + v1753.id);
    ok('3. Pendant la garde, la vente de 17:53 se rappelle encore par son ticket (règle du 01/12 conservée)', rappel && rappel.success === true, JSON.stringify(rappel).slice(0, 200));
    /* comme le bouton « mettre en attente » de l'ecran : vente remise en attente, verrou de rappel rendu */
    await api('POST', '../api/v1/vente-saisie/' + v1753.id + '/attente');
    await api('PUT', '../api/v1/vente/rappel/liberer/' + v1753.id);
    ok('4. Aucune erreur JavaScript, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, erreurs.concat(dialogues).join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    if (avant === '<absent>') { q(`DELETE FROM t_parameters WHERE str_KEY = '${CLE}'`); } else { q(`UPDATE t_parameters SET str_VALUE = '${avant}' WHERE str_KEY = '${CLE}'`); }
    for (const id of preventes.filter(Boolean)) { await p.evaluate((x) => fetch('../api/v1/ventestats/remove/' + x, { method: 'POST' }), id).catch(() => {}); }
    await b.close();
    const restantes = preventes.filter(Boolean).map((x) => `'${x}'`).join(',') || "''";
    ok('Paramètre remis, préventes d\'essai retirées', q(`SELECT IFNULL(MAX(str_VALUE), '<absent>') FROM t_parameters WHERE str_KEY = '${CLE}'`) === avant
      && q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (${restantes}) AND str_STATUT IN ('is_Process', 'pending') AND b_IS_CANCEL = 0`) === '0', avant);
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
