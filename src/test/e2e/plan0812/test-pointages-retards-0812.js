/* Plan du 08/12, point 3 : pointages et retards.
 *
 * Decision du 09/12 : sans planning saisi pour le jour, le retard se mesure sur l'horaire habituel de l'employe (par
 * jour de la semaine) ; tolerance commune (KEY_RH_TOLERANCE_RETARD) ; rapport periodique par employe et classement
 * de tous les employes par taux de retard.
 *
 * Jeu d'essai (marque ZZE2E-RT, semaine du lundi 02/11/2026), retire a la fin :
 *  - A : horaire habituel saisi PAR LA FICHE (lun-ven 08:00-17:00, pause 60), aucun planning ; lun 08:20 (20 min),
 *    mar 07:55, mer 08:03 (sous la tolerance de 5), jeu 08:45 (45 min), sam 09:00-12:00 (pas d'horaire le samedi) ;
 *  - B : horaire habituel lun-mar 08:00-17:00 MAIS planning du lundi 09:00-18:00 (le planning prime) ; lun 09:10
 *    (10 min, et non 70), mar 08:00 ;
 *  - C : habituel lun-ven 07:30-16:30 ; lun 07:30 a l'heure ;
 *  - D : ni planning ni horaire ; lun 08:00-17:00 : aucun jour controle, taux « — », classe apres les autres.
 * Controles :
 *  - fiche : saisie par clics, enregistrement en base, relecture a la reouverture, saisie incomplete refusee ;
 *  - presence du jour : prevu « (habituel) », retard mesure sur l'horaire habituel ;
 *  - tableau : jours controles, retards, minutes, taux, retard moyen, rang et ordre du classement ;
 *  - rapport de l'employe (bouton et double-clic) : synthese et detail jour par jour ;
 *  - rapprochement ecran / Excel (tableau et detail) / PDF (tableau et rapport) / calcul attendu ;
 *  - tolerance a 0, 1 et 5 (parametre restaure) ;
 *  - bilan avant / apres : seules les lignes d'horaire de A sont ecrites ; tout est retire a la fin ;
 *  - ergonomie a 1280x600, 1366x768 et 1920x1080 ; aucune erreur JavaScript.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const BASE = ENV_E2E.BASE;
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-sN', '-e', s], { encoding: 'utf8' }).trim();
const exec = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, '-e', s], { encoding: 'utf8' });
const URL = (process.env.BASE || 'http://localhost:8080/prestige');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-retards-'));
const lireXlsx = (f) => JSON.parse(execFileSync('python', ['-X', 'utf8', '-c', `import json,sys,openpyxl
wb=openpyxl.load_workbook(sys.argv[1])
print(json.dumps([[c.value for c in r] for r in wb.worksheets[0].iter_rows()],ensure_ascii=False,default=str))`, f], { encoding: 'utf8' }));
const pdfTexte = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8' });
const esp = (s) => String(s == null ? '' : s).replace(/[  ]/g, ' ').replace(/\s+/g, ' ').trim();

const MARQUE = "matricule LIKE 'ZZE2E-RT-%'";
const DU = '2026-11-02', AU = '2026-11-08';
const PARAM = 'KEY_RH_TOLERANCE_RETARD';

function nettoyer() {
  exec(`DELETE FROM t_pointage WHERE employe_id IN (SELECT id FROM t_employe WHERE ${MARQUE});`
    + `DELETE FROM t_planning WHERE employe_id IN (SELECT id FROM t_employe WHERE ${MARQUE});`
    + `DELETE FROM t_horaire_habituel WHERE employe_id IN (SELECT id FROM t_employe WHERE ${MARQUE});`
    + `DELETE FROM t_employe WHERE ${MARQUE};`);
}

function pointer(id, jour, entree, sortie) {
  let s = '';
  [[entree, 'ENTREE'], [sortie, 'SORTIE']].forEach(([h, sens], i) => {
    if (h) {
      s += `INSERT INTO t_pointage (id, employe_id, horodatage, sens, source, motif, created_at) VALUES`
        + ` ('${id}-${jour}-${i}', '${id}', '${jour} ${h}:00', '${sens}', 'MANUEL', 'ZZE2E', NOW());`;
    }
  });
  return s;
}

(async () => {
  nettoyer();
  const tolAvant = q(`SELECT str_VALUE FROM t_parameters WHERE str_KEY = '${PARAM}'`);
  const tolerance = (v) => exec(tolAvant !== '' ? `UPDATE t_parameters SET str_VALUE = '${v}' WHERE str_KEY = '${PARAM}'`
    : `INSERT INTO t_parameters (str_KEY, str_VALUE) VALUES ('${PARAM}', '${v}') ON DUPLICATE KEY UPDATE str_VALUE = '${v}'`);
  /* employes : sans ceux que l'ouverture du menu RH rattache aux utilisateurs (synchronisation existante, voulue) */
  const DEBUT = q('SELECT NOW()');
  const bilan = () => ({ horaires: q('SELECT COUNT(*) FROM t_horaire_habituel'), employes: q(`SELECT COUNT(*) FROM t_employe WHERE NOT (created_at >= '${DEBUT}' AND lg_USER_ID IS NOT NULL)`),
    planning: q('SELECT COUNT(*) FROM t_planning'), pointages: q('SELECT COUNT(*) FROM t_pointage'), absences: q('SELECT COUNT(*) FROM t_absence') });
  const avantTout = bilan();
  let b = null, p = null, ctx = null;
  const err = [];
  const telecharger = async (u, nom) => {
    const b64 = await p.evaluate(async (u) => { const r = await fetch(u); const t = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < t.length; i++) { s += String.fromCharCode(t[i]); } return btoa(s); }, u);
    const f = path.join(TMP, nom); fs.writeFileSync(f, Buffer.from(b64, 'base64')); return f;
  };
  try {
  /* donnees d'essai dans le try : retirees meme si la suite echoue */
  exec("INSERT INTO t_employe (id, matricule, nom, prenoms, statut, created_at) VALUES"
    + " ('ZZE2E-RT-A', 'ZZE2E-RT-A', 'ZZE2E RETARD', 'Awa', 'ACTIF', NOW()), ('ZZE2E-RT-B', 'ZZE2E-RT-B', 'ZZE2E RETARD', 'Bakary', 'ACTIF', NOW()),"
    + " ('ZZE2E-RT-C', 'ZZE2E-RT-C', 'ZZE2E RETARD', 'Chloé', 'ACTIF', NOW()), ('ZZE2E-RT-D', 'ZZE2E-RT-D', 'ZZE2E RETARD', 'David', 'ACTIF', NOW()),"
    + " ('ZZE2E-RT-E', 'ZZE2E-RT-E', 'ZZE2E RETARD', 'Ernest', 'ACTIF', NOW()), ('ZZE2E-RT-F', 'ZZE2E-RT-F', 'ZZE2E RETARD', 'Fanta', 'ACTIF', NOW()),"
    + " ('ZZE2E-RT-G', 'ZZE2E-RT-G', 'ZZE2E RETARD', 'Gédéon', 'ACTIF', NOW());"
    + "INSERT INTO t_planning (id, employe_id, jour, type, debut, fin, pause_minutes) VALUES ('ZZE2E-RT-PL1', 'ZZE2E-RT-B', '2026-11-02', 'TRAVAIL', '09:00', '18:00', 60);"
    + "INSERT INTO t_horaire_habituel (employe_id, depuis, jour_semaine, debut, fin, pause_minutes) VALUES"
    + " ('ZZE2E-RT-B', '2000-01-01', 0, NULL, NULL, 0), ('ZZE2E-RT-B', '2000-01-01', 1, '08:00', '17:00', 60), ('ZZE2E-RT-B', '2000-01-01', 2, '08:00', '17:00', 60),"
    + " ('ZZE2E-RT-C', '2000-01-01', 0, NULL, NULL, 0), ('ZZE2E-RT-C', '2000-01-01', 1, '07:30', '16:30', 60), ('ZZE2E-RT-C', '2000-01-01', 2, '07:30', '16:30', 60),"
    + " ('ZZE2E-RT-C', '2000-01-01', 3, '07:30', '16:30', 60), ('ZZE2E-RT-C', '2000-01-01', 4, '07:30', '16:30', 60), ('ZZE2E-RT-C', '2000-01-01', 5, '07:30', '16:30', 60),"
    /* gardes de nuit habituelles du lundi (22:00-06:00) : E ne l'a pas faite, F l'a faite */
    + " ('ZZE2E-RT-E', '2000-01-01', 0, NULL, NULL, 0), ('ZZE2E-RT-E', '2000-01-01', 1, '22:00', '06:00', 0), ('ZZE2E-RT-E', '2000-01-01', 2, '08:00', '17:00', 60),"
    + " ('ZZE2E-RT-F', '2000-01-01', 0, NULL, NULL, 0), ('ZZE2E-RT-F', '2000-01-01', 1, '22:00', '06:00', 0),"
    /* G : garde habituelle du lundi non faite, mais une simple sortie le lundi a 18:30 (apres le seuil de 18:00) */
    + " ('ZZE2E-RT-G', '2000-01-01', 0, NULL, NULL, 0), ('ZZE2E-RT-G', '2000-01-01', 1, '22:00', '06:00', 0);"
    + pointer('ZZE2E-RT-A', '2026-11-02', '08:20', '17:00') + pointer('ZZE2E-RT-A', '2026-11-03', '07:55', '17:00') + pointer('ZZE2E-RT-A', '2026-11-04', '08:03', '17:00')
    + pointer('ZZE2E-RT-A', '2026-11-05', '08:45', '17:00') + pointer('ZZE2E-RT-A', '2026-11-07', '09:00', '12:00')
    + pointer('ZZE2E-RT-B', '2026-11-02', '09:10', '18:00') + pointer('ZZE2E-RT-B', '2026-11-03', '08:00', '17:00')
    + pointer('ZZE2E-RT-C', '2026-11-02', '07:30', '16:30') + pointer('ZZE2E-RT-D', '2026-11-02', '08:00', '17:00')
    + pointer('ZZE2E-RT-E', '2026-11-03', '08:10', '17:00') + pointer('ZZE2E-RT-F', '2026-11-02', '22:00', null) + pointer('ZZE2E-RT-F', '2026-11-03', null, '06:00')
    + pointer('ZZE2E-RT-G', '2026-11-02', null, '18:30') + pointer('ZZE2E-RT-G', '2026-11-03', '08:00', '17:00'));
  const avantSaisie = bilan();
    b = await ENV_E2E.lancer(chromium);
    ctx = await b.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
    p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(String(e.message)));
    tolerance(5);
    await p.goto(URL + '/security/index.html', { waitUntil: 'domcontentloaded' });
    await p.fill('#str_login', ENV_E2E.LOGIN); await p.fill('#str_password', 'e2etest'); await p.click('#login');
    await p.waitForURL('**/general/**', { timeout: 60000 });
    await p.waitForFunction(() => window.Ext && window.testextjs && testextjs.app && Ext.ComponentQuery.query('navigation').length
      && Ext.ComponentQuery.query('navigation')[0].getStore()._menuCharge, null, { timeout: 120000 });
    await p.waitForTimeout(1500);
    const idDe = (sel) => p.evaluate((s) => { const c = Ext.ComponentQuery.query(s)[0]; return c ? c.getId() : null; }, sel);
    const clic = async (sel, attente) => { await p.click('#' + (await idDe(sel))); await p.waitForTimeout(attente || 1200); };
    const saisir = async (sel, texte) => {
      const id = await p.evaluate((s) => { const c = Ext.ComponentQuery.query(s)[0]; return c.inputEl.dom.id; }, sel);
      await p.click('#' + id, { clickCount: 3 }); await p.keyboard.press('Control+A'); await p.keyboard.press('Delete');
      if (texte) { await p.keyboard.type(texte); }
    };
    const boite = () => p.evaluate(() => Ext.MessageBox.isVisible() ? Ext.MessageBox.msg.getEl().dom.textContent : '');
    const fermerBoite = () => p.evaluate(() => { if (Ext.MessageBox.isVisible()) { Ext.MessageBox.hide(); } });
    const onglet = async (id) => { await p.click('#' + await p.evaluate((i) => Ext.ComponentQuery.query('rhmanager #' + i)[0].tab.getId(), id)); await p.waitForTimeout(1800); };
    await p.evaluate(() => testextjs.app.getController('App').onRedirectTo('rhmanager', {}));
    await p.waitForFunction(() => Ext.ComponentQuery.query('rhmanager').length > 0, null, { timeout: 30000 });
    await p.waitForTimeout(2500);

    /* ------------------------------------------------ fiche : horaire habituel de A */
    await onglet('ongletEmployes');
    await saisir('rhmanager #rechercheEmploye', 'ZZE2E-RT'); await p.keyboard.press('Enter'); await p.waitForTimeout(1800);
    const ligneA = await p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletEmployes')[0]; const r = g.getStore().findRecord('matricule', 'ZZE2E-RT-A'); return r ? g.getView().getNode(r).id : null; });
    ok('Employé A listé dans l\'onglet Employés', !!ligneA);
    await p.dblclick('#' + ligneA); await p.waitForTimeout(1800);
    const fiche = await p.evaluate(() => { const f = Ext.ComponentQuery.query('#ficheEmploye')[0]; const h = f.down('#horaireHabituel');
      return { visible: f.up('window').isVisible(), cadre: !!h, jours: [1, 2, 3, 4, 5, 6, 7].map((i) => f.down('#horaire' + i).fieldLabel).join(','),
        vides: [1, 2, 3, 4, 5, 6, 7].every((i) => !f.down('#horaire' + i).down('#hDebut').getValue()) }; });
    ok('Fiche de A : cadre « Horaire habituel », lundi à dimanche, vide au départ', fiche.visible && fiche.cadre && fiche.jours === 'Lundi,Mardi,Mercredi,Jeudi,Vendredi,Samedi,Dimanche' && fiche.vides, JSON.stringify(fiche));
    /* saisie incomplete : mardi sans fin -> refus, rien en base */
    await saisir('#ficheEmploye #horaire2 #hDebut', '08:00');
    await clic('#ficheEmploye #btnEnregistrerEmploye', 1500);
    const refus = await boite(); await fermerBoite();
    ok('Horaire incomplet (mardi sans fin) : refusé avec le jour nommé, rien écrit', /Horaire habituel du mardi/.test(refus)
      && q("SELECT COUNT(*) FROM t_horaire_habituel WHERE employe_id = 'ZZE2E-RT-A'") === '0', refus);
    for (let i = 1; i <= 5; i++) {
      await saisir(`#ficheEmploye #horaire${i} #hDebut`, '08:00');
      await saisir(`#ficheEmploye #horaire${i} #hFin`, '17:00');
      await saisir(`#ficheEmploye #horaire${i} #hPause`, '60');
    }
    await clic('#ficheEmploye #btnEnregistrerEmploye', 2000);
    const enBase = q("SELECT GROUP_CONCAT(CONCAT(depuis, ' ', jour_semaine, ' ', COALESCE(TIME_FORMAT(debut, '%H:%i'), ''), '-', COALESCE(TIME_FORMAT(fin, '%H:%i'), ''), ' ', pause_minutes) ORDER BY jour_semaine SEPARATOR ' | ') FROM t_horaire_habituel WHERE employe_id = 'ZZE2E-RT-A'");
    ok('Enregistrer : première version (vaut pour le passé), lundi à vendredi 08:00-17:00, pause 60', enBase === '2000-01-01 0 - 0 | 2000-01-01 1 08:00-17:00 60 | 2000-01-01 2 08:00-17:00 60 | 2000-01-01 3 08:00-17:00 60 | 2000-01-01 4 08:00-17:00 60 | 2000-01-01 5 08:00-17:00 60', enBase);
    const apresSaisie = bilan();
    ok('Bilan de l\'enregistrement : +6 lignes d\'horaire (version et 5 jours), rien d\'autre', Number(apresSaisie.horaires) === Number(avantSaisie.horaires) + 6
      && apresSaisie.employes === avantSaisie.employes && apresSaisie.planning === avantSaisie.planning && apresSaisie.pointages === avantSaisie.pointages
      && apresSaisie.absences === avantSaisie.absences, JSON.stringify([avantSaisie, apresSaisie]));
    /* relecture : reouvrir la fiche */
    const ligneA2 = await p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletEmployes')[0]; const r = g.getStore().findRecord('matricule', 'ZZE2E-RT-A'); return r ? g.getView().getNode(r).id : null; });
    await p.dblclick('#' + ligneA2); await p.waitForTimeout(1800);
    const relu = await p.evaluate(() => { const f = Ext.ComponentQuery.query('#ficheEmploye')[0];
      return [1, 2, 3, 4, 5, 6, 7].map((i) => { const c = f.down('#horaire' + i); return (c.down('#hDebut').getValue() || '') + '-' + (c.down('#hFin').getValue() || '') + '/' + (c.down('#hPause').getValue() || 0); }).join(' '); });
    ok('Fiche rouverte : l\'horaire enregistré est relu (samedi et dimanche vides)', relu === '08:00-17:00/60 08:00-17:00/60 08:00-17:00/60 08:00-17:00/60 08:00-17:00/60 -/0 -/0', relu);
    /* ergonomie de la fiche a 1280x600 : le bouton Enregistrer reste visible, le cadre se fait defiler */
    await clic('#ficheEmploye #btnFermerEmploye', 600);
    await p.setViewportSize({ width: 1280, height: 600 }); await p.waitForTimeout(800);
    await p.dblclick('#' + await p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletEmployes')[0]; return g.getView().getNode(g.getStore().findRecord('matricule', 'ZZE2E-RT-A')).id; }));
    await p.waitForTimeout(1500);
    const fen = await p.evaluate(() => { const w = Ext.ComponentQuery.query('#fenetreEmploye')[0]; const r = w.getEl().dom.getBoundingClientRect();
      const bt = Ext.ComponentQuery.query('#btnEnregistrerEmploye')[0].getEl().dom.getBoundingClientRect(); return { haut: r.top, bas: r.bottom, btn: bt.bottom, vh: innerHeight }; });
    ok('Ergonomie 1280×600 : fiche dans l\'écran, bouton Enregistrer visible', fen.haut >= 0 && fen.bas <= fen.vh && fen.btn <= fen.vh, JSON.stringify(fen));
    /* le cadre se fait defiler a la molette jusqu'a dimanche */
    const dim = await p.evaluate(() => { const f = Ext.ComponentQuery.query('#ficheEmploye')[0]; const r = f.body.dom.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
    await p.mouse.move(dim.x, dim.y); for (let i = 0; i < 12; i++) { await p.mouse.wheel(0, 200); await p.waitForTimeout(80); }
    const dimVisible = await p.evaluate(() => { const c = Ext.ComponentQuery.query('#ficheEmploye #horaire7')[0].getEl().dom.getBoundingClientRect(); const f = Ext.ComponentQuery.query('#ficheEmploye')[0].body.dom.getBoundingClientRect(); return c.top >= f.top && c.bottom <= f.bottom + 1; });
    ok('Ergonomie 1280×600 : dimanche atteint à la molette dans la fiche', dimVisible);
    await p.setViewportSize({ width: 1366, height: 768 }); await p.waitForTimeout(500);
    await clic('#ficheEmploye #btnFermerEmploye', 800);

    /* ------------------------------------------------ presence du jour (lundi) */
    await onglet('ongletPresence');
    await p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletPresence')[0]; g.down('#jourPresence').setValue(new Date(2026, 10, 2)); Ext.ComponentQuery.query('rhmanager')[0].chargerPresence(); });
    await p.waitForTimeout(2000);
    const lun = await p.evaluate(() => Ext.ComponentQuery.query('rhmanager #ongletPresence')[0].getStore().getRange().filter((r) => /ZZE2E RETARD/.test(r.get('employe'))).map((r) => r.data));
    const la = lun.find((x) => /Awa/.test(x.employe)) || {}, lb = lun.find((x) => /Bakary/.test(x.employe)) || {}, ld = lun.find((x) => /David/.test(x.employe)) || {};
    ok('Présence du lundi, A : prévu « 08:00-17:00 (habituel) », retard 20 min', la.prevu === '08:00-17:00 (habituel)' && la.retard === 20 && la.minutesPrevues === 480, JSON.stringify(la));
    ok('Présence du lundi, B : le planning du jour prime (09:00-18:00, retard 10 et non 70)', lb.prevu === '09:00-18:00' && lb.retard === 10, JSON.stringify(lb));
    ok('Présence du lundi, D (ni planning ni horaire) : aucun prévu, aucun retard', ld.prevu === '' && ld.retard === 0, JSON.stringify(ld));

    /* garde de nuit habituelle : E ne l'a pas faite (l'entree du mardi 08:10 reste au mardi), F l'a faite (sortie 06:00 au lundi) */
    await p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletPresence')[0]; g.down('#jourPresence').setValue(new Date(2026, 10, 3)); Ext.ComponentQuery.query('rhmanager')[0].chargerPresence(); });
    await p.waitForTimeout(2000);
    const mar = await p.evaluate(() => Ext.ComponentQuery.query('rhmanager #ongletPresence')[0].getStore().getRange().filter((r) => /ZZE2E RETARD/.test(r.get('employe'))).map((r) => r.data));
    const me2 = mar.find((x) => /Ernest/.test(x.employe)) || {};
    ok('Garde habituelle non faite (E) : l\'entrée du mardi 08:10 reste au mardi, retard 10 min', me2.entree === '08:10' && me2.sortie === '17:00' && me2.retard === 10, JSON.stringify(me2));
    const mg = mar.find((x) => /Gédéon/.test(x.employe)) || {};
    ok('Simple sortie la veille (G, 18:30) : la garde n\'a pas commencé, l\'entrée du mardi 08:00 reste au mardi', mg.entree === '08:00' && mg.sortie === '17:00', JSON.stringify(mg));
    const lf = lun.find((x) => /Fanta/.test(x.employe)) || {}, le = lun.find((x) => /Ernest/.test(x.employe));
    ok('Garde habituelle faite (F) : 22:00 → 06:00 rattachée au lundi, 8 h, pas de retard', lf.entree === '22:00' && lf.sortie === '06:00' && lf.minutesPresence === 480 && lf.retard === 0, JSON.stringify(lf));
    ok('Lundi de E : aucune ligne (pas de pointage, garde non faite)', !le, JSON.stringify(le));

    /* ------------------------------------------------ tableau et classement */
    await onglet('ongletTableau');
    const charger = async () => {
      await p.evaluate(([du, au]) => { const t = Ext.ComponentQuery.query('rhmanager #ongletTableau')[0]; t.down('#tabDu').setValue(Ext.Date.parse(du, 'Y-m-d')); t.down('#tabAu').setValue(Ext.Date.parse(au, 'Y-m-d')); }, [DU, AU]);
      await clic('rhmanager #btnTableau', 2800);
      return p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletTableau')[0];
        return { lignes: g.getStore().getRange().map((r, i) => Object.assign({ ordre: i }, r.data)).filter((x) => /ZZE2E RETARD/.test(x.employe)), total: g.getStore().getCount() }; });
    };
    let t = await charger();
    let A = t.lignes.find((x) => /Awa/.test(x.employe)) || {}, B = t.lignes.find((x) => /Bakary/.test(x.employe)) || {}, C = t.lignes.find((x) => /Chlo/.test(x.employe)) || {}, D = t.lignes.find((x) => /David/.test(x.employe)) || {};
    ok('Tableau, A : 4 jours contrôlés, 2 retards, 65 min, taux 50 %, retard moyen 33 min', A.joursControles === 4 && A.retards === 2 && A.minutesRetard === 65 && A.tauxRetard === 50 && A.retardMoyen === 33, JSON.stringify(A));
    ok('Tableau, A : 4 jours prévus (samedi sans horaire non prévu), 5 jours présents', A.joursPrevus === 4 && A.joursPresents === 5, JSON.stringify(A));
    ok('Tableau, B : 2 contrôlés, 1 retard de 10 min, taux 50 %', B.joursControles === 2 && B.retards === 1 && B.minutesRetard === 10 && B.tauxRetard === 50 && B.retardMoyen === 10, JSON.stringify(B));
    ok('Tableau, C : 1 contrôlé, aucun retard, taux 0 %', C.joursControles === 1 && C.retards === 0 && C.tauxRetard === 0, JSON.stringify(C));
    ok('Tableau, D : aucun jour contrôlé, pas de taux', D.joursControles === 0 && (D.tauxRetard === null || D.tauxRetard === undefined || D.tauxRetard === ''), JSON.stringify(D));
    ok('Classement : A (50 %, 65 min) avant B (50 %, 10 min) avant C (0 %) avant D (sans taux), rangs croissants',
      A.ordre < B.ordre && B.ordre < C.ordre && C.ordre < D.ordre && A.rang < B.rang && B.rang < C.rang && C.rang < D.rang && D.rang <= t.total, JSON.stringify(t.lignes.map((x) => [x.employe, x.rang, x.ordre])));
    const ecran = await p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletTableau')[0]; const v = g.getView();
      const r = g.getStore().findRecord('employeId', 'ZZE2E-RT-A'); const n = v.getNode(r); return n ? n.textContent : ''; });
    ok('Ligne affichée de A : rang, « 50,0 % » et « 33 min »', /50,0\s%/.test(esp(ecran)) && /33 min/.test(ecran) && esp(ecran).startsWith(String(A.rang)), esp(ecran));
    const ecranD = await p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletTableau')[0]; const n = g.getView().getNode(g.getStore().findRecord('employeId', 'ZZE2E-RT-D')); return n ? n.textContent : ''; });
    ok('Ligne affichée de D : taux « — »', /—/.test(ecranD), esp(ecranD));

    /* rapprochement Excel du tableau (ligne par ligne) */
    const xl = lireXlsx(await telecharger(`../api/v1/rh/tableau/excel?du=${DU}&au=${AU}`, 'tableau.xlsx'));
    const entete = xl.findIndex((l) => l.includes('Taux de retard'));
    const col = (n) => xl[entete].indexOf(n);
    const xlLignes = xl.slice(entete + 1).filter((l) => /ZZE2E RETARD/.test(l[col('Employé')] || ''));
    const comparer = (x, l) => Number(l[col('Rang (retards)')]) === x.rang && Number(l[col('Retards')]) === x.retards && Number(l[col('Minutes de retard')]) === x.minutesRetard
      && Number(l[col('Jours contrôlés')]) === x.joursControles && esp(l[col('Taux de retard')]) === (x.tauxRetard === null || x.tauxRetard === undefined || x.tauxRetard === '' ? '' : String(x.tauxRetard.toFixed ? x.tauxRetard.toFixed(1) : x.tauxRetard).replace('.', ',') + ' %')
      && Number(l[col('Retard moyen (min)')]) === x.retardMoyen;
    ok('Excel du tableau : colonnes rang, jours contrôlés, taux, retard moyen', entete >= 0 && col('Rang (retards)') >= 0 && col('Retard moyen (min)') >= 0, JSON.stringify(xl[entete]));
    const nos = t.lignes.slice().sort((x, y) => x.ordre - y.ordre);
    ok('Excel du tableau = écran, ligne par ligne, dans l\'ordre du classement (7 employés d\'essai)', xlLignes.length === 7 && nos.length === 7 && nos.every((x, i) => (xlLignes[i][col('Employé')] || '') === x.employe && comparer(x, xlLignes[i])),
      JSON.stringify(xlLignes));
    /* PDF du tableau */
    const pdfT = pdfTexte(await telecharger(`../api/v1/rh/tableau/pdf?du=${DU}&au=${AU}`, 'tableau.pdf'));
    const lp = (nom) => esp((pdfT.split('\n').find((l) => l.includes(nom)) || ''));
    ok('PDF du tableau : colonnes Rang et Taux retard, A « 50,0 % » à son rang, D sans taux', /Rang/.test(pdfT) && /Taux/.test(pdfT)
      && lp('Awa').includes('50,0 %') && lp('Awa').split(' ')[1] === String(A.rang) && lp('Bakary').includes('50,0 %') && lp('Chloé').includes('0,0 %') && !lp('David').includes('%'),
      [lp('Awa'), lp('Bakary'), lp('Chloé'), lp('David')].join(' / '));
    const ordrePdf = ['Awa', 'Bakary', 'Chloé', 'David'].map((n) => pdfT.indexOf(n));
    ok('PDF du tableau : même ordre que l\'écran', ordrePdf.every((x, i) => x > 0 && (i === 0 || x > ordrePdf[i - 1])), JSON.stringify(ordrePdf));

    /* ------------------------------------------------ rapport de l'employe */
    const btnRapport = await p.evaluate(() => Ext.ComponentQuery.query('rhmanager #btnRapportEmploye')[0].isDisabled());
    ok('Bouton « Rapport de l\'employé » grisé sans ligne choisie', btnRapport === true);
    const noeudA = await p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletTableau')[0]; return g.getView().getNode(g.getStore().findRecord('employeId', 'ZZE2E-RT-A')).id; });
    await p.click('#' + noeudA); await p.waitForTimeout(500);
    await clic('rhmanager #btnRapportEmploye', 2500);
    const rap = await p.evaluate(() => { const w = Ext.ComponentQuery.query('#fenetreRapport')[0];
      return { visible: w.isVisible(), titre: w.title, synthese: w.down('#rapportSynthese').getEl().dom.textContent,
        jours: w.down('#rapportJours').getStore().getRange().map((r) => r.data), texte: w.down('#rapportJours').getView().getEl().dom.textContent }; });
    ok('Rapport de A : titre avec le nom et la période', rap.visible && /Rapport de ZZE2E RETARD Awa/.test(rap.titre) && /02\/11\/2026 au 08\/11\/2026/.test(rap.titre), rap.titre);
    ok('Synthèse = ligne du tableau (5 présents sur 4 prévus, 2 retards, 1 h 05, 50,0 %, 33 min, rang)', new RegExp('5 jour\\(s\\) présent\\(s\\) sur 4 prévu\\(s\\) · 2 retard\\(s\\), 1 h 05 · taux de retard 50,0 % \\(33 min en moyenne\\) · rang ' + A.rang + ' sur ' + t.total).test(esp(rap.synthese)), esp(rap.synthese));
    const jr = (j) => rap.jours.find((x) => x.jour === j) || {};
    ok('Détail : lundi 20 min, mardi 0, mercredi 0 (3 min sous la tolérance), jeudi 45 min', jr('2026-11-02').retard === 20 && jr('2026-11-03').retard === 0 && jr('2026-11-04').retard === 0 && jr('2026-11-05').retard === 45, JSON.stringify(rap.jours.map((x) => x.jour + ':' + x.retard)));
    ok('Détail : samedi pointé sans horaire (rien de prévu), vendredi sans pointage absent du rapport', jr('2026-11-07').prevu === '' && jr('2026-11-07').minutesPresence === 180 && !rap.jours.some((x) => x.jour === '2026-11-06'), JSON.stringify(jr('2026-11-07')));
    ok('Détail : somme des retards du rapport = minutes du tableau, nombre de jours en retard = retards', rap.jours.reduce((s, x) => s + x.retard, 0) === A.minutesRetard && rap.jours.filter((x) => x.retard > 0).length === A.retards);
    ok('Détail affiché : « Lun 02/11/2026 », « 08:00-17:00 (habituel) », « 20 min »', /Lun 02\/11\/2026/.test(rap.texte) && /08:00-17:00 \(habituel\)/.test(rap.texte) && /20 min/.test(rap.texte), esp(rap.texte).slice(0, 300));
    /* Excel du rapport : clic sur le bouton (telechargement) */
    const [dl] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click('#' + await idDe('#fenetreRapport #btnRapportExcel'))]);
    const fx = path.join(TMP, 'rapport.xlsx'); await dl.saveAs(fx);
    const xd = lireXlsx(fx); const ed = xd.findIndex((l) => l.includes('Retard (min)'));
    const xdl = xd.slice(ed + 1).filter((l) => l[xd[ed].indexOf('Jour')]);
    ok('Excel du rapport (bouton) : les jours de A seulement, retards = écran', ed >= 0 && xdl.length === rap.jours.length && xdl.every((l) => /Awa/.test(l[xd[ed].indexOf('Employé')]))
      && xdl.every((l) => { const j = rap.jours.find((x) => x.jour.split('-').reverse().join('/') === l[xd[ed].indexOf('Jour')]); return j && Number(l[xd[ed].indexOf('Retard (min)')]) === j.retard; }), JSON.stringify(xdl.map((l) => [l[0], l[xd[ed].indexOf('Retard (min)')]])));
    /* PDF du rapport : clic sur Imprimer (nouvel onglet) */
    const [pop] = await Promise.all([ctx.waitForEvent('page', { timeout: 30000 }), p.click('#' + await idDe('#fenetreRapport #btnRapportPdf'))]);
    const urlPdf = pop.url(); await pop.close();
    ok('Imprimer le rapport : ouvre le PDF de A sur la période', /rh\/rapport\/pdf\?du=2026-11-02&au=2026-11-08&employeId=ZZE2E-RT-A/.test(urlPdf), urlPdf);
    const pr = await p.evaluate(async () => { const r = await fetch('../api/v1/rh/rapport/pdf?du=2026-11-02&au=2026-11-08&employeId=ZZE2E-RT-A'); return r.headers.get('content-type') + '|' + r.headers.get('content-disposition'); });
    ok('PDF du rapport : ouvert dans l\'onglet (inline)', /application\/pdf\|inline/.test(pr), pr);
    const pdfR = esp(pdfTexte(await telecharger('../api/v1/rh/rapport/pdf?du=2026-11-02&au=2026-11-08&employeId=ZZE2E-RT-A', 'rapport.pdf')));
    ok('PDF du rapport = synthèse de l\'écran', pdfR.includes('ZZE2E RETARD Awa') && pdfR.includes(esp(rap.synthese).split('Absences')[0].trim()), pdfR.slice(0, 500));
    ok('PDF du rapport : lundi 20 min, jeudi 45 min, horaire habituel', /Lun 02\/11\/2026 08:00-17:00 \(habituel\).*20 min/.test(pdfR) && /Jeu 05\/11\/2026 .*45 min/.test(pdfR), pdfR.slice(0, 800));
    await clic('#fenetreRapport #btnFermerRapport', 600);
    /* double-clic sur la ligne de B */
    const noeudB = await p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletTableau')[0]; return g.getView().getNode(g.getStore().findRecord('employeId', 'ZZE2E-RT-B')).id; });
    await p.dblclick('#' + noeudB); await p.waitForTimeout(2500);
    const rapB = await p.evaluate(() => { const w = Ext.ComponentQuery.query('#fenetreRapport')[0]; return { titre: w.title, jours: w.down('#rapportJours').getStore().getRange().map((r) => r.get('jour') + ':' + r.get('prevu') + ':' + r.get('retard')) }; });
    ok('Double-clic sur B : rapport de B (lundi planning 09:00-18:00 retard 10, mardi habituel)', /Bakary/.test(rapB.titre) && rapB.jours.join(' ') === '2026-11-02:09:00-18:00:10 2026-11-03:08:00-17:00 (habituel):0', JSON.stringify(rapB));
    await clic('#fenetreRapport #btnFermerRapport', 600);

    /* dates changees sans « Rechercher » : le rapport garde la periode du tableau charge (titre, detail, exports) */
    await p.evaluate(() => { const t = Ext.ComponentQuery.query('rhmanager #ongletTableau')[0]; t.down('#tabDu').setValue(new Date(2026, 10, 9)); t.down('#tabAu').setValue(new Date(2026, 10, 15)); });
    await p.click('#' + noeudA); await p.waitForTimeout(400);
    await clic('rhmanager #btnRapportEmploye', 2500);
    const perime = await p.evaluate(() => { const w = Ext.ComponentQuery.query('#fenetreRapport')[0]; return { titre: w.title, n: w.down('#rapportJours').getStore().getCount(), q: w.rapport }; });
    ok('Dates changées sans recharger : rapport sur la période chargée (titre, détail et exports)', /02\/11\/2026 au 08\/11\/2026/.test(perime.titre) && perime.n === rap.jours.length && /du=2026-11-02&au=2026-11-08/.test(perime.q), JSON.stringify(perime));
    await clic('#fenetreRapport #btnFermerRapport', 600);
    /* reponse tardive : rapport de A retarde, ferme, puis rapport de B : la fenetre garde B */
    await p.route('**/api/v1/rh/presences?*employeId=ZZE2E-RT-A*', async (route) => { await new Promise((r) => setTimeout(r, 3500)); await route.continue(); });
    await p.click('#' + noeudA); await p.waitForTimeout(300);
    await p.evaluate(() => { const m = Ext.ComponentQuery.query('rhmanager')[0]; m.ouvrirRapport(Ext.ComponentQuery.query('rhmanager #ongletTableau')[0].getSelectionModel().getSelection()[0]); });
    await p.waitForTimeout(300);
    await p.evaluate(() => { Ext.ComponentQuery.query('rhmanager')[0].setLoading(false); Ext.ComponentQuery.query('#fenetreRapport')[0].hide(); });
    await p.dblclick('#' + noeudB); await p.waitForTimeout(5000);
    const course = await p.evaluate(() => { const w = Ext.ComponentQuery.query('#fenetreRapport')[0]; return { titre: w.title, jours: w.down('#rapportJours').getStore().getRange().map((r) => r.get('employe') || r.get('jour') + ':' + r.get('retard')) }; });
    ok('Réponse tardive du rapport de A ignorée : la fenêtre montre B', /Bakary/.test(course.titre) && course.jours.length === 2 && course.jours.join(' ') === '2026-11-02:10 2026-11-03:0', JSON.stringify(course));
    await p.unroute('**/api/v1/rh/presences?*employeId=ZZE2E-RT-A*');
    await clic('#fenetreRapport #btnFermerRapport', 600);
    await charger();

    /* modification de l'horaire : vaut a partir d'aujourd'hui, la semaine passee garde l'ancien (version ecrite il y a 30 jours) */
    exec("UPDATE t_horaire_habituel SET updated_at = NOW() - INTERVAL 30 DAY WHERE employe_id = 'ZZE2E-RT-A'");
    await onglet('ongletEmployes');
    const ligneA3 = await p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletEmployes')[0]; const r = g.getStore().findRecord('matricule', 'ZZE2E-RT-A'); return r ? g.getView().getNode(r).id : null; });
    await p.dblclick('#' + ligneA3); await p.waitForTimeout(1800);
    await saisir('#ficheEmploye #horaire1 #hDebut', '09:00');
    await saisir('#ficheEmploye #horaire1 #hFin', '18:00');
    await clic('#ficheEmploye #btnEnregistrerEmploye', 2000);
    const auj = q('SELECT CURDATE()');
    const versions = q("SELECT GROUP_CONCAT(DISTINCT depuis ORDER BY depuis) FROM t_horaire_habituel WHERE employe_id = 'ZZE2E-RT-A'");
    ok('Horaire modifié : nouvelle version datée d\'aujourd\'hui, l\'ancienne gardée', versions === '2000-01-01,' + auj
      && q("SELECT CONCAT(TIME_FORMAT(debut, '%H:%i'), '-', TIME_FORMAT(fin, '%H:%i')) FROM t_horaire_habituel WHERE employe_id = 'ZZE2E-RT-A' AND depuis = CURDATE() AND jour_semaine = 1") === '09:00-18:00', versions);
    await p.dblclick('#' + ligneA3); await p.waitForTimeout(1800);
    const vig = await p.evaluate(() => { const f = Ext.ComponentQuery.query('#ficheEmploye')[0]; return { lundi: f.down('#horaire1 #hDebut').getValue(), depuis: f.down('#horaireDepuis').getEl().dom.textContent }; });
    ok('Fiche rouverte : nouvel horaire du lundi, « en vigueur depuis » aujourd\'hui', vig.lundi === '09:00' && vig.depuis.includes(auj.split('-').reverse().join('/')), JSON.stringify(vig));
    await clic('#ficheEmploye #btnFermerEmploye', 600);
    await onglet('ongletTableau');
    t = await charger();
    A = t.lignes.find((x) => /Awa/.test(x.employe)) || {};
    ok('Semaine passée inchangée après la modification (A : lundi 20 min, 2 retards, 65 min)', A.retards === 2 && A.minutesRetard === 65 && A.tauxRetard === 50, JSON.stringify(A));

    /* ------------------------------------------------ tolerance a 0 et a 1 (A mercredi 08:03) */
    for (const v of [0, 1]) {
      tolerance(v);
      t = await charger();
      A = t.lignes.find((x) => /Awa/.test(x.employe)) || {};
      ok(`Tolérance ${v} : A a 3 retards (68 min), taux 75 %, retard moyen 23 min`, A.retards === 3 && A.minutesRetard === 68 && A.tauxRetard === 75 && A.retardMoyen === 23, JSON.stringify(A));
    }
    tolerance(5);
    t = await charger();

    /* ------------------------------------------------ ergonomie du tableau */
    for (const [w, h] of [[1280, 600], [1366, 768], [1920, 1080]]) {
      await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(900);
      const e = await p.evaluate(() => { const g = Ext.ComponentQuery.query('rhmanager #ongletTableau')[0];
        /* texte du titre plus large que la place dans l'en-tete = titre coupe */
        const coupe = (x) => { const t = x.querySelector('.x-column-header-text'); return t && t.scrollWidth > x.clientWidth; };
        const tronques = [...g.getEl().dom.querySelectorAll('.x-column-header-inner')].filter((x) => /^(Rang|Taux de retard|Retard moyen|Employé)$/.test(x.textContent.trim()) && coupe(x)).map((x) => x.textContent);
        const emp = g.down('gridcolumn[dataIndex=employe]').getWidth();
        const nom = (() => { const n = g.getView().getNode(g.getStore().findRecord('employeId', 'ZZE2E-RT-A')); const c = n && n.querySelector('td'); return c ? { w: c.clientWidth } : null; })();
        const b = Ext.ComponentQuery.query('rhmanager #btnRapportEmploye')[0]; const r = b.getEl().dom.getBoundingClientRect();
        return { tronques, emp, btn: b.isVisible() && r.right <= innerWidth && r.width > 0 }; });
      ok(`Ergonomie ${w}×${h} : titres lisibles (dont Employé, au moins 190 px), bouton du rapport visible`, e.tronques.length === 0 && e.emp >= 190 && e.btn, JSON.stringify(e));
    }
    ok('Aucune erreur JavaScript', err.length === 0, err.join(' | '));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack);
  } finally {
    try { tolerance(tolAvant === '' ? 5 : tolAvant); if (tolAvant === '') { exec(`DELETE FROM t_parameters WHERE str_KEY = '${PARAM}'`); } } catch (e) { console.log('restauration tolérance : ' + e.message); }
    nettoyer();
    const apres = bilan();
    ok('Bilan final : base revenue à l\'état de départ (horaires, employés, planning, pointages, absences)', JSON.stringify(apres) === JSON.stringify(avantTout), JSON.stringify([avantTout, apres]));
    ok('Tolérance restaurée', q(`SELECT str_VALUE FROM t_parameters WHERE str_KEY = '${PARAM}'`) === tolAvant);
    if (b) { await b.close(); }
    fs.rmSync(TMP, { recursive: true, force: true });
  }
  const ko = res.filter((r) => !r.c).length;
  console.log(`\n${res.length - ko}/${res.length} PASS`);
  process.exit(ko ? 1 : 0);
})();
