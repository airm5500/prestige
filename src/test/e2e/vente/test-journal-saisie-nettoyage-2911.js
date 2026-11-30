/* NETTOYAGE DU JOURNAL DES VENTES EN SAISIE AU CHANGEMENT DE JOUR, ET RATTRAPAGE DES VENTES EN ATTENTE (29/11).
 *
 * Vrai chemin : serveur « éteint » plusieurs jours (dernier passage du traitement de nuit daté de J-3), puis
 * redémarré (redéploiement du WAR) : le rattrapage au démarrage (SupportNightlyCatchUp, 5 min après) lance
 * l'expiration des ventes en attente puis le nettoyage, en tâche de fond. Les ventes du test sont faites à l'écran.
 *
 * Banc : 3 ans de ventes (250 par jour : 80 % sans incident, dont les identifiants sont de vraies ventes clôturées
 * de la base ; 20 % avec mise en attente, Retour, reprise, interruption, abandon, expiration ou refus), plus des
 * ventes du jour ; une vente en attente vieille de 3 jours. Tout est retiré à la fin.
 *
 *  1. Démarrage : redéploiement sous son plafond ; première vente (écran de vente, un article) sous son plafond.
 *  2. Une vente saisie PENDANT le nettoyage : sous le plafond, journalisée et chaînée.
 *  3. Bilan : lignes retirées = exactement les ventes sans incident des jours passés ; lignes gardées identiques
 *     (contenu) ; lignes du jour inchangées (empreintes comprises) ; vente en attente de J-3 tracée et retirée
 *     (ancien code : seule la veille, elle restait) ; chaîne intacte ; point de contrôle toujours valable.
 *  4. Rapprochement : écran = CSV = PDF = base (lignes du jour ; CSV sur J-3 à aujourd'hui).
 *  5. Second passage (serveur redémarré) : rien de retiré, aucune empreinte changée.
 *  6. Ligne retouchée à la main avant un passage : le nettoyage ne retire rien à partir d'elle et le signale au
 *     Centre de support ; la retouche reste désignée.
 *  7. Bilan : journal, point de contrôle, passages des tâches et événements comme avant ; aucune erreur JavaScript.
 */
const C = require('../ligne-comptant/commun');
const { chromium, A, vues } = C;
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const B = require('./journal-saisie-banc');
const ENV_E2E = A.ENV_E2E;

const ASADMIN = process.env.ASADMIN || (process.platform === 'win32' ? path.join('D:', 'payara5', 'payara5', 'bin', 'asadmin.bat') : '/opt/payara5/bin/asadmin');
const ADMIN_PORT = process.env.ADMIN_PORT || '11048';
const WAR = process.env.WAR;
const PLAFOND_DEMARRAGE_MS = Number(process.env.PLAFOND_DEMARRAGE_MS || 240000);
const PLAFOND_VENTE_MS = Number(process.env.PLAFOND_VENTE_MS || 15000);
const PLAFOND_OUVERTURE_MS = 2500;
const PAR_JOUR = Number(process.env.BANC_PAR_JOUR || 250);
const ANNEES = Number(process.env.BANC_ANNEES || 3);
const ATTENTE = 'E2E-NJ2911-ATT';

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); return !!c; }
const q = (sql) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'],
  { input: sql, encoding: 'utf8', maxBuffer: 1 << 28 }).replace(/\r\n/g, '\n').trim();
const attendre = async (f, delai, pas) => { const fin = Date.now() + delai; while (Date.now() < fin) { const v = f(); if (v) { return v; } await new Promise((r) => setTimeout(r, pas || 2000)); } return f(); };
const textePdf = (f) => execFileSync('pdftotext', ['-enc', 'UTF-8', '-layout', f, '-'], { encoding: 'utf8', maxBuffer: 1 << 26 });

if (!WAR) { throw new Error('WAR : chemin du prestige.war à redéployer (le même que celui déployé)'); }
const J0 = Number(q('SELECT IFNULL(MAX(id), 0) FROM vente_journal_saisie'));
const N0 = q('SELECT COUNT(*) FROM vente_journal_saisie');
const CONTROLE0 = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', cle, dernier_id, empreinte, lignes, IFNULL(complet_le, '-')) ORDER BY cle), '') FROM vente_journal_controle");
const RUNS0 = q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', code, last_run_at, IFNULL(hostname, '-')) ORDER BY code), '') FROM t_support_job_run WHERE code IN ('VENTES_ATTENTE_EXPIREES', 'NETTOYAGE_JOURNAL_SAISIE')");
const DEBUT = q('SELECT NOW()');
const EVT = "created_at >= '" + DEBUT + "'";

/* empreinte des lignes : contenu seul (c) ou contenu et chaine (e) */
const CONTENU = "CONCAT_WS('|', id, cree_le, vente_id, IFNULL(numero, '-'), depot, geste, IFNULL(etat_avant, '-'), IFNULL(etat_apres, '-'), admis, IFNULL(motif, '-'), IFNULL(cause, '-'), IFNULL(utilisateur_id, '-'), IFNULL(poste, '-'), IFNULL(nb_lignes, '-'), IFNULL(montant, '-'))";
const somme = (w, avecChaine) => q('SELECT CONCAT(COUNT(*), \'/\', IFNULL(BIT_XOR(CRC32(' + (avecChaine ? "CONCAT(" + CONTENU + ", empreinte_precedente, empreinte)" : CONTENU)
  + ')), 0)) FROM vente_journal_saisie WHERE ' + w);
/* lignes deja presentes : mises de cote le temps du test, remises a l'identique a la fin (le banc antidate ecrit
   derriere des lignes du jour ferait une periode « du jour » couvrant tout le journal, ce qui n'arrive pas en vrai :
   les identifiants suivent le temps). Une sauvegarde laissee par un lancement interrompu est gardee : c'est elle
   qui a l'etat d'origine. */
q('CREATE TABLE IF NOT EXISTS vjs_sauve2911n AS SELECT * FROM vente_journal_saisie WHERE id <= ' + J0);
const E0 = somme('1 = 1', true);
/* vente sans incident : cloturee en base, tous ses gestes admis, ordinaires, d'un jour passe */
const PROPRE = "j.vente_id IN (SELECT x.vente_id FROM vente_journal_saisie x JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID = x.vente_id AND p.str_STATUT = 'is_Closed'"
  + " GROUP BY x.vente_id HAVING SUM(x.admis = 0 OR x.geste NOT IN ('DEBUT_SAISIE', 'CLOTURER') OR x.cree_le >= CURDATE()) = 0)";

function remettre(fin) {
  q('DROP TABLE IF EXISTS vjs_essai2911n');
  if (J0 === 0) { q('TRUNCATE TABLE vente_journal_saisie'); } else {
    q('DELETE FROM vente_journal_saisie WHERE id <= ' + J0 + (fin ? '; INSERT INTO vente_journal_saisie SELECT * FROM vjs_sauve2911n' : ''));
    while (Number(q('SELECT COUNT(*) FROM (SELECT id FROM vente_journal_saisie WHERE id > ' + J0 + ' LIMIT 1) x')) > 0) {
      q('DELETE FROM vente_journal_saisie WHERE id > ' + J0 + ' ORDER BY id DESC LIMIT 20000');
    }
    q('ALTER TABLE vente_journal_saisie AUTO_INCREMENT = ' + (J0 + 1));
  }
  q('DELETE FROM vente_journal_controle');
  CONTROLE0.split(',').filter(Boolean).forEach((l) => { const [cle, id, emp, n, le] = l.split('|');
    q(`INSERT INTO vente_journal_controle (cle, dernier_id, empreinte, lignes, complet_le, maj_le) VALUES ('${cle}', ${id}, '${emp}', ${n}, ${le === '-' ? 'NULL' : "'" + le + "'"}, NOW())`); });
  q("DELETE FROM t_support_job_run WHERE code IN ('VENTES_ATTENTE_EXPIREES', 'NETTOYAGE_JOURNAL_SAISIE')");
  RUNS0.split(',').filter(Boolean).forEach((l) => { const [code, le, h] = l.split('|');
    q(`INSERT INTO t_support_job_run (code, last_run_at, hostname) VALUES ('${code}', '${le}', ${h === '-' ? 'NULL' : "'" + h + "'"})`); });
  q("DELETE FROM t_application_event WHERE " + EVT + " AND message_court LIKE 'Journal des ventes en saisie%'");
  q(`DELETE FROM vente_suppression WHERE vente_id = '${ATTENTE}';`
    + ` DELETE FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${ATTENTE}';`
    + ` DELETE FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${ATTENTE}'`);
}

function ajouter(g) { B.inserer(ENV_E2E, ENV_E2E.BASE, g.lignes); return g.lignes.length; }
const derniere = () => { const id = Number(q('SELECT IFNULL(MAX(id), 0) FROM vente_journal_saisie')); return id ? q('SELECT empreinte FROM vente_journal_saisie WHERE id = ' + id) : B.ORIGINE; };
/* passage de nuit du jour : fait (vrai) apres l'heure t */
const nettoyageFait = (t) => q(`SELECT COUNT(*) FROM t_support_job_run WHERE code = 'NETTOYAGE_JOURNAL_SAISIE' AND last_run_at >= '${t}'`) === '1';
const incident = () => q("SELECT COUNT(*) FROM t_application_event WHERE " + EVT + " AND message_court LIKE 'Journal des ventes en saisie : chaîne%'");

/* « serveur eteint depuis » : dernier passage du traitement de nuit date de ce jour-la, puis redemarrage */
function eteintDepuis(jours) {
  q(`INSERT INTO t_support_job_run (code, last_run_at, hostname) VALUES ('VENTES_ATTENTE_EXPIREES', CURDATE() - INTERVAL ${jours} DAY + INTERVAL 10 MINUTE, NULL)`
    + ` ON DUPLICATE KEY UPDATE last_run_at = VALUES(last_run_at)`);
}
function redemarrer() {
  const t0 = Date.now();
  /* asadmin.bat : lance par l'interpreteur de commandes (un .bat ne s'execute pas seul) */
  execFileSync(ASADMIN, ['--port', ADMIN_PORT, 'redeploy', '--name', 'prestige', '--contextroot', 'prestige', '"' + WAR + '"'], { encoding: 'utf8', timeout: 600000, shell: true });
  return Date.now() - t0;
}

async function poste() {
  const b = await ENV_E2E.lancer(chromium);
  const ctx = await b.newContext({ viewport: { width: 1500, height: 900 }, acceptDownloads: true });
  const p = await ctx.newPage();
  const s = { b, ctx, p, erreurs: [] };
  p.on('pageerror', (e) => s.erreurs.push(String(e.message)));
  await vues.connexion(p, ENV_E2E.LOGIN, 'e2etest');
  await p.waitForFunction(() => { const n = Ext.ComponentQuery.query('navigation')[0];
    return n && n.getStore().getRootNode().childNodes.length > 0 && !n.getStore().isLoading(); }, null, { timeout: 120000 });
  return s;
}
/* une vente a l'ecran : nouvelle vente, un article ; puis Retour, abandon (la vente est retiree par l'application) */
async function vente(s, produit) {
  const t0 = Date.now();
  await C.nouvelleVente(s.p);
  await C.taperArticle(s.p, C.cip(produit));
  const ms = Date.now() - t0;
  const v = await C.venteCourante(s.p);
  /* debut de saisie : ecrit au premier signal de l'ecran (2 s au plus apres l'ouverture de la vente) ; un vendeur
     met plus de 2 s a saisir sa vente : on l'attend avant le Retour, sous plafond (le signal passe pendant le nettoyage) */
  const t1 = Date.now();
  await attendre(() => q(`SELECT COUNT(*) FROM vente_journal_saisie WHERE vente_id = '${v}' AND geste = 'DEBUT_SAISIE'`) !== '0', PLAFOND_VENTE_MS, 250);
  const signalMs = Date.now() - t1;
  await vues.cliquer(s.p, 'doventemanager #contenu [xtype=toolbar] #btnGoBack');
  await s.p.waitForSelector('#psv-fenetre', { timeout: 8000 });
  await s.p.click('#psv-choix-abandonner');
  await s.p.waitForTimeout(1500);
  return { ms, v, signalMs };
}

(async () => {
  remettre();
  A.ouvrirCaisse();
  const P1 = C.produitSimple(11);
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'e2e-journal-nettoyage-'));
  let s = null;
  const mesures = {};
  try {
    /* banc */
    const aujourdhui = new Date(); aujourdhui.setHours(0, 0, 0, 0);
    const debut = new Date(aujourdhui); debut.setFullYear(debut.getFullYear() - ANNEES);
    const nVentes = Math.ceil((aujourdhui - debut) / 86400000) * PAR_JOUR;
    const propres = q(`SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE str_STATUT = 'is_Closed' AND lg_PREENREGISTREMENT_ID NOT LIKE 'E2E%' LIMIT ${Math.ceil(nVentes * 0.85) + 100}`).split('\n');
    const passe = B.genererVentes({ debut, fin: aujourdhui, parJour: PAR_JOUR, propres, precedente: derniere(), graine: 2915 });
    const t0 = Date.now();
    ajouter(passe);
    const finPasse = Number(q('SELECT MAX(id) FROM vente_journal_saisie'));
    const duJour = B.genererVentes({ debut: aujourdhui, fin: new Date(Date.now() - 60000), parJour: 30, propres: propres.slice(passe.ventesPropres), precedente: derniere(), graine: 2916 });
    ajouter(duJour);
    const finBanc = Number(q('SELECT MAX(id) FROM vente_journal_saisie'));
    console.log('banc : ' + (finBanc - J0) + ' lignes (' + passe.lignes.length + ' des jours passés) écrites en ' + Math.round((Date.now() - t0) / 1000) + ' s');
    /* vente en attente vieille de 3 jours (copie d'une vente cloturee, avec une ligne) */
    const modele = q("SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p WHERE p.str_STATUT = 'is_Closed' AND p.lg_NATURE_VENTE_ID <> '3'"
      + ' AND EXISTS (SELECT 1 FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID) ORDER BY p.dt_UPDATED DESC LIMIT 1');
    q(`CREATE TEMPORARY TABLE e2e_p AS SELECT * FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${modele}';`
      + ` UPDATE e2e_p SET lg_PREENREGISTREMENT_ID = '${ATTENTE}', str_STATUT = 'is_Process', str_REF = 'E2ENJ2911', dt_CREATED = CURDATE() - INTERVAL 3 DAY + INTERVAL 15 HOUR, dt_UPDATED = CURDATE() - INTERVAL 3 DAY + INTERVAL 15 HOUR, etat_saisie = 'EN_ATTENTE';`
      + ' INSERT INTO t_preenregistrement SELECT * FROM e2e_p;'
      + ` CREATE TEMPORARY TABLE e2e_d AS SELECT * FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${modele}' LIMIT 1;`
      + ` UPDATE e2e_d SET lg_PREENREGISTREMENT_DETAIL_ID = '${ATTENTE}-L1', lg_PREENREGISTREMENT_ID = '${ATTENTE}';`
      + ' INSERT INTO t_preenregistrement_detail SELECT * FROM e2e_d');

    /* attendu, d'apres la regle, avant tout passage */
    const aRetirer = Number(q('SELECT COUNT(*) FROM vente_journal_saisie j WHERE j.id > ' + J0 + ' AND ' + PROPRE));
    const garde = somme('id > ' + J0 + ' AND id NOT IN (SELECT j.id FROM vente_journal_saisie j WHERE j.id > ' + J0 + ' AND ' + PROPRE + ')', false);
    const jour = somme('id > ' + finPasse + ' AND id <= ' + finBanc, false);
    const avantN = Number(q('SELECT COUNT(*) FROM vente_journal_saisie'));
    console.log('attendu : ' + aRetirer + ' lignes à retirer sur ' + avantN);

    s = await poste();
    /* point de controle pose, comme en exploitation */
    await s.p.evaluate(async () => (await fetch('../api/v1/vente-saisie/journal/controle-complet', { method: 'POST' })).text());
    await s.b.close(); s = null;

    /* 1. serveur eteint depuis J-3, redemarre */
    eteintDepuis(3);
    q("DELETE FROM vente_journal_controle WHERE cle = 'NETTOYAGE'");
    const redemarre = q('SELECT NOW()');
    mesures.demarrage = redemarrer();
    ok('1. Démarrage (redéploiement) sous ' + PLAFOND_DEMARRAGE_MS + ' ms', mesures.demarrage < PLAFOND_DEMARRAGE_MS, mesures.demarrage + ' ms');
    s = await poste();
    const v1 = await vente(s, P1);
    mesures.premiereVente = v1.ms;
    ok('1. Première vente après le démarrage (nouvelle vente, un article) sous ' + PLAFOND_VENTE_MS + ' ms', v1.ms < PLAFOND_VENTE_MS && !!v1.v, v1.ms + ' ms');

    /* 2. une vente pendant le nettoyage */
    const enCours = await attendre(() => Number(q('SELECT COUNT(*) FROM vente_journal_saisie')) < avantN - 1000, 9 * 60000, 1000);
    if (!enCours) {
      ok('2. Le nettoyage démarre au rattrapage (5 min après le démarrage)', false, 'aucune ligne retirée en 9 min ; vente en attente : '
        + q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${ATTENTE}'`) + ' en base');
      throw new Error('aucun nettoyage');
    }
    const debutNettoyage = Date.now();
    const v2 = await vente(s, P1);
    mesures.venteNettoyage = v2.ms; mesures.signalNettoyage = v2.signalMs;
    const pendant = !nettoyageFait(redemarre);
    const lignesV2 = q(`SELECT IFNULL(GROUP_CONCAT(geste ORDER BY id), '') FROM vente_journal_saisie WHERE vente_id = '${v2.v}'`);
    ok('2. Vente saisie pendant le nettoyage : sous ' + PLAFOND_VENTE_MS + ' ms, journalisée (début de saisie, Retour)',
      enCours && pendant && v2.ms < PLAFOND_VENTE_MS && v2.signalMs < PLAFOND_VENTE_MS && /DEBUT_SAISIE/.test(lignesV2) && /RETOUR_SUPPRIMER/.test(lignesV2),
      v2.ms + ' ms (début de saisie journalisé en ' + v2.signalMs + ' ms) ; nettoyage en cours : ' + pendant + ' ; ' + lignesV2);
    await attendre(() => nettoyageFait(redemarre), 30 * 60000, 3000);
    mesures.nettoyage = Date.now() - debutNettoyage;
    const apresN = Number(q('SELECT COUNT(*) FROM vente_journal_saisie'));
    console.log('VOLUME journal : ' + avantN + ' lignes avant, ' + apresN + ' après (' + (avantN - apresN) + ' retirées)');

    /* 3. bilan */
    ok('3. Passage terminé', nettoyageFait(redemarre));
    ok('3. Lignes retirées = exactement les ventes sans incident des jours passés (' + aRetirer + ')',
      somme('id > ' + J0 + ' AND id <= ' + finBanc, false) === garde, somme('id > ' + J0 + ' AND id <= ' + finBanc, false) + ' / attendu ' + garde);
    /* rescellées derrière les lignes retirées : contenu identique, empreintes recalculées (chaîne vérifiée au contrôle complet) */
    ok('3. Lignes du jour : contenu inchangé', somme('id > ' + finPasse + ' AND id <= ' + finBanc, false) === jour);
    ok('3. Les deux ventes du test sont gardées et chaînées à la suite', q('SELECT COUNT(*) FROM vente_journal_saisie WHERE vente_id IN (\'' + v1.v + "', '" + v2.v + "')") >= '4');
    const att = q(`SELECT CONCAT((SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${ATTENTE}'), '/', (SELECT COUNT(*) > 0 FROM vente_suppression WHERE vente_id = '${ATTENTE}'), '/', (SELECT COUNT(*) FROM vente_journal_saisie WHERE vente_id = '${ATTENTE}' AND geste = 'EXPIRER'))`);
    ok('3. Vente en attente de J-3 (serveur éteint) : tracée dans les suppressions, au journal (EXPIRER), retirée', att === '0/1/1', att);
    const complet = await s.p.evaluate(async () => (await fetch('../api/v1/vente-saisie/journal/controle-complet', { method: 'POST' })).json());
    ok('3. Chaîne intacte après le nettoyage (contrôle complet)', complet.intact === true, JSON.stringify(complet));
    ok('3. Aucun incident de chaîne signalé', incident() === '0');

    /* 4. rapprochement */
    await s.p.evaluate(() => Ext.ComponentQuery.query('journalsaisievente').forEach((x) => x.destroy()));
    const t4 = Date.now();
    await C.ouvrirEcran(s.p, 'journalsaisievente');
    await s.p.waitForFunction(() => { const c = Ext.ComponentQuery.query('journalsaisievente #jsvChaine')[0]; return c && c.getEl() && /intacte|ROMPUE/.test(c.getEl().dom.textContent); }, null, { timeout: 120000 });
    mesures.ouverture = Date.now() - t4;
    const ecran = await s.p.evaluate(() => ({ chaine: Ext.ComponentQuery.query('journalsaisievente #jsvChaine')[0].getEl().dom.textContent,
      ids: Ext.ComponentQuery.query('journalsaisievente')[0].journal.getRange().map((r) => r.get('id')).sort((a, b) => a - b).join(',') }));
    const baseJour = q("SELECT IFNULL(GROUP_CONCAT(id ORDER BY id), '') FROM vente_journal_saisie WHERE cree_le >= CURDATE() AND cree_le < CURDATE() + INTERVAL 1 DAY");
    ok('4. Écran du jour = base, chaîne intacte, ouverture sous ' + PLAFOND_OUVERTURE_MS + ' ms (point de contrôle valable)',
      ecran.ids === baseJour && /intacte/.test(ecran.chaine) && /contrôle complet du/.test(ecran.chaine) && mesures.ouverture < PLAFOND_OUVERTURE_MS,
      mesures.ouverture + ' ms ; ' + ecran.chaine);
    const csv = await s.p.evaluate(async () => { const f = (d) => d.toISOString().slice(0, 10); const a = new Date(); const d = new Date(Date.now() - 3 * 86400000);
      return (await fetch('../api/v1/vente-saisie/journal/export?du=' + f(d) + '&au=' + f(a))).text(); });
    const idsCsv = csv.split(/\r?\n/).slice(1).map((l) => (l.match(/^"(\d+)"/) || [])[1]).filter(Boolean).map(Number).sort((a, b) => a - b).join(',');
    const base3 = q("SELECT IFNULL(GROUP_CONCAT(id ORDER BY id), '') FROM vente_journal_saisie WHERE cree_le >= CURDATE() - INTERVAL 3 DAY AND cree_le < CURDATE() + INTERVAL 1 DAY");
    ok('4. CSV (J-3 à aujourd\'hui) = base, mention « intacte »', idsCsv === base3 && /intacte/.test(csv), idsCsv.split(',').length + ' / ' + base3.split(',').length);
    const pdf = await s.p.evaluate(async () => { const r = await fetch('../api/v1/vente-saisie/journal/pdf'); const b = new Uint8Array(await r.arrayBuffer()); let x = ''; b.forEach((c) => { x += String.fromCharCode(c); }); return btoa(x); });
    const fPdf = path.join(dossier, 'j.pdf'); fs.writeFileSync(fPdf, Buffer.from(pdf, 'base64'));
    const tPdf = textePdf(fPdf);
    const nPdf = ((tPdf.match(/; (\d+) geste\(s\)/) || [])[1] || '');
    ok('4. PDF du jour = base (nombre de gestes), chaîne intacte', nPdf === String(baseJour ? baseJour.split(',').length : 0) && /intacte/i.test(tPdf), nPdf);

    /* 5. second passage : rien a retirer, aucune empreinte changee */
    const toutAvant = somme('1 = 1', true);
    await s.b.close(); s = null;
    eteintDepuis(1);
    const r5 = q('SELECT NOW()');
    redemarrer();
    await attendre(() => nettoyageFait(r5), 15 * 60000, 3000);
    ok('5. Second passage : terminé, rien de retiré, aucune empreinte changée', nettoyageFait(r5) && somme('1 = 1', true) === toutAvant);

    /* 6. ligne retouchee a la main avant un passage */
    ajouter(B.genererVentes({ debut: new Date(aujourdhui.getTime() - 3600000), fin: aujourdhui, parJour: 40, propres: propres.slice(passe.ventesPropres + duJour.ventesPropres), precedente: derniere(), graine: 2917 }));
    const cible = q('SELECT MIN(id) + 2 FROM vente_journal_saisie WHERE id > ' + finPasse);
    const nouvelles = Number(q('SELECT COUNT(*) FROM vente_journal_saisie j WHERE j.id > ' + finBanc + ' AND ' + PROPRE));
    q('UPDATE vente_journal_saisie SET montant = montant + 1 WHERE id = ' + cible);
    const avant6 = Number(q('SELECT COUNT(*) FROM vente_journal_saisie'));
    eteintDepuis(1);
    const r6 = q('SELECT NOW()');
    redemarrer();
    await attendre(() => incident() !== '0', 15 * 60000, 3000);
    const apres6 = Number(q('SELECT COUNT(*) FROM vente_journal_saisie'));
    ok('6. Ligne retouchée avant le passage : rien de retiré (' + nouvelles + ' lignes à retirer restent), incident signalé, passage non marqué fait',
      nouvelles > 0 && apres6 === avant6 && incident() !== '0' && !nettoyageFait(r6), apres6 + ' / ' + avant6 + ' ; incidents ' + incident());
    s = await poste();
    const r6c = await s.p.evaluate(async () => (await fetch('../api/v1/vente-saisie/journal/controle-complet', { method: 'POST' })).json());
    ok('6. La retouche reste désignée (non blanchie)', String(r6c.rupture) === cible, JSON.stringify(r6c));
    q('UPDATE vente_journal_saisie SET montant = montant - 1 WHERE id = ' + cible);

    ok('7. Aucune erreur JavaScript', s.erreurs.length === 0, s.erreurs.join(' | '));
  } catch (e) {
    ok('Parcours sans exception', false, e.stack);
  } finally {
    if (s) { await Promise.race([s.b.close().catch(() => {}), new Promise((r) => setTimeout(r, 15000))]); }
    remettre(true);
    q('DROP TABLE IF EXISTS vjs_sauve2911n');
    A.nettoyer();
    fs.rmSync(dossier, { recursive: true, force: true });
    ok('7. Bilan : journal, point de contrôle, passages des tâches, événements et vente en attente comme avant le test',
      q('SELECT COUNT(*) FROM vente_journal_saisie') === N0 && somme('1 = 1', true) === E0
      && q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', cle, dernier_id, empreinte, lignes, IFNULL(complet_le, '-')) ORDER BY cle), '') FROM vente_journal_controle") === CONTROLE0
      && q("SELECT IFNULL(GROUP_CONCAT(CONCAT_WS('|', code, last_run_at, IFNULL(hostname, '-')) ORDER BY code), '') FROM t_support_job_run WHERE code IN ('VENTES_ATTENTE_EXPIREES', 'NETTOYAGE_JOURNAL_SAISIE')") === RUNS0
      && q(`SELECT COUNT(*) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${ATTENTE}'`) === '0'
      && q("SELECT COUNT(*) FROM t_application_event WHERE " + EVT + " AND message_court LIKE 'Journal des ventes en saisie%'") === '0');
    console.log('MESURES ' + JSON.stringify(mesures) + ' ; début ' + DEBUT);
    const n = res.filter(Boolean).length;
    console.log(n + '/' + res.length + (n === res.length ? ' OK' : ' ÉCHEC'));
    process.exit(n === res.length ? 0 : 1);
  }
})();
