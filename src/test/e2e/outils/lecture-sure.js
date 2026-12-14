/* LECTURES SQL SURES (13/12). Sur le poste local, le client mariadb (10.6.18, Windows) rend parfois une sortie VIDE avec
 * le code 0 et rien sur l'erreur standard : environ une lecture sur 100 a 200 (5 sur 300 depuis bash, 2 sur 400 depuis
 * Node). Les ecritures, elles, ne se perdent pas (300 INSERT sur 300). Un test qui lit alors un stock, un parametre ou
 * une liste de ventes recoit '' et se trompe (stock d'origine vide, remise impossible, ventes non retirees).
 *
 * Parade (validee par l'essai de pic : 0 ecart sur 602 lectures) : chaque LECTURE finit par une ligne temoin
 * « SELECT '#FIN-LECTURE#' » ; si la sortie ne se termine pas par ce temoin, la lecture est rejouee (8 essais au plus),
 * puis une erreur explicite remonte. Le temoin est retire : l'appelant recoit exactement la sortie d'origine.
 *
 * Seules les requetes faites uniquement de lectures (SELECT, WITH, SHOW, DESC, EXPLAIN, et SET / USE de session) sont
 * concernees : une ecriture n'est jamais rejouee, et sa sortie n'est pas touchee. Les formats de sortie autres que le
 * texte tabule (-E, -t, -X, -H, -v) ne sont pas touches non plus.
 *
 * outils/poste.js installe la parade sur child_process.execFileSync pour tout appel au client mariadb : elle vaut pour
 * tout module qui prend execFileSync APRES avoir charge outils/poste.js (ou audits/commun.js).
 */
const TEMOIN = '#FIN-LECTURE#';
const ESSAIS = 8;
const MOTS_LECTURE = /^(SELECT|WITH|SHOW|DESC|DESCRIBE|EXPLAIN|SET|USE|VALUES)$/i;
const MOTS_RESULTAT = /^(SELECT|WITH|SHOW|DESC|DESCRIBE|EXPLAIN|VALUES)$/i;

/* decoupe une requete en instructions de CODE : chaque chaine ou identifiant entre accents graves est vide (''), chaque
   commentaire ordinaire remplace par une espace ; rend null si une chaine ou un commentaire n'est pas ferme, ou si la
   requete porte un commentaire executable (barre-etoile suivi de « ! » ou de « M! » : du code que le serveur execute) */
function instructions(sql) {
  const s = String(sql);
  const parts = [];
  let code = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "'" || c === '"' || c === '`') {
      let j = i + 1;
      for (; j < s.length; j++) {
        if (s[j] === '\\' && c !== '`') { j++; continue; }
        if (s[j] === c) { if (s[j + 1] === c) { j++; continue; } break; }
      }
      if (j >= s.length) { return null; }
      code += c + c;
      i = j;
    } else if (c === '#' || (c === '-' && s[i + 1] === '-' && /[\s]/.test(s[i + 2] || ' '))) {
      const j = s.indexOf('\n', i);
      code += ' ';
      if (j < 0) { break; }
      i = j;
    } else if (c === '/' && s[i + 1] === '*') {
      if (s[i + 2] === '!' || (s[i + 2] === 'M' && s[i + 3] === '!')) { return null; }
      const j = s.indexOf('*/', i + 2);
      if (j < 0) { return null; }
      code += ' ';
      i = j + 1;
    } else if (c === ';') {
      parts.push(code);
      code = '';
    } else {
      code += c;
    }
  }
  parts.push(code);
  return parts;
}

/* premier mot d'une instruction de code, parentheses ouvrantes de tete ignorees ('' si instruction vide) */
function premierMot(instruction) {
  const s = String(instruction).replace(/^[\s(]+/, '');
  const m = /^[A-Za-z]+/.exec(s);
  return m ? m[0] : (s.trim() ? '?' : '');
}

/* effets de bord reconnus dans le code (hors chaines et commentaires) : ecriture de fichier ou de variable (INTO),
   sequences, verrous nommes, reglages globaux, commandes du client */
const EFFETS = /\\G|\bDELIMITER\b|\bINTO\b|\bNEXTVAL\s*\(|\bSETVAL\s*\(|\bNEXT\s+VALUE\s+FOR\b|\b(GET|RELEASE|RELEASE_ALL)_LOCK\s*\(|\bGLOBAL\b|\bPERSIST(_ONLY)?\b|@@GLOBAL\b|\bPASSWORD\b/i;

/* vrai si la requete n'est faite que de lectures et rend au moins un resultat : elle peut etre rejouee sans risque.
   Limite connue : un SELECT qui appelle une fonction stockee ecrivant en base n'est pas reconnu (aucun test ne le fait). */
function estLecture(sql) {
  const parts = instructions(sql);
  if (!parts || parts.some((p) => EFFETS.test(p))) { return false; }
  const mots = parts.map(premierMot).filter(Boolean);
  return mots.length > 0 && mots.every((m) => MOTS_LECTURE.test(m)) && mots.some((m) => MOTS_RESULTAT.test(m));
}

/* temoin propre a chaque appel : une donnee du resultat ne peut pas lui ressembler (Codex 13/12) */
const nouveauTemoin = () => TEMOIN.slice(0, -1) + '-' + require('crypto').randomBytes(6).toString('hex') + '#';

/* requete suivie de la ligne temoin ; le saut de ligne ferme un eventuel commentaire « -- » final */
function avecTemoin(sql, temoin) {
  return String(sql).replace(/[\s;]+$/, '') + "\n;SELECT '" + (temoin || TEMOIN) + "'";
}

/* sortie d'origine si la sortie se termine par le temoin (avec ou sans ligne d'en-tete du meme nom), sinon null */
function sansTemoin(sortie, temoin) {
  const s = String(sortie);
  const t = temoin || TEMOIN;
  const m = new RegExp('(^|\\n)(' + t + '\\r?\\n)?' + t + '\\r?\\n?$').exec(s);
  return m ? s.slice(0, m.index + m[1].length) : null;
}

/* options du client qui changent le format de sortie : le temoin n'y serait pas une ligne seule */
function formatTabule(args) {
  return !args.some((a) => /^--(vertical|table|xml|html|verbose)\b/.test(a) || /^-[A-Za-z]*[EtXHv]/.test(a) && !/^--/.test(a));
}

let rejeux = 0;

/* enveloppe d'execFileSync : appelee pour chaque appel au client mariadb */
/* « --unbuffered » (14/12) : mesure de la session inventaire, le client mariadb.exe perd parfois toute sa sortie
   (11 appels sur 400) et ne la perd plus avec --unbuffered (0 sur 1 200). Ajoute a tout appel du client qui ne le porte
   pas deja, apres les options --defaults-* et --no-defaults, qui doivent rester en tete de la ligne de commande. */
function avecUnbuffered(args) {
  if (args.some((a) => a === '--unbuffered' || a === '-n')) { return args; }
  let k = 0;
  while (k < args.length && /^--(no-defaults|print-defaults|defaults-file=|defaults-extra-file=|defaults-group-suffix=)/.test(String(args[k]))) { k++; }
  return args.slice(0, k).concat(['--unbuffered'], args.slice(k));
}

function envelopper(execFileSync) {
  return function (fichier, args, options) {
    if (!/(^|[\\/])mariadb(\.exe)?$/i.test(String(fichier)) || !Array.isArray(args)) { return execFileSync.apply(this, arguments); }
    args = avecUnbuffered(args);
    arguments[1] = args;
    const opts = options || {};
    if (opts.stdio && opts.stdio !== 'pipe' && !(Array.isArray(opts.stdio) && (opts.stdio[1] === 'pipe' || opts.stdio[1] === undefined))) {
      return execFileSync.apply(this, arguments);
    }
    /* requete : « -e x », « --execute x », « --execute=x », sinon l'entree standard */
    let i = args.findIndex((a) => a === '-e' || a === '--execute');
    let sql, poser, iSql = -1;
    if (i >= 0 && i + 1 < args.length) {
      sql = String(args[i + 1]); iSql = i + 1;
      poser = (t) => [args.slice(0, i + 1).concat([t], args.slice(i + 2)), opts];
    } else if ((i = args.findIndex((a) => /^--execute=/.test(a))) >= 0) {
      sql = args[i].slice('--execute='.length); iSql = i;
      poser = (t) => [args.slice(0, i).concat(['--execute=' + t], args.slice(i + 1)), opts];
    } else if (opts.input !== undefined && opts.input !== null) {
      sql = Buffer.isBuffer(opts.input) ? opts.input.toString('utf8') : String(opts.input);
      poser = (t) => [args, Object.assign({}, opts, { input: t })];
    } else {
      return execFileSync.apply(this, arguments);
    }
    if (!formatTabule(args.filter((a, k) => k !== iSql)) || !estLecture(sql)) { return execFileSync.apply(this, arguments); }
    const temoin = nouveauTemoin();
    const [a2, o2] = poser(avecTemoin(sql, temoin));
    for (let essai = 1; ; essai++) {
      const sortie = execFileSync.call(this, fichier, a2, o2);
      const texte = Buffer.isBuffer(sortie) ? sortie.toString('latin1') : String(sortie);
      const origine = sansTemoin(texte, temoin);
      if (origine !== null) { return Buffer.isBuffer(sortie) ? Buffer.from(origine, 'latin1') : origine; }
      if (essai >= ESSAIS) {
        throw new Error('Lecture SQL sans temoin de fin apres ' + ESSAIS + ' essais (sortie du client mariadb tronquee ou vide) : '
          + sql.slice(0, 200) + ' — sortie : ' + JSON.stringify(texte.slice(-200)));
      }
      rejeux++;
    }
  };
}

/* pose l'enveloppe sur child_process.execFileSync, une seule fois par processus (outils/poste.js, le validateur, et
   le prechargement « --require outils/lecture-sure-precharge.js » des tests lances par le validateur, qui couvre aussi
   les tests prenant execFileSync avant de charger outils/poste.js) */
function installer() {
  const cp = require('child_process');
  if (cp.lectureSureInstallee) { return; }
  cp.lectureSureInstallee = true;
  cp.execFileSync = envelopper(cp.execFileSync);
}

module.exports = { TEMOIN, ESSAIS, installer, instructions, premierMot, estLecture, avecTemoin, sansTemoin, formatTabule, envelopper, avecUnbuffered,
  rejeux: () => rejeux };
