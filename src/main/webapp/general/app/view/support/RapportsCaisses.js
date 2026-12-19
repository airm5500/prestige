/* global Ext */

/*
 * Demande du 19/12 : menu « Rapports des caisses » (Centre de support, droit de « Stabilité du serveur »). Le serveur
 * rassemble les rapports du jour (sondes) des caisses qui ont leur propre Payara, a cote du sien : une ligne par jour,
 * par poste et par source. Le detail et la page a telecharger marchent pour chaque source. Une caisse injoignable ou
 * trop ancienne est signalee au-dessus de la grille, sans bloquer l'ecran (appels en parallele, delai court).
 * Onglet « Caisses à interroger » : adresse et port de chaque caisse, enregistres d'un clic confirme dans le bouton.
 * API v1/support/serveur/rapports-caisses*. Aucune fenetre.
 */
Ext.define('testextjs.view.support.RapportsCaisses', {
    extend: 'testextjs.view.support.SupportServeur',
    xtype: 'rapportscaisses',
    title: 'Rapports des caisses',
    caisses: true,

    initComponent: function () {
        var me = this;
        me.styles();
        me.items = [me.ongletRapportJour(), me.ongletListeCaisses()];
        /* pas l'initialisation de « Stabilité du serveur » (ses onglets et leur chargement) : celle du panneau a onglets */
        Ext.tab.Panel.prototype.initComponent.apply(me, arguments);
        me.on('afterrender', function () {
            me.chargerRapportJour();
            me.chargerListeCaisses();
        });
        me.on('tabchange', function (p, t) {
            if (t.itemId === 'ongletListeCaisses') {
                me.chargerListeCaisses();
            }
        });
    },

    ETATS_CAISSE: {OK: 'srv-ok', INJOIGNABLE: 'srv-critique', ANCIENNE: 'srv-ajuster', REFUSEE: 'srv-critique',
        ERREUR: 'srv-critique', DOUBLON: 'srv-ajuster'},

    afficherEtatCaisses: function (caisses) {
        var me = this, c = me.down('#rjCaisses');
        if (!caisses.length) {
            c.update('<div style="padding:6px 10px;color:#5d6d7e">Aucune caisse à interroger : '
                    + 'les déclarer dans l\'onglet « Caisses à interroger ».</div>');
            return;
        }
        c.update('<div class="srv-etat rc-etats" style="padding:6px 10px">' + Ext.Array.map(caisses, function (x) {
            return '<span class="rc-caisse" data-source="' + me.esc(x.source) + '" data-etat="' + me.esc(x.etat) + '">'
                    + '<b>' + me.esc(x.libelle) + '</b> : <span class="' + (me.ETATS_CAISSE[x.etat] || '') + '">'
                    + me.esc(x.etatLibelle) + '</span>' + (x.message ? ' (' + me.esc(x.message) + ')' : '') + '</span>';
        }).join('<br>') + '</div>');
    },

    ongletListeCaisses: function () {
        var me = this;
        return {
            title: 'Caisses à interroger', itemId: 'ongletListeCaisses', iconCls: 'fa fa-desktop', layout: {type: 'vbox', align: 'stretch'},
            tbar: [{text: 'Ajouter une caisse', itemId: 'rcAjouter', iconCls: 'fa fa-plus', handler: function () {
                        var g = me.down('#rcListe'), r = g.getStore().add({adresse: '', port: 8080, libelle: ''})[0];
                        g.getPlugin('rcEdition').startEdit(r, 0);
                    }},
                {text: 'Enregistrer la liste', itemId: 'rcEnregistrer', iconCls: 'fa fa-save', handler: function (b) {
                        me.confirmerDansBouton(b, 'Confirmer : enregistrer ' + me.down('#rcListe').getStore().getCount() + ' caisse(s)', function () {
                            me.enregistrerListeCaisses();
                        });
                    }},
                '->', {xtype: 'tbtext', itemId: 'rcEtat', text: ''}],
            items: [
                {xtype: 'component', html: '<div style="padding:6px 10px;color:#5d6d7e">Une ligne par caisse qui a son propre Payara : '
                            + 'son adresse (nom de la machine ou IP) et le port de Prestige (8080 en général). '
                            + 'Le serveur lit leur rapport du jour avec une clé partagée par la base commune : rien à saisir sur la caisse. '
                            + 'Un clic sur une cellule la modifie ; « Retirer » enlève la ligne de la liste à enregistrer.</div>'},
                {xtype: 'gridpanel', itemId: 'rcListe', flex: 1, columnLines: true, border: false,
                    plugins: [{ptype: 'cellediting', pluginId: 'rcEdition', clicksToEdit: 1}],
                    store: Ext.create('Ext.data.Store', {fields: ['adresse', {name: 'port', type: 'int'}, 'libelle'], data: []}),
                    viewConfig: {emptyText: '<div style="padding:14px;color:#7f8c8d">Aucune caisse déclarée.</div>', deferEmptyText: false},
                    columns: [
                        {text: 'Adresse', dataIndex: 'adresse', flex: 1, editor: {xtype: 'textfield', maxLength: 100}, renderer: function (v) {
                                return me.esc(v);
                            }},
                        {text: 'Port', dataIndex: 'port', width: 90, align: 'right', editor: {xtype: 'numberfield', minValue: 1, maxValue: 65535, allowDecimals: false}},
                        {text: 'Nom affiché', dataIndex: 'libelle', flex: 1, editor: {xtype: 'textfield', maxLength: 40}, renderer: function (v) {
                                return me.esc(v);
                            }},
                        {xtype: 'actioncolumn', width: 90, text: '', items: [{iconCls: 'fa fa-times', tooltip: 'Retirer de la liste', handler: function (g, i) {
                                        g.getStore().removeAt(i);
                                    }}]}
                    ]}
            ]
        };
    },

    chargerListeCaisses: function () {
        var me = this;
        me.appel('GET', 'rapports-caisses/liste', null, function (r) {
            if (me.isDestroyed) {
                return;
            }
            if (!r.success) {
                me.down('#rcEtat').setText('<span class="srv-critique">' + me.esc(r.message) + '</span>');
                return;
            }
            me.down('#rcListe').getStore().loadData(r.caisses || []);
            me.down('#rcEtat').setText((r.caisses || []).length + ' caisse(s)');
        });
    },

    enregistrerListeCaisses: function () {
        var me = this, l = [];
        me.down('#rcListe').getStore().each(function (x) {
            l.push({adresse: Ext.String.trim(String(x.get('adresse') || '')), port: x.get('port'), libelle: Ext.String.trim(String(x.get('libelle') || ''))});
        });
        me.appel('POST', 'rapports-caisses/liste', {caisses: l}, function (r) {
            if (me.isDestroyed) {
                return;
            }
            if (!r.success) {
                me.down('#rcEtat').setText('<span class="srv-critique">' + me.esc(r.message) + '</span>');
                return;
            }
            me.down('#rcListe').getStore().loadData(r.caisses || []);
            me.down('#rcEtat').setText('<span class="srv-ok">Liste enregistrée : ' + (r.caisses || []).length + ' caisse(s)</span>');
            me.chargerRapportJour();
        });
    }
});
