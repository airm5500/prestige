/* DEMANDE DU 16/12 : LIGNE DE BL LABOREX DONT LES CODES SE CONTREDISENT (BL BKE 784055, LIGNE 22).
 *
 * Cas de l'officine : le code principal de PELADOL EXTRA (3000000786963) etait saisi comme EAN13 de NATUREX SP MENTHE ;
 * l'import mettait les 200 boites de PELADOL sur NATUREX sans rien dire, alors que l'autre code de la ligne (8474708,
 * colonne N) designait PELADOL. Attendu : la ligne n'entre pas dans la commande, elle est « À vérifier » dans la
 * reconciliation avec les deux produits ; le choix (confirme dans le bouton, sans fenetre) ajoute la ligne au bon
 * produit et vaut pour les BL suivants (correspondance validee).
 * Par le vrai chemin (compte d'essai, vrais clics, import « IMPORTER UNE COMMANDE », modele UBIPHARM) :
 *  - deux produits crees par la reconciliation d'un premier BL (codes N et P de 7 chiffres) ;
 *  - EAN13 de N mis au code E (13 chiffres), comme la fiche NATUREX de l'officine ;
 *  - BL 2 : ligne 1 = code E, autres codes [inconnu, P] (contradiction) ; ligne 2 = code N, autre code E (coherente :
 *    les deux codes designent N) ; ligne 3 = code P, autre code inconnu (coherente) ;
 * Rapprochement ecran / base : ligne 1 hors commande, « À vérifier », boutons « Prendre » pour N et P ; correspondance
 * PROPOSEE (motif CODES_EN_CONFLIT, candidats N puis P) ; apres le choix de P : ligne de commande P (quantite, prix
 * d'achat), correspondance VALIDEE pour P ; BL 3 identique : la ligne 1 va directement sur P, rien a verifier.
 * Bilan avant / apres : N ne recoit aucune boite de la ligne 1 ; une seule correspondance creee.
 * Ergonomie : reconciliation a 1280 x 600, 1366 x 768 et 1920 x 1080, boutons « Prendre » et « Terminer » visibles et
 * non recouverts.
 * Tout est retire a la fin (produits, commandes, traces d'import, correspondances, numero de commande, fichiers).
 */
const C = require('../audits/commun');
const { ok, q, exec } = C;
const fs = require('fs');
const os = require('os');
const path = require('path');

const DOMAINE = process.env.PAYARA_DOMAINE || 'D:\\payara5\\payara5\\glassfish\\domains\\domain1';
const WEB_INF = path.join(DOMAINE, 'applications', 'prestige', 'WEB-INF');
const MARQUE = 'ZZE2E';
const NOM = 'e2e-codes-conflit-1612';
const GROSSISTE = 'LABOREX-CI YOP';
const G = q(`SELECT lg_GROSSISTE_ID FROM t_grossiste WHERE str_LIBELLE = '${GROSSISTE}' AND str_STATUT = 'enable' LIMIT 1`);
const TABLES = q("SELECT c.TABLE_NAME FROM information_schema.COLUMNS c JOIN information_schema.TABLES t ON t.TABLE_SCHEMA = c.TABLE_SCHEMA AND t.TABLE_NAME = c.TABLE_NAME"
  + " WHERE c.TABLE_SCHEMA = DATABASE() AND c.COLUMN_NAME = 'lg_FAMILLE_ID' AND t.TABLE_TYPE = 'BASE TABLE' ORDER BY 1").split(/\r?\n/).filter(Boolean);

const codesPris = new Set();
function codeLibre(longueur) {
  for (;;) {
    const c = longueur === 13 ? '3000000' + String(100000 + Math.floor(Math.random() * 899999))
      : '99' + String(10000 + Math.floor(Math.random() * 89999));
    if (codesPris.has(c)) { continue; }
    const n = q(`SELECT (SELECT COUNT(*) FROM t_famille WHERE int_CIP LIKE '${c}%' OR int_EAN13 LIKE '${c}%') + (SELECT COUNT(*) FROM t_famille_grossiste WHERE str_CODE_ARTICLE LIKE '${c}%')
      + (SELECT COUNT(*) FROM correspondance_grossiste WHERE code_grossiste = '${c}')`);
    if (n === '0') { codesPris.add(c); return c; }
  }
}
const liste = () => [...codesPris].map((c) => "'" + c + "'").join(',') || "''";
const ids = () => q(`SELECT IFNULL(GROUP_CONCAT(DISTINCT f.lg_FAMILLE_ID), '') FROM t_famille f
  WHERE f.str_NAME LIKE '${MARQUE} CONFLIT %' OR f.int_CIP IN (${liste()})`).split(',').filter(Boolean);
const commandes = [];
let parametre = null;

function retirer() {
  exec(`DELETE FROM correspondance_grossiste WHERE code_grossiste IN (${liste()})`);
  const l = ids().map((x) => "'" + x + "'").join(',');
  if (l) {
    exec(`DELETE FROM correspondance_grossiste WHERE lg_FAMILLE_ID IN (${l})`);
    for (const t of TABLES.filter((x) => x !== 't_famille')) { exec(`DELETE FROM \`${t}\` WHERE lg_FAMILLE_ID IN (${l})`); }
    exec(`DELETE FROM t_famille WHERE lg_FAMILLE_ID IN (${l})`);
  }
  for (const c of commandes) {
    exec(`DELETE FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}'; DELETE FROM t_order_detail WHERE lg_ORDER_ID = '${c}'; DELETE FROM t_order WHERE lg_ORDER_ID = '${c}';`);
  }
  if (parametre !== null) {
    exec("UPDATE t_parameters SET str_VALUE = '" + parametre.replace(/'/g, "''") + "' WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
  }
  try {
    for (const f of fs.readdirSync(WEB_INF).filter((x) => x.startsWith(NOM))) { fs.unlinkSync(path.join(WEB_INF, f)); }
  } catch (e) { /* dossier absent */ }
}

/* fichier Laborex : 12 colonnes, puis 5 colonnes « CIP/EAN13 » (M a Q) */
const csv = (L) => 'Etab;Facture;Ligne;CIP/EAN13;Designation;Cmde;UG;Livree;PA;PV;NCmd;TVA;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13;CIP/EAN13\r\n'
  + L.map((l, i) => {
    const autres = (l.autres || []).concat(['', '', '', '', '']).slice(0, 5);
    return ['BKE', 'F' + MARQUE, i + 1, l.code, l.des, l.qte, 0, l.qte, l.pa + '.0', l.pv + '.0', '7384', '0.0'].concat(autres).join(';');
  }).join('\r\n') + '\r\n';

(async () => {
  ok('Préconditions : grossiste ' + GROSSISTE, !!G, G);
  parametre = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'");
  const N = { des: MARQUE + ' CONFLIT NATUREX SP MENTHE SACH B12', code: codeLibre(7), pa: 1180, pv: 1650 };
  const P = { des: MARQUE + ' CONFLIT PELADOL EXTRA CPR B10', code: codeLibre(7), pa: 327, pv: 495 };
  const E = codeLibre(13);
  const INCONNU = codeLibre(13);
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-conflit-'));
  const ecrire = (nom, texte) => { const f = path.join(dossier, NOM + '-' + nom + '.csv'); fs.writeFileSync(f, texte); return f; };
  const { b, p, erreurs } = await C.connecter();
  const fenetre = () => p.evaluate(() => { const w = Ext.ComponentQuery.query('window').filter((x) => /Réconciliation/.test(x.title || '') && x.isVisible())[0]; return w ? w.id : null; });
  const bouton = (texte) => p.locator('.x-window .x-btn').filter({ visible: true, hasText: texte }).first();
  const importer = async (fichier, reconciliation, modele = 'UBIPHARM') => {
    await p.evaluate(() => testextjs.app.getController('App').onLoadNewComponentWithDataSource('i_order_manager', '', '', ''));
    await p.locator('text=IMPORTER UNE COMMANDE').first().click({ timeout: 30000 });
    await p.waitForFunction(() => Ext.getCmp('xlsxdialog') && Ext.getCmp('formImport') && Ext.getCmp('formImport').rendered, null, { timeout: 15000 });
    await p.setInputFiles('#xlsxdialog input[type=file]', fichier);
    const champ = (n) => p.evaluate((x) => Ext.getCmp('formImport').down('[name=' + x + ']').inputEl.id, n);
    await p.click('#' + await champ('modeBL'));
    await p.keyboard.type(modele.slice(0, 9));
    await p.locator('.x-boundlist-item:visible', { hasText: new RegExp('^' + modele + '$') }).first().click();
    await p.click('#' + await champ('lg_GROSSISTE_ID'));
    await p.keyboard.type(GROSSISTE);
    await p.locator('.x-boundlist-item:visible', { hasText: new RegExp('^' + GROSSISTE + '$') }).first().click({ timeout: 20000 });
    const id = await p.evaluate(() => Ext.getCmp('formImport').down('button[text=Importer]').id);
    const [reponse] = await Promise.all([
      p.waitForResponse((r) => r.url().includes('/commande?action=import'), { timeout: 120000 }),
      p.click('#' + id),
    ]);
    const corps = JSON.parse(await reponse.text());
    if (corps.orderId) { commandes.push(corps.orderId); }
    await p.locator('.x-message-box .x-btn').filter({ visible: true, hasText: 'OK' }).first().click({ timeout: 20000 });
    if (reconciliation) {
      /* ancien code : tout est « reconnu » (la ligne contradictoire part sur NATUREX), la reconciliation ne s'ouvre pas ;
         on poursuit pour que les controles de la commande le disent */
      const ouverte = await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 20000 }).then(() => true, () => false);
      ok('Import ' + path.basename(fichier) + ' : la réconciliation s\'ouvre (lignes hors commande)', ouverte, JSON.stringify((corps.nonReconnus || []).map((x) => x.cip)));
      if (!ouverte) { return corps; }
      await p.waitForLoadState('networkidle').catch(() => {});
      await p.waitForTimeout(1200);
    }
    return corps;
  };
  const fermer = async () => {
    await p.locator('.x-window .x-btn').filter({ visible: true, hasText: /^\s*Terminer\s*$/ }).last().click();
    await p.waitForFunction(() => !Ext.ComponentQuery.query('window').some((w) => /Réconciliation/.test(w.title || '') && w.isVisible()), null, { timeout: 10000 });
  };
  let fenetreId = null;
  const ligneEcran = (code) => p.evaluate(([id, c]) => {
    const g = Ext.getCmp(id).getGrid(); const s = g.getStore(); const r = s.getAt(s.findExact('cip', c));
    if (!r) { return null; }
    const tr = g.getView().getNode(r);
    return { statut: r.get('statut'), texte: tr ? tr.innerText : '', famille: r.get('familleName'),
      boutons: tr ? [...tr.querySelectorAll('.reconcile-action')].map((a) => a.innerText.trim()) : [] };
  }, [fenetreId, code]);
  /* bouton visible, dans la fenetre et dans l'ecran, et c'est lui qui recoit le clic en son centre */
  const accessible = (selecteur) => p.evaluate(([id, sel]) => {
    const w = Ext.getCmp(id).getEl().dom.getBoundingClientRect();
    const el = document.querySelector(sel);
    if (!el) { return 'absent'; }
    el.scrollIntoView({ block: 'nearest' });
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const dessus = document.elementFromPoint(x, y);
    const dedans = r.top >= w.top && r.bottom <= w.bottom && r.left >= w.left && r.right <= w.right && r.bottom <= window.innerHeight && r.right <= window.innerWidth;
    return dedans && dessus && (dessus === el || el.contains(dessus)) ? 'ok' : 'recouvert ou hors écran ' + JSON.stringify({ r, w, dessus: dessus && dessus.className });
  }, [fenetreId, selecteur]);

  try {
    await p.setViewportSize({ width: 1366, height: 768 });
    /* ---------- deux produits connus du grossiste (crees par la reconciliation) ---------- */
    await importer(ecrire('creation', csv([{ code: N.code, des: N.des, qte: 2, pa: N.pa, pv: N.pv }, { code: P.code, des: P.des, qte: 2, pa: P.pa, pv: P.pv }])), true);
    fenetreId = await fenetre();
    await bouton('Vérifier les similarités').click();
    await p.waitForFunction((id) => Ext.getCmp(id).verifie === true, fenetreId, { timeout: 60000 });
    await bouton('Cocher les conformes').click(); await p.waitForTimeout(400);
    await bouton('Créer les produits cochés (2)').click(); await p.waitForTimeout(600);
    await bouton('Confirmer : créer 2 produits ?').click();
    await p.waitForFunction((id) => { const r = Ext.getCmp(id).down('#rapport'); return r.isVisible() && /Création en masse/.test(r.getEl().dom.innerText); }, fenetreId, { timeout: 120000 });
    await fermer();
    N.id = q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE int_CIP = '${N.code}'`);
    P.id = q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE int_CIP = '${P.code}'`);
    ok('Deux produits créés (NATUREX et PELADOL d\'essai)', !!N.id && !!P.id, JSON.stringify({ N: N.id, P: P.id }));
    /* donnee de l'officine : le code principal de PELADOL saisi comme EAN13 de NATUREX */
    exec(`UPDATE t_famille SET int_EAN13 = '${E}' WHERE lg_FAMILLE_ID = '${N.id}'`);
    const corrAvant = q('SELECT COUNT(*) FROM correspondance_grossiste');

    /* ---------- BL 2 : une ligne contradictoire, deux coherentes ---------- */
    const L2 = [
      /* contre-verification Codex (point 1) : prix d'achat de la ligne contradictoire different de la ligne coherente */
      { code: E, des: 'PELADOL EXTRA 325MG/50MG/30MG CPR B/10', qte: 200, pa: 320, pv: 495, autres: [INCONNU, P.code] },
      { code: N.code, des: 'NATUREX SP MENTHE SACH/10ML B/12', qte: 4, pa: N.pa, pv: N.pv, autres: [E] },
      { code: P.code, des: 'PELADOL EXTRA 325MG CPR B/10', qte: 3, pa: P.pa, pv: P.pv, autres: [INCONNU] },
      /* seconde contre-verification Codex : le meme code une seconde fois dans le BL, autre quantite, autre prix */
      { code: E, des: 'PELADOL EXTRA 325MG/50MG/30MG CPR B/10', qte: 7, pa: 310, pv: 495, autres: [INCONNU, P.code] },
    ];
    const c2 = await importer(ecrire('bl2', csv(L2)), true);
    fenetreId = await fenetre();
    const det2 = (id) => q(`SELECT CONCAT_WS('|', COUNT(*), IFNULL(SUM(int_NUMBER), 0), IFNULL(MAX(int_PAF_DETAIL), 0)) FROM t_order_detail WHERE lg_ORDER_ID = '${c2.orderId}' AND lg_FAMILLE_ID = '${id}'`);
    ok('BL 2 : la ligne aux codes contradictoires n\'entre pas sur NATUREX (seules ses 4 boîtes)', det2(N.id) === `1|4|${N.pa}`, det2(N.id));
    ok('BL 2 : PELADOL reçoit seulement sa ligne cohérente (3 boîtes)', det2(P.id) === `1|3|${P.pa}`, det2(P.id));
    const nr = (c2.nonReconnus || []).map((x) => [x.cip, x.aVerifier ? x.aVerifier.candidats.map((k) => k.id).join(',') : null]);
    ok('BL 2 : les deux lignes du code E hors commande, à vérifier, entre NATUREX puis PELADOL', JSON.stringify(nr) === JSON.stringify([[E, N.id + ',' + P.id], [E, N.id + ',' + P.id]]), JSON.stringify(nr));
    const corr = q(`SELECT CONCAT_WS('|', etat, source, motif, IFNULL(lg_FAMILLE_ID, '-'), candidats) FROM correspondance_grossiste WHERE cle_grossiste = '${G}' AND code_grossiste = '${E}'`);
    ok('Base : correspondance à valider (PROPOSEE, BL, CODES_EN_CONFLIT, candidats NATUREX puis PELADOL)',
      corr === `PROPOSEE|BL|CODES_EN_CONFLIT|-|${JSON.stringify([N.id, P.id])}`, corr);
    const e1 = await ligneEcran(E);
    ok('Écran : ligne « À vérifier », message sous le libellé, boutons « Prendre » pour les deux produits et « Ignorer », ni « Associer » ni « Créer »',
      e1 && /À vérifier/.test(e1.texte) && /Codes du BL contradictoires/.test(e1.texte)
      && e1.boutons.length === 3 && /^Prendre ZZE2E CONFLIT NATU/.test(e1.boutons[0]) && /^Prendre ZZE2E CONFLIT PELA/.test(e1.boutons[1]) && e1.boutons[2] === 'Ignorer',
      JSON.stringify(e1));
    const coche = await p.evaluate(([id, c]) => { const me = Ext.getCmp(id); const r = me.rows.filter((x) => x.cip === c)[0]; return me.cochable(r); }, [fenetreId, E]);
    ok('Écran : la ligne à vérifier ne peut pas être cochée pour une création', coche === false);

    /* ---------- ergonomie : trois tailles d'ecran ---------- */
    const selPrendre = `#${fenetreId} .reconcile-action[data-action=choisir][data-famille="${P.id}"]`;
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(700);
      const t = await p.evaluate(() => { const b = Ext.ComponentQuery.query('window button').filter((x) => x.isVisible() && /^\s*Terminer\s*$/.test(x.getText() || '')).pop(); return b ? '#' + b.getEl().id : null; });
      ok(`Ergonomie ${w} × ${h} : bouton « Prendre PELADOL » accessible`, await accessible(selPrendre) === 'ok', await accessible(selPrendre));
      ok(`Ergonomie ${w} × ${h} : bouton « Terminer » accessible`, t && await accessible(t) === 'ok', t && await accessible(t));
    }
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.waitForTimeout(700);

    /* ---------- choix de PELADOL : confirmation dans le bouton ---------- */
    const envois = [];
    p.on('request', (r) => { if (r.url().includes('reconcilier-ligne-a-verifier')) { envois.push(r.postData()); } });
    await p.locator(selPrendre).first().click();
    await p.waitForTimeout(500);
    const arme = await ligneEcran(E);
    const boite = await p.evaluate(() => Ext.MessageBox.isVisible() || Ext.ComponentQuery.query('window').filter((w) => w.isVisible()).length);
    ok('Premier clic : « Confirmer : … PELADOL … ? » dans le bouton, sans fenêtre, rien d\'écrit',
      arme.boutons.some((x) => /^Confirmer : ZZE2E CONFLIT PELA.* \?$/.test(x)) && boite === 1 && det2(P.id) === `1|3|${P.pa}`
      && q(`SELECT etat FROM correspondance_grossiste WHERE cle_grossiste = '${G}' AND code_grossiste = '${E}'`) === 'PROPOSEE',
      JSON.stringify({ arme, boite }));
    await p.locator(selPrendre).first().click();
    await p.waitForFunction(([id, c]) => { const s = Ext.getCmp(id).getGrid().getStore(); const r = s.getAt(s.findExact('cip', c)); return r && r.get('statut') === 'associe'; }, [fenetreId, E], { timeout: 30000 }).catch(() => {});
    const apres = await ligneEcran(E);
    ok('Second clic : ligne « Associé » à PELADOL', apres.statut === 'associe' && apres.famille === P.des, JSON.stringify(apres));
    ok('Commande : PELADOL = 3 + 200 boîtes, prix d\'achat de la première ligne (327) ; NATUREX inchangé (4)',
      det2(P.id) === `1|203|${P.pa}` && det2(N.id) === `1|4|${N.pa}`, det2(P.id) + ' / ' + det2(N.id));
    const montant = () => q(`SELECT int_PRICE FROM t_order_detail WHERE lg_ORDER_ID = '${c2.orderId}' AND lg_FAMILLE_ID = '${P.id}'`);
    ok('Commande : montant PELADOL = 3 × 327 + 200 × 320 = 64 981 (chaque ligne à son prix)', montant() === String(3 * 327 + 200 * 320), montant());
    /* contre-verification Codex (points 2, puis seconde relecture) : la requete du clic, renvoyee telle quelle (second
       poste, double envoi, reponse perdue), n'ajoute rien et ne prend pas la ligne de 7 du meme code */
    const rejeu = await p.evaluate(async (corps) => (await fetch('../api/v1/commande/reconcilier-ligne-a-verifier', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corps })).json(), envois[envois.length - 1]);
    ok('Même choix renvoyé une seconde fois : refusé (« déjà traitée »), commande inchangée (203, 64 981)',
      rejeu.success === false && /déjà été traitée/.test(rejeu.msg || '') && det2(P.id) === `1|203|${P.pa}` && montant() === '64981', JSON.stringify(rejeu) + ' ' + det2(P.id) + ' ' + montant());
    /* seconde ligne du meme code : son propre choix, sa quantite et son prix */
    const ligne2 = p.locator('#' + fenetreId + ' .x-grid-row').filter({ hasText: E }).nth(1).locator(`.reconcile-action[data-action=choisir][data-famille="${P.id}"]`);
    await ligne2.click(); await p.waitForTimeout(500); await ligne2.click();
    const deux = await p.waitForFunction(([id, c]) => Ext.getCmp(id).rows.filter((r) => r.cip === c && r.statut === 'associe').length === 2, [fenetreId, E], { timeout: 30000 }).then(() => true, () => false);
    ok('Seconde ligne du code E : choix accepté, PELADOL = 3 + 200 + 7 = 210, montant 64 981 + 7 × 310 = 67 151',
      deux && det2(P.id) === `1|210|${P.pa}` && montant() === String(64981 + 7 * 310), JSON.stringify({ deux, det: det2(P.id), m: montant() }));
    const trace = q(`SELECT GROUP_CONCAT(CONCAT(quantite, ':', IF(lg_FAMILLE_ID = '${P.id}', 'P', '-'), ':', IF(lg_ORDERDETAIL_ID IS NULL, '-', 'ligne')) ORDER BY rang) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c2.orderId}' AND code_normalise = '${E}'`);
    ok('Base : chaque trace d\'import du code E porte le produit choisi et la ligne de commande (200 puis 7)', trace === '200:P:ligne,7:P:ligne', trace);
    const corr2 = q(`SELECT CONCAT_WS('|', etat, source, lg_FAMILLE_ID, IFNULL(lg_USER_VALIDATION, '-')) FROM correspondance_grossiste WHERE cle_grossiste = '${G}' AND code_grossiste = '${E}'`);
    ok('Base : correspondance VALIDEE pour PELADOL, par l\'utilisateur', /^VALIDEE\|HUMAIN\|/.test(corr2) && corr2.split('|')[2] === P.id && corr2.split('|')[3] !== '-', corr2);
    ok('Bilan : une seule correspondance créée', Number(q('SELECT COUNT(*) FROM correspondance_grossiste')) === Number(corrAvant) + 1);
    await fermer();

    /* ---------- BL 3 : le choix vaut pour les BL suivants ---------- */
    const c3 = await importer(ecrire('bl3', csv([L2[0]])), false);
    const det3 = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER)), '') FROM t_order_detail WHERE lg_ORDER_ID = '${c3.orderId}'`);
    ok('BL 3 : la même ligne va directement sur PELADOL (200), rien à vérifier', (c3.nonReconnus || []).length === 0 && det3 === P.id + ':200', JSON.stringify({ nr: c3.nonReconnus, det3 }));
    /* ---------- contre-verification Codex (points 3 et 4) : correspondance rejetee entre-temps ---------- */
    exec(`UPDATE correspondance_grossiste SET etat = 'REJETEE', lg_FAMILLE_ID = NULL WHERE cle_grossiste = '${G}' AND code_grossiste = '${E}'`);
    /* analyse de l'import en masse (droit du compte support) : la ligne contradictoire est comptee comme la creation
       la traitera */
    {
      const s2 = await C.connecter(require('../outils/poste').LOGIN_SUPPORT);
      const p2 = s2.p;
      try {
        await p2.evaluate(() => testextjs.app.getController('App').onLoadNewComponent('i_order_manager', 'Commandes', ''));
        await p2.waitForFunction(() => Ext.getCmp('rechecher') && Ext.getCmp('rechecher').isVisible(true) && !Ext.getCmp('OderGrid').getStore().isLoading(), null, { timeout: 60000 });
        await p2.waitForTimeout(1500);
        await p2.locator('#OderGrid').getByText('IMPORTER DES BL', { exact: true }).click({ timeout: 30000 });
        await p2.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse') && Ext.getCmp('fenetreImportBlMasse').isVisible(true), null, { timeout: 20000 });
        const choisirMasse = async (itemId, texte) => {
          const id = await p2.evaluate((i) => Ext.getCmp('fenetreImportBlMasse').down('#' + i).getEl().down('.x-form-trigger').id, itemId);
          await p2.locator('#' + id).click();
          await p2.locator('.x-boundlist-item').filter({ visible: true, hasText: new RegExp('^' + texte + '$') }).first().click();
        };
        await p2.locator('#fenetreImportBlMasse input[type=file]').setInputFiles(ecrire('masse', csv([L2[0], L2[2]])));
        await choisirMasse('modeleBl', 'UBIPHARM'); await choisirMasse('grossisteBl', GROSSISTE);
        await p2.locator('#fenetreImportBlMasse').getByText('Analyser', { exact: true }).click();
        await p2.waitForFunction(() => Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().getCount() === 1, null, { timeout: 60000 });
        const analyse = await p2.evaluate(() => { const r = Ext.getCmp('fenetreImportBlMasse').down('#grilleBl').getStore().getAt(0); return [r.get('lignes'), r.get('nonReconnus')]; });
        ok('Import en masse, analyse : 2 lignes dont 1 à traiter (la ligne aux codes contradictoires), comme à la création', JSON.stringify(analyse) === '[2,1]', JSON.stringify(analyse));
        ok('Import en masse : aucune erreur JavaScript', s2.erreurs.length === 0, s2.erreurs.join(' | '));
      } finally {
        await s2.b.close();
      }
    }
    /* BL 4 : la ligne est de nouveau a verifier ; le choix est accepte malgre le rejet anterieur */
    const c4 = await importer(ecrire('bl4', csv([L2[0]])), true);
    fenetreId = await fenetre();
    ok('BL 4 (correspondance rejetée) : la ligne est à vérifier, rien dans la commande', fenetreId && (c4.nonReconnus || []).length === 1 && q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${c4.orderId}'`) === '0', JSON.stringify(c4.nonReconnus));
    const sel4 = `#${fenetreId} .reconcile-action[data-action=choisir][data-famille="${P.id}"]`;
    await p.locator(sel4).click(); await p.waitForTimeout(500);
    await p.locator(sel4).click();
    const ok4 = await p.waitForFunction(([id, c]) => { const s = Ext.getCmp(id).getGrid().getStore(); const r = s.getAt(s.findExact('cip', c)); return r && r.get('statut') === 'associe'; }, [fenetreId, E], { timeout: 30000 }).then(() => true, () => false);
    const det4 = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER)), '') FROM t_order_detail WHERE lg_ORDER_ID = '${c4.orderId}'`);
    const corr4 = q(`SELECT CONCAT_WS('|', etat, lg_FAMILLE_ID) FROM correspondance_grossiste WHERE cle_grossiste = '${G}' AND code_grossiste = '${E}'`);
    ok('BL 4 : choix de PELADOL accepté malgré le rejet antérieur (ligne associée, 200 sur PELADOL, correspondance VALIDEE)',
      ok4 && det4 === P.id + ':200' && corr4 === 'VALIDEE|' + P.id, JSON.stringify({ ok4, det4, corr4, ecran: await ligneEcran(E) }));
    await fermer();

    /* ---------- troisieme contre-verification Codex : code principal blanc (colonne D faite d'espaces) ---------- */
    const c5 = await importer(ecrire('bl5', csv([{ code: '   ', des: 'PELADOL EXTRA 325MG/50MG/30MG CPR B/10', qte: 9, pa: 320, pv: 495, autres: [N.code, P.code] }])), true);
    fenetreId = await fenetre();
    const det5 = q(`SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${c5.orderId}'`);
    const nr5 = (c5.nonReconnus || []).map((x) => ({ cip: (x.cip || '').trim(), aVerifier: !!x.aVerifier }));
    ok('BL 5, code principal blanc : aucune fiche retenue au hasard, ligne hors commande ordinaire (ni à vérifier, ni produit proposé)',
      det5 === '0' && JSON.stringify(nr5) === JSON.stringify([{ cip: '', aVerifier: false }]), JSON.stringify({ det5, nr5 }));
    if (fenetreId) { await fermer(); }

    /* ---------- quatrieme contre-verification Codex : import CIP-QTE, lignes sans code ---------- */
    const f6 = ecrire('cipqte', 'CIP;QTE\r\n   ;9\r\n;7\r\n' + P.code + ';2\r\n');
    const c6 = await importer(f6, false, 'MODEL CIP-QTE');
    await p.waitForTimeout(1500);
    for (let k = 0; k < 3 && await p.locator('.x-window .x-tool-close').filter({ visible: true }).count(); k++) {
      await p.locator('.x-window .x-tool-close').filter({ visible: true }).last().click().catch(() => {});
      await p.waitForTimeout(500);
    }
    const det6 = q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, ':', int_NUMBER)), '') FROM t_order_detail WHERE lg_ORDER_ID = '${c6.orderId}'`);
    const tr6 = q(`SELECT CONCAT_WS('|', COUNT(*), SUM(lg_FAMILLE_ID IS NULL)) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c6.orderId}'`);
    ok('Import CIP-QTE, deux lignes sans code (espaces, vide) et une ligne PELADOL de 2 : seule PELADOL entre (2), aucune fiche au hasard ; 3 traces dont 2 sans produit',
      det6 === P.id + ':2' && tr6 === '3|2', JSON.stringify({ det6, tr6 }));
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    retirer();
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('Remise en état : produits, commandes, traces d\'import, correspondances, numéro de commande',
      ids().length === 0
      && q(`SELECT COUNT(*) FROM correspondance_grossiste WHERE code_grossiste IN (${liste()})`) === '0'
      && commandes.every((c) => q(`SELECT (SELECT COUNT(*) FROM t_order WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM ligne_import_grossiste WHERE lg_ORDER_ID = '${c}') + (SELECT COUNT(*) FROM t_order_detail WHERE lg_ORDER_ID = '${c}')`) === '0')
      && q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_LAST_ORDER_COMMAND_NUMBER'") === parametre);
  }
  process.exit(C.bilan() ? 1 : 0);
})();
