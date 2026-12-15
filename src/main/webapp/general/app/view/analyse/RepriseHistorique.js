/* global Ext, PrestigeConfirmation */

/*
 * Plan du 14/12, point 10 (décisions du 15/12) : menu « Reprise de l'historique » (ANALYSE DE GESTION).
 * Saisie, mois par mois, des chiffres de l'ancien logiciel : CA TTC et achats TTC obligatoires, CA HT et nombre de
 * ventes facultatifs (jamais bloquants). Les mois repris s'ajoutent au pilotage (onglet Achats / Ventes), marqués
 * « repris » ; le mois du basculement s'additionne aux ventes Prestige. Confirmation dans le bouton ou dans l'icône,
 * aucune fenêtre ; les messages s'affichent dans la page. Une seule route serveur : ../api/v1/reprise-historique.
 */
Ext.define('testextjs.view.analyse.RepriseHistorique', {
    extend: 'Ext.panel.Panel',
    xtype: 'reprisehistorique',
    title: 'Reprise de l\'historique',
    layout: {type: 'vbox', align: 'stretch'},
    bodyPadding: 10,

    statics: {
        MOIS: ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre',
            'Novembre', 'Décembre'],
        /** « 2025-03 » -> « Mars 2025 ». */
        libelleMois: function (m) {
            if (!m || !/^\d{4}-\d{2}$/.test(m)) {
                return m || '';
            }
            return testextjs.view.analyse.RepriseHistorique.MOIS[Number(m.slice(5, 7)) - 1] + ' ' + m.slice(0, 4);
        },
        fmt: function (v) {
            return v === null || v === undefined || v === '' ? '' : Ext.util.Format.number(Number(v), '0,000');
        }
    },

    initComponent: function () {
        var me = this, R = testextjs.view.analyse.RepriseHistorique;
        var an = new Date().getFullYear(), annees = [];
        for (var a = an; a >= an - 15; a--) {
            annees.push({v: a});
        }
        var mois = [];
        Ext.each(R.MOIS, function (l, i) {
            mois.push({v: i + 1, l: l});
        });
        var montant = function (itemId, libelle, facultatif) {
            return {xtype: 'numberfield', itemId: itemId, fieldLabel: libelle + (facultatif ? ' (facultatif)' : ''),
                labelAlign: 'top', width: 170, margin: '0 10 0 0', minValue: 0, allowDecimals: false,
                hideTrigger: true, keyNavEnabled: false, mouseWheelEnabled: false, allowBlank: true};
        };
        me.items = [{
                xtype: 'component', itemId: 'aide', margin: '0 0 6 0',
                html: '<div style="color:#475569">Chiffres mensuels de l\'ancien logiciel, pour les mois d\'avant '
                        + 'Prestige. Ils s\'ajoutent au pilotage (onglet Achats / Ventes), marqués « repris ».</div>'
            }, {
                xtype: 'component', itemId: 'basculement', margin: '0 0 8 0', html: ''
            }, {
                xtype: 'container', layout: {type: 'hbox', align: 'end'}, margin: '0 0 6 0',
                items: [{
                        xtype: 'combobox', itemId: 'annee', fieldLabel: 'Année', labelAlign: 'top', width: 100,
                        margin: '0 10 0 0', editable: false, queryMode: 'local', valueField: 'v', displayField: 'v',
                        store: Ext.create('Ext.data.Store', {fields: ['v'], data: annees}), value: an - 1
                    }, {
                        xtype: 'combobox', itemId: 'mois', fieldLabel: 'Mois', labelAlign: 'top', width: 130,
                        margin: '0 10 0 0', editable: false, queryMode: 'local', valueField: 'v', displayField: 'l',
                        store: Ext.create('Ext.data.Store', {fields: ['v', 'l'], data: mois})
                    },
                    montant('caTtc', 'CA TTC'), montant('achatsTtc', 'Achats TTC'), montant('caHt', 'CA HT', true),
                    montant('nbVentes', 'Nombre de ventes', true), {
                        xtype: 'button', itemId: 'btnEnregistrer', text: 'Enregistrer', iconCls: 'fa fa-save',
                        margin: '0 0 1 0', handler: function (b) {
                            me.enregistrer(b);
                        }
                    }]
            }, {
                xtype: 'component', itemId: 'message', margin: '2 0 8 0', minHeight: 18, html: ''
            }, {
                xtype: 'grid', itemId: 'grille', flex: 1, minHeight: 160,
                emptyText: 'Aucun mois repris.',
                store: Ext.create('Ext.data.Store', {
                    fields: ['mois', {name: 'caTtc', useNull: true}, {name: 'achatsTtc', useNull: true},
                        {name: 'caHt', useNull: true}, {name: 'nbVentes', useNull: true}, 'source', 'auteur',
                        'creeLe', 'modifiePar', 'modifieLe'],
                    data: []
                }),
                columns: [
                    {text: 'Mois', dataIndex: 'mois', width: 140, renderer: R.libelleMois},
                    {text: 'CA TTC', dataIndex: 'caTtc', width: 130, align: 'right', renderer: R.fmt},
                    {text: 'Achats TTC', dataIndex: 'achatsTtc', width: 130, align: 'right', renderer: R.fmt},
                    {text: 'CA HT', dataIndex: 'caHt', width: 120, align: 'right', renderer: R.fmt},
                    {text: 'Ventes', dataIndex: 'nbVentes', width: 90, align: 'right', renderer: R.fmt},
                    {text: 'Saisi par', dataIndex: 'auteur', flex: 1, minWidth: 150, renderer: function (v, m, r) {
                            return Ext.String.htmlEncode(v || '') + (r.get('creeLe') ? ' <span style="color:#64748b">le '
                                    + r.get('creeLe') + '</span>' : '');
                        }},
                    {text: 'Modifié par', dataIndex: 'modifiePar', flex: 1, minWidth: 150, renderer: function (v, m, r) {
                            return v ? Ext.String.htmlEncode(v) + ' <span style="color:#64748b">le ' + r.get('modifieLe')
                                    + '</span>' : '';
                        }},
                    {xtype: 'actioncolumn', width: 40, align: 'center', sortable: false, menuDisabled: true,
                        items: [{iconCls: 'fa fa-trash reprise-retirer', tooltip: 'Retirer ce mois',
                                handler: function (grid, rowIndex, colIndex, item, e) {
                                    var r = grid.getStore().getAt(rowIndex);
                                    PrestigeConfirmation.icone(e.getTarget(), 'Confirmer ?', function () {
                                        me.retirer(r.get('mois'));
                                    });
                                }}]}
                ],
                listeners: {
                    itemclick: function (v, r, item, i, e) {
                        if (e && e.getTarget('.x-action-col-cell')) {
                            return;
                        }
                        me.charger(r);
                    }
                }
            }];
        me.callParent(arguments);
        me.on('afterrender', me.recharger, me);
    },

    /** Message dans la page (jamais de fenêtre) ; erreur en rouge. */
    dire: function (texte, erreur) {
        var c = this.down('#message');
        c.update(texte ? '<span style="color:' + (erreur ? '#b91c1c' : '#15803d') + '">'
                + Ext.String.htmlEncode(texte) + '</span>' : '');
    },

    recharger: function () {
        var me = this, grille = me.down('#grille'), store = grille.getStore();
        store.loading = true;
        Ext.Ajax.request({
            url: '../api/v1/reprise-historique', method: 'GET',
            callback: function () {
                store.loading = false;
            },
            success: function (rep) {
                var r = Ext.JSON.decode(rep.responseText, true) || {};
                if (me.isDestroyed) {
                    return;
                }
                if (!r.success) {
                    me.dire(r.message || 'La liste n\'a pas pu être lue.', true);
                    return;
                }
                store.loadData(r.data || []);
                me.down('#basculement').update(r.basculement
                        ? '<div>Premier mois de ventes dans Prestige : <b>'
                        + testextjs.view.analyse.RepriseHistorique.libelleMois(r.basculement)
                        + '</b>. Ce mois-là s\'additionne aux ventes Prestige ; les mois suivants ne se reprennent pas.</div>'
                        : '<div>Aucune vente dans Prestige pour l\'instant : tout mois passé peut être repris.</div>');
            },
            failure: function () {
                me.dire('Le serveur n\'a pas répondu.', true);
            }
        });
    },

    /** Clic sur une ligne : le mois et ses montants reviennent dans la saisie, pour modification. */
    charger: function (r) {
        var me = this, m = r.get('mois');
        me.down('#annee').setValue(Number(m.slice(0, 4)));
        me.down('#mois').setValue(Number(m.slice(5, 7)));
        me.down('#caTtc').setValue(r.get('caTtc'));
        me.down('#achatsTtc').setValue(r.get('achatsTtc'));
        me.down('#caHt').setValue(r.get('caHt'));
        me.down('#nbVentes').setValue(r.get('nbVentes'));
        me.dire('');
    },

    corps: function () {
        var me = this, v = function (id) {
            var x = me.down('#' + id).getRawValue();
            return x === null || x === undefined || String(x).trim() === '' ? null : String(x).replace(/\s/g, '');
        };
        var an = me.down('#annee').getValue(), mois = me.down('#mois').getValue();
        return {mois: an && mois ? an + '-' + (mois < 10 ? '0' : '') + mois : '', caTtc: v('caTtc'),
            achatsTtc: v('achatsTtc'), caHt: v('caHt'), nbVentes: v('nbVentes')};
    },

    enregistrer: function (b) {
        var me = this, c = me.corps();
        if (!c.mois) {
            me.dire('Choisissez l\'année et le mois.', true);
            return;
        }
        PrestigeConfirmation.bouton(b, 'Confirmer ?', function () {
            b.disable();
            Ext.Ajax.request({
                url: '../api/v1/reprise-historique', method: 'POST',
                headers: {'Content-Type': 'application/json'}, params: Ext.JSON.encode(c),
                callback: function () {
                    if (!b.isDestroyed) {
                        b.enable();
                    }
                },
                success: function (rep) {
                    var r = Ext.JSON.decode(rep.responseText, true) || {};
                    if (me.isDestroyed) {
                        return;
                    }
                    me.dire(r.success ? testextjs.view.analyse.RepriseHistorique.libelleMois(c.mois) + ' enregistré.'
                            : (r.message || 'Le mois n\'a pas pu être enregistré.'), !r.success);
                    if (r.success) {
                        /* la saisie suivante repart a vide : un montant du mois precedent ne se reporte jamais */
                        Ext.each(['caTtc', 'achatsTtc', 'caHt', 'nbVentes'], function (id) {
                            me.down('#' + id).setValue(null);
                        });
                        me.recharger();
                    }
                },
                failure: function () {
                    me.dire('Le serveur n\'a pas répondu.', true);
                }
            });
        });
    },

    retirer: function (mois) {
        var me = this;
        Ext.Ajax.request({
            url: '../api/v1/reprise-historique/' + encodeURIComponent(mois), method: 'DELETE',
            success: function (rep) {
                var r = Ext.JSON.decode(rep.responseText, true) || {};
                if (me.isDestroyed) {
                    return;
                }
                me.dire(r.success ? testextjs.view.analyse.RepriseHistorique.libelleMois(mois) + ' retiré.'
                        : (r.message || 'Le mois n\'a pas pu être retiré.'), !r.success);
                me.recharger();
            },
            failure: function () {
                me.dire('Le serveur n\'a pas répondu.', true);
            }
        });
    }
});
