/* global Ext, PrestigeConfirmation */

/*
 * Plan du 03/12, point 5 : menu « Grossiste » en onglets.
 *  - Liste : l'ecran existant (grossistemanager), sans changement ;
 *  - Mise a jour grossiste : selection de produits (filtres famille, grossiste principal actuel, emplacement,
 *    recherche), toutes les lignes du resultat ou certaines, puis changement de leur grossiste principal. Un produit
 *    sans fiche chez le nouveau grossiste y recoit une fiche avec le meme code ; chaque changement est trace dans le
 *    journal de la fiche ; un rapport donne les succes, les echecs et les produits ignores.
 *  - Fichiers d'importation (demande du 23/12) : modeles de fichier de chaque grossiste (FichiersImport).
 *  - Fichiers d'exportation : fichier de commande de chaque grossiste (FichiersExport).
 * Confirmation dans le bouton (aucune fenetre surgissante). Le menu ouvre ce conteneur (App.ecranReel).
 */
Ext.define('testextjs.view.configmanagement.grossiste.GrossisteOnglets', {
    extend: 'Ext.panel.Panel',
    xtype: 'grossisteonglets',
    requires: ['testextjs.view.configmanagement.grossiste.GrossisteManager', 'testextjs.view.configmanagement.grossiste.FichiersImport', 'testextjs.view.configmanagement.grossiste.FichiersExport', 'Ext.selection.CheckboxModel'],
    layout: 'card',
    border: false,
    header: false,
    cls: 'cec-hub grossiste-hub',
    config: {
        nameintern: '',
        titre: '',
        odatasource: ''
    },
    URL: '../api/v1/grossiste-mise-a-jour/',
    PAGE: 50,

    ONGLETS: [{cle: 'liste', texte: 'Liste', aide: 'Grossistes enregistrés'},
        {cle: 'maj', texte: 'Mise à jour grossiste', aide: 'Changer le grossiste principal d\'une sélection de produits'},
        {cle: 'fichiers', texte: 'Fichiers d\'importation', aide: 'Indiquer à Prestige comment lire les fichiers de chaque grossiste'},
        {cle: 'exports', texte: 'Fichiers d\'exportation', aide: 'Choisir les colonnes du fichier de commande envoyé à chaque grossiste'}],

    initComponent: function () {
        var me = this;
        me.choisis = {};
        me.exclus = {};
        me.liste = Ext.create('testextjs.view.configmanagement.grossiste.GrossisteManager', {header: false});
        me.habiller(me.liste);
        me.maj = me.creerMiseAJour();
        me.fichiers = Ext.create('testextjs.view.configmanagement.grossiste.FichiersImport');
        me.exports = Ext.create('testextjs.view.configmanagement.grossiste.FichiersExport');
        Ext.apply(me, {
            items: [me.liste, me.maj, me.fichiers, me.exports],
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top', itemId: 'ongletsGrossiste', cls: 'cec-onglets', layout: {type: 'hbox', pack: 'start', align: 'middle'},
                    items: Ext.Array.map(me.ONGLETS, function (o) {
                        return {xtype: 'button', itemId: 'gro-' + o.cle, text: o.texte, cls: 'cec-onglet', toggleGroup: 'gro-onglets-' + me.id,
                            allowDepress: false, pressed: o.cle === 'liste', tooltip: o.aide, handler: function () {
                                me.afficher(o.cle);
                            }};
                    })
                }]
        });
        me.callParent(arguments);
    },

    habiller: function (ecran) {
        var A = window.PrestigeAffichage;
        if (A && (A.THEME_PARTOUT || Ext.Array.some(A.ECRANS_STYLE_VENTE || [], function (x) {
            return ecran.isXType(x);
        }))) {
            A.habillerStyleVente(ecran);
        }
    },

    afficher: function (cle) {
        var me = this;
        Ext.each(me.ONGLETS, function (x) {
            var b = me.down('#gro-' + x.cle);
            if (b && b.pressed !== (x.cle === cle)) {
                b.toggle(x.cle === cle, true);
            }
        });
        if (cle === 'maj') {
            me.getLayout().setActiveItem(me.maj);
            if (!me.majChargee) {
                me.majChargee = true;
                me.rechercher();
            }
            return me.maj;
        }
        if (cle === 'fichiers') {
            me.getLayout().setActiveItem(me.fichiers);
            me.memeGrossiste(me.exports.champ('feGrossiste'), me.fichiers.champ('fiGrossiste'), me.fichiers);
            return me.fichiers;
        }
        if (cle === 'exports') {
            me.getLayout().setActiveItem(me.exports);
            me.memeGrossiste(me.fichiers.champ('fiGrossiste'), me.exports.champ('feGrossiste'), me.exports);
            return me.exports;
        }
        me.getLayout().setActiveItem(me.liste);
        me.liste.getStore().reload();
        return me.liste;
    },

    /** Passage d'un onglet de fichiers a l'autre : le grossiste choisi suit, sans remplacer un choix deja fait. */
    memeGrossiste: function (source, cible, ecran) {
        if (source.getValue() && !cible.getValue()) {
            ecran.ouvrir(source.getValue(), source.getRawValue());
        }
    },

    comboDistant: function (itemId, libelle, url, largeurLibelle, avecTous) {
        var store = Ext.create('Ext.data.Store', {
            fields: ['id', 'libelle'], pageSize: 99999, autoLoad: false,
            proxy: {type: 'ajax', url: url, reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: avecTous ? {} : {load: function (s) {
                    s.each(function (r) {
                        if (r.get('id') === 'ALL') {
                            s.remove(r);
                        }
                    });
                }}
        });
        return {xtype: 'combobox', itemId: itemId, fieldLabel: libelle, labelWidth: largeurLibelle, labelStyle: 'white-space:nowrap', store: store,
            valueField: 'id', displayField: 'libelle', queryMode: 'remote', minChars: 2, typeAhead: false,
            pageSize: 99999, flex: 1, emptyText: 'Tous'};
    },

    creerMiseAJour: function () {
        var me = this;
        var store = Ext.create('Ext.data.Store', {
            fields: ['id', 'cip', 'nom', 'famille', 'grossiste', 'grossisteId', 'rayon', 'code'],
            pageSize: me.PAGE, remoteSort: false,
            proxy: {type: 'ajax', url: me.URL + 'produits', timeout: 240000,
                reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {
                beforeload: function (s) {
                    /* filtres du resultat affiche : « Tout le résultat » s'applique a eux, pas a un champ modifie depuis */
                    me.derniersFiltres = me.filtres();
                    s.getProxy().extraParams = me.derniersFiltres;
                },
                load: function (s, recs, reussi) {
                    if (reussi === false) {
                        me.etat('La liste des produits n\'a pas pu être chargée : réessayez avec « Rechercher ».', true);
                    }
                    me.recocher();
                }
            }
        });
        me.storeProduits = store;
        var rapport = Ext.create('Ext.data.Store', {
            fields: ['id', 'cip', 'nom', 'avant', 'resultat', 'detail'], pageSize: me.PAGE,
            proxy: {type: 'memory', enablePaging: true, reader: {type: 'json'}}, data: []
        });
        me.storeRapport = rapport;
        var touche = function (champ) {
            champ.on('specialkey', function (f, e) {
                if (e.getKey() === e.ENTER) {
                    me.rechercher();
                }
            });
        };
        return Ext.create('Ext.panel.Panel', {
            itemId: 'majGrossiste', layout: 'fit', border: false,
            dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'filtresMajGrossiste', items: [
                        me.comboDistant('filtreFamille', 'Famille', '../api/v1/common/famillearticles', 52, true),
                        me.comboDistant('filtreGrossiste', 'Grossiste actuel', '../api/v1/common/grossiste', 108, true),
                        me.comboDistant('filtreRayon', 'Emplacement', '../api/v1/common/rayons', 88, true),
                        {xtype: 'textfield', itemId: 'rechercheMajGrossiste', emptyText: 'CIP, EAN ou désignation', flex: 1,
                            listeners: {render: touche}},
                        {xtype: 'button', itemId: 'rechercherMajGrossiste', text: 'Rechercher', iconCls: 'searchicon', handler: function () {
                                me.rechercher();
                            }}
                    ]}, {xtype: 'toolbar', dock: 'top', itemId: 'actionMajGrossiste', items: [
                        Ext.apply(me.comboDistant('nouveauGrossiste', 'Nouveau grossiste principal', '../api/v1/common/grossiste', 165, false),
                                {emptyText: 'Choisir le grossiste...', flex: 1.4, maxWidth: 520}),
                        {xtype: 'checkbox', itemId: 'toutResultat', boxLabel: 'Tout le résultat', margin: '0 0 0 12',
                            tooltip: 'Cochée : tous les produits du résultat (toutes les pages), sauf ceux que vous décochez',
                            listeners: {change: function (c, v) {
                                    me.choisis = {};
                                    me.exclus = {};
                                    me.recocher();
                                    me.majCompte();
                                }}},
                        {xtype: 'tbtext', itemId: 'compteMajGrossiste', text: '0 produit choisi'},
                        '->',
                        {xtype: 'button', itemId: 'appliquerMajGrossiste', text: 'Changer le grossiste principal', cls: 'btn-primary',
                            tooltip: 'Change le grossiste principal des produits choisis (confirmation dans ce bouton)', handler: function (b) {
                                var g = me.down('#nouveauGrossiste'), n = me.nombreChoisis();
                                if (!g.getValue()) {
                                    me.etat('Choisissez d\'abord le nouveau grossiste principal.', true);
                                    g.focus(false, 50);
                                    return;
                                }
                                if (!n) {
                                    me.etat('Cochez au moins un produit, ou « Tout le résultat ».', true);
                                    return;
                                }
                                PrestigeConfirmation.bouton(b, 'Confirmer : ' + n + ' produit' + (n > 1 ? 's' : '') + ' vers ' + g.getRawValue() + ' ?', function () {
                                    me.appliquer();
                                });
                            }}
                    ]}, {xtype: 'toolbar', dock: 'top', itemId: 'etatMajGrossisteBarre', items: [{xtype: 'tbtext', itemId: 'etatMajGrossiste',
                            text: 'Filtrez, cochez les produits (ou « Tout le résultat »), choisissez le nouveau grossiste, puis cliquez « Changer le grossiste principal ».'}]}],
            items: [{xtype: 'tabpanel', itemId: 'detailsMajGrossiste', plain: true, items: [
                        {xtype: 'gridpanel', itemId: 'produitsMajGrossiste', title: 'Produits', store: store,
                            selModel: Ext.create('Ext.selection.CheckboxModel', {mode: 'SIMPLE', checkOnly: false,
                                listeners: {
                                    select: function (sm, rec) {
                                        if (!me.recochage) {
                                            if (me.toutResultat()) {
                                                delete me.exclus[rec.get('id')];
                                            } else {
                                                me.choisis[rec.get('id')] = true;
                                            }
                                            me.majCompte();
                                        }
                                    },
                                    deselect: function (sm, rec) {
                                        if (!me.recochage) {
                                            if (me.toutResultat()) {
                                                me.exclus[rec.get('id')] = true;
                                            } else {
                                                delete me.choisis[rec.get('id')];
                                            }
                                            me.majCompte();
                                        }
                                    }
                                }}),
                            columns: [
                                {header: 'CIP', dataIndex: 'cip', width: 95},
                                {header: 'Désignation', dataIndex: 'nom', flex: 2, minWidth: 180},
                                {header: 'Famille', dataIndex: 'famille', flex: 1},
                                {header: 'Grossiste principal', dataIndex: 'grossiste', flex: 1},
                                {header: 'Code chez lui', dataIndex: 'code', width: 118},
                                {header: 'Emplacement', dataIndex: 'rayon', flex: 1}],
                            viewConfig: {emptyText: 'Aucun produit.', deferEmptyText: false},
                            bbar: {xtype: 'pagingtoolbar', store: store, displayInfo: true, itemId: 'pagesMajGrossiste'}},
                        {xtype: 'gridpanel', itemId: 'rapportMajGrossiste', title: 'Rapport', store: rapport,
                            columns: [
                                {header: 'Résultat', dataIndex: 'resultat', width: 85, renderer: function (v, m) {
                                        m.style = 'font-weight:bold;color:' + (v === 'Succès' ? '#2E7D32' : v === 'Échec' ? '#C62828' : '#6d6d6d');
                                        return v;
                                    }},
                                {header: 'CIP', dataIndex: 'cip', width: 95},
                                {header: 'Désignation', dataIndex: 'nom', flex: 2, minWidth: 160},
                                {header: 'Grossiste avant', dataIndex: 'avant', flex: 1},
                                {header: 'Détail', dataIndex: 'detail', flex: 2.4, renderer: function (v, m) {
                                        m.tdAttr = 'data-qtip="' + Ext.String.htmlEncode(Ext.String.htmlEncode(v || '')) + '"';
                                        return Ext.String.htmlEncode(v || '');
                                    }}],
                            viewConfig: {emptyText: 'Aucune mise à jour pour le moment.', deferEmptyText: false},
                            bbar: {xtype: 'pagingtoolbar', store: rapport, displayInfo: true, itemId: 'pagesRapportGrossiste'}}
                    ]}]
        });
    },

    toutResultat: function () {
        var c = this.down('#toutResultat');
        return !!(c && c.getValue());
    },

    filtres: function () {
        var me = this, v = function (id) {
            var c = me.down('#' + id), x = c ? c.getValue() : null;
            return x === null || x === undefined ? '' : String(x);
        };
        return {familleId: v('filtreFamille'), grossisteId: v('filtreGrossiste'), rayonId: v('filtreRayon'),
            query: v('rechercheMajGrossiste')};
    },

    nombreChoisis: function () {
        var me = this;
        if (me.toutResultat()) {
            return Math.max(0, me.storeProduits.getTotalCount() - Ext.Object.getKeys(me.exclus).length);
        }
        return Ext.Object.getKeys(me.choisis).length;
    },

    majCompte: function () {
        var n = this.nombreChoisis(), t = this.down('#compteMajGrossiste');
        if (t) {
            t.setText('<b>' + n + '</b> produit' + (n > 1 ? 's' : '') + ' choisi' + (n > 1 ? 's' : ''));
        }
    },

    /* apres chargement d'une page : les cases suivent la selection gardee (d'une page a l'autre) */
    recocher: function () {
        var me = this, g = me.down('#produitsMajGrossiste');
        if (!g) {
            return;
        }
        var sm = g.getSelectionModel(), aCocher = [];
        me.storeProduits.each(function (r) {
            if (me.toutResultat() ? !me.exclus[r.get('id')] : me.choisis[r.get('id')]) {
                aCocher.push(r);
            }
        });
        me.recochage = true;
        try {
            sm.deselectAll(true);
            if (aCocher.length) {
                sm.select(aCocher, false, true);
            }
        } finally {
            me.recochage = false;
        }
        me.majCompte();
    },

    rechercher: function () {
        var me = this;
        me.choisis = {};
        me.exclus = {};
        me.storeProduits.loadPage(1);
    },

    etat: function (texte, erreur) {
        var t = this.down('#etatMajGrossiste');
        if (t) {
            t.setText('<span style="color:' + (erreur ? '#C62828;font-weight:bold' : '#2E7D32') + '">'
                    + Ext.String.htmlEncode(texte) + '</span>');
        }
    },

    appliquer: function () {
        var me = this, b = me.down('#appliquerMajGrossiste'), f = me.derniersFiltres || me.filtres();
        var corps = {grossisteId: me.down('#nouveauGrossiste').getValue(), mode: me.toutResultat() ? 'ALL' : 'SELECTION',
            ids: Ext.Object.getKeys(me.choisis), exclus: Ext.Object.getKeys(me.exclus),
            familleId: f.familleId, filtreGrossisteId: f.grossisteId, rayonId: f.rayonId, query: f.query};
        b.disable();
        me.maj.setLoading('Mise à jour des produits...');
        Ext.Ajax.request({
            method: 'POST', url: me.URL + 'appliquer', jsonData: corps, timeout: 600000,
            success: function (response) {
                me.maj.setLoading(false);
                b.enable();
                var o = Ext.JSON.decode(response.responseText, true) || {};
                if (!o.success) {
                    me.etat(o.msg || 'Mise à jour impossible : rien n\'a été modifié.', true);
                    return;
                }
                me.afficherRapport(o);
                me.storeProduits.load();
            },
            failure: function () {
                me.maj.setLoading(false);
                b.enable();
                me.etat('Le serveur ne répond pas : rien n\'a été modifié.', true);
            }
        });
    },

    afficherRapport: function (o) {
        var me = this, s = me.storeRapport;
        s.getProxy().data = o.lignes || [];
        s.currentPage = 1;
        s.load();
        var d = me.down('#detailsMajGrossiste'), r = me.down('#rapportMajGrossiste');
        r.setTitle('Rapport : ' + o.succes + ' succès, ' + o.echecs + ' échec' + (o.echecs > 1 ? 's' : '') + ', ' + o.ignores + ' ignoré' + (o.ignores > 1 ? 's' : ''));
        d.setActiveTab(r);
        me.choisis = {};
        me.exclus = {};
        me.etat(o.succes + ' produit' + (o.succes > 1 ? 's' : '') + ' basculé' + (o.succes > 1 ? 's' : '') + ' vers ' + o.grossiste
                + (o.fichesCreees ? ', ' + o.fichesCreees + ' fiche' + (o.fichesCreees > 1 ? 's' : '') + ' créée' + (o.fichesCreees > 1 ? 's' : '') : '')
                + (o.fichesReactivees ? ', ' + o.fichesReactivees + ' réactivée' + (o.fichesReactivees > 1 ? 's' : '') : '')
                + (o.echecs ? ', ' + o.echecs + ' échec' + (o.echecs > 1 ? 's' : '') + ' (voir le rapport)' : '')
                + (o.ignores ? ', ' + o.ignores + ' déjà chez ce grossiste' : '') + '.', o.echecs > 0 && !o.succes);
    }
});
