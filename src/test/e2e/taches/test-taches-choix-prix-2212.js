/* DEMANDE DU 22/12 : TACHES EN ATTENTE, UN BOUTON POUR GARDER LE PRIX DE LA FICHE ARTICLE A COTE DE CELUI DE LA VENTE.
 *
 * Le choix existait, mais sous une corbeille, prise pour une suppression. Parcours reel, souris, periode d'essai (janvier 2001) :
 *  - une tache de prix montre deux boutons cote a cote « Vente x » et « Fiche y » : x = prix vendu, y = prix ACTUEL de la fiche
 *    (base), meme si la fiche a change depuis la vente ; aucune corbeille ; les autres taches gardent la seule icone « Fait » ;
 *  - ergonomie a 1920, 1366 et 1280 x 600 : boutons entiers, non recouverts, sans defilement horizontal ;
 *  - premier clic : rien n'est envoye ; confirmation dans le bouton, qui dit ce que l'on garde ;
 *  - une seule confirmation a la fois ; la liste rechargee la retire (retour Codex du 22/12) ; montants a 6 chiffres entiers ;
 *  - prix de la fiche change par un autre poste apres l'affichage : ni « Fiche » ni « Vente » (report) ne font rien, le
 *    message le dit et le bouton montre le nouveau prix ;
 *  - clavier : Entree ouvre la confirmation, qui prend le focus ; Echap l'annule et le rend ; Entree confirme ; une touche
 *    restee enfoncee ne confirme pas ;
 *  - bilan : « Fiche » : tache FAITE par l'utilisateur, fiche, historique des prix et journal inchanges ; « Vente » case
 *    decochee : idem ; « Vente » case cochee : fiche au prix vendu, un seul mouvement de prix. Aucune autre tache touchee.
 * La fiche est remise a l'identique. Lancement seul : node src/test/e2e/taches/test-taches-choix-prix-2212.js
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const ENV_E2E = require('../outils/poste');
const { cliquerIcone } = require('./commun-taches');
const { ok, q, exec } = A;
const M = 'ZZE2E-PRX-';
const autres = () => q(`SELECT CONCAT(COUNT(*), ':', IFNULL(SUM(CRC32(CONCAT_WS('|', id, statut, IFNULL(traitee_par, '')))), 0)) FROM t_tache_interne WHERE id NOT LIKE '${M}%'`);
const chiffres = (t) => Number(String(t || '').replace(/[^0-9]/g, ''));

(async () => {
  const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_TACHES_INTERNES');
  const prod = q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' AND int_PRICE BETWEEN 1500 AND 9000 AND int_PAF > 0 ORDER BY lg_FAMILLE_ID LIMIT 1 OFFSET 40").trim();
  const fiche = () => q(`SELECT CONCAT_WS('|', int_PRICE, IFNULL(int_TAUX_MARQUE, '')) FROM t_famille WHERE lg_FAMILLE_ID = '${prod}'`);
  const F0 = fiche(), prix = Number(F0.split('|')[0]);
  const mvt = () => Number(q(`SELECT COUNT(*) FROM t_mouvementprice WHERE str_REF LIKE '${M}%'`));
  const journal = () => Number(q(`SELECT COUNT(*) FROM t_event_log WHERE str_DESCRIPTION LIKE '%${M}%'`));
  const nettoyer = () => exec(`DELETE FROM t_tache_interne_signal WHERE tache_id LIKE '${M}%'; DELETE FROM t_tache_interne WHERE id LIKE '${M}%'; DELETE FROM t_mouvementprice WHERE str_REF LIKE '${M}%'; DELETE FROM t_event_log WHERE str_DESCRIPTION LIKE '%${M}%'`);
  const tache = (n) => q(`SELECT CONCAT_WS('|', statut, IFNULL(traitee_par, ''), IFNULL(report_prix, 'n')) FROM t_tache_interne WHERE id = '${M}${n}'`);
  let sess;
  try {
    ok('Précondition : article de la base avec un prix', !!prod && /^[0-9]+[|]/.test(F0), F0);
    nettoyer(); droit.remettre(); droit.accorder();
    const vente = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND IFNULL(b_IS_CANCEL, 0) = 0 ORDER BY dt_UPDATED DESC LIMIT 1").trim();
    const moi = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`).trim();
    /* [n, type, prix vendu] ; l'ancien prix de la tache 1 n'est plus celui de la fiche */
    const jeu = [[1, 'PRIX_MODIFIE', prix + 105, prix - 200], [2, 'PRIX_MODIFIE', prix + 210, prix], [3, 'PRIX_MODIFIE', prix + 315, prix], [4, 'VENTE_STOCK_NUL', null, null]];
    /* montants a 6 chiffres des deux cotes : article le plus cher de la base, au moins 100 000 */
    const cher = q("SELECT CONCAT(lg_FAMILLE_ID, '|', int_PRICE) FROM t_famille WHERE str_STATUT = 'enable' AND int_PRICE BETWEEN 100000 AND 999999 ORDER BY int_PRICE DESC, lg_FAMILLE_ID LIMIT 1").split('|');
    ok('Précondition : un article à 6 chiffres dans la base', cher.length === 2, cher.join('|'));
    jeu.forEach(([n, type, vendu, ancien]) => exec('INSERT INTO t_tache_interne (id, type, reference, produit_id, cip, libelle, quantite, ancien_prix, nouveau_prix, stock_avant, vente_id, vente_ref, auteur_id, cree_le, statut)'
      + ` VALUES ('${M}${n}', '${type}', '${M}${n}', '${prod}', '980010${n}', 'ZZE2E ARTICLE AU NOM TRES LONG POUR LE CHOIX DU PRIX ${n}', ${n}, ${ancien}, ${vendu}, 0, '${vente}', '${M}${n}', '${moi}', '2001-01-0${n} 10:00:00', 'EN_ATTENTE')`));
    exec('INSERT INTO t_tache_interne (id, type, reference, produit_id, cip, libelle, quantite, ancien_prix, nouveau_prix, stock_avant, vente_id, vente_ref, auteur_id, cree_le, statut)'
      + ` VALUES ('${M}5', 'PRIX_MODIFIE', '${M}5', '${cher[0]}', '9800105', 'ZZE2E ARTICLE CHER', 1, ${cher[1]}, 888888, 0, '${vente}', '${M}5', '${moi}', '2001-01-05 10:00:00', 'EN_ATTENTE')`);
    const AUTRES0 = autres();
    ok('Jeu d\'essai : 4 prix modifiés et une vente à stock nul', q(`SELECT COUNT(*) FROM t_tache_interne WHERE id LIKE '${M}%'`) === '5');

    sess = await A.connecter();
    const { p } = sess;
    const envois = [];
    p.on('request', (r) => { if (/taches-internes\/.*(faite|vider)/.test(r.url())) { envois.push(r.postData()); } });
    await p.setViewportSize({ width: 1920, height: 1080 });
    await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Tâches en attente');
    const pret = () => p.waitForFunction(() => { const e = Ext.ComponentQuery.query('tachesinternes')[0]; return e && e.isVisible(true) && !e.down('#grille').getStore().isLoading(); }, null, { timeout: 30000 });
    await pret();
    await vues.saisirPeriode(p, 'tachesinternes #tAu', '01/01/2001', '31/01/2001');
    const rep = p.waitForResponse((r) => /api\/v1\/taches-internes\?/.test(r.url()), { timeout: 30000 });
    await vues.cliquer(p, 'tachesinternes #btnRechercher');
    await rep; await pret(); await p.waitForTimeout(600);

    const lire = (n) => p.evaluate((id) => { const gr = Ext.ComponentQuery.query('tachesinternes #grille')[0], no = gr.getView().getNode(gr.getStore().findExact('id', id));
      const vue = gr.getView().getEl().dom; const b = [...no.querySelectorAll('.tache-prix')].map((x) => { const r = x.getBoundingClientRect(), d = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { choix: x.dataset.choix, texte: x.innerText, bulle: x.dataset.qtip, haut: Math.round(r.top), gauche: r.left, droite: r.right, entier: r.width > 40 && r.right <= innerWidth && x.scrollWidth <= x.clientWidth + 1 && !!d && x.contains(d) }; });
      const c = no.querySelector('.x-action-col-cell .x-grid-cell-inner') || no.lastElementChild.querySelector('.x-grid-cell-inner');
      return { b, coupe: c.scrollWidth > c.clientWidth + 1, defile: vue.scrollWidth > vue.clientWidth + 1, corbeille: !!no.querySelector('.act-supprimer:not(.x-hide-display)'), fait: [...no.querySelectorAll('img[data-qtip="Fait"]')].some((i) => i.offsetParent !== null) }; }, M + n);
    for (const [l, h] of [[1920, 1080], [1366, 768], [1280, 600]]) {
      await p.setViewportSize({ width: l, height: h });
      await p.waitForTimeout(800);
      const e = []; for (const n of [1, 2, 3, 4, 5]) { e.push(await lire(n)); }
      ok(l + ' x ' + h + ' : deux boutons côte à côte, entiers, sans corbeille ni défilement horizontal', e.slice(0, 3).every((x) => x.b.length === 2 && x.b[0].choix === 'vente' && x.b[1].choix === 'fiche'
        && x.b[0].haut === x.b[1].haut && x.b[0].droite <= x.b[1].gauche && x.b.every((y) => y.entier) && !x.coupe && !x.defile && !x.corbeille && !x.fait), JSON.stringify(e[0]));
      const g = e[4]; ok(l + ' x ' + h + ' : montants à 6 chiffres entiers sur une ligne', g.b.length === 2 && g.b[0].haut === g.b[1].haut && g.b.every((y) => y.entier) && !g.coupe
        && chiffres(g.b[0].texte) === 888888 && chiffres(g.b[1].texte) === Number(cher[1]), JSON.stringify(g));
      if (l === 1920) {
        ok('Info-bulles : le prix gardé y est écrit', e[0].b[0].bulle.includes('Garder le prix de la vente') && e[0].b[1].bulle.includes('Garder le prix de la fiche article') && chiffres(e[0].b[1].bulle) === prix, JSON.stringify(e[0].b.map((y) => y.bulle)));
        ok('Rapprochement : « Vente » = prix vendu, « Fiche » = prix actuel de la fiche en base', [1, 2, 3].every((n) => chiffres(e[n - 1].b[0].texte) === jeu[n - 1][2] && chiffres(e[n - 1].b[1].texte) === prix), JSON.stringify(e.map((x) => x.b.map((y) => y.texte))));
        ok('Vente à stock nul : seulement l\'icône « Fait »', e[3].b.length === 0 && e[3].fait);
      }
    }
    await p.click('[data-choix="fiche"] >> nth=0'); await p.waitForTimeout(600);
    const conf = await p.evaluate(() => [...document.querySelectorAll('.prestige-confirmer-icone')].map((x) => x.textContent));
    ok('Premier clic : rien n\'est envoyé, la confirmation dit ce que l\'on garde', envois.length === 0 && conf.length === 1 && conf[0] === 'Garder la fiche ?', conf.join(' | '));
    const armees = () => p.evaluate(() => [...document.querySelectorAll('.prestige-confirmer-icone')].map((x) => x.textContent));
    await p.waitForFunction(() => !document.querySelector('.prestige-confirmer-icone'), null, { timeout: 9000 });
    /* une confirmation armee couvre le bord droit : on arme sur une ligne, puis sur une autre */
    const ligne = (n, choix) => p.evaluate(([id, c]) => { const gr = Ext.ComponentQuery.query('tachesinternes #grille')[0]; return '#' + gr.getView().getNode(gr.getStore().findExact('id', id)).id + ' [data-choix="' + c + '"]'; }, [M + n, choix]);
    await p.click(await ligne(1, 'vente')); await p.waitForTimeout(300);
    await p.click(await ligne(3, 'fiche')); await p.waitForTimeout(300);
    const deux = await armees();
    ok('Second choix armé : une seule confirmation reste, la dernière', deux.length === 1 && deux[0] === 'Garder la fiche ?', deux.join(' | '));
    const recharge = p.waitForResponse((r) => /api\/v1\/taches-internes\?/.test(r.url()), { timeout: 30000 });
    await vues.cliquer(p, 'tachesinternes #btnRechercher'); await recharge; await pret(); await p.waitForTimeout(300);
    const reste = await armees();
    ok('Liste rechargée : plus de confirmation posée devant une autre ligne, rien d\'envoyé', reste.length === 0 && envois.length === 0, reste.join(' | ') + ' / envois ' + envois.length);
    await p.waitForFunction(() => !document.querySelector('.prestige-confirmer-icone'), null, { timeout: 9000 });

    /* un autre poste change la fiche apres l'affichage de la liste */
    exec(`UPDATE t_famille SET int_PRICE = ${prix + 50} WHERE lg_FAMILLE_ID = '${prod}'`);
    const message = () => p.evaluate(() => Ext.ComponentQuery.query('tachesinternes #message')[0].getEl().dom.innerText);
    for (const [n, geste, nom] of [[1, 'Prix de la fiche', 'Fiche'], [3, 'Garder le prix', 'Vente (report)']]) {
      const c = await cliquerIcone(p, M + n, geste); await pret(); await p.waitForTimeout(500);
      const b = (await lire(n)).b[1], dit0 = await message();
      ok('Fiche changée par un autre poste, « ' + nom + ' » : rien n\'est fait, le message le dit, le bouton montre le nouveau prix', (c.corps || {}).success === false && tache(n) === 'EN_ATTENTE||n'
        && fiche().split('|')[0] === String(prix + 50) && mvt() === 0 && journal() === 0 && dit0.includes((prix + 50) + ' au lieu de ' + prix) && b && chiffres(b.texte) === prix + 50, tache(n) + ' ' + fiche() + ' ' + dit0 + ' ' + JSON.stringify(b && b.texte));
      if (n === 1) { exec(`UPDATE t_famille SET int_PRICE = ${prix} WHERE lg_FAMILLE_ID = '${prod}'`); const rl = p.waitForResponse((r) => /taches-internes\?/.test(r.url())); await vues.cliquer(p, 'tachesinternes #btnRechercher'); await rl; await pret(); await p.waitForTimeout(400); exec(`UPDATE t_famille SET int_PRICE = ${prix + 50} WHERE lg_FAMILLE_ID = '${prod}'`); }
    }
    { const [, tx] = F0.split('|'); exec(`UPDATE t_famille SET int_PRICE = ${prix}, int_TAUX_MARQUE = ${tx === '' ? 'NULL' : tx} WHERE lg_FAMILLE_ID = '${prod}'`); }
    const rel = p.waitForResponse((r) => /taches-internes\?/.test(r.url())); await vues.cliquer(p, 'tachesinternes #btnRechercher'); await rel; await pret(); await p.waitForTimeout(500);
    envois.length = 0;
    /* retour Codex du 22/12 : l'autre poste enregistre pendant que la tache se traite (transaction ouverte 4 s) */
    const autre = require('child_process').spawn('mariadb', [...ENV_E2E.MARIADB, process.env.DB_TEST || ENV_E2E.BASE, '-e',
      `START TRANSACTION; UPDATE t_famille SET int_PRICE = ${prix + 70} WHERE lg_FAMILLE_ID = '${prod}'; SELECT SLEEP(4); COMMIT;`]);
    const finAutre = new Promise((x) => autre.on('close', x)); await p.waitForTimeout(700);
    const cc = await cliquerIcone(p, M + 1, 'Prix de la fiche'); await finAutre; await pret();
    ok('Prix enregistré par un autre poste pendant le traitement : rien n\'est fait', (cc.corps || {}).success === false && cc.corps.prixChange === true && tache(1) === 'EN_ATTENTE||n' && fiche().split('|')[0] === String(prix + 70) && mvt() === 0,
      JSON.stringify(cc.corps) + ' ' + tache(1) + ' ' + fiche());
    { const [, tx] = F0.split('|'); exec(`UPDATE t_famille SET int_PRICE = ${prix}, int_TAUX_MARQUE = ${tx === '' ? 'NULL' : tx} WHERE lg_FAMILLE_ID = '${prod}'`); }
    const rel3 = p.waitForResponse((r) => /taches-internes\?/.test(r.url())); await vues.cliquer(p, 'tachesinternes #btnRechercher'); await rel3; await pret(); await p.waitForTimeout(500);
    envois.length = 0;
    /* douchette juste apres un clic a la souris : Entree ne confirme pas */
    await p.click(await ligne(3, 'fiche')); await p.waitForTimeout(600); await p.keyboard.type('3400930', { delay: 15 }); await p.keyboard.press('Enter'); await p.waitForTimeout(800);
    ok('Clic souris puis lecture d\'une douchette : Entrée ne confirme pas', envois.length === 0 && tache(3) === 'EN_ATTENTE||n', envois.join(' ') + ' ' + tache(3));
    await p.waitForFunction(() => !document.querySelector('.prestige-confirmer-icone'), null, { timeout: 9000 }); await pret();
    /* clavier */
    const actif = () => p.evaluate(() => { const a = document.activeElement; return a ? (a.dataset.choix || (a.classList.contains('prestige-confirmer-icone') ? 'confirmation' : a.tagName)) : ''; });
    await p.focus(await ligne(1, 'vente')); await p.keyboard.press('Tab');
    const f0 = await actif();
    await p.keyboard.down('Enter'); await p.waitForTimeout(600); const f1 = await actif(); await p.keyboard.down('Enter'); await p.waitForTimeout(300); const f2 = await actif(); await p.keyboard.up('Enter');
    await p.keyboard.press('Escape'); await p.waitForTimeout(200); const f3 = await actif();
    ok('Clavier : Tab va de « Vente » à « Fiche », Entrée ouvre la confirmation avec le focus, touche gardée enfoncée sans effet, Échap annule et rend le focus',
      f0 === 'fiche' && f1 === 'confirmation' && f2 === 'confirmation' && f3 === 'fiche' && envois.length === 0 && (await armees()).length === 0, [f0, f1, f2, f3].join(' > ') + ' / envois ' + envois.length);

    const c1 = await cliquerIcone(p, M + 1, 'Prix de la fiche');
    const dit = await p.evaluate(() => Ext.ComponentQuery.query('tachesinternes #message')[0].getEl().dom.innerText);
    ok('« Fiche » (case cochée) : tâche faite par l\'utilisateur, fiche, historique et journal inchangés', c1.arme === true && (c1.corps || {}).success === true && tache(1) === 'FAITE|' + moi + '|0' && fiche() === F0 && mvt() === 0 && journal() === 0, tache(1) + ' ' + fiche());
    ok('Message : prix de la fiche article gardé', /prix de la fiche article gardé/.test(dit), dit);
    await vues.cliquer(p, 'tachesinternes #reporterPrix');
    /* celle-ci tout au clavier */
    await p.focus(await ligne(2, 'vente')); await p.keyboard.press('Enter'); await p.waitForTimeout(600);
    const rep2 = p.waitForResponse((x) => /\/taches-internes\/.+\/faite/.test(x.url()), { timeout: 20000 }).catch(() => null);
    const c2 = { arme: await actif() === 'confirmation' }; await p.keyboard.press('Enter');
    const r2 = await rep2; c2.corps = r2 ? await r2.json() : {}; await pret(); await p.waitForTimeout(500);
    ok('« Vente », case décochée, au clavier : tâche faite, fiche inchangée', c2.arme === true && (c2.corps || {}).success === true && tache(2) === 'FAITE|' + moi + '|0' && fiche() === F0 && mvt() === 0 && journal() === 0, tache(2) + ' ' + fiche());
    await vues.cliquer(p, 'tachesinternes #reporterPrix');
    const c3 = await cliquerIcone(p, M + 3, 'Garder le prix');
    ok('« Vente », case cochée : fiche au prix vendu, un seul mouvement de prix, journal écrit', c3.arme === true && (c3.corps || {}).success === true && tache(3) === 'FAITE|' + moi + '|1' && fiche().split('|')[0] === String(prix + 315) && mvt() === 1 && journal() === 1,
      tache(3) + ' ' + fiche() + ' ' + mvt() + ' ' + journal());
    ok('Bilan : trois envois, la 4e tâche attend toujours, aucune autre tâche touchée', envois.length === 3 && tache(4) === 'EN_ATTENTE|n'.replace('|n', '||n') && autres() === AUTRES0, envois.join(' ') + ' ' + tache(4));
    ok('Aucune erreur JavaScript', (sess.erreurs || []).length === 0, (sess.erreurs || []).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, String(e && e.stack).slice(0, 600));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try {
      nettoyer();
      if (/^[0-9]+[|]/.test(F0) && fiche() !== F0) { const [pr, tx] = F0.split('|'); exec(`UPDATE t_famille SET int_PRICE = ${pr}, int_TAUX_MARQUE = ${tx === '' ? 'NULL' : tx} WHERE lg_FAMILLE_ID = '${prod}'`); }
    } finally { droit.reprendre(); }
    ok('Jeu d\'essai retiré, fiche remise à l\'identique', q(`SELECT COUNT(*) FROM t_tache_interne WHERE id LIKE '${M}%'`) === '0' && fiche() === F0 && mvt() === 0 && journal() === 0);
    process.exit(A.bilan() ? 1 : 0);
  }
})();
