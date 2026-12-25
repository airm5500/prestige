'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { FileEnvoi } = require('../src/file');

function faux({ existe = () => true, envoyer } = {}) {
  const envois = [], frappes = [];
  return { envois, frappes, pret: () => true, existe: async (n) => existe(n), ecrire: async (n, ms) => frappes.push([n, ms]),
    envoyer: envoyer || (async (n, t) => { envois.push([n, t]); return 'wa-' + envois.length; }) };
}

function file(opts = {}) {
  let maintenant = opts.debut || new Date(2026, 9, 7, 10, 0);
  const attentes = [];
  const rapports = [];
  const f = new FileEnvoi({ connecteur: opts.c || faux(), fichier: null, regles: opts.regles || {}, horloge: () => maintenant,
    alea: () => 0.5, attendre: async (ms) => { attentes.push(ms); maintenant = new Date(maintenant.getTime() + ms); }, rapporter: async (s) => rapports.push(...s) });
  return { f, attentes, rapports, avancer: (ms) => { maintenant = new Date(maintenant.getTime() + ms); } };
}

test('un message part apres « en train d\'ecrire », puis un delai aleatoire', async () => {
  const c = faux(); const { f, attentes, rapports } = file({ c });
  assert.ok(f.ajouter({ id: 'a', to: '+225 07 08 09 10 11', text: '{Bonjour|Bonsoir} Awa' }).id);
  const r = await f.etape();
  assert.deepStrictEqual(r, { envoye: 'a' });
  assert.deepStrictEqual(c.envois, [['2250708091011', 'Bonsoir Awa']], 'numero normalise, variation appliquee');
  assert.ok(c.frappes[0][1] >= 1500);
  assert.strictEqual(attentes[0], 40000, 'delai entre 20 et 60 s');
  assert.deepStrictEqual(rapports, [{ id: 'a', statut: 'sent', erreur: '' }]);
});

test('refus a l\'entree : numero invalide, doublon du jour, desinscrit', async () => {
  const { f } = file();
  assert.ok(f.ajouter({ to: 'abc', text: 'x' }).refuse);
  assert.ok(f.ajouter({ to: '2250708091011', text: '' }).refuse);
  assert.ok(f.ajouter({ to: '2250708091011', text: 'rappel' }).id);
  assert.match(f.ajouter({ to: '2250708091011', text: 'rappel' }).refuse, /identique/);
  f.arreter('2250708091011');
  assert.match(f.ajouter({ to: '2250708091011', text: 'autre' }).refuse, /ne plus recevoir/);
  assert.strictEqual(f.enAttente().length, 0, 'le message en attente du desinscrit est annule');
});

test('numero sans WhatsApp : echec sans envoi', async () => {
  const c = faux({ existe: () => false }); const { f, rapports } = file({ c });
  f.ajouter({ id: 'b', to: '2250101010101', text: 'x' });
  await f.etape();
  assert.strictEqual(c.envois.length, 0);
  assert.match(rapports[0].erreur, /pas de compte WhatsApp/);
});

test('montee en charge : 20 messages le premier jour, puis attente au lendemain', async () => {
  const c = faux(); const { f } = file({ c, regles: { plafondHeure: 1000 } });
  for (let i = 0; i < 25; i++) { f.ajouter({ to: '22507000000' + String(i).padStart(2, '0'), text: 'm' + i }); }
  let r; let n = 0;
  while ((r = await f.etape()).envoye) { n++; }
  assert.strictEqual(n, 20);
  assert.strictEqual(r.attente, 'PLAFOND_JOUR');
});

test('longue pause toutes les 15 messages, heures d\'envoi respectees', async () => {
  const c = faux(); const { f, attentes } = file({ c, regles: { monteeEnCharge: false, plafondHeure: 1000 } });
  for (let i = 0; i < 16; i++) { f.ajouter({ to: '22507000000' + String(i).padStart(2, '0'), text: 'm' }); }
  for (let i = 0; i < 16; i++) { await f.etape(); }
  assert.ok(attentes[14] >= 5 * 60000, 'pause longue apres le 15e : ' + attentes[14]);
  const soir = file({ debut: new Date(2026, 9, 7, 21, 0) });
  soir.f.ajouter({ to: '2250708091011', text: 'x' });
  assert.strictEqual((await soir.f.etape()).attente, 'HORS_HORAIRES');
});

test('trois echecs techniques consecutifs : pause de protection', async () => {
  const c = faux({ envoyer: async () => { throw new Error('reseau'); } }); const { f } = file({ c });
  for (let i = 0; i < 4; i++) { f.ajouter({ to: '2250700000' + i + '11', text: 'x' }); }
  await f.etape(); await f.etape(); await f.etape();
  assert.strictEqual((await f.etape()).attente, 'PAUSE');
});

test('accuses de reception rapportes (distribue, lu)', async () => {
  const { f, rapports } = file();
  f.ajouter({ id: 'z', to: '2250708091011', text: 'x' });
  await f.etape();
  f.accuse('wa-1', 2); f.accuse('wa-1', 3);
  assert.deepStrictEqual(rapports.map((x) => x.statut), ['sent', 'delivered', 'read']);
});

test('refus tardif de WhatsApp : un message parti puis refuse passe en echec avec son motif, jamais un message distribue', async () => {
  const { f, rapports } = file();
  f.ajouter({ id: 'r', to: '2250708091011', text: 'x' });
  await f.etape();
  f.accuse('wa-1', -1, 'WhatsApp a refusé le message (code 463).');
  assert.deepStrictEqual(rapports.map((x) => x.statut), ['sent', 'failed']);
  assert.match(rapports[1].erreur, /463/);
  assert.ok(f.ajouter({ to: '2250708091011', text: 'x' }).id, 'refuse : le meme texte peut etre renvoye le jour meme');
  await f.etape();
  f.accuse('wa-2', 2); f.accuse('wa-2', -1, 'tard');
  assert.strictEqual(rapports[rapports.length - 1].statut, 'delivered', 'un message distribue ne redevient pas un echec');
});

test('Prestige injoignable au moment du depart : le rapport est garde et rejoue, une seule fois', async () => {
  let joignable = false; const recus = [];
  const { f, avancer } = file();
  f.rapporter = async (s) => { if (!joignable) { throw new Error('injoignable'); } recus.push(...s); };
  f.ajouter({ id: 'g', to: '2250708091011', text: 'x' });
  await f.etape();
  await new Promise((ok) => setImmediate(ok));
  assert.strictEqual(f.d.aRapporter.length, 1, 'garde (et sauve avec la file)');
  await f.rejouerRapports();
  assert.strictEqual(f.d.aRapporter.length, 1, 'pas de martelage avant une minute');
  avancer(61000); joignable = true;
  await f.rejouerRapports();
  assert.deepStrictEqual(recus.map((x) => [x.id, x.statut]), [['g', 'sent']]);
  avancer(61000); await f.rejouerRapports();
  assert.strictEqual(recus.length, 1);
});

/* releve par Codex le 24/12 : aucun depart ni refus ne doit rester inconnu de Prestige */
const tick = () => new Promise((ok) => setImmediate(ok));

test('client desinscrit (STOP) : ses messages en file sont rapportes en echec', async () => {
  const { f, rapports } = file();
  f.ajouter({ id: 's1', to: '2250708091011', text: 'x' }); f.ajouter({ id: 's2', to: '2250102030405', text: 'y' });
  f.arreter('2250708091011'); await tick();
  assert.deepStrictEqual(rapports.map((x) => [x.id, x.statut]), [['s1', 'failed']]);
});

test('message pas encore enregistre par Prestige (rapport arrive trop tot) : rejoue, puis abandonne au bout d\'une heure', async () => {
  let inconnus = ['e'], appels = 0;
  const { f, avancer } = file();
  f.rapporter = async () => { appels++; return { inconnus }; };
  f.ajouter({ id: 'e', to: '2250708091011', text: 'x' });
  await f.etape(); await tick();
  assert.strictEqual(f.d.aRapporter.length, 1, 'inconnu de Prestige : garde');
  inconnus = []; avancer(61000); await f.rejouerRapports();
  assert.strictEqual(f.d.aRapporter.length, 0); assert.strictEqual(appels, 2);
  inconnus = ['e2']; f.ajouter({ id: 'e2', to: '2250102030405', text: 'x' }); await f.etape(); await tick();
  for (let i = 0; i < 70; i++) { avancer(61000); await f.rejouerRapports(); }
  assert.strictEqual(f.d.aRapporter.length, 0, 'jamais connu : pas de rejeu sans fin');
});

test('arret du service : le rapport est sur disque avant l\'appel ; un envoi interrompu n\'est jamais refait', async () => {
  const fs = require('fs'), os = require('os'), path = require('path');
  const fichier = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'wa-f-')), 'file.json');
  const lire = () => JSON.parse(fs.readFileSync(fichier, 'utf8'));
  let pendant = null; const c = faux({ envoyer: async () => { pendant = lire(); return 'wa-1'; } });
  const f = new FileEnvoi({ connecteur: c, fichier, horloge: () => new Date(2026, 9, 7, 10, 0), alea: () => 0.5, attendre: async () => {}, rapporter: () => new Promise(() => {}) });
  f.ajouter({ id: 'k', to: '2250708091011', text: 'x' });
  await f.etape();
  assert.strictEqual(lire().aRapporter.length, 1, 'rapport garde tant que Prestige n\'a pas repondu');
  assert.strictEqual(pendant.messages[0].statut, 'sending');
  /* coupure au milieu de l'envoi : au redemarrage, rien ne repart et Prestige apprend l'incertitude */
  fs.writeFileSync(fichier, JSON.stringify(pendant));
  const c2 = faux();
  const g = new FileEnvoi({ connecteur: c2, fichier, horloge: () => new Date(2026, 9, 7, 10, 5), attendre: async () => {} });
  assert.deepStrictEqual(await g.etape(), { attente: 'VIDE' });
  assert.strictEqual(c2.envois.length, 0);
  assert.strictEqual(g.d.aRapporter[0].statut, 'failed');
  assert.match(g.d.aRapporter[0].erreur, /interrompu/);
});

test('STOP recu pendant la frappe : le message ne part pas', async () => {
  let f; const c = faux(); c.ecrire = async () => { f.arreter('2250708091011'); }; const x = file({ c }); f = x.f;
  f.ajouter({ id: 'p', to: '2250708091011', text: 'x' });
  await f.etape(); await tick();
  assert.strictEqual(c.envois.length, 0);
  assert.deepStrictEqual(x.rapports.map((r) => [r.id, r.statut]), [['p', 'failed']]);
});
