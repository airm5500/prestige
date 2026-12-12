/* PLAN DU 29/11, POINT 3 : vente assurance, création d'un ayant droit : la zone « Ville », sans importance, est masquée.
 *
 * Par les vues (admin), à 1280×600 : SERVICE CLIENT > Ventes, « Nouvelle vente », « Assurance », client d'essai
 * cherché par son nom ; la fenêtre des ayants droit s'ouvre ; « Ajouter » :
 *  - la fenêtre « Ajout d'ayant droit » n'a plus de champ Ville visible ; Nom, Prénom, Matricule, Genre et Date de
 *    naissance restent visibles et entiers dans la fenêtre ; la fenêtre tient dans l'écran ;
 *  - Nom + Prénom + Matricule tapés, « Enregistrer » : un seul ayant droit créé pour ce client, avec ces valeurs
 *    (rapprochement écran de vente = base) ; ville vide (elle n'était de toute façon jamais enregistrée) ;
 *  - aucune erreur JavaScript ; jeu d'essai retiré (vente, client, ayants droit).
 */
const { chromium } = require('playwright-core');
/* ventes creees par cette execution : le nettoyage ne retire qu'elles, jamais celles d'un autre test (12/12) */
const VENTES_CREEES = require('../outils/ventes-creees');
const ENV_E2E = require('../outils/poste');
const { connexion, ouvrirMenu, cliquer } = require('../outils/vues');
const { execFileSync } = require('child_process');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 500) + ']' : '')); }
const DB = process.env.DB_TEST || ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', DB, '-sN', '--raw', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const P = 'E2EP3AD';
const ADMIN = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');

const ventesDuTest = () => q(`SELECT IFNULL(GROUP_CONCAT(CONCAT('''', lg_PREENREGISTREMENT_ID, '''')), '''-''') FROM t_preenregistrement
  WHERE dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${ADMIN}' AND ${VENTES_CREEES.filtreSql()}`);
function nettoyer() {
  const v = ventesDuTest();
  q(`DELETE FROM t_preenregistrement_compte_client_tiers_payent WHERE lg_PREENREGISTREMENT_ID IN (${v});
     DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID IN (${v});
     UPDATE t_preenregistrement SET lg_PARENT_ID = NULL WHERE lg_PREENREGISTREMENT_ID IN (${v});
     DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (${v});
     DELETE FROM t_ayant_droit WHERE lg_CLIENT_ID = '${P}-C';
     DELETE FROM t_compte_client_tiers_payant WHERE lg_COMPTE_CLIENT_TIERS_PAYANT_ID LIKE '${P}%';
     DELETE FROM t_compte_client WHERE lg_COMPTE_CLIENT_ID LIKE '${P}%';
     DELETE FROM t_client WHERE lg_CLIENT_ID LIKE '${P}%';`);
}

(async () => {
  let b = null;
  const erreurs = [];
  try {
    nettoyer();
    const tp = q(`SELECT lg_TIERS_PAYANT_ID FROM t_tiers_payant WHERE str_STATUT = 'enable' ORDER BY lg_TIERS_PAYANT_ID LIMIT 1`);
    q(`INSERT INTO t_client (lg_CLIENT_ID, str_CODE_INTERNE, str_FIRST_NAME, str_LAST_NAME, str_NUMERO_SECURITE_SOCIAL, lg_TYPE_CLIENT_ID, dt_CREATED, dt_UPDATED, str_STATUT)
         VALUES ('${P}-C', '${P}1', '${P}', 'ESSAI', '${P}MAT', '1', NOW(), NOW(), 'enable');
       INSERT INTO t_compte_client (lg_COMPTE_CLIENT_ID, lg_CLIENT_ID, str_STATUT, dt_CREATED, dt_UPDATED, dbl_PLAFOND, dbl_QUOTA_CONSO_MENSUELLE) VALUES ('${P}-K', '${P}-C', 'enable', NOW(), NOW(), 0, 0);
       INSERT INTO t_compte_client_tiers_payant (lg_COMPTE_CLIENT_TIERS_PAYANT_ID, lg_COMPTE_CLIENT_ID, lg_TIERS_PAYANT_ID, dt_CREATED, dt_UPDATED, str_STATUT,
         int_POURCENTAGE, int_PRIORITY, dbl_PLAFOND, dbl_QUOTA_CONSO_MENSUELLE, str_NUMERO_SECURITE_SOCIAL, db_PLAFOND_ENCOURS, db_CONSOMMATION_MENSUELLE, b_IsAbsolute, b_CANBEUSE)
         VALUES ('${P}-L1', '${P}-K', '${tp}', NOW(), NOW(), 'enable', 70, 1, 0, 0, '${P}MAT', 0, 0, 0, 1);
       INSERT INTO t_ayant_droit (lg_AYANTS_DROITS_ID, lg_CLIENT_ID, str_CODE_INTERNE, str_FIRST_NAME, str_LAST_NAME, str_NUMERO_SECURITE_SOCIAL, dt_CREATED, dt_UPDATED, str_STATUT)
         VALUES ('${P}-A', '${P}-C', '${P}A', '${P}', 'ESSAI', '${P}MAT', NOW(), NOW(), 'enable');`);
    ok('Précondition : client d\'essai assuré, un ayant droit (lui-même)', q(`SELECT COUNT(*) FROM t_ayant_droit WHERE lg_CLIENT_ID = '${P}-C'`) === '1');

    b = await ENV_E2E.lancer(chromium);
    const p = await b.newPage({ viewport: { width: 1280, height: 600 } });
    p.on('pageerror', (e) => erreurs.push(e.message));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(p, 'SERVICE CLIENT', 'Ventes');
    await p.waitForFunction(() => Ext.ComponentQuery.query('cloturerventemanager #addBtn').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await cliquer(p, 'cloturerventemanager #addBtn');
    await p.waitForFunction(() => Ext.ComponentQuery.query('doventemanager #typeVente').some((x) => x.isVisible(true)), null, { timeout: 60000 });
    await p.waitForTimeout(1500);
    const id = await p.evaluate(() => { const d = Ext.ComponentQuery.query('doventemanager #typeVente')[0].bodyEl.dom.querySelector('.seg-bouton[data-valeur="2"]'); d.id = 'e2e-seg-2'; return d.id; });
    await p.click('#' + id);
    await p.waitForTimeout(1500);
    await cliquer(p, 'doventemanager #contenu #clientSearchTextField');
    await p.keyboard.type(P, { delay: 20 });
    await p.keyboard.press('Enter');
    /* client unique : il est pris sur la vente ; la liste des ayants droit s'ouvre par le bouton de la carte de l'assure */
    await p.waitForFunction(() => { const c = testextjs.app.getController('VenteCtr').getClient(); return !!c && /E2EP3AD/.test(c.get('lgCLIENTID') || ''); }, null, { timeout: 30000 });
    await p.waitForTimeout(800);
    await cliquer(p, 'doventemanager #contenu #btnModifierAyant');
    await p.waitForFunction(() => Ext.ComponentQuery.query('ayantdroiGrid').some((w) => w.isVisible()), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    await cliquer(p, 'ayantdroiGrid #addBtnAyantDroit');
    await p.waitForFunction(() => Ext.ComponentQuery.query('window').some((w) => w.isVisible() && /Ajout d'ayant droit/.test(w.title || '')), null, { timeout: 30000 });
    await p.waitForTimeout(800);
    const f = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window').find((x) => x.isVisible() && /Ajout d'ayant droit/.test(x.title || ''));
      const r = w.getEl().dom.getBoundingClientRect(), champ = (n) => w.down('[name=' + n + ']');
      const vis = (n) => { const c = champ(n); if (!c || !c.isVisible(true)) { return false; } const z = c.getEl().dom.getBoundingClientRect(); return z.left >= r.left - 1 && z.right <= r.right + 1 && z.bottom <= r.bottom + 1 && z.width > 40; };
      return { ville: !!champ('lgVILLEID') && champ('lgVILLEID').isVisible(true), nom: vis('strFIRSTNAME'), prenom: vis('strLASTNAME'), matricule: vis('strNUMEROSECURITESOCIAL'),
        naissance: vis('dtNAISSANCE'), genre: !!w.down('radiogroup') && w.down('radiogroup').isVisible(true),
        fenetre: r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth }; });
    ok('Fenêtre « Ajout d\'ayant droit » : champ Ville masqué', f.ville === false, JSON.stringify(f));
    ok('Nom, Prénom, Matricule, Genre, Date de naissance visibles et entiers ; fenêtre dans l\'écran 1280×600',
      f.nom && f.prenom && f.matricule && f.naissance && f.genre && f.fenetre, JSON.stringify(f));

    const saisir = async (nom, texte) => { await cliquer(p, `window[title="Ajout d'ayant droit"] [name=${nom}]`); await p.keyboard.type(texte, { delay: 10 }); };
    await saisir('strFIRSTNAME', P + 'NOM');
    await saisir('strLASTNAME', 'PRENOM');
    await saisir('strNUMEROSECURITESOCIAL', P + 'AD2');
    const btn = await p.evaluate(() => { const w = Ext.ComponentQuery.query('window').find((x) => x.isVisible() && /Ajout d'ayant droit/.test(x.title || ''));
      const bt = w.query('button').find((x) => x.getText && x.getText() === 'Enregistrer'); return bt.getId(); });
    await p.click('#' + btn);
    await p.waitForTimeout(3000);
    const base = q(`SELECT CONCAT(str_FIRST_NAME, '|', str_LAST_NAME, '|', str_NUMERO_SECURITE_SOCIAL, '|', IFNULL(lg_VILLE_ID, '')) FROM t_ayant_droit
      WHERE lg_CLIENT_ID = '${P}-C' AND lg_AYANTS_DROITS_ID <> '${P}-A'`).split('\n').filter(Boolean);
    ok('« Enregistrer » : un seul nouvel ayant droit en base, avec les valeurs tapées, ville vide', base.length === 1 && base[0] === `${P}NOM|PRENOM|${P}AD2|`, JSON.stringify(base));
    const ecran = await p.evaluate(() => { const c = testextjs.app.getController('VenteCtr');
      return [c.getNomAyantDroit().getValue(), c.getPrenomAyantDroit().getValue(), c.getNumAyantDroit().getValue()].join('|'); });
    ok('Rapprochement : l\'ayant droit affiché sur la vente = celui enregistré', ecran === `${P}NOM|PRENOM|${P}AD2`, ecran);
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    try { nettoyer(); } catch (x) { ok('Nettoyage', false, x.message); }
    ok('Jeu d\'essai retiré (client, ayants droit, ventes)', q(`SELECT COUNT(*) FROM t_client WHERE lg_CLIENT_ID LIKE '${P}%'`) === '0'
      && q(`SELECT COUNT(*) FROM t_ayant_droit WHERE lg_CLIENT_ID LIKE '${P}%'`) === '0');
    if (b) { await b.close(); }
  }
  const n = res.filter((x) => !x.c).length;
  console.log('\n' + (res.length - n) + '/' + res.length + (n ? ' ECHEC' : ' OK'));
  process.exit(n ? 1 : 0);
})();
