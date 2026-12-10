/* INTERACTIONS EN LOCAL (decisions de l'utilisateur du 08/12) : la vente ne lit que la table t_interaction, jamais un
 * site internet. Les couples viennent du menu « Interactions » (saisie de l'officine, import de fichier, mise a jour
 * Mayite en tache de fond) ; les couples Mayite sont signales « a relire ».
 *
 * Parcours par le vrai chemin des ecrans (souris et clavier), sur la copie de travail :
 *  1. menu SERVICE CLIENT > Interactions : couple saisi dans le formulaire (bouton « Enregistrer » confirme dans le
 *     bouton), fichier de classes puis fichier de couples importes (une ligne illisible), le meme fichier reimporte
 *     (rien ne change), un couple desactive (bouton « Désactiver » confirme dans le bouton) ;
 *     un couple Mayite « a relire » est pose en base comme le ferait la mise a jour (le bouton Mayite n'est pas clique :
 *     la copie de travail a de vrais comptes grossistes ; la mise a jour est testee par InteractionsServiceBaseTest) ;
 *  2. ecran de vente : six articles d'essai (DCI d'essai ZZAUDIT) tapes un par un, le premier en quantite 3 ;
 *  3. Gestion DCI > Mise a jour des produits > « Propositions Mayité » : apercu de la DCI proposee, rien d'ecrit.
 * Rapprochement : couples en base = liste du menu = etat du menu ; alertes attendues (oracle ecrit a la main) = reponse
 * du serveur = bandeau de vente, ligne par ligne, avec la mention « a relire ».
 * Bilan avant / apres : le menu ecrit exactement ses couples, sa classe et ses deux lignes de journal ; la vente
 * n'ecrit rien dans les tables d'interactions et n'appelle aucun site ; Gestion DCI n'ecrit rien a l'apercu.
 * Ergonomie : bandeau, derniere ligne et « TERMINER » visibles a 1280×600, 1366×768 et 1920×1080 ; boutons du menu
 * visibles et non rognes ; reponse des interactions en moins de 1 s ; aucune fenetre, aucune erreur JavaScript.
 * Le parametre KEY_INTERACTIONS_VENTE n'est mis a 1 que le temps du test, puis remis tel quel.
 * Lancement seul : node src/test/e2e/retours/test-interactions-locales-0812.js
 */
const fs = require('fs');
const path = require('path');
const L = require('../ligne-comptant/commun');
const { A, vues, ok, q, exec } = L;
const ENV_E2E = A.ENV_E2E;

const FILTRE = " AND f.int_PRICE BETWEEN 1000 AND 9000 AND f.int_CIP REGEXP '^[0-9]{7}$'"
  + ' AND NOT EXISTS (SELECT 1 FROM t_promotion_product pp WHERE pp.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
  + ' AND (SELECT COUNT(*) FROM t_famille x WHERE x.int_CIP = f.int_CIP) = 1 AND COALESCE(f.is_scheduled, 0) = 0'
  + ' AND NOT EXISTS (SELECT 1 FROM t_famille_dci fd WHERE fd.lg_FAMILLE_ID = f.lg_FAMILLE_ID)'
  + ' AND NOT EXISTS (SELECT 1 FROM t_interaction_proposition_dci pd WHERE pd.lg_FAMILLE_ID = f.lg_FAMILLE_ID)';
const DCI = [['ZZAUDIT-D1', 'ZZAUDIT ALPHA'], ['ZZAUDIT-D2', 'ZZAUDIT BETA + ZZAUDIT GAMMA'], ['ZZAUDIT-D3', 'ZZAUDIT DELTA'],
  ['ZZAUDIT-D4', 'ZZAUDIT WARF']];
const DOSSIER = path.join(ENV_E2E.TMP, 'interactions-locales-0812');
const TAILLES = [[1280, 600], [1366, 768], [1920, 1080]];
const compte = () => q("SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_interaction), (SELECT COUNT(*) FROM t_interaction_classe),"
  + ' (SELECT COUNT(*) FROM t_interaction_proposition_dci), (SELECT COUNT(*) FROM t_interaction_maj), (SELECT COUNT(*) FROM t_famille_dci),'
  + ' (SELECT COUNT(*) FROM t_dci))');
const ecart = (a, b) => a.split('|').map((x, i) => Number(b.split('|')[i]) - Number(x)).join(',');
const couplesBase = () => q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('/', str_CLE_A, str_CLE_B, str_SOURCE, int_GRAVITE, bool_ACTIF + 0, bool_A_RELIRE + 0)"
  + " ORDER BY str_CLE_A, str_CLE_B, str_SOURCE SEPARATOR ' ; '), 'aucun') FROM t_interaction WHERE str_CLE_A LIKE 'zzaudit%' OR str_CLE_B LIKE 'zzaudit%'");

function nettoyerInteractions() {
  exec("DELETE FROM t_interaction WHERE str_CLE_A LIKE 'zzaudit%' OR str_CLE_B LIKE 'zzaudit%';"
    + "DELETE FROM t_interaction_classe WHERE str_CLE_CLASSE LIKE 'zzaudit%';"
    + "DELETE FROM t_interaction_proposition_dci WHERE str_REF_SOURCE = 'ZZAUDIT';"
    + "DELETE FROM t_interaction_maj WHERE str_ORIGINE = 'FICHIER' AND str_MESSAGE LIKE 'Fichier zzaudit%';"
    + "DELETE FROM t_famille_dci WHERE lg_FAMILLE_DCI_ID LIKE 'ZZAUDIT-L%';"
    + "DELETE FROM t_dci WHERE lg_DCI_ID LIKE 'ZZAUDIT-D%'");
}

/* bouton confirme dans le bouton : 1er clic arme (texte de confirmation), 2e clic execute */
async function cliquerConfirmer(p, requete, attendu) {
  await vues.cliquer(p, requete);
  await p.waitForFunction(([r, t]) => { const b = Ext.ComponentQuery.query(r)[0]; return b && b.getText() === t; }, [requete, attendu], { timeout: 5000 });
  await p.waitForTimeout(500);
  await vues.cliquer(p, requete);
}

/* fichier choisi dans le bouton « Importer un fichier » ; attend la reponse de l'import */
async function importer(p, nom, contenu) {
  const f = path.join(DOSSIER, nom);
  fs.writeFileSync(f, contenu, 'utf8');
  const id = await p.evaluate(() => Ext.ComponentQuery.query('interactionsmedicaments #itFichier')[0].fileInputEl.dom.id);
  const rep = p.waitForResponse((r) => /\/interactions\/import/.test(r.url()), { timeout: 60000 });
  await p.setInputFiles('#' + id, f);
  const r = await (await rep).json();
  await p.waitForTimeout(1200);
  return r;
}

(async () => {
  let sess = null;
  const produits = [];
  fs.mkdirSync(DOSSIER, { recursive: true });
  nettoyerInteractions();
  const venteAvant = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_INTERACTIONS_VENTE'");
  try {
    ok('Migration V8.3.8 passée ; alerte à la vente coupée par défaut', q("SELECT COUNT(*) FROM flyway_schema_history WHERE version = '8.3.8' AND success = 1") === '1'
      && venteAvant === '0', venteAvant);
    A.ouvrirCaisse();
    for (let i = 0; i < 6; i++) { produits.push(A.produit(120 + i * 7, 50, FILTRE)); }
    const [P1, P2, P3, P4, P5, P6] = produits;
    const nom = (x) => q("SELECT TRIM(str_NAME) FROM t_famille WHERE lg_FAMILLE_ID = '" + x.id + "'");
    produits.forEach((x) => { x.nom = nom(x); x.cip = L.cip(x); });
    ok('Jeu d\'essai : 6 articles différents, sans DCI ni proposition', new Set(produits.map((x) => x.id)).size === 6, produits.map((x) => x.nom).join(' ; '));
    /* DCI d'essai : P1 et P5 ALPHA, P2 BETA + GAMMA, P3 DELTA (classe K par le fichier), P4 WARF, P6 sans DCI */
    DCI.forEach(([id, n]) => exec("INSERT INTO t_dci (lg_DCI_ID, str_NAME, str_STATUT, dt_CREATED) VALUES ('" + id + "', '" + n + "', 'enable', NOW())"));
    [[P1, 'D1'], [P2, 'D2'], [P3, 'D3'], [P4, 'D4'], [P5, 'D1']].forEach(([x, d], i) => exec("INSERT INTO t_famille_dci (lg_FAMILLE_DCI_ID, lg_FAMILLE_ID, lg_DCI_ID,"
      + " str_STATUT, dt_CREATED) VALUES ('ZZAUDIT-L" + i + "', '" + x.id + "', 'ZZAUDIT-" + d + "', 'enable', NOW())"));
    const avantMenu = compte();

    sess = await L.connecterEtOuvrirVente();
    const p = sess.p;
    const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
    const sites = []; p.on('request', (r) => { if (!/localhost|127\.0\.0\.1/.test(r.url())) { sites.push(r.url()); } });
    await p.setViewportSize({ width: 1366, height: 768 });

    /* ---------- 1. menu Interactions */
    await L.ouvrirEcran(p, 'interactionsmedicaments');
    await L.visible(p, 'interactionsmedicaments #itBtnEnregistrer');
    await p.waitForTimeout(1500);
    await vues.cliquer(p, 'interactionsmedicaments #itNouveau');
    await vues.saisir(p, 'interactionsmedicaments #itForm textfield[name=libelleA]', 'ZZAUDIT WARF');
    await vues.saisir(p, 'interactionsmedicaments #itForm textfield[name=libelleB]', 'ZZAUDIT DELTA');
    await vues.choisir(p, 'interactionsmedicaments #itForm combo[name=gravite]', 'Association déconseillée');
    await vues.saisir(p, 'interactionsmedicaments #itForm textareafield[name=conseil]', 'ZZAUDIT surveiller l\'INR');
    const repSaisie = p.waitForResponse((r) => /\/interactions\/couples$/.test(r.url()) && r.request().method() === 'POST', { timeout: 30000 });
    await cliquerConfirmer(p, 'interactionsmedicaments #itBtnEnregistrer', 'ENREGISTRER ?');
    const saisie = await (await repSaisie).json();
    ok('Saisie du formulaire : couple de l\'officine enregistré, confirmé dans le bouton', saisie.success, JSON.stringify(saisie));
    await p.waitForTimeout(1200);

    const classes = await importer(p, 'zzaudit-classes.csv', 'Classe;Substance\nZZAUDIT CLASSE K;ZZAUDIT DELTA\n');
    ok('Import du fichier de classes : 1 créée', classes.success && classes.crees === 1, JSON.stringify(classes));
    const FICHIER = 'Substance A;Type A;Substance B;Type B;Niveau;Conseil\n'
      + 'ZZAUDIT ALPHA;DCI;ZZAUDIT WARF;DCI;CI;ZZAUDIT ne pas associer\n'
      + 'ZZAUDIT ALPHA;DCI;ZZAUDIT CLASSE K;CLASSE;3;ZZAUDIT éviter\n'
      + 'ZZAUDIT GAMMA;DCI;ZZAUDIT WARF;DCI;2;ZZAUDIT désactivé ensuite\n'
      + ';DCI;ZZAUDIT WARF;DCI;2;ligne illisible\n';
    const im = await importer(p, 'zzaudit-couples.csv', FICHIER);
    ok('Import du fichier de couples : 3 créés, 1 ligne refusée', im.success && im.lignes === 4 && im.crees === 3 && im.erreurs === 1, JSON.stringify(im));
    const im2 = await importer(p, 'zzaudit-couples.csv', FICHIER);
    ok('Même fichier réimporté : rien ne change', im2.success && im2.crees === 0 && im2.modifiees === 0 && im2.inchangees === 3, JSON.stringify(im2));

    /* desactivation : filtre « zzaudit gamma », ligne choisie a la souris, « Désactiver » confirme dans le bouton */
    await vues.saisir(p, 'interactionsmedicaments #itFiltre', 'zzaudit gamma');
    await p.waitForTimeout(1500);
    await p.locator('.it-gestion .x-grid-row').filter({ hasText: 'ZZAUDIT WARF' }).first().click();
    await p.waitForTimeout(600);
    const repActif = p.waitForResponse((r) => /\/interactions\/couples\/.+\/actif/.test(r.url()), { timeout: 30000 });
    await cliquerConfirmer(p, 'interactionsmedicaments #itBtnActif', 'DÉSACTIVER ?');
    ok('Couple désactivé depuis le menu', (await (await repActif).json()).success);
    await p.waitForTimeout(1200);

    /* couple Mayite « a relire », pose comme le ferait la mise a jour de fond */
    exec("INSERT INTO t_interaction (lg_INTERACTION_ID, str_TYPE_A, str_CLE_A, str_LIBELLE_A, str_TYPE_B, str_CLE_B, str_LIBELLE_B, int_GRAVITE,"
      + " str_NIVEAU, str_ANALYSE, str_EXTRAIT, str_SOURCE, str_ORIGINE, bool_ACTIF, bool_A_RELIRE, dt_CREATED) VALUES ('ZZAUDIT-MAY', 'DCI', 'zzaudit alpha',"
      + " 'ZZAUDIT ALPHA', 'DCI', 'zzaudit gamma', 'ZZAUDIT GAMMA', 2, 'Précaution d''emploi', 'Prudence avec ZZAUDIT GAMMA.',"
      + " 'Prudence avec ZZAUDIT GAMMA.', 'MAYITE', 'zzaudit alpha', 1, 1, NOW())");
    /* decision du 09/12 (l'officine prime) : couple Mayite CI de meme paire que le couple importe puis desactive */
    exec("INSERT INTO t_interaction (lg_INTERACTION_ID, str_TYPE_A, str_CLE_A, str_LIBELLE_A, str_TYPE_B, str_CLE_B, str_LIBELLE_B, int_GRAVITE,"
      + " str_NIVEAU, str_ANALYSE, str_EXTRAIT, str_SOURCE, str_ORIGINE, bool_ACTIF, bool_A_RELIRE, dt_CREATED) VALUES ('ZZAUDIT-MAY2', 'DCI', 'zzaudit gamma',"
      + " 'ZZAUDIT GAMMA', 'DCI', 'zzaudit warf', 'ZZAUDIT WARF', 4, 'Contre-indication', 'Ne pas associer avec ZZAUDIT WARF.',"
      + " 'Ne pas associer avec ZZAUDIT WARF.', 'MAYITE', 'zzaudit gamma', 1, 1, NOW())");

    const apresMenu = compte();
    ok('Bilan du menu : +6 couples (1 saisi, 3 importés, 2 Mayité), +1 classe, +3 lignes de journal (3 imports), rien d\'autre',
      ecart(avantMenu, apresMenu) === '6,1,0,3,0,0', ecart(avantMenu, apresMenu));
    const base = couplesBase();
    ok('Couples en base attendus', base === 'zzaudit alpha/zzaudit classe k/FICHIER/3/1/0 ; zzaudit alpha/zzaudit gamma/MAYITE/2/1/1 ; '
      + 'zzaudit alpha/zzaudit warf/FICHIER/4/1/0 ; zzaudit delta/zzaudit warf/OFFICINE/3/1/0 ; zzaudit gamma/zzaudit warf/FICHIER/2/0/0 ; '
      + 'zzaudit gamma/zzaudit warf/MAYITE/4/1/1', base);

    /* rapprochement base = liste du menu (desactives compris) */
    await vues.saisir(p, 'interactionsmedicaments #itFiltre', 'zzaudit');
    await vues.cliquer(p, 'interactionsmedicaments #itInactifs');
    await p.waitForTimeout(1800);
    const menu = await p.evaluate(() => { const s = Ext.ComponentQuery.query('interactionsmedicaments #itGrille')[0].getStore();
      return s.getRange().map((r) => [r.get('libelleA').toLowerCase(), r.get('libelleB').toLowerCase(), r.get('source'), r.get('gravite'), r.get('actif') ? 1 : 0, r.get('aRelire') ? 1 : 0].join('/')); });
    const menuCles = menu.sort().join(' ; ');
    ok('Rapprochement : liste du menu = base, ligne par ligne', menuCles === base, menuCles);
    const textesGrille = await p.locator('.it-gestion .x-grid-row').allTextContents();
    const relire = textesGrille.filter((t) => /à relire/.test(t));
    ok('Le menu affiche « à relire » sur les deux seuls couples Mayité', relire.length === 2 && relire.every((t) => /MAYITE/.test(t))
      && relire.some((t) => /ZZAUDIT ALPHA/.test(t) && /ZZAUDIT GAMMA/.test(t)) && relire.some((t) => /ZZAUDIT GAMMA/.test(t) && /ZZAUDIT WARF/.test(t)),
      textesGrille.join(' | ').slice(0, 400));
    await vues.cliquer(p, 'interactionsmedicaments #itBtnJournal');
    await p.waitForTimeout(1200);
    const etat = await p.evaluate(() => Ext.ComponentQuery.query('interactionsmedicaments #itEtat')[0].getEl().dom.textContent);
    const actifs = q('SELECT COUNT(*) FROM t_interaction WHERE bool_ACTIF = 1'), aRelire = q('SELECT COUNT(*) FROM t_interaction WHERE bool_ACTIF = 1 AND bool_A_RELIRE = 1');
    ok('Rapprochement : en-tête du menu = base (couples actifs, à relire, alerte coupée)', etat.includes(actifs + ' couples actifs dont ' + aRelire + ' à relire')
      && /Alerte à la vente coupée/.test(etat), etat);
    const journal = await p.evaluate(() => Ext.ComponentQuery.query('interactionsmedicaments #itJournal')[0].getStore().getRange().slice(0, 2).map((r) => r.get('origine') + '/' + r.get('crees') + '/' + r.get('message')));
    ok('Journal du menu : les deux imports de couples avec leurs nombres', journal.length === 2 && journal.every((j) => /^FICHIER\/[03]\/Fichier zzaudit-couples/.test(j)), journal.join(' | '));

    /* ergonomie du menu */
    for (const [w, h] of TAILLES) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(900);
      const r = await p.evaluate(([W, H]) => ['#itBtnEnregistrer', '#itBtnMaj', '#itFichier', '#itNouveau', '#itBtnActif'].map((s) => {
        const c = Ext.ComponentQuery.query('interactionsmedicaments ' + s)[0]; const el = c && (c.buttonEl || c.button || c).getEl ? (c.button || c).getEl() : c && c.getEl();
        const b = el && el.dom.getBoundingClientRect();
        return s + ':' + (b && b.width > 20 && b.height > 10 && b.left >= 0 && b.top >= 0 && b.right <= W && b.bottom <= H ? 'ok' : JSON.stringify(b)); }), [w, h]);
      ok('Ergonomie ' + w + '×' + h + ' : boutons du menu visibles et entiers', r.every((x) => x.endsWith(':ok')), r.join(' '));
    }
    await p.setViewportSize({ width: 1366, height: 768 });

    /* ---------- 2. ecran de vente */
    A.parametre('KEY_INTERACTIONS_VENTE', '1');
    const avantVente = compte();
    const avantCouples = couplesBase();
    await L.nouvelleVente(p);
    const demandes = [], debut = new Map();
    p.on('request', (r) => { if (/monographie\/interactions\/vente\//.test(r.url())) { debut.set(r, Date.now()); } });
    p.on('response', async (r) => { if (!debut.has(r.request())) { return; } const d = { ms: Date.now() - debut.get(r.request()) }; demandes.push(d); d.corps = await r.json().catch(() => null); });
    const attendre = async (n) => { const lim = Date.now() + 20000; while ((demandes.length <= n || !('corps' in demandes[demandes.length - 1])) && Date.now() < lim) { await p.waitForTimeout(50); } };
    /* P1 en quantite 3 : CIP tape, article choisi dans la liste, quantite tapee, Entree */
    const champ = await p.evaluate(() => '#' + Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #produit')[0].inputEl.id);
    await p.click(champ); await p.keyboard.press('Control+A'); await p.keyboard.type(P1.cip, { delay: 30 });
    await p.waitForSelector('.x-boundlist-item', { state: 'visible', timeout: 20000 });
    await p.click('.x-boundlist-item >> nth=0');
    await p.waitForTimeout(500);
    const qte = await p.evaluate(() => '#' + Ext.ComponentQuery.query('doventemanager #contenu [xtype=fieldcontainer] #qtyField')[0].inputEl.id);
    await p.click(qte); await p.keyboard.press('Control+A'); await p.keyboard.type('3');
    const repAjout = p.waitForResponse((r) => /\/vente\/add\/(item|vno)/.test(r.url()), { timeout: 60000 });
    await p.keyboard.press('Enter'); await repAjout; await p.waitForTimeout(1500);
    L.noterVente(await L.venteCourante(p));
    for (const x of [P5, P2, P6, P3, P4]) {
      const n = demandes.length;
      await L.taperArticle(p, x.cip);
      await attendre(n);
      for (let k = 0; k < 3 && await vues.texteMessage(p); k++) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(300); }
    }
    const qteP1 = q("SELECT int_QUANTITY FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '" + await L.venteCourante(p) + "' AND lg_FAMILLE_ID = '" + P1.id + "'");
    ok('Vente : 6 lignes, P1 en quantité 3', qteP1 === '3' && await p.evaluate(() => Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0].getStore().getTotalCount()) === 6, qteP1);
    const ms = demandes.map((d) => d.ms);
    ok('Chaque demande d\'interactions répond en moins de 1 s', ms.length >= 4 && ms.every((x) => x < 1000), ms.join(', ') + ' ms');

    /* oracle ecrit a la main : paires d'articles et couple attendu (P6 sans DCI, P1 et P5 de meme DCI ne se signalent pas) */
    const N = { 4: 'Contre-indication', 3: 'Association déconseillée', 2: 'Précaution d\'emploi' };
    const oracle = [[P1, P2, 2, true], [P5, P2, 2, true], [P1, P3, 3, false], [P5, P3, 3, false], [P1, P4, 4, false], [P5, P4, 4, false], [P3, P4, 3, false]]
      .map(([a, b, g, r]) => [a.nom, b.nom].sort().join(' + ') + '|' + N[g] + (r ? '|à relire' : '')).sort();
    const dern = demandes[demandes.length - 1].corps || {};
    const serveur = (dern.alertes || []).map((a) => [a.nomA.trim(), a.nomB.trim()].sort().join(' + ') + '|' + a.niveau + (a.aRelire ? '|à relire' : '')).sort();
    ok('Rapprochement : alertes du serveur = oracle (7 paires, gamma × warf désactivé absent, sa ligne Mayité CI masquée)', JSON.stringify(serveur) === JSON.stringify(oracle),
      JSON.stringify(serveur) + ' attendu ' + JSON.stringify(oracle));
    ok('Le serveur ne déclare ni fiche manquante ni source indisponible', dern.success && dern.active && dern.sansFiche.length === 0 && dern.indisponible === false, JSON.stringify(dern).slice(0, 200));
    const bandeau = await p.evaluate(() => { const c = Ext.ComponentQuery.query('doventemanager #bandeauInteractions')[0];
      return { visible: !!(c && c.isVisible()), lignes: c && c.getEl() ? Array.from(c.getEl().dom.querySelectorAll('.inter-ligne')).map((l) => {
        const b = Array.from(l.querySelectorAll('b')).map((x) => x.textContent.trim()).sort().join(' + ');
        return b + '|' + l.querySelector('.mono-niveau').textContent + (l.querySelector('.inter-relire') ? '|' + l.querySelector('.inter-relire').textContent : ''); }).sort() : [],
        fenetres: Ext.ComponentQuery.query('messagebox{isVisible()}').length + Ext.ComponentQuery.query('window{isVisible()}').length }; });
    ok('Rapprochement : bandeau de vente = serveur, ligne par ligne, avec « à relire »', bandeau.visible && JSON.stringify(bandeau.lignes) === JSON.stringify(serveur), JSON.stringify(bandeau.lignes));
    ok('Alerte non bloquante : aucune fenêtre', bandeau.fenetres === 0, bandeau.fenetres);

    /* ergonomie de la vente */
    for (const [w, h] of TAILLES) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(1200);
      const r = await p.evaluate(([W, H]) => {
        const dans = (el) => { if (!el) { return false; } const b = el.getBoundingClientRect(); return b.width > 10 && b.height > 5 && b.top >= 0 && b.left >= 0 && b.bottom <= H + 1 && b.right <= W + 1; };
        const band = Ext.ComponentQuery.query('doventemanager #bandeauInteractions')[0];
        const fin = Ext.ComponentQuery.query('doventemanager #contenu [xtype=toolbar] #btnCloture')[0];
        const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
        const rows = Array.from(g.getView().getNodes());
        const tete = band && band.getEl() && band.getEl().dom.querySelector('.inter-tete');
        const bd = band.getEl().dom;
        /* derniere alerte atteinte en faisant defiler le bandeau, titre toujours visible */
        bd.scrollTop = bd.scrollHeight;
        const lignesB = bd.querySelectorAll('.inter-ligne');
        const bb = bd.getBoundingClientRect(), lb = lignesB[lignesB.length - 1].getBoundingClientRect();
        const defile = lb.bottom <= bb.bottom + 1 && dans(tete);
        bd.scrollTop = 0;
        /* derniere ligne de la vente : visible, au besoin apres defilement (grille ou ecran), comme le ferait l'utilisateur */
        const lignesVisibles = rows.filter((x) => dans(x)).length;
        const defilables = []; for (let e = rows[rows.length - 1]; e; e = e.parentElement) { defilables.push([e, e.scrollTop]); }
        rows[rows.length - 1].scrollIntoView({ block: 'nearest' });
        const derniereApresDefilement = rows.length === 6 && dans(rows[rows.length - 1]);
        defilables.forEach(([e, t]) => { e.scrollTop = t; });
        return { bandeau: dans(tete), hauteur: Math.round(bb.height), plafond: bb.height <= Math.max(88, 0.18 * H) + 2, defile,
          terminer: !!fin && dans(fin.getEl().dom), derniere: derniereApresDefilement, lignesVisibles }; }, [w, h]);
      ok('Ergonomie ' + w + '×' + h + ' : bandeau (plafonné, défilant), dernière ligne et TERMINER visibles', r.bandeau && r.plafond && r.defile && r.terminer && r.derniere, JSON.stringify(r));
      if (w === 1280) {
        await ENV_E2E.capture(p, 'interactions-locales-vente-1280').catch(() => {});
        /* comparaison : lignes visibles sans bandeau (mise en page de la vente seule) */
        await p.evaluate(() => { Ext.ComponentQuery.query('doventemanager #bandeauInteractions')[0].hide(); });
        await p.waitForTimeout(800);
        const sans = await p.evaluate((H) => Array.from(Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0].getView().getNodes())
          .filter((x) => { const b = x.getBoundingClientRect(); return b.height > 5 && b.top >= 0 && b.bottom <= H + 1; }).length, h);
        await p.evaluate(() => { Ext.ComponentQuery.query('doventemanager #bandeauInteractions')[0].show(); });
        await p.waitForTimeout(800);
        ok('Ergonomie 1280×600 : lignes visibles sans défilement, bandeau affiché ' + r.lignesVisibles + ' / sans bandeau ' + sans, r.lignesVisibles >= Math.min(4, sans), r.lignesVisibles + ' / ' + sans);
      }
    }
    await p.setViewportSize({ width: 1366, height: 768 });
    ok('Bilan de la vente : aucune écriture dans les tables d\'interactions', compte() === avantVente && couplesBase() === avantCouples, avantVente + ' -> ' + compte());
    ok('Aucun site internet appelé pendant le test', sites.length === 0, sites.slice(0, 3).join(' '));

    /* ---------- 3. Gestion DCI : proposition Mayite pour P6 (article sans DCI) */
    exec("INSERT INTO t_interaction_proposition_dci (lg_FAMILLE_ID, str_NOM_DCI, str_REF_SOURCE, str_NOM_SOURCE, dt_CREATED) VALUES ('"
      + P6.id + "', 'ZZAUDIT ALPHA', 'ZZAUDIT', 'ZZAUDIT SIROP', NOW())");
    const avantDci = compte();
    await L.ouvrirEcran(p, 'dcimanager');
    /* fenetre voulue « Quitter la vente en cours ? » : vente mise en attente, retiree par le nettoyage */
    const sortie = p.locator('#psv-choix-attente');
    if (await sortie.waitFor({ state: 'visible', timeout: 5000 }).then(() => true).catch(() => false)) { await sortie.click(); }
    await L.visible(p, 'dcionglets #dci-maj');
    await vues.cliquer(p, 'dcionglets #dci-maj');
    await L.visible(p, 'dcionglets #propositionsMayiteDci');
    const repApercu = p.waitForResponse((r) => /apercu-mayite/.test(r.url()), { timeout: 60000 });
    await vues.cliquer(p, 'dcionglets #propositionsMayiteDci');
    const apercu = await (await repApercu).json();
    await p.waitForTimeout(1500);
    const lu = JSON.stringify(apercu.produits || []);
    ok('Gestion DCI : la proposition Mayité de P6 apparaît dans l\'aperçu', apercu.success && lu.includes(P6.cip) && /ZZAUDIT ALPHA/i.test(lu), lu.slice(0, 300));
    const ecranDci = await p.evaluate(() => Ext.ComponentQuery.query('dcionglets #produitsDci')[0].getEl().dom.textContent);
    ok('Rapprochement : grille de l\'aperçu = réponse du serveur', ecranDci.includes(P6.cip), ecranDci.slice(0, 300));
    ok('Bilan de l\'aperçu : rien d\'écrit', compte() === avantDci, avantDci + ' -> ' + compte());
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    nettoyerInteractions();
    A.nettoyer();
    const resteVente = q("SELECT str_VALUE FROM t_parameters WHERE str_KEY = 'KEY_INTERACTIONS_VENTE'");
    ok('Paramètre KEY_INTERACTIONS_VENTE remis à sa valeur (' + venteAvant + ')', resteVente === venteAvant, resteVente);
    ok('Données du test retirées', q("SELECT (SELECT COUNT(*) FROM t_interaction WHERE str_CLE_A LIKE 'zzaudit%' OR str_CLE_B LIKE 'zzaudit%')"
      + " + (SELECT COUNT(*) FROM t_dci WHERE lg_DCI_ID LIKE 'ZZAUDIT-D%') + (SELECT COUNT(*) FROM t_famille_dci WHERE lg_FAMILLE_DCI_ID LIKE 'ZZAUDIT-L%')"
      + " + (SELECT COUNT(*) FROM t_interaction_classe WHERE str_CLE_CLASSE LIKE 'zzaudit%')") === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
