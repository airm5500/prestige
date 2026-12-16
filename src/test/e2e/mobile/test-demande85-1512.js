/* DEMANDE 85 (Prestige Inventaire V3 5.3.0, 15/12) : commentaire de ligne dans les routes de lecture de l'application.
 *
 * Les sept routes GET v1/ws/inventaires/details, detailsUntouchedRayon, detailsTouchedRayon, detailsAll,
 * detailsAllUntouched, detailsAllTouched, detailsAllEcarts rendent, sur CHAQUE ligne, le commentaire sous la cle
 * str_COMMENTAIRE (chaine, "" sans commentaire, jamais null, jamais masque par les droits), lu dans la meme requete.
 * Ce que le test etablit, par les routes de l'application avec une vraie session (v1/user/auth) :
 *  - jeu varie, ecrit par la route d'ecriture de l'application (POST v1/inventaire/ligne/commentaire) : sans
 *    commentaire, commentaire court, 300 caracteres (ramenes a 255), accents, emojis (retires : base en utf8 sur 3
 *    octets ; avant, erreur 500), emojis seuls (400, commentaire existant garde), retours a la ligne et tabulations
 *    (ramenes a une ligne), commentaire efface ; lignes comptees (quantite 0, 1, 7) et non comptees, avec et sans ecart ;
 *  - inventaire cloture (statut is_Closed pose en base le temps du test : la cloture reelle toucherait le stock) :
 *    commentaire toujours lu, ecriture refusee (409) et commentaire inchange ;
 *  - rapprochement ligne par ligne : str_COMMENTAIRE identique entre les sept routes, v1/inventaire/detail (et son
 *    filtre « Commentées ») et la base, sans et avec page / maxResult (pages de 3 lignes recollees = liste entiere) ;
 *    chaque route rend exactement ses lignes (rayon, comptees, non comptees, ecarts), quantites = base ;
 *  - compte sans P_INVENTAIRE_VOIR_STOCK_THEORIQUE / P_INVENTAIRE_VOIR_DEJA_COMPTE : quantiteInitiale et
 *    quantiteSaisie absents, str_COMMENTAIRE present et identique ;
 *  - (COMPTEUR_SQL=http://127.0.0.1:<port>, relais src/test/e2e/outils/compteur-sql.js devant la base du domaine)
 *    nombre de requetes SQL par lecture, mesure sur l'ancien code (15/12) : 2 sur t_inventaire_famille (la ligne et
 *    ses auteurs) et 5 en tout ; page vide : 1 et 4.
 * Bilan : inventaires du test (libelle ZZE2E-D85-*) supprimes par la route de l'ecran, droits du role remis ; stock,
 * articles, droits et tables d'inventaire identiques (CHECKSUM avant / apres).
 * Lancement seul : node src/test/e2e/mobile/test-demande85-1512.js
 */
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');
const res = [];
function ok(n, c, d) { res.push({ n, c: !!c }); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 400) + ']' : '')); }
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', ENV_E2E.BASE, '-sN', '-e', s], { encoding: 'utf8', maxBuffer: 64 << 20 }).replace(/\r/g, '').trim();
const API = (process.env.BASE || 'http://localhost:8080/prestige') + '/api/';
const COMPTEUR = process.env.COMPTEUR_SQL || '';
const REQUETES_PAR_PAGE = Number(process.env.REQUETES_PAR_PAGE || 2);
const REQUETES_EN_TOUT = Number(process.env.REQUETES_EN_TOUT || 5);
const sqlv = (v) => (v === 'NULL' ? 'NULL' : `'${String(v).replace(/'/g, "''")}'`);
const MARQUE = 'ZZE2E-D85-';
const EMPREINTE = () => q('CHECKSUM TABLE t_famille_stock, t_famille, t_role_privelege, t_inventaire, t_inventaire_famille')
  .split('\n').map((l) => l.split('\t')[1]).join(',');
const INV_DROITS = ['P_INVENTAIRE_VOIR_STOCK_THEORIQUE', 'P_INVENTAIRE_VOIR_DEJA_COMPTE'];
/* cles des lignes avant la demande 85 (DetailInventaireDTO, demandes 50 et 75) ; les valeurs nulles sont omises */
const CLES_CONNUES = ['id', 'produitName', 'produitCip', 'produitPrixAchat', 'produitPrixUni', 'quantiteInitiale', 'quantiteSaisie',
  'dtUpdated', 'boolInventaire', 'auteurId', 'auteurLogin', 'auteurNom'];
const clesVues = new Set();

/* commentaire en base, octets exacts (HEX), "" si NULL */
const commentairesBase = (inv) => {
  const o = {};
  q(`SELECT CONCAT(lg_INVENTAIRE_FAMILLE_ID, '|', HEX(IFNULL(str_COMMENTAIRE, ''))) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = '${inv}'`)
    .split('\n').filter(Boolean).forEach((l) => { const [id, h] = l.split('|'); o[id] = Buffer.from(h, 'hex').toString('utf8'); });
  return o;
};

const ROLE = q(`SELECT ru.lg_ROLE_ID FROM t_user u JOIN t_role_user ru ON ru.lg_USER_ID = u.lg_USER_ID WHERE u.str_LOGIN = '${ENV_E2E.LOGIN}' LIMIT 1`);
const DROITS_ROLE = q(`SELECT CONCAT_WS('|', rp.lg_ROLE_PRIVILEGE, rp.lg_ROLE_ID, rp.lg_PRIVILEGE_ID, IFNULL(rp.dt_CREATED, 'NULL'), IFNULL(rp.dt_UPDATED, 'NULL'), p.str_NAME)
  FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
  WHERE rp.lg_ROLE_ID = '${ROLE}' AND p.str_NAME IN ('${INV_DROITS.join("','")}')`).split('\n').filter(Boolean).map((l) => l.split('|'));
let droitsTouches = false;
const retirer = (noms) => { droitsTouches = true; q(`DELETE rp FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
  WHERE rp.lg_ROLE_ID = '${ROLE}' AND p.str_NAME IN ('${noms.join("','")}')`); };
/* droits du role remis tels quels, en une seule transaction, et seulement s'ils ont ete touches */
const rendreDroits = () => {
  if (!droitsTouches) { return; }
  q('START TRANSACTION; ' + `DELETE rp FROM t_role_privelege rp JOIN t_privilege p ON p.lg_PRIVELEGE_ID = rp.lg_PRIVILEGE_ID
    WHERE rp.lg_ROLE_ID = '${ROLE}' AND p.str_NAME IN ('${INV_DROITS.join("','")}'); `
    + DROITS_ROLE.map(([id, r, p, c, u]) => `INSERT INTO t_role_privelege (lg_ROLE_PRIVILEGE, lg_ROLE_ID, lg_PRIVILEGE_ID, dt_CREATED, dt_UPDATED) VALUES (${sqlv(id)}, ${sqlv(r)}, ${sqlv(p)}, ${sqlv(c)}, ${sqlv(u)}); `).join('')
    + 'COMMIT;');
  droitsTouches = false;
};

/* 14 produits actifs de 2 rayons (7 + 7) et 4 autres, avec une ligne de stock a l'emplacement du compte d'essai */
const EMP = q(`SELECT lg_EMPLACEMENT_ID FROM t_user WHERE str_LOGIN = '${ENV_E2E.LOGIN}'`);
const CANDIDATS = q(`SELECT CONCAT_WS('|', f.lg_FAMILLE_ID, f.lg_ZONE_GEO_ID) FROM t_famille f
  JOIN t_famille_stock s ON s.lg_FAMILLE_ID = f.lg_FAMILLE_ID AND s.lg_EMPLACEMENT_ID = '${EMP}'
  WHERE f.str_STATUT = 'enable' AND f.lg_ZONE_GEO_ID IS NOT NULL
  AND f.lg_ZONE_GEO_ID IN (SELECT z FROM (SELECT f2.lg_ZONE_GEO_ID z FROM t_famille f2 JOIN t_famille_stock s2 ON s2.lg_FAMILLE_ID = f2.lg_FAMILLE_ID AND s2.lg_EMPLACEMENT_ID = '${EMP}'
    WHERE f2.str_STATUT = 'enable' GROUP BY f2.lg_ZONE_GEO_ID HAVING COUNT(*) >= 9 ORDER BY f2.lg_ZONE_GEO_ID LIMIT 2) zz)
  ORDER BY f.lg_ZONE_GEO_ID, f.lg_FAMILLE_ID`).split('\n').filter(Boolean).map((l) => l.split('|'));
const ZONES = [...new Set(CANDIDATS.map((c) => c[1]))];
const PROD_A = ZONES.flatMap((z) => CANDIDATS.filter((c) => c[1] === z).slice(0, 7).map((c) => c[0]));
const PROD_B = ZONES.flatMap((z) => CANDIDATS.filter((c) => c[1] === z).slice(7, 9).map((c) => c[0]));

const LONG300 = 'Carton ouvert au déballage, ' + 'x'.repeat(272); // 300 caracteres : ramene a 255
const EMOJIS = 'Périmé 😀 — lot n°3 ✓ « à revoir » ñ ç Œ 🧪';
const EMOJIS_GARDE = 'Périmé — lot n°3 ✓ « à revoir » ñ ç Œ'; // emojis retires (4 octets), le reste intact
const PILE255 = '😀é'.repeat(127) + 'z'; // 255 points de code dont 127 emojis
const PILE255_GARDE = 'é '.repeat(126) + 'éz';

(async () => {
  let cookie = '';
  const appel = async (u, m, corps) => {
    const r = await fetch(API + u, { method: m || 'GET', headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: corps === undefined ? undefined : JSON.stringify(corps) });
    const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* vide ou texte */ }
    return { http: r.status, brut: t, j };
  };
  const connexion = async () => {
    const r = await fetch(API + 'v1/user/auth', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: ENV_E2E.LOGIN, password: 'e2etest' }) });
    cookie = (r.headers.get('set-cookie') || '').split(';')[0];
    return r.json();
  };
  const compte = async () => (await (await fetch(COMPTEUR + '/compte?motif=t_inventaire_famille')).json());
  const crees = [];
  const avant = EMPREINTE();
  try {
    ok('Préconditions : 2 rayons de 9 produits au moins à l\'emplacement du compte d\'essai, droits d\'inventaire du rôle',
      ZONES.length === 2 && PROD_A.length === 14 && PROD_B.length === 4 && DROITS_ROLE.length === 2,
      JSON.stringify({ zones: ZONES.length, a: PROD_A.length, b: PROD_B.length, droits: DROITS_ROLE.length }));
    if (res.some((r) => !r.c)) { throw new Error('préconditions non remplies : arrêt avant toute écriture'); }
    const auth = await connexion();
    ok('Connexion de l\'application (v1/user/auth)', auth && auth.success === true, JSON.stringify(auth).slice(0, 200));
    ok('Connexion : capacites.commentaireLigne = true', auth && auth.capacites && auth.capacites.commentaireLigne === true, JSON.stringify(auth && auth.capacites));

    /* ---------------- jeu d'essai : deux inventaires crees par la route de l'ecran */
    const creer = async (nom, produits) => {
      const c = await appel('v1/inventaire/creation', 'POST', { str_NAME: MARQUE + nom, str_TYPE_TRANSACTION: 'Emplacement', produits });
      if (c.j && c.j.lgInventaireId) { crees.push(c.j.lgInventaireId); }
      return c;
    };
    const ca = await creer('A', PROD_A);
    const cb = await creer('B', PROD_B);
    ok('Inventaires d\'essai créés (14 et 4 lignes)', ca.j && ca.j.lignes === 14 && cb.j && cb.j.lignes === 4, ca.brut.slice(0, 150) + ' / ' + cb.brut.slice(0, 150));
    if (!(ca.j && ca.j.lignes === 14 && cb.j && cb.j.lignes === 4)) { throw new Error('inventaires d\'essai non créés'); }
    const INV = ca.j.lgInventaireId, INVB = cb.j.lgInventaireId;
    const lignesDe = (inv) => q(`SELECT CONCAT_WS('|', f.lg_INVENTAIRE_FAMILLE_ID, p.lg_ZONE_GEO_ID, f.int_NUMBER_INIT) FROM t_inventaire_famille f
      JOIN t_famille p ON p.lg_FAMILLE_ID = f.lg_FAMILLE_ID WHERE f.lg_INVENTAIRE_ID = '${inv}' ORDER BY p.lg_ZONE_GEO_ID, p.str_NAME, f.lg_INVENTAIRE_FAMILLE_ID`)
      .split('\n').filter(Boolean).map((l) => { const [id, z, init] = l.split('|'); return { id, z, init: Number(init) }; });
    const LA = lignesDe(INV), LB = lignesDe(INVB);
    const commenter = (id, texte) => appel('v1/inventaire/ligne/commentaire', 'POST', { lg_INVENTAIRE_FAMILLE_ID: String(id), str_COMMENTAIRE: texte });
    const compter = (id, quantite) => appel('v1/ws/inventaires/details', 'PUT', { id: Number(id), quantite });

    /* cas : [ligne, commentaire envoye (null = aucun), attendu en base, quantite comptee (null = non comptee)] */
    const CAS = [
      [LA[0], null, '', null, 'sans commentaire, non comptée'],
      [LA[1], 'Carton abîmé', 'Carton abîmé', null, 'commentaire court, non comptée'],
      [LA[2], LONG300, LONG300.slice(0, 255), 0, '300 caractères ramenés à 255, comptée à 0'],
      [LA[3], EMOJIS, EMOJIS_GARDE, 7, 'accents et emojis (emojis retirés), comptée à 7'],
      [LA[4], 'à effacer', '', 2, 'commentaire effacé, comptée à 2'],
      [LA[5], '  deux\nlignes\tet   espaces  ', 'deux lignes et espaces', null, 'retours à la ligne ramenés à une ligne, non comptée'],
      [LA[6], 'Garder ce texte', 'Garder ce texte', null, 'commentaire gardé, puis emojis seuls refusés (400)'],
      [LA[7], PILE255, PILE255_GARDE, 1, '255 points de code dont 127 emojis, comptée à 1 (autre rayon)'],
      [LA[8], null, '', LA[8].init, 'sans commentaire, comptée sans écart (autre rayon)'],
      [LA[9], 'Rayon du bas', 'Rayon du bas', LA[9].init + 3, 'commentaire, compté avec écart (autre rayon)'],
    ];
    for (const [l, texte, attendu, qte, nom] of CAS) {
      if (texte !== null) {
        const r = await commenter(l.id, texte);
        if (nom.startsWith('commentaire effacé')) {
          const enregistre = commentairesBase(INV)[l.id];
          const e = await commenter(l.id, '');
          ok('Écriture puis effacement (' + nom + ') : 200 (« à effacer » en base) puis 200 et str_COMMENTAIRE = ""',
            r.http === 200 && enregistre === 'à effacer' && e.http === 200 && e.j.str_COMMENTAIRE === '', r.brut.slice(0, 80) + ' / ' + enregistre + ' / ' + e.brut.slice(0, 80));
        } else if (nom.startsWith('commentaire gardé')) {
          for (const seuls of [' 😀 🧪 ', '👨\u200D👩\u200D👧\u200D👦', '🏳\uFE0F\u200D🌈', '\u200B']) {
            const e = await commenter(l.id, seuls);
            ok('Emojis seuls ' + JSON.stringify(seuls) + ' : 400 avec message, commentaire existant gardé en base',
              r.http === 200 && e.http === 400 && e.j && e.j.success === false && /émojis/.test(e.j.errors || '') && commentairesBase(INV)[l.id] === 'Garder ce texte', e.http + ' ' + e.brut.slice(0, 160));
          }
        } else {
          ok('Écriture (' + nom + ') : 200, réponse = texte enregistré attendu', r.http === 200 && r.j && r.j.str_COMMENTAIRE === attendu,
            r.http + ' ' + (r.j && typeof r.j.str_COMMENTAIRE === 'string' ? JSON.stringify(r.j.str_COMMENTAIRE).slice(0, 60) + ' (' + [...r.j.str_COMMENTAIRE].length + ' car.)' : r.brut.slice(0, 160)));
        }
      }
      if (qte !== null) {
        const c = await compter(l.id, qte);
        const enBase = q(`SELECT CONCAT_WS('|', int_NUMBER, dt_UPDATED IS NOT NULL) FROM t_inventaire_famille WHERE lg_INVENTAIRE_FAMILLE_ID = '${l.id}'`);
        ok('Comptage de la ligne (' + nom + ') : 200, quantité ' + qte + ' en base, ligne comptée', c.http === 200 && enBase === qte + '|1', c.brut.slice(0, 120) + ' base ' + enBase);
      }
    }
    const baseA = commentairesBase(INV);
    ok('Base : chaque cas a le commentaire attendu (octets exacts)', CAS.every(([l, , attendu]) => baseA[l.id] === attendu),
      CAS.filter(([l, , a]) => baseA[l.id] !== a).map(([l, , a, , n]) => n + ' : ' + JSON.stringify(baseA[l.id]).slice(0, 40) + ' ≠ ' + JSON.stringify(a).slice(0, 40)).join(' ; '));

    /* inventaire B : un commentaire, une ligne comptee, puis cloture (statut seul) */
    const prepB = [await commenter(LB[0].id, 'Avant clôture ✓'), await commenter(LB[2].id, 'Compté avant clôture'), await compter(LB[2].id, 4)];
    ok('Inventaire B : deux commentaires et un comptage enregistrés (200)', prepB.every((x) => x.http === 200), prepB.map((x) => x.http).join(','));
    if (!crees.includes(INVB) || q(`SELECT str_NAME FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${INVB}'`) !== MARQUE + 'B') { throw new Error('inventaire B inattendu'); }
    q(`UPDATE t_inventaire SET str_STATUT = 'is_Closed' WHERE lg_INVENTAIRE_ID = '${INVB}'`);
    const refus = await commenter(LB[0].id, 'Après clôture');
    const refusEmoji = await commenter(LB[0].id, '😀');
    ok('Inventaire clôturé : écriture refusée (409, y compris emojis seuls), commentaire inchangé en base',
      refus.http === 409 && refusEmoji.http === 409 && commentairesBase(INVB)[LB[0].id] === 'Avant clôture ✓', refus.http + ' / ' + refusEmoji.http + ' ' + refus.brut.slice(0, 120));
    const inconnue = await commenter('999999999999', '😀');
    ok('Ligne inconnue, emojis seuls : 404 (avant le 400)', inconnue.http === 404, inconnue.http + ' ' + inconnue.brut.slice(0, 100));

    /* ---------------- lectures */
    const routes = (inv, lignes) => {
      const z = [...new Set(lignes.map((l) => l.z))];
      return z.flatMap((r) => ['details', 'detailsUntouchedRayon', 'detailsTouchedRayon'].map((n) => n + '?idRayon=' + r + '&idInventaire=' + inv))
        .concat(['detailsAll', 'detailsAllUntouched', 'detailsAllTouched', 'detailsAllEcarts'].map((n) => n + '?idInventaire=' + inv))
        .map((u) => 'v1/ws/inventaires/' + u);
    };
    const detailWeb = async (inv, type) => {
      const r = await appel('v1/inventaire/detail?lg_INVENTAIRE_ID=' + inv + '&start=0&limit=200' + (type ? '&str_TYPE=' + type : ''));
      const o = {}; ((r.j && r.j.results) || []).forEach((l) => { o[String(l.lg_INVENTAIRE_FAMILLE_ID)] = l.str_COMMENTAIRE; });
      return o;
    };
    const lireTout = async (inv, lignes) => {
      const o = {};
      for (const u of routes(inv, lignes)) {
        const entier = await appel(u);
        const pages = [], pagesBrut = [];
        let pagesOk = true;
        for (let debut = 0; debut < 40; debut += 3) {
          const p = await appel(u + '&page=' + debut + '&maxResult=3');
          if (p.http !== 200 || !Array.isArray(p.j)) { pagesOk = false; break; }
          pages.push(...p.j);
          pagesBrut.push([(p.brut.match(/"str_COMMENTAIRE"\s*:/g) || []).length, p.j.length]);
          if (p.j.length < 3) { break; }
        }
        o[u] = { entier, pages, pagesOk: pagesOk && pagesBrut.every(([k, n]) => k === n) };
      }
      return o;
    };
    /* lignes attendues de chaque route, lues en base */
    const attenduesBase = (inv) => {
      const o = {};
      q(`SELECT CONCAT_WS('|', f.lg_INVENTAIRE_FAMILLE_ID, p.lg_ZONE_GEO_ID, f.dt_UPDATED IS NOT NULL, IFNULL(f.int_NUMBER_INIT, 0) <> IFNULL(f.int_NUMBER, 0), f.int_NUMBER_INIT, f.int_NUMBER)
        FROM t_inventaire_famille f JOIN t_famille p ON p.lg_FAMILLE_ID = f.lg_FAMILLE_ID WHERE f.lg_INVENTAIRE_ID = '${inv}' AND f.bool_INVENTAIRE = 1`)
        .split('\n').filter(Boolean).forEach((l) => { const [id, z, t, e, i, n] = l.split('|'); o[id] = { z, touche: t === '1', ecart: e === '1', init: Number(i), saisie: Number(n) }; });
      return o;
    };
    const attenduesRoute = (u, lignes) => {
      const nom = u.replace('v1/ws/inventaires/', '').split('?')[0];
      const rayon = (u.match(/idRayon=([^&]+)/) || [])[1];
      return Object.keys(lignes).filter((id) => {
        const l = lignes[id];
        if (rayon && l.z !== rayon) { return false; }
        if (/Untouched/.test(nom)) { return !l.touche; }
        if (/Touched/.test(nom)) { return l.touche; }
        if (/Ecarts/.test(nom)) { return l.ecart; }
        return true;
      }).sort();
    };
    const verifier = (titre, inv, lectures, champsAbsents) => {
      const base = commentairesBase(inv);
      const lignesBase = attenduesBase(inv);
      const ecarts = [];
      let n = 0;
      const vus = new Set();
      for (const [u, { entier, pages, pagesOk }] of Object.entries(lectures)) {
        const court = u.replace('v1/ws/inventaires/', '').split('?')[0];
        if (entier.http !== 200 || !Array.isArray(entier.j)) { ecarts.push(court + ' : ' + entier.http); continue; }
        if (!pagesOk || JSON.stringify(pages) !== JSON.stringify(entier.j)) { ecarts.push(court + ' : pages de 3 recollées ≠ liste entière'); }
        /* JSON brut : une seule cle str_COMMENTAIRE par ligne (un decodage ecraserait un doublon), cles connues seules */
        const nCles = (entier.brut.match(/"str_COMMENTAIRE"\s*:/g) || []).length;
        if (nCles !== entier.j.length) { ecarts.push(court + ' : ' + nCles + ' clés str_COMMENTAIRE pour ' + entier.j.length + ' lignes'); }
        for (const l of entier.j) {
          const inconnues = Object.keys(l).filter((k) => !CLES_CONNUES.includes(k) && k !== 'str_COMMENTAIRE');
          if (inconnues.length) { ecarts.push(court + ' ' + l.id + ' clés inattendues ' + inconnues.join(',')); }
          for (const k of ['id', 'produitName', 'produitCip', 'produitPrixAchat', 'produitPrixUni', 'boolInventaire']) {
            if (!(k in l)) { ecarts.push(court + ' ' + l.id + ' sans ' + k); }
          }
        }
        clesVues.add(Object.keys(entier.j[0] || {}).sort().join(','));
        const ids = entier.j.map((l) => String(l.id)).sort();
        if (JSON.stringify(ids) !== JSON.stringify(attenduesRoute(u, lignesBase))) { ecarts.push(court + ' : lignes ' + ids.join(',') + ' ≠ attendues ' + attenduesRoute(u, lignesBase).join(',')); }
        for (const l of entier.j.concat(pages)) {
          n++; vus.add(String(l.id));
          if (!Object.prototype.hasOwnProperty.call(l, 'str_COMMENTAIRE')) { ecarts.push(court + ' ' + l.id + ' sans str_COMMENTAIRE'); continue; }
          if (typeof l.str_COMMENTAIRE !== 'string') { ecarts.push(court + ' ' + l.id + ' str_COMMENTAIRE ' + typeof l.str_COMMENTAIRE); }
          if (l.str_COMMENTAIRE !== base[String(l.id)]) { ecarts.push(court + ' ' + l.id + ' ' + JSON.stringify(l.str_COMMENTAIRE).slice(0, 30) + ' ≠ base ' + JSON.stringify(base[String(l.id)]).slice(0, 30)); }
          for (const c of champsAbsents) { if (c in l) { ecarts.push(court + ' ' + l.id + ' garde ' + c); } }
          const b = lignesBase[String(l.id)] || {};
          if (!champsAbsents.includes('quantiteInitiale') && l.quantiteInitiale !== b.init) { ecarts.push(court + ' ' + l.id + ' quantiteInitiale ' + l.quantiteInitiale + ' ≠ base ' + b.init); }
          if (!champsAbsents.includes('quantiteSaisie') && l.quantiteSaisie !== b.saisie) { ecarts.push(court + ' ' + l.id + ' quantiteSaisie ' + l.quantiteSaisie + ' ≠ base ' + b.saisie); }
        }
      }
      ok(titre + ' : ' + n + ' lignes lues (' + Object.keys(lectures).length + ' lectures, entières et par pages de 3), lignes attendues par route, str_COMMENTAIRE = base sur chacune'
        + (champsAbsents.length ? ', ' + champsAbsents.join(' et ') + ' absents, l\'autre = base' : ', quantités = base'),
      n > 0 && ecarts.length === 0 && vus.size === Object.keys(base).length, ecarts.slice(0, 6).join(' ; ') + (vus.size !== Object.keys(base).length ? ' ; lignes vues ' + vus.size + '/' + Object.keys(base).length : ''));
    };

    const lecturesA = await lireTout(INV, LA);
    verifier('Inventaire ouvert, avec les droits', INV, lecturesA, []);
    /* chaque route rend bien ses lignes (comptées / non comptées / écarts) : les cas sont couverts par les sept */
    const parRoute = (nom) => Object.entries(lecturesA).filter(([u]) => u.includes('/' + nom + '?')).flatMap(([, v]) => (v.entier.j || []).map((l) => String(l.id)));
    const comptees = CAS.filter((c) => c[3] !== null).map((c) => c[0].id).sort();
    ok('detailsAllTouched = lignes comptées, detailsAllUntouched = les autres, detailsAllEcarts contient la ligne en écart',
      JSON.stringify(parRoute('detailsAllTouched').sort()) === JSON.stringify(comptees)
        && parRoute('detailsAllUntouched').length === 14 - comptees.length && parRoute('detailsAllEcarts').includes(LA[9].id) && !parRoute('detailsAllEcarts').includes(LA[8].id),
      JSON.stringify({ touched: parRoute('detailsAllTouched').length, untouched: parRoute('detailsAllUntouched').length }));
    const web = await detailWeb(INV);
    const webCommentees = await detailWeb(INV, 'COMMENTE');
    const ws = {};
    (lecturesA[Object.keys(lecturesA).find((u) => u.includes('/detailsAll?'))].entier.j || []).forEach((l) => { ws[String(l.id)] = l.str_COMMENTAIRE; });
    const baseA2 = commentairesBase(INV);
    ok('Rapprochement : detailsAll = v1/inventaire/detail = base, ligne par ligne (14 lignes)',
      Object.keys(baseA2).length === 14 && Object.keys(baseA2).every((id) => ws[id] === baseA2[id] && web[id] === baseA2[id]),
      Object.keys(baseA2).filter((id) => ws[id] !== baseA2[id] || web[id] !== baseA2[id]).map((id) => id + ' ws ' + JSON.stringify(ws[id]) + ' web ' + JSON.stringify(web[id]).slice(0, 30)).join(' ; '));
    const attenduesCommentees = Object.keys(baseA2).filter((id) => baseA2[id] !== '').sort();
    ok('Filtre « Commentées » du web : exactement les lignes à commentaire non vide des routes de l\'application',
      JSON.stringify(Object.keys(webCommentees).sort()) === JSON.stringify(attenduesCommentees)
        && JSON.stringify(Object.keys(ws).filter((id) => ws[id] !== '').sort()) === JSON.stringify(attenduesCommentees), Object.keys(webCommentees).length + ' / ' + attenduesCommentees.length);
    const ligneL1 = (lecturesA[Object.keys(lecturesA).find((u) => u.includes('/detailsAll?'))].entier.j || []).find((l) => String(l.id) === LA[1].id) || {};
    ok('Une ligne commentée non comptée reste « non comptée » (detailsAllUntouched, sans dtUpdated)',
      parRoute('detailsAllUntouched').includes(LA[1].id) && !parRoute('detailsAllTouched').includes(LA[1].id) && !ligneL1.dtUpdated
        && q(`SELECT dt_UPDATED IS NULL FROM t_inventaire_famille WHERE lg_INVENTAIRE_FAMILLE_ID = '${LA[1].id}'`) === '1', JSON.stringify(ligneL1).slice(0, 200));

    const lecturesB = await lireTout(INVB, LB);
    verifier('Inventaire clôturé, avec les droits', INVB, lecturesB, []);

    /* ---------------- droits : quantites masquees, commentaire present */
    for (const retires of [[INV_DROITS[0]], [INV_DROITS[1]], INV_DROITS]) {
      rendreDroits(); retirer(retires);
      await connexion();
      const champs = retires.map((n) => (n === INV_DROITS[0] ? 'quantiteInitiale' : 'quantiteSaisie'));
      verifier('Sans [' + retires.join(', ') + ']', INV, await lireTout(INV, LA), champs);
    }
    rendreDroits();
    await connexion();

    /* ---------------- nombre de requetes SQL par page */
    if (COMPTEUR) {
      const mesures = [];
      for (const u of routes(INV, LA)) {
        for (const suffixe of ['', '&page=0&maxResult=3', '&page=3&maxResult=3']) {
          await appel(u + suffixe); // chauffe (session, droits en cache)
          const a = await compte();
          const r = await appel(u + suffixe);
          const b = await compte();
          mesures.push([u.replace('v1/ws/inventaires/', '').split('?')[0] + suffixe, b.motif - a.motif, b.total - a.total, r.http === 200 && Array.isArray(r.j) ? r.j.length : -1]);
        }
      }
      console.log('  requêtes SQL par lecture (t_inventaire_famille / toutes / lignes) : ' + mesures.map((m) => m[0] + ' ' + m[1] + '/' + m[2] + '/' + m[3]).join(' ; '));
      const conforme = (m) => m[3] >= 0 && (m[3] > 0 ? m[1] === REQUETES_PAR_PAGE && m[2] === REQUETES_EN_TOUT : m[1] === REQUETES_PAR_PAGE - 1 && m[2] === REQUETES_EN_TOUT - 1);
      ok('Requêtes SQL par lecture inchangées : ' + REQUETES_PAR_PAGE + ' sur t_inventaire_famille et ' + REQUETES_EN_TOUT + ' en tout (page vide : une de moins), ' + mesures.length + ' mesures',
        mesures.length > 0 && mesures.every(conforme), mesures.filter((m) => !conforme(m)).map((m) => m.join(' ')).join(' ; '));
    } else {
      console.log('  (COMPTEUR_SQL absent : nombre de requêtes non mesuré)');
    }
  } catch (err) {
    ok('Déroulé sans exception', false, err.stack);
  } finally {
    try { rendreDroits(); } catch (e) { ok('Droits du rôle remis', false, e.message); }
    try {
      await connexion();
      for (const id of crees) {
        /* garde : seulement un inventaire cree par ce test (libelle exact) */
        if (!/^ZZE2E-D85-[AB]$/.test(q(`SELECT str_NAME FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${id}'`))) { console.log('  inventaire ' + id + ' non retiré : libellé inattendu'); continue; }
        q(`UPDATE t_inventaire SET str_STATUT = 'enable' WHERE lg_INVENTAIRE_ID = '${id}' AND str_STATUT = 'is_Closed'`);
        const s = await appel('v1/inventaire/supprimer', 'POST', { lg_INVENTAIRE_ID: id });
        if (!(s.j && s.j.success === 1)) { console.log('  suppression par la route refusée : ' + s.brut.slice(0, 120)); }
      }
    } catch (e) { console.log('  nettoyage par la route : ' + e.message); }
    /* filet : seulement les inventaires de ce test */
    for (const id of crees) {
      q(`DELETE f FROM t_inventaire_famille f JOIN t_inventaire i ON i.lg_INVENTAIRE_ID = f.lg_INVENTAIRE_ID WHERE f.lg_INVENTAIRE_ID = '${id}' AND i.str_NAME LIKE '${MARQUE}%'`);
      q(`DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = '${id}' AND str_NAME LIKE '${MARQUE}%'`);
    }
    const apres = EMPREINTE();
    ok('Bilan : inventaires d\'essai retirés, droits remis ; stock, articles, droits et inventaires identiques (CHECKSUM)', apres === avant, avant + ' / ' + apres);
    console.log('  clés des lignes lues : ' + [...clesVues].join(' | '));
    const ko = res.filter((r) => !r.c).length;
    console.log('\n' + (res.length - ko) + '/' + res.length + ' contrôles réussis');
    process.exit(ko ? 1 : 0);
  }
})();
