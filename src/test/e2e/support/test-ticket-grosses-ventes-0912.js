/* TICKET DES GROSSES VENTES (support du 09/12, base moaye) : « tous les produits ne s'affichent pas quand il y en a
 * trop ». Test de rapprochement base / ticket, en lecture seule (rien n'est imprime ni ecrit).
 *
 * Les plus grosses ventes closes de la base (comptant et carnet, de 30 a 400 lignes : 252, 156, 140, 129... sur moaye)
 * sont relues par l'apercu du ticket (meme chemin que la reimpression, rien n'est envoye a l'imprimante). Controles,
 * vente par vente :
 *  - le ticket est decoupe en pages de 40 articles au plus, et seule la derniere peut en avoir moins ;
 *  - chaque ticket d'un ticket decoupe porte « Page k/N » sous son titre (N = nombre de tickets) ;
 *  - les articles de toutes les pages, mis bout a bout, sont exactement les lignes de la vente en base : meme nombre,
 *    meme designation, meme ordre (ordre de saisie), ni perte ni doublon.
 * La perte a l'impression elle-meme (bande de 70 points en haut des pages 2 et suivantes) est verifiee par
 * PaginationTicketCoherenceTest.
 *
 * Lancement : DB_TEST=moaye E2E_BASE_LIBRE=1 BASE=<domaine pointe sur moaye> node src/test/e2e/support/test-ticket-grosses-ventes-0912.js
 */
const A = require('../audits/commun');
const { execFileSync } = require('child_process');
const q = (s) => execFileSync('mariadb', ['--defaults-extra-file=C:/Users/AIRMAN/.prestige-e2e.cnf', process.env.DB_TEST, '--default-character-set=utf8mb4', '-N', '--raw', '-e', s]).toString('utf8').trim();
let reussis = 0; let total = 0;
const ok = (nom, c, d) => { total++; if (c) { reussis++; } console.log((c ? 'PASS  ' : 'FAIL  ') + nom + (d ? '  [' + d + ']' : '')); };
(async () => {
  const ventes = q("SELECT CONCAT(p.lg_PREENREGISTREMENT_ID,'|',p.str_TYPE_VENTE,'|',x.n) FROM (SELECT lg_PREENREGISTREMENT_ID id, COUNT(*) n FROM t_preenregistrement_detail GROUP BY 1 HAVING n BETWEEN 30 AND 400) x"
    + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID=x.id WHERE p.str_STATUT='is_Closed' AND p.int_PRICE > 0 ORDER BY x.n DESC LIMIT " + (process.env.NB || 12)).split('\n').filter(Boolean).map((l) => l.split('|'));
  ok('Précondition : grosses ventes closes dans la base (plus de 40 lignes pour la première)', ventes.length > 0 && Number(ventes[0][2]) > 40, ventes.map((v) => v[1] + ' ' + v[2]).join(', '));
  const { b, p, erreurs } = await A.connecter();
  try {
    for (const [id, type, n] of ventes) {
      const r = await p.evaluate(async (u) => { const x = await fetch(u); return { s: x.status, t: await x.text() }; }, '../api/v1/vente/ticket/' + (type === 'VO' ? 'vo' : 'vno') + '/' + id + '/apercu');
      let j = null; try { j = JSON.parse(r.t); } catch (e) { /* reponse illisible */ }
      const tickets = ((j && j.tickets) || []).filter((t) => /^VENTE/.test(t.modele));
      const pages = tickets.map((t) => t.blocs.flatMap((bl) => bl.elements.filter((e) => e.genre === 'ARTICLE').map((e) => String(e.a).trim())));
      const ticket = pages.flat();
      const base = q("SELECT UPPER(f.str_DESCRIPTION) FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID=d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID='" + id + "' ORDER BY d.dt_CREATED").split('\n').map((s) => s.trim());
      const nom = type + ' de ' + n + ' lignes';
      ok(nom + ' : aperçu du ticket produit', r.s === 200 && tickets.length > 0, 'http ' + r.s + ', ' + tickets.length + ' ticket(s) ' + tickets.map((t) => t.modele).join(','));
      ok(nom + ' : pages de 40 articles au plus, seule la dernière en a moins', pages.every((pg, i) => pg.length <= 40 && (i === pages.length - 1 || pg.length === 40)), pages.map((pg) => pg.length).join('+'));
      /* demande du 09/12 : « Page 1/3 », « 2/3 », « 3/3 » sous le titre d'un ticket decoupe ; rien sur un ticket seul */
      const numeros = tickets.map((tk) => tk.blocs.filter((bl) => bl.id === 'TITRE').flatMap((bl) => bl.elements.map((e) => String(e.a || ''))).filter((x) => /^Page /.test(x)));
      const attendus = tickets.length > 1 ? tickets.map((tk, i) => ['Page ' + (i + 1) + '/' + tickets.length]) : [[]];
      ok(nom + ' : numéro de page sous le titre de chaque ticket (1/' + tickets.length + ' … ' + tickets.length + '/' + tickets.length + ')', JSON.stringify(numeros) === JSON.stringify(attendus), JSON.stringify(numeros));
      const ecart = base.findIndex((d, i) => ticket[i] !== d);
      ok(nom + ' : rapprochement base / ticket, mêmes articles dans le même ordre, ni perte ni doublon', ticket.length === base.length && ecart === -1,
        'base ' + base.length + ', ticket ' + ticket.length + (ecart >= 0 ? ', premier écart au rang ' + (ecart + 1) + ' : base « ' + base.slice(ecart, ecart + 3).join(' / ') + ' », ticket « ' + ticket.slice(ecart, ecart + 3).join(' / ') + ' »' + ', même ensemble : ' + (JSON.stringify([...base].sort()) === JSON.stringify([...ticket].sort())) : ''));
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | ').slice(0, 200));
  } finally { await b.close(); }
  console.log('\n' + reussis + '/' + total + ' contrôles réussis');
})().catch((e) => { console.error(e); process.exit(1); });
