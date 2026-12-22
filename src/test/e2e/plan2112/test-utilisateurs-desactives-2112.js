/* PLAN DU 21/12, POINT 6 : un utilisateur desactive ne s'affiche plus dans RH > Employes ni dans la messagerie interne.
 *
 * Jeu d'essai : comptes A (actif) et B, rattaches chacun a un employe, plus un employe sans compte ; un groupe avec A et
 * B ; un message lu de B au compte e2e, un message non lu de A. B est d'abord actif, puis desactive, puis reactive.
 * Controles par l'ecran : grille des employes, « Afficher les inactifs », PDF des employes = ecran, liste des collegues,
 * membres du groupe ; un non lu d'un desactive reste accessible ; rien n'est supprime ; tout revient a la reactivation.
 */
const A = require('../audits/commun');
const M = require('../messages/commun-messages');
const { ok, q, exec } = A;
const { A: CA, B: CB } = M.COMPTES;
const GROUPE = 'ZZE2E Desactives 2112';
const retirer = () => { exec("DELETE FROM t_employe WHERE id LIKE 'ZZE2E-DES-%' OR lg_USER_ID LIKE 'ZZE2E-MSG%'"); M.retirer(); };
const C_ = (l) => l.map((x) => `'${x}'`).join(',');
const statut = (v) => exec(`UPDATE t_user SET str_STATUT = '${v}' WHERE lg_USER_ID = '${CB.id}'`);

(async () => {
  retirer();
  const avant = M.compte() + '|' + q('SELECT COUNT(*) FROM t_employe');
  /* l'ouverture de RH rattache un employe a chaque utilisateur actif qui n'en a pas (synchronisation voulue) : ceux que
     le test provoque sont retires, par difference avec la liste d'avant */
  const employes0 = new Set(q('SELECT id FROM t_employe').split(/\r?\n/));
  const sansEmploye = q("SELECT IFNULL(GROUP_CONCAT(CONCAT('''', u.lg_USER_ID, '''')), '''-''') FROM t_user u WHERE u.str_STATUT = 'enable' AND NOT EXISTS (SELECT 1 FROM t_employe e WHERE e.lg_USER_ID = u.lg_USER_ID)");
  let s = null;
  try {
    M.creerComptes(['A', 'B']);
    exec(`INSERT INTO t_employe (id, matricule, nom, prenoms, statut, lg_USER_ID, created_at) VALUES ('ZZE2E-DES-A', 'ZZE2E-DES-A', 'ZZE2E DESACT', 'Actif', 'ACTIF', '${CA.id}', NOW()),
      ('ZZE2E-DES-B', 'ZZE2E-DES-B', 'ZZE2E DESACT', 'Parti', 'ACTIF', '${CB.id}', NOW()), ('ZZE2E-DES-C', 'ZZE2E-DES-C', 'ZZE2E DESACT', 'Sanscompte', 'ACTIF', NULL, NOW())`);
    s = await A.connecter();
    const { p, erreurs } = s;
    const get = (u) => p.evaluate(async (x) => (await fetch(x, { cache: 'no-store' })).json(), u);
    const employes = async (inactifs) => {
      await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('rhmanager', {}));
      await p.waitForFunction(() => { const m = Ext.ComponentQuery.query('rhmanager')[0]; return m && m.isVisible(true); }, null, { timeout: 30000 });
      await p.waitForTimeout(1500);
      await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('rhmanager #ongletEmployes')[0].tab.getId())); await p.waitForTimeout(1200);
      await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('rhmanager #rechercheEmploye')[0].inputEl.dom.id)); await p.keyboard.press('Control+A'); await p.keyboard.type('ZZE2E-DES'); await p.keyboard.press('Enter');
      await p.waitForTimeout(1500);
      if (inactifs) { await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('rhmanager #inactifs')[0].inputEl.dom.id)); await p.waitForTimeout(1500); }
      return p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletEmployes')[0]; return g.getView().getNodes().map((n) => n.innerText.replace(/\s+/g, ' ')).filter((t) => /ZZE2E-DES/.test(t)).map((t) => t.match(/ZZE2E-DES-./)[0].slice(-1) + (/Désactivé/.test(t) ? '*' : '')).sort().join(','); });
    };
    ok('Témoin : B actif, les 3 employés affichés', await employes(false) === 'A,B,C');
    statut('disable');
    const vus = await employes(false);
    ok('B désactivé : retiré de la liste des employés (A et l\'employé sans compte restent)', vus === 'A,C', vus);
    const { lirePdf } = require('./pdf'), pdf = async (i) => [...new Set((await lirePdf(p, '../api/v1/rh/edition/employes/pdf?query=ZZE2E-DES&inactifs=' + i)).texte.match(/ZZE2E-DES-./g) || [])].map((x) => x.slice(-1)).sort().join(',');
    ok('PDF des employés = écran (B absent ; présent avec les inactifs)', await pdf(false) === 'A,C' && await pdf(true) === 'A,B,C', await pdf(false) + ' / ' + await pdf(true));
    const autres = (await get('../api/v1/rh/employes?inactifs=false')).data.filter((x) => /ZZE2E-DES/.test(x.matricule)).length;
    ok('Équipes, badges, absences et pointage : liste inchangée (B y reste)', autres === 3, autres);
    const tous = await employes(true);
    ok('« Afficher les inactifs » : B revient, marqué « Désactivé »', tous === 'A,B*,C', tous);
    ok('Employé conservé en base, statut inchangé', q("SELECT statut FROM t_employe WHERE id = 'ZZE2E-DES-B'") === 'ACTIF');
    statut('enable');

    /* messagerie : meme API que l'ecran, puis l'ecran */
    const R = q("SELECT 1") && await p.evaluate(() => { const c = Ext.ClassManager.get('testextjs.view.commandemanagement.MessagesInternes'); return !!c; });
    ok('Précondition : écran des messages chargé', R);
    exec(`INSERT INTO t_groupe_utilisateur (id, nom, cree_par, cree_le) VALUES ('ZZE2E-G2112', '${GROUPE}', '${A.ADMIN}', NOW()); INSERT INTO t_groupe_utilisateur_membre (groupe_id, user_id) VALUES ('ZZE2E-G2112', '${CA.id}'), ('ZZE2E-G2112', '${CB.id}')`);
    exec(`INSERT INTO t_message_interne (id, expediteur_id, texte, cree_le) VALUES ('ZZE2E-M1', '${CB.id}', 'ZZE2E-lu', NOW()), ('ZZE2E-M2', '${CA.id}', 'ZZE2E-nonlu', NOW());
      INSERT INTO t_message_interne_dest (message_id, destinataire_id, signale_le, lu_le) VALUES ('ZZE2E-M1', '${A.ADMIN}', NOW(), NOW()), ('ZZE2E-M2', '${A.ADMIN}', NOW(), NULL)`);
    const ecran = async () => { await M.ouvrirMessages(p); await p.waitForTimeout(1800);
      const collegues = await p.evaluate(() => Ext.ComponentQuery.query('messagesinternes gridpanel').filter((g) => g.isVisible(true)).map((g) => g.getView().getEl().dom.innerText).join('\n'));
      const g = await get('../api/v1/messages-internes/groupes');
      const x = (g.data || []).find((o) => o.nom === GROUPE) || {};
      await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('rhmanager', {})); await p.waitForTimeout(800);
      return { A: collegues.includes(M.nomComplet(CA)), B: collegues.includes(M.nomComplet(CB)), groupe: JSON.stringify(x) }; };
    let e = await ecran();
    ok('Témoin : A et B listés, tous deux membres du groupe', e.A && e.B && e.groupe.includes(CB.id) && e.groupe.includes(CA.id), JSON.stringify(e));
    statut('disable');
    e = await ecran();
    ok('B désactivé : retiré de la liste des collègues, A reste', e.A && !e.B, JSON.stringify(e));
    ok('B désactivé : retiré des membres affichés du groupe, A reste', !e.groupe.includes(CB.id) && !e.groupe.includes(M.nomComplet(CB)) && e.groupe.includes(CA.id), e.groupe);
    exec(`UPDATE t_message_interne_dest SET lu_le = NULL WHERE message_id = 'ZZE2E-M1' AND destinataire_id = '${A.ADMIN}'`);
    e = await ecran();
    ok('B désactivé avec un message non lu : encore listé (la pastille peut être vidée)', e.B, JSON.stringify(e));
    ok('Rien supprimé : message et appartenance au groupe en base', q(`SELECT CONCAT((SELECT COUNT(*) FROM t_message_interne WHERE id = 'ZZE2E-M1'), (SELECT COUNT(*) FROM t_groupe_utilisateur_membre WHERE groupe_id = 'ZZE2E-G2112'))`) === '12');
    const ren = await p.evaluate(async ([g, a]) => (await (await fetch('../api/v1/messages-internes/groupes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: 'ZZE2E-G2112', nom: g + ' bis', membres: [a] }) })).json()), [GROUPE, CA.id]);
    ok('Groupe renommé pendant la désactivation : B garde son appartenance', ren.success !== false && q("SELECT COUNT(*) FROM t_groupe_utilisateur_membre WHERE groupe_id = 'ZZE2E-G2112'") === '2' && /bis$/.test(q("SELECT nom FROM t_groupe_utilisateur WHERE id = 'ZZE2E-G2112'")), JSON.stringify(ren));
    exec(`UPDATE t_groupe_utilisateur SET nom = '${GROUPE}' WHERE id = 'ZZE2E-G2112'`);
    exec(`UPDATE t_message_interne_dest SET lu_le = NOW() WHERE message_id = 'ZZE2E-M1' AND destinataire_id = '${A.ADMIN}'`); statut('enable');
    e = await ecran();
    ok('B réactivé : de nouveau listé et membre du groupe', e.B && e.groupe.includes(CB.id));
    ok('Aucune erreur JavaScript', !erreurs.length, erreurs.join(' | '));
  } catch (e) { ok('Parcours sans exception', false, e.stack); }
  finally { if (s) { await s.b.close().catch(() => {}); } retirer();
    const crees = q(`SELECT id FROM t_employe WHERE lg_USER_ID IN (${sansEmploye}) AND created_at >= '${A.DEBUT}'`).split(/\r?\n/).filter((x) => x && !employes0.has(x)); if (crees.length) { exec(`DELETE FROM t_employe WHERE id IN (${C_(crees)})`); } }
  ok('Bilan : tout est retiré', M.compte() + '|' + q('SELECT COUNT(*) FROM t_employe') === avant);
  process.exit(A.bilan() ? 1 : 0);
})();
