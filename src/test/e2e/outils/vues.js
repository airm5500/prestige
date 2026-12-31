/* PARCOURS PAR LES VUES : aide commune aux tests d'ecran.
 *
 * Les tests passent par le vrai chemin de l'ecran : formulaire de connexion, volet du menu deplie d'un clic, menu
 * parent clique dans l'arbre, entree cliquee dans le volet flottant. Aucun ecran n'est ouvert par le code : un menu
 * absent des droits de l'utilisateur fait echouer le parcours.
 */
const BASE = process.env.BASE || 'http://localhost:8080/prestige';

async function connexion(p, login, mdp) {
  await p.goto(BASE + '/security/index.html', { waitUntil: 'domcontentloaded' });
  await p.fill('#str_login', login); await p.fill('#str_password', mdp); await p.click('#login');
  await p.waitForURL('**/general/**', { timeout: 60000 });
  /* premier chargement apres un deploiement : jusqu'a 2 a 3 min */
  await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app, null, { timeout: 240000 });
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  await p.waitForLoadState('networkidle').catch(() => {});
}

/* menu parent puis entree, par leurs libelles affiches */
async function ouvrirMenu(p, parent, entree) {
  const visible = (sel) => p.locator(sel).filter({ visible: true });
  if (await visible('.prestige-nav .x-grid-row').count() === 0) {
    const id = await p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n.placeholder ? n.placeholder.getId() : null; });
    if (!id) { throw new Error('Volet du menu introuvable'); }
    await p.click('#' + id);
    await visible('.prestige-nav .x-grid-row').first().waitFor({ timeout: 10000 });
  }
  const exact = (t) => new RegExp('^\\s*' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*$');
  await visible('.prestige-nav .x-grid-row').filter({ has: p.getByText(exact(parent)) }).first().click();
  const item = visible('.prestige-flyout-menu .x-menu-item').filter({ has: p.getByText(exact(entree)) }).first();
  await item.waitFor({ timeout: 10000 });
  /* retour du 22/11 (lot 9) : sous-menus tries par ordre alphabetique ; un long volet (ANALYSE DE GESTION, 43 entrees)
     defile par ses fleches : l'entree est amenee dans le volet comme le ferait la molette, puis cliquee */
  await item.evaluate((e) => e.scrollIntoView({ block: 'nearest' }));
  await item.click();
}

/* libelle affiche du menu parent d'un ecran, lu dans le menu charge : il change d'une base a l'autre (GESTION DES FICHIERS,
   PARAMETRAGES) ; vide si l'ecran n'a pas d'entree dans le menu de cet utilisateur */
async function menuParent(p, xtype) {
  return p.evaluate((x) => { let t = ''; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (!t && n.get('id') === x) { t = n.parentNode.get('text'); } }); return t; }, xtype);
}

/* libelle affiche d'une entree (« Factures Compagnies Ass » ou « Factures groupees » selon la base) */
async function libelleMenu(p, xtype, defaut) {
  return p.evaluate(([x, d]) => { let t = d; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === x) { t = n.get('text'); } }); return t; }, [xtype, defaut]);
}

/* ecran dont le menu peut etre masque au profit d'un menu qui le remplace (correctifs-affichage.js, MENUS_REMPLACES ;
   plan du 14/11 : « Ouverture de Caisse » et « Cloture de Caisse » remplaces par « Ouverture/clôture caisse ») :
   par son menu s'il est affiche, sinon par son composant, comme l'application ouvre un ecran */
async function ouvrirEcran(p, parent, entree, xtype) {
  const affiche = await p.evaluate((x) => { let t = false; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === x) { t = true; } }); return t; }, xtype);
  if (affiche) { return ouvrirMenu(p, parent, entree); }
  return p.evaluate(([x, t]) => testextjs.app.getController('App').onLoadNewComponent(x, t, ''), [xtype, entree]);
}

/* vrai clic de souris sur le composant visible designe (requete de composants ExtJS) */
async function cliquer(p, requete, options) {
  /* un bouton soumis a un droit apparait a la reponse du serveur (31/12) : il est attendu, comme le ferait l'utilisateur */
  await p.waitForFunction((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true)), requete, { timeout: 5000 }).catch(() => {});
  const id = await p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0]; return c ? c.getId() : null; }, requete);
  if (!id) { throw new Error('Composant absent ou masqué : ' + requete); }
  await p.click('#' + id, options);
}

/* liste deroulante : clic sur sa fleche, puis clic sur l'element de rang donne (ou de libelle donne) de la liste */
async function choisir(p, requete, element) {
  const ids = await p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0]; if (!c) { return null; }
    const t = c.triggerEl && (c.triggerEl.first ? c.triggerEl.first() : c.triggerEl.item(0)); return { trigger: t && t.dom.id, picker: c.getPicker().getId() }; }, requete);
  if (!ids || !ids.trigger) { throw new Error('Liste déroulante absente ou masquée : ' + requete); }
  await p.click('#' + ids.trigger);
  const items = p.locator('#' + ids.picker + ' .x-boundlist-item');
  await items.first().waitFor({ timeout: 15000 });
  const cible = typeof element === 'number' ? items.nth(element) : items.filter({ hasText: element }).first();
  const texte = (await cible.textContent()).trim();
  await cible.click();
  return texte;
}

/* champ texte ou date : clic, tout selectionner, frappe, puis Tab.
 * Plan du 21/11, point 7.2 : une date « Du » ou « Au » remplacee a l'ecran par le selecteur de periode unique
 * (ChampPeriode) se saisit dans ce champ : la periode entiere y est tapee, l'autre date restant celle de l'ecran. */
async function saisir(p, requete, texte) {
  const periode = await p.evaluate(([r, t]) => { const c = Ext.ComponentQuery.query(r)[0];
    if (!c || !c.champPeriode || c.isVisible(true) || !c.champPeriode.isVisible(true)) { return null; }
    const ext = c.ownerCt.query('datefield').filter((x) => x.champPeriode === c.champPeriode && x !== c)[0];
    const autre = ext && ext.getValue() ? Ext.Date.format(ext.getValue(), 'd/m/Y') : '';
    const texte = !t && !autre ? '' : c.rolePeriode === 'debut' ? (t + ' → ' + autre).trim() : (autre + ' → ' + t).trim();
    return { id: c.champPeriode.inputEl.dom.id, texte }; }, [requete, texte]);
  if (periode) {
    await p.click('#' + periode.id);
    await p.keyboard.press('Control+A');
    if (periode.texte) { await p.keyboard.type(periode.texte, { delay: 20 }); } else { await p.keyboard.press('Delete'); }
    await p.keyboard.press('Tab');
    return;
  }
  await cliquer(p, requete);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(texte, { delay: 20 });
  await p.keyboard.press('Tab');
}

/* Periode entiere tapee dans le selecteur unique (ChampPeriode) pose sur le champ de fin « requeteFin » : « du → au »,
 * puis Tab. Pour avancer ou reculer une periode d'un coup : deux appels a « saisir » (debut puis fin) remettraient
 * dans l'ordre une periode intermediaire. Retour du 22/11 sur le point 7.2. */
async function saisirPeriode(p, requeteFin, du, au) {
  const id = await p.evaluate((r) => { const c = Ext.ComponentQuery.query(r)[0]; return c && c.champPeriode ? c.champPeriode.inputEl.dom.id : null; }, requeteFin);
  if (!id) { throw new Error('Sélecteur de période absent : ' + requeteFin); }
  await p.click('#' + id);
  await p.keyboard.press('Escape');
  await p.keyboard.press('Control+A');
  await p.keyboard.type((du || '') + ' → ' + (au || ''), { delay: 15 });
  await p.keyboard.press('Tab');
}

/* texte des boites de message visibles */
const texteMessage = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').map((b) => b.el.dom.textContent).join(' | '));

async function attendreMessage(p, texte, delai) {
  const fin = Date.now() + (delai || 10000);
  while (Date.now() < fin) { const t = await texteMessage(p); if (t.indexOf(texte) >= 0) { return t; } await p.waitForTimeout(200); }
  return null;
}

/* clic sur le bouton (ok, yes, no, cancel) de la boite de message visible */
const repondre = (p, bouton) => cliquer(p, 'messagebox{isVisible()} button[itemId=' + bouton + ']');

/* apres le clic sur l'icone « Annuler.Vente » : plan du 08/11, point 18, le motif est choisi dans un menu sur l'icone et la
   confirmation se fait dans le motif (premier clic : motif, second clic : « Confirmer »). Ancien code : fenetre « Annuler », Oui. */
async function confirmerAnnulation(p, motif) {
  const item = p.locator('.prestige-motif-vente .prestige-motif-item').filter({ hasText: motif || 'Erreur de saisie' }).first();
  if (await item.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false)) {
    await item.click();
    await p.waitForTimeout(600);
    await p.locator('.prestige-motif-vente .prestige-motif-item').filter({ hasText: 'Confirmer' }).first().click();
  } else {
    await attendreMessage(p, 'Annuler', 15000);
    await repondre(p, 'yes');
  }
}

/* apres le clic sur l'icone « Modifier » d'une vente terminee : plan du 08/11, point 18, motif obligatoire choisi dans le
   menu sur l'icone, un seul clic (sans menu : ancien code, rien a faire) */
async function choisirMotif(p, motif) {
  const item = p.locator('.prestige-motif-vente .prestige-motif-item').filter({ hasText: motif || 'Erreur de saisie' }).first();
  if (await item.waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false)) { await item.click(); }
}

module.exports = { BASE, connexion, ouvrirMenu, menuParent, libelleMenu, ouvrirEcran, cliquer, choisir, saisir, saisirPeriode, texteMessage, attendreMessage, repondre, confirmerAnnulation, choisirMotif };
