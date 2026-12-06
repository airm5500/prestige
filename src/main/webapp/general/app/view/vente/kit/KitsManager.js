/* global Ext, PrestigeToast */

/*
 * Vente par kit (05/12/2026) : menu « Kits » (GESTION DU STOCK, droit P_SM_KITS ; P_KIT_GERER pour creer, activer et
 * desactiver ; retour du 06/12 : P_KIT_MODIFIER pour modifier et supprimer un kit existant, meme deja vendu).
 * API REST v1/kits, aucune JSP, aucune fenetre : les confirmations se font dans le bouton (premier clic « ... ? »,
 * second clic l'action).
 *  - Onglet « Kits » : liste a gauche (code, nom, version, etat, prix du kit = somme des composants, nombre de kits
 *    que le stock permet, kits vendus) ; fiche a droite : code a scanner, nom, composants et quantites, versions.
 *    Un kit deja utilise dans une vente ne se modifie pas : « Enregistrer » cree une nouvelle version et archive
 *    l'ancienne (lisible dans « Versions ») ; il ne se supprime pas, il se desactive.
 *  - Onglet « Achetés ensemble » : paires de produits vendus sur les memes tickets (periode Du / Au, 3 derniers mois
 *    au depart) ; « Créer le
 *    kit » remplit une nouvelle fiche avec les deux produits. Les deux produits d'un meme kit vendu ne forment pas une
 *    paire sur ce ticket.
 *  - Onglet « État des ventes » (lot 5) : chaque kit des ventes de la periode Du / Au (date de vente) : vente, ticket,
 *    type, kit et version, nombre, montant, etat (vendu, annule, remplace, en cours), qui et quand a chaque etape,
 *    vente d'annulation ou de remplacement, vente d'origine d'une copie de modification ; totaux de la periode ; au
 *    clic, le detail des parts du kit dans chaque ligne (produit, quantite, prix unitaire, montant).
 */
Ext.define('testextjs.view.vente.kit.KitsManager', {
    extend: 'Ext.tab.Panel',
    xtype: 'kitsmanager',
    cls: 'kit-ecran',
    requires: ['testextjs.view.commun.ChampPeriode'],

    ETATS: {ACTIF: 'Actif', INACTIF: 'Désactivé', ARCHIVE: 'Archivé', SUPPRIME: 'Supprimé'},
    ETATS_VENTE: {EN_COURS: 'En cours', VENDU: 'Vendu', ANNULE: 'Annulé', REMPLACE: 'Remplacé'},
    peutGerer: false,
    peutModifier: false,
    kit: null,

    initComponent: function () {
        var me = this, aujourdhui = new Date(), debutPaires = Ext.Date.add(aujourdhui, Ext.Date.MONTH, -3);
        if (!Ext.util.CSS.getRule('.kit-ligne-inactive .x-grid-cell-inner')) {
            Ext.util.CSS.createStyleSheet('.kit-ligne-inactive .x-grid-cell-inner{color:#8a94a3}'
                    + '.kit-ligne-archive .x-grid-cell-inner{color:#8a94a3;font-style:italic}'
                    + '.kit-fiche-etat{font-size:12px;line-height:1.5;padding:2px 0 4px 0}'
                    + '.kit-fiche-etat b{color:#12806a}', 'kit-styles');
        }
        me.kits = Ext.create('Ext.data.Store', {
            fields: ['id', 'racineId', 'version', 'code', 'libelle', 'statut', 'origine', 'nbComposants', 'prixKit',
                'disponible', 'vendus', 'creePar', 'creeLe', 'modifiePar', 'modifieLe', 'composants'],
            proxy: {type: 'ajax', url: '../api/v1/kits', timeout: 60000, reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {load: function (s, r, ok) {
                    var o = s.getProxy().getReader().rawData || {};
                    me.peutGerer = !!o.peutGerer;
                    me.peutModifier = !!o.peutModifier;
                    me.majBoutons();
                }}
        });
        me.composants = Ext.create('Ext.data.Store', {
            fields: ['produitId', 'cip', 'libelle', {name: 'quantite', type: 'int'}, {name: 'prixUnitaire', type: 'int'},
                {name: 'stock', type: 'int'}]
        });
        me.versions = Ext.create('Ext.data.Store', {
            fields: ['id', 'version', 'statut', 'creeLe', 'creePar', 'vendus', 'nbComposants', 'prixKit']
        });
        me.produits = Ext.create('Ext.data.Store', {
            model: 'testextjs.model.caisse.Produit', pageSize: 15,
            proxy: {type: 'ajax', url: '../api/v1/vente/search', reader: {type: 'json', root: 'data', totalProperty: 'total'}}
        });
        me.paires = Ext.create('Ext.data.Store', {
            fields: ['produit1Id', 'cip1', 'libelle1', 'produit2Id', 'cip2', 'libelle2', 'tickets'],
            proxy: {type: 'ajax', url: '../api/v1/analyse-article/paires', timeout: 120000,
                reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {beforeload: function (s) {
                    var du = me.down('#kitPairesDu').getValue(), au = me.down('#kitPairesAu').getValue();
                    s.getProxy().extraParams = {typePeriode: 'LIBRE',
                        dtStart: du ? Ext.Date.format(du, 'Y-m-d') : '', dtEnd: au ? Ext.Date.format(au, 'Y-m-d') : '',
                        minimum: me.down('#kitPairesMinimum').getValue() || 3, limite: 100};
                }}
        });
        me.ventesKit = Ext.create('Ext.data.Store', {
            pageSize: 50, remoteSort: false,
            fields: ['id', 'venteId', 'venteRef', 'ticket', 'typeVente', 'kitId', 'code', 'libelle', 'version', 'nombre',
                'montant', 'statut', 'ajoutePar', 'ajouteLe', 'venduPar', 'venduLe', 'annulePar', 'annuleLe', 'venteLieeId',
                'venteLieeRef', 'origineId', 'origineRef', 'produits', 'boites', 'date'],
            proxy: {type: 'ajax', url: '../api/v1/kits/ventes', timeout: 120000,
                reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {beforeload: function (s) {
                    var du = me.down('#kitVentesDu').getValue(), au = me.down('#kitVentesAu').getValue();
                    s.getProxy().extraParams = {du: du ? Ext.Date.format(du, 'Y-m-d') : '', au: au ? Ext.Date.format(au, 'Y-m-d') : '',
                        statut: me.down('#kitVentesStatut').getValue() || '', query: me.down('#kitVentesRecherche').getValue() || ''};
                }, load: function (s, r, ok) {
                    var o = s.getProxy().getReader().rawData || {}, t = o.totaux || {};
                    me.partsKit.removeAll();
                    me.down('#kitVenteDetail').update('Cliquez sur un kit pour voir ses produits.');
                    if (!o.success) {
                        me.down('#kitVentesTotaux').update(Ext.String.htmlEncode(o.msg || 'Erreur de chargement.'));
                        if (o.msg) {
                            me.toast(o.msg, true);
                        }
                        return;
                    }
                    me.down('#kitVentesTotaux').update('Kits vendus : <b>' + (t.kitsVendus || 0) + '</b> sur <b>' + (t.ventes || 0)
                            + '</b> vente(s), montant <b>' + fcfa(t.montantVendus) + ' F</b> · annulés : ' + (t.kitsAnnules || 0)
                            + ' · remplacés : ' + (t.kitsRemplaces || 0));
                }}
        });
        me.partsKit = Ext.create('Ext.data.Store', {
            fields: ['produitId', 'cip', 'libelle', {name: 'quantite', type: 'int'}, {name: 'prixUnitaire', type: 'int'},
                {name: 'montant', type: 'int'}, 'quantiteLigne']
        });
        var fcfa = function (v) {
            return me.fcfa(v);
        };
        me.items = [{
                title: 'Kits', itemId: 'kitOngletKits', layout: {type: 'hbox', align: 'stretch'},
                dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'kitBarre', items: [
                            {xtype: 'textfield', itemId: 'kitRecherche', emptyText: 'Code ou nom du kit', width: 220,
                                enableKeyEvents: true, listeners: {specialkey: function (f, e) {
                                        if (e.getKey() === e.ENTER) {
                                            me.chargerListe();
                                        }
                                    }}},
                            {xtype: 'checkbox', itemId: 'kitArchives', boxLabel: 'Versions archivées', listeners: {change: function () {
                                        me.chargerListe();
                                    }}},
                            {xtype: 'button', itemId: 'kitChercher', text: 'Rechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire',
                                handler: function () {
                                    me.chargerListe();
                                }},
                            '->',
                            {xtype: 'button', itemId: 'kitNouveau', text: 'Nouveau kit', cls: 'ordo-btn-primaire', hidden: true,
                                handler: function () {
                                    me.nouveauKit();
                                }}
                        ]}],
                items: [{
                        xtype: 'grid', itemId: 'kitGrille', flex: 3, store: me.kits, emptyText: 'Aucun kit.',
                        viewConfig: {getRowClass: function (r) {
                                return r.get('statut') === 'ARCHIVE' || r.get('statut') === 'SUPPRIME' ? 'kit-ligne-archive' : (r.get('statut') === 'INACTIF' ? 'kit-ligne-inactive' : '');
                            }},
                        columns: [
                            /* retour du 06/12 : largeurs telles que chaque titre tient en entier (« VERSIO », « DISPONIBLE ») */
                            {text: 'Code', dataIndex: 'code', width: 95},
                            {text: 'Nom du kit', dataIndex: 'libelle', flex: 1, minWidth: 110},
                            {text: 'Version', dataIndex: 'version', width: 78, align: 'center'},
                            {text: 'État', dataIndex: 'statut', width: 75, renderer: function (v) {
                                    return me.ETATS[v] || v;
                                }},
                            {text: 'Produits', dataIndex: 'nbComposants', width: 86, align: 'right'},
                            {text: 'Prix du kit', dataIndex: 'prixKit', width: 96, align: 'right', renderer: fcfa},
                            {text: 'Disponibles', dataIndex: 'disponible', width: 106, align: 'right'},
                            {text: 'Vendus', dataIndex: 'vendus', width: 74, align: 'right'}
                        ],
                        listeners: {itemclick: function (g, rec) {
                                me.ouvrirKit(rec.get('id'));
                            }}
                    }, {
                        xtype: 'panel', itemId: 'kitFiche', flex: 2, minWidth: 470, title: 'Fiche du kit', bodyPadding: 6,
                        layout: {type: 'vbox', align: 'stretch'},
                        items: [
                            {xtype: 'component', itemId: 'kitEtat', cls: 'kit-fiche-etat', html: 'Choisissez un kit, ou « Nouveau kit ».'},
                            /* retour du 06/12 (point 1) : code et nom sur une ligne, prix du kit dans la barre des onglets :
                               a 1280 x 600, les trois produits d'un kit tiennent entiers dans la grille */
                            {xtype: 'container', layout: 'hbox', margin: '0 0 4 0', items: [
                                    {xtype: 'textfield', itemId: 'kitCode', fieldLabel: 'Code à scanner', labelWidth: 95, width: 245,
                                        maxLength: 40, enforceMaxLength: true, fieldStyle: 'text-transform:uppercase'},
                                    {xtype: 'textfield', itemId: 'kitLibelle', fieldLabel: 'Nom', labelWidth: 34, flex: 1, minWidth: 150,
                                        margin: '0 0 0 8', maxLength: 150, enforceMaxLength: true}
                                ]},
                            {xtype: 'container', itemId: 'kitAjoutProduit', layout: 'hbox', margin: '2 0 4 0', items: [
                                    {xtype: 'combobox', itemId: 'kitProduit', fieldLabel: 'Ajouter', labelWidth: 95, flex: 1,
                                        store: me.produits, displayField: 'strNAME', valueField: 'lgFAMILLEID', queryParam: 'query',
                                        minChars: 2, typeAhead: false, hideTrigger: true, queryDelay: 300, pageSize: 15,
                                        emptyText: 'Nom ou CIP du produit',
                                        listConfig: {getInnerTpl: function () {
                                                return '<b>{intCIP}</b> {strNAME} <span style="color:#6b7280">({intPRICE} F, stock {intNUMBERAVAILABLE})</span>';
                                            }},
                                        listeners: {select: function (c, recs) {
                                                me.down('#kitQuantite').focus(true, 50);
                                            }, specialkey: function (f, e) {
                                                if (e.getKey() === e.ENTER && f.getValue()) {
                                                    me.down('#kitQuantite').focus(true, 50);
                                                }
                                            }}},
                                    {xtype: 'numberfield', itemId: 'kitQuantite', width: 70, margin: '0 0 0 4', minValue: 1, maxValue: 999,
                                        value: 1, allowDecimals: false, listeners: {specialkey: function (f, e) {
                                                if (e.getKey() === e.ENTER) {
                                                    me.ajouterComposant();
                                                }
                                            }}},
                                    {xtype: 'button', itemId: 'kitAjouter', text: 'Ajouter', margin: '0 0 0 4', cls: 'ordo-btn-primaire',
                                        handler: function () {
                                            me.ajouterComposant();
                                        }}
                                ]},
                            /* retour du 06/12 (point 1) : les produits et les versions etaient empiles ; a 1280 x 600,
                               « Versions » n'avait plus la place d'une ligne. Deux onglets, chacun sur toute la hauteur de
                               la fiche, le nombre de lignes dans le titre. */
                            {xtype: 'tabpanel', itemId: 'kitOngletsFiche', flex: 1, minHeight: 150, plain: true, margin: '2 0 0 0',
                                tabBar: {items: [{xtype: 'tbfill'}, {xtype: 'displayfield', itemId: 'kitPrix', fieldLabel: 'Prix du kit',
                                            labelWidth: 70, width: 175, margin: '4 6 0 0', value: '0'}]},
                                items: [
                            {xtype: 'grid', itemId: 'kitComposants', title: 'Produits du kit', store: me.composants,
                                emptyText: 'Aucun produit dans le kit.',
                                plugins: [Ext.create('Ext.grid.plugin.CellEditing', {clicksToEdit: 1, listeners: {
                                            beforeedit: function () {
                                                return me.modifiable();
                                            }, edit: function () {
                                                me.majPrix();
                                            }}})],
                                columns: [
                                    {text: 'CIP', dataIndex: 'cip', width: 75},
                                    {text: 'Produit', dataIndex: 'libelle', flex: 1},
                                    {text: 'Qté / kit', dataIndex: 'quantite', width: 80, align: 'right',
                                        editor: {xtype: 'numberfield', minValue: 1, maxValue: 999, allowDecimals: false, allowBlank: false}},
                                    {text: 'Prix', dataIndex: 'prixUnitaire', width: 65, align: 'right', renderer: fcfa},
                                    {text: 'Stock', dataIndex: 'stock', width: 66, align: 'right'},
                                    {xtype: 'actioncolumn', itemId: 'kitRetirer', width: 28, align: 'center',
                                        items: [{iconCls: 'icon-clear-group', tooltip: 'Retirer ce produit du kit',
                                                isDisabled: function () {
                                                    return !me.modifiable();
                                                },
                                                handler: function (g, i) {
                                                    me.composants.removeAt(i);
                                                    me.majPrix();
                                                }}]}
                                ]},
                            {xtype: 'grid', itemId: 'kitVersions', title: 'Versions', store: me.versions,
                                emptyText: 'Aucune version.', columns: [
                                    {text: 'Version', dataIndex: 'version', width: 78, align: 'center'},
                                    {text: 'État', dataIndex: 'statut', width: 75, renderer: function (v) {
                                            return me.ETATS[v] || v;
                                        }},
                                    {text: 'Créée le', dataIndex: 'creeLe', width: 110},
                                    {text: 'Par', dataIndex: 'creePar', flex: 1},
                                    {text: 'Vendus', dataIndex: 'vendus', width: 74, align: 'right'}
                                ],
                                listeners: {itemclick: function (g, rec) {
                                        if (me.kit && rec.get('id') !== me.kit.id) {
                                            me.ouvrirKit(rec.get('id'));
                                        }
                                    }}}
                                ]}
                        ],
                        dockedItems: [{xtype: 'toolbar', dock: 'bottom', itemId: 'kitBoutons', items: [
                                    {xtype: 'button', itemId: 'kitEnregistrer', text: 'Enregistrer', cls: 'ordo-btn-primaire', hidden: true,
                                        handler: function (b) {
                                            me.enregistrer(b);
                                        }},
                                    {xtype: 'button', itemId: 'kitActiver', text: 'Désactiver', hidden: true, handler: function (b) {
                                            me.activer(b);
                                        }},
                                    {xtype: 'button', itemId: 'kitSupprimer', text: 'Supprimer', hidden: true, handler: function (b) {
                                            me.supprimer(b);
                                        }},
                                    '->',
                                    {xtype: 'button', itemId: 'kitFermer', text: 'Fermer la fiche', handler: function () {
                                            me.viderFiche();
                                        }}
                                ]}]
                    }]
            }, {
                title: 'Achetés ensemble', itemId: 'kitOngletPaires', layout: 'fit',
                dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'kitBarrePaires', items: [
                            {xtype: 'datefield', itemId: 'kitPairesDu', fieldLabel: 'Du', labelWidth: 22, width: 135, format: 'd/m/Y', value: debutPaires, maxValue: aujourdhui},
                            {xtype: 'datefield', itemId: 'kitPairesAu', fieldLabel: 'au', labelWidth: 20, width: 133, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui,
                                plugins: [{ptype: 'champperiode', debut: 'kitPairesDu', declencher: 'kitPairesChercher', libelle: 'Période', largeur: 230}]},
                            {xtype: 'numberfield', itemId: 'kitPairesMinimum', fieldLabel: 'Tickets communs, au moins', labelWidth: 160, width: 215,
                                value: 3, minValue: 1, allowDecimals: false},
                            {xtype: 'button', itemId: 'kitPairesChercher', text: 'Rechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire',
                                handler: function () {
                                    me.paires.load();
                                }}
                        ]}],
                items: [{xtype: 'grid', itemId: 'kitPaires', store: me.paires, emptyText: 'Lancez la recherche : paires de produits achetés sur les mêmes tickets.',
                        columns: [
                            {text: 'CIP', dataIndex: 'cip1', width: 80},
                            {text: 'Produit', dataIndex: 'libelle1', flex: 1},
                            {text: 'CIP', dataIndex: 'cip2', width: 80},
                            {text: 'Acheté avec', dataIndex: 'libelle2', flex: 1},
                            {text: 'Tickets communs', dataIndex: 'tickets', width: 110, align: 'right'},
                            {xtype: 'actioncolumn', itemId: 'kitCreerDepuisPaire', text: 'Kit', width: 50, align: 'center',
                                items: [{iconCls: 'icon-add', tooltip: 'Créer le kit avec ces deux produits', isDisabled: function () {
                                            return !me.peutGerer;
                                        }, handler: function (g, i) {
                                            me.kitDepuisPaire(me.paires.getAt(i));
                                        }}]}
                        ]}]
            }, {
                title: 'État des ventes', itemId: 'kitOngletVentes', layout: {type: 'vbox', align: 'stretch'},
                dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'kitBarreVentes', items: [
                            {xtype: 'datefield', itemId: 'kitVentesDu', fieldLabel: 'Du', labelWidth: 22, width: 135, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui},
                            {xtype: 'datefield', itemId: 'kitVentesAu', fieldLabel: 'au', labelWidth: 20, width: 133, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui,
                                plugins: [{ptype: 'champperiode', debut: 'kitVentesDu', declencher: 'kitVentesChercher', libelle: 'Période', largeur: 230}]},
                            {xtype: 'combobox', itemId: 'kitVentesStatut', width: 150, editable: false, queryMode: 'local', value: '',
                                store: [['', 'Vendus, annulés, remplacés'], ['VENDU', 'Vendus'], ['ANNULE', 'Annulés'], ['REMPLACE', 'Remplacés'],
                                    ['EN_COURS', 'En cours'], ['TOUS', 'Tous']]},
                            {xtype: 'textfield', itemId: 'kitVentesRecherche', emptyText: 'Kit, référence ou ticket', width: 170,
                                listeners: {specialkey: function (f, e) {
                                        if (e.getKey() === e.ENTER) {
                                            me.chargerVentes();
                                        }
                                    }}},
                            {xtype: 'button', itemId: 'kitVentesChercher', text: 'Rechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire',
                                handler: function () {
                                    me.chargerVentes();
                                }}
                        ]}, {xtype: 'component', dock: 'top', itemId: 'kitVentesTotaux', cls: 'kit-fiche-etat', padding: '2 8', html: ''}],
                items: [{xtype: 'grid', itemId: 'kitVentes', flex: 3, minHeight: 120, store: me.ventesKit,
                        emptyText: 'Aucun kit vendu sur la période.',
                        viewConfig: {getRowClass: function (r) {
                                return r.get('statut') === 'VENDU' ? '' : 'kit-ligne-inactive';
                            }},
                        columns: [
                            {text: 'Date', dataIndex: 'date', width: 112},
                            {text: 'Vente', dataIndex: 'venteRef', width: 105},
                            {text: 'Ticket', dataIndex: 'ticket', width: 70},
                            {text: 'Type', dataIndex: 'typeVente', width: 70},
                            {text: 'Kit', dataIndex: 'code', width: 95},
                            {text: 'Nom du kit', dataIndex: 'libelle', flex: 1, minWidth: 120},
                            {text: 'Vers.', dataIndex: 'version', width: 45, align: 'center'},
                            {text: 'Nombre', dataIndex: 'nombre', width: 60, align: 'right'},
                            {text: 'Montant', dataIndex: 'montant', width: 80, align: 'right', renderer: fcfa},
                            {text: 'État', dataIndex: 'statut', width: 80, renderer: function (v) {
                                    return me.ETATS_VENTE[v] || v;
                                }},
                            {text: 'Vendu par', dataIndex: 'venduPar', width: 120, renderer: function (v, m, r) {
                                    return Ext.String.htmlEncode(v || r.get('ajoutePar'));
                                }},
                            {text: 'Annulé / remplacé', dataIndex: 'annulePar', width: 150, renderer: function (v, m, r) {
                                    return v ? Ext.String.htmlEncode(v + ', ' + r.get('annuleLe')) : '';
                                }},
                            {text: 'Vente liée', dataIndex: 'venteLieeRef', width: 105, renderer: function (v, m, r) {
                                    return Ext.String.htmlEncode(v || (r.get('origineRef') ? 'copie de ' + r.get('origineRef') : ''));
                                }}
                        ],
                        bbar: {xtype: 'pagingtoolbar', itemId: 'kitVentesPages', store: me.ventesKit, displayInfo: true,
                            displayMsg: 'Kits {0} - {1} sur {2}', emptyMsg: 'Aucun kit'},
                        listeners: {itemclick: function (g, rec) {
                                me.ouvrirVenteKit(rec.get('id'));
                            }}
                    }, {xtype: 'grid', itemId: 'kitVenteParts', flex: 2, minHeight: 110, store: me.partsKit,
                        emptyText: 'Aucun produit.',
                        dockedItems: [{xtype: 'component', dock: 'top', itemId: 'kitVenteDetail', cls: 'kit-fiche-etat', padding: '2 8',
                                html: 'Cliquez sur un kit pour voir ses produits.'}],
                        columns: [
                            {text: 'CIP', dataIndex: 'cip', width: 80},
                            {text: 'Produit', dataIndex: 'libelle', flex: 1},
                            {text: 'Qté du kit', dataIndex: 'quantite', width: 80, align: 'right'},
                            {text: 'Prix unitaire', dataIndex: 'prixUnitaire', width: 90, align: 'right', renderer: fcfa},
                            {text: 'Montant', dataIndex: 'montant', width: 90, align: 'right', renderer: fcfa},
                            {text: 'Qté de la ligne', dataIndex: 'quantiteLigne', width: 100, align: 'right', renderer: function (v) {
                                    return v === null || v === undefined ? '' : v;
                                }}
                        ]}]
            }];
        me.callParent(arguments);
        me.composants.on('datachanged', me.majTitresOnglets, me);
        me.versions.on('datachanged', me.majTitresOnglets, me);
        me.on('afterrender', function () {
            me.chargerListe();
            me.viderFiche();
        });
    },

    /** Onglet « Produits du kit » de la fiche au premier plan (nouveau kit, produit ajoute). */
    montrerProduits: function () {
        var o = this.down('#kitOngletsFiche');
        if (o) {
            o.setActiveTab(this.down('#kitComposants'));
        }
    },

    /** Titres des onglets de la fiche : « Produits du kit (3) », « Versions (2) ». */
    majTitresOnglets: function () {
        var me = this, p = me.down('#kitComposants'), v = me.down('#kitVersions');
        if (p) {
            p.setTitle('Produits du kit (' + me.composants.getCount() + ')');
        }
        if (v) {
            v.setTitle('Versions (' + me.versions.getCount() + ')');
        }
    },

    /** Montant en F CFA, milliers separes par une espace quelle que soit la langue du poste (« 66 230 »). */
    fcfa: function (v) {
        return String(Math.round(Number(v) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    },

    chargerVentes: function () {
        this.ventesKit.loadPage(1);
    },

    ouvrirVenteKit: function (id) {
        var me = this;
        Ext.Ajax.request({url: '../api/v1/kits/ventes/' + encodeURIComponent(id), method: 'GET', success: function (r) {
                var o = Ext.decode(r.responseText, true) || {}, k = o.data, h = Ext.String.htmlEncode;
                if (!o.success || !k) {
                    me.toast(o.msg || 'Kit vendu introuvable.', true);
                    return;
                }
                me.partsKit.loadData(k.parts || []);
                me.down('#kitVenteDetail').update('<b>' + h(k.code) + '</b> ' + h(k.libelle) + ', version ' + k.version + ' : '
                        + k.nombre + ' kit(s), ' + (me.ETATS_VENTE[k.statut] || k.statut).toLowerCase() + '. Vente ' + h(k.venteRef)
                        + (k.ticket ? ' (ticket ' + h(k.ticket) + ')' : '') + ', ' + h(k.typeVente) + '. Ajouté par ' + h(k.ajoutePar)
                        + ' le ' + k.ajouteLe + (k.venduLe ? ' ; vendu par ' + h(k.venduPar) + ' le ' + k.venduLe : '')
                        + (k.annuleLe ? ' ; ' + (k.statut === 'REMPLACE' ? 'remplacé' : 'annulé') + ' par ' + h(k.annulePar) + ' le ' + k.annuleLe
                                + (k.venteLieeRef ? ' (vente ' + h(k.venteLieeRef) + ')' : '') : '')
                        + (k.origineRef ? ' ; copie de la vente ' + h(k.origineRef) : '')
                        + '. Montant des parts : <b>' + me.fcfa(k.montantParts) + ' F</b>.');
            }});
    },

    toast: function (msg, alerte) {
        if (window.PrestigeToast) {
            PrestigeToast.afficher(msg, alerte ? {niveau: 'alerte'} : {});
        }
    },

    chargerListe: function (idAOuvrir) {
        var me = this;
        me.kits.getProxy().extraParams = {query: me.down('#kitRecherche').getValue() || '', archives: !!me.down('#kitArchives').getValue()};
        me.kits.load({callback: function () {
                if (idAOuvrir) {
                    me.ouvrirKit(idAOuvrir);
                }
            }});
    },

    /** Version en cours du kit (ni archivee ni supprimee). */
    enCours: function () {
        return !!this.kit && this.kit.statut !== 'ARCHIVE' && this.kit.statut !== 'SUPPRIME';
    },

    /**
     * La fiche se modifie : nouveau kit avec le droit de creer (P_KIT_GERER) ; kit existant, version en cours, avec le
     * droit de modifier (P_KIT_MODIFIER, retour du 06/12).
     */
    modifiable: function () {
        return this.kit ? this.peutModifier && this.enCours() : this.peutGerer;
    },

    majBoutons: function () {
        var me = this, k = me.kit, m = me.modifiable(), ouverte = me.ficheOuverte;
        me.down('#kitNouveau').setVisible(me.peutGerer);
        me.down('#kitEnregistrer').setVisible(m && ouverte);
        me.down('#kitActiver').setVisible((me.peutGerer || me.peutModifier) && me.enCours());
        me.down('#kitActiver').setText(k && k.statut === 'INACTIF' ? 'Activer' : 'Désactiver');
        /* retour du 06/12 : tout kit en cours se supprime avec P_KIT_MODIFIER ; deja vendu, il passe a l'etat
           « Supprimé » (ses ventes restent lisibles) */
        me.down('#kitSupprimer').setVisible(me.peutModifier && me.enCours());
        Ext.each(['#kitCode', '#kitLibelle'], function (s) {
            me.down(s).setReadOnly(!m || !ouverte);
        });
        me.down('#kitAjoutProduit').setVisible(m && ouverte);
    },

    majPrix: function () {
        var p = 0;
        this.composants.each(function (r) {
            p += (r.get('prixUnitaire') || 0) * (r.get('quantite') || 0);
        });
        this.down('#kitPrix').setValue(this.fcfa(p) + ' F');
    },

    viderFiche: function () {
        var me = this;
        me.kit = null;
        me.ficheOuverte = false;
        me.origine = 'MAIN';
        me.down('#kitCode').setValue('');
        me.down('#kitLibelle').setValue('');
        me.composants.removeAll();
        me.versions.removeAll();
        me.down('#kitEtat').update('Choisissez un kit, ou « Nouveau kit ».');
        me.majPrix();
        me.majBoutons();
    },

    nouveauKit: function (code, libelle, composants) {
        var me = this;
        me.viderFiche();
        me.ficheOuverte = true;
        me.down('#kitEtat').update('<b>Nouveau kit</b> : code à scanner, nom, puis les produits et leur quantité par kit.');
        me.down('#kitCode').setValue(code || '');
        me.down('#kitLibelle').setValue(libelle || '');
        if (composants) {
            me.composants.add(composants);
        }
        me.majPrix();
        me.majBoutons();
        me.montrerProduits();
        me.setActiveTab(me.down('#kitOngletKits'));
        me.down('#kitCode').focus(false, 100);
    },

    kitDepuisPaire: function (rec) {
        var me = this, compo = [];
        Ext.each([1, 2], function (n) {
            compo.push({produitId: rec.get('produit' + n + 'Id'), cip: rec.get('cip' + n), libelle: rec.get('libelle' + n), quantite: 1, prixUnitaire: 0, stock: 0});
        });
        me.nouveauKit('', (rec.get('libelle1') + ' + ' + rec.get('libelle2')).substring(0, 150), compo);
        me.origine = 'PAIRE';
        /* prix et stock des deux produits, relus du serveur */
        me.composants.each(function (r) {
            me.produits.getProxy().extraParams = {};
            Ext.Ajax.request({url: '../api/v1/vente/search', method: 'GET', params: {query: r.get('cip'), start: 0, limit: 5},
                success: function (resp) {
                    var o = Ext.decode(resp.responseText, true) || {}, t = Ext.Array.findBy(o.data || [], function (x) {
                        return x.lgFAMILLEID === r.get('produitId');
                    });
                    if (t) {
                        r.set({prixUnitaire: t.intPRICE, stock: t.intNUMBERAVAILABLE});
                        r.commit();
                        me.majPrix();
                    }
                }});
        });
        me.down('#kitEtat').update('<b>Nouveau kit</b> depuis « Achetés ensemble » : choisissez le code à scanner, vérifiez les quantités.');
    },

    ouvrirKit: function (id) {
        var me = this;
        Ext.Ajax.request({url: '../api/v1/kits/' + id, method: 'GET', success: function (r) {
                var o = Ext.decode(r.responseText, true) || {}, k = o.data;
                if (!o.success || !k) {
                    me.toast(o.msg || 'Kit introuvable.', true);
                    return;
                }
                me.kit = k;
                me.ficheOuverte = true;
                me.origine = k.origine;
                me.down('#kitCode').setValue(k.code);
                me.down('#kitLibelle').setValue(k.libelle);
                me.composants.loadData(k.composants);
                me.versions.loadData(k.versions || []);
                me.down('#kitEtat').update('<b>' + Ext.String.htmlEncode(k.code) + '</b>, version ' + k.version + ' : '
                        + (me.ETATS[k.statut] || k.statut) + '. Créée le ' + k.creeLe + (k.creePar ? ' par ' + Ext.String.htmlEncode(k.creePar) : '')
                        + (k.modifieLe ? ', modifiée le ' + k.modifieLe : '') + '. Disponibles : <b>' + k.disponible + '</b>, vendus : ' + k.vendus
                        + (k.statut === 'ARCHIVE' ? '. Version archivée : lecture seule.' : (k.statut === 'SUPPRIME' ? '. Kit supprimé : lecture seule.'
                                : (k.dejaUtilise && me.peutModifier ? '. Déjà vendu : « Enregistrer » crée une nouvelle version.' : ''))));
                me.majPrix();
                me.majBoutons();
            }});
    },

    ajouterComposant: function () {
        var me = this, c = me.down('#kitProduit'), q = me.down('#kitQuantite'), id = c.getValue(),
                rec = id ? c.findRecordByValue(id) : null, qte = q.getValue();
        if (!rec) {
            me.toast('Choisissez d\'abord un produit dans la liste.', true);
            c.focus();
            return;
        }
        if (!qte || qte < 1 || qte > 999) {
            me.toast('Quantité par kit : de 1 à 999.', true);
            q.focus(true);
            return;
        }
        var deja = me.composants.findRecord('produitId', id, 0, false, true, true);
        me.montrerProduits();
        if (deja) {
            deja.set('quantite', deja.get('quantite') + qte);
        } else {
            me.composants.add({produitId: id, cip: rec.get('intCIP'), libelle: rec.get('strNAME'), quantite: qte,
                prixUnitaire: rec.get('intPRICE'), stock: rec.get('intNUMBERAVAILABLE')});
        }
        c.clearValue();
        q.setValue(1);
        me.majPrix();
        c.focus(false, 50);
    },

    corps: function () {
        var me = this, compo = [];
        me.composants.each(function (r) {
            compo.push({produitId: r.get('produitId'), quantite: r.get('quantite')});
        });
        return {code: me.down('#kitCode').getValue(), libelle: me.down('#kitLibelle').getValue(), origine: me.origine || 'MAIN', composants: compo};
    },

    enregistrer: function (b) {
        var me = this, k = me.kit, envoyer = function () {
            b.disable();
            Ext.Ajax.request({url: '../api/v1/kits' + (k ? '/' + k.id : ''), method: k ? 'PUT' : 'POST', jsonData: me.corps(),
                callback: function (opt, ok, r) {
                    b.enable();
                    var o = Ext.decode(r.responseText, true) || {};
                    me.toast(o.msg || 'Erreur : le kit n\'a pas été enregistré.', !o.success);
                    if (o.success) {
                        me.chargerListe(o.id);
                    }
                }});
        };
        if (k && k.dejaUtilise) {
            me.confirmerDansBouton(b, 'Nouvelle version ?', envoyer);
        } else {
            envoyer();
        }
    },

    activer: function (b) {
        var me = this, k = me.kit, actif = k.statut === 'INACTIF', envoyer = function () {
            Ext.Ajax.request({url: '../api/v1/kits/' + k.id + '/activer?actif=' + actif, method: 'POST', jsonData: {},
                callback: function (opt, ok, r) {
                    var o = Ext.decode(r.responseText, true) || {};
                    me.toast(o.msg || 'Erreur.', !o.success);
                    me.chargerListe(k.id);
                }});
        };
        if (actif) {
            envoyer();
        } else {
            me.confirmerDansBouton(b, 'Désactiver ?', envoyer);
        }
    },

    supprimer: function (b) {
        var me = this, k = me.kit;
        me.confirmerDansBouton(b, 'Supprimer ?', function () {
            Ext.Ajax.request({url: '../api/v1/kits/' + k.id, method: 'DELETE', callback: function (opt, ok, r) {
                    var o = Ext.decode(r.responseText, true) || {};
                    me.toast(o.msg || 'Erreur.', !o.success);
                    if (o.success) {
                        me.viderFiche();
                        me.chargerListe();
                    }
                }});
        });
    },

    /** Premier clic : le bouton demande confirmation ; second clic dans les 6 s : l'action (pas de fenetre). */
    confirmerDansBouton: function (b, texteConfirmation, action) {
        var maintenant = Date.now();
        if (!b.arme) {
            b.arme = maintenant;
            b.texteNormal = b.texteNormal || b.getText();
            b.setText(texteConfirmation);
            if (window.PrestigeConfirmation) {
                PrestigeConfirmation.armer(b);
            }
            b.minuteur = setTimeout(function () {
                if (!b.isDestroyed) {
                    b.arme = false;
                    if (window.PrestigeConfirmation) {
                        PrestigeConfirmation.desarmer(b);
                    }
                    b.setText(b.texteNormal);
                }
            }, 6000);
            return;
        }
        if (maintenant - b.arme < 400) {
            return; /* un double-clic ne vaut pas confirmation */
        }
        clearTimeout(b.minuteur);
        b.arme = false;
        if (window.PrestigeConfirmation) {
            PrestigeConfirmation.desarmer(b);
        }
        b.setText(b.texteNormal);
        action();
    }
});
