/* PLAN DU 03/12, POINT 20 : correction du billetage apres cloture (Gestion de caisse), par les clics de l'utilisateur.
 *
 * Jeu d'essai (marque ZZE2E-CB, retire a la fin) : deux caisses cloturees du compte e2e au 23/11/2024 (aucune autre
 * caisse ce jour-la dans la base), A (attendu 187 350, billetage 186 350, ecart -1 000) et B (attendu 50 000,
 * billetage 50 000, ecart 0, jamais corrigee).
 *
 * Parcours :
 *  1. sans le droit P_BT_CORRIGER_BILLETAGE : « Voir le billetage » montre la version de cloture, aucun formulaire ni
 *     bouton de correction ;
 *  2. avec le droit (accorde au profil du compte le temps du test, reconnexion) : commentaire vide refuse dans la
 *     fenetre ; premier clic sur « Corriger le billetage » = confirmation DANS le bouton, rien n'est ecrit ; second clic
 *     = correction 1 ; puis corrections 2 et 3 (valeurs differentes, zeros, pieces) ; apres la 3e, plus de formulaire ;
 *     une 4e envoyee quand meme est refusee par le serveur ;
 *  3. rapprochement : ecart et billetage identiques dans la grille, la fenetre, la base et le relevé PDF de la Gestion
 *     de caisse ; badge « modifié » sur A seulement ;
 *  4. trace : 3 lignes billetage_correction (qui, quand, commentaire, avant / apres enchaines, ecart avant / apres) et
 *     3 lignes au journal ;
 *  5. bilan : aucune autre ecriture (mouvements de caisse, transactions, recettes, resume de caisse, caisse B), ticket
 *     Z du jour identique avant / apres ;
 *  6. ergonomie : a 1280 x 600, 1366 x 768 et 1920 x 1080, la fenetre tient dans l'ecran, ses boutons du bas sont
 *     visibles et recoivent le clic ; la grille defile jusqu'a sa derniere ligne, pagination visible.
 *
 * Lancement seul (verrou des tests d'ecran pris) :
 *   BASE=http://localhost:17090/prestige node src/test/e2e/caisse/test-correction-billetage-0312.js
 */
const { chromium } = require('playwright-core');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ENV_E2E = require('../outils/poste');
const editions = require('../support/editions');
const { execFileSync } = require('child_process');
const { connexion, ouvrirEcran, saisirPeriode } = require('../outils/vues');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();

const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const ROLE = q(`SELECT lg_ROLE_ID FROM t_role_user WHERE lg_USER_ID = '${USER}' LIMIT 1`);
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
/* jour sans caisse, mais avec des ventes validees : le ticket Z compare des donnees reelles (123 mouvements) */
const JOUR = '2024-11-23';
/* table creee par V8.1.9 : absente sur l'ancien code, ou le test doit echouer sans planter */
const TABLE = () => q("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'billetage_correction'") === '1';
const A = 'ZZE2E-CB-A';
const B = 'ZZE2E-CB-B';
const DROIT_LIEN = 'ZZE2E-CB-DROIT';
const DROIT_DEJA = q(`SELECT COUNT(*) FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID`
  + ` WHERE rp.lg_ROLE_ID = '${ROLE}' AND p.str_NAME = 'P_BT_CORRIGER_BILLETAGE'`) !== '0';

function caisse(id, soldeSoir, c) {
  const total = 10000 * c[0] + 5000 * c[1] + 2000 * c[2] + 1000 * c[3] + 500 * c[4] + c[5];
  q(`INSERT INTO t_resume_caisse (ld_CAISSE_ID, lg_USER_ID, int_SOLDE_MATIN, int_SOLDE_SOIR, dt_DAY, dt_CREATED, lg_CREATED_BY, dt_UPDATED, lg_UPDATED_BY, str_STATUT)`
    + ` VALUES ('${id}', '${USER}', 0, ${soldeSoir}, '${JOUR}', '${JOUR} 08:00:00', '${USER}', '${JOUR} 19:00:00', '${USER}', 'is_Process');`
    + ` INSERT INTO t_billetage (lg_BILLETAGE_ID, ld_CAISSE_ID, int_AMOUNT, lg_USER_ID, dt_CREATED, dt_UPDATED) VALUES ('${id}-B', '${id}', ${total}, '${USER}', '${JOUR} 19:00:00', '${JOUR} 19:00:00');`
    + ` INSERT INTO t_billetage_details (lg_BILLETAGE_DETAILS_ID, lg_BILLETAGE_ID, int_NB_DIX_MIL, int_NB_CINQ_MIL, int_NB_DEUX_MIL, int_NB_MIL, int_NB_CINQ_CENT, int_AUTRE, dt_CREATED)`
    + ` VALUES ('${id}-D', '${id}-B', ${c.join(', ')}, '${JOUR} 19:00:00')`);
}
function nettoyer() {
  q((TABLE() ? `DELETE FROM billetage_correction WHERE ld_caisse_id IN ('${A}', '${B}');` : '')
    + ` DELETE FROM t_billetage_details WHERE lg_BILLETAGE_ID IN (SELECT lg_BILLETAGE_ID FROM t_billetage WHERE ld_CAISSE_ID IN ('${A}', '${B}'));`
    + ` DELETE FROM t_billetage WHERE ld_CAISSE_ID IN ('${A}', '${B}');`
    + ` DELETE FROM ligne_resume_caisse WHERE resume_caisse_id IN ('${A}', '${B}');`
    + ` DELETE FROM t_resume_caisse WHERE ld_CAISSE_ID IN ('${A}', '${B}');`
    + ` DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${DROIT_LIEN}';`
    + ` DELETE FROM t_event_log WHERE lg_USER_ID = '${USER}' AND dt_CREATED >= '${DEBUT}' AND str_DESCRIPTION LIKE 'Correction n%billetage%'`);
}
/* empreinte de tout ce qu'une correction ne doit PAS toucher */
const empreinte = () => q(`SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_mvt_caisse), (SELECT COUNT(*) FROM mvttransaction), (SELECT COUNT(*) FROM t_recettes),`
  + ` (SELECT COUNT(*) FROM t_resume_caisse), (SELECT COUNT(*) FROM t_billetage), (SELECT COUNT(*) FROM t_billetage_details),`
  + ` (SELECT CONCAT_WS('/', int_SOLDE_MATIN, int_SOLDE_SOIR, str_STATUT, dt_UPDATED) FROM t_resume_caisse WHERE ld_CAISSE_ID = '${A}'),`
  + ` (SELECT CONCAT_WS('/', int_SOLDE_SOIR, str_STATUT) FROM t_resume_caisse WHERE ld_CAISSE_ID = '${B}'),`
  + ` (SELECT CONCAT_WS('/', b.int_AMOUNT, d.int_NB_DIX_MIL, d.int_NB_CINQ_MIL, d.int_NB_DEUX_MIL, d.int_NB_MIL, d.int_NB_CINQ_CENT, d.int_AUTRE)`
  + `   FROM t_billetage b JOIN t_billetage_details d ON d.lg_BILLETAGE_ID = b.lg_BILLETAGE_ID WHERE b.ld_CAISSE_ID = '${B}'),`
  + ` (SELECT COUNT(*) FROM t_caisse), (SELECT IFNULL(SUM(int_SOLDE), 0) FROM t_caisse))`);
const baseA = () => q(`SELECT CONCAT_WS('|', CAST(b.int_AMOUNT AS SIGNED), CAST(b.int_AMOUNT AS SIGNED) - ABS(r.int_SOLDE_SOIR), d.int_NB_DIX_MIL, d.int_NB_CINQ_MIL,`
  + ` d.int_NB_DEUX_MIL, d.int_NB_MIL, d.int_NB_CINQ_CENT, d.int_AUTRE) FROM t_billetage b JOIN t_resume_caisse r ON r.ld_CAISSE_ID = b.ld_CAISSE_ID`
  + ` JOIN t_billetage_details d ON d.lg_BILLETAGE_ID = b.lg_BILLETAGE_ID WHERE b.ld_CAISSE_ID = '${A}'`).split('|').map(Number);
const nbCorrections = () => (TABLE() ? Number(q(`SELECT COUNT(*) FROM billetage_correction WHERE ld_caisse_id = '${A}'`)) : 0);
const chiffres = (t) => String(t).replace(/[^\d-]/g, '');

(async () => {
  ok('Précondition : aucune caisse le ' + JOUR + ', compte e2e et son profil trouvés', q(`SELECT COUNT(*) FROM t_resume_caisse WHERE DATE(dt_CREATED) = '${JOUR}'`) === '0' && !!USER && !!ROLE, USER + ' / ' + ROLE);
  nettoyer();
  caisse(A, 187350, [12, 9, 7, 4, 3, 1850]);
  caisse(B, 50000, [5, 0, 0, 0, 0, 0]);
  if (DROIT_DEJA) { console.log('  (le profil du compte a déjà le droit : le cas « sans droit » est joué en retirant le droit le temps du test)'); }
  const retraitDroit = DROIT_DEJA ? q(`SELECT IFNULL(GROUP_CONCAT(rp.lg_ROLE_PRIVILEGE), '') FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID`
    + ` WHERE rp.lg_ROLE_ID = '${ROLE}' AND p.str_NAME = 'P_BT_CORRIGER_BILLETAGE'`) : '';
  const sauveDroit = retraitDroit ? q(`SELECT CONCAT_WS(',', lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${retraitDroit}'`) : '';
  if (retraitDroit) { q(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${retraitDroit}'`); }
  const avant = empreinte();
  const b = await ENV_E2E.lancer(chromium);
  const erreurs = [];
  const ouvrir = async (largeur, hauteur) => {
    const ctx = await b.newContext({ viewport: { width: largeur, height: hauteur } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.route('**/api/v1/support/events', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, body: '{}' }) : r.continue()));
    await connexion(p, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirEcran(p, 'GESTION COURANTE', 'Gestion Caisse', 'gestcaissemanager');
    await p.waitForFunction(() => Ext.ComponentQuery.query('gestcaissemanager #dtStart').some((c) => c.rendered), null, { timeout: 60000 });
    await p.waitForTimeout(1200);
    /* periode : le 23/11/2024, par le selecteur de l'ecran (ou les deux dates s'il n'y en a pas) */
    const aPeriode = await p.evaluate(() => !!Ext.ComponentQuery.query('gestcaissemanager #dtEnd')[0].champPeriode);
    if (aPeriode) {
      await saisirPeriode(p, 'gestcaissemanager #dtEnd', '23/11/2024', '23/11/2024');
    } else {
      for (const id of ['#dtStart', '#dtEnd']) {
        const el = await p.evaluate((i) => Ext.ComponentQuery.query('gestcaissemanager ' + i)[0].inputEl.dom.id, id);
        await p.click('#' + el); await p.keyboard.press('Control+A'); await p.keyboard.type('23/11/2024'); await p.keyboard.press('Tab');
      }
    }
    const rech = await p.evaluate(() => Ext.ComponentQuery.query('gestcaissemanager #rechercher')[0].getId());
    await p.click('#' + rech);
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('gestcaissemanager gridpanel')[0]; return g && !g.getStore().isLoading() && g.getStore().getCount() === 2; }, null, { timeout: 30000 });
    return { ctx, p };
  };
  const ligne = (p, id) => p.evaluate((i) => { const g = Ext.ComponentQuery.query('gestcaissemanager gridpanel')[0]; const r = g.getStore().findRecord('ldCAISSEID', i);
    const n = g.getView().getNode(r); return { billetage: r.get('billetage'), ecart: r.get('ecart'), corrections: r.get('correctionsBilletage'),
      texte: n ? n.innerText.replace(/\s+/g, ' ') : '', badge: n ? !!n.querySelector('.badge-billetage-modifie') : false }; }, id);
  const voir = async (p, id) => {
    const noeud = await p.evaluate((i) => { const g = Ext.ComponentQuery.query('gestcaissemanager gridpanel')[0]; return g.getView().getNode(g.getStore().findRecord('ldCAISSEID', i)).id; }, id);
    await p.click('#' + noeud + ' .bouton-voir-billetage');
    await p.waitForFunction(() => { const w = Ext.ComponentQuery.query('#fenetreBilletage')[0]; return w && w.isVisible() && w.down('#versionsBilletage').getStore().getCount() > 0; }, null, { timeout: 20000 });
    await p.waitForTimeout(500);
  };
  const fenetre = (p) => p.evaluate(() => { const w = Ext.ComponentQuery.query('#fenetreBilletage')[0];
    return { resume: w.down('#resumeBilletage').getEl().dom.innerText.replace(/\s+/g, ' '), versions: w.down('#versionsBilletage').getStore().getRange().map((r) => r.data),
      formulaire: w.down('#formCorrectionBilletage').isVisible(), bouton: w.down('#btnCorrigerBilletage').isVisible(), texteBouton: w.down('#btnCorrigerBilletage').getText(),
      message: w.down('#messageCorrection').getEl() ? w.down('#messageCorrection').getEl().dom.innerText : '' }; });
  const fermer = async (p) => { await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('#btnFermerBilletage')[0].getId())); await p.waitForTimeout(300); };
  const taper = async (p, itemId, valeur) => {
    const id = await p.evaluate((i) => Ext.ComponentQuery.query('#fenetreBilletage #' + i)[0].inputEl.dom.id, itemId);
    /* comme l'utilisateur : clic, un temps, puis la frappe (la selection du champ au focus est differee par ExtJS) */
    await p.click('#' + id); await p.waitForTimeout(150); await p.keyboard.press('Control+A'); await p.keyboard.type(String(valeur), { delay: 40 });
  };
  const boutonCorriger = async (p) => p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('#btnCorrigerBilletage')[0].getId()));
  const ticketZ = (p) => p.evaluate(async ([j, u]) => { const r = await fetch('../api/v1/caisse/fetch-tickez', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ dtStart: j, dtEnd: j, hrStart: '00:00', hrEnd: '23:59', userId: '', description: 'ALL' }) }); return r.text(); }, [JOUR, USER]);
  const fenetresMessage = (p) => p.evaluate(() => Ext.ComponentQuery.query('messagebox{isVisible()}').length);

  try {
    /* 1. sans le droit */
    let { ctx, p } = await ouvrir(1366, 768);
    const tzAvant = await ticketZ(p);
    const l0 = await ligne(p, A);
    ok('Grille avant correction : A billetage 186 350, écart -1 000, pas de badge', l0.billetage === 186350 && l0.ecart === -1000 && !l0.badge, JSON.stringify(l0));
    await voir(p, A);
    let f = await fenetre(p);
    ok('Sans le droit : « Voir le billetage » montre la version de clôture (coupures, total, écart), sans formulaire ni bouton de correction',
      f.versions.length === 1 && f.versions[0].numero === 0 && f.versions[0].dixMille === 12 && f.versions[0].autre === 1850 && f.versions[0].total === 186350
      && f.versions[0].ecart === -1000 && !f.formulaire && !f.bouton, JSON.stringify(f));
    const refusSansDroit = await p.evaluate(async (i) => (await fetch('../api/v1/billetage/' + i + '/correction', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dixMille: 1, cinqMille: 0, deuxMille: 0, mille: 0, cinqCent: 0, autre: 0, commentaire: 'Essai sans droit' }) })).json(), A);
    ok('Sans le droit : une correction envoyée quand même est refusée par le serveur, rien n\'est écrit', refusSansDroit.success === false && /droit/.test(refusSansDroit.msg) && nbCorrections() === 0,
      JSON.stringify(refusSansDroit));
    await fermer(p);
    await ctx.close();

    /* 2. avec le droit */
    q(`INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) SELECT '${DROIT_LIEN}', '${ROLE}', lg_PRIVELEGE_ID, NOW(), NOW()`
      + ` FROM t_privilege WHERE str_NAME = 'P_BT_CORRIGER_BILLETAGE'`);
    ({ ctx, p } = await ouvrir(1366, 768));
    await voir(p, A);
    f = await fenetre(p);
    ok('Avec le droit : formulaire prérempli avec le billetage actuel, bouton « Corriger le billetage »', f.formulaire && f.bouton && f.texteBouton === 'Corriger le billetage'
      && /Corrections : 0 \/ 3/.test(f.resume), JSON.stringify(f).slice(0, 300));
    /* commentaire vide */
    await taper(p, 'cb_dixMille', 11);
    await boutonCorriger(p);
    await p.waitForTimeout(400);
    f = await fenetre(p);
    ok('Commentaire vide : refus affiché dans la fenêtre, aucune fenêtre surgissante, rien d\'écrit', /commentaire est obligatoire/i.test(f.message) && nbCorrections() === 0
      && await fenetresMessage(p) === 0, f.message);

    const corrections = [
      { saisie: { cb_dixMille: 11, cb_cinqCent: 7, cb_autre: 1250 }, commentaire: 'Recomptage : un billet de 10 000 compté deux fois', coupures: [11, 9, 7, 4, 7, 1250] },
      { saisie: { cb_cinqMille: 10, cb_deuxMille: 0 }, commentaire: 'Billets de 2 000 rangés avec les 5 000', coupures: [11, 10, 0, 4, 7, 1250] },
      { saisie: { cb_dixMille: 13, cb_mille: 0, cb_autre: 0 }, commentaire: 'Coffre recompté avec le pharmacien', coupures: [13, 10, 0, 0, 7, 0] },
    ];
    let attenduAvant = [12, 9, 7, 4, 3, 1850];
    for (let k = 0; k < corrections.length; k++) {
      const c = corrections[k];
      if (k > 0) { await voir(p, A); }
      for (const [champ, v] of Object.entries(c.saisie)) { await taper(p, champ, v); }
      await taper(p, 'cb_commentaire', c.commentaire);
      const total = 10000 * c.coupures[0] + 5000 * c.coupures[1] + 2000 * c.coupures[2] + 1000 * c.coupures[3] + 500 * c.coupures[4] + c.coupures[5];
      const apercu = await p.evaluate(() => Ext.ComponentQuery.query('#apercuCorrection')[0].getEl().dom.innerText);
      ok('Correction ' + (k + 1) + ' : nouveau total et nouvel écart calculés dans la fenêtre pendant la saisie', chiffres(apercu).includes(String(total)) && chiffres(apercu).includes(String(total - 187350)), apercu);
      await boutonCorriger(p);
      await p.waitForTimeout(400);
      f = await fenetre(p);
      ok('Correction ' + (k + 1) + ' : 1er clic = confirmation dans le bouton (montants avant → après), rien d\'écrit, aucune fenêtre', /^Confirmer/.test(f.texteBouton)
        && chiffres(f.texteBouton).includes(String(total)) && nbCorrections() === k && await fenetresMessage(p) === 0, f.texteBouton);
      await boutonCorriger(p);
      await p.waitForFunction((n) => { const w = Ext.ComponentQuery.query('#fenetreBilletage')[0]; return w && w.down('#versionsBilletage').getStore().getCount() === n + 2; }, k, { timeout: 20000 });
      await p.waitForTimeout(600);
      f = await fenetre(p);
      const base = baseA();
      const derniere = f.versions[f.versions.length - 1];
      ok('Correction ' + (k + 1) + ' : enregistrée ; base = fenêtre (billetage ' + total + ', écart ' + (total - 187350) + ', coupures)',
        nbCorrections() === k + 1 && base[0] === total && base[1] === total - 187350 && base.slice(2).join(',') === c.coupures.join(',')
        && derniere.numero === k + 1 && derniere.total === total && derniere.ecart === total - 187350 && derniere.commentaire === c.commentaire
        && /Corrections : /.test(f.resume) && chiffres(f.resume).includes(String(total - 187350)), 'base ' + base.join(',') + ' ; fenêtre ' + JSON.stringify(derniere) + ' ; ' + f.resume);
      const trace = q(`SELECT CONCAT_WS('|', user_id, commentaire, dix_mille_avant, cinq_mille_avant, deux_mille_avant, mille_avant, cinq_cent_avant, autre_avant, total_avant,`
        + ` dix_mille_apres, cinq_mille_apres, deux_mille_apres, mille_apres, cinq_cent_apres, autre_apres, total_apres, attendu, ecart_avant, ecart_apres,`
        + ` created_at >= '${DEBUT}') FROM billetage_correction WHERE ld_caisse_id = '${A}' AND numero = ${k + 1}`).split('|');
      const totalAvant = 10000 * attenduAvant[0] + 5000 * attenduAvant[1] + 2000 * attenduAvant[2] + 1000 * attenduAvant[3] + 500 * attenduAvant[4] + attenduAvant[5];
      ok('Correction ' + (k + 1) + ' : trace complète (qui, quand, commentaire, avant = version précédente, après, attendu, écarts)',
        trace[0] === USER && trace[1] === c.commentaire && trace.slice(2, 8).join(',') === attenduAvant.join(',') && Number(trace[8]) === totalAvant
        && trace.slice(9, 15).join(',') === c.coupures.join(',') && Number(trace[15]) === total && trace[16] === '187350' && Number(trace[17]) === totalAvant - 187350
        && Number(trace[18]) === total - 187350 && trace[19] === '1', trace.join('|'));
      attenduAvant = c.coupures;
      await fermer(p);
      await p.waitForTimeout(800);
      const l = await ligne(p, A);
      ok('Correction ' + (k + 1) + ' : grille = base (billetage, écart), badge « modifié » (' + (k + 1) + ' correction(s))', l.billetage === total && l.ecart === total - 187350
        && l.corrections === k + 1 && l.badge && /modifi/.test(l.texte), JSON.stringify(l));
    }
    await voir(p, A);
    f = await fenetre(p);
    ok('Après 3 corrections : 4 versions affichées (clôture + 3), plus de formulaire ni de bouton de correction', f.versions.length === 4 && f.versions.map((v) => v.numero).join(',') === '0,1,2,3'
      && f.versions[0].total === 186350 && !f.formulaire && !f.bouton && /3 \/ 3/.test(f.resume), JSON.stringify(f.versions.map((v) => [v.numero, v.total, v.ecart])));
    const quatrieme = await p.evaluate(async (i) => (await fetch('../api/v1/billetage/' + i + '/correction', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dixMille: 1, cinqMille: 0, deuxMille: 0, mille: 0, cinqCent: 0, autre: 0, commentaire: 'Quatrième correction' }) })).json(), A);
    ok('4e correction envoyée quand même : refusée (3 au plus), billetage inchangé', quatrieme.success === false && /3 fois/.test(quatrieme.msg) && nbCorrections() === 3 && baseA()[0] === 130000 + 50000 + 3500,
      JSON.stringify(quatrieme));
    await fermer(p);
    const lB = await ligne(p, B);
    ok('Caisse B jamais corrigée : pas de badge, écart 0', !lB.badge && lB.ecart === 0 && lB.corrections === 0, JSON.stringify(lB));

    /* 3. releve PDF de la Gestion de caisse : meme billetage et meme ecart */
    /* par le bouton « Imprimer » de l'ecran (periode deja choisie) : redirection vers le PDF produit */
    const redirige = ctx.waitForEvent('response', { predicate: (r) => /BalancePdfServlet\?mode=GESTION_CAISSE/.test(r.url()) && r.status() === 302, timeout: 120000 });
    const popup = ctx.waitForEvent('page', { timeout: 30000 }).catch(() => null);
    await p.click('#' + await p.evaluate(() => Ext.ComponentQuery.query('gestcaissemanager #imprimer')[0].getId()));
    const redir = await redirige;
    const pg = await popup; if (pg) { await pg.close().catch(() => {}); }
    const lieu = redir.headers().location || '';
    const fichier = path.join(os.tmpdir(), 'zze2e-cb-releve.pdf');
    /* le PDF est ecrit dans le dossier des editions du poste (configuration commune aux domaines) : lu comme les autres
       tests d'edition (support/editions.js) ; il peut n'etre complet qu'un instant apres la redirection */
    const surDisque = editions.fichierEdition(lieu);
    let debut = '';
    for (let k = 0; k < 20; k++) {
      if (fs.existsSync(surDisque)) { const o = fs.readFileSync(surDisque); debut = o.slice(0, 8).toString('latin1'); if (debut.startsWith('%PDF') && o.slice(-1024).toString('latin1').includes('%%EOF')) { break; } }
      await p.waitForTimeout(500);
    }
    fs.copyFileSync(surDisque, fichier);
    let texte = '';
    try { texte = execFileSync('pdftotext', ['-layout', fichier, '-'], { encoding: 'utf8' }); } catch (e) { texte = 'pdftotext : ' + e.message.slice(0, 200) + ' / ' + lieu + ' / debut : ' + JSON.stringify(debut); }
    const brut = texte.replace(/[\s.  ]/g, '');
    const totalFinal = 183500;
    ok('Relevé PDF de la Gestion de caisse : billetage corrigé (183 500) et écart recalculé (-3 850) de A, comme la grille et la base',
      brut.includes(String(totalFinal)) && brut.includes(String(totalFinal - 187350)), texte.split('\n').filter((x) => /183|3\s?850/.test(x)).join(' / ') || texte.slice(0, 300));
    try { fs.unlinkSync(fichier); } catch (e) { /* rien */ }

    const tzApres = await ticketZ(p);
    ok('Ticket Z du ' + JOUR + ' identique avant et après les 3 corrections', tzAvant === tzApres && tzAvant.length > 10, tzAvant.slice(0, 150) + ' / ' + tzApres.slice(0, 150));

    /* 4. journal */
    const journal = q(`SELECT COUNT(*) FROM t_event_log WHERE lg_USER_ID = '${USER}' AND dt_CREATED >= '${DEBUT}' AND str_DESCRIPTION LIKE 'Correction n%billetage%'`);
    ok('Journal : une ligne par correction (3)', journal === '3', journal);
    await ctx.close();

    /* 5. bilan */
    const apres = empreinte();
    const a = avant.split('|'); const z = apres.split('|');
    ok('Bilan : aucun mouvement de caisse, transaction, recette, résumé de caisse, billetage ou coupure en plus ; solde du soir, statut et date de A inchangés ;'
      + ' caisse B et soldes des caisses inchangés', avant === apres, 'avant ' + avant + ' / après ' + apres + ' (écarts : ' + a.map((x, i) => (x !== z[i] ? i + ':' + x + '→' + z[i] : '')).filter(Boolean).join(' ') + ')');

    /* 6. ergonomie a trois tailles d'ecran */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      const o = await ouvrir(w, h);
      /* grille : molette jusqu'a la derniere ligne (la grille puis le panneau central, comme l'utilisateur), pagination
         visible et c'est elle qui recoit le clic */
      const centre = await o.p.evaluate(() => { const r = Ext.ComponentQuery.query('gestcaissemanager gridpanel')[0].getView().getEl().dom.getBoundingClientRect();
        return [r.left + r.width / 2, Math.min(r.top + r.height / 2, window.innerHeight - 10)]; });
      await o.p.mouse.move(centre[0], centre[1]);
      for (let k = 0; k < 8; k++) { await o.p.mouse.wheel(0, 600); await o.p.waitForTimeout(120); }
      const g = await o.p.evaluate(() => { const v = Ext.ComponentQuery.query('gestcaissemanager gridpanel')[0].getView().getEl().dom;
        const rows = v.querySelectorAll('.x-grid-row'); const last = rows[rows.length - 1].getBoundingClientRect();
        const tb = Ext.ComponentQuery.query('gestcaissemanager pagingtoolbar')[0]; const pg = tb.getEl().dom.getBoundingClientRect();
        const vb = v.getBoundingClientRect();
        const dessus = document.elementFromPoint(pg.left + Math.min(40, pg.width / 2), pg.top + pg.height / 2);
        return { derniere: last.bottom <= Math.min(vb.bottom, window.innerHeight) + 1 && last.top >= vb.top - 1,
          pagination: pg.top >= 0 && pg.bottom <= window.innerHeight && pg.height > 0 && !!dessus && tb.getEl().dom.contains(dessus) }; });
      ok(w + '×' + h + ' : grille défilée jusqu\'à sa dernière ligne, pagination visible', g.derniere && g.pagination, JSON.stringify(g));
      await voir(o.p, A);
      const e = await o.p.evaluate(() => { const win = Ext.ComponentQuery.query('#fenetreBilletage')[0]; const r = win.getEl().dom.getBoundingClientRect();
        const visible = (c) => { const b = c.getEl().dom.getBoundingClientRect(); const x = b.left + b.width / 2; const y = b.top + b.height / 2;
          const el = document.elementFromPoint(x, y); return b.height > 0 && y < window.innerHeight && !!el && c.getEl().dom.contains(el); };
        const last = win.down('#versionsBilletage').getView().getEl().dom; last.scrollTop = last.scrollHeight;
        return { dedans: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight, fermer: visible(win.down('#btnFermerBilletage')),
          lignes: win.down('#versionsBilletage').getView().getEl().dom.querySelectorAll('.x-grid-row').length }; });
      ok(w + '×' + h + ' : fenêtre du billetage dans l\'écran, ses 4 versions affichées, bouton « Fermer » visible et non recouvert', e.dedans && e.fermer && e.lignes === 4, JSON.stringify(e));
      await fermer(o.p);
      await o.ctx.close();
    }
    /* formulaire de correction a 1280 x 600 (caisse B : bouton « Corriger » visible et cliquable) */
    const o = await ouvrir(1280, 600);
    await voir(o.p, B);
    const e = await o.p.evaluate(() => { const win = Ext.ComponentQuery.query('#fenetreBilletage')[0];
      const visible = (c) => { const b = c.getEl().dom.getBoundingClientRect(); const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return b.height > 0 && b.bottom <= window.innerHeight && !!el && c.getEl().dom.contains(el); };
      return { corriger: visible(win.down('#btnCorrigerBilletage')), fermer: visible(win.down('#btnFermerBilletage')), commentaire: visible(win.down('#cb_commentaire')),
        champs: ['cb_dixMille', 'cb_autre'].every((i) => visible(win.down('#' + i))) }; });
    ok('1280×600 : formulaire de correction (caisse B) : coupures, commentaire, « Corriger le billetage » et « Fermer » visibles et non recouverts',
      e.corriger && e.fermer && e.commentaire && e.champs, JSON.stringify(e));
    await fermer(o.p);
    await o.ctx.close();
    ok('Caisse B : simple consultation, toujours aucune correction', !TABLE() || q(`SELECT COUNT(*) FROM billetage_correction WHERE ld_caisse_id = '${B}'`) === '0');
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | '));
  } catch (x) {
    ok('Parcours sans exception', false, x.stack);
  } finally {
    await b.close();
    nettoyer();
    if (sauveDroit) {
      const [idL, role, priv] = sauveDroit.split(',');
      q(`INSERT IGNORE INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES ('${idL}', '${role}', '${priv}', NOW(), NOW())`);
    }
    ok('Jeu d\'essai retiré (caisses, billetages, corrections, droit temporaire, journal)', q(`SELECT COUNT(*) FROM t_resume_caisse WHERE ld_CAISSE_ID LIKE 'ZZE2E-CB%'`) === '0'
      && (!TABLE() || q(`SELECT COUNT(*) FROM billetage_correction WHERE ld_caisse_id LIKE 'ZZE2E-CB%'`) === '0') && q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE = '${DROIT_LIEN}'`) === '0');
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + (ko ? ' — ' + ko + ' échec(s)' : ' OK'));
    process.exit(ko ? 1 : 0);
  }
})();
