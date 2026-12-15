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

/** Journal des identifiants retenus, par test, par base et par cle (table ou nature de ligne).
    Un journal illisible (arret pendant l'ecriture, fichier abime) est signale et garde : il n'est jamais lu comme
    vide. L'ecriture passe par un fichier temporaire renomme ensuite. */
function journal(nomTest) {
  const fichier = path.join(DOSSIER, nomTest + '-' + ENV_E2E.BASE + '.json');
  const charger = () => {
    let texte;
    try { texte = fs.readFileSync(fichier, 'utf8'); } catch (e) { if (e.code === 'ENOENT') { return {}; } throw e; }
    try { return JSON.parse(texte); } catch (e) {
      throw new Error('journal des traces d\'essai illisible, garde pour examen : ' + fichier);
    }
  };
  const ecrire = (o) => {
    fs.mkdirSync(DOSSIER, { recursive: true });
    if (!Object.keys(o).length) { fs.rmSync(fichier, { force: true }); return; }
    const provisoire = fichier + '.' + process.pid + '.tmp';
    fs.writeFileSync(provisoire, JSON.stringify(o));
    fs.renameSync(provisoire, fichier);
  };
  return {
    fichier,
    lire: (cle) => (charger()[cle] || []).slice(),
    ajouter: (cle, entrees) => {
      const o = charger();
      const deja = new Set((o[cle] || []).map((x) => JSON.stringify(x)));
      o[cle] = (o[cle] || []).concat(entrees.filter((x) => !deja.has(JSON.stringify(x))));
      ecrire(o);
    },
    /** Retire du journal les entrees donnees (et elles seules : une entree ajoutee entre-temps reste). */
    enlever: (cle, entrees) => {
      const o = charger();
      const a = new Set(entrees.map((x) => JSON.stringify(x)));
      o[cle] = (o[cle] || []).filter((x) => !a.has(JSON.stringify(x)));
      if (!o[cle].length) { delete o[cle]; }
      ecrire(o);
    },
    oublier: (cle) => { const o = charger(); delete o[cle]; ecrire(o); }
  };
}

/** Inventaires crees par l'application pendant le test (t_inventaire et ses lignes t_inventaire_famille). */
function inventaires(q, exec, nomTest) {
  const j = journal(nomTest);
  const CLE = 't_inventaire';
  const COLONNES = ['str_NAME', 'str_DESCRIPTION'];
  const tous = () => lignes(q('SELECT lg_INVENTAIRE_ID FROM t_inventaire'));
  /* Le libelle metier est dans le nom (ordonnancier, analyse article) ou dans la description (« Inventaire issu ... »
     depuis le CA ou un ajustement : le nom est alors generique, « Inventaire reserve-TOUS <date> »). Le test dit
     quelle colonne porte son libelle. Le motif ne sert qu'a reconnaitre la ligne parmi les NOUVELLES. */
  const parMotif = (motif, colonne) => {
    if (COLONNES.indexOf(colonne) < 0) { throw new Error('colonne inconnue : ' + colonne); }
    // nom en hexadecimal, en dernier apres un espace : ni espace de fin rogne, ni caractere echappe par le client
    return lignes(q('SELECT CONCAT(lg_INVENTAIRE_ID, \' \', HEX(IFNULL(str_NAME, \'\'))) FROM t_inventaire WHERE '
      + colonne + ' LIKE ' + lit(motif))).map((l) => {
      const i = l.lastIndexOf(' ');
      return i < 0 ? { id: l, hex: '' } : { id: l.slice(0, i), hex: l.slice(i + 1) };
    });
  };
  /* Suppression par identifiant ET nom tel qu'il etait a la creation (compare en binaire) : une autre ligne qui
     reprendrait l'identifiant (base restauree) n'est pas touchee. */
  const supprimer = (entrees) => {
    entrees.forEach((e) => {
      const cle = 'lg_INVENTAIRE_ID = ' + lit(e.id) + ' AND HEX(IFNULL(str_NAME, \'\')) = ' + lit(String(e.hex).replace(/[^0-9A-F]/g, ''));
      exec('DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID IN (SELECT lg_INVENTAIRE_ID FROM t_inventaire WHERE ' + cle + ');'
        + ' DELETE FROM t_inventaire WHERE ' + cle + ';');
    });
  };
  return {
    /** Identifiants de TOUS les inventaires, avant l'action du test : un inventaire ancien qui prendrait le libelle
        pendant le test (description modifiee) n'est donc jamais pris pour un nouveau. */
    releve: () => new Set(tous()),
    /** Inventaires apparus depuis le releve et portant le libelle dans la colonne donnee. S'il n'y en a pas exactement
        « attendu » (un autre poste en a cree un en meme temps, ou la creation a echoue), aucun n'est retenu : dans le
        doute, le test laisse une ligne plutot que d'en supprimer une qui n'est pas a lui. */
    retenir: (motif, avant, attendu, colonne) => {
      const nouveaux = parMotif(motif, colonne || 'str_NAME').filter((e) => !avant.has(e.id));
      if (attendu !== undefined && nouveaux.length !== attendu) { return []; }
      if (nouveaux.length) { j.ajouter(CLE, nouveaux); }
      return nouveaux.map((e) => e.id);
    },
    /** Identifiants des inventaires retenus (ce passage ou un passage interrompu). */
    retenus: () => j.lire(CLE).map((e) => e.id),
    /** Retire les inventaires retenus, et eux seuls, avec leurs lignes ; rend leurs identifiants. */
    retirer: () => { const e = j.lire(CLE); supprimer(e); j.enlever(CLE, e); return e.map((x) => x.id); },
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
        retirer: () => exec('DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID = ' + lit(id) + ';'
          + ' DELETE FROM t_inventaire WHERE lg_INVENTAIRE_ID = ' + lit(id) + ';')
      };
    }
  };
}

module.exports = { journal, inventaires, lit, liste, lignes };
