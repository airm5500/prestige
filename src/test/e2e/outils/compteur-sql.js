/* COMPTEUR DE REQUETES SQL D'UN DOMAINE D'ESSAI (demande 85, 15/12).
 *
 * Relais TCP entre un domaine Payara d'essai et MariaDB : le pool du domaine pointe sur ce relais (portNumber), qui
 * transmet tout a MariaDB et compte les requetes envoyees par Prestige (paquets COM_QUERY, COM_STMT_PREPARE et
 * COM_STMT_EXECUTE du protocole MySQL), sans rien changer au serveur MariaDB (performance_schema eteint, journal
 * general non touche : d'autres sessions s'en servent). Le texte des requetes n'est ni journalise ni ecrit : seul un
 * compteur par motif est tenu, interroge par HTTP.
 *
 *   node src/test/e2e/outils/compteur-sql.js <portRelais> <portHttp> [hoteMariaDB=127.0.0.1] [portMariaDB=3306]
 *   GET http://127.0.0.1:<portHttp>/compte?motif=t_inventaire_famille  ->  {"total": n, "motif": m}
 *
 * total = toutes les requetes recues depuis le lancement ; motif = celles dont le texte contient le motif (casse
 * indifferente), comptees a partir de la premiere demande de ce motif. Le test lit le compteur avant et apres un appel d'API : la difference est le nombre de requetes.
 */
const net = require('net');
const http = require('http');

const [portRelais, portHttp, hote = '127.0.0.1', portBase = '3306'] = process.argv.slice(2);
if (!portRelais || !portHttp) {
  console.error('usage : node compteur-sql.js <portRelais> <portHttp> [hote] [port]');
  process.exit(2);
}
/* compteur par motif, tenu des que le motif a ete demande une premiere fois ; aucun texte garde */
const motifs = {};
let total = 0;

net.createServer((client) => {
  const base = net.connect(Number(portBase), hote);
  let tampon = Buffer.alloc(0);
  client.on('data', (d) => {
    base.write(d);
    tampon = Buffer.concat([tampon, d]);
    /* paquets client : 3 octets de longueur, 1 de sequence, puis la commande (si sequence 0) */
    while (tampon.length >= 4) {
      const lg = tampon.readUIntLE(0, 3);
      if (tampon.length < 4 + lg) { break; }
      const seq = tampon[3];
      const cmd = lg > 0 ? tampon[4] : -1;
      if (seq === 0 && (cmd === 0x03 || cmd === 0x16 || cmd === 0x17)) {
        total++;
        const texte = cmd === 0x17 ? '' : tampon.slice(5, 4 + lg).toString('utf8').toLowerCase();
        for (const m of Object.keys(motifs)) { if (texte.includes(m)) { motifs[m]++; } }
      }
      tampon = tampon.slice(4 + lg);
    }
  });
  base.on('data', (d) => client.write(d));
  const fermer = () => { client.destroy(); base.destroy(); };
  client.on('error', fermer); base.on('error', fermer);
  client.on('close', fermer); base.on('close', fermer);
}).listen(Number(portRelais), '127.0.0.1');

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const motif = (u.searchParams.get('motif') || '').toLowerCase();
  if (motif && !(motif in motifs)) { motifs[motif] = 0; }
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify({ total, motif: motif ? motifs[motif] : null }));
}).listen(Number(portHttp), '127.0.0.1');
console.log('compteur-sql : relais 127.0.0.1:' + portRelais + ' -> ' + hote + ':' + portBase + ', compteur http://127.0.0.1:' + portHttp + '/compte');
