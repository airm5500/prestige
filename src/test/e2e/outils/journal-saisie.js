/* Journal de saisie des ventes (vente_journal_saisie) dans les tests : retirer les lignes d'un test SANS rompre la
 * chaine d'empreintes.
 *
 * Defaut constate le 01/12 : plusieurs tests retiraient leurs lignes par « DELETE ... WHERE vente_id IN (...) ». Si une
 * autre ligne s'etait ecrite entre-temps (la veille qui marque une vente « interrompue », un autre poste), la ligne
 * suivante restait chainee a une ligne disparue : « CHAINE ROMPUE », et tous les tests du journal echouaient ensuite.
 *
 * retirer(ventes) : retire les lignes de ces ventes, puis rescelle la suite de la chaine a partir de la premiere ligne
 * retiree (meme calcul que util.vente.EmpreinteJournal.calculer). Les lignes des autres ventes sont gardees, seules
 * leurs empreintes sont recalculees. Une ancre du nettoyage de nuit rendue caduque par le rescellement est retiree.
 * rupture() : identifiant de la premiere ligne rompue, ou -1 (meme regle que le serveur, ancre comprise).
 * Base de test seulement (ENV_E2E.BASE), jamais de production.
 */
/* outils/poste.js d'abord : execFileSync est pris apres la pose des lectures sures (outils/lecture-sure.js) */
const ENV_E2E = require('./poste');
const { execFileSync } = require('child_process');
const crypto = require('crypto');

const ORIGINE = '0'.repeat(64);
const sql = (s) => execFileSync('mariadb', [...ENV_E2E.MARIADB, '--default-character-set=utf8mb4', '--raw', '-N', ENV_E2E.BASE, '-e', s],
  { encoding: 'utf8', maxBuffer: 1 << 28 });
const champ = (o) => (o === null || o === undefined ? '∅' : String(o).replace(/\|/g, '||'));
const liste = (ids) => (ids || []).filter(Boolean).map((x) => "'" + String(x).replace(/'/g, "''") + "'").join(',') || "''";

/** Empreinte d'une ligne lue par lignes(), chainee derriere {@code precedente}. */
function calculer(l, precedente) {
  return crypto.createHash('sha256').update([champ(l.c), champ(l.v), champ(l.n), Number(l.d) ? '1' : '0', champ(l.g), champ(l.ea),
    champ(l.ep), Number(l.a) ? '1' : '0', champ(l.m), champ(l.ca), champ(l.u), champ(l.p), champ(l.nb), champ(l.mt), champ(precedente)].join('|'), 'utf8')
    .digest('hex');
}

function lignes(depuis) {
  return sql("SELECT JSON_OBJECT('id', id, 'c', DATE_FORMAT(cree_le, '%Y-%m-%d %H:%i:%s'), 'v', vente_id, 'n', numero, 'd', depot, 'g', geste,"
    + " 'ea', etat_avant, 'ep', etat_apres, 'a', admis, 'm', motif, 'ca', cause, 'u', utilisateur_id, 'p', poste, 'nb', nb_lignes,"
    + " 'mt', montant, 'pr', empreinte_precedente, 'e', empreinte) FROM vente_journal_saisie WHERE id >= " + Number(depuis || 0) + ' ORDER BY id')
    .split(/\r?\n/).filter(Boolean).map((s) => JSON.parse(s));
}

function ancre() {
  const a = sql("SELECT CONCAT(dernier_id, '|', empreinte) FROM vente_journal_controle WHERE cle = 'ANCRE'").trim();
  return a ? { id: Number(a.split('|')[0]), precedente: a.split('|')[1] } : null;
}

/** Premiere ligne rompue (retouchee, ou dont la precedente a disparu), ou -1. */
function rupture() {
  const an = ancre();
  let attendue = ORIGINE;
  for (const l of lignes(0)) {
    const voulue = an && an.id === Number(l.id) ? an.precedente : attendue;
    if (l.pr !== voulue || calculer(l, l.pr) !== l.e) { return Number(l.id); }
    attendue = l.e;
  }
  return -1;
}

/** Rescelle les lignes d'identifiant >= depuis, chainees a la ligne qui les precede maintenant. Rend le nombre recalcule. */
function resceller(depuis) {
  const avant = sql('SELECT empreinte FROM vente_journal_saisie WHERE id < ' + Number(depuis) + ' ORDER BY id DESC LIMIT 1').trim();
  let attendue = avant || ORIGINE;
  const maj = [];
  for (const l of lignes(depuis)) {
    const e = calculer(l, attendue);
    if (l.pr !== attendue || l.e !== e) {
      maj.push(`UPDATE vente_journal_saisie SET empreinte_precedente = '${attendue}', empreinte = '${e}' WHERE id = ${Number(l.id)};`);
    }
    attendue = e;
  }
  const an = ancre();
  const ancreCaduque = an && an.id >= Number(depuis);
  if (maj.length || ancreCaduque) {
    sql('START TRANSACTION; ' + maj.join(' ') + (ancreCaduque ? " DELETE FROM vente_journal_controle WHERE cle = 'ANCRE';" : '') + ' COMMIT;');
  }
  return maj.length;
}

/** Retire les lignes du journal de ces ventes et rescelle la suite. Rend le nombre de lignes retirees. */
function retirer(ventes) {
  const l = liste(ventes);
  const premiere = sql('SELECT IFNULL(MIN(id), 0) FROM vente_journal_saisie WHERE vente_id IN (' + l + ')').trim();
  if (premiere === '0' || premiere === '') { return 0; }
  const n = Number(sql('SELECT COUNT(*) FROM vente_journal_saisie WHERE vente_id IN (' + l + ')').trim());
  sql('DELETE FROM vente_journal_saisie WHERE vente_id IN (' + l + ')');
  resceller(Number(premiere));
  /* une ligne ecrite par le serveur pendant le rescellement (veille) se chaine a l'ancienne empreinte : on repasse */
  for (let i = 0; i < 3 && rupture() >= 0; i++) { resceller(Number(premiere)); }
  return n;
}

module.exports = { retirer, resceller, rupture, calculer, lignes, ORIGINE };
