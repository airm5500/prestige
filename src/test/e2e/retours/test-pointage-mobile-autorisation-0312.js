/* PLAN DU 03/12, POINT 21 : RESSOURCES HUMAINES MOBILE (APPLICATION DE POINTAGE).
 *
 * Appareil autorise (session de l'application, routes v1/rh/moi*, en-tete X-Appareil) :
 *  - sans X-Appareil : rh/moi dit « non enregistre », le pointage est refuse, rien n'est ecrit ;
 *  - nouvel appareil : enregistre au premier appel, EN ATTENTE (nom gardé) ; connexion possible, pointage refuse ;
 *  - ecran RH, onglet « Pointage mobile » : le titre compte les appareils en attente ; bouton « Autoriser » (vrai
 *    clic) : ACTIF, qui et quand gardes en base et affiches ; le pointage passe (ligne MOBILE, terminal = nom) ;
 *  - un second appareil du meme utilisateur reste en attente : l'autorisation vaut pour un appareil ;
 *  - « Deconnecter tous les telephones » (bouton et confirmation de l'ecran) : chaque appareil autorise repasse en
 *    attente, le pointage est refuse jusqu'a une nouvelle autorisation ; « Retirer » : refuse (« retire »).
 * Mes demandes (permission, conges...) depuis l'application, sans P_SM_RH :
 *  - liste vide, puis PERMISSION demi-journee, CONGE de 3 jours, MALADIE ; un employeId d'un autre employe est
 *    ignore ; meme X-Client-Ref = une seule demande ; chevauchement, type inconnu, demi-journee sur 2 jours refuses ;
 *  - rapprochement : chaque demande identique dans l'application, dans la grille « Congés et absences » de l'ecran RH
 *    (administrateur) et en base (type, dates, demi-journee, motif, statut, demandeur) ;
 *  - decisions de l'officine (VALIDE, REFUSE) : « traitees » avec resultat, decidePar et decideLe = base ; la demande
 *    en attente reste dans « enCours » ;
 *  - retrait : seulement MA demande encore en attente ; une demande decidee ou celle d'un autre : refus ; 401 sans
 *    session ;
 *  - bilan : t_absence et t_pointage portent exactement les lignes attendues, ni plus ni moins.
 * Ergonomie : onglet « Pointage mobile » a 1280 x 600, 1366 x 768 et 1920 x 1080 (boutons de ligne et de la barre
 * visibles, non recouverts, la ligne en attente lisible).
 * Jeu d'essai (comptes, employes, appareils, pointages, demandes) pose puis retire.
 *
 * node src/test/e2e/retours/test-pointage-mobile-autorisation-0312.js
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const { connexion, ouvrirMenu } = require('../outils/vues');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 300) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8' }).replace(/\r/g, '').trim();
const U1 = 'E2E-P0312-U', L1 = 'e2e-p0312', M1 = 'E2e-P0312-Mdp7', E1 = 'E2E-P0312-EMP';
const U2 = 'E2E-P0312-V', L2 = 'e2e-p0312b', M2 = 'E2e-P0312b-Mdp7', E2 = 'E2E-P0312-EMP2';
const APP_A = 'e2e-0312-appareil-A', APP_B = 'e2e-0312-appareil-B', NOM_A = 'ZZ Telephone A 0312', NOM_B = 'ZZ Telephone B 0312';
const RUN = Date.now().toString(36);
const ROLE_VENDEUR = q("SELECT lg_ROLE_ID FROM t_role WHERE str_NAME = 'Vendeur'");
const ADMIN = q("SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '" + ENV_E2E.LOGIN + "'");
const retirer = () => q(`DELETE FROM mobile_client_ref WHERE ref LIKE 'e2e-0312-%'; DELETE FROM t_pointage WHERE employe_id IN ('${E1}', '${E2}');`
  + ` DELETE FROM t_absence WHERE employe_id IN ('${E1}', '${E2}'); DELETE FROM t_mobile_terminal WHERE lg_USER_ID IN ('${U1}', '${U2}');`
  + ` DELETE FROM t_employe WHERE id IN ('${E1}', '${E2}'); DELETE FROM t_role_user WHERE lg_USER_ID IN ('${U1}', '${U2}');`
  + ` DELETE FROM t_session_utilisateur WHERE lg_USER_ID IN ('${U1}', '${U2}'); DELETE FROM t_event_log WHERE lg_USER_ID IN ('${U1}', '${U2}');`
  + ` DELETE FROM t_user WHERE lg_USER_ID IN ('${U1}', '${U2}')`);
const d = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
/* jours de la demande : apres-demain et suivants, dans le mois si possible (grille « du mois » de l'ecran) */
const J = { perm: d(2), c1: d(3), c2: d(5), mal: d(6) };

(async () => {
  retirer();
  /* « Deconnecter tous » remet en attente tous les appareils de la base de travail : ils sont remis comme avant a la fin */
  const ACTIFS_AVANT = q("SELECT IFNULL(GROUP_CONCAT(CONCAT('''', id, '''')), '') FROM t_mobile_terminal WHERE statut = 'ACTIF'");
  for (const [u, l, m, e, nom] of [[U1, L1, M1, E1, 'ZZP0312'], [U2, L2, M2, E2, 'ZZP0312B']]) {
    q(`INSERT INTO t_user (lg_USER_ID, str_LOGIN, str_PASSWORD, str_FIRST_NAME, str_LAST_NAME, str_FUNCTION, str_STATUT, lg_EMPLACEMENT_ID, dt_CREATED, int_CONNEXION)`
      + ` VALUES ('${u}', '${l}', MD5('${m}'), 'E2E', 'POINTAGE', 'Vendeur', 'enable', '1', NOW(), 0)`);
    q(`INSERT INTO t_role_user (lg_USER_ROLE_ID, lg_ROLE_ID, lg_USER_ID, dt_CREATED) VALUES ('${u}', '${ROLE_VENDEUR}', '${u}', NOW())`);
    q(`INSERT INTO t_employe (id, matricule, nom, prenoms, statut, lg_USER_ID, created_at) VALUES ('${e}', '${e}', '${nom}', 'Mobile', 'ACTIF', '${u}', NOW())`);
  }
  const b = await ENV_E2E.lancer(chromium);
  const err = [];
  const appel = (p, m, u, c, h) => p.evaluate(async ([m, u, c, h]) => { const r = await fetch(u, { method: m, headers: Object.assign({ 'Content-Type': 'application/json' }, h || {}), body: c === undefined ? undefined : JSON.stringify(c) });
    let j = null; try { j = await r.json(); } catch (e) { /* vide */ } return { status: r.status, j }; }, [m, u, c, h]);
  const nbPointages = () => Number(q(`SELECT COUNT(*) FROM t_pointage WHERE employe_id = '${E1}'`));
  const statut = (app) => q(`SELECT IFNULL(MAX(statut), 'AUCUN') FROM t_mobile_terminal WHERE lg_USER_ID = '${U1}' AND appareil = '${app}'`);
  try {
    /* administrateur : ecran RH, onglet « Pointage mobile » */
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const adm = await ctx.newPage();
    adm.on('pageerror', (e) => err.push('RH: ' + e.message));
    await connexion(adm, ENV_E2E.LOGIN, 'e2etest');
    await ouvrirMenu(adm, 'RESSOURCES HUMAINES', 'Ressources humaines');
    await adm.waitForFunction(() => Ext.ComponentQuery.query('rhmanager #ongletMobile').length > 0, null, { timeout: 60000 });
    await adm.click('.x-tab:has-text("Pointage mobile")');
    await adm.waitForFunction(() => { const g = Ext.ComponentQuery.query('rhmanager #grilleTerminaux')[0]; return g && g.isVisible(true); }, null, { timeout: 30000 });
    const code = async () => (await appel(adm, 'GET', '../api/v1/rh/mobile/code')).j.code;
    const grille = () => adm.evaluate(() => Ext.ComponentQuery.query('rhmanager #grilleTerminaux')[0].getId());
    const actualiser = async () => { await adm.click('#' + (await grille()) + ' .x-btn:has-text("Actualiser")'); await adm.waitForTimeout(1500); };
    const boutonLigne = async (nom, cls) => { await adm.click('#' + (await grille()) + ' tr:has-text("' + nom + '") .' + cls); await adm.waitForTimeout(1500); };

    /* application (session cookie de l'utilisateur) */
    const app = await (await b.newContext()).newPage();
    await connexion(app, L1, M1);
    const hA = { 'X-Appareil': APP_A, 'X-Appareil-Nom': NOM_A }, hB = { 'X-Appareil': APP_B, 'X-Appareil-Nom': NOM_B };

    /* 1. sans X-Appareil */
    let r = await appel(app, 'GET', '../api/v1/rh/moi');
    ok('Sans X-Appareil : rh/moi répond, appareil non enregistré, non autorisé', r.status === 200 && r.j.success && r.j.appareil && r.j.appareil.enregistre === false
      && r.j.appareil.autorise === false && r.j.droits.pointage === true, JSON.stringify(r.j && r.j.appareil));
    r = await appel(app, 'POST', '../api/v1/rh/moi/pointages', { sens: 'ENTREE', code: await code() }, { 'X-Client-Ref': 'e2e-0312-p0-' + RUN });
    ok('Sans X-Appareil : pointage refusé (« Appareil non enregistré »), rien d\'écrit', r.j.success === false && r.j.appareil === null && /non enregistré/.test(r.j.msg) && nbPointages() === 0, JSON.stringify(r.j));

    /* 2. nouvel appareil : en attente */
    r = await appel(app, 'GET', '../api/v1/rh/moi', undefined, hA);
    ok('Nouvel appareil : enregistré EN_ATTENTE avec son nom, rh/moi le dit avec le message', r.j.appareil.enregistre === true && r.j.appareil.statut === 'EN_ATTENTE'
      && r.j.appareil.autorise === false && /autorisation/.test(r.j.appareil.message)
      && q(`SELECT CONCAT(statut, '|', nom) FROM t_mobile_terminal WHERE lg_USER_ID = '${U1}' AND appareil = '${APP_A}'`) === 'EN_ATTENTE|' + NOM_A, JSON.stringify(r.j.appareil));
    r = await appel(app, 'POST', '../api/v1/rh/moi/pointages', { sens: 'ENTREE', code: await code() }, Object.assign({ 'X-Client-Ref': 'e2e-0312-p1-' + RUN }, hA));
    ok('Appareil en attente : pointage refusé, rien d\'écrit', r.j.success === false && r.j.appareil === 'EN_ATTENTE' && nbPointages() === 0, JSON.stringify(r.j));

    /* 3. ecran : en attente compte dans le titre, bouton « Autoriser » */
    await actualiser();
    const vu = await adm.evaluate((n) => { const g = Ext.ComponentQuery.query('rhmanager #grilleTerminaux')[0]; const rec = g.getStore().findRecord('appareil', n);
      const tr = Array.from(g.getEl().dom.querySelectorAll('tr')).find((x) => x.textContent.includes(n)); return { titre: g.title, statut: rec && rec.get('statut'),
        texte: tr && tr.textContent, boutons: tr ? Array.from(tr.querySelectorAll('.rh-bouton-ligne')).map((x) => x.textContent) : [] }; }, NOM_A);
    ok('Écran RH : appareil listé (utilisateur, appareil), « en attente », boutons Autoriser et Retirer, titre « en attente d\'autorisation »',
      vu.statut === 'EN_ATTENTE' && /en attente/.test(vu.texte) && /E2E POINTAGE/.test(vu.texte) && vu.boutons.join(',') === 'Autoriser,Retirer' && /en attente d'autorisation/.test(vu.titre), JSON.stringify(vu));
    await boutonLigne(NOM_A, 'rh-bouton-autoriser');
    const trace = q(`SELECT CONCAT(statut, '|', autorise_par, '|', TIMESTAMPDIFF(SECOND, autorise_le, NOW()) < 120) FROM t_mobile_terminal WHERE lg_USER_ID = '${U1}' AND appareil = '${APP_A}'`);
    const ligneEcran = await adm.evaluate((n) => { const g = Ext.ComponentQuery.query('rhmanager #grilleTerminaux')[0]; const tr = Array.from(g.getEl().dom.querySelectorAll('tr')).find((x) => x.textContent.includes(n)); return tr ? tr.textContent : ''; }, NOM_A);
    const nomAdmin = q(`SELECT CONCAT_WS(' ', str_FIRST_NAME, str_LAST_NAME) FROM t_user WHERE lg_USER_ID = '${ADMIN}'`);
    ok('Bouton « Autoriser » : ACTIF, qui et quand gardés en base, affichés dans la ligne (autorisé, par l\'administrateur)', trace === 'ACTIF|' + ADMIN + '|1'
      && /autorisé/.test(ligneEcran) && ligneEcran.includes(nomAdmin.trim()), trace + ' / ' + ligneEcran);

    r = await appel(app, 'GET', '../api/v1/rh/moi', undefined, hA);
    ok('rh/moi : appareil autorisé', r.j.appareil.statut === 'ACTIF' && r.j.appareil.autorise === true && r.j.appareil.message === null, JSON.stringify(r.j.appareil));
    r = await appel(app, 'POST', '../api/v1/rh/moi/pointages', { sens: 'ENTREE', code: await code() }, Object.assign({ 'X-Client-Ref': 'e2e-0312-p2-' + RUN }, hA));
    const p2 = q(`SELECT CONCAT(sens, '|', source, '|', terminal, '|', saisi_par) FROM t_pointage WHERE employe_id = '${E1}'`);
    ok('Appareil autorisé : pointage accepté, une ligne MOBILE, terminal = nom de l\'appareil', r.j.success === true && nbPointages() === 1 && p2 === 'ENTREE|MOBILE|' + NOM_A + '|' + U1, JSON.stringify(r.j) + ' / ' + p2);

    /* 4. second appareil : l'autorisation vaut pour un appareil */
    q(`UPDATE t_pointage SET horodatage = horodatage - INTERVAL 3 MINUTE WHERE employe_id = '${E1}'`);
    r = await appel(app, 'POST', '../api/v1/rh/moi/pointages', { sens: 'SORTIE', code: await code() }, Object.assign({ 'X-Client-Ref': 'e2e-0312-p3-' + RUN }, hB));
    ok('Second appareil du même utilisateur : enregistré en attente, pointage refusé', r.j.success === false && r.j.appareil === 'EN_ATTENTE' && statut(APP_B) === 'EN_ATTENTE' && nbPointages() === 1, JSON.stringify(r.j));

    /* 5. « Deconnecter tous les telephones » : chacun a autoriser de nouveau */
    await adm.click('#' + (await grille()) + ' .x-btn:has-text("Déconnecter tous les téléphones")');
    await adm.waitForSelector('.x-message-box', { state: 'visible', timeout: 10000 });
    const question = await adm.textContent('.x-message-box .x-window-body');
    await adm.click('.x-message-box .x-btn:has-text("Yes"), .x-message-box .x-btn:has-text("Oui")');
    await adm.waitForFunction(() => Ext.ComponentQuery.query('messagebox').some((w) => w.isVisible() && /en attente/.test(w.down('displayfield') ? w.down('displayfield').getValue() : w.msg.getEl().dom.textContent)), null, { timeout: 15000 }).catch(() => {});
    await adm.click('.x-message-box .x-btn:has-text("OK")').catch(() => {});
    await adm.waitForTimeout(1500);
    ok('« Déconnecter tous » : la question annonce la nouvelle autorisation ; l\'appareil autorisé repasse en attente, aucun appareil ACTIF ne reste',
      /autorisés de nouveau/.test(question) && statut(APP_A) === 'EN_ATTENTE' && q("SELECT COUNT(*) FROM t_mobile_terminal WHERE statut = 'ACTIF'") === '0', question + ' / ' + statut(APP_A));
    r = await appel(app, 'POST', '../api/v1/rh/moi/pointages', { sens: 'SORTIE', code: await code() }, Object.assign({ 'X-Client-Ref': 'e2e-0312-p4-' + RUN }, hA));
    ok('Après « Déconnecter tous » : pointage refusé tant que l\'appareil n\'est pas autorisé de nouveau', r.j.success === false && r.j.appareil === 'EN_ATTENTE' && nbPointages() === 1, JSON.stringify(r.j));
    await actualiser();
    await boutonLigne(NOM_A, 'rh-bouton-autoriser');
    r = await appel(app, 'POST', '../api/v1/rh/moi/pointages', { sens: 'SORTIE', code: await code() }, Object.assign({ 'X-Client-Ref': 'e2e-0312-p5-' + RUN }, hA));
    ok('Autorisé de nouveau : pointage accepté (SORTIE), deux lignes en tout', r.j.success === true && r.j.sens === 'SORTIE' && nbPointages() === 2, JSON.stringify(r.j));
    await boutonLigne(NOM_A, 'rh-bouton-retirer');
    q(`UPDATE t_pointage SET horodatage = horodatage - INTERVAL 3 MINUTE WHERE employe_id = '${E1}'`);
    r = await appel(app, 'POST', '../api/v1/rh/moi/pointages', { sens: 'ENTREE', code: await code() }, Object.assign({ 'X-Client-Ref': 'e2e-0312-p6-' + RUN }, hA));
    ok('« Retirer » : REVOQUE, pointage refusé (« retiré »)', statut(APP_A) === 'REVOQUE' && r.j.success === false && r.j.appareil === 'REVOQUE' && /retiré/.test(r.j.msg) && nbPointages() === 2, JSON.stringify(r.j));

    /* 6. ergonomie de l'onglet a trois tailles */
    for (const [l, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await adm.setViewportSize({ width: l, height: h });
      await adm.waitForTimeout(1200);
      await actualiser();
      const e = await adm.evaluate((n) => {
        const g = Ext.ComponentQuery.query('rhmanager #grilleTerminaux')[0], gb = g.getEl().dom.getBoundingClientRect();
        const dessus = (el) => { const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2; const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
        const tr = Array.from(g.getEl().dom.querySelectorAll('tr')).find((x) => x.textContent.includes(n));
        if (tr) { tr.scrollIntoView({ block: 'nearest' }); }
        const bl = tr ? Array.from(tr.querySelectorAll('.rh-bouton-ligne')) : [];
        const barre = Array.from(g.getEl().dom.querySelectorAll('.x-toolbar .x-btn')).filter((x) => x.offsetParent);
        return { lignes: bl.length, lignesOk: bl.every((x) => { const r = x.getBoundingClientRect(); return r.width > 0 && r.right <= gb.right + 1 && r.bottom <= window.innerHeight && dessus(x); }),
          barreOk: barre.length >= 2 && barre.every((x) => { const r = x.getBoundingClientRect(); return r.right <= window.innerWidth && r.bottom <= window.innerHeight && dessus(x); }),
          horizontal: document.documentElement.scrollWidth <= window.innerWidth + 1 };
      }, NOM_B);
      ok(`Ergonomie ${l} x ${h} : ligne en attente lisible, Autoriser / Retirer et boutons de la barre visibles et non recouverts`, e.lignes === 2 && e.lignesOk && e.barreOk, JSON.stringify(e));
    }
    await adm.setViewportSize({ width: 1366, height: 768 });

    /* 7. mes demandes */
    r = await appel(app, 'GET', '../api/v1/rh/moi/demandes');
    ok('Mes demandes : vides au départ, types proposés (dont PERMISSION)', r.j.success && r.j.enCours.length === 0 && r.j.traitees.length === 0 && r.j.types.includes('PERMISSION') && r.j.types.includes('CONGE'), JSON.stringify(r.j));
    const perm = await appel(app, 'POST', '../api/v1/rh/moi/demandes', { type: 'PERMISSION', debut: J.perm, fin: J.perm, demiJournee: 'APRES_MIDI', motif: 'Rendez-vous médical', employeId: E2, id: 'faux' }, { 'X-Client-Ref': 'e2e-0312-d1-' + RUN });
    const perm2 = await appel(app, 'POST', '../api/v1/rh/moi/demandes', { type: 'PERMISSION', debut: J.perm, fin: J.perm, demiJournee: 'APRES_MIDI', motif: 'Rendez-vous médical' }, { 'X-Client-Ref': 'e2e-0312-d1-' + RUN });
    ok('Permission demandée : pour MON employé (employeId d\'un autre ignoré), même X-Client-Ref = même réponse, une seule ligne', perm.j.success && perm2.j.id === perm.j.id
      && q(`SELECT COUNT(*) FROM t_absence WHERE employe_id IN ('${E1}', '${E2}')`) === '1' && q(`SELECT employe_id FROM t_absence WHERE id = '${perm.j.id}'`) === E1, JSON.stringify(perm.j));
    const conge = await appel(app, 'POST', '../api/v1/rh/moi/demandes', { type: 'CONGE', debut: J.c1, fin: J.c2 }, { 'X-Client-Ref': 'e2e-0312-d2-' + RUN });
    const mal = await appel(app, 'POST', '../api/v1/rh/moi/demandes', { type: 'MALADIE', debut: J.mal, fin: J.mal, motif: 'Grippe' }, { 'X-Client-Ref': 'e2e-0312-d3-' + RUN });
    const chev = await appel(app, 'POST', '../api/v1/rh/moi/demandes', { type: 'AUTRE', debut: J.c2, fin: J.c2 }, { 'X-Client-Ref': 'e2e-0312-d4-' + RUN });
    const inconnu = await appel(app, 'POST', '../api/v1/rh/moi/demandes', { type: 'VACANCES', debut: d(20), fin: d(20) }, { 'X-Client-Ref': 'e2e-0312-d5-' + RUN });
    const demi = await appel(app, 'POST', '../api/v1/rh/moi/demandes', { type: 'CONGE', debut: d(20), fin: d(21), demiJournee: 'MATIN' }, { 'X-Client-Ref': 'e2e-0312-d6-' + RUN });
    ok('Congé de 3 jours et maladie acceptés ; chevauchement, type inconnu et demi-journée sur 2 jours refusés', conge.j.success && mal.j.success && chev.j.success === false
      && /Chevauche/.test(chev.j.msg) && inconnu.j.success === false && demi.j.success === false && q(`SELECT COUNT(*) FROM t_absence WHERE employe_id = '${E1}'`) === '3',
    [chev.j.msg, inconnu.j.msg, demi.j.msg].join(' | '));

    /* decisions de l'officine (droit de valider : administrateur) */
    const v = await appel(adm, 'POST', '../api/v1/rh/absences/' + conge.j.id + '/decision?statut=VALIDE');
    const rf = await appel(adm, 'POST', '../api/v1/rh/absences/' + mal.j.id + '/decision?statut=REFUSE');
    const mes = (await appel(app, 'GET', '../api/v1/rh/moi/demandes')).j;
    const base = q(`SELECT GROUP_CONCAT(CONCAT_WS('|', id, type, debut, fin, IFNULL(demi_journee, ''), IFNULL(motif, ''), statut, demande_par, IFNULL(valide_par, ''), IFNULL(DATE_FORMAT(dt_validation, '%Y-%m-%d %H:%i'), '')) ORDER BY id SEPARATOR ';') FROM t_absence WHERE employe_id = '${E1}'`)
      .split(';').sort();
    const vuApp = [...mes.enCours, ...mes.traitees].map((x) => [x.id, x.type, x.debut, x.fin, x.demiJournee, x.motif, x.statut,
      x.statut === 'DEMANDE' ? U1 : U1, x.decidePar ? (x.statut === 'DEMANDE' ? '' : ADMIN) : '', x.decideLe].join('|')).sort();
    ok('Décisions VALIDE et REFUSE prises par l\'officine', v.j.success && rf.j.success, JSON.stringify([v.j, rf.j]));
    ok('Application : en cours = la permission ; traitées = congé (Validée) puis maladie (Refusée), décidées par l\'administrateur',
      mes.enCours.length === 1 && mes.enCours[0].id === perm.j.id && mes.enCours[0].resultat === 'En attente'
      && mes.traitees.length === 2 && mes.traitees.find((x) => x.id === conge.j.id).resultat === 'Validée' && mes.traitees.find((x) => x.id === mal.j.id).resultat === 'Refusée'
      && mes.traitees.every((x) => x.decidePar.includes(nomAdmin.trim()) && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(x.decideLe)), JSON.stringify(mes).slice(0, 300));
    ok('Rapprochement application = base, ligne par ligne (type, dates, demi-journée, motif, statut, demandeur, décideur, date de décision)',
      JSON.stringify(vuApp) === JSON.stringify(base), JSON.stringify(vuApp) + ' // ' + JSON.stringify(base));
    ok('Jours comptés : permission 0,5 ; congé 3 ; maladie 1', [...mes.enCours, ...mes.traitees].map((x) => x.type + ':' + x.jours).sort().join(',') === 'CONGE:3,MALADIE:1,PERMISSION:0.5',
      [...mes.enCours, ...mes.traitees].map((x) => x.type + ':' + x.jours).join(','));

    /* ecran RH : grille « Conges et absences » (vue web des memes demandes) */
    await adm.click('.x-tab:has-text("Congés et absences")');
    await adm.waitForFunction((n) => { const g = Ext.ComponentQuery.query('rhmanager #grilleAbsences')[0]; return g && g.getStore().getCount() >= 0 && g.isVisible(true); }, null, { timeout: 30000 });
    const moisDemandes = new Set(Object.values(J).map((x) => x.slice(0, 7)));
    const vueWeb = [];
    for (let k = 0; k < moisDemandes.size; k++) {
      await adm.waitForTimeout(2500);
      vueWeb.push(...await adm.evaluate((e) => Ext.ComponentQuery.query('rhmanager #grilleAbsences')[0].getStore().getRange().filter((x) => x.get('employeId') === e)
        .map((x) => [x.get('id'), x.get('type'), x.get('debut'), x.get('fin'), x.get('demiJournee'), x.get('motif'), x.get('statut')].join('|')), E1));
      if (k + 1 < moisDemandes.size) { await adm.click('#' + (await adm.evaluate(() => Ext.ComponentQuery.query('rhmanager #moisSuiv')[0].getId()))); }
    }
    const webUniques = Array.from(new Set(vueWeb)).sort();
    const baseCourte = base.map((x) => x.split('|').slice(0, 7).join('|')).sort();
    ok('Rapprochement écran RH (grille « Congés et absences ») = application = base', JSON.stringify(webUniques) === JSON.stringify(baseCourte), JSON.stringify(webUniques) + ' // ' + JSON.stringify(baseCourte));

    /* retrait */
    const autre = await (await b.newContext()).newPage();
    await connexion(autre, L2, M2);
    const volAutre = await appel(autre, 'DELETE', '../api/v1/rh/moi/demandes/' + perm.j.id);
    const decidee = await appel(app, 'DELETE', '../api/v1/rh/moi/demandes/' + conge.j.id);
    const lesAutres = (await appel(autre, 'GET', '../api/v1/rh/moi/demandes')).j;
    ok('Un autre utilisateur ne voit ni ne retire mes demandes ; une demande décidée ne se retire pas', volAutre.j.success === false && decidee.j.success === false
      && lesAutres.enCours.length === 0 && lesAutres.traitees.length === 0 && q(`SELECT COUNT(*) FROM t_absence WHERE employe_id = '${E1}'`) === '3', JSON.stringify([volAutre.j, decidee.j]));
    const retrait = await appel(app, 'DELETE', '../api/v1/rh/moi/demandes/' + perm.j.id);
    const apres = (await appel(app, 'GET', '../api/v1/rh/moi/demandes')).j;
    ok('Retrait de ma demande en attente : retirée, les traitées restent', retrait.j.success && apres.enCours.length === 0 && apres.traitees.length === 2
      && q(`SELECT COUNT(*) FROM t_absence WHERE id = '${perm.j.id}'`) === '0', JSON.stringify(retrait.j));

    const anonyme = await (await b.newContext()).newPage();
    await anonyme.goto((process.env.BASE || 'http://localhost:8080/prestige') + '/security/index.html', { waitUntil: 'domcontentloaded' });
    const a1 = await appel(anonyme, 'GET', '../api/v1/rh/moi/demandes');
    const a2 = await appel(anonyme, 'POST', '../api/v1/rh/moi/demandes', { type: 'CONGE', debut: d(30), fin: d(30) });
    ok('Sans session : 401 sur mes demandes (lecture et écriture)', a1.status === 401 && a2.status === 401, a1.status + ' / ' + a2.status);

    /* bilan */
    ok('Bilan : exactement 2 pointages (ENTREE, SORTIE) et 2 demandes (CONGE validé, MALADIE refusée) pour l\'employé ; rien pour l\'autre',
      q(`SELECT GROUP_CONCAT(sens ORDER BY horodatage) FROM t_pointage WHERE employe_id = '${E1}'`) === 'ENTREE,SORTIE'
      && q(`SELECT GROUP_CONCAT(CONCAT(type, ':', statut) ORDER BY type) FROM t_absence WHERE employe_id = '${E1}'`) === 'CONGE:VALIDE,MALADIE:REFUSE'
      && q(`SELECT COUNT(*) FROM t_absence WHERE employe_id = '${E2}'`) === '0' && q(`SELECT COUNT(*) FROM t_pointage WHERE employe_id = '${E2}'`) === '0');
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack);
  } finally {
    await b.close();
    retirer();
    ok('Jeu d\'essai retiré (comptes, employés, appareils, pointages, demandes)', q(`SELECT COUNT(*) FROM t_user WHERE lg_USER_ID IN ('${U1}', '${U2}')`) === '0'
      && q(`SELECT COUNT(*) FROM t_mobile_terminal WHERE appareil IN ('${APP_A}', '${APP_B}')`) === '0' && q(`SELECT COUNT(*) FROM t_absence WHERE employe_id IN ('${E1}', '${E2}')`) === '0');
    if (ACTIFS_AVANT) { q(`UPDATE t_mobile_terminal SET statut = 'ACTIF' WHERE id IN (${ACTIFS_AVANT})`); }
    ok('Appareils de la base de travail remis comme avant le test', q("SELECT IFNULL(GROUP_CONCAT(CONCAT('''', id, '''')), '') FROM t_mobile_terminal WHERE statut = 'ACTIF'").split(',').sort().join(',') === ACTIFS_AVANT.split(',').sort().join(','));
    const ko = res.filter((x) => !x.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' OK');
    process.exit(ko ? 1 : 0);
  }
})();
