/* global Ext, PrestigeConfirmation */

/*
 * Gestion des details, lot 3 (05/12/2026) : onglet « Créateur massif » du menu Détails.
 *
 * Recherche de boites (CIP ou designation, recherche de la fiche article), panier modifiable sur une seule page,
 * puis creation des fiches detail en une fois par l'API du lot 2 (details/createur). Regles :
 *  - une boite au plus une fois ; un produit detail ou une boite qui a deja son detail est presente grisee, avec sa
 *    raison, et ne s'ajoute pas ;
 *  - contenance a 1 a l'ajout, provisoire : elle bloque la creation tant qu'elle n'est pas corrigee (2 a 5 000) ;
 *  - prix d'achat detail = partie entiere (decision du 04/12) ; prix de vente propose aux 5 F superieurs ; un prix
 *    saisi a la main n'est jamais remplace sans le dire : apres un changement de contenance, la ligne affiche
 *    « nouveau calcul : X F » et l'action « Appliquer » ;
 *  - Entree : contenance -> prix de vente -> champ de recherche, contenu selectionne (demande du 09/12 : la boite
 *    suivante se tape sans revenir a la souris) ; Entree ne cree jamais rien. Le seuil reste au clic et a la
 *    tabulation ;
 *  - « Créer les fiches détail » : la cellule en cours est validee, le panier controle par le serveur, puis le bouton
 *    demande « Créer N fiches ? » (aucune fenetre) ; une cle par panier, gardee jusqu'au succes, evite tout doublon
 *    (double clic, reponse perdue : le resultat est relu par sa cle avant toute nouvelle tentative).
 * Calculs affiches ici pour la saisie ; le serveur refait tout et fait foi.
 */
Ext.define('testextjs.view.produits.CreateurMassifDetail', {
    extend: 'Ext.panel.Panel',
    xtype: 'createurmassifdetail',
    title: 'Créateur massif',
    itemId: 'ongletCreateur',
    layout: 'border',

    statics: {
        CONTENANCE_MIN: 2,
        CONTENANCE_MAX: 5000,
        SEUIL_MAX: 100000,
        PRIX_MAX: 10000000,
        LIGNES_MAX: 200,
        /** Prix d'achat detail : partie entiere, aucun arrondi. */
        pafDetail: function (paf, c) {
            return c >= 2 && paf >= 0 ? Math.floor(paf / c) : null;
        },
        /** Prix de vente propose : quotient exact arrondi aux 5 F superieurs, en entiers (aucun flottant). */
        prixPropose: function (prix, c) {
            if (!(c >= 2) || !(prix > 0)) {
                return null;
            }
            var paquet = 5 * c;
            return Math.floor((prix + paquet - 1) / paquet) * 5;
        },
        contenanceValide: function (c) {
            return typeof c === 'number' && Math.floor(c) === c && c >= 2 && c <= 5000;
        }
    },

    initComponent: function () {
        var me = this, S = me.self;
        var nombre = function (v) {
            return v === null || v === undefined || v === '' ? '' : Ext.util.Format.number(v, '0,000');
        };

        me.storeResultats = Ext.create('Ext.data.Store', {
            fields: ['lg_FAMILLE_ID', 'int_CIP', 'str_NAME', 'bool_DECONDITIONNE', 'bool_DECONDITIONNE_EXIST',
                {name: 'int_PRICE', type: 'int'}, {name: 'int_PAF', type: 'int'}],
            proxy: {type: 'ajax', url: '../api/v1/produit-search/fiche', reader: {type: 'json', root: 'results', totalProperty: 'total'},
                listeners: {exception: function (proxy, response) {
                        me.motifRefus = window.prestigeMotifRefus ? window.prestigeMotifRefus(response) : null;
                    }}}
        });
        me.storePanier = Ext.create('Ext.data.Store', {
            fields: ['boiteId', 'cip', 'nom', 'etat', 'libelleEtat', 'message', 'detailId', 'cipDetail',
                {name: 'prixBoite', type: 'int'}, {name: 'pafBoite', type: 'int'},
                {name: 'contenance', useNull: true}, {name: 'pafDetail', useNull: true}, {name: 'prixPropose', useNull: true},
                {name: 'prixVente', useNull: true}, {name: 'prixManuel', type: 'boolean'}, {name: 'nouveauCalcul', useNull: true},
                {name: 'seuil', useNull: true}]
        });
        me.cle = null;

        me.editeur = Ext.create('Ext.grid.plugin.CellEditing', {clicksToEdit: 1, pluginId: 'editeurPanier'});
        var entreeVersSuivante = function (champ, e) {
            if (e.getKey() === e.ENTER) {
                e.stopEvent();
                me.suivanteParEntree();
            }
        };
        var editeurEntier = function (min, max, entree) {
            return {xtype: 'numberfield', allowDecimals: false, minValue: min, maxValue: max, hideTrigger: true,
                selectOnFocus: true, keyNavEnabled: false, mouseWheelEnabled: false,
                listeners: entree ? {specialkey: entreeVersSuivante} : {}};
        };

        var etatRendu = function (v, meta, r) {
            var etat = r.get('etat') || '', texte = r.get('libelleEtat') || '';
            var couleur = etat === 'CREE' ? '#1e7e34' : etat === 'PRET' ? '#1c5f8c' : etat ? '#c0392b' : '#7a6a00';
            if (r.get('message')) {
                meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(r.get('message')) + '"';
            }
            return '<span style="color:' + couleur + ';font-weight:bold;">' + Ext.String.htmlEncode(texte) + '</span>';
        };

        me.items = [{
                region: 'north',
                xtype: 'grid',
                itemId: 'cmResultats',
                height: 165,
                split: true,
                store: me.storeResultats,
                emptyText: 'Tapez un CIP ou une désignation puis Entrée.',
                tbar: [
                    {xtype: 'textfield', itemId: 'cmRech', fieldLabel: 'Boîte', labelWidth: 40, width: 380,
                        emptyText: 'CIP ou désignation, puis Entrée', enableKeyEvents: true,
                        listeners: {specialkey: function (f, e) {
                                if (e.getKey() === e.ENTER) {
                                    me.rechercher();
                                }
                            }}},
                    {itemId: 'cmBtnRechercher', text: 'Rechercher', iconCls: 'searchicon', handler: function () {
                            me.rechercher();
                        }},
                    {xtype: 'tbtext', itemId: 'cmAideRech', text: 'Double-clic ou Entrée sur une boîte : ajout au panier'}
                ],
                columns: [
                    {header: 'CIP boîte', dataIndex: 'int_CIP', width: 110},
                    {header: 'Désignation boîte', dataIndex: 'str_NAME', flex: 1},
                    {header: 'PV boîte (F CFA)', dataIndex: 'int_PRICE', width: 115, align: 'right', renderer: nombre},
                    {header: 'PA boîte (F CFA)', dataIndex: 'int_PAF', width: 115, align: 'right', renderer: nombre},
                    {header: 'Ajout', width: 230, renderer: function (v, meta, r) {
                            var raison = me.raisonNonAjoutable(r);
                            return raison ? '<span style="color:#888;font-style:italic;">' + raison + '</span>'
                                    : '<span style="color:#1c5f8c;">Ajoutable</span>';
                        }}
                ],
                viewConfig: {
                    getRowClass: function (r) {
                        return me.raisonNonAjoutable(r) ? 'cm-grise' : '';
                    }
                },
                listeners: {
                    itemdblclick: function (v, r) {
                        me.ajouter(r);
                    },
                    /* Entree sur la ligne selectionnee : itemkeydown ne la recoit pas en ExtJS 4.2.1, d'ou la KeyMap. */
                    viewready: function (g) {
                        me.cleResultats = new Ext.util.KeyMap({target: g.getView().getEl(), key: Ext.EventObject.ENTER, fn: function (k, e) {
                                var r = g.getSelectionModel().getSelection()[0];
                                e.stopEvent();
                                if (r) {
                                    me.ajouter(r);
                                }
                            }});
                    }
                }
            }, {
                region: 'center',
                xtype: 'grid',
                itemId: 'cmPanier',
                store: me.storePanier,
                plugins: [me.editeur],
                emptyText: 'Panier vide : ajoutez des boîtes depuis la recherche.',
                tbar: [
                    {xtype: 'tbtext', itemId: 'cmCompteur', text: 'Panier : 0 ligne'},
                    '->',
                    {itemId: 'cmBtnVider', text: 'Vider le panier', iconCls: 'vp-icone-vider', handler: function (b) {
                            if (!me.storePanier.getCount()) {
                                return;
                            }
                            PrestigeConfirmation.bouton(b, 'Vider ?', function () {
                                me.vider();
                            });
                        }},
                    {itemId: 'cmBtnCreer', text: 'Créer les fiches détail', iconCls: 'icon-add', handler: function (b) {
                            me.onCreer(b);
                        }}
                ],
                bbar: [{xtype: 'tbtext', itemId: 'cmMessage', text: '', flex: 1}],
                columns: [
                    {header: 'CIP boîte', dataIndex: 'cip', width: 95},
                    {header: 'Désignation boîte', dataIndex: 'nom', flex: 1, minWidth: 150},
                    {header: 'PV boîte (F)', dataIndex: 'prixBoite', width: 85, align: 'right', renderer: nombre},
                    {header: 'PA boîte (F)', dataIndex: 'pafBoite', width: 85, align: 'right', renderer: nombre},
                    {header: 'Contenance (unités / boîte)', dataIndex: 'contenance', itemId: 'colContenance', width: 105, align: 'center',
                        editor: editeurEntier(1, S.CONTENANCE_MAX, true),
                        renderer: function (v, meta) {
                            if (!S.contenanceValide(v)) {
                                meta.tdCls = 'cm-invalide';
                                meta.tdAttr = 'data-qtip="Contenance à corriger : entier de 2 à 5 000 unités de détail par boîte"';
                                meta.style = 'background:#fdecea;color:#c0392b;font-weight:bold;';
                            }
                            return v === null || v === undefined ? '' : nombre(v);
                        }},
                    {header: 'PA détail (F)', dataIndex: 'pafDetail', width: 80, align: 'right', renderer: nombre},
                    {header: 'PV détail (F)', dataIndex: 'prixVente', itemId: 'colPrix', width: 150, align: 'right',
                        editor: editeurEntier(1, S.PRIX_MAX, true),
                        renderer: function (v, meta, r) {
                            var t = nombre(v);
                            if (v !== null && v !== undefined && v % 5 !== 0) {
                                t = '<span style="color:#b9770e;" data-qtip="Prix saisi non multiple de 5 (accepté)">⚠ ' + t + '</span>';
                            }
                            if (r.get('prixManuel')) {
                                t = '<span data-qtip="Prix saisi à la main">✎ </span>' + t;
                            }
                            if (r.get('nouveauCalcul') !== null && r.get('nouveauCalcul') !== undefined) {
                                t += '<div class="cm-nouveau-calcul" style="color:#b9770e;font-size:11px;">prix manuel, nouveau calcul : '
                                        + nombre(r.get('nouveauCalcul')) + ' F</div>';
                            }
                            return t;
                        }},
                    {header: 'Calcul', itemId: 'colAppliquer', width: 75, align: 'center', menuDisabled: true, sortable: false,
                        renderer: function (v, meta, r) {
                            return r.get('nouveauCalcul') !== null && r.get('nouveauCalcul') !== undefined
                                    ? '<a href="#" class="cm-appliquer" data-qtip="Remplacer le prix manuel par le nouveau calcul">Appliquer</a>' : '';
                        }},
                    {header: 'Seuil sugg. (unités détail)', dataIndex: 'seuil', width: 120, align: 'center',
                        editor: editeurEntier(0, S.SEUIL_MAX, false),
                        renderer: function (v) {
                            return v ? nombre(v) : '<span style="color:#888;font-style:italic;">0 — Suggestion désactivée</span>';
                        }},
                    {header: 'État', dataIndex: 'libelleEtat', width: 170, renderer: etatRendu},
                    {xtype: 'actioncolumn', width: 34, menuDisabled: true, sortable: false, items: [{
                                icon: 'resources/images/icons/fam/delete.gif',
                                tooltip: 'Retirer du panier (aucun produit n\'est supprimé)',
                                getClass: function () {
                                    return 'cm-retirer';
                                },
                                handler: function (g, i) {
                                    var r = me.storePanier.getAt(i);
                                    if (r && r.get('etat') !== 'CREE') {
                                        me.editeur.cancelEdit();
                                        me.storePanier.remove(r);
                                        me.panierChange();
                                    }
                                }
                            }]}
                ],
                listeners: {
                    cellclick: function (v, td, col, r, tr, row, e) {
                        if (e.getTarget('.cm-appliquer')) {
                            e.stopEvent();
                            me.appliquer(r);
                        }
                    },
                    beforeedit: function (ed, e) {
                        return e.record.get('etat') !== 'CREE';
                    },
                    edit: function (ed, e) {
                        me.apresEdition(e.record, e.field, e.value, e.originalValue);
                    }
                }
            }];
        me.callParent(arguments);
    },

    afterRender: function () {
        this.callParent(arguments);
        if (!document.getElementById('cm-style')) {
            var st = document.createElement('style');
            st.id = 'cm-style';
            st.textContent = '.cm-grise .x-grid-cell{color:#999 !important;background:#f4f4f4 !important}';
            (document.head || document.documentElement).appendChild(st);
        }
    },

    grillePanier: function () {
        return this.down('#cmPanier');
    },

    message: function (texte, niveau) {
        var couleur = niveau === 'erreur' ? '#c0392b' : niveau === 'ok' ? '#1e7e34' : '#333';
        this.down('#cmMessage').setText('<span style="color:' + couleur + ';">' + (texte || '') + '</span>');
    },

    /** Raison pour laquelle une ligne de recherche ne peut pas entrer au panier, ou null. */
    raisonNonAjoutable: function (r) {
        if (String(r.get('bool_DECONDITIONNE')) === '1') {
            return 'Produit détail : pas de détail de détail';
        }
        if (String(r.get('bool_DECONDITIONNE_EXIST')) === '1') {
            return 'A déjà un détail (actif ou désactivé)';
        }
        if (this.storePanier && this.storePanier.findExact('boiteId', r.get('lg_FAMILLE_ID')) >= 0) {
            return 'Déjà dans le panier';
        }
        return null;
    },

    onDestroy: function () {
        if (this.cleResultats) {
            this.cleResultats.destroy();
        }
        this.callParent(arguments);
    },

    rechercher: function () {
        var me = this, texte = Ext.String.trim(me.down('#cmRech').getValue() || '');
        if (!texte) {
            return;
        }
        me.motifRefus = null;
        me.storeResultats.load({params: {search_value: texte, start: 0, limit: 30}, callback: function (recs, operation, reussi) {
                var g = me.down('#cmResultats'), exact = null;
                if (me.isDestroyed || !g) {
                    return;
                }
                /* support d'appaul du 08/12 : recherche refusee (emoji, symbole) : liste videe et motif affiche */
                if (reussi === false) {
                    me.storeResultats.removeAll();
                    if (me.motifRefus) {
                        me.message(Ext.String.htmlEncode(me.motifRefus), 'erreur');
                        me.refusAffiche = true;
                    }
                    return;
                }
                if (me.refusAffiche) {
                    me.refusAffiche = false;
                    me.message('');
                }
                Ext.each(recs || [], function (r) {
                    if (String(r.get('int_CIP')) === texte) {
                        exact = r;
                    }
                });
                /* CIP tape ou scanne : la boite est ajoutee tout de suite, sans quitter le clavier. */
                if (exact && !me.raisonNonAjoutable(exact)) {
                    g.getSelectionModel().select(exact);
                    me.ajouter(exact);
                    return;
                }
                if (recs && recs.length) {
                    g.getSelectionModel().select(exact || recs[0]);
                    g.getView().focus();
                    g.getView().focusRow(exact || recs[0]);
                }
            }});
    },

    ajouter: function (r) {
        var me = this, raison = me.raisonNonAjoutable(r);
        if (raison) {
            me.message(Ext.String.htmlEncode(r.get('int_CIP') + ' ' + r.get('str_NAME')) + ' : ' + raison + '.', 'erreur');
            return;
        }
        if (me.storePanier.getCount() >= me.self.LIGNES_MAX) {
            me.message('Au plus ' + me.self.LIGNES_MAX + ' lignes par création.', 'erreur');
            return;
        }
        var ligne = me.storePanier.add({boiteId: r.get('lg_FAMILLE_ID'), cip: r.get('int_CIP'), nom: r.get('str_NAME'),
            prixBoite: r.get('int_PRICE'), pafBoite: r.get('int_PAF'), contenance: 1, pafDetail: null, prixPropose: null,
            prixVente: null, prixManuel: false, nouveauCalcul: null, seuil: 0, etat: '', libelleEtat: 'Contenance à corriger',
            message: ''})[0];
        me.down('#cmResultats').getView().refresh();
        me.panierChange();
        me.message(Ext.String.htmlEncode(r.get('int_CIP') + ' ' + r.get('str_NAME')) + ' ajouté : saisissez sa contenance.');
        me.editer(ligne, 'contenance');
    },

    editer: function (r, champ) {
        var me = this, g = me.grillePanier();
        var col = g.down(champ === 'contenance' ? '#colContenance' : '#colPrix');
        Ext.defer(function () {
            me.editeur.startEdit(r, col);
        }, 30);
    },

    /** Entree : contenance -> prix de vente -> recherche de la boite suivante ; rien n'est cree. */
    suivanteParEntree: function () {
        var me = this, ctx = me.editeur.context;
        if (!ctx) {
            return;
        }
        var r = ctx.record, champ = ctx.field;
        me.editeur.completeEdit();
        if (champ === 'contenance') {
            me.editer(r, 'prixVente');
            return;
        }
        me.message('Boîte suivante : tapez son CIP ou sa désignation, ou cliquez « Créer les fiches détail ».');
        me.allerRecherche();
    },

    /** Curseur dans la recherche, contenu selectionne : la frappe suivante le remplace. */
    allerRecherche: function () {
        var champ = this.down('#cmRech');
        Ext.defer(function () {
            if (!champ.isDestroyed) {
                champ.focus(true);
            }
        }, 30);
    },

    apresEdition: function (r, champ, valeur, avant) {
        var S = this.self;
        if (champ === 'contenance') {
            var c = r.get('contenance');
            r.set('pafDetail', S.pafDetail(r.get('pafBoite'), c));
            var propose = S.prixPropose(r.get('prixBoite'), c);
            r.set('prixPropose', propose);
            if (r.get('prixManuel') && r.get('prixVente') !== null) {
                r.set('nouveauCalcul', propose !== null && propose !== r.get('prixVente') ? propose : null);
            } else {
                r.set('prixVente', propose);
                r.set('nouveauCalcul', null);
            }
        } else if (champ === 'prixVente') {
            r.set('prixManuel', valeur !== null && valeur !== r.get('prixPropose'));
            r.set('nouveauCalcul', null);
        } else if (champ === 'seuil' && (valeur === null || valeur === undefined)) {
            r.set('seuil', 0);
        }
        if (valeur !== avant) {
            this.etatLocal(r);
        }
        r.commit();
    },

    appliquer: function (r) {
        if (!r || r.get('nouveauCalcul') === null) {
            return;
        }
        r.set('prixVente', r.get('nouveauCalcul'));
        r.set('prixManuel', false);
        r.set('nouveauCalcul', null);
        r.commit();
    },

    /** Etat affiche avant le controle du serveur. */
    etatLocal: function (r) {
        if (r.get('etat') === 'CREE') {
            return;
        }
        var ok = this.self.contenanceValide(r.get('contenance'));
        r.set('etat', '');
        r.set('message', '');
        r.set('libelleEtat', ok ? 'À contrôler' : 'Contenance à corriger');
    },

    panierChange: function () {
        var n = this.storePanier.getCount();
        this.down('#cmCompteur').setText('Panier : ' + n + ' ligne' + (n > 1 ? 's' : ''));
    },

    vider: function () {
        this.editeur.cancelEdit();
        this.storePanier.removeAll();
        this.cle = null;
        this.panierChange();
        this.down('#cmResultats').getView().refresh();
        this.message('');
    },

    lignesDemandees: function () {
        var l = [];
        this.storePanier.each(function (r) {
            if (r.get('etat') === 'CREE') {
                return;
            }
            l.push({boiteId: r.get('boiteId'), contenance: r.get('contenance'), seuil: r.get('seuil') || 0,
                prixVente: r.get('prixManuel') ? r.get('prixVente') : null,
                pafBoiteVu: r.get('pafBoite'), prixBoiteVu: r.get('prixBoite')});
        });
        return l;
    },

    appel: function (methode, url, corps, fin) {
        Ext.Ajax.request({
            url: '../api/v1/details/createur/' + url, method: methode, timeout: 120000,
            headers: {'Content-Type': 'application/json'},
            jsonData: corps || undefined,
            callback: function (o, succes, rep) {
                var j = null;
                try {
                    j = Ext.JSON.decode(rep.responseText);
                } catch (e) {
                    j = null;
                }
                fin(j, rep ? rep.status : 0);
            }
        });
    },

    /** Applique la reponse du serveur a chaque ligne, retrouvee par sa boite (une boite au plus une fois). */
    appliquerReponse: function (lignes) {
        var me = this;
        Ext.Array.each(lignes || [], function (l) {
            var i = me.storePanier.findExact('boiteId', l.boiteId), r = i >= 0 ? me.storePanier.getAt(i) : null;
            if (!r || r.get('etat') === 'CREE') {
                return;
            }
            r.set('etat', l.etat);
            r.set('libelleEtat', l.libelle + (l.etat === 'CREE' && l.cipDetail ? ' : ' + l.cipDetail : ''));
            r.set('message', l.message || '');
            if (l.etat === 'PRET' || l.etat === 'CREE') {
                r.set('pafDetail', l.pafDetail);
                r.set('prixPropose', l.prixPropose);
                r.set('prixVente', l.prixFinal);
            }
            if (l.detailId) {
                r.set('detailId', l.detailId);
                r.set('cipDetail', l.cipDetail);
            }
            r.commit();
        });
    },

    /** Lignes bloquees : liste par CIP et designation, curseur sur la premiere cellule a corriger. */
    signalerBlocages: function (titre) {
        var me = this, liste = [], premiere = null;
        me.storePanier.each(function (r) {
            var etat = r.get('etat');
            var bloquee = etat ? (etat !== 'PRET' && etat !== 'CREE' && etat !== 'NON_CREE') : !me.self.contenanceValide(r.get('contenance'));
            if (bloquee) {
                liste.push(Ext.String.htmlEncode(r.get('cip') + ' ' + r.get('nom')) + ' (' + Ext.String.htmlEncode(r.get('libelleEtat')) + ')');
                premiere = premiere || r;
            }
        });
        me.message(titre + ' ' + liste.join(' ; '), 'erreur');
        if (premiere) {
            me.grillePanier().getView().focusRow(premiere);
            var etat = premiere.get('etat');
            me.editer(premiere, etat === 'PRIX_INVALIDE' ? 'prixVente' : 'contenance');
        }
        return liste.length;
    },

    onCreer: function (b) {
        var me = this;
        me.editeur.completeEdit();
        if (b.prestigeConfirmation) {
            PrestigeConfirmation.bouton(b, null, function () {
                me.creer(b);
            });
            return;
        }
        if (me.enCours) {
            return;
        }
        var n = me.storePanier.getCount();
        if (!n) {
            me.message('Panier vide : ajoutez des boîtes depuis la recherche.', 'erreur');
            return;
        }
        var nonCrees = 0;
        me.storePanier.each(function (r) {
            if (r.get('etat') !== 'CREE') {
                nonCrees++;
                me.etatLocal(r);
                r.commit();
            }
        });
        if (!nonCrees) {
            me.message('Toutes les fiches de ce panier sont déjà créées. Videz le panier pour en préparer un autre.');
            return;
        }
        if (me.signalerBlocages('Aucune fiche créée : contenance à corriger pour') > 0) {
            return;
        }
        me.enCours = true;
        b.disable();
        me.message('Contrôle du panier…');
        var t0 = Date.now();
        me.appel('POST', 'controle', {lignes: me.lignesDemandees()}, function (j, statut) {
            me.enCours = false;
            b.enable();
            me.dernierControleMs = Date.now() - t0;
            if (!j || !j.success) {
                me.message((j && j.msg) || ('Contrôle impossible (erreur ' + statut + ') : rien n\'a été créé.'), 'erreur');
                return;
            }
            me.appliquerReponse(j.lignes);
            if (j.bloquees > 0) {
                me.signalerBlocages('Aucune fiche créée : ' + j.bloquees + ' ligne(s) à corriger :');
                return;
            }
            me.message(nonCrees + ' ligne(s) prête(s). Cliquez de nouveau le bouton pour confirmer.');
            PrestigeConfirmation.bouton(b, 'Créer ' + nonCrees + ' fiche' + (nonCrees > 1 ? 's' : '') + ' ?', function () {
                me.creer(b);
            });
        });
    },

    creer: function (b) {
        var me = this;
        if (me.enCours) {
            return;
        }
        me.cle = me.cle || ('CM-' + Date.now() + '-' + Math.floor(Math.random() * 1e9));
        me.enCours = true;
        b.disable();
        me.message('Création en cours…');
        var cle = me.cle, t0 = Date.now();
        me.appel('POST', 'creer', {cle: cle, lignes: me.lignesDemandees()}, function (j, statut) {
            me.derniereCreationMs = Date.now() - t0;
            if (!j || !j.statut) {
                /* reponse perdue : le resultat est relu par sa cle avant toute nouvelle tentative */
                me.message('Réponse non reçue : vérification du résultat…');
                me.appel('GET', 'lot/' + encodeURIComponent(cle), null, function (lot) {
                    me.enCours = false;
                    b.enable();
                    if (lot && lot.statut) {
                        me.issue(lot);
                    } else {
                        me.message('Résultat encore inconnu (erreur ' + statut + ') : rien n\'est affiché comme créé. '
                                + 'Recliquez « Créer » : la même clé empêche tout doublon.', 'erreur');
                    }
                });
                return;
            }
            me.enCours = false;
            b.enable();
            me.issue(j);
        });
    },

    issue: function (j) {
        var me = this;
        me.appliquerReponse(j.lignes);
        if (j.statut === 'cree') {
            me.cle = null;
            me.message((j.lignes || []).length + ' fiche(s) détail créée(s). Elles apparaissent dans « Liste des Produits détaillés ».', 'ok');
            return;
        }
        me.signalerBlocages(j.statut === 'echec' ? 'Échec, aucune fiche créée :' : 'Aucune fiche créée : ' + (j.msg || '') + ' Lignes en cause :');
    }
});
