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

const attributs = (balise) => { const a = {}; for (const m of balise.matchAll(/([\w-]+)="([^"]*)"/g)) { a[m[1]] = m[2]; } return a; };
function bloc(xml, ouvrant, nom) {
  const re = new RegExp('<' + ouvrant + '\\b[^>]*\\bname="' + nom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*>', 'g');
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

function lireDomaine(xml) {
  const config = bloc(xml, 'config', 'server-config');
  const c = config ? config.corps : '';
  const r = { configTrouvee: !!config };
  /* fils : ceux de l'ecouteur HTTP de l'application (http-listener-1), sinon http-thread-pool */
  const ecouteur = (c.match(/<network-listener\b[^>]*\bname="http-listener-1"[^>]*>/) || [])[0];
  const ea = ecouteur ? attributs(ecouteur) : {};
  r.portHttp = ea.port || null;
  r.poolFils = ea['thread-pool'] || 'http-thread-pool';
  const tp = (c.match(new RegExp('<thread-pool\\b[^>]*\\bname="' + r.poolFils + '"[^>]*>')) || [])[0];
  const ta = tp ? attributs(tp) : {};
  r.fils = { max: ta['max-thread-pool-size'] !== undefined ? Number(ta['max-thread-pool-size']) : DEFAUT_FILS.max,
    min: ta['min-thread-pool-size'] !== undefined ? Number(ta['min-thread-pool-size']) : DEFAUT_FILS.min,
    explicite: ta['max-thread-pool-size'] !== undefined };
  const admin = (c.match(/<network-listener\b[^>]*\bname="admin-listener"[^>]*>/) || [])[0];
  r.portAdmin = admin ? (attributs(admin).port || null) : null;
  /* options Java de server-config */
  const jc = (c.match(/<java-config\b[\s\S]*?<\/java-config>/) || [''])[0];
  r.jvm = [...jc.matchAll(/<jvm-options>([^<]*)<\/jvm-options>/g)].map((m) => m[1].trim());
  const xmx = r.jvm.filter((o) => /^-Xmx/.test(o)).pop();
  r.xmxMo = xmx ? enMo(xmx.slice(4)) : null;
  r.vidageMemoire = r.jvm.some((o) => /^-XX:\+HeapDumpOnOutOfMemoryError$/.test(o));
  /* pool JDBC de l'application : laborex_pool, sinon le premier pool MySQL/MariaDB */
  let p = bloc(xml, 'jdbc-connection-pool', 'laborex_pool');
  if (!p) {
    const m = xml.match(/<jdbc-connection-pool\b[^>]*datasource-classname="[^"]*(mysql|mariadb)[^"]*"[^>]*>/i);
    if (m) { p = bloc(xml, 'jdbc-connection-pool', attributs(m[0]).name); }
  }
  if (p) {
    const a = Object.assign({}, DEFAUT_POOL, attributs(p.tete));
    const props = {};
    for (const m of p.corps.matchAll(/<property\b[^>]*>/g)) {
      const pa = attributs(m[0]);
      if (pa.name && !/password|user|pwd/i.test(pa.name)) { props[pa.name] = pa.value; }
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
  if (!octets || octets.length < 2) { return null; }
  if (octets[0] === 0xfe && octets[1] === 0xed) { return 'JKS'; }
  if (octets[0] === 0x30) { return 'PKCS12'; }
  return 'inconnu';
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
    const ct = Number(props.connectTimeout || 0), st = Number(props.socketTimeout || 0);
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
    const pkcs = Object.entries(etat.magasins || {}).filter(([, v]) => v === 'PKCS12').map(([k]) => k);
    c('Java du domaine : 11 au moins', pr.java >= 11, true, 'java ' + pr.java);
    c('Java du domaine : 17 au moins si un magasin de cles est en PKCS12', !pkcs.length || pr.java >= 17, true,
      (pkcs.length ? pkcs.join(', ') + ' en PKCS12' : 'magasins en JKS') + ', java ' + pr.java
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
    c('Aucune migration Flyway en echec dans l\'historique', fl.echouees.length === 0, true, fl.echouees.length ? fl.echouees.join(', ') : 'aucune');
  }
  return out;
}

module.exports = { lireDomaine, juger, versionJava, formatMagasin, enMo, compareVersions, ATTENDU };
