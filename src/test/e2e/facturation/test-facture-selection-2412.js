/* AUDIT DU 24/12 : « CREER UNE FACTURE » NE FACTURE QUE CE QUI EST COCHE ET AFFICHE.
 *
 *  1. selection massive : « Tous », deux organismes decoches, « Tous » decoche, un seul coche : lui seul, une fois ;
 *  2. « Tous » moins deux organismes : tous les autres, une fois chacun ;
 *  3. un organisme coche, « Tous » coche puis decoche, un autre coche : seulement le dernier ;
 *  4. periode, type ou mode change sans relancer la liste : c'est la liste affichee qui est facturee ;
 *  5. bons a 00:00:00 et a 23:59:30 : nombre et montant affiches = factures ;
 *  6. par selection de bons, recherche puis « Tous » : seulement les bons affiches ; idem moins un bon ;
 *  7. par groupe, recherche puis « Tous » : seulement les organismes affiches ;
 *  8. bons et groupes, case cochee puis decochee avant « Tous » : ce qui est coche a l'ecran est facture ;
 * 10. par bons, organisme ou periode change : les bons coches avant, devenus invisibles, ne sont plus factures ; les cases
 *     de plusieurs recherches du meme organisme restent ;
 * 11. date de fin effacee : la generation va jusqu'a aujourd'hui, comme la liste ;
 * 12. reponse des bons recue apres un retour en selection massive : les cases et l'envoi restent d'accord ;
 * 13. fenetre fermee avant la reponse des bons : aucune erreur ;
 *  9. mode choisi de nouveau : plus rien de coche, rien n'est facture ; sans recherche, « Tous » facture tout, comme avant.
 * Rapprochement : cases et lignes affichees = factures = base. Bilan : factures, details, groupes, statuts des bons,
 * encours et compteur identiques a la fin. Aucun nom affiche dans la sortie.
 */
const { ok, q, lignes, exec, sql, memes, jouer, section, finir, vues, prete, FILTRE, JOINT, RECENT, empreinte, joursEssai, nouvelles, bonsDe, nettoyer, ecran } = require('./creer-facture-2412-commun');
const T = '#gridpanelID', GR = '#INGridGROUPE', B = '#notINGridSELECT';
const somme = (l, i) => l.reduce((s, x) => s + Number(x[i]), 0);
/* organismes, sur un jour de peu de bons */
const JOUR = q(`SELECT DATE(p.dt_UPDATED) j FROM ${JOINT} WHERE ${FILTRE} AND ${RECENT} GROUP BY j HAVING COUNT(DISTINCT tp.lg_TIERS_PAYANT_ID) BETWEEN 5 AND 12 ORDER BY COUNT(*), j DESC LIMIT 1`);
const orgsLus = () => lignes(`SELECT tp.lg_TIERS_PAYANT_ID, COUNT(*), SUM(cp.int_PRICE) FROM ${JOINT} WHERE ${FILTRE} AND DATE(p.dt_UPDATED) = '${JOUR}' GROUP BY 1`);
const orgs = orgsLus();
const VEILLE = q(`SELECT DATE('${JOUR}') - INTERVAL 1 DAY`);
/* un organisme et un jour d'au moins trois bons ; un bon dont la reference n'en commence aucune autre */
const [JB, TPB] = lignes(`SELECT DATE(p.dt_UPDATED) j, tp.lg_TIERS_PAYANT_ID t FROM ${JOINT} WHERE ${FILTRE} AND ${RECENT} AND cp.str_REF_BON <> '' AND tp.str_FULLNAME = TRIM(tp.str_FULLNAME) GROUP BY j, t HAVING COUNT(*) BETWEEN 4 AND 10 AND COUNT(DISTINCT cp.str_REF_BON) >= 3 ORDER BY COUNT(*), j DESC, t LIMIT 1`)[0] || [];
const bons = lignes(`SELECT cp.lg_PREENREGISTREMENT_COMPTE_CLIENT_PAYENT_ID, cp.str_REF_BON, cp.int_PRICE FROM ${JOINT} WHERE ${FILTRE} AND DATE(p.dt_UPDATED) = '${JB}' AND tp.lg_TIERS_PAYANT_ID = '${TPB}'`);
/* debut de reference partage par une partie seulement des bons : au moins un, pas tous */
const commencent = (d) => bons.filter((b) => b[1].toLowerCase().startsWith(d.toLowerCase()));
const REFB = bons.map((b) => b[1]).find((r) => r && r === r.trim() && commencent(r).length < bons.length);
/* un groupe et un jour d'au moins trois organismes */
const [JG, GRP] = lignes(`SELECT DATE(p.dt_UPDATED) j, tp.lg_GROUPE_ID g FROM ${JOINT} WHERE ${FILTRE} AND ${RECENT} AND tp.lg_GROUPE_ID IS NOT NULL AND tp.str_STATUT = 'enable' GROUP BY j, g HAVING COUNT(DISTINCT tp.lg_TIERS_PAYANT_ID) >= 3 ORDER BY COUNT(*), j DESC, g LIMIT ${Number(process.env.RANG_GROUPE || 0)}, 1`)[0] || [];
const membres = lignes(`SELECT tp.lg_TIERS_PAYANT_ID, tp.str_FULLNAME, COUNT(*), SUM(cp.int_PRICE) FROM ${JOINT} WHERE ${FILTRE} AND DATE(p.dt_UPDATED) = '${JG}' AND tp.lg_GROUPE_ID = '${GRP}' GROUP BY 1, 2`);
const cibleG = membres.find((o) => o[1] === o[1].trim() && membres.filter((x) => x[1].toLowerCase().startsWith(o[1].toLowerCase())).length === 1);
const nomGroupe = q(`SELECT str_LIBELLE FROM t_groupe_tierspayant WHERE lg_GROUPE_ID = '${GRP}'`);
const nomTpb = q(`SELECT str_FULLNAME FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID = '${TPB}'`);
const autreTp = lignes(`SELECT tp.lg_TIERS_PAYANT_ID, tp.str_FULLNAME FROM ${JOINT} WHERE ${FILTRE} AND DATE(p.dt_UPDATED) = '${JB}' AND tp.lg_TIERS_PAYANT_ID <> '${TPB}' AND tp.str_FULLNAME = TRIM(tp.str_FULLNAME) ORDER BY 1 LIMIT 1`)[0];
const autreJour = q(`SELECT DATE(p.dt_UPDATED) j FROM ${JOINT} WHERE ${FILTRE} AND ${RECENT} AND tp.lg_TIERS_PAYANT_ID = '${TPB}' AND DATE(p.dt_UPDATED) < '${JB}' ORDER BY j DESC LIMIT 1`);
/* deux ventes d'une seule part, de deux organismes, deplacees aux deux bords du jour puis remises */
const bords = lignes(`SELECT MIN(p.lg_PREENREGISTREMENT_ID), tp.lg_TIERS_PAYANT_ID FROM ${JOINT} WHERE ${FILTRE} AND DATE(p.dt_UPDATED) = '${JOUR}' GROUP BY 2`).slice(0, 2);
const dates = bords.map((b) => [b[0], q(`SELECT dt_UPDATED FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${b[0]}'`)]);
const remettreDates = () => dates.forEach((d) => exec(`UPDATE t_preenregistrement SET dt_UPDATED = '${d[1]}' WHERE lg_PREENREGISTREMENT_ID = '${d[0]}'`));

joursEssai.push(JOUR, JB, JG, autreJour);

(async () => {
  const avant = empreinte();
  /* parties du bilan qui different : nombres seulement */
  const ecart = () => { const a = avant.split('/'), b = empreinte().split('/'); return a.map((x, i) => (x === b[i] ? '' : ['factures', 'détails', 'groupes', 'bons', 'encours'][i] + ' ' + x + ' → ' + b[i])).filter(Boolean).join(' ; '); };
  await jouer(async (p) => {
    const E = ecran(p);
    ok('Jeu d\'essai : organismes, bons et groupe', orgs.length >= 5 && bons.length >= 4 && !!REFB && membres.length >= 3 && !!cibleG && bords.length === 2, [orgs.length, bons.length, membres.length].join('/'));
    /* factures creees = organismes attendus, une fois chacun, montant et dossiers de la base */
    const verifier = (n, attendus, source) => {
      const f = nouvelles(), s = (source || orgs).filter((o) => attendus.includes(o[0])), k = (source || orgs)[0].length;
      ok(`${n} : seuls les organismes voulus sont facturés`, memes([...new Set(f.map((x) => x[1]))], attendus), new Set(f.map((x) => x[1])).size + ' facturé(s) / ' + attendus.length + ' voulu(s)');
      ok(`${n} : une facture chacun, montant et dossiers = base`, f.length === attendus.length && somme(f, 2) === somme(s, k - 1) && somme(f, 3) === somme(s, k - 2), JSON.stringify([f.length, somme(f, 2), somme(s, k - 1), somme(f, 3), somme(s, k - 2)]));
      const d = bonsDe(f.map((x) => x[0])); ok(`${n} : aucun bon facturé deux fois`, new Set(d).size === d.length, d.length);
    };
    const rendre = async (n) => { await E.retirer(); await E.fermer(); ok(`${n} : factures d'essai retirées, bilan identique`, !ecart(), ecart()); };
    const massive = async () => { await E.ouvrir(); await E.mode('Sélection massive'); await E.periode(JOUR); const l = await E.lister(T); return l.l.map((x) => x[0]); };
    const cas = async (nom, f) => { if (process.env.CAS && !nom.startsWith(process.env.CAS + '.')) { return; } await section(nom, f); if (nouvelles().length) { await E.retirer(); } await E.fermer(); };

    await cas('1. « Tous », deux décochés, « Tous » décoché, un coché', async () => {
      const l = await massive();
      await E.tous('All'); await E.cocher(T, l[0]); await E.cocher(T, l[1]); await E.tous('All');
      ok('1. « Tous » décoché : plus aucune case cochée', (await E.cochees(T)).length === 0);
      await E.cocher(T, l[2]);
      ok('1. Une seule case cochée à l\'écran', memes(await E.cochees(T), [l[2]]));
      await E.generer(); verifier('1', [l[2]]); await rendre('1');
    });
    await cas('2. « Tous » moins deux', async () => {
      const l = await massive();
      await E.tous('All'); await E.cocher(T, l[0]); await E.cocher(T, l[1]);
      const c = await E.cochees(T);
      ok('2. Cases affichées : toutes sauf deux', memes(c, l.slice(2)), c.length);
      await E.generer(); verifier('2', l.slice(2)); await rendre('2');
    });
    await cas('3. Un coché, « Tous » coché puis décoché, un autre coché', async () => {
      const l = await massive();
      await E.cocher(T, l[0]); await E.tous('All'); await E.tous('All'); await E.cocher(T, l[1]);
      ok('3. Une seule case cochée à l\'écran', memes(await E.cochees(T), [l[1]]));
      await E.generer(); verifier('3', [l[1]]); await rendre('3');
    });
    await cas('5. Bons aux bords du jour', async () => {
      exec(`UPDATE t_preenregistrement SET dt_UPDATED = '${JOUR} 00:00:00' WHERE lg_PREENREGISTREMENT_ID = '${bords[0][0]}'`);
      exec(`UPDATE t_preenregistrement SET dt_UPDATED = '${JOUR} 23:59:30' WHERE lg_PREENREGISTREMENT_ID = '${bords[1][0]}'`);
      await E.ouvrir(); await E.mode('Tous les tiers payant'); await E.periode(JOUR); await E.lister(T);
      const l = await p.evaluate(() => Ext.getCmp('gridpanelID').getStore().getRange().map((r) => [r.get('lg_TIERS_PAYANT_ID'), String(r.get('str_ACOUNT_DOSSIER')), String(r.get('dbl_MONTANT'))].join('|')));
      ok('5. Liste = base : nombre et montant de chaque organisme', memes(l, orgsLus().map((x) => [x[0], x[1], String(Number(x[2]))].join('|'))), l.length + ' / ' + orgs.length);
      await E.generer(); verifier('5', orgs.map((x) => x[0]));
      ok('5. Affiché = facturé, organisme par organisme', memes(l, nouvelles().map((x) => [x[1], x[3], String(Number(x[2]))].join('|'))));
      await E.retirer(); remettreDates(); await rendre('5');
    });
    remettreDates();

    /* sélection de bons */
    const choisirTp = async (nomTpb, TPB) => {
      await vues.cliquer(p, '#cmb_fact_TIERS_PAYANT'); await p.keyboard.press('Control+A'); await p.keyboard.type(nomTpb, { delay: 15 });
      const item = p.locator('#' + await p.evaluate(() => Ext.getCmp('cmb_fact_TIERS_PAYANT').getPicker().getId()) + ' .x-boundlist-item'); await p.waitForTimeout(1500);
      const n = await p.evaluate((id) => Ext.getCmp('cmb_fact_TIERS_PAYANT').getStore().findExact('lg_TIERS_PAYANT_ID', id), TPB);
      await item.nth(n).click(); await prete(p, B);
    };
    const parBons = async () => { await E.ouvrir(); await E.periode(JB); await E.mode('Par Sélection de bons'); await choisirTp(nomTpb, TPB); return E.lister(B); };
    const verifierBons = (n, ids) => {
      const f = nouvelles(), d = bonsDe(f.map((x) => x[0]));
      ok(`${n} : bons facturés = bons voulus`, memes(d, ids), d.length + ' / ' + ids.length);
      ok(`${n} : montant facturé = base`, somme(f, 2) === somme(bons.filter((b) => ids.includes(b[0])), 2), somme(f, 2));
    };
    await cas('6. Bons, recherche puis « Tous »', async () => {
      const t = await parBons(); ok('6. Liste des bons = base', memes(t.l.map((x) => x[0]), bons.map((x) => x[0])), t.l.length + ' / ' + bons.length);
      const l = await E.chercher(B, '#rechercherSELECT', REFB), v = commencent(REFB).map((x) => x[0]);
      ok('6. Recherche : une partie des bons', memes(l.l.map((x) => x[0]), v), v.length);
      await E.tous('selectALLSELECT'); await E.generer(); verifierBons('6', v); await rendre('6');
    });
    await cas('6b. Bons, « Tous » moins un, sans recherche', async () => {
      const t = await parBons(); await E.tous('selectALLSELECT'); await E.cocher(B, t.l[0][0]);
      const c = await E.cochees(B); ok('6b. Toutes les cases sauf une', memes(c, t.l.slice(1).map((x) => x[0])), c.length);
      await E.generer(); verifierBons('6b', c); await rendre('6b');
    });
    await cas('8. Bons, coché puis décoché avant « Tous »', async () => {
      const t = await parBons(); await E.cocher(B, t.l[0][0]); await E.cocher(B, t.l[0][0]); await E.tous('selectALLSELECT');
      const c = await E.cochees(B); ok('8. Toutes les cases cochées à l\'écran', c.length === bons.length, c.length);
      await E.generer(); verifierBons('8', c); await rendre('8');
    });

    await cas('11. Bons, date de fin effacée', async () => {
      await parBons(); await E.periode(autreJour); await vues.saisir(p, '#dt_fin', ''); if (await p.evaluate(() => Ext.getCmp('dt_fin').getValue())) { await vues.cliquer(p, '#dt_fin'); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); await p.keyboard.press('Tab'); }
      const l = await E.lister(B); ok('11. La liste va jusqu\'à aujourd\'hui', l.total > bons.length, l.total);
      await E.tous('selectALLSELECT'); await E.generer(); const d = bonsDe(nouvelles().map((x) => x[0]));
      ok('11. Nombre de bons affichés = facturés', d.length === l.total, d.length + ' / ' + l.total); await rendre('11');
    });

    /* groupes */
    const parGroupe = async () => {
      await E.ouvrir(); await E.periode(JG); await E.mode('Par groupes'); await vues.cliquer(p, '#cmb_fact_GROUPECOMPAGNIES'); await p.keyboard.type(nomGroupe, { delay: 15 }); await p.waitForTimeout(1500);
      const n = await p.evaluate((id) => Ext.getCmp('cmb_fact_GROUPECOMPAGNIES').getStore().findBy((r) => String(r.get('lg_GROUPE_ID')) === id), GRP);
      await p.locator('#' + await p.evaluate(() => Ext.getCmp('cmb_fact_GROUPECOMPAGNIES').getPicker().getId()) + ' .x-boundlist-item').nth(n).click(); await prete(p, GR); return E.lister(GR);
    };
    await cas('7. Groupe, recherche puis « Tous »', async () => {
      const t = await parGroupe(); ok('7. Liste du groupe = base', memes(t.l.map((x) => x[0]), membres.map((x) => x[0])), t.l.length + ' / ' + membres.length);
      const l = await E.chercher(GR, '#rechercherINGROUPE', cibleG[1]); ok('7. Recherche : un seul organisme', memes(l.l.map((x) => x[0]), [cibleG[0]]), l.l.length);
      await E.tous('selectGROUPSELECT'); await E.generer(); verifier('7', [cibleG[0]], membres);
      ok('7. Facture rattachée au groupe', lignes(`SELECT lg_GROUPE_ID FROM t_groupe_factures WHERE lg_FACTURES_ID IN ('${nouvelles().map((x) => x[0]).join("','")}')`).map((x) => x[0]).join() === GRP);
      await rendre('7');
    });
    await cas('8b. Groupe, coché puis décoché avant « Tous »', async () => {
      const t = await parGroupe(); await E.cocher(GR, t.l[0][0]); await E.cocher(GR, t.l[0][0]); await E.tous('selectGROUPSELECT');
      ok('8b. Toutes les cases cochées à l\'écran', (await E.cochees(GR)).length === membres.length);
      await E.generer(); verifier('8b', membres.map((x) => x[0]), membres); await rendre('8b');
    });

    /* demandes lues sans etre envoyees */
    let envoye = null;
    await p.route(/facture-tiers-payant\/transaction|facturation-(groupe|bons)/, (r) => { envoye = new URLSearchParams(r.request().postData()); return r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":"0","status":0,"errors":"essai"}' }); });
    const demander = async () => { envoye = null; await E.bouton(); await p.waitForTimeout(1200); return envoye; };
    await cas('4. Période changée sans relancer', async () => {
      await E.ouvrir(); await E.mode('Tous les tiers payant'); await E.periode(JOUR); await E.lister(T);
      await E.periode(VEILLE); const e = await demander();
      ok('4. Organismes : période de la liste affichée', !!e && e.get('dt_debut') === JOUR && e.get('dt_fin') === JOUR, e && e.get('dt_debut') + ' au ' + e.get('dt_fin') + ' pour ' + JOUR);
    });
    await cas('4b. Mode changé sans relancer', async () => {
      const type = lignes(`SELECT tp.lg_TYPE_TIERS_PAYANT_ID FROM t_tiers_payant tp WHERE tp.lg_TIERS_PAYANT_ID = '${orgs[0][0]}'`)[0][0], libelle = q(`SELECT str_LIBELLE_TYPE_TIERS_PAYANT FROM t_type_tiers_payant WHERE lg_TYPE_TIERS_PAYANT_ID = '${type}'`);
      await E.ouvrir(); await E.mode('Type tiers payant'); await E.periode(JOUR); await vues.choisir(p, '#cmb_TYPE_TIERS_PAYANT', libelle); await E.lister(T);
      await E.mode('Tous les tiers payant'); const e = await demander();
      ok('4b. Type de la liste affichée conservé', !!e && e.get('lg_TYPE_TIERS_PAYANT_ID') === type, e && e.get('lg_TYPE_TIERS_PAYANT_ID'));
    });
    await cas('4c. Bons, période changée sans relancer', async () => {
      await parBons(); await E.tous('selectALLSELECT'); await E.periode(VEILLE); const e = await demander();
      ok('4c. Bons : période de la liste affichée', !!e && e.get('dt_start') === JB && e.get('dt_end') === JB, e && e.get('dt_start'));
    });
    await cas('4d. Groupe, période changée sans relancer', async () => {
      await parGroupe(); await E.tous('selectGROUPSELECT'); await E.periode(VEILLE); const e = await demander();
      ok('4d. Groupe : période et groupe de la liste affichée', !!e && e.get('dt_start') === JG && e.get('dt_end') === JG && e.get('lg_GROUPE_ID') === GRP, e && e.get('dt_start'));
    });
    await cas('9. Mode choisi de nouveau', async () => {
      const t = await parBons(); await E.cocher(B, t.l[0][0]); await E.mode('Par Sélection de bons');
      const c = await E.cochees(B), e = await demander();
      ok('9. Bons : jamais plus que les cases cochées à l\'écran', !e || (e.get('MODE_SELECTION') === '2' && memes(JSON.parse(e.get('listProductSelected')), c)), 'cochées ' + c.length + ', envoi ' + (e ? 'mode ' + e.get('MODE_SELECTION') : 'aucun'));
    });
    await cas('9c. Aller-retour de mode, case déjà cochée', async () => {
      const l = await massive(); await E.cocher(T, l[0]); await E.mode('Tous les tiers payant'); await E.mode('Sélection massive'); await E.cocher(T, l[1]);
      const c = await E.cochees(T), e = await demander();
      ok('9c. Massive : cases cochées à l\'écran = organismes envoyés', !!e && memes(JSON.parse(e.get('recordsToSend')), c), 'cochées ' + c.length + ', envoyées ' + (e ? JSON.parse(e.get('recordsToSend')).length : 'aucune'));
    });
    await cas('10. Bons, organisme changé après une case cochée', async () => {
      const t = await parBons(); await E.cocher(B, t.l[0][0]); await choisirTp(autreTp[1], autreTp[0]);
      const l = await E.lister(B); await E.cocher(B, l.l[0][0]); const e = await demander();
      ok('10. Seul le bon coché à l\'écran est envoyé', !!e && memes(JSON.parse(e.get('listProductSelected')), await E.cochees(B)), 'envoyés ' + (e ? JSON.parse(e.get('listProductSelected')).length : 0));
    });
    await cas('10b. Bons, période changée et liste relancée', async () => {
      const t = await parBons(); await E.cocher(B, t.l[0][0]); await E.periode(autreJour); const l = await E.lister(B);
      ok('10b. Rien de coché à l\'écran', l.l.length > 0 && (await E.cochees(B)).length === 0, l.l.length); const e = await demander();
      ok('10b. Le bon de l\'autre période n\'est pas envoyé', !e || e.get('listProductSelected') === '[]', e ? 'demande envoyée' : 'aucune demande');
    });
    await cas('10c. Bons, cases de deux recherches du même organisme', async () => {
      const t = await parBons(), a = commencent(REFB)[0][0], b = t.l.map((x) => x[0]).find((x) => x !== a);
      await E.cocher(B, b); await E.chercher(B, '#rechercherSELECT', REFB); await E.cocher(B, a); await E.chercher(B, '#rechercherSELECT', '');
      ok('10c. Les deux cases restent cochées', memes(await E.cochees(B), [a, b])); const e = await demander();
      ok('10c. Les deux bons sont envoyés', !!e && memes(JSON.parse(e.get('listProductSelected')), [a, b]));
    });
    await cas('12. Réponse des bons reçue après un retour en sélection massive', async () => {
      await massive(); await E.periode(JB); await E.mode('Par Sélection de bons'); await choisirTp(nomTpb, TPB); await E.lister(B); await E.periode(JOUR);
      let lacher; const attente = new Promise((r) => { lacher = r; }), R = /groupe-tierspayant\/tous-bons/;
      await p.route(R, async (r) => { await attente; return r.continue(); });
      await vues.cliquer(p, '#btn_add'); await p.waitForTimeout(400); await E.mode('Sélection massive');
      const l = await p.evaluate(() => Ext.getCmp('gridpanelID').getStore().getRange().map((x) => x.get('lg_TIERS_PAYANT_ID')));
      await E.cocher(T, l[0]); const rep = p.waitForResponse((r) => R.test(r.url())); lacher(); await rep; await p.waitForTimeout(800); await p.unroute(R);
      await E.cocher(T, l[1]); const c = await E.cochees(T), e = await demander();
      ok('12. Cases cochées à l\'écran = organismes envoyés', c.length === 2 && !!e && memes(JSON.parse(e.get('recordsToSend')), c), 'cochées ' + c.length + ', envoyées ' + (e ? JSON.parse(e.get('recordsToSend')).length : 0));
    });
    await cas('13. Fenêtre fermée avant la réponse des bons', async () => {
      await E.ouvrir(); await E.mode('Par Sélection de bons'); const err = []; const noter = (e) => err.push(e.message); p.on('pageerror', noter);
      let lacher; const attente = new Promise((r) => { lacher = r; }), R = /groupe-tierspayant\/tous-bons/;
      await p.route(R, async (r) => { await attente; return r.continue(); });
      await vues.cliquer(p, '#btn_add'); await p.waitForTimeout(400); const rep = p.waitForResponse((r) => R.test(r.url()));
      const id = await p.evaluate(() => Ext.ComponentQuery.query('#fenetreCreerFacture button').filter((x) => x.text === 'Retour' && x.isVisible(true))[0].getId()); await p.click('#' + id);
      await p.waitForTimeout(500); lacher(); await rep; await p.waitForTimeout(800); await p.unroute(R); p.off('pageerror', noter);
      ok('13. Aucune erreur à la réception', err.length === 0, err.join(' | '));
    });
    await cas('9b. Sans recherche, « Tous »', async () => {
      await parBons(); await E.tous('selectALLSELECT'); const e = await demander();
      ok('9b. Bons : tous, sans filtre ni exclusion', !!e && e.get('MODE_SELECTION') === '0' && !(e.get('search_value') || '') && e.get('unselectedrecords') === '[]', e && e.get('MODE_SELECTION'));
    });
  }, () => { remettreDates(); nettoyer(); });
  ok('Bilan : factures, détails, groupes, statuts et encours identiques', !ecart() && !nouvelles().length, ecart());
  finir();
})();
