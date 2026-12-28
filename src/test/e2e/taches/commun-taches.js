/* Plan du 14/12, point 9 : gestes partages des tests des taches internes (vente par l'ecran, pastille, menu). */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const vues = require('../outils/vues');
const { q } = A;

const TABLE_OK = () => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_tache_interne'") === '1';
const taches = (venteId) => !TABLE_OK() ? [] : q(`SELECT CONCAT_WS('|', type, produit_id, quantite, IFNULL(ancien_prix, ''), IFNULL(nouveau_prix, ''), auteur_id, statut, IFNULL(traitee_par, ''), IFNULL(report_prix, ''))
  FROM t_tache_interne WHERE vente_id = '${venteId}' ORDER BY type`).split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
/* signalement apres validation de la vente, hors de la clôture : attente des taches attendues (au plus `ms`) */
async function attendreTaches(p, venteId, nombre, ms) {
  const fin = Date.now() + (ms || 15000);
  let t = taches(venteId);
  while (t.length < nombre && Date.now() < fin) { await p.waitForTimeout(500); t = taches(venteId); }
  return t;
}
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
/* depuis le 28/12, la pastille compte aussi les BL a TVA incoherente : leur nombre, lu par le tableau de bord */
const tva = { n: 0 };
const lireTva = async (p) => { const j = await p.evaluate(async () => (await fetch('../api/v1/tableau-bord/alertes?frais=1')).json()); tva.n = Number((j.tvaBl || {}).nombre || 0); return tva.n; };
const lignesGrille = (p) => p.evaluate(() => Ext.ComponentQuery.query('tachesinternes #grille')[0].getStore().getRange().map((r) => r.data));
/* « Fait » = icone ; « Garder le prix » et « Prix de la fiche » = boutons nommes (22/12), ou les anciennes icones */
async function cliquerIcone(p, tacheId, infobulle) {
  const CHOIX = { 'Garder le prix': 'vente', 'Prix de la fiche': 'fiche' };
  const sel = await p.evaluate(([id, t, choix]) => { const gr = Ext.ComponentQuery.query('tachesinternes #grille')[0]; const r = gr.getStore().findRecord('id', id, 0, false, true, true);
    if (!r) { return null; } const n = gr.getView().getNode(r); n.scrollIntoView({ block: 'nearest' });
    const s = choix ? '[data-choix="' + choix + '"]' : 'img[data-qtip="' + t + '"]'; const i = n.querySelector(s);
    return i && i.offsetParent !== null ? '#' + n.id + ' ' + s : null; }, [tacheId, infobulle, CHOIX[infobulle] || null]);
  if (!sel) { return { trouve: false }; }
  await p.click(sel);
  await p.waitForTimeout(600);
  const CONFIRMER = /^(Confirmer|Garder la vente|Garder la fiche) \?$/;
  const bulle = p.locator('.prestige-confirmer-icone').filter({ hasText: CONFIRMER, visible: true });
  const arme = await bulle.count() > 0;
  const rep = p.waitForResponse((x) => /\/taches-internes\/.+\/faite/.test(x.url()), { timeout: 20000 }).catch(() => null);
  if (arme) { await bulle.first().click(); }
  const r = await rep;
  const corps = r ? await r.json().catch(() => ({})) : {};
  await p.waitForFunction(() => !Ext.ComponentQuery.query('tachesinternes #grille')[0].getStore().isLoading(), null, { timeout: 20000 }).catch(() => {});
  await p.waitForTimeout(1000);
  return { trouve: true, arme, corps };
}


module.exports = { tva, lireTva, TABLE_OK, taches, attendreTaches, fermerMessages, avecQuestions, taperArticle, quantite, prixUnitaire, cloturer, pastille,
  rafraichirPastille, ouvrirMenu, lignesGrille, cliquerIcone };
