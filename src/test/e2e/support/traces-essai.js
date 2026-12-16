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
    let o;
    try { o = JSON.parse(texte); } catch (e) {
      throw new Error('journal des traces d\'essai illisible, garde pour examen : ' + fichier);
    }
    // un objet dont chaque cle porte une liste ; tout autre contenu est refuse, jamais lu comme vide
    if (!o || typeof o !== 'object' || Array.isArray(o) || Object.keys(o).some((k) => !Array.isArray(o[k]))) {
      throw new Error('journal des traces d\'essai invalide, garde pour examen : ' + fichier);
    }
    return o;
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

/** Hexadecimal majuscule d'une chaine UTF-8, comme HEX() de MariaDB sur une colonne utf8. */
function hex(texte) { return Buffer.from(String(texte), 'utf8').toString('hex').toUpperCase(); }
function deHex(h) { return Buffer.from(h, 'hex').toString('utf8'); }
const HEXA = /^(?:[0-9A-F]{2})*$/;

/** Inventaires crees par l'application pendant le test (t_inventaire et ses lignes t_inventaire_famille). */
function inventaires(q, exec, nomTest) {
  const j = journal(nomTest);
  const CLE = 't_inventaire';
  const COLONNES = ['str_NAME', 'str_DESCRIPTION'];
  /* Identifiants et noms lus en hexadecimal : ni espace rogne (debut, fin, nom vide), ni caractere echappe par le
     client mariadb ; un espace separe les deux champs, qu'aucun hexadecimal ne contient. */
  const tous = () => lignes(q('SELECT HEX(lg_INVENTAIRE_ID) FROM t_inventaire')).map(deHex);
  /* Le libelle metier est dans le nom (ordonnancier, analyse article) ou dans la description (« Inventaire issu ... »
     depuis le CA ou un ajustement : le nom est alors generique, « Inventaire reserve-TOUS <date> »). Le test dit
     quelle colonne porte son libelle. Le motif ne sert qu'a reconnaitre la ligne parmi les NOUVELLES. */
  const parMotif = (motif, colonne) => {
    if (COLONNES.indexOf(colonne) < 0) { throw new Error('colonne inconnue : ' + colonne); }
    return lignes(q("SELECT CONCAT(HEX(lg_INVENTAIRE_ID), ' ', HEX(IFNULL(str_NAME, ''))) FROM t_inventaire WHERE "
      + colonne + ' LIKE ' + lit(motif))).map((l) => {
      const [hid, hnom] = l.split(' ');
      return { id: deHex(hid), hex: hnom || '' };
    });
  };
  /* Une entree du journal : objet { id, hex } ; tout autre contenu (ancien format sans nom d'origine, hexadecimal
     abime) arrete la reprise et laisse le fichier en l'etat. */
  const entrees = () => {
    const e = j.lire(CLE);
    const mauvaise = e.find((x) => !x || typeof x !== 'object' || typeof x.id !== 'string' || !x.id
      || typeof x.hex !== 'string' || !HEXA.test(x.hex));
    if (mauvaise !== undefined) {
      throw new Error('journal des traces d\'essai invalide (entree ' + JSON.stringify(mauvaise) + '), garde pour examen : '
        + j.fichier);
    }
    return e;
  };
  /* La ligne de cette entree : meme identifiant (aussi compare en hexadecimal : « = » ignore les espaces de fin) ET
     meme nom qu'a la creation. Une autre ligne qui reprendrait l'identifiant (base restauree) n'est pas touchee. */
  const cle = (e) => 'lg_INVENTAIRE_ID = ' + lit(e.id) + " AND HEX(lg_INVENTAIRE_ID) = '" + hex(e.id) + "'"
    + " AND HEX(IFNULL(str_NAME, '')) = '" + e.hex + "'";
  const compte = (condition) => Number(q('SELECT COUNT(*) FROM t_inventaire WHERE ' + condition));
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
    retenus: () => entrees().map((e) => e.id),
    /** Retire les inventaires retenus, et eux seuls, avec leurs lignes ; rend les identifiants effectivement retires.
        Une entree dont l'identifiant existe encore sous un autre nom reste au journal (rien n'est supprime). */
    retirer: () => {
      const e = entrees();
      const retires = [], finies = [];
      e.forEach((x) => {
        if (compte(cle(x)) === 1) {
          exec('DELETE FROM t_inventaire_famille WHERE lg_INVENTAIRE_ID IN (SELECT lg_INVENTAIRE_ID FROM t_inventaire WHERE '
            + cle(x) + '); DELETE FROM t_inventaire WHERE ' + cle(x) + ';');
          if (compte(cle(x)) === 0) { retires.push(x.id); }
        }
        if (compte("HEX(lg_INVENTAIRE_ID) = '" + hex(x.id) + "'") === 0) { finies.push(x); }
      });
      j.enlever(CLE, finies);
      return retires;
    },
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
