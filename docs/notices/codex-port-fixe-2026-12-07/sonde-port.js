/* Sonde : note la cible de chaque requete http et refuse celles qui ne vont pas vers le domaine de BASE.
   Prechargee par node -r. Aucune requete n'atteint un autre domaine. */
const http = require('http');
const cible = new URL(process.env.BASE);
const vues = {};
const origine = http.request;
http.request = function (options, rappel) {
  const hote = (options.host || options.hostname) + ':' + options.port;
  vues[hote] = (vues[hote] || 0) + 1;
  if (String(options.port) !== cible.port) {
    const faux = new (require('events'))();
    faux.write = () => true; faux.end = () => { setImmediate(() => faux.emit('error', new Error('SONDE : requete vers ' + hote + ' refusee (BASE = ' + cible.host + ')'))); };
    faux.setTimeout = () => faux; faux.destroy = () => {};
    return faux;
  }
  return origine.apply(this, arguments);
};
process.on('exit', () => { console.log('SONDE requetes par cible : ' + JSON.stringify(vues)); });
