/* Demande du 13/12 (ferke) : « Gestion carnet dépôt », Nouveau règlement. Un versement saisi avec un zéro de trop
 * (2 250 000 au lieu de 225 000) était enregistré sans alerte, le solde du carnet étant plus grand. Désormais, un
 * montant éloigné des règlements habituels du dépôt (plus de 3 fois le plus gros des 20 derniers) affiche un avis sous
 * le montant et « Enregistrer » devient « Confirmer … F » : il faut un second clic (pas de fenêtre de confirmation).
 *
 * Joué comme l'utilisateur (clics et frappe au clavier), à 1280 × 600 :
 *  A. 150 000 (habituel : 3 règlements de 90 000 à 120 000) : enregistré au premier clic, sans avis ;
 *  B. 1 500 000 : avis « 10 fois le plus gros », bouton « Confirmer 1.500.000 F », rien en base ; le montant est
 *     corrigé en 200 000 : avis retiré, le clic contrôle de nouveau et enregistre 200 000 (pas 1 500 000) ;
 *  D. réponse du contrôle retardée, montant changé entre-temps (160 000 → 2 000 000) : rien n'est envoyé, c'est
 *     2 000 000 qui est contrôlé et demande confirmation (contre-vérification Codex) ;
 *  E. contrôle indisponible : pas d'envoi automatique, confirmation demandée, l'avis le dit ;
 *  C. 1 500 000 confirmé par le second clic : enregistré ;
 *  bilan : exactement 3 règlements, 3 mouvements de caisse, solde = 5 000 000 − 1 850 000, montant à payer de chaque
 *  règlement = solde d'avant ; ergonomie : avis et bouton visibles et cliquables à 1280 × 600, 1366 × 768, 1920 × 1080.
 * Le dépôt, la caisse ouverte et les règlements d'essai sont retirés à la fin, même en cas d'échec. */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirEcran, cliquer } = require('../outils/vues');
const { execFileSync } = require('child_process');

const BASE = ENV_E2E.BASE;
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, BASE, '-e', s], { encoding: 'utf8' });
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 400) + ']' : '')); }

const DEPOT = 'ZZE2E-CARNET-MI';
const CAISSE = 'ZZE2E-CAISSE-MI';
const SOLDE = 5000000;
const HISTORIQUE = [90000, 120000, 100000];

function nettoyer() {
  exec("DROP TEMPORARY TABLE IF EXISTS e2e_mi_dossiers;"
    + "CREATE TEMPORARY TABLE e2e_mi_dossiers (id VARCHAR(60) PRIMARY KEY) AS"
    + " SELECT DISTINCT id_dossier AS id FROM reglement_carnet WHERE tierspayant_id='" + DEPOT + "' AND id_dossier IS NOT NULL;"
    /* le mouvement de caisse d'un reglement de carnet porte le dossier dans str_NUM_PIECE_COMPTABLE (P_KEY reste vide) */
    + "DROP TEMPORARY TABLE IF EXISTS e2e_mi_mvts;"
    + "CREATE TEMPORARY TABLE e2e_mi_mvts (id VARCHAR(40) PRIMARY KEY) AS"
    + " SELECT m.lg_MVT_CAISSE_ID AS id FROM t_mvt_caisse m WHERE m.str_NUM_PIECE_COMPTABLE IN (SELECT id FROM e2e_mi_dossiers);"
    + "DELETE FROM notification WHERE entity_ref IN (SELECT id FROM e2e_mi_mvts);"
    + "DELETE FROM mvttransaction WHERE pkey IN (SELECT id FROM e2e_mi_dossiers) OR pkey IN (SELECT id FROM e2e_mi_mvts);"
    + "DELETE FROM t_mvt_caisse WHERE lg_MVT_CAISSE_ID IN (SELECT id FROM e2e_mi_mvts);"
    + "DROP TEMPORARY TABLE IF EXISTS e2e_mi_mvts;"
    + "DELETE FROM t_reglement WHERE str_REF_RESSOURCE IN (SELECT id FROM e2e_mi_dossiers);"
    + "DELETE FROM t_dossier_reglement_detail WHERE lg_DOSSIER_REGLEMENT_ID IN (SELECT id FROM e2e_mi_dossiers);"
    + "DELETE FROM t_dossier_reglement WHERE lg_DOSSIER_REGLEMENT_ID IN (SELECT id FROM e2e_mi_dossiers);"
    + "DELETE FROM reglement_carnet WHERE tierspayant_id='" + DEPOT + "';"
    + "DELETE FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID='" + DEPOT + "';"
    + "DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID='" + CAISSE + "';"
    + "DROP TEMPORARY TABLE IF EXISTS e2e_mi_dossiers;");
}

function poser() {
  nettoyer();
  const user = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN='" + ENV_E2E.LOGIN + "'");
  const modele = q("SELECT lg_MODEL_FACTURE_ID FROM t_tiers_payant WHERE lg_MODEL_FACTURE_ID IS NOT NULL LIMIT 1");
  const gabarit = q("SELECT lg_TIERS_PAYANT_ID FROM t_tiers_payant WHERE str_STATUT='enable' LIMIT 1");
  exec("INSERT INTO t_tiers_payant (lg_TIERS_PAYANT_ID, lg_MODEL_FACTURE_ID, str_CODE_ORGANISME, str_NAME,"
    + " str_FULLNAME, dt_CREATED, dt_UPDATED, str_STATUT, account, is_depot, lg_VILLE_ID, lg_TYPE_TIERS_PAYANT_ID,"
    + " lg_GROUPE_ID, lg_SEQUENCIER_ID, lg_TYPE_CONTRAT_ID, lg_REGIME_CAISSE_ID, lg_RISQUE_ID)"
    + " SELECT '" + DEPOT + "', '" + modele + "', 'ZZE2EMI', 'ZZE2E DEPOT MONTANT', 'ZZE2E DEPOT MONTANT INHABITUEL', NOW(), NOW(),"
    + " 'enable', " + SOLDE + ", 1, t.lg_VILLE_ID, '2', t.lg_GROUPE_ID, t.lg_SEQUENCIER_ID,"
    + " t.lg_TYPE_CONTRAT_ID, t.lg_REGIME_CAISSE_ID, t.lg_RISQUE_ID FROM t_tiers_payant t WHERE t.lg_TIERS_PAYANT_ID='" + gabarit + "';");
  /* type '2' : carnet (seuls les carnets depot sont proposes dans l'ecran) */
  /* trois reglements habituels, anciens (sans dossier : ils ne servent que de reference) */
  /* identifiants explicites, loin de hibernate_sequence : l'application tire les siens de cette sequence, et l'auto-increment
     de la table les rattraperait (cle en double au reglement suivant) */
  HISTORIQUE.forEach((m, i) => exec("INSERT INTO reglement_carnet (id, description, montant_paye, montant_a_payer, montant_restant, reference,"
    + " tierspayant_id, user_id, createdAt, type_reglement, date_creation) VALUES (" + (990000000 + i) + ", 'ZZE2E habituel', " + m + ", " + SOLDE + ", " + (SOLDE - m)
    + ", (SELECT COALESCE(MAX(r.reference), 0) + 1 FROM reglement_carnet r), '" + DEPOT + "', '" + user + "', NOW() - INTERVAL " + (30 - i * 7)
    + " DAY, 'REGLEMENT', NOW() - INTERVAL " + (30 - i * 7) + " DAY)"));
  exec("INSERT INTO t_resume_caisse (ld_CAISSE_ID, lg_USER_ID, int_SOLDE_MATIN, int_SOLDE_SOIR, dt_DAY, dt_CREATED,"
    + " lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)"
    + " VALUES ('" + CAISSE + "', '" + user + "', 0, 0, CURDATE(), NOW(), '" + user + "', NOW(), '" + user + "', 'is_Using');");
}

const nouveaux = () => q("SELECT COALESCE(GROUP_CONCAT(CONCAT(montant_paye, '/', montant_a_payer) ORDER BY id), '') FROM reglement_carnet"
  + " WHERE tierspayant_id='" + DEPOT + "' AND id_dossier IS NOT NULL");
const solde = () => Number(q("SELECT account FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID='" + DEPOT + "'"));

(async () => {
  poser();
  const b = await ENV_E2E.lancer(chromium);
  const p = await b.newPage({ viewport: { width: 1280, height: 600 } });
  const err = []; p.on('pageerror', (e) => err.push(String(e.message)));
  const dialogues = []; p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  const FEN = 'window[title="Nouveau règlement"]';
  const bouton = () => p.evaluate((f) => { const w = Ext.ComponentQuery.query(f)[0]; const btn = w && w.down('toolbar[dock=bottom] button');
    return btn ? { id: btn.getId(), texte: btn.getText() } : { id: null, texte: '(fenêtre fermée)' }; }, FEN);
  const avis = () => p.evaluate((f) => { const w = Ext.ComponentQuery.query(f)[0]; const a = w && w.down('#avisMontant');
    return a && a.isVisible() ? a.getEl().dom.textContent.replace(/\s+/g, ' ').trim() : ''; }, FEN);
  async function ouvrir() {
    await cliquer(p, 'reglementdepot #btnReglement');
    await p.waitForFunction((f) => Ext.ComponentQuery.query(f).some((w) => w.isVisible()), FEN, { timeout: 15000 });
    await p.waitForTimeout(800);
  }
  async function taper(montant) {
    await cliquer(p, FEN + ' #montantPaye');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(montant), { delay: 25 });
  }
  async function enregistrer() {
    const btn = await bouton();
    await p.click('#' + btn.id);
  }
  /* apres un enregistrement : la question d'impression du ticket, on repond Non par un clic */
  async function finir(attendus) {
    await p.waitForFunction((n) => !Ext.ComponentQuery.query('window[title="Nouveau règlement"]').some((w) => w.isVisible()), null, { timeout: 20000 }).catch(() => {});
    const non = await p.waitForFunction(() => { const m = Ext.ComponentQuery.query('messagebox{isVisible()}')[0]; const n = m && m.down('button[itemId=no]');
      return n && n.isVisible() ? n.getId() : null; }, null, { timeout: 10000 }).then((h) => h.jsonValue()).catch(() => null);
    if (non) { await p.click('#' + non); }
    await p.waitForTimeout(800);
    return nouveaux() === attendus;
  }
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirEcran(p, 'GESTION DES TIERS-PAYANTS', 'Gestion carnet dépôt', 'reglementdepot');
    await p.waitForFunction(() => Ext.ComponentQuery.query('reglementdepot').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(2500);
    /* choix du depot : frappe dans la liste, puis clic sur l'element */
    await cliquer(p, 'reglementdepot #tiersPayantsExclus');
    await p.keyboard.type('ZZE2E DEPOT', { delay: 40 });
    /* la liste propose les depots trouves au fil de la frappe : clic sur la proposition */
    const proposition = p.locator('.x-boundlist:visible .x-boundlist-item').filter({ hasText: 'ZZE2E' }).first();
    await proposition.waitFor({ timeout: 20000 });
    const choisi = (await proposition.textContent()).trim();
    await proposition.click();
    await p.waitForTimeout(2500);
    ok('Dépôt d\'essai choisi dans la liste', /ZZE2E/.test(choisi), choisi);
    await cliquer(p, 'reglementdepot tab[text=REGLEMENTS]').catch(async () => {
      const t = await p.evaluate(() => { const o = Ext.ComponentQuery.query('reglementdepot #reglementPanel')[0]; return o && o.tab ? o.tab.getId() : null; });
      if (t) { await p.click('#' + t); }
    });
    await p.waitForTimeout(1500);

    /* A. montant habituel */
    await ouvrir();
    await taper(150000);
    await enregistrer();
    ok('A. 150 000 (habituel) : enregistré au premier clic, sans avis', await finir('150000/5000000'), nouveaux());

    /* B. un zero de trop, puis corrige */
    await ouvrir();
    await taper(1500000);
    await enregistrer();
    await p.waitForFunction((f) => /Confirmer/.test((Ext.ComponentQuery.query(f)[0].down('toolbar[dock=bottom] button') || {}).text || ''), FEN, { timeout: 15000 }).catch(() => {});
    const armeB = await bouton(), avisB = await avis();
    ok('B. 1 500 000 : le bouton devient « Confirmer 1.500.000 F » et l\'avis cite « 10 fois le plus gros des 4 derniers règlements (150 000 F) »',
      /^Confirmer 1.?500.?000 F$/.test(armeB.texte) && /10 fois le plus gros des 4 derniers/.test(avisB) && /150.?000/.test(avisB), armeB.texte + ' | ' + avisB);
    ok('B. Rien n\'est enregistré avant la confirmation', nouveaux() === '150000/5000000', nouveaux());
    if (!armeB.id) { throw new Error('arrêt : 1 500 000 enregistré au premier clic, sans confirmation (' + nouveaux() + ')'); }
    await taper(200000);
    await p.waitForTimeout(400);
    const apresCorrection = await bouton();
    ok('B. Montant corrigé : l\'avis disparaît et le bouton redevient « Enregistrer »', (await avis()) === '' && apresCorrection.texte === 'Enregistrer',
      'avis « ' + await avis() + ' », bouton « ' + apresCorrection.texte + ' »');
    await enregistrer();
    ok('B. Le clic contrôle le nouveau montant et enregistre 200 000 (pas 1 500 000)', await finir('150000/5000000,200000/4850000'), nouveaux());

    /* D. le montant change pendant le controle (reponse lente) : c'est le nouveau montant qui est controle */
    await p.route('**/carnet-depot/regler/*/controle*', async (route) => { await new Promise((r) => setTimeout(r, 2500)); await route.continue(); });
    await ouvrir();
    await taper(160000);
    await enregistrer();
    await p.waitForTimeout(300);
    await taper(2000000);
    await p.waitForTimeout(6000);
    const armeD = await bouton();
    ok('D. Montant changé pendant le contrôle (160 000 → 2 000 000) : rien n\'est envoyé, 2 000 000 demande confirmation',
      nouveaux() === '150000/5000000,200000/4850000' && /^Confirmer 2.?000.?000 F$/.test(armeD.texte), armeD.texte + ' | ' + nouveaux());
    await p.unroute('**/carnet-depot/regler/*/controle*');
    await cliquer(p, FEN + ' button[text=Annuler]');
    await p.waitForTimeout(800);
    /* E. controle indisponible : pas d'envoi automatique, confirmation demandee */
    await p.route('**/carnet-depot/regler/*/controle*', (route) => route.abort());
    await ouvrir();
    await taper(170000);
    await enregistrer();
    await p.waitForTimeout(2500);
    const armeE = await bouton();
    ok('E. Contrôle indisponible : rien n\'est envoyé, le bouton demande confirmation et l\'avis le dit',
      nouveaux() === '150000/5000000,200000/4850000' && /^Confirmer/.test(armeE.texte) && /indisponible/.test(await avis()), armeE.texte + ' | ' + await avis() + ' | ' + nouveaux());
    await p.unroute('**/carnet-depot/regler/*/controle*');
    await cliquer(p, FEN + ' button[text=Annuler]');
    await p.waitForTimeout(800);

    /* C. gros versement voulu : second clic */
    await ouvrir();
    await taper(1500000);
    await enregistrer();
    await p.waitForFunction((f) => /Confirmer/.test((Ext.ComponentQuery.query(f)[0].down('toolbar[dock=bottom] button') || {}).text || ''), FEN, { timeout: 15000 }).catch(() => {});
    const armeC = await bouton();
    ok('C. 1 500 000 de nouveau : confirmation demandée (le plus gros récent est 200 000)', /^Confirmer/.test(armeC.texte) && /200.?000/.test(await avis()), armeC.texte + ' | ' + await avis());
    /* ergonomie, fenetre armee : avis et bouton visibles et cliquables aux trois tailles d'ecran */
    const tailles = [];
    for (const [w, h] of [[1366, 768], [1920, 1080], [1280, 600]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(500);
      tailles.push(await p.evaluate(([f, ww, hh]) => {
        const fen = Ext.ComponentQuery.query(f)[0], btn = fen.down('toolbar[dock=bottom] button'), a = fen.down('#avisMontant');
        const r = btn.getEl().dom.getBoundingClientRect(), ra = a.getEl().dom.getBoundingClientRect(), rf = fen.getEl().dom.getBoundingClientRect();
        const dessus = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { taille: ww + 'x' + hh, boutonVisible: r.top >= 0 && r.bottom <= hh && r.right <= ww, cliquable: !!dessus && btn.getEl().dom.contains(dessus),
          avisDansFenetre: ra.top >= rf.top && ra.bottom <= rf.bottom && ra.height > 0, texteEntier: r.width >= btn.getEl().dom.scrollWidth - 1,
          etatAvis: [a.isVisible(), a.hidden, Ext.ComponentQuery.query(f).length, fen.isVisible(), String(a.getValue()).slice(0, 40), btn.getText()],
          avis: [Math.round(ra.top), Math.round(ra.bottom), Math.round(ra.left), Math.round(ra.right)], fenetre: [Math.round(rf.top), Math.round(rf.bottom), Math.round(rf.left), Math.round(rf.right)] };
      }, [FEN, w, h]));
    }
    ok('Ergonomie : bouton « Confirmer » visible, non recouvert et lisible, avis dans la fenêtre (1366 × 768, 1920 × 1080, 1280 × 600)',
      tailles.every((t) => t.boutonVisible && t.cliquable && t.avisDansFenetre && t.texteEntier), JSON.stringify(tailles));
    /* la confirmation expire au bout de 5 s (les mesures ci-dessus prennent plus) : un clic la redemande, comme a l'ecran */
    if (!/^Confirmer/.test((await bouton()).texte)) {
      await enregistrer();
      await p.waitForFunction((f) => /Confirmer/.test((Ext.ComponentQuery.query(f)[0].down('toolbar[dock=bottom] button') || {}).text || ''), FEN, { timeout: 15000 });
    }
    await p.waitForTimeout(600);
    const requetesC = []; const suivre = (r) => { if (/carnet-depot\/regler/.test(r.url())) { requetesC.push(r.method() + ' ' + r.url().replace(/^.*regler/, '')); } };
    p.on('request', suivre);
    const avantClic = (await bouton()).texte;
    await enregistrer();
    await p.waitForTimeout(2500);
    const messagesC = await p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').map((m) => m.el.dom.textContent).join(' | '));
    p.off('request', suivre);
    ok('C. Second clic : 1 500 000 enregistré', await finir('150000/5000000,200000/4850000,1500000/4650000'),
      nouveaux() + ' ; bouton avant « ' + avantClic + ' » ; requêtes ' + requetesC.join(', ') + ' ; messages ' + messagesC);

    /* bilan avant / apres */
    const mvts = q("SELECT CONCAT(COUNT(*), '|', ROUND(COALESCE(SUM(m.int_AMOUNT), 0))) FROM t_mvt_caisse m WHERE m.str_NUM_PIECE_COMPTABLE IN"
      + " (SELECT id_dossier FROM reglement_carnet WHERE tierspayant_id='" + DEPOT + "')");
    ok('Bilan : 3 règlements, 3 mouvements de caisse (1 850 000), solde 3 150 000, montant restant de chaque règlement = solde après',
      mvts === '3|1850000' && solde() === SOLDE - 1850000
      && q("SELECT COUNT(*) FROM reglement_carnet WHERE tierspayant_id='" + DEPOT + "' AND id_dossier IS NOT NULL AND montant_restant <> montant_a_payer - montant_paye") === '0',
      mvts + ' ; solde ' + solde());
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', err.length === 0 && dialogues.length === 0, err.concat(dialogues).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await ENV_E2E.capture(p, 'reglement-montant-inhabituel').catch(() => {});
    await b.close();
    nettoyer();
    ok('Nettoyage : dépôt, règlements, mouvements et caisse d\'essai retirés',
      q("SELECT COUNT(*) FROM reglement_carnet WHERE tierspayant_id='" + DEPOT + "'") === '0'
      && q("SELECT COUNT(*) FROM t_tiers_payant WHERE lg_TIERS_PAYANT_ID='" + DEPOT + "'") === '0');
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
