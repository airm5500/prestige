/* SENS DE L'ECART AVEC L'HEURE D'INTERNET (constat du 26/12, campagne jouee apres minuit).
 *
 * L'ecart mesure (serveur moins Internet) etait transmis sans changer de signe a la decision (Internet moins serveur) :
 * l'erreur de l'horloge etait doublee au lieu d'etre corrigee. Serveur en retard de 51 s : a 00:00:45, un BL date du
 * jour etait refuse « dans le futur ».
 *
 * Domaine d'essai lance avec -Dprestige.essais.horloge=true, Internet joignable. Le test mesure lui-meme l'heure
 * d'Internet (SNTP), sans passer par Prestige, et deregle l'horloge par KEY_HORLOGE_ESSAI_DECALAGE (secondes d'avance
 * du serveur), sans toucher a la date de Windows :
 *  - rapprochement : heure enregistree chaque minute (horloge_repere) = heure d'Internet mesuree par le test ; heure de
 *    reference des traces = heure d'Internet, pour un serveur juste, en avance et en retard ;
 *  - ecran : la fenetre de blocage dit le meme sens et la meme duree que l'ecart affiche par l'API ;
 *  - par le vrai ecran (GESTION DES COMMANDES > Commande en cours > CREER BON DE LIVRAISON), heure d'Internet placee
 *    autour de minuit : juste avant, le BL date du jour qui vient est refuse et la fenetre garde la saisie ; juste
 *    apres, le meme BL est cree.
 * Jouable a toute heure : loin de minuit, une regularisation d'essai couvre le retard simule du serveur.
 * Le passage de minuit ne distingue l'ancien code que si l'horloge du poste d'essai est elle-meme fausse d'au moins 15 s
 * (51 s le 26/12) ; les rapprochements, a partir d'environ 1 s. En dessous, la preuve reste HorlogeSensEcartTest.
 * A la fin : parametres et regularisation remis comme avant, heure suivie remise a l'heure d'Internet ; seuls le jeu
 * d'essai (ZZE2E-HSE), les traces du compte de test et les blocages simules sont retires.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const vues = require('../outils/vues');
const { execFileSync } = require('child_process');
const dgram = require('dgram');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sNr', '-e', s], { encoding: 'utf8' }).trim();
const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
const DECALAGE = 'KEY_HORLOGE_ESSAI_DECALAGE', SEUIL = 'KEY_HORLOGE_SEUIL_ECART_MIN';
const CLES_ESSAI = "'KEY_HORLOGE_ESSAI_MURALE_MIN','KEY_HORLOGE_ESSAI_SANS_INTERNET','" + DECALAGE + "'";
const C = 'ZZE2E-HSE', REF = 'ZZHSE' + String(Date.now()).slice(-8);
const JOUR = 86400000, TOLERANCE_MS = 2000, CACHE_MS = 6500; /* parametres relus au plus toutes les 5 s */

/* heure d'Internet moins heure de ce poste, en ms (SNTP) ; null sans reponse */
function sntp(hote) {
  return new Promise((rendre) => {
    const s = dgram.createSocket('udp4'), m = Buffer.alloc(48); m[0] = 0x1b;
    const fin = (v) => { clearTimeout(t); try { s.close(); } catch (e) { /* deja fermee */ } rendre(v); };
    const t = setTimeout(() => fin(null), 3000);
    let t0;
    s.on('error', () => fin(null));
    s.on('message', (d) => { const t1 = Date.now(), sec = d.readUInt32BE(40), fr = d.readUInt32BE(44);
      fin(sec === 0 ? null : (sec - 2208988800) * 1000 + fr * 1000 / 4294967296 + (t1 - t0) / 2 - t1); });
    t0 = Date.now(); s.send(m, 123, hote, (e) => { if (e) { fin(null); } });
  });
}
async function avanceInternet() {
  for (const h of ['pool.ntp.org', 'time.windows.com', 'time.google.com']) { const v = await sntp(h); if (v !== null) { return Math.round(v); } }
  return null;
}

const poser = (cle, v) => q("INSERT INTO t_parameters (str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED) VALUES ('" + cle + "', '" + v
  + "', 'essai e2e horloge', 'CUSTOMER', 'enable', NOW()) ON DUPLICATE KEY UPDATE str_VALUE = '" + v + "'");
const regler = async (decalage, seuil) => { poser(DECALAGE, decalage); poser(SEUIL, seuil); await attendre(CACHE_MS); };
function nettoyerCommande() {
  q(`DELETE d FROM t_bon_livraison_detail d JOIN t_bon_livraison b ON b.lg_BON_LIVRAISON_ID = d.lg_BON_LIVRAISON_ID WHERE b.lg_ORDER_ID = '${C}';`
    + ` DELETE FROM t_bon_livraison WHERE lg_ORDER_ID = '${C}'; DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${C}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${C}'`);
}
const blEnBase = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(str_REF_LIVRAISON, '|', DATE_FORMAT(dt_DATE_LIVRAISON, '%d/%m/%Y'))), '') FROM t_bon_livraison WHERE lg_ORDER_ID = '${C}'`);

(async () => {
  const essais0 = q('SELECT str_KEY, str_VALUE FROM t_parameters WHERE str_KEY IN (' + CLES_ESSAI + ')').split(/\r?\n/).filter(Boolean).map((l) => l.split('\t'));
  const ADMIN = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
  const seuil0 = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + SEUIL + "'");
  const trace0 = Number(q('SELECT COALESCE(MAX(id), 0) FROM horloge_trace'));
  const regul0 = q("SELECT CONCAT_WS('|', regularisation, IFNULL(regularisation_ouverture_ms, 'NULL'), IFNULL(regularisation_par, '')) FROM horloge_repere WHERE id = 1").split('|');
  const debut = q('SELECT NOW(3)');
  const grossiste = q("SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY lg_GROSSISTE_ID LIMIT 1");
  const mesTraces = 'id > ' + trace0 + " AND (utilisateur_id = '" + ADMIN + "' OR (poste = 'serveur' AND evenement LIKE 'BLOCAGE_%'))";
  const b = await ENV_E2E.lancer(chromium);
  let L = null;
  try {
    nettoyerCommande();
    q('DELETE FROM t_parameters WHERE str_KEY IN (' + CLES_ESSAI + ')');
    L = await avanceInternet();
    ok('Précondition : heure d\'Internet mesurée par le test (SNTP), sans passer par Prestige', L !== null, 'Internet - poste = ' + L + ' ms');
    if (L === null) { throw new Error('Internet injoignable : test non joué'); }
    const probant = Math.abs(L) >= 15000;
    if (!probant) { console.log('NOTE  horloge du poste juste à ' + L + ' ms : le passage de minuit passe aussi sur l\'ancien code ; preuve par HorlogeSensEcartTest'); }

    /* minuit le plus proche ; au-dela de 110 min, le retard du serveur est couvert par une regularisation d'essai */
    const n = new Date(), aujourdhui = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime(), demain = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1).getTime();
    const depuis = n.getTime() - aujourdhui, avant = demain - n.getTime(), PROCHE = 110 * 60000;
    const minuit = depuis < PROCHE ? aujourdhui : demain, regul = depuis >= PROCHE && avant >= PROCHE;
    const jour = new Date(minuit + JOUR / 2), jourFr = [jour.getDate(), jour.getMonth() + 1].map((x) => String(x).padStart(2, '0')).join('/') + '/' + jour.getFullYear();

    const ctx = await b.newContext({ viewport: { width: 1600, height: 900 } });
    /* le calendrier de l'ecran est borne au jour du poste : le poste de l'utilisateur est a l'heure d'Internet simulee */
    await ctx.addInitScript((off) => { if (!off) { return; } const D = Date;
      window.Date = class extends D { constructor(...a) { if (a.length) { super(...a); } else { super(D.now() + off); } } static now() { return D.now() + off; } }; },
    minuit === demain ? minuit + 60000 - n.getTime() : 0);
    const p = await ctx.newPage();
    const erreurs = [], dialogues = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const etat = () => p.evaluate(async () => (await fetch('../api/v1/horloge/etat')).json());

    /* 1. heure enregistree en base par la veille de la minute, horloge non dereglee */
    let r = '';
    for (let i = 0; i < 80 && !r; i++) {
      r = q("SELECT ROUND(estimation_ms - UNIX_TIMESTAMP(maj_le) * 1000) FROM horloge_repere WHERE id = 1 AND maj_le > '" + debut + "' + INTERVAL 5 SECOND");
      if (!r) { await attendre(1000); }
    }
    ok('Base (horloge_repere) : heure suivie = heure d\'Internet', r !== '' && Math.abs(Number(r) - L) < TOLERANCE_MS, 'retenue - serveur = ' + r + ' ms ; Internet - serveur = ' + L + ' ms');

    /* 2. heure de reference tracee, serveur juste, en avance, en retard */
    for (const d of [0, 600, -600, 1500, -1500]) {
      await regler(d, 30);
      const h = await p.evaluate(async () => (await fetch('../api/v1/horloge/affichage', { method: 'POST' })).status);
      const t = q("SELECT ROUND(reference_ms - UNIX_TIMESTAMP(serveur_le) * 1000) FROM horloge_trace WHERE id > " + trace0 + " AND evenement = 'FENETRE_AFFICHEE' AND utilisateur_id = '" + ADMIN + "' ORDER BY id DESC LIMIT 1");
      const nom = d === 0 ? 'Horloge non déréglée' : 'Serveur mis ' + (d > 0 ? 'en avance' : 'en retard') + ' de ' + Math.abs(d) / 60 + ' min';
      ok(nom + ' : heure de référence de la trace = heure d\'Internet', h === 200 && t !== '' && Math.abs(Number(t) - (L - d * 1000)) < TOLERANCE_MS,
        'retenue - serveur = ' + t + ' ms ; attendu ' + (L - d * 1000) + ' ms');
    }

    /* 3. fenetre de blocage : meme sens et meme duree que l'ecart affiche */
    for (const d of [3600, -3600]) {
      await regler(d, 30);
      const e = await etat(), a = (e.anomalies || []).find((x) => x.code === 'ECART'), attendu = /en (avance|retard) de .* sur l'heure d'Internet/.exec((a || {}).message || '');
      await p.evaluate(() => window.PrestigeAlerteHorloge.verifier());
      await p.waitForSelector('#phb-voile', { timeout: 10000 }).catch(() => {});
      const v = await p.evaluate(() => { const x = document.getElementById('phb-voile'); return x ? x.innerText : ''; });
      ok('Serveur ' + (d > 0 ? 'en avance' : 'en retard') + ' d\'une heure : la fenêtre de blocage dit le même sens et la même durée que l\'écart mesuré',
        !!attendu && attendu[1] === (d > 0 ? 'avance' : 'retard') && v.includes(attendu[0]), (attendu && attendu[0]) + ' / ' + v.replace(/\s+/g, ' '));
    }
    await regler(0, 30);
    await p.waitForFunction(() => !document.getElementById('phb-voile'), null, { timeout: 20000 }).catch(() => {});
    ok('Heure remise : fenêtre retirée', !(await p.$('#phb-voile')));

    /* 4. creation d'un BL autour de minuit, par l'ecran */
    q("INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import)"
      + ` VALUES ('${C}', '${C}', 2, '${grossiste}', (SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}' LIMIT 1), 'is_Process', NOW(), NOW(), 0, 0, 0)`);
    q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' ORDER BY lg_FAMILLE_ID LIMIT 2").split(/\r?\n/).forEach((f, i) =>
      q("INSERT INTO t_order_detail (lg_ORDERDETAIL_ID, lg_ORDER_ID, lg_FAMILLE_ID, lg_GROSSISTE_ID, int_NUMBER, int_PRICE, int_PAF_DETAIL, int_PRICE_DETAIL, prixAchat, prixUnitaire, str_STATUT, dt_CREATED, dt_UPDATED)"
        + ` VALUES ('${C}-${i + 1}', '${C}', '${f}', '${grossiste}', ${i + 2}, 0, 1000, 2000, 1000, 2000, 'is_Process', NOW(), NOW())`));
    await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Commande en cours');
    await p.waitForFunction(() => Ext.ComponentQuery.query('i_order_manager').some((x) => x.isVisible(true)), null, { timeout: 30000 });
    await p.waitForTimeout(1000);
    await vues.saisir(p, '#rechecher', C);
    await p.keyboard.press('Enter');
    await p.waitForFunction((c) => { const st = Ext.ComponentQuery.query('i_order_manager')[0].getStore(); return !st.isLoading() && st.findExact('str_REF_ORDER', c) >= 0; }, C, { timeout: 30000 });
    await p.evaluate((c) => { const g = Ext.ComponentQuery.query('i_order_manager')[0]; g.onManageDetailsClick(g, g.getStore().findExact('str_REF_ORDER', c)); }, C);
    await p.waitForFunction(() => { const g = Ext.getCmp('gridpanelID'); return g && g.isVisible() && !g.getStore().isLoading() && g.getStore().getCount() === 2; }, null, { timeout: 30000 });
    await p.waitForTimeout(800);
    await vues.cliquer(p, '#btn_creerbl');
    await p.waitForFunction(() => Ext.getCmp('str_REF_LIVRAISON') && Ext.getCmp('str_REF_LIVRAISON').isVisible(true), null, { timeout: 20000 });
    await p.waitForTimeout(800);
    await vues.saisir(p, '#str_REF_LIVRAISON', REF);
    await vues.saisir(p, '#dt_DATE_LIVRAISON', jourFr);
    await vues.saisir(p, '#int_MHT', String(await p.evaluate(() => window.montantachat)));
    await vues.saisir(p, '#int_TVA', '0');

    /* heure d'Internet simulee = minuit + o au moment du clic */
    const placer = async (o) => {
      const clic = Date.now() + CACHE_MS + 1500, d = Math.round((clic + L - minuit - o) / 1000);
      if (regul) { q('UPDATE horloge_repere SET regularisation = 1, regularisation_ouverture_ms = ' + (minuit + o - 3600000) + ", regularisation_par = 'e2e' WHERE id = 1"); }
      await regler(d, 120);
      return 'décalage ' + d + ' s' + (regul ? ', régularisation d\'essai' : '');
    };
    const enregistrer = async () => {
      const reponse = p.waitForResponse((x) => /commande\/creerbl/.test(x.url()), { timeout: 30000 }).then((x) => x.text()).catch(() => 'aucune réponse');
      await p.click('#' + await p.evaluate(() => Ext.getCmp('str_REF_LIVRAISON').up('window').down('button[text=Enregistrer]').btnEl.dom.id));
      const corps = await reponse;
      await p.waitForTimeout(1500);
      return p.evaluate((c) => ({ corps: c.slice(0, 250), message: Ext.MessageBox.isVisible() ? Ext.MessageBox.msg.getEl().dom.innerText : '',
        fenetre: !!(Ext.getCmp('str_REF_LIVRAISON') && Ext.getCmp('str_REF_LIVRAISON').isVisible(true)), saisie: Ext.getCmp('str_REF_LIVRAISON') ? Ext.getCmp('str_REF_LIVRAISON').getValue() : null,
        liste: Ext.ComponentQuery.query('bonlivraisonmanager').some((x) => x.isVisible(true)) }), corps);
    };
    const marge = probant ? Math.min(Math.abs(L), 600000) : 20000;
    let info = await placer(-marge);
    let x = await enregistrer();
    ok('Heure réelle ' + Math.round(marge / 1000) + ' s avant minuit : BL daté du ' + jourFr + ' refusé « dans le futur », fenêtre et saisie gardées',
      /dans le futur/.test(x.message) && x.fenetre && x.saisie === REF && blEnBase() === '', info + ' ' + JSON.stringify(x));
    if (x.message) { await p.evaluate(() => Ext.MessageBox.hide()); await p.waitForTimeout(300); }
    if (x.fenetre) {
      info = await placer(marge);
      x = await enregistrer();
      ok('Heure réelle ' + Math.round(marge / 1000) + ' s après minuit : le même BL daté du ' + jourFr + ' est créé, sans message, liste des bons ouverte',
        !x.message && !x.fenetre && x.liste && blEnBase() === REF + '|' + jourFr, info + ' ' + JSON.stringify(x) + ' base : ' + blEnBase());
    } else { ok('Heure réelle après minuit : non joué, le BL a déjà été créé avant minuit', false, blEnBase()); }
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, erreurs.concat(dialogues).join(' | '));
  } catch (x) { ok('Parcours sans exception', false, x.stack); } finally {
    await b.close();
    nettoyerCommande();
    q('DELETE FROM t_parameters WHERE str_KEY IN (' + CLES_ESSAI + ')');
    if (seuil0) { poserSeuil(seuil0); } else { q("DELETE FROM t_parameters WHERE str_KEY = '" + SEUIL + "'"); }
    q('UPDATE horloge_repere SET regularisation = ' + regul0[0] + ', regularisation_ouverture_ms = ' + regul0[1] + ', regularisation_par = ' + (regul0[2] ? "'" + regul0[2] + "'" : 'NULL') + ' WHERE id = 1');
    /* parametres relus au plus toutes les 5 s : apres ce delai, la veille ne peut plus enregistrer l'heure simulee */
    await attendre(CACHE_MS);
    if (L !== null) { q('UPDATE horloge_repere SET estimation_ms = ROUND(UNIX_TIMESTAMP(NOW(3)) * 1000) + ' + L + ', maj_le = NOW(3) WHERE id = 1'); }
    q('DELETE FROM horloge_trace WHERE ' + mesTraces);
    const essaisRestants = q('SELECT COUNT(*) FROM t_parameters WHERE str_KEY IN (' + CLES_ESSAI + ')');
    essais0.forEach(([c, v]) => poser(c, v));
    ok('Essais retirés, réglages remis', essaisRestants === '0' && q("SELECT (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '" + C
      + "') + (SELECT COUNT(*) FROM t_bon_livraison WHERE str_REF_LIVRAISON = '" + REF + "') + (SELECT COUNT(*) FROM horloge_trace WHERE " + mesTraces + ')') === '0'
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = '" + SEUIL + "'") === seuil0);
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
function poserSeuil(v) { q("UPDATE t_parameters SET str_VALUE = '" + v + "' WHERE str_KEY = '" + SEUIL + "'"); }
