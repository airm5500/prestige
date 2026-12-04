/* global Ext, PrestigeConfirmation, PrestigeToast */

/*
 * Plan du 03/12, point 2 : controle d'une suggestion de reserve traitee, par pointage.
 *
 * Par produit deplace : quantite sortie, stock theorique de la destination (stock Prestige maintenant, ventes et
 * ajustements compris, pour information) et stock reel compte, saisi par l'utilisateur. Le rapport s'appuie sur le
 * reel : un ecart y figure, le stock n'est pas ajuste. Saisie au clavier : Entree passe au produit suivant. La
 * validation se confirme dans le bouton (aucune fenetre surgissante). Une suggestion deja controlee s'ouvre en lecture :
 * c'est le rapport.
 */
Ext.define('testextjs.view.stockmanagement.reserve.action.controleSuggestion', {
    extend: 'Ext.util.Observable',
    config: {
        suggestionid: '',
        parentview: null
    },

    constructor: function (cfg) {
        var me = this;
        me.initConfig(cfg);
        me.callParent(arguments);
        me.charger();
    },

    charger: function () {
        var me = this;
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v1/suggestion-reserve/' + encodeURIComponent(me.getSuggestionid()) + '/pointage',
            success: function (rep) {
                var o = Ext.JSON.decode(rep.responseText, true) || {};
                if (o.success === false || !o.entete) {
                    if (window.PrestigeToast) {
                        PrestigeToast.afficher(o.message || 'Suggestion introuvable.', {niveau: 'alerte', titre: 'Contrôle'});
                    }
                    return;
                }
                me.afficher(o);
            },
            failure: function () {
                if (window.PrestigeToast) {
                    PrestigeToast.afficher('Lecture de la suggestion impossible.', {niveau: 'alerte', titre: 'Contrôle'});
                }
            }
        });
    },

    afficher: function (o) {
        var me = this, e = o.entete, lecture = !!e.bl_CONTROLEE, dest = e.str_DESTINATION || 'rayon',
                sens = e.str_CATEGORIE === 'RESERVE' ? 'rayon → réserve' : 'réserve → rayon';
        Ext.util.CSS.createStyleSheet('.ctrl-reel-vide{background:#fff8c4 !important}'
                + '.ctrl-ecart-plus{color:#0b57d0;font-weight:bold}.ctrl-ecart-moins{color:#a8231c;font-weight:bold}'
                + '.ctrl-ok{color:#2a6b2e;font-weight:bold}.ctrl-theo{color:#777}', 'ctrl-sugg-style');

        var store = new Ext.data.Store({
            fields: ['lg_SUGGESTION_RESERVE_DETAIL_ID', 'lg_FAMILLE_ID', 'int_CIP', 'str_NAME',
                {name: 'int_QTE_SORTIE', type: 'int'},
                {name: 'int_STOCK_THEORIQUE', type: 'int', useNull: true},
                {name: 'int_STOCK_REEL', type: 'int', useNull: true}],
            data: o.lignes || []
        });

        var cellEditing = Ext.create('Ext.grid.plugin.CellEditing', {
            clicksToEdit: 1,
            listeners: {
                beforeedit: function (ed, ev) {
                    if (lecture) {
                        return false;
                    }
                    me.ligneEnCours = ev.rowIdx;
                },
                edit: function () {
                    me.majBas();
                }
            }
        });
        me.cellEditing = cellEditing;

        var suivant = function (i) {
            Ext.defer(function () {
                var rec = store.getAt(i);
                if (rec && !me.win.isDestroyed) {
                    cellEditing.startEdit(rec, me.grid.down('gridcolumn[dataIndex=int_STOCK_REEL]'));
                } else if (!me.win.isDestroyed) {
                    /* derniere ligne : la main passe a l'observation, puis au bouton */
                    me.win.down('#ctrlObservation').focus(false, 20);
                }
            }, 30);
        };

        var ecartRenderer = function (v, m, rec) {
            var reel = rec.get('int_STOCK_REEL'), theo = rec.get('int_STOCK_THEORIQUE');
            if (reel === null || reel === undefined || theo === null || theo === undefined) {
                return '';
            }
            var d = reel - theo;
            if (d === 0) {
                m.tdCls = 'ctrl-ok';
                return '0 ✓';
            }
            m.tdCls = d > 0 ? 'ctrl-ecart-plus' : 'ctrl-ecart-moins';
            m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode('Écart noté au rapport ; le stock n\'est pas ajusté.') + '"';
            return (d > 0 ? '+' : '') + d;
        };

        me.grid = Ext.create('Ext.grid.Panel', {
            flex: 1,
            border: false,
            store: store,
            columnLines: true,
            plugins: lecture ? [] : [cellEditing],
            viewConfig: {markDirty: false, emptyText: 'Aucun produit déplacé : rien à pointer.', deferEmptyText: false},
            columns: [
                {header: 'CIP', dataIndex: 'int_CIP', width: 90},
                {header: 'Désignation', dataIndex: 'str_NAME', flex: 1, minWidth: 180,
                    renderer: function (v, m) {
                        m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(v || '') + '"';
                        return Ext.String.htmlEncode(v || '');
                    }},
                {header: 'Qté sortie', dataIndex: 'int_QTE_SORTIE', width: 85, align: 'center',
                    tooltip: 'Quantité déplacée par le traitement de la suggestion'},
                {header: 'Stock théorique ' + dest, dataIndex: 'int_STOCK_THEORIQUE', width: 150, align: 'center',
                    tdCls: 'ctrl-theo',
                    tooltip: lecture ? 'Stock Prestige au moment du contrôle (information)'
                            : 'Stock Prestige maintenant, ventes et ajustements compris (information)'},
                {header: 'Stock réel compté', dataIndex: 'int_STOCK_REEL', width: 140, align: 'center',
                    tooltip: 'Comptez le produit en ' + dest + ' et saisissez le nombre trouvé',
                    renderer: function (v, m) {
                        if (v === null || v === undefined) {
                            m.tdCls = 'ctrl-reel-vide';
                            return lecture ? '' : '<span style="color:#b06000">à saisir</span>';
                        }
                        m.style = 'font-weight:bold;';
                        return v;
                    },
                    editor: lecture ? null : {
                        xtype: 'numberfield', minValue: 0, maxValue: 999999, allowDecimals: false,
                        hideTrigger: true, selectOnFocus: true, enableKeyEvents: true,
                        fieldStyle: 'background-color:#fff8c4;font-weight:bold;text-align:center;',
                        listeners: {
                            specialkey: function (f, ev) {
                                if (ev.getKey() !== ev.ENTER) {
                                    return;
                                }
                                ev.stopEvent();
                                var v = f.getValue();
                                if (v === null || v === '' || isNaN(v) || v < 0) {
                                    return;
                                }
                                var i = me.ligneEnCours || 0;
                                cellEditing.completeEdit();
                                suivant(i + 1);
                            }
                        }
                    }},
                {header: 'Écart', itemId: 'colEcart', width: 80, align: 'center', sortable: false, renderer: ecartRenderer}
            ]
        });

        var aide = lecture
                ? (o.bilan ? 'Rapport du contrôle : contrôlée par ' + Ext.String.htmlEncode(e.str_USER_CONTROLE || '')
                        + ' le ' + Ext.String.htmlEncode(e.dt_CONTROLE || '') + '.'
                        : 'Contrôlée par ' + Ext.String.htmlEncode(e.str_USER_CONTROLE || '') + ' le '
                        + Ext.String.htmlEncode(e.dt_CONTROLE || '') + ', sans pointage (contrôle antérieur au 03/12).')
                : 'Comptez chaque produit en <b>' + dest + '</b> et saisissez le <b>stock réel</b> (Entrée : produit suivant). '
                + 'Le stock théorique est donné pour information. Un écart est noté au rapport : <b>le stock n\'est pas modifié</b>.';

        var bas = {
            xtype: 'container', layout: {type: 'hbox', align: 'middle'}, padding: '6 8 0 8',
            items: [
                {xtype: 'textfield', itemId: 'ctrlObservation', flex: 1, maxLength: 500,
                    emptyText: lecture ? '' : 'Observation (facultative)',
                    value: e.str_OBSERVATION_CONTROLE || '', readOnly: lecture,
                    fieldLabel: lecture ? 'Observation' : '', labelWidth: lecture ? 80 : 0, hideLabel: !lecture},
                {xtype: 'tbtext', itemId: 'ctrlBilan', margin: '0 0 0 12', style: 'font-weight:bold;white-space:nowrap'}
            ]
        };

        var hauteur = Math.min(Ext.Element.getViewportHeight() - 30, 560);
        me.win = Ext.create('Ext.window.Window', {
            title: (lecture ? 'Rapport de contrôle' : 'Contrôle par pointage') + ' — suggestion '
                    + Ext.String.htmlEncode(e.str_REF || '') + ' (' + sens + ')',
            itemId: 'ctrlSuggestionWin',
            modal: true,
            width: Math.min(Ext.Element.getViewportWidth() - 20, 900),
            height: hauteur,
            minHeight: 320,
            constrainHeader: true,
            maximizable: true,
            layout: {type: 'vbox', align: 'stretch'},
            items: [
                {xtype: 'component', itemId: 'ctrlAide', padding: '8 10',
                    style: 'background:#eef4fd;border-bottom:1px solid #c8d8f0;line-height:1.5', html: aide},
                me.grid,
                bas
            ],
            buttons: lecture ? [{text: 'Fermer', handler: function () {
                        me.win.close();
                    }}] : [
                {text: 'Valider le contrôle', itemId: 'btnValiderControle', disabled: true, scale: 'medium',
                    handler: function (b) {
                        me.valider(b);
                    }},
                {text: 'Fermer sans valider', handler: function () {
                        me.win.close();
                    }}
            ]
        });
        me.store = store;
        me.lecture = lecture;
        me.bilanServeur = o.bilan || null;
        me.win.show();
        me.majBas();
        if (!lecture && store.getCount() > 0) {
            suivant(0);
        }
    },

    /** Compteur « pointés n / N, écarts » et bouton de validation actif quand tout est pointé. */
    majBas: function () {
        var me = this, n = 0, ecarts = 0, total = me.store.getCount(), somme = 0, t = me.win.down('#ctrlBilan');
        me.store.each(function (r) {
            var reel = r.get('int_STOCK_REEL'), theo = r.get('int_STOCK_THEORIQUE');
            if (reel !== null && reel !== undefined) {
                n++;
                if (theo !== null && theo !== undefined && reel !== theo) {
                    ecarts++;
                    somme += reel - theo;
                }
            }
        });
        if (me.lecture) {
            var b = me.bilanServeur;
            t.setText(b ? b.lignes + ' produit(s) : ' + b.conformes + ' conforme(s), ' + b.ecarts + ' en écart'
                    + (b.ecarts ? ' (total ' + (b.total_ecart > 0 ? '+' : '') + b.total_ecart + ')' : '') : '');
            return;
        }
        t.setText('Pointés : ' + n + ' / ' + total + (n ? ' — écarts : ' + ecarts
                + (ecarts ? ' (total ' + (somme > 0 ? '+' : '') + somme + ')' : '') : ''));
        var btn = me.win.down('#btnValiderControle');
        if (btn && !btn.prestigeConfirmation) {
            btn.setDisabled(total === 0 || n < total);
            btn.setText(n < total ? 'Valider le contrôle (' + (total - n) + ' à saisir)' : 'Valider le contrôle');
        }
    },

    valider: function (bouton) {
        var me = this, lignes = [];
        me.cellEditing.completeEdit();
        me.store.each(function (r) {
            lignes.push({lg_SUGGESTION_RESERVE_DETAIL_ID: r.get('lg_SUGGESTION_RESERVE_DETAIL_ID'),
                int_STOCK_REEL: r.get('int_STOCK_REEL')});
        });
        var obs = Ext.String.trim(me.win.down('#ctrlObservation').getValue() || '');
        PrestigeConfirmation.bouton(bouton, 'Confirmer : valider le contrôle ?', function () {
            Ext.Ajax.request({
                method: 'PUT',
                url: '../api/v1/suggestion-reserve/' + encodeURIComponent(me.getSuggestionid()) + '/controler',
                jsonData: {observation: obs, lignes: lignes},
                success: function (rep) {
                    var res = Ext.JSON.decode(rep.responseText, true) || {};
                    me.dernierMessage = res.message || '';
                    if (res.success === false) {
                        if (window.PrestigeToast) {
                            PrestigeToast.afficher(res.message || 'Contrôle impossible.', {niveau: 'alerte', titre: 'Contrôle'});
                        }
                        return;
                    }
                    if (window.PrestigeToast) {
                        PrestigeToast.afficher(res.message || 'Contrôle enregistré.',
                                {niveau: res.bilan && res.bilan.ecarts ? 'alerte' : 'ok', titre: 'Contrôle'});
                    }
                    me.win.close();
                    if (me.getParentview() && me.getParentview().reloadGrid) {
                        me.getParentview().reloadGrid();
                    }
                },
                failure: function () {
                    if (window.PrestigeToast) {
                        PrestigeToast.afficher('L\'enregistrement du contrôle a échoué.', {niveau: 'alerte', titre: 'Contrôle'});
                    }
                }
            });
        });
    }
});
