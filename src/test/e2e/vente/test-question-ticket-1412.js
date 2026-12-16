/* PLAN DU 14/12, POINT 5 : question du ticket quand KEY_IMPRIMER_TICKET_CAISSE vaut 0 (ticket automatique).
 *
 * Demande : « si le parametre est a 0 (ticket auto), qu'on continue de poser la question du ticket uniquement pour les
 * ventes a credit : carnet, depot carnet, depot extension et agree ». A 1, rien ne change (question pour toutes).
 *
 * Parcours a l'ecran de vente (clavier et souris), ventes reelles closes :
 *  1. parametre 0, comptant, quantite 2 : pas de question, ticket imprime d'office (demande /vente/ticket/vno) ;
 *  2. parametre 0, assurance (70 %) : pas de question, ticket imprime d'office (demande /vente/ticket/vo) ;
 *  3. parametre 0, carnet : la question est posee ; « Non » : aucun ticket demande ; 3 bis. « Oui » : un ticket, un seul ;
 *  4. parametre 1, carnet : la question est posee (inchange) ;
 *  5. parametre 1, comptant, quantite 3 : la question est posee (inchange) ;
 *  6. vente en depot (meme regle, controleur VenteEnDepotCtr) : regle de decision lue dans la page pour les types
 *     comptant, assurance, carnet, parametre 0 et 1 ;
 * Bilan de chaque vente : close une fois (1 reglement, 1 recette, 1 transaction), stock = avant - quantite.
 * Les impressions sont interceptees (aucune imprimante sollicitee). Tout ce que le test pose est retire.
 */
const A = require('../audits/commun');
const L = require('../ligne-comptant/commun');
const K = require('../kit/vente-kit');
const { ok, q, exec } = A;
const vues = L.vues;

const stock = (id) => Number(q(`SELECT int_NUMBER_AVAILABLE FROM t_famille_stock WHERE lg_FAMILLE_ID = '${id}' AND lg_EMPLACEMENT_ID = '1'`));
const bilan = (id) => q(`SELECT CONCAT_WS('|', p.str_STATUT,
  (SELECT COUNT(*) FROM vente_reglement r WHERE r.vente_id = p.lg_PREENREGISTREMENT_ID),
  (SELECT COUNT(*) FROM t_recettes x WHERE x.str_REF_FACTURE = p.lg_PREENREGISTREMENT_ID),
  (SELECT COUNT(*) FROM mvttransaction m WHERE m.vente_id = p.lg_PREENREGISTREMENT_ID))
  FROM t_preenregistrement p WHERE p.lg_PREENREGISTREMENT_ID = '${id}'`);
const questionVisible = (p) => p.evaluate(() => { const m = Ext.MessageBox; return !!(m && m.isVisible() && /imprimer le ticket/i.test(m.msg && m.msg.el ? m.msg.el.dom.textContent : '')); });

async function quantite(p, cipProduit, k) {
  await p.evaluate(([c, n]) => { const g = Ext.ComponentQuery.query('doventemanager #contenu #gridContainer #venteGrid')[0];
    const r = g.getStore().findRecord('intCIP', c, 0, false, true, true); const col = g.headerCt.getGridColumns().filter((x) => x.dataIndex === 'intQUANTITY')[0];
    const ed = g.editingPlugin || g.plugins.filter((x) => x.startEdit)[0]; ed.startEdit(r, col); }, [cipProduit, k]);
  await p.waitForTimeout(300);
  await p.keyboard.press('Control+A');
  await p.keyboard.type(String(k), { delay: 40 });
  const r = p.waitForResponse((x) => /\/vente\/(update|item)/.test(x.url()), { timeout: 30000 }).catch(() => {});
  await p.keyboard.press('Enter');
  await r;
  await p.waitForTimeout(1200);
}

/* Net, montant recu, cloture au bouton ; observe la question pendant 6 s et repond « Non » ; tickets demandes notes. */
async function cloturer(p, tickets, reponse) {
  const avantTickets = tickets.length;
  const net = p.waitForResponse((x) => /\/vente\/net\//.test(x.url()), { timeout: 30000 }).catch(() => {});
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #netBtn');
  await net;
  await p.waitForTimeout(1500);
  if (await vues.texteMessage(p)) { await vues.repondre(p, 'ok').catch(() => {}); await p.waitForTimeout(500); }
  const montant = await p.evaluate(() => Number(String(Ext.ComponentQuery.query('doventemanager #contenu #montantNet')[0].getValue()).replace(/\D/g, '')) || 0);
  const recu = await p.evaluate(() => { const f = Ext.ComponentQuery.query('doventemanager #contenu #montantRecu')[0]; return f && !f.readOnly && !f.disabled && f.isVisible(true); });
  if (recu) {
    await vues.cliquer(p, 'doventemanager #contenu #montantRecu');
    await p.keyboard.press('Control+A');
    await p.keyboard.type(String(montant), { delay: 30 });
    await p.keyboard.press('Tab');
    await p.waitForTimeout(500);
  }
  const demandes = [];
  const ecoute = (x) => { if (/\/vente\/cloturer\//.test(x.url())) { demandes.push(x.url()); } };
  p.on('request', ecoute);
  await vues.cliquer(p, 'doventemanager #contenu [xtype=toolbar] #btnCloture');
  let question = false;
  const fin = Date.now() + 8000;
  while (Date.now() < fin) {
    if (await questionVisible(p)) { question = true; break; }
    if (demandes.length && !(await L.venteCourante(p))) { await p.waitForTimeout(1500); if (await questionVisible(p)) { question = true; } break; }
    await p.waitForTimeout(200);
  }
  if (question) { await vues.repondre(p, reponse || 'no'); }
  await p.waitForTimeout(2000);
  for (let i = 0; i < 3 && await vues.texteMessage(p); i++) { await vues.repondre(p, 'ok').catch(() => vues.repondre(p, 'no').catch(() => {})); await p.waitForTimeout(500); }
  p.off('request', ecoute);
  return { question, demandes: demandes.length, tickets: tickets.slice(avantTickets) };
}

function verifierBilan(nom, id, P, qte, avant) {
  const b = bilan(id).split('|');
  ok(`${nom} : vente close une fois (1 règlement, 1 recette, 1 transaction) ; stock = avant − ${qte}`,
    b[0] === 'is_Closed' && b[1] === '1' && b[2] === '1' && b[3] === '1' && stock(P.id) === avant - qte, b.join('|') + ` ; stock ${avant} -> ${stock(P.id)}`);
}

(async () => {
  let sess;
  try {
    A.ouvrirCaisse();
    const P = [0, 1, 2, 3, 4, 5].map((i) => L.produitSimple(310 + i));
    const cips = P.map((x) => L.cip(x));
    ok('Précondition : six produits distincts à CIP unique', new Set(P.map((x) => x.id)).size === 6 && cips.every(Boolean), cips.join(','));
    A.parametre('KEY_IMPRIMER_TICKET_CAISSE', '0');
    sess = await L.connecterEtOuvrirVente();
    const { p, api } = sess;
    const tickets = [];
    await p.route(/\/api\/v1\/vente\/ticket\//, (r) => { tickets.push(r.request().url().replace(/.*\/vente\/ticket\//, '').split('/')[0]); r.fulfill({ status: 200, contentType: 'application/json', body: '{"success":true}' }); });
    /* parametre relu au serveur a chaque ouverture de l'ecran (sans le cache du navigateur) */
    await p.route(/\/api\/v1\/app-params\/key\/KEY_IMPRIMER_TICKET_CAISSE/, async (r) => { const rep = await r.fetch(); r.fulfill({ response: rep, headers: { ...rep.headers(), 'cache-control': 'no-store' } }); });
    await L.nouvelleVente(p);

    /* 1. parametre 0, comptant */
    {
      const avant = stock(P[0].id);
      await L.taperArticle(p, cips[0]);
      await quantite(p, cips[0], 2);
      const id = await L.venteCourante(p); L.noterVente(id);
      const r = await cloturer(p, tickets);
      ok('1. Paramètre 0, comptant : pas de question, ticket imprimé d\'office, une seule fois', !r.question && JSON.stringify(r.tickets) === '["vno"]' && r.demandes === 1, JSON.stringify(r));
      verifierBilan('1. Comptant', id, P[0], 2, avant);
    }

    /* 2. parametre 0, assurance */
    {
      const RO = A.tiersPayant('QT14A', '1');
      await A.clientAssure(api, 'QT14A', [{ tp: RO, taux: 70 }]);
      await L.nouvelleVente(p);
      await L.passerEnAssurance(p);
      await L.choisirClient(p, L.MARQUE + ' QT14A');
      await L.saisirBon(p, 1, L.MARQUE + '-BON-QT14A');
      const avant = stock(P[1].id);
      await L.taperArticle(p, cips[1]);
      const id = await L.venteCourante(p); L.noterVente(id);
      const r = await cloturer(p, tickets);
      ok('2. Paramètre 0, assurance : pas de question, ticket imprimé d\'office, une seule fois', !r.question && JSON.stringify(r.tickets) === '["vo"]' && r.demandes === 1, JSON.stringify(r));
      verifierBilan('2. Assurance', id, P[1], 1, avant);
    }

    /* 3. parametre 0, carnet : question */
    const CARNET = A.tiersPayant('QT14C', '2');
    await A.clientAssure(api, 'QT14C', [{ tp: CARNET, taux: 100 }]);
    exec("UPDATE t_client SET lg_TYPE_CLIENT_ID = '2' WHERE lg_CLIENT_ID = '" + L.MARQUE + "-CL-QT14C'");
    const venteCarnet = async (k, bon) => {
      await L.nouvelleVente(p);
      await L.choisirType(p, 'Carnet', '3');
      await K.choisirClientListe(p, 'QT14C');
      await L.saisirBon(p, 1, L.MARQUE + '-BON-' + bon);
      const avant = stock(P[k].id);
      await L.taperArticle(p, cips[k]);
      const id = await L.venteCourante(p); L.noterVente(id);
      return { avant, id };
    };
    {
      const v = await venteCarnet(2, 'QT14C1');
      const r = await cloturer(p, tickets);
      ok('3. Paramètre 0, carnet : la question est posée ; « Non » : aucun ticket demandé', r.question && r.tickets.length === 0 && r.demandes === 1, JSON.stringify(r));
      verifierBilan('3. Carnet', v.id, P[2], 1, v.avant);
    }
    {
      const v = await venteCarnet(5, 'QT14C3');
      await quantite(p, cips[5], 2);
      const r = await cloturer(p, tickets, 'yes');
      ok('3 bis. Paramètre 0, carnet : la question est posée ; « Oui » : un ticket, un seul', r.question && JSON.stringify(r.tickets) === '["vo"]' && r.demandes === 1, JSON.stringify(r));
      verifierBilan('3 bis. Carnet', v.id, P[5], 2, v.avant);
    }

    /* 4. parametre 1, carnet */
    A.parametre('KEY_IMPRIMER_TICKET_CAISSE', '1');
    {
      const v = await venteCarnet(3, 'QT14C2');
      const r = await cloturer(p, tickets);
      ok('4. Paramètre 1, carnet : la question est posée (inchangé)', r.question && r.tickets.length === 0 && r.demandes === 1, JSON.stringify(r));
      verifierBilan('4. Carnet', v.id, P[3], 1, v.avant);
    }

    /* 5. parametre 1, comptant */
    {
      await L.nouvelleVente(p);
      const avant = stock(P[4].id);
      await L.taperArticle(p, cips[4]);
      await quantite(p, cips[4], 3);
      const id = await L.venteCourante(p); L.noterVente(id);
      const r = await cloturer(p, tickets);
      ok('5. Paramètre 1, comptant : la question est posée (inchangé)', r.question && r.tickets.length === 0 && r.demandes === 1, JSON.stringify(r));
      verifierBilan('5. Comptant', id, P[4], 3, avant);
    }

    /* 6. vente en depot : meme regle dans VenteEnDepotCtr */
    const regle = await p.evaluate(() => {
      const c = testextjs.app.getController('VenteEnDepotCtr'); const garde = c.ticketCaisse; const out = {};
      if (typeof c.questionTicket !== 'function') { return null; }
      [false, true].forEach((param) => { c.ticketCaisse = param; out[param ? '1' : '0'] = ['1', '2', '3'].map((t) => c.questionTicket(t)); });
      c.ticketCaisse = garde; return out;
    });
    ok('6. Vente en dépôt : question pour le carnet seulement au paramètre 0, pour toutes au paramètre 1',
      !!regle && JSON.stringify(regle['0']) === '[false,false,true]' && JSON.stringify(regle['1']) === '[true,true,true]', JSON.stringify(regle));
    ok('Aucune erreur JavaScript', sess.erreurs.length === 0, sess.erreurs.join(' | '));
  } catch (e) {
    ok('Déroulé sans exception', false, e.stack || String(e));
  } finally {
    if (sess) { await sess.b.close().catch(() => {}); }
    A.nettoyer();
    process.exit(A.bilan() ? 1 : 0);
  }
})();
