/* CAPITALE, 30/11 : LENTEUR A L'AJOUT DE PRODUIT ET A LA VALIDATION DES VENTES (analyse du 01/12).
 * Cause : V7.6.48 pose des declencheurs qui appellent marquer_mois_vente(p_vente VARCHAR(100)). MariaDB donne au
 * parametre le jeu de caracteres de la BASE au moment de la creation. Sur SERVEURHP, la base a ete recreee en utf8mb4
 * (colonnes en utf8mb3) : la lecture de la date de la vente perd la cle, parcourt et verrouille TOUTES les ventes a
 * chaque ligne ecrite (jusqu'a 986 507 verrous, 40 interblocages, 10 clotures en echec).
 *
 * Ce test met la copie de travail dans l'etat de la capitale : base en utf8mb4, puis les migrations qui creent
 * marquer_mois_vente rejouees dans l'ordre (V7.6.48, puis les suivantes du depot). Il controle :
 *  1. precondition : la procedure est bien creee en utf8mb4 (comme a la capitale) ;
 *  2. verrous : une ligne de vente, un mouvement de caisse, un reglement reecrits (vente du mois et vente passee) ne
 *     posent que quelques verrous, pas un par vente ;
 *  3. pas de blocage entre ventes : une ligne ecrite sur une vente ne fait pas attendre le battement (FOR UPDATE)
 *     d'une AUTRE vente ;
 *  4. coherence, graine fixe : pour 1 000 ventes tirees au hasard (mois passes et mois en cours) + 20 identifiants
 *     absents + NULL, le journal des mois recoit exactement les mois attendus (mois passe : un marquage ; mois en
 *     cours, absent, NULL : rien) ;
 *  5. vrai chemin de l'ecran : vente de 2 produits (dont un en quantite 3), cloture : 200, vente close en base,
 *     aucune ligne ajoutee au journal des mois (bilan), delai de chaque ajout et de la cloture releve ;
 *  6. remise en etat : jeu de caracteres de la base, procedure et 24 declencheurs comme avant, journal sans reste.
 * Les ecritures des points 2 a 4 sont faites dans des transactions annulees.
 * Lancement seul : node src/test/e2e/lenteurs-capitale/test-marquer-mois-vente-cle.js
 */
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const C = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const ENV_E2E = require('../outils/poste');
const { ok, q } = C;

const MIGRATIONS = path.join(__dirname, '..', '..', '..', 'main', 'resources', 'db', 'migration');
const version = (f) => f.replace(/^V/, '').split('__')[0].split('.').map(Number);
const avant = (a, b) => { const x = version(a), y = version(b); for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) { return (x[i] || 0) - (y[i] || 0); } } return 0; };
/* V7.6.48 puis toute migration suivante qui recree marquer_mois_vente : la suite exacte jouee par Flyway */
const FICHIERS = fs.readdirSync(MIGRATIONS).filter((f) => /^V[\d.]+__.*\.sql$/.test(f) && avant(f, 'V7.6.48__x.sql') >= 0)
  .filter((f) => /PROCEDURE\s+marquer_mois_vente/i.test(fs.readFileSync(path.join(MIGRATIONS, f), 'utf8'))).sort(avant);

/* un script complet par le client mariadb (DELIMITER compris), sur l'entree standard */
const script = (sqlTexte, timeoutMs) => new Promise((resolve) => {
  const debut = Date.now();
  const pr = spawn('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '-sN', '--raw', ENV_E2E.BASE]);
  let out = '', err = '';
  pr.stdout.on('data', (d) => { out += d; });
  pr.stderr.on('data', (d) => { err += d; });
  const t = setTimeout(() => pr.kill(), timeoutMs || 600000);
  pr.on('close', (code) => { clearTimeout(t); resolve({ code, out: out.replace(/\r/g, '').trim(), err: err.trim(), ms: Date.now() - debut }); });
  pr.stdin.end(sqlTexte);
});
const jouerMigrations = async () => { for (const f of FICHIERS) { const r = await script(fs.readFileSync(path.join(MIGRATIONS, f), 'utf8')); if (r.code !== 0) { throw new Error(f + ' : ' + r.err); } } };
const BASE = q('SELECT DATABASE()');
const collationBase = () => q(`SELECT DEFAULT_COLLATION_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = '${BASE}'`);
const charsetBase = () => q(`SELECT DEFAULT_CHARACTER_SET_NAME FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = '${BASE}'`);
const collationProc = () => q(`SELECT DATABASE_COLLATION FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA = '${BASE}' AND ROUTINE_NAME = 'marquer_mois_vente'`);
const declencheurs = () => Number(q(`SELECT COUNT(*) FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = '${BASE}' AND TRIGGER_NAME LIKE '%\\_mois\\_%'`));
const journalMax = () => Number(q('SELECT IFNULL(MAX(id), 0) FROM t_journal_mois_modifie'));

/* verrous poses par une ecriture dans une transaction annulee */
const verrous = async (ecriture) => {
  /* INNODB_TRX n'est rafraichi que toutes les 0,1 s : pause avant la lecture */
  const r = await script(`START TRANSACTION; ${ecriture}; DO SLEEP(0.3);
    SELECT CONCAT('VERROUS=', IFNULL((SELECT trx_rows_locked FROM information_schema.INNODB_TRX WHERE trx_mysql_thread_id = CONNECTION_ID()), -1)); ROLLBACK;`, 300000);
  const m = /VERROUS=(-?\d+)/.exec(r.out);
  return { verrous: m ? Number(m[1]) : -1, ms: r.ms, err: r.err + (m ? '' : ' sortie : ' + r.out.slice(0, 200)) };
};

(async () => {
  const ETAT = { collation: collationBase(), charset: charsetBase(), declencheurs: declencheurs(), journal: journalMax() };
  console.log('Migrations rejouees : ' + FICHIERS.join(', ') + ' ; base ' + BASE + ' en ' + ETAT.collation);
  ok('Etat de depart : 24 declencheurs des mois presents', ETAT.declencheurs === 24, ETAT.declencheurs);
  const MOIS1 = q("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-01')");
  /* une vente du mois en cours et une vente passee, chacune avec ligne, mouvement de caisse et reglement */
  const choisir = (cond) => q(`SELECT p.lg_PREENREGISTREMENT_ID FROM t_preenregistrement p WHERE ${cond}
    AND EXISTS (SELECT 1 FROM t_preenregistrement_detail d WHERE d.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID)
    AND EXISTS (SELECT 1 FROM mvttransaction m WHERE m.pkey = p.lg_PREENREGISTREMENT_ID)
    AND EXISTS (SELECT 1 FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID) ORDER BY p.dt_UPDATED DESC LIMIT 1`);
  const V_MOIS = choisir(`p.dt_UPDATED >= '${MOIS1}' AND p.str_STATUT = 'is_Closed'`) || choisir(`p.dt_UPDATED >= '${MOIS1}' - INTERVAL 1 MONTH AND p.str_STATUT = 'is_Closed'`);
  const V_PASSEE = choisir(`p.dt_UPDATED < '${MOIS1}' - INTERVAL 14 MONTH AND p.str_STATUT = 'is_Closed'`);
  /* l'autre vente : la premiere dans l'ordre de la cle, donc parcourue par une lecture sans la cle */
  const V_AUTRE = q(`SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID NOT IN ('${V_MOIS}', '${V_PASSEE}') ORDER BY lg_PREENREGISTREMENT_ID LIMIT 1`);
  ok('Jeu d\'essai : une vente recente, une vente passee, une autre vente', !!V_MOIS && !!V_PASSEE && !!V_AUTRE, [V_MOIS, V_PASSEE, V_AUTRE].join(' '));
  let sess = null;
  try {
    /* ---- 1. etat de la capitale ---- */
    await script(`ALTER DATABASE \`${BASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci;`);
    await jouerMigrations();
    ok('Etat de la capitale reproduit : procedure creee dans une base utf8mb4', collationProc() === 'utf8mb4_general_ci' && declencheurs() === 24, collationProc());

    /* ---- 2. verrous par ecriture ---- */
    const PLAFOND = 20;
    for (const [nom, v] of [['vente recente', V_MOIS], ['vente passee', V_PASSEE]]) {
      const ecritures = {
        ligne: `UPDATE t_preenregistrement_detail SET int_QUANTITY = int_QUANTITY WHERE lg_PREENREGISTREMENT_ID = '${v}' ORDER BY lg_PREENREGISTREMENT_DETAIL_ID LIMIT 1`,
        mouvement: `UPDATE mvttransaction SET montant = montant WHERE pkey = '${v}' LIMIT 1`,
        reglement: `UPDATE vente_reglement SET montant = montant WHERE vente_id = '${v}' LIMIT 1` };
      for (const [quoi, sqlE] of Object.entries(ecritures)) {
        const r = await verrous(sqlE);
        ok(`Verrous : ${quoi} de la ${nom} reecrite, ${PLAFOND} verrous au plus (et non un par vente)`, !r.err && r.verrous > 0 && r.verrous <= PLAFOND, r.verrous + ' verrous, ' + r.ms + ' ms ' + r.err);
      }
    }

    /* ---- 3. le battement d'une AUTRE vente (FOR UPDATE, comme VenteSaisieService) ne fait pas attendre l'ajout d'une ligne ---- */
    const B = script(`START TRANSACTION; SELECT CONCAT('BATTEMENT=', COUNT(*)) FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${V_AUTRE}' FOR UPDATE;
      SELECT SLEEP(7); ROLLBACK;`);
    await new Promise((r) => setTimeout(r, 2500));
    const A = await script(`SET SESSION innodb_lock_wait_timeout = 3; START TRANSACTION;
      UPDATE t_preenregistrement_detail SET int_QUANTITY = int_QUANTITY WHERE lg_PREENREGISTREMENT_ID = '${V_MOIS}' ORDER BY lg_PREENREGISTREMENT_DETAIL_ID LIMIT 1; ROLLBACK;`);
    const rb = await B;
    ok('Battement de l\'autre vente tenu pendant l\'essai (precondition)', rb.code === 0 && /BATTEMENT=1/.test(rb.out) && rb.ms >= 6500, rb.ms + ' ms ' + rb.out.slice(0, 60) + ' ' + rb.err);
    ok('Pas de blocage entre ventes : une ligne s\'ecrit pendant le battement d\'une autre vente, sans attendre', A.code === 0 && A.ms < 1500 && !/1205|Lock wait/i.test(A.err), A.ms + ' ms ' + A.err);

    /* ---- 4. coherence, graine fixe : les mois marques sont exactement ceux attendus ---- */
    const ids = q(`SET SESSION group_concat_max_len = 1000000; SELECT GROUP_CONCAT(id SEPARATOR ',') FROM (
        (SELECT lg_PREENREGISTREMENT_ID id FROM t_preenregistrement WHERE dt_UPDATED < '${MOIS1}' ORDER BY RAND(3011) LIMIT 900)
        UNION ALL (SELECT lg_PREENREGISTREMENT_ID FROM t_preenregistrement WHERE dt_UPDATED >= '${MOIS1}' - INTERVAL 1 MONTH ORDER BY RAND(112) LIMIT 100)) x`).split(',').filter(Boolean);
    const absents = Array.from({ length: 20 }, (_, i) => 'ZZ-ABSENT-' + i);
    const tous = [...ids, ...absents];
    const debutJ = journalMax();
    const appels = tous.map((id) => `CALL marquer_mois_vente('${id}');`).join('\n') + '\nCALL marquer_mois_vente(NULL);';
    const r4 = await script(`START TRANSACTION;\n${appels}
      SELECT IFNULL(GROUP_CONCAT(CONCAT(mois, ':', n) ORDER BY mois), '') FROM (SELECT mois, COUNT(*) n FROM t_journal_mois_modifie WHERE id > ${debutJ} GROUP BY mois) x;
      ROLLBACK;`, 1800000);
    const attendu = (await script(`SELECT IFNULL(GROUP_CONCAT(CONCAT(mois, ':', n) ORDER BY mois), '') FROM (SELECT DATE_FORMAT(dt_UPDATED, '%Y-%m') mois, COUNT(*) n
      FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID IN (${tous.map((x) => "'" + x + "'").join(',')}) AND dt_UPDATED < '${MOIS1}' GROUP BY mois) x;`)).out;
    ok(`Coherence (graine fixe) : ${tous.length + 1} appels, mois marques = mois attendus (passes seulement)`, r4.code === 0 && r4.out === attendu && attendu.length > 0,
      'obtenu ' + r4.out.slice(0, 120) + ' / attendu ' + attendu.slice(0, 120) + ' ' + r4.err);
    ok(`Coherence : ${tous.length + 1} appels en moins de 20 s (une lecture par la cle chacun)`, r4.ms < 20000, r4.ms + ' ms');
    ok('Coherence : rien ne reste dans le journal (transaction annulee)', journalMax() === debutJ, journalMax() + ' / ' + debutJ);

    /* ---- 5. vrai chemin de l'ecran : vente de 2 produits, cloture ---- */
    C.ouvrirCaisse();
    const P1 = L.produitSimple(31), P2 = L.produitSimple(32);
    const debutVente = journalMax();
    sess = await C.connecter();
    const { p } = sess;
    await L.nouvelleVente(p);
    const delais = [];
    p.on('requestfinished', (r) => { if (/\/vente\/(add\/|cloturer\/)/.test(r.url())) { const t = r.timing(); delais.push(r.url().split('/vente/')[1].split('/')[0] + ' ' + Math.round(t.responseEnd)); } });
    for (const [prod, qte] of [[P1, 1], [P2, 3]]) {
      for (let i = 0; i < qte; i++) { await L.taperArticle(p, L.cip(prod)); }
    }
    const id = await L.venteCourante(p);
    L.noterVente(id);
    /* « TERMINER LA VENTE » au comptant : montant recu tape (le net affiche), puis le bouton ; reponse cloturer/vno */
    const vues = L.vues;
    const terminer = async (encore) => {
      const net = await p.evaluate(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu #montantNet')[0];
        return (f ? Number(String(f.getValue()).replace(/\D/g, '')) : 0) || testextjs.app.getController('VenteCtr').current.intPRICE; });
      /* la premiere frappe peut etre avalee par le champ (cinq chiffres) : relue et retapee au besoin, comme terminerVente */
      for (let essai = 0; essai < 3; essai++) {
        await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
        await p.keyboard.press('Control+A');
        await p.keyboard.type(String(net), { delay: 40 });
        await p.waitForTimeout(300);
        const saisi = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0].getValue()).replace(/\D/g, '')));
        if (saisi === net) { break; }
      }
      await p.keyboard.press('Tab');
      await p.waitForTimeout(500);
      const rep = p.waitForResponse((x) => /\/vente\/cloturer\/(vno|assurance)/.test(x.url()), { timeout: 120000 });
      rep.catch(() => {});
      await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
      const x = await Promise.race([rep, (async () => { for (let i = 0; i < 60; i++) { await p.waitForTimeout(1000); const m = await vues.texteMessage(p);
        if (m && /net à payer/i.test(m) && encore !== false) { await vues.repondre(p, 'ok').catch(() => {}); return null; }
        if (m && !/patienter|imprimer/i.test(m)) { throw new Error('Message à la clôture : ' + m); } } throw new Error('Pas de réponse de clôture'); })()]);
      if (!x) { await p.waitForTimeout(1500); return terminer(false); }
      return { http: x.status(), corps: await x.json().catch(() => ({})) };
    };
    const clo = await terminer();
    await p.waitForTimeout(2000);
    for (let i = 0; i < 5 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'no').catch(() => {}); await p.waitForTimeout(600); }
    ok('Ecran : cloture acceptee (200)', clo.http === 200, JSON.stringify(clo).slice(0, 200));
    const lignes = q(`SELECT GROUP_CONCAT(CONCAT(lg_FAMILLE_ID, '/', int_QUANTITY) ORDER BY lg_FAMILLE_ID) FROM t_preenregistrement_detail WHERE lg_PREENREGISTREMENT_ID = '${id}'`);
    const attenduL = [[P1.id, 1], [P2.id, 3]].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map((x) => x.join('/')).join(',');
    ok('Ecran : vente close en base, 2 lignes (quantites 1 et 3)', q(`SELECT str_STATUT FROM t_preenregistrement WHERE lg_PREENREGISTREMENT_ID = '${id}'`) === 'is_Closed' && lignes === attenduL, lignes + ' / ' + attenduL);
    ok('Bilan : la vente du jour n\'ecrit rien dans le journal des mois', journalMax() === debutVente, journalMax() + ' / ' + debutVente);
    console.log('Delais serveur (ms) : ' + delais.join(', '));
    ok('Ecran : aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (err) {
    ok('Deroule sans exception', false, err.stack);
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    C.nettoyer();
    /* ---- 6. remise en etat ---- */
    await script(`ALTER DATABASE \`${BASE}\` CHARACTER SET ${ETAT.charset} COLLATE ${ETAT.collation};`);
    await jouerMigrations().catch((e) => ok('Remise en etat : migrations rejouees', false, e.message));
    ok('Remise en etat : base, procedure et declencheurs comme avant', collationBase() === ETAT.collation && collationProc() === ETAT.collation && declencheurs() === ETAT.declencheurs,
      [collationBase(), collationProc(), declencheurs()].join(' '));
    ok('Remise en etat : journal des mois sans reste du test', journalMax() === ETAT.journal, journalMax() + ' / ' + ETAT.journal);
    process.exit(C.bilan() ? 1 : 0);
  }
})();
