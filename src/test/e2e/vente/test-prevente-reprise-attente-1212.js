/* DEFAUT DU 12/12 (POINT 1) : PREVENTE REPRISE A LA CAISSE PUIS REMISE EN ATTENTE, ABSENTE DE LA LISTE « EN ATTENTE ».
 *
 * Constat de l'officine : une prevente est validee sur un ordinateur, puis recuperee sur la caisse, puis remise en
 * attente : elle n'apparait plus dans la liste des ventes en attente.
 *
 * Par l'ecran, deux postes (deux navigateurs, compte de test) :
 *  0. poste 1 : SERVICE CLIENT > Pre-vente, deux articles tapes (quantites 2 et 3), « Clôturer la prévente » ;
 *     -> liste « Ventes en attente » du poste caisse (recherche par sa reference) : la prevente y est, une fois ;
 *  1. poste caisse : SERVICE CLIENT > Ventes > Nouvelle vente, reference de la prevente scannee dans « N° ticket / scan »
 *     -> chargee a l'ecran (memes quantites qu'en base) ; absente de la liste « en attente » du poste 1 (en cours) ;
 *  2. poste caisse : « Mettre en attente » -> la prevente est dans la liste « en attente » du poste caisse ET du poste 1,
 *     une fois ; toujours apres 40 s (signal de saisie) ;
 *  3. poste caisse : reprise par l'icone « Modifier (reprendre la vente) » de la liste, puis « Mettre en attente » :
 *     de nouveau dans la liste des deux postes ;
 *  4. poste 1 (celui de la prevente) : reprise par le scan, « Mettre en attente » : de nouveau dans la liste ;
 *  a chaque etape, en base : meme vente (meme identifiant, meme reference, une seule ligne de vente), statut is_Process
 *  et etat de saisie « EN_ATTENTE » une fois remise en attente, lignes, quantites et montant intacts ; bilan : aucun
 *  mouvement de caisse ni de stock, stock inchange, aucune vente creee en plus ; aucune erreur JavaScript, aucune fenetre
 *  du navigateur. Tout est retire a la fin (audits/commun.js).
 * Lancement seul : node src/test/e2e/vente/test-prevente-reprise-attente-1212.js
 */
const A = require('../audits/commun');
const { ok, q } = A;
const vues = require('../outils/vues');
const { ouvrirMenu, cliquer, texteMessage, repondre } = vues;

const CHAMP_PRODUIT = 'doventemanager #contenu [xtype=fieldcontainer] #produit';
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

async function poste(login) {
  const s = await A.connecter(login);
  s.dialogues = [];
  s.p.on('dialog', (d) => { s.dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  await s.p.context().route(/\/api\/v1\/vente\/ticket\//, (r) => r.abort());
  await s.p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 120000 });
  return s;
}
const courante = (p) => p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').current; return c ? c.lgPREENREGISTREMENTID : null; });

/* menu SERVICE CLIENT > menu ; fenetre « Quitter la vente en cours ? » : mise en attente (choix de la caissiere) */
async function ecran(p, menu, manager) {
  await ouvrirMenu(p, 'SERVICE CLIENT', menu);
  const sortie = p.locator('#psv-choix-attente');
  if (await sortie.waitFor({ state: 'visible', timeout: 2500 }).then(() => true).catch(() => false)) { await sortie.click(); }
  await p.waitForFunction((m) => Ext.ComponentQuery.query(m + ' #addBtn').some((x) => x.isVisible(true)), manager, { timeout: 60000 });
  await p.waitForTimeout(1000);
}
async function nouvelle(p, menu, manager) {
  await ecran(p, menu, manager);
  await cliquer(p, manager + ' #addBtn');
  await p.waitForFunction((c) => Ext.ComponentQuery.query(c).some((x) => x.isVisible(true)), CHAMP_PRODUIT, { timeout: 60000 });
  await p.waitForTimeout(1500);
}
async function ajouter(p, cip, qte) {
  await cliquer(p, CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cip, { delay: 30 });
  await p.waitForFunction(() => { const cb = testextjs.app.getController('VenteCtr').getVnoproduitCombo(); return cb.isExpanded && cb.getStore().getCount() > 0 && !cb.getStore().isLoading(); }, null, { timeout: 30000 });
  await p.keyboard.press('Enter');
  await p.waitForTimeout(800);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(qte));
  const rep = p.waitForResponse((r) => /\/vente\/add\//.test(r.url()), { timeout: 60000 });
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1500);
}
/* « N° ticket / scan » de l'ecran de vente : reference tapee puis Entree */
async function scanner(p, ref) {
  await nouvelle(p, 'Ventes', 'cloturerventemanager');
  await cliquer(p, 'doventemanager #preventeSearchField');
  await p.waitForTimeout(300);
  await p.keyboard.type(ref, { delay: 10 });
  await p.keyboard.press('Enter');
  await p.waitForTimeout(3500);
  const msg = await texteMessage(p);
  if (msg) { await repondre(p, 'ok').catch(() => {}); }
  return msg;
}
/* quantites affichees dans la grille de vente */
const grille = (p) => p.evaluate(() => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
  const l = []; if (g) { g.getStore().each((r) => l.push(Number(r.get('intQUANTITY') || 0))); } return l.sort((x, y) => x - y).join(','); });
/* « Mettre en attente » (barre de l'ecran de vente) */
async function mettreEnAttente(p) {
  await cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnStandBy');
  await p.waitForTimeout(2500);
}
/* liste « Ventes en attente » (onglet en attente), recherche par reference : lignes affichees qui portent la reference */
async function listeAttente(p, ref) {
  await ecran(p, 'Ventes', 'cloturerventemanager');
  const onglet = p.locator('.x-tab').filter({ hasText: /en attente/i }).filter({ visible: true }).first();
  if (await onglet.count()) { await onglet.click().catch(() => {}); await p.waitForTimeout(500); }
  await cliquer(p, 'cloturerventemanager #query');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(ref, { delay: 15 });
  const rep = p.waitForResponse((r) => /ventestats\/preventes\?/.test(r.url()), { timeout: 30000 });
  rep.catch(() => {});
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1200);
  return p.evaluate((r) => {
    const g = Ext.ComponentQuery.query('cloturerventemanager gridpanel').filter((x) => x.isVisible(true))[0];
    if (!g) { return { lignes: -1, ids: [] }; }
    const noeuds = Array.from(g.getView().getEl().dom.querySelectorAll('.x-grid-row')).filter((n) => n.innerText.indexOf(r) >= 0);
    const ids = []; g.getStore().each((x) => { if (x.get('strREF') === r || x.get('ref') === r) { ids.push(x.get('lgPREENREGISTREMENTID') || x.get('id')); } });
    return { lignes: noeuds.length, ids };
  }, ref);
}
/* liste de l'ecran SERVICE CLIENT > Pre-vente (seule liste d'un vendeur), recherche par reference */
async function listePrevente(p, ref) {
  await ecran(p, 'Pre-vente', 'preenregistrementmanager');
  await cliquer(p, 'preenregistrementmanager #query');
  await p.keyboard.press('Control+A');
  await p.keyboard.type(ref, { delay: 15 });
  const rep = p.waitForResponse((r) => /ventestats\/preventes\?/.test(r.url()), { timeout: 30000 });
  rep.catch(() => {});
  await p.keyboard.press('Enter');
  await rep;
  await p.waitForTimeout(1200);
  return p.evaluate((r) => {
    const g = Ext.ComponentQuery.query('preenregistrementmanager gridpanel').filter((x) => x.isVisible(true))[0];
    if (!g) { return { lignes: -1, ids: [] }; }
    const noeuds = Array.from(g.getView().getEl().dom.querySelectorAll('.x-grid-row')).filter((n) => n.innerText.indexOf(r) >= 0);
    const ids = []; g.getStore().each((x) => { if (x.get('strREF') === r) { ids.push(x.get('lgPREENREGISTREMENTID')); } });
    return { lignes: noeuds.length, ids };
  }, ref);
}
/* reprise par l'icone « Modifier (reprendre la vente) » de la ligne */
async function reprendreDepuisListe(p, ref) {
  await listeAttente(p, ref);
  const rangee = p.locator('.x-grid-row').filter({ visible: true, hasText: ref }).first();
  await rangee.locator('.act-modifier').first().click();
  await p.waitForTimeout(1000);
  const sortie = p.locator('#psv-choix-attente');
  if (await sortie.waitFor({ state: 'visible', timeout: 2000 }).then(() => true).catch(() => false)) { await sortie.click(); }
  await p.waitForFunction((c) => Ext.ComponentQuery.query(c).some((x) => x.isVisible(true)), CHAMP_PRODUIT, { timeout: 60000 });
  await p.waitForTimeout(3000);
  const msg = await texteMessage(p);
  if (msg) { await repondre(p, 'ok').catch(() => {}); }
  return msg;
}

/* compte vendeur d'essai (role « Vendeur » de la base, sans le droit de voir toutes les ventes), retire a la fin */
const U_VENDEUR = 'ZZE2E-U1212-VENDEUR', LOGIN_VENDEUR = 'zze2e-vendeur-1212';
/* compte caissiere d'essai (role « Caissiere » sans « voir toutes les ventes », comme a plaque), retire a la fin */
const U_CAISSE = 'ZZE2E-U1212-CAISSE', LOGIN_CAISSE = 'zze2e-caisse-1212';
const retirerCompte = (u) => A.exec(`DELETE FROM t_event_log WHERE lg_USER_ID = '${u}';
  DELETE FROM t_session_utilisateur WHERE lg_USER_ID = '${u}';
  DELETE FROM t_role_user WHERE lg_USER_ID = '${u}';
  DELETE FROM t_user WHERE lg_USER_ID = '${u}';`);
/* compte de caisse d'essai (role « Caisse/Commande/Stock », le plus courant en caisse, non administrateur) */
const U_CCS = 'ZZE2E-U1212-CCS', LOGIN_CCS = 'zze2e-ccs-1212';
const retirerVendeur = () => { retirerCompte(U_VENDEUR); retirerCompte(U_CAISSE); retirerCompte(U_CCS); };
function creerCompte(u, login, role) {
  A.exec(`INSERT INTO t_user (lg_USER_ID, lg_EMPLACEMENT_ID, str_LOGIN, str_TYPE, str_PASSWORD, dt_CREATED, dt_UPDATED, str_FIRST_NAME, str_LAST_NAME, lg_Language_ID, lg_SKIN_ID, str_STATUT, str_FUNCTION, b_CHANGE_PASSWORD)
      SELECT '${u}', '1', '${login}', a.str_TYPE, MD5('e2etest'), NOW(), NOW(), 'ZZE2E', '${role}', a.lg_Language_ID, a.lg_SKIN_ID, 'enable', 'Tests e2e', 0 FROM t_user a WHERE a.str_LOGIN = 'admin';
    INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED, dt_UPDATED)
      SELECT '${u}', lg_ROLE_ID, '${u}', NOW(), NOW() FROM t_role WHERE str_NAME = '${role}' AND str_STATUT = 'enable' LIMIT 1;`);
}
function creerVendeur() {
  retirerVendeur();
  creerCompte(U_VENDEUR, LOGIN_VENDEUR, 'Vendeur');
  creerCompte(U_CAISSE, LOGIN_CAISSE, 'Caissiere');
  creerCompte(U_CCS, LOGIN_CCS, 'Caisse/Commande/Stock');
}

(async () => {
  A.ouvrirCaisse();
  const HORS = "AND IFNULL(f.is_scheduled, 0) = 0 AND f.int_CIP REGEXP '^[0-9]{6,8}$' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1";
  const PA = A.produit(20, 60, HORS), PB = A.produit(21, 60, HORS);
  for (const x of [PA, PB]) { x.cip = q("SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '" + x.id + "'"); }
  creerVendeur();
  ok('Jeu d\'essai : compte vendeur (rôle Vendeur, sans « voir toutes les ventes »)', q("SELECT COUNT(*) FROM t_role_user ru JOIN t_role r ON r.lg_ROLE_ID = ru.lg_ROLE_ID WHERE ru.lg_USER_ID = '" + U_VENDEUR + "' AND r.str_NAME = 'Vendeur'") === '1'
    && q("SELECT COUNT(*) FROM t_role_user ru JOIN t_role_privelege rp ON rp.lg_ROLE_ID = ru.lg_ROLE_ID JOIN t_privilege pr ON pr.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE ru.lg_USER_ID = '" + U_VENDEUR + "' AND pr.str_NAME = 'str_SHOW_VENTE'") === '0');
  /* ventes du jour qui portent les produits du test (la base est partagee : jamais un compte global) */
  const ventesProduits = () => Number(q("SELECT COUNT(DISTINCT d.lg_PREENREGISTREMENT_ID) FROM t_preenregistrement_detail d WHERE d.lg_FAMILLE_ID IN ('" + PA.id + "', '" + PB.id + "') AND d.dt_CREATED >= '" + A.DEBUT + "'"));
  const sessions = [];
  let id = null, ref = null, p1 = null, p2 = null, quoi = '', listeP1 = listeAttente;
  const etatBase = () => q("SELECT CONCAT_WS('|', str_STATUT, IFNULL(etat_saisie, '-'), b_IS_CANCEL + 0, int_PRICE) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
  const lignes = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_QUANTITY, ':', int_PRICE) ORDER BY lg_FAMILLE_ID), '-') FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
  const memeRef = () => q("SELECT COUNT(*) FROM t_preenregistrement WHERE str_REF = '" + ref + "' AND DATE(dt_CREATED) = CURDATE()");
  const lignesAttendues = [PA.id + ':2:' + PA.pu * 2, PB.id + ':3:' + PB.pu * 3].sort().join(',');
  const prixAttendu = String(PA.pu * 2 + PB.pu * 3);
  /* auteur, vendeur, type et poste de la vente (filtres de la liste « en attente » : utilisateur, jour, type) */
  const identite = () => q("SELECT CONCAT_WS('|', lg_USER_ID, lg_USER_VENDEUR_ID, lg_TYPE_VENTE_ID, str_TYPE_VENTE, lg_NATURE_VENTE_ID, IFNULL(saisie_poste, '-'), DATE(dt_UPDATED) = CURDATE()) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
  let identiteInitiale = null;
  const controleAttente = async (etape) => {
    etape = quoi + etape;
    const ident = identite().split('|');
    ok(etape + ' : en base, utilisateur et vendeur de la prévente inchangés, type au comptant, nature hors dépôt, mise à jour du jour (filtres de la liste)',
      ident[0] === identiteInitiale[0] && ident[1] === identiteInitiale[1] && ident[2] === '1' && ident[4] !== '3' && ident[6] === '1',
      'actuel ' + identite() + ' ; initial ' + identiteInitiale.join('|'));
    const e = etatBase().split('|');
    ok(etape + ' : en base, même vente remise en attente (is_Process, EN_ATTENTE, non annulée), une seule vente de cette référence',
      e[0] === 'is_Process' && e[1] === 'EN_ATTENTE' && e[2] === '0' && memeRef() === '1', etatBase() + ' ; ' + memeRef() + ' vente(s) ' + ref);
    ok(etape + ' : lignes, quantités et montant intacts', lignes() === lignesAttendues && e[3] === prixAttendu, lignes() + ' / ' + lignesAttendues + ' ; ' + e[3] + ' / ' + prixAttendu);
    const l2 = await listeAttente(p2, ref);
    ok(etape + ' : poste caisse, liste « en attente » : la prévente y est, une fois', l2.lignes === 1 && l2.ids.length === 1 && l2.ids[0] === id, JSON.stringify(l2));
    const l1 = await listeP1(p1, ref);
    ok(etape + ' : poste 1 (auteur de la prévente), liste « en attente » : la prévente y est, une fois', l1.lignes === 1 && l1.ids.length === 1 && l1.ids[0] === id, JSON.stringify(l1));
  };
  try {
    const SANS_DROIT = q("SELECT COUNT(*) FROM t_role_user ru JOIN t_role_privelege rp ON rp.lg_ROLE_ID = ru.lg_ROLE_ID JOIN t_privilege pr ON pr.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE ru.lg_USER_ID = '" + U_CAISSE + "' AND pr.str_NAME = 'str_SHOW_VENTE'") === '0';
    ok('Jeu d\'essai : compte caissière (rôle Caissiere) ' + (SANS_DROIT ? 'sans' : 'AVEC') + ' « voir toutes les ventes »', true);
    const variantes = [['admin', undefined, undefined], ['vendeur', LOGIN_VENDEUR, undefined]];
    if (SANS_DROIT && process.env.E2E_SEULE_CAISSIERE !== '0') { variantes.push(['caissiere sans droit global', LOGIN_VENDEUR, LOGIN_CAISSE]); }
    /* le vendeur qui fait la caisse : meme compte sur les deux postes ; puis il reprend la prevente d'un vendeur */
    variantes.push(['vendeur à la caisse (même compte, deux postes)', LOGIN_CCS, LOGIN_CCS], ['caisse reprend la prévente du vendeur', LOGIN_VENDEUR, LOGIN_CCS]);
    if (process.env.E2E_VARIANTES) { const garder = process.env.E2E_VARIANTES.split(','); for (let i = variantes.length - 1; i >= 0; i--) { if (!garder.includes(String(i))) { variantes.splice(i, 1); } } }
    for (const [nom, login1, login2] of variantes) {
      quoi = '[' + nom + '] ';
      /* le vendeur n'a pas le menu « Ventes » : sa liste est celle de l'ecran Pre-vente */
      listeP1 = login1 === LOGIN_VENDEUR ? listePrevente : listeAttente;
      const s1 = await poste(login1), s2 = await poste(login2);
      sessions.push(s1, s2);
      p1 = s1.p; p2 = s2.p;
      /* 0. prevente validee sur le poste 1 */
      await nouvelle(p1, 'Pre-vente', 'preenregistrementmanager');
      await ajouter(p1, PA.cip, 2);
      await ajouter(p1, PB.cip, 3);
      id = await courante(p1);
      if (id) { A.etat.ventes.push(id); }
      await cliquer(p1, 'doventemanager #contenu [xtype=toolbar] #btnClosePrevente');
      await p1.waitForTimeout(3500);
      const tk = await texteMessage(p1);
      if (tk) { await repondre(p1, 'no').catch(() => repondre(p1, 'ok').catch(() => {})); }
      ref = q("SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '" + id + "'");
      identiteInitiale = identite().split('|');
      ok(quoi + '0. En base : prévente de l\'utilisateur du poste 1 (auteur et vendeur)', identiteInitiale[0] === ({ [LOGIN_VENDEUR]: U_VENDEUR, [LOGIN_CCS]: U_CCS }[login1] || identiteInitiale[0]) && identiteInitiale[1] === identiteInitiale[0], identite());
      const e0 = etatBase().split('|');
      ok(quoi + '0. Poste 1 : prévente validée (is_Process), deux lignes 2 et 3', !!id && e0[0] === 'is_Process' && lignes() === lignesAttendues, id + ' ' + ref + ' ' + etatBase() + ' ' + lignes());
      const l0 = await listeAttente(p2, ref);
      ok(quoi + '0. Poste caisse, liste « en attente » : la prévente y est, une fois', l0.lignes === 1 && l0.ids[0] === id, JSON.stringify(l0));
      const l0b = await listeP1(p1, ref);
      ok(quoi + '0. Poste 1 (auteur), liste « en attente » : la prévente y est, une fois', l0b.lignes === 1 && l0b.ids[0] === id, JSON.stringify(l0b));

      /* 1. reprise a la caisse par le scan */
      let msg = await scanner(p2, ref);
      ok(quoi + '1. Poste caisse : référence scannée -> prévente chargée (mêmes quantités), en cours', (await courante(p2)) === id && (await grille(p2)) === '2,3'
        && etatBase().split('|')[1] === 'EN_COURS', msg + ' ' + etatBase() + ' ' + (await grille(p2)));
      const l1 = login1 === LOGIN_VENDEUR ? { lignes: 0 } : await listeAttente(p1, ref);
      ok(quoi + '1. Poste 1 : la prévente en cours à la caisse n\'est pas « en attente »', l1.lignes === 0, JSON.stringify(l1));

      /* 2. remise en attente */
      await mettreEnAttente(p2);
      ok(quoi + '2. Poste caisse : « Mettre en attente » -> écran remis à zéro', (await courante(p2)) !== id, String(await courante(p2)));
      await controleAttente('2');
      await pause(40000);
      await controleAttente('2 (40 s plus tard)');

      /* 3. reprise par la liste, remise en attente */
      if ((await listeAttente(p2, ref)).lignes !== 1) { ok(quoi + '3. Poste caisse : reprise par la liste impossible, la prévente n\'y est pas', false); continue; }
      msg = await reprendreDepuisListe(p2, ref);
      ok(quoi + '3. Poste caisse : « Modifier (reprendre la vente) » -> prévente chargée, en cours', (await courante(p2)) === id && (await grille(p2)) === '2,3'
        && etatBase().split('|')[1] === 'EN_COURS', msg + ' ' + etatBase());
      await mettreEnAttente(p2);
      await controleAttente('3');

      /* 4. reprise sur le poste de la prevente, remise en attente (compte qui a le menu « Ventes ») */
      if (login1 === LOGIN_VENDEUR) { continue; }
      msg = await scanner(p1, ref);
      ok(quoi + '4. Poste 1 : référence scannée -> prévente chargée', (await courante(p1)) === id && (await grille(p1)) === '2,3', msg + ' ' + etatBase());
      await mettreEnAttente(p1);
      await controleAttente('4');
      ok(quoi + 'Bilan : aucun mouvement de caisse ni de stock',
        q("SELECT COUNT(*) FROM mvttransaction WHERE pkey = '" + id + "'") === '0'
        && q("SELECT COUNT(*) FROM hmvtproduit h JOIN t_preenregistrement_detail d ON d.lg_PREENREGISTREMENT_DETAIL_ID = h.lg_PREENREGISTREMENT_DETAIL_ID WHERE d.lg_PREENREGISTREMENT_ID = '" + id + "'") === '0');
    }
    ok('Bilan : stock inchangé, une prévente créée par variante', A.stock(PA) === 60 && A.stock(PB) === 60 && ventesProduits() === variantes.length,
      [A.stock(PA), A.stock(PB), ventesProduits()].join(' '));
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', sessions.every((x) => x.erreurs.length === 0 && x.dialogues.length === 0),
      sessions.map((x) => x.erreurs.concat(x.dialogues).join(' | ')).join(' ; '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    for (const x of sessions) { A.etat.ventes.push(...[await courante(x.p).catch(() => null)].filter(Boolean)); await x.b.close().catch(() => {}); }
    /* preventes du vendeur d'essai (hors filtre du compte de test), puis le compte */
    A.etat.ventes.push(...q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_USER_ID IN ('" + U_VENDEUR + "', '" + U_CAISSE + "', '" + U_CCS + "') OR lg_USER_VENDEUR_ID IN ('" + U_VENDEUR + "', '" + U_CAISSE + "', '" + U_CCS + "') OR lg_USER_CAISSIER_ID IN ('" + U_CAISSE + "', '" + U_CCS + "')").split(/\r?\n/).filter(Boolean));
    A.nettoyer();
    try { retirerVendeur(); } catch (e) { ok('Compte vendeur d\'essai retiré', false, String(e.stderr || e.message).slice(0, 300)); }
    ok('Comptes vendeur et caissière d\'essai retirés', q("SELECT COUNT(*) FROM t_user WHERE lg_USER_ID IN ('" + U_VENDEUR + "', '" + U_CAISSE + "', '" + U_CCS + "')") === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
