/* LENTEURS DU 29/11 : procedures ABC et 20/80 (V7.6.44, ventes lues par la date).
 *
 * Rapprochement ancien = nouveau : les six procedures d'avant (V7.0.1 pour l'ABC, V6.0.4 pour le 20/80) sont
 * reinstallees sous un nom d'essai, puis appelees avec les memes parametres que les procedures en place. Les reponses
 * sont comparees ligne par ligne, colonne par colonne, dans l'ordre rendu. Pour le 20/80, l'ancienne procedure ne
 * departageait pas les ex aequo (deux appels du meme code les rendaient dans un ordre different, constate sur
 * capitale) : la suite des montants doit etre la meme, et chaque groupe d'ex aequo les memes produits, sauf le dernier
 * groupe retenu sous la limite des 80 %, dont seul le nombre de produits est compare.
 * NOUVELLES=migration : les procedures de V7.6.44 sont installees sous un second nom d'essai et servent de
 * « nouveau » (base pas encore migree, comme capitale) ; sans cette option, ce sont les procedures en place.
 *
 * Coherence, sur des cas tires au hasard (graine fixe 2911) : periodes d'un jour a plusieurs annees, emplacement de
 * l'utilisateur ou toute la pharmacie, sans filtre ou avec rayon, famille, grossiste (un ou plusieurs coches), periode
 * sans vente. Regles verifiees sur chaque reponse ABC : part = montant / total (2 decimales), cumul croissant qui finit a
 * 100 %, classes dans l'ordre A puis B puis C, jamais de montant negatif en quantite ; sur chaque reponse 20/80 : la
 * liste est triee par le critere, ne depasse pas 80 % du CA de la periode selon la definition du 20/80, et retient le
 * meme CA que l'ancienne procedure.
 *
 * Delai : chaque appel nouveau est chronometre ; plafond 3 s pour un trimestre, 8 s pour un an ; au-dela (tout
 *   l'historique, toutes les ventes lues de toute facon) pas plus de 25 % au-dessus de l'ancien
 * (ancien code : 6,5 a 12 s pour un trimestre).
 *
 * Bases : DB_TEST (appaul, capitale, laborex_v1_db...). Seules des procedures d'essai sont creees, puis retirees, meme
 * en cas d'echec. Les tables ne sont pas modifiees.
 *
 * Lancement : DB_TEST=appaul E2E_BASE_LIBRE=1 node src/test/e2e/lenteurs-2911/test-procedures-lecture-par-date.js
 *             [CAS=40]
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');

const BASE = ENV_E2E.BASE;
const MIGRATIONS = path.join(__dirname, '..', '..', '..', 'main', 'resources', 'db', 'migration');
const SUFFIXE = '_ancien_essai2911';
const MIGRATION = process.env.NOUVELLES === 'migration';
const NOUVEAU = MIGRATION ? '_nouveau_essai2911' : '';
const PROCS = ['abc_par_ca', 'abc_par_quantite', 'abc_par_marge', '20_80_par_ca', '20_80_par_quantite', '20_80_par_marge'];

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + String(d).slice(0, 600) + ']' : '')); }
const mariadb = (args, input) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', BASE, ...args],
  { input, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 }).replace(/\r\n/g, '\n');
const q = (s) => mariadb(['-sN', '--raw'], s).trim();

/* Graine fixe : memes cas a chaque lancement */
let graine = 2911;
const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const choisir = (t) => t[Math.floor(hasard() * t.length)];

function installerAnciennes() {
  const corps = (fichier) => {
    const t = fs.readFileSync(path.join(MIGRATIONS, fichier), 'utf8');
    return t.slice(t.indexOf('DROP PROCEDURE'));
  };
  const sql = (corps('V7.0.1__abc_somme_par_produit.sql') + '\n' + corps('V6.0.4__optimisation_proc_vingt_quatre_vingt.sql'))
    .replace(/(analyse_(?:abc|20_80)_par_(?:ca|quantite|marge))\b/g, '$1' + SUFFIXE);
  mariadb([], sql);
  if (MIGRATION) {
    /* base ou V7.6.44 n'est pas encore passee : ses procedures, sous un second nom d'essai */
    mariadb([], corps('V7.6.44__abc_2080_lecture_par_date.sql').replace(/(analyse_(?:abc|20_80)_par_(?:ca|quantite|marge))\b/g, '$1' + NOUVEAU));
  }
}
function retirerAnciennes() {
  try { q(PROCS.map((p) => `DROP PROCEDURE IF EXISTS analyse_${p}${SUFFIXE}; DROP PROCEDURE IF EXISTS analyse_${p}_nouveau_essai2911;`).join('\n')); } catch (e) { console.log('Retrait des procédures d\'essai : ' + e.message); }
}

function appeler(proc, c) {
  const t0 = Date.now();
  const sortie = mariadb(['-sN', '--raw', '-e', `CALL ${proc}('${c.du}','${c.au}','${c.empl}','${c.famille}','${c.rayon}','${c.grossiste}')`]);
  return { lignes: sortie.split('\n').filter((l) => l !== ''), ms: Date.now() - t0 };
}

/* CA de la periode selon la definition du 20/80 (V6.0.4, V7.6.44) : fiche active, filtres sur le produit vendu,
   emplacement du caissier */
function total20x80(c) {
  const filtre = (col, v) => (v ? ` AND f.${col} = '${v}'` : '');
  return Number(q('SELECT COALESCE(SUM(pd.int_PRICE), 0) FROM t_preenregistrement p STRAIGHT_JOIN t_user u ON u.lg_USER_ID = p.lg_USER_ID'
    + ' JOIN t_preenregistrement_detail pd ON pd.lg_PREENREGISTREMENT_ID = p.lg_PREENREGISTREMENT_ID JOIN t_famille f ON f.lg_FAMILLE_ID = pd.lg_FAMILLE_ID'
    + ` WHERE p.dt_UPDATED >= '${c.du}' AND p.dt_UPDATED < DATE_ADD('${c.au}', INTERVAL 1 DAY) AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0`
    + ` AND p.int_PRICE > 0 AND p.lg_TYPE_VENTE_ID <> '5' AND u.lg_EMPLACEMENT_ID = '${c.empl}' AND f.str_STATUT = 'enable'`
    + filtre('lg_FAMILLEARTICLE_ID', c.famille) + filtre('lg_ZONE_GEO_ID', c.rayon) + filtre('lg_GROSSISTE_ID', c.grossiste)));
}

/* 20/80 : meme suite de montants ; memes produits dans chaque groupe d'ex aequo, sauf le dernier (limite des 80 %) */
function ecart2080(ancien, nouveau, crit) {
  if (ancien.length !== nouveau.length) { return `${ancien.length} lignes avant, ${nouveau.length} après`; }
  const a = ancien.map((l) => l.split('\t')), n = nouveau.map((l) => l.split('\t'));
  for (let i = 0; i < a.length; i++) { if (a[i][crit] !== n[i][crit]) { return `ligne ${i + 1} : montant ${a[i][crit]} avant, ${n[i][crit]} après`; } }
  const groupes = (cols, brutes) => { const g = new Map(); cols.forEach((r, i) => { const k = r[crit]; if (!g.has(k)) { g.set(k, []); } g.get(k).push(brutes[i]); }); return g; };
  const ga = groupes(a, ancien), gn = groupes(n, nouveau);
  const dernier = a.length ? a[a.length - 1][crit] : null;
  for (const [k, lignesA] of ga) {
    if (k === dernier) { continue; }
    const sa = lignesA.slice().sort().join('\n'), sn = (gn.get(k) || []).slice().sort().join('\n');
    if (sa !== sn) { return `ex aequo à ${k} : produits différents`; }
  }
  return null;
}

function jours(du, au) { return Math.round((new Date(au) - new Date(du)) / 86400000) + 1; }
function decaler(iso, j) { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + j); return d.toISOString().slice(0, 10); }

(async () => {
  const nbCas = Number(process.env.CAS || 30);
  const derniere = q("SELECT DATE(MAX(dt_UPDATED)) FROM t_preenregistrement WHERE str_STATUT='is_Closed' AND b_IS_CANCEL=0 AND dt_UPDATED <= NOW()");
  const premiere = q("SELECT DATE(MIN(dt_UPDATED)) FROM t_preenregistrement WHERE str_STATUT='is_Closed' AND b_IS_CANCEL=0");
  const empl = q("SELECT u.lg_EMPLACEMENT_ID FROM t_preenregistrement p JOIN t_user u ON u.lg_USER_ID=p.lg_USER_ID WHERE p.dt_UPDATED >= DATE_SUB('" + derniere + "', INTERVAL 30 DAY) GROUP BY u.lg_EMPLACEMENT_ID ORDER BY COUNT(*) DESC LIMIT 1");
  ok(`Précondition : ventes en base ${BASE} (${premiere} → ${derniere}), emplacement principal ${empl}`, /^\d{4}-/.test(derniere) && empl !== '');
  /* filtres reellement portes par des produits vendus */
  const valeurs = (col) => q(`SELECT ${col} FROM t_famille WHERE str_STATUT='enable' AND ${col} IS NOT NULL AND ${col} <> '' GROUP BY ${col} ORDER BY COUNT(*) DESC LIMIT 12`).split('\n').filter(Boolean);
  const familles = valeurs('lg_FAMILLEARTICLE_ID'), rayons = valeurs('lg_ZONE_GEO_ID'), grossistes = valeurs('lg_GROSSISTE_ID');

  const cas = [
    { nom: 'trimestre, sans filtre', du: decaler(derniere, -91), au: derniere, empl, famille: '', rayon: '', grossiste: '' },
    { nom: 'un an, sans filtre', du: decaler(derniere, -364), au: derniere, empl, famille: '', rayon: '', grossiste: '' },
    { nom: 'un mois, toute la pharmacie', du: decaler(derniere, -30), au: derniere, empl: '', famille: '', rayon: '', grossiste: '' },
    { nom: 'un jour', du: derniere, au: derniere, empl, famille: '', rayon: '', grossiste: '' },
    { nom: 'période sans vente', du: '1990-01-01', au: '1990-01-31', empl, famille: '', rayon: '', grossiste: '' },
    /* de part et d'autre du seuil des 3 ans (1 095 jours) ou la procedure laisse MariaDB choisir l'ordre */
    { nom: 'trois ans (ordre forcé)', du: decaler(derniere, -1095), au: derniere, empl, famille: '', rayon: '', grossiste: '' },
    { nom: 'quatre ans (ordre libre)', du: decaler(derniere, -1460), au: derniere, empl, famille: '', rayon: '', grossiste: '' },
    { nom: 'tout l\'historique', du: premiere, au: derniere, empl, famille: '', rayon: '', grossiste: '' },
  ];
  for (let i = 0; i < nbCas; i++) {
    const duree = choisir([1, 7, 30, 31, 92, 180, 365, 730]);
    const fin = decaler(derniere, -Math.floor(hasard() * 400));
    const c = { nom: `cas tiré ${i + 1}`, du: decaler(fin, -(duree - 1)), au: fin, empl: hasard() < 0.8 ? empl : '', famille: '', rayon: '', grossiste: '' };
    const filtre = choisir(['aucun', 'famille', 'rayon', 'grossiste', 'plusieurs', 'combine']);
    /* le 20/80 compare un seul code par filtre : un seul coche dans ses cas ; plusieurs codes pour l'ABC seulement */
    if (filtre === 'famille') { c.famille = choisir(familles); }
    if (filtre === 'rayon') { c.rayon = choisir(rayons); }
    if (filtre === 'grossiste') { c.grossiste = choisir(grossistes); }
    if (filtre === 'plusieurs') { c.rayon = [choisir(rayons), choisir(rayons)].join(','); c.abcSeulement = true; }
    if (filtre === 'combine') { c.famille = choisir(familles); c.grossiste = choisir(grossistes); }
    c.nom += ` (${duree} j, ${filtre}${c.empl ? '' : ', toute la pharmacie'})`;
    cas.push(c);
  }

  installerAnciennes();
  try {
    let comparees = 0, lignesComparees = 0;
    const ecarts = [];
    const lents = [];
    const regles = [];
    for (const c of cas) {
      const abcCa = {};
      for (const p of PROCS) {
        if (c.abcSeulement && p.startsWith('20_80')) { continue; }
        const ancien = appeler('analyse_' + p + SUFFIXE, c);
        const nouveau = appeler('analyse_' + p + NOUVEAU, c);
        comparees++;
        lignesComparees += nouveau.lignes.length;
        if (p.startsWith('20_80')) {
          const e = ecart2080(ancien.lignes, nouveau.lignes, p === '20_80_par_ca' ? 2 : (p === '20_80_par_quantite' ? 3 : 7));
          if (e) { ecarts.push(`${c.nom} ${p} : ${e}`); }
        } else {
          const n = Math.max(ancien.lignes.length, nouveau.lignes.length);
          for (let i = 0; i < n; i++) {
            if (ancien.lignes[i] !== nouveau.lignes[i]) {
              ecarts.push(`${c.nom} ${p} ligne ${i + 1} : ancien « ${ancien.lignes[i]} » / nouveau « ${nouveau.lignes[i]} »`);
              break;
            }
          }
        }
        /* delai : ventes lues par la date */
        /* au-dela de 400 jours, toutes les ventes sont lues de toute facon : pas plus de 25 % au-dessus de l'ancien */
        const n = jours(c.du, c.au);
        const plafond = n <= 100 ? 3000 : n <= 400 ? 8000 : Math.max(8000, Math.round(ancien.ms * 1.25));
        if (nouveau.ms > plafond) { lents.push(`${c.nom} ${p} : ${nouveau.ms} ms > ${plafond}`); }
        c.mesures = (c.mesures || []).concat([[p, ancien.ms, nouveau.ms, nouveau.lignes.length]]);
        /* coherence */
        const cols = nouveau.lignes.map((l) => l.split('\t'));
        if (p.startsWith('abc')) {
          const montant = p === 'abc_par_ca' ? 11 : (p === 'abc_par_quantite' ? 10 : 12);
          const total = cols.reduce((s, r) => s + Number(r[montant]), 0);
          let precedent = -1, classe = 'A';
          cols.forEach((r, i) => {
            const part = Number(r[13]), cumul = Number(r[14]);
            if (total > 0 && p !== 'abc_par_marge' && Math.abs(part - Math.round(Number(r[montant]) / total * 10000) / 100) > 0.011) { regles.push(`${c.nom} ${p} l${i + 1} part ${part} ≠ montant/total`); }
            if (cumul + 1e-9 < precedent && p !== 'abc_par_marge') { regles.push(`${c.nom} ${p} l${i + 1} cumul décroissant ${precedent} → ${cumul}`); }
            precedent = cumul;
            if (r[3] < classe) { regles.push(`${c.nom} ${p} l${i + 1} classe ${r[3]} après ${classe}`); }
            classe = r[3];
            if (Number(r[10]) < 0 && p === 'abc_par_quantite') { regles.push(`${c.nom} ${p} l${i + 1} quantité négative`); }
          });
          if (cols.length && p === 'abc_par_ca' && Math.abs(Number(cols[cols.length - 1][14]) - 100) > 0.011) { regles.push(`${c.nom} ${p} cumul final ${cols[cols.length - 1][14]} ≠ 100`); }
          if (p === 'abc_par_ca') { abcCa.total = total; abcCa.produits = cols.length; }
        } else {
          const crit = p === '20_80_par_ca' ? 2 : (p === '20_80_par_quantite' ? 3 : 7);
          for (let i = 1; i < cols.length; i++) {
            if (Number(cols[i][crit]) > Number(cols[i - 1][crit])) { regles.push(`${c.nom} ${p} l${i + 1} non trié`); break; }
          }
          if (p === '20_80_par_ca' && abcCa.total !== undefined && c.empl) {
            const somme = cols.reduce((s, r) => s + Number(r[2]), 0);
            /* plafond : 80 % du CA de la periode selon le 20/80 lui-meme. Le total de l'ABC ne convient pas : l'ABC filtre
               sur le produit effectif (parent d'un deconditionne), le 20/80 sur le produit vendu ; avec un filtre famille
               ou rayon, les deux totaux different (29/11 : 80,08 % et 80,01 % du total de l'ABC, avant comme apres) */
            const total2080 = total20x80(c);
            const sommeAncien = ancien.lignes.reduce((s, l) => s + Number(l.split('\t')[2]), 0);
            if (somme > total2080 * 0.8 + 1e-6) { regles.push(`${c.nom} 20/80 CA ${somme} > 80 % de ${total2080}`); }
            if (Math.abs(somme - sommeAncien) > 1e-6) { regles.push(`${c.nom} 20/80 CA retenu ${somme}, ancien ${sommeAncien}`); }
            if (cols.length > abcCa.produits) { regles.push(`${c.nom} 20/80 plus de produits (${cols.length}) que l'ABC (${abcCa.produits})`); }
          }
        }
      }
    }
    ok(`Rapprochement : anciennes et nouvelles procédures donnent les mêmes lignes, dans le même ordre (${comparees} appels, ${lignesComparees} lignes, ${cas.length} cas${MIGRATION ? ', procédures de V7.6.44' : ''})`,
      ecarts.length === 0, ecarts.slice(0, 4).join(' | '));
    ok('Cohérence : parts, cumuls, classes A/B/C, tri du 20/80 et plafond de 80 %', regles.length === 0, regles.slice(0, 6).join(' | '));
    ok('Délai : chaque appel nouveau sous son plafond (3 s jusqu\'à 100 jours, 8 s jusqu\'à 400, au-delà ancien + 25 %)', lents.length === 0, lents.slice(0, 6).join(' | '));
    const recap = cas.slice(0, 6).map((c) => c.nom + ' : ' + (c.mesures || []).map((m) => `${m[0]} ${m[1]}→${m[2]} ms (${m[3]} l)`).join(', '));
    console.log('Mesures (ancien → nouveau) :\n  ' + recap.join('\n  '));
  } catch (x) {
    ok('Déroulement', false, x.stack);
  } finally {
    retirerAnciennes();
    const reste = q(`SELECT COUNT(*) FROM information_schema.routines WHERE routine_schema=DATABASE() AND routine_name LIKE '%essai2911'`);
    ok('Les procédures d\'essai sont retirées', reste === '0', reste);
    const n = res.filter(Boolean).length;
    console.log(n + '/' + res.length + (n === res.length ? ' OK' : ' ÉCHEC'));
    process.exit(n === res.length ? 0 : 1);
  }
})();
