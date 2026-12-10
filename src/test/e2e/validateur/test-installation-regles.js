/* VALIDATEUR : regles du module « installation » (installation.js), sans serveur.
 * Un domaine regle comme le pose outils/officine/1-configurer-payara.ps1 est juge bon ; chaque defaut vu en production
 * (Moaye : 5 fils ; Capitale : pool sans delais, essais de connexion pendant la requete ; magasin PKCS12 sous Java 11 ;
 * memoire d'origine ; migration manquante) rend un controle critique en echec, et un seul.
 * Lancement : node src/test/e2e/validateur/test-installation-regles.js
 */
const { lireDomaine, juger, versionJava, formatMagasin, enMo, instanceRoot, xmxDeLigne, lireRedemarrage } = require('./installation');

const res = [];
function ok(n, c, d) { res.push(!!c); console.log((c ? 'PASS' : 'FAIL') + '  ' + n + (d !== undefined ? '  [' + d + ']' : '')); }

/* domain.xml reduit, avec une config « default-config » piege (5 fils, 512m) qui ne doit pas etre lue */
function xml(o) {
  o = Object.assign({ fils: ' min-thread-pool-size="8" max-thread-pool-size="32"', xmx: '-Xmx4g', heap: true,
    pool: ' validation-classname="org.glassfish.api.jdbc.validation.MySQLConnectionValidation" connection-validation-method="custom-validation" is-connection-validation-required="true"',
    props: '<property name="connectTimeout" value="5000"></property><property name="socketTimeout" value="600000"></property><property name="tcpKeepAlive" value="true"></property>' }, o);
  return `<domain><resources>
  <jdbc-connection-pool datasource-classname="org.h2.jdbcx.JdbcDataSource" name="H2Pool" res-type="javax.sql.DataSource"></jdbc-connection-pool>
  <jdbc-connection-pool datasource-classname="com.mysql.jdbc.jdbc2.optional.MysqlDataSource" name="laborex_pool"${o.pool} res-type="javax.sql.DataSource">
    <property name="databaseName" value="officine"></property><property name="serverName" value="localhost"></property><property name="portNumber" value="3306"></property>
    <property name="password" value="SECRET-NE-PAS-AFFICHER"></property><property name="User" value="compte-secret"></property>${o.props}
  </jdbc-connection-pool></resources>
  <configs><config name="server-config">
    <java-config><jvm-options>-server</jvm-options><jvm-options>${o.xmx}</jvm-options>${o.heap ? '<jvm-options>-XX:+HeapDumpOnOutOfMemoryError</jvm-options>' : ''}</java-config>
    <network-config><network-listeners>
      <network-listener protocol="http-listener-1" port="8080" name="http-listener-1" thread-pool="http-thread-pool" transport="tcp"></network-listener>
      <network-listener protocol="admin-listener" port="4848" name="admin-listener" thread-pool="admin-thread-pool" transport="tcp"></network-listener>
    </network-listeners></network-config>
    <thread-pools><thread-pool name="admin-thread-pool" max-thread-pool-size="50"></thread-pool><thread-pool name="http-thread-pool"${o.fils}></thread-pool></thread-pools>
  </config><config name="default-config">
    <java-config><jvm-options>-Xmx512m</jvm-options></java-config>
    <thread-pools><thread-pool name="http-thread-pool"></thread-pool></thread-pools>
  </config></configs></domain>`;
}
const DEPOT = ['8.4.2', '8.4.3', '8.4.4'];
function etat(o, e) {
  return Object.assign({ domaine: lireDomaine(xml(o || {})), processus: { trouve: true, java: 17, xmxMo: 4096 }, magasins: { 'keystore.jks': 'PKCS12', 'cacerts.jks': 'JKS' },
    redemarrageRequis: false, memoirePosteMo: 16384, flyway: { base: 'officine', depot: DEPOT, appliquees: DEPOT.slice(), echouees: [] } }, e || {});
}
const critiquesKo = (et) => juger(et).filter((x) => x.critique && !x.ok);
const conseilsKo = (et) => juger(et).filter((x) => !x.critique && !x.ok);
const noms = (t) => t.map((x) => x.nom).join(' | ') || 'aucun';

/* installation correcte */
const bon = etat();
ok('Domaine regle par le script de configuration : aucun controle critique en echec', critiquesKo(bon).length === 0, noms(critiquesKo(bon)));
ok('Domaine regle par le script de configuration : aucun conseil en echec', conseilsKo(bon).length === 0, noms(conseilsKo(bon)));
ok('La config « default-config » n\'est pas lue a la place de « server-config »', bon.domaine.fils.max === 32 && bon.domaine.xmxMo === 4096, JSON.stringify(bon.domaine.fils) + ' ' + bon.domaine.xmxMo);
ok('Ports lus : HTTP de l\'application et administration', bon.domaine.portHttp === '8080' && bon.domaine.portAdmin === '4848');

/* secrets : jamais extraits */
const texte = JSON.stringify(bon) + JSON.stringify(juger(bon));
ok('Mot de passe et utilisateur du pool jamais extraits ni affiches', !/SECRET-NE-PAS-AFFICHER|compte-secret/.test(texte));

/* un defaut a la fois : exactement le bon controle critique tombe */
const cas = [
  ['Moaye 07/12 : fils non regles (5, valeur d\'origine)', etat({ fils: '' }), /Fils HTTP .* au moins 32/],
  ['fils regles explicitement a 5 (script -Annuler)', etat({ fils: ' min-thread-pool-size="5" max-thread-pool-size="5"' }), /Fils HTTP .* au moins 32/],
  ['fils 31 (juste sous le seuil)', etat({ fils: ' min-thread-pool-size="8" max-thread-pool-size="31"' }), /Fils HTTP .* au moins 32/],
  ['verification des connexions coupee', etat({ pool: ' validation-classname="org.glassfish.api.jdbc.validation.MySQLConnectionValidation" connection-validation-method="custom-validation"' }), /verifiees avant emploi/],
  ['verification demandee, methode « table » sans table', etat({ pool: ' is-connection-validation-required="true"' }), /verifiees avant emploi/],
  ['pool de 16 connexions', etat({ pool: bonPool(' max-pool-size="16"') }), [/au moins 32 connexions/, /autant de connexions que de fils/]],
  ['attente d\'une connexion sans fin (0)', etat({ pool: bonPool(' max-wait-time-in-millis="0"') }), /attente d'une connexion bornee/],
  ['Capitale 08/12 H : 6 essais et pool jete', etat({ pool: bonPool(' fail-all-connections="true" connection-creation-retry-attempts="6"') }), /aucun essai de connexion/],
  ['delai de connexion absent', etat({ props: '<property name="socketTimeout" value="600000"></property><property name="tcpKeepAlive" value="true"></property>' }), /delai de connexion/],
  ['delai de lecture a 0 (sans fin)', etat({ props: '<property name="connectTimeout" value="5000"></property><property name="socketTimeout" value="0"></property><property name="tcpKeepAlive" value="true"></property>' }), /delai de lecture/],
  ['memoire d\'origine 512m', etat({ xmx: '-Xmx512m' }, { processus: { trouve: true, java: 17, xmxMo: 512 } }), /Memoire Java \(-Xmx\)/],
  ['memoire reglee mais domaine non redemarre', etat({}, { processus: { trouve: true, java: 17, xmxMo: 512 } }), /processus en marche egale/],
  ['magasin PKCS12 et Java 11 (domain3, 29/11)', etat({}, { processus: { trouve: true, java: 11, xmxMo: 4096 } }), /17 au moins si un magasin/],
  ['reglages en attente de redemarrage', etat({}, { redemarrageRequis: true }), /attente de redemarrage/],
  ['domaine arrete', etat({}, { processus: { trouve: false } }), /Processus Java du domaine/],
  ['migration 8.4.3 manquante', etat({}, { flyway: { base: 'officine', depot: DEPOT, appliquees: ['8.4.2', '8.4.4'], echouees: [] } }), /Toutes les migrations/],
  ['migration 8.4.4 en echec', etat({}, { flyway: { base: 'officine', depot: DEPOT, appliquees: ['8.4.2', '8.4.3'], echouees: ['8.4.4'] } }), [/Toutes les migrations/, /restee en echec/]],
  ['Java 1.8', etat({}, { magasins: { 'keystore.jks': 'JKS' }, processus: { trouve: true, java: 8, xmxMo: 4096 } }), /Java du domaine : 11 au moins/],
  ['delai de lecture « Infinity »', etat({ props: '<property name="connectTimeout" value="5000"></property><property name="socketTimeout" value="Infinity"></property><property name="tcpKeepAlive" value="true"></property>' }), /delai de lecture/],
  ['magasin illisible et Java 11 (format inconnu : PKCS12 possible)', etat({}, { magasins: { 'keystore.jks': 'illisible' }, processus: { trouve: true, java: 11, xmxMo: 4096 } }), /17 au moins si un magasin/],
  ['magasin de signature inconnue et Java 11', etat({}, { magasins: { 'keystore.jks': 'inconnu' }, processus: { trouve: true, java: 11, xmxMo: 4096 } }), /17 au moins si un magasin/]
];
function bonPool(extra) {
  return ' validation-classname="org.glassfish.api.jdbc.validation.MySQLConnectionValidation" connection-validation-method="custom-validation" is-connection-validation-required="true"' + extra;
}
/* retour Codex du 10/12, point 16 : exactement les controles attendus, chacun present, aucun autre */
for (const [lib, et, attendu] of cas) {
  const ko = critiquesKo(et), att = [].concat(attendu);
  ok('Defaut « ' + lib + ' » : rouge, sur le bon controle seulement', ko.length === att.length && att.every((r) => ko.some((x) => r.test(x.nom))) && ko.every((x) => att.some((r) => r.test(x.nom))), noms(ko));
}
const moaye = juger(etat({ fils: '' })).find((x) => /au moins 32/.test(x.nom));
ok('Moaye : le detail dit que 5 est le reglage d\'origine de Payara', /max 5/.test(moaye.detail) && /origine/.test(moaye.detail), moaye.detail);
/* Java 11 avec magasins JKS : accepte */
ok('Magasins JKS et Java 11 : accepte', critiquesKo(etat({}, { magasins: { 'keystore.jks': 'JKS' }, processus: { trouve: true, java: 11, xmxMo: 4096 } })).length === 0);
/* administration injoignable : conseil seulement (orange) */
const inj = etat({}, { redemarrageRequis: null });
ok('Administration injoignable : pas rouge, conseil en echec', critiquesKo(inj).length === 0 && conseilsKo(inj).some((x) => /redemarrage/.test(x.nom)), noms(conseilsKo(inj)));
/* conseils */
ok('Sans image memoire ni tcpKeepAlive : conseils en echec, pas rouge', critiquesKo(etat({ heap: false, props: '<property name="connectTimeout" value="5000"></property><property name="socketTimeout" value="600000"></property>' })).length === 0
  && conseilsKo(etat({ heap: false, props: '<property name="connectTimeout" value="5000"></property><property name="socketTimeout" value="600000"></property>' })).length === 2);

/* ---------- retour Codex du 10/12 ---------- */
const AUTRE = '<config name="caisse-config"><network-config><network-listeners>'
  + '<network-listener protocol="http-listener-1" port="8080" name="http-listener-1" thread-pool="http-thread-pool" transport="tcp"></network-listener>'
  + '</network-listeners></network-config><thread-pools><thread-pool name="http-thread-pool" max-thread-pool-size="5"></thread-pool></thread-pools></config>';
/* point 2 : la configuration suivie est celle du serveur (config-ref), pas toujours server-config */
const x2 = xml({}).replace('<configs>', '<servers><server config-ref="caisse-config" name="server"></server></servers><configs>' + AUTRE);
ok('Point 2 : serveur rattache a une config a 5 fils (config-ref) : 5 fils lus', lireDomaine(x2).fils.max === 5, JSON.stringify(lireDomaine(x2).fils));
/* point 2 : l'ecouteur suivi est celui du port de l'URL jouee */
const x2b = xml({}).replace('<network-listener protocol="admin-listener"', '<network-listener protocol="http-listener-2" port="9181" name="http-listener-2" thread-pool="lent-pool" transport="tcp"></network-listener><network-listener protocol="admin-listener"')
  .replace('<thread-pools>', '<thread-pools><thread-pool name="lent-pool" max-thread-pool-size="5"></thread-pool>');
ok('Point 2 : URL servie par un autre ecouteur a 5 fils : 5 fils lus', lireDomaine(x2b, { port: '9181' }).fils.max === 5, JSON.stringify(lireDomaine(x2b, { port: '9181' }).fils));
/* point 2 : le pool suivi est celui de la ressource JNDI de l'application */
const x2c = xml({}).replace('<resources>', '<resources><jdbc-resource pool-name="autre_pool" jndi-name="jdbc/__laborex_pool"></jdbc-resource>'
  + '<jdbc-connection-pool datasource-classname="com.mysql.jdbc.jdbc2.optional.MysqlDataSource" name="autre_pool" res-type="javax.sql.DataSource"><property name="databaseName" value="autre"></property></jdbc-connection-pool>');
ok('Point 2 : ressource JNDI de l\'application sur un autre pool : ce pool est juge', (lireDomaine(x2c).pool || {}).nom === 'autre_pool', (lireDomaine(x2c).pool || {}).nom);
/* point 3 : un reglage en commentaire n'est pas lu */
const x3 = xml({ fils: ' max-thread-pool-size="5"' }).replace('<thread-pools>', '<!-- <thread-pool name="http-thread-pool" max-thread-pool-size="32"></thread-pool> --><thread-pools>');
ok('Point 3 : 32 fils en commentaire avant le vrai reglage a 5 : 5 lus', lireDomaine(x3).fils.max === 5, JSON.stringify(lireDomaine(x3).fils));
/* point 4 : dossier du domaine dans la ligne de commande, avec espaces et guillemets */
ok('Point 4 : instanceRoot sans guillemets', instanceRoot('java -Dcom.sun.aas.instanceRoot=D:\\payara5\\domains\\domain1 -cp x') === 'D:\\payara5\\domains\\domain1');
ok('Point 4 : argument entier entre guillemets, avec espace', instanceRoot('java "-Dcom.sun.aas.instanceRoot=D:\\mes domaines\\domain1" -cp x') === 'D:\\mes domaines\\domain1', instanceRoot('java "-Dcom.sun.aas.instanceRoot=D:\\mes domaines\\domain1" -cp x'));
ok('Point 4 : valeur entre guillemets apres =, avec espace', instanceRoot('java -Dcom.sun.aas.instanceRoot="D:\\mes domaines\\domain1" -cp x') === 'D:\\mes domaines\\domain1', instanceRoot('java -Dcom.sun.aas.instanceRoot="D:\\mes domaines\\domain1" -cp x'));
ok('Point 4 : -Xmx repete, le dernier compte', xmxDeLigne('java -Xmx512m -Xmx4g -cp') === 4096 && xmxDeLigne('java -Xmx4g -Xmx512m') === 512);
/* point 5 : reponse d'administration sans valeur ou en erreur : inconnue, pas « aucun redemarrage » */
ok('Point 5 : HTTP 500 avec entity vide : inconnu', lireRedemarrage(500, '{"extraProperties":{"entity":{}}}') === null);
ok('Point 5 : HTTP 200 avec entity vide : inconnu', lireRedemarrage(200, '{"extraProperties":{"entity":{}}}') === null);
ok('Point 5 : HTTP 200, vrai et faux explicites', lireRedemarrage(200, '{"extraProperties":{"entity":{"restartRequired":"true"}}}') === true && lireRedemarrage(200, '{"extraProperties":{"entity":{"restartRequired":"false"}}}') === false);
ok('Point 5 : format d\'un magasin vide ou tronque : inconnu', formatMagasin(Buffer.from([])) === 'inconnu' && formatMagasin(null) === 'inconnu');
/* point 8 : URL du pool (peut porter des identifiants) jamais extraite */
const x8 = xml({ props: '<property name="URL" value="jdbc:mysql://h/b?user=u&amp;password=FAUX-SECRET-URL"></property><property name="connectTimeout" value="5000"></property>' });
ok('Point 8 : propriete URL du pool jamais extraite', !/FAUX-SECRET-URL/.test(JSON.stringify(lireDomaine(x8)) + JSON.stringify(juger(etat({ props: '<property name="URL" value="jdbc:mysql://h/b?password=FAUX-SECRET-URL"></property>' })))));

/* outils */
ok('Version Java : 17, 11, 1.8', versionJava('openjdk version "17.0.20" 2026-07-15') === 17 && versionJava('openjdk version "11.0.9.1"') === 11 && versionJava('java version "1.8.0_281"') === 8);
ok('Format des magasins : JKS, PKCS12', formatMagasin(Buffer.from([0xfe, 0xed])) === 'JKS' && formatMagasin(Buffer.from([0x30, 0x82])) === 'PKCS12');
ok('Tailles -Xmx : 512m, 4g, 4096M, 3G, octets', enMo('512m') === 512 && enMo('4g') === 4096 && enMo('4096M') === 4096 && enMo('3G') === 3072 && enMo('2147483648') === 2048);

const k = res.filter((x) => !x).length;
console.log('\n' + (res.length - k) + '/' + res.length + (k ? ' ECHEC' : ' OK'));
process.exit(k ? 1 : 0);
