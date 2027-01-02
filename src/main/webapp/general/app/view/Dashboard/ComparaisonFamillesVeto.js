/* global Ext */

/*
 * Comparaison par famille d'articles (demande du 02/01/2027) : une colonne par mois (3 ou 6 derniers mois) ou par annee
 * (2 ou 3 dernieres annees), puis l'evolution entre les deux dernieres periodes completes. Le mois ou l'annee en cours
 * ne s'ajoute que sur demande et n'entre pas dans l'evolution. Rien n'est charge avant l'ouverture de l'onglet.
 * Changer de montant (TTC, HT, achat, marge) ne relance pas de calcul : tous sont dans la reponse.
 */
Ext.define('testextjs.view.Dashboard.ComparaisonFamillesVeto', {
    extend: 'Ext.grid.Panel',
    xtype: 'comparaisonfamilleveto',
    title: 'Comparaison',
    border: false,
    columnLines: true,
    features: [{ftype: 'summary'}],
    viewConfig: {deferEmptyText: false, emptyText: '<div style="padding:20px">Aucune vente sur ces périodes.</div>'},

    initComponent: function () {
        const me = this;
        const groupe = 'cmp-' + Ext.id();
        const choix = function (cle, texte, actif) {
            return {
                xtype: 'button', itemId: 'cmp' + cle, text: texte, cls: 'recap-bascule', enableToggle: true,
                toggleGroup: groupe, allowDepress: false, pressed: actif === true, periode: cle,
                toggleHandler: function (b, enfonce) {
                    if (enfonce) {
                        me.charger();
                    }
                }
            };
        };
        const liste = function (itemId, url, vide) {
            return {
                xtype: 'combobox', itemId: itemId, flex: 1, maxWidth: 260, valueField: 'id', displayField: 'libelle',
                queryMode: 'remote', typeAhead: true, minChars: 2, emptyText: vide,
                store: Ext.create('Ext.data.Store', {
                    fields: ['id', 'libelle'], autoLoad: false, pageSize: 9999,
                    proxy: {type: 'ajax', url: url, reader: {type: 'json', root: 'data', totalProperty: 'total'}}
                }),
                listeners: {
                    select: function () {
                        me.charger();
                    },
                    /* champ vide : le filtre est retire */
                    change: function (c, v) {
                        if (v === null || v === '') {
                            c.clearValue();
                            me.charger();
                        }
                    }
                }
            };
        };
        Ext.apply(me, {
            store: Ext.create('Ext.data.Store', {fields: ['code', 'libelle'], data: []}),
            columns: [{header: 'Code', dataIndex: 'code', width: 80}, {header: 'Libellé', dataIndex: 'libelle', flex: 1}],
            dockedItems: [{
                    xtype: 'toolbar', dock: 'top', itemId: 'cmpPeriodes',
                    items: [choix('MOIS_3', '3 derniers mois', true), choix('MOIS_6', '6 derniers mois'),
                        choix('ANS_2', '2 dernières années'), choix('ANS_3', '3 dernières années'), '-', {
                            xtype: 'checkbox', itemId: 'cmpEnCours', boxLabel: 'Ajouter la période en cours',
                            listeners: {change: function () {
                                    me.charger();
                                }}
                        }, '->', {
                            xtype: 'combobox', itemId: 'cmpMesure', fieldLabel: 'Montant', labelWidth: 55, width: 190,
                            editable: false, queryMode: 'local', value: 'ttc', valueField: 'id', displayField: 'libelle',
                            store: {fields: ['id', 'libelle'], data: [{id: 'ttc', libelle: 'Brut TTC'},
                                    {id: 'ht', libelle: 'Brut HT'}, {id: 'achat', libelle: 'Valeur achat'},
                                    {id: 'marge', libelle: 'Marge brute'}]},
                            listeners: {select: function () {
                                    me.afficher();
                                }}
                        }]
                }, {
                    xtype: 'toolbar', dock: 'top', itemId: 'cmpFiltres',
                    items: [{
                            xtype: 'textfield', itemId: 'cmpQuery', flex: 1, maxWidth: 260,
                            emptyText: 'Code ou libellé de la famille', enableKeyEvents: true,
                            listeners: {specialkey: function (c, e) {
                                    if (e.getKey() === e.ENTER) {
                                        me.charger();
                                    }
                                }}
                        }, liste('cmpRayon', '../api/v1/common/rayons', 'Tous les emplacements'),
                        liste('cmpGrossiste', '../api/v1/common/grossiste', 'Tous les grossistes'), {
                            text: 'Rechercher', itemId: 'cmpRechercher', iconCls: 'searchicon', cls: 'ordo-btn-primaire',
                            handler: function () {
                                me.charger();
                            }
                        }, '->', {xtype: 'tbtext', itemId: 'cmpNote', text: ''}]
                }]
        });
        me.callParent(arguments);
        me.on('activate', function () {
            if (!me.reponse && !me.enCharge) {
                me.charger();
            }
        });
    },

    charger: function () {
        const me = this;
        const bouton = me.down('#cmpPeriodes').query('button[pressed=true]')[0];
        /* deux choix rapproches : seule la derniere demande s'affiche */
        const numero = me.demande = (me.demande || 0) + 1;
        me.enCharge = true;
        me.setLoading('Calcul en cours...');
        const fini = function () {
            if (me.isDestroyed || numero !== me.demande) {
                return false;
            }
            me.enCharge = false;
            me.setLoading(false);
            return true;
        };
        const echec = function (texte) {
            me.reponse = null;
            me.getStore().removeAll();
            me.down('#cmpNote').setText('');
            PrestigeToast.afficher(texte, {niveau: 'erreur'});
        };
        Ext.Ajax.request({
            url: '../api/v1/statfamillearticle/veto/comparaison', method: 'GET', timeout: 600000,
            params: {
                periode: bouton.periode, enCours: me.down('#cmpEnCours').getValue(),
                query: me.down('#cmpQuery').getValue() || '', codeRayon: me.down('#cmpRayon').getValue() || '',
                codeGrossiste: me.down('#cmpGrossiste').getValue() || ''
            },
            success: function (r) {
                if (!fini()) {
                    return;
                }
                const o = Ext.decode(r.responseText, true);
                if (!o || !o.success) {
                    echec(o && o.msg ? o.msg : 'La comparaison n\'a pas pu être calculée.');
                    return;
                }
                me.reponse = o;
                me.afficher();
            },
            failure: function (r) {
                if (fini()) {
                    echec('La comparaison n\'a pas pu être calculée (réponse du serveur : ' + (r.status || 'aucune') + ').');
                }
            }
        });
    },

    /** Evolution en % a une decimale ; null s'il n'y avait rien avant (division impossible). */
    pourcentage: function (avant, apres) {
        return avant === 0 ? null : Math.round((apres - avant) * 1000 / Math.abs(avant)) / 10;
    },

    afficher: function () {
        const me = this;
        const o = me.reponse;
        if (!o) {
            return;
        }
        const mesure = me.down('#cmpMesure').getValue();
        const periodes = o.periodes;
        const completes = [];
        Ext.each(periodes, function (p, i) {
            if (!p.enCours) {
                completes.push(i);
            }
        });
        const avant = completes[completes.length - 2], apres = completes[completes.length - 1];
        const nombre = function (v) {
            // ExtJS ne separe pas les milliers d'un nombre negatif : signe pose a part
            return (v < 0 ? '-' : '') + Ext.util.Format.number(Math.abs(v), '0,000');
        };
        const signe = function (v, texte) {
            return v === 0 ? texte : '<span style="color:' + (v > 0 ? '#1b7a3d' : '#b3261e') + '">' + (v > 0 ? '+' : '') + texte + '</span>';
        };
        const pourcent = function (v) {
            return v === null ? '—' : signe(v, (v < 0 ? '-' : '') + Ext.util.Format.number(Math.abs(v), '0,000.0') + ' %');
        };
        const ligne = function (source) {
            const v = source[mesure], l = {code: source.code, libelle: source.libelle};
            Ext.each(periodes, function (p, i) {
                l['p' + i] = v[i];
            });
            l.ecart = v[apres] - v[avant];
            l.pct = me.pourcentage(v[avant], v[apres]);
            return l;
        };
        const totaux = ligne(o.totaux);
        const champs = ['code', 'libelle', {name: 'ecart', type: 'auto'}, {name: 'pct', type: 'auto'}];
        const gras = function (champ, rendu) {
            return function () {
                return '<b>' + rendu(totaux[champ]) + '</b>';
            };
        };
        // colonnes etroites : mois abreges (le nom entier reste dans la note)
        const abreges = {Janvier: 'Janv.', 'Février': 'Févr.', Juillet: 'Juil.', Septembre: 'Sept.', Octobre: 'Oct.', Novembre: 'Nov.', 'Décembre': 'Déc.'};
        const titre = function (p) {
            return p.libelle.replace(/^[^ ]+/, function (m) {
                return abreges[m] || m;
            });
        };
        const colonnes = [{header: 'Code', dataIndex: 'code', width: 80}, {
                header: 'Libellé', dataIndex: 'libelle', flex: 1, minWidth: 160, renderer: Ext.util.Format.htmlEncode,
                summaryRenderer: function () {
                    return '<b>TOTAL</b>';
                }
            }];
        Ext.each(periodes, function (p, i) {
            champs.push({name: 'p' + i, type: 'auto'});
            colonnes.push({header: titre(p), dataIndex: 'p' + i, width: p.enCours ? 145 : 115, align: 'right', renderer: nombre,
                summaryRenderer: gras('p' + i, nombre)});
        });
        const ecart = function (v) {
            return signe(v, nombre(v));
        };
        colonnes.push({header: 'Écart', dataIndex: 'ecart', width: 115, align: 'right', renderer: ecart, summaryRenderer: gras('ecart', ecart)});
        colonnes.push({header: 'Évolution', dataIndex: 'pct', width: 90, align: 'right', renderer: pourcent, summaryRenderer: gras('pct', pourcent)});
        me.reconfigure(Ext.create('Ext.data.Store', {fields: champs, data: Ext.Array.map(o.data, ligne)}), colonnes);
        me.down('#cmpNote').setText('Écart et évolution : ' + periodes[apres].libelle + ' par rapport à ' + periodes[avant].libelle);
    }
});
