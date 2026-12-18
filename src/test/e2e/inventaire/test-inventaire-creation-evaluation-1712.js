/* PRODUCTION DU 17/12 : CREATION D'INVENTAIRE DEPUIS « EVALUATION DES VENTES » (GESTION DU STOCK).
 *
 * Constat : 5 min 38 s pour le bouton « Créer inventaire » (api/v1/evaluation-vente/create-inventaire). Chaque produit
 * etait cherche par une requete qui declenchait un auto-flush de tout le contexte de persistance (cout quadratique) ;
 * pendant ce temps, l'inventaire deja insere gardait la ligne t_user du createur verrouillee (cle etrangere) : ses
 * connexions attendaient 50 s puis echouaient (Lock wait timeout).
 *
 * Parcours par l'ecran reel : connexion, menu GESTION DU STOCK > Evaluation des ventes, aucun filtre (plusieurs milliers
 * de produits vendus sur la periode), clic sur « Créer inventaire », message « Nombre de produits en compte : N ».
 * Pendant la creation, le meme utilisateur se connecte sur un autre navigateur, par le formulaire de connexion.
 *
 * Controles :
 *  - delai : la creation repond sous PLAFOND_S (defaut 20 s) ; sur l'ancien code, plusieurs minutes ;
 *  - verrou de la ligne t_user du createur : une sonde (transaction SELECT ... FOR UPDATE, sans ecriture, etalonnee par
 *    un verrou partage de 1,5 s tenu expres) toutes les 50 ms pendant
 *    la creation n'attend jamais plus de PLAFOND_VERROU_S (defaut 0,5 s) ;
 *  - connexions du meme utilisateur lancees pendant la creation (une toutes les 400 ms) : reussies, au plus la duree
 *    de deux connexions de reference (sans creation) + 1 s, et jamais plus de PLAFOND_CONNEXION_S (defaut 5 s) ;
 *  - bilan avant / apres : un seul inventaire de plus (en-tete : nom, description, type, statut, utilisateur,
 *    emplacement, dates) ; une ligne par produit vendu ayant une fiche de stock active a l'emplacement, avec la
 *    quantite de la fiche ; les produits sans fiche active ecartes (trois fiches desactivees le temps du test,
 *    remises ensuite) ; le nombre annonce a l'ecran egal au nombre de lignes ; stock des fiches inchange ;
 *  - signature (en-tete et lignes sans identifiants) ecrite dans SIGNATURE_SORTIE ; si SIGNATURE_REFERENCE est donnee
 *    (signature obtenue sur l'ancien code), elle doit etre identique : meme inventaire, memes lignes, memes produits
 *    ecartes.
 * Nettoyage : l'inventaire cree par le test (identifie par difference avant / apres, createur e2e) et ses lignes
 * sont retires ; les fiches desactivees sont remises.
 */
const { chromium } = require('playwright-core');
const ENV_E2E = require('../outils/poste');
const V = require('../outils/vues');
const { execFileSync, spawn } = require('child_process');
const fs = require('fs');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '--raw'], { input: s, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).replace(/\r/g, '').trim();
const lignesQ = (s) => q(s).split('\n').filter(Boolean).map((x) => x.split('\t'));
const PLAFOND_S = Number(process.env.PLAFOND_S || 20);
const PLAFOND_CONNEXION_S = Number(process.env.PLAFOND_CONNEXION_S || 5);
/* verrou de la ligne t_user du createur pendant la creation (production : 5 min 38 s) */
const PLAFOND_VERROU_S = Number(process.env.PLAFOND_VERROU_S || 0.5);
/* attente maximale de la reponse (l'ancien code met plusieurs minutes : la signature est quand meme relevee) */
const ATTENTE_MAX_S = Number(process.env.ATTENTE_MAX_S || 1200);
const LOGIN = ENV_E2E.LOGIN;
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${LOGIN}'`);
const EMPL = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE lg_USER_ID = '${USER}'`);

/* produits de l'evaluation sans filtre : meme requete que le service (vendus, non annules, depuis le 1er du mois
   M-3, fiche article active) */
const PERIODE = "DATE_FORMAT(DATE_SUB(CURDATE(), INTERVAL 3 MONTH), '%Y-%m-01')";
const PRODUITS_SQL = `SELECT DISTINCT p.lg_FAMILLE_ID FROM t_famille p JOIN (SELECT DISTINCT d.lg_FAMILLE_ID AS produitId
  FROM t_preenregistrement_detail d JOIN t_preenregistrement v ON d.lg_PREENREGISTREMENT_ID = v.lg_PREENREGISTREMENT_ID
  WHERE v.b_IS_CANCEL = 0 AND v.str_STATUT = 'is_Closed' AND v.int_PRICE > 0 AND v.dt_UPDATED >= ${PERIODE}
  AND v.dt_UPDATED < DATE_ADD(CURDATE(), INTERVAL 1 DAY)) x ON p.lg_FAMILLE_ID = x.produitId WHERE p.str_STATUT = 'enable'`;

/* trois produits vendus dont la seule fiche active a l'emplacement est desactivee le temps du test : produits ecartes */
const A_ECARTER = lignesQ(`SELECT s.lg_FAMILLE_STOCK_ID, s.lg_FAMILLE_ID FROM t_famille_stock s
  WHERE s.lg_EMPLACEMENT_ID = '${EMPL}' AND s.str_STATUT = 'enable' AND s.lg_FAMILLE_ID IN (${PRODUITS_SQL})
  AND (SELECT COUNT(*) FROM t_famille_stock t WHERE t.lg_FAMILLE_ID = s.lg_FAMILLE_ID AND t.lg_EMPLACEMENT_ID = s.lg_EMPLACEMENT_ID AND t.str_STATUT = 'enable') = 1
  ORDER BY s.lg_FAMILLE_ID LIMIT 3`);
/* fiches desactivees : gardees dans un fichier propre a ce lancement jusqu'a leur remise verifiee (arret brutal : le
   fichier reste et permet la remise a la main) */
const SAUVEGARDE_FICHES = (ENV_E2E.TMP || require('os').tmpdir()) + `/zze2e-inventaire-evaluation-1712-fiches-${process.pid}-${Date.now()}.txt`;
const FICHES_IN = () => `('${A_ECARTER.map((x) => x[0]).join("','")}')`;
let fichesDesactivees = false;
function remettreFiches() {
  if (!fichesDesactivees) { return; }
  q(`UPDATE t_famille_stock SET str_STATUT = 'enable' WHERE lg_FAMILLE_STOCK_ID IN ${FICHES_IN()} AND str_STATUT = 'disable'`);
}
/* inventaire du scenario : nouveau par rapport a avant, cree par le compte du test, au nom de l'evaluation ; plusieurs
   candidats : aucun n'est retire automatiquement */
const NOM_EVALUATION = /^Inventaire évaluation des ventes du \d\d\/\d\d\/\d{4} au \d\d\/\d\d\/\d{4}$/;
function inventaireDuScenario(avant, clic) {
  /* cree apres le clic sur « Créer inventaire » (dt_CREATED a la seconde, l'en-tete est date par le serveur) */
  const depuis = new Date(clic - 1000);
  const p2 = (n) => String(n).padStart(2, '0');
  const borne = `${depuis.getFullYear()}-${p2(depuis.getMonth() + 1)}-${p2(depuis.getDate())} ${p2(depuis.getHours())}:${p2(depuis.getMinutes())}:${p2(depuis.getSeconds())}`;
  const nouveaux = lignesQ(`SELECT lg_INVENTAIRE_ID, str_NAME FROM t_inventaire WHERE lg_USER_ID = '${USER}' AND dt_CREATED >= '${borne}' ORDER BY lg_INVENTAIRE_ID`)
    .filter((x) => !avant.includes(x[0]) && NOM_EVALUATION.test(x[1])).map((x) => x[0]);
  return { nouveaux, inv: nouveaux.length === 1 ? nouveaux[0] : null };
}

const inventairesE2e = () => q(`SELECT lg_INVENTAIRE_ID FROM t_inventaire WHERE lg_USER_ID = '${USER}' ORDER BY lg_INVENTAIRE_ID`).split('\n').filter(Boolean);
const empreinteStocks = () => q(`SELECT CONCAT(COUNT(*), ':', IFNULL(SUM(CRC32(CONCAT_WS('|', lg_FAMILLE_STOCK_ID, int_NUMBER_AVAILABLE, int_NUMBER, str_STATUT))), 0)) FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '${EMPL}' AND lg_FAMILLE_STOCK_ID NOT IN ${FICHES_IN()}`);
const COLS_LIGNE = q("SELECT GROUP_CONCAT(COLUMN_NAME ORDER BY ORDINAL_POSITION) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_inventaire_famille' AND COLUMN_NAME NOT IN ('lg_INVENTAIRE_FAMILLE_ID', 'lg_INVENTAIRE_ID')").split(',');

/* signature sans identifiants : en-tete (dates rapportees a dt_CREATED), lignes triees par produit, produits ecartes ;
   chaque date vaut « NULL », « = » (egale a dt_CREATED de l'en-tete) ou « autre » */
const DATE_SIG = (c, ref) => `CASE WHEN ${c} IS NULL THEN 'NULL' WHEN ${c} = ${ref} THEN '=' ELSE 'autre' END`;
function signature(inv, produits) {
  const [entete] = lignesQ(`SELECT str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, lg_USER_ID, lg_EMPLACEMENT_ID, ${DATE_SIG('dt_UPDATED', 'dt_CREATED')}, IF(dt_CREATED IS NULL, 'NULL', 'date') FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${inv}'`);
  const expr = COLS_LIGNE.map((c) => (/^dt_/.test(c) ? DATE_SIG(c, `(SELECT dt_CREATED FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${inv}')`) : `IFNULL(${c}, 'NULL')`));
  const lignes = q(`SELECT CONCAT_WS('|', ${expr.join(', ')}) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${inv}' ORDER BY lg_FAMILLE_ID`).split('\n').filter(Boolean);
  const presents = new Set(q(`SELECT lg_FAMILLE_ID FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${inv}'`).split('\n').filter(Boolean));
  const ecartes = produits.filter((f) => !presents.has(f)).sort();
  return { entete, colonnes: COLS_LIGNE, lignes, ecartes };
}

(async () => {
  let b;
  let inv = null;
  let avantInv = null;
  let clic = null;
  const err = [], dialogues = [];
  try {
    /* produits ayant plusieurs fiches actives a l'emplacement : la fiche retenue serait indeterminee (ancien et nouveau
       code prennent « la premiere lue ») ; le jeu d'essai n'en veut aucune */
    const multiples = Number(q(`SELECT COUNT(*) FROM (SELECT lg_FAMILLE_ID FROM t_famille_stock WHERE lg_EMPLACEMENT_ID = '${EMPL}' AND str_STATUT = 'enable' GROUP BY lg_FAMILLE_ID HAVING COUNT(*) > 1) x`));
    const pret = USER && EMPL && A_ECARTER.length === 3 && multiples === 0;
    ok('Jeu d\'essai : compte de test, trois produits vendus à écarter, aucune fiche active en double', pret, JSON.stringify({ USER, EMPL, n: A_ECARTER.length, multiples }));
    if (!pret) { throw new Error('jeu d\'essai incomplet : scénario arrêté avant toute écriture'); }
    fs.writeFileSync(SAUVEGARDE_FICHES, A_ECARTER.map((x) => x[0]).join('\n'));
    console.log('Fiches désactivées le temps du test (à remettre « enable » si le test est interrompu) : ' + SAUVEGARDE_FICHES);
    fichesDesactivees = true;
    q(`UPDATE t_famille_stock SET str_STATUT = 'disable' WHERE lg_FAMILLE_STOCK_ID IN ${FICHES_IN()}`);

    const produits = q(PRODUITS_SQL).split('\n').filter(Boolean);
    /* attendu : une ligne par produit vendu ayant une fiche active a l'emplacement, quantite de la fiche */
    const attendu = new Map(lignesQ(`SELECT s.lg_FAMILLE_ID, s.lg_FAMILLE_STOCK_ID, s.int_NUMBER_AVAILABLE FROM t_famille_stock s
      WHERE s.lg_EMPLACEMENT_ID = '${EMPL}' AND s.str_STATUT = 'enable' AND s.lg_FAMILLE_ID IN (${PRODUITS_SQL})`).map((x) => [x[0], x]));
    ok('Plusieurs milliers de produits vendus sur la période', produits.length >= 2000, produits.length);
    avantInv = inventairesE2e();
    const stocksAvant = empreinteStocks();
    const totalAvant = q('SELECT (SELECT COUNT(*) FROM t_inventaire), (SELECT COUNT(*) FROM t_inventaire_famille)');

    b = await ENV_E2E.lancer(chromium);
    const ctx = await b.newContext({ viewport: { width: 1366, height: 768 } });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => err.push(e.message));
    p.on('dialog', (d) => { dialogues.push(d.message()); d.dismiss().catch(() => {}); });
    await V.connexion(p, LOGIN, 'e2etest');
    await V.ouvrirEcran(p, 'GESTION DU STOCK', 'Evaluation des ventes', 'evaluationventemoyenne');
    await p.waitForFunction(() => { const g = Ext.ComponentQuery.query('evaluationventemoyenne')[0]; return g && !g.getStore().isLoading() && g.getStore().getCount() > 0; }, null, { timeout: 180000 });

    /* connexion du meme utilisateur par le formulaire, sur un autre navigateur : page preparee (identifiants saisis),
       puis clic sur « Connexion » ; duree = reponse de api/v1/user/auth */
    const preparer = async () => {
      const c2 = await b.newContext({ viewport: { width: 1366, height: 768 } });
      const p2 = await c2.newPage();
      await p2.goto(V.BASE + '/security/index.html', { waitUntil: 'domcontentloaded' });
      await p2.fill('#str_login', LOGIN); await p2.fill('#str_password', 'e2etest');
      return { c2, p2 };
    };
    /* duree d'une connexion : de l'envoi de la requete api/v1/user/auth (horodatage reseau) a sa reponse */
    const seConnecter = async ({ c2, p2 }) => {
      let envoi = null;
      p2.on('request', (x) => { if (envoi === null && /api\/v1\/user\/auth$/.test(x.url().split('?')[0])) { envoi = Date.now(); } });
      const auth = p2.waitForResponse((x) => /api\/v1\/user\/auth$/.test(x.url().split('?')[0]), { timeout: 120000 });
      await p2.click('#login');
      let statut = null, corps = '';
      try { const x = await auth; statut = x.status(); corps = await x.text().catch(() => ''); } catch (e) { corps = e.message; }
      const reponseAuth = Date.now();
      const versAppli = await p2.waitForURL('**/general/**', { timeout: 30000 }).then(() => true, () => false);
      await c2.close();
      return { envoi, reponse: reponseAuth, duree: envoi ? (reponseAuth - envoi) / 1000 : null, statut, versAppli, corps: corps.slice(0, 120) };
    };
    /* reference : deux connexions sans creation en cours */
    const reference = [];
    for (let i = 0; i < 2; i++) { reference.push(await seConnecter(await preparer())); }
    const dureeReference = Math.max(...reference.map((c) => c.duree));
    ok('Connexions de référence réussies (sans création en cours)', reference.every((c) => c.statut === 200 && c.versAppli), JSON.stringify(reference));
    const pretes = [];
    for (let i = 0; i < 8; i++) { pretes.push(await preparer()); }

    /* sonde du verrou de la ligne t_user du createur, pendant toute la creation : toutes les 50 ms, une transaction
       explicite START TRANSACTION ; SELECT ... FOR UPDATE ; COMMIT (aucune ecriture) ; une attente de plus de 2 s finit
       en « Lock wait timeout ». Etalonnage d'abord : un verrou partage (comme celui de la cle etrangere) tenu 1,5 s par
       une autre connexion doit etre vu par la sonde. */
    const sonde = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN', '--raw', '--force'], { stdio: ['pipe', 'pipe', 'pipe'] });
    let sortieSonde = '';
    sonde.stdout.on('data', (x) => { sortieSonde += x; });
    sonde.stderr.on('data', (x) => { sortieSonde += 'ERREUR\t' + x; });
    sonde.stdin.write('SET SESSION innodb_lock_wait_timeout = 2;\n');
    let sondeActive = true;
    const nourrirSonde = async () => {
      while (sondeActive) {
        sonde.stdin.write(`START TRANSACTION; SELECT 'a', UNIX_TIMESTAMP(NOW(6)); SELECT 1 FROM t_user WHERE lg_USER_ID = '${USER}' FOR UPDATE; SELECT 'b', UNIX_TIMESTAMP(NOW(6)); COMMIT; DO SLEEP(0.05);\n`);
        await new Promise((f) => setTimeout(f, 50));
      }
      sonde.stdin.end();
    };
    const sondeFinie = new Promise((f) => sonde.on('close', (c) => f(c)));
    nourrirSonde();
    await p.waitForTimeout(500);
    const etalon0 = Date.now();
    const codeEtalon = await new Promise((fin) => {
      const verrou = spawn('mariadb', [...ENV_E2E.MARIADB, ENV_E2E.BASE, '-sN']);
      verrou.on('close', (c) => fin(c));
      verrou.stdin.end(`START TRANSACTION; SELECT 1 FROM t_user WHERE lg_USER_ID = '${USER}' LOCK IN SHARE MODE; DO SLEEP(1.5); COMMIT;\n`);
    });
    const etalon1 = Date.now();
    await p.waitForTimeout(500);

    /* clic sur « Créer inventaire » ; la reponse est attendue jusqu'a ATTENTE_MAX_S */
    const reponse = p.waitForResponse((r) => /evaluation-vente\/create-inventaire/.test(r.url()), { timeout: ATTENTE_MAX_S * 1000 });
    let finCreation = null;
    reponse.then(() => { finCreation = Date.now(); }, () => {});
    const t0 = Date.now();
    clic = t0;
    await V.cliquer(p, 'evaluationventemoyenne button[text="Créer inventaire"]');

    /* pendant la creation, une connexion toutes les 400 ms (lecture des fiches puis ecriture des lignes) */
    const lancees = [];
    await p.waitForTimeout(200);
    while (finCreation === null && pretes.length) {
      lancees.push(seConnecter(pretes.shift()));
      await p.waitForTimeout(400);
    }
    const connexions = await Promise.all(lancees);
    for (const x of pretes) { await x.c2.close(); }

    const r = await reponse;
    await p.waitForTimeout(500);
    sondeActive = false;
    const codeSonde = await sondeFinie;
    /* attente de chaque sonde (de « a » a « b », secondes depuis 1970) ; une sonde en echec (Lock wait timeout)
       compte 2 s et plus ; toute erreur de la sonde est relevee */
    const marques = sortieSonde.replace(/\r/g, '').split('\n').map((l) => l.split('\t'));
    const sondes = [];
    let debutSonde = null;
    for (const m of marques) {
      if (m[0] === 'a') { debutSonde = Number(m[1]) * 1000; }
      if (m[0] === 'b' && debutSonde !== null) { sondes.push({ debut: debutSonde, fin: Number(m[1]) * 1000 }); debutSonde = null; }
    }
    const erreursSonde = marques.filter((m) => m[0] === 'ERREUR').map((m) => (m[1] || '').trim().slice(0, 100));
    const dans = (a, z) => sondes.filter((x) => x.fin >= a && x.debut <= z).map((x) => (x.fin - x.debut) / 1000);
    const attentesEtalon = dans(etalon0, etalon1);
    const attentes = dans(t0, finCreation);
    const attenteMax = Math.max(0, ...attentes);
    /* regularite de la sonde pendant la creation : ecart entre la fin d'une sonde et le debut de la suivante */
    const pendantCreation = sondes.filter((x) => x.fin >= t0 && x.debut <= finCreation);
    const ecartMax = Math.max(0, ...pendantCreation.slice(1).map((x, i) => (x.debut - pendantCreation[i].fin) / 1000));
    const dureeCreation = (finCreation - t0) / 1000;
    const corps = await r.json().catch(() => ({}));
    const message = await V.attendreMessage(p, 'Nombre de produits en compte', 30000);
    ok(`Délai de création sous ${PLAFOND_S} s (${produits.length} produits)`, dureeCreation <= PLAFOND_S, dureeCreation.toFixed(1) + ' s, de ' + new Date(t0).toISOString() + ' a ' + new Date(finCreation).toISOString());
    ok('Étalonnage : la sonde voit un verrou partagé de 1,5 s tenu par une autre connexion', codeEtalon === 0 && Math.max(0, ...attentesEtalon) >= 1.0,
      JSON.stringify({ codeEtalon, attentesEtalon: attentesEtalon.map((x) => x.toFixed(3)) }));
    ok(`Ligne t_user du créateur : attente maximale observée sous ${PLAFOND_VERROU_S} s pendant la création (sonde sans trou de plus de 0,2 s)`,
      codeSonde === 0 && attentes.length >= 5 && ecartMax <= 0.2 && erreursSonde.length === 0 && attenteMax <= PLAFOND_VERROU_S,
      JSON.stringify({ codeSonde, sondes: attentes.length, ecartMax, attenteMax, erreursSonde: erreursSonde.slice(0, 3) }));
    /* connexion « pendant la creation » : requete d'authentification envoyee apres le clic et avant la reponse de la
       creation (horodatages reseau) */
    const pendant = connexions.filter((c) => c.envoi !== null && c.envoi >= t0 && c.envoi < finCreation);
    ok('Au moins une connexion du même utilisateur envoyée pendant la création', pendant.length > 0,
      JSON.stringify({ dureeCreation, connexions: connexions.map((c) => ({ envoi: c.envoi - t0, reponse: c.reponse - t0, duree: c.duree })) }));
    const plafond = Math.min(PLAFOND_CONNEXION_S, dureeReference + 1);
    ok(`Connexions pendant la création réussies, sans attente de verrou (au plus la référence + 1 s : ${plafond.toFixed(1)} s)`,
      connexions.length > 0 && connexions.every((c) => c.statut === 200 && c.versAppli && c.duree !== null && c.duree <= plafond && !/Lock wait/i.test(c.corps)), JSON.stringify({ dureeReference, connexions }));

    /* bilan */
    const scenario = inventaireDuScenario(avantInv, clic);
    const nouveaux = scenario.nouveaux;
    inv = scenario.inv;
    const totalApres = q('SELECT (SELECT COUNT(*) FROM t_inventaire), (SELECT COUNT(*) FROM t_inventaire_famille)');
    ok('Bilan : un seul inventaire créé par le test', nouveaux.length === 1, JSON.stringify(nouveaux));
    if (inv) {
      const sig = signature(inv, produits);
      const lignes = lignesQ(`SELECT lg_FAMILLE_ID, lg_FAMILLE_STOCK_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, bool_INVENTAIRE, CONCAT('[', IFNULL(str_UPDATED_ID, 'NULL'), ']') FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${inv}'`);
      const nLignes = lignes.length;
      ok('Message à l\'écran = nombre de lignes = réponse du serveur', message && message.indexOf('Nombre de produits en compte : ' + nLignes) >= 0 && corps.count === nLignes, JSON.stringify({ message, count: corps.count, nLignes }));
      const [ta, tl] = totalAvant.split('\t').map(Number);
      const [pa, pl] = totalApres.split('\t').map(Number);
      ok('Bilan : rien d\'autre dans t_inventaire et t_inventaire_famille', pa - ta === 1 && pl - tl === nLignes, JSON.stringify({ totalAvant, totalApres, nLignes }));
      const fausses = lignes.filter((l) => { const a = attendu.get(l[0]); return !a || a[1] !== l[1] || a[2] !== l[2] || l[3] !== l[2] || l[4] !== 'enable' || l[5] !== '1' || l[6] !== '[]'; });
      const doubles = nLignes - new Set(lignes.map((l) => l[0])).size;
      ok('Lignes : une par produit vendu ayant une fiche active, quantité de la fiche, ni plus ni moins', nLignes === attendu.size && fausses.length === 0 && doubles === 0,
        JSON.stringify({ nLignes, attendus: attendu.size, fausses: fausses.slice(0, 5), doubles }));
      const ecartesAttendus = produits.filter((f) => !attendu.has(f)).sort();
      ok('Produits écartés : exactement ceux sans fiche active (dont les trois désactivées)', JSON.stringify(sig.ecartes) === JSON.stringify(ecartesAttendus) && A_ECARTER.every((x) => sig.ecartes.includes(x[1])),
        JSON.stringify({ ecartes: sig.ecartes.length, attendus: ecartesAttendus.length }));
      const nom = sig.entete[0];
      ok('En-tête : nom et description de l\'évaluation, type emplacement, actif, créateur et emplacement du compte, dates égales',
        NOM_EVALUATION.test(nom) && sig.entete[1] === nom && sig.entete[2] === 'emplacement' && sig.entete[3] === 'enable' && sig.entete[4] === USER && sig.entete[5] === EMPL && sig.entete[6] === '=' && sig.entete[7] === 'date',
        JSON.stringify(sig.entete));
      ok('Bilan : stock des fiches de l\'emplacement inchangé', empreinteStocks() === stocksAvant);
      /* colonnes des lignes : dt_CREATED egale a l'en-tete, dt_UPDATED et les colonnes de mise a jour rapide vides */
      const iDate = (c) => COLS_LIGNE.indexOf(c);
      const datesFausses = sig.lignes.map((l) => l.split('|')).filter((l) => l[iDate('dt_CREATED')] !== '=' || l[iDate('dt_UPDATED')] !== 'NULL' || l[iDate('dt_MAJ')] !== 'NULL'
        || ['str_COMMENTAIRE', 'int_MAJ_QTE', 'int_MAJ_RAYON_VU', 'int_MAJ_RESERVE_VU', 'int_RESERVE_COMPTEE', 'int_ECART_RESERVE', 'lg_USER_MAJ'].some((c) => iDate(c) >= 0 && l[iDate(c)] !== 'NULL'));
      ok('Lignes : date de création de l\'en-tête, dates de mise à jour et colonnes de saisie vides', datesFausses.length === 0, JSON.stringify(datesFausses.slice(0, 3)));
      if (process.env.SIGNATURE_SORTIE) { fs.writeFileSync(process.env.SIGNATURE_SORTIE, JSON.stringify(sig, null, 1)); }
      if (process.env.SIGNATURE_REFERENCE) {
        const ref = JSON.parse(fs.readFileSync(process.env.SIGNATURE_REFERENCE, 'utf8'));
        const diff = ['entete', 'colonnes', 'lignes', 'ecartes'].filter((k) => JSON.stringify(ref[k]) !== JSON.stringify(sig[k]));
        ok('Même inventaire, mêmes lignes, mêmes produits écartés que la référence (ancien code)', diff.length === 0,
          JSON.stringify({ diff, lignes: [ref.lignes.length, sig.lignes.length], ecartes: [ref.ecartes.length, sig.ecartes.length] }));
      }
    }
    ok('Aucune erreur JavaScript, aucune fenêtre du navigateur', err.length === 0 && dialogues.length === 0, JSON.stringify({ err, dialogues }));
  } catch (e) {
    ok('Exécution sans exception', false, e.stack || e.message);
  } finally {
    if (b) { await b.close().catch(() => {}); }
    /* nettoyages separes : l'echec de l'un n'empeche pas l'autre */
    let candidats = [];
    try {
      /* apres une exception : seulement si le clic a eu lieu, et un seul inventaire de l'evaluation cree depuis */
      if (!inv && avantInv && clic) { const s2 = inventaireDuScenario(avantInv, clic); inv = s2.inv; candidats = s2.nouveaux; }
      if (inv) { q(`DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${inv}'; DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${inv}'`); }
    } catch (e) { console.log('nettoyage de l\'inventaire : ' + e.message); }
    try { remettreFiches(); } catch (e) { console.log('remise des fiches : ' + e.message); }
    const reste = inv ? q(`SELECT (SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${inv}') + (SELECT COUNT(*) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${inv}')`) : '0';
    /* remise verifiee positivement : les trois fiches existent et sont « enable » */
    let fiches = '0';
    try { fiches = fichesDesactivees ? String(A_ECARTER.length - Number(q(`SELECT COUNT(*) FROM t_famille_stock WHERE lg_FAMILLE_STOCK_ID IN ${FICHES_IN()} AND str_STATUT = 'enable'`))) : '0'; } catch (e) { fiches = 'erreur : ' + e.message; }
    if (fiches === '0') { try { fs.unlinkSync(SAUVEGARDE_FICHES); } catch (e) { /* jamais ecrit */ } }
    ok('Nettoyage : inventaire de test retiré (aucun inventaire ambigu laissé de côté), fiches remises actives', reste === '0' && fiches === '0' && candidats.length <= 1,
      JSON.stringify({ reste, fiches, candidatsNonRetires: candidats.length > 1 ? candidats : [], sauvegarde: fiches === '0' ? null : SAUVEGARDE_FICHES }));
    const echecs = res.filter((x) => !x.c).length;
    console.log(`\n${res.length - echecs}/${res.length} controles reussis`);
    process.exit(echecs ? 1 : 0);
  }
})();
