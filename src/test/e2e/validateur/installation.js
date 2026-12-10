/* VALIDATEUR DE PRODUCTION : REGLES DE L'INSTALLATION D'UN DOMAINE PAYARA (constats de production des 07 et 08/12).
 *
 * Moaye tournait avec 5 fils HTTP (reglage d'origine de Payara) au lieu des 32 poses par
 * outils/officine/1-configurer-payara.ps1 ; a Capitale, des postes perdaient la base (coupure reseau sans delai, essais
 * de connexion pendant la requete). Le validateur jouait sur un domaine local deja regle : il ne pouvait pas le voir.
 *
 * Ce fichier ne fait que LIRE et JUGER : lireDomaine(xml) extrait les reglages de domain.xml (config « server-config »),
 * juger(etat) rend la liste des controles { nom, ok, critique, detail }. Aucun mot de passe : les proprietes du pool dont
 * le nom contient « password » ou « user » ne sont jamais extraites. Regles verifiees par test-installation-regles.js.
 *
 * Valeurs par defaut de Payara 5 (lues sur l'API d'administration de domain2 le 10/12) : http-thread-pool 5 fils
 * (min 5), pool JDBC 32 connexions, attente 60 000 ms, verification des connexions coupee (methode « table »), aucun
 * essai de connexion, pool conserve sur une connexion morte, aucun delai de requete.
 */

const DEFAUT_FILS = { max: 5, min: 5 };
const DEFAUT_POOL = { 'max-pool-size': '32', 'steady-pool-size': '8', 'max-wait-time-in-millis': '60000',
  'is-connection-validation-required': 'false', 'connection-validation-method': 'table', 'fail-all-connections': 'false',
  'connection-creation-retry-attempts': '0', 'statement-timeout-in-seconds': '-1', 'idle-timeout-in-seconds': '300' };
/* attendu, comme le pose 1-configurer-payara.ps1 */
const ATTENDU = { filsMax: 32, filsMin: 8, poolMax: 32, xmxMinMo: 2048, attenteMaxMs: 60000, connectTimeoutMaxMs: 30000, socketTimeoutMinMs: 60000 };

/* attributs entre guillemets doubles ou simples, espaces permis autour de « = » (retour Codex du 10/12, point 3) */
const attributs = (balise) => { const a = {}; for (const m of balise.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) { a[m[1]] = m[2] !== undefined ? m[2] : m[3]; } return a; };
const nomRe = (nom) => String(nom).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function bloc(xml, ouvrant, nom) {
  const re = new RegExp('<' + ouvrant + '\\b[^>]*\\bname\\s*=\\s*["\']' + nomRe(nom) + '["\'][^>]*>', 'g');
  const m = re.exec(xml);
  if (!m) { return null; }
  const fin = xml.indexOf('</' + ouvrant + '>', m.index);
  return { tete: m[0], corps: xml.slice(m.index, fin < 0 ? xml.length : fin) };
}

/* taille en Mo d'une option -Xmx (512m, 4g, 4096M, 2147483648) */
function enMo(v) {
  const m = String(v || '').match(/^(\d+)([kKmMgGtT]?)$/);
  if (!m) { return null; }
  const n = Number(m[1]), u = m[2].toLowerCase();
  return u === 'k' ? Math.floor(n / 1024) : u === 'm' ? n : u === 'g' ? n * 1024 : u === 't' ? n * 1024 * 1024 : Math.floor(n / 1048576);
}

/* options : port (port de l'URL jouee : ecouteur qui la sert), jndi (ressource JDBC de l'application, persistence.xml).
   Retour Codex du 10/12 : commentaires retires (point 3) ; configuration du serveur « server » par config-ref, ecouteur
   de l'URL, pool de la ressource JNDI (point 2). */
function lireDomaine(xmlBrut, options) {
  const o = options || {};
  const xml = String(xmlBrut || '').replace(/<!--[\s\S]*?-->/g, '');
  const serveur = (xml.match(/<server\b[^>]*\bname\s*=\s*["']server["'][^>]*>/) || [])[0];
  const nomConfig = (serveur && attributs(serveur)['config-ref']) || 'server-config';
  const config = bloc(xml, 'config', nomConfig);
  const c = config ? config.corps : '';
  const r = { configTrouvee: !!config, config: nomConfig };
  /* fils : ceux de l'ecouteur qui sert le port de l'URL, sinon http-listener-1 */
  const ecouteurs = [...c.matchAll(/<network-listener\b[^>]*>/g)].map((m) => m[0]);
  const ecouteur = (o.port && ecouteurs.find((e) => attributs(e).port === String(o.port))) || ecouteurs.find((e) => attributs(e).name === 'http-listener-1');
  const ea = ecouteur ? attributs(ecouteur) : {};
  r.portHttp = ea.port || null;
  r.ecouteur = ea.name || null;
  r.poolFils = ea['thread-pool'] || 'http-thread-pool';
  const tp = (c.match(new RegExp('<thread-pool\\b[^>]*\\bname\\s*=\\s*["\']' + nomRe(r.poolFils) + '["\'][^>]*>')) || [])[0];
  const ta = tp ? attributs(tp) : {};
  r.fils = { max: ta['max-thread-pool-size'] !== undefined ? Number(ta['max-thread-pool-size']) : DEFAUT_FILS.max,
    min: ta['min-thread-pool-size'] !== undefined ? Number(ta['min-thread-pool-size']) : DEFAUT_FILS.min,
    explicite: ta['max-thread-pool-size'] !== undefined };
  const admin = ecouteurs.find((e) => attributs(e).name === 'admin-listener');
  r.portAdmin = admin ? (attributs(admin).port || null) : null;
  /* options Java de server-config */
  const jc = (c.match(/<java-config\b[\s\S]*?<\/java-config>/) || [''])[0];
  r.jvm = [...jc.matchAll(/<jvm-options>([^<]*)<\/jvm-options>/g)].map((m) => m[1].trim());
  const xmx = r.jvm.filter((o) => /^-Xmx/.test(o)).pop();
  r.xmxMo = xmx ? enMo(xmx.slice(4)) : null;
  r.vidageMemoire = r.jvm.some((o) => /^-XX:\+HeapDumpOnOutOfMemoryError$/.test(o));
  /* pool JDBC de l'application : celui de la ressource JNDI (jdbc/__laborex_pool), sinon laborex_pool, sinon le premier
     pool MySQL/MariaDB */
  const ressource = [...xml.matchAll(/<jdbc-resource\b[^>]*>/g)].map((m) => attributs(m[0])).find((a) => a['jndi-name'] === (o.jndi || 'jdbc/__laborex_pool'));
  r.jndi = ressource ? ressource['jndi-name'] : null;
  let p = ressource ? bloc(xml, 'jdbc-connection-pool', ressource['pool-name']) : null;
  if (!p) { p = bloc(xml, 'jdbc-connection-pool', 'laborex_pool'); }
  if (!p) {
    const m = xml.match(/<jdbc-connection-pool\b[^>]*datasource-classname="[^"]*(mysql|mariadb)[^"]*"[^>]*>/i);
    if (m) { p = bloc(xml, 'jdbc-connection-pool', attributs(m[0]).name); }
  }
  if (p) {
    const a = Object.assign({}, DEFAUT_POOL, attributs(p.tete));
    const props = {};
    for (const m of p.corps.matchAll(/<property\b[^>]*>/g)) {
      const pa = attributs(m[0]);
      /* jamais de secret : mot de passe, utilisateur, ni URL (elle peut porter user= et password=, retour Codex point 8) */
      if (pa.name && !/password|user|pwd|url|secret|cred/i.test(pa.name)) { props[pa.name] = pa.value; }
    }
    r.pool = { nom: a.name, attributs: a, proprietes: props, base: props.databaseName || props.DatabaseName || null,
      serveur: props.serverName || null, port: props.portNumber || props.port || null };
    delete r.pool.attributs.password;
  }
  return r;
}

/* version majeure de Java a partir de la sortie de « java -version » */
function versionJava(sortie) {
  const m = String(sortie || '').match(/version "(\d+)(?:\.(\d+))?[^"]*"/);
  if (!m) { return null; }
  return m[1] === '1' ? Number(m[2]) : Number(m[1]);
}

/* format d'un magasin de cles d'apres ses premiers octets : JKS (FE ED FE ED) ou PKCS12 (sequence DER 30 82) */
function formatMagasin(octets) {
  if (!octets || octets.length < 2) { return 'inconnu'; }
  if (octets[0] === 0xfe && octets[1] === 0xed) { return 'JKS'; }
  if (octets[0] === 0x30) { return 'PKCS12'; }
  return 'inconnu';
}

/* dossier du domaine dans la ligne de commande Java (-Dcom.sun.aas.instanceRoot=...), argument entier entre guillemets,
   valeur entre guillemets ou nue (retour Codex du 10/12, point 4) */
function instanceRoot(cmd) {
  const m = String(cmd || '').match(/"-Dcom\.sun\.aas\.instanceRoot=([^"]+)"|-Dcom\.sun\.aas\.instanceRoot="([^"]+)"|-Dcom\.sun\.aas\.instanceRoot=(\S+)/);
  return m ? (m[1] || m[2] || m[3]) : null;
}
/* -Xmx de la ligne de commande : le dernier compte, comme pour la JVM */
function xmxDeLigne(cmd) {
  const t = [...String(cmd || '').matchAll(/(?:^|\s)"?-Xmx(\w+)/g)].map((x) => x[1]);
  return t.length ? enMo(t[t.length - 1]) : null;
}
/* reponse de _get-restart-required : true / false explicites, sinon inconnu (null) (retour Codex point 5) */
function lireRedemarrage(statut, corps) {
  if (statut !== 200) { return null; }
  try {
    const v = JSON.parse(corps).extraProperties.entity.restartRequired;
    return v === true || v === 'true' ? true : v === false || v === 'false' ? false : null;
  } catch (e) { return null; }
}

/* comparaison des versions Flyway (8.3.10 > 8.3.9) */
function compareVersions(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { if ((x[i] || 0) !== (y[i] || 0)) { return (x[i] || 0) - (y[i] || 0); } }
  return 0;
}

/* etat = { domaine: lireDomaine(xml), processus: { trouve, xmxMo, java } | null, magasins: { 'keystore.jks': 'PKCS12', ... },
 *          redemarrageRequis: true | false | null (administration injoignable), memoirePosteMo,
 *          flyway: { depot: [versions], appliquees: [versions passees], echouees: [versions en echec] } | null } */
function juger(etat) {
  const out = [];
  const c = (nom, ok, critique, detail) => out.push({ nom, ok: !!ok, critique: critique !== false, detail: detail === undefined ? '' : String(detail) });
  const d = etat.domaine || {};
  c('domain.xml lisible, configuration « server-config » trouvee', d.configTrouvee, true);
  /* fils HTTP */
  const f = d.fils || DEFAUT_FILS;
  c('Fils HTTP (' + (d.poolFils || 'http-thread-pool') + ') : au moins ' + ATTENDU.filsMax + ' au plus', f.max >= ATTENDU.filsMax, true,
    'max ' + f.max + (f.explicite ? '' : ' (non regle dans domain.xml : valeur d\'origine de Payara)')
      + (f.max <= 5 ? ' ; 5 fils = reglage d\'origine (Moaye 07/12) : 5 requetes a la fois, les caisses attendent derriere les etats lourds' : ''));
  c('Fils HTTP : au moins ' + ATTENDU.filsMin + ' toujours prets', f.min >= ATTENDU.filsMin, false, 'min ' + f.min);
  c('Fils HTTP : minimum inferieur ou egal au maximum', f.min <= f.max, true, 'min ' + f.min + ', max ' + f.max);
  /* pool JDBC */
  const p = d.pool;
  c('Pool JDBC de l\'application trouve', !!p, true, p ? p.nom + ' -> base ' + p.base + ' (' + p.serveur + ':' + p.port + ')' : 'aucun pool MySQL/MariaDB');
  if (p) {
    const a = p.attributs, props = p.proprietes;
    const max = Number(a['max-pool-size']), steady = Number(a['steady-pool-size']);
    c('Pool JDBC : au moins ' + ATTENDU.poolMax + ' connexions', max >= ATTENDU.poolMax, true, 'max-pool-size ' + max);
    c('Pool JDBC : au moins autant de connexions que de fils HTTP', max >= f.max, true, max + ' connexions pour ' + f.max + ' fils');
    c('Pool JDBC : taille stable inferieure ou egale au maximum', steady <= max, true, 'steady ' + steady + ', max ' + max);
    const attente = Number(a['max-wait-time-in-millis']);
    c('Pool JDBC : attente d\'une connexion bornee (1 a ' + ATTENDU.attenteMaxMs + ' ms)', attente > 0 && attente <= ATTENDU.attenteMaxMs, true,
      'max-wait-time-in-millis ' + attente + (attente === 0 ? ' (attente sans fin : la caisse fige si le pool est plein)' : ''));
    const methode = a['connection-validation-method'];
    const methodeOk = methode === 'custom-validation' ? !!a['validation-classname'] : methode === 'table' ? !!a['validation-table-name'] : ['auto-commit', 'meta-data'].includes(methode);
    c('Pool JDBC : connexions verifiees avant emploi', a['is-connection-validation-required'] === 'true' && methodeOk, true,
      'is-connection-validation-required ' + a['is-connection-validation-required'] + ', methode ' + methode
        + (a['validation-classname'] ? ' (' + a['validation-classname'].split('.').pop() + ')' : '') + (methodeOk ? '' : ', methode incomplete'));
    const fini = (v) => (/^\d+$/.test(String(v)) ? Number(v) : 0);
    const ct = fini(props.connectTimeout), st = fini(props.socketTimeout);
    c('Pool JDBC : delai de connexion a la base borne (1 a ' + ATTENDU.connectTimeoutMaxMs + ' ms)', ct > 0 && ct <= ATTENDU.connectTimeoutMaxMs, true,
      'connectTimeout ' + (props.connectTimeout === undefined ? 'absent (sans fin)' : ct + ' ms'));
    c('Pool JDBC : delai de lecture borne (au moins ' + ATTENDU.socketTimeoutMinMs + ' ms, jamais sans fin)', st >= ATTENDU.socketTimeoutMinMs, true,
      'socketTimeout ' + (props.socketTimeout === undefined ? 'absent (sans fin : une coupure du reseau fige la caisse, Capitale 07/12)' : st + ' ms'));
    c('Pool JDBC : tcpKeepAlive', String(props.tcpKeepAlive).toLowerCase() === 'true', false, 'tcpKeepAlive ' + (props.tcpKeepAlive || 'absent'));
    c('Pool JDBC : aucun essai de connexion pendant la requete, pool conserve (Capitale 08/12, H)',
      a['fail-all-connections'] === 'false' && Number(a['connection-creation-retry-attempts']) === 0, true,
      'fail-all-connections ' + a['fail-all-connections'] + ', connection-creation-retry-attempts ' + a['connection-creation-retry-attempts']);
    c('Pool JDBC : delai de requete absent ou d\'au moins 300 s (les etats longs)', Number(a['statement-timeout-in-seconds']) < 0 || Number(a['statement-timeout-in-seconds']) >= 300, false,
      'statement-timeout-in-seconds ' + a['statement-timeout-in-seconds']);
  }
  /* memoire */
  c('Memoire Java (-Xmx) d\'au moins ' + ATTENDU.xmxMinMo / 1024 + ' Go dans domain.xml', d.xmxMo !== null && d.xmxMo >= ATTENDU.xmxMinMo, true,
    d.xmxMo === null ? '-Xmx absent' : d.xmxMo + ' Mo');
  if (etat.memoirePosteMo && d.xmxMo) {
    c('Memoire Java : au plus 75 % de la memoire du poste', d.xmxMo <= 0.75 * etat.memoirePosteMo, false, d.xmxMo + ' Mo sur ' + etat.memoirePosteMo + ' Mo');
  }
  c('Image de la memoire en cas de saturation (-XX:+HeapDumpOnOutOfMemoryError)', d.vidageMemoire, false);
  /* processus en marche */
  const pr = etat.processus;
  c('Processus Java du domaine en marche', pr && pr.trouve, true, pr && pr.trouve ? 'java ' + pr.java + (pr.executable ? ' (' + pr.executable + ')' : '') : 'introuvable');
  if (pr && pr.trouve) {
    c('Memoire du processus en marche egale a domain.xml (domaine redemarre apres reglage)', pr.xmxMo === d.xmxMo, true,
      'processus ' + (pr.xmxMo === null ? '-Xmx absent' : pr.xmxMo + ' Mo') + ', domain.xml ' + d.xmxMo + ' Mo');
    /* un magasin illisible ou de format inconnu peut etre un PKCS12 : Java 17 exige aussi (retour Codex point 5) */
    const pkcs = Object.entries(etat.magasins || {}).filter(([, v]) => v !== 'JKS' && v !== 'absent').map(([k, v]) => k + (v === 'PKCS12' ? '' : ' (' + v + ')'));
    c('Java du domaine : 11 au moins', pr.java >= 11, true, 'java ' + pr.java);
    c('Java du domaine : 17 au moins si un magasin de cles est en PKCS12', !pkcs.length || pr.java >= 17, true,
      (pkcs.length ? pkcs.join(', ') + ' en PKCS12 ou inconnu' : 'magasins en JKS') + ', java ' + pr.java
        + (pkcs.length && pr.java < 17 ? ' : deploiement en echec (HmacPBESHA256 not available)' : ''));
  }
  if (etat.redemarrageRequis === null || etat.redemarrageRequis === undefined) {
    c('Aucun reglage en attente de redemarrage', false, false, 'administration du domaine injoignable : non verifie');
  } else {
    c('Aucun reglage en attente de redemarrage', etat.redemarrageRequis === false, true,
      etat.redemarrageRequis ? 'Payara signale des reglages poses mais non appliques : redemarrer le domaine' : 'aucun');
  }
  /* Flyway */
  const fl = etat.flyway;
  c('Base du pool lisible (historique Flyway)', !!fl, true, fl ? fl.base : 'illisible');
  if (fl) {
    const manquantes = fl.depot.filter((v) => !fl.appliquees.includes(v));
    c('Toutes les migrations Flyway du depot passees sur la base du pool', manquantes.length === 0, true,
      manquantes.length ? manquantes.length + ' manquante(s) : ' + manquantes.slice(0, 8).join(', ') : fl.depot.length + ' migrations, derniere ' + fl.depot[fl.depot.length - 1]);
    c('Aucune migration Flyway restee en echec dans l\'historique (sans reprise reussie)', fl.echouees.length === 0, true, fl.echouees.length ? fl.echouees.join(', ') : 'aucune');
  }
  return out;
}

module.exports = { lireDomaine, juger, versionJava, formatMagasin, enMo, compareVersions, instanceRoot, xmxDeLigne, lireRedemarrage, ATTENDU };
