/* global Ext */

Ext.define('testextjs.view.Dashboard.TableauPhama', {
    extend: 'Ext.tab.Panel',
    xtype: 'tableauPhama',
    requires: ['testextjs.view.commun.ChampPeriode', 'testextjs.view.Dashboard.EvolutionCa', 'testextjs.view.commun.BasculeUg'],
    /* menus par paire du 18/12 (decision du 19/12) : ce menu garde son chiffre, sans les produits cochés hors
       chiffre d'affaires du menu « produits » ; sa copie « tout compris » (fin du fichier) les compte */
    sansCoches: true,
    titreTableau: 'Tableau de Bord du Pharmacien',
    frame: true,
    width: '97%',
    height: 'auto',
    minHeight: 570,
    fullscreen: true,
    tabPosition: "top",
    initComponent: function () {
        let data = new Ext.data.Store({
            fields: [
                {
                    name: 'dateOperation',
                    type: 'string'
                },
                {
                    name: 'Total vente',
                    type: 'float'
                },
                {
                    name: 'Ca net',
                    type: 'float'
                },
                {
                    name: 'Remise',
                    type: 'float'
                },
                {
                    name: 'Comptant',
                    type: 'float'
                },
                {
                    name: 'Credit',
                    type: 'float'
                },
                {
                    name: 'Nbre Clients',
                    type: 'number'
                },
                {
                    name: 'LABOREX',
                    type: 'float'
                },
                {
                    name: 'DPCI',
                    type: 'float'
                },
                {
                    name: 'COPHARMED',
                    type: 'float'
                },
                {
                    name: 'TEDIS PHARMA',
                    type: 'float'
                },
                {
                    name: 'AUTRES',
                    type: 'float'
                },
                {
                    name: 'Achat net',
                    type: 'float'
                },
                {
                    name: 'AVOIR',
                    type: 'float'
                },
                {
                    name: 'RATIOVA',
                    type: 'float'
                },
                {
                    name: 'RATIOACHV',
                    type: 'float'
                }

            ],
            pageSize: 99999,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/tableau-board/tableau',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total',
                    metaProperty: 'metaData'
                },
                timeout: 2400000
            }
        });
        const me = this;
        Ext.applyIf(me, {
            dockedItems: [
                {
                    xtype: 'toolbar',
                    dock: 'top',
                    items: [
                        {
                            xtype: 'datefield',
                            fieldLabel: 'Du',
                            itemId: 'dtStart',
                            margin: '0 10 0 0',
                            submitFormat: 'Y-m-d',
                            flex: 0.6,
                            labelWidth: 20,
                            maxValue: new Date(),
                            value: new Date(),
                            format: 'd/m/Y'

                        }, {
                            xtype: 'datefield',
                            fieldLabel: 'Au',
                            itemId: 'dtEnd',
                            plugins: [{ptype: 'champperiode', debut: 'dtStart', declencher: 'rechercher', largeur: 205}], /* retour du 22/11 : un seul selecteur de periode, 205 px comme en facturation (cases Du / Au dans le calendrier) */
                            labelWidth: 20,
                            flex: 0.6,
                            maxValue: new Date(),
                            value: new Date(),
                            margin: '0 9 0 0',
                            submitFormat: 'Y-m-d',
                            format: 'd/m/Y'

                        },
                        {
                            xtype: 'checkbox',
                            boxLabel: 'Mensuel',
                            checked: false,
                            itemId: 'monthly'
                        },

                       
                        {
                            xtype: 'combo',
                            value: 'Ratio Ventes/Achats',
                            flex: 1.3,
                            itemId: 'comboRation',
                            labelWidth: 60,
                            fieldLabel: 'Filtrer par',
                            store: ['Ratio Vente/Achat', 'Ratio Achat/Vente']
                        }, {
                            text: 'rechercher',
                            tooltip: 'rechercher',
                            itemId: 'rechercher',
                            scope: this,
                            iconCls: 'searchicon'
                        }
                        , {
                            /* unites gratuites (20/12) : « UG déduites / comptées », visible si KEY_CHECK_UG = 1 */
                            xtype: 'basculeug'
                        }
                        , {
                            text: 'imprimer',
                            itemId: 'imprimer',
                            iconCls: 'printable',
                            tooltip: 'imprimer',
                            scope: this
                        }, {
                            text: 'Exporter en excel',
                            itemId: 'btnExcel',
                            scope: this
                        }, {
                            /* plan du 03/12, point 22 : courbe du CA de la semaine, calculee au clic seulement */
                            text: '&Eacute;volution du CA',
                            itemId: 'btnEvolutionCa',
                            iconCls: 'chart',
                            tooltip: 'CA net et clients par jour de la semaine, compar&eacute;s &agrave; la semaine pr&eacute;c&eacute;dente',
                            handler: function () {
                                Ext.create('testextjs.view.Dashboard.EvolutionCa', {sansCoches: me.sansCoches !== false}).show();
                            }
                        }
                    ]
                },
                {
                    xtype: 'toolbar',
                    dock: 'bottom',
                    items: [
                        {
                            xtype: 'displayfield',
                            flex: 1,
                            fieldLabel: 'CA NET',
                            labelWidth: 60,
                            itemId: 'montantNet',
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            value: 0

                        },
                        {
                            xtype: 'displayfield',
                            flex: 0.8,
                            fieldLabel: 'Remise',
                            labelWidth: 60,
                            itemId: 'montantRemise',
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            value: 0

                        },
                        {
                            xtype: 'displayfield',
                            flex: 1,
                            fieldLabel: 'ACHAT NET',
                            labelWidth: 80,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            itemId: 'montantAchat',
                            value: 0
                        },
                        {
                            xtype: 'displayfield',
                            flex: 0.6,
                            fieldLabel: 'N.CLTS',
                            labelWidth: 50,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            itemId: 'nbreClient',
                            value: 0
                        },
                        {
                            xtype: 'displayfield',
                            flex: 0.6,
                            fieldLabel: 'R V/A:',
                            labelWidth: 50,
                            fieldStyle: "color:blue;font-weight:800;",
                            itemId: 'ratioVA'

                        },
                        {
                            xtype: 'displayfield',
                            flex: 0.6,
                            fieldLabel: 'R A/V:',
                            labelWidth: 50,
                            fieldStyle: "color:blue;font-weight:800;",
                            itemId: 'ratioAV'

                        }
                    ]
                }

            ],
            items: [
                {
                    xtype: 'gridpanel',
                    title: me.titreTableau,
                    border: false,
                    features: [
                        {
                            ftype: 'summary'
                        }],
                    itemId: 'tableauBoardGrid',
                    store: data,
                    viewConfig: {
                        forceFit: true,
                        columnLines: true

                    },
                    columns: [

                        {
                            header: 'DATE',
                            dataIndex: 'dateOperation',
                            summaryType: "count",
                            summaryRenderer: function (value) {

                                if (value > 0) {
                                    return "<b><span style='color:blue;'>TOTAL: </span></b>";
                                } else {
                                    return '';
                                }
                            }

                        }, {
                            text: 'CHIFFRES D\'AFFAIRES',
                            columns: [
                                {
                                    header: 'COMPTANT ',
                                    dataIndex: 'Comptant',
                                    flex: 1,
                                    summaryType: "sum",
                                    xtype: 'numbercolumn',
                                    format: '0,000.',
                                    align: 'right',
                                    summaryRenderer: function (value) {
                                        if (value > 0) {
                                            return "<b><span style='color:blue;'>" + Ext.util.Format.number(value, '0,000') + "</span></b>";
                                        } else {
                                            return '';
                                        }
                                    }
                                }

                                ,
                                {
                                    text: 'CREDIT ',
                                    dataIndex: 'Credit',
                                    flex: 1,
                                    xtype: 'numbercolumn',
                                    summaryType: "sum",
                                    format: '0,000.',
                                    align: 'right',
                                    summaryRenderer: function (value) {
                                        if (value > 0) {
                                            return "<b><span style='color:blue;'>" + Ext.util.Format.number(value, '0,000') + "</span></b>";
                                        } else {
                                            return '';
                                        }
                                    }
                                }
                                , {
                                    text: 'REMISE',
                                    dataIndex: 'Remise',
                                    flex: 0.7,
                                    xtype: 'numbercolumn',
                                    summaryType: "sum",
                                    format: '0,000.',
                                    align: 'right',
                                    summaryRenderer: function (value) {
                                        if (value > 0) {
                                            return "<b><span style='color:blue;'>" + Ext.util.Format.number(value, '0,000') + "</span></b>";
                                        } else {
                                            return '';
                                        }
                                    }


                                },
                                {
                                    text: 'C.A Net  ',
                                    dataIndex: 'Ca net',
                                    summaryType: "sum",
                                    xtype: 'numbercolumn',
                                    format: '0,000.',
                                    flex: 1,
                                    align: 'right',
                                    summaryRenderer: function (value) {
                                        if (value > 0) {
                                            return "<b><span style='color:blue;'>" + Ext.util.Format.number(value, '0,000') + "</span></b>";
                                        } else {
                                            return '';
                                        }
                                    }

                                },
                                {
                                    text: 'N.CLIENTS',
                                    dataIndex: 'Nbre Clients',
                                    summaryType: "sum",
                                    align: 'right',
                                    xtype: 'numbercolumn',
                                    format: '0,000.',
                                    flex: 0.5,
                                    summaryRenderer: function (value) {
                                        if (value > 0) {
                                            return "<b><span style='color:blue;'>" + Ext.util.Format.number(value, '0,000') + "</span></b>";
                                        } else {
                                            return '';
                                        }
                                    }

                                }

                            ]}, {
                            text: 'ACHATS (A VENDRE)',
                            columns: [
                                {
                                    header: 'UBIPHARM ',
                                    dataIndex: 'LABOREX',
                                    flex: 1,
                                    summaryType: "sum",
                                    xtype: 'numbercolumn',
                                    format: '0,000.',
                                    align: 'right',

                                    summaryRenderer: function (value) {
                                        if (value > 0) {
                                            return "<b><span style='color:blue;'>" + Ext.util.Format.number(value, '0,000') + "</span></b>";
                                        } else {
                                            return '';
                                        }
                                    }
                                }

                                ,
                                {
                                    text: 'DPCI ',
                                    dataIndex: 'DPCI',
                                    flex: 1,
                                    align: 'right',
                                    summaryType: "sum",
                                    xtype: 'numbercolumn',
                                    format: '0,000.',
                                    summaryRenderer: function (value) {
                                        if (value > 0) {
                                            return "<b><span style='color:blue;'>" + Ext.util.Format.number(value, '0,000') + "</span></b>";
                                        } else {
                                            return '';
                                        }
                                    }
                                }
                                , {
                                    text: 'COPHARMED',
                                    dataIndex: 'COPHARMED',
                                    flex: 1,
                                    align: 'right',
                                    summaryType: "sum",
                                    xtype: 'numbercolumn',
                                    format: '0,000.',
                                    summaryRenderer: function (value) {
                                        if (value > 0) {
                                            return "<b><span style='color:blue;'>" + Ext.util.Format.number(value, '0,000') + "</span></b>";
                                        } else {
                                            return '';
                                        }
                                    }


                                },
                                {
                                    text: 'TEDIS PHARMA',
                                    dataIndex: 'TEDIS PHARMA',
                                    summaryType: "sum",
                                    align: 'right',
                                    xtype: 'numbercolumn',
                                    format: '0,000.',
                                    flex: 1,
                                    summaryRenderer: function (value) {
                                        if (value > 0) {
                                            return "<b><span style='color:blue;'>" + Ext.util.Format.number(value, '0,000') + "</span></b>";
                                        } else {
                                            return '';
                                        }
                                    }

                                },
                                {
                                    text: 'AUTRES',
                                    dataIndex: 'AUTRES',
                                    align: 'right',
                                    summaryType: "sum",
                                    xtype: 'numbercolumn',
                                    format: '0,000.',
                                    flex: 1,
                                    summaryRenderer: function (value) {
                                        if (value > 0) {
                                            return "<b><span style='color:blue;'>" + Ext.util.Format.number(value, '0,000') + "</span></b>";
                                        } else {
                                            return '';
                                        }
                                    }

                                },
                                {
                                    text: 'AVOIRS',
                                    dataIndex: 'AVOIR',
                                    summaryType: "sum",
                                    align: 'right',
                                    xtype: 'numbercolumn',
                                    format: '0,000.',
                                    flex: 0.5,
                                    summaryRenderer: function (value) {
                                        if (value > 0) {
                                            return "<b><span style='color:blue;'>" + amountformat(value) + "</span></b>";
                                        } else {
                                            return '';
                                        }
                                    }

                                },
                                {
                                    text: 'ACHATS Nets',
                                    dataIndex: 'Achat net',
                                    summaryType: "sum",
                                    align: 'right',
                                    xtype: 'numbercolumn',
                                    format: '0,000.',
                                    renderer: function (v) {
                                        if (v < 0) {
                                            var montant = v.toString();
                                            montant = Number(montant.substr(1));

                                            return "<span style='color:red;'>-" + amountformat(montant) + " </span>";
                                        } else {

                                            return amountformat(v);
                                        }

                                    },
                                    flex: 1,
                                    summaryRenderer: function (value) {
                                        if (value !== 0) {
                                            if (value > 0) {
                                                return "<b><span style='color:blue;'>" + amountformat(value) + "</span></b>";
                                            } else {
                                                var montant = value.toString();
                                                montant = Number(montant.substr(1));
                                                return "<b><span style='color:red;'>-" + amountformat(montant) + "</span></b>";
                                            }

                                        } else {
                                            return '';
                                        }
                                    }

                                },
                                {
                                    text: 'Ventes/Achats',
                                    dataIndex: 'RATIOVA',
                                    align: 'right',
                                    flex: 0.5


                                },
                                {
                                    text: 'Achats/Ventes',
                                    dataIndex: 'RATIOACHV',
                                    align: 'right',
                                    flex: 0.5


                                }
                            ]}


                    ],
                    selModel: {
                        selType: 'cellmodel'
                    },
                    bbar: {
                        xtype: 'pagingtoolbar',
                        store: data,
                        pageSize: 99999,
                        dock: 'bottom',
                        displayInfo: true

                    }
                },
                {
                    xtype: 'chart',
                    animate: true,
                    border: false,
                    title: 'Statistique  chiffre d\'affaires journalier',
                    style: 'background:#fff',
                    store: data,
                    legend: {
                        position: 'bottom'
                    },
                    axes: [{
                            type: 'Numeric',
                            grid: true,
                            position: 'left', // the axe position
                            fields: [
                                'Comptant',
                                'Credit',
                                'Ca net',
                                'Remise'


                            ],
                            title: 'Chiffre d\'affaires journamier',
                            minimum: 0
                        }, {
                            type: 'Category',
                            position: 'bottom',
                            fields: ['dateOperation'] // the mapping data for this axe
//                    title: 'Month of the Year'

                                    /* label: {display: 'insideStart',
                                     font: '10px Arial',
                                     rotate: {
                                     degrees:45
                                     }}*/
                        }],
                    series: [{
                            type: 'column',
                            axis: 'left',
                            xField: 'dateOperation',
                            yField: [
                                'Comptant',
                                'Credit',
                                'Ca net',
                                'Remise'



                            ],
                            style: {
                                opacity: 0.93
                            },
                            highlight: true,
                            tips: {
                                trackMouse: true,
                                style: 'font-size:11px;background: #fff;color: #6D6D6D;',
                                width: 180,
                                renderer: function (storeItem, item) {
                                    this.setTitle(storeItem.get('dateOperation') + ' </br> ' + item.yField + ': <span  style="color:blue;font-weight:600;">' + Ext.util.Format.number(storeItem.get(item.yField), '0,000') + "</span>"
                                            );
                                }

                            }
                        }]
                },

                {
                    xtype: 'chart',
                    animate: true,
                    border: false,
                    title: 'Statistique des achats par groupe grossiste',
                    style: 'background:#fff',
                    store: data,
                    legend: {
                        position: 'bottom'
                    }, axes: [{
                            type: 'Numeric',
                            grid: true,
                            position: 'left', // the axe position
                            fields: [
                                'LABOREX',
                                'DPCI',
                                'COPHARMED',
                                'TEDIS PHARMA',
                                'AUTRES',
                                'Achat net'
                            ],
                            title: 'Valeur achat pas groupe grossiste',
                            minimum: 0
                        }, {
                            type: 'Category',
                            position: 'bottom', // the axe position
                            fields: ['dateOperation'] // the mapping data for this axe

                        }],
                    series: [{
                            type: 'column',
                            axis: 'left',
                            xField: 'dateOperation',
                            yField: [
                                'LABOREX',
                                'DPCI',
                                'COPHARMED',
                                'TEDIS PHARMA',
                                'AUTRES',
                                'Achat net'

                            ],
                            style: {
                                opacity: 0.93
                            },
                            highlight: true,
                            tips: {
                                trackMouse: true,
                                style: 'font-size:11px;background: #fff;color: #6D6D6D;',
                                width: 180,
                                renderer: function (storeItem, item) {
                                    this.setTitle(storeItem.get('dateOperation') + ' </br> ' + item.yField + ': <span  style="color:blue;font-weight:600;">' + Ext.util.Format.number(storeItem.get(item.yField), '0,000') + "</span>"
                                            );
                                }

                            }
                        }]
                }
            ]

        });
        me.callParent(arguments);
    }
});

/* Menus par paire du 18/12 (decision du 19/12) : copie exacte de l'écran, « tout compris » : les produits cochés hors
   chiffre d'affaires (menu « produits ») y comptent. Seul le traitement de ces produits change. Déclarée dans
   correctifs-affichage.js. */
Ext.define('testextjs.view.Dashboard.TableauPhamaToutCompris', {
    extend: 'testextjs.view.Dashboard.TableauPhama',
    xtype: 'tableauPhamaToutCompris',
    titreTableau: 'Tableau de Bord du Pharmacien tout compris',
    sansCoches: false
});
