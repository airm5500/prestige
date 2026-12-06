/* POINTAGE DES BONS, retours du 05/12 (onglet « Pointage » de « Bons par organisme »).
 *
 * Attendu :
 *  - sans organisme : pas de ligne « Choisissez un organisme » ; le champ de l'organisme bat (vp-focus-beat, comme a la
 *    vente) ; il cesse de battre une fois l'organisme choisi ;
 *  - Excel et PDF des anomalies reagissent au clic sans organisme et en groupe : le bouton le dit, le champ bat ;
 *  - colonnes « Facture » et « Controle » masquees ; delais et bons annonces sous le bouton « Delais et bons annonces »
 *    (une ligne de gagnee) ;
 *  - fiche : aucune barre de defilement sous la fiche, chaque bouton entier et cliquable, a 1366x768 et 1280x600 ;
 *  - fleches haut / bas dans la fiche : bon precedent / suivant ;
 *  - apres Conforme, Anomalie (touche 1 a 6, motif) ou Absent : la fiche du bon suivant s'ouvre ; au dernier, retour au
 *    champ de lecture ;
 *  - lecture de code-barres arrivee dans la fiche (rafale de caracteres + Entree) : le bon lu s'ouvre, rien n'est pointe
 *    (avant : le chiffre du n° choisissait un bloc et Entree enregistrait une anomalie).
 * Rapprochement et bilan : pointages en base = ce que montrent la liste et les compteurs ; exactement un pointage par bon
 * pointe, ni plus ni moins (resultat, bloc, motif, montant, utilisateur).
 * Jeu d'essai (retire a la fin) : un groupe d'essai, un organisme PEA dans ce groupe, 5 bons de quantites et produits
 * differents.
 * Lancement seul : node src/test/e2e/facturation/test-pointage-ergonomie-0512.js
 */
const C = require('../audits/commun');
const { ok, q, exec, MARQUE, ADMIN } = C;
const vues = require('../outils/vues');

const GROUPE = MARQUE + '-G0512';
const P = 'pointagebons';
const pointages = (tp) => q("SELECT CONCAT_WS('|', b.str_REF_BON, pb.str_RESULTAT, IFNULL(pb.int_BLOC, ''), IFNULL(pb.str_MOTIF, ''), pb.int_PRICE_POINTE = b.int_PRICE, pb.lg_USER_ID)"
  + " FROM t_pointage_bon pb JOIN t_preenregistrement_compte_client_tiers_payent b ON b.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID = pb.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID"
  + " WHERE pb.lg_TIERS_PAYANT_ID = '" + tp + "' ORDER BY b.str_REF_BON").split(/\r?\n/).filter(Boolean);

(async () => {
  C.ouvrirCaisse();
  exec("DELETE FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + GROUPE + "'; INSERT INTO t_groupe_tierspayant (str_LIBELLE) VALUES ('" + GROUPE + "')");
  const groupeId = q("SELECT lg_GROUPE_ID FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + GROUPE + "'");
  const TPA = C.tiersPayant('PEA', '1', 'lg_GROUPE_ID = ' + groupeId);
  const PR = [C.produit(6, 200), C.produit(7, 200), C.produit(8, 200)];
  const sess = await C.connecter();
  const { p, api, erreurs } = sess;
  const VO = C.venteAssurance(api);
  const nettoyerPointage = () => exec(`DELETE FROM t_pointage_bon WHERE lg_TIERS_PAYANT_ID = '${TPA}'; DELETE FROM t_pointage_annonce WHERE lg_TIERS_PAYANT_ID = '${TPA}'`);
  const etat = (x) => p.evaluate((s) => {
    const c = Ext.ComponentQuery.query(s)[0];
    return { fiche: c.fiche ? c.fiche.bon.bon : null, bloc: c.blocChoisi, focusFiche: !!document.activeElement && document.activeElement.classList.contains('pt-fiche-corps'),
      focusScan: c.down('#ptScan').hasFocus, message: c.down('#ptMessage').el.dom.innerText, chargement: c.store.isLoading(),
      liste: c.store.getRange().map((r) => r.get('bon')) };
  }, x || P);
  const charge = async () => {
    await p.waitForTimeout(300);
    await p.waitForFunction((x) => { const c = Ext.ComponentQuery.query(x)[0]; return c && !c.store.isLoading(); }, P, { timeout: 60000 });
    await p.waitForTimeout(300);
  };
  const ficheOuverte = (bon) => p.waitForFunction((a) => { const x = Ext.ComponentQuery.query(a[0])[0]; return !!x.fiche && x.fiche.bon.bon === a[1] && !x.store.isLoading(); }, [P, bon], { timeout: 30000 })
    .then(() => p.waitForTimeout(250)).then(() => true).catch(() => false);
  const battement = () => p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0].down('#ptOrganisme'), i = c.inputEl.dom;
    return { classe: c.el.hasCls('pt-a-choisir'), animation: getComputedStyle(i).animationName }; }, P);
  try {
    p.setViewportSize({ width: 1366, height: 768 });
    const cl = await C.clientAssure(api, 'PEA', [{ tp: TPA, taux: 80 }]);
    const BONS = ['PE-1', 'PE-2', 'PE-3', 'PE-4', 'PE-5'];
    for (let i = 0; i < BONS.length; i++) {
      await VO.vendre(cl, [{ lien: cl.lien(TPA), taux: 80, bon: BONS[i] }], PR[i % 3], 1 + (i % 3));
    }
    const parts = q("SELECT GROUP_CONCAT(t.int_PRICE ORDER BY t.str_REF_BON) FROM t_preenregistrement_compte_client_tiers_payent t JOIN t_compte_client_tiers_payant l"
      + " ON l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID WHERE l.lg_TIERS_PAYANT_ID = '" + TPA + "'").split(',').map(Number);
    ok('Jeu d\'essai : 5 bons, quantités 1 à 3, parts différentes', parts.length === 5 && new Set(parts).size >= 3, parts.join(', '));

    /* ---- ecran, sans organisme ---- */
    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Liste des Bons par Organisme');
    await p.waitForFunction(() => Ext.ComponentQuery.query('bonsorganismeonglets').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await vues.cliquer(p, 'bonsorganismeonglets #bo-pointage');
    await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), P, { timeout: 30000 });
    await p.waitForTimeout(500);
    const depart = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0];
      return { compteurs: c.down('#ptBarreCompteurs').isVisible(true), texte: c.getDockedItems('toolbar[dock="top"]').filter((t) => t.isVisible(true)).map((t) => t.el.dom.innerText).join(' | ') }; }, P);
    ok('Sans organisme : aucune ligne « Choisissez un organisme » (ligne des compteurs masquée)', !depart.compteurs && !/Choisissez un organisme/.test(depart.texte), JSON.stringify(depart));
    let b = await battement();
    ok('Sans organisme : le champ de l\'organisme bat comme le champ actif de la vente (vp-focus-beat)', b.classe && b.animation === 'vp-focus-beat', JSON.stringify(b));

    /* Excel sans organisme : le bouton reagit */
    let tele = p.waitForEvent('download', { timeout: 3000 }).then(() => true).catch(() => false);
    await vues.cliquer(p, P + ' #ptExcel');
    const texteExcel = await p.evaluate((x) => Ext.ComponentQuery.query(x + ' #ptExcel')[0].getText(), P);
    ok('Excel sans organisme : le bouton dit « Choisissez d\'abord un organisme », rien n\'est téléchargé', /Choisissez d.abord un organisme/.test(texteExcel) && !(await tele), texteExcel);

    /* ---- organisme choisi ---- */
    await vues.choisir(p, P + ' #ptOrganisme', TPA);
    await charge();
    b = await battement();
    ok('Organisme choisi : le champ ne bat plus', !b.classe && b.animation !== 'vp-focus-beat', JSON.stringify(b));
    const vue = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0];
      return { facture: c.grille.down('#ptColFacture').isVisible(), controle: c.grille.down('#ptColControle').isVisible(), compteurs: c.down('#ptBarreCompteurs').isVisible(true),
        regle: c.down('#ptRegle').isVisible(true), barresHaut: c.getDockedItems('toolbar[dock="top"]').filter((t) => t.isVisible(true)).length }; }, P);
    ok('Colonnes « Facture » et « Contrôle » masquées ; délais repliés : 2 lignes en haut (filtres, compteurs)',
      !vue.facture && !vue.controle && vue.compteurs && !vue.regle && vue.barresHaut === 2, JSON.stringify(vue));
    await vues.cliquer(p, P + ' #ptReglages');
    const deplie = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0]; return ['#ptDelai', '#ptDelaiOk', '#ptAnnonces', '#ptAnnoncesOk'].every((i) => c.down(i).isVisible(true)); }, P);
    await vues.cliquer(p, P + ' #ptReglages');
    const replie = await p.evaluate((x) => !Ext.ComponentQuery.query(x)[0].down('#ptRegle').isVisible(true), P);
    ok('« Délais et bons annoncés » : un clic déplie délais et bons annoncés, un second les replie', deplie && replie, JSON.stringify({ deplie, replie }));

    /* ---- fiche, disposition a deux tailles d'ecran ---- */
    await vues.cliquer(p, P + ' #ptFiltre button[valeur=TOUS]');
    await charge();
    let e = await etat();
    ok('Liste : les 5 bons', JSON.stringify([...e.liste].sort()) === JSON.stringify(BONS), e.liste.join());
    const premier = e.liste[0];
    const ligne = async (i) => p.evaluate((a) => { const c = Ext.ComponentQuery.query(a[0])[0]; return '#' + c.grille.getView().getNode(a[1]).id + ' td:first-child'; }, [P, i]);
    await p.click(await ligne(0));
    ok('Clic sur le 1er bon : sa fiche s\'ouvre, le focus est dans la fiche', await ficheOuverte(premier) && (await etat()).focusFiche, JSON.stringify(await etat()));
    for (const [l, h] of [[1366, 768], [1280, 600]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(800);
      const d = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0], pan = c.panneau.getEl().dom.getBoundingClientRect();
        const barres = ['#ptActions', '#ptAnomalies', '#ptCorriger'].map((i) => { const t = c.down(i), cadre = t.layout.innerCt.dom.parentNode;
          return { i, defile: getComputedStyle(cadre).overflowX, deborde: cadre.scrollWidth - cadre.clientWidth }; });
        const boutons = ['#ptConforme', '#ptAbsent', '#ptMotif', '#ptAnomalie', '#ptModifClient', '#ptModifVente'].map((i) => { const k = c.down(i), r = k.getEl().dom.getBoundingClientRect();
          const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { i, dedans: r.left >= pan.left - 1 && r.right <= pan.right + 1 && r.right <= window.innerWidth, touche: !!el && k.getEl().dom.contains(el) }; });
        return { barres, boutons };
      }, P);
      ok(l + '×' + h + ' : aucune barre de défilement sous la fiche, chaque bouton entier, dans le cadre et cliquable',
        d.barres.every((x) => x.defile !== 'auto' && x.defile !== 'scroll' && x.deborde <= 1) && d.boutons.every((x) => x.dedans && x.touche), JSON.stringify(d));
    }
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.waitForTimeout(500);

    /* ---- fleches ---- */
    await p.click(await ligne(0));
    await ficheOuverte(e.liste[0]);
    await p.keyboard.press('ArrowDown');
    const bas = await ficheOuverte(e.liste[1]);
    await p.keyboard.press('ArrowDown');
    const bas2 = await ficheOuverte(e.liste[2]);
    await p.keyboard.press('ArrowUp');
    const haut = await ficheOuverte(e.liste[1]);
    ok('Flèche bas / haut dans la fiche : bon suivant puis précédent de la liste', bas && bas2 && haut, JSON.stringify(await etat()));
    await p.keyboard.press('ArrowUp');
    await ficheOuverte(e.liste[0]);
    await p.keyboard.press('ArrowUp');
    await p.waitForTimeout(400);
    e = await etat();
    ok('Flèche haut sur le 1er bon : il reste ouvert, message « Premier bon de la liste »', e.fiche === premier && /Premier bon de la liste/.test(e.message), JSON.stringify(e));
    ok('Flèches : rien n\'est pointé', pointages(TPA).length === 0, pointages(TPA).join());

    /* ---- lecture de code-barres arrivee dans la fiche ---- */
    const cible = e.liste[3];
    await p.keyboard.type(cible, { delay: 5 });
    await p.keyboard.press('Enter');
    const lu = await ficheOuverte(cible);
    await p.waitForTimeout(600);
    e = await etat();
    ok('Lecture « ' + cible + ' » arrivée dans la fiche : le bon lu s\'ouvre, aucun bloc choisi, rien n\'est pointé',
      lu && e.fiche === cible && !e.bloc && pointages(TPA).length === 0, JSON.stringify(e) + ' ; pointages ' + pointages(TPA).join());

    /* ---- pointage : le bon suivant s'ouvre ---- */
    await vues.cliquer(p, P + ' #ptFiltre button[valeur=A_POINTER]');
    await charge();
    e = await etat();
    const ordre = e.liste.slice();
    await p.click(await ligne(0));
    await ficheOuverte(ordre[0]);
    await p.keyboard.press('Enter');
    const s1 = await ficheOuverte(ordre[1]);
    e = await etat();
    ok('Entrée (conforme) sur ' + ordre[0] + ' : la fiche du suivant (' + ordre[1] + ') s\'ouvre, focus dans la fiche', s1 && e.focusFiche && /conforme ✓ — bon suivant ouvert/.test(e.message), JSON.stringify(e));
    await p.keyboard.press('a');
    const s2 = await ficheOuverte(ordre[2]);
    ok('A (absent) sur ' + ordre[1] + ' : la fiche de ' + ordre[2] + ' s\'ouvre', s2, JSON.stringify(await etat()));
    await p.keyboard.press('3');
    await p.waitForTimeout(300);
    await p.keyboard.type('Taux faux sur le papier', { delay: 10 });
    await p.keyboard.press('Enter');
    const s3 = await ficheOuverte(ordre[3]);
    ok('3 + motif + Entrée (anomalie) sur ' + ordre[2] + ' : la fiche de ' + ordre[3] + ' s\'ouvre', s3, JSON.stringify(await etat()));
    /* bouton « Conforme » a la souris */
    await vues.cliquer(p, P + ' #ptConforme');
    const s4 = await ficheOuverte(ordre[4]);
    ok('Bouton « Conforme » sur ' + ordre[3] + ' : la fiche de ' + ordre[4] + ' s\'ouvre', s4, JSON.stringify(await etat()));
    await p.keyboard.press('Enter');
    await p.waitForFunction((x) => { const c = Ext.ComponentQuery.query(x)[0]; return !c.fiche && !c.store.isLoading() && c.down('#ptScan').hasFocus; }, P, { timeout: 30000 }).catch(() => {});
    e = await etat();
    const panneau = await p.evaluate((x) => Ext.ComponentQuery.query(x)[0].panneau.body.dom.innerText, P);
    ok('Dernier bon pointé : plus de fiche, curseur sur le n° de bon, « Plus de bon à la suite »', !e.fiche && e.focusScan && /Plus de bon à la suite/.test(panneau) && e.liste.length === 0,
      JSON.stringify(e) + ' | ' + panneau);

    /* ---- bilan et rapprochement ---- */
    const attendu = [ordre[0] + '|CONFORME|||1|' + ADMIN, ordre[1] + '|ABSENT|||1|' + ADMIN, ordre[2] + '|ANOMALIE|3|Taux faux sur le papier|1|' + ADMIN,
      ordre[3] + '|CONFORME|||1|' + ADMIN, ordre[4] + '|CONFORME|||1|' + ADMIN].sort();
    const pts = pointages(TPA);
    ok('Bilan : exactement 5 pointages en base, un par bon (résultat, bloc, motif, montant, utilisateur)', JSON.stringify(pts) === JSON.stringify(attendu), JSON.stringify(pts) + ' / ' + JSON.stringify(attendu));
    await vues.cliquer(p, P + ' #ptFiltre button[valeur=TOUS]');
    await charge();
    const ecran = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0]; return { lignes: c.store.getRange().map((r) => r.get('bon') + '|' + r.get('etat') + '|' + (r.get('blocAnomalie') || '')).sort(), c: c.dernierCompteurs }; }, P);
    const base = pts.map((l) => l.split('|')).map((x) => x[0] + '|' + x[1] + '|' + x[2]).sort();
    ok('Rapprochement liste / base, ligne par ligne (n° de bon, pointage, bloc)', JSON.stringify(ecran.lignes) === JSON.stringify(base), JSON.stringify(ecran.lignes) + ' / ' + JSON.stringify(base));
    ok('Compteurs = base : 5 pointés, 3 conformes, 2 anomalies (dont absent), 0 à pointer, montant = somme des parts',
      ecran.c.pointes === 5 && ecran.c.conformes === 3 && ecran.c.anomalies === 2 && ecran.c.aPointer === 0 && ecran.c.montant === parts.reduce((a, x) => a + x, 0), JSON.stringify(ecran.c));

    /* ---- groupe : Excel et PDF reagissent ---- */
    await vues.choisir(p, P + ' #ptGroupeFiltre', GROUPE);
    await charge();
    const actifs = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0]; return ['#ptExcel', '#ptPdf'].map((i) => !c.down(i).isDisabled()); }, P);
    tele = p.waitForEvent('download', { timeout: 3000 }).then(() => true).catch(() => false);
    await vues.cliquer(p, P + ' #ptPdf');
    const textePdf = await p.evaluate((x) => Ext.ComponentQuery.query(x + ' #ptPdf')[0].getText(), P);
    b = await battement();
    ok('En groupe : Excel et PDF cliquables ; le PDF dit « par organisme, choisissez-en un », le champ de l\'organisme bat',
      actifs.every(Boolean) && /par organisme, choisissez-en un/.test(textePdf) && b.classe && !(await tele), JSON.stringify({ actifs, textePdf, b }));
    ok('Aucune fenêtre surgissante', await p.evaluate(() => !Ext.ComponentQuery.query('messagebox, window').some((w) => w.isVisible() && w.modal)));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await sess.b.close().catch(() => {});
    nettoyerPointage();
    C.nettoyer();
    exec("DELETE FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + GROUPE + "'");
    ok('Nettoyage : pointages et groupe d\'essai retirés', q(`SELECT COUNT(*) FROM t_pointage_bon WHERE lg_TIERS_PAYANT_ID = '${TPA}'`) === '0'
      && q("SELECT COUNT(*) FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + GROUPE + "'") === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
