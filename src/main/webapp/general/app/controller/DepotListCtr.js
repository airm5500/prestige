/* global Ext */

Ext.define('testextjs.controller.DepotListCtr', {
    extend: 'Ext.app.Controller',
    requires: [
        'testextjs.model.caisse.Vente'
    ],
    views: ['testextjs.view.vente.depot.DepotVenteList'],
    refs: [{
            ref: 'depotList',
            selector: 'ventedepot'
        },
        {
            ref: 'queryBtn',
            selector: 'ventedepot #rechercher'
        }, {
            ref: 'addBtn',
            selector: 'ventedepot #addBtn'
        },

        {
            ref: 'depotGrid',
            selector: 'ventedepot gridpanel'
        },
        {
            ref: 'pagingtoolbar',
            selector: 'ventedepot gridpanel pagingtoolbar'
        }

        , {
            ref: 'typeVente',
            selector: 'ventedepot #typeVente'
        }

        , {
            ref: 'queryField',
            selector: 'ventedepot #query'
        }, {
            ref: 'btnImporter',
            selector: 'ventedepot #btnImporter'
        }


    ],
    init: function (application) {
        this.control({
            'ventedepot gridpanel pagingtoolbar': {
                beforechange: this.doBeforechange
            },
            'ventedepot #rechercher': {
                click: this.doSearch
            },
            'ventedepot #typeVente': {
                select: this.doSearch
            },

            'ventedepot gridpanel': {
                viewready: this.doInitStore
            },
            "ventedepot gridpanel actioncolumn": {
                click: this.handleActionColumn
            },
            'ventedepot #query': {
                specialkey: this.onSpecialKey
            },
            'ventedepot #addBtn': {
                click: this.onAddClick
            },
            'ventedepot #btnImporter': {
                click: this.importLit
            }
        });
    },
    importLit: function () {
        var me = this;
        me.createFormImporter();

    },
    handleActionColumn: function (view, rowIndex, colIndex, item, e) {
        var me = this;
        /* plan du 21/12, point 1 : action reconnue par sa colonne, plus par son rang (9 et 10) : une colonne deplacee
         * faisait passer Modifier au rang de Supprimer. L'impression a son propre traitement. */
        const colonne = me.getDepotGrid().headerCt.getHeaderAtIndex(parseInt(item));
        const action = colonne ? colonne.itemId : '';
        var store = me.getDepotGrid().getStore(),
                rec = store.getAt(colIndex);
        if (action === 'colSupprimer') {
            me.onDelete(rec.get('lgPREENREGISTREMENTID'));
        } else if (action === 'colModifier') {
            me.onEdite(rec);
        } else if (action === 'colListeProduits') {
            me.onPrint(rec);
        }
    },
    escapeHtml: function (v) {
        if (v === null || v === undefined) {
            return '';
        }
        return String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    },
    onPrint: function (rec) {
        var me = this;
        // Fenetre ouverte tout de suite (au clic) pour ne pas etre bloquee par le navigateur
        var win = window.open('', '_blank', 'width=900,height=700,scrollbars=yes');
        if (!win) {
            Ext.Msg.alert('Impression', 'Veuillez autoriser les fenêtres popup pour imprimer.');
            return;
        }
        win.document.open();
        win.document.write('<html><head><meta charset="utf-8"><title>Impression</title></head><body>'
                + '<p style="font-family:Arial,sans-serif;">Chargement des produits...</p></body></html>');
        win.document.close();
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/vente/deatails',
            params: {
                venteId: rec.get('lgPREENREGISTREMENTID'),
                start: 0,
                limit: 10000,
                page: 1
            },
            success: function (response) {
                var result = Ext.JSON.decode(response.responseText, true);
                var items = (result && result.data) ? result.data : [];
                me.writePrintPage(win, rec, items);
            },
            failure: function (response) {
                win.close();
                Ext.Msg.alert('Message', 'server-side failure with status code ' + response.status);
            }
        });
    },
    writePrintPage: function (win, rec, items) {
        var me = this, esc = me.escapeHtml, fmt = function (v) {
            return Ext.util.Format.number(v || 0, '0,000.');
        };
        var rows = '', totalQd = 0, totalQs = 0, totalMontant = 0;
        // Ordre de saisie (l'API renvoie du plus recent au plus ancien)
        items = items.slice().reverse();
        Ext.each(items, function (it, idx) {
            totalQd += (it.intQUANTITY || 0);
            totalQs += (it.intQUANTITYSERVED || 0);
            totalMontant += (it.intPRICE || 0);
            rows += '<tr>'
                    + '<td class="c">' + (idx + 1) + '</td>'
                    + '<td>' + esc(it.intCIP) + '</td>'
                    + '<td>' + esc(it.strNAME) + '</td>'
                    + '<td class="r">' + fmt(it.intQUANTITY) + '</td>'
                    + '<td class="r">' + fmt(it.intQUANTITYSERVED) + '</td>'
                    + '<td class="r">' + fmt(it.intPRICEUNITAIR) + '</td>'
                    + '<td class="r">' + fmt(it.intPRICE) + '</td>'
                    + '</tr>';
        });
        if (items.length === 0) {
            rows = '<tr><td colspan="7" class="c">Aucun produit</td></tr>';
        }
        var html = '<html><head><meta charset="utf-8"><title>Vente dépôt ' + esc(rec.get('strREF')) + '</title>'
                + '<style>'
                + 'body{font-family:Arial,sans-serif;font-size:12px;margin:20px;}'
                + 'h2{margin:0 0 10px 0;font-size:16px;}'
                + 'table.info td{padding:2px 10px 2px 0;}'
                + 'table.lst{width:100%;border-collapse:collapse;margin-top:12px;}'
                + 'table.lst th,table.lst td{border:1px solid #444;padding:4px;}'
                + 'table.lst th{background:#eee;}'
                + '.r{text-align:right;}.c{text-align:center;}'
                + 'tfoot td{font-weight:bold;}'
                + '@media print{.noprint{display:none;}}'
                + '</style></head><body>'
                + '<div class="noprint" style="margin-bottom:10px;"><button onclick="window.print()">Imprimer</button></div>'
                + '<h2>LISTE DES PRODUITS - VENTE DÉPÔT</h2>'
                + '<table class="info">'
                + '<tr><td><b>Référence :</b></td><td>' + esc(rec.get('strREF')) + '</td>'
                + '<td><b>Date :</b></td><td>' + esc(rec.get('dtUPDATED')) + ' ' + esc(rec.get('heure')) + '</td></tr>'
                + '<tr><td><b>Dépôt :</b></td><td>' + esc(rec.get('strNAME')) + '</td>'
                + '<td><b>Type dépôt :</b></td><td>' + esc(rec.get('desciptiontypedepot')) + '</td></tr>'
                + '<tr><td><b>Gérant :</b></td><td>' + esc(rec.get('gerantFullName')) + '</td>'
                + '<td><b>Vendeur :</b></td><td>' + esc(rec.get('userFullName')) + '</td></tr>'
                + '</table>'
                + '<table class="lst"><thead><tr>'
                + '<th>LG</th><th>CIP</th><th>DÉSIGNATION</th><th>QD</th><th>QS</th><th>P.U</th><th>MONTANT</th>'
                + '</tr></thead><tbody>' + rows + '</tbody>'
                + '<tfoot><tr><td colspan="3" class="r">TOTAL (' + items.length + ' produit(s))</td>'
                + '<td class="r">' + fmt(totalQd) + '</td><td class="r">' + fmt(totalQs) + '</td><td></td>'
                + '<td class="r">' + fmt(totalMontant) + '</td></tr></tfoot>'
                + '</table>'
                + '<p style="margin-top:10px;"><b>Montant vente :</b> ' + fmt(rec.get('intPRICE')) + '</p>'
                + '</body></html>';
        win.document.open();
        win.document.write(html);
        win.document.close();
        win.focus();
        setTimeout(function () {
            win.print();
        }, 300);
    }, onAddClick: function () {
        var xtype = "addventedepotbis";
        var data = {'isEdit': false, 'record': {}};
        testextjs.app.getController('App').onRedirectTo(xtype, data);

    },

    onDelete: function (id) {
        var me = this;
        var progress = Ext.MessageBox.wait('Veuillez patienter . . .', 'En cours de traitement!');
        Ext.Ajax.request({
            method: 'POST',
//            headers: {'Content-Type': 'application/json'},
            url: '../api/v1/ventestats/remove/' + id,
//            params: Ext.JSON.encode(params),
            success: function (response, options) {
                progress.hide();
                var result = Ext.JSON.decode(response.responseText, true);
                if (result.success) {
                    me.doSearch();
                } else {
                    Ext.MessageBox.show({
                        title: 'Message d\'erreur',
                        width: 320,
                        msg: "L'opération a échouée",
                        buttons: Ext.MessageBox.OK,
                        icon: Ext.MessageBox.ERROR

                    });
                }
            },
            failure: function (response, options) {
                progress.hide();
                Ext.Msg.alert("Message", 'server-side failure with status code' + response.status);
            }

        });
    },

    onEdite: function (rec) {
        var data = {'isEdit': true, 'record': rec.data};
        var xtype = "addventedepotbis";
        testextjs.app.getController('App').onRedirectTo(xtype, data);
    },
    doBeforechange: function (page, currentPage) {
        var me = this;
        var myProxy = me.getDepotGrid().getStore().getProxy();

        myProxy.params = {
            query: null,
            typeVenteId: null,
            statut: 'is_Process'

        };
        myProxy.setExtraParam('statut', 'is_Process');
        myProxy.setExtraParam('query', me.getQueryField().getValue());
        myProxy.setExtraParam('typeVenteId', me.getTypeVente().getValue());

    },

    doInitStore: function () {
        var me = this;
        me.doSearch();

    },
    onSpecialKey: function (field, e, options) {
        if (e.getKey() === e.ENTER) {
            var me = this;
            me.doSearch();
        }
    },
    doSearch: function () {
        var me = this;

        me.getDepotGrid().getStore().load({
            params: {
                "statut": 'is_Process',
                "query": me.getQueryField().getValue(),
                'typeVenteId': me.getTypeVente().getValue()
            }
        });
    },
    createFormImporter: function () {
        var me = this;
        var depotstore = new Ext.data.Store({
            idProperty: 'lgEMPLACEMENTID',
            fields: [
                {name: 'lgEMPLACEMENTID', type: 'string'},
                {name: 'strNAME', type: 'string'}
            ],
            pageSize: null,
            autoLoad: false,
            proxy: {
                type: 'ajax',
                url: '../api/v1/magasin/find-by-type',
                reader: {
                    type: 'json',
                    root: 'data',
                    totalProperty: 'total'
                }
            }
        });

        var form = Ext.create('Ext.window.Window',
                {
                    autoShow: true,
                    height: 210,
                    width: 500,
                    modal: true,
                    title: 'Importation des différents articles vendus par le dépôt',
                    closeAction: 'hide',
                    closable: false,
                    maximizable: false,
                    layout: {
                        type: 'fit'

                    },
                    dockedItems: [
                        {
                            xtype: 'toolbar',
                            dock: 'bottom',
                            ui: 'footer',
                            layout: {
                                pack: 'end',
                                type: 'hbox'
                            },
                            items: [
                                {
                                    xtype: 'button',
                                    text: 'Enregistrer',
                                    handler: function (btn) {
                                        var _this = btn.up('window'), _form = _this.down('form');
                                        if (_form.isValid()) {

                                            form.destroy();
                                        }

                                    }
                                },
                                {
                                    xtype: 'button',
                                    iconCls: 'cancelicon',
                                    handler: function (btn) {
                                        form.destroy();
                                    },
                                    text: 'Annuler'

                                }
                            ]
                        }
                    ],
                    items: [{
                            xtype: 'form',
                            bodyPadding: 10,
                            layout: {
                                type: 'fit'

                            },
                            items: [
                                {
                                    xtype: 'fieldset',
                                    bodyPadding: 10,
                                    defaults: {
                                        anchor: '100%'
                                    },
                                    collapsible: false,

                                    items: [
                                        {
                                            xtype: 'combobox',
                                            fieldLabel: 'Dépôts',
                                            name: 'lgEMPLACEMENTID',
                                            flex: 1,
                                            store: depotstore,
                                            valueField: 'lgEMPLACEMENTID',
                                            pageSize: null,
                                            displayField: 'strNAME',
                                            typeAhead: false,
                                            editable: false,
                                            allowBlank: false,
                                            queryMode: 'remote',
                                            margin: '10 0 0 0',
                                            emptyText: 'Choisir un dépôt...'
                                        }, {
                                            xtype: 'filefield',
                                            margin: '10 0 0 0',
                                            fieldLabel: 'Fichier CSV',
                                            emptyText: 'Fichier CSV',
                                            name: 'fichier',
                                            allowBlank: false,
                                            buttonText: 'Choisir un fichier CSV',
                                            flex: 1
                                        }
                                    ]
                                }
                            ]
                        }

                    ]
                });
    }
});