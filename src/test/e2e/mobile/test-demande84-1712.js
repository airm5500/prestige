/* DEMANDE 84 (equipe mobile, 17/12) : POST v1/fichearticle/produit/update-lite-info (mise a jour de l'emplacement,
 * Prestige Mobile 5.12.0 « Par emplacement », un appel par produit).
 *
 * Ce que le test etablit, par la route de l'application avec une vraie session (v1/user/auth, compte e2e) :
 *  84.1 droit :
 *    - sans session : 401, rien d'ecrit ;
 *    - migration V8.8.9 : P_MAJ_EMPLACEMENT existe (actif) et TOUS les roles l'ont (personne ne perd l'acces) ;
 *      GET v1/user/droits le liste ;
 *    - droit retire au role du compte (puis reconnexion) : rayonId fourni -> 403
 *      {success:false, msg:"Vous n'avez pas le droit de modifier l'emplacement des produits."}, rien d'ecrit (pas
 *      meme le colisage envoye avec), aucune ligne de journal ; v1/user/droits ne le liste plus ; sans rayonId (ce
 *      qu'envoie la fiche article web : codes geo, colisage) -> 202 comme avant ;
 *  84.2 produit inconnu (id inconnu, vide, absent) : 404 {success:false, msg:"Ce produit n'existe plus."}, sans
 *    ecriture ni journal (avant : 500) ;
 *  84.3 rayonId fourni mais inconnu (ALL, identifiant invente) : 400 {success:false, msg:"Emplacement inconnu."}, rien
 *    d'ecrit, ni l'EAN fabricant ni le colisage envoyes avec (avant : 202 et emplacement vide) ; rayonId absent, vide
 *    ou blanc : emplacement inchange ;
 *  contrat de succes inchange : 202 {success:true, conflits:[], msg:""} ; une ligne MODIFICATION_FICHE_PRODUIT au nom
 *    du compte quand l'emplacement ou le colisage change, aucune quand rien ne change ;
 *  rapprochement : emplacement identique entre la base (t_famille.lg_ZONE_GEO_ID), la liste de la fiche article web
 *    (v1/produit-search/fiche : lg_ZONE_GEO_ID_REEL et libelle) et son filtre par emplacement, et le detail du journal ;
 *  jeu varie : 3 produits de 3 emplacements differents, deplacements vers 2 autres emplacements, colisage 6, 12, 0
 *    (efface), rayonId identique a l'actuel (aucune trace), appels refuses melant plusieurs champs.
 * Declencheurs de t_famille : chaque ecriture date dt_UPDATED (NOW), ajoute une ligne t_famille_history et, si
 * l'emplacement change, un marqueur « * » dans t_journal_mois_modifie. Un refus ne laisse donc AUCUNE de ces traces
 * (ligne t_famille entiere, dt_UPDATED compris, identique) ; un deplacement en laisse exactement une de chaque.
 * Bilan : produits remis (toutes les colonnes sauf dt_UPDATED, que le declencheur repose a NOW), lignes de journal,
 * d'historique et marqueurs du test supprimes, droit du role remis ; CHECKSUM de t_role_privelege, t_privilege et
 * t_zone_geographique identiques avant / apres ; aucun autre produit ecrit pendant le test (dt_UPDATED).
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
const sqlv = (v) => (v === null || v === 'NULL' ? 'NULL' : `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "''")}'`);
const DROIT = 'P_MAJ_EMPLACEMENT';
const MSG_403 = "Vous n'avez pas le droit de modifier l'emplacement des produits.";
const MSG_404 = "Ce produit n'existe plus.";
const MSG_400 = 'Emplacement inconnu.';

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
const ROLE = q(`SELECT ru.lg_ROLE_ID FROM t_role_user ru WHERE ru.lg_USER_ID = '${USER}' LIMIT 1`);
const PRIV = q(`SELECT lg_PRIVELEGE_ID FROM t_privilege WHERE str_NAME = '${DROIT}' AND str_STATUT = 'enable'`);
const LIEN = q(`SELECT CONCAT_WS('|', lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, IFNULL(dt_CREATED, 'NULL'), IFNULL(dt_UPDATED, 'NULL'))
  FROM t_role_privelege WHERE lg_ROLE_ID = '${ROLE}' AND lg_PRIVILEGE_ID = '${PRIV || '-'}'`).split('\n').filter(Boolean).map((l) => l.split('|'));
let droitRetire = false;
const rendreDroit = () => {
  if (!droitRetire) { return; }
  q('START TRANSACTION; ' + `DELETE FROM t_role_privelege WHERE lg_ROLE_ID = '${ROLE}' AND lg_PRIVILEGE_ID = '${PRIV}'; `
    + LIEN.map(([id, r, p, c, u]) => `INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES (${sqlv(id)}, ${sqlv(r)}, ${sqlv(p)}, ${sqlv(c)}, ${sqlv(u)}); `).join('')
    + 'COMMIT;');
  droitRetire = false;
};

/* 5 emplacements distincts portant des produits actifs ; 3 produits (un par emplacement) ; 2 emplacements cibles */
const ZONES = q(`SELECT z.lg_ZONE_GEO_ID FROM t_zone_geographique z WHERE z.lg_ZONE_GEO_ID <> 'ALL'
  AND z.str_LIBELLEE IS NOT NULL AND z.str_LIBELLEE <> ''
  AND (SELECT COUNT(*) FROM t_famille f WHERE f.lg_ZONE_GEO_ID = z.lg_ZONE_GEO_ID AND f.str_STATUT = 'enable') >= 2
  AND (SELECT COUNT(*) FROM t_zone_geographique z2 WHERE z2.str_LIBELLEE = z.str_LIBELLEE) = 1
  ORDER BY z.lg_ZONE_GEO_ID LIMIT 5`).split('\n').filter(Boolean);
const PRODUITS = ZONES.slice(0, 3).map((z) => q(`SELECT lg_FAMILLE_ID FROM t_famille WHERE lg_ZONE_GEO_ID = '${z}' AND str_STATUT = 'enable'
  AND int_CIP IS NOT NULL AND int_CIP <> '' ORDER BY lg_FAMILLE_ID LIMIT 1`));
const [Z1, Z2, Z3, ZA, ZB] = ZONES;
const [PA, PB, PC] = PRODUITS;
const ligne = (id) => q(`SELECT * FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
/* ligne sans dt_UPDATED (repose a NOW par le declencheur a chaque UPDATE, meme de remise en etat) */
const COLS_SANS_DATE = q(`SELECT GROUP_CONCAT(CONCAT('IFNULL(', COLUMN_NAME, ', ''NULL'')') ORDER BY ORDINAL_POSITION SEPARATOR ', ')
  FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 't_famille' AND COLUMN_NAME <> 'dt_UPDATED'`);
const ligneSansDate = (id) => q(`SELECT CONCAT_WS('|', ${COLS_SANS_DATE}) FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const historique = () => Number(q(`SELECT COUNT(*) FROM t_famille_history WHERE lg_FAMILLE_ID IN ('${PRODUITS.join("','")}') AND dt_CREATED >= '${DEBUT}'`));
const MARQUE0 = q('SELECT IFNULL(MAX(id), 0) FROM t_journal_mois_modifie');
const marqueurs = () => Number(q(`SELECT COUNT(*) FROM t_journal_mois_modifie WHERE id > ${MARQUE0}`));
const zone = (id) => q(`SELECT IFNULL(lg_ZONE_GEO_ID, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const colisage = (id) => q(`SELECT IFNULL(int_COLISAGE, 'NULL') FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const libelle = (z) => q(`SELECT str_LIBELLEE FROM t_zone_geographique WHERE lg_ZONE_GEO_ID = '${z}'`);
const cip = (id) => q(`SELECT int_CIP FROM t_famille WHERE lg_FAMILLE_ID = '${id}'`);
const journal = (id) => q(`SELECT CONCAT_WS('|', lg_EVENT_LOG_ID, lg_USER_ID, typeLog, REPLACE(IFNULL(str_DETAIL, ''), '\n', ' / '))
  FROM t_event_log WHERE str_TYPE_LOG = '${id}' AND dt_CREATED >= '${DEBUT}' ORDER BY dt_CREATED`)
  .split('\n').filter(Boolean).map((l) => l.split('|'));
const DEBUT = q('SELECT NOW() - INTERVAL 1 SECOND');
/* colonnes que la route peut changer, et ce que JPA touche en ecrivant : remises a la fin */
const COLONNES = ['lg_ZONE_GEO_ID', 'int_COLISAGE', 'code_ean_fabriquant', 'version', 'dt_UPDATED', 'str_CODE_GEO_ARTICLE', 'str_CODE_GEO_ARTICLE_RESERVE'];
const ORIGINE = {};
const ETAT_ORIGINE = {};
const SANS_DATE_ORIGINE = {};

(async () => {
  let cookie = '';
  const appel = async (corps, sansSession) => {
    const r = await fetch(API + 'v1/fichearticle/produit/update-lite-info', { method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, sansSession ? {} : { Cookie: cookie }),
      body: JSON.stringify(corps) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* vide ou texte */ }
    return { http: r.status, brut: t, j };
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
  /* refus attendu : code, corps exact, ligne entiere de chaque produit identique, aucune ligne de journal */
  const refuse = async (nom, corps, http, msg) => {
    const avant = PRODUITS.map(ligne);
    const jAvant = PRODUITS.map((p) => journal(p).length);
    const hAvant = historique();
    const mAvant = marqueurs();
    const r = await appel(corps);
    ok(nom + ' : HTTP ' + http + ', {success:false, msg}', r.http === http && r.j && r.j.success === false && r.j.msg === msg, r.http + ' ' + r.brut.slice(0, 200));
    ok(nom + ' : rien d\'écrit (lignes t_famille identiques, dt_UPDATED compris), ni journal, ni historique, ni marqueur de mois',
      PRODUITS.every((p, i) => ligne(p) === avant[i]) && PRODUITS.every((p, i) => journal(p).length === jAvant[i])
      && historique() === hAvant && marqueurs() === mAvant,
      PRODUITS.map((p, i) => (ligne(p) === avant[i] ? '=' : '≠') + journal(p).length + '/' + jAvant[i]).join(' ')
      + ' historique ' + hAvant + '→' + historique() + ' marqueurs ' + mAvant + '→' + marqueurs());
  };
  /* succes attendu : contrat inchange */
  const accepte = async (nom, corps) => {
    const r = await appel(corps);
    ok(nom + ' : 202 {success:true, conflits:[], msg:""}', r.http === 202 && r.j && r.j.success === true
      && Array.isArray(r.j.conflits) && r.j.conflits.length === 0 && r.j.msg === '', r.http + ' ' + r.brut.slice(0, 200));
    return r;
  };
  /* rapprochement : base, liste de la fiche article web (identifiant et libelle), filtre par emplacement */
  const rapprocher = async (nom, p, z) => {
    const l = await lire(`v1/produit-search/fiche?start=0&limit=20&produitId=${encodeURIComponent(p)}`);
    const x = l.j && Array.isArray(l.j.results) ? l.j.results.find((e) => e.lg_FAMILLE_ID === p) : null;
    const f = await lire(`v1/produit-search/fiche?start=0&limit=50&search_value=${encodeURIComponent(cip(p))}&lg_ZONE_GEO_ID=${encodeURIComponent(z)}`);
    const dansFiltre = !!(f.j && Array.isArray(f.j.results) && f.j.results.some((e) => e.lg_FAMILLE_ID === p));
    ok(nom + ' : emplacement identique en base, dans la liste de la fiche article (id et libellé) et dans son filtre',
      zone(p) === z && x && x.lg_ZONE_GEO_ID_REEL === z && x.lg_ZONE_GEO_ID === libelle(z) && dansFiltre,
      JSON.stringify({ base: zone(p), attendu: z, liste: x && x.lg_ZONE_GEO_ID_REEL, libelle: x && x.lg_ZONE_GEO_ID, attenduLibelle: libelle(z), dansFiltre }));
  };

  const avant = EMPREINTE();
  try {
    ok('Préconditions : 5 emplacements portant des produits, 3 produits, rôle du compte d\'essai',
      ZONES.length === 5 && PRODUITS.every(Boolean) && !!ROLE, JSON.stringify({ zones: ZONES.length, produits: PRODUITS, role: ROLE }));
    ok('Préconditions : aucune zone géographique « ALL » ni « ZZE2E-D84 » en base',
      q("SELECT COUNT(*) FROM t_zone_geographique WHERE lg_ZONE_GEO_ID IN ('ALL', 'ZZE2E-D84-INCONNU')") === '0');
    if (res.some((r) => !r.c)) { throw new Error('préconditions non remplies : arrêt avant toute écriture'); }
    PRODUITS.forEach((p) => {
      ETAT_ORIGINE[p] = ligne(p);
      SANS_DATE_ORIGINE[p] = ligneSansDate(p);
      ORIGINE[p] = q(`SELECT CONCAT_WS('\t', ${COLONNES.map((c) => `IFNULL(${c}, 'NULL')`).join(', ')}) FROM t_famille WHERE lg_FAMILLE_ID = '${p}'`).split('\t');
    });

    /* ---------------- 84.1 : session, migration, droits */
    const s0 = await appel({ id: PA, rayonId: ZA }, true);
    ok('Sans session : 401', s0.http === 401, s0.http + ' ' + s0.brut.slice(0, 120));
    ok('Sans session : rien d\'écrit', ligne(PA) === ETAT_ORIGINE[PA] && journal(PA).length === 0 && historique() === 0 && marqueurs() === 0);
    ok('Migration : P_MAJ_EMPLACEMENT existe et est actif', !!PRIV);
    const sansDroit = q(`SELECT COUNT(*) FROM t_role r WHERE NOT EXISTS (SELECT 1 FROM t_role_privelege rp JOIN t_privilege p
      ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID WHERE rp.lg_ROLE_ID = r.lg_ROLE_ID AND p.str_NAME = '${DROIT}')`);
    ok('Migration : tous les rôles ont P_MAJ_EMPLACEMENT (personne ne perd l\'accès)', sansDroit === '0' && Number(q('SELECT COUNT(*) FROM t_role')) > 0, sansDroit + ' rôle(s) sans le droit');
    const auth = await connexion();
    ok('Connexion de l\'application (v1/user/auth)', auth && auth.success === true, JSON.stringify(auth).slice(0, 150));
    const d1 = await lire('v1/user/droits');
    ok('GET v1/user/droits liste P_MAJ_EMPLACEMENT', d1.http === 200 && d1.j && Array.isArray(d1.j.droits) && d1.j.droits.includes(DROIT), d1.brut.slice(0, 120));

    /* ---------------- succes : contrat, ecriture, journal, rapprochement */
    await accepte('A vers un autre emplacement', { id: PA, rayonId: ZA });
    await rapprocher('A', PA, ZA);
    const jA = journal(PA);
    ok('A : une ligne MODIFICATION_FICHE_PRODUIT au nom du compte, détail « Emplacement » de l\'ancien au nouveau libellé',
      jA.length === 1 && jA[0][1] === USER && Number(jA[0][2]) === T_FICHE && jA[0][3].includes('Emplacement')
      && jA[0][3].includes(libelle(Z1)) && jA[0][3].includes(libelle(ZA)), JSON.stringify(jA));
    await accepte('A : même emplacement renvoyé', { id: PA, rayonId: ZA });
    ok('A : rien ne change, aucune nouvelle ligne de journal', zone(PA) === ZA && journal(PA).length === 1, journal(PA).length);
    await accepte('B : emplacement et colisage 12 ensemble', { id: PB, rayonId: ZB, colisage: 12 });
    await rapprocher('B', PB, ZB);
    ok('B : colisage 12, une ligne de journal (emplacement et colisage)', colisage(PB) === '12' && journal(PB).length === 1
      && journal(PB)[0][3].includes('Colisage') && journal(PB)[0][3].includes('Emplacement'), colisage(PB) + ' ' + JSON.stringify(journal(PB)));
    ok('Traces des déplacements A et B : exactement 2 marqueurs de mois et 2 lignes d\'historique (A et B ; A renvoyé au même emplacement : aucune écriture)',
      marqueurs() === 2 && historique() === 2, marqueurs() + ' marqueur(s), ' + historique() + ' ligne(s) d\'historique');
    await accepte('C : rayonId absent, colisage 6', { id: PC, colisage: 6 });
    ok('C : rayonId absent : emplacement inchangé, colisage 6', zone(PC) === Z3 && colisage(PC) === '6', zone(PC) + ' ' + colisage(PC));
    await accepte('C : rayonId vide, colisage 0 (efface)', { id: PC, rayonId: '', colisage: 0 });
    ok('C : rayonId vide : emplacement inchangé, colisage effacé', zone(PC) === Z3 && colisage(PC) === 'NULL', zone(PC) + ' ' + colisage(PC));
    await accepte('C : rayonId blanc', { id: PC, rayonId: '   ' });
    ok('C : rayonId blanc : emplacement inchangé', zone(PC) === Z3, zone(PC));
    await rapprocher('C', PC, Z3);

    /* ---------------- 84.3 : emplacement inconnu */
    await refuse('rayonId ALL avec EAN et colisage', { id: PA, rayonId: 'ALL', codeEanFabriquant: 'ZZE2E84', colisage: 7 }, 400, MSG_400);
    await refuse('rayonId inventé avec colisage', { id: PB, rayonId: 'ZZE2E-D84-INCONNU', colisage: 3 }, 400, MSG_400);
    ok('Après les 400 : A et B toujours à leur emplacement (rien d\'effacé)', zone(PA) === ZA && zone(PB) === ZB, zone(PA) + ' ' + zone(PB));

    /* ---------------- 84.2 : produit inconnu */
    await refuse('id inconnu avec rayonId', { id: 'ZZE2E-D84-PRODUIT', rayonId: ZA }, 404, MSG_404);
    await refuse('id inconnu, rayonId inconnu', { id: 'ZZE2E-D84-PRODUIT', rayonId: 'ALL' }, 404, MSG_404);
    await refuse('id vide', { id: '', colisage: 4 }, 404, MSG_404);
    await refuse('id absent', { rayonId: ZA }, 404, MSG_404);

    /* ---------------- 84.1 : droit retire au role, reconnexion */
    droitRetire = true;
    q(`DELETE FROM t_role_privelege WHERE lg_ROLE_ID = '${ROLE}' AND lg_PRIVILEGE_ID = '${PRIV}'`);
    await connexion();
    const d2 = await lire('v1/user/droits');
    ok('Droit retiré : v1/user/droits ne le liste plus', d2.http === 200 && d2.j && Array.isArray(d2.j.droits) && !d2.j.droits.includes(DROIT));
    await refuse('Sans le droit : rayonId connu et colisage', { id: PC, rayonId: Z1, colisage: 9 }, 403, MSG_403);
    await refuse('Sans le droit : rayonId inconnu', { id: PC, rayonId: 'ALL' }, 403, MSG_403);
    await refuse('Sans le droit : produit inconnu avec rayonId', { id: 'ZZE2E-D84-PRODUIT', rayonId: Z1 }, 403, MSG_403);
    await refuse('Sans le droit : produit inconnu sans rayonId', { id: 'ZZE2E-D84-PRODUIT', colisage: 2 }, 404, MSG_404);
    await accepte('Sans le droit, sans rayonId (fiche article web : codes géo et colisage)', { id: PC, colisage: 24 });
    ok('Sans le droit, sans rayonId : colisage écrit, emplacement inchangé', colisage(PC) === '24' && zone(PC) === Z3, colisage(PC) + ' ' + zone(PC));
    rendreDroit();
    await connexion();
    const d3 = await lire('v1/user/droits');
    ok('Droit remis : v1/user/droits le liste de nouveau', d3.j && Array.isArray(d3.j.droits) && d3.j.droits.includes(DROIT));
  } catch (e) {
    ok('Exception', false, e.stack);
  } finally {
    try { rendreDroit(); } catch (e) { ok('Droit du rôle remis', false, e.message); }
    try {
      PRODUITS.filter((p) => ORIGINE[p]).forEach((p) => {
        q(`UPDATE t_famille SET ${COLONNES.map((c, i) => `${c} = ${sqlv(ORIGINE[p][i])}`).join(', ')} WHERE lg_FAMILLE_ID = '${p}'`);
        q(`DELETE FROM t_event_log WHERE str_TYPE_LOG = '${p}' AND dt_CREATED >= '${DEBUT}' AND lg_USER_ID = '${USER}' AND typeLog = ${T_FICHE}`);
      });
      /* lignes d'historique et marqueurs de mois poses par le declencheur pendant le test (ecritures et remise) */
      q(`DELETE FROM t_famille_history WHERE lg_FAMILLE_ID IN ('${PRODUITS.join("','")}') AND dt_CREATED >= '${DEBUT}'`);
      q(`DELETE FROM t_journal_mois_modifie WHERE id > ${MARQUE0} AND mois = '*' AND dt_MODIF >= '${DEBUT}'`);
    } catch (e) { ok('Remise des produits', false, e.message); }
    ok('Bilan : produits remis tels quels (toutes les colonnes de t_famille sauf dt_UPDATED)', PRODUITS.every((p) => !SANS_DATE_ORIGINE[p] || ligneSansDate(p) === SANS_DATE_ORIGINE[p]));
    ok('Bilan : aucune ligne de journal, d\'historique ni marqueur de mois du test restants', PRODUITS.every((p) => journal(p).length === 0) && historique() === 0 && marqueurs() === 0,
      historique() + ' / ' + marqueurs());
    const autres = q(`SELECT COUNT(*) FROM t_famille WHERE dt_UPDATED >= '${DEBUT}' AND lg_FAMILLE_ID NOT IN ('${PRODUITS.join("','")}')`);
    ok('Bilan : aucun autre produit écrit pendant le test', autres === '0', autres);
    const apres = EMPREINTE();
    ok('Bilan : t_famille, t_role_privelege, t_privilege, t_zone_geographique identiques avant / après (CHECKSUM)', apres === avant, avant + ' / ' + apres);
    const nok = res.filter((r) => !r.c).length;
    console.log(`\n${res.length - nok}/${res.length} contrôles au vert`);
    process.exit(nok ? 1 : 0);
  }
})();
