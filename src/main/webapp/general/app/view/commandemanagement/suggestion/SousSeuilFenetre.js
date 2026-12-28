/* global Ext */

/*
 * PRODUITS SOUS LEUR SEUIL, A DECIDER (09/12).
 *
 * La suggestion automatique n'est calculée qu'à un mouvement du produit (une vente surtout). Un produit retiré d'une
 * suggestion, ou dont la suggestion ou la commande a été supprimée, n'y revenait donc qu'à sa prochaine vente : jamais
 * s'il est en rupture. Cette fenêtre liste, calculés à l'ouverture, les produits sous leur seuil qui ne sont dans
 * aucune suggestion ni commande en cours, avec la raison connue, et laisse décider : remettre en suggestion, reporter,
 * ne plus suggérer. Rien n'est ajouté tout seul aux suggestions : la commande ne gonfle pas.
 *
 * API REST v1/sous-seuil, aucune JSP. Aucune fenêtre de confirmation : le bouton demande (« … ? ») puis agit au second
 * clic ; le résultat s'écrit au pied de la fenêtre.
 */
Ext.define('testextjs.view.commandemanagement.suggestion.SousSeuilFenetre', {
    extend: 'Ext.window.Window',
    xtype: 'sousseuilfenetre',
    cls: 'vc-fenetre eq-fenetre ss-fenetre',
    header: false,
    modal: true,
    resizable: false,
    draggable: false,
    closeAction: 'destroy',
    width: 1180,
    height: 560,
    bodyPadding: 0,
    layout: 'fit',
    /** appelé après une action qui a changé les suggestions ou la liste */
    apresAction: null,

    statics: {
        PAGE: 50,
        MAX: 200,
        REPORTS: [7, 15, 30, 90],
        MOTIFS: {
            SUPPRESSION_USER: 'Retiré d\'une suggestion',
            SUPPRESSION_EQUIVALENCE_DCI: 'Retiré : couvert par un équivalent DCI',
            DEJA_EN_SUGGESTION: 'Retiré : déjà dans une autre suggestion',
            SUGGESTION_SUPPRIMEE: 'Suggestion supprimée',
            COMMANDE_SUPPRIMEE: 'Commande supprimée',
            SANS_GROSSISTE: 'Aucun grossiste sur la fiche'
        },
        /* raisons sans retrait connu : libelle du filtre */
        SANS_MOTIF: {RUPTURE: 'En rupture, hors suggestion', AUCUNE: 'Dans aucune suggestion'},
        AIDE: 'Remis, ils vont dans une nouvelle suggestion par grossiste, à part de la suggestion automatique.'
    },

    initComponent: function () {
        var me = this;
        me.vendusSeuls = true;
        me.recherche = '';
        me.raisonChoisie = '';
        me.toutesPages = false;
        me.enMasse = false;
        me.enCours = false;
        me.debut = 0;
        me.coches = {};
        me.jours = 30;
        me.message = '';
        me.html = '<div class="vc"><div class="vc-chargement">Lecture des produits sous leur seuil…</div></div>';
        me.callParent(arguments);
        me.on('afterrender', function () {
            var el = me.getEl();
            el.on('click', me.surClic, me, {delegate: '[data-action]'});
            me.cle = new Ext.util.KeyMap({target: Ext.getDoc(), key: Ext.EventObject.ESC, fn: me.close, scope: me});
            me.charger();
        });
        me.on('destroy', function () {
            if (me.cle) {
                me.cle.destroy();
            }
            clearTimeout(me.minuteur);
        });
    },

    charger: function () {
        /* seule la derniere lecture lancee dessine : une reponse en retard ne remplace pas une recherche plus recente */
        var me = this, attente = 2, compteur, liste, numero = me.lecture = (me.lecture || 0) + 1;
        var fini = function () {
            attente--;
            if (!attente && !me.isDestroyed && numero === me.lecture) {
                me.compteur = compteur || {};
                me.donnees = liste || {success: false, msg: 'La liste n\'a pas pu être lue.'};
                me.dessiner();
            }
        };
        Ext.Ajax.request({method: 'GET', url: '../api/v1/sous-seuil/compteur', timeout: 120000,
            success: function (r) {
                compteur = Ext.decode(r.responseText, true);
                fini();
            }, failure: fini});
        Ext.Ajax.request({method: 'GET', url: '../api/v1/sous-seuil/liste', timeout: 120000,
            params: {query: me.recherche, vendus: me.vendusSeuls ? '1' : '0', raison: me.raisonChoisie, start: me.debut, limit: me.self.PAGE},
            success: function (r) {
                liste = Ext.decode(r.responseText, true);
                fini();
            }, failure: fini});
    },

    surTouche: function (e) {
        var cible = e.target;
        if (e.key === 'Enter') {
            e.preventDefault();
            if (this.enCours) {
                return;
            }
            this.recherche = cible.value.trim();
            this.listeChangee();
            this.aRendreAuChamp = true;
            this.charger();
        }
    },

    surRaison: function (e) {
        this.raisonChoisie = e.target.value;
        this.listeChangee();
        this.charger();
    },

    /* Autre filtre : page 1. Une selection faite par « toutes les pages » ne vaut que pour la liste affichee : elle est
     * videe, meme si des lignes ont ete decochees ensuite. Des produits coches un par un, eux, restent coches. */
    listeChangee: function () {
        this.debut = 0;
        this.message = '';
        if (this.enMasse) {
            this.coches = {};
            this.toutesPages = this.enMasse = false;
            this.message = 'La liste a changé : la sélection de toutes les pages est retirée.';
        }
    },

    /* La case de l'en-tete coche ou decoche tous les produits de la liste, pages suivantes comprises. */
    toutCocher: function (cible) {
        var me = this, coche = cible.checked, numero;
        me.desarmer();
        if (!coche) {
            me.coches = {};
            me.toutesPages = me.enMasse = false;
            me.refleter();
            return;
        }
        numero = me.lecture;
        me.occuper(true);
        me.ecrire('Sélection de toutes les pages…');
        Ext.Ajax.request({method: 'GET', url: '../api/v1/sous-seuil/produits', timeout: 120000,
            params: {query: me.recherche, vendus: me.vendusSeuls ? '1' : '0', raison: me.raisonChoisie},
            callback: function (options, succes, reponse) {
                var r = succes ? (Ext.decode(reponse.responseText, true) || {}) : {};
                if (me.isDestroyed) {
                    return;
                }
                me.occuper(false);
                if (!r.success || numero !== me.lecture) {
                    me.ecrire('La sélection de toutes les pages n\'a pas pu être faite.', true);
                    me.refleter();
                    return;
                }
                Ext.each(r.ids, function (id) {
                    me.coches[id] = true;
                });
                me.toutesPages = me.enMasse = true;
                me.ecrire('');
                me.refleter();
            }});
    },

    /* Pendant un traitement ou une selection, seuls « Fermer » et Echap repondent. */
    occuper: function (oui) {
        this.enCours = oui;
        Ext.each(this.getEl().dom.querySelectorAll('button:not([data-action="fermer"]), select, input'), function (b) {
            if (oui) {
                b.setAttribute('data-libre', b.disabled ? '0' : '1');
                b.disabled = true;
            } else {
                b.disabled = b.getAttribute('data-libre') === '0';
            }
        });
    },

    /* Cases de la page et case de l'en-tete, d'apres la selection. */
    refleter: function () {
        var me = this;
        Ext.each(me.getEl().dom.querySelectorAll('input[data-produit]'), function (c) {
            c.checked = !!me.coches[c.getAttribute('data-produit')];
        });
        me.majCompte();
    },

    majEntete: function () {
        var me = this, dom = me.getEl().dom, tete = dom.querySelector('input[data-action="tout"]'),
                cases = dom.querySelectorAll('input[data-produit]'), page = 0, total = (me.donnees || {}).total || 0;
        if (!tete) {
            return;
        }
        Ext.each(cases, function (c) {
            page += c.checked ? 1 : 0;
        });
        tete.checked = total > 0 && (me.toutesPages || (total === cases.length && page === total));
        tete.indeterminate = !tete.checked && me.ids().length > 0;
    },

    phraseCompte: function () {
        var n = this.ids().length;
        return n ? n + ' produit(s) coché(s)' + (this.toutesPages ? ', toutes les pages' : '') + '. ' + this.self.AIDE + this.aideJours()
                : 'Cochez les produits à traiter ; la case de l\'en-tête coche toutes les pages.';
    },

    /* 28/12 : duree reglable (parametre KEY_SOUS_SEUIL_JOURS) */
    aideJours: function () {
        var j = (this.compteur || {}).joursSansDoublon;
        return j === undefined ? '' : j > 0 ? ' Une vente ne les y ajoute pas en double pendant ' + j + ' jour' + (j > 1 ? 's' : '') + '.'
                : ' Une vente peut aussi les ajouter à l\'automatique.';
    },

    surChangement: function (e) {
        var cible = e.target;
        this.jours = parseInt(cible.value, 10) || 30;
        this.desarmer();
        var b = this.getEl().dom.querySelector('[data-action="reporter"]');
        if (b) {
            b.textContent = 'Reporter de ' + this.jours + ' jours';
        }
    },

    surClic: function (e, cible) {
        var me = this, action = cible.getAttribute('data-action'), dom = me.getEl().dom;
        if (cible.tagName !== 'INPUT') {
            e.preventDefault();
        }
        if (me.enCours && action !== 'fermer') {
            return;
        }
        if (action === 'fermer') {
            me.close();
        } else if (action === 'vendus' || action === 'tous') {
            me.vendusSeuls = action === 'vendus';
            me.listeChangee();
            me.charger();
        } else if (action === 'chercher') {
            me.recherche = dom.querySelector('input[data-recherche]').value.trim();
            me.listeChangee();
            me.charger();
        } else if (action === 'precedent' || action === 'suivant') {
            me.debut = Math.max(0, me.debut + (action === 'suivant' ? 1 : -1) * me.self.PAGE);
            me.charger();
        } else if (action === 'tout') {
            me.toutCocher(cible);
        } else if (action === 'cocher') {
            me.cocher(cible);
            me.majCompte();
        } else if (action === 'remettre' || action === 'reporter' || action === 'nePlusSuggerer') {
            me.demander(cible, action);
        }
    },

    cocher: function (c) {
        var id = c.getAttribute('data-produit');
        if (c.checked) {
            this.coches[id] = true;
        } else {
            delete this.coches[id];
            this.toutesPages = false;
        }
    },

    ids: function () {
        return Ext.Object.getKeys(this.coches);
    },

    majCompte: function () {
        var el = this.getEl().dom.querySelector('[data-compte]');
        this.desarmer();
        if (el) {
            el.textContent = this.phraseCompte();
        }
        this.majEntete();
    },

    /* Premier clic : le bouton demande ; second clic dans les 6 s : l'action. Un double-clic ne confirme pas. */
    demander: function (b, action) {
        var me = this, n = me.ids().length, maintenant = Date.now();
        if (!n) {
            me.ecrire('Cochez au moins un produit.', true);
            return;
        }
        if (me.arme !== b) {
            me.desarmer();
            me.arme = b;
            me.armeLe = maintenant;
            b.setAttribute('data-texte', b.textContent);
            b.textContent = {remettre: 'Remettre ' + n + ' produit(s) ?', reporter: 'Reporter ' + n + ' produit(s) de '
                        + me.jours + ' jours ?', nePlusSuggerer: 'Ne plus suggérer ' + n + ' produit(s) ?'}[action];
            b.classList.add('ss-arme');
            me.minuteur = setTimeout(function () {
                if (!me.isDestroyed) {
                    me.desarmer();
                }
            }, 6000);
            return;
        }
        if (maintenant - me.armeLe < 400) {
            return;
        }
        me.desarmer();
        me.agir(action);
    },

    desarmer: function () {
        var b = this.arme;
        clearTimeout(this.minuteur);
        if (b) {
            b.textContent = b.getAttribute('data-texte');
            b.classList.remove('ss-arme');
        }
        this.arme = null;
    },

    /* 200 produits par envoi, envois a la suite : tous les produits coches sont traites. Une erreur arrete la suite ; ce
     * qui est fait est dit au pied, et les produits non traites restent coches. */
    agir: function (action) {
        var me = this, tous = me.ids(), cumul = {traites: 0, ajoutes: 0, refuses: 0, ecartes: 0, jours: me.jours, destinations: []};
        me.lecture = (me.lecture || 0) + 1;
        me.occuper(true);
        me.envoyer(action, tous, 0, cumul);
    },

    envoyer: function (action, tous, rang, cumul) {
        var me = this, ids = tous.slice(rang, rang + me.self.MAX);
        var chemin = {remettre: 'remettre', reporter: 'reporter', nePlusSuggerer: 'ne-plus-suggerer'}[action];
        me.ecrire('Traitement en cours…' + (tous.length > me.self.MAX ? ' ' + rang + ' / ' + tous.length : ''));
        Ext.Ajax.request({
            method: 'POST',
            url: '../api/v1/sous-seuil/' + chemin,
            timeout: 600000,
            jsonData: {ids: ids, jours: me.jours, suggestions: Ext.Array.map(cumul.destinations, function (d) {
                    return d.id;
                })},
            callback: function (options, succes, reponse) {
                var r = succes ? (Ext.decode(reponse.responseText, true) || {}) : {}, suivant = rang + ids.length;
                if (r.success) {
                    Ext.each(ids, function (id) {
                        delete me.coches[id];
                    });
                    Ext.each(['traites', 'ajoutes', 'refuses', 'ecartes'], function (c) {
                        cumul[c] += r[c] || 0;
                    });
                    Ext.each(r.destinations || [], function (d) {
                        var deja = Ext.Array.findBy(cumul.destinations, function (x) {
                            return x.id === d.id;
                        });
                        if (deja) {
                            deja.produits += d.produits;
                        } else {
                            cumul.destinations.push(d);
                        }
                    });
                    if (suivant < tous.length) {
                        me.envoyer(action, tous, suivant, cumul);
                        return;
                    }
                }
                me.finir(action, cumul, r.success ? null : (r.msg || 'L\'action n\'a pas pu être faite.'), tous.length - (r.success ? suivant : rang));
            }
        });
    },

    finir: function (action, cumul, erreur, reste) {
        var me = this, enc = Ext.String.htmlEncode, fait = cumul.traites || cumul.ecartes;
        me.enCours = false;
        me.toutesPages = false;
        me.enMasse = me.enMasse && reste > 0;
        me.message = (erreur ? '<span class="vc-erreur">' + enc(erreur) + (fait ? ' ' + reste + ' produit(s) non traité(s) restent cochés.' : '') + '</span> ' : '')
                + (erreur && !fait ? '' : enc((action === 'remettre'
                        ? cumul.ajoutes + ' produit(s) remis en suggestion' + me.destinations(cumul) + (cumul.refuses ? ' ; ' + cumul.refuses + ' non repris (grossiste ou stock manquant)' : '') + '.'
                        : action === 'reporter' ? cumul.traites + ' produit(s) reporté(s) de ' + cumul.jours + ' jours.'
                        : cumul.traites + ' produit(s) ne seront plus suggérés (case « suggérable » de la fiche décochée).')
                        + (cumul.ecartes ? ' ' + cumul.ecartes + ' écarté(s) : sortis de la liste entre-temps.' : '')));
        if (fait && me.apresAction) {
            me.apresAction(action, cumul);
        }
        /* fenetre fermee pendant le traitement : il va jusqu'au bout, le bilan s'affiche en notification */
        if (me.isDestroyed) {
            PrestigeToast.afficher(Ext.util.Format.stripTags(me.message), {niveau: erreur ? 'erreur' : 'ok', titre: 'Sous seuil, à décider', duree: 12000});
            return;
        }
        me.charger();
    },

    /* où sont allés les produits remis : une nouvelle suggestion par grossiste, à retrouver par sa référence */
    destinations: function (r) {
        var d = r.destinations || [];
        return d.length ? ', dans ' + (d.length > 1 ? d.length + ' nouvelles suggestions' : 'une nouvelle suggestion') + ' : ' + Ext.Array.map(d, function (x) {
            return x.grossiste + ' (' + x.reference + (d.length > 1 ? ', ' + x.produits + ' produit(s)' : '') + ')';
        }).join(', ') : '';
    },

    ecrire: function (texte, erreur) {
        if (this.isDestroyed) {
            return;
        }
        var el = this.getEl().dom.querySelector('[data-message]');
        this.message = erreur ? '<span class="vc-erreur">' + Ext.String.htmlEncode(texte) + '</span>' : Ext.String.htmlEncode(texte);
        if (el) {
            el.innerHTML = this.message;
        }
    },

    raison: function (l) {
        var enc = Ext.String.htmlEncode, motifs = this.self.MOTIFS;
        if (motifs[l.motif]) {
            return '<span class="eq-niv ' + (l.motif === 'SANS_GROSSISTE' ? 'eq-adapter' : 'eq-hors') + '">' + enc(motifs[l.motif]) + '</span>'
                    + (l.motifDate ? '<div class="eq-dci">le ' + enc(l.motifDate) + (l.motifPar ? ' par ' + enc(l.motifPar) : '') + '</div>' : '');
        }
        return '<span class="eq-niv eq-hors">' + (l.stock <= 0 ? 'En rupture, hors suggestion : à ajouter à la main' : 'Dans aucune suggestion') + '</span>'
                + (l.stock <= 0 ? '<div class="eq-dci">stock à 0 : sans vente, il ne reviendra pas seul en suggestion</div>' : '')
                + (l.derniereVente ? '<div class="eq-dci">dernière vente le ' + enc(l.derniereVente) + '</div>' : '');
    },

    /* Filtre par raison : les raisons presentes dans la liste, avec leur nombre ; celle choisie reste proposee a 0. */
    choixRaison: function (r) {
        var me = this, enc = Ext.String.htmlEncode, liste = (r.raisons || []).slice(), somme = 0;
        Ext.each(liste, function (x) {
            somme += x.produits;
        });
        if (me.raisonChoisie && !Ext.Array.some(liste, function (x) {
            return x.raison === me.raisonChoisie;
        })) {
            liste.push({raison: me.raisonChoisie, produits: 0});
        }
        return '<select data-raison class="eq-choix" aria-label="Raison"><option value="">Toutes les raisons (' + somme + ')</option>'
                + Ext.Array.map(liste, function (x) {
                    return '<option value="' + enc(x.raison) + '"' + (x.raison === me.raisonChoisie ? ' selected' : '') + '>'
                            + enc(me.self.MOTIFS[x.raison] || me.self.SANS_MOTIF[x.raison] || x.raison) + ' (' + x.produits + ')</option>';
                }).join('') + '</select>';
    },

    dessiner: function () {
        var me = this, dom0, r = me.donnees || {}, c = me.compteur || {}, enc = Ext.String.htmlEncode, page = me.self.PAGE;
        var total = r.total || 0, corps, pages = Math.max(1, Math.ceil(total / page)), courante = Math.floor(me.debut / page) + 1;
        if (r.success === false) {
            corps = '<div class="vc-vide">' + enc(r.msg || 'La liste n\'a pas pu être lue.') + '</div>';
        } else if (!total) {
            corps = '<div class="vc-vide">' + (me.recherche || me.raisonChoisie ? 'Aucun produit ne correspond à la recherche ou à la raison choisie.'
                    : me.vendusSeuls ? 'Aucun produit vendu depuis 30 jours n\'est sous son seuil sans suggestion ni commande.'
                    : 'Aucun produit sous son seuil sans suggestion ni commande.') + '</div>';
        } else {
            corps = '<div class="vc-tableau"><table><colgroup><col style="width:36px"><col><col style="width:150px"><col style="width:58px"><col style="width:58px"><col style="width:100px"><col style="width:108px"><col style="width:350px"></colgroup>'
                    + '<thead><tr><th><input type="checkbox" data-action="tout" title="Cocher toutes les pages" aria-label="Cocher toutes les pages"></th>'
                    + '<th>Produit</th><th>Grossiste</th><th class="vc-n">Stock</th><th class="vc-n">Seuil</th><th class="vc-n" title="Unités vendues depuis 30 jours">Vendus (30 j)</th>'
                    + '<th class="vc-n">Qté proposée</th><th>Raison</th></tr></thead><tbody>'
                    + Ext.Array.map(r.data, function (l) {
                        return '<tr data-ligne="' + enc(l.id) + '"><td><input type="checkbox" data-action="cocher" data-produit="' + enc(l.id) + '"' + (me.coches[l.id] ? ' checked' : '') + '></td>'
                                + '<td class="vc-produit" title="' + enc(l.nom) + '">' + enc(l.nom) + ' <div class="vc-cip">' + enc(l.cip) + '</div></td>'
                                + '<td class="ss-grossiste" title="' + enc(l.grossiste) + '">' + enc(l.grossiste || '—') + '</td>'
                                + '<td class="vc-n ' + (l.stock <= 0 ? 'vc-rupture' : 'vc-stock') + '">' + l.stock + '</td>'
                                + '<td class="vc-n">' + l.seuil + '</td><td class="vc-n">' + l.vendus30 + '</td>'
                                + '<td class="vc-n">' + (l.quantite || '—') + '</td><td>' + me.raison(l) + '</td></tr>';
                    }).join('') + '</tbody></table></div>';
        }
        var tableau = r.success !== false && total > 0;
        var pagination = '<span class="ss-pages"><button type="button" class="vc-bouton vc-bouton-second ss-petit" data-action="precedent"' + (courante <= 1 ? ' disabled' : '') + '>Précédent</button>'
                + '<span data-page>Page ' + courante + ' / ' + pages + ' · ' + total + ' produit(s)</span>'
                + '<button type="button" class="vc-bouton vc-bouton-second ss-petit" data-action="suivant"' + (courante >= pages ? ' disabled' : '') + '>Suivant</button></span>';
        me.update('<div class="vc"><div class="vc-tete"><div><div class="vc-sur">Suggestions · produits sous leur seuil</div>'
                + '<div class="vc-nom">Sous seuil, à décider</div></div>'
                + '<button type="button" class="vc-croix" data-action="fermer" aria-label="Fermer">&times;</button></div>'
                + '<div class="vc-corps"><div class="eq-filtres">'
                + '<button type="button" class="vc-puce' + (me.vendusSeuls ? ' vc-puce-active' : '') + '" data-action="vendus">Vendus depuis 30 jours (' + (c.vendus30 === undefined ? '…' : c.vendus30) + ')</button>'
                + '<button type="button" class="vc-puce' + (me.vendusSeuls ? '' : ' vc-puce-active') + '" data-action="tous">Tous (' + (c.total === undefined ? '…' : c.total) + ')</button>'
                + '<input type="text" data-recherche placeholder="CIP ou nom, puis Entrée" value="' + enc(me.recherche) + '">'
                + '<button type="button" class="vc-bouton vc-bouton-second ss-petit" data-action="chercher">Chercher</button>'
                + me.choixRaison(r)
                + pagination
                + '</div>' + corps
                /* retours du 10/12 (point 4) : la meme pagination sous la liste, atteinte en fin de defilement sans remonter */
                + (tableau ? '<div class="ss-pages-bas">' + pagination + '</div>' : '') + '</div>'
                + '<div class="vc-pied"><div class="vc-message" data-message>' + (me.message || '') + '</div>'
                + '<span class="ss-etat" data-compte>' + enc(me.phraseCompte()) + '</span><span class="va-boutons">'
                + '<button type="button" class="vc-bouton" data-action="remettre">Remettre en suggestion</button>'
                + '<select data-report class="eq-choix" aria-label="Durée du report">' + Ext.Array.map(me.self.REPORTS, function (j) {
                    return '<option value="' + j + '"' + (j === me.jours ? ' selected' : '') + '>' + j + ' jours</option>';
                }).join('') + '</select>'
                + '<button type="button" class="vc-bouton vc-bouton-second" data-action="reporter">Reporter de ' + me.jours + ' jours</button>'
                + '<button type="button" class="vc-bouton vc-bouton-second" data-action="nePlusSuggerer">Ne plus suggérer</button>'
                + '<button type="button" class="vc-bouton vc-bouton-second" data-action="fermer">Fermer</button></span></div></div>');
        me.arme = null;
        me.majEntete();
        dom0 = me.getEl().dom.querySelector('select[data-raison]');
        if (dom0) {
            dom0.addEventListener('change', Ext.Function.bind(me.surRaison, me));
        }
        /* le contenu est redessiné à chaque lecture : la saisie et le choix du report s'écoutent sur les champs eux-mêmes */
        var dom = me.getEl().dom, saisie = dom.querySelector('input[data-recherche]'), report = dom.querySelector('select[data-report]');
        saisie.addEventListener('keydown', Ext.Function.bind(me.surTouche, me));
        report.addEventListener('change', Ext.Function.bind(me.surChangement, me));
        if (me.aRendreAuChamp) {
            me.aRendreAuChamp = false;
            var champ = me.getEl().dom.querySelector('input[data-recherche]');
            champ.focus();
            champ.setSelectionRange(champ.value.length, champ.value.length);
        }
    }
});
