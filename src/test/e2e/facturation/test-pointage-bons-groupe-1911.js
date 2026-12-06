/* PLAN DU 19/11, POINT 11 : « Liste des Bons par Organisme », onglet « Pointage ».
 * Défaut signalé : « la recherche ne marche plus quand je mets une période, le bouton ne réagit pas ». Cause : sans
 * organisme choisi, « Actualiser » ne fait rien et n'affiche rien (aucun message) ; une date tapée au clavier ne
 * relance pas non plus la liste.
 * Attendu : sans organisme ni groupe, « Actualiser » dit « Choisissez un organisme ou un groupe » et signale le champ ;
 * période inversée : message ; Entrée dans une date relance la liste ; nouveau filtre « Groupe » : les bons de chaque
 * organisme du groupe, l'un après l'autre (un bandeau par organisme), compteurs du groupe = somme des organismes ;
 * un clic sur un bon ouvre sa fiche a droite, le groupe reste (retour du 01/12 ; avant : passage sur son organisme).
 *
 * Jeu d'essai (retiré à la fin) : groupe d'essai avec les organismes PGA (2 bons) et PGC (3 bons), PGB hors groupe
 * (1 bon) ; quantités et produits différents.
 * Contrôles :
 *  - message et champ signalé sans organisme (ancien code : rien) ; période inversée : message ;
 *  - rapprochement liste du groupe / listes par organisme / base, ligne par ligne (organisme, n° de bon, part), dans
 *    l'ordre des organismes ; PGB absent ; bandeaux par organisme ;
 *  - cohérence : compteurs du groupe = somme des compteurs des organismes ;
 *  - délai de la liste du groupe sous le plafond ;
 *  - retour du 01/12 : clic sur un bon de PGC : fiche du bon a droite, le groupe et sa liste restent ; clic sur un bon
 *    de PGA ensuite : sa fiche ; boutons « Corriger » cliquables, souris sur la barre de defilement de la liste ;
 *  - bilan : rien n'est écrit (aucun pointage) ; aucune fenêtre surgissante, aucune erreur JavaScript.
 * Lancement seul : node src/test/e2e/facturation/test-pointage-bons-groupe-1911.js
 */
const C = require('../audits/commun');
const { ok, q, exec, MARQUE } = C;
const vues = require('../outils/vues');

const GROUPE = MARQUE + '-G1911';
const P = 'pointagebons';
const PLAFOND_LISTE_MS = 5000;
const fmt = (d) => String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
const bonsEnBase = (tp) => q("SELECT IFNULL(GROUP_CONCAT(CONCAT(t.str_REF_BON, '=', t.int_PRICE) ORDER BY t.str_REF_BON SEPARATOR ','), '')"
  + " FROM t_preenregistrement_compte_client_tiers_payent t JOIN t_compte_client_tiers_payant l ON l.lg_COMPTE_CLIENT_TIERS_PAYANT_ID = t.lg_COMPTE_CLIENT_TIERS_PAYANT_ID"
  + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = t.lg_PREENREGISTREMENT_ID"
  + " WHERE l.lg_TIERS_PAYANT_ID = '" + tp + "' AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0");

(async () => {
  C.ouvrirCaisse();
  exec("DELETE FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + GROUPE + "'; INSERT INTO t_groupe_tierspayant (str_LIBELLE) VALUES ('" + GROUPE + "')");
  const groupeId = q("SELECT lg_GROUPE_ID FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + GROUPE + "'");
  const TPA = C.tiersPayant('PGA', '1', 'lg_GROUPE_ID = ' + groupeId), TPC = C.tiersPayant('PGC', '1', 'lg_GROUPE_ID = ' + groupeId);
  const TPB = C.tiersPayant('PGB', '1');
  const P1 = C.produit(12, 200), P2 = C.produit(13, 200), P3 = C.produit(14, 200);
  const sess = await C.connecter();
  const { p, api, erreurs } = sess;
  const VO = C.venteAssurance(api);
  const pointages = () => q(`SELECT COUNT(*) FROM t_pointage_bon WHERE lg_TIERS_PAYANT_ID IN ('${TPA}', '${TPB}', '${TPC}')`);
  try {
    const clA = await C.clientAssure(api, 'PGA', [{ tp: TPA, taux: 80 }]);
    const clC = await C.clientAssure(api, 'PGC', [{ tp: TPC, taux: 70 }]);
    const clB = await C.clientAssure(api, 'PGB', [{ tp: TPB, taux: 90 }]);
    await VO.vendre(clA, [{ lien: clA.lien(TPA), taux: 80, bon: 'PGA-1' }], P1, 2);
    await VO.vendre(clA, [{ lien: clA.lien(TPA), taux: 80, bon: 'PGA-2' }], P2, 1);
    await VO.vendre(clC, [{ lien: clC.lien(TPC), taux: 70, bon: 'PGC-1' }], P1, 1);
    await VO.vendre(clC, [{ lien: clC.lien(TPC), taux: 70, bon: 'PGC-2' }], P3, 3);
    await VO.vendre(clC, [{ lien: clC.lien(TPC), taux: 70, bon: 'PGC-3' }], P2, 2);
    await VO.vendre(clB, [{ lien: clB.lien(TPB), taux: 90, bon: 'PGB-1' }], P3, 1);
    const baseA = bonsEnBase(TPA), baseC = bonsEnBase(TPC);
    ok('Jeu d\'essai : PGA 2 bons, PGC 3 bons (groupe), PGB 1 bon (hors groupe)', baseA.split(',').length === 2 && baseC.split(',').length === 3 && bonsEnBase(TPB).split(',').length === 1,
      baseA + ' | ' + baseC);
    const avant = pointages();

    await vues.ouvrirMenu(p, 'GESTION COURANTE', 'Liste des Bons par Organisme');
    await p.mouse.move(1200, 700);
    await p.waitForFunction(() => Ext.ComponentQuery.query('bonsorganismeonglets').some((c) => c.isVisible(true)), null, { timeout: 60000 });
    await vues.cliquer(p, 'bonsorganismeonglets #bo-pointage');
    await p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), P, { timeout: 30000 });
    const charge = async () => {
      await p.waitForTimeout(300);
      await p.waitForFunction((x) => { const c = Ext.ComponentQuery.query(x)[0]; return c && !c.store.isLoading(); }, P, { timeout: 60000 });
      await p.waitForTimeout(300);
    };
    const etat = () => p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0];
      return { message: c.down('#ptMessage').el.dom.innerText, compteurs: c.down('#ptCompteurs').el.dom.innerText,
        invalide: !!c.down('#ptOrganisme').el.down('.x-form-invalid-field, .x-form-trigger-wrap-invalid') || c.down('#ptOrganisme').hasActiveError(),
        lignes: c.store.getCount(), chargements: c.chargements || 0 }; }, P);
    const hier = new Date(Date.now() - 86400000), demain = new Date(Date.now() + 86400000);

    /* 1. periode tapee au clavier, aucun organisme, « Actualiser » */
    await vues.saisir(p, P + ' #ptDebut', fmt(hier));
    await vues.saisir(p, P + ' #ptFin', fmt(demain));
    await vues.cliquer(p, P + ' #ptActualiser');
    await p.waitForTimeout(800);
    let e = await etat();
    ok('Sans organisme, « Actualiser » : message « Choisissez un organisme ou un groupe »', /Choisissez un organisme ou un groupe/.test(e.message + ' ' + e.compteurs), JSON.stringify(e));
    ok('Sans organisme : le champ Organisme est signalé', e.invalide, JSON.stringify(e));

    /* 2. periode inversee. Retour du 22/11 : l'onglet a le selecteur de periode unique, qui remet dans l'ordre une
     * periode tapee a l'envers (comme les autres ecrans du point 7.2) : le message « fin precede » ne peut plus se
     * produire ; on verifie la remise en ordre (champ = Du / Au) et l'absence de message. */
    await vues.saisirPeriode(p, P + ' #ptFin', fmt(demain), fmt(hier));
    await vues.choisir(p, P + ' #ptOrganisme', TPA);
    await p.waitForTimeout(800);
    e = await etat();
    const remise = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0];
      return [c.down('#ptDebut').getSubmitValue(), c.down('#ptFin').getSubmitValue(), c.down('#ptFin').champPeriode.getValue()]; }, P);
    const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    ok('Période tapée à l\'envers : remise dans l\'ordre (Du = hier, Au = demain, champ identique), sans message d\'erreur',
      remise[0] === iso(hier) && remise[1] === iso(demain) && remise[2] === fmt(hier) + ' → ' + fmt(demain) && !/fin précède/.test(e.message + ' ' + e.compteurs), JSON.stringify({ remise, e }));
    await vues.saisir(p, P + ' #ptDebut', fmt(hier));
    await vues.saisir(p, P + ' #ptFin', fmt(demain));
    await p.keyboard.press('Shift+Tab');
    await p.keyboard.press('Enter');
    await charge();
    const lignesA = await p.evaluate((x) => Ext.ComponentQuery.query(x)[0].store.getRange().map((r) => r.get('bon') + '=' + r.get('part')).sort().join(','), P);
    ok('Organisme PGA, Entrée dans la date : la liste se recharge (rapprochement / base)', lignesA === baseA, lignesA + ' / ' + baseA);

    /* 3. filtre par groupe */
    const t0 = Date.now();
    await vues.choisir(p, P + ' #ptGroupeFiltre', GROUPE);
    await charge();
    const dGroupe = Date.now() - t0;
    const g = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0];
      const vis = (id) => { const b = c.down(id); return !!b && !b.isDisabled(); };
      return { organisme: c.down('#ptOrganisme').getValue(), lignes: c.store.getRange().map((r) => [r.get('organisme'), r.get('bon'), r.get('part')]),
        bandeaux: Array.from(c.grille.getEl().dom.querySelectorAll('.x-grid-group-title')).map((d) => d.innerText.trim()),
        compteurs: c.dernierCompteurs, actifs: ['#ptAnnoncesOk', '#ptReleve', '#ptDelaiOk'].filter(vis), sorties: ['#ptExcel', '#ptPdf'].filter(vis) }; }, P);
    ok('Délai : liste du groupe en moins de ' + PLAFOND_LISTE_MS + ' ms', dGroupe < PLAFOND_LISTE_MS, dGroupe + ' ms');
    ok('Groupe choisi : le champ Organisme est vidé', !g.organisme, g.organisme);
    const ordre = g.lignes.map((l) => l[0]);
    ok('Les bons de PGA puis ceux de PGC, l\'un après l\'autre ; PGB absent', ordre.join(',') === [TPA, TPA, TPC, TPC, TPC].join(','), JSON.stringify(g.lignes));
    const parOrg = (tp) => g.lignes.filter((l) => l[0] === tp).map((l) => l[1] + '=' + l[2]).sort().join(',');
    ok('Rapprochement liste du groupe / base, ligne par ligne (organisme, n° de bon, part)', parOrg(TPA) === baseA && parOrg(TPC) === baseC, parOrg(TPA) + ' | ' + parOrg(TPC));
    ok('Un bandeau par organisme, avec son nombre de bons', g.bandeaux.length === 2 && g.bandeaux[0].includes(TPA) && /2 bon/.test(g.bandeaux[0]) && g.bandeaux[1].includes(TPC) && /3 bon/.test(g.bandeaux[1]),
      JSON.stringify(g.bandeaux));
    /* coherence : compteurs du groupe = somme des organismes (meme API que l'ecran) */
    const periode = { dtStart: hier.toISOString().slice(0, 10), dtEnd: demain.toISOString().slice(0, 10), filtre: 'TOUS' };
    const qs = (o) => Object.entries(o).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&');
    const lA = await api('GET', '../api/v1/pointage-bons/liste?' + qs(Object.assign({ tiersPayantId: TPA }, periode)));
    const lC = await api('GET', '../api/v1/pointage-bons/liste?' + qs(Object.assign({ tiersPayantId: TPC }, periode)));
    const somme = ['enBase', 'pointes', 'aPointer', 'conformes', 'anomalies', 'alertes', 'montant'].map((k) => [k, (lA.compteurs || {})[k] + (lC.compteurs || {})[k]]);
    ok('Cohérence : compteurs du groupe = somme des compteurs des organismes', somme.every(([k, v]) => g.compteurs && g.compteurs[k] === v), JSON.stringify(g.compteurs) + ' / ' + JSON.stringify(somme));
    const lG = await api('GET', '../api/v1/pointage-bons/liste?' + qs(Object.assign({ groupeId }, periode)));
    ok('Rapprochement : liste du groupe = listes des organismes mises bout à bout', JSON.stringify((lG.data || []).map((x) => x.id)) === JSON.stringify([...(lA.data || []), ...(lC.data || [])].map((x) => x.id)),
      (lG.data || []).length + ' / ' + ((lA.data || []).length + (lC.data || []).length));
    ok('Groupe : les actions propres à un organisme sont grisées (annonces, relevé, délai)', g.actifs.length === 0, g.actifs.join(', '));
    /* retour du 05/12 : Excel et PDF restent cliquables en groupe et disent au clic qu'il faut un organisme (test-pointage-ergonomie-0512) */
    ok('Groupe : Excel et PDF restent cliquables (retour du 05/12)', g.sorties.length === 2, g.sorties.join(', '));

    /* 4. retour du 01/12 : clic sur un bon de PGC -> sa fiche a droite ; le groupe et sa liste restent (avant : PGC
     * choisi, groupe vide, liste reduite a PGC) */
    const fiche = async (bon) => {
      /* clic sur la cellule du n° de bon : la premiere ligne d'un groupe porte aussi son bandeau (un clic au milieu
       * de l'ensemble replierait le groupe) */
      const ligne = p.locator('.x-grid-cell').filter({ visible: true, hasText: new RegExp('^' + bon + '$') }).first();
      await ligne.click();
      await p.waitForFunction(([x, n]) => { const c = Ext.ComponentQuery.query(x)[0]; return c.fiche && c.fiche.bon && c.fiche.bon.bon === n; }, [P, bon], { timeout: 30000 });
      await charge();
      return p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0];
        return { organisme: c.down('#ptOrganisme').getValue(), groupe: c.down('#ptGroupeFiltre').getValue(), bon: c.fiche.bon.bon, part: c.fiche.bon.part,
          lignes: c.store.getCount(), bandeaux: c.grille.getEl().dom.querySelectorAll('.x-grid-group-title').length,
          titre: c.panneau.title, conforme: !c.down('#ptConforme').isDisabled() }; }, P);
    };
    let f = await fiche('PGC-2');
    ok('Clic sur PGC-2 : fiche du bon ouverte à droite, groupe gardé (liste des 5 bons, 2 bandeaux), organisme non imposé',
      f.bon === 'PGC-2' && String(f.groupe) === String(groupeId) && !f.organisme && f.lignes === 5 && f.bandeaux === 2 && /PGC-2/.test(f.titre) && f.conforme, JSON.stringify(f));
    const partC2 = baseC.split(',').find((x) => x.startsWith('PGC-2=')).split('=')[1];
    ok('Rapprochement : part de la fiche = part de la liste = base (PGC-2)', String(f.part) === partC2 && g.lignes.some((l) => l[1] === 'PGC-2' && String(l[2]) === partC2), f.part + ' / ' + partC2);
    f = await fiche('PGA-1');
    ok('Puis clic sur PGA-1 (autre organisme du groupe) : sa fiche, groupe toujours gardé', f.bon === 'PGA-1' && String(f.groupe) === String(groupeId) && f.lignes === 5, JSON.stringify(f));
    /* boutons « Corriger » entiers et cliquables, souris sur la barre de defilement de la liste (image 41) */
    const boutons = async () => p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0];
      return ['#ptModifClient', '#ptModifVente', '#ptConforme'].map((id) => { const b = c.down(id), r = b.getEl().dom.getBoundingClientRect();
        const el = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { id, dessus: !!el && b.getEl().dom.contains(el), entier: r.width > 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight }; }); }, P);
    const zone = await p.evaluate((x) => { const r = Ext.ComponentQuery.query(x)[0].grille.getEl().dom.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.bottom - 6 }; }, P);
    await p.mouse.move(zone.x, zone.y);
    await p.waitForTimeout(600);
    let bt = await boutons();
    ok('Souris sur la barre de défilement de la liste : boutons « Corriger » et « Conforme » visibles et cliquables', bt.every((x) => x.dessus && x.entier), JSON.stringify(bt));
    await p.mouse.down(); await p.mouse.up();
    await p.waitForTimeout(600);
    bt = await boutons();
    ok('Clic sur la barre de défilement de la liste : boutons toujours visibles et cliquables', bt.every((x) => x.dessus && x.entier), JSON.stringify(bt));
    /* image 41, aux tailles d'ecran des postes : la barre de defilement flottante de la liste ne deborde jamais sur la
     * fiche (boutons « Corriger », « Conforme »), au survol comme au clic, au bas de la liste et a hauteur des boutons */
    for (const [w, h] of [[1366, 768], [1280, 600]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(700);
      const geo = await p.evaluate((x) => { const c = Ext.ComponentQuery.query(x)[0], g = c.grille.getEl().dom.getBoundingClientRect(), f = c.panneau.getEl().dom.getBoundingClientRect();
        const b = c.down('#ptModifClient').getEl().dom.getBoundingClientRect();
        return { bas: { x: g.left + g.width / 2, y: g.bottom - 6 }, hauteurBoutons: { x: g.right - 30, y: Math.min(g.bottom - 4, b.top + b.height / 2) }, fiche: { l: f.left } }; }, P);
      const resultats = [];
      for (const [nom, pt] of [['bas de la liste', geo.bas], ['à hauteur des boutons', geo.hauteurBoutons]]) {
        await p.mouse.move(pt.x, pt.y); await p.waitForTimeout(500);
        const survol = await boutons();
        await p.mouse.down(); await p.mouse.up(); await p.waitForTimeout(500);
        const clic = await boutons();
        const barre = await p.evaluate(() => Array.from(document.querySelectorAll('.pbh-barre')).filter((e) => e.offsetWidth > 0).map((e) => { const r = e.getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom }; }));
        resultats.push({ nom, survol: survol.every((x) => x.dessus && x.entier), clic: clic.every((x) => x.dessus && x.entier), barre: barre.every((r) => r.r <= geo.fiche.l + 1), detail: barre });
      }
      ok(w + ' × ' + h + ' : survol et clic sur le bas de la liste : boutons de la fiche visibles et cliquables, barre flottante jamais sur la fiche',
        resultats.every((r) => r.survol && r.clic && r.barre), JSON.stringify(resultats));
    }
    await p.setViewportSize({ width: 1500, height: 900 });

    ok('Bilan : aucun pointage écrit', pointages() === avant, avant + ' -> ' + pointages());
    ok('Aucune fenêtre surgissante', await p.evaluate(() => !Ext.ComponentQuery.query('messagebox, window').some((w) => w.isVisible() && w.modal)));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    await sess.b.close().catch(() => {});
    exec(`DELETE FROM t_pointage_bon WHERE lg_TIERS_PAYANT_ID IN ('${TPA}', '${TPB}', '${TPC}')`);
    C.nettoyer();
    exec("DELETE FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + GROUPE + "'");
    ok('Nettoyage : groupe d\'essai retiré', q("SELECT COUNT(*) FROM t_groupe_tierspayant WHERE str_LIBELLE = '" + GROUPE + "'") === '0');
    process.exit(C.bilan() ? 1 : 0);
  }
})();
