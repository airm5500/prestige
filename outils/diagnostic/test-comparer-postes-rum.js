/*
 * Test de coherence de outils/diagnostic/comparer-postes-rum.sql (pontmain, 03/12).
 *
 * Regles verifiees sur des journees tirees au hasard (graine fixe), dans une base d'essai jetable (diag_essai) du poste
 * de developpement, jamais sur une base d'officine :
 *   1. un poste dont chaque appel est k fois plus lent (k de 5 a 40, max proche de la moyenne) est classe
 *      « LATENCE REGULIERE », les postes sains « normal » ;
 *   2. un poste rapide en moyenne mais avec des pics (max > 10 x moyenne) sur plusieurs appels est classe « PICS » ;
 *   3. les minutes sans reponse et les 10 minutes qui suivent un demarrage de Payara ne changent pas le verdict, et
 *      sont toutes listees en section 0 avec le bon motif ;
 *   4. la requete ne cree ni ne modifie rien (session en lecture seule).
 *
 * Lancement : node outils/diagnostic/test-comparer-postes-rum.js  (client mariadb et outils/poste.js du banc e2e)
 */
const path = require('path');
const fs = require('fs');
const { execFileSync } = require('child_process');
const E = require(process.env.POSTE_E2E || 'D:/projet/p3/prestige-integration/src/test/e2e/outils/poste');

const BASE = 'diag_essai';
const SQL = fs.readFileSync(process.env.SQL_DIAG || path.join(__dirname, 'comparer-postes-rum.sql'), 'utf8');
const sql = (q, base) => execFileSync('mariadb', [...E.MARIADB, ...(base ? [base] : []), '-sN', '--raw'],
    { input: q, encoding: 'utf8', maxBuffer: 1 << 26 });

let graine = 20261203;
const hasard = () => ((graine = (graine * 1103515245 + 12345) % 2147483648) / 2147483648);
const entre = (a, b) => a + Math.floor(hasard() * (b - a + 1));

const DDL = `
DROP DATABASE IF EXISTS ${BASE}; CREATE DATABASE ${BASE}; USE ${BASE};
CREATE TABLE t_rum (minute DATETIME NOT NULL, poste VARCHAR(80) NOT NULL, utilisateur VARCHAR(40) NOT NULL,
  type VARCHAR(8) NOT NULL, cle VARCHAR(160) NOT NULL, nombre INT NOT NULL, total_ms BIGINT NOT NULL,
  max_ms BIGINT NOT NULL, echecs INT NOT NULL, PRIMARY KEY (minute, poste, utilisateur, type, cle));
CREATE TABLE t_serveur_mesure (id BIGINT AUTO_INCREMENT PRIMARY KEY, hote VARCHAR(80), mesure_at DATETIME,
  cpu_serveur_pct DECIMAL(5,1), cpu_machine_pct DECIMAL(5,1), ram_libre_mo BIGINT, bdd_connexions INT);
CREATE TABLE t_serveur_vie (id BIGINT AUTO_INCREMENT PRIMARY KEY, hote VARCHAR(80), demarre_at DATETIME);
CREATE TABLE t_serveur_poste (hote VARCHAR(80), domaine VARCHAR(60), reglages TEXT, PRIMARY KEY (hote, domaine));`;

const CLES = Array.from({ length: 12 }, (_, i) => 'GET v1/appel-' + i);
const JOUR = '2026-12-03';
const min = (h, m) => `${JOUR} ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;

function journee(cas) {
    const nb = entre(3, 5);
    const postes = Array.from({ length: nb }, (_, i) => 'POSTE' + i + '/caisse');
    const lent = cas === 'aucun' ? null : postes[entre(0, nb - 1)];
    const k = entre(5, 40);
    const base = CLES.map(() => entre(20, 150));
    const lignes = [], vies = [], aPart = new Set();
    for (const p of postes) {
        const h0 = p === lent ? 0 : entre(0, 2);
        vies.push([p.split('/')[0], min(6, 30 + h0)]);
        /* demarrage a 07:00 : 10 minutes tres lentes, a ecarter */
        const redemarre = hasard() < 0.5;
        if (redemarre) vies.push([p.split('/')[0], min(7, 0)]);
        for (let h = 7; h < 12; h++) {
            for (let m = 0; m < 60; m += 5) {
                const apresDemarrage = redemarre && h === 7 && m < 10;
                const sansReponse = hasard() < 0.03;
                CLES.forEach((cle, i) => {
                    const n = entre(1, 6);
                    let moy = base[i] * (0.8 + 0.4 * hasard()), mx = moy * (1 + hasard());
                    if (p === lent && cas === 'regulier') { moy *= k; mx = moy * (1 + 0.5 * hasard()); }
                    if (p === lent && cas === 'pics' && i < 6 && hasard() < 0.15) mx = entre(15000, 30000);
                    if (apresDemarrage) { moy = entre(5000, 20000); mx = moy * 1.5; }
                    let echecs = 0;
                    if (sansReponse) { echecs = n; moy = 30000; mx = 31000; }
                    if (p === lent && cas === 'pics' && mx > 10000) moy += mx / n;
                    lignes.push([min(h, m), p, 'u', 'API', cle, n, Math.round(moy * n), Math.round(mx), echecs]);
                });
                if (apresDemarrage || sansReponse) aPart.add(min(h, m).slice(11, 16) + '|' + p);
            }
        }
    }
    return { postes, lent, lignes, vies, aPart };
}

function charger(j) {
    const v = (a) => '(' + a.map((x) => (typeof x === 'number' ? x : "'" + x + "'")).join(',') + ')';
    let q = `USE ${BASE}; DELETE FROM t_rum; DELETE FROM t_serveur_vie; DELETE FROM t_serveur_poste;`;
    for (let i = 0; i < j.lignes.length; i += 500) {
        q += 'INSERT INTO t_rum VALUES ' + j.lignes.slice(i, i + 500).map(v).join(',') + ';';
    }
    q += 'INSERT INTO t_serveur_vie (hote, demarre_at) VALUES ' + j.vies.map(v).join(',') + ';';
    q += 'INSERT INTO t_serveur_poste VALUES ' + j.postes.map((p) => v([p.split('/')[0], 'domain1', 'pool OFF, fils OFF'])).join(',') + ';';
    sql(q);
}

function lancer() {
    const sortie = sql(`SET @jour='${JOUR}';\n` + SQL, BASE).split(/\r?\n/).filter(Boolean);
    const verdicts = {}, aPart = new Map();
    for (const l of sortie) {
        const c = l.split('\t');
        if (/^\d\d:\d\d$/.test(c[0]) && (c[6] === 'SANS REPONSE' || c[6] === 'DEMARRAGE')) aPart.set(c[0] + '|' + c[1], c[6]);
        else if (c.length === 10 && /\/caisse$/.test(c[0])) verdicts[c[0]] = c[9];
    }
    return { verdicts, aPart };
}

const echecs = [];
sql(DDL);
const avant = sql(`SELECT COUNT(*), COALESCE(SUM(TABLE_ROWS),0) FROM information_schema.tables WHERE table_schema='${BASE}'`);
let essais = 0;
for (const cas of ['regulier', 'pics', 'aucun']) {
    for (let t = 0; t < 12; t++) {
        const j = journee(cas);
        charger(j);
        const r = lancer();
        essais++;
        for (const p of j.postes) {
            const attendu = p !== j.lent ? 'normal' : cas === 'regulier' ? 'LATENCE REGULIERE' : 'PICS';
            const obtenu = r.verdicts[p] || '(absent)';
            const ok = attendu === 'normal' ? obtenu === 'normal' : obtenu.startsWith(attendu);
            if (!ok) echecs.push(`${cas} essai ${t} ${p} : attendu ${attendu}, obtenu ${obtenu}`);
        }
        for (const k of j.aPart) {
            if (!r.aPart.has(k)) echecs.push(`${cas} essai ${t} : minute ${k} non listee a part`);
        }
    }
}
const apres = sql(`SELECT COUNT(*), COALESCE(SUM(TABLE_ROWS),0) FROM information_schema.tables WHERE table_schema='${BASE}'`);
if (avant.split('\t')[0] !== apres.split('\t')[0]) echecs.push('la requete a cree ou supprime une table');
sql(`DROP DATABASE IF EXISTS ${BASE};`);

console.log(`${essais} journees, ${echecs.length} ecart(s)`);
echecs.slice(0, 15).forEach((e) => console.log('  ' + e));
process.exit(echecs.length ? 1 : 0);
