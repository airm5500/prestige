/* GARDE DE NUIT (demande du 01/12) : une vente commencee ou mise en attente avant minuit reste reprenable jusqu'a la
 * fin de la garde (parametre VENTE_FIN_GARDE, 06:10 par defaut).
 *
 * Avant : apres minuit, une prevente de 23 h 50 n'etait plus retrouvee au scan (« Aucune vente en attente avec ce
 * numero »), ni rappelee par son QR (« Une vente en attente se reprend le jour meme seulement »).
 *
 * L'heure du serveur ne se deplace pas : on se place « pendant la garde » en fixant la fin de garde deux heures apres
 * l'heure actuelle, et les ventes d'essai sont datees de la veille (preparation hors parcours teste, comme une vente
 * faite hier soir).
 * Par les vues (admin), SERVICE CLIENT > Ventes > Nouvelle vente, champ « N° ticket / scan » :
 *  1. pendant la garde : prevente d'hier 23 h 50 (quantite 1) scannee par sa reference -> chargee ; prevente d'hier
 *     23 h 55 (quantite 3) scannee par son QR (identifiant) -> chargee ; rapprochement ecran = base (lignes, quantites,
 *     montant) ;
 *  2. pendant la garde : prevente de l'avant-veille -> jamais chargee ;
 *  3. garde a 00:00 (aucune garde, regle d'avant) : prevente d'hier -> non chargee, message sur la ligne ;
 *  4. bilan : les ventes chargees, remises en attente par le bouton de l'ecran, gardent lignes et montants ; les autres
 *     intactes ; aucune erreur JavaScript, aucune fenetre du navigateur.
 * Le parametre est remis, les preventes d'essai retirees par la route de l'ecran Ventes.
 * Lancement seul : node src/test/e2e/vente/test-garde-de-nuit-0112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer, texteMessage, repondre } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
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
  const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const erreurs = [], dialogues = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  const api = (m, u, c) => p.evaluate(([m2, u2, c2]) => new Promise((r) => Ext.Ajax.request({ url: u2, method: m2, jsonData: c2 || undefined,
    success: (x) => { try { r(JSON.parse(x.responseText)); } catch (e) { r({}); } }, failure: (x) => r({ success: false, status: x.status }) })), [m, u, c]);
  const preventes = [];
  const champ = 'doventemanager #preventeSearchField';
  const nouvelleVente = async () => {
    await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await cliquer(p, 'cloturerventemanager #addBtn');
    await p.waitForFunction((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true)), champ, { timeout: 60000 });
    await p.waitForTimeout(1500);
  };
  const lireStatut = () => p.evaluate(() => { const x = Ext.ComponentQuery.query('doventemanager #preventeStatut')[0]; return x && x.getEl() ? x.getEl().dom.innerText : ''; });
  const scanner = async (texte) => {
    await nouvelleVente();
    await cliquer(p, champ);
    await p.waitForTimeout(300);
    await p.keyboard.type(texte, { delay: 10 });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(3500);
    const msg = await texteMessage(p);
    if (msg) { await repondre(p, 'ok').catch(() => {}); }
    const chargee = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').current; return c && c.lgPREENREGISTREMENTID; });
    const grille = await p.evaluate(() => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
      const l = []; if (g) { g.getStore().each((r) => l.push(Number(r.get('intQUANTITY') || 0))); } return l.sort((x, y) => x - y); });
    const statut = await lireStatut();
    if (chargee) {
      /* comme au comptoir : la vente reprise est remise en attente par le bouton de l'ecran */
      await cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnStandBy');
      const fin = Date.now() + 15000;
      while (Date.now() < fin && q(`SELECT IFNULL(etat_saisie, '-') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${chargee}'`) !== 'EN_ATTENTE') { await pause(500); }
    }
    return { chargee, msg, statut, grille };
  };
  /* prevente terminee, puis datee comme faite le soir d'un jour passe */
  const creer = async (k, qte, quand) => {
    const [fid, pu] = produits[k % produits.length];
    const add = await api('POST', '../api/v1/vente/add/vno', { typeVenteId: '1', natureVenteId: '1', produitId: fid, itemPu: parseInt(pu, 10), qte, qteServie: qte,
      devis: false, prevente: true, remiseId: '', userVendeurId: ADMIN });
    const id = add.data && add.data.lgPREENREGISTREMENTID;
    preventes.push(id);
    await api('PUT', '../api/v1/vente/terminerprevente/' + id);
    q(`UPDATE t_preenregistrement SET dt_UPDATED = ${quand}, dt_CREATED = ${quand} WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
    return { id, ref: q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`), qte };
  };
  const base = (id) => q(`SELECT CONCAT_WS('|', p.int_PRICE, IFNULL(p.etat_saisie, ''), p.str_STATUT, (SELECT GROUP_CONCAT(d.int_QUANTITY ORDER BY d.int_QUANTITY) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${id}'`).split('|');
  const HIER_2350 = 'CURDATE() - INTERVAL 10 MINUTE', HIER_2355 = 'CURDATE() - INTERVAL 5 MINUTE', AVANT_VEILLE = 'CURDATE() - INTERVAL 1 DAY - INTERVAL 10 MINUTE';
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const v1 = await creer(0, 1, HIER_2350), v2 = await creer(1, 3, HIER_2355), v3 = await creer(2, 2, AVANT_VEILLE), v4 = await creer(0, 2, HIER_2350);
    const avantBase = {};
    for (const v of [v1, v2, v3, v4]) { avantBase[v.id] = base(v.id); }
    ok('Préparation : quatre préventes terminées (hier 23:50 ×2, hier 23:55, avant-veille), quantités 1, 3, 2, 2',
      [v1, v2, v3, v4].every((v) => v.id && /^\d{6}_\d{5}$/.test(v.ref)), [v1, v2, v3, v4].map((v) => v.ref).join(' '));

    /* ---- 1. pendant la garde ---- */
    const finGarde = q("SELECT DATE_FORMAT(NOW() + INTERVAL 2 HOUR, '%H:%i')");
    ok('Précondition : fin de garde après l\'heure actuelle, le même jour', finGarde > q("SELECT DATE_FORMAT(NOW(), '%H:%i')"), finGarde);
    await fixer(finGarde);
    let r = await scanner(v1.ref);
    ok('1. Garde en cours : prévente d\'hier 23:50 scannée par sa référence -> chargée', r.chargee === v1.id, JSON.stringify(r));
    ok('1. Rapprochement : quantités à l\'écran = base (1)', r.grille.join(',') === avantBase[v1.id][3], r.grille.join(',') + ' / ' + avantBase[v1.id][3]);
    r = await scanner(v2.id);
    ok('1. Garde en cours : prévente d\'hier 23:55 rappelée par son QR (identifiant) -> chargée', r.chargee === v2.id, JSON.stringify(r));
    ok('1. Rapprochement : quantités à l\'écran = base (3)', r.grille.join(',') === avantBase[v2.id][3], r.grille.join(',') + ' / ' + avantBase[v2.id][3]);
    /* ---- 2. l'avant-veille, jamais ---- */
    r = await scanner(v3.ref);
    ok('2. Prévente de l\'avant-veille : jamais chargée, message sur la ligne', !r.chargee && /Aucune vente en attente|jour même/.test(r.statut) && !r.msg, JSON.stringify(r));
    /* ---- 3. sans garde : regle d'avant ---- */
    await fixer('00:00');
    r = await scanner(v4.ref);
    ok('3. Sans garde (00:00) : prévente d\'hier non chargée, message sur la ligne (règle d\'avant)', !r.chargee && /Aucune vente en attente/.test(r.statut) && !r.msg, JSON.stringify(r));
    r = await scanner(v4.id);
    ok('3. Sans garde (00:00) : rappel par le QR refusé « le jour même seulement »', !r.chargee && /jour même/.test(r.statut), JSON.stringify(r));

    /* ---- 4. bilan ---- */
    const b1 = base(v1.id), b2 = base(v2.id);
    ok('4. Bilan : ventes chargées reprises puis remises en attente, montant et quantités inchangés',
      b1[1] === 'EN_ATTENTE' && b2[1] === 'EN_ATTENTE' && b1[0] === avantBase[v1.id][0] && b2[0] === avantBase[v2.id][0]
      && b1[3] === avantBase[v1.id][3] && b2[3] === avantBase[v2.id][3], b1.join('|') + ' ; ' + b2.join('|'));
    ok('4. Bilan : préventes non chargées intactes', [v3, v4].every((v) => base(v.id).join('|') === avantBase[v.id].join('|')),
      [v3, v4].map((v) => base(v.id).join('|') + ' / ' + avantBase[v.id].join('|')).join(' ; '));
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, erreurs.concat(dialogues).join(' | '));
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
