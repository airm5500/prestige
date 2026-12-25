/* global Ext */

/*
 * Recap TVA d'une annee (plan du 24/12, point 8), place dans les deux ecrans de statistique de TVA. Deux presentations
 * des memes chiffres : « Etat annuel » (modele de l'officine) et « Par taux » (colonnes de l'onglet TVA). « Imprimer »
 * sort celle qui est affichee.
 */
Ext.define('testextjs.view.Report.resultatstva.RecapTva', {
    extend: 'Ext.panel.Panel',
    xtype: 'recaptva',
    layout: 'card',
    border: false,
    /* false dans le menu « tout compris » : les produits coches hors chiffre d'affaires comptent, comme son onglet TVA */
    sansCoches: true,

    initComponent: function () {
        var me = this, annee = new Date().getFullYear(), annees = [], i;
        for (i = 0; i < 10; i++) {
            annees.push([annee - i, String(annee - i)]);
        }
        var montant = function (v) {
            return v === null || v === undefined || v === '' ? '&nbsp;' : Ext.util.Format.number(v, '0,000');
        };
        var gras = function (texte, oui) {
            return oui ? '<b>' + texte + '</b>' : texte;
        };
        var colonne = function (titre, champ, jaune) {
            return {
                text: titre, dataIndex: champ, montant: true, width: 110, align: 'right', sortable: false,
                renderer: function (v, meta, rec) {
                    if (jaune) {
                        meta.style = 'background-color:#fff59d;';
                    }
                    return gras(montant(v), rec.get('mois') === 0);
                }
            };
        };
        var colonneTaux = function (titre, champ) {
            return {
                text: titre, dataIndex: champ, flex: 1, minWidth: 110, align: 'right', sortable: false,
                renderer: function (v, meta, rec) {
                    var type = rec.get('type');
                    if (type !== 'TAUX') {
                        meta.style = 'background-color:' + (type === 'SOUS_TOTAL' ? '#f5f5f5' : '#e3e7ec') + ';';
                    }
                    if (champ === 'libelle') {
                        return gras(type === 'TAUX' ? v + ' %' : v, type !== 'TAUX');
                    }
                    return gras(montant(v), type !== 'TAUX');
                }
            };
        };
        me.storeEtat = Ext.create('Ext.data.Store', {
            fields: [{name: 'mois', type: 'int'}, 'libelle', 'ht', 'exonere', 'taxable', 'exigible', 'deductible', 'tvaAPayer'],
            proxy: 'memory'
        });
        me.storeTaux = Ext.create('Ext.data.Store', {
            fields: [{name: 'mois', type: 'int'}, 'type', 'libelle', 'montantHt', 'montantTva', 'montantTtc'],
            proxy: 'memory'
        });
        var basculer = function (carte) {
            return function (b, enfonce) {
                if (enfonce) {
                    me.getLayout().setActiveItem(carte);
                }
            };
        };
        var groupe = me.id + '-presentation';
        Ext.apply(me, {
            dockedItems: [{
                    xtype: 'toolbar',
                    dock: 'top',
                    items: [{
                            xtype: 'combobox',
                            itemId: 'recapAnnee',
                            fieldLabel: 'Année',
                            labelWidth: 45,
                            width: 130,
                            store: annees,
                            value: annee,
                            editable: false,
                            queryMode: 'local',
                            listeners: {select: function () {
                                    me.charger();
                                }}
                        }, '-', {
                            text: 'État annuel',
                            itemId: 'recapEtat',
                            cls: 'recap-bascule',
                            enableToggle: true,
                            toggleGroup: groupe,
                            allowDepress: false,
                            pressed: true,
                            toggleHandler: basculer(0)
                        }, {
                            text: 'Par taux',
                            itemId: 'recapTaux',
                            cls: 'recap-bascule',
                            enableToggle: true,
                            toggleGroup: groupe,
                            allowDepress: false,
                            toggleHandler: basculer(1)
                        }, '-', {
                            text: 'Actualiser',
                            itemId: 'recapActualiser',
                            tooltip: 'Recalculer l\'année affichée',
                            handler: function () {
                                me.charger();
                            }
                        }, {
                            text: 'Imprimer',
                            itemId: 'recapImprimer',
                            iconCls: 'printable',
                            tooltip: 'Imprimer la présentation affichée',
                            handler: me.imprimer,
                            scope: me
                        }, {
                            xtype: 'tbtext',
                            itemId: 'recapVide',
                            hidden: true,
                            text: 'Aucune vente ni bon de livraison sur cette année'
                        }]
                }, {
                    xtype: 'component',
                    dock: 'bottom',
                    itemId: 'recapNote',
                    padding: '4 8',
                    style: 'color:#666;font-size:11px;',
                    html: 'TVA déductible : bons de livraison entrés en stock, au mois de leur date de livraison.'
                            + ' Retours fournisseurs non déduits ; TVA des autres charges non comprise.'
                }],
            items: [{
                    xtype: 'gridpanel',
                    itemId: 'recapGrilleEtat',
                    border: false,
                    columnLines: true,
                    enableColumnMove: false,
                    enableColumnHide: false,
                    store: me.storeEtat,
                    /* colonnes groupees : ExtJS n'y etire rien, la largeur est donc partagee ici */
                    listeners: {resize: function (grille, largeur) {
                            var part = Math.max(100, Math.floor((largeur - 110 - Ext.getScrollbarSize().width - 4) / 6));
                            Ext.suspendLayouts();
                            Ext.each(grille.query('gridcolumn[montant]'), function (c) {
                                c.setWidth(part);
                            });
                            Ext.resumeLayouts(true);
                        }},
                    columns: [{
                            text: 'Mois', dataIndex: 'libelle', width: 110, sortable: false,
                            renderer: function (v, meta, rec) {
                                return gras(v, rec.get('mois') === 0);
                            }
                        }, {
                            text: 'Chiffre d\'affaires',
                            columns: [colonne('HT (X)', 'ht'), colonne('Exonéré', 'exonere', true),
                                colonne('Taxable HT (Y)', 'taxable', true)]
                        }, {
                            text: 'TVA',
                            columns: [colonne('Exigible (Z)', 'exigible'), colonne('Déductible', 'deductible'),
                                colonne('À payer', 'tvaAPayer', true)]
                        }]
                }, {
                    xtype: 'gridpanel',
                    itemId: 'recapGrilleTaux',
                    border: false,
                    columnLines: true,
                    enableColumnMove: false,
                    enableColumnHide: false,
                    store: me.storeTaux,
                    columns: [colonneTaux('Taux', 'libelle'), colonneTaux('Total HT', 'montantHt'),
                        colonneTaux('Total TVA', 'montantTva'), colonneTaux('Total TTC', 'montantTtc')]
                }],
            listeners: {
                /* charge a la premiere ouverture de l'onglet seulement : douze mois a calculer */
                activate: function () {
                    if (!me.charge) {
                        me.charger();
                    }
                }
            }
        });
        me.callParent(arguments);
    },

    annee: function () {
        return this.down('#recapAnnee').getValue();
    },

    presentation: function () {
        return this.down('#recapTaux').pressed ? 'TAUX' : 'ETAT';
    },

    montrer: function (recap) {
        this.storeEtat.loadData(recap.lignes.concat([recap.total]));
        this.storeTaux.loadData(recap.parTaux);
        this.down('#recapVide').setVisible(!!recap.vide);
    },

    charger: function () {
        var me = this, demande = me.demande = (me.demande || 0) + 1;
        me.charge = true;
        me.setLoading('Calcul de l\'année...');
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v3/tvas/recap-annuel',
            params: {annee: me.annee(), sansCoches: me.sansCoches},
            timeout: 600000,
            callback: function (opts, succes, response) {
                /* une autre annee a ete choisie entre-temps : sa reponse seule compte */
                if (me.isDestroyed || demande !== me.demande) {
                    return;
                }
                me.setLoading(false);
                var r = (response && Ext.JSON.decode(response.responseText, true)) || {};
                if (!succes || !r.success) {
                    me.charge = false;
                    me.storeEtat.removeAll();
                    me.storeTaux.removeAll();
                    Ext.Msg.alert('Message', r.msg || 'Un problème avec le serveur');
                    return;
                }
                me.montrer(r);
            }
        });
    },

    /* l'onglet est ouvert dans le clic (Firefox) ; il recoit le PDF, ou se ferme si l'edition echoue */
    imprimer: function () {
        var me = this, annee = me.annee(), onglet = window.PrestigeEditions.ouvrirOnglet();
        Ext.Ajax.request({
            method: 'GET',
            url: '../api/v3/tvas/recap-annuel/print',
            params: {annee: annee, presentation: me.presentation(), sansCoches: me.sansCoches},
            timeout: 600000,
            callback: function (opts, succes, response) {
                var r = (response && Ext.JSON.decode(response.responseText, true)) || {};
                if (succes && r.success && r.msg) {
                    window.PrestigeEditions.afficher(onglet, '..' + r.msg);
                    /* le PDF est recalcule : l'ecran montre les memes chiffres, si l'annee n'a pas change entre-temps */
                    if (!me.isDestroyed && r.recap && me.annee() === annee) {
                        me.montrer(r.recap);
                    }
                } else {
                    window.PrestigeEditions.fermer(onglet);
                    Ext.Msg.alert('Message', r.msg || 'Impossible de générer le PDF');
                }
            }
        });
    }
});
