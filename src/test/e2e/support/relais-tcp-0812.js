/*
 * Relais TCP des essais de coupure (08/12), dans son propre processus : le test appelle asadmin et relit de gros
 * server.log de facon synchrone ; un relais dans le meme processus Node cessait alors de repondre, et les connexions
 * de Payara restaient pendantes (demarrage de 14 min, reprise jamais observee).
 * Usage : node relais-tcp-0812.js <portCible> <hoteCible> <fichierEtat> ; ecrit le port d'ecoute sur la sortie.
 * Le fichier d'etat contient « ouvert » ou « coupe » ; il est relu toutes les 200 ms.
 */
const net = require('net');
const fs = require('fs');
const [portCible, hoteCible, fichierEtat] = process.argv.slice(2);
let ouvert = false;
const sockets = new Set();
function couperTout() { for (const s of sockets) { s.destroy(); } sockets.clear(); }
setInterval(() => {
  let e = 'coupe';
  try { e = fs.readFileSync(fichierEtat, 'utf8').trim(); } catch (x) { /* absent : coupe */ }
  const o = e === 'ouvert';
  if (ouvert && !o) { couperTout(); }
  ouvert = o;
}, 200);
const serveur = net.createServer((client) => {
  if (!ouvert) { client.destroy(); return; }
  const amont = net.connect(+portCible, hoteCible || '127.0.0.1');
  sockets.add(client); sockets.add(amont);
  const fin = () => { client.destroy(); amont.destroy(); sockets.delete(client); sockets.delete(amont); };
  client.on('error', fin); amont.on('error', fin); client.on('close', fin); amont.on('close', fin);
  client.pipe(amont); amont.pipe(client);
});
serveur.listen(0, '127.0.0.1', () => { process.stdout.write(serveur.address().port + '\n'); });
/* le parent disparu (test tue), le relais s'arrete aussi */
process.stdin.on('end', () => process.exit(0));
process.stdin.resume();
