/* Banc du journal des ventes en saisie : lignes chaînées comme les écrit l'application (VenteSaisieService.journaliser,
 * util.vente.EmpreinteJournal), pour mesurer l'ouverture de l'écran sur un journal de plusieurs années.
 *
 * Les lignes sont ajoutées à la suite de la dernière ligne réelle (même chaîne) et sont toutes retirées par
 * retirer(j0). Aucune donnée nominative : ventes, utilisateurs et postes sont fictifs (préfixe BANC-).
 */
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const ORIGINE = '0'.repeat(64);
const GESTES = ['DEBUT_SAISIE', 'METTRE_EN_ATTENTE', 'REPRENDRE_ATTENTE', 'RETOUR_SUPPRIMER', 'INTERROMPRE',
  'SIGNAL_RETROUVE', 'REPRENDRE_INTERROMPUE', 'CLOTURER'];
const ETATS = ['EN_COURS', 'EN_ATTENTE', 'INTERROMPUE', 'ABANDONNEE', 'CLOTUREE'];

/* même encodage que EmpreinteJournal.champ / calculer */
const champ = (v) => (v === null || v === undefined ? '∅' : String(v).replace(/\|/g, '||'));
function empreinte(l) {
  const s = [champ(l.cree_le), champ(l.vente_id), champ(l.numero), l.depot ? '1' : '0', champ(l.geste),
    champ(l.etat_avant), champ(l.etat_apres), l.admis ? '1' : '0', champ(l.motif), champ(l.cause),
    champ(l.utilisateur_id), champ(l.poste), champ(l.nb_lignes), champ(l.montant), champ(l.empreinte_precedente)].join('|');
  return crypto.createHash('sha256').update(s, 'utf8').digest('hex');
}

/* générateur à graine fixe (mulberry32) */
function hasard(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const deux = (n) => String(n).padStart(2, '0');
const horodatage = (d) => d.getFullYear() + '-' + deux(d.getMonth() + 1) + '-' + deux(d.getDate()) + ' '
  + deux(d.getHours()) + ':' + deux(d.getMinutes()) + ':' + deux(d.getSeconds());

/**
 * Lignes de `debut` (inclus) à `fin` (exclu), `parJour` lignes par jour entre 8 h et 20 h, chaînées derrière
 * `precedente`. Rend { lignes, derniere }.
 */
function generer({ debut, fin, parJour, precedente, graine }) {
  const r = hasard(graine || 2911);
  const lignes = [];
  let prec = precedente || ORIGINE;
  for (let j = new Date(debut.getFullYear(), debut.getMonth(), debut.getDate()); j < fin; j.setDate(j.getDate() + 1)) {
    const pas = Math.floor(12 * 3600 / parJour);
    for (let i = 0; i < parJour; i++) {
      const t = new Date(j.getFullYear(), j.getMonth(), j.getDate(), 8, 0, 0);
      t.setSeconds(i * pas + Math.floor(r() * pas));
      if (t >= fin) { break; }
      const g = GESTES[Math.floor(r() * GESTES.length)];
      const admis = r() > 0.05;
      const l = {
        cree_le: horodatage(t), vente_id: 'BANC-V' + Math.floor(r() * 1e9), numero: 'BANC' + Math.floor(r() * 1e6),
        depot: r() < 0.1, geste: g, etat_avant: ETATS[Math.floor(r() * ETATS.length)],
        etat_apres: ETATS[Math.floor(r() * ETATS.length)], admis, motif: admis ? null : 'Droit manquant | essai',
        cause: g === 'INTERROMPRE' ? 'SIGNAL_PERDU' : null, utilisateur_id: r() < 0.1 ? null : 'BANC-U' + Math.floor(r() * 8),
        poste: 'BANC-POSTE-' + Math.floor(r() * 5), nb_lignes: Math.floor(r() * 12), montant: r() < 0.1 ? null : Math.floor(r() * 250000),
        empreinte_precedente: prec
      };
      l.empreinte = empreinte(l);
      prec = l.empreinte;
      lignes.push(l);
    }
  }
  return { lignes, derniere: prec };
}

/* Parcours de vente (nettoyage du 29/11) : [geste, admis] ; le premier est une vente sans incident */
const PARCOURS = [
  [['DEBUT_SAISIE', 1]],
  [['DEBUT_SAISIE', 1], ['METTRE_EN_ATTENTE', 1], ['REPRENDRE_ATTENTE', 1]],
  [['DEBUT_SAISIE', 1], ['RETOUR_SUPPRIMER', 1]],
  [['DEBUT_SAISIE', 1], ['INTERROMPRE', 1], ['REPRENDRE_INTERROMPUE', 1]],
  [['DEBUT_SAISIE', 1], ['INTERROMPRE', 1], ['ABANDONNER_INTERROMPUE', 1]],
  [['DEBUT_SAISIE', 1], ['METTRE_EN_ATTENTE', 1], ['EXPIRER', 1]],
  [['DEBUT_SAISIE', 1], ['METTRE_EN_ATTENTE', 0]]
];

/**
 * Ventes de `debut` (inclus) à `fin` (exclu), `parJour` ventes par jour : 80 % sans incident (un DEBUT_SAISIE, vente
 * prise dans `propres`, des ventes réellement clôturées), 20 % avec incident ou refus (identifiants BANC-I…, aucune
 * vente en base). Gestes chaînés derrière `precedente`, dans l'ordre du temps.
 */
function genererVentes({ debut, fin, parJour, propres, precedente, graine }) {
  const r = hasard(graine || 2915);
  const gestes = [];
  let k = 0;
  for (let j = new Date(debut.getFullYear(), debut.getMonth(), debut.getDate()); j < fin; j.setDate(j.getDate() + 1)) {
    for (let i = 0; i < parJour; i++) {
      const propre = r() < 0.8 && k < propres.length;
      const parcours = propre ? PARCOURS[0] : PARCOURS[1 + Math.floor(r() * (PARCOURS.length - 1))];
      const vente = propre ? propres[k++] : 'BANC-I' + Math.floor(r() * 1e9);
      let t = new Date(j.getFullYear(), j.getMonth(), j.getDate(), 8, 0, 0);
      t.setSeconds(Math.floor(r() * 12 * 3600));
      parcours.forEach(([g, admis]) => {
        if (t < fin) { gestes.push({ t: new Date(t), vente, g, admis }); }
        t = new Date(t.getTime() + (1 + Math.floor(r() * 600)) * 1000);
      });
    }
  }
  gestes.sort((a, b) => a.t - b.t);
  let prec = precedente || ORIGINE;
  const lignes = gestes.map((x) => {
    const l = { cree_le: horodatage(x.t), vente_id: x.vente, numero: 'BANC' + Math.floor(r() * 1e6), depot: false, geste: x.g,
      etat_avant: 'EN_COURS', etat_apres: 'EN_COURS', admis: !!x.admis, motif: x.admis ? null : 'Droit manquant', cause: null,
      utilisateur_id: 'BANC-U' + Math.floor(r() * 8), poste: 'BANC-POSTE-' + Math.floor(r() * 5), nb_lignes: 1 + Math.floor(r() * 8),
      montant: Math.floor(r() * 90000), empreinte_precedente: prec };
    l.empreinte = empreinte(l);
    prec = l.empreinte;
    return l;
  });
  return { lignes, derniere: prec, ventesPropres: k };
}

const COLONNES = ['cree_le', 'vente_id', 'numero', 'depot', 'geste', 'etat_avant', 'etat_apres', 'admis', 'motif', 'cause',
  'utilisateur_id', 'poste', 'nb_lignes', 'montant', 'empreinte_precedente', 'empreinte'];
const litteral = (v) => (v === null || v === undefined ? 'NULL' : typeof v === 'boolean' ? (v ? '1' : '0')
  : typeof v === 'number' ? String(v) : "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'");

/** Écrit les lignes en base par paquets (client mariadb, entrée standard). */
function inserer(env, base, lignes) {
  const f = path.join(os.tmpdir(), 'banc-journal-saisie-' + process.pid + '.sql');
  const blocs = [];
  for (let i = 0; i < lignes.length; i += 2000) {
    blocs.push('INSERT INTO vente_journal_saisie (' + COLONNES.join(',') + ') VALUES '
      + lignes.slice(i, i + 2000).map((l) => '(' + COLONNES.map((c) => litteral(l[c])).join(',') + ')').join(',') + ';\n');
  }
  fs.writeFileSync(f, blocs.join(''));
  const r = spawnSync('mariadb', [...env.MARIADB, '--default-character-set=utf8mb4', base], { input: fs.readFileSync(f), maxBuffer: 1 << 26 });
  fs.unlinkSync(f);
  if (r.status !== 0) { throw new Error('insertion du banc : ' + String(r.stderr)); }
}

module.exports = { ORIGINE, empreinte, generer, genererVentes, inserer, horodatage, hasard };
