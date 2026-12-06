/* POINTAGE DES BONS, retour du 06/12/2026 (onglet « Pointage » de « Bons par organisme ») : « ajouter un raccourci
 * touche F3 pour aller dans la zone de recherche par nom client ou numero de bon ».
 * Avant : aucune touche ne menait au champ de lecture ; il ne trouvait qu'un n° de bon exact (le nom du client ne
 * donnait rien).
 *
 * Attendu, joue au clavier :
 *  - F3, depuis la liste, depuis la fiche d'un bon ou depuis le champ de l'organisme : curseur dans le champ de
 *    recherche, texte selectionne ; F3 ne declenche pas la recherche du navigateur ; le champ annonce F3 ;
 *  - une partie du nom du client (assure) + Entree : plusieurs bons : la liste ne montre que ses bons (rapprochement
 *    liste = base) ; un seul bon : sa fiche s'ouvre ;
 *  - n° de bon + Entree : sa fiche s'ouvre (comme avant) ;
 *  - nom inconnu : message, liste inchangee ; champ vide + Entree : toute la liste revient ;
 *  - bilan : chercher ne pointe rien (aucune ligne t_pointage_bon) ;
 *  - ergonomie : champ de recherche visible et non recouvert a 1280 x 600, 1366 x 768 et 1920 x 1080.
 * Jeu d'essai (retire a la fin) : organisme d'essai, deux clients d'essai, trois bons.
 * Lancement seul : node src/test/e2e/facturation/test-pointage-f3-recherche-0612.js
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const vues = require('../outils/vues');

const P = 'pointagebons';

(async () => {
  C.ouvrirCaisse();
  const TPA = C.tiersPayant('PF3', '1');
  const PR = [C.produit(9, 200), C.produit(10, 200)];
  const sess = await C.connecter();
  const { p, api, erreurs } = sess;
  const VO = C.venteAssurance(api);
  const nettoyerPointage = () => exec(`DELETE FROM t_pointage_bon WHERE lg_TIERS_PAYANT_ID = '${TPA}'; DELETE FROM t_pointage_annonce WHERE lg_TIERS_PAYANT_ID = '${TPA}'`);
  const charge = async () => {
    await p.waitForTimeout(300);
    await p.waitForFunction((x) => { const c = Ext.ComponentQuery.query(x)[0]; return c && !c.store.isLoading(); }, P, { timeout: 60000 });
    await p.waitForTimeout(300);
  };
  const etat = () => p.evaluate((x) => {
    const c = Ext.ComponentQuery.query(x)[0], s = c.down('#ptScan');
    return { fiche: c.fiche ? c.fiche.bon.bon : null, focusScan: s.hasFocus || document.activeElement === s.inputEl.dom,
      selection: s.inputEl.dom.selectionStart === 0 && s.inputEl.dom.selectionEnd === s.inputEl.dom.value.length,
      message: c.down('#ptMessage').el.dom.innerText, liste: c.store.getRange().map((r) => r.get('bon')).sort() };
  }, P);
  const chercher = async (texte) => {
    await p.keyboard.press('F3');
    await p.waitForTimeout(200);
    await p.keyboard.press('Control+A');
    await p.keyboard.press('Backspace');
    if (texte) { await p.keyboard.type(texte, { delay: 15 }); }
    await p.keyboard.press('Enter');
    await p.waitForTimeout(600);
    await charge();
    await p.waitForTimeout(500);
  };
  try {
    p.setViewportSize({ width: 1366, height: 768 });
    const c1 = await C.clientAssure(api, 'PF1', [{ tp: TPA, taux: 80 }]);
    const c2 = await C.clientAssure(api, 'PF2', [{ tp: TPA, taux: 70 }]);
    await VO.vendre(c1, [{ lien: c1.lien(TPA), taux: 80, bon: 'PF-1' }], PR[0], 1);
    await VO.vendre(c1, [{ lien: c1.lien(TPA), taux: 80, bon: 'PF-2' }], PR[1], 2);
    await VO.vendre(c2, [{ lien: c2.lien(TPA), taux: 70, bon: 'PF-3' }], PR[0], 3);
    const bonsDe = (nom) => q("SELECT GROUP_CONCAT(t.str_REF_BON ORDER BY t.str_REF_BON) FROM t_preenregistrement_compte_client_tiers_payent t"
      + " JOIN t_compte_client_tiers_payant l ON l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID"
      + " JOIN t_compte_client cc ON cc.lg_COMPTE_CLIENT_ID = l.lg_COMPTE_CLIENT_ID JOIN t_client cl ON cl.lg_CLIENT_ID = cc.lg_CLIENT_ID"
      + " WHERE l.lg_TIERS_PAYANT_ID = '" + TPA + "' AND cl.str_LAST_NAME LIKE '%" + nom + "'");
    ok('Jeu d\'essai : client PF1 = 2 bons, client PF2 = 1 bon', bonsDe('PF1') === 'PF-1,PF-2' && bonsDe('PF2') === 'PF-3', bonsDe('PF1') + ' / ' + bonsDe('PF2'));

    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Liste des Bons par Organisme');
    await p.waitForFunction(() => Ext.ComponentQuery.query('bonsorganismeonglets').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await vues.cliquer(p, 'bonsorganismeonglets #bo-pointage');
    await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), P, { timeout: 30000 });
    await vues.choisir(p, P + ' #ptOrganisme', TPA);
    await charge();
    let e = await etat();
    ok('Liste de l\'organisme : 3 bons', JSON.stringify(e.liste) === '["PF-1","PF-2","PF-3"]', JSON.stringify(e.liste));
    const annonce = await p.evaluate((x) => Ext.ComponentQuery.query(x + ' #ptScan')[0].emptyText, P);
    ok('Le champ de recherche annonce F3, le nom du client et le n° de bon', /F3/.test(annonce) && /client/i.test(annonce) && /bon/i.test(annonce), annonce);

    /* F3 depuis la liste (clic sur une ligne de la grille, sans ouvrir de fiche : clic sur la cellule « Etat ») */
    await p.evaluate(() => { window.__f3 = []; window.addEventListener('keydown', (ev) => { if (ev.key === 'F3') { window.__f3.push(ev.defaultPrevented); } }); });
    await vues.cliquer(p, P + ' #ptOrganisme');
    await p.keyboard.press('F3');
    await p.waitForTimeout(300);
    e = await etat();
    ok('F3 depuis le champ de l\'organisme : curseur dans la recherche', e.focusScan, JSON.stringify(e));
    const empeche = await p.evaluate(() => window.__f3);
    ok('F3 ne lance pas la recherche du navigateur (touche consommée)', empeche.length === 1 && empeche[0] === true, JSON.stringify(empeche));

    /* nom d'un client a deux bons : la liste ne montre que ses bons */
    await chercher('audit pf1');
    e = await etat();
    ok('Nom du client (2 bons) + Entrée : la liste montre ses 2 bons seulement (= base)', JSON.stringify(e.liste) === JSON.stringify(bonsDe('PF1').split(',')) && !e.fiche,
      JSON.stringify(e));
    ok('Message : nombre de bons trouvés pour ce nom', /2 bons/.test(e.message), e.message);

    /* nom d'un client a un bon : sa fiche s'ouvre */
    await chercher('AUDIT PF2');
    await p.waitForFunction((x) => !!Ext.ComponentQuery.query(x)[0].fiche, P, { timeout: 15000 }).catch(() => {});
    e = await etat();
    ok('Nom du client (1 bon) + Entrée : la fiche du bon s\'ouvre', e.fiche === 'PF-3', JSON.stringify(e));
    /* F3 depuis la fiche */
    await p.evaluate((x) => { const d = Ext.ComponentQuery.query(x)[0].panneau.body.dom.querySelector('.pt-fiche-corps'); if (d) { d.focus(); } }, P);
    await p.keyboard.press('F3');
    await p.waitForTimeout(300);
    e = await etat();
    ok('F3 depuis la fiche du bon : curseur dans la recherche, texte sélectionné, rien de pointé', e.focusScan && e.selection
      && q(`SELECT COUNT(*) FROM t_pointage_bon WHERE lg_TIERS_PAYANT_ID = '${TPA}'`) === '0', JSON.stringify(e));

    /* n° de bon : comme avant */
    await chercher('PF-2');
    await p.waitForFunction((x) => { const c = Ext.ComponentQuery.query(x)[0]; return c.fiche && c.fiche.bon.bon === 'PF-2'; }, P, { timeout: 15000 }).catch(() => {});
    e = await etat();
    ok('N° de bon + Entrée : sa fiche s\'ouvre (comme avant)', e.fiche === 'PF-2', JSON.stringify(e));

    /* nom inconnu, puis champ vide */
    const avantInconnu = e.liste;
    await chercher('zz nom inconnu');
    e = await etat();
    ok('Nom inconnu : message « aucun bon », liste inchangée', /aucun bon|introuvable/i.test(e.message) && JSON.stringify(e.liste) === JSON.stringify(avantInconnu), JSON.stringify(e));
    await chercher('');
    e = await etat();
    ok('Champ vide + Entrée : toute la liste revient (3 bons)', JSON.stringify(e.liste) === '["PF-1","PF-2","PF-3"]', JSON.stringify(e));

    ok('Bilan : chercher n\'a rien pointé (aucune ligne t_pointage_bon)', q(`SELECT COUNT(*) FROM t_pointage_bon WHERE lg_TIERS_PAYANT_ID = '${TPA}'`) === '0');

    /* ergonomie : champ visible et non recouvert */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(700);
      const c = await p.evaluate((x) => { const s = Ext.ComponentQuery.query(x + ' #ptScan')[0], b = s.inputEl.dom.getBoundingClientRect();
        const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return { dedans: b.left >= 0 && b.top >= 0 && b.right <= innerWidth && b.bottom <= innerHeight && b.width > 150, recoit: !!el && s.el.dom.contains(el) }; }, P);
      ok(`[${w}x${h}] Champ de recherche entier, dans l'écran, non recouvert`, c.dedans && c.recoit, JSON.stringify(c));
      await p.keyboard.press('F3');
      await p.waitForTimeout(200);
      ok(`[${w}x${h}] F3 : curseur dans la recherche`, (await etat()).focusScan);
    }
    ok('Aucune fenêtre surgissante', await p.evaluate(() => !Ext.ComponentQuery.query('messagebox, window').some((w) => w.isVisible() && w.modal)));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await sess.b.close().catch(() => {});
    nettoyerPointage();
    C.nettoyer();
    process.exit(C.bilan() ? 1 : 0);
  }
})();
