/* ECRAN DE VENTE VIDE (retour du 01/12, point 1) : « un ecran sur lequel il y avait un produit ajoute puis supprime ne
 * doit pas poser la question d'abandon : si l'ecran est vide, on met quoi en attente ou on abandonne quoi ? »
 * Avant : apres la suppression du dernier produit, « Retour » ouvrait la fenetre « Mettre en attente / Abandonner » ;
 * par le menu, rien n'etait demande mais la vente vide restait « en cours », passait « interrompue » et le bandeau la
 * reproposait (« Saisie interrompue : vente N (0 ligne(s)) »).
 * Par les vues (admin), SERVICE CLIENT > Ventes > Nouvelle vente :
 *  1. produit tape (quantite 1), ligne supprimee par son icone, « Retour » : aucune fenetre, l'ecran est quitte ; la
 *     vente vide est retiree (ni en cours, ni en attente, ni interrompue) ;
 *  2. meme chose, produit tape deux fois (quantite 2), sortie par le menu : aucune fenetre, vente vide retiree ;
 *  3. controle : produit garde, « Retour » -> la fenetre est toujours proposee ; « Mettre en attente » -> vente en
 *     attente, quantite et montant inchanges ;
 *  4. l'ecran de vente rouvert ne propose aucune saisie interrompue vide ;
 *  aucune erreur JavaScript, aucune fenetre du navigateur ; ventes d'essai retirees.
 * Lancement seul : node src/test/e2e/vente/test-vente-vide-sortie-0112.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer, texteMessage, repondre } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const [CIP, PU] = q("SELECT f.int_CIP, f.int_PRICE FROM t_famille f JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '1'"
  + " WHERE f.str_STATUT = 'enable' AND s.int_NUMBER_AVAILABLE > 20 AND f.int_PRICE > 0 AND COALESCE(f.bool_DECONDITIONNE, 0) = 0 AND COALESCE(f.lg_FAMILLE_PARENT_ID, '') = ''"
  + " AND f.int_CIP REGEXP '^[0-9]{6,}$' ORDER BY f.int_CIP LIMIT 1").split('\t');
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const etat = (id) => q(`SELECT IFNULL(MAX(CONCAT_WS('|', IFNULL(etat_saisie, '-'), str_STATUT, b_IS_CANCEL)), 'retiree') FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
const vivante = (e) => /^(EN_COURS|EN_ATTENTE|INTERROMPUE|-)\|(is_Process|pending)\|0$/.test(e);
const PRODUIT = 'doventemanager #contenu [xtype=fieldcontainer] #produit';
const GRILLE = 'doventemanager #contenu #gridContainer #venteGrid';

(async () => {
  const b = await ENV_E2E.lancer(chromium);
  const p = await (await b.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const erreurs = [], dialogues = [], ventes = [];
  p.on('pageerror', (e) => erreurs.push(e.message));
  p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
  const courante = () => p.evaluate(() => { const c = testextjs.app.getController('VenteCtr').current; return c ? c.lgPREENREGISTREMENTID : null; });
  const lignes = () => p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x ? x.getStore().getCount() : -1; }, GRILLE);
  /* fenetre en position fixe : visible si elle a une taille et n'est pas masquee */
  const fenetre = () => p.evaluate(() => { const f = document.getElementById('psv-fenetre'); if (!f) { return false; }
    const r = f.getBoundingClientRect(), st = getComputedStyle(f); return r.width > 0 && r.height > 0 && st.display !== 'none' && st.visibility !== 'hidden'; });
  const bandeau = () => p.evaluate(() => { const x = document.getElementById('psv-bandeau'); return x && x.style.display !== 'none' ? x.textContent : ''; });
  const nouvelleVente = async () => {
    await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await cliquer(p, 'cloturerventemanager #addBtn');
    await p.waitForFunction((r) => Ext.ComponentQuery.query(r).some((x) => x.isVisible(true)), PRODUIT, { timeout: 60000 });
    await p.waitForTimeout(1500);
  };
  const taper = async () => {
    await cliquer(p, PRODUIT);
    await p.keyboard.press('Control+A');
    await p.keyboard.type(CIP, { delay: 15 });
    const rep = p.waitForResponse((r) => /\/vente\/add\/(item|vno)/.test(r.url()), { timeout: 60000 });
    await p.keyboard.press('Enter');
    await rep;
    await p.waitForTimeout(1500);
    const m = await texteMessage(p);
    if (m) { await repondre(p, 'ok').catch(() => {}); }
  };
  const supprimerLigne = async () => {
    await p.evaluate((g) => { const x = Ext.ComponentQuery.query(g)[0]; const n = x.getView().getNode(0);
      const ic = n && n.querySelector('.x-action-col-icon'); if (ic) { ic.setAttribute('data-e2e', 'suppr'); } }, GRILLE);
    await p.click('[data-e2e=suppr]');
    await p.waitForTimeout(800);
    const m = await texteMessage(p);
    if (m) { await repondre(p, 'oui').catch(() => repondre(p, 'ok')).catch(() => {}); }
    await p.waitForFunction((g) => { const x = Ext.ComponentQuery.query(g)[0]; return x && x.getStore().getCount() === 0; }, GRILLE, { timeout: 15000 }).catch(() => {});
    await p.waitForTimeout(1000);
  };
  const retour = async () => {
    await cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnGoBack');
    await p.waitForTimeout(2500);
  };
  const attendreEtat = async (id, f, ms) => { const fin = Date.now() + (ms || 15000); while (Date.now() < fin && !f(etat(id))) { await pause(500); } return etat(id); };
  try {
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');

    /* ---- 1. produit tape puis supprime, Retour ---- */
    await nouvelleVente();
    await taper();
    const v1 = await courante(); ventes.push(v1);
    ok('1. Précondition : produit tapé, vente créée (1 ligne)', !!v1 && await lignes() === 1, v1);
    await supprimerLigne();
    ok('1. Ligne supprimée : écran vide', await lignes() === 0);
    await retour();
    const f1 = await fenetre();
    ok('1. Écran vide, « Retour » : aucune question (ni attente ni abandon)', !f1);
    if (f1) { await p.locator('#psv-choix-abandonner').click().catch(() => {}); await p.waitForTimeout(2500); }
    const e1 = await attendreEtat(v1, (e) => !vivante(e));
    ok('1. La vente vide est retirée (ni en cours, ni en attente, ni interrompue)', !vivante(e1), e1);
    ok('1. L\'écran de vente est quitté', await p.evaluate(() => !Ext.ComponentQuery.query('doventemanager').some((x) => x.isVisible(true))));

    /* ---- 2. produit tape deux fois puis supprime, sortie par le menu ---- */
    await nouvelleVente();
    await taper();
    await taper();
    const v2 = await courante(); ventes.push(v2);
    const qte2 = q(`SELECT IFNULL(SUM(int_QUANTITY), 0) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${v2}'`);
    ok('2. Précondition : quantité 2 en base, 1 ligne à l\'écran', qte2 === '2' && await lignes() === 1, qte2);
    await supprimerLigne();
    await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
    await p.waitForTimeout(2500);
    const f2 = await fenetre();
    ok('2. Écran vide, sortie par le menu : aucune question', !f2);
    if (f2) { await p.locator('#psv-choix-abandonner').click().catch(() => {}); await p.waitForTimeout(2500); }
    const e2 = await attendreEtat(v2, (e) => !vivante(e));
    ok('2. La vente vide est retirée', !vivante(e2), e2);

    /* ---- 3. controle : produit garde, la question reste ---- */
    await nouvelleVente();
    await taper();
    const v3 = await courante(); ventes.push(v3);
    const avant3 = q(`SELECT CONCAT_WS('|', p.int_PRICE, (SELECT SUM(d.int_QUANTITY) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${v3}'`);
    await retour();
    ok('3. Contrôle : produit gardé, « Retour » -> la question est posée', await fenetre());
    await p.locator('#psv-choix-attente').click().catch(() => {});
    const e3 = await attendreEtat(v3, (e) => e.startsWith('EN_ATTENTE'));
    const apres3 = q(`SELECT CONCAT_WS('|', p.int_PRICE, (SELECT SUM(d.int_QUANTITY) FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)) FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${v3}'`);
    ok('3. « Mettre en attente » : vente en attente, montant et quantité inchangés', e3.startsWith('EN_ATTENTE') && apres3 === avant3 && avant3 === PU + '|1', e3 + ' ' + avant3 + ' / ' + apres3);

    /* garde du serveur : une vente qui a un produit n'est jamais retiree par ce chemin (grille pas encore chargee) */
    const refus = await p.evaluate((id) => fetch('../api/v1/vente-saisie/' + id + '/retirer-vide', { method: 'POST' }).then((r) => r.json()), v3);
    ok('3. Serveur : « retirer la vente vide » refusé pour une vente qui a un produit, vente intacte',
      refus && refus.success === false && etat(v3).startsWith('EN_ATTENTE') && apres3 === avant3, JSON.stringify(refus) + ' ' + etat(v3));
    /* bilan du journal des ventes en saisie : un abandon admis par vente vide, un seul ; aucun pour la vente gardee */
    const journal = (id) => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT(geste, ':', admis) ORDER BY id), '') FROM vente_journal_saisie WHERE vente_id = '${id}' AND geste IN ('RETOUR_SUPPRIMER', 'INTERROMPRE')`);
    ok('Bilan : journal, un abandon tracé par vente vide (aucune interruption), aucun pour la vente gardée',
      journal(v1) === 'RETOUR_SUPPRIMER:1' && journal(v2) === 'RETOUR_SUPPRIMER:1' && !/RETOUR_SUPPRIMER:1/.test(journal(v3)),
      [v1, v2, v3].map(journal).join(' ; '));

    /* ---- 4. pas de bandeau pour une saisie vide ---- */
    await nouvelleVente();
    await p.waitForTimeout(3000);
    const b4 = await bandeau();
    ok('4. Écran rouvert : aucune saisie interrompue vide proposée', !/0 ligne/.test(b4) && (b4 === '' || ventes.slice(0, 2).every((v) => b4.indexOf(v) < 0)), b4);
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', erreurs.length === 0 && dialogues.length === 0, erreurs.concat(dialogues).join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    for (const id of ventes.filter(Boolean)) {
      if (vivante(etat(id))) {
        if (!etat(id).startsWith('EN_ATTENTE') && !etat(id).startsWith('-')) { q(`UPDATE t_preenregistrement SET etat_saisie = 'EN_ATTENTE' WHERE lg_PREENREGISTREMENT_ID = '${id}'`); }
        await p.evaluate((x) => fetch('../api/v1/ventestats/remove/' + x, { method: 'POST' }), id).catch(() => {});
      }
    }
    await b.close();
    ok('Ventes d\'essai retirées', ventes.filter(Boolean).every((id) => !vivante(etat(id))), ventes.map(etat).join(' ; '));
  }
  const ko = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' ECHEC' : ' OK'));
  process.exit(ko ? 1 : 0);
})();
