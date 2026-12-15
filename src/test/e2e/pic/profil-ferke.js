/* ESSAI DE PIC : RELEVE DU RYTHME D'UNE OFFICINE REELLE (Ferke), EN LECTURE SEULE (13/12).
 *
 * Meme requete que la carte d'affluence du tableau de bord (REST tableau-bord/affluence, TableauBordServiceImpl.affluence) :
 * ventes valides (VENTE_OK : prix > 0, cloturee, non annulee, type de vente different de 5) comptees par jour de la semaine
 * et par heure de p.dt_UPDATED. Seules des dates et des nombres sont lus : aucune colonne nominative, aucun montant par
 * client, aucun identifiant.
 *
 * Sur SEMAINES semaines pleines avant la derniere vente de la base :
 *  - par jour de la semaine (1 = lundi) et par heure : moyenne et maximum des ventes de l'heure ;
 *  - ventes par jour (moyenne, maximum) ;
 *  - rafales : maximum de ventes en 5 et en 10 minutes, et nombre de caissiers distincts dans les heures les plus chargees ;
 *  - creux : plus longue suite de minutes sans vente entre 08:00 et 20:00 (mediane par jour) : reprise apres inactivite.
 * Resultat ecrit dans pic/profil-ferke.json (versionne : uniquement des nombres).
 *
 * Lancement : DB_PROFIL=ferke [SEMAINES=5] node src/test/e2e/pic/profil-ferke.js
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const ENV_E2E = require('../outils/poste');

const DB = process.env.DB_PROFIL || 'ferke';
const SEMAINES = Number(process.env.SEMAINES || 5);
const SORTIE = process.env.PROFIL_SORTIE || path.join(__dirname, 'profil-ferke.json');
/* lecture seule : la session n'ecrit rien (transaction en lecture seule, refus de toute ecriture par MariaDB) */
const q = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, DB, '-sN', '-e', 'SET SESSION TRANSACTION READ ONLY; START TRANSACTION READ ONLY; ' + s + '; COMMIT'],
  { encoding: 'utf8', maxBuffer: 1 << 26 }).replace(/\r/g, '').trim();
const lignes = (s) => { const t = q(s); return t ? t.split(/\r?\n/).map((l) => l.split('\t').map(Number)) : []; };

const VENTE_OK = " p.int_PRICE > 0 AND p.str_STATUT = 'is_Closed' AND p.b_IS_CANCEL = 0 AND p.lg_TYPE_VENTE_ID <> '5'";
const fin = q("SELECT DATE(MAX(p.dt_UPDATED)) - INTERVAL WEEKDAY(MAX(p.dt_UPDATED)) DAY FROM t_preenregistrement p WHERE" + VENTE_OK);
const PERIODE = " AND p.dt_UPDATED >= '" + fin + "' - INTERVAL " + SEMAINES + " WEEK AND p.dt_UPDATED < '" + fin + "'";

const parHeure = lignes('SELECT WEEKDAY(j) + 1, h, ROUND(AVG(n), 1), MAX(n) FROM (SELECT DATE(p.dt_UPDATED) j, HOUR(p.dt_UPDATED) h, COUNT(*) n'
  + ' FROM t_preenregistrement p WHERE' + VENTE_OK + PERIODE + ' GROUP BY j, h) x GROUP BY WEEKDAY(j), h ORDER BY 1, 2')
  .map(([jour, heure, moyenne, max]) => ({ jour, heure, moyenne, max }));
const [jMoy, jMax, jours] = lignes('SELECT ROUND(AVG(n)), MAX(n), COUNT(*) FROM (SELECT DATE(p.dt_UPDATED) j, COUNT(*) n FROM t_preenregistrement p WHERE'
  + VENTE_OK + PERIODE + ' GROUP BY j) x')[0];
const rafale = (s) => Number(q('SELECT MAX(n) FROM (SELECT FLOOR(UNIX_TIMESTAMP(p.dt_UPDATED) / ' + s + ') b, COUNT(*) n FROM t_preenregistrement p WHERE'
  + VENTE_OK + PERIODE + ' GROUP BY b) x'));
const pics = lignes('SELECT COUNT(*), COUNT(DISTINCT p.lg_USER_CAISSIER_ID) FROM t_preenregistrement p WHERE' + VENTE_OK + PERIODE
  + ' GROUP BY DATE(p.dt_UPDATED), HOUR(p.dt_UPDATED) ORDER BY 1 DESC LIMIT 5').map(([ventes, caissiers]) => ({ ventes, caissiers }));
/* plus long creux (minutes sans vente) entre 08:00 et 20:00, par jour, puis mediane des jours */
const creux = lignes('SELECT MAX(ecart) FROM (SELECT DATE(p.dt_UPDATED) j, TIMESTAMPDIFF(MINUTE, LAG(p.dt_UPDATED) OVER (PARTITION BY DATE(p.dt_UPDATED) ORDER BY p.dt_UPDATED),'
  + ' p.dt_UPDATED) ecart FROM t_preenregistrement p WHERE' + VENTE_OK + PERIODE + ' AND HOUR(p.dt_UPDATED) BETWEEN 8 AND 19) x GROUP BY j').map((r) => r[0]).sort((a, b) => a - b);

const profil = {
  source: 'tableau-bord/affluence (TableauBordServiceImpl.affluence), base ' + DB + ', lecture seule',
  periode: { semaines: SEMAINES, finExclue: fin, jours },
  ventesParJour: { moyenne: jMoy, max: jMax },
  rafales: { max5min: rafale(300), max10min: rafale(600), heuresLesPlusChargees: pics },
  creuxMinutes: { mediane: creux[Math.floor(creux.length / 2)] || 0, max: creux[creux.length - 1] || 0 },
  parHeure,
};
fs.writeFileSync(SORTIE, JSON.stringify(profil, null, 1) + '\n');
console.log('Profil ecrit dans ' + SORTIE + ' : ' + JSON.stringify({ periode: profil.periode, ventesParJour: profil.ventesParJour, rafales: profil.rafales, creux: profil.creuxMinutes }));
