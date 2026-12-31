/* global Ext */

var url_services_transaction_order = '../webservices/commandemanagement/order/ws_transaction.jsp?mode=';
var url_services_pdf_fiche_etiquette = '../Etiquete';
var Me_Workflow;
var Omode;
var lg_BON_LIVRAISON_ID_2, str_REF_LIVRAISON;
var ref;
var famille_id_search;
var in_total_vente;
var int_total_formated;
var str_TYPE_TRANSACTION;
var DISPLAYFILTER;

Ext.util.Format.decimalSeparator = ',';
Ext.util.Format.thousandSeparator = '.';

function amountformat(val) {
    return Ext.util.Format.number(val, '0,000.');
}

Ext.define('testextjs.view.commandemanagement.bonlivraison.action.add', {
    extend: 'Ext.form.Panel',
    requires: [
        'Ext.selection.CellModel', 'Ext.grid.*', 'Ext.form.*', 'Ext.layout.container.Column',
        'testextjs.model.Famille', 'testextjs.model.Grossiste', 'testextjs.model.BonLivraisonDetail',
        'testextjs.view.commandemanagement.bonlivraison.BonLivraisonManager',
        'testextjs.view.commandemanagement.AvoirsBonFenetre',
        'testextjs.view.commandemanagement.ReserveApresEntreeFenetre'
    ],
    config: {
        odatasource: '', parentview: '', mode: '', titre: '', plain: true,
        maximizable: true, closable: false, nameintern: '', checkLot: false, gestionLot: false
    },
    xtype: 'bonlivraisondetail',
    id: 'bonlivraisondetailID',
    frame: true,
    title: 'Details du bon de livraison',
    bodyPadding: 5,
    layout: 'column',

    initComponent: function () {
        Me_Workflow = this;
        var itemsPerPageGrid = 10;
        famille_id_search = "";
        in_total_vente = 0;
        int_total_formated = 0;
        str_TYPE_TRANSACTION = "ALL";
        DISPLAYFILTER = this.getOdatasource().DISPLAYFILTER;
        str_REF_LIVRAISON = this.getOdatasource().str_REF_LIVRAISON;
        ref = this.getNameintern();
        lg_BON_LIVRAISON_ID_2 = this.getNameintern();

        var store_type = new Ext.data.Store({
            fields: ['str_TYPE_TRANSACTION', 'str_desc'],
            data: [
                {str_TYPE_TRANSACTION: 'PRIX', str_desc: 'PRIX DE VENTE BL DIFFERENT DU PRIX EN MACHINE'},
                {str_TYPE_TRANSACTION: 'QTEZERO', str_desc: 'QUANTITE RECUE EGAL A ZERO'},
                {str_TYPE_TRANSACTION: 'ALL', str_desc: 'Tous'}
            ]
        });

        var store_datecontrol = new Ext.data.Store({
            fields: ['name', 'value'],
            data: [{name: true, value: 'Produits avec contrôle de date de péremption'}, {name: false, value: 'Tous'}]
        });

        const store_details_livraison = new Ext.data.Store({
            model: 'testextjs.model.BonLivraisonDetail',
            pageSize: itemsPerPageGrid,
            autoLoad: false,
            remoteSort: true,
            sorters: [{property: 'lg_FAMILLE_NAME', direction: 'ASC'}],
            proxy: {
                type: 'ajax',
                url: '../api/v1/commande/bon/items/' + this.getNameintern(),
                reader: {type: 'json', root: 'data', totalProperty: 'total'},
                timeout: 240000,
                simpleSortMode: true
            },
            listeners: {
                beforeload: function (st, op) {
                    op.params = op.params || {};
                    op.params.sort = 'lg_FAMILLE_NAME';
                    op.params.dir = 'ASC';
                },
                load: function () {
                    // Apres chaque rechargement (recherche, modification produit...),
                    // le focus revient dans le champ de recherche du tableau produits.
                    var champRech = Ext.getCmp('rechercherDetail');
                    if (champRech && champRech.rendered) {
                        champRech.focus(true, 150);
                    }
                }
            }
        });

        Ext.apply(this, {
            width: '98%',
            cls: 'screen-wrap',
            fieldDefaults: {labelAlign: 'left', labelWidth: 150, anchor: '100%', msgTarget: 'side'},
            layout: {type: 'vbox', align: 'stretch', padding: 10},
            // Pas de flex par defaut : il etait pose sur TOUS les enfants, barre de boutons
            // comprise, et les trois zones se partageaient la hauteur en parts egales. Sur un
            // ecran plein page, les infos generales devenaient un immense cadre vide et le
            // detail de la commande etait ecrase. Le cadre du haut prend sa hauteur naturelle,
            // le detail recoit la place restante.
            id: 'panelID',
            items: [
                {
                    xtype: 'fieldset',
                    title: '<span class="ig-title">Infos Générales</span>',
                    collapsible: true,
                    border: false,
                    frame: false,
                    cls: 'ig-card ig-simple',
                    layout: 'column',
                    defaults: {
                        xtype: 'container',
                        layout: {type: 'vbox', align: 'stretch'},
                        defaults: {xtype: 'component', cls: 'ig-row'},
                        padding: '0 16 0 0'
                    },
                    items: [
                        {
                            columnWidth: 1 / 3,
                            items: [
                                {html: '<span class="ig-label">Répartiteur</span> <span id="ig_repartiteur" class="ig-value"></span>'},
                                {html: '<span class="ig-label">Numéro BL</span> <span id="ig_bl" class="ig-value"></span>'},
                                {html: '<span class="ig-label">Date</span> <span id="ig_date" class="ig-value"></span>'}
                            ]
                        },
                        {
                            columnWidth: 1 / 3,
                            items: [
                                {html: '<span class="ig-label">Montant HT</span> <span id="ig_mht" class="ig-value"></span><span id="ig_frais" class="ig-frais" style="margin-left:6px;color:#5a6b7d;font-size:11px"></span>'},
                                /* demande du 24/12 : frais d'expedition saisis ici si la case du grossiste est cochee (0 admis) */
                                {
                                    xtype: 'container', id: 'zoneFraisBon', hidden: true, layout: {type: 'hbox', align: 'middle'}, margin: '0 0 2 0',
                                    items: [
                                        {
                                            xtype: 'textfield', id: 'fraisExpeditionBon', fieldLabel: 'Frais d\'expédition', labelCls: 'ig-label', labelWidth: 170, width: 300,
                                            emptyText: 'Obligatoire', maskRe: /[0-9]/, maxLength: 9, enforceMaxLength: true, readOnly: true, msgTarget: 'none', enableKeyEvents: true,
                                            listeners: {
                                                blur: function () {
                                                    Me_Workflow.enregistrerFrais(null, true);
                                                },
                                                specialkey: function (c, e) {
                                                    if (e.getKey() === e.ENTER) {
                                                        e.stopEvent();
                                                        Me_Workflow.enregistrerFrais();
                                                    }
                                                }
                                            }
                                        },
                                        {xtype: 'component', id: 'infoFraisBon', flex: 1, margin: '0 0 0 8', style: 'font-size:11px;line-height:13px'}
                                    ]
                                },
                                {html: '<span class="ig-label">TVA</span> <span id="ig_tva" class="ig-value"></span>'},
                                {html: '<span class="ig-label">Montant TTC</span> <span id="ig_ttc" class="ig-value"></span>'}
                            ]
                        },
                        {
                            /* retours du 25/10 (point 10) : libelles a gauche des champs, 3 lignes comme les deux autres
                               colonnes (ils etaient au-dessus : 6 lignes, le cadre perdait de la hauteur) */
                            columnWidth: 1 / 3,
                            layout: {type: 'anchor'},
                            /* retour du 31/10 : libelles en 16 px gras plus larges que 150 px (« Code de l'étiquette »
                               empietait sur sa valeur) */
                            defaults: {anchor: '100%', labelWidth: 195, labelCls: 'ig-label', margin: '0 0 2 0'},
                            items: [
                                {
                                    xtype: 'numberfield',
                                    fieldLabel: 'Impression à partir de',
                                    cls: 'ig-number',
                                    name: 'int_NUMBER_ETIQUETTE',
                                    id: 'int_NUMBER_ETIQUETTE',
                                    minValue: 1, maxValue: 65, value: 1
                                },
                                {
                                    xtype: 'combobox',
                                    fieldLabel: 'Modèle d\'étiquette',
                                    name: 'modele_ETIQUETTE_BL',
                                    id: 'modele_ETIQUETTE_BL',
                                    store: [
                                        ['', 'Défaut (configuration)'],
                                        ['CARRE_38X21_2', 'Carré 38 x 21,2 mm (sans espace)'],
                                        ['ARRONDI_38X21', 'Arrondi 38 x 21 mm'],
                                        ['CARRE_38_1X21_2', 'Carré 38,1 x 21,2 mm (avec espaces)'],
                                        ['PERSONNALISE', 'Personnalisé (configuration)']
                                    ],
                                    queryMode: 'local',
                                    editable: false,
                                    forceSelection: true,
                                    value: ''
                                },
                                /* retours du 10/10 (point 5) : code de l'etiquette, code-barres ou 2D GS1 */
                                {
                                    xtype: 'combobox', fieldLabel: 'Code de l\'étiquette', name: 'code_ETIQUETTE_BL', id: 'code_ETIQUETTE_BL',
                                    store: [['', 'Défaut (configuration)'], ['CODE128', 'Code-barres du CIP'],
                                        ['QR', 'QR code GS1 (EAN, lot, péremption, CIP)'], ['DATAMATRIX', 'DataMatrix GS1 (EAN, lot, péremption, CIP)']],
                                    queryMode: 'local', editable: false, forceSelection: true, value: '',
                                    tooltip: 'Code imprimé : code-barres du CIP, ou code 2D GS1 lisible à la vente'
                                }
                            ]
                        }
                    ]
                },
                {
                    xtype: 'fieldset',
                    title: '<span class="ig-title">Detail(s) de la Commande</span>',
                    collapsible: true,
                    cls: 'dg-card',
                    // seul cadre a recevoir la place restante ; minHeight garde les 370 px
                    // d'origine si l'ecran venait a etre affiche en hauteur automatique
                    flex: 1,
                    minHeight: 370,
                    layout: 'fit',
                    items: [
                        {
                            xtype: 'gridpanel',
                            id: 'gridpanelID',
                            cls: 'my-grid-header',
                            store: store_details_livraison,
                            /* livre non facture (25/12) : la quantite se saisit dans la colonne « NON FACT. » */
                            plugins: [Ext.create('Ext.grid.plugin.CellEditing', {pluginId: 'saisieNonFacture', clicksToEdit: 1,
                                    listeners: {
                                        beforeedit: function () {
                                            /* une saisie a la fois : le montant affiche est toujours celui de la derniere */
                                            return Me_Workflow.saisieNonFactureAdmise === true && !Me_Workflow.nonFactureEnvois;
                                        },
                                        validateedit: function (ed, c) {
                                            var v = String(c.value === null ? '' : c.value) || '0';
                                            if (!/^\d+$/.test(v) || Number(v) > c.record.get('int_QTE_CMDE')) {
                                                Me_Workflow.infoNonFacture('Quantité non facturée : entre 0 et ' + c.record.get('int_QTE_CMDE') + '.', true);
                                                return false;
                                            }
                                            c.value = Number(v);
                                        },
                                        edit: function (ed, c) {
                                            if (Number(c.originalValue) === c.value) {
                                                c.record.commit();
                                            } else {
                                                Me_Workflow.enregistrerNonFacture(c.record, Number(c.originalValue) || 0, c.value);
                                            }
                                        }
                                    }})],
                            columns: [
                                {text: 'Details Suggestion Id', flex: 1, sortable: true, hidden: true, dataIndex: 'lg_BON_LIVRAISON_DETAIL', id: 'lg_BON_LIVRAISON_DETAIL'},
                                {text: 'Famille', flex: 1, sortable: true, hidden: true, dataIndex: 'lg_FAMILLE_ID'},
                                {xtype: 'rownumberer', text: '#', hidden: false, width: 40, sortable: true},
                                {text: 'CIP', flex: 1, sortable: true, dataIndex: 'lg_FAMILLE_CIP'},
                                {text: 'LIBELLE', flex: 2, sortable: true, dataIndex: 'lg_FAMILLE_NAME'},
                                {text: 'PMP', flex: 1, sortable: true, renderer: amountformat, align: 'right', dataIndex: 'dbl_PRIX_MOYEN_PONDERE'},
                                {text: 'PRIX.ACHAT', flex: 1, sortable: true, renderer: amountformat, align: 'right', dataIndex: 'int_PAF'},
                                {text: 'PRIX.VENTE', flex: 1, sortable: true, renderer: amountformat, align: 'right', dataIndex: 'int_PRIX_VENTE'},
                                {header: 'Q.CDE', dataIndex: 'int_QTE_CMDE', align: 'center', flex: 1},
                                {header: 'Q.RECUE', dataIndex: 'int_QTE_RECUE', align: 'center', flex: 1,
                                    renderer: function (value, metadata, record) {
                                        if (record.get('int_QTE_CMDE') > record.get('int_QTE_RECUE')) {
                                            value = '<span style="color:red; font-weight: bold;">' + value + '</span>';
                                        }
                                        return value;
                                    }
                                },
                                {header: 'UG', dataIndex: 'lg_FAMILLE_PRIX_ACHAT', align: 'right', flex: 1},
                                {header: 'NON FACT.', dataIndex: 'nonFacturee', align: 'center', flex: 1, id: 'colNonFacturee', sortable: false,
                                    tooltip: 'Boîtes livrées que le grossiste n\'a pas facturées : cliquer pour saisir',
                                    editor: {xtype: 'textfield', maskRe: /[0-9]/, maxLength: 6, enforceMaxLength: true, selectOnFocus: true},
                                    renderer: function (v, m) {
                                        m.style = Me_Workflow.saisieNonFactureAdmise ? 'background:#fffbe6;cursor:text' : '';
                                        return v > 0 ? '<b style="color:#b45309">' + v + '</b>' : '';
                                    }
                                },
                                {header: 'RELICAT', dataIndex: 'int_QTE_MANQUANT', flex: 1,
                                    renderer: function (val) {
                                        if (val < 0) {
                                            val = '<span style="color:red; font-weight: bold;">' + val + '</span>';
                                        }
                                        return val;
                                    }
                                },
                                {
                                    header: 'LOTS',
                                    dataIndex: 'lots',
                                    align: 'center',
                                    flex: 1
                                },
                                {
                                    header: 'DATE DE PEREMPTION',
                                    dataIndex: 'datePeremption',
                                    align: 'center',
                                    flex: 1
                                },
                                {
                                    xtype: 'actioncolumn',
                                    width: 30,
                                    sortable: false,
                                    menuDisabled: true,
                                    items: [{
                                            icon: 'resources/images/icons/fam/page_white_edit.png',
                                            tooltip: 'Modifier Article',
                                            scope: this,
                                            handler: this.managePrice
                                        }]
                                },
                                {xtype: 'actioncolumn', width: 30, sortable: false, menuDisabled: true,
                                    items: [{
                                            icon: 'resources/images/icons/fam/add.png',
                                            tooltip: 'Ajout de lot',
                                            scope: this,
                                            handler: this.onAddProductClick
                                        }]
                                },
                                {xtype: 'actioncolumn', width: 30, sortable: false, menuDisabled: true,
                                    items: [{
                                            icon: 'resources/images/icons/fam/delete.png', tooltip: 'Suppression de lot', scope: this, handler: this.onRemoveLotClick,
                                            getClass: function (v, m, r) {
                                                return (r.get('freeQty') > 0 || r.get('hasLots')) ? '' : 'x-hide-display';
                                            }
                                        }]
                                }
                            ],
                            tbar: [
                                {xtype: 'textfield', cls: 'glass-input', id: 'rechercherDetail', name: 'rechercherDetail', emptyText: 'Recherche', flex: 1,
                                    enableKeyEvents: true,
                                    /* Demande du 13/11 : la recherche part a la touche Entree seulement (meme sur un texte
                                     * inchange ; champ vide + Entree = liste complete). Elle partait pendant la frappe :
                                     * au rechargement, le champ reprenait le curseur texte selectionne et la lettre
                                     * suivante effacait la saisie (« STRIP » devenait « P »). */
                                    listeners: {
                                        specialkey: function (cmp, e) {
                                            if (e.getKey() === e.ENTER) {
                                                Me_Workflow.onRechClick();
                                            }
                                        },
                                        /* Au retour dans le champ, la saisie precedente est selectionnee :
                                         * la frappe suivante la remplace, sans avoir a effacer. */
                                        focus: function (cmp) {
                                            if (cmp.getValue()) {
                                                Ext.defer(function () {
                                                    cmp.selectText();
                                                }, 1);
                                            }
                                        }
                                    }
                                }, '-',
                                {xtype: 'combobox', cls: 'glass-input', name: 'str_TYPE_TRANSACTION', margins: '0 0 0 10', id: 'str_TYPE_TRANSACTION',
                                    store: store_type, valueField: 'str_TYPE_TRANSACTION', displayField: 'str_desc',
                                    typeAhead: true, queryMode: 'local', emptyText: 'Filtre article...', width: 260, cls: 'no-border-field',
                                    listeners: {select: function (cmp) {
                                            str_TYPE_TRANSACTION = cmp.getValue();
                                            Me_Workflow.onRechClick();
                                        }}
                                }, '-',
                                // NOUVEAU BOUTON POUR PRODUITS AVEC QUANTITE UG
                                {
                                    xtype: 'button',
                                    text: 'Verifier les UG saisies',
                                    cls: 'btn-primaryb',
                                    iconCls: 'btn-primary',
                                    margins: '0 0 0 10',
                                    handler: function() {
                                        Me_Workflow.showFreeQtyProducts();
                                    }
                                },
                                '-',
                                {xtype: 'combobox', cls: 'glass-input', margins: '0 0 0 10', store: store_datecontrol,
                                    valueField: 'name', displayField: 'value', typeAhead: true, queryMode: 'local',
                                    hidden: false, width: 260, emptyText: 'Filtre par...',
                                    listeners: {select: function (cmp) {
                                            const value = cmp.getValue();
                                            const store = Ext.getCmp('gridpanelID').getStore();
                                            /* attache a la liste : la page suivante et les autres filtres le gardent */
                                            store.getProxy().setExtraParam('checkDatePeremption', value);
                                            store.loadPage(1);
                                        }}
                                }
                            ],
                            bbar: {
                                xtype: 'pagingtoolbar',
                                pageSize: itemsPerPageGrid,
                                store: store_details_livraison,
                                displayInfo: true,
                                plugins: new Ext.ux.ProgressBarPager()
                            }
                        }
                    ]
                },
                {
                    xtype: 'toolbar',
                    ui: 'footer',
                    dock: 'bottom',
                    border: '0',
                    items: [{xtype: 'component', id: 'infoNonFacture', html: ''}, '->',
                        /* retours du 25/10 (point 10) : boutons au style de « Suivi dossier client » */
                        {text: 'Retour', id: 'btn_cancel', cls: 'ordo-btn', scale: 'medium', iconCls: 'icon-clear-group', margin: '0 8 0 0', scope: this, handler: this.onbtncancel},
                        {text: 'ENTREE EN STOCK', id: 'btn_enterstock', cls: 'ordo-btn-primaire', scale: 'medium', iconCls: 'icon-clear-group', hidden: true, scope: this, handler: this.onbtnenterstock}
                    ]
                }
            ]
        });

        this.callParent();

        this.on('afterlayout', function () {
            this.loadStore();
            const ds = this.getOdatasource() || {};
            const set = function (id, val) {
                const el = Ext.fly(id);
                if (el) {
                    el.setHTML(Ext.htmlEncode(val == null ? '' : String(val)));
                }
            };
            set('ig_repartiteur', ds.str_GROSSISTE_LIBELLE);
            set('ig_bl', ds.str_REF_LIVRAISON);
            set('ig_date', ds.dt_DATE_LIVRAISON);
            set('ig_mht', Ext.util.Format.number(ds.int_MHT || 0, '0,000.'));
            /* plan du 17/12, point 7 : frais d'expedition compris dans le HT */
            set('ig_frais', ds.int_FRAIS_EXPEDITION ? 'dont frais d\'expédition ' + Ext.util.Format.number(ds.int_FRAIS_EXPEDITION, '0,000.') : '');
            set('ig_tva', Ext.util.Format.number(ds.int_TVA || 0, '0,000.'));
            set('ig_ttc', Ext.util.Format.number(ds.int_HTTC || 0, '0,000.'));
            this.checkParamGestionLot();
            this.loadEntreeStockPrivilege();
            this.chargerFrais();
        }, this, {single: true, delay: 50});
    },

    /**
     * Demande du 24/12 : frais d'expedition d'un bon deja cree. Le champ n'est montre que si la case du grossiste est
     * cochee et le bon pas encore entre en stock. frais null = jamais renseignes : le champ reste vide et l'entree en
     * stock attend.
     */
    chargerFrais: function (refus) {
        var me = this, bon = lg_BON_LIVRAISON_ID_2;
        me.fraisBon = null;
        me.fraisLus = false;
        Ext.Ajax.request({
            url: '../api/v1/commande/bons/' + encodeURIComponent(bon) + '/frais-expedition',
            method: 'GET',
            success: function (response) {
                var o = Ext.JSON.decode(response.responseText, true) || {}, champ = Ext.getCmp('fraisExpeditionBon');
                if (!champ || me.isDestroyed || lg_BON_LIVRAISON_ID_2 !== bon || !o.success || !o.actif || !o.ouvert) {
                    return;
                }
                me.fraisBon = {id: bon, valeur: o.frais === undefined ? null : o.frais};
                champ.setValue(me.fraisBon.valeur === null ? '' : String(me.fraisBon.valeur));
                Ext.getCmp('zoneFraisBon').show();
                me.infoFrais(me.fraisBon.valeur === null ? 'À saisir avant l\'entrée en stock (0 si aucun)' : 'Compris dans le montant HT', me.fraisBon.valeur === null);
            },
            /* lecture finie, reussie ou non (non : le serveur refait le controle) : une entree en attente repart */
            callback: function () {
                if (me.isDestroyed || lg_BON_LIVRAISON_ID_2 !== bon) {
                    return;
                }
                var attente = me.fraisLecture;
                me.fraisLus = true;
                me.fraisLecture = null;
                if (attente) {
                    Ext.getCmp('btn_enterstock').enable();
                    me.enregistrerFrais(attente);
                } else if (refus && !me.fraisBon) {
                    /* entree refusee par le serveur et champ impossible a montrer : le refus est dit quand meme */
                    Ext.Msg.alert('Message d\'erreur', refus);
                } else if (refus) {
                    Ext.getCmp('fraisExpeditionBon').focus(true);
                }
            }
        });
    },

    infoNonFacture: function (texte, alerte) {
        var info = Ext.getCmp('infoNonFacture');
        if (info) {
            info.update('<span style="color:' + (alerte ? '#b91c1c;font-weight:bold' : '#15803d') + '">' + Ext.String.htmlEncode(texte) + '</span>');
        }
    },

    /**
     * Livre non facture (25/12) : enregistre la quantite de la ligne ; le montant du bon affiche en haut suit. Refus ou
     * serveur muet : la valeur d'avant revient et la raison est ecrite en bas de l'ecran, aucune fenetre.
     */
    enregistrerNonFacture: function (rec, avant, quantite) {
        var me = this, bon = lg_BON_LIVRAISON_ID_2, bouton = Ext.getCmp('btn_enterstock');
        me.nonFactureEnvois = (me.nonFactureEnvois || 0) + 1;
        bouton.disable();
        var fin = function (o) {
            me.nonFactureEnvois--;
            if (me.isDestroyed || !Ext.getCmp('gridpanelID') || lg_BON_LIVRAISON_ID_2 !== bon) {
                return;
            }
            if (!o.success && !o.msg) {
                /* reponse perdue : la quantite a pu etre ecrite ; pas d'entree en stock sur un montant inconnu */
                rec.commit();
                me.saisieNonFactureAdmise = false;
                me.nonFactureInconnue = bon;
                me.infoNonFacture('Le serveur ne répond pas : revenez à la liste et rouvrez ce bon pour vérifier la quantité non facturée.', true);
                return;
            }
            bouton.enable();
            if (!o.success) {
                rec.set('nonFacturee', avant);
                rec.commit();
                me.infoNonFacture(o.msg, true);
                return;
            }
            rec.commit();
            var ds = me.getOdatasource() || {};
            ds.int_MHT = o.ht;
            ds.int_TVA = o.tva;
            ds.int_HTTC = o.ttc;
            Ext.each([['ig_mht', o.ht], ['ig_tva', o.tva], ['ig_ttc', o.ttc]], function (m) {
                var el = Ext.fly(m[0]);
                if (el) {
                    el.setHTML(Ext.util.Format.number(m[1] || 0, '0,000.'));
                }
            });
            me.infoNonFacture(rec.get('lg_FAMILLE_NAME') + ' : ' + (quantite ? quantite + ' boîte(s) non facturée(s), ' + (o.dejaExclu
                    ? 'déjà hors du montant du BL.' : 'retirée(s) du montant du BL.') : 'tout est facturé.'), false);
        };
        Ext.Ajax.request({
            url: '../api/v1/livre-non-facture/lignes-bl/' + encodeURIComponent(rec.get('lg_BON_LIVRAISON_DETAIL')),
            method: 'PUT', headers: {'Content-Type': 'application/json'}, params: Ext.JSON.encode({quantite: quantite}),
            success: function (r) {
                fin(Ext.JSON.decode(r.responseText, true) || {});
            },
            failure: function () {
                fin({});
            }
        });
    },

    infoFrais: function (texte, alerte) {
        var info = Ext.getCmp('infoFraisBon');
        if (info) {
            info.update('<span style="color:' + (alerte ? '#b91c1c;font-weight:bold' : '#5a6b7d') + '">' + Ext.String.htmlEncode(texte) + '</span>');
        }
    },

    /**
     * Enregistre les frais s'ils ont change, puis appelle {@code suite}. Vide ou refuse : message a cote du champ,
     * curseur dedans, aucune fenetre, {@code suite} n'est pas appelee. {@code discret} : simple sortie du champ (le
     * curseur n'y est pas ramene).
     */
    enregistrerFrais: function (suite, discret) {
        var me = this, champ = Ext.getCmp('fraisExpeditionBon');
        /* case du grossiste pas encore lue : le clic sur « ENTREE EN STOCK » attend la reponse */
        if (suite && !me.fraisLus) {
            me.fraisLecture = suite;
            Ext.getCmp('btn_enterstock').disable();
            return;
        }
        if (!me.fraisBon || !champ) {
            if (suite) {
                suite();
            }
            return;
        }
        /* un envoi en cours (sortie du champ par le clic sur le bouton) : la suite l'attend */
        if (me.fraisEnvoi) {
            me.fraisSuite = suite || me.fraisSuite;
            return;
        }
        var refuser = function (msg) {
            champ.markInvalid(msg);
            me.infoFrais(msg, true);
            if (!discret || suite) {
                champ.focus(true);
            }
        };
        var brut = Ext.String.trim(champ.getValue() || ''), bon = me.fraisBon.id;
        if (brut === '') {
            refuser('Frais d\'expédition obligatoires pour ce grossiste (0 si aucun)');
            return;
        }
        if (!/^\d{1,9}$/.test(brut)) {
            refuser('Frais d\'expédition invalides');
            return;
        }
        if (Number(brut) === me.fraisBon.valeur) {
            champ.clearInvalid();
            me.infoFrais('Compris dans le montant HT', false);
            if (suite) {
                suite();
            }
            return;
        }
        if (champ.readOnly) {
            refuser('Droit « Entrée en stock » nécessaire pour saisir les frais');
            return;
        }
        me.fraisEnvoi = true;
        me.fraisSuite = suite || null;
        var fin = function (o) {
            var apres = me.fraisSuite;
            me.fraisEnvoi = false;
            me.fraisSuite = null;
            if (me.isDestroyed || !Ext.getCmp('fraisExpeditionBon') || lg_BON_LIVRAISON_ID_2 !== bon) {
                return;
            }
            /* reponse perdue : les frais ont pu etre ecrits, la valeur du serveur n'est plus connue ; la prochaine
               saisie part toujours, meme egale a l'ancienne */
            if (!o.success) {
                me.fraisBon.valeur = undefined;
            }
            /* saisie changee pendant l'envoi : elle part a son tour, que cet envoi soit admis ou non */
            var changee = Ext.String.trim(champ.getValue() || '') !== brut;
            if (!o.success && changee) {
                me.enregistrerFrais(apres, !apres);
                return;
            }
            if (!o.success) {
                discret = discret && !apres;
                refuser(o.msg || 'Frais non enregistrés : le serveur ne répond pas');
                return;
            }
            me.fraisBon.valeur = o.frais;
            var ds = me.getOdatasource() || {}, format = function (v) {
                return Ext.util.Format.number(v || 0, '0,000.');
            };
            ds.int_FRAIS_EXPEDITION = o.frais;
            ds.int_MHT = o.ht;
            ds.int_HTTC = o.ttc;
            Ext.each([['ig_mht', format(o.ht)], ['ig_ttc', format(o.ttc)], ['ig_frais', o.frais ? 'dont frais d\'expédition ' + format(o.frais) : '']], function (m) {
                var el = Ext.fly(m[0]);
                if (el) {
                    el.setHTML(Ext.htmlEncode(m[1]));
                }
            });
            champ.clearInvalid();
            me.infoFrais('Enregistrés, compris dans le montant HT', false);
            if (changee) {
                me.enregistrerFrais(apres, !apres);
            } else if (apres) {
                apres();
            }
        };
        Ext.Ajax.request({
            url: '../api/v1/commande/bons/' + encodeURIComponent(bon) + '/frais-expedition',
            method: 'PUT',
            headers: {'Content-Type': 'application/json'},
            params: Ext.JSON.encode({frais: Number(brut)}),
            success: function (response) {
                fin(Ext.JSON.decode(response.responseText, true) || {});
            },
            failure: function () {
                fin({});
            }
        });
    },

    // Affiche le bouton 'ENTREE EN STOCK' uniquement si l'utilisateur detient
    // le privilege 'Autorisation entrée en stock' (controle aussi cote serveur).
    loadEntreeStockPrivilege: function () {
        Ext.Ajax.request({
            url: '../api/v1/commande/entree-stock/autorisation',
            method: 'GET',
            success: function (response) {
                var o = Ext.JSON.decode(response.responseText, true) || {};
                var btn = Ext.getCmp('btn_enterstock');
                if (btn && o.authorize === true) {
                    btn.setVisible(true);
                    Ext.getCmp('fraisExpeditionBon').setReadOnly(false);
                    Me_Workflow.saisieNonFactureAdmise = true;
                    Ext.getCmp('gridpanelID').getView().refresh();
                }
            }
        });
    },

    loadStore: function () {
        Ext.getCmp('gridpanelID').getStore().load({callback: this.onStoreLoad});
    },
    onStoreLoad: function () {},

    managePrice: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        new testextjs.view.commandemanagement.bonlivraison.action.editprice({
            odatasource: rec.data, parentview: this, mode: "editprice",
            titre: "Modification Article [" + rec.get('lg_FAMILLE_NAME') + "]"
        });
    },

    onAddProductClick: function (grid, rowIndex) {
        const rec = grid.getStore().getAt(rowIndex);
        Ext.getCmp('btn_enterstock').enable();
        new testextjs.view.stockmanagement.etatstock.action.add({
            odatasource: rec.data, parentview: this, mode: "create", index: rowIndex,
            titre: "Ajout d'article [" + rec.get('lg_FAMILLE_NAME') + "]",
            reference: rec.get('str_REF_LIVRAISON'),
            directImport: Me_Workflow.getOdatasource().directImport,
            gestionLot: Me_Workflow.getGestionLot(),
        });
    },

    onRemoveLotClick: function (grid, rowIndex) {
        const me = this;
        const rec = grid.getStore().getAt(rowIndex);

        if (!me.getGestionLot()) {
            PrestigeConfirmation.ligne('Message', 'Voullez-vous supprimer la quantité ajoutée ?', function () {
                    Ext.Ajax.request({
                        method: 'PUT',
                        url: '../api/v1/commande/remove-lots',
                        headers: {'Content-Type': 'application/json'},
                        params: Ext.JSON.encode({
                            removeLot: false,
                            idProduit: rec.get('lg_FAMILLE_ID'),
                            refBon: rec.get('str_REF_LIVRAISON'),
                            idBonDetail: rec.get('lg_BON_LIVRAISON_DETAIL')
                        }),
                        success: function () {
                            grid.getStore().reload();
                        },
                        failure: function (response) {
                            console.log("Bug " + response.responseText);
                            Ext.MessageBox.alert('Error Message', response.responseText);
                        }
                    });
                });
        } else {
            new testextjs.view.stockmanagement.etatstock.action.removeLot({
                odatasource: rec.data, parentview: this, mode: "remove",
                titre: "Suppresion de lot de l'article [" + rec.get('lg_FAMILLE_NAME') + "]", reference: ''
            });
        }
    },
    onbtncancel: function () {
        testextjs.app.getController('App').onLoadNewComponentWithDataSource("bonlivraisonmanager", "", "", "");
    },

    onbtnenterstock: function () {
        /* quantite non facturee encore en cours d'enregistrement : le bouton est rendu a la reponse */
        if (this.nonFactureEnvois) {
            return;
        }
        /* reponse perdue : l'ajout d'un lot rend le bouton, mais le montant du bon n'est toujours pas verifie */
        if (this.nonFactureInconnue === lg_BON_LIVRAISON_ID_2) {
            this.infoNonFacture('Rouvrez ce bon avant l\'entrée en stock : la dernière quantité non facturée n\'est pas vérifiée.', true);
            return;
        }
        /* demande du 24/12 : frais d'expedition d'abord, si la case du grossiste est cochee */
        this.enregistrerFrais(function () {
            doEntreeStock(lg_BON_LIVRAISON_ID_2);
        });
    },

    /* La recherche reste attachee a la liste (extraParams) : la pagination et les rechargements (apres la saisie
       des UG, d'un lot...) la gardent, au lieu de revenir a la liste complete sous un champ qui affiche le texte. */
    onRechClick: function () {
        const val = Ext.getCmp('rechercherDetail');
        const store = Ext.getCmp('gridpanelID').getStore();
        store.getProxy().extraParams = Ext.apply(store.getProxy().extraParams || {}, {
            query: (val.getValue() || '').trim(), filtre: str_TYPE_TRANSACTION
        });
        store.loadPage(1);
    },
    checkParamGestionLot: function () {
        const me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/app-params/check/KEY_ACTIVATE_PEREMPTION_DATE',
            success: function (response, options) {
                const result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.gestionLot = result.data;
                }
            }
        });
    },

    // NOUVELLE METHODE POUR AFFICHER LES PRODUITS AVEC UG
    showFreeQtyProducts: function() {
        var me = this;
        var store = Ext.getCmp('gridpanelID').getStore();
        var allFreeQtyProducts = [];
        
        // Fonction récursive pour charger toutes les pages
        function loadAllPages(currentPage) {
            store.loadPage(currentPage, {
                callback: function(records, operation, success) {
                    if (success) {
                        // Filtrer les produits avec freeQty > 0
                        var freeQtyRecords = store.queryBy(function(record) {
                            return record.get('freeQty') > 0;
                        });
                        
                        // Ajouter les produits de cette page
                        freeQtyRecords.each(function(record) {
                            allFreeQtyProducts.push(record.data);
                        });
                        
                        // Vérifier s'il y a encore des pages à charger
                        var totalPages = store.getTotalCount() ? Math.ceil(store.getTotalCount() / store.pageSize) : 0;
                        
                        if (currentPage < totalPages) {
                            // Charger la page suivante
                            loadAllPages(currentPage + 1);
                        } else {
                            // Toutes les pages sont chargées, afficher le popup
                            me.displayFreeQtyPopup(allFreeQtyProducts);
                        }
                    } else {
                        Ext.Msg.alert('Erreur', 'Impossible de charger les données');
                    }
                }
            });
        }
        
        // Commencer le chargement depuis la page 1
        loadAllPages(1);
    },

    // NOUVELLE METHODE POUR AFFICHER LE POPUP
    displayFreeQtyPopup: function(products) {
        if (products.length === 0) {
            Ext.Msg.alert('Information', 'Aucun produit avec quantité ug trouvée.');
            return;
        }
        
        // Créer un store pour le grid
        var store = Ext.create('Ext.data.Store', {
            fields: [
                'lg_FAMILLE_CIP', 
                'lg_FAMILLE_NAME', 
                'int_PAF', 
                'int_PRIX_VENTE', 
                'int_QTE_CMDE',
                'lg_FAMILLE_PRIX_ACHAT',
                'freeQty'
            ],
            data: products
        });
        
        // Créer la fenêtre popup
        var window = Ext.create('Ext.window.Window', {
            title: 'Produits avec UG (' + products.length + ' produit(s))',
            width: 900,
            height: 500,
            layout: 'fit',
            modal: true,
            closeAction: 'hide',
            items: [{
                xtype: 'gridpanel',
                store: store,
                columnLines: true,
                columns: [
                    { 
                        text: 'CIP', 
                        dataIndex: 'lg_FAMILLE_CIP', 
                        flex: 1,
                        sortable: true
                    },
                    { 
                        text: 'DESIGNATION', 
                        dataIndex: 'lg_FAMILLE_NAME', 
                        flex: 2,
                        sortable: true
                    },
                    { 
                        text: 'PRIX ACHAT', 
                        dataIndex: 'int_PAF', 
                        flex: 1,
                        align: 'right',
                        renderer: amountformat,
                        sortable: true
                    },
                    { 
                        text: 'PRIX VENTE', 
                        dataIndex: 'int_PRIX_VENTE', 
                        flex: 1,
                        align: 'right',
                        renderer: amountformat,
                        sortable: true
                    },
                    { 
                        text: 'QTE COMMANDEE', 
                        dataIndex: 'int_QTE_CMDE', 
                        flex: 1,
                        align: 'center',
                        sortable: true
                    },
                    { 
                        text: 'UG', 
                        //dataIndex: 'lg_FAMILLE_PRIX_ACHAT', 
                        dataIndex: 'freeQty', 
                        flex: 1,
                        align: 'right',
                        sortable: true,
                            renderer: function (value) {
                                return '<span style="font-weight: bold; color: blue;">' + value + '</span>';
                            }
                    }/*,
                    { 
                        text: 'QUANTITE LIBRE', 
                        dataIndex: 'freeQty', 
                        flex: 1,
                        align: 'center',
                        sortable: true,
                        renderer: function(value) {
                            return '<span style="color: green; font-weight: bold;">' + value + '</span>';
                        }
                    }*/
                ],
                bbar: {
                    xtype: 'pagingtoolbar',
                    store: store,
                    displayInfo: true
                }
            }],
            buttons: [{
                text: 'Fermer',
                handler: function() {
                    this.up('window').close();
                }
            }]
        });
        
        window.show();
    }
});

function onPdfBLClick(url) {
    window.open(url);
}

function doEntreeStock(lg_BON_LIVRAISON_ID) {
    if (parseInt(Ext.getCmp('int_NUMBER_ETIQUETTE').getValue()) > 65 || parseInt(Ext.getCmp('int_NUMBER_ETIQUETTE').getValue()) < 1) {
        Ext.MessageBox.show({
            title: 'Avertissement', width: 320,
            msg: 'Veuillez renseigner un nombre inférieur ou égal à 65 et supérieur à 0',
            buttons: Ext.MessageBox.OK, icon: Ext.MessageBox.WARNING,
            fn: function (buttonId) {
                if (buttonId === "ok") {
                    Ext.getCmp('int_NUMBER_ETIQUETTE').focus(false, 100, function () {
                        this.setFieldStyle('border: 2px solid #C0C0C0; background: #FFFFFF;');
                    });
                }
            }
        });
        return;
    }

    // Rappel prealable : les unites gratuites doivent avoir ete renseignees (plan du 03/12, point 7 : le message clignote)
    Ext.Msg.show({
        title: 'Message',
        msg: '<span class="ug-clignote" style="color:red;font-weight:bold;">AVEZ-VOUS RENSEIGNÉ LES UNITÉS GRATUITES ?</span>',
        buttons: Ext.Msg.YESNO,
        icon: Ext.Msg.QUESTION,
        cls: 'custom-messagebox',
        fn: function (btnUG) {
            if (btnUG !== 'yes') {
                return; // Non : on reste sur la vue pour renseigner les UG
            }
            // Oui : on poursuit vers la confirmation existante d'entree en stock
            Ext.Msg.show({
        title: 'Message',
        msg: "Confirmer l'entrée en stock",
        buttons: Ext.Msg.YESNO,
        icon: Ext.Msg.QUESTION,
        cls: 'custom-messagebox',
        fn: function (btn) {
            if (btn === 'yes') {
                testextjs.app.getController('App').ShowWaitingProcess();
                Ext.Ajax.request({
                    method: 'PUT',
                    headers: {'Content-Type': 'application/json'},
                    /* retours du 22/11 (lot 10, point 3) : messages d'avoir envoyes depuis la fenetre des produits en avoir */
                    url: '../api/v1/commande/validerbl/' + lg_BON_LIVRAISON_ID + '?avoirs=differe',
                    timeout: 1800000,
                    success: function (response) {
                        testextjs.app.getController('App').StopWaitingProcess();
                        var object = Ext.JSON.decode(response.responseText, false);
                        if (object.code === 'FRAIS_EXPEDITION_OBLIGATOIRES') {
                            /* case cochee depuis l'ouverture de l'ecran : le champ s'affiche, sans fenetre */
                            Me_Workflow.chargerFrais(object.msg);
                        } else if (!object.success) {
                            Ext.Msg.show({
                                title: "Message d'erreur",
                                msg: object.msg,
                                buttons: Ext.Msg.OK,
                                icon: Ext.Msg.WARNING,
                                cls: 'custom-messagebox'
                            });
                        } else {
                            /* Produits en avoir de ce bon (demande du 05/10) : la fenetre s'ouvre d'abord s'il y en a, et la suite
                               habituelle (impressions) reprend a sa fermeture ; sans avoir, rien ne change. */
                            /* retours du 13/10 (point 6) : a la fin, les produits dont le seuil de reserve est atteint */
                            var reserve = object.reserve || [];
                            var finEntree = function (versListe) {
                                testextjs.view.commandemanagement.ReserveApresEntreeFenetre.afficherPuis(reserve, versListe);
                            };
                            /* demande du 28/10 (point 2) : les etiquettes sont proposees que l'etat de reappro soit imprime ou
                               non ; retourSansEtiquettes : retour a la liste des bons si l'on refuse aussi les etiquettes */
                            var proposerEtiquettes = function (retourSansEtiquettes) {
                                Ext.Msg.show({
                                    title: 'Message',
                                    msg: "Voulez-vous aussi imprimer les étiquettes ?",
                                    buttons: Ext.Msg.YESNO,
                                    icon: Ext.Msg.QUESTION,
                                    cls: 'custom-messagebox',
                                    fn: function (btn) {
                                        if (btn === 'yes') {
                                            var modeleEtiquette = Ext.getCmp('modele_ETIQUETTE_BL') ? (Ext.getCmp('modele_ETIQUETTE_BL').getValue() || '') : '';
                                            const linkUrl = url_services_pdf_fiche_etiquette + '?lg_BON_LIVRAISON_ID=' + lg_BON_LIVRAISON_ID + "&int_NUMBER=" + Ext.getCmp('int_NUMBER_ETIQUETTE').getValue() + "&modele_ETIQUETTE=" + encodeURIComponent(modeleEtiquette)
                                                    + "&code=" + encodeURIComponent(Ext.getCmp('code_ETIQUETTE_BL') ? (Ext.getCmp('code_ETIQUETTE_BL').getValue() || '') : '');
                                            /* retours du 11/10 : apercu d'Etiquettage Pro pour ce bon, sinon impression historique */
                                            /* retours du 25/10 (point 6) : apresEntree -> ecran epure et « Retour à commande en cours » */
                                            if (!testextjs.view.stockmanagement.etiquetagepro.Passerelle.imprimer({source: 'BL', id: lg_BON_LIVRAISON_ID, apresEntree: true,
                                                position: Ext.getCmp('int_NUMBER_ETIQUETTE').getValue(), modele: modeleEtiquette,
                                                code: Ext.getCmp('code_ETIQUETTE_BL') ? (Ext.getCmp('code_ETIQUETTE_BL').getValue() || '') : ''}, function () {
                                                onPdfBLClick(linkUrl);
                                            })) {
                                                finEntree(function () {
                                                    testextjs.app.getController('App').onLoadNewComponentWithDataSource("bonlivraisonmanager", "", "", "");
                                                });
                                            } else {
                                                finEntree(null);
                                            }
                                        } else {
                                            finEntree(retourSansEtiquettes);
                                        }
                                    }
                                });
                            };
                            testextjs.view.commandemanagement.AvoirsBonFenetre.afficherPuis(lg_BON_LIVRAISON_ID, function () {
                            Ext.Msg.show({
                                title: 'Message',
                                /* 30/12 : le classement se choisit dans la meme question ; « Oui » / « Non » inchanges */
                                msg: "Confirmation de l'impression des entrées réapprovisionnements"
                                        + '<div class="classement-reappro" style="margin-top:10px">'
                                        + '<label style="display:block;padding:3px 0;cursor:pointer"><input type="radio" name="classementReappro" value="" checked> Par emplacement</label>'
                                        + '<label style="display:block;padding:3px 0;cursor:pointer"><input type="radio" name="classementReappro" value="alphabetique"> Par ordre alphabétique</label></div>',
                                buttons: Ext.Msg.YESNO,
                                icon: Ext.Msg.QUESTION,
                                cls: 'custom-messagebox',
                                fn: function (btn) {
                                    if (btn === 'yes') {
                                        var classement = document.querySelector('.classement-reappro input:checked');
                                        onPdfBLClick('../api/v1/editions/entree-stock/' + encodeURIComponent(lg_BON_LIVRAISON_ID)
                                                + (classement && classement.value ? '?tri=' + classement.value : ''));
                                        proposerEtiquettes(function () {
                                            testextjs.app.getController('App').onLoadNewComponentWithDataSource("bonlivraisonmanager", "", "", "");
                                        });
                                    } else {
                                        proposerEtiquettes(function () {
                                            testextjs.app.getController('App').onLoadNewComponent("bonlivraisonmanager", "Bon de livraison", "");
                                        });
                                    }
                                }
                            });
                            });
                        }
                    },
                    failure: function (response) {
                        testextjs.app.getController('App').StopWaitingProcess();
                        Ext.Msg.show({
                            title: 'Erreur',
                            msg: response.responseText,
                            buttons: Ext.Msg.OK,
                            icon: Ext.Msg.ERROR,
                            cls: 'custom-messagebox'
                        });
                    }
                });
            } else {
                testextjs.app.getController('App').onLoadNewComponent("bonlivraisonmanager", "Bon de livraison", "");
            }
        }
            });
        }
    });
}