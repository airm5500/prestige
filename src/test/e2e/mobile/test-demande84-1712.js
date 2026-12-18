/* DEMANDE 84 (equipe mobile, 17/12) : POST v1/fichearticle/produit/update-lite-info (mise a jour de l'emplacement,
 * Prestige Mobile 5.12.0 « Par emplacement », un appel par produit).
 *
 * Ce que le test etablit, par la route de l'application avec une vraie session (v1/user/auth, compte e2e) :
 *  84.1 droit :
 *    - sans session : 401, rien d'ecrit ;
 *    - migration V8.8.9 : P_MAJ_EMPLACEMENT existe une seule fois (actif, type CUSTOMER) et chaque role l'a une fois
 *      (personne ne perd l'acces) ; GET v1/user/droits le liste ;
 *    - droit retire au role du compte (puis reconnexion) : rayonId fourni -> 403
 *      {success:false, msg:"Vous n'avez pas le droit de modifier l'emplacement des produits."}, rien d'ecrit (ni le
 *      colisage, ni l'EAN, ni les codes geo envoyes avec), aucune trace ; v1/user/droits ne le liste plus ; sans
 *      rayonId (ce qu'envoie la fiche article web : codes geo et colisage) -> 202 comme avant, codes geo ecrits ;
 *  84.2 produit inconnu (id inconnu, vide, absent) : 404 {success:false, msg:"Ce produit n'existe plus."}, sans
 *    ecriture ni journal, meme sous la reference envoyee (avant : 500) ;
 *  84.3 rayonId fourni mais inconnu (ALL, identifiant invente, identifiant reel avec un espace avant ou apres : MariaDB
 *    ignore les espaces finaux en comparaison) : 400 {success:false, msg:"Emplacement inconnu."}, rien d'ecrit, ni
 *    l'EAN, ni le colisage, ni les codes geo envoyes avec (avant : 202 et emplacement vide, ou deplace) ; rayonId
 *    absent, vide ou blanc : emplacement inchange ;
 *  contrat de succes inchange : 202 {success:true, conflits:[], msg:""} ; une ligne MODIFICATION_FICHE_PRODUIT au nom
 *    du compte, « avant -> apres » dans le bon sens, quand l'emplacement, le colisage ou un code geo change ; aucune
 *    quand rien ne change ;
 *  rapprochement : emplacement identique entre la base (t_famille.lg_ZONE_GEO_ID), la liste de la fiche article web
 *    (v1/produit-search/fiche : lg_ZONE_GEO_ID_REEL et libelle), son filtre par emplacement (present sous le nouveau,
 *    absent sous l'ancien) et le detail du journal ;
 *  jeu varie : 3 produits de 3 emplacements differents, deplacements vers 2 autres emplacements, colisage 6, 12, 24,
 *    0 (efface), rayonId identique a l'actuel (aucune trace), appels refuses melant tous les champs.
 * Declencheurs de t_famille : chaque ecriture date dt_UPDATED (NOW), ajoute une ligne t_famille_history et, si
 * l'emplacement change, un marqueur « * » dans t_journal_mois_modifie. Un refus ne laisse donc AUCUNE de ces traces
 * (ligne t_famille entiere, dt_UPDATED compris, identique) ; un deplacement en laisse exactement une de chaque.
 * Remise en etat, restreinte a ce que le test a cree : rien si aucune ecriture n'a ete tentee ; produits remis
 * seulement si leur version est celle laissee par le test (sinon : signale, pas ecrase), colonnes que la route peut
 * changer remises a l'octet (HEX) ; lignes de journal du compte e2e nees pendant le test sur ces references ; lignes
 * d'historique au-dela du dernier identifiant d'avant le test ; marqueurs de mois releves autour de chaque appel du
 * test ; lien du droit remis a l'identique s'il manque toujours. Bilan : colonnes de t_famille (sauf dt_UPDATED, que
 * le declencheur repose a NOW) identiques ; aucun autre produit ecrit ; CHECKSUM de t_role_privelege, t_privilege et
 * t_zone_geographique identiques avant / apres.
 * Lancement seul : node src/test/e2e/mobile/test-demande84-1712.js
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 64 << 20 }).replace(/\r/g, '').trim();
const API = (process.env.BASE || 'http://localhost:8080/prestige') + '/api/';
const sqlv = (v) => (v === null ? 'NULL' : `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`);
const liste = (a) => a.map(sqlv).join(', ');
const DROIT = 'P_MAJ_EMPLACEMENT';
const MSG_403 = "Vous n'avez pas le droit de modifier l'emplacement des produits.";
const MSG_404 = "Ce produit n'existe plus.";
const MSG_400 = 'Emplacement inconnu.';
const INCONNU = 'ZZE2E-D84-PRODUIT';
const GEO = 'ZZE2E84G', GEO_R = 'ZZE2E84R';

/* ordinaux du journal, lus dans l'enumeration (ordre de declaration) */
const TYPES = (() => {
  const src = fs.readFileSync(path.join(__dirname, '../../../main/java/dal/enumeration/TypeLog.java'), 'utf8');
  const corps = src.slice(src.indexOf('{') + 1, src.indexOf(';', src.indexOf('MODIFICATION_FICHE_PRODUIT')));
  return [...corps.matchAll(/\b([A-Z][A-Z0-9_]+)\s*\(/g)].map((m) => m[1]);
})();
const T_FICHE = TYPES.indexOf('MODIFICATION_FICHE_PRODUIT');

const EMPREINTE = () => q('CHECKSUM TABLE t_role_privelege, t_privilege, t_zone_geographique')
  .split('\n').map((l) => l.split('\t')[1]).join(',');
const USER = q(`SELECT lg_USER_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const ROLES = q(`SELECT ru.lg_ROLE_ID FROM t_role_user ru WHERE ru.lg_USER_ID = '${USER}'`).split('\n').filter(Boolean);
const ROLE = ROLES[0];
const PRIV = q(`SELECT lg_PRIVELEGE_ID FROM t_privilege WHERE str_NAME = '${DROIT}' AND str_STATUT = 'enable' LIMIT 1`);
/* lien du droit, a l'octet pres (HEX : aucune valeur ne se perd entre NULL et 'NULL') */
const HEXC = (c) => `IF(${c} IS NULL, 'N', CONCAT('H', HEX(CAST(${c} AS CHAR))))`;
const deHex = (h) => (h === 'N' ? null : Buffer.from(h.slice(1), 'hex').toString('utf8'));
const COLS_LIEN = ['lg_ROLE_PRIVILEGE', 'lg_ROLE_ID', 'lg_PRIVILEGE_ID', 'dt_CREATED', 'dt_UPDATED'];
const LIEN = PRIV ? q(`SELECT CONCAT_WS(',', ${COLS_LIEN.map(HEXC).join(', ')}) FROM t_role_privelege WHERE lg_ROLE_ID = '${ROLE}' AND lg_PRIVILEGE_ID = '${PRIV}'`)
  .split('\n').filter(Boolean).map((l) => l.split(',').map(deHex)) : [];
let droitRetire = false;
const retirerDroit = () => {
  /* par l'identifiant du lien releve au debut ; remis ensuite seulement si cette suppression a eu lieu */
  const n = q(`DELETE FROM t_role_privelege WHERE lg_ROLE_PRIVILEGE IN (${liste(LIEN.map((v) => v[0]).concat(['-']))}); SELECT ROW_COUNT();`);
  droitRetire = n === String(LIEN.length) && LIEN.length > 0;
  return droitRetire;
};
const rendreDroit = () => {
  if (!droitRetire) { return; }
  /* remis seulement s'il manque toujours (personne ne l'a redonne entre-temps) */
  if (q(`SELECT COUNT(*) FROM t_role_privelege WHERE lg_ROLE_ID = '${ROLE}' AND lg_PRIVILEGE_ID = '${PRIV}'`) === '0') {
    q('START TRANSACTION; ' + LIEN.map((v) => `INSERT INTO t_role_privelege (${COLS_LIEN.join(', ')}) VALUES (${liste(v)}); `).join('') + 'COMMIT;');
  }
  droitRetire = false;
};

/* 5 emplacements distincts portant des produits actifs ; 3 produits (un par emplacement) ; 2 emplacements cibles */
const ZONES = q(`SELECT z.lg_ZONE_GEO_ID FROM t_zone_geographique z WHERE z.lg_ZONE_GEO_ID <> 'ALL'
  AND z.str_LIBELLEE IS NOT NULL AND z.str_LIBELLEE <> '' AND z.lg_ZONE_GEO_ID = TRIM(z.lg_ZONE_GEO_ID)
  AND (SELECT COUNT(*) FROM t_famille f WHERE f.lg_ZONE_GEO_ID = z.lg_ZONE_GEO_ID AND f.str_STATUT = 'enable') >= 2
  AND (SELECT COUNT(*) FROM t_zone_geographique z2 WHERE z2.str_LIBELLEE = z.str_LIBELLEE) = 1
  ORDER BY z.lg_ZONE_GEO_ID LIMIT 5`).split('\n').filter(Boolean);
const PRODUITS = ZONES.slice(0, 3).map((z) => q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_ZONE_GEO_ID = '${z}' AND str_STATUT = 'enable'
  AND int_CIP IS NOT NULL AND int_CIP <> '' AND COALESCE(bool_DECONDITIONNE, 0) = 0 ORDER BY lg_FAMILLE_ID LIMIT 1`));
const [Z1, Z2, Z3, ZA, ZB] = ZONES;
const [PA, PB, PC] = PRODUITS;
const REFS = [...PRODUITS, INCONNU];
const ligne = (id) => q(`SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
/* ligne sans dt_UPDATED (repose a NOW par le declencheur a chaque UPDATE, meme de remise en etat) */
const COLS_SANS_DATE = q(`SELECT GROUP_CONCAT(CONCAT('IF(', COLUMN_NAME, ' IS NULL, ''N'', CONCAT(''H'', HEX(CAST(', COLUMN_NAME, ' AS CHAR))))') ORDER BY ORDINAL_POSITION SEPARATOR ', ')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_famille' AND COLUMN_NAME <> 'dt_UPDATED'`);
const ligneSansDate = (id) => q(`SELECT CONCAT_WS(',', ${COLS_SANS_DATE}) FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const version = (id) => q(`SELECT version FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const zone = (id) => q(`SELECT IFNULL(lg_ZONE_GEO_ID, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const colisage = (id) => q(`SELECT IFNULL(int_COLISAGE, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const codesGeo = (id) => q(`SELECT CONCAT_WS('|', IFNULL(str_CODE_GEO_ARTICLE, 'NULL'), IFNULL(str_CODE_GEO_ARTICLE_RESERVE, 'NULL')) FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const libelle = (z) => q(`SELECT str_LIBELLEE FROM t_zone_geographique WHERE lg_ZONE_GEO_ID = '${z}'`);
const cip = (id) => q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const DEBUT = q('SELECT NOW()');
/* lignes du journal deja presentes sur ces references avant le test : jamais touchees */
const JOURNAL_AVANT = new Set(q(`SELECT lg_EVENT_LOG_ID FROM t_event_log WHERE str_TYPE_LOG IN (${liste(REFS)})`).split('\n').filter(Boolean));
const journal = (id) => q(`SELECT CONCAT_WS('|', lg_EVENT_LOG_ID, lg_USER_ID, typeLog, REPLACE(IFNULL(str_DETAIL, ''), '\n', ' / '))
  FROM t_event_log WHERE str_TYPE_LOG = ${sqlv(id)} ORDER BY dt_CREATED`)
  .split('\n').filter(Boolean).map((l) => l.split('|')).filter((l) => !JOURNAL_AVANT.has(l[0]));
const H0 = q('SELECT IFNULL(MAX(lg_ID), 0) FROM t_famille_history');
const historique = () => Number(q(`SELECT COUNT(*) FROM t_famille_history WHERE lg_FAMILLE_ID IN (${liste(PRODUITS)}) AND lg_ID > ${H0}`));
const maxMarqueur = () => Number(q('SELECT IFNULL(MAX(id), 0) FROM t_journal_mois_modifie'));
const M0 = maxMarqueur();
/* marqueurs de mois nes pendant un appel du test : releves autour de chaque appel, seuls supprimes a la fin */
const MARQUEURS_DU_TEST = [];
const ETRANGER = {}; /* produit ecrit par un autre que le test : ni remis, ni son historique supprime */
let marqueursInattendus = 0;
/* f ecrit au plus sur le produit p : marqueurs gardes seulement s'il y en a autant que de changements d'emplacement */
const relever = async (p, f) => {
  const m = maxMarqueur();
  const z0 = p ? zone(p) : null;
  const versions = PRODUITS.map(version);
  const r = await f();
  const nes = q(`SELECT id FROM t_journal_mois_modifie WHERE id > ${m} AND mois = '*'`).split('\n').filter(Boolean);
  const attendus = p && zone(p) !== z0 ? 1 : 0;
  if (nes.length === attendus) { nes.forEach((id) => MARQUEURS_DU_TEST.push(id)); } else { marqueursInattendus += nes.length; }
  PRODUITS.forEach((x, i) => { if (x !== p && version(x) !== versions[i]) { ETRANGER[x] = true; } });
  if (p && PRODUITS.includes(p)) { VU[p] = version(p); }
  return r;
};
/* colonnes que la route peut changer (et la version JPA) : remises a la fin, a l'octet pres */
const COLONNES = ['lg_ZONE_GEO_ID', 'int_COLISAGE', 'code_ean_fabriquant', 'version', 'str_CODE_GEO_ARTICLE', 'str_CODE_GEO_ARTICLE_RESERVE'];
const ORIGINE = {};
const SANS_DATE_ORIGINE = {};
const VERSION_ORIGINE = {};
const VU = {}; /* version laissee par le dernier appel du test */
let ecritureTentee = false;

(async () => {
  let cookie = '';
  const appel = async (corps, sansSession) => {
    ecritureTentee = true;
    const r = await relever(corps && PRODUITS.includes(corps.id) ? corps.id : null, async () => {
      const x = await fetch(API + 'v1/fichearticle/produit/update-lite-info', { method: 'POST',
        headers: Object.assign({ 'Content-Type': 'application/json' }, sansSession ? {} : { Cookie: cookie }),
        body: JSON.stringify(corps) });
      return { http: x.status, brut: await x.text() };
    });
    let j = null; try { j = JSON.parse(r.brut); } catch (e) { /* vide ou texte */ }
    return { http: r.http, brut: r.brut, j };
  };
  const lire = async (u) => {
    const r = await fetch(API + u, { headers: { Cookie: cookie } });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* texte */ }
    return { http: r.status, brut: t, j };
  };
  const connexion = async () => {
    const r = await fetch(API + 'v1/user/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: ENV_E2E.LOGIN, password: 'e2etest' }) });
    cookie = (r.headers.get('set-cookie') || '').split(';')[0];
    return r.json();
  };
  /* refus attendu : code, corps exact ; ligne entiere de chaque produit identique ; aucune trace nulle part */
  const refuse = async (nom, corps, http, msg) => {
    const avant = PRODUITS.map(ligne);
    const jAvant = REFS.map((p) => journal(p).length);
    const hAvant = historique();
    const mAvant = MARQUEURS_DU_TEST.length + marqueursInattendus;
    const r = await appel(corps);
    ok(nom + ' : HTTP ' + http + ', {success:false, msg}', r.http === http && r.j && r.j.success === false && r.j.msg === msg, r.http + ' ' + r.brut.slice(0, 200));
    /* chaque sous-condition lue une seule fois, et affichee telle qu'evaluee */
    const lignes = PRODUITS.map((p, i) => ligne(p) === avant[i]);
    const journaux = REFS.map((p, i) => journal(p).length - jAvant[i]);
    const hApres = historique();
    const mApres = MARQUEURS_DU_TEST.length + marqueursInattendus;
    ok(nom + ' : rien d\'écrit (lignes t_famille identiques, dt_UPDATED compris), ni journal, ni historique, ni marqueur de mois',
      lignes.every(Boolean) && journaux.every((d) => d === 0) && hApres === hAvant && mApres === mAvant,
      lignes.map((b) => (b ? '=' : '≠')).join('') + ' journal ' + journaux.join(',') + ' historique ' + hAvant + '→' + hApres
      + ' marqueurs ' + mAvant + '→' + mApres + ' (inattendus ' + marqueursInattendus + ')');
  };
  /* succes attendu : contrat inchange */
  const accepte = async (nom, corps) => {
    const r = await appel(corps);
    ok(nom + ' : 202 {success:true, conflits:[], msg:""}', r.http === 202 && r.j && r.j.success === true
      && Array.isArray(r.j.conflits) && r.j.conflits.length === 0 && r.j.msg === '', r.http + ' ' + r.brut.slice(0, 200));
    return r;
  };
  /* ligne de journal attendue : compte e2e, MODIFICATION_FICHE_PRODUIT, champs « avant -> apres » dans ce sens */
  const vusJournal = new Set();
  /* lignes nees depuis le dernier controle : 0 si champs est vide, sinon une seule, au nom du compte, de type
     MODIFICATION_FICHE_PRODUIT, dont le detail est exactement ces lignes « champ : avant -> apres » */
  const lignesAttendues = (nom, p, champs) => {
    const nouvelles = journal(p).filter((l) => !vusJournal.has(l[0]));
    nouvelles.forEach((l) => vusJournal.add(l[0]));
    const l = nouvelles[0];
    const detail = l ? l[3].split(' / ').filter(Boolean).sort().join(' / ') : '';
    const attendu = champs.map(([c, a, b]) => `${c} : avant ${a} → après ${b}`).sort().join(' / ');
    ok(nom + ' : ' + (champs.length ? 'une ligne de journal au nom du compte, MODIFICATION_FICHE_PRODUIT, ' + champs.map((c) => c[0]).join(' et ') : 'aucune ligne de journal'),
      champs.length === 0 ? nouvelles.length === 0
        : nouvelles.length === 1 && l[1] === USER && Number(l[2]) === T_FICHE && detail === attendu,
      JSON.stringify(nouvelles.map((x) => x.slice(1))) + ' attendu : ' + attendu);
  };
  /* rapprochement : base, liste de la fiche article web (identifiant et libelle), filtre par emplacement */
  const rapprocher = async (nom, p, z, ancienne) => {
    const l = await lire(`v1/produit-search/fiche?start=0&limit=20&produitId=${encodeURIComponent(p)}`);
    const x = l.j && Array.isArray(l.j.results) ? l.j.results.find((e) => e.lg_FAMILLE_ID === p) : null;
    let lecturesValides = l.http === 200 && !!x;
    const dans = async (zz) => {
      const f = await lire(`v1/produit-search/fiche?start=0&limit=50&search_value=${encodeURIComponent(cip(p))}&lg_ZONE_GEO_ID=${encodeURIComponent(zz)}`);
      if (!(f.http === 200 && f.j && Array.isArray(f.j.results))) { lecturesValides = false; return null; }
      return f.j.results.some((e) => e.lg_FAMILLE_ID === p);
    };
    const sousNouveau = await dans(z);
    const sousAncien = ancienne ? await dans(ancienne) : false;
    ok(nom + ' : emplacement identique en base, dans la liste de la fiche article (id et libellé), présent dans son filtre'
      + (ancienne ? ', absent du filtre de l\'ancien' : ''),
      lecturesValides && zone(p) === z && x.lg_ZONE_GEO_ID_REEL === z && x.lg_ZONE_GEO_ID === libelle(z) && sousNouveau === true && sousAncien === false,
      JSON.stringify({ lecturesValides, base: zone(p), attendu: z, liste: x && x.lg_ZONE_GEO_ID_REEL, libelle: x && x.lg_ZONE_GEO_ID, attenduLibelle: libelle(z), sousNouveau, sousAncien }));
  };
  const montant = (v) => (v === 'NULL' || v.trim() === '' ? '(vide)' : v);

  const avant = EMPREINTE();
  try {
    ok('Préconditions : 5 emplacements portant des produits, 3 produits, compte d\'essai avec un seul rôle',
      ZONES.length === 5 && PRODUITS.every(Boolean) && ROLES.length === 1, JSON.stringify({ zones: ZONES.length, produits: PRODUITS, roles: ROLES.length }));
    ok('Préconditions : aucune zone « ALL » ni inventée, aucun code géo d\'essai, aucun produit d\'essai en base',
      q(`SELECT (SELECT COUNT(*) FROM t_zone_geographique WHERE lg_ZONE_GEO_ID IN ('ALL', 'ZZE2E-D84-INCONNU'))
        + (SELECT COUNT(*) FROM t_famille WHERE str_CODE_GEO_ARTICLE IN ('${GEO}', '${GEO_R}') OR str_CODE_GEO_ARTICLE_RESERVE IN ('${GEO}', '${GEO_R}') OR lg_FAMILLE_ID = '${INCONNU}')`) === '0');
    if (res.some((r) => !r.c)) { throw new Error('préconditions non remplies : arrêt avant toute écriture'); }
    PRODUITS.forEach((p) => {
      SANS_DATE_ORIGINE[p] = ligneSansDate(p);
      VERSION_ORIGINE[p] = version(p);
      VU[p] = VERSION_ORIGINE[p];
      ORIGINE[p] = q(`SELECT CONCAT_WS(',', ${COLONNES.map(HEXC).join(', ')}) FROM t_famille WHERE lg_FAMILLE_ID = '${p}'`).split(',').map(deHex);
    });
    const [CO_A, CO_B, CO_C] = PRODUITS.map(colisage);
    const GEO_C = codesGeo(PC);

    /* ---------------- 84.1 : session, migration, droits */
    const s0 = await appel({ id: PA, rayonId: ZA }, true);
    ok('Sans session : 401', s0.http === 401, s0.http + ' ' + s0.brut.slice(0, 120));
    ok('Sans session : rien d\'écrit', ligneSansDate(PA) === SANS_DATE_ORIGINE[PA] && version(PA) === VERSION_ORIGINE[PA] && journal(PA).length === 0 && historique() === 0);
    ok('Migration : P_MAJ_EMPLACEMENT existe une seule fois, actif, type CUSTOMER',
      q(`SELECT CONCAT_WS('|', COUNT(*), SUM(str_STATUT = 'enable'), SUM(str_TYPE = 'CUSTOMER')) FROM t_privilege WHERE str_NAME = '${DROIT}'`) === '1|1|1',
      q(`SELECT CONCAT_WS('|', COUNT(*), SUM(str_STATUT = 'enable'), SUM(str_TYPE = 'CUSTOMER')) FROM t_privilege WHERE str_NAME = '${DROIT}'`));
    const liens = q(`SELECT CONCAT_WS('|', (SELECT COUNT(*) FROM t_role), COUNT(DISTINCT rp.lg_ROLE_ID), COUNT(*)) FROM t_role_privelege rp
      JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE p.str_NAME = '${DROIT}'`).split('|');
    ok('Migration : chaque rôle a P_MAJ_EMPLACEMENT, une seule fois (personne ne perd l\'accès)',
      Number(liens[0]) > 0 && liens[0] === liens[1] && liens[1] === liens[2], 'rôles ' + liens[0] + ', rôles liés ' + liens[1] + ', liens ' + liens[2]);
    const auth = await connexion();
    ok('Connexion de l\'application (v1/user/auth)', auth && auth.success === true, JSON.stringify(auth).slice(0, 150));
    const d1 = await lire('v1/user/droits');
    ok('GET v1/user/droits liste P_MAJ_EMPLACEMENT', d1.http === 200 && d1.j && Array.isArray(d1.j.droits) && d1.j.droits.includes(DROIT), d1.brut.slice(0, 120));

    /* ---------------- succes : contrat, ecriture, journal, rapprochement */
    await accepte('A vers un autre emplacement', { id: PA, rayonId: ZA });
    await rapprocher('A', PA, ZA, Z1);
    lignesAttendues('A', PA, [['Emplacement', libelle(Z1), libelle(ZA)]]);
    await accepte('A : même emplacement renvoyé', { id: PA, rayonId: ZA });
    ok('A : rien ne change', zone(PA) === ZA, zone(PA));
    lignesAttendues('A, même emplacement', PA, []);
    await accepte('B : emplacement et colisage 12 ensemble', { id: PB, rayonId: ZB, colisage: 12 });
    await rapprocher('B', PB, ZB, Z2);
    ok('B : colisage 12', colisage(PB) === '12', colisage(PB));
    lignesAttendues('B', PB, [['Emplacement', libelle(Z2), libelle(ZB)]].concat(CO_B === '12' ? [] : [['Colisage', montant(CO_B), '12']]));
    ok('Traces des déplacements A et B : exactement 2 marqueurs de mois et 2 lignes d\'historique (A et B ; A renvoyé au même emplacement : aucune écriture)',
      MARQUEURS_DU_TEST.length === 2 && historique() === 2, MARQUEURS_DU_TEST.length + ' marqueur(s), ' + historique() + ' ligne(s) d\'historique');
    await accepte('C : rayonId absent, colisage 6', { id: PC, colisage: 6 });
    ok('C : rayonId absent : emplacement inchangé, colisage 6', zone(PC) === Z3 && colisage(PC) === '6', zone(PC) + ' ' + colisage(PC));
    lignesAttendues('C', PC, CO_C === '6' ? [] : [['Colisage', montant(CO_C), '6']]);
    await accepte('C : rayonId vide, colisage 0 (efface)', { id: PC, rayonId: '', colisage: 0 });
    ok('C : rayonId vide : emplacement inchangé, colisage effacé', zone(PC) === Z3 && colisage(PC) === 'NULL', zone(PC) + ' ' + colisage(PC));
    lignesAttendues('C, colisage effacé', PC, [['Colisage', '6', '(vide)']]);
    await accepte('C : rayonId blanc', { id: PC, rayonId: '   ' });
    ok('C : rayonId blanc : emplacement inchangé', zone(PC) === Z3, zone(PC));
    lignesAttendues('C, rayonId blanc', PC, []);
    await rapprocher('C', PC, Z3);
    ok('C : aucun marqueur de mois (emplacement jamais changé)', MARQUEURS_DU_TEST.length === 2, MARQUEURS_DU_TEST.length);

    /* ---------------- 84.3 : emplacement inconnu (tous les champs envoyes avec) */
    const tout = { codeEanFabriquant: 'ZZE2E84', colisage: 7, codeGeoArticle: GEO, codeGeoReserve: GEO_R };
    await refuse('rayonId ALL avec EAN, colisage et codes géo', Object.assign({ id: PA, rayonId: 'ALL' }, tout), 400, MSG_400);
    await refuse('rayonId inventé avec EAN, colisage et codes géo', Object.assign({ id: PB, rayonId: 'ZZE2E-D84-INCONNU' }, tout), 400, MSG_400);
    await refuse('rayonId réel suivi d\'un espace (MariaDB le retrouverait)', Object.assign({ id: PC, rayonId: Z1 + ' ' }, tout), 400, MSG_400);
    await refuse('rayonId réel précédé d\'un espace', { id: PC, rayonId: ' ' + Z1, colisage: 5 }, 400, MSG_400);
    ok('Après les 400 : A, B et C toujours à leur emplacement (rien d\'effacé ni déplacé)', zone(PA) === ZA && zone(PB) === ZB && zone(PC) === Z3, zone(PA) + ' ' + zone(PB) + ' ' + zone(PC));

    /* ---------------- 84.2 : produit inconnu */
    await refuse('id inconnu avec rayonId et tous les champs', Object.assign({ id: INCONNU, rayonId: ZA }, tout), 404, MSG_404);
    await refuse('id inconnu, rayonId inconnu', { id: INCONNU, rayonId: 'ALL' }, 404, MSG_404);
    await refuse('id vide', { id: '', colisage: 4 }, 404, MSG_404);
    await refuse('id blanc', { id: ' ', rayonId: ZA }, 404, MSG_404);
    await refuse('id absent', { rayonId: ZA }, 404, MSG_404);

    /* ---------------- 84.1 : droit retire au role, reconnexion */
    droitRetire = true;
    ok('Droit retiré du rôle du compte (lien relevé au début, supprimé par son identifiant)', retirerDroit(), LIEN.length);
    await connexion();
    const d2 = await lire('v1/user/droits');
    ok('Droit retiré : v1/user/droits ne le liste plus', d2.http === 200 && d2.j && Array.isArray(d2.j.droits) && !d2.j.droits.includes(DROIT));
    await refuse('Sans le droit : rayonId connu et tous les champs', Object.assign({ id: PC, rayonId: Z1 }, tout), 403, MSG_403);
    await refuse('Sans le droit : rayonId inconnu', { id: PC, rayonId: 'ALL' }, 403, MSG_403);
    await refuse('Sans le droit : produit inconnu avec rayonId', { id: INCONNU, rayonId: Z1 }, 403, MSG_403);
    await refuse('Sans le droit : produit inconnu sans rayonId', { id: INCONNU, colisage: 2 }, 404, MSG_404);
    await accepte('Sans le droit, sans rayonId (comme la fiche article web : codes géo et colisage)', { id: PC, codeGeoArticle: GEO, codeGeoReserve: GEO_R, colisage: 24 });
    ok('Sans le droit, sans rayonId : codes géo et colisage écrits, emplacement inchangé',
      codesGeo(PC) === GEO + '|' + GEO_R && colisage(PC) === '24' && zone(PC) === Z3, codesGeo(PC) + ' ' + colisage(PC) + ' ' + zone(PC));
    const g = GEO_C.split('|');
    lignesAttendues('Sans le droit, sans rayonId', PC, [['Code géo', montant(g[0]), GEO], ['Code géo réserve', montant(g[1]), GEO_R], ['Colisage', '(vide)', '24']]);
    rendreDroit();
    await connexion();
    const d3 = await lire('v1/user/droits');
    ok('Droit remis : v1/user/droits le liste de nouveau', d3.j && Array.isArray(d3.j.droits) && d3.j.droits.includes(DROIT));
    ok('Aucune ligne de journal sous la référence du produit inconnu', journal(INCONNU).length === 0);
  } catch (e) {
    ok('Exception', false, e.stack);
  } finally {
    try { rendreDroit(); } catch (e) { ok('Droit du rôle remis', false, e.message); }
    if (ecritureTentee) {
      try {
        for (const p of PRODUITS.filter((x) => ORIGINE[x])) {
          if (version(p) === VERSION_ORIGINE[p]) { continue; } /* jamais ecrit */
          if (ETRANGER[p] || version(p) !== VU[p]) { ETRANGER[p] = true; ok('Remise de ' + p + ' : produit modifié par un autre que le test, non écrasé', false, version(p) + ' / ' + VU[p]); continue; }
          await relever(p, async () => q(`UPDATE t_famille SET ${COLONNES.map((c, i) => `${c} = ${sqlv(ORIGINE[p][i])}`).join(', ')} WHERE lg_FAMILLE_ID = '${p}' AND version = ${VU[p]}`));
        }
        const nes = REFS.flatMap((r) => journal(r)).filter((l) => l[1] === USER && Number(l[2]) === T_FICHE).map((l) => l[0]);
        if (nes.length) { q(`DELETE FROM t_event_log WHERE lg_EVENT_LOG_ID IN (${liste(nes)})`); }
        const remis = PRODUITS.filter((x) => !ETRANGER[x]);
        if (remis.length) { q(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN (${liste(remis)}) AND lg_ID > ${H0}`); }
        if (MARQUEURS_DU_TEST.length) { q(`DELETE FROM t_journal_mois_modifie WHERE id IN (${MARQUEURS_DU_TEST.join(', ')}) AND mois = '*'`); }
      } catch (e) { ok('Remise des produits et des traces', false, e.message); }
      ok('Bilan : produits remis tels quels (toutes les colonnes de t_famille sauf dt_UPDATED, à l\'octet près)',
        PRODUITS.every((p) => !SANS_DATE_ORIGINE[p] || ligneSansDate(p) === SANS_DATE_ORIGINE[p]));
      ok('Bilan : aucune ligne de journal, d\'historique ni marqueur de mois du test restants',
        REFS.every((r) => journal(r).length === 0) && historique() === 0
        && q(`SELECT COUNT(*) FROM t_journal_mois_modifie WHERE id IN (${MARQUEURS_DU_TEST.concat([0]).join(', ')})`) === '0',
        historique() + ' / ' + MARQUEURS_DU_TEST.length);
      const autres = q(`SELECT COUNT(*) FROM t_famille WHERE dt_UPDATED >= '${DEBUT}' AND lg_FAMILLE_ID NOT IN (${liste(PRODUITS)})`);
      ok('Bilan : aucun autre produit écrit pendant le test', autres === '0', autres);
      const etrangers = q(`SELECT COUNT(*) FROM t_journal_mois_modifie WHERE id > ${M0}`);
      ok('Bilan : aucun marqueur de mois ni écriture étrangers au test pendant le test (sinon : activité parallèle, rejouer seul)',
        etrangers === '0' && marqueursInattendus === 0 && Object.keys(ETRANGER).length === 0, etrangers + ' / ' + marqueursInattendus + ' / ' + Object.keys(ETRANGER));
    }
    const apres = EMPREINTE();
    ok('Bilan : t_role_privelege, t_privilege, t_zone_geographique identiques avant / après (CHECKSUM)', apres === avant, avant + ' / ' + apres);
    const nok = res.filter((r) => !r.c).length;
    console.log(`\n${res.length - nok}/${res.length} contrôles au vert`);
    process.exit(nok ? 1 : 0);
  }
})();
