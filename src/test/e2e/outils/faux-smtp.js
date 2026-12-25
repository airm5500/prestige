/* Faux serveur de messagerie pour les essais : ecoute sur 127.0.0.1 seulement, accepte tout, ne relaie rien.
 * const s = await fauxSmtp(25) ; s.messages = [{de, a: [...], donnees}] ; s.fermer(). Le mot de passe recu n'est pas garde. */
const net = require('net');

module.exports = function fauxSmtp(port) {
  const messages = [], ouverts = new Set();
  const serveur = net.createServer((c) => {
    ouverts.add(c); c.on('close', () => ouverts.delete(c)); c.on('error', () => {});
    let tampon = '', donnees = null, attente = 0, m = { de: '', a: [] };
    const dire = (t) => c.write(t + '\r\n');
    dire('220 essai ESMTP');
    c.on('data', (d) => {
      tampon += d.toString('latin1');
      let i;
      while ((i = tampon.indexOf('\r\n')) >= 0) {
        const l = tampon.slice(0, i); tampon = tampon.slice(i + 2);
        if (donnees !== null) {
          if (l === '.') { messages.push({ de: m.de, a: m.a, donnees: donnees.join('\r\n') }); donnees = null; m = { de: '', a: [] }; dire('250 recu'); } else { donnees.push(l); }
        } else if (attente > 0) { attente--; dire(attente ? '334 UGFzc3dvcmQ6' : '235 ok'); }
        else if (/^EHLO/i.test(l)) { dire('250-essai'); dire('250 AUTH LOGIN PLAIN'); }
        else if (/^HELO/i.test(l)) { dire('250 essai'); }
        else if (/^AUTH LOGIN\s*$/i.test(l)) { attente = 2; dire('334 VXNlcm5hbWU6'); }
        else if (/^AUTH LOGIN/i.test(l)) { attente = 1; dire('334 UGFzc3dvcmQ6'); }
        else if (/^AUTH PLAIN\s*$/i.test(l)) { attente = 1; dire('334 '); }
        else if (/^AUTH/i.test(l)) { dire('235 ok'); }
        else if (/^MAIL FROM:/i.test(l)) { m.de = (l.match(/<([^>]*)>/) || [])[1]; dire('250 ok'); }
        else if (/^RCPT TO:/i.test(l)) { m.a.push((l.match(/<([^>]*)>/) || [])[1]); dire('250 ok'); }
        else if (/^DATA/i.test(l)) { donnees = []; dire('354 envoyez'); }
        else if (/^QUIT/i.test(l)) { dire('221 fin'); c.end(); }
        else { dire(/^(RSET|NOOP)/i.test(l) ? '250 ok' : '500 inconnu'); }
      }
    });
  });
  return new Promise((bon, mal) => {
    serveur.once('error', mal);
    serveur.listen(port, '127.0.0.1', () => bon({ messages, fermer: () => new Promise((f) => { ouverts.forEach((c) => c.destroy()); serveur.close(f); }) }));
  });
};
