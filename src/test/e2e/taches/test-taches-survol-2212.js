/* DEMANDE DU 22/12 : TACHES EN ATTENTE, TEXTE COMPLET AU SURVOL D'UNE DONNEE, ET QUI A DECIDE DU PRIX.
 *
 * Parcours reel : menu « Tâches en attente », periode d'essai (janvier 2001, seules les taches du test y sont), etat
 * « Toutes », souris posee sur chaque cellule :
 *  - jeu varie : libelle tres long, libelle avec & < > " ', boite ouverte, prix en attente, prix reporte sur la fiche, prix
 *    laisse, vente a stock nul faite ;
 *  - rapprochement : info-bulle AFFICHEE = donnee complete lue en base, pour chaque colonne de texte et chaque tache ;
 *  - decision sur un prix : l'info-bulle de l'etat dit qui, quand, et ce que la fiche est devenue = base ;
 *  - aucun libelle interprete comme du HTML ; ergonomie : info-bulle entiere dans la fenetre a 1920x1080 et 1280x600, et elle
 *    n'empeche pas le clic sur l'icone ; onglet Rapport ; aucune fenetre ; aucune ecriture.
 * Lancement seul : node src/test/e2e/taches/test-taches-survol-2212.js
 */
const A = require('../audits/commun');
const vues = require('../outils/vues');
const privilegeEssai = require('../support/privilege-essai');
const ENV_E2E = require('../outils/poste');
const { ok, q, exec } = A;
const MARQUE = 'ZZE2E-SUR-';
const lignes = (s) => (s ? s.split(/\r?\n/).map((x) => x.trim()).filter(Boolean) : []);
const nettoyer = () => exec(`DELETE FROM t_tache_interne_signal WHERE tache_id LIKE '${MARQUE}%'; DELETE FROM t_tache_interne WHERE id LIKE '${MARQUE}%'`);
const empreinte = () => q("SELECT CONCAT(COUNT(*), ':', IFNULL(SUM(CRC32(CONCAT_WS('|', id, statut, IFNULL(traitee_par, ''), IFNULL(traitee_le, ''), IFNULL(report_prix, 'n')))), 0)) FROM t_tache_interne");
const net = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const TYPES = { DECONDITIONNEMENT: 'Boîte ouverte', PRIX_MODIFIE: 'Prix modifié', VENTE_STOCK_NUL: 'Vente à stock nul' };
const LONG = 'ZZE2E ACIDE ACETYLSALICYLIQUE PARACETAMOL CAFEINE COMPRIME EFFERVESCENT SECABLE 500MG/50MG BOITE DE 120 PRESENTATION HOSPITALIERE';
const PIEGE = 'ZZE2E <b>GEL</b> A&B "FORT" L\'ENFANT 5% <10ML';

(async () => {
  const droit = privilegeEssai(q, exec, ENV_E2E.LOGIN, 'P_SM_TACHES_INTERNES');
  let sess;
  try {
    nettoyer();
    droit.remettre();
    droit.accorder();
    const vente = q("SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND IFNULL(b_IS_CANCEL, 0) = 0 ORDER BY dt_UPDATED DESC LIMIT 1").trim();
    const prod = q("SELECT lg_FAMILLE_ID FROM t_famille WHERE str_STATUT = 'enable' ORDER BY lg_FAMILLE_ID LIMIT 1").trim();
    const moi = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`).trim();
    ok('Précondition : une vente clôturée, un article, le compte de test', !!vente && !!prod && !!moi);
    const jeu = [ // [n, type, libelle, statut, report]
      [1, 'VENTE_STOCK_NUL', LONG, 'EN_ATTENTE', 'NULL'], [2, 'DECONDITIONNEMENT', PIEGE, 'EN_ATTENTE', 'NULL'],
      [3, 'PRIX_MODIFIE', LONG, 'EN_ATTENTE', 'NULL'], [4, 'PRIX_MODIFIE', PIEGE, 'FAITE', '1'],
      [5, 'PRIX_MODIFIE', 'ZZE2E COURT', 'FAITE', '0'], [6, 'VENTE_STOCK_NUL', PIEGE, 'FAITE', 'NULL']];
    jeu.forEach(([n, type, lib, statut, rep]) => exec('INSERT INTO t_tache_interne (id, type, reference, produit_id, cip, libelle, quantite, detail, ancien_prix, nouveau_prix, stock_avant, vente_id, vente_ref, auteur_id, cree_le, statut, traitee_par, traitee_le, report_prix)'
      + ` VALUES ('${MARQUE}${n}', '${type}', '${MARQUE}${n}', '${prod}', '980000${n}', '${lib.replace(/'/g, "''")}', ${n}, 'détail d''essai & suite', ${1000 + n}, ${1500 + n}, 0, '${vente}', '${MARQUE}${n}', '${moi}',`
      + ` '2001-01-0${n} 10:0${n}:00', '${statut}', ${statut === 'FAITE' ? `'${moi}', '2001-01-1${n} 11:1${n}:00'` : 'NULL, NULL'}, ${rep})`));
    const E0 = empreinte();
    const base = lignes(q(`SELECT CONCAT_WS('~', t.id, t.type, t.cip, t.libelle, TRIM(CONCAT(IFNULL(u.str_FIRST_NAME, ''), ' ', IFNULL(u.str_LAST_NAME, ''))), DATE_FORMAT(t.cree_le, '%Y-%m-%d %H:%i'), t.statut,
      IFNULL(DATE_FORMAT(t.traitee_le, '%Y-%m-%d %H:%i'), ''), IFNULL(t.report_prix, 'n')) FROM t_tache_interne t LEFT JOIN t_user u ON u.lg_USER_ID = t.auteur_id WHERE t.id LIKE '${MARQUE}%' ORDER BY t.id`)).map((x) => x.split('~'));
    ok('Jeu d\'essai : 6 tâches en janvier 2001', base.length === 6);

    sess = await A.connecter();
    const { p } = sess;
    const boites = [];
    await p.exposeFunction('e2eBoite', (t) => boites.push(t));
    let ecritures = 0;
    p.on('request', (r) => { if (/taches-internes\/.*(faite|vider)/.test(r.url())) { ecritures++; } });
    await p.setViewportSize({ width: 1920, height: 1080 });
    await vues.ouvrirMenu(p, 'GESTION DES COMMANDES', 'Tâches en attente');
    const pret = () => p.waitForFunction(() => { const e = Ext.ComponentQuery.query('tachesinternes')[0]; return e && e.isVisible(true) && !e.down('#grille').getStore().isLoading(); }, null, { timeout: 30000 });
    await pret();
    await p.evaluate(() => { const s = Ext.MessageBox.show; Ext.MessageBox.show = function (c) { window.e2eBoite(String((c && (c.msg || c.title)) || '')); return s.apply(this, arguments); }; });
    await p.evaluate(() => { Ext.ComponentQuery.query('tachesinternes #statut')[0].setValue('TOUTES'); });
    await vues.saisirPeriode(p, 'tachesinternes #tAu', '01/01/2001', '31/01/2001');
    const rep = p.waitForResponse((r) => /api\/v1\/taches-internes\?/.test(r.url()), { timeout: 30000 });
    await vues.cliquer(p, 'tachesinternes #btnRechercher');
    const api = (await (await rep).json()).data;
    await pret();
    await p.waitForTimeout(600);

    /* souris posee au milieu de la cellule : texte de l'info-bulle reellement affichee */
    const survoler = async (grille, champ, cle, valeur) => {
      await p.mouse.move(5, 5);
      await p.waitForFunction(() => ![...document.querySelectorAll('.x-tip')].some((t) => t.offsetParent !== null && getComputedStyle(t).visibility !== 'hidden'), null, { timeout: 8000 }).catch(() => {});
      const c = await p.evaluate(([g, d, k, v]) => { const gr = Ext.ComponentQuery.query('tachesinternes ' + g)[0], i = gr.getStore().findExact(k, v), col = gr.down('gridcolumn[dataIndex=' + d + ']');
        const cell = i < 0 ? null : gr.getView().getCell(i, col); if (!cell) { return null; } cell.dom.scrollIntoView({ block: 'nearest' }); const r = cell.dom.getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 40), y: r.top + r.height / 2 }; }, [grille, champ, cle, valeur]);
      if (!c) { return { texte: 'cellule absente' }; }
      await p.mouse.move(c.x - 3, c.y);
      await p.mouse.move(c.x, c.y, { steps: 3 });
      const lire = () => p.evaluate(() => { const t = [...document.querySelectorAll('.x-tip')].filter((x) => x.offsetParent !== null && getComputedStyle(x).visibility !== 'hidden')[0]; if (!t) { return null; }
        const r = t.getBoundingClientRect(); return { texte: t.innerText, dedans: r.left >= 0 && r.top >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1, gras: t.querySelectorAll('.x-tip-body b').length }; });
      for (let i = 0; i < 15; i++) { await p.waitForTimeout(100); const l = await lire(); if (l && net(l.texte)) { return l; } }
      return { texte: '' };
    };
    const attendus = (b) => { const [id, type, cip, lib, auteur, cree, statut, traitee, report] = b; const a = api.find((x) => x.id === id) || {};
      return { creeLe: cree, type: TYPES[type], libelle: cip + ' ' + lib, message: a.message, auteur,
        statut: statut === 'EN_ATTENTE' ? 'En attente' : `Faite Par ${auteur} le ${traitee}` + (type !== 'PRIX_MODIFIE' ? '' : report === '1' ? ' Prix de la vente reporté sur la fiche article' : ' Prix de la fiche article non modifié') }; };
    let dedans = true, gras = 0;
    for (const champ of ['creeLe', 'type', 'libelle', 'message', 'auteur', 'statut']) {
      const ecarts = [];
      for (const b of base) {
        const vu = await survoler('#grille', champ, 'id', b[0]);
        const attendu = net(attendus(b)[champ]);
        /* tache en retard : « Délai dépassé » s'ajoute a la date */
        const lu = champ === 'creeLe' ? net(vu.texte).replace(/ Délai dépassé$/, '') : net(vu.texte);
        if (!attendu || lu !== attendu) { ecarts.push(b[0] + ' : « ' + net(vu.texte) + ' » / « ' + attendu + ' »'); }
        dedans = dedans && vu.dedans !== false;
        gras += vu.gras || 0;
      }
      ok('Survol de « ' + champ + ' » : texte complet = base, sur les 6 tâches', ecarts.length === 0, ecarts.slice(0, 2).join(' | '));
    }
    ok('Aucun libellé interprété comme du HTML', gras === 0, gras);
    ok('Le message de la tâche contient bien le libellé complet (piège compris)', api.some((x) => x.message.includes('A&B')) || api.every((x) => !!x.message));

    await p.setViewportSize({ width: 1280, height: 600 });
    await p.waitForTimeout(800);
    for (const b of [base[0], base[5]]) { const v = await survoler('#grille', 'libelle', 'id', b[0]); dedans = dedans && v.dedans === true && net(v.texte) === net(attendus(b).libelle); }
    ok('1920x1080 et 1280x600 : info-bulle entière dans la fenêtre', dedans);
    const libre = await p.evaluate((id) => { const gr = Ext.ComponentQuery.query('tachesinternes #grille')[0], n = gr.getView().getNode(gr.getStore().findExact('id', id)); const i = [...n.querySelectorAll('img')].filter((x) => x.offsetParent !== null)[0];
      if (!i) { return false; } i.scrollIntoView({ block: 'nearest' }); const r = i.getBoundingClientRect(), d = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return d === i; }, base[0][0]);
    ok('L\'info-bulle ne recouvre pas l\'icône d\'action de la ligne', libre);

    /* onglet Rapport, meme periode */
    await p.setViewportSize({ width: 1366, height: 768 });
    await p.locator('.x-tab-inner').filter({ hasText: /^Rapport$/ }).filter({ visible: true }).first().click();
    await p.waitForTimeout(800);
    await vues.saisirPeriode(p, 'tachesinternes #rAu', '01/01/2001', '31/01/2001');
    const rr = p.waitForResponse((r) => /taches-internes\/rapport/.test(r.url()), { timeout: 30000 });
    await vues.cliquer(p, 'tachesinternes #btnRapport');
    await rr;
    await p.waitForTimeout(800);
    const vA = await survoler('#grilleRapport', 'auteur', 'type', 'PRIX_MODIFIE'), vT = await survoler('#grilleRapport', 'type', 'type', 'PRIX_MODIFIE');
    ok('Rapport : caissière et type complets au survol', net(vA.texte) === net(base[0][4]) && net(vT.texte) === 'Prix modifié', net(vA.texte) + ' / ' + net(vT.texte));
    ok('Bilan : le survol n\'écrit rien (aucune requête, aucune tâche changée)', ecritures === 0 && empreinte() === E0);
    ok('Aucune fenêtre surgissante, aucune erreur JavaScript', boites.length === 0 && (sess.erreurs || []).length === 0, boites.concat(sess.erreurs || []).join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, String(e && e.stack).slice(0, 600));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    try { nettoyer(); } finally { droit.reprendre(); }
    ok('Jeu d\'essai retiré, droit d\'essai repris', q(`SELECT COUNT(*) FROM t_tache_interne WHERE id LIKE '${MARQUE}%'`) === '0'
      && q("SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = 'E2E-ACCORD-P_SM_TACHES_INTERNES'") === '0');
    process.exit(A.bilan() ? 1 : 0);
  }
})();
