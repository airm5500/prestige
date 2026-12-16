/* DEFAUT DU 15/12 : TITRE DU BANDEAU A L'OUVERTURE DE « TACHES EN ATTENTE ».
 *
 * Constat de l'utilisateur : le bandeau du haut (titre du panneau central) affiche « Gestion des réserves » quand on
 * ouvre « Tâches en attente ». Cause : l'icone de l'en-tete ouvre l'ecran par App.onRedirectTo, qui ne pose pas le
 * titre du panneau central (onLoadNewComponent le pose) : le bandeau garde celui de l'ecran precedent.
 *
 * Par les vrais clics, compte de test (admin) :
 *  1. menu GESTION DES COMMANDES > Gestion des reserves (ou son entree), puis clic sur l'icone « Tâches en attente » de
 *     l'en-tete : bandeau = « Tâches en attente », titre de l'onglet du navigateur aussi ;
 *  2. depuis « Tâches en attente » ouvert par le menu, un autre ecran ouvert par le meme chemin (retours fournisseurs
 *     par la pastille du menu, via onRedirectTo) : bandeau = libelle du menu de cet ecran ;
 *  3. l'icone « Messages » de l'en-tete (nouvelle) : bandeau = « Messages » (ou « Tâches en attente » pour qui a le
 *     droit des taches), jamais le titre de l'ecran precedent ;
 *  4. non-regression : un ecran ouvert par le menu garde son libelle de menu ; aucune erreur JS, aucune fenetre.
 *
 * Lancement : node src/test/e2e/messages/test-titre-bandeau-1512.js
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const { ok } = A;

const bandeau = (p) => p.evaluate(() => {
  const c = testextjs.app.getController('App').getContentPanel();
  const h = c.header && c.header.rendered ? c.header.getEl().dom.innerText.replace(/\s+/g, ' ').trim() : '';
  return { titre: String(c.title || '').replace(/&nbsp;/g, ' ').trim(), affiche: h, onglet: document.title.split(' - ').slice(1).join(' - ').trim(),
    xtype: (c.items.getAt(0) || {}).xtype || '' };
});
const libelleMenu = (p, xtype) => p.evaluate((x) => { let t = ''; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => {
  if (n.get('id') === x) { t = n.get('text'); return false; } }); return String(t).replace(/<[^>]*>/g, '').trim(); }, xtype);
const attendreEcran = (p, xtype) => p.waitForFunction((x) => { const e = Ext.ComponentQuery.query(x)[0]; return e && e.isVisible(true); }, xtype, { timeout: 30000 });

(async () => {
  let sess;
  try {
    sess = await A.connecter();
    const { p, erreurs } = sess;
    const dialogues = [];
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0]; return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
    await p.waitForTimeout(2500);

    /* 1. Gestion des reserves par le menu, puis l'icone des taches */
    const libReserve = await libelleMenu(p, 'reservemanager');
    ok('Précondition : « Gestion des réserves » est dans le menu du compte de test', !!libReserve, libReserve);
    await vues.ouvrirEcran(p, 'GESTION DE STOCK', libReserve, 'reservemanager').catch(async () => {
      await p.evaluate((t) => testextjs.app.getController('App').onLoadNewComponent('reservemanager', t, ''), libReserve);
    });
    await attendreEcran(p, 'reservemanager');
    await p.waitForTimeout(1500);
    let b = await bandeau(p);
    ok('1. Réserve ouverte par le menu : bandeau = son libellé de menu', b.titre === libReserve, JSON.stringify(b));
    const icone = p.locator('#tache-btn .hdr-taches');
    await p.waitForFunction(() => { const e = document.getElementById('tache-btn'); return e && e.offsetParent !== null; }, null, { timeout: 30000 }).catch(() => {});
    ok('Précondition : icône « Tâches en attente » visible dans l\'en-tête', await icone.isVisible().catch(() => false));
    await icone.click();
    await attendreEcran(p, 'tachesinternes');
    await p.waitForTimeout(1200);
    b = await bandeau(p);
    ok('1. Clic sur l\'icône des tâches après la réserve : bandeau = « Tâches en attente »', b.titre === 'Tâches en attente' && b.xtype === 'tachesinternes', JSON.stringify(b));
    ok('1. Bandeau affiché à l\'écran = « Tâches en attente » (jamais « Gestion des réserves »)', /Tâches en attente/.test(b.affiche) && !/r[ée]serves/i.test(b.affiche), b.affiche);
    ok('1. Titre de l\'onglet du navigateur = « Tâches en attente »', b.onglet === 'Tâches en attente', b.onglet);

    /* 2. autre ecran ouvert par onRedirectTo : retours fournisseurs (pastille du menu) */
    const libRetours = await libelleMenu(p, 'retourfrsmanager');
    if (libRetours) {
      await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('retourfrsmanager', {}));
      await p.waitForTimeout(2500);
      b = await bandeau(p);
      ok('2. Retours fournisseurs ouverts par leur pastille (même chemin) : bandeau = « ' + libRetours + ' »', b.titre === libRetours, JSON.stringify(b));
    } else {
      ok('2. Retours fournisseurs absents du menu du compte : contrôle sans objet', true, 'absent');
    }

    /* 3. icone des messages (nouvelle) */
    const msg = p.locator('#msg-btn .hdr-messages');
    const msgVisible = await msg.isVisible().catch(() => false);
    ok('3. Icône « Messages » visible dans l\'en-tête', msgVisible);
    if (msgVisible) {
      await vues.ouvrirEcran(p, 'GESTION DE STOCK', libReserve, 'reservemanager').catch(async () => {
        await p.evaluate((t) => testextjs.app.getController('App').onLoadNewComponent('reservemanager', t, ''), libReserve);
      });
      await attendreEcran(p, 'reservemanager');
      await p.waitForTimeout(1200);
      await msg.click();
      await attendreEcran(p, 'tachesinternes');
      await p.waitForTimeout(1200);
      b = await bandeau(p);
      ok('3. Clic sur l\'icône des messages : bandeau = « Tâches en attente » (compte qui a les tâches), onglet Messages actif',
        b.titre === 'Tâches en attente' && await p.evaluate(() => Ext.ComponentQuery.query('tachesinternes')[0].getActiveTab().getItemId() === 'ongletMessages'), JSON.stringify(b));
    }

    /* 4. non-regression : ecran ouvert par le menu */
    await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Tâches en attente');
    await attendreEcran(p, 'tachesinternes');
    await p.waitForTimeout(1000);
    b = await bandeau(p);
    const libTaches = await libelleMenu(p, 'tachesinternes');
    ok('4. Tâches en attente par le menu : bandeau = libellé du menu', b.titre === libTaches && b.titre === 'Tâches en attente', JSON.stringify(b) + ' / ' + libTaches);
    /* 5. en-tete aux trois tailles : les icones (messages, taches, cloche, panier, deconnexion) entieres, sans chevauchement */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(900);
      const ic = await p.evaluate(() => ['vr-panier-btn', 'msg-btn', 'tache-btn', 'notif-bell', 'hdr-logout-btn'].map((id) => document.getElementById(id))
        .filter((e) => e && e.offsetParent !== null).map((e) => { const r = e.getBoundingClientRect(); const c = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { id: e.id, g: Math.round(r.left), d: Math.round(r.right), dedans: r.left >= 0 && r.right <= innerWidth && r.top >= 0, atteint: !!c && e.contains(c) }; }));
      const chevauche = ic.some((x, i) => ic.some((y, j) => i !== j && x.g < y.d - 1 && y.g < x.d - 1));
      ok('5. [' + w + 'x' + h + '] En-tête : icônes entières, atteignables, sans chevauchement (dont l\'enveloppe)', ic.length >= 4 && ic.some((x) => x.id === 'msg-btn')
        && ic.every((x) => x.dedans && x.atteint) && !chevauche, JSON.stringify(ic));
    }
    ok('4. Aucune erreur JS, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, JSON.stringify(erreurs.concat(dialogues)).slice(0, 300));
  } catch (e) {
    ok('Parcours sans exception', false, String(e && e.stack || e).slice(0, 400));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    /* code de sortie : 1 s'il reste un echec (lanceurs et validateur) */
    process.exit(A.bilan() ? 1 : 0);
  }
})();
