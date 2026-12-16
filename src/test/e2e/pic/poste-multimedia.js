/* ESSAI DE PIC : UN POSTE MULTIMEDIA (processus enfant de pic-officine.js), par le vrai chemin de l'ecran.
 *
 * Roles :
 *  - achats : entree d'un bon de livraison (menu « Gestion des entrees », icone « Detail livraison » du bon, « ENTREE EN
 *    STOCK », Oui aux unites gratuites, Oui a la confirmation, Non a l'impression des entrees et des etiquettes) ; les
 *    bons sont prepares par l'orchestrateur (marque de l'essai) sur des produits vendus en meme temps aux caisses ;
 *    puis une commande (« NOUVELLE COMMANDE », grossiste, trois articles tapes par leur CIP, quantite, Entree) ;
 *  - stock : Fiche article (mot tape, Entree, apercu d'une ligne par double-clic), Suivi mouvement article d'un produit
 *    vendu aux caisses, Travaux d'inventaire (liste) ;
 *  - gestion : tableau de bord (icone d'accueil, puis « Actualiser »), Ticket Z du jour, ventes terminees du jour,
 *    recapitulatif des articles vendus sur 7 jours, releve PDF de la Gestion de caisse (bouton « Imprimer » : delai du
 *    clic au PDF servi).
 * Chaque geste est chronometre du premier clic au repos de la page (aucune requete en vol depuis 400 ms, aucun masque de
 * chargement) et envoye a l'orchestrateur avec son issue. Pause entre deux gestes : PAUSE_MS (rythme d'un poste
 * d'officine, plus court au pic).
 */
const path = require('path');
const C = require('./commun-pic');
const vues = require('../outils/vues');

let cfg = null, p = null, b = null, ctx = null, suivi = null, arret = false, enCours = Promise.resolve(), enVol = 0, derniere = Date.now();
const GESTE_MAX = Number(process.env.GESTE_MAX || 120) * 1000;
const attendre = (ms) => p.waitForTimeout(ms);
const jour = (d) => d.toISOString().slice(0, 10);

async function repos() {
  const limite = Date.now() + GESTE_MAX;
  while (Date.now() < limite) {
    const masque = await p.evaluate(() => Array.prototype.some.call(document.querySelectorAll('.x-mask-msg'), (e) => e.offsetParent !== null)).catch(() => false);
    if (!masque && enVol === 0 && Date.now() - derniere >= 400) { return derniere; }
    await attendre(50);
  }
  throw new Error('geste non abouti en ' + GESTE_MAX / 1000 + ' s');
}
async function geste(nom, action, sansRepos) {
  const t0 = Date.now();
  try {
    const fin = await action();
    const tf = sansRepos ? (fin || Date.now()) : await repos();
    const m = await vues.texteMessage(p).catch(() => '');
    const erreur = m && /erreur|error|exception|impossible|échec|echec/i.test(m) ? m.slice(0, 200) : undefined;
    C.envoyer('geste', { poste: cfg.poste, role: cfg.role, nom, ms: Math.max(0, tf - t0), ok: !erreur, detail: erreur, debut: t0 });
    if (erreur) { await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').forEach((x) => x.close())).catch(() => {}); }
  } catch (e) {
    const capture = path.join(cfg.dossier, 'echec-' + cfg.role + cfg.poste + '-' + Date.now() + '.png');
    await p.screenshot({ path: capture }).catch(() => {});
    const ecran = await vues.texteMessage(p).catch(() => '');
    C.envoyer('geste', { poste: cfg.poste, role: cfg.role, nom, ms: Date.now() - t0, ok: false, debut: t0, capture,
      detail: String(e.message).split(/\r?\n/)[0].slice(0, 200) + (ecran ? ' ; ecran : ' + ecran.slice(0, 150) : '') });
    await p.keyboard.press('Escape').catch(() => {});
    await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').forEach((x) => x.close())).catch(() => {});
  }
}
async function ouvrir(xtype) {
  const lib = await p.evaluate((x) => { let r = null; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode()
    .cascadeBy((n) => { if (!r && n.get('id') === x && n.parentNode) { r = [n.parentNode.get('text'), n.get('text')]; } }); return r; }, xtype);
  if (!lib) { throw new Error('ecran ' + xtype + ' absent du menu'); }
  await p.keyboard.press('Escape').catch(() => {});
  await vues.ouvrirMenu(p, lib[0], lib[1]);
}
async function bouton(xtype, texte) {
  const id = await p.evaluate(([x, t]) => { const v = Ext.ComponentQuery.query(x).filter((c) => c.isVisible(true))[0]; if (!v) { return null; }
    const btn = v.query('button').filter((k) => k.isVisible(true) && new RegExp('^\\s*' + t + '\\s*$', 'i').test((k.getText() || '').replace(/&eacute;/g, 'é')))[0];
    return btn ? btn.getId() : null; }, [xtype, texte]);
  if (!id) { throw new Error('bouton « ' + texte + ' » introuvable dans ' + xtype); }
  await p.click('#' + id);
}
const poser = (requete, d) => p.evaluate(([r, v]) => { const c = r.charAt(0) === '#' && r.indexOf(' ') < 0 ? Ext.getCmp(r.slice(1)) : Ext.ComponentQuery.query(r)[0];
  c.setValue(Ext.Date.parse(v, 'Y-m-d')); }, [requete, d]);

/* ---- achats ---- */
async function entreeBl(bl) {
  await geste('BL : liste des entrees', async () => {
    await ouvrir('bonlivraisonmanager');
    await p.waitForFunction((x) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading()
      && g.getStore().findExact('lg_BON_LIVRAISON_ID', x) >= 0; }, bl, { timeout: GESTE_MAX });
  });
  await geste('BL : detail du bon', async () => {
    const icone = await p.evaluate((x) => { const g = Ext.ComponentQuery.query('bonlivraisonmanager')[0], v = g.getView();
      const n = v.getNode(g.getStore().findExact('lg_BON_LIVRAISON_ID', x)); n.scrollIntoView();
      const img = n.querySelector('img.x-action-col-0'); img.id = img.id || ('pic-detail-' + Date.now()); return img.id; }, bl);
    await p.click('#' + icone);
    await p.waitForFunction(() => Ext.getCmp('btn_enterstock') && Ext.getCmp('btn_enterstock').isVisible(true), null, { timeout: GESTE_MAX });
  });
  let fin = null;
  await geste('BL : entree en stock (clic sur Oui -> question d\'impression)', async () => {
    await vues.cliquer(p, '#btn_enterstock');
    if (!await vues.attendreMessage(p, 'UNITÉS GRATUITES', 20000)) { throw new Error('question des unites gratuites absente'); }
    await vues.repondre(p, 'yes');
    if (!await vues.attendreMessage(p, "Confirmer l'entrée en stock", 20000)) { throw new Error('confirmation absente'); }
    const t0 = Date.now();
    await vues.repondre(p, 'yes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('avoirsbonfenetre').length > 0
      || Ext.ComponentQuery.query('messagebox{isVisible()}').some((m) => /impression des entrées/.test(m.el.dom.textContent)), null, { timeout: 600000 });
    fin = Date.now();
    if (await p.evaluate(() => Ext.ComponentQuery.query('avoirsbonfenetre').length > 0)) {
      await p.waitForFunction(() => /vc-tableau|vc-vide/.test(Ext.ComponentQuery.query('avoirsbonfenetre')[0].getEl().dom.innerHTML), null, { timeout: 60000 });
      await p.click('.vc-pied [data-action=fermer]');
    }
    return t0 + (fin - t0);
  }, true);
  C.envoyer('bl', { poste: cfg.poste, bl, entre: fin !== null });
  if (await vues.attendreMessage(p, 'impression des entrées', 60000)) { await vues.repondre(p, 'no'); }
  if (await vues.attendreMessage(p, 'imprimer les étiquettes', 20000)) { await vues.repondre(p, 'no'); }
  await attendre(1000);
}
async function commande() {
  await geste('commande : ouverture', () => ouvrir('i_order_manager'));
  await geste('commande : nouvelle commande', async () => {
    await bouton('commandesencours', 'NOUVELLE COMMANDE');
    await p.waitForFunction(() => Ext.getCmp('str_NAME') && Ext.getCmp('str_NAME').rendered, null, { timeout: GESTE_MAX });
  });
  await attendre(800);
  await p.evaluate((g) => { const c = Ext.getCmp('lgGROSSISTEID'); c.getStore().load({ callback: () => c.setValue(g) }); }, cfg.grossiste);
  await p.waitForFunction((g) => Ext.getCmp('lgGROSSISTEID').getValue() === g, cfg.grossiste, { timeout: 30000 }).catch(() => {});
  for (let k = 0; k < 3; k++) {
    const cip = cfg.produits[(cfg.compteur++ * 7 + k) % cfg.produits.length].cip;
    await geste('commande : article ajoute', async () => {
      await p.click('#str_NAME-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.type(cip, { delay: 40 });
      await p.waitForFunction(() => { const x = Ext.getCmp('str_NAME'); return x.isExpanded && x.getStore().getCount() > 0 && !x.getStore().isLoading(); }, null, { timeout: GESTE_MAX });
      await p.locator('#' + await p.evaluate(() => Ext.getCmp('str_NAME').picker.getId()) + ' .x-boundlist-item').first().click();
      await p.waitForFunction(() => document.activeElement && /int_QUANTITE/.test(document.activeElement.id), null, { timeout: 15000 });
      await p.keyboard.press('Control+A'); await p.keyboard.type('5'); await p.keyboard.press('Enter');
    });
    await attendre(1500);
  }
}

/* ---- stock ---- */
const MOTS = ['PARA', 'DOLI', 'AMOX', 'VITA', 'SIROP', 'CREME', 'GEL', 'COMP', 'IBU', 'SPASF'];
async function stock() {
  await geste('fiche article : ouverture', () => ouvrir('famillemanager'));
  await geste('fiche article : recherche', async () => { await vues.saisir(p, '#rechecher', MOTS[cfg.compteur++ % MOTS.length]); await p.keyboard.press('Enter'); });
  await attendre(1500);
  await geste('fiche article : apercu', async () => {
    const n = await p.locator('.x-grid-row:visible').count();
    if (n > 1) { await p.locator('.x-grid-row:visible').nth(1 + (cfg.compteur % Math.min(n - 1, 15))).locator('td').nth(2).dblclick(); }
  });
  await attendre(cfg.pauseMs);
  await p.keyboard.press('Escape').catch(() => {});
  await geste('suivi mouvement article : ouverture', () => ouvrir('suivientreevente'));
  await attendre(cfg.pauseMs);
  await geste('travaux d\'inventaire : liste', () => ouvrir('inventaire'));
}

/* ---- gestion ---- */
async function gestion() {
  const aujourdhui = jour(new Date());
  await geste('tableau de bord : accueil', async () => {
    await p.click('.hdr-metro');
    await p.waitForFunction(() => Ext.ComponentQuery.query('tableaubord').some((x) => x.isVisible(true)), null, { timeout: GESTE_MAX });
  });
  await geste('tableau de bord : actualiser', async () => {
    const id = await p.evaluate(() => { const t = Ext.ComponentQuery.query('tableaubord').filter((x) => x.isVisible(true))[0];
      const k = t && t.query('button').filter((x) => x.isVisible(true) && /actualiser/i.test(x.getText() || x.tooltip || ''))[0]; return k ? k.getId() : null; });
    if (id) { await p.click('#' + id); }
  });
  await attendre(cfg.pauseMs);
  await geste('Ticket Z du jour', async () => {
    await ouvrir('ticketzmanager');
    await p.waitForSelector('.ticketz-carte, .ticketz-vide', { timeout: GESTE_MAX });
    await poser('ticketzmanager #dtStart', aujourdhui); await poser('ticketzmanager #dtEnd', aujourdhui);
    await bouton('ticketzmanager', 'Afficher');
  });
  await attendre(cfg.pauseMs);
  await geste('ventes terminees du jour', async () => {
    await ouvrir('ventemanager');
    await poser('ventemanager #dtStart', aujourdhui); await poser('ventemanager #dtEnd', aujourdhui);
    await vues.cliquer(p, 'ventemanager #rechercher');
  });
  await attendre(cfg.pauseMs);
  await geste('recap articles vendus, 7 jours', async () => {
    await ouvrir('articlevendurecapitulatif');
    await poser('#dt_debut', jour(new Date(Date.now() - 6 * 86400000))); await poser('#dt_fin', aujourdhui);
    await bouton('articlevendurecapitulatif', 'rechercher');
  });
  await attendre(cfg.pauseMs);
  await geste('gestion de caisse : ouverture', () => ouvrir('gestcaissemanager'));
  /* edition PDF : delai du clic sur « Imprimer » au PDF servi (regle des tests de delai d'impression) */
  await geste('PDF : releve de la gestion de caisse (clic -> PDF servi)', async () => {
    const redirige = ctx.waitForEvent('response', { predicate: (r) => /BalancePdfServlet/.test(r.url()) && r.status() < 400, timeout: GESTE_MAX });
    const onglet = ctx.waitForEvent('page', { timeout: GESTE_MAX }).catch(() => null);
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('gestcaissemanager #imprimer')[0].getId()));
    const r = await redirige;
    /* le PDF : adresse de la redirection suivie par le contexte du navigateur (memes cookies), corps lu en entier ;
       l'onglet ouvert par l'ecran est ferme (le lecteur PDF du navigateur sans tete n'emet pas de reponse a attendre) */
    let pdf = null, octets = 0, entete = '';
    const cible = r.status() === 302 ? new URL(r.headers().location || '', r.url()).href : null;
    if (cible) {
      const rep = await ctx.request.get(cible, { timeout: GESTE_MAX }).catch(() => null);
      if (rep) { const corps = await rep.body().catch(() => Buffer.alloc(0)); pdf = rep.status(); octets = corps.length; entete = corps.slice(0, 4).toString('latin1'); }
    }
    onglet.then((pg) => pg && pg.close().catch(() => {}));
    C.envoyer('pdf', { poste: cfg.poste, http: r.status(), pdf, octets, estPdf: entete === '%PDF' });
    if (entete !== '%PDF') { throw new Error('PDF non servi (' + r.status() + ' -> ' + pdf + ', ' + octets + ' octets)'); }
    return Date.now();
  }, true);
}

async function boucle() {
  while (!arret) {
    if (cfg.role === 'achats') {
      const bl = cfg.bons.shift();
      if (bl) { await entreeBl(bl); }
      await commande();
    } else if (cfg.role === 'stock') {
      await stock();
    } else {
      await gestion();
    }
    C.envoyer('requetes', Object.assign({ poste: cfg.poste }, suivi.vider()));
    await attendre(cfg.pauseMs);
  }
}

process.on('message', (m) => {
  if (m.cmd === 'init') {
    cfg = Object.assign({ compteur: 0 }, m.cfg);
    (async () => {
      const s = await C.connecter(cfg.login, cfg.nav || 'chromium', { width: 1600, height: 900 });
      b = s.b; p = s.p; ctx = s.ctx;
      const suivie = (r) => ['xhr', 'fetch', 'document', 'script'].indexOf(r.resourceType()) >= 0;
      p.on('request', (r) => { if (suivie(r)) { enVol++; derniere = Date.now(); } });
      const finReq = (r) => { if (suivie(r)) { enVol = Math.max(0, enVol - 1); derniere = Date.now(); } };
      p.on('requestfinished', finReq); p.on('requestfailed', finReq);
      p.on('dialog', (d) => d.dismiss().catch(() => {}));
      suivi = C.suivreRequetes(p, cfg.poste);
      C.envoyer('pret', { poste: cfg.poste });
    })().catch((e) => { C.envoyer('panne', { poste: m.cfg.poste, detail: String(e.stack || e).slice(0, 800) }); process.exit(2); });
  }
  if (m.cmd === 'go') { enCours = boucle().catch((e) => C.envoyer('panne', { poste: cfg.poste, detail: String(e.stack || e).slice(0, 800) })); }
  if (m.cmd === 'bon') { cfg.bons.push(m.bl); }
  if (m.cmd === 'fin') {
    arret = true;
    /* le cycle en cours va a son terme (un bon a moitie entre fausserait le bilan), 10 min au plus */
    Promise.race([enCours, new Promise((ok) => setTimeout(ok, 600000))]).then(async () => {
      C.envoyer('requetes', Object.assign({ poste: cfg.poste }, suivi ? suivi.vider() : {}));
      C.envoyer('fini', { poste: cfg.poste });
      await b.close().catch(() => {});
      process.exit(0);
    });
  }
});
