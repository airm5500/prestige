/* PLAN DU 14/12, POINT 9 : TACHES INTERNES AUTOMATIQUES (decisions du 15/12).
 *
 * Quand la caissiere vend, le systeme cree lui-meme une tache pour les charges de commande, sans rien lui demander :
 *  - deconditionnement d'une boite (boite a apporter a la caisse) ;
 *  - prix modifie a la vente (garder le prix, avec report sur la fiche en option cochee par defaut, ou prix de la
 *    fiche conserve) ;
 *  - vente a stock nul (vente forcee).
 * Icone presse-papiers coche dans l'en-tete avec la pastille du nombre de taches en attente (rouge si delai depasse),
 * menu « Tâches en attente » (GESTION DES COMMANDES), « Fait » confirme dans l'icone, aucune fenetre.
 *
 * Par l'ecran de vente (clavier et souris), compte admin :
 *  1. une vente au comptant : un detail vendu a 12 qui ouvre une boite (contenance 10, 5 au rayon), un article au prix
 *     modifie (+5, quantite 2), un article vendu a stock nul (quantite 3, forcage permis) ; cloture ;
 *  2. bilan : exactement 3 taches pour la vente, du bon type, bonnes quantites et prix, auteur et date ; rien d'autre ;
 *  3. rapprochement : base = API = grille du menu = pastille de l'en-tete (nombre en attente) ; message redige par le
 *     systeme (produit, quantite, caissiere) ;
 *  4. delai : parametre a 0 -> taches en retard (pastille rouge) ; a 120 -> pas en retard ;
 *  5. « Fait » sur le deconditionnement (confirmation dans l'icone) : FAITE, qui, quand ; pastille - 1 ;
 *     « Garder le prix » (report coche) : fiche au nouveau prix, trace du changement de prix ; « Fait » sur la vente a
 *     stock nul ; une tache deja faite ne se refait pas ;
 *  6. une seconde vente au prix modifie, puis annulee : sa tache passe « annulée » et sort de la pastille ;
 *  7. rapport par caissiere et par type = base ; 1280 x 600 : l'icone « Fait » est visible ;
 *  8. sans le droit du menu : icone absente, API refusee. Aucune fenetre du navigateur, aucune erreur JS.
 * Tout ce que le test cree est retire (ventes, taches, prix et stocks remis).
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const D = require('../details/commun-deconditionnement');
const vues = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = A;

const TABLE_OK = () => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_tache_interne'") === '1';
const CONTENANCE = 10, RAYON = 5, VENDUS = 12;
const stock = (id) => Number(q("SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'"));
const poser = (id, v) => exec('UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = ' + v + ', int_NUMBER = ' + v + " WHERE lg_FAMILLE_ID = '" + id + "' AND lg_EMPLACEMENT_ID = '1'");
const prixFiche = (id) => Number(q("SELECT int_PRICE FROM t_famille WHERE lg_FAMILLE_ID = '" + id + "'"));
const taches = (venteId) => !TABLE_OK() ? [] : q(`SELECT CONCAT_WS('|', type, produit_id, quantite, IFNULL(ancien_prix, ''), IFNULL(nouveau_prix, ''), auteur_id, statut, IFNULL(traitee_par, ''), IFNULL(report_prix, ''))
  FROM t_tache_interne WHERE vente_id = '${venteId}' ORDER BY type`).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);

async function fermerMessages(p) {
  const vus = [];
  for (let i = 0; i < 5; i++) {
    const t = await vues.texteMessage(p).catch(() => '');
    if (!t) { break; }
    vus.push(t);
    const oui = await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()} button[itemId=yes]').some((b) => b.isVisible()));
    await vues.repondre(p, /imprimer le ticket/i.test(t) ? 'no' : oui ? 'yes' : 'ok').catch(() => {});
    await p.waitForTimeout(500);
  }
  return vus;
}
/* geste qui peut poser une question avant d'envoyer sa requete (stock insuffisant : forcer ? deconditionner ?) :
   les questions recoivent « Oui » jusqu'a la reponse du serveur */
async function avecQuestions(p, geste, url) {
  let fini = false;
  const rep = p.waitForResponse((x) => url.test(x.url()), { timeout: 60000 }).then((x) => { fini = true; return x; }).catch(() => { fini = true; return null; });
  await geste();
  const vus = [];
  for (let i = 0; i < 60 && !fini; i++) { await p.waitForTimeout(500); vus.push(...(await fermerMessages(p))); }
  const r = await rep;
  await p.waitForTimeout(1200);
  vus.push(...(await fermerMessages(p)));
  return { reponse: r, messages: vus };
}
async function taperArticle(p, cipProduit) {
  await vues.cliquer(p, L.CHAMP_PRODUIT);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(cipProduit, { delay: 15 });
  return avecQuestions(p, () => p.keyboard.press('Enter'), /\/vente\/add\/(assurance|item|vno)/);
}
async function quantite(p, cipProduit, k) {
  await p.evaluate(([c]) => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
    const r = g.getStore().findRecord('intCIP', c, 0, false, true, true); const col = g.headerCt.getGridColumns().filter((x) => x.dataIndex === 'intQUANTITY')[0];
    const ed = g.editingPlugin || g.plugins.filter((x) => x.startEdit)[0]; ed.startEdit(r, col); }, [cipProduit]);
  await p.waitForTimeout(300);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(k), { delay: 40 });
  return avecQuestions(p, () => p.keyboard.press('Enter'), /\/vente\/(update|item)/);
}
async function prixUnitaire(p, cipProduit, prix) {
  const id = await p.evaluate((c) => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
    const r = g.getStore().findRecord('intCIP', c, 0, false, true, true); const col = g.columns.filter((x) => x.dataIndex === 'intPRICEUNITAIR')[0];
    const cell = g.getView().getCell(r, col); cell.dom.id = cell.dom.id || 'e2e-pu-' + c; return cell.dom.id; }, cipProduit);
  await p.click('#' + id);
  await p.waitForTimeout(500);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(prix), { delay: 40 });
  const r = p.waitForResponse((x) => /\/vente\/update\/item/.test(x.url()), { timeout: 30000 }).catch(() => {});
  await p.keyboard.press('Enter');
  await r;
  await p.waitForTimeout(1500);
  await fermerMessages(p);
}
async function cloturer(p) {
  const net = await p.evaluate(() => { const x = testextjs.app.getController('VenteCtr').getNetAmountToPay(); return x ? Number(x.montantNet) : 0; });
  for (let essai = 0; essai < 3; essai++) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(net), { delay: 40 });
    await p.waitForTimeout(300);
    const lu = await p.evaluate(() => String(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue()).replace(/[^\d-]/g, ''));
    if (Number(lu) === net) { break; }
  }
  await p.keyboard.press('Tab');
  await p.waitForTimeout(500);
  const x = await avecQuestions(p, () => vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture'), /\/vente\/cloturer\/vno/);
  const corps = x.reponse ? await x.reponse.json().catch(() => ({})) : { pasDeReponse: true, messages: x.messages };
  corps.messages = x.messages;
  return corps;
}
const pastille = (p) => p.evaluate(() => { const b = document.getElementById('tache-badge'); const btn = document.getElementById('tache-btn');
  return { visible: !!btn && btn.offsetParent !== null && getComputedStyle(btn).display !== 'none', texte: b && b.style.display !== 'none' ? b.textContent.trim() : '',
    rouge: !!(b && b.classList.contains('tache-badge-retard')), icone: btn ? (btn.querySelector('i') || {}).className || '' : '' }; });
async function rafraichirPastille(p) {
  await p.evaluate(() => (typeof prestigeTachesBadge === 'function' ? prestigeTachesBadge() : null));
  await p.waitForTimeout(1500);
}
async function ouvrirMenu(p) {
  await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Tâches en attente');
  await p.waitForFunction(() => { const e = Ext.ComponentQuery.query('tachesinternes')[0]; return e && e.isVisible(true) && !e.down('#grille').getStore().isLoading(); }, null, { timeout: 30000 });
  await p.waitForTimeout(1000);
}
const lignesGrille = (p) => p.evaluate(() => Ext.ComponentQuery.query('tachesinternes #grille')[0].getStore().getRange().map((r) => r.data));
async function cliquerIcone(p, tacheId, infobulle) {
  const sel = await p.evaluate(([id, t]) => { const gr = Ext.ComponentQuery.query('tachesinternes #grille')[0]; const r = gr.getStore().findRecord('id', id, 0, false, true, true);
    if (!r) { return null; } const n = gr.getView().getNode(r); n.scrollIntoView({ block: 'nearest' }); const i = n.querySelector('img[data-qtip="' + t + '"]');
    return i && i.offsetParent !== null ? '#' + n.id + ' img[data-qtip="' + t + '"]' : null; }, [tacheId, infobulle]);
  if (!sel) { return { trouve: false }; }
  await p.click(sel);
  await p.waitForTimeout(600);
  const arme = await p.locator('text=Confirmer ?').filter({ visible: true }).count() > 0;
  const rep = p.waitForResponse((x) => /\/taches-internes\/.+\/faite/.test(x.url()), { timeout: 20000 }).catch(() => null);
  if (arme) { await p.locator('text=Confirmer ?').filter({ visible: true }).first().click(); }
  const r = await rep;
  const corps = r ? await r.json().catch(() => ({})) : {};
  await p.waitForFunction(() => !Ext.ComponentQuery.query('tachesinternes #grille')[0].getStore().isLoading(), null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(1000);
  return { trouve: true, arme, corps };
}

(async () => {
  const candidates = D.paires(40, 'DESC').filter((x) => x.c === CONTENANCE);
  const PD = candidates.length ? candidates[0] : D.paires(1, 'DESC')[0];
  const sauve = PD ? new D.Sauvegarde([PD]) : null;
  const PX = L.produitSimple(330), PZ = L.produitSimple(331);
  const prixAvant = prixFiche(PX.id), stockPZ = stock(PZ.id);
  const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_TACHES_INTERNES');
  const DEBUT = q('SELECT NOW()');
  let sess;
  const ventes = [];
  try {
    droit.remettre();
    ok('Précondition : table t_tache_interne présente (migration du point 9)', TABLE_OK());
    ok('Précondition : une paire boîte / détail et deux articles distincts', !!PD && PX.id !== PZ.id && !!L.cip(PX) && !!L.cip(PZ), PD ? PD.bcip + '/' + PD.dcip : 'aucune paire');
    if (PD.c !== CONTENANCE) { exec('UPDATE t_famille SET int_NUMBERDETAIL = ' + CONTENANCE + " WHERE lg_FAMILLE_ID = '" + PD.b + "'"); }
    poser(PD.b, 1); poser(PD.d, RAYON); poser(PZ.id, 0);
    A.parametre('FORCER_STOCK_VENTE', '1');
    A.parametre('KEY_IMPRIMER_TICKET_CAISSE', '0');
    A.parametre('KEY_DELAI_TACHE_INTERNE_MIN', '120');
    A.ouvrirCaisse();

    sess = await A.connecter();
    const { p, api } = sess;
    const dialogues = [];
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await p.context().route(/\/api\/v1\/vente\/ticket\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }));
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    const avantPastille = TABLE_OK() ? Number(q("SELECT COUNT(*) FROM t_tache_interne WHERE statut = 'EN_ATTENTE'")) : 0;

    /* 1. vente : detail 12 (boite ouverte), article au prix modifie, article a stock nul */
    await L.nouvelleVente(p);
    await vues.cliquer(p, L.CHAMP_PRODUIT);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(PD.dcip, { delay: 40 });
    await p.waitForSelector('.x-boundlist-item:visible', { timeout: 20000 });
    await p.locator('.x-boundlist-item:visible').filter({ hasText: PD.dcip }).first().click();
    await p.waitForTimeout(800);
    await vues.cliquer(p, 'doventemanager #contenu [xtype=fieldcontainer] #qtyField');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(VENDUS), { delay: 30 });
    await p.keyboard.press('Enter');
    await p.waitForTimeout(1500);
    await fermerMessages(p);
    await p.waitForTimeout(1500);
    await fermerMessages(p);
    const venteId = await L.venteCourante(p);
    L.noterVente(venteId); ventes.push(venteId);
    await taperArticle(p, L.cip(PX));
    await quantite(p, L.cip(PX), 2);
    const nouveauPrix = prixAvant + 5;
    await prixUnitaire(p, L.cip(PX), nouveauPrix);
    const ajoutPZ = await taperArticle(p, L.cip(PZ));
    await quantite(p, L.cip(PZ), 3);
    const lignes = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_QUANTITY, ':', int_PRICE_UNITAIR) ORDER BY lg_FAMILLE_ID) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`);
    const clo = await cloturer(p);
    console.log('messages a l\'ajout de l\'article a stock nul : ' + JSON.stringify(ajoutPZ.messages));
    ok('1. Vente close : détail ×12, article au prix modifié ×2, article à stock nul ×3', clo.success === true
      && q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${venteId}'`) === 'is_Closed', lignes + ' | ' + JSON.stringify(clo).slice(0, 200));
    ok('1. Stocks : boîte 1 → 0, détail 5 + 10 − 12 = 3, article à stock nul 0 → −3', stock(PD.b) === 0 && stock(PD.d) === 3 && stock(PZ.id) === -3,
      `${stock(PD.b)} / ${stock(PD.d)} / ${stock(PZ.id)}`);

    /* 2. bilan des taches de la vente */
    const t1 = taches(venteId);
    const attendu = [`DECONDITIONNEMENT|${PD.b}|1|||${A.ADMIN}|EN_ATTENTE||`, `PRIX_MODIFIE|${PX.id}|2|${prixAvant}|${nouveauPrix}|${A.ADMIN}|EN_ATTENTE||`,
      `VENTE_STOCK_NUL|${PZ.id}|3|||${A.ADMIN}|EN_ATTENTE||`];
    ok('2. Bilan : exactement 3 tâches pour la vente (déconditionnement 1 boîte, prix modifié ancien → nouveau ×2, stock nul ×3), auteur la caissière, en attente',
      JSON.stringify(t1) === JSON.stringify(attendu), t1.join(' ; ') + ' / attendu ' + attendu.join(' ; '));
    ok('2. Aucune autre tâche créée par le test', TABLE_OK() && q(`SELECT COUNT(*) FROM t_tache_interne WHERE cree_le >= '${DEBUT}' AND (vente_id IS NULL OR vente_id <> '${venteId}')`) === '0');

    /* 3. rapprochement : API, pastille, grille */
    const liste = await api('GET', '../api/v1/taches-internes?statut=EN_ATTENTE');
    const deLaVente = (liste.data || []).filter((x) => x.venteId === venteId);
    ok('3. API : les 3 tâches de la vente, message rédigé par le système (produit, quantité, caissière)', deLaVente.length === 3
      && deLaVente.every((x) => x.message && x.message.indexOf(x.libelle) >= 0 && /Essai/i.test(x.message)), JSON.stringify(deLaVente.map((x) => x.message)));
    await p.reload({ waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => { const n = window.Ext && window.testextjs && Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await rafraichirPastille(p);
    const enAttente = Number(q("SELECT COUNT(*) FROM t_tache_interne WHERE statut = 'EN_ATTENTE'"));
    const ps = await pastille(p);
    ok('3. En-tête : icône presse-papiers coché, pastille = tâches en attente en base', ps.visible && /fa-clipboard-check/.test(ps.icone) && Number(ps.texte) === Math.min(enAttente, 99) && enAttente === avantPastille + 3,
      JSON.stringify(ps) + ' base ' + enAttente);
    await p.setViewportSize({ width: 1280, height: 600 });
    await ouvrirMenu(p);
    const g = await lignesGrille(p);
    const gv = g.filter((x) => x.venteId === venteId);
    ok('3. Grille du menu = base : type, produit, quantité, prix, caissière', gv.length === 3 && gv.every((x) => {
      const b = taches(venteId).find((l) => l.startsWith(x.type + '|' + x.produitId + '|'));
      return b && Number(b.split('|')[2]) === Number(x.quantite) && (x.type !== 'PRIX_MODIFIE' || (Number(x.ancienPrix) === prixAvant && Number(x.nouveauPrix) === nouveauPrix));
    }), JSON.stringify(gv).slice(0, 400));

    /* 4. delai */
    A.parametre('KEY_DELAI_TACHE_INTERNE_MIN', '0');
    await rafraichirPastille(p);
    const enRetard = await api('GET', '../api/v1/taches-internes/compteur');
    ok('4. Délai à 0 : tâches en retard, pastille rouge', enRetard.enRetard >= 3 && (await pastille(p)).rouge, JSON.stringify(enRetard));
    A.parametre('KEY_DELAI_TACHE_INTERNE_MIN', '120');
    await rafraichirPastille(p);
    const dansLesTemps = await api('GET', '../api/v1/taches-internes/compteur');
    ok('4. Délai à 120 min : les tâches du test ne sont pas en retard', (await api('GET', '../api/v1/taches-internes?statut=EN_ATTENTE')).data.filter((x) => x.venteId === venteId).every((x) => !x.enRetard)
      && dansLesTemps.success === true, JSON.stringify(dansLesTemps));

    /* 5. traitements */
    await vues.cliquer(p, 'tachesinternes #btnRechercher');
    await p.waitForTimeout(1500);
    const idDe = (type) => (g.find((x) => x.venteId === venteId && x.type === type) || {}).id;
    const visibleFait = await p.evaluate((id) => { const gr = Ext.ComponentQuery.query('tachesinternes #grille')[0]; const r = gr.getStore().findRecord('id', id, 0, false, true, true);
      const i = gr.getView().getNode(r).querySelector('img[data-qtip="Fait"]'); if (!i) { return null; } const b = i.getBoundingClientRect(); return { bas: b.bottom, droite: b.right }; }, idDe('DECONDITIONNEMENT'));
    ok('7. À 1280 × 600, l\'icône « Fait » est visible', !!visibleFait && visibleFait.bas <= 600 && visibleFait.droite <= 1280, JSON.stringify(visibleFait));
    const f1 = await cliquerIcone(p, idDe('DECONDITIONNEMENT'), 'Fait');
    const b1 = taches(venteId).find((l) => l.startsWith('DECONDITIONNEMENT'));
    ok('5. « Fait » (déconditionnement) : confirmation dans l\'icône, tâche FAITE par l\'utilisateur, date posée', f1.trouve && f1.arme && f1.corps.success === true
      && /\|FAITE\|/.test(b1) && b1.split('|')[7] === A.ADMIN && q(`SELECT COUNT(*) FROM t_tache_interne WHERE vente_id = '${venteId}' AND type = 'DECONDITIONNEMENT' AND traitee_le IS NOT NULL`) === '1',
      JSON.stringify(f1) + ' | ' + b1);
    await rafraichirPastille(p);
    ok('5. Pastille − 1 après « Fait »', Number((await pastille(p)).texte) === Math.min(enAttente - 1, 99), (await pastille(p)).texte);
    const coche = await p.evaluate(() => { const c = Ext.ComponentQuery.query('tachesinternes #reporterPrix')[0]; return c ? c.getValue() : null; });
    ok('5. Option « reporter le prix gardé sur la fiche » cochée par défaut', coche === true, String(coche));
    const tracesPrix = () => q(`SELECT COUNT(*) FROM t_mouvementprice WHERE lg_FAMILLE_ID = '${PX.id}' AND dt_CREATED >= '${DEBUT}'`);
    const tracesAvant = tracesPrix();
    const fichesAvant = q(`SELECT COUNT(*) FROM t_mouvementprice WHERE lg_FAMILLE_ID = '${PX.id}' AND str_ACTION = 'FICHEARTICLE' AND dt_CREATED >= '${DEBUT}'`);
    const f2 = await cliquerIcone(p, idDe('PRIX_MODIFIE'), 'Garder le prix');
    const b2 = taches(venteId).find((l) => l.startsWith('PRIX_MODIFIE'));
    ok('5. « Garder le prix » (report coché) : fiche au nouveau prix, une trace du changement de prix, tâche FAITE avec report',
      f2.trouve && f2.corps.success === true && prixFiche(PX.id) === nouveauPrix && Number(tracesPrix()) === Number(tracesAvant) + 1 && /\|FAITE\|/.test(b2) && b2.endsWith('|1')
      && fichesAvant === '0' && q(`SELECT CONCAT(int_PRICE_OLD, '>', int_PRICE_NEW, ':', lg_USER_ID) FROM t_mouvementprice WHERE lg_FAMILLE_ID = '${PX.id}' AND str_ACTION = 'FICHEARTICLE' AND dt_CREATED >= '${DEBUT}'`) === prixAvant + '>' + nouveauPrix + ':' + A.ADMIN,
      JSON.stringify(f2) + ' | fiche ' + prixFiche(PX.id) + ' | ' + b2 + ' | traces ' + tracesAvant + ' -> ' + tracesPrix());
    /* les taches faites se relisent (filtre « Faites ») : qui, quand, prix reporte */
    const faites = ((await api('GET', '../api/v1/taches-internes?statut=FAITE')).data || []).filter((x) => x.venteId === venteId);
    ok('5. Filtre « Faites » : les 2 tâches traitées relues avec qui et quand, report du prix', faites.length === 2 && faites.every((x) => x.traiteePar === 'Essai E2E' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(x.traiteeLe))
      && faites.filter((x) => x.type === 'PRIX_MODIFIE').every((x) => x.reportPrix === 1), JSON.stringify(faites).slice(0, 400));
    const f3 = await cliquerIcone(p, idDe('VENTE_STOCK_NUL'), 'Fait');
    ok('5. « Fait » (vente à stock nul) : tâche FAITE', f3.trouve && f3.corps.success === true && /\|FAITE\|/.test(taches(venteId).find((l) => l.startsWith('VENTE_STOCK_NUL'))), JSON.stringify(f3));
    const refait = await api('POST', '../api/v1/taches-internes/' + idDe('VENTE_STOCK_NUL') + '/faite', { reporterPrix: false });
    ok('5. Une tâche déjà faite ne se refait pas', refait.success === false, JSON.stringify(refait));

    /* 6. vente au prix modifie puis annulee */
    exec(`UPDATE t_famille SET int_PRICE = ${prixAvant} WHERE lg_FAMILLE_ID = '${PX.id}'`);
    await p.setViewportSize({ width: 1500, height: 900 });
    await L.nouvelleVente(p);
    await taperArticle(p, L.cip(PX));
    const vente2 = await L.venteCourante(p);
    L.noterVente(vente2); ventes.push(vente2);
    await prixUnitaire(p, L.cip(PX), prixAvant + 10);
    const clo2 = await cloturer(p);
    const t2 = taches(vente2);
    ok('6. Seconde vente au prix modifié : une tâche PRIX_MODIFIE', clo2.success === true && t2.length === 1 && t2[0].startsWith('PRIX_MODIFIE|' + PX.id + '|1|' + prixAvant + '|' + (prixAvant + 10)), t2.join(' ; '));
    /* annulation par l'ecran des ventes (motif choisi sur l'icone, confirmation dans le motif) */
    const ref2 = q(`SELECT str_REF FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${vente2}'`);
    const statutAnn = await L.annulerVente(p, ref2);
    const annulee = { success: statutAnn === 200 && q(`SELECT b_IS_CANCEL FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${vente2}'`) === '1', msg: 'http ' + statutAnn };
    const l2 = ((await api('GET', '../api/v1/taches-internes?statut=TOUTES')).data || []).find((x) => x.venteId === vente2);
    const cpt = await api('GET', '../api/v1/taches-internes/compteur');
    const attente = ((await api('GET', '../api/v1/taches-internes?statut=EN_ATTENTE')).data || []).some((x) => x.venteId === vente2);
    ok('6. Vente annulée : sa tâche apparaît « annulée », hors des tâches en attente et de la pastille', annulee.success === true && l2 && l2.statut === 'ANNULEE' && !attente
      && cpt.enAttente === Number(q("SELECT COUNT(*) FROM t_tache_interne t WHERE t.statut = 'EN_ATTENTE' AND NOT EXISTS (SELECT 1 FROM t_preenregistrement v WHERE v.lg_PREENREGISTREMENT_ID = t.vente_id AND (v.b_IS_CANCEL = 1 OR v.str_STATUT <> 'is_Closed'))")),
      JSON.stringify({ ann: annulee.success, msg: annulee.msg, statut: l2 && l2.statut, attente, cpt }));
    const refusAnnulee = await api('POST', '../api/v1/taches-internes/' + (l2 || {}).id + '/faite', { reporterPrix: true });
    ok('6. Une tâche annulée ne se traite pas (aucun prix reporté)', !!l2 && refusAnnulee.success === false && /annulée/.test(refusAnnulee.message || '') && prixFiche(PX.id) === prixAvant
      && q(`SELECT statut FROM t_tache_interne WHERE id = '${(l2 || {}).id}'`) === 'EN_ATTENTE', JSON.stringify(refusAnnulee));

    /* 7. rapport */
    const rap = await api('GET', '../api/v1/taches-internes/rapport');
    const ligneRap = (type) => (rap.data || []).find((x) => x.auteurId === A.ADMIN && x.type === type) || {};
    const baseRap = (type, statut) => Number(q(`SELECT COUNT(*) FROM t_tache_interne WHERE auteur_id = '${A.ADMIN}' AND type = '${type}'${statut ? ` AND statut = '${statut}'` : ''}`));
    ok('7. Rapport par caissière et par type = base (nombre et faites)', ['DECONDITIONNEMENT', 'PRIX_MODIFIE', 'VENTE_STOCK_NUL'].every((t) => Number(ligneRap(t).nombre) === baseRap(t) && Number(ligneRap(t).faites) === baseRap(t, 'FAITE')),
      JSON.stringify(rap.data || rap).slice(0, 300));

    /* 8. sans le droit */
    droit.retirer();
    const sans = await A.connecter();
    await sans.p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0; }, null, { timeout: 120000 });
    await sans.p.waitForTimeout(3000);
    const psSans = await pastille(sans.p);
    const apiSans = await sans.api('GET', '../api/v1/taches-internes?statut=EN_ATTENTE');
    const faiteSans = await sans.api('POST', '../api/v1/taches-internes/' + idDe('DECONDITIONNEMENT') + '/faite', {});
    await sans.b.close().catch(() => {});
    droit.remettre();
    ok('8. Sans le droit : icône absente de l\'en-tête, lecture et traitement refusés', !psSans.visible && apiSans.success === false && faiteSans.success === false, JSON.stringify([psSans, apiSans, faiteSans]).slice(0, 300));
    ok('Aucune fenêtre surgissante du navigateur', dialogues.length === 0, dialogues.join(' | '));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack || String(e));
  } finally {
    droit.remettre();
    if (sess) { await sess.b.close().catch(() => {}); }
    if (TABLE_OK()) { exec(`DELETE FROM t_tache_interne WHERE cree_le >= '${DEBUT}' AND produit_id IN ('${PD ? PD.b : ''}', '${PD ? PD.d : ''}', '${PX.id}', '${PZ.id}')`); }
    try { A.nettoyer(); } catch (e) { ok('Nettoyage des ventes', false, e.message); }
    exec(`UPDATE t_famille SET int_PRICE = ${prixAvant} WHERE lg_FAMILLE_ID = '${PX.id}'`);
    exec(`DELETE FROM t_mouvementprice WHERE lg_FAMILLE_ID = '${PX.id}' AND dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${A.ADMIN}'`);
    poser(PZ.id, stockPZ);
    ok('Nettoyage : paire boîte / détail remise à l\'identique', !sauve || sauve.remettre());
    ok('Nettoyage : tâches du test retirées, prix et stock remis', (!TABLE_OK() || q(`SELECT COUNT(*) FROM t_tache_interne WHERE cree_le >= '${DEBUT}' AND produit_id IN ('${PX.id}', '${PZ.id}')`) === '0')
      && prixFiche(PX.id) === prixAvant && stock(PZ.id) === stockPZ
      && q(`SELECT COUNT(*) FROM t_mouvementprice WHERE lg_FAMILLE_ID = '${PX.id}' AND dt_CREATED >= '${DEBUT}'`) === '0', `prix ${prixFiche(PX.id)} / ${prixAvant}, stock ${stock(PZ.id)} / ${stockPZ}`);
    process.exit(A.bilan() ? 1 : 0);
  }
})();
