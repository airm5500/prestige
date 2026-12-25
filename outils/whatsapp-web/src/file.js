'use strict';
/*
 * FILE D'ENVOI : chaque message demande par Prestige attend son tour, puis part selon les regles (src/regles.js).
 * La file est gardee sur disque (fichier JSON) : un redemarrage du service ne perd rien et ne renvoie rien.
 * Le connecteur WhatsApp est injecte (le vrai : connecteur-wwebjs.js ; un faux dans les tests), ce qui permet de
 * verifier tout le deroule sans telephone.
 *
 * connecteur = { pret(): bool, existe(numero): Promise<bool>, ecrire(numero, ms): Promise, envoyer(numero, texte): Promise<id>,
 *                envoyerMedia(numero, {type, mimeType, nomFichier, donnees: Buffer}, legende): Promise<id> }
 * Pieces jointes (image, document PDF) : gardees sur disque (dossierMedias) le temps de l'envoi, jamais dans la file
 * JSON ; effacees une fois le message envoye, en echec ou annule.
 * rapporter(statuts[]) : envoie a Prestige [{id, statut: sent|failed|delivered|read, erreur}]
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const R = require('./regles');

/** Poids maximal d'une piece jointe (WhatsApp accepte 16 Mo pour une image). */
const MAX_MEDIA = 16 * 1024 * 1024;
/** Rapports gardes au plus : plus que 7 jours d'envois au plafond (150 par jour, 3 etats chacun). */
const MAX_A_RAPPORTER = 5000;

/** Piece jointe recue (base64) controlee : {donnees, type, mimeType, nomFichier, empreinte} ou {refuse}. */
function lireMedia(m) {
  const type = String(m.type || '').toLowerCase();
  if (type !== 'image' && type !== 'document') { return { refuse: 'La pièce jointe doit être une image ou un document PDF.' }; }
  const donnees = Buffer.from(String(m.base64 || ''), 'base64');
  if (!donnees.length) { return { refuse: 'Pièce jointe vide.' }; }
  if (donnees.length > MAX_MEDIA) { return { refuse: 'Pièce jointe trop lourde (16 Mo au plus).' }; }
  const debut = donnees.subarray(0, 8).toString('hex');
  const estPng = debut.startsWith('89504e47'), estJpeg = debut.startsWith('ffd8ff'), estPdf = donnees.subarray(0, 5).toString('latin1') === '%PDF-';
  if (type === 'image' && !estPng && !estJpeg) { return { refuse: 'L\'image doit être un fichier JPEG ou PNG.' }; }
  if (type === 'document' && !estPdf) { return { refuse: 'Le document doit être un fichier PDF.' }; }
  const mimeType = type === 'document' ? 'application/pdf' : (estPng ? 'image/png' : 'image/jpeg');
  const nom = String(m.nomFichier || '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 120) || (type === 'document' ? 'document.pdf' : 'image');
  return { donnees, type, mimeType, nomFichier: nom, empreinte: crypto.createHash('sha256').update(donnees).digest('hex') };
}

class FileEnvoi {
  constructor({ connecteur, rapporter, fichier, dossierMedias, regles, horloge, alea, attendre, journal }) {
    this.connecteur = connecteur;
    this.dossierMedias = dossierMedias || (fichier ? path.join(path.dirname(fichier), 'medias') : null);
    this.rapporter = rapporter || (async () => {});
    this.fichier = fichier;
    this.r = R.regles(regles || {});
    this.horloge = horloge || (() => new Date());
    this.alea = alea || Math.random;
    this.attendre = attendre || ((ms) => new Promise((ok) => setTimeout(ok, ms)));
    this.journal = journal || (() => {});
    this.d = { messages: [], arrets: [], premiereConnexion: null, compteurs: {}, envoyesDepuisPause: 0, echecsConsecutifs: 0, pauseJusqua: 0, aRapporter: [] };
    this.charger();
    this.enCours = false;
    for (const m of this.d.messages) {
      if (m.statut === 'sending') {
        /* coupe pendant l'envoi : parti ou non, on ne sait pas ; le renvoyer seul risquerait un doublon chez le client */
        m.statut = 'failed'; m.erreur = 'Envoi interrompu : vérifiez sur le téléphone avant de renvoyer.';
        this.effacerMedia(m);
        this.d.aRapporter.push({ id: m.id, statut: 'failed', erreur: m.erreur });
      }
    }
  }

  charger() {
    try { if (this.fichier && fs.existsSync(this.fichier)) { Object.assign(this.d, JSON.parse(fs.readFileSync(this.fichier, 'utf8'))); } } catch (e) { this.journal('file illisible, repartie vide'); }
  }

  sauver() {
    if (!this.fichier) { return; }
    fs.mkdirSync(path.dirname(this.fichier), { recursive: true });
    const tmp = this.fichier + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.d));
    fs.renameSync(tmp, this.fichier);
  }

  changerRegles(r) { this.r = R.regles(r || {}); }

  jour(d) { return d.toISOString().slice(0, 10); }
  heure(d) { return d.toISOString().slice(0, 13); }

  etat(maintenant) {
    const c = this.d.compteurs;
    const premiere = this.d.premiereConnexion ? new Date(this.d.premiereConnexion) : maintenant;
    return {
      envoyesJour: c['j' + this.jour(maintenant)] || 0,
      envoyesHeure: c['h' + this.heure(maintenant)] || 0,
      joursActif: Math.floor((maintenant - premiere) / 86400000),
      echecsConsecutifs: this.d.echecsConsecutifs,
      pauseJusqua: this.d.pauseJusqua
    };
  }

  /**
   * Ajoute un message (texte, ou piece jointe avec le texte en legende) ; refuse (sans le mettre en file) un numero
   * invalide, arrete, une piece invalide, ou un doublon du jour (meme texte et meme piece).
   */
  ajouter({ id, to, text, media }) {
    const n = R.numero(to);
    const maintenant = this.horloge();
    text = text === undefined || text === null ? '' : String(text);
    if (!n) { return { refuse: 'Numéro invalide.' }; }
    let piece = null;
    if (media) {
      piece = lireMedia(media);
      if (piece.refuse) { return { refuse: piece.refuse }; }
    } else if (!text.trim()) { return { refuse: 'Message vide.' }; }
    if (text.length > 4096) { return { refuse: 'Message trop long (4096 caractères au plus).' }; }
    if (this.d.arrets.includes(n)) { return { refuse: 'Le destinataire a demandé à ne plus recevoir de messages.' }; }
    const jour = this.jour(maintenant);
    const empreinte = piece ? piece.empreinte : undefined;
    if (this.d.messages.some((m) => m.to === n && m.text === text && (m.media ? m.media.empreinte : undefined) === empreinte
        && m.jour === jour && m.statut !== 'failed')) {
      return { refuse: 'Message identique déjà envoyé aujourd\'hui à ce numéro.' };
    }
    const m = { id: id || 'wweb-' + maintenant.getTime() + '-' + Math.floor(this.alea() * 1e6), to: n, text, statut: 'queued', jour, cree: maintenant.toISOString() };
    if (piece) {
      if (!this.dossierMedias) { return { refuse: 'Pièces jointes indisponibles (dossier non configuré).' }; }
      fs.mkdirSync(this.dossierMedias, { recursive: true });
      const fichier = crypto.randomBytes(12).toString('hex') + '.bin';
      fs.writeFileSync(path.join(this.dossierMedias, fichier), piece.donnees);
      m.media = { type: piece.type, mimeType: piece.mimeType, nomFichier: piece.nomFichier, empreinte, fichier, taille: piece.donnees.length };
    }
    this.d.messages.push(m);
    this.purger(maintenant);
    this.sauver();
    return { id: m.id, position: this.d.messages.filter((x) => x.statut === 'queued').length };
  }

  /** Garde 7 jours d'historique (pour les doublons et l'etat). */
  purger(maintenant) {
    const limite = new Date(maintenant.getTime() - 7 * 86400000).toISOString();
    this.d.messages = this.d.messages.filter((m) => m.statut === 'queued' || m.cree >= limite);
  }

  arreter(numero) {
    const n = R.numero(numero);
    if (n && !this.d.arrets.includes(n)) { this.d.arrets.push(n); }
    for (const m of this.d.messages) { if (m.to === n && m.statut === 'queued') { m.statut = 'failed'; m.erreur = 'Désinscrit (STOP)'; this.effacerMedia(m); this.signaler({ id: m.id, statut: 'failed', erreur: m.erreur }); } }
    this.sauver();
  }

  /** La piece jointe d'un message n'est gardee que le temps de l'envoi. */
  effacerMedia(m) {
    if (!m.media || !m.media.fichier || !this.dossierMedias) { return; }
    try { fs.rmSync(path.join(this.dossierMedias, m.media.fichier), { force: true }); } catch (e) { /* deja effacee */ }
    m.media.fichier = null;
  }

  enAttente() { return this.d.messages.filter((m) => m.statut === 'queued'); }

  /**
   * Traite UN message si les regles le permettent. Rend {envoye|echec|attente: raison, reprise} ; la boucle du service
   * l'appelle sans cesse. Toutes les attentes passent par this.attendre (instantanees dans les tests).
   */
  async etape() {
    const m = this.enAttente()[0];
    if (!m) { return { attente: 'VIDE' }; }
    if (!this.connecteur.pret()) { return { attente: 'NON_CONNECTE' }; }
    const maintenant = this.horloge();
    const v = R.peutEnvoyer(this.r, this.etat(maintenant), maintenant);
    if (!v.ok) { return { attente: v.raison, reprise: v.reprise }; }
    if (!this.d.premiereConnexion) { this.d.premiereConnexion = maintenant.toISOString(); }
    try {
      if (this.r.verifierNumero && !(await this.connecteur.existe(m.to))) {
        return this.fini(m, 'failed', 'Ce numéro n\'a pas de compte WhatsApp.', false);
      }
      const texte = R.variation(m.text, this.alea);
      if (m.media) {
        if (typeof this.connecteur.envoyerMedia !== 'function') {
          return this.fini(m, 'failed', 'Ce moteur WhatsApp n\'envoie pas de pièces jointes.', false);
        }
        const donnees = m.media.fichier ? fs.readFileSync(path.join(this.dossierMedias, m.media.fichier)) : null;
        if (!donnees) { return this.fini(m, 'failed', 'Pièce jointe introuvable sur le poste.', false); }
        if (texte.trim()) { await this.connecteur.ecrire(m.to, R.dureeFrappeMs(this.r, texte, this.alea)); }
        if (m.statut !== 'queued') { return { echec: m.id, erreur: m.erreur }; } /* STOP recu pendant la frappe */
        this.debutEnvoi(m);
        m.waId = await this.connecteur.envoyerMedia(m.to, { type: m.media.type, mimeType: m.media.mimeType, nomFichier: m.media.nomFichier, donnees }, texte);
      } else {
        await this.connecteur.ecrire(m.to, R.dureeFrappeMs(this.r, texte, this.alea));
        if (m.statut !== 'queued') { return { echec: m.id, erreur: m.erreur }; } /* STOP recu pendant la frappe */
        this.debutEnvoi(m);
        m.waId = await this.connecteur.envoyer(m.to, texte);
      }
      const res = this.fini(m, 'sent', null, true);
      await this.attendre(R.delaiSuivantMs(this.r, this.d.envoyesDepuisPause, this.alea));
      return res;
    } catch (e) {
      if (m.statut === 'failed') { return { echec: m.id, erreur: m.erreur }; }
      return this.fini(m, 'failed', String(e && e.message || e).slice(0, 200), false, true);
    }
  }

  /** Ecrit AVANT l'envoi : si le service est coupe pendant l'envoi, le message ne repartira pas une seconde fois. */
  debutEnvoi(m) { m.statut = 'sending'; this.sauver(); }

  fini(m, statut, erreur, compte, echecTechnique) {
    const maintenant = this.horloge();
    m.statut = statut; m.erreur = erreur || undefined; m.fin = maintenant.toISOString();
    this.effacerMedia(m);
    if (compte) {
      const c = this.d.compteurs;
      c['j' + this.jour(maintenant)] = (c['j' + this.jour(maintenant)] || 0) + 1;
      c['h' + this.heure(maintenant)] = (c['h' + this.heure(maintenant)] || 0) + 1;
      this.d.envoyesDepuisPause++;
      this.d.echecsConsecutifs = 0;
    } else if (echecTechnique) {
      this.d.echecsConsecutifs++;
      if (this.d.echecsConsecutifs >= this.r.echecsAvantPause) {
        this.d.pauseJusqua = maintenant.getTime() + this.r.pauseEchecMin * 60000;
        this.d.echecsConsecutifs = 0;
        this.journal('trop d\'echecs consecutifs : pause de ' + this.r.pauseEchecMin + ' min');
      }
    }
    this.sauver();
    this.signaler({ id: m.id, statut, erreur: erreur || '' });
    return statut === 'sent' ? { envoye: m.id } : { echec: m.id, erreur };
  }

  /**
   * Rapport d'un statut a Prestige. Prestige n'affiche « Envoyé » qu'a ce rapport : il est ecrit avec la file AVANT
   * l'appel, et retire seulement quand Prestige l'a pris. Prestige arrete, service coupe, message pas encore enregistre
   * par Prestige : il est rejoue, sinon un message parti resterait « En attente ».
   */
  signaler(statut) {
    this.d.aRapporter.push(statut);
    this.d.aRapporter = this.d.aRapporter.slice(-MAX_A_RAPPORTER);
    this.dernierRejeu = this.dernierRejeu || this.horloge().getTime();
    this.sauver();
    this.transmettre([statut]).catch(() => { /* garde : rejoue plus tard */ });
  }

  async transmettre(lot) {
    const r = await this.rapporter(lot.map((x) => ({ id: x.id, statut: x.statut, erreur: x.erreur })));
    const inconnus = r && Array.isArray(r.inconnus) ? r.inconnus : [];
    const maintenant = this.horloge().getTime();
    this.d.aRapporter = this.d.aRapporter.filter((x) => {
      if (!lot.includes(x)) { return true; }
      if (!inconnus.includes(x.id)) { return false; }
      /* message pas (encore) enregistre par Prestige : rejoue pendant une heure au plus */
      x.inconnuDepuis = x.inconnuDepuis || maintenant;
      return maintenant - x.inconnuDepuis < 3600000;
    });
    this.sauver();
  }

  /** Rapports gardes, rejoues au plus une fois par minute (appele par la boucle du service). */
  async rejouerRapports() {
    const maintenant = this.horloge().getTime();
    if (!this.d.aRapporter.length || maintenant - (this.dernierRejeu || 0) < 60000) { return; }
    this.dernierRejeu = maintenant;
    try { await this.transmettre(this.d.aRapporter.slice()); } catch (e) { /* toujours injoignable : au prochain essai */ }
  }

  /** Accuse de reception de WhatsApp (2 = distribue, 3 = lu, -1 = refuse apres l'envoi) pour un message envoye. */
  accuse(waId, niveau, motif) {
    const m = this.d.messages.find((x) => x.waId === waId);
    if (!m) { return; }
    if (niveau < 0) {
      if (m.statut !== 'sent') { return; } /* deja distribue ou lu : un refus en retard ne compte pas */
      m.statut = 'failed'; m.erreur = String(motif || 'WhatsApp a refusé le message.').slice(0, 200);
      this.sauver();
      this.signaler({ id: m.id, statut: 'failed', erreur: m.erreur });
      return;
    }
    const statut = niveau >= 3 ? 'read' : (niveau >= 2 ? 'delivered' : null);
    if (statut && m.statut !== statut) { m.statut = statut; this.sauver(); this.signaler({ id: m.id, statut, erreur: '' }); }
  }

  resume() {
    const maintenant = this.horloge();
    const e = this.etat(maintenant);
    return { enAttente: this.enAttente().length, envoyesAujourdhui: e.envoyesJour, envoyesCetteHeure: e.envoyesHeure,
      plafondDuJour: R.plafondDuJour(this.r, e.joursActif), joursActif: e.joursActif,
      pauseJusqua: e.pauseJusqua > maintenant.getTime() ? new Date(e.pauseJusqua).toISOString() : null, regles: this.r };
  }
}

module.exports = { FileEnvoi, lireMedia, MAX_MEDIA };
