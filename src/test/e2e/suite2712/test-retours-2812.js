/* RETOURS DU 28/12 SUR LA VERSION D'ESSAI : ECRANS REELS, RAPPROCHEMENT ET BILAN.
 *
 *  A. accueil : bulle « Nouvelle vente » a gauche, entiere, sur aucune tuile, a 1280x600 et 1920x1080 ; rien dans l'en-tete ;
 *     bulle d'acces rapides nettement au-dessus de la pastille des sondes, grossie au survol ;
 *  B. reimpressions : nombre du bouton = ecran = base ; filtre par utilisateur (chacun, puis tous) ; PDF et Excel = liste
 *     filtree ; alerte du tableau de bord = base du jour ; sans le droit : ni alerte, ni PDF, ni Excel ;
 *  C. ruptures : fenetre, liste nouvelle, « continuer » ou « nouvelle » a la reouverture, base = fenetre = PDF de la ligne ;
 *     retrait ; liste supprimee entre-temps : dite en clair, rien de perdu ni recree en silence ; liste d'un autre
 *     grossiste refusee ;
 *  D. constats : retour partiel puis total, etat et filtre = base ; correction qui perdrait un retour refusee, les autres le
 *     gardent ; bornes ; bilan : stock et mouvements inchanges ;
 *  E. BL a TVA incoherente : quatre bons (faux, juste, garde avec raison, faux mais ancien) : bouton, alerte et taches
 *     donnent les memes ; tache « Fait » : raison et auteur en base, le bon sort partout ; TVA changee : refus.
 * Donnees marquees ZZE2E, retirees ; droits remis. PARTIES=ABCDE pour n'en jouer qu'une partie.
 */
const fs = require('fs'); const os = require('os'); const path = require('path'); const { execFileSync, spawn } = require('child_process');
const ENV_E2E = require('../outils/poste'); const A = require('../audits/commun'); const V = require('../outils/vues');
const { ok, q, exec, MARQUE, ADMIN } = A;
const SEUL = process.env.PARTIES || 'ABCDE', SUF = String(Date.now()).slice(-6), M = 'ZZE2ER' + SUF, DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
const lignes = (s) => { const t = q(s); return t ? t.split(/\r?\n/).map((l) => l.split(/\\t|\t/)) : []; };
const ROLE = q(`SELECT lg_ROLE_ID FROM t_role_user WHERE lg_USER_ID = '${ADMIN}' LIMIT 1`);
const texte = (corps, ext) => { const f = path.join(os.tmpdir(), 'retours2812-' + process.pid + ext); fs.writeFileSync(f, corps);
  try { return ext === '.pdf' ? execFileSync('pdftotext', ['-layout', '-enc', 'UTF-8', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 27 })
    : execFileSync('python', ['-X', 'utf8', '-c', 'import sys,json,openpyxl,xlrd\nb=open(sys.argv[1],"rb")\nn=b.read(2)==b"PK"\nb.seek(0)\nr=openpyxl.load_workbook(b).active.iter_rows(values_only=True) if n else (lambda t:[t.row_values(i) for i in range(t.nrows)])(xlrd.open_workbook(file_contents=b.read()).sheet_by_index(0))\nprint(json.dumps([[str(c) if c is not None else "" for c in x] for x in r]))', f], { encoding: 'utf8', maxBuffer: 1 << 27 }); } finally { fs.unlinkSync(f); } };
const chiffres = (s) => Number(String(s).replace(/[^\d-]/g, ''));
const G = lignes(`SELECT f.lg_GROSSISTE_ID, g.str_LIBELLE FROM t_famille f JOIN t_grossiste g ON g.lg_GROSSISTE_ID = f.lg_GROSSISTE_ID AND g.str_STATUT = 'enable' JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID
  WHERE f.str_STATUT = 'enable' AND t.int_VALUE = 18 AND f.int_PAF BETWEEN 1500 AND 9000 AND NOT EXISTS (SELECT 1 FROM rupture r WHERE r.origine = 'MANUELLE' AND r.grossisteId = g.lg_GROSSISTE_ID) GROUP BY 1, 2 HAVING COUNT(*) > 3 ORDER BY COUNT(*) DESC LIMIT 1`)[0];
const P = lignes(`SELECT f.lg_FAMILLE_ID, f.int_CIP, f.str_NAME, f.int_PAF, f.int_PRICE FROM t_famille f JOIN t_code_tva t ON t.lg_CODE_TVA_ID = f.lg_CODE_TVA_ID JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1' AND s.str_STATUT = 'enable'
  WHERE f.str_STATUT = 'enable' AND t.int_VALUE = 18 AND f.int_PAF BETWEEN 1500 AND 9000 AND f.lg_GROSSISTE_ID = '${G[0]}' AND f.int_CIP REGEXP '^[0-9]{6,8}$' GROUP BY 1 ORDER BY f.lg_FAMILLE_ID LIMIT 3`).map((x) => ({ id: x[0], cip: x[1], nom: x[2], paf: +x[3], prix: +x[4] }));
const image = () => q(`SELECT CONCAT_WS('/', (SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER_AVAILABLE) ORDER BY 1) FROM t_famille_stock WHERE lg_FAMILLE_ID IN ('${P.map((x) => x.id).join("','")}')), (SELECT COUNT(*) FROM HMvtProduit WHERE createdAt >= '${DEBUT}'), (SELECT COUNT(*) FROM t_order))`);
const BL = { FAUX: { tva: 100, jours: 1 }, JUSTE: { tva: null, jours: 2 }, GARDE: { tva: 200, jours: 3, motif: 'essai' }, ANCIEN: { tva: 300, jours: 45 } };
const ht = P.reduce((s, x, i) => s + (i + 2) * x.paf, 0), juste = Math.round(ht * 0.18), idBl = (k) => M + k;
function creerBl() {
  for (const k of Object.keys(BL)) {
    const b = BL[k], tva = b.tva === null ? juste : b.tva, le = `NOW() - INTERVAL ${b.jours} DAY`;
    exec(`INSERT INTO t_order (lg_ORDER_ID, str_REF_ORDER, int_LINE, lg_GROSSISTE_ID, lg_USER_ID, str_STATUT, dt_CREATED, dt_UPDATED, int_PRICE, recu, direct_import) VALUES ('${idBl(k)}', '${idBl(k)}', 3, '${G[0]}', '${ADMIN}', 'is_Closed', ${le}, ${le}, ${ht}, 0, 0);
      INSERT INTO t_bon_livraison (lg_BON_LIVRAISON_ID, str_REF_LIVRAISON, dt_DATE_LIVRAISON, int_MHT, int_TVA, int_HTTC, lg_ORDER_ID, str_STATUT, dt_CREATED, dt_UPDATED, lg_USER_ID) VALUES ('${idBl(k)}', '${idBl(k)}', DATE(${le}), ${ht}, ${tva}, ${ht + tva}, '${idBl(k)}', 'is_Closed', ${le}, ${le}, '${ADMIN}');`
      + P.map((x, i) => `INSERT INTO t_bon_livraison_detail (lg_BON_LIVRAISON_DETAIL, lg_GROSSISTE_ID, lg_FAMILLE_ID, lg_BON_LIVRAISON_ID, int_QTE_CMDE, int_QTE_UG, int_QTE_RECUE, int_PRIX_REFERENCE, int_PRIX_VENTE, int_PAF, int_PA_REEL, str_STATUT, dt_CREATED, dt_UPDATED, int_QTE_MANQUANT, int_QTE_RETURN, int_INITSTOCK, lg_ZONE_GEO_ID)
        VALUES ('${idBl(k)}-${i}', '${G[0]}', '${x.id}', '${idBl(k)}', ${i + 2}, 0, ${i + 2}, ${x.prix}, ${x.prix}, ${x.paf}, ${x.paf}, 'is_Closed', ${le}, ${le}, 0, 0, 0, '1');`).join('')
      + (b.motif ? `INSERT INTO t_bl_tva_controle (bl_id, tva_saisie, tva_attendue, motif, user_id, created_at) VALUES ('${idBl(k)}', ${tva}, ${juste}, '${b.motif}', '${ADMIN}', NOW());` : ''));
  }
}
const retires = [];
const retirerDroit = (d) => lignes(`SELECT rp.lg_ROLE_PRIVILEGE FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE p.str_NAME = '${d}' AND rp.lg_ROLE_ID IN (SELECT lg_ROLE_ID FROM t_role_user WHERE lg_USER_ID = '${ADMIN}')`).forEach(([id]) => { const t = 'zze2e_r2812_' + retires.length;
  exec(`DROP TABLE IF EXISTS ${t}; CREATE TABLE ${t} AS SELECT * FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${id}'; DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${id}'`); retires.push(t); });
const remettre = () => { while (retires.length) { const t = retires.pop(); exec(`INSERT IGNORE INTO t_role_privelege SELECT * FROM ${t}; DROP TABLE ${t}`); } };
function nettoyer() {
  remettre();
  exec(`DELETE FROM ticket_edition WHERE id LIKE '${M}%';
    DELETE d FROM rupture_detail d JOIN rupture r ON r.id = d.ruptureId WHERE r.origine = 'MANUELLE' AND d.saisiPar = '${ADMIN}' AND d.dtSaisie >= '${DEBUT}' AND r.grossisteId = '${G[0]}';
    DELETE FROM rupture WHERE origine = 'MANUELLE' AND grossisteId = '${G[0]}' AND dtCreated >= DATE('${DEBUT}') AND id NOT IN (SELECT ruptureId FROM rupture_detail WHERE ruptureId IS NOT NULL);
    DELETE l FROM t_constat_livraison_ligne l JOIN t_constat_livraison c ON c.id = l.constat_id WHERE c.bl_ref = '${M}'; DELETE FROM t_constat_livraison WHERE bl_ref = '${M}';
    DELETE FROM t_bl_tva_controle WHERE bl_id LIKE '${M}%'; DELETE FROM t_bon_livraison_detail WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'; DELETE FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '${M}%'; DELETE FROM t_order WHERE lg_ORDER_ID LIKE '${M}%';
    DELETE FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND str_DESCRIPTION LIKE '%${M}%';`);
}

(async () => {
  let sess = await A.connecter(); const { p, api, erreurs } = sess;
  const vue = (r) => p.waitForFunction((x) => Ext.ComponentQuery.query(x).some((c) => c.isVisible(true)), r, { timeout: 60000 });
  const binaire = async (url) => { const t0 = Date.now(); const r = await p.context().request.get(new URL(url, p.url()).href); return { http: r.status(), type: r.headers()['content-type'] || '', corps: await r.body(), ms: Date.now() - t0 }; };
  const capture = (n) => p.screenshot({ path: path.join(process.env.CAPTURES || os.tmpdir(), 'retours2812-' + n + '.png') }).catch(() => {});
  const partie = async (l, f) => { if (!SEUL.includes(l)) { return; } try { await f(); } catch (e) { await capture('echec-' + l); ok(l + '. Parcours sans exception', false, e.stack.slice(0, 600)); } };
  ok('Précondition : trois produits à 18 % d\'un même grossiste', P.length === 3, G && G[1]);
  const i0 = image();
  try {
    await partie('A', async () => {
      for (const [w, h] of [[1280, 600], [1920, 1080]]) {
        await p.setViewportSize({ width: w, height: h }); await p.click('.hdr-brand');
        await p.waitForSelector('.mt-bulle-vente:not(.mt-bulle-cachee)', { timeout: 30000 }); await p.waitForTimeout(2500);
        const g = await p.evaluate(() => { const b = document.querySelector('.mt-bulle-vente'), r = b.getBoundingClientRect(); const sur = [...document.querySelectorAll('.prestige-metro .mt-tuile, .prestige-metro .mt-bulle:not(.mt-bulle-vente)')].filter((t) => { const x = t.getBoundingClientRect(); return x.width && !(x.right <= r.left || x.left >= r.right || x.bottom <= r.top || x.top >= r.bottom); }).length;
          const d = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { sur, dans: r.left >= 0 && r.top >= 0 && r.right <= innerWidth / 2 && r.bottom <= innerHeight, clic: b.contains(d), texte: b.textContent, entete: !!document.querySelector('.hdr-vente') }; });
        ok(`A. ${w}x${h} : bulle « Nouvelle vente » à gauche, entière, sur aucune tuile ; rien dans l'en-tête`, g.sur === 0 && g.dans && g.clic && g.texte === 'Nouvelle vente' && !g.entete, JSON.stringify(g)); await capture('accueil-' + w);
      }
      await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(1200); await p.evaluate(() => localStorage.removeItem('prestige-bulle-vente'));
      await p.click('.mt-bulle-vente', { force: true }); await vue('doventemanager #contenu'); await p.waitForSelector('#bulle-acces-rapides', { timeout: 20000 }); await p.waitForTimeout(1800);
      const rect = () => p.evaluate(() => { const r = document.querySelector('#bulle-acces-rapides .par-bouton').getBoundingClientRect(); return { l: r.width, x: r.left + r.width / 2, y: r.top + r.height / 2, bas: r.bottom, haut: r.top, h: innerHeight }; });
      const r0 = await rect(); await p.mouse.move(r0.x, r0.y); await p.waitForTimeout(500); const r1 = await rect(); await capture('acces-rapides'); await p.mouse.move(600, 200);
      ok('A. Accès rapides : au moins 50 points au-dessus du bas (pastille des sondes dessous), grossi au survol, toujours à l\'écran', r0.h - r0.bas >= 50 && r1.l > r0.l * 1.12 && r1.haut >= 0 && r1.bas <= r1.h, JSON.stringify([r0, r1]));
    });
    await partie('B', async () => {
      const v = lignes(`SELECT p.lg_PREENREGISTREMENT_ID, p.str_REF FROM t_preenregistrement p JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID AND u.lg_EMPLACEMENT_ID = '1' WHERE p.str_STATUT = 'is_Closed' AND p.dt_UPDATED < CURDATE() ORDER BY p.dt_UPDATED DESC LIMIT 3`);
      const u = lignes("SELECT lg_USER_ID, TRIM(CONCAT_WS(' ', str_FIRST_NAME, str_LAST_NAME)) FROM t_user WHERE lg_EMPLACEMENT_ID = '1' AND str_STATUT = 'enable' ORDER BY lg_USER_ID LIMIT 2");
      const alerte0 = (await api('GET', '../api/v1/tableau-bord/alertes?frais=1')).reimpressions; let n = 0;
      [[0, 0, 3], [0, 1, 1], [1, 1, 2], [1, 2, 1]].forEach(([a, b, k]) => { for (let i = 0; i < k; i++) { n++; exec(`INSERT INTO ticket_edition (id, document, document_id, type, user_id, created_at) VALUES ('${M}-${n}', 'VENTE', '${v[b][0]}', 'DUPLICATA', '${u[a][0]}', NOW() - INTERVAL ${n} SECOND)`); } });
      const enBase = (id) => Number(q(`SELECT COUNT(*) FROM ticket_edition WHERE type = 'DUPLICATA' AND document = 'VENTE' AND created_at >= CURDATE()${id ? ` AND user_id = '${id}'` : ''}`));
      const alerte = (await api('GET', '../api/v1/tableau-bord/alertes?frais=1')).reimpressions;
      ok('B. Alerte du tableau de bord : réimpressions du jour = base, plus les sept du test', alerte && alerte0 && alerte.nombre === enBase() && alerte.nombre === alerte0.nombre + 7, JSON.stringify([alerte0, alerte, enBase()]));
      await V.ouvrirEcran(p, 'SERVICE CLIENT', 'Vente terminées', 'ventemanager'); await vue('ventemanager #controleReimpressions');
      await p.waitForFunction(() => /\(/.test(Ext.ComponentQuery.query('ventemanager #controleReimpressions')[0].getText()), null, { timeout: 20000 });
      ok('B. Bouton « Réimpressions » : nombre du jour = base', chiffres((await p.evaluate(() => Ext.ComponentQuery.query('ventemanager #controleReimpressions')[0].getText())).replace(/<[^>]*>/g, '')) === enBase());
      await V.cliquer(p, 'ventemanager #controleReimpressions'); await vue('controlereimpressions #parVente'); await p.waitForTimeout(2000);
      const lire = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('controlereimpressions')[0]; const f = (g) => w.down('#' + g).getStore().getRange().map((r) => r.data); return { u: f('parUtilisateur'), v: f('parVente'), pdf: w.adresse('pdf'), excel: w.adresse('excel') }; });
      const tous = await lire(); ok('B. Sans filtre : total des deux grilles = base', tous.u.reduce((s, x) => s + x.reimpressions, 0) === enBase() && tous.v.reduce((s, x) => s + x.fois, 0) === enBase());
      for (const [id, nom] of u) {
        await V.cliquer(p, 'controlereimpressions #auteur'); await p.locator('.x-boundlist-item').filter({ visible: true }).filter({ hasText: nom }).first().click(); await p.waitForTimeout(1800);
        const l = await lire(); const t = texte((await binaire(l.pdf)).corps, '.pdf'); const x = JSON.parse(texte((await binaire(l.excel)).corps, '.xls')); const refs = l.v.map((y) => y.reference);
        const entete = x.findIndex((r) => r.includes('Fois')), col = x[entete].indexOf('Fois'), corps = x.slice(entete + 1).filter((r) => /^\d+(\.0)?$/.test(r[col]) && r[0] && !/total/i.test(r[0]));
        ok(`B. Filtre « utilisateur » : écran = base = PDF = Excel (${l.v.length} ventes)`, l.u.length === 1 && l.u[0].userId === id && l.v.reduce((s, y) => s + y.fois, 0) === enBase(id) && refs.every((r) => t.includes(r)) && corps.length === refs.length && corps.every((r) => refs.includes(r[0])) && corps.reduce((s, r) => s + Number(r[col]), 0) === enBase(id), JSON.stringify([enBase(id), refs, corps.length]));
      }
      /* ligne choisie dans la premiere grille : les ventes en dessous et les exports suivent */
      await V.cliquer(p, 'controlereimpressions #auteur'); await p.locator('.x-boundlist-item').filter({ visible: true }).filter({ hasText: 'Tous les utilisateurs' }).first().click(); await p.waitForTimeout(1800);
      const n0 = await p.evaluate((x) => { const g = Ext.ComponentQuery.query('controlereimpressions #parUtilisateur')[0], n = g.getView().getNode(g.getStore().findExact('userId', x)); n.id = 'zz-auteur'; return n.id; }, u[1][0]); await p.click('#' + n0); await p.waitForTimeout(1800);
      const lc = await lire(), xc = JSON.parse(texte((await binaire(lc.excel)).corps, '.xls')), ec = xc.findIndex((r) => r.includes('Fois')); const somme = xc.slice(ec + 1).filter((r) => lc.v.some((y) => y.reference === r[0])).reduce((s, r) => s + Number(r[xc[ec].indexOf('Fois')]), 0);
      const pc = texte((await binaire(lc.pdf)).corps, '.pdf'), autres = tous.v.map((y) => y.reference).filter((r) => !lc.v.some((y) => y.reference === r));
      ok('B. Utilisateur choisi dans la grille : PDF = ventes affichées, aucune autre', lc.v.every((y) => pc.includes(y.reference)) && !autres.some((r) => pc.includes(r)), autres.join());
      ok('B. Utilisateur choisi dans la grille : Excel = ventes affichées', !xc.some((r) => autres.includes(r[0])) && somme === enBase(u[1][0]) && lc.v.reduce((s, y) => s + y.fois, 0) === somme, somme + ' / ' + enBase(u[1][0]));
      await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(700); await capture('reimpressions');
      const geo = await p.evaluate(() => { const w = Ext.ComponentQuery.query('controlereimpressions')[0], f = w.el.dom.getBoundingClientRect(); return ['auteur', 'imprimerListe', 'exporterListe', 'rechercher'].map((i) => { const r = w.down('#' + i).el.dom.getBoundingClientRect(); return r.width > 20 && r.left >= f.left && r.right <= f.right; }); });
      ok('B. 1280x600 : filtre, Imprimer et Excel entiers dans la fenêtre', geo.every(Boolean), geo.join());
      const d = await binaire(tous.pdf); ok('B. PDF de la période en moins de 15 s', d.http === 200 && /pdf/.test(d.type) && d.ms < 15000, d.ms + ' ms'); await V.cliquer(p, 'controlereimpressions #fermer');
      retirerDroit('P_CONTROLE_DUPLICATAS'); const s2 = await A.connecter();
      const sans = await s2.api('GET', '../api/v1/tableau-bord/alertes?frais=1'); const c = s2.p.context().request, base = s2.p.url();
      const codes = []; for (const f of ['pdf', 'excel']) { codes.push((await c.get(new URL(tous[f], base).href)).status()); }
      ok('B. Sans le droit : ni alerte, ni PDF, ni Excel', !sans.reimpressions && codes.join() === '403,403', codes.join()); await s2.b.close(); remettre();
    });
    await partie('C', async () => {
      const S = 'saisierupture'; await p.setViewportSize({ width: 1280, height: 600 });
      const entree = await p.evaluate(() => { let t = ''; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'i_order_manager') { t = n.get('text'); } }); return t; });
      await V.ouvrirMenu(p, await V.menuParent(p, 'i_order_manager'), entree); await vue('commandesencours #cecSaisirRupture'); await p.waitForTimeout(1500); await V.cliquer(p, 'commandesencours #cecSaisirRupture'); await vue(S); await p.waitForTimeout(900);
      const grossiste = async () => { await V.cliquer(p, S + ' #srGrossiste'); await p.keyboard.press('Control+A'); await p.keyboard.type(G[1], { delay: 30 }); await p.locator('.x-boundlist-item').filter({ visible: true }).filter({ hasText: G[1] }).first().click({ timeout: 20000 });
        await p.waitForFunction((s) => { const f = Ext.ComponentQuery.query(s)[0]; return !f.down('#srLigne').disabled || f.down('#srChoix').isVisible(); }, S, { timeout: 20000 }); await p.waitForTimeout(500); };
      const ajouter = async (x, n, note) => { await V.cliquer(p, S + ' #srProduit'); await p.keyboard.press('Control+A'); await p.keyboard.type(x.cip, { delay: 40 }); await p.locator('.x-boundlist-item').filter({ visible: true }).filter({ hasText: x.cip }).first().click({ timeout: 20000 }); await p.waitForTimeout(500);
        await V.saisir(p, S + ' #srQuantite', String(n)); await V.saisir(p, S + ' #srCommentaire', note); const r = p.waitForResponse((y) => /rupture\/manuelle$/.test(y.url()), { timeout: 20000 }); await p.keyboard.press('Enter'); const o = await (await r).json(); await p.waitForTimeout(1200); return o; };
      const enBase = () => lignes(`SELECT r.id, r.reference, d.produitId, d.qty, d.prixAchat, d.id FROM rupture r JOIN rupture_detail d ON d.ruptureId = r.id WHERE r.origine = 'MANUELLE' AND r.grossisteId = '${G[0]}' AND d.dtSaisie >= '${DEBUT}' ORDER BY r.reference, d.dtSaisie`);
      const fen = () => p.evaluate((s) => { const f = Ext.ComponentQuery.query(s)[0]; return { l: f.lignes.getRange().map((r) => [r.get('produitId'), r.get('quantite'), r.get('montant')]), liste: f.liste && f.liste.reference, choix: f.down('#srChoix').isVisible(), total: f.down('#srTotal').el.dom.textContent, date: f.down('#srDate').disabled }; }, S);
      await grossiste(); ok('C. Grossiste sans liste : saisie ouverte aussitôt, sans question', (await fen()).choix === false);
      await ajouter(P[0], 4, 'note & <i>x</i>'); await ajouter(P[1], 11, ''); let b = enBase(), f1 = await fen(); await capture('rupture-fenetre');
      ok('C. Deux produits : une seule liste, fenêtre = base, total exact, date figée', b.length === 2 && b[0][0] === b[1][0] && f1.liste === b[0][1] && f1.l.length === 2 && b.every((x) => f1.l.some((y) => y[0] === x[2] && y[1] === Number(x[3]) && y[2] === x[3] * x[4])) && chiffres(f1.total.split('achat')[1]) === b.reduce((s, x) => s + x[3] * x[4], 0) && f1.date, JSON.stringify([f1, b]));
      const rouvrir = async () => { await V.cliquer(p, S + ' #srFermer'); await p.waitForTimeout(900); await V.cliquer(p, 'rupturepharma #saisirRupture'); await vue(S); await p.waitForTimeout(900); await grossiste(); };
      await rouvrir(); const f2 = await fen(); await capture('rupture-choix'); await V.cliquer(p, S + ' #srContinuer'); await p.waitForTimeout(900); const f3 = await fen();
      ok('C. Grossiste avec une liste : question dans la fenêtre ; « Continuer » reprend les deux produits', f2.choix && f2.l.length === 0 && f3.liste === b[0][1] && f3.l.length === 2, JSON.stringify([f2, f3]));
      await ajouter(P[0], 9, 'corrigé'); await ajouter(P[2], 5, ''); b = enBase(); ok('C. Liste continuée : produit déjà présent mis à jour, le nouveau ajouté, toujours une liste', b.length === 3 && new Set(b.map((x) => x[0])).size === 1 && b.find((x) => x[2] === P[0].id)[3] === '9', JSON.stringify(b));
      await rouvrir(); await V.cliquer(p, S + ' #srNouvelle'); await p.waitForTimeout(500); await ajouter(P[1], 2, ''); b = enBase(); const listes = [...new Set(b.map((x) => x[1]))];
      ok('C. « Créer une nouvelle liste » : seconde liste le même jour, la première intacte', listes.length === 2 && b.filter((x) => x[1] === listes[0]).length === 3 && b.filter((x) => x[1] === listes[1]).length === 1, JSON.stringify(b.map((x) => x.slice(1, 4))));
      /* relecture de Codex : reponses tardives */
      await rouvrir(); await p.route(/\/contenu(\?|$)/, async (r) => { await new Promise((f) => setTimeout(f, 4000)); await r.continue(); });
      const tard = p.waitForResponse((r) => /\/contenu(\?|$)/.test(r.url()), { timeout: 20000 }); await V.cliquer(p, S + ' #srContinuer'); await p.evaluate((s) => Ext.ComponentQuery.query(s)[0].nouvelle(), S); const recue = (await tard).ok(); await p.waitForTimeout(800); await p.unroute(/\/contenu(\?|$)/);
      ok('C. « Continuer » puis « Nouvelle » avant la réponse : la nouvelle liste reste', recue && (await fen()).liste === null);
      await rouvrir(); await p.evaluate(([s, x]) => { const f = Ext.ComponentQuery.query(s)[0]; f.down('#srListe').setValue(x); f.continuer(x); }, [S, b.find((x) => x[1] === listes[1])[0]]); await p.waitForTimeout(900);
      const croix = p.locator('.x-window:visible .x-grid-row .x-action-col-icon').first(); await croix.click(); await p.waitForTimeout(500); const avant = enBase().length; await p.locator('.prestige-confirmer-icone').first().click(); await p.waitForTimeout(1500);
      ok('C. Retrait : confirmé dans la ligne ; dernière ligne retirée, la liste disparaît', avant === 4 && enBase().length === 3 && (await fen()).liste === null);
      const [r1] = b, autre = q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_STATUT = 'enable' AND lg_GROSSISTE_ID <> '${G[0]}' LIMIT 1`), jour = q('SELECT CURDATE()');
      await rouvrir(); await V.cliquer(p, S + ' #srContinuer'); await p.waitForTimeout(1200); const pleine = (await fen()).l.length;
      await p.route(/\/rupture\/manuelle\/ligne\//, async (r) => { await new Promise((f) => setTimeout(f, 1500)); await r.continue(); }); const parti = p.waitForResponse((r) => /manuelle\/ligne\//.test(r.url()), { timeout: 20000 });
      await p.evaluate(([s, x]) => { const f = Ext.ComponentQuery.query(s)[0]; f.retirer(f.lignes.getAt(f.lignes.findExact('produitId', x))); f.nouvelle(); }, [S, P[2].id]); await parti; await p.waitForTimeout(1200); await p.unroute(/\/rupture\/manuelle\/ligne\//); const ft = await fen();
      ok('C. Retrait en route puis autre liste : la fenêtre reste sur la nouvelle, la ligne est bien retirée', pleine === 3 && ft.liste === null && ft.l.length === 0 && enBase().length === 2, JSON.stringify([pleine, ft]));
      await api('POST', '../api/v1/rupture/manuelle', { produitId: P[2].id, grossisteId: G[0], date: jour, quantite: 5, ruptureId: r1[0] });
      const mauvais = await api('POST', '../api/v1/rupture/manuelle', { produitId: P[0].id, grossisteId: autre, date: jour, quantite: 1, ruptureId: r1[0] }), perdue = await api('POST', '../api/v1/rupture/manuelle', { produitId: P[0].id, grossisteId: G[0], date: jour, quantite: 1, ruptureId: 'inconnue' });
      ok('C. Liste d\'un autre grossiste, liste supprimée entre-temps : refus en clair, rien d\'écrit', mauvais.success === false && perdue.success === false && perdue.listeAbsente === true && enBase().length === 3, JSON.stringify([mauvais.msg, perdue.msg]));
      await V.cliquer(p, S + ' #srFermer'); await p.waitForTimeout(1200); await p.waitForFunction((r) => Ext.ComponentQuery.query('#grilleRuptures')[0].getStore().findExact('reference', r) >= 0, r1[1], { timeout: 20000 });
      const icone = await p.evaluate((r) => { const g = Ext.ComponentQuery.query('#grilleRuptures')[0]; const i = g.getView().getNode(g.getStore().findExact('reference', r)).querySelector('[data-qtip="Imprimer cette rupture"]'); i.id = 'zz-imp'; return !!i; }, r1[1]); await capture('rupture-lignes');
      const [onglet] = await Promise.all([p.context().waitForEvent('page', { timeout: 20000 }), p.click('#zz-imp')]); const demande = await onglet.evaluate(() => 1).catch(() => 0); await onglet.close().catch(() => {});
      const d = await binaire('../api/v1/rupture/' + r1[0] + '/pdf'), t = texte(d.corps, '.pdf'); const total = t.split('\n').find((x) => /TOTAL/.test(x)) || ''; b = enBase();
      ok('C. Impression de la ligne : produits, quantités et montant = base, moins de 15 s', icone && d.http === 200 && d.ms < 15000 && b.every((x) => t.includes(P.find((y) => y.id === x[2]).cip)) && chiffres(total) === Number(String(b.reduce((s, x) => s + Number(x[3]), 0)) + b.reduce((s, x) => s + x[3] * x[4], 0)) && t.includes(r1[1]), total.trim() + ' ' + d.ms + ' ms ' + demande);
      ok('C. Rupture inconnue : 404', (await binaire('../api/v1/rupture/inconnue/pdf')).http === 404);
    });
    await partie('D', async () => {
      await p.setViewportSize({ width: 1280, height: 600 }); const url = '../api/v1/livre-non-facture/constats', id = 'zze2e-' + SUF;
      const corps = (l, v) => ({ id, version: v || 0, grossisteId: G[0], transmisLe: q('SELECT CURDATE()'), livreur: '', bl: M, lignes: l });
      const cree = await api('POST', url, corps([{ produitId: P[0].id, quantite: 5, motif: 'ABIME' }, { produitId: P[1].id, quantite: 3, motif: 'PEREMPTION' }])); ok('D. Constat enregistré, lignes rendues avec leur identifiant, rien de retourné', cree.success && cree.lignes.length === 2 && cree.lignes.every((l) => l.ligneId && l.retourne === 0), JSON.stringify(cree).slice(0, 300));
      const entree = await p.evaluate(() => { let t = ''; Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().cascadeBy((n) => { if (n.get('id') === 'livrenonfacture') { t = n.get('text'); } }); return t; }); await V.ouvrirMenu(p, await V.menuParent(p, 'livrenonfacture'), entree);
      await vue('#lnfOnglets'); await p.locator('.x-tab').filter({ hasText: 'Constats', visible: true }).first().click(); await vue('#lnfConstats #lnfcSaisie'); await p.waitForTimeout(1500);
      const filtrer = async (l) => { await V.choisir(p, '#lnfcEtat', l); await p.waitForTimeout(1300); return p.evaluate((x) => { const s = Ext.ComponentQuery.query('#lnfcListe')[0].getStore(); return { n: s.getTotalCount(), vu: s.findExact('id', x) >= 0, etats: [...new Set(s.getRange().map((r) => r.get('etat')))].join() }; }, id); };
      const compte = (c) => Number(q(`SELECT COUNT(*) FROM t_constat_livraison c WHERE c.emplacement_id = '1' AND c.annule_le IS NULL AND ${c} EXISTS (SELECT 1 FROM t_constat_livraison_ligne l WHERE l.constat_id = c.id AND l.quantite_retournee < l.quantite)`));
      const a1 = await filtrer('En attente'); ok('D. Filtre « En attente » = base, le constat y est', a1.n === compte('') && a1.vu && a1.etats === 'EN_ATTENTE', JSON.stringify(a1));
      const rang = await p.evaluate((x) => { const g = Ext.ComponentQuery.query('#lnfcListe')[0], n = g.getView().getNode(g.getStore().findExact('id', x)); n.id = 'zz-constat'; return n.id; }, id); await p.click('#' + rang); await p.waitForTimeout(1300);
      const cell = await p.evaluate((x) => { const g = Ext.ComponentQuery.query('#lnfcLignes')[0], c = g.columns.findIndex((k) => k.dataIndex === 'retourne'), n = g.getView().getNode(g.getStore().findExact('produitId', x)); const t = n.querySelectorAll('td')[c]; t.id = 'zz-ret'; return t.id; }, P[0].id);
      await p.click('#' + cell); await p.waitForTimeout(400); await p.keyboard.press('Control+A'); await p.keyboard.type('2'); const rep = p.waitForResponse((r) => /\/retours$/.test(r.url()), { timeout: 20000 }); await p.keyboard.press('Enter'); await rep; await p.waitForTimeout(1300); await capture('constats');
      const enBase = () => q(`SELECT GROUP_CONCAT(CONCAT_WS('/', famille_id, quantite, quantite_retournee, IFNULL(retourne_par, '-')) ORDER BY rang) FROM t_constat_livraison_ligne WHERE constat_id = '${id}'`);
      const ecran = () => p.evaluate((x) => { const s = Ext.ComponentQuery.query('#lnfcListe')[0].getStore(), r = s.getById(x); return [r && r.get('etat'), r && r.get('retournees'), Ext.ComponentQuery.query('#lnfcLignes')[0].getStore().getRange().map((l) => l.get('retourne')).join('/')].join(); }, id);
      ok('D. Deux boîtes sur cinq retournées, tapées dans la ligne : base = écran, toujours « En attente »', enBase() === `${P[0].id}/5/2/${ADMIN},${P[1].id}/3/0/-` && await ecran() === 'EN_ATTENTE,2,2/0', enBase() + ' ' + await ecran());
      const lu = (await api('GET', url + '/' + id)).data; const refus = [];
      for (const c of [{ ligneId: lu.lignes[0].ligneId, quantite: 6 }, { ligneId: lu.lignes[0].ligneId, quantite: -1 }, { ligneId: lu.lignes[0].ligneId, quantite: 1.5 }, { ligneId: 'x', quantite: 1 }]) { refus.push((await api('POST', url + '/' + id + '/retours', c)).success === false); }
      /* relecture de Codex : retour marque par un autre poste pendant la correction (lignes deja lues, en-tete verrouille) */
      const autrePoste = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-e', `START TRANSACTION; SELECT id FROM t_constat_livraison WHERE id = '${id}' FOR UPDATE; UPDATE t_constat_livraison_ligne SET quantite_retournee = 3, retourne_le = NOW(), retourne_par = '${ADMIN}' WHERE constat_id = '${id}' AND famille_id = '${P[1].id}'; SELECT SLEEP(4); COMMIT`]);
      const fini = new Promise((f) => autrePoste.on('close', f)); await p.waitForTimeout(1500);
      const t1 = Date.now(), encours = autrePoste.exitCode === null; const croise = await api('POST', url, corps([{ produitId: P[0].id, quantite: 5, motif: 'ABIME' }, { produitId: P[1].id, quantite: 3, motif: 'PEREMPTION' }], lu.version)); const attente = Date.now() - t1; await fini;
      ok('D. Retour marqué par un autre poste pendant la correction (attente du verrou constatée) : gardé', encours && attente > 1500 && croise.success === true && enBase() === `${P[0].id}/5/2/${ADMIN},${P[1].id}/3/3/${ADMIN}`, enBase()); lu.version = croise.version || lu.version;
      const vieux = await api('POST', url + '/' + id + '/retours', { tout: true, version: lu.version - 1 }); ok('D. « Tout retourné » depuis un écran dépassé : refusé', vieux.success === false && enBase().includes('/5/2/'), vieux.msg);
      exec(`UPDATE t_constat_livraison_ligne SET quantite_retournee = 0, retourne_le = NULL, retourne_par = NULL WHERE constat_id = '${id}' AND famille_id = '${P[1].id}'`);
      const reduit = await api('POST', url, corps([{ produitId: P[0].id, quantite: 1, motif: 'ABIME' }], lu.version)); ok('D. Quantités hors bornes et correction qui perdrait un retour : refusées, rien ne change', refus.every(Boolean) && reduit.success === false && enBase() === `${P[0].id}/5/2/${ADMIN},${P[1].id}/3/0/-`, refus.join() + ' ' + reduit.msg);
      const corrige = await api('POST', url, corps([{ produitId: P[1].id, quantite: 4, motif: 'PEREMPTION' }, { produitId: P[0].id, quantite: 6, motif: 'ABIME' }], lu.version)); ok('D. Correction du constat : le retour déjà marqué suit son produit', corrige.success && enBase() === `${P[1].id}/4/0/-,${P[0].id}/6/2/${ADMIN}`, enBase());
      await p.evaluate((x) => Ext.ComponentQuery.query('#lnfConstats')[0].ouvrir(x), id); await p.waitForTimeout(1200); await V.cliquer(p, '#lnfcRetourne'); await p.waitForTimeout(600); const avant = enBase(); await V.cliquer(p, '#lnfcRetourne'); await p.waitForTimeout(1500);
      const a2 = await filtrer('Envoyés'), a3 = await filtrer('En attente'); ok('D. « Tout retourné » confirmé dans le bouton : « Envoyé », sort du filtre « En attente »', avant.includes('/4/0/') && enBase() === `${P[1].id}/4/4/${ADMIN},${P[0].id}/6/6/${ADMIN}` && a2.vu && a2.n === compte('NOT') && !a3.vu && a3.n === compte(''), JSON.stringify([enBase(), a2, a3]));
      const geo = await p.evaluate(() => ['lnfcEnregistrer', 'lnfcImprimer', 'lnfcRetourne', 'lnfcAnnuler', 'lnfcNouveau', 'lnfcEtat'].filter((x) => { const c = Ext.ComponentQuery.query('#' + x)[0].el.dom, r = c.getBoundingClientRect(), d = document.elementFromPoint(r.left + r.width - 6, r.top + r.height / 2); return !(r.right <= innerWidth && r.bottom <= innerHeight && c.contains(d)); })); ok('D. 1280x600 : boutons et filtre entiers', !geo.length, geo.join());
      const titres = await p.evaluate(() => ['lnfcListe:transmisLe', 'lnfcLignes:retourne'].map((x) => { const [g, d] = x.split(':'), t = Ext.ComponentQuery.query('#' + g)[0].columns.find((k) => k.dataIndex === d).el.dom.querySelector('.x-column-header-text'), r = document.createRange(); r.selectNodeContents(t); return [t.textContent.trim(), Math.ceil(r.getBoundingClientRect().width), t.parentElement.clientWidth]; })); ok('D. Titres « Transmis le » et « Retourné » entiers', titres.every((t) => t[1] <= t[2]), JSON.stringify(titres));
    });
    await partie('E', async () => {
      const avant = (await api('GET', '../api/v1/tableau-bord/alertes?frais=1')).tvaBl; creerBl(); const t0 = Date.now(); const al = (await api('GET', '../api/v1/tableau-bord/alertes?frais=1')).tvaBl; const ms = Date.now() - t0;
      ok('E. Alerte : un bon de plus (ni le juste, ni le gardé, ni l\'ancien)', avant && al && al.nombre === avant.nombre + 1, JSON.stringify([avant, al, ms + ' ms']));
      const jour = (n) => q(`SELECT CURDATE() - INTERVAL ${n} DAY`), liste = async (du, au, plus) => api('GET', `../api/v1/etat-control-bon/list?dtStart=${du}&dtEnd=${au}&dateType=ENTREE&start=0&limit=2000&lignes=0` + (plus || ''));
      const f = await liste(jour(29), jour(0), '&tvaIncoherente=1'), tout = await liste(jour(29), jour(0)); const ta = await api('GET', '../api/v1/taches-internes?statut=EN_ATTENTE&type=BL_TVA');
      const nb = (r) => Number(r.total), ids = (f.data || f.results || []).map((x) => x.lgBONLIVRAISONID).sort(), tids = (ta.data || []).map((x) => x.id.replace('TVA:', '')).sort();
      ok('E. Bouton, alerte et tâches : les mêmes bons', nb(f) === al.nombre && ids.join() === tids.join() && ids.includes(idBl('FAUX')) && !ids.includes(idBl('JUSTE')) && !ids.includes(idBl('GARDE')) && nb(tout) > nb(f), JSON.stringify([nb(f), al.nombre, tids.length, nb(tout)]));
      const vieux = await liste(jour(46), jour(44), '&tvaIncoherente=1'); ok('E. Le bon ancien ressort sur sa propre période', (vieux.data || []).some((x) => x.lgBONLIVRAISONID === idBl('ANCIEN')));
      const filtre = `dtStart=${jour(29)}&dtEnd=${jour(0)}&dateType=ENTREE&statutControle=NON_CONTROLE`, ln = await api('GET', '../api/v1/etat-control-bon/list?start=0&limit=3000&lignes=0&' + filtre), xn = JSON.parse(texte((await binaire('../api/v1/etat-control-bon/export-excel?' + filtre)).corps, '.xls'));
      const xe = JSON.parse(texte((await binaire('../api/v1/etat-control-bon/export-excel?' + filtre + '&ecart=AVEC_ECART')).corps, '.xls')), le = await api('GET', '../api/v1/etat-control-bon/list?start=0&limit=3000&lignes=0&' + filtre + '&ecart=AVEC_ECART'), dansX = (x, l) => x.filter((r) => (l.data || []).some((y) => r.includes(y.strREFLIVRAISON))).length;
      ok('E. Excel suit le filtre d\'écart, sans bon en trop', dansX(xe, le) >= Math.min(1, nb(le)) && xe.length <= nb(le) + 3, [nb(le), xe.length].join());
      const refsN = new Set((ln.data || []).map((x) => x.strREFLIVRAISON)), ctl = await api('GET', '../api/v1/etat-control-bon/list?start=0&limit=3000&lignes=0&' + filtre.replace('NON_CONTROLE', 'CONTROLE')); ok('E. Excel suit aussi le statut de contrôle', nb(ln) > 0 && xn.length >= nb(ln) && xn.length <= nb(ln) + 3 && (ctl.data || []).every((x) => refsN.has(x.strREFLIVRAISON) || !xn.some((r) => r.includes(x.strREFLIVRAISON))), [nb(ln), nb(ctl), xn.length].join());
      const pd = await binaire(`../api/v1/etat-control-bon/print?dtStart=${jour(1)}&dtEnd=${jour(1)}&dateType=ENTREE&tvaIncoherente=1`), jf = await liste(jour(1), jour(1), '&tvaIncoherente=1'); const xl = JSON.parse(texte((await binaire(`../api/v1/etat-control-bon/export-excel?dtStart=${jour(1)}&dtEnd=${jour(1)}&dateType=ENTREE&tvaIncoherente=1`)).corps, '.xls'));
      ok('E. Excel filtré = liste filtrée', xl.filter((r) => (jf.data || []).some((x) => r.includes(x.strREFLIVRAISON))).length === nb(jf) && xl.length - 1 <= nb(jf) + 1, xl.length + ' / ' + nb(jf) + ' / impression ' + pd.http);
      /* ecran : par l'alerte du tableau de bord */
      await p.setViewportSize({ width: 1280, height: 600 }); await p.evaluate((n) => prestigeOuvrirControleTva({ jours: n }), al.jours); await vue('#actionsControleAchats #btnTvaIncoherente'); await p.waitForTimeout(3500); await capture('controle-tva');
      const e1 = await p.evaluate(() => { const b = Ext.getCmp('btnTvaIncoherente'), r = b.el.dom.getBoundingClientRect(), s = b.up('panel').down ? Ext.ComponentQuery.query('gridpanel').filter((g) => g.isVisible(true) && g.getStore().getTotalCount && /etat-control-bon/.test((g.getStore().getProxy() || {}).url || ''))[0] : null; return { enfonce: b.pressed, entier: r.width > 60 && r.right <= innerWidth, n: s && s.getStore().getTotalCount() }; });
      ok('E. Depuis l\'alerte : état de contrôle ouvert, « TVA incohérente » enfoncé, même nombre', e1.enfonce && e1.entier && e1.n === al.nombre, JSON.stringify([e1, al.nombre]));
      await V.cliquer(p, '#btnTvaIncoherente'); await p.waitForTimeout(2500); ok('E. Bouton relâché : tous les bons de la période', await p.evaluate(() => Ext.ComponentQuery.query('gridpanel').filter((g) => g.isVisible(true) && /etat-control-bon/.test((g.getStore().getProxy() || {}).url || ''))[0].getStore().getTotalCount()) === nb(tout));
      const horsLieu = q("SELECT lg_USER_ID FROM t_user WHERE lg_EMPLACEMENT_ID <> '1' ORDER BY 1 LIMIT 1");
      if (horsLieu) { exec(`UPDATE t_bon_livraison SET lg_USER_ID = '${horsLieu}' WHERE lg_BON_LIVRAISON_ID = '${idBl('ANCIEN')}'`);
        const rl = await api('POST', '../api/v1/taches-internes/' + encodeURIComponent('TVA:' + idBl('ANCIEN')) + '/faite', { tvaVue: 300 }); ok('E. BL d\'un autre emplacement : refusé, rien d\'écrit', rl.success === false && q(`SELECT COUNT(*) FROM t_bl_tva_controle WHERE bl_id = '${idBl('ANCIEN')}'`) === '0', JSON.stringify(rl)); }
      const idT = 'TVA:' + idBl('FAUX'), change = await api('POST', '../api/v1/taches-internes/' + encodeURIComponent(idT) + '/faite', { tvaVue: 99 }); const rien = q(`SELECT COUNT(*) FROM t_bl_tva_controle WHERE bl_id = '${idBl('FAUX')}'`);
      const fait = await api('POST', '../api/v1/taches-internes/' + encodeURIComponent(idT) + '/faite', { tvaVue: 100 }), encore = await api('POST', '../api/v1/taches-internes/' + encodeURIComponent(idT) + '/faite', { tvaVue: 100 });
      const tr = q(`SELECT CONCAT_WS('|', tva_saisie, tva_attendue, user_id, motif <> '') FROM t_bl_tva_controle WHERE bl_id = '${idBl('FAUX')}'`), ap = (await api('GET', '../api/v1/tableau-bord/alertes?frais=1')).tvaBl;
      ok('E. Tâche « Fait » : TVA vue différente refusée ; sinon gardée avec auteur et raison, une fois ; l\'alerte baisse', change.success === false && rien === '0' && fait.success === true && encore.success === false && tr === `100|${juste}|${ADMIN}|1` && ap.nombre === avant.nombre, JSON.stringify([change, fait, encore, tr, ap]));
      const journal = q(`SELECT COUNT(*) FROM t_event_log WHERE dt_CREATED >= '${DEBUT}' AND str_DESCRIPTION LIKE 'TVA du BL ${idBl('FAUX')} gard%' AND str_TABLE_CONCERN = 'dal.TBonLivraison'`); ok('E. Tâche « Fait » : une ligne au journal, rattachée au bon', journal === '1', journal);
      ok('E. Montants du bon inchangés', q(`SELECT CONCAT_WS('/', int_MHT, int_TVA, int_HTTC) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID = '${idBl('FAUX')}'`) === [ht, 100, ht + 100].join('/'));
    });
    if (SEUL.includes('D')) { ok('Bilan : stock et mouvements des produits inchangés', image().split('/').slice(0, 2).join() === i0.split('/').slice(0, 2).join(), i0.slice(0, 200)); }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } finally { await sess.b.close(); nettoyer(); }
  ok('Nettoyage : plus rien du test', q(`SELECT (SELECT COUNT(*) FROM t_bon_livraison WHERE lg_BON_LIVRAISON_ID LIKE '${M}%') + (SELECT COUNT(*) FROM t_constat_livraison WHERE bl_ref = '${M}') + (SELECT COUNT(*) FROM ticket_edition WHERE id LIKE '${M}%')`) === '0');
  process.exit(A.bilan() ? 1 : 0);
})().catch((e) => { console.error(e); try { nettoyer(); } catch (x) { console.error(x.message); } process.exit(2); });
