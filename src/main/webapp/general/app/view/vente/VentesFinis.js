/* global Ext */

Ext.define('testextjs.view.vente.VentesFinis', {
    extend: 'Ext.panel.Panel',
    xtype: 'ventemanager',
    statics: {
        // plan du 06/11, point 9 : « Generer une suggestion » cache pour tout le monde
        SUGGESTION_MASQUEE: true
    },
    requires: ['testextjs.view.commun.ChampPeriode',
        'testextjs.view.garde.SelecteurGarde'
    ],
    frame: true,
    title: 'Liste des Ventes terminées',
    iconCls: 'icon-grid',
    width: '97%',
    height: 'auto',
    minHeight: 570,
    cls: 'custompanel',
    layout: {
        type: 'fit'
    },
    initComponent: function () {
        /* Un filtre pose se retire en choisissant « Tous » : sans cette entree, une valeur selectionnee
         * par erreur ne se defait plus, la combo n'ayant pas de bouton d'effacement. L'identifiant ALL
         * est neutralise par le controleur, qui n'envoie alors aucun critere au serveur. */
        const ajouterTous = function (champId, champLibelle, libelle) {
            return function (st) {
                if (st.findExact(champId, 'ALL') === -1) {
                    const premier = {};
                    premier[champId] = 'ALL';
                    premier[champLibelle] = libelle;
                    st.insert(0, premier);
                    st.commitChanges();
                }
            };
        };
        // Categories de vente : au comptant, assurance, carnet, depot agree, depot extension.
        const typeVenteStore = new Ext.data.Store({
            fields: ['lgTYPEVENTEID', 'strDESCRIPTION'],
            autoLoad: true,
            proxy: {
                type: 'ajax',
                url: '../api/v1/common/alltypeventes',
                reader: {type: 'json', root: 'data', totalProperty: 'total'}
            },
            listeners: {load: ajouterTous('lgTYPEVENTEID', 'strDESCRIPTION', 'Tous les types')}
        });
        const modeReglementStore = new Ext.data.Store({
            fields: ['id', 'libelle'],
            autoLoad: true,
            proxy: {
                type: 'ajax',
                url: '../api/v1/common/type-reglements',
                reader: {type: 'json', root: 'data', totalProperty: 'total'}
            },
            listeners: {load: ajouterTous('id', 'libelle', 'Tous les modes')}
        });
        const caissierStore = new Ext.data.Store({
            fields: ['lgUSERID', 'strFIRSTNAME', 'strLASTNAME', 'fullName'],
            autoLoad: true,
            proxy: {
                type: 'ajax',
                url: '../api/v1/common/users',
                extraParams: {start: 0, limit: 200},
                reader: {type: 'json', root: 'data', totalProperty: 'total'}
            },
            listeners: {
                load: function (st) {
                    st.each(function (r) {
                        if (!r.get('fullName')) {
                            r.set('fullName', (r.get('strFIRSTNAME') || '') + ' ' + (r.get('strLASTNAME') || ''));
                        }
                    });
                    ajouterTous('lgUSERID', 'fullName', 'Toutes les caissières')(st);
                }
            }
        });
        const natureventeStore = new Ext.data.Store({
            model: 'testextjs.model.caisse.Nature',
            pageSize: null,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/common/natures',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }
        });
        const vente = Ext.create('Ext.data.Store', {
            model: 'testextjs.model.caisse.Vente',
            autoLoad: false,
            pageSize: 15,
            proxy: {
                type: 'ajax',
                url: '../api/v1/ventestats',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }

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
                            labelWidth: 15,
                            flex: 0.8,
                            submitFormat: 'Y-m-d',
                            maxValue: new Date(),
                            format: 'd/m/Y',
                            value: new Date()

                        }, '-',

                        {
                            xtype: 'datefield',
                            fieldLabel: 'Au',
                            itemId: 'dtEnd',
                            plugins: [{ptype: 'champperiode', debut: 'dtStart', declencher: 'rechercher', largeur: 205}], /* retour du 22/11 : un seul selecteur de periode, 205 px comme en facturation (cases Du / Au dans le calendrier) */
                            labelWidth: 15,
                            flex: 0.8,
                            submitFormat: 'Y-m-d',
                            maxValue: new Date(),
                            format: 'd/m/Y',
                            value: new Date()

                        },
                        '-', {

                            xtype: 'timefield',
                            fieldLabel: 'De',
                            itemId: 'hStart',
                            emptyText: 'Heure debut(HH:mm)',
                            flex: 0.6,
                            labelWidth: 15,
                            increment: 30,
                            value: '00:00',
                            format: 'H:i'
                        }, '-',
                        {

                            xtype: 'timefield',
                            fieldLabel: 'A',
                            itemId: 'hEnd',
                            emptyText: 'Heure fin(HH:mm)',
                            flex: 0.6,
                            labelWidth: 15,
                            increment: 30,
                            value: '23:59',
                            format: 'H:i'
                        }, '-',
                        {
                            xtype: 'combobox',
                            itemId: 'nature',
                            fieldLabel: 'Nature.vente',
                            store: natureventeStore,
                            editable: false,
                            flex: 1.2,
                            labelWidth: 70,
                            valueField: 'lgNATUREVENTEID',
                            displayField: 'strLIBELLE',
                            typeAhead: false,
                            queryMode: 'remote',
                            emptyText: 'Selectionner la nature ...'

                        },

                        '-',

                        {
                            xtype: 'textfield',
                            itemId: 'query',
                            flex: 1.2,
                            enableKeyEvents: true,
                            emptyText: 'Recherche'
                        }, '-',

                        // Applique en un geste les bornes d'une garde enregistree. Cet ecran
                        // gere les heures : la garde y est donc rendue EXACTEMENT, nuit comprise.
                        {xtype: 'selecteurgarde'}, '-',
                        {
                            text: 'rechercher',
                            tooltip: 'rechercher',
                            itemId: 'rechercher',
                            scope: this,
                            iconCls: 'searchicon'
                        }
                    ]
                },
                /* Seconde ligne : les filtres ajoutes. Une seule barre ne tenait plus en largeur sur
                 * les postes de caisse, ou l'ecran est souvent en 1366 points. */
                {
                    xtype: 'toolbar',
                    dock: 'top',
                    items: [
                        {
                            xtype: 'combobox',
                            itemId: 'lgTypeVenteId',
                            fieldLabel: 'Type.vente',
                            labelWidth: 65,
                            store: typeVenteStore,
                            editable: false,
                            flex: 1.2,
                            valueField: 'lgTYPEVENTEID',
                            displayField: 'strDESCRIPTION',
                            typeAhead: false,
                            queryMode: 'local',
                            emptyText: 'Tous les types'
                        }, '-',
                        {
                            xtype: 'combobox',
                            itemId: 'modeReglementId',
                            fieldLabel: 'Règlement',
                            labelWidth: 65,
                            store: modeReglementStore,
                            editable: false,
                            flex: 1.2,
                            valueField: 'id',
                            displayField: 'libelle',
                            typeAhead: false,
                            queryMode: 'local',
                            emptyText: 'Tous les modes'
                        }, '-',
                        {
                            xtype: 'combobox',
                            itemId: 'caissierId',
                            fieldLabel: 'Caissière',
                            labelWidth: 65,
                            store: caissierStore,
                            editable: false,
                            flex: 1.2,
                            valueField: 'lgUSERID',
                            displayField: 'fullName',
                            typeAhead: false,
                            queryMode: 'local',
                            emptyText: 'Toutes les caissières'
                        }, '-',
                        {
                            /* retours du 10/10 : poste d'ou la vente a ete saisie ou encaissee (nom ou adresse IP) */
                            xtype: 'combobox',
                            itemId: 'posteVente',
                            fieldLabel: 'Poste',
                            labelWidth: 40,
                            flex: 1,
                            store: Ext.create('Ext.data.Store', {fields: ['poste'], autoLoad: true,
                                proxy: {type: 'ajax', url: '../api/v1/ventestats/postes', reader: {type: 'json', root: 'data'}}}),
                            valueField: 'poste',
                            displayField: 'poste',
                            queryMode: 'local',
                            anyMatch: true,
                            /* Entree sur un texte absent de la liste (adresse IP...) : on cherche ce texte, sans
                               completer ni prendre d'office le premier poste propose */
                            typeAhead: false,
                            autoSelect: false,
                            emptyText: 'Tous les postes',
                            tooltip: 'Ventes saisies ou encaissées depuis ce poste',
                            listeners: {
                                /* retours du 25/10 (point 4) : liste relue a chaque ouverture (un poste apparu depuis
                                   l'ouverture de l'ecran y figure aussitot) */
                                expand: function (c) {
                                    c.getStore().load();
                                }
                            }
                        }, '->',
                        {
                            /* suite du plan du 27/12, point 9 : montre seulement a qui a le droit P_CONTROLE_DUPLICATAS */
                            text: 'Réimpressions',
                            tooltip: 'Qui réimprime les tickets, combien de fois et pour quelles ventes',
                            itemId: 'controleReimpressions',
                            hidden: true,
                            icon: 'resources/images/icons/fam/printer.png'
                        },
                        {
                            text: 'Exporter en Excel',
                            tooltip: 'Exporter la liste filtrée dans un fichier Excel',
                            itemId: 'exporterExcel',
                            icon: 'resources/images/icons/fam/excel_csv.png'
                        },
                        {
                            /* demande du 04/12 : la liste filtree en PDF, client compris */
                            text: 'Imprimer en PDF',
                            tooltip: 'Imprimer la liste filtrée (PDF)',
                            itemId: 'imprimerPdf',
                            icon: 'resources/images/icons/fam/iconpdf.png'
                        }
                    ]
                }

            ],
            items: [
                {
                    xtype: 'gridpanel',
                    store: vente,
                    listeners: {
                        /* Plan du 08/11, point 4 : clic sur le repere d'une vente liee : detail de l'autre vente */
                        cellclick: function (view, td, colIndex, rec, tr, rowIndex, e) {
                            var cible = e.getTarget('[data-vente-liee]');
                            if (!cible) {
                                return;
                            }
                            e.stopEvent();
                            Ext.Ajax.request({
                                method: 'GET',
                                url: '../api/v1/ventestats/find-one/' + encodeURIComponent(cible.getAttribute('data-vente-liee')),
                                success: function (response) {
                                    var result = Ext.JSON.decode(response.responseText, true);
                                    if (result && result.data) {
                                        Ext.create('testextjs.view.vente.DetailVente', {vente: result.data}).show();
                                    }
                                }
                            });
                        }
                    },
                    viewConfig: {
                        forceFit: true,
                        columnLines: true,
                        animCollapse: false,
                        hideable: false,
                        draggable: false
                    },
                    columns: [
                        {
                            sortable: false,
                            menuDisabled: true,
                            header: 'Reference',
                            dataIndex: 'strREF',
                            itemId: 'colReference',
                            flex: 0.8,
                            minWidth: 128,
                            /* Plan du 08/11, point 4 : vente scindee (assurance + comptant) : repere « ⇄ » sur les deux
                               ventes du couple ; info-bulle = l'autre vente ; clic = son detail */
                            renderer: function (v, m, rec) {
                                var ref = Ext.String.htmlEncode(v || ''), liee = rec.get('venteLiee');
                                if (!liee) {
                                    return ref;
                                }
                                var autre = Ext.String.htmlEncode(rec.get('venteLieeRef') || liee);
                                /* retour du 25/11 : le numero de l'autre vente du couple est ecrit a cote du repere
                                   (il n'etait que dans l'info-bulle) ; le clic sur l'un ou l'autre ouvre son detail */
                                /* retour du 28/12 : sous la reference ; a cote, il sortait de la colonne et ne se voyait plus */
                                return ref + '<br><span class="vente-liee" data-vente-liee="' + Ext.String.htmlEncode(liee) + '"'
                                        + ' data-qtip="Vente scindée (assurance + comptant) : vente liée n° ' + autre + '.<br>Clic : voir son détail."'
                                        + ' style="cursor:pointer;display:inline-block;padding:0 5px;border-radius:8px;background:#e3eefc;'
                                        + 'color:#1f5fae;font-weight:bold;font-size:11px;line-height:15px">&#8644; ' + autre + '</span>';
                            }
                        },
                        {
                            sortable: false,
                            menuDisabled: true,
                            header: 'Type.Vente',
                            dataIndex: 'strTYPEVENTE',
                            itemId: 'colTypeVente',
                            align: 'center',
                            flex: 0.4,
                            /* demande du 28/10 (point 10) : Comptant / Assurance au lieu de VNO / VO */
                            renderer: function (v) {
                                return window.PrestigeLibelleVente ? PrestigeLibelleVente.renderer(v) : Ext.String.htmlEncode(v || '');
                            }
                        },
                        {
                            /* demande du 04/12 : le client de la vente (assure ou client associe a une vente au comptant) ;
                               coupe selon la place, l'infobulle le donne en entier ; vide pour une vente sans client */
                            sortable: false,
                            menuDisabled: true,
                            header: 'Client',
                            itemId: 'colClient',
                            dataIndex: 'clientFullName',
                            flex: 0.9,
                            tdCls: 'vf-client',
                            renderer: function (v, meta) {
                                const nom = Ext.String.trim(v || '');
                                if (!nom) {
                                    return '';
                                }
                                meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(nom)) + '"';
                                return Ext.String.htmlEncode(nom);
                            }
                        }
                        , {
                            sortable: false,
                            menuDisabled: true,
                            header: 'Montant',
                            xtype: 'numbercolumn',
                            dataIndex: 'intPRICE',
                            align: 'right',
                            flex: 0.6,
                            format: '0,000.',
                            /* retour du 25/11 : vente scindee (assurance + comptant) : les montants des deux ventes du
                               couple en bleu ; les autres ventes comme avant */
                            renderer: function (v, m, rec) {
                                var t = Ext.util.Format.number(v, '0,000.');
                                return rec.get('venteLiee') ? '<span class="vf-montant-liee" style="color:#1f5fae">' + t + '</span>' : t;
                            }
                        },
                        {
                            sortable: false,
                            menuDisabled: true,
                            header: 'Différé',
                            xtype: 'numbercolumn',
                            dataIndex: 'intPRICERESTE',
                            align: 'right',
                            flex: 0.6,
                            format: '0,000.'

                        },

                        {
                            /* retours du 11/10 : date et heure dans une seule colonne */
                            sortable: false,
                            menuDisabled: true,
                            header: 'Date',
                            itemId: 'colDateHeure',
                            dataIndex: 'dtUPDATED',
                            flex: 0.9,
                            align: 'center',
                            renderer: function (v, meta, r) {
                                return Ext.String.trim((v || '') + ' ' + (r.get('heure') || ''));
                            }
                        }

                        , {
                            sortable: false,
                            menuDisabled: true,
                            header: 'Vendeur',
                            dataIndex: 'userVendeurName',
                            flex: 1
                        },

                        {
                            sortable: false,
                            menuDisabled: true,
                            header: 'Caissier',
                            dataIndex: 'userCaissierName',
                            flex: 1
                        },
                        {
                            /* retours du 11/10 : poste de saisie de la vente ; le nom est coupe selon la place,
                               l'infobulle le donne en entier avec le poste d'encaissement */
                            sortable: false,
                            menuDisabled: true,
                            header: 'P',
                            itemId: 'colPoste',
                            tooltip: 'Poste de saisie',
                            dataIndex: 'posteSaisie',
                            flex: 0.6,
                            tdCls: 'vf-poste',
                            renderer: function (v, meta, r) {
                                const enc = r.get('posteEncaissement');
                                const info = 'Saisie : ' + (v || 'non connu')
                                        + (enc ? '<br>Encaissement : ' + enc : '');
                                meta.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(info) + '"';
                                /* retour du 25/11 : le nom du poste en gras */
                                return v ? '<span class="vf-poste-nom" style="font-weight:bold">' + Ext.String.htmlEncode(v) + '</span>' : '';
                            }
                        },
                        {
                            /* Une seule colonne pour toutes les actions (retour du 05/10) : une colonne par icone laissait
                               des cases vides la ou une icone est masquee, et la ligne survolee paraissait coupee. Memes
                               icones, memes conditions d'affichage, memes evenements vers le controleur. */
                            xtype: 'actioncolumn',
                            itemId: 'actionsVente',
                            /* demande du 29/10 (point 6) : les 11 emplacements d'icone (les icones masquees gardent leur place
                               pour l'alignement des lignes) tiennent dans la colonne : a 300 px, les dernieres (« Voir détail »,
                               « Exporter ») etaient coupees selon l'ecran ; 11 x 32 px (icone hors theme) + marge */
                            /* plan du 08/12, point 7 : 12 emplacements (« Aperçu du ticket ») ; demande du 16/12 : 13
                               (« Annuler à la date de la vente ») */
                            width: 424,
                            minWidth: 424,
                            align: 'right',
                            sortable: false,
                            menuDisabled: true,
                            items: [{
                                    icon: 'resources/images/icons/fam/printer.png',
                                    tooltip: 'Réimprimer le ticket',
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('printTicket', view, rowIndex, colIndex, item, e, record, row);
                                    }
                                },
                                {
                                    /* plan du 08/12, point 7 : voir le ticket avant de le réimprimer */
                                    icon: 'resources/images/icons/fam/loupe.png',
                                    tooltip: 'Aperçu du ticket',
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('apercuTicket', view, rowIndex, colIndex, item, e, record, row);
                                    }
                                },
                                {
                                    icon: 'resources/images/icons/printergreen.png',
                                    tooltip: 'ticket vente modifiée',
                                    getClass: function (value, metadata, record) {
                                        if (record.get('copy')) {
                                            return '';
                                        }

                                        return 'x-hide-display';
                                    },
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('ticketModifie', view, rowIndex, colIndex, item, e, record, row);
                                    }
                                },
                                {
                                    icon: 'resources/images/icons/fam/delete.gif',
                                    tooltip: 'Annuler.Vente',
                                    getClass: function (value, metadata, record) {

                                        if (!record.get('beCancel')) {
                                            return 'x-hide-display';
                                        } else {
                                            if (record.get('cancel')) {
                                                return 'x-hide-display';
                                            } else {
                                                if (record.get('intPRICE') <= 0) {
                                                    return 'x-hide-display';
                                                } else {
                                                    return '';
                                                }
                                            }
                                        }
                                    },
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('remove', view, rowIndex, colIndex, item, e, record, row);
                                    }
                                },
                                {
                                    /* demande du 16/12 : annulation d'une vente d'un jour passe, datee du jour de la vente
                                       (droit P_BT_ANNULER_VENTE_DATEE, recul limite) ; l'ecran lit le droit a l'ouverture */
                                    icon: 'resources/images/icons/fam/calendar.png',
                                    tooltip: 'Annuler à la date de la vente',
                                    getClass: function (value, metadata, record) {
                                        const ctr = testextjs.app.getController('VenteFinisCtr');
                                        return ctr && ctr.annulationDateePossible(record) ? 'annuler-vente-datee' : 'x-hide-display';
                                    },
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('removeDatee', view, rowIndex, colIndex, item, e, record, row);
                                    }
                                },
                                {
                                    icon: 'resources/images/icons/fam/printer.png',
                                    tooltip: 'Re-imprimer la facture',
                                    getClass: function (value, metadata, record) {

                                        if (record.get('cancel')) {
                                            return 'x-hide-display';
                                        } else {
                                            if (record.get('intPRICE') <= 0) {
                                                return 'x-hide-display';
                                            } else {
                                                return '';
                                            }
                                        }
                                    },
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('facture', view, rowIndex, colIndex, item, e, record, row);
                                    }
                                },
                                {
                                    icon: 'resources/images/icons/fam/folder_go.png',
                                    tooltip: 'Generer une suggestion pour la vente',
                                    getClass: function (value, metadata, record) {
                                        // plan du 06/11, point 9 : bouton cache pour tout le monde
                                        if (testextjs.view.vente.VentesFinis.SUGGESTION_MASQUEE) {
                                            return 'x-hide-display';
                                        }
                                        if (record.get('intPRICE') <= 0) {
                                            return 'x-hide-display';
                                        } else {
                                            if (record.get('cancel')) {
                                                return 'x-hide-display';
                                            } else {
                                                return '';
                                            }

                                        }
                                    },
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('onSuggestion', view, rowIndex, colIndex, item, e, record, row);
                                    }
                                },
                                {
                                    icon: 'resources/images/icons/fam/excel_csv.png',
                                    tooltip: 'Exporter en csv les produits vendus',
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('toExport', view, rowIndex, colIndex, item, e, record, row);
                                    },
                                    getClass: function (value, metadata, record) {

                                        if (record.get('lgTYPEVENTEID') === "5") {
                                            return '';
                                        } else {
                                            return 'x-hide-display'; //cache l'icone
                                        }
                                    }
                                },
                                {
                                    icon: 'resources/images/icons/fam/page_white_edit.png',
                                    tooltip: 'Modifier',
                                    menuDisabled: true,
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('toEdit', view, rowIndex, colIndex, item, e, record, row);
                                    },
                                    getClass: function (value, metadata, record) {
                                        if (record.get('intPRICE') > 0 && !record.get('cancel') && record.get('modification')) {
                                            return '';
                                        }
                                        return 'x-hide-display';
                                    }

                                },
                                {
                                    icon: 'resources/images/icons/editer.png',
                                    tooltip: 'Modifier info client',
                                    menuDisabled: true,
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('toClientOrTp', view, rowIndex, colIndex, item, e, record, row);
                                    },
                                    getClass: function (value, metadata, record) {
                                        if (record.get('intPRICE') > 0 && !record.get('cancel') && record.get('modificationClientTp') && (record.get('strTYPEVENTE') !== "VNO")) {
                                            return '';
                                        }
                                        return 'x-hide-display';
                                    }

                                },
                                {
                                    icon: 'resources/images/icons/fam/table_refresh.png',
                                    tooltip: 'Modifier la date',
                                    menuDisabled: true,
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('onUpdateDate', view, rowIndex, colIndex, item, e, record, row);
                                    },
                                    getClass: function (value, metadata, record) {
                                        if (record.get('intPRICE') > 0 && !record.get('cancel') && record.get('modificationVenteDate') && (record.get('strTYPEVENTE') === "VO")) {
                                            return '';
                                        }
                                        return 'x-hide-display';
                                    }

                                },
                                {
                                    icon: 'resources/images/download.png',
                                    tooltip: 'Exporter',

                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('toExportToJson', view, rowIndex, colIndex, item, e, record, row);
                                    },
                                    getClass: function (value, metadata, record) {
                                        if (record.get('intPRICE') > 0 && !record.get('cancel') && record.get('canexport')) {
                                            return '';
                                        }
                                        return 'x-hide-display';
                                    }

                                },
                                {
                                    icon: 'resources/images/icons/fam/application_view_list.png',
                                    tooltip: 'Voir détail',
                                    handler: function (view, rowIndex, colIndex, item, e, record, row) {
                                        this.fireEvent('goto', view, rowIndex, colIndex, item, e, record, row);
                                    }


                                }]
                        }
                    ],

                    bbar: {
                        xtype: 'pagingtoolbar',
                        store: vente,
                        dock: 'bottom',
                        displayInfo: true

                    }
                }]
        });
        me.callParent(arguments);
    }
});


