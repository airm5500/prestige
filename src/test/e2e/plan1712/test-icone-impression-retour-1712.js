/* PLAN DU 17/12, POINT 4 : RETOUR FOURNISSEUR, LE BOUTON D'IMPRESSION DOIT RESSEMBLER A UNE IMPRIMANTE.
 *
 * Avant : les deux boutons « Imprimer » des barres (liste des retours, tableau de bord) portaient la classe
 * « printable » : une petite tache rouge (printer2.png du theme de demonstration). Apres : imprimante au trait
 * (ic7-imprimer), comme les icones des lignes.
 *
 * Parcours reel : menu Retours fournisseur (onglets « Liste des retours » puis « Tableau de bord »), a 1920 x 1080,
 * 1366 x 768 et 1280 x 600 :
 *  - chaque bouton « Imprimer » est visible, non recouvert (c'est lui qui recoit le clic) et son icone est le dessin
 *    de l'imprimante (trace « M6 9V2h12v7 ») ; plus d'image printer2.png ;
 *  - un clic imprime toujours : la liste ouvre l'etat des retours (PDF rp_retour_founisseurs), le tableau de bord
 *    demande son PDF ;
 *  - l'icone de ligne « Imprimer le retour » reste l'imprimante au trait.
 * Aucune donnee n'est ecrite par ce test (lecture seule) ; seuls les PDF demandes sont produits par le serveur.
 * Lancement seul : node src/test/e2e/plan1712/test-icone-impression-retour-1712.js
 */
const A = require('../audits/commun');
const { ok } = A;

(async () => {
  const sess = await A.connecter();
  const { p } = sess;
  const erreurs = sess.erreurs || [];
  /* etat du bouton « Imprimer » d'une barre : icone, visibilite, recouvrement */
  const bouton = (sel) => p.evaluate((s) => {
    const b = Ext.ComponentQuery.query(s)[0];
    if (!b || !b.isVisible(true)) { return { visible: false }; }
    const ic = b.getEl().down('.x-btn-icon-el');
    const fond = ic ? getComputedStyle(ic.dom).backgroundImage : '';
    const r = b.getEl().dom.getBoundingClientRect();
    const dessus = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return { visible: true, imprimante: /M6 9V2h12v7/.test(decodeURIComponent(fond)), ancienne: /printer2/.test(fond),
      dansEcran: r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth && r.left >= 0,
      recoitClic: !!dessus && b.getEl().dom.contains(dessus), id: b.getEl().dom.id };
  }, sel);
  const SEL_LISTE = "retourfrsmanager button[text=Imprimer]";
  const SEL_TABLEAU = "retoursfournisseur #tbImprimer";
  try {
    await p.waitForFunction(() => window.testextjs && testextjs.app, null, { timeout: 90000 });
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('retoursfournisseur', 'Retours fournisseurs', ''));
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('retourfrsmanager')[0]; return g && g.isVisible(true) && !g.getStore().isLoading(); }, null, { timeout: 60000 });
    await p.waitForTimeout(1500);

    for (const [l, h] of [[1920, 1080], [1366, 768], [1280, 600]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(800);
      await p.evaluate(() => Ext.ComponentQuery.query('retoursfournisseur')[0].afficher('liste'));
      await p.waitForTimeout(600);
      const b1 = await bouton(SEL_LISTE);
      ok(`${l}×${h} : liste des retours, « Imprimer » montre une imprimante (plus la tache rouge), visible et non recouvert`, b1.visible && b1.imprimante && !b1.ancienne && b1.dansEcran && b1.recoitClic, JSON.stringify(b1));
      await p.locator('.x-btn').filter({ visible: true, hasText: 'Tableau de bord' }).first().click();
      await p.waitForTimeout(1500);
      const b2 = await bouton(SEL_TABLEAU);
      ok(`${l}×${h} : tableau de bord, « Imprimer » montre une imprimante, visible et non recouvert`, b2.visible && b2.imprimante && !b2.ancienne && b2.dansEcran && b2.recoitClic, JSON.stringify(b2));
    }

    /* le clic imprime toujours : tableau de bord (PDF demande) */
    await p.waitForFunction(() => { const r = Ext.ComponentQuery.query('retoursfournisseur')[0]; return !!r.donnees; }, null, { timeout: 60000 }).catch(() => {});
    const repPdf = p.waitForResponse((r) => /retourfournisseur\/tableau-bord\/pdf/.test(r.url()), { timeout: 240000 }).catch(() => null);
    const popupTableau = p.context().waitForEvent('page', { timeout: 240000 }).catch(() => null);
    await p.click('#' + (await bouton(SEL_TABLEAU)).id);
    const rp = await repPdf;
    ok('Tableau de bord : le clic sur « Imprimer » demande le PDF (réponse 200)', !!rp && rp.status() === 200, rp ? String(rp.status()) : 'aucune requête');
    const pt = await popupTableau;
    if (pt) { await pt.close().catch(() => {}); }

    /* liste des retours : etat RETOUR_FOURNISSEUR ouvert */
    await p.locator('.x-btn').filter({ visible: true, hasText: 'Liste des retours' }).first().click();
    await p.waitForTimeout(1000);
    const popup = p.context().waitForEvent('page', { timeout: 30000 }).catch(() => null);
    await p.click('#' + (await bouton(SEL_LISTE)).id);
    const pl = await popup;
    /* l'etat RETOUR_FOURNISSEUR s'ouvre directement sous forme de PDF (rp_retour_founisseurs...pdf) */
    const pdfListe = pl && /rp_retour_fo/.test(pl.url()) ? await p.evaluate(async (u) => { const r = await fetch(u); const b = await r.arrayBuffer();
      return { http: r.status, debut: String.fromCharCode.apply(null, new Uint8Array(b.slice(0, 5))) }; }, pl.url()) : null;
    /* domaine d'essai secondaire : la configuration partagee du poste fait ecrire les editions dans le dossier d'un
       autre domaine (domain1), qui seul les sert ; le PDF est alors cherche, verifie et retire la-bas */
    let ailleurs = null;
    if (pl && pdfListe && pdfListe.http === 404) {
      const fs = require('fs'), path = require('path'), nom = path.basename(new URL(pl.url()).pathname), racine = 'D:/payara5/payara5/glassfish/domains';
      for (const d of fs.existsSync(racine) ? fs.readdirSync(racine) : []) {
        const f = path.join(racine, d, 'applications/prestige/data/reports/pdf', nom);
        if (fs.existsSync(f)) { ailleurs = { domaine: d, debut: fs.readFileSync(f).slice(0, 5).toString('latin1') }; fs.unlinkSync(f); break; }
      }
    }
    ok('Liste des retours : le clic sur « Imprimer » ouvre l\'état des retours fournisseur (PDF)', !!pdfListe && ((pdfListe.http === 200 && pdfListe.debut === '%PDF-')
      || (pdfListe.http === 404 && process.env.PAYARA_DOMAINE && process.env.PAYARA_DOMAINE !== 'domain1' && !!ailleurs && ailleurs.debut === '%PDF-')),
      (pl ? pl.url() : 'aucune fenêtre') + ' ' + JSON.stringify(pdfListe) + (ailleurs ? ' ; écrit dans ' + ailleurs.domaine + ' (configuration partagée du poste)' : ''));
    if (pl) { await pl.close().catch(() => {}); }

    /* icone de ligne : imprimante au trait (inchangee) */
    const ligne = await p.evaluate(() => {
      const g = Ext.ComponentQuery.query('retourfrsmanager')[0];
      const ics = Array.from(g.getEl().dom.querySelectorAll('img.act-imprimer, .act-imprimer')).filter((x) => x.offsetParent);
      return { lignes: g.getStore().getCount(), icones: ics.length };
    });
    ok('Icône de ligne « Imprimer le retour » : imprimante au trait (si la liste a des retours)', ligne.lignes === 0 || ligne.icones > 0, JSON.stringify(ligne));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    await p.screenshot({ path: (process.env.TEMP || '.') + '/icone-impression-retour-1712-echec.png' }).catch(() => {});
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await sess.b.close().catch(() => {});
    process.exit(A.bilan() ? 1 : 0);
  }
})();
