/* SUITE DU PLAN DU 27/12, POINTS 4, 5, 6, 8, 9, 10 : ECRANS REELS, RAPPROCHEMENT ET BILAN.
 *
 *  A. acces rapides : « Nouvelle vente » de l'en-tete ouvre la vente ; bulle dans l'ecran a 1280x600 sans couvrir Terminer
 *     ni le champ produit ; curseur garde ; mouvement de caisse par-dessus la vente (envoi intercepte) ; vente en cours
 *     protegee en partant ; place gardee ; droits retires : seuls les acces permis (serveur = ecran) ;
 *  B. reimpressions : tickets d'essai (4, 2, 1 par trois auteurs), ecran = base, le plus gros d'abord ; ventes de l'auteur ;
 *     sans le droit : bouton cache et serveur refuse ;
 *  C. constats : saisie par code, quantites et motifs differents, base = ecran = PDF ; double envoi = un constat ; version
 *     ancienne refusee ; balises affichees telles quelles ; annulation ; bilan : stock, BL et mouvements inchanges ;
 *  D. ticket Z : aperçu PDF = données affichées ; delai < 15 s ; numeros du titulaire controles et relus ;
 *  E. articles desactives : filtre de stock = base (vide, chaque choix), PDF et Excel = liste ;
 *  F. taches : sans le droit, aucun toast de tache, le compteur vit, les messages entre collegues restent.
 * Donnees marquees ZZE2E, retirees ; droits, numeros et stocks remis.
 */
const fs = require('fs'); const os = require('os'); const path = require('path'); const { execFileSync } = require('child_process');
const A = require('../audits/commun'); const V = require('../outils/vues');
const { ok, q, exec, MARQUE, ADMIN } = A;
const SEUL = (process.env.PARTIES || 'ABCDEF');
const ROLE = q(`SELECT lg_ROLE_ID FROM t_role_user WHERE lg_USER_ID = '${ADMIN}' LIMIT 1`);
const pdfTexte = (buf) => { const f = path.join(os.tmpdir(), 'suite2712-' + process.pid + '.pdf'); fs.writeFileSync(f, buf); try { return execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 27 }); } finally { fs.unlinkSync(f); } };
const { fichierEdition } = require('../support/editions');
const chiffres = (s) => String(s).replace(/[^\d-]/g, '');
const retires = [];
const retirerDroit = (d) => { const r = q(`SELECT IFNULL(GROUP_CONCAT(rp.lg_ROLE_PRIVILEGE), '') FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE p.str_NAME = '${d}' AND rp.lg_ROLE_ID = '${ROLE}'`).split(',').filter(Boolean);
  r.forEach((id) => { const t = 'zze2e_rp_' + retires.length; exec(`DROP TABLE IF EXISTS ${t}; CREATE TABLE ${t} AS SELECT * FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${id}'; DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${id}'`); retires.push(t); }); return r.length; };
const remettreDroits = () => { while (retires.length) { const t = retires.pop(); exec(`INSERT IGNORE INTO t_role_privelege SELECT * FROM ${t}; DROP TABLE ${t}`); } };
/* accueil (logo de l'en-tete), puis bulle « Nouvelle vente » a gauche (demande du 28/12 : plus de bouton dans l'en-tete) */
const accueil = async (p) => { await p.click('.hdr-brand'); await p.waitForFunction(() => document.querySelectorAll('#mainmenumanager .prestige-metro .mt-tuile').length > 0, null, { timeout: 60000 }); };
const nouvelleVente = async (p) => { await accueil(p); await p.waitForSelector('.mt-bulle-vente:not(.mt-bulle-cachee)', { timeout: 20000 }); await p.waitForTimeout(1200); await p.click('.mt-bulle-vente', { force: true }); };
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');

(async () => {
  const P = [A.produit(130, 40), A.produit(131, 40)]; P.forEach((x) => { x.cip = q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${x.id}'`); x.nom = q(`SELECT str_NAME FROM t_famille WHERE lg_FAMILLE_ID = '${x.id}'`); });
  A.ouvrirCaisse();
  exec('DROP TABLE IF EXISTS zze2e_officine; CREATE TABLE zze2e_officine AS SELECT * FROM t_officine');
  const titulaire0 = q("SELECT IFNULL(str_PHONES_TITULAIRE, '') FROM t_officine WHERE lg_OFFICINE_ID = '1'");
  let sess = await A.connecter(); const erreurs = sess.erreurs; let constatId = null;
  const vue = (p, r) => p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), r, { timeout: 60000 });
  const pdf = async (p, clic) => { const t0 = Date.now(); let vu = null; const note = (r) => { if (/pdf/i.test(r.headers()['content-type'] || '')) { vu = vu || r.url(); } }; p.context().on('response', note);
    const [f] = await Promise.all([p.context().waitForEvent('page', { timeout: 30000 }), clic()]);
    for (let i = 0; i < 300 && !vu && !/reports\/pdf/.test(f.url()); i++) { await p.waitForTimeout(100); } p.context().off('response', note); const u = vu || f.url(), ms = Date.now() - t0; await f.close().catch(() => {});
    const r = await p.context().request.get(u); /* poste local : PDF ecrit dans le dossier de domain1 */ const loc = fichierEdition(u.split('?')[0]), corps = r.ok() ? await r.body() : (fs.existsSync(loc) ? fs.readFileSync(loc) : null);
    return { u, ms, ok: !!corps, texte: corps ? pdfTexte(corps) : '' }; };
  const reconnecter = async () => { await sess.b.close(); sess = await A.connecter(); return sess; };
  try {
    /* ------------------------------------------------ A ------------------------------------------------ */
    if (SEUL.includes('A')) {
      const { p, api } = sess;
      await nouvelleVente(p); await vue(p, 'doventemanager #contenu'); await p.waitForSelector('#bulle-acces-rapides', { timeout: 20000 }); await p.waitForTimeout(1500);
      ok('A. « Nouvelle vente » ouvre l\'écran de vente, une seule bulle', await p.locator('#bulle-acces-rapides').count() === 1);
      await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(900);
      const g = await p.evaluate(() => { const b = document.getElementById('bulle-acces-rapides'), r = b.getBoundingClientRect(); const libre = (s) => { const c = Ext.ComponentQuery.query(s).filter((x) => x.isVisible(true))[0]; if (!c) { return s + ' absent'; }
          const x = c.getEl().dom.getBoundingClientRect(); return r.right <= x.left || r.left >= x.right || r.bottom <= x.top || r.top >= x.bottom; };
        const o = Ext.getCmp('hdr-officine').getEl().dom.getBoundingClientRect();
        return { dans: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, cloture: libre('doventemanager #contenu [xtype=toolbar] #btnCloture'), produit: libre('doventemanager #contenu [xtype=fieldcontainer] #produit'), entete: !Ext.getCmp('vente-btn') && !document.querySelector('.hdr-vente') && o.width > 60, place: [r.left, r.top].map(Math.round).join() }; });
      ok('A. 1280x600 : bulle dans l\'écran, ne couvre ni Terminer ni le champ produit ; plus de « Nouvelle vente » dans l\'en-tête', g.dans && g.cloture === true && g.produit === true && g.entete, JSON.stringify(g));
      await V.cliquer(p, 'doventemanager #contenu [xtype=fieldcontainer] #produit'); const f0 = await p.evaluate(() => document.activeElement.id);
      await p.click('#bulle-acces-rapides .par-bouton'); await p.waitForTimeout(300);
      const acces = await p.evaluate(() => Array.from(document.querySelectorAll('#bulle-acces-rapides [data-acces]')).filter((e) => { const r = e.getBoundingClientRect(); return e.offsetParent && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; }).map((e) => e.textContent.trim()));
      ok('A. Trois accès entiers à l\'écran ; le curseur reste dans le champ produit', acces.join('|') === 'Mouvement de caisse|Ventes terminées|Clôture de caisse' && await p.evaluate(() => document.activeElement.id) === f0, acces.join('|'));
      const envois = []; await p.route('**/caisse/addmvtCaisse', (r) => { envois.push(r.request().postDataJSON()); r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true,"mvtId":"x"}' }); });
      await p.click('#bulle-acces-rapides [data-acces=mouvement]'); await p.waitForFunction(() => Ext.getCmp('paydebtID') && Ext.getCmp('paydebtID').isVisible(), null, { timeout: 20000 }); await p.waitForTimeout(1500);
      await p.evaluate(() => { const t = Ext.getCmp('lg_TYPE_MVT_CAISSE_ID'); t.getStore().load({ callback: (r) => t.setValue(r[0]) }); }); await p.waitForTimeout(1500);
      await p.click('#int_MONTANT_Add_MvtCaisse-inputEl'); await p.keyboard.press('Control+A'); await p.keyboard.type('1500'); await p.fill('#str_COMMENTAIRE_MOUVEMENT-inputEl', MARQUE); await p.click('#btn_clt_saveID'); await p.waitForTimeout(1200);
      const msg = await V.texteMessage(p).catch(() => ''); if (msg) { await V.repondre(p, 'cancel').catch(() => {}); } await p.waitForTimeout(500);
      ok('A. Mouvement de caisse saisi par-dessus la vente : envoyé une fois, fenêtre fermée, vente toujours là', envois.length === 1 && Number(envois[0].amount) === 1500 && await p.evaluate(() => !Ext.getCmp('paydebtID') && Ext.ComponentQuery.query('doventemanager').length === 1), JSON.stringify([envois, msg]));
      await V.cliquer(p, 'doventemanager #contenu [xtype=fieldcontainer] #produit'); await p.keyboard.type(P[0].cip, { delay: 20 }); const rep = p.waitForResponse((r) => /vente\/add\/vno/.test(r.url()), { timeout: 60000 }); await p.keyboard.press('Enter'); await rep; await p.waitForTimeout(1500);
      const v = await p.evaluate(() => testextjs.app.getController('VenteCtr').current.lgPREENREGISTREMENTID); A.etat.ventes.push(v);
      await p.click('#bulle-acces-rapides .par-bouton'); await p.click('#bulle-acces-rapides [data-acces=ventes]');
      const garde = await p.locator('#psv-choix-attente').waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
      ok('A. Vente en cours : la fenêtre « Quitter la vente » protège la vente', garde);
      if (garde) { await p.click('#psv-choix-attente'); } await vue(p, 'ventemanager'); await p.waitForTimeout(600);
      ok('A. Ventes terminées ouvertes, vente gardée en attente, bulle retirée', await p.locator('#bulle-acces-rapides').count() === 0 && q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${v}' AND str_STATUT <> 'is_Closed'`) === '1');
      await nouvelleVente(p); await p.waitForSelector('#bulle-acces-rapides', { timeout: 30000 }); await p.waitForTimeout(1200);
      const c0 = await p.locator('#bulle-acces-rapides .par-bouton').boundingBox(); await p.mouse.move(c0.x + 20, c0.y + 20); await p.mouse.down(); await p.mouse.move(c0.x + 220, c0.y - 80, { steps: 8 }); await p.mouse.up(); await p.waitForTimeout(300);
      const c1 = await p.locator('#bulle-acces-rapides .par-bouton').boundingBox(); await p.reload(); await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app && Ext.getCmp('hdr-officine') && Ext.getCmp('hdr-officine').isVisible(), null, { timeout: 90000 }); await p.waitForTimeout(1500);
      await nouvelleVente(p); await p.waitForSelector('#bulle-acces-rapides', { timeout: 30000 }); await p.waitForTimeout(1500); const c2 = await p.locator('#bulle-acces-rapides .par-bouton').boundingBox();
      ok('A. Bulle déplacée à la souris, sans s\'ouvrir ; place gardée après rechargement', [c0, c1, c2].map((c) => [c.x + c.width / 2, c.y + c.height / 2]).every((c, i, t) => Math.abs(c[0] - t[0][0] - (i ? 200 : 0)) < 3 && Math.abs(c[1] - t[0][1] + (i ? 100 : 0)) < 3) /* centres : la bulle grossit sous la souris */ && await p.locator('#bulle-acces-rapides.par-ouverte').count() === 0, JSON.stringify([c0, c1, c2]));
      const n0 = erreurs.length; const c3 = await p.locator('#bulle-acces-rapides .par-bouton').boundingBox(); await p.mouse.move(c3.x + 20, c3.y + 20); await p.mouse.down(); await p.mouse.move(c3.x + 60, c3.y + 20, { steps: 3 }); await p.evaluate(() => PrestigeAccesRapides.retirer()); await p.mouse.move(c3.x + 120, c3.y + 20, { steps: 3 }); await p.mouse.up(); await p.waitForTimeout(200);
      ok('A. Écran fermé pendant le déplacement de la bulle : aucune erreur', erreurs.length === n0, erreurs.slice(n0).join(' | ')); erreurs.length = n0;
      const anonyme = await (await sess.b.newContext()).request.get((process.env.BASE || '') + '/api/v1/acces-rapides'); ok('A. Sans session : refusé', anonyme.status() === 401 || !/"vente":true/.test(await anonyme.text()), anonyme.status());
      ['P_SM_MVT_CAISSE', 'P_SM_CAISSE', 'P_SM_CLOTURER_CAISSE', 'P_CONTROLE_DUPLICATAS', 'P_NOTIFICATION_TACHES', 'P_INFO_OFFICINE'].forEach(retirerDroit);
      const s2 = await reconnecter(); const r = await s2.api('GET', '../api/v1/acces-rapides'); const ouv = q(`SELECT COUNT(*) FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE p.str_NAME = 'P_SM_CAISSE_OUVERTURE_CLOTURE' AND rp.lg_ROLE_ID = '${ROLE}'`) !== '0';
      await s2.p.waitForTimeout(1500);
      ok('A. Droits retirés : ni « Nouvelle vente », ni mouvement ; clôture par l\'écran permis seulement', r.vente === false && r.actions.map((x) => x.id + ':' + x.ecran).join() === 'ventes:ventemanager' + (ouv ? ',cloture:caisseouverturecloture' : '') && (await accueil(s2.p), await s2.p.waitForTimeout(1500), await s2.p.locator('.mt-bulle-vente').count() === 0), JSON.stringify(r));
      const d = await s2.api('GET', '../api/v1/duplicatas/utilisateurs?du=2026-12-01&au=2026-12-27'); await V.ouvrirEcran(s2.p, 'SERVICE CLIENT', 'Vente terminées', 'ventemanager'); await vue(s2.p, 'ventemanager'); await s2.p.waitForTimeout(1500);
      ok('B. Sans le droit : bouton caché, serveur refuse', !d.data && d.success !== true && await s2.p.evaluate(() => { const b = Ext.ComponentQuery.query('ventemanager #controleReimpressions')[0]; return !!b && !b.isVisible(true); }), JSON.stringify(d).slice(0, 200));
      const m = await s2.api('GET', '../api/v1/messages-internes/a-signaler'); ok('F. Sans le droit : aucune tâche annoncée, compteur présent', m.http === 200 && !(m.taches || []).length && 'tachesNouvelles' in m, JSON.stringify(m).slice(0, 250));
      const of = (await s2.api('GET', '../api/v1/officine/infos')); const o0 = Array.isArray(of) ? of[0] : (of.data || of)[0] || of; const env = Object.assign({}, o0, { str_PHONES_TITULAIRE: '0700000000' }); delete env.str_STATUT; env.str_PHONE_OFFICINE = q("SELECT IFNULL(str_AUTRESPHONES, '') FROM t_officine WHERE lg_OFFICINE_ID = '1'").replace(/null/g, '');
      const ro = await s2.p.evaluate((x) => fetch('../api/v1/officine/infos/update', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(x) }).then((r2) => r2.json()), env);
      ok('D. Sans le droit : numéros du titulaire ni lus ni modifiables', !('str_PHONES_TITULAIRE' in o0) && String(ro.success) === '0' && q("SELECT IFNULL(str_PHONES_TITULAIRE, '') FROM t_officine WHERE lg_OFFICINE_ID = '1'") === titulaire0, JSON.stringify(ro));
      remettreDroits(); await reconnecter();
    }
    /* ------------------------------------------------ B ------------------------------------------------ */
    if (SEUL.includes('B')) {
      const { p } = sess; const vno = A.venteComptant(sess.api); const v1 = await vno.ajouter(P[0], 2, null), v2 = await vno.ajouter(P[1], 1, null);
      const auteurs = q(`SELECT lg_USER_ID FROM t_user WHERE lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable' AND lg_USER_ID NOT IN (SELECT CONVERT(user_id USING utf8mb3) COLLATE utf8mb3_general_ci FROM ticket_edition WHERE created_at >= '2026-06-05' AND created_at < '2026-06-06') ORDER BY lg_USER_ID LIMIT 3`).split(/\r?\n/);
      const pose = (i, u, v, type, h) => exec(`INSERT INTO ticket_edition (id, document, document_id, type, user_id, created_at) VALUES ('${MARQUE}-T${i}', 'VENTE', '${v}', '${type}', '${u}', '2026-06-05 ${h}')`);
      let n = 0; [[0, v1, 3], [0, v2, 1], [1, v1, 2], [2, v2, 1]].forEach(([a, v, k]) => { for (let i = 0; i < k; i++) { pose(++n, auteurs[a], v, 'DUPLICATA', '10:' + (10 + n) + ':00'); } }); pose(++n, auteurs[1], v2, 'ORIGINAL', '09:00:00'); pose(++n, auteurs[1], v1, 'DUPLICATA', '23:59:59'); exec(`UPDATE ticket_edition SET created_at = '2026-06-06 00:00:00' WHERE id = '${MARQUE}-T${n}'`);
      /* auteur inconnu : la vente dit l'emplacement ; vente d'un autre emplacement (ou inconnue) exclue */
      const ailleurs = q("SELECT IFNULL(MIN(p.lg_PREENREGISTREMENT_ID), 'inconnue') FROM t_preenregistrement p JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID WHERE u.lg_EMPLACEMENT_ID <> '1'"); pose(++n, MARQUE + 'X', ailleurs, 'DUPLICATA', '11:00:00');
      await V.ouvrirEcran(p, 'SERVICE CLIENT', 'Vente terminées', 'ventemanager'); await vue(p, 'ventemanager #controleReimpressions'); await V.cliquer(p, 'ventemanager #controleReimpressions'); await vue(p, 'controlereimpressions #parUtilisateur');
      await p.evaluate(() => { const w = Ext.ComponentQuery.query('controlereimpressions')[0]; ['du', 'au'].forEach((x) => w.down('#' + x).setValue(new Date(2026, 5, 5))); }); await V.cliquer(p, 'controlereimpressions #rechercher'); await p.waitForTimeout(2500);
      const lire = (g) => p.evaluate((x) => Ext.ComponentQuery.query('controlereimpressions #' + x)[0].getStore().getRange().map((r) => r.data), g);
      const u = await lire('parUtilisateur');
      ok('B. Par utilisateur : 4, 2, 1 ; le plus gros d\'abord ; borne du lendemain exclue ; part 66,7 % avec un original', u.map((x) => x.reimpressions).join() === '4,2,1' && u.map((x) => x.userId).join() === auteurs.join() && u[1].part === 66.7 && u[0].part === 100 && u[0].ventes === 2 && u[0].ventesRepetees === 1, JSON.stringify(u.map((x) => [x.reimpressions, x.part, x.ventes, x.ventesRepetees])));
      const id = await p.evaluate(() => { const g2 = Ext.ComponentQuery.query('controlereimpressions #parUtilisateur')[0]; const n2 = g2.getView().getNode(0); n2.id = n2.id || 'zz-l0'; return n2.id; }); await p.click('#' + id); await p.waitForTimeout(1500);
      const ve = await lire('parVente'); ok('B. Clic sur l\'auteur : ses deux ventes, 3 puis 1 fois, montant = base', ve.map((x) => x.fois).join() === '3,1' && ve[0].venteId === v1 && ve.every((x) => String(x.montant) === q(`SELECT int_PRICE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${x.venteId}'`)), JSON.stringify(ve.map((x) => [x.fois, x.montant])));
      await V.cliquer(p, 'controlereimpressions #fermer'); await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(900); await V.cliquer(p, 'ventemanager #controleReimpressions'); await vue(p, 'controlereimpressions #parUtilisateur'); await p.waitForTimeout(800); const dans = await p.evaluate(() => { const r = Ext.ComponentQuery.query('controlereimpressions')[0].getEl().dom.getBoundingClientRect(), f = Ext.ComponentQuery.query('controlereimpressions #fermer')[0].getEl().dom.getBoundingClientRect(); return r.top >= 0 && f.bottom <= innerHeight && r.right <= innerWidth; }); ok('B. 1280x600 : fenêtre et bouton Fermer dans l\'écran', dans);
      await V.cliquer(p, 'controlereimpressions #fermer'); await p.waitForTimeout(400); const barre = await p.evaluate(() => { const r = Ext.ComponentQuery.query('ventemanager #controleReimpressions')[0].getEl().dom.getBoundingClientRect(); return r.right <= innerWidth && r.width > 20; }); ok('B. 1280 : le bouton de contrôle est entier dans la barre', barre); await p.setViewportSize({ width: 1500, height: 900 });
    }
    /* ------------------------------------------------ C ------------------------------------------------ */
    if (SEUL.includes('C')) {
      const { p, api } = sess; const image = () => q(`SELECT CONCAT_WS('/', (SELECT GROUP_CONCAT(int_NUMBER_AVAILABLE ORDER BY lg_FAMILLE_ID) FROM t_famille_stock WHERE lg_FAMILLE_ID IN ('${P[0].id}','${P[1].id}') AND lg_EMPLACEMENT_ID = '1'), (SELECT COUNT(*) FROM t_bon_livraison), (SELECT COUNT(*) FROM HMvtProduit WHERE lg_FAMILLE_ID IN ('${P[0].id}','${P[1].id}')))`); const i0 = image();
      const entree = await p.evaluate(() => { let t = ''; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'livrenonfacture') { t = n.get('text'); } }); return t; }); await V.ouvrirMenu(p, 'GESTION DES COMMANDES', entree); await vue(p, 'livrenonfacture');
      await p.locator('.x-tab').filter({ hasText: 'Constats', visible: true }).first().click(); await vue(p, '#lnfConstats #lnfcSaisie'); await p.waitForTimeout(1200);
      const g = q("SELECT CONCAT(lg_GROSSISTE_ID, '\\t', str_LIBELLE) FROM t_grossiste WHERE str_STATUT = 'enable' ORDER BY str_LIBELLE LIMIT 1").split(/\\t|\t/); await p.evaluate((x) => Ext.ComponentQuery.query('#lnfcGrossiste')[0].setValue(x), g[0]);
      const saisir = async (r, t) => { await V.cliquer(p, r); await p.keyboard.press('Control+A'); await p.keyboard.type(t, { delay: 10 }); }; const LIV = MARQUE + '<b id=zzx>L</b>'; await saisir('#lnfcLivreur', LIV); await saisir('#lnfcBl', MARQUE + 'BL');
      for (const x of [P[0], P[0], P[1]]) { await V.cliquer(p, '#lnfcProduit'); await p.keyboard.press('Control+A'); const r = p.waitForResponse((y) => /constats\/produits/.test(y.url()), { timeout: 20000 }); await p.keyboard.type(x.cip, { delay: 10 }); await p.keyboard.press('Enter'); await r; await p.waitForTimeout(700); }
      await p.evaluate(() => { const s = Ext.ComponentQuery.query('#lnfcLignes')[0].getStore(); s.getAt(1).set('quantite', 7); s.getAt(1).set('motif', 'PEREMPTION'); }); let posts = 0; p.on('request', (r) => { if (r.method() === 'POST' && /livre-non-facture\/constats$/.test(r.url())) { posts++; } });
      await p.route('**/livre-non-facture/constats', async (r) => { await new Promise((s) => setTimeout(s, 1200)); await r.continue(); });
      const b = await p.evaluate(() => Ext.ComponentQuery.query('#lnfcEnregistrer')[0].getId()); await p.dblclick('#' + b); await p.waitForTimeout(400);
      const gel = await p.evaluate(() => [Ext.ComponentQuery.query('#lnfcNouveau')[0].isDisabled(), Ext.ComponentQuery.query('#lnfcLivreur')[0].readOnly]); await p.waitForTimeout(2600); await p.unroute('**/livre-non-facture/constats');
      ok('C. Pendant l\'envoi : « Nouveau » et la saisie attendent la réponse', gel[0] === true && gel[1] === true && await p.evaluate(() => !Ext.ComponentQuery.query('#lnfcNouveau')[0].isDisabled()), gel.join());
      const base = q(`SELECT id, CONCAT('CL-', LPAD(numero, 5, '0')), livreur FROM t_constat_livraison WHERE bl_ref = '${MARQUE}BL'`).split(/\r?\n/).map((l) => l.split('\t')); constatId = base[0][0];
      const lignes = () => q(`SELECT GROUP_CONCAT(CONCAT_WS('/', famille_id, quantite, motif) ORDER BY rang) FROM t_constat_livraison_ligne WHERE constat_id = '${constatId}'`);
      ok('C. Même code scanné deux fois : 2 boîtes ; double clic : un seul constat ; base = écran', posts === 1 && base.length === 1 && lignes() === `${P[0].id}/2/LIVRE_NON_FACTURE,${P[1].id}/7/PEREMPTION`, [posts, base.length, lignes()].join(' '));
      ok('C. Balises du livreur affichées telles quelles', await p.evaluate(() => !document.getElementById('zzx')) && base[0][2] === LIV);
      const d = await pdf(p, () => V.cliquer(p, '#lnfcImprimer')); const t = d.texte.replace(/\s+/g, ' ');
      ok('C. PDF en moins de 15 s : numéro, grossiste, produits, quantités, motifs = base', d.ok && d.ms < 15000 && [base[0][1], g[1], P[0].cip, P[1].cip, 'Livré non facturé', 'Périmé', MARQUE + 'BL'].every((x) => t.includes(x)), d.ms + ' ms ' + t.slice(0, 300));
      const lu = (await api('GET', '../api/v1/livre-non-facture/constats/' + constatId)).data; const corps = { id: constatId, version: lu.version, grossisteId: g[0], transmisLe: lu.transmisIso, livreur: 'x', bl: MARQUE + 'BL', lignes: [{ produitId: P[1].id, quantite: 3, motif: 'ABIME' }] };
      const m1 = await api('POST', '../api/v1/livre-non-facture/constats', corps), m2 = await api('POST', '../api/v1/livre-non-facture/constats', corps); ok('C. Correction par un autre poste : première acceptée, version ancienne refusée', m1.success === true && m2.success === false && lignes() === `${P[1].id}/3/ABIME`, JSON.stringify([m1, m2]));
      const vieux = await api('POST', '../api/v1/livre-non-facture/constats/' + constatId + '/annuler', { version: 1 }); ok('C. Annulation depuis une version dépassée : refusée', vieux.success === false && q(`SELECT annule_le IS NULL FROM t_constat_livraison WHERE id = '${constatId}'`) === '1', JSON.stringify(vieux));
      const futur = await api('POST', '../api/v1/livre-non-facture/constats', Object.assign({}, corps, { version: m1.version, transmisLe: '2099-01-01' })); ok('C. Date future refusée', futur.success === false);
      await V.saisir(p, '#lnfConstats textfield', MARQUE).catch(() => {}); await p.evaluate((x) => { const o = Ext.ComponentQuery.query('#lnfConstats')[0]; o.ouvrir(x); }, constatId); await p.waitForTimeout(1200);
      /* seconde relecture de Codex : reponses tardives (ouverture, recherche de produit) */
      await p.route('**/livre-non-facture/constats/' + constatId, async (r) => { await new Promise((s) => setTimeout(s, 1500)); await r.continue(); });
      await p.evaluate((x) => { const o = Ext.ComponentQuery.query('#lnfConstats')[0]; o.ouvrir(x); o.nouveau(); }, constatId); await p.waitForTimeout(2600);
      ok('C. Ouverture tardive : la nouvelle saisie n\'est pas remplacée', await p.evaluate((x) => { const o = Ext.ComponentQuery.query('#lnfConstats')[0]; return o.constat.id !== x && Ext.ComponentQuery.query('#lnfcLignes')[0].getStore().getCount() === 0; }, constatId)); await p.unroute('**/livre-non-facture/constats/' + constatId);
      /* ouverture lente d'un ancien constat, puis enregistrement de la saisie en cours : la reponse tardive ne remplace pas le constat enregistre */
      await p.evaluate(([gr, bl, pr]) => { const o = Ext.ComponentQuery.query('#lnfConstats')[0]; o.nouveau(); o.grossistes.clearFilter(); o.down('#lnfcGrossiste').setValue(gr); o.down('#lnfcBl').setValue(bl); o.lignes.add({ produitId: pr, quantite: 1, motif: 'ABIME' }); }, [g[0], MARQUE + 'BL2', P[0].id]);
      await p.route('**/livre-non-facture/constats/' + constatId, async (r) => { await new Promise((s) => setTimeout(s, 3000)); await r.continue(); });
      await p.evaluate((x) => { const o = Ext.ComponentQuery.query('#lnfConstats')[0]; o.ouvrir(x); o.enregistrer(); }, constatId); const dit = await p.evaluate(() => { const o = Ext.ComponentQuery.query('#lnfConstats')[0]; return [o.down('#lnfcRetour').getEl().dom.innerText, o.down('#lnfcGrossiste').getValue(), o.lignes.getCount(), o.envoi].join('/'); }); await p.waitForTimeout(4500); await p.unroute('**/livre-non-facture/constats/' + constatId);
      const id2 = q(`SELECT id FROM t_constat_livraison WHERE bl_ref = '${MARQUE}BL2'`);
      ok('C. Ouverture lente puis enregistrement réussi : l\'écran garde le constat enregistré', !!id2 && id2 !== constatId && await p.evaluate((x) => { const o = Ext.ComponentQuery.query('#lnfConstats')[0]; return String(o.constat.id) === x && /BL2$/.test(o.down('#lnfcBl').getValue()); }, id2), id2 + ' ' + dit + ' ' + await p.evaluate(() => Ext.ComponentQuery.query('#lnfcRetour')[0].getEl().dom.innerText));
      await p.evaluate(() => Ext.ComponentQuery.query('#lnfConstats')[0].nouveau());
      const prep = await p.evaluate((x) => { const o = Ext.ComponentQuery.query('#lnfConstats')[0], id = o.constat.id; o.envoi = true; o.preparer(null, 'B', []); const r = Ext.ComponentQuery.query('#lnfcBl')[0].getValue() !== 'B' && o.constat.id === id; o.envoi = false; o.majBoutons(); return r; }); ok('C. « À régulariser » pendant un envoi : la saisie n\'est pas remplacée', prep);
      await p.route('**/constats/produits**', async (r) => { await new Promise((s) => setTimeout(s, 1200)); await r.continue(); });
      await p.evaluate((c) => { const o = Ext.ComponentQuery.query('#lnfConstats')[0]; o.chercher(c); o.nouveau(); }, P[0].cip); ok('C. La recherche abandonnée ne bloque pas la saisie suivante', await p.evaluate(() => Ext.ComponentQuery.query('#lnfConstats')[0].recherches === 0)); await p.waitForTimeout(2200);
      ok('C. Recherche tardive : aucun produit ajouté à la saisie suivante', await p.evaluate(() => Ext.ComponentQuery.query('#lnfcLignes')[0].getStore().getCount() === 0)); await p.unroute('**/constats/produits**');
      await p.evaluate((x) => Ext.ComponentQuery.query('#lnfConstats')[0].ouvrir(x), constatId); await p.waitForTimeout(1200);
      const an = await p.evaluate(() => Ext.ComponentQuery.query('#lnfcAnnuler')[0].getId()); await p.click('#' + an); await p.waitForTimeout(500); const avant = q(`SELECT annule_le IS NULL FROM t_constat_livraison WHERE id = '${constatId}'`); await p.click('#' + an); await p.waitForTimeout(1500);
      ok('C. Annulation : confirmée dans le bouton, tracée, constat gardé ; plus de modification', avant === '1' && q(`SELECT annule_le IS NOT NULL AND annule_par = '${ADMIN}' FROM t_constat_livraison WHERE id = '${constatId}'`) === '1' && (await api('POST', '../api/v1/livre-non-facture/constats', Object.assign({}, corps, { version: m1.version }))).success === false);
      await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(700); const e6 = await p.evaluate(() => ['lnfcEnregistrer', 'lnfcImprimer', 'lnfcAnnuler', 'lnfcNouveau', 'lnfcProduit'].filter((x) => { const r = Ext.ComponentQuery.query('#' + x)[0].getEl().dom.getBoundingClientRect(); return !(r.width > 20 && r.right <= innerWidth && r.bottom <= innerHeight && r.top >= 0); })); ok('C. 1280x600 : boutons et champ produit entiers', e6.length === 0, e6.join()); await p.setViewportSize({ width: 1500, height: 900 });
      ok('C. Bilan : stock, bons de livraison et mouvements inchangés', image() === i0, i0 + ' → ' + image());
    }
    /* ------------------------------------------------ D ------------------------------------------------ */
    if (SEUL.includes('D')) {
      const { p, api } = sess; await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('ticketzmanager', 'Ticket Z', '')); await vue(p, 'ticketzmanager #afficher');
      const jour = q("SELECT DATE_FORMAT(MAX(dt_UPDATED), '%Y-%m-%d') FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND dt_UPDATED < CURDATE()"); await p.evaluate((j) => { const c = Ext.ComponentQuery.query('ticketzmanager')[0]; ['dtStart', 'dtEnd'].forEach((x) => c.down('#' + x).setValue(Ext.Date.parse(j, 'Y-m-d'))); }, jour);
      const r = p.waitForResponse((x) => /fetch-tickez/.test(x.url()), { timeout: 60000 }); await V.cliquer(p, 'ticketzmanager #afficher'); await r; await p.waitForTimeout(1000); const ecran = await p.evaluate(() => Ext.ComponentQuery.query('ticketzmanager #recap')[0].getEl().dom.innerText);
      const d = await pdf(p, () => V.cliquer(p, 'ticketzmanager #apercu')); const mont = (ecran.match(/\d[\d\s  ]*\d(?=\D|$)/g) || []).map(chiffres).filter((x) => x.length >= 4 && !/^\d{8}$/.test(x)); const dansPdf = new Set((d.texte.match(/\d[\d  ]*\d/g) || []).map(chiffres)); const manque = mont.filter((x) => !dansPdf.has(x));
      ok('D. Aperçu en PDF, moins de 15 s ; chaque montant affiché est dans le PDF', d.ok && d.ms < 15000 && mont.length > 0 && manque.length === 0, `${jour} ${d.ms} ms, ${mont.length} montants, manquants : ${manque.slice(0, 8).join()}`);
      const o = (await api('GET', '../api/v1/officine/infos')); const o1 = o.data && !Array.isArray(o.data) ? o.data : (o.data || o.liste || [o])[0]; ok('D. Fiche de l\'officine : champ des numéros du titulaire rendu', !!o1 && 'str_PHONES_TITULAIRE' in o1, Object.keys(o1 || {}).filter((k) => /PHONE/.test(k)).join());
    }
    /* ------------------------------------------------ E ------------------------------------------------ */
    if (SEUL.includes('E')) {
      const { p } = sess; exec(`UPDATE t_famille SET str_STATUT = 'disable' WHERE lg_FAMILLE_ID IN ('${P[0].id}','${P[1].id}')`); exec(`UPDATE t_famille_stock SET int_NUMBER_AVAILABLE = 0 WHERE lg_FAMILLE_ID = '${P[1].id}' AND lg_EMPLACEMENT_ID = '1'`);
      await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('familledisablemanager', 'Articles désactivés', '')); await vue(p, 'familledisablemanager #stock'); await p.waitForTimeout(1500);
      const choix = await p.evaluate(() => { const c = Ext.ComponentQuery.query('familledisablemanager #stock')[0]; return c.getStore().getRange().map((r) => [r.get(c.valueField), r.get(c.displayField)]); }); const res = {};
      for (const [v, l] of choix) { await p.evaluate((x) => Ext.ComponentQuery.query('familledisablemanager #stock')[0].setValue(x), v); const a = p.waitForResponse((x) => /desactives/.test(x.url()), { timeout: 20000 }).catch(() => null); await V.cliquer(p, 'familledisablemanager #rechercher'); await a; await p.waitForTimeout(700);
        res[l] = await p.evaluate(() => Ext.ComponentQuery.query('familledisablemanager gridpanel')[0].getStore().getTotalCount()); }
      const n = (c) => Number(q(`SELECT COUNT(DISTINCT f.lg_FAMILLE_ID) FROM t_famille f JOIN t_famille_grossiste fg ON fg.lg_FAMILLE_ID = f.lg_FAMILLE_ID JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' WHERE f.str_STATUT = 'disable' ${c}`)); const vals = Object.values(res);
      ok('E. Filtre de stock : tout = avec + sans ; avec stock = base', vals.length >= 3 && Object.entries(res).some(([k, x]) => /avec|en stock|>/i.test(k) && x === n('AND s.int_NUMBER_AVAILABLE > 0')) && Math.max(...vals) >= n(''), JSON.stringify([res, n(''), n('AND s.int_NUMBER_AVAILABLE > 0')]));
      const avec = choix.find(([, l]) => /avec|en stock|>/i.test(l)); await p.evaluate((x) => Ext.ComponentQuery.query('familledisablemanager #stock')[0].setValue(x), avec[0]); await V.cliquer(p, 'familledisablemanager #rechercher'); await p.waitForTimeout(1200);
      const d = await pdf(p, () => V.cliquer(p, 'familledisablemanager #imprimer')); ok('E. PDF filtré : le produit en stock y est, l\'autre non, moins de 15 s', d.ok && d.ms < 15000 && d.texte.includes(P[0].cip) && !d.texte.includes(P[1].cip), d.ms + ' ms ' + d.texte.slice(0, 200));
      const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), V.cliquer(p, 'familledisablemanager #exporter')]); const f = await dl.path(); const x = execFileSync('python', ['-X', 'utf8', '-c', 'import sys,io,openpyxl;w=openpyxl.load_workbook(io.BytesIO(open(sys.argv[1],"rb").read()));print([[c for c in r] for s in w for r in s.iter_rows(values_only=True)])', f], { encoding: 'utf8', maxBuffer: 1 << 27 }); ok('E. Excel filtré : mêmes produits que le PDF', x.includes(P[0].cip) && !x.includes(P[1].cip), x.slice(0, 200));
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0 && sess.erreurs.length === 0, erreurs.concat(sess.erreurs).join(' | '));
  } catch (e) { await sess.p.screenshot({ path: (process.env.TEMP || '.') + '/suite-2712-echec.png' }).catch(() => {}); ok('Parcours sans exception', false, e.stack); } finally {
    exec('SET FOREIGN_KEY_CHECKS=0; REPLACE INTO t_officine SELECT * FROM zze2e_officine; DROP TABLE zze2e_officine');
    remettreDroits(); exec(`DELETE FROM ticket_edition WHERE id LIKE '${MARQUE}-T%'`); exec(`UPDATE t_famille SET str_STATUT = 'enable' WHERE lg_FAMILLE_ID IN ('${P[0].id}','${P[1].id}')`); exec(`UPDATE t_officine SET str_PHONES_TITULAIRE = NULLIF('${titulaire0}', '') WHERE lg_OFFICINE_ID = '1'`);
    if (SEUL.includes('C')) { exec(`DELETE l FROM t_constat_livraison_ligne l JOIN t_constat_livraison c ON c.id = l.constat_id WHERE c.bl_ref = '${MARQUE}BL2'; DELETE FROM t_constat_livraison WHERE bl_ref = '${MARQUE}BL2'`); }
    if (constatId) { exec(`DELETE FROM t_constat_livraison_ligne WHERE constat_id = '${constatId}'; DELETE FROM t_constat_livraison WHERE id = '${constatId}'`); }
    await sess.b.close(); A.nettoyer();
  }
  process.exit(A.bilan() ? 1 : 0);
})();
