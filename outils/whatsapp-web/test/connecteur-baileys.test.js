'use strict';
/* Connecteur Baileys avec une FAUSSE bibliotheque : les memes evenements que Baileys (QR, ouverture, message entrant,
   message illisible, accuses, coupure, appareil delie), sans telephone ni reseau. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { EventEmitter } = require('events');
const { creerConnecteur } = require('../src/connecteur-baileys');

function fausseBibliotheque(opts = {}) {
  const sockets = [];
  const lib = {
    sockets,
    loggedOut: 401,
    useMultiFileAuthState: async () => { if (opts.lire) { opts.lire(); } return { state: { creds: {}, keys: {} }, saveCreds: opts.sauver || (() => {}) }; },
    makeCacheableSignalKeyStore: (k) => k,
    fetchLatestBaileysVersion: async () => ({ version: [2, 3000, 1] }),
    fabrique: (opts) => {
      const ev = new EventEmitter();
      const s = { opts, ev, envois: [], presences: [], user: null, fin: false, delie: false,
        onWhatsApp: async (n) => (n === '2250000000000' ? [] : [{ exists: true, jid: n + '@s.whatsapp.net', lid: '777' + n.slice(-3) + '@lid' }]),
        presenceSubscribe: async () => {}, sendPresenceUpdate: async (p, jid) => { s.presences.push(p); },
        sendMessage: async (jid, contenu) => { s.envois.push([jid, contenu]); return { key: { id: 'W' + s.envois.length }, message: { conversation: contenu.text } }; },
        logout: async () => { s.delie = true; }, end: () => { s.fin = true; } };
      sockets.push(s);
      return s;
    }
  };
  return lib;
}

const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

function connecteur(opts = {}) {
  const lib = fausseBibliotheque(opts);
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-b-'));
  const recus = [], accuses = [], santes = [], notes = [];
  let t = 10000000;
  const c = creerConnecteur({ dossierSession: dossier, journal: (m) => notes.push(m), baileys: async () => lib, horloge: () => t, delaiReconnexionMs: opts.delai || 10,
    surMessage: (n, texte, info) => recus.push([n, texte, info.type]), surAccuse: (id, niv) => accuses.push([id, niv]), surSante: (r) => santes.push(r.sante) });
  return { c, lib, dossier, recus, accuses, santes, notes, avancer: (ms) => { t += ms; } };
}

async function connecte(x) {
  await pause(20);
  const s = x.lib.sockets[x.lib.sockets.length - 1];
  s.ev.emit('connection.update', { qr: 'QR-TEXTE' });
  await pause(50);
  assert.strictEqual(x.c.etat().etat, 'QR');
  assert.ok(/^data:image\/png;base64,/.test(x.c.qrImage()), 'QR en image');
  s.user = { id: '2250701020304:12@s.whatsapp.net', name: 'Officine' };
  s.ev.emit('connection.update', { connection: 'open' });
  await pause(5);
  return s;
}

test('QR puis connexion : etat CONNECTE, numero de l\'officine, pret a envoyer', async () => {
  const x = connecteur();
  assert.strictEqual(x.c.pret(), false);
  await connecte(x);
  const e = x.c.etat();
  assert.strictEqual(e.etat, 'CONNECTE');
  assert.strictEqual(e.numero, '2250701020304');
  assert.strictEqual(e.moteur, 'baileys');
  assert.strictEqual(e.sante, 'OK');
  assert.strictEqual(x.c.pret(), true);
  x.c.fermer();
});

test('envoi : numero resolu, « en train d\'ecrire », message garde pour les demandes de renvoi', async () => {
  const x = connecteur();
  const s = await connecte(x);
  assert.strictEqual(await x.c.existe('+225 07 08 09 10 11'), true);
  assert.strictEqual(await x.c.existe('2250000000000'), false, 'numero sans WhatsApp');
  await x.c.ecrire('2250708091011', 5);
  assert.deepStrictEqual(s.presences, ['composing', 'paused']);
  const id = await x.c.envoyer('2250708091011', 'Votre commande est prête');
  assert.strictEqual(id, 'W1');
  assert.deepStrictEqual(s.envois[0], ['2250708091011@s.whatsapp.net', { text: 'Votre commande est prête' }]);
  const renvoi = await s.opts.getMessage({ id: 'W1' });
  assert.deepStrictEqual(renvoi, { conversation: 'Votre commande est prête' }, 'le message peut etre renvoye au telephone qui le redemande');
  x.c.fermer();
  assert.ok(fs.existsSync(path.join(x.dossier, 'messages-envoyes.json')), 'cache ecrit a l\'arret');
  assert.ok(s.fin && !s.delie, 'arret propre : connexion fermee sans delier l\'appareil');
});

test('reponse d\'un client adressee en @lid : numero retrouve grace a la correspondance apprise a l\'envoi', async () => {
  const x = connecteur();
  const s = await connecte(x);
  await x.c.existe('2250708091011');
  s.ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: '777011@lid', id: 'E1' }, message: { conversation: 'Merci' }, pushName: 'Awa' }] });
  assert.deepStrictEqual(x.recus, [['2250708091011', 'Merci', 'TEXTE']]);
  /* groupes et diffusions ignores, messages envoyes par l'officine ignores */
  s.ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: '1@g.us' }, message: { conversation: 'x' } }, { key: { fromMe: true, remoteJid: '1@s.whatsapp.net' }, message: { conversation: 'x' } }] });
  assert.strictEqual(x.recus.length, 1);
  x.c.fermer();
});

test('accuses : distribue puis lu', async () => {
  const x = connecteur();
  const s = await connecte(x);
  s.ev.emit('messages.update', [{ key: { id: 'W1', fromMe: true }, update: { status: 3 } }, { key: { id: 'W1', fromMe: true }, update: { status: 4 } }]);
  assert.deepStrictEqual(x.accuses, [['W1', 2], ['W1', 3]]);
  x.c.fermer();
});

test('reponses illisibles en serie sans reception saine : sante DEGRADE signalee, puis OK a la reception suivante', async () => {
  const x = connecteur();
  const s = await connecte(x);
  x.avancer(120000);
  for (let i = 0; i < 3; i++) { s.ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: '1@s.whatsapp.net', id: 'I' + i } }] }); }
  assert.strictEqual(x.c.etat().sante, 'DEGRADE');
  assert.ok(/reconnectez/i.test(x.c.etat().raisonSante));
  s.ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: '2250708091011@s.whatsapp.net', id: 'E2' }, message: { conversation: 'ok' } }] });
  assert.strictEqual(x.c.etat().sante, 'OK');
  assert.deepStrictEqual(x.santes, ['DEGRADE', 'OK']);
  x.c.fermer();
});

test('coupure : reconnexion automatique ; appareil delie depuis le telephone : session effacee, nouveau QR', async () => {
  const x = connecteur();
  const s = await connecte(x);
  s.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 428 } } } });
  assert.strictEqual(x.c.etat().etat, 'DECONNECTE');
  assert.strictEqual(x.c.etat().numero, '2250701020304', 'coupure simple : le numero reste connu');
  await pause(60);
  assert.strictEqual(x.lib.sockets.length, 2, 'nouvelle connexion ouverte seule');
  const s2 = x.lib.sockets[1];
  fs.writeFileSync(path.join(x.dossier, 'creds.json'), '{}');
  s2.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 401 } } } });
  assert.strictEqual(x.c.etat().numero, null);
  assert.ok(!fs.existsSync(path.join(x.dossier, 'creds.json')), 'session effacee');
  x.c.fermer();
});

test('les journaux ne contiennent ni texte de message ni numero', async () => {
  const x = connecteur();
  const s = await connecte(x);
  await x.c.envoyer('2250708091011', 'Texte confidentiel');
  s.ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: '2250708091011@s.whatsapp.net', id: 'E3' }, message: { conversation: 'Réponse confidentielle' } }] });
  await s.opts.getMessage({ id: 'W1' });
  x.c.fermer();
  const tout = x.notes.join('\n');
  assert.ok(!/confidentiel/i.test(tout) && !/0708091011/.test(tout), tout);
});

test('reseau coupe : les tentatives s\'espacent (pas de martelage), etat « Demarrage » tant que le numero n\'est pas appaire', async () => {
  const x = connecteur();
  await pause(20);
  const debut = Date.now();
  for (let i = 0; i < 4; i++) {
    const s = x.lib.sockets[x.lib.sockets.length - 1];
    s.ev.emit('connection.update', { connection: 'connecting' });
    assert.strictEqual(x.c.etat().etat, 'INITIALISATION', 'jamais appaire : pas de « connexion en cours »');
    s.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { output: { statusCode: 408 } } } });
    const n = x.lib.sockets.length;
    await new Promise((ok) => { const v = setInterval(() => { if (x.lib.sockets.length > n) { clearInterval(v); ok(); } }, 2); });
  }
  /* delais 10, 20, 40, 80 ms : au moins 150 ms pour 4 tentatives (une reprise fixe a 10 ms en prendrait 40) */
  assert.ok(Date.now() - debut >= 150, 'delai qui double : ' + (Date.now() - debut) + ' ms');
  x.c.fermer();
});

test('pieces jointes : image avec legende, PDF en document avec son nom', async () => {
  const x = connecteur();
  const s = await connecte(x);
  const png = Buffer.from('89504e47', 'hex');
  assert.ok(await x.c.envoyerMedia('2250708091011', { type: 'image', mimeType: 'image/png', nomFichier: 'v.png', donnees: png }, 'Promo du mois'));
  assert.deepStrictEqual(s.envois[0], ['2250708091011@s.whatsapp.net', { image: png, mimetype: 'image/png', caption: 'Promo du mois' }]);
  const pdf = Buffer.from('%PDF-1.4');
  await x.c.envoyerMedia('2250708091011', { type: 'document', mimeType: 'application/pdf', nomFichier: 'facture.pdf', donnees: pdf }, '');
  assert.deepStrictEqual(s.envois[1][1], { document: pdf, mimetype: 'application/pdf', fileName: 'facture.pdf', caption: undefined });
  x.c.fermer();
});

test('Baileys 7 : le numero verifie ne rend plus le @lid, la correspondance vient de la bibliotheque', async () => {
  const x = connecteur();
  const s = await connecte(x);
  s.onWhatsApp = async (n) => [{ exists: true, jid: n + '@s.whatsapp.net' }];
  s.signalRepository = { lidMapping: { getLIDForPN: async (pn) => (pn === '2250708091011@s.whatsapp.net' ? '888011:0@lid' : null) } };
  assert.strictEqual(await x.c.existe('2250708091011'), true);
  s.ev.emit('messages.upsert', { type: 'notify', messages: [{ key: { remoteJid: '888011@lid', id: 'E9' }, message: { conversation: 'Merci' } }] });
  assert.deepStrictEqual(x.recus, [['2250708091011', 'Merci', 'TEXTE']]);
  s.signalRepository.lidMapping.getLIDForPN = async () => { throw new Error('indisponible'); };
  assert.strictEqual(await x.c.existe('2250102030405'), true, 'correspondance indisponible : l\'envoi reste possible');
  x.c.fermer();
});

test('refus tardif de WhatsApp (accuse en erreur) : signale avec son code, sans numero', async () => {
  const x = connecteur();
  const s = await connecte(x);
  s.ev.emit('messages.update', [{ key: { id: 'W1', fromMe: true }, update: { status: 0, messageStubParameters: ['463'] } }]);
  assert.strictEqual(x.accuses.length, 1);
  assert.deepStrictEqual(x.accuses[0].slice(0, 2), ['W1', -1]);
  x.c.fermer();
});

test('vraie bibliotheque : les cles de chiffrement se demandent par @lid (une version 6 est refusee par WhatsApp : bad-request)', async () => {
  const { chargerBaileys } = require('../src/connecteur-baileys');
  const lib = await chargerBaileys();
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'wa-v-'));
  const { state } = await lib.useMultiFileAuthState(dossier);
  const muet = { level: 'silent', child() { return this; }, trace() {}, debug() {}, info() {}, warn() {}, error() {}, fatal() {} };
  const s = lib.fabrique({ auth: state, logger: muet, waWebSocketUrl: 'ws://127.0.0.1:9', printQRInTerminal: false });
  s.ev.on('connection.update', () => {});
  try {
    assert.strictEqual(typeof (s.signalRepository && s.signalRepository.lidMapping && s.signalRepository.lidMapping.getLIDForPN), 'function');
  } finally { s.end(undefined); fs.rmSync(dossier, { recursive: true, force: true }); }
});

/* 24/12 : apres le scan, WhatsApp ferme la connexion (515) et attend le service AUSSITOT ; notre delai avait grandi a
   chaque QR perime (1 min) : le telephone affichait « connexion impossible », et la liaison etait perdue. */
const fermer = (s, code, raison) => s.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { message: raison, output: { statusCode: code } } } });
const attendreSocket = async (x, n, ms) => { const t = Date.now(); while (x.lib.sockets.length < n && Date.now() - t < ms) { await pause(2); } return x.lib.sockets.length >= n; };

test('QR perimes puis scan : un nouveau QR revient sans attendre, et la reconnexion apres le scan est immediate', async () => {
  const x = connecteur({ delai: 60 });
  await pause(20);
  for (let i = 0; i < 6; i++) {
    const s = x.lib.sockets[x.lib.sockets.length - 1];
    s.ev.emit('connection.update', { qr: 'QR' + i }); await pause(30);
    fermer(s, 408, 'QR refs attempts ended');
    assert.ok(await attendreSocket(x, i + 2, 150), 'QR perime n° ' + (i + 1) + ' : le delai ne grandit pas');
  }
  const s = x.lib.sockets[x.lib.sockets.length - 1], n = x.lib.sockets.length;
  s.ev.emit('connection.update', { qr: 'QR' }); await pause(30);
  fermer(s, 515, 'Stream Errored (restart required)');
  assert.strictEqual(x.c.etat().etat, 'AUTHENTIFIE', 'connexion en cours, pas « Déconnecté »');
  assert.ok(await attendreSocket(x, n + 1, 40), 'reconnexion immediate apres le scan');
  x.c.fermer();
});

test('reconnexion apres le scan : attend que les cles du scan soient ecrites', async () => {
  let ecrites = false, vues = null;
  const x = connecteur({ sauver: async () => { await pause(40); ecrites = true; }, lire: () => { vues = ecrites; } });
  await pause(20);
  const s = x.lib.sockets[0];
  s.ev.emit('creds.update', {});
  fermer(s, 515, 'restart required');
  assert.ok(await attendreSocket(x, 2, 400));
  assert.strictEqual(vues, true);
  x.c.fermer();
});

test('redemarrages demandes sans fin (515) : espaces apres trois, pas de martelage', async () => {
  const x = connecteur({ delai: 30 });
  await pause(20);
  const t = Date.now();
  for (let i = 0; i < 6; i++) { fermer(x.lib.sockets[x.lib.sockets.length - 1], 515, 'restart required'); await attendreSocket(x, i + 2, 2000); }
  assert.ok(Date.now() - t >= 200, (Date.now() - t) + ' ms');
  x.c.fermer();
});

test('coupure : le journal dit le code et la raison, sans numero ; deliaison par WhatsApp ou par le telephone', async () => {
  const x = connecteur();
  const s = await connecte(x);
  fermer(s, 401, 'Stream Errored (conflict) 2250701020304');
  const l = x.notes.find((m) => /code 401/.test(m)) || '';
  assert.ok(/conflict/.test(l) && !/2250701020304/.test(l), l);
  assert.match(x.c.etat().erreur, /délié/);
  x.c.fermer();
});

test('ancienne connexion qui se ferme en retard : ni session effacee, ni connexion en double', async () => {
  const x = connecteur();
  const s = await connecte(x);
  fermer(s, 428, 'Connection Closed');
  await attendreSocket(x, 2, 500);
  fs.writeFileSync(path.join(x.dossier, 'creds.json'), '{}');
  fermer(s, 401, 'Stream Errored (conflict)');
  await pause(60);
  assert.ok(fs.existsSync(path.join(x.dossier, 'creds.json')), 'session de la nouvelle connexion gardee');
  assert.strictEqual(x.lib.sockets.length, 2);
  x.c.fermer();
});

test('connexions breves refermees par 515 : la limite de reconnexions immediates tient', async () => {
  const x = connecteur({ delai: 40 });
  await pause(20);
  const t = Date.now();
  for (let i = 0; i < 6; i++) {
    const s = x.lib.sockets[x.lib.sockets.length - 1];
    s.ev.emit('connection.update', { connection: 'open' }); fermer(s, 515, 'restart required');
    await attendreSocket(x, i + 2, 2000);
  }
  assert.ok(Date.now() - t >= 110, (Date.now() - t) + ' ms');
  x.c.fermer();
});

test('raison de coupure : liste connue seulement, jamais un numero ecrit avec des espaces ni un texte libre', async () => {
  const x = connecteur();
  const s = await connecte(x);
  s.ev.emit('connection.update', { connection: 'close', lastDisconnect: { error: { message: 'refus pour +225 07 01 02 03 04 Bonjour Awa',
    data: { tag: 'conflict', attrs: { type: 'device_removed' } }, output: { statusCode: 401 } } } });
  const tout = x.notes.join('\n');
  assert.ok(!/07 01 02|Awa/.test(tout), tout);
  assert.ok(/code 401.*device_removed/.test(tout), tout);
  x.c.fermer();
});
