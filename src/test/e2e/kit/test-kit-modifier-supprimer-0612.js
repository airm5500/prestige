/* RETOUR DU 06/12/2026, KIT, POINTS 3 ET 4 : « on doit pouvoir modifier, supprimer un kit existant avec un privilege » ;
 * « toutes les modifications, creations, suppressions ou desactivations doivent etre retracees ».
 * Avant : un kit deja vendu ne se supprimait jamais (« desactivez-le ») ; modifier et supprimer n'avaient pas de droit
 * propre (P_KIT_GERER, celui de la creation) ; rien n'etait ecrit dans le journal.
 *
 * Parcours du menu Kits, joue a la souris :
 *  1. sans le droit P_KIT_MODIFIER (P_SM_KITS et P_KIT_GERER seulement) : « Nouveau kit », produits, « Enregistrer » :
 *     kit cree ; sur ce kit existant, ni « Enregistrer » ni « Supprimer », code et nom en lecture seule ; le serveur
 *     refuse la modification et la suppression ; « Désactiver » (confirme dans le bouton) puis « Activer » ;
 *  2. avec P_KIT_MODIFIER (nouvelle connexion) : nom modifie et enregistre (kit jamais vendu : meme id, version 1) ;
 *     kit vendu (trace kit_vente posee en base) : « Enregistrer » > « Nouvelle version ? » : version 2 ; « Supprimer »
 *     > « Supprimer ? » : version 2 SUPPRIME (code libre), plus dans la liste, lisible avec « Versions archivées »,
 *     plus propose a la vente ; la vente deja faite garde sa version ;
 *     second kit jamais vendu : « Supprimer » : retire de la base ;
 *  3. JOURNAL (type « Kits ») : chaque operation a sa ligne, ni plus ni moins (bilan), avec l'utilisateur et le code ;
 *     rapprochement : journal de l'ecran (API du menu Journal) = base (t_event_log).
 * Jeu d'essai retire : kits ZZK..., traces kit_vente, lignes de journal des kits ZZK, droits du test (remis comme avant).
 *   BASE=http://localhost:17090/prestige node src/test/e2e/kit/test-kit-modifier-supprimer-0612.js
 */
const K = require('./commun-kit');
const { L, A, q, exec, ok, vues } = K;

const ECRAN = 'kitsmanager';
const fiche = (s) => ECRAN + ' #kitFiche ' + s;
const MODIF = 'P_KIT_MODIFIER';

async function taper(p, requete, texte) {
  await vues.cliquer(p, requete);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(texte), { delay: 25 });
}
async function ajouterProduit(p, produit, qte) {
  const cip = L.cip(produit);
  await taper(p, fiche('#kitProduit'), cip);
  const item = p.locator('.x-boundlist-item:visible').filter({ hasText: cip }).first();
  await item.waitFor({ timeout: 20000 });
  await item.click();
  await taper(p, fiche('#kitQuantite'), qte);
  await p.keyboard.press('Enter');
  await p.waitForTimeout(400);
}
/* clic (ou deux clics : confirmation dans le bouton) sur un bouton de la fiche ; rend la reponse du serveur */
async function bouton(p, s, deuxClics, motif) {
  if (deuxClics) {
    await vues.cliquer(p, fiche(s));
    await p.waitForTimeout(700);
  }
  const rep = p.waitForResponse((r) => motif.test(r.url().split('?')[0]) && r.request().method() !== 'GET', { timeout: 30000 });
  await vues.cliquer(p, fiche(s));
  const o = await (await rep).json().catch(() => ({}));
  await p.waitForTimeout(1500);
  return o;
}
const KITS = /\/api\/v1\/kits(\/\d+(\/activer)?)?$/;
const visibleBouton = (p, s) => p.evaluate((r) => { const b = Ext.ComponentQuery.query(r)[0]; return !!b && b.isVisible(true); }, s);
const lectureSeule = (p) => p.evaluate(() => { const f = Ext.ComponentQuery.query('kitsmanager')[0]; return f.down('#kitCode').readOnly && f.down('#kitLibelle').readOnly; });
const kitEcran = (p) => p.evaluate(() => Ext.ComponentQuery.query('kitsmanager')[0].kit);
const kitBase = (code) => q(`SELECT CONCAT_WS('|', id, version, statut, IFNULL(code_actif, 'NULL'), libelle) FROM kit WHERE code = '${code}' ORDER BY version DESC LIMIT 1`);

async function ouvrirMenu(p) {
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  await L.ouvrirEcran(p, ECRAN);
  await L.visible(p, ECRAN + ' #kitGrille');
}
async function chercherEtOuvrir(p, code) {
  await taper(p, ECRAN + ' #kitRecherche', code);
  await p.keyboard.press('Enter');
  const ligne = p.locator('.x-grid-row:visible').filter({ hasText: code }).first();
  await ligne.waitFor({ timeout: 20000 });
  await ligne.click();
  await p.waitForFunction((c) => { const f = Ext.ComponentQuery.query('kitsmanager')[0]; return f.kit && f.kit.code === c; }, code, { timeout: 20000 });
  await p.waitForTimeout(500);
}
async function creerKit(p, code, nom, P) {
  await vues.cliquer(p, ECRAN + ' #kitNouveau');
  await taper(p, fiche('#kitCode'), code);
  await taper(p, fiche('#kitLibelle'), nom);
  await ajouterProduit(p, P[0], 2);
  await ajouterProduit(p, P[1], 1);
  return bouton(p, '#kitEnregistrer', false, KITS);
}

(async () => {
  let sess = null;
  /* droit P_KIT_MODIFIER du role du compte de test : retire le temps de la partie 1, remis a la fin */
  const ROLE = q(`SELECT ru.lg_ROLE_ID FROM t_role_user ru JOIN t_user u ON u.lg_USER_ID = ru.lg_USER_ID WHERE u.str_LOGIN = '${A.ENV_E2E.LOGIN}' LIMIT 1`);
  const PRIV = q(`SELECT lg_PRIVELEGE_ID FROM t_privilege WHERE str_NAME = '${MODIF}'`);
  const avant = PRIV ? q(`SELECT lg_ROLE_PRIVILEGE FROM t_role_privelege WHERE lg_ROLE_ID = '${ROLE}' AND lg_PRIVILEGE_ID = '${PRIV}' AND lg_ROLE_PRIVILEGE NOT LIKE 'ZZK-DROIT-%' LIMIT 1`) : '';
  const remettre = () => { if (avant) { exec(`INSERT IGNORE INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES ('${avant}', '${ROLE}', '${PRIV}', NOW(), NOW())`); } };
  try {
    ok('Précondition : le droit « ' + MODIF + ' » existe (migration V8.3.2)', !!PRIV, PRIV);
    K.nettoyerKits();
    K.accorderDroits(['P_SM_KITS', 'P_KIT_GERER']);
    if (avant) { exec(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${avant}'`); }
    const P = [L.produitSimple(81), L.produitSimple(82)];
    const suf = Date.now().toString().slice(-5);
    const A1 = K.PREFIXE + '-M' + suf, B1 = K.PREFIXE + '-S' + suf;
    const journal0 = q("SELECT COUNT(*) FROM t_event_log WHERE str_TYPE_LOG LIKE 'ZZK%'");
    ok('Précondition : aucune ligne de journal des kits du test', journal0 === '0', journal0);

    /* ---------- 1. sans P_KIT_MODIFIER */
    sess = await A.connecter();
    let p = sess.p;
    await p.setViewportSize({ width: 1366, height: 768 });
    await ouvrirMenu(p);
    const c1 = await creerKit(p, A1, 'ZZK KIT MODIF ' + suf, P);
    ok('1. Sans le droit de modifier : création du kit (droit P_KIT_GERER)', c1.success === true, JSON.stringify(c1));
    const idA = c1.id;
    await chercherEtOuvrir(p, A1);
    ok('1. Kit existant, sans le droit de modifier : « Enregistrer » et « Supprimer » absents', !(await visibleBouton(p, fiche('#kitEnregistrer'))) && !(await visibleBouton(p, fiche('#kitSupprimer'))));
    ok('1. Code et nom en lecture seule', await lectureSeule(p));
    const api = (m, u, d) => p.evaluate(([m, u, d]) => fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: d ? JSON.stringify(d) : undefined })
      .then((r) => r.text().then((t) => ({ status: r.status, t }))), [m, u, d]);
    const rPut = await api('PUT', '../api/v1/kits/' + idA, { code: A1, libelle: 'ZZK PIRATE', composants: [{ produitId: P[0].id, quantite: 1 }, { produitId: P[1].id, quantite: 1 }] });
    const rDel = await api('DELETE', '../api/v1/kits/' + idA);
    ok('1. Serveur : modification et suppression refusées sans le droit (403), kit inchangé', rPut.status === 403 && rDel.status === 403
      && kitBase(A1) === `${idA}|1|ACTIF|${A1}|ZZK KIT MODIF ${suf}`, rPut.status + ' ' + rDel.status + ' ' + kitBase(A1));
    ok('1. « Désactiver » visible (droit P_KIT_GERER)', await visibleBouton(p, fiche('#kitActiver')));
    const d1 = await bouton(p, '#kitActiver', true, KITS);
    ok('1. « Désactiver » confirmé dans le bouton : kit INACTIF', d1.success === true && kitBase(A1).includes('|INACTIF|'), kitBase(A1));
    await chercherEtOuvrir(p, A1);
    const d2 = await bouton(p, '#kitActiver', false, KITS);
    ok('1. « Activer » : kit ACTIF', d2.success === true && kitBase(A1).includes('|ACTIF|'), kitBase(A1));
    ok('1. Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
    await sess.b.close().catch(() => {});

    /* ---------- 2. avec P_KIT_MODIFIER : nouvelle connexion (droits lus a la connexion) */
    K.accorderDroits(['P_SM_KITS', 'P_KIT_GERER', MODIF]);
    sess = await A.connecter();
    p = sess.p;
    await p.setViewportSize({ width: 1366, height: 768 });
    await ouvrirMenu(p);
    await chercherEtOuvrir(p, A1);
    ok('2. Avec le droit : « Enregistrer » et « Supprimer » visibles, champs modifiables', await visibleBouton(p, fiche('#kitEnregistrer'))
      && await visibleBouton(p, fiche('#kitSupprimer')) && !(await lectureSeule(p)));
    await taper(p, fiche('#kitLibelle'), 'ZZK KIT MODIFIE ' + suf);
    const m1 = await bouton(p, '#kitEnregistrer', false, KITS);
    ok('2. Kit jamais vendu modifié sur place (même id, version 1)', m1.success === true && kitBase(A1) === `${idA}|1|ACTIF|${A1}|ZZK KIT MODIFIE ${suf}`, kitBase(A1));
    /* kit vendu : trace kit_vente posee en base (vente fictive marquee ZZK) */
    const vente = 'ZZK-V' + suf;
    exec(`INSERT INTO kit_vente (id, lg_PREENREGISTREMENT_ID, kit_id, nombre, montant, statut, ajoute_le, vendu_le) VALUES ('${vente}', '${vente}', ${idA}, 1, 0, 'VENDU', NOW(), NOW())`);
    await chercherEtOuvrir(p, A1);
    await taper(p, fiche('#kitLibelle'), 'ZZK KIT V2 ' + suf);
    const m2 = await bouton(p, '#kitEnregistrer', true, KITS);
    const v2 = m2.id;
    ok('2. Kit vendu : « Nouvelle version ? » puis version 2, version 1 archivée', m2.success === true && m2.version === 2
      && q(`SELECT statut FROM kit WHERE id = ${idA}`) === 'ARCHIVE', JSON.stringify(m2));
    await chercherEtOuvrir(p, A1);
    ok('2. Kit vendu, version en cours : « Supprimer » visible (avant : jamais)', await visibleBouton(p, fiche('#kitSupprimer')));
    const s1 = await bouton(p, '#kitSupprimer', true, KITS);
    ok('2. « Supprimer ? » puis suppression du kit vendu : version 2 SUPPRIME, code libéré', s1.success === true
      && kitBase(A1) === `${v2}|2|SUPPRIME|NULL|ZZK KIT V2 ${suf}`, JSON.stringify(s1) + ' ' + kitBase(A1));
    ok('2. La vente déjà faite garde la version 1, versions conservées', q(`SELECT kit_id FROM kit_vente WHERE id = '${vente}'`) === String(idA)
      && q(`SELECT COUNT(*) FROM kit WHERE code = '${A1}'`) === '2');
    const liste = await p.evaluate(() => Ext.ComponentQuery.query('kitsmanager')[0].kits.getRange().map((r) => r.get('code') + ':' + r.get('statut')));
    ok('2. Kit supprimé : plus dans la liste', !liste.some((x) => x.startsWith(A1 + ':')), JSON.stringify(liste));
    await vues.cliquer(p, ECRAN + ' #kitArchives');
    await p.waitForTimeout(1500);
    const listeArch = await p.evaluate(() => Ext.ComponentQuery.query('kitsmanager')[0].kits.getRange().map((r) => r.get('code') + ':' + r.get('statut')));
    ok('2. « Versions archivées » : le kit supprimé reste lisible (état SUPPRIME)', listeArch.includes(A1 + ':SUPPRIME') && listeArch.includes(A1 + ':ARCHIVE'), JSON.stringify(listeArch));
    const etat = await p.evaluate(() => { const g = Ext.ComponentQuery.query('kitsmanager #kitGrille')[0]; return g.getView().el.dom.textContent; });
    ok('2. État affiché « Supprimé » dans la liste', /Supprim/.test(etat), etat.slice(0, 300));
    await vues.cliquer(p, ECRAN + ' #kitArchives');
    await p.waitForTimeout(1000);
    K.parametreKit(1);
    const cherche = await p.evaluate((c) => fetch('../api/v1/vente/kit/chercher?code=' + encodeURIComponent(c) + '&typeVenteId=1').then((r) => r.json()), A1);
    const propose = await p.evaluate((c) => fetch('../api/v1/vente/search?kits=true&start=0&limit=15&query=' + encodeURIComponent(c)).then((r) => r.json()), A1);
    ok('2. Kit supprimé : plus vendable (code) ni proposé à la recherche de la vente', !cherche.kit && !(propose.data || []).some((x) => x.kitCode === A1),
      JSON.stringify(cherche).slice(0, 200));

    const c2 = await creerKit(p, B1, 'ZZK KIT SUPPR ' + suf, P);
    ok('2. Second kit créé', c2.success === true, JSON.stringify(c2));
    await chercherEtOuvrir(p, B1);
    const s2 = await bouton(p, '#kitSupprimer', true, KITS);
    ok('2. Kit jamais vendu : « Supprimer ? » puis retiré de la base', s2.success === true && q(`SELECT COUNT(*) FROM kit WHERE code = '${B1}'`) === '0', JSON.stringify(s2));

    /* ---------- 3. journal : bilan exact et rapprochement ecran (API du menu Journal) = base */
    const rangKit = q("SELECT typeLog FROM t_event_log WHERE str_TYPE_LOG = '" + A1 + "' LIMIT 1");
    const base = (code) => q(`SELECT GROUP_CONCAT(CONCAT(str_DESCRIPTION, ' / ', str_CREATED_BY) ORDER BY dt_CREATED, str_DESCRIPTION SEPARATOR ' || ') FROM t_event_log WHERE str_TYPE_LOG = '${code}'`) || '';
    const lignesA = base(A1), lignesB = base(B1);
    const attenduA = ['Création', 'Désactivation', 'Activation', 'Modification', 'Nouvelle version', 'Suppression'];
    const attenduB = ['Création', 'Suppression'];
    const compte = (s) => (s ? s.split(' || ').length : 0);
    ok('3. Journal du kit modifié : 6 lignes (création, désactivation, activation, modification, nouvelle version, suppression), ni plus ni moins',
      compte(lignesA) === 6 && attenduA.every((x, i) => lignesA.split(' || ')[i] && lignesA.split(' || ')[i].startsWith(x)), lignesA);
    ok('3. Journal du second kit : 2 lignes (création, suppression)', compte(lignesB) === 2 && attenduB.every((x, i) => lignesB.split(' || ')[i].startsWith(x)), lignesB);
    ok('3. Chaque ligne porte l\'utilisateur du test', lignesA.split(' || ').concat(lignesB.split(' || ')).every((x) => x.endsWith(' / ' + A.ENV_E2E.LOGIN)), lignesA);
    ok('3. La modification dit ce qui a changé (nom avant, nom après)', /ZZK KIT MODIF \d+.*ZZK KIT MODIFIE/.test(q(`SELECT CONCAT(str_DESCRIPTION, ' ', IFNULL(str_DETAIL, '')) FROM t_event_log WHERE str_TYPE_LOG = '${A1}' AND str_DESCRIPTION LIKE 'Modification%'`)),
      q(`SELECT CONCAT(str_DESCRIPTION, ' ', IFNULL(str_DETAIL, '')) FROM t_event_log WHERE str_TYPE_LOG = '${A1}' AND str_DESCRIPTION LIKE 'Modification%'`));
    const auj = q('SELECT CURDATE()');
    const ecran = await p.evaluate(([r, c, d]) => fetch('../api/v1/common/logs?start=0&limit=50&criteria=' + r + '&query=' + encodeURIComponent(c) + '&dtStart=' + d + '&dtEnd=' + d)
      .then((x) => x.json()), [rangKit, A1, auj]);
    const descEcran = (ecran.data || []).map((x) => x.strDESCRIPTION).sort();
    const descBase = q(`SELECT GROUP_CONCAT(str_DESCRIPTION ORDER BY str_DESCRIPTION SEPARATOR '#|#') FROM t_event_log WHERE str_TYPE_LOG = '${A1}'`).split('#|#').sort();
    ok('3. Rapprochement : journal de l\'écran (type « Kits », recherche du code) = base, ligne par ligne', rangKit !== '' && descEcran.length === 6 && (ecran.data || []).every((x) => x.typeLog === 'Kits') && JSON.stringify(descEcran) === JSON.stringify(descBase),
      JSON.stringify(descEcran).slice(0, 300) + ' / ' + JSON.stringify(descBase).slice(0, 300));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e && e.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try {
      exec("DELETE FROM t_event_log WHERE typeLog = 37 AND str_TYPE_LOG LIKE 'ZZK%'");
      K.nettoyerKits();
      remettre();
      A.nettoyer();
    } catch (e) { console.log('nettoyage : ' + e.message); }
    process.exit(A.bilan() ? 1 : 0);
  }
})();
