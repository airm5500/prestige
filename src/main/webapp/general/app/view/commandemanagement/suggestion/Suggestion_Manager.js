/* global Ext */


var url_services_transaction_suggerercmde = '../webservices/sm_user/suggerercde/ws_transaction.jsp?mode=';
var Me;
// Suivi des suggestions cochees (selection conservee a travers les pages) pour "Supprimer"
var suggCheckedIds = [];
var suggHeaderChecked = false;



Ext.util.Format.decimalSeparator = ',';
Ext.util.Format.thousandSeparator = '.';
var _myAppController;
function amountformat(val) {
    return Ext.util.Format.number(val, '0,000.');
}

Ext.define('testextjs.view.commandemanagement.suggestion.Suggestion_Manager', {
    extend: 'Ext.grid.Panel',
    xtype: 'i_sugg_manager',
    id: 'i_sugg_managerID',
    requires: ['testextjs.view.commandemanagement.order.EnvoiPharmaMl',
        'testextjs.view.commandemanagement.suggestion.SousSeuilFenetre'],
    frame: true,
    animCollapse: false,
    title: 'Liste Suggestion',
    plain: true,
    maximizable: true,
    closable: false,

    initComponent: function () {
        _myAppController = Ext.create('testextjs.controller.App', {});
        Me = this;

        const itemsPerPage = 18;
        const store_suggestion = new Ext.data.Store({

            fields: [
                {
                    name: 'lg_SUGGESTION_ORDER_ID',
                    type: 'string'
                },

                {
                    name: 'str_REF',
                    type: 'string'
                },
                {
                    name: 'str_COMMENTAIRE',
                    type: 'string'
                },

                {
                    name: 'int_NOMBRE_ARTICLES',
                    type: 'string'
                },
                {
                    name: 'lg_GROSSISTE_ID',
                    type: 'string'
                },
                {
                    name: 'int_NUMBER',
                    type: 'number'
                },
                {
                    name: 'dt_UPDATED',
                    type: 'string'
                },
                {
                    name: 'str_STATUT',
                    type: 'String'
                },
                /* Plan d'octobre 1.3 : preuve de la commande */
                {name: 'dt_COMMANDEE', type: 'string'},
                {name: 'str_MODE_COMMANDE', type: 'string'},
                {name: 'dt_CLOTURE', type: 'string'},

                {
                    name: 'lg_FAMILLE_PRIX_VENTE',
                    type: 'String'
                },
                {
                    name: 'lg_FAMILLE_PRIX_ACHAT',
                    type: 'string'
                },
                {
                    name: 'dt_CREATED',
                    type: 'String'
                },
                {
                    name: 'str_FAMILLE_ITEM',
                    type: 'string'
                },

                {
                    name: 'int_TOTAL_VENTE',
                    type: 'number'
                },
                {
                    name: 'int_TOTAL_ACHAT',
                    type: 'number'
                },
                {
                    name: 'int_DATE_BUTOIR_ARTICLE',
                    type: 'int'
                },
                {
                    name: 'isChecked',
                    type: 'boolean',
                    defaultValue: false
                },
                /* Retours du 08/10 : grossiste (identifiant) et statut du dernier envoi PharmaML de la commande liee */
                {name: 'lgGROSSISTEID', type: 'string'},
                {name: 'str_ENVOI_PHARMAML', type: 'string'},
                {name: 'dt_ENVOI_PHARMAML', type: 'string'},
                {name: 'str_ENVOI_PHARMAML_DETAIL', type: 'string'},
                /* lignes retenues par le grossiste apres sa reponse (absent tant qu'il n'a pas repondu) */
                {name: 'int_LIGNES_LIVREES', type: 'auto', defaultValue: null},
                {name: 'lg_ORDER_ID', type: 'string'},
                /* plan du 20/12, point 2 : provenance d'une fusion (bulle (i)), lecture seule, cible d'une source fusionnee */
                {name: 'str_FUSION_INFO', type: 'string'},
                {name: 'str_FUSIONNEE_DANS', type: 'string'},
                {name: 'bool_VERROUILLEE', type: 'boolean', defaultValue: false},
                /* decision du 21/12 : garde-fou d'une cible qui contient des lignes deja commandees (vide sinon) */
                {name: 'str_GARDE_FOU', type: 'string'}
            ],
            pageSize: itemsPerPage,
            autoLoad: true,
            proxy: {
                type: 'ajax',
                url: '../api/v1/suggestion/list',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            },
            listeners: {
                // Restaure les cases cochees apres chaque (re)chargement (selection multi-pages)
                load: function (st) {
                    st.each(function (rec) {
                        rec.set('isChecked', suggCheckedIds.indexOf(rec.get('lg_SUGGESTION_ORDER_ID')) !== -1);
                    });
                    st.commitChanges();
                    if (Me.majCompteurCoches) {
                        Me.majCompteurCoches();
                    }
                }
            }

        });

        Ext.apply(this, {
            width: '98%',
            height: 580,
            store: store_suggestion,
            columns: [
                {
                    header: 'lg_SUGGESTION_ORDER_ID',
                    dataIndex: 'lg_SUGGESTION_ORDER_ID',
                    hidden: true,
                    flex: 1


                },
                {
                    xtype: 'rownumberer',
                    text: 'LG',
                    width: 45


                },

                {
                    header: 'REF',
                    dataIndex: 'str_REF',
                    flex: 1
                },
                {
                    // D'ou vient la suggestion (21/09) : « Suggestion de garde - ... » pour celles du menu des gardes.
                    header: 'COMMENTAIRE',
                    dataIndex: 'str_COMMENTAIRE',
                    flex: 2,
                    renderer: function (v) {
                        return v ? '<span data-qtip="' + Ext.String.htmlEncode(v) + '">' + Ext.String.htmlEncode(v) + '</span>' : '';
                    }
                },
                {
                    header: 'GROSSISTE',
                    dataIndex: 'lg_GROSSISTE_ID',
                    flex: 1
                },

                {
                    header: 'NOMBRE.LIGNE',
                    dataIndex: 'int_NOMBRE_ARTICLES',
                    itemId: 'colNbreLignes',
                    flex: 1,
                    /* retours du 08/10 : apres la reponse PharmaML, lignes retenues / lignes de la suggestion */
                    renderer: function (v, meta, r) {
                        var livrees = r.get('int_LIGNES_LIVREES');
                        if (livrees === null || livrees === undefined || livrees === '') {
                            return v;
                        }
                        meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(livrees + ' ligne(s) retenue(s) par le grossiste sur ' + v
                                + (Number(livrees) < Number(v) ? ' : les autres sont en rupture (menu Liste des ruptures)' : '')) + '"';
                        return '<span class="lignes-livrees"' + (Number(livrees) < Number(v) ? ' style="color:#b42318;font-weight:600"' : '') + '>'
                                + livrees + ' / ' + v + '</span>';
                    }
                },
                {
                    header: 'QTE.ARTICLES',
                    dataIndex: 'int_NUMBER',
                    flex: 1
                },

                {
                    header: 'STATUT',
                    dataIndex: 'str_STATUT',
                    flex: 1,
                    /* retours du 08/10 : pastille a bords arrondis, comme le statut PharmaML */
                    renderer: function (val, m, r) {
                        var S = {
                            is_Process: ['MANUELLE', '#3b4a5c', '#eef2f6'],
                            enable: ['COMMANDEE', '#17795f', '#e3f6ef'],
                            auto: ['AUTO', '#5b3fa0', '#efeafb'],
                            pending: ['EN COURS', '#1f5f9e', '#e4effa'],
                            cloturee: ['CLÔTURÉE', '#9a5b00', '#fdf0d2'],
                            commandee: ['COMMANDÉE' + (r.get('str_MODE_COMMANDE') ? ' · ' + r.get('str_MODE_COMMANDE') : ''), '#17795f', '#e3f6ef'],
                            /* plan du 20/12, point 2 : versee dans une autre suggestion, gardee en lecture seule */
                            fusionnee: ['FUSIONNÉE', '#5f6b7a', '#eceff3']
                        }[val];
                        if (val === 'cloturee') {
                            m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode('Clôturée le ' + r.get('dt_CLOTURE')) + '"';
                        } else if (val === 'commandee') {
                            m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode('Commandée le ' + r.get('dt_COMMANDEE')
                                    + (r.get('str_MODE_COMMANDE') ? ' (' + r.get('str_MODE_COMMANDE') + ')' : '')) + '"';
                        }
                        if (!S) {
                            return Ext.String.htmlEncode(val || '');
                        }
                        val = '<span class="statut-sugg" data-statut="' + Ext.String.htmlEncode(val) + '" style="display:inline-block;padding:1px 9px;border-radius:10px;'
                                + 'font-size:11px;font-weight:700;white-space:nowrap;color:' + S[1] + ';background:' + S[2] + '">' + Ext.String.htmlEncode(S[0]) + '</span>';
                        /* plan du 20/12, point 2 : icone (i), la bulle au survol dit d'ou vient la suggestion fusionnee. Placee
                           AVANT la pastille : a 1280 px la colonne (flex) coupe la fin de la cellule, l'icone y disparaissait */
                        if (r.get('str_FUSION_INFO')) {
                            val = '<span class="sugg-fusion-info" data-qtip="' + Ext.String.htmlEncode(r.get('str_FUSION_INFO')) + '"'
                                    + ' style="display:inline-block;width:14px;height:14px;line-height:14px;border-radius:7px;text-align:center;'
                                    + 'font:italic bold 10px Georgia,serif;color:#fff;background:#5f6b7a;cursor:help;vertical-align:middle;margin-right:4px">i</span>' + val;
                        }
                        return val;
                    }
                },
                {
                    /* Retours du 08/10 : meme statut d'envoi PharmaML que la liste des commandes */
                    header: 'PHARMAML',
                    dataIndex: 'str_ENVOI_PHARMAML',
                    itemId: 'colEnvoiPharmaml',
                    width: 118,
                    renderer: function (v, meta, r) {
                        return testextjs.view.commandemanagement.order.EnvoiPharmaMl.rendu(v, meta, r);
                    }
                },
                {
                    /* date et heure dans une seule colonne (place pour le statut PharmaML) */
                    header: 'DATE',
                    dataIndex: 'dt_CREATED',
                    itemId: 'colDateHeure',
                    width: 140,
                    renderer: function (v, meta, r) {
                        return Ext.String.htmlEncode((v || '') + (r.get('dt_UPDATED') ? ' ' + r.get('dt_UPDATED') : ''));
                    }
                },
                {
                    /* demande du 28/10 : le bouton « Commander » de la ligne est cache par defaut ; il reste
                       affichable par le menu des colonnes */
                    xtype: 'actioncolumn',
                    itemId: 'colCommanderLigne',
                    text: 'Commander',
                    /* support du 09/12 : sans libelle de menu, une colonne d'icones s'appelle « Actions » dans le
                       sous-menu « Colonnes » et la case « Commander » restait introuvable */
                    menuText: 'Commander',
                    hidden: true,
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/folder_go.png',
                            tooltip: 'Commander',
                            getClass: function (v, meta, rec) {
                                return rec.get('bool_VERROUILLEE') ? 'x-hide-display' : '';
                            },
                            scope: this,
                            handler: this.onMakeOrderClick
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    itemId: 'voirLigne',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/application_view_list.png',
                            tooltip: 'Voir le contenu (consultation seule : ne change pas le statut de la suggestion)',
                            scope: this,
                            handler: this.onViewSuggestionClick
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    itemId: 'modifierLigne',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/page_white_edit.png',
                            tooltip: 'Modifier',
                            /* plan du 20/12, point 2 : source fusionnee (lecture seule, sans ligne) : « Voir le contenu » seulement */
                            getClass: function (v, meta, rec) {
                                return rec.get('bool_VERROUILLEE') ? 'x-hide-display' : '';
                            },
                            scope: this,
                            handler: this.onManageDetailsClick
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/delete.gif',
                            tooltip: 'Supprimer',
                            scope: this,
                            handler: this.onRemoveClick
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/printer.png',
                            tooltip: 'Imprimer une suggession',
                            scope: this,
                            handler: this.onbtnprint
                        }]
                },

                {
                    xtype: 'actioncolumn',
                    itemId: 'csvLigne',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/excel_csv.png',
                            tooltip: 'Generer le fichier CSV',
                            getClass: function (v, meta, rec) {
                                return rec.get('bool_VERROUILLEE') ? 'x-hide-display' : '';
                            },
                            scope: this,
                            handler: function (grid, rowIndex, colIndex, item, e) {
                                /* decision du 21/12 : lignes deja commandees -> le garde-fou remplace la confirmation, dans l'icone */
                                const recLigne = grid.getStore().getAt(rowIndex);
                                const confirmer = recLigne && recLigne.get('str_GARDE_FOU')
                                        ? function (texte, action) { Me.gardeFouLigne(recLigne, e, action); }
                                        : function (texte, action) { PrestigeConfirmation.ligne('Message', texte, action); };
                                confirmer('Générer le fichier CSV ? La suggestion passera « Commandée · CSV ».', function () {
                                                /* Codex 21/12 (contre-verification 2, point 3.4) : la ligne confirmee, pas
                                                   celle qui occupe ce rang apres une actualisation de la liste */
                                                const rec = recLigne;
                                                const id = rec.get('lg_SUGGESTION_ORDER_ID');
                                                /* plan du 17/12, point 12 : le fichier envoye au grossiste = suggestion commandee (mode CSV),
                                                   comme a la fin de la saisie ; deja commandee : le fichier est quand meme genere */
                                                /* garde-fou cote serveur (21/12) : ligne avec garde-fou -> second clic fait */
                                                testextjs.view.commandemanagement.order.EnvoiPharmaMl.commanderCsv(id, !!rec.get('str_GARDE_FOU'), function () {
                                                    grid.getStore().reload();
                                                });
                                            });
                            }
                        }]
                },
                {
                    xtype: 'actioncolumn',
                    itemId: 'clonerLigne',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            icon: 'resources/images/icons/fam/page_copy.png',
                            tooltip: 'Cloner en commande',
                            getClass: function (v, meta, rec) {
                                return rec.get('bool_VERROUILLEE') ? 'x-hide-display' : '';
                            },
                            scope: this,
                            handler: this.onCloneSuggestionClick
                        }]
                },
                {
                    /* Plan d'octobre 1.5 : commander par PharmaML ; la suggestion est conservee « Commandée ». */
                    xtype: 'actioncolumn',
                    itemId: 'commanderPharmaMl',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            iconCls: 'act-ico act-envoyer',
                            tooltip: 'Commander par PharmaML (la suggestion est conservée, statut « Commandée »)',
                            getClass: function (v, meta, rec) {
                                /* deja commandee, ou envoi recu par le grossiste en attente de reponse : pas de renvoi */
                                return rec.get('str_STATUT') === 'commandee' || rec.get('str_STATUT') === 'enable' || rec.get('bool_VERROUILLEE')
                                        || rec.get('str_ENVOI_PHARMAML') === 'EN_ATTENTE' ? 'x-hide-display' : 'act-ico act-envoyer';
                            },
                            scope: this,
                            handler: this.onCommanderPharmaMlClick
                        }, {
                            /* Retours du 08/10 : reponse en attente, recuperee depuis la ligne (meme effet qu'en commande) */
                            iconCls: 'act-ico act-telecharger',
                            tooltip: 'Récupérer la réponse PharmaML (interroge le grossiste de cette suggestion)',
                            getClass: function (v, meta, rec) {
                                return testextjs.view.commandemanagement.order.EnvoiPharmaMl.classeRecuperer(v, meta, rec);
                            },
                            scope: this,
                            handler: this.onRecupererReponseClick
                        }, {
                            /* Retours du 08/10 : voir la reponse du grossiste sans ouvrir le fichier XML */
                            iconCls: 'act-ico act-voir',
                            tooltip: 'Voir la réponse du grossiste (livré, rupture, motif, prix annoncés)',
                            getClass: function (v, meta, rec) {
                                return testextjs.view.commandemanagement.order.EnvoiPharmaMl.classeVoirReponse(v, meta, rec);
                            },
                            handler: function (grid, rowIndex) {
                                var rec = grid.getStore().getAt(rowIndex);
                                testextjs.view.commandemanagement.order.EnvoiPharmaMl.voirReponse(rec.get('lg_ORDER_ID'), rec.get('str_REF'));
                            }
                        }]
                },
                {
                    /* Plan d'octobre 1.3 : « Marquer comme commandée » (commande passee hors du logiciel). */
                    xtype: 'actioncolumn',
                    itemId: 'marquerCommandee',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            iconCls: 'act-ico act-valider',
                            tooltip: 'Marquer comme commandée',
                            getClass: function (v, meta, rec) {
                                return rec.get('str_STATUT') === 'commandee' || rec.get('str_STATUT') === 'enable' || rec.get('bool_VERROUILLEE') ? 'x-hide-display' : 'act-ico act-valider';
                            },
                            scope: this,
                            handler: this.onMarquerCommandeeClick
                        }]
                },
                {
                    /* Eclater : sur la ligne (retour du 05/10, pour liberer la barre du haut). Plus besoin de cocher
                       la suggestion ; masque pour une suggestion de moins de 2 lignes (rien a eclater). */
                    xtype: 'actioncolumn',
                    itemId: 'eclaterLigne',
                    width: 30,
                    sortable: false,
                    menuDisabled: true,
                    items: [{
                            iconCls: 'act-ico act-eclater',
                            tooltip: 'Éclater cette suggestion en plusieurs suggestions de même nombre de lignes',
                            getClass: function (v, meta, rec) {
                                return Number(rec.get('int_NOMBRE_ARTICLES') || 0) >= 2 && !rec.get('bool_VERROUILLEE') ? 'act-ico act-eclater' : 'x-hide-display';
                            },
                            scope: this,
                            handler: this.onEclaterLigneClick
                        }]
                },
                {
                    xtype: 'checkcolumn',
                    text: '&#10003;',
                    tooltip: "Cliquer l'entête pour tout cocher / décocher (page courante)",
                    dataIndex: 'isChecked',
                    width: 40,
                    sortable: false,
                    menuDisabled: true,
                    listeners: {
                        checkchange: function (col, rowIndex, checked) {
                            var rec = Me.getStore().getAt(rowIndex);
                            if (!rec) { return; }
                            var id = rec.get('lg_SUGGESTION_ORDER_ID');
                            var idx = suggCheckedIds.indexOf(id);
                            if (checked && idx === -1) {
                                suggCheckedIds.push(id);
                            } else if (!checked && idx !== -1) {
                                suggCheckedIds.splice(idx, 1);
                            }
                            Me.majCompteurCoches();
                        }
                    }
                }
            ],
            selModel: {
                selType: 'cellmodel'
            },
            /* Ergonomie (07/10) : la barre unique sortait de l'ecran en 1366 px (« Diagnostic produit » coupe) ;
               creation, fusion et recherche sur la premiere ligne, Top Nx, coches et diagnostic sur la seconde. */
            dockedItems: [{
                    xtype: 'toolbar',
                    dock: 'top',
                    items: [
                {
                    text: 'Suggerer',
                    scope: this,
                    hidden: true,
                    handler: this.onAddClick
                },
                {
                    /* Lot 3 : creation d'une suggestion VIDE de type MANUELLE — on choisit le
                     * grossiste, la suggestion est creee puis la saisie s'ouvre. */
                    text: 'CRÉER SUGGESTION MANUELLE',
                    iconCls: 'addicon',
                    cls: 'btn-primaryb',
                    tooltip: 'Créer une suggestion vide de type manuelle puis y ajouter les produits',
                    scope: this,
                    handler: this.onCreerSuggestionManuelle
                }, '-',
                {
                    /* Lot 3 : fusion des suggestions cochees — meme fonctionnement que la
                     * fusion des commandes en cours (au moins deux, meme grossiste). */
                    text: 'FUSIONNER',
                    iconCls: 'fusionicon',
                    tooltip: 'Fusionner les suggestions cochées (au moins deux, quel que soit leur statut, commandées comprises).'
                            + ' Toutes clôturées ou commandées : le résultat est « Clôturée » (modifiable) ; sinon « Manuelle ».'
                            + ' Avec des lignes déjà commandées, la commander demande un second clic.'
                            + ' Les suggestions versées restent, au statut « Fusionnée » (filtre).',
                    scope: this,
                    handler: this.onFusionnerSuggestions
                }, '-',
                {
                    xtype: 'textfield',
                    id: 'rechecher',
                    name: 'suggestion',
                    emptyText: 'Recherche',
                    listeners: {
                        'render': function (cmp) {
                            cmp.getEl().on('keypress', function (e) {
                                if (e.getKey() === e.ENTER) {
                                    Me.onRechClick();

                                }
                            });
                        }
                    }
                },
                {
                    text: 'rechercher',
                    tooltip: 'rechercher',
                    iconCls: 'searchicon',
                    scope: this,
                    handler: this.onRechClick
                },
                {
                    /* Plan d'octobre 1.3 : filtre par statut */
                    xtype: 'combobox',
                    itemId: 'filtreStatut',
                    width: 150,
                    editable: false,
                    queryMode: 'local',
                    displayField: 'libelle',
                    valueField: 'statut',
                    value: '',
                    store: Ext.create('Ext.data.Store', {
                        fields: ['statut', 'libelle'],
                        data: [{statut: '', libelle: 'Tous les statuts'}, {statut: 'auto', libelle: 'Auto'}, {statut: 'is_Process', libelle: 'Manuelle'},
                            {statut: 'pending', libelle: 'En cours'}, {statut: 'cloturee', libelle: 'Clôturée'}, {statut: 'commandee', libelle: 'Commandée'},
                            {statut: 'fusionnee', libelle: 'Fusionnée'}]
                    }),
                    listeners: {
                        select: function () {
                            Me.onRechClick();
                        }
                    }
                }
                    ]
                }, {
                    xtype: 'toolbar',
                    dock: 'top',
                    items: [
                {
                    xtype: 'numberfield',
                    itemId: 'nxField',
                    width: 80,
                    minValue: 1,
                    allowDecimals: false,
                    emptyText: 'Nx',
                    fieldStyle: 'background-color:#FFA500;color:#000;font-weight:bold;'
                },
                {
                    text: 'Créer suggestion',
                    iconCls: 'suggestionreapro',
                    tooltip: 'Créer une suggestion (réappro) à partir du Top Nx de la classification ABC, sur les 3 derniers mois clôturés',
                    scope: this,
                    handler: this.onCreerSuggestionAbc
                },
                {
                    text: 'Supprimer suggestion',
                    tooltip: 'Supprimer les suggestions cochées (sur une ou plusieurs pages)',
                    scope: this,
                    handler: this.onViderSuggestion
                },
                /* Retour des tests du 09/09 (point 5) : cocher ou decocher TOUTES les pages de la
                   recherche en cours, et un compteur des suggestions cochees. */
                {
                    text: 'Tout cocher',
                    itemId: 'btnToutCocher',
                    tooltip: 'Cocher toutes les suggestions de la recherche en cours, sur toutes les pages',
                    scope: this,
                    handler: this.onToutCocher
                },
                {
                    text: 'Tout décocher',
                    itemId: 'btnToutDecocher',
                    tooltip: 'Décocher toutes les suggestions cochées, sur toutes les pages',
                    scope: this,
                    handler: this.onToutDecocher
                },
                {
                    xtype: 'tbtext',
                    itemId: 'compteurCoches',
                    text: '<b>0</b> cochée(s)'
                },
                {
                    text: 'Diagnostic produit',
                    tooltip: 'Rechercher un produit (tous statuts) et voir pourquoi il n\'est pas suggéré en suggestion auto',
                    scope: this,
                    handler: this.onDiagnosticClick
                },
                {
                    /* 09/12 : produits sous leur seuil absents de toute suggestion et de toute commande en cours */
                    text: 'Sous seuil, à décider',
                    itemId: 'btnSousSeuil',
                    tooltip: 'Produits sous leur seuil qui ne sont dans aucune suggestion ni commande en cours (retirés, suggestion ou commande supprimée, en rupture) : les remettre en suggestion, les reporter ou ne plus les suggérer',
                    scope: this,
                    handler: this.onSousSeuilClick
                }
                    ]
                }],
            bbar: {
                xtype: 'pagingtoolbar',
                pageSize: itemsPerPage,
                store: store_suggestion,
                displayInfo: true,
                plugins: new Ext.ux.ProgressBarPager(),
                /* Retours du 09/10 (2) : passation PharmaML aussi en bas de l'ecran, sur la suggestion cochee */
                items: ['-', {
                        text: 'Commander par PharmaML',
                        id: 'btn_sugglist_commander_pml',
                        cls: 'btn-primary btn-commander-pml',
                        tooltip: 'Envoyer la suggestion cochée au grossiste par PharmaML (aperçu et confirmation avant envoi)',
                        scope: this,
                        handler: this.onCommanderPharmaMlBas
                    }]
            }
        });

        this.callParent();
        /* 09/12 : le compteur « Sous seuil, à décider » suit l'écran (ouverture, puis chaque rechargement de la liste) */
        this.on('afterrender', this.majSousSeuil, this);
        this.getStore().on('load', this.majSousSeuil, this, {buffer: 800});

        // Tout cocher / decocher en cliquant sur l'entete de la colonne a cocher (page courante)
        this.on('headerclick', function (ct, column) {
            if (!column || column.dataIndex !== 'isChecked') { return; }
            suggHeaderChecked = !suggHeaderChecked;
            var st = Me.getStore();
            st.each(function (rec) {
                rec.set('isChecked', suggHeaderChecked);
                var id = rec.get('lg_SUGGESTION_ORDER_ID');
                var idx = suggCheckedIds.indexOf(id);
                if (suggHeaderChecked && idx === -1) {
                    suggCheckedIds.push(id);
                } else if (!suggHeaderChecked && idx !== -1) {
                    suggCheckedIds.splice(idx, 1);
                }
            });
            st.commitChanges();
            Me.majCompteurCoches();
            return false;
        });

        this.on('afterlayout', this.loadStore, this, {
            delay: 1,
            single: true
        });



    },
    loadStore: function () {
        this.getStore();
    },

    /** Le compteur des suggestions cochees, toutes pages confondues (retour des tests du 09/09). */
    majCompteurCoches: function () {
        var compteur = this.down('#compteurCoches');
        if (compteur) {
            compteur.setText('<b>' + suggCheckedIds.length + '</b> cochée(s)');
        }
    },

    /** Coche toutes les suggestions de la recherche en cours, sur toutes les pages. */
    onToutCocher: function () {
        var Me = this;
        var st = Me.getStore();
        var params = Ext.apply({}, st.getProxy().extraParams || {}, (st.lastOptions || {}).params || {});
        params.start = 0;
        params.limit = 100000;
        params.page = 1;
        Me.setLoading('Lecture de toutes les pages...');
        Ext.Ajax.request({
            url: '../api/v1/suggestion/list',
            method: 'GET',
            params: params,
            timeout: 600000,
            callback: function () {
                Me.setLoading(false);
            },
            success: function (reponse) {
                var objet = Ext.JSON.decode(reponse.responseText, true) || {};
                Ext.each(objet.data || [], function (ligne) {
                    var id = ligne.lg_SUGGESTION_ORDER_ID;
                    if (id && suggCheckedIds.indexOf(id) === -1) {
                        suggCheckedIds.push(id);
                    }
                });
                st.each(function (rec) {
                    rec.set('isChecked', true);
                });
                st.commitChanges();
                suggHeaderChecked = true;
                Me.majCompteurCoches();
            },
            failure: function () {
                Ext.MessageBox.alert('Erreur', 'La lecture des pages a échoué.');
            }
        });
    },

    /** Decoche tout, sur toutes les pages. */
    onToutDecocher: function () {
        suggCheckedIds = [];
        suggHeaderChecked = false;
        this.getStore().each(function (rec) {
            rec.set('isChecked', false);
        });
        this.getStore().commitChanges();
        this.majCompteurCoches();
    },

    onbtnprint: function (grid, rowIndex) {
        PrestigeConfirmation.ligne('Message', 'Confirmation de l\'impression de cette suggestion', function () {
                        const rec = grid.getStore().getAt(rowIndex);
                        const lg_SUGGESTION_ORDER_ID = rec.get('lg_SUGGESTION_ORDER_ID');
                        Me.onPdfClick(lg_SUGGESTION_ORDER_ID);
                    });

    },
    onPdfClick: function (lg_SUGGESTION_ORDER_ID) {

        let linkUrl = "../api/v1/editions/suggestion/" + encodeURIComponent(lg_SUGGESTION_ORDER_ID);
        window.open(linkUrl);
    },
    onMakeOrderClick: function (grid, rowIndex, colIndex, item, e) {
        /* Codex 21/12 (contre-verification 3, point 7.5) : apres le garde-fou, l'enregistrement confirme, pas le rang */
        const rec = (e && e.recConfirme) || grid.getStore().getAt(rowIndex);
        if (!rec) {
            return;
        }
        /* Codex 21/12 (contre-verification 2, point 3.6) : colonne facultative « Commander », meme garde-fou */
        if (rec.get('str_GARDE_FOU') && !(e && e.recConfirme)) {
            this.gardeFouLigne(rec, e, Ext.bind(function () {
                this.onMakeOrderClick(grid, rowIndex, colIndex, item, {recConfirme: rec});
            }, this));
            return;
        }

        testextjs.app.getController('App').ShowWaitingProcess();
        Ext.Ajax.request({
            /* garde-fou cote serveur (21/12) : apres le second clic, le parametre de confirmation */
            url: '../api/v1/commande/transform-order/' + rec.get('lg_SUGGESTION_ORDER_ID')
                    + (e && e.recConfirme ? '?' + testextjs.view.commandemanagement.order.EnvoiPharmaMl.PARAM_CONFIRME : ''),
            timeout: 24000000,
            success: function (response)
            {
                testextjs.app.getController('App').StopWaitingProcess();
                /* plan du 15/12, point 3 : plus de message de reussite, la liste le montre */
                grid.getStore().reload();

            },
            failure: function (response)
            {
                testextjs.app.getController('App').StopWaitingProcess();
                Ext.MessageBox.alert('Commande non créée', PrestigeErreur.texte(response, 'La suggestion n\'a pas été transformée en commande'));

            }
        });
    },
    onManageDetailsClick: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        const xtype = "suggerercdemanager";

        Ext.Ajax.request({
            url: '../api/v1/suggestion/set-pending/' + rec.get('lg_SUGGESTION_ORDER_ID'),
            success: function (response)
            {
                testextjs.app.getController('App').onLoadNewComponentWithDataSource(xtype, "Suggestion de commande", rec.get('lg_SUGGESTION_ORDER_ID'), rec.data);
            },
            failure: function (response)
            {
                Ext.MessageBox.alert('Error Message', response.responseText);

            }
        });

    },
    onAddClick: function () {
        const xtype = "suggerercdemanager";

        testextjs.app.getController('App').onLoadNewComponent(xtype, "Ajouter detail commande", "0");

    },

    /* Lot 3 : petite fenetre de choix du grossiste, puis creation d'une suggestion
     * manuelle vide et ouverture de la saisie existante. */
    onCreerSuggestionManuelle: function () {
        const storeGrossiste = new Ext.data.Store({
            model: 'testextjs.model.Grossiste',
            pageSize: 999,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/grossiste/all',
                reader: {type: 'json', root: 'results', totalProperty: 'total'}
            }
        });
        const win = Ext.create('Ext.window.Window', {
            title: 'Créer une suggestion manuelle',
            modal: true,
            width: 480,
            bodyPadding: 10,
            items: [{
                    xtype: 'combobox',
                    fieldLabel: 'Grossiste',
                    itemId: 'grossisteManuelle',
                    labelWidth: 80,
                    anchor: '100%',
                    width: 440,
                    store: storeGrossiste,
                    valueField: 'lg_GROSSISTE_ID',
                    displayField: 'str_LIBELLE',
                    queryMode: 'remote',
                    allowBlank: false,
                    emptyText: 'Choisir un grossiste...',
                    listeners: {
                        afterrender: function (cmp) {
                            cmp.focus(true, 100);
                        }
                    }
                }],
            buttons: [
                {
                    text: 'Créer',
                    handler: function () {
                        const combo = win.down('#grossisteManuelle');
                        const grossisteId = combo.getValue();
                        if (!grossisteId) {
                            Ext.Msg.alert('Message', 'Veuillez choisir le grossiste');
                            return;
                        }
                        const rec = combo.findRecordByValue(grossisteId);
                        const libelle = rec ? rec.get('str_LIBELLE') : '';
                        Ext.Ajax.request({
                            method: 'POST',
                            headers: {'Content-Type': 'application/json'},
                            url: '../api/v1/suggestion/create-manuelle?grossisteId=' + encodeURIComponent(grossisteId),
                            success: function (response) {
                                const result = Ext.JSON.decode(response.responseText, true);
                                if (!result || !result.success) {
                                    Ext.Msg.alert('Message', (result && result.msg) || 'La création a échoué');
                                    return;
                                }
                                win.destroy();
                                /* ouverture de la saisie comme le fait « Modifier », avec les
                                 * champs qu'elle lit (grossiste en libelle, montants a zero) */
                                testextjs.app.getController('App').onLoadNewComponentWithDataSource(
                                        'suggerercdemanager', 'Suggestion de commande', result.suggestionId,
                                        {lg_GROSSISTE_ID: libelle, int_TOTAL_ACHAT: 0, int_TOTAL_VENTE: 0,
                                            int_DATE_BUTOIR_ARTICLE: ''});
                                /* la saisie s'ouvre : la main directement dans « choisir un
                                 * article » (retour lot 3, point 6) */
                                Ext.defer(function () {
                                    const article = Ext.getCmp('str_NAME');
                                    if (article && !article.destroyed) {
                                        article.focus(true, 100);
                                    }
                                }, 900);
                            },
                            failure: function (response) {
                                Ext.Msg.alert('Message', 'Erreur du serveur ' + response.status);
                            }
                        });
                    }
                },
                {
                    text: 'Annuler',
                    handler: function () {
                        win.destroy();
                    }
                }
            ]
        });
        win.show();
    },

    /* Lot 3 : fusion des suggestions cochees — miroir de la fusion des commandes.
     * Quand la selection mele plusieurs grossistes, le serveur renvoie la liste et
     * on fait CHOISIR celui qui porte la fusion, au lieu de refuser (retour point 6). */
    /**
     * Eclate la suggestion de la ligne en N suggestions de meme nombre de lignes (bouton de la ligne depuis le 05/10 :
     * il etait en haut et portait sur la suggestion cochee). On demande le nombre de morceaux, avec le nombre de lignes
     * rappele dans la question - « eclater en combien ? » ne veut rien dire si l'on ne sait pas combien de lignes on a.
     */
    onEclaterLigneClick: function (grid, rowIndex) {
        const me = this;
        const enregistrement = grid.getStore().getAt(rowIndex);
        if (!enregistrement) {
            return;
        }
        const id = enregistrement.get('lg_SUGGESTION_ORDER_ID');
        const lignes = Number(enregistrement.get('int_NOMBRE_ARTICLES') || 0);
        const reference = enregistrement.get('str_REF') || '';

        Ext.MessageBox.prompt('Éclater la suggestion ' + reference,
                'En combien de suggestions éclater'
                + (lignes > 0 ? ' les ' + lignes + ' lignes de cette suggestion' : '') + ' ?',
                function (btn, texte) {
                    if (btn !== 'ok') {
                        return;
                    }
                    const nombre = parseInt(texte, 10);
                    if (!nombre || nombre < 2) {
                        Ext.MessageBox.alert('Avertissement', 'Indiquez un nombre de suggestions, au moins 2.');
                        return;
                    }
                    if (lignes > 0 && nombre > lignes) {
                        Ext.MessageBox.alert('Avertissement', 'Cette suggestion porte ' + lignes
                                + ' ligne(s) : on ne peut pas l\'éclater en ' + nombre + '.');
                        return;
                    }
                    me.envoyerEclatement(id, nombre);
                }, me, false, '2');
    },

    envoyerEclatement: function (suggestionId, nombre) {
        const me = this;
        testextjs.app.getController('App').ShowWaitingProcess();
        Ext.Ajax.request({
            method: 'POST',
            /* Parametres dans l'URL, comme le service « clean » voisin : la ressource les lit en
             * @QueryParam, un corps de formulaire ne serait pas lu. */
            url: '../api/v1/suggestion/eclater?suggestionId=' + encodeURIComponent(suggestionId)
                    + '&nombre=' + encodeURIComponent(nombre),
            timeout: 2400000,
            success: function (response) {
                testextjs.app.getController('App').StopWaitingProcess();
                const resultat = Ext.JSON.decode(response.responseText, true);
                if (!resultat || !resultat.success) {
                    Ext.MessageBox.alert('Avertissement',
                            (resultat && resultat.msg) || 'L\'éclatement a échoué');
                    return;
                }
                suggCheckedIds = [];
                Me.majCompteurCoches();
                // On NOMME les morceaux obtenus, avec leur nombre de lignes : l'operateur doit pouvoir
                // les retrouver dans la liste sans les chercher.
                const details = (resultat.morceaux || []).map(function (m) {
                    return m.ref + ' (' + m.lignes + ' ligne(s))';
                }).join('<br>');
                Ext.MessageBox.alert('Info', resultat.total + ' ligne(s) éclatée(s) en '
                        + resultat.nombre + ' suggestion(s) :<br>' + details);
                me.getStore().load();
            },
            failure: function (response) {
                testextjs.app.getController('App').StopWaitingProcess();
                Ext.MessageBox.alert('Error Message', 'L\'éclatement a échoué (' + response.status + ')');
            }
        });
    },

    onFusionnerSuggestions: function (bouton) {
        const me = this;
        if (suggCheckedIds.length < 2) {
            Ext.MessageBox.alert('Avertissement',
                    'Veuillez sélectionner au moins deux suggestions à fusionner');
            return;
        }
        /* plan du 20/12, point 2 : confirmation dans le bouton (regle : aucune fenetre surgissante pour une modification) */
        PrestigeConfirmation.bouton(bouton, 'Confirmer : fusionner ' + suggCheckedIds.length + ' ?', function () {
            me.envoyerFusion(null);
        });
    },
    envoyerFusion: function (grossisteId) {
        const me = this;
        testextjs.app.getController('App').ShowWaitingProcess();
        Ext.Ajax.request({
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/suggestion/merge-selection',
            timeout: 2400000,
            params: Ext.JSON.encode({suggestionId: suggCheckedIds, grossisteId: grossisteId || ''}),
            success: function (response) {
                testextjs.app.getController('App').StopWaitingProcess();
                const result = Ext.JSON.decode(response.responseText, true);
                if (result && result.success) {
                    suggCheckedIds = [];
                    Me.majCompteurCoches();
                    /* plan du 15/12, point 3 : plus de message de reussite, la liste le montre (statut et bulle (i)) */
                    me.getStore().load();
                } else if (result && result.choixGrossisteRequis) {
                    me.choisirGrossisteFusion(result.grossistes || []);
                } else {
                    Ext.MessageBox.alert('Avertissement',
                            (result && result.msg) || 'La fusion a échoué');
                }
            },
            failure: function (response) {
                testextjs.app.getController('App').StopWaitingProcess();
                Ext.MessageBox.alert('Error Message', 'La fusion a échouée (' + response.status + ')');
            }
        });
    },
    /* Les suggestions cochees appartiennent a plusieurs grossistes : on demande
     * lequel porte la fusion — les lignes des autres basculent sur lui. */
    choisirGrossisteFusion: function (grossistes) {
        const me = this;
        const storeChoix = new Ext.data.Store({
            fields: ['id', 'libelle'],
            data: grossistes
        });
        const win = Ext.create('Ext.window.Window', {
            title: 'Choisir le grossiste de la fusion',
            modal: true,
            width: 500,
            bodyPadding: 10,
            items: [
                {
                    xtype: 'displayfield',
                    value: 'Les suggestions cochées appartiennent à plusieurs grossistes.<br/>'
                            + 'Choisissez celui qui portera la suggestion fusionnée : les produits '
                            + 'des autres suggestions lui seront rattachés.',
                    anchor: '100%'
                },
                {
                    xtype: 'combobox',
                    itemId: 'grossisteFusion',
                    fieldLabel: 'Grossiste',
                    labelWidth: 80,
                    width: 460,
                    store: storeChoix,
                    valueField: 'id',
                    displayField: 'libelle',
                    queryMode: 'local',
                    editable: false,
                    allowBlank: false,
                    value: grossistes.length ? grossistes[0].id : null
                }
            ],
            buttons: [
                {
                    text: 'Fusionner',
                    handler: function () {
                        const grossisteId = win.down('#grossisteFusion').getValue();
                        if (!grossisteId) {
                            Ext.Msg.alert('Message', 'Veuillez choisir le grossiste');
                            return;
                        }
                        win.destroy();
                        me.envoyerFusion(grossisteId);
                    }
                },
                {
                    text: 'Annuler',
                    handler: function () {
                        win.destroy();
                    }
                }
            ]
        });
        win.show();
    },

    onRemoveClick: function (grid, rowIndex) {

        PrestigeConfirmation.ligne('Message', 'confirm la suppresssion', function () {
                        const rec = grid.getStore().getAt(rowIndex);
                        _myAppController.ShowWaitingProcess();
                        Ext.Ajax.request({
                            method: 'DELETE',
                            url: '../api/v1/suggestion/suggestion/' + rec.get('lg_SUGGESTION_ORDER_ID'),
                            timeout: 2400000,

                            success: function (response)
                            {
                                _myAppController.StopWaitingProcess();
                                /* plan du 15/12, point 3 : plus de message de reussite, la liste le montre */
                                grid.getStore().reload();
                            },
                            failure: function (response)
                            {
                                _myAppController.StopWaitingProcess();
                                Ext.MessageBox.alert('Suggestion non supprimée', PrestigeErreur.texte(response, 'La suggestion n\'a pas été supprimée'));

                            }
                        });

                    });


    },
    onEditClick: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        new testextjs.view.sm_user.preenregistrement.action.add({
            odatasource: rec.data,
            parentview: this,
            mode: "update",
            titre: "Modification Suggestion  [" + rec.get('lg_SUGGESTION_ORDER_ID') + "]"
        });



    },
    onRechClick: function () {
        const val = Ext.getCmp('rechecher');
        const filtre = Me.down('#filtreStatut');
        /* Le statut choisi reste applique aux pages suivantes (parametre du proxy). */
        Me.getStore().getProxy().setExtraParam('statut', filtre ? (filtre.getValue() || '') : '');
        Me.getStore().load({
            params: {
                query: val.value
            }
        });
    },

    /*
     * Decision du 21/12 : garde-fou contre la commande en double. Suggestion qui contient des lignes deja commandees
     * (cible d'une fusion de suggestions commandees) : premier clic, l'icone affiche « Contient des lignes déjà
     * commandées le … (CSV) — cliquer encore pour commander » ; second clic, l'action. Sinon l'action part tout de suite
     * (le comportement d'avant est inchange).
     */
    gardeFouLigne: function (rec, e, action) {
        var texte = rec ? rec.get('str_GARDE_FOU') : '';
        if (!texte) {
            action();
            return;
        }
        var img = e && e.getTarget ? (e.getTarget('.x-action-col-icon') || e.getTarget()) : null;
        if (img) {
            PrestigeConfirmation.icone(img, texte, action);
            return;
        }
        /* appel sans clic sur l'icone (clavier) : la confirmation d'avant, avec le texte du garde-fou */
        PrestigeConfirmation.ligne('Suggestion', Ext.String.htmlEncode(texte), action);
    },

    /* Retours du 09/10 (2) : bouton du bas ; une suggestion cochee a la fois, chaque envoi etant confirme */
    onCommanderPharmaMlBas: function (bouton) {
        var me = this;
        if (suggCheckedIds.length !== 1) {
            Ext.MessageBox.alert('Commander par PharmaML', suggCheckedIds.length === 0
                    ? 'Cochez la suggestion à commander.'
                    : suggCheckedIds.length + ' suggestions sont cochées : cochez-en une seule, chaque envoi est confirmé séparément.');
            return;
        }
        /* Codex 21/12 (contre-verification 3, point 7.3) : la suggestion verifiee est celle qui est envoyee */
        var idCoche = suggCheckedIds[0];
        /* confirme : second clic du garde-fou fait (parametre exige par le serveur, 21/12) */
        var envoyer = function (confirme) {
            if (suggCheckedIds.length !== 1 || suggCheckedIds[0] !== idCoche) {
                Ext.MessageBox.alert('Commander par PharmaML', 'La suggestion cochée a changé : rien n\'a été envoyé, recliquez.');
                return;
            }
            testextjs.view.commandemanagement.order.EnvoiPharmaMl.commanderSuggestion(idCoche, function () {
                me.getStore().reload();
            }, confirme === true);
        };
        var envoyerConfirme = function () {
            envoyer(true);
        };
        /*
         * Decision du 21/12 : garde-fou dans le bouton (deux clics) si la suggestion contient des lignes deja commandees.
         * Codex 21/12 (contre-verification 2, points 3.2 et 3.3) : le texte est relu au serveur (la suggestion cochee peut
         * etre sur une autre page) ; un bouton arme pour une autre suggestion est rendu et rearme pour celle-ci.
         */
        var id = suggCheckedIds[0];
        if (!bouton || !bouton.setText) {
            envoyer();
            return;
        }
        if (bouton.prestigeConfirmation) {
            if (bouton.gardeFouId === id) {
                PrestigeConfirmation.bouton(bouton, null, envoyerConfirme);
                return;
            }
            PrestigeConfirmation.rendre(bouton);
        }
        bouton.setDisabled(true);
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/suggestion/' + encodeURIComponent(id) + '/garde-fou',
            callback: function (opts, ok, response) {
                bouton.setDisabled(false);
                var o = ok ? Ext.decode(response.responseText, true) : null;
                if (!o || o.success !== true) {
                    Ext.MessageBox.alert('Commander par PharmaML', 'Vérification des lignes déjà commandées impossible : rien n\'a été envoyé, réessayez.');
                    return;
                }
                if (o.texte) {
                    bouton.gardeFouId = id;
                    PrestigeConfirmation.bouton(bouton, o.texte, envoyerConfirme);
                    return;
                }
                envoyer(false);
            }
        });
    },

    onCommanderPharmaMlClick: function (grid, rowIndex, colIndex, item, e) {
        /* retours du 08/10 (8) : meme passation que l'ecran de traitement de la suggestion (EnvoiPharmaMl) */
        const rec = grid.getStore().getAt(rowIndex);
        this.gardeFouLigne(rec, e, function () {
            testextjs.view.commandemanagement.order.EnvoiPharmaMl.commanderSuggestion(rec.get('lg_SUGGESTION_ORDER_ID'), function () {
                grid.getStore().reload();
            }, !!rec.get('str_GARDE_FOU'));
        });
    },

    /* Retours du 08/10 : la suggestion passe « Commandée » des que la reponse est appliquee. */
    onRecupererReponseClick: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        testextjs.view.commandemanagement.order.EnvoiPharmaMl.recuperer(rec.get('lgGROSSISTEID'), function () {
            grid.getStore().reload();
        });
    },

    onMarquerCommandeeClick: function (grid, rowIndex, colIndex, item, e) {
        const rec = grid.getStore().getAt(rowIndex);
        /* decision du 21/12 : lignes deja commandees -> garde-fou dans l'icone (deux clics) au lieu de la fenetre */
        const confirmer = rec.get('str_GARDE_FOU')
                ? function (action) { Me.gardeFouLigne(rec, e, function () { action('yes'); }); }
                : function (action) {
                    Ext.MessageBox.confirm('Suggestion', 'Marquer la suggestion <b>' + Ext.String.htmlEncode(rec.get('str_REF'))
                            + '</b> comme commandée ?<br>Elle restera dans la liste avec la date de la commande.', action);
                };
        confirmer(function (btn) {
                    if (btn !== 'yes') {
                        return;
                    }
                    Ext.Ajax.request({
                        method: 'POST',
                        /* garde-fou cote serveur (21/12) : ligne avec garde-fou -> second clic fait */
                        url: '../api/v1/suggestion/' + encodeURIComponent(rec.get('lg_SUGGESTION_ORDER_ID')) + '/commandee?mode=MANUEL'
                                + (rec.get('str_GARDE_FOU') ? '&' + testextjs.view.commandemanagement.order.EnvoiPharmaMl.PARAM_CONFIRME : ''),
                        success: function (response) {
                            const r = Ext.decode(response.responseText, true) || {};
                            if (!r.success) {
                                Ext.MessageBox.alert('Suggestion', r.msg || 'Le statut n\'a pas pu être changé.');
                                return;
                            }
                            grid.getStore().reload();
                        },
                        failure: function (response) {
                            Ext.MessageBox.alert('Suggestion', response && response.status === 409
                                    ? PrestigeErreur.texte(response) : 'Le statut n\'a pas pu être changé.');
                        }
                    });
                });
    },

    // Consultation d'une suggestion en LECTURE SEULE : n'appelle pas set-pending, la suggestion
    // garde son statut (une suggestion auto reste alimentée automatiquement).
    onViewSuggestionClick: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        const suggestionId = rec.get('lg_SUGGESTION_ORDER_ID');
        const itemsStore = new Ext.data.Store({
            fields: ['str_FAMILLE_CIP', 'str_FAMILLE_NAME', 'int_STOCK', 'int_SEUIL', 'int_NUMBER',
                'int_PAF_SUGG', 'lg_FAMILLE_PRIX_VENTE', 'sansStockActif', 'produitDesactive'],
            pageSize: 20,
            autoLoad: true,
            proxy: {
                type: 'ajax',
                url: '../api/v1/suggestion/list/items',
                extraParams: {
                    orderId: suggestionId,
                    query: ''
                },
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }
        });
        /* Le titre portait l'identifiant technique de la suggestion, illisible et sans utilite
         * pour l'usager. Il nomme desormais le grossiste et la reference du bon - ce que
         * l'officine a sous les yeux dans la liste. L'identifiant reste disponible dans la
         * colonne masquee pour qui en a besoin. */
        const grossiste = rec.get('lg_GROSSISTE_ID') || rec.get('str_GROSSISTE') || '';
        const reference = rec.get('str_REF') || '';
        let intitule = 'Contenu de la suggestion';
        if (grossiste) { intitule += ' — ' + grossiste; }
        if (reference) { intitule += ' — REF ' + reference; }
        Ext.create('Ext.window.Window', {
            title: intitule + ' — consultation seule',
            modal: true,
            width: 950,
            height: 500,
            layout: 'fit',
            items: [{
                    xtype: 'grid',
                    store: itemsStore,
                    columns: [
                        {header: 'CIP', dataIndex: 'str_FAMILLE_CIP', width: 110},
                        {header: 'Article', dataIndex: 'str_FAMILLE_NAME', flex: 2, renderer: function (v, m, r) {
                                return Ext.String.htmlEncode(v || '') + (r.get('sansStockActif') ? ' <span style="color:#b42318;font-weight:600">(' + (r.get('produitDesactive') ? 'désactivé' : 'sans stock') + ')</span>' : '');
                            }},
                        {header: 'Stock', dataIndex: 'int_STOCK', width: 70, align: 'right'},
                        {header: 'Seuil', dataIndex: 'int_SEUIL', width: 70, align: 'right'},
                        {header: 'Qté suggérée', dataIndex: 'int_NUMBER', width: 100, align: 'right'},
                        {header: 'Prix achat', dataIndex: 'int_PAF_SUGG', width: 90, align: 'right',
                            renderer: amountformat},
                        {header: 'Prix vente', dataIndex: 'lg_FAMILLE_PRIX_VENTE', width: 90, align: 'right',
                            renderer: amountformat}
                    ],
                    tbar: [{
                            xtype: 'textfield',
                            emptyText: 'Filtrer par CIP ou nom...',
                            width: 280,
                            listeners: {
                                specialkey: function (f, e) {
                                    if (e.getKey() === e.ENTER) {
                                        itemsStore.getProxy().setExtraParam('query', f.getValue());
                                        itemsStore.loadPage(1);
                                    }
                                }
                            }
                        }],
                    bbar: {
                        xtype: 'pagingtoolbar',
                        store: itemsStore,
                        displayInfo: true
                    }
                }]
        }).show();
    },

    /* 09/12 : compteur du bouton « Sous seuil, à décider » (produits vendus depuis 30 jours ; le total en infobulle) */
    majSousSeuil: function () {
        var me = this, b = me.down('#btnSousSeuil');
        if (!b) {
            return;
        }
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/sous-seuil/compteur',
            timeout: 120000,
            success: function (reponse) {
                var r = Ext.decode(reponse.responseText, true) || {};
                if (b.isDestroyed || !r.success) {
                    return;
                }
                b.sousSeuil = r;
                b.setText('Sous seuil, à décider' + (r.vendus30 ? ' (' + r.vendus30 + ')' : ''));
                b[r.vendus30 ? 'addCls' : 'removeCls']('ss-ouvrir-alerte');
                b.setTooltip(r.vendus30 + ' produit(s) vendu(s) depuis 30 jours sont sous leur seuil et dans aucune suggestion ni commande en cours (' + r.total + ' en tout). Cliquer pour décider.');
            }
        });
    },

    onSousSeuilClick: function () {
        var me = this;
        Ext.create('testextjs.view.commandemanagement.suggestion.SousSeuilFenetre', {
            apresAction: function (action) {
                if (action === 'remettre') {
                    me.getStore().reload();
                }
            },
            listeners: {
                destroy: function () {
                    me.majSousSeuil();
                }
            }
        }).show();
    },

    // Diagnostic : pourquoi un produit (tous statuts confondus) n'est-il pas suggéré en suggestion auto ?
    onDiagnosticClick: function () {
        // produits cochés, conservés à travers les recherches ET les pages (même pattern que suggCheckedIds)
        const diagCheckedIds = [];
        const diagStore = new Ext.data.Store({
            fields: ['lg_FAMILLE_ID', 'int_CIP', 'str_NAME', 'str_STATUT', 'int_SEUIL_MIN', 'int_STOCK',
                'str_GROSSISTE', 'str_DIAGNOSTIC', 'bool_OK', 'isChecked'],
            pageSize: 20,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/suggestion/diagnostic',
                reader: {
                    type: 'json',
                    root: 'results',
                    totalProperty: 'total'
                }
            },
            listeners: {
                // au rechargement (recherche, page), recoche les produits déjà mémorisés
                load: function (st) {
                    st.each(function (rec) {
                        rec.set('isChecked', diagCheckedIds.indexOf(rec.get('lg_FAMILLE_ID')) !== -1);
                        rec.commit();
                    });
                }
            }
        });
        const doSearch = function () {
            const field = Ext.getCmp('diagProduitSearch');
            diagStore.getProxy().setExtraParam('manques', '');
            diagStore.getProxy().setExtraParam('query', field ? field.getValue() : '');
            diagStore.loadPage(1);
        };
        // liste serveur des produits au seuil absents de toute suggestion auto active
        const doManques = function () {
            diagStore.getProxy().setExtraParam('query', '');
            diagStore.getProxy().setExtraParam('manques', '1');
            diagStore.loadPage(1);
        };
        const me = this;
        // création de suggestion depuis le diagnostic : produits cochés (toutes recherches/pages
        // confondues), ou tous les produits sans blocage si rien n'est coché
        const doCreerSuggestion = function () {
            const ids = diagCheckedIds.slice();
            const scopeMsg = ids.length > 0
                    ? ids.length + ' produit(s) coché(s)'
                    : 'TOUS les produits au seuil non suggérés (les produits bloqués seront ignorés)';
            Ext.MessageBox.confirm('Créer suggestion',
                    'Créer/alimenter la suggestion auto pour ' + scopeMsg + ' ?', function (btn) {
                if (btn !== 'yes') {
                    return;
                }
                Ext.Ajax.request({
                    url: '../api/v1/suggestion/diagnostic/creer',
                    method: 'POST',
                    /* 09/12 : sans délai, l'écran annonçait un échec au bout de 30 s alors que le serveur continuait */
                    timeout: 2400000,
                    jsonData: ids,
                    success: function (response) {
                        const result = Ext.decode(response.responseText, true) || {};
                        Ext.MessageBox.alert('Créer suggestion',
                                (result.count || 0) + ' produit(s) ajouté(s) en suggestion sur '
                                + (result.traites || 0) + ' traité(s)');
                        diagCheckedIds.length = 0;
                        diagStore.reload();
                        me.getStore().reload();
                    },
                    failure: function () {
                        Ext.MessageBox.alert('Créer suggestion', 'L\'opération a échoué');
                    }
                });
            });
        };
        Ext.create('Ext.window.Window', {
            title: 'Diagnostic suggestion — pourquoi ce produit n\'est-il pas suggéré ?',
            modal: true,
            width: 1050,
            height: 520,
            layout: 'fit',
            items: [{
                    xtype: 'grid',
                    store: diagStore,
                    columns: [
                        {
                            xtype: 'checkcolumn',
                            text: '&#10003;',
                            tooltip: 'Cocher les produits à suggérer (conservé à travers les recherches et les pages)',
                            dataIndex: 'isChecked',
                            width: 40,
                            sortable: false,
                            menuDisabled: true,
                            listeners: {
                                checkchange: function (col, rowIndex, checked) {
                                    const rec = diagStore.getAt(rowIndex);
                                    if (!rec) {
                                        return;
                                    }
                                    const id = rec.get('lg_FAMILLE_ID');
                                    const idx = diagCheckedIds.indexOf(id);
                                    if (checked && idx === -1) {
                                        diagCheckedIds.push(id);
                                    } else if (!checked && idx !== -1) {
                                        diagCheckedIds.splice(idx, 1);
                                    }
                                    rec.commit();
                                }
                            }
                        },
                        {header: 'CIP', dataIndex: 'int_CIP', width: 110},
                        {header: 'Article', dataIndex: 'str_NAME', flex: 2},
                        {header: 'Statut', dataIndex: 'str_STATUT', width: 70},
                        {header: 'Stock', dataIndex: 'int_STOCK', width: 60, align: 'right'},
                        {header: 'Seuil', dataIndex: 'int_SEUIL_MIN', width: 60, align: 'right'},
                        {header: 'Grossiste', dataIndex: 'str_GROSSISTE', flex: 1},
                        {header: 'Diagnostic', dataIndex: 'str_DIAGNOSTIC', flex: 3,
                            renderer: function (value, meta, record) {
                                meta.style = record.get('bool_OK')
                                        ? 'color:#1a7f37;font-weight:bold;'
                                        : 'color:#b35900;';
                                return value;
                            }}
                    ],
                    tbar: [{
                            xtype: 'textfield',
                            id: 'diagProduitSearch',
                            emptyText: 'CIP ou nom du produit...',
                            width: 320,
                            listeners: {
                                specialkey: function (f, e) {
                                    if (e.getKey() === e.ENTER) {
                                        doSearch();
                                    }
                                }
                            }
                        }, {
                            text: 'rechercher',
                            iconCls: 'searchicon',
                            handler: doSearch
                        }, '-', {
                            text: 'Produits au seuil non suggérés',
                            tooltip: 'Lister tous les produits dont le stock a atteint le seuil et qui ne figurent dans aucune suggestion auto active, avec la cause',
                            handler: doManques
                        }, '->', {
                            text: 'Créer suggestion',
                            iconCls: 'suggestionreapro',
                            tooltip: 'Créer/alimenter la suggestion auto pour les produits cochés (toutes recherches et pages confondues), ou pour tous les produits au seuil non suggérés si rien n\'est coché (les produits bloqués sont ignorés)',
                            handler: function () {
                                doCreerSuggestion();
                            }
                        }],
                    bbar: {
                        xtype: 'pagingtoolbar',
                        store: diagStore,
                        displayInfo: true
                    }
                }]
        }).show();
    },

    // Cree une suggestion (reappro) a partir du Top Nx de la classification ABC, sur les 3 derniers mois clotures
    onCreerSuggestionAbc: function () {
        const me = this;
        const nxFld = me.down('#nxField');
        const nxRaw = nxFld ? nxFld.getValue() : null;
        // Nx obligatoire et numerique
        if (nxRaw === null || nxRaw === '' || isNaN(nxRaw) || Number(nxRaw) <= 0) {
            Ext.MessageBox.show({
                title: 'Valeur Nx requise',
                width: 420,
                msg: 'Veuillez saisir une valeur <b>numérique</b> dans le champ <b>Nx</b> (nombre de produits les plus importants à suggérer).',
                buttons: Ext.MessageBox.OK,
                icon: Ext.MessageBox.WARNING,
                fn: function () { if (nxFld) { nxFld.focus(true, 100); } }
            });
            return;
        }
        const nx = nxRaw;
        const now = new Date();
        const endPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0); // dernier jour du mois precedent
        const startWindow = new Date(endPrevMonth.getFullYear(), endPrevMonth.getMonth() - 2, 1);
        const dtStart = Ext.Date.format(startWindow, 'Y-m-d');
        const dtEnd = Ext.Date.format(endPrevMonth, 'Y-m-d');
        const params = {dtStart: dtStart, dtEnd: dtEnd, type: 'QTY', classe: 'ALL', stockFilter: 'ALL', isReappro: true};
        if (nx) { params.topN = nx; }
        Ext.MessageBox.confirm('Créer suggestion',
                'Créer une suggestion de réappro à partir du Top ' + (nx || 'tous') + ' produits de la classification ABC'
                + ' (période du ' + dtStart + ' au ' + dtEnd + ') ?',
                function (btn) {
                    if (btn !== 'yes') { return; }
                    const progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'Création des suggestions');
                    Ext.Ajax.request({
                        url: '../api/v1/articles/abc/suggestion?' + Ext.Object.toQueryString(params),
                        method: 'POST',
                        timeout: 2400000,
                        success: function (resp) {
                            progress.hide();
                            const r = Ext.JSON.decode(resp.responseText, true) || {};
                            Ext.MessageBox.show({
                                title: 'Suggestion',
                                width: 460,
                                msg: r.success
                                        ? ('Suggestions créées pour <b>' + (r.count || 0) + '</b> produit(s).')
                                        : 'Aucune suggestion créée.',
                                buttons: Ext.MessageBox.OK,
                                icon: Ext.MessageBox.INFO
                            });
                            Me.getStore().reload();
                        },
                        failure: function (resp) {
                            progress.hide();
                            Ext.Msg.alert('Erreur', 'Échec. Code HTTP : ' + resp.status);
                        }
                    });
                });
    },

    // Supprime les suggestions cochees (selection multi-pages)
    onViderSuggestion: function () {
        if (!suggCheckedIds.length) {
            Ext.Msg.alert('Information', 'Veuillez cocher au moins une suggestion à supprimer.');
            return;
        }
        Ext.MessageBox.confirm('Vider suggestion',
                'Supprimer ' + suggCheckedIds.length + ' suggestion(s) cochée(s) ?',
                function (btn) {
                    if (btn !== 'yes') { return; }
                    const ids = suggCheckedIds.slice();
                    const progress = Ext.MessageBox.wait('Suppression . . .', 'Veuillez patienter');
                    let remaining = ids.length, echecs = [];
                    /* plan du 15/12, point 3 : plus de message de reussite ; un echec dit pourquoi (avant : ignore) */
                    const done = function (options, succes, reponse) {
                        remaining--;
                        if (!succes) {
                            echecs.push(PrestigeErreur.texte(reponse, 'Suggestion non supprimée'));
                        }
                        if (remaining <= 0) {
                            progress.hide();
                            suggCheckedIds = [];
                    Me.majCompteurCoches();
                            Me.getStore().reload();
                            if (echecs.length) {
                                Ext.Msg.alert('Vider suggestion', echecs.length + ' suggestion(s) sur ' + ids.length
                                        + ' non supprimée(s) : ' + echecs[0]);
                            }
                        }
                    };
                    Ext.each(ids, function (id) {
                        Ext.Ajax.request({
                            url: '../api/v1/suggestion/suggestion/' + id,
                            method: 'DELETE',
                            callback: done
                        });
                    });
                });
    },

    onCloneSuggestionClick: function (grid, rowIndex, colIndex, item, e) {
    const me = this;
    /* Codex 21/12 (contre-verification 3, point 7.5) : apres le garde-fou, l'enregistrement confirme, pas le rang */
    const rec = (e && e.recConfirme) || grid.getStore().getAt(rowIndex);
    /* decision du 21/12 : lignes deja commandees -> garde-fou dans l'icone avant la confirmation habituelle */
    if (rec && rec.get('str_GARDE_FOU') && !(e && e.recConfirme)) {
        me.gardeFouLigne(rec, e, function () {
            me.onCloneSuggestionClick(grid, rowIndex, colIndex, item, {recConfirme: rec});
        });
        return;
    }

    if (!rec) {
        Ext.Msg.alert('Erreur', 'Impossible de retrouver la suggestion sélectionnée.');
        return;
    }

    const suggestionId = rec.get('lg_SUGGESTION_ORDER_ID') || rec.get('lgSUGGESTIONORDERID');

    if (!suggestionId) {
        Ext.Msg.alert('Erreur', 'Identifiant de la suggestion introuvable.');
        return;
    }

    Ext.MessageBox.confirm(
            'Confirmation',
            'Voulez-vous cloner cette suggestion en nouvelle commande ?',
            function (btn) {
                if (btn !== 'yes') {
                    return;
                }

                Ext.Ajax.request({
                    /* garde-fou cote serveur (21/12) : apres le second clic, le parametre de confirmation */
                    url: '../api/v1/commande/clone-suggestion-order/' + suggestionId
                            + (e && e.recConfirme ? '?' + testextjs.view.commandemanagement.order.EnvoiPharmaMl.PARAM_CONFIRME : ''),
                    method: 'PUT',
                    success: function (response) {
                        let result = {};

                        try {
                            result = Ext.decode(response.responseText);
                        } catch (e) {
                            Ext.Msg.alert('Erreur', 'Réponse serveur invalide.');
                            return;
                        }

                        if (result.success) {
                            const ref = result.data && result.data.str_REF_ORDER
                                    ? result.data.str_REF_ORDER
                                    : '';

                            Ext.Msg.alert(
                                    'Succès',
                                    ref
                                            ? 'Suggestion clonée en commande avec succès. Nouvelle référence : ' + ref
                                            : 'Suggestion clonée en commande avec succès.'
                            );

                            grid.getStore().reload();
                        } else {
                            Ext.Msg.alert('Erreur', result.msg || 'Erreur lors du clonage de la suggestion.');
                        }
                    },
                    failure: function (response) {
                        Ext.Msg.alert('Erreur', response && response.status === 409
                                ? PrestigeErreur.texte(response) : 'Erreur de communication avec le serveur.');
                    }
                });
            }
    );
}

});