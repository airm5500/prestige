/* COHERENCE DU RELEVE DES VENTES CREEES (outils/ventes-creees.js), sans serveur ni base (12/12).
 *
 * Regles verifiees sur 5 000 reponses tirees au hasard (graine fixe) :
 *  - un identifiant rendu par une demande d'ecriture est retenu, sauf s'il figure deja dans la demande (vente existante
 *    sur laquelle on agit, peut-etre celle d'un autre test) ;
 *  - une reponse qui cite plus de 3 ventes (liste, recherche) n'apporte rien ;
 *  - rien n'est jamais retire du releve ; filtreSql cite chaque vente relevee ou notee, et ses copies.
 * Lancement : node src/test/e2e/outils/test-ventes-creees-coherence.js
 */
const V = require('./ventes-creees');

let graine = 20261212;
const hasard = () => { graine = (graine * 1103515245 + 12345) % 2147483648; return graine / 2147483648; };
const entier = (n) => Math.floor(hasard() * n);
const CLES = ['lgPREENREGISTREMENTID', 'lg_PREENREGISTREMENT_ID', 'venteId', 'preenregistrementId', 'idVente', 'nouvelleVenteId', 'copieId'];
let ko = 0, n = 0;
const ok = (nom, c, d) => { n++; if (!c) { ko++; console.log('FAIL  ' + nom + (d ? '  [' + d + ']' : '')); } };

const attendu = new Set();
for (let i = 0; i < 5000; i++) {
  const k = entier(6); // 0 a 5 ventes citees
  const ids = Array.from({ length: k }, () => 'V' + i + '-' + entier(1e9));
  const dansDemande = ids.filter(() => hasard() < 0.3);
  const corps = { success: true, data: {} };
  ids.forEach((id, j) => { corps.data['x' + j] = { [CLES[entier(CLES.length)]]: id, autre: 'Z' + entier(99) }; });
  const demande = '../api/v1/vente/' + (dansDemande[0] || 'add/vno') + ' ' + JSON.stringify({ venteId: dansDemande[1] || null });
  const avant = V.liste().length;
  V.relever(JSON.stringify(corps), demande);
  const nouveaux = ids.filter((id) => !demande.includes(id));
  if (nouveaux.length <= 3) { nouveaux.forEach((id) => attendu.add(id)); }
  const apres = V.liste();
  ok('releve monotone (' + i + ')', apres.length >= avant);
  ok('ids de la demande jamais retenus (' + i + ')', dansDemande.filter((id) => demande.includes(id)).every((id) => !apres.includes(id)));
}
const releve = V.liste();
ok('releve = attendu (' + attendu.size + ' ventes)', releve.length === attendu.size && releve.every((id) => attendu.has(id)), releve.length + ' / ' + attendu.size);

/* cas lisibles */
V.relever('{"data":{"lgPREENREGISTREMENTID":"A-CREEE-1"}}', '../api/v1/vente/add/vno {"venteId":null}');
ok('add/vno : vente creee retenue', V.liste().includes('A-CREEE-1'));
V.relever('{"success":true,"venteId":"B-AUTRE-TEST"}', '../api/v1/vente/rappel/B-AUTRE-TEST ');
ok('rappel d\'une vente existante (id dans l\'adresse) : non retenue', !V.liste().includes('B-AUTRE-TEST'));
V.relever(JSON.stringify({ data: ['L1', 'L2', 'L3', 'L4'].map((x) => ({ lgPREENREGISTREMENTID: 'LISTE-' + x })) }), '../api/v1/ventes/recherche {}');
ok('liste de 4 ventes rendue par un POST : rien retenu', !V.liste().some((x) => /^LISTE-/.test(x)));
V.noter('C-NOTEE');
const f = V.filtreSql('p', ["D-O'K"]);
ok('filtreSql : ventes relevees, notees (apostrophe doublee) et copies', f.includes("'A-CREEE-1'") && f.includes("'C-NOTEE'") && f.includes("'D-O''K'")
  && /p\.lg_PARENT_ID IN/.test(f) && /lg_PREENGISTREMENT_ANNULE_ID IN/.test(f), f.slice(0, 200));

console.log('\n' + (n - ko) + '/' + n + (ko ? ' — ' + ko + ' echec(s)' : ' OK'));
process.exitCode = ko ? 1 : 0;
