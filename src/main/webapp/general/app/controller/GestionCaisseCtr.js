/* global Ext */

Ext.define('testextjs.controller.GestionCaisseCtr', {
    extend: 'Ext.app.Controller',
    views: ['testextjs.view.caisseManager.GestionCaisse'],
    refs: [{
            ref: 'gestcaissemanager',
            selector: 'gestcaissemanager'
        },
        {
            ref: 'imprimerBtn',
            selector: 'gestcaissemanager #imprimer'
        },
        {
            ref: 'totalAmount',
            selector: 'gestcaissemanager #totalAmount'
        },

        {
            ref: 'listeCaisseGrid',
            selector: 'gestcaissemanager gridpanel'
        },
        {
            ref: 'pagingtoolbar',
            selector: 'gestcaissemanager listeCaisseGrid pagingtoolbar'
        }

        , {
            ref: 'dtStart',
            selector: 'gestcaissemanager #dtStart'
        }, {
            ref: 'dtEnd',
            selector: 'gestcaissemanager  #dtEnd'
        },

        {ref: 'userComboField',
            selector: 'gestcaissemanager #user'
        },
        {ref: 'rechercherButton',
            selector: 'gestcaissemanager #rechercher'

        }




    ],
    init: function (application) {
        this.control({
            'gestcaissemanager gridpanel pagingtoolbar': {
                beforechange: this.doBeforechange
            },
            'gestcaissemanager #rechercher': {
                click: this.doSearch
            },
            'gestcaissemanager #imprimer': {
                click: this.onPdfClick
            },

            'gestcaissemanager #reglement': {
                select: this.doSearch
            },
            'gestcaissemanager #user': {
                select: this.doSearch
            },
            'gestcaissemanager gridpanel': {
                viewready: this.doInitStore
            },

            "gestcaissemanager gridpanel actioncolumn": {
                toprint: this.toprint,
                valider: this.valider,
                annuler: this.annuler,
                showReglment: this.showReglment,
                voirBilletage: this.voirBilletage

            },
            'gestcaissemanager #dtStart': {
                afterrender: this.setdate
            }

        });
    },
    showReglment: function (view, rowIndex, colIndex, item, e, record, row) {
        const me = this;

        const ligneResumeCaisses = record.get('ligneResumeCaisses');
       

        const form = Ext.create('Ext.window.Window',
                {

                    autoShow: true,
                    height: 340,
                    width: '35%',
                    modal: true,
                    title: 'Détails règlement',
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
                                    iconCls: 'cancelicon',
                                    handler: function (btn) {
                                        form.destroy();
                                    },
                                    text: 'Fermer'

                                }
                            ]
                        }
                    ],
                    items: [
                        {
                            xtype: 'container',
                            layout: {
                                type: 'vbox',
                                align: 'stretch'
                            },
                            items: [
                                {
                                    xtype: 'fieldset',
                                    flex: 1,
                                    layout: {
                                        type: 'vbox',
                                        align: 'stretch'
                                    },
                                    defaults: {
                                        xtype: 'displayfield',
                                        fieldStyle: "color:blue;font-weight:bold;font-size:1em",
                                        labelWidth: 100
                                    },
                                    collapsible: false,
                                    title: 'Ventes',
                                    items: me.buildReglements(ligneResumeCaisses)
                                },
                                {
                                    xtype: 'fieldset',
                                    flex: 1,
                                    layout: {
                                        type: 'vbox',
                                        align: 'stretch'
                                    },
                                    defaults: {
                                        xtype: 'displayfield',
                                        fieldStyle: "color:blue;font-weight:bold;font-size:1em",
                                        labelWidth: 100
                                    },
                                    collapsible: false,
                                    title: 'Mouvements de caisse',
                                    items: me.buildReglements(record.get('ligneReglements'))
                                }
                            ]
                        }

                    ]
                });




    },
    /*
     * Plan du 03/12, point 20 : billetage d'une caisse cloturee et ses versions (cloture puis corrections), et, avec le
     * droit P_BT_CORRIGER_BILLETAGE, sa correction (3 au plus, commentaire obligatoire). Aucune fenetre de
     * confirmation : le bouton demande la confirmation lui-meme (premier clic), le second clic enregistre. L'ecart est
     * recalcule ; la recette, les mouvements et le ticket Z ne changent pas.
     */
    voirBilletage: function (view, rowIndex, colIndex, item, e, record) {
        const me = this;
        const caisseId = record.get('ldCAISSEID');
        const fmt = function (v) {
            return Ext.util.Format.number(v || 0, '0,000.');
        };
        const fmtEcart = function (v) {
            const c = v < 0 ? 'red' : (v > 0 ? 'green' : 'inherit');
            return '<span style="color:' + c + ';font-weight:bold">' + fmt(v) + '</span>';
        };
        const COUPURES = [['dixMille', '10 000'], ['cinqMille', '5 000'], ['deuxMille', '2 000'], ['mille', '1 000'],
            ['cinqCent', '500'], ['autre', 'Pièces (montant)']];
        const VALEURS = {dixMille: 10000, cinqMille: 5000, deuxMille: 2000, mille: 1000, cinqCent: 500, autre: 1};
        const versions = Ext.create('Ext.data.Store', {
            fields: ['numero', 'date', 'auteur', 'commentaire', {name: 'dixMille', type: 'int'}, {name: 'cinqMille', type: 'int'},
                {name: 'deuxMille', type: 'int'}, {name: 'mille', type: 'int'}, {name: 'cinqCent', type: 'int'},
                {name: 'autre', type: 'int'}, {name: 'total', type: 'int'}, {name: 'ecart', type: 'int'}],
            data: []
        });
        const hauteur = Math.min(560, Ext.Element.getViewportHeight() - 30);
        const largeur = Math.min(1150, Ext.Element.getViewportWidth() - 30);
        let donnees = null;
        let delaiConfirmation = null;
        const win = Ext.create('Ext.window.Window', {
            itemId: 'fenetreBilletage',
            cls: 'fenetre-billetage',
            title: 'Billetage de la caisse de ' + record.get('userFullName'),
            modal: true,
            width: largeur,
            height: hauteur,
            layout: {type: 'vbox', align: 'stretch'},
            bodyPadding: 6,
            autoScroll: true,
            items: [
                {xtype: 'component', itemId: 'resumeBilletage', margin: '0 0 6 0', html: 'Chargement…'},
                {
                    xtype: 'gridpanel',
                    itemId: 'versionsBilletage',
                    store: versions,
                    minHeight: 120,
                    flex: 1,
                    columns: [
                        {header: 'Version', dataIndex: 'numero', width: 70, renderer: function (v) {
                                return v === 0 ? 'Clôture' : 'Correction ' + v;
                            }},
                        {header: 'Date', dataIndex: 'date', width: 110},
                        {header: 'Par', dataIndex: 'auteur', width: 120},
                        {header: '10 000', dataIndex: 'dixMille', width: 55, align: 'right'},
                        {header: '5 000', dataIndex: 'cinqMille', width: 55, align: 'right'},
                        {header: '2 000', dataIndex: 'deuxMille', width: 55, align: 'right'},
                        {header: '1 000', dataIndex: 'mille', width: 55, align: 'right'},
                        {header: '500', dataIndex: 'cinqCent', width: 50, align: 'right'},
                        {header: 'Pièces', dataIndex: 'autre', width: 70, align: 'right', renderer: fmt},
                        {header: 'Total', dataIndex: 'total', width: 85, align: 'right', renderer: fmt},
                        {header: 'Écart', dataIndex: 'ecart', width: 80, align: 'right', renderer: fmtEcart},
                        {header: 'Commentaire', dataIndex: 'commentaire', flex: 1, renderer: function (v, m) {
                                m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(v || '')) + '"';
                                return Ext.String.htmlEncode(v || '');
                            }}
                    ]
                },
                {
                    xtype: 'form',
                    itemId: 'formCorrectionBilletage',
                    hidden: true,
                    border: false,
                    margin: '6 0 0 0',
                    layout: {type: 'vbox', align: 'stretch'},
                    items: [
                        {
                            xtype: 'container',
                            layout: {type: 'hbox'},
                            defaults: {xtype: 'numberfield', minValue: 0, allowDecimals: false, hideTrigger: true,
                                labelAlign: 'top', width: 95, margin: '0 6 0 0', selectOnFocus: true},
                            items: COUPURES.map(function (c) {
                                return {fieldLabel: c[1], itemId: 'cb_' + c[0], name: c[0], width: c[0] === 'autre' ? 120 : 95,
                                    listeners: {change: function () {
                                            me.billetageMajApercu(win, donnees, VALEURS);
                                        }}};
                            }).concat([{xtype: 'component', itemId: 'apercuCorrection', flex: 1, height: 40, margin: '18 0 0 6', html: ''}])
                        },
                        {xtype: 'textfield', itemId: 'cb_commentaire', fieldLabel: 'Commentaire (obligatoire)', labelWidth: 170,
                            maxLength: 500, enforceMaxLength: true, margin: '6 0 0 0', emptyText: 'Raison de la correction'},
                        {xtype: 'component', itemId: 'messageCorrection', margin: '4 0 0 0', html: ''}
                    ]
                }
            ],
            dockedItems: [{
                    xtype: 'toolbar', dock: 'bottom', ui: 'footer',
                    items: ['->', {
                            xtype: 'button', itemId: 'btnCorrigerBilletage', text: 'Corriger le billetage', hidden: true,
                            handler: function (btn) {
                                const msg = win.down('#messageCorrection');
                                const corps = {commentaire: Ext.String.trim(win.down('#cb_commentaire').getValue() || '')};
                                COUPURES.forEach(function (c) {
                                    corps[c[0]] = parseInt(win.down('#cb_' + c[0]).getValue() || 0, 10);
                                });
                                if (corps.commentaire.length < 3) {
                                    msg.update('<span style="color:red">Le commentaire est obligatoire : indiquez la raison de la correction.</span>');
                                    win.down('#cb_commentaire').focus();
                                    return;
                                }
                                if (!win.enConfirmation) {
                                    let total = 0;
                                    COUPURES.forEach(function (c) {
                                        total += corps[c[0]] * VALEURS[c[0]];
                                    });
                                    win.enConfirmation = true;
                                    btn.setText('Confirmer : billetage ' + fmt(donnees.billetage) + ' → ' + fmt(total)
                                            + ', écart ' + fmt(donnees.ecart) + ' → ' + fmt(total - donnees.attendu));
                                    btn.addCls('bouton-confirmation');
                                    clearTimeout(delaiConfirmation);
                                    delaiConfirmation = setTimeout(function () {
                                        if (!btn.isDestroyed) {
                                            win.enConfirmation = false;
                                            btn.setText('Corriger le billetage');
                                        }
                                    }, 8000);
                                    return;
                                }
                                clearTimeout(delaiConfirmation);
                                win.enConfirmation = false;
                                btn.disable();
                                btn.setText('Enregistrement…');
                                Ext.Ajax.request({
                                    method: 'POST',
                                    url: '../api/v1/billetage/' + encodeURIComponent(caisseId) + '/correction',
                                    jsonData: corps,
                                    success: function (response) {
                                        const r = Ext.JSON.decode(response.responseText, true) || {};
                                        btn.enable();
                                        btn.setText('Corriger le billetage');
                                        if (r.success) {
                                            msg.update('<span style="color:green">' + Ext.String.htmlEncode(r.msg) + '</span>');
                                            win.down('#cb_commentaire').setValue('');
                                            charger();
                                            me.doSearch();
                                        } else {
                                            msg.update('<span style="color:red">' + Ext.String.htmlEncode(r.msg || 'Correction refusée.') + '</span>');
                                        }
                                    },
                                    failure: function (response) {
                                        btn.enable();
                                        btn.setText('Corriger le billetage');
                                        msg.update('<span style="color:red">Erreur ' + response.status + ' : correction non enregistrée.</span>');
                                    }
                                });
                            }
                        }, {
                            xtype: 'button', text: 'Fermer', itemId: 'btnFermerBilletage', iconCls: 'cancelicon',
                            handler: function () {
                                clearTimeout(delaiConfirmation);
                                win.destroy();
                            }
                        }]
                }]
        });
        const charger = function () {
            Ext.Ajax.request({
                method: 'GET',
                url: '../api/v1/billetage/' + encodeURIComponent(caisseId) + '/versions',
                success: function (response) {
                    const r = Ext.JSON.decode(response.responseText, true) || {};
                    if (win.isDestroyed) {
                        return;
                    }
                    if (!r.success) {
                        win.down('#resumeBilletage').update('<span style="color:red">' + Ext.String.htmlEncode(r.msg || 'Billetage illisible.') + '</span>');
                        return;
                    }
                    donnees = r;
                    versions.loadData(r.versions);
                    win.down('#resumeBilletage').update('Attendu : <b>' + fmt(r.attendu) + '</b> &nbsp; Billetage : <b>'
                            + fmt(r.billetage) + '</b> &nbsp; Écart : ' + fmtEcart(r.ecart) + ' &nbsp; '
                            + (r.corrections > 0 ? '<span class="badge-billetage-modifie" style="background:#e67e22;color:#fff;border-radius:8px;padding:0 6px">modifié</span> ' : '')
                            + 'Corrections : <b>' + r.corrections + ' / ' + r.maxCorrections + '</b>');
                    const peut = r.peutCorriger === true;
                    win.down('#formCorrectionBilletage').setVisible(peut);
                    win.down('#btnCorrigerBilletage').setVisible(peut);
                    if (peut) {
                        const courant = r.versions[r.versions.length - 1];
                        COUPURES.forEach(function (c) {
                            win.down('#cb_' + c[0]).setValue(courant[c[0]]);
                        });
                        me.billetageMajApercu(win, donnees, VALEURS);
                    }
                }
            });
        };
        win.show();
        charger();
    },
    billetageMajApercu: function (win, donnees, valeurs) {
        if (!donnees || !win || win.isDestroyed) {
            return;
        }
        let total = 0;
        Ext.Object.each(valeurs, function (k, v) {
            const f = win.down('#cb_' + k);
            total += (parseInt(f && f.getValue() || 0, 10) || 0) * v;
        });
        const ecart = total - donnees.attendu;
        const c = ecart < 0 ? 'red' : (ecart > 0 ? 'green' : 'inherit');
        /* ecrit dans l'element, sans relancer la mise en page de la ligne de champs pendant la frappe (avec update(),
           le champ en cours de saisie perdait un chiffre : « 11 » devenait « 1 ») */
        const apercu = win.down('#apercuCorrection');
        const html = 'Nouveau total : <b>' + Ext.util.Format.number(total, '0,000.')
                + '</b> &nbsp; Nouvel écart : <b style="color:' + c + '">' + Ext.util.Format.number(ecart, '0,000.') + '</b>';
        if (apercu.rendered) {
            apercu.getEl().dom.innerHTML = html;
        } else {
            apercu.update(html);
        }
        const btn = win.down('#btnCorrigerBilletage');
        if (btn && win.enConfirmation) {
            win.enConfirmation = false;
            btn.setText('Corriger le billetage');
        }
    },
    buildReglements: function (reglements) {
        let datas = [];

        Ext.each(reglements, function (item) {
            console.log(item);
            datas.push(
                    {
                        fieldLabel: item.libelleReglement,
                        flex: 1,
                        value: item.montant,
                        renderer: function (v) {
                            return Ext.util.Format.number(v, '0,000.');
                        }
                    }
            );

        });

        return datas;
    },
    toprint: function (view, rowIndex, colIndex, item, e, record, row) {
        const me = this;
        me.onPrintBilletage(record.get('ldCAISSEID'));
    },
    annuler: function (view, rowIndex, colIndex, item, e, record, row) {
        const me = this;
        me.onRemoveClick(record);
    },
    valider: function (view, rowIndex, colIndex, item, e, record, row) {
        const me = this;
        me.onValidateClotureClick(record);
    },
    setdate: function (cmp) {
        /* besoins du 11/10 : a l'ouverture, les donnees du jour (la periode reste modifiable) */
        cmp.setValue(new Date());
    },
    handleActionColumn: function (view, rowIndex, colIndex, item, e, r, row) {
        const me = this;
        const store = me.getListeCaisseGrid().getStore(),
                rec = store.getAt(colIndex);

        if (parseInt(item) === 12) {
            me.onRemoveClick(rec);
        } else if (parseInt(item) === 11) {
            me.onPrintBilletage(rec.get('ldCAISSEID'));
        } else if (parseInt(item) === 10) {
            me.onValidateClotureClick(rec);
        }

    },
    onValidateClotureClick: function (rec) {
        const me = this;
        Ext.MessageBox.confirm('Message',
                'Confirmer la validation de la cloture de la caisse de  ' + rec.get('userFullName'),
                function (btn) {
                    if (btn == 'yes') {
                        Ext.Ajax.request({
                            method: 'PUT',
                            url: '../api/v1/caisse/validatecloture/' + rec.get('ldCAISSEID'),
                            success: function (response)
                            {
                                const object = Ext.JSON.decode(response.responseText, false);
                                if (!object.success) {
                                    Ext.MessageBox.alert('Error Message', object.msg);
                                    return;
                                } else {
                                    Ext.MessageBox.alert(' Message', "Opération effectuée");
                                }
                                me.doSearch();
                            },
                            failure: function (response)
                            {

                            }
                        });
                    }
                });


    },
    onPrintBilletage: function (id) {
        const linkUrl = '../webservices/sm_user/gestcaisse/ws_generate_pdf.jsp?lg_CAISSE_ID=' + id;
        window.open(linkUrl);

    },
    onRemoveClick: function (rec) {
        const me = this;
        Ext.MessageBox.confirm('Message',
                'Voulez-Vous annuler la cloture de la caisse de ' + rec.get('userFullName'),
                function (btn) {
                    if (btn === 'yes') {

                        Ext.Ajax.request({
                            timeout: 240000,
                            method: 'PUT',
                            url: '../api/v1/caisse/rollbackclose/' + rec.get('ldCAISSEID'),
                            success: function (response)
                            {
                                var object = Ext.JSON.decode(response.responseText, false);
                                if (!object.success) {
                                    Ext.MessageBox.alert('Error Message', object.msg);
                                    return;
                                } else {
                                    Ext.MessageBox.alert(' Message', "Opération effectuée");
                                }

                                me.doSearch();
                            },
                            failure: function (response)
                            {
                                var object = Ext.JSON.decode(response.responseText, false);
                                Ext.MessageBox.alert('Error Message', response.responseText);

                            }
                        });
                        return;
                    }
                });

    },
    onPdfClick: function () {
        const me = this;
        let userId = '';
        let user = me.getUserComboField().getValue();
        if (user != null && user != '') {
            userId = user;

        }
        const dtStart = me.getDtStart().getSubmitValue();
        const dtEnd = me.getDtEnd().getSubmitValue();

        const linkUrl = '../BalancePdfServlet?mode=GESTION_CAISSE&dtStart=' + dtStart + '&dtEnd=' + dtEnd + "&userId=" + userId;
        window.open(linkUrl);
    },

    doBeforechange: function (page, currentPage) {
        const me = this;
        const myProxy = me.getListeCaisseGrid().getStore().getProxy();
        myProxy.params = {
            userId: null,
            dtStart: null,
            dtEnd: null

        };
        myProxy.setExtraParam('userId', me.getUserComboField().getValue());
        myProxy.setExtraParam('dtStart', me.getDtStart().getSubmitValue());
        myProxy.setExtraParam('dtEnd', me.getDtEnd().getSubmitValue());

    },
    doMetachange: function (store, meta) {
        const me = this;
        me.getTotalAmount().setValue(meta.summary);

    },
    doInitStore: function () {
        const me = this;
        me.getListeCaisseGrid().getStore().addListener('metachange', this.doMetachange, this);
        me.doSearch();

    },

    doSearch: function () {
        const me = this;
        me.getListeCaisseGrid().getStore().load({
            params: {
                userId: me.getUserComboField().getValue(),
                dtStart: me.getDtStart().getSubmitValue(),
                dtEnd: me.getDtEnd().getSubmitValue()

            }
        });
    }
});