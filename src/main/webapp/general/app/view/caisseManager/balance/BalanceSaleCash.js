
/* global Ext */
Ext.define('testextjs.view.caisseManager.balance.BalanceSaleCash', {
    extend: 'Ext.panel.Panel',
    xtype: 'balancesalecahs',
    requires: ['testextjs.view.commun.ChampPeriode', 'testextjs.view.commun.BasculeUg'],
    frame: true,
    title: 'Balance Vente/Caisse',
    /* menus par paire du 18/12 (decision du 19/12) : ce menu garde son chiffre, sans les produits cochés hors
       chiffre d'affaires du menu « produits » ; sa copie « tout compris » (fin du fichier) les compte */
    sansCoches: true,
    width: '97%',
    height: 500,
    minHeight: 500,

    cls: 'custompanel',
    layout: {
        type: 'fit',
//        align: 'stretch',
        padding: 10
    },
    initComponent: function () {
        var me = this;
        /*
         * L'analyse comparative du second onglet. Une ligne par periode : les trois derniers mois
         * revolus, plus le mois en cours rappele et marque.
         */
        var analyseStore = Ext.create('Ext.data.Store', {
            fields: ['cle', 'libelle', 'debut', 'fin', {name: 'enCours', type: 'boolean'},
                {name: 'nbreVente', type: 'int'}, {name: 'montantTTC', type: 'int'},
                {name: 'montantRemise', type: 'int'}, {name: 'montantNet', type: 'int'},
                {name: 'montantAchat', type: 'int'}, {name: 'marge', type: 'int'},
                {name: 'panierMoyen', type: 'int'}, {name: 'montantEsp', type: 'int'},
                {name: 'montantCB', type: 'int'}, {name: 'montantCheque', type: 'int'},
                {name: 'montantVirement', type: 'int'}, {name: 'montantMobilePayment', type: 'int'},
                {name: 'montantPointsFidelite', type: 'int'},
                {name: 'montantTicketMonnaieUtilise', type: 'int'},
                {name: 'montantTp', type: 'int'}, {name: 'montantDiff', type: 'int'},
                {name: 'ecart', type: 'int', useNull: true},
                {name: 'ecartPourcentage', type: 'float', useNull: true},
                // Retour des tests du 09/09 : taux d'evolution par indicateur, montants par mode.
                {name: 'evolutions', type: 'auto'}, {name: 'parModes', type: 'auto'},
                {name: 'montantMobile', type: 'int'}]
        });
        var store = Ext.create('Ext.data.Store', {
            fields:
                    [
                        {name: 'typeVente',
                            type: 'string'

                        },
                        {name: 'nbreVente',
                            type: 'number'

                        },
                        {name: 'montantDiff',
                            type: 'number'

                        },
                        {name: 'montantTp',
                            type: 'number'

                        },
                        {name: 'montantCB',
                            type: 'number'

                        },
                        {name: 'MontantVirement',
                            type: 'number'

                        },
                        {name: 'montantCheque',
                            type: 'number'

                        },
                        {name: 'montantEsp',
                            type: 'number'

                        },
                        {name: 'panierMoyen',
                            type: 'number'

                        },
                        {name: 'pourcentage',
                            type: 'number'

                        },

                        {name: 'montantTTC',
                            type: 'number'

                        },
                        {name: 'montantNet',
                            type: 'number'

                        },
                        {name: 'montantRemise',
                            type: 'number'

                        },
                        {name: 'montantMobilePayment',
                            type: 'number'

                        },
                        {name: 'montantPointsFidelite', type: 'number'},
                        {name: 'montantTicketMonnaieUtilise', type: 'number'}
                    ],
            autoLoad: false,
            pageSize: 2,

            proxy: {
                type: 'ajax',
                url: '../api/v1/balance/balancesalecash',
                extraParams: {sansCoches: me.sansCoches !== false},
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total',
                    metaProperty: 'metaData'
                },
                timeout: 2400000

            }
        });
        var me = this;
        // Retour des tests du 09/09 : les trois barres du bas (l'affichage historique) restent, pour
        // comparer avec la presentation modernisee de l'onglet Balance ; elles sont masquees sur les
        // onglets d'analyse, qui n'en ont pas besoin.
        // Retour des tests du 09/09 : la nouvelle presentation est validee. L'ancienne presentation
        // complete (grille historique et ses trois barres de resume) est conservee dans un onglet
        // cache « Balance (ancienne) », affiche seulement avec le privilege
        // P_BALANCE_ANCIENNE_PRESENTATION, pour depanner en cas de doute sur un chiffre.
        me.storeAncienne = Ext.create('Ext.data.Store', {
            fields: store.model.prototype.fields.getRange().map(function (f) {
                return {name: f.name, type: f.type.type};
            }),
            autoLoad: false,
            pageSize: 2,
            proxy: {
                type: 'ajax',
                url: '../api/v1/balance/balancesalecash',
                extraParams: {sansCoches: me.sansCoches !== false},
                reader: {type: 'json', root: 'data', totalProperty: 'total', metaProperty: 'metaData'},
                timeout: 2400000
            }
        });
        me.barresAnciennes = [
                {
                    xtype: 'toolbar',
                    dock: 'bottom',
                    itemId: 'recapBas1',
                    items: [
                        {
                            xtype: 'displayfield',
                            flex: 1,
                            fieldLabel: 'MONTANT VENTE',
                            labelWidth: 120,
                            itemId: 'montantTTC',
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            value: 0

                        },
                        {
                            xtype: 'displayfield',
                            flex: 1,
                            fieldLabel: 'MONTANT ACHAT',
                            labelWidth: 120,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            itemId: 'montantAchat',
                            value: 0
                        },
                        {
                            xtype: 'displayfield',
                            flex: 0.7,
                            fieldLabel: 'MARGE:',
                            labelWidth: 55,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            itemId: 'marge',
                            value: 0
                        },
                        {
                            xtype: 'displayfield',
                            flex: 0.7,
                            fieldLabel: 'RATIO V/A:',
                            labelWidth: 100,
                            fieldStyle: "color:blue;font-weight:800;",
                            itemId: 'ratioVA'

                        }
                    ]
                },

                {
                    xtype: "toolbar",
                    dock: 'bottom',
                    itemId: 'recapBas2',
                    items: [
                        {
                            xtype: 'displayfield',

                            flex: 0.7,
                            fieldLabel: 'FOND.CAISSE',
                            labelWidth: 100,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            itemId: 'fondCaisse',
                            value: 0

                        }, {
                            xtype: 'displayfield',

                            flex: 0.7,
                            fieldLabel: 'REGL.DIFFERE',
                            labelWidth: 100,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            itemId: 'montantRegDiff',
                            fieldStyle: "color:blue;font-weight:800;",
                            value: 0

                        },
                        {
                            xtype: 'displayfield',

                            flex: 0.7,
                            fieldLabel: 'MOBILE',
                            labelWidth: 100,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            itemId: 'montantMobilePayment',
                            fieldStyle: "color:blue;font-weight:800;",
                            value: 0

                        },
                        {
                            xtype: 'displayfield',
                            flex: 0.7,
                            fieldLabel: 'PTS FIDELITE',
                            labelWidth: 100,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            itemId: 'montantPointsFidelite',
                            fieldStyle: "color:blue;font-weight:800;",
                            value: 0
                        },
                        {
                            /* lot 6 : part reglee par ticket monnaie, affichee seulement quand la periode en a */
                            xtype: 'displayfield',
                            flex: 0.7,
                            fieldLabel: 'TICKET MONNAIE',
                            labelWidth: 110,
                            hidden: true,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            itemId: 'montantTicketMonnaieUtilise',
                            fieldStyle: "color:blue;font-weight:800;",
                            value: 0
                        },

                        {
                            xtype: 'displayfield',

                            flex: 0.7,
                            fieldLabel: 'REGL.TPAYANT:',
                            labelWidth: 100,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            itemId: 'montantRegleTp',
                            fieldStyle: "color:blue;font-weight:800;",
                            value: 0

                        },
                        {
                            xtype: 'displayfield',

                            flex: 0.7,
                            fieldLabel: 'SORTIE:',
                            labelWidth: 60,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            itemId: 'montantSortie',
                            fieldStyle: "color:red;font-weight:800;",
                            value: 0

                        },
                        {
                            xtype: 'displayfield',

                            flex: 0.7,
                            fieldLabel: 'ENTREE',
                            labelWidth: 60,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            itemId: 'montantEntre',
                            fieldStyle: "color:green;font-weight:800;",
                            value: 0

                        }

                    ]
                },

                {
                    xtype: 'toolbar',
                    dock: 'bottom',
                    itemId: 'recapBas3',
                    items: [
                        {
                            xtype: 'displayfield',
                            flex: 1,
                            fieldLabel: 'ESPECES',
                            labelWidth: 70,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            itemId: 'montantEsp',
                            value: 0

                        },
                        {
                            xtype: 'displayfield',
                            flex: 1,
                            fieldLabel: 'PANIER M',
                            labelWidth: 70,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            itemId: 'panierMoyen',
                            value: 0
                        },
                        {
                            xtype: 'displayfield',
                            flex: 0.7,
                            fieldLabel: 'NB.VENTE',
                            labelWidth: 70,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            itemId: 'nbreVente',
                            value: 0
                        },
                        {
                            xtype: 'displayfield',
                            flex: 0.7,
                            fieldLabel: 'CHEQUE',
                            labelWidth: 60,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            id: 'montantCheque',
                            value: 0
                        }, {
                            xtype: 'displayfield',
                            flex: 0.7,
                            fieldLabel: 'VIREMENT',
                            labelWidth: 70,
                            renderer: function (v) {
                                return Ext.util.Format.number(v, '0,000.');
                            },
                            fieldStyle: "color:blue;font-weight:800;",
                            id: 'montantVirement',
                            value: 0
                        }
                    ]
                }

        ];
        Ext.applyIf(me, {
            items: [{
                    xtype: 'tabpanel',
                    itemId: 'ongletsBalance',
                    items: [me.ongletBalance(store), me.ongletAnalyse(analyseStore), me.ongletModes(), me.ongletPanier(),
                        me.ongletAncienne(me.storeAncienne)]
                }]
        });
        this.callParent();
    },

    /* ------------------------------------------------------------------ outils communs */

    /**
     * Les choix de periode, lus dans resources/js/selecteur-periodes.js (le fichier de configuration
     * demande) ; a defaut, la liste standard. Chaque onglet d'analyse porte son propre selecteur.
     */
    choixPeriodes: function () {
        return (window.PrestigeAnalyse && window.PrestigeAnalyse.CHOIX) || [
            {id: 'TROIS_SEMAINES', libelle: '3 derni\u00e8res semaines'}, {id: 'TROIS_MOIS', libelle: '3 derniers mois'},
            {id: 'SIX_MOIS', libelle: '6 derniers mois'}, {id: 'TROIS_ANS', libelle: '3 derni\u00e8res ann\u00e9es'},
            {id: 'LIBRE', libelle: 'P\u00e9riode libre'}];
    },

    /** Les champs de recherche d'un onglet : dates (et selecteur de periode pour les onglets d'analyse). */
    barreRecherche: function (suffixe, avecPeriode, boutons) {
        var me = this;
        var items = [];
        if (avecPeriode) {
            items.push({
                xtype: 'combobox',
                // L'onglet Analyse garde l'identifiant historique « typePeriode » : c'est lui que le
                // fichier selecteur-periodes.js cherche pour ne pas poser un second selecteur.
                itemId: suffixe === 'Analyse' ? 'typePeriode' : 'typePeriode' + suffixe,
                fieldLabel: 'P\u00e9riode',
                labelWidth: 50,
                width: 210,
                margin: '0 6 0 0',
                store: Ext.create('Ext.data.Store', {fields: ['id', 'libelle'], data: me.choixPeriodes()}),
                valueField: 'id',
                displayField: 'libelle',
                queryMode: 'local',
                editable: false,
                // Retours des tests 4 : les 3 dernieres semaines a l'ouverture, pas les 3 derniers mois.
                value: 'TROIS_SEMAINES',
                listeners: {
                    /* demande du 29/11 : le serveur ne lit les dates qu'en « Période libre » ; le champ des dates
                       n'apparait donc qu'avec elle, comme dans « CA par emplacement et famille » */
                    change: function (combo, valeur) {
                        var fin = combo.up('toolbar').down('#dtEnd' + suffixe);
                        if (fin && fin.champPeriode) {
                            fin.champPeriode.setVisible(valeur === 'LIBRE');
                        }
                    }
                }
            });
        }
        items.push({
            xtype: 'datefield', fieldLabel: 'Du', itemId: 'dtStart' + suffixe, labelWidth: 20, flex: 1, hidden: avecPeriode,
            submitFormat: 'Y-m-d', maxValue: new Date(), format: 'd/m/Y', value: new Date()
        }, {
            xtype: 'datefield', fieldLabel: 'Au', itemId: 'dtEnd' + suffixe, labelWidth: 20, flex: 1, hidden: avecPeriode,
            submitFormat: 'Y-m-d', maxValue: new Date(), format: 'd/m/Y', value: new Date(),
            /* plan du 21/11, point 7.2 : un seul selecteur de periode ; demande du 29/11 : sur tous les onglets (les
               onglets d'analyse ont deja un choix « Période » : le champ des dates s'y appelle « Du / Au ») */
            plugins: [{ptype: 'champperiode', debut: 'dtStart' + suffixe, declencher: 'rechercher' + suffixe,
                    libelle: avecPeriode ? 'Du / Au' : 'Période'}]
        }, {
            text: 'rechercher', tooltip: 'rechercher', itemId: 'rechercher' + suffixe, iconCls: 'searchicon'
        });
        return {xtype: 'toolbar', dock: 'top', items: items.concat(boutons || [])};
    },

    /* ------------------------------------------------------------------ onglet Balance */

    /**
     * L'onglet Balance : la grille historique (affichee en entier, sans pagination : deux lignes,
     * COMPTANT et CREDIT), puis la meme balance presentee comme le document du milieu, puis la
     * ventilation (clients et ventes, part dans le CA, caisse, TVA).
     */
    ongletBalance: function (store) {
        var me = this;
        return {
            title: 'Balance',
            xtype: 'panel',
            itemId: 'ongletBalance',
            layout: {type: 'vbox', align: 'stretch'},
            border: false,
            dockedItems: [me.barreRecherche('', false, [{
                        /* unites gratuites (20/12) : « UG déduites / comptées », visible si KEY_CHECK_UG = 1 */
                        xtype: 'basculeug'
                    }, {
                        text: 'imprimer', itemId: 'imprimer', iconCls: 'printable',
                        tooltip: 'Imprimer la balance vente/caisse (nouvelle pr&eacute;sentation)'
                    }])],
            items: [{
                    // La grille sert de porteur au magasin (chargement, resume) : elle n'est plus
                    // affichee, la synthese en tient lieu.
                    xtype: 'gridpanel',
                    itemId: 'balanceGrid',
                    store: store,
                    hidden: true,
                    height: 0,
                    columns: [{header: 'Type vente', dataIndex: 'typeVente'}]
                }, me.panneauVentilation()]
        };
    },

    /**
     * L'ancienne presentation complete, conservee telle quelle dans un onglet cache : sa propre
     * recherche, la grille historique et ses trois barres de resume, son edition historique.
     */
    ongletAncienne: function (store) {
        var me = this;
        var montant = function (entete, champ, flex) {
            return {header: entete, dataIndex: champ, flex: flex || 1, align: 'right', xtype: 'numbercolumn', format: '0,000.'};
        };
        return {
            title: 'Balance (ancienne)',
            xtype: 'panel',
            itemId: 'ongletBalanceAncienne',
            hidden: true,
            layout: 'fit',
            border: false,
            dockedItems: [me.barreRecherche('Ancienne', false, [{
                        text: 'imprimer', itemId: 'imprimerAncienne', iconCls: 'printable',
                        tooltip: 'Imprimer la balance vente/caisse (ancien mod&egrave;le)'
                    }])].concat(me.barresAnciennes),
            items: [{
                    xtype: 'gridpanel',
                    itemId: 'balanceGridAncienne',
                    store: store,
                    viewConfig: {forceFit: true, columnLines: true},
                    columns: [
                        {header: 'Type vente', dataIndex: 'typeVente', flex: 0.7},
                        {header: 'Nbre Vente', dataIndex: 'nbreVente', flex: 0.6, align: 'right'},
                        {
                            text: 'Montant',
                            columns: [montant('Brut(TTC)', 'montantTTC'), montant('Remise', 'montantRemise', 0.7),
                                montant('Net(TTC)', 'montantNet'), {header: '%', dataIndex: 'pourcentage', flex: 0.4, align: 'right'}]
                        },
                        montant('Panier.M', 'panierMoyen', 0.7),
                        montant('Esp&egrave;ces', 'montantEsp'),
                        montant('Ch&egrave;ques', 'montantCheque', 0.8),
                        montant('Carte.Banc', 'montantCB', 0.8),
                        montant('Diff&eacute;r&eacute;', 'montantDiff', 0.8),
                        montant('P.Mobile', 'montantMobilePayment', 0.8),
                        montant('Pts fid&eacute;lit&eacute;', 'montantPointsFidelite', 0.8),
                        montant('Ticket monnaie', 'montantTicketMonnaieUtilise', 0.8),
                        montant('Tiers payant', 'montantTp', 0.8)
                    ],
                    selModel: {selType: 'cellmodel'},
                    bbar: {xtype: 'pagingtoolbar', store: store, dock: 'bottom', displayInfo: true}
                }]
        };
    },

    /**
     * Retour du 15/12 : dans le tableau du haut, la ligne CREDIT ne porte que la part des organismes (comme
     * l'indicateur CREDIT) ; la part du client, avec sa remise et ses encaissements, a sa propre ligne. Le total ne
     * change pas : chaque montant n'est compte qu'une fois.
     */
    lignesTableau: function (lignes, resume) {
        var sortie = [], ca = (resume && resume.montantNet) || 0, n = function (v) {
            return Number(v) || 0;
        };
        Ext.each(lignes || [], function (l) {
            if (l.typeVente !== 'VO') {
                sortie.push(l);
                return;
            }
            /* meme convention que le serveur : part rapportee a la valeur absolue du chiffre d'affaires */
            var tp = n(l.montantTp), partOrg = ca ? Math.round(tp * 100 / Math.abs(ca)) : 0;
            /* les parts font toujours 100 : celle des organismes ne depasse pas celle de la ligne, le client a le reste */
            if (ca > 0 && tp >= 0 && n(l.montantNet) >= tp) {
                partOrg = Math.min(partOrg, n(l.pourcentage));
            }
            sortie.push(Ext.apply({}, {montantTTC: tp, montantRemise: 0, montantNet: tp, pourcentage: partOrg,
                montantEsp: 0, montantCheque: 0, montantCB: 0, montantDiff: 0, montantMobilePayment: 0,
                montantPointsFidelite: 0, montantTicketMonnaieUtilise: 0}, l));
            var client = {typeVente: 'VO_CLIENT', partClient: true, nbreVente: null, panierMoyen: null, montantTp: null,
                montantTTC: n(l.montantTTC) - tp, montantRemise: n(l.montantRemise), montantNet: n(l.montantNet) - tp,
                pourcentage: n(l.pourcentage) - partOrg, montantEsp: n(l.montantEsp), montantCheque: n(l.montantCheque),
                montantCB: n(l.montantCB), montantDiff: n(l.montantDiff), montantMobilePayment: n(l.montantMobilePayment),
                montantPointsFidelite: n(l.montantPointsFidelite),
                montantTicketMonnaieUtilise: n(l.montantTicketMonnaieUtilise)};
            var vide = true;
            Ext.Object.each(client, function (k, v) {
                if (k !== 'pourcentage' && typeof v === 'number' && v !== 0) {
                    vide = false;
                }
            });
            if (!vide) {
                sortie.push(client);
            }
        });
        return sortie;
    },

    libelleTypeVente: function (v) {
        if (v === 'VNO') {
            return 'COMPTANT';
        }
        if (v === 'VO') {
            return 'CR\u00c9DIT';
        }
        return v;
    },

    /**
     * Le document de ventilation affiche sous la balance (retour du 09/09, point 4 ; retour des tests :
     * nombre de ventes et part par mode, libelle de la part tiers payant, repartition par taux de TVA).
     */
    panneauVentilation: function () {
        /* Retours des tests 3 : trois rangees, en-tetes de meme couleur, chiffres agrandis.
             1. Balance vente / caisse (COMPTANT, CREDIT, TOTAL)  |  Caisse
             2. Clients et ventes  |  Part dans le chiffre d'affaires  |  Repartition par taux de TVA
             3. Resume : douze indicateurs sur deux lignes de six.
           Tout vient de la meme reponse que la grille (lignes, resume, ventilation). */
        return {
            xtype: 'panel',
            itemId: 'ventilationBalance',
            flex: 1,
            autoScroll: true,
            border: false,
            bodyStyle: 'background:#f4f7fa;',
            tpl: new Ext.XTemplate(
                '<div class="ventilation-balance vb-v2">',
                // ---------------------------------------------------------------- rangee 1
                '<div class="vb-rangee">',
                '<div class="vb-col vb-large">',
                '<div class="vb-titre">Balance vente / caisse</div>',
                '<table class="vb-table">',
                '<tr><th></th><th>Ventes</th><th>Brut TTC</th><th>Remise</th><th>Net TTC</th><th>%</th><th>Panier</th>',
                '<th>Esp&egrave;ces</th><th>Ch&egrave;ques</th><th>Carte</th><th>Diff&eacute;r&eacute;</th><th>Mobile</th><th>Pts fid&eacute;lit&eacute;</th><th>Ticket monnaie</th><th>Tiers payant</th></tr>',
                '<tpl for="lignes">',
                '<tr{[values.partClient ? \' class="vb-operateur" data-vb="partClientHaut"\' : \'\']}><td class="vb-lib">{[this.type(values.typeVente)]}</td><td class="vb-n">{[this.nv(values.nbreVente)]}</td>',
                '<td class="vb-n">{[this.nv(values.montantTTC)]}</td><td class="vb-n">{[this.nv(values.montantRemise)]}</td>',
                '<td class="vb-n">{[this.nv(values.montantNet)]}</td><td class="vb-p">{[this.nv(values.pourcentage)]} %</td>',
                '<td class="vb-n">{[this.nv(values.panierMoyen)]}</td><td class="vb-n">{[this.nv(values.montantEsp)]}</td>',
                '<td class="vb-n">{[this.nv(values.montantCheque)]}</td><td class="vb-n">{[this.nv(values.montantCB)]}</td>',
                '<td class="vb-n">{[this.nv(values.montantDiff)]}</td><td class="vb-n">{[this.nv(values.montantMobilePayment)]}</td>',
                '<td class="vb-n">{[this.nv(values.montantPointsFidelite)]}</td>',
                '<td class="vb-n">{[this.nv(values.montantTicketMonnaieUtilise)]}</td>',
                '<td class="vb-n">{[this.nv(values.montantTp)]}</td></tr>',
                '</tpl>',
                '<tr class="vb-total"><td class="vb-lib">TOTAL</td><td class="vb-n">{[this.n(values.resume.nbreVente)]}</td>',
                '<td class="vb-n">{[this.n(values.resume.montantTTC)]}</td><td class="vb-n">{[this.n(values.resume.montantRemise)]}</td>',
                '<td class="vb-n">{[this.n(values.resume.montantNet)]}</td><td class="vb-p">100 %</td>',
                '<td class="vb-n">{[this.n(values.resume.panierMoyen)]}</td><td class="vb-n">{[this.n(values.resume.montantEsp)]}</td>',
                '<td class="vb-n">{[this.n(values.resume.montantCheque)]}</td><td class="vb-n">{[this.n(values.resume.montantCB)]}</td>',
                '<td class="vb-n">{[this.n(values.resume.montantDiff)]}</td><td class="vb-n">{[this.n(values.resume.montantMobilePayment)]}</td>',
                '<td class="vb-n">{[this.n(values.resume.montantPointsFidelite)]}</td>',
                '<td class="vb-n">{[this.n(values.resume.montantTicketMonnaieUtilise)]}</td>',
                '<td class="vb-n">{[this.n(values.resume.montantTp)]}</td></tr>',
                '</table>',
                '</div>',
                '<div class="vb-col">',
                '<div class="vb-titre">Caisse</div>',
                '<table class="vb-table">',
                '<tr><th></th><th>Nombre</th><th>Montant</th></tr>',
                '<tr><td class="vb-lib">Mouvements de caisse</td><td class="vb-n">{[this.n(values.v.caisse.mouvements.nombre)]}</td><td class="vb-n">{[this.n(values.v.caisse.mouvements.montant)]}</td></tr>',
                '<tr class="vb-operateur"><td class="vb-lib">&nbsp;&nbsp;&nbsp;Entr&eacute;es</td><td class="vb-n">{[this.n(values.v.caisse.entrees.nombre)]}</td><td class="vb-n">{[this.n(values.v.caisse.entrees.montant)]}</td></tr>',
                '<tr class="vb-operateur"><td class="vb-lib">&nbsp;&nbsp;&nbsp;Sorties</td><td class="vb-n">{[this.n(values.v.caisse.sorties.nombre)]}</td><td class="vb-n vb-rouge">{[this.n(values.v.caisse.sorties.montant)]}</td></tr>',
                /* Ticket monnaie (lot 2) : a part des entrees et sorties, affiche seulement s'il y a eu un mouvement */
                '<tpl if="values.v.caisse.ticketMonnaieConserve &amp;&amp; values.v.caisse.ticketMonnaieConserve.nombre">',
                '<tr class="vb-ticket-monnaie"><td class="vb-lib">Monnaie conserv&eacute;e (ticket)</td><td class="vb-n">{[this.n(values.v.caisse.ticketMonnaieConserve.nombre)]}</td><td class="vb-n">{[this.n(values.v.caisse.ticketMonnaieConserve.montant)]}</td></tr>',
                '</tpl>',
                '<tpl if="values.v.caisse.ticketMonnaieRembourse &amp;&amp; values.v.caisse.ticketMonnaieRembourse.nombre">',
                '<tr class="vb-ticket-monnaie"><td class="vb-lib">Ticket monnaie rembours&eacute;</td><td class="vb-n">{[this.n(values.v.caisse.ticketMonnaieRembourse.nombre)]}</td><td class="vb-n vb-rouge">{[this.n(values.v.caisse.ticketMonnaieRembourse.montant)]}</td></tr>',
                '</tpl>',
                '<tr><td class="vb-lib">R&egrave;glements tiers payant</td><td class="vb-n">{[this.n(values.v.caisse.reglementsTp.nombre)]}</td><td class="vb-n">{[this.n(values.v.caisse.reglementsTp.montant)]}</td></tr>',
                '<tr><td class="vb-lib">R&egrave;glements diff&eacute;r&eacute;s</td><td class="vb-n">{[this.n(values.v.caisse.reglementsDifferes.nombre)]}</td><td class="vb-n">{[this.n(values.v.caisse.reglementsDifferes.montant)]}</td></tr>',
                '<tr><td class="vb-lib">Ventes &agrave; cr&eacute;dit</td><td class="vb-n">{[this.n(values.v.caisse.ventesCredit.nombre)]}</td><td class="vb-n">{[this.n(values.v.caisse.ventesCredit.montant)]}</td></tr>',
                /* Demande du 04/12 : total des especes = especes des ventes + especes des mouvements de caisse
                   (entrees, sorties, reglements tiers payant et differes, ticket monnaie), meme regle que le ticket Z */
                '<tpl if="values.v.caisse.totalEspeces">',
                '<tr class="vb-total vb-total-especes" title="Esp&egrave;ces des ventes {[this.n(values.v.caisse.totalEspeces.ventes)]} + esp&egrave;ces hors chiffre d\'affaires {[this.n(values.v.caisse.totalEspeces.horsCa || 0)]} + esp&egrave;ces des mouvements de caisse {[this.n(values.v.caisse.totalEspeces.mouvements)]}">',
                '<td class="vb-lib">TOTAL ESP&Egrave;CES (ventes + mouvements)</td><td class="vb-n"></td><td class="vb-n" data-vb="totalEspeces">{[this.n(values.v.caisse.totalEspeces.montant)]}</td></tr>',
                /* retour du 18/12 : pas de ligne « dont espèces hors chiffre d'affaires » (non demandée) ; ces espèces restent dans le total */
                '</tpl>',
                '</table>',
                '</div>',
                '</div>',
                // ---------------------------------------------------------------- rangee 2
                '<div class="vb-rangee">',
                '<div class="vb-col">',
                '<div class="vb-titre">Clients et ventes</div>',
                '<table class="vb-table">',
                '<tr><th></th><th>Clients</th><th>% clients</th><th>Montant net</th><th>% ventes</th></tr>',
                '<tr><td class="vb-lib">COMPTANT</td><td class="vb-n">{[this.n(values.v.comptant.ventes)]}</td>',
                '<td class="vb-p">{[this.p(values.v.comptant.partVentes)]}</td><td class="vb-n">{[this.n(values.v.comptant.montant)]}</td>',
                '<td class="vb-p">{[this.p(values.v.comptant.partMontant)]}</td></tr>',
                '<tr><td class="vb-lib">CR&Eacute;DIT</td><td class="vb-n">{[this.n(values.v.credit.ventes)]}</td>',
                '<td class="vb-p">{[this.p(values.v.credit.partVentes)]}</td><td class="vb-n">{[this.n(values.v.credit.montant)]}</td>',
                '<td class="vb-p">{[this.p(values.v.credit.partMontant)]}</td></tr>',
                /* Demande du 10/12 : CREDIT = part des organismes ; la part du client (comptant ou differe) a sa ligne */
                '<tpl if="values.v.partClientCredit">',
                '<tr class="vb-operateur"><td class="vb-lib">&nbsp;&nbsp;&nbsp;Part client des ventes &agrave; cr&eacute;dit (comptant ou diff&eacute;r&eacute;)</td><td class="vb-n"></td><td class="vb-p"></td>',
                '<td class="vb-n" data-vb="partClientCredit">{[this.n(values.v.partClientCredit.montant)]}</td><td class="vb-p">{[this.p(values.v.partClientCredit.partMontant)]}</td></tr>',
                '</tpl>',
                '<tr class="vb-total"><td class="vb-lib">TOTAL</td><td class="vb-n">{[this.n(values.v.totalVentes)]}</td><td class="vb-p">100 %</td>',
                '<td class="vb-n">{[this.n(values.v.chiffreAffaires)]}</td><td class="vb-p">100 %</td></tr>',
                '</table>',
                '</div>',
                '<div class="vb-col vb-large">',
                '<div class="vb-titre">Part dans le chiffre d\'affaires</div>',
                '<table class="vb-table">',
                '<tr><th></th><th>Montant</th><th>% du CA</th><th>Ventes</th><th>% ventes</th></tr>',
                '<tr><td class="vb-lib">Esp&egrave;ces</td><td class="vb-n">{[this.n(values.v.especes.montant)]}</td><td class="vb-p">{[this.p(values.v.especes.part)]}</td>',
                '<td class="vb-n">{[this.n(values.v.especes.ventes)]}</td><td class="vb-p">{[this.p(values.v.especes.partVentes)]}</td></tr>',
                '<tr><td class="vb-lib">Mobile money</td><td class="vb-n">{[this.n(values.v.mobile.montant)]}</td><td class="vb-p">{[this.p(values.v.mobile.part)]}</td>',
                '<td class="vb-n">{[this.n(values.v.mobile.ventes)]}</td><td class="vb-p">{[this.p(values.v.mobile.partVentes)]}</td></tr>',
                '<tpl for="v.mobile.operateurs">',
                '<tr class="vb-operateur"><td class="vb-lib">&nbsp;&nbsp;&nbsp;{[Ext.String.htmlEncode(values.libelle)]}</td><td class="vb-n">{[this.n(values.montant)]}</td><td class="vb-p">{[this.p(values.part)]}</td>',
                '<td class="vb-n">{[this.n(values.ventes)]}</td><td class="vb-p">{[this.p(values.partVentes)]}</td></tr>',
                '</tpl>',
                '<tpl for="v.modes"><tpl if="!values.mobile && values.modeId != \'1\'">',
                '<tr><td class="vb-lib">{[Ext.String.htmlEncode(values.libelle)]}</td><td class="vb-n">{[this.n(values.montant)]}</td><td class="vb-p">{[this.p(values.part)]}</td>',
                '<td class="vb-n">{[this.n(values.ventes)]}</td><td class="vb-p">{[this.p(values.partVentes)]}</td></tr>',
                '</tpl></tpl>',
                '<tr><td class="vb-lib">Part tiers payant (sur ventes &agrave; cr&eacute;dit)</td><td class="vb-n">{[this.n(values.v.creditCa.montant)]}</td><td class="vb-p">{[this.p(values.v.creditCa.part)]}</td>',
                '<td class="vb-n">{[this.n(values.v.credit.ventes)]}</td><td class="vb-p">{[this.p(values.v.credit.partVentes)]}</td></tr>',
                '</table>',
                '</div>',
                '<div class="vb-col">',
                '<div class="vb-titre">R&eacute;partition par taux de TVA</div>',
                '<table class="vb-table">',
                '<tr><th>Taux</th><th>HT</th><th>TVA</th><th>TTC</th><th>% TTC</th></tr>',
                '<tpl for="v.tva">',
                '<tr><td class="vb-lib">{taux} %</td><td class="vb-n">{[this.n(values.montantHt)]}</td><td class="vb-n">{[this.n(values.montantTva)]}</td>',
                '<td class="vb-n">{[this.n(values.montantTtc)]}</td><td class="vb-p">{[this.p(values.part)]}</td></tr>',
                '</tpl>',
                '<tpl if="!values.v.tva || !values.v.tva.length"><tr><td class="vb-lib" colspan="5" style="color:#7f8c8d">Aucune vente sur la p&eacute;riode.</td></tr></tpl>',
                '</table>',
                '</div>',
                '</div>',
                // ---------------------------------------------------------------- rangee 3 : resume
                '<div class="vb-rangee">',
                '<div class="vb-col vb-large">',
                '<div class="vb-titre">R&eacute;sum&eacute;</div>',
                '<div class="vb-kpis">',
                '{[this.kpi("Montant vente", values.resume.montantTTC)]}{[this.kpi("Montant achat", values.resume.montantAchat)]}',
                '{[this.kpi("Marge", values.resume.marge)]}{[this.kpi("Ratio V/A", values.resume.ratioVA, true)]}',
                '{[this.kpi("Panier moyen", values.resume.panierMoyen)]}{[this.kpi("Nb ventes", values.resume.nbreVente)]}',
                '{[this.kpi("Fonds de caisse", values.resume.fondCaisse)]}{[this.kpi("Entr&eacute;es", values.resume.montantEntre)]}',
                '{[this.kpi("Sorties", values.resume.montantSortie, false, "rouge")]}{[this.kpi("R&egrave;gl. diff&eacute;r&eacute;s", values.resume.montantRegDiff)]}',
                /* Precision du 10/12 : differe laisse par les clients ; retour du 20/12 : meme chiffre que le total de
                 * la colonne « Differe » de la balance (resume.montantDiff), libelle sans « (ventes a credit) » */
                '<div class="vb-kpi" data-vb="differeClients"><span class="vb-kpi-lib">Diff&eacute;r&eacute; clients</span><span class="vb-kpi-val">{[this.n(values.resume.montantDiff)]}</span></div>',
                '{[this.kpi("R&egrave;gl. tiers payant", values.resume.montantRegleTp)]}{[this.kpi("Esp&egrave;ces", values.resume.montantEsp)]}',
                '{[this.kpi("Total esp&egrave;ces", values.resume.totalEspeces)]}',
                /* Demande du 10/12 : total caisse en gras = especes + mobile money + carte bancaire + cheques */
                '<tpl if="values.v.totalCaisse">',
                '<div class="vb-kpi vb-kpi-total" data-vb="totalCaisse" title="Esp&egrave;ces {[this.n(values.v.totalCaisse.especes)]} + mobile money {[this.n(values.v.totalCaisse.mobile)]} + carte bancaire {[this.n(values.v.totalCaisse.carte)]} + ch&egrave;ques {[this.n(values.v.totalCaisse.cheques)]}">',
                '<span class="vb-kpi-lib">Total caisse</span><span class="vb-kpi-val">{[this.n(values.v.totalCaisse.montant)]}</span></div>',
                '</tpl>',
                '</div></div></div>',
                '</div>',
                {
                    n: function (v) {
                        return ((v || 0) < 0 ? '-' : '') + Ext.util.Format.number(Math.abs(v || 0), '0,000');
                    },
                    p: function (v) {
                        return Ext.util.Format.number(v || 0, '0.0') + ' %';
                    },
                    /* retour du 15/12 : cellule vide (et non 0) la ou la ligne « part client » n'a rien a dire */
                    nv: function (v) {
                        return v === null ? '' : this.n(v);
                    },
                    type: function (v) {
                        if (v === 'VO_CLIENT') {
                            return '&nbsp;&nbsp;&nbsp;Part client des ventes &agrave; cr&eacute;dit';
                        }
                        return v === 'VNO' ? 'COMPTANT' : (v === 'VO' ? 'CR\u00c9DIT' : Ext.String.htmlEncode(v || ''));
                    },
                    kpi: function (libelle, valeur, brut, teinte) {
                        var texte = brut ? String(valeur || 0)
                                : ((valeur || 0) < 0 ? '-' : '') + Ext.util.Format.number(Math.abs(valeur || 0), '0,000');
                        return '<div class="vb-kpi' + (teinte === 'rouge' ? ' vb-kpi-rouge' : '') + '"><span class="vb-kpi-lib">'
                                + libelle + '</span><span class="vb-kpi-val">' + texte + '</span></div>';
                    }
                }),
            html: '<div style="padding:10px;color:#7f8c8d;">Lancez une recherche pour afficher la balance.</div>'
        };
    },

    /* ------------------------------------------------------------------ onglet Analyse comparative */

    /** Une colonne de montant qui porte, sous la valeur, son taux d'evolution par rapport a la periode precedente. */
    colonneEvolution: function (entete, champ, largeur, cle) {
        var me = this;
        return {
            header: entete, dataIndex: champ, width: largeur || 105, align: 'right',
            renderer: function (v, meta, ligne) {
                return me.montantAvecEvolution(v, (ligne.get('evolutions') || {})[cle || champ]);
            },
            summaryType: 'sum',
            summaryRenderer: function (v) {
                return '<b>' + Ext.util.Format.number(v || 0, '0,000') + '</b>';
            }
        };
    },

    /**
     * Demande du 29/11 : les colonnes chiffrees de l'analyse comparative se partagent toute la largeur (flex), sans
     * descendre sous leur largeur d'origine ; la premiere (Periode) garde la sienne.
     */
    colonnesLarges: function (colonnes) {
        return Ext.Array.map(colonnes, function (c, i) {
            if (i === 0 || !c.width) {
                return c;
            }
            var large = Ext.apply({}, c, {flex: 1, minWidth: c.width});
            delete large.width;
            return large;
        });
    },

    /** « 12 345 » puis, en petit et en couleur, « +8,5 % » ; sans evolution (premiere periode), la valeur seule. */

    montantAvecEvolution: function (valeur, evolution) {
        var texte = Ext.util.Format.number(valeur || 0, '0,000');
        if (evolution === null || evolution === undefined) {
            return texte;
        }
        var couleur = evolution > 0 ? '#177a17' : (evolution < 0 ? '#a00' : '#666');
        return texte + '<br><span class="evolution" style="color:' + couleur + ';font-size:10px;">' + (evolution > 0 ? '+' : '')
                + Ext.util.Format.number(evolution, '0.00') + ' %</span>';
    },

    /**
     * L'onglet d'analyse comparative : sa propre recherche (periode, dates), la grille avec les taux
     * d'evolution et le total general, puis le graphique en barres (mois par annee, jours par
     * semaine, ou une barre par periode) avec sa legende.
     */
    ongletAnalyse: function (analyseStore) {
        var me = this;
        return {
            title: 'Analyse comparative',
            itemId: 'ongletAnalyseBalance',
            xtype: 'panel',
            layout: {type: 'vbox', align: 'stretch'},
            border: false,
            dockedItems: [me.barreRecherche('Analyse', true, ['-', {
                        // Retours des tests 3 : l'indicateur trace par le graphique, au choix.
                        xtype: 'combobox',
                        itemId: 'indicateurGraphique',
                        fieldLabel: 'Graphique',
                        labelWidth: 60,
                        width: 210,
                        store: Ext.create('Ext.data.Store', {fields: ['id', 'libelle'], data: [
                                {id: 'montantNet', libelle: 'Net TTC'}, {id: 'nbreVente', libelle: 'Nombre de ventes'},
                                {id: 'montantAchat', libelle: 'Achat'}, {id: 'panierMoyen', libelle: 'Panier moyen'},
                                {id: 'montantEsp', libelle: 'Esp\u00e8ces'}, {id: 'montantMobilePayment', libelle: 'Mobile'},
                                {id: 'montantTp', libelle: 'Tiers payant'}]}),
                        valueField: 'id',
                        displayField: 'libelle',
                        queryMode: 'local',
                        editable: false,
                        value: 'montantNet'
                    }, '->', {
                        text: 'Imprimer', itemId: 'analyseImprimer',
                        tooltip: 'Imprimer l\'analyse comparative et l\'&eacute;volution par mode (PDF)',
                        iconCls: 'printable'
                    }, {
                        text: 'Exporter', itemId: 'analyseExporter',
                        tooltip: 'Exporter l\'analyse affich&eacute;e au format Excel',
                        iconCls: 'export_excel_icon'
                    }])],
            items: [{
                    xtype: 'gridpanel',
                    itemId: 'grilleAnalyse',
                    // Demande du 29/11 : des chiffres lisibles, sur toute la largeur de l'ecran (vente-theme.css).
                    cls: 'grille-analyse-large',
                    flex: 1,
                    border: false,
                    store: analyseStore,
                    features: [{ftype: 'summary'}],
                    viewConfig: {
                        columnLines: true,
                        deferEmptyText: false,
                        emptyText: '<div style="padding:12px">Choisissez une p&eacute;riode et lancez la recherche.</div>',
                        getRowClass: function (ligne) {
                            return ligne.get('enCours') ? 'periode-en-cours' : '';
                        }
                    },
                    dockedItems: [{
                            xtype: 'toolbar',
                            dock: 'top',
                            items: [{
                                    xtype: 'tbtext',
                                    itemId: 'analyseResume',
                                    text: 'Les p&eacute;riodes r&eacute;volues sont compl&egrave;tes ; celle en cours est '
                                            + 'rappel&eacute;e &agrave; part et n\'est pas comparable telle quelle.'
                                }]
                        }],
                    columns: me.colonnesLarges([
                        {
                            header: 'P&eacute;riode', dataIndex: 'libelle', width: 150, tdCls: 'cellule-periode',
                            renderer: function (valeur, meta, ligne) {
                                return ligne.get('enCours') ? valeur + ' <i style="color:#888">(en cours)</i>' : valeur;
                            },
                            summaryRenderer: function () {
                                return '<b>TOTAL G&Eacute;N&Eacute;RAL</b>';
                            }
                        },
                        {
                            header: 'Ventes', dataIndex: 'nbreVente', width: 80, align: 'right',
                            renderer: function (v, meta, ligne) {
                                return me.montantAvecEvolution(v, (ligne.get('evolutions') || {}).nbreVente);
                            },
                            summaryType: 'sum',
                            summaryRenderer: function (v) {
                                return '<b>' + Ext.util.Format.number(v || 0, '0,000') + '</b>';
                            }
                        },
                        me.colonneEvolution('Brut TTC', 'montantTTC'),
                        me.colonneEvolution('Remise', 'montantRemise', 90),
                        me.colonneEvolution('Net TTC', 'montantNet'),
                        me.colonneEvolution('Achat', 'montantAchat'),
                        me.colonneEvolution('Marge', 'marge'),
                        Ext.apply(me.colonneEvolution('Panier moyen', 'panierMoyen', 100), {
                            summaryType: 'average',
                            summaryRenderer: function () {
                                return '<b>' + Ext.util.Format.number((me.totalAnalyse || {}).panierMoyen || 0, '0,000') + '</b>';
                            }
                        }),
                        me.colonneEvolution('Esp&egrave;ces', 'montantEsp', 95),
                        me.colonneEvolution('Mobile', 'montantMobilePayment', 95),
                        me.colonneEvolution('Tiers payant', 'montantTp', 100),
                        me.colonneEvolution('Diff&eacute;r&eacute;', 'montantDiff', 95)
                    ])
                }, {
                    xtype: 'panel',
                    itemId: 'graphiqueAnalyse',
                    height: 230,
                    border: false,
                    layout: 'fit',
                    html: '<div style="margin:20px;color:#666;">Lancez une recherche pour afficher le graphique.</div>'
                }]
        };
    },

    /* ------------------------------------------------------------------ onglet Suivi panier moyen */

    /**
     * Plan du 29/11, point 2 : l'onglet « Suivi panier moyen ». Sa propre recherche (periode, dates). En haut, le
     * panier moyen periode par periode (memes chiffres que l'analyse comparative, avec son evolution) ; en bas, le
     * panier moyen par famille sur toute l'etendue des periodes, et l'ensemble (celui de la balance). Lecture seule.
     */
    ongletPanier: function () {
        var me = this;
        var entier = function (v) {
            return Ext.util.Format.number(v || 0, '0,000');
        };
        var ensemble = function (champ) {
            return function () {
                return '<b>' + entier((me.ensemblePanier || {})[champ]) + '</b>';
            };
        };
        return {
            title: 'Suivi panier moyen',
            itemId: 'ongletPanierBalance',
            xtype: 'panel',
            layout: {type: 'vbox', align: 'stretch'},
            border: false,
            /* retour du 06/12/2026 : impression et export du panier moyen (par periode, puis par famille ou par
               emplacement selon l'interrupteur de la grille du bas) */
            dockedItems: [me.barreRecherche('Panier', true, ['->', {
                        text: 'Imprimer', itemId: 'panierImprimer',
                        tooltip: 'Imprimer le panier moyen par p&eacute;riode et par famille ou emplacement (PDF)',
                        iconCls: 'printable'
                    }, {
                        text: 'Exporter', itemId: 'panierExporter',
                        tooltip: 'Exporter le panier moyen au format Excel',
                        iconCls: 'export_excel_icon'
                    }])],
            items: [{
                    xtype: 'gridpanel',
                    itemId: 'grillePanierPeriodes',
                    title: 'Panier moyen par p&eacute;riode',
                    flex: 1,
                    minHeight: 150,
                    border: false,
                    store: Ext.create('Ext.data.Store', {
                        fields: ['cle', 'libelle', 'debut', 'fin', {name: 'enCours', type: 'boolean'},
                            {name: 'nbreVente', type: 'int'}, {name: 'montantTTC', type: 'int'},
                            {name: 'panierMoyen', type: 'int'}, 'evolutions'],
                        data: []
                    }),
                    features: [{ftype: 'summary', dock: 'bottom'}], // ligne ENSEMBLE toujours visible
                    viewConfig: {
                        columnLines: true,
                        deferEmptyText: false,
                        emptyText: '<div style="padding:12px">Choisissez une p&eacute;riode et lancez la recherche.</div>',
                        getRowClass: function (ligne) {
                            return ligne.get('enCours') ? 'periode-en-cours' : '';
                        }
                    },
                    columns: [{
                            header: 'P&eacute;riode', dataIndex: 'libelle', flex: 1, minWidth: 110,
                            renderer: function (valeur, meta, ligne) {
                                return ligne.get('enCours') ? valeur + ' <i style="color:#888">(en cours)</i>' : valeur;
                            },
                            summaryRenderer: function () {
                                return '<b>ENSEMBLE</b>';
                            }
                        },
                        Ext.apply(me.colonneEvolution('Ventes', 'nbreVente', 110), {flex: 0.6}),
                        Ext.apply(me.colonneEvolution('Brut TTC', 'montantTTC', 130), {flex: 0.8}),
                        Ext.apply(me.colonneEvolution('Panier moyen', 'panierMoyen', 130), {
                            flex: 0.8,
                            summaryType: 'average',
                            summaryRenderer: function () {
                                // celui de la balance de toute la periode (division entiere), comme la grille du bas
                                return '<b>' + entier((me.ensemblePanier || {}).panierMoyen) + '</b>';
                            }
                        })]
                }, {
                    xtype: 'gridpanel',
                    itemId: 'grillePanierFamilles',
                    title: 'Panier moyen par famille',
                    flex: 1,
                    minHeight: 150,
                    border: false,
                    store: Ext.create('Ext.data.Store', {
                        fields: ['id', 'code', 'libelle', {name: 'nbreVente', type: 'int'},
                            {name: 'montantTTC', type: 'int'}, {name: 'panierMoyen', type: 'int'},
                            {name: 'partVentes', type: 'float'}],
                        data: []
                    }),
                    features: [{ftype: 'summary', dock: 'bottom'}], // ligne ENSEMBLE toujours visible
                    viewConfig: {
                        columnLines: true,
                        deferEmptyText: false,
                        emptyText: '<div style="padding:12px">Aucune vente sur la p&eacute;riode.</div>'
                    },
                    dockedItems: [{
                            xtype: 'toolbar',
                            dock: 'top',
                            items: [{
                                    /* retour du 06/12/2026 : interrupteur Famille / Emplacement */
                                    xtype: 'button', itemId: 'panierAxeFamille', text: 'Famille', axe: 'FAMILLE',
                                    toggleGroup: 'panierAxe', allowDepress: false, pressed: true,
                                    tooltip: 'Panier moyen par famille d&rsquo;article'
                                }, {
                                    xtype: 'button', itemId: 'panierAxeEmplacement', text: 'Emplacement',
                                    axe: 'EMPLACEMENT', toggleGroup: 'panierAxe', allowDepress: false, margin: '0 8 0 0',
                                    tooltip: 'Panier moyen par emplacement (zone de rangement des articles)'
                                }, {
                                    xtype: 'tbtext',
                                    itemId: 'panierFamillesResume',
                                    text: 'Une vente qui porte plusieurs familles compte dans chacune ; l&rsquo;ensemble '
                                            + 'compte chaque vente une fois (balance de la p&eacute;riode).'
                                }]
                        }],
                    columns: [
                        {header: 'Code', dataIndex: 'code', width: 80, summaryRenderer: function () {
                                return '<b>ENSEMBLE</b>';
                            }},
                        {header: 'Famille', itemId: 'panierColonneGroupe', dataIndex: 'libelle', flex: 1, minWidth: 140},
                        {header: 'Ventes', dataIndex: 'nbreVente', flex: 0.5, align: 'right', renderer: entier,
                            summaryType: 'count', summaryRenderer: ensemble('nbreVente')},
                        {header: 'Part des ventes', dataIndex: 'partVentes', flex: 0.6, align: 'right',
                            renderer: function (v) {
                                return Ext.util.Format.number(v || 0, '0.0') + ' %';
                            }},
                        {header: 'Brut TTC', dataIndex: 'montantTTC', flex: 0.7, align: 'right', renderer: entier,
                            summaryType: 'count', summaryRenderer: ensemble('montantTTC')},
                        {header: 'Panier moyen', dataIndex: 'panierMoyen', flex: 0.7, align: 'right', renderer: entier,
                            summaryType: 'count', summaryRenderer: ensemble('panierMoyen')}
                    ]
                }]
        };
    },

    /* ------------------------------------------------------------------ onglet Evolution par mode */

    /**
     * L'onglet « Evolution par mode de paiement » : sa propre recherche, les periodes en ligne, les
     * modes de reglement en colonne (ceux rencontres sur les periodes, sans mention « mobile »), le
     * taux d'evolution sous chaque montant, et la ligne TOTAL.
     */
    ongletModes: function () {
        var me = this;
        return {
            title: '&Eacute;volution par mode de paiement',
            itemId: 'ongletModesBalance',
            xtype: 'panel',
            layout: {type: 'vbox', align: 'stretch'},
            border: false,
            dockedItems: [me.barreRecherche('Modes', true, ['->', {
                        text: 'Imprimer', itemId: 'modesImprimer',
                        tooltip: 'Imprimer l\'analyse comparative et l\'&eacute;volution par mode (PDF)',
                        iconCls: 'printable'
                    }, {
                        text: 'Exporter', itemId: 'modesExporter',
                        tooltip: 'Exporter l\'&eacute;volution par mode au format Excel',
                        iconCls: 'export_excel_icon'
                    }])],
            items: [{
                    xtype: 'gridpanel',
                    itemId: 'grilleModes',
                    flex: 1,
                    border: false,
                    store: Ext.create('Ext.data.Store', {fields: ['libelle', 'enCours'], data: []}),
                    features: [{ftype: 'summary'}],
                    viewConfig: {
                        columnLines: true,
                        deferEmptyText: false,
                        emptyText: '<div style="padding:12px">Choisissez une p&eacute;riode et lancez la recherche.</div>',
                        getRowClass: function (ligne) {
                            return ligne.get('enCours') ? 'periode-en-cours' : '';
                        }
                    },
                    dockedItems: [{
                            xtype: 'toolbar',
                            dock: 'top',
                            items: [{
                                    xtype: 'tbtext',
                                    itemId: 'modesResume',
                                    text: 'Montants encaiss&eacute;s par mode de r&egrave;glement, p&eacute;riode par p&eacute;riode.'
                                }]
                        }],
                    columns: [{header: 'P&eacute;riode', dataIndex: 'libelle', flex: 1}]
                }, {
                    /* retours du 06/10 (4) : graphique en bas, comme l'analyse comparative */
                    xtype: 'panel',
                    itemId: 'graphiqueModes',
                    height: 260,
                    border: false,
                    layout: 'fit',
                    html: '<div style="margin:20px;color:#666;">Lancez une recherche pour afficher le graphique.</div>'
                }]
        };
    }
});

/* Menus par paire du 18/12 (decision du 19/12) : copie exacte de l'écran, « tout compris » : les produits cochés hors
   chiffre d'affaires (menu « produits ») y comptent. Seul le traitement de ces produits change. Déclarée dans
   correctifs-affichage.js. */
Ext.define('testextjs.view.caisseManager.balance.BalanceSaleCashToutCompris', {
    extend: 'testextjs.view.caisseManager.balance.BalanceSaleCash',
    xtype: 'balancesalecahstoutcompris',
    title: 'Balance Vente/Caisse tout compris',
    sansCoches: false
});
