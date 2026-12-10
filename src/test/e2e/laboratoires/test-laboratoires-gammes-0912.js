/* ECRANS « LABORATOIRE PRODUITS » ET « GAMME PRODUITS » (GESTION DU STOCK) : CREATION, RECHERCHE, MODIFICATION,
 * SUPPRESSION. Defauts du 09/12 (domain9, base de code d791dc7ab) :
 *  1. la creation repondait « succes » sans rien enregistrer quand l'identifiant n'etait pas envoye vide ;
 *  2. toute recherche avec un texte echouait (requete mal formee) : liste vide, total 0.
 *
 * Par le vrai chemin de l'ecran : connexion, menu GESTION DU STOCK, boutons « Nouveau », « Enregistrer », champ de
 * recherche + Entree, icones « Modifier » et « Supprimer » de la ligne, fleche « page suivante ».
 *  - rapprochement : apres chaque operation, la liste affichee (libelle, et code pour une gamme) et le total de la barre
 *    de pages = base, ligne par ligne, pour la meme recherche ;
 *  - cas varies : libelle avec accent, apostrophe, espaces autour (enregistre sans), 19 lignes (2 pages de 15),
 *    recherche au milieu du mot, sans accent ni casse, sans resultat, vide ; recherche lancee depuis la page 2 ;
 *    doublon d'un autre nom (casse differente, espaces), doublon de code (gamme), modification vers le nom d'une autre
 *    ligne, modification qui garde le nom ;
 *  - bilan avant / apres : seules les lignes marquees ZZE2E LG sont creees, puis retirees par l'icone « Supprimer » ;
 *    les produits (t_famille) ne bougent pas ;
 *  - ergonomie (1280 x 600) : fenetre de saisie entiere dans l'ecran, boutons visibles ; refus explique a l'ecran.
 * Suite du 10/12 (defauts preexistants) :
 *  - « Supprimer » demande sa confirmation dans l'icone (premier clic seul : rien n'est supprime ; sans second clic,
 *    l'icone revient au bout de 5 s) ;
 *  - un laboratoire ou une gamme rattache a un produit est refuse avec un message (avant : erreur 500) ; le produit est
 *    rattache par SQL (la fiche article est une JSP), puis rendu tel quel, et sa ligne d'historique retiree ;
 *  - la grille affiche le libelle et le code en texte (un libelle a chevrons ne cree aucune balise) : la liste lue a
 *    l'ecran est le texte affiche dans les cellules.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, cliquer, texteMessage, repondre } = require('../outils/vues');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const lignesSql = (s) => q(s).split('\n').filter(Boolean);
const sql = (t) => "'" + String(t).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'";
const M = 'ZZE2E LG ';

const ECRANS = [
  { nom: 'laboratoire', menu: 'Laboratoire produits', xtype: 'laboratoireproduits', form: 'laboratoireForm', table: 'laboratoire', api: 'v1/laboratoireproduits', code: false },
  { nom: 'gamme', menu: 'Gamme produits', xtype: 'gammeproduits', form: 'gammeProduitForm', table: 'gamme_produit', api: 'v1/gammeproduits', code: true },
];

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const erreursPage = [];
  const empreinteProduits = () => q("SELECT CONCAT_WS('|', COUNT(*), MD5(GROUP_CONCAT(lg_FAMILLE_ID, IFNULL(laboratoire_id, ''), IFNULL(gamme_id, '') ORDER BY lg_FAMILLE_ID))) FROM t_famille");
  const nettoyer = () => { q(`DELETE FROM laboratoire WHERE TRIM(libelle) LIKE 'ZZE2E LG %'`); q(`DELETE FROM gamme_produit WHERE TRIM(libelle) LIKE 'ZZE2E LG %' OR TRIM(code) LIKE 'ZZE2ELG%'`); };
  const reste = () => +q(`SELECT (SELECT COUNT(*) FROM laboratoire WHERE TRIM(libelle) LIKE 'ZZE2E LG %') + (SELECT COUNT(*) FROM gamme_produit WHERE TRIM(libelle) LIKE 'ZZE2E LG %' OR TRIM(code) LIKE 'ZZE2ELG%')`);
  if (reste() > 0) { nettoyer(); }
  const avant = { labos: q('SELECT COUNT(*) FROM laboratoire'), gammes: q('SELECT COUNT(*) FROM gamme_produit'), produits: empreinteProduits(),
    journalMois: +q('SELECT IFNULL(MAX(id), 0) FROM t_journal_mois_modifie') };
  const debut = q('SELECT NOW()');
  /* produit de l'officine rattache le temps du test (sans laboratoire ni gamme), rendu tel quel a la fin */
  const produitEssai = q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' AND laboratoire_id IS NULL AND gamme_id IS NULL ORDER BY lg_FAMILLE_ID LIMIT 1");
  avant.historique = produitEssai ? q(`SELECT COUNT(*) FROM t_famille_history WHERE lg_FAMILLE_ID = ${sql(produitEssai)}`) : null;
  let rattachements = 0;
  /* retour Codex (10/12, point 7) : la base est partagee. Chaque ecriture du test sur le produit d'essai ne touche que
     la valeur qu'il a posee, et releve les lignes d'historique que le declencheur vient d'ecrire : seules celles-ci sont
     retirees a la fin. */
  const histoEssai = [];
  const ecrireProduit = (requete) => {
    const avantId = +q(`SELECT IFNULL(MAX(lg_ID), 0) FROM t_famille_history WHERE lg_FAMILLE_ID = ${sql(produitEssai)}`);
    q(requete);
    const nouvelles = lignesSql(`SELECT lg_ID FROM t_famille_history WHERE lg_FAMILLE_ID = ${sql(produitEssai)} AND lg_ID > ${avantId}`);
    histoEssai.push(...nouvelles);
    return nouvelles.length;
  };
  const poses = [];
  const rendreProduit = () => { while (poses.length) { const [col, val] = poses.pop();
    ecrireProduit(`UPDATE t_famille SET ${col} = NULL WHERE lg_FAMILLE_ID = ${sql(produitEssai)} AND ${col} = ${sql(val)}`); } };
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 600 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreursPage.push(e.message));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');

    for (const E of ECRANS) {
      const T = E.nom;
      await ouvrirMenu(p, 'GESTION DU STOCK', E.menu);
      await p.waitForFunction((x) => { const c = Ext.ComponentQuery.query(x + ' gridpanel')[0]; return c && c.isVisible(true) && !c.getStore().isLoading(); }, E.xtype, { timeout: 30000 });
      const grille = await p.evaluate((x) => Ext.ComponentQuery.query(x + ' gridpanel')[0].getId(), E.xtype);
      const colonnes = E.code ? "CONCAT(o.code, '|', o.libelle)" : 'o.libelle';
      const compter = () => +q(`SELECT COUNT(*) FROM ${E.table}`);
      const ligneBase = (lib) => q(`SELECT CONCAT_WS('|', id, libelle, ${E.code ? 'code' : "''"}, status, created_at, modified_at) FROM ${E.table} WHERE libelle = ${sql(lib)}`);

      /* ecran = base pour une recherche : lignes de la page affichee (libelle, code) et total de la barre de pages */
      const lireEcran = () => p.evaluate(([x, code]) => {
        const g = Ext.ComponentQuery.query(x + ' gridpanel')[0];
        /* texte affiche dans les cellules (et non la valeur de l'enregistrement) : un libelle rendu en HTML s'y voit */
        const col = (d) => g.columns.filter((c) => c.dataIndex === d)[0];
        const cellule = (tr, d) => { const c = tr.querySelector('.x-grid-cell-' + col(d).id); return c ? c.textContent.replace(/\u00a0/g, ' ').trim() : null; };
        const lignes = [...g.getView().getEl().dom.querySelectorAll('.x-grid-row')].map((tr) => (code ? cellule(tr, 'code') + '|' : '') + cellule(tr, 'libelle'));
        const barre = Ext.ComponentQuery.query(x + ' pagingtoolbar')[0];
        return { lignes, total: g.getStore().getTotalCount(), page: g.getStore().currentPage, info: barre.down('#displayItem') ? barre.down('#displayItem').el.dom.textContent : '' };
      }, [E.xtype, E.code]);
      const attendreChargement = () => p.waitForFunction((x) => !Ext.ComponentQuery.query(x + ' gridpanel')[0].getStore().isLoading(), E.xtype, { timeout: 20000 }).then(() => p.waitForTimeout(300));
      const baseRecherche = (texte, debut) => {
        const filtre = texte && texte.trim() ? ` AND (o.libelle LIKE ${sql('%' + texte.trim() + '%')}${E.code ? ` OR o.code LIKE ${sql('%' + texte.trim() + '%')}` : ''})` : '';
        return { lignes: lignesSql(`SELECT ${colonnes} FROM ${E.table} o WHERE UPPER(o.status) = 'ENABLE'${filtre} ORDER BY o.libelle LIMIT ${debut || 0}, 15`),
          total: +q(`SELECT COUNT(*) FROM ${E.table} o WHERE UPPER(o.status) = 'ENABLE'${filtre}`) };
      };
      const rechercher = async (texte) => {
        await cliquer(p, E.xtype + ' #query');
        await p.keyboard.press('Control+A');
        if (texte) { await p.keyboard.type(texte, { delay: 15 }); } else { await p.keyboard.press('Delete'); }
        const rep = p.waitForResponse((r) => r.url().includes('/api/' + E.api) && r.request().method() === 'GET', { timeout: 20000 });
        await p.keyboard.press('Enter');
        await rep; await attendreChargement();
      };
      const rapprocher = async (titre, texte, debut) => {
        const e = await lireEcran(), s = baseRecherche(texte, debut);
        ok(`${T} : ${titre} : liste = base ligne par ligne et total = base (${s.total})`, JSON.stringify(e.lignes) === JSON.stringify(s.lignes) && e.total === s.total
          && (s.total === 0 || e.info.replace(/\s/g, '').includes(String(s.total))), 'écran ' + JSON.stringify(e) + ' / base ' + JSON.stringify(s));
        return e;
      };

      /* saisie par la fenetre : « Nouveau » ou icone « Modifier », champs, « Enregistrer » ; rend la reponse du serveur */
      const remplirEtEnregistrer = async (libelle, code) => {
        await p.waitForFunction((f) => { const w = Ext.ComponentQuery.query(f).filter((x) => x.isVisible())[0]; return w && w.down('textareafield').isVisible(true); }, E.form, { timeout: 10000 });
        const ergo = await p.evaluate((f) => { const w = Ext.ComponentQuery.query(f).filter((x) => x.isVisible())[0]; const r = w.el.dom.getBoundingClientRect();
          const bt = w.down('#btnsave').el.dom.getBoundingClientRect(); return r.top >= 0 && r.left >= 0 && r.bottom <= innerHeight && r.right <= innerWidth && bt.bottom <= innerHeight && bt.height > 0; }, E.form);
        if (code !== undefined) {
          await cliquer(p, E.form + ' textfield[name=code]'); await p.keyboard.press('Control+A'); await p.keyboard.type(code, { delay: 10 });
        }
        await cliquer(p, E.form + ' textareafield[name=libelle]'); await p.keyboard.press('Control+A'); await p.keyboard.type(libelle, { delay: 10 });
        const rep = p.waitForResponse((r) => r.url().includes('/api/' + E.api) && r.request().method() === 'POST', { timeout: 20000 });
        await cliquer(p, E.form + ' #btnsave');
        const r = await rep;
        let corps = null; try { corps = await r.json(); } catch (e) { corps = { statut: r.status() }; }
        await p.waitForTimeout(800);
        return { corps, ergo, statut: r.status() };
      };
      const fenetreOuverte = () => p.evaluate((f) => Ext.ComponentQuery.query(f).some((x) => x.isVisible()), E.form);
      const fermerMessage = async () => { if ((await texteMessage(p)).trim()) { await repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(300); } };
      const annulerSaisie = async () => { await fermerMessage(); if (await fenetreOuverte()) { await cliquer(p, E.form + ' #btnCancel'); await p.waitForTimeout(400); } };
      const creer = async (libelle, code) => { await cliquer(p, E.xtype + ' #addBtn'); return remplirEtEnregistrer(libelle, code); };
      /* ligne trouvee par son enregistrement (libelle), puis vrai clic sur son icone */
      const icone = async (libelle, rang) => {
        const id = await p.evaluate(([x, lib]) => { const g = Ext.ComponentQuery.query(x + ' gridpanel')[0]; const i = g.getStore().findExact('libelle', lib);
          const n = i >= 0 ? g.getView().getNode(i) : null; return n ? n.id : null; }, [E.xtype, libelle]);
        if (!id) { throw new Error('Ligne absente de la grille : ' + libelle); }
        await p.locator('#' + id + ' .x-action-col-icon').nth(rang).click();
      };

      /* ---------------------------------------------------------------- 1. creations, cas varies */
      const NOMS = [
        { saisi: M + T.toUpperCase() + ' ALPHA', code: 'ZZE2ELG' + T[0].toUpperCase() + 'A' },
        { saisi: '  ' + M + T.toUpperCase() + ' Éléa  ', code: ' ZZE2ELG' + T[0].toUpperCase() + 'E ' },
        { saisi: M + T.toUpperCase() + " L'BETA", code: 'ZZE2ELG' + T[0].toUpperCase() + 'B' },
      ];
      let ergoOk = true;
      for (const n of NOMS) {
        const n0 = compter();
        const r = await creer(n.saisi, E.code ? n.code : undefined);
        ergoOk = ergoOk && r.ergo;
        const ligne = ligneBase(n.saisi.trim()).split('|');
        ok(`${T} : « Nouveau » puis « Enregistrer » [${n.saisi}] : succès, une ligne en base, libellé sans espaces autour${E.code ? ', code aussi' : ''}, active`,
          r.corps && r.corps.success === true && compter() === n0 + 1 && ligne[1] === n.saisi.trim() && (!E.code || ligne[2] === n.code.trim()) && ligne[3].toUpperCase() === 'ENABLE'
          && ligne[4] === ligne[5] && !(await fenetreOuverte()), JSON.stringify(r.corps) + ' ; base ' + ligne.join('|') + ' ; avant ' + n0 + ' après ' + compter());
        await annulerSaisie();
      }
      ok(`${T} : ergonomie 1280 × 600 : fenêtre de saisie entière dans l'écran, « Enregistrer » visible`, ergoOk);
      /* 16 lignes de plus par l'ecran : 19 lignes marquees, 2 pages de 15 */
      for (let i = 1; i <= 16; i++) {
        await creer(M + T.toUpperCase() + ' LOT ' + String(i).padStart(2, '0'), E.code ? 'ZZE2ELG' + T[0].toUpperCase() + 'L' + i : undefined);
        await annulerSaisie();
      }
      ok(`${T} : 19 lignes marquées créées par l'écran`, +q(`SELECT COUNT(*) FROM ${E.table} WHERE TRIM(libelle) LIKE 'ZZE2E LG %'`) === 19, q(`SELECT COUNT(*) FROM ${E.table} WHERE TRIM(libelle) LIKE 'ZZE2E LG %'`));

      /* ---------------------------------------------------------------- 2. recherche */
      await rechercher(M + T.toUpperCase());
      await rapprocher('recherche « ' + M + T.toUpperCase() + ' » (page 1 sur 2)', M + T.toUpperCase());
      await cliquer(p, E.xtype + ' pagingtoolbar #next');
      await attendreChargement();
      const p2 = await rapprocher('même recherche, page 2 (flèche « page suivante »)', M + T.toUpperCase(), 15);
      ok(`${T} : page 2 affichée`, p2.page === 2, p2.page);
      await rechercher('éléa');
      const depuisP2 = await rapprocher('recherche « éléa » lancée depuis la page 2 (sans casse ni accent exacts) : revient en page 1', 'éléa');
      ok(`${T} : la recherche repart de la page 1`, depuisP2.page === 1 && depuisP2.lignes.length >= 1, JSON.stringify(depuisP2));
      await rechercher("L'BE");
      await rapprocher("recherche au milieu du libellé « L'BE » (apostrophe)", "L'BE");
      await rechercher('  lot 1');
      await rapprocher('recherche « lot 1 » avec espaces autour', 'lot 1');
      if (E.code) {
        await rechercher('ZZE2ELGGL1');
        await rapprocher('recherche par le code « ZZE2ELGGL1 »', 'ZZE2ELGGL1');
      }
      await rechercher('ZZE2E INTROUVABLE 0912');
      await rapprocher('recherche sans résultat', 'ZZE2E INTROUVABLE 0912');
      await rechercher('');
      await rapprocher('recherche vide (toutes les lignes actives, page 1)', '');

      /* ---------------------------------------------------------------- 2 bis. ergonomie de l'ecran entier (CLAUDE.md) :
         1280 x 600, 1366 x 768, 1920 x 1080 ; molette jusqu'a la derniere ligne, page suivante et precedente, boutons
         du bas visibles et non recouverts (ils recoivent le clic), fenetre de saisie entiere */
      const recoitClic = (requete) => p.evaluate((r) => { const c = Ext.ComponentQuery.query(r).filter((x) => x.isVisible(true))[0]; if (!c) { return 'absent'; }
        const b = c.el.dom.getBoundingClientRect(); if (b.bottom > innerHeight || b.right > innerWidth || b.height === 0) { return 'hors écran ' + JSON.stringify(b); }
        const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return c.el.dom.contains(e) ? 'ok' : 'recouvert par ' + (e && (e.id || e.className)); }, requete);
      for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
        await p.setViewportSize({ width: l, height: h });
        await p.waitForTimeout(600);
        await rechercher(M + T.toUpperCase());
        const corps = '#' + grille + ' .x-grid-view';
        const boite = await p.locator(corps).boundingBox();
        await p.mouse.move(boite.x + boite.width / 2, boite.y + boite.height / 2);
        for (let i = 0; i < 6; i++) { await p.mouse.wheel(0, 400); await p.waitForTimeout(100); }
        const derniere = await p.evaluate((g) => { const v = document.querySelector('#' + g + ' .x-grid-view'); const rows = v.querySelectorAll('.x-grid-row');
          const r = rows[rows.length - 1].getBoundingClientRect(), c = v.getBoundingClientRect(); return rows.length === 15 && r.bottom <= c.bottom + 1 && r.top >= c.top - 1; }, grille);
        const suivant = await recoitClic(E.xtype + ' pagingtoolbar #next');
        await cliquer(p, E.xtype + ' pagingtoolbar #next'); await attendreChargement();
        const page2 = (await lireEcran()).page;
        const precedent = await recoitClic(E.xtype + ' pagingtoolbar #prev');
        await cliquer(p, E.xtype + ' pagingtoolbar #prev'); await attendreChargement();
        const page1 = await lireEcran();
        await cliquer(p, E.xtype + ' #addBtn');
        await p.waitForFunction((f) => Ext.ComponentQuery.query(f).some((x) => x.isVisible()), E.form, { timeout: 10000 });
        await p.waitForTimeout(400);
        const enregistrer = await recoitClic(E.form + ' #btnsave'), annuler = await recoitClic(E.form + ' #btnCancel');
        await annulerSaisie();
        ok(`${T} : ergonomie ${l} × ${h} : molette jusqu'à la 15e ligne, « page suivante » puis « précédente » visibles et cliquables, « Enregistrer » et « Annuler » de la fenêtre non recouverts`,
          derniere && suivant === 'ok' && page2 === 2 && precedent === 'ok' && page1.page === 1 && page1.lignes.length === 15 && enregistrer === 'ok' && annuler === 'ok',
          JSON.stringify({ derniere, suivant, page2, precedent, page1: page1.page, enregistrer, annuler }));
      }
      await p.setViewportSize({ width: 1280, height: 600 });
      await p.waitForTimeout(600);

      /* ---------------------------------------------------------------- 3. doublons refuses, message a l'ecran */
      await rechercher(M + T.toUpperCase());
      const doublons = [[('  ' + M + T.toUpperCase() + ' alpha ').toLowerCase(), E.code ? 'ZZE2ELG' + T[0].toUpperCase() + 'X' : undefined, 'libellé d\'une autre ligne (casse, espaces)']];
      if (E.code) { doublons.push([M + T.toUpperCase() + ' NEUF', 'zze2elg' + T[0].toLowerCase() + 'a', 'code d\'une autre ligne (casse)']); }
      /* retour Codex point 4 : le libelle saisi revient dans le message de refus ; il doit s'afficher tel quel, sans
         devenir du HTML (chevrons inertes) */
      const chevrons = M + T.toUpperCase() + ' <i>CHEVRON</i>';
      await creer(chevrons, E.code ? 'ZZE2ELG' + T[0].toUpperCase() + 'H' : undefined);
      await annulerSaisie();
      await rechercher('CHEVRON');
      const grilleChevrons = await p.evaluate((g) => document.querySelectorAll('#' + g + ' .x-grid-row i').length, grille);
      const lueChevrons = await rapprocher('libellé à chevrons affiché en texte dans la grille', 'CHEVRON');
      ok(`${T} : grille : le libellé « ${chevrons} » s'affiche tel quel, aucune balise créée`, grilleChevrons === 0 && lueChevrons.lignes.some((l) => l.endsWith(chevrons)), JSON.stringify(lueChevrons.lignes) + ' ; balises ' + grilleChevrons);
      await rechercher(M + T.toUpperCase());
      {
        const n0 = compter();
        const r = await creer(chevrons.toLowerCase(), E.code ? 'ZZE2ELG' + T[0].toUpperCase() + 'Y' : undefined);
        const boite = await p.evaluate(() => { const b = Ext.ComponentQuery.query('messagebox{isVisible()}')[0]; return b ? { texte: b.el.dom.textContent, balises: b.el.dom.querySelectorAll('i').length } : null; });
        ok(`${T} : doublon d'un libellé à chevrons : refusé, message affiché en texte (aucune balise créée)`, r.corps && r.corps.success === false && compter() === n0
          && boite && boite.balises === 0 && boite.texte.includes('<i>chevron</i>'), JSON.stringify(boite));
        await annulerSaisie();
      }
      for (const [lib, code, quoi] of doublons) {
        const n0 = compter();
        const r = await creer(lib, code);
        const msg = await texteMessage(p);
        ok(`${T} : création avec le ${quoi} : refusée, rien en base, refus expliqué à l'écran`, r.corps && r.corps.success === false && compter() === n0 && /existe déjà/.test(msg) && r.statut === 200,
          JSON.stringify(r.corps) + ' ; message ' + msg + ' ; ' + n0 + ' -> ' + compter());
        await annulerSaisie();
      }

      /* ---------------------------------------------------------------- 4. modification par l'icone « Modifier » */
      const alpha = NOMS[0].saisi.trim(), beta = NOMS[2].saisi.trim();
      const avantModif = ligneBase(alpha).split('|');
      const n0 = compter();
      await icone(alpha, 0);
      const r1 = await remplirEtEnregistrer(alpha + ' MODIFIE', E.code ? NOMS[0].code : undefined);
      const apresModif = ligneBase(alpha + ' MODIFIE').split('|');
      ok(`${T} : icône « Modifier » [${alpha}] -> [${alpha} MODIFIE] : même identifiant, date de création gardée, nombre de lignes inchangé`,
        r1.corps && r1.corps.success === true && apresModif[0] === avantModif[0] && apresModif[4] === avantModif[4] && compter() === n0 && ligneBase(alpha) === '',
        JSON.stringify(r1.corps) + ' ; avant ' + avantModif.join('|') + ' ; après ' + apresModif.join('|'));
      await annulerSaisie();
      await attendreChargement();
      await rapprocher('liste après la modification', M + T.toUpperCase());
      await icone(beta, 0);
      const avantBeta = ligneBase(beta).split('|');
      const r2 = await remplirEtEnregistrer(beta, E.code ? NOMS[2].code : undefined);
      const apresBeta = ligneBase(beta).split('|');
      ok(`${T} : modification qui garde son libellé : acceptée, ligne inchangée hors date de modification (identifiant, libellé, code, état, date de création)`,
        r2.corps && r2.corps.success === true && JSON.stringify(apresBeta.slice(0, 5)) === JSON.stringify(avantBeta.slice(0, 5)) && apresBeta[5] >= avantBeta[5] && compter() === n0,
        JSON.stringify(r2.corps) + ' ; ' + avantBeta.join('|') + ' -> ' + apresBeta.join('|'));
      await annulerSaisie();
      await icone(beta, 0);
      const r3 = await remplirEtEnregistrer((alpha + ' modifie').toLowerCase(), E.code ? NOMS[2].code : undefined);
      const msg3 = await texteMessage(p);
      ok(`${T} : modification vers le libellé d'une autre ligne : refusée, les deux lignes inchangées, refus expliqué`, r3.corps && r3.corps.success === false && ligneBase(beta) !== '' && ligneBase(alpha + ' MODIFIE') !== '' && /existe déjà/.test(msg3),
        JSON.stringify(r3.corps) + ' ; ' + msg3);
      await annulerSaisie();

      /* ---------------------------------------------------------------- 5. suppression par l'icone, bilan */
      await rechercher(M + T.toUpperCase());
      const confirmation = p.locator('.prestige-confirmer-icone');
      const confirmer = async () => {
        await confirmation.first().waitFor({ state: 'visible', timeout: 5000 });
        await p.waitForTimeout(600); // un double-clic ne vaut pas confirmation (garde de 400 ms)
        const recoit = await p.evaluate(() => { const b = document.querySelector('.prestige-confirmer-icone').getBoundingClientRect();
          const e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return b.bottom <= innerHeight && b.right <= innerWidth && !!e && e.classList.contains('prestige-confirmer-icone'); });
        await confirmation.first().click();
        return recoit;
      };
      /* 5.1 premier clic seul : rien n'est supprime, l'icone demande la confirmation puis revient */
      {
        const lib = beta, n1 = compter();
        await icone(lib, 1);
        await p.waitForTimeout(1500);
        const texte = await confirmation.first().textContent().catch(() => null);
        const intact = compter() === n1 && ligneBase(lib) !== '';
        await p.waitForTimeout(5000);
        const revenu = await confirmation.count() === 0;
        ok(`${T} : icône « Supprimer » : le premier clic seul ne supprime rien, l'icône affiche « ${texte} », puis revient seule au bout de 5 s`,
          intact && /Supprimer \?/.test(texte || '') && revenu && compter() === n1 && ligneBase(lib) !== '', JSON.stringify({ texte, intact, revenu }));
      }
      /* 5.1 bis retour Codex (10/12, point 3) : une confirmation armee ne survit pas a un changement de page (sinon le
         bouton « Supprimer ? » resterait a l'ecran au-dessus d'une autre ligne et supprimerait la premiere) */
      {
        let suppressions = 0;
        const compteur = (r) => { if (r.method() === 'DELETE' && r.url().includes('/api/' + E.api + '/')) { suppressions++; } };
        p.on('request', compteur);
        const lib = beta, n1 = compter();
        await icone(lib, 1);
        await confirmation.first().waitFor({ state: 'visible', timeout: 5000 });
        await cliquer(p, E.xtype + ' pagingtoolbar #next'); await attendreChargement();
        const resteApresPage = await confirmation.count();
        await cliquer(p, E.xtype + ' pagingtoolbar #prev'); await attendreChargement();
        ok(`${T} : confirmation armée puis « page suivante » : le bouton « Supprimer ? » disparaît, aucune suppression`,
          resteApresPage === 0 && suppressions === 0 && compter() === n1 && ligneBase(lib) !== '', JSON.stringify({ resteApresPage, suppressions }));
        await p.waitForTimeout(5500);
        /* double-clic sur l'icone : ne vaut pas confirmation */
        const id = await p.evaluate(([x, l]) => { const g = Ext.ComponentQuery.query(x + ' gridpanel')[0]; return g.getView().getNode(g.getStore().findExact('libelle', l)).id; }, [E.xtype, lib]);
        await p.locator('#' + id + ' .x-action-col-icon').nth(1).dblclick();
        await p.waitForTimeout(1500);
        ok(`${T} : double-clic sur l'icône « Supprimer » : aucune suppression`, suppressions === 0 && compter() === n1 && ligneBase(lib) !== '', suppressions);
        await p.waitForTimeout(5000);
        p.off('request', compteur);
      }
      /* 5.2 ligne rattachee a un produit : refus explique, rien ne bouge (avant : erreur 500) */
      if (produitEssai) {
        const lib = beta, ligne = ligneBase(lib).split('|'), n1 = compter();
        const col = E.code ? 'gamme_id' : 'laboratoire_id';
        const ecrites = ecrireProduit(`UPDATE t_famille SET ${col} = ${sql(ligne[0])} WHERE lg_FAMILLE_ID = ${sql(produitEssai)} AND ${col} IS NULL`);
        poses.push([col, ligne[0]]);
        ok(`${T} : rattachement du produit d'essai : une seule ligne d'historique écrite par le déclencheur, relevée`, ecrites === 1, ecrites);
        rattachements++;
        const rep = p.waitForResponse((r) => r.url().includes('/api/' + E.api + '/') && r.request().method() === 'DELETE', { timeout: 20000 });
        await icone(lib, 1);
        const recoit = await confirmer();
        const r = await rep;
        let corps = null; try { corps = await r.json(); } catch (e) { corps = { statut: r.status() }; }
        await p.waitForTimeout(800);
        const msg = await texteMessage(p);
        ok(`${T} : suppression d'une ligne rattachée à 1 produit : refusée (HTTP 200), ligne et produit inchangés, refus expliqué à l'écran`,
          r.status() === 200 && corps && corps.success === false && compter() === n1 && ligneBase(lib) === ligne.join('|')
          && q(`SELECT ${E.code ? 'gamme_id' : 'laboratoire_id'} FROM t_famille WHERE lg_FAMILLE_ID = ${sql(produitEssai)}`) === ligne[0]
          && /rattach/.test(msg) && /1 produit/.test(msg) && msg.includes(lib), r.status() + ' ' + JSON.stringify(corps) + ' ; ' + msg);
        ok(`${T} : bouton de confirmation visible et recevant le clic (1280 × 600)`, recoit);
        await fermerMessage();
        await attendreChargement();
        await rapprocher('liste après le refus de suppression', M + T.toUpperCase());
        rendreProduit();
      } else {
        ok(`${T} : produit disponible pour le rattachement`, false, 'aucun produit sans laboratoire ni gamme');
      }
      let tours = 0;
      while (+q(`SELECT COUNT(*) FROM ${E.table} WHERE TRIM(libelle) LIKE 'ZZE2E LG %'`) > 0 && tours++ < 30) {
        const e = await lireEcran();
        if (!e.lignes.length) { break; }
        const lib = E.code ? e.lignes[0].split('|').slice(1).join('|') : e.lignes[0];
        const n1 = compter();
        const rep = p.waitForResponse((r) => r.url().includes('/api/' + E.api + '/') && r.request().method() === 'DELETE', { timeout: 20000 });
        await icone(lib, 1);
        await confirmer();
        await rep; await attendreChargement();
        if (compter() !== n1 - 1 || ligneBase(lib) !== '') { ok(`${T} : icône « Supprimer » [${lib}] retire exactement sa ligne`, false, n1 + ' -> ' + compter()); break; }
      }
      ok(`${T} : toutes les lignes marquées retirées par l'icône « Supprimer », une par une`, +q(`SELECT COUNT(*) FROM ${E.table} WHERE TRIM(libelle) LIKE 'ZZE2E LG %'`) === 0);
      await rapprocher('liste après les suppressions', M + T.toUpperCase());
    }
    ok('Aucune erreur JavaScript dans la page', erreursPage.length === 0, erreursPage.join(' | '));
  } catch (e) {
    ok('Déroulement sans exception', false, e.stack);
  } finally {
    if (produitEssai) {
      rendreProduit();
      /* le declencheur de t_famille ecrit une ligne d'historique a chaque mise a jour : celles du produit d'essai, retirees */
      if (histoEssai.length) { q(`DELETE FROM t_famille_history WHERE lg_ID IN (${histoEssai.join(',')})`); }
      ok(`Bilan : les ${histoEssai.length} lignes d'historique écrites par le test (identifiants relevés) sont retirées, aucune autre`,
        histoEssai.length === 2 * rattachements && +q(`SELECT COUNT(*) FROM t_famille_history WHERE lg_ID IN (${histoEssai.join(',') || 0})`) === 0, histoEssai.join(','));
    }
    if (reste() > 0) { nettoyer(); }
    /* la base est partagee (d'autres sessions y ecrivent) : le bilan porte sur le produit d'essai seul */
    const nbHistoEssai = produitEssai ? q(`SELECT COUNT(*) FROM t_famille_history WHERE lg_FAMILLE_ID = ${sql(produitEssai)}`) : null;
    ok(`Bilan : historique du produit d'essai (t_famille_history) revenu à l'état d'avant`, nbHistoEssai === avant.historique, avant.historique + ' -> ' + nbHistoEssai);
    const marques = lignesSql(`SELECT mois FROM t_journal_mois_modifie WHERE id > ${avant.journalMois}`);
    ok(`Bilan : chaque rattachement et chaque retour du produit d'essai marque les mois à recalculer (« * »), trace normale de la base : ${2 * rattachements} attendues`,
      marques.filter((m) => m === '*').length >= 2 * rattachements, JSON.stringify(marques));
    ok('Bilan : nombre de laboratoires et de gammes revenu à l\'état d\'avant', q('SELECT COUNT(*) FROM laboratoire') === avant.labos && q('SELECT COUNT(*) FROM gamme_produit') === avant.gammes,
      JSON.stringify(avant) + ' -> ' + q('SELECT COUNT(*) FROM laboratoire') + '/' + q('SELECT COUNT(*) FROM gamme_produit'));
    ok('Bilan : produits (t_famille, laboratoire et gamme de chaque produit) inchangés', empreinteProduits() === avant.produits);
    await b.close();
    const ko = res.filter((x) => !x.c);
    console.log(`\n${res.length - ko.length}/${res.length} PASS`);
    process.exit(ko.length ? 1 : 0);
  }
})();
