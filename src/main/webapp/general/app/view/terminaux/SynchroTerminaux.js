/* global Ext */

/*
 * Menu « Synchronisations des terminaux » (MENU PHARMACIEN, 05/12/2026), droit P_SM_SYNCHRO_TERMINAUX. Lecture seule.
 * - En tête : l'officine (nom et identifiant que les terminaux attachent à leurs envois), l'âge maximal d'une opération
 *   en file, et le nombre d'opérations en attente annoncées par les terminaux.
 * - Onglet « Envois reçus » : chaque opération envoyée depuis la file hors ligne d'un terminal, reçue, déjà reçue ou
 *   refusée (autre officine, trop ancienne, refus du serveur), avec l'appareil, l'utilisateur, l'heure de saisie et
 *   l'heure de réception. Période (champ unique Du / Au), filtres appareil, résultat et type ; pages de 50.
 * - Onglet « Terminaux » : ce que chaque terminal a annoncé à sa dernière connexion (en attente, plus ancienne).
 * Routes : ../api/v1/synchro-terminaux/journal, /valeurs, /terminaux.
 */
Ext.define('testextjs.view.terminaux.SynchroTerminaux', {
    extend: 'Ext.panel.Panel',
    xtype: 'synchroterminaux',
    requires: ['testextjs.view.commun.ChampPeriode'],
    cls: 'syt-ecran',
    layout: 'fit',
    border: false,
    header: false,
    config: {
        nameintern: '',
        titre: '',
        odatasource: ''
    },

    RESULTATS: {RECUE: 'Reçue', DEJA_RECUE: 'Déjà reçue', REFUSEE: 'Refusée'},
    CODES: {AUTRE_OFFICINE: 'Saisie dans une autre officine', TROP_ANCIENNE: 'Trop ancienne', REFUS: 'Refusée par le serveur'},
    TYPES: {VENTE: 'Vente', ANNULATION_VENTE: 'Annulation de vente', RETOUR_FRS: 'Retour fournisseur', RECEPTION_BL: 'Réception BL',
        AJUSTEMENT: 'Ajustement', ORDONNANCE_CLIENT: 'Ordonnance ou mesures du client', RESERVE: 'Réserve', COMMANDE: 'Commande',
        POINTAGE: 'Pointage', DEMANDE_RH: 'Demande RH', PAIEMENT: 'Paiement mobile', TICKET_MONNAIE: 'Ticket monnaie',
        INVENTAIRE: 'Inventaire', AUTRE: 'Autre'},

    initComponent: function () {
        var me = this, aujourdhui = new Date(), parPage = 50, e = function (t) {
            return Ext.String.htmlEncode(t === undefined || t === null ? '' : String(t));
        };
        me.envois = Ext.create('Ext.data.Store', {
            fields: ['id', 'recuLe', 'saisieLe', 'delaiMinutes', 'appareil', 'poste', 'utilisateur', 'type', 'route', 'cle',
                'officineOrigine', 'officineOrigineNom', 'autreOfficine', 'resultat', 'code', 'motif', 'statut', 'dureeMs'],
            pageSize: parPage,
            proxy: {type: 'ajax', url: '../api/v1/synchro-terminaux/journal', timeout: 120000,
                reader: {type: 'json', root: 'data', totalProperty: 'total'}},
            listeners: {
                beforeload: function (s) {
                    s.getProxy().extraParams = me.filtres();
                },
                load: function (s, recs, ok) {
                    var o = s.getProxy().getReader().rawData || {};
                    me.afficherCompteurs(ok ? o.compteurs : null, ok);
                }
            },
            autoLoad: true
        });
        me.terminaux = Ext.create('Ext.data.Store', {
            fields: ['terminal', 'appareil', 'poste', 'utilisateur', 'enAttente', 'plusAncienne', 'parType', 'officineAnnoncee',
                'autreOfficine', 'annonceLe'],
            proxy: {type: 'ajax', url: '../api/v1/synchro-terminaux/terminaux', timeout: 120000,
                reader: {type: 'json', root: 'data'}},
            listeners: {
                load: function (s, recs, ok) {
                    me.afficherEntete(ok ? s.getProxy().getReader().rawData : null);
                }
            },
            autoLoad: true
        });
        var liste = function (itemId, libelle, largeur, donnees) {
            return {xtype: 'combobox', itemId: itemId, fieldLabel: libelle, labelWidth: libelle.length * 6 + 8, width: largeur,
                queryMode: 'local', valueField: 'valeur', displayField: 'libelle', editable: false, emptyText: 'Tous',
                store: Ext.create('Ext.data.Store', {fields: ['valeur', 'libelle'], data: donnees || []}),
                listeners: {select: function () {
                        me.envois.loadPage(1);
                    }}};
        };
        var rechercher = function () {
            me.chargerValeurs();
            me.envois.loadPage(1);
        };
        Ext.apply(me, {
            dockedItems: [{xtype: 'component', dock: 'top', itemId: 'sytEntete', padding: '6 10',
                    style: 'background:#f1f5f9;border-bottom:1px solid #e2e8f0', html: 'Chargement…'}],
            items: [{
                    xtype: 'tabpanel', itemId: 'sytOnglets', plain: true,
                    items: [{
                            title: 'Envois reçus', itemId: 'sytOngletEnvois', layout: 'fit',
                            dockedItems: [{xtype: 'toolbar', dock: 'top', itemId: 'sytBarre', items: [
                                        {xtype: 'datefield', itemId: 'sytDu', fieldLabel: 'Du', labelWidth: 22, width: 135, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui},
                                        {xtype: 'datefield', itemId: 'sytAu', fieldLabel: 'au', labelWidth: 20, width: 133, format: 'd/m/Y', value: aujourdhui, maxValue: aujourdhui,
                                            plugins: [{ptype: 'champperiode', debut: 'sytDu', declencher: 'sytChercher', libelle: 'Période', largeur: 230}]},
                                        {xtype: 'button', itemId: 'sytChercher', text: 'Rechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire', handler: rechercher},
                                        liste('sytAppareil', 'Appareil', 250),
                                        liste('sytResultat', 'Résultat', 190, [{valeur: '', libelle: 'Tous'}, {valeur: 'RECUE', libelle: 'Reçue'},
                                            {valeur: 'DEJA_RECUE', libelle: 'Déjà reçue'}, {valeur: 'REFUSEE', libelle: 'Refusée'}]),
                                        liste('sytType', 'Type', 220),
                                        {xtype: 'button', itemId: 'sytEffacer', text: 'Effacer les filtres', cls: 'ordo-btn', handler: function () {
                                                Ext.Array.forEach(['#sytAppareil', '#sytResultat', '#sytType'], function (s) {
                                                    me.down(s).setValue(null);
                                                });
                                                me.envois.loadPage(1);
                                            }},
                                        {xtype: 'component', itemId: 'sytCompteurs', margin: '0 0 0 10', html: ''}
                                    ]}],
                            items: [{
                                    xtype: 'gridpanel', itemId: 'sytGrille', store: me.envois, columnLines: true,
                                    viewConfig: {deferEmptyText: false, emptyText: '<div style="padding:12px;color:#64748b">Aucun envoi de terminal sur la période.</div>'},
                                    columns: [
                                        {header: 'Reçu le', dataIndex: 'recuLe', width: 140, menuDisabled: true},
                                        {header: 'Saisi le', dataIndex: 'saisieLe', width: 140, menuDisabled: true, renderer: function (v, m, r) {
                                                var d = r.get('delaiMinutes');
                                                if (d !== null && d !== undefined && d !== '') {
                                                    m.tdAttr = 'data-qtip="' + e('Envoyé ' + me.duree(d) + ' après la saisie') + '"';
                                                }
                                                return v ? e(v) : '<span style="color:#94a3b8">—</span>';
                                            }},
                                        {header: 'Appareil', dataIndex: 'poste', width: 170, menuDisabled: true, renderer: function (v, m, r) {
                                                return e(v || 'Sans nom') + (r.get('appareil') ? ' <span style="color:#94a3b8">' + e(r.get('appareil')) + '</span>' : '');
                                            }},
                                        {header: 'Utilisateur', dataIndex: 'utilisateur', width: 150, menuDisabled: true, renderer: e},
                                        {header: 'Opération', dataIndex: 'type', width: 160, menuDisabled: true, renderer: function (v, m, r) {
                                                m.tdAttr = 'data-qtip="' + e(e(r.get('route'))) + '"';
                                                return e(me.TYPES[v] || v);
                                            }},
                                        {header: 'Résultat', dataIndex: 'resultat', width: 100, menuDisabled: true, renderer: function (v) {
                                                var c = v === 'REFUSEE' ? '#b91c1c' : v === 'DEJA_RECUE' ? '#b45309' : '#15803d';
                                                return '<span class="syt-res-' + e(v) + '" style="color:' + c + ';font-weight:600">' + e(me.RESULTATS[v] || v) + '</span>';
                                            }},
                                        {header: 'Motif', dataIndex: 'code', flex: 1, minWidth: 220, menuDisabled: true, renderer: function (v, m, r) {
                                                var t = v ? (me.CODES[v] || v) : '';
                                                if (v === 'AUTRE_OFFICINE') {
                                                    t += ' : ' + (r.get('officineOrigineNom') || r.get('officineOrigine') || '?');
                                                }
                                                /* autre officine, trop ancienne : le code dit tout ; sinon le message du serveur */
                                                if (r.get('motif') && v !== 'AUTRE_OFFICINE' && v !== 'TROP_ANCIENNE') {
                                                    t += (t ? ' — ' : '') + r.get('motif');
                                                }
                                                if (t) {
                                                    m.tdAttr = 'data-qtip="' + e(e(t)) + '"';
                                                }
                                                return e(t);
                                            }},
                                        {header: 'Clé', dataIndex: 'cle', width: 150, menuDisabled: true, renderer: e},
                                        {header: 'HTTP', dataIndex: 'statut', width: 55, align: 'right', menuDisabled: true}
                                    ],
                                    bbar: {xtype: 'pagingtoolbar', itemId: 'sytPages', store: me.envois, pageSize: parPage, displayInfo: true,
                                        displayMsg: 'Envois {0} à {1} sur {2}', emptyMsg: 'Aucun envoi'}
                                }]
                        }, {
                            title: 'Terminaux', itemId: 'sytOngletTerminaux', layout: 'fit',
                            items: [{
                                    xtype: 'gridpanel', itemId: 'sytGrilleTerminaux', store: me.terminaux, columnLines: true,
                                    viewConfig: {deferEmptyText: false, emptyText: '<div style="padding:12px;color:#64748b">Aucun terminal n\'a encore annoncé sa file.</div>'},
                                    columns: [
                                        {header: 'Appareil', dataIndex: 'poste', flex: 1, minWidth: 170, menuDisabled: true, renderer: function (v, m, r) {
                                                return e(v || 'Sans nom') + (r.get('appareil') ? ' <span style="color:#94a3b8">' + e(r.get('appareil')) + '</span>' : '');
                                            }},
                                        {header: 'Utilisateur', dataIndex: 'utilisateur', width: 160, menuDisabled: true, renderer: e},
                                        {header: 'En attente', dataIndex: 'enAttente', width: 90, align: 'right', menuDisabled: true, renderer: function (v) {
                                                return v > 0 ? '<span style="color:#b45309;font-weight:700">' + e(v) + '</span>' : e(v);
                                            }},
                                        {header: 'Détail', dataIndex: 'parType', flex: 1, minWidth: 180, menuDisabled: true, renderer: function (v) {
                                                var t = [];
                                                Ext.Object.each(v || {}, function (k, n) {
                                                    t.push((me.TYPES[k] || k) + ' : ' + n);
                                                });
                                                return e(t.join(', '));
                                            }},
                                        {header: 'Plus ancienne', dataIndex: 'plusAncienne', width: 130, menuDisabled: true, renderer: e},
                                        {header: 'Officine de la file', dataIndex: 'autreOfficine', width: 150, menuDisabled: true, renderer: function (v, m, r) {
                                                if (!r.get('officineAnnoncee')) {
                                                    return '<span style="color:#94a3b8">Non annoncée</span>';
                                                }
                                                return v ? '<span style="color:#b91c1c;font-weight:600">Autre officine</span>' : 'Cette officine';
                                            }},
                                        {header: 'Annoncé le', dataIndex: 'annonceLe', width: 140, menuDisabled: true}
                                    ]
                                }]
                        }]
                }]
        });
        me.callParent(arguments);
        me.chargerValeurs();
    },

    /** Filtres de l'onglet « Envois reçus » : période, appareil, résultat, type. */
    filtres: function () {
        var me = this, du = me.down('#sytDu'), au = me.down('#sytAu'), v = function (s) {
            var c = me.down(s), x = c ? c.getValue() : null;
            return x === null || x === undefined ? '' : String(x).trim();
        };
        return {du: du ? Ext.Date.format(du.getValue() || new Date(), 'Y-m-d') : '', au: au ? Ext.Date.format(au.getValue() || new Date(), 'Y-m-d') : '',
            appareil: v('#sytAppareil'), resultat: v('#sytResultat'), type: v('#sytType')};
    },

    /** Appareils et types vus sur la période choisie. */
    chargerValeurs: function () {
        var me = this, f = me.filtres();
        Ext.Ajax.request({
            method: 'GET', url: '../api/v1/synchro-terminaux/valeurs', params: {du: f.du, au: f.au},
            success: function (r) {
                var d = Ext.JSON.decode(r.responseText, true) || {};
                if (!d.success || me.isDestroyed) {
                    return;
                }
                me.down('#sytAppareil').getStore().loadData([{valeur: '', libelle: 'Tous'}].concat(d.appareils || []));
                me.down('#sytType').getStore().loadData([{valeur: '', libelle: 'Tous'}].concat(Ext.Array.map(d.types || [], function (t) {
                    return {valeur: t.valeur, libelle: me.TYPES[t.valeur] || t.libelle};
                })));
            }
        });
    },

    afficherCompteurs: function (c, ok) {
        var z = this.down('#sytCompteurs'), e = Ext.String.htmlEncode;
        if (!z) {
            return;
        }
        if (!ok || !c) {
            z.update('<span style="color:#b91c1c">Journal indisponible (droit ou connexion).</span>');
            return;
        }
        z.update('<span class="syt-compteurs"><span style="color:#15803d">Reçues ' + e(String(c.RECUE || 0)) + '</span> · '
                + '<span style="color:#b45309">Déjà reçues ' + e(String(c.DEJA_RECUE || 0)) + '</span> · '
                + '<span style="color:#b91c1c">Refusées ' + e(String(c.REFUSEE || 0)) + '</span></span>');
    },

    afficherEntete: function (o) {
        var z = this.down('#sytEntete'), e = Ext.String.htmlEncode;
        if (!z) {
            return;
        }
        if (!o || !o.success) {
            z.update('<span style="color:#b91c1c">Suivi indisponible (droit, connexion ou mise à jour non passée).</span>');
            return;
        }
        var off = o.officine || {};
        z.update('<span class="syt-officine"><b>' + e(off.nom || 'Officine') + '</b> — identifiant donné aux terminaux : <code>'
                + e(off.id || 'absent') + '</code></span> · Âge maximal d\'une opération en file : <b>'
                + (o.ageMaxHeures > 0 ? e(String(o.ageMaxHeures)) + ' h' : 'aucune limite') + '</b> · '
                + '<span class="syt-attente">Opérations en attente annoncées : <b style="color:' + (o.enAttente > 0 ? '#b45309' : '#15803d') + '">'
                + e(String(o.enAttente || 0)) + '</b></span>');
    },

    duree: function (minutes) {
        var m = Number(minutes) || 0;
        if (m < 60) {
            return m + ' min';
        }
        if (m < 2880) {
            return Math.floor(m / 60) + ' h ' + (m % 60) + ' min';
        }
        return Math.floor(m / 1440) + ' jours';
    }
});
