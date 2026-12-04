/* GESTION ETIQUETTE > « Creer » : FENETRE FERMEE AVANT LA FIN DU CHARGEMENT DU PANIER (journal de capitale, 03/12/2026
 * 14:37, poste 192.168.1.88).
 *
 * Constat : TypeError « can't access property "getStore", OGrid is undefined » (addBis.js:446, onStoreLoad). A
 * l'ouverture, la fenetre d'etiquetage massif charge le panier (GET etiquette-panier) ; si la fenetre est fermee
 * (Annuler, Echap, croix) avant la reponse, le rappel cherche la grille et le bouton « Imprimer » deja detruits.
 * Attendu : aucune erreur JavaScript, la liste des etiquettes reste affichee ; quand la fenetre reste ouverte, le
 * bouton d'impression suit toujours le panier (actif si le panier a des lignes, inactif s'il est vide).
 *
 * Vrai chemin (admin) : menu de la gestion des etiquettes, bouton « Creer », puis fermeture par « Annuler », par Echap
 * et par la croix, chacune avant la reponse du panier (reponse retardee de 3 s dans le navigateur, comme sur un poste
 * charge). Puis une ouverture normale, panier vide puis panier a une ligne (ajout direct en base, retire a la fin).
 * Controles :
 *  - trois fermetures rapides : aucune erreur JavaScript, aucune fenetre du navigateur, fenetre detruite, liste
 *    affichee ;
 *  - coherence : bouton d'impression inactif panier vide, actif panier non vide ; grille = base (lignes en preparation) ;
 *  - bilan : panier identique avant / apres.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu, cliquer } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const MARQUE = 'ZZE2E-ETQ-0412';
const enPrep = () => Number(q("SELECT COUNT(*) FROM t_etiquette WHERE str_STATUT = 'is_Process'"));
const retirer = () => q(`DELETE FROM t_etiquette WHERE str_CODE = '${MARQUE}'`);

(async () => {
  retirer();
  const total0 = enPrep();
  const b = await ENV_E2E.lancer(chromium);
  try {
    const p = await (await b.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
    const erreurs = [], dialogues = [];
    let retard = 0;
    p.on('pageerror', (e) => erreurs.push(e.message));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    /* reponse du panier retardee (pas celle de la recherche d'articles) */
    await p.route(/\/api\/v1\/etiquette-panier(\?.*)?$/, async (route) => {
      if (retard && route.request().method() === 'GET') { await new Promise((r) => setTimeout(r, retard)); }
      route.continue().catch(() => {});
    });
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    const lib = await p.evaluate(() => { const n = Ext.ComponentQuery.query('navigation')[0].getStore().getRootNode().findChild('id', 'etiquette', true);
      return n ? [n.parentNode.get('text'), n.get('text')] : null; });
    if (!lib) { throw new Error('menu etiquette absent pour ce compte'); }
    await ouvrirMenu(p, lib[0], lib[1]);
    await p.waitForFunction(() => Ext.ComponentQuery.query('etiquette').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await p.waitForTimeout(2000);

    const ouvrir = async () => {
      await cliquer(p, 'etiquette button[text=Creer]');
      await p.waitForFunction(() => Ext.getCmp('gridpanelID') && Ext.getCmp('gridpanelID').isVisible(true), null, { timeout: 30000 });
    };
    const etat = () => p.evaluate(() => ({ fenetre: Ext.ComponentQuery.query('doEtiquette').length,
      liste: Ext.ComponentQuery.query('etiquette').some((x) => x.isVisible(true)) }));
    const fermetures = {
      Annuler: async () => cliquer(p, 'doEtiquette button[text=Annuler]'),
      Echap: async () => { await p.keyboard.press('Escape'); },
      croix: async () => { await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('doEtiquette')[0].up('window').down('tool[type=close]').getEl().dom.id)); }
    };
    for (const [nom, fermer] of Object.entries(fermetures)) {
      erreurs.length = 0; dialogues.length = 0;
      retard = 3000;
      await ouvrir();
      await p.waitForTimeout(300);
      await fermer();
      await p.waitForTimeout(5000);
      retard = 0;
      const e = await etat();
      ok(`Fermeture par ${nom} avant la réponse du panier : aucune erreur JavaScript, aucune fenêtre du navigateur`,
        erreurs.length === 0 && dialogues.length === 0, erreurs.concat(dialogues).join(' | '));
      ok(`Fermeture par ${nom} : fenêtre fermée, liste des étiquettes affichée`, e.fenetre === 0 && e.liste, JSON.stringify(e));
    }

    /* ouverture normale : le bouton d'impression suit le panier */
    const bouton = async () => {
      await ouvrir();
      await p.waitForFunction(() => !Ext.getCmp('gridpanelID').getStore().isLoading(), null, { timeout: 30000 });
      await p.waitForTimeout(800);
      const r = await p.evaluate(() => ({ actif: !Ext.getCmp('btn_loturer').isDisabled(), lignes: Ext.getCmp('gridpanelID').getStore().getCount() }));
      await cliquer(p, 'doEtiquette button[text=Annuler]');
      await p.waitForTimeout(1500);
      return r;
    };
    erreurs.length = 0; dialogues.length = 0;
    const vide = total0 === 0;
    const r1 = await bouton();
    ok(`Panier ${vide ? 'vide' : 'à ' + total0 + ' ligne(s)'} : bouton d'impression ${vide ? 'inactif' : 'actif'}, grille = base`,
      r1.actif === !vide && r1.lignes === Math.min(total0, r1.lignes) && (r1.lignes > 0) === !vide, JSON.stringify(r1) + ' base ' + total0);
    if (vide) {
      const f = q(`SELECT f.lg_FAMILLE_ID FROM t_famille f WHERE f.str_STATUT = 'enable' ORDER BY f.lg_FAMILLE_ID LIMIT 1 OFFSET 200`);
      q(`INSERT INTO t_etiquette (lg_ETIQUETTE_ID, str_CODE, str_STATUT, lg_FAMILLE_ID, int_NUMBER, dt_CREATED, dt_UPDATED)
         VALUES (UUID(), '${MARQUE}', 'is_Process', '${f}', '1', NOW(), NOW())`);
      const r2 = await bouton();
      ok('Panier à une ligne : bouton d\'impression actif, une ligne dans la grille', r2.actif && r2.lignes === enPrep(), JSON.stringify(r2) + ' base ' + enPrep());
    }
    ok('Aucune erreur JavaScript sur les ouvertures normales', erreurs.length === 0, erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    await b.close();
    retirer();
    ok('Remise en état : panier comme avant', enPrep() === total0, enPrep() + ' / ' + total0);
  }
  const n = res.filter((r) => r.c).length;
  console.log('===== ' + n + '/' + res.length + (n === res.length ? ' PASS' : ' ECHEC') + ' =====');
  process.exit(n === res.length ? 0 : 1);
})();
