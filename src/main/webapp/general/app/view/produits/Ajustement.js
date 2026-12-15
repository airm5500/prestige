/* global Ext */

// Montant d'un ajustement : c'est un ECART, il peut donc etre negatif. Le signe est
// conserve et souligne par la couleur, sans quoi on lirait une valeur absolue trompeuse.
function montantAjustement(v) {
    var n = parseInt(v, 10);
    if (isNaN(n) || n === 0) {
        return '';
    }
    var texte = Ext.util.Format.number(n, '0,000');
    return '<span style="color:' + (n < 0 ? '#a8231c' : '#256b2a') + ';font-weight:bold;">'
            + (n > 0 ? '+' : '') + texte + '</span>';
}

Ext.define('testextjs.view.produits.Ajustement', {
    extend: 'Ext.panel.Panel',
    /* onglet "Gestion des ajustements" : le xtype ajustementmanager est
     * desormais porte par le conteneur a onglets AjustementTabPanel */
    xtype: 'ajustementgestion',
    requires: [
    ],

    frame: true,
    title: 'Gestion des ajustements',
    iconCls: 'icon-grid',
    width: '97%',
    height: 'auto',
    /* retours du 14/12, point 2 : 570 px de hauteur minimale poussaient la pagination (et ses boutons CSV / Excel)
       sous le bas d'un ecran de 600 px ; l'onglet suit la place du panneau central, la grille se resserre */
    minHeight: 320,
    cls: 'custompanel',
    layout: {
        type: 'fit'
//        align: 'stretch'
    },
    initComponent: function () {
        var typeAjustement = Ext.create('Ext.data.Store', {
            idProperty: 'id',
            fields:
                    [
                        {name: 'id',
                            type: 'number'

                        },

                        {name: 'libelle',
                            type: 'string'

                        }

                    ],
            autoLoad: false,
            pageSize: 9999,

            proxy: {
                type: 'ajax',
                url: '../api/v1/common/type-ajustements',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }

            }

        });
        var vente = Ext.create('Ext.data.Store', {
            model: 'testextjs.model.caisse.Ajustement',
            autoLoad: false,
            pageSize: 15,

            proxy: {
                type: 'ajax',
                url: '../api/v1/ajustement',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                },
                timeout: 2400000

            }
        });

        var me = this;
        /* plan du 08/12, point 10 : l'icone « Annuler » n'apparait qu'avec le droit P_ANNULER_AJUSTEMENT */
        me.droitsAnnulation = {};
        Ext.Ajax.request({url: '../api/v1/annulation-stock/droits', method: 'GET',
            success: function (r) {
                var o = Ext.decode(r.responseText, true) || {}, g = me.down('gridpanel');
                me.droitsAnnulation = o.success ? o : {};
                if (g && !g.isDestroyed && g.getView()) {
                    g.getView().refresh();
                }
            }});
        Ext.applyIf(me, {
            dockedItems: [

                /* retours du 14/12, point 2 : la barre unique debordait a droite sur un petit ecran (defilement
                   horizontal). Elle passe sur deux lignes : les actions (ajustements, suggestion, inventaire), puis la
                   recherche, les filtres et l'impression ; CSV et Excel vont dans la pagination, apres Actualiser.
                   Icones distinctes : rayon (etagere), reserve (carton), suggestion (panier), inventaire (liste cochee). */
                {
                    xtype: 'toolbar',
                    dock: 'top',
                    itemId: 'barreActionsAjustement',
                    items: [
                        {
                            text: 'Ajustement rayon',
                            scope: this,
                            itemId: 'addBtnRayon',
                            iconCls: 'ic-ajust-rayon',
                            tooltip: 'Corriger le stock du RAYON'
                        },
                        {
                            text: 'Ajustement reserve',
                            scope: this,
                            itemId: 'addBtnReserve',
                            iconCls: 'ic-ajust-reserve',
                            tooltip: 'Corriger le stock de la RESERVE'
                        },
                        '-', {
                            text: 'Suggestion',
                            itemId: 'creerSuggestion',
                            iconCls: 'ic-ajust-suggestion',
                            tooltip: 'Cr&eacute;er une suggestion avec les produits ajust&eacute;s sur la p&eacute;riode',
                            scope: this
                        }, {
                            text: 'Inventaire',
                            itemId: 'creerInventaire',
                            iconCls: 'ic-ajust-inventaire',
                            tooltip: 'Cr&eacute;er un inventaire avec les produits ajust&eacute;s sur la p&eacute;riode',
                            scope: this
                        }
                    ]
                },
                {
                    xtype: 'toolbar',
                    dock: 'top',
                    itemId: 'barreFiltresAjustement',
                    items: [
                        {
                            xtype: 'textfield',
                            itemId: 'query',
                            flex: 1,
                            height: 30,
                            enableKeyEvents: true,
                            emptyText: 'Recherche'
                        }, '-',
                         {
                            xtype: 'combobox',
                            flex: 1,
                            margin: '0 5 0 0',
                            labelWidth: 0,
                            itemId: 'typeAjustement',
                            store: typeAjustement,
                            pageSize: 999,
                            valueField: 'id',
                            displayField: 'libelle',
                            typeAhead: true,
                            queryMode: 'remote',
                            minChars: 2,
                            emptyText: 'Sélectionnez un motif'
                        },
                        
                         '-',
                        {
                            xtype: 'combobox',
                            itemId: 'zoneFiltre',
                            width: 150,
                            editable: false,
                            queryMode: 'local',
                            displayField: 'libelle',
                            valueField: 'valeur',
                            emptyText: 'Toutes les zones',
                            store: Ext.create('Ext.data.Store', {
                                fields: ['valeur', 'libelle'],
                                data: [
                                    {valeur: '', libelle: 'Toutes les zones'},
                                    {valeur: 'RAYON', libelle: 'Rayon'},
                                    {valeur: 'RESERVE', libelle: 'Reserve'}
                                ]
                            })
                        },
                        {
                            /* plan du 14/12, point 2 : ajustement saisi au menu ou MAJ rapide (mise en place) */
                            xtype: 'combobox',
                            itemId: 'natureFiltre',
                            width: 150,
                            editable: false,
                            queryMode: 'local',
                            displayField: 'libelle',
                            valueField: 'valeur',
                            emptyText: 'Tous les types',
                            store: Ext.create('Ext.data.Store', {
                                fields: ['valeur', 'libelle'],
                                data: [
                                    {valeur: '', libelle: 'Tous les types'},
                                    {valeur: 'AJUSTEMENT', libelle: 'Ajustement'},
                                    {valeur: 'MAJ_RAPIDE', libelle: 'MAJ rapide'}
                                ]
                            })
                        },
                         '-',
                        {
                            xtype: 'datefield',
                            fieldLabel: 'Du',
                            itemId: 'dtStart',
//                            height: 30,
                            labelWidth: 15,
                            flex: 1,
                            submitFormat: 'Y-m-d',
                            maxValue: new Date(),
                            format: 'd/m/Y',
                            value: new Date()

                        }, '-', {
                            xtype: 'datefield',
                            fieldLabel: 'Au',
                            itemId: 'dtEnd',
//                            height: 30,
                            labelWidth: 15,
                            flex: 1,
                            submitFormat: 'Y-m-d',
                            maxValue: new Date(),
                            format: 'd/m/Y',
                            value: new Date()

                        }, '-',
                        {
                            text: 'rechercher',
                            tooltip: 'rechercher',
                            itemId: 'rechercher',
                            scope: this,
                            iconCls: 'searchicon'
                        }
                         ,'-', {
                            text: 'Imprimer',
                            itemId: 'imprimer',
                            iconCls: 'printable',
                            tooltip: 'Imprimer',
                            scope: this
                        }
                    ]
                }

            ],
            items: [
                {
                    xtype: 'gridpanel',

                    store: vente,

                    viewConfig: {
                        forceFit: true,
                        columnLines: true,
//                        enableLocking: true,
                        collapsible: true,
                        enableColumnHide: false,
                        animCollapse: false
//                        emptyText: '<h1 style="margin:10px 10px 10px 30%;">Pas de donn&eacute;es</h1>'
                    },
                    columns: [

                        {
                            header: 'Libellé',
                            dataIndex: 'description',
                            flex: 1.5,
                            sortable: false,
                            menuDisabled: true,
                            /* plan du 08/12, point 10 : ajustement annule (barre, qui, quand, pourquoi) et annulation */
                            renderer: function (v, m, r) {
                                var t = Ext.String.htmlEncode(v || '');
                                if (r.get('annule')) {
                                    m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode('Annulé'
                                            + (r.get('annuleLe') ? ' le ' + r.get('annuleLe') : '') + (r.get('annulePar') ? ' par ' + r.get('annulePar') : '')
                                            + (r.get('motifAnnulation') ? ' : ' + r.get('motifAnnulation') : '') + ' · stock rendu')) + '"';
                                    return '<span class="ajustement-annule" style="text-decoration:line-through;color:#6b7785">' + t + '</span>'
                                            + ' <span style="color:#8a1c12;font-weight:600">Annulé</span>';
                                }
                                if (r.get('estAnnulation')) {
                                    return '<span class="ajustement-annulation" style="color:#8a1c12">' + t + '</span>';
                                }
                                return t;
                            }
                        }, {
                            header: 'Commentaire',
                            dataIndex: 'commentaire',
                            flex: 2,
                            sortable: false,
                            menuDisabled: true
                        },
                           
                        {
                            header: 'Opérateur',
                            dataIndex: 'userFullName',
                            flex: 1,
                            sortable: false,
                            menuDisabled: true
                        },

                        {
                            header: 'Type',
                            dataIndex: 'type',
                            flex: 0.6,
                            sortable: false,
                            menuDisabled: true,
                            align: 'center',
                            renderer: function (v) {
                                return v === 'MAJ_RAPIDE' ? 'MAJ rapide' : 'Ajustement';
                            }
                        },
                        {
                            header: 'Zone',
                            dataIndex: 'zone',
                            flex: 0.6,
                            sortable: false,
                            menuDisabled: true,
                            align: 'center',
                            renderer: function (v) {
                                var reserve = (v === 'RESERVE');
                                return '<span style="font-weight:bold;color:'
                                        + (reserve ? '#c26500' : '#256b2a') + ';">'
                                        + (reserve ? 'Reserve' : 'Rayon') + '</span>';
                            }
                        },
                        {
                            // Valorisation de l'ECART : negative quand l'ajustement retire du stock.
                            header: 'Valeur achat',
                            dataIndex: 'valeurAchat',
                            flex: 0.8,
                            sortable: false,
                            menuDisabled: true,
                            align: 'right',
                            renderer: function (v) {
                                return montantAjustement(v);
                            }
                        },
                        {
                            header: 'Valeur vente',
                            dataIndex: 'valeurVente',
                            flex: 0.8,
                            sortable: false,
                            menuDisabled: true,
                            align: 'right',
                            renderer: function (v) {
                                return montantAjustement(v);
                            }
                        },
                        {
                            header: 'Date',
                            dataIndex: 'dtUPDATED',
                            sortable: false,
                            menuDisabled: true,
                            flex: 0.6,
                            align: 'center'
                        }, {
                            header: 'Heure',
                            dataIndex: 'heure',
                            sortable: false,
                            menuDisabled: true,
                            flex: 0.6,
                            align: 'center'
                        }

                        , {
                            xtype: 'actioncolumn',
                            width: 30,
                            sortable: false,
                            menuDisabled: true,
                            items: [{
                                    icon: 'resources/images/icons/fam/inventaire.png',
                                    tooltip: '<div style=\'white-space:normal;width:230px;line-height:1.5\'>'
                                            + '<b>Inventaire de cet ajustement</b><br>Cree un inventaire portant sur '
                                            + 'les produits qui viennent d\'etre ajustes.</div>',
                                    menuDisabled: true,
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('inventaireAjustement', view, rowIndex, colIndex, item, e, record, row);
                                    }
                                }]
                        },
                        {
                            xtype: 'actioncolumn',
                            width: 30,
                            sortable: false,
                            menuDisabled: true,
                            items: [{
                                    icon: 'resources/images/icons/fam/fleche_orange_droite.svg',
                                    tooltip: '<div style=\'white-space:normal;width:230px;line-height:1.5\'>'
                                            + '<b>Suggestion de commande</b><br>Cree une suggestion de commande '
                                            + 'fournisseur avec les produits de cet ajustement.</div>',
                                    menuDisabled: true,
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('suggestionAjustement', view, rowIndex, colIndex, item, e, record, row);
                                    }
                                }]
                        },
                        {
                            xtype: 'actioncolumn',
                            width: 30,
                            sortable: false,
                            menuDisabled: true,

                            items: [{
                                    icon: 'resources/images/icons/fam/loupe.png',
                                    tooltip: 'Voir le detail de cet ajustement',
                                    menuDisabled: true,
//                                    scope: me,
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('toItem', view, rowIndex, colIndex, item, e, record, row);
                                    }

                                }]
                        },
                        {
                            xtype: 'actioncolumn',
                            width: 30,
                            sortable: false,
                            hidden: true,
                            menuDisabled: true,
                            items: [
                                {
                                    tooltip: 'Supprimer',
//                                    scope: this,
                                    getClass: function (value, metadata, record) {
                                        if (record.get('cancel')) {
                                            return 'x-hide-display';
                                        } else {
                                            return '';

                                        }
                                    }


                                }

                            ]
                        },

                        {
                            /* plan du 08/12, point 10 : annuler un ajustement cloture par le mouvement inverse */
                            xtype: 'actioncolumn',
                            width: 30,
                            sortable: false,
                            menuDisabled: true,
                            items: [
                                {
                                    icon: 'resources/images/icons/fam/annuler_mouvement.svg',
                                    tooltip: 'Annuler cet ajustement (mouvement inverse ; motif obligatoire)',
                                    getClass: function (value, metadata, record) {
                                        /* plan du 14/12, point 2 : une MAJ rapide s'annule depuis son propre ecran */
                                        return me.droitsAnnulation.ajustement && !record.get('annule') && !record.get('estAnnulation')
                                                && record.get('type') !== 'MAJ_RAPIDE'
                                                ? 'ajustement-annuler' : 'x-hide-display';
                                    },
                                    handler: function (view, rowIndex, colIndex, item, e, record) {
                                        me.annuler(view, record, e);
                                    }
                                }
                            ]
                        },
                        {
                            xtype: 'actioncolumn',
                            width: 30,
                            sortable: false,
                            menuDisabled: true,
                            items: [
                                {
                                    icon: 'resources/images/icons/fam/printer.png',
                                    tooltip: 'Imprimer une fiche de cet ajustement',
//                                    scope: this,
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('print', view, rowIndex, colIndex, item, e, record, row);
                                    }


                                }
                            ]
                        }
                    ],
                    selModel: {
                        selType: 'cellmodel'

                    },
                    bbar: {
                        xtype: 'pagingtoolbar',
                        store: vente,
                        dock: 'bottom',
                        displayInfo: true,
                        /* retours du 14/12, point 2 : exports au centre de la pagination, juste apres Actualiser */
                        items: ['-', {
                                text: 'CSV',
                                itemId: 'exportCsv',
                                iconCls: 'export_csv_icon',
                                tooltip: 'Exporter en CSV la liste des produits ajust&eacute;s sur la p&eacute;riode',
                                scope: this
                            }, {
                                text: 'Excel',
                                itemId: 'exportExcel',
                                iconCls: 'export_excel_icon',
                                tooltip: 'Exporter en Excel la liste des produits ajust&eacute;s sur la p&eacute;riode',
                                scope: this
                            }]
                    }
                }]

        });
        me.callParent(arguments);
    },
    /* plan du 08/12, point 10 : motif choisi puis confirme dans le menu (pas de fenetre), une seule requete */
    annuler: function (view, rec, e) {
        var me = this;
        if (!rec || rec.get('annule') || rec.get('estAnnulation') || rec.prestigeEnCours) {
            return;
        }
        PrestigeMotifVente.choisir(e && e.getTarget ? e.getTarget() : null, {url: '../api/v1/annulation-stock/motifs',
            titre: 'Annuler l\'ajustement : motif', confirmer: 'Annuler l\'ajustement'}, function (motif) {
            if (rec.prestigeEnCours) {
                return;
            }
            rec.prestigeEnCours = true;
            Ext.Ajax.request({
                url: '../api/v1/annulation-stock/ajustement/' + encodeURIComponent(rec.get('lgAJUSTEMENTID')),
                method: 'POST',
                jsonData: {motifId: motif.motifId, commentaire: motif.commentaire},
                callback: function (opt, ok, reponse) {
                    var o = Ext.decode(reponse.responseText, true) || {};
                    rec.prestigeEnCours = false;
                    PrestigeToast.afficher(o.msg || (reponse.status === 403 ? 'Droit insuffisant.' : 'Échec : réessayez.'),
                            {niveau: o.success ? 'ok' : 'erreur', multiligne: true});
                    if (o.success && !view.isDestroyed) {
                        view.getStore().reload();
                    }
                }
            });
        });
    }
});


