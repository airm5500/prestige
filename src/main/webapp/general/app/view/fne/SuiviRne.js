/* global Ext, PrestigeModeFne */

/*
 * Suivi des tickets RNE (demande du 22/12) : ventes envoyees a la FNE (modele B2C) qui ne sont pas certifiees, ou
 * dont l'avoir a echoue. API v1/rne, droit P_SM_SUIVI_RNE, menu CENTRE DE SUPPORT (V9.0.1).
 *  - Periode Du / Au (champ periode unique), filtre d'etat (a traiter par defaut).
 *  - « Relancer » renvoie la vente a la FNE ; « Réimprimer le reçu » sort le recu RNE (DUPLICATA s'il est certifie).
 *  - « Émettre l'avoir » (vente annulee dont l'avoir a echoue) : confirmation dans le bouton (second clic), Echap ou
 *    changement de ligne l'annule. Aucune fenetre.
 */
Ext.define('testextjs.view.fne.SuiviRne', {
    extend: 'Ext.panel.Panel',
    xtype: 'suivirne',
    cls: 'suivirne',
    title: 'Suivi des tickets RNE',
    layout: 'fit',
    requires: ['testextjs.view.commun.ChampPeriode'],

    STATUTS: {NON_CERTIFIE: 'Non certifiée', CERTIFIE: 'Certifiée', SANS_OBJET: 'Sans objet',
        AVOIR_CERTIFIE: 'Avoir certifié', AVOIR_ECHEC: 'Avoir en échec'},

    initComponent: function () {
        var me = this, aujourdhui = new Date(), debut = Ext.Date.add(aujourdhui, Ext.Date.DAY, -30);
        me.store = Ext.create('Ext.data.Store', {
            fields: ['venteId', 'statut', {name: 'montant', type: 'int'}, 'moyenPaiement', 'reference', 'message',
                {name: 'essais', type: 'int'}, 'creeLe', 'majLe', 'ticket', 'avoirReference', 'avoirMessage', 'mode'],
            pageSize: 20,
            proxy: {type: 'ajax', url: '../api/v1/rne/ventes', timeout: 60000, enablePaging: false,
                reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {
                beforeload: function (st) {
                    st.getProxy().extraParams = me.filtres();
                },
                load: function (st, recs, ok) {
                    var o = st.getProxy().getReader().rawData || {};
                    me.modeFne = o.modeFne;
                    me.down('#rneResume').update(!ok || o.success === false
                            ? '<span style="color:#b91c1c">' + me.e(o.msg || 'Liste indisponible (droit ou connexion).') + '</span>'
                            : (o.actif ? '' : '<b>Ticket RNE désactivé</b> (paramètre KEY_RNE_TICKET à 0) — ')
                            + o.total + ' vente(s)');
                    me.majBoutons();
                }
            }
        });
        Ext.apply(me, {
            dockedItems: [{xtype: 'toolbar', dock: 'top', items: [
                        {xtype: 'datefield', itemId: 'rneDu', fieldLabel: 'Du', labelWidth: 22, width: 135, format: 'd/m/Y', value: debut, maxValue: aujourdhui},
                        {xtype: 'datefield', itemId: 'rneAu', fieldLabel: 'au', labelWidth: 20, width: 133, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui,
                            plugins: [{ptype: 'champperiode', debut: 'rneDu', declencher: 'rneChercher', libelle: 'Période', largeur: 230}]},
                        {xtype: 'combobox', itemId: 'rneStatut', fieldLabel: 'État', labelWidth: 30, width: 200, editable: false, queryMode: 'local',
                            value: 'A_TRAITER', store: [['A_TRAITER', 'À traiter'], ['NON_CERTIFIE', 'Non certifiées'], ['AVOIR_ECHEC', 'Avoirs en échec'],
                                ['CERTIFIE', 'Certifiées'], ['AVOIR_CERTIFIE', 'Avoirs certifiés'], ['TOUS', 'Toutes']],
                            listeners: {select: function () {
                                    me.store.load();
                                }}},
                        {xtype: 'button', itemId: 'rneChercher', text: 'Rechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire', handler: function () {
                                me.store.load();
                            }},
                        '->', {xtype: 'component', itemId: 'rneResume', html: ''}
                    ]}, {xtype: 'toolbar', dock: 'bottom', items: [
                        {xtype: 'button', itemId: 'rneRelancer', text: 'Relancer la certification', cls: 'ordo-btn-primaire', disabled: true, handler: function () {
                                me.agir('relancer');
                            }},
                        {xtype: 'button', itemId: 'rneReimprimer', text: 'Réimprimer le reçu', iconCls: 'printable', cls: 'ordo-btn', disabled: true, handler: function () {
                                me.agir('reimprimer');
                            }},
                        {xtype: 'button', itemId: 'rneAvoir', text: 'Émettre l\'avoir', cls: 'ordo-btn', disabled: true, handler: function (b) {
                                if (!b.confirmer) {
                                    b.confirmer = true;
                                    b.setText('Confirmer l\'avoir ?');
                                    return;
                                }
                                me.annulerConfirmation();
                                me.agir('avoir');
                            }},
                        {xtype: 'component', itemId: 'rneRetour', margin: '0 0 0 12', html: ''}
                    ]}],
            items: [{xtype: 'grid', itemId: 'rneGrille', store: me.store, columnLines: true,
                    columns: [
                        {text: 'Envoyée le', dataIndex: 'creeLe', width: 125},
                        {text: 'Ticket', dataIndex: 'ticket', width: 110},
                        {text: 'Montant', dataIndex: 'montant', width: 100, align: 'right', renderer: function (v) {
                                return me.f(v);
                            }},
                        {text: 'Paiement', dataIndex: 'moyenPaiement', width: 115},
                        {text: 'État', dataIndex: 'statut', width: 120, renderer: function (v) {
                                return me.STATUTS[v] || v;
                            }},
                        {text: 'Compte FNE', dataIndex: 'mode', width: 95, renderer: function (v, m) {
                                if (v === 'TEST') {
                                    m.tdAttr = 'data-qtip="Ticket de test, sans valeur fiscale"';
                                    return '<b style="color:#b45309">TEST</b>';
                                }
                                return 'Production';
                            }},
                        {text: 'Référence RNE', dataIndex: 'reference', width: 170},
                        {text: 'Essais', dataIndex: 'essais', width: 60, align: 'right'},
                        {text: 'Motif', dataIndex: 'message', flex: 1, minWidth: 180, renderer: function (v, m, r) {
                                return me.e(r.get('avoirMessage') || v);
                            }},
                        {text: 'Avoir', dataIndex: 'avoirReference', width: 150}
                    ],
                    listeners: {selectionchange: function () {
                            me.annulerConfirmation();
                            me.majBoutons();
                        }}}]
        });
        me.callParent(arguments);
        me.on('afterrender', function () {
            PrestigeModeFne.suivre(me);
            me.store.load();
            me.getEl().on('keydown', function (e) {
                if (e.getKey() === e.ESC) {
                    me.annulerConfirmation();
                }
            });
        });
    },

    e: function (v) {
        return Ext.String.htmlEncode(v === null || v === undefined ? '' : String(v));
    },

    f: function (v) {
        return String(Math.round(Number(v || 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' F';
    },

    filtres: function () {
        var me = this, d = function (id) {
            var v = me.down('#' + id).getValue();
            return v ? Ext.Date.format(v, 'Y-m-d') : '';
        };
        return {dtStart: d('rneDu'), dtEnd: d('rneAu'), statut: me.down('#rneStatut').getValue()};
    },

    selection: function () {
        var s = this.down('#rneGrille').getSelectionModel().getSelection();
        return s.length ? s[0] : null;
    },

    majBoutons: function () {
        var r = this.selection(), st = r ? r.get('statut') : null;
        /* un ticket certifie en Test reste a certifier une fois l'officine revenue en Production */
        this.down('#rneRelancer').setDisabled(st !== 'NON_CERTIFIE'
                && !(st === 'CERTIFIE' && r.get('mode') === 'TEST' && this.modeFne === 'PRODUCTION'));
        this.down('#rneReimprimer').setDisabled(!r || st === 'SANS_OBJET');
        this.down('#rneAvoir').setDisabled(st !== 'AVOIR_ECHEC');
    },

    annulerConfirmation: function () {
        var b = this.down('#rneAvoir');
        if (b && b.confirmer) {
            b.confirmer = false;
            b.setText('Émettre l\'avoir');
        }
    },

    agir: function (action) {
        var me = this, r = me.selection(), retour = me.down('#rneRetour');
        if (!r) {
            return;
        }
        retour.update('En cours…');
        Ext.Ajax.request({
            url: '../api/v1/rne/' + encodeURIComponent(r.get('venteId')) + '/' + action, method: 'POST', timeout: 60000,
            success: function (resp) {
                var o = {};
                try {
                    o = Ext.decode(resp.responseText);
                } catch (ex) {
                    o = {success: false};
                }
                var ok = o.success === true;
                retour.update('<span style="color:' + (ok ? '#15803d' : '#b91c1c') + '">' + me.e(ok
                        ? (action === 'relancer' ? 'Vente certifiée : ' + (o.reference || '')
                                : action === 'avoir' ? 'Avoir certifié : ' + (o.reference || '') : 'Reçu envoyé à l\'imprimante.')
                        : (o.msg || 'Échec.')) + '</span>');
                me.store.load();
            },
            failure: function () {
                retour.update('<span style="color:#b91c1c">Serveur injoignable.</span>');
            }
        });
    }
});
