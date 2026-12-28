/* global Ext, PrestigeToast */

/*
 * Suite du plan du 27/12, point 9 : « Ventes terminées » > « Réimpressions ». En haut, qui reimprime le plus ; en bas, les
 * ventes reimprimees par la ligne choisie (toutes si aucune) ; double clic ou icone : le detail de la vente et ses produits.
 * Consultation seulement ; droit P_CONTROLE_DUPLICATAS verifie par le serveur.
 */
Ext.define('testextjs.view.vente.ControleReimpressions', {
    extend: 'Ext.window.Window',
    xtype: 'controlereimpressions',
    itemId: 'controleReimpressions',
    title: 'Réimpressions de tickets',
    iconCls: 'icon-grid',
    modal: true,
    maximizable: true,
    layout: {type: 'vbox', align: 'stretch'},
    /** Valeur du filtre « tous les utilisateurs » ; un auteur inconnu a, lui, un identifiant vide. */
    TOUS: '*',
    /** Periode de depart, reprise de l'ecran des ventes. */
    du: null,
    au: null,
    requires: ['testextjs.view.commun.ChampPeriode'],

    initComponent: function () {
        var me = this, code = function (v) {
            return Ext.String.htmlEncode(v === null || v === undefined ? '' : String(v));
        }, nombre = function (v) {
            return Ext.util.Format.number(v, '0,000');
        };
        me.width = Math.min(1100, Ext.Element.getViewportWidth() - 40);
        me.height = Math.min(640, Ext.Element.getViewportHeight() - 40);
        me.utilisateurs = Ext.create('Ext.data.Store', {
            fields: ['userId', 'nom', {name: 'reimpressions', type: 'int'}, {name: 'originaux', type: 'int'},
                {name: 'part', type: 'float'}, {name: 'ventes', type: 'int'}, {name: 'ventesRepetees', type: 'int'},
                {name: 'montant', type: 'int'}]
        });
        me.ventes = Ext.create('Ext.data.Store', {
            fields: ['venteId', 'reference', 'dateVente', {name: 'montant', type: 'int'}, 'caissier', 'reimprimePar',
                {name: 'fois', type: 'int'}, 'derniere', {name: 'delai', type: 'int'}, 'annulee']
        });
        /* demande du 28/12, point 2 : filtre par utilisateur (ceux qui ont reimprime sur la periode), PDF et Excel */
        me.auteurs = Ext.create('Ext.data.Store', {fields: ['userId', 'nom']});
        Ext.apply(me, {
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top',
                    items: [
                        {xtype: 'datefield', itemId: 'du', format: 'd/m/Y', submitFormat: 'Y-m-d', maxValue: new Date(),
                            value: me.du || new Date()},
                        {xtype: 'datefield', itemId: 'au', format: 'd/m/Y', submitFormat: 'Y-m-d', maxValue: new Date(),
                            value: me.au || new Date(),
                            plugins: [{ptype: 'champperiode', debut: 'du', declencher: 'rechercher',
                                    libelle: 'Période', largeur: 230}]},
                        {xtype: 'button', itemId: 'rechercher', text: 'Rechercher', iconCls: 'fa fa-search',
                            handler: function () {
                                me.charger();
                            }},
                        {xtype: 'combobox', itemId: 'auteur', width: 215, margin: '0 0 0 8', store: me.auteurs, valueField: 'userId', displayField: 'nom',
                            queryMode: 'local', editable: false, value: me.TOUS,
                            listeners: {select: function () {
                                    me.charger(true);
                                }}},
                        {xtype: 'button', itemId: 'imprimerListe', text: 'Imprimer', iconCls: 'printable', margin: '0 0 0 8', handler: function () {
                                window.open(me.adresse('pdf'), '_blank');
                            }},
                        {xtype: 'button', itemId: 'exporterListe', text: 'Excel', icon: 'resources/images/icons/fam/excel_icon.png', handler: function () {
                                window.location = me.adresse('excel');
                            }},
                        '->', {xtype: 'tbtext', itemId: 'bilan', text: ''}]
                }, {
                    xtype: 'toolbar', dock: 'bottom', ui: 'footer',
                    items: [{xtype: 'tbtext', itemId: 'suivi', text: ''}, '->',
                        {text: 'Fermer', itemId: 'fermer', handler: function () {
                                me.close();
                            }}]
                }],
            items: [{
                    xtype: 'gridpanel', itemId: 'parUtilisateur', title: 'Par utilisateur', flex: 2, store: me.utilisateurs,
                    viewConfig: {emptyText: '<div style="padding:12px">Aucune réimpression sur la période.</div>',
                        deferEmptyText: true},
                    columns: [
                        {header: 'Utilisateur', dataIndex: 'nom', flex: 1, renderer: code},
                        {header: 'Réimpressions', dataIndex: 'reimpressions', width: 120, align: 'right',
                            renderer: function (v) {
                                return '<b>' + nombre(v) + '</b>';
                            }},
                        {header: 'Tickets d\'origine', dataIndex: 'originaux', width: 130, align: 'right', renderer: nombre},
                        {header: 'Part réimprimée', dataIndex: 'part', width: 130, align: 'right', renderer: function (v) {
                                return String(v).replace('.', ',') + ' %';
                            }},
                        {header: 'Ventes', dataIndex: 'ventes', width: 90, align: 'right', renderer: nombre},
                        {header: 'dont 2 fois ou plus', dataIndex: 'ventesRepetees', width: 140, align: 'right', renderer: nombre},
                        {header: 'Montant des ventes', dataIndex: 'montant', width: 150, align: 'right', renderer: nombre}],
                    listeners: {selectionchange: function (sm, choix) {
                            me.chargerVentes(choix[0] || null);
                        }}
                }, {
                    xtype: 'gridpanel', itemId: 'parVente', title: 'Ventes réimprimées', flex: 3, store: me.ventes,
                    viewConfig: {emptyText: '<div style="padding:12px">Aucune vente.</div>', deferEmptyText: true},
                    tools: [{type: 'refresh', itemId: 'toutes', tooltip: 'Voir les ventes de tous les utilisateurs',
                            handler: function () {
                                me.down('#parUtilisateur').getSelectionModel().deselectAll();
                            }}],
                    columns: [
                        {header: 'Vente', dataIndex: 'reference', width: 120, renderer: function (v, m, r) {
                                return code(v) + (r.get('annulee') ? ' <i>(annulée)</i>' : '');
                            }},
                        {header: 'Vendue le', dataIndex: 'dateVente', width: 125, renderer: code},
                        {header: 'Montant', dataIndex: 'montant', width: 90, align: 'right', renderer: nombre},
                        {header: 'Caissier de la vente', dataIndex: 'caissier', flex: 1, renderer: code},
                        {header: 'Réimprimé par', dataIndex: 'reimprimePar', flex: 1, renderer: code},
                        {header: 'Fois', dataIndex: 'fois', width: 60, align: 'right', renderer: function (v) {
                                return v > 1 ? '<b>' + v + '</b>' : v;
                            }},
                        {header: 'Dernière réimpression', dataIndex: 'derniere', width: 145, renderer: code},
                        {header: 'Après la vente', dataIndex: 'delai', width: 110, align: 'right',
                            renderer: function (v) {
                                return testextjs.view.vente.ControleReimpressions.delai(v);
                            }},
                        {xtype: 'actioncolumn', width: 40, align: 'center', sortable: false, menuDisabled: true,
                            items: [{icon: 'resources/images/icons/fam/loupe.png', tooltip: 'Voir la vente et ses produits',
                                    handler: function (vue, i, j, item, e, rec) {
                                        me.detail(rec);
                                    }}]}],
                    listeners: {itemdblclick: function (vue, rec) {
                            me.detail(rec);
                        }}
                }]
        });
        me.callParent(arguments);
        me.on('afterrender', me.charger, me, {single: true, delay: 1});
    },

    statics: {
        /** Minutes -> « 3 min », « 2 h 05 », « 4 j » ; inconnu : vide. */
        delai: function (minutes) {
            if (minutes < 0) {
                return '';
            }
            if (minutes < 60) {
                return minutes + ' min';
            }
            return minutes < 1440 ? Math.floor(minutes / 60) + ' h ' + Ext.String.leftPad(minutes % 60, 2, '0')
                    : Math.floor(minutes / 1440) + ' j';
        }
    },

    periode: function () {
        return {du: this.down('#du').getSubmitValue(), au: this.down('#au').getSubmitValue()};
    },

    lire: function (chemin, params, grille, suite) {
        var me = this;
        /* une reponse en retard ne remplace pas celle de la derniere demande */
        var n = me['n_' + chemin] = (me['n_' + chemin] || 0) + 1;
        grille.setLoading('Chargement…');
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/duplicatas/' + chemin, params: params, timeout: 60000,
            callback: function (o, ok, rep) {
                if (me.isDestroyed || n !== me['n_' + chemin]) {
                    return;
                }
                grille.setLoading(false);
                var r = ok ? Ext.decode(rep.responseText, true) || {} : {};
                if (r.success) {
                    suite(r);
                    return;
                }
                grille.getStore().removeAll();
                PrestigeToast.afficher(r.msg || 'Lecture impossible. Réessayez.',
                        {niveau: 'erreur', titre: 'Réimpressions'});
            }
        });
    },

    /** Filtre en cours : {} pour tous, sinon {userId}. */
    filtre: function () {
        var v = this.down('#auteur').getValue();
        return v === this.TOUS || v === null ? {} : {userId: v};
    },

    /** PDF ou Excel des ventes affichees : periode et utilisateur (filtre, ou ligne choisie dans la premiere grille). */
    adresse: function (format) {
        var f = this.filtreVentes || {};
        return '../api/v1/duplicatas/' + format + '?' + Ext.Object.toQueryString(Ext.apply(f.userId === undefined ? {tous: true} : {userId: f.userId}, this.demande || this.periode()));
    },

    /** Le choix en cours reste s'il a reimprime sur la nouvelle periode, sinon retour a tous. */
    majAuteurs: function (lignes) {
        var me = this, c = me.down('#auteur'), choix = c.getValue();
        me.auteurs.loadData([{userId: me.TOUS, nom: 'Tous les utilisateurs'}].concat(Ext.Array.map(lignes, function (l) {
            return {userId: l.userId, nom: l.nom};
        })));
        c.setValue(me.auteurs.findExact('userId', choix) >= 0 ? choix : me.TOUS);
    },

    /** @param {Boolean} parFiltre changement d'utilisateur : la liste des utilisateurs ne se relit pas. */
    charger: function (parFiltre) {
        var me = this, g = me.down('#parUtilisateur');
        me.demande = me.periode();
        me.demandeFiltre = parFiltre === true ? me.filtre() : {};
        me.lire('utilisateurs', Ext.apply({}, me.demandeFiltre, me.demande), g, function (r) {
            if (parFiltre !== true) {
                var voulu = me.down('#auteur').getValue();
                me.majAuteurs(r.data);
                if (voulu !== me.TOUS && me.down('#auteur').getValue() === voulu) {
                    me.charger(true);
                    return;
                }
            }
            var total = 0;
            Ext.each(r.data, function (l) {
                total += l.reimpressions;
            });
            me.utilisateurs.loadData(r.data);
            me.down('#bilan').setText('<b>' + Ext.util.Format.number(total, '0,000') + '</b> réimpression'
                    + (total > 1 ? 's' : '') + ', ' + r.data.length + ' utilisateur' + (r.data.length > 1 ? 's' : ''));
            me.down('#suivi').setText(r.debutSuivi ? 'Réimpressions suivies depuis le ' + Ext.String.htmlEncode(r.debutSuivi) : '');
        });
        me.chargerVentes(null);
    },

    chargerVentes: function (rec) {
        var me = this, g = me.down('#parVente');
        g.setTitle(rec ? 'Ventes réimprimées par ' + Ext.String.htmlEncode(rec.get('nom')) : 'Ventes réimprimées');
        var f = rec ? {userId: rec.get('userId')} : me.demandeFiltre && me.demandeFiltre.userId !== undefined ? me.demandeFiltre : {tous: true};
        me.filtreVentes = f;
        me.lire('ventes', Ext.apply({}, f, me.demande), g, function (r) {
            me.ventes.loadData(r.data);
        });
    },

    detail: function (rec) {
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/ventestats/find-one/' + encodeURIComponent(rec.get('venteId')),
            callback: function (o, ok, rep) {
                var r = ok ? Ext.decode(rep.responseText, true) : null;
                if (r && r.data) {
                    Ext.create('testextjs.view.vente.DetailVente', {vente: r.data}).show();
                } else {
                    PrestigeToast.afficher('Le détail de cette vente n\'est pas disponible.',
                            {niveau: 'erreur', titre: 'Réimpressions'});
                }
            }
        });
    }
});
