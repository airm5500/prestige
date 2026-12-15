/* Traces d'essai : retirer ce que le test a cree, et rien d'autre.

   Certaines lignes sont creees par l'application elle-meme pendant le test (inventaire depuis l'ordonnancier,
   l'analyse article ou le detail du CA, morceau d'une suggestion eclatee...). Elles portent le libelle metier de
   l'application, pas la marque du test : un nettoyage par libelle ou par motif peut emporter une vraie ligne de
   l'officine (retour de Codex du 15/12, section 5). Elles sont donc retenues par leur identifiant : releve des
   identifiants avant l'action, difference apres. Les identifiants retenus sont aussi ecrits dans un journal du poste,
   pour qu'un passage interrompu (arret brutal, ou le « finally » ne s'execute pas) soit retire au passage suivant, et
   uniquement eux.

   Les leurres sont des lignes independantes, marquees ZZE2E, qui portent le meme libelle metier que les lignes de
   l'application : le test verifie a la fin qu'elles sont toujours la, puis les retire par leur identifiant. */
const fs = require('fs');
const os = require('os');
const path = require('path');
const ENV_E2E = require('../outils/poste');

const DOSSIER = path.join(os.tmpdir(), 'prestige-e2e-traces');

/** Une valeur SQL entre apostrophes (les identifiants viennent de la base, mais on ne s'y fie pas). */
function lit(v) { return "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'"; }

/** La liste SQL « ('a','b') » de valeurs ; jamais vide (« ('') » ne correspond a aucune ligne reelle). */
function liste(ids) { return '(' + (ids.length ? ids.map(lit).join(',') : "''") + ')'; }

/** Lignes non vides d'un resultat « -sN ». */
function lignes(s) { return String(s || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean); }

/** Journal des identifiants retenus, par test, par base et par cle (table ou nature de ligne). */
function journal(nomTest) {
  const fichier = path.join(DOSSIER, nomTest + '-' + ENV_E2E.BASE + '.json');
  const charger = () => { try { return JSON.parse(fs.readFileSync(fichier, 'utf8')); } catch (e) { return {}; } };
  const ecrire = (o) => {
    fs.mkdirSync(DOSSIER, { recursive: true });
    if (Object.keys(o).length) { fs.writeFileSync(fichier, JSON.stringify(o)); } else { fs.rmSync(fichier, { force: true }); }
  };
  return {
    fichier,
    lire: (cle) => (charger()[cle] || []).slice(),
    ajouter: (cle, ids) => {
      const o = charger();
      o[cle] = Array.from(new Set((o[cle] || []).concat(ids)));
      ecrire(o);
    },
    oublier: (cle) => { const o = charger(); delete o[cle]; ecrire(o); }
  };
}

/** Inventaires crees par l'application pendant le test (t_inventaire et ses lignes t_inventaire_famille). */
function inventaires(q, exec, nomTest) {
  const j = journal(nomTest);
  const CLE = 't_inventaire';
  /* Le libelle metier est dans le nom (ordonnancier, analyse article) ou dans la description (« Inventaire issu ... »
     depuis le CA ou un ajustement : le nom est alors generique, « Inventaire reserve-TOUS <date> ») : le releve
     regarde les deux. Seule la difference avant / apres est retenue, jamais le motif lui-meme. */
  const parNom = (motif) => lignes(q('SELECT lg_INVENTAIRE_ID FROM t_inventaire WHERE str_NAME LIKE ' + lit(motif)
    + ' OR str_DESCRIPTION LIKE ' + lit(motif)));
  const supprimer = (ids) => {
    if (!ids.length) { return; }
    exec('DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID IN ' + liste(ids) + ';'
      + ' DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID IN ' + liste(ids) + ';');
  };
  return {
    /** Identifiants des inventaires de ce libelle, avant l'action du test. */
    releve: (motif) => new Set(parNom(motif)),
    /** Inventaires de ce libelle apparus depuis le releve : ce sont ceux du test ; ils sont retenus. */
    retenir: (motif, avant) => {
      const nouveaux = parNom(motif).filter((id) => !avant.has(id));
      if (nouveaux.length) { j.ajouter(CLE, nouveaux); }
      return nouveaux;
    },
    /** Inventaires retenus (ce passage ou un passage interrompu). */
    retenus: () => j.lire(CLE),
    /** Retire les inventaires retenus, et eux seuls, avec leurs lignes. */
    retirer: () => { const ids = j.lire(CLE); supprimer(ids); j.oublier(CLE); return ids; },
    /** Leurre : un inventaire independant de meme libelle, avec une ligne, qui doit survivre au nettoyage. */
    leurre: (id, nom, date) => {
      exec('DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = ' + lit(id) + ';'
        + ' DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = ' + lit(id) + ';'
        + ' INSERT INTO t_inventaire (lg_INVENTAIRE_ID, str_NAME, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED,'
        + ' dt_UPDATED, lg_USER_ID, lg_EMPLACEMENT_ID) SELECT ' + lit(id) + ', ' + lit(nom) + ', ' + lit(nom) + ", 'unique', 'enable', "
        + (date ? lit(date) : 'NOW()') + ', ' + (date ? lit(date) : 'NOW()') + ", lg_USER_ID, '1' FROM t_user"
        + ' WHERE str_LOGIN = ' + lit(ENV_E2E.LOGIN) + ' LIMIT 1;'
        + ' INSERT INTO t_inventaire_famille (lg_INVENTAIRE_ID, int_NUMBER, int_NUMBER_INIT, str_STATUT, dt_CREATED,'
        + " dt_UPDATED, str_COMMENTAIRE) VALUES (" + lit(id) + ", 0, 0, 'enable', NOW(), NOW(), 'ZZE2E leurre');");
      return {
        present: () => q('SELECT CONCAT((SELECT COUNT(*) FROM t_inventaire WHERE lg_INVENTAIRE_ID = ' + lit(id) + "), '|',"
          + ' (SELECT COUNT(*) FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = ' + lit(id) + '))') === '1|1',
        retirer: () => supprimer([id])
      };
    }
  };
}

module.exports = { journal, inventaires, lit, liste, lignes };
