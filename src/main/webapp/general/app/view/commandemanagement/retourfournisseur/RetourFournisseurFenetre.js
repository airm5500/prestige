/* global Ext, PrestigeToast */

/*
 * RETOUR FOURNISSEUR, FENETRE « DEUX VOLETS » (28/12, presentation 2 choisie).
 *
 * Produits du BL a gauche, retour en preparation a droite ; un clic ajoute le produit. La saisie reste dans la fenetre :
 * rien n'est ecrit avant « Valider », « Mettre en attente » ou l'envoi PharmaML, qui enregistrent tout en une fois.
 * Chaque ligne dit ce qui sort du rayon et ce qui sort de la reserve : le rayon d'abord, la reserve pour le reste.
 *
 * API REST v1/retourfournisseur/saisie ; les etats (validation, attente, refus, abandon) gardent leurs services.
 * Aucune fenetre de confirmation : le bouton demande, puis agit au second clic ; le resultat s'ecrit au pied.
 */
Ext.define('testextjs.view.commandemanagement.retourfournisseur.RetourFournisseurFenetre', {
    extend: 'Ext.window.Window',
    xtype: 'retourfournisseurfenetre',
    cls: 'vc-fenetre rf-fenetre',
    header: false,
    modal: true,
    resizable: false,
    draggable: false,
    closeAction: 'destroy',
    bodyPadding: 0,
    layout: 'fit',
    /** retour a ouvrir ; vide : nouveau retour */
    retourId: null,
    /** BL deja choisi (etat de controle des achats) : identifiant */
    blId: null,
    /** appele quand un retour a ete enregistre, valide, refuse... */
    apres: null,

    statics: {
        API: '../api/v1/retourfournisseur/',
        /* memes regles que RepartitionRetour (serveur) */
        reserveProposee: function (quantite, rayon, reserve) {
            return Math.max(0, Math.min(Math.max(0, reserve), quantite - Math.max(0, rayon)));
        },
        maximum: function (recue, deja, rayon, reserve) {
            return Math.max(0, Math.min(recue - deja, Math.max(0, rayon) + Math.max(0, reserve)));
        },
        TYPES_PML: {RETOUR: 'Demande de retour', RECLAMATION: 'Réclamation', AUCUN: 'Non envoyé (motif interne)'}
    },

    initComponent: function () {
        var me = this, vue = Ext.getBody().getViewSize();
        me.width = Math.min(1200, vue.width - 20);
        me.height = Math.min(700, vue.height - 20);
        me.lignes = [];
        me.produits = [];
        me.motifs = [];
        me.bl = null;
        me.retour = null;
        me.motif = ''; // dernier motif choisi : propose au produit suivant, chaque ligne garde le sien
        me.commentaire = '';
        me.reponse = '';
        me.recherche = '';
        me.pml = {};
        me.sale = false;
        me.creeIci = false;
        me.peutValider = false;
        me.suite = 0;
        me.html = '<div class="vc"><div class="vc-chargement">Ouverture du retour…</div></div>';
        me.callParent(arguments);
        me.on('afterrender', me.demarrer, me);
        me.on('destroy', me.finir, me);
    },

    demarrer: function () {
        var me = this, dom = me.getEl().dom;
        me.getEl().on('click', me.surClic, me, {delegate: '[data-action]'});
        dom.addEventListener('input', Ext.Function.bind(me.surSaisie, me));
        dom.addEventListener('change', Ext.Function.bind(me.surChoix, me));
        dom.addEventListener('keydown', Ext.Function.bind(me.surTouche, me));
        me.surEchap = function (e) {
            if (e.key === 'Escape' && Ext.WindowManager.getActive() === me) {
                e.preventDefault();
                me.fermer();
            }
        };
        document.addEventListener('keydown', me.surEchap);
        /* page quittee apres un enregistrement ni valide ni mis en attente : la saisie est retiree, comme avant */
        me.surDepart = function () {
            if (me.saisieARetirer() && navigator.sendBeacon) {
                navigator.sendBeacon(me.self.API + 'retirer-saisie/' + encodeURIComponent(me.retour.id), '');
            }
        };
        window.addEventListener('pagehide', me.surDepart);
        me.appeler('GET', 'droits', null, function (r) {
            me.peutValider = r.peutValider === true;
            if (me.retourId || me.blId) {
                me.lire(me.retourId ? {id: me.retourId} : {blId: me.blId});
            } else {
                me.dessiner();
                me.champ('[data-bl]').focus();
            }
        });
    },

    /* ExtJS met le curseur sur la fenetre elle-meme : il va au champ a remplir, sans quitter celui ou l'on ecrit */
    focus: function () {
        var dom = this.getEl().dom, actif = document.activeElement, c;
        if (actif === dom || !dom.contains(actif)) {
            c = this.champ('[data-bl], [data-recherche]:not(:disabled)') || dom;
            c.focus();
        }
        return this;
    },

    finir: function () {
        clearTimeout(this.minuteur);
        clearTimeout(this.attenteBl);
        document.removeEventListener('keydown', this.surEchap);
        window.removeEventListener('pagehide', this.surDepart);
    },

    /* ------------------------------------------------------------------------------------------------ echanges */

    appeler: function (methode, chemin, corps, suite, echec) {
        var me = this, o = {method: methode, url: (chemin.indexOf('../') === 0 ? '' : me.self.API) + chemin, timeout: 120000,
            callback: function (options, succes, reponse) {
                var r = Ext.decode(reponse.responseText || '', true);
                if (me.isDestroyed) {
                    return;
                }
                if (succes && r && r.success !== false) {
                    suite(r);
                    return;
                }
                /* page de connexion ou reponse coupee : ce n'est pas une reussite */
                r = r || {msg: succes ? 'Réponse illisible du serveur : reconnectez-vous, puis vérifiez la liste.' : ''};
                r.msg = Ext.util.Format.stripTags(String(r.msg || (reponse.status ? 'Le serveur a répondu ' + reponse.status + '.'
                        : 'Le serveur ne répond pas : rien n\'a été confirmé, vérifiez la liste.')).replace(/<br\s*\/?>/g, ' '));
                (echec || function (x) {
                    me.occuper(false);
                    me.ecrire(x.msg, true);
                })(r);
            }};
        if (methode === 'GET') {
            o.params = corps || {};
        } else {
            o.jsonData = corps || {};
        }
        Ext.Ajax.request(o);
    },

    lire: function (cle, texte, erreur) {
        var me = this, numero = me.lecture = (me.lecture || 0) + 1;
        me.appeler('GET', 'saisie', cle, function (r) {
            if (numero !== me.lecture) {
                return; /* un autre BL a ete choisi entre-temps */
            }
            me.occuper(false);
            me.pmlLance = false;
            me.recevoir(r);
            me.dessiner();
            me.ecrire(texte, erreur);
            me.chargerPml();
            var c = me.champ(me.retour ? '[data-q]' : '[data-recherche]');
            if (c) {
                c.focus();
            }
        }, function (r) {
            if (numero !== me.lecture) {
                return;
            }
            me.occuper(false);
            me.dessiner();
            me.ecrire(texte || r.msg, true);
        });
    },

    recevoir: function (r) {
        var me = this;
        me.bl = r.bl || null;
        me.produits = r.produits || [];
        me.motifs = r.motifs || [];
        me.parLigneBl = {};
        Ext.each(me.produits, function (p) {
            me.parLigneBl[p.ligneBlId] = p;
        });
        me.retour = r.retour || null;
        me.sale = false;
        if (me.retour) {
            me.commentaire = me.retour.commentaire;
            me.reponse = me.retour.reponse;
            me.lignes = Ext.Array.map(me.retour.lignes, function (l) {
                return Ext.apply({cle: ++me.suite, lotLu: l.lotId ? {id: l.lotId, numero: l.numLot} : null}, l);
            });
        }
    },

    chargerPml: function () {
        var me = this;
        if (!me.retour || me.retour.sansSortieStock) {
            return;
        }
        var numero = me.lecture;
        me.appeler('GET', '../api/v1/pharma/retour/' + encodeURIComponent(me.retour.id), null, function (r) {
            if (numero !== me.lecture) {
                return;
            }
            me.pml = r;
            me.pml.parLigne = {};
            Ext.each(r.lignes || [], function (l) {
                me.pml.parLigne[l.id] = l;
            });
            /* la reponse peut arriver pendant une saisie ou un enregistrement : aucun champ n'est redessine */
            Ext.each(me.lignes, function (l) {
                var z = me.champ('[data-pml-ligne="' + l.cle + '"]');
                if (z) {
                    z.innerHTML = me.lignePml(l);
                }
                me.dessinerFaute(l);
            });
            if (!me.enCours) {
                me.dessinerPied();
            }
        }, Ext.emptyFn);
    },

    /* ------------------------------------------------------------------------------------------------ regles */

    modifiable: function () {
        return !this.retour || this.retour.modifiable;
    },

    /* saisie creee par cette fenetre, que rien n'a encore engagee */
    saisieARetirer: function () {
        return this.creeIci && this.retour && this.retour.retirable && !this.pmlLance;
    },

    /* ce que les autres lignes du retour laissent a celle-ci */
    libre: function (l) {
        var p = this.parLigneBl[l.ligneBlId], r = {recue: p.recue - p.deja, rayon: p.rayon, reserve: p.reserve};
        Ext.each(this.lignes, function (x) {
            var autre = x !== l && this.parLigneBl[x.ligneBlId];
            if (autre && autre.produitId === p.produitId) {
                r.rayon -= x.quantite - x.reserve;
                r.reserve -= x.reserve;
                if (x.ligneBlId === l.ligneBlId) {
                    r.recue -= x.quantite;
                }
            }
        }, this);
        r.maximum = this.self.maximum(r.recue, 0, r.rayon, r.reserve);
        return r;
    },

    faute: function (l) {
        var p = this.parLigneBl[l.ligneBlId], v, double_;
        /* le grossiste a repondu et rien n'a change depuis : ce qui sort est ce qu'il accepte, controle par le serveur */
        if (!p || !this.modifiable() || (!this.sale && this.repondu())) {
            return '';
        }
        v = this.libre(l);
        if (!l.quantite || l.quantite < 0) {
            return v.maximum ? 'Indiquez la quantité à retourner.' : 'Plus rien à retourner pour ce produit : retirez la ligne.';
        }
        if (l.quantite > v.recue) {
            return 'Reçu ' + p.recue + (p.deja ? ', déjà retourné ' + p.deja : '') + ' : il reste ' + Math.max(0, v.recue) + ' à retourner.';
        }
        if (l.quantite > v.maximum) {
            return 'Maximum ' + v.maximum + ' : ' + Math.max(0, v.rayon) + ' au rayon' + (p.reserve ? ', ' + Math.max(0, v.reserve) + ' en réserve' : '') + '.';
        }
        if (l.reserve < 0 || l.reserve > l.quantite) {
            return 'Rayon + réserve doivent faire ' + l.quantite + ' en tout.';
        }
        if (l.reserve > Math.max(0, v.reserve)) {
            return 'Réserve : ' + Math.max(0, v.reserve) + ' disponible(s).';
        }
        if (l.quantite - l.reserve > Math.max(0, v.rayon)) {
            return 'Rayon : ' + Math.max(0, v.rayon) + ' disponible(s).';
        }
        if (!l.motif) {
            return 'Choisissez un motif.';
        }
        double_ = Ext.Array.some(this.lignes, function (x) {
            return x !== l && x.ligneBlId === l.ligneBlId && x.motif === l.motif && (x.lotId || '') === (l.lotId || '');
        });
        return double_ ? 'Même motif et même lot qu\'une autre ligne : changez l\'un des deux ou retirez la ligne.' : '';
    },

    /* le champ a corriger est celui qui est entoure */
    classeFaute: function (f) {
        return !f ? '' : /motif/.test(f) ? 'rf-faute-motif' : /^(Rayon|Réserve)/.test(f) ? 'rf-faute-stock' : 'rf-fautive';
    },

    /* boites qui sortiront : la quantite acceptee par le grossiste si elle est moindre (meme regle que le serveur) */
    sortie: function (l) {
        var x = (this.pml.parLigne || {})[l.detailId], q = l.quantite || 0;
        return x && x.acceptee !== null && x.acceptee !== undefined ? Math.min(q, Math.max(0, x.acceptee)) : q;
    },

    repondu: function () {
        return Ext.Array.some(this.pml.lignes || [], function (x) {
            return x.acceptee !== null && x.acceptee !== undefined;
        });
    },

    totaux: function () {
        var t = {lignes: this.lignes.length, boites: 0, sorties: 0, reserve: 0, valeur: 0, faute: false};
        Ext.each(this.lignes, function (l) {
            t.boites += l.quantite || 0;
            t.reserve += Math.max(0, l.reserve || 0);
            t.sorties += this.sortie(l);
            t.valeur += (l.quantite || 0) * l.paf;
            t.faute = t.faute || !!this.faute(l);
        }, this);
        return t;
    },

    /* ------------------------------------------------------------------------------------------------ gestes */

    ajouter: function (ligneBlId, autre) {
        var me = this, p = me.parLigneBl[ligneBlId], dejaLa = Ext.Array.findBy(me.lignes, function (l) {
            return l.ligneBlId === ligneBlId;
        }), l, v, c, lots, texte = me.recherche.toLowerCase();
        if (!p || !me.modifiable() || me.enCours) {
            return;
        }
        if ((!dejaLa || autre) && me.figees()) {
            return;
        }
        if (!dejaLa || autre) {
            l = {cle: ++me.suite, detailId: '', ligneBlId: ligneBlId, cip: p.cip, nom: p.nom, paf: p.paf, quantite: 0, reserve: 0,
                motif: autre ? '' : me.motif, lotId: '', numLot: ''};
            v = me.libre(l);
            if (!v.maximum) {
                me.ecrire(p.nom + ' : plus rien à retourner (stock ou quantité reçue épuisés).', true);
                return;
            }
            l.quantite = 1;
            l.reserve = me.self.reserveProposee(1, v.rayon, v.reserve);
            /* produit trouve par son numero de lot : ce lot est propose */
            lots = texte.length < 3 ? [] : Ext.Array.filter(p.lots, function (x) {
                return x.numero.toLowerCase().indexOf(texte) >= 0;
            });
            if (!autre && lots.length === 1) {
                l.lotId = lots[0].id;
            }
            me.lignes.push(l);
            me.sale = true;
            me.ecrire('');
            me.dessinerProduits();
            me.dessinerLignes();
            me.dessinerPied();
        }
        c = me.champ('[data-q="' + (l || dejaLa).cle + '"]');
        if (c) {
            c.focus();
            c.select();
            c.scrollIntoView({block: 'nearest'});
        }
    },

    /* demande partie au grossiste : il a repondu ou va repondre ligne par ligne */
    figees: function () {
        if (this.retour && this.retour.lignesFigees) {
            this.ecrire('Retour parti au grossiste par PharmaML : aucun produit ne s\'ajoute ni ne se retire. Faites un autre retour.', true);
            return true;
        }
        return false;
    },

    retirer: function (cle) {
        if (this.figees()) {
            return;
        }
        this.lignes = Ext.Array.filter(this.lignes, function (l) {
            return String(l.cle) !== cle;
        });
        this.sale = true;
        this.dessinerProduits();
        this.dessinerLignes();
        this.dessinerPied();
        this.champ('[data-recherche]').focus();
    },

    ligne: function (cle) {
        return Ext.Array.findBy(this.lignes, function (l) {
            return String(l.cle) === String(cle);
        });
    },

    entier: function (texte) {
        return /^\d{1,6}$/.test(texte.trim()) ? parseInt(texte, 10) : 0;
    },

    surSaisie: function (e) {
        var me = this, c = e.target, l, v;
        if (c.hasAttribute('data-bl')) {
            me.chercherBl(c.value.trim());
        } else if (c.hasAttribute('data-recherche')) {
            me.recherche = c.value.trim();
            me.dessinerProduits();
        } else if (c.hasAttribute('data-commentaire')) {
            me.commentaire = c.value;
            me.sale = true;
            me.dessinerPied();
        } else if (c.hasAttribute('data-reponse')) {
            me.reponse = c.value;
            me.sale = true;
            me.dessinerPied();
        } else if (c.hasAttribute('data-q')) {
            l = me.ligne(c.getAttribute('data-q'));
            l.quantite = me.entier(c.value);
            v = me.libre(l);
            l.tape = null;
            l.reserve = me.self.reserveProposee(l.quantite, v.rayon, v.reserve);
            c = me.champ('[data-r="' + l.cle + '"]');
            if (c) {
                c.value = l.reserve;
            }
            me.ligneChangee();
        } else if (c.hasAttribute('data-r')) {
            l = me.ligne(c.getAttribute('data-r'));
            /* un texte illisible est une faute, pas un zero ; il reste affiche tel quel */
            l.tape = {reserve: c.value};
            l.reserve = !c.value.trim() || /^\d{1,6}$/.test(c.value.trim()) ? me.entier(c.value) : -1;
            me.ligneChangee();
        } else if (c.hasAttribute('data-rayon')) {
            /* le rayon se saisit aussi : la reserve prend le reste */
            l = me.ligne(c.getAttribute('data-rayon'));
            l.tape = {rayon: c.value};
            l.reserve = !c.value.trim() || /^\d{1,6}$/.test(c.value.trim()) ? l.quantite - me.entier(c.value) : -1;
            me.champ('[data-r="' + l.cle + '"]').value = Math.max(0, l.reserve);
            me.ligneChangee();
        }
    },

    /* quantites changees : montants, fautes et pied, sans redessiner les champs (la saisie garde le curseur) */
    ligneChangee: function () {
        var me = this;
        me.sale = true;
        Ext.each(me.lignes, function (l) {
            var bloc = me.champ('[data-ligne="' + l.cle + '"]'), r;
            if (bloc && me.parLigneBl[l.ligneBlId]) {
                bloc.querySelector('[data-valeur]').textContent = me.argent(l.quantite * l.paf);
                r = bloc.querySelector('[data-rayon]');
                if (r && r !== document.activeElement && !(l.tape && l.tape.rayon !== undefined)) {
                    r.value = Math.max(0, l.quantite - Math.max(0, l.reserve));
                }
                bloc.querySelector('[data-max]').textContent = me.libre(l).maximum;
                me.dessinerFaute(l);
            }
        });
        me.dessinerProduits();
        me.dessinerPied();
    },

    dessinerFaute: function (l) {
        var bloc = this.champ('[data-ligne="' + l.cle + '"]'), z = bloc && bloc.querySelector('[data-faute]'), f;
        if (z) {
            f = this.faute(l);
            z.textContent = f;
            bloc.className = 'rf-ligne ' + this.classeFaute(f);
        }
    },

    surChoix: function (e) {
        var me = this, c = e.target, l;
        if (c.hasAttribute('data-m')) {
            l = me.ligne(c.getAttribute('data-m'));
            l.motif = me.motif = c.value;
            me.sale = true;
            me.dessinerLignes();
            me.dessinerPied();
            me.champ('[data-m="' + l.cle + '"]').focus();
        } else if (c.hasAttribute('data-lot')) {
            l = me.ligne(c.getAttribute('data-lot'));
            l.lotId = c.value;
            me.ligneChangee();
        }
    },

    surTouche: function (e) {
        var me = this, c = e.target, visibles, exacts, t, bons;
        if (c.hasAttribute('data-bl') && (e.key === 'ArrowDown' || e.key === 'Enter')) {
            e.preventDefault();
            bons = me.champ('[data-bons] button');
            if (!me.bonsPrets) {
                me.entreeBl = e.key === 'Enter'; // le BL du texte tape, quand la liste sera la
            } else if (bons) {
                bons[e.key === 'Enter' ? 'click' : 'focus']();
            }
        } else if (c.parentNode && c.parentNode.hasAttribute && c.parentNode.hasAttribute('data-bons')
                && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            t = e.key === 'ArrowDown' ? c.nextElementSibling : c.previousElementSibling || me.champ('[data-bl]');
            if (t) {
                t.focus();
            }
        } else if (e.key === 'Enter' && c.hasAttribute('data-recherche')) {
            e.preventDefault();
            t = me.recherche.toLowerCase();
            visibles = me.visibles();
            exacts = Ext.Array.filter(visibles, function (p) {
                return p.cip.toLowerCase() === t || (p.ean && p.ean.toLowerCase() === t) || Ext.Array.some(p.lots, function (x) {
                    return x.numero.toLowerCase() === t;
                });
            });
            visibles = exacts.length ? exacts : visibles;
            if (t && visibles.length === 1) {
                me.ajouter(visibles[0].ligneBlId);
            } else if (t) {
                me.ecrire(visibles.length ? visibles.length + ' produits correspondent : choisissez dans la liste.'
                        : 'Ce produit n\'est pas sur ce BL.', true);
            }
        } else if (e.key === 'ArrowDown' && c.hasAttribute('data-recherche') || (e.key === 'ArrowDown' || e.key === 'ArrowUp') && c.classList.contains('rf-produit')) {
            e.preventDefault();
            bons = Ext.Array.toArray(me.getEl().dom.querySelectorAll('.rf-produit:not(:disabled)'));
            t = bons.indexOf(c) + (e.key === 'ArrowDown' ? 1 : -1);
            t = t < 0 ? me.champ('[data-recherche]') : bons[t];
            if (t) {
                t.focus();
            }
        } else if (e.key === 'Enter' && (c.hasAttribute('data-q') || c.hasAttribute('data-r') || c.hasAttribute('data-rayon') || c.hasAttribute('data-m'))) {
            /* quantite, motif s'il manque, puis produit suivant */
            e.preventDefault();
            t = me.ligne(c.getAttribute('data-q') || c.getAttribute('data-r') || c.getAttribute('data-rayon') || c.getAttribute('data-m'));
            if (!t.motif) {
                me.champ('[data-m="' + t.cle + '"]').focus();
            } else {
                me.produitSuivant();
            }
        }
    },

    produitSuivant: function () {
        var c = this.champ('[data-recherche]');
        this.recherche = c.value = '';
        this.dessinerProduits();
        c.focus();
    },

    surClic: function (e, cible) {
        var me = this, action = cible.getAttribute('data-action'), val = cible.getAttribute('data-valeur-action');
        if (me.enCours && action !== 'fermer') {
            return;
        }
        if (action === 'choisirBl') {
            me.choisirBl(val);
        } else if (action === 'changerBl') {
            if (me.lignes.length) {
                me.demander(cible, action);
            } else {
                me.changerBl();
            }
        } else if (action === 'ajouter' || action === 'autre') {
            me.ajouter(val, action === 'autre');
        } else if (action === 'retirer') {
            me.retirer(val);
        } else if (action === 'fermer') {
            me.fermer();
        } else if (action === 'continuer') {
            me.question = false;
            me.dessinerPied();
        } else if (action === 'quitter') {
            me.quitter();
        } else {
            me.demander(cible, action);
        }
    },

    /* ------------------------------------------------------------------------------------------------ choix du BL */

    changerBl: function () {
        var me = this;
        me.bl = null;
        me.produits = [];
        me.lignes = [];
        me.recherche = '';
        me.commentaire = '';
        me.motif = '';
        me.sale = false;
        me.dessiner();
        me.champ('[data-bl]').focus();
    },

    chercherBl: function (texte) {
        var me = this, numero = me.rechercheBl = (me.rechercheBl || 0) + 1; // des la frappe : la reponse precedente ne compte plus
        clearTimeout(me.attenteBl);
        me.bonsPrets = false;
        me.entreeBl = false;
        me.attenteBl = setTimeout(function () {
            me.appeler('GET', 'saisie/bons', {query: texte}, function (r) {
                var zone = me.champ('[data-bons]'), enc = Ext.String.htmlEncode;
                if (numero !== me.rechercheBl || !zone) {
                    return;
                }
                zone.innerHTML = r.data.length ? Ext.Array.map(r.data, function (b) {
                    return '<button type="button" data-action="choisirBl" data-valeur-action="' + enc(b.id) + '"><b>' + enc(b.ref) + '</b><span>'
                            + enc(b.grossiste) + '</span><span class="rf-date">' + enc(b.date) + '</span></button>';
                }).join('') : '<div class="rf-aucun">Aucun BL entré en stock ne correspond.</div>';
                zone.style.display = 'block';
                me.bonsPrets = true;
                if (me.entreeBl && r.data.length) {
                    me.choisirBl(r.data[0].id);
                }
            });
        }, texte ? 250 : 0);
    },

    choisirBl: function (id) {
        var zone = this.champ('[data-bons]');
        if (zone) {
            zone.style.display = 'none';
        }
        this.ecrire('Lecture des produits du BL…');
        this.lire({blId: id});
    },

    /* ------------------------------------------------------------------------------------------------ actions */

    /* Premier clic : le bouton demande ; second clic dans les 6 s : l'action. Un double-clic ne confirme pas. */
    demander: function (b, action) {
        var me = this, t = me.totaux(), motif;
        if (action === 'refuser') {
            motif = me.champ('[data-refus]');
            if (!motif.value.trim()) {
                me.ecrire('Écrivez le motif du refus.', true);
                motif.focus();
                return;
            }
        }
        if (me.arme !== b) {
            me.desarmer();
            me.arme = b;
            me.armeLe = Date.now();
            b.setAttribute('data-texte', b.textContent);
            b.textContent = {changerBl: 'Confirmer : ' + t.lignes + ' ligne' + (t.lignes > 1 ? 's perdues' : ' perdue'), valider: me.retour && me.retour.sansSortieStock ? 'Confirmer la validation'
                        : 'Confirmer : sortir ' + t.sorties + ' boîte' + (t.sorties > 1 ? 's' : ''),
                attente: 'Confirmer la mise en attente', remettre: 'Confirmer la remise en attente', refuser: 'Confirmer le refus',
                abandonner: 'Confirmer l\'abandon', pharmaml: 'Confirmer l\'envoi', enregistrer: 'Confirmer'}[action];
            b.classList.add('rf-arme');
            me.minuteur = setTimeout(function () {
                if (!me.isDestroyed) {
                    me.desarmer();
                }
            }, 6000);
            return;
        }
        if (Date.now() - me.armeLe < 400) {
            return;
        }
        me.desarmer();
        if (action === 'changerBl') {
            me.changerBl();
            return;
        }
        me.agir(action, motif ? motif.value.trim() : null);
    },

    desarmer: function () {
        clearTimeout(this.minuteur);
        if (this.arme) {
            this.arme.textContent = this.arme.getAttribute('data-texte');
            this.arme.classList.remove('rf-arme');
        }
        this.arme = null;
    },

    agir: function (action, motif) {
        var me = this;
        me.occuper(true);
        me.ecrire('Enregistrement…');
        /* un refus ou un abandon porte sur le retour tel qu'il est en base : la saisie en cours n'y entre pas */
        if (action === 'refuser' || action === 'abandonner') {
            me.lancer(action, motif);
            return;
        }
        me.enregistrer(function () {
            me.lancer(action, motif);
        });
    },

    enregistrer: function (suite) {
        var me = this;
        if (me.retour && (!me.sale || !me.modifiable())) {
            suite();
            return;
        }
        me.appeler('POST', 'saisie', {id: me.retour ? me.retour.id : '', version: me.retour ? me.retour.version : undefined,
            blId: me.bl.id, commentaire: me.commentaire, reponse: me.reponse,
            lignes: Ext.Array.map(me.lignes, function (l) {
                return {detailId: l.detailId, ligneBlId: l.ligneBlId, quantite: l.quantite, reserve: l.reserve, motif: l.motif, lotId: l.lotId};
            })}, function (r) {
            me.creeIci = me.creeIci || !me.retour;
            me.recevoir(r);
            suite();
        });
    },

    lancer: function (action, motif) {
        var me = this, id = encodeURIComponent(me.retour.id), etat = {ref: me.retour.id, refTwo: me.reponse, description: me.commentaire};
        var fini = function (texte) {
            return function (r) {
                me.terminer(texte || r.msg);
            };
        }, echec = function (r) {
            /* le retour est enregistre mais l'action a echoue : la fenetre reste ouverte sur lui */
            me.occuper(false);
            me.dessiner();
            me.ecrire(r.msg, true);
        };
        me.ecrire('Traitement en cours…');
        if (action === 'valider') {
            etat.version = me.retour.version;
            me.appeler('POST', '../api/v1/produit/validerretourfour', etat, fini('Retour ' + me.retour.ref + ' validé'
                    + (me.retour.sansSortieStock ? '.' : ' : ' + me.totaux().sorties + ' boîte(s) sorties du stock.')), echec);
        } else if (action === 'attente') {
            me.appeler('POST', 'mettre-en-attente', etat, fini(), echec);
        } else if (action === 'remettre') {
            me.appeler('POST', 'remettre-en-attente/' + id, {}, fini(), echec);
        } else if (action === 'refuser') {
            me.appeler('POST', 'refuser/' + id, {motif: motif}, fini(), echec);
        } else if (action === 'abandonner') {
            me.appeler('POST', 'abandonner/' + id, {}, fini(), echec);
        } else if (action === 'enregistrer') {
            me.terminer('Retour ' + me.retour.ref + ' enregistré.');
        } else if (action === 'pharmaml') {
            me.pmlLance = true;
            me.appeler('POST', '../api/v1/pharma/retour/' + id, {}, function (r) {
                me.lire({id: me.retour.id}, r.msg || 'Retour envoyé au grossiste.');
                me.prevenir();
            }, function (r) {
                /* relu en base : le retour est-il parti ou non ? */
                me.lire({id: me.retour.id}, r.msg, true);
                me.prevenir();
            });
        }
    },

    prevenir: function () {
        if (this.apres) {
            this.apres();
        }
    },

    terminer: function (texte) {
        PrestigeToast.afficher(texte, {niveau: 'ok', titre: 'Retour fournisseur'});
        this.prevenir();
        this.destroy();
    },

    /* ExtJS fermerait la fenetre sans rien demander : Echap passe par fermer() */
    onEsc: Ext.emptyFn,

    /* Fermeture : une saisie non enregistree se demande au pied de la fenetre, sans autre fenetre. */
    fermer: function () {
        var me = this, c;
        if (me.enCours) {
            return;
        }
        if (!me.question && ((me.sale && (me.lignes.length || me.retour)) || me.saisieARetirer())) {
            me.desarmer();
            me.question = true;
            me.dessinerPied();
            c = me.champ('[data-action="continuer"]');
            c.focus();
            return;
        }
        if (me.question) {
            me.question = false;
            me.dessinerPied();
            return;
        }
        me.destroy();
    },

    quitter: function () {
        var me = this;
        if (me.saisieARetirer()) {
            Ext.Ajax.request({method: 'POST', url: me.self.API + 'retirer-saisie/' + encodeURIComponent(me.retour.id), jsonData: {},
                callback: me.apres || Ext.emptyFn});
        }
        me.destroy();
    },

    occuper: function (oui) {
        this.enCours = oui;
        Ext.each(this.getEl().dom.querySelectorAll('button, select, input'), function (b) {
            if (oui) {
                b.setAttribute('data-libre', b.disabled ? '0' : '1');
                b.disabled = true;
            } else if (b.hasAttribute('data-libre')) {
                b.disabled = b.getAttribute('data-libre') === '0';
            }
        });
    },

    /* ------------------------------------------------------------------------------------------------ dessin */

    champ: function (selecteur) {
        return this.getEl().dom.querySelector(selecteur);
    },

    argent: function (n) {
        return Ext.util.Format.number(n, '0,000').replace(/[,.]/g, ' ') + ' F';
    },

    ecrire: function (texte, erreur) {
        var z = this.isDestroyed ? null : this.champ('[data-message]');
        if (z) {
            z.innerHTML = '<span' + (erreur ? ' class="vc-erreur" role="alert"' : '') + '>' + Ext.String.htmlEncode(texte || '') + '</span>';
        }
    },

    options: function (choisi, vide) {
        var enc = Ext.String.htmlEncode;
        return '<option value="">' + vide + '</option>' + Ext.Array.map(this.motifs, function (m) {
            return '<option value="' + enc(m.id) + '"' + (m.id === choisi ? ' selected' : '') + '>' + enc(m.libelle) + '</option>';
        }).join('');
    },

    dessiner: function () {
        var me = this, enc = Ext.String.htmlEncode, r = me.retour, fige = me.modifiable() ? '' : ' disabled', haut;
        haut = me.bl ? '<div class="rf-champ rf-champ-bl"><span>Bon de livraison</span><div class="rf-bl-ligne"><div class="rf-bl" title="'
                + enc(me.bl.ref + ' ' + me.bl.grossiste) + '"><b>' + enc(me.bl.ref) + '</b> '
                + enc(me.bl.grossiste) + (me.bl.date ? ' <span class="rf-date">' + enc(me.bl.date) + '</span>' : '') + '</div>'
                + (r || me.blId ? '' : '<button type="button" class="vc-bouton vc-bouton-second" data-action="changerBl">Changer de BL</button>') + '</div></div>'
                : '<label class="rf-champ rf-champ-bl"><span>Bon de livraison</span><input type="text" data-bl autocomplete="off" placeholder="N° de BL ou grossiste">'
                + '</label>';
        me.update('<div class="vc"><div class="vc-tete"><div class="vc-nom">' + (r ? 'Retour fournisseur ' + enc(r.ref)
                + ' <span class="rf-etat">' + enc(r.etat) + '</span>' : 'Nouveau retour fournisseur') + '</div>'
                + '<button type="button" class="vc-croix" data-action="fermer" aria-label="Fermer">&times;</button></div>'
                + '<div class="rf-corps"><div class="rf-haut">' + haut
                + (me.bl || r ? '<label class="rf-champ rf-large"><span>Commentaire</span><input type="text" data-commentaire maxlength="255" value="' + enc(me.commentaire) + '"></label>' : '')
                + (r ? '<label class="rf-champ rf-large"><span>Réponse du fournisseur</span><input type="text" data-reponse value="' + enc(me.reponse) + '"></label>' : '')
                + '</div>' + me.avis()
                + (me.bl || r ? '<div class="rf-volets"><section><h3>Produits du BL</h3><input type="text" data-recherche autocomplete="off" aria-label="Chercher un produit du BL"'
                        + ' placeholder="Chercher : nom, CIP, code-barres ou lot" value="' + enc(me.recherche) + '"' + fige + '><div class="rf-liste" data-produits></div></section>'
                        + '<section><h3>À retourner</h3><div class="rf-liste" data-lignes></div></section></div>'
                        : '<div class="rf-choix-bl"><div class="rf-bons" data-bons></div></div>')
                + '</div><div class="vc-pied" data-pied></div></div>');
        me.arme = null;
        if (me.bl || r) {
            me.dessinerProduits();
            me.dessinerLignes();
        } else {
            me.chercherBl('');
        }
        me.dessinerPied();
    },

    avis: function () {
        var r = this.retour, enc = Ext.String.htmlEncode;
        if (r && r.statut === 'is_Refused') {
            return '<div class="rf-avis"><b>Refusé' + (r.refusLe ? ' le ' + enc(r.refusLe) : '') + (r.refusPar ? ' par ' + enc(r.refusPar) : '')
                    + ' :</b> ' + enc(r.motifRefus) + '</div>';
        }
        if (r && r.sansSortieStock) {
            return '<div class="rf-avis">Retour des manquants : ces boîtes n\'ont jamais été reçues, rien ne sort du stock.</div>';
        }
        return '';
    },

    visibles: function () {
        var t = this.recherche.toLowerCase();
        return Ext.Array.filter(this.produits, function (p) {
            return !t || (p.nom + '\n' + p.cip + '\n' + p.ean).toLowerCase().indexOf(t) >= 0 || Ext.Array.some(p.lots, function (l) {
                return l.numero.toLowerCase().indexOf(t) >= 0;
            });
        });
    },

    dessinerProduits: function () {
        var me = this, enc = Ext.String.htmlEncode, zone = me.champ('[data-produits]'), pris = {}, liste = me.visibles(), haut;
        if (!zone) {
            return;
        }
        Ext.each(me.lignes, function (l) {
            pris[l.ligneBlId] = (pris[l.ligneBlId] || 0) + (l.quantite || 0);
        });
        haut = zone.scrollTop;
        zone.innerHTML = liste.length ? Ext.Array.map(liste, function (p) {
            var la = pris.hasOwnProperty(p.ligneBlId), etat = la ? pris[p.ligneBlId] + ' dans le retour' : p.maximum ? 'Ajouter'
                    : p.recue - p.deja <= 0 ? 'Déjà retourné' : 'Plus de stock';
            return '<button type="button" class="rf-produit' + (la ? ' rf-pris' : '') + '" data-action="ajouter" data-valeur-action="' + enc(p.ligneBlId) + '"'
                    + (!la && (!p.maximum || !me.modifiable()) ? ' disabled' : '') + '><b title="' + enc(p.nom) + '">' + enc(p.nom) + '</b><span class="rf-marque">' + etat + '</span>'
                    + '<span class="rf-gris">' + enc(p.cip) + (p.lots.length ? ' · lot ' + enc(Ext.Array.map(p.lots, function (x) {
                        return x.numero;
                    }).join(', ')) : '') + '</span><span class="rf-gris">Reçu ' + p.recue + (p.deja ? ', retourné ' + p.deja : '') + ' · rayon ' + p.rayon + ', réserve ' + p.reserve + '</span></button>';
        }).join('') : '<div class="rf-aucun">' + (me.produits.length ? 'Aucun produit de ce BL ne correspond.' : 'Aucun produit sur ce BL.') + '</div>';
        zone.scrollTop = haut;
    },

    /* lots du BL ; un lot deja enregistre sur la ligne reste propose, meme retire du stock depuis */
    lotsDe: function (l, p) {
        var lu = l.lotLu, connu = !lu || Ext.Array.some(p.lots, function (x) {
            return x.id === lu.id;
        });
        return connu ? p.lots : p.lots.concat([{id: lu.id, numero: (lu.numero || 'Lot enregistré') + ' (plus en stock)'}]);
    },

    /* part affichee : le texte tape s'il y en a un, sinon la part calculee */
    part: function (l, champ) {
        var t = l.tape && l.tape[champ];
        return Ext.String.htmlEncode(t !== null && t !== undefined ? t : String(Math.max(0, champ === 'reserve' ? l.reserve : l.quantite - Math.max(0, l.reserve))));
    },

    dessinerLignes: function () {
        var me = this, enc = Ext.String.htmlEncode, zone = me.champ('[data-lignes]'), haut;
        if (!zone) {
            return;
        }
        haut = zone.scrollTop;
        zone.innerHTML = me.lignes.length ? Ext.Array.map(me.lignes, function (l) {
            var p = me.parLigneBl[l.ligneBlId], libre = p && me.modifiable(), v = libre ? me.libre(l) : null, lots = libre ? me.lotsDe(l, p) : [], f = me.faute(l), pml = '<div data-pml-ligne="' + l.cle + '">' + me.lignePml(l) + '</div>';
            var tete = '<div class="rf-tete"><b title="' + enc(l.nom) + '">' + enc(l.nom) + '</b><span data-valeur>' + me.argent((l.quantite || 0) * l.paf) + '</span>';
            if (!libre) {
                return '<div class="rf-ligne" data-ligne="' + l.cle + '">' + tete + '</div><div class="rf-gris">' + enc(l.cip) + ' · ' + l.quantite + ' boîte(s)'
                        + (l.reserve ? ', dont ' + l.reserve + ' de la réserve' : '') + ' · ' + enc((Ext.Array.findBy(me.motifs, function (m) {
                            return m.id === l.motif;
                        }) || {}).libelle || '') + (l.numLot ? ' · lot ' + enc(l.numLot) : '') + '</div>' + pml + '</div>';
            }
            return '<div class="rf-ligne ' + me.classeFaute(f) + '" data-ligne="' + l.cle + '">' + tete
                    + '<button type="button" class="rf-petit" data-action="autre" data-valeur-action="' + enc(l.ligneBlId) + '" title="Ajouter ce produit avec un autre lot ou un autre motif">Autre lot ou motif</button>'
                    + '<button type="button" class="rf-petit rf-retirer" data-action="retirer" data-valeur-action="' + l.cle + '">Retirer</button></div>'
                    + '<div class="rf-champs"><label class="rf-champ rf-qte"><span>Quantité (max. <i data-max>' + v.maximum + '</i>)</span><input type="text" inputmode="numeric" class="rf-nombre" data-q="' + l.cle + '" value="' + (l.quantite || '') + '"></label>'
                    /* un champ n'existe que s'il y a un choix a faire ; sinon l'information est ecrite */
                    + (p.reserve || l.reserve ? '<label class="rf-champ"><span>Du rayon</span><input type="text" inputmode="numeric" class="rf-nombre" data-rayon="' + l.cle + '" value="' + me.part(l, 'rayon') + '"></label>'
                            + '<label class="rf-champ"><span>De la réserve</span><input type="text" inputmode="numeric" class="rf-nombre" data-r="' + l.cle + '" value="' + me.part(l, 'reserve') + '"></label>'
                            : '<div class="rf-champ rf-info"><span>Sortie</span><div>Du rayon</div></div>')
                    + '<label class="rf-champ rf-large"><span>Motif</span><select data-m="' + l.cle + '">' + me.options(l.motif, 'Choisir') + '</select></label>'
                    + (lots.length ? '<label class="rf-champ rf-large"><span>Lot</span><select data-lot="' + l.cle + '"><option value="">Non précisé</option>'
                            + Ext.Array.map(lots, function (x) {
                                return '<option value="' + enc(x.id) + '"' + (x.id === l.lotId ? ' selected' : '') + '>' + enc(x.numero) + (x.peremption ? ' (' + enc(x.peremption) + ')' : '') + '</option>';
                            }).join('') + '</select></label>'
                            : '<div class="rf-champ rf-large rf-info"><span>Lot</span><div>Aucun lot saisi sur ce BL</div></div>')
                    + '</div><div class="rf-faute" data-faute>' + enc(f) + '</div>' + pml + '</div>';
        }).join('') : '<div class="rf-aucun">Cherchez un produit du BL ou cliquez dessus : il s\'ajoute ici.</div>';
        zone.scrollTop = haut;
    },

    lignePml: function (l) {
        var x = (this.pml.parLigne || {})[l.detailId], t, m;
        if (!x || !(this.pml.statut || x.type)) {
            /* pas encore envoye : ou partira la ligne, selon son motif */
            m = this.bl && this.bl.pharmaMl && Ext.Array.findBy(this.motifs, function (y) {
                return y.id === l.motif;
            });
            return '<div class="rf-gris" data-pml>' + (m ? 'PharmaML : ' + Ext.String.htmlEncode(this.self.TYPES_PML[m.pmlType] || m.pmlType)
                    + (m.pmlCode && m.pmlType !== 'AUCUN' ? ' ' + Ext.String.htmlEncode(m.pmlCode) : '') : '') + '</div>';
        }
        t = x.acceptee !== null && x.acceptee !== undefined ? 'Accepté ' + x.acceptee + ' / ' + x.demandee + (x.dateReprise ? ', reprise le ' + x.dateReprise : '')
                : (this.self.TYPES_PML[x.type || x.typePrevu] || x.type || '') + (x.type ? ', envoyé' : '');
        return '<div class="rf-gris">PharmaML : ' + Ext.String.htmlEncode(t + (x.commentaire ? ' (' + x.commentaire + ')' : '')) + '</div>';
    },

    dessinerPied: function () {
        var me = this, zone = me.champ('[data-pied]'), message = me.champ('[data-message]'), t = me.totaux(), r = me.retour,
                statut = r ? r.statut : 'is_Process', enc = Ext.String.htmlEncode, b = '', bloque, garde, refus, actif;
        if (!zone) {
            return;
        }
        me.desarmer();
        garde = message ? message.innerHTML : '';
        refus = me.champ('[data-refus]');
        actif = !!refus && document.activeElement === refus;
        refus = refus ? refus.value : '';
        bloque = !t.lignes || t.faute || !me.bl && me.modifiable();
        var bouton = function (action, texte, second, inactif) {
            return '<button type="button" class="vc-bouton' + (second ? ' vc-bouton-second' : '') + '" data-action="' + action + '"' + (inactif ? ' disabled' : '') + '>' + texte + '</button>';
        };
        if (me.question) {
            zone.innerHTML = '<span class="rf-question">' + (r && !me.creeIci ? 'Les modifications ne sont pas enregistrées.' : 'Ce retour n\'est ni validé ni mis en attente.')
                    + '</span><span class="va-boutons">' + bouton('quitter', r && !me.creeIci ? 'Fermer sans enregistrer' : 'Abandonner ce retour', true)
                    + bouton('continuer', 'Continuer la saisie') + '</span>';
            return;
        }
        if (statut === 'is_Process' || statut === 'is_Waiting' || statut === 'is_Refused') {
            if (!(r && r.sansSortieStock) && (statut !== 'is_Refused' || r.peutCorriger)) {
                b += bouton('pharmaml', {REPONDU: 'Répondu par PharmaML', EN_ATTENTE: 'Envoyé, réponse attendue', ERREUR: 'Renvoyer par PharmaML'}[me.pml.statut] || 'Envoyer par PharmaML',
                        true, bloque || me.pml.statut === 'EN_ATTENTE' || me.pml.statut === 'REPONDU');
            }
            if (r && statut !== 'is_Process' && me.modifiable()) {
                b += bouton('enregistrer', 'Enregistrer', true, bloque || !me.sale);
            }
            if (statut === 'is_Refused') {
                b += r.peutCorriger ? bouton('abandonner', 'Abandonner', true) + bouton('remettre', 'Remettre en attente', false, bloque) : '';
            } else {
                if (statut === 'is_Waiting' && me.peutValider) {
                    b += '<input type="text" data-refus maxlength="500" aria-label="Motif du refus" placeholder="Motif du refus" value="' + enc(refus) + '">' + bouton('refuser', 'Refuser', true);
                }
                if (statut === 'is_Process') {
                    b += bouton('attente', me.peutValider ? 'Mettre en attente' : 'Mettre en attente de validation', me.peutValider, bloque);
                }
                b += me.peutValider ? bouton('valider', 'Valider le retour', false, bloque) : '';
            }
        }
        zone.innerHTML = '<div class="vc-message" data-message aria-live="polite">' + garde + '</div><span class="rf-total" data-total>' + (t.lignes ? '<b>' + t.lignes + ' ligne' + (t.lignes > 1 ? 's' : '')
                + ', ' + t.boites + ' boîte' + (t.boites > 1 ? 's' : '') + '</b>' + (t.reserve ? ' dont ' + t.reserve + ' de la réserve' : '') + ' · ' + me.argent(t.valeur) : '')
                + (me.pml.detail ? '<div class="rf-gris">' + enc(me.pml.detail) + '</div>' : '') + '</span><span class="va-boutons">' + b + '</span>';
        if (actif && me.champ('[data-refus]')) {
            me.champ('[data-refus]').focus();
        }
    }
});
