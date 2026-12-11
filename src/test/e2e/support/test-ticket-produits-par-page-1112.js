/* TICKET DE CAISSE : NOMBRE DE PRODUITS PAR PAGE (demande du 11/12). Parametre KEY_TICKET_PRODUITS_PAR_PAGE, 40 par
 * defaut ; au-dela, le ticket continue sur la page suivante (« Page 1/3 »...).
 *
 * Grosses ventes closes de la base (comptant et assurance), relues par l'apercu du ticket (meme chemin que la
 * reimpression, rien n'est envoye a l'imprimante), pour plusieurs valeurs du parametre : absent, 40, 7, 1, 13, 0 et
 * « abc » (ces deux-la valent 40). Controles, vente par vente et valeur par valeur :
 *  - le ticket est decoupe par PRODUITS : ceil(produits / n) tickets, n produits sur chacun sauf le dernier qui porte
 *    le reste (jamais 0 : plus de dernier ticket sans produit quand le nombre de produits est un multiple de n) ;
 *  - « Page k/N » sous le titre de chaque ticket d'un ticket decoupe ;
 *  - rapprochement base / ticket : memes produits, meme ordre, ni perte ni doublon.
 * Seule ecriture : le parametre, remis a sa valeur d'avant (ou supprime s'il n'existait pas) a la fin.
 *
 * Lancement : DB_TEST=<copie> E2E_BASE_LIBRE=1 BASE=<domaine pointe sur la copie> node src/test/e2e/support/test-ticket-produits-par-page-1112.js
 */
const A = require('../audits/commun');
const { execFileSync } = require('child_process');
const q = (s) => execFileSync('mariadb', ['--defaults-extra-file=C:/Users/AIRMAN/.prestige-e2e.cnf', process.env.DB_TEST, '--default-character-set=utf8mb4', '-N', '--raw', '-e', s]).toString('utf8').trim();
const CLE = 'KEY_TICKET_PRODUITS_PAR_PAGE';
let reussis = 0; let total = 0;
const ok = (nom, c, d) => { total++; if (c) { reussis++; } console.log((c ? 'PASS  ' : 'FAIL  ') + nom + (d ? '  [' + d + ']' : '')); };
const sql = (v) => (v === null || v === undefined ? 'NULL' : "'" + String(v).replace(/\\/g, '\\\\').replace(/'/g, "''") + "'");
const COLONNES = 'str_KEY, str_VALUE, str_DESCRIPTION, str_TYPE, str_STATUT, dt_CREATED, dt_UPDATED';
/* ligne d'origine du parametre, toutes colonnes, pour la remettre a l'identique */
const lireLigne = () => {
  const r = q("SELECT JSON_OBJECT('v', str_VALUE, 'd', str_DESCRIPTION, 't', str_TYPE, 's', str_STATUT, 'c', CAST(dt_CREATED AS CHAR), 'u', CAST(dt_UPDATED AS CHAR)) FROM t_parameters WHERE str_KEY='" + CLE + "'");
  return r ? JSON.parse(r) : null;
};
const remettre = (l) => {
  q("DELETE FROM t_parameters WHERE str_KEY='" + CLE + "'");
  if (l) { q('INSERT INTO t_parameters (' + COLONNES + ") VALUES ('" + CLE + "'," + [l.v, l.d, l.t, l.s, l.c, l.u].map(sql).join(',') + ')'); }
};
const poser = (v) => {
  if (v === null) { q("DELETE FROM t_parameters WHERE str_KEY='" + CLE + "'"); return; }
  q('INSERT INTO t_parameters (' + COLONNES + ") VALUES ('" + CLE + "'," + sql(v) + ",'Nombre de produits par page ticket','CUSTOMER','enable',NOW(),NOW())"
    + ' ON DUPLICATE KEY UPDATE str_VALUE=' + sql(v));
};
(async () => {
  const origine = lireLigne();
  const ventes = [];
  for (const type of ['VNO', 'VO']) {
    q("SELECT CONCAT(p.lg_PREENREGISTREMENT_ID,'|',p.str_TYPE_VENTE,'|',x.n) FROM (SELECT lg_PREENREGISTREMENT_ID id, COUNT(*) n FROM t_preenregistrement_detail GROUP BY 1 HAVING n BETWEEN 15 AND 120) x"
      + " JOIN t_preenregistrement p ON p.lg_PREENREGISTREMENT_ID=x.id WHERE p.str_STATUT='is_Closed' AND p.int_PRICE > 0 AND p.str_TYPE_VENTE='" + type + "' ORDER BY x.n DESC LIMIT 2")
      .split('\n').filter(Boolean).forEach((l) => ventes.push(l.split('|')));
  }
  /* lignes de chaque vente en base, lues une fois (elles ne changent pas pendant le test) */
  const lignesBase = {};
  for (const [id] of ventes) {
    lignesBase[id] = q("SELECT CONCAT(d.int_QUANTITY,'|',UPPER(f.str_DESCRIPTION)) FROM t_preenregistrement_detail d JOIN t_famille f ON f.lg_FAMILLE_ID=d.lg_FAMILLE_ID WHERE d.lg_PREENREGISTREMENT_ID='" + id + "' ORDER BY d.dt_CREATED").split('\n').filter(Boolean).map((x) => x.trim());
  }
  ok('Précondition : grosses ventes closes au comptant et en assurance (15 lignes ou plus)', ventes.some((v) => v[1] === 'VNO') && ventes.some((v) => v[1] === 'VO'), ventes.map((v) => v[1] + ' ' + v[2]).join(', '));
  const { b, p, erreurs } = await A.connecter();
  try {
    for (const [valeur, n] of [[null, 40], ['40', 40], ['7', 7], ['1', 1], ['13', 13], ['0', 40], ['abc', 40]]) {
      poser(valeur);
      for (const [id, type, nb] of ventes) {
        const r = await p.evaluate(async (u) => { const x = await fetch(u); return { s: x.status, t: await x.text() }; }, '../api/v1/vente/ticket/' + (type === 'VO' ? 'vo' : 'vno') + '/' + id + '/apercu');
        let j = null; try { j = JSON.parse(r.t); } catch (e) { /* reponse illisible */ }
        const tickets = ((j && j.tickets) || []).filter((t) => /^VENTE/.test(t.modele));
        const pages = tickets.map((t) => t.blocs.flatMap((bl) => bl.elements.filter((e) => e.genre === 'ARTICLE').map((e) => String(e.a).trim())));
        const ticket = pages.flat();
        const base = lignesBase[id].map((x) => x.split('|').slice(1).join('|').trim());
        const N = base.length;
        const nbAttendu = Math.max(1, Math.ceil(N / n));
        const tailles = Array.from({ length: nbAttendu }, (x, i) => (i < nbAttendu - 1 ? n : N - n * (nbAttendu - 1)));
        const nom = 'paramètre ' + (valeur === null ? 'absent' : '« ' + valeur + ' »') + ', ' + type + ' de ' + N + ' lignes';
        ok(nom + ' : ' + nbAttendu + ' ticket(s) de ' + n + ' produits au plus', r.s === 200 && JSON.stringify(pages.map((pg) => pg.length)) === JSON.stringify(tailles),
          'http ' + r.s + ', obtenu ' + pages.map((pg) => pg.length).join('+') + ', attendu ' + tailles.join('+'));
        const numeros = tickets.map((tk) => tk.blocs.filter((bl) => bl.id === 'TITRE').flatMap((bl) => bl.elements.map((e) => String(e.a || ''))).filter((x) => /^Page /.test(x)));
        const attendus = tickets.length > 1 ? tickets.map((tk, i) => ['Page ' + (i + 1) + '/' + tickets.length]) : [[]];
        ok(nom + ' : « Page k/N » sous le titre', JSON.stringify(numeros) === JSON.stringify(attendus), JSON.stringify(numeros).slice(0, 160));
        const ecart = base.findIndex((d, i) => ticket[i] !== d);
        ok(nom + ' : rapprochement base / ticket (mêmes produits, même ordre)', ticket.length === N && ecart === -1, 'base ' + N + ', ticket ' + ticket.length + (ecart >= 0 ? ', écart au rang ' + (ecart + 1) : ''));
      }
    }
    ok('Aucune erreur JavaScript', erreurs.length === 0, erreurs.join(' | ').slice(0, 200));
  } finally {
    remettre(origine);
    ok('Paramètre remis à l\'identique (toutes colonnes, ou absent s\'il l\'était)', JSON.stringify(lireLigne()) === JSON.stringify(origine));
    await b.close();
  }
  console.log('\n' + reussis + '/' + total + ' contrôles réussis');
  process.exit(reussis === total ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
