/* global Ext */
/*
 * Demande du 02/12 : historique d'une fiche article, ouvert par le bouton « Historique » de chaque ligne de la liste des
 * articles, dans une fenetre modale (lecture seule). Remplace l'onglet « Historique » de la fenetre de modification.
 *  - periode : selecteur unique Du / Au (ChampPeriode) ; par defaut, debut vide (tout l'historique) jusqu'a aujourd'hui ;
 *  - « Imprimer » : PDF de la periode ; « Excel » et « CSV » : export de la periode ;
 *  - plan du 24/12, point 3 : bouton « Actions » (choix multiple : inventaires, modifications...) ; le serveur filtre
 *    avant de limiter le nombre de lignes, pour l'ecran comme pour les exports ; aucune action cochee = toutes ;
 *  - ecran, PDF, Excel et CSV lisent la meme API (../api/v1/fichearticle/historique/{id}) et les memes colonnes.
 */
Ext.define('testextjs.view.configmanagement.famille.HistoriqueFiche', {
    extend: 'Ext.window.Window',
    alias: 'widget.historiquefiche',
    requires: ['testextjs.view.commun.ChampPeriode'],
    itemId: 'historiqueFicheFenetre',
    cls: 'historique-fiche-fenetre',
    modal: true,
    autoShow: true,
    layout: 'fit',
    width: '90%',
    height: '85%',
    maximizable: true,
    closeAction: 'destroy',
    /** identifiant, CIP et libelle de la fiche */
    ficheId: null,
    cip: '',
    libelle: '',

    initComponent: function () {
        var me = this, hh = Ext.String.htmlEncode;
        me.title = 'Historique de la fiche ' + hh(me.cip || '') + ' ' + hh(me.libelle || '');
        var store = Ext.create('Ext.data.Store', {fields: ['le', 'action', 'auteur', 'quoi', 'champs', 'fiche', 'avecQuoi'], data: []});
        me.items = [{
                xtype: 'gridpanel',
                itemId: 'historiqueFiche',
                cls: 'historique-fiche',
                store: store,
                emptyText: 'Aucune trace pour cette fiche avec ces choix.',
                viewConfig: {deferEmptyText: true, enableTextSelection: true},
                columns: [
                    {text: 'Date', dataIndex: 'le', width: 120, tdCls: 'histo-le', renderer: function (v, m) {
                            m.style = 'white-space:nowrap';
                            return hh(v);
                        }},
                    {text: 'Action', dataIndex: 'action', width: 170, tdCls: 'histo-action', renderer: function (v) {
                            return '<b>' + hh(v) + '</b>';
                        }},
                    {text: 'Par', dataIndex: 'auteur', width: 190, tdCls: 'histo-par', renderer: function (v, m) {
                            m.tdAttr = 'data-qtip="' + hh(hh(v || '')) + '"';
                            return v ? hh(v) : '<span style="color:#999">inconnu</span>';
                        }},
                    {text: 'Détail', dataIndex: 'quoi', flex: 1, tdCls: 'histo-detail', renderer: function (v, m, rec) {
                            m.style = 'white-space:normal';
                            var c = rec.get('champs') || [];
                            if (!c.length) {
                                return hh(v);
                            }
                            /* plan du 08/12, point 1 : les valeurs changees (avant ET apres) en gras, plus le libelle ;
                             * un inventaire affiche aussi sa description (numero, ecart) */
                            return (rec.get('avecQuoi') ? '<div class="histo-quoi">' + hh(v) + '</div>' : '')
                                    + Ext.Array.map(c, function (x) {
                                        return '<div class="histo-champ">' + hh(x.champ) + ' : <b class="histo-avant">' + hh(x.avant)
                                                + '</b> <span style="color:#1f5fa8">→</span> <b class="histo-apres">' + hh(x.apres) + '</b></div>';
                                    }).join('');
                        }},
                    {text: 'Fiche', dataIndex: 'fiche', width: 200, tdCls: 'histo-fiche', renderer: function (v, m) {
                            m.style = 'white-space:normal';
                            return v === 'cette fiche' ? '<span style="color:#666">' + hh(v) + '</span>'
                                    : '<span style="color:#b35c00;font-weight:bold">' + hh(v) + '</span>';
                        }}
                ]
            }];
        me.dockedItems = [{
                xtype: 'toolbar',
                dock: 'top',
                itemId: 'barreHistorique',
                items: [{
                        xtype: 'datefield',
                        itemId: 'dtStart',
                        fieldLabel: 'Du',
                        labelWidth: 22,
                        width: 130,
                        format: 'd/m/Y',
                        submitFormat: 'Y-m-d',
                        maxValue: new Date()
                    }, {
                        xtype: 'datefield',
                        itemId: 'dtEnd',
                        fieldLabel: 'Au',
                        labelWidth: 22,
                        width: 130,
                        format: 'd/m/Y',
                        submitFormat: 'Y-m-d',
                        maxValue: new Date(),
                        value: new Date(),
                        plugins: [{ptype: 'champperiode', debut: 'dtStart', declencher: 'btnRechercher', libelle: 'Période', largeur: 260}]
                    }, {
                        xtype: 'button',
                        itemId: 'btnRechercher',
                        text: 'Rechercher',
                        iconCls: 'searchicon',
                        handler: function () {
                            me.charger();
                        }
                    }, {
                        xtype: 'button',
                        itemId: 'btnActionsHistorique',
                        text: 'Actions : toutes',
                        iconCls: 'icon-check',
                        tooltip: 'Choisir une ou plusieurs actions à afficher, imprimer et exporter',
                        menu: {
                            itemId: 'menuActionsHistorique',
                            plain: true,
                            items: [{text: 'Toutes les actions', itemId: 'toutesActionsHistorique', hideOnClick: false, handler: function () {
                                        me.cocherAucune();
                                    }}, '-']
                        }
                    }, '->', {
                        xtype: 'tbtext',
                        itemId: 'compteHistorique',
                        text: ''
                    }, {
                        xtype: 'button',
                        itemId: 'btnImprimerHistorique',
                        text: 'Imprimer',
                        iconCls: 'printable',
                        tooltip: 'PDF de l\'historique sur la période',
                        handler: function () {
                            window.open(me.url('pdf'));
                        }
                    }, {
                        xtype: 'button',
                        itemId: 'btnExcelHistorique',
                        text: 'Excel',
                        iconCls: 'export_excel_icon',
                        tooltip: 'Export Excel de l\'historique sur la période',
                        handler: function () {
                            me.telecharger('excel');
                        }
                    }, {
                        xtype: 'button',
                        itemId: 'btnCsvHistorique',
                        text: 'CSV',
                        iconCls: 'excel',
                        tooltip: 'Export CSV de l\'historique sur la période (ouvert par Excel)',
                        handler: function () {
                            me.telecharger('csv');
                        }
                    }]
            }];
        me.callParent(arguments);
        me.on('afterrender', function () {
            me.charger();
            me.lireActions();
        }, me, {single: true, delay: 50});
    },

    /** Liste des actions, lue sur le serveur (la meme que celle de la colonne « Action »). */
    lireActions: function () {
        var me = this;
        Ext.Ajax.request({
            url: '../api/v1/fichearticle/historique-actions',
            method: 'GET',
            success: function (r) {
                var res = Ext.JSON.decode(r.responseText, true) || {};
                if (me.isDestroyed || !res.success) {
                    return;
                }
                me.down('#menuActionsHistorique').add(Ext.Array.map(res.data, function (a) {
                    return {xtype: 'menucheckitem', text: Ext.String.htmlEncode(a.libelle), libelle: a.libelle, code: a.code, hideOnClick: false,
                        checkHandler: function () {
                            me.actionsChangees();
                        }};
                }));
            }
        });
    },

    actionsCochees: function () {
        var m = this.down('#menuActionsHistorique');
        return m ? Ext.Array.filter(m.query('menucheckitem'), function (i) {
            return i.checked;
        }) : [];
    },

    cocherAucune: function () {
        Ext.Array.each(this.actionsCochees(), function (i) {
            i.setChecked(false, true);
        });
        this.actionsChangees();
    },

    actionsChangees: function () {
        var me = this, c = me.actionsCochees();
        me.down('#btnActionsHistorique').setText('Actions : ' + (!c.length ? 'toutes' : c.length === 1 ? Ext.String.htmlEncode(c[0].libelle) : c.length + ' choisies'));
        /* plusieurs coches a la suite : une seule lecture */
        clearTimeout(me.minuteurActions);
        me.minuteurActions = setTimeout(function () {
            if (!me.isDestroyed) {
                me.charger();
            }
        }, 300);
    },

    /**
     * Echap dans le champ periode (ou calendrier ouvert) ferme le calendrier, pas la fenetre ; ailleurs, Echap ferme
     * la fenetre comme d'habitude.
     */
    onEsc: function (k, e) {
        var fin = this.down('#dtEnd'), champ = fin && fin.champPeriode, actif = document.activeElement;
        var plugin = fin && Ext.Array.findBy(fin.plugins || [], function (x) {
            return !!x.panneau;
        });
        var panneau = plugin && plugin.panneau;
        if ((panneau && panneau.isVisible()) || (champ && champ.el && actif && champ.el.dom.contains(actif))) {
            if (e && e.stopEvent) {
                e.stopEvent();
            }
            if (panneau && panneau.isVisible()) {
                panneau.hide();
            }
            return;
        }
        this.callParent(arguments);
    },

    /** Parametres de periode et d'actions, communs a la liste et aux exports. */
    parametres: function () {
        var d = this.down('#dtStart').getValue(), a = this.down('#dtEnd').getValue(), f = Ext.Date.format;
        return {dtStart: d ? f(d, 'Y-m-d') : '', dtEnd: a ? f(a, 'Y-m-d') : '', actions: Ext.Array.pluck(this.actionsCochees(), 'code').join(',')};
    },

    url: function (format) {
        return '../api/v1/fichearticle/historique/' + encodeURIComponent(this.ficheId) + (format ? '/' + format : '')
                + '?' + Ext.Object.toQueryString(this.parametres());
    },

    telecharger: function (format) {
        var a = document.createElement('a');
        a.href = this.url(format);
        a.download = '';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
    },

    charger: function () {
        var me = this, grille = me.down('#historiqueFiche'), numero = me.lecture = (me.lecture || 0) + 1;
        grille.setLoading('Lecture du journal...');
        Ext.Ajax.request({
            url: me.url(null),
            method: 'GET',
            callback: function (o, ok, r) {
                /* reponse d'un choix deja remplace : ignoree */
                if (me.isDestroyed || numero !== me.lecture) {
                    return;
                }
                grille.setLoading(false);
                var res = ok ? (Ext.JSON.decode(r.responseText, true) || {}) : {};
                grille.getStore().loadData(res.data || []);
                var n = (res.data || []).length;
                me.down('#compteHistorique').setText(!res.success ? '<span style="color:#c62828">' + Ext.String.htmlEncode(res.msg || 'Lecture impossible') + '</span>'
                        : n + ' ligne(s)' + (res.complet === false ? ' (les plus récentes)' : ''));
            }
        });
    }
});
